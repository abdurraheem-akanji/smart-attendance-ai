/**
 * Smart Attendance AI - Step 6: local face liveness loader
 *
 * MediaPipe Tasks Vision runs fully in this browser tab. The JavaScript/WASM
 * library is loaded lazily only after the student consents and starts a face
 * check, so it does not slow down the initial app load. The WASM files and
 * face landmarker model are served from this app's own /public folder (no
 * third-party CDN request at runtime). No camera frames are saved or sent
 * anywhere.
 */

let visionModulePromise = null

function assetUrl(path) {
  const base = import.meta.env.BASE_URL || '/'
  return `${base}${path.replace(/^\/+/, '')}`
}

async function loadVisionModule() {
  if (!visionModulePromise) {
    visionModulePromise = import('@mediapipe/tasks-vision').catch((err) => {
      visionModulePromise = null
      throw err
    })
  }
  return visionModulePromise
}

/**
 * Create a FaceLandmarker in VIDEO mode. Tries GPU first and falls back to
 * CPU for devices/browsers where WebGL/GPU delegation is unavailable.
 */
export async function createFaceLandmarker() {
  const { FilesetResolver, FaceLandmarker } = await loadVisionModule()
  const fileset = await FilesetResolver.forVisionTasks(assetUrl('mediapipe/wasm'))
  const modelAssetPath = assetUrl('models/face_landmarker.task')
  const sharedOptions = {
    runningMode: 'VIDEO',
    // Two faces lets us detect and pause if somebody else enters the frame.
    numFaces: 2,
    minFaceDetectionConfidence: 0.5,
    minFacePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
    outputFaceBlendshapes: true,
  }

  try {
    return await FaceLandmarker.createFromOptions(fileset, {
      ...sharedOptions,
      baseOptions: { modelAssetPath, delegate: 'GPU' },
    })
  } catch (gpuError) {
    console.warn('GPU face tracking unavailable, retrying with CPU:', gpuError?.message || gpuError)
    return FaceLandmarker.createFromOptions(fileset, {
      ...sharedOptions,
      baseOptions: { modelAssetPath, delegate: 'CPU' },
    })
  }
}

/** Suggested camera settings: front camera, modest resolution, no audio. */
export const CAMERA_CONSTRAINTS = Object.freeze({
  audio: false,
  video: {
    facingMode: 'user',
    width: { ideal: 640 },
    height: { ideal: 480 },
    frameRate: { ideal: 24, max: 30 },
  },
})

export function stopCameraStream(stream) {
  if (!stream) return
  try {
    for (const track of stream.getTracks()) track.stop()
  } catch {
    // Ignore cleanup errors; camera tracks are best-effort stopped.
  }
}

export function friendlyCameraError(error) {
  const name = error?.name || ''
  const message = String(error?.message || '').toLowerCase()
  if (name === 'NotAllowedError' || name === 'SecurityError' || message.includes('denied') || message.includes('permission')) {
    return 'Camera access was blocked. Allow camera permission for this site in your browser settings, then try again.'
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || message.includes('requested device not found')) {
    return 'No camera was found on this device. Connect a camera or use another device to mark attendance.'
  }
  if (name === 'NotReadableError' || name === 'AbortError' || message.includes('could not start video source')) {
    return 'Your camera is busy or could not start. Close other apps using the camera, then try again.'
  }
  if (!globalThis.navigator?.mediaDevices?.getUserMedia) {
    return 'This browser cannot use the camera here. Face checks need a modern browser on HTTPS or localhost.'
  }
  return 'Could not start the camera. Check your browser camera permission and try again.'
}

export function friendlyModelError(error) {
  const message = String(error?.message || '').toLowerCase()
  if (
    message.includes('fetch') ||
    message.includes('network') ||
    message.includes('failed to load') ||
    message.includes('import') ||
    message.includes('404') ||
    message.includes('unexpected token')
  ) {
    return 'Could not load the face checker. Check your connection and try again. If it keeps failing, the face-check files may be missing from this deployment.'
  }
  if (message.includes('webgl') || message.includes('wasm') || message.includes('memory')) {
    return 'This device could not start the face checker. Close other tabs, try another browser, or use another device.'
  }
  return 'The face checker could not start on this device. Please try again or use another device.'
}
