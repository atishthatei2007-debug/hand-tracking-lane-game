import {
  DEFAULT_STEERING_CONFIG,
  LANES,
  LANE_WORLD_X,
  ZONE_BOUNDARIES,
} from './config.js';

function clamp01(value) {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/**
 * Pure lane classification without hysteresis (used for display labels).
 * - 0.00 - 0.35: LEFT
 * - 0.35 - 0.65: CENTRE
 * - 0.65 - 1.00: RIGHT
 */
export function classifyLaneRaw(mirroredX) {
  const x = clamp01(mirroredX);
  if (x < ZONE_BOUNDARIES.LEFT_END) return LANES.LEFT;
  if (x <= ZONE_BOUNDARIES.RIGHT_START) return LANES.CENTRE;
  return LANES.RIGHT;
}

/**
 * Stateful lane steering controller implementing:
 *  - Mirroring of MediaPipe landmark 8 raw X coordinate
 *  - Frame-rate-independent exponential position smoothing
 *  - Micro-movement dead zone to eliminate jitter when holding steady
 *  - Boundary hysteresis dead zone around 0.35 and 0.65
 *  - Short stability delay (dwell confirmation) before switching lanes
 *  - Post-switch cooldown to avoid repeated lane oscillation
 *  - Strict lost-hand preservation (never resets to CENTRE automatically)
 */
export class LaneSteeringController {
  constructor(options = {}) {
    this.config = { ...DEFAULT_STEERING_CONFIG, ...options };

    this.currentLane = LANES.CENTRE;
    this.detected = false;

    this.rawMirroredX = null;
    this.smoothedX = null;
    this.lastUpdatedAt = null;

    this.pendingLane = null;
    this.pendingSince = null;
    this.pendingProgress = 0;

    this.lastSwitchAt = -Infinity;
    this.switchCount = 0;
    this.listeners = new Set();
  }

  updateConfig(partial) {
    this.config = { ...this.config, ...partial };
  }

  onLaneChange(callback) {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }

  /**
   * Manual lane reset (only invoked by explicit user button action,
   * NEVER called automatically when hand tracking is lost).
   */
  resetToLane(lane = LANES.CENTRE, nowMs = performance.now()) {
    if (!Object.prototype.hasOwnProperty.call(LANE_WORLD_X, lane)) return;
    const prev = this.currentLane;
    this.currentLane = lane;
    this.pendingLane = null;
    this.pendingSince = null;
    this.pendingProgress = 0;
    this.lastSwitchAt = nowMs;
    if (prev !== lane) {
      this._emitLaneChange(lane, prev);
    }
  }

  /**
   * Ingest a new MediaPipe detection snapshot.
   *
   * @param {Object} sample
   * @param {boolean} sample.detected - Whether a hand was detected in this frame.
   * @param {number|null} sample.rawX - Unmirrored normalized X coordinate (0..1) of landmark 8.
   * @param {number} [sample.timestampMs] - Monotonic frame timestamp in ms.
   * @returns {Object} Current steering telemetry snapshot.
   */
  update({ detected, rawX = null, timestampMs = performance.now() }) {
    const dtSec =
      this.lastUpdatedAt === null
        ? 1 / 30
        : Math.max(0.001, Math.min(0.25, (timestampMs - this.lastUpdatedAt) / 1000));
    this.lastUpdatedAt = timestampMs;

    // 5. Lost Hand Behaviour:
    // Preserve last selected lane, emit NO steering command, reset transient dwell state.
    if (!detected || rawX === null || !Number.isFinite(rawX)) {
      this.detected = false;
      this.rawMirroredX = null;
      this.smoothedX = null;
      this.pendingLane = null;
      this.pendingSince = null;
      this.pendingProgress = 0;
      return this.getSnapshot();
    }

    const mirroredX = clamp01(1.0 - rawX);
    this.detected = true;
    this.rawMirroredX = mirroredX;

    // Frame-rate-independent EMA smoothing with micro-movement dead zone.
    if (this.smoothedX === null) {
      // Seed directly on hand re-acquisition so returning hands don't sweep across lanes.
      this.smoothedX = mirroredX;
    } else {
      const delta = mirroredX - this.smoothedX;
      if (Math.abs(delta) > this.config.movementDeadZone) {
        const clampedSmooth = Math.max(0, Math.min(0.95, this.config.smoothing));
        const alpha =
          clampedSmooth === 0 ? 1 : 1 - Math.pow(clampedSmooth, dtSec * 30);
        this.smoothedX = clamp01(this.smoothedX + delta * alpha);
      }
    }

    // Apply boundary hysteresis dead zone around 0.35 and 0.65.
    const candidateLane = this._resolveCandidateWithHysteresis(
      this.smoothedX,
      this.currentLane
    );

    if (candidateLane === this.currentLane) {
      this.pendingLane = null;
      this.pendingSince = null;
      this.pendingProgress = 0;
    } else {
      const delayMs = Math.max(0, this.config.stabilityDelayMs);
      if (this.pendingLane !== candidateLane) {
        this.pendingLane = candidateLane;
        this.pendingSince = timestampMs;
        this.pendingProgress = delayMs === 0 ? 1 : 0;
      } else {
        const elapsed = Math.max(0, timestampMs - this.pendingSince);
        this.pendingProgress = delayMs === 0 ? 1 : Math.min(1, elapsed / delayMs);
      }

      const cooldownElapsed = timestampMs - this.lastSwitchAt >= this.config.switchCooldownMs;
      const dwellSatisfied = timestampMs - this.pendingSince >= delayMs;

      if (dwellSatisfied && cooldownElapsed) {
        const prev = this.currentLane;
        this.currentLane = this.pendingLane;
        this.pendingLane = null;
        this.pendingSince = null;
        this.pendingProgress = 0;
        this.lastSwitchAt = timestampMs;
        this.switchCount += 1;
        this._emitLaneChange(this.currentLane, prev);
      }
    }

    return this.getSnapshot();
  }

  /**
   * Determine target lane using a symmetric dead zone around 0.35 and 0.65
   * relative to the currently confirmed lane to prevent boundary chatter.
   */
  _resolveCandidateWithHysteresis(x, currentLane) {
    // Clamp margin so LEFT and RIGHT dead zones never overlap inside CENTRE.
    const halfCentreWidth = (ZONE_BOUNDARIES.RIGHT_START - ZONE_BOUNDARIES.LEFT_END) / 2;
    const h = Math.max(0, Math.min(this.config.boundaryDeadZone, halfCentreWidth - 0.02));

    const b1 = ZONE_BOUNDARIES.LEFT_END; // 0.35
    const b2 = ZONE_BOUNDARIES.RIGHT_START; // 0.65

    if (currentLane === LANES.LEFT) {
      if (x > b2 + h) return LANES.RIGHT;
      if (x > b1 + h) return LANES.CENTRE;
      return LANES.LEFT;
    }

    if (currentLane === LANES.RIGHT) {
      if (x < b1 - h) return LANES.LEFT;
      if (x < b2 - h) return LANES.CENTRE;
      return LANES.RIGHT;
    }

    // currentLane === CENTRE
    if (x < b1 - h) return LANES.LEFT;
    if (x > b2 + h) return LANES.RIGHT;
    return LANES.CENTRE;
  }

  _emitLaneChange(nextLane, prevLane) {
    for (const cb of this.listeners) {
      cb(nextLane, prevLane, this.getSnapshot());
    }
  }

  getSnapshot() {
    return {
      detected: this.detected,
      currentLane: this.currentLane,
      targetWorldX: LANE_WORLD_X[this.currentLane],
      rawMirroredX: this.rawMirroredX,
      smoothedX: this.smoothedX,
      rawZone: this.smoothedX !== null ? classifyLaneRaw(this.smoothedX) : null,
      pendingLane: this.pendingLane,
      pendingProgress: this.pendingProgress,
      switchCount: this.switchCount,
      boundaryDeadZone: this.config.boundaryDeadZone,
      stabilityDelayMs: this.config.stabilityDelayMs,
    };
  }
}
