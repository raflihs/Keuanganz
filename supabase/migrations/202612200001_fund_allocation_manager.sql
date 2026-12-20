alter table public.notification_preferences
  add column if not exists fund_payment_reminders boolean not null default true;

create table public.managed_funds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  source text not null check (length(source) between 1 and 100),
  amount_received numeric(18,2) not null check (amount_received > 0),
  received_at date not null,
  account_id uuid not null,
  fund_type text not null check (fund_type in (
    'family_trust', 'work_operations', 'event', 'travel', 'monthly_budget',
    'bill_payment', 'project_business', 'assistance', 'donation', 'personal', 'other'
  )),
  purpose text not null check (length(purpose) between 1 and 1000),
  notes text,
  receipt_path text,
  counts_as_income boolean not null default false,
  income_transaction_id uuid,
  status text not null default 'active' check (status in ('active', 'completed', 'cancelled')),
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, account_id) references public.accounts(user_id, id) on delete restrict,
  foreign key (user_id, income_transaction_id) references public.transactions(user_id, id) on delete restrict,
  unique (income_transaction_id)
);

create table public.fund_allocations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  fund_id uuid not null,
  name text not null check (length(name) between 1 and 120),
  recipient text,
  total_amount numeric(18,2) not null check (total_amount > 0),
  installment_amount numeric(18,2) not null check (installment_amount > 0),
  frequency text not null check (frequency in ('once', 'daily', 'weekly', 'monthly', 'yearly', 'custom')),
  custom_interval_days integer,
  start_date date not null,
  end_date date,
  installment_count integer not null check (installment_count between 1 and 365),
  category_id uuid,
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  notes text,
  status text not null default 'active' check (status in ('active', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, fund_id, id),
  foreign key (user_id, fund_id) references public.managed_funds(user_id, id) on delete cascade,
  foreign key (user_id, category_id) references public.categories(user_id, id) on delete restrict,
  check (round(total_amount, 2) = round(installment_amount * installment_count, 2)),
  check ((frequency = 'custom' and custom_interval_days is not null and custom_interval_days between 1 and 3650)
    or (frequency <> 'custom' and custom_interval_days is null)),
  check (end_date is null or end_date >= start_date)
);

create table public.fund_payment_schedules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  fund_id uuid not null,
  allocation_id uuid not null,
  installment_number integer not null check (installment_number > 0),
  scheduled_amount numeric(18,2) not null check (scheduled_amount > 0),
  due_date date not null,
  status text not null default 'scheduled'
    check (status in ('unpaid', 'scheduled', 'awaiting_confirmation', 'paid', 'overdue', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, allocation_id, installment_number),
  unique (user_id, fund_id, allocation_id, id),
  foreign key (user_id, fund_id) references public.managed_funds(user_id, id) on delete cascade,
  foreign key (user_id, allocation_id) references public.fund_allocations(user_id, id) on delete cascade,
  foreign key (user_id, fund_id, allocation_id) references public.fund_allocations(user_id, fund_id, id) on delete cascade
);

create table public.fund_payment_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  fund_id uuid not null,
  allocation_id uuid not null,
  schedule_id uuid not null,
  transaction_id uuid not null,
  account_id uuid not null,
  amount_actual numeric(18,2) not null check (amount_actual > 0),
  payment_method text,
  paid_at timestamptz not null,
  notes text,
  created_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, schedule_id),
  unique (transaction_id),
  foreign key (user_id, fund_id) references public.managed_funds(user_id, id) on delete restrict,
  foreign key (user_id, fund_id, allocation_id) references public.fund_allocations(user_id, fund_id, id) on delete restrict,
  foreign key (user_id, fund_id, allocation_id, schedule_id) references public.fund_payment_schedules(user_id, fund_id, allocation_id, id) on delete restrict,
  foreign key (user_id, transaction_id) references public.transactions(user_id, id) on delete restrict,
  foreign key (user_id, account_id) references public.accounts(user_id, id) on delete restrict
);

create table public.fund_returns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  fund_id uuid not null,
  transaction_id uuid not null,
  account_id uuid not null,
  amount numeric(18,2) not null check (amount > 0),
  returned_at timestamptz not null,
  notes text,
  created_at timestamptz not null default now(),
  unique (user_id, id),
  unique (transaction_id),
  foreign key (user_id, fund_id) references public.managed_funds(user_id, id) on delete restrict,
  foreign key (user_id, transaction_id) references public.transactions(user_id, id) on delete restrict,
  foreign key (user_id, account_id) references public.accounts(user_id, id) on delete restrict
);

