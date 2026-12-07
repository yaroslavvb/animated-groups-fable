// fluid-domain.js — exact Dirichlet fundamental domains, Float64 point folding, picture-to-domain frame
// transport, hyperbolic tangent-vector pushforward, and symmetric multi-copy splat packet generation
// for the Fluid print across all hyperbolic orbifolds and flat 2222. Pure ES module (zero DOM/WebGL).

import { I3, ORIGIN, mdot, unitPt, mul, mulInto, apply, inv, det, toDisc, fromDisc, toOrigin, dist, tidy, horo } from './hyp.js';
import { geometry, tilesWithin, TileSet, areaOf, inCollar, keyOf, cusped, tx } from './tree.js';

/** Zero-allocation tidy(M) matching hyp.js tidy(M) rounding bit-for-bit. */
function tidyExactInto(out, M) {
  const m0 = M[0], m1 = M[1], m2 = M[2], m3 = M[3], m4 = M[4], m5 = M[5], m6 = M[6], m7 = M[7], m8 = M[8];
  const pq = -(m2 * m2 + m5 * m5 - m8 * m8);
  const pk = (m8 < 0 ? -1 : 1) / Math.sqrt(pq > 1e-300 ? pq : 1e-300);
  const p0 = m2 * pk, p1 = m5 * pk, p2 = m8 * pk;
  const c = m0 * p0 + m3 * p1 - m6 * p2;
  let t0 = m0 + c * p0, t1 = m3 + c * p1, t2 = m6 + c * p2;
  const tq = t0 * t0 + t1 * t1 - t2 * t2;
  const tk = 1 / Math.sqrt(tq > 1e-300 ? tq : 1e-300);
  t0 *= tk; t1 *= tk; t2 *= tk;
  let n0 = p1 * t2 - p2 * t1, n1 = p2 * t0 - p0 * t2, n2 = -(p0 * t1 - p1 * t0);
  const d = m0 * (m4 * m8 - m5 * m7) - m1 * (m3 * m8 - m5 * m6) + m2 * (m3 * m7 - m4 * m6);
  if (d < 0) { n0 = -n0; n1 = -n1; n2 = -n2; }
  out[0] = t0; out[1] = n0; out[2] = p0;
  out[3] = t1; out[4] = n1; out[5] = p1;
  out[6] = t2; out[7] = n2; out[8] = p2;
  return out;
}
import { sigText } from './model.js';
import { AREA, modelOf } from './flat.js';
import { modelOfEuclid, ROSETTE_FLUID_MAX, ROSETTE_CELL, ROSETTE_VIEW } from './euclidean.js';

/**
 * A rosette (n•, ∗n•; euclidean.js) in the fluid. The group keeps one point and has no translation, so its fluid has
 * no torus to live on: it lives on one square, the kept point in its middle, and the engine lets it run out before
 * the square's edge (fluid-gl.js, uRosette): what flows off is gone, as on a plane that has no end.
 *   ROSETTE_RIM   where the fluid ends, as a part of the square's half side (the ink thins out from ROSETTE_FADE of it)
 *   ROSETTE_SYMS  the engine carries twelve symmetries at most: n• up to 12•, ∗n• up to ∗6•. Beyond, no fluid.
 * The ink thins from as far as the page holds a rosette's plane (euclidean.js, ROSETTE_VIEW: 0.9 of the half side),
 * and the picture is kept inside that: it holds no thinning and no end, a plane and no disc (his note of Sat 5 Dec
 * 2026, 17:03). They were 0.94 and 0.55, inside a picture that showed the whole pool.
 */
export const ROSETTE_RIM = 0.96;
export const ROSETTE_FADE = ROSETTE_VIEW / (0.5 * ROSETTE_CELL);
export const ROSETTE_SYMS = ROSETTE_FLUID_MAX;
import * as sphereMod from './sphere.js';
import { PEIRCE_TILE, PEIRCE_PERIOD, sphereScaleAt } from './sphere-chart.js';
import { buildPlaneLattice } from '../../two-features-two-handles/src/motion-60hz.js';
import { scaleAt as chartScaleAt } from './chart.js';
import { computeBrushNormalization } from './fluid-quality.js';
import { euclidScaleAt, EUCLID_RING_COPIES } from './euclid-chart.js';

export const MAX_FLUID_WALLS = 48;
export const MAX_SPLAT_COPIES = 12;
export const MAX_FLUID_CUSPS = 4;

const REACHES = [5.4, 6.8, 8.2];
const Z_FAR = Math.cosh(14);
const NUDGE_X = 0.137;
const NUDGE_Y = 0.059;
const NUDGE_FLAT_Y = 0.15;
const MAX_SPEED = 14;
const SQRT3 = Math.sqrt(3);
const FLIP_X = [-1, 0, 0, 0, 1, 0, 0, 0, 1];
const FLIP_Y = [1, 0, 0, 0, -1, 0, 0, 0, 1];
const FRIEZE_STRIP_SCALE = 0.75;

const invE = (M) => {
  const a = M[0], b = M[1], tx0 = M[2], c = M[3], d = M[4], ty0 = M[5];
  return [a, c, -(a * tx0 + c * ty0), b, d, -(b * tx0 + d * ty0), 0, 0, 1];
};

const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm3 = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const sdist = (a, b) => 2 * Math.asin(Math.min(1, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 2));
const det3 = (M) =>
  M[0] * (M[4] * M[8] - M[5] * M[7]) -
  M[1] * (M[3] * M[8] - M[5] * M[6]) +
  M[2] * (M[3] * M[7] - M[4] * M[6]);
const transpose3 = (M) => [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]];
const wrap01Tol = (x) => {
  const r = x - Math.floor(x);
  return r < 1e-10 || r > 1 - 1e-10 ? 0 : r;
};

const mirrorsOf = (st) =>
  Array.from({ length: st.B || 0 }, (_, k) =>
    ((st.crowns || [])[k] ? st.crowns[k].corners.map((j) => st.corners[j]) : [])
  );

const wrap01 = (x) => {
  const r = x - Math.floor(x);
  return r >= 1 || r < 0 ? 0 : r;
};

function clampSpeed(vx, vy, maxSpd = MAX_SPEED) {
  const s = Math.hypot(vx, vy);
  if (!(s > maxSpd)) return [vx, vy];
  const k = maxSpd / s;
  return [vx * k, vy * k];
}

function safeFromDisc(x, y) {
  const r2 = x * x + y * y;
  if (r2 >= 1 - 1e-9) {
    const k = Math.sqrt((1 - 1e-9) / r2);
    return fromDisc(x * k, y * k);
  }
  return fromDisc(x, y);
}

/**
 * Maximum O(2,1) orthogonality error `||g^T J g - J||_inf` across all 6 symmetric entries.
 */
function o21Err(g) {
  const c00 = g[0] * g[0] + g[3] * g[3] - g[6] * g[6] - 1;
  const c11 = g[1] * g[1] + g[4] * g[4] - g[7] * g[7] - 1;
  const c22 = g[2] * g[2] + g[5] * g[5] - g[8] * g[8] + 1;
  const c01 = g[0] * g[1] + g[3] * g[4] - g[6] * g[7];
  const c02 = g[0] * g[2] + g[3] * g[5] - g[6] * g[8];
  const c12 = g[1] * g[2] + g[4] * g[5] - g[7] * g[8];
  return Math.max(
    Math.abs(c00),
    Math.abs(c11),
    Math.abs(c22),
    Math.abs(c01),
    Math.abs(c02),
    Math.abs(c12),
  );
}

/**
 * Minimum squared Euclidean distance from the origin to Klein segment `a..b`.
 */
function segMinR2(a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  if (l2 < 1e-24) return a[0] * a[0] + a[1] * a[1];
  const t = Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / l2));
  const px = a[0] + t * dx;
  const py = a[1] + t * dy;
  return px * px + py * py;
}

/**
 * Deduplicating hash table of hyperboloid points with orientation parity (`flip`)
 * using exact hyperbolic distance `-mdot(u, v) <= cosh(tolHyp)`.
 * Flat open-addressing typed-array hash table with generation-counter O(1) reset.
 */
function seenHash(ix, iy, fl) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(fl, 1597334677)) | 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b | 0);
  h ^= h >>> 13;
  return h;
}

class Seen {
  constructor(tolHyp = 1e-3, initialCap = 256) {
    let cap = 64;
    while (cap < initialCap) cap <<= 1;
    this.cap = cap;
    this.mask = cap - 1;
    this.limit = (cap * 0.625) | 0;
    this.gen = 1;
    this.n = 0;
    this.slotGen = new Int32Array(cap);
    this.slotIx = new Int32Array(cap);
    this.slotIy = new Int32Array(cap);
    this.slotFl = new Int32Array(cap);
    this.slotU0 = new Float64Array(cap);
    this.slotU1 = new Float64Array(cap);
    this.slotU2 = new Float64Array(cap);
    this.coshTol = Math.cosh(tolHyp);
    this.halfSin = Math.sinh(0.5 * tolHyp);
  }

  reset(tolHyp = 1e-3) {
    this.coshTol = Math.cosh(tolHyp);
    this.halfSin = Math.sinh(0.5 * tolHyp);
    this.n = 0;
    this.gen++;
    if (this.gen >= 0x7fffffff) {
      this.slotGen.fill(0);
      this.gen = 1;
    }
  }

  _grow() {
    const oldCap = this.cap, oldGen = this.slotGen, oldIx = this.slotIx, oldIy = this.slotIy, oldFl = this.slotFl;
    const oldU0 = this.slotU0, oldU1 = this.slotU1, oldU2 = this.slotU2, g = this.gen;
    const cap = oldCap << 1;
    this.cap = cap;
    this.mask = cap - 1;
    this.limit = (cap * 0.625) | 0;
    const slotGen = this.slotGen = new Int32Array(cap);
    const slotIx = this.slotIx = new Int32Array(cap);
    const slotIy = this.slotIy = new Int32Array(cap);
    const slotFl = this.slotFl = new Int32Array(cap);
    const slotU0 = this.slotU0 = new Float64Array(cap);
    const slotU1 = this.slotU1 = new Float64Array(cap);
    const slotU2 = this.slotU2 = new Float64Array(cap);
    const mask = this.mask;
    for (let i = 0; i < oldCap; i++) {
      if (oldGen[i] !== g) continue;
      const ix = oldIx[i], iy = oldIy[i], fl = oldFl[i];
      let s = seenHash(ix, iy, fl) & mask;
      while (slotGen[s] === g) s = (s + 1) & mask;
      slotGen[s] = g;
      slotIx[s] = ix; slotIy[s] = iy; slotFl[s] = fl;
      slotU0[s] = oldU0[i]; slotU1[s] = oldU1[i]; slotU2[s] = oldU2[i];
    }
  }

  hasXYZ(w0, w1, w2, flip) {
    const q = w2 * w2 - w0 * w0 - w1 * w1;
    if (!(q > 1e-300) || !(w2 > 0)) return false;
    const invNorm = 1 / Math.sqrt(q);
    const u0 = w0 * invNorm, u1 = w1 * invNorm, u2 = w2 * invNorm;
    const k = 1 / (1 + u2), x = u0 * k, y = u1 * k;
    if (!Number.isFinite(x + y)) return false;
    const fx = x * 1024, fy = y * 1024, ix = Math.floor(fx), iy = Math.floor(fy), fl = flip ? 1 : 0;
    const r2 = x * x + y * y;
    const tq = Math.min(1, this.halfSin * Math.sqrt(r2 < 1 ? 1 - r2 : 0) * 1024 + 1e-7);
    const x0 = fx - ix < tq ? -1 : 0, x1 = fx - ix >= 1 - tq ? 1 : 0;
    const y0 = fy - iy < tq ? -1 : 0, y1 = fy - iy >= 1 - tq ? 1 : 0;
    const g = this.gen, mask = this.mask, coshTol = this.coshTol;
    const slotGen = this.slotGen, slotIx = this.slotIx, slotIy = this.slotIy, slotFl = this.slotFl;
    const slotU0 = this.slotU0, slotU1 = this.slotU1, slotU2 = this.slotU2;
    for (let dx = x0; dx <= x1; dx++) {
      const cx = ix + dx;
      for (let dy = y0; dy <= y1; dy++) {
        const cy = iy + dy;
        let s = seenHash(cx, cy, fl) & mask;
        while (slotGen[s] === g) {
          if (slotIx[s] === cx && slotIy[s] === cy && slotFl[s] === fl) {
            if (u2 * slotU2[s] - u0 * slotU0[s] - u1 * slotU1[s] <= coshTol) return true;
          }
          s = (s + 1) & mask;
        }
      }
    }
    return false;
  }

  addXYZ(w0, w1, w2, flip) {
    const q = w2 * w2 - w0 * w0 - w1 * w1;
    if (!(q > 1e-300) || !(w2 > 0)) return false;
    const invNorm = 1 / Math.sqrt(q);
    const u0 = w0 * invNorm, u1 = w1 * invNorm, u2 = w2 * invNorm;
    const k = 1 / (1 + u2), x = u0 * k, y = u1 * k;
    if (!Number.isFinite(x + y)) return false;
    const fx = x * 1024, fy = y * 1024, ix = Math.floor(fx), iy = Math.floor(fy), fl = flip ? 1 : 0;
    const r2 = x * x + y * y;
    const tq = Math.min(1, this.halfSin * Math.sqrt(r2 < 1 ? 1 - r2 : 0) * 1024 + 1e-7);
    const x0 = fx - ix < tq ? -1 : 0, x1 = fx - ix >= 1 - tq ? 1 : 0;
    const y0 = fy - iy < tq ? -1 : 0, y1 = fy - iy >= 1 - tq ? 1 : 0;
    const g = this.gen, mask = this.mask, coshTol = this.coshTol;
    const slotGen = this.slotGen, slotIx = this.slotIx, slotIy = this.slotIy, slotFl = this.slotFl;
    const slotU0 = this.slotU0, slotU1 = this.slotU1, slotU2 = this.slotU2;
    for (let dx = x0; dx <= x1; dx++) {
      const cx = ix + dx;
      for (let dy = y0; dy <= y1; dy++) {
        if (dx === 0 && dy === 0) continue;
        const cy = iy + dy;
        let s = seenHash(cx, cy, fl) & mask;
        while (slotGen[s] === g) {
          if (slotIx[s] === cx && slotIy[s] === cy && slotFl[s] === fl) {
            if (u2 * slotU2[s] - u0 * slotU0[s] - u1 * slotU1[s] <= coshTol) return false;
          }
          s = (s + 1) & mask;
        }
      }
    }
    const h0 = seenHash(ix, iy, fl);
    let s0 = h0 & mask;
    while (slotGen[s0] === g) {
      if (slotIx[s0] === ix && slotIy[s0] === iy && slotFl[s0] === fl) {
        if (u2 * slotU2[s0] - u0 * slotU0[s0] - u1 * slotU1[s0] <= coshTol) return false;
      }
      s0 = (s0 + 1) & mask;
    }
    if (this.n >= this.limit) {
      this._grow();
      const m2 = this.mask, sg2 = this.slotGen;
      s0 = h0 & m2;
      while (sg2[s0] === g) s0 = (s0 + 1) & m2;
    }
    this.slotGen[s0] = g;
    this.slotIx[s0] = ix; this.slotIy[s0] = iy; this.slotFl[s0] = fl;
    this.slotU0[s0] = u0; this.slotU1[s0] = u1; this.slotU2[s0] = u2;
    this.n++;
    return true;
  }

  add(w, flip) {
    return this.addXYZ(w[0], w[1], w[2], flip);
  }
}

const _seenPool = [];
function acquireSeen(tolHyp = 1e-3, cap = 512) {
  const s = _seenPool.pop();
  if (s) { s.reset(tolHyp); return s; }
  return new Seen(tolHyp, cap);
}
function releaseSeen(s) {
  if (_seenPool.length < 8) _seenPool.push(s);
}
const _domTileSetPool = [];
function acquireTileSet() {
  const ts = _domTileSetPool.pop();
  if (ts) { ts.clear(); return ts; }
  return new TileSet(1024);
}
function releaseTileSet(ts) {
  if (_domTileSetPool.length < 4) _domTileSetPool.push(ts);
}
// Reusable flat BFS buffers & scratch matrices for buildFluidDomain (zero per-tile allocations)
let _bfsCap = 4096;
let _bfsY = new Int32Array(_bfsCap);
let _bfsPar = new Uint8Array(_bfsCap);
let _bfsFlip = new Uint8Array(_bfsCap);
let _bfsM = new Float64Array(_bfsCap * 9);
function ensureBfsCap(need) {
  if (need <= _bfsCap) return;
  let cap = _bfsCap;
  while (cap < need) cap <<= 1;
  const nY = new Int32Array(cap), nP = new Uint8Array(cap), nF = new Uint8Array(cap), nM = new Float64Array(cap * 9);
  nY.set(_bfsY); nP.set(_bfsPar); nF.set(_bfsFlip); nM.set(_bfsM);
  _bfsCap = cap; _bfsY = nY; _bfsPar = nP; _bfsFlip = nF; _bfsM = nM;
}
const _domMTmp = new Float64Array(9);
const _domGTmp = new Float64Array(9);
const _domG1Tmp = new Float64Array(9);
const _domGTidy = new Float64Array(9);
const _domV3 = new Float64Array(3);

const kleinToHyp = (q) => {
  const k = 1 / Math.sqrt(Math.max(1e-300, 1 - q[0] * q[0] - q[1] * q[1]));
  return [q[0] * k, q[1] * k, k];
};

function triAreaHyp(a, b, c) {
  const d =
    a[0] * (b[1] * c[2] - b[2] * c[1]) -
    a[1] * (b[0] * c[2] - b[2] * c[0]) +
    a[2] * (b[0] * c[1] - b[1] * c[0]);
  return 2 * Math.atan2(d, 1 - mdot(a, b) - mdot(b, c) - mdot(c, a));
}

function polyAreaHyp(verts) {
  if (verts.length < 3) return 0;
  let sum = 0;
  for (let i = 1; i + 1 < verts.length; i++) {
    sum += triAreaHyp(verts[0], verts[i], verts[i + 1]);
  }
  return Math.abs(sum);
}

const CK_INIT_N = 128;
const CK_INIT_R = 1.0 / Math.cos(Math.PI / CK_INIT_N);
const CK_INIT_X = new Float64Array(CK_INIT_N);
const CK_INIT_Y = new Float64Array(CK_INIT_N);
for (let i = 0; i < CK_INIT_N; i++) {
  const a = (i * 2 * Math.PI) / CK_INIT_N;
  CK_INIT_X[i] = CK_INIT_R * Math.cos(a);
  CK_INIT_Y[i] = CK_INIT_R * Math.sin(a);
}
const CK_Z_INF = Math.cosh(36) * (1 + 1e-9);
let _ckCap = 512;
let _ckPx = new Float64Array(_ckCap), _ckPy = new Float64Array(_ckCap), _ckPo = new Int32Array(_ckCap);
let _ckQx = new Float64Array(_ckCap), _ckQy = new Float64Array(_ckCap), _ckQo = new Int32Array(_ckCap);
let _ckS = new Float64Array(_ckCap);
function ensureCkCap(need) {
  if (need <= _ckCap) return;
  let cap = _ckCap;
  while (cap < need) cap <<= 1;
  _ckCap = cap;
  _ckPx = new Float64Array(cap); _ckPy = new Float64Array(cap); _ckPo = new Int32Array(cap);
  _ckQx = new Float64Array(cap); _ckQy = new Float64Array(cap); _ckQo = new Int32Array(cap);
  _ckS = new Float64Array(cap);
}

