// sphere-lift.js — exact inverse of canonical-sphere.js / smooth.js (round sphere S^2 -> orbifold -> universal cover H^2 / E^2),
// built directly on Sm.mesh() via a 6-face cubemap spherical triangle index, with adaptive curve lifting,
// monodromy classification, and fundamental-group tiling. Pure math: no DOM.

import { canonicalSphereOf } from './canonical-sphere.js';
import * as P from '../../pqrs-pillows/src/pillow.js';
import { layout } from '../../pqrs-pillows/src/flips.js';
import { fourConeCentered } from '../../two-features-two-handles/src/handles.js';
import { tilesPSU } from '../../two-features-two-handles/src/pattern-ext.js';
import { mul, apply } from '../../classification-of-surfaces/src/sym/geom.js';

const TAU = 2 * Math.PI;
const NO_COMMAS = [null, null, null, null];
const CUBE_N = 16; // 16x16 buckets per cubemap face (1536 buckets total)

const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const unit3 = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const ang3 = (a, b) => Math.acos(clamp(dot3(a, b), -1, 1));
const onH = (v) => [v[0], v[1], Math.sqrt(1 + v[0] * v[0] + v[1] * v[1])];
const slideTo0 = (p) => {
  const [x, y, z] = p, k = 1 / (z + 1);
  return [1 + x * x * k, x * y * k, -x, x * y * k, 1 + y * y * k, -y, -x, -y, z];
};
const mul3 = (A, B) => [
  A[0] * B[0] + A[1] * B[3] + A[2] * B[6], A[0] * B[1] + A[1] * B[4] + A[2] * B[7], A[0] * B[2] + A[1] * B[5] + A[2] * B[8],
  A[3] * B[0] + A[4] * B[3] + A[5] * B[6], A[3] * B[1] + A[4] * B[4] + A[5] * B[7], A[3] * B[2] + A[4] * B[5] + A[5] * B[8],
  A[6] * B[0] + A[7] * B[3] + A[8] * B[6], A[6] * B[1] + A[7] * B[4] + A[8] * B[7], A[6] * B[2] + A[7] * B[5] + A[8] * B[8],
];
const I3 = () => [1, 0, 0, 0, 1, 0, 0, 0, 1];

/**
 * Build the partition-independent canonical conformal sphere model (smoothWithDiscs kept as export name for callers).
 */
export function smoothWithDiscs(state, card, opts = {}) {
  return canonicalSphereOf(state, card, opts);
}

/** Map a unit vector (x, y, z) to its primary cubemap face 0..5 and (u, v) in [-1, 1]^2. */
function cubeFaceUV(x, y, z) {
  const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
  if (ax >= ay && ax >= az) {
    return x >= 0 ? [0, y / ax, z / ax] : [1, -y / ax, z / ax];
  }
  if (ay >= ax && ay >= az) {
    return y >= 0 ? [2, x / ay, z / ay] : [3, -x / ay, z / ay];
  }
  return z >= 0 ? [4, x / az, y / az] : [5, x / az, -y / az];
}

/** Project (x, y, z) onto a specific cubemap face `f` (clamped to [-1, 1] when crossing a face edge). */
function projectToFace(f, x, y, z) {
  let maj, u, v;
  if (f === 0) { maj = x; u = y; v = z; }
  else if (f === 1) { maj = -x; u = -y; v = z; }
  else if (f === 2) { maj = y; u = x; v = z; }
  else if (f === 3) { maj = -y; u = -x; v = z; }
  else if (f === 4) { maj = z; u = x; v = y; }
  else { maj = -z; u = x; v = -y; }
  const d = Math.max(0.25, maj);
  return [clamp(u / d, -1, 1), clamp(v / d, -1, 1)];
}

/**
 * Build a 6-face cubemap spherical-triangle lookup index directly from `Sm.mesh()`.
 * Works for ANY smooth.js surface parameterization (hemispheres, area caps, confocal slits, etc.).
 */
