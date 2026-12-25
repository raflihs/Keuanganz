create table if not exists public.feature_flags (
  key text primary key,
  label text not null,
  description text,
  enabled boolean not null default false,
  beta boolean not null default false,
  starts_at timestamptz,
  ends_at timestamptz,
  note text,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.feature_flag_assignments (
  id bigint generated always as identity primary key,
  flag_key text not null references public.feature_flags(key) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  group_key text,
  enabled boolean not null,
  note text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((user_id is not null and group_key is null) or (user_id is null and group_key is not null))
);

create index if not exists feature_flag_assignments_lookup_idx
  on public.feature_flag_assignments(flag_key, user_id, group_key);

create table if not exists public.feature_flag_history (
  id bigint generated always as identity primary key,
  flag_key text not null,
  changed_by uuid references auth.users(id) on delete set null,
  old_value jsonb not null default '{}'::jsonb,
  new_value jsonb not null default '{}'::jsonb,
  note text,
  created_at timestamptz not null default now()
);

alter table public.feature_flags enable row level security;
alter table public.feature_flag_assignments enable row level security;
alter table public.feature_flag_history enable row level security;

create policy feature_flags_read_authenticated on public.feature_flags
  for select to authenticated using (true);
create policy feature_flag_assignments_read_own on public.feature_flag_assignments
  for select to authenticated using (user_id = auth.uid());

grant select on table public.feature_flags to authenticated;
grant select on table public.feature_flag_assignments to authenticated;
grant all privileges on table public.feature_flags to service_role;
grant all privileges on table public.feature_flag_assignments to service_role;
grant all privileges on table public.feature_flag_history to service_role;
grant usage, select on sequence public.feature_flag_assignments_id_seq to service_role;
grant usage, select on sequence public.feature_flag_history_id_seq to service_role;

insert into public.feature_flags(key,label,enabled,beta,note)
values
  ('ai_financial_assistant','AI Financial Assistant',true,false,'Terhubung ke Gemini'),
  ('telegram_integration','Telegram Integration',true,false,'Integrasi Telegram Bot'),
  ('financial_reports','Financial Reports',true,false,'Laporan keuangan'),
  ('budget_management','Budget Management',true,false,'Anggaran'),
  ('savings_goals','Savings Goals',true,false,'Target tabungan'),
  ('recurring_transactions','Recurring Transactions',true,false,'Transaksi berulang'),
  ('fund_allocation','Fund Allocation',true,false,'Manajemen dana'),
  ('receipt_ocr','Receipt OCR',false,true,'OCR belum tersedia sebagai provider aktif'),
  ('financial_insights','Financial Insights',true,false,'Wawasan keuangan'),
  ('notification_center','Notification Center',true,false,'Notifikasi'),
  ('beta_features','Beta Features',false,true,'Fitur beta')
on conflict (key) do nothing;

create or replace function public.is_feature_enabled(p_feature text, p_user_id uuid default auth.uid())
returns boolean language plpgsql stable security definer set search_path=public as $$
declare
  flag record;
  assignment record;
begin
  select * into flag from public.feature_flags where key=p_feature;
  if flag is null then return false; end if;
  if flag.enabled=false then return false; end if;
  if flag.starts_at is not null and now()<flag.starts_at then return false; end if;
  if flag.ends_at is not null and now()>flag.ends_at then return false; end if;
  select * into assignment from public.feature_flag_assignments
    where flag_key=p_feature and user_id=p_user_id
    order by created_at desc limit 1;
  if assignment is not null then return assignment.enabled; end if;
  return true;
end;
$$;

revoke all on function public.is_feature_enabled(text,uuid) from public, anon;
grant execute on function public.is_feature_enabled(text,uuid) to authenticated, service_role;

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_number text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null,
  subject text not null,
  description text not null,
  priority text not null default 'normal' check (priority in ('low','normal','high','critical')),
  status text not null default 'open' check (status in ('open','in_progress','waiting_for_user','resolved','closed')),
  assigned_admin_id uuid references auth.users(id) on delete set null,
  first_response_at timestamptz,
  resolved_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(ticket_number)
);

create sequence if not exists public.support_ticket_sequence start 1001;
create or replace function public.set_support_ticket_number()
returns trigger language plpgsql set search_path=public as $$
begin
  if new.ticket_number is null or length(new.ticket_number)=0 then
    new.ticket_number := 'FIN-' || to_char(nextval('public.support_ticket_sequence'),'FM000000');
  end if;
  return new;
end;
$$;
drop trigger if exists support_ticket_number_trigger on public.support_tickets;
create trigger support_ticket_number_trigger before insert on public.support_tickets
for each row execute function public.set_support_ticket_number();

