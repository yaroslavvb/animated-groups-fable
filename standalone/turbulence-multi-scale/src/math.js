/**
 * Pure float64 camera, multi-scale level bounds, UV transforms, and
 * Kolmogorov time-dilation scheduling for the multi-scale turbulence solver.
 * Zero DOM or WebGL dependencies.
 */

export const BASE_DOMAIN_H = 1.24;
export const LEVEL_RATIO = 2.0;
export const MAX_LEVELS = 21;
export const MIN_ZOOM = 1.0;
export const MAX_ZOOM = 1_000_000.0;
export const COV_MIN = 1.06;
export const TIME_BETA = 1.0;
export const CASCADE_ALPHA = 0.0;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * World-space dimensions of the camera viewport at the given aspect ratio and zoom.
 * @param {number} aspect cssW / cssH (> 0)
 * @param {number} zoom
 * @returns {{ w: number, h: number }}
 */
export function viewportWorldSize(aspect, zoom) {
  if (aspect >= 1) {
    return { w: aspect / zoom, h: 1.0 / zoom };
  }
  return { w: 1.0 / zoom, h: (1.0 / aspect) / zoom };
}

/**
 * World-space domain size of cascade level `level` (0 = coarsest full domain).
 * @param {number} level
 * @param {number} aspect
 * @returns {{ w: number, h: number }}
 */
export function levelDomainSize(level, aspect) {
  const w0 = BASE_DOMAIN_H * (aspect >= 1 ? aspect : 1.0);
  const h0 = BASE_DOMAIN_H * (aspect < 1 ? 1.0 / aspect : 1.0);
  const s = Math.pow(LEVEL_RATIO, -level);
  return { w: w0 * s, h: h0 * s };
}

/**
 * Create a default centered camera at zoom 1.
 * @returns {{ cx: number, cy: number, zoom: number }}
 */
export function createCamera() {
  return { cx: 0, cy: 0, zoom: 1.0 };
}

/**
 * Clamp zoom to [MIN_ZOOM, MAX_ZOOM] and center (cx, cy) so the viewport stays
 * inside Level 0 ([-w0/2, w0/2] x [-h0/2, h0/2]). Mutates and returns `cam`.
 * @param {{ cx: number, cy: number, zoom: number }} cam
 * @param {number} aspect
 * @returns {{ cx: number, cy: number, zoom: number }}
 */
export function clampCamera(cam, aspect) {
  cam.zoom = clamp(cam.zoom, MIN_ZOOM, MAX_ZOOM);
  const { w: w0, h: h0 } = levelDomainSize(0, aspect);
  const { w: vw, h: vh } = viewportWorldSize(aspect, cam.zoom);
  const maxCx = Math.max(0, 0.5 * (w0 - vw));
  const maxCy = Math.max(0, 0.5 * (h0 - vh));
  cam.cx = clamp(cam.cx, -maxCx, maxCx);
  cam.cy = clamp(cam.cy, -maxCy, maxCy);
  return cam;
}

/**
 * Convert CSS screen coordinates (top-left origin, Y-down) to world coordinates (Y-up).
 * @param {{ cx: number, cy: number, zoom: number }} cam
 * @param {number} sx
 * @param {number} sy
 * @param {number} cssW
 * @param {number} cssH
 * @returns {{ x: number, y: number }}
 */
export function screenToWorld(cam, sx, sy, cssW, cssH) {
  const aspect = cssW / cssH;
  const { w: vw, h: vh } = viewportWorldSize(aspect, cam.zoom);
  const nx = sx / cssW - 0.5;
  const ny = 0.5 - sy / cssH;
  return {
    x: cam.cx + nx * vw,
    y: cam.cy + ny * vh,
  };
}

/**
 * Exact inverse of screenToWorld: convert world coordinates to CSS screen coordinates.
 * @param {{ cx: number, cy: number, zoom: number }} cam
 * @param {number} wx
 * @param {number} wy
 * @param {number} cssW
 * @param {number} cssH
 * @returns {{ x: number, y: number }}
 */
export function worldToScreen(cam, wx, wy, cssW, cssH) {
  const aspect = cssW / cssH;
  const { w: vw, h: vh } = viewportWorldSize(aspect, cam.zoom);
  const nx = (wx - cam.cx) / vw;
  const ny = (wy - cam.cy) / vh;
  return {
    x: (nx + 0.5) * cssW,
    y: (0.5 - ny) * cssH,
  };
}

/**
 * Multiply camera zoom by `factor` while keeping the world point under `(sx, sy)` fixed.
 * Mutates and returns `cam`.
 * @param {{ cx: number, cy: number, zoom: number }} cam
 * @param {number} factor
 * @param {number} sx
 * @param {number} sy
 * @param {number} cssW
 * @param {number} cssH
 * @returns {{ cx: number, cy: number, zoom: number }}
 */