function indexSphereMesh(Sm) {
  const mesh = Sm.mesh();
  const { positions, triangles, corners } = mesh;
  const nT = triangles.length / 3;
  const invR = 1 / (Sm.radius || 1);

  // Precompute the three edge cross-products (B x C, C x A, A x B) per triangle for 3-dot ray intersection!
  const bcX = new Float64Array(nT), bcY = new Float64Array(nT), bcZ = new Float64Array(nT);
  const caX = new Float64Array(nT), caY = new Float64Array(nT), caZ = new Float64Array(nT);
  const abX = new Float64Array(nT), abY = new Float64Array(nT), abZ = new Float64Array(nT);
  const triPillow = new Uint8Array(nT);
  const triBorder = new Uint8Array(nT);

  // Parse grid dimensions from mesh.key ("96x18:00") to mark border triangles (equator, seal, meridian cut)
  const km = /^(\d+)x(\d+):(\d)(\d)/.exec(mesh.key || '');
  const A = km ? Number(km[1]) : 96;
  const J = km ? Number(km[2]) : 18;
  const perPillow = 2 * A * J;
  const firstK = km && km[3] === '1' ? 1 : 0;

  const buckets = Array.from({ length: 6 * CUBE_N * CUBE_N }, () => []);
  const bOf = (c) => clamp(Math.floor((c + 1) * 0.5 * CUBE_N), 0, CUBE_N - 1);

  for (let t = 0; t < nT; t++) {
    const i0 = 3 * triangles[3 * t], i1 = 3 * triangles[3 * t + 1], i2 = 3 * triangles[3 * t + 2];
    const ax = positions[i0] * invR, ay = positions[i0 + 1] * invR, az = positions[i0 + 2] * invR;
    const bx = positions[i1] * invR, by = positions[i1 + 1] * invR, bz = positions[i1 + 2] * invR;
    const cx = positions[i2] * invR, cy = positions[i2 + 1] * invR, cz = positions[i2 + 2] * invR;

    // Outward-facing CCW triangle: det(A, B, C) > 0
    bcX[t] = by * cz - bz * cy; bcY[t] = bz * cx - bx * cz; bcZ[t] = bx * cy - by * cx;
    caX[t] = cy * az - cz * ay; caY[t] = cz * ax - cx * az; caZ[t] = cx * ay - cy * ax;
    abX[t] = ay * bz - az * by; abY[t] = az * bx - ax * bz; abZ[t] = ax * by - ay * bx;

    // Flip orientation if a degenerate/inverted triangle ever has negative det(A, B, C)
    const det = ax * bcX[t] + ay * bcY[t] + az * bcZ[t];
    if (det < 0) {
      bcX[t] = -bcX[t]; bcY[t] = -bcY[t]; bcZ[t] = -bcZ[t];
      caX[t] = -caX[t]; caY[t] = -caY[t]; caZ[t] = -caZ[t];
      abX[t] = -abX[t]; abY[t] = -abY[t]; abZ[t] = -abZ[t];
    }

    if (mesh.face && mesh.border) {
      triPillow[t] = mesh.face[t];
      triBorder[t] = mesh.border[t];
    } else {
      const pIdx = t < perPillow ? firstK : 1 - firstK;
      triPillow[t] = pIdx;
      const localT = t % perPillow;
      const cell = localT >> 1;
      const ci = cell % A, cj = Math.floor(cell / A);
      triBorder[t] = (cj <= 1 || cj >= J - 2 || ci <= 1 || ci >= A - 2) ? 1 : 0;
    }

    // Bin into every cubemap face touched by any vertex or centroid of the triangle
    const mx = ax + bx + cx, my = ay + by + cy, mz = az + bz + cz;
    const faces = new Set([
      cubeFaceUV(ax, ay, az)[0],
      cubeFaceUV(bx, by, bz)[0],
      cubeFaceUV(cx, cy, cz)[0],
      cubeFaceUV(mx, my, mz)[0],
    ]);
    for (const f of faces) {
      const [u0, v0] = projectToFace(f, ax, ay, az);
      const [u1, v1] = projectToFace(f, bx, by, bz);
      const [u2, v2] = projectToFace(f, cx, cy, cz);
      const uMin = Math.max(0, bOf(Math.min(u0, u1, u2)) - 1);
      const uMax = Math.min(CUBE_N - 1, bOf(Math.max(u0, u1, u2)) + 1);
      const vMin = Math.max(0, bOf(Math.min(v0, v1, v2)) - 1);
      const vMax = Math.min(CUBE_N - 1, bOf(Math.max(v0, v1, v2)) + 1);
      const baseF = f * CUBE_N * CUBE_N;
      for (let gv = vMin; gv <= vMax; gv++) {
        for (let gu = uMin; gu <= uMax; gu++) buckets[baseF + gv * CUBE_N + gu].push(t);
      }
    }
  }

  function lookup(u) {
    const ux = u[0], uy = u[1], uz = u[2];
    const [f, cu, cv] = cubeFaceUV(ux, uy, uz);
    const gu = bOf(cu), gv = bOf(cv);
    const list = buckets[f * CUBE_N * CUBE_N + gv * CUBE_N + gu];
    let bestT = -1, bestMin = -Infinity, bestA = 1, bestB = 0, bestC = 0;

    const scan = (arr) => {
      for (let k = 0; k < arr.length; k++) {
        const t = arr[k];
        const wA = ux * bcX[t] + uy * bcY[t] + uz * bcZ[t];
        const wB = ux * caX[t] + uy * caY[t] + uz * caZ[t];
        const wC = ux * abX[t] + uy * abY[t] + uz * abZ[t];
        const s = wA + wB + wC;
        if (!(s > 1e-18)) continue;
        const a = wA / s, b = wB / s, c = wC / s;
        const mn = Math.min(a, b, c);
        if (mn >= -1e-6) return { t, a, b, c };
        if (mn > bestMin) { bestMin = mn; bestT = t; bestA = a; bestB = b; bestC = c; }
      }
      return null;
    };

    const hit = scan(list);
    if (hit) return hit;

    // Fallback: scan neighboring buckets on same face
    const baseF = f * CUBE_N * CUBE_N;
    for (let dv = -1; dv <= 1; dv++) {
      const nv = gv + dv;
      if (nv < 0 || nv >= CUBE_N) continue;
      for (let du = -1; du <= 1; du++) {
        const nu = gu + du;
        if ((du === 0 && dv === 0) || nu < 0 || nu >= CUBE_N) continue;
        const h2 = scan(buckets[baseF + nv * CUBE_N + nu]);
        if (h2) return h2;
      }
    }

    if (bestT >= 0) {
      let a = Math.max(0, bestA), b = Math.max(0, bestB), c = Math.max(0, bestC);
      const s = a + b + c || 1;
      return { t: bestT, a: a / s, b: b / s, c: c / s };
    }
    return { t: 0, a: 1, b: 0, c: 0 };
  }

  return { corners, triPillow, triBorder, lookup };
}

