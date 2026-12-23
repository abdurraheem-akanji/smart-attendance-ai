import { useEffect, useState } from 'react'
import {
  createCourse,
  friendlyCourseError,
  generateCourseCode,
  joinCourse,
  validateCourseCode,
  validateCourseName,
} from '../lib/courses'
import {
  DEFAULT_OTP_TTL_SECONDS,
  friendlySessionError,
  startClassSession,
} from '../lib/attendance'
import {
  EmptyCoursesIllustration,
  EmptyStudentsIllustration,
} from './illustrations'

function IconPlus() {
  return (<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>)
}
function IconClose() {
  return (<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>)
}
function IconCopy() {
  return (<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="9" y="9" width="10" height="11" rx="2" stroke="currentColor" strokeWidth="1.8"/><path d="M15 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" stroke="currentColor" strokeWidth="1.8"/></svg>)
}
function IconCheck() {
  return (<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 12.75 11.25 15 15 9.75" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/><circle cx="12" cy="12" r="8.25" stroke="currentColor" strokeWidth="1.8"/></svg>)
}
function IconWarn() {
  return (<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 8v5M12 16h.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/><path d="M10.3 4.8 2.9 17.7A2 2 0 0 0 4.6 20.7h14.8a2 2 0 0 0 1.7-3L13.7 4.8a2 2 0 0 0-3.4 0Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/></svg>)
}

function formatDate(value) {
  if (!value) return ''
  try {
    return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value))
  } catch {
    return ''
  }
}