/**
 * Clip an exact 128-gon circumscribing the Klein unit disc (`apothem = 1.0`) against `X*w0 + Y*w1 <= w2 - 1`.
 */
function clipKleinDomain(els, preOrder = null) {
  let n = CK_INIT_N;
  let px = _ckPx, py = _ckPy, po = _ckPo;
  let qx = _ckQx, qy = _ckQy, qo = _ckQo;
  for (let i = 0; i < n; i++) {
    px[i] = CK_INIT_X[i];
    py[i] = CK_INIT_Y[i];
    po[i] = -1;
  }

  let order;
  if (preOrder) {
    order = preOrder;
  } else {
    order = new Array(els.length);
    for (let i = 0; i < els.length; i++) order[i] = i;
    order.sort((a, b) => els[a].w[2] - els[b].w[2]);
  }
  let r2 = CK_INIT_R * CK_INIT_R;
  let zCutoff = CK_Z_INF;
  let minX = -CK_INIT_R, maxX = CK_INIT_R, minY = -CK_INIT_R, maxY = CK_INIT_R;

  for (let idx = 0; idx < order.length; idx++) {
    const k = order[idx];
    const w = els[k].w;
    const w2 = w[2];
    if (w2 > zCutoff) break;

    const nx = w[0];
    const ny = w[1];
    const rhs = w2 - 1;
    const eps = 1e-11 * (1 + w2);
    // Exact AABB early-reject: if max corner of bounding box is <= rhs + eps, no vertex can exceed eps.
    if ((nx >= 0 ? maxX : minX) * nx + (ny >= 0 ? maxY : minY) * ny <= rhs + eps) continue;

    if (2 * n + 4 > _ckCap) {
      const oldPx = px, oldPy = py, oldPo = po;
      ensureCkCap(2 * n + 4);
      px = _ckPx; py = _ckPy; po = _ckPo;
      qx = _ckQx; qy = _ckQy; qo = _ckQo;
      for (let i = 0; i < n; i++) { px[i] = oldPx[i]; py[i] = oldPy[i]; po[i] = oldPo[i]; }
    }
    const s = _ckS;
    let cut = false;
    for (let i = 0; i < n; i++) {
      const sv = px[i] * nx + py[i] * ny - rhs;
      s[i] = sv;
      if (sv > eps) cut = true;
    }
    if (!cut) continue;

    let qn = 0;
    let nr2 = 0;
    let nMinX = Infinity, nMaxX = -Infinity, nMinY = Infinity, nMaxY = -Infinity;
    for (let i = 0; i < n; i++) {
      const j = i + 1 < n ? i + 1 : 0;
      const si = s[i], sj = s[j];
      const ina = si <= eps;
      const inb = sj <= eps;
      if (ina) {
        const vx = px[i], vy = py[i];
        qx[qn] = vx; qy[qn] = vy; qo[qn] = po[i]; qn++;
        const v2 = vx * vx + vy * vy;
        if (v2 > nr2) nr2 = v2;
        if (vx < nMinX) nMinX = vx;
        if (vx > nMaxX) nMaxX = vx;
        if (vy < nMinY) nMinY = vy;
        if (vy > nMaxY) nMaxY = vy;
      }
      if (ina !== inb) {
        const t = si / (si - sj);
        const vx = px[i] + t * (px[j] - px[i]);
        const vy = py[i] + t * (py[j] - py[i]);
        qx[qn] = vx; qy[qn] = vy; qo[qn] = ina ? k : po[i]; qn++;
        const v2 = vx * vx + vy * vy;
        if (v2 > nr2) nr2 = v2;
        if (vx < nMinX) nMinX = vx;
        if (vx > nMaxX) nMaxX = vx;
        if (vy < nMinY) nMinY = vy;
        if (vy > nMaxY) nMaxY = vy;
      }
    }
    if (qn < 3) return null;
    const tx0 = px; px = qx; qx = tx0;
    const ty0 = py; py = qy; qy = ty0;
    const to0 = po; po = qo; qo = to0;
    n = qn;
    r2 = nr2;
    minX = nMinX; maxX = nMaxX; minY = nMinY; maxY = nMaxY;
    if (r2 < 1) {
      const rho = Math.atanh(Math.min(1 - 1e-15, Math.sqrt(r2)));
      zCutoff = Math.cosh(2 * rho) * (1 + 1e-9);
    } else {
      zCutoff = CK_Z_INF;
    }
  }

  // Drop zero-length degenerate edges and phantom wall slivers lying strictly on/outside the unit circle.
  const keepP = [];
  const keepO = [];
  for (let i = 0; i < n; i++) {
    const j = i + 1 < n ? i + 1 : 0;
    const ax = px[i], ay = py[i], bx = px[j], by = py[j];
    const dx = bx - ax, dy = by - ay;
    if (Math.hypot(dx, dy) < 1e-6) continue;
    const oi = po[i];
    if (oi >= 0) {
      const l2 = dx * dx + dy * dy;
      let mr2;
      if (l2 < 1e-24) mr2 = ax * ax + ay * ay;
      else {
        const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2));
        const mx = ax + t * dx, my = ay + t * dy;
        mr2 = mx * mx + my * my;
      }
      if (mr2 >= 1 - 1e-7) continue;
      const ar2 = ax * ax + ay * ay, br2 = bx * bx + by * by;
      if (ar2 < 1 - 1e-10 && br2 < 1 - 1e-10) {
        const ka = 1 / Math.sqrt(Math.max(1e-300, 1 - ar2));
        const kb = 1 / Math.sqrt(Math.max(1e-300, 1 - br2));
        const d0 = ax * ka - bx * kb, d1 = ay * ka - by * kb, d2 = ka - kb;
        const m = d0 * d0 + d1 * d1 - d2 * d2;
        if (2 * Math.asinh(Math.sqrt(m > 0 ? m : 0) / 2) <= 1e-7) continue;
      }
    }
    keepP.push([ax, ay]);
    keepO.push(oi);
  }
  if (keepP.length >= 3) return { P: keepP, own: keepO };
  const P = new Array(n), own = new Array(n);
  for (let i = 0; i < n; i++) { P[i] = [px[i], py[i]]; own[i] = po[i]; }
  return { P, own };
}

/**
 * Intrinsic shape key independent of `st.view` and `st.root`.
 */
export function domainShapeKey(model) {
  const st = model.st;
  if (model.kind === 'B') return 'B|' + (st.key || '');
  if (model.kind === 'S') return 'S|' + (st.key || '');
  if (model.kind === 'E') {
    if (model.euclid) return 'E|' + st.key + '|' + Number(st.len || 0).toFixed(6) + '|' + Number(st.tw || 0).toFixed(6);
    return 'E|' + st.len.toFixed(6) + '|' + st.tw.toFixed(6) + '|' + st.pair.join(',');
  }
  if (st.elementary) return `H|${sigText(model)}|elem|${Number(st.cuts[1].len).toFixed(6)}`;
  const pantsKey = st.pants.map((pp) => pp.map(keyOf).join(',')).join(';');
  const cutsKey = Object.keys(st.cuts)
    .sort((a, b) => Number(a) - Number(b) || String(a).localeCompare(String(b)))
    .map((id) => {
      const c = st.cuts[id];
      return `${id}:${Number(c.len).toFixed(6)}:${Number(c.tw).toFixed(6)}:${c.vis ? 1 : 0}`;
    })
    .join('|');
  return `H|${sigText(model)}|${pantsKey}|${cutsKey}`;
}

function apply3(M, p) {
  return [
    M[0] * p[0] + M[1] * p[1] + M[2] * p[2],
    M[3] * p[0] + M[4] * p[1] + M[5] * p[2],
    M[6] * p[0] + M[7] * p[1] + M[8] * p[2],
  ];
}

function clampSpeed3(v, maxSpd = MAX_SPEED) {
  const s = Math.hypot(v[0], v[1], v[2]);
  if (!(s > maxSpd)) return v;
  const k = maxSpd / s;
  return [v[0] * k, v[1] * k, v[2] * k];
}

function interpS2(p0, p1, d, t) {
  if (t <= 0) return p0;
  if (t >= 1) return p1;
  if (d < 1e-6) return norm3([(1 - t) * p0[0] + t * p1[0], (1 - t) * p0[1] + t * p1[1], (1 - t) * p0[2] + t * p1[2]]);
  const sn = Math.sin(d);
  const a = Math.sin((1 - t) * d) / sn;
  const b = Math.sin(t * d) / sn;
  return norm3([a * p0[0] + b * p1[0], a * p0[1] + b * p1[1], a * p0[2] + b * p1[2]]);
}

function fallbackSphereGroup(st) {
  const group = (st.group || []).map((g) => (g && g.M ? g.M.slice() : g.slice()));
  let p0 = null;
  if (typeof sphereMod.commasSphere === 'function') {
    const sc = sphereMod.commasSphere(st);
    if (sc && sc.polys && sc.polys.length && sc.polys[0].center) {
      p0 = norm3(sc.polys[0].center);
    }
  }
  if (!p0) p0 = norm3([0.35, 0.25, 0.9]);
  return { group, p0 };
}

/**
 * A rosette's symmetries on its square: the n turns about the middle of the square (and, with mirrors, each followed
 * by the mirror that stands upright through it). The square's sides are along the axes, so a symmetry's matrix is
 * the same in the square's own coordinates as in the plane's; t is what keeps the middle (1/2, 1/2) in its place.
 */
function rosetteSyms(ro) {
  const out = [];
  for (let flip = 0; flip < (ro.mirror ? 2 : 1); flip++) {
    for (let k = 0; k < ro.n; k++) {
      const a = (2 * Math.PI * k) / ro.n, c = Math.cos(a), s = Math.sin(a);
      // (a turn by a; or the mirror in the upright line x -> -x, and then the turn)
      const A = flip ? [-c, -s, -s, c] : [c, -s, s, c];
      const t = [0.5 - 0.5 * (A[0] + A[1]), 0.5 - 0.5 * (A[2] + A[3])];
      out.push({ M: A.slice(), t, A, det: flip ? -1 : 1 });
    }
  }
  return out;
}

function generateEuclidSyms(key, m, e1, e2, invLat) {
  const L = m.L;
  const h = AREA / L;
  const aSq = Math.hypot(m.v1[0], m.v1[1]);
  const frieze = !!m.frieze;

  let gens = [];
  switch (key) {
    case 'o':
    case 'ii':
      gens = [];
      break;
    case '**':
    case '*x':
    case 'i*':
      gens = [[1, 0, 0, 0, -1, 0]];
      break;
    case 'xx':
    case 'ix':
      gens = [[1, 0, 0.5 * L, 0, -1, 0]];
      break;
    case '*ii':
      gens = [[-1, 0, 0, 0, 1, 0]];
      break;
    case '22i':
      gens = [[-1, 0, 0, 0, -1, 0]];
      break;
    case '2*i':
      gens = [[-1, 0, 0, 0, 1, 0], [-1, 0, 0.5 * L, 0, -1, 0]];
      break;
    case '22*':
      gens = [[1, 0, 0, 0, -1, 0], [-1, 0, 0, 0, -1, 2 * h]];
      break;
    case '22x':
      gens = [[-1, 0, 0, 0, -1, 0], [1, 0, 0.5 * L, 0, -1, 2 * h]];
      break;
    case '*2222':
    case '2*22':
    case '*22i':
      gens = [[-1, 0, 0, 0, 1, 0], [1, 0, 0, 0, -1, 0]];
      break;
    case '*632':
      gens = [[0.5, -SQRT3 / 2, 0, SQRT3 / 2, 0.5, 0], [1, 0, 0, 0, -1, 0]];
      break;
    case '632':
      gens = [[0.5, -SQRT3 / 2, 0, SQRT3 / 2, 0.5, 0]];
      break;
    case '*442':
      gens = [[0, -1, 0, 1, 0, 0], [1, 0, 0, 0, -1, 0]];
      break;
    case '442':
      gens = [[0, -1, 0, 1, 0, 0]];
      break;
    case '4*2':
      gens = [[0, -1, 0, 1, 0, 0], [0, -1, 0.5 * aSq, -1, 0, 0.5 * aSq]];
      break;
    case '*333':
      gens = [[-0.5, -SQRT3 / 2, 0, SQRT3 / 2, -0.5, 0], [-1, 0, 0, 0, 1, 0]];
      break;
    case '333':
      gens = [[-0.5, -SQRT3 / 2, 0, SQRT3 / 2, -0.5, 0]];
      break;
    case '3*3':
      gens = [[-0.5, -SQRT3 / 2, 0, SQRT3 / 2, -0.5, 0], [1, 0, 0, 0, -1, 0]];
      break;
    default:
      gens = [];
      break;
  }

  const wrapT = (bx, by) => {
    if (frieze) {
      return [wrap01Tol(bx / L), 0];
    }
    return [
      wrap01Tol(invLat[0] * bx + invLat[1] * by),
      wrap01Tol(invLat[2] * bx + invLat[3] * by),
    ];
  };

  const compose = (g, f) => [
    g[0] * f[0] + g[1] * f[3],
    g[0] * f[1] + g[1] * f[4],
    g[0] * f[2] + g[1] * f[5] + g[2],
    g[3] * f[0] + g[4] * f[3],
    g[3] * f[1] + g[4] * f[4],
    g[3] * f[2] + g[4] * f[5] + g[5],
  ];

  const cleanIso = (g) => {
    const t = wrapT(g[2], g[5]);
    const bx = frieze ? t[0] * L : t[0] * e1[0] + t[1] * e2[0];
    const by = frieze ? 0 : t[0] * e1[1] + t[1] * e2[1];
    return [g[0], g[1], bx, g[3], g[4], by];
  };

  const isoKey = (g) => {
    const t = wrapT(g[2], g[5]);
    const q = (v) => Math.round(v * 1e5);
    return `${q(g[0])},${q(g[1])},${q(g[3])},${q(g[4])}|${q(t[0])},${q(t[1])}`;
  };

  const all = [[1, 0, 0, 0, 1, 0]];
  const seen = new Set([isoKey(all[0])]);
  for (let head = 0; head < all.length && all.length < 24; head++) {
    const cur = all[head];
    for (const gen of gens) {
      for (const cand of [compose(cur, gen), compose(gen, cur)]) {
        const cleaned = cleanIso(cand);
        const k = isoKey(cleaned);
        if (!seen.has(k)) {
          seen.add(k);
          all.push(cleaned);
        }
      }
    }
  }

  return all.map((g) => {
    const A = [g[0], g[1], g[3], g[4]];
    const d = A[0] * A[3] - A[1] * A[2] < 0 ? -1 : 1;
    if (frieze) {
      const m00 = Math.round(A[0]);
      const m11 = Math.round(A[3]);
      const t = [wrap01Tol(g[2] / L), m11 < 0 ? 1 : 0];
      return { M: [m00, 0, 0, m11], t, A, det: d };
    }
    const ae10 = A[0] * e1[0] + A[1] * e1[1];
    const ae11 = A[2] * e1[0] + A[3] * e1[1];
    const ae20 = A[0] * e2[0] + A[1] * e2[1];
    const ae21 = A[2] * e2[0] + A[3] * e2[1];
    const snap = (v) => (Math.abs(v - Math.round(v)) < 1e-8 ? Math.round(v) : Math.abs(2 * v - Math.round(2 * v)) < 1e-8 ? Math.round(2 * v) / 2 : v);
    const M = [
      snap(invLat[0] * ae10 + invLat[1] * ae11),
      snap(invLat[0] * ae20 + invLat[1] * ae21),
      snap(invLat[2] * ae10 + invLat[3] * ae11),
      snap(invLat[2] * ae20 + invLat[3] * ae21),
    ];
    const t = wrapT(g[2], g[5]);
    return { M, t, A, det: d };
  });
}

function pickGenericEuclidUV(syms, e1, e2, frieze) {
  const cands = [[0.137, 0.289], [0.193, 0.371], [0.271, 0.143], [0.113, 0.419]];
  let best = cands[0];
  let bestScore = -1;
  for (const c of cands) {
    let minD = Infinity;
    for (let k = 1; k < syms.length; k++) {
      const s = syms[k];
      let uk = s.M[0] * c[0] + s.M[1] * c[1] + s.t[0];
      let vk = s.M[2] * c[0] + s.M[3] * c[1] + s.t[1];
      uk = wrap01Tol(uk);
      if (!frieze) vk = wrap01Tol(vk);
      let du = uk - c[0];
      du -= Math.floor(du + 0.5);
      let dv = vk - c[1];
      if (!frieze) dv -= Math.floor(dv + 0.5);
      const dx = du * e1[0] + dv * e2[0];
      const dy = du * e1[1] + dv * e2[1];
      const d = Math.hypot(dx, dy);
      if (d < minD) minD = d;
    }
    if (minD > bestScore) {
      bestScore = minD;
      best = c;
    }
  }
  return best;
}

/**
 * Build the exact fundamental domain for any geometric orbifold (H, E, S); returns null ONLY for bad orbifolds ('B').
 */
/** For every pair of pants, how many cuts away its farthest pair of pants is (the pairs joined along their cuts). */
function pantsReach(st) {
  const n = st.pants.length, at = new Map(), out = new Array(n).fill(0);
  st.pants.forEach((pp, y) => { for (const e of pp) if (e && e.c !== undefined) { if (!at.has(e.c)) at.set(e.c, new Set()); at.get(e.c).add(y); } });
  const next = st.pants.map((pp, y) => { const r = new Set(); for (const e of pp) if (e && e.c !== undefined) for (const z of at.get(e.c)) if (z !== y) r.add(z); return [...r]; });
  for (let y = 0; y < n; y++) {
    const d = new Array(n).fill(-1); d[y] = 0;
    const todo = [y];
    for (let i = 0; i < todo.length; i++) for (const z of next[todo[i]]) if (d[z] < 0) { d[z] = d[todo[i]] + 1; todo.push(z); }
    out[y] = Math.max(...d);
  }
  return out;
}

