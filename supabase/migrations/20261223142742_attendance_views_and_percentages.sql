-- Smart Attendance AI - Migration 4: attendance views and percentages
-- Apply with the Supabase CLI (npx supabase db push) or paste the SQL inside
-- this file into Supabase Dashboard -> SQL Editor and click Run.
-- Depends on Migrations 1 (profiles/roles), 2 (courses/enrollments) and
-- 3 (class_sessions/attendance_records).
--
-- What this adds:
-- 1) Stops the browser from reading OTP hashes/salts (column-level read grant).
-- 2) get_my_attendance(): a student's own attendance only (courses + history).
-- 3) get_lecturer_attendance(): only the signed-in lecturer's own courses,
--    with per-student percentages and who was present in each session.
--
-- How percentages are calculated:
-- - For one student in one course: sessions attended / sessions held since the
--   student joined that course (plus any older session the student attended).
-- - For a course or overall: total attended check-ins / total possible check-ins.
-- - Null means there is no data yet (no sessions or no enrolled students), so
--   the UI can show an honest "—" instead of a fake 0%.

-- ---------------------------------------------------------------------------
-- 1) Hide OTP secret columns from every API role (defense in depth).
--    The RPC functions below run as the table owner and do not need this grant.
-- ---------------------------------------------------------------------------
revoke select on public.class_sessions from authenticated;
revoke all on public.class_sessions from anon;
grant select (id, course_id, lecturer_id, created_at, expires_at)
  on public.class_sessions to authenticated;

-- Indexes for the attendance calculations and session history.
create index if not exists class_sessions_course_created_idx
  on public.class_sessions (course_id, created_at desc);
create index if not exists attendance_records_course_student_idx
  on public.attendance_records (course_id, student_id);

-- ---------------------------------------------------------------------------
-- 2) Student: my attendance summary (own records only).
-- ---------------------------------------------------------------------------
create or replace function public.get_my_attendance()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_courses jsonb;
  v_history jsonb;
  v_attended integer := 0;
  v_total integer := 0;
  v_percentage numeric;
begin
  if v_uid is null then
    raise exception 'You must be signed in to view your attendance.';
  end if;

  if not exists (
    select 1 from public.profiles p where p.id = v_uid and p.role = 'student'
  ) then
    raise exception 'Only student accounts can view this attendance summary.';
  end if;

  with course_stats as (
    select
      c.id as course_id,
      c.name as course_name,
      (
        select count(*)::int
        from public.attendance_records a
        where a.course_id = c.id
          and a.student_id = v_uid
      ) as attended,
      (
        select count(*)::int
        from public.class_sessions s
        where s.course_id = c.id
          and (
            s.created_at >= e.created_at
            or exists (
              select 1
              from public.attendance_records a
              where a.session_id = s.id
                and a.student_id = v_uid
            )
          )
      ) as total_sessions
    from public.enrollments e
    join public.courses c on c.id = e.course_id
    where e.student_id = v_uid
  )
  select
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'course_id', cs.course_id,
          'course_name', cs.course_name,
          'attended', cs.attended,
          'total_sessions', cs.total_sessions,
          'percentage',
            case
              when cs.total_sessions = 0 then null
              else round(100.0 * cs.attended / cs.total_sessions, 1)
            end
        )
        order by cs.course_name, cs.course_id
      ),
      '[]'::jsonb
    ),
    coalesce(sum(cs.attended), 0)::int,
    coalesce(sum(cs.total_sessions), 0)::int
  into v_courses, v_attended, v_total
  from course_stats cs;

  if v_total > 0 then
    v_percentage := round(100.0 * v_attended / v_total, 1);
  else
    v_percentage := null;
  end if;

  select coalesce(
    jsonb_agg(h.item order by h.marked_at desc, h.attendance_id),
    '[]'::jsonb
  )
  into v_history
  from (
    select
      a.id as attendance_id,
      a.marked_at,
      jsonb_build_object(
        'attendance_id', a.id,
        'session_id', a.session_id,
        'course_id', a.course_id,
        'course_name', c.name,
        'marked_at', a.marked_at,
        'verification_method', a.verification_method
      ) as item
    from public.attendance_records a
    join public.courses c on c.id = a.course_id
    where a.student_id = v_uid
    order by a.marked_at desc
    limit 50
  ) h;

  return jsonb_build_object(
    'overall', jsonb_build_object(
      'attended', v_attended,
      'total', v_total,
      'percentage', v_percentage
    ),
    'courses', v_courses,
    'history', v_history
  );
end;
$$;

revoke all on function public.get_my_attendance() from public, anon;
grant execute on function public.get_my_attendance() to authenticated;

-- ---------------------------------------------------------------------------
-- 3) Lecturer: attendance for my own courses only.
-- ---------------------------------------------------------------------------
create or replace function public.get_lecturer_attendance()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_course record;
  v_courses jsonb := '[]'::jsonb;
  v_students_json jsonb;
  v_sessions_json jsonb;
  v_student_count integer;
  v_present_count integer;
  v_possible_count integer;
  v_session_count integer;
  v_course_percentage numeric;
  v_total_present integer := 0;
  v_total_possible integer := 0;
  v_total_sessions integer := 0;
  v_total_students integer := 0;
  v_overall_percentage numeric;
