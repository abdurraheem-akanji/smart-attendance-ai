import { supabase } from './supabase'

export const DEFAULT_OTP_TTL_SECONDS = 90

/**
 * Start a class session. The OTP is generated on the server (database function)
 * and returned once to the lecturer's browser. The expiry is enforced server-side.
 */
export async function startClassSession({ courseId, ttlSeconds = DEFAULT_OTP_TTL_SECONDS }) {
  if (!supabase) throw new Error('Supabase is not connected.')
  const { data, error } = await supabase.rpc('start_class_session', {
    p_course_id: courseId,
    p_ttl_seconds: ttlSeconds,
  })
  if (error) throw error
  const row = Array.isArray(data) ? data[0] : data
  if (!row || !row.otp) throw new Error('Could not start the session. Please try again.')
  return row
}

/**
 * Send the entered OTP and the local liveness result to the server for
 * checking and attendance marking. Migration 5 refuses to mark unless
 * p_liveness_passed is true, and stores verification_method = 'otp_liveness'.
 * Only the true/false claim is sent; no camera frames or biometric data are.
 * Returns { ok: boolean, code?: string, message?: string, ... }.
 */
export async function markAttendanceWithOtp(otp, { livenessPassed = false } = {}) {
  if (!supabase) throw new Error('Supabase is not connected.')
  const { data, error } = await supabase.rpc('mark_attendance_with_otp', {
    p_otp: otp,
    p_liveness_passed: Boolean(livenessPassed),
  })
  if (error) throw error
  return data
}

export function friendlySessionError(error) {
  const msg = (error?.message || '').toLowerCase()
  if (msg.includes('network') || msg.includes('fetch')) {
    return 'Could not reach the server. Check your connection and try again.'
  }
  if (msg.includes('only approved lecturers')) return 'Only approved lecturers can start a class session.'
  if (msg.includes('your own courses')) return 'You can only start sessions for your own courses.'
  if (error?.code === 'PGRST202' || msg.includes('could not find the function') || msg.includes('does not exist')) {
    return 'The attendance feature needs its latest database update. Apply Migration 5 in Supabase, then try again.'
  }
  return error?.message || 'Something went wrong. Please try again.'
}

/* ---------- Attendance summaries (Step 5) ---------- */

function toCount(value) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? Math.trunc(number) : 0
}

function toPercentage(value) {
  if (value === null || value === undefined) return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function normalizeStudentAttendance(data) {
  const raw = data && typeof data === 'object' ? data : {}
  const overall = raw.overall && typeof raw.overall === 'object' ? raw.overall : {}
  return {
    overall: {
      attended: toCount(overall.attended),
      total: toCount(overall.total),
      percentage: toPercentage(overall.percentage),
    },
    courses: Array.isArray(raw.courses)
      ? raw.courses.map((course) => ({
          course_id: course.course_id,
          course_name: String(course.course_name || 'Course'),
          attended: toCount(course.attended),
          total_sessions: toCount(course.total_sessions),
          percentage: toPercentage(course.percentage),
        }))
      : [],
    history: Array.isArray(raw.history)
      ? raw.history.map((item) => ({
          attendance_id: item.attendance_id,
          session_id: item.session_id,
          course_id: item.course_id,
          course_name: String(item.course_name || 'Course'),
          marked_at: item.marked_at,
          verification_method: item.verification_method || 'otp',
        }))
      : [],
  }
}

function normalizeLecturerAttendance(data) {
  const raw = data && typeof data === 'object' ? data : {}
  const overall = raw.overall && typeof raw.overall === 'object' ? raw.overall : {}
  return {
    overall: {
      percentage: toPercentage(overall.percentage),
      present_count: toCount(overall.present_count),
      possible_count: toCount(overall.possible_count),
      sessions_count: toCount(overall.sessions_count),
      students_count: toCount(overall.students_count),
    },
    courses: Array.isArray(raw.courses)
      ? raw.courses.map((course) => ({
          course_id: course.course_id,
          course_name: String(course.course_name || 'Course'),
          course_code: String(course.course_code || ''),
          student_count: toCount(course.student_count),
          sessions_count: toCount(course.sessions_count),
          present_count: toCount(course.present_count),
          possible_count: toCount(course.possible_count),
          percentage: toPercentage(course.percentage),
          students: Array.isArray(course.students)
            ? course.students.map((student) => ({
                student_id: student.student_id,
                full_name: String(student.full_name || 'Student'),
                attended: toCount(student.attended),
                total_sessions: toCount(student.total_sessions),
                percentage: toPercentage(student.percentage),
                last_marked_at: student.last_marked_at || null,
              }))
            : [],
          sessions: Array.isArray(course.sessions)
            ? course.sessions.map((session) => ({
                session_id: session.session_id,
                created_at: session.created_at,
                expires_at: session.expires_at,
                present_count: toCount(session.present_count),
                students: Array.isArray(session.students)
                  ? session.students.map((student) => ({
                      student_id: student.student_id,
                      full_name: String(student.full_name || 'Student'),
                      marked_at: student.marked_at,
                      verification_method: student.verification_method || 'otp',
                    }))
                  : [],
              }))
            : [],
        }))
      : [],
  }
}

/**
 * Loads the signed-in user's own attendance summary from the database.
 * The RPC function checks their role again on the server; students only get
 * their own rows, lecturers only get their own courses.
 */
export async function loadAttendance(role) {
  if (!supabase) throw new Error('Supabase is not connected.')
  const rpcName = role === 'lecturer' ? 'get_lecturer_attendance' : 'get_my_attendance'
  const { data, error } = await supabase.rpc(rpcName)
  if (error) throw error
  return role === 'lecturer'
    ? normalizeLecturerAttendance(data)
    : normalizeStudentAttendance(data)
}

export function friendlyAttendanceError(error) {
  const msg = (error?.message || '').toLowerCase()
  if (msg.includes('network') || msg.includes('fetch')) {
    return 'Could not reach the server. Check your connection and try again.'
  }
  if (
    msg.includes('could not find the function') ||
    msg.includes('schema cache') ||
    msg.includes('does not exist')
  ) {
    return 'Attendance summaries are not set up in the database yet. Apply Migration 4 in Supabase, then try again.'
  }
  if (
    msg.includes('only student accounts') ||
    msg.includes('only approved lecturers') ||
    msg.includes('must be signed in')
  ) {
    return error.message
  }
  return 'Could not load attendance right now. Please try again.'
}

export function formatPercent(value) {
  if (value === null || value === undefined || value === '') return '—'
  const number = Number(value)
  if (!Number.isFinite(number)) return '—'
  const rounded = Math.round(number * 10) / 10
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}%`
}

export function formatMethod(value) {
  if (value === 'otp_liveness') return 'Class code + face check'
  if (value === 'lecturer_override') return 'Marked present by lecturer'
  return 'Class code (OTP)'
}

export function formatDateTime(value) {
  if (!value) return ''
  try {
    return new Intl.DateTimeFormat(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(value))
  } catch {
    return ''
  }
}

export function formatTime(value) {
  if (!value) return ''
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(value))
  } catch {
    return ''
  }
}
