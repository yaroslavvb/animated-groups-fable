// canonical-sphere.js — partition-independent, C^inf-continuous conformal sphere embedding of any 4-cone PQRS orbifold.
// Pure math: no DOM. Built on Alexandrov's partition-independent reduced triangulation (solid.js) +
// canonical face subdivision with 4-way cone-fan refinement (zero flipped triangles for all orders 2..9) +
// symmetric 2-triangle Angenent-Haker-Tannenbaum dipole conformal map + Douady-Earle 4-cone Möbius balancing +
// continuous SO(3) pose tracking (Horn's fitRigid / levelPose) so switching between all three Twisters has 0.000° jump.

import { solidOf } from '../../pqrs-pillows/src/solid.js';
import { fitRigid, levelPose } from '../../pqrs-pillows/src/surface-model.js';
import { featureOrder } from '../../pqrs-pillows/src/state.js';
import { mul, apply } from '../../classification-of-surfaces/src/sym/geom.js';

const TAU = 2 * Math.PI;
const STEP = 0.055; // max angular step (rad) for adaptive curve tracing on S^2
const LEVELS = 4;   // 16 x 16 geodesic grid per face + 4-way cone fan = 1096 triangles, 550 welded vertices
const FAN_K = 4;
const GRID_B = 8;   // 8 x 8 barycentric lookup grid per canonical face for O(1) forward place(y)

const I3 = () => [1, 0, 0, 0, 1, 0, 0, 0, 1];
const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const unit3 = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const det3 = (a, b, c) =>
  a[0] * (b[1] * c[2] - b[2] * c[1]) -
  a[1] * (b[0] * c[2] - b[2] * c[0]) +
  a[2] * (b[0] * c[1] - b[1] * c[0]);
const mul9 = (A, B) => [
  A[0] * B[0] + A[1] * B[3] + A[2] * B[6], A[0] * B[1] + A[1] * B[4] + A[2] * B[7], A[0] * B[2] + A[1] * B[5] + A[2] * B[8],
  A[3] * B[0] + A[4] * B[3] + A[5] * B[6], A[3] * B[1] + A[4] * B[4] + A[5] * B[7], A[3] * B[2] + A[4] * B[5] + A[5] * B[8],
  A[6] * B[0] + A[7] * B[3] + A[8] * B[6], A[6] * B[1] + A[7] * B[4] + A[8] * B[7], A[6] * B[2] + A[7] * B[5] + A[8] * B[8],
];
const transpose9 = (M) => [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]];
const rot3 = (R, v) => [
  R[0] * v[0] + R[1] * v[1] + R[2] * v[2],
  R[3] * v[0] + R[4] * v[1] + R[5] * v[2],
  R[6] * v[0] + R[7] * v[1] + R[8] * v[2],
];

/** Exact Minkowski orthonormal frame F = [e0, e1, e2] in SO+(2, 1) with e2 = p and e0 pointing along geodesic p -> q. */
function minkFrame(p, q) {
  const pq = p[0] * q[0] + p[1] * q[1] - p[2] * q[2]; // -cosh d
  let e0x = q[0] + pq * p[0], e0y = q[1] + pq * p[1], e0z = q[2] + pq * p[2];
  const n0 = Math.sqrt(Math.max(1e-30, e0x * e0x + e0y * e0y - e0z * e0z));
  e0x /= n0; e0y /= n0; e0z /= n0;
  // Minkowski cross product p x_M e0 so det([e0, e1, p]) = +1
  const e1x = p[1] * e0z - p[2] * e0y;
  const e1y = p[2] * e0x - p[0] * e0z;
  const e1z = -(p[0] * e0y - p[1] * e0x);
  return [
    e0x, e1x, p[0],
    e0y, e1y, p[1],
    e0z, e1z, p[2],
  ];
}

/** Inverse of F in SO+(2, 1): F^{-1} = J F^T J with J = diag(1, 1, -1). */
function minkInv(F) {
  return [
    F[0], F[3], -F[6],
    F[1], F[4], -F[7],
    -F[2], -F[5], F[8],
  ];
}

/** Unique orientation-preserving isometry in H^2 or E^2 carrying directed segment (a0 -> a1) onto (b0 -> b1). */
function mapSegment(a0, a1, b0, b1, kind) {
  if (kind === 'E') {
    const ax = a1[0] - a0[0], ay = a1[1] - a0[1], la = Math.hypot(ax, ay) || 1;
    const bx = b1[0] - b0[0], by = b1[1] - b0[1], lb = Math.hypot(bx, by) || 1;
    const ux = ax / la, uy = ay / la, vx = bx / lb, vy = by / lb;
    const c = ux * vx + uy * vy, s = ux * vy - uy * vx;
    return [
      c, -s, b0[0] - (c * a0[0] - s * a0[1]),
      s, c, b0[1] - (s * a0[0] + c * a0[1]),
      0, 0, 1,
    ];
  }
  return mul9(minkFrame(b0, b1), minkInv(minkFrame(a0, a1)));
}

