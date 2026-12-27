import './style.css';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import {
  DEFAULT_DRIVE_CONFIG,
  DEFAULT_STEERING_CONFIG,
  DEFAULT_VISION_CONFIG,
  LANE_ORDER,
  ZONE_BOUNDARIES,
} from './config.js';
import { MediaPipeHandTracker } from './handTracker.js';
import { LaneSteeringController } from './laneSteering.js';
import { CameraPreviewRenderer } from './previewRenderer.js';
import { HighwayScene3D } from './scene3d.js';

const el = {
  bootLoader: document.getElementById('boot-loader'),
  sceneContainer: document.getElementById('scene-container'),
  video: document.getElementById('webcam-video'),
  previewCanvas: document.getElementById('preview-canvas'),
  previewIdle: document.getElementById('preview-idle'),
  previewIdleMsg: document.getElementById('preview-idle-msg'),

  statusDot: document.getElementById('status-indicator'),
  statusText: document.getElementById('status-text'),
  selectedLane: document.getElementById('selected-lane'),
  fingertipX: document.getElementById('fingertip-x'),
  holdNote: document.getElementById('hold-note'),

  gaugeDzLeft: document.getElementById('gauge-dz-left'),
  gaugeDzRight: document.getElementById('gauge-dz-right'),
  gaugeRawDot: document.getElementById('gauge-raw-dot'),
  gaugeSmoothMarker: document.getElementById('gauge-smooth-marker'),

  perfRenderFps: document.getElementById('perf-render-fps'),
  perfVisionHz: document.getElementById('perf-vision-hz'),
  perfLatency: document.getElementById('perf-latency'),
  perfDelegate: document.getElementById('perf-delegate'),

  btnCamera: document.getElementById('btn-camera'),
  btnCameraLabel: document.getElementById('btn-camera-label'),
  btnTuning: document.getElementById('btn-tuning'),
  btnCloseTuning: document.getElementById('btn-close-tuning'),
  tuningDrawer: document.getElementById('tuning-drawer'),
  btnPause: document.getElementById('btn-pause'),
  btnPauseLabel: document.getElementById('btn-pause-label'),
  btnResetLane: document.getElementById('btn-reset-lane'),
  cameraError: document.getElementById('camera-error'),

  sliderSmoothing: document.getElementById('slider-smoothing'),
  valSmoothing: document.getElementById('val-smoothing'),
  sliderDeadzone: document.getElementById('slider-deadzone'),
  valDeadzone: document.getElementById('val-deadzone'),
  sliderDelay: document.getElementById('slider-delay'),
  valDelay: document.getElementById('val-delay'),
  sliderVisionFps: document.getElementById('slider-vision-fps'),
  valVisionFps: document.getElementById('val-vision-fps'),
  sliderSpeed: document.getElementById('slider-speed'),
  valSpeed: document.getElementById('val-speed'),
};

const laneSegEls = Object.fromEntries(
  LANE_ORDER.map((lane) => [lane, document.getElementById(`lane-seg-${lane}`)])
);

// 1. Core independent subsystems
const steering = new LaneSteeringController(DEFAULT_STEERING_CONFIG);
const scene3d = new HighwayScene3D(el.sceneContainer);
const preview = new CameraPreviewRenderer(el.previewCanvas, el.video);
const tracker = new MediaPipeHandTracker(el.video, DEFAULT_VISION_CONFIG);

let lastHudPerfUpdate = 0;

// Update gauge dead-zone band geometry whenever margin changes
function updateDeadZoneBands(margin) {
  const pct = Math.max(0, Math.min(0.13, margin)) * 100;
  el.gaugeDzLeft.style.left = `${ZONE_BOUNDARIES.LEFT_END * 100 - pct}%`;
  el.gaugeDzLeft.style.width = `${pct * 2}%`;
  el.gaugeDzRight.style.left = `${ZONE_BOUNDARIES.RIGHT_START * 100 - pct}%`;
  el.gaugeDzRight.style.width = `${pct * 2}%`;
}

