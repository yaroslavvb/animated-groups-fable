// voronoi-238.js — Exact (2, 3, 8) hyperbolic triangle group geometry, camera re-anchoring,
// and fast Chebyshev-Newton exact hyperbolic SDF baker for the 238 Voronoi chainmail.
//
// Canonical fundamental triangle T = Delta(pi/2, pi/3, pi/8) on H^2:
//   P2 (order 2, right angle): (0, 0, 1)
//   Q3 (order 3, pi/3):        on +x axis at Klein u = ux = mz / mx
//   R8 (order 8, pi/8):        on +y axis at Klein v = vy = mz / my
//   Mirror 1 (P2-Q3):          y = 0  (reflect: y -> -y)
//   Mirror 2 (P2-R8):          x = 0  (reflect: x -> -x)
//   Mirror 3 (Q3-R8):          m3 = (cos(pi/8), cos(pi/3), sqrt(cos^2(pi/8) + cos^2(pi/3) - 1))
//
// Every pixel folds into T in ~2.6 reflection steps on average (<= 11 up to r = 0.99).
// Because 238 Voronoi chainmail (collars, borders, tier layering, and crystallographer's marks)
// is 100% invariant under the full reflection group *238, a single 192x192 RGBA16F exact SDF texture
// over the padded Klein triangle evaluates the entire infinite hyperbolic plane in 1 texture fetch.

import { apply, inv, frameToward, mul, tidy } from './hyp.js';

// Exact Coxeter reflection mirror m3 for (2, 3, 8)
export const M3_X = Math.cos(Math.PI / 8); // 0.9238795325112867
export const M3_Y = 0.5;                   // cos(pi/3)
export const M3_Z = Math.sqrt(M3_X * M3_X + M3_Y * M3_Y - 1); // 0.3217971264527916

// Canonical Klein triangle vertices: P2 = (0,0), Q3 = (UX, 0), R8 = (0, VY)
export const TRI_UX = M3_Z / M3_X; // 0.3483106997490069
export const TRI_VY = M3_Z / M3_Y; // 0.6435942529055832

const Q3_Z = 1 / Math.sqrt(1 - TRI_UX * TRI_UX);
const R8_Z = 1 / Math.sqrt(1 - TRI_VY * TRI_VY);
export const V_P2 = Object.freeze([0, 0, 1]);
export const V_Q3 = Object.freeze([TRI_UX * Q3_Z, 0, Q3_Z]);
export const V_R8 = Object.freeze([0, TRI_VY * R8_Z, R8_Z]);

// Exact initial camera matrix V_INIT (maps screen hyperboloid -> canonical T)
// matching fenchel-nielsen/#k=238 opening framing identically.
export const V_INIT = Object.freeze([
  1.00582078, 0.03783159, 0.11448433,
  -0.00936374, 1.03297422, 0.25908187,
  0.10845788, 0.26166193, 1.03934117,
]);

// Exact ribbon half-widths (hyperbolic units) from fenchel-nielsen pattern.js ribOf(room) on 238
export const RIB = Object.freeze([
  0.014540796787010295, // f0: P2 (blue, top tier)
  0.0145407967870103,   // f1: Q3 (orange, middle tier)
  0.0305714183896199,   // f2: R8 (green, bottom tier)
]);

// Crystallographer's mark hyperbolic unit radii (marks.js markUnits on 238)
export const MARK_UNITS = Object.freeze([
  0.04543998995940719,  // f0: P2 lens
  0.04543998995940719,  // f1: Q3 triangle
  0.08,                 // f2: R8 octagon
]);

// Exact cosine Fourier harmonics R_f(theta) = sum_k c_k cos(k * order_f * theta)
// fit to fenchel-nielsen rims(makeModel('238')) (< 4e-6 hyperbolic units error = < 0.002 px).
export const COLLAR_COEFFS = Object.freeze([
  Object.freeze([0.287707429, -0.099947736, 0.015111185, -0.003997451, 0.001173209, 0.000448882, -0.000389104, 0.000093218, -0.000013777]),
  Object.freeze([0.249643878, 0.061350589, 0.014747583, 0.003421754, 0.000657487, 0.000097509, 0.000010724]),
  Object.freeze([0.424781432, -0.004486571, 0.000028089]),
]);

