import { useEffect, useState } from 'react'
import { supabase, supabaseConfigError } from './lib/supabase'
import { loadWorkspace } from './lib/courses'
import {
  formatPercent,
  friendlyAttendanceError,
  loadAttendance,
} from './lib/attendance'
import CoursesView from './components/CoursesView'
import AttendanceCheckIn from './components/AttendanceCheckIn'
import {
  LecturerAttendance,
  StudentAttendance,
} from './components/AttendanceViews'
import {
  HeroIllustration,
  LoginIllustration,
  EmptyCoursesIllustration,
} from './components/illustrations'

/**
 * Smart Attendance AI
 * Steps 1-7: auth + role-safe profiles + dashboard shell, courses, server-side
 * OTP check-in, attendance percentages/views, local face liveness check, and
 * deployment setup.
 * - Every new account is a student by default (enforced in the database).
 * - Lecturer role can only be approved by an admin in Supabase.
 * - OTP creation/checking and attendance summaries live in Postgres RPCs.
 * - Face liveness runs locally in the browser; only a pass/fail claim is sent.
 */

/* ---------- Icons (inline SVG, decorative) ---------- */
function IconKey() {
  return (<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M8.5 14.5a3.5 3.5 0 1 1 2.95-5.4H20v2.4h-1.8V14h-2.4v-2.5h-4.35a3.5 3.5 0 0 1-2.95 3Z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/><circle cx="8.5" cy="11" r="1" fill="currentColor"/></svg>)
}
function IconFace() {
  return (<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M8 4.5h2M14 4.5h2M4.5 9V7.5A3 3 0 0 1 7.5 4.5M19.5 9V7.5a3 3 0 0 0-3-3M4.5 15v1.5a3 3 0 0 0 3 3M19.5 15v1.5a3 3 0 0 1-3 3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/><path d="M9 10.25h.01M15 10.25h.01M9.5 14c.7.8 1.6 1.2 2.5 1.2s1.8-.4 2.5-1.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>)
}
function IconChart() {
  return (<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 19h14M7.5 16v-5M12 16V8M16.5 16v-8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>)
}
function IconShield() {
  return (<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3.75 19 6.5V11c0 4.5-2.9 7.7-7 9.25-4.1-1.55-7-4.75-7-9.25V6.5l7-2.75Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/><path d="m9.25 11.75 1.8 1.8 3.7-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>)
}
function IconClock() {
  return (<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="8.25" stroke="currentColor" strokeWidth="1.8"/><path d="M12 7.5V12l3 1.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>)
}
function IconUsers() {
  return (<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M16 18.5c0-1.9-1.8-3.5-4-3.5s-4 1.6-4 3.5M12 12a2.75 2.75 0 1 0 0-5.5 2.75 2.75 0 0 0 0 5.5Zm6.5 6c0-1.5-1.1-2.8-2.7-3.2M15.5 11.5a2.25 2.25 0 1 0 0-4.3M5.5 18c0-1.5 1.1-2.8 2.7-3.2M8.5 11.5a2.25 2.25 0 1 1 0-4.3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>)
}
function IconArrowLeft() {
  return (<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M10 7 5 12m0 0 5 5m-5-5h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>)
}
function IconInfo() {
  return (<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="8.25" stroke="currentColor" strokeWidth="1.8"/><path d="M12 11.5v4M12 8.25h.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>)
}
function IconCheck() {
  return (<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 12.75 11.25 15 15 9.75" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/><circle cx="12" cy="12" r="8.25" stroke="currentColor" strokeWidth="1.8"/></svg>)
}
function IconWarn() {
  return (<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 8v5M12 16h.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/><path d="M10.3 4.8 2.9 17.7A2 2 0 0 0 4.6 20.7h14.8a2 2 0 0 0 1.7-3L13.7 4.8a2 2 0 0 0-3.4 0Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/></svg>)
}
function IconLogout() {
  return (<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h7A1.5 1.5 0 0 1 19 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 9 18.5V17" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/><path d="M5 12h9m-3-3 3 3-3 3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>)
}
function IconHome() {
  return (<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1v-9.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/></svg>)
}
function IconBook() {
  return (<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 5.5h9a2 2 0 0 1 2 2V20l-2.5-1.5L12 20l-2.5-1.5L7 20V7.5a2 2 0 0 1 2-2Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/><path d="M9 8.5h5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>)
}
function IconPlus() {
  return (<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>)
}

function BrandMark() {
  return (
    <div className="brand-mark" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none">
        <path d="M9 12.75 11.25 15 15 9.75" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M12 3.75 19 6.5V11c0 4.5-2.9 7.7-7 9.25-4.1-1.55-7-4.75-7-9.25V6.5l7-2.75Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      </svg>
    </div>
  )
}

/* ---------- Helpers ---------- */
function friendlyAuthError(message) {
  const m = (message || '').toLowerCase()
  if (m.includes('invalid login credentials')) return 'The email or password is not correct. Please try again.'
  if (m.includes('user already registered')) return 'An account with this email already exists. Try logging in instead.'
  if (m.includes('password should be at least')) return 'Password is too short. Use at least 6 characters.'
  if (m.includes('unable to validate email') || m.includes('invalid email')) return 'Please enter a valid email address.'
  if (m.includes('email not confirmed')) return 'Please confirm your email address first, then log in. (For local testing you can turn off email confirmation in Supabase.)'
  if (m.includes('network') || m.includes('fetch') || m.includes('failed to fetch')) return 'Could not reach Supabase. Check your internet connection and your .env.local values.'
  if (m.includes('signups not allowed')) return 'Sign-ups are disabled for this Supabase project. Enable them in Supabase Auth settings.'
  return message || 'Something went wrong. Please try again.'
}

function getDisplayName(profile, user) {
  return profile?.full_name || user?.user_metadata?.full_name || user?.email || 'there'
}
function getFirstName(name) {
  const n = (name || '').trim()
  if (!n) return 'there'
  return n.split(/\s+/)[0]
}

function Message({ kind, children }) {
  if (!children) return null
  const cls = kind === 'error' ? 'banner banner-error' : kind === 'success' ? 'banner banner-success' : 'banner banner-info'
  const Icon = kind === 'error' ? IconWarn : kind === 'success' ? IconCheck : IconInfo
  return (
    <div className={cls} role={kind === 'error' ? 'alert' : 'status'} aria-live="polite">
      <Icon />
      <p>{children}</p>
    </div>
  )
}

/* ---------- Landing ---------- */
function LandingPage({ onNavigate }) {
  return (
    <>
      <section className="hero" aria-labelledby="hero-title">
        <div className="container hero-inner">
          <div className="hero-copy">
            <p className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true"></span>
              Built for real classrooms
            </p>
            <h1 id="hero-title">Attendance that checks who&apos;s really there.</h1>
            <p className="hero-lead">
              Smart Attendance AI combines a short-lived class code with a quick blink-and-head-turn liveness check, making casual attendance sharing harder.
            </p>
            <div className="hero-actions">
              <button type="button" className="btn btn-primary" onClick={() => onNavigate('register')}>
                Get started
                <svg className="btn-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12h14m-6-5 5 5-5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => onNavigate('login')}>Log in</button>
            </div>
            <p className="hero-note">
              <IconShield />
              <span>Camera use needs consent. No photos or video are saved.</span>
            </p>
          </div>

          <div className="hero-visual">
            <HeroIllustration className="hero-illustration" />
          </div>
        </div>
      </section>

      <section className="features" aria-labelledby="features-title">
        <div className="container">
          <div className="section-head">
            <p className="eyebrow"><span className="eyebrow-dot" aria-hidden="true"></span>How it works</p>
            <h2 id="features-title" className="section-title">Simple for class. Harder to fake.</h2>
          </div>
          <ul className="feature-cards">
            <li className="feature-card">
              <div className="feature-icon" aria-hidden="true"><IconKey /></div>
              <h3>One-time class code</h3>
              <p>The lecturer starts a session and shares a code that expires quickly.</p>
            </li>
            <li className="feature-card">
              <div className="feature-icon" aria-hidden="true"><IconFace /></div>
              <h3>Quick liveness check</h3>
              <p>Students confirm presence with a quick blink and head turn. No photos saved.</p>
            </li>
            <li className="feature-card">
              <div className="feature-icon" aria-hidden="true"><IconChart /></div>
              <h3>Clear attendance records</h3>
              <p>Lecturers see who attended. Students see only their own percentage.</p>
            </li>
          </ul>
        </div>
      </section>

      <section className="trust-strip" aria-label="Key promises">
        <div className="container">
          <ul className="trust-list">
            <li className="trust-item">
              <div className="trust-icon" aria-hidden="true"><IconClock /></div>
              <p><strong>Fast check-in.</strong> A quick face check followed by a 6-digit class code.</p>
            </li>
            <li className="trust-item">
              <div className="trust-icon" aria-hidden="true"><IconShield /></div>
              <p><strong>Private by design.</strong> Consent first. No photos or video stored.</p>
            </li>
            <li className="trust-item">
              <div className="trust-icon" aria-hidden="true"><IconCheck /></div>
              <p><strong>Clear records.</strong> Lecturers see who checked in. Students see only their own record.</p>
            </li>
          </ul>
        </div>
      </section>
    </>
  )
}

/* ---------- Auth ---------- */
function AuthPage({ mode, onBack, onSwitchMode, onAuthSuccess }) {
  const isLogin = mode === 'login'
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const title = isLogin ? 'Welcome back' : 'Create your account'
  const lead = isLogin
    ? 'Log in to manage your classes or mark your attendance.'
    : 'Start with a student account. Lecturer access is approved by your school admin.'

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setNotice('')

    if (!supabase) { setError(supabaseConfigError); return }

    const cleanEmail = email.trim()
    if (!cleanEmail) { setError('Please enter your email address.'); return }
    if (!password) { setError('Please enter your password.'); return }
    if (!isLogin && password.length < 6) { setError('Password must be at least 6 characters.'); return }
    if (!isLogin && !fullName.trim()) { setError('Please enter your full name.'); return }

    setBusy(true)
    try {
      if (isLogin) {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        })
        if (signInError) throw signInError
      } else {
        // SECURITY: we do NOT let users pick a role.
        // Every new account is a student by default. The database trigger also enforces this.
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: {
              full_name: fullName.trim(),
              role: 'student',
            },
          },
        })
        if (signUpError) throw signUpError

        // If email confirmation is ON, Supabase returns a user but no session.
        if (data?.user && !data?.session) {
          setNotice('Account created. Please check your email to confirm your account, then log in. (For local testing, you can turn off "Confirm email" in Supabase Auth settings.)')
          setPassword('')
          return
        }
        if (data?.session) {
          onAuthSuccess(data.session.user)
        }
      }
    } catch (err) {
      setError(friendlyAuthError(err.message))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="container auth-layout">
        <div className="auth-side" aria-hidden="true">
          <div className="auth-side-inner">
            <p className="eyebrow"><span className="eyebrow-dot" aria-hidden="true"></span>Secure attendance</p>
            <h2 className="auth-side-title">Built for trust.</h2>
            <p className="auth-side-text">Simple check-ins for students. Clear records for lecturers. Privacy from the start.</p>
            <LoginIllustration className="auth-illustration" />
          </div>
        </div>

        <div className="auth-main">
          <button type="button" className="back-link" onClick={onBack}>
            <IconArrowLeft />
            <span>Back to home</span>
          </button>

          <div className="auth-card">
            <div className="auth-icon" aria-hidden="true">
              {isLogin ? <IconKey /> : <IconUsers />}
            </div>

            <h1>{title}</h1>
            <p className="auth-lead">{lead}</p>

            {supabaseConfigError && <Message kind="error">{supabaseConfigError}</Message>}
            <Message kind="error">{error}</Message>
            <Message kind="success">{notice}</Message>

            <form className="form-stack" onSubmit={handleSubmit} noValidate>
              {!isLogin && (
                <div className="field">
                  <label htmlFor="full-name">Full name</label>
                  <input id="full-name" name="fullName" type="text" autoComplete="name" placeholder="e.g. Amina Yusuf" value={fullName} onChange={(e) => setFullName(e.target.value)} disabled={busy} required />
                </div>
              )}

              <div className="field">
                <label htmlFor="email">Email address</label>
                <input id="email" name="email" type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} disabled={busy} required />
              </div>

              <div className="field">
                <label htmlFor="password">Password</label>
                <input id="password" name="password" type="password" autoComplete={isLogin ? 'current-password' : 'new-password'} placeholder={isLogin ? 'Enter your password' : 'Create a password (6+ characters)'} value={password} onChange={(e) => setPassword(e.target.value)} disabled={busy} required minLength={6} />
                {!isLogin && <p className="field-hint">Use at least 6 characters. You’ll sign in as a student. A lecturer can be approved by an admin later.</p>}
              </div>

              <button type="submit" className="btn btn-primary btn-full" disabled={busy || !supabase}>
                {busy ? (isLogin ? 'Logging in…' : 'Creating account…') : (isLogin ? 'Log in' : 'Create account')}
              </button>
            </form>

            <p className="auth-divider">
              {isLogin ? (
                <>Don&apos;t have an account? <button type="button" className="text-link" onClick={() => onSwitchMode('register')} disabled={busy}>Create one</button></>
              ) : (
                <>Already have an account? <button type="button" className="text-link" onClick={() => onSwitchMode('login')} disabled={busy}>Log in</button></>
              )}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

/* ---------- Dashboard ---------- */
const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: IconHome },
  { id: 'courses', label: 'Courses', icon: IconBook },
  { id: 'attendance', label: 'Attendance', icon: IconChart },
]

function StatCard({ title, value, note, icon }) {
  const Icon = icon
  return (
    <article className="stat-card">
      <div className="stat-top">
        <p className="stat-title">{title}</p>
        <div className="stat-icon" aria-hidden="true"><Icon /></div>
      </div>
      <p className="stat-value">{value}</p>
      <p className="stat-note">{note}</p>
    </article>
  )
}

function Dashboard({
  user,
  profile,
  profileLoading,
  profileError,
  workspace,
  workspaceError,
  attendance,
  attendanceLoading,
  attendanceError,
  onRefreshWorkspace,
  onRefreshAttendance,
  onSignOut,
  signingOut,
  onReloadProfile,
}) {
  const name = getDisplayName(profile, user)
  const firstName = getFirstName(name)
  const role = profile?.role === 'lecturer' ? 'lecturer' : 'student'
  const isLecturer = role === 'lecturer'
  const overallAttendance = attendance?.overall
  const [activeNav, setActiveNav] = useState('dashboard')

  const navItems = isLecturer
    ? NAV_ITEMS
    : [
        { id: 'dashboard', label: 'Dashboard', icon: IconHome },
        { id: 'courses', label: 'My courses', icon: IconBook },
        { id: 'attendance', label: 'My attendance', icon: IconChart },
      ]

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Sidebar">
        <div className="sidebar-inner">
          <p className="sidebar-label">Workspace</p>
          <nav className="side-nav" aria-label="Main navigation">
            {navItems.map((item) => {
              const Icon = item.icon
              const active = activeNav === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`side-nav-item ${active ? 'is-active' : ''}`}
                  onClick={() => setActiveNav(item.id)}
                  aria-current={active ? 'page' : undefined}
                >
                  <Icon />
                  <span>{item.label}</span>
                </button>
              )
            })}
          </nav>

          <div className="sidebar-spacer" />

          <div className="sidebar-account">
            <p className="sidebar-account-name">{name}</p>
            <p className="sidebar-account-role">{isLecturer ? 'Lecturer' : 'Student'}</p>
          </div>
          <button type="button" className="side-nav-item side-nav-signout" onClick={onSignOut} disabled={signingOut}>
            <IconLogout />
            <span>{signingOut ? 'Signing out…' : 'Sign out'}</span>
          </button>
        </div>
      </aside>

      <div className="main-area">
        <div className="main-header">
          <div>
            <p className="main-kicker">{isLecturer ? 'Lecturer workspace' : 'Student workspace'}</p>
            <h2 className="main-title">{navItems.find((n) => n.id === activeNav)?.label || 'Dashboard'}</h2>
          </div>
          <div className="main-header-right">
            <span className="role-pill">{isLecturer ? 'Lecturer' : 'Student'}</span>
          </div>
        </div>

        {profileError && (
          <div className="page-message">
            <Message kind="error">{profileError}</Message>
            <button type="button" className="btn btn-secondary btn-small" onClick={onReloadProfile}>Try again</button>
          </div>
        )}

        {profileLoading ? (
          <div className="page-loading" aria-live="polite"><p>Loading your dashboard…</p></div>
        ) : (
          <>
            {activeNav === 'dashboard' && (
              <>
                <section className="welcome-banner" aria-label="Welcome">
                  <div className="welcome-copy">
                    <p className="welcome-eyebrow">{isLecturer ? 'Ready for your next class' : 'Ready for class'}</p>
                    <h1 className="welcome-title">Welcome back, {firstName}.</h1>
                    <p className="welcome-text">
                      {isLecturer
                        ? 'Create a course, start a session, and track attendance with confidence.'
                        : 'Join your course and check in with the class code and a quick face check when your lecturer starts a session.'}
                    </p>
                    <div className="welcome-actions">
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => setActiveNav('courses')}
                      >
                        <IconPlus />
                        <span>{isLecturer ? 'Create course' : 'Join course'}</span>
                      </button>
                      <p className="welcome-subaction">
                        {isLecturer
                          ? 'Create a course, then start a session and share the class code.'
                          : 'Mark attendance with the 6-digit class code and a quick face check.'}
                      </p>
                    </div>
                  </div>
                  <div className="welcome-art" aria-hidden="true">
                    <div className="welcome-orb welcome-orb-a"></div>
                    <div className="welcome-orb welcome-orb-b"></div>
                    <svg className="welcome-graphic" viewBox="0 0 220 180" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <rect x="24" y="26" width="172" height="118" rx="16" fill="rgba(255,255,255,0.16)" stroke="rgba(255,255,255,0.35)" />
                      <rect x="42" y="44" width="54" height="8" rx="4" fill="rgba(255,255,255,0.8)" />
                      <rect x="42" y="60" width="34" height="6" rx="3" fill="rgba(255,255,255,0.45)" />
                      <rect x="42" y="84" width="136" height="14" rx="7" fill="rgba(255,255,255,0.16)" />
                      <rect x="42" y="104" width="136" height="14" rx="7" fill="rgba(255,255,255,0.16)" />
                      <circle cx="156" cy="91" r="4" fill="#f2a33a" />
                      <circle cx="156" cy="111" r="4" fill="#8fe0c2" />
                      <rect x="132" y="50" width="46" height="20" rx="10" fill="rgba(255,255,255,0.22)" />
                      <path d="M145 60l3 3 6-7" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </div>
                </section>

                {workspaceError && (
                  <div className="banner banner-error" role="alert" aria-live="assertive">
                    <IconWarn />
                    <p>{workspaceError}</p>
                  </div>
                )}

                <section className="stats-grid" aria-label="Summary">
                  <StatCard
                    title={isLecturer ? 'Courses' : 'Joined courses'}
                    value={String(workspace.courses.length)}
                    note={workspace.courses.length === 0
                      ? (isLecturer ? 'No courses yet. Create your first course.' : 'No courses yet. Join one with your lecturer’s code.')
                      : (isLecturer ? 'Active courses you teach.' : 'Courses you are enrolled in.')}
                    icon={IconBook}
                  />
                  <StatCard
                    title={isLecturer ? 'Students' : 'Classes attended'}
                    value={
                      isLecturer
                        ? String(workspace.studentCount)
                        : (attendance ? String(overallAttendance.attended) : '—')
                    }
                    note={
                      isLecturer
                        ? (workspace.studentCount === 0 ? 'No students enrolled yet.' : 'Unique students across your courses.')
                        : (attendance
                            ? (overallAttendance.total === 0
                                ? 'No classes held since you joined yet.'
                                : `${overallAttendance.attended} of ${overallAttendance.total} ${overallAttendance.total === 1 ? 'class' : 'classes'} attended since you joined.`)
                            : (attendanceError ? 'Attendance data is unavailable right now.' : 'Loading attendance…'))
                    }
                    icon={IconUsers}
                  />
                  <StatCard
                    title={isLecturer ? 'Average attendance' : 'Attendance rate'}
                    value={formatPercent(overallAttendance?.percentage ?? null)}
                    note={
                      isLecturer
                        ? (attendance
                            ? (overallAttendance.possible_count === 0
                                ? 'No sessions with enrolled students yet.'
                                : `${overallAttendance.present_count} of ${overallAttendance.possible_count} possible check-ins across ${overallAttendance.sessions_count} ${overallAttendance.sessions_count === 1 ? 'session' : 'sessions'}.`)
                            : (attendanceError ? 'Attendance data is unavailable right now.' : 'Loading attendance…'))
                        : (attendance
                            ? (overallAttendance.total === 0
                                ? 'No classes held since you joined yet.'
                                : 'Based on classes held since you joined.')
                            : (attendanceError ? 'Attendance data is unavailable right now.' : 'Loading attendance…'))
                    }
                    icon={IconChart}
                  />
                </section>

                {isLecturer ? (
                  <section className="panel" aria-labelledby="overview-title">
                    <div className="panel-head">
                      <div>
                        <h2 id="overview-title" className="panel-title">Your courses</h2>
                        <p className="panel-sub">Share each course code with your students.</p>
                      </div>
                      {workspace.courses.length > 0 && (
                        <button type="button" className="btn btn-secondary btn-small" onClick={() => setActiveNav('courses')}>
                          View all
                        </button>
                      )}
                    </div>

                    {workspace.courses.length > 0 ? (
                      <ul className="course-list">
                        {workspace.courses.slice(0, 3).map((course) => (
                          <li key={course.id} className="course-item">
                            <div className="course-item-main">
                              <div className="course-icon" aria-hidden="true"><IconBook /></div>
                              <div className="course-info">
                                <h3 className="course-name">{course.name}</h3>
                                <p className="course-meta">
                                  {course.student_count} {course.student_count === 1 ? 'student' : 'students'} enrolled
                                </p>
                              </div>
                            </div>
                            <div className="course-item-side">
                              <span className="course-code" aria-label={`Join code ${course.code}`}>{course.code}</span>
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className="empty-state">
                        <EmptyCoursesIllustration className="empty-illustration" />
                        <h3 className="empty-title">No courses yet</h3>
                        <p className="empty-text">
                          Create a course to get a join code for your class, then start a session code during class.
                        </p>
                        <button type="button" className="btn btn-primary" onClick={() => setActiveNav('courses')}>
                          <IconPlus />
                          <span>Create course</span>
                        </button>
                      </div>
                    )}
                  </section>
                ) : (
                  <AttendanceCheckIn onMarked={() => onRefreshAttendance?.()} />
                )}
              </>
            )}

            {activeNav === 'courses' && (
              <CoursesView
                role={role}
                userId={user.id}
                courses={workspace.courses}
                enrollments={workspace.enrollments}
                onRefresh={onRefreshWorkspace}
              />
            )}

            {activeNav === 'attendance' && (
              isLecturer ? (
                <LecturerAttendance
                  attendance={attendance}
                  loading={attendanceLoading}
                  error={attendanceError}
                  onRefresh={onRefreshAttendance}
                  onGoToCourses={() => setActiveNav('courses')}
                />
              ) : (
                <>
                  <AttendanceCheckIn onMarked={() => onRefreshAttendance?.()} />
                  <StudentAttendance
                    attendance={attendance}
                    loading={attendanceLoading}
                    error={attendanceError}
                    onRefresh={onRefreshAttendance}
                    onGoToCourses={() => setActiveNav('courses')}
                  />
                </>
              )
            )}
          </>
        )}
      </div>

      <nav className="bottom-nav" aria-label="Main navigation">
        {navItems.map((item) => {
          const Icon = item.icon
          const active = activeNav === item.id
          return (
            <button
              key={item.id}
              type="button"
              className={`bottom-nav-item ${active ? 'is-active' : ''}`}
              onClick={() => setActiveNav(item.id)}
              aria-current={active ? 'page' : undefined}
            >
              <Icon />
              <span>{item.label}</span>
            </button>
          )
        })}
      </nav>
    </div>
  )
}

