// weave-renderer.mjs — Multi-mode 2D/3D canvas renderer for PQRS Weaves
// Supports 'layered' (stratified & modular fan), 'z-sorted' (mitered 3D quads with side-rail borders),
// 'baseline' (authentic circular-clip crossing bridges from geodesic-weave), and 3D Exploded Relief.

import {
  GH, GE, layout, apply,
} from './pqrs-engine.mjs';

const TAU = 2 * Math.PI;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

export const PALETTES = {
  parchment: {
    name: 'Okabe Parchment',
    dark: false,
    bg: '#faf8f2',
    floor: '#f1ede2',
    rim: '#7a776d',
    ink: '#1a1a1f',
    border: '#1c1b18',
    parts: ['#0072B2', '#D55E00', '#882E72'],
    cones: ['#0072B2', '#D55E00', '#009E73', '#882E72'],
    belt: '#24303c',
    skeleton: '#c5bfb1',
    shadow: 'rgba(18, 16, 12, 0.24)',
    highlight: 'rgba(255, 255, 255, 0.30)',
  },
  islamic: {
    name: 'Moorish Cobalt & Gold',
    dark: false,
    bg: '#f5f1e6',
    floor: '#eae3d2',
    rim: '#7c6e55',
    ink: '#1c1814',
    border: '#211b14',
    parts: ['#0072B2', '#D55E00', '#882E72'],
    cones: ['#1b4f7c', '#c88c2b', '#2c6f64', '#882E72'],
    belt: '#1c2b38',
    skeleton: '#c4b89f',
    shadow: 'rgba(22, 17, 10, 0.25)',
    highlight: 'rgba(255, 250, 238, 0.32)',
  },
  celtic: {
    name: 'Celtic Slate & Ochre',
    dark: false,
    bg: '#f3efe3',
    floor: '#e7e2d3',
    rim: '#757063',
    ink: '#201e19',
    border: '#1f1d18',
    parts: ['#1d6b52', '#c85228', '#52498a'],
    cones: ['#1d6b52', '#c85228', '#c28b2c', '#52498a'],
    belt: '#23292e',
    skeleton: '#beb8a7',
    shadow: 'rgba(18, 18, 14, 0.25)',
    highlight: 'rgba(255, 255, 250, 0.28)',
  },
  obsidian: {
    name: 'Obsidian Copper',
    dark: true,
    bg: '#13151a',
    floor: '#1a1d24',
    rim: '#6f6c64',
    ink: '#ece8dc',
    border: '#0a0b0e',
    parts: ['#3897d3', '#e67e22', '#b55ea0'],
    cones: ['#3897d3', '#e67e22', '#2fb38e', '#b55ea0'],
    belt: '#e5dfc8',
    skeleton: '#373c4a',
    shadow: 'rgba(0, 0, 0, 0.56)',
    highlight: 'rgba(255, 255, 255, 0.22)',
  },
};

const rgbCache = new Map();
function hexToRgb(hex) {
  let c = rgbCache.get(hex);
  if (c) return c;
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  rgbCache.set(hex, c);
  return c;
}

const shadeCache = new Map();
function modulateHexFast(hex, zRel, shadowStrength, isDark) {
  const qz = Math.round(zRel * 8);
  const qsh = Math.round(shadowStrength * 20);
  const key = `${hex}|${qz}|${qsh}|${isDark ? 1 : 0}`;
  const cached = shadeCache.get(key);
  if (cached) return cached;

  const [r, g, b] = hexToRgb(hex);
  const strength = 0.35 + 0.65 * (qsh / 20);
  const shift = clamp((qz / 8) * 0.095 * strength, -0.26, 0.24);
  let nr, ng, nb;
  if (shift >= 0) {
    const t = isDark ? shift * 0.85 : shift;
    nr = Math.round(r + (255 - r) * t);
    ng = Math.round(g + (255 - g) * t);
    nb = Math.round(b + (255 - b) * t);
  } else {
    const t = -shift;
    const target = isDark ? 6 : 12;
    nr = Math.round(r + (target - r) * t);
    ng = Math.round(g + (target - g) * t);
    nb = Math.round(b + (target - b) * t);
  }
  const out = `rgb(${nr},${ng},${nb})`;
  if (shadeCache.size > 4096) shadeCache.clear();
  shadeCache.set(key, out);
  return out;
}

/** Clip a flat screen-space polyline/polygon strictly inside Poincaré disc r <= R_CLIP. */
function clipFlatToDisc(subSX, subSY, subZ, subW, cxPx, cyPx, scale, isClosed, R_CLIP = 0.9975) {
  const R2 = R_CLIP * R_CLIP;
  let allInside = true;
  for (let k = 0; k < subSX.length; k++) {
    const ux = (subSX[k] - cxPx) / scale;
    const uy = (subSY[k] - cyPx) / scale;
    if (ux * ux + uy * uy > R2) { allInside = false; break; }
  }
  if (allInside) {
    return [{ sx: subSX, sy: subSY, z: subZ, halfW: subW, closed: !!isClosed }];
  }

  const runs = [];
  let curSX = [], curSY = [], curZ = [], curW = [];
  const flushRun = () => {
    if (curSX.length >= 2) {
      runs.push({ sx: curSX, sy: curSY, z: curZ, halfW: curW, closed: false });
    }
    curSX = []; curSY = []; curZ = []; curW = [];
  };
  const interpPush = (k, t) => {
    curSX.push(subSX[k] + (subSX[k + 1] - subSX[k]) * t);
    curSY.push(subSY[k] + (subSY[k + 1] - subSY[k]) * t);
    if (subZ) curZ.push(subZ[k] + (subZ[k + 1] - subZ[k]) * t);
    if (subW) curW.push(subW[k] + (subW[k + 1] - subW[k]) * t);
  };

  for (let k = 0; k < subSX.length - 1; k++) {
    const u0 = (subSX[k] - cxPx) / scale, v0 = (subSY[k] - cyPx) / scale;
    const u1 = (subSX[k + 1] - cxPx) / scale, v1 = (subSY[k + 1] - cyPx) / scale;
    const du = u1 - u0, dv = v1 - v0;
    const a = du * du + dv * dv;
    const b = 2 * (u0 * du + v0 * dv);
    const c = u0 * u0 + v0 * v0 - R2;
    const in0 = c <= 0;
    const in1 = (u1 * u1 + v1 * v1 - R2) <= 0;
    if (in0 && in1) {
      if (curSX.length === 0) interpPush(k, 0);
      interpPush(k, 1);
    } else if (a > 1e-12) {
      const disc = b * b - 4 * a * c;
      if (disc > 0) {
        const sq = Math.sqrt(disc);
        const tA = clamp((-b - sq) / (2 * a), 0, 1);
        const tB = clamp((-b + sq) / (2 * a), 0, 1);
        if (in0 && !in1) {
          if (curSX.length === 0) interpPush(k, 0);
          interpPush(k, tB);
          flushRun();
        } else if (!in0 && in1) {
          interpPush(k, tA);
          interpPush(k, 1);
        } else if (tB > tA + 1e-4) {
          interpPush(k, tA);
          interpPush(k, tB);
          flushRun();
        }
      } else {
        flushRun();
      }
    } else {
      flushRun();
    }
  }
  flushRun();
  return runs;
}