create table if not exists public.support_ticket_messages (
  id bigint generated always as identity primary key,
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  sender_id uuid references auth.users(id) on delete set null,
  sender_role text not null check (sender_role in ('user','admin')),
  message text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.support_ticket_attachments (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  uploaded_by uuid references auth.users(id) on delete set null,
  bucket text not null,
  path text not null,
  mime_type text,
  size_bytes bigint not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.support_ticket_activity (
  id bigint generated always as identity primary key,
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.support_tickets enable row level security;
alter table public.support_ticket_messages enable row level security;
alter table public.support_ticket_attachments enable row level security;
alter table public.support_ticket_activity enable row level security;

create policy support_tickets_owner on public.support_tickets
  for all to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());
create policy support_messages_owner on public.support_ticket_messages
  for all to authenticated using (
    exists(select 1 from public.support_tickets t where t.id=ticket_id and t.user_id=auth.uid())
  ) with check (
    exists(select 1 from public.support_tickets t where t.id=ticket_id and t.user_id=auth.uid())
  );

grant select,insert,update on table public.support_tickets to authenticated;
grant select,insert on table public.support_ticket_messages to authenticated;
grant select,insert on table public.support_ticket_attachments to authenticated;
grant all privileges on table public.support_tickets to service_role;
grant all privileges on table public.support_ticket_messages to service_role;
grant all privileges on table public.support_ticket_attachments to service_role;
grant all privileges on table public.support_ticket_activity to service_role;
grant usage,select on sequence public.support_ticket_messages_id_seq to service_role;
grant usage,select on sequence public.support_ticket_activity_id_seq to service_role;

create table if not exists public.system_health_snapshots (
  id bigint generated always as identity primary key,
  captured_at timestamptz not null default now(),
  database_connected boolean not null,
  storage_connected boolean not null,
  auth_connected boolean not null,
  telegram_configured boolean not null,
  ai_configured boolean not null,
  cron_configured boolean not null,
  metadata jsonb not null default '{}'::jsonb
);

create table if not exists public.backup_logs (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  status text not null check (status in ('scheduled','running','success','failed','unknown')),
  started_at timestamptz,
  completed_at timestamptz,
  size_bytes bigint,
  location text,
  retention_days integer,
  integrity_verified boolean,
  error_message text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.recovery_test_logs (
  id uuid primary key default gen_random_uuid(),
  backup_id uuid references public.backup_logs(id) on delete set null,
  status text not null check (status in ('scheduled','running','success','failed','cancelled')),
  environment text not null,
  started_at timestamptz,
  completed_at timestamptz,
  error_message text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.system_incidents (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text not null,
  severity text not null check (severity in ('critical','high','medium','low')),
  description text not null,
  impact text,
  status text not null default 'open' check (status in ('open','investigating','monitoring','resolved','closed')),
  started_at timestamptz not null default now(),
  resolved_at timestamptz,
  owner_id uuid references auth.users(id) on delete set null,
  resolution text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.system_incident_history (
  id bigint generated always as identity primary key,
  incident_id uuid not null references public.system_incidents(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.maintenance_settings (
  id smallint primary key default 1 check (id=1),
  enabled boolean not null default false,
  message text not null default 'Finora sedang dalam pemeliharaan.',
  estimated_end_at timestamptz,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.maintenance_settings(id,enabled,message)
values (1,false,'Finora sedang dalam pemeliharaan.')
on conflict(id) do nothing;

create table if not exists public.system_reports (
  id uuid primary key default gen_random_uuid(),
  report_type text not null check (report_type in ('daily','weekly','monthly','manual')),
  title text not null,
  content jsonb not null,
  generated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.data_retention_policies (
  id text primary key,
  label text not null,
  table_name text,
  retention_days integer,
  soft_delete boolean not null default true,
  notes text,
  updated_at timestamptz not null default now()
);

insert into public.data_retention_policies(id,label,soft_delete,notes)
values
  ('audit_logs','Log audit dan aktivitas',true,'Retensi disesuaikan kebijakan deployment; tidak dihapus otomatis tanpa konfirmasi.'),
  ('tickets','Tiket dukungan',true,'Lampiran privat dan percakapan hanya untuk pihak berwenang.'),
  ('financial_data','Data keuangan pengguna',true,'Tidak dihapus otomatis; hanya melalui permintaan dan proses pemulihan yang aman.')
on conflict(id) do nothing;

create table if not exists public.data_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  reason text,
  status text not null default 'open' check (status in ('open','review','approved','processing','completed','rejected','cancelled')),
  requested_at timestamptz not null default now(),
  completed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb
);

alter table public.system_health_snapshots enable row level security;
alter table public.backup_logs enable row level security;
alter table public.recovery_test_logs enable row level security;
alter table public.system_incidents enable row level security;
alter table public.system_incident_history enable row level security;
alter table public.maintenance_settings enable row level security;
alter table public.system_reports enable row level security;
alter table public.data_retention_policies enable row level security;
alter table public.data_deletion_requests enable row level security;

create policy maintenance_read_authenticated on public.maintenance_settings
  for select to authenticated using (true);
create policy maintenance_read_anon on public.maintenance_settings
  for select to anon using (true);

create policy data_deletion_requests_owner on public.data_deletion_requests
  for all to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());

grant select on table public.maintenance_settings to anon, authenticated;
grant select,insert,update on table public.data_deletion_requests to authenticated;
grant all privileges on table public.system_health_snapshots to service_role;
grant all privileges on table public.backup_logs to service_role;
grant all privileges on table public.recovery_test_logs to service_role;
grant all privileges on table public.system_incidents to service_role;
grant all privileges on table public.system_incident_history to service_role;
grant all privileges on table public.maintenance_settings to service_role;
grant all privileges on table public.system_reports to service_role;
grant all privileges on table public.data_retention_policies to service_role;
grant all privileges on table public.data_deletion_requests to service_role;

grant usage,select on sequence public.system_health_snapshots_id_seq to service_role;
grant usage,select on sequence public.system_incident_history_id_seq to service_role;
