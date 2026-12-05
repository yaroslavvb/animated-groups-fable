// voronoi-star532.js — Exact icosahedral (*532) spherical triangle group geometry,
// reflection folding into Delta(pi/2, pi/3, pi/5), and fast Chebyshev-Newton exact
// spherical SDF texture baker for the *532 Voronoi chainmail.
//
// Canonical right-angled spherical triangle T = Delta(pi/2, pi/3, pi/5) on S^2:
//   *2 (order 2, right angle):  P2 = (0, 0, 1)
//   *3 (order 3, pi/3):         P3 on +x great circle (y = 0), gnomonic x/z = 1/phi^2
//   *5 (order 5, pi/5):         P5 on +y great circle (x = 0), gnomonic y/z = 1/phi
//   Mirror 1 (*2-*3):           y = 0  (reflect: y -> -y)
//   Mirror 2 (*2-*5):           x = 0  (reflect: x -> -x)
//   Mirror 3 (*3-*5):           m3 = (phi/2, 1/2, -1/(2*phi))  (unit normal on S^2)
//
// Every point on S^2 folds into T in at most 5 reflections (2.70 average).
// All 3 Voronoi collar tiers (*5 blue over *3 orange over *2 green), all 15 mirror great circles,
// and all 62 crystallographer's marks are 100% invariant under the full icosahedral group I_h (*532).

import { worldToLocalFrame } from './sph.js';

export const PHI = (1 + Math.sqrt(5)) / 2;

// Exact unit outward normal m3 of the *3-*5 mirror great circle (m3 . p <= 0 inside T)
export const M3_X = PHI / 2;          // cos(pi/5) = 0.8090169943749475
export const M3_Y = 0.5;              // cos(pi/3) = 0.5
export const M3_Z = -1 / (2 * PHI);   // -0.3090169943749474

// Canonical gnomonic triangle vertices (u, v) = (x/z, y/z): P2=(0,0), P3=(TRI_UX, 0), P5=(0, TRI_VY)
export const TRI_UX = -M3_Z / M3_X;   // 1 / phi^2 = 0.3819660112501051
export const TRI_VY = -M3_Z / M3_Y;   // 1 / phi   = 0.6180339887498948

const Z3 = 1 / Math.sqrt(1 + TRI_UX * TRI_UX);
const Z5 = 1 / Math.sqrt(1 + TRI_VY * TRI_VY);
export const V_P2 = Object.freeze([0, 0, 1]);
export const V_P3 = Object.freeze([TRI_UX * Z3, 0, Z3]);
export const V_P5 = Object.freeze([0, TRI_VY * Z5, Z5]);

// Exact initial SO(3) camera matrix V_INIT (maps screen S^2 -> canonical S^2)
// matching fenchel-nielsen/#k=*532 opening globe orientation.
export const V_INIT = Object.freeze([
  0.61081404, 0.78721850, -0.08481295,
  -0.73735423, 0.60458555, 0.30130559,
  0.28847002, -0.12150449, 0.94974823,
]);

// Exact ribbon half-widths (spherical radians) from fenchel-nielsen collarsSphere('*532')
// Feature order matches fenchel-nielsen: f0 = *5 (blue, top), f1 = *3 (orange, middle), f2 = *2 (green, bottom)
export const RIB = Object.freeze([
  0.02214297435588166,  // f0: *5 blue pentagons (top tier)
  0.01459455312453921,  // f1: *3 orange triangles (middle tier)
  0.014594553124539208, // f2: *2 green ovals (bottom tier)
]);