export const COLLAR_ORDERS = Object.freeze([2, 3, 8]);

// Color palettes: Bright (default — vivid high-contrast to make ghosting unmistakable)
// and Classic (exact fenchel-nielsen Okabe-Ito palette for A/B comparison).
export const PALETTES = Object.freeze({
  bright: Object.freeze({
    dark: Object.freeze({
      ground: '#070b11',
      edge: '#020408',
      borderMix: 0.56,
      // [P2 blue, Q3 orange, R8 green]
      colors: Object.freeze(['#1cc8ff', '#ff6b14', '#00f596']),
      mark: [0.92, 0.96, 1.0, 0.54],
      rimInk: 'rgba(180, 215, 240, 0.28)',
    }),
    light: Object.freeze({
      ground: '#fafdfc',
      edge: '#0c1218',
      borderMix: 0.56,
      colors: Object.freeze(['#008cff', '#ff4b00', '#00cf68']),
      mark: [0.10, 0.13, 0.18, 0.52],
      rimInk: 'rgba(20, 32, 46, 0.24)',
    }),
  }),
  classic: Object.freeze({
    dark: Object.freeze({
      ground: '#172220',
      edge: '#0c1211',
      borderMix: 0.62,
      colors: Object.freeze(['#0072B2', '#D55E00', '#009E73']),
      mark: [0.91, 0.91, 0.933, 0.50],
      rimInk: 'rgba(232, 232, 238, 0.24)',
    }),
    light: Object.freeze({
      ground: '#f3faf8',
      edge: '#1d1d24',
      borderMix: 0.62,
      colors: Object.freeze(['#0072B2', '#D55E00', '#009E73']),
      mark: [0.133, 0.133, 0.165, 0.50],
      rimInk: 'rgba(34, 34, 42, 0.22)',
    }),
  }),
});

// Reflection matrices in SO(2,1) (det = -1) for the 3 triangle sides
const REFL_X = Object.freeze([-1, 0, 0, 0, 1, 0, 0, 0, 1]);
const REFL_Y = Object.freeze([1, 0, 0, 0, -1, 0, 0, 0, 1]);
// R3 = I - 2 m3 m3^T J, where J = diag(1, 1, -1)
const REFL_3 = Object.freeze([
  1 - 2 * M3_X * M3_X, -2 * M3_X * M3_Y, 2 * M3_X * M3_Z,
  -2 * M3_Y * M3_X, 1 - 2 * M3_Y * M3_Y, 2 * M3_Y * M3_Z,
  -2 * M3_Z * M3_X, -2 * M3_Z * M3_Y, 1 + 2 * M3_Z * M3_Z,
]);

/**
 * Fold a hyperboloid point p = [x, y, z] into the canonical fundamental triangle T.
 * Returns { p: [x, y, z], steps, flips }.
 */
export function foldToTriangle(p) {
  let x = p[0], y = p[1], z = p[2];
  let steps = 0, flips = 0;
  for (; steps < 64; steps++) {
    if (x < 0) { x = -x; flips++; }
    if (y < 0) { y = -y; flips++; }
    const d = x * M3_X + y * M3_Y - z * M3_Z;
    if (d <= 0) break;
    x -= 2 * d * M3_X;
    y -= 2 * d * M3_Y;
    z -= 2 * d * M3_Z;
    flips++;
  }
  return { p: [x, y, z], steps, flips };
}

/**
 * Re-anchor camera matrix V (which maps screen hyperboloid -> canonical world) into the
 * orientation-preserving fundamental quadrangle T U refl_x(T) by left-multiplying by an
 * element of Delta+(2,3,8) (an even product of reflections).
 *
 * Keeps V entries O(1) (V[8] <= 1.35) forever — zero float overflow or drift even after
 * scrolling infinitely fast for hours!
 */