function getRibbonColors(ribbon, pal) {
  if (ribbon.familyKind === 'cone') {
    return {
      fill: pal.cones[ribbon.family % pal.cones.length],
      border: pal.border,
    };
  }
  if (ribbon.familyKind === 'belt') {
    return {
      fill: pal.belt,
      border: pal.dark ? '#101218' : '#111318',
    };
  }
  if (ribbon.familyKind === 'skeleton') {
    return {
      fill: pal.skeleton,
      border: pal.skeleton,
    };
  }
  return {
    fill: pal.parts[ribbon.family % pal.parts.length],
    border: pal.border,
  };
}

function strokePolyline(ctx, pts, closed = false) {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i][0], pts[i][1]);
  }
  if (closed) ctx.closePath();
  ctx.stroke();
}

function strokeFlatArrays(ctx, xs, ys, len, closed = false) {
  if (len < 2) return;
  ctx.beginPath();
  ctx.moveTo(xs[0], ys[0]);
  for (let i = 1; i < len; i++) {
    ctx.lineTo(xs[i], ys[i]);
  }
  if (closed) ctx.closePath();
  ctx.stroke();
}

function segIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
  const rx = bx - ax;
  const ry = by - ay;
  const sx = dx - cx;
  const sy = dy - cy;
  const denom = rx * sy - ry * sx;
  if (Math.abs(denom) < 1e-6) return null;
  const qpx = cx - ax;
  const qpy = cy - ay;
  const t = (qpx * sy - qpy * sx) / denom;
  const u = (qpx * ry - qpy * rx) / denom;
  if (t > 0.01 && t < 0.99 && u > 0.01 && u < 0.99) {
    const lenR = Math.hypot(rx, ry);
    const lenS = Math.hypot(sx, sy);
    if (lenR < 1e-3 || lenS < 1e-3) return null;
    const sinAng = Math.abs(denom) / (lenR * lenS);
    if (sinAng < 0.16) return null;
    return { x: ax + t * rx, y: ay + t * ry, t, u, cross: denom };
  }
  return null;
}

function sliceBridgePolyline(pts, segIdx, t, halfLenPx) {
  const n = pts.length;
  const ax = pts[segIdx][0], ay = pts[segIdx][1];
  const bx = pts[segIdx + 1][0], by = pts[segIdx + 1][1];
  const ix = ax + t * (bx - ax);
  const iy = ay + t * (by - ay);

  const back = [];
  let rem = halfLenPx;
  let cx = ix, cy = iy;
  for (let i = segIdx; i >= 0 && rem > 0; i--) {
    const px = pts[i][0], py = pts[i][1];
    const d = Math.hypot(cx - px, cy - py);
    if (d >= rem) {
      const f = rem / Math.max(1e-6, d);
      back.push([cx + f * (px - cx), cy + f * (py - cy)]);
      rem = 0;
    } else {
      back.push([px, py]);
      rem -= d;
      cx = px;
      cy = py;
    }
  }
  back.reverse();

  const fwd = [];
  rem = halfLenPx;
  cx = ix;
  cy = iy;
  for (let i = segIdx + 1; i < n && rem > 0; i++) {
    const px = pts[i][0], py = pts[i][1];
    const d = Math.hypot(px - cx, py - cy);
    if (d >= rem) {
      const f = rem / Math.max(1e-6, d);
      fwd.push([cx + f * (px - cx), cy + f * (py - cy)]);
      rem = 0;
    } else {
      fwd.push([px, py]);
      rem -= d;
      cx = px;
      cy = py;
    }
  }
  return [...back, [ix, iy], ...fwd];
}

/**
 * Render a weave scene onto a 2D canvas context.
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} scene - output of buildWeaveScene()
 * @param {object} opts
 */