export function buildFluidDomain(model) {
  if (!model || model.kind === 'B') return null;
  const key = domainShapeKey(model);

  if (model.kind === 'S') {
    const sg = typeof sphereMod.sphereGroup === 'function'
      ? sphereMod.sphereGroup(model.st)
      : fallbackSphereGroup(model.st);
    const group = (sg.group || []).map((g) => (g && g.M ? g.M.slice() : g.slice()));
    const p0 = norm3(sg.p0 || [0.35, 0.25, 0.9]);
    if (!group.length) return null;
    const splatRadius = Math.max(0.035, Math.min(0.22, 0.22 * Math.sqrt(4 / Math.max(1, group.length))));
    return { kind: 'S', key, group, p0, splatRadius };
  }

  if (model.kind === 'E') {
    if (model.euclid) {
      const em = modelOfEuclid(model.st);
      if (em.rosette) {
        const ro = em.rosette, S = ro.cell, order = ro.mirror ? 2 * ro.n : ro.n;
        if (order > ROSETTE_SYMS) return null;
        const syms = rosetteSyms(ro), inv = [1 / S, 0, 0, 1 / S];
        // (the fluid's own ground: the wedge between the upright mirror and the next one, or a turn / n wide about
        // this direction where there are no mirrors. The point the engine measures from stands in the middle of it.)
        const mid = Math.PI / 2 + (ro.mirror ? Math.PI / (2 * ro.n) : 0), rho = 0.21;
        const splatRadius = (ro.n === 1 && !ro.mirror)
          ? 0.13
          : Math.max(0.09, Math.min(0.16, 0.14 / Math.sqrt(Math.max(1, order * 0.5))));
        return {
          kind: 'E', key, euclidKey: em.key, frieze: false, stripHalf: 0,
          rosette: { n: ro.n, mirror: ro.mirror, cell: S, rim: ROSETTE_RIM, fade: ROSETTE_FADE },
          e1: [S, 0], e2: [0, S], inv, Ginv: [1 / (S * S), 0, 1 / (S * S)],
          area: S * S,
          splatRadius,
          syms,
          uv0: [0.5 + rho * Math.cos(mid), 0.5 + rho * Math.sin(mid)],
          // (the same point for the engine's own measure of the ground, where it does not read its baked table)
          domCenter: [0.5 + rho * Math.cos(mid), 0.5 + rho * Math.sin(mid)],
        };
      }
      const frieze = !!em.frieze;
      const stripHalf = frieze ? FRIEZE_STRIP_SCALE * em.L : 0;
      const e1 = em.v1.slice();
      const e2 = frieze ? [0, 2 * stripHalf] : em.v2.slice();
      const detB = e1[0] * e2[1] - e1[1] * e2[0];
      const invDet = 1 / detB;
      const invLat = [e2[1] * invDet, -e2[0] * invDet, -e1[1] * invDet, e1[0] * invDet];
      const [a, b, c, d] = invLat;
      const Ginv = [a * a + b * b, a * c + b * d, c * c + d * d];
      const syms = generateEuclidSyms(em.key, em, e1, e2, invLat);
      const uv0 = pickGenericEuclidUV(syms, e1, e2, frieze);
      const area = frieze ? 2 * em.L * stripHalf : em.area;
      const splatRadius = frieze ? 0.14 : Math.max(0.09, Math.min(0.16, 0.14 * Math.sqrt(AREA / Math.max(0.5, area))));
      return {
        kind: 'E',
        key,
        euclidKey: em.key,
        frieze,
        stripHalf,
        e1,
        e2,
        inv: invLat,
        Ginv,
        area,
        splatRadius,
        syms,
        uv0,
      };
    }

    const fm = modelOf(model.st);
    const lat = buildPlaneLattice(fm.v1, fm.v2);
    const [a, b, c, d] = lat.inv;
    const Ginv = [a * a + b * b, a * c + b * d, c * c + d * d];
    const syms = [
      { M: [1, 0, 0, 1], t: [0, 0], A: [1, 0, 0, 1], det: 1 },
      { M: [-1, 0, 0, -1], t: [0, 0], A: [-1, 0, 0, -1], det: 1 },
    ];
    const uv0 = pickGenericEuclidUV(syms, lat.e1, lat.e2, false);
    const rawDet = fm.v1[0] * fm.v2[1] - fm.v1[1] * fm.v2[0];
    let gaussU = [1, 0, 0, 1];
    if (Math.abs(rawDet) > 1e-12) {
      // Exact integer matrix G in GL_2(Z) with [e1, e2] = [fm.v1, fm.v2] * G.
      // Preserves exact discrete Gauss basis changes across arbitrary twist/len jumps.
      const g00 = Math.round((fm.v2[1] * lat.e1[0] - fm.v2[0] * lat.e1[1]) / rawDet);
      const g10 = Math.round((-fm.v1[1] * lat.e1[0] + fm.v1[0] * lat.e1[1]) / rawDet);
      const g01 = Math.round((fm.v2[1] * lat.e2[0] - fm.v2[0] * lat.e2[1]) / rawDet);
      const g11 = Math.round((-fm.v1[1] * lat.e2[0] + fm.v1[0] * lat.e2[1]) / rawDet);
      if (Math.abs(g00 * g11 - g01 * g10) === 1) {
        gaussU = [g00, g01, g10, g11];
      }
    }
    const gaussPair = Array.isArray(model.st.pair) ? model.st.pair.join(',') : '';
    return {
      kind: 'E',
      key,
      frieze: false,
      stripHalf: 0,
      e1: lat.e1,
      e2: lat.e2,
      inv: lat.inv,
      Ginv,
      area: AREA,
      splatRadius: 0.14,
      syms,
      uv0,
      gaussU,
      gaussPair,
    };
  }

  const st = model.st;
  const geo = model.geo || geometry(st);

  // Elementary hyperbolic cylinders / tubes (ff, f*, fx)
  if (st.elementary) {
    const elem = st.elementary;
    const L = st.cuts[1].len;
    const p0 = elem === 'ff' ? ORIGIN.slice() : unitPt([0, Math.sinh(0.27), Math.cosh(0.27)]);
    const C0 = toOrigin(p0);
    const C0inv = inv(C0);
    const els = [];
    const seen = new Seen(2e-3);
    seen.add([0, 0, 1], false);
    const takeElem = (G) => {
      const g = tidy(mul(mul(C0, G), C0inv));
      const w = [g[2], g[5], g[8]];
      if (!(w[2] > 1 + 1e-6) || !(w[2] <= Z_FAR) || !Number.isFinite(w[0] + w[1] + w[2])) return;
      const flip = det(g) < 0;
      if (!seen.add(w, flip)) return;
      els.push({ g, w, flip, hops: 0, err: o21Err(g) });
    };
    const span = 6;
    for (let k = -span; k <= span; k++) {
      if (elem === 'ff') {
        if (k !== 0) takeElem(tx(k * L));
      } else if (elem === 'f*') {
        if (k !== 0) takeElem(tx(k * L));
        takeElem(mul(tx(k * L), FLIP_Y));
      } else {
        if (k !== 0) takeElem(k % 2 !== 0 ? mul(tx((k * L) / 2), FLIP_Y) : tx((k * L) / 2));
      }
    }
    const finalPoly = clipKleinDomain(els);
    const wallSeen = new Seen(2e-3);
    wallSeen.add([0, 0, 1], false);
    const walls = [];
    const addWall = (g) => {
      const gm = tidy(g);
      const w = [gm[2], gm[5], gm[8]];
      const flip = det(gm) < 0;
      if (!(w[2] > 1 + 1e-6)) return;
      if (wallSeen.add(w, flip)) walls.push({ w, g: gm, gInv: tidy(inv(gm)), flip });
    };
    if (finalPoly) {
      const used = new Set();
      for (let i = 0; i < finalPoly.own.length; i++) {
        const q = finalPoly.own[i];
        if (q >= 0 && !used.has(q)) {
          used.add(q);
          addWall(els[q].g);
          addWall(inv(els[q].g));
        }
      }
    }
    if (!walls.length) {
      for (const e of els) { addWall(e.g); addWall(inv(e.g)); }
    }
    walls.sort((a, b) => a.w[2] - b.w[2]);
    const trimmed = walls.slice(0, MAX_FLUID_WALLS);
    if (!trimmed.length) return null;

    let rMaxP = 0;
    let domCenter = [0, 0];
    let domHalf = [0.97, 0.97];
    if (finalPoly && finalPoly.P && finalPoly.P.length) {
      const kleinToPoincare = (p) => {
        const r2 = p[0] * p[0] + p[1] * p[1];
        const d = 1 + Math.sqrt(Math.max(0, 1 - r2));
        return [p[0] / d, p[1] / d];
      };
      let minX = 0, maxX = 0, minY = 0, maxY = 0;
      const includePt = (pt) => {
        if (pt[0] < minX) minX = pt[0];
        if (pt[0] > maxX) maxX = pt[0];
        if (pt[1] < minY) minY = pt[1];
        if (pt[1] > maxY) maxY = pt[1];
      };
      for (let i = 0; i < finalPoly.P.length; i++) {
        const a = finalPoly.P[i];
        const b = finalPoly.P[(i + 1) % finalPoly.P.length];
        const rK = Math.hypot(a[0], a[1]);
        if (rK < 0.9999) {
          const rP = rK / (1 + Math.sqrt(Math.max(0, 1 - rK * rK)));
          if (rP > rMaxP) rMaxP = rP;
        }
        includePt(kleinToPoincare(a));
        if (finalPoly.own[i] < 0) {
          const ang0 = Math.atan2(a[1], a[0]);
          let dAng = Math.atan2(b[1], b[0]) - ang0;
          if (dAng <= -Math.PI) dAng += 2 * Math.PI;
          else if (dAng > Math.PI) dAng -= 2 * Math.PI;
          for (let s = 1; s <= 4; s++) {
            const ang = ang0 + (s / 5) * dAng;
            includePt([Math.cos(ang), Math.sin(ang)]);
          }
        } else {
          includePt(kleinToPoincare([0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1])]));
        }
      }
      const padX = Math.max(0.04, 0.07 * (maxX - minX));
      const padY = Math.max(0.04, 0.07 * (maxY - minY));
      const x0 = Math.max(-0.98, minX - padX);
      const x1 = Math.min(0.98, maxX + padX);
      const y0 = Math.max(-0.98, minY - padY);
      const y1 = Math.min(0.98, maxY + padY);
      let cx = 0.5 * (x0 + x1);
      let cy = 0.5 * (y0 + y1);
      let hx = Math.max(0.08, 0.5 * (x1 - x0));
      let hy = Math.max(0.08, 0.5 * (y1 - y0));
      const MAX_BOX_ASPECT = 2.5;
      if (hy > MAX_BOX_ASPECT * hx) { hx = Math.min(0.98, hy / MAX_BOX_ASPECT); cx = Math.max(-0.98 + hx, Math.min(0.98 - hx, cx)); }
      if (hx > MAX_BOX_ASPECT * hy) { hy = Math.min(0.98, hx / MAX_BOX_ASPECT); cy = Math.max(-0.98 + hy, Math.min(0.98 - hy, cy)); }
      domCenter = [cx, cy];
      domHalf = [hx, hy];
    }
    return {
      kind: 'H',
      key,
      domPants: 0,
      p0,
      C0,
      C0inv,
      walls: trimmed,
      rMaxP,
      rBox: 0.97,
      domCenter,
      domHalf,
      hasIdeal: true,
      cusps: [],
      splatRadius: Math.max(0.075, Math.min((rMaxP > 0.70 || trimmed.length >= 16) ? 0.15 : 0.22, 0.115 * Math.sqrt(2.5 / Math.PI))),
    };
  }

  if (!st.pants || !st.pants.length) return null;

  // Pick domPants: for cone-crown pick the top twin pants; otherwise prefer non-flat, non-collar; fallback non-flat; fallback 0.
  let domPants = -1;
  if (st.mirrorDouble === 'cone-crown') {
    const topIdx = st.pants.findIndex((pp) => pp[1].twin);
    if (topIdx >= 0 && !geo.hex[topIdx].flat) domPants = topIdx;
  }
  if (domPants < 0) {
    // (of the pairs of pants that will do, the one in the MIDDLE of the surface: the one whose farthest pair of
    // pants is fewest cuts away, the first of them at a tie. The domain is the part of the plane nearer to a point
    // of that pair than to any of its copies, and the fluid's grid is fine round that point and coarse by the
    // rim of the disc: standing in the middle keeps the whole tile as near the middle of the grid as it can be.
    // On a surface of seven handles the first pair of pants is three cuts from the pair the page opens on.)
    const far = pantsReach(st);
    let best = Infinity;
    for (let y = 0; y < geo.hex.length; y++) {
      if (!geo.hex[y].flat && !inCollar(st.pants[y]) && far[y] < best) {
        best = far[y];
        domPants = y;
      }
    }
  }
  if (domPants < 0) {
    for (let y = 0; y < geo.hex.length; y++) {
      if (!inCollar(st.pants[y])) {
        domPants = y;
        break;
      }
    }
  }
  if (domPants < 0) {
    for (let y = 0; y < geo.hex.length; y++) {
      if (!geo.hex[y].flat) {
        domPants = y;
        break;
      }
    }
  }
  if (domPants < 0) domPants = 0;

  // Anchor p0 inside hex[domPants], strictly off all symmetry axes and fixed points.
  const H = geo.hex[domPants];
  const c = H.centre;
  const v0 = H.verts[0];
  let p0;
  if (!H.flat) {
    const v1 = H.verts[Math.floor(H.verts.length / 2)];
    p0 = unitPt([
      c[0] + NUDGE_X * (v0[0] - c[0]) + NUDGE_Y * (v1[0] - c[0]),
      c[1] + NUDGE_X * (v0[1] - c[1]) + NUDGE_Y * (v1[1] - c[1]),
      c[2] + NUDGE_X * (v0[2] - c[2]) + NUDGE_Y * (v1[2] - c[2]),
    ]);
  } else {
    p0 = unitPt([
      c[0] + NUDGE_X * (v0[0] - c[0]),
      c[1] + NUDGE_FLAT_Y,
      c[2] + NUDGE_X * (v0[2] - c[2]),
    ]);
  }

  const C0 = toOrigin(p0);
  const C0inv = inv(C0);
  // Stand local walk directly on domPants with p0 at ORIGIN so domain is bit-independent of st.view/st.root.
  // geo.hex and geo.nb are intrinsic (independent of root/view), so start = { y: domPants, par: 0, M: C0 } and M0ci = C0inv.
  const M0ci = C0inv;
  // (a cone point over a crown: the flip across the top pair of pants is a symmetry of THAT pair's frame. Where the
  // domain could not stand on it, its hexagon being flat, as with the cone point of order 2 of 2*32, the domain
  // stands on a pair of pants below, and there the tiles of both parities are the group, as in pane.js.)
  const isConeCrown = st.mirrorDouble === 'cone-crown';
  const domTop = !!(st.pants[domPants] && st.pants[domPants][1] && st.pants[domPants][1].twin);
  const allowBothPar = st.mirrorDouble === 'poly' || st.mirrorDouble === 'two-border' || st.mirrorDouble === 'half-funnel' || (isConeCrown && !domTop);
  const topFlip = isConeCrown && domTop ? mul(mul(C0, FLIP_X), M0ci) : null;
  const allowFlip = !!(st.B || st.X || st.mirrorDouble);

  const els = [];
  const seen = acquireSeen(2e-3, 1024);
  const tileSeen = acquireTileSet();
  let finalPoly = null;
  let surfArea = areaOf(st.orders, st.H || 0, mirrorsOf(st), st.X || 0, st.halfFunnels || 0);
  // (the surface's own area, where it has one: a funnel has none, and the fluid's piece of it is cut off)
  const ownArea = (st.F || 0) > 0 || (st.halfFunnels || 0) > 0 || !(surfArea > 0) ? null : surfArea;
  const isCompact = !cusped(st) && !(st.F > 0) && !(st.halfFunnels > 0);

  // Reuse module-level scratch buffers for zero-alloc matrix ops inside take & BFS
  const _mTmp = _domMTmp;
  const _gTmp = _domGTmp;
  const _gTidy = _domGTidy;
  const _v3 = _domV3;

  try {
    seen.addXYZ(0, 0, 1, false);

    // Maintain stably sorted index list of `els` across clips to avoid re-sorting already-sorted prefixes.
    let sortedOrder = [];
    let sortedLen = 0;
    let elsDirty = false;
    const getSortedOrder = () => {
      const len = els.length;
      if (sortedLen === len) return sortedOrder;
      if (sortedLen === 0) {
        const arr = new Array(len);
        for (let i = 0; i < len; i++) arr[i] = i;
        arr.sort((a, b) => els[a].w[2] - els[b].w[2]);
        sortedOrder = arr;
        sortedLen = len;
        return sortedOrder;
      }
      const addLen = len - sortedLen;
      const added = new Array(addLen);
      for (let i = 0; i < addLen; i++) added[i] = sortedLen + i;
      added.sort((a, b) => els[a].w[2] - els[b].w[2]);
      const merged = new Array(len);
      let ia = 0, ib = 0, outI = 0;
      while (ia < sortedLen && ib < addLen) {
        if (els[sortedOrder[ia]].w[2] <= els[added[ib]].w[2]) merged[outI++] = sortedOrder[ia++];
        else merged[outI++] = added[ib++];
      }
      while (ia < sortedLen) merged[outI++] = sortedOrder[ia++];
      while (ib < addLen) merged[outI++] = added[ib++];
      sortedOrder = merged;
      sortedLen = len;
      return sortedOrder;
    };

    const takeFromMat = (g, flipKnown, hops = 0, errBound = 0, preErr = -1) => {
      const w0 = g[2], w1 = g[5], w2 = g[8];
      if (!(w2 > 1 + 1e-6) || !(w2 <= Z_FAR) || !Number.isFinite(w0 + w1 + w2)) return false;
      const oe = preErr >= 0 ? preErr : o21Err(g);
      if (!(oe <= (hops === 0 ? 1e-4 * w2 : 1e-7 * w2))) return false;
      const totalErr = errBound > oe ? errBound : oe;
      if (hops > 0 && totalErr > 1e-6) return false;
      tidyExactInto(_gTidy, g);
      const wm0 = _gTidy[2], wm1 = _gTidy[5], wm2 = _gTidy[8];
      const flm = flipKnown !== null ? flipKnown : det(_gTidy) < 0;
      if (!seen.addXYZ(wm0, wm1, wm2, flm)) return false;
      const gm = [_gTidy[0], _gTidy[1], wm0, _gTidy[3], _gTidy[4], wm1, _gTidy[6], _gTidy[7], wm2];
      const wm = [wm0, wm1, wm2];
      els.push({ id: els.length, g: gm, w: wm, flip: flm, hops, err: totalErr, invDone: false });
      elsDirty = true;
      return true;
    };

    // Precompute r.M * hex[r.y].centre and det(r.M) < 0 for each neighbor edge in geo.nb so BFS checks cz in 3 muls.
    let nbCentres = geo._domNbCentres;
    let nbFlips = geo._domNbFlips;
    if (!nbCentres) {
      nbCentres = new Array(geo.nb.length);
      nbFlips = new Array(geo.nb.length);
      for (let y = 0; y < geo.nb.length; y++) {
        nbCentres[y] = [null, null];
        nbFlips[y] = [null, null];
        for (let par = 0; par < 2; par++) {
          const list = geo.nb[y][par];
          const arr = new Float64Array(list.length * 3);
          const fl = new Uint8Array(list.length);
          for (let k = 0; k < list.length; k++) {
            const r = list[k], c0 = geo.hex[r.y].centre, rM = r.M;
            arr[k * 3] = rM[0] * c0[0] + rM[1] * c0[1] + rM[2] * c0[2];
            arr[k * 3 + 1] = rM[3] * c0[0] + rM[4] * c0[1] + rM[5] * c0[2];
            arr[k * 3 + 2] = rM[6] * c0[0] + rM[7] * c0[1] + rM[8] * c0[2];
            fl[k] = det(rM) < 0 ? 1 : 0;
          }
          nbCentres[y][par] = arr;
          nbFlips[y][par] = fl;
        }
      }
      geo._domNbCentres = nbCentres;
      geo._domNbFlips = nbFlips;
    }

    // Fast flat-typed-array tile BFS reusing pooled tileSeen and precomputed nbCentres (preserves exact tilesWithin BFS order)
    const startC = apply(C0, geo.hex[domPants].centre);
    const closedPairs = new Set();
    const mc0 = M0ci[0], mc1 = M0ci[1], mc2 = M0ci[2], mc3 = M0ci[3], mc4 = M0ci[4], mc5 = M0ci[5], mc6 = M0ci[6], mc7 = M0ci[7], mc8 = M0ci[8];

    const processDomTileFlat = (bM, off, par, flipByte) => {
      if (!allowBothPar && par !== 0) return;
      const flip = flipByte !== 0;
      if (flip && !allowFlip) return;
      const a0 = bM[off], a1 = bM[off + 1], a2 = bM[off + 2];
      const a3 = bM[off + 3], a4 = bM[off + 4], a5 = bM[off + 5];
      const a6 = bM[off + 6], a7 = bM[off + 7], a8 = bM[off + 8];
      const g8 = a6 * mc2 + a7 * mc5 + a8 * mc8;
      if (!topFlip) {
        if (!(g8 > 1 + 1e-6) || !(g8 <= Z_FAR)) return;
        const g2 = a0 * mc2 + a1 * mc5 + a2 * mc8;
        const g5 = a3 * mc2 + a4 * mc5 + a5 * mc8;
        if (seen.hasXYZ(g2, g5, g8, flip)) return;
      }
      _gTmp[0] = a0 * mc0 + a1 * mc3 + a2 * mc6; _gTmp[1] = a0 * mc1 + a1 * mc4 + a2 * mc7; _gTmp[2] = a0 * mc2 + a1 * mc5 + a2 * mc8;
      _gTmp[3] = a3 * mc0 + a4 * mc3 + a5 * mc6; _gTmp[4] = a3 * mc1 + a4 * mc4 + a5 * mc7; _gTmp[5] = a3 * mc2 + a4 * mc5 + a5 * mc8;
      _gTmp[6] = a6 * mc0 + a7 * mc3 + a8 * mc6; _gTmp[7] = a6 * mc1 + a7 * mc4 + a8 * mc7; _gTmp[8] = g8;
      const oe = o21Err(_gTmp);
      const eb = 1e-13 * g8;
      takeFromMat(_gTmp, flip, 0, eb > oe ? eb : oe, oe);
      if (topFlip) {
        _domG1Tmp.set(_gTmp);
        mulInto(_gTmp, _domG1Tmp, topFlip);
        const flip2 = det(_gTmp) < 0;
        const oe2 = o21Err(_gTmp);
        const eb2 = 1e-13 * _gTmp[8];
        takeFromMat(_gTmp, flip2, 0, eb2 > oe2 ? eb2 : oe2, oe2);
      }
    };

    let prevSig = null;

    for (let rIdx = 0; rIdx < REACHES.length; rIdx++) {
      const reach = REACHES[rIdx];
      const z = Math.cosh(reach);

      tileSeen.clear();
      _v3[0] = startC[0]; _v3[1] = startC[1]; _v3[2] = startC[2];
      tileSeen.add(domPants, 0, _v3);
      _bfsY[0] = domPants;
      _bfsPar[0] = 0;
      _bfsFlip[0] = 0;
      _bfsM[0] = C0[0]; _bfsM[1] = C0[1]; _bfsM[2] = C0[2];
      _bfsM[3] = C0[3]; _bfsM[4] = C0[4]; _bfsM[5] = C0[5];
      _bfsM[6] = C0[6]; _bfsM[7] = C0[7]; _bfsM[8] = C0[8];
      let qLen = 1;
      if (rIdx === 0 && topFlip) processDomTileFlat(_bfsM, 0, 0, 0);

      for (let q = 0; q < qLen && qLen < 60000; q++) {
        const ty = _bfsY[q], tpar = _bfsPar[q], tfl = _bfsFlip[q];
        const off = q * 9;
        const m0 = _bfsM[off], m1 = _bfsM[off + 1], m2 = _bfsM[off + 2];
        const m3 = _bfsM[off + 3], m4 = _bfsM[off + 4], m5 = _bfsM[off + 5];
        const m6 = _bfsM[off + 6], m7 = _bfsM[off + 7], m8 = _bfsM[off + 8];
        const list = geo.nb[ty][tpar];
        const rcArr = nbCentres[ty][tpar];
        const flArr = nbFlips[ty][tpar];
        for (let k = 0; k < list.length; k++) {
          const rc0 = rcArr[k * 3], rc1 = rcArr[k * 3 + 1], rc2 = rcArr[k * 3 + 2];
          const cz = m6 * rc0 + m7 * rc1 + m8 * rc2;
          if (cz > z) continue;
          const r = list[k];
          _v3[0] = m0 * rc0 + m1 * rc1 + m2 * rc2;
          _v3[1] = m3 * rc0 + m4 * rc1 + m5 * rc2;
          _v3[2] = cz;
          if (!tileSeen.add(r.y, r.par, _v3)) continue;
          if (qLen >= _bfsCap) ensureBfsCap(qLen + 1);
          const nOff = qLen * 9;
          const rM = r.M;
          const b0 = rM[0], b1 = rM[1], b2 = rM[2], b3 = rM[3], b4 = rM[4], b5 = rM[5], b6 = rM[6], b7 = rM[7], b8 = rM[8];
          _bfsM[nOff]     = m0 * b0 + m1 * b3 + m2 * b6; _bfsM[nOff + 1] = m0 * b1 + m1 * b4 + m2 * b7; _bfsM[nOff + 2] = m0 * b2 + m1 * b5 + m2 * b8;
          _bfsM[nOff + 3] = m3 * b0 + m4 * b3 + m5 * b6; _bfsM[nOff + 4] = m3 * b1 + m4 * b4 + m5 * b7; _bfsM[nOff + 5] = m3 * b2 + m4 * b5 + m5 * b8;
          _bfsM[nOff + 6] = m6 * b0 + m7 * b3 + m8 * b6; _bfsM[nOff + 7] = m6 * b1 + m7 * b4 + m8 * b7; _bfsM[nOff + 8] = m6 * b2 + m7 * b5 + m8 * b8;
          const nfl = tfl ^ flArr[k];
          _bfsY[qLen] = r.y;
          _bfsPar[qLen] = r.par;
          _bfsFlip[qLen] = nfl;
          qLen++;
          if (r.y === domPants) processDomTileFlat(_bfsM, nOff, r.par, nfl);
          if (qLen >= 60000) break;
        }
      }

      let closedExact = false;
      if (els.length) {
        const baseNear = [];
        const ord0 = getSortedOrder();
        for (let i = 0; i < ord0.length && baseNear.length < 48; i++) {
          const e = els[ord0[i]];
          if (e.hops === 0) baseNear.push(e);
        }
        for (let round = 0; round < 3; round++) {
          const poly = clipKleinDomain(els, getSortedOrder());
          elsDirty = false;
          if (!poly) break;
          finalPoly = poly;
          if (isCompact) {
            let rim = 0;
            for (let i = 0; i < poly.own.length; i++) if (poly.own[i] < 0) rim++;
            if (rim === 0) {
              let allIn = true;
              for (let i = 0; i < poly.P.length; i++) {
                const pp = poly.P[i];
                if (!(pp[0] * pp[0] + pp[1] * pp[1] < 1 - 1e-12)) { allIn = false; break; }
              }
              if (allIn) {
                const area = polyAreaHyp(poly.P.map(kleinToHyp));
                if (Math.abs(area - surfArea) < 1e-3 * (1 + surfArea)) {
                  closedExact = true;
                  break;
                }
              }
            }
          }
          const ownerSeen = new Set();
          const owners = [];
          for (let i = 0; i < poly.own.length; i++) {
            const q = poly.own[i];
            if (q >= 0 && !ownerSeen.has(q)) {
              ownerSeen.add(q);
              owners.push(els[q]);
            }
          }
          const before = els.length;

          for (let oi = 0; oi < owners.length; oi++) {
            const a = owners[oi];
            if (a.invDone) continue;
            a.invDone = true;
            const ag = a.g;
            const iw0 = -ag[6], iw1 = -ag[7], iw2 = ag[8];
            if (iw2 > 1 + 1e-6 && iw2 <= Z_FAR && !seen.hasXYZ(iw0, iw1, iw2, a.flip)) {
              _mTmp[0] = ag[0]; _mTmp[1] = ag[3]; _mTmp[2] = iw0;
              _mTmp[3] = ag[1]; _mTmp[4] = ag[4]; _mTmp[5] = iw1;
              _mTmp[6] = -ag[2]; _mTmp[7] = -ag[5]; _mTmp[8] = iw2;
              takeFromMat(_mTmp, a.flip, a.hops, a.err * 2);
            }
          }

          for (let oi = 0; oi < owners.length; oi++) {
            const a = owners[oi];
            if (a.hops > 1) continue;
            const ag = a.g, aid = a.id, aFlip = a.flip, aErr = a.err, aHops1 = a.hops + 1;
            const a0 = ag[0], a1 = ag[1], a2 = ag[2], a3 = ag[3], a4 = ag[4], a5 = ag[5], a6 = ag[6], a7 = ag[7], a8 = ag[8];
            const aBase = aid * 32768;
            for (let bi = 0; bi < baseNear.length; bi++) {
              const b = baseNear[bi];
              const pk = aBase + b.id;
              if (closedPairs.has(pk)) continue;
              closedPairs.add(pk);
              const bg = b.g;
              const b0 = bg[0], b1 = bg[1], b2 = bg[2], b3 = bg[3], b4 = bg[4], b5 = bg[5], b6 = bg[6], b7 = bg[7], b8 = bg[8];
              const prod8 = a8 * b8;
              const baseErr = aErr + b.err + 1e-13 * prod8;
              const flipAB = aFlip !== b.flip;

              // Candidate 1: a.g * b.g (check g[8], errG, and seen.hasXYZ before full 3x3 mul!)
              const g1_8 = a6 * b2 + a7 * b5 + a8 * b8;
              if (g1_8 > 1 + 1e-5 && g1_8 <= Z_FAR) {
                const errG = (prod8 / (g1_8 > 1 ? g1_8 : 1)) * baseErr;
                if (errG <= 1e-6) {
                  const g1_2 = a0 * b2 + a1 * b5 + a2 * b8;
                  const g1_5 = a3 * b2 + a4 * b5 + a5 * b8;
                  if (!seen.hasXYZ(g1_2, g1_5, g1_8, flipAB)) {
                    mulInto(_gTmp, ag, bg);
                    takeFromMat(_gTmp, flipAB, aHops1, errG);
                  }
                }
              }

              // Candidate 2: b.g * a.g
              const g2_8 = b6 * a2 + b7 * a5 + b8 * a8;
              if (g2_8 > 1 + 1e-5 && g2_8 <= Z_FAR) {
                const errG = (prod8 / (g2_8 > 1 ? g2_8 : 1)) * baseErr;
                if (errG <= 1e-6) {
                  const g2_2 = b0 * a2 + b1 * a5 + b2 * a8;
                  const g2_5 = b3 * a2 + b4 * a5 + b5 * a8;
                  if (!seen.hasXYZ(g2_2, g2_5, g2_8, flipAB)) {
                    mulInto(_gTmp, bg, ag);
                    takeFromMat(_gTmp, flipAB, aHops1, errG);
                  }
                }
              }
            }
          }
          if (els.length === before || els.length > 20000) break;
        }
      }

      if (!closedExact && (elsDirty || !finalPoly)) {
        finalPoly = clipKleinDomain(els, getSortedOrder());
        elsDirty = false;
      }
      if (!finalPoly) continue;
      if (closedExact) break;

      let rimEdges = 0;
      const ownerSet = new Set();
      for (let i = 0; i < finalPoly.own.length; i++) {
        const o = finalPoly.own[i];
        if (o < 0) rimEdges++;
        else ownerSet.add(o);
      }
      const ownerSig = [...ownerSet].sort((a, b) => a - b).join(',');

      if (isCompact) {
        if (rimEdges === 0) {
          let insideAll = true;
          for (let i = 0; i < finalPoly.P.length; i++) {
            const pp = finalPoly.P[i];
            if (!(pp[0] * pp[0] + pp[1] * pp[1] < 1 - 1e-12)) { insideAll = false; break; }
          }
          if (insideAll) {
            const polyArea = polyAreaHyp(finalPoly.P.map(kleinToHyp));
            if (Math.abs(polyArea - surfArea) < 1e-3 * (1 + surfArea)) break;
          }
          if (prevSig !== null && ownerSig === prevSig) break;
        }
      } else if (reach >= 6.8 && prevSig !== null && ownerSig === prevSig && ((st.F || 0) > 0 || rimEdges === 0)) {
        break;
      }

      prevSig = ownerSig;
    }
  } finally {
    releaseSeen(seen);
    releaseTileSet(tileSeen);
  }

  // Extract owner walls and ensure every selected wall's inverse is included if distinct.
  const wallSeen = acquireSeen(2e-3, 128);
  const selected = [];
  try {
    wallSeen.addXYZ(0, 0, 1, false);
    const addWall = (g) => {
      tidyExactInto(_gTidy, g);
      const w0 = _gTidy[2], w1 = _gTidy[5], w2 = _gTidy[8];
      if (!(w2 > 1 + 1e-6)) return;
      const flip = det(_gTidy) < 0;
      if (wallSeen.addXYZ(w0, w1, w2, flip)) {
        const gm = [_gTidy[0], _gTidy[1], w0, _gTidy[3], _gTidy[4], w1, _gTidy[6], _gTidy[7], w2];
        _mTmp[0] = gm[0]; _mTmp[1] = gm[3]; _mTmp[2] = -gm[6];
        _mTmp[3] = gm[1]; _mTmp[4] = gm[4]; _mTmp[5] = -gm[7];
        _mTmp[6] = -gm[2]; _mTmp[7] = -gm[5]; _mTmp[8] = gm[8];
        tidyExactInto(_gTidy, _mTmp);
        const gInv = [_gTidy[0], _gTidy[1], _gTidy[2], _gTidy[3], _gTidy[4], _gTidy[5], _gTidy[6], _gTidy[7], _gTidy[8]];
        selected.push({ w: [w0, w1, w2], g: gm, gInv, flip });
      }
    };

    if (finalPoly) {
      const used = new Set();
      for (let i = 0; i < finalPoly.own.length; i++) {
        const q = finalPoly.own[i];
        if (q >= 0 && !used.has(q)) {
          used.add(q);
          const e = els[q];
          addWall(e.g);
          addWall(inv(e.g));
        }
      }
    }
  } finally {
    releaseSeen(wallSeen);
  }

  selected.sort((a, b) => a.w[2] - b.w[2]);
  const walls = selected.slice(0, MAX_FLUID_WALLS);
  if (!walls.length) return null;

  let rimEdges = 0;
  let rMaxKlein = 0;
  let rMaxP = 0;
  if (finalPoly) {
    for (let i = 0; i < finalPoly.own.length; i++) {
      if (finalPoly.own[i] < 0) rimEdges++;
    }
    for (let i = 0; i < finalPoly.P.length; i++) {
      const p = finalPoly.P[i];
      const rK = Math.hypot(p[0], p[1]);
      if (rK > rMaxKlein) rMaxKlein = rK;
      if (rK < 0.9999) {
        const rP = rK / (1 + Math.sqrt(Math.max(0, 1 - rK * rK)));
        if (rP > rMaxP) rMaxP = rP;
      }
    }
  }

  const hasIdeal = rimEdges > 0 || rMaxKlein > 0.9985;
  const rBox = hasIdeal ? 0.97 : Math.min(0.96, Math.max(rMaxP * 1.14, rMaxP + 0.06));
  if ((st.F || 0) > 0 || !(surfArea > 0.2)) surfArea = Math.max(2.5, surfArea);
  const splatRadius = Math.max(0.075, Math.min((rMaxP > 0.70 || walls.length >= 16) ? 0.15 : 0.22, 0.115 * Math.sqrt(surfArea / Math.PI)));

  let domCenter = [0, 0];
  let domHalf = [rBox, rBox];
  if (finalPoly && finalPoly.P && finalPoly.P.length) {
    const kleinToPoincare = (p) => {
      const r2 = p[0] * p[0] + p[1] * p[1];
      const d = 1 + Math.sqrt(Math.max(0, 1 - r2));
      return [p[0] / d, p[1] / d];
    };
    let minX = 0, maxX = 0, minY = 0, maxY = 0;
    const includePt = (pt) => {
      if (pt[0] < minX) minX = pt[0];
      if (pt[0] > maxX) maxX = pt[0];
      if (pt[1] < minY) minY = pt[1];
      if (pt[1] > maxY) maxY = pt[1];
    };
    const P = finalPoly.P;
    const own = finalPoly.own;
    const nPoly = P.length;
    for (let i = 0; i < nPoly; i++) {
      const a = P[i];
      const b = P[(i + 1) % nPoly];
      includePt(kleinToPoincare(a));
      if (own[i] < 0) {
        const ang0 = Math.atan2(a[1], a[0]);
        let dAng = Math.atan2(b[1], b[0]) - ang0;
        if (dAng <= -Math.PI) dAng += 2 * Math.PI;
        else if (dAng > Math.PI) dAng -= 2 * Math.PI;
        for (let k = 1; k <= 4; k++) {
          const ang = ang0 + (k / 5) * dAng;
          includePt([Math.cos(ang), Math.sin(ang)]);
        }
      } else {
        includePt(kleinToPoincare([0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1])]));
      }
    }
    const padX = Math.max(0.04, 0.07 * (maxX - minX));
    const padY = Math.max(0.04, 0.07 * (maxY - minY));
    const x0 = Math.max(-0.98, minX - padX);
    const x1 = Math.min(0.98, maxX + padX);
    const y0 = Math.max(-0.98, minY - padY);
    const y1 = Math.min(0.98, maxY + padY);
    let cx = 0.5 * (x0 + x1);
    let cy = 0.5 * (y0 + y1);
    let hx = Math.max(0.08, 0.5 * (x1 - x0));
    let hy = Math.max(0.08, 0.5 * (y1 - y0));
    const MAX_BOX_ASPECT = 2.5;
    if (hy > MAX_BOX_ASPECT * hx) {
      hx = Math.min(0.98, hy / MAX_BOX_ASPECT);
      cx = Math.max(-0.98 + hx, Math.min(0.98 - hx, cx));
    }
    if (hx > MAX_BOX_ASPECT * hy) {
      hy = Math.min(0.98, hx / MAX_BOX_ASPECT);
      cy = Math.max(-0.98 + hy, Math.min(0.98 - hy, cy));
    }
    domCenter = [cx, cy];
    domHalf = [hx, hy];
  }

  const domainOut = {
    kind: 'H',
    key,
    domPants,
    p0,
    C0,
    C0inv,
    walls,
    rMaxP,
    rBox,
    domCenter,
    domHalf,
    hasIdeal,
    cusps: [],
    splatRadius,
    area: ownArea === null ? surfArea : ownArea,
  };

  if (cusped(st)) {
    domainOut.cusps = extractDomainCusps(st, geo, domPants, C0, domainOut);
    if (domainOut.cusps.length > 0 && finalPoly && finalPoly.P && finalPoly.P.length >= 3) {
      tightenCuspedCoreBox(domainOut, finalPoly);
    }
  }

  return domainOut;
}

