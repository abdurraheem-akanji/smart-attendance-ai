import { supabase } from './supabase'

// Avoids look-alike characters (0/O, 1/I) so codes are easy to read aloud in class.
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function generateCourseCode(length = 6) {
  const bytes = new Uint8Array(length)
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256)
    }
  }
  return Array.from(bytes, (byte) => CODE_CHARS[byte % CODE_CHARS.length]).join('')
}

export function validateCourseName(name) {
  const trimmed = (name || '').trim()
  if (trimmed.length < 2) return 'Course name must be at least 2 characters.'
  if (trimmed.length > 120) return 'Course name must be 120 characters or fewer.'
  return ''
}

export function validateCourseCode(code) {
  const trimmed = (code || '').trim().toUpperCase()
  if (!/^[A-Z0-9]{6,12}$/.test(trimmed)) {
    return 'Use 6 to 12 letters or numbers, with no spaces or symbols.'
  }
  return ''
}

export function friendlyCourseError(error) {
  const msg = (error?.message || '').toLowerCase()
  const code = error?.code || ''
  if (code === '23505' || msg.includes('duplicate key')) {
    return 'That course code is already taken. Generate a new code and try again.'
  }
  if (code === 'P0002' || msg.includes('course code not found')) {
    return 'Course code not found. Check the code your lecturer shared.'
  }
  if (msg.includes('only student accounts') || msg.includes('must be signed in')) {
    return msg
  }
  if (msg.includes('permission denied') || msg.includes('row-level security') || msg.includes('rls')) {
    return 'You do not have permission to do this. If you are a lecturer, ask the admin to approve your lecturer role.'
  }
  if (msg.includes('network') || msg.includes('fetch')) {
    return 'Could not reach Supabase. Check your connection and try again.'
  }
  return error?.message || 'Something went wrong. Please try again.'
}

/**
 * Loads only the rows this user is allowed to see (RLS enforces this in the database).
 * Returns courses + counts for the dashboard summary cards.
 */
export async function loadWorkspace() {
  if (!supabase) throw new Error('Supabase is not connected.')

  const [coursesRes, enrollmentsRes] = await Promise.all([
    supabase
      .from('courses')
      .select('id, name, code, created_at')
      .order('created_at', { ascending: false }),
    supabase
      .from('enrollments')
      .select('id, course_id, student_id, created_at')
      .order('created_at', { ascending: false }),
  ])

  if (coursesRes.error) throw coursesRes.error
  if (enrollmentsRes.error) throw enrollmentsRes.error

  const courses = coursesRes.data || []
  const enrollments = enrollmentsRes.data || []
  const courseIds = new Set(courses.map((course) => course.id))
  const relevantEnrollments = enrollments.filter((row) => courseIds.has(row.course_id))

  const countByCourse = {}
  const uniqueStudents = new Set()
  for (const row of relevantEnrollments) {
    countByCourse[row.course_id] = (countByCourse[row.course_id] || 0) + 1
    uniqueStudents.add(row.student_id)
  }

  return {
    courses: courses.map((course) => ({
      ...course,
      student_count: countByCourse[course.id] || 0,
    })),
    enrollments: relevantEnrollments,
    studentCount: uniqueStudents.size,
  }
}

export async function createCourse({ name, code, lecturerId }) {
  const { data, error } = await supabase
    .from('courses')
    .insert({
      name: name.trim(),
      code: code.trim().toUpperCase(),
      lecturer_id: lecturerId,
    })
    .select('id, name, code, created_at')
    .single()

  if (error) throw error
  return data
}

export async function joinCourse(code) {
  // Uses the locked-down database function; students cannot list all courses.
  const { data, error } = await supabase.rpc('join_course_with_code', {
    p_code: code.trim().toUpperCase(),
  })

  if (error) throw error
  return data
}