create table public.fund_activity_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  fund_id uuid not null,
  entity_type text not null,
  entity_id uuid not null,
  action text not null check (action in ('insert', 'update', 'delete')),
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now(),
  foreign key (user_id, fund_id) references public.managed_funds(user_id, id) on delete cascade
);

create table public.fund_notification_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  schedule_id uuid not null,
  notification_key text not null,
  status text not null check (status in ('sent', 'failed')),
  sent_at timestamptz,
  error_message text,
  created_at timestamptz not null default now(),
  unique (schedule_id, notification_key),
  foreign key (user_id, schedule_id) references public.fund_payment_schedules(user_id, id) on delete cascade
);

create table public.fund_alert_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  fund_id uuid not null,
  alert_key text not null,
  status text not null check (status in ('sent', 'failed')),
  sent_at timestamptz,
  error_message text,
  created_at timestamptz not null default now(),
  unique (fund_id, alert_key),
  foreign key (user_id, fund_id) references public.managed_funds(user_id, id) on delete cascade
);

create table public.telegram_pending_funds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  telegram_user_id bigint not null,
  fund_data jsonb not null,
  awaiting_receipt boolean not null default false,
  receipt_file_id text,
  expires_at timestamptz not null default (now() + interval '10 minutes'),
  created_at timestamptz not null default now()
);

create index managed_funds_user_status_idx on public.managed_funds(user_id, status, received_at desc);
create index managed_funds_user_account_idx on public.managed_funds(user_id, account_id);
create index fund_allocations_user_fund_idx on public.fund_allocations(user_id, fund_id, status);
create index fund_schedules_user_due_idx on public.fund_payment_schedules(user_id, due_date, status);
create index fund_schedules_due_idx on public.fund_payment_schedules(due_date) where status in ('scheduled', 'unpaid', 'overdue');
create index fund_payment_records_user_paid_idx on public.fund_payment_records(user_id, paid_at desc);
create index fund_returns_user_created_idx on public.fund_returns(user_id, returned_at desc);
create index fund_activity_user_created_idx on public.fund_activity_logs(user_id, fund_id, created_at desc);
create index telegram_pending_funds_lookup_idx on public.telegram_pending_funds(user_id, telegram_user_id, expires_at desc);

do $$
declare table_name text;
begin
  foreach table_name in array array[
    'managed_funds', 'fund_allocations', 'fund_payment_schedules',
    'fund_payment_records', 'fund_returns', 'telegram_pending_funds'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format(
      'create policy %I on public.%I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())',
      table_name || '_own_data', table_name
    );
  end loop;
end $$;

alter table public.fund_activity_logs enable row level security;
create policy fund_activity_logs_read_own on public.fund_activity_logs
  for select to authenticated using (user_id = auth.uid());
alter table public.fund_notification_logs enable row level security;
create policy fund_notification_logs_read_own on public.fund_notification_logs
  for select to authenticated using (user_id = auth.uid());
alter table public.fund_alert_logs enable row level security;
create policy fund_alert_logs_read_own on public.fund_alert_logs
  for select to authenticated using (user_id = auth.uid());

grant select, insert, update, delete on table
  public.managed_funds, public.fund_allocations, public.fund_payment_schedules,
  public.fund_payment_records, public.fund_returns, public.telegram_pending_funds
to authenticated;
grant select on table public.fund_activity_logs, public.fund_notification_logs, public.fund_alert_logs to authenticated;
grant all privileges on table
  public.managed_funds, public.fund_allocations, public.fund_payment_schedules,
  public.fund_payment_records, public.fund_returns, public.fund_activity_logs,
  public.fund_notification_logs, public.fund_alert_logs, public.telegram_pending_funds
to service_role;
grant usage, select on sequence
  public.fund_activity_logs_id_seq, public.fund_notification_logs_id_seq, public.fund_alert_logs_id_seq
to service_role;

create or replace function public.log_fund_activity()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  old_record jsonb;
  new_record jsonb;
  record_data jsonb;
  owner_id uuid;
  fund_id_value uuid;
  entity_id_value uuid;
begin
  old_record := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else null end;
  new_record := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) else null end;
  record_data := coalesce(new_record, old_record);
  owner_id := (record_data->>'user_id')::uuid;
  entity_id_value := coalesce((record_data->>'id')::uuid, (record_data->>'schedule_id')::uuid);
  fund_id_value := coalesce((record_data->>'fund_id')::uuid, entity_id_value);
  insert into public.fund_activity_logs(user_id, fund_id, entity_type, entity_id, action, old_data, new_data)
  values (owner_id, fund_id_value, tg_table_name, entity_id_value, lower(tg_op), old_record, new_record);
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

