alter table public.audit_logs
  add column if not exists entity_type text,
  add column if not exists entity_id uuid;

alter table public.notification_preferences
  add column if not exists anomaly_alerts boolean not null default true;

create index if not exists audit_logs_entity_idx
  on public.audit_logs(user_id, entity_type, entity_id, created_at desc);

alter table public.savings_contributions
  add column if not exists automation_rule_id uuid,
  add column if not exists source_transaction_id uuid;

create table public.financial_anomalies (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  transaction_id uuid not null,
  kind text not null check (kind in ('possible_duplicate', 'unusual_expense', 'category_spike')),
  fingerprint text not null,
  severity text not null check (severity in ('low', 'medium', 'high')),
  description text not null,
  details jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open', 'ignored', 'confirmed')),
  detected_at timestamptz not null default now(),
  resolved_at timestamptz,
  foreign key (user_id, transaction_id) references public.transactions(user_id, id) on delete cascade,
  unique (user_id, fingerprint),
  unique (user_id, id)
);

create table public.automation_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 100),
  rule_type text not null check (rule_type in ('income_to_savings', 'low_account_balance')),
  category_id uuid,
  goal_id uuid,
  account_id uuid,
  percentage numeric(5,2),
  threshold_amount numeric(18,2),
  is_active boolean not null default true,
  last_triggered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, category_id) references public.categories(user_id, id) on delete cascade,
  foreign key (user_id, goal_id) references public.savings_goals(user_id, id) on delete cascade,
  foreign key (user_id, account_id) references public.accounts(user_id, id) on delete cascade,
  check (
    (rule_type = 'income_to_savings' and category_id is not null and goal_id is not null
      and percentage is not null and percentage > 0 and percentage <= 100
      and account_id is null and threshold_amount is null)
    or
    (rule_type = 'low_account_balance' and account_id is not null
      and threshold_amount is not null and threshold_amount > 0
      and category_id is null and goal_id is null and percentage is null)
  )
);

create table public.automation_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  rule_id uuid not null,
  event_key text not null,
  event_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  foreign key (user_id, rule_id) references public.automation_rules(user_id, id) on delete cascade,
  unique (rule_id, event_key)
);

create table public.ai_assistant_rate_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_started_at timestamptz not null default now(),
  request_count integer not null default 0 check (request_count >= 0)
);

alter table public.ai_assistant_rate_limits enable row level security;
revoke all on table public.ai_assistant_rate_limits from public, anon, authenticated;

create or replace function public.consume_ai_assistant_rate_limit()
returns boolean language plpgsql security definer set search_path = public as $$
declare
  current_user_id uuid := auth.uid();
  allowed boolean;
begin
  if current_user_id is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  insert into public.ai_assistant_rate_limits(user_id, window_started_at, request_count)
  values (current_user_id, now(), 1)
  on conflict (user_id) do update
  set request_count = case
        when ai_assistant_rate_limits.window_started_at <= now() - interval '1 hour' then 1
        else ai_assistant_rate_limits.request_count + 1
      end,
      window_started_at = case
        when ai_assistant_rate_limits.window_started_at <= now() - interval '1 hour' then now()
        else ai_assistant_rate_limits.window_started_at
      end
  returning request_count <= 10 into allowed;

  return allowed;
end;
$$;

create or replace function public.validate_automation_rule()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  category_type text;
  goal_status text;
  account_active boolean;
begin
  if tg_op = 'UPDATE'
    and new.rule_type = old.rule_type
    and new.category_id is not distinct from old.category_id
    and new.goal_id is not distinct from old.goal_id
    and new.account_id is not distinct from old.account_id then
    return new;
  end if;
  if new.rule_type = 'income_to_savings' then
    select type into category_type from public.categories
    where id = new.category_id and user_id = new.user_id and is_active;
    select status into goal_status from public.savings_goals
    where id = new.goal_id and user_id = new.user_id;
    if category_type is distinct from 'income' then
      raise exception 'Income allocation rules require an active income category.';
    end if;
    if goal_status is distinct from 'active' then
      raise exception 'Income allocation rules require an active savings goal.';
    end if;
  elsif new.rule_type = 'low_account_balance' then
    select is_active into account_active from public.accounts
    where id = new.account_id and user_id = new.user_id;
    if account_active is distinct from true then
      raise exception 'Low-balance rules require an active account.';
    end if;
  end if;
  return new;
end;
$$;

create unique index if not exists savings_contributions_automation_once_idx
  on public.savings_contributions(automation_rule_id, source_transaction_id)
  where automation_rule_id is not null and source_transaction_id is not null;

create index if not exists financial_anomalies_user_status_idx
  on public.financial_anomalies(user_id, status, detected_at desc);
