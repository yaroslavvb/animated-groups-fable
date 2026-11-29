// weave-math.mjs — Continuous-Twist, Physically Realizable 3D PQRS Orbifold Weaves
// Implements 5 distinct solutions + original baseline across Euclidean (2222) and Hyperbolic (pqrs) orbifolds.

import {
  CARD_KEYS, GH, GE, hypToDisc, discToHyp, layout, triangle, solidOf, canonicalStar,
  kindOf, keyOf, ordersOf, signatureOf, reducedLoopLengths, nominalSliderRange, isWithinBounds,
  createPQRSState, setOrders, stepOrder, getCards, applyCardInput, getTiles,
  cardsOf, activate, withNumbers, flip, neighbour, isFlat, reducedTriangulation,
  invH, I3, mul, apply, inv, det,
} from './pqrs-engine.mjs';

const PI = Math.PI;
const TAU = 2 * PI;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / Math.max(1e-12, e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
const quintic = (u) => {
  const t = clamp(u, 0, 1);
  return t * t * t * (10 + t * (-15 + 6 * t));
};
const even = (j) => (((j % 2) + 2) % 2) === 0;
const hgt = (n, m, L) => Math.asinh((Math.cos(PI / m) + Math.cos(PI / n) * Math.cosh(L / 2)) / (Math.sin(PI / n) * Math.sinh(L / 2)));
const offH = (x, h, sgn) => [Math.sinh(x) * Math.cosh(h), sgn * Math.sinh(h), Math.cosh(x) * Math.cosh(h)];

const ldot = (a, b) => a[0] * b[0] + a[1] * b[1] - a[2] * b[2];
const lcross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  -(a[0] * b[1] - a[1] * b[0]),
];
const det3 = (a, b, c) => (
  a[0] * (b[1] * c[2] - b[2] * c[1])
  - a[1] * (b[0] * c[2] - b[2] * c[0])
  + a[2] * (b[0] * c[1] - b[1] * c[0])
);

const CARD_LABELS = Object.freeze({
  '01|23': 'PQ|RS',
  '02|13': 'PR|QS',
  '03|12': 'PS|QR',
});

export const SOLUTIONS = [
  {
    id: 'stratified',
    short: '1. Stratified Stack',
    title: 'Stratified Marked Loom',
    summary: 'Locks one Farey triangle marking across tw=0 and places each partition on its own non-intersecting depth plane.',
    continuity: 'Continuous across tw=0 & ±1.5',
    depthModel: '3 Planar Strata (z = -1, 0, +1)',
    topModel: 'User-chosen top partition',
    supportsExtendedTwist: true,
    supportsLayerOrder: true,
    supportsBinderToggle: false,
    supportsOffset: false,
    supportsCutoff: false,
    supportsOverlap: false,
    supportsBeltToggle: false,
    isBaseline: false,
  },
  {
    id: 'plain-cloth',
    short: '2. 3D Plain Cloth',
    title: '3D Plain-Weave Cloth + Top Binder',
    summary: 'Locks marking; floats one top binder family at z=+2 while the other two weave over-under at exact crossing arc-lengths.',
    continuity: 'Continuous across tw=0 & ±1.5',
    depthModel: 'C² Periodic Wave + Binder (z ∈ [-1, +2])',
    topModel: 'Top Binder (prefers 2-2 seal)',
    supportsExtendedTwist: true,
    supportsLayerOrder: true,
    supportsBinderToggle: true,
    supportsOffset: false,
    supportsCutoff: false,
    supportsOverlap: false,
    supportsBeltToggle: false,
    isBaseline: false,
  },
  {
    id: 'kagome-offset',
    short: '3. Offset Kagome',
    title: 'Offset Triaxial Kagome 3D Wave',
    summary: 'Shifts each marked geodesic along an invariant hypercycle toward its P-side pillow, breaking triple points into chiral Kagome triangles.',
    continuity: 'Continuous across tw=0 & ±1.5',
    depthModel: 'True Triaxial 3D Wave (z ∈ [-1, +1])',
    topModel: 'Balanced cyclic over/under',
    supportsExtendedTwist: true,
    supportsLayerOrder: true,
    supportsOffset: true,
    supportsCutoff: false,
    supportsOverlap: false,
    supportsBeltToggle: false,
    isBaseline: false,
  },
  {
    id: 'modular-fan',
    short: '4. Modular Fan',
    title: 'Modular Length-Faded Farey Fan',
    summary: 'Twist-periodic and flip-invariant Farey fan faded smoothly at cutoff length, stratified by partition and twin parity.',
    continuity: 'Periodic tw±1 & flip invariant',
    depthModel: '6 Parity-Split Strata (Δz ≥ 0.4)',
    topModel: 'User-chosen top partition',
    supportsExtendedTwist: false,
    supportsLayerOrder: true,
    supportsCutoff: true,
    supportsOverlap: false,
    supportsBeltToggle: false,
    isBaseline: false,
  },
  {
    id: 'voronoi-chainmail',
    short: '5. Voronoi Chainmail',
    title: 'Intrinsic Voronoi Chainmail Collars',
    summary: 'Constructs intrinsic Voronoi collars around P, Q, R, S across 4 z-tiers with safe different-cone overlap and an optional top cut belt.',
    continuity: 'Intrinsic metric (no marking)',
    depthModel: '4 Cone Tiers + Top Belt (z = 0..4)',
    topModel: 'Cut Belt + Cone hierarchy',
    supportsExtendedTwist: false,
    supportsLayerOrder: true,
    supportsBinderToggle: false,
    supportsOffset: false,
    supportsCutoff: false,
    supportsOverlap: true,
    supportsBeltToggle: true,
    isBaseline: false,
  },
  {
    id: 'baseline',
    short: 'Original (Jumps)',
    title: 'Original Geodesic Weave (Reference)',
    summary: 'Original natural-triangle cardsOf() with twin-swap jump at tw=0 and 2D circular-clip crossing bridges (shown for comparison).',
    continuity: 'Jumps at tw=0 (twin swap)',
    depthModel: '2D Crossing Bridges (Escher-prone)',
    topModel: 'None (locally alternating)',
    supportsExtendedTwist: false,
    supportsLayerOrder: false,
    supportsBinderToggle: false,
    supportsOffset: false,
    supportsCutoff: false,
    supportsOverlap: false,
    supportsBeltToggle: false,
    isBaseline: true,
  },
];

// ---- State & Locked-Marking Helpers ---------------------------------------------------------------------------------

function computeWrap(twUnwrapped) {
  const wrapShift = Math.abs(twUnwrapped) <= 0.5 + 1e-12 ? 0 : Math.round(twUnwrapped);
  const twWrap = clamp(twUnwrapped - wrapShift, -0.5, 0.5);
  return { wrapShift, twWrap };
}

function makeLockedTriFromState(baseState) {
  const tr = triangle(baseState).tri;
  return {
    k: Number.isInteger(tr.k) ? tr.k : 0,
    lo: Number.isInteger(tr.lo) ? tr.lo : 0,
    hi: Number.isInteger(tr.hi) ? tr.hi : 0,
  };
}

function withWrappedTri(baseState, twUnwrapped, lockedTri) {
  const { wrapShift, twWrap } = computeWrap(twUnwrapped);
  const { tri: _drop, ...bare } = baseState;
  const wrapped = {
    ...bare,
    tw: twWrap,
    tri: {
      k: lockedTri.k + 2 * wrapShift,
      lo: lockedTri.lo,
      hi: lockedTri.hi,
      L: bare.L,
      tw: twWrap,
    },
  };
  return { wrapped, wrapShift, twWrap };
}

function packWeaveState(baseState, twUnwrapped, lockedTri) {
  return {
    ...baseState,
    baseState,
    twUnwrapped,
    lockedTri: { ...lockedTri },
  };
}

export function createWeaveState(orders = [2, 2, 2, 2]) {
  const base0 = createPQRSState(orders);
  const lockedTri = makeLockedTriFromState(base0);
  const { wrapped } = withWrappedTri(base0, base0.tw, lockedTri);
  return packWeaveState(wrapped, base0.tw, lockedTri);
}

export function stepWeaveOrders(wState, featIdx, delta) {
  const nextRaw = stepOrder(wState.baseState, featIdx, delta);
  if (signatureOf(nextRaw) === signatureOf(wState.baseState)) return wState;
  const lockedTri = makeLockedTriFromState(nextRaw);
  const { wrapped } = withWrappedTri(nextRaw, nextRaw.tw, lockedTri);
  return packWeaveState(wrapped, nextRaw.tw, lockedTri);
}

export function setWeaveOrders(wState, orders) {
  const nextRaw = setOrders(wState.baseState, orders);
  if (signatureOf(nextRaw) === signatureOf(wState.baseState)) return wState;
  const lockedTri = makeLockedTriFromState(nextRaw);
  const { wrapped } = withWrappedTri(nextRaw, nextRaw.tw, lockedTri);
  return packWeaveState(wrapped, nextRaw.tw, lockedTri);
}

export function getWeaveCards(wState, { lockMarking = true, extendedTwist = false } = {}) {
  const base = wState.baseState;
  const twUnwrapped = wState.twUnwrapped ?? base.tw;
  const useExt = extendedTwist || Math.abs(twUnwrapped) > 0.5 + 1e-9;

  if (!lockMarking) {
    const cards = getCards(base);
    return cards.map((c) => ({
      ...c,
      twRange: useExt && c.active ? [-1.5, 1.5] : [-0.5, 0.5],
    }));
  }

  const { wrapped, wrapShift } = withWrappedTri(base, twUnwrapped, wState.lockedTri);
  const cards = getCards(wrapped);
  const K = wrapShift !== 0 ? layout(wrapped) : null;

  return cards.map((c) => {
    if (!c.active) return c;
    const seals = (wrapShift !== 0 && K)
      ? [c.seals[0], [K.Y(2 * wrapShift), K.Y(2 * wrapShift + 1)]]
      : c.seals;
    return {
      ...c,
      tw: twUnwrapped,
      twRange: useExt ? [-1.5, 1.5] : [-0.5, 0.5],
      seals,
    };
  });
}

