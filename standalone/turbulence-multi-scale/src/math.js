/**
 * Pure float64 camera, local renormalizing frame, infinite-octave level bounds,
 * UV transforms, Kolmogorov relative time-dilation scheduling, and zoom formatting
 * for the infinite-zoom multi-scale turbulence solver.
 * Zero DOM or WebGL dependencies.
 */

export const BASE_DOMAIN_H = 1.24;
export const LEVEL_RATIO = 2.0;
export const MAX_LEVELS = 21; // legacy reference constant
export const WINDOW_SLOTS = 6;
export const MIN_ZOOM = 1.0;
export const MAX_ZOOM = 1_000_000.0; // legacy reference constant (zoom is unbounded)
export const SLIDER_MAX_LOG2_ZOOM = Math.log2(1_000_000.0);
export const COV_MIN = 1.06;
export const TIME_BETA = 1.0;
export const CASCADE_ALPHA = 0.0;

const LOG10_2 = Math.LN2 * Math.LOG10E;
const SUPERSCRIPTS = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '-': '⁻',
};

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function toSuperscript(n) {
  const str = String(n);
  let out = '';
  for (let i = 0; i < str.length; i++) {
    out += SUPERSCRIPTS[str[i]] ?? str[i];
  }
  return out;
}

// Track last synced camera snapshot per object to detect direct legacy mutations
// (e.g. `cam.zoom = 100` or `cam.cx = 0.1` without touching `log2Zoom`/`relX`).
const cameraMirror = new WeakMap();

function recordMirror(cam) {
  cameraMirror.set(cam, {
    baseOctave: cam.baseOctave,
    log2Zoom: cam.log2Zoom,
    relX: cam.relX,
    relY: cam.relY,
    zoom: cam.zoom,
    cx: cam.cx,
    cy: cam.cy,
  });
}

/**
 * Sync primary renormalizing fields `(baseOctave, log2Zoom, relX, relY)` from
 * legacy `(cx, cy, zoom)` fields. Mutates and returns `cam`.
 * @param {object} cam
 * @returns {object}
 */
export function syncCameraFromLegacy(cam) {
  const z = Number.isFinite(cam.zoom) ? Math.max(MIN_ZOOM, cam.zoom) : MIN_ZOOM;
  cam.baseOctave = 0;
  cam.log2Zoom = Math.max(0, Math.log2(z));
  cam.relX = Number.isFinite(cam.cx) ? cam.cx : 0;
  cam.relY = Number.isFinite(cam.cy) ? cam.cy : 0;
  return syncLegacyCamera(cam);
}

/**
 * Update legacy mirror fields `(zoom, cx, cy)` from `(baseOctave, log2Zoom, relX, relY)`.
 * Prevents float64 overflow by capping legacy `cam.zoom` at `Infinity` for `log2Zoom >= 1020`.
 * Mutates and returns `cam`.
 * @param {object} cam
 * @returns {object}
 */
export function syncLegacyCamera(cam) {
  if (!Number.isFinite(cam.baseOctave) || cam.baseOctave < 0) cam.baseOctave = 0;
  cam.baseOctave = Math.floor(cam.baseOctave);
  if (!Number.isFinite(cam.log2Zoom) || cam.log2Zoom < 0) cam.log2Zoom = 0;
  if (!Number.isFinite(cam.relX)) cam.relX = 0;
  if (!Number.isFinite(cam.relY)) cam.relY = 0;

  cam.zoom = cam.log2Zoom < 1020 ? Math.pow(LEVEL_RATIO, cam.log2Zoom) : Infinity;
  if (cam.baseOctave === 0) {
    cam.cx = cam.relX;
    cam.cy = cam.relY;
  } else {
    if (!Number.isFinite(cam.cx)) cam.cx = 0;
    if (!Number.isFinite(cam.cy)) cam.cy = 0;
  }
  recordMirror(cam);
  return cam;
}

