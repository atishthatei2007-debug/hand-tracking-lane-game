import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import {
  DEFAULT_VISION_CONFIG,
  INDEX_FINGERTIP_LANDMARK_ID,
} from './config.js';

export const HAND_CONNECTIONS = HandLandmarker.HAND_CONNECTIONS;

function resolveBaseUrl() {
  const base = import.meta.env.BASE_URL || './';
  return new URL(base, window.location.href).href.replace(/\/?$/, '/');
}

/**
 * Real-time hand tracking engine backed by Google's official MediaPipe
 * Tasks Vision `HandLandmarker`.
 *
 * Performance architecture:
 * - Runs completely independently from the Three.js `requestAnimationFrame` loop.
 * - Uses `HTMLVideoElement.requestVideoFrameCallback` when available (with a
 *   throttled `setTimeout` fallback) so inference only runs asynchronously when
 *   a genuinely new decoded camera frame arrives.
 * - Enforces a configurable target inference rate cap (default 30 Hz) and skips
 *   duplicate video frames via `video.currentTime` gating so inference never
 *   runs unnecessarily on every 60/120 Hz render frame.
 * - Uses Web SDK `runningMode: "VIDEO"` with strictly monotonic timestamps
 *   (Google's web SDK runs synchronous `detectForVideo` inside our scheduled
 *   async video-frame callback).
 */
export class MediaPipeHandTracker {
  constructor(videoElement, options = {}) {
    this.video = videoElement;
    this.config = { ...DEFAULT_VISION_CONFIG, ...options };

    this.handLandmarker = null;
    this.activeDelegate = null;
    this.stream = null;
    this.isRunning = false;
    this.isInitializing = false;
    this.isInferring = false;

    this.lastVideoTime = -1;
    this.lastTimestampMs = 0;
    this.lastInferenceStartedAt = 0;
    this._startToken = 0;
    this._isDisposed = false;

    this.rvfcHandle = null;
    this.timerHandle = null;
    this.inferenceTaskHandle = null;

    this.inferenceMs = 0;
    this.inferenceHz = 0;
    this._lastEmitAt = null;
    this._lastResult = {
      detected: false,
      landmarks: null,
      indexTipRaw: null,
      mirroredX: null,
      handedness: null,
      inferenceMs: 0,
      inferenceHz: 0,
      delegate: null,
      timestampMs: 0,
    };

    this.onResult = null;
    this.onStatusChange = null;
  }

  /**
   * Load MediaPipe WASM runtime + official `hand_landmarker.task` model.
   * Safe to call multiple times; initializes once.
   */
  async initModel() {
    if (this.handLandmarker) return this.handLandmarker;

    this._emitStatus('loading-model', 'Loading MediaPipe Hand Landmarker…');

    const token = this._startToken;
    const baseUrl = resolveBaseUrl();
    const localWasmUrl = `${baseUrl}mediapipe/wasm`;
    const localModelUrl = `${baseUrl}models/hand_landmarker.task`;

    // FilesetResolver.forVisionTasks only constructs URL metadata and never fetches
    // or validates files, so fall back across WASM bases when createFromOptions fails.
    const wasmCandidates = [localWasmUrl, this.config.remoteWasmBaseUrl];
    const modelCandidates = [localModelUrl, this.config.remoteModelUrl];
    const delegateCandidates = ['GPU', 'CPU'];

    let lastError = null;
    for (const wasmBaseUrl of wasmCandidates) {
      let visionFileset;
      try {
        visionFileset = await FilesetResolver.forVisionTasks(wasmBaseUrl);
      } catch (err) {
        lastError = err;
        console.warn(`FilesetResolver failed (${wasmBaseUrl}):`, err);
        continue;
      }

      for (const modelAssetPath of modelCandidates) {
        for (const delegate of delegateCandidates) {
          if (token !== this._startToken || this._isDisposed) {
            return null;
          }
          try {
            const landmarker = await HandLandmarker.createFromOptions(visionFileset, {
              baseOptions: {
                modelAssetPath,
                delegate,
              },
              runningMode: 'VIDEO',
              numHands: 1,
              minHandDetectionConfidence: this.config.minHandDetectionConfidence,
              minHandPresenceConfidence: this.config.minHandPresenceConfidence,
              minTrackingConfidence: this.config.minTrackingConfidence,
            });
            if (token !== this._startToken || this._isDisposed) {
              try {
                landmarker.close();
              } catch {
                // Ignore close errors on aborted init
              }
              return null;
            }
            this.handLandmarker = landmarker;
            this.activeDelegate = delegate;
            this._lastResult.delegate = delegate;
            return landmarker;
          } catch (err) {
            lastError = err;
            console.warn(
              `HandLandmarker init failed (${delegate}, ${wasmBaseUrl}, ${modelAssetPath}):`,
              err
            );
          }
        }
      }
    }

    throw new Error(
      `Failed to initialize MediaPipe Hand Landmarker: ${
        lastError?.message || 'unknown error'
      }`
    );
  }