export function zoomAtScreenPoint(cam, factor, sx, sy, cssW, cssH) {
  const aspect = cssW / cssH;
  const anchor = screenToWorld(cam, sx, sy, cssW, cssH);
  cam.zoom = clamp(cam.zoom * factor, MIN_ZOOM, MAX_ZOOM);
  const { w: vw, h: vh } = viewportWorldSize(aspect, cam.zoom);
  const nx = sx / cssW - 0.5;
  const ny = 0.5 - sy / cssH;
  cam.cx = anchor.x - nx * vw;
  cam.cy = anchor.y - ny * vh;
  return clampCamera(cam, aspect);
}

/**
 * Pan the camera by a CSS pixel delta `(dxPx, dyPx)` (dragging right/down moves content right/down).
 * Mutates and returns `cam`.
 * @param {{ cx: number, cy: number, zoom: number }} cam
 * @param {number} dxPx
 * @param {number} dyPx
 * @param {number} cssW
 * @param {number} cssH
 * @returns {{ cx: number, cy: number, zoom: number }}
 */
export function panByScreenDelta(cam, dxPx, dyPx, cssW, cssH) {
  const aspect = cssW / cssH;
  const { w: vw, h: vh } = viewportWorldSize(aspect, cam.zoom);
  cam.cx -= (dxPx * vw) / cssW;
  cam.cy += (dyPx * vh) / cssH;
  return clampCamera(cam, aspect);
}

/**
 * Simultaneous two-finger pinch-to-zoom and pan transform.
 * Keeps the world point under the initial midpoint `(p0a, p0b)` mapped to `(p1a, p1b)` midpoint.
 * Mutates and returns `cam`.
 * @param {{ cx: number, cy: number, zoom: number }} cam
 * @param {{ x: number, y: number }} p0a
 * @param {{ x: number, y: number }} p0b
 * @param {{ x: number, y: number }} p1a
 * @param {{ x: number, y: number }} p1b
 * @param {number} cssW
 * @param {number} cssH
 * @returns {{ cx: number, cy: number, zoom: number }}
 */
export function pinchTransform(cam, p0a, p0b, p1a, p1b, cssW, cssH) {
  const m0x = 0.5 * (p0a.x + p0b.x);
  const m0y = 0.5 * (p0a.y + p0b.y);
  const m1x = 0.5 * (p1a.x + p1b.x);
  const m1y = 0.5 * (p1a.y + p1b.y);
  const worldAnchor = screenToWorld(cam, m0x, m0y, cssW, cssH);

  const d0 = Math.hypot(p0b.x - p0a.x, p0b.y - p0a.y);
  const d1 = Math.hypot(p1b.x - p1a.x, p1b.y - p1a.y);
  if (d0 > 8 && d1 > 8) {
    const scale = clamp(d1 / d0, 0.5, 2.0);
    cam.zoom = clamp(cam.zoom * scale, MIN_ZOOM, MAX_ZOOM);
  }

  const aspect = cssW / cssH;
  const { w: vw, h: vh } = viewportWorldSize(aspect, cam.zoom);
  const nx1 = m1x / cssW - 0.5;
  const ny1 = 0.5 - m1y / cssH;
  cam.cx = worldAnchor.x - nx1 * vw;
  cam.cy = worldAnchor.y - ny1 * vh;
  return clampCamera(cam, aspect);
}

/**
 * Select active display levels (lo, hi), C2 quintic blend weight, maxActive level, viewLevel, and continuous octave `cont`.
 * @param {number} zoom
 * @returns {{ lo: number, hi: number, blend: number, maxActive: number, viewLevel: number, cont: number }}
 */
export function selectDisplayLevels(zoom) {
  const cont = Math.log2((Math.max(1, zoom) * BASE_DOMAIN_H) / COV_MIN);
  const hi = Math.max(0, Math.min(MAX_LEVELS - 1, Math.floor(cont)));
  const lo = Math.max(0, hi - 1);
  let blend = 0;
  if (hi > 0) {
    const t = clamp((cont - hi) / 0.88, 0, 1);
    blend = t * t * t * (t * (t * 6 - 15) + 10);
  }
  const maxActive = Math.min(MAX_LEVELS - 1, hi + 1);
  return { lo, hi, blend, maxActive, viewLevel: hi, cont };
}

/**
 * Smoothly ramp sub-scale cascade & sharpening weight in [0, 1] as camera approaches `level`.
 * @param {number} level
 * @param {number} cont
 * @returns {number}
 */
