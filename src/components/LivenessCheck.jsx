import { useEffect, useId, useRef, useState } from 'react'
import {
  LIVENESS_PASS_VALID_MS,
  PROMPT_KEY,
  createLivenessChallenge,
  getBlinkScore,
} from '../lib/livenessEngine'
import {
  CAMERA_CONSTRAINTS,
  createFaceLandmarker,
  friendlyCameraError,
  friendlyModelError,
  stopCameraStream,
} from '../lib/liveness'

const PROMPTS = {
  [PROMPT_KEY.CENTER]: {
    step: 'Face check · Get ready',
    title: 'Look straight at the camera',
    detail: 'Keep your whole face inside the oval.',
  },
  [PROMPT_KEY.BLINK]: {
    step: 'Face check · Blink',
    title: 'Blink once slowly',
    detail: 'Close both eyes, then open them.',
  },
  [PROMPT_KEY.TURN_LEFT]: {
    step: 'Face check · Head turn',
    title: 'Turn your head to your left',
    detail: 'Follow the arrow and hold for a moment.',
  },
  [PROMPT_KEY.TURN_RIGHT]: {
    step: 'Face check · Head turn',
    title: 'Turn your head to your right',
    detail: 'Follow the arrow and hold for a moment.',
  },
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="m5 12.5 4.2 4.2L19 7" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
function WarnIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 8v5M12 16h.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M10.3 4.8 2.9 17.7A2 2 0 0 0 4.6 20.7h14.8a2 2 0 0 0 1.7-3L13.7 4.8a2 2 0 0 0-3.4 0Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  )
}
function CameraIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h6A2.5 2.5 0 0 1 15 8.5v7a2.5 2.5 0 0 1-2.5 2.5h-6A2.5 2.5 0 0 1 4 15.5v-7Z" stroke="currentColor" strokeWidth="1.8" />
      <path d="m15 10.5 4-2.2v7.4l-4-2.2" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  )
}
function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="5" y="10.5" width="14" height="9.5" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="12" cy="15.2" r="1.2" fill="currentColor" />
    </svg>
  )
}
function ArrowIcon({ direction }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" style={direction === 'right' ? { transform: 'rotate(180deg)' } : undefined}>
      <path d="M19 12H5m0 0 5.5-5.5M5 12l5.5 5.5" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/**
 * Step 1 of marking attendance: one-time blink + head-turn liveness check.
 *
 * Privacy: the camera is requested only after the student ticks consent and
 * presses Start. Frames are processed in this tab by MediaPipe and never
 * recorded, stored or uploaded. Tracks are stopped on success, cancel, error
 * and unmount. Only the pass/fail result is shared with the parent form.
 */
export default function LivenessCheck({ verified, onVerified, onStart }) {
  const [consent, setConsent] = useState(false)
  const [active, setActive] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [stage, setStage] = useState('idle')
  const [promptKey, setPromptKey] = useState(PROMPT_KEY.CENTER)
  const [hint, setHint] = useState('')
  const [error, setError] = useState('')
  const [faceDetected, setFaceDetected] = useState(false)

  const videoRef = useRef(null)
  const onVerifiedRef = useRef(onVerified)
  const onStartRef = useRef(onStart)

  const titleId = useId()
  const consentId = useId()

  useEffect(() => {
    onVerifiedRef.current = onVerified
    onStartRef.current = onStart
  })

  const isPassed = Boolean(verified)

  function handleStart() {
    if (!consent || active) return
    onStartRef.current?.()
    setError('')
    setHint('')
    setFaceDetected(false)
    setPromptKey(PROMPT_KEY.CENTER)
    setStage('loading')
    setActive(true)
    setAttempt((value) => value + 1)
  }

  function handleCancel() {
    setActive(false)
    setStage('idle')
    setError('')
    setHint('')
    setFaceDetected(false)
    setPromptKey(PROMPT_KEY.CENTER)
    setConsent(false)
  }

  function handleRetry() {
    if (!consent) return
    onStartRef.current?.()
    setError('')
    setHint('')
    setFaceDetected(false)
    setPromptKey(PROMPT_KEY.CENTER)
    setStage('loading')
    setActive(true)
    setAttempt((value) => value + 1)
  }

  useEffect(() => {
    if (!active) return undefined
    const video = videoRef.current
    let cancelled = false
    let stream = null
    let landmarker = null
    let rafId = 0
    let started = false
    let lastVideoTime = -1
    let lastDetectAt = 0
    const engine = createLivenessChallenge()

    const fail = (message) => {
      if (cancelled) return
      setError(message)
      setHint('')
      setFaceDetected(false)
      setStage('error')
      setActive(false)
    }

    if (!video || !globalThis.navigator?.mediaDevices?.getUserMedia) {
      fail('This browser cannot use the camera here. Face checks need a modern browser on HTTPS or localhost.')
      return undefined
    }

    let modelReady = false
    let cameraReady = false

    function beginLoop() {
      if (cancelled || started || !video || !landmarker) return
      started = true
      engine.start(performance.now())
      setStage('running')

      let lastPrompt = null
      let lastHint = null
      let lastFace = null

      const applySnapshot = (snapshot) => {
        if (snapshot.passed) {
          setFaceDetected(true)
          setHint('')
          setStage('idle')
          setActive(false)
          setConsent(false)
          onVerifiedRef.current?.()
          return true
        }
        if (snapshot.timedOut) {
          fail(snapshot.timeoutMessage || 'Face check timed out. Please try again.')
          return true
        }
        if (snapshot.promptKey !== lastPrompt) {
          lastPrompt = snapshot.promptKey
          setPromptKey(snapshot.promptKey)
        }
        if (snapshot.hint !== lastHint) {
          lastHint = snapshot.hint
          setHint(snapshot.hint)
        }
        if (snapshot.faceDetected !== lastFace) {
          lastFace = snapshot.faceDetected
          setFaceDetected(snapshot.faceDetected)
        }
        return false
      }

      const tick = (now) => {
        if (cancelled) return
        rafId = requestAnimationFrame(tick)
        if (video.readyState < 2 || video.videoWidth === 0) return
        if (now - lastDetectAt < 60) return
        if (video.currentTime === lastVideoTime) return
        lastDetectAt = now
        lastVideoTime = video.currentTime

        let result
        try {
          result = landmarker.detectForVideo(video, now)
        } catch (trackingError) {
          console.warn('Face tracking error:', trackingError)
          fail('Face tracking stopped unexpectedly. Please try again.')
          if (rafId) { cancelAnimationFrame(rafId); rafId = 0 }
          return
        }

        const faceLandmarks = Array.isArray(result?.faceLandmarks) ? result.faceLandmarks : []
        const faces = faceLandmarks.length
        const singleFace = faces === 1 ? faceLandmarks[0] : null
        const blendshape = faces === 1 ? result?.faceBlendshapes?.[0] : null
        const snapshot = engine.update(now, {
          faces,
          landmarks: singleFace,
          blinkScore: faces === 1 ? getBlinkScore(blendshape) : null,
        })

        if (applySnapshot(snapshot) && rafId) {
          cancelAnimationFrame(rafId)
          rafId = 0
        }
      }

      rafId = requestAnimationFrame(tick)
    }

    function maybeBegin() {
      if (cancelled || started || !modelReady || !cameraReady) return
      beginLoop()
    }

    createFaceLandmarker()
      .then((instance) => {
        if (cancelled) {
          try { instance.close() } catch { /* ignore */ }
          return
        }
        landmarker = instance
        modelReady = true
        maybeBegin()
      })
      .catch((modelError) => {
        console.warn('Face checker load error:', modelError)
        fail(friendlyModelError(modelError))
      })

    globalThis.navigator.mediaDevices
      .getUserMedia(CAMERA_CONSTRAINTS)
      .then(async (mediaStream) => {
        if (cancelled) {
          stopCameraStream(mediaStream)
          return
        }
        stream = mediaStream
        try {
          video.muted = true
          video.srcObject = mediaStream
          await video.play()
        } catch (previewError) {
          console.warn('Camera preview error:', previewError)
          fail('Could not start the camera preview. Please try again.')
          return
        }
        if (cancelled) return
        cameraReady = true
        maybeBegin()
      })
      .catch((cameraError) => {
        console.warn('Camera access error:', cameraError)
        fail(friendlyCameraError(cameraError))
      })

    return () => {
      cancelled = true
      if (rafId) cancelAnimationFrame(rafId)
      stopCameraStream(stream)
      stream = null
      if (landmarker) {
        try { landmarker.close() } catch { /* ignore */ }
        landmarker = null
      }
      if (video) {
        try { video.pause() } catch { /* ignore */ }
        video.srcObject = null
      }
    }
  }, [active, attempt])

  const prompt = PROMPTS[promptKey] || PROMPTS[PROMPT_KEY.CENTER]
  const arrowDirection =
    promptKey === PROMPT_KEY.TURN_LEFT ? 'left' : promptKey === PROMPT_KEY.TURN_RIGHT ? 'right' : null

  return (
    <section className={`verify-card ${isPassed ? 'verify-card-passed' : ''}`} aria-labelledby={titleId}>
      <div className="verify-card-head">
        <span className={`verify-step ${isPassed ? 'is-done' : ''}`} aria-hidden="true">
          {isPassed ? <CheckIcon /> : '1'}
        </span>
        <div>
          <h3 id={titleId} className="verify-title">Face check</h3>
          <p className="verify-sub">
            {isPassed
              ? 'Verified on this device. Your camera is off.'
              : 'Confirm you are here with a quick blink and head turn.'}
          </p>
        </div>
      </div>

      {isPassed && (
        <div className="verify-passed" role="status">
          <div className="verify-passed-icon" aria-hidden="true"><CheckIcon /></div>
          <div>
            <p className="verify-passed-title">Face check passed</p>
            <p className="verify-passed-text">
              Enter the 6-digit class code below within {Math.round(LIVENESS_PASS_VALID_MS / 60000)} minutes to mark attendance.
            </p>
          </div>
        </div>
      )}

      {!isPassed && active && (
        <div className="liveness-live">
          <div className="liveness-preview">
            <video
              ref={videoRef}
              className="liveness-video"
              muted
              playsInline
              autoPlay
              aria-label="Live camera preview for the face check"
            />
            <div className={`liveness-oval ${faceDetected ? 'is-detected' : ''}`} aria-hidden="true" />
            {stage === 'loading' && (
              <div className="liveness-overlay" role="status">
                <span className="spinner" aria-hidden="true" />
                <p className="liveness-overlay-title">Loading face check…</p>
                <p className="liveness-overlay-text">
                  First use downloads about 18 MB. Your video stays on this device.
                </p>
              </div>
            )}
            {stage === 'running' && (
              <span className={`liveness-face-pill ${faceDetected ? 'is-detected' : ''}`} aria-hidden="true">
                <span className="liveness-dot" />
                {faceDetected ? 'Face found' : 'Finding face…'}
              </span>
            )}
          </div>

          {stage === 'running' && (
            <div className="liveness-prompt" aria-live="polite" aria-atomic="true">
              <p className="liveness-step-label">{prompt.step}</p>
              <p className="liveness-prompt-title">
                <span>{prompt.title}</span>
                {arrowDirection && (
                  <span className="liveness-arrow" aria-hidden="true">
                    <ArrowIcon direction={arrowDirection} />
                  </span>
                )}
              </p>
              <p className="liveness-prompt-detail">{hint || prompt.detail}</p>
            </div>
          )}

          <div className="liveness-live-foot">
            <p className="privacy-inline">
              <LockIcon />
              <span>Video is processed here and never recorded, saved or uploaded.</span>
            </p>
            <button type="button" className="btn btn-secondary btn-small" onClick={handleCancel}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {!isPassed && !active && stage !== 'error' && (
        <div className="verify-consent">
          <div className="privacy-box">
            <LockIcon />
            <p>
              This one-time check looks for a blink and a head turn using your camera.
              Video frames never leave this device. Nothing is recorded, saved or uploaded.
            </p>
          </div>
          <label className="consent-check" htmlFor={consentId}>
            <input
              id={consentId}
              type="checkbox"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
            />
            <span>I agree to use my camera for this face check.</span>
          </label>
          <button
            type="button"
            className="btn btn-primary verify-start"
            disabled={!consent}
            onClick={handleStart}
          >
            <CameraIcon />
            <span>Start face check</span>
          </button>
          <p className="verify-note">No microphone is used. You can cancel at any time.</p>
        </div>
      )}

      {stage === 'error' && !active && (
        <div className="verify-error">
          <div className="banner banner-error" role="alert">
            <WarnIcon />
            <p>{error}</p>
          </div>
          <div className="verify-error-actions">
            <button type="button" className="btn btn-primary" onClick={handleRetry}>
              <CameraIcon />
              <span>Try face check again</span>
            </button>
            <button type="button" className="btn btn-secondary" onClick={handleCancel}>
              Back
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
