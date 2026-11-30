// sphere-lift.js — exact inverse of smooth.js (round sphere S^2 -> orbifold -> universal cover H^2 / E^2),
// adaptive curve lifting with monodromy classification, and fundamental-group tiling for the Poincaré disk / plane.
// Pure math: no DOM.

import { smoothOf } from '../../pqrs-pillows/src/smooth.js';
import * as P from '../../pqrs-pillows/src/pillow.js';
import { layout } from '../../pqrs-pillows/src/flips.js';
import { fourConeCentered } from '../../two-features-two-handles/src/handles.js';
import { tilesPSU } from '../../two-features-two-handles/src/pattern-ext.js';
import { mul, apply } from '../../classification-of-surfaces/src/sym/geom.js';

const TAU = 2 * Math.PI;
const SLIT = 1; // matches smooth.js SLIT
const NO_COMMAS = [null, null, null, null];
const GRID = 32; // spatial lookup buckets per axis in [-1.02, 1.02]^2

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
 * Call smoothOf while also exposing the two cached Tutte/Floater discs (from `memo`) so we can invert the map cleanly.
 */
export function smoothWithDiscs(state, card, { radius = 1, memo = {} } = {}) {
  const Sm = smoothOf(state, card, { radius, memo });
  const discs = [0, 1].map((k) => (!Sm.degenerate[k] && memo[k] && memo[k].disc ? memo[k].disc : null));
  return { ...Sm, discs };
}

/**
 * Build (and cache on `disc`) a 32x32 spatial bucket index over the 2 * A * J Tutte triangles of a pillow's unit disc.
 * Lookup maps any (x, y) in the unit disc back to exact unwrapped strip coordinates { fi, fj } in [0, A] x [0, J].
 */
function indexDisc(disc) {
  if (disc.__liftIndex) return disc.__liftIndex;
  const A = disc.roof.length;
  const J = Math.round(disc.re.length / A) - 1;
  const nTri = 2 * A * J;
  // Flat typed arrays for fast barycentric tests
  const ax = new Float64Array(nTri), ay = new Float64Array(nTri);
  const bx = new Float64Array(nTri), by = new Float64Array(nTri);
  const cx = new Float64Array(nTri), cy = new Float64Array(nTri);
  const invD = new Float64Array(nTri);
  const ia = new Uint16Array(nTri), ja = new Uint8Array(nTri);
  const ib = new Uint16Array(nTri), jb = new Uint8Array(nTri);
  const ic = new Uint16Array(nTri), jc = new Uint8Array(nTri);
  const buckets = Array.from({ length: GRID * GRID }, () => []);
  const lo = -1.02, span = 2.04, scale = GRID / span;
  const bOf = (v) => clamp(Math.floor((v - lo) * scale), 0, GRID - 1);

  let t = 0;
  const pushTri = (i0, j0, i1, j1, i2, j2) => {
    const v0 = disc.id(i0, j0), v1 = disc.id(i1, j1), v2 = disc.id(i2, j2);
    const x0 = disc.re[v0], y0 = disc.im[v0];
    const x1 = disc.re[v1], y1 = disc.im[v1];
    const x2 = disc.re[v2], y2 = disc.im[v2];
    const det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    ax[t] = x0; ay[t] = y0; bx[t] = x1; by[t] = y1; cx[t] = x2; cy[t] = y2;
    invD[t] = Math.abs(det) > 1e-18 ? 1 / det : 0;
    ia[t] = i0; ja[t] = j0; ib[t] = i1; jb[t] = j1; ic[t] = i2; jc[t] = j2;
    const xMin = bOf(Math.min(x0, x1, x2)), xMax = bOf(Math.max(x0, x1, x2));
    const yMin = bOf(Math.min(y0, y1, y2)), yMax = bOf(Math.max(y0, y1, y2));
    for (let gy = yMin; gy <= yMax; gy++) {
      for (let gx = xMin; gx <= xMax; gx++) buckets[gy * GRID + gx].push(t);
    }
    t++;
  };

  for (let j = 0; j < J; j++) {
    for (let i = 0; i < A; i++) {
      const quarter = Math.floor((4 * i) / A);
      if (quarter === 0 || quarter === 2) {
        pushTri(i, j, i + 1, j, i, j + 1);
        pushTri(i + 1, j, i + 1, j + 1, i, j + 1);
      } else {
        pushTri(i, j, i + 1, j, i + 1, j + 1);
        pushTri(i, j, i + 1, j + 1, i, j + 1);
      }
    }
  }

  function lookup(x, y) {
    // Keep strictly inside the unit disc so edge points hit the boundary ring cleanly
    const r = Math.hypot(x, y);
    if (r > 1) { x /= r; y /= r; }
    const gx = bOf(x), gy = bOf(y);
    let bestT = -1, bestMin = -Infinity, bestU = 0, bestV = 0, bestW = 1;

    const testBucket = (list) => {
      for (let k = 0; k < list.length; k++) {
        const idx = list[k], id = invD[idx];
        if (!id) continue;
        const dx = x - ax[idx], dy = y - ay[idx];
        const e1x = bx[idx] - ax[idx], e1y = by[idx] - ay[idx];
        const e2x = cx[idx] - ax[idx], e2y = cy[idx] - ay[idx];
        const u = (dx * e2y - dy * e2x) * id;
        const v = (e1x * dy - e1y * dx) * id;
        const w = 1 - u - v;
        const mn = Math.min(u, v, w);
        if (mn >= -1e-6) {
          return {
            fi: w * ia[idx] + u * ib[idx] + v * ic[idx],
            fj: w * ja[idx] + u * jb[idx] + v * jc[idx],
          };
        }
        if (mn > bestMin) { bestMin = mn; bestT = idx; bestU = u; bestV = v; bestW = w; }
      }
      return null;
    };

    const hit = testBucket(buckets[gy * GRID + gx]);
    if (hit) return hit;

    // Tiny sliver outside the inscribed 96-gon chord (up to 5e-4): scan 3x3 neighbor buckets
    for (let dy = -1; dy <= 1; dy++) {
      const ny = gy + dy;
      if (ny < 0 || ny >= GRID) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const nx = gx + dx;
        if ((dx === 0 && dy === 0) || nx < 0 || nx >= GRID) continue;
        const h2 = testBucket(buckets[ny * GRID + nx]);
        if (h2) return h2;
      }
    }

    // Clamp onto the closest boundary triangle
    if (bestT >= 0) {
      let u = Math.max(0, bestU), v = Math.max(0, bestV), w = Math.max(0, bestW);
      const s = u + v + w || 1;
      u /= s; v /= s; w /= s;
      return {
        fi: w * ia[bestT] + u * ib[bestT] + v * ic[bestT],
        fj: w * ja[bestT] + u * jb[bestT] + v * jc[bestT],
      };
    }
    // Ultimate fallback (should never happen): angle along loop
    const ang = ((Math.atan2(y, x) / TAU) % 1 + 1) % 1;
    return { fi: ang * A, fj: (1 - clamp(r, 0, 1)) * J };
  }

  const idxObj = { A, J, lookup };
  disc.__liftIndex = idxObj;
  return idxObj;
}

