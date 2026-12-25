-- OAuth grants for the UniFlow MCP resource. Accessible only through the server.
create table public.uniflow_oauth_clients (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 80),
  redirect_uris text[] not null,
  auth_method text not null check (auth_method in ('none','client_secret_post','client_secret_basic')),
  secret_hash text,
  created_at timestamptz not null default now()
);
create table public.uniflow_oauth_requests (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.uniflow_oauth_clients(id) on delete cascade,
  redirect_uri text not null,
  state text,
  challenge text not null,
  resource text not null,
  scopes text[] not null,
  expires_at timestamptz not null default now() + interval '10 minutes',
  code_hash text unique,
  user_id uuid references auth.users(id) on delete cascade,
  code_expires_at timestamptz,
  consumed_at timestamptz
);
create table public.uniflow_oauth_refresh (
  token_hash text primary key,
  client_id uuid not null references public.uniflow_oauth_clients(id) on delete cascade,
  token_id uuid not null references public.uniflow_mcp_tokens(id) on delete cascade,
  resource text not null,
  expires_at timestamptz not null
);
alter table public.uniflow_oauth_clients enable row level security;
alter table public.uniflow_oauth_requests enable row level security;
alter table public.uniflow_oauth_refresh enable row level security;
revoke all on public.uniflow_oauth_clients, public.uniflow_oauth_requests, public.uniflow_oauth_refresh from public, anon, authenticated;
grant select, insert, update, delete on public.uniflow_oauth_clients, public.uniflow_oauth_requests, public.uniflow_oauth_refresh to service_role;

create function public.uniflow_oauth_exchange(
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
begin
  select name into client_label from public.uniflow_oauth_clients where id=p_client;
  if client_label is null then return null; end if;
  if p_grant='authorization_code' then
    select * into req from public.uniflow_oauth_requests
      where code_hash=p_credential_hash and client_id=p_client and redirect_uri=p_redirect
        and challenge=p_challenge and resource=p_resource and consumed_at is null
        and code_expires_at>now() and user_id is not null for update;
    if not found then return null; end if;
    owner_id:=req.user_id; allowed_scopes:=req.scopes;
    update public.uniflow_oauth_requests set consumed_at=now() where id=req.id;
  elsif p_grant='refresh_token' then
    select * into old_refresh from public.uniflow_oauth_refresh
      where token_hash=p_credential_hash and client_id=p_client and resource=p_resource
        and expires_at>now() for update;
    if not found then return null; end if;
    select * into old_token from public.uniflow_mcp_tokens
      where id=old_refresh.token_id and revoked_at is null for update;
    if not found then return null; end if;
    owner_id:=old_token.user_id; allowed_scopes:=old_token.scopes;
    update public.uniflow_mcp_tokens set revoked_at=now() where id=old_token.id;
    delete from public.uniflow_oauth_refresh where token_hash=p_credential_hash;
  else return null;
  end if;
  if allowed_scopes is null or cardinality(allowed_scopes)=0 then return null; end if;
  insert into public.uniflow_mcp_tokens(user_id,label,token_hash,token_prefix,scopes,expires_at)
    values(owner_id,left('OAuth: '||client_label,80),p_access_hash,p_prefix,allowed_scopes,now()+interval '1 hour')
    returning id into new_id;
  insert into public.uniflow_oauth_refresh(token_hash,client_id,token_id,resource,expires_at)
    values(p_refresh_hash,p_client,new_id,p_resource,now()+interval '30 days');
  return array_to_string(allowed_scopes,' ');
end;
$$;
revoke all on function public.uniflow_oauth_exchange(text,text,uuid,text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.uniflow_oauth_exchange(text,text,uuid,text,text,text,text,text,text) to service_role;

create table public.uniflow_oauth_limits (
  bucket text primary key, window_start timestamptz not null, hits integer not null
);
alter table public.uniflow_oauth_limits enable row level security;
revoke all on public.uniflow_oauth_limits from public, anon, authenticated;
grant select, insert, update, delete on public.uniflow_oauth_limits to service_role;
create function public.uniflow_oauth_rate(p_bucket text) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare n integer;
begin
  insert into public.uniflow_oauth_limits(bucket,window_start,hits) values(p_bucket,now(),1)
  on conflict(bucket) do update set
    hits=case when uniflow_oauth_limits.window_start<now()-interval '1 minute' then 1 else uniflow_oauth_limits.hits+1 end,
    window_start=case when uniflow_oauth_limits.window_start<now()-interval '1 minute' then now() else uniflow_oauth_limits.window_start end
  where uniflow_oauth_limits.window_start<now()-interval '1 minute' or uniflow_oauth_limits.hits<30
  returning hits into n;
  return n is not null;
end;
$$;
revoke all on function public.uniflow_oauth_rate(text) from public, anon, authenticated;
grant execute on function public.uniflow_oauth_rate(text) to service_role;