create index if not exists automation_rules_active_type_idx
  on public.automation_rules(rule_type, is_active, user_id);
create index if not exists automation_events_user_created_idx
  on public.automation_events(user_id, created_at desc);

alter table public.savings_contributions
  add constraint savings_contributions_automation_rule_fk
  foreign key (automation_rule_id) references public.automation_rules(id) on delete set null,
  add constraint savings_contributions_source_transaction_fk
  foreign key (source_transaction_id) references public.transactions(id) on delete set null;

create or replace function public.audit_transaction_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_logs(user_id, transaction_id, entity_type, entity_id, action, old_data, new_data)
  values (
    coalesce(new.user_id, old.user_id),
    coalesce(new.id, old.id),
    'transaction',
    coalesce(new.id, old.id),
    lower(tg_op),
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else null end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) else null end
  );
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create or replace function public.audit_financial_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  old_record jsonb;
  new_record jsonb;
  record_data jsonb;
  owner_id uuid;
  object_id uuid;
begin
  old_record := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else null end;
  new_record := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) else null end;
  record_data := coalesce(new_record, old_record);
  owner_id := (record_data->>'user_id')::uuid;
  object_id := coalesce((record_data->>'id')::uuid, owner_id);
  insert into public.audit_logs(user_id, entity_type, entity_id, action, old_data, new_data)
  values (owner_id, tg_table_name, object_id, lower(tg_op), old_record, new_record);
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create or replace function public.apply_income_savings_rules()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  rule record;
  contribution numeric(18,2);
begin
  if tg_op = 'UPDATE' then
    delete from public.savings_contributions
    where user_id = old.user_id and source_transaction_id = old.id and automation_rule_id is not null;
  end if;
  if new.type <> 'income' or new.category_id is null then
    return new;
  end if;
  if new.status <> 'active' then return new; end if;
  for rule in
    select rules.id, rules.goal_id, rules.percentage
    from public.automation_rules rules
    join public.categories categories on categories.id = rules.category_id and categories.user_id = rules.user_id and categories.is_active
    join public.savings_goals goals on goals.id = rules.goal_id and goals.user_id = rules.user_id and goals.status = 'active'
    where rules.user_id = new.user_id and rules.rule_type = 'income_to_savings'
      and rules.is_active and rules.category_id = new.category_id
  loop
    contribution := round(new.amount * rule.percentage / 100, 2);
    if contribution > 0 then
      insert into public.savings_contributions(
        user_id, goal_id, amount, account_id, note, automation_rule_id, source_transaction_id
      )
      values (
        new.user_id, rule.goal_id, contribution, new.account_id,
        'Alokasi otomatis dari transaksi pemasukan', rule.id, new.id
      )
      on conflict (automation_rule_id, source_transaction_id)
        where automation_rule_id is not null and source_transaction_id is not null
      do nothing;
    end if;
  end loop;
  return new;
end;
$$;

drop trigger if exists transactions_apply_income_savings_rules on public.transactions;
create trigger transactions_apply_income_savings_rules
after insert or update of status, type, category_id, amount on public.transactions
for each row execute function public.apply_income_savings_rules();

do $$
declare table_name text;
begin
  foreach table_name in array array[
    'accounts', 'categories', 'budgets', 'savings_goals',
    'savings_contributions', 'recurring_transactions', 'profiles',
    'notification_preferences', 'bills', 'automation_rules'
  ] loop
    execute format('drop trigger if exists %I on public.%I', table_name || '_audit_change', table_name);
    execute format(
      'create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_financial_change()',
      table_name || '_audit_change', table_name
    );
  end loop;
end $$;

do $$
declare table_name text;
begin
  foreach table_name in array array['financial_anomalies', 'automation_rules', 'automation_events'] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format(
      'create policy %I on public.%I for all using (user_id = auth.uid()) with check (user_id = auth.uid())',
      table_name || '_own_data', table_name
    );
  end loop;
end $$;

grant select, insert, update, delete on table
  public.financial_anomalies, public.automation_rules, public.automation_events
to authenticated;
grant all privileges on table
  public.financial_anomalies, public.automation_rules, public.automation_events
to service_role;

create trigger automation_rules_set_updated_at
before update on public.automation_rules
for each row execute function public.set_updated_at();

create trigger automation_rules_validate
before insert or update on public.automation_rules
for each row execute function public.validate_automation_rule();

revoke all on function public.apply_income_savings_rules() from public, anon, authenticated;
revoke all on function public.audit_financial_change() from public, anon, authenticated;
revoke all on function public.validate_automation_rule() from public, anon, authenticated;
revoke all on function public.consume_ai_assistant_rate_limit() from public, anon;
grant execute on function public.consume_ai_assistant_rate_limit() to authenticated;
