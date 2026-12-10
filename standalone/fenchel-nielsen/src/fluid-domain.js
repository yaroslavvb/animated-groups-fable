// fluid-domain.js — exact Dirichlet fundamental domains, Float64 point folding, picture-to-domain frame
// transport, hyperbolic tangent-vector pushforward, and symmetric multi-copy splat packet generation
// for the Fluid print across all hyperbolic orbifolds and flat 2222. Pure ES module (zero DOM/WebGL).

import { ORIGIN, mdot, unitPt, mul, mulInto, apply, inv, det, toDisc, toOrigin, tidy, horo } from './hyp.js';
import { geometry, TileSet, areaOf, inCollar, keyOf, cusped, tx, star238cWallSwapsFromMats, applyColorSwap } from './tree.js';
import { Seen, acquireSeen, releaseSeen, norm3, foldPoint } from './fluid-domain-splats.js';
import { SYM_INKS, inkBasis } from './color-sym.js';

export { star238cWallSwapsFromMats, applyColorSwap };
export {
  MAX_SPLAT_COPIES,
  foldPoint,
  picToDomMatrix,
  picToDomBefore,
  picToDomBeforeExact,
  foldSpherePoint,
  nearbySplatCopiesS,
  tangentBasis,
  pushforwardVel,
  nearbySplatCopiesS2,
  nearbySplatCopies,
  nearbySplatCopies2,
  brushTargetPx,
  FLAT_PEN,
  flatTileInradius,
  viewSplatRadius,
  strokeSplats,
  starterSplats,
  unimodularLatticeRemap,
} from './fluid-domain-splats.js';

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
import { buildPlaneLattice } from '../../two-features-two-handles/src/motion-60hz.js';

export const MAX_FLUID_WALLS = 48;
export const MAX_FLUID_CUSPS = 4;

const REACHES = [5.4, 6.8, 8.2];
const Z_FAR = Math.cosh(14);
const NUDGE_X = 0.137;
const NUDGE_Y = 0.059;
const NUDGE_FLAT_Y = 0.15;
const SQRT3 = Math.sqrt(3);
const FLIP_X = [-1, 0, 0, 0, 1, 0, 0, 0, 1];
const FLIP_Y = [1, 0, 0, 0, -1, 0, 0, 0, 1];
const FRIEZE_STRIP_SCALE = 0.75;

const wrap01Tol = (x) => {
  const r = x - Math.floor(x);
  return r < 1e-10 || r > 1 - 1e-10 ? 0 : r;
};

const mirrorsOf = (st) =>
  Array.from({ length: st.B || 0 }, (_, k) =>
    ((st.crowns || [])[k] ? st.crowns[k].corners.map((j) => st.corners[j]) : [])
  );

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
    if (walls.length > MAX_FLUID_WALLS) return null;
    const trimmed = walls;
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
      if (!(rMaxP > 0)) {
        const wZ0 = trimmed[0].w[2];
        const waistP = wZ0 > 1.0001 ? Math.sqrt(Math.max(0, (wZ0 - 1) / (wZ0 + 1))) : 0.72;
        rMaxP = Math.max(0.65, Math.min(0.92, waistP));
      }
      const padX = Math.max(0.04, 0.07 * (maxX - minX));
      const padY = Math.max(0.04, 0.07 * (maxY - minY));
      const x0 = Math.max(-0.98, minX - padX);
      const x1 = Math.min(0.98, maxX + padX);
      const y0 = Math.max(-0.88, minY - padY);
      const y1 = Math.min(0.88, maxY + padY);
      let cx = 0.5 * (x0 + x1);
      let cy = 0.5 * (y0 + y1);
      let hx = Math.max(0.08, 0.5 * (x1 - x0));
      let hy = Math.max(0.08, Math.min(0.88, 0.5 * (y1 - y0)));
      const MAX_BOX_ASPECT = 2.5;
      if (hy > MAX_BOX_ASPECT * hx) { hx = Math.min(0.98, hy / MAX_BOX_ASPECT); cx = Math.max(-0.98 + hx, Math.min(0.98 - hx, cx)); }
      if (hx > MAX_BOX_ASPECT * hy) { hy = Math.min(0.88, hx / MAX_BOX_ASPECT); cy = Math.max(-0.88 + hy, Math.min(0.88 - hy, cy)); }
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
      hasFunnel: true,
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
      } else if (
        (ownArea !== null && (st.F || 0) === 0 && reach >= 5.2 && prevSig !== null && ownerSig === prevSig && rimEdges === 0)
        || (reach >= 6.8 && prevSig !== null && ownerSig === prevSig && ((st.F || 0) > 0 || rimEdges === 0))
      ) {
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
  if (selected.length > MAX_FLUID_WALLS) return null;
  const walls = selected;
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
    hasFunnel: (st.F || 0) > 0 || (st.halfFunnels || 0) > 0,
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

  if (st.colorSym === 'star238c' && walls.length === 3) {
    const wallSwaps = star238cWallSwapsFromMats(walls.map((w) => w.g));
    for (let i = 0; i < 3; i++) walls[i].colorSwap = wallSwaps[i];
    // (the three inks the swaps permute, and the matrices by which the fluid's shaders permute them: color-sym.js)
    domainOut.colorSym = { mode: 1, name: 'star238c', wallSwaps, inks: SYM_INKS, basis: inkBasis(SYM_INKS) };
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