function updateHud(steeringSnap, visionSnap, nowMs) {
  const isDetected = Boolean(tracker.isRunning && steeringSnap.detected);

  // Hand detection status indicator
  el.statusDot.classList.toggle('status-dot--detected', isDetected);
  el.statusDot.classList.toggle('status-dot--lost', !isDetected);
  el.statusText.classList.toggle('status-label--detected', isDetected);
  el.statusText.classList.toggle('status-label--lost', !isDetected);
  el.statusText.textContent = isDetected ? 'HAND DETECTED' : 'HAND NOT DETECTED';

  // Lane & X coordinate readouts
  el.selectedLane.textContent = steeringSnap.currentLane;
  if (isDetected && steeringSnap.smoothedX !== null) {
    el.fingertipX.textContent = steeringSnap.smoothedX.toFixed(3);
    el.holdNote.textContent =
      steeringSnap.pendingLane && steeringSnap.pendingLane !== steeringSnap.currentLane
        ? `Confirming ${steeringSnap.pendingLane} (${Math.round(steeringSnap.pendingProgress * 100)}%)`
        : `Tracking index fingertip (ID 8)${visionSnap?.handedness ? ` · ${visionSnap.handedness}` : ''}`;
    el.holdNote.classList.add('is-live');
  } else {
    el.fingertipX.textContent = '--';
    el.holdNote.textContent = tracker.isRunning
      ? `Holding ${steeringSnap.currentLane} lane — no steering commands issued`
      : `Holding ${steeringSnap.currentLane} lane — enable camera to steer`;
    el.holdNote.classList.remove('is-live');
  }

  // Three-segment lane bar
  for (const lane of LANE_ORDER) {
    const seg = laneSegEls[lane];
    if (!seg) continue;
    seg.classList.toggle('is-active', steeringSnap.currentLane === lane);
    seg.classList.toggle(
      'is-pending',
      isDetected &&
        steeringSnap.pendingLane === lane &&
        steeringSnap.pendingLane !== steeringSnap.currentLane
    );
  }

  // Horizontal gauge markers
  if (isDetected && steeringSnap.smoothedX !== null) {
    el.gaugeSmoothMarker.hidden = false;
    el.gaugeSmoothMarker.style.left = `${(steeringSnap.smoothedX * 100).toFixed(2)}%`;
    if (steeringSnap.rawMirroredX !== null) {
      el.gaugeRawDot.hidden = false;
      el.gaugeRawDot.style.left = `${(steeringSnap.rawMirroredX * 100).toFixed(2)}%`;
    }
  } else {
    el.gaugeSmoothMarker.hidden = true;
    el.gaugeRawDot.hidden = true;
  }

  // Throttle numeric performance text updates to ~5 Hz for calm readability
  if (nowMs - lastHudPerfUpdate >= 200) {
    lastHudPerfUpdate = nowMs;
    el.perfRenderFps.textContent =
      scene3d.renderFps > 0 ? `${Math.round(scene3d.renderFps)} FPS` : '-- FPS';

    if (tracker.isRunning) {
      el.perfVisionHz.textContent =
        visionSnap?.inferenceHz > 0 ? `${Math.round(visionSnap.inferenceHz)} Hz` : '0 Hz';
      el.perfLatency.textContent =
        visionSnap?.inferenceMs > 0 ? `${visionSnap.inferenceMs.toFixed(1)} ms` : '-- ms';
      el.perfDelegate.textContent = visionSnap?.delegate || 'VIDEO';
    } else {
      el.perfVisionHz.textContent = '-- Hz';
      el.perfLatency.textContent = '-- ms';
      el.perfDelegate.textContent = 'IDLE';
    }
  }
}

function showError(msg) {
  if (!msg) {
    el.cameraError.hidden = true;
    el.cameraError.textContent = '';
    return;
  }
  el.cameraError.hidden = false;
  el.cameraError.textContent = msg;
}

// 2. React to confirmed steering lane changes
steering.onLaneChange((nextLane) => {
  scene3d.setTargetLane(nextLane);
});

// 3. Receive MediaPipe HandLandmarker snapshots independently from the render loop
tracker.onResult = (visionResult) => {
  const snap = steering.update({
    detected: visionResult.detected,
    rawX: visionResult.indexTipRaw ? visionResult.indexTipRaw.x : null,
    timestampMs: visionResult.timestampMs,
  });
  scene3d.setPendingLane(snap.pendingLane, snap.pendingProgress);
};

tracker.onStatusChange = ({ state, message }) => {
  if (state === 'loading-model' || state === 'requesting-camera') {
    el.btnCamera.disabled = true;
    el.btnCameraLabel.textContent =
      state === 'loading-model' ? 'Loading Model…' : 'Opening Camera…';
    el.previewIdle.classList.remove('is-hidden');
    el.previewIdleMsg.textContent = message;
    showError('');
  } else if (state === 'running') {
    el.btnCamera.disabled = false;
    el.btnCamera.classList.add('is-running');
    el.btnCameraLabel.textContent = 'Stop Camera';
    el.previewIdle.classList.add('is-hidden');
    showError('');
  } else if (state === 'stopped') {
    el.btnCamera.disabled = false;
    el.btnCamera.classList.remove('is-running');
    el.btnCameraLabel.textContent = 'Enable Camera';
    el.previewIdle.classList.remove('is-hidden');
    el.previewIdleMsg.textContent = 'Enable camera to steer with your index fingertip. Video stays on-device.';
  } else if (state === 'error') {
    el.btnCamera.disabled = false;
    el.btnCamera.classList.remove('is-running');
    el.btnCameraLabel.textContent = 'Enable Camera';
    el.previewIdle.classList.remove('is-hidden');
    el.previewIdleMsg.textContent = 'Camera unavailable — check permissions and retry';
    showError(message);
  }
};

