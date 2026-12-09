// euclid-draw.js — 2D canvas renderers for projected Euclidean & Rosette charts:
// Projective disc ('proj'), Riemann sphere ('riemann'), Conformal ring ('ring'), and Log-polar strip ('logpolar').
// Supports both full 2D print rendering (collars/pebbles/rings/ripples, commas/motifs, weave/kagome,
// frieze open-band tint & dashed borders, mirrors/segs/glides, crystallographic marks, ring badges, name pills)
// and overlay-only / fluid mode over WebGL2 passes.

import { projectEuclidInto, euclidScaleAt, euclidMarkAngle } from './euclid-chart.js';
import { BAND, ROSETTE_VIEW } from './euclidean.js';
import { markShape, markRadius, marked, isRingOrder, markBadge, MARK_UNIT, MARK_FADE, MARK_BADGE_R, mirrorInk } from './marks.js';
import { edgeOf } from './sphere-draw.js';
import { subdivideE2 } from './smooth.js';

const TAU = 2 * Math.PI;
const EDGE_MIN = 0.8;
const EDGE_FLOOR = 0.2;
const PROJ_MAX_R = 18;
const RING_HALF = 8; // Math.PI * (8 / Math.PI)
const NONE = Object.freeze([]);
const DEFAULT_COMMA_ROUND_PX = 16;

const mixHex = (a, b, t) => {
  if (!/^#[0-9a-f]{6}$/i.test(a) || !/^#[0-9a-f]{6}$/i.test(b)) return a;
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (s) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
};

// Local fallbacks if caller omits roundKeep / roundOutline
const ROUND_KEEP_FALLBACK = new WeakMap();
const ROUND_SHARP = (24 * Math.PI) / 180;
const ROUND_TURN = (15 * Math.PI) / 180;

function roundKeepFallback(poly) {
  let keep = ROUND_KEEP_FALLBACK.get(poly);
  if (keep) return keep;
  const n = poly.length, X = new Float64Array(n), Y = new Float64Array(n), out = [];
  for (let i = 0; i < n; i++) { X[i] = poly[i][0]; Y[i] = poly[i][1]; }
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const a = i === 0 ? n - 1 : i - 1, b = i + 1 === n ? 0 : i + 1;
    const ux = X[i] - X[a], uy = Y[i] - Y[a], vx = X[b] - X[i], vy = Y[b] - Y[i];
    const lu = ux * ux + uy * uy, lv = vx * vx + vy * vy;
    const twice = !(lu > 1e-18) || !(lv > 1e-18);
    const t = twice ? 0 : Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy));
    if (twice || t >= ROUND_SHARP || acc + t > ROUND_TURN) { out.push(i); acc = 0; } else acc += t;
  }
  keep = out.length >= 3 ? Int16Array.from(out) : Int16Array.from({ length: n }, (_, i) => i);
  ROUND_KEEP_FALLBACK.set(poly, keep);
  return keep;
}

function roundOutlineFallback(path, xs, ys, n) {
  if (n < 3) {
    for (let i = 0; i < n; i++) { if (i) path.lineTo(xs[i], ys[i]); else path.moveTo(xs[i], ys[i]); }
    if (n > 1) path.closePath();
    return;
  }
  const mx0 = (xs[0] + xs[1]) / 2, my0 = (ys[0] + ys[1]) / 2;
  path.moveTo(mx0, my0);
  for (let i = 1; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1;
    path.quadraticCurveTo(xs[i], ys[i], (xs[i] + xs[j]) / 2, (ys[i] + ys[j]) / 2);
  }
  path.quadraticCurveTo(xs[0], ys[0], mx0, my0);
  path.closePath();
}

// Reusable scratch buffers
let scX = new Float64Array(256), scY = new Float64Array(256), scK = new Float64Array(256);
let scTh = new Float64Array(256), scR = new Float64Array(256);

function ensureScratch(n) {
  if (scX.length < n) {
    const cap = Math.max(n + 64, scX.length * 2);
    scX = new Float64Array(cap);
    scY = new Float64Array(cap);
    scK = new Float64Array(cap);
    scTh = new Float64Array(cap);
    scR = new Float64Array(cap);
  }
}

function signedArea2D(pts) {
  let a = 0;
  const m = pts.length;
  for (let i = 0; i < m; i++) {
    const p = pts[i], q = pts[(i + 1) % m];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a;
}

/**
 * Lift a 2D Euclidean point (x, y) to unit sphere S^2 in Riemann view space: [px, py, pz].
 */
function euclidToS2View(G, x, y) {
  const ax = x / G.stereoR;
  const ay = y / G.stereoR;
  const inv = 1 / (1 + ax * ax + ay * ay);
  const qx = 2 * ax * inv;
  const qy = 2 * ay * inv;
  const qz = (1 - (ax * ax + ay * ay)) * inv;
  const R = G.riemannView;
  return [
    R[0] * qx + R[1] * qy + R[2] * qz,
    R[3] * qx + R[4] * qy + R[5] * qz,
    R[6] * qx + R[7] * qy + R[8] * qz,
  ];
}

function rotS2(R, q) {
  return [
    R[0] * q[0] + R[1] * q[1] + R[2] * q[2],
    R[3] * q[0] + R[4] * q[1] + R[5] * q[2],
    R[6] * q[0] + R[7] * q[1] + R[8] * q[2],
  ];
}

/**
 * Clip an S^2 polyline (already in view space) against pz >= zCut, returning contiguous runs.
 */
function clipS2Runs(w, closed, zCut = 0) {
  const m = w.length;
  if (m < 2) return [];
  let anyIn = false, allIn = true;
  for (let i = 0; i < m; i++) {
    if (w[i][2] >= zCut) anyIn = true; else allIn = false;
  }
  if (!anyIn) return [];
  if (allIn) return [{ pts: w, closed }];

  const runs = [];
  let cur = null;
  const total = closed ? m : m - 1;
  const rXY = Math.sqrt(Math.max(0, 1 - zCut * zCut));
  const cutPt = (a, b) => {
    const t = (zCut - a[2]) / (b[2] - a[2]);
    const ix = a[0] + t * (b[0] - a[0]), iy = a[1] + t * (b[1] - a[1]);
    const l = Math.hypot(ix, iy) || 1;
    return [(ix / l) * rXY, (iy / l) * rXY, zCut];
  };
  for (let i = 0; i < total; i++) {
    const a = w[i], b = w[(i + 1) % m];
    const inA = a[2] >= zCut, inB = b[2] >= zCut;
    if (!inA && !inB) {
      if (cur) { runs.push({ pts: cur, closed: false }); cur = null; }
      continue;
    }
    if (inA && inB) {
      if (!cur) cur = [a];
      cur.push(b);
    } else if (!inA && inB) {
      cur = [cutPt(a, b), b];
    } else {
      const p1 = cutPt(a, b);
      if (!cur) cur = [a];
      cur.push(p1);
      runs.push({ pts: cur, closed: false });
      cur = null;
    }
  }
  if (cur && cur.length >= 2) {
    if (closed && runs.length > 0 && w[0][2] >= zCut) {
      const first = runs[0].pts;
      cur.pop();
      runs[0].pts = cur.concat(first);
    } else {
      runs.push({ pts: cur, closed: false });
    }
  }
  return runs;
}

/**
 * Trace a closed S^2 polygon (in view space, CCW around interior) clipped against pz >= 0 with smooth limb arcs.
 */
export function traceS2Fill(path, wCCW, G, commaStats = null) {
  const m = wCCW.length;
  if (m < 3) return false;
  let anyIn = false, allIn = true;
  let startOut = -1;
  for (let i = 0; i < m; i++) {
    if (wCCW[i][2] >= 0) anyIn = true;
    else { allIn = false; if (startOut < 0) startOut = i; }
  }
  if (!anyIn) return false;
  const { cx, cy, Rpx, W, H } = G;
  const minDim = Math.max(1, Math.min(W || (2 * cx), H || (2 * cy)));
  if (allIn) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < m; i++) {
      const px = cx + Rpx * wCCW[i][0], py = cy - Rpx * wCCW[i][1];
      if (commaStats && Number.isFinite(px) && Number.isFinite(py)) {
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
      }
      if (i === 0) path.moveTo(px, py); else path.lineTo(px, py);
    }
    if (commaStats && maxX >= minX && maxY >= minY) {
      const spanFrac = Math.max(maxX - minX, maxY - minY) / minDim;
      if (spanFrac > (commaStats.maxSpanFrac || 0)) commaStats.maxSpanFrac = spanFrac;
    }
    path.closePath();
    return true;
  }
  const cutPt = (a, b) => {
    const t = a[2] / (a[2] - b[2]);
    const ix = a[0] + t * (b[0] - a[0]), iy = a[1] + t * (b[1] - a[1]);
    const l = Math.hypot(ix, iy) || 1;
    return [ix / l, iy / l, 0];
  };
  const runs = [];
  let curRun = null;
  for (let step = 0; step < m; step++) {
    const a = wCCW[(startOut + step) % m], b = wCCW[(startOut + step + 1) % m];
    const inA = a[2] >= 0, inB = b[2] >= 0;
    if (!inA && inB) {
      const en = cutPt(a, b);
      curRun = { pts: [en, b], enAng: Math.atan2(en[1], en[0]), exAng: 0 };
    } else if (inA && inB) {
      if (curRun) curRun.pts.push(b);
    } else if (inA && !inB) {
      if (curRun) {
        const ex = cutPt(a, b);
        curRun.pts.push(ex);
        curRun.exAng = Math.atan2(ex[1], ex[0]);
        runs.push(curRun);
        curRun = null;
      }
    }
  }
  if (!runs.length) return false;

  const normAng = (a) => ((a % TAU) + TAU) % TAU;
  const events = [];
  for (let r = 0; r < runs.length; r++) {
    events.push({ kind: 'en', runIdx: r, ang: normAng(runs[r].enAng) });
    events.push({ kind: 'ex', runIdx: r, ang: normAng(runs[r].exAng) });
  }
  events.sort((a, b) => (a.ang !== b.ang ? a.ang - b.ang : a.kind === b.kind ? a.runIdx - b.runIdx : a.kind === 'ex' ? -1 : 1));

  const nEv = events.length;
  const usedEntry = new Array(runs.length).fill(false);
  const nextRun = new Array(runs.length).fill(-1);
  for (let i = 0; i < nEv; i++) {
    const ev = events[i];
    if (ev.kind !== 'ex') continue;
    const nxt = events[(i + 1) % nEv];
    if (nxt.kind === 'en' && !usedEntry[nxt.runIdx]) {
      nextRun[ev.runIdx] = nxt.runIdx;
      usedEntry[nxt.runIdx] = true;
    }
  }
  for (let i = 0; i < nEv; i++) {
    const ev = events[i];
    if (ev.kind !== 'ex' || nextRun[ev.runIdx] >= 0) continue;
    for (let off = 1; off < nEv; off++) {
      const cand = events[(i + off) % nEv];
      if (cand.kind === 'en' && !usedEntry[cand.runIdx]) {
        nextRun[ev.runIdx] = cand.runIdx;
        usedEntry[cand.runIdx] = true;
        break;
      }
    }
  }

  const visited = new Array(runs.length).fill(false);
  let drew = false;
  for (let start = 0; start < runs.length; start++) {
    if (visited[start]) continue;
    const sub = [];
    let r = start;
    while (r >= 0 && !visited[r]) {
      visited[r] = true;
      const run = runs[r];
      for (let i = 0; i < run.pts.length; i++) sub.push(run.pts[i]);
      const nr = nextRun[r];
      if (nr >= 0) {
        const a0 = run.exAng, a1 = runs[nr].enAng;
        const da = ((a1 - a0) % TAU + TAU) % TAU;
        if (da > 1e-4 && da < TAU - 1e-4) {
          const steps = Math.max(1, Math.ceil(da / 0.16));
          for (let s = 1; s < steps; s++) {
            const a = a0 + (da * s) / steps;
            sub.push([Math.cos(a), Math.sin(a), 0]);
          }
        }
      }
      r = nr;
      if (r === start) break;
    }
    if (sub.length < 3) continue;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < sub.length; i++) {
      const px = cx + Rpx * sub[i][0], py = cy - Rpx * sub[i][1];
      if (commaStats && Number.isFinite(px) && Number.isFinite(py)) {
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
      }
      if (i === 0) path.moveTo(px, py); else path.lineTo(px, py);
    }
    if (commaStats && maxX >= minX && maxY >= minY) {
      const spanFrac = Math.max(maxX - minX, maxY - minY) / minDim;
      if (spanFrac > (commaStats.maxSpanFrac || 0)) commaStats.maxSpanFrac = spanFrac;
    }
    path.closePath();
    drew = true;
  }
  return drew;
}

