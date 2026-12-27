export const LANES = Object.freeze({
  LEFT: 'LEFT',
  CENTRE: 'CENTRE',
  RIGHT: 'RIGHT',
});

export const LANE_ORDER = [LANES.LEFT, LANES.CENTRE, LANES.RIGHT];

/**
 * Mirrored normalized X zone definitions:
 *   0.00 - 0.35 -> LEFT
 *   0.35 - 0.65 -> CENTRE
 *   0.65 - 1.00 -> RIGHT
 */
export const ZONE_BOUNDARIES = Object.freeze({
  LEFT_END: 0.35,
  RIGHT_START: 0.65,
});

export const LANE_WORLD_X = Object.freeze({
  [LANES.LEFT]: -3.4,
  [LANES.CENTRE]: 0.0,
  [LANES.RIGHT]: 3.4,
});

export const LANE_ZONES = Object.freeze([
  { id: LANES.LEFT, label: 'LEFT', start: 0.0, end: ZONE_BOUNDARIES.LEFT_END },
  { id: LANES.CENTRE, label: 'CENTRE', start: ZONE_BOUNDARIES.LEFT_END, end: ZONE_BOUNDARIES.RIGHT_START },
  { id: LANES.RIGHT, label: 'RIGHT', start: ZONE_BOUNDARIES.RIGHT_START, end: 1.0 },
]);

export const INDEX_FINGERTIP_LANDMARK_ID = 8;

export const DEFAULT_STEERING_CONFIG = Object.freeze({
  /** EMA smoothing strength (0 = minimal smoothing, 0.90 = heavy smoothing via UI slider). */
  smoothing: 0.68,
  /** Hysteresis dead zone margin on each side of 0.35 and 0.65 boundaries. */
  boundaryDeadZone: 0.025,
  /** Micro-jitter filter threshold on smoothed fingertip X changes. */
  movementDeadZone: 0.004,
  /** Required dwell duration (ms) in a new zone before confirming a lane change. */
  stabilityDelayMs: 180,
  /** Brief post-switch cooldown (ms) to prevent rapid back-and-forth bouncing. */
  switchCooldownMs: 120,
});

export const DEFAULT_VISION_CONFIG = Object.freeze({
  /** Target max inference rate (Hz). Decoupled from Three.js render loop. */
  targetFps: 30,
  minHandDetectionConfidence: 0.55,
  minHandPresenceConfidence: 0.55,
  minTrackingConfidence: 0.55,
  /** Official Google Cloud Storage fallback URL if local model file is unavailable. */
  remoteModelUrl:
    'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
  /** Official versioned jsDelivr WASM fallback URL if local files are unavailable. */
  remoteWasmBaseUrl:
    'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm',
});

export const DEFAULT_DRIVE_CONFIG = Object.freeze({
  /** Base forward scrolling speed of the highway (meters/sec equivalent). */
  roadSpeed: 34,
});