function ensureCamera(cam) {
  if (typeof cam.log2Zoom !== 'number' || !Number.isFinite(cam.log2Zoom)) {
    return syncCameraFromLegacy(cam);
  }
  const prev = cameraMirror.get(cam);
  if (prev) {
    const primaryUnchanged =
      cam.baseOctave === prev.baseOctave &&
      cam.log2Zoom === prev.log2Zoom &&
      cam.relX === prev.relX &&
      cam.relY === prev.relY;
    const legacyChanged =
      cam.zoom !== prev.zoom ||
      cam.cx !== prev.cx ||
      cam.cy !== prev.cy;
    if (primaryUnchanged && legacyChanged) {
      if (cam.baseOctave === 0) {
        return syncCameraFromLegacy(cam);
      }
      // If a legacy caller forced finite zoom/cx/cy while at baseOctave > 0,
      // adopt legacy zoom if it changed while leaving baseOctave intact unless finite reset.
      if (cam.zoom !== prev.zoom && Number.isFinite(cam.zoom)) {
        cam.log2Zoom = Math.max(0, Math.log2(Math.max(MIN_ZOOM, cam.zoom)));
      }
    }
  }
  if (typeof cam.baseOctave !== 'number' || !Number.isFinite(cam.baseOctave)) cam.baseOctave = 0;
  if (typeof cam.relX !== 'number' || !Number.isFinite(cam.relX)) cam.relX = cam.cx || 0;
  if (typeof cam.relY !== 'number' || !Number.isFinite(cam.relY)) cam.relY = cam.cy || 0;
  return cam;
}

/**
 * Local domain size of the current base octave (equal to Level 0 domain in world space).
 * @param {number} aspect cssW / cssH (> 0)
 * @returns {{ w: number, h: number }}
 */
export function localDomainSize(aspect) {
  return {
    w: BASE_DOMAIN_H * (aspect >= 1 ? aspect : 1.0),
    h: BASE_DOMAIN_H * (aspect < 1 ? 1.0 / aspect : 1.0),
  };
}

/**
 * Viewport size in local `baseOctave` coordinates for `dOct = log2Zoom - baseOctave`.
 * @param {number} aspect cssW / cssH (> 0)
 * @param {number} dOct
 * @returns {{ w: number, h: number }}
 */
export function viewportLocalSize(aspect, dOct) {
  const s = Math.pow(LEVEL_RATIO, -dOct);
  if (aspect >= 1) {
    return { w: aspect * s, h: s };
  }
  return { w: s, h: (1.0 / aspect) * s };
}

/**
 * World-space dimensions of the camera viewport at the given aspect ratio and finite zoom.
 * @param {number} aspect cssW / cssH (> 0)
 * @param {number} zoom
 * @returns {{ w: number, h: number }}
 */
export function viewportWorldSize(aspect, zoom) {
  const z = Math.max(1e-300, zoom);
  if (aspect >= 1) {
    return { w: aspect / z, h: 1.0 / z };
  }
  return { w: 1.0 / z, h: (1.0 / aspect) / z };
}

/**
 * Domain size of `octave` expressed in `baseOctave` local coordinates.
 * @param {number} octave
 * @param {number} baseOctave
 * @param {number} aspect
 * @returns {{ w: number, h: number }}
 */
export function computeSlotDomainInBase(octave, baseOctave, aspect) {
  const { w, h } = localDomainSize(aspect);
  const s = Math.pow(LEVEL_RATIO, -(octave - baseOctave));
  return { w: w * s, h: h * s };
}

/**
 * World-space domain size of cascade level `level` (0 = coarsest full domain).
 * @param {number} level
 * @param {number} aspect
 * @returns {{ w: number, h: number }}
 */
export function levelDomainSize(level, aspect) {
  return computeSlotDomainInBase(level, 0, aspect);
}

/**
 * Create a default centered camera at log2Zoom = 0 (1x) in baseOctave = 0.
 * @returns {{ baseOctave: number, log2Zoom: number, relX: number, relY: number, cx: number, cy: number, zoom: number }}
 */
export function createCamera() {
  const cam = {
    baseOctave: 0,
    log2Zoom: 0,
    relX: 0,
    relY: 0,
    cx: 0,
    cy: 0,
    zoom: 1.0,
  };
  recordMirror(cam);
  return cam;
}