export function computeLevelDetailWeight(level, cont) {
  if (level <= 0) return 0.0;
  const t = clamp((cont - (level - 1.1)) / 1.25, 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Snap a level's center onto integer simulation texel coordinates so panning/zooming
 * never induces sub-texel advection blur when shifting a level texture.
 * @param {number} targetCx
 * @param {number} targetCy
 * @param {number} level
 * @param {number} aspect
 * @param {number} simW
 * @param {number} simH
 * @returns {{ cx: number, cy: number, ix: number, iy: number }}
 */
export function snapLevelCenter(targetCx, targetCy, level, aspect, simW, simH) {
  if (level <= 0) {
    return { cx: 0, cy: 0, ix: 0, iy: 0 };
  }
  const { w, h } = levelDomainSize(level, aspect);
  const { w: w0, h: h0 } = levelDomainSize(0, aspect);
  const cellW = w / simW;
  const cellH = h / simH;
  const maxX = 0.5 * (w0 - w);
  const maxY = 0.5 * (h0 - h);
  const clampedX = clamp(targetCx, -maxX, maxX);
  const clampedY = clamp(targetCy, -maxY, maxY);
  const ix = Math.round(clampedX / cellW) || 0;
  const iy = Math.round(clampedY / cellH) || 0;
  return {
    cx: ix * cellW || 0,
    cy: iy * cellH || 0,
    ix,
    iy,
  };
}

/**
 * Compute affine UV mapping `parentUV = offset + scale * childUV` in float64.
 * Relative center difference is subtracted before normalizing by parent size to preserve
 * precision at deep zoom.
 * @param {{ cx: number, cy: number, w: number, h: number }} childRect
 * @param {{ cx: number, cy: number, w: number, h: number }} parentRect
 * @returns {{ offsetX: number, offsetY: number, scaleX: number, scaleY: number }}
 */
export function computeChildToParentUV(childRect, parentRect) {
  const scaleX = childRect.w / parentRect.w;
  const scaleY = childRect.h / parentRect.h;
  const offsetX = (childRect.cx - parentRect.cx) / parentRect.w + 0.5 * (1.0 - scaleX);
  const offsetY = (childRect.cy - parentRect.cy) / parentRect.h + 0.5 * (1.0 - scaleY);
  return { offsetX, offsetY, scaleX, scaleY };
}

/**
 * Compute affine UV mapping `levelUV = offset + scale * screenUV` in float64.
 * @param {{ cx: number, cy: number, zoom: number }} cam
 * @param {number} aspect
 * @param {{ cx: number, cy: number, w: number, h: number }} levelRect
 * @returns {{ offsetX: number, offsetY: number, scaleX: number, scaleY: number }}
 */
export function computeCameraToLevelUV(cam, aspect, levelRect) {
  const { w: vw, h: vh } = viewportWorldSize(aspect, cam.zoom);
  return computeChildToParentUV({ cx: cam.cx, cy: cam.cy, w: vw, h: vh }, levelRect);
}

/**
 * Compute world simulation time step for a frame, applying Kolmogorov time dilation
 * unless `mode === 'realtime'`.
 * @param {number} dtFrame
 * @param {number} zoom
 * @param {'auto' | 'realtime'} [mode]
 * @returns {number}
 */
export function computeScaleTimeStep(dtFrame, zoom, mode = 'auto') {
  const dt = clamp(dtFrame, 0.001, 0.025);
  if (mode === 'realtime') return dt;
  return dt / Math.pow(Math.max(1.0, zoom), TIME_BETA);
}

/**
 * Compute local eddy time step at `level`, clamped for solver stability.
 * @param {number} dtWorld
 * @param {number} level
 * @returns {number}
 */
export function computeEddyDt(dtWorld, level) {
  return Math.min(dtWorld * Math.pow(LEVEL_RATIO, TIME_BETA * level), 0.032);
}

/**
 * Compute coarse-to-fine subcycle schedule for levels `0..maxActive` on `frameIndex`.
 * Both displayed levels (`>= loLevel`) and the lookahead level run every frame (period 1),
 * while coarser levels step less frequently (up to period 64) with staggered phase offsets.
 * @param {number} frameIndex
 * @param {number} maxActive
 * @param {number} viewLevel
 * @param {number} [loLevel]
 * @returns {Array<{ level: number, dtMult: number }>}
 */
export function computeSubcycleSchedule(frameIndex, maxActive, viewLevel, loLevel = Math.max(0, viewLevel - 1)) {
  const schedule = [];
  const f = frameIndex | 0;
  for (let level = 0; level <= maxActive; level++) {
    const diff = loLevel - level;
    const period = level >= loLevel ? 1 : (diff >= 6 ? 64 : (1 << diff));
    const phase = (f + level * 5) % period;
    if (phase === 0) {
      schedule.push({ level, dtMult: period });
    }
  }
  return schedule;
}