/**
 * Sample an infinite Euclidean line p + s * t into a closed S^2 circle in Riemann view space.
 */
function sampleLineRiemannS2(p, t, G, N = 56) {
  const tl = Math.hypot(t[0], t[1]) || 1;
  const ux = t[0] / tl, uy = t[1] / tl;
  // Closest point on line to origin
  const dot = p[0] * ux + p[1] * uy;
  const px0 = p[0] - dot * ux, py0 = p[1] - dot * uy;
  const r0 = Math.hypot(px0, py0) / G.stereoR;
  const sScale = G.stereoR * Math.sqrt(1 + r0 * r0);
  const pts = new Array(N + 1);
  const R = G.riemannView;
  const south = rotS2(R, [0, 0, -1]);
  pts[0] = south;
  for (let i = 1; i < N; i++) {
    const u = -Math.PI + (TAU * i) / N;
    const s = sScale * Math.tan(0.5 * u);
    pts[i] = euclidToS2View(G, px0 + s * ux, py0 + s * uy);
  }
  pts[N] = south;
  return pts;
}

/**
 * Compute continuous unwrapped (theta, r) arrays for a polyline centered by `rosAt` in log-polar coords.
 */
function unwrapLogPolarPts(pts, rosAt, closed) {
  const m = pts.length;
  ensureScratch(m);
  let prevTh = 0, minTh = Infinity, maxTh = -Infinity;
  for (let i = 0; i < m; i++) {
    const x = pts[i][0] - rosAt[0];
    const y = pts[i][1] - rosAt[1];
    const r = Math.max(1e-6, Math.hypot(x, y));
    let th = Math.atan2(x, y);
    if (i > 0) {
      th = prevTh + Math.atan2(Math.sin(th - prevTh), Math.cos(th - prevTh));
    }
    prevTh = th;
    scTh[i] = th;
    scR[i] = r;
    if (th < minTh) minTh = th;
    if (th > maxTh) maxTh = th;
  }
  let wraps = false;
  if (closed && m >= 3) {
    const x0 = pts[0][0] - rosAt[0], y0 = pts[0][1] - rosAt[1];
    const th0 = Math.atan2(x0, y0);
    const endTh = prevTh + Math.atan2(Math.sin(th0 - prevTh), Math.cos(th0 - prevTh));
    if (Math.abs(endTh - scTh[0]) > Math.PI) wraps = true;
  }
  return { m, minTh, maxTh, wraps };
}

/**
 * Visible integer 2πk shifts so `(th + 2πk)` overlaps `[0, W]` with `pad` pixels.
 */
function logPolarShifts(G, minTh, maxTh, pad = 36) {
  const thMin = (-pad - G.cx) / G.lpScale;
  const thMax = (G.W + pad - G.cx) / G.lpScale;
  const kMin = Math.floor((thMin - maxTh) / TAU);
  const kMax = Math.ceil((thMax - minTh) / TAU);
  return [kMin, kMax];
}

/**
 * Create a stateful projected-Euclidean 2D canvas drawer.
 */
