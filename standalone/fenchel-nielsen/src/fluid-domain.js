// fluid-domain.js — exact Dirichlet fundamental domains, Float64 point folding, picture-to-domain frame
// transport, hyperbolic tangent-vector pushforward, and symmetric multi-copy splat packet generation
// for the Fluid print across all hyperbolic orbifolds and flat 2222. Pure ES module (zero DOM/WebGL).

import { ORIGIN, mdot, unitPt, mul, mulInto, apply, inv, det, toDisc, toOrigin, tidy, horo } from './hyp.js';
import { geometry, TileSet, areaOf, inCollar, keyOf, cusped, tx, star238cWallSwapsFromMats, applyColorSwap } from './tree.js';
import { Seen, acquireSeen, releaseSeen, norm3, foldPoint } from './fluid-domain-splats.js';
import { SYM_INKS, inkBasis } from './color-sym.js';
import { tcPlan, tcApplies } from './tc-kernel.js';
import { tcGet, tcText, tcIsPlain, tcSetInfo, tcInfo, tcLive, tcUid } from './tc-store.js';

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
  tcLatticeRemap,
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

function o21Err(g) {
  return Math.max(
    Math.abs(g[0] * g[0] + g[3] * g[3] - g[6] * g[6] - 1),
    Math.abs(g[1] * g[1] + g[4] * g[4] - g[7] * g[7] - 1),
    Math.abs(g[2] * g[2] + g[5] * g[5] - g[8] * g[8] + 1),
    Math.abs(g[0] * g[1] + g[3] * g[4] - g[6] * g[7]),
    Math.abs(g[0] * g[2] + g[3] * g[5] - g[6] * g[8]),
    Math.abs(g[1] * g[2] + g[4] * g[5] - g[7] * g[8]),
  );
}

