create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  currency text not null default 'IDR',
  timezone text not null default 'Asia/Jakarta',
  appearance text not null default 'dark' check (appearance in ('dark', 'light', 'system')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  type text not null check (type in ('cash', 'bank', 'ewallet', 'custom')),
  initial_balance numeric(18,2) not null default 0,
  currency text not null default 'IDR',
  color text not null default '#31d6a0',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, id),
  unique(user_id, name)
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  type text not null check (type in ('income', 'expense')),
  icon text,
  color text not null default '#31d6a0',
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, id),
  unique(user_id, type, name)
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('income', 'expense', 'transfer')),
  amount numeric(18,2) not null check (amount > 0),
  category_id uuid,
  account_id uuid not null,
  transfer_account_id uuid,
  occurred_at timestamptz not null default now(),
  payment_method text,
  description text not null check (length(description) between 1 and 180),
  notes text,
  status text not null default 'active' check (status in ('active', 'void')),
  source text not null default 'web' check (source in ('web', 'telegram', 'import')),
  idempotency_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, id),
  unique(user_id, idempotency_key),
  foreign key (user_id, account_id) references public.accounts(user_id, id) on delete restrict,
  foreign key (user_id, category_id) references public.categories(user_id, id) on delete restrict,
  foreign key (user_id, transfer_account_id) references public.accounts(user_id, id) on delete restrict,
  check ((type = 'transfer' and transfer_account_id is not null and transfer_account_id <> account_id and category_id is null)
    or (type <> 'transfer' and transfer_account_id is null))
);

create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category_id uuid,
  name text not null,
  amount numeric(18,2) not null check (amount > 0),
  period_start date not null,
  period_end date not null,
  alert_80_sent_at timestamptz,
  alert_100_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, category_id) references public.categories(user_id, id) on delete cascade,
  check (period_end >= period_start),
  unique(user_id, category_id, period_start)
);

create table public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 100),
  target_amount numeric(18,2) not null check (target_amount > 0),
  current_amount numeric(18,2) not null default 0 check (current_amount >= 0),
  deadline date,
  status text not null default 'active' check (status in ('active', 'completed', 'paused')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, id)
);

create table public.savings_contributions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  goal_id uuid not null,
  amount numeric(18,2) not null check (amount > 0),
  account_id uuid,
  contributed_at timestamptz not null default now(),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, goal_id) references public.savings_goals(user_id, id) on delete cascade,
  foreign key (user_id, account_id) references public.accounts(user_id, id) on delete restrict
);

create table public.recurring_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('income', 'expense')),
  amount numeric(18,2) not null check (amount > 0),
  category_id uuid,
  account_id uuid not null,
  description text not null,
  frequency text not null check (frequency in ('weekly', 'monthly', 'yearly')),
  next_occurrence date not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, category_id) references public.categories(user_id, id) on delete restrict,
  foreign key (user_id, account_id) references public.accounts(user_id, id) on delete restrict
);

create table public.tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, id),
  unique(user_id, name)
);

create table public.transaction_tags (
  user_id uuid not null references auth.users(id) on delete cascade,
  transaction_id uuid not null,
  tag_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key(transaction_id, tag_id),
  foreign key (user_id, transaction_id) references public.transactions(user_id, id) on delete cascade,
  foreign key (user_id, tag_id) references public.tags(user_id, id) on delete cascade
);

create table public.telegram_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  telegram_user_id bigint unique,
  telegram_chat_id bigint,
  link_code_hash text unique,
  link_code_expires_at timestamptz,
  linked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  transaction_recorded boolean not null default true,
  budget_alerts boolean not null default true,
  large_expense_alerts boolean not null default true,
  large_expense_threshold numeric(18,2) not null default 1000000 check (large_expense_threshold > 0),
  daily_reminder boolean not null default false,
  nightly_summary boolean not null default false,
  bill_reminders boolean not null default true,
  goal_reached boolean not null default true,
  updated_at timestamptz not null default now()
);

create table public.bills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  amount numeric(18,2) not null check (amount > 0),
  due_date date not null,
  is_paid boolean not null default false,
  reminder_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  transaction_id uuid,
  action text not null check (action in ('insert', 'update', 'delete')),
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);

