// sphere-gl.js — Hardware WebGL2 Spherical Cubemap Renderer for ALL 3 Spherical Charts
// (3D Globe, Stereographic, Peirce Quincuncial) + Exact SO(3) / 2D-Pan Motion Blur + LRU Cache.
//
// Performance architecture:
//   1. Bakes the canonical S^2 orbifold scene ONCE into a mipmapped SRGB8_ALPHA8 cubemap using
//      precomputed base-ribbon S^2 normals, O(1) per-face bounding-cap culling, and continuous
//      2-rail ribbon subpaths (~15-25x faster than per-segment quads).
//   2. Caches up to 6 baked cubemaps (3 on phones) in an LRU texture pool keyed by orbifold/print/theme
//      (independent of chart & zoom), making globe <-> stereo <-> peirce switches and orbifold revisits 0.0 ms.
//   3. Renders ALL 3 spherical charts (globe, stereo, peirce) directly on the GPU from the same cubemap:
//      4x RGSSAA at rest, coprime 2-pass SO(3) tent shutter on 3D Globe (30..132 effective moments, tight
//      12-gon mesh), and single-pass tent shutter on Stereographic & Peirce Quincuncial.
//   4. Parallel 2-pass shader compilation + 1x1 scissor PSO pre-warm at rest eliminate first-drag stalls.

import { markShape, markBadge, marked, isRingOrder, MARK_FADE, MARK_UNIT, MARK_BADGE_R, markRadius, mirrorInk } from './marks.js';
import { PEIRCE_GLSL, PEIRCE_LUT_GLSL, createPeirceLut, sphereChartGeom } from './sphere-chart.js';
import { parseHexRgb, rgbToLin, toColMajor3 } from './gl-math.js';

const TAU = 2 * Math.PI;
const EDGE_MIN = 0.85;
const STEREO_RMAX = 1.65; // stereographic radius covering z >= -0.46 (~27.5 deg past equator)
const I3_F32 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);

// ---- Pure SO(3) & Shutter Helpers (exported for unit tests) ----

export function mulSO3(A, B) {
  return [
    A[0] * B[0] + A[1] * B[3] + A[2] * B[6],
    A[0] * B[1] + A[1] * B[4] + A[2] * B[7],
    A[0] * B[2] + A[1] * B[5] + A[2] * B[8],
    A[3] * B[0] + A[4] * B[3] + A[5] * B[6],
    A[3] * B[1] + A[4] * B[4] + A[5] * B[7],
    A[3] * B[2] + A[4] * B[5] + A[5] * B[8],
    A[6] * B[0] + A[7] * B[3] + A[8] * B[6],
    A[6] * B[1] + A[7] * B[4] + A[8] * B[7],
    A[6] * B[2] + A[7] * B[5] + A[8] * B[8],
  ];
}

export function transpSO3(M) {
  return [
    M[0], M[3], M[6],
    M[1], M[4], M[7],
    M[2], M[5], M[8],
  ];
}

/** Rodrigues SO(3) matrix exp([w]_x) for angular vector w = [wx, wy, wz] (radians). */
export function rodriguesSO3(wx, wy, wz) {
  const th = Math.hypot(wx, wy, wz);
  if (!(th > 1e-12)) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const kx = wx / th, ky = wy / th, kz = wz / th;
  const c = Math.cos(th), s = Math.sin(th), t = 1 - c;
  return [
    c + kx * kx * t,      kx * ky * t - kz * s, kx * kz * t + ky * s,
    ky * kx * t + kz * s, c + ky * ky * t,      ky * kz * t - kx * s,
    kz * kx * t - ky * s, kz * ky * t + kx * s, c + kz * kz * t,
  ];
}

/** Exact logarithm log(R) -> [wx, wy, wz] in radians for R in SO(3). */
export function logSO3(R) {
  const tr = R[0] + R[4] + R[8];
  const cosTh = Math.max(-1, Math.min(1, 0.5 * (tr - 1)));
  const th = Math.acos(cosTh);
  const rx = R[7] - R[5];
  const ry = R[2] - R[6];
  const rz = R[3] - R[1];
  const s2 = Math.hypot(rx, ry, rz);
  if (th < 1e-7 || s2 < 1e-12) {
    return [0.5 * rx, 0.5 * ry, 0.5 * rz];
  }
  const k = th / s2;
  return [rx * k, ry * k, rz * k];
}

/**
 * Compute screen-space angular velocity omega = [wx, wy, wz] (rad/s) for a frame transition
 * V_prev -> V_now over `stepSec` seconds, where R_delta = V_now * V_prev^T.
 * Looking back tau seconds along the shutter maps screen point p -> R_delta(tau) * p = exp(tau * omega) * p
 * and canonical sphere point q(tau) = V_now^T * exp(tau * omega) * p.
 */
export function sphereDeltaOmega(prevView, curView, stepSec) {
  if (!prevView || !curView || !(stepSec > 1e-6)) return null;
  const Rd = mulSO3(curView, transpSO3(prevView));
  const w = logSO3(Rd);
  const mag = Math.hypot(w[0], w[1], w[2]);
  if (!(mag > 1e-9) || !Number.isFinite(mag)) return null;
  const invDt = 1 / stepSec;
  return { wx: w[0] * invDt, wy: w[1] * invDt, wz: w[2] * invDt, radPerSec: mag * invDt };
}

/**
 * Choose coprime 2-pass tent tap counts (n1, n2) for spherical travel `travelPx` (equatorial CSS px per shutter).
 * Guarantees gcd(n1, n2) === 1 so Pass 1 ([-0.5T, +0.5T]) * Pass 2 ([0, T]) yields n1*n2 distinct moments.
 */
export function chooseSphereBlurPlan(travelPx, { lowTier = false } = {}) {
  if (!(travelPx >= 0.75)) return { passes: 0, n1: 0, n2: 0, effective: 1 };
  if (lowTier) {
    if (travelPx >= 14) return { passes: 2, n1: 7, n2: 8, effective: 56 };
    return { passes: 2, n1: 5, n2: 6, effective: 30 };
  }
  if (travelPx >= 18) return { passes: 2, n1: 11, n2: 12, effective: 132 };
  if (travelPx >= 9) return { passes: 2, n1: 9, n2: 10, effective: 90 };
  if (travelPx >= 4) return { passes: 2, n1: 7, n2: 8, effective: 56 };
  return { passes: 2, n1: 5, n2: 6, effective: 30 };
}

// ---- Color helpers ----

function mixHex(a, b, t) {
  const c1 = parseHexRgb(a), c2 = parseHexRgb(b);
  const r = Math.round((c1[0] + (c2[0] - c1[0]) * t) * 255);
  const g = Math.round((c1[1] + (c2[1] - c1[1]) * t) * 255);
  const bl = Math.round((c1[2] + (c2[2] - c1[2]) * t) * 255);
  return `rgb(${r},${g},${bl})`;
}

// ---- Exact OpenGL ES 3.0 Cubemap Face Convention (Table 8.19, UNPACK_FLIP_Y_WEBGL = false) ----
const CUBE_FACES = [
  { key: '+X', F: [1, 0, 0],  R: [0, 0, -1], D: [0, -1, 0] },
  { key: '-X', F: [-1, 0, 0], R: [0, 0, 1],  D: [0, -1, 0] },
  { key: '+Y', F: [0, 1, 0],  R: [1, 0, 0],  D: [0, 0, 1] },
  { key: '-Y', F: [0, -1, 0], R: [1, 0, 0],  D: [0, 0, -1] },
  { key: '+Z', F: [0, 0, 1],  R: [1, 0, 0],  D: [0, -1, 0] },
  { key: '-Z', F: [0, 0, -1], R: [-1, 0, 0], D: [0, -1, 0] },
];

const xform3 = (M, q) => [
  M[0] * q[0] + M[1] * q[1] + M[2] * q[2],
  M[3] * q[0] + M[4] * q[1] + M[5] * q[2],
  M[6] * q[0] + M[7] * q[1] + M[8] * q[2],
];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm3 = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

// ---- Reusable typed scratch buffers for zero-GC cubemap baking ----
let _sCap = 256;
let _wPx = new Float64Array(_sCap), _wPy = new Float64Array(_sCap), _wPz = new Float64Array(_sCap);
let _wNx = new Float64Array(_sCap), _wNy = new Float64Array(_sCap), _wNz = new Float64Array(_sCap);
let _lX = new Float64Array(_sCap), _lY = new Float64Array(_sCap);
let _rX = new Float64Array(_sCap), _rY = new Float64Array(_sCap);

// Separate scratch buffers for traceFacePoly so emitClippedSeg / traceFaceSphereDisc called from
// inside traceLoadedRibbon NEVER clobber the active ribbon buffers (_wPx/_wPy/_wPz/_wNx).
let _fpCap = 256;
let _fpPx = new Float64Array(_fpCap), _fpPy = new Float64Array(_fpCap), _fpPz = new Float64Array(_fpCap);
let _fpD = new Float64Array(_fpCap);
let _pXs = new Float64Array(_fpCap), _pYs = new Float64Array(_fpCap);

function ensureBakeScratch(n) {
  if (n <= _sCap) return;
  _sCap = Math.max(n + 64, _sCap * 2);
  _wPx = new Float64Array(_sCap); _wPy = new Float64Array(_sCap); _wPz = new Float64Array(_sCap);
  _wNx = new Float64Array(_sCap); _wNy = new Float64Array(_sCap); _wNz = new Float64Array(_sCap);
  _lX = new Float64Array(_sCap); _lY = new Float64Array(_sCap);
  _rX = new Float64Array(_sCap); _rY = new Float64Array(_sCap);
}

function ensurePolyScratch(n) {
  if (n <= _fpCap) return;
  _fpCap = Math.max(n + 64, _fpCap * 2);
  _fpPx = new Float64Array(_fpCap); _fpPy = new Float64Array(_fpCap); _fpPz = new Float64Array(_fpCap);
  _fpD = new Float64Array(_fpCap);
  _pXs = new Float64Array(_fpCap); _pYs = new Float64Array(_fpCap);
}

// ---- Precomputed Canonical S^2 Ribbon Geometry ----

const RIBBON_CLIP = 0.30;
// A cubemap face covers dot(p, F) >= 1/sqrt(3) (~0.577), with clip margin at 0.30 (~72.5 deg).
// A spherical cap of angular radius `ang` around center C can touch a face only if
// dot(C, F) >= cos(min(pi, acos(0.28) + ang)).
const ACOS_FACE_CLIP = Math.acos(0.28);

/**
 * Precompute subdivided unit-sphere centerline (px,py,pz), unit transverse normal (nx,ny,nz),
 * and bounding spherical cap (cx,cy,cz,ang) ONCE for a polyline on S^2.
 * Orthogonal transforms T in O(3) map both p and n linearly with zero re-subdivision or trig!
 */
function buildBaseRibbon(pts, closed) {
  if (!pts || pts.length < 2) return null;
  const srcLen = pts.length;
  const sub = [];
  const segCount = closed ? srcLen : srcLen - 1;
  for (let i = 0; i < segCount; i++) {
    const a = pts[i], b = pts[(i + 1) % srcLen];
    const ch = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const steps = ch > 0.14 ? Math.min(12, Math.ceil(ch / 0.14)) : 1;
    for (let s = 0; s < steps; s++) {
      if (s === 0) {
        sub.push(a);
      } else {
        const t = s / steps;
        sub.push(norm3([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])]));
      }
    }
  }
  if (!closed) sub.push(pts[srcLen - 1]);
  const m = sub.length;
  if (m < 2) return null;

  const px = new Float64Array(m), py = new Float64Array(m), pz = new Float64Array(m);
  const nx = new Float64Array(m), ny = new Float64Array(m), nz = new Float64Array(m);
  let sx = 0, sy = 0, sz = 0;

  for (let i = 0; i < m; i++) {
    const p = sub[i];
    const x = p[0], y = p[1], z = p[2];
    px[i] = x; py[i] = y; pz[i] = z;
    sx += x; sy += y; sz += z;

    const prev = i > 0 ? sub[i - 1] : (closed ? sub[m - 1] : p);
    const next = i + 1 < m ? sub[i + 1] : (closed ? sub[0] : p);
    let tx = next[0] - prev[0], ty = next[1] - prev[1], tz = next[2] - prev[2];
    const dtp = tx * x + ty * y + tz * z;
    tx -= dtp * x; ty -= dtp * y; tz -= dtp * z;
    let tl = Math.hypot(tx, ty, tz);
    if (!(tl > 1e-8)) {
      if (Math.abs(z) < 0.9) { tx = -y; ty = x; tz = 0; }
      else { tx = 0; ty = z; tz = -y; }
      tl = Math.hypot(tx, ty, tz) || 1;
    }
    tx /= tl; ty /= tl; tz /= tl;
    nx[i] = y * tz - z * ty;
    ny[i] = z * tx - x * tz;
    nz[i] = x * ty - y * tx;
  }

  // Bounding spherical cap around centroid (if centroid is near zero, e.g. great circle, disable culling)
  const sl = Math.hypot(sx, sy, sz);
  let cx = 0, cy = 0, cz = 1, boundAng = Math.PI;
  if (sl > 1e-4 * m) {
    cx = sx / sl; cy = sy / sl; cz = sz / sl;
    let minDot = 1;
    for (let i = 0; i < m; i++) {
      const d = px[i] * cx + py[i] * cy + pz[i] * cz;
      if (d < minDot) minDot = d;
    }
    boundAng = Math.acos(Math.max(-1, Math.min(1, minDot)));
  }

  return { m, closed, px, py, pz, nx, ny, nz, cx, cy, cz, boundAng };
}