// 4. Three.js render loop draws smooth car physics + preview overlay without invoking inference
scene3d.setBeforeFrameCallback((nowMs) => {
  const visionSnap = tracker.getLatestResult();
  const steeringSnap = steering.getSnapshot();

  // Keep lane indicator ribbons synced with current confirmed/pending state
  scene3d.setTargetLane(steeringSnap.currentLane);
  scene3d.setPendingLane(
    tracker.isRunning && steeringSnap.detected ? steeringSnap.pendingLane : null,
    steeringSnap.pendingProgress
  );

  preview.render({
    isCameraRunning: tracker.isRunning,
    visionResult: visionSnap,
    steering: steeringSnap,
    nowMs,
  });

  updateHud(steeringSnap, visionSnap, nowMs);
});

// 5. Wire UI interactions
el.btnCamera.addEventListener('click', async () => {
  showError('');
  if (tracker.isRunning) {
    tracker.stop();
    return;
  }
  try {
    await tracker.start();
  } catch {
    // Error status already surfaced via tracker.onStatusChange
  }
});

function setTuningOpen(open) {
  el.tuningDrawer.hidden = !open;
  el.btnTuning.setAttribute('aria-expanded', String(open));
}

el.btnTuning.addEventListener('click', () => {
  setTuningOpen(el.tuningDrawer.hidden);
});

el.btnCloseTuning.addEventListener('click', () => setTuningOpen(false));

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !el.tuningDrawer.hidden) {
    setTuningOpen(false);
  }
});

el.btnPause.addEventListener('click', () => {
  const nextPaused = !scene3d.isPaused;
  scene3d.setPaused(nextPaused);
  el.btnPause.setAttribute('aria-pressed', String(nextPaused));
  el.btnPauseLabel.textContent = nextPaused ? 'Resume Road' : 'Pause Road';
});

el.btnResetLane.addEventListener('click', () => {
  steering.resetToLane('CENTRE');
  scene3d.setTargetLane('CENTRE');
  scene3d.setPendingLane(null, 0);
});

// Tuning sliders
el.sliderSmoothing.addEventListener('input', () => {
  const pct = Number(el.sliderSmoothing.value);
  el.valSmoothing.textContent = `${pct}%`;
  steering.updateConfig({ smoothing: pct / 100 });
});

el.sliderDeadzone.addEventListener('input', () => {
  const dz = Number(el.sliderDeadzone.value);
  el.valDeadzone.textContent = `±${dz.toFixed(3)}`;
  steering.updateConfig({ boundaryDeadZone: dz });
  updateDeadZoneBands(dz);
});

el.sliderDelay.addEventListener('input', () => {
  const ms = Number(el.sliderDelay.value);
  el.valDelay.textContent = `${ms} ms`;
  steering.updateConfig({ stabilityDelayMs: ms });
});

el.sliderVisionFps.addEventListener('input', () => {
  const fps = Number(el.sliderVisionFps.value);
  el.valVisionFps.textContent = `${fps} Hz`;
  tracker.setTargetFps(fps);
});

el.sliderSpeed.addEventListener('input', () => {
  const speed = Number(el.sliderSpeed.value);
  el.valSpeed.textContent = `${speed} m/s`;
  scene3d.setRoadSpeed(speed);
});

// Initial resize sync & dead zone markers
window.addEventListener('resize', () => preview.resize());
updateDeadZoneBands(DEFAULT_STEERING_CONFIG.boundaryDeadZone);
scene3d.setRoadSpeed(DEFAULT_DRIVE_CONFIG.roadSpeed);

// Start the independent Three.js render loop immediately
scene3d.start();

// Dismiss boot loading overlay once the WebGL scene starts rendering
let bootDismissed = false;
function dismissBootLoader() {
  if (bootDismissed) return;
  bootDismissed = true;
  if (el.bootLoader) {
    el.bootLoader.classList.add('is-hidden');
  }
  if (Capacitor.isNativePlatform()) {
    SplashScreen.hide().catch(() => {});
  }
}
requestAnimationFrame(() => requestAnimationFrame(dismissBootLoader));

// Release camera resources when the page/app moves to the background
document.addEventListener('visibilitychange', () => {
  if (document.hidden && (tracker.isRunning || tracker.isInitializing)) {
    tracker.stop();
  }
});

// Native Android / Capacitor integration (no-op on standard web browsers)
if (Capacitor.isNativePlatform()) {
  StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
  StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {});

  CapApp.addListener('backButton', () => {
    if (!el.tuningDrawer.hidden) {
      setTuningOpen(false);
      return;
    }
    if (tracker.isRunning || tracker.isInitializing) {
      tracker.stop();
    }
    CapApp.exitApp();
  }).catch(() => {});

  CapApp.addListener('appStateChange', ({ isActive }) => {
    if (!isActive && (tracker.isRunning || tracker.isInitializing)) {
      tracker.stop();
    }
  }).catch(() => {});
}

// Clean teardown on page unload
window.addEventListener('beforeunload', () => {
  tracker.dispose();
  scene3d.dispose();
});
