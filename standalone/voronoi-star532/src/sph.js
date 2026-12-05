// sph.js — Exact spherical SO(3) / O(3) geometry and Rodrigues Lie algebra for S^2.
//
// Points on S^2: unit 3-vectors [x, y, z] with x^2 + y^2 + z^2 = 1.
// Matrices in SO(3): flat 9-element row-major orthonormal matrices with det = +1.

export const I3 = Object.freeze([1, 0, 0, 0, 1, 0, 0, 0, 1]);

export const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export const cross3 = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

export function norm3(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

export const sdist = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot3(a, b))));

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

export const transp = (M) => [
  M[0], M[3], M[6],
  M[1], M[4], M[7],
  M[2], M[5], M[8],
];

export const det = (M) =>
  M[0] * (M[4] * M[8] - M[5] * M[7]) -
  M[1] * (M[3] * M[8] - M[5] * M[6]) +
  M[2] * (M[3] * M[7] - M[4] * M[6]);

/** Re-orthonormalize an SO(3) matrix via Gram-Schmidt (zero drift across infinite spins). */
export function fixSO3(M) {
  const c2 = norm3([M[2], M[5], M[8]]);
  let c0 = [M[0], M[3], M[6]];
  const d02 = dot3(c0, c2);
  c0 = norm3([c0[0] - d02 * c2[0], c0[1] - d02 * c2[1], c0[2] - d02 * c2[2]]);
  const c1 = cross3(c2, c0);
  return [c0[0], c1[0], c2[0], c0[1], c1[1], c2[1], c0[2], c1[2], c2[2]];
}

/** Rodrigues SO(3) rotation matrix exp([w]_x) for angular vector (wx, wy, wz) in radians. */
export function rodrigues(wx, wy, wz) {
  const th = Math.hypot(wx, wy, wz);
  if (!(th > 1e-12)) return I3.slice();
  const kx = wx / th, ky = wy / th, kz = wz / th;
  const c = Math.cos(th), s = Math.sin(th), t = 1 - c;
  return [
    c + kx * kx * t, kx * ky * t - kz * s, kx * kz * t + ky * s,
    ky * kx * t + kz * s, c + ky * ky * t, ky * kz * t - kx * s,
    kz * kx * t - ky * s, kz * ky * t + kx * s, c + kz * kz * t,
  ];
}

/** Extract angular velocity vector { wx, wy, wz } (rad/s) from proper SO(3) step matrix R over duration T > 0. */
export function rot3Log(R, T) {
  if (!R || !(T > 1e-9)) return { wx: 0, wy: 0, wz: 0 };
  const tr = R[0] + R[4] + R[8];
  const cosTh = Math.max(-1, Math.min(1, 0.5 * (tr - 1)));
  const th = Math.acos(cosTh);
  const rx = R[7] - R[5], ry = R[2] - R[6], rz = R[3] - R[1];
  const rLen = Math.hypot(rx, ry, rz);
  if (th < 1e-7 || rLen < 1e-10) {
    return { wx: (0.5 * rx) / T, wy: (0.5 * ry) / T, wz: (0.5 * rz) / T };
  }
  const f = th / (rLen * T);
  return { wx: rx * f, wy: ry * f, wz: rz * f };
}

export const rot3IsZero = (w) => !w || (Math.abs(w.wx) + Math.abs(w.wy) + Math.abs(w.wz) < 1e-9);

/** Exact shortest SO(3) rotation carrying unit S^2 point `a` to unit S^2 point `b`. */
export function panRotation(a, b) {
  const k = cross3(a, b);
  const kl = Math.hypot(k[0], k[1], k[2]);
  const ang = Math.atan2(kl, Math.max(-1, Math.min(1, dot3(a, b))));
  if (!(ang > 1e-12) || !(kl > 1e-12)) return I3.slice();
  return rodrigues((k[0] / kl) * ang, (k[1] / kl) * ang, (k[2] / kl) * ang);
}

/** Build O(3) matrix transforming canonical world S^2 -> local frame at `v` with +x pointing toward `toward`. */
export function worldToLocalFrame(v, toward) {
  const z = norm3(v);
  const d = dot3(toward, z);
  const x = norm3([toward[0] - d * z[0], toward[1] - d * z[1], toward[2] - d * z[2]]);
  const y = norm3(cross3(z, x));
  return [x[0], x[1], x[2], y[0], y[1], y[2], z[0], z[1], z[2]];
}

/** Unproject CSS pixel (x, y) onto S^2 for chart 'globe' (orthographic) or 'stereo' (stereographic). */
export function unprojectS2(chart, W, H, x, y) {
  const cx = W / 2, cy = H / 2;
  const Rpx = Math.max(10, (0.94 * Math.min(W, H)) / 2);
  if (chart === 'stereo') {
    const scale = 0.52 * Rpx;
    const u = (x - cx) / scale;
    const v = -(y - cy) / scale;
    const r2 = u * u + v * v;
    const inv = 1 / (1 + r2);
    return { p: [2 * u * inv, 2 * v * inv, (1 - r2) * inv], cx, cy, Rpx, scale };
  }
  const u = (x - cx) / Rpx;
  const v = -(y - cy) / Rpx;
  const r2 = u * u + v * v;
  if (r2 >= 1) return null;
  return { p: [u, v, Math.sqrt(Math.max(0, 1 - r2))], cx, cy, Rpx, scale: Rpx };
}
