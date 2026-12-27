import {
  INDEX_FINGERTIP_LANDMARK_ID,
  LANE_ZONES,
  ZONE_BOUNDARIES,
} from './config.js';
import { HAND_CONNECTIONS } from './handTracker.js';

const FINGERTIP_IDS = new Set([4, 8, 12, 16, 20]);

/**
 * Renders the mirrored live webcam preview onto a high-DPI 2D canvas with:
 *  - Three steering zone overlays (0.00-0.35 LEFT, 0.35-0.65 CENTRE, 0.65-1.00 RIGHT)
 *  - Visible hysteresis dead-zone ribbons around 0.35 and 0.65
 *  - Pending lane-change stability-delay progress fill
 *  - Full 21-point MediaPipe hand skeleton (landmarks + connections)
 *  - Highlighted index fingertip (landmark ID 8) with live mirrored X callout
 */
export class CameraPreviewRenderer {
  constructor(canvas, video) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.video = video;
    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.resize();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = rect.width;
    this.height = rect.height;

    const targetW = Math.round(rect.width * this.dpr);
    const targetH = Math.round(rect.height * this.dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
  }

  /**
   * Draw one frame of the mirrored camera feed and tracking overlays.
   */
  render({ isCameraRunning, visionResult, steering, nowMs = performance.now() }) {
    if (this.width <= 0 || this.height <= 0) this.resize();
    const { ctx, width: w, height: h, dpr } = this;
    if (!ctx || w <= 0 || h <= 0) return;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // 1. Background fill
    ctx.fillStyle = '#0d1016';
    ctx.fillRect(0, 0, w, h);

    // 2. Compute mirrored cover crop so landmarks align 1:1 with drawn video
    const drawRect = this._drawMirroredVideo(ctx, w, h, isCameraRunning);

    // 3. Draw lane zones (0.00-0.35, 0.35-0.65, 0.65-1.00) + dead zones aligned to video crop
    this._drawZoneOverlays(ctx, w, h, drawRect, steering, isCameraRunning);

    // 4. Draw hand landmarks & connections when detected
    if (isCameraRunning && visionResult?.detected && visionResult.landmarks) {
      this._drawHandSkeleton(ctx, visionResult.landmarks, drawRect, w, h, steering, nowMs);
    } else if (isCameraRunning) {
      // Subtle unobtrusive lost-hand reminder banner at bottom of feed
      this._drawLostHandBanner(ctx, w, h, steering.currentLane);
    }

    ctx.restore();
  }