/**
 * Clamp `cam.log2Zoom >= 0` (unbounded above!) and clamp `(relX, relY)` to L0 bounds
 * when `cam.baseOctave === 0`. Updates legacy `zoom`, `cx`, `cy`. Mutates and returns `cam`.
 * @param {object} cam
 * @param {number} aspect
 * @returns {object}
 */
export function clampCamera(cam, aspect) {
  ensureCamera(cam);
  cam.baseOctave = Math.max(0, Math.floor(Number.isFinite(cam.baseOctave) ? cam.baseOctave : 0));
  cam.log2Zoom = Math.max(0, Number.isFinite(cam.log2Zoom) ? cam.log2Zoom : 0);
  if (!Number.isFinite(cam.relX)) cam.relX = 0;
  if (!Number.isFinite(cam.relY)) cam.relY = 0;

  if (cam.baseOctave === 0) {
    const { w: w0, h: h0 } = localDomainSize(aspect);
    const { w: vw, h: vh } = viewportLocalSize(aspect, cam.log2Zoom);
    const maxCx = Math.max(0, 0.5 * (w0 - vw));
    const maxCy = Math.max(0, 0.5 * (h0 - vh));
    cam.relX = clamp(cam.relX, -maxCx, maxCx);
    cam.relY = clamp(cam.relY, -maxCy, maxCy);
  }

  return syncLegacyCamera(cam);
}

/**
 * Convert CSS screen coordinates (top-left origin, Y-down) to local `baseOctave` coordinates (Y-up).
 * @param {object} cam
 * @param {number} sx
 * @param {number} sy
 * @param {number} cssW
 * @param {number} cssH
 * @returns {{ x: number, y: number }}
 */
export function screenToLocal(cam, sx, sy, cssW, cssH) {
  ensureCamera(cam);
  const aspect = cssW / cssH;
  const dOct = cam.log2Zoom - cam.baseOctave;
  const { w: vw, h: vh } = viewportLocalSize(aspect, dOct);
  const nx = sx / cssW - 0.5;
  const ny = 0.5 - sy / cssH;
  return {
    x: cam.relX + nx * vw,
    y: cam.relY + ny * vh,
  };
}

/**
 * Exact inverse of `screenToLocal`: convert local `baseOctave` coordinates to CSS screen coordinates.
 * @param {object} cam
 * @param {number} lx
 * @param {number} ly
 * @param {number} cssW
 * @param {number} cssH
 * @returns {{ x: number, y: number }}
 */
export function localToScreen(cam, lx, ly, cssW, cssH) {
  ensureCamera(cam);
  const aspect = cssW / cssH;
  const dOct = cam.log2Zoom - cam.baseOctave;
  const { w: vw, h: vh } = viewportLocalSize(aspect, dOct);
  const nx = (lx - cam.relX) / vw;
  const ny = (ly - cam.relY) / vh;
  return {
    x: (nx + 0.5) * cssW,
    y: (0.5 - ny) * cssH,
  };
}

/**
 * Convert CSS screen coordinates to world coordinates (when `baseOctave === 0`) or local base coordinates.
 * @param {object} cam
 * @param {number} sx
 * @param {number} sy
 * @param {number} cssW
 * @param {number} cssH
 * @returns {{ x: number, y: number }}
 */
export function screenToWorld(cam, sx, sy, cssW, cssH) {
  return screenToLocal(cam, sx, sy, cssW, cssH);
}

/**
 * Exact inverse of `screenToWorld`.
 * @param {object} cam
 * @param {number} wx
 * @param {number} wy
 * @param {number} cssW
 * @param {number} cssH
 * @returns {{ x: number, y: number }}
 */
export function worldToScreen(cam, wx, wy, cssW, cssH) {
  return localToScreen(cam, wx, wy, cssW, cssH);
}