// Exact Fourier cosine harmonics R_f(theta) = sum_k c_k cos(k * order_f * theta)
// fit to fenchel-nielsen collarsSphere('*532') (< 1.7e-5 rad error = < 0.006 px).
// Measured in local vertex frame with theta=0 along: P5->P2 (f0), P3->P5 (f1), P2->P3 (f2).
export const COLLAR_COEFFS = Object.freeze([
  Object.freeze([0.318848063, -0.017780902, 0.001735457, -0.000136607, 0.000006994, -1.73e-7, -2.9e-8]),
  Object.freeze([0.244764361, 0.056289871, 0.014103392, 0.003757047, 0.00091682, 0.000193665, 0.000034606, 0.00000517, 6.17e-7]),
  Object.freeze([0.259319316, -0.056768495, -0.006996338, 0.004618597, -0.001137077, 0.000890519, -0.000315157, -0.000120078, 0.000099707]),
]);

export const COLLAR_ORDERS = Object.freeze([5, 3, 2]);

// Bright (default — vivid high-contrast to make ghosting & scroll smoothness unmistakable)
// and Classic (exact fenchel-nielsen Okabe-Ito palette for A/B comparison).
export const PALETTES = Object.freeze({
  bright: Object.freeze({
    dark: Object.freeze({
      groundHi: '#111a26',
      groundMid: '#070b11',
      groundLo: '#030508',
      edge: '#020408',
      borderMix: 0.56,
      // [f0 *5 blue, f1 *3 orange, f2 *2 green]
      colors: Object.freeze(['#1cc8ff', '#ff6b14', '#00f596']),
      mirror: [0.84, 0.90, 0.96, 0.78],
      mark: [0.94, 0.97, 1.0, 0.62],
      rimInk: [0.60, 0.72, 0.85, 0.45],
    }),
    light: Object.freeze({
      groundHi: '#ffffff',
      groundMid: '#f6faf9',
      groundLo: '#dceae6',
      edge: '#0c1218',
      borderMix: 0.56,
      colors: Object.freeze(['#008cff', '#ff4b00', '#00cf68']),
      mirror: [0.22, 0.28, 0.36, 0.72],
      mark: [0.10, 0.13, 0.18, 0.55],
      rimInk: [0.35, 0.44, 0.52, 0.55],
    }),
  }),
  classic: Object.freeze({
    dark: Object.freeze({
      groundHi: '#20302d',
      groundMid: '#172220',
      groundLo: '#101817',
      edge: '#0c1211',
      borderMix: 0.62,
      colors: Object.freeze(['#0072B2', '#D55E00', '#009E73']),
      mirror: [0.82, 0.87, 0.91, 0.82],
      mark: [0.91, 0.91, 0.933, 0.50],
      rimInk: [0.365, 0.42, 0.408, 1.0],
    }),
    light: Object.freeze({
      groundHi: '#fbfefd',
      groundMid: '#f3faf8',
      groundLo: '#d8e7e3',
      edge: '#1d1d24',
      borderMix: 0.62,
      colors: Object.freeze(['#0072B2', '#D55E00', '#009E73']),
      mirror: [0.275, 0.329, 0.408, 0.78],
      mark: [0.133, 0.133, 0.165, 0.50],
      rimInk: [0.49, 0.54, 0.53, 1.0],
    }),
  }),
});

/** Fold any unit vector p = [x, y, z] on S^2 into the canonical triangle T in <= 5 steps. */
export function foldToTriangleS2(p) {
  let x = p[0], y = p[1], z = p[2];
  let steps = 0;
  for (; steps < 16; steps++) {
    if (x < 0) x = -x;
    if (y < 0) y = -y;
    const d = x * M3_X + y * M3_Y + z * M3_Z;
    if (d <= 1e-12) break;
    x -= 2 * d * M3_X;
    y -= 2 * d * M3_Y;
    z -= 2 * d * M3_Z;
  }
  return { p: [x, y, z], steps };
}

// Local frames matching COLLAR_COEFFS:
//   f0 (*5): at P5, theta=0 toward P2
//   f1 (*3): at P3, theta=0 toward P5
//   f2 (*2): at P2 = (0,0,1), theta=0 toward P3 = +x (identity!)
const F_P5 = worldToLocalFrame(V_P5, V_P2);
const F_P3 = worldToLocalFrame(V_P3, V_P5);

