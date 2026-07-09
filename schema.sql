-- Smart Expense Tracker — Supabase schema
-- Run this in the Supabase SQL Editor after creating a project.

-- ============================================================================
-- USERS (mirrors Supabase auth.users but stores our app-level profile)
-- ============================================================================
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  username    text unique not null,
  created_at  timestamptz not null default now()
);

-- Auto-create a profile row when a new auth user signs up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, username)
  values (new.id, coalesce(new.raw_user_meta_data->>'username', new.email))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================================
-- TRANSACTIONS
-- ============================================================================
create table if not exists public.transactions (
  id           text primary key,          -- client-generated uid
  user_id      uuid not null references auth.users(id) on delete cascade,
  type         text not null check (type in ('income','expense')),
  amount       numeric(12,2) not null default 0,
  category     text not null default 'Other',
  description  text default '',
  tx_date      date not null default current_date,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists idx_transactions_user_id on public.transactions(user_id);
create index if not exists idx_transactions_tx_date on public.transactions(tx_date desc);

-- ============================================================================
-- BUDGETS (one per user + category)
-- ============================================================================
create table if not exists public.budgets (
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
create table if not exists public.categories (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references auth.users(id) on delete cascade,
  name         text not null,
  color        text default '#8b5cf6',
  keywords     text[] default '{}',
  updated_at   timestamptz not null default now(),
  unique (user_id, name)
);

-- ============================================================================
-- ROW LEVEL SECURITY — users can only see/modify their own data
-- ============================================================================
alter table public.transactions enable row level security;
alter table public.budgets    enable row level security;
alter table public.categories enable row level security;
alter table public.profiles   enable row level security;

-- Profiles: user can read/update only their own profile.
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id);

-- Transactions: full CRUD on own rows.
create policy "tx_select_own" on public.transactions
  for select using (auth.uid() = user_id);
create policy "tx_insert_own" on public.transactions
  for insert with check (auth.uid() = user_id);
create policy "tx_update_own" on public.transactions
  for update using (auth.uid() = user_id);
create policy "tx_delete_own" on public.transactions
  for delete using (auth.uid() = user_id);

-- Budgets: full CRUD on own rows.
create policy "budget_select_own" on public.budgets
  for select using (auth.uid() = user_id);
create policy "budget_insert_own" on public.budgets
  for insert with check (auth.uid() = user_id);
create policy "budget_update_own" on public.budgets
  for update using (auth.uid() = user_id);
create policy "budget_delete_own" on public.budgets
  for delete using (auth.uid() = user_id);

-- Categories: full CRUD on own rows.
create policy "cat_select_own" on public.categories
  for select using (auth.uid() = user_id);
create policy "cat_insert_own" on public.categories
  for insert with check (auth.uid() = user_id);
create policy "cat_update_own" on public.categories
  for update using (auth.uid() = user_id);
create policy "cat_delete_own" on public.categories
  for delete using (auth.uid() = user_id);

-- ============================================================================
-- Realtime — enable for live sync across devices
-- ============================================================================
alter publication supabase_realtime add table public.transactions;
alter publication supabase_realtime add table public.budgets;
alter publication supabase_realtime add table public.categories;

-- ============================================================================
-- Updated_at trigger helper
-- ============================================================================
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_transactions_updated on public.transactions;
create trigger trg_transactions_updated
  before update on public.transactions
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_budgets_updated on public.budgets;
create trigger trg_budgets_updated
  before update on public.budgets
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_categories_updated on public.categories;
create trigger trg_categories_updated
  before update on public.categories
  for each row execute function public.touch_updated_at();