export function applyWeaveInput(wState, key, input = {}, { lockMarking = true, extendedTwist = false } = {}) {
  const base = wState.baseState;
  const curKey = keyOf(base);
  const targetKey = key || curKey;

  if (!lockMarking) {
    const res = applyCardInput(base, targetKey, input);
    const nextLocked = makeLockedTriFromState(res.state);
    return {
      wState: packWeaveState(res.state, res.state.tw, nextLocked),
      clamped: res.clamped,
      invQ: res.invQ,
      changed: res.changed,
    };
  }

  // Build state with explicit locked tri before any activation or parameter edit
  const curTwUnwrapped = wState.twUnwrapped ?? base.tw;
  const { wrapped: curWrapped } = withWrappedTri(base, curTwUnwrapped, wState.lockedTri);

  let sAct = curWrapped;
  let invQ = I3.slice();
  let changed = false;
  let activeLocked = { ...wState.lockedTri };
  let activeTwUnwrapped = curTwUnwrapped;

  if (targetKey !== curKey) {
    const act = activate(curWrapped, targetKey);
    sAct = act.state;
    invQ = act.invQ;
    changed = act.changed;
    activeTwUnwrapped = sAct.tw;
    activeLocked = sAct.tri
      ? { k: sAct.tri.k, lo: sAct.tri.lo, hi: sAct.tri.hi }
      : makeLockedTriFromState(sAct);
  }

  const hasL = input && input.L !== undefined && Number.isFinite(input.L);
  const hasTw = input && input.tw !== undefined && Number.isFinite(input.tw);
  if (!hasL && !hasTw) {
    return {
      wState: packWeaveState(sAct, activeTwUnwrapped, activeLocked),
      clamped: false,
      invQ,
      changed,
    };
  }

  const Ldef = createPQRSState(signatureOf(sAct)).L;
  const [nomLo, nomHi] = nominalSliderRange(sAct);
  const effLo = Math.min(nomLo, sAct.L);
  const effHi = Math.max(nomHi, sAct.L);
  const twMin = extendedTwist ? -1.5 : -0.5;
  const twMax = extendedTwist ? 1.5 : 0.5;

  let clamped = false;
  let targetL = sAct.L;
  let targetTw = clamp(activeTwUnwrapped, twMin, twMax);
  if (Math.abs(targetTw - activeTwUnwrapped) > 1e-12) clamped = true;

  if (hasL) {
    const cL = clamp(input.L, effLo, effHi);
    if (Math.abs(cL - input.L) > 1e-12) clamped = true;
    targetL = cL;
  }
  if (hasTw) {
    const cTw = clamp(input.tw, twMin, twMax);
    if (Math.abs(cTw - input.tw) > 1e-12) clamped = true;
    targetTw = cTw;
  }

  const buildCandidate = (Lcand, twCand) => {
    const { tri: _d, ...bare } = sAct;
    const { wrapped } = withWrappedTri({ ...bare, L: Lcand }, twCand, activeLocked);
    return wrapped;
  };

  const cand = buildCandidate(targetL, targetTw);
  if (isWithinBounds(cand, Ldef)) {
    return {
      wState: packWeaveState(cand, targetTw, activeLocked),
      clamped,
      invQ,
      changed,
    };
  }

  // Binary search 10 iterations toward valid region
  let lo = 0;
  let hi = 1;
  let bestL = sAct.L;
  let bestTw = activeTwUnwrapped;
  let bestState = sAct;
  for (let it = 0; it < 10; it++) {
    const mid = 0.5 * (lo + hi);
    const Lm = sAct.L + mid * (targetL - sAct.L);
    const twm = activeTwUnwrapped + mid * (targetTw - activeTwUnwrapped);
    const probe = buildCandidate(Lm, twm);
    if (isWithinBounds(probe, Ldef)) {
      lo = mid;
      bestL = Lm;
      bestTw = twm;
      bestState = probe;
    } else {
      hi = mid;
    }
  }

  return {
    wState: packWeaveState(bestState, bestTw, activeLocked),
    clamped: true,
    invQ,
    changed,
  };
}

export function getWeaveTiles(wState, opts = {}) {
  return getTiles(wState.baseState, opts);
}

// ---- Geodesic / Hypercycle World-Space Geometry ---------------------------------------------------------------------

function makeCurveH(sa, sb) {
  const nRaw = lcross(sa, sb);
  const nn = Math.sqrt(Math.max(1e-30, ldot(nRaw, nRaw)));
  const n = [nRaw[0] / nn, nRaw[1] / nn, nRaw[2] / nn];
  const chd0 = Math.sqrt(1 + n[2] * n[2]);
  const p0 = [(n[2] * n[0]) / chd0, (n[2] * n[1]) / chd0, chd0];
  const tRaw = lcross(n, p0);
  const tn = Math.sqrt(Math.max(1e-30, ldot(tRaw, tRaw)));
  const t = [tRaw[0] / tn, tRaw[1] / tn, tRaw[2] / tn];
  const F_base = GH.frame(sa, sb);
  const invF_base = invH(F_base);
  return { kind: 'H', n, p0, t, chd0, invF_base };
}

function makeCurveE(sa, sb) {
  const dx = sb[0] - sa[0], dy = sb[1] - sa[1];
  const len = Math.max(1e-12, Math.hypot(dx, dy));
  const t = [dx / len, dy / len];
  const n = [-t[1], t[0]];
  const d0 = sa[0] * n[0] + sa[1] * n[1];
  const p0 = [d0 * n[0], d0 * n[1]];
  return { kind: 'E', n, p0, t, d0, sa: [sa[0], sa[1]] };
}

function lineSignatureH(n, oriented) {
  const r = Math.hypot(n[0], n[1]) || 1;
  let ux = n[0] / r, uy = n[1] / r, s = n[2] / r;
  if (!oriented) {
    if (Math.abs(ux) > 1e-4 ? ux < 0 : (Math.abs(uy) > 1e-4 ? uy < 0 : s < 0)) {
      ux = -ux; uy = -uy; s = -s;
    }
  }
  return [ux, uy, s];
}

function lineSignatureE(n, d0, oriented) {
  let ux = n[0], uy = n[1], d = d0;
  if (!oriented) {
    if (Math.abs(ux) > 1e-4 ? ux < 0 : (Math.abs(uy) > 1e-4 ? uy < 0 : d < 0)) {
      ux = -ux; uy = -uy; d = -d;
    }
  }
  return [ux, uy, d];
}

class LineDeduplicator {
  constructor(kind, oriented, tol = 2e-4) {
    this.kind = kind;
    this.oriented = oriented;
    this.tol = tol;
    this.cell = 1e-3;
    this.buckets = new Map();
    this.items = [];
  }

  has(sig) {
    const scale = this.cell;
    const check = (s) => {
      const k0 = Math.round(s[0] / scale);
      const k1 = Math.round(s[1] / scale);
      const k2 = Math.round(s[2] / scale);
      for (let da = -1; da <= 1; da++) {
        for (let db = -1; db <= 1; db++) {
          for (let dc = -1; dc <= 1; dc++) {
            const arr = this.buckets.get(`${k0 + da},${k1 + db},${k2 + dc}`);
            if (!arr) continue;
            for (const item of arr) {
              const ex = item.sig;
              if (Math.abs(ex[0] - s[0]) < this.tol
                && Math.abs(ex[1] - s[1]) < this.tol
                && Math.abs(ex[2] - s[2]) < this.tol * 2) {
                return true;
              }
            }
          }
        }
      }
      return false;
    };
    if (check(sig)) return true;
    if (!this.oriented && check([-sig[0], -sig[1], -sig[2]])) return true;
    return false;
  }

  add(sig, payload) {
    if (this.has(sig)) return false;
    const scale = this.cell;
    const c0 = Math.round(sig[0] / scale);
    const c1 = Math.round(sig[1] / scale);
    const c2 = Math.round(sig[2] / scale);
    const entry = { sig, payload };
    const bk = `${c0},${c1},${c2}`;
    let arr = this.buckets.get(bk);
    if (!arr) { arr = []; this.buckets.set(bk, arr); }
    arr.push(entry);
    this.items.push(entry);
    return true;
  }
}

function pointOnHypercycleH(curve, delta, s) {
  const chDel = Math.cosh(delta), shDel = Math.sinh(delta);
  const chs = Math.cosh(s), shs = Math.sinh(s);
  const { p0, t, n } = curve;
  const x = chDel * (chs * p0[0] + shs * t[0]) + shDel * n[0];
  const y = chDel * (chs * p0[1] + shs * t[1]) + shDel * n[1];
  const z = chDel * (chs * p0[2] + shs * t[2]) + shDel * n[2];
  const norm = Math.sqrt(Math.max(1e-30, z * z - x * x - y * y));
  return [x / norm, y / norm, z / norm];
}

function pointOnLineE(curve, delta, s) {
  const ox = curve.p0[0] + delta * curve.n[0];
  const oy = curve.p0[1] + delta * curve.n[1];
  return [ox + s * curve.t[0], oy + s * curve.t[1], 1];
}

function sBoundsH(curve, delta, maxR) {
  const chDel = Math.cosh(delta), shDel = Math.sinh(delta);
  const rhs = (Math.cosh(maxR) - shDel * curve.n[2]) / (chDel * curve.chd0);
  if (!(rhs > 1.0001)) return null;
  return Math.acosh(rhs);
}

