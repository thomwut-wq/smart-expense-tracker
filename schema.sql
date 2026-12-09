-- Smart Expense Tracker — Supabase schema
-- Source repo: thomwut-wq/smart-expense-tracker
--
-- This app lives in a Supabase project shared with other apps, so every
-- object it creates (tables, functions, triggers) starts with
-- "smart_expense_tracker_". Keep that prefix in sync with TABLE_PREFIX in
-- supabase.js. Run this in the Supabase SQL Editor; it is safe to re-run.

-- ============================================================================
-- PROFILES (app-level profile for auth.users created by this app)
-- ============================================================================
create table if not exists public.smart_expense_tracker_profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  username    text unique not null,
  created_at  timestamptz not null default now()
);

-- Auto-create a profile row when this app signs a user up. auth.users is
-- shared with other apps, so only act on this app's synthetic emails
-- (username@smart-expense-tracker.invalid, see EMAIL_DOMAIN in supabase.js).
create or replace function public.smart_expense_tracker_handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.email like '%@smart-expense-tracker.invalid' then
    insert into public.smart_expense_tracker_profiles (id, username)
    values (new.id, coalesce(new.raw_user_meta_data->>'username', new.email))
    on conflict (id) do nothing;
  end if;
  return new;
end;
$$;

-- Only the trigger should run it, not /rest/v1/rpc callers.
revoke execute on function public.smart_expense_tracker_handle_new_user() from public, anon, authenticated;

drop trigger if exists smart_expense_tracker_on_auth_user_created on auth.users;
create trigger smart_expense_tracker_on_auth_user_created
  after insert on auth.users
  for each row execute function public.smart_expense_tracker_handle_new_user();