/**
 * Shift `cam.log2Zoom` by `dLog2` while keeping the local point under `(sx, sy)` fixed.
 * Unbounded above; clamps `log2Zoom >= 0` and L0 bounds when `baseOctave === 0`.
 * Mutates and returns `cam`.
 * @param {object} cam
 * @param {number} dLog2
 * @param {number} sx
 * @param {number} sy
 * @param {number} cssW
 * @param {number} cssH
 * @returns {object}
 */
export function zoomByLog2AtScreenPoint(cam, dLog2, sx, sy, cssW, cssH) {
  ensureCamera(cam);
  const aspect = cssW / cssH;
  const anchor = screenToLocal(cam, sx, sy, cssW, cssH);
  const prevRelX = cam.relX;
  const prevRelY = cam.relY;
  cam.log2Zoom = Math.max(0, cam.log2Zoom + dLog2);
  const dOct = cam.log2Zoom - cam.baseOctave;
  const { w: vw, h: vh } = viewportLocalSize(aspect, dOct);
  const nx = sx / cssW - 0.5;
  const ny = 0.5 - sy / cssH;
  cam.relX = anchor.x - nx * vw;
  cam.relY = anchor.y - ny * vh;
  if (cam.baseOctave > 0 && cam.baseOctave < 1020) {
    const s = Math.pow(LEVEL_RATIO, -cam.baseOctave);
    cam.cx += (cam.relX - prevRelX) * s;
    cam.cy += (cam.relY - prevRelY) * s;
  }
  return clampCamera(cam, aspect);
}

/**
 * Multiply camera zoom by `factor` while keeping the point under `(sx, sy)` fixed.
 * Mutates and returns `cam`.
 * @param {object} cam
 * @param {number} factor
 * @param {number} sx
 * @param {number} sy
 * @param {number} cssW
 * @param {number} cssH
 * @returns {object}
 */
export function zoomAtScreenPoint(cam, factor, sx, sy, cssW, cssH) {
  const f = Math.max(1e-12, factor);
  return zoomByLog2AtScreenPoint(cam, Math.log2(f), sx, sy, cssW, cssH);
}

/**
 * Pan the camera by a CSS pixel delta `(dxPx, dyPx)` (dragging right/down moves content right/down).
 * Mutates and returns `cam`.
 * @param {object} cam
 * @param {number} dxPx
 * @param {number} dyPx
 * @param {number} cssW
 * @param {number} cssH
 * @returns {object}
 */
export function panByScreenDelta(cam, dxPx, dyPx, cssW, cssH) {
  ensureCamera(cam);
  const aspect = cssW / cssH;
  const dOct = cam.log2Zoom - cam.baseOctave;
  const { w: vw, h: vh } = viewportLocalSize(aspect, dOct);
  const dRelX = -(dxPx * vw) / cssW;
  const dRelY = (dyPx * vh) / cssH;
  cam.relX += dRelX;
  cam.relY += dRelY;
  if (cam.baseOctave > 0 && cam.baseOctave < 1020) {
    const s = Math.pow(LEVEL_RATIO, -cam.baseOctave);
    cam.cx += dRelX * s;
    cam.cy += dRelY * s;
  }
  return clampCamera(cam, aspect);
}

/**
 * Simultaneous two-finger pinch-to-zoom and pan transform in the local renormalizing frame.
 * Keeps the point under the initial midpoint `(p0a, p0b)` mapped to `(p1a, p1b)` midpoint.
 * Mutates and returns `cam`.
 * @param {object} cam
 * @param {{ x: number, y: number }} p0a
 * @param {{ x: number, y: number }} p0b
 * @param {{ x: number, y: number }} p1a
 * @param {{ x: number, y: number }} p1b
 * @param {number} cssW
 * @param {number} cssH
 * @returns {object}
 */
