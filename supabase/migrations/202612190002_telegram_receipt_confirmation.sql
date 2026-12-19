alter table public.telegram_pending_transactions
  add column if not exists awaiting_receipt boolean not null default false;
