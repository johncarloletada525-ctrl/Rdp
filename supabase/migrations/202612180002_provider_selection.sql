alter table public.cloud_sessions
  add column if not exists provider_id text not null default 'azure';

create or replace function public.create_cloud_session(
  p_user_id uuid,
  p_name text,
  p_vm_size text,
  p_provider_vm_id text,
  p_provider_nic_id text,
  p_cpu_cores integer,
  p_ram_gb integer,
  p_storage_gb integer,
  p_expires_at timestamptz,
  p_provider_id text
)
returns public.cloud_sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  created_session public.cloud_sessions;
begin
  if p_provider_id not in ('azure', 'oci') then
    raise exception using errcode = '22023', message = 'unsupported_provider';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_user_id::text));
  if exists (
    select 1 from public.cloud_sessions
    where user_id = p_user_id and status not in ('expired', 'deleted')
  ) then
    raise exception using errcode = 'P0001', message = 'active_session_limit';
  end if;

  insert into public.cloud_sessions (
    user_id, name, vm_size, status, provider_id, provider_vm_id, provider_nic_id,
    cpu_cores, ram_gb, storage_gb, expires_at
  ) values (
    p_user_id, p_name, p_vm_size, 'provisioning', p_provider_id, p_provider_vm_id, p_provider_nic_id,
    p_cpu_cores, p_ram_gb, p_storage_gb, p_expires_at
  ) returning * into created_session;

  return created_session;
end;
$$;

revoke all on function public.create_cloud_session(uuid, text, text, text, text, integer, integer, integer, timestamptz, text) from public, anon, authenticated;
grant execute on function public.create_cloud_session(uuid, text, text, text, text, integer, integer, integer, timestamptz, text) to service_role;