/** O(1) spherical cap test: can a ribbon of center (cx,cy,cz) & radius (boundAng + pad) touch `face`? */
function capHitsFace(cx, cy, cz, boundAng, padAng, face) {
  const tot = ACOS_FACE_CLIP + boundAng + padAng;
  if (tot >= Math.PI) return true;
  const F = face.F;
  return cx * F[0] + cy * F[1] + cz * F[2] >= Math.cos(tot);
}

// ---- Gnomonic Cubemap Face Geometry Helpers ----

/**
 * Project a 3D unit-sphere closed polygon onto a cubemap face (clipping against dot(p, F) >= 0.28).
 */
function traceFacePoly(path, pts, M, face, S, round = false) {
  if (!pts || pts.length < 3) return false;
  const m = pts.length;
  const F = face.F, R = face.R, D = face.D;
  const F0 = F[0], F1 = F[1], F2 = F[2];
  const R0 = R[0], R1 = R[1], R2 = R[2];
  const D0 = D[0], D1 = D[1], D2 = D[2];
  const CLIP = 0.28;

  ensurePolyScratch(m + 8);
  let anyIn = false, allIn = true;
  const m0 = M ? M[0] : 0, m1 = M ? M[1] : 0, m2 = M ? M[2] : 0;
  const m3 = M ? M[3] : 0, m4 = M ? M[4] : 0, m5 = M ? M[5] : 0;
  const m6 = M ? M[6] : 0, m7 = M ? M[7] : 0, m8 = M ? M[8] : 0;

  for (let i = 0; i < m; i++) {
    const q = pts[i];
    let x, y, z;
    if (M) {
      x = m0 * q[0] + m1 * q[1] + m2 * q[2];
      y = m3 * q[0] + m4 * q[1] + m5 * q[2];
      z = m6 * q[0] + m7 * q[1] + m8 * q[2];
    } else {
      x = q[0]; y = q[1]; z = q[2];
    }
    const d = x * F0 + y * F1 + z * F2;
    _fpPx[i] = x; _fpPy[i] = y; _fpPz[i] = z; _fpD[i] = d;
    if (d >= CLIP) anyIn = true; else allIn = false;
  }
  if (!anyIn) return false;

  const halfS = 0.5 * S;
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  let n = 0;

  if (allIn) {
    n = m;
    for (let i = 0; i < m; i++) {
      const invZ = 1 / _fpD[i];
      const u = (_fpPx[i] * R0 + _fpPy[i] * R1 + _fpPz[i] * R2) * invZ;
      const v = (_fpPx[i] * D0 + _fpPy[i] * D1 + _fpPz[i] * D2) * invZ;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
      _pXs[i] = halfS * (1 + u);
      _pYs[i] = halfS * (1 + v);
    }
  } else {
    const pushPt = (x, y, z, d) => {
      const invZ = 1 / d;
      const u = (x * R0 + y * R1 + z * R2) * invZ;
      const v = (x * D0 + y * D1 + z * D2) * invZ;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
      _pXs[n] = halfS * (1 + u);
      _pYs[n] = halfS * (1 + v);
      n++;
    };
    for (let i = 0; i < m; i++) {
      const ni = i + 1 === m ? 0 : i + 1;
      const dA = _fpD[i], dB = _fpD[ni];
      const inA = dA >= CLIP, inB = dB >= CLIP;
      if (inA) pushPt(_fpPx[i], _fpPy[i], _fpPz[i], dA);
      if (inA !== inB) {
        const t = (CLIP - dA) / (dB - dA);
        pushPt(
          _fpPx[i] + t * (_fpPx[ni] - _fpPx[i]),
          _fpPy[i] + t * (_fpPy[ni] - _fpPy[i]),
          _fpPz[i] + t * (_fpPz[ni] - _fpPz[i]),
          CLIP,
        );
      }
    }
    if (n < 3) return false;
  }

  if (maxU < -1.08 || minU > 1.08 || maxV < -1.08 || minV > 1.08) return false;

  if (round && allIn && n >= 4) {
    path.moveTo(0.5 * (_pXs[n - 1] + _pXs[0]), 0.5 * (_pYs[n - 1] + _pYs[0]));
    for (let i = 0; i < n; i++) {
      const ni = i + 1 === n ? 0 : i + 1;
      path.quadraticCurveTo(_pXs[i], _pYs[i], 0.5 * (_pXs[i] + _pXs[ni]), 0.5 * (_pYs[i] + _pYs[ni]));
    }
    path.closePath();
    return true;
  }

  path.moveTo(_pXs[0], _pYs[0]);
  for (let i = 1; i < n; i++) path.lineTo(_pXs[i], _pYs[i]);
  path.closePath();
  return true;
}

/**
 * Transform a precomputed base ribbon by optional orthogonal matrix M into the scratch buffers
 * (_wPx/y/z, _wNx/y/z). Call ONCE per (copy, face), then trace 1 or more half-widths (e.g. border + body)!
 */
function loadRibbonWorld(base, M) {
  const m = base.m;
  ensureBakeScratch(m + 8);
  const bPx = base.px, bPy = base.py, bPz = base.pz;
  const bNx = base.nx, bNy = base.ny, bNz = base.nz;
  if (!M) {
    for (let i = 0; i < m; i++) {
      _wPx[i] = bPx[i]; _wPy[i] = bPy[i]; _wPz[i] = bPz[i];
      _wNx[i] = bNx[i]; _wNy[i] = bNy[i]; _wNz[i] = bNz[i];
    }
    return m;
  }
  const m0 = M[0], m1 = M[1], m2 = M[2];
  const m3 = M[3], m4 = M[4], m5 = M[5];
  const m6 = M[6], m7 = M[7], m8 = M[8];
  const detM = m0 * (m4 * m8 - m5 * m7) - m1 * (m3 * m8 - m5 * m6) + m2 * (m3 * m7 - m4 * m6);
  const flipOrder = detM < 0;
  for (let i = 0; i < m; i++) {
    const outIdx = flipOrder ? m - 1 - i : i;
    const x = bPx[i], y = bPy[i], z = bPz[i];
    _wPx[outIdx] = m0 * x + m1 * y + m2 * z;
    _wPy[outIdx] = m3 * x + m4 * y + m5 * z;
    _wPz[outIdx] = m6 * x + m7 * y + m8 * z;
    const nx = bNx[i], ny = bNy[i], nz = bNz[i];
    _wNx[outIdx] = m0 * nx + m1 * ny + m2 * nz;
    _wNy[outIdx] = m3 * nx + m4 * ny + m5 * nz;
    _wNz[outIdx] = m6 * nx + m7 * ny + m8 * nz;
  }
  return m;
}

/** Draw a small spherical cap (disc of angular radius `angRad`) onto a cubemap face. */
function traceFaceSphereDisc(path, cx, cy, cz, angRad, face, S, segs = 10) {
  const F = face.F;
  if (cx * F[0] + cy * F[1] + cz * F[2] < RIBBON_CLIP) return false;
  let e1x, e1y, e1z;
  if (Math.abs(cz) < 0.9) { e1x = -cy; e1y = cx; e1z = 0; }
  else { e1x = 0; e1y = cz; e1z = -cy; }
  const l1 = Math.hypot(e1x, e1y, e1z) || 1;
  e1x /= l1; e1y /= l1; e1z /= l1;
  const e2x = cy * e1z - cz * e1y;
  const e2y = cz * e1x - cx * e1z;
  const e2z = cx * e1y - cy * e1x;
  const c = Math.cos(angRad), s = Math.sin(angRad);
  const poly = new Array(segs);
  for (let i = 0; i < segs; i++) {
    const a = (TAU * i) / segs;
    const ca = Math.cos(a), sa = Math.sin(a);
    poly[i] = [
      c * cx + s * (ca * e1x + sa * e2x),
      c * cy + s * (ca * e1y + sa * e2y),
      c * cz + s * (ca * e1z + sa * e2z),
    ];
  }
  return traceFacePoly(path, poly, null, face, S, false);
}

/**
 * Emit a uniform-angular-width spherical ribbon already loaded into (_wPx/y/z, _wNx/y/z) onto `path`.
 * Fast path (all vertices inside z >= CLIP): emits 1–2 continuous rail subpaths instead of m quads!
 * Boundary-crossing path (great circles / edge straddlers): emits continuous clipped runs!
 */
