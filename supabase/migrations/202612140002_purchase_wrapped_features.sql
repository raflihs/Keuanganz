alter table public.profiles
  add column if not exists feature_preferences jsonb not null default '{
    "purchase_decision": true,
    "automatic_categorization": true,
    "spending_heatmap": true,
    "sankey_cash_flow": true,
    "financial_timeline": true,
    "budget_comparison": true,
    "expense_leaderboard": true,
    "monthly_wrapped": true,
    "custom_dashboard": true
  }'::jsonb,
  add constraint profiles_feature_preferences_object
    check (jsonb_typeof(feature_preferences) = 'object');

create table if not exists public.transaction_category_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  normalized_pattern text not null check (length(normalized_pattern) between 1 and 80),
  category_id uuid not null,
  source text not null default 'user' check (source in ('user', 'learned')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, normalized_pattern),
  foreign key (user_id, category_id) references public.categories(user_id, id) on delete cascade
);

create index if not exists transaction_category_rules_user_active_idx
  on public.transaction_category_rules(user_id, is_active);

create table if not exists public.dashboard_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  widget_order text[] not null default array[
    'spending_heatmap', 'sankey_cash_flow', 'financial_timeline',
    'budget_comparison', 'expense_leaderboard'
  ],
  updated_at timestamptz not null default now()
);

create table if not exists public.monthly_financial_wrapped (
  user_id uuid not null references auth.users(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  snapshot jsonb not null,
  motivation text not null,
  motivation_source text not null default 'fallback' check (motivation_source in ('gemini', 'fallback')),
  generated_at timestamptz not null default now(),
  primary key (user_id, month)
);

create table if not exists public.monthly_wrapped_ai_runs (
  user_id uuid not null references auth.users(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  claimed_at timestamptz not null default now(),
  primary key (user_id, month)
);

alter table public.transaction_category_rules enable row level security;
alter table public.dashboard_preferences enable row level security;
alter table public.monthly_financial_wrapped enable row level security;
alter table public.monthly_wrapped_ai_runs enable row level security;

create policy transaction_category_rules_own_data on public.transaction_category_rules
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy dashboard_preferences_own_data on public.dashboard_preferences
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy monthly_financial_wrapped_own_data on public.monthly_financial_wrapped
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy monthly_wrapped_ai_runs_own_data on public.monthly_wrapped_ai_runs
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update, delete on table
  public.transaction_category_rules,
  public.dashboard_preferences,
  public.monthly_financial_wrapped,
  public.monthly_wrapped_ai_runs
to authenticated;
grant all privileges on table
  public.transaction_category_rules,
  public.dashboard_preferences,
  public.monthly_financial_wrapped,
  public.monthly_wrapped_ai_runs
to service_role;

create trigger transaction_category_rules_set_updated_at
before update on public.transaction_category_rules
for each row execute function public.set_updated_at();
create trigger dashboard_preferences_set_updated_at
before update on public.dashboard_preferences
for each row execute function public.set_updated_at();
