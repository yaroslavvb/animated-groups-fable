// hyp.js — Exact hyperbolic geometry on the hyperboloid H^2 (SO+(2,1)) and PSU(1,1) Lie algebra.
//
// Points on H^2: p = [x, y, z] with z^2 - x^2 - y^2 = 1, z > 0.
// Matrices in SO+(2,1): flat 9-element row-major arrays preserving the Minkowski form x^2 + y^2 - z^2.

export const ORIGIN = Object.freeze([0, 0, 1]);
export const I3 = Object.freeze([1, 0, 0, 0, 1, 0, 0, 0, 1]);

export const mdot = (a, b) => a[0] * b[0] + a[1] * b[1] - a[2] * b[2];
export const dist = (a, b) => Math.acosh(Math.max(1, -mdot(a, b)));

export function unitPt(v) {
  const s = 1 / Math.sqrt(Math.max(1e-300, v[2] * v[2] - v[0] * v[0] - v[1] * v[1]));
  const sg = v[2] < 0 ? -s : s;
  return [v[0] * sg, v[1] * sg, v[2] * sg];
}

export function unitVec(v) {
  const s = 1 / Math.sqrt(Math.max(1e-300, v[0] * v[0] + v[1] * v[1] - v[2] * v[2]));
  return [v[0] * s, v[1] * s, v[2] * s];
}

export const apply = (M, v) => [
  M[0] * v[0] + M[1] * v[1] + M[2] * v[2],
  M[3] * v[0] + M[4] * v[1] + M[5] * v[2],
  M[6] * v[0] + M[7] * v[1] + M[8] * v[2],
];