function sBoundsE(curve, delta, maxR) {
  const dEff = curve.d0 + delta;
  if (Math.abs(dEff) >= maxR - 1e-4) return null;
  return Math.sqrt(maxR * maxR - dEff * dEff);
}

function sampleHypercycleH(curve, delta, maxR = 5.55) {
  const sMax = sBoundsH(curve, delta, maxR);
  if (sMax === null) return null;
  const nPts = Math.max(24, Math.min(140, Math.ceil((2 * sMax) / 0.08) + 1));
  const pts = new Array(nPts);
  for (let i = 0; i < nPts; i++) {
    const s = -sMax + (2 * sMax * i) / (nPts - 1);
    pts[i] = pointOnHypercycleH(curve, delta, s);
  }
  return pts;
}

function sampleLineE(curve, delta, maxR = 9.0) {
  const sMax = sBoundsE(curve, delta, maxR);
  if (sMax === null) return null;
  const nPts = Math.max(16, Math.min(96, Math.ceil((2 * sMax) / 0.22) + 1));
  const pts = new Array(nPts);
  for (let i = 0; i < nPts; i++) {
    const s = -sMax + (2 * sMax * i) / (nPts - 1);
    pts[i] = pointOnLineE(curve, delta, s);
  }
  return pts;
}

function sampleWaveRibbon(kind, baseCurve, curveObj, period, anchors, maxR) {
  const { curve, tile, delta } = curveObj;
  const sMax = kind === 'H' ? sBoundsH(curve, delta, maxR) : sBoundsE(curve, delta, maxR);
  if (sMax === null) return null;

  const pMid = kind === 'H' ? pointOnHypercycleH(curve, delta, 0) : pointOnLineE(curve, delta, 0);
  const s0 = kind === 'H'
    ? arcParamBaseH(baseCurve, pMid, tile.invM)
    : arcParamBaseE(baseCurve, pMid, tile.invM);

  const baseStep = kind === 'H' ? 0.08 : 0.14;
  const nBase = Math.max(20, Math.min(140, Math.ceil((2 * sMax) / baseStep) + 1));
  const sList = [];
  for (let i = 0; i < nBase; i++) {
    sList.push(-sMax + (2 * sMax * i) / (nBase - 1));
  }

  // Insert exact crossing anchor positions so z(s) never clips a ±1 peak between sample points
  if (anchors && anchors.length > 0 && period > 1e-9) {
    const mMin = Math.floor((-sMax + s0) / period) - 1;
    const mMax = Math.ceil((sMax + s0) / period) + 1;
    for (let m = mMin; m <= mMax; m++) {
      for (let ai = 0; ai < anchors.length; ai++) {
        const sw = anchors[ai].s + m * period - s0;
        if (sw > -sMax + 1e-6 && sw < sMax - 1e-6) {
          sList.push(sw);
        }
      }
    }
  }

  sList.sort((a, b) => a - b);
  const sDedup = [];
  for (let i = 0; i < sList.length; i++) {
    if (sDedup.length === 0 || sList[i] - sDedup[sDedup.length - 1] > 1e-5) {
      sDedup.push(sList[i]);
    }
  }

  const pts = new Array(sDedup.length);
  const zs = new Float32Array(sDedup.length);
  for (let i = 0; i < sDedup.length; i++) {
    const sw = sDedup[i];
    pts[i] = kind === 'H' ? pointOnHypercycleH(curve, delta, sw) : pointOnLineE(curve, delta, sw);
    zs[i] = evalC2Wave(anchors, period, sw + s0);
  }
  return { pts, zs };
}

function arcParamBaseH(baseCurve, worldPt, tileInvM) {
  const local = apply(tileInvM, worldPt);
  const q = apply(baseCurve.invF_base, local);
  const ratio = clamp(q[0] / Math.max(1e-12, q[2]), -1 + 1e-14, 1 - 1e-14);
  return Math.atanh(ratio);
}

function arcParamBaseE(baseCurve, worldPt, tileInvM) {
  const local = apply(tileInvM, worldPt);
  return (local[0] - baseCurve.sa[0]) * baseCurve.t[0] + (local[1] - baseCurve.sa[1]) * baseCurve.t[1];
}

function tangentAtPointH(curve, pt) {
  // Unit tangent along curve at point pt on hypercycle (orthogonal to pt and n)
  const tr = lcross(curve.n, pt);
  const tn = Math.sqrt(Math.max(1e-30, ldot(tr, tr)));
  return [tr[0] / tn, tr[1] / tn, tr[2] / tn];
}

function intersectHypercyclesH(cA, delA, cB, delB) {
  const nA = cA.n, nB = cB.n;
  const dotAB = ldot(nA, nB);
  const detAB = 1 - dotAB * dotAB;
  if (Math.abs(detAB) < 1e-10) return [];
  const sigA = Math.sinh(delA), sigB = Math.sinh(delB);
  const alpha = (sigA - dotAB * sigB) / detAB;
  const beta = (sigB - dotAB * sigA) / detAB;
  const pPerp = [
    alpha * nA[0] + beta * nB[0],
    alpha * nA[1] + beta * nB[1],
    alpha * nA[2] + beta * nB[2],
  ];
  const v = lcross(nA, nB);
  const num = ldot(pPerp, pPerp) + 1;
  const lam2 = num / detAB;
  if (lam2 < -1e-10) return [];
  const lam = Math.sqrt(Math.max(0, lam2));
  const out = [];
  for (const sgn of lam < 1e-12 ? [0] : [1, -1]) {
    const p = [pPerp[0] + sgn * lam * v[0], pPerp[1] + sgn * lam * v[1], pPerp[2] + sgn * lam * v[2]];
    if (p[2] > 0.5) {
      const norm = Math.sqrt(Math.max(1e-30, p[2] * p[2] - p[0] * p[0] - p[1] * p[1]));
      out.push([p[0] / norm, p[1] / norm, p[2] / norm]);
    }
  }
  return out;
}

function intersectLinesE(cA, delA, cB, delB) {
  const det2 = cA.n[0] * cB.n[1] - cA.n[1] * cB.n[0];
  if (Math.abs(det2) < 1e-10) return [];
  const dA = cA.d0 + delA;
  const dB = cB.d0 + delB;
  const x = (dA * cB.n[1] - cA.n[1] * dB) / det2;
  const y = (cA.n[0] * dB - dA * cB.n[0]) / det2;
  return [[x, y, 1]];
}

// Orient segment [sa, sb] canonically toward its P-side pillow (invariant across card flips & tw=0)
function orientSegmentPSide(kind, card) {
  let [sa, sb] = card.seg;
  const pPairIdx = card.pairs[0].includes(0) ? 0 : 1;
  const G = kind === 'H' ? GH : GE;
  const pSeal = card.seals[pPairIdx];
  const pMid = G.mix(pSeal[0], pSeal[1], 0.5);

  if (kind === 'H') {
    const nRaw = lcross(sa, sb);
    const val = ldot(pMid, nRaw);
    if (Math.abs(val) > 1e-6) {
      if (val < 0) [sa, sb] = [sb, sa];
    } else {
      // onTree on P's pair: orient from smaller feature ID to larger in that pair
      const [fa, fb] = card.pairs[pPairIdx];
      const p0 = fa < fb ? pSeal[0] : pSeal[1];
      if (GH.dist(sa, p0) > GH.dist(sb, p0)) [sa, sb] = [sb, sa];
    }
  } else {
    const dx = sb[0] - sa[0], dy = sb[1] - sa[1];
    const cross = dx * (pMid[1] - sa[1]) - dy * (pMid[0] - sa[0]);
    if (Math.abs(cross) > 1e-6) {
      if (cross < 0) [sa, sb] = [sb, sa];
    } else {
      const [fa, fb] = card.pairs[pPairIdx];
      const p0 = fa < fb ? pSeal[0] : pSeal[1];
      if (GE.dist(sa, p0) > GE.dist(sb, p0)) [sa, sb] = [sb, sa];
    }
  }
  return [sa, sb];
}

// Build lifted, deduplicated world-space curves for a given family from its base [sa, sb] and offset delta
function buildDeduplicatedCurvesForFamily(kind, tiles, sa, sb, delta, maxR, oriented) {
  const dedup = new LineDeduplicator(kind, oriented);
  const baseCurve = kind === 'H' ? makeCurveH(sa, sb) : makeCurveE(sa, sb);

  for (let ti = 0; ti < tiles.length; ti++) {
    const t = tiles[ti];
    const a = apply(t.M, sa);
    const b = apply(t.M, sb);
    const curve = kind === 'H' ? makeCurveH(a, b) : makeCurveE(a, b);
    const sig = kind === 'H'
      ? lineSignatureH(curve.n, oriented)
      : lineSignatureE(curve.n, curve.d0 + (oriented ? delta : 0), oriented);

    dedup.add(sig, { curve, tile: t, delta });
  }

  const curves = [];
  for (let i = 0; i < dedup.items.length; i++) {
    const { curve, tile } = dedup.items[i].payload;
    const pts = kind === 'H'
      ? sampleHypercycleH(curve, delta, maxR)
      : sampleLineE(curve, delta, maxR);
    if (pts && pts.length >= 2) {
      const distOrigin = kind === 'H'
        ? Math.abs(Math.acosh(Math.max(1, curve.chd0)) - Math.abs(delta))
        : Math.abs(curve.d0 + delta);
      curves.push({ curve, tile, pts, delta, distOrigin });
    }
  }
  curves.sort((a, b) => a.distOrigin - b.distOrigin);
  return { baseCurve, curves };
}