do $$
declare table_name text;
begin
  foreach table_name in array array[
    'managed_funds', 'fund_allocations', 'fund_payment_schedules'
  ] loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I for each row execute function public.log_fund_activity()',
      table_name || '_audit_change', table_name
    );
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
      table_name || '_set_updated_at', table_name
    );
  end loop;
  foreach table_name in array array['fund_payment_records', 'fund_returns'] loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I for each row execute function public.log_fund_activity()',
      table_name || '_audit_change', table_name
    );
  end loop;
end $$;

create or replace function public.create_managed_fund(
  p_fund_id uuid,
  p_name text,
  p_source text,
  p_amount numeric,
  p_received_at date,
  p_account_id uuid,
  p_fund_type text,
  p_purpose text,
  p_notes text,
  p_counts_as_income boolean,
  p_income_category_id uuid,
  p_receipt_path text
)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  owner_id uuid := auth.uid();
  income_category_id uuid;
  income_tx_id uuid;
begin
  if owner_id is null then raise exception 'Authentication required.' using errcode = '42501'; end if;
  if p_receipt_path is not null and p_receipt_path not like owner_id::text || '/' || p_fund_id::text || '/%' then
    raise exception 'Invalid fund receipt path.' using errcode = '22023';
  end if;
  if p_counts_as_income then
    if p_income_category_id is not null then
      select id into income_category_id from public.categories
      where id = p_income_category_id and user_id = owner_id and type = 'income' and is_active;
    else
      select id into income_category_id from public.categories
      where user_id = owner_id and type = 'income' and name = 'Lainnya' and is_active
      order by is_default desc limit 1;
    end if;
    if income_category_id is null then
      raise exception 'Pilih kategori pemasukan aktif untuk dana yang dihitung sebagai pendapatan.' using errcode = '22023';
    end if;
  end if;

  insert into public.managed_funds(
    id, user_id, name, source, amount_received, received_at, account_id,
    fund_type, purpose, notes, receipt_path, counts_as_income
  ) values (
    p_fund_id, owner_id, p_name, p_source, p_amount, p_received_at, p_account_id,
    p_fund_type, p_purpose, nullif(p_notes, ''), p_receipt_path, p_counts_as_income
  );

  if p_counts_as_income then
    income_tx_id := gen_random_uuid();
    insert into public.transactions(
      id, user_id, type, amount, category_id, account_id, occurred_at,
      payment_method, description, notes, receipt_path, source
    ) values (
      income_tx_id, owner_id, 'income', p_amount, income_category_id, p_account_id,
      p_received_at::timestamp at time zone 'Asia/Jakarta', 'Dana',
      left('Penerimaan dana: ' || p_name, 180), nullif(p_notes, ''), p_receipt_path, 'web'
    );
    update public.managed_funds
    set income_transaction_id = income_tx_id
    where id = p_fund_id and user_id = owner_id;
  end if;

  return p_fund_id;
end;
$$;

create or replace function public.create_fund_allocation(
  p_allocation_id uuid,
  p_fund_id uuid,
  p_name text,
  p_recipient text,
  p_installment_amount numeric,
  p_frequency text,
  p_custom_interval_days integer,
  p_dates date[],
  p_category_id uuid,
  p_priority text,
  p_notes text
)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  owner_id uuid := auth.uid();
  received_amount numeric(18,2);
  current_allocations numeric(18,2);
  schedule_date date;
  installment integer := 0;
  allocation_total numeric(18,2);