create table public.telegram_pending_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  telegram_user_id bigint not null,
  transaction_data jsonb not null,
  awaiting_edit boolean not null default false,
  expires_at timestamptz not null default (now() + interval '10 minutes'),
  created_at timestamptz not null default now()
);

create table public.telegram_updates (
  update_id bigint primary key,
  received_at timestamptz not null default now()
);

create table public.telegram_rate_limits (
  rate_key text primary key,
  window_started_at timestamptz not null,
  request_count integer not null
);

create or replace function public.consume_telegram_rate_limit(p_key text, p_limit integer default 30, p_window_seconds integer default 60)
returns boolean language plpgsql security definer set search_path = public as $$
declare allowed boolean;
begin
  insert into public.telegram_rate_limits(rate_key, window_started_at, request_count)
  values (p_key, now(), 1)
  on conflict (rate_key) do update
  set request_count = case
      when telegram_rate_limits.window_started_at <= now() - make_interval(secs => p_window_seconds) then 1
      else telegram_rate_limits.request_count + 1
    end,
    window_started_at = case
      when telegram_rate_limits.window_started_at <= now() - make_interval(secs => p_window_seconds) then now()
      else telegram_rate_limits.window_started_at
    end
  returning request_count <= p_limit into allowed;
  return allowed;
end;
$$;
revoke all on function public.consume_telegram_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_telegram_rate_limit(text, integer, integer) to service_role;

create or replace function public.audit_transaction_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_logs(user_id, transaction_id, action, old_data, new_data)
  values (
    coalesce(new.user_id, old.user_id),
    coalesce(new.id, old.id),
    lower(tg_op),
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else null end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) else null end
  );
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create or replace function public.validate_financial_category()
returns trigger language plpgsql set search_path = public as $$
declare expected_type text;
begin
  if new.category_id is null then return new; end if;
  select type into expected_type from public.categories
  where id = new.category_id and user_id = new.user_id;
  if expected_type is null or expected_type <> new.type then
    raise exception 'Category type must match the financial record type.';
  end if;
  return new;
end;
$$;

create or replace function public.prevent_used_category_type_change()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.type = old.type then return new; end if;
  if exists (select 1 from public.transactions where category_id = old.id and user_id = old.user_id)
    or exists (select 1 from public.recurring_transactions where category_id = old.id and user_id = old.user_id)
    or exists (select 1 from public.budgets where category_id = old.id and user_id = old.user_id) then
    raise exception 'Cannot change category type while it is used.';
  end if;
  return new;
end;
$$;

create or replace function public.validate_budget_category()
returns trigger language plpgsql set search_path = public as $$
declare expected_type text;
begin
  if new.category_id is null then return new; end if;
  select type into expected_type from public.categories
  where id = new.category_id and user_id = new.user_id;
  if expected_type is distinct from 'expense' then
    raise exception 'Budget categories must be expense categories.';
  end if;
  return new;
end;
$$;

create or replace function public.apply_savings_contribution()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update public.savings_goals
    set current_amount = current_amount + new.amount,
        status = case when current_amount + new.amount >= target_amount then 'completed' else status end,
        updated_at = now()
    where id = new.goal_id and user_id = new.user_id;
    return new;
  elsif tg_op = 'DELETE' then
    update public.savings_goals
    set current_amount = greatest(0, current_amount - old.amount),
        status = case when current_amount - old.amount < target_amount then 'active' else status end,
        updated_at = now()
    where id = old.goal_id and user_id = old.user_id;
    return old;
  end if;
  update public.savings_goals
  set current_amount = greatest(0, current_amount - old.amount) + new.amount,
      status = case when greatest(0, current_amount - old.amount) + new.amount >= target_amount then 'completed' else 'active' end,
      updated_at = now()
  where id = new.goal_id and user_id = new.user_id;
  return new;
end;
$$;

