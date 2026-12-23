/**
 * Smart Attendance AI - Step 6 (pure liveness challenge logic)
 *
 * This file has no DOM or MediaPipe imports so the decision logic can be
 * tested in Node. The camera frame never leaves the browser: the component
 * feeds MediaPipe landmark/blendshape scores into this state machine and
 * only a pass/fail result is used.
 *
 * Challenge sequence:
 *   1. face centered (gives us a neutral head position)
 *   2. blink once (eye-blink blendshape score closes, then opens)
 *   3. turn head left or right (random direction, held briefly)
 *
 * Landmark coordinate note:
 *   MediaPipe returns normalized image coordinates from the raw camera frame.
 *   The preview is mirrored for a natural selfie view, so turning the head to
 *   the user's LEFT moves the nose toward larger raw x values. The engine
 *   compares the nose position relative to the face edges (0..1 across the
 *   face) against the neutral baseline.
 */

export const LIVENESS_PHASE = Object.freeze({
  CENTER: 'center',
  BLINK: 'blink',
  TURN: 'turn',
  DONE: 'done',
})

export const PROMPT_KEY = Object.freeze({
  CENTER: 'center',
  BLINK: 'blink',
  TURN_LEFT: 'turn-left',
  TURN_RIGHT: 'turn-right',
  PASSED: 'passed',
})

export const CENTER_HOLD_FRAMES = 8
export const TURN_HOLD_FRAMES = 3
export const BLINK_OPEN_THRESHOLD = 0.3
export const BLINK_CLOSED_THRESHOLD = 0.55
export const TURN_DEVIATION_THRESHOLD = 0.08
/** How long a passed check can be used for the attendance mark. */
export const LIVENESS_PASS_VALID_MS = 2 * 60 * 1000

export const PHASE_TIMEOUT_MS = Object.freeze({
  [LIVENESS_PHASE.CENTER]: 25000,
  [LIVENESS_PHASE.BLINK]: 15000,
  [LIVENESS_PHASE.TURN]: 15000,
})

export const TIMEOUT_MESSAGES = Object.freeze({
  [LIVENESS_PHASE.CENTER]:
    'We could not find your face clearly. Make sure your face is inside the oval and well lit, then try again.',
  [LIVENESS_PHASE.BLINK]:
    'We did not detect a blink in time. Face the camera in good light and try again.',
  [LIVENESS_PHASE.TURN]:
    'We did not detect the head turn in time. Follow the arrow and try again.',
})

/**
 * MediaPipe eye-blink blendshape score: 0 = eyes open, 1 = eyes closed.
 * Returns null when blendshapes are missing or malformed.
 */