begin
  if owner_id is null then raise exception 'Authentication required.' using errcode = '42501'; end if;
  if p_dates is null or cardinality(p_dates) < 1 or cardinality(p_dates) > 365 then
    raise exception 'Jadwal alokasi tidak valid.' using errcode = '22023';
  end if;
  if p_frequency = 'once' and cardinality(p_dates) <> 1 then
    raise exception 'Alokasi sekali bayar harus memiliki satu jadwal.' using errcode = '22023';
  end if;
  if p_category_id is not null and not exists (
    select 1 from public.categories where id = p_category_id and user_id = owner_id and type = 'expense' and is_active
  ) then
    raise exception 'Kategori alokasi harus berupa kategori pengeluaran aktif milik Anda.' using errcode = '22023';
  end if;

  select amount_received into received_amount
  from public.managed_funds
  where id = p_fund_id and user_id = owner_id and status = 'active'
  for update;
  if received_amount is null then raise exception 'Dana tidak ditemukan atau sudah ditutup.' using errcode = 'P0002'; end if;

  select coalesce(sum(amount_actual), 0) into current_allocations
  from public.fund_payment_records
  where fund_id = p_fund_id and user_id = owner_id;
  current_allocations := current_allocations + coalesce((
    select sum(scheduled_amount) from public.fund_payment_schedules
    where fund_id = p_fund_id and user_id = owner_id and status not in ('paid', 'cancelled')
  ), 0) + coalesce((
    select sum(amount) from public.fund_returns where fund_id = p_fund_id and user_id = owner_id
  ), 0);
  allocation_total := round(p_installment_amount * cardinality(p_dates), 2);
  if current_allocations + allocation_total > received_amount then
    raise exception 'Total alokasi melebihi dana yang diterima.' using errcode = '22023';
  end if;

  insert into public.fund_allocations(
    id, user_id, fund_id, name, recipient, total_amount, installment_amount,
    frequency, custom_interval_days, start_date, end_date, installment_count,
    category_id, priority, notes
  ) values (
    p_allocation_id, owner_id, p_fund_id, p_name, nullif(p_recipient, ''),
    allocation_total, p_installment_amount, p_frequency, p_custom_interval_days,
    p_dates[1], p_dates[cardinality(p_dates)], cardinality(p_dates),
    p_category_id, p_priority, nullif(p_notes, '')
  );

  foreach schedule_date in array p_dates loop
    installment := installment + 1;
    insert into public.fund_payment_schedules(
      user_id, fund_id, allocation_id, installment_number, scheduled_amount, due_date, status
    ) values (
      owner_id, p_fund_id, p_allocation_id, installment, p_installment_amount, schedule_date, 'scheduled'
    );
  end loop;
  return p_allocation_id;
end;
$$;

create or replace function public.complete_fund_payment(
  p_schedule_id uuid,
  p_transaction_id uuid,
  p_amount numeric,
  p_account_id uuid,
  p_paid_at timestamptz,
  p_payment_method text,
  p_notes text,
  p_receipt_path text
)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  owner_id uuid := auth.uid();
  schedule_row public.fund_payment_schedules%rowtype;
  fund_row public.managed_funds%rowtype;
  allocation_row public.fund_allocations%rowtype;
  existing_transaction_id uuid;
  available_amount numeric(18,2);
  category_id uuid;
  transaction_description text;
  fund_id_value uuid;
begin
  if owner_id is null then raise exception 'Authentication required.' using errcode = '42501'; end if;
  select fund_id into fund_id_value from public.fund_payment_schedules
  where id = p_schedule_id and user_id = owner_id;
  if fund_id_value is null then raise exception 'Jadwal pembayaran tidak ditemukan.' using errcode = 'P0002'; end if;
  select * into fund_row from public.managed_funds
  where id = fund_id_value and user_id = owner_id for update;
  select * into schedule_row from public.fund_payment_schedules
  where id = p_schedule_id and user_id = owner_id for update;

  select transaction_id into existing_transaction_id
  from public.fund_payment_records
  where user_id = owner_id and schedule_id = p_schedule_id;
  if existing_transaction_id is not null then return existing_transaction_id; end if;
  if schedule_row.status = 'cancelled' then raise exception 'Pembayaran ini telah dibatalkan.' using errcode = '22023'; end if;
  if fund_row.status <> 'active' then raise exception 'Dana sudah ditutup.' using errcode = '22023'; end if;
  if p_amount <= 0 or p_account_id is null or p_paid_at is null then
    raise exception 'Nominal, rekening sumber, dan tanggal pembayaran harus diisi.' using errcode = '22023';
  end if;
  if p_amount > schedule_row.scheduled_amount then
    raise exception 'Nominal aktual tidak boleh melebihi nominal jadwal alokasi.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.accounts where id = p_account_id and user_id = owner_id and is_active) then
    raise exception 'Rekening sumber tidak ditemukan atau tidak aktif.' using errcode = '22023';
  end if;

  select coalesce(fund_row.amount_received
    - coalesce((select sum(amount_actual) from public.fund_payment_records where user_id = owner_id and fund_id = fund_row.id), 0)
    - coalesce((select sum(amount) from public.fund_returns where user_id = owner_id and fund_id = fund_row.id), 0)
    - coalesce((select sum(scheduled_amount) from public.fund_payment_schedules
      where user_id = owner_id and fund_id = fund_row.id
        and id <> p_schedule_id and status not in ('paid', 'cancelled')), 0), 0)
  into available_amount;
  if p_amount > available_amount then raise exception 'Pembayaran melebihi sisa dana yang tersedia.' using errcode = '22023'; end if;
  select * into allocation_row from public.fund_allocations
  where id = schedule_row.allocation_id and user_id = owner_id;
  category_id := allocation_row.category_id;
  transaction_description := left('Dana: ' || fund_row.name || ' — ' || allocation_row.name, 180);
  if p_receipt_path is not null and p_receipt_path not like owner_id::text || '/' || p_transaction_id::text || '/%' then
    raise exception 'Invalid payment receipt path.' using errcode = '22023';
  end if;

  insert into public.transactions(
    id, user_id, type, amount, category_id, account_id, occurred_at, payment_method,
    description, notes, receipt_path, source, idempotency_key
  ) values (
    p_transaction_id, owner_id, 'expense', p_amount, category_id, p_account_id, p_paid_at,
    nullif(p_payment_method, ''), transaction_description, nullif(p_notes, ''),
    p_receipt_path, 'web', 'fund-payment:' || p_schedule_id::text
  );
  insert into public.fund_payment_records(
    user_id, fund_id, allocation_id, schedule_id, transaction_id, account_id,
    amount_actual, payment_method, paid_at, notes
  ) values (
    owner_id, fund_row.id, allocation_row.id, schedule_row.id, p_transaction_id, p_account_id,
    p_amount, nullif(p_payment_method, ''), p_paid_at, nullif(p_notes, '')
  );
  update public.fund_payment_schedules set status = 'paid'
  where id = p_schedule_id and user_id = owner_id;
  if not exists (
    select 1 from public.fund_payment_schedules
    where user_id = owner_id and allocation_id = allocation_row.id and status not in ('paid', 'cancelled')
  ) then
    update public.fund_allocations set status = 'completed'
    where id = allocation_row.id and user_id = owner_id and status = 'active';
  end if;
  return p_transaction_id;