export function renderWeaveScene(ctx, scene, opts = {}) {
  if (!ctx || !scene) return;
  const {
    width = 600,
    height = 600,
    dpr = 1,
    camera = { zoom: 1 },
    projectWorldPoint,
    palette = 'parchment',
    ribbonWidth = 9,
    shadowStrength = 0.55,
    tiltDeg = 0,
    zSpacing = 18,
    showOverlay = true,
    wState = null,
    tiles = [],
    quick = false,
    statsOut = null,
  } = opts;

  const pal = PALETTES[palette] || PALETTES.parchment;
  const isH = scene.kind === 'H';
  const zoom = camera?.zoom || 1;
  const minDim = Math.max(1, Math.min(width, height));
  const radiusPx = isH ? 0.46 * minDim : (0.46 * minDim) / 2.2;
  const scale = zoom * radiusPx;
  const cxPx = width * 0.5;
  const cyPx = height * 0.5;

  const baseRibbonW = clamp(Number(ribbonWidth) || 9, 2.5, 22);
  const shStr = clamp(Number(shadowStrength) ?? 0.55, 0, 1);
  const ignoreTilt = scene.solutionId === 'voronoi-chainmail' && scene.kind !== 'E';
  const tiltClamped = ignoreTilt ? 0 : clamp(Number(tiltDeg) || 0, 0, 55);
  const tiltRad = (tiltClamped * Math.PI) / 180;
  const cosTilt = Math.cos(tiltRad);
  const sinTilt = Math.sin(tiltRad);

  const ribbons = scene.ribbons || [];
  const margin = 90;

  // Compute scene Z bounds so multi-tier scenes normalize & center cleanly in 3D relief
  let minSceneZ = Infinity, maxSceneZ = -Infinity;
  for (let i = 0; i < ribbons.length; i++) {
    const zs = ribbons[i].zs;
    if (zs && zs.length) {
      for (let k = 0; k < zs.length; k++) {
        if (zs[k] < minSceneZ) minSceneZ = zs[k];
        if (zs[k] > maxSceneZ) maxSceneZ = zs[k];
      }
    } else if (Number.isFinite(ribbons[i].layerIndex)) {
      minSceneZ = Math.min(minSceneZ, ribbons[i].layerIndex);
      maxSceneZ = Math.max(maxSceneZ, ribbons[i].layerIndex);
    }
  }
  if (!Number.isFinite(minSceneZ)) {
    minSceneZ = 0;
    maxSceneZ = 0;
  }
  const zSpan = Math.max(0, maxSceneZ - minSceneZ);
  const zMid = 0.5 * (minSceneZ + maxSceneZ);
  const rawZSpacing = Number.isFinite(Number(zSpacing)) ? Number(zSpacing) : 18;
  const effZSpacing = rawZSpacing * Math.min(1, 2.8 / Math.max(2.8, zSpan));
  const baseZScale = effZSpacing * (minDim / 620);

  const localScaleAt = (sx, sy) => {
    if (!isH) return clamp(zoom * 0.85, 0.45, 1.8);
    const nx = (sx - cxPx) / scale;
    const ny = (sy - cyPx) / scale;
    const r2 = nx * nx + ny * ny;
    const conf = clamp(1 - r2, 0.10, 1);
    return clamp(conf * Math.sqrt(zoom), 0.18, 1.45);
  };

  const zScaleAt = (sx, sy) => {
    if (!isH) return baseZScale;
    const nx = (sx - cxPx) / scale;
    const ny = (sy - cyPx) / scale;
    const r2 = nx * nx + ny * ny;
    const conf = Math.pow(Math.max(0, 1 - r2), 1.15);
    return baseZScale * conf;
  };

  const project3D = (sx, sy, z) => {
    if (tiltClamped <= 0.001) {
      return [sx, sy, z];
    }
    const dy = sy - cyPx;
    const zCentered = z - zMid;
    const zPxScale = zScaleAt(sx, sy);
    const sy3 = cyPx + dy * cosTilt - zCentered * zPxScale * sinTilt;
    const zEye = dy * sinTilt + zCentered * zPxScale * cosTilt;
    return [sx, sy3, zEye];
  };

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, width, height);

  // Poincaré disc clip (tilt = 0) or tilted elliptical reference disc (tilt > 0)
  if (isH) {
    if (tiltClamped <= 0.001) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cxPx, cyPx, scale, 0, TAU);
      ctx.fillStyle = pal.floor;
      ctx.fill();
      ctx.clip();
    } else {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(cxPx, cyPx, scale, Math.max(2, scale * cosTilt), 0, 0, TAU);
      ctx.fillStyle = pal.floor;
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = pal.rim;
      ctx.globalAlpha = 0.7;
      ctx.stroke();
      ctx.restore();
    }
  } else if (tiltClamped > 0.001) {
    // Subtle tilted reference grid line / horizon band in Euclidean 3D relief
    ctx.save();
    ctx.strokeStyle = pal.rim;
    ctx.globalAlpha = 0.18;
    ctx.lineWidth = 1;
    const span = Math.min(width, height) * 0.46;
    ctx.strokeRect(cxPx - span, cyPx - span * cosTilt, span * 2, span * 2 * cosTilt);
    ctx.restore();
  }

  const effectiveMode =
    scene.mode === 'baseline'
      ? 'baseline'
      : tiltClamped > 0.001
        ? (scene.mode === 'layered' ? 'layered-3d' : 'z-sorted')
        : scene.mode || 'layered';

  const anchorScaleAt = (r, xs, ys = null) => {
    if (r.centerPt) {
      const [csx, csy] = projectWorldPoint(r.centerPt);
      return localScaleAt(csx, csy);
    }
    let bestD2 = Infinity;
    let bestX = ys ? xs[0] : xs[0][0];
    let bestY = ys ? ys[0] : xs[0][1];
    for (let k = 0; k < xs.length; k++) {
      const px = ys ? xs[k] : xs[k][0];
      const py = ys ? ys[k] : xs[k][1];
      const dx = px - cxPx;
      const dy = py - cyPx;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestX = px;
        bestY = py;
      }
    }
    return localScaleAt(bestX, bestY);
  };

  const zGround = Math.min(minSceneZ - 0.35, zMid - 1.2);
  const effQuick = quick && scene.solutionId !== 'voronoi-chainmail';
  let renderedRibbons = 0;
  let renderedQuads = 0;

  // ---- MODE 1: LAYERED (2D, tilt === 0, zero circular clip hacks) ----
  if (effectiveMode === 'layered') {
    const groups = new Map();
    const minLen = effQuick ? 4 : 3;
    const minW = effQuick ? 0.9 : 0.75;
    for (let i = 0; i < ribbons.length; i++) {
      const r = ribbons[i];
      if ((r.widthScale ?? 1) <= 0.02 || !r.pts || r.pts.length < 2) continue;

      const sPts = new Array(r.pts.length);
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      let lenPx = 0;
      for (let k = 0; k < r.pts.length; k++) {
        const [sx, sy] = projectWorldPoint(r.pts[k]);
        sPts[k] = [sx, sy];
        if (sx < minX) minX = sx;
        if (sx > maxX) maxX = sx;
        if (sy < minY) minY = sy;
        if (sy > maxY) maxY = sy;
        if (k > 0) lenPx += Math.hypot(sx - sPts[k - 1][0], sy - sPts[k - 1][1]);
      }
      if (maxX < -margin || minX > width + margin || maxY < -margin || minY > height + margin) continue;
      if (lenPx < minLen) continue;

      const scaleW = anchorScaleAt(r, sPts);
      const w = (r.familyKind === 'skeleton' ? 1.6 : baseRibbonW * (r.widthScale ?? 1) * scaleW);
      if (w < minW) continue;

      const li = r.layerIndex ?? 0;
      let arr = groups.get(li);
      if (!arr) { arr = []; groups.set(li, arr); }
      arr.push({ ribbon: r, pts: sPts, width: w });
    }

    const layerKeys = Array.from(groups.keys()).sort((a, b) => a - b);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    let lastAlpha = -1;
    const setAlpha = (a) => {
      if (Math.abs(a - lastAlpha) > 1e-3) {
        ctx.globalAlpha = a;
        lastAlpha = a;
      }
    };

    for (let liIdx = 0; liIdx < layerKeys.length; liIdx++) {
      const layerKey = layerKeys[liIdx];
      const items = groups.get(layerKey);
      const depthIdx = liIdx;

      for (let j = 0; j < items.length; j++) {
        const item = items[j];
        const { ribbon, pts, width: w } = item;
        const { fill, border } = getRibbonColors(ribbon, pal);
        const ws = ribbon.widthScale ?? 1;
        const alpha = ws < 0.75 ? clamp(ws * 1.35, 0.12, 1) : 1;
        renderedRibbons++;

        if (ribbon.familyKind === 'skeleton') {
          ctx.strokeStyle = fill;
          ctx.lineWidth = Math.max(1, w);
          setAlpha(0.55);
          strokePolyline(ctx, pts, !!ribbon.closed);
          continue;
        }

        const borderW = clamp(w * 0.16, 0.9, 2.2);

        // 1. Soft drop shadow stroke offset slightly in (dx, dy)
        if (shStr > 0.02 && !(effQuick && w < 2.0)) {
          const off = (1.1 + depthIdx * 0.45) * shStr;
          const dxOff = off * 0.8;
          const dyOff = off * 1.25;
          ctx.strokeStyle = pal.shadow;
          ctx.lineWidth = w + borderW * 2.2;
          setAlpha(alpha * (0.45 + 0.4 * shStr));
          ctx.beginPath();
          ctx.moveTo(pts[0][0] + dxOff, pts[0][1] + dyOff);
          for (let k = 1; k < pts.length; k++) {
            ctx.lineTo(pts[k][0] + dxOff, pts[k][1] + dyOff);
          }
          if (ribbon.closed) ctx.closePath();
          ctx.stroke();
        }

        // 2. Crisp dark border stroke
        setAlpha(alpha);
        ctx.strokeStyle = border;
        ctx.lineWidth = w + 2 * borderW;
        strokePolyline(ctx, pts, !!ribbon.closed);

        // 3. Colored core stroke
        ctx.strokeStyle = fill;
        ctx.lineWidth = w;
        strokePolyline(ctx, pts, !!ribbon.closed);

        // 4. Subtle silk center highlight stroke
        if (!effQuick && w >= 3.2) {
          ctx.strokeStyle = pal.highlight;
          ctx.lineWidth = Math.max(0.7, w * 0.25);
          setAlpha(alpha * 0.72);
          strokePolyline(ctx, pts, !!ribbon.closed);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  // ---- MODE 1B: LAYERED-3D (Fast depth-sorted 3D polylines for constant-z layered scenes when tiltDeg > 0) ----
  else if (effectiveMode === 'layered-3d') {
    const skelRuns = [];
    const ribbonRuns = [];
    const minLen = effQuick ? 4 : 3;
    const minW = effQuick ? 0.9 : 0.75;
    let scratchCap = 0;
    let scratchSX = null;
    let scratchSY = null;
    let maxRunN = 0;

    for (let i = 0; i < ribbons.length; i++) {
      const r = ribbons[i];
      const ws = r.widthScale ?? 1;
      if (ws <= 0.02 || !r.pts || r.pts.length < 2) continue;

      const rawN = r.pts.length;
      if (rawN > scratchCap) {
        scratchCap = Math.max(rawN, scratchCap * 2, 64);
        scratchSX = new Float64Array(scratchCap);
        scratchSY = new Float64Array(scratchCap);
      }
      const z0 = r.zs && r.zs.length > 0 ? r.zs[0] : (r.layerIndex ?? 0);

      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (let k = 0; k < rawN; k++) {
        const p = projectWorldPoint(r.pts[k]);
        const sx = p[0], sy = p[1];
        scratchSX[k] = sx;
        scratchSY[k] = sy;
        if (sx < minX) minX = sx;
        if (sx > maxX) maxX = sx;
        if (sy < minY) minY = sy;
        if (sy > maxY) maxY = sy;
      }
      const padY = margin + Math.abs(z0 - zMid) * baseZScale * sinTilt + 16;
      const minY3 = cyPx + (minY - cyPx) * cosTilt - padY;
      const maxY3 = cyPx + (maxY - cyPx) * cosTilt + padY;
      if (maxX < -margin || minX > width + margin || maxY3 < 0 || minY3 > height) continue;

      const { fill, border } = getRibbonColors(r, pal);
      const alpha = ws < 0.75 ? clamp(ws * 1.35, 0.12, 1) : 1;
      const sxSlice = scratchSX.subarray(0, rawN);
      const sySlice = scratchSY.subarray(0, rawN);
      const clippedRuns = isH
        ? clipFlatToDisc(sxSlice, sySlice, null, null, cxPx, cyPx, scale, !!r.closed)
        : [{ sx: Float64Array.from(sxSlice), sy: Float64Array.from(sySlice), closed: !!r.closed }];

      const zOffSin = (z0 - zMid) * sinTilt;
      let centerScale = -1;
      if (r.centerPt && r.familyKind !== 'skeleton') {
        const cp = projectWorldPoint(r.centerPt);
        centerScale = localScaleAt(cp[0], cp[1]);
      }

      for (let ci = 0; ci < clippedRuns.length; ci++) {
        const cr = clippedRuns[ci];
        const crSX = cr.sx;
        const crSY = cr.sy;
        const n = crSX.length;
        if (n < 2) continue;
        const y3Arr = new Float64Array(n);
        let lenPx = 0;
        let sumSy = 0;
        let bestD2 = Infinity;
        let bestX = crSX[0];
        let bestY = crSY[0];

        for (let k = 0; k < n; k++) {
          const xk = crSX[k];
          const yk = crSY[k];
          const y3 = cyPx + (yk - cyPx) * cosTilt - zOffSin * zScaleAt(xk, yk);
          y3Arr[k] = y3;
          sumSy += y3;
          if (k > 0) lenPx += Math.hypot(xk - crSX[k - 1], y3 - y3Arr[k - 1]);
          if (centerScale < 0 && r.familyKind !== 'skeleton') {
            const dxC = xk - cxPx;
            const dyC = yk - cyPx;
            const d2 = dxC * dxC + dyC * dyC;
            if (d2 < bestD2) {
              bestD2 = d2;
              bestX = xk;
              bestY = yk;
            }
          }
        }
        if (lenPx < minLen) continue;

        const w = r.familyKind === 'skeleton'
          ? 1.5
          : baseRibbonW * ws * (centerScale >= 0 ? centerScale : localScaleAt(bestX, bestY));
        if (w < minW) continue;
        if (n > maxRunN) maxRunN = n;

        const runObj = {
          sx: crSX,
          sy: crSY,
          y3: y3Arr,
          n,
          closed: cr.closed,
          z0,
          layerIndex: r.layerIndex ?? z0,
          avgSy: sumSy / n,
          w,
          fill,
          border,
          alpha,
        };
        if (r.familyKind === 'skeleton') skelRuns.push(runObj);
        else ribbonRuns.push(runObj);
      }
    }

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Skeletons on ground plane
    if (skelRuns.length) {
      ctx.strokeStyle = pal.skeleton;
      ctx.lineWidth = 1.4;
      ctx.globalAlpha = 0.5;
      for (let i = 0; i < skelRuns.length; i++) {
        const sr = skelRuns[i];
        strokeFlatArrays(ctx, sr.sx, sr.y3, sr.n, !!sr.closed);
      }
    }

    // Back-to-front sort by (layerIndex, avgSy)
    ribbonRuns.sort((a, b) => (a.layerIndex - b.layerIndex) || (a.avgSy - b.avgSy));

    // Ground-plane drop shadows (full settle only, except Voronoi Chainmail stays consistent)
    if (shStr > 0.02 && !effQuick && maxRunN > 1) {
      const shX = new Float64Array(maxRunN);
      const shY = new Float64Array(maxRunN);
      const zGroundOffSin = (zGround - zMid) * sinTilt;
      ctx.strokeStyle = pal.shadow;
      for (let i = 0; i < ribbonRuns.length; i++) {
        const rr = ribbonRuns[i];
        const n = rr.n;
        const zLift = Math.max(0, rr.z0 - zGround);
        for (let k = 0; k < n; k++) {
          const xk = rr.sx[k];
          const yk = rr.sy[k];
          const zPx = zScaleAt(xk, yk);
          shX[k] = xk + (1.6 + zLift * 0.24 * zPx) * shStr;
          shY[k] = cyPx + (yk - cyPx) * cosTilt - zGroundOffSin * zPx + (2.2 + zLift * 0.18 * zPx) * shStr;
        }
        ctx.lineWidth = rr.w * 1.1;
        ctx.globalAlpha = rr.alpha * (0.28 + 0.36 * shStr);
        strokeFlatArrays(ctx, shX, shY, n, !!rr.closed);
      }
    }

    let lastAlpha = -1;
    const setAlpha = (a) => {
      if (Math.abs(a - lastAlpha) > 1e-3) {
        ctx.globalAlpha = a;
        lastAlpha = a;
      }
    };

    for (let i = 0; i < ribbonRuns.length; i++) {
      const rr = ribbonRuns[i];
      const w = rr.w;
      const borderW = clamp(w * 0.16, 0.9, 2.2);
      renderedRibbons++;

      setAlpha(rr.alpha);
      ctx.strokeStyle = rr.border;
      ctx.lineWidth = w + 2 * borderW;
      strokeFlatArrays(ctx, rr.sx, rr.y3, rr.n, !!rr.closed);

      ctx.strokeStyle = modulateHexFast(rr.fill, rr.z0 - zMid, shStr, pal.dark);
      ctx.lineWidth = w;
      strokeFlatArrays(ctx, rr.sx, rr.y3, rr.n, !!rr.closed);

      if (!effQuick && w >= 3.2) {
        ctx.strokeStyle = pal.highlight;
        ctx.lineWidth = Math.max(0.7, w * 0.25);
        setAlpha(rr.alpha * 0.72);
        strokeFlatArrays(ctx, rr.sx, rr.y3, rr.n, !!rr.closed);
      }
    }
    ctx.globalAlpha = 1;
  }

  // ---- MODE 2: Z-SORTED (Solutions 2 & 3, 2D or 3D over/under quads) ----
  else if (effectiveMode === 'z-sorted') {
    const projectedRibbons = [];
    const subStepPx = quick ? 42 : 14;
    const maxSubSteps = quick ? 6 : 10;
    const minMaxW = quick ? 2.3 : 0.55;
    const minDecimPx = quick ? 5.8 : 0.05;

    for (let i = 0; i < ribbons.length; i++) {
      const r = ribbons[i];
      const ws = r.widthScale ?? 1;
      if (ws <= 0.02 || !r.pts || r.pts.length < 2) continue;

      const rawN = r.pts.length;
      const sxArr = new Float64Array(rawN);
      const syArr = new Float64Array(rawN);
      const zArr = new Float64Array(rawN);
      const wArr = new Float64Array(rawN);

      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      let maxW = 0;
      const flat2D = tiltClamped <= 0.001;
      let cHw = -1;
      if (r.centerPt && r.familyKind !== 'skeleton') {
        const cp = projectWorldPoint(r.centerPt);
        cHw = 0.5 * baseRibbonW * ws * localScaleAt(cp[0], cp[1]);
      }
      for (let k = 0; k < rawN; k++) {
        const p = projectWorldPoint(r.pts[k]);
        const sx = p[0], sy = p[1];
        const z = r.zs && r.zs.length > k ? r.zs[k] : (r.layerIndex ?? 0);
        const hw = cHw >= 0 ? cHw : 0.5 * baseRibbonW * ws * localScaleAt(sx, sy);
        sxArr[k] = sx;
        syArr[k] = sy;
        zArr[k] = z;
        wArr[k] = hw;
        if (hw * 2 > maxW) maxW = hw * 2;
        if (sx < minX) minX = sx;
        if (sx > maxX) maxX = sx;
        if (flat2D) {
          if (sy < minY) minY = sy;
          if (sy > maxY) maxY = sy;
        } else {
          const sy3 = cyPx + (sy - cyPx) * cosTilt - (z - zMid) * zScaleAt(sx, sy) * sinTilt;
          if (sy3 < minY) minY = sy3;
          if (sy3 > maxY) maxY = sy3;
        }
      }

      if (maxW < minMaxW) continue;
      if (maxX < -margin || minX > width + margin || maxY < -margin || minY > height + margin) continue;

      // Decimate tight clusters and subdivide long segments
      const subSX = [];
      const subSY = [];
      const subZ = [];
      const subW = [];
      let lastX = sxArr[0], lastY = syArr[0], lastZ = zArr[0], lastW = wArr[0];
      const pushV = (sx, sy, z, hw) => {
        subSX.push(sx);
        subSY.push(sy);
        subZ.push(z);
        subW.push(hw);
        lastX = sx;
        lastY = sy;
        lastZ = z;
        lastW = hw;
      };

      pushV(lastX, lastY, lastZ, lastW);
      for (let k = 1; k < rawN; k++) {
        const dx = sxArr[k] - lastX;
        const dy = syArr[k] - lastY;
        const segLen = Math.hypot(dx, dy);
        if (k < rawN - 1 && segLen < minDecimPx && (!quick || Math.abs(zArr[k] - lastZ) < 0.25)) {
          continue;
        }
        if (segLen < 0.05) continue;
        if (segLen > subStepPx) {
          const steps = Math.min(maxSubSteps, Math.ceil(segLen / subStepPx));
          const x0 = lastX, y0 = lastY, z0 = lastZ, w0 = lastW;
          const dz = zArr[k] - z0;
          const dw = wArr[k] - w0;
          for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            pushV(x0 + dx * t, y0 + dy * t, z0 + dz * t, w0 + dw * t);
          }
        } else {
          pushV(sxArr[k], syArr[k], zArr[k], wArr[k]);
        }
      }

      if (subSX.length < 2) continue;

      const { fill, border } = getRibbonColors(r, pal);
      const alpha = ws < 0.75 ? clamp(ws * 1.35, 0.12, 1) : 1;
      renderedRibbons++;

      const clippedRuns = isH
        ? clipFlatToDisc(subSX, subSY, subZ, subW, cxPx, cyPx, scale, !!r.closed)
        : [{ sx: subSX, sy: subSY, z: subZ, halfW: subW, closed: !!r.closed }];

      for (let ci = 0; ci < clippedRuns.length; ci++) {
        const cr = clippedRuns[ci];
        projectedRibbons.push({
          ribbon: r,
          closed: cr.closed,
          sx: cr.sx,
          sy: cr.sy,
          z: cr.z,
          halfW: cr.halfW,
          fill,
          border,
          alpha,
        });
      }
    }

    // Ground pass: skeletons first, then drop shadows onto ground plane when shadowStrength > 0 && !quick
    for (let ri = 0; ri < projectedRibbons.length; ri++) {
      const pr = projectedRibbons[ri];
      if (pr.ribbon.familyKind !== 'skeleton') continue;
      const n = pr.sx.length;
      const gPts = new Array(n);
      for (let k = 0; k < n; k++) {
        const [gx, gy] = project3D(pr.sx[k], pr.sy[k], pr.z[k]);
        gPts[k] = [gx, gy];
      }
      ctx.strokeStyle = pr.fill;
      ctx.lineWidth = 1.4;
      ctx.globalAlpha = 0.5;
      strokePolyline(ctx, gPts, !!pr.closed);
    }
    ctx.globalAlpha = 1;

    if (shStr > 0.02 && !quick) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = pal.shadow;
      for (let ri = 0; ri < projectedRibbons.length; ri++) {
        const pr = projectedRibbons[ri];
        if (pr.ribbon.familyKind === 'skeleton') continue;
        const n = pr.sx.length;
        const shPts = new Array(n);
        let avgHalfW = 0;
        for (let k = 0; k < n; k++) {
          const zLift = Math.max(0, pr.z[k] - zGround);
          const zPx = zScaleAt(pr.sx[k], pr.sy[k]);
          const lightOffX = (1.6 + zLift * 0.24 * zPx) * shStr;
          const lightOffY = (2.2 + zLift * 0.18 * zPx) * shStr;
          const [gx, gy] = project3D(pr.sx[k], pr.sy[k], tiltClamped > 0.001 ? zGround : pr.z[k]);
          shPts[k] = [gx + lightOffX, gy + lightOffY];
          avgHalfW += pr.halfW[k];
        }
        avgHalfW /= n;
        if (avgHalfW < 0.4) continue;
        ctx.lineWidth = avgHalfW * 2.15;
        ctx.globalAlpha = pr.alpha * (0.28 + 0.36 * shStr);
        strokePolyline(ctx, shPts, !!pr.closed);
      }
      ctx.restore();
    }

    // Build mitered quads for all non-skeleton ribbons (reuse typed scratch buffers)
    const quads = [];
    const minSegLen = quick ? 5.5 : 0.35;
    const minHalfW = quick ? 1.15 : 0.4;
    let zCap = 0;
    let px = null, py = null, zEye = null, Lx = null, Ly = null, Rx = null, Ry = null;

    for (let ri = 0; ri < projectedRibbons.length; ri++) {
      const pr = projectedRibbons[ri];
      if (pr.ribbon.familyKind === 'skeleton') continue;

      const n = pr.sx.length;
      if (n > zCap) {
        zCap = Math.max(n, zCap * 2, 64);
        px = new Float64Array(zCap);
        py = new Float64Array(zCap);
        zEye = new Float64Array(zCap);
        Lx = new Float64Array(zCap);
        Ly = new Float64Array(zCap);
        Rx = new Float64Array(zCap);
        Ry = new Float64Array(zCap);
      }
      if (tiltClamped <= 0.001) {
        for (let k = 0; k < n; k++) {
          px[k] = pr.sx[k];
          py[k] = pr.sy[k];
          zEye[k] = pr.z[k];
        }
      } else {
        for (let k = 0; k < n; k++) {
          const xk = pr.sx[k];
          const yk = pr.sy[k];
          const zc = pr.z[k] - zMid;
          const zs = zScaleAt(xk, yk);
          const dy = yk - cyPx;
          px[k] = xk;
          py[k] = cyPx + dy * cosTilt - zc * zs * sinTilt;
          zEye[k] = dy * sinTilt + zc * zs * cosTilt;
        }
      }

      const isClosed = !!pr.closed;
      const closedMatch = isClosed && n > 2 && Math.hypot(px[0] - px[n - 1], py[0] - py[n - 1]) < 1.0;
      const vCount = closedMatch ? n - 1 : n;
      if (vCount < 2) continue;

      for (let k = 0; k < vCount; k++) {
        const hasPrev = isClosed || k > 0;
        const hasNext = isClosed || k < vCount - 1;
        const kPrev = (k - 1 + vCount) % vCount;
        const kNext = (k + 1) % vCount;

        let txPrev = 0, tyPrev = 0;
        if (hasPrev) {
          const dx = px[k] - px[kPrev];
          const dy = py[k] - py[kPrev];
          const d = Math.hypot(dx, dy);
          if (d > 1e-6) { txPrev = dx / d; tyPrev = dy / d; }
        }
        let txNext = 0, tyNext = 0;
        if (hasNext) {
          const dx = px[kNext] - px[k];
          const dy = py[kNext] - py[k];
          const d = Math.hypot(dx, dy);
          if (d > 1e-6) { txNext = dx / d; tyNext = dy / d; }
        }

        let tx, ty;
        if (hasPrev && hasNext) {
          tx = txPrev + txNext;
          ty = tyPrev + tyNext;
          const len = Math.hypot(tx, ty);
          if (len > 1e-4) {
            tx /= len;
            ty /= len;
          } else {
            tx = txNext || txPrev;
            ty = tyNext || tyPrev;
          }
        } else if (hasNext) {
          tx = txNext;
          ty = tyNext;
        } else {
          tx = txPrev;
          ty = tyPrev;
        }

        const nx = -ty;
        const ny = tx;
        let miterScale = 1;
        if (hasPrev && hasNext && (txNext !== 0 || tyNext !== 0)) {
          const dot = nx * (-tyNext) + ny * txNext;
          miterScale = clamp(1 / Math.max(0.42, dot), 1, 1.75);
        }

        const hw = pr.halfW[k] * miterScale;
        Lx[k] = px[k] + nx * hw;
        Ly[k] = py[k] + ny * hw;
        Rx[k] = px[k] - nx * hw;
        Ry[k] = py[k] - ny * hw;
      }

      const segCount = isClosed ? vCount : vCount - 1;
      for (let k = 0; k < segCount; k++) {
        const k1 = (k + 1) % vCount;
        const dx = px[k1] - px[k];
        const dy = py[k1] - py[k];
        const segLen = Math.hypot(dx, dy);
        if (segLen < minSegLen) continue;

        const avgHalfW = 0.5 * (pr.halfW[k] + pr.halfW[k1]);
        if (avgHalfW < minHalfW) continue;

        const ux = dx / segLen;
        const uy = dy / segLen;
        const ext0 = isClosed || k > 0 ? 0.35 : 0;
        const ext1 = isClosed || k < segCount - 1 ? 0.35 : 0;

        quads.push({
          l0x: Lx[k] - ux * ext0,
          l0y: Ly[k] - uy * ext0,
          r0x: Rx[k] - ux * ext0,
          r0y: Ry[k] - uy * ext0,
          r1x: Rx[k1] + ux * ext1,
          r1y: Ry[k1] + uy * ext1,
          l1x: Lx[k1] + ux * ext1,
          l1y: Ly[k1] + uy * ext1,
          zEye: 0.5 * (zEye[k] + zEye[k1]),
          z: 0.5 * (pr.z[k] + pr.z[k1]),
          avgHalfW,
          fillHex: pr.fill,
          border: pr.border,
          borderW: clamp(avgHalfW * 0.30, 0.85, 2.1),
          alpha: pr.alpha,
          ri,
        });
      }
    }

    // Strict back-to-front painter's sort by zEye (which equals z when tiltDeg === 0)
    quads.sort((a, b) => (a.zEye - b.zEye) || (a.ri - b.ri));
    renderedQuads = quads.length;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    let lastAlpha = -1;
    let lastFill = '';
    let lastStroke = '';
    let lastLineW = -1;

    for (let i = 0; i < quads.length; i++) {
      const q = quads[i];
      if (Math.abs(q.alpha - lastAlpha) > 1e-3) {
        ctx.globalAlpha = q.alpha;
        lastAlpha = q.alpha;
      }
      const fillCol = modulateHexFast(q.fillHex, q.z - zMid, shStr, pal.dark);
      if (fillCol !== lastFill) {
        ctx.fillStyle = fillCol;
        lastFill = fillCol;
      }
      ctx.beginPath();
      ctx.moveTo(q.l0x, q.l0y);
      ctx.lineTo(q.r0x, q.r0y);
      ctx.lineTo(q.r1x, q.r1y);
      ctx.lineTo(q.l1x, q.l1y);
      ctx.closePath();
      ctx.fill();

      // Side-rail border lines ONLY (skip on thin quads during quick interactive frames)
      if (!(quick && q.avgHalfW < 1.8)) {
        if (q.border !== lastStroke) {
          ctx.strokeStyle = q.border;
          lastStroke = q.border;
        }
        if (Math.abs(q.borderW - lastLineW) > 0.04) {
          ctx.lineWidth = q.borderW;
          lastLineW = q.borderW;
        }
        ctx.beginPath();
        ctx.moveTo(q.l0x, q.l0y);
        ctx.lineTo(q.l1x, q.l1y);
        ctx.moveTo(q.r0x, q.r0y);
        ctx.lineTo(q.r1x, q.r1y);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  // ---- MODE 3: BASELINE (Original Geodesic Weave circular-clip crossing bridges) ----
  else {
    const strands = [];
    for (let i = 0; i < ribbons.length; i++) {
      const r = ribbons[i];
      if (!r.pts || r.pts.length < 2) continue;
      const sPts = new Array(r.pts.length);
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      let lenPx = 0;
      for (let k = 0; k < r.pts.length; k++) {
        const [sx, sy] = projectWorldPoint(r.pts[k]);
        const [sx3, sy3] = project3D(sx, sy, 0);
        sPts[k] = [sx3, sy3];
        if (sx3 < minX) minX = sx3;
        if (sx3 > maxX) maxX = sx3;
        if (sy3 < minY) minY = sy3;
        if (sy3 > maxY) maxY = sy3;
        if (k > 0) lenPx += Math.hypot(sx3 - sPts[k - 1][0], sy3 - sPts[k - 1][1]);
      }
      if (maxX < -margin || minX > width + margin || maxY < -margin || minY > height + margin) continue;
      if (lenPx < 4) continue;
      const mid = sPts[sPts.length >> 1];
      const w = baseRibbonW * (r.widthScale ?? 1) * localScaleAt(mid[0], mid[1]);
      if (w < 1.1) continue;
      const { fill, border } = getRibbonColors(r, pal);
      strands.push({
        id: strands.length,
        pts: sPts,
        width: w,
        color: fill,
        border,
        kind: r.familyKind,
        fam: r.family,
      });
    }
    renderedRibbons = strands.length;

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (let i = 0; i < strands.length; i++) {
      const s = strands[i];
      const borderW = Math.max(1.2, s.width * 0.24);
      ctx.strokeStyle = s.border;
      ctx.lineWidth = s.width + borderW;
      strokePolyline(ctx, s.pts);
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      strokePolyline(ctx, s.pts);
    }

    const cellSize = 16;
    const grid = new Map();
    const insertSeg = (si, segIdx, ax, ay, bx, by) => {
      if (ax < -margin && bx < -margin) return;
      if (ax > width + margin && bx > width + margin) return;
      if (ay < -margin && by < -margin) return;
      if (ay > height + margin && by > height + margin) return;
      const x0 = Math.floor(Math.min(ax, bx) / cellSize);
      const x1 = Math.floor(Math.max(ax, bx) / cellSize);
      const y0 = Math.floor(Math.min(ay, by) / cellSize);
      const y1 = Math.floor(Math.max(ay, by) / cellSize);
      if ((x1 - x0 + 1) * (y1 - y0 + 1) > 400) return;
      for (let gx = x0; gx <= x1; gx++) {
        for (let gy = y0; gy <= y1; gy++) {
          const key = `${gx},${gy}`;
          let cell = grid.get(key);
          if (!cell) {
            cell = { gx, gy, list: [] };
            grid.set(key, cell);
          }
          if (cell.list.length < 72) cell.list.push(si, segIdx);
        }
      }
    };

    for (let si = 0; si < strands.length; si++) {
      if (strands[si].width < 1.5) continue;
      const pts = strands[si].pts;
      for (let k = 0; k < pts.length - 1; k++) {
        insertSeg(si, k, pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1]);
      }
    }

    const crossings = [];
    for (const cell of grid.values()) {
      const bucket = cell.list;
      if (bucket.length < 4) continue;
      const { gx, gy } = cell;
      for (let i = 0; i < bucket.length; i += 2) {
        const s1 = bucket[i];
        const k1 = bucket[i + 1];
        const pA = strands[s1].pts;
        const ax = pA[k1][0], ay = pA[k1][1], bx = pA[k1 + 1][0], by = pA[k1 + 1][1];
        const aMinX = Math.min(ax, bx), aMaxX = Math.max(ax, bx);
        const aMinY = Math.min(ay, by), aMaxY = Math.max(ay, by);

        for (let j = i + 2; j < bucket.length; j += 2) {
          const s2 = bucket[j];
          const k2 = bucket[j + 1];
          if (s1 === s2 && Math.abs(k1 - k2) <= 2) continue;
          const pB = strands[s2].pts;
          const cx = pB[k2][0], cy = pB[k2][1], dx = pB[k2 + 1][0], dy = pB[k2 + 1][1];
          if (Math.max(cx, dx) < aMinX || Math.min(cx, dx) > aMaxX) continue;
          if (Math.max(cy, dy) < aMinY || Math.min(cy, dy) > aMaxY) continue;

          const hit = segIntersect(ax, ay, bx, by, cx, cy, dx, dy);
          if (!hit) continue;
          if (Math.floor(hit.x / cellSize) !== gx || Math.floor(hit.y / cellSize) !== gy) continue;

          const sA = strands[s1], sB = strands[s2];
          let aOver;
          if (sA.kind === 'part' && sB.kind === 'part' && sA.fam !== sB.fam) {
            aOver = ((sA.fam - sB.fam + 3) % 3) === 1;
          } else {
            aOver = hit.cross > 0;
          }
          crossings.push({
            x: hit.x,
            y: hit.y,
            overStrand: aOver ? sA : sB,
            overSeg: aOver ? k1 : k2,
            overT: aOver ? hit.t : hit.u,
            underW: aOver ? sB.width : sA.width,
          });
        }
      }
    }

    const gapFrac = shStr;
    for (let i = 0; i < crossings.length; i++) {
      const c = crossings[i];
      const ov = c.overStrand;
      const borderW = Math.max(1.2, ov.width * 0.24);
      const gapPx = gapFrac * Math.max(3.5, ov.width * 0.55);
      const halfSpan = Math.max(c.underW, ov.width) * 0.65 + gapPx + 5;
      const bridgePts = sliceBridgePolyline(ov.pts, c.overSeg, c.overT, halfSpan);
      if (bridgePts.length < 2) continue;

      const rClip = Math.max(c.underW, ov.width) * 0.62 + gapPx + 2.5;
      ctx.save();
      ctx.beginPath();
      ctx.arc(c.x, c.y, rClip, 0, TAU);
      ctx.clip();
      ctx.lineCap = 'butt';
      ctx.lineJoin = 'round';

      if (gapFrac > 0.05) {
        ctx.strokeStyle = pal.shadow;
        ctx.lineWidth = ov.width + borderW + gapPx * 1.45;
        strokePolyline(ctx, bridgePts);
      }
      if (gapFrac > 0.02) {
        ctx.strokeStyle = pal.bg;
        ctx.lineWidth = ov.width + borderW + gapPx * 1.35;
        strokePolyline(ctx, bridgePts);
      }
      ctx.strokeStyle = ov.border;
      ctx.lineWidth = ov.width + borderW;
      strokePolyline(ctx, bridgePts);
      ctx.strokeStyle = ov.color;
      ctx.lineWidth = ov.width;
      strokePolyline(ctx, bridgePts);
      ctx.restore();
    }
  }

  // ---- Optional Orbifold Cone Corner Markers (4 Γ-equivariant shapes across all tiles) ----
  const pqrsState = wState ? (wState.baseState || wState.state || wState) : null;
  if (showOverlay && pqrsState && tiles && tiles.length) {
    const K = layout(pqrsState);
    const homePts = [K.X(0), K.X(1), K.Y(0), K.Y(1)];
    const markerZ = tiltClamped > 0.001 ? 0.35 : 0;
    const rLim2 = 0.965 * 0.965;
    const minDist2 = 3.5 * 3.5;
    const cellPx = 6;
    const grid = new Map();
    const placed = [];
    const haloStroke = pal.dark ? '#14161c' : '#ffffff';
    const coneColors = pal.cones || PALETTES.parchment.cones;

    ctx.globalAlpha = 1;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    for (let ti = 0; ti < tiles.length; ti++) {
      const M = tiles[ti].M;
      for (let slot = 0; slot < 4; slot++) {
        const feat = pqrsState.perm[slot];
        const [sx, sy] = projectWorldPoint(apply(M, homePts[slot]));
        if (isH) {
          const nx = (sx - cxPx) / scale;
          const ny = (sy - cyPx) / scale;
          if (nx * nx + ny * ny > rLim2) continue;
        }
        const mr = 5.4 * localScaleAt(sx, sy);
        if (mr < 1.35) continue;

        const [sx3, sy3] = project3D(sx, sy, markerZ);
        if (sx3 < -20 || sx3 > width + 20 || sy3 < -20 || sy3 > height + 20) continue;

        const gx = Math.floor(sx3 / cellPx);
        const gy = Math.floor(sy3 / cellPx);
        let dup = false;
        for (let dx = -1; dx <= 1 && !dup; dx++) {
          for (let dy = -1; dy <= 1 && !dup; dy++) {
            const bucketKey = (gx + dx + 8192) * 65536 + (gy + dy + 8192);
            const arr = grid.get(bucketKey);
            if (!arr) continue;
            for (let ai = 0; ai < arr.length; ai++) {
              const prev = placed[arr[ai]];
              if (prev.feat === feat) {
                const ox = sx3 - prev.x;
                const oy = sy3 - prev.y;
                if (ox * ox + oy * oy < minDist2) {
                  dup = true;
                  break;
                }
              }
            }
          }
        }
        if (dup) continue;

        const idx = placed.length;
        placed.push({ feat, x: sx3, y: sy3, mr });
        const key = (gx + 8192) * 65536 + (gy + 8192);
        let bucket = grid.get(key);
        if (!bucket) {
          bucket = [];
          grid.set(key, bucket);
        }
        bucket.push(idx);
      }
    }

    const addMarkerSubpath = (m) => {
      const x = m.x, y = m.y, mr = m.mr;
      if (m.feat === 0) {
        ctx.moveTo(x + mr * 0.92, y);
        ctx.arc(x, y, mr * 0.92, 0, TAU);
      } else if (m.feat === 1) {
        const hs = mr * 0.84;
        ctx.rect(x - hs, y - hs, hs * 2, hs * 2);
      } else if (m.feat === 2) {
        const d = mr * 1.15;
        ctx.moveTo(x, y - d);
        ctx.lineTo(x + d, y);
        ctx.lineTo(x, y + d);
        ctx.lineTo(x - d, y);
        ctx.closePath();
      } else {
        const R = mr * 1.18;
        const dx = R * 0.8660254037844386;
        const dy = R * 0.5;
        ctx.moveTo(x, y - R);
        ctx.lineTo(x + dx, y + dy);
        ctx.lineTo(x - dx, y + dy);
        ctx.closePath();
      }
    };

    // Batch tiny outer-rim markers (mr < 2.6) to eliminate ~1000 canvas draw calls per frame
    let hasSmall = false;
    for (let i = 0; i < placed.length; i++) {
      if (placed[i].mr < 2.6) { hasSmall = true; break; }
    }
    if (hasSmall) {
      ctx.beginPath();
      for (let i = 0; i < placed.length; i++) {
        if (placed[i].mr < 2.6) addMarkerSubpath(placed[i]);
      }
      ctx.strokeStyle = haloStroke;
      ctx.lineWidth = 1.55;
      ctx.stroke();

      for (let f = 0; f < 4; f++) {
        ctx.beginPath();
        let anyF = false;
        for (let i = 0; i < placed.length; i++) {
          const m = placed[i];
          if (m.mr < 2.6 && m.feat === f) { addMarkerSubpath(m); anyF = true; }
        }
        if (anyF) {
          ctx.fillStyle = coneColors[f] || pal.ink;
          ctx.fill();
        }
      }

      ctx.beginPath();
      for (let i = 0; i < placed.length; i++) {
        if (placed[i].mr < 2.6) addMarkerSubpath(placed[i]);
      }
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 0.85;
      ctx.stroke();
    }

    // Draw larger central markers individually in painter's order
    for (let i = 0; i < placed.length; i++) {
      const m = placed[i];
      if (m.mr < 2.6) continue;
      ctx.beginPath();
      addMarkerSubpath(m);
      ctx.strokeStyle = haloStroke;
      ctx.lineWidth = Math.max(1.5, m.mr * 0.36);
      ctx.stroke();

      ctx.fillStyle = coneColors[m.feat] || pal.ink;
      ctx.fill();

      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 0.85;
      ctx.stroke();
    }
  }

  // Restore Poincaré disc clip (when tilt === 0) and stroke crisp boundary rim
  if (isH && tiltClamped <= 0.001) {
    ctx.restore();
    ctx.beginPath();
    ctx.arc(cxPx, cyPx, scale, 0, TAU);
    ctx.strokeStyle = pal.rim;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  if (statsOut && typeof statsOut === 'object') {
    statsOut.ribbons = renderedRibbons;
    statsOut.quads = renderedQuads;
  }

  ctx.restore();
}