/**
 * Shrink `domCenter`/`domHalf` on cusped hyperbolic domains to tightly enclose the non-cusp core
 * (`bestS <= 1.25` under the active `domainOut.cusps` horocyclic frames). Deep cusp tips (`s > 0.95`)
 * are rendered and simulated exclusively by `fluid-cusp-gl.js`, so excluding them from the base
 * Poincaré box dramatically increases base dye/velocity resolution (e.g. `*∞∞∞` Klein & `23∞`).
 */
function tightenCuspedCoreBox(domainOut, finalPoly) {
  const cusps = domainOut.cusps;
  if (!cusps || !cusps.length) return;
  const CORE_S_MAX = 1.25; // coupling ends at s=0.56, display blends 0->1 over s in [0.60, 0.95]
  const kleinToPoincare = (p) => {
    const r2 = p[0] * p[0] + p[1] * p[1];
    const d = 1 + Math.sqrt(Math.max(0, 1 - r2));
    return [p[0] / d, p[1] / d];
  };
  const bestCuspS = (pHyp) => {
    let best = -1e9;
    for (let k = 0; k < cusps.length; k++) {
      const q = apply(cusps[k].Finv, pHyp);
      const denom = q[1] + q[2];
      if (denom > 1e-9) {
        const s = Math.log(1 / denom);
        if (s > best) best = s;
      }
    }
    return best;
  };
  const poincareToHyp = (z) => {
    const r2 = z[0] * z[0] + z[1] * z[1];
    const denom = Math.max(1e-7, 1 - r2);
    return [(2 * z[0]) / denom, (2 * z[1]) / denom, (1 + r2) / denom];
  };

  let minX = 0, maxX = 0, minY = 0, maxY = 0;
  const includeZ = (z) => {
    if (!Number.isFinite(z[0]) || !Number.isFinite(z[1])) return;
    if (z[0] < minX) minX = z[0];
    if (z[0] > maxX) maxX = z[0];
    if (z[1] < minY) minY = z[1];
    if (z[1] > maxY) maxY = z[1];
  };
  const tryIncludeZ = (z) => {
    const r2 = z[0] * z[0] + z[1] * z[1];
    if (r2 >= 0.9998) {
      // Pull slightly inside disc to evaluate cusp height cleanly
      const sc = 0.999 / Math.sqrt(r2);
      const zIn = [z[0] * sc, z[1] * sc];
      if (bestCuspS(poincareToHyp(zIn)) <= CORE_S_MAX) includeZ(z);
      return;
    }
    if (bestCuspS(poincareToHyp(z)) <= CORE_S_MAX) includeZ(z);
  };

  const P = finalPoly.P;
  const own = finalPoly.own;
  const nPoly = P.length;
  for (let i = 0; i < nPoly; i++) {
    const a = P[i];
    const b = P[(i + 1) % nPoly];
    if (own[i] < 0) {
      // Funnel ideal arc: keep all points not covered by an active cusp patch
      const ang0 = Math.atan2(a[1], a[0]);
      let dAng = Math.atan2(b[1], b[0]) - ang0;
      if (dAng <= -Math.PI) dAng += 2 * Math.PI;
      else if (dAng > Math.PI) dAng -= 2 * Math.PI;
      for (let k = 0; k <= 8; k++) {
        const ang = ang0 + (k / 8) * dAng;
        tryIncludeZ([Math.cos(ang), Math.sin(ang)]);
      }
    } else {
      // Geodesic edge (straight in Klein): walk densely so cusp cutoff intersection is captured accurately
      for (let k = 0; k <= 24; k++) {
        const t = k / 24;
        const kp = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
        tryIncludeZ(kleinToPoincare(kp));
      }
    }
  }

  // Also include every active cusp's s = 1.15 horocycle arc inside the Dirichlet domain so the full
  // base<->cusp coupling & display blend zone (s in [-0.22, 0.95]) is strictly covered.
  const yBand = Math.exp(1.15);
  const inv2y = 0.5 / yBand;
  const y2 = yBand * yBand;
  for (let k = 0; k < cusps.length; k++) {
    const F = cusps[k].F;
    for (let j = 0; j < 16; j++) {
      const x = (j + 0.5) / 16;
      const x2 = x * x;
      const pLoc = [2 * x * inv2y, (1 - x2 - y2) * inv2y, (1 + x2 + y2) * inv2y];
      const pDom = apply(F, pLoc);
      // Only include horocycle samples lying inside (or within small tolerance of) the Dirichlet polygon
      let inside = true;
      for (let w = 0; w < domainOut.walls.length; w++) {
        const ww = domainOut.walls[w].w;
        const dot = pDom[0] * ww[0] + pDom[1] * ww[1] - pDom[2] * ww[2];
        if (-dot < pDom[2] - 1e-4) { inside = false; break; }
      }
      if (inside) {
        const z = toDisc(pDom);
        includeZ(z);
      }
    }
  }

  const oldCx = domainOut.domCenter[0];
  const oldCy = domainOut.domCenter[1];
  const oldHx = domainOut.domHalf[0];
  const oldHy = domainOut.domHalf[1];
  const oldX0 = oldCx - oldHx;
  const oldX1 = oldCx + oldHx;
  const oldY0 = oldCy - oldHy;
  const oldY1 = oldCy + oldHy;

  const padX = Math.max(0.04, 0.06 * (maxX - minX));
  const padY = Math.max(0.04, 0.06 * (maxY - minY));
  const x0 = Math.max(oldX0, Math.max(-0.98, minX - padX));
  const x1 = Math.min(oldX1, Math.min(0.98, maxX + padX));
  const y0 = Math.max(oldY0, Math.max(-0.98, minY - padY));
  const y1 = Math.min(oldY1, Math.min(0.98, maxY + padY));
  if (!(x1 > x0 + 0.12) || !(y1 > y0 + 0.12)) return;

  let cx = 0.5 * (x0 + x1);
  let cy = 0.5 * (y0 + y1);
  let hx = Math.max(0.08, 0.5 * (x1 - x0));
  let hy = Math.max(0.08, 0.5 * (y1 - y0));
  const MAX_BOX_ASPECT = 2.5;
  if (hy > MAX_BOX_ASPECT * hx) {
    hx = Math.min(0.98, hy / MAX_BOX_ASPECT);
    cx = Math.max(-0.98 + hx, Math.min(0.98 - hx, cx));
  }
  if (hx > MAX_BOX_ASPECT * hy) {
    hy = Math.min(0.98, hx / MAX_BOX_ASPECT);
    cy = Math.max(-0.98 + hy, Math.min(0.98 - hy, cy));
  }
  // Only adopt if strictly smaller area (never enlarge an already tight box)
  if (hx * hy < oldHx * oldHy - 1e-4) {
    domainOut.domCenter = [cx, cy];
    domainOut.domHalf = [hx, hy];
  }
}