function invertO21Into(dst, gm) {
  dst[0] = gm[0]; dst[1] = gm[3]; dst[2] = -gm[6];
  dst[3] = gm[1]; dst[4] = gm[4]; dst[5] = -gm[7];
  dst[6] = -gm[2]; dst[7] = -gm[5]; dst[8] = gm[8];
  return dst;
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
    const pushQ = (vx, vy, own) => {
      qx[qn] = vx; qy[qn] = vy; qo[qn] = own; qn++;
      const v2 = vx * vx + vy * vy;
      if (v2 > nr2) nr2 = v2;
      if (vx < nMinX) nMinX = vx;
      if (vx > nMaxX) nMaxX = vx;
      if (vy < nMinY) nMinY = vy;
      if (vy > nMaxY) nMaxY = vy;
    };
    for (let i = 0; i < n; i++) {
      const j = i + 1 < n ? i + 1 : 0;
      const si = s[i], sj = s[j];
      const ina = si <= eps;
      const inb = sj <= eps;
      if (ina) pushQ(px[i], py[i], po[i]);
      if (ina !== inb) {
        const t = si / (si - sj);
        pushQ(px[i] + t * (px[j] - px[i]), py[i] + t * (py[j] - py[i]), ina ? k : po[i]);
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
 * The surface a colouring and a timing belong to (tc-store.js: "Time + Color"): its kind and its signature. An
 * assignment made on one surface is not looked at on another.
 */
export function tcSigOf(model) {
  if (!model || model.kind === 'B' || !model.st) return '';
  const st = model.st;
  if (model.kind === 'S') return 'S|' + (st.key || '');
  if (model.kind === 'E') return model.euclid ? 'E|' + (st.key || '') : 'E|2222:' + (Array.isArray(st.pair) ? st.pair.join(',') : '');
  return 'H|' + sigText(model);
}

/**
 * What the assignment that is on adds to a domain's key ('' if none is on for this surface): a change of it is a
 * change of the fluid's piece. Its number, not its text: when a slider reshapes the surface the same assignment is
 * said in other generators (tc-kernel.js), and the fluid's piece is still the same one, reshaped.
 */
export function tcKeySuffix(model) {
  const a = tcGet();
  return tcLive() && a.sig && !tcIsPlain(a) && a.sig === tcSigOf(model) ? '#tc' + tcUid() : '';
}
/** The assignment that is on for this surface as the address says it (tc-store.js, tcText), or ''. */
export function tcAddressText(model) {
  const a = tcGet();
  return tcLive() && a.sig && !tcIsPlain(a) && a.sig === tcSigOf(model) ? tcText(a) : '';
}

/**
 * Intrinsic shape key independent of `st.view` and `st.root`.
 */
export function domainShapeKey(model) {
  const st = model.st;
  if (model.kind === 'B') return 'B|' + (st.key || '');
  const tcs = tcKeySuffix(model);
  if (model.kind === 'S') return 'S|' + (st.key || '') + tcs;
  if (model.kind === 'E') {
    if (model.euclid) return 'E|' + st.key + tcs + '|' + Number(st.len || 0).toFixed(6) + '|' + Number(st.tw || 0).toFixed(6);
    return 'E|' + st.len.toFixed(6) + '|' + st.tw.toFixed(6) + '|' + st.pair.join(',') + tcs;
  }
  if (st.elementary) return `H|${sigText(model)}${tcs}|elem|${Number(st.cuts[1].len).toFixed(6)}`;
  const pantsKey = st.pants.map((pp) => pp.map(keyOf).join(',')).join(';');
  const cutsKey = Object.keys(st.cuts)
    .sort((a, b) => Number(a) - Number(b) || String(a).localeCompare(String(b)))
    .map((id) => {
      const c = st.cuts[id];
      return `${id}:${Number(c.len).toFixed(6)}:${Number(c.tw).toFixed(6)}:${c.vis ? 1 : 0}`;
    })
    .join('|');
  return `H|${sigText(model)}${tcs}|${pantsKey}|${cutsKey}`;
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

function euclidGens(key, L, h, aSq) {
  const rx = [1, 0, 0, 0, -1, 0], ry = [-1, 0, 0, 0, 1, 0], halfRot = [-1, 0, 0, 0, -1, 0];
  const r60 = [0.5, -SQRT3 / 2, 0, SQRT3 / 2, 0.5, 0], r90 = [0, -1, 0, 1, 0, 0], r120 = [-0.5, -SQRT3 / 2, 0, SQRT3 / 2, -0.5, 0];
  const table = {
    '**': [rx], '*x': [rx], 'i*': [rx],
    xx: [[1, 0, 0.5 * L, 0, -1, 0]], ix: [[1, 0, 0.5 * L, 0, -1, 0]],
    '*ii': [ry], '22i': [halfRot],
    '2*i': [ry, [-1, 0, 0.5 * L, 0, -1, 0]],
    '22*': [rx, [-1, 0, 0, 0, -1, 2 * h]],
    '22x': [halfRot, [1, 0, 0.5 * L, 0, -1, 2 * h]],
    '*2222': [ry, rx], '2*22': [ry, rx], '*22i': [ry, rx],
    '*632': [r60, rx], 632: [r60],
    '*442': [r90, rx], 442: [r90], '4*2': [r90, [0, -1, 0.5 * aSq, -1, 0, 0.5 * aSq]],
    '*333': [r120, ry], 333: [r120], '3*3': [r120, rx],
  };
  return table[key] || [];
}

function generateEuclidSyms(key, m, e1, e2, invLat) {
  const L = m.L, h = AREA / L, aSq = Math.hypot(m.v1[0], m.v1[1]), frieze = !!m.frieze;
  const gens = euclidGens(key, L, h, aSq);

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

function euclidGinv([a, b, c, d]) {
  return [a * a + b * b, a * c + b * d, c * c + d * d];
}

function isCompactExactArea(poly, surfArea) {
  for (let i = 0; i < poly.own.length; i++) if (poly.own[i] < 0) return false;
  for (let i = 0; i < poly.P.length; i++) {
    const pp = poly.P[i];
    if (!(pp[0] * pp[0] + pp[1] * pp[1] < 1 - 1e-12)) return false;
  }
  return Math.abs(polyAreaHyp(poly.P.map(kleinToHyp)) - surfArea) < 1e-3 * (1 + surfArea);
}

function computeNbCentres(geo) {
  if (geo._domNbCentres) return { nbCentres: geo._domNbCentres, nbFlips: geo._domNbFlips };
  const nbCentres = new Array(geo.nb.length), nbFlips = new Array(geo.nb.length);
  for (let y = 0; y < geo.nb.length; y++) {
    nbCentres[y] = [null, null]; nbFlips[y] = [null, null];
    for (let par = 0; par < 2; par++) {
      const list = geo.nb[y][par], arr = new Float64Array(list.length * 3), fl = new Uint8Array(list.length);
      for (let k = 0; k < list.length; k++) {
        const r = list[k], c0 = geo.hex[r.y].centre, rM = r.M;
        arr[k * 3] = rM[0] * c0[0] + rM[1] * c0[1] + rM[2] * c0[2];
        arr[k * 3 + 1] = rM[3] * c0[0] + rM[4] * c0[1] + rM[5] * c0[2];
        arr[k * 3 + 2] = rM[6] * c0[0] + rM[7] * c0[1] + rM[8] * c0[2];
        fl[k] = det(rM) < 0 ? 1 : 0;
      }
      nbCentres[y][par] = arr; nbFlips[y][par] = fl;
    }
  }
  geo._domNbCentres = nbCentres; geo._domNbFlips = nbFlips;
  return { nbCentres, nbFlips };
}

/**
 * The fluid's piece of surface. Where a colouring or a timing is on for this surface ("Time + Color": tc-store.js),
 * the piece is that of the symmetries that cost nothing, as many copies of the surface's own piece as the assignment
 * has values, and it carries `tc`: what the jets and the view need to lay each copy in its colour and at its time
 * (tc-kernel.js). Where the assignment cannot be met, the surface's own piece is given and tcInfo() says why.
 */
// (an assignment that the fluid could not take on a piece of surface: on the same surface reshaped it is tried again
// only now and then, so that a slider does not wait for a piece that will not be made)
let tcRefused = null, tcRetryMs = 350;
const tcNow = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
/** How long a refused assignment waits before it is tried on the surface reshaped (ms; 0: every time, as the tests want it). */
export const tcSetRetryMs = (ms) => { tcRetryMs = Math.max(0, Number(ms) || 0); };

/**
 * How the surface's pairs of pants stand in the picture, and which they are: with these an assignment is followed
 * from the last piece of surface to this one while a slider reshapes it (tc-kernel.js). Null off the hyperbolic plane.
 */
export function tcLinkOf(model) {
  if (!(model && model.kind === 'H' && model.st && !model.st.elementary && Array.isArray(model.st.pants))) return null;
  const geo = model.geo || geometry(model.st);
  return { frames: geo.M, pantsKey: model.st.pants.map((pp) => pp.map(keyOf).join(',')).join(';') };
}

/**
 * The assignment's plan on the surface's own piece `base`, for a print that needs no fluid (clocks.js): { tc, … } of
 * tc-kernel.js's tcPlan, or null where none is on or it cannot be met (tcInfo() then says why).
 */
export function tcPlanOn(model, base) {
  if (!model || !base || base.tc) return null;
  const sig = tcSigOf(model);
  if (!tcApplies(sig)) return null;
  if (model.st && model.st.colorSym) { tcSetInfo({ sig, problem: 'This surface has a colouring of its own.', index: 1 }); return null; }
  try { return tcPlan(base, sig, tcLinkOf(model)); } catch (err) { tcSetInfo({ sig, problem: 'The offsets could not be worked out on this surface.', index: 1 }); return null; }
}

/**
 * The picture carried into the frame of the surface's own piece, not folded into the piece (hyperbolic surfaces):
 * for a print that keeps count of the copies itself (clocks-view.js, through tcViewInto).
 */
export function picToPieceRaw(model, base) {
  if (!model || !base || base.kind !== 'H' || !base.C0) return null;
  const geo = model.geo || geometry(model.st);
  return mul(base.C0, inv(geo.M[base.domPants]));
}

export function buildFluidDomain(model) {
  const base = buildBaseDomain(model);
  if (!base) return base;
  const sig = tcSigOf(model);
  base.tcSig = sig;
  if (!tcApplies(sig)) return base;
  const uid = tcUid();
  const refuse = (problem) => { tcSetInfo({ sig, problem, index: 1 }); tcRefused = { sig, uid, key: base.key, at: tcNow() }; return base; };
  if (tcRefused && tcRefused.sig === sig && tcRefused.uid === uid && tcRefused.key !== base.key && tcNow() - tcRefused.at < tcRetryMs) return base;
  if (model.st && model.st.colorSym) return refuse('This surface has a colouring of its own.');
  const link = tcLinkOf(model);
  let plan = null;
  try { plan = tcPlan(base, sig, link); } catch (err) { return refuse('The offsets could not be worked out on this surface.'); }
  if (!plan) { if (tcInfo().sig === sig && tcInfo().problem) tcRefused = { sig, uid, key: base.key, at: tcNow() }; return base; }
  tcRefused = null;
  if (plan.kind === 'S') return plan.domain;
  if (plan.kind === 'E') {
    const d = plan.domain;
    d.Ginv = euclidGinv(d.inv);
    delete d.gaussU; delete d.gaussPair;
    return d;
  }
  const out = kernelDomainH(base, plan);
  if (typeof out === 'string') return refuse(out);
  return out;
}

/** The Poincaré disc's radius beyond which a piece of surface is too large for the fluid's one grid. */
const KERNEL_RMAX = 0.93;

/**
 * The piece of surface of the symmetries that cost nothing (hyperbolic surfaces): the Dirichlet piece of that
 * subgroup round the same point as the surface's own. Its elements are found by walking over the walls of the
 * surface's own piece, each wall carrying the value of the symmetry across it (tc.walls); every element within a
 * distance is reached by such a walk through elements no farther. Gives the domain, or a sentence that says why not.
 */
function kernelDomainH(base, plan) {
  const tc = plan.tc, N = tc.N, gw = tc.walls, nW = gw.length;
  if (base.hasFunnel || base.hasIdeal || (base.cusps && base.cusps.length)) return 'Not yet on a surface with a cusp or a funnel.';
  if (!(base.area > 0) || !nW) return 'This surface has no piece to copy.';
  const area = base.area * N;
  const els = [], all = [{ g: [1, 0, 0, 0, 1, 0, 0, 0, 1], vi: 0, flip: false }];
  const seen = acquireSeen(2e-3, 4096);
  let poly = null, exact = false;
  // (a round piece of this area reaches this far; the walls stand at up to twice that, and no piece is round)
  const round = Math.acosh(1 + area / (2 * Math.PI));
  try {
    seen.addXYZ(0, 0, 1, false);
    for (let R = Math.max(2.2, 2 * round + 0.6); R <= 11.5 && !exact; R += 1.3) {
      const zLim = Math.cosh(R);
      for (let h = 0; h < all.length && all.length < 60000; h++) {
        const a = all[h], g = a.g;
        for (let i = 0; i < nW; i++) {
          const wg = gw[i].g, z = g[6] * wg[2] + g[7] * wg[5] + g[8] * wg[8];
          if (!(z <= zLim)) continue;
          const flip = a.flip !== (det(wg) < 0);
          if (!seen.addXYZ(g[0] * wg[2] + g[1] * wg[5] + g[2] * wg[8], g[3] * wg[2] + g[4] * wg[5] + g[5] * wg[8], z, flip)) continue;
          const gn = tidy(mul(g, wg)), vi = tc.mul[a.vi * N + gw[i].vi];
          all.push({ g: gn, vi, flip });
          if (vi === 0 && gn[8] > 1 + 1e-6) els.push({ id: els.length, g: gn, w: [gn[2], gn[5], gn[8]], flip, hops: 0, err: o21Err(gn) });
        }
      }
      if (els.length < 3) continue;
      poly = clipKleinDomain(els);
      exact = !!poly && isCompactExactArea(poly, area);
      if (all.length >= 60000) break;
    }
  } finally {
    releaseSeen(seen);
  }
  if (!poly || !exact) return 'The piece of surface that ' + N + ' copies make did not close.';
  const walls = collectPolyWalls(els, poly, false);
  if (!walls) return 'The piece of surface that ' + N + ' copies make has more than ' + MAX_FLUID_WALLS + ' walls.';
  const [, rMaxP] = polyMaxRadii(poly);
  if (!(rMaxP < KERNEL_RMAX)) return 'The piece of surface that ' + N + ' copies make is too large for the fluid.';
  const rBox = Math.min(0.96, Math.max(rMaxP * 1.14, rMaxP + 0.06));
  const { domCenter, domHalf } = polyBoundingBox(poly, rBox, 0.98);
  return {
    kind: 'H', key: base.key, domPants: base.domPants, p0: base.p0, C0: base.C0, C0inv: base.C0inv,
    walls, rMaxP, rBox, domCenter, domHalf, hasIdeal: false, hasFunnel: false, cusps: [],
    splatRadius: base.splatRadius, area, tc,
  };
}

/** The surface's own piece for the fluid, whatever colouring or timing is on (the dialog reads the generators off it). */
export const baseFluidDomain = (model) => { const base = buildBaseDomain(model); if (base) base.tcSig = tcSigOf(model); return base; };

function buildBaseDomain(model) {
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
      const syms = generateEuclidSyms(em.key, em, e1, e2, invLat);
      const area = frieze ? 2 * em.L * stripHalf : em.area;
      return {
        kind: 'E', key, euclidKey: em.key, frieze, stripHalf, e1, e2, inv: invLat,
        Ginv: euclidGinv(invLat),
        area,
        splatRadius: frieze ? 0.14 : Math.max(0.09, Math.min(0.16, 0.14 * Math.sqrt(AREA / Math.max(0.5, area)))),
        syms, uv0: pickGenericEuclidUV(syms, e1, e2, frieze),
      };
    }

    const fm = modelOf(model.st);
    const lat = buildPlaneLattice(fm.v1, fm.v2);
    const syms = [{ M: [1, 0, 0, 1], t: [0, 0], A: [1, 0, 0, 1], det: 1 }, { M: [-1, 0, 0, -1], t: [0, 0], A: [-1, 0, 0, -1], det: 1 }];
    const rawDet = fm.v1[0] * fm.v2[1] - fm.v1[1] * fm.v2[0];
    let gaussU = [1, 0, 0, 1];
    if (Math.abs(rawDet) > 1e-12) {
      // Exact GL_2(Z) matrix relating reduced lattice [e1, e2] to [fm.v1, fm.v2].
      const g00 = Math.round((fm.v2[1] * lat.e1[0] - fm.v2[0] * lat.e1[1]) / rawDet);
      const g10 = Math.round((-fm.v1[1] * lat.e1[0] + fm.v1[0] * lat.e1[1]) / rawDet);
      const g01 = Math.round((fm.v2[1] * lat.e2[0] - fm.v2[0] * lat.e2[1]) / rawDet);
      const g11 = Math.round((-fm.v1[1] * lat.e2[0] + fm.v1[0] * lat.e2[1]) / rawDet);
      if (Math.abs(g00 * g11 - g01 * g10) === 1) gaussU = [g00, g01, g10, g11];
    }
    return {
      kind: 'E', key, frieze: false, stripHalf: 0, e1: lat.e1, e2: lat.e2, inv: lat.inv,
      Ginv: euclidGinv(lat.inv),
      area: AREA, splatRadius: 0.14, syms, uv0: pickGenericEuclidUV(syms, lat.e1, lat.e2, false),
      gaussU, gaussPair: Array.isArray(model.st.pair) ? model.st.pair.join(',') : '',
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
    const trimmed = collectPolyWalls(els, finalPoly, true);
    if (!trimmed) return null;

    const [rMaxKlein, rMaxP0] = polyMaxRadii(finalPoly);
    let rMaxP = rMaxP0;
    if (!(rMaxP > 0)) {
      const wZ0 = trimmed[0].w[2];
      const waistP = wZ0 > 1.0001 ? Math.sqrt(Math.max(0, (wZ0 - 1) / (wZ0 + 1))) : 0.72;
      rMaxP = Math.max(0.65, Math.min(0.92, waistP));
    }
    const { domCenter, domHalf } = polyBoundingBox(finalPoly, 0.97, 0.88);
    return {
      kind: 'H', key, domPants: 0, p0, C0, C0inv, walls: trimmed, rMaxP, rBox: 0.97,
      domCenter, domHalf, hasIdeal: true, hasFunnel: true, cusps: [],
      splatRadius: Math.max(0.075, Math.min((rMaxP > 0.70 || trimmed.length >= 16) ? 0.15 : 0.22, 0.115 * Math.sqrt(2.5 / Math.PI))),
    };
  }

  if (!st.pants || !st.pants.length) return null;

  let domPants = -1;
  if (st.mirrorDouble === 'cone-crown') {
    const topIdx = st.pants.findIndex((pp) => pp[1].twin);
    if (topIdx >= 0 && !geo.hex[topIdx].flat) domPants = topIdx;
  }
  if (domPants < 0) {
    // Pick the non-flat, non-collar pants with minimum max-cut eccentricity to minimize rim distortion.
    const far = pantsReach(st);
    let best = Infinity;
    for (let y = 0; y < geo.hex.length; y++) {
      if (!geo.hex[y].flat && !inCollar(st.pants[y]) && far[y] < best) { best = far[y]; domPants = y; }
    }
  }
  if (domPants < 0) domPants = geo.hex.findIndex((_, y) => !inCollar(st.pants[y]));
  if (domPants < 0) domPants = geo.hex.findIndex((h) => !h.flat);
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

    const { nbCentres, nbFlips } = computeNbCentres(geo);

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
          if (isCompact && isCompactExactArea(poly, surfArea)) {
            closedExact = true;
            break;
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
            if (ag[8] > 1 + 1e-6 && ag[8] <= Z_FAR && !seen.hasXYZ(-ag[6], -ag[7], ag[8], a.flip)) {
              takeFromMat(invertO21Into(_mTmp, ag), a.flip, a.hops, a.err * 2);
            }
          }

          for (let oi = 0; oi < owners.length; oi++) {
            const a = owners[oi];
            if (a.hops > 1) continue;
            const ag = a.g, aid = a.id, aFlip = a.flip, aErr = a.err, aHops1 = a.hops + 1;
            const aBase = aid * 32768;
            const tryProd = (m, n, flipAB) => {
              const g8 = m[6] * n[2] + m[7] * n[5] + m[8] * n[8];
              if (!(g8 > 1 + 1e-5 && g8 <= Z_FAR)) return;
              const prod8 = m[8] * n[8];
              const errG = (prod8 / (g8 > 1 ? g8 : 1)) * (aErr + bRef.err + 1e-13 * prod8);
              if (errG > 1e-6) return;
              const g2 = m[0] * n[2] + m[1] * n[5] + m[2] * n[8];
              const g5 = m[3] * n[2] + m[4] * n[5] + m[5] * n[8];
              if (!seen.hasXYZ(g2, g5, g8, flipAB)) {
                mulInto(_gTmp, m, n);
                takeFromMat(_gTmp, flipAB, aHops1, errG);
              }
            };
            let bRef;
            for (let bi = 0; bi < baseNear.length; bi++) {
              const b = bRef = baseNear[bi];
              const pk = aBase + b.id;
              if (closedPairs.has(pk)) continue;
              closedPairs.add(pk);
              const flipAB = aFlip !== b.flip;
              tryProd(ag, b.g, flipAB);
              tryProd(b.g, ag, flipAB);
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
        if (isCompactExactArea(finalPoly, surfArea)) break;
        if (rimEdges === 0 && prevSig !== null && ownerSig === prevSig) break;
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

  const walls = collectPolyWalls(els, finalPoly, false);
  if (!walls) return null;

  let rimEdges = 0;
  if (finalPoly) {
    for (let i = 0; i < finalPoly.own.length; i++) if (finalPoly.own[i] < 0) rimEdges++;
  }
  const [rMaxKlein, rMaxP] = polyMaxRadii(finalPoly);
  const hasIdeal = rimEdges > 0 || rMaxKlein > 0.9985;
  const rBox = hasIdeal ? 0.97 : Math.min(0.96, Math.max(rMaxP * 1.14, rMaxP + 0.06));
  if ((st.F || 0) > 0 || !(surfArea > 0.2)) surfArea = Math.max(2.5, surfArea);
  const splatRadius = Math.max(0.075, Math.min((rMaxP > 0.70 || walls.length >= 16) ? 0.15 : 0.22, 0.115 * Math.sqrt(surfArea / Math.PI)));
  const { domCenter, domHalf } = polyBoundingBox(finalPoly, rBox, 0.98);

  const areaFinal = ownArea === null ? surfArea : ownArea;
  // Area-equivalent fundamental tile radius (invariant to eccentric Dirichlet seed placement near a single mirror,
  // e.g. 4*3 where min wall distance is 0.0525 even though area=0.524 is 7x larger than *237).
  const rEqInrad = areaFinal > 1e-4 ? 2 * Math.asinh(Math.sqrt(areaFinal / (4 * Math.PI))) : rMaxP;
  const effInradius = !hasIdeal && rMaxP > 0.05 && rMaxP < 0.45
    ? Math.min(rMaxP, rEqInrad * Math.min(1, rEqInrad / 0.26))
    : undefined;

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
    area: areaFinal,
    ...(effInradius > 0 ? { _inradius: effInradius } : null),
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

const _wTidy = new Float64Array(9);
const _wTmp = new Float64Array(9);

function collectPolyWalls(els, finalPoly, fallbackAll) {
  const wallSeen = acquireSeen(2e-3, 128);
  const selected = [];
  try {
    wallSeen.addXYZ(0, 0, 1, false);
    const addWall = (g) => {
      tidyExactInto(_wTidy, g);
      const w0 = _wTidy[2], w1 = _wTidy[5], w2 = _wTidy[8];
      if (!(w2 > 1 + 1e-6)) return;
      const flip = det(_wTidy) < 0;
      if (!wallSeen.addXYZ(w0, w1, w2, flip)) return;
      const gm = [_wTidy[0], _wTidy[1], w0, _wTidy[3], _wTidy[4], w1, _wTidy[6], _wTidy[7], w2];
      tidyExactInto(_wTidy, invertO21Into(_wTmp, gm));
      selected.push({ w: [w0, w1, w2], g: gm, gInv: Array.from(_wTidy), flip });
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
    if (fallbackAll && !selected.length) {
      for (const e of els) { addWall(e.g); addWall(inv(e.g)); }
    }
  } finally {
    releaseSeen(wallSeen);
  }
  selected.sort((a, b) => a.w[2] - b.w[2]);
  return selected.length && selected.length <= MAX_FLUID_WALLS ? selected : null;
}

function polyMaxRadii(finalPoly) {
  let rMaxKlein = 0, rMaxP = 0;
  if (finalPoly) {
    for (let i = 0; i < finalPoly.P.length; i++) {
      const p = finalPoly.P[i], rK = Math.hypot(p[0], p[1]);
      if (rK > rMaxKlein) rMaxKlein = rK;
      if (rK < 0.9999) {
        const rP = rK / (1 + Math.sqrt(Math.max(0, 1 - rK * rK)));
        if (rP > rMaxP) rMaxP = rP;
      }
    }
  }
  return [rMaxKlein, rMaxP];
}

function polyBoundingBox(finalPoly, rBox, maxY = 0.98) {
  if (!finalPoly || !finalPoly.P || !finalPoly.P.length) {
    return { domCenter: [0, 0], domHalf: [rBox, rBox] };
  }
  let minX = 0, maxX = 0, minY = 0, maxYVal = 0;
  const includePt = (pt) => {
    if (pt[0] < minX) minX = pt[0];
    if (pt[0] > maxX) maxX = pt[0];
    if (pt[1] < minY) minY = pt[1];
    if (pt[1] > maxYVal) maxYVal = pt[1];
  };
  const P = finalPoly.P, own = finalPoly.own, nPoly = P.length;
  for (let i = 0; i < nPoly; i++) {
    const a = P[i], b = P[(i + 1) % nPoly];
    includePt(kleinToPoincare(a));
    if (own[i] < 0) sampleIdealArc(a, b, 5, 1, 4, includePt);
    else includePt(kleinToPoincare([0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1])]));
  }
  const padX = Math.max(0.04, 0.07 * (maxX - minX));
  const padY = Math.max(0.04, 0.07 * (maxYVal - minY));
  return clampDomBox(Math.max(-0.98, minX - padX), Math.min(0.98, maxX + padX), Math.max(-maxY, minY - padY), Math.min(maxY, maxYVal + padY), maxY);
}

function kleinToPoincare(p) {
  const r2 = p[0] * p[0] + p[1] * p[1];
  const d = 1 + Math.sqrt(Math.max(0, 1 - r2));
  return [p[0] / d, p[1] / d];
}

function sampleIdealArc(a, b, steps, kStart, kEnd, cb) {
  const ang0 = Math.atan2(a[1], a[0]);
  let dAng = Math.atan2(b[1], b[0]) - ang0;
  if (dAng <= -Math.PI) dAng += 2 * Math.PI;
  else if (dAng > Math.PI) dAng -= 2 * Math.PI;
  for (let k = kStart; k <= kEnd; k++) {
    const ang = ang0 + (k / steps) * dAng;
    cb([Math.cos(ang), Math.sin(ang)]);
  }
}

function clampDomBox(x0, x1, y0, y1) {
  let cx = 0.5 * (x0 + x1), cy = 0.5 * (y0 + y1);
  let hx = Math.max(0.08, 0.5 * (x1 - x0)), hy = Math.max(0.08, 0.5 * (y1 - y0));
  const MAX_BOX_ASPECT = 2.5;
  if (hy > MAX_BOX_ASPECT * hx) {
    hx = Math.min(0.98, hy / MAX_BOX_ASPECT);
    cx = Math.max(-0.98 + hx, Math.min(0.98 - hx, cx));
  }
  if (hx > MAX_BOX_ASPECT * hy) {
    hy = Math.min(0.98, hx / MAX_BOX_ASPECT);
    cy = Math.max(-0.98 + hy, Math.min(0.98 - hy, cy));
  }
  return { domCenter: [cx, cy], domHalf: [hx, hy], hx, hy };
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
    if (z[0] < minX) minX = z[0]; if (z[0] > maxX) maxX = z[0];
    if (z[1] < minY) minY = z[1]; if (z[1] > maxY) maxY = z[1];
  };
  const tryIncludeZ = (z) => {
    const r2 = z[0] * z[0] + z[1] * z[1];
    const p = r2 >= 0.9998 ? poincareToHyp([(0.999 / Math.sqrt(r2)) * z[0], (0.999 / Math.sqrt(r2)) * z[1]]) : poincareToHyp(z);
    if (bestCuspS(p) <= CORE_S_MAX) includeZ(z);
  };

  const P = finalPoly.P, own = finalPoly.own, nPoly = P.length;
  for (let i = 0; i < nPoly; i++) {
    const a = P[i], b = P[(i + 1) % nPoly];
    if (own[i] < 0) sampleIdealArc(a, b, 8, 0, 8, tryIncludeZ);
    else for (let k = 0; k <= 24; k++) tryIncludeZ(kleinToPoincare([a[0] + (k / 24) * (b[0] - a[0]), a[1] + (k / 24) * (b[1] - a[1])]));
  }

  // Also include every active cusp's s = 1.15 horocycle arc inside the Dirichlet domain.
  const yBand = Math.exp(1.15), inv2y = 0.5 / yBand, y2 = yBand * yBand;
  for (let k = 0; k < cusps.length; k++) {
    const F = cusps[k].F;
    for (let j = 0; j < 16; j++) {
      const x = (j + 0.5) / 16, x2 = x * x;
      const pDom = apply(F, [2 * x * inv2y, (1 - x2 - y2) * inv2y, (1 + x2 + y2) * inv2y]);
      let inside = true;
      for (let w = 0; w < domainOut.walls.length; w++) {
        const ww = domainOut.walls[w].w;
        if (-(pDom[0] * ww[0] + pDom[1] * ww[1] - pDom[2] * ww[2]) < pDom[2] - 1e-4) { inside = false; break; }
      }
      if (inside) includeZ(toDisc(pDom));
    }
  }

  const [oldCx, oldCy] = domainOut.domCenter, [oldHx, oldHy] = domainOut.domHalf;
  const padX = Math.max(0.04, 0.06 * (maxX - minX)), padY = Math.max(0.04, 0.06 * (maxY - minY));
  const x0 = Math.max(oldCx - oldHx, -0.98, minX - padX), x1 = Math.min(oldCx + oldHx, 0.98, maxX + padX);
  const y0 = Math.max(oldCy - oldHy, -0.98, minY - padY), y1 = Math.min(oldCy + oldHy, 0.98, maxY + padY);
  if (!(x1 > x0 + 0.12) || !(y1 > y0 + 0.12)) return;

  const box = clampDomBox(x0, x1, y0, y1);
  if (box.hx * box.hy < oldHx * oldHy - 1e-4) {
    domainOut.domCenter = box.domCenter;
    domainOut.domHalf = box.domHalf;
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