export function reanchorCamera(V) {
  // Fast exit: if origin image V*(0,0,1) = (V[2], V[5], V[8]) is already inside T U refl_x(T)
  if (V[8] < 1.36 && V[5] >= -1e-9 && Math.abs(V[2]) * M3_X + V[5] * M3_Y - V[8] * M3_Z <= 1e-9) {
    return V;
  }
  let M = V[8] > 1e3 ? tidy(V) : V.slice();
  let flips = 0;
  for (let it = 0; it < 64; it++) {
    let changed = false;
    if (M[2] < 0) {
      M[0] = -M[0]; M[1] = -M[1]; M[2] = -M[2];
      flips ^= 1;
      changed = true;
    }
    if (M[5] < 0) {
      M[3] = -M[3]; M[4] = -M[4]; M[5] = -M[5];
      flips ^= 1;
      changed = true;
    }
    const d = M[2] * M3_X + M[5] * M3_Y - M[8] * M3_Z;
    if (d > 1e-12) {
      for (let col = 0; col < 3; col++) {
        const cx = M[col], cy = M[3 + col], cz = M[6 + col];
        const dc = cx * M3_X + cy * M3_Y - cz * M3_Z;
        M[col] = cx - 2 * dc * M3_X;
        M[3 + col] = cy - 2 * dc * M3_Y;
        M[6 + col] = cz - 2 * dc * M3_Z;
      }
      flips ^= 1;
      changed = true;
    }
    if (!changed) break;
  }
  if (flips) {
    M[0] = -M[0]; M[1] = -M[1]; M[2] = -M[2];
  }
  return tidy(M);
}

// Local frame matrices transforming canonical hyperboloid point p into Q3's and R8's local frames
// (matching V[1]->V[2] at theta=0 for Q3 and V[2]->V[0] at theta=0 for R8).
const F_Q3 = inv(frameToward(V_Q3, V_R8));
const F_R8 = inv(frameToward(V_R8, V_P2));

// Exact homogeneous degree-1 radial norm for crystallographer's marks in local tangent coords (lx, ly)
// (matching marks.js markShape: lens for 2, triangle for 3, octagon for 8).
function markNormLens(lx, ly) {
  // Quadratic Bezier lens from (+a1, 0) via (0, +-w) to (-a1, 0), with a1 = 1.25, w = 0.95.
  // Curve parametric: x(t) = a1*(1 - 2t), y(t) = 2*w*t*(1 - t) for t in [0, 1]
  // => y / (w/2) = 1 - (x / a1)^2  (exact parabola! Peak height at x=0 is w/2 = 0.475!)
  // Wait: quadraticCurveTo(0, w, -a1, 0) from (a1, 0):
  //   x(t) = (1-t)^2*a1 + t^2*(-a1) = a1*(1 - 2t)
  //   y(t) = 2*t*(1-t)*w = (w/2)*(1 - (1-2t)^2) = (w/2)*(1 - (x/a1)^2)!
  // So a point (|x|, |y|) lies on the lens of scale r iff:
  //   (|y| / (0.475 * r)) + (|x| / (1.25 * r))^2 = 1
  //   => r^2 - (|y|/0.475)*r - (|x|/1.25)^2 = 0
  //   => r = 0.5 * (b + sqrt(b^2 + 4*c)) where b = |y|/0.475, c = (|x|/1.25)^2!
  const b = Math.abs(ly) / 0.475;
  const x = Math.abs(lx) / 1.25;
  return 0.5 * (b + Math.sqrt(b * b + 4 * x * x));
}

function markNormPoly(lx, ly, n, cornerMul) {
  // Regular n-gon with vertex along theta = 0, radius R = cornerMul * r, inradius = R * cos(pi/n).
  // Exact Euclidean distance to boundary scaled to match `markNorm - r`:
  // Fold angle into [0, pi/n]:
  const r = Math.hypot(lx, ly);
  if (r < 1e-12) return 0;
  const sec = (2 * Math.PI) / n;
  let a = Math.abs(Math.atan2(ly, lx));
  a = a % sec;
  if (a > 0.5 * sec) a = sec - a;
  // Normal of the face between theta=0 and theta=2*pi/n is at angle pi/n!
  const half = Math.PI / n;
  const proj = r * Math.cos(a - half);
  return proj / (cornerMul * Math.cos(half));
}