-- ============================================================================
-- TRANSACTIONS
-- ============================================================================
create table if not exists public.smart_expense_tracker_transactions (
  id           text primary key,          -- client-generated uid
  user_id      uuid not null references auth.users(id) on delete cascade,
  type         text not null check (type in ('income','expense')),
  amount       numeric(12,2) not null default 0,
  category     text not null default 'Other',
  description  text default '',
  tx_date      date not null default current_date,   -- the user's local day
  tx_at        timestamptz,                          -- exact time; null on older rows
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists smart_expense_tracker_idx_transactions_user_id
  on public.smart_expense_tracker_transactions(user_id);
-- Added after launch: existing databases get the column here.
alter table public.smart_expense_tracker_transactions
  add column if not exists tx_at timestamptz;

create index if not exists smart_expense_tracker_idx_transactions_tx_date
  on public.smart_expense_tracker_transactions(tx_date desc);

-- ============================================================================
-- BUDGETS (one per user + category)
-- ============================================================================
create table if not exists public.smart_expense_tracker_budgets (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references auth.users(id) on delete cascade,
  category     text not null,
  limit_amount numeric(12,2) not null default 0,
  updated_at   timestamptz not null default now(),
  unique (user_id, category)
);

-- ============================================================================
-- CUSTOM CATEGORIES
-- ============================================================================
create table if not exists public.smart_expense_tracker_categories (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references auth.users(id) on delete cascade,
  name         text not null,
  color        text default '#8b5cf6',
  keywords     text[] default '{}',
  updated_at   timestamptz not null default now(),
  unique (user_id, name)
);

comment on table public.smart_expense_tracker_profiles     is 'Source repo: thomwut-wq/smart-expense-tracker';
comment on table public.smart_expense_tracker_transactions is 'Source repo: thomwut-wq/smart-expense-tracker';
comment on table public.smart_expense_tracker_budgets      is 'Source repo: thomwut-wq/smart-expense-tracker';
comment on table public.smart_expense_tracker_categories   is 'Source repo: thomwut-wq/smart-expense-tracker';

-- ============================================================================
-- ROW LEVEL SECURITY — users can only see/modify their own data
-- ============================================================================
alter table public.smart_expense_tracker_profiles     enable row level security;
alter table public.smart_expense_tracker_transactions enable row level security;
alter table public.smart_expense_tracker_budgets      enable row level security;
alter table public.smart_expense_tracker_categories   enable row level security;

drop policy if exists "profiles_select_own" on public.smart_expense_tracker_profiles;
create policy "profiles_select_own" on public.smart_expense_tracker_profiles
  for select using ((select auth.uid()) = id);
drop policy if exists "profiles_update_own" on public.smart_expense_tracker_profiles;
create policy "profiles_update_own" on public.smart_expense_tracker_profiles
  for update using ((select auth.uid()) = id);

drop policy if exists "tx_select_own" on public.smart_expense_tracker_transactions;
create policy "tx_select_own" on public.smart_expense_tracker_transactions
  for select using ((select auth.uid()) = user_id);
drop policy if exists "tx_insert_own" on public.smart_expense_tracker_transactions;
create policy "tx_insert_own" on public.smart_expense_tracker_transactions
  for insert with check ((select auth.uid()) = user_id);
drop policy if exists "tx_update_own" on public.smart_expense_tracker_transactions;
create policy "tx_update_own" on public.smart_expense_tracker_transactions
  for update using ((select auth.uid()) = user_id);
drop policy if exists "tx_delete_own" on public.smart_expense_tracker_transactions;
create policy "tx_delete_own" on public.smart_expense_tracker_transactions
  for delete using ((select auth.uid()) = user_id);

drop policy if exists "budget_select_own" on public.smart_expense_tracker_budgets;
create policy "budget_select_own" on public.smart_expense_tracker_budgets
  for select using ((select auth.uid()) = user_id);
drop policy if exists "budget_insert_own" on public.smart_expense_tracker_budgets;
create policy "budget_insert_own" on public.smart_expense_tracker_budgets
  for insert with check ((select auth.uid()) = user_id);
drop policy if exists "budget_update_own" on public.smart_expense_tracker_budgets;
create policy "budget_update_own" on public.smart_expense_tracker_budgets
  for update using ((select auth.uid()) = user_id);
drop policy if exists "budget_delete_own" on public.smart_expense_tracker_budgets;
create policy "budget_delete_own" on public.smart_expense_tracker_budgets
  for delete using ((select auth.uid()) = user_id);

drop policy if exists "cat_select_own" on public.smart_expense_tracker_categories;
create policy "cat_select_own" on public.smart_expense_tracker_categories
  for select using ((select auth.uid()) = user_id);
drop policy if exists "cat_insert_own" on public.smart_expense_tracker_categories;
create policy "cat_insert_own" on public.smart_expense_tracker_categories
  for insert with check ((select auth.uid()) = user_id);
drop policy if exists "cat_update_own" on public.smart_expense_tracker_categories;
create policy "cat_update_own" on public.smart_expense_tracker_categories
  for update using ((select auth.uid()) = user_id);
drop policy if exists "cat_delete_own" on public.smart_expense_tracker_categories;
create policy "cat_delete_own" on public.smart_expense_tracker_categories
  for delete using ((select auth.uid()) = user_id);

-- ============================================================================
-- Updated_at trigger helper
-- ============================================================================
create or replace function public.smart_expense_tracker_touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists smart_expense_tracker_trg_transactions_updated on public.smart_expense_tracker_transactions;
create trigger smart_expense_tracker_trg_transactions_updated
  before update on public.smart_expense_tracker_transactions
  for each row execute function public.smart_expense_tracker_touch_updated_at();

drop trigger if exists smart_expense_tracker_trg_budgets_updated on public.smart_expense_tracker_budgets;
create trigger smart_expense_tracker_trg_budgets_updated
  before update on public.smart_expense_tracker_budgets
  for each row execute function public.smart_expense_tracker_touch_updated_at();

drop trigger if exists smart_expense_tracker_trg_categories_updated on public.smart_expense_tracker_categories;
create trigger smart_expense_tracker_trg_categories_updated
  before update on public.smart_expense_tracker_categories
  for each row execute function public.smart_expense_tracker_touch_updated_at();

-- Realtime publication is not needed: the app polls (see subscribe() in
-- supabase.js) to stay dependency-free.

-- ============================================================================
-- Recurring items (added 2026-12). Self-contained: an existing project can
-- run just this block in the SQL Editor.
-- ============================================================================
create table if not exists public.smart_expense_tracker_recurring (
  id              text primary key,            -- client-generated uid
  user_id         uuid not null references auth.users(id) on delete cascade,
  name            text not null,
  type            text not null check (type in ('income','expense')),
  category        text not null default 'Other',
  fixed           boolean not null default false,
  amount          numeric(12,2),                -- required by the app when fixed
  auto            boolean not null default false,
  frequency       text not null check (frequency in ('week','month','year')),
  repeat_every    int not null default 1 check (repeat_every between 1 and 52),
  start_date      date not null,
  end_date        date,
  handled_through date,                         -- every occurrence up to here is dealt with
  done_dates      date[] not null default '{}', -- dealt with out of order
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists smart_expense_tracker_idx_recurring_user
  on public.smart_expense_tracker_recurring(user_id);

comment on table public.smart_expense_tracker_recurring is 'Source repo: thomwut-wq/smart-expense-tracker';

alter table public.smart_expense_tracker_recurring enable row level security;

drop policy if exists "rec_select_own" on public.smart_expense_tracker_recurring;
create policy "rec_select_own" on public.smart_expense_tracker_recurring
  for select using ((select auth.uid()) = user_id);
drop policy if exists "rec_insert_own" on public.smart_expense_tracker_recurring;
create policy "rec_insert_own" on public.smart_expense_tracker_recurring
  for insert with check ((select auth.uid()) = user_id);
drop policy if exists "rec_update_own" on public.smart_expense_tracker_recurring;
create policy "rec_update_own" on public.smart_expense_tracker_recurring
  for update using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists "rec_delete_own" on public.smart_expense_tracker_recurring;
create policy "rec_delete_own" on public.smart_expense_tracker_recurring
  for delete using ((select auth.uid()) = user_id);

drop trigger if exists smart_expense_tracker_trg_recurring_updated on public.smart_expense_tracker_recurring;
create trigger smart_expense_tracker_trg_recurring_updated
  before update on public.smart_expense_tracker_recurring
  for each row execute function public.smart_expense_tracker_touch_updated_at();