function traceLoadedRibbon(path, m, closed, halfAng, face, S, roundCaps = false) {
  if (m < 2 || !(halfAng > 0)) return false;
  const F = face.F, R = face.R, D = face.D;
  const F0 = F[0], F1 = F[1], F2 = F[2];
  const R0 = R[0], R1 = R[1], R2 = R[2];
  const D0 = D[0], D1 = D[1], D2 = D[2];
  const cosH = Math.cos(halfAng), sinH = Math.sin(halfAng);
  const halfS = 0.5 * S;

  let anyIn = false, allIn = true;
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;

  for (let i = 0; i < m; i++) {
    const px = _wPx[i], py = _wPy[i], pz = _wPz[i];
    const nx = _wNx[i], ny = _wNy[i], nz = _wNz[i];
    const lx = cosH * px + sinH * nx, ly = cosH * py + sinH * ny, lz = cosH * pz + sinH * nz;
    const rx = cosH * px - sinH * nx, ry = cosH * py - sinH * ny, rz = cosH * pz - sinH * nz;
    const zL = lx * F0 + ly * F1 + lz * F2;
    const zR = rx * F0 + ry * F1 + rz * F2;
    if (zL >= RIBBON_CLIP && zR >= RIBBON_CLIP) {
      anyIn = true;
      const invL = 1 / zL, invR = 1 / zR;
      const uL = (lx * R0 + ly * R1 + lz * R2) * invL;
      const vL = (lx * D0 + ly * D1 + lz * D2) * invL;
      const uR = (rx * R0 + ry * R1 + rz * R2) * invR;
      const vR = (rx * D0 + ry * D1 + rz * D2) * invR;
      if (uL < minU) minU = uL; if (uL > maxU) maxU = uL;
      if (uR < minU) minU = uR; if (uR > maxU) maxU = uR;
      if (vL < minV) minV = vL; if (vL > maxV) maxV = vL;
      if (vR < minV) minV = vR; if (vR > maxV) maxV = vR;
      _lX[i] = halfS * (1 + uL); _lY[i] = halfS * (1 + vL);
      _rX[i] = halfS * (1 + uR); _rY[i] = halfS * (1 + vR);
    } else {
      allIn = false;
      if (zL >= RIBBON_CLIP - 0.12 || zR >= RIBBON_CLIP - 0.12) anyIn = true;
      _lX[i] = NaN;
    }
  }

  if (!anyIn) return false;

  // Fast continuous 2-rail path (~95% of all collars/pebbles/rings/ripples/segments)
  if (allIn) {
    if (maxU < -1.08 || minU > 1.08 || maxV < -1.08 || minV > 1.08) return false;
    if (closed) {
      path.moveTo(_lX[0], _lY[0]);
      for (let i = 1; i < m; i++) path.lineTo(_lX[i], _lY[i]);
      path.closePath();
      path.moveTo(_rX[m - 1], _rY[m - 1]);
      for (let i = m - 2; i >= 0; i--) path.lineTo(_rX[i], _rY[i]);
      path.closePath();
    } else {
      path.moveTo(_lX[0], _lY[0]);
      for (let i = 1; i < m; i++) path.lineTo(_lX[i], _lY[i]);
      for (let i = m - 1; i >= 0; i--) path.lineTo(_rX[i], _rY[i]);
      path.closePath();
    }
    if (roundCaps && !closed) {
      traceFaceSphereDisc(path, _wPx[0], _wPy[0], _wPz[0], halfAng, face, S, 10);
      traceFaceSphereDisc(path, _wPx[m - 1], _wPy[m - 1], _wPz[m - 1], halfAng, face, S, 10);
    }
    return true;
  }

  // Straddling path (great circles & ribbons crossing z = RIBBON_CLIP):
  // Emit contiguous runs of in-bounds vertices as ONE strip polygon per run, plus clipped edge quads at cut ends.
  let drew = false;
  const nSegs = closed ? m : m - 1;
  let runStart = -1;

  const flushRun = (startIdx, endIdx) => {
    const cnt = endIdx - startIdx + 1;
    if (cnt < 2) return;
    let rMinX = Infinity, rMaxX = -Infinity, rMinY = Infinity, rMaxY = -Infinity;
    for (let k = startIdx; k <= endIdx; k++) {
      const idx = k % m;
      const lx = _lX[idx], ly = _lY[idx], rx = _rX[idx], ry = _rY[idx];
      if (lx < rMinX) rMinX = lx; if (lx > rMaxX) rMaxX = lx;
      if (rx < rMinX) rMinX = rx; if (rx > rMaxX) rMaxX = rx;
      if (ly < rMinY) rMinY = ly; if (ly > rMaxY) rMaxY = ly;
      if (ry < rMinY) rMinY = ry; if (ry > rMaxY) rMaxY = ry;
    }
    const pad = 0.08 * halfS;
    if (rMaxX < -pad || rMinX > S + pad || rMaxY < -pad || rMinY > S + pad) return;
    const i0 = startIdx % m;
    path.moveTo(_lX[i0], _lY[i0]);
    for (let k = startIdx + 1; k <= endIdx; k++) {
      const idx = k % m;
      path.lineTo(_lX[idx], _lY[idx]);
    }
    for (let k = endIdx; k >= startIdx; k--) {
      const idx = k % m;
      path.lineTo(_rX[idx], _rY[idx]);
    }
    path.closePath();
    drew = true;
  };

  const emitClippedSeg = (a, b) => {
    const aLx = cosH * _wPx[a] + sinH * _wNx[a], aLy = cosH * _wPy[a] + sinH * _wNy[a], aLz = cosH * _wPz[a] + sinH * _wNz[a];
    const bLx = cosH * _wPx[b] + sinH * _wNx[b], bLy = cosH * _wPy[b] + sinH * _wNy[b], bLz = cosH * _wPz[b] + sinH * _wNz[b];
    const bRx = cosH * _wPx[b] - sinH * _wNx[b], bRy = cosH * _wPy[b] - sinH * _wNy[b], bRz = cosH * _wPz[b] - sinH * _wNz[b];
    const aRx = cosH * _wPx[a] - sinH * _wNx[a], aRy = cosH * _wPy[a] - sinH * _wNy[a], aRz = cosH * _wPz[a] - sinH * _wNz[a];
    const z0 = aLx * F0 + aLy * F1 + aLz * F2;
    const z1 = bLx * F0 + bLy * F1 + bLz * F2;
    const z2 = bRx * F0 + bRy * F1 + bRz * F2;
    const z3 = aRx * F0 + aRy * F1 + aRz * F2;
    if (z0 < RIBBON_CLIP && z1 < RIBBON_CLIP && z2 < RIBBON_CLIP && z3 < RIBBON_CLIP) return;
    const q = [[aLx, aLy, aLz], [bLx, bLy, bLz], [bRx, bRy, bRz], [aRx, aRy, aRz]];
    if (traceFacePoly(path, q, null, face, S, false)) drew = true;
  };

  for (let i = 0; i < nSegs; i++) {
    const ni = (i + 1) % m;
    const okA = _lX[i] === _lX[i];
    const okB = _lX[ni] === _lX[ni];
    if (okA && okB) {
      if (runStart < 0) runStart = i;
    } else {
      if (runStart >= 0) { flushRun(runStart, i); runStart = -1; }
      emitClippedSeg(i, ni);
    }
  }
  if (runStart >= 0) flushRun(runStart, nSegs);

  if (roundCaps && !closed) {
    if (_wPx[0] * F0 + _wPy[0] * F1 + _wPz[0] * F2 >= RIBBON_CLIP) {
      if (traceFaceSphereDisc(path, _wPx[0], _wPy[0], _wPz[0], halfAng, face, S, 10)) drew = true;
    }
    if (_wPx[m - 1] * F0 + _wPy[m - 1] * F1 + _wPz[m - 1] * F2 >= RIBBON_CLIP) {
      if (traceFaceSphereDisc(path, _wPx[m - 1], _wPy[m - 1], _wPz[m - 1], halfAng, face, S, 10)) drew = true;
    }
  }
  return drew;
}

/** Trace a closed/open spherical ribbon (with optional O(3) matrix M) onto cubemap face `faceIdx` into `path`. */
export function traceSphereRibbonOnFace(pts, M, closed, halfAng, faceIdx, S, path, roundCaps = false) {
  const base = buildBaseRibbon(pts, closed);
  if (!base) return false;
  const face = CUBE_FACES[faceIdx];
  if (!face) return false;
  const m = loadRibbonWorld(base, M);
  return traceLoadedRibbon(path, m, closed, halfAng, face, S, roundCaps);
}

/** Precompute dashed piece ribbons ONCE for mirrors (open) or antipodal glides (closed) on S^2. */
export function buildDashedRibbons(pts, dashAng, gapAng, closed = true) {
  if (!pts || pts.length < 2) return [];
  const m = pts.length;
  const nSeg = closed ? m : m - 1;
  const dash = Math.max(1e-4, Number.isFinite(dashAng) ? dashAng : 0.04);
  const gap = Math.max(1e-4, Number.isFinite(gapAng) ? gapAng : 0.04);
  const period = dash + gap;
  const out = [];
  let dist = 0;
  for (let i = 0; i < nSeg; i++) {
    const a = pts[i], b = pts[(i + 1) % m];
    const segLen = 2 * Math.asin(Math.min(1, 0.5 * Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])));
    if (!(segLen > 1e-6)) continue;
    let pos = 0, guard = 0;
    while (pos < segLen - 1e-6 && ++guard < 2000) {
      const phase = ((dist + pos) % period + period) % period;
      if (phase < dash - 1e-7) {
        const take = Math.max(1e-5, Math.min(segLen - pos, dash - phase));
        const t0 = pos / segLen, t1 = Math.min(1, (pos + take) / segLen);
        const p0 = norm3([a[0] + t0 * (b[0] - a[0]), a[1] + t0 * (b[1] - a[1]), a[2] + t0 * (b[2] - a[2])]);
        const p1 = norm3([a[0] + t1 * (b[0] - a[0]), a[1] + t1 * (b[1] - a[1]), a[2] + t1 * (b[2] - a[2])]);
        const rb = buildBaseRibbon([p0, p1], false);
        if (rb) out.push(rb);
        pos += take;
      } else {
        pos += Math.max(1e-5, Math.min(segLen - pos, period - phase));
      }
    }
    dist += segLen;
  }
  return out;
}

/**
 * Draw a cone/corner mark at canonical S^2 point `p` with frame `T` onto a cubemap face using
 * the exact local 2x2 gnomonic Jacobian so marks stay 100% conformal across cube edges & corners.
 */
