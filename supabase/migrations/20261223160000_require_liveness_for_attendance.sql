-- Smart Attendance AI - Migration 5: require face liveness for attendance
-- Apply by pasting this file's SQL into Supabase Dashboard -> SQL Editor and
-- clicking Run (or with the Supabase CLI: npx supabase db push).
-- Depends on Migrations 1-4.
--
-- What this changes:
-- 1) Removes the old one-argument mark_attendance_with_otp(text) function, so
--    there is no longer a route that marks attendance with only the class code.
-- 2) Recreates mark_attendance_with_otp(p_otp, p_liveness_passed) and refuses
--    to mark attendance unless p_liveness_passed is true.
-- 3) New marks are stored with verification_method = 'otp_liveness' so
--    lecturers and students can see that the face check was completed.
-- 4) Keeps the same server-side protections from Migration 3: approved student
--    role, hashed/expiring OTP, enrolled-only, one mark per session, and the
--    failure rate limit.
--
-- Honest security note:
--   The blink/head-turn check runs in the student's browser with MediaPipe.
--   No camera frames are sent to or stored by Supabase. The boolean below is
--   therefore a client-side claim: this function ensures the web app follows
--   the face-check flow and labels records truthfully, but it cannot stop a
--   modified client from calling the function with true or a pre-recorded
--   video from fooling a browser-only check. Stronger verification needs
--   server-side proctoring or hardware attestation, which would also require
--   uploading biometric data and changing the privacy design.

-- 1) Remove the old one-parameter version so only the liveness-aware function exists.
drop function if exists public.mark_attendance_with_otp(text);

-- 2) Mark attendance only after the face check claim is true.
create or replace function public.mark_attendance_with_otp(
  p_otp text,
  p_liveness_passed boolean default false
)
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

  -- No face check, no attendance mark. Returning before the OTP lookup also
  -- means an unverified caller cannot use this function to test class codes.
  if p_liveness_passed is not true then
    return jsonb_build_object(
      'ok', false,
      'code', 'liveness_required',
      'message', 'Complete the face check before marking attendance.'
    );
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
  values (v_session.id, v_session.course_id, v_uid, 'otp_liveness')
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
    'marked_at', v_att.marked_at,
    'verification_method', v_att.verification_method
  );
end;
$$;

revoke all on function public.mark_attendance_with_otp(text, boolean) from public, anon;
grant execute on function public.mark_attendance_with_otp(text, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- HOW TO TEST (security)
-- ---------------------------------------------------------------------------
-- Test A: One-argument (old) call no longer exists as a separate function.
--   select to_regprocedure('public.mark_attendance_with_otp(text)');
--   Expected: null
--
-- Test B: Without liveness confirmation, attendance is refused.
--   select public.mark_attendance_with_otp('<VALID_OTP>');
--   Expected: {"ok": false, "code": "liveness_required", ...}
--
-- Test C: With liveness confirmation, attendance is marked once as otp_liveness.
--   select public.mark_attendance_with_otp('<VALID_OTP>', true);
--   Expected: {"ok": true, "already_marked": false, "verification_method": "otp_liveness", ...}
--   Run again: {"ok": true, "already_marked": true, ...}
--
-- Test D: Signed-out / anon cannot execute the function.
--   Expected: permission denied / function not found for anon role.
--
-- Test E: Old Migration 3 protections still hold (non-enrolled, expired code,
--   rate limit, one row per session); re-run Tests D-F from Migration 3 using
--   two arguments, with true as the second argument.
