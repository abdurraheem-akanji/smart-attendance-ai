-- Smart Attendance AI - Migration 1: profiles table + role security (RLS)
-- Applied with the Supabase CLI: npx supabase db push
--
-- What this does:
-- 1) Creates a "profiles" table (one row per user).
-- 2) Turns on Row Level Security (RLS) so users can only access their own profile.
-- 3) Makes every new account a STUDENT by default (enforced in the database).
-- 4) Blocks users from changing their own role.
-- 5) Lets ONLY an admin (you, in the Supabase dashboard) approve lecturers.
--
-- IMPORTANT:
-- - Do NOT use the service_role key in the frontend.
-- - The role in user_metadata is NOT trusted for security.
-- - This schema makes the database the source of truth for roles.

-- 1) Profiles table
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text,
  role text not null default 'student' check (role in ('student', 'lecturer')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2) Enable Row Level Security (RLS)
alter table public.profiles enable row level security;

-- Explicit Data API grants for signed-in users only (RLS still limits rows to own row).
-- No grant to anon: anonymous visitors must never read profiles.
grant select, insert, update on public.profiles to authenticated;

-- 3) RLS policies
-- Users can read only their own profile.
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = id);

-- Users can insert only their own profile (the trigger also handles this).
drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles
  for insert
  to authenticated
  with check ((select auth.uid()) = id);

-- Users can update only their own profile.
-- (A trigger below blocks role changes, so they cannot promote themselves.)
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- No delete policy: users cannot delete profile rows from the app.

-- 4) Auto-create a profile when a new user signs up.
-- SECURITY DEFINER is required here because the trigger runs during signup.
-- We lock down search_path and only do a simple insert.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, email, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    new.email,
    'student' -- ALWAYS student by default. Never trust client-sent role.
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- Restrict function execute privileges.
revoke all on function public.handle_new_user() from public;
revoke all on function public.handle_new_user() from anon;
revoke all on function public.handle_new_user() from authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 5) Block role escalation (even if someone tries to update their own row).
create or replace function public.prevent_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Allow only the database/service-side (no authenticated end-user JWT) to change roles.
  -- When a normal user is logged in, auth.uid() is set. When you run SQL in the
  -- Supabase SQL Editor (or use service_role), auth.uid() is NULL.
  if new.role is distinct from old.role then
    if auth.uid() is not null then
      raise exception 'Role changes are not allowed.';
    end if;
  end if;

  -- Keep updated_at fresh.
  new.updated_at = now();
  return new;
end;
$$;

revoke all on function public.prevent_role_escalation() from public;
revoke all on function public.prevent_role_escalation() from anon;
revoke all on function public.prevent_role_escalation() from authenticated;

drop trigger if exists on_profile_role_guard on public.profiles;
create trigger on_profile_role_guard
  before update on public.profiles
  for each row execute function public.prevent_role_escalation();

-- 6) Backfill profiles for any users that already exist (safe to run again).
insert into public.profiles (id, full_name, email, role)
select
  u.id,
  coalesce(u.raw_user_meta_data ->> 'full_name', ''),
  u.email,
  'student'
from auth.users u
left join public.profiles p on p.id = u.id
where p.id is null;

-- ---------------------------------------------------------------------------
-- HOW TO APPROVE A LECTURER (admin only)
-- ---------------------------------------------------------------------------
-- 1. Ask the lecturer to create a normal account first (it will be a student).
-- 2. In Supabase Dashboard > Table Editor > profiles, find their row and change
--    role to 'lecturer' (then Save).
--
-- OR run this SQL in the SQL Editor (replace the email):
--
-- update public.profiles
-- set role = 'lecturer'
-- where email = 'lecturer@example.com';
--
-- The user must log out and log back in (or refresh) to see the new role in the app.
--
-- ---------------------------------------------------------------------------
-- HOW TO TEST (security)
-- ---------------------------------------------------------------------------
-- Test A: New accounts are students by default
--   - Sign up a new account in the app.
--   - In Table Editor > profiles, confirm role = 'student'.
--
-- Test B: A student cannot make themselves a lecturer (database blocks it)
--   - In SQL Editor, run:
--       set local role authenticated;
--       set local request.jwt.claim.sub = '<PASTE_USER_UUID_HERE>';
--       update public.profiles set role = 'lecturer' where id = '<PASTE_USER_UUID_HERE>';
--   - Expected result: ERROR "Role changes are not allowed."
--
-- Test C: Admin (you) can approve a lecturer
--   - In SQL Editor (normal editor, no role impersonation), run:
--       update public.profiles set role = 'lecturer' where email = 'someone@example.com';
--   - Expected result: update succeeds.
