-- Amar Hisab — Super Admin CMS access
-- Run in Supabase Dashboard -> SQL Editor. Safe to run more than once.
-- Only mahmudulhm2003@gmail.com gets admin access (JWT email check).

create or replace function public.is_admin()
returns boolean
language sql stable set search_path = public
as $$
  select coalesce(lower(auth.jwt() ->> 'email'), '') = 'mahmudulhm2003@gmail.com'
$$;

-- Admin can see / edit / delete ALL transactions (normal users: own only)
drop policy if exists "tx_admin_all" on public.transactions;
create policy "tx_admin_all" on public.transactions
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Admin can see all AI usage rows
drop policy if exists "ai_admin_select" on public.ai_usage;
create policy "ai_admin_select" on public.ai_usage
  for select to authenticated using (public.is_admin());

-- Admin-only user list (returns nothing for non-admins)
create or replace function public.admin_list_users()
returns table (id uuid, email text, created_at timestamptz, last_sign_in_at timestamptz, email_confirmed boolean)
language sql stable security definer set search_path = public, auth
as $$
  select u.id, u.email::text, u.created_at, u.last_sign_in_at,
         (u.email_confirmed_at is not null)
  from auth.users u
  where public.is_admin()
  order by u.created_at desc
$$;
revoke all on function public.is_admin() from anon, public;
grant execute on function public.is_admin() to authenticated;
revoke all on function public.admin_list_users() from anon, public;
grant execute on function public.admin_list_users() to authenticated;
