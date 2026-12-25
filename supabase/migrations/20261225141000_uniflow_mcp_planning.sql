-- Existing read-only tokens and their refresh grants stay read-only.
alter table public.uniflow_mcp_tokens drop constraint uniflow_mcp_tokens_scopes_check,
  add constraint uniflow_mcp_tokens_scopes_check check (
    cardinality(scopes) between 1 and 3
    and scopes <@ array['workspace:read','workspace:propose','workspace:write']::text[]
    and ('workspace:write' <> all(scopes) or 'workspace:read' = any(scopes))
  );

-- Reject autosaves from tabs opened before the last external change.
create function public.uniflow_guard_planner_revision() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if current_user in ('authenticated','anon') and
     new.payload->>'plannerRevision' is distinct from old.payload->>'plannerRevision' then
    raise exception 'planner_revision_conflict' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function public.uniflow_guard_planner_revision() from public, anon, authenticated;
create trigger uniflow_planner_revision before update of payload on public.private_workspaces
for each row execute function public.uniflow_guard_planner_revision();

-- Serialize revocation and writes. Match both the owner and the snapshot read by the server.
create function public.uniflow_mcp_commit(p_token uuid, p_owner uuid, p_updated timestamptz,
  p_previous bigint, p_payload jsonb) returns boolean
language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.uniflow_mcp_tokens
    where id=p_token and user_id=p_owner and revoked_at is null and expires_at>clock_timestamp()
      and 'workspace:write'=any(scopes) for update;
  if not found then return false; end if;
  update public.private_workspaces set payload=p_payload,updated_at=clock_timestamp()
    where user_id=p_owner and updated_at is not distinct from p_updated
      and coalesce((payload->>'lastUpdate')::bigint,0)=p_previous;
  return found;
end;
$$;
revoke all on function public.uniflow_mcp_commit(uuid,uuid,timestamptz,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.uniflow_mcp_commit(uuid,uuid,timestamptz,bigint,jsonb) to service_role;
