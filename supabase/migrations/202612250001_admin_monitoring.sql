create table if not exists public.admin_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('super_admin', 'admin', 'viewer')),
  granted_by uuid references auth.users(id) on delete set null,
  granted_at timestamptz not null default now()
);

alter table public.admin_roles enable row level security;

drop policy if exists admin_roles_read_own on public.admin_roles;
create policy admin_roles_read_own
  on public.admin_roles for select
  using (user_id = auth.uid());

grant select on table public.admin_roles to authenticated;
grant all privileges on table public.admin_roles to service_role;

create table if not exists public.user_activity_events (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  event_type text not null check (length(event_type) between 1 and 80),
  feature text check (feature is null or length(feature) between 1 and 80),
  action text check (action is null or length(action) <= 80),
  status text not null default 'success' check (status in ('success', 'failed', 'blocked')),
  source text not null default 'web',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists user_activity_events_created_idx
  on public.user_activity_events(created_at desc);
create index if not exists user_activity_events_user_created_idx
  on public.user_activity_events(user_id, created_at desc);

create table if not exists public.api_request_logs (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  method text not null,
  path text not null,
  status_code integer not null,
  duration_ms integer not null check (duration_ms >= 0),
  error_type text,
  source text not null default 'web',
  created_at timestamptz not null default now()
);

create index if not exists api_request_logs_created_idx
  on public.api_request_logs(created_at desc);

create table if not exists public.background_job_logs (
  id bigint generated always as identity primary key,
  job_name text not null,
  status text not null check (status in ('running', 'success', 'failed', 'skipped')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  duration_ms integer check (duration_ms is null or duration_ms >= 0),
  success_count integer not null default 0,
  failure_count integer not null default 0,
  error_message text,
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists background_job_logs_started_idx
  on public.background_job_logs(started_at desc);

create table if not exists public.system_metrics_snapshots (
  id bigint generated always as identity primary key,
  captured_at timestamptz not null default now(),
  database_bytes bigint not null default 0,
  storage_bytes bigint not null default 0,
  auth_users integer not null default 0,
  active_users_today integer not null default 0,
  active_users_7d integer not null default 0,
  active_users_30d integer not null default 0,
  transaction_count bigint not null default 0,
  total_records bigint not null default 0,
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists system_metrics_snapshots_captured_idx
  on public.system_metrics_snapshots(captured_at desc);

create table if not exists public.admin_alerts (
  id bigint generated always as identity primary key,
  level text not null check (level in ('informational', 'warning', 'critical')),
  title text not null,
  message text not null,
  source text not null,
  status text not null default 'open' check (status in ('open', 'acknowledged', 'resolved')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  acknowledged_at timestamptz,
  resolved_at timestamptz
);

create index if not exists admin_alerts_status_created_idx
  on public.admin_alerts(status, created_at desc);

alter table public.user_activity_events enable row level security;
alter table public.api_request_logs enable row level security;
alter table public.background_job_logs enable row level security;
alter table public.system_metrics_snapshots enable row level security;
alter table public.admin_alerts enable row level security;

grant all privileges on table public.user_activity_events to service_role;
grant all privileges on table public.api_request_logs to service_role;
grant all privileges on table public.background_job_logs to service_role;
grant all privileges on table public.system_metrics_snapshots to service_role;
grant all privileges on table public.admin_alerts to service_role;

grant usage, select on sequence public.user_activity_events_id_seq to service_role;
grant usage, select on sequence public.api_request_logs_id_seq to service_role;
grant usage, select on sequence public.background_job_logs_id_seq to service_role;
grant usage, select on sequence public.system_metrics_snapshots_id_seq to service_role;
grant usage, select on sequence public.admin_alerts_id_seq to service_role;

create or replace function public.admin_is_authorized()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.admin_roles
    where user_id = auth.uid()
      and role in ('super_admin', 'admin', 'viewer')
  );
$$;

revoke all on function public.admin_is_authorized() from public, anon, authenticated;
grant execute on function public.admin_is_authorized() to authenticated, service_role;

create or replace function public.get_admin_database_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  result jsonb;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     and not public.admin_is_authorized() then
    raise exception 'Administrator authorization required';
  end if;

  select jsonb_build_object(
    'database_bytes', pg_database_size(current_database()),
    'database_size', pg_size_pretty(pg_database_size(current_database())),
    'table_count', (
      select count(*)
      from pg_stat_user_tables
      where schemaname = 'public'
    ),
    'schema_count', (
      select count(*)
      from information_schema.schemata
      where schema_name not in ('pg_catalog', 'information_schema')
    ),
    'estimated_public_records', (
      select coalesce(sum(n_live_tup), 0)
      from pg_stat_user_tables
      where schemaname = 'public'
    ),
    'captured_at', now()
  ) into result;

  return result;
end;
$$;

revoke all on function public.get_admin_database_overview() from public, anon;
grant execute on function public.get_admin_database_overview() to authenticated, service_role;

create or replace function public.get_admin_table_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     and not public.admin_is_authorized() then
    raise exception 'Administrator authorization required';
  end if;

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'schema', s.schemaname,
        'table_name', s.relname,
        'estimated_rows', s.n_live_tup,
        'table_bytes', pg_relation_size(s.relid),
        'index_bytes', pg_indexes_size(s.relid),
        'total_bytes', pg_total_relation_size(s.relid),
        'last_analyzed', s.last_analyze,
        'last_auto_analyzed', s.last_autoanalyze
      )
      order by pg_total_relation_size(s.relid) desc
    )
    from pg_stat_user_tables s
    where s.schemaname = 'public'
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.get_admin_table_stats() from public, anon;
grant execute on function public.get_admin_table_stats() to authenticated, service_role;
