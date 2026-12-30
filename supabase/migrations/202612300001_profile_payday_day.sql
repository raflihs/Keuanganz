alter table public.profiles
  add column payday_day integer not null default 1
  check (payday_day between 1 and 31);