  /**
   * Request webcam access, ensure the MediaPipe model is ready, and start the
   * independent video-frame inference loop.
   */
  async start() {
    if (this.isRunning || this.isInitializing || this._isDisposed) return;
    this.isInitializing = true;
    const token = ++this._startToken;

    try {
      if (!window.isSecureContext) {
        throw new Error(
          `Webcam access requires HTTPS or http://localhost (current origin: ${window.location.origin}).`
        );
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error(
          'Webcam API (navigator.mediaDevices.getUserMedia) is unavailable in this browser or embedded frame. Open the app directly in Chrome, Edge, or Safari over localhost/HTTPS.'
        );
      }

      this._emitStatus('requesting-camera', 'Requesting webcam access…');

      const stream = await this._openCameraStream();
      if (token !== this._startToken || this._isDisposed) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      this.stream = stream;
      this.video.srcObject = stream;
      this.video.playsInline = true;
      this.video.muted = true;
      await this.video.play();
      if (token !== this._startToken || this._isDisposed) {
        this._releaseStream();
        return;
      }

      // Load MediaPipe HandLandmarker after webcam is active so camera errors
      // and model-loading errors are always reported accurately and separately.
      const landmarker = await this.initModel();
      if (!landmarker || token !== this._startToken || this._isDisposed) {
        this._releaseStream();
        return;
      }

      this.isRunning = true;
      this.lastVideoTime = -1;
      this._lastEmitAt = null;
      this.inferenceHz = 0;
      this.inferenceMs = 0;

      this._emitStatus(
        'running',
        `Tracking active (${this.activeDelegate} delegate)`
      );
      this._scheduleNextFrame();
    } catch (err) {
      if (token !== this._startToken || this._isDisposed) {
        this._releaseStream();
        return;
      }
      this._releaseStream();
      const message = this._formatCameraError(err);
      this._emitStatus('error', message);
      throw new Error(message);
    } finally {
      if (token === this._startToken) {
        this.isInitializing = false;
      }
    }
  }

