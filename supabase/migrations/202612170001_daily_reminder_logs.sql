create table public.daily_transaction_reminder_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  reminder_date date not null,
  status text not null check (status in ('sent', 'failed', 'skipped')),
  transaction_count integer not null default 0 check (transaction_count >= 0),
  income_total numeric(18,2) not null default 0 check (income_total >= 0),
  expense_total numeric(18,2) not null default 0 check (expense_total >= 0),
  transfer_count integer not null default 0 check (transfer_count >= 0),
  error_message text,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, reminder_date)
);

create index daily_transaction_reminder_logs_user_date_idx
  on public.daily_transaction_reminder_logs(user_id, reminder_date desc);

alter table public.daily_transaction_reminder_logs enable row level security;

create policy daily_transaction_reminder_logs_read_own
  on public.daily_transaction_reminder_logs for select
  using (user_id = auth.uid());

grant select on table public.daily_transaction_reminder_logs to authenticated;
grant all privileges on table public.daily_transaction_reminder_logs to service_role;
grant usage, select on sequence public.daily_transaction_reminder_logs_id_seq to service_role;