/**
 * Extract canonical horocyclic cusp / ideal-corner frames in domain hyperboloid coordinates (up to MAX_FLUID_CUSPS).
 * In each cusp's canonical frame F, the ideal tip sits at (0, -1, 1), horocycle height is y = 1 / (p.y + p.z) = e^s,
 * horizontal coordinate is x = p.x * y (period 1 for cusps; mirrors at x = 0 and x = 0.5 for ideal corners).
 */
function extractDomainCusps(st, geo, domPants, C0, domain) {
  const M = new Array(st.pants.length).fill(null);
  M[domPants] = C0.slice();
  const todo = [domPants];
  for (let head = 0; head < todo.length; head++) {
    const y = todo[head];
    for (let i = 0; i < 3; i++) {
      const e = st.pants[y][i];
      if (e.c === undefined || e.twin || st.cuts[e.c].mir !== undefined || st.cuts[e.c].cross !== undefined) continue;
      const sPair = geo.sides[e.c];
      const o = sPair[0].y === y && sPair[0].i === i ? sPair[1] : sPair[0];
      if (M[o.y]) continue;
      M[o.y] = mul(M[y], geo.glueOf[y + ':' + i]);
      todo.push(o.y);
    }
  }
  const seen = new Set();
  const cusps = [];
  // Canonical test point at (x = 0.25, y = 3.0) inside the cusp: fromXY(0.25, 3.0)
  const testPt = [0.25 / 3, (1 - 0.0625 - 9) / 6, (1 + 0.0625 + 9) / 6];
  for (let y = 0; y < st.pants.length; y++) {
    const pp = st.pants[y];
    const H = geo.hex[y];
    if (!H || !H.end || !M[y]) continue;
    const top = !!(pp[1] && pp[1].twin);
    for (let i = 0; i < 3; i++) {
      const e = pp[i];
      const end = H.end[i];
      if (!end || end.kind !== 'cusp' || e.twin) continue;
      const isIdeal = e.k !== undefined;
      const cKey = isIdeal ? `k:${e.k}` : `f:${e.f}`;
      if (seen.has(cKey)) continue;
      seen.add(cKey);
      const localK = isIdeal && top ? mul(end.K, horo(0.25)) : end.K;
      const Fraw = mul(M[y], localK);
      const folded = foldPoint(domain, apply(Fraw, testPt));
      const F = tidy(mul(folded.M, Fraw));
      if (!F.every(Number.isFinite)) continue;
      const Finv = tidy(inv(F));
      if (!Finv.every(Number.isFinite)) continue;
      const tip = apply(F, [0, -1, 1]);
      cusps.push({
        key: cKey,
        ideal: isIdeal,
        F,
        Finv,
        flip: det(F) < 0,
        tipZ: tip[2],
      });
    }
  }
  if (cusps.length > MAX_FLUID_CUSPS) {
    cusps.sort((a, b) => a.tipZ - b.tipZ);
    return cusps.slice(0, MAX_FLUID_CUSPS);
  }
  return cusps;
}

/**
 * Float64 greedy Dirichlet descent folding `q` into `domain`.
 */
const _fpM0 = new Float64Array(9), _fpM1 = new Float64Array(9);
export function foldPoint(domain, q, maxSteps = 48) {
  let q0 = q[0], q1 = q[1], q2 = Math.hypot(1, q0, q1);
  let flip = false;
  let steps = 0;
  const walls = domain.walls || [];
  let mCur = _fpM0, mNxt = _fpM1;
  mCur[0] = 1; mCur[1] = 0; mCur[2] = 0;
  mCur[3] = 0; mCur[4] = 1; mCur[5] = 0;
  mCur[6] = 0; mCur[7] = 0; mCur[8] = 1;

  for (let s = 0; s < maxSteps; s++) {
    let bestWall = null;
    let bestZn = q2;
    for (let i = 0; i < walls.length; i++) {
      const wall = walls[i];
      const w = wall.w;
      const zn = q2 * w[2] - q0 * w[0] - q1 * w[1];
      if (zn < bestZn) {
        bestZn = zn;
        bestWall = wall;
      }
    }
    if (!bestWall || !(bestZn < q2 - 1e-9 * q2)) break;
    const gi = bestWall.gInv;
    const n0 = gi[0] * q0 + gi[1] * q1 + gi[2] * q2;
    const n1 = gi[3] * q0 + gi[4] * q1 + gi[5] * q2;
    q0 = n0;
    q1 = n1;
    q2 = Math.hypot(1, n0, n1);
    mulInto(mNxt, gi, mCur);
    const tmp = mCur; mCur = mNxt; mNxt = tmp;
    flip = flip !== bestWall.flip;
    steps++;
  }

  return {
    q: [q0, q1, q2],
    M: [mCur[0], mCur[1], mCur[2], mCur[3], mCur[4], mCur[5], mCur[6], mCur[7], mCur[8]],
    flip,
    steps,
  };
}

/**
 * Picture-to-domain transport matrix (bounded near the domain origin even after large panning).
 */
export function picToDomMatrix(model, domain) {
  if (domain.kind === 'S') {
    return {
      kind: 'S',
      view: model.st.view.slice(),
      peircePan: model.st.peircePan ? model.st.peircePan.slice() : [0, 0],
    };
  }
  if (domain.kind === 'E') {
    return { kind: 'E', Vi: invE(model.st.view) };
  }
  const geo = model.geo || geometry(model.st);
  let T = mul(domain.C0, inv(geo.M[domain.domPants]));
  const walls = domain.walls || [];
  for (let s = 0; s < 64; s++) {
    const o0 = T[2], o1 = T[5], o2 = T[8];
    let bestWall = null;
    let bestZn = o2;
    for (let i = 0; i < walls.length; i++) {
      const wall = walls[i];
      const w = wall.w;
      const zn = o2 * w[2] - o0 * w[0] - o1 * w[1];
      if (zn < bestZn) {
        bestZn = zn;
        bestWall = wall;
      }
    }
    if (!bestWall || !(bestZn < o2 - 1e-9 * o2)) break;
    T = tidy(mul(bestWall.gInv, T));
  }
  T = tidy(T);
  return { kind: 'H', M: T, flip: det(T) < 0 };
}

/**
 * The picture a frame ago, for the fluid's shutter (fluid-gl.js, render's `before`): what picToDomMatrix gave then,
 * `was`, carried to stand beside what it gives now, `now`, and how far the picture went between the two.
 *
 * In the hyperbolic plane picToDomMatrix takes the middle of the picture home, so two frames either side of a wall
 * of the fluid's domain differ by an element of the group and not by a small motion (and the page may take another
 * copy of the surface for its own at any frame). The ink is the same in every copy: so the earlier matrix is tried
 * as it is and carried into the copies of the domain that stand near the middle of this frame's picture, and the one
 * that stands nearest to this frame's is taken.
 *
 * `travel` is the farthest that five points of the picture went (its middle and four points 0.6 of the way out), in
 * the picture's own units: the disc's radius, the sphere's radius, the plane's unit. Null when the two are not of
 * one kind, or when the picture went farther than a picture does in one frame (it was set down somewhere else).
 */
export function picToDomBefore(now, was, domain = null) {
  if (!now || !was || now.kind !== was.kind) return null;
  const far = (pts, f, lim) => {
    let t = 0;
    for (const z of pts) { const w = f(z), d = Math.hypot(w[0] - z[0], w[1] - z[1]); if (!(d <= lim)) return -1; if (d > t) t = d; }
    return t;
  };
  const ring = (r) => [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]];
  if (now.kind === 'H') {
    if (!now.M || !was.M) return null;
    const pts = ring(0.6).map((z) => ({ z, q: apply(now.M, fromDisc(z[0], z[1])) }));
    // (a point of the disc, z: what stands there now stood at inv(B) M z a frame ago)
    const tryB = (B, lim) => {
      const Bi = inv(B);
      let t = 0;
      for (const { z, q } of pts) { const w = toDisc(apply(Bi, q)), d = Math.hypot(w[0] - z[0], w[1] - z[1]); if (!(d <= lim)) return -1; if (d > t) t = d; }
      return t;
    };
    let best = was.M, travel = tryB(was.M, 0.5);
    const walls = (domain && domain.walls) || [];
    if (!walls.length || (travel >= 0 && travel < 1e-9)) return travel < 0 ? null : { kind: 'H', M: best, travel };
    // The copies of the domain to try. The domain is the part of the plane nearer to its own middle O than to any
    // image g O of it, and both frames have the middle of the picture inside it: c now, and c' a frame ago. If the
    // picture went a distance e in between, then for the element h that carries the earlier matrix beside this one
    // h c' is within e of c, so c is no farther from h O than d(c, O) + 2 e. The copies h D that near are walked
    // from the domain itself outwards, over one wall at a time (u is c as the copy h D sees it; over the wall of g
    // stands the copy h g D). A small reach first, which a drag never leaves: a few copies at most. A throw gets a
    // second, wider walk. A small domain (237, *732) is left over two or three walls in one frame of a fast drag.
    const c = apply(now.M, ORIGIN), d0 = Math.acosh(Math.max(1, c[2]));
    const same = (A, B) => { for (let i = 0; i < 9; i++) if (Math.abs(A[i] - B[i]) > 1e-6 * (1 + Math.abs(A[8]))) return false; return true; };
    for (const [reach, enough, most] of [[0.2, 0.2, 40], [0.6, 0.5, 72]]) {
      const lim = Math.cosh(d0 + 2 * reach), seen = [I3];
      let level = [{ h: I3, u: c }];
      for (let depth = 0; depth < 4 && level.length && seen.length < most; depth++) {
        const next = [];
        for (const node of level) {
          for (const wall of walls) {
            if (seen.length >= most) break;
            const u = apply(wall.gInv, node.u);
            if (!(u[2] <= lim)) continue;
            const h = mul(node.h, wall.g);
            if (seen.some((x) => same(x, h))) continue;
            seen.push(h);
            const B = tidy(mul(h, was.M)), t = tryB(B, travel < 0 ? 0.5 : travel);
            if (t >= 0 && (travel < 0 || t < travel)) { travel = t; best = B; }
            next.push({ h, u });
          }
        }
        level = next;
      }
      if (travel >= 0 && travel <= enough) break;
    }
    return travel < 0 ? null : { kind: 'H', M: best, travel };
  }
  if (now.kind === 'E') {
    if (!now.Vi || !was.Vi) return null;
    const V = invE(was.Vi), A = now.Vi;
    const travel = far(ring(1.4), (z) => { const x = A[0] * z[0] + A[1] * z[1] + A[2], y = A[3] * z[0] + A[4] * z[1] + A[5]; return [V[0] * x + V[1] * y + V[2], V[3] * x + V[4] * y + V[5]]; }, 1.2);
    return travel < 0 ? null : { kind: 'E', Vi: was.Vi, travel };
  }
  if (now.kind === 'S') {
    if (!now.view || !was.view) return null;
    const A = now.view, B = was.view;
    // (a point of the picture, p: the point of the sphere there is transpose(A) p, and a frame ago it was drawn at B of that)
    let travel = far(ring(0.6), (z) => {
      const p = [z[0], z[1], Math.sqrt(Math.max(0, 1 - z[0] * z[0] - z[1] * z[1]))];
      const w = [A[0] * p[0] + A[3] * p[1] + A[6] * p[2], A[1] * p[0] + A[4] * p[1] + A[7] * p[2], A[2] * p[0] + A[5] * p[1] + A[8] * p[2]];
      return [B[0] * w[0] + B[1] * w[1] + B[2] * w[2], B[3] * w[0] + B[4] * w[1] + B[5] * w[2]];
    }, 0.72);
    if (travel < 0) return null;
    let panBefore = was.peircePan ? was.peircePan.slice() : [0, 0];
    if (now.peircePan && was.peircePan) {
      let dux = was.peircePan[0] - now.peircePan[0];
      let duy = was.peircePan[1] - now.peircePan[1];
      if (dux > PEIRCE_TILE) dux -= PEIRCE_PERIOD; else if (dux < -PEIRCE_TILE) dux += PEIRCE_PERIOD;
      if (duy > PEIRCE_TILE) duy -= PEIRCE_PERIOD; else if (duy < -PEIRCE_TILE) duy += PEIRCE_PERIOD;
      const panD = Math.hypot(dux, duy);
      if (panD > 1.4) return null;
      panBefore = [now.peircePan[0] + dux, now.peircePan[1] + duy];
      travel = Math.max(travel, panD * 0.55);
    }
    return { kind: 'S', view: was.view, peircePan: panBefore, travel };
  }
  return null;
}