end;
$$;

create or replace function public.update_fund_payment_schedule_status(p_schedule_id uuid, p_status text)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  owner_id uuid := auth.uid();
  schedule_row public.fund_payment_schedules%rowtype;
  remaining_count integer;
  remaining_total numeric(18,2);
begin
  if owner_id is null then raise exception 'Authentication required.' using errcode = '42501'; end if;
  if p_status not in ('unpaid', 'scheduled', 'awaiting_confirmation', 'cancelled') then
    raise exception 'Status pembayaran tidak valid.' using errcode = '22023';
  end if;
  select * into schedule_row from public.fund_payment_schedules
  where id = p_schedule_id and user_id = owner_id for update;
  if not found or schedule_row.status = 'paid' then
    raise exception 'Jadwal tidak ditemukan atau sudah dibayar.' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.fund_payment_records where user_id = owner_id and schedule_id = p_schedule_id) then
    raise exception 'Pembayaran ini sudah tercatat.' using errcode = '22023';
  end if;
  update public.fund_payment_schedules set status = p_status
  where id = p_schedule_id and user_id = owner_id;
  if p_status = 'cancelled' then
    select count(*), coalesce(sum(scheduled_amount), 0)
    into remaining_count, remaining_total
    from public.fund_payment_schedules
    where user_id = owner_id and allocation_id = schedule_row.allocation_id and status <> 'cancelled';
    if remaining_count = 0 then
      update public.fund_allocations set status = 'cancelled'
      where id = schedule_row.allocation_id and user_id = owner_id;
    else
      update public.fund_allocations set
        installment_count = remaining_count,
        total_amount = remaining_total
      where id = schedule_row.allocation_id and user_id = owner_id and status <> 'cancelled';
    end if;
    if not exists (
      select 1 from public.fund_payment_schedules
      where user_id = owner_id and allocation_id = schedule_row.allocation_id and status not in ('paid', 'cancelled')
    ) then
      update public.fund_allocations
      set status = case when exists (
        select 1 from public.fund_payment_schedules
        where user_id = owner_id and allocation_id = schedule_row.allocation_id and status = 'paid'
      ) then 'completed' else 'cancelled' end
      where id = schedule_row.allocation_id and user_id = owner_id;
    end if;
  end if;
  return p_schedule_id;
end;
$$;

create or replace function public.return_fund_balance(
  p_return_id uuid,
  p_transaction_id uuid,
  p_fund_id uuid,
  p_amount numeric,
  p_account_id uuid,
  p_returned_at timestamptz,
  p_notes text,
  p_receipt_path text
)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  owner_id uuid := auth.uid();
  fund_row public.managed_funds%rowtype;
  available_amount numeric(18,2);
  scheduled_amount numeric(18,2);
  category_id uuid;