create or replace function public.initialize_finora_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(user_id, full_name) values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''));
  insert into public.notification_preferences(user_id) values (new.id);
  insert into public.categories(user_id, name, type, is_default) values
    (new.id, 'Gaji', 'income', true), (new.id, 'Freelance', 'income', true),
    (new.id, 'Bisnis', 'income', true), (new.id, 'Bonus', 'income', true),
    (new.id, 'Investasi', 'income', true), (new.id, 'Hadiah', 'income', true),
    (new.id, 'Lainnya', 'income', true), (new.id, 'Makanan', 'expense', true),
    (new.id, 'Transportasi', 'expense', true), (new.id, 'Kost', 'expense', true),
    (new.id, 'Tagihan', 'expense', true), (new.id, 'Belanja', 'expense', true),
    (new.id, 'Kesehatan', 'expense', true), (new.id, 'Hiburan', 'expense', true),
    (new.id, 'Pendidikan', 'expense', true), (new.id, 'Tabungan', 'expense', true),
    (new.id, 'Keluarga', 'expense', true), (new.id, 'Lainnya', 'expense', true);
  return new;
end;
$$;
create trigger on_auth_user_created_finora after insert on auth.users
for each row execute function public.initialize_finora_user();

insert into public.profiles(user_id, full_name)
select id, coalesce(raw_user_meta_data->>'full_name', '') from auth.users
on conflict (user_id) do nothing;
insert into public.notification_preferences(user_id)
select id from auth.users
on conflict (user_id) do nothing;
insert into public.categories(user_id, name, type, is_default)
select users.id, defaults.name, defaults.type, true
from auth.users users
cross join (values
  ('Gaji', 'income'), ('Freelance', 'income'), ('Bisnis', 'income'), ('Bonus', 'income'),
  ('Investasi', 'income'), ('Hadiah', 'income'), ('Lainnya', 'income'),
  ('Makanan', 'expense'), ('Transportasi', 'expense'), ('Kost', 'expense'),
  ('Tagihan', 'expense'), ('Belanja', 'expense'), ('Kesehatan', 'expense'),
  ('Hiburan', 'expense'), ('Pendidikan', 'expense'), ('Tabungan', 'expense'),
  ('Keluarga', 'expense'), ('Lainnya', 'expense')
) as defaults(name, type)
on conflict (user_id, type, name) do nothing;

create or replace function public.get_financial_totals(p_start timestamptz, p_end timestamptz)
returns table(total_income numeric, total_expense numeric, total_balance numeric, total_savings numeric)
language sql stable security invoker set search_path = public as $$
  select
    coalesce((select sum(amount) from public.transactions where user_id = auth.uid() and status = 'active' and type = 'income' and occurred_at between p_start and p_end), 0),
    coalesce((select sum(amount) from public.transactions where user_id = auth.uid() and status = 'active' and type = 'expense' and occurred_at between p_start and p_end), 0),
    coalesce((select sum(initial_balance) from public.accounts where user_id = auth.uid()), 0)
      + coalesce((select sum(case when type = 'income' then amount when type = 'expense' then -amount else 0 end) from public.transactions where user_id = auth.uid() and status = 'active'), 0),
    coalesce((select sum(current_amount) from public.savings_goals where user_id = auth.uid()), 0);
$$;

create or replace function public.get_account_balances()
returns table(id uuid, name text, type text, initial_balance numeric, balance numeric, color text, is_active boolean)
language sql stable security invoker set search_path = public as $$
  select a.id, a.name, a.type, a.initial_balance,
    a.initial_balance + coalesce(sum(case
      when t.account_id = a.id and t.type = 'income' then t.amount
      when t.account_id = a.id and t.type in ('expense', 'transfer') then -t.amount
      when t.transfer_account_id = a.id and t.type = 'transfer' then t.amount
      else 0
    end), 0),
    a.color, a.is_active
  from public.accounts a
  left join public.transactions t on t.user_id = a.user_id and t.status = 'active'
  where a.user_id = auth.uid() and a.is_active
  group by a.id, a.name, a.type, a.initial_balance, a.color, a.is_active, a.created_at
  order by a.created_at;
$$;