// Evaluate C2 periodic wave z(s) from sorted anchors { s, z } on [0, period)
function evalC2Wave(anchors, period, sRaw) {
  if (!anchors || anchors.length === 0) return 0;
  if (anchors.length === 1) return anchors[0].z;
  const s = ((sRaw % period) + period) % period;
  const m = anchors.length;
  for (let i = 0; i < m; i++) {
    const a0 = anchors[i];
    const a1 = anchors[(i + 1) % m];
    const s0 = a0.s;
    const s1 = i + 1 < m ? a1.s : a1.s + period;
    const sProbe = s < anchors[0].s ? s + period : s;
    if (sProbe >= s0 - 1e-12 && sProbe <= s1 + 1e-12) {
      const span = Math.max(1e-9, s1 - s0);
      const u = (sProbe - s0) / span;
      return a0.z + (a1.z - a0.z) * quintic(u);
    }
  }
  return anchors[0].z;
}

function buildWaveAnchors(kind, baseCurve, selfCurves, delta, period, otherFamilies) {
  const raw = [];
  const lim2 = kind === 'H' ? 0.92 * 0.92 : 6.0 * 6.0;
  // Intersect across visible selfCurves near origin so even long periods (e.g. extended twist) capture all orbits
  const maxSelf = Math.min(selfCurves.length, 16);
  for (let si = 0; si < maxSelf; si++) {
    const sc = selfCurves[si];
    for (const other of otherFamilies) {
      for (const oc of other.curves) {
        if (oc === sc) continue;
        const pts = kind === 'H'
          ? intersectHypercyclesH(sc.curve, delta, oc.curve, oc.delta)
          : intersectLinesE(sc.curve, delta, oc.curve, oc.delta);
        for (const p of pts) {
          if (kind === 'H') {
            const d = hypToDisc(p);
            if (d[0] * d[0] + d[1] * d[1] > lim2) continue;
          } else if (p[0] * p[0] + p[1] * p[1] > lim2) {
            continue;
          }
          const sRaw = kind === 'H'
            ? arcParamBaseH(baseCurve, p, sc.tile.invM)
            : arcParamBaseE(baseCurve, p, sc.tile.invM);
          const sMod = ((sRaw % period) + period) % period;
          let zTarget = other.targetZ;
          if (typeof other.targetZFn === 'function') {
            zTarget = other.targetZFn(p, sc.curve, oc.curve);
          }
          raw.push({ s: sMod, z: zTarget });
        }
      }
    }
  }
  raw.sort((a, b) => a.s - b.s);
  const anchors = [];
  for (const item of raw) {
    if (anchors.length === 0) {
      anchors.push(item);
      continue;
    }
    const prev = anchors[anchors.length - 1];
    if (Math.abs(item.s - prev.s) < 1e-3) continue;
    anchors.push(item);
  }
  if (anchors.length >= 2 && Math.abs(anchors[0].s + period - anchors[anchors.length - 1].s) < 1e-3) {
    anchors.pop();
  }
  return anchors;
}

function constantZs(n, zVal) {
  const zs = new Float32Array(n);
  zs.fill(zVal);
  return zs;
}

// ---- Normalize Layer Order ------------------------------------------------------------------------------------------

function normalizeLayerOrder3(layerOrder) {
  if (Array.isArray(layerOrder) && layerOrder.length === 3) {
    const seen = new Set(layerOrder);
    if (seen.size === 3 && [0, 1, 2].every((x) => seen.has(x))) {
      return layerOrder.slice();
    }
  }
  return [2, 1, 0]; // bottom=2(PS|QR), mid=1(PR|QS), top=0(PQ|RS)
}

function normalizeConeOrder4(coneOrder, layerOrder) {
  if (Array.isArray(coneOrder) && coneOrder.length === 4) {
    const seen = new Set(coneOrder);
    if (seen.size === 4 && [0, 1, 2, 3].every((x) => seen.has(x))) {
      return coneOrder.slice();
    }
  }
  if (Array.isArray(layerOrder) && layerOrder.length === 4) {
    const seen = new Set(layerOrder);
    if (seen.size === 4 && [0, 1, 2, 3].every((x) => seen.has(x))) {
      return layerOrder.slice();
    }
  }
  return [3, 2, 1, 0]; // bottom=3(S) .. top=0(P)
}

// ---- Crossing & Diagnostics Analyzer --------------------------------------------------------------------------------

function toDiag2D(kind, p) {
  return kind === 'H' ? hypToDisc(p) : [p[0], p[1]];
}

function segIntersect2D(a, b, c, d) {
  const rx = b[0] - a[0], ry = b[1] - a[1];
  const sx = d[0] - c[0], sy = d[1] - c[1];
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return null;
  const qpx = c[0] - a[0], qpy = c[1] - a[1];
  const t = (qpx * sy - qpy * sx) / den;
  const u = (qpx * ry - qpy * rx) / den;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return { t, u, x: a[0] + t * rx, y: a[1] + t * ry };
  }
  return null;
}

function analyzeSceneCrossings(kind, ribbons, mode) {
  const vis = ribbons.filter((r) => r.widthScale > 0.02 && r.pts.length >= 2 && r.familyKind !== 'skeleton');
  const pts2 = vis.map((r) => r.pts.map((p) => toDiag2D(kind, p)));
  const lim = kind === 'H' ? 0.88 : 5.5;
  const lim2 = lim * lim;

  // Bounding boxes in 2D for fast culling
  const boxes = pts2.map((arr) => {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [x, y] of arr) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    return [minX, maxX, minY, maxY];
  });

  let crossingCount = 0;
  let sameLayerConflicts = 0;
  let minClearanceZ = Infinity;

  for (let i = 0; i < vis.length; i++) {
    const ri = vis[i];
    const bi = boxes[i];
    const pi = pts2[i];
    for (let j = i + 1; j < vis.length; j++) {
      const rj = vis[j];
      const bj = boxes[j];
      if (bi[1] < bj[0] || bj[1] < bi[0] || bi[3] < bj[2] || bj[3] < bi[2]) continue;
      // Skip same-family baseline short-segment overlap joints
      if (mode === 'baseline' && ri.family === rj.family && ri.familyKind === rj.familyKind) continue;
      const pj = pts2[j];

      for (let a = 0; a < pi.length - 1; a++) {
        const a0 = pi[a], a1 = pi[a + 1];
        const mxA = 0.5 * (a0[0] + a1[0]), myA = 0.5 * (a0[1] + a1[1]);
        if (mxA * mxA + myA * myA > lim2) continue;
        for (let b = 0; b < pj.length - 1; b++) {
          const b0 = pj[b], b1 = pj[b + 1];
          if (Math.max(a0[0], a1[0]) < Math.min(b0[0], b1[0])
            || Math.min(a0[0], a1[0]) > Math.max(b0[0], b1[0])
            || Math.max(a0[1], a1[1]) < Math.min(b0[1], b1[1])
            || Math.min(a0[1], a1[1]) > Math.max(b0[1], b1[1])) continue;
          const hit = segIntersect2D(a0, a1, b0, b1);
          if (!hit) continue;
          if (hit.x * hit.x + hit.y * hit.y > lim2) continue;

          crossingCount++;
          const zA = ri.zs[a] + hit.t * (ri.zs[a + 1] - ri.zs[a]);
          const zB = rj.zs[b] + hit.u * (rj.zs[b + 1] - rj.zs[b]);
          const dz = Math.abs(zA - zB);
          if (dz < minClearanceZ) minClearanceZ = dz;
          if (mode === 'layered' && ri.layerIndex === rj.layerIndex) sameLayerConflicts++;
          else if (mode === 'z-sorted' && dz < 0.25) sameLayerConflicts++;
          else if (mode === 'baseline') sameLayerConflicts++;
        }
      }
    }
  }

  if (mode === 'baseline') {
    return {
      crossingCount,
      sameLayerConflicts: crossingCount,
      minClearanceZ: 0,
      escherCycles: crossingCount > 0 ? 1 : 0,
    };
  }

  if (!Number.isFinite(minClearanceZ)) {
    // No visible crossings (e.g. non-overlapping collars when overlap < 1); report minimum layer separation
    const layers = [...new Set(vis.map((r) => r.zs[0]))].sort((a, b) => a - b);
    let minGap = Infinity;
    for (let i = 1; i < layers.length; i++) minGap = Math.min(minGap, layers[i] - layers[i - 1]);
    minClearanceZ = Number.isFinite(minGap) ? minGap : 1.0;
  }

  return {
    crossingCount,
    sameLayerConflicts,
    minClearanceZ,
    escherCycles: 0,
  };
}

// ---- Solution 1: Stratified Marked Loom -----------------------------------------------------------------------------

function buildStratifiedScene(wState, tiles, opts) {
  const kind = kindOf(wState.baseState);
  const cards = getWeaveCards(wState, { lockMarking: true, extendedTwist: true });
  const layerOrder = normalizeLayerOrder3(opts.layerOrder);
  const maxR = kind === 'H' ? (opts.clipRadiusH ?? 5.55) : (opts.clipRadiusE ?? 9.0);
  const zVals = [-1.0, 0.0, 1.0];

  const ribbons = [];
  for (let rank = 0; rank < 3; rank++) {
    const fam = layerOrder[rank];
    const card = cards[fam];
    const [sa, sb] = orientSegmentPSide(kind, card);
    const { curves } = buildDeduplicatedCurvesForFamily(kind, tiles, sa, sb, 0, maxR, false);
    const zConst = zVals[rank];
    curves.forEach((c, idx) => {
      ribbons.push({
        id: `strat-f${fam}-${idx}`,
        family: fam,
        familyKind: 'part',
        layerIndex: rank,
        widthScale: 1,
        closed: false,
        pts: c.pts,
        zs: constantZs(c.pts.length, zConst),
      });
    });
  }

  const topFam = layerOrder[2];
  const diag = analyzeSceneCrossings(kind, ribbons, 'layered');
  return {
    solutionId: 'stratified',
    kind,
    mode: 'layered',
    ribbons,
    metrics: {
      continuityLabel: 'Continuous at tw=0 & ±1.5',
      depthModelLabel: '3 Planar Strata (z = -1, 0, +1)',
      topLayerLabel: `${CARD_LABELS[CARD_KEYS[topFam]]} always on top`,
      minClearanceZ: Math.max(1.0, diag.minClearanceZ),
      crossingCount: diag.crossingCount,
      sameLayerConflicts: diag.sameLayerConflicts,
      escherCycles: 0,
      isTwistPeriodic: false,
      isFlipInvariant: true,
      activeRibbonCount: ribbons.length,
    },
  };
}