/* ---------- App (routing + session/profile) ---------- */
function App() {
  const [page, setPage] = useState('home') // home | login | register
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [profileLoading, setProfileLoading] = useState(false)
  const [profileError, setProfileError] = useState('')
  const [workspace, setWorkspace] = useState({ courses: [], enrollments: [], studentCount: 0 })
  const [workspaceError, setWorkspaceError] = useState('')
  const [attendance, setAttendance] = useState(null)
  const [attendanceLoading, setAttendanceLoading] = useState(false)
  const [attendanceError, setAttendanceError] = useState('')
  const [authLoading, setAuthLoading] = useState(Boolean(supabase))
  const [signingOut, setSigningOut] = useState(false)

  async function refreshAttendance(activeRole) {
    if (!supabase || !activeRole) return
    setAttendanceError('')
    setAttendanceLoading(true)
    try {
      const data = await loadAttendance(activeRole)
      setAttendance(data)
    } catch (err) {
      console.warn('Attendance load error:', err.message)
      setAttendanceError(friendlyAttendanceError(err))
    } finally {
      setAttendanceLoading(false)
    }
  }

  async function refreshWorkspace(activeProfile) {
    if (!activeProfile || !supabase) return
    setWorkspaceError('')
    setAttendanceError('')
    setAttendanceLoading(true)

    const [workspaceResult, attendanceResult] = await Promise.allSettled([
      loadWorkspace(),
      loadAttendance(activeProfile.role === 'lecturer' ? 'lecturer' : 'student'),
    ])

    if (workspaceResult.status === 'fulfilled') {
      setWorkspace(workspaceResult.value)
    } else {
      console.warn('Workspace load error:', workspaceResult.reason?.message)
      setWorkspaceError('Could not load your courses. Check your connection and try again. If this is a fresh project, make sure the migrations are applied.')
    }

    if (attendanceResult.status === 'fulfilled') {
      setAttendance(attendanceResult.value)
    } else {
      console.warn('Attendance load error:', attendanceResult.reason?.message)
      setAttendanceError(friendlyAttendanceError(attendanceResult.reason))
    }

    setAttendanceLoading(false)
  }

  async function loadProfile(sessionUser) {
    if (!supabase || !sessionUser) {
      setProfile(null)
      setWorkspace({ courses: [], enrollments: [], studentCount: 0 })
      setWorkspaceError('')
      setAttendance(null)
      setAttendanceError('')
      setAttendanceLoading(false)
      return
    }
    setProfileLoading(true)
    setProfileError('')

    const fallback = {
      id: sessionUser.id,
      full_name: sessionUser.user_metadata?.full_name || '',
      email: sessionUser.email || '',
      role: 'student',
    }
    let resolved = fallback
    let issue = ''

    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, email, role')
        .eq('id', sessionUser.id)
        .maybeSingle()

      if (error) throw error

      if (!data) {
        // If no profile row exists, create a safe student profile.
        const { data: inserted, error: insertError } = await supabase
          .from('profiles')
          .insert(fallback)
          .select('id, full_name, email, role')
          .single()
        if (insertError) throw insertError
        resolved = inserted
      } else {
        resolved = data
      }
    } catch (err) {
      console.warn('Profile error:', err.message)
      // Safe fallback: never trust client-side role escalation; default to student.
      resolved = fallback
      issue = 'Could not load your account role from the database. Showing student access for now.'
    }

    setProfile(resolved)
    setProfileError(issue)
    await refreshWorkspace(resolved)
    setProfileLoading(false)
  }

  useEffect(() => {
    if (!supabase) return undefined
    let mounted = true

    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return
      const sessionUser = data?.session?.user ?? null
      setUser(sessionUser)
      setAuthLoading(false)
      if (sessionUser) {
        await loadProfile(sessionUser)
      }
    })

    const { data: sub } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (!mounted) return
      const sessionUser = session?.user ?? null
      setUser(sessionUser)
      setAuthLoading(false)
      if (sessionUser) {
        setPage('home')
        await loadProfile(sessionUser)
      } else {
        setProfile(null)
        setProfileError('')
        setWorkspace({ courses: [], enrollments: [], studentCount: 0 })
        setWorkspaceError('')
        setAttendance(null)
        setAttendanceError('')
        setAttendanceLoading(false)
        setPage('home')
      }
    })

    return () => {
      mounted = false
      sub?.subscription?.unsubscribe()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const goHome = () => setPage('home')
  const goTo = (nextPage) => setPage(nextPage)

  async function handleSignOut() {
    if (!supabase) return
    setSigningOut(true)
    const { error } = await supabase.auth.signOut()
    if (error) console.error('Sign out error:', error.message)
    setSigningOut(false)
  }

  const showDashboard = Boolean(user)

  return (
    <>
      <a className="skip-link" href="#main-content">Skip to main content</a>

      <header className={`site-header ${showDashboard ? 'site-header-app' : ''}`}>
        <div className="container header-inner">
          <a
            className="brand"
            href="#home"
            onClick={(event) => {
              event.preventDefault()
              goHome()
            }}
            aria-label="Smart Attendance AI home"
          >
            <BrandMark />
            <div>
              <p className="brand-name">Smart Attendance AI</p>
              <p className="brand-sub">Trusted class attendance</p>
            </div>
          </a>

          <div className="header-actions">
            {!authLoading && !user && page === 'home' && (
              <button type="button" className="header-login" onClick={() => goTo('login')}>Log in</button>
            )}
            {!authLoading && !user && page !== 'home' && (
              <button type="button" className="header-login" onClick={goHome}>Home</button>
            )}
            {!authLoading && user && (
              <div className="header-user">
                <span className="header-user-name" aria-hidden="true">{getFirstName(getDisplayName(profile, user))}</span>
                <button type="button" className="header-login header-signout-mobile" onClick={handleSignOut} disabled={signingOut}>
                  {signingOut ? 'Signing out…' : 'Sign out'}
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className={showDashboard ? 'main-app' : ''}>
        {authLoading ? (
          <div className="container page-loading" aria-live="polite"><p>Loading…</p></div>
        ) : showDashboard ? (
          <Dashboard
            user={user}
            profile={profile}
            profileLoading={profileLoading}
            profileError={profileError}
            workspace={workspace}
            workspaceError={workspaceError}
            attendance={attendance}
            attendanceLoading={attendanceLoading}
            attendanceError={attendanceError}
            onRefreshWorkspace={() => refreshWorkspace(profile)}
            onRefreshAttendance={() => refreshAttendance(profile?.role === 'lecturer' ? 'lecturer' : 'student')}
            onSignOut={handleSignOut}
            signingOut={signingOut}
            onReloadProfile={() => loadProfile(user)}
          />
        ) : page === 'home' ? (
          <LandingPage onNavigate={goTo} />
        ) : (
          <AuthPage mode={page} onBack={goHome} onSwitchMode={goTo} onAuthSuccess={(u) => { setUser(u); }} />
        )}
      </main>

      <footer className={`site-footer ${showDashboard ? 'site-footer-app' : ''}`}>
        <div className="container footer-inner">
          <p className="footer-brand">Smart Attendance AI</p>
          <p className="footer-note">Built for secure, consent-based attendance.</p>
        </div>
      </footer>
    </>
  )
}

export default App
