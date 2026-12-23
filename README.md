# Smart Attendance AI

Smart Attendance AI is a class attendance web app for lecturers and students. A lecturer starts a class session and shares a short-lived 6-digit code. A student completes a quick face-liveness check in their browser, enters the code, and gets marked present once. Lecturers see who attended; students see only their own attendance.

Built with **React + Vite**, **Supabase** (Auth + Postgres), and **MediaPipe Tasks Vision** running locally in the browser.

## Live app

- **Production URL:** `https://your-project.vercel.app` — replace this with your Vercel URL after the first deploy (see [Deploy to Vercel](#deploy-to-vercel)).
- The app must be served over **HTTPS** (or `http://localhost` for local development) for camera access to work.

## What it does

### Students
- Create an account (every new account is a **student** by default) or log in.
- Join a course with the lecturer's course code.
- See their own attendance percentage and session history.
- Mark attendance during an active session:
  1. Tick camera consent, then complete the face check: look straight, blink once, and turn their head left or right as instructed.
  2. Enter the lecturer's 6-digit code. The face-check pass is valid for **2 minutes**; after that the code step locks again.
  3. Each student can be marked only once per session, and only if enrolled in that course.

### Lecturers
- Must be approved by an admin in Supabase (see [Approve a lecturer](#approve-a-lecturer)).
- Create courses (each gets a 6-character join code).
- Start a class session, which generates a server-side 6-digit code valid for **90 seconds** by default (clamped to 30–300 seconds). Starting a new session for a course immediately expires the previous active code.
- See present students, sessions, per-course/per-student attendance, and overall attendance percentages. Empty states show honest `0` / `—` values instead of sample data.

## How it works

- **React + Vite** serves a single-page static app.
- **Supabase Auth** handles email/password sign-up, login, and sessions.
- **Postgres RPCs + Row Level Security (RLS)** enforce roles, course access, OTP checking, attendance rules, and attendance summaries. The browser never decides who is a lecturer or writes attendance rows directly.
- **MediaPipe FaceLandmarker** (WASM) runs entirely in the student's browser. The first face check lazily loads ~18 MB of self-hosted files from `public/mediapipe` and `public/models`; initial app load does not fetch them.
- **Only a true/false liveness claim** is sent to Postgres with the code. No photos, video frames, landmarks, or face data are uploaded or stored.

## Project structure

```text
.
├── index.html
├── package.json
├── vercel.json                  # Vercel build + security/caching headers
├── .env.example                 # Environment variable template
├── public/
│   ├── mediapipe/wasm/          # Self-hosted MediaPipe WASM loader + binary
│   └── models/                  # Self-hosted face_landmarker.task model
├── src/
│   ├── App.jsx                  # Landing, auth, dashboard shell
│   ├── index.css                # All app styles
│   ├── components/
│   │   ├── AttendanceCheckIn.jsx
│   │   ├── AttendanceViews.jsx
│   │   ├── CoursesView.jsx
│   │   ├── LivenessCheck.jsx
│   │   └── illustrations.jsx
│   └── lib/
│       ├── attendance.js        # Attendance RPCs + formatting
│       ├── courses.js           # Courses, enrollment, join codes
│       ├── liveness.js          # Camera + MediaPipe loader/cleanup
│       ├── livenessEngine.js    # Pure blink/head-turn state machine
│       └── supabase.js          # Browser Supabase client
└── supabase/
    ├── config.jsonc
    └── migrations/              # Migrations 1–5 (see below)
```

## Run locally

### 1. Prerequisites
- Node.js **22.12+** and npm (see `.nvmrc`)
- A Supabase project

### 2. Install dependencies

```bash
npm install
```

### 3. Connect Supabase

Copy the example environment file and fill in your project's values:

```bash
cp .env.example .env.local
```

In Supabase Dashboard → **Project Settings → API**, copy:
- **Project URL** → `VITE_SUPABASE_URL`
- **Publishable key** (or legacy **anon** key) → `VITE_SUPABASE_ANON_KEY`

Never put the `service_role` / secret key in `.env.local`, frontend code, Git, or hosting environment variables. `VITE_*` values are embedded in the browser bundle; that is safe only for the publishable/anon key because RLS protects the data.

### 4. Apply the database migrations

Run these files **in order** in Supabase Dashboard → **SQL Editor** (clear the editor, paste one file's SQL, click **Run**; expected: `Success. No rows returned`):

1. `supabase/migrations/20261223122730_create_profiles_role_security.sql`
2. `supabase/migrations/20261223133246_create_courses_and_enrollments.sql`
3. `supabase/migrations/20261223135816_create_sessions_and_otp_attendance.sql`
4. `supabase/migrations/20261223142742_attendance_views_and_percentages.sql`
5. `supabase/migrations/20261223160000_require_liveness_for_attendance.sql`

Notes:
- Paste the SQL **contents**, not the file path. Comments can be left out when pasting.
- If you already applied Migrations 1–4 for this project, only Migration 5 needs to be (re)applied if it is missing. Migration 5 removes the old one-argument `mark_attendance_with_otp(text)` function and requires the liveness flag.
- Statements run in the SQL Editor are not recorded in Supabase CLI migration history. `npm run db:push` is available for a CLI-linked project, but do not mix it with manually applied migrations unless you know the history matches.

### 5. Start the development server

```bash
npm run dev
```

Open the printed `http://localhost:5173` URL. Camera checks work on `localhost` or HTTPS; plain `http://` LAN addresses will not get camera access.

### 6. Approve a lecturer

Every sign-up is a student. To make an account a lecturer, run this in the Supabase SQL Editor (the database trigger blocks role changes from the app):

```sql
update public.profiles
set role = 'lecturer'
where email = 'lecturer@example.com';
```

## Deploy to Vercel

Vercel is the recommended host: it serves the Vite build over HTTPS, supports environment variables, and applies the security/cache headers in `vercel.json`.

### Option A — GitHub + Vercel dashboard (recommended)

1. **Create an empty GitHub repository** for this project and push the code. This folder is already a Git repository with an initial commit, and `.env.local`, `.env.local.save`, `dist/`, and `.vercel` are ignored by `.gitignore` (verify with `git status`):

   ```bash
   git remote add origin https://github.com/<your-username>/smart-attendance-ai.git
   git push -u origin main
   ```

   If you are setting up from a fresh copy that is not a Git repository yet:

   ```bash
   git init -b main
   git add .
   git commit -m "Build Smart Attendance AI"
   git remote add origin https://github.com/<your-username>/smart-attendance-ai.git
   git push -u origin main
   ```

2. In [Vercel](https://vercel.com/new), import that GitHub repository.
   - Framework preset: **Vite** (auto-detected; config is also in `vercel.json`)
   - Root directory: `./`
   - Build command: `npm run build`
   - Output directory: `dist`
3. Before the first deploy, open **Project → Settings → Environment Variables** and add these for **Production**, **Preview**, and **Development**:
   - `VITE_SUPABASE_URL` = your Supabase Project URL
   - `VITE_SUPABASE_ANON_KEY` = your Supabase publishable/anon key

   Environment variables are read at build time. If you add them after a deploy, trigger a **Redeploy**.
4. Click **Deploy**. Copy the resulting HTTPS URL (for example `https://smart-attendance-ai.vercel.app`).
5. Update **Supabase Dashboard → Authentication → URL Configuration**:
   - **Site URL:** your deployed HTTPS URL.
   - **Redirect URLs:** add `https://<your-vercel-domain>/**` (and `http://localhost:5173/**` for local development).

   This matters for email-confirmation links if **Confirm email** is enabled in Supabase Auth. If you want to test quickly, you can disable email confirmation in Supabase Auth settings during development and enable it for production.
6. Paste your live URL into the [Live app](#live-app) section of this README.

### Option B — Vercel CLI without GitHub

```bash
npx vercel login
npx vercel
npx vercel --prod
```

When linking the project, accept the Vite defaults (`npm run build`, output `dist`). Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in the Vercel dashboard (or with `npx vercel env add`) for Production before running `npx vercel --prod`. Then complete step 5 above (Supabase Auth URL Configuration).

### Why no redirects/rewrites?

The app uses state-based navigation rather than URL routes, so refreshing any tab always loads `index.html` from the root. No SPA fallback rewrite is required. `vercel.json` adds:
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(self), microphone=(), geolocation=()`
- Long-lived caching for hashed `/assets/*` and one-week caching for `/mediapipe/*` and `/models/*`

## Post-deploy smoke test

Run this on the deployed HTTPS URL (not just localhost):

- [ ] Landing page loads, is readable on a phone-width screen, and has no horizontal scroll.
- [ ] Student can register or log in; new account appears as a student.
- [ ] Lecturer (role set in SQL) can create a course; student can join with the course code.
- [ ] Lecturer starts a session and sees a 6-digit code counting down.
- [ ] Student opens **Attendance**, ticks camera consent, clicks **Start face check**, and allows the camera only when asked.
- [ ] First face check loads MediaPipe assets from the deployed site, then passes blink + head-turn prompts.
- [ ] Code field stays locked until the face check passes; entering the code marks attendance once.
- [ ] Attendance history shows **Class code + face check**; student sees only their own records.
- [ ] Lecturer sees the student listed as present for that session.
- [ ] Cancelling a face check or leaving the page turns off the camera indicator.
- [ ] Denying camera permission shows a clear message and does not crash.
- [ ] Wrong/expired code shows a clear error; a second attempt by the same student reports already marked.
- [ ] Sign out returns to the landing page.

Quick asset check (optional): these should return `200` on the deployed site:

```text
/mediapipe/wasm/vision_wasm_internal.js
/mediapipe/wasm/vision_wasm_internal.wasm
/models/face_landmarker.task
```

## Security and privacy

- **Roles are server-side:** a sign-up always creates a `student` profile; only the SQL Editor/service side can change roles. RLS and RPC checks enforce permissions.
- **Students see only their own data:** courses are joinable only via `join_course_with_code`; students cannot list the courses table or other students' attendance. Lecturers see only their own courses and enrollments.
- **OTP handling:** codes are generated in Postgres, stored only as a salted SHA-256 hash, expire after 90 seconds by default, and are invalidated when a newer session starts for that course. Failed attempts are rate-limited to 5 per user per 60 seconds. `otp_hash`/`otp_salt` are not readable by authenticated clients.
- **Attendance writes:** only the security-definer RPCs write attendance rows; one row per student per session is enforced by a unique constraint.
- **Liveness feature:** the app requires `p_liveness_passed = true` and labels new rows `verification_method = 'otp_liveness'`.
- **Camera privacy:** the camera starts only after explicit consent, uses video only (no microphone), is processed locally by MediaPipe, and is stopped on pass, cancel, error, and unmount. No frames or biometric templates are stored, transmitted, or logged. The app has no analytics or advertising scripts.
- **Data minimisation:** stored data is limited to account name/email, courses/enrollments, attendance records (student, course, session, timestamp, verification method), and OTP hashes/failure timestamps. Attendance records remain until deleted by the project owner; there is no automatic retention policy yet.
- **Secrets:** keep `.env.local` and `service_role`/secret keys out of Git and out of `VITE_*` variables.

## Honest limitations

- **Browser liveness is a claim, not identity proof.** It deters casual sharing and requires a live blink/head turn in the web app, but a modified client could call the RPC with `true`, or a pre-recorded video could fool a browser-only check. The database enforces that the claim is present and labels records accurately; real anti-spoofing/identity verification would need server-side proctoring or hardware attestation, with different privacy and infrastructure requirements.
- **No fallback/override flow yet.** Students without a working camera, or whose face check fails, cannot mark attendance in the app. The schema allows a `lecturer_override` value, but no UI or RPC for it exists yet.
- **First face check is a large download.** MediaPipe WASM + model totals about 18 MB and loads lazily on first use; it is cached afterward. Slow networks or low-end devices may take several seconds per prompt.
- **Device/browser support:** needs a modern browser with JavaScript, WebAssembly, WebGL/CPU fallback, and camera access. HTTPS (or localhost) is required; in-app browsers and some older phones may block the camera or struggle with the model.
- **Face check expiry is client-side.** The 2-minute pass window is enforced by the app, not by the database. A modified client could reuse a `true` claim within the RPC's 90-second code window.
- **OTP sharing window:** a code can still be shared with an enrolled student who is physically present elsewhere during its 90-second lifetime; the liveness check raises the effort required but does not eliminate collusion.
- **Auth scope:** email/password only; there is no self-service password reset, email change, MFA, or institutional SSO flow in this app. Use Supabase Auth settings/admin tools for account recovery.
- **Accessibility:** semantic HTML, labels, focus styles, and reduced-motion CSS are included, but the app has not been independently audited with screen readers/axe on real devices. Test with assistive technology before high-stakes use.
- **Not legal advice:** the design follows data-minimisation and consent ideas relevant to Nigeria's NDPA, but your school should confirm its lawful basis, privacy notice, retention, and processor agreements before production use.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Vite dev server (`http://localhost:5173`) |
| `npm run lint` | Run Oxlint |
| `npm run build` | Production build to `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run db:push` | Optional Supabase CLI migration push for a CLI-linked project |

## Troubleshooting

- **“Supabase is not connected yet”** — `.env.local` is missing `VITE_SUPABASE_URL` or `VITE_SUPABASE_ANON_KEY`; restart the dev server after editing it. On Vercel, add both env vars and redeploy.
- **Attendance error mentions Migration 4 / Migration 5** — apply the missing migration(s) from `supabase/migrations/` in order.
- **“Camera access was blocked” / no camera prompt** — use HTTPS or `localhost`, allow camera permission for the site, close other apps using the camera, and avoid in-app browsers. A plain `http://192.168.x.x` address will not work.
- **Face checker fails to load** — confirm the three files under `/mediapipe` and `/models` exist in the deployed output and return `200`; check the browser console/network tab.
- **Lecturer sees student dashboard** — the account's `profiles.role` is still `student`; run the SQL update in [Approve a lecturer](#approve-a-lecturer) and sign out/in.
- **Confirmation email links go to localhost** — update Supabase **Authentication → URL Configuration → Site URL** to the deployed HTTPS URL and add the redirect URL.