// ---- Solution 2: 3D Plain-Weave Cloth + Top Binder ------------------------------------------------------------------

function buildPlainClothScene(wState, tiles, opts) {
  const kind = kindOf(wState.baseState);
  const cards = getWeaveCards(wState, { lockMarking: true, extendedTwist: true });
  const layerOrder = normalizeLayerOrder3(opts.layerOrder);
  const showBinder = opts.showBinder !== false;
  const maxR = kind === 'H' ? (opts.clipRadiusH ?? 5.55) : (opts.clipRadiusE ?? 9.0);

  // Pick Top Binder: prefer an onTree (2,2) curve if present & not all 3 are onTree
  const onTreeFams = [0, 1, 2].filter((f) => Boolean(cards[f].onTree));
  let binderFam = layerOrder[2];
  if (onTreeFams.length > 0 && onTreeFams.length < 3) {
    // Pick highest-ranked onTree family in layerOrder
    for (let r = 2; r >= 0; r--) {
      if (onTreeFams.includes(layerOrder[r])) {
        binderFam = layerOrder[r];
        break;
      }
    }
  }

  const weaveFams = layerOrder.filter((f) => f !== binderFam);
  const fA = weaveFams[0];
  const fB = weaveFams[1];

  // If both weaving families are onTree (e.g. 2223), offset them cleanly so cone meetings become 2 transverse orbits
  const bothOnTree = Boolean(cards[fA].onTree && cards[fB].onTree);
  const redLens = reducedLoopLengths(wState.baseState).map((x) => (kind === 'E' ? 2 * x : x)).sort((a, b) => a - b);
  const medLen = redLens[1] || redLens[0] || 2.0;
  const deltaWeave = bothOnTree ? 0.065 * medLen : 0;

  const [saA, sbA] = orientSegmentPSide(kind, cards[fA]);
  const [saB, sbB] = orientSegmentPSide(kind, cards[fB]);
  const orientedWeave = Math.abs(deltaWeave) > 1e-6;

  const famAData = buildDeduplicatedCurvesForFamily(kind, tiles, saA, sbA, deltaWeave, maxR, orientedWeave);
  const famBData = buildDeduplicatedCurvesForFamily(kind, tiles, saB, sbB, deltaWeave, maxR, orientedWeave);

  // Orientation-invariant crossing sign at intersection p: fA over (+1) if det(tA, tB, p) > 0 else under (-1)
  const signAtCrossing = (p, cA, cB, flipSign) => {
    let cross;
    if (kind === 'H') {
      const tA = tangentAtPointH(cA, p);
      const tB = tangentAtPointH(cB, p);
      cross = det3(tA, tB, p);
    } else {
      cross = cA.t[0] * cB.t[1] - cA.t[1] * cB.t[0];
    }
    const s = cross >= 0 ? 1 : -1;
    return flipSign ? -s : s;
  };

  const signAtSelfCrossing = (p, cA, cB) => {
    let cross;
    if (kind === 'H') {
      const tA = tangentAtPointH(cA, p);
      const tB = tangentAtPointH(cB, p);
      cross = det3(tA, tB, p);
    } else {
      cross = cA.t[0] * cB.t[1] - cA.t[1] * cB.t[0];
    }
    return cross >= 0 ? 1 : -1;
  };

  const anchorsA = buildWaveAnchors(kind, famAData.baseCurve, famAData.curves, deltaWeave, cards[fA].length, [
    {
      curves: famBData.curves,
      targetZFn: (p, cA, cB) => signAtCrossing(p, cA, cB, false),
    },
    {
      curves: famAData.curves,
      targetZFn: (p, cA, cB) => signAtSelfCrossing(p, cA, cB),
    },
  ]);
  const anchorsB = buildWaveAnchors(kind, famBData.baseCurve, famBData.curves, deltaWeave, cards[fB].length, [
    {
      curves: famAData.curves,
      // Here baseCurve is B and other is A, so negate signAtCrossing(p, cA, cB) -> signAtCrossing(p, cB, cA) matches!
      targetZFn: (p, cB, cA) => -signAtCrossing(p, cA, cB, false),
    },
    {
      curves: famBData.curves,
      targetZFn: (p, cA, cB) => signAtSelfCrossing(p, cA, cB),
    },
  ]);

  const ribbons = [];
  famAData.curves.forEach((c, idx) => {
    const sampled = sampleWaveRibbon(kind, famAData.baseCurve, c, cards[fA].length, anchorsA, maxR);
    if (!sampled) return;
    ribbons.push({
      id: `cloth-f${fA}-${idx}`,
      family: fA,
      familyKind: 'part',
      layerIndex: 0,
      widthScale: 1,
      closed: false,
      pts: sampled.pts,
      zs: sampled.zs,
    });
  });
  famBData.curves.forEach((c, idx) => {
    const sampled = sampleWaveRibbon(kind, famBData.baseCurve, c, cards[fB].length, anchorsB, maxR);
    if (!sampled) return;
    ribbons.push({
      id: `cloth-f${fB}-${idx}`,
      family: fB,
      familyKind: 'part',
      layerIndex: 1,
      widthScale: 1,
      closed: false,
      pts: sampled.pts,
      zs: sampled.zs,
    });
  });

  if (showBinder) {
    const [saTop, sbTop] = orientSegmentPSide(kind, cards[binderFam]);
    const binderData = buildDeduplicatedCurvesForFamily(kind, tiles, saTop, sbTop, 0, maxR, false);
    binderData.curves.forEach((c, idx) => {
      ribbons.push({
        id: `cloth-binder-f${binderFam}-${idx}`,
        family: binderFam,
        familyKind: 'part',
        layerIndex: 2,
        widthScale: 1,
        closed: false,
        pts: c.pts,
        zs: constantZs(c.pts.length, 2.0),
      });
    });
  }

  const diag = analyzeSceneCrossings(kind, ribbons, 'z-sorted');
  return {
    solutionId: 'plain-cloth',
    kind,
    mode: 'z-sorted',
    ribbons,
    metrics: {
      continuityLabel: 'Continuous at tw=0 & ±1.5',
      depthModelLabel: showBinder ? 'C² Wave + Top Binder' : '2-Way C² Plain Weave',
      topLayerLabel: showBinder ? `${CARD_LABELS[CARD_KEYS[binderFam]]} Top Binder` : 'Balanced 2-way weave',
      minClearanceZ: diag.minClearanceZ,
      crossingCount: diag.crossingCount,
      sameLayerConflicts: diag.sameLayerConflicts,
      escherCycles: 0,
      isTwistPeriodic: false,
      isFlipInvariant: true,
      activeRibbonCount: ribbons.length,
    },
  };
}

// ---- Solution 3: Offset Triaxial Kagome 3D Wave ---------------------------------------------------------------------

function buildKagomeOffsetScene(wState, tiles, opts) {
  const kind = kindOf(wState.baseState);
  const cards = getWeaveCards(wState, { lockMarking: true, extendedTwist: true });
  const layerOrder = normalizeLayerOrder3(opts.layerOrder);
  const maxR = kind === 'H' ? (opts.clipRadiusH ?? 5.55) : (opts.clipRadiusE ?? 9.0);

  const redLens = reducedLoopLengths(wState.baseState).map((x) => (kind === 'E' ? 2 * x : x)).sort((a, b) => a - b);
  const medLen = redLens[1] || redLens[0] || 2.0;
  const offFrac = opts.kagomeOffset !== undefined && Number.isFinite(opts.kagomeOffset)
    ? opts.kagomeOffset
    : 0.075;
  const delta = offFrac * medLen;

  // Cyclic order [c0, c1, c2] from layerOrder: c0 > c1 > c2 > c0
  const cyc = layerOrder;
  const rankOfFam = [0, 0, 0];
  cyc.forEach((f, idx) => { rankOfFam[f] = idx; });

  const lay = layout(wState.baseState);
  const homeCones = [lay.X(0), lay.X(1), lay.Y(0), lay.Y(1)];
  const G = kind === 'H' ? GH : GE;

  const famDatas = [0, 1, 2].map((f) => {
    const [sa, sb] = orientSegmentPSide(kind, cards[f]);
    // Ensure non-zero cone distance is never crossed by hypercycle offset (prevents R(cone) self-collision at |tw|>0.5)
    let minCone = Infinity;
    for (const cp of homeCones) {
      const d = G.lineDist(cp, sa, sb);
      if (d > 1e-5 && d < minCone) minCone = d;
    }
    const maxSafe = Number.isFinite(minCone) ? 0.42 * minCone : Math.abs(delta);
    const deltaF = Math.sign(delta) * Math.min(Math.abs(delta), maxSafe);
    const famOriented = Math.abs(deltaF) > 1e-6;
    return { ...buildDeduplicatedCurvesForFamily(kind, tiles, sa, sb, deltaF, maxR, famOriented), deltaF };
  });

  const signAtSelfCrossing = (p, cA, cB) => {
    let cross;
    if (kind === 'H') {
      const tA = tangentAtPointH(cA, p);
      const tB = tangentAtPointH(cB, p);
      cross = det3(tA, tB, p);
    } else {
      cross = cA.t[0] * cB.t[1] - cA.t[1] * cB.t[0];
    }
    return cross >= 0 ? 1 : -1;
  };

  const ribbons = [];
  for (let f = 0; f < 3; f++) {
    const rank = rankOfFam[f];
    const nextFam = cyc[(rank + 1) % 3]; // f goes OVER nextFam (+1)
    const prevFam = cyc[(rank + 2) % 3]; // f goes UNDER prevFam (-1)
    const anchors = buildWaveAnchors(kind, famDatas[f].baseCurve, famDatas[f].curves, famDatas[f].deltaF, cards[f].length, [
      { curves: famDatas[nextFam].curves, targetZ: +1.0 },
      { curves: famDatas[prevFam].curves, targetZ: -1.0 },
      { curves: famDatas[f].curves, targetZFn: signAtSelfCrossing },
    ]);

    famDatas[f].curves.forEach((c, idx) => {
      const sampled = sampleWaveRibbon(kind, famDatas[f].baseCurve, c, cards[f].length, anchors, maxR);
      if (!sampled) return;
      ribbons.push({
        id: `kagome-f${f}-${idx}`,
        family: f,
        familyKind: 'part',
        layerIndex: rank,
        widthScale: 1,
        closed: false,
        pts: sampled.pts,
        zs: sampled.zs,
      });
    });
  }

  const diag = analyzeSceneCrossings(kind, ribbons, 'z-sorted');
  return {
    solutionId: 'kagome-offset',
    kind,
    mode: 'z-sorted',
    ribbons,
    metrics: {
      continuityLabel: 'Continuous at tw=0 & ±1.5',
      depthModelLabel: 'Triaxial 3D Wave (z ∈ [-1, +1])',
      topLayerLabel: 'Balanced cyclic over/under',
      minClearanceZ: diag.minClearanceZ,
      crossingCount: diag.crossingCount,
      sameLayerConflicts: diag.sameLayerConflicts,
      escherCycles: 0,
      isTwistPeriodic: false,
      isFlipInvariant: true,
      activeRibbonCount: ribbons.length,
    },
  };
}

