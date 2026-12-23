-- Smart Attendance AI - Migration 2: courses and enrollments
-- Run with Supabase CLI (npx supabase db push) or paste into SQL Editor.
-- Depends on Migration 1 (profiles table + role security).
--
-- Security model:
-- - Only an approved 'lecturer' can create/update/delete their own courses.
-- - A student joins a course ONLY by knowing its join code, via a locked-down
--   SECURITY DEFINER function (students cannot list all courses or guess codes
--   by querying the courses table).
-- - RLS limits every row to the people allowed to see it.

-- 1) Courses table
create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  lecturer_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 120),
  code text not null unique check (code ~ '^[A-Z0-9]{6,12}$'),
  created_at timestamptz not null default now()
);

create index if not exists courses_lecturer_id_idx on public.courses (lecturer_id);

-- 2) Enrollments table (one row per student per course)
create table if not exists public.enrollments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (course_id, student_id)
);

create index if not exists enrollments_student_id_idx on public.enrollments (student_id);
create index if not exists enrollments_course_id_idx on public.enrollments (course_id);

-- 3) Enable RLS
alter table public.courses enable row level security;
alter table public.enrollments enable row level security;

-- Explicit Data API grants for signed-in users only.
-- No grants to anon.
grant select, insert, update, delete on public.courses to authenticated;
grant select, insert on public.enrollments to authenticated;
-- (Students join via a function; no direct INSERT needed on enrollments for the app,
--  but keeping insert grant lets the SECURITY DEFINER function's owner manage rows.)

-- 4) Helpers (private schema = not callable through the Data API)
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

-- Is the current user an approved lecturer?
-- SECURITY INVOKER: reads profiles through its existing RLS (own row only).
create or replace function public.is_approved_lecturer()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'lecturer'
  );
$$;

revoke all on function public.is_approved_lecturer() from public, anon;
grant execute on function public.is_approved_lecturer() to authenticated;

-- SECURITY DEFINER helpers avoid RLS recursion between courses and enrollments.
-- Each includes an explicit auth.uid() check inside the function body.
create or replace function private.is_enrolled_in_course(p_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.enrollments
    where course_id = p_course_id and student_id = (select auth.uid())
  );
$$;

revoke all on function private.is_enrolled_in_course(uuid) from public, anon;
grant execute on function private.is_enrolled_in_course(uuid) to authenticated;

create or replace function private.owns_course(p_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.courses
    where id = p_course_id and lecturer_id = (select auth.uid())
  );
$$;

revoke all on function private.owns_course(uuid) from public, anon;
grant execute on function private.owns_course(uuid) to authenticated;

-- 5) Courses RLS policies
drop policy if exists "courses_select_own_or_enrolled" on public.courses;
create policy "courses_select_own_or_enrolled"
  on public.courses
  for select
  to authenticated
  using (
    (select auth.uid()) = lecturer_id
    or (select private.is_enrolled_in_course(courses.id))
  );

drop policy if exists "courses_insert_lecturer_only" on public.courses;
create policy "courses_insert_lecturer_only"
  on public.courses
  for insert
  to authenticated
  with check (
    (select auth.uid()) = lecturer_id
    and (select public.is_approved_lecturer())
  );

drop policy if exists "courses_update_lecturer_own" on public.courses;
create policy "courses_update_lecturer_own"
  on public.courses
  for update
  to authenticated
  using (
    (select auth.uid()) = lecturer_id
    and (select public.is_approved_lecturer())
  )
  with check (
    (select auth.uid()) = lecturer_id
    and (select public.is_approved_lecturer())
  );

drop policy if exists "courses_delete_lecturer_own" on public.courses;
create policy "courses_delete_lecturer_own"
  on public.courses
  for delete
  to authenticated
  using (
    (select auth.uid()) = lecturer_id
    and (select public.is_approved_lecturer())
  );

-- 6) Enrollments RLS policies
-- Students see their own enrollments; lecturers see enrollments for their own courses.
drop policy if exists "enrollments_select_own_or_lecturer" on public.enrollments;
create policy "enrollments_select_own_or_lecturer"
  on public.enrollments
  for select
  to authenticated
  using (
    (select auth.uid()) = student_id
    or (select private.owns_course(enrollments.course_id))
  );

-- Direct inserts are not allowed from the app (join happens via join_course_with_code).
-- This policy intentionally has no matching INSERT rule for authenticated users.

-- 7) Secure join-by-code function
-- SECURITY DEFINER is needed so a student can look up a course by code WITHOUT
-- being able to read the whole courses table. It explicitly checks auth.uid()
-- and only lets approved students join.
create or replace function public.join_course_with_code(p_code text)
returns public.enrollments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_course public.courses%rowtype;
  v_result public.enrollments%rowtype;
  v_uid uuid;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'You must be signed in to join a course.';
  end if;

  if not exists (select 1 from public.profiles where id = v_uid and role = 'student') then
    raise exception 'Only student accounts can join courses.';
  end if;

  select * into v_course
  from public.courses
  where code = upper(trim(coalesce(p_code, '')));

  if not found then
    raise exception 'Course code not found. Check the code from your lecturer.' using errcode = 'P0002';
  end if;

  insert into public.enrollments (course_id, student_id)
  values (v_course.id, v_uid)
  on conflict (course_id, student_id) do nothing;

  select * into v_result
  from public.enrollments
  where course_id = v_course.id and student_id = v_uid;

  return v_result;
end;
$$;

-- Lock down execution: only signed-in users may call it (not anon/PUBLIC).
revoke all on function public.join_course_with_code(text) from public, anon;
grant execute on function public.join_course_with_code(text) to authenticated;

-- ---------------------------------------------------------------------------
-- HOW TO TEST (security)
-- ---------------------------------------------------------------------------
-- Test A: A student cannot create a course
--   set local role authenticated;
--   select set_config('request.jwt.claim.sub', '<STUDENT_UUID>', true);
--   insert into public.courses (lecturer_id, name, code)
--   values ('<STUDENT_UUID>', 'Fake Course', 'ABC123');
--   Expected: permission denied / RLS violation.
--
-- Test B: A student cannot read all courses
--   set local role authenticated;
--   select set_config('request.jwt.claim.sub', '<STUDENT_UUID>', true);
--   select * from public.courses;
--   Expected: only courses they are enrolled in (0 before joining).
--
-- Test C: A student joins a valid course by code
--   select * from public.join_course_with_code('COURSE_CODE');
--   Expected: one enrollment row returned.
--
-- Test D: Joining again does not create a duplicate
--   select * from public.join_course_with_code('COURSE_CODE');
--   Expected: same single enrollment row.
--
-- Test E: A student cannot insert an enrollment directly
--   set local role authenticated;
--   select set_config('request.jwt.claim.sub', '<STUDENT_UUID>', true);
--   insert into public.enrollments (course_id, student_id)
--   values ('<COURSE_UUID>', '<STUDENT_UUID>');
--   Expected: permission denied / RLS violation.