function psuToSO21Local(g) {
  const ar = g[0], ai = g[1], br = g[2], bi = g[3], s = g[4] ? -1 : 1;
  const n2 = ar * ar + ai * ai - br * br - bi * bi;
  const k = n2 > 1e-30 ? 1 / Math.sqrt(n2) : 1;
  const a0 = ar * k, a1 = ai * k, b0 = br * k, b1 = bi * k;
  const a2r = a0 * a0 - a1 * a1, a2i = 2 * a0 * a1;
  const b2r = b0 * b0 - b1 * b1, b2i = 2 * b0 * b1;
  return [
    a2r + b2r, s * (b2i - a2i), 2 * (a0 * b0 - a1 * b1),
    a2i + b2i, s * (a2r - b2r), 2 * (a0 * b1 + a1 * b0),
    2 * (a0 * b0 + a1 * b1), s * 2 * (a0 * b1 - a1 * b0), a0 * a0 + a1 * a1 + b0 * b0 + b1 * b1,
  ];
}

function mul3Local(A, B) {
  return [
    A[0] * B[0] + A[1] * B[3] + A[2] * B[6], A[0] * B[1] + A[1] * B[4] + A[2] * B[7], A[0] * B[2] + A[1] * B[5] + A[2] * B[8],
    A[3] * B[0] + A[4] * B[3] + A[5] * B[6], A[3] * B[1] + A[4] * B[4] + A[5] * B[7], A[3] * B[2] + A[4] * B[5] + A[5] * B[8],
    A[6] * B[0] + A[7] * B[3] + A[8] * B[6], A[6] * B[1] + A[7] * B[4] + A[8] * B[7], A[6] * B[2] + A[7] * B[5] + A[8] * B[8],
  ];
}

function maxDiff9(A, B) {
  let m = 0;
  for (let i = 0; i < 9; i++) {
    const d = Math.abs(A[i] - B[i]);
    if (d > m) m = d;
  }
  return m;
}

/**
 * Exact frame-delta counterpart to `picToDomBefore(now, was, domain)`: computes the earlier
 * picture-to-domain transform directly from the accumulated group-motion delta `exactStepMat`
 * rather than shortest-BFS `0.5`-radius guessing (preventing tile aliasing and mid-scroll `apart`
 * drops on small domains such as `*238`, `*288`, `237` during fast flicks >= 0.5 disc radii/frame).
 * Falls back to `picToDomBefore(now, was, domain)` when no exact delta is supplied.
 */