function toScore(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

export function getBlinkScore(blendshape) {
  const categories = blendshape?.categories
  if (!Array.isArray(categories)) return null
  let left = null
  let right = null
  for (const category of categories) {
    if (!category || typeof category !== 'object') continue
    if (category.categoryName === 'eyeBlinkLeft') left = toScore(category.score)
    else if (category.categoryName === 'eyeBlinkRight') right = toScore(category.score)
  }
  if (left === null || right === null) return null
  return (left + right) / 2
}

/**
 * Horizontal nose position as a fraction of face width (roughly 0..1).
 * Returns null for incomplete or unusable landmarks.
 */
export function getHeadRatio(landmarks) {
  if (!Array.isArray(landmarks)) return null
  const nose = landmarks[1]
  const sideA = landmarks[234]
  const sideB = landmarks[454]
  if (!nose || !sideA || !sideB) return null
  const x1 = Number(sideA.x)
  const x2 = Number(sideB.x)
  const noseX = Number(nose.x)
  if (![x1, x2, noseX].every(Number.isFinite)) return null
  const width = Math.abs(x2 - x1)
  if (width < 0.04) return null
  const minX = Math.min(x1, x2)
  const ratio = (noseX - minX) / width
  if (!Number.isFinite(ratio)) return null
  return Math.min(1.5, Math.max(-0.5, ratio))
}

/**
 * Creates a deterministic-capable challenge state machine.
 * Pass a custom `random` function for tests.
 */
export function createLivenessChallenge({ random = Math.random } = {}) {
  return new LivenessChallenge(random)
}

export class LivenessChallenge {
  constructor(random = Math.random) {
    this.random = typeof random === 'function' ? random : Math.random
    this.reset()
  }

  reset() {
    this.phase = LIVENESS_PHASE.CENTER
    this.phaseStartedAt = null
    this.centerFrames = 0
    this.centerSamples = []
    this.baseline = 0.5
    this.blinkArmed = false
    this.blinkClosed = false
    this.direction = null
    this.turnSmooth = null
    this.turnStreak = 0
    this.finished = false
    this.timedOut = false
    this.timeoutMessage = ''
  }

  start(now) {
    this.reset()
    this.phaseStartedAt = now
    return this.snapshot('')
  }

  promptKey() {
    if (this.phase === LIVENESS_PHASE.CENTER) return PROMPT_KEY.CENTER
    if (this.phase === LIVENESS_PHASE.BLINK) return PROMPT_KEY.BLINK
    if (this.phase === LIVENESS_PHASE.TURN) {
      return this.direction === 'left' ? PROMPT_KEY.TURN_LEFT : PROMPT_KEY.TURN_RIGHT
    }
    return PROMPT_KEY.PASSED
  }

  snapshot(hint, { faceDetected = false } = {}) {
    return {
      phase: this.phase,
      promptKey: this.promptKey(),
      direction: this.direction,
      hint,
      passed: this.phase === LIVENESS_PHASE.DONE,
      timedOut: this.timedOut,
      timeoutMessage: this.timeoutMessage,
      faceDetected,
    }
  }

  resetTrackingForLostFace() {
    this.centerFrames = 0
    this.centerSamples = []
    this.blinkArmed = false
    this.blinkClosed = false
    this.turnSmooth = null
    this.turnStreak = 0
  }

  timedOutSnapshot() {
    this.timedOut = true
    this.timeoutMessage = TIMEOUT_MESSAGES[this.phase] || 'The face check timed out. Please try again.'
    return this.snapshot('')
  }

  startTurn(now) {
    this.phase = LIVENESS_PHASE.TURN
    this.phaseStartedAt = now
    this.direction = this.random() < 0.5 ? 'left' : 'right'
    this.turnSmooth = null
    this.turnStreak = 0
    return this.snapshot('', { faceDetected: true })
  }

  /**
   * Call once per new video frame.
   * sample = { faces: number, landmarks: landmark[] | null, blinkScore: number | null }
   */
  update(now, sample = {}) {
    if (this.finished) return this.snapshot('', { faceDetected: true })
    if (this.phaseStartedAt === null) this.phaseStartedAt = now

    if (now - this.phaseStartedAt > PHASE_TIMEOUT_MS[this.phase]) {
      return this.timedOutSnapshot()
    }

    const faces = Number.isInteger(sample.faces) ? sample.faces : 0
    if (faces === 0) {
      this.resetTrackingForLostFace()
      const hint =
        this.phase === LIVENESS_PHASE.CENTER
          ? 'Center your face inside the oval.'
          : 'Center your face in the oval to continue.'
      return this.snapshot(hint)
    }
    if (faces > 1) {
      this.resetTrackingForLostFace()
      return this.snapshot('Only one person should be in view.')
    }

    const ratio = getHeadRatio(sample.landmarks)
    const blinkScore = Number.isFinite(sample.blinkScore) ? sample.blinkScore : null

    if (this.phase === LIVENESS_PHASE.CENTER) {
      if (ratio === null) {
        this.centerFrames = 0
        this.centerSamples = []
        return this.snapshot('Keep your whole face inside the oval.')
      }
      this.centerSamples.push(ratio)
      this.centerFrames += 1
      if (this.centerFrames < CENTER_HOLD_FRAMES) {
        return this.snapshot('', { faceDetected: true })
      }
      const samples = this.centerSamples.slice(-CENTER_HOLD_FRAMES)
      const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length
      // If the face is already turned sharply during setup, ask them to face forward.
      if (mean < 0.25 || mean > 0.75) {
        this.centerFrames = 0
        this.centerSamples = []
        return this.snapshot('Look straight at the camera to begin.', { faceDetected: true })
      }
      this.baseline = mean
      this.phase = LIVENESS_PHASE.BLINK
      this.phaseStartedAt = now
      this.blinkArmed = false
      this.blinkClosed = false
      return this.snapshot('', { faceDetected: true })
    }

    if (this.phase === LIVENESS_PHASE.BLINK) {
      if (ratio === null || blinkScore === null) {
        this.blinkArmed = false
        this.blinkClosed = false
        return this.snapshot('Keep your face centered and well lit.', { faceDetected: true })
      }

      if (this.blinkClosed) {
        if (blinkScore <= BLINK_OPEN_THRESHOLD) {
          return this.startTurn(now)
        }
        return this.snapshot('', { faceDetected: true })
      }

      if (!this.blinkArmed) {
        if (blinkScore <= BLINK_OPEN_THRESHOLD) this.blinkArmed = true
        return this.snapshot('', { faceDetected: true })
      }

      if (blinkScore >= BLINK_CLOSED_THRESHOLD) {
        this.blinkClosed = true
        return this.snapshot('Now open your eyes.', { faceDetected: true })
      }
      return this.snapshot('', { faceDetected: true })
    }

    if (this.phase === LIVENESS_PHASE.TURN) {
      if (ratio === null) {
        this.turnSmooth = null
        this.turnStreak = 0
        return this.snapshot('Keep your whole face inside the oval.', { faceDetected: true })
      }
      this.turnSmooth = this.turnSmooth === null ? ratio : this.turnSmooth * 0.55 + ratio * 0.45
      const delta =
        this.direction === 'left'
          ? this.turnSmooth - this.baseline
          : this.baseline - this.turnSmooth
      if (delta >= TURN_DEVIATION_THRESHOLD) this.turnStreak += 1
      else this.turnStreak = 0

      if (this.turnStreak >= TURN_HOLD_FRAMES) {
        this.phase = LIVENESS_PHASE.DONE
        this.finished = true
        return this.snapshot('', { faceDetected: true })
      }
      return this.snapshot('', { faceDetected: true })
    }

    return this.snapshot('', { faceDetected: true })
  }
}