// Exact homogeneous degree-1 radial norms for crystallographer's marks (matching marks.js + sphere.js)
function markNormLensY(lx, ly) {
  // Lens at *2 has long axis along +y (P2 -> P5, +90 deg from +x): swap x/y!
  const b = Math.abs(lx) / 0.475;
  const y = Math.abs(ly) / 1.25;
  return 0.5 * (b + Math.sqrt(b * b + 4 * y * y));
}

function markNormPoly(lx, ly, n, cornerMul, rotOffset) {
  const r = Math.hypot(lx, ly);
  if (r < 1e-12) return 0;
  const sec = (2 * Math.PI) / n;
  let a = Math.atan2(ly, lx) - rotOffset;
  a = ((a % sec) + sec) % sec;
  if (a > 0.5 * sec) a = sec - a;
  const half = Math.PI / n;
  return (r * Math.cos(a - half)) / (cornerMul * Math.cos(half));
}

// Exact signed spherical geodesic distance from local unit vector q=(qx,qy,qz) to polar curve r = R(phi)
// Minimizing spherical distance <=> maximizing dot product C(phi) = qz*cos(R) + (qx*cos(phi) + qy*sin(phi))*sin(R)
function exactSignedDistSpherical(qx, qy, qz, a, ord) {
  const len = a.length;
  const rq = Math.acos(Math.max(-1, Math.min(1, qz)));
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
    const sr = Math.sin(R), cr = Math.cos(R);
    const cp = Math.cos(phi), sp = Math.sin(phi);
    const u = qx * cp + qy * sp;
    const up = -qx * sp + qy * cp;
    // Minimize D(phi) = -C(phi) = -qz*cos(R) - u*sin(R):
    //   D'(phi)  = (qz*sin(R) - u*cos(R))*dR - up*sin(R)
    //   D''(phi) = (qz*cos(R) + u*sin(R))*dR^2 + (qz*sin(R) - u*cos(R))*ddR - 2*up*cos(R)*dR + u*sin(R)
    const g1 = (qz * sr - u * cr) * dR - up * sr;
    const g2 = (qz * cr + u * sr) * (dR * dR) + (qz * sr - u * cr) * ddR - 2 * up * cr * dR + u * sr;
    if (g2 > 1e-9) {
      const step = Math.max(-0.25, Math.min(0.25, g1 / g2));
      phi -= step;
      if (Math.abs(step) < 1e-7) break;
    } else break;
  }

  const c1 = Math.cos(ord * phi);
  let R = a[0], tcPrev = 1, tcCurr = c1;
  for (let k = 1; k < len; k++) {
    R += a[k] * tcCurr;
    if (k + 1 < len) { const n = 2 * c1 * tcCurr - tcPrev; tcPrev = tcCurr; tcCurr = n; }
  }
  const cosD = qz * Math.cos(R) + (qx * Math.cos(phi) + qy * Math.sin(phi)) * Math.sin(R);
  const d = Math.acos(Math.max(-1, Math.min(1, cosD)));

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
 * Bake the exact *532 spherical Voronoi SDF texture over the padded gnomonic triangle T.
 *
 * Returns { width, height, uMin, uMax, vMin, vMax, data: Float32Array(size * size * 4), bakeMs }
 * Channels:
 *   R: signed spherical distance (rad) to *5 (blue) collar
 *   G: signed spherical distance (rad) to *3 (orange) collars
 *   B: signed spherical distance (rad) to *2 (green) collars
 *   A: homogeneous radial mark norm (rad) around nearest vertex (*5 pentagon, *3 triangle, *2 lens)
 */
