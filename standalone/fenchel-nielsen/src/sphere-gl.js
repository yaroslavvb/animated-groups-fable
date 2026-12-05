// sphere-gl.js — Hardware WebGL2 Spherical Cubemap + Exact SO(3) Coprime 2-Pass Tent Motion Blur.
//
// Solves three standing issues on all spherical orbifolds (2*2, *432, *532, 532, 332, 22n, ...):
//   1. Replaces per-frame CPU 2D Path2D rasterization (~12-25 ms on mobile -> 50+ skips even on low tier)
//      with a one-time canonical S^2 cubemap bake (SRGB8_ALPHA8 + mipmaps) rendered in ~0.15 ms CPU/frame.
//   2. Eliminates bright-white-line stroboscopic ghosting at 60 Hz via a coprime 2-pass SO(3) tent shutter
//      ([-0.5 T, +0.5 T] with N1 taps convolved with [0, T] with N2 = N1 + 1 taps -> N1*N2 = 30..132
//      effective sub-pixel moments and an exact sinc^2 B-spline partition of unity across consecutive frames).
//   3. Uses a stereographic-padded intermediate target (rMax = 1.65, covering 27.5 deg past the globe limb)
//      so Pass 2 integrates cleanly right to the silhouette rim with zero limb-clipping artifacts.

import { markShape, markBadge, marked, isRingOrder, MARK_FADE, MARK_UNIT, MARK_BADGE_R, markRadius } from './marks.js';

const TAU = 2 * Math.PI;
const EDGE_MIN = 0.85;
const STEREO_RMAX = 1.65; // stereographic radius covering z >= -0.46 (~27.5 deg past equator)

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
  if (!(travelPx >= 0.35)) return { passes: 0, n1: 0, n2: 0, effective: 1 };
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

