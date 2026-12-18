create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.cloud_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  vm_size text not null,
  status text not null check (status in ('provisioning', 'running', 'stopped', 'starting', 'stopping', 'deleting', 'deleted', 'expired', 'failed', 'unknown')),
  provider_vm_id text not null,
  provider_nic_id text not null,
  private_ip inet,
  cpu_cores integer not null,
  ram_gb integer not null,
  storage_gb integer not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists cloud_sessions_user_created_idx on public.cloud_sessions (user_id, created_at desc);
create index if not exists cloud_sessions_expiry_idx on public.cloud_sessions (expires_at) where status not in ('expired', 'deleted');

create or replace function public.create_cloud_session(
  p_user_id uuid,
  p_name text,
  p_vm_size text,
  p_provider_vm_id text,
  p_provider_nic_id text,
  p_cpu_cores integer,
  p_ram_gb integer,
  p_storage_gb integer,
  p_expires_at timestamptz
)
returns public.cloud_sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  created_session public.cloud_sessions;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_user_id::text));
  if exists (
    select 1 from public.cloud_sessions
    where user_id = p_user_id and status not in ('expired', 'deleted')
  ) then
    raise exception using errcode = 'P0001', message = 'active_session_limit';
  end if;

  insert into public.cloud_sessions (
    user_id, name, vm_size, status, provider_vm_id, provider_nic_id,
    cpu_cores, ram_gb, storage_gb, expires_at
  ) values (
    p_user_id, p_name, p_vm_size, 'provisioning', p_provider_vm_id, p_provider_nic_id,
    p_cpu_cores, p_ram_gb, p_storage_gb, p_expires_at
  ) returning * into created_session;

  return created_session;
end;
$$;

revoke all on function public.create_cloud_session(uuid, text, text, text, text, integer, integer, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.create_cloud_session(uuid, text, text, text, text, integer, integer, integer, timestamptz) to service_role;

alter table public.profiles enable row level security;
alter table public.cloud_sessions enable row level security;

create policy "Users can read their profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Users can update their profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

revoke update on public.profiles from authenticated;
grant update (full_name) on public.profiles to authenticated;
revoke update on public.profiles from anon;

create policy "Users can read their sessions"
  on public.cloud_sessions for select
  using (auth.uid() = user_id);

create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.create_profile_for_new_user();