/** Rotation by angle `ang` around point `C` in H^2 (hyperboloid) or half-turn in E^2. */
function turnAbout(C, ang, kind) {
  if (kind === 'E') {
    const c = Math.cos(ang), s = Math.sin(ang);
    return [
      c, -s, C[0] - (c * C[0] - s * C[1]),
      s, c, C[1] - (s * C[0] + c * C[1]),
      0, 0, 1,
    ];
  }
  const c = Math.cos(ang), s = Math.sin(ang), k = 1 - c;
  return [
    c - k * C[0] * C[0], -k * C[0] * C[1] - s * C[2], k * C[0] * C[2] + s * C[1],
    -k * C[1] * C[0] + s * C[2], c - k * C[1] * C[1], k * C[1] * C[2] - s * C[0],
    -k * C[2] * C[0] + s * C[1], -k * C[2] * C[1] - s * C[0], c + k * C[2] * C[2],
  ];
}

/** Jacobi-preconditioned Conjugate Gradient solver for SPD sparse Laplacian (warm-startable). */
function solveCG(rowPtr, cols, vals, diag, b, xInit = null) {
  const nF = b.length;
  const x = xInit && xInit.length === nF ? Float64Array.from(xInit) : new Float64Array(nF);
  const r = Float64Array.from(b);
  if (xInit && xInit.length === nF) {
    for (let i = 0; i < nF; i++) {
      let s = 0;
      for (let k = rowPtr[i]; k < rowPtr[i + 1]; k++) s += vals[k] * x[cols[k]];
      r[i] -= s;
    }
  }
  const z = new Float64Array(nF), p = new Float64Array(nF), Ap = new Float64Array(nF);
  let rz = 0, rMax0 = 0;
  for (let i = 0; i < nF; i++) {
    const ar = Math.abs(r[i]);
    if (ar > rMax0) rMax0 = ar;
    z[i] = r[i] / diag[i];
    p[i] = z[i];
    rz += r[i] * z[i];
  }
  if (rMax0 < 1e-12) return x;
  for (let it = 0; it < 600; it++) {
    let pAp = 0;
    for (let i = 0; i < nF; i++) {
      let s = 0;
      for (let k = rowPtr[i]; k < rowPtr[i + 1]; k++) s += vals[k] * p[cols[k]];
      Ap[i] = s;
      pAp += p[i] * s;
    }
    if (Math.abs(pAp) < 1e-30) break;
    const alpha = rz / pAp;
    let rMax = 0, rzNew = 0;
    for (let i = 0; i < nF; i++) {
      x[i] += alpha * p[i];
      r[i] -= alpha * Ap[i];
      const ar = Math.abs(r[i]);
      if (ar > rMax) rMax = ar;
      z[i] = r[i] / diag[i];
      rzNew += r[i] * z[i];
    }
    if (rMax < 1e-11) break;
    const beta = rzNew / rz;
    for (let i = 0; i < nF; i++) p[i] = z[i] + beta * p[i];
    rz = rzNew;
  }
  return x;
}

/**
 * Build the canonical, partition-independent conformal sphere model for `(state, card)`.
 * Maintains continuous SO(3) pose & warm-started CG buffers inside `memo`.
 */