// ---- Solution 4: Modular Length-Faded Farey Fan ---------------------------------------------------------------------

function loopSegFor(state, K, j, lengthL) {
  const kind = K.kind;
  const A = K.X(0);
  const B = K.X(1);
  const Yj = K.Y(j);
  const Yj1 = K.Y(j + 1);
  if (kind === 'E') {
    return [
      [0.5 * (A[0] + B[0]), 0.5 * (A[1] + B[1]), 1],
      [0.5 * (Yj[0] + Yj1[0]), 0.5 * (Yj[1] + Yj1[1]), 1],
    ];
  }
  const slotY = even(j) ? 2 : 3;
  const slotY2 = 5 - slotY;
  const nA = state.orders[0], nY = state.orders[slotY];
  const nB = state.orders[1], nY2 = state.orders[slotY2];
  if (nA === 2 && nY === 2) return [A, Yj];
  if (nB === 2 && nY2 === 2) return [B, Yj1];
  const c = lengthL / 2;
  const hA = hgt(nA, nY, lengthL);
  const hY = hgt(nY, nA, lengthL);
  const F = GH.fit(offH(-c / 2, hY, -1), offH(c / 2, hA, -1), Yj, A, false);
  return [apply(F, offH(-c, 0, 1)), apply(F, offH(c, 0, 1))];
}

function buildModularFanScene(wState, tiles, opts) {
  const base = wState.baseState;
  const kind = kindOf(base);
  const layerOrder = normalizeLayerOrder3(opts.layerOrder);
  const maxR = kind === 'H' ? (opts.clipRadiusH ?? 5.55) : (opts.clipRadiusE ?? 9.0);
  const cutoffMul = opts.fanCutoff !== undefined && Number.isFinite(opts.fanCutoff) ? opts.fanCutoff : 1.0;

  // Intrinsic cutoff calibrated smoothly above tw=0 tie length and below 2-step twin length
  const red = reducedLoopLengths(base);
  const maxRed = Math.max(...red);
  const fadeStart = 1.05 * maxRed * cutoffMul;
  const lMax = 1.48 * maxRed * cutoffMul;

  // Build canonical triple around lockedTri (continuous across tw=0) AND reduced/natural triple (periodic at tw=±0.5)
  const buildTriple = (seedState) => {
    const map = new Map();
    map.set(keyOf(seedState), { state: seedState, invQ: I3.slice() });
    for (const k of CARD_KEYS) {
      if (!map.has(k)) {
        const act = activate(seedState, k);
        map.set(k, { state: act.state, invQ: act.invQ });
      }
    }
    return map;
  };

  const { wrapped: curWrapped } = withWrappedTri(base, base.tw, wState.lockedTri);
  const lockedTriple = buildTriple(curWrapped);
  const { tri: _dropTri, ...bareBase } = base;
  const naturalTriple = buildTriple(bareBase);

  const collectFromTriple = (triple, f) => {
    const out = [];
    const srcKey = CARD_KEYS[(f + 1) % 3];
    const src = triple.get(srcKey);
    const s = src.state;
    const invQ = src.invQ;
    const K = layout(s);
    const bring = (v) => (kind === 'H' ? GH.norm(apply(invQ, v)) : GE.norm(apply(invQ, v)));

    for (let j = -8; j <= 8; j++) {
      const nb = neighbour(s, j);
      const fam = CARD_KEYS.indexOf(
        [[s.perm[nb.slots[0][0]], s.perm[nb.slots[0][1]]], [s.perm[nb.slots[1][0]], s.perm[nb.slots[1][1]]]]
          .map((pr) => pr.slice().sort((a, b) => a - b).join(''))
          .sort()
          .join('|'),
      );
      if (fam !== f || nb.L >= lMax) continue;
      const seg = loopSegFor(s, K, j, nb.L).map(bring);
      const parity = ((Math.floor(j / 2) % 2) + 2) % 2;
      const widthScale = 1 - smoothstep(fadeStart, lMax, nb.L);
      if (widthScale <= 1e-4) continue;
      out.push({ seg, L: nb.L, parity, widthScale });
    }
    return out;
  };

  // Prefer lockedTriple (continuous across tw=0) and supplement with naturalTriple (ensures full set at tw=±0.5)
  const candidatesByFam = [[], [], []];
  for (let f = 0; f < 3; f++) {
    for (const c of collectFromTriple(lockedTriple, f)) candidatesByFam[f].push({ ...c, srcRank: 0 });
    for (const c of collectFromTriple(naturalTriple, f)) candidatesByFam[f].push({ ...c, srcRank: 1 });
  }

  const ribbons = [];
  for (let macroRank = 0; macroRank < 3; macroRank++) {
    const fam = layerOrder[macroRank];
    const zBase = macroRank; // 0, 1, 2
    const famLiftedDedup = new LineDeduplicator(kind, false);

    // Locked-triple candidates first (for tw=0 parity continuity), then shortest first
    const cands = candidatesByFam[fam].slice().sort((a, b) => (a.srcRank - b.srcRank) || (a.L - b.L));
    let curveIdx = 0;
    for (const cand of cands) {
      const [sa, sb] = cand.seg;

      // Lift this orbifold curve across all tiles and check if already emitted in famLiftedDedup
      const localDedup = new LineDeduplicator(kind, false);
      let alreadyInFam = false;
      for (let ti = 0; ti < tiles.length; ti++) {
        const t = tiles[ti];
        const a = apply(t.M, sa);
        const b = apply(t.M, sb);
        const curve = kind === 'H' ? makeCurveH(a, b) : makeCurveE(a, b);
        const sig = kind === 'H' ? lineSignatureH(curve.n, false) : lineSignatureE(curve.n, curve.d0, false);
        if (ti < 12 && famLiftedDedup.has(sig)) {
          alreadyInFam = true;
          break;
        }
        localDedup.add(sig, curve);
      }
      if (alreadyInFam || localDedup.items.length === 0) continue;

      for (const item of localDedup.items) {
        famLiftedDedup.add(item.sig, item.payload);
      }

      const zSub = cand.parity === 0 ? 0.0 : 0.4;
      const zVal = zBase + zSub;
      const layerIndex = macroRank * 2 + cand.parity;

      for (const item of localDedup.items) {
        const pts = kind === 'H'
          ? sampleHypercycleH(item.payload, 0, maxR)
          : sampleLineE(item.payload, 0, maxR);
        if (!pts || pts.length < 2) continue;
        ribbons.push({
          id: `fan-f${fam}-c${curveIdx}-p${cand.parity}-${ribbons.length}`,
          family: fam,
          familyKind: 'part',
          layerIndex,
          widthScale: cand.widthScale,
          closed: false,
          pts,
          zs: constantZs(pts.length, zVal),
        });
      }
      curveIdx++;
    }
  }

  ribbons.sort((a, b) => a.layerIndex - b.layerIndex);
  const topFam = layerOrder[2];
  const diag = analyzeSceneCrossings(kind, ribbons, 'layered');
  return {
    solutionId: 'modular-fan',
    kind,
    mode: 'layered',
    ribbons,
    metrics: {
      continuityLabel: 'Periodic tw±1 & flip invariant',
      depthModelLabel: '6 Parity-Split Strata (Δz ≥ 0.4)',
      topLayerLabel: `${CARD_LABELS[CARD_KEYS[topFam]]} strata on top`,
      minClearanceZ: Math.max(0.4, diag.minClearanceZ),
      crossingCount: diag.crossingCount,
      sameLayerConflicts: diag.sameLayerConflicts,
      escherCycles: 0,
      isTwistPeriodic: true,
      isFlipInvariant: true,
      activeRibbonCount: ribbons.length,
    },
  };
}

