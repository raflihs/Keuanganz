create table public.system_event_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null check (length(event_type) between 1 and 80),
  status text not null check (status in ('processing', 'processed', 'failed')),
  command text check (command is null or command ~ '^/[a-z0-9_]{1,32}$'),
  channel text check (channel is null or channel in ('private', 'group', 'supergroup')),
  source_id text,
  error_message text check (error_message is null or length(error_message) <= 500),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (user_id, event_type, source_id)
);

create index system_event_logs_user_created_idx
  on public.system_event_logs(user_id, created_at desc);

alter table public.system_event_logs enable row level security;

create policy system_event_logs_read_own
  on public.system_event_logs for select
  using (user_id = auth.uid());

grant select on table public.system_event_logs to authenticated;
grant all privileges on table public.system_event_logs to service_role;
grant usage, select on sequence public.system_event_logs_id_seq to service_role;
