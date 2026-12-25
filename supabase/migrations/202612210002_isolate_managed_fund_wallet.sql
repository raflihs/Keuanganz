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
      end), 0),
    a.color, a.is_active
  from public.accounts a
  left join public.transactions t
    on t.user_id = a.user_id
    and t.status = 'active'
    and t.counts_toward_personal_totals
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
    coalesce((select sum(amount) from public.transactions where user_id = auth.uid() and status = 'active' and counts_toward_personal_totals and type = 'income' and occurred_at between p_start and p_end), 0),
    coalesce((select sum(amount) from public.transactions where user_id = auth.uid() and status = 'active' and counts_toward_personal_totals and type = 'expense' and occurred_at between p_start and p_end), 0),
    coalesce((select sum(initial_balance) from public.accounts where user_id = auth.uid()), 0)
      + coalesce((select sum(case when type = 'income' then amount when type = 'expense' then -amount else 0 end) from public.transactions where user_id = auth.uid() and status = 'active' and counts_toward_personal_totals), 0),
    coalesce((select sum(current_amount) from public.savings_goals where user_id = auth.uid()), 0);
$$;
revoke all on function public.get_financial_totals(timestamptz, timestamptz) from public, anon;
grant execute on function public.get_financial_totals(timestamptz, timestamptz) to authenticated;