export function bakeVoronoiStar532Sdf(size = 192, pad = 0.036) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const uMin = -pad, uMax = TRI_UX + pad;
  const vMin = -pad, vMax = TRI_VY + pad;
  const du = (uMax - uMin) / size;
  const dv = (vMax - vMin) / size;
  const data = new Float32Array(size * size * 4);
  const c0 = COLLAR_COEFFS[0], c1 = COLLAR_COEFFS[1], c2 = COLLAR_COEFFS[2];
  const f5 = F_P5, f3 = F_P3;
  const invUx = 1 / TRI_UX, invVy = 1 / TRI_VY;

  for (let j = 0; j < size; j++) {
    const v = vMin + (j + 0.5) * dv;
    const vNorm = v * invVy;
    for (let i = 0; i < size; i++) {
      const u = uMin + (i + 0.5) * du;
      const o = (j * size + i) * 4;
      if (u * invUx + vNorm > 1.22) {
        data[o] = 1; data[o + 1] = 1; data[o + 2] = 1; data[o + 3] = 1;
        continue;
      }
      const invLen = 1 / Math.sqrt(1 + u * u + v * v);
      const px = u * invLen, py = v * invLen, pz = invLen;

      // f0 (*5 blue): single copy at P5
      const q5x = f5[0] * px + f5[1] * py + f5[2] * pz;
      const q5y = f5[3] * px + f5[4] * py + f5[5] * pz;
      const q5z = f5[6] * px + f5[7] * py + f5[8] * pz;
      const sd0 = exactSignedDistSpherical(q5x, q5y, q5z, c0, 5);

      // f1 (*3 orange): P3 and its x=0 mirror reflection P3'
      const q3ax = f3[0] * px + f3[1] * py + f3[2] * pz;
      const q3ay = f3[3] * px + f3[4] * py + f3[5] * pz;
      const q3az = f3[6] * px + f3[7] * py + f3[8] * pz;
      let sd1 = exactSignedDistSpherical(q3ax, q3ay, q3az, c1, 3);
      if (u < 0.09 && sd1 > 0.04) {
        const q3bx = -f3[0] * px + f3[1] * py + f3[2] * pz;
        const q3by = -f3[3] * px + f3[4] * py + f3[5] * pz;
        const q3bz = -f3[6] * px + f3[7] * py + f3[8] * pz;
        const d1b = exactSignedDistSpherical(q3bx, q3by, q3bz, c1, 3);
        if (d1b < sd1) sd1 = d1b;
      }

      // f2 (*2 green): P2 and its Mirror-3 reflection P2'
      const d2a = exactSignedDistSpherical(px, py, pz, c2, 2);
      let sd2 = d2a;
      if (d2a > -0.02) {
        const dm = px * M3_X + py * M3_Y + pz * M3_Z;
        const rx = px - 2 * dm * M3_X, ry = py - 2 * dm * M3_Y, rz = pz - 2 * dm * M3_Z;
        const d2b = exactSignedDistSpherical(rx, ry, rz, c2, 2);
        if (d2b < sd2) sd2 = d2b;
      }

      // Channel A: crystallographer's mark radial norm around nearest vertex
      let markNorm = 1.0;
      if (v > 0.30) {
        // Near *5 (pentagon, cornerRadius = 1.08, rotated -pi/5 relative to P5->P2)
        const h = Math.hypot(q5x, q5y);
        const r = Math.acos(Math.max(-1, Math.min(1, q5z)));
        const sc = h > 1e-12 ? r / h : 1;
        markNorm = markNormPoly(q5x * sc, q5y * sc, 5, 1.08, -Math.PI / 5);
      } else if (u > 0.19) {
        // Near *3 (triangle, cornerRadius = 1.25, rotated +pi/3 relative to P3->P5)
        const h = Math.hypot(q3ax, q3ay);
        const r = Math.acos(Math.max(-1, Math.min(1, q3az)));
        const sc = h > 1e-12 ? r / h : 1;
        markNorm = markNormPoly(q3ax * sc, q3ay * sc, 3, 1.25, Math.PI / 3);
      } else {
        // Near *2 (lens along +y axis P2->P5)
        const h = Math.hypot(px, py);
        const r = Math.acos(Math.max(-1, Math.min(1, pz)));
        const sc = h > 1e-12 ? r / h : 1;
        markNorm = markNormLensY(px * sc, py * sc);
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