begin
  if v_uid is null then
    raise exception 'You must be signed in to view attendance.';
  end if;

  if not exists (
    select 1 from public.profiles p where p.id = v_uid and p.role = 'lecturer'
  ) then
    raise exception 'Only approved lecturers can view this attendance summary.';
  end if;

  for v_course in
    select c.id as course_id, c.name as course_name, c.code as course_code
    from public.courses c
    where c.lecturer_id = v_uid
    order by c.name, c.id
  loop
    with enrolled as (
      select
        e.student_id,
        e.created_at,
        coalesce(nullif(btrim(p.full_name), ''), 'Student') as full_name
      from public.enrollments e
      left join public.profiles p on p.id = e.student_id
      where e.course_id = v_course.course_id
    ),
    student_stats as (
      select
        en.student_id,
        en.full_name,
        (
          select count(*)::int
          from public.attendance_records a
          where a.course_id = v_course.course_id
            and a.student_id = en.student_id
        ) as attended,
        (
          select count(*)::int
          from public.class_sessions s
          where s.course_id = v_course.course_id
            and (
              s.created_at >= en.created_at
              or exists (
                select 1
                from public.attendance_records a
                where a.session_id = s.id
                  and a.student_id = en.student_id
              )
            )
        ) as total_sessions,
        (
          select max(a.marked_at)
          from public.attendance_records a
          where a.course_id = v_course.course_id
            and a.student_id = en.student_id
        ) as last_marked_at
      from enrolled en
    )
    select
      coalesce(
        jsonb_agg(
          jsonb_build_object(
            'student_id', ss.student_id,
            'full_name', ss.full_name,
            'attended', ss.attended,
            'total_sessions', ss.total_sessions,
            'percentage',
              case
                when ss.total_sessions = 0 then null
                else round(100.0 * ss.attended / ss.total_sessions, 1)
              end,
            'last_marked_at', ss.last_marked_at
          )
          order by ss.full_name, ss.student_id
        ),
        '[]'::jsonb
      ),
      count(*)::int,
      coalesce(sum(ss.attended), 0)::int,
      coalesce(sum(ss.total_sessions), 0)::int
    into v_students_json, v_student_count, v_present_count, v_possible_count
    from student_stats ss;

    select count(*)::int
    into v_session_count
    from public.class_sessions s
    where s.course_id = v_course.course_id;

    -- Latest 20 sessions per course (keeps the response small on slow networks).
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'session_id', ls.session_id,
          'created_at', ls.created_at,
          'expires_at', ls.expires_at,
          'present_count', (
            select count(*)::int
            from public.attendance_records a
            where a.session_id = ls.session_id
          ),
          'students', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'student_id', a.student_id,
                'full_name', coalesce(nullif(btrim(p.full_name), ''), 'Student'),
                'marked_at', a.marked_at,
                'verification_method', a.verification_method
              )
              order by a.marked_at, a.student_id
            )
            from public.attendance_records a
            left join public.profiles p on p.id = a.student_id
            where a.session_id = ls.session_id
          ), '[]'::jsonb)
        )
        order by ls.created_at desc
      ),
      '[]'::jsonb
    )
    into v_sessions_json
    from (
      select s.id as session_id, s.created_at, s.expires_at
      from public.class_sessions s
      where s.course_id = v_course.course_id
      order by s.created_at desc
      limit 20
    ) ls;

    if v_possible_count > 0 then
      v_course_percentage := round(100.0 * v_present_count / v_possible_count, 1);
    else
      v_course_percentage := null;
    end if;

    v_total_present := v_total_present + v_present_count;
    v_total_possible := v_total_possible + v_possible_count;
    v_total_sessions := v_total_sessions + v_session_count;

    v_courses := v_courses || jsonb_build_array(
      jsonb_build_object(
        'course_id', v_course.course_id,
        'course_name', v_course.course_name,
        'course_code', v_course.course_code,
        'student_count', v_student_count,
        'sessions_count', v_session_count,
        'present_count', v_present_count,
        'possible_count', v_possible_count,
        'percentage', v_course_percentage,
        'students', v_students_json,
        'sessions', v_sessions_json
      )
    );
  end loop;

  select count(distinct e.student_id)::int
  into v_total_students
  from public.enrollments e
  join public.courses c on c.id = e.course_id
  where c.lecturer_id = v_uid;

  if v_total_possible > 0 then
    v_overall_percentage := round(100.0 * v_total_present / v_total_possible, 1);
  else
    v_overall_percentage := null;
  end if;

  return jsonb_build_object(
    'overall', jsonb_build_object(
      'percentage', v_overall_percentage,
      'present_count', v_total_present,
      'possible_count', v_total_possible,
      'sessions_count', v_total_sessions,
      'students_count', v_total_students
    ),
    'courses', v_courses
  );
end;
$$;

revoke all on function public.get_lecturer_attendance() from public, anon;
grant execute on function public.get_lecturer_attendance() to authenticated;

-- ---------------------------------------------------------------------------
-- HOW TO TEST (security)
-- ---------------------------------------------------------------------------
-- Test A: A student cannot call the lecturer summary.
--   set local role authenticated;
--   select set_config('request.jwt.claim.sub', '<STUDENT_UUID>', true);
--   select public.get_lecturer_attendance();
--   Expected: ERROR "Only approved lecturers can view this attendance summary."
--
-- Test B: A lecturer cannot call the student summary.
--   set local role authenticated;
--   select set_config('request.jwt.claim.sub', '<LECTURER_UUID>', true);
--   select public.get_my_attendance();
--   Expected: ERROR "Only student accounts can view this attendance summary."
--
-- Test C: A student's summary shows only their own courses and history.
--   select public.get_my_attendance();
--   Expected: JSON with only that student's enrolled courses and their own rows.
--
-- Test D: A lecturer's summary includes only courses where lecturer_id = their id.
--   select public.get_lecturer_attendance();
--   Expected: JSON with only their own courses, students and sessions.
--
-- Test E: OTP hashes cannot be read through the Data API.
--   (As a lecturer) select otp_hash from public.class_sessions limit 1;
--   Expected: permission denied for table class_sessions.
