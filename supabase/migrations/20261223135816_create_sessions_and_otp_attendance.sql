-- Smart Attendance AI - Migration 3: class sessions, server-side OTP, attendance marking
-- Apply with Supabase CLI (npx supabase db push) or paste into SQL Editor.
-- Depends on Migration 1 (profiles/roles) and Migration 2 (courses/enrollments).
--
-- Security model:
-- 1) OTP is generated and verified ONLY in the database (never in the browser).
-- 2) Only the course's own approved lecturer can start a session.
-- 3) A new session for a course invalidates the previous code immediately.
-- 4) Code expires quickly (default 90 seconds, clamped to 30-300 seconds).
-- 5) Code is stored only as a salted SHA-256 hash.
-- 6) A student can mark attendance only once per session (enforced by unique key).
-- 7) Only students enrolled in that course can mark attendance.
-- 8) Failed guesses are rate-limited (5 per user per 60 seconds).
-- 9) Students can never read other students' attendance rows.

-- 1) Class sessions
create table if not exists public.class_sessions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  lecturer_id uuid not null references public.profiles(id) on delete cascade,
  otp_hash text not null,
  otp_salt text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists class_sessions_course_id_idx on public.class_sessions (course_id);
create index if not exists class_sessions_expires_at_idx on public.class_sessions (expires_at);

-- 2) Attendance records
create table if not exists public.attendance_records (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.class_sessions(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  marked_at timestamptz not null default now(),
  verification_method text not null default 'otp'
    check (verification_method in ('otp', 'otp_liveness', 'lecturer_override')),
  unique (session_id, student_id)
);

create index if not exists attendance_records_student_id_idx on public.attendance_records (student_id);
create index if not exists attendance_records_course_id_idx on public.attendance_records (course_id);

-- 3) Failed OTP attempts (rate limiting; private schema, not exposed via API)
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create table if not exists private.otp_failures (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  attempted_at timestamptz not null default now()
);

create index if not exists otp_failures_user_time_idx on private.otp_failures (user_id, attempted_at desc);
create index if not exists otp_failures_attempted_at_idx on private.otp_failures (attempted_at);

revoke all on table private.otp_failures from public, anon, authenticated;

-- 4) Enable RLS + grants (read-only for the Data API; writes happen via functions)
alter table public.class_sessions enable row level security;
alter table public.attendance_records enable row level security;

grant select on public.class_sessions to authenticated;
grant select on public.attendance_records to authenticated;

-- Lecturers can read sessions for their own courses only. Students cannot read sessions.
drop policy if exists "class_sessions_select_lecturer" on public.class_sessions;
create policy "class_sessions_select_lecturer"
  on public.class_sessions
  for select
  to authenticated
  using ((select private.owns_course(course_id)));

-- Students read only their own attendance rows; lecturers read rows for their own courses.
drop policy if exists "attendance_records_select_own_or_lecturer" on public.attendance_records;
create policy "attendance_records_select_own_or_lecturer"
  on public.attendance_records
  for select
  to authenticated
  using (
    (select auth.uid()) = student_id
    or (select private.owns_course(course_id))
  );

-- No direct insert/update/delete policies or grants: only the functions below write.