/**
 * Build the exact small set of seam deck-transformations in the loop's chart C (including smooth.js jumps).
 */
function buildSeamOps(C, Sm) {
  const { kind, G, cuff, pillows, base, side, state: sX } = C;
  const boost = (dx) => {
    if (kind === 'E') return [1, 0, dx, 0, 1, 0, 0, 0, 1];
    const ch = Math.cosh(dx), sh = Math.sinh(dx);
    return [ch, 0, sh, 0, 1, 0, sh, 0, ch];
  };

  const middle = (k) => base[k] + (side[k] * cuff) * 0.5;
  const apart = Math.round((middle(0) - middle(1)) / cuff);
  const turnSet = new Set([0, 1, -1, 2, -2, apart - 1, apart, apart + 1, -(apart - 1), -apart, -(apart + 1)]);
  const T = new Map();
  for (const m of turnSet) T.set(m, boost(m * cuff));

  const rots = [];
  for (let k = 0; k < 2; k++) {
    const pl = pillows[k], sd = side[k];
    const n0 = sX.orders[2 * k], n1 = sX.orders[2 * k + 1];
    const h0 = pl.degenerate ? 0 : pl.hP, h1 = pl.degenerate ? 0 : pl.hQ;
    const centers = [];
    for (let m = -2; m <= 2; m++) {
      centers.push({ pt: G.point(sd * h0, base[k] + m * cuff), n: n0 });
      centers.push({ pt: G.point(sd * h1, base[k] + (m + 0.5) * cuff), n: n1 });
    }
    for (const { pt, n } of centers) {
      for (let r = 1; r < n; r++) {
        rots.push(kind === 'H' ? G.turn(pt, (TAU * r) / n) : G.turn(pt));
        if (kind === 'E') break;
      }
    }
  }

  const raw = [I3()];
  for (const [m, Tm] of T) if (m !== 0) raw.push(Tm);
  if (Sm && Array.isArray(Sm.jumps)) {
    for (const Jm of Sm.jumps) raw.push(mul(C.toChart, mul(Jm, C.fromChart)));
  }
  const T1 = T.get(1), Tm1 = T.get(-1);
  for (const R of rots) {
    raw.push(R, mul(T1, R), mul(Tm1, R), mul(R, T1), mul(R, Tm1));
  }

  // Deduplicate by exact action on two test points
  const p1 = G.point(0.31, 0.17), p2 = G.point(-0.23, 0.43);
  const ops = [], sigs = [];
  for (const M of raw) {
    const q1 = apply(M, p1), q2 = apply(M, p2);
    let dup = false;
    for (let i = 0; i < sigs.length; i++) {
      const [s1, s2] = sigs[i];
      if (Math.abs(q1[0] - s1[0]) + Math.abs(q1[1] - s1[1]) + Math.abs(q2[0] - s2[0]) + Math.abs(q2[1] - s2[1]) < 1e-7) {
        dup = true;
        break;
      }
    }
    if (!dup) { ops.push(M); sigs.push([q1, q2]); }
  }
  return ops;
}

