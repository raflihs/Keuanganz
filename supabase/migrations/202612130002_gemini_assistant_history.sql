create table public.ai_assistant_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  question text not null check (length(btrim(question)) between 2 and 1000),
  answer text not null check (length(btrim(answer)) between 2 and 12000),
  model text not null check (length(model) between 1 and 80),
  created_at timestamptz not null default now()
);

create index ai_assistant_history_user_created_idx
  on public.ai_assistant_history(user_id, created_at desc);

alter table public.ai_assistant_history enable row level security;

create policy ai_assistant_history_select_own
  on public.ai_assistant_history for select to authenticated
  using (user_id = auth.uid());

create policy ai_assistant_history_insert_own
  on public.ai_assistant_history for insert to authenticated
  with check (user_id = auth.uid());

revoke all on table public.ai_assistant_history from public, anon;
grant select, insert on table public.ai_assistant_history to authenticated;