export function pinchTransform(cam, p0a, p0b, p1a, p1b, cssW, cssH) {
  ensureCamera(cam);
  const m0x = 0.5 * (p0a.x + p0b.x);
  const m0y = 0.5 * (p0a.y + p0b.y);
  const m1x = 0.5 * (p1a.x + p1b.x);
  const m1y = 0.5 * (p1a.y + p1b.y);
  const localAnchor = screenToLocal(cam, m0x, m0y, cssW, cssH);

  const d0 = Math.hypot(p0b.x - p0a.x, p0b.y - p0a.y);
  const d1 = Math.hypot(p1b.x - p1a.x, p1b.y - p1a.y);
  if (d0 > 8 && d1 > 8) {
    const scale = clamp(d1 / d0, 0.5, 2.0);
    cam.log2Zoom = Math.max(0, cam.log2Zoom + Math.log2(scale));
  }

  const aspect = cssW / cssH;
  const dOct = cam.log2Zoom - cam.baseOctave;
  const { w: vw, h: vh } = viewportLocalSize(aspect, dOct);
  const nx1 = m1x / cssW - 0.5;
  const ny1 = 0.5 - m1y / cssH;
  const prevRelX = cam.relX;
  const prevRelY = cam.relY;
  cam.relX = localAnchor.x - nx1 * vw;
  cam.relY = localAnchor.y - ny1 * vh;
  if (cam.baseOctave > 0 && cam.baseOctave < 1020) {
    const s = Math.pow(LEVEL_RATIO, -cam.baseOctave);
    cam.cx += (cam.relX - prevRelX) * s;
    cam.cy += (cam.relY - prevRelY) * s;
  }
  return clampCamera(cam, aspect);
}

/**
 * Unbounded multi-octave selection from `log2Zoom >= 0`.
 * Maintains <= 5 active ring slots `[minActive .. maxActive]` with `maxActive = hi + 2`
 * and C2 quintic blend over 0.92 of the octave.
 * @param {number} log2Zoom
 * @returns {{ lo: number, hi: number, blend: number, minActive: number, maxActive: number, baseOctave: number, viewLevel: number, cont: number }}
 */
export function selectInfiniteLevels(log2Zoom) {
  const zLog = Math.max(0, Number.isFinite(log2Zoom) ? log2Zoom : 0);
  const cont = zLog + Math.log2(BASE_DOMAIN_H / COV_MIN);
  const hi = Math.max(0, Math.floor(cont));
  const lo = Math.max(0, hi - 1);
  let blend = 0;
  if (hi > 0) {
    const t = clamp((cont - hi) / 0.22, 0, 1);
    blend = t * t * t * (t * (t * 6 - 15) + 10);
  }
  const maxActive = hi + 2;
  const minActive = Math.max(0, hi - 2);
  const baseOctave = minActive;
  return {
    lo,
    hi,
    blend,
    minActive,
    maxActive,
    baseOctave,
    viewLevel: hi,
    cont,
  };
}

/**
 * Legacy wrapper delegating to `selectInfiniteLevels(Math.log2(Math.max(1, zoom)))`.
 * @param {number} zoom
 */
export function selectDisplayLevels(zoom) {
  return selectInfiniteLevels(Math.log2(Math.max(1, Number.isFinite(zoom) ? zoom : 1)));
}

/**
 * Rebase camera and surviving slots from `cam.baseOctave` into `newBaseOctave`
 * centered at `(newBaseCenterX, newBaseCenterY)` (given in the old base frame).
 * Mutates and returns `cam`.
 * @param {object} cam
 * @param {Iterable<object> | Map<number, object>} slots
 * @param {number} newBaseOctave
 * @param {number} newBaseCenterX
 * @param {number} newBaseCenterY
 * @returns {object}
 */
export function rebaseCameraAndSlots(cam, slots, newBaseOctave, newBaseCenterX, newBaseCenterY) {
  ensureCamera(cam);
  const oldBase = cam.baseOctave;
  const targetBase = Math.max(0, Math.floor(newBaseOctave));
  const dBase = targetBase - oldBase;
  const scale = Math.pow(LEVEL_RATIO, dBase);

  cam.relX = (cam.relX - newBaseCenterX) * scale;
  cam.relY = (cam.relY - newBaseCenterY) * scale;
  cam.baseOctave = targetBase;

  if (slots) {
    const iter = slots instanceof Map ? slots.values() : slots;
    for (const slot of iter) {
      if (!slot) continue;
      if (typeof slot.cx === 'number') {
        slot.cx = (slot.cx - newBaseCenterX) * scale;
      }
      if (typeof slot.cy === 'number') {
        slot.cy = (slot.cy - newBaseCenterY) * scale;
      }
      if (typeof slot.w === 'number') slot.w *= scale;
      if (typeof slot.h === 'number') slot.h *= scale;
    }
  }

  return syncLegacyCamera(cam);
}