begin
  if owner_id is null then raise exception 'Authentication required.' using errcode = '42501'; end if;
  select * into fund_row from public.managed_funds
  where id = p_fund_id and user_id = owner_id for update;
  if not found or fund_row.status <> 'active' then raise exception 'Dana aktif tidak ditemukan.' using errcode = 'P0002'; end if;
  select coalesce(fund_row.amount_received
    - coalesce((select sum(amount_actual) from public.fund_payment_records where user_id = owner_id and fund_id = p_fund_id), 0)
    - coalesce((select sum(amount) from public.fund_returns where user_id = owner_id and fund_id = p_fund_id), 0)
    - coalesce((select sum(scheduled_amount) from public.fund_payment_schedules
      where user_id = owner_id and fund_id = p_fund_id and status not in ('paid', 'cancelled')), 0), 0)
  into available_amount;
  if p_amount <= 0 or p_amount > available_amount then
    raise exception 'Nominal pengembalian melebihi sisa dana yang tersedia.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.accounts where id = p_account_id and user_id = owner_id and is_active) then
    raise exception 'Rekening sumber tidak ditemukan atau tidak aktif.' using errcode = '22023';
  end if;
  select id into category_id from public.categories
  where user_id = owner_id and type = 'expense' and name = 'Lainnya' and is_active
  order by is_default desc limit 1;
  if p_receipt_path is not null and p_receipt_path not like owner_id::text || '/' || p_transaction_id::text || '/%' then
    raise exception 'Invalid return receipt path.' using errcode = '22023';
  end if;
  insert into public.transactions(
    id, user_id, type, amount, category_id, account_id, occurred_at,
    description, notes, receipt_path, source, idempotency_key
  ) values (
    p_transaction_id, owner_id, 'expense', p_amount, category_id, p_account_id, p_returned_at,
    left('Pengembalian dana: ' || fund_row.name, 180), nullif(p_notes, ''),
    p_receipt_path, 'web', 'fund-return:' || p_return_id::text
  );
  insert into public.fund_returns(user_id, id, fund_id, transaction_id, account_id, amount, returned_at, notes)
  values (owner_id, p_return_id, p_fund_id, p_transaction_id, p_account_id, p_amount, p_returned_at, nullif(p_notes, ''));
  return p_return_id;
end;
$$;

create or replace function public.close_managed_fund(p_fund_id uuid, p_status text)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  owner_id uuid := auth.uid();
  fund_row public.managed_funds%rowtype;
begin
  if owner_id is null then raise exception 'Authentication required.' using errcode = '42501'; end if;
  if p_status not in ('completed', 'cancelled') then raise exception 'Status penutupan tidak valid.' using errcode = '22023'; end if;
  select * into fund_row from public.managed_funds
  where id = p_fund_id and user_id = owner_id for update;
  if not found then raise exception 'Dana tidak ditemukan.' using errcode = 'P0002'; end if;
  if fund_row.status <> 'active' then return p_fund_id; end if;
  if p_status = 'completed' and exists (
    select 1 from public.fund_payment_schedules
    where user_id = owner_id and fund_id = p_fund_id and status not in ('paid', 'cancelled')
  ) then
    raise exception 'Selesaikan atau batalkan jadwal pembayaran sebelum menutup dana.' using errcode = '22023';
  end if;
  if p_status = 'cancelled' and exists (
    select 1 from public.fund_payment_records where user_id = owner_id and fund_id = p_fund_id
  ) then
    raise exception 'Dana yang sudah memiliki pembayaran tidak dapat dibatalkan.' using errcode = '22023';
  end if;
  if p_status = 'cancelled' then
    update public.fund_payment_schedules set status = 'cancelled'
    where user_id = owner_id and fund_id = p_fund_id and status not in ('paid', 'cancelled');
    update public.fund_allocations set status = 'cancelled'
    where user_id = owner_id and fund_id = p_fund_id and status <> 'cancelled';
  end if;
  update public.managed_funds set status = p_status, closed_at = now()
  where id = p_fund_id and user_id = owner_id;
  return p_fund_id;
end;
$$;

