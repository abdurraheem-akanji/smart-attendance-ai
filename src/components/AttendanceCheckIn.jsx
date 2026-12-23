import { useEffect, useState } from 'react'
import { LIVENESS_PASS_VALID_MS } from '../lib/livenessEngine'
import { friendlySessionError, markAttendanceWithOtp } from '../lib/attendance'
import LivenessCheck from './LivenessCheck'

function IconCheck() {
  return (<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 12.75 11.25 15 15 9.75" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/><circle cx="12" cy="12" r="8.25" stroke="currentColor" strokeWidth="1.8"/></svg>)
}
function IconWarn() {
  return (<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 8v5M12 16h.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/><path d="M10.3 4.8 2.9 17.7A2 2 0 0 0 4.6 20.7h14.8a2 2 0 0 0 1.7-3L13.7 4.8a2 2 0 0 0-3.4 0Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/></svg>)
}
function IconKey() {
  return (<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M8.5 14.5a3.5 3.5 0 1 1 2.95-5.4H20v2.4h-1.8V14h-2.4v-2.5h-4.35a3.5 3.5 0 0 1-2.95 3Z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/><circle cx="8.5" cy="11" r="1" fill="currentColor"/></svg>)
}
function IconLockSmall() {
  return (<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2.5" stroke="currentColor" strokeWidth="1.8"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>)
}

function formatTime(value) {
  if (!value) return ''
  try {
    return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(value))
  } catch {
    return ''
  }
}

export default function AttendanceCheckIn({ onMarked }) {
  const [otp, setOtp] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [livenessAt, setLivenessAt] = useState(null)

  const unlocked = Boolean(livenessAt)

  // Once a face check pass is older than two minutes, lock step 2 again.
  useEffect(() => {
    if (!livenessAt) return undefined
    const remaining = Math.max(0, LIVENESS_PASS_VALID_MS - (Date.now() - livenessAt))
    const timer = setTimeout(() => {
      setLivenessAt(null)
      setError('Your face check expired after 2 minutes. Complete the face check again to mark attendance.')
    }, remaining)
    return () => clearTimeout(timer)
  }, [livenessAt])

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setSuccess('')

    if (!livenessAt) {
      setError('Complete the face check first, then enter your class code to mark attendance.')
      return
    }
    if (Date.now() - livenessAt > LIVENESS_PASS_VALID_MS) {
      setLivenessAt(null)
      setError('Your face check expired after 2 minutes. Complete the face check again to mark attendance.')
      return
    }

    const clean = otp.trim()
    if (!/^[0-9]{6}$/.test(clean)) {
      setError('Enter the 6-digit class code shown by your lecturer.')
      return
    }

    setBusy(true)
    try {
      const result = await markAttendanceWithOtp(clean, { livenessPassed: true })
      if (!result || result.ok !== true) {
        if (result?.code === 'liveness_required') {
          setLivenessAt(null)
          setError('Complete the face check before marking attendance.')
          return
        }
        setError(result?.message || 'That code is incorrect or has expired. Check the code shown in class and try again.')
        return
      }
      const courseName = result.course_name || 'your course'
      if (result.already_marked) {
        setSuccess(`You’ve already marked attendance for ${courseName} in this session.`)
      } else {
        const at = formatTime(result.marked_at)
        setSuccess(`Attendance marked for ${courseName}${at ? ` at ${at}` : ''}.`)
      }
      setOtp('')
      setLivenessAt(null)
      onMarked?.()
    } catch (err) {
      setError(friendlySessionError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel checkin-panel" aria-labelledby="checkin-title">
      <div className="checkin-head">
        <div className="checkin-icon" aria-hidden="true"><IconKey /></div>
        <div>
          <h2 id="checkin-title" className="panel-title">Mark attendance</h2>
          <p className="panel-sub">
            Complete a quick face check, then enter the 6-digit code your lecturer shows in class. The code expires quickly.
          </p>
        </div>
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

      <LivenessCheck
        verified={unlocked}
        onVerified={() => {
          setError('')
          setSuccess('')
          setLivenessAt(Date.now())
        }}
        onStart={() => {
          setError('')
          setSuccess('')
        }}
      />

      <form
        className={`verify-card checkin-code-card ${unlocked ? '' : 'is-locked'}`}
        onSubmit={handleSubmit}
        noValidate
        aria-labelledby="checkin-code-title"
      >
        <div className="verify-card-head">
          <span className={`verify-step ${unlocked ? '' : 'is-locked'}`} aria-hidden="true">
            {unlocked ? '2' : <IconLockSmall />}
          </span>
          <div>
            <h3 id="checkin-code-title" className="verify-title">Enter class code</h3>
            <p className="verify-sub">Step 2 of 2 · Use the 6-digit code shown by your lecturer.</p>
          </div>
        </div>

        <div className="checkin-form">
          <div className="field checkin-field">
            <label htmlFor="class-otp">Class code</label>
            <input
              id="class-otp"
              name="classCode"
              type="text"
              className="otp-input"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="one-time-code"
              placeholder="000000"
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
              disabled={!unlocked || busy}
              aria-describedby="class-otp-hint"
              required
            />
            <p id="class-otp-hint" className="field-hint">
              {unlocked
                ? 'You must be enrolled in the course. Each student can mark attendance only once per class.'
                : 'Complete the face check above to unlock this step.'}
            </p>
          </div>
          <button type="submit" className="btn btn-primary" disabled={!unlocked || busy}>
            {busy ? 'Checking code…' : 'Mark attendance'}
          </button>
        </div>
      </form>
    </section>
  )
}
