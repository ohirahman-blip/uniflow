-- New consent only. Refresh must preserve both the original access and its limits.
alter table public.uniflow_oauth_requests add column extended_access boolean not null default false;
alter table public.uniflow_mcp_tokens add column extended_access boolean not null default false;
create or replace function public.uniflow_oauth_exchange(
  p_grant text, p_credential_hash text, p_client uuid, p_redirect text,
  p_challenge text, p_resource text, p_access_hash text, p_prefix text, p_refresh_hash text
) returns text language plpgsql security invoker set search_path = '' as $$
declare
  req public.uniflow_oauth_requests%rowtype;
  old_refresh public.uniflow_oauth_refresh%rowtype;
  old_token public.uniflow_mcp_tokens%rowtype;
  owner_id uuid;
  allowed_scopes text[];
  client_label text;
  new_id uuid;
  expanded boolean := false;
begin
  select name into client_label from public.uniflow_oauth_clients where id=p_client;
  if client_label is null then return null; end if;
  if p_grant='authorization_code' then
    select * into req from public.uniflow_oauth_requests
      where code_hash=p_credential_hash and client_id=p_client and redirect_uri=p_redirect
        and challenge=p_challenge and resource=p_resource and consumed_at is null
        and code_expires_at>now() and user_id is not null for update;
    if not found then return null; end if;
    owner_id:=req.user_id; allowed_scopes:=req.scopes; expanded:=req.extended_access;
    update public.uniflow_oauth_requests set consumed_at=now() where id=req.id;
  elsif p_grant='refresh_token' then
    select * into old_refresh from public.uniflow_oauth_refresh
      where token_hash=p_credential_hash and client_id=p_client and resource=p_resource
        and expires_at>now() for update;
    if not found then return null; end if;
    select * into old_token from public.uniflow_mcp_tokens
      where id=old_refresh.token_id and revoked_at is null for update;
    if not found then return null; end if;
    owner_id:=old_token.user_id; allowed_scopes:=old_token.scopes; expanded:=old_token.extended_access;
    update public.uniflow_mcp_tokens set revoked_at=now() where id=old_token.id;
    delete from public.uniflow_oauth_refresh where token_hash=p_credential_hash;
  else return null;
  end if;
  if allowed_scopes is null or cardinality(allowed_scopes)=0 then return null; end if;
  insert into public.uniflow_mcp_tokens(user_id,label,token_hash,token_prefix,scopes,expires_at,extended_access)
    values(owner_id,left('OAuth: '||client_label,80),p_access_hash,p_prefix,allowed_scopes,now()+interval '1 hour',expanded)
    returning id into new_id;
  insert into public.uniflow_oauth_refresh(token_hash,client_id,token_id,resource,expires_at)
    values(p_refresh_hash,p_client,new_id,p_resource,now()+interval '30 days');
  return array_to_string(allowed_scopes,' ');
end;
$$;
revoke all on function public.uniflow_oauth_exchange(text,text,uuid,text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.uniflow_oauth_exchange(text,text,uuid,text,text,text,text,text,text) to service_role;


-- A single undo slot per owner. Only the same grant and unchanged workspace can restore it.
create table public.uniflow_batch_undo (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  token_id uuid not null references public.uniflow_mcp_tokens(id) on delete cascade,
  revision bigint not null, saved_at timestamptz not null, previous jsonb not null
);
alter table public.uniflow_batch_undo enable row level security;
revoke all on public.uniflow_batch_undo from public, anon, authenticated;
grant select,insert,update,delete on public.uniflow_batch_undo to service_role;
create function public.uniflow_mcp_batch(p_token uuid,p_owner uuid,p_updated timestamptz,
  p_previous bigint,p_next bigint,p_payload jsonb,p_undo boolean)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  before_data jsonb;
  after_data jsonb;
  stamp timestamptz;
begin
  perform 1 from public.uniflow_mcp_tokens where id=p_token and user_id=p_owner
    and extended_access and revoked_at is null and expires_at>clock_timestamp()
    and 'workspace:write'=any(scopes) for update;
  if not found or p_next<=p_previous then return false; end if;
  select payload into before_data from public.private_workspaces where user_id=p_owner
    and updated_at is not distinct from p_updated and coalesce((payload->>'lastUpdate')::bigint,0)=p_previous for update;
  if not found then return false; end if;
  if p_undo then
    select previous into after_data from public.uniflow_batch_undo where owner_id=p_owner
      and token_id=p_token and revision=p_previous and saved_at=p_updated
      and saved_at>clock_timestamp()-interval '30 minutes';
    if not found then return false; end if;
  else
    after_data:=p_payload;
  end if;
  if after_data is null or jsonb_typeof(after_data)<>'object' then return false; end if;
  update public.private_workspaces set payload=after_data||jsonb_build_object('lastUpdate',p_next,'plannerRevision',p_next),
    updated_at=clock_timestamp() where user_id=p_owner returning updated_at into stamp;
  delete from public.uniflow_batch_undo where owner_id=p_owner;
  if not p_undo then
    insert into public.uniflow_batch_undo values(p_owner,p_token,p_next,stamp,before_data);
  end if;
  return true;
end;
$$;
revoke all on function public.uniflow_mcp_batch(uuid,uuid,timestamptz,bigint,bigint,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.uniflow_mcp_batch(uuid,uuid,timestamptz,bigint,bigint,jsonb,boolean) to service_role;
-- Purge on the next save, account removal or revocation (including rotation).
create function public.uniflow_clear_batch_undo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name='private_workspaces' then
    delete from public.uniflow_batch_undo where owner_id=old.user_id;
  else
    delete from public.uniflow_batch_undo where token_id=old.id;
  end if;
  return null;
end;
$$;
revoke all on function public.uniflow_clear_batch_undo() from public,anon,authenticated;
create trigger uniflow_clear_workspace_undo after update or delete on public.private_workspaces
for each row execute function public.uniflow_clear_batch_undo();
create trigger uniflow_clear_token_undo after update of revoked_at on public.uniflow_mcp_tokens
for each row when (new.revoked_at is not null) execute function public.uniflow_clear_batch_undo();