  /**
   * Request a webcam MediaStream with progressive constraint fallbacks so
   * desktop USB cams, virtual cameras, and mobile browsers all work reliably.
   */
  async _openCameraStream() {
    const attempts = [
      {
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 30 },
        },
        audio: false,
      },
      { video: { facingMode: 'user' }, audio: false },
      { video: true, audio: false },
    ];

    let lastErr = null;
    for (const constraints of attempts) {
      try {
        return await navigator.mediaDevices.getUserMedia(constraints);
      } catch (err) {
        lastErr = err;
        // Stop retrying immediately on hard permission, missing-device, or lock errors.
        if (
          err?.name === 'NotAllowedError' ||
          err?.name === 'PermissionDeniedError' ||
          err?.name === 'NotFoundError' ||
          err?.name === 'DevicesNotFoundError' ||
          err?.name === 'NotReadableError' ||
          err?.name === 'TrackStartError' ||
          err?.name === 'SecurityError'
        ) {
          throw err;
        }
      }
    }
    throw lastErr || new Error('Unable to acquire webcam video stream.');
  }

  /**
   * Stop webcam stream and cancel scheduled video-frame detection callbacks.
   * Keeps the loaded MediaPipe model warm for instant restart.
   */
  stop() {
    this._startToken += 1;
    this.isInitializing = false;
    this.isRunning = false;
    this._cancelScheduledCallbacks();
    this._releaseStream();
    this.inferenceHz = 0;
    this.inferenceMs = 0;

    this._lastResult = {
      detected: false,
      landmarks: null,
      indexTipRaw: null,
      mirroredX: null,
      handedness: null,
      inferenceMs: 0,
      inferenceHz: 0,
      delegate: this.activeDelegate,
      timestampMs: performance.now(),
    };

    if (typeof this.onResult === 'function') {
      this.onResult(this._lastResult);
    }
    this._emitStatus('stopped', 'Camera stopped');
  }

  dispose() {
    this._isDisposed = true;
    this.stop();
    if (this.handLandmarker) {
      try {
        this.handLandmarker.close();
      } catch {
        // Ignore double-close errors
      }
      this.handLandmarker = null;
    }
  }

  getLatestResult() {
    return this._lastResult;
  }

  setTargetFps(fps) {
    this.config.targetFps = Math.max(10, Math.min(60, fps));
  }

  _scheduleNextFrame() {
    if (!this.isRunning) return;

    if (typeof this.video.requestVideoFrameCallback === 'function') {
      this.rvfcHandle = this.video.requestVideoFrameCallback((now) => {
        this.rvfcHandle = null;
        this._onVideoFrame(now);
      });
    } else {
      const intervalMs = Math.max(16, Math.round(1000 / this.config.targetFps));
      this.timerHandle = window.setTimeout(() => {
        this.timerHandle = null;
        this._onVideoFrame(performance.now());
      }, intervalMs);
    }
  }

  _onVideoFrame(nowMs) {
    if (!this.isRunning) return;

    const minIntervalMs = 1000 / Math.max(10, this.config.targetFps);
    const hasFreshFrame =
      this.video.readyState >= 2 &&
      this.video.videoWidth > 0 &&
      this.video.currentTime !== this.lastVideoTime;
    const intervalElapsed = nowMs - this.lastInferenceStartedAt >= minIntervalMs * 0.9;

    if (hasFreshFrame && intervalElapsed && !this.isInferring && this.handLandmarker) {
      this.lastVideoTime = this.video.currentTime;
      this.lastInferenceStartedAt = nowMs;
      this.isInferring = true;

      // Yield off the video callback turn so rendering/input stay responsive.
      this.inferenceTaskHandle = window.setTimeout(() => {
        this.inferenceTaskHandle = null;
        try {
          if (this.isRunning && this.handLandmarker && this.video.readyState >= 2) {
            this._runInference();
          }
        } finally {
          this.isInferring = false;
          this._scheduleNextFrame();
        }
      }, 0);
      return;
    }

    this._scheduleNextFrame();
  }

  _runInference() {
    const start = performance.now();
    // MediaPipe VIDEO mode requires strictly monotonically increasing timestamps.
    const frameTimestampMs = Math.max(start, this.lastTimestampMs + 0.1);
    this.lastTimestampMs = frameTimestampMs;

    let mpResult;
    try {
      mpResult = this.handLandmarker.detectForVideo(this.video, frameTimestampMs);
    } catch (err) {
      console.error('MediaPipe detectForVideo error:', err);
      return;
    }

    const elapsedMs = performance.now() - start;
    this.inferenceMs =
      this.inferenceMs === 0 ? elapsedMs : this.inferenceMs * 0.8 + elapsedMs * 0.2;

    if (this._lastEmitAt !== null) {
      const dt = Math.max(1, start - this._lastEmitAt);
      const instantHz = 1000 / dt;
      this.inferenceHz =
        this.inferenceHz === 0 ? instantHz : this.inferenceHz * 0.8 + instantHz * 0.2;
    }
    this._lastEmitAt = start;

    const handLandmarks = mpResult?.landmarks?.[0] ?? null;
    const indexTip = handLandmarks?.[INDEX_FINGERTIP_LANDMARK_ID] ?? null;
    const detected = Boolean(handLandmarks && indexTip && Number.isFinite(indexTip.x));
    const mirroredX = detected ? Math.max(0, Math.min(1, 1.0 - indexTip.x)) : null;
    const handedness = mpResult?.handedness?.[0]?.[0]?.categoryName ?? null;

    this._lastResult = {
      detected,
      landmarks: detected ? handLandmarks : null,
      indexTipRaw: detected ? indexTip : null,
      mirroredX,
      handedness,
      inferenceMs: this.inferenceMs,
      inferenceHz: this.inferenceHz,
      delegate: this.activeDelegate,
      timestampMs: frameTimestampMs,
    };

    if (typeof this.onResult === 'function') {
      this.onResult(this._lastResult);
    }
  }

  _cancelScheduledCallbacks() {
    if (
      this.rvfcHandle !== null &&
      typeof this.video.cancelVideoFrameCallback === 'function'
    ) {
      this.video.cancelVideoFrameCallback(this.rvfcHandle);
      this.rvfcHandle = null;
    }
    if (this.timerHandle !== null) {
      window.clearTimeout(this.timerHandle);
      this.timerHandle = null;
    }
    if (this.inferenceTaskHandle !== null) {
      window.clearTimeout(this.inferenceTaskHandle);
      this.inferenceTaskHandle = null;
    }
    this.isInferring = false;
  }

  _releaseStream() {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (this.video) {
      this.video.srcObject = null;
    }
  }

  _formatCameraError(err) {
    const name = err?.name || '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return 'Camera permission denied (NotAllowedError). On web, allow webcam access in browser site settings and reload. On Android, open App info → Permissions → Camera → Allow.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'No webcam detected on this device (NotFoundError). If viewing in a remote environment, run the app locally on your computer with a webcam.';
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return 'Webcam is busy or locked by another app (NotReadableError). Close other video apps (Zoom/Teams/OBS) and retry.';
    }
    if (name === 'OverconstrainedError') {
      return 'Webcam does not support the requested video settings (OverconstrainedError). Try reconnecting the camera or switching devices.';
    }
    if (name === 'SecurityError') {
      return 'Browser blocked camera access due to security policy or an insecure origin (SecurityError). Use http://localhost or HTTPS.';
    }
    const detail = err?.message || 'Unable to start webcam hand tracking.';
    return name ? `${detail} (${name})` : detail;
  }

  _emitStatus(state, message) {
    if (typeof this.onStatusChange === 'function') {
      this.onStatusChange({ state, message, delegate: this.activeDelegate });
    }
  }
}