-- 5) Start a class session and create a short-lived OTP (lecturer only).
create or replace function public.start_class_session(
  p_course_id uuid,
  p_ttl_seconds integer default 90
)
returns table (
  session_id uuid,
  otp text,
  expires_at timestamptz,
  ttl_seconds integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_ttl integer;
  v_salt text;
  v_otp text;
  v_bytes bytea;
  v_num bigint;
  v_session public.class_sessions%rowtype;
begin
  if v_uid is null then
    raise exception 'You must be signed in to start a class session.';
  end if;

  if not exists (
    select 1 from public.profiles where id = v_uid and role = 'lecturer'
  ) then
    raise exception 'Only approved lecturers can start a class session.';
  end if;

  if not exists (
    select 1 from public.courses where id = p_course_id and lecturer_id = v_uid
  ) then
    raise exception 'You can only start sessions for your own courses.';
  end if;

  v_ttl := least(greatest(coalesce(p_ttl_seconds, 90), 30), 300);

  -- Invalidate any earlier active code for this course.
  update public.class_sessions s
  set expires_at = now()
  where s.course_id = p_course_id and s.expires_at > now();

  -- Cryptographically random 6-digit code from built-in UUID random bytes.
  v_bytes := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
  v_num := (
    (get_byte(v_bytes, 0)::bigint << 24)
    | (get_byte(v_bytes, 1)::bigint << 16)
    | (get_byte(v_bytes, 2)::bigint << 8)
    | get_byte(v_bytes, 3)::bigint
  ) % 1000000;
  v_otp := lpad(v_num::text, 6, '0');
  v_salt := replace(gen_random_uuid()::text, '-', '');

  insert into public.class_sessions (course_id, lecturer_id, otp_hash, otp_salt, expires_at)
  values (
    p_course_id,
    v_uid,
    encode(sha256(convert_to(v_salt || ':' || v_otp, 'UTF8')), 'hex'),
    v_salt,
    now() + make_interval(secs => v_ttl)
  )
  returning * into v_session;

  return query select v_session.id, v_otp, v_session.expires_at, v_ttl;
end;
$$;

revoke all on function public.start_class_session(uuid, integer) from public, anon;
grant execute on function public.start_class_session(uuid, integer) to authenticated;

-- 6) Mark attendance with the OTP (student only, enrolled only, once per session).
-- Returns JSON so failures can be recorded for rate limiting and still give a
-- clean, friendly result to the app.
create or replace function public.mark_attendance_with_otp(p_otp text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_otp text;
  v_fails integer;
  v_session public.class_sessions%rowtype;
  v_att public.attendance_records%rowtype;
  v_name text;
  v_already boolean := false;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'not_signed_in', 'message', 'You must be signed in to mark attendance.');
  end if;

  if not exists (select 1 from public.profiles where id = v_uid and role = 'student') then
    return jsonb_build_object('ok', false, 'code', 'not_student', 'message', 'Only student accounts can mark attendance.');
  end if;

  -- Rate limit: max 5 failed attempts per user in a rolling 60 seconds.
  select count(*) into v_fails
  from private.otp_failures f
  where f.user_id = v_uid
    and f.attempted_at > now() - interval '60 seconds';

  if v_fails >= 5 then
    return jsonb_build_object('ok', false, 'code', 'rate_limited', 'message', 'Too many incorrect attempts. Please wait a minute and try again.');
  end if;

  v_otp := trim(coalesce(p_otp, ''));
  if v_otp !~ '^[0-9]{6}$' then
    insert into private.otp_failures (user_id) values (v_uid);
    delete from private.otp_failures where attempted_at < now() - interval '1 day';
    return jsonb_build_object('ok', false, 'code', 'invalid_otp', 'message', 'Enter the 6-digit class code shown by your lecturer.');
  end if;

  -- Find a currently active session whose salted hash matches the entered code.
  select s.* into v_session
  from public.class_sessions s
  where s.expires_at > now()
    and s.otp_hash = encode(sha256(convert_to(s.otp_salt || ':' || v_otp, 'UTF8')), 'hex')
  order by s.created_at desc
  limit 1;

  if not found then
    insert into private.otp_failures (user_id) values (v_uid);
    delete from private.otp_failures where attempted_at < now() - interval '1 day';
    return jsonb_build_object('ok', false, 'code', 'invalid_otp', 'message', 'That code is incorrect or has expired. Check the code shown in class and try again.');
  end if;

  -- Only students enrolled in this course may mark attendance.
  if not exists (
    select 1 from public.enrollments e
    where e.course_id = v_session.course_id and e.student_id = v_uid
  ) then
    return jsonb_build_object('ok', false, 'code', 'not_enrolled', 'message', 'You are not enrolled in the course for that code.');
  end if;

  select c.name into v_name from public.courses c where c.id = v_session.course_id;

  -- One row per student per session (unique constraint).
  insert into public.attendance_records (session_id, course_id, student_id, verification_method)
  values (v_session.id, v_session.course_id, v_uid, 'otp')
  on conflict (session_id, student_id) do nothing
  returning * into v_att;

  if v_att.id is null then
    v_already := true;
    select * into v_att
    from public.attendance_records a
    where a.session_id = v_session.id and a.student_id = v_uid;
  end if;

  return jsonb_build_object(
    'ok', true,
    'already_marked', v_already,
    'attendance_id', v_att.id,
    'session_id', v_att.session_id,
    'course_name', v_name,
    'marked_at', v_att.marked_at
  );
end;
$$;

revoke all on function public.mark_attendance_with_otp(text) from public, anon;
grant execute on function public.mark_attendance_with_otp(text) to authenticated;

-- ---------------------------------------------------------------------------
-- HOW TO TEST (security)
-- ---------------------------------------------------------------------------
-- Test A: Only the course lecturer can start a session.
--   set local role authenticated;
--   select set_config('request.jwt.claim.sub', '<OTHER_LECTURER_UUID>', true);
--   select * from public.start_class_session('<COURSE_UUID>');
--   Expected: ERROR "You can only start sessions for your own courses."
--
-- Test B: A student cannot start a session.
--   set local role authenticated;
--   select set_config('request.jwt.claim.sub', '<STUDENT_UUID>', true);
--   select * from public.start_class_session('<COURSE_UUID>');
--   Expected: ERROR "Only approved lecturers can start a class session."
--
-- Test C: An enrolled student can mark once per session.
--   select public.mark_attendance_with_otp('<OTP>');
--   Expected: {"ok": true, "already_marked": false, ...}
--   Run again: {"ok": true, "already_marked": true, ...} (no duplicate row)
--
-- Test D: A non-enrolled student cannot mark with a valid code.
--   Expected: {"ok": false, "code": "not_enrolled", ...}
--
-- Test E: Expired code fails.
--   Expected: {"ok": false, "code": "invalid_otp", ...}
--
-- Test F: Direct insert into attendance_records fails for authenticated users.
--   insert into public.attendance_records (session_id, course_id, student_id)
--   values ('<SESSION_UUID>', '<COURSE_UUID>', '<STUDENT_UUID>');
--   Expected: permission denied / RLS violation.
