alter table public.notification_preferences
  add column if not exists daily_wisdom_enabled boolean not null default false,
  add column if not exists daily_wisdom_time time not null default '07:00',
  add column if not exists daily_tip_enabled boolean not null default false,
  add column if not exists daily_tip_time time not null default '08:00',
  add column if not exists daily_checkin_enabled boolean not null default false,
  add column if not exists daily_checkin_time time not null default '20:00',
  add column if not exists weekly_reflection_enabled boolean not null default false,
  add column if not exists weekly_reflection_time time not null default '19:00',
  add column if not exists timezone text not null default 'Asia/Jakarta';

alter table public.notification_preferences
  add constraint notification_preferences_financial_content_timezone_check
  check (timezone in ('Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura', 'UTC'));

create table public.financial_contents (
  id uuid primary key default gen_random_uuid(),
  content_type text not null check (content_type in (
    'daily_wisdom', 'daily_tip', 'saving_challenge',
    'financial_motivation', 'financial_education', 'weekly_reflection'
  )),
  title text not null check (length(title) between 1 and 120),
  content text not null check (length(content) between 1 and 1000),
  category text not null check (category in (
    'Financial Discipline', 'Saving Mindset', 'Budgeting',
    'Financial Freedom', 'Investment Mindset', 'Frugal Living',
    'Money Management', 'Financial Motivation'
  )),
  source_type text not null check (source_type in ('gemini', 'fallback')),
  generated_by text,
  content_date date not null,
  created_at timestamptz not null default now(),
  unique (content_type, content_date, title)
);

create index financial_contents_type_date_idx
  on public.financial_contents(content_type, content_date desc, created_at desc);

create table public.user_favorite_contents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  content_id uuid not null references public.financial_contents(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, content_id)
);

create index user_favorite_contents_user_created_idx
  on public.user_favorite_contents(user_id, created_at desc);

create table public.user_content_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  content_id uuid not null references public.financial_contents(id) on delete cascade,
  viewed_at timestamptz not null default now()
);

create index user_content_history_user_viewed_idx
  on public.user_content_history(user_id, viewed_at desc);

create index user_content_history_content_viewed_idx
  on public.user_content_history(user_id, content_id, viewed_at desc);

create table public.financial_content_generation_runs (
  content_date date not null,
  content_type text not null check (content_type in (
    'daily_wisdom', 'daily_tip', 'saving_challenge',
    'financial_motivation', 'financial_education', 'weekly_reflection'
  )),
  source_type text not null check (source_type in ('gemini', 'fallback')),
  created_at timestamptz not null default now(),
  primary key (content_date, content_type)
);

create table public.financial_content_deliveries (
  user_id uuid not null references auth.users(id) on delete cascade,
  content_date date not null,
  notification_type text not null check (notification_type in (
    'daily_wisdom', 'daily_tip', 'daily_checkin', 'weekly_reflection'
  )),
  delivered_at timestamptz not null default now(),
  primary key (user_id, content_date, notification_type)
);

create table public.financial_content_rate_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_started_at timestamptz not null default now(),
  request_count integer not null default 0
);

alter table public.financial_contents enable row level security;
alter table public.user_favorite_contents enable row level security;
alter table public.user_content_history enable row level security;
alter table public.financial_content_generation_runs enable row level security;
alter table public.financial_content_deliveries enable row level security;
alter table public.financial_content_rate_limits enable row level security;

create policy financial_contents_read_authenticated
  on public.financial_contents for select to authenticated using (true);

create policy user_favorite_contents_own
  on public.user_favorite_contents for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy user_content_history_read_own
  on public.user_content_history for select to authenticated
  using (user_id = auth.uid());

create policy user_content_history_insert_own
  on public.user_content_history for insert to authenticated
  with check (user_id = auth.uid());

revoke all on table public.financial_content_generation_runs, public.financial_content_deliveries from anon, authenticated;
revoke all on table public.financial_content_rate_limits from anon, authenticated;

grant select on table public.financial_contents to authenticated;
grant select, insert, delete on table public.user_favorite_contents to authenticated;
grant select, insert on table public.user_content_history to authenticated;

grant all privileges on table
  public.financial_contents, public.user_favorite_contents,
  public.user_content_history, public.financial_content_generation_runs,
  public.financial_content_deliveries, public.financial_content_rate_limits
to service_role;

create or replace function public.consume_financial_content_rate_limit(
  p_limit integer default 60,
  p_window_seconds integer default 60
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  current_count integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if p_limit < 1 or p_limit > 120 or p_window_seconds < 1 or p_window_seconds > 3600 then
    raise exception 'Invalid rate limit.' using errcode = '22023';
  end if;

  insert into public.financial_content_rate_limits(user_id, window_started_at, request_count)
  values (auth.uid(), now(), 1)
  on conflict (user_id) do update
  set request_count = case
        when financial_content_rate_limits.window_started_at <= now() - make_interval(secs => p_window_seconds) then 1
        else financial_content_rate_limits.request_count + 1
      end,
      window_started_at = case
        when financial_content_rate_limits.window_started_at <= now() - make_interval(secs => p_window_seconds) then now()
        else financial_content_rate_limits.window_started_at
      end
  returning request_count into current_count;

  return current_count <= p_limit;
end;
$$;

revoke all on function public.consume_financial_content_rate_limit(integer, integer) from public, anon;
grant execute on function public.consume_financial_content_rate_limit(integer, integer) to authenticated;