function drawFaceMark(ctx, c, ord, angRad, ink, ground, face, S) {
  const p = c.p;
  if (!p) return;
  const F = face.F, R = face.R, D = face.D;
  const z = p[0] * F[0] + p[1] * F[1] + p[2] * F[2];
  if (z < 0.42) return;
  const invZ = 1 / z;
  const pR = p[0] * R[0] + p[1] * R[1] + p[2] * R[2];
  const pD = p[0] * D[0] + p[1] * D[1] + p[2] * D[2];
  const u = pR * invZ;
  const v = pD * invZ;
  if (Math.abs(u) > 1.18 || Math.abs(v) > 1.18) return;

  const halfS = 0.5 * S;
  const cx = halfS * (1 + u);
  const cy = halfS * (1 + v);

  let e1, e2;
  if (c.T) {
    e1 = [c.T[0], c.T[3], c.T[6]];
    e2 = [-c.T[1], -c.T[4], -c.T[7]];
  } else {
    const ref = Math.abs(p[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    e1 = norm3(cross3(ref, p));
    e2 = cross3(e1, p);
  }
  const k = halfS * invZ * invZ;
  const e1F = dot3(e1, F), e1R = dot3(e1, R), e1D = dot3(e1, D);
  const e2F = dot3(e2, F), e2R = dot3(e2, R), e2D = dot3(e2, D);
  const UNIT_R = 10;
  const sc = (angRad / UNIT_R) * k;

  ctx.save();
  ctx.setTransform(
    (e1R * z - pR * e1F) * sc,
    (e1D * z - pD * e1F) * sc,
    (e2R * z - pR * e2F) * sc,
    (e2D * z - pD * e2F) * sc,
    cx,
    cy,
  );
  if (isRingOrder(ord)) {
    markBadge(ctx, ord, 0, 0, UNIT_R, ink, ground);
  } else {
    ctx.beginPath();
    if (marked(ord)) markShape(ctx, ord, 0, 0, UNIT_R, 0);
    else ctx.arc(0, 0, UNIT_R, 0, TAU);
    ctx.fillStyle = ink;
    ctx.globalAlpha = MARK_FADE;
    ctx.fill();
  }
  ctx.restore();
}

// ---- WebGL2 Shaders ----

const FULLSCREEN_VS = `#version 300 es
precision highp float;
void main() {
  float x = float((gl_VertexID & 1) << 2) - 1.0;
  float y = float((gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(x, y, 0.0, 1.0);
}`;

// Tight circumscribed 12-gon bounding mesh for 3D Globe (skips all background pixels without discard!)
// and fullscreen triangle when uMeshMode == 0 (Stereographic & Peirce Quincuncial).
const GLOBE_MESH_VS = `#version 300 es
precision highp float;
precision highp int;
uniform int uMeshMode;
uniform vec2 uCenter;
uniform vec2 uCssSize;
uniform float uMeshR;
void main() {
  if (uMeshMode == 0) {
    float x = float((gl_VertexID & 1) << 2) - 1.0;
    float y = float((gl_VertexID & 2) << 1) - 1.0;
    gl_Position = vec4(x, y, 0.0, 1.0);
    return;
  }
  int tri = gl_VertexID / 3;
  int s = tri + (gl_VertexID - tri * 3);
  int k = (s & 1) == 0 ? ((12 - (s >> 1)) % 12) : ((s + 1) >> 1);
  float a = float(k) * 0.5235987755982988;
  vec2 p = uCenter + uMeshR * vec2(cos(a), sin(a));
  gl_Position = vec4((p.x / uCssSize.x) * 2.0 - 1.0, (p.y / uCssSize.y) * 2.0 - 1.0, 0.0, 1.0);
}`;

const GLOBE_SHADE_GLSL = `
vec3 linToSrgb(vec3 c) {
  vec3 cl = max(c, vec3(0.0));
  vec3 lo = 12.92 * cl;
  vec3 hi = 1.055 * pow(cl, vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), cl));
}

// Viewer-locked 3D globe highlight + Lambertian/Fresnel/specular shading (light + dark mode pebbles keep 3D relief)
vec3 applyGlobeLighting(vec3 rgbLin, vec2 cssPos, vec2 center, float rpx, vec3 hiTintLin, float dark) {
  vec2 q = (cssPos - center) / max(1.0, rpx);
  float r2 = dot(q, q);
  vec3 n = vec3(q.x, q.y, sqrt(max(0.0, 1.0 - min(1.0, r2))));
  vec3 L = normalize(vec3(-0.42, 0.48, 0.77));
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  float ndl = max(0.0, dot(n, L));
  float diff = mix(dark > 0.5 ? 0.72 : 0.86, dark > 0.5 ? 1.18 : 1.08, ndl);
  float fres = pow(max(0.0, 1.0 - n.z), 2.6);
  float spec = pow(max(0.0, dot(n, H)), 26.0);
  vec3 lit = rgbLin * diff + mix(rgbLin, hiTintLin, 0.35) * (dark > 0.5 ? 0.16 : 0.10) * spec;
  vec2 shCenter = center + vec2(-0.18 * rpx, 0.18 * rpx);
  float dSh = clamp((length(cssPos - shCenter) - 0.55 * rpx) / (0.45 * rpx), 0.0, 1.0);
  float rimAmt = dark > 0.5 ? 0.34 : 0.14;
  lit *= (1.0 - rimAmt * dSh * dSh) * (1.0 - (dark > 0.5 ? 0.16 : 0.08) * fres);
  return max(lit, vec3(0.0));
}
`;

// Pure 3D Globe Rest / Sharp shader: 4-tap RGSSAA directly from mipmapped SRGB8_ALPHA8 cubemap.
// Kept separate from PEIRCE_GLSL so initial 3D Globe load compiles in < 5 ms (no Jacobi theta trig loops!).
const SPHERE_REST_FS = `#version 300 es
precision highp float;
precision highp int;
uniform samplerCube uCube;
uniform mat3 uViewT;       // V^T: screen S^2 -> canonical S^2
uniform vec2 uCenter;      // (cx, H - cy) Y-up CSS px
uniform float uRpx;
uniform vec2 uCssSize;
uniform vec2 uDstInv;
uniform float uDpr;
uniform float uDark;
uniform vec3 uHiTintLin;
uniform vec3 uRimColLin;
uniform float uInvSpan;
out vec4 o;
${GLOBE_SHADE_GLSL}

vec3 sampleGlobeAt(vec2 cssPos) {
  vec2 q = (cssPos - uCenter) / uRpx;
  float r2 = dot(q, q);
  if (r2 >= 0.9999) {
    q *= inversesqrt(max(1e-8, r2)) * 0.9999;
    r2 = dot(q, q);
  }
  vec3 p = vec3(q.x, q.y, sqrt(max(0.0, 1.0 - r2)));
  return texture(uCube, uViewT * p).rgb;
}

void main() {
  vec2 cssPos = (gl_FragCoord.xy * uDstInv) * uCssSize;
  float px = 1.0 / max(1.0, uDpr);
  float dRim = length(cssPos - uCenter) - uRpx;
  float rimCov = clamp(0.5 - dRim * uDpr, 0.0, 1.0);
  float rimLine = clamp(0.5 - (abs(dRim) - 0.65) * uDpr, 0.0, 1.0);
  if (rimCov <= 0.002 && rimLine <= 0.002) discard;

  vec3 rgbLin = 0.25 * (
    sampleGlobeAt(cssPos + vec2( 0.375,  0.125) * px) +
    sampleGlobeAt(cssPos + vec2(-0.375, -0.125) * px) +
    sampleGlobeAt(cssPos + vec2(-0.125,  0.375) * px) +
    sampleGlobeAt(cssPos + vec2( 0.125, -0.375) * px)
  );
  rgbLin = applyGlobeLighting(rgbLin, cssPos, uCenter, uRpx, uHiTintLin, uDark);

  vec3 srgb = linToSrgb(rgbLin);
  vec3 rimSrgb = linToSrgb(uRimColLin);
  vec4 outC = vec4(srgb * rimCov, rimCov);
  outC = vec4(rimSrgb * rimLine, rimLine) + outC * (1.0 - rimLine);
  o = outC;
}`;

// Stereographic (1) & Peirce Quincuncial (2) Rest / Sharp shader (compiled lazily only when leaving 3D Globe)
const SPHERE_CHART_REST_FS = `#version 300 es
precision highp float;
precision highp int;
uniform samplerCube uCube;
uniform sampler2D uPeirceLut;
uniform int uSphereChart;  // 1 = stereo, 2 = peirce
uniform int uUsePeirceLut;
uniform mat3 uViewT;
uniform vec2 uCenter;
uniform float uSphereScale;
uniform vec2 uPeircePan;
uniform vec2 uCssSize;
uniform vec2 uDstInv;
uniform float uDpr;
out vec4 o;
${GLOBE_SHADE_GLSL}
${PEIRCE_GLSL}
${PEIRCE_LUT_GLSL}

vec3 sampleStereoAt(vec2 cssPos) {
  vec2 uv = (cssPos - uCenter) / uSphereScale;
  float r2 = dot(uv, uv);
  vec3 p = vec3(2.0 * uv, 1.0 - r2) / (1.0 + r2);
  return texture(uCube, uViewT * p).rgb;
}

vec3 samplePeirceAt(vec2 cssPos) {
  vec2 z = (cssPos - uCenter) / uSphereScale - uPeircePan;
  vec3 p = peirceToS2Fast(z, uPeirceLut, uUsePeirceLut);
  return texture(uCube, uViewT * p).rgb;
}

void main() {
  vec2 cssPos = (gl_FragCoord.xy * uDstInv) * uCssSize;
  float px = 1.0 / max(1.0, uDpr);
  vec3 rgbLin;
  if (uSphereChart == 1) {
    rgbLin = 0.25 * (
      sampleStereoAt(cssPos + vec2( 0.375,  0.125) * px) +
      sampleStereoAt(cssPos + vec2(-0.375, -0.125) * px) +
      sampleStereoAt(cssPos + vec2(-0.125,  0.375) * px) +
      sampleStereoAt(cssPos + vec2( 0.125, -0.375) * px)
    );
  } else {
    rgbLin = 0.25 * (
      samplePeirceAt(cssPos + vec2( 0.375,  0.125) * px) +
      samplePeirceAt(cssPos + vec2(-0.375, -0.125) * px) +
      samplePeirceAt(cssPos + vec2(-0.125,  0.375) * px) +
      samplePeirceAt(cssPos + vec2( 0.125, -0.375) * px)
    );
  }
  o = vec4(linToSrgb(rgbLin), 1.0);
}`;

// Coprime 2-Pass Tent Blur — Pass 1: integrate uCube over [-0.5T, +0.5T] into stereographic-padded FBO
const SPHERE_TENT_PASS1_FS = `#version 300 es
precision highp float;
precision highp int;
uniform samplerCube uCube;
uniform mat3 uStartCan;    // V^T * exp((tau0 + 0.5*dt) * omega)
uniform mat3 uStepCan;     // V^T * exp(dt * omega) * V
uniform int uTaps;
uniform vec2 uDstInv;
uniform float uDstSrgb;    // 1.0 when target is SRGB8_ALPHA8 (hardware encodes), 0.0 for RGBA8 fallback
uniform float uRmax;       // stereographic half-width covered by tmpFbo (1.35 globe, 1.65 stereo)
out vec4 o;

vec3 linToSrgbP1(vec3 c) {
  vec3 cl = max(c, vec3(0.0));
  return mix(12.92 * cl, 1.055 * pow(cl, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), cl));
}

void main() {
  vec2 uv = gl_FragCoord.xy * uDstInv;
  float rMax = uRmax > 0.01 ? uRmax : ${STEREO_RMAX.toFixed(4)};
  vec2 s = (uv * 2.0 - 1.0) * rMax;
  float r2 = dot(s, s);
  float inv1 = 1.0 / (1.0 + r2);
  vec3 pScreen = vec3(2.0 * s * inv1, (1.0 - r2) * inv1);

  vec3 q = uStartCan * pScreen;
  vec3 acc = vec3(0.0);
  for (int j = 0; j < 12; j++) {
    if (j >= uTaps) break;
    acc += texture(uCube, q).rgb;
    q = uStepCan * q;
  }
  vec3 avg = acc / float(uTaps);
  o = vec4(uDstSrgb > 0.5 ? avg : linToSrgbP1(avg), 1.0);
}`;

// Coprime 2-Pass Tent Blur — Pass 2: integrate Pass-1 stereographic FBO over [0, T] -> exact sinc^2 Tent shutter!
const SPHERE_TENT_PASS2_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uTmp;
uniform samplerCube uCube;
uniform mat3 uViewT;
uniform mat3 uStartRot;    // exp((tau0 + 0.5*dt) * omega)
uniform mat3 uStepRot;     // exp(dt * omega)
uniform int uTaps;
uniform float uSrcSrgb;    // 1.0 when uTmp is SRGB8_ALPHA8 (hardware decodes), 0.0 for RGBA8 fallback
uniform vec2 uCenter;
uniform float uRpx;
uniform vec2 uCssSize;
uniform vec2 uDstInv;
uniform float uDpr;
uniform float uDark;
uniform vec3 uHiTintLin;
uniform vec3 uRimColLin;
uniform float uInvSpan;
out vec4 o;
${GLOBE_SHADE_GLSL}

vec3 srgbToLinP2(vec3 c) {
  vec3 cl = max(c, vec3(0.0));
  return mix(cl / 12.92, pow((cl + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), cl));
}

void main() {
  vec2 cssPos = (gl_FragCoord.xy * uDstInv) * uCssSize;
  float dRim = length(cssPos - uCenter) - uRpx;
  float rimCov = clamp(0.5 - dRim * uDpr, 0.0, 1.0);
  float rimLine = clamp(0.5 - (abs(dRim) - 0.65) * uDpr, 0.0, 1.0);
  if (rimCov <= 0.002 && rimLine <= 0.002) discard;

  vec2 q = (cssPos - uCenter) / uRpx;
  float r2 = dot(q, q);
  if (r2 >= 0.9999) {
    q *= inversesqrt(max(1e-8, r2)) * 0.9999;
    r2 = dot(q, q);
  }
  vec3 pScreen = vec3(q.x, q.y, sqrt(max(0.0, 1.0 - r2)));
  vec3 pj = uStartRot * pScreen;
  vec3 acc = vec3(0.0);
  float invSpan = uInvSpan > 0.001 ? uInvSpan : ${(0.5 / STEREO_RMAX).toFixed(8)};
  for (int j = 0; j < 12; j++) {
    if (j >= uTaps) break;
    float den = 1.0 + pj.z;
    if (den > 0.56) {
      vec2 s = pj.xy / den;
      vec2 uv = 0.5 + s * invSpan;
      if (uv.x >= 0.002 && uv.x <= 0.998 && uv.y >= 0.002 && uv.y <= 0.998) {
        vec3 tCol = texture(uTmp, uv).rgb;
        acc += uSrcSrgb > 0.5 ? tCol : srgbToLinP2(tCol);
      } else {
        acc += texture(uCube, uViewT * pj).rgb;
      }
    } else {
      acc += texture(uCube, uViewT * pj).rgb;
    }
    pj = uStepRot * pj;
  }
  vec3 rgbLin = applyGlobeLighting(acc / float(uTaps), cssPos, uCenter, uRpx, uHiTintLin, uDark);

  vec3 srgb = linToSrgb(rgbLin);
  vec3 rimSrgb = linToSrgb(uRimColLin);
  vec4 outC = vec4(srgb * rimCov, rimCov);
  outC = vec4(rimSrgb * rimLine, rimLine) + outC * (1.0 - rimLine);
  o = outC;
}`;

// Single-pass GPU tent motion blur for Stereographic (1) & Peirce Quincuncial (2) directly from uCube
const SPHERE_CHART_BLUR_FS = `#version 300 es
precision highp float;
precision highp int;
uniform samplerCube uCube;
uniform sampler2D uPeirceLut;
uniform int uSphereChart;  // 1 = stereo, 2 = peirce
uniform int uUsePeirceLut;
uniform mat3 uViewT;
uniform vec3 uOmegaT;      // omega * tentT (radians per frameT)
uniform vec2 uPeircePan;
uniform vec2 uPeirceDelta; // peirceVel * tentT (Z-units per frameT)
uniform int uTaps;
uniform float uTurn;
uniform vec2 uCenter;
uniform float uSphereScale;
uniform vec2 uCssSize;
uniform vec2 uDstInv;
out vec4 o;
${GLOBE_SHADE_GLSL}
${PEIRCE_GLSL}
${PEIRCE_LUT_GLSL}

float tapPhase() {
  return fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uTurn, vec2(0.06711056, 0.00583715))));
}

vec3 rotVec(vec3 w, vec3 p) {
  float th = length(w);
  if (th <= 1e-6) return p;
  vec3 k = w / th;
  float c = cos(th), s = sin(th);
  return p * c + cross(k, p) * s + k * (dot(k, p) * (1.0 - c));
}

