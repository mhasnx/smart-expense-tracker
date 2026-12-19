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
drop function if exists public.admin_list_users();
create function public.admin_list_users()
returns table (id uuid, email text, phone text, created_at timestamptz, last_sign_in_at timestamptz, email_confirmed boolean)
language sql stable security definer set search_path = public, auth
as $$
  select u.id, u.email::text, coalesce(u.raw_user_meta_data ->> 'phone', u.phone), u.created_at, u.last_sign_in_at,
         (u.email_confirmed_at is not null)
  from auth.users u
  where public.is_admin()
  order by u.created_at desc
$$;
revoke all on function public.is_admin() from anon, public;
grant execute on function public.is_admin() to authenticated;
revoke all on function public.admin_list_users() from anon, public;
grant execute on function public.admin_list_users() to authenticated;

-- Admin-only account delete (cascades that user's transactions + AI usage).
-- Refuses to delete the Super Admin account itself.
create or replace function public.admin_delete_user(target_id uuid)
returns boolean
language plpgsql security definer set search_path = public, auth
as $$
declare target_email text;
begin
  if not public.is_admin() then return false; end if;
  select lower(email) into target_email from auth.users where id = target_id;
  if target_email is null or target_email = 'mahmudulhm2003@gmail.com' then return false; end if;
  delete from auth.users where id = target_id;
  return true;
end
$$;
revoke all on function public.admin_delete_user(uuid) from anon, public;
grant execute on function public.admin_delete_user(uuid) to authenticated;