export function picToDomBeforeExact(now, was, exactStepMat, domain = null) {
  if (!now) return null;
  if (was && was.kind !== now.kind) return null;
  if (exactStepMat == null) return picToDomBefore(now, was, domain);

  if (now.kind === 'H') {
    if (!now.M) return null;
    const raw = (Array.isArray(exactStepMat) || ArrayBuffer.isView(exactStepMat))
      ? exactStepMat
      : (exactStepMat.deltaH || exactStepMat.S || exactStepMat.frameAccH || null);
    if (!raw) return picToDomBefore(now, was, domain);
    let S = null;
    if (raw.length === 9) S = raw;
    else if (raw.length === 4 || raw.length === 5) S = psuToSO21Local(raw);
    if (!S) return picToDomBefore(now, was, domain);
    for (let i = 0; i < 9; i++) if (!Number.isFinite(S[i])) return null;
    const B = tidy(mul(now.M, S));
    for (let i = 0; i < 9; i++) if (!Number.isFinite(B[i])) return null;
    const Bi = inv(B);
    let travel = 0;
    for (const z of [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) {
      const q = apply(now.M, fromDisc(z[0], z[1]));
      const w = toDisc(apply(Bi, q));
      const d = Math.hypot(w[0] - z[0], w[1] - z[1]);
      if (!Number.isFinite(d)) return null;
      if (d > travel) travel = d;
    }
    return { kind: 'H', M: B, travel };
  }

  if (now.kind === 'E') {
    if (!now.Vi) return null;
    const raw = (Array.isArray(exactStepMat) || ArrayBuffer.isView(exactStepMat))
      ? exactStepMat
      : (exactStepMat.deltaE || exactStepMat.frameAccE || null);
    if (!raw) return picToDomBefore(now, was, domain);
    let D = null;
    if (raw.length === 4) D = [raw[0], -raw[1], raw[2], raw[1], raw[0], raw[3], 0, 0, 1];
    else if (raw.length === 9) D = raw;
    if (!D) return picToDomBefore(now, was, domain);
    for (let i = 0; i < 9; i++) if (!Number.isFinite(D[i])) return null;
    const B = mul3Local(now.Vi, D);
    for (let i = 0; i < 9; i++) if (!Number.isFinite(B[i])) return null;
    const V = invE(B), A = now.Vi;
    let travel = 0;
    for (const z of [[0, 0], [1.4, 0], [-1.4, 0], [0, 1.4], [0, -1.4]]) {
      const x = A[0] * z[0] + A[1] * z[1] + A[2];
      const y = A[3] * z[0] + A[4] * z[1] + A[5];
      const wx = V[0] * x + V[1] * y + V[2];
      const wy = V[3] * x + V[4] * y + V[5];
      const d = Math.hypot(wx - z[0], wy - z[1]);
      if (!Number.isFinite(d)) return null;
      if (d > travel) travel = d;
    }
    return { kind: 'E', Vi: B, travel };
  }

  if (now.kind === 'S') {
    if (!now.view) return null;
    let viewBefore = null;
    let peircePanSrc = (was && was.peircePan) || null;
    if (Array.isArray(exactStepMat) || ArrayBuffer.isView(exactStepMat)) {
      if (exactStepMat.length === 9) {
        if (was && was.view) {
          if (maxDiff9(exactStepMat, was.view) < 1e-4) viewBefore = exactStepMat;
          else if (maxDiff9(mul3Local(exactStepMat, was.view), now.view) < 1e-4) viewBefore = mul3Local(transpose3(exactStepMat), now.view);
          else viewBefore = exactStepMat;
        } else {
          viewBefore = exactStepMat;
        }
      }
    } else if (typeof exactStepMat === 'object') {
      if (exactStepMat.prevView || exactStepMat.view) {
        viewBefore = exactStepMat.prevView || exactStepMat.view;
      } else if (exactStepMat.deltaS || exactStepMat.R) {
        const R = exactStepMat.deltaS || exactStepMat.R;
        if (R.length === 9) viewBefore = mul3Local(transpose3(R), now.view);
      } else if (was && was.view) {
        viewBefore = was.view;
      }
      if (exactStepMat.prevPeircePan || exactStepMat.peircePan) {
        peircePanSrc = exactStepMat.prevPeircePan || exactStepMat.peircePan;
      }
    }
    if (!viewBefore || viewBefore.length < 9) return picToDomBefore(now, was, domain);
    for (let i = 0; i < 9; i++) if (!Number.isFinite(viewBefore[i])) return null;
    const A = now.view, B = viewBefore;
    let travel = 0;
    for (const z of [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) {
      const p = [z[0], z[1], Math.sqrt(Math.max(0, 1 - z[0] * z[0] - z[1] * z[1]))];
      const w = [
        A[0] * p[0] + A[3] * p[1] + A[6] * p[2],
        A[1] * p[0] + A[4] * p[1] + A[7] * p[2],
        A[2] * p[0] + A[5] * p[1] + A[8] * p[2],
      ];
      const b0 = B[0] * w[0] + B[1] * w[1] + B[2] * w[2];
      const b1 = B[3] * w[0] + B[4] * w[1] + B[5] * w[2];
      const d = Math.hypot(b0 - z[0], b1 - z[1]);
      if (!Number.isFinite(d)) return null;
      if (d > travel) travel = d;
    }
    let panBefore = peircePanSrc ? peircePanSrc.slice() : [0, 0];
    if (now.peircePan && peircePanSrc) {
      let dux = peircePanSrc[0] - now.peircePan[0];
      let duy = peircePanSrc[1] - now.peircePan[1];
      if (dux > PEIRCE_TILE) dux -= PEIRCE_PERIOD; else if (dux < -PEIRCE_TILE) dux += PEIRCE_PERIOD;
      if (duy > PEIRCE_TILE) duy -= PEIRCE_PERIOD; else if (duy < -PEIRCE_TILE) duy += PEIRCE_PERIOD;
      const panD = Math.hypot(dux, duy);
      panBefore = [now.peircePan[0] + dux, now.peircePan[1] + duy];
      travel = Math.max(travel, panD * 0.55);
    }
    return { kind: 'S', view: viewBefore.slice(), peircePan: panBefore, travel };
  }
  return null;
}

/**
 * Fold a unit vector `p` on S^2 into the spherical Dirichlet fundamental domain around `domain.p0`.
 */
export function foldSpherePoint(domain, p) {
  const pu = norm3(p);
  const group = domain.group || [];
  const p0 = domain.p0 || [0, 0, 1];
  let bestIdx = 0;
  let bestDot = -Infinity;
  for (let k = 0; k < group.length; k++) {
    const g = group[k];
    const gp = apply3(g, p0);
    const d = dot3(pu, gp);
    if (d > bestDot) {
      bestDot = d;
      bestIdx = k;
    }
  }
  const gBest = group[bestIdx];
  const gInv = transpose3(gBest);
  const q = norm3(apply3(gInv, pu));
  return { q, M: gInv, g: gBest, flip: det3(gInv) < 0, idx: bestIdx };
}

/**
 * Symmetric nearby copies of a folded spherical splat around `domain.p0`.
 */
export function nearbySplatCopiesS(domain, pIn, vIn, _rS, maxCopies = MAX_SPLAT_COPIES) {
  const f = foldSpherePoint(domain, pIn);
  const q0 = f.q;
  const vRaw = apply3(f.M, vIn);
  const dq = dot3(vRaw, q0);
  const v0 = [vRaw[0] - dq * q0[0], vRaw[1] - dq * q0[1], vRaw[2] - dq * q0[2]];

  const group = domain.group || [];
  const p0 = domain.p0 || [0, 0, 1];
  const cands = new Array(group.length);
  for (let k = 0; k < group.length; k++) {
    const g = group[k];
    const pk = norm3(apply3(g, q0));
    const vk = apply3(g, v0);
    const isId = Math.abs(g[0] - 1) + Math.abs(g[4] - 1) + Math.abs(g[8] - 1) < 1e-9 && det3(g) > 0;
    const score = dot3(pk, p0) + (isId ? 1e-12 : 0);
    cands[k] = { p: pk, v: vk, score };
  }
  cands.sort((a, b) => b.score - a.score);
  return cands.slice(0, maxCopies).map(({ p, v }) => ({ p, v }));
}

/**
 * Exact orthonormal Poincaré tangent basis in R^{2,1} at disc point `z = [x, y]`.
 */
export function tangentBasis(z) {
  const x = z[0];
  const y = z[1];
  const r2 = x * x + y * y;
  const s = 1 / Math.max(1e-9, 1 - r2);
  const xx = x * x;
  const yy = y * y;
  const xy2 = 2 * x * y;
  return {
    e1: [s * (1 + xx - yy), s * xy2, s * (2 * x)],
    e2: [s * xy2, s * (1 - xx + yy), s * (2 * y)],
  };
}

/**
 * Exact hyperbolic tangent-vector pushforward under O(2,1) motion `M`.
 */
export function pushforwardVel(M, zFrom, vFrom) {
  const bFrom = tangentBasis(zFrom);
  const v3 = [
    vFrom[0] * bFrom.e1[0] + vFrom[1] * bFrom.e2[0],
    vFrom[0] * bFrom.e1[1] + vFrom[1] * bFrom.e2[1],
    vFrom[0] * bFrom.e1[2] + vFrom[1] * bFrom.e2[2],
  ];
  const vp = apply(M, v3);
  const qTo = apply(M, safeFromDisc(zFrom[0], zFrom[1]));
  qTo[2] = Math.hypot(1, qTo[0], qTo[1]);
  const zTo = toDisc(qTo);
  const bTo = tangentBasis(zTo);
  const vTo = [mdot(vp, bTo.e1), mdot(vp, bTo.e2)];
  return { qTo, zTo, vTo };
}

/**
 * Symmetric nearby copies of a folded spherical splat around `domain.p0`, pushing forward two basis vectors in one pass.
 */
export function nearbySplatCopiesS2(domain, pIn, vAIn, vBIn, _rS, maxCopies = MAX_SPLAT_COPIES) {
  const f = foldSpherePoint(domain, pIn);
  const q0 = f.q;
  const vARaw = apply3(f.M, vAIn);
  const dA = dot3(vARaw, q0);
  const vA0 = [vARaw[0] - dA * q0[0], vARaw[1] - dA * q0[1], vARaw[2] - dA * q0[2]];
  const vBRaw = apply3(f.M, vBIn);
  const dB = dot3(vBRaw, q0);
  const vB0 = [vBRaw[0] - dB * q0[0], vBRaw[1] - dB * q0[1], vBRaw[2] - dB * q0[2]];

  const group = domain.group || [];
  const p0 = domain.p0 || [0, 0, 1];
  const cands = new Array(group.length);
  for (let k = 0; k < group.length; k++) {
    const g = group[k];
    const pk = norm3(apply3(g, q0));
    const va = apply3(g, vA0);
    const vb = apply3(g, vB0);
    const isId = Math.abs(g[0] - 1) + Math.abs(g[4] - 1) + Math.abs(g[8] - 1) < 1e-9 && det3(g) > 0;
    const score = dot3(pk, p0) + (isId ? 1e-12 : 0);
    cands[k] = { p: pk, a: va, l: vb, score };
  }
  cands.sort((a, b) => b.score - a.score);
  const n = Math.min(maxCopies, cands.length);
  const out = new Array(n);
  for (let i = 0; i < n; i++) out[i] = { p: cands[i].p, a: cands[i].a, l: cands[i].l };
  return out;
}

const _nbQMats = new Float64Array(1024 * 9);
const _nbQFlip = new Uint8Array(1024);
const _nbQDepth = new Uint8Array(1024);
let _nbKCap = 1024;
let _nbKMats = new Float64Array(_nbKCap * 9);

/**
 * Lazily build and cache the domain-only nearby deck-group elements (`gn` != I) up to BFS depth 4
 * that can map any folded point `q` (`q[2] <= maxQ2`) inside the domain into the expanded splat box
 * (`rHyp <= maxRHyp`). Stored as a compact flat Float64Array (`count * 9`) on `domain._nearbyGroup`.
 */
function getNearbyGroup(domain, maxRHyp) {
  const cached = domain._nearbyGroup;
  if (cached && cached.maxRHyp >= maxRHyp) return cached;

  const walls = domain.walls || [];
  const nWalls = walls.length;
  const dc = domain.domCenter || [0, 0];
  const dh = domain.domHalf || [domain.rBox, domain.rBox];
  const dc0 = dc[0], dc1 = dc[1], dh0 = dh[0], dh1 = dh[1];
  const effRHyp = Math.max(maxRHyp, 0.35, 1.5 * (domain.splatRadius || 0.22));
  const rHyp22 = 2.2 * effRHyp;
  const gExpandLim = Math.cosh(11);

  const compact = !domain.hasIdeal && domain.rMaxP > 0 && domain.rMaxP < 0.985;
  const rhoQ = compact ? 2 * Math.atanh(domain.rMaxP) + 0.08 : 6.91;
  const coshRhoQ = Math.cosh(rhoQ);
  const sinhRhoQ = Math.sinh(rhoQ);
  const maxBoxR = Math.min(Math.sqrt(0.996), Math.hypot(Math.abs(dc0) + dh0, Math.abs(dc1) + dh1));
  const rhoBox = Math.min(6.907, 2 * Math.atanh(Math.min(0.9985, maxBoxR)) + rHyp22 * 1.45);
  const wMax = nWalls > 0 ? walls[nWalls - 1].w[2] : 1;
  const gKeepLim = Math.min(gExpandLim, Math.cosh(rhoQ + rhoBox + 0.05), Math.max(1200, wMax + 1));
  const minWallZ = nWalls > 0 ? 1 + 0.5 * (walls[0].w[2] - 1) : 1;
  // Cap intermediate queue expansion so far depth-2/3 nodes don't bloat the leaf pass or amplify
  // float64 wall drift on huge multi-handle surfaces; depth-1 walls still enter up to gKeepLim.
  const gQueueLim = Math.min(gKeepLim, 650);

  const seen = acquireSeen(1e-3, 1024);
  let kLen = 0;
  try {
    seen.addXYZ(0, 0, 1, false);
    _nbQMats[0] = 1; _nbQMats[1] = 0; _nbQMats[2] = 0;
    _nbQMats[3] = 0; _nbQMats[4] = 1; _nbQMats[5] = 0;
    _nbQMats[6] = 0; _nbQMats[7] = 0; _nbQMats[8] = 1;
    _nbQFlip[0] = 0;
    _nbQDepth[0] = 0;
    let qLen = 1;

    for (let head = 0; head < qLen; head++) {
      const depth = _nbQDepth[head];
      if (depth >= 4) continue;
      const o = head * 9;
      const g0 = _nbQMats[o], g1 = _nbQMats[o + 1], g2 = _nbQMats[o + 2];
      const g3 = _nbQMats[o + 3], g4 = _nbQMats[o + 4], g5 = _nbQMats[o + 5];
      const g6 = _nbQMats[o + 6], g7 = _nbQMats[o + 7], g8 = _nbQMats[o + 8];
      const isLeaf = depth === 3;
      const nodeFlip = _nbQFlip[head];
      const lim = isLeaf ? gKeepLim : (depth === 0 ? gExpandLim : gKeepLim);

      for (let i = 0; i < nWalls; i++) {
        const wall = walls[i];
        const w = wall.w;
        const w0 = w[0], w1 = w[1], w2 = w[2];
        const gn8 = g6 * w0 + g7 * w1 + g8 * w2;
        if (gn8 > lim) continue;
        // Every non-identity deck element in a Dirichlet domain has gn[8] >= walls[0].w[2];
        // anything closer to ORIGIN is a floating-point-drifted copy of the identity.
        if (gn8 < minWallZ) continue;
        // Skip extreme cancellation products (e.g. w1*w2 with w[2]~1000 returning near origin)
        // where float64 wall drift would exceed Seen's 1e-3 dedup tolerance.
        if (depth >= 1 && g8 * w2 > 5e4 * gn8) continue;

        const gn2 = g0 * w0 + g1 * w1 + g2 * w2;
        const gn5 = g3 * w0 + g4 * w1 + g5 * w2;
        let inBallBox = gn8 <= gKeepLim;
        if (inBallBox && compact) {
          const denom = gn8 + coshRhoQ;
          const cx = gn2 / denom, cy = gn5 / denom, re = sinhRhoQ / denom;
          const maxM = rHyp22 * 0.5 + 1e-6;
          if (Math.abs(cx - dc0) > dh0 + maxM + re || Math.abs(cy - dc1) > dh1 + maxM + re) {
            inBallBox = false;
          } else {
            const rc = Math.hypot(cx, cy);
            const rMin = rc > re ? rc - re : 0;
            const mEff = rHyp22 * Math.max(0.05, 0.5 * (1 - rMin * rMin)) + 1e-6;
            if (Math.abs(cx - dc0) > dh0 + mEff + re || Math.abs(cy - dc1) > dh1 + mEff + re) {
              inBallBox = false;
            }
          }
        }
        if (isLeaf && !inBallBox) continue;

        const flipN = nodeFlip ^ (wall.flip ? 1 : 0);
        if (!seen.addXYZ(gn2, gn5, gn8, flipN)) continue;

        const wg = wall.g;
        const m0 = g0 * wg[0] + g1 * wg[3] + g2 * wg[6];
        const m1 = g0 * wg[1] + g1 * wg[4] + g2 * wg[7];
        const m2 = g0 * wg[2] + g1 * wg[5] + g2 * wg[8];
        const m3 = g3 * wg[0] + g4 * wg[3] + g5 * wg[6];
        const m4 = g3 * wg[1] + g4 * wg[4] + g5 * wg[7];
        const m5 = g3 * wg[2] + g4 * wg[5] + g5 * wg[8];
        const m6 = g6 * wg[0] + g7 * wg[3] + g8 * wg[6];
        const m7 = g6 * wg[1] + g7 * wg[4] + g8 * wg[7];
        const m8 = g6 * wg[2] + g7 * wg[5] + g8 * wg[8];

        if (inBallBox) {
          if (kLen >= _nbKCap) {
            _nbKCap <<= 1;
            const next = new Float64Array(_nbKCap * 9);
            next.set(_nbKMats);
            _nbKMats = next;
          }
          const ko = kLen * 9;
          _nbKMats[ko] = m0; _nbKMats[ko + 1] = m1; _nbKMats[ko + 2] = m2;
          _nbKMats[ko + 3] = m3; _nbKMats[ko + 4] = m4; _nbKMats[ko + 5] = m5;
          _nbKMats[ko + 6] = m6; _nbKMats[ko + 7] = m7; _nbKMats[ko + 8] = m8;
          kLen++;
        }

        if (!isLeaf && qLen < 1024 && gn8 <= gQueueLim && (depth < 2 || inBallBox)) {
          const qo = qLen * 9;
          _nbQMats[qo] = m0; _nbQMats[qo + 1] = m1; _nbQMats[qo + 2] = m2;
          _nbQMats[qo + 3] = m3; _nbQMats[qo + 4] = m4; _nbQMats[qo + 5] = m5;
          _nbQMats[qo + 6] = m6; _nbQMats[qo + 7] = m7; _nbQMats[qo + 8] = m8;
          _nbQFlip[qLen] = flipN;
          _nbQDepth[qLen] = depth + 1;
          qLen++;
        }
      }
    }
  } finally {
    releaseSeen(seen);
  }

  const mats = _nbKMats.slice(0, kLen * 9);
  const group = { mats, count: kLen, maxQ2: coshRhoQ, maxRHyp: effRHyp };
  domain._nearbyGroup = group;
  return group;
}

/**
 * Symmetric nearby copies of a folded splat inside the expanded simulation box.
 * Uses the cached domain-only nearby group (`domain._nearbyGroup`) for fast flat-array scans
 * across all nozzles/wells on the same domain, falling back to direct BFS only for unfolded inputs.
 */
function nearbySplatCopiesImpl(domain, qIn, vA, vB, rHyp, maxCopies) {
  const qB0 = qIn[0], qB1 = qIn[1], qB2 = Math.hypot(1, qB0, qB1);
  const qBase = [qB0, qB1, qB2];
  const kIn = 1 / (1 + qB2);
  const zIn0 = qB0 * kIn, zIn1 = qB1 * kIn;
  const walls = domain.walls || [];
  const nWalls = walls.length;

  const dc = domain.domCenter || [0, 0];
  const dh = domain.domHalf || [domain.rBox, domain.rBox];
  const dc0 = dc[0], dc1 = dc[1], dh0 = dh[0], dh1 = dh[1];
  const rHyp22 = 2.2 * rHyp;

  // Hoist loop-invariant tangent basis & safeFromDisc(zIn) for pushforwardVel
  const r2In = zIn0 * zIn0 + zIn1 * zIn1;
  const sIn = 1 / Math.max(1e-9, 1 - r2In);
  const e10 = sIn * (1 + zIn0 * zIn0 - zIn1 * zIn1), e11 = sIn * (2 * zIn0 * zIn1), e12 = sIn * (2 * zIn0);
  const e20 = e11, e21 = sIn * (1 - zIn0 * zIn0 + zIn1 * zIn1), e22 = sIn * (2 * zIn1);
  const vA30 = vA[0] * e10 + vA[1] * e20, vA31 = vA[0] * e11 + vA[1] * e21, vA32 = vA[0] * e12 + vA[1] * e22;
  let vB30 = 0, vB31 = 0, vB32 = 0;
  if (vB) {
    vB30 = vB[0] * e10 + vB[1] * e20;
    vB31 = vB[0] * e11 + vB[1] * e21;
    vB32 = vB[0] * e12 + vB[1] * e22;
  }
  const pFrom = safeFromDisc(zIn0, zIn1);
  const pf0 = pFrom[0], pf1 = pFrom[1], pf2 = pFrom[2];

  const kept = vB
    ? [{ q: qBase, a: [vA[0], vA[1]], l: [vB[0], vB[1]] }]
    : [{ q: qBase, v: [vA[0], vA[1]] }];

  if (nWalls > 0) {
    const grp = getNearbyGroup(domain, rHyp);
    if (qB2 <= grp.maxQ2) {
      const mats = grp.mats;
      const count = grp.count;
      const looseMargin = rHyp22 * 0.5;
      for (let i = 0; i < count; i++) {
        const o = i * 9;
        const g6 = mats[o + 6], g7 = mats[o + 7], g8 = mats[o + 8];
        const qN2 = g6 * qB0 + g7 * qB1 + g8 * qB2;
        if (qN2 > 500) continue;

        const onePlusZ = 1 + qN2;
        const g0 = mats[o], g1 = mats[o + 1], g2 = mats[o + 2];
        const qK0 = g0 * qB0 + g1 * qB1 + g2 * qB2;
        if (Math.abs(qK0 - dc0 * onePlusZ) > (dh0 + looseMargin) * onePlusZ + 1e-5) continue;
        const g3 = mats[o + 3], g4 = mats[o + 4], g5 = mats[o + 5];
        const qK1 = g3 * qB0 + g4 * qB1 + g5 * qB2;
        if (Math.abs(qK1 - dc1 * onePlusZ) > (dh1 + looseMargin) * onePlusZ + 1e-5) continue;

        const qK2 = Math.hypot(1, qK0, qK1);
        const kk = 1 / (1 + qK2);
        const zK0 = qK0 * kk, zK1 = qK1 * kk;
        const r2K = zK0 * zK0 + zK1 * zK1;
        if (r2K >= 0.996) continue;
        const margin = rHyp22 * Math.max(0.05, 0.5 * (1 - r2K));
        if (Math.abs(zK0 - dc0) > dh0 + margin || Math.abs(zK1 - dc1) > dh1 + margin) continue;

        const qt0 = g0 * pf0 + g1 * pf1 + g2 * pf2;
        const qt1 = g3 * pf0 + g4 * pf1 + g5 * pf2;
        const qt2 = Math.hypot(1, qt0, qt1);
        const kt = 1 / (1 + qt2);
        const zt0 = qt0 * kt, zt1 = qt1 * kt;
        const r2t = zt0 * zt0 + zt1 * zt1;
        const st = 1 / Math.max(1e-9, 1 - r2t);
        const te10 = st * (1 + zt0 * zt0 - zt1 * zt1), te11 = st * (2 * zt0 * zt1), te12 = st * (2 * zt0);
        const te20 = te11, te21 = st * (1 - zt0 * zt0 + zt1 * zt1), te22 = st * (2 * zt1);
        const vpA0 = g0 * vA30 + g1 * vA31 + g2 * vA32;
        const vpA1 = g3 * vA30 + g4 * vA31 + g5 * vA32;
        const vpA2 = g6 * vA30 + g7 * vA31 + g8 * vA32;
        const outA = [vpA0 * te10 + vpA1 * te11 - vpA2 * te12, vpA0 * te20 + vpA1 * te21 - vpA2 * te22];
        if (vB) {
          const vpB0 = g0 * vB30 + g1 * vB31 + g2 * vB32;
          const vpB1 = g3 * vB30 + g4 * vB31 + g5 * vB32;
          const vpB2 = g6 * vB30 + g7 * vB31 + g8 * vB32;
          const outB = [vpB0 * te10 + vpB1 * te11 - vpB2 * te12, vpB0 * te20 + vpB1 * te21 - vpB2 * te22];
          kept.push({ q: [qt0, qt1, qt2], a: outA, l: outB });
        } else {
          kept.push({ q: [qt0, qt1, qt2], v: outA });
        }
      }
      // Sort by hyperboloid height ascending (identity first, nearest domain-center copies preserved).
      kept.sort((a, b) => a.q[2] - b.q[2]);
      return kept.length > maxCopies ? kept.slice(0, maxCopies) : kept;
    }
  }

  const seen = acquireSeen(1e-3, 1024);
  try {
    seen.addXYZ(0, 0, 1, false);

    // Fallback direct BFS for unfolded points outside `grp.maxQ2`.
    const wq = new Float64Array(nWalls * 3);
    for (let i = 0; i < nWalls; i++) {
      const wg = walls[i].g;
      wq[i * 3] = wg[0] * qB0 + wg[1] * qB1 + wg[2] * qB2;
      wq[i * 3 + 1] = wg[3] * qB0 + wg[4] * qB1 + wg[5] * qB2;
      wq[i * 3 + 2] = wg[6] * qB0 + wg[7] * qB1 + wg[8] * qB2;
    }
    const qExpandLim = Math.max(400, 8 * qB2);
    const gExpandLim = Math.cosh(11);

    const queue = [{ g: I3, flip: false, depth: 0 }];
    for (let head = 0; head < queue.length && queue.length < 1024; head++) {
      const node = queue[head];
      const depth = node.depth;
      if (depth >= 4) continue;
      const g = node.g;
      const g0 = g[0], g1 = g[1], g2 = g[2], g3 = g[3], g4 = g[4], g5 = g[5], g6 = g[6], g7 = g[7], g8 = g[8];
      const isLeaf = depth === 3;
      const nodeFlip = node.flip;

      for (let i = 0; i < nWalls; i++) {
        const wqx = wq[i * 3], wqy = wq[i * 3 + 1], wqz = wq[i * 3 + 2];
        const qN2 = g6 * wqx + g7 * wqy + g8 * wqz;
        if (qN2 > qExpandLim) continue;

        const wall = walls[i];
        const w = wall.w;
        const w0 = w[0], w1 = w[1], w2 = w[2];
        const gn8 = g6 * w0 + g7 * w1 + g8 * w2;
        if (gn8 > gExpandLim) continue;

        if (isLeaf) {
          const fk0 = g0 * wqx + g1 * wqy + g2 * wqz;
          const fk1 = g3 * wqx + g4 * wqy + g5 * wqz;
          const fk2 = Math.hypot(1, fk0, fk1);
          const fkk = 1 / (1 + fk2);
          const fz0 = fk0 * fkk, fz1 = fk1 * fkk;
          const fr2 = fz0 * fz0 + fz1 * fz1;
          if (fr2 >= 0.996 + 1e-6) continue;
          const fMargin = rHyp22 * Math.max(0.05, 0.5 * (1 - fr2)) + 1e-6;
          if (Math.abs(fz0 - dc0) > dh0 + fMargin || Math.abs(fz1 - dc1) > dh1 + fMargin) continue;
        }

        const gn2 = g0 * w0 + g1 * w1 + g2 * w2;
        const gn5 = g3 * w0 + g4 * w1 + g5 * w2;
        const flipN = nodeFlip !== wall.flip;
        if (!seen.addXYZ(gn2, gn5, gn8, flipN)) continue;

        const gn = mul(g, wall.g);
        const qK0 = gn[0] * qB0 + gn[1] * qB1 + gn[2] * qB2;
        const qK1 = gn[3] * qB0 + gn[4] * qB1 + gn[5] * qB2;
        const qK2 = Math.hypot(1, qK0, qK1);
        const kk = 1 / (1 + qK2);
        const zK0 = qK0 * kk, zK1 = qK1 * kk;
        const r2K = zK0 * zK0 + zK1 * zK1;
        if (r2K < 0.996) {
          const margin = rHyp22 * Math.max(0.05, 0.5 * (1 - r2K));
          if (Math.abs(zK0 - dc0) <= dh0 + margin && Math.abs(zK1 - dc1) <= dh1 + margin) {
            const qt0 = gn[0] * pf0 + gn[1] * pf1 + gn[2] * pf2;
            const qt1 = gn[3] * pf0 + gn[4] * pf1 + gn[5] * pf2;
            const qt2 = Math.hypot(1, qt0, qt1);
            const kt = 1 / (1 + qt2);
            const zt0 = qt0 * kt, zt1 = qt1 * kt;
            const r2t = zt0 * zt0 + zt1 * zt1;
            const st = 1 / Math.max(1e-9, 1 - r2t);
            const te10 = st * (1 + zt0 * zt0 - zt1 * zt1), te11 = st * (2 * zt0 * zt1), te12 = st * (2 * zt0);
            const te20 = te11, te21 = st * (1 - zt0 * zt0 + zt1 * zt1), te22 = st * (2 * zt1);
            const vpA0 = gn[0] * vA30 + gn[1] * vA31 + gn[2] * vA32;
            const vpA1 = gn[3] * vA30 + gn[4] * vA31 + gn[5] * vA32;
            const vpA2 = gn[6] * vA30 + gn[7] * vA31 + gn[8] * vA32;
            const outA = [vpA0 * te10 + vpA1 * te11 - vpA2 * te12, vpA0 * te20 + vpA1 * te21 - vpA2 * te22];
            if (vB) {
              const vpB0 = gn[0] * vB30 + gn[1] * vB31 + gn[2] * vB32;
              const vpB1 = gn[3] * vB30 + gn[4] * vB31 + gn[5] * vB32;
              const vpB2 = gn[6] * vB30 + gn[7] * vB31 + gn[8] * vB32;
              const outB = [vpB0 * te10 + vpB1 * te11 - vpB2 * te12, vpB0 * te20 + vpB1 * te21 - vpB2 * te22];
              kept.push({ q: [qt0, qt1, qt2], a: outA, l: outB });
            } else {
              kept.push({ q: [qt0, qt1, qt2], v: outA });
            }
          }
        }

        if (!isLeaf) {
          queue.push({ g: gn, flip: flipN, depth: depth + 1 });
        }
      }
    }
  } finally {
    releaseSeen(seen);
  }

  // Sort by hyperboloid height ascending (identity first, nearest domain-center copies preserved).
  kept.sort((a, b) => a.q[2] - b.q[2]);
  return kept.length > maxCopies ? kept.slice(0, maxCopies) : kept;
}

/**
 * Symmetric nearby copies of a folded splat inside the expanded simulation box.
 */
export function nearbySplatCopies(domain, qIn, vIn, rHyp, maxCopies = MAX_SPLAT_COPIES) {
  return nearbySplatCopiesImpl(domain, qIn, vIn, null, rHyp, maxCopies);
}

/**
 * Symmetric nearby copies of a folded splat pushing forward two tangent vectors (ahead, left) in one BFS walk.
 */
export function nearbySplatCopies2(domain, qIn, vA, vB, rHyp, maxCopies = MAX_SPLAT_COPIES) {
  return nearbySplatCopiesImpl(domain, qIn, vA, vB, rHyp, maxCopies);
}

function interpHyp(p0, p1, d, t) {
  if (t <= 0) return p0;
  if (t >= 1) return p1;
  if (d < 1e-6) return unitPt([(1 - t) * p0[0] + t * p1[0], (1 - t) * p0[1] + t * p1[1], (1 - t) * p0[2] + t * p1[2]]);
  const sh = Math.sinh(d);
  const a = Math.sinh((1 - t) * d) / sh;
  const b = Math.sinh(t * d) / sh;
  return unitPt([a * p0[0] + b * p1[0], a * p0[1] + b * p1[1], a * p0[2] + b * p1[2]]);
}

/**
 * Target CSS-pixel brush radius for a canvas of size W x H.
 */
export function brushTargetPx(W, H) {
  return Math.max(11, Math.min(20, 0.028 * Math.min(W || 400, H || 400)));
}

/**
 * Intrinsic splat radius at hyperboloid/plane point `p` matching `opts.targetPx` on screen,
 * falling back to `domain.splatRadius * radiusScale` when `opts.targetPx` is absent.
 */
export function viewSplatRadius(domain, p, opts = null) {
  const radiusScale = opts && opts.radiusScale > 0 ? opts.radiusScale : 1;
  if (!domain || !opts || !(opts.targetPx > 0)) {
    return (domain ? domain.splatRadius : 0.14) * radiusScale;
  }
  let k;
  if (typeof opts.scaleAt === 'function') {
    k = opts.scaleAt(p);
  } else if (domain.kind === 'H' && opts.geom) {
    k = chartScaleAt(opts.geom, p);
  } else if (domain.kind === 'S') {
    k = opts.sphereGeom ? sphereScaleAt(opts.sphereGeom, p) : (opts.scaleS || opts.originScale);
  } else if (domain.kind === 'E' && opts.euclidGeom) {
    k = euclidScaleAt(opts.euclidGeom, p);
  } else {
    k = opts.scaleE;
  }
  if (!(k > 1e-6)) return domain.splatRadius * radiusScale;
  const want = (opts.targetPx * radiusScale) / k;
  let rMax = Math.min(0.32, Math.max(domain.splatRadius * 1.8, 0.16)) * Math.max(1, radiusScale);
  if (domain.kind === 'H' && !domain.hasIdeal && domain.rMaxP > 0.05 && domain.rMaxP < 0.45) {
    // Compact small-tile hyperbolic domains (*237, 237, *238, *642, *552): bound brush width
    // against the fundamental polygon's actual hyperbolic inradius so drawing traces fine
    // ribbons inside each tile instead of flooding the entire fundamental domain (Hi-Q 16:42).
    let inrad = domain._inradius;
    if (!(inrad > 0) && Array.isArray(domain.walls) && domain.walls.length > 0) {
      let minD = Infinity;
      for (let i = 0; i < domain.walls.length; i++) {
        const w = domain.walls[i];
        if (w && w.w && w.w[2] > 1) {
          const d = 0.5 * Math.acosh(w.w[2]);
          if (d > 1e-4 && d < minD) minD = d;
        }
      }
      inrad = Number.isFinite(minD) ? minD : domain.rMaxP;
      domain._inradius = inrad;
    }
    const domRef = inrad > 0 ? Math.min(inrad, domain.rMaxP) : domain.rMaxP;
    const domCap = Math.max(0.009, 0.125 * domRef) * Math.max(1, radiusScale);
    if (domCap < rMax) rMax = domCap;
  }
  // (a brush asked narrower than the print's own, the pencil in the Jets: the most it may be is narrower by as much,
  //  so that it is narrower by that much wherever a bound is what sets it)
  if (radiusScale < 1) rMax *= radiusScale;
  const rMin = 0.006;
  return Math.max(rMin, Math.min(rMax, want));
}

function liftToS2Screen(pt) {
  if (pt.p && pt.p.length >= 3 && Number.isFinite(pt.p[2])) return norm3(pt.p);
  const z = pt.z || pt.p || [0, 0];
  const r2 = z[0] * z[0] + z[1] * z[1];
  if (r2 >= 1) {
    const r = Math.sqrt(r2) || 1;
    return [z[0] / r, z[1] / r, 0];
  }
  return [z[0], z[1], Math.sqrt(1 - r2)];
}

/**
 * Generate symmetric splat packets along a pointer stroke (or tap splash) in picture coordinates.
 */
export function strokeSplats(model, domain, fromPt, toPt, colorRgb, opts = {}) {
  if (!fromPt || !toPt || !domain) return [];
  const o = opts || {};
  const zoomNow = Number.isFinite(o.zoom) && o.zoom > 0
    ? o.zoom
    : (o.geom && Number.isFinite(o.geom.zoom) && o.geom.zoom > 0
      ? o.geom.zoom
      : (o.sphereGeom && Number.isFinite(o.sphereGeom.zoom) && o.sphereGeom.zoom > 0
        ? o.sphereGeom.zoom
        : (o.euclidGeom && Number.isFinite(o.euclidGeom.zoom) && o.euclidGeom.zoom > 0 ? o.euclidGeom.zoom : 1)));
  const brushNorm = computeBrushNormalization(zoomNow, domain, o.chart);
  const forceScale = (o.forceScale ?? 1) * brushNorm.velGain;
  const alphaGain = brushNorm.alphaGain;
  const maxSteps = o.maxSteps ?? (o.targetPx > 0 ? 8 : 6);

  if (domain.kind === 'S') {
    const Vt = transpose3(model.st.view || I3);
    const p0Scr = liftToS2Screen(fromPt);
    const p1Scr = liftToS2Screen(toPt);
    const p0 = norm3(apply3(Vt, p0Scr));
    const p1 = norm3(apply3(Vt, p1Scr));
    const r0 = viewSplatRadius(domain, p0Scr, o);
    const r1 = viewSplatRadius(domain, p1Scr, o);
    const rMinStep = Math.min(r0, r1);
    const d = sdist(p0, p1);
    const nSteps = Math.max(1, Math.min(maxSteps, Math.ceil(d / Math.max(1e-4, 0.45 * rMinStep))));
    const out = [];

    for (let k = 1; k <= nSteps; k++) {
      const t0 = nSteps === 1 ? 0 : (k - 1) / nSteps;
      const t1 = k / nSteps;
      const pA = interpS2(p0, p1, d, t0);
      const pB = interpS2(p0, p1, d, t1);
      const pBScr = interpS2(p0Scr, p1Scr, d, t1);
      const rStep = viewSplatRadius(domain, pBScr, o);
      const dStep = sdist(pA, pB);
      let v3 = [0, 0, 0];
      if (dStep > 1e-8) {
        const dp = dot3(pA, pB);
        const dir = norm3([dp * pB[0] - pA[0], dp * pB[1] - pA[1], dp * pB[2] - pA[2]]);
        const spd = Math.min(MAX_SPEED, dStep * 14 * forceScale);
        v3 = clampSpeed3([dir[0] * spd, dir[1] * spd, dir[2] * spd]);
      }
      const splats = nearbySplatCopiesS(domain, pB, v3, rStep);
      out.push({ kind: 'S', splats, copies: splats, color: colorRgb, radius: rStep, isBrush: true, alphaGain });
    }
    return out;
  }

  if (domain.kind === 'E') {
    const Vi = invE(model.st.view);
    const pFrom = fromPt.p || [fromPt.z[0], fromPt.z[1], 1];
    const pTo = toPt.p || [toPt.z[0], toPt.z[1], 1];
    const r0 = viewSplatRadius(domain, pFrom, o);
    const r1 = viewSplatRadius(domain, pTo, o);
    const rMinStep = Math.min(r0, r1);
    let w0, w1;
    if (o.chart === 'logpolar') {
      const cx0 = domain.rosette ? 0.5 * (domain.e1[0] + domain.e2[0]) : 0;
      const cy0 = domain.rosette ? 0.5 * (domain.e1[1] + domain.e2[1]) : 0;
      w0 = [Vi[0] * pFrom[0] + Vi[1] * pFrom[1] + cx0, Vi[3] * pFrom[0] + Vi[4] * pFrom[1] + cy0, 1];
      w1 = [Vi[0] * pTo[0] + Vi[1] * pTo[1] + cx0, Vi[3] * pTo[0] + Vi[4] * pTo[1] + cy0, 1];
    } else {
      w0 = apply(Vi, pFrom);
      w1 = apply(Vi, pTo);
    }
    const period = EUCLID_RING_COPIES * 2;
    let dx = w1[0] - w0[0];
    if (o.chart === 'ring') {
      dx -= Math.round(dx / period) * period;
    }
    const dy = w1[1] - w0[1];
    let pDx = pTo[0] - pFrom[0];
    if (o.chart === 'ring') {
      pDx -= Math.round(pDx / period) * period;
    }
    const pDy = pTo[1] - pFrom[1];
    const d = Math.hypot(dx, dy);
    const nSteps = Math.max(1, Math.min(maxSteps, Math.ceil(d / Math.max(1e-4, 0.45 * rMinStep))));
    const [a, b, c, dd] = domain.inv;
    const out = [];

    for (let k = 1; k <= nSteps; k++) {
      const t0 = nSteps === 1 ? 0 : (k - 1) / nSteps;
      const t1 = k / nSteps;
      const ax = w0[0] + t0 * dx;
      const ay = w0[1] + t0 * dy;
      const bx = w0[0] + t1 * dx;
      const by = w0[1] + t1 * dy;
      if (domain.frieze && Math.abs(by) > domain.stripHalf * 1.15) continue;
      // (a rosette's fluid is on one square: a stroke beyond it paints nothing)
      if (domain.rosette && !(Math.abs(a * bx + b * by - 0.5) < 0.5 && Math.abs(c * bx + dd * by - 0.5) < 0.5)) continue;
      const rStep = o.euclidGeom
        ? viewSplatRadius(domain, [pFrom[0] + t1 * pDx, pFrom[1] + t1 * pDy, 1], o)
        : r1;
      const u = wrap01(a * bx + b * by);
      const vRaw = domain.frieze ? 0.5 + c * bx + dd * by : wrap01(c * bx + dd * by);
      const v = domain.frieze ? Math.max(0.02, Math.min(0.98, vRaw)) : vRaw;
      const [vx, vy] = clampSpeed((bx - ax) * 14 * forceScale, (by - ay) * 14 * forceScale);
      out.push({ kind: 'E', uv: [u, v], v: [vx, vy], color: colorRgb, radius: rStep, isBrush: true, alphaGain });
    }
    return out;
  }

  const p0 = fromPt.p || safeFromDisc(fromPt.z[0], fromPt.z[1]);
  const p1 = toPt.p || safeFromDisc(toPt.z[0], toPt.z[1]);
  const r0 = viewSplatRadius(domain, p0, o);
  const r1 = viewSplatRadius(domain, p1, o);
  const rMinStep = Math.min(r0, r1);
  const d = dist(p0, p1);
  const nSteps = Math.max(1, Math.min(maxSteps, Math.ceil(d / Math.max(1e-4, 0.45 * rMinStep))));
  const { M: picM } = picToDomMatrix(model, domain);
  const out = [];

  for (let k = 1; k <= nSteps; k++) {
    const t0 = nSteps === 1 ? 0 : (k - 1) / nSteps;
    const t1 = k / nSteps;
    const pA = interpHyp(p0, p1, d, t0);
    const pB = interpHyp(p0, p1, d, t1);
    const rStep = viewSplatRadius(domain, pB, o);
    const qRawA = apply(picM, pA);
    const qRawB = apply(picM, pB);
    const folded = foldPoint(domain, qRawB);
    const qA = apply(folded.M, qRawA);
    qA[2] = Math.hypot(1, qA[0], qA[1]);
    const qB = folded.q;
    const zA = toDisc(qA);
    const zB = toDisc(qB);
    const conf = 2 / Math.max(0.04, 1 - (zB[0] * zB[0] + zB[1] * zB[1]));
    const [vx, vy] = clampSpeed((zB[0] - zA[0]) * conf * 14 * forceScale, (zB[1] - zA[1]) * conf * 14 * forceScale);
    const copies = nearbySplatCopies(domain, qB, [vx, vy], rStep);
    out.push({ kind: 'H', copies, color: colorRgb, radius: rStep, isBrush: true, alphaGain });
  }
  return out;
}

const STARTER_COLORS = [
  [0.06, 0.84, 0.94],
  [0.98, 0.42, 0.14],
  [0.14, 0.90, 0.54],
  [0.86, 0.28, 0.96],
  [0.98, 0.78, 0.12],
  [0.24, 0.56, 0.98],
];

/**
 * Generate vivid symmetric starter splats inside the domain so Fluid immediately flows and swirls.
 */
export function starterSplats(domain, count = 4, opts = {}) {
  const n = Math.max(1, count | 0);
  const defaultR = domain.kind === 'H' && domain.rMaxP > 0.05 && domain.rMaxP < 0.45
    ? Math.max(0.024, Math.min(domain.splatRadius, 0.14 * domain.rMaxP))
    : domain.splatRadius;
  const splatR = Number.isFinite(opts?.radius) && opts.radius > 0 ? opts.radius : defaultR;
  const out = [];

  if (domain.kind === 'S') {
    const p0 = norm3(domain.p0 || [0, 0, 1]);
    const ref = Math.abs(p0[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const c1 = [p0[1] * ref[2] - p0[2] * ref[1], p0[2] * ref[0] - p0[0] * ref[2], p0[0] * ref[1] - p0[1] * ref[0]];
    const e1 = norm3(c1);
    const e2 = norm3([p0[1] * e1[2] - p0[2] * e1[1], p0[2] * e1[0] - p0[0] * e1[2], p0[0] * e1[1] - p0[1] * e1[0]]);
    const gLen = Math.max(1, (domain.group || []).length);
    const radOff = Math.min(0.38, Math.max(0.05, 1.5 * splatR));
    const spd = 4.6 * Math.min(1.0, Math.max(0.45, Math.sqrt(4 / gLen)));
    for (let k = 0; k < n; k++) {
      const ang = (k * 2 * Math.PI) / n + 0.37;
      const rk = radOff * (0.85 + 0.25 * (k % 2));
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const pRaw = norm3([
        p0[0] + rk * (ca * e1[0] + sa * e2[0]),
        p0[1] + rk * (ca * e1[1] + sa * e2[1]),
        p0[2] + rk * (ca * e1[2] + sa * e2[2]),
      ]);
      const ux = -sa * e1[0] + ca * e2[0], uy = -sa * e1[1] + ca * e2[1], uz = -sa * e1[2] + ca * e2[2];
      const rx = ca * e1[0] + sa * e2[0], ry = ca * e1[1] + sa * e2[1], rz = ca * e1[2] + sa * e2[2];
      const vTmp = [0.94 * ux - 0.34 * rx, 0.94 * uy - 0.34 * ry, 0.94 * uz - 0.34 * rz];
      const dv = dot3(vTmp, pRaw);
      const vDir = norm3([vTmp[0] - dv * pRaw[0], vTmp[1] - dv * pRaw[1], vTmp[2] - dv * pRaw[2]]);
      const vIn = [vDir[0] * spd, vDir[1] * spd, vDir[2] * spd];
      const splats = nearbySplatCopiesS(domain, pRaw, vIn, splatR);
      out.push({
        kind: 'S',
        splats,
        copies: splats,
        color: STARTER_COLORS[k % STARTER_COLORS.length],
        radius: splatR,
      });
    }
    return out;
  }

  if (domain.kind === 'E') {
    const [a, b, c, d] = domain.inv;
    const detInv = a * d - b * c;
    // Direct Jacobian columns e1, e2 map lattice offsets back to world tangent velocities.
    for (let k = 0; k < n; k++) {
      const ang = (k * 2 * Math.PI) / n + 0.41;
      const u = wrap01(0.5 + (domain.frieze ? 0.22 : 0.24) * Math.cos(ang));
      const v = domain.frieze ? 0.5 + 0.18 * Math.sin(ang) : wrap01(0.5 + 0.24 * Math.sin(ang));
      const tx0 = -Math.sin(ang);
      const ty0 = Math.cos(ang);
      // Scale lattice tangential vector to world velocity (~5.5 world units/s).
      const wx = domain.e1[0] * tx0 + domain.e2[0] * ty0;
      const wy = domain.e1[1] * tx0 + domain.e2[1] * ty0;
      const wLen = Math.hypot(wx, wy) || (Math.abs(detInv) > 0 ? 1 : 1);
      const spd = 5.5;
      out.push({
        kind: 'E',
        uv: [u, v],
        v: [(wx / wLen) * spd, (wy / wLen) * spd],
        color: STARTER_COLORS[k % STARTER_COLORS.length],
        radius: splatR,
      });
    }
    return out;
  }

  const baseR = domain.rMaxP > 0.08
    ? Math.min(0.52, 0.46 * domain.rMaxP)
    : Math.min(0.42, 0.48 * Math.min(domain.domHalf ? domain.domHalf[0] : 0.9, domain.domHalf ? domain.domHalf[1] : 0.9));
  for (let k = 0; k < n; k++) {
    const ang = (k * 2 * Math.PI) / n + 0.37;
    const rk = baseR * (0.85 + 0.24 * (k % 2));
    const qRaw = safeFromDisc(rk * Math.cos(ang), rk * Math.sin(ang));
    const folded = foldPoint(domain, qRaw);
    const zIn = toDisc(folded.q);
    const r = Math.hypot(zIn[0], zIn[1]);
    const ux = r > 1e-4 ? -zIn[1] / r : -Math.sin(ang);
    const uy = r > 1e-4 ? zIn[0] / r : Math.cos(ang);
    const rx = r > 1e-4 ? -zIn[0] / r : -Math.cos(ang);
    const ry = r > 1e-4 ? -zIn[1] / r : -Math.sin(ang);
    const domScale = domain.rMaxP > 0.05 ? Math.min(1.0, Math.max(0.42, domain.rMaxP / 0.55)) : 0.85;
    const spd = 5.4 * domScale;
    const vIn = [spd * (0.94 * ux + 0.34 * rx), spd * (0.94 * uy + 0.34 * ry)];
    const copies = nearbySplatCopies(domain, folded.q, vIn, splatR);
    out.push({
      kind: 'H',
      copies,
      color: STARTER_COLORS[k % STARTER_COLORS.length],
      radius: splatR,
    });
  }
  return out;
}

/**
 * Exact discrete integer unimodular basis remap U in GL_2(Z) between two non-frieze
 * Euclidean fluid domains (e.g. when 2222 Gauss lattice reduction snaps across tw = +/-0.25
 * or swaps/flips basis vectors as len changes).
 *
 * Returns null if no discrete basis change occurred (U == I) or domains are incompatible;
 * otherwise returns `{ U, Uinv, det }` where:
 *   - `old_uv = fract(U * new_uv)` maps a new-basis torus coordinate to the same physical
 *     point's old-basis torus coordinate (for texture remap of vel/dye/pressure/sparkInk),
 *   - `new_uv = fract(Uinv * old_uv)` maps particle coordinates (sparkState) forward.
 */
export function unimodularLatticeRemap(oldDomain, newDomain) {
  if (!oldDomain || !newDomain) return null;
  if (oldDomain.kind !== 'E' || newDomain.kind !== 'E') return null;
  if (oldDomain.frieze || newDomain.frieze) return null;
  if (oldDomain.euclidKey !== newDomain.euclidKey) return null;

  let u00, u01, u10, u11;
  if (
    Array.isArray(oldDomain.gaussU) &&
    Array.isArray(newDomain.gaussU) &&
    oldDomain.gaussPair === newDomain.gaussPair
  ) {
    const [a, b, c, d] = oldDomain.gaussU;
    const [e, f, g, h] = newDomain.gaussU;
    const detOld = a * d - b * c;
    if (Math.abs(detOld) !== 1) return null;
    // U = G_old^{-1} * G_new (exact integers since |detOld| === 1)
    u00 = (d * e - b * g) / detOld;
    u01 = (d * f - b * h) / detOld;
    u10 = (-c * e + a * g) / detOld;
    u11 = (-c * f + a * h) / detOld;
  } else {
    if (!oldDomain.inv || !newDomain.e1 || !newDomain.e2) return null;
    const [a, b, c, d] = oldDomain.inv;
    const [e1x, e1y] = newDomain.e1;
    const [e2x, e2y] = newDomain.e2;
    const m00 = a * e1x + b * e1y;
    const m01 = a * e2x + b * e2y;
    const m10 = c * e1x + d * e1y;
    const m11 = c * e2x + d * e2y;
    u00 = Math.round(m00);
    u01 = Math.round(m01);
    u10 = Math.round(m10);
    u11 = Math.round(m11);
    const maxErr = Math.max(
      Math.abs(m00 - u00),
      Math.abs(m01 - u01),
      Math.abs(m10 - u10),
      Math.abs(m11 - u11),
    );
    if (maxErr > 0.25) return null;
  }

  const detU = u00 * u11 - u01 * u10;
  if (Math.abs(detU) !== 1) return null;
  if (u00 === 1 && u01 === 0 && u10 === 0 && u11 === 1) return null;
  const z = (v) => (v === 0 ? 0 : v);
  const U = [z(u00), z(u01), z(u10), z(u11)];
  const Uinv = [z(u11 / detU), z(-u01 / detU), z(-u10 / detU), z(u00 / detU)];
  return { U, Uinv, det: detU };
}