export function createEuclidDrawer() {
  const subE2Cache = new WeakMap();
  const subE2RadCache = new WeakMap();
  const textWidths = new Map();
  const _proj = [0, 0, 0];

  const getSubE2 = (poly) => {
    let pts = subE2Cache.get(poly);
    if (!pts) { pts = subdivideE2(poly).pts; subE2Cache.set(poly, pts); }
    return pts;
  };
  const getSubE2Rad = (sp) => {
    let r = subE2RadCache.get(sp);
    if (r === undefined) {
      r = 0;
      for (let i = 0; i < sp.length; i++) {
        const d = Math.hypot(sp[i][0], sp[i][1]);
        if (d > r) r = d;
      }
      subE2RadCache.set(sp, r);
    }
    return r;
  };

  return function drawEuclidProjected(ctx, opts) {
    const o = opts || {};
    const G = o.euclidGeom;
    if (!G || G.chartId === 0) return { markStats: o.markStats || { n: {}, big: {}, dots: 0 }, commaStats: o.commaStats || { round: 0, plain: 0, sizes: [] } };

    const chartId = G.chartId; // 1: proj, 2: riemann, 3: ring, 4: logpolar
    const W = o.W ?? G.W, H = o.H ?? G.H;
    const cx = o.cx ?? G.cx, cy = o.cy ?? G.cy, Rpx = o.Rpx ?? G.Rpx;
    const dark = !!o.dark;
    const ground = o.ground || (dark ? '#172220' : '#f3faf8');
    const edge = o.edge || (dark ? '#0c1211' : '#1d1d24');
    const ink = o.ink || (dark ? '#e8e8ee' : '#22222a');
    const isFluid = !!o.isFluid;
    const overlayOnly = !!o.overlayOnly;
    const over = !!o.over;
    const marksOff = o.marksOff !== undefined ? !!o.marksOff : o.marks === false;
    const glDrewCones = !!o.glDrewCones;
    const glDrewLines = !!o.glDrewLines;
    const glDrewSegs = !!o.glDrewSegs;
    const sc = o.scene || {};
    const view = o.view || (sc && sc.view) || null;
    const colors = o.colors || NONE;
    const n = o.n !== undefined ? o.n : (colors.length && o.names ? o.names.length : (o.collar ? o.collar.length : 0));
    const selC = o.selC || (o.sel && o.sel.cones) || new Set();
    const selK = o.selK || (o.sel && o.sel.cuts) || new Set();
    const lit = o.mark || null;
    const chosen = marksOff && (selC.size > 0 || selK.size > 0 || !!(lit && lit.size));

    const conesAll = sc.cones || NONE;
    const linesAll = sc.lines || NONE;
    const segsAll = sc.segs || NONE;
    const glidesAll = sc.glides || NONE;

    const conesShown = o.conesShown || (!marksOff ? conesAll : chosen ? conesAll.filter((c) => selC.has(c.f) || !!(lit && lit.has(c.f))) : NONE);
    const linesShown = o.linesShown || (!marksOff || !linesAll.length ? linesAll : linesAll.filter((l) => selK.has(l.c)));
    const segsShown = o.segsShown !== undefined ? o.segsShown : (marksOff ? NONE : segsAll);
    const glidesShown = o.glidesShown !== undefined ? o.glidesShown : (marksOff ? NONE : glidesAll);

    let byF = o.byF;
    if (!byF) {
      byF = Array.from({ length: n }, () => []);
      for (let i = 0; i < conesAll.length; i++) {
        const c = conesAll[i];
        if (c && c.f >= 0 && c.f < n) byF[c.f].push(c);
      }
    }

    const rKeep = o.roundKeep || roundKeepFallback;
    const rOutline = o.roundOutline || roundOutlineFallback;
    const roundPx = o.COMMA_ROUND_PX || DEFAULT_COMMA_ROUND_PX;

    const markStats = o.markStats || { n: {}, big: {}, dots: 0 };
    markStats.n = {}; markStats.big = {}; markStats.dots = 0;
    const commaStats = o.commaStats || { round: 0, plain: 0, sizes: (o.commas && o.commas.size) ? Array.from(o.commas.size) : [] };
    if (!o.commaStats) commaStats.sizes = (o.commas && o.commas.size) ? Array.from(o.commas.size) : [];

    if (isFluid && o.fluidOverlaySkip) return { markStats, commaStats };

    // Rosette origin in picture coordinates (for logpolar centering: strips view translation, keeps rotation)
    let rosAt = [0, 0];
    if (chartId === 4) {
      if (sc.rosette && sc.rosette.at) {
        rosAt = sc.rosette.at;
      } else if (view && view.length >= 6 && !conesAll.length) {
        rosAt = [view[0] * 3.2 + view[1] * 3.2 + view[2], view[3] * 3.2 + view[4] * 3.2 + view[5]];
      } else if (conesAll.length && conesAll[0] && conesAll[0].p) {
        rosAt = conesAll[0].p;
      }
    }

    const RIB = o.ribbon || 0.075;
    const isDiscChart = chartId === 1 || chartId === 2;
    const fastLod = (o.lod || 0) >= 0.25;
    const levelGap = o.levelGap || 0;

    ctx.save();
    ctx.beginPath();
    if (isDiscChart) ctx.arc(cx, cy, Rpx, 0, TAU);
    else ctx.rect(0, 0, W, H);
    if (!isFluid && !overlayOnly && !over) {
      ctx.fillStyle = ground;
      ctx.fill();
    }
    ctx.clip();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // ---- 1. Frieze open-band tint (outside |y| > L/2 or BAND) ----
    const openLines = !over && !overlayOnly && linesShown && linesShown.length
      ? linesShown.filter((l) => l && l.open && l.p && l.t)
      : NONE;
    if (openLines.length) {
      ctx.fillStyle = isFluid
        ? (dark ? 'rgba(90,140,145,0.08)' : 'rgba(0,114,178,0.05)')
        : (dark ? 'rgba(90,140,145,0.11)' : 'rgba(0,114,178,0.065)');
      if (chartId === 3) {
        // Ring: tint r < rInner and r > rOuter
        const radii = [];
        for (const l of openLines) {
          const yVal = Math.abs(l.t[1]) < 1e-4 ? l.p[1] : (Math.hypot(l.p[0], l.p[1]) * (l.p[1] >= 0 ? 1 : -1));
          radii.push(G.ringMid * Math.exp(Math.max(-6, Math.min(6, yVal / G.ringKappa))));
        }
        const rInner = radii.length >= 2 ? Math.min(radii[0], radii[1]) : G.ringMid * Math.exp(-BAND / G.ringKappa);
        const rOuter = radii.length >= 2 ? Math.max(radii[0], radii[1]) : G.ringMid * Math.exp(BAND / G.ringKappa);
        const pTint = new Path2D();
        pTint.moveTo(cx + rInner, cy);
        pTint.arc(cx, cy, rInner, 0, TAU, false);
        pTint.closePath();
        pTint.moveTo(0, 0); pTint.lineTo(W, 0); pTint.lineTo(W, H); pTint.lineTo(0, H); pTint.closePath();
        pTint.moveTo(cx + rOuter, cy);
        pTint.arc(cx, cy, rOuter, 0, TAU, true);
        pTint.closePath();
        ctx.fill(pTint);
      } else if (chartId === 2) {
        // Riemann: clip spherical cap outside each open boundary to pz >= 0
        for (const l of openLines) {
          const tl = Math.hypot(l.t[0], l.t[1]) || 1;
          const ux = l.t[0] / tl, uy = l.t[1] / tl;
          const nx = -uy, ny = ux;
          const side = l.p[0] * nx + l.p[1] * ny >= 0 ? 1 : -1;
          const N = 48;
          const sPts = sampleLineRiemannS2(l.p, [side * ux, side * uy], G, N);
          // Sampled along (-uy, ux) cross (+ux, +uy): check E^2 orientation at s=0 toward +side*n
          // Tangent is side * u; normal into outward half-plane is side * n.
          // Left-hand normal of (side*u) is (-side*uy, side*ux) = side*n, so walking +side*u keeps outward half-plane on LEFT (CCW)!
          const pTint = new Path2D();
          if (traceS2Fill(pTint, sPts, G)) ctx.fill(pTint);
        }
      } else if (chartId === 1) {
        // Projective disc: trace boundary line + outer rim arc
        const pTint = new Path2D();
        const big = PROJ_MAX_R;
        let any = false;
        for (const l of openLines) {
          const tl = Math.hypot(l.t[0], l.t[1]) || 1;
          const ux = l.t[0] / tl, uy = l.t[1] / tl;
          const nx = -uy, ny = ux;
          const side = l.p[0] * nx + l.p[1] * ny >= 0 ? 1 : -1;
          const N = 36;
          for (let i = 0; i <= N; i++) {
            const s = -big + (2 * big * i) / N;
            projectEuclidInto(G, [l.p[0] + ux * s, l.p[1] + uy * s, 1], _proj);
            if (i === 0) pTint.moveTo(_proj[0], _proj[1]); else pTint.lineTo(_proj[0], _proj[1]);
          }
          for (let i = 1; i < 16; i++) {
            const u = (Math.PI * i) / 16;
            const wx = l.p[0] + ux * big * Math.cos(u) + side * nx * big * Math.sin(u);
            const wy = l.p[1] + uy * big * Math.cos(u) + side * ny * big * Math.sin(u);
            projectEuclidInto(G, [wx, wy, 1], _proj);
            pTint.lineTo(_proj[0], _proj[1]);
          }
          pTint.closePath();
          any = true;
        }
        if (any) ctx.fill(pTint);
      }
    }

    // ---- Helper: project a closed or open E^2 polygon/band into a Path2D ----
    const traceE2BandPoly = (path, ptsE2, closed = true, fillMode = false) => {
      const m = ptsE2.length;
      if (m < 2) return false;
      if (chartId === 1 || chartId === 3) {
        for (let i = 0; i < m; i++) {
          projectEuclidInto(G, ptsE2[i], _proj);
          if (i === 0) path.moveTo(_proj[0], _proj[1]); else path.lineTo(_proj[0], _proj[1]);
        }
        if (closed) path.closePath();
        return true;
      }
      if (chartId === 2) {
        let src = ptsE2;
        if (fillMode && signedArea2D(src) < 0) src = src.slice().reverse();
        const sPts = new Array(src.length);
        for (let i = 0; i < src.length; i++) sPts[i] = euclidToS2View(G, src[i][0], src[i][1]);
        if (fillMode) return traceS2Fill(path, sPts, G);
        const runs = clipS2Runs(sPts, closed, 0);
        for (const run of runs) {
          const rp = run.pts;
          if (rp.length < 2) continue;
          for (let i = 0; i < rp.length; i++) {
            const px = cx + Rpx * rp[i][0], py = cy - Rpx * rp[i][1];
            if (i === 0) path.moveTo(px, py); else path.lineTo(px, py);
          }
          if (run.closed) path.closePath();
        }
        return runs.length > 0;
      }
      // logpolar
      const { m: um, minTh, maxTh, wraps } = unwrapLogPolarPts(ptsE2, rosAt, closed);
      if (um < 2) return false;
      const [kMin, kMax] = logPolarShifts(G, minTh, maxTh, 40);
      let drew = false;
      for (let k = kMin; k <= kMax; k++) {
        const shift = TAU * k;
        if (fillMode && wraps) {
          for (let i = 0; i < um; i++) {
            const sx = G.cx + G.lpScale * (scTh[i] + shift);
            const sy = G.cy - G.lpScale * (Math.log(scR[i]) - G.lpLogCenter);
            if (i === 0) path.moveTo(sx, sy); else path.lineTo(sx, sy);
          }
          const sxLast = G.cx + G.lpScale * (scTh[um - 1] + shift);
          const sxFirst = G.cx + G.lpScale * (scTh[0] + shift);
          path.lineTo(sxLast, H + 24);
          path.lineTo(sxFirst, H + 24);
          path.closePath();
        } else {
          for (let i = 0; i < um; i++) {
            const sx = G.cx + G.lpScale * (scTh[i] + shift);
            const sy = G.cy - G.lpScale * (Math.log(scR[i]) - G.lpLogCenter);
            if (i === 0) path.moveTo(sx, sy); else path.lineTo(sx, sy);
          }
          if (closed && !wraps) path.closePath();
        }
        drew = true;
      }
      return drew;
    };

    const buildLineBandE2 = (l, half) => {
      if (l.a && l.b) {
        const dx = l.b[0] - l.a[0], dy = l.b[1] - l.a[1], dl = Math.hypot(dx, dy) || 1;
        const ux = dx / dl, uy = dy / dl, nx = -uy, ny = ux;
        const N = 12;
        const pts = [];
        for (let i = 0; i <= N; i++) {
          const t = i / N;
          pts.push([l.a[0] + dx * t - nx * half, l.a[1] + dy * t - ny * half, 1]);
        }
        for (let i = N; i >= 0; i--) {
          const t = i / N;
          pts.push([l.a[0] + dx * t + nx * half, l.a[1] + dy * t + ny * half, 1]);
        }
        return pts;
      }
      const tl = Math.hypot(l.t[0], l.t[1]) || 1;
      const ux = l.t[0] / tl, uy = l.t[1] / tl, nx = -uy, ny = ux;
      if (chartId === 3) {
        // Ring: horizontal lines wrap modulo 16 in x
        const pts = [];
        if (Math.abs(uy) < 1e-4) {
          const y0 = l.p[1], N = 72;
          for (let i = 0; i <= N; i++) {
            const x = -RING_HALF + (2 * RING_HALF * i) / N;
            pts.push([x, y0 - half, 1]);
          }
          for (let i = N; i >= 0; i--) {
            const x = -RING_HALF + (2 * RING_HALF * i) / N;
            pts.push([x, y0 + half, 1]);
          }
          return pts;
        }
        const N = 48, big = 10;
        for (let i = 0; i <= N; i++) {
          const s = -big + (2 * big * i) / N;
          pts.push([l.p[0] + ux * s - nx * half, l.p[1] + uy * s - ny * half, 1]);
        }
        for (let i = N; i >= 0; i--) {
          const s = -big + (2 * big * i) / N;
          pts.push([l.p[0] + ux * s + nx * half, l.p[1] + uy * s + ny * half, 1]);
        }
        return pts;
      }
      if (chartId === 2) {
        // Riemann: sample both parallel edges via tan(u/2) up to south pole
        const dot = l.p[0] * ux + l.p[1] * uy;
        const px0 = l.p[0] - dot * ux, py0 = l.p[1] - dot * uy;
        const r0 = Math.hypot(px0, py0) / G.stereoR;
        const sScale = G.stereoR * Math.sqrt(1 + r0 * r0);
        const N = 40;
        const sPts = [];
        const south = rotS2(G.riemannView, [0, 0, -1]);
        sPts.push(south);
        for (let i = 1; i < N; i++) {
          const u = -Math.PI + (TAU * i) / N;
          const s = sScale * Math.tan(0.5 * u);
          sPts.push(euclidToS2View(G, px0 + s * ux - nx * half, py0 + s * uy - ny * half));
        }
        sPts.push(south);
        for (let i = N - 1; i >= 1; i--) {
          const u = -Math.PI + (TAU * i) / N;
          const s = sScale * Math.tan(0.5 * u);
          sPts.push(euclidToS2View(G, px0 + s * ux + nx * half, py0 + s * uy + ny * half));
        }
        return sPts; // already in S^2 view space!
      }
      const N = 40;
      const dot = l.p[0] * ux + l.p[1] * uy;
      const px0 = l.p[0] - dot * ux, py0 = l.p[1] - dot * uy;
      const sScale = chartId === 1 ? Math.max(2.0, G.projR) : 2.5;
      const uMax = chartId === 1 ? 0.47 * Math.PI : 0.42 * Math.PI;
      const pts = [];
      for (let i = 0; i <= N; i++) {
        const u = -uMax + (2 * uMax * i) / N;
        const s = sScale * Math.tan(u);
        pts.push([px0 + s * ux - nx * half, py0 + s * uy - ny * half, 1]);
      }
      for (let i = N; i >= 0; i--) {
        const u = -uMax + (2 * uMax * i) / N;
        const s = sScale * Math.tan(u);
        pts.push([px0 + s * ux + nx * half, py0 + s * uy + ny * half, 1]);
      }
      return pts;
    };

    const traceBandItem = (path, l, half) => {
      if (chartId === 3 && l.a && l.b) {
        const xm = 0.5 * (l.a[0] + l.b[0]);
        if (xm < -RING_HALF - 1e-6 || xm >= RING_HALF - 1e-6) return;
      }
      if (chartId === 2 && !(l.a && l.b)) {
        const sPts = buildLineBandE2(l, half);
        traceS2Fill(path, sPts, G);
        return;
      }
      const pts = buildLineBandE2(l, half);
      traceE2BandPoly(path, pts, true, true);
    };

    // ---- 2. Weave / Kagome ----
    if (!isFluid && !overlayOnly && !over && o.weave && o.weave.length) {
      const E0 = 0.55 / Math.max(20, G.originScale);
      const GAP = o.gap || 0.5;
      if (o.woven) {
        const NP = o.weave.length;
        const P = o.weave.map((g) => ({ g, halo: new Path2D(), rim: new Path2D(), body: new Path2D(), glow: g.on ? new Path2D() : null, any: false }));
        for (let gi = 0; gi < NP; gi++) {
          const q = P[gi];
          for (const l of q.g.lines) {
            if (!(l.half > 0)) continue;
            const rimW = l.half * 1.34 + E0;
            const haloW = rimW + l.half * GAP + 0.6 / Math.max(20, G.originScale);
            if (q.glow) traceBandItem(q.glow, l, l.half * 2.3 + 2 / Math.max(20, G.originScale));
            if (!q.g.on) traceBandItem(q.halo, l, haloW);
            traceBandItem(q.rim, l, rimW);
            traceBandItem(q.body, l, l.half);
            q.any = true;
          }
        }
        const paintGroup = (q, rimP = q.rim, bodyP = q.body) => {
          ctx.fillStyle = mixHex(q.g.color, edge, 0.62); ctx.fill(rimP);
          ctx.fillStyle = q.g.color; ctx.fill(bodyP);
        };
        let below = false;
        for (const q of P) {
          if (q.g.on || !q.any) continue;
          if (below) { ctx.fillStyle = ground; ctx.fill(q.halo); }
          paintGroup(q);
          below = true;
        }
        // Pass 2: interlaced crossing cells (in reverse pile order so top-most group wins multi-way crossings)
        const cellP = P.map(() => ({ halo: new Path2D(), rim: new Path2D(), body: new Path2D(), any: false }));
        const lineInfo = (l) => {
          const tl = l.a && l.b ? Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]) || 1 : Math.hypot(l.t[0], l.t[1]) || 1;
          const ux = l.a && l.b ? (l.b[0] - l.a[0]) / tl : l.t[0] / tl;
          const uy = l.a && l.b ? (l.b[1] - l.a[1]) / tl : l.t[1] / tl;
          const px = l.a && l.b ? l.a[0] : l.p[0];
          const py = l.a && l.b ? l.a[1] : l.p[1];
          return { px, py, ux, uy, len: l.a && l.b ? tl : Infinity, bounded: !!(l.a && l.b) };
        };
        const buildCellPolyE2 = (px, py, ax, ay, bx, by, wa, wb, sinT) => {
          const La = wb / sinT;
          const nx = -ay, ny = ax;
          const pts = [];
          const sideN = 5;
          // Walk CCW around parallelogram centered at (px, py)
          for (let i = 0; i <= sideN; i++) {
            const u = -La + (2 * La * i) / sideN;
            pts.push([px + u * ax - wa * nx, py + u * ay - wa * ny, 1]);
          }
          for (let i = 1; i < sideN; i++) {
            const v = -wa + (2 * wa * i) / sideN;
            pts.push([px + La * ax + v * nx, py + La * ay + v * ny, 1]);
          }
          for (let i = sideN; i >= 0; i--) {
            const u = -La + (2 * La * i) / sideN;
            pts.push([px + u * ax + wa * nx, py + u * ay + wa * ny, 1]);
          }
          for (let i = sideN - 1; i >= 1; i--) {
            const v = -wa + (2 * wa * i) / sideN;
            pts.push([px - La * ax + v * nx, py - La * ay + v * ny, 1]);
          }
          return pts;
        };
        for (let i = 0; i < NP; i++) {
          const q = P[i];
          if (q.g.on || !q.any || !q.g.over || !q.g.over.length) continue;
          const cl = cellP[i];
          for (const j of q.g.over) {
            const r = P[j];
            if (!r || r.g.on || !r.any) continue;
            for (const a of q.g.lines) {
              if (!(a.half > 0)) continue;
              const la = lineInfo(a);
              const rimA = a.half * 1.34 + E0;
              const haloA = rimA + a.half * GAP + 0.6 / Math.max(20, G.originScale);
              for (const b of r.g.lines) {
                if (!(b.half > 0)) continue;
                const lb = lineInfo(b);
                const det = la.ux * lb.uy - la.uy * lb.ux;
                const sinT = Math.abs(det);
                if (sinT < 1e-4) continue;
                const dx = lb.px - la.px, dy = lb.py - la.py;
                const sa = (dx * lb.uy - dy * lb.ux) / det;
                const sb = (dx * la.uy - dy * la.ux) / det;
                if (la.bounded && (sa < -0.1 || sa > la.len + 0.1)) continue;
                if (lb.bounded && (sb < -0.1 || sb > lb.len + 0.1)) continue;
                const ix = la.px + sa * la.ux, iy = la.py + sa * la.uy;
                if (chartId === 1 && Math.hypot(ix, iy) > PROJ_MAX_R) continue;
                if (chartId === 3 && (ix < -RING_HALF - 0.5 || ix >= RING_HALF - 0.5)) continue;
                if (chartId === 2) {
                  const s2 = euclidToS2View(G, ix, iy);
                  if (s2[2] < -0.15) continue;
                }
                const rimB = b.half * 1.34 + E0;
                const haloB = rimB + b.half * GAP + 0.6 / Math.max(20, G.originScale);
                const padB = 0.02;
                traceE2BandPoly(cl.halo, buildCellPolyE2(ix, iy, la.ux, la.uy, lb.ux, lb.uy, haloA, haloB, sinT), true, true);
                traceE2BandPoly(cl.rim, buildCellPolyE2(ix, iy, la.ux, la.uy, lb.ux, lb.uy, rimA, haloB + 0.5 * padB, sinT), true, true);
                traceE2BandPoly(cl.body, buildCellPolyE2(ix, iy, la.ux, la.uy, lb.ux, lb.uy, a.half, haloB + padB, sinT), true, true);
                cl.any = true;
              }
            }
          }
        }
        for (let i = NP - 1; i >= 0; i--) {
          const cl = cellP[i];
          if (!cl.any) continue;
          ctx.fillStyle = ground; ctx.fill(cl.halo);
          paintGroup(P[i], cl.rim, cl.body);
        }
        for (const q of P) {
          if (!q.g.on || !q.any) continue;
          ctx.fillStyle = dark ? 'rgba(255,214,64,0.9)' : 'rgba(255,196,0,0.95)';
          ctx.fill(q.glow);
          paintGroup(q);
        }
      } else {
        for (const g of o.weave) {
          const rim = new Path2D(), body = new Path2D(), glow = g.on ? new Path2D() : null;
          for (const l of g.lines) {
            if (!(l.half > 0)) continue;
            if (glow) traceBandItem(glow, l, l.half * 2.3 + 2 / Math.max(20, G.originScale));
            traceBandItem(rim, l, l.half * 1.34 + E0);
            traceBandItem(body, l, l.half);
          }
          if (glow) { ctx.fillStyle = dark ? 'rgba(255,214,64,0.9)' : 'rgba(255,196,0,0.95)'; ctx.fill(glow); }
          ctx.fillStyle = mixHex(g.color, edge, 0.62); ctx.fill(rim);
          ctx.fillStyle = g.color; ctx.fill(body);
        }
      }
    }

    // ---- 3. Commas / Scrolls / Pinwheels / Drops ----
    const paintCommasEuclid = () => {
    if (!isFluid && !overlayOnly && o.commas && o.commas.polys) {
      const minDimEu = Math.max(1, Math.min(G.W || (2 * cx), G.H || (2 * cy)));
      const trackSpan = (xs, ys, count) => {
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (let i = 0; i < count; i++) {
          const px = xs[i], py = ys[i];
          if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
        }
        if (maxX > 0 && minX < (G.W || Infinity) && maxY > 0 && minY < (G.H || Infinity)) {
          const sf = Math.max(maxX - minX, maxY - minY) / minDimEu;
          if (sf > (commaStats.maxSpanFrac || 0)) commaStats.maxSpanFrac = sf;
        }
      };
      for (let f = n - 1; f >= 0; f--) {
        const fillPolys = o.commas.polys[f], C = o.commas.frames && o.commas.frames[f], size = o.commas.size && o.commas.size[f];
        if (!fillPolys || !C || !size) continue;
        const underPolys = !over && o.commas.under && o.commas.under[f] && o.commas.under[f].length ? o.commas.under[f] : null;
        const list = (o.commas.usesRims && o.commas.usesRims[f] && sc.rims)
          ? sc.rims.filter((r) => r.f === f)
          : (byF[f] || NONE);
        if (!list.length) continue;
        const C0 = C[0], C1 = C[1], C2 = C[2], C3 = C[3], C4 = C[4], C5 = C[5], C6 = C[6], C7 = C[7], C8 = C[8];
        for (let layer = underPolys ? 0 : 1; layer < 2; layer++) {
          const polys = layer ? fillPolys : underPolys;
          const path = new Path2D();
          const pre = new Array(polys.length);
          for (let pi = 0; pi < polys.length; pi++) {
            const poly = polys[pi], mAll = poly.length;
            const allPts = new Array(mAll);
            let sumX = 0, sumY = 0;
            for (let j = 0; j < mAll; j++) {
              const q = poly[j], q0 = q[0], q1 = q[1], q2 = q[2] ?? 1;
              const rx = C0 * q0 + C1 * q1 + C2 * q2;
              const ry = C3 * q0 + C4 * q1 + C5 * q2;
              allPts[j] = [rx, ry, 1];
              sumX += rx; sumY += ry;
            }
            const keep = rKeep(poly, false), mKeep = keep.length;
            const keepPts = new Array(mKeep);
            for (let j = 0; j < mKeep; j++) keepPts[j] = allPts[keep[j]];
            pre[pi] = { allPts, mAll, keepPts, mKeep, cent: [sumX / mAll, sumY / mAll] };
          }
          for (const c of list) {
            if (over && !selC.has(f)) continue;
            if (chartId === 3 && (c.p[0] < -RING_HALF - 1e-6 || c.p[0] >= RING_HALF - 1e-6)) continue;
            if (chartId === 1 && Math.hypot(c.p[0], c.p[1]) > PROJ_MAX_R) continue;
            const T = c.T;
            const T0 = T[0], T1 = T[1], T2 = chartId === 4 ? T[2] - rosAt[0] : T[2];
            const T3 = T[3], T4 = T[4], T5 = chartId === 4 ? T[5] - rosAt[1] : T[5];

            let kScale;
            if (chartId === 4) {
              const cxC = T0 * pre[0].cent[0] + T1 * pre[0].cent[1] + T2;
              const cyC = T3 * pre[0].cent[0] + T4 * pre[0].cent[1] + T5;
              const rMid = Math.max(0.08, Math.hypot(cxC, cyC));
              kScale = G.lpScale / rMid;
            } else {
              const cxW = T0 * pre[0].cent[0] + T1 * pre[0].cent[1] + T2;
              const cyW = T3 * pre[0].cent[0] + T4 * pre[0].cent[1] + T5;
              kScale = euclidScaleAt(G, [cxW, cyW, 1]);
            }
            if (chartId === 2) {
              // On Riemann, check if copy centroid or any part could be on front hemisphere
              const s2c = euclidToS2View(G, T0 * pre[0].cent[0] + T1 * pre[0].cent[1] + T2, T3 * pre[0].cent[0] + T4 * pre[0].cent[1] + T5);
              if (s2c[2] < -0.45 && size < 1.5) continue;
              if (kScale <= 0) kScale = G.Rpx / G.stereoR;
            }
            if (kScale * size < 1.35) continue;
            const wantRound = kScale * size >= roundPx;
            const step = kScale * size < 9 ? 3 : 1;

            for (let pi = 0; pi < pre.length; pi++) {
              const pr = pre[pi];
              const srcPts = wantRound ? pr.keepPts : pr.allPts;
              const m = srcPts.length;
              if (chartId === 2) {
                // Riemann: round when wholly in front hemisphere, else clipS2Fill
                const wPts = new Array(pr.mKeep);
                let allFront = true;
                if (wantRound) {
                  for (let j = 0; j < pr.mKeep; j++) {
                    const q = pr.keepPts[j];
                    const wx = T0 * q[0] + T1 * q[1] + T2, wy = T3 * q[0] + T4 * q[1] + T5;
                    const s2 = euclidToS2View(G, wx, wy);
                    wPts[j] = s2;
                    if (!(s2[2] >= 0)) { allFront = false; break; }
                  }
                } else {
                  allFront = false;
                }
                if (wantRound && allFront) {
                  ensureScratch(pr.mKeep);
                  for (let j = 0; j < pr.mKeep; j++) {
                    scX[j] = cx + Rpx * wPts[j][0];
                    scY[j] = cy - Rpx * wPts[j][1];
                  }
                  rOutline(path, scX, scY, pr.mKeep);
                  if (layer) {
                    trackSpan(scX, scY, pr.mKeep);
                    commaStats.round++;
                  }
                } else {
                  const fullPts = [];
                  for (let j = 0; j < pr.mAll; j += step) {
                    const q = pr.allPts[j];
                    fullPts.push([T0 * q[0] + T1 * q[1] + T2, T3 * q[0] + T4 * q[1] + T5, 1]);
                  }
                  if (signedArea2D(fullPts) < 0) fullPts.reverse();
                  const s2Full = fullPts.map((pt) => euclidToS2View(G, pt[0], pt[1]));
                  if (traceS2Fill(path, s2Full, G, layer ? commaStats : null) && layer) commaStats.plain++;
                }
              } else if (chartId === 4) {
                // Logpolar: unwrap continuously and repeat across visible 2πk shifts
                const cnt = wantRound ? pr.mKeep : Math.ceil(pr.mAll / step);
                const wE2 = new Array(cnt);
                let idx = 0;
                for (let j = 0; j < m; j += (wantRound ? 1 : step)) {
                  const q = srcPts[j];
                  wE2[idx++] = [T0 * q[0] + T1 * q[1] + T2, T3 * q[0] + T4 * q[1] + T5, 1];
                }
                const { m: um, minTh, maxTh, wraps } = unwrapLogPolarPts(wE2, [0, 0], true);
                if (um < 2) continue;
                const [kMin, kMax] = logPolarShifts(G, minTh, maxTh, 32);
                ensureScratch(um);
                for (let k = kMin; k <= kMax; k++) {
                  const shift = TAU * k;
                  for (let j = 0; j < um; j++) {
                    scX[j] = G.cx + G.lpScale * (scTh[j] + shift);
                    scY[j] = G.cy - G.lpScale * (Math.log(scR[j]) - G.lpLogCenter);
                  }
                  if (wantRound && !wraps) {
                    rOutline(path, scX, scY, um);
                    if (layer) { trackSpan(scX, scY, um); commaStats.round++; }
                  } else {
                    for (let j = 0; j < um; j++) {
                      if (j === 0) path.moveTo(scX[0], scY[0]); else path.lineTo(scX[j], scY[j]);
                    }
                    if (!wraps) path.closePath();
                    if (layer) { trackSpan(scX, scY, um); commaStats.plain++; }
                  }
                }
              } else {
                // Proj or Ring
                const count = wantRound ? pr.mKeep : Math.ceil(pr.mAll / step);
                ensureScratch(count);
                let idx = 0;
                for (let j = 0; j < m; j += (wantRound ? 1 : step)) {
                  const q = srcPts[j];
                  const wx = T0 * q[0] + T1 * q[1] + T2, wy = T3 * q[0] + T4 * q[1] + T5;
                  projectEuclidInto(G, [wx, wy, 1], _proj);
                  scX[idx] = _proj[0];
                  scY[idx] = _proj[1];
                  idx++;
                }
                if (wantRound) {
                  rOutline(path, scX, scY, idx);
                  if (layer) { trackSpan(scX, scY, idx); commaStats.round++; }
                } else {
                  for (let j = 0; j < idx; j++) {
                    if (j === 0) path.moveTo(scX[0], scY[0]); else path.lineTo(scX[j], scY[j]);
                  }
                  path.closePath();
                  if (layer) { trackSpan(scX, scY, idx); commaStats.plain++; }
                }
              }
            }
          }
          const col = colors[f] || '#0072B2';
          if (!layer) {
            ctx.fillStyle = mixHex(col, edge, 0.62);
            ctx.fill(path);
            continue;
          }
          if (selC.has(f)) {
            ctx.strokeStyle = dark ? 'rgba(255,214,64,0.95)' : 'rgba(255,196,0,0.98)';
            ctx.lineWidth = over ? 3.2 : 5;
            ctx.stroke(path);
          }
          if (!over) {
            ctx.fillStyle = col;
            ctx.fill(path);
          }
        }
      }
    }
    };

    // ---- 4. Collars / Pebbles / Rings / Ripples ----
    const paintCollarsEuclid = () => {
    const bucketStep = fastLod ? 4 : 6, invLn2 = bucketStep / Math.LN2;
    const kMinMail = 1.0;
    if (!isFluid && !overlayOnly && !over && o.collar && o.collar.length) {
      for (let f = n - 1; f >= 0; f--) {
        const got = o.collar[f];
        if (!got) continue;
        const strands = got.strands ? got : [got];
        const at = sc.rims && sc.rims.length ? (byF[f] || NONE).concat(sc.rims.filter((c) => c.f === f)) : (byF[f] || NONE);
        if (!at.length) continue;

        const buckets = new Map(), lines = new Map(), plains = new Map();
        let body = null;
        const bucketIn = (map, w) => {
          const b = Math.round(Math.log(w) * invLn2);
          let entry = map.get(b);
          if (!entry) { entry = { b, w: Math.pow(2, b / bucketStep), d: new Path2D() }; map.set(b, entry); }
          return entry;
        };

        for (const poly of strands) {
          const m = poly ? poly.length : 0, open = !!(poly && poly.open);
          if (m < (got.strands && open ? 2 : 3)) continue;
          const rib = poly.rib || RIB;
          const wmax = (poly.wmax || 11) * Math.max(1, o.zoom || G.zoom || 1);
          const look = poly.look || 'mail';
          const map = look === 'edge' ? lines : look === 'plain' ? plains : buckets;
          const wFloor = poly.fine && look === 'mail' ? 0.06 : 0.5;
          const spE = getSubE2(poly);
          const smE = spE.length;
          const radE = getSubE2Rad(spE);

          for (const c of at) {
            if (chartId === 3 && (c.p[0] < -RING_HALF - 1e-6 || c.p[0] >= RING_HALF - 1e-6)) continue;
            if (chartId === 1 && Math.hypot(c.p[0], c.p[1]) > PROJ_MAX_R) continue;

            const kCenter = chartId === 4
              ? G.lpScale / Math.max(0.25, radE || 1)
              : euclidScaleAt(G, c.p);
            if (poly.level !== undefined && levelGap > 0) {
              const kUse = kCenter > 0 ? kCenter : (chartId === 2 ? G.Rpx / G.stereoR : G.originScale);
              const gap = levelGap * kUse;
              const every = gap >= 7 ? 1 : gap >= 3.5 ? 2 : gap >= 1.75 ? 4 : 8;
              if (poly.level % every) continue;
            }
            if (chartId === 1 && kCenter * (radE || 1) < 0.35) continue;

            const T = c.T;
            const T0 = T[0], T1 = T[1], T2 = chartId === 4 ? T[2] - rosAt[0] : T[2];
            const T3 = T[3], T4 = T[4], T5 = chartId === 4 ? T[5] - rosAt[1] : T[5];

            if (chartId === 2) {
              // Riemann sphere: transform E^2 poly -> lift to S^2 in view space
              const wE2 = new Array(smE);
              for (let j = 0; j < smE; j++) {
                const q = spE[j];
                wE2[j] = [T0 * q[0] + T1 * q[1] + T2 * (q[2] ?? 1), T3 * q[0] + T4 * q[1] + T5 * (q[2] ?? 1), 1];
              }
              if (look === 'fill') {
                if (signedArea2D(wE2) < 0) wE2.reverse();
                const sPts = wE2.map((pt) => euclidToS2View(G, pt[0], pt[1]));
                const d = body || (body = new Path2D());
                traceS2Fill(d, sPts, G);
              } else {
                const sPts = wE2.map((pt) => euclidToS2View(G, pt[0], pt[1]));
                const runs = clipS2Runs(sPts, !open, 0);
                for (const run of runs) {
                  const rp = run.pts, rm = rp.length;
                  if (rm < 2) continue;
                  const lastSeg = run.closed ? rm : rm - 1;
                  let prevEntry = null, prevEnd = -1;
                  for (let j = 0; j < lastSeg; j++) {
                    const a = rp[j], b = rp[(j + 1) % rm];
                    const pzAvg = 0.5 * (a[2] + b[2]);
                    // Approximate local stereographic conformal scale on S^2
                    // Note: at point p = R*q, inverse conformal factor on S^2 is (1+qz) = (1+a^2)/(2/stereoR),
                    // or use euclidScaleAt on midpoint in E^2: since clipS2Runs already stays on front hemisphere,
                    // approximate k from pz & E^2 or projectEuclidInto!
                    // Even simpler: compute exact conformal scale at midpoint via projectEuclidInto when unclipped,
                    // or (2 * Rpx / stereoR) * (1 / (1 + qz))? We already have wE2 for original points!
                    const sxA = cx + Rpx * a[0], syA = cy - Rpx * a[1];
                    const sxB = cx + Rpx * b[0], syB = cy - Rpx * b[1];
                    const dPx = Math.hypot(sxB - sxA, syB - syA);
                    const qzA = G.riemannView[2] * a[0] + G.riemannView[5] * a[1] + G.riemannView[8] * a[2];
                    const kk = ((G.Rpx / G.stereoR) * (1 + qzA)) * (0.82 + 0.18 * pzAvg);
                    if (kk < kMinMail && dPx < 0.2) { prevEntry = null; prevEnd = -1; continue; }
                    const w = look === 'edge'
                      ? Math.max(EDGE_FLOOR, Math.min(wmax, rib * 2 * kk))
                      : Math.max(wFloor, Math.min(wmax, rib * 2 * kk));
                    const entry = bucketIn(map, w);
                    if (entry === prevEntry && prevEnd === j) {
                      entry.d.lineTo(sxB, syB);
                    } else {
                      entry.d.moveTo(sxA, syA);
                      entry.d.lineTo(sxB, syB);
                    }
                    prevEntry = entry;
                    prevEnd = (j + 1) % rm;
                  }
                }
              }
              continue;
            }

            if (chartId === 4) {
              // Logpolar: unwrap continuously and repeat across visible 2πk shifts
              const wE2 = new Array(smE);
              for (let j = 0; j < smE; j++) {
                const q = spE[j];
                wE2[j] = [T0 * q[0] + T1 * q[1] + T2 * (q[2] ?? 1), T3 * q[0] + T4 * q[1] + T5 * (q[2] ?? 1), 1];
              }
              const { m: um, minTh, maxTh, wraps } = unwrapLogPolarPts(wE2, [0, 0], !open || look === 'fill');
              if (um < 2) continue;
              const [kMin, kMax] = logPolarShifts(G, minTh, maxTh, 40);
              if (look === 'fill') {
                const d = body || (body = new Path2D());
                for (let k = kMin; k <= kMax; k++) {
                  const shift = TAU * k;
                  for (let j = 0; j < um; j++) {
                    const sx = G.cx + G.lpScale * (scTh[j] + shift);
                    const sy = G.cy - G.lpScale * (Math.log(scR[j]) - G.lpLogCenter);
                    if (j === 0) d.moveTo(sx, sy); else d.lineTo(sx, sy);
                  }
                  if (wraps) {
                    const sxLast = G.cx + G.lpScale * (scTh[um - 1] + shift);
                    const sxFirst = G.cx + G.lpScale * (scTh[0] + shift);
                    d.lineTo(sxLast, H + 24);
                    d.lineTo(sxFirst, H + 24);
                    d.closePath();
                  }
                }
              } else {
                const lastSeg = open ? um - 1 : um;
                for (let k = kMin; k <= kMax; k++) {
                  const shift = TAU * k;
                  let prevEntry = null, prevEnd = -1;
                  for (let j = 0; j < lastSeg; j++) {
                    const a = j, b2 = (j + 1) % um;
                    if (!open && wraps && b2 === 0) continue; // unwrapped loop wraps into next 2πk copy!
                    const sxA = G.cx + G.lpScale * (scTh[a] + shift);
                    const syA = G.cy - G.lpScale * (Math.log(scR[a]) - G.lpLogCenter);
                    const sxB = G.cx + G.lpScale * (scTh[b2] + shift);
                    const syB = G.cy - G.lpScale * (Math.log(scR[b2]) - G.lpLogCenter);
                    const kk = G.lpScale / Math.max(0.05, 0.5 * (scR[a] + scR[b2]));
                    const w = look === 'edge'
                      ? Math.max(EDGE_FLOOR, Math.min(wmax, rib * 2 * kk))
                      : Math.max(wFloor, Math.min(wmax, rib * 2 * kk));
                    const entry = bucketIn(map, w);
                    if (entry === prevEntry && prevEnd === a) {
                      entry.d.lineTo(sxB, syB);
                    } else {
                      entry.d.moveTo(sxA, syA);
                      entry.d.lineTo(sxB, syB);
                    }
                    prevEntry = entry;
                    prevEnd = b2;
                  }
                }
              }
              continue;
            }

            // Proj (1) or Ring (3)
            ensureScratch(smE);
            for (let j = 0; j < smE; j++) {
              const q = spE[j];
              const wx = T0 * q[0] + T1 * q[1] + T2 * (q[2] ?? 1);
              const wy = T3 * q[0] + T4 * q[1] + T5 * (q[2] ?? 1);
              projectEuclidInto(G, [wx, wy, 1], _proj);
              scX[j] = _proj[0];
              scY[j] = _proj[1];
              scK[j] = _proj[2];
            }
            if (look === 'fill') {
              const d = body || (body = new Path2D());
              for (let j = 0; j < smE; j++) {
                if (j === 0) d.moveTo(scX[0], scY[0]); else d.lineTo(scX[j], scY[j]);
              }
            } else {
              const lastSeg = open ? smE - 1 : smE;
              let prevEntry = null, prevEnd = -1;
              for (let j = 0; j < lastSeg; j++) {
                const a = j, b2 = (j + 1) % smE;
                const kk = 0.5 * (scK[a] + scK[b2]);
                if (kk < kMinMail && chartId === 1) { prevEntry = null; prevEnd = -1; continue; }
                const w = look === 'edge'
                  ? Math.max(EDGE_FLOOR, Math.min(wmax, rib * 2 * kk))
                  : Math.max(wFloor, Math.min(wmax, rib * 2 * kk));
                const entry = bucketIn(map, w);
                if (entry === prevEntry && prevEnd === a) {
                  entry.d.lineTo(scX[b2], scY[b2]);
                } else {
                  entry.d.moveTo(scX[a], scY[a]);
                  entry.d.lineTo(scX[b2], scY[b2]);
                }
                prevEntry = entry;
                prevEnd = b2;
              }
            }
          }
        }

        const on = selC.has(f), col = colors[f] || '#0072B2';
        if (on) {
          ctx.strokeStyle = dark ? 'rgba(255,214,64,0.9)' : 'rgba(255,196,0,0.95)';
          for (const p of buckets.values()) { ctx.lineWidth = p.w + Math.max(4, p.w * 0.9); ctx.stroke(p.d); }
          for (const p of lines.values()) { ctx.lineWidth = p.w + 5; ctx.stroke(p.d); }
          for (const p of plains.values()) { ctx.lineWidth = p.w + 4; ctx.stroke(p.d); }
        }
        if (body) { ctx.fillStyle = col; ctx.fill(body); }
        ctx.strokeStyle = mixHex(col, edge, 0.62);
        const fineF = !!got.fine;
        let curAlpha = 1;
        const setAlpha = (a) => { if (a !== curAlpha) { curAlpha = a; ctx.globalAlpha = a; } };
        for (const p of buckets.values()) {
          const w = Math.max(0.5, p.w);
          setAlpha(fineF ? Math.min(1, p.w / 0.5) : 1);
          ctx.lineWidth = w + (fineF ? Math.max(w * 0.34, Math.min(1.1, 0.55 * p.w)) : Math.max(1.1, w * 0.34));
          ctx.stroke(p.d);
        }
        for (const p of lines.values()) {
          ctx.lineWidth = Math.max(EDGE_MIN, p.w);
          setAlpha(Math.min(1, p.w / EDGE_MIN));
          ctx.stroke(p.d);
        }
        ctx.strokeStyle = col;
        for (const p of buckets.values()) {
          setAlpha(fineF ? Math.min(1, p.w / 0.5) : 1);
          ctx.lineWidth = Math.max(0.5, p.w);
          ctx.stroke(p.d);
        }
        setAlpha(1);
        for (const p of plains.values()) { ctx.lineWidth = p.w; ctx.stroke(p.d); }
      }
    }
    };
    const outlineFirstE = !!(o.collar && (o.collar.outlineOnly || (Array.isArray(o.collar) && o.collar.some((c) => c && c.outlineOnly))));
    if (outlineFirstE) { paintCollarsEuclid(); paintCommasEuclid(); }
    else { paintCommasEuclid(); paintCollarsEuclid(); }

    // ---- 5. Subtle 3D Riemann limb gradient (non-fluid only) ----
    if (chartId === 2 && !isFluid && !overlayOnly && !over) {
      const shadeGrad = ctx.createRadialGradient(cx - 0.18 * Rpx, cy - 0.18 * Rpx, 0.55 * Rpx, cx, cy, Rpx);
      shadeGrad.addColorStop(0, 'rgba(0,0,0,0)');
      shadeGrad.addColorStop(1, dark ? 'rgba(0,0,0,0.34)' : 'rgba(20,40,38,0.14)');
      ctx.fillStyle = shadeGrad;
      ctx.fillRect(cx - Rpx, cy - Rpx, 2 * Rpx, 2 * Rpx);
    }

    // ---- 6. Mirrors, Crosscaps, Open-band dashed lines, Segs, and Glides ----
    const traceLineInto = (path, p, t) => {
      const tl = Math.hypot(t[0], t[1]) || 1;
      const ux = t[0] / tl, uy = t[1] / tl;
      if (chartId === 3) {
        if (Math.abs(uy) < 1e-4) {
          const r = G.ringMid * Math.exp(Math.max(-6, Math.min(6, p[1] / G.ringKappa)));
          path.moveTo(cx + r, cy);
          path.arc(cx, cy, r, 0, TAU, false);
          path.closePath();
          return;
        }
        const N = 64, big = 10;
        for (let i = 0; i <= N; i++) {
          const s = -big + (2 * big * i) / N;
          projectEuclidInto(G, [p[0] + ux * s, p[1] + uy * s, 1], _proj);
          if (i === 0) path.moveTo(_proj[0], _proj[1]); else path.lineTo(_proj[0], _proj[1]);
        }
        return;
      }
      if (chartId === 2) {
        const sPts = sampleLineRiemannS2(p, [ux, uy], G, 56);
        const runs = clipS2Runs(sPts, true, 0);
        for (const run of runs) {
          const rp = run.pts;
          if (rp.length < 2) continue;
          for (let i = 0; i < rp.length; i++) {
            const px = cx + Rpx * rp[i][0], py = cy - Rpx * rp[i][1];
            if (i === 0) path.moveTo(px, py); else path.lineTo(px, py);
          }
          if (run.closed) path.closePath();
        }
        return;
      }
      if (chartId === 1) {
        const dot = p[0] * ux + p[1] * uy;
        const px0 = p[0] - dot * ux, py0 = p[1] - dot * uy;
        const sScale = Math.max(2.0, G.projR);
        const N = 44, uMax = 0.47 * Math.PI;
        for (let i = 0; i <= N; i++) {
          const u = -uMax + (2 * uMax * i) / N;
          const s = sScale * Math.tan(u);
          projectEuclidInto(G, [px0 + ux * s, py0 + uy * s, 1], _proj);
          if (i === 0) path.moveTo(_proj[0], _proj[1]); else path.lineTo(_proj[0], _proj[1]);
        }
        return;
      }
      // logpolar: off-center general line (radial lines handled below as vertical lines)
      const N = 48, big = 5.5;
      const pts = [];
      for (let i = 0; i <= N; i++) {
        const s = -big + (2 * big * i) / N;
        pts.push([p[0] + ux * s, p[1] + uy * s, 1]);
      }
      traceE2BandPoly(path, pts, false, false);
    };

    const traceSegInto = (path, a, b) => {
      if (chartId === 3) {
        const xm = 0.5 * (a[0] + b[0]);
        if (xm < -RING_HALF - 1e-6 || xm >= RING_HALF - 1e-6) return;
      }
      const N = 16;
      if (chartId === 2) {
        const sPts = new Array(N + 1);
        for (let i = 0; i <= N; i++) {
          const t = i / N;
          sPts[i] = euclidToS2View(G, a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]));
        }
        const runs = clipS2Runs(sPts, false, 0);
        for (const run of runs) {
          const rp = run.pts;
          if (rp.length < 2) continue;
          for (let i = 0; i < rp.length; i++) {
            const px = cx + Rpx * rp[i][0], py = cy - Rpx * rp[i][1];
            if (i === 0) path.moveTo(px, py); else path.lineTo(px, py);
          }
        }
        return;
      }
      if (chartId === 4) {
        const pts = new Array(N + 1);
        for (let i = 0; i <= N; i++) {
          const t = i / N;
          pts[i] = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), 1];
        }
        traceE2BandPoly(path, pts, false, false);
        return;
      }
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        projectEuclidInto(G, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), 1], _proj);
        if (i === 0) path.moveTo(_proj[0], _proj[1]); else path.lineTo(_proj[0], _proj[1]);
      }
    };

    if (!glDrewLines && !over) {
      const mInkE = o.mirrorInk || mirrorInk(dark, isFluid);
      const mW = isFluid ? 1.1 : 1.3;
      const mirP = new Path2D(), crossP = new Path2D();
      const selMirrors = [];
      let hasMir = false, hasCr = false;
      // (an open edge of a frieze's band is no line of the group and is not drawn, on the ring no more than on the
      //  strip: his note of Mon 7 Dec 2026, 17:02, of 22∞ on its strip: "I don't understand what this dashed line means. Does it need to be there? It's not a generator". Until then it was dashed.
      //  The tint beyond the band, above, is what shows where the band ends.)

      if (chartId === 4) {
        // Log-polar: radial mirror lines passing through rosAt appear as vertical dashed lines at α + πk up to r = ROSETTE_VIEW
        const syTop = Math.max(0, G.cy - G.lpScale * (Math.log(ROSETTE_VIEW) - G.lpLogCenter));
        const seenRays = new Set();
        const thMin = (-8 - G.cx) / G.lpScale;
        const thMax = (W + 8 - G.cx) / G.lpScale;
        for (const l of linesShown || NONE) {
          if (!l || !l.p || !l.t) continue;
          const ox = l.p[0] - rosAt[0], oy = l.p[1] - rosAt[1];
          const tl = Math.hypot(l.t[0], l.t[1]) || 1;
          const ux = l.t[0] / tl, uy = l.t[1] / tl;
          const perpDist = Math.abs(ox * uy - oy * ux);
          if (l.mirror && perpDist < 1e-3 && syTop < H) {
            const alpha = Math.atan2(ux, uy);
            const target = selK.has(l.c) ? new Path2D() : mirP;
            const kMin = Math.floor((thMin - alpha) / Math.PI);
            const kMax = Math.ceil((thMax - alpha) / Math.PI);
            for (let k = kMin; k <= kMax; k++) {
              const th = alpha + Math.PI * k;
              const key = Math.round(th * 1e5);
              if (seenRays.has(key) && target === mirP) continue;
              if (target === mirP) seenRays.add(key);
              const sx = G.cx + G.lpScale * th;
              if (sx < -8 || sx > W + 8) continue;
              target.moveTo(sx, syTop);
              target.lineTo(sx, H);
            }
            if (target === mirP) hasMir = true; else selMirrors.push(target);
          } else if (l.mirror) {
            const target = selK.has(l.c) ? new Path2D() : mirP;
            traceLineInto(target, l.p, l.t);
            if (target === mirP) hasMir = true; else selMirrors.push(target);
          } else if (l.cross) {
            const target = selK.has(l.c) ? new Path2D() : crossP;
            traceLineInto(target, l.p, l.t);
            if (target === crossP) hasCr = true; else selMirrors.push(target);
          }
        }
      } else {
        for (const l of linesShown || NONE) {
          if (!l || !l.p || !l.t) continue;
          if (l.mirror) {
            const target = selK.has(l.c) ? new Path2D() : mirP;
            traceLineInto(target, l.p, l.t);
            if (target === mirP) hasMir = true; else selMirrors.push(target);
          } else if (l.cross) {
            const target = selK.has(l.c) ? new Path2D() : crossP;
            traceLineInto(target, l.p, l.t);
            if (target === crossP) hasCr = true; else selMirrors.push(target);
          }
        }
      }

      if (!glDrewSegs) {
        for (const seg of segsShown || NONE) {
          if (Array.isArray(seg) && seg.length >= 2) {
            traceSegInto(mirP, seg[0], seg[1]);
            hasMir = true;
          }
        }
      }

      if (hasMir) {
        ctx.save();
        if (chartId === 4) ctx.setLineDash([6, 4]);
        ctx.lineWidth = mW;
        ctx.strokeStyle = mInkE;
        ctx.stroke(mirP);
        ctx.restore();
      }
      if (hasCr || (glidesShown && glidesShown.length)) {
        for (const g of glidesShown || NONE) {
          if (!g || !g.p || !g.t) continue;
          traceLineInto(crossP, g.p, g.t);
          hasCr = true;
        }
        if (hasCr) {
          ctx.save();
          ctx.setLineDash([7, 5]);
          ctx.lineWidth = isFluid ? 1.1 : 1.25;
          ctx.strokeStyle = isFluid
            ? (dark ? 'rgba(232,200,140,0.46)' : 'rgba(120,76,40,0.42)')
            : (dark ? 'rgba(235,196,136,0.72)' : 'rgba(130,78,38,0.62)');
          ctx.stroke(crossP);
          ctx.restore();
        }
      }
      for (const p of selMirrors) {
        ctx.lineWidth = 6; ctx.strokeStyle = dark ? 'rgba(255,214,64,0.9)' : 'rgba(255,196,0,0.95)'; ctx.stroke(p);
        ctx.lineWidth = mW; ctx.strokeStyle = mInkE; ctx.stroke(p);
      }
    }

    // ---- 7. Cone & Corner Marks ----
    const big = o.mark || null;
    const ords = o.orders || null;
    const markFrames = o.frames || (o.commas && o.commas.frames) || null;
    const mu = o.markUnit || null;
    const unitOf = (c) => (mu && mu[c.f]) || MARK_UNIT;
    const MARK_SHAPE_MIN = 1.6;
    const rMin = 0.9;
    const hiCol = dark ? 'rgba(255,214,64,0.95)' : 'rgba(255,196,0,0.98)';

    // Iterate over projected visible instances of each cone `c`
    const eachConeScreen = (c, fn) => {
      if (!c || !c.p) return;
      if (chartId === 3 && (c.p[0] < -RING_HALF - 1e-6 || c.p[0] >= RING_HALF - 1e-6)) return;
      if (chartId === 1 && Math.hypot(c.p[0], c.p[1]) > PROJ_MAX_R) return;
      if (chartId === 2) {
        const s2 = euclidToS2View(G, c.p[0], c.p[1]);
        if (s2[2] < 0.01) return;
        const px = cx + Rpx * s2[0], py = cy - Rpx * s2[1];
        if (px < -24 || px > W + 24 || py < -24 || py > H + 24) return;
        projectEuclidInto(G, c.p, _proj);
        const foreshort = 0.82 + 0.18 * s2[2];
        const kGeo = _proj[2] > 0 ? _proj[2] / foreshort : 0;
        fn(px, py, kGeo, foreshort, 1, c.p);
        return;
      }
      if (chartId === 4) {
        const pC = [c.p[0] - rosAt[0], c.p[1] - rosAt[1], 1];
        if (Math.hypot(pC[0], pC[1]) < 1e-6) return;
        const th0 = Math.atan2(pC[0], pC[1]);
        projectEuclidInto(G, pC, _proj, 0);
        const py = _proj[1], k = _proj[2];
        if (py < -24 || py > H + 24) return;
        const kMin = Math.floor(((-24 - G.cx) / G.lpScale - th0) / TAU);
        const kMax = Math.ceil(((W + 24 - G.cx) / G.lpScale - th0) / TAU);
        for (let kc = kMin; kc <= kMax; kc++) {
          const px = G.cx + G.lpScale * (th0 + TAU * kc);
          if (px < -24 || px > W + 24) continue;
          fn(px, py, k, 1, 1, pC);
        }
        return;
      }
      // proj (1) or ring (3)
      projectEuclidInto(G, c.p, _proj);
      const px = _proj[0], py = _proj[1], k = _proj[2];
      if (px < -24 || px > W + 24 || py < -24 || py > H + 24) return;
      let fade = 1;
      if (chartId === 1) {
        const r2 = ((px - cx) * (px - cx) + (py - cy) * (py - cy)) / (Rpx * Rpx);
        if (r2 >= 0.996) return;
        fade = Math.max(0, Math.min(1, (1 - r2) / 0.12));
        if (fade < 0.04) return;
      }
      fn(px, py, k, 1, fade, c.p);
    };

    const dirOf = (c) => {
      if (!c.T) return [1, 0];
      const C = c.corner ? null : markFrames && markFrames[c.f];
      const c0 = C ? C[0] : 1, c3 = C ? C[3] : 0;
      return [c.T[0] * c0 + c.T[1] * c3, c.T[3] * c0 + c.T[4] * c3];
    };

    const bigCones = [];
    const ringBadges = [];
    const fadeBuckets = [new Path2D(), new Path2D(), new Path2D()]; // ~0.3, ~0.65, 1.0 alpha
    let hasFade0 = false, hasFade1 = false, hasFull = false;

    if (isFluid && selC.size && !glDrewCones) {
      const selPorts = new Path2D();
      const selMarks = new Path2D();
      let hasSelPort = false, hasSelMark = false;
      for (const c of conesShown) {
        if (c.corner && !(ords && marked(ords[c.f]))) continue;
        if (!selC.has(c.f)) continue;
        eachConeScreen(c, (px, py, k, foreshort) => {
          if (c.port && !c.corner) {
            const rp = Math.max(2.2, Math.min(6.5, 0.075 * k * foreshort));
            if (rp >= 1.2) { selPorts.moveTo(px + rp, py); selPorts.arc(px, py, rp, 0, TAU); hasSelPort = true; }
            return;
          }
          const r = markRadius(k, unitOf(c)) * foreshort;
          if (r < rMin) return;
          const rr = Math.max(2.2, r);
          const ord = ords ? ords[c.f] : (c.order || 0);
          if (marked(ord) && rr >= MARK_SHAPE_MIN && c.T) {
            const ang = euclidMarkAngle(G, c.p, dirOf(c));
            markShape(selMarks, ord, px, py, rr, ang);
          } else {
            selMarks.moveTo(px + rr, py); selMarks.arc(px, py, rr, 0, TAU);
          }
          hasSelMark = true;
        });
      }
      if (hasSelPort) { ctx.strokeStyle = hiCol; ctx.lineWidth = 3.5; ctx.stroke(selPorts); }
      if (hasSelMark) { ctx.strokeStyle = hiCol; ctx.lineWidth = 4.6; ctx.stroke(selMarks); }
    }

    for (const c of conesShown) {
      if (c.port && !c.corner) continue;
      if (c.corner && !(ords && marked(ords[c.f]))) continue;
      if (over && !(big && big.has(c.f))) continue;
      if (big && big.has(c.f)) { bigCones.push(c); continue; }
      const ord = ords ? ords[c.f] : (c.order || 0);
      eachConeScreen(c, (px, py, k, foreshort, fade, pForAng) => {
        const rBase = markRadius(k, unitOf(c)) * foreshort;
        if (rBase < rMin) return;
        const rr = big ? rBase * 0.8 : rBase;
        if (isRingOrder(ord) && rr >= MARK_BADGE_R) {
          ringBadges.push({ n: ord, x: px, y: py, r: rr, f: c.f, fade });
          markStats.n[ord] = (markStats.n[ord] || 0) + 1;
          if (!markStats.big[ord] || rr > markStats.big[ord].r + 1e-9) markStats.big[ord] = { x: px, y: py, r: rr, ang: 0, corner: !!c.corner };
          return;
        }
        if (marked(ord) && rr >= MARK_SHAPE_MIN && c.T) {
          const ang = euclidMarkAngle(G, pForAng, dirOf(c));
          markStats.n[ord] = (markStats.n[ord] || 0) + 1;
          if (!markStats.big[ord] || rr > markStats.big[ord].r + 1e-9) markStats.big[ord] = { x: px, y: py, r: rr, ang, corner: !!c.corner };
          if (!glDrewCones) {
            const pth = fade >= 0.85 ? (hasFull = true, fadeBuckets[2]) : fade >= 0.45 ? (hasFade1 = true, fadeBuckets[1]) : (hasFade0 = true, fadeBuckets[0]);
            markShape(pth, ord, px, py, rr, ang);
          }
        } else {
          markStats.dots++;
          if (!glDrewCones) {
            const pth = fade >= 0.85 ? (hasFull = true, fadeBuckets[2]) : fade >= 0.45 ? (hasFade1 = true, fadeBuckets[1]) : (hasFade0 = true, fadeBuckets[0]);
            pth.moveTo(px + rr, py); pth.arc(px, py, rr, 0, TAU);
          }
        }
      });
    }

    if (!glDrewCones) {
      const baseAlpha = isFluid ? 0.85 : MARK_FADE;
      const paintFadeBucket = (pth, mult) => {
        if (isFluid) {
          ctx.lineWidth = 1.4;
          ctx.strokeStyle = dark ? 'rgba(12,18,17,0.72)' : 'rgba(255,255,255,0.78)';
          ctx.globalAlpha = mult;
          ctx.stroke(pth);
        }
        ctx.fillStyle = ink;
        ctx.globalAlpha = baseAlpha * mult;
        ctx.fill(pth);
        ctx.globalAlpha = 1;
      };
      if (hasFade0) paintFadeBucket(fadeBuckets[0], 0.30);
      if (hasFade1) paintFadeBucket(fadeBuckets[1], 0.65);
      if (hasFull) paintFadeBucket(fadeBuckets[2], 1.0);
    }

    for (const b of ringBadges) {
      if (b.fade < 0.99) ctx.globalAlpha = b.fade;
      markBadge(ctx, b.n, b.x, b.y, b.r, isFluid ? (colors[b.f] || ink) : ink, ground);
      if (b.fade < 0.99) ctx.globalAlpha = 1;
    }

    for (const c of bigCones) {
      const ord = ords ? ords[c.f] : (c.order || 0);
      eachConeScreen(c, (px, py, k, foreshort, fade, pForAng) => {
        const R2 = Math.max(1.6, Math.min(8.5, 1.3 * unitOf(c) * k * foreshort));
        if (isRingOrder(ord) && R2 >= MARK_BADGE_R) {
          markBadge(ctx, ord, px, py, R2, colors[c.f] || ink, ground);
          return;
        }
        ctx.beginPath();
        if (marked(ord) && R2 >= MARK_SHAPE_MIN && c.T) {
          const ang = euclidMarkAngle(G, pForAng, dirOf(c));
          markStats.n[ord] = (markStats.n[ord] || 0) + 1;
          if (!markStats.big[ord] || R2 > markStats.big[ord].r + 1e-9) markStats.big[ord] = { x: px, y: py, r: R2, ang, corner: !!c.corner };
          markShape(ctx, ord, px, py, R2, ang);
        } else {
          markStats.dots++;
          ctx.moveTo(px + R2, py); ctx.arc(px, py, R2, 0, TAU);
        }
        if (fade < 0.99) ctx.globalAlpha = fade;
        if (isFluid && selC.has(c.f)) { ctx.strokeStyle = hiCol; ctx.lineWidth = 4.6; ctx.stroke(); }
        ctx.fillStyle = colors[c.f] || ink; ctx.fill();
        ctx.lineWidth = Math.max(0.6, R2 * 0.22); ctx.strokeStyle = ink; ctx.stroke();
        if (fade < 0.99) ctx.globalAlpha = 1;
      });
    }

    // ---- 8. Cut preview ----
    if (o.preview && o.preview.a) {
      const pv = o.preview;
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = pv.ok ? ink : (dark ? '#f08a4b' : '#c2500a');
      const arcP = new Path2D();
      traceSegInto(arcP, pv.a, pv.b);
      ctx.stroke(arcP);
      if (pv.p && pv.t) {
        const cutP = new Path2D();
        traceLineInto(cutP, pv.p, pv.t);
        if (pv.ok && o.cutInk) {
          ctx.setLineDash([]);
          ctx.lineWidth = 5;
          ctx.strokeStyle = dark ? 'rgba(12,18,17,0.5)' : 'rgba(255,255,255,0.62)';
          ctx.stroke(cutP);
          ctx.strokeStyle = o.cutInk;
        }
        ctx.setLineDash([7, 5]);
        ctx.lineWidth = 2.6;
        ctx.stroke(cutP);
      }
      ctx.restore();
    }

    // ---- 9. Feature name pills ----
    if (o.names && o.names.some(Boolean)) {
      const plate = dark ? 'rgba(23,34,32,0.86)' : 'rgba(255,255,255,0.88)';
      ctx.font = '600 12px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const textWidth = (t) => { let w = textWidths.get(t); if (w === undefined) { w = ctx.measureText(t).width; textWidths.set(t, w); } return w; };
      for (let f = 0; f < n; f++) {
        const text = o.names[f];
        if (!text) continue;
        let best = null, bestD2 = Infinity;
        for (const c of byF[f] || NONE) {
          if (!c || c.cusp || !c.p) continue;
          if (chartId === 3 && (c.p[0] < -RING_HALF - 1e-6 || c.p[0] >= RING_HALF - 1e-6)) continue;
          if (chartId === 2) {
            const s2 = euclidToS2View(G, c.p[0], c.p[1]);
            if (s2[2] < 0.15) continue;
            const px = cx + Rpx * s2[0], py = cy - Rpx * s2[1];
            if (px < 24 || px > W - 24 || py < 28 || py > H - 20) continue;
            const d2 = (px - cx) * (px - cx) + (py - cy) * (py - cy);
            if (d2 < bestD2) { bestD2 = d2; best = [px, py]; }
            continue;
          }
          if (chartId === 4) {
            const pC = [c.p[0] - rosAt[0], c.p[1] - rosAt[1], 1];
            if (Math.hypot(pC[0], pC[1]) < 1e-6) continue;
            const th0 = Math.atan2(pC[0], pC[1]);
            projectEuclidInto(G, pC, _proj, 0);
            const py = _proj[1];
            if (py < 28 || py > H - 20) continue;
            const kMin = Math.floor(((24 - G.cx) / G.lpScale - th0) / TAU);
            const kMax = Math.ceil(((W - 24 - G.cx) / G.lpScale - th0) / TAU);
            for (let kc = kMin; kc <= kMax; kc++) {
              const px = G.cx + G.lpScale * (th0 + TAU * kc);
              if (px < 24 || px > W - 24) continue;
              const d2 = (px - cx) * (px - cx) + (py - cy) * (py - cy);
              if (d2 < bestD2) { bestD2 = d2; best = [px, py]; }
            }
            continue;
          }
          projectEuclidInto(G, c.p, _proj);
          const px = _proj[0], py = _proj[1];
          if (px < 24 || px > W - 24 || py < 28 || py > H - 20) continue;
          if (chartId === 1) {
            const r2 = ((px - cx) * (px - cx) + (py - cy) * (py - cy)) / (Rpx * Rpx);
            if (r2 > 0.88) continue;
          }
          const d2 = (px - cx) * (px - cx) + (py - cy) * (py - cy);
          if (d2 < bestD2) { bestD2 = d2; best = [px, py]; }
        }
        if (!best) continue;
        const ringOff = ords && isRingOrder(ords[f]) ? 22 : (over ? 19 : 14);
        const px = best[0], py = best[1] - ringOff;
        const w = textWidth(text) + 8;
        ctx.fillStyle = plate;
        ctx.beginPath();
        ctx.roundRect(px - w / 2, py - 9, w, 18, 5);
        ctx.fill();
        ctx.fillStyle = selC.has(f) ? ink : (colors[f] || ink);
        ctx.fillText(text, px, py + 0.5);
      }
    }

    ctx.restore();

    // ---- 10. Crisp circular border for proj & riemann ----
    if (isDiscChart && !over) {
      ctx.beginPath();
      ctx.arc(cx, cy, Rpx, 0, TAU);
      ctx.lineWidth = 1.3;
      ctx.strokeStyle = dark ? '#5d6b68' : '#7d8a87';
      ctx.stroke();
    }

    return { markStats, commaStats };
  };
}