  _drawMirroredVideo(ctx, w, h, isCameraRunning) {
    const hasVideo =
      isCameraRunning &&
      this.video.readyState >= 2 &&
      this.video.videoWidth > 0 &&
      this.video.videoHeight > 0;

    if (!hasVideo) {
      return { offsetX: 0, offsetY: 0, drawW: w, drawH: h };
    }

    const vw = this.video.videoWidth;
    const vh = this.video.videoHeight;
    const videoAspect = vw / vh;
    const canvasAspect = w / h;

    let drawW;
    let drawH;
    let offsetX;
    let offsetY;

    if (videoAspect > canvasAspect) {
      // Crop sides symmetrically
      drawH = h;
      drawW = h * videoAspect;
      offsetX = (w - drawW) / 2;
      offsetY = 0;
    } else {
      // Crop top/bottom symmetrically
      drawW = w;
      drawH = w / videoAspect;
      offsetX = 0;
      offsetY = (h - drawH) / 2;
    }

    ctx.save();
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(this.video, offsetX, offsetY, drawW, drawH);
    ctx.restore();

    // Subtle vignette for crisp HUD legibility over bright rooms
    const vignette = ctx.createLinearGradient(0, 0, 0, h);
    vignette.addColorStop(0, 'rgba(9, 11, 16, 0.42)');
    vignette.addColorStop(0.24, 'rgba(9, 11, 16, 0.04)');
    vignette.addColorStop(0.76, 'rgba(9, 11, 16, 0.04)');
    vignette.addColorStop(1, 'rgba(9, 11, 16, 0.5)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);

    return { offsetX, offsetY, drawW, drawH };
  }

  _projectMirroredX(mirroredX, drawRect, canvasW) {
    // Project normalized mirrored X (0..1 of raw video frame) onto canvas X,
    // matching the cover-cropped mirrored video so overlays and landmarks align 1:1.
    return canvasW - (drawRect.offsetX + (1.0 - mirroredX) * drawRect.drawW);
  }

  _drawZoneOverlays(ctx, w, h, drawRect, steering, isCameraRunning) {
    const deadZone = steering.boundaryDeadZone ?? 0.025;
    const boundaries = [ZONE_BOUNDARIES.LEFT_END, ZONE_BOUNDARIES.RIGHT_START];
    const toCanvasX = (mx) => this._projectMirroredX(mx, drawRect, w);

    // Active / pending zone fills
    for (const zone of LANE_ZONES) {
      const rawX0 = zone.start === 0 ? 0 : toCanvasX(zone.start);
      const rawX1 = zone.end === 1 ? w : toCanvasX(zone.end);
      const x0 = Math.max(0, Math.min(w, rawX0));
      const x1 = Math.max(0, Math.min(w, rawX1));
      const zw = Math.max(0, x1 - x0);
      if (zw <= 0) continue;
      const isActive = steering.currentLane === zone.id;
      const isPending = steering.pendingLane === zone.id && steering.pendingProgress > 0;

      if (isActive) {
        ctx.fillStyle = isCameraRunning
          ? 'rgba(34, 197, 94, 0.08)'
          : 'rgba(245, 158, 11, 0.07)';
        ctx.fillRect(x0, 0, zw, h);
      }

      if (isPending) {
        ctx.fillStyle = `rgba(245, 158, 11, ${0.08 + steering.pendingProgress * 0.14})`;
        ctx.fillRect(x0, 0, zw, h);

        // Top dwell confirmation bar inside the pending zone
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(x0, 0, zw * steering.pendingProgress, 3);
      }

      // Zone label top-center
      ctx.save();
      ctx.font = '600 9.5px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = isActive
        ? isCameraRunning
          ? 'rgba(134, 239, 172, 0.96)'
          : 'rgba(252, 211, 77, 0.95)'
        : 'rgba(243, 244, 246, 0.72)';
      ctx.fillText(zone.label, x0 + zw / 2, 9);
      ctx.restore();
    }

    // Dead-zone ribbons around 0.35 and 0.65
    for (const b of boundaries) {
      const bx = toCanvasX(b);
      if (deadZone > 0) {
        const hw = deadZone * drawRect.drawW;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.055)';
        ctx.fillRect(bx - hw, 0, hw * 2, h);
      }

      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(bx, 0);
      ctx.lineTo(bx, h);
      ctx.stroke();
      ctx.restore();
    }

    // Subtle smoothed vertical tracking guide line
    if (isCameraRunning && steering.detected && steering.smoothedX !== null) {
      const sx = toCanvasX(steering.smoothedX);
      ctx.save();
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.42)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx, 24);
      ctx.lineTo(sx, h);
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawHandSkeleton(ctx, landmarks, drawRect, canvasW, canvasH, steering, nowMs) {
    const project = (lm) => {
      // Mirror horizontally to match the mirrored video display
      const mirroredX = 1.0 - lm.x;
      return {
        x: this._projectMirroredX(mirroredX, drawRect, canvasW),
        y: drawRect.offsetY + lm.y * drawRect.drawH,
      };
    };

    const points = landmarks.map(project);

    // 1. Hand connections (bones)
    ctx.save();
    ctx.strokeStyle = 'rgba(243, 244, 246, 0.72)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (const conn of HAND_CONNECTIONS) {
      const a = points[conn.start];
      const b = points[conn.end];
      if (!a || !b) continue;
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
    ctx.restore();

    // 2. Hand landmarks (21 points)
    for (let i = 0; i < points.length; i++) {
      if (i === INDEX_FINGERTIP_LANDMARK_ID) continue;
      const p = points[i];
      const isTip = FINGERTIP_IDS.has(i);

      ctx.beginPath();
      ctx.arc(p.x, p.y, isTip ? 3.5 : 2.5, 0, Math.PI * 2);
      ctx.fillStyle = isTip ? 'rgba(255, 255, 255, 0.92)' : 'rgba(134, 239, 172, 0.85)';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(10, 12, 16, 0.65)';
      ctx.stroke();
    }

    // 3. Highlighted Index Fingertip (Landmark ID 8)
    const tip = points[INDEX_FINGERTIP_LANDMARK_ID];
    if (!tip) return;

    const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.008);
    const outerRadius = 11 + pulse * 4;

    // Soft glow ring
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, outerRadius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(34, 197, 94, 0.2)';
    ctx.fill();

    // Precision outer reticle
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 9.5, 0, Math.PI * 2);
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Inner bright core
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = '#fef08a';
    ctx.fill();
    ctx.strokeStyle = '#090b10';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Compact coordinate tag next to fingertip
    const displayX = steering.smoothedX ?? steering.rawMirroredX ?? 0;
    const label = `ID 8 · ${displayX.toFixed(2)}`;
    ctx.save();
    ctx.font = '600 9.5px "JetBrains Mono", ui-monospace, monospace';
    const textW = ctx.measureText(label).width;
    const pillW = textW + 10;
    const pillH = 16;
    const pillX = Math.max(6, Math.min(canvasW - pillW - 6, tip.x - pillW / 2));
    const pillY = tip.y - 28 < 22 ? tip.y + 16 : tip.y - 28;

    ctx.fillStyle = 'rgba(11, 14, 20, 0.84)';
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(34, 197, 94, 0.65)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#f3f4f6';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, pillX + pillW / 2, pillY + pillH / 2 + 0.5);
    ctx.restore();
  }

  _drawLostHandBanner(ctx, w, h, heldLane) {
    const label = `NO HAND · HOLDING ${heldLane}`;
    ctx.save();
    ctx.font = '600 9.5px "JetBrains Mono", ui-monospace, monospace';
    const pillW = ctx.measureText(label).width + 16;
    const pillH = 22;
    const x = (w - pillW) / 2;
    const y = h - pillH - 10;

    ctx.fillStyle = 'rgba(12, 14, 20, 0.78)';
    ctx.beginPath();
    ctx.roundRect(x, y, pillW, pillH, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#fca5a5';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, w / 2, y + pillH / 2 + 0.5);
    ctx.restore();
  }
}