create or replace function public.create_fund_bundle_for_telegram(p_user_id uuid, p_fund_data jsonb, p_allocations jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  fund_id_value uuid;
  income_tx_id uuid;
  income_category_id uuid;
  allocation jsonb;
  allocation_id uuid;
  installment_amount numeric(18,2);
  installment_count integer;
  total_amount numeric(18,2);
  schedule_dates date[];
  schedule_date date;
  installment integer;
  frequency_value text;
  category_id uuid;
  notes_value text;
  fund_name text := p_fund_data->>'name';
  source_value text := p_fund_data->>'source';
  amount_value numeric(18,2) := (p_fund_data->>'amount_received')::numeric;
  received_date date := (p_fund_data->>'received_at')::date;
  account_id_value uuid := (p_fund_data->>'account_id')::uuid;
  fund_type_value text := p_fund_data->>'fund_type';
  purpose_value text := p_fund_data->>'purpose';
  counts_income boolean := coalesce((p_fund_data->>'counts_as_income')::boolean, false);
  receipt_path_value text := nullif(p_fund_data->>'receipt_path', '');
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Service role required.' using errcode = '42501'; end if;
  if p_user_id is null or p_allocations is null or jsonb_typeof(p_allocations) <> 'array' or jsonb_array_length(p_allocations) > 50 then
    raise exception 'Dana atau daftar alokasi tidak valid.' using errcode = '22023';
  end if;
  fund_id_value := coalesce(nullif(p_fund_data->>'id', '')::uuid, gen_random_uuid());
  if receipt_path_value is not null and receipt_path_value not like p_user_id::text || '/' || fund_id_value::text || '/%' then
    raise exception 'Invalid fund receipt path.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.accounts where id = account_id_value and user_id = p_user_id and is_active) then
    raise exception 'Rekening aktif tidak ditemukan.' using errcode = '22023';
  end if;
  if counts_income then
    income_category_id := nullif(p_fund_data->>'income_category_id', '')::uuid;
    if income_category_id is null then
      select id into income_category_id from public.categories
      where user_id = p_user_id and type = 'income' and name = 'Lainnya' and is_active limit 1;
    end if;
    if not exists (select 1 from public.categories where id = income_category_id and user_id = p_user_id and type = 'income' and is_active) then
      raise exception 'Kategori pemasukan aktif tidak ditemukan.' using errcode = '22023';
    end if;
  end if;

  insert into public.managed_funds(
    id, user_id, name, source, amount_received, received_at, account_id, fund_type,
    purpose, notes, counts_as_income, receipt_path
  ) values (
    fund_id_value, p_user_id, fund_name, source_value, amount_value, received_date,
    account_id_value, fund_type_value, purpose_value, nullif(p_fund_data->>'notes', ''), counts_income, receipt_path_value
  );
  if counts_income then
    income_tx_id := gen_random_uuid();
    insert into public.transactions(
      id, user_id, type, amount, category_id, account_id, occurred_at, payment_method,
      description, notes, receipt_path, source
    ) values (
      income_tx_id, p_user_id, 'income', amount_value, income_category_id, account_id_value,
      received_date::timestamp at time zone 'Asia/Jakarta', 'Dana',
      left('Penerimaan dana: ' || fund_name, 180), nullif(p_fund_data->>'notes', ''), receipt_path_value, 'telegram'
    );
    update public.managed_funds set income_transaction_id = income_tx_id
    where id = fund_id_value and user_id = p_user_id;
  end if;

  for allocation in select value from jsonb_array_elements(p_allocations) loop
    installment_amount := (allocation->>'installment_amount')::numeric;
    installment_count := (allocation->>'installment_count')::integer;
    frequency_value := allocation->>'frequency';
    category_id := nullif(allocation->>'category_id', '')::uuid;
    notes_value := nullif(allocation->>'notes', '');
    select array_agg(value::date order by ordinality) into schedule_dates
    from jsonb_array_elements_text(allocation->'dates') with ordinality as dates(value, ordinality);
    if schedule_dates is null or cardinality(schedule_dates) <> installment_count
      or installment_count < 1 or installment_count > 365 then
      raise exception 'Jadwal alokasi Telegram tidak valid.' using errcode = '22023';
    end if;
    if category_id is not null and not exists (
      select 1 from public.categories where id = category_id and user_id = p_user_id and type = 'expense' and is_active
    ) then
      raise exception 'Kategori pengeluaran tidak ditemukan.' using errcode = '22023';
    end if;
    total_amount := round(installment_amount * installment_count, 2);
    if total_amount <= 0 then raise exception 'Nominal alokasi tidak valid.' using errcode = '22023'; end if;
    allocation_id := gen_random_uuid();
    insert into public.fund_allocations(
      id, user_id, fund_id, name, recipient, total_amount, installment_amount, frequency,
      custom_interval_days, start_date, end_date, installment_count, category_id, priority, notes
    ) values (
      allocation_id, p_user_id, fund_id_value,
      left(coalesce(nullif(allocation->>'name', ''), 'Alokasi dana'), 120),
      nullif(allocation->>'recipient', ''), total_amount, installment_amount, frequency_value,
      nullif(allocation->>'custom_interval_days', '')::integer, schedule_dates[1],
      schedule_dates[cardinality(schedule_dates)], installment_count, category_id,
      coalesce(nullif(allocation->>'priority', ''), 'normal'), notes_value
    );
    installment := 0;
    foreach schedule_date in array schedule_dates loop
      installment := installment + 1;
      insert into public.fund_payment_schedules(user_id, fund_id, allocation_id, installment_number, scheduled_amount, due_date)
      values (p_user_id, fund_id_value, allocation_id, installment, installment_amount, schedule_date);
    end loop;
  end loop;
  if (select coalesce(sum(total_amount), 0) from public.fund_allocations where user_id = p_user_id and fund_id = fund_id_value) > amount_value then
    raise exception 'Total alokasi melebihi dana yang diterima.' using errcode = '22023';
  end if;
  return fund_id_value;
end;
$$;

revoke all on function public.create_managed_fund(uuid, text, text, numeric, date, uuid, text, text, text, boolean, uuid, text) from public, anon;
revoke all on function public.create_fund_allocation(uuid, uuid, text, text, numeric, text, integer, date[], uuid, text, text) from public, anon;
revoke all on function public.complete_fund_payment(uuid, uuid, numeric, uuid, timestamptz, text, text, text) from public, anon;
revoke all on function public.return_fund_balance(uuid, uuid, uuid, numeric, uuid, timestamptz, text, text) from public, anon;
revoke all on function public.close_managed_fund(uuid, text) from public, anon;
revoke all on function public.update_fund_payment_schedule_status(uuid, text) from public, anon;
revoke all on function public.create_fund_bundle_for_telegram(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.create_managed_fund(uuid, text, text, numeric, date, uuid, text, text, text, boolean, uuid, text) to authenticated;
grant execute on function public.create_fund_allocation(uuid, uuid, text, text, numeric, text, integer, date[], uuid, text, text) to authenticated;
grant execute on function public.complete_fund_payment(uuid, uuid, numeric, uuid, timestamptz, text, text, text) to authenticated;
grant execute on function public.return_fund_balance(uuid, uuid, uuid, numeric, uuid, timestamptz, text, text) to authenticated;
grant execute on function public.close_managed_fund(uuid, text) to authenticated;
grant execute on function public.update_fund_payment_schedule_status(uuid, text) to authenticated;
grant execute on function public.create_fund_bundle_for_telegram(uuid, jsonb, jsonb) to service_role;

create or replace function public.get_account_balances()
returns table(id uuid, name text, type text, initial_balance numeric, balance numeric, color text, is_active boolean)
language sql stable security invoker set search_path = public as $$
  select a.id, a.name, a.type, a.initial_balance,
    a.initial_balance
      + coalesce(sum(case
        when t.account_id = a.id and t.type = 'income' then t.amount
        when t.account_id = a.id and t.type in ('expense', 'transfer') then -t.amount
        when t.transfer_account_id = a.id and t.type = 'transfer' then t.amount
        else 0
      end), 0)
      + coalesce((
        select sum(f.amount_received)
        from public.managed_funds f
        where f.user_id = a.user_id and f.account_id = a.id
          and not exists (
            select 1 from public.transactions income_tx
            where income_tx.user_id = f.user_id
              and income_tx.id = f.income_transaction_id
              and income_tx.status = 'active'
          )
      ), 0),
    a.color, a.is_active
  from public.accounts a
  left join public.transactions t on t.user_id = a.user_id and t.status = 'active'
  where a.user_id = auth.uid() and a.is_active
  group by a.id, a.name, a.type, a.initial_balance, a.color, a.is_active, a.created_at
  order by a.created_at;
$$;
revoke all on function public.get_account_balances() from public, anon;
grant execute on function public.get_account_balances() to authenticated;

create or replace function public.get_financial_totals(p_start timestamptz, p_end timestamptz)
returns table(total_income numeric, total_expense numeric, total_balance numeric, total_savings numeric)
language sql stable security invoker set search_path = public as $$
  select
    coalesce((select sum(amount) from public.transactions where user_id = auth.uid() and status = 'active' and type = 'income' and occurred_at between p_start and p_end), 0),
    coalesce((select sum(amount) from public.transactions where user_id = auth.uid() and status = 'active' and type = 'expense' and occurred_at between p_start and p_end), 0),
    coalesce((select sum(initial_balance) from public.accounts where user_id = auth.uid()), 0)
      + coalesce((select sum(case when type = 'income' then amount when type = 'expense' then -amount else 0 end) from public.transactions where user_id = auth.uid() and status = 'active'), 0)
      + coalesce((
        select sum(f.amount_received)
        from public.managed_funds f
        where f.user_id = auth.uid()
          and not exists (
            select 1 from public.transactions income_tx
            where income_tx.user_id = f.user_id
              and income_tx.id = f.income_transaction_id
              and income_tx.status = 'active'
          )
      ), 0),
    coalesce((select sum(current_amount) from public.savings_goals where user_id = auth.uid()), 0);
$$;
revoke all on function public.get_financial_totals(timestamptz, timestamptz) from public, anon;
grant execute on function public.get_financial_totals(timestamptz, timestamptz) to authenticated;