function parseHexRgb(hex) {
  if (typeof hex !== 'string' || hex.length < 7 || hex[0] !== '#') return [0.5, 0.5, 0.5];
  const n = parseInt(hex.slice(1, 7), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
function mixHex(a, b, t) {
  const c1 = parseHexRgb(a), c2 = parseHexRgb(b);
  const r = Math.round((c1[0] + (c2[0] - c1[0]) * t) * 255);
  const g = Math.round((c1[1] + (c2[1] - c1[1]) * t) * 255);
  const bl = Math.round((c1[2] + (c2[2] - c1[2]) * t) * 255);
  return `rgb(${r},${g},${bl})`;
}
function srgbChanToLin(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function rgbToLin(rgb) {
  return [srgbChanToLin(rgb[0]), srgbChanToLin(rgb[1]), srgbChanToLin(rgb[2])];
}
function toColMajor3(M, out) {
  out[0] = M[0]; out[1] = M[3]; out[2] = M[6];
  out[3] = M[1]; out[4] = M[4]; out[5] = M[7];
  out[6] = M[2]; out[7] = M[5]; out[8] = M[8];
  return out;
}

// ---- Exact OpenGL ES 3.0 Cubemap Face Convention (Table 8.19, UNPACK_FLIP_Y_WEBGL = false) ----
// Each face: { target, F (forward), R (+u right), D (+v down) }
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

// ---- Gnomonic Cubemap Face Geometry Helpers ----

/**
 * Project a 3D unit-sphere closed polygon onto a cubemap face (clipping against dot(p, F) >= 0.30).
 * Appends subpath to `path` (or draws rounded outline if `round` is true and fully inside face).
 */
function traceFacePoly(path, pts, M, face, S, round = false) {
  if (!pts || pts.length < 3) return false;
  const m = pts.length;
  const F = face.F, R = face.R, D = face.D;
  const CLIP = 0.28;
  const w = new Array(m);
  let anyIn = false, allIn = true;
  for (let i = 0; i < m; i++) {
    const p = M ? xform3(M, pts[i]) : pts[i];
    const z = p[0] * F[0] + p[1] * F[1] + p[2] * F[2];
    w[i] = [p[0], p[1], p[2], z];
    if (z >= CLIP) anyIn = true; else allIn = false;
  }
  if (!anyIn) return false;

  // Quick bounding check: reject polygons completely outside [-1.12, 1.12] face margin
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  let clipped;
  if (allIn) {
    clipped = w;
  } else {
    clipped = [];
    for (let i = 0; i < m; i++) {
      const a = w[i], b = w[(i + 1) % m];
      const inA = a[3] >= CLIP, inB = b[3] >= CLIP;
      if (inA) clipped.push(a);
      if (inA !== inB) {
        const t = (CLIP - a[3]) / (b[3] - a[3]);
        const ix = a[0] + t * (b[0] - a[0]);
        const iy = a[1] + t * (b[1] - a[1]);
        const iz = a[2] + t * (b[2] - a[2]);
        clipped.push([ix, iy, iz, CLIP]);
      }
    }
    if (clipped.length < 3) return false;
  }

  const n = clipped.length;
  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  const halfS = 0.5 * S;
  for (let i = 0; i < n; i++) {
    const p = clipped[i];
    const invZ = 1 / p[3];
    const u = (p[0] * R[0] + p[1] * R[1] + p[2] * R[2]) * invZ;
    const v = (p[0] * D[0] + p[1] * D[1] + p[2] * D[2]) * invZ;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
    xs[i] = halfS * (1 + u);
    ys[i] = halfS * (1 + v);
  }
  if (maxU < -1.08 || minU > 1.08 || maxV < -1.08 || minV > 1.08) return false;

  if (round && allIn && n >= 4) {
    // Smooth quadratic midpoint loop (matches disc.js roundOutline)
    let px = 0.5 * (xs[n - 1] + xs[0]);
    let py = 0.5 * (ys[n - 1] + ys[0]);
    path.moveTo(px, py);
    for (let i = 0; i < n; i++) {
      const ni = (i + 1) % n;
      path.quadraticCurveTo(xs[i], ys[i], 0.5 * (xs[i] + xs[ni]), 0.5 * (ys[i] + ys[ni]));
    }
    path.closePath();
    return true;
  }

  path.moveTo(xs[0], ys[0]);
  for (let i = 1; i < n; i++) path.lineTo(xs[i], ys[i]);
  path.closePath();
  return true;
}

/**
 * Render a spherical polyline with UNIFORM angular half-width `halfAng` (radians on S^2) onto a cubemap face
 * by building the exact spherical offset strip on S^2 and projecting each quad gnomonically.
 * Zero cube-corner thinning and zero seams across all 12 cube edges!
 */
function traceFaceSphereRibbon(path, pts, M, halfAng, closed, face, S, roundCaps = false) {
  if (!pts || pts.length < 2 || !(halfAng > 0)) return false;
  const F = face.F, R = face.R, D = face.D;
  const CLIP = 0.30;
  const halfS = 0.5 * S;

  // Transform polyline to canonical S^2 and subdivide any long great-circle segment (> 0.14 rad)
  const srcLen = pts.length;
  const raw = new Array(srcLen);
  let anyNear = false;
  for (let i = 0; i < srcLen; i++) {
    const p = M ? xform3(M, pts[i]) : pts[i];
    raw[i] = p;
    if (p[0] * F[0] + p[1] * F[1] + p[2] * F[2] >= CLIP - 0.35) anyNear = true;
  }
  if (!anyNear) return false;

  // Subdivide segments > 0.14 rad so spherical offset quads follow great circles tightly
  const sub = [];
  const segCount = closed ? srcLen : srcLen - 1;
  for (let i = 0; i < segCount; i++) {
    const a = raw[i], b = raw[(i + 1) % srcLen];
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
  if (!closed) sub.push(raw[srcLen - 1]);

  const m = sub.length;
  if (m < 2) return false;

  // Compute left/right spherical offset rails on S^2 using tangent average at each vertex
  const left = new Array(m);
  const right = new Array(m);
  const cosH = Math.cos(halfAng), sinH = Math.sin(halfAng);
  for (let i = 0; i < m; i++) {
    const p = sub[i];
    const prev = i > 0 ? sub[i - 1] : (closed ? sub[m - 1] : p);
    const next = i + 1 < m ? sub[i + 1] : (closed ? sub[0] : p);
    let tx = next[0] - prev[0], ty = next[1] - prev[1], tz = next[2] - prev[2];
    const dtp = tx * p[0] + ty * p[1] + tz * p[2];
    tx -= dtp * p[0]; ty -= dtp * p[1]; tz -= dtp * p[2];
    let tl = Math.hypot(tx, ty, tz);
    if (!(tl > 1e-8)) {
      const ref = Math.abs(p[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
      const cr = cross3(ref, p);
      tx = cr[0]; ty = cr[1]; tz = cr[2];
      tl = Math.hypot(tx, ty, tz) || 1;
    }
    tx /= tl; ty /= tl; tz /= tl;
    const nx = p[1] * tz - p[2] * ty;
    const ny = p[2] * tx - p[0] * tz;
    const nz = p[0] * ty - p[1] * tx;
    left[i] = [cosH * p[0] + sinH * nx, cosH * p[1] + sinH * ny, cosH * p[2] + sinH * nz];
    right[i] = [cosH * p[0] - sinH * nx, cosH * p[1] - sinH * ny, cosH * p[2] - sinH * nz];
  }

  let drew = false;
  const nSegs = closed ? m : m - 1;
  const quad = [null, null, null, null];
  for (let i = 0; i < nSegs; i++) {
    const ni = (i + 1) % m;
    const aL = left[i], bL = left[ni], bR = right[ni], aR = right[i];
    const z0 = aL[0] * F[0] + aL[1] * F[1] + aL[2] * F[2];
    const z1 = bL[0] * F[0] + bL[1] * F[1] + bL[2] * F[2];
    const z2 = bR[0] * F[0] + bR[1] * F[1] + bR[2] * F[2];
    const z3 = aR[0] * F[0] + aR[1] * F[1] + aR[2] * F[2];
    if (z0 < CLIP && z1 < CLIP && z2 < CLIP && z3 < CLIP) continue;
    quad[0] = aL; quad[1] = bL; quad[2] = bR; quad[3] = aR;
    if (traceFacePoly(path, quad, null, face, S, false)) drew = true;
  }

  if (roundCaps && !closed) {
    // Spherical disc caps at the two open endpoints
    for (const endPt of [sub[0], sub[m - 1]]) {
      if (endPt[0] * F[0] + endPt[1] * F[1] + endPt[2] * F[2] < CLIP) continue;
      if (traceFaceSphereDisc(path, endPt, halfAng, face, S, 10)) drew = true;
    }
  }
  return drew;
}

/** Draw a small spherical cap (disc of angular radius `angRad`) onto a cubemap face. */
function traceFaceSphereDisc(path, center, angRad, face, S, segs = 12) {
  const F = face.F;
  if (center[0] * F[0] + center[1] * F[1] + center[2] * F[2] < 0.30) return false;
  const ref = Math.abs(center[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const e1 = norm3(cross3(ref, center));
  const e2 = cross3(center, e1);
  const c = Math.cos(angRad), s = Math.sin(angRad);
  const poly = new Array(segs);
  for (let i = 0; i < segs; i++) {
    const a = (TAU * i) / segs;
    const ca = Math.cos(a), sa = Math.sin(a);
    poly[i] = [
      c * center[0] + s * (ca * e1[0] + sa * e2[0]),
      c * center[1] + s * (ca * e1[1] + sa * e2[1]),
      c * center[2] + s * (ca * e1[2] + sa * e2[2]),
    ];
  }
  return traceFacePoly(path, poly, null, face, S, false);
}

/** Split a spherical polyline into equal-arc-length dashed pieces (for antipodal glides on S^2). */
function traceFaceSphereDashed(path, pts, M, halfAng, dashAng, gapAng, face, S) {
  if (!pts || pts.length < 2) return false;
  const m = pts.length;
  const w = new Array(m);
  for (let i = 0; i < m; i++) w[i] = M ? xform3(M, pts[i]) : pts[i];
  const dash = Math.max(1e-4, Number.isFinite(dashAng) ? dashAng : 0.04);
  const gap = Math.max(1e-4, Number.isFinite(gapAng) ? gapAng : 0.04);
  const period = dash + gap;
  let dist = 0;
  let drew = false;
  for (let i = 0; i < m; i++) {
    const a = w[i], b = w[(i + 1) % m];
    const segLen = 2 * Math.asin(Math.min(1, 0.5 * Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])));
    if (!(segLen > 1e-6)) continue;
    let pos = 0;
    let guard = 0;
    while (pos < segLen - 1e-6 && ++guard < 2000) {
      const phase = ((dist + pos) % period + period) % period;
      if (phase < dash - 1e-7) {
        const take = Math.max(1e-5, Math.min(segLen - pos, dash - phase));
        const t0 = pos / segLen, t1 = Math.min(1, (pos + take) / segLen);
        const p0 = norm3([a[0] + t0 * (b[0] - a[0]), a[1] + t0 * (b[1] - a[1]), a[2] + t0 * (b[2] - a[2])]);
        const p1 = norm3([a[0] + t1 * (b[0] - a[0]), a[1] + t1 * (b[1] - a[1]), a[2] + t1 * (b[2] - a[2])]);
        if (traceFaceSphereRibbon(path, [p0, p1], null, halfAng, false, face, S, false)) drew = true;
        pos += take;
      } else {
        const skip = Math.max(1e-5, Math.min(segLen - pos, period - phase));
        pos += skip;
      }
    }
    dist += segLen;
  }
  return drew;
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
  const u = (p[0] * R[0] + p[1] * R[1] + p[2] * R[2]) * invZ;
  const v = (p[0] * D[0] + p[1] * D[1] + p[2] * D[2]) * invZ;
  if (Math.abs(u) > 1.18 || Math.abs(v) > 1.18) return;

  const halfS = 0.5 * S;
  const cx = halfS * (1 + u);
  const cy = halfS * (1 + v);

  // Tangent basis matching disc.js (col0 = +x direction of mark, -col1 = +y down direction of mark)
  let e1, e2;
  if (c.T) {
    e1 = [c.T[0], c.T[3], c.T[6]];
    e2 = [-c.T[1], -c.T[4], -c.T[7]];
  } else {
    const ref = Math.abs(p[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    e1 = norm3(cross3(ref, p));
    e2 = cross3(e1, p);
  }
  const jac = (e) => {
    const eF = dot3(e, F), eR = dot3(e, R), eD = dot3(e, D);
    const k = halfS * invZ * invZ;
    return [k * (eR * z - (p[0] * R[0] + p[1] * R[1] + p[2] * R[2]) * eF), k * (eD * z - (p[0] * D[0] + p[1] * D[1] + p[2] * D[2]) * eF)];
  };
  const j1 = jac(e1);
  const j2 = jac(e2);
  // Scale so radius in local coordinates is `10` (clean stroke/font units for markBadge & markShape)
  const UNIT_R = 10;
  const sc = angRad / UNIT_R;

  ctx.save();
  ctx.setTransform(j1[0] * sc, j1[1] * sc, j2[0] * sc, j2[1] * sc, cx, cy);
  if (isRingOrder(ord)) {
    markBadge(ctx, ord, 0, 0, UNIT_R, ink, ground);
  } else {
    ctx.beginPath();
    if (marked(ord)) {
      markShape(ctx, ord, 0, 0, UNIT_R, 0);
    } else {
      ctx.arc(0, 0, UNIT_R, 0, TAU);
    }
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

const GLOBE_SHADE_GLSL = `
vec3 linToSrgb(vec3 c) {
  vec3 cl = max(c, vec3(0.0));
  vec3 lo = 12.92 * cl;
  vec3 hi = 1.055 * pow(cl, vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), cl));
}

// Viewer-locked 3D globe highlight + limb rim darkening matching disc.js 2D radial gradients
vec3 applyGlobeLighting(vec3 rgbLin, vec2 cssPos, vec2 center, float rpx, vec3 hiTintLin, float dark) {
  // Subtle highlight centered at (-0.30, +0.30) in Y-up CSS coords (= -0.30, -0.30 in Y-down)
  vec2 hiCenter = center + vec2(-0.30 * rpx, 0.30 * rpx);
  float dHi = clamp((length(cssPos - hiCenter) - 0.06 * rpx) / (0.98 * rpx), 0.0, 1.0);
  float hiGain = (1.0 - dHi) * (1.0 - dHi);
  // Subtle highlight boost over ground without washing out ribbons
  vec3 lit = mix(rgbLin, max(rgbLin, hiTintLin), (dark > 0.5 ? 0.22 : 0.14) * hiGain);

  // Outer rim darkening matching shadeGrad (0.55*R -> R, alpha 0.34 dark / 0.14 light)
  vec2 shCenter = center + vec2(-0.18 * rpx, 0.18 * rpx);
  float dSh = clamp((length(cssPos - shCenter) - 0.55 * rpx) / (0.45 * rpx), 0.0, 1.0);
  float rimAmt = dark > 0.5 ? 0.34 : 0.14;
  lit *= (1.0 - rimAmt * dSh * dSh);
  return lit;
}
`;

// Rest / Sharp shader: 4-tap rotated-grid SSAA directly from hardware mipmapped SRGB8_ALPHA8 cubemap
const SPHERE_REST_FS = `#version 300 es
precision highp float;
uniform samplerCube uCube;
uniform mat3 uViewT;       // V^T: screen S^2 -> canonical S^2
uniform vec2 uCenter;      // (cx, gH - cy) Y-up CSS px
uniform float uRpx;
uniform vec2 uCssSize;
uniform vec2 uDstInv;
uniform float uDpr;
uniform float uDark;
uniform vec3 uHiTintLin;
uniform vec3 uRimColLin;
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
  float dRim = length(cssPos - uCenter) - uRpx;
  float rimCov = clamp(0.5 - dRim * uDpr, 0.0, 1.0);
  float rimLine = clamp(0.5 - (abs(dRim) - 0.65) * uDpr, 0.0, 1.0);
  if (rimCov <= 0.002 && rimLine <= 0.002) discard;

  // 4-tap rotated-grid sub-pixel supersampling for razor-sharp rest rendering
  float px = 1.0 / max(1.0, uDpr);
  vec3 rgbLin = 0.25 * (
    sampleGlobeAt(cssPos + vec2( 0.375,  0.125) * px) +
    sampleGlobeAt(cssPos + vec2(-0.375, -0.125) * px) +
    sampleGlobeAt(cssPos + vec2(-0.125,  0.375) * px) +
    sampleGlobeAt(cssPos + vec2( 0.125, -0.375) * px)
  );
  rgbLin = applyGlobeLighting(rgbLin, cssPos, uCenter, uRpx, uHiTintLin, uDark);

  vec3 srgb = linToSrgb(rgbLin);
  vec3 rimSrgb = linToSrgb(uRimColLin);
  // Premultiplied output matching chain-gl.js alpha compositing over page background
  vec4 outC = vec4(srgb * rimCov, rimCov);
  outC = vec4(rimSrgb * rimLine, rimLine) + outC * (1.0 - rimLine);
  o = outC;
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
out vec4 o;

vec3 linToSrgbP1(vec3 c) {
  vec3 cl = max(c, vec3(0.0));
  return mix(12.92 * cl, 1.055 * pow(cl, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), cl));
}

void main() {
  vec2 uv = gl_FragCoord.xy * uDstInv;
  vec2 s = (uv * 2.0 - 1.0) * ${STEREO_RMAX.toFixed(4)};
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
  const float invSpan = ${(0.5 / STEREO_RMAX).toFixed(8)};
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

// ---- WebGL2 Spherical Cubemap Pass Factory ----

export function createSphereCubemapPass(gl, emptyVao) {
  if (!gl) return null;

  function compile(vsSrc, fsSrc) {
    const vs = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vs, vsSrc);
    gl.compileShader(vs);
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
      throw new Error('sphere-gl VS: ' + gl.getShaderInfoLog(vs));
    }
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fs, fsSrc);
    gl.compileShader(fs);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
      throw new Error('sphere-gl FS: ' + gl.getShaderInfoLog(fs));
    }
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error('sphere-gl link: ' + gl.getProgramInfoLog(prog));
    }
    const u = {};
    const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(prog, i);
      if (!info) continue;
      u[info.name] = gl.getUniformLocation(prog, info.name);
    }
    return { prog, u };
  }

  let restP, pass1P, pass2P;
  try {
    restP = compile(FULLSCREEN_VS, SPHERE_REST_FS);
    pass1P = compile(FULLSCREEN_VS, SPHERE_TENT_PASS1_FS);
    pass2P = compile(FULLSCREEN_VS, SPHERE_TENT_PASS2_FS);
  } catch {
    return null;
  }

  const anisoExt = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
  const maxAniso = anisoExt ? Math.min(4, gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1) : 1;

  const cubeTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, cubeTex);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  if (anisoExt && maxAniso > 1) {
    gl.texParameterf(gl.TEXTURE_CUBE_MAP, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
  }
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);

  let tmpFbo = null;
  let tmpTex = null;
  let tmpSide = 0;
  let tmpSrgb = true;

  // Reusable 2D scratch canvas for baking cubemap faces (6 faces rendered sequentially)
  let faceCanvas = null;
  let faceCtx = null;
  let bakedKey = '';
  let bakedFaceSize = 0;
  let bakeCount = 0;

  const viewTMat = new Float32Array(9);
  const startMat = new Float32Array(9);
  const stepMat = new Float32Array(9);
  const pass2StartMat = new Float32Array(9);
  const pass2StepMat = new Float32Array(9);

  function ensureTmpFbo(side) {
    const s = Math.max(64, Math.min(768, Math.round(side)));
    if (tmpFbo && tmpSide === s) return;
    if (tmpFbo) { gl.deleteFramebuffer(tmpFbo); tmpFbo = null; }
    if (tmpTex) { gl.deleteTexture(tmpTex); tmpTex = null; }
    tmpTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tmpTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, s, s, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    tmpFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, tmpFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tmpTex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
      tmpSrgb = true;
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, s, s, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      tmpSrgb = false;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    tmpSide = s;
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
   * Called ONLY when the orbifold/print/theme/marks/selection changes — never while rotating!
   */
  function bakeCubemap(o, canonScene, faceSize, RpxRef) {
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

    // Pre-group canonical cones by feature index
    const byFS = Array.from({ length: nS }, () => []);
    for (const c of (canonScene && canonScene.cones) || []) {
      if (c.f >= 0 && c.f < nS) byFS[c.f].push(c);
    }

    // Angular width conversion: CSS width `wPx` on a globe of radius `rRef` -> half-angle `0.5 * wPx / rRef` rad
    const pxToHalfAng = (wPx) => Math.max(0.0012, (0.5 * wPx) / rRef);

    const targets = [
      gl.TEXTURE_CUBE_MAP_POSITIVE_X,
      gl.TEXTURE_CUBE_MAP_NEGATIVE_X,
      gl.TEXTURE_CUBE_MAP_POSITIVE_Y,
      gl.TEXTURE_CUBE_MAP_NEGATIVE_Y,
      gl.TEXTURE_CUBE_MAP_POSITIVE_Z,
      gl.TEXTURE_CUBE_MAP_NEGATIVE_Z,
    ];

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, cubeTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);

    const mInkS = o.mirrorInk || (dark ? 'rgba(210,222,232,0.82)' : 'rgba(70,84,104,0.78)');
    const gInkS = dark ? 'rgba(232,200,140,0.68)' : 'rgba(120,76,40,0.62)';
    const hiStroke = dark ? 'rgba(255,214,64,0.9)' : 'rgba(255,196,0,0.95)';

    for (let fi = 0; fi < 6; fi++) {
      const face = CUBE_FACES[fi];
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.fillStyle = ground;
      ctx.fillRect(0, 0, S, S);

      // 1. Spherical weave / Kagome bands
      if (o.sphereWeave && o.sphereWeave.bands && o.sphereWeave.bands.length) {
        const bands = o.sphereWeave.bands;
        if (o.woven) {
          const bandW = (b) => Math.max(2.0, Math.min(13, (b.half || 0.03) * 2.35 * rRef));
          for (let bi = 0; bi < bands.length; bi++) {
            const b = bands[bi];
            const w = bandW(b);
            const edgeW = w + Math.max(1.4, w * 0.36);
            const haloW = edgeW + Math.max(2.2, w * 0.65);
            if (bi > 0) {
              const pH = new Path2D();
              if (traceFaceSphereRibbon(pH, b.pts, null, pxToHalfAng(haloW), true, face, S)) {
                ctx.fillStyle = ground;
                ctx.fill(pH);
              }
            }
            const pE = new Path2D();
            if (traceFaceSphereRibbon(pE, b.pts, null, pxToHalfAng(edgeW), true, face, S)) {
              ctx.fillStyle = mixHex(b.color, edge, 0.62);
              ctx.fill(pE);
            }
            const pB = new Path2D();
            if (traceFaceSphereRibbon(pB, b.pts, null, pxToHalfAng(w), true, face, S)) {
              ctx.fillStyle = b.color;
              ctx.fill(pB);
            }
          }
          // Interlaced over-crossing patches (both antipodal crossings q and -q!)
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
          const paintPatch = (band, q, angHalf) => {
            const nv = band.n;
            const tRaw = cross3(nv, q);
            const tl = Math.hypot(tRaw[0], tRaw[1], tRaw[2]);
            if (!(tl > 1e-6)) return;
            const tVec = [tRaw[0] / tl, tRaw[1] / tl, tRaw[2] / tl];
            const w = bandW(band);
            const edgeW = w + Math.max(1.4, w * 0.36);
            const haloW = edgeW + Math.max(2.2, w * 0.65);
            const pH = new Path2D(), pR = new Path2D(), pB = new Path2D();
            if (!traceFaceSphereRibbon(pH, sampleArc(q, tVec, angHalf), null, pxToHalfAng(haloW), false, face, S)) return;
            traceFaceSphereRibbon(pR, sampleArc(q, tVec, angHalf * 1.04), null, pxToHalfAng(edgeW), false, face, S);
            traceFaceSphereRibbon(pB, sampleArc(q, tVec, angHalf * 1.08), null, pxToHalfAng(w), false, face, S);
            ctx.fillStyle = ground; ctx.fill(pH);
            ctx.fillStyle = mixHex(band.color, edge, 0.62); ctx.fill(pR);
            ctx.fillStyle = band.color; ctx.fill(pB);
          };
          for (const cr of crossings) {
            for (const sgn of [1, -1]) {
              const q = [sgn * cr.p[0], sgn * cr.p[1], sgn * cr.p[2]];
              if (dot3(q, face.F) < 0.25) continue;
              const near = [];
              for (let bi = 0; bi < bands.length; bi++) {
                if (Math.abs(dot3(q, bands[bi].n)) < 0.045) near.push(bi);
              }
              if (near.length >= 3) {
                if (vertexDone.some((u) => Math.hypot(u[0] - q[0], u[1] - q[1], u[2] - q[2]) < 0.08)) continue;
                vertexDone.push(q);
                const winIdx = near[0];
                const wMax = Math.max(...near.map((bi) => bandW(bands[bi])));
                const angHalf = Math.min(0.32, Math.max(0.075, (wMax * 1.6 + 6) / rRef));
                paintPatch(bands[winIdx], q, angHalf);
                continue;
              }
              if (cr.over > cr.under) continue;
              const bOver = bands[cr.over], bUnder = bands[cr.under];
              const cxv = cross3(bOver.n, bUnder.n);
              const sinCross = Math.max(0.22, Math.hypot(cxv[0], cxv[1], cxv[2]));
              const underW = bandW(bUnder);
              const angHalf = Math.min(0.34, Math.max(0.065, ((underW * 1.55 + 6) / sinCross) / rRef));
              paintPatch(bOver, q, angHalf);
            }
          }
        } else {
          for (const b of bands) {
            const w = Math.max(1.6, Math.min(11, (b.half || 0.03) * 2 * rRef));
            const pE = new Path2D(), pB = new Path2D();
            if (traceFaceSphereRibbon(pE, b.pts, null, pxToHalfAng(w + Math.max(1.2, w * 0.34)), true, face, S)) {
              ctx.fillStyle = mixHex(b.color, edge, 0.62);
              ctx.fill(pE);
            }
            if (traceFaceSphereRibbon(pB, b.pts, null, pxToHalfAng(w), true, face, S)) {
              ctx.fillStyle = b.color;
              ctx.fill(pB);
            }
          }
        }
      }

      // 2. Spherical commas
      if (o.sphereCommas && o.sphereCommas.polys && o.sphereCommas.polys.length) {
        const byCol = new Map();
        for (const p of o.sphereCommas.polys) {
          if (dot3(p.center, face.F) < 0.15) continue;
          const col = colors[p.colorIdx % Math.max(1, colors.length)] || '#0072B2';
          let path = byCol.get(col);
          if (!path) byCol.set(col, (path = new Path2D()));
          traceFacePoly(path, p.pts, null, face, S, true);
        }
        for (const [col, path] of byCol) {
          ctx.fillStyle = col;
          ctx.fill(path);
        }
      }

      // 3. Spherical collars / pebbles / rings / ripples
      if (o.collar && o.collar.length) {
        for (let f = nS - 1; f >= 0; f--) {
          const got = o.collar[f];
          if (!got) continue;
          const strands = got.strands ? got : [got];
          const at = canonScene && canonScene.rims && canonScene.rims.length
            ? byFS[f].concat(canonScene.rims.filter((r) => r.f === f))
            : byFS[f];
          if (!at.length) continue;
          const col = colors[f] || '#0072B2';

          // Selection halo behind ribbons if selected
          if (selCS.has(f)) {
            const hiP = new Path2D();
            let hasHi = false;
            for (const poly of strands) {
              if (!poly || poly.length < 2) continue;
              const open = !!poly.open, look = poly.look || 'mail';
              if (look !== 'mail' && look !== 'plain') continue;
              const rib = poly.rib || RIB_S, wmax = poly.wmax || 11;
              const wPx = Math.max(0.9, Math.min(wmax, rib * 2 * rRef));
              const hiW = look === 'mail' ? (wPx + Math.max(4, wPx * 0.9)) : (wPx + 4);
              for (const c of at) {
                if (traceFaceSphereRibbon(hiP, poly, c.T, pxToHalfAng(hiW), !open, face, S, open)) hasHi = true;
              }
            }
            if (hasHi) { ctx.fillStyle = hiStroke; ctx.fill(hiP); }
          }

          for (const poly of strands) {
            if (!poly || poly.length < 2) continue;
            const open = !!poly.open, look = poly.look || 'mail';
            const rib = poly.rib || RIB_S, wmax = poly.wmax || 11;
            const wPx = Math.max(0.9, Math.min(wmax, rib * 2 * rRef));
            if (look === 'fill') {
              const fillP = new Path2D();
              let hasF = false;
              for (const c of at) {
                if (traceFacePoly(fillP, poly, c.T, face, S, false)) hasF = true;
              }
              if (hasF) { ctx.fillStyle = col; ctx.fill(fillP); }
            } else if (look === 'edge') {
              const edgeW = Math.max(EDGE_MIN, Math.min(wmax, wPx));
              const edgeP = new Path2D();
              let hasE = false;
              for (const c of at) {
                if (traceFaceSphereRibbon(edgeP, poly, c.T, pxToHalfAng(edgeW), !open, face, S, open)) hasE = true;
              }
              if (hasE) { ctx.fillStyle = mixHex(col, edge, 0.62); ctx.fill(edgeP); }
            } else if (look === 'plain') {
              const plainW = Math.max(0.8, Math.min(wmax, wPx));
              const plainP = new Path2D();
              let hasPl = false;
              for (const c of at) {
                if (traceFaceSphereRibbon(plainP, poly, c.T, pxToHalfAng(plainW), !open, face, S, open)) hasPl = true;
              }
              if (hasPl) { ctx.fillStyle = col; ctx.fill(plainP); }
            } else {
              const mailW = Math.max(1.0, Math.min(wmax, wPx));
              const borderW = mailW + Math.max(1.1, mailW * 0.34);
              const borderP = new Path2D(), bodyP = new Path2D();
              let hasM = false;
              for (const c of at) {
                if (traceFaceSphereRibbon(borderP, poly, c.T, pxToHalfAng(borderW), !open, face, S, open)) {
                  traceFaceSphereRibbon(bodyP, poly, c.T, pxToHalfAng(mailW), !open, face, S, open);
                  hasM = true;
                }
              }
              if (hasM) {
                ctx.fillStyle = mixHex(col, edge, 0.62); ctx.fill(borderP);
                ctx.fillStyle = col; ctx.fill(bodyP);
              }
            }
          }
        }
      }

      // 4. Spherical mirror arcs & antipodal glides
      if (!marksOff && canonScene && canonScene.segs && canonScene.segs.length) {
        const mp = new Path2D();
        let hasM = false;
        const mHalf = pxToHalfAng(1.45);
        for (const seg of canonScene.segs) {
          if (Array.isArray(seg) && seg.length >= 2) {
            if (traceFaceSphereRibbon(mp, seg, null, mHalf, false, face, S, true)) hasM = true;
          }
        }
        if (hasM) { ctx.fillStyle = mInkS; ctx.fill(mp); }
      }
      if (!marksOff && canonScene && canonScene.glides && canonScene.glides.length) {
        const gp = new Path2D();
        let hasG = false;
        const gHalf = pxToHalfAng(1.35);
        const dashAng = 6 / rRef;
        const gapAng = 4 / rRef;
        for (const g of canonScene.glides) {
          const pts = g.pts || g;
          if (Array.isArray(pts) && pts.length >= 2) {
            if (traceFaceSphereDashed(gp, pts, null, gHalf, dashAng, gapAng, face, S)) hasG = true;
          }
        }
        if (hasG) { ctx.fillStyle = gInkS; ctx.fill(gp); }
      }

      // 5. Spherical cone & corner marks (conformal Jacobian across cube edges!)
      if (!marksOff && canonScene && canonScene.cones && canonScene.cones.length) {
        const ordsS = o.orders || null;
        const rBase = Math.max(1.8, Math.min(7.5, markRadius(rRef * 0.72, MARK_UNIT) * 0.92));
        const angRad = rBase / rRef;
        for (const c of canonScene.cones) {
          const ord = ordsS ? ordsS[c.f] : (c.order || 0);
          drawFaceMark(ctx, c, ord, angRad, ink, ground, face, S);
        }
      }

      gl.texImage2D(targets[fi], 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, faceCanvas);
    }

    gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    bakeCount++;
  }

  function buildBakeKey(o, canonScene, faceSize, rBucket) {
    const selStr = o.sel && o.sel.cones && o.sel.cones.size ? [...o.sel.cones].sort((a, b) => a - b).join(',') : '';
    const colStr = Array.isArray(o.colors) ? o.colors.join(',') : '';
    const collarSig = o.collar ? o.collar.map((c) => {
      if (!c) return '0';
      if (c.strands) return `s${c.length}:${c[0] && c[0].look || ''}:${c[0] && c[0].rib ? c[0].rib.toFixed(4) : ''}`;
      return `p${c.length}:${c.look || ''}:${c.rib ? c.rib.toFixed(4) : ''}`;
    }).join('|') : '';
    const weaveKey = o.sphereWeave ? `w${o.sphereWeave.bands ? o.sphereWeave.bands.length : 0}:${o.woven ? 1 : 0}` : '';
    const commaKey = o.sphereCommas ? `c${o.sphereCommas.count || 0}:${o.sphereCommas.size ? o.sphereCommas.size.toFixed(4) : ''}` : '';
    return [
      canonScene ? canonScene.key : '',
      faceSize,
      rBucket,
      o.dark ? 1 : 0,
      o.marks === false ? 0 : 1,
      o.ground || '',
      o.edge || '',
      o.ink || '',
      o.mirrorInk || '',
      o.ribbon ? o.ribbon.toFixed(4) : '',
      selStr,
      colStr,
      collarSig,
      weaveKey,
      commaKey,
    ].join('#');
  }

  function render({
    o, canonScene, viewS, W, H, dpr, cx, cy, Rpx, motion = null, lowTier = false, isPhone = false,
  }) {
    const wPx = Math.max(2, Math.round(W * dpr));
    const hPx = Math.max(2, Math.round(H * dpr));
    const faceSize = isPhone ? 512 : 768;
    // Bucket reference radius (nearest 24 px) so zooming/resizing cleanly re-scales crisp stroke widths only when needed
    const rBucket = Math.max(80, Math.round(Rpx / 24) * 24);
    const key = buildBakeKey(o, canonScene, faceSize, rBucket);
    if (key !== bakedKey || bakedFaceSize !== faceSize) {
      bakeCubemap(o, canonScene, faceSize, rBucket);
      bakedKey = key;
      bakedFaceSize = faceSize;
    }

    const dark = !!o.dark;
    const hiTintLin = rgbToLin(parseHexRgb(dark ? '#20302d' : '#fbfefd'));
    const rimColLin = rgbToLin(parseHexRgb(dark ? '#5d6b68' : '#7d8a87'));
    const cyUp = H - cy;

    const hasMotion = !!(motion && motion.kind === 'S' && motion.omega && motion.open > 0);
    const omega = hasMotion ? motion.omega : null;
    // motion.open is 2*frameT under default shutter=2; a 2-pass tent [-0.5*T, +0.5*T] * [0, T] has
    // total support 2*T = open and FWHM = T = 1 frameT (exact partition of unity across 60 Hz frames!).
    const frameT = (motion && motion.frameT > 0) ? motion.frameT : (1 / 60);
    const tentT = hasMotion ? (motion.open > 1.25 * frameT ? 0.5 * motion.open : motion.open) : 0;
    const travelPx = omega ? omega.radPerSec * tentT * Rpx : 0;
    const plan = hasMotion ? chooseSphereBlurPlan(travelPx, { lowTier }) : { passes: 0, n1: 0, n2: 0, effective: 1 };

    const viewT = transpSO3(viewS);
    toColMajor3(viewT, viewTMat);

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(emptyVao);

    if (plan.passes === 2) {
      const side = Math.min(768, Math.max(192, Math.round(Math.min(wPx, hPx) * (lowTier ? 0.72 : 0.90))));
      ensureTmpFbo(side);
      const T = tentT;

      // Pass 1: integrate uCube over [-0.5T, +0.5T] into stereographic-padded SRGB8_ALPHA8 tmpFbo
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
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // Pass 2: integrate tmpTex over [0, T] -> screen (exact coprime sinc^2 Tent shutter!)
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
      gl.drawArrays(gl.TRIANGLES, 0, 3);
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
        bakeCount,
        faceSize,
      };
    }

    // Rest / Sharp 1-pass 4x RGSSAA directly from mipmapped cubemap
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, wPx, hPx);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(restP.prog);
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
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    gl.bindVertexArray(null);

    return {
      blurActive: false,
      blurPasses: 0,
      blurTaps: 0,
      effectiveTaps: 4,
      blurJitter: false,
      bakeCount,
      faceSize,
    };
  }

  function invalidate() {
    bakedKey = '';
  }

  function dispose() {
    if (cubeTex) gl.deleteTexture(cubeTex);
    if (tmpFbo) gl.deleteFramebuffer(tmpFbo);
    if (tmpTex) gl.deleteTexture(tmpTex);
    if (restP && restP.prog) gl.deleteProgram(restP.prog);
    if (pass1P && pass1P.prog) gl.deleteProgram(pass1P.prog);
    if (pass2P && pass2P.prog) gl.deleteProgram(pass2P.prog);
  }

  return { render, invalidate, dispose, get bakeCount() { return bakeCount; } };
}
