alter table public.transactions
  add column counts_toward_personal_totals boolean not null default true;

update public.transactions t
set counts_toward_personal_totals = false
where exists (
    select 1
    from public.fund_payment_records payment
    where payment.user_id = t.user_id and payment.transaction_id = t.id
  )
  or exists (
    select 1
    from public.fund_returns fund_return
    where fund_return.user_id = t.user_id and fund_return.transaction_id = t.id
  );

create or replace function public.exclude_fund_activity_from_personal_totals()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.idempotency_key like 'fund-payment:%'
    or new.idempotency_key like 'fund-return:%' then
    new.counts_toward_personal_totals := false;
  end if;
  return new;
end;
$$;

create trigger exclude_fund_activity_from_personal_totals
before insert or update of idempotency_key on public.transactions
for each row execute function public.exclude_fund_activity_from_personal_totals();

create or replace function public.get_financial_totals(p_start timestamptz, p_end timestamptz)
returns table(total_income numeric, total_expense numeric, total_balance numeric, total_savings numeric)
language sql stable security invoker set search_path = public as $$
  select
    coalesce((select sum(amount) from public.transactions where user_id = auth.uid() and status = 'active' and counts_toward_personal_totals and type = 'income' and occurred_at between p_start and p_end), 0),
    coalesce((select sum(amount) from public.transactions where user_id = auth.uid() and status = 'active' and counts_toward_personal_totals and type = 'expense' and occurred_at between p_start and p_end), 0),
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
