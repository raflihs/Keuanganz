grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete on table
  public.profiles, public.accounts, public.categories, public.transactions,
  public.budgets, public.savings_goals, public.savings_contributions,
  public.recurring_transactions, public.tags, public.transaction_tags,
  public.notification_preferences, public.bills
to authenticated;

grant select on table public.telegram_connections, public.audit_logs to authenticated;

grant all privileges on table
  public.profiles, public.accounts, public.categories, public.transactions,
  public.budgets, public.savings_goals, public.savings_contributions,
  public.recurring_transactions, public.tags, public.transaction_tags,
  public.telegram_connections, public.notification_preferences, public.bills,
  public.audit_logs, public.telegram_pending_transactions, public.telegram_updates,
  public.telegram_rate_limits
to service_role;

grant usage, select on sequence public.audit_logs_id_seq to service_role;

drop policy if exists telegram_connections_own_data on public.telegram_connections;
drop policy if exists telegram_connections_read_own on public.telegram_connections;
create policy telegram_connections_read_own on public.telegram_connections
for select to authenticated using (user_id = auth.uid());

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

revoke all on function public.create_telegram_link_code(text, timestamptz) from public, anon;
revoke all on function public.unlink_telegram_account() from public, anon;
grant execute on function public.create_telegram_link_code(text, timestamptz) to authenticated;
grant execute on function public.unlink_telegram_account() to authenticated;
