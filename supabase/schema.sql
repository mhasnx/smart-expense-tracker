-- =====================================================================
-- Amar Hishab — Supabase database security setup
-- Run this in: Supabase Dashboard → SQL Editor → New query → Run
-- Safe to run more than once.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. Transactions table
-- ---------------------------------------------------------------------
create table if not exists public.transactions (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  amount         numeric(14,2) not null,
  type           text not null,
  category_id    uuid null,
  date           date not null default current_date,
  description    text null,
  payment_method text null,
  created_at     timestamptz not null default now()
);

-- Data validation at the database level (NOT VALID = existing rows are not re-checked)
do $$ begin
  alter table public.transactions add constraint tx_amount_positive check (amount > 0 and amount < 1000000000) not valid;
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.transactions add constraint tx_type_valid check (type in ('income','expense')) not valid;
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.transactions add constraint tx_description_len check (description is null or char_length(description) <= 200) not valid;
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.transactions add constraint tx_payment_valid check (payment_method is null or payment_method in ('bKash','Cash','Nagad','Rocket','Bank','Card')) not valid;
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.transactions add constraint tx_date_range check (date between '2000-01-01' and '2100-12-31') not valid;
exception when duplicate_object then null; end $$;

alter table public.transactions alter column user_id set default auth.uid();
create index if not exists transactions_user_date_idx on public.transactions (user_id, date desc);

-- Row Level Security: every user can ONLY see / change their own rows
alter table public.transactions enable row level security;
alter table public.transactions force row level security;

drop policy if exists "tx_select_own" on public.transactions;
drop policy if exists "tx_insert_own" on public.transactions;
drop policy if exists "tx_update_own" on public.transactions;
drop policy if exists "tx_delete_own" on public.transactions;

create policy "tx_select_own" on public.transactions
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "tx_insert_own" on public.transactions
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "tx_update_own" on public.transactions
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "tx_delete_own" on public.transactions
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Anonymous (not logged in) visitors get nothing
revoke all on public.transactions from anon;

-- ---------------------------------------------------------------------
-- 2. AI usage log (used for per-user rate limiting of the AI feature)
-- ---------------------------------------------------------------------
create table if not exists public.ai_usage (
  id         bigint generated always as identity primary key,
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists ai_usage_user_time_idx on public.ai_usage (user_id, created_at desc);

alter table public.ai_usage enable row level security;
alter table public.ai_usage force row level security;

drop policy if exists "ai_select_own" on public.ai_usage;
drop policy if exists "ai_insert_own" on public.ai_usage;
create policy "ai_select_own" on public.ai_usage
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "ai_insert_own" on public.ai_usage
  for insert to authenticated with check ((select auth.uid()) = user_id);
-- No update/delete policy → users cannot erase their usage to bypass the limit.
revoke all on public.ai_usage from anon;

-- ---------------------------------------------------------------------
-- 3. Admin helpers (run manually in SQL Editor — the dashboard bypasses RLS)
-- ---------------------------------------------------------------------
-- Total users and transactions:
--   select (select count(*) from auth.users) as users, (select count(*) from public.transactions) as transactions;
-- Clean AI usage logs older than 30 days:
--   delete from public.ai_usage where created_at < now() - interval '30 days';