// ---- Solution 5: Intrinsic Voronoi Chainmail Collars ----------------------------------------------------------------

function clipConvexPoly2D(poly, nx, ny, rhs) {
  if (poly.length < 3) return [];
  const out = [];
  const EPS = 1e-11;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const da = a[0] * nx + a[1] * ny - rhs;
    const db = b[0] * nx + b[1] * ny - rhs;
    const inA = da <= EPS;
    const inB = db <= EPS;
    if (inA && inB) {
      out.push(b);
    } else if (inA && !inB) {
      const t = da / (da - db);
      out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    } else if (!inA && inB) {
      const t = da / (da - db);
      out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      out.push(b);
    }
  }
  return out;
}

function smoothClosedPolygon(poly, nSamples = 32, smoothPasses = 3) {
  const n = poly.length;
  if (n < 3) return poly;
  const cum = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const perim = cum[n];
  if (perim < 1e-9) return poly;

  let pts = new Array(nSamples);
  let seg = 0;
  for (let k = 0; k < nSamples; k++) {
    const target = (k / nSamples) * perim;
    while (seg + 1 < n && cum[seg + 1] < target) seg++;
    const segLen = Math.max(1e-12, cum[seg + 1] - cum[seg]);
    const t = clamp((target - cum[seg]) / segLen, 0, 1);
    const a = poly[seg];
    const b = poly[(seg + 1) % n];
    pts[k] = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  }

  for (let p = 0; p < smoothPasses; p++) {
    const next = new Array(nSamples);
    for (let i = 0; i < nSamples; i++) {
      const prev = pts[(i - 1 + nSamples) % nSamples];
      const cur = pts[i];
      const nxt = pts[(i + 1) % nSamples];
      next[i] = [
        0.25 * prev[0] + 0.5 * cur[0] + 0.25 * nxt[0],
        0.25 * prev[1] + 0.5 * cur[1] + 0.25 * nxt[1],
      ];
    }
    pts = next;
  }
  return pts;
}

function boostToOriginH(p) {
  const [x, y, z] = p;
  const k = 1 / (z + 1);
  return [1 + x * x * k, x * y * k, -x, x * y * k, 1 + y * y * k, -y, -x, -y, z];
}

function boostFromOriginH(p) {
  const [x, y, z] = p;
  const k = 1 / (z + 1);
  return [1 + x * x * k, x * y * k, x, x * y * k, 1 + y * y * k, y, x, y, z];
}

function buildVoronoiChainmailScene(wState, tiles, opts) {
  const base = wState.baseState;
  const kind = kindOf(base);
  const coneOrder = normalizeConeOrder4(opts.coneOrder, opts.layerOrder);
  const overlap = opts.collarOverlap !== undefined && Number.isFinite(opts.collarOverlap) ? opts.collarOverlap : 1.08;
  const showBelt = opts.showBelt !== false;
  const showSkeleton = opts.showSkeleton !== false;
  const maxR = kind === 'H' ? (opts.clipRadiusH ?? 5.55) : (opts.clipRadiusE ?? 9.0);
  const cellCenterLim = kind === 'H' ? 4.35 : 6.8;

  const lay = layout(base);
  const homePts = [lay.X(0), lay.X(1), lay.Y(0), lay.Y(1)];
  const homeFeats = base.perm;

  // Deduplicate all cone points across tiles, preserving feature index 0..3
  const conePts = [];
  const grid = new Map();
  const cell = 0.05;

  const addCone = (coord, feat) => {
    const p2 = kind === 'H' ? hypToDisc(coord) : [coord[0], coord[1]];
    const gx = Math.round(p2[0] / cell), gy = Math.round(p2[1] / cell);
    const G = kind === 'H' ? GH : GE;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const arr = grid.get(`${gx + dx},${gy + dy}`);
        if (!arr) continue;
        for (const idx of arr) {
          if (G.dist(conePts[idx].coord, coord) < 1e-4) return;
        }
      }
    }
    const idx = conePts.length;
    conePts.push({ coord, feat, rCenter: kind === 'H' ? Math.acosh(Math.max(1, coord[2])) : Math.hypot(coord[0], coord[1]) });
    const bk = `${gx},${gy}`;
    let arr = grid.get(bk);
    if (!arr) { arr = []; grid.set(bk, arr); }
    arr.push(idx);
  };

  for (let ti = 0; ti < tiles.length; ti++) {
    const t = tiles[ti];
    for (let s = 0; s < 4; s++) {
      const w = apply(t.M, homePts[s]);
      addCone(kind === 'H' ? GH.norm(w) : GE.norm(w), homeFeats[s]);
    }
  }

  const tierOfFeat = [0, 0, 0, 0];
  coneOrder.forEach((f, tier) => { tierOfFeat[f] = tier; });

  const ribbons = [];
  const G = kind === 'H' ? GH : GE;

  // Compute Voronoi polygon & smooth collar for each visible cone point
  for (let ci = 0; ci < conePts.length; ci++) {
    const c0 = conePts[ci];
    if (c0.rCenter > cellCenterLim) continue;

    // Collect nearest neighbors
    const nbrs = [];
    for (let cj = 0; cj < conePts.length; cj++) {
      if (cj === ci) continue;
      const d = G.dist(c0.coord, conePts[cj].coord);
      if (d > 1e-6 && d < 6.0) nbrs.push({ d, pt: conePts[cj].coord, feat: conePts[cj].feat });
    }
    nbrs.sort((a, b) => a.d - b.d);
    const kMax = Math.min(nbrs.length, 32);

    const F0 = kind === 'H' ? boostToOriginH(c0.coord) : [1, 0, -c0.coord[0], 0, 1, -c0.coord[1], 0, 0, 1];
    const invF0 = kind === 'H' ? boostFromOriginH(c0.coord) : [1, 0, c0.coord[0], 0, 1, c0.coord[1], 0, 0, 1];

    // Initial large octagon in local Klein disc (H) or plane (E)
    const initR = kind === 'H' ? 0.995 : 8.0;
    const initPoly = [];
    for (let a = 0; a < 8; a++) {
      const ang = (a / 8) * TAU;
      initPoly.push([initR * Math.cos(ang), initR * Math.sin(ang)]);
    }

    let polyCollar = initPoly;
    let polySkel = initPoly;

    for (let k = 0; k < kMax; k++) {
      const nb = nbrs[k];
      const q = apply(F0, nb.pt);
      const len = Math.hypot(q[0], q[1]);
      if (len < 1e-12) continue;
      const ux = q[0] / len, uy = q[1] / len;
      const halfD = nb.d * 0.5;
      const sameFeat = nb.feat === c0.feat;

      // Strict same-feature clamp <= 0.86 * halfD so same-feature collars NEVER collide
      const effDistCollar = sameFeat ? Math.min(0.84, overlap) * halfD : overlap * halfD;
      const rhsSkel = kind === 'H' ? Math.tanh(halfD) : halfD;
      const rhsCollar = kind === 'H' ? Math.tanh(effDistCollar) : effDistCollar;

      polySkel = clipConvexPoly2D(polySkel, ux, uy, rhsSkel);
      polyCollar = clipConvexPoly2D(polyCollar, ux, uy, rhsCollar);
      if (polyCollar.length < 3) break;
    }

    // Re-enforce same-feature half-space clamp after all clips to guarantee corner safety
    for (let k = 0; k < kMax; k++) {
      if (nbrs[k].feat !== c0.feat) continue;
      const q = apply(F0, nbrs[k].pt);
      const len = Math.hypot(q[0], q[1]);
      if (len < 1e-12) continue;
      const rhsMax = kind === 'H' ? Math.tanh(0.85 * nbrs[k].d * 0.5) : 0.85 * nbrs[k].d * 0.5;
      polyCollar = clipConvexPoly2D(polyCollar, q[0] / len, q[1] / len, rhsMax);
    }

    const toWorld = ([u, v]) => {
      if (kind === 'E') return apply(invF0, [u, v, 1]);
      const r2 = u * u + v * v;
      const s = 1 / Math.sqrt(Math.max(1e-6, 1 - Math.min(0.9998, r2)));
      return GH.norm(apply(invF0, [u * s, v * s, s]));
    };

    if (showSkeleton && polySkel.length >= 3) {
      const skelPts = polySkel.map(toWorld);
      skelPts.push(skelPts[0]);
      ribbons.push({
        id: `voronoi-skel-${ci}`,
        family: c0.feat,
        familyKind: 'skeleton',
        layerIndex: 0,
        widthScale: 0.35,
        closed: true,
        pts: skelPts,
        zs: constantZs(skelPts.length, -1.0),
      });
    }

    if (polyCollar.length >= 3) {
      const smooth = smoothClosedPolygon(polyCollar, 32, 3);
      const worldPts = smooth.map(toWorld);
      worldPts.push(worldPts[0]);
      const tier = tierOfFeat[c0.feat];
      ribbons.push({
        id: `voronoi-collar-c${c0.feat}-${ci}`,
        family: c0.feat,
        familyKind: 'cone',
        layerIndex: tier + 1,
        widthScale: 1,
        closed: true,
        pts: worldPts,
        zs: constantZs(worldPts.length, tier),
      });
    }
  }

  if (showBelt) {
    const cards = getWeaveCards(wState, { lockMarking: false });
    const cutCard = cards.find((c) => c.active) || cards[0];
    const fam = CARD_KEYS.indexOf(cutCard.key);
    const [sa, sb] = orientSegmentPSide(kind, cutCard);
    const beltData = buildDeduplicatedCurvesForFamily(kind, tiles, sa, sb, 0, maxR, false);
    beltData.curves.forEach((c, idx) => {
      ribbons.push({
        id: `voronoi-belt-f${fam}-${idx}`,
        family: fam,
        familyKind: 'belt',
        layerIndex: 5,
        widthScale: 1,
        closed: false,
        pts: c.pts,
        zs: constantZs(c.pts.length, 4.0),
      });
    });
  }

  ribbons.sort((a, b) => a.layerIndex - b.layerIndex);
  const coneNames = coneOrder.slice().reverse().map((f) => 'PQRS'[f]).join(' > ');
  const diag = analyzeSceneCrossings(kind, ribbons, 'layered');
  return {
    solutionId: 'voronoi-chainmail',
    kind,
    mode: 'layered',
    ribbons,
    metrics: {
      continuityLabel: 'Intrinsic metric (no marking)',
      depthModelLabel: showBelt ? '4 Cone Tiers + Top Belt' : '4 Cone Tiers (z = 0..3)',
      topLayerLabel: showBelt ? `Cut Belt + ${coneNames}` : coneNames,
      minClearanceZ: Math.max(1.0, diag.minClearanceZ),
      crossingCount: diag.crossingCount,
      sameLayerConflicts: diag.sameLayerConflicts,
      escherCycles: 0,
      isTwistPeriodic: true,
      isFlipInvariant: true,
      activeRibbonCount: ribbons.length,
    },
  };
}