create or replace function public.create_telegram_link_code(p_code_hash text, p_expires_at timestamptz)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if p_code_hash is null
    or p_expires_at is null
    or p_code_hash !~ '^[a-f0-9]{64}$'
    or p_expires_at <= now()
    or p_expires_at > now() + interval '10 minutes' then
    raise exception 'Invalid Telegram link code.' using errcode = '22023';
  end if;

  insert into public.telegram_connections as connection(user_id, link_code_hash, link_code_expires_at)
  values (auth.uid(), p_code_hash, p_expires_at)
  on conflict (user_id) do update
  set link_code_hash = excluded.link_code_hash,
      link_code_expires_at = excluded.link_code_expires_at
  where connection.telegram_user_id is null;
  return found;
end;
$$;

create or replace function public.unlink_telegram_account()
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  update public.telegram_connections
  set telegram_user_id = null, telegram_chat_id = null, linked_at = null,
      link_code_hash = null, link_code_expires_at = null
  where user_id = auth.uid();
end;
$$;

revoke all on function public.get_financial_totals(timestamptz, timestamptz) from public, anon;
revoke all on function public.get_account_balances() from public, anon;
grant execute on function public.get_financial_totals(timestamptz, timestamptz) to authenticated;
grant execute on function public.get_account_balances() to authenticated;
revoke all on function public.create_telegram_link_code(text, timestamptz) from public, anon;
revoke all on function public.unlink_telegram_account() from public, anon;
grant execute on function public.create_telegram_link_code(text, timestamptz) to authenticated;
grant execute on function public.unlink_telegram_account() to authenticated;

create trigger transactions_audit after insert or update or delete on public.transactions
for each row execute function public.audit_transaction_change();
create trigger transactions_validate_category before insert or update on public.transactions
for each row execute function public.validate_financial_category();
create trigger budgets_validate_category before insert or update on public.budgets
for each row execute function public.validate_budget_category();
create trigger recurring_validate_category before insert or update on public.recurring_transactions
for each row execute function public.validate_financial_category();
create trigger categories_protect_used_type before update of type on public.categories
for each row execute function public.prevent_used_category_type_change();
create trigger savings_contribution_apply after insert or update or delete on public.savings_contributions
for each row execute function public.apply_savings_contribution();

create index transactions_user_occurred_idx on public.transactions(user_id, occurred_at desc) where status = 'active';
create index transactions_user_type_date_idx on public.transactions(user_id, type, occurred_at desc) where status = 'active';
create index transactions_user_category_idx on public.transactions(user_id, category_id, occurred_at desc) where status = 'active';
create index accounts_user_active_idx on public.accounts(user_id, is_active);
create index budgets_user_period_idx on public.budgets(user_id, period_start, period_end);
create index savings_goals_user_status_idx on public.savings_goals(user_id, status);
create index savings_contributions_user_goal_idx on public.savings_contributions(user_id, goal_id, contributed_at desc);
create index recurring_user_next_idx on public.recurring_transactions(user_id, next_occurrence) where is_active;
create index telegram_pending_expiry_idx on public.telegram_pending_transactions(expires_at);
create index audit_logs_user_created_idx on public.audit_logs(user_id, created_at desc);

do $$
declare table_name text;
begin
  foreach table_name in array array[
    'profiles', 'accounts', 'categories', 'transactions', 'budgets',
    'savings_goals', 'savings_contributions', 'recurring_transactions',
    'tags', 'transaction_tags',
    'notification_preferences', 'bills'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('create policy %I on public.%I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', table_name || '_own_data', table_name);
  end loop;
end $$;

create policy telegram_connections_read_own on public.telegram_connections
for select to authenticated using (user_id = auth.uid());
alter table public.audit_logs enable row level security;
create policy audit_logs_read_own on public.audit_logs for select using (user_id = auth.uid());
alter table public.telegram_pending_transactions enable row level security;
alter table public.telegram_updates enable row level security;
alter table public.telegram_rate_limits enable row level security;

do $$
declare table_name text;
begin
  foreach table_name in array array[
    'profiles', 'accounts', 'categories', 'transactions', 'budgets',
    'savings_goals', 'recurring_transactions', 'telegram_connections',
    'notification_preferences', 'bills', 'savings_contributions', 'transaction_tags', 'tags'
  ] loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', table_name || '_set_updated_at', table_name);
  end loop;
end $$;

alter publication supabase_realtime add table public.transactions;