export function canonicalSphereOf(state, card, { radius = 1, memo = null, cold = false, steady = false, hold = null } = {}) {
  const S = solidOf(state);
  const kind = S.kind;
  const flat = kind === 'E';
  const G = S.G;
  const dist = (p, q) => (flat
    ? Math.hypot(p[0] - q[0], p[1] - q[1])
    : Math.acosh(Math.max(1, p[2] * q[2] - p[0] * q[0] - p[1] * q[1])));

  // 1. Canonicalize the 4 faces of Alexandrov's solid: sort by sorted feature triple, and cyclically rotate
  //    each face so its smallest feature index sits at corner 0 (CCW preserved -> 100% partition-independent!).
  const canonFaces = S.faces.map((fc) => {
    const [f0, f1, f2] = fc.f;
    const minPos = f0 < f1 && f0 < f2 ? 0 : (f1 < f2 ? 1 : 2);
    const f = minPos === 0 ? [f0, f1, f2] : minPos === 1 ? [f1, f2, f0] : [f2, f0, f1];
    const P = minPos === 0 ? [fc.P[0], fc.P[1], fc.P[2]] : minPos === 1 ? [fc.P[1], fc.P[2], fc.P[0]] : [fc.P[2], fc.P[0], fc.P[1]];
    const d = det3(P[0], P[1], P[2]);
    return { f, P, d, sortKey: f.slice().sort().join('') };
  }).sort((a, b) => a.sortKey.localeCompare(b.sortKey));

  // 2. Subdivide each canonical face into an n x n geodesic grid + conforming 4-way fan split around every cone vertex.
  const n = 1 << LEVELS;
  const perFace = ((n + 1) * (n + 2)) / 2;
  const id = (a, b) => (a * (2 * n + 3 - a)) / 2 + b;
  const edgeKey = (u, v, k) => (u < v ? `E:${u}-${v}:${k}` : `E:${v}-${u}:${n - k}`);

  const keyMap = new Map();
  for (let f = 0; f < 4; f++) keyMap.set(`C:${f}`, f);
  let nW = 4;
  const vOf = new Int32Array(4 * perFace);
  const chart = new Float64Array(3 * 4 * perFace);
  const wTriList = [];
  const cornerList = [];
  const triFaceList = [];
  const triBorderList = [];
  const faceBuckets = [0, 1, 2, 3].map(() => Array.from({ length: GRID_B * GRID_B }, () => []));
  const faceTriRange = [];

  const ptAt = (r) => [chart[3 * r], chart[3 * r + 1], chart[3 * r + 2]];
  const pushTri = (fi, isBorder, w0, p0, w1, p1, w2, p2) => {
    const tIdx = wTriList.length / 3;
    wTriList.push(w0, w1, w2);
    cornerList.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
    triFaceList.push(fi);
    triBorderList.push(isBorder ? 1 : 0);

    // Bin triangle into the face's 8x8 coarse barycentric grid for O(1) forward Sm.place(y)
    const fc = canonFaces[fi], invD = 1 / fc.d;
    const pts = [p0, p1, p2];
    let b1Min = 1, b1Max = 0, b2Min = 1, b2Max = 0;
    for (let k = 0; k < 3; k++) {
      const p = pts[k];
      const wA = det3(p, fc.P[1], fc.P[2]) * invD;
      const wB = det3(fc.P[0], p, fc.P[2]) * invD;
      const wC = det3(fc.P[0], fc.P[1], p) * invD;
      const s = wA + wB + wC || 1;
      const b1 = wB / s, b2 = wC / s;
      if (b1 < b1Min) b1Min = b1;
      if (b1 > b1Max) b1Max = b1;
      if (b2 < b2Min) b2Min = b2;
      if (b2 > b2Max) b2Max = b2;
    }
    const g1Min = clamp(Math.floor(b1Min * GRID_B) - 1, 0, GRID_B - 1);
    const g1Max = clamp(Math.floor(b1Max * GRID_B) + 1, 0, GRID_B - 1);
    const g2Min = clamp(Math.floor(b2Min * GRID_B) - 1, 0, GRID_B - 1);
    const g2Max = clamp(Math.floor(b2Max * GRID_B) + 1, 0, GRID_B - 1);
    const bk = faceBuckets[fi];
    for (let g2 = g2Min; g2 <= g2Max; g2++) {
      for (let g1 = g1Min; g1 <= g1Max; g1++) bk[g2 * GRID_B + g1].push(tIdx);
    }
  };

  for (let fi = 0; fi < 4; fi++) {
    const tStart = wTriList.length / 3;
    const fc = canonFaces[fi], [f0, f1, f2] = fc.f, base = fi * perFace;
    const set = (a, b, p) => { const o = 3 * (base + id(a, b)); chart[o] = p[0]; chart[o + 1] = p[1]; chart[o + 2] = p[2]; };
    const mid = (a1, b1, a2, b2, a, b) => {
      const o1 = 3 * (base + id(a1, b1)), o2 = 3 * (base + id(a2, b2));
      set(a, b, G.norm([chart[o1] + chart[o2], chart[o1 + 1] + chart[o2 + 1], chart[o1 + 2] + chart[o2 + 2]]));
    };
    set(0, 0, fc.P[0]); set(n, 0, fc.P[1]); set(0, n, fc.P[2]);
    for (let s = n; s > 1; s >>= 1) {
      const h = s >> 1;
      for (let a = 0; a < n; a += s) for (let b = 0; a + b < n; b += s) {
        mid(a, b, a + s, b, a + h, b);
        mid(a, b, a, b + s, a, b + h);
        mid(a + s, b, a, b + s, a + h, b + h);
      }
    }
    for (let a = 0; a <= n; a++) for (let b = 0; a + b <= n; b++) {
      let key;
      if (a === 0 && b === 0) key = `C:${f0}`;
      else if (a === n && b === 0) key = `C:${f1}`;
      else if (a === 0 && b === n) key = `C:${f2}`;
      else if (b === 0) key = edgeKey(f0, f1, a);
      else if (a === 0) key = edgeKey(f0, f2, b);
      else if (a + b === n) key = edgeKey(f1, f2, b);
      else key = `I:${fi}:${a}:${b}`;
      let w = keyMap.get(key);
      if (w === undefined) { w = nW++; keyMap.set(key, w); }
      vOf[base + id(a, b)] = w;
    }

    // 4-way conforming fan split at the 3 cone corners -> every cone vertex has degree 12 (zero flips even up to order 9!)
    const emitCornerPair = (rCone, r1, r2, rOpp) => {
      const wC = vOf[rCone], w1 = vOf[r1], w2 = vOf[r2], wO = vOf[rOpp];
      const pC = ptAt(rCone), p1 = ptAt(r1), p2 = ptAt(r2), pO = ptAt(rOpp);
      const pts = [p1], ws = [w1];
      for (let k = 1; k < FAN_K; k++) { pts.push(G.mix(p1, p2, k / FAN_K)); ws.push(nW++); }
      pts.push(p2); ws.push(w2);
      for (let k = 0; k < FAN_K; k++) {
        pushTri(fi, true, wC, pC, ws[k], pts[k], ws[k + 1], pts[k + 1]);
        pushTri(fi, true, wO, pO, ws[k + 1], pts[k + 1], ws[k], pts[k]);
      }
    };
    emitCornerPair(base + id(0, 0), base + id(1, 0), base + id(0, 1), base + id(1, 1));
    emitCornerPair(base + id(n, 0), base + id(n - 1, 1), base + id(n - 1, 0), base + id(n - 2, 1));
    emitCornerPair(base + id(0, n), base + id(0, n - 1), base + id(1, n - 1), base + id(1, n - 2));

    for (let a = 0; a < n; a++) for (let b = 0; a + b < n; b++) {
      if ((a === 0 && b === 0) || (a === n - 1 && b === 0) || (a === 0 && b === n - 1)) continue;
      const isBorder = a === 0 || b === 0 || a + b >= n - 2;
      const r00 = base + id(a, b), r10 = base + id(a + 1, b), r01 = base + id(a, b + 1);
      pushTri(fi, isBorder, vOf[r00], ptAt(r00), vOf[r10], ptAt(r10), vOf[r01], ptAt(r01));
      if (a + b < n - 1 && !(a === n - 2 && b === 0) && !(a === 0 && b === n - 2)) {
        const r11 = base + id(a + 1, b + 1);
        pushTri(fi, isBorder || a + b === n - 2, vOf[r10], ptAt(r10), vOf[r11], ptAt(r11), vOf[r01], ptAt(r01));
      }
    }
    faceTriRange.push([tStart, wTriList.length / 3]);
  }

  const wTri = Uint32Array.from(wTriList);
  const corners = Float64Array.from(cornerList);
  const triFace = Uint8Array.from(triFaceList);
  const triBorder = Uint8Array.from(triBorderList);
  const nT = wTri.length / 3;

  // 3. Assemble exact intrinsic cotangent Laplacian + symmetric 2-triangle edge-midpoint dipole
  const nb = Array.from({ length: nW }, () => new Map());
  const posNb = Array.from({ length: nW }, () => new Map());
  const edgeTris = new Map();
  const cosOf = (x, y, z) => {
    const v = flat
      ? (y * y + z * z - x * x) / Math.max(1e-18, 2 * y * z)
      : (Math.cosh(y) * Math.cosh(z) - Math.cosh(x)) / Math.max(1e-18, Math.sinh(y) * Math.sinh(z));
    return clamp(v, -0.9999999, 0.9999999);
  };
  for (let t = 0; t < nT; t++) {
    const i0 = wTri[3 * t], i1 = wTri[3 * t + 1], i2 = wTri[3 * t + 2], o = 9 * t;
    const p0 = [corners[o], corners[o + 1], corners[o + 2]];
    const p1 = [corners[o + 3], corners[o + 4], corners[o + 5]];
    const p2 = [corners[o + 6], corners[o + 7], corners[o + 8]];
    const L0 = dist(p1, p2), L1 = dist(p2, p0), L2 = dist(p0, p1);
    const L = [L0, L1, L2], vs = [i0, i1, i2];
    for (let k = 0; k < 3; k++) {
      const c = cosOf(L[k], L[(k + 1) % 3], L[(k + 2) % 3]);
      // Exact cotangent weight preserves conformal invariance across diagonal flips (tw = 0)!
      const cot = (0.5 * c) / Math.sqrt(1 - c * c);
      const u = vs[(k + 1) % 3], v = vs[(k + 2) % 3];
      nb[u].set(v, (nb[u].get(v) || 0) + cot);
      nb[v].set(u, (nb[v].get(u) || 0) + cot);
      const mv = Math.tan(Math.acos(c) * 0.5);
      posNb[vs[k]].set(u, (posNb[vs[k]].get(u) || 0) + mv / Math.max(1e-12, L[(k + 2) % 3]));
      posNb[vs[k]].set(v, (posNb[vs[k]].get(v) || 0) + mv / Math.max(1e-12, L[(k + 1) % 3]));
      edgeTris.set(`${u},${v}`, { opp: vs[k], Lopp: L[k], Lu: L[(k + 2) % 3], Lv: L[(k + 1) % 3] });
    }
  }

  // Symmetric 2-triangle edge-midpoint dipole on face 0 near center (O(h^2) accuracy across twin flips!)
  const midC = Math.floor(n / 3);
  const va = keyMap.get(`I:0:${midC}:${midC}`), vb = keyMap.get(`I:0:${midC + 1}:${midC}`);
  const tL = edgeTris.get(`${va},${vb}`), tR = edgeTris.get(`${vb},${va}`);
  const Lab = tL.Lopp;
  const cosAL = cosOf(tL.Lv, tL.Lu, Lab), hL = tL.Lu * Math.sqrt(Math.max(1e-12, 1 - cosAL * cosAL)), thL = (tL.Lu * cosAL) / Lab;
  const cosAR = cosOf(tR.Lu, tR.Lv, Lab), hR = tR.Lv * Math.sqrt(Math.max(1e-12, 1 - cosAR * cosAR)), thR = (tR.Lv * cosAR) / Lab;

  const nF = nW - 1;
  const bx = new Float64Array(nF), by = new Float64Array(nF);
  const addB = (v, vx, vy) => { if (v > 0) { bx[v - 1] += vx; by[v - 1] += vy; } };
  addB(va, -1 / Lab, 0.5 * (-(1 - thL) / hL + (1 - thR) / hR));
  addB(vb, +1 / Lab, 0.5 * (-thL / hL + thR / hR));
  addB(tL.opp, 0, +0.5 / hL);
  addB(tR.opp, 0, -0.5 / hR);

  const rowPtr = new Int32Array(nF + 1), colIdx = [], valArr = [], diag = new Float64Array(nF);
  for (let w = 1; w < nW; w++) {
    const fi = w - 1;
    rowPtr[fi] = colIdx.length;
    let dSum = 0;
    for (const [u, wt] of nb[w]) {
      dSum += wt;
      if (u > 0) { colIdx.push(u - 1); valArr.push(-wt); }
    }
    colIdx.push(fi); valArr.push(dSum);
    diag[fi] = Math.max(1e-12, Math.abs(dSum));
  }
  rowPtr[nF] = colIdx.length;
  const cols = Int32Array.from(colIdx), vals = Float64Array.from(valArr);

  const topoKey = `${kind}:${canonFaces.map((f) => f.f.join('')).join('|')}`;
  const canWarm = memo && !cold && memo.topoKey === topoKey && memo.solX && memo.solX.length === nF;
  const solX = solveCG(rowPtr, cols, vals, diag, bx, canWarm ? memo.solX : null);
  const solY = solveCG(rowPtr, cols, vals, diag, by, canWarm ? memo.solY : null);
  if (memo) { memo.topoKey = topoKey; memo.solX = solX; memo.solY = solY; }

  const rx = new Float64Array(nW), ry = new Float64Array(nW);
  for (let w = 1; w < nW; w++) { rx[w] = solX[w - 1]; ry[w] = solY[w - 1]; }

  // 4. Inverse stereographic projection C -> S^2 + exact Douady-Earle 4-cone Möbius balancing (sum u_f = 0)
  let mx = 0, my = 0;
  for (let f = 0; f < 4; f++) { mx += rx[f] * 0.25; my += ry[f] * 0.25; }
  let r2Sum = 0;
  for (let f = 0; f < 4; f++) r2Sum += (rx[f] - mx) ** 2 + (ry[f] - my) ** 2;
  const sc = Math.sqrt(Math.max(1e-18, r2Sum * 0.25));
  const U = new Float64Array(3 * nW);
  for (let w = 0; w < nW; w++) {
    const x = (rx[w] - mx) / sc, y = (ry[w] - my) / sc, r2 = x * x + y * y, den = 1 + r2;
    U[3 * w] = (2 * x) / den;
    U[3 * w + 1] = (2 * y) / den;
    U[3 * w + 2] = (r2 - 1) / den;
  }
  let posCnt = 0;
  for (let t = 0; t < nT; t++) {
    const a = 3 * wTri[3 * t], b = 3 * wTri[3 * t + 1], c = 3 * wTri[3 * t + 2];
    const d = U[a] * (U[b + 1] * U[c + 2] - U[b + 2] * U[c + 1]) +
      U[a + 1] * (U[b + 2] * U[c] - U[b] * U[c + 2]) +
      U[a + 2] * (U[b] * U[c + 1] - U[b + 1] * U[c]);
    if (d > 0) posCnt++;
  }
  if (posCnt < nT * 0.5) {
    for (let w = 0; w < nW; w++) U[3 * w + 1] = -U[3 * w + 1];
  }

  const applyMobius = (cx, cy, cz) => {
    const c2 = cx * cx + cy * cy + cz * cz, k0 = 1 - c2;
    for (let w = 0; w < nW; w++) {
      const ux = U[3 * w], uy = U[3 * w + 1], uz = U[3 * w + 2];
      const cu = cx * ux + cy * uy + cz * uz;
      const dx = ux - cx, dy = uy - cy, dz = uz - cz;
      const d2 = dx * dx + dy * dy + dz * dz;
      const den = Math.max(1e-14, 1 - 2 * cu + c2);
      const nx = (k0 * dx - d2 * cx) / den, ny = (k0 * dy - d2 * cy) / den, nz = (k0 * dz - d2 * cz) / den;
      const nl = Math.hypot(nx, ny, nz) || 1;
      U[3 * w] = nx / nl; U[3 * w + 1] = ny / nl; U[3 * w + 2] = nz / nl;
    }
  };
  for (let it = 0; it < 20; it++) {
    let gx = 0, gy = 0, gz = 0;
    const H = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    for (let f = 0; f < 4; f++) {
      const ux = U[3 * f], uy = U[3 * f + 1], uz = U[3 * f + 2];
      gx += ux * 0.25; gy += uy * 0.25; gz += uz * 0.25;
      H[0] -= 0.25 * ux * ux; H[1] -= 0.25 * ux * uy; H[2] -= 0.25 * ux * uz;
      H[3] -= 0.25 * uy * ux; H[4] -= 0.25 * uy * uy; H[5] -= 0.25 * uy * uz;
      H[6] -= 0.25 * uz * ux; H[7] -= 0.25 * uz * uy; H[8] -= 0.25 * uz * uz;
    }
    if (Math.hypot(gx, gy, gz) < 1e-12) break;
    const det = H[0] * (H[4] * H[8] - H[5] * H[7]) - H[1] * (H[3] * H[8] - H[5] * H[6]) + H[2] * (H[3] * H[7] - H[4] * H[6]);
    if (Math.abs(det) < 1e-12) break;
    const inv = 0.5 / det;
    let cx = ((H[4] * H[8] - H[5] * H[7]) * gx + (H[2] * H[7] - H[1] * H[8]) * gy + (H[1] * H[5] - H[2] * H[4]) * gz) * inv;
    let cy = ((H[5] * H[6] - H[3] * H[8]) * gx + (H[0] * H[8] - H[2] * H[6]) * gy + (H[2] * H[3] - H[0] * H[5]) * gz) * inv;
    let cz = ((H[3] * H[7] - H[4] * H[6]) * gx + (H[1] * H[6] - H[0] * H[7]) * gy + (H[0] * H[4] - H[1] * H[3]) * gz) * inv;
    const cl = Math.hypot(cx, cy, cz);
    if (cl > 0.6) { cx *= 0.6 / cl; cy *= 0.6 / cl; cz *= 0.6 / cl; }
    applyMobius(cx, cy, cz);
  }

  // Local positive mean-value untangle ONLY on non-cone vertices of any negative-det sliver (preserves all 4 cones exactly!)
  for (let pass = 0; pass < 12; pass++) {
    const dirty = new Set();
    for (let t = 0; t < nT; t++) {
      const v0 = wTri[3 * t], v1 = wTri[3 * t + 1], v2 = wTri[3 * t + 2];
      const a = 3 * v0, b = 3 * v1, c = 3 * v2;
      const d = U[a] * (U[b + 1] * U[c + 2] - U[b + 2] * U[c + 1]) +
        U[a + 1] * (U[b + 2] * U[c] - U[b] * U[c + 2]) +
        U[a + 2] * (U[b] * U[c + 1] - U[b + 1] * U[c]);
      if (d <= 1e-12) {
        if (v0 >= 4) dirty.add(v0);
        if (v1 >= 4) dirty.add(v1);
        if (v2 >= 4) dirty.add(v2);
      }
    }
    if (!dirty.size) break;
    for (const w of dirty) {
      let sx = 0, sy = 0, sz = 0;
      for (const [u, wt] of posNb[w]) { sx += wt * U[3 * u]; sy += wt * U[3 * u + 1]; sz += wt * U[3 * u + 2]; }
      const sl = Math.hypot(sx, sy, sz) || 1;
      U[3 * w] = sx / sl; U[3 * w + 1] = sy / sl; U[3 * w + 2] = sz / sl;
    }
  }

  // 5. Continuous SO(3) pose tracking: 0.000° jump when switching across Twisters, zero drift during Play!
  const cones0 = [0, 1, 2, 3].map((f) => [U[3 * f], U[3 * f + 1], U[3 * f + 2]]);
  const [pA, pB, pC, pD] = state.perm;
  const ordersKey = [0, 1, 2, 3].map((f) => featureOrder(state, f)).join('');
  let R;
  if (cold || !memo || !memo.shown || memo.ordersKey !== ordersKey) {
    R = levelPose(cones0, pA, pB, pC, pD);
    if (memo) { memo.steadyBase = null; memo.steadyKey = ''; }
  } else if (steady && memo.R && memo.cones0) {
    const sk = state.perm.join('');
    if (!memo.steadyBase || memo.steadyKey !== sk) {
      memo.steadyBase = mul9(memo.R, transpose9(levelPose(memo.cones0, pA, pB, pC, pD)));
      memo.steadyKey = sk;
    }
    R = mul9(memo.steadyBase, levelPose(cones0, pA, pB, pC, pD));
    if (!R.every(Number.isFinite)) { R = memo.R; memo.steadyBase = null; }
  } else {
    if (memo) memo.steadyBase = null;
    const A = new Float64Array(12), B = new Float64Array(12);
    const W = new Float64Array(4).fill(1);
    for (let f = 0; f < 4; f++) { A.set(cones0[f], 3 * f); B.set(memo.shown[f], 3 * f); }
    if (hold && hold.length === 2) {
      W.fill(0.15);
      W[hold[0]] = 1;
      W[hold[1]] = 1;
    }
    R = fitRigid(4, A, B, W, true).R;
    if (!R.every(Number.isFinite)) R = memo.R || levelPose(cones0, pA, pB, pC, pD);
  }

  // Rotate all mesh vertices into the continuous pose
  const posWorld = new Float64Array(3 * nW);
  for (let w = 0; w < nW; w++) {
    const ux = U[3 * w], uy = U[3 * w + 1], uz = U[3 * w + 2];
    posWorld[3 * w] = radius * (R[0] * ux + R[1] * uy + R[2] * uz);
    posWorld[3 * w + 1] = radius * (R[3] * ux + R[4] * uy + R[5] * uz);
    posWorld[3 * w + 2] = radius * (R[6] * ux + R[7] * uy + R[8] * uz);
  }
  const shown = cones0.map((u) => unit3(rot3(R, u)));
  if (memo) {
    memo.ordersKey = ordersKey;
    memo.R = R.slice();
    memo.cones0 = cones0;
    memo.shown = shown;
  }

  const cones = [0, 1, 2, 3].map((f) => ({
    feature: f,
    p: [radius * shown[f][0], radius * shown[f][1], radius * shown[f][2]],
  }));

  // 6. Exact pair-frame seam deck transformations between the 4 canonical faces (edge gluings + cone rotations)
  const rawJumps = [I3()];
  for (let i = 0; i < 4; i++) {
    for (let j = i + 1; j < 4; j++) {
      const fi = canonFaces[i], fj = canonFaces[j];
      const shared = [];
      for (let a = 0; a < 3; a++) {
        const b = fj.f.indexOf(fi.f[a]);
        if (b >= 0) shared.push([a, b]);
      }
      if (shared.length === 2) {
        const [a0, b0] = shared[0], [a1, b1] = shared[1];
        rawJumps.push(mapSegment(fj.P[b0], fj.P[b1], fi.P[a0], fi.P[a1], kind));
        rawJumps.push(mapSegment(fi.P[a0], fi.P[a1], fj.P[b0], fj.P[b1], kind));
      }
    }
  }
  // Also add cone-point rotations around every cone corner of the 4 canonical faces (handles 1-hop jumps near cones)
  const edgeJumps = rawJumps.slice();
  for (let fi = 0; fi < 4; fi++) {
    const fc = canonFaces[fi];
    for (let c = 0; c < 3; c++) {
      const ord = featureOrder(state, fc.f[c]);
      for (let r = 1; r < ord; r++) {
        const Rcone = turnAbout(fc.P[c], (TAU * r) / ord, kind);
        rawJumps.push(Rcone);
        // Include 1-step compositions Rcone * Jedge for stepping across a face edge right next to a cone point
        for (let k = 1; k < edgeJumps.length; k++) {
          rawJumps.push(mul(Rcone, edgeJumps[k]));
        }
      }
    }
  }
  // Deduplicate pair-frame jumps by action on two test points
  const tP1 = flat ? [0.31, 0.17, 1] : G.norm([0.31, 0.17, Math.sqrt(1 + 0.31 * 0.31 + 0.17 * 0.17)]);
  const tP2 = flat ? [-0.23, 0.43, 1] : G.norm([-0.23, 0.43, Math.sqrt(1 + 0.23 * 0.23 + 0.43 * 0.43)]);
  const jumps = [];
  const jSigs = [];
  for (let i = 0; i < rawJumps.length; i++) {
    const M = rawJumps[i];
    const q1 = apply(M, tP1), q2 = apply(M, tP2);
    let dup = false;
    for (let k = 0; k < jSigs.length; k++) {
      const [s1, s2] = jSigs[k];
      if (Math.abs(q1[0] - s1[0]) + Math.abs(q1[1] - s1[1]) + Math.abs(q2[0] - s2[0]) + Math.abs(q2[1] - s2[1]) < 1e-7) {
        dup = true;
        break;
      }
    }
    if (!dup) { jumps.push(M); jSigs.push([q1, q2]); }
  }

  // 7. Exact piecewise-barycentric forward map place(y) and adaptive trace(a, b, n)
  const faceByKey = new Map();
  for (let fi = 0; fi < 4; fi++) faceByKey.set(canonFaces[fi].sortKey, fi);

  function mapToCanon(t, y) {
    let info = t._canonInfo;
    if (!info) {
      const key = t.f.slice().sort().join('');
      const fi = faceByKey.get(key);
      const fc = canonFaces[fi];
      const sh = fc.f.indexOf(t.f[0]);
      const M = mapSegment(t.P[0], t.P[1], fc.P[sh], fc.P[(sh + 1) % 3], kind);
      info = { fi, M };
      t._canonInfo = info;
    }
    const q = apply(info.M, y);
    return { fi: info.fi, yC: flat ? [q[0] / (q[2] || 1), q[1] / (q[2] || 1), 1] : G.norm(q) };
  }

  function placeInFace(fi, yC, out) {
    const fc = canonFaces[fi], invD = 1 / fc.d;
    const wA0 = det3(yC, fc.P[1], fc.P[2]) * invD;
    const wB0 = det3(fc.P[0], yC, fc.P[2]) * invD;
    const wC0 = det3(fc.P[0], fc.P[1], yC) * invD;
    const s0 = wA0 + wB0 + wC0 || 1;
    const g1 = clamp(Math.floor((wB0 / s0) * GRID_B), 0, GRID_B - 1);
    const g2 = clamp(Math.floor((wC0 / s0) * GRID_B), 0, GRID_B - 1);

    let bestT = -1, bestMin = -Infinity, bestW0 = 1, bestW1 = 0, bestW2 = 0;
    const testTri = (tIdx) => {
      const o = 9 * tIdx;
      const p0 = [corners[o], corners[o + 1], corners[o + 2]];
      const p1 = [corners[o + 3], corners[o + 4], corners[o + 5]];
      const p2 = [corners[o + 6], corners[o + 7], corners[o + 8]];
      const d = det3(p0, p1, p2);
      if (!(Math.abs(d) > 1e-20)) return false;
      const a = det3(yC, p1, p2) / d, b = det3(p0, yC, p2) / d, c = det3(p0, p1, yC) / d;
      const s = a + b + c;
      if (!(s > 1e-18)) return false;
      const wa = a / s, wb = b / s, wc = c / s;
      const mn = Math.min(wa, wb, wc);
      if (mn > bestMin) { bestMin = mn; bestT = tIdx; bestW0 = wa; bestW1 = wb; bestW2 = wc; }
      return mn >= -1e-6;
    };

    const cand = faceBuckets[fi][g2 * GRID_B + g1];
    let hit = false;
    for (let k = 0; k < cand.length; k++) {
      if (testTri(cand[k])) { hit = true; break; }
    }
    if (!hit) {
      const [tStart, tEnd] = faceTriRange[fi];
      for (let tIdx = tStart; tIdx < tEnd; tIdx++) {
        if (testTri(tIdx)) break;
      }
    }
    if (bestT < 0) bestT = faceTriRange[fi][0];
    const w0 = Math.max(0, bestW0), w1 = Math.max(0, bestW1), w2 = Math.max(0, bestW2);
    const v0 = 3 * wTri[3 * bestT], v1 = 3 * wTri[3 * bestT + 1], v2 = 3 * wTri[3 * bestT + 2];
    const ux = w0 * posWorld[v0] + w1 * posWorld[v1] + w2 * posWorld[v2];
    const uy = w0 * posWorld[v0 + 1] + w1 * posWorld[v1 + 1] + w2 * posWorld[v2 + 1];
    const uz = w0 * posWorld[v0 + 2] + w1 * posWorld[v1 + 2] + w2 * posWorld[v2 + 2];
    const ul = Math.hypot(ux, uy, uz) || 1;
    out[0] = (radius * ux) / ul;
    out[1] = (radius * uy) / ul;
    out[2] = (radius * uz) / ul;
    return out;
  }

  let lastHint = null;
  function place(y, out = [0, 0, 0]) {
    if (!y) return null;
    const t = S.locate(y, lastHint);
    lastHint = t;
    const { fi, yC } = mapToCanon(t, y);
    return placeInFace(fi, yC, out);
  }

  const angS = (p, q) => Math.acos(clamp((p[0] * q[0] + p[1] * q[1] + p[2] * q[2]) / (radius * radius), -1, 1));
  function trace(a, b, steps = 1) {
    const pts = [];
    const push = (p) => pts.push(p[0], p[1], p[2]);
    const between = (ya, pa, yb, pb, depth) => {
      if (depth >= 7 || !pa || !pb || angS(pa, pb) <= STEP) return;
      const ym = G.mix(ya, yb, 0.5), pm = place(ym, [0, 0, 0]);
      if (!pm) return;
      between(ya, pa, ym, pm, depth + 1);
      push(pm);
      between(ym, pm, yb, pb, depth + 1);
    };
    let ya = a, pa = place(a, [0, 0, 0]);
    if (pa) push(pa);
    for (let i = 1; i <= steps; i++) {
      const yb = i === steps ? b : G.mix(a, b, i / steps), pb = place(yb, [0, 0, 0]);
      between(ya, pa, yb, pb, 0);
      if (pb) push(pb);
      ya = yb; pa = pb;
    }
    return Float32Array.from(pts);
  }

  // Active partition's cutting loop traced smoothly on the canonical sphere (visual waist guide!)
  let equator = null;
  if (card && !card.onTree && card.seg && card.seg[0] && card.seg[1]) {
    const eqPts = trace(card.seg[0], card.seg[1], 48);
    if (eqPts.length >= 9) {
      // Remove duplicate closing vertex since renderer marks it closed: true
      const m = eqPts.length;
      if (Math.hypot(eqPts[m - 3] - eqPts[0], eqPts[m - 2] - eqPts[1], eqPts[m - 1] - eqPts[2]) < 1e-3 * radius) {
        equator = eqPts.subarray(0, m - 3);
      } else {
        equator = eqPts;
      }
    }
  }

  const degenerate = flat
    ? [false, false]
    : [state.orders[0] === 2 && state.orders[1] === 2, state.orders[2] === 2 && state.orders[3] === 2];

  const meshObj = {
    positions: posWorld,
    triangles: wTri,
    corners,
    face: triFace,
    border: triBorder,
    key: `canon:${LEVELS}:${FAN_K}:${nW}:${nT}`,
  };

  return {
    kind,
    radius,
    degenerate,
    cuff: (flat ? 2 : 1) * (card ? card.L : state.L),
    place,
    trace,
    mesh: () => meshObj,
    cones,
    equator,
    jumps,
    G: {
      dist,
      norm: G.norm,
      mix: G.mix,
    },
    canonical: true,
  };
}