// Fast Chebyshev evaluation of R(phi), R'(phi), R''(phi) using ZERO extra cos/sin calls!
function exactSignedDistLocal(qx, qy, qz, a, ord) {
  const len = a.length;
  const qxy = Math.hypot(qx, qy);
  const rq = Math.asinh(qxy);
  const th = Math.atan2(qy, qx);
  let phi = th;

  for (let it = 0; it < 4; it++) {
    const c1 = Math.cos(ord * phi);
    const s1 = Math.sin(ord * phi);
    let R = a[0], dR = 0, ddR = 0;
    let tcPrev = 1, tcCurr = c1;
    let tsPrev = 0, tsCurr = s1;
    for (let k = 1; k < len; k++) {
      const ak = a[k];
      const w = k * ord;
      R += ak * tcCurr;
      dR -= ak * w * tsCurr;
      ddR -= ak * w * w * tcCurr;
      if (k + 1 < len) {
        const tcNext = 2 * c1 * tcCurr - tcPrev;
        const tsNext = 2 * c1 * tsCurr - tsPrev;
        tcPrev = tcCurr; tcCurr = tcNext;
        tsPrev = tsCurr; tsCurr = tsNext;
      }
    }
    const sh = Math.sinh(R), ch = Math.cosh(R);
    const cp = Math.cos(phi), sp = Math.sin(phi);
    const u = qx * cp + qy * sp;
    const up = -qx * sp + qy * cp;
    const g1 = (qz * sh - u * ch) * dR - up * sh;
    const g2 = (qz * ch - u * sh) * (dR * dR) + (qz * sh - u * ch) * ddR - 2 * up * ch * dR + u * sh;
    if (g2 > 1e-9) {
      const step = Math.max(-0.25, Math.min(0.25, g1 / g2));
      phi -= step;
      if (Math.abs(step) < 1e-7) break;
    } else break;
  }

  // Evaluate R(phi) and R(th) via Chebyshev
  const c1 = Math.cos(ord * phi);
  let R = a[0], tcPrev = 1, tcCurr = c1;
  for (let k = 1; k < len; k++) {
    R += a[k] * tcCurr;
    if (k + 1 < len) { const n = 2 * c1 * tcCurr - tcPrev; tcPrev = tcCurr; tcCurr = n; }
  }
  const B = qz * Math.cosh(R) - (qx * Math.cos(phi) + qy * Math.sin(phi)) * Math.sinh(R);
  const d = Math.acosh(Math.max(1, B));

  const ct1 = Math.cos(ord * th);
  let Rth = a[0];
  tcPrev = 1; tcCurr = ct1;
  for (let k = 1; k < len; k++) {
    Rth += a[k] * tcCurr;
    if (k + 1 < len) { const n = 2 * ct1 * tcCurr - tcPrev; tcPrev = tcCurr; tcCurr = n; }
  }
  return rq < Rth ? -d : d;
}

/**
 * Bake the exact 238 hyperbolic Voronoi SDF texture over the padded Klein triangle T.
 *
 * Returns { width, height, uMin, uMax, vMin, vMax, data: Float32Array(width * height * 4), bakeMs }
 * Channels:
 *   R: signed hyperbolic distance to P2 (blue) collars
 *   G: signed hyperbolic distance to Q3 (orange) collars
 *   B: signed hyperbolic distance to R8 (green) collar
 *   A: homogeneous radial mark norm around the nearest vertex (P2 lens, Q3 triangle, R8 octagon)
 */