export const mul = (A, B) => [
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

export const inv = (M) => [
  M[0], M[3], -M[6],
  M[1], M[4], -M[7],
  -M[2], -M[5], M[8],
];

export const det = (M) =>
  M[0] * (M[4] * M[8] - M[5] * M[7]) -
  M[1] * (M[3] * M[8] - M[5] * M[6]) +
  M[2] * (M[3] * M[7] - M[4] * M[6]);

export function rot(a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [c, -s, 0, s, c, 0, 0, 0, 1];
}

export function tx(d) {
  const c = Math.cosh(d), s = Math.sinh(d);
  return [c, 0, s, 0, 1, 0, s, 0, c];
}

export function ty(d) {
  const c = Math.cosh(d), s = Math.sinh(d);
  return [1, 0, 0, 0, c, s, 0, s, c];
}

/** Boost carrying origin along unit direction (ux, uy) by hyperbolic distance d. */
export function boostVec(vx, vy) {
  const d = Math.hypot(vx, vy);
  if (d < 1e-12) return I3.slice();
  const ux = vx / d, uy = vy / d;
  const c = Math.cosh(d), s = Math.sinh(d), cm = c - 1;
  return [
    1 + cm * ux * ux, cm * ux * uy, s * ux,
    cm * ux * uy, 1 + cm * uy * uy, s * uy,
    s * ux, s * uy, c,
  ];
}

export function fromDisc(u, v) {
  const r2 = u * u + v * v;
  const s = 1 / Math.max(1e-12, 1 - r2);
  return [2 * u * s, 2 * v * s, (1 + r2) * s];
}

export const toDisc = (p) => [p[0] / (1 + p[2]), p[1] / (1 + p[2])];

export function fromUhp(u, v) {
  const iv = 1 / Math.max(1e-12, v);
  const s = u * u + v * v;
  return [u * iv, 0.5 * (s - 1) * iv, 0.5 * (s + 1) * iv];
}

export function fromKlein(u, v) {
  const r2 = u * u + v * v;
  const z = 1 / Math.sqrt(Math.max(1e-12, 1 - r2));
  return [u * z, v * z, z];
}

/** Re-orthonormalize an SO+(2,1) matrix in Lorentzian Gram-Schmidt to eliminate drift. */
export function tidy(M) {
  const p = unitPt([M[2], M[5], M[8]]);
  let e0 = [M[0], M[3], M[6]];
  const a0 = mdot(e0, p);
  e0 = unitVec([e0[0] + a0 * p[0], e0[1] + a0 * p[1], e0[2] + a0 * p[2]]);
  let e1 = [
    p[1] * e0[2] - p[2] * e0[1],
    p[2] * e0[0] - p[0] * e0[2],
    -(p[0] * e0[1] - p[1] * e0[0]),
  ];
  if (det(M) < 0) e1 = [-e1[0], -e1[1], -e1[2]];
  e1 = unitVec(e1);
  return [e0[0], e1[0], p[0], e0[1], e1[1], p[1], e0[2], e1[2], p[2]];
}

/** Frame at p with +x axis pointing toward q along the geodesic from p to q. */
export function frameToward(p, q) {
  const B = -mdot(p, q);
  let e0 = [q[0] - B * p[0], q[1] - B * p[1], q[2] - B * p[2]];
  const n2 = e0[0] * e0[0] + e0[1] * e0[1] - e0[2] * e0[2];
  if (n2 < 1e-24) return I3.slice();
  e0 = unitVec(e0);
  const e1 = unitVec([
    p[1] * e0[2] - p[2] * e0[1],
    p[2] * e0[0] - p[0] * e0[2],
    -(p[0] * e0[1] - p[1] * e0[0]),
  ]);
  return [e0[0], e1[0], p[0], e0[1], e1[1], p[1], e0[2], e1[2], p[2]];
}

/** Pure boost sending p to ORIGIN. */
export function toOrigin(p) {
  const r = Math.hypot(p[0], p[1]);
  if (r < 1e-13) return I3.slice();
  const ux = p[0] / r, uy = p[1] / r, cm = p[2] - 1;
  return [
    1 + cm * ux * ux, cm * ux * uy, -p[0],
    cm * ux * uy, 1 + cm * uy * uy, -p[1],
    -p[0], -p[1], p[2],
  ];
}

/** Pure boost sending ORIGIN to p (inverse of toOrigin). */
export function fromOrigin(p) {
  const r = Math.hypot(p[0], p[1]);
  if (r < 1e-13) return I3.slice();
  const ux = p[0] / r, uy = p[1] / r, cm = p[2] - 1;
  return [
    1 + cm * ux * ux, cm * ux * uy, p[0],
    cm * ux * uy, 1 + cm * uy * uy, p[1],
    p[0], p[1], p[2],
  ];
}

/**
 * Rotation about hyperbolic point `p` by angle `a` (counter-clockwise).
 */
export function rotateAbout(p, a) {
  if (Math.abs(a) < 1e-12) return I3.slice();
  return mul(fromOrigin(p), mul(rot(a), toOrigin(p)));
}

/**
 * Holonomy-free hyperbolic drag step (matching fenchel-nielsen's straightStep):
 * Given a screen-space reference point `ref` (where the picture's origin stood when bearings were taken),
 * finds the unique SO+(2,1) isometry S mapping `from` -> `to` while keeping the picture's orientation
 * purely a function of its position relative to `ref` (zero Thomas-precession drift on closed loops!).
 */
export function straightStep(from, to, ref) {
  // Pure boost carrying `from` to `to` if we're starting fresh at origin:
  // General holonomy-free rule: S = fromOrigin(refNew) * toOrigin(ref)
  // where refNew is chosen so S * from = to!
  // Let q = toOrigin(ref) * from. We want a pure boost B = fromOrigin(r) such that B * q = to.
  // Equivalently, in Poincaré disc, let w0 = toDisc(q), w1 = toDisc(to).
  // A pure boost in the disc has the form z -> (z + b) / (1 + conj(b)*z), with b = (w1 - w0) / (1 - conj(w0)*w1)?
  //Wait: check exact pure-boost solve for B * q = to!
  // Let's solve directly in PSU(1,1) / Poincaré disc:
  // A pure boost has real a = cosh(d/2), b = sinh(d/2) e^{i phi}:
  //   (a w0 + b) / (conj(b) w0 + a) = w1   (dividing by a, let c = b/a, |c| < 1):
  //   w0 + c = w1 + conj(c) w0 w1
  //   c - conj(c) (w0 w1) = w1 - w0.
  // Solve linear 2x2 real system for c = (cx, cy)!
  const q = ref ? apply(toOrigin(ref), from) : from;
  const w0x = q[0] / (1 + q[2]), w0y = q[1] / (1 + q[2]);
  const w1x = to[0] / (1 + to[2]), w1y = to[1] / (1 + to[2]);
  const px = w0x * w1x - w0y * w1y;
  const py = w0x * w1y + w0y * w1x;
  const rx = w1x - w0x, ry = w1y - w0y;
  // c - conj(c) * p = r:
  //   (1 - px) cx - py cy = rx
  //   -py cx + (1 + px) cy = ry
  const D = (1 - px) * (1 + px) - py * py;
  if (D < 1e-12) return mul(fromOrigin(to), toOrigin(from));
  const cx = ((1 + px) * rx + py * ry) / D;
  const cy = (py * rx + (1 - px) * ry) / D;
  const c2 = cx * cx + cy * cy;
  if (c2 >= 0.999999) return mul(fromOrigin(to), toOrigin(from));
  const rNew = fromDisc(cx, cy);
  const S = ref ? mul(fromOrigin(rNew), toOrigin(ref)) : fromOrigin(rNew);
  return { S, ref: rNew };
}

/** UHP pan step taking UHP point (u0, v0) -> (u1, v1) purely by x-translation and y-scaling (no rotation). */
export function uhpStep(u0, v0, u1, v1) {
  const lam = Math.max(1e-4, Math.min(1e4, v1 / Math.max(1e-9, v0)));
  const dx = u1 - lam * u0;
  // In UHP z -> lam * z + dx:
  // Matrix in PSL(2,R): [[sqrt(lam), dx/sqrt(lam)], [0, 1/sqrt(lam)]]
  // Convert to SO+(2,1) via action on (u, v) -> (lam*u + dx, lam*v):
  const s = Math.sqrt(lam), invS = 1 / s;
  const a = s, b = dx * invS, c = 0, d = invS;
  // Conjugation from UHP (x=u/v, y=(u^2+v^2-1)/(2v), z=(u^2+v^2+1)/(2v)) to SO+(2,1):
  // Let's compute directly by transforming 3 basis vectors (i, 2i, 1+i) or closed form:
  const a2 = a * a, b2 = b * b, c2 = c * c, d2 = d * d;
  return [
    a * d + b * c, a * c - b * d, a * c + b * d,
    a * b - c * d, 0.5 * (a2 - b2 - c2 + d2), 0.5 * (a2 + b2 - c2 - d2),
    a * b + c * d, 0.5 * (a2 - b2 + c2 - d2), 0.5 * (a2 + b2 + c2 + d2),
  ];
}

// ============================================================================
// PSU(1,1) spinors & su(1,1) Lie algebra for exact hyperbolic flow blur
// ============================================================================

export const psuI = () => [1, 0, 0, 0];

/** Proper PSU(1,1) spinor [Re a, Im a, Re b, Im b] for SO+(2,1) matrix M. */
export function so21ToPSU(M) {
  const m00 = M[0], m01 = M[1], m02 = M[2];
  const m10 = M[3], m11 = M[4], m12 = M[5];
  const m20 = M[6], m21 = M[7], m22 = M[8];
  const absA2 = 0.25 * (m00 + m11 + m22 + 1);
  const absB2 = 0.25 * (m22 + 1 - m00 - m11);
  if (absA2 >= absB2) {
    const absA = Math.sqrt(Math.max(1e-18, absA2));
    // a^2 = 0.25 * ((m00 + m11 + m22 + 1) ? no: Re(a^2) = 0.5*(m00 + m11), Im(a^2) = 0.5*(m10 - m01)
    // Wait: exact formula from SO+(2,1) <-> PSU(1,1):
    //   m00 + m11 = 2 Re(a^2), m10 - m01 = 2 Im(a^2)
    //   m22 = |a|^2 + |b|^2, |a|^2 - |b|^2 = 1 => |a|^2 = (m22 + 1)/2, |b|^2 = (m22 - 1)/2!
    const A2 = Math.max(1, 0.5 * (m22 + 1));
    const reA2 = 0.5 * (m00 + m11);
    const imA2 = 0.5 * (m10 - m01);
    let ar, ai;
    if (reA2 >= 0) {
      ar = Math.sqrt(Math.max(0, 0.5 * (A2 + reA2)));
      ai = ar > 1e-12 ? imA2 / (2 * ar) : Math.sqrt(Math.max(0, A2));
    } else {
      ai = Math.sqrt(Math.max(0, 0.5 * (A2 - reA2)));
      if (imA2 < 0) ai = -ai;
      ar = Math.abs(ai) > 1e-12 ? imA2 / (2 * ai) : Math.sqrt(Math.max(0, A2));
    }
    // 2 a conj(b) = (m02 + m20) + i (m12 - m21)? Check:
    // For PSU(1,1) w -> (a w + b)/(conj(b) w + conj(a)):
    //   m02 = 2 Re(a conj(b)), m12 = 2 Im(a conj(b))
    //   Wait: check on tx(d): a = cosh(d/2), b = sinh(d/2) => m02 = 2 a b = sinh(d), m12 = 0.
    //   Check on ty(d): a = cosh(d/2), b = i sinh(d/2) => a conj(b) = -i a b, wait!
    //   Let's check w = 0 -> b / conj(a) = (b * a) / |a|^2!
    //   So 2 (a * b) = m02 + i m12 !!
    //   Verify: b = i sinh(d/2), a = cosh(d/2) => 2 a b = i sinh(d) => m02 = 0, m12 = sinh(d)!
    //   And for rot(th): a = e^{i th/2}, b = 0 => Re(a^2) = cos(th), Im(a^2) = sin(th), m00=cos, m10=sin => 2 Im(a^2) = m10 - m01!
    //   Therefore: b = (m02 + i m12) / (2 a) = (m02 + i m12) * conj(a) / (2 |a|^2)!!
    const inv2A2 = 0.5 / A2;
    const br = (m02 * ar + m12 * ai) * inv2A2;
    const bi = (m12 * ar - m02 * ai) * inv2A2;
    const n = Math.sqrt(Math.max(1e-30, ar * ar + ai * ai - br * br - bi * bi));
    return [ar / n, ai / n, br / n, bi / n];
  }
  const A2 = Math.max(1, 0.5 * (m22 + 1));
  const reA2 = 0.5 * (m00 + m11);
  const imA2 = 0.5 * (m10 - m01);
  const ar = Math.sqrt(Math.max(0, 0.5 * (A2 + reA2)));
  const ai = ar > 1e-12 ? imA2 / (2 * ar) : (imA2 < 0 ? -Math.sqrt(A2) : Math.sqrt(A2));
  const inv2A2 = 0.5 / A2;
  const br = (m02 * ar + m12 * ai) * inv2A2;
  const bi = (m12 * ar - m02 * ai) * inv2A2;
  const n = Math.sqrt(Math.max(1e-30, ar * ar + ai * ai - br * br - bi * bi));
  return [ar / n, ai / n, br / n, bi / n];
}

export function psuMul(g, h) {
  // (a1, b1) * (a2, b2) = (a1 a2 + b1 conj(b2), a1 b2 + b1 conj(a2))
  const a1r = g[0], a1i = g[1], b1r = g[2], b1i = g[3];
  const a2r = h[0], a2i = h[1], b2r = h[2], b2i = h[3];
  return [
    a1r * a2r - a1i * a2i + b1r * b2r + b1i * b2i,
    a1r * a2i + a1i * a2r + b1i * b2r - b1r * b2i,
    a1r * b2r - a1i * b2i + b1r * a2r + b1i * a2i,
    a1r * b2i + a1i * b2r + b1i * a2r - b1r * a2i,
  ];
}

export const psuInv = (g) => [g[0], -g[1], -g[2], -g[3]];

export function psuToSO21(g) {
  const ar = g[0], ai = g[1], br = g[2], bi = g[3];
  const ar2 = ar * ar, ai2 = ai * ai, br2 = br * br, bi2 = bi * bi;
  return [
    ar2 - ai2 + br2 - bi2, 2 * (br * bi - ar * ai), 2 * (ar * br - ai * bi),
    2 * (ar * ai + br * bi), ar2 - ai2 - br2 + bi2, 2 * (ar * bi + ai * br),
    2 * (ar * br + ai * bi), 2 * (ar * bi - ai * br), ar2 + ai2 + br2 + bi2,
  ];
}

export const genZero = () => ({ k: 0, br: 0, bi: 0 });
export const genDelta = (X) => X.br * X.br + X.bi * X.bi - X.k * X.k;
export const genIsZero = (X) => !X || (Math.abs(X.k) + Math.abs(X.br) + Math.abs(X.bi) < 1e-12);

/** exp(tau X) in PSU(1,1) as [Re a, Im a, Re b, Im b]. */
export function genExp(X, tau) {
  const d = genDelta(X) * tau * tau;
  let c, s;
  if (d > 1e-10) { const th = Math.sqrt(d); c = Math.cosh(th); s = Math.sinh(th) / th; }
  else if (d < -1e-10) { const th = Math.sqrt(-d); c = Math.cos(th); s = Math.sin(th) / th; }
  else { c = 1 + d / 2; s = 1 + d / 6; }
  s *= tau;
  return [c, s * X.k, s * X.br, s * X.bi];
}

/** Steady su(1,1) generator X with exp(T X) = g over duration T > 0. */
export function genLog(g, T) {
  if (!g || !(T > 1e-9)) return genZero();
  const sign = g[0] < 0 ? -1 : 1;
  const n = Math.sqrt(Math.max(1e-30, g[0] * g[0] + g[1] * g[1] - g[2] * g[2] - g[3] * g[3]));
  const c = (sign * g[0]) / n;
  const ai = (sign * g[1]) / n;
  const br = (sign * g[2]) / n;
  const bi = (sign * g[3]) / n;
  let f;
  if (c > 1 + 1e-12) { const th = Math.acosh(c); f = th / Math.sinh(th); }
  else if (c < 1 - 1e-12) { const th = Math.acos(Math.max(-1, c)); f = th / Math.sin(th); }
  else f = 1;
  return { k: (ai * f) / T, br: (br * f) / T, bi: (bi * f) / T };
}

export function psuTravel(X, tau, w) {
  const g = genExp(X, tau);
  const u = w[0], v = w[1];
  const nr = g[0] * u - g[1] * v + g[2], ni = g[0] * v + g[1] * u + g[3];
  const dr = g[2] * u + g[3] * v + g[0], di = g[2] * v - g[3] * u - g[1];
  const d2 = dr * dr + di * di;
  return Math.hypot((nr * dr + ni * di) / d2 - u, (ni * dr - nr * di) / d2 - v);
}

const PROBE_DISC_PTS = [[0, 0], [0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9], [0.5, 0.5]];

export function psuMaxTravel(X, tau) {
  if (genIsZero(X) || !(tau > 0)) return 0;
  let far = 0;
  for (let i = 0; i < PROBE_DISC_PTS.length; i++) {
    const d = psuTravel(X, tau, PROBE_DISC_PTS[i]);
    if (d > far) far = d;
  }
  return far;
}