void main() {
  vec2 cssPos = (gl_FragCoord.xy * uDstInv) * uCssSize;
  vec2 baseZ = (cssPos - uCenter) / uSphereScale;
  float ph = tapPhase();
  float invT = 1.0 / float(uTaps);
  vec3 acc = vec3(0.0);
  float wSum = 0.0;

  if (uSphereChart == 1) {
    float r2 = dot(baseZ, baseZ);
    vec3 pScreen = vec3(2.0 * baseZ, 1.0 - r2) / (1.0 + r2);
    for (int j = 0; j < 12; j++) {
      if (j >= uTaps) break;
      float s = (float(j) + ph) * invT;
      float u = -0.5 + 2.0 * s;
      float wt = max(0.02, 1.0 - abs(u - 0.5));
      vec3 pRot = rotVec(uOmegaT * u, pScreen);
      acc += wt * texture(uCube, uViewT * pRot).rgb;
      wSum += wt;
    }
  } else {
    for (int j = 0; j < 12; j++) {
      if (j >= uTaps) break;
      float s = (float(j) + ph) * invT;
      float u = -0.5 + 2.0 * s;
      float wt = max(0.02, 1.0 - abs(u - 0.5));
      vec3 pSc = peirceToS2Fast(baseZ - (uPeircePan - uPeirceDelta * u), uPeirceLut, uUsePeirceLut);
      vec3 pRot = rotVec(uOmegaT * u, pSc);
      acc += wt * texture(uCube, uViewT * pRot).rgb;
      wSum += wt;
    }
  }
  o = vec4(linToSrgb(acc / max(1e-5, wSum)), 1.0);
}`;

// ---- WebGL2 Spherical Cubemap Pass Factory ----

export function createSphereCubemapPass(gl, emptyVao) {
  if (!gl) return null;

  // 2-pass parallel batch compiler: submits all compileShader + linkProgram calls before any blocking get*Parameter!
  function compileBatch(specs) {
    const staged = specs.map(([vsSrc, fsSrc]) => {
      const vs = gl.createShader(gl.VERTEX_SHADER);
      gl.shaderSource(vs, vsSrc);
      gl.compileShader(vs);
      const fs = gl.createShader(gl.FRAGMENT_SHADER);
      gl.shaderSource(fs, fsSrc);
      gl.compileShader(fs);
      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      return { prog, vs, fs };
    });

    const out = [];
    try {
      for (let k = 0; k < staged.length; k++) {
        const { prog, vs, fs } = staged[k];
        const linked = gl.getProgramParameter(prog, gl.LINK_STATUS);
        if (!linked) {
          const vsOk = gl.getShaderParameter(vs, gl.COMPILE_STATUS);
          const fsOk = gl.getShaderParameter(fs, gl.COMPILE_STATUS);
          const msg = !vsOk ? ('sphere-gl VS: ' + gl.getShaderInfoLog(vs))
            : !fsOk ? ('sphere-gl FS: ' + gl.getShaderInfoLog(fs))
            : ('sphere-gl link: ' + gl.getProgramInfoLog(prog));
          throw new Error(msg);
        }
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        staged[k].vs = null;
        staged[k].fs = null;
        const u = {};
        const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
        for (let i = 0; i < n; i++) {
          const info = gl.getActiveUniform(prog, i);
          if (!info) continue;
          u[info.name] = gl.getUniformLocation(prog, info.name);
        }
        out.push({ prog, u });
      }
    } catch (err) {
      for (const s of staged) {
        if (s.vs) gl.deleteShader(s.vs);
        if (s.fs) gl.deleteShader(s.fs);
        if (s.prog) gl.deleteProgram(s.prog);
      }
      throw err;
    }
    return out;
  }

  let restP, pass1P, pass2P;
  let chartRestP = null, chartBlurP = null;
  let chartWarmed = false;
  let peirceLut = null;
  let peirceLutTried = false;
  function ensurePeirceLut() {
    if (peirceLutTried) return peirceLut;
    peirceLutTried = true;
    peirceLut = createPeirceLut(gl, emptyVao);
    return peirceLut;
  }
  try {
    [restP, pass1P, pass2P] = compileBatch([
      [GLOBE_MESH_VS, SPHERE_REST_FS],
      [FULLSCREEN_VS, SPHERE_TENT_PASS1_FS],
      [GLOBE_MESH_VS, SPHERE_TENT_PASS2_FS],
    ]);
  } catch {
    return null;
  }

  function ensureChartProgs(cubeTex, W, H, wPx, hPx, cx, cyUp, scale) {
    if (chartRestP && chartBlurP) return true;
    try {
      [chartRestP, chartBlurP] = compileBatch([
        [FULLSCREEN_VS, SPHERE_CHART_REST_FS],
        [FULLSCREEN_VS, SPHERE_CHART_BLUR_FS],
      ]);
      if (!chartWarmed && cubeTex) {
        chartWarmed = true;
        gl.enable(gl.SCISSOR_TEST);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, wPx, hPx);
        gl.scissor(0, 0, 1, 1);
        gl.bindVertexArray(emptyVao);
        gl.useProgram(chartBlurP.prog);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_CUBE_MAP, cubeTex);
        gl.uniform1i(chartBlurP.u.uCube, 0);
        if (chartBlurP.u.uPeirceLut !== undefined && chartBlurP.u.uPeirceLut !== null) {
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, null);
          gl.uniform1i(chartBlurP.u.uPeirceLut, 1);
          gl.activeTexture(gl.TEXTURE0);
        }
        if (chartBlurP.u.uUsePeirceLut !== undefined && chartBlurP.u.uUsePeirceLut !== null) {
          gl.uniform1i(chartBlurP.u.uUsePeirceLut, 0);
        }
        gl.uniform1i(chartBlurP.u.uSphereChart, 1);
        gl.uniformMatrix3fv(chartBlurP.u.uViewT, false, I3_F32);
        gl.uniform3f(chartBlurP.u.uOmegaT, 0, 0, 0);
        gl.uniform2f(chartBlurP.u.uPeircePan, 0, 0);
        gl.uniform2f(chartBlurP.u.uPeirceDelta, 0, 0);
        gl.uniform1i(chartBlurP.u.uTaps, 1);
        gl.uniform1f(chartBlurP.u.uTurn, 0);
        gl.uniform2f(chartBlurP.u.uCenter, cx, cyUp);
        gl.uniform1f(chartBlurP.u.uSphereScale, scale);
        gl.uniform2f(chartBlurP.u.uCssSize, W, H);
        gl.uniform2f(chartBlurP.u.uDstInv, 1 / wPx, 1 / hPx);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.disable(gl.SCISSOR_TEST);
      }
      return true;
    } catch {
      chartRestP = null;
      chartBlurP = null;
      return false;
    }
  }

  const maxTexSize = Math.max(512, (typeof gl.getParameter === 'function' ? Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) : 2048) || 2048);
  const anisoExt = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
  const maxAniso = anisoExt ? Math.min(4, gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1) : 1;

  // LRU Cubemap Texture Pool: revisiting any recently browsed orbifold/print or switching charts is 0.0 ms!
  const cubeCache = new Map(); // key -> { tex, faceSize }
  function configureCubeTex(tex) {
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (anisoExt && maxAniso > 1) {
      gl.texParameterf(gl.TEXTURE_CUBE_MAP, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
    }
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
  }

  function acquireCubeTex(key, faceSize, maxEntries) {
    const hit = cubeCache.get(key);
    if (hit && hit.faceSize === faceSize) {
      cubeCache.delete(key);
      cubeCache.set(key, hit);
      return { tex: hit.tex, hit: true };
    }
    let tex = null;
    if (hit) {
      cubeCache.delete(key);
      tex = hit.tex;
    } else if (cubeCache.size >= maxEntries) {
      const oldestKey = cubeCache.keys().next().value;
      const oldest = cubeCache.get(oldestKey);
      cubeCache.delete(oldestKey);
      if (oldest) tex = oldest.tex;
    }
    if (!tex) {
      tex = gl.createTexture();
      configureCubeTex(tex);
    }
    cubeCache.set(key, { tex, faceSize });
    return { tex, hit: false };
  }

  let tmpFbo = null;
  let tmpTex = null;
  let tmpSide = 0;
  let tmpSrgb = true;
  let srgbFboCap = null;
  let warmed = false;

  let faceCanvas = null;
  let faceCtx = null;
  let bakeCount = 0;
  let cacheHits = 0;
  let lastFaceSize = 0;
  let blurTurn = 0;

  const viewTMat = new Float32Array(9);
  const startMat = new Float32Array(9);
  const stepMat = new Float32Array(9);
  const pass2StartMat = new Float32Array(9);
  const pass2StepMat = new Float32Array(9);

  function ensureTmpFbo(side) {
    const s = Math.max(64, Math.min(Math.min(2048, maxTexSize), Math.round(side)));
    if (tmpFbo && tmpSide === s) return;
    if (tmpFbo) { gl.deleteFramebuffer(tmpFbo); tmpFbo = null; }
    if (tmpTex) { gl.deleteTexture(tmpTex); tmpTex = null; }
    tmpTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tmpTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const wantSrgb = srgbFboCap !== false;
    gl.texImage2D(gl.TEXTURE_2D, 0, wantSrgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, s, s, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    tmpFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, tmpFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tmpTex, 0);
    if (wantSrgb && srgbFboCap === null) {
      srgbFboCap = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    }
    if (srgbFboCap) {
      tmpSrgb = true;
    } else {
      if (wantSrgb) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, s, s, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }
      tmpSrgb = false;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    tmpSide = s;
  }

  // Trigger Metal/ANGLE PSO compilation for motion shaders with 1x1 scissor draws once at rest
  // so the user's very first sphere drag never hits a 50+ ms pipeline compilation stall.
  function warmMotionPipelines(side, cubeTex, W, H, wPx, hPx, cx, cyUp, Rpx, dpr) {
    if (warmed) return;
    warmed = true;
    ensureTmpFbo(side);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.enable(gl.SCISSOR_TEST);
    gl.bindVertexArray(emptyVao);

    gl.bindFramebuffer(gl.FRAMEBUFFER, tmpFbo);
    gl.viewport(0, 0, tmpSide, tmpSide);
    gl.scissor(0, 0, 1, 1);
    gl.useProgram(pass1P.prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, cubeTex);
    gl.uniform1i(pass1P.u.uCube, 0);
    gl.uniformMatrix3fv(pass1P.u.uStartCan, false, I3_F32);
    gl.uniformMatrix3fv(pass1P.u.uStepCan, false, I3_F32);
    gl.uniform1i(pass1P.u.uTaps, 1);
    gl.uniform2f(pass1P.u.uDstInv, 1 / tmpSide, 1 / tmpSide);
    gl.uniform1f(pass1P.u.uDstSrgb, tmpSrgb ? 1.0 : 0.0);
    if (pass1P.u.uRmax) gl.uniform1f(pass1P.u.uRmax, 1.35);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, wPx, hPx);
    gl.scissor(0, 0, 1, 1);
    gl.useProgram(pass2P.prog);
    gl.uniform1i(pass2P.u.uMeshMode, 0);
    gl.uniform2f(pass2P.u.uCenter, cx, cyUp);
    gl.uniform2f(pass2P.u.uCssSize, W, H);
    gl.uniform1f(pass2P.u.uMeshR, Rpx + 4);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tmpTex);
    gl.uniform1i(pass2P.u.uTmp, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, cubeTex);
    gl.uniform1i(pass2P.u.uCube, 1);
    gl.uniformMatrix3fv(pass2P.u.uViewT, false, I3_F32);
    gl.uniformMatrix3fv(pass2P.u.uStartRot, false, I3_F32);
    gl.uniformMatrix3fv(pass2P.u.uStepRot, false, I3_F32);
    gl.uniform1i(pass2P.u.uTaps, 1);
    gl.uniform1f(pass2P.u.uSrcSrgb, tmpSrgb ? 1.0 : 0.0);
    gl.uniform1f(pass2P.u.uRpx, Rpx);
    gl.uniform2f(pass2P.u.uDstInv, 1 / wPx, 1 / hPx);
    gl.uniform1f(pass2P.u.uDpr, dpr);
    gl.uniform1f(pass2P.u.uDark, 0);
    gl.uniform3f(pass2P.u.uHiTintLin, 0.9, 0.9, 0.9);
    gl.uniform3f(pass2P.u.uRimColLin, 0.5, 0.5, 0.5);
    if (pass2P.u.uInvSpan) gl.uniform1f(pass2P.u.uInvSpan, 0.5 / 1.35);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.disable(gl.SCISSOR_TEST);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  function ensureFaceCanvas(faceSize) {
    if (faceCanvas && faceCanvas.width === faceSize && faceCanvas.height === faceSize) return;
    faceCanvas = document.createElement('canvas');
    faceCanvas.width = faceSize;
    faceCanvas.height = faceSize;
    faceCtx = faceCanvas.getContext('2d', { alpha: false });
  }

  /**
   * Bake the canonical (model-space, view = I3) spherical orbifold scene onto all 6 cubemap faces.
   * Precomputes canonical S^2 geometry ONCE outside the 6-face loop for ~15-25x faster baking.
   */
  function bakeCubemap(targetTex, o, canonScene, faceSize, RpxRef, marksInTex = false) {
    ensureFaceCanvas(faceSize);
    const ctx = faceCtx;
    const S = faceSize;
    const dark = !!o.dark;
    const ground = o.ground || (dark ? '#172220' : '#f4fbf9');
    const edge = o.edge || (dark ? '#070b0b' : '#ffffff');
    const ink = o.ink || (dark ? '#eef7f4' : '#0f1c19');
    const marksOff = o.marks === false;
    const colors = o.colors || [];
    const nS = colors.length && o.names ? o.names.length : (o.collar ? o.collar.length : 0);
    const selCS = (o.sel && o.sel.cones) || new Set();
    const RIB_S = o.ribbon || 0.075;
    const rRef = Math.max(80, RpxRef || 220);
    const pxToHalfAng = (wPx) => Math.max(0.0012, (0.5 * wPx) / rRef);

    // ---- Precompute ALL canonical S^2 ribbons ONCE outside the 6-face loop ----
    const weaveBandsPre = [];
    const kagomePatchesPre = [];
    if (o.sphereWeave && o.sphereWeave.bands && o.sphereWeave.bands.length) {
      const bands = o.sphereWeave.bands;
      if (o.woven) {
        const bandW = (b) => Math.max(2.0, Math.min(13, (b.half || 0.03) * 2.35 * rRef));
        for (let bi = 0; bi < bands.length; bi++) {
          const b = bands[bi];
          const w = bandW(b);
          const edgeW = w + Math.max(1.4, w * 0.36);
          const haloW = edgeW + Math.max(2.2, w * 0.65);
          const base = buildBaseRibbon(b.pts, true);
          if (base) {
            weaveBandsPre.push({
              base,
              bi,
              color: b.color,
              edgeColor: mixHex(b.color, edge, 0.62),
              haloH: bi > 0 ? pxToHalfAng(haloW) : 0,
              edgeH: pxToHalfAng(edgeW),
              bodyH: pxToHalfAng(w),
            });
          }
        }
        const crossings = o.sphereWeave.crossings || [];
        const vertexDone = [];
        const sampleArc = (q, tVec, angHalf) => {
          const N = 8, pts = new Array(N + 1);
          for (let i = 0; i <= N; i++) {
            const a = -angHalf + (2 * angHalf * i) / N;
            const ca = Math.cos(a), sa = Math.sin(a);
            pts[i] = [ca * q[0] + sa * tVec[0], ca * q[1] + sa * tVec[1], ca * q[2] + sa * tVec[2]];
          }
          return pts;
        };
        const pushPatch = (band, q, angHalf) => {
          const tRaw = cross3(band.n, q);
          const tl = Math.hypot(tRaw[0], tRaw[1], tRaw[2]);
          if (!(tl > 1e-6)) return;
          const tVec = [tRaw[0] / tl, tRaw[1] / tl, tRaw[2] / tl];
          const w = bandW(band);
          const edgeW = w + Math.max(1.4, w * 0.36);
          const haloW = edgeW + Math.max(2.2, w * 0.65);
          const bH = buildBaseRibbon(sampleArc(q, tVec, angHalf), false);
          const bE = buildBaseRibbon(sampleArc(q, tVec, angHalf * 1.04), false);
          const bB = buildBaseRibbon(sampleArc(q, tVec, angHalf * 1.08), false);
          if (bH && bE && bB) {
            kagomePatchesPre.push({
              q,
              angHalf,
              bH, bE, bB,
              haloH: pxToHalfAng(haloW),
              edgeH: pxToHalfAng(edgeW),
              bodyH: pxToHalfAng(w),
              color: band.color,
              edgeColor: mixHex(band.color, edge, 0.62),
            });
          }
        };
        for (const cr of crossings) {
          for (const sgn of [1, -1]) {
            const q = [sgn * cr.p[0], sgn * cr.p[1], sgn * cr.p[2]];
            const near = [];
            for (let bi = 0; bi < bands.length; bi++) {
              if (Math.abs(dot3(q, bands[bi].n)) < 0.045) near.push(bi);
            }
            if (near.length >= 3) {
              if (vertexDone.some((u) => Math.hypot(u[0] - q[0], u[1] - q[1], u[2] - q[2]) < 0.08)) continue;
              vertexDone.push(q);
              const wMax = Math.max(...near.map((bi) => bandW(bands[bi])));
              const angHalf = Math.min(0.32, Math.max(0.075, (wMax * 1.6 + 6) / rRef));
              pushPatch(bands[near[0]], q, angHalf);
              continue;
            }
            if (cr.over > cr.under) continue;
            const bOver = bands[cr.over], bUnder = bands[cr.under];
            const cxv = cross3(bOver.n, bUnder.n);
            const sinCross = Math.max(0.22, Math.hypot(cxv[0], cxv[1], cxv[2]));
            const underW = bandW(bUnder);
            const angHalf = Math.min(0.34, Math.max(0.065, ((underW * 1.55 + 6) / sinCross) / rRef));
            pushPatch(bOver, q, angHalf);
          }
        }
      } else {
        for (const b of bands) {
          const w = Math.max(1.6, Math.min(11, (b.half || 0.03) * 2 * rRef));
          const base = buildBaseRibbon(b.pts, true);
          if (base) {
            weaveBandsPre.push({
              base,
              bi: 0,
              color: b.color,
              edgeColor: mixHex(b.color, edge, 0.62),
              haloH: 0,
              edgeH: pxToHalfAng(w + Math.max(1.2, w * 0.34)),
              bodyH: pxToHalfAng(w),
            });
          }
        }
      }
    }

    // Precompute collars: ONE base ribbon per strand, plus pre-rotated bounding-cap centers per copy!
    const collarTiersPre = [];
    if (o.collar && o.collar.length) {
      const byFS = Array.from({ length: nS }, () => []);
      for (const c of (canonScene && canonScene.cones) || []) {
        if (c.f >= 0 && c.f < nS) byFS[c.f].push(c);
      }
      for (let f = nS - 1; f >= 0; f--) {
        const got = o.collar[f];
        if (!got) continue;
        const strands = got.strands ? got : [got];
        const at = canonScene && canonScene.rims && canonScene.rims.length
          ? byFS[f].concat(canonScene.rims.filter((r) => r.f === f))
          : byFS[f];
        if (!at.length) continue;
        const col = colors[f] || '#0072B2';
        const edgeCol = mixHex(col, edge, 0.62);
        const flipCol = got.flipColor || null;
        const flipEdgeCol = flipCol ? mixHex(flipCol, edge, 0.62) : null;
        const sel = selCS.has(f);
        const items = [];
        for (const poly of strands) {
          if (!poly || poly.length < 2) continue;
          const open = !!poly.open, look = poly.look || 'mail';
          const rib = poly.rib || RIB_S, wmax = poly.wmax || 11;
          const wPx = Math.max(0.9, Math.min(wmax, rib * 2 * rRef));
          if (look === 'fill') {
            // Compute centroid & radius for O(1) face culling of fill polygons
            let sx = 0, sy = 0, sz = 0;
            for (let i = 0; i < poly.length; i++) { sx += poly[i][0]; sy += poly[i][1]; sz += poly[i][2]; }
            const sl = Math.hypot(sx, sy, sz);
            let bcx = 0, bcy = 0, bcz = 1, bAng = Math.PI;
            if (sl > 1e-4 * poly.length) {
              bcx = sx / sl; bcy = sy / sl; bcz = sz / sl;
              let md = 1;
              for (let i = 0; i < poly.length; i++) {
                const d = poly[i][0] * bcx + poly[i][1] * bcy + poly[i][2] * bcz;
                if (d < md) md = d;
              }
              bAng = Math.acos(Math.max(-1, Math.min(1, md)));
            }
            const copyCenters = at.map((c) => {
              const M = c.T;
              return M
                ? [M[0] * bcx + M[1] * bcy + M[2] * bcz, M[3] * bcx + M[4] * bcy + M[5] * bcz, M[6] * bcx + M[7] * bcy + M[8] * bcz]
                : [bcx, bcy, bcz];
            });
            items.push({ look, poly, open, bAng, copyCenters });
          } else {
            const base = buildBaseRibbon(poly, !open);
            if (!base) continue;
            const copyCenters = at.map((c) => {
              const M = c.T;
              return M
                ? [M[0] * base.cx + M[1] * base.cy + M[2] * base.cz, M[3] * base.cx + M[4] * base.cy + M[5] * base.cz, M[6] * base.cx + M[7] * base.cy + M[8] * base.cz]
                : [base.cx, base.cy, base.cz];
            });
            let borderH = 0, bodyH = 0, hiH = 0;
            if (look === 'edge') {
              borderH = pxToHalfAng(Math.max(EDGE_MIN, Math.min(wmax, wPx)));
            } else if (look === 'plain') {
              bodyH = pxToHalfAng(Math.max(0.8, Math.min(wmax, wPx)));
              if (sel) hiH = pxToHalfAng(wPx + 4);
            } else {
              const mailW = Math.max(1.0, Math.min(wmax, wPx));
              bodyH = pxToHalfAng(mailW);
              borderH = pxToHalfAng(mailW + Math.max(1.1, mailW * 0.34));
              if (sel) hiH = pxToHalfAng(wPx + Math.max(4, wPx * 0.9));
            }
            items.push({ look, base, open, copyCenters, borderH, bodyH, hiH });
          }
        }
        if (items.length) collarTiersPre.push({ f, at, col, edgeCol, flipCol, flipEdgeCol, sel, outlineOnly: !!got.outlineOnly, items });
      }
    }

    // When sphere motion blur is active (marksInTex === true), bake dashed mirrors, glides, and
    // cone/corner marks into the cubemap so SO(3) / chart motion blur treats the entire spherical
    // pattern uniformly in linear light without leaving sharp unblurred overlays on #c2. At rest
    // (marksInTex === false), disc.js draws native-DPR marks crisply on #c2.
    const mirrorRibbonsPre = [];
    const glideRibbonsPre = [];
    const coneMarksPre = [];
    const mInkCol = o.mirrorInk || mirrorInk(dark, false);
    const gInkCol = dark ? 'rgba(232,200,140,0.68)' : 'rgba(120,76,40,0.62)';
    const dashHalf = pxToHalfAng(1.35);
    const markAngRad = Math.max(3.0, Math.min(7.5, markRadius(rRef * 0.72, MARK_UNIT))) / rRef;
    if (marksInTex && !marksOff && canonScene) {
      if (canonScene.segs && canonScene.segs.length) {
        const dashA = 6 / rRef, gapA = 4 / rRef;
        for (let i = 0; i < canonScene.segs.length; i++) {
          const seg = canonScene.segs[i];
          if (!Array.isArray(seg) || seg.length < 2) continue;
          const parts = buildDashedRibbons(seg, dashA, gapA, false);
          for (let j = 0; j < parts.length; j++) mirrorRibbonsPre.push(parts[j]);
        }
      }
      if (canonScene.glides && canonScene.glides.length) {
        const dashA = 3 / rRef, gapA = 4 / rRef;
        for (let i = 0; i < canonScene.glides.length; i++) {
          const g = canonScene.glides[i], pts = g.pts || g;
          if (!Array.isArray(pts) || pts.length < 2) continue;
          const parts = buildDashedRibbons(pts, dashA, gapA, true);
          for (let j = 0; j < parts.length; j++) glideRibbonsPre.push(parts[j]);
        }
      }
      if (canonScene.cones && canonScene.cones.length) {
        const ordsS = o.orders || null;
        for (let i = 0; i < canonScene.cones.length; i++) {
          const c = canonScene.cones[i];
          if (!c || !c.p) continue;
          const ord = ordsS ? ordsS[c.f] : (c.order || 0);
          coneMarksPre.push({ c, ord });
        }
      }
    }

    const targets = [
      gl.TEXTURE_CUBE_MAP_POSITIVE_X,
      gl.TEXTURE_CUBE_MAP_NEGATIVE_X,
      gl.TEXTURE_CUBE_MAP_POSITIVE_Y,
      gl.TEXTURE_CUBE_MAP_NEGATIVE_Y,
      gl.TEXTURE_CUBE_MAP_POSITIVE_Z,
      gl.TEXTURE_CUBE_MAP_NEGATIVE_Z,
    ];

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, targetTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);

    const hiStroke = dark ? 'rgba(255,214,64,0.9)' : 'rgba(255,196,0,0.95)';

    for (let fi = 0; fi < 6; fi++) {
      const face = CUBE_FACES[fi];
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.fillStyle = ground;
      ctx.fillRect(0, 0, S, S);

      // 1. Spherical weave / Kagome bands
      if (weaveBandsPre.length) {
        for (let i = 0; i < weaveBandsPre.length; i++) {
          const wb = weaveBandsPre[i];
          const b = wb.base;
          if (!capHitsFace(b.cx, b.cy, b.cz, b.boundAng, wb.haloH || wb.edgeH, face)) continue;
          const m = loadRibbonWorld(b, null);
          if (wb.haloH > 0) {
            const pH = new Path2D();
            if (traceLoadedRibbon(pH, m, true, wb.haloH, face, S, false)) {
              ctx.fillStyle = ground; ctx.fill(pH);
            }
          }
          const pE = new Path2D();
          if (traceLoadedRibbon(pE, m, true, wb.edgeH, face, S, false)) {
            ctx.fillStyle = wb.edgeColor; ctx.fill(pE);
          }
          const pB = new Path2D();
          if (traceLoadedRibbon(pB, m, true, wb.bodyH, face, S, false)) {
            ctx.fillStyle = wb.color; ctx.fill(pB);
          }
        }
        for (let i = 0; i < kagomePatchesPre.length; i++) {
          const kp = kagomePatchesPre[i];
          if (dot3(kp.q, face.F) < 0.25) continue;
          const pH = new Path2D();
          if (!traceLoadedRibbon(pH, loadRibbonWorld(kp.bH, null), false, kp.haloH, face, S, false)) continue;
          const pE = new Path2D(), pB = new Path2D();
          traceLoadedRibbon(pE, loadRibbonWorld(kp.bE, null), false, kp.edgeH, face, S, false);
          traceLoadedRibbon(pB, loadRibbonWorld(kp.bB, null), false, kp.bodyH, face, S, false);
          ctx.fillStyle = ground; ctx.fill(pH);
          ctx.fillStyle = kp.edgeColor; ctx.fill(pE);
          ctx.fillStyle = kp.color; ctx.fill(pB);
        }
      }

      // 2 & 3. Spherical commas and collars (outline-only collars paint underneath commas)
      const paintSphereCommasGL = () => {
        if (o.sphereCommas && o.sphereCommas.polys && o.sphereCommas.polys.length) {
          const byCol = new Map();
          for (const p of o.sphereCommas.polys) {
            if (dot3(p.center, face.F) < 0.15) continue;
            const own = colors[p.colorIdx % Math.max(1, colors.length)] || '#0072B2', col = p.edge ? mixHex(own, edge, 0.62) : own;   // (edge: a figure's dark edge, painted first: sphere.js, commasSphere)
            let path = byCol.get(col);
            if (!path) byCol.set(col, (path = new Path2D()));
            traceFacePoly(path, p.pts, null, face, S, true);
          }
          for (const [col, path] of byCol) {
            ctx.fillStyle = col;
            ctx.fill(path);
          }
        }
      };

      const paintSphereCollarsGL = () => {
        for (let ti = 0; ti < collarTiersPre.length; ti++) {
          const tier = collarTiersPre[ti];
          const { at, col, edgeCol, flipCol, flipEdgeCol, sel, items } = tier;
          const detFlip = flipCol ? at.map((c) => !!(c.T && (
            c.T[0] * (c.T[4] * c.T[8] - c.T[5] * c.T[7])
            - c.T[1] * (c.T[3] * c.T[8] - c.T[5] * c.T[6])
            + c.T[2] * (c.T[3] * c.T[7] - c.T[4] * c.T[6])
          ) < 0)) : null;

          if (sel) {
            const hiP = new Path2D();
            let hasHi = false;
            for (let ii = 0; ii < items.length; ii++) {
              const it = items[ii];
              if (!(it.hiH > 0)) continue;
              const b = it.base;
              for (let ci = 0; ci < at.length; ci++) {
                const cc = it.copyCenters[ci];
                if (!capHitsFace(cc[0], cc[1], cc[2], b.boundAng, it.hiH, face)) continue;
                const m = loadRibbonWorld(b, at[ci].T);
                if (traceLoadedRibbon(hiP, m, !it.open, it.hiH, face, S, it.open)) hasHi = true;
              }
            }
            if (hasHi) { ctx.fillStyle = hiStroke; ctx.fill(hiP); }
          }

          for (let ii = 0; ii < items.length; ii++) {
            const it = items[ii];
            if (it.look === 'fill') {
              const fillP = new Path2D(), fillFlipP = flipCol ? new Path2D() : null;
              let hasF = false, hasFF = false;
              for (let ci = 0; ci < at.length; ci++) {
                const cc = it.copyCenters[ci];
                if (!capHitsFace(cc[0], cc[1], cc[2], it.bAng, 0.02, face)) continue;
                const flipped = !!(detFlip && detFlip[ci]);
                if (traceFacePoly(flipped ? fillFlipP : fillP, it.poly, at[ci].T, face, S, false)) {
                  if (flipped) hasFF = true; else hasF = true;
                }
              }
              if (hasF) { ctx.fillStyle = col; ctx.fill(fillP); }
              if (hasFF) { ctx.fillStyle = flipCol; ctx.fill(fillFlipP); }
            } else if (it.look === 'edge') {
              const edgeP = new Path2D(), edgeFlipP = flipEdgeCol ? new Path2D() : null;
              let hasE = false, hasEF = false;
              const b = it.base;
              for (let ci = 0; ci < at.length; ci++) {
                const cc = it.copyCenters[ci];
                if (!capHitsFace(cc[0], cc[1], cc[2], b.boundAng, it.borderH, face)) continue;
                const m = loadRibbonWorld(b, at[ci].T);
                const flipped = !!(detFlip && detFlip[ci]);
                if (traceLoadedRibbon(flipped ? edgeFlipP : edgeP, m, !it.open, it.borderH, face, S, it.open)) {
                  if (flipped) hasEF = true; else hasE = true;
                }
              }
              if (hasE) { ctx.fillStyle = edgeCol; ctx.fill(edgeP); }
              if (hasEF) { ctx.fillStyle = flipEdgeCol; ctx.fill(edgeFlipP); }
            } else if (it.look === 'plain') {
              const plainP = new Path2D();
              let hasPl = false;
              const b = it.base;
              for (let ci = 0; ci < at.length; ci++) {
                const cc = it.copyCenters[ci];
                if (!capHitsFace(cc[0], cc[1], cc[2], b.boundAng, it.bodyH, face)) continue;
                const m = loadRibbonWorld(b, at[ci].T);
                if (traceLoadedRibbon(plainP, m, !it.open, it.bodyH, face, S, it.open)) hasPl = true;
              }
              if (hasPl) { ctx.fillStyle = col; ctx.fill(plainP); }
            } else {
              // Mail: load transformed ribbon ONCE per visible copy and trace BOTH border + body!
              const borderP = new Path2D(), bodyP = new Path2D();
              let hasM = false;
              const b = it.base;
              for (let ci = 0; ci < at.length; ci++) {
                const cc = it.copyCenters[ci];
                if (!capHitsFace(cc[0], cc[1], cc[2], b.boundAng, it.borderH, face)) continue;
                const m = loadRibbonWorld(b, at[ci].T);
                if (traceLoadedRibbon(borderP, m, !it.open, it.borderH, face, S, it.open)) {
                  traceLoadedRibbon(bodyP, m, !it.open, it.bodyH, face, S, it.open);
                  hasM = true;
                }
              }
              if (hasM) {
                ctx.fillStyle = edgeCol; ctx.fill(borderP);
                ctx.fillStyle = col; ctx.fill(bodyP);
              }
            }
          }
        }
      };

      const sphereOutlineFirst = collarTiersPre.some((t) => t.outlineOnly);
      if (sphereOutlineFirst) { paintSphereCollarsGL(); paintSphereCommasGL(); }
      else { paintSphereCommasGL(); paintSphereCollarsGL(); }

      // 4. Spherical dashed mirrors, antipodal glides, and cone/corner marks (only when motion blur is active)
      if (mirrorRibbonsPre.length) {
        const mP = new Path2D();
        let hasMP = false;
        for (let i = 0; i < mirrorRibbonsPre.length; i++) {
          const b = mirrorRibbonsPre[i];
          if (!capHitsFace(b.cx, b.cy, b.cz, b.boundAng, dashHalf, face)) continue;
          if (traceLoadedRibbon(mP, loadRibbonWorld(b, null), false, dashHalf, face, S, false)) hasMP = true;
        }
        if (hasMP) { ctx.fillStyle = mInkCol; ctx.fill(mP); }
      }
      if (glideRibbonsPre.length) {
        const gP = new Path2D();
        let hasGP = false;
        for (let i = 0; i < glideRibbonsPre.length; i++) {
          const b = glideRibbonsPre[i];
          if (!capHitsFace(b.cx, b.cy, b.cz, b.boundAng, dashHalf, face)) continue;
          if (traceLoadedRibbon(gP, loadRibbonWorld(b, null), false, dashHalf, face, S, false)) hasGP = true;
        }
        if (hasGP) { ctx.fillStyle = gInkCol; ctx.fill(gP); }
      }
      if (coneMarksPre.length) {
        for (let i = 0; i < coneMarksPre.length; i++) {
          const cm = coneMarksPre[i];
          drawFaceMark(ctx, cm.c, cm.ord, markAngRad, ink, ground, face, S);
        }
      }

      gl.texImage2D(targets[fi], 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, faceCanvas);
    }

    gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    bakeCount++;
  }

  function buildBakeKey(o, canonScene, faceSize, rBucket, marksInTex) {
    const selStr = o.sel && o.sel.cones && o.sel.cones.size ? [...o.sel.cones].sort((a, b) => a - b).join(',') : '';
    const colStr = Array.isArray(o.colors) ? o.colors.join(',') : '';
    const collarSig = o.collar ? o.collar.map((c) => {
      if (!c) return '0';
      const fSig = c.flipColor ? `:${c.flipColor}` : '';
      if (c.strands) return `s${c.length}:${c[0] && c[0].look || ''}:${c[0] && c[0].rib ? c[0].rib.toFixed(4) : ''}${fSig}`;
      return `p${c.length}:${c.look || ''}:${c.rib ? c.rib.toFixed(4) : ''}${fSig}`;
    }).join('|') : '';
    const weaveKey = o.sphereWeave ? `w${o.sphereWeave.bands ? o.sphereWeave.bands.length : 0}:${o.woven ? 1 : 0}` : '';
    const commaKey = o.sphereCommas ? `c${o.sphereCommas.count || 0}:${o.sphereCommas.size ? o.sphereCommas.size.toFixed(4) : ''}:${o.sphereCommas.key || ''}` : '';
    const marksKey = marksInTex ? `m1:${o.mirrorInk || ''}:${Array.isArray(o.orders) ? o.orders.join(',') : ''}` : 'm0';
    return [
      canonScene ? canonScene.key : '',
      faceSize,
      rBucket,
      o.dark ? 1 : 0,
      o.ground || '',
      o.edge || '',
      o.ink || '',
      o.ribbon ? o.ribbon.toFixed(4) : '',
      selStr,
      colStr,
      collarSig,
      weaveKey,
      commaKey,
      marksKey,
    ].join('#');
  }

  function render({
    o, canonScene, viewS, W, H, dpr, cx, cy, Rpx, RpxBase = 0,
    sphereChart = 'globe', peircePan = null, zoom = 1,
    motion = null, lowTier = false, isPhone = false,
  }) {
    const wPx = Math.max(2, Math.round(W * dpr));
    const hPx = Math.max(2, Math.round(H * dpr));
    const G = sphereChartGeom(sphereChart, W, H, peircePan, zoom);
    const chartId = G.chartId;
    const wantFace = (lowTier || isPhone) ? 512 : ((2 * Rpx * dpr > 1150) ? 1536 : 1024);
    const faceSize = Math.max(512, Math.min(maxTexSize, wantFace));
    lastFaceSize = faceSize;
    // Bucket base globe radius (chart- & zoom-independent) so switching globe <-> stereo <-> peirce
    // and interactive wheel zooming reuse the exact same mipmapped cubemap in 0.0 ms!
    const refBase = RpxBase > 0 ? RpxBase : G.RpxBase;
    const rBucket = Math.max(80, Math.round(refBase / 24) * 24);
    const hasMotion = !!(motion && motion.kind === 'S' && (motion.omega || motion.peirceVel) && motion.open > 0);
    const omega = hasMotion && motion.omega ? motion.omega : null;
    const peirceVel = hasMotion && motion.peirceVel ? motion.peirceVel : null;
    const frameT = (motion && motion.frameT > 0) ? motion.frameT : (1 / 60);
    const tentT = hasMotion ? (motion.open > 1.25 * frameT ? 0.5 * motion.open : motion.open) : 0;
    const globeTravelPx = (chartId === 0 && omega) ? omega.radPerSec * tentT * Rpx : 0;
    const globePlan = (chartId === 0 && hasMotion && omega) ? chooseSphereBlurPlan(globeTravelPx, { lowTier }) : { passes: 0, n1: 0, n2: 0, effective: 1 };
    const chartTravel = chartId !== 0
      ? ((omega ? omega.radPerSec * tentT * G.originScale : 0) + ((chartId === 2 && peirceVel) ? Math.hypot(peirceVel[0], peirceVel[1]) * tentT * G.S : 0))
      : 0;
    const wantChartBlur = chartId !== 0 && hasMotion && chartTravel >= 0.75;
    const blurActiveNow = chartId === 0 ? globePlan.passes === 2 : wantChartBlur;
    const blurTravel = chartId === 0 ? globeTravelPx : chartTravel;
    const blurRamp = blurActiveNow
      ? (blurTravel >= 2.5 ? 1 : (() => { const r = Math.min(1, Math.max(0, (blurTravel - 0.75) / 1.75)); return r * r * (3 - 2 * r); })())
      : 0;
    const effTentT = tentT * blurRamp;
    let marksInTex = o.marks !== false && blurActiveNow;
    let key = buildBakeKey(o, canonScene, faceSize, rBucket, marksInTex);
    const maxCache = isPhone ? 3 : 6;
    if (marksInTex) {
      const m1Hit = cubeCache.get(key);
      if (!(m1Hit && m1Hit.faceSize === faceSize)) {
        const m0Key = buildBakeKey(o, canonScene, faceSize, rBucket, false);
        const m0Hit = cubeCache.get(m0Key);
        if (m0Hit && m0Hit.faceSize === faceSize) {
          marksInTex = false;
          key = m0Key;
        }
      }
    }
    const acq = acquireCubeTex(key, faceSize, maxCache);
    const cubeTex = acq.tex;
    if (acq.hit) {
      cacheHits++;
    } else {
      bakeCubemap(cubeTex, o, canonScene, faceSize, rBucket, marksInTex);
    }

    const dark = !!o.dark;
    const hiTintLin = rgbToLin(parseHexRgb(dark ? '#20302d' : '#fbfefd'));
    const rimColLin = rgbToLin(parseHexRgb(dark ? '#5d6b68' : '#7d8a87'));
    const cyUp = H - cy;
    const rMax = 1.35;
    const maxTmpSide = (lowTier || isPhone) ? 768 : Math.min(2048, maxTexSize);

    // Pre-warm motion PSOs & tmpFbo once on first static sphere load to eliminate 50+ ms first-drag stall on Metal.
    if (!warmed) {
      const sideWarm = Math.min(maxTmpSide, Math.max(384, Math.round(2 * Rpx * dpr * rMax)));
      warmMotionPipelines(sideWarm, cubeTex, W, H, wPx, hPx, cx, cyUp, Rpx, dpr);
    }

    const viewT = transpSO3(viewS);
    toColMajor3(viewT, viewTMat);

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(emptyVao);

    // 3D Globe (chartId === 0): coprime 2-pass SO(3) tent blur when moving, else 4x RGSSAA with tight 12-gon mesh
    if (chartId === 0) {
      const plan = globePlan;
      // Circumscribed regular 12-gon radius: R / cos(pi/12) + 3 px AA margin
      const meshR = (Rpx + 3.0) * 1.036;
      const useMesh = meshR < 0.88 * Math.hypot(W, H) ? 1 : 0;

      if (plan.passes === 2) {
        const side = Math.min(maxTmpSide, Math.max(384, Math.round(2 * Rpx * dpr * rMax)));
        ensureTmpFbo(side);
        const T = effTentT;

        const dt1 = T / plan.n1;
        const tau0_1 = -0.5 * T + 0.5 * dt1;
        const Rstart1 = rodriguesSO3(omega.wx * tau0_1, omega.wy * tau0_1, omega.wz * tau0_1);
        const Rstep1 = rodriguesSO3(omega.wx * dt1, omega.wy * dt1, omega.wz * dt1);
        const startCan1 = mulSO3(viewT, Rstart1);
        const stepCan1 = mulSO3(mulSO3(viewT, Rstep1), viewS);
        toColMajor3(startCan1, startMat);
        toColMajor3(stepCan1, stepMat);

        gl.bindFramebuffer(gl.FRAMEBUFFER, tmpFbo);
        gl.viewport(0, 0, tmpSide, tmpSide);
        gl.useProgram(pass1P.prog);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_CUBE_MAP, cubeTex);
        gl.uniform1i(pass1P.u.uCube, 0);
        gl.uniformMatrix3fv(pass1P.u.uStartCan, false, startMat);
        gl.uniformMatrix3fv(pass1P.u.uStepCan, false, stepMat);
        gl.uniform1i(pass1P.u.uTaps, plan.n1);
        gl.uniform2f(pass1P.u.uDstInv, 1 / tmpSide, 1 / tmpSide);
        gl.uniform1f(pass1P.u.uDstSrgb, tmpSrgb ? 1.0 : 0.0);
        if (pass1P.u.uRmax) gl.uniform1f(pass1P.u.uRmax, rMax);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        const dt2 = T / plan.n2;
        const tau0_2 = 0.5 * dt2;
        const Rstart2 = rodriguesSO3(omega.wx * tau0_2, omega.wy * tau0_2, omega.wz * tau0_2);
        const Rstep2 = rodriguesSO3(omega.wx * dt2, omega.wy * dt2, omega.wz * dt2);
        toColMajor3(Rstart2, pass2StartMat);
        toColMajor3(Rstep2, pass2StepMat);

        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, wPx, hPx);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(pass2P.prog);
        gl.uniform1i(pass2P.u.uMeshMode, useMesh);
        gl.uniform1f(pass2P.u.uMeshR, meshR);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tmpTex);
        gl.uniform1i(pass2P.u.uTmp, 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_CUBE_MAP, cubeTex);
        gl.uniform1i(pass2P.u.uCube, 1);
        gl.uniformMatrix3fv(pass2P.u.uViewT, false, viewTMat);
        gl.uniformMatrix3fv(pass2P.u.uStartRot, false, pass2StartMat);
        gl.uniformMatrix3fv(pass2P.u.uStepRot, false, pass2StepMat);
        gl.uniform1i(pass2P.u.uTaps, plan.n2);
        gl.uniform1f(pass2P.u.uSrcSrgb, tmpSrgb ? 1.0 : 0.0);
        gl.uniform2f(pass2P.u.uCenter, cx, cyUp);
        gl.uniform1f(pass2P.u.uRpx, Rpx);
        gl.uniform2f(pass2P.u.uCssSize, W, H);
        gl.uniform2f(pass2P.u.uDstInv, 1 / wPx, 1 / hPx);
        gl.uniform1f(pass2P.u.uDpr, dpr);
        gl.uniform1f(pass2P.u.uDark, dark ? 1 : 0);
        gl.uniform3f(pass2P.u.uHiTintLin, hiTintLin[0], hiTintLin[1], hiTintLin[2]);
        gl.uniform3f(pass2P.u.uRimColLin, rimColLin[0], rimColLin[1], rimColLin[2]);
        if (pass2P.u.uInvSpan) gl.uniform1f(pass2P.u.uInvSpan, 0.5 / rMax);
        gl.drawArrays(gl.TRIANGLES, 0, useMesh ? 30 : 3);
        gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.bindVertexArray(null);

        return {
          blurActive: true,
          blurPasses: 2,
          blurTaps: plan.n2,
          effectiveTaps: plan.effective,
          blurJitter: false,
          marksInTex,
          bakeCount,
          cacheHits,
          faceSize,
          chartId,
        };
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, wPx, hPx);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(restP.prog);
      gl.uniform1i(restP.u.uMeshMode, useMesh);
      gl.uniform1f(restP.u.uMeshR, meshR);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, cubeTex);
      gl.uniform1i(restP.u.uCube, 0);
      gl.uniformMatrix3fv(restP.u.uViewT, false, viewTMat);
      gl.uniform2f(restP.u.uCenter, cx, cyUp);
      gl.uniform1f(restP.u.uRpx, Rpx);
      gl.uniform2f(restP.u.uCssSize, W, H);
      gl.uniform2f(restP.u.uDstInv, 1 / wPx, 1 / hPx);
      gl.uniform1f(restP.u.uDpr, dpr);
      gl.uniform1f(restP.u.uDark, dark ? 1 : 0);
      gl.uniform3f(restP.u.uHiTintLin, hiTintLin[0], hiTintLin[1], hiTintLin[2]);
      gl.uniform3f(restP.u.uRimColLin, rimColLin[0], rimColLin[1], rimColLin[2]);
      gl.drawArrays(gl.TRIANGLES, 0, useMesh ? 30 : 3);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
      gl.bindVertexArray(null);

      return {
        blurActive: false,
        blurPasses: 0,
        blurTaps: 0,
        effectiveTaps: 4,
        blurJitter: false,
        marksInTex,
        bakeCount,
        cacheHits,
        faceSize,
        chartId,
      };
    }

    // Stereographic (chartId === 1) & Peirce Quincuncial (chartId === 2) — lazily compile chart shaders on first use
    const lut = chartId === 2 ? ensurePeirceLut() : null;
    if (!ensureChartProgs(cubeTex, W, H, wPx, hPx, cx, cyUp, G.S)) return null;

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(emptyVao);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, wPx, hPx);

    if (wantChartBlur) {
      const taps = lowTier
        ? (chartTravel >= 10 ? 6 : 5)
        : (chartTravel >= 16 ? 10 : chartTravel >= 6 ? 8 : 6);
      blurTurn = (blurTurn + 1) % 64;
      gl.useProgram(chartBlurP.prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, cubeTex);
      gl.uniform1i(chartBlurP.u.uCube, 0);
      if (chartBlurP.u.uPeirceLut !== undefined && chartBlurP.u.uPeirceLut !== null) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, lut ? lut.tex : null);
        gl.uniform1i(chartBlurP.u.uPeirceLut, 1);
      }
      if (chartBlurP.u.uUsePeirceLut !== undefined && chartBlurP.u.uUsePeirceLut !== null) {
        gl.uniform1i(chartBlurP.u.uUsePeirceLut, lut ? lut.useLut() : 0);
      }
      gl.uniform1i(chartBlurP.u.uSphereChart, chartId);
      gl.uniformMatrix3fv(chartBlurP.u.uViewT, false, viewTMat);
      gl.uniform3f(
        chartBlurP.u.uOmegaT,
        omega ? omega.wx * effTentT : 0,
        omega ? omega.wy * effTentT : 0,
        omega ? omega.wz * effTentT : 0,
      );
      gl.uniform2f(chartBlurP.u.uPeircePan, G.ox, G.oy);
      gl.uniform2f(
        chartBlurP.u.uPeirceDelta,
        peirceVel ? peirceVel[0] * effTentT : 0,
        peirceVel ? peirceVel[1] * effTentT : 0,
      );
      gl.uniform1i(chartBlurP.u.uTaps, taps);
      gl.uniform1f(chartBlurP.u.uTurn, blurTurn);
      gl.uniform2f(chartBlurP.u.uCenter, cx, cyUp);
      gl.uniform1f(chartBlurP.u.uSphereScale, G.S);
      gl.uniform2f(chartBlurP.u.uCssSize, W, H);
      gl.uniform2f(chartBlurP.u.uDstInv, 1 / wPx, 1 / hPx);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
      gl.bindVertexArray(null);

      return {
        blurActive: true,
        blurPasses: 1,
        blurTaps: taps,
        effectiveTaps: taps,
        blurJitter: true,
        marksInTex,
        bakeCount,
        cacheHits,
        faceSize,
        chartId,
      };
    }

    gl.useProgram(chartRestP.prog);
    gl.uniform1i(chartRestP.u.uSphereChart, chartId);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, cubeTex);
    gl.uniform1i(chartRestP.u.uCube, 0);
    if (chartRestP.u.uPeirceLut !== undefined && chartRestP.u.uPeirceLut !== null) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, lut ? lut.tex : null);
      gl.uniform1i(chartRestP.u.uPeirceLut, 1);
    }
    if (chartRestP.u.uUsePeirceLut !== undefined && chartRestP.u.uUsePeirceLut !== null) {
      gl.uniform1i(chartRestP.u.uUsePeirceLut, lut ? lut.useLut() : 0);
    }
    gl.uniformMatrix3fv(chartRestP.u.uViewT, false, viewTMat);
    gl.uniform2f(chartRestP.u.uCenter, cx, cyUp);
    gl.uniform1f(chartRestP.u.uSphereScale, G.S);
    gl.uniform2f(chartRestP.u.uPeircePan, G.ox, G.oy);
    gl.uniform2f(chartRestP.u.uCssSize, W, H);
    gl.uniform2f(chartRestP.u.uDstInv, 1 / wPx, 1 / hPx);
    gl.uniform1f(chartRestP.u.uDpr, dpr);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    gl.bindVertexArray(null);

    return {
      blurActive: false,
      blurPasses: 0,
      blurTaps: 0,
      effectiveTaps: 4,
      blurJitter: false,
      marksInTex,
      bakeCount,
      cacheHits,
      faceSize,
      chartId,
    };
  }

  function warmMarks({
    o, canonScene, W, H, dpr, Rpx, RpxBase = 0,
    sphereChart = 'globe', peircePan = null, zoom = 1,
    lowTier = false, isPhone = false,
  } = {}) {
    if (!o || !canonScene || o.marks === false) return false;
    const G = sphereChartGeom(sphereChart, W, H, peircePan, zoom);
    const wantFace = (lowTier || isPhone) ? 512 : ((2 * Rpx * dpr > 1150) ? 1536 : 1024);
    const faceSize = Math.max(512, Math.min(maxTexSize, wantFace));
    const refBase = RpxBase > 0 ? RpxBase : G.RpxBase;
    const rBucket = Math.max(80, Math.round(refBase / 24) * 24);
    const key = buildBakeKey(o, canonScene, faceSize, rBucket, true);
    const maxCache = isPhone ? 3 : 6;
    const acq = acquireCubeTex(key, faceSize, maxCache);
    if (!acq.hit) bakeCubemap(acq.tex, o, canonScene, faceSize, rBucket, true);
    return true;
  }

  function invalidate() {
    for (const entry of cubeCache.values()) {
      if (entry && entry.tex) gl.deleteTexture(entry.tex);
    }
    cubeCache.clear();
  }

  function dispose() {
    invalidate();
    if (tmpFbo) gl.deleteFramebuffer(tmpFbo);
    if (tmpTex) gl.deleteTexture(tmpTex);
    if (restP && restP.prog) gl.deleteProgram(restP.prog);
    if (pass1P && pass1P.prog) gl.deleteProgram(pass1P.prog);
    if (pass2P && pass2P.prog) gl.deleteProgram(pass2P.prog);
    if (chartRestP && chartRestP.prog) gl.deleteProgram(chartRestP.prog);
    if (chartBlurP && chartBlurP.prog) gl.deleteProgram(chartBlurP.prog);
    if (peirceLut) { peirceLut.dispose(); peirceLut = null; }
  }

  return {
    render,
    warmMarks,
    invalidate,
    dispose,
    get bakeCount() { return bakeCount; },
    get cacheHits() { return cacheHits; },
    get cacheSize() { return cubeCache.size; },
    get faceSize() { return lastFaceSize; },
  };
}
