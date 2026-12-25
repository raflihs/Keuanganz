create table if not exists public.admin_audit_logs (
  id bigint generated always as identity primary key,
  admin_id uuid references auth.users(id) on delete set null,
  action text not null check (length(action) between 1 and 100),
  module text not null check (length(module) between 1 and 100),
  status text not null check (status in ('success', 'failed', 'blocked')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists admin_audit_logs_created_idx
  on public.admin_audit_logs(created_at desc);
create index if not exists admin_audit_logs_admin_created_idx
  on public.admin_audit_logs(admin_id, created_at desc);

alter table public.admin_audit_logs enable row level security;
grant all privileges on table public.admin_audit_logs to service_role;
grant usage, select on sequence public.admin_audit_logs_id_seq to service_role;

create table if not exists public.database_integrity_scans (
  id uuid primary key default gen_random_uuid(),
  initiated_by uuid references auth.users(id) on delete set null,
  status text not null check (status in ('running', 'completed', 'failed')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  findings_count integer not null default 0,
  critical_count integer not null default 0,
  warning_count integer not null default 0,
  information_count integer not null default 0,
  summary jsonb not null default '{}'::jsonb
);

create index if not exists database_integrity_scans_started_idx
  on public.database_integrity_scans(started_at desc);

alter table public.database_integrity_scans enable row level security;
grant all privileges on table public.database_integrity_scans to service_role;

create table if not exists public.database_integrity_findings (
  id uuid primary key default gen_random_uuid(),
  scan_id uuid not null references public.database_integrity_scans(id) on delete cascade,
  severity text not null check (severity in ('critical', 'warning', 'information')),
  code text not null check (length(code) between 1 and 100),
  title text not null check (length(title) between 1 and 180),
  description text not null check (length(description) <= 1000),
  recommendation text not null check (length(recommendation) <= 1000),
  entity_type text,
  entity_id text,
  status text not null default 'open' check (status in ('open', 'investigating', 'resolved', 'accepted_risk')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id) on delete set null
);

create index if not exists database_integrity_findings_scan_idx
  on public.database_integrity_findings(scan_id, severity, status);
create index if not exists database_integrity_findings_status_idx
  on public.database_integrity_findings(status, created_at desc);

alter table public.database_integrity_findings enable row level security;
grant all privileges on table public.database_integrity_findings to service_role;

create table if not exists public.suspicious_activity_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  event_type text not null check (length(event_type) between 1 and 100),
  source text not null check (length(source) between 1 and 50),
  risk_level text not null check (risk_level in ('low', 'medium', 'high', 'critical')),
  indicator jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open', 'investigating', 'resolved', 'false_positive')),
  detected_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id) on delete set null
);

create index if not exists suspicious_activity_events_detected_idx
  on public.suspicious_activity_events(detected_at desc);
create index if not exists suspicious_activity_events_status_idx
  on public.suspicious_activity_events(status, risk_level, detected_at desc);

alter table public.suspicious_activity_events enable row level security;
grant all privileges on table public.suspicious_activity_events to service_role;
