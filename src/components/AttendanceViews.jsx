import { useEffect } from 'react'
import {
  formatDateTime,
  formatMethod,
  formatPercent,
  formatTime,
} from '../lib/attendance'
import {
  EmptyAttendanceIllustration,
  EmptyCoursesIllustration,
} from './illustrations'

function IconCheck() {
  return (<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 12.75 11.25 15 15 9.75" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/><circle cx="12" cy="12" r="8.25" stroke="currentColor" strokeWidth="1.8"/></svg>)
}
function IconWarn() {
  return (<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 8v5M12 16h.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/><path d="M10.3 4.8 2.9 17.7A2 2 0 0 0 4.6 20.7h14.8a2 2 0 0 0 1.7-3L13.7 4.8a2 2 0 0 0-3.4 0Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/></svg>)
}
function IconRefresh() {
  return (<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 6.3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/><path d="M20 5v6h-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>)
}

function ProgressBar({ value, label }) {
  if (value === null || value === undefined) return null
  const number = Number(value)
  if (!Number.isFinite(number)) return null
  const clamped = Math.max(0, Math.min(100, number))
  return (
    <div
      className="progress-track"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      aria-valuetext={formatPercent(number)}
    >
      <span className="progress-fill" style={{ width: `${clamped}%` }} />
    </div>
  )
}

function RefreshButton({ onClick, loading }) {
  return (
    <button type="button" className="btn btn-secondary btn-small" onClick={onClick} disabled={loading}>
      <IconRefresh />
      <span>{loading ? 'Refreshing…' : 'Refresh'}</span>
    </button>
  )
}

function AttendanceError({ message, onRetry, loading }) {
  if (!message) return null
  return (
    <div className="banner banner-error" role="alert" aria-live="assertive">
      <IconWarn />
      <div className="banner-body">
        <p>{message}</p>
        <button type="button" className="text-link banner-retry" onClick={onRetry} disabled={loading}>
          Try again
        </button>
      </div>
    </div>
  )
}

function getInitial(name) {
  const first = String(name || '').trim().charAt(0)
  return first ? first.toUpperCase() : 'S'
}

/**
 * Lecturer view: course attendance percentages, per-student rates, and who was
 * present in each session. Data comes only from get_lecturer_attendance() and
 * is limited by the database to this lecturer's own courses.
 */
export function LecturerAttendance({
  attendance,
  loading = false,
  error = '',
  onRefresh,
  onGoToCourses,
}) {
  // Refresh once when this view opens, in case students checked in meanwhile.
  useEffect(() => {
    onRefresh?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const overall = attendance?.overall
  const courses = attendance?.courses || []

  return (
    <section className="panel attendance-panel" aria-labelledby="lecturer-attendance-title">
      <div className="panel-head">
        <div>
          <h2 id="lecturer-attendance-title" className="panel-title">Attendance</h2>
          <p className="panel-sub">Attendance percentages and who was present in each session.</p>
        </div>
        <RefreshButton onClick={onRefresh} loading={loading} />
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {loading ? 'Refreshing attendance…' : ''}
      </p>

      <AttendanceError message={error} onRetry={onRefresh} loading={loading} />

      {!attendance && loading && (
        <p className="attendance-loading" role="status">Loading attendance…</p>
      )}

      {!attendance && !loading && !error && (
        <p className="attendance-empty-note">Attendance data is not available yet.</p>
      )}

      {attendance && courses.length === 0 && (
        <div className="empty-state">
          <EmptyCoursesIllustration className="empty-illustration" />
          <h3 className="empty-title">No courses yet</h3>
          <p className="empty-text">
            Create a course, then start a session and share the code with your class. Attendance will appear here.
          </p>
          <button type="button" className="btn btn-primary" onClick={onGoToCourses}>
            <span>Go to courses</span>
          </button>
        </div>
      )}

      {attendance && courses.length > 0 && (
        <>
          <div className="attendance-overview">
            <div className="attendance-overview-main">
              <p className="attendance-eyebrow">Average attendance</p>
              <p className="attendance-big">{formatPercent(overall.percentage)}</p>
              <p className="attendance-overview-note">
                {overall.possible_count === 0
                  ? 'No sessions with enrolled students yet. Start a session and share the code.'
                  : `${overall.present_count} of ${overall.possible_count} possible check-ins across ${overall.sessions_count} ${overall.sessions_count === 1 ? 'session' : 'sessions'}.`}
              </p>
            </div>
            <ProgressBar value={overall.percentage} label="Average attendance rate" />
            <div className="attendance-overview-facts">
              <span>
                <strong>{overall.students_count}</strong>{' '}
                {overall.students_count === 1 ? 'student' : 'students'}
              </span>
              <span>
                <strong>{overall.sessions_count}</strong>{' '}
                {overall.sessions_count === 1 ? 'session' : 'sessions'}
              </span>
            </div>
          </div>

          <div className="lecturer-course-list">
            {courses.map((course) => (
              <article key={course.course_id} className="attendance-card" aria-labelledby={`attendance-course-${course.course_id}`}>
                <header className="attendance-card-head">
                  <div className="attendance-card-title-wrap">
                    <h3 id={`attendance-course-${course.course_id}`} className="attendance-course-title">
                      {course.course_name}
                    </h3>
                    <p className="attendance-course-meta">
                      {course.student_count} {course.student_count === 1 ? 'student' : 'students'}
                      {' · '}
                      {course.sessions_count} {course.sessions_count === 1 ? 'session' : 'sessions'}
                      {course.possible_count > 0 && (
                        <>
                          {' · '}
                          {course.present_count} of {course.possible_count} check-ins
                        </>
                      )}
                    </p>
                  </div>
                  <div className="attendance-rate-badge">
                    <span className="attendance-rate-value">{formatPercent(course.percentage)}</span>
                    <span className="attendance-rate-label">attendance</span>
                  </div>
                </header>

                <ProgressBar value={course.percentage} label={`${course.course_name} attendance rate`} />

                {course.sessions_count === 0 && (
                  <p className="attendance-note">
                    No class sessions yet. Start a session from Courses when class begins, then students enter the 6-digit code.
                  </p>
                )}
                {course.student_count === 0 && (
                  <p className="attendance-note">
                    No students enrolled yet. Share join code <strong>{course.course_code}</strong> with your class.
                  </p>
                )}

                <div className="attendance-card-section">
                  <h4>Students</h4>
                  {course.students.length === 0 ? (
                    <p className="attendance-empty-note">No students have joined this course yet.</p>
                  ) : (
                    <ul className="attendance-student-list">
                      {course.students.map((student) => (
                        <li key={student.student_id} className="attendance-student-row">
                          <div className="attendance-student-main">
                            <span className="student-avatar" aria-hidden="true">{getInitial(student.full_name)}</span>
                            <div className="attendance-student-info">
                              <p className="attendance-student-name">{student.full_name}</p>
                              <p className="attendance-student-meta">
                                {student.total_sessions === 0
                                  ? 'No sessions held since joining.'
                                  : `${student.attended} of ${student.total_sessions} ${student.total_sessions === 1 ? 'session' : 'sessions'} attended.`}
                              </p>
                            </div>
                          </div>
                          <span className="attendance-pill">{formatPercent(student.percentage)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="attendance-card-section">
                  <h4>Present by session</h4>
                  {course.sessions.length === 0 ? (
                    <p className="attendance-empty-note">
                      Once you start a session, students who check in will appear here.
                    </p>
                  ) : (
                    <>
                      <ul className="session-list">
                        {course.sessions.map((session) => (
                          <li key={session.session_id} className="session-item">
                            <div className="session-head">
                              <time className="session-time" dateTime={session.created_at}>
                                {formatDateTime(session.created_at)}
                              </time>
                              <span className={`session-count ${session.present_count > 0 ? 'has-present' : ''}`}>
                                {session.present_count} present
                              </span>
                            </div>
                            {session.students.length === 0 ? (
                              <p className="attendance-empty-note">No check-ins for this session.</p>
                            ) : (
                              <ul className="present-list">
                                {session.students.map((student) => (
                                  <li key={student.student_id} className="present-student">
                                    <span className="present-dot" aria-hidden="true" />
                                    <span className="present-name">{student.full_name}</span>
                                    <time className="present-time" dateTime={student.marked_at}>
                                      {formatTime(student.marked_at)}
                                    </time>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </li>
                        ))}
                      </ul>
                      {course.sessions_count > course.sessions.length && (
                        <p className="attendance-note">
                          Showing the latest {course.sessions.length} of {course.sessions_count} sessions. Percentages include all sessions.
                        </p>
                      )}
                    </>
                  )}
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  )
}

/**
 * Student view: only this student's own attendance rate, per-course breakdown,
 * and check-in history. Data comes from get_my_attendance() (own rows only).
 */
export function StudentAttendance({
  attendance,
  loading = false,
  error = '',
  onRefresh,
  onGoToCourses,
}) {
  // Refresh once when this view opens, in case the lecturer started a session.
  useEffect(() => {
    onRefresh?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const overall = attendance?.overall
  const courses = attendance?.courses || []
  const history = attendance?.history || []

  return (
    <section className="panel attendance-panel" aria-labelledby="student-attendance-title">
      <div className="panel-head">
        <div>
          <h2 id="student-attendance-title" className="panel-title">My attendance</h2>
          <p className="panel-sub">Your attendance rate, course breakdown, and check-in history.</p>
        </div>
        <RefreshButton onClick={onRefresh} loading={loading} />
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {loading ? 'Refreshing attendance…' : ''}
      </p>

      <AttendanceError message={error} onRetry={onRefresh} loading={loading} />

      {!attendance && loading && (
        <p className="attendance-loading" role="status">Loading your attendance…</p>
      )}

      {!attendance && !loading && !error && (
        <p className="attendance-empty-note">Attendance data is not available yet.</p>
      )}

      {attendance && (
        <>
          <div className="attendance-overview">
            <div className="attendance-overview-main">
              <p className="attendance-eyebrow">Overall attendance</p>
              <p className="attendance-big">{formatPercent(overall.percentage)}</p>
              <p className="attendance-overview-note">
                {overall.total === 0
                  ? 'No classes have been held since you joined your courses.'
                  : `${overall.attended} of ${overall.total} ${overall.total === 1 ? 'class' : 'classes'} attended since you joined.`}
              </p>
            </div>
            <ProgressBar value={overall.percentage} label="Overall attendance rate" />
          </div>

          <div className="attendance-block">
            <h3 className="attendance-heading">By course</h3>
            {courses.length === 0 ? (
              <div className="attendance-inline-empty">
                <p className="attendance-empty-note">
                  You have not joined a course yet. Join one with the code from your lecturer to start tracking attendance.
                </p>
                {onGoToCourses && (
                  <button type="button" className="btn btn-primary btn-small" onClick={onGoToCourses}>
                    <span>Join a course</span>
                  </button>
                )}
              </div>
            ) : (
              <ul className="course-attendance-list">
                {courses.map((course) => (
                  <li key={course.course_id} className="course-attendance-row">
                    <div className="course-attendance-top">
                      <p className="course-attendance-name">{course.course_name}</p>
                      <span className="attendance-pill">{formatPercent(course.percentage)}</span>
                    </div>
                    <p className="course-attendance-meta">
                      {course.total_sessions === 0
                        ? 'No class sessions held since you joined.'
                        : `${course.attended} of ${course.total_sessions} ${course.total_sessions === 1 ? 'session' : 'sessions'} attended.`}
                    </p>
                    <ProgressBar value={course.percentage} label={`${course.course_name} attendance rate`} />
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="attendance-block">
            <h3 className="attendance-heading">Recent check-ins</h3>
            {history.length === 0 ? (
              <div className="attendance-inline-empty attendance-inline-empty-row">
                <EmptyAttendanceIllustration className="attendance-empty-art" />
                <p className="attendance-empty-note">
                  No check-ins yet. When your lecturer starts a session, enter the 6-digit code under “Mark attendance”.
                </p>
              </div>
            ) : (
              <ul className="checkin-history">
                {history.map((item) => (
                  <li key={item.attendance_id} className="checkin-history-item">
                    <span className="history-check" aria-hidden="true"><IconCheck /></span>
                    <div className="history-main">
                      <p className="history-course">{item.course_name}</p>
                      <p className="history-meta">
                        <time dateTime={item.marked_at}>{formatDateTime(item.marked_at)}</time>
                        {' · '}
                        {formatMethod(item.verification_method)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  )
}