/**
 * Create a sphere-to-universal-cover lifter for a canonical or smooth sphere model `Sm`.
 */
export function createSphereLifter(state, Sm) {
  const isCanon = !!Sm.canonical;
  const C = isCanon ? null : Sm.chart;
  const kind = isCanon ? Sm.kind : C.kind;
  const G = isCanon ? Sm.G : C.G;
  const meshIndex = indexSphereMesh(Sm);
  const seamOps = isCanon ? Sm.jumps : buildSeamOps(C, Sm);
  const coneUnits = Sm.cones.map((c) => ({ feature: c.feature, u: unit3(c.p) }));

  // Chart cone locations (legacy smoothOf fallback only)
  const local = C ? (k, th) => P.wrapSym(C.side[k] * (th - C.base[k]), C.cuff) : null;
  const chartCones = [];
  if (C) {
    for (let k = 0; k < 2; k++) {
      const pl = C.pillows[k], h0 = pl.degenerate ? 0 : pl.hP, h1 = pl.degenerate ? 0 : pl.hQ;
      chartCones.push({ feature: C.state.perm[2 * k], order: C.state.orders[2 * k], k, thl: 0, s: h0 });
      chartCones.push({ feature: C.state.perm[2 * k + 1], order: C.state.orders[2 * k + 1], k, thl: C.cuff * 0.5, s: h1 });
    }
  }

  /** Map a unit vector u on S^2 directly to { y, pair, t, k, border } using the exact sphere mesh. */
  function sphereToChartMeta(u) {
    const { t, a, b, c } = meshIndex.lookup(u);
    const cr = meshIndex.corners, o = 9 * t;
    const px = a * cr[o] + b * cr[o + 3] + c * cr[o + 6];
    const py = a * cr[o + 1] + b * cr[o + 4] + c * cr[o + 7];
    const pz = a * cr[o + 2] + b * cr[o + 5] + c * cr[o + 8];
    const pair = kind === 'H' ? G.norm([px, py, pz]) : [px / (pz || 1), py / (pz || 1), 1];
    if (isCanon) {
      return { y: pair, pair, t, k: meshIndex.triPillow[t], border: meshIndex.triBorder[t] };
    }
    const yRaw = apply(C.toChart, pair);
    const y = kind === 'H' ? G.norm(yRaw) : [yRaw[0] / (yRaw[2] || 1), yRaw[1] / (yRaw[2] || 1), 1];
    return { y, pair, t, k: meshIndex.triPillow[t], border: meshIndex.triBorder[t] };
  }

  function sphereToChart(u) { return sphereToChartMeta(u).y; }
  function sphereToPair(u) { return sphereToChartMeta(u).pair; }

  /** Minimum angular distance from unit vector u to any of the 4 cone points on S^2. */
  function minConeAngle(u) {
    let best = Math.PI;
    for (let i = 0; i < coneUnits.length; i++) {
      const a = ang3(u, coneUnits[i].u);
      if (a < best) best = a;
    }
    return best;
  }

  /** Nudge a point strictly sitting on a cone point off by 3e-4 rad so its lift direction is deterministic. */
  function avoidCone(u, refTangent = null) {
    for (let i = 0; i < coneUnits.length; i++) {
      const c = coneUnits[i].u;
      if (ang3(u, c) < 2.5e-4) {
        let perp = refTangent ? [
          c[1] * refTangent[2] - c[2] * refTangent[1],
          c[2] * refTangent[0] - c[0] * refTangent[2],
          c[0] * refTangent[1] - c[1] * refTangent[0],
        ] : null;
        if (!perp || Math.hypot(perp[0], perp[1], perp[2]) < 1e-9) {
          const ref = Math.abs(c[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
          perp = [c[1] * ref[2] - c[2] * ref[1], c[2] * ref[0] - c[0] * ref[2], c[0] * ref[1] - c[1] * ref[0]];
        }
        perp = unit3(perp);
        return unit3([c[0] + 3e-4 * perp[0], c[1] + 3e-4 * perp[1], c[2] + 3e-4 * perp[2]]);
      }
    }
    return u;
  }

  /** Adaptively refine a polyline on S^2 so step angles stay small everywhere, especially near cone points. */
  function refineOnSphere(rawPts, closed, { maxAngle = 0.065, coneRatio = 0.28, maxDepth = 8 } = {}) {
    if (!rawPts || rawPts.length < 2) return [];
    const n = rawPts.length;
    const out = [];
    const sub = (a, b, depth) => {
      const ang = ang3(a, b);
      if (depth < maxDepth && ang > 1e-4) {
        const mid = unit3([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
        const dc = minConeAngle(mid);
        if (ang > maxAngle || (dc > 5e-4 && ang > coneRatio * dc)) {
          sub(a, mid, depth + 1);
          sub(mid, b, depth + 1);
          return;
        }
      }
      out.push(avoidCone(b, [b[0] - a[0], b[1] - a[1], b[2] - a[2]]));
    };
    const p0 = avoidCone(unit3(rawPts[0]));
    out.push(p0);
    const segCount = closed ? n : n - 1;
    for (let i = 0; i < segCount; i++) {
      const a = i === 0 ? p0 : out[out.length - 1];
      const b = closed && i === segCount - 1 ? p0 : avoidCone(unit3(rawPts[i + 1]));
      sub(a, b, 0);
    }
    return out;
  }

  /** Find best seam transform h in seamOps minimizing G.dist(mPrev.y, h * mCurr.y). */
  function bestSeamStep(mPrev, mCurr) {
    const d0 = G.dist(mPrev.y, mCurr.y);
    if (!mPrev.border && !mCurr.border && mPrev.k === mCurr.k && d0 < 0.25) return { h: seamOps[0], d: d0 };
    let bestH = seamOps[0], bestD = d0;
    for (let i = 1; i < seamOps.length; i++) {
      const q = apply(seamOps[i], mCurr.y);
      const d = G.dist(mPrev.y, kind === 'H' ? G.norm(q) : q);
      if (d < bestD) { bestD = d; bestH = seamOps[i]; }
    }
    return { h: bestH, d: bestD };
  }

  /** Identify which cone feature 0..3 a fixed point belongs to. */
  function identifyConeFeature(fixedPt) {
    if (isCanon) {
      const s = Sm.place(fixedPt, [0, 0, 0]);
      if (!s) return -1;
      const u = unit3(s);
      let bestF = -1, bestD = Infinity;
      for (let i = 0; i < coneUnits.length; i++) {
        const d = ang3(u, coneUnits[i].u);
        if (d < bestD) { bestD = d; bestF = coneUnits[i].feature; }
      }
      return bestF;
    }
    const fd = C.fold(fixedPt);
    if (!fd) return -1;
    const p = kind === 'H' ? G.norm(apply(fd.M, fixedPt)) : apply(fd.M, fixedPt);
    const [s, th] = G.fermi(p);
    const k = fd.k, thl = ((local(k, th) % C.cuff) + C.cuff) % C.cuff;
    let bestF = -1, bestD = Infinity;
    for (const cc of chartCones) {
      if (cc.k !== k && !C.degenerate[cc.k]) continue;
      let dTh = Math.abs(thl - cc.thl);
      if (dTh > C.cuff * 0.5) dTh = C.cuff - dTh;
      const d = Math.hypot(Math.abs(s) - cc.s, dTh);
      if (d < bestD) { bestD = d; bestF = cc.feature; }
    }
    return bestF;
  }

  /** Classify the closed-curve monodromy matrix M. */
  function classifyMonodromy(M) {
    if (kind === 'E') {
      if (M[0] > 0) {
        const len = Math.hypot(M[2], M[5]);
        if (len < 1e-3) return { type: 'bubble', order: 1, feature: -1, length: 0 };
        return { type: 'wave', order: Infinity, feature: -1, length: len };
      }
      const fix = [M[2] * 0.5, M[5] * 0.5, 1];
      return { type: 'collar', order: 2, feature: identifyConeFeature(fix), length: 0 };
    }
    const errI = Math.abs(M[0] - 1) + Math.abs(M[4] - 1) + Math.abs(M[8] - 1) +
      Math.abs(M[1]) + Math.abs(M[2]) + Math.abs(M[3]) + Math.abs(M[5]) + Math.abs(M[6]) + Math.abs(M[7]);
    if (errI < 1e-3) return { type: 'bubble', order: 1, feature: -1, length: 0 };
    const tr = M[0] + M[4] + M[8];
    if (tr > 3 + 1e-4) {
      const len = Math.acosh(Math.max(1, (tr - 1) * 0.5));
      return { type: 'wave', order: Infinity, feature: -1, length: len };
    }
    const cosT = clamp((tr - 1) * 0.5, -1, 1);
    const ang = Math.acos(cosT);
    const order = ang > 1e-3 ? Math.max(2, Math.round(TAU / ang)) : 1;
    let fix = null;
    if (Math.abs(ang - Math.PI) < 0.05) {
      const cols = [
        [M[0] + 1, M[3], M[6]],
        [M[1], M[4] + 1, M[7]],
        [M[2], M[5], M[8] + 1],
      ];
      let best = cols[2], bestScore = -Infinity;
      for (const v of cols) {
        const sc = v[2] * v[2] - v[0] * v[0] - v[1] * v[1];
        if (sc > bestScore) { bestScore = sc; best = v; }
      }
      if (bestScore > 1e-12) {
        const sgn = best[2] < 0 ? -1 : 1;
        fix = G.norm([sgn * best[0], sgn * best[1], sgn * best[2]]);
      }
    } else {
      const r0 = [M[0] - 1, M[1], M[2]];
      const r1 = [M[3], M[4] - 1, M[5]];
      const r2 = [M[6], M[7], M[8] - 1];
      const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const cands = [cross(r0, r1), cross(r1, r2), cross(r2, r0)];
      let best = null, bestScore = -Infinity;
      for (const v of cands) {
        const sc = v[2] * v[2] - v[0] * v[0] - v[1] * v[1];
        if (sc > bestScore) { bestScore = sc; best = v; }
      }
      if (best && bestScore > 1e-18) {
        const sgn = best[2] < 0 ? -1 : 1;
        fix = G.norm([sgn * best[0], sgn * best[1], sgn * best[2]]);
      }
    }
    const feature = fix ? identifyConeFeature(fix) : -1;
    return { type: 'collar', order, feature, length: 0 };
  }

  /**
   * Lift a curve on the unit sphere S^2 to a continuous lifted arc in the engine's pair frame,
   * split into short rendering chunks for conformal width tapering.
   */
  function liftCurve(rawPts, closed = true, opts = {}) {
    const refined = refineOnSphere(rawPts, closed, opts);
    if (refined.length < 2) return null;

    const liftedChart = [];
    let g = I3();
    let uPrev = refined[0];
    let mPrev = sphereToChartMeta(uPrev);
    liftedChart.push(mPrev.y);

    const walkStep = (uA, mA, uB, mB, depth) => {
      const { h, d } = bestSeamStep(mA, mB);
      if (d > 0.28 && depth < 6 && ang3(uA, uB) > 5e-5) {
        const uM = avoidCone(unit3([uA[0] + uB[0], uA[1] + uB[1], uA[2] + uB[2]]), [uB[0] - uA[0], uB[1] - uA[1], uB[2] - uA[2]]);
        const mM = sphereToChartMeta(uM);
        walkStep(uA, mA, uM, mM, depth + 1);
        walkStep(uM, mM, uB, mB, depth + 1);
        return;
      }
      if (h !== seamOps[0]) g = mul3(g, h);
      const q = apply(g, mB.y);
      liftedChart.push(kind === 'H' ? G.norm(q) : [q[0] / (q[2] || 1), q[1] / (q[2] || 1), 1]);
    };

    for (let i = 1; i < refined.length; i++) {
      const uCurr = refined[i];
      const mCurr = sphereToChartMeta(uCurr);
      walkStep(uPrev, mPrev, uCurr, mCurr, 0);
      uPrev = uCurr;
      mPrev = mCurr;
    }

    const monodromy = closed ? classifyMonodromy(g) : { type: 'open', order: 0, feature: -1, length: 0 };

    const pairPts = isCanon ? liftedChart : liftedChart.map((Y) => {
      const p = apply(C.fromChart, Y);
      return kind === 'H' ? G.norm(p) : [p[0] / (p[2] || 1), p[1] / (p[2] || 1), 1];
    });

    const chunks = [];
    const maxChunkLen = kind === 'H' ? 0.42 : 0.65;
    const maxChunkPts = 14;
    let cur = [pairPts[0]], accLen = 0;
    for (let i = 1; i < pairPts.length; i++) {
      const prev = pairPts[i - 1], pt = pairPts[i];
      accLen += G.dist(prev, pt);
      cur.push(pt);
      if (accLen >= maxChunkLen || cur.length >= maxChunkPts || i === pairPts.length - 1) {
        chunks.push({ pts: cur, mid: cur[cur.length >> 1] });
        if (i < pairPts.length - 1) { cur = [pt]; accLen = 0; }
      }
    }

    const samples = [];
    const stride = Math.max(1, Math.floor(pairPts.length / 10));
    for (let i = 0; i < pairPts.length; i += stride) samples.push(pairPts[i]);
    if (pairPts.length > 1) samples.push(pairPts[pairPts.length - 1]);

    return { pairPts, chunks, samples, monodromy, closed, spherePts: refined };
  }

  return {
    kind,
    sphereToChart,
    sphereToPair,
    liftCurve,
  };
}

/**
 * Create a cached fundamental-group tile + cone-copy enumerator for a given state and extra curve samples.
 */
export function createGroupTiler(state, extraSamples = []) {
  const flat = state.orders.every((n) => n === 2);

  if (!flat) {
    const c = fourConeCentered(state.orders, state.L, state.tw, { commas: NO_COMMAS });
    const home = c.home.map(onH);
    const toDisc = (p) => [p[0] / (1 + p[2]), p[1] / (1 + p[2])];
    let samples = extraSamples;
    if (samples.length > 48) {
      const step = samples.length / 48, out = [];
      for (let i = 0; i < 48; i++) out.push(samples[Math.floor(i * step)]);
      samples = out;
    }

    let lastTiles = null, askedTiles = 0;
    function tiles(focus, radius) {
      const fo = onH(focus);
      if (lastTiles && Math.acosh(Math.max(1, lastTiles.focus[2] * fo[2] - lastTiles.focus[0] * fo[0] - lastTiles.focus[1] * fo[1])) + radius <= lastTiles.radius + 1e-9) {
        return lastTiles.list;
      }
      const R = Math.min(6.6, radius + (askedTiles++ ? 0.65 : 0.15));
      const list = tilesPSU(c.D, c.A, { focus: toDisc(fo), radius: R, max: 5200, ms: 350, extraSamples: samples });
      lastTiles = { focus: fo, radius: R, list };
      return list;
    }

    let lastCones = null;
    function coneCopies(focus, radius) {
      const fo = onH(focus);
      if (lastCones && Math.acosh(Math.max(1, lastCones.focus[2] * fo[2] - lastCones.focus[0] * fo[0] - lastCones.focus[1] * fo[1])) + radius <= lastCones.radius + 1e-9) {
        return lastCones.list;
      }
      const R = Math.min(6.6, radius + 0.35);
      const ts = tiles(fo, R);
      const F = slideTo0(fo), seen = new Map(), K = 2048, zMax = Math.cosh(R);
      const list = [];
      for (let ti = 0; ti < ts.length; ti++) {
        const M = ts[ti].M, FM = mul3(F, M);
        for (let s = 0; s < 4; s++) {
          const q = apply(FM, home[s]), z = Math.sqrt(1 + q[0] * q[0] + q[1] * q[1]);
          if (z > zMax) continue;
          const k = 1 / (1 + z), x = q[0] * k, y = q[1] * k;
          const gx = Math.round(x * K), gy = Math.round(y * K), tol = 0.25 / K;
          let dup = false;
          for (let a = -1; a <= 1 && !dup; a++) {
            for (let b = -1; b <= 1 && !dup; b++) {
              const cell = seen.get(s * 1e8 + (gx + a + 5000) * 10000 + (gy + b + 5000));
              if (cell) for (let w = 0; w < cell.length; w++) {
                if (Math.abs(cell[w][0] - x) < tol && Math.abs(cell[w][1] - y) < tol) { dup = true; break; }
              }
            }
          }
          if (dup) continue;
          const key = s * 1e8 + (gx + 5000) * 10000 + (gy + 5000), cell = seen.get(key);
          if (cell) cell.push([x, y]); else seen.set(key, [[x, y]]);
          list.push({ f: state.perm[s], p: onH(apply(M, home[s])) });
        }
      }
      lastCones = { focus: fo, radius: R, list };
      return list;
    }

    return { kind: 'H', tiles, coneCopies, homeByFeature: [0, 1, 2, 3].map((f) => home[state.perm.indexOf(f)]) };
  }

  // ---- 2222 (Euclidean plane) ----
  const K = layout(state);
  const home = [K.X(0), K.X(1), K.Y(0), K.Y(1)];
  const A0 = home[0];
  const a = [home[1][0] - A0[0], home[1][1] - A0[1]];
  const b = [home[2][0] - A0[0], home[2][1] - A0[1]];
  const a2 = [2 * a[0], 2 * a[1]], b2 = [2 * b[0], 2 * b[1]];
  const area = Math.abs(a[0] * b[1] - a[1] * b[0]);
  const area2 = 4 * area;
  const la = Math.hypot(a[0], a[1]), lb = Math.hypot(b[0], b[1]);
  const det = a[0] * b[1] - a[1] * b[0], det2 = 4 * det;
  const slotOf = (i, j) => (j & 1 ? 2 : 0) + (i & 1 ? 1 : 0);

  let far = Math.max(la, lb) * 1.5;
  for (let i = 0; i < extraSamples.length; i++) {
    far = Math.max(far, Math.hypot(extraSamples[i][0] - A0[0], extraSamples[i][1] - A0[1]));
  }

  function tiles(focus, radius) {
    const list = [];
    const R = radius + far + 0.15;
    const u0 = ((focus[0] - A0[0]) * b2[1] - (focus[1] - A0[1]) * b2[0]) / det2;
    const v0 = (a2[0] * (focus[1] - A0[1]) - a2[1] * (focus[0] - A0[0])) / det2;
    const du = (R * 2 * lb) / area2 + 1.5, dv = (R * 2 * la) / area2 + 1.5;
    for (let i = Math.floor(u0 - du); i <= Math.ceil(u0 + du); i++) {
      for (let j = Math.floor(v0 - dv); j <= Math.ceil(v0 + dv); j++) {
        const tx = i * a2[0] + j * b2[0], ty = i * a2[1] + j * b2[1];
        const cx = A0[0] + tx, cy = A0[1] + ty;
        if (Math.hypot(cx - focus[0], cy - focus[1]) > R + 0.5 * (la + lb)) continue;
        list.push({ M: [1, 0, tx, 0, 1, ty, 0, 0, 1] });
        list.push({ M: [-1, 0, 2 * A0[0] + tx, 0, -1, 2 * A0[1] + ty, 0, 0, 1] });
      }
    }
    return list;
  }

  function coneCopies(focus, radius) {
    const list = [];
    const u0 = ((focus[0] - A0[0]) * b[1] - (focus[1] - A0[1]) * b[0]) / det;
    const v0 = (a[0] * (focus[1] - A0[1]) - a[1] * (focus[0] - A0[0])) / det;
    const du = (radius * lb) / area + 1.5, dv = (radius * la) / area + 1.5;
    for (let i = Math.floor(u0 - du); i <= Math.ceil(u0 + du); i++) {
      for (let j = Math.floor(v0 - dv); j <= Math.ceil(v0 + dv); j++) {
        const x = A0[0] + i * a[0] + j * b[0], y = A0[1] + i * a[1] + j * b[1];
        if (Math.hypot(x - focus[0], y - focus[1]) > radius) continue;
        list.push({ f: state.perm[slotOf(i, j)], p: [x, y, 1] });
      }
    }
    return list;
  }

  return { kind: 'E', tiles, coneCopies, homeByFeature: [0, 1, 2, 3].map((f) => home[state.perm.indexOf(f)]) };
}