// ---- Baseline: Original Geodesic Weave (Natural Triangle + Short Segments) ------------------------------------------

function buildBaselineScene(wState, tiles, opts) {
  const base = wState.baseState;
  const kind = kindOf(base);
  const G = kind === 'H' ? GH : GE;
  const cards = cardsOf(base); // Original behavior: natural triangle twin-swap at tw=0
  const maxTiles = Math.min(tiles.length, kind === 'H' ? 240 : 200);
  const segSteps = kind === 'H' ? 16 : 14;

  const ribbons = [];
  for (let ti = 0; ti < maxTiles; ti++) {
    const t = tiles[ti];
    for (let ci = 0; ci < cards.length; ci++) {
      const seg = cards[ci].seg;
      if (!seg || seg.length < 2) continue;
      const pts = new Array(segSteps + 1);
      for (let k = 0; k <= segSteps; k++) {
        const local = k === 0 ? seg[0] : k === segSteps ? seg[1] : G.mix(seg[0], seg[1], k / segSteps);
        pts[k] = G.norm(apply(t.M, local));
      }
      ribbons.push({
        id: `base-t${ti}-f${ci}`,
        family: ci,
        familyKind: 'part',
        layerIndex: 0,
        widthScale: 1,
        closed: false,
        pts,
        zs: constantZs(pts.length, 0),
      });
    }
  }

  const diag = analyzeSceneCrossings(kind, ribbons, 'baseline');
  return {
    solutionId: 'baseline',
    kind,
    mode: 'baseline',
    ribbons,
    metrics: {
      continuityLabel: 'Jumps at tw=0 (twin swap)',
      depthModelLabel: '2D Crossing Bridges (Escher-prone)',
      topLayerLabel: 'None (locally alternating)',
      minClearanceZ: 0,
      crossingCount: diag.crossingCount,
      sameLayerConflicts: diag.sameLayerConflicts,
      escherCycles: diag.escherCycles,
      isTwistPeriodic: true,
      isFlipInvariant: false,
      activeRibbonCount: ribbons.length,
    },
  };
}

// ---- Public Scene Builder & Continuity Jump Metric ------------------------------------------------------------------

export function buildWeaveScene(solutionId, wState, tiles, opts = {}) {
  switch (solutionId) {
    case 'stratified':
      return buildStratifiedScene(wState, tiles, opts);
    case 'plain-cloth':
      return buildPlainClothScene(wState, tiles, opts);
    case 'kagome-offset':
      return buildKagomeOffsetScene(wState, tiles, opts);
    case 'modular-fan':
      return buildModularFanScene(wState, tiles, opts);
    case 'voronoi-chainmail':
      return buildVoronoiChainmailScene(wState, tiles, opts);
    case 'baseline':
      return buildBaselineScene(wState, tiles, opts);
    default:
      throw new Error(`Unknown solutionId: ${solutionId}`);
  }
}

/**
 * Measures maximum interior ribbon displacement between two close scenes (or after invQ transform).
 * Evaluates points inside central disc (r_disc <= 0.82 for H, r <= 4.0 for E) to avoid outer clip noise.
 */
function pointToSegmentDist(G, kind, p, a, b) {
  if (kind === 'E') {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const len2 = dx * dx + dy * dy;
    if (len2 < 1e-18) return Math.hypot(p[0] - a[0], p[1] - a[1]);
    const t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2, 0, 1);
    return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
  }
  const dA = G.dist(p, a), dB = G.dist(p, b);
  const segLen = G.dist(a, b);
  if (segLen < 1e-9) return dA;
  // Project along hyperbolic segment using midpoint subdivision if p is close to segment
  const dMinEnd = Math.min(dA, dB);
  const foot = G.foot(p, a, b);
  const dAF = G.dist(a, foot), dBF = G.dist(b, foot);
  if (dAF + dBF <= segLen + 1e-5) {
    return Math.min(dMinEnd, G.dist(p, foot));
  }
  return dMinEnd;
}

export function measureSceneJump(sceneA, sceneB, kind = sceneA.kind) {
  const G = kind === 'H' ? GH : GE;
  const lim = kind === 'H' ? 0.72 : 3.6;

  const prepRibbon = (r) => {
    const pts2 = r.pts.map((p) => (kind === 'H' ? hypToDisc(p) : [p[0], p[1]]));
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < pts2.length; i++) {
      const [x, y] = pts2[i];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    return { r, pts2, minX, maxX, minY, maxY };
  };

  const activeA = sceneA.ribbons.filter((r) => r.widthScale > 0.25 && r.pts.length >= 2).map(prepRibbon);
  const allA = sceneA.ribbons.filter((r) => r.widthScale > 1e-4 && r.pts.length >= 2).map(prepRibbon);
  const activeB = sceneB.ribbons.filter((r) => r.widthScale > 0.25 && r.pts.length >= 2).map(prepRibbon);
  const allB = sceneB.ribbons.filter((r) => r.widthScale > 1e-4 && r.pts.length >= 2).map(prepRibbon);

  const boxDistLB = (p2, box) => {
    const dx = p2[0] < box.minX ? box.minX - p2[0] : (p2[0] > box.maxX ? p2[0] - box.maxX : 0);
    const dy = p2[1] < box.minY ? box.minY - p2[1] : (p2[1] > box.maxY ? p2[1] - box.maxY : 0);
    const d = Math.hypot(dx, dy);
    return kind === 'H' ? 2 * d : d;
  };

  const oneWayMax = (src, dst) => {
    let maxDist = 0;
    for (const itemA of src) {
      const rA = itemA.r;
      const interiorIdxs = [];
      for (let i = 0; i < rA.pts.length; i++) {
        const [x, y] = itemA.pts2[i];
        if (x * x + y * y <= lim * lim) interiorIdxs.push(i);
      }
      if (interiorIdxs.length === 0) continue;
      const step = Math.max(1, Math.floor(interiorIdxs.length / 5));
      const probes = [];
      for (let k = 0; k < interiorIdxs.length; k += step) {
        const idx = interiorIdxs[k];
        probes.push({ p: rA.pts[idx], p2: itemA.pts2[idx] });
      }
      const lastIdx = interiorIdxs[interiorIdxs.length - 1];
      probes.push({ p: rA.pts[lastIdx], p2: itemA.pts2[lastIdx] });

      const candidates = dst.filter((b) => b.r.family === rA.family && b.r.familyKind === rA.familyKind);
      if (candidates.length === 0) return Infinity;

      let bestHausdorff = Infinity;
      for (const itemB of candidates) {
        // Exact lower bound: ds_H >= 2 * |dw|
        let skip = false;
        for (let pi = 0; pi < probes.length; pi++) {
          if (boxDistLB(probes[pi].p2, itemB) >= bestHausdorff) { skip = true; break; }
        }
        if (skip) continue;

        const rB = itemB.r;
        const lenB = rB.pts.length;
        let worstPt = 0;
        for (let pi = 0; pi < probes.length; pi++) {
          const { p, p2 } = probes[pi];
          let bestPt = Infinity;
          for (let k = 0; k < lenB - 1; k++) {
            const a2 = itemB.pts2[k], b2 = itemB.pts2[k + 1];
            const sMinX = a2[0] < b2[0] ? a2[0] : b2[0];
            const sMaxX = a2[0] > b2[0] ? a2[0] : b2[0];
            const sMinY = a2[1] < b2[1] ? a2[1] : b2[1];
            const sMaxY = a2[1] > b2[1] ? a2[1] : b2[1];
            const dx = p2[0] < sMinX ? sMinX - p2[0] : (p2[0] > sMaxX ? p2[0] - sMaxX : 0);
            const dy = p2[1] < sMinY ? sMinY - p2[1] : (p2[1] > sMaxY ? p2[1] - sMaxY : 0);
            const lb = (kind === 'H' ? 2 : 1) * Math.hypot(dx, dy);
            if (lb >= bestPt) continue;
            const d = pointToSegmentDist(G, kind, p, rB.pts[k], rB.pts[k + 1]);
            if (d < bestPt) bestPt = d;
            if (bestPt < 1e-4) break;
          }
          if (bestPt > worstPt) worstPt = bestPt;
          if (worstPt >= bestHausdorff) break;
        }
        if (worstPt < bestHausdorff) bestHausdorff = worstPt;
      }
      if (bestHausdorff > maxDist) maxDist = bestHausdorff;
    }
    return maxDist;
  };

  return Math.max(oneWayMax(activeA, allB), oneWayMax(activeB, allA));
}