export default function CoursesView({ role, userId, courses, enrollments, onRefresh }) {
  const isLecturer = role === 'lecturer'
  const [showForm, setShowForm] = useState(false)
  const [name, setName] = useState('')
  const [code, setCode] = useState(() => generateCourseCode())
  const [joinCode, setJoinCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [copiedCode, setCopiedCode] = useState('')
  const [startingId, setStartingId] = useState('')
  const [activeSession, setActiveSession] = useState(null)
  const [nowTick, setNowTick] = useState(() => Date.now())

  // Countdown ticker for the OTP panel (display only; the server enforces expiry).
  useEffect(() => {
    if (!activeSession) return undefined
    const timer = setInterval(() => setNowTick(Date.now()), 500)
    return () => clearInterval(timer)
  }, [activeSession])

  const remainingSeconds = activeSession
    ? Math.max(0, Math.ceil((activeSession.deadline - nowTick) / 1000))
    : 0
  const sessionExpired = Boolean(activeSession) && remainingSeconds <= 0

  function openForm() {
    setError('')
    setSuccess('')
    if (isLecturer) {
      setName('')
      setCode(generateCourseCode())
    } else {
      setJoinCode('')
    }
    setShowForm(true)
  }

  async function handleCreate(e) {
    e.preventDefault()
    setError('')
    setSuccess('')

    const nameError = validateCourseName(name)
    if (nameError) { setError(nameError); return }
    const codeError = validateCourseCode(code)
    if (codeError) { setError(codeError); return }

    setBusy(true)
    try {
      const created = await createCourse({
        name,
        code: code.trim().toUpperCase(),
        lecturerId: userId,
      })
      setSuccess(`“${created.name}” created. Share code ${created.code} with your students.`)
      setShowForm(false)
      setName('')
      setCode(generateCourseCode())
      onRefresh()
    } catch (err) {
      setError(friendlyCourseError(err))
    } finally {
      setBusy(false)
    }
  }

  async function handleJoin(e) {
    e.preventDefault()
    setError('')
    setSuccess('')

    const cleanCode = joinCode.trim().toUpperCase()
    const codeError = validateCourseCode(cleanCode)
    if (codeError) { setError(codeError); return }

    setBusy(true)
    try {
      await joinCourse(cleanCode)
      setSuccess(`Joined course with code ${cleanCode}. It’s now in your course list.`)
      setShowForm(false)
      setJoinCode('')
      onRefresh()
    } catch (err) {
      setError(friendlyCourseError(err))
    } finally {
      setBusy(false)
    }
  }

  async function handleStartSession(course) {
    setError('')
    setSuccess('')
    setStartingId(course.id)
    try {
      const row = await startClassSession({
        courseId: course.id,
        ttlSeconds: DEFAULT_OTP_TTL_SECONDS,
      })
      setNowTick(Date.now())
      setActiveSession({
        courseId: course.id,
        courseName: course.name,
        otp: row.otp,
        ttlSeconds: row.ttl_seconds || DEFAULT_OTP_TTL_SECONDS,
        deadline: Date.now() + (row.ttl_seconds || DEFAULT_OTP_TTL_SECONDS) * 1000,
      })
    } catch (err) {
      setError(friendlySessionError(err))
    } finally {
      setStartingId('')
    }
  }

  async function handleCopy(courseCode) {
    try {
      await navigator.clipboard.writeText(courseCode)
      setCopiedCode(courseCode)
      setTimeout(() => setCopiedCode(''), 2000)
    } catch {
      setError(`Could not copy automatically. Write down the code: ${courseCode}`)
    }
  }

  const actionLabel = isLecturer ? 'Create course' : 'Join course'

  return (
    <section className="panel" aria-labelledby="courses-title">
      <div className="panel-head">
        <div>
          <h2 id="courses-title" className="panel-title">{isLecturer ? 'Courses' : 'My courses'}</h2>
          <p className="panel-sub">
            {isLecturer
              ? 'Create courses and share each join code with your students.'
              : 'Join a course using the code from your lecturer.'}
          </p>
        </div>
        <button type="button" className="btn btn-primary btn-small" onClick={openForm} disabled={busy}>
          <IconPlus />
          <span>{actionLabel}</span>
        </button>
      </div>

      {error && (
        <div className="banner banner-error" role="alert" aria-live="assertive">
          <IconWarn />
          <p>{error}</p>
        </div>
      )}
      {success && (
        <div className="banner banner-success" role="status" aria-live="polite">
          <IconCheck />
          <p>{success}</p>
        </div>
      )}

      {activeSession && (
        <div className={`otp-panel ${sessionExpired ? 'otp-panel-expired' : ''}`}>
          <div className="otp-copy">
            <p className="otp-eyebrow">Live class code · {activeSession.courseName}</p>
            <p
              className="otp-digits"
              aria-label={`Class code ${activeSession.otp.split('').join(' ')}`}
            >
              {activeSession.otp.slice(0, 3)}
              <span className="otp-gap" aria-hidden="true"> </span>
              {activeSession.otp.slice(3)}
            </p>
            <p className="otp-status" role="status" aria-live="polite">
              {sessionExpired
                ? 'Code expired. Start a new code for another session.'
                : `Share this code with your class. Expires in ${remainingSeconds}s.`}
            </p>
            <p className="otp-hint">Students enter it under “Mark attendance”. Only once per session.</p>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-small"
            onClick={() => setActiveSession(null)}
            disabled={startingId !== ''}
          >
            Hide code
          </button>
        </div>
      )}

      {showForm && (
        <div className="course-form">
          <div className="course-form-head">
            <h3>{actionLabel}</h3>
            <button type="button" className="icon-btn" onClick={() => setShowForm(false)} aria-label={`Close ${actionLabel.toLowerCase()} form`} disabled={busy}>
              <IconClose />
            </button>
          </div>

          {isLecturer ? (
            <form className="form-stack" onSubmit={handleCreate} noValidate>
              <div className="field">
                <label htmlFor="course-name">Course name</label>
                <input
                  id="course-name"
                  name="courseName"
                  type="text"
                  placeholder="e.g. Introduction to Computer Science"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={busy}
                  required
                  minLength={2}
                  maxLength={120}
                  autoFocus
                />
              </div>
              <div className="field">
                <label htmlFor="course-code">Join code</label>
                <input
                  id="course-code"
                  name="courseCode"
                  type="text"
                  className="code-input"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12))}
                  disabled={busy}
                  required
                  minLength={6}
                  maxLength={12}
                  autoComplete="off"
                  spellCheck="false"
                />
                <p className="field-hint">Students use this code to join. Only share it with your class.</p>
                <button type="button" className="text-link btn-reset-code" onClick={() => setCode(generateCourseCode())} disabled={busy}>
                  Generate a different code
                </button>
              </div>
              <div className="form-actions">
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? 'Creating…' : 'Create course'}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setShowForm(false)} disabled={busy}>
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <form className="form-stack" onSubmit={handleJoin} noValidate>
              <div className="field">
                <label htmlFor="join-code">Course join code</label>
                <input
                  id="join-code"
                  name="joinCode"
                  type="text"
                  className="code-input"
                  placeholder="e.g. K7M2PQ"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12))}
                  disabled={busy}
                  required
                  minLength={6}
                  maxLength={12}
                  autoComplete="off"
                  spellCheck="false"
                  autoFocus
                />
                <p className="field-hint">Ask your lecturer for the 6–12 character code.</p>
              </div>
              <div className="form-actions">
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? 'Joining…' : 'Join course'}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setShowForm(false)} disabled={busy}>
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {courses.length === 0 ? (
        <div className="empty-state">
          {isLecturer ? <EmptyCoursesIllustration className="empty-illustration" /> : <EmptyStudentsIllustration className="empty-illustration" />}
          <h3 className="empty-title">{isLecturer ? 'No courses yet' : 'You haven’t joined a course yet'}</h3>
          <p className="empty-text">
            {isLecturer
              ? 'Create your first course to get a join code for your students.'
              : 'Enter the join code your lecturer gave you to see the course here.'}
          </p>
          <button type="button" className="btn btn-primary" onClick={openForm} disabled={busy}>
            <IconPlus />
            <span>{actionLabel}</span>
          </button>
        </div>
      ) : (
        <ul className="course-list">
          {courses.map((course) => {
            const joinedAt = !isLecturer
              ? enrollments.find((row) => row.course_id === course.id)?.created_at
              : null
            return (
              <li key={course.id} className="course-item">
                <div className="course-item-main">
                  <div className="course-icon" aria-hidden="true"><IconBookSmall /></div>
                  <div className="course-info">
                    <h3 className="course-name">{course.name}</h3>
                    <p className="course-meta">
                      {isLecturer
                        ? `${course.student_count} ${course.student_count === 1 ? 'student' : 'students'} enrolled`
                        : joinedAt ? `Joined ${formatDate(joinedAt)}` : 'Enrolled'}
                    </p>
                  </div>
                </div>
                <div className="course-item-side">
                  <span className="course-code" aria-label={`Join code ${course.code}`}>{course.code}</span>
                  {isLecturer && (
                    <>
                      <button
                        type="button"
                        className="btn btn-secondary btn-small copy-btn"
                        onClick={() => handleCopy(course.code)}
                        aria-label={`Copy join code ${course.code} for ${course.name}`}
                      >
                        {copiedCode === course.code ? <IconCheck /> : <IconCopy />}
                        <span>{copiedCode === course.code ? 'Copied' : 'Copy'}</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-small"
                        onClick={() => handleStartSession(course)}
                        disabled={startingId === course.id}
                      >
                        <span>{startingId === course.id ? 'Starting…' : 'Start session'}</span>
                      </button>
                    </>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function IconBookSmall() {
  return (<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 5.5h9a2 2 0 0 1 2 2V20l-2.5-1.5L12 20l-2.5-1.5L7 20V7.5a2 2 0 0 1 2-2Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/></svg>)
}