/**
 * Smoothly ramp sub-scale cascade & sharpening weight in [0, 1] as camera approaches `level`.
 * @param {number} level
 * @param {number} cont
 * @returns {number}
 */
export function computeLevelDetailWeight(level, cont) {
  if (level <= 0) return 0.0;
  const t = clamp((cont - (level + 0.05)) / 0.70, 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Snap a slot's center onto integer simulation texel coordinates in `baseOctave` local space
 * so panning/zooming never induces sub-texel advection blur.
 * @param {number} targetRelX
 * @param {number} targetRelY
 * @param {number} octave
 * @param {number} baseOctave
 * @param {number} aspect
 * @param {number} simW
 * @param {number} simH
 * @returns {{ cx: number, cy: number, ix: number, iy: number }}
 */
export function snapSlotCenterInBase(targetRelX, targetRelY, octave, baseOctave, aspect, simW, simH) {
  if (octave <= 0) {
    return { cx: 0, cy: 0, ix: 0, iy: 0 };
  }
  const { w, h } = computeSlotDomainInBase(octave, baseOctave, aspect);
  const cellW = w / simW;
  const cellH = h / simH;

  let clampedX = targetRelX;
  let clampedY = targetRelY;
  if (baseOctave === 0) {
    const { w: w0, h: h0 } = localDomainSize(aspect);
    const maxX = 0.5 * (w0 - w);
    const maxY = 0.5 * (h0 - h);
    clampedX = clamp(targetRelX, -maxX, maxX);
    clampedY = clamp(targetRelY, -maxY, maxY);
  }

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
 * Snap a level's center onto integer simulation texel coordinates in world (`baseOctave = 0`) space.
 * @param {number} targetCx
 * @param {number} targetCy
 * @param {number} level
 * @param {number} aspect
 * @param {number} simW
 * @param {number} simH
 * @returns {{ cx: number, cy: number, ix: number, iy: number }}
 */
export function snapLevelCenter(targetCx, targetCy, level, aspect, simW, simH) {
  return snapSlotCenterInBase(targetCx, targetCy, level, 0, aspect, simW, simH);
}

/**
 * Compute affine UV mapping `parentUV = offset + scale * childUV` in float64
 * for two rects expressed in the same `baseOctave` frame.
 * @param {{ cx: number, cy: number, w: number, h: number }} childRectInBase
 * @param {{ cx: number, cy: number, w: number, h: number }} parentRectInBase
 * @returns {{ offsetX: number, offsetY: number, scaleX: number, scaleY: number }}
 */
export function computeChildToParentUV(childRectInBase, parentRectInBase) {
  const scaleX = childRectInBase.w / parentRectInBase.w;
  const scaleY = childRectInBase.h / parentRectInBase.h;
  const offsetX = (childRectInBase.cx - parentRectInBase.cx) / parentRectInBase.w + 0.5 * (1.0 - scaleX);
  const offsetY = (childRectInBase.cy - parentRectInBase.cy) / parentRectInBase.h + 0.5 * (1.0 - scaleY);
  return { offsetX, offsetY, scaleX, scaleY };
}

/**
 * Compute affine UV mapping `slotUV = offset + scale * screenUV` in float64
 * using the camera's local `(relX, relY)` and `dOct = log2Zoom - baseOctave`.
 * @param {object} cam
 * @param {number} aspect
 * @param {{ cx: number, cy: number, w: number, h: number }} slotRectInBase
 * @returns {{ offsetX: number, offsetY: number, scaleX: number, scaleY: number }}
 */
export function computeCameraToSlotUV(cam, aspect, slotRectInBase) {
  ensureCamera(cam);
  const dOct = cam.log2Zoom - cam.baseOctave;
  const { w: vw, h: vh } = viewportLocalSize(aspect, dOct);
  return computeChildToParentUV({ cx: cam.relX, cy: cam.relY, w: vw, h: vh }, slotRectInBase);
}

/**
 * Compute affine UV mapping `levelUV = offset + scale * screenUV` in float64.
 * @param {object} cam
 * @param {number} aspect
 * @param {{ cx: number, cy: number, w: number, h: number }} levelRect
 * @returns {{ offsetX: number, offsetY: number, scaleX: number, scaleY: number }}
 */
export function computeCameraToLevelUV(cam, aspect, levelRect) {
  return computeCameraToSlotUV(cam, aspect, levelRect);
}

/**
 * Scale-invariant relative advection and Kolmogorov 2/3 eddy turnover time steps.
 * Depends ONLY on `relOctave = octave - lo` (never on absolute octave/zoom).
 * @param {number} dtFrame
 * @param {number} relOctave
 * @param {'auto' | 'realtime'} [mode='auto']
 * @returns {{ dtAdv: number, dtEddy: number }}
 */
export function computeRelativeScaleDt(dtFrame, relOctave, mode = 'auto') {
  const dt = clamp(dtFrame, 0.001, 0.025);
  const dtEddy = Math.min(dt * Math.pow(LEVEL_RATIO, (2 / 3) * relOctave), 0.032);
  if (mode === 'realtime') {
    return { dtAdv: dt, dtEddy };
  }
  const dtAdv = Math.min(dt * Math.pow(LEVEL_RATIO, -relOctave), 0.045);
  return { dtAdv, dtEddy };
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
 * Compute coarse-to-fine subcycle schedule for octaves `minActive..maxActive` on `frameIndex`.
 * Displayed octaves (`>= loLevel`) and lookahead octaves run every frame (period 1),
 * while coarser octaves step less frequently (up to period 64) with staggered phase offsets.
 * @param {number} frameIndex
 * @param {number} maxActive
 * @param {number} viewLevel
 * @param {number} [loLevel]
 * @param {number} [minActive=0]
 * @returns {Array<{ level: number, dtMult: number }>}
 */
export function computeSubcycleSchedule(
  frameIndex,
  maxActive,
  viewLevel,
  loLevel = Math.max(0, viewLevel - 1),
  minActive = 0
) {
  const schedule = [];
  const f = frameIndex | 0;
  const start = Math.max(0, minActive | 0);
  for (let level = start; level <= maxActive; level++) {
    const diff = loLevel - level;
    const period = level >= loLevel ? 1 : (diff >= 6 ? 64 : (1 << diff));
    const phase = (((f + level * 5) % period) + period) % period;
    if (phase === 0) {
      schedule.push({ level, dtMult: period });
    }
  }
  return schedule;
}

/**
 * Format unbounded `log2Zoom >= 0` as a compact zoom string with trailing `×`,
 * using Unicode superscript exponents above `10^8×` computed in log10 space
 * so it never overflows even at `log2Zoom = 10000+`.
 * @param {number} log2Zoom
 * @returns {string}
 */
export function formatInfiniteZoom(log2Zoom) {
  const zLog = Math.max(0, Number.isFinite(log2Zoom) ? log2Zoom : 0);
  const log10 = zLog * LOG10_2;

  if (log10 >= 8.0) {
    let exp = Math.floor(log10);
    let mant = Math.pow(10, log10 - exp);
    if (mant >= 9.95) {
      exp += 1;
      mant = 1.0;
    }
    return `${mant.toFixed(1)}×10${toSuperscript(exp)}×`;
  }

  const z = Math.pow(LEVEL_RATIO, zLog);
  if (z >= 1_000_000) {
    return `${(z / 1_000_000).toFixed(z >= 10_000_000 ? 0 : 1)}M×`;
  }
  if (z >= 1000) {
    return `${(z / 1000).toFixed(z >= 10000 ? 0 : 1)}k×`;
  }
  if (z >= 10) {
    return `${Math.round(z)}×`;
  }
  return `${z.toFixed(1)}×`;
}