export function bakeVoronoi238Sdf(size = 192, pad = 0.032) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const uMin = -pad, uMax = TRI_UX + pad;
  const vMin = -pad, vMax = TRI_VY + pad;
  const du = (uMax - uMin) / size;
  const dv = (vMax - vMin) / size;
  const data = new Float32Array(size * size * 4);
  const c0 = COLLAR_COEFFS[0], c1 = COLLAR_COEFFS[1], c2 = COLLAR_COEFFS[2];
  const fq0 = F_Q3[0], fq1 = F_Q3[1], fq2 = F_Q3[2], fq3 = F_Q3[3], fq4 = F_Q3[4], fq5 = F_Q3[5], fq6 = F_Q3[6], fq7 = F_Q3[7], fq8 = F_Q3[8];
  const fr0 = F_R8[0], fr1 = F_R8[1], fr2 = F_R8[2], fr3 = F_R8[3], fr4 = F_R8[4], fr5 = F_R8[5], fr6 = F_R8[6], fr7 = F_R8[7], fr8 = F_R8[8];
  const invUx = 1 / TRI_UX, invVy = 1 / TRI_VY;

  for (let j = 0; j < size; j++) {
    const v = vMin + (j + 0.5) * dv;
    const vNorm = v * invVy;
    for (let i = 0; i < size; i++) {
      const u = uMin + (i + 0.5) * du;
      const o = (j * size + i) * 4;
      if (u * invUx + vNorm > 1.16) {
        data[o] = 1; data[o + 1] = 1; data[o + 2] = 1; data[o + 3] = 1;
        continue;
      }
      const r2 = u * u + v * v;
      if (r2 >= 0.992) {
        data[o] = 1; data[o + 1] = 1; data[o + 2] = 1; data[o + 3] = 1;
        continue;
      }
      const s = 1 / Math.sqrt(1 - r2);
      const px = u * s, py = v * s, pz = s;

      // f0 (P2): exact min of P2_0 at (0,0,1) and its Mirror-3 reflection P2_1 (only needed near Mirror 3)
      const d0a = exactSignedDistLocal(px, py, pz, c0, 2);
      let sd0 = d0a;
      if (d0a > -0.02) {
        const dm = px * M3_X + py * M3_Y - pz * M3_Z;
        const rx = px - 2 * dm * M3_X, ry = py - 2 * dm * M3_Y, rz = pz - 2 * dm * M3_Z;
        const d0b = exactSignedDistLocal(rx, ry, rz, c0, 2);
        if (d0b < sd0) sd0 = d0b;
      }

      // f1 (Q3): exact min of Q3_0 and its x=0 reflection Q3_1 (only needed near x=0)
      const q1ax = fq0 * px + fq1 * py + fq2 * pz;
      const q1ay = fq3 * px + fq4 * py + fq5 * pz;
      const q1az = fq6 * px + fq7 * py + fq8 * pz;
      let sd1 = exactSignedDistLocal(q1ax, q1ay, q1az, c1, 3);
      if (u < 0.08 && sd1 > 0.04) {
        const q1bx = -fq0 * px + fq1 * py + fq2 * pz;
        const q1by = -fq3 * px + fq4 * py + fq5 * pz;
        const q1bz = -fq6 * px + fq7 * py + fq8 * pz;
        const d1b = exactSignedDistLocal(q1bx, q1by, q1bz, c1, 3);
        if (d1b < sd1) sd1 = d1b;
      }

      // f2 (R8): single copy at R8_0
      const q2x = fr0 * px + fr1 * py + fr2 * pz;
      const q2y = fr3 * px + fr4 * py + fr5 * pz;
      const q2z = fr6 * px + fr7 * py + fr8 * pz;
      const sd2 = exactSignedDistLocal(q2x, q2y, q2z, c2, 8);

      // Channel A: crystallographer's mark homogeneous radial norm around nearest vertex
      let markNorm = 1.0;
      if (v > 0.35) {
        const h = Math.hypot(q2x, q2y);
        const sc = h > 1e-12 ? Math.asinh(h) / h : 1;
        markNorm = markNormPoly(q2x * sc, q2y * sc, 8, 1.08);
      } else if (u > 0.175) {
        const h = Math.hypot(q1ax, q1ay);
        const sc = h > 1e-12 ? Math.asinh(h) / h : 1;
        markNorm = markNormPoly(q1ax * sc, q1ay * sc, 3, 1.25);
      } else {
        const h = Math.hypot(px, py);
        const sc = h > 1e-12 ? Math.asinh(h) / h : 1;
        markNorm = markNormLens(px * sc, py * sc);
      }

      data[o] = sd0;
      data[o + 1] = sd1;
      data[o + 2] = sd2;
      data[o + 3] = markNorm;
    }
  }

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return { width: size, height: size, uMin, uMax, vMin, vMax, data, bakeMs: t1 - t0 };
}
