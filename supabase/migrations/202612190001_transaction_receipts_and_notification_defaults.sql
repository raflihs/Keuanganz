alter table public.transactions
  add column if not exists receipt_path text;

alter table public.telegram_pending_transactions
  add column if not exists receipt_file_id text;

alter table public.notification_preferences
  alter column daily_wisdom_enabled set default true,
  alter column daily_tip_enabled set default true,
  alter column daily_checkin_enabled set default true,
  alter column weekly_reflection_enabled set default true;

update public.notification_preferences
set daily_wisdom_enabled = true,
    daily_tip_enabled = true,
    daily_checkin_enabled = true,
    weekly_reflection_enabled = true;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'transaction-receipts',
  'transaction-receipts',
  false,
  4194304,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "Users can view their transaction receipts"
  on storage.objects for select to authenticated
  using (bucket_id = 'transaction-receipts' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Users can upload their transaction receipts"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'transaction-receipts' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Users can update their transaction receipts"
  on storage.objects for update to authenticated
  using (bucket_id = 'transaction-receipts' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'transaction-receipts' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Users can delete their transaction receipts"
  on storage.objects for delete to authenticated
  using (bucket_id = 'transaction-receipts' and (storage.foldername(name))[1] = auth.uid()::text);