/**
 * Build the exact small set of seam deck-transformations in the loop's chart C (cached per chart).
 * Every matrix is an exact orientation-preserving element of the orbifold fundamental group in C's coordinates.
 */
function buildSeamOps(C) {
  const { kind, G, cuff, pillows, base, side, state: sX } = C;
  const boost = (dx) => {
    if (kind === 'E') return [1, 0, dx, 0, 1, 0, 0, 0, 1];
    const ch = Math.cosh(dx), sh = Math.sinh(dx);
    return [ch, 0, sh, 0, 1, 0, sh, 0, ch];
  };
  const normM = (M) => M; // matrices are composed of at most 2 exact factors, no drift

  const T = new Map();
  for (const m of [-2, -1, 0, 1, 2]) T.set(m, boost(m * cuff));

  const rots = [];
  for (let k = 0; k < 2; k++) {
    const pl = pillows[k], sd = side[k];
    const n0 = sX.orders[2 * k], n1 = sX.orders[2 * k + 1];
    const h0 = pl.degenerate ? 0 : pl.hP, h1 = pl.degenerate ? 0 : pl.hQ;
    // Include all periodic copies of both cone points spanning [-2, +2] periods of the loop
    // so both hemispheres' strips and degenerate (2,2) slit crossings are direct 1-step generators.
    const centers = [];
    for (let m = -2; m <= 2; m++) {
      centers.push({ pt: G.point(sd * h0, base[k] + m * cuff), n: n0 });
      centers.push({ pt: G.point(sd * h1, base[k] + (m + 0.5) * cuff), n: n1 });
    }
    for (const { pt, n } of centers) {
      for (let r = 1; r < n; r++) {
        rots.push(kind === 'H' ? G.turn(pt, (TAU * r) / n) : G.turn(pt));
        if (kind === 'E') break; // order 2 only has one non-trivial turn
      }
    }
  }

  // Combine: I, translations T_{-2..2}, cone rotations R, and one-step products T_{\pm 1} * R, R * T_{\pm 1}
  const raw = [I3(), T.get(1), T.get(-1), T.get(2), T.get(-2)];
  for (const R of rots) {
    raw.push(R);
    raw.push(normM(mul(T.get(1), R)));
    raw.push(normM(mul(T.get(-1), R)));
    raw.push(normM(mul(R, T.get(1))));
    raw.push(normM(mul(R, T.get(-1))));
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
 * Create a sphere-to-universal-cover lifter for a smooth sphere model `Sm` (returned by `smoothWithDiscs`).
 */
export function createSphereLifter(state, Sm) {
  const C = Sm.chart;
  const { kind, G, cuff, pillows, base, side, degenerate, state: sX } = C;
  const indices = Sm.discs.map((d) => (d ? indexDisc(d) : null));
  const seamOps = buildSeamOps(C);
  const lonOf = (th) => (TAU * th) / cuff;
  const local = (k, th) => P.wrapSym(side[k] * (th - base[k]), cuff);
  const coneUnits = Sm.cones.map((c) => ({ feature: c.feature, u: unit3(c.p) }));

  // Cone point locations in chart coordinates (for identifying elliptic monodromy centers)
  const chartCones = [];
  for (let k = 0; k < 2; k++) {
    const pl = pillows[k], sd = side[k];
    const h0 = pl.degenerate ? 0 : pl.hP, h1 = pl.degenerate ? 0 : pl.hQ;
    chartCones.push({ feature: sX.perm[2 * k], order: sX.orders[2 * k], k, thl: 0, s: h0 });
    chartCones.push({ feature: sX.perm[2 * k + 1], order: sX.orders[2 * k + 1], k, thl: cuff * 0.5, s: h1 });
  }

  /** Invert a unit vector u on S^2 into { k, x, y } in pillow k's unit disc. */
  function sphereToDisc(u) {
    if (!degenerate[0] && !degenerate[1]) {
      const k = u[2] < 0 ? 0 : 1, sk = side[k];
      const denom = Math.max(1e-12, 1 + sk * u[2]);
      const rx = u[0] / denom, ry = u[1] / denom;
      const lon = lonOf(base[k]), c = Math.cos(lon), s = Math.sin(lon);
      return { k, x: c * rx + s * ry, y: sk * (-s * rx + c * ry) };
    }
    // One pillow is degenerate (a pair of 2s on the loop): the other pillow k covers the whole sphere via Joukowsky
    const o = degenerate[0] ? 0 : 1, k = 1 - o, so = side[o];
    const denom = 1 + so * u[2];
    if (denom < 1e-13) return { k, x: 0, y: 0 };
    const ux = u[0] / denom, uy = u[1] / denom;
    const lon = lonOf(base[o]), c = Math.cos(lon), s = Math.sin(lon);
    const wx = (c * ux + s * uy) / SLIT;
    const wy = ((-s * ux + c * uy) / SLIT) * so;
    // Solve z^2 - 2 w z + 1 = 0, pick root with |z| <= 1
    const ar = wx * wx - wy * wy - 1, ai = 2 * wx * wy;
    const r = Math.hypot(ar, ai);
    const sr = Math.sqrt(Math.max(0, 0.5 * (r + ar)));
    const si = (ai < 0 ? -1 : 1) * Math.sqrt(Math.max(0, 0.5 * (r - ar)));
    const z1x = wx - sr, z1y = wy - si, m1 = z1x * z1x + z1y * z1y;
    const z2x = wx + sr, z2y = wy + si, m2 = z2x * z2x + z2y * z2y;
    const zx = m2 < m1 ? z2x : z1x, zy = m2 < m1 ? z2y : z1y;
    const fold = (TAU * local(k, base[o])) / cuff, cf = Math.cos(fold), sf = Math.sin(fold);
    return { k, x: zx * cf - zy * sf, y: zx * sf + zy * cf };
  }

  /** Map a unit vector u on S^2 directly to { y, k, fi, fj, A, J } in the loop's chart C. */
  function sphereToChartMeta(u) {
    const { k, x, y } = sphereToDisc(u);
    const idx = indices[k];
    if (!idx) return { y: G.point(0, base[k]), k, fi: 0, fj: 0, A: 1, J: 1 };
    const { fi, fj } = idx.lookup(x, y);
    const thl = (cuff * fi) / idx.A;
    const t = clamp(fj / idx.J, 0, 1);
    const roof = pillows[k].roofAt(Math.abs(P.wrapSym(thl, cuff)));
    const s = t * roof;
    return { y: G.point(side[k] * s, base[k] + side[k] * thl), k, fi, fj, A: idx.A, J: idx.J };
  }

  /** Map a unit vector u on S^2 directly to a point Y in the loop's chart C. */
  function sphereToChart(u) {
    return sphereToChartMeta(u).y;
  }

  /** Map a unit vector u on S^2 to a point in the engine's pair frame (one lift). */
  function sphereToPair(u) {
    const Y = sphereToChart(u);
    const p = apply(C.fromChart, Y);
    return kind === 'H' ? G.norm(p) : [p[0] / (p[2] || 1), p[1] / (p[2] || 1), 1];
  }

  /** Minimum angular distance from unit vector u to any of the 4 cone points on S^2. */
  function minConeAngle(u) {
    let best = Math.PI;
    for (let i = 0; i < coneUnits.length; i++) {
      const a = ang3(u, coneUnits[i].u);
      if (a < best) best = a;
    }
    return best;
  }

  /** Nudge a point strictly sitting on a cone point off by 2e-4 rad so its chart lift is well-defined. */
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

  /** True when both chart samples lie strictly inside the same pillow strip, clear of equator, seal, and meridian seam. */
  function strictlyInterior(a, b) {
    if (a.k !== b.k) return false;
    const jLo = 0.08 * a.J, jHi = 0.92 * a.J;
    if (a.fj <= jLo || b.fj <= jLo || a.fj >= jHi || b.fj >= jHi) return false;
    const dFi = Math.abs(a.fi - b.fi);
    return dFi < 0.2 * a.A && a.fi > 1.5 && b.fi > 1.5 && a.fi < a.A - 1.5 && b.fi < b.A - 1.5;
  }

  /** Find best seam transform h in seamOps minimizing G.dist(mPrev.y, h * mCurr.y). */
  function bestSeamStep(mPrev, mCurr) {
    const d0 = G.dist(mPrev.y, mCurr.y);
    if (strictlyInterior(mPrev, mCurr) && d0 < 0.25) return { h: seamOps[0], d: d0 };
    let bestH = seamOps[0], bestD = d0;
    for (let i = 1; i < seamOps.length; i++) {
      const q = apply(seamOps[i], mCurr.y);
      const d = G.dist(mPrev.y, kind === 'H' ? G.norm(q) : q);
      if (d < bestD) { bestD = d; bestH = seamOps[i]; }
    }
    return { h: bestH, d: bestD };
  }

  /** Identify which cone feature 0..3 a chart fixed point belongs to. */
  function identifyConeFeature(fixedChart) {
    const fd = C.fold(fixedChart);
    if (!fd) return -1;
    const p = kind === 'H' ? G.norm(apply(fd.M, fixedChart)) : apply(fd.M, fixedChart);
    const [s, th] = G.fermi(p);
    const k = fd.k, thl = ((local(k, th) % cuff) + cuff) % cuff;
    let bestF = -1, bestD = Infinity;
    for (const cc of chartCones) {
      if (cc.k !== k && !degenerate[cc.k]) continue;
      let dTh = Math.abs(thl - cc.thl);
      if (dTh > cuff * 0.5) dTh = cuff - dTh;
      const d = Math.hypot(Math.abs(s) - cc.s, dTh);
      if (d < bestD) { bestD = d; bestF = cc.feature; }
    }
    return bestF;
  }

  /** Classify the closed-curve monodromy matrix M (in loop chart coordinates). */
  function classifyMonodromy(M) {
    if (kind === 'E') {
      if (M[0] > 0) {
        const len = Math.hypot(M[2], M[5]);
        if (len < 1e-3) return { type: 'bubble', order: 1, feature: -1, length: 0 };
        return { type: 'wave', order: Infinity, feature: -1, length: len };
      }
      // 180-degree rotation: fixed point is (M[2]/2, M[5]/2, 1)
      const fix = [M[2] * 0.5, M[5] * 0.5, 1];
      return { type: 'collar', order: 2, feature: identifyConeFeature(fix), length: 0 };
    }
    // SO+(2, 1): trace = 1 + 2 cos(theta) (elliptic) or 1 + 2 cosh(L) (hyperbolic)
    const errI = Math.abs(M[0] - 1) + Math.abs(M[4] - 1) + Math.abs(M[8] - 1) +
      Math.abs(M[1]) + Math.abs(M[2]) + Math.abs(M[3]) + Math.abs(M[5]) + Math.abs(M[6]) + Math.abs(M[7]);
    if (errI < 1e-3) return { type: 'bubble', order: 1, feature: -1, length: 0 };
    const tr = M[0] + M[4] + M[8];
    if (tr > 3 + 1e-4) {
      const len = Math.acosh(Math.max(1, (tr - 1) * 0.5));
      return { type: 'wave', order: Infinity, feature: -1, length: len };
    }
    // Elliptic rotation: extract angle and fixed point (axis of rotation in R^{2,1})
    const cosT = clamp((tr - 1) * 0.5, -1, 1);
    const ang = Math.acos(cosT);
    const order = ang > 1e-3 ? Math.max(2, Math.round(TAU / ang)) : 1;
    // Fixed point in hyperboloid: for an SO(2,1) elliptic rotation, M - I has a 1D timelike kernel
    // Find it from the cross product of two rows of M - I (or for angle pi, symmetric part M + I)
    let fix = null;
    if (Math.abs(ang - Math.PI) < 0.05) {
      // Order 2: M + I has rank 1; column with largest norm is proportional to the timelike eigenvector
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
      // Lorentz antisymmetric part: (M - J M^T J) gives the exact rotation axis!
      // For SO(2,1) with metric diag(1,1,-1): v = [M[5]+M[7], -(M[2]+M[6]), M[3]-M[1]]... let's use exact row cross products of (M - I)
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
   * Lift a curve on the unit sphere S^2 (`rawPts`: array of [x,y,z] unit vectors) to a continuous lifted arc
   * in the engine's pair frame, split into short rendering chunks for conformal width tapering.
   */
  function liftCurve(rawPts, closed = true, opts = {}) {
    const refined = refineOnSphere(rawPts, closed, opts);
    if (refined.length < 2) return null;

    const liftedChart = [];
    let g = I3();
    let uPrev = refined[0];
    let mPrev = sphereToChartMeta(uPrev);
    liftedChart.push(mPrev.y);

    // Push a segment from (uA, mA) to (uB, mB), adaptively bisecting if the lifted jump is too big (thin pillows!)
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

    // Convert lifted chart points to the engine's pair frame
    const pairPts = liftedChart.map((Y) => {
      const p = apply(C.fromChart, Y);
      return kind === 'H' ? G.norm(p) : [p[0] / (p[2] || 1), p[1] / (p[2] || 1), 1];
    });

    // Split into short overlapping chunks (max ~0.42 hyperbolic/Euclidean units or 14 points) so Poincaré width tapers smoothly
    const chunks = [];
    const maxChunkLen = kind === 'H' ? 0.42 : 0.65;
    const maxChunkPts = 14;
    let cur = [pairPts[0]], accLen = 0;
    for (let i = 1; i < pairPts.length; i++) {
      const prev = pairPts[i - 1], pt = pairPts[i];
      accLen += G.dist(prev, pt);
      cur.push(pt);
      if (accLen >= maxChunkLen || cur.length >= maxChunkPts || i === pairPts.length - 1) {
        const mid = cur[cur.length >> 1];
        chunks.push({ pts: cur, mid });
        if (i < pairPts.length - 1) { cur = [pt]; accLen = 0; }
      }
    }

    // Representative sample points along the lifted curve for tile-enumeration visibility bounds
    const samples = [];
    const stride = Math.max(1, Math.floor(pairPts.length / 10));
    for (let i = 0; i < pairPts.length; i += stride) samples.push(pairPts[i]);
    if (pairPts.length > 1) samples.push(pairPts[pairPts.length - 1]);

    return { pairPts, chunks, samples, monodromy, closed, spherePts: refined };
  }

  return {
    kind,
    sphereToDisc,
    sphereToChart,
    sphereToPair,
    liftCurve,
  };
}

/**
 * Create a cached fundamental-group tile + cone-copy enumerator for a given state and extra curve samples.
 * Used by ribbon-layer.js to tile any lifted curves across the visible Poincaré disk (H) or plane (E).
 */
export function createGroupTiler(state, extraSamples = []) {
  const flat = state.orders.every((n) => n === 2);

  if (!flat) {
    const c = fourConeCentered(state.orders, state.L, state.tw, { commas: NO_COMMAS });
    const home = c.home.map(onH);
    const toDisc = (p) => [p[0] / (1 + p[2]), p[1] / (1 + p[2])];
    // Thin extraSamples to at most 48 points so tilesPSU stays blazing fast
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

  // Reach of lifted curves from A0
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
        // s = +1 (translation)
        list.push({ M: [1, 0, tx, 0, 1, ty, 0, 0, 1] });
        // s = -1 (180-deg turn about A0 + translation)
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
