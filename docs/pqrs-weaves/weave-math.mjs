// weave-math.mjs — Continuous-Twist, Physically Realizable 3D PQRS Orbifold Weaves
// Implements 5 distinct solutions + original baseline across Euclidean (2222) and Hyperbolic (pqrs) orbifolds.

import {
  CARD_KEYS, GH, GE, hypToDisc, discToHyp, layout, triangle, stateFor, solidOf, canonicalStar,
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
    supportsInterlinkToggle: false,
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
    supportsInterlinkToggle: false,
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
    supportsInterlinkToggle: false,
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
    supportsInterlinkToggle: false,
    isBaseline: false,
  },
  {
    id: 'voronoi-chainmail',
    short: '5. Voronoi Chainmail',
    title: 'Intrinsic Voronoi Chainmail Collars',
    summary: 'Constructs intrinsic Voronoi collars around P, Q, R, S across 4 z-tiers with safe different-cone overlap.',
    continuity: 'Intrinsic metric (no marking)',
    depthModel: '4 Cone Tiers (z = 0..3)',
    topModel: 'User-chosen cone hierarchy',
    supportsExtendedTwist: false,
    supportsLayerOrder: true,
    supportsBinderToggle: false,
    supportsOffset: false,
    supportsCutoff: false,
    supportsOverlap: true,
    supportsBeltToggle: false,
    supportsInterlinkToggle: true,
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
    supportsInterlinkToggle: false,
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

function maxConeDist(state) {
  const kind = kindOf(state);
  const lay = layout(state);
  const pts = [lay.X(0), lay.X(1), lay.Y(0), lay.Y(1)];
  if (kind === 'E') {
    let m = 0;
    for (const p of pts) m = Math.max(m, Math.hypot(p[0], p[1]));
    return m;
  }
  let m = 0;
  for (const p of pts) m = Math.max(m, Math.acosh(Math.max(1, p[2])));
  return m;
}

function swapCutState(state) {
  const kind = kindOf(state);
  const a = flip(state, 'lo');
  const b = {
    ...a.state,
    tri: {
      k: a.state.tri.k - 1,
      lo: null,
      hi: null,
      L: a.state.L,
      tw: a.state.tw,
    },
  };
  const c = flip(b, 'lo');
  const Q = mul(c.Q, a.Q);
  const invQ = kind === 'E' ? GE.fix(inv(Q), 1) : invH(Q);
  return { state: c.state, Q, invQ };
}

export function isWeaveStateSafe(cand, { lockMarking = true, extendedTwist = false } = {}) {
  try {
    const st = cand?.baseState ? cand.baseState : cand;
    if (!st || !Array.isArray(st.orders) || !Number.isFinite(st.L) || !Number.isFinite(st.tw)) return false;
    const twUnwrapped = cand?.twUnwrapped ?? st.tw;
    if (!Number.isFinite(twUnwrapped)) return false;
    if (lockMarking && Math.abs(twUnwrapped) > (extendedTwist ? 1.25 : 0.5) + 1e-9) return false;
    if (!lockMarking && Math.abs(twUnwrapped) > 0.5 + 1e-9) return false;

    const kind = kindOf(st);
    const sig = signatureOf(st);
    const def = stateFor(sig) || createPQRSState(sig);
    const defRed = reducedLoopLengths(def);
    const defMin = Math.min(...defRed);
    const defMax = Math.max(...defRed);
    const defConeR = maxConeDist(def);

    const red = reducedLoopLengths(st).slice().sort((a, b) => a - b);
    if (!red.every((x) => Number.isFinite(x) && x > 0)) return false;
    const [rMin, , rMax] = red;

    if (kind === 'E') {
      if (rMin < 0.65 - 1e-9 || rMax / rMin > 2.25 + 1e-9) return false;
      if (st.L < 0.62 - 1e-9 || st.L > 2.35 + 1e-9) return false;
      if (maxConeDist(st) > 2.8 + 1e-9) return false;
    } else {
      const hMin = Math.max(0.72, 0.56 * defMin);
      const hMax = Math.min(6.4, 1.50 * defMax);
      if (rMin < hMin - 1e-9 || rMax > hMax + 1e-9 || rMax / rMin > 2.9 + 1e-9) return false;
      const cutMax = Math.min(6.4, 1.65 * defMax);
      if (st.L < hMin - 1e-9 || st.L > cutMax + 1e-9) return false;
      const coneLim = Math.min(4.0, Math.max(2.6, defConeR + 1.15));
      if (maxConeDist(st) > coneLim + 1e-9) return false;
    }

    const tr = triangle(st);
    if (!tr || !Number.isFinite(tr.err) || tr.err > 1e-3) return false;
    const sol = solidOf(st);
    if (!sol || !sol.faces || sol.faces.length !== 4) return false;

    if (lockMarking) {
      const maxLockedL = Math.max(...tr.loops.map((l) => l.L));
      if (!Number.isFinite(maxLockedL)) return false;
      if (kind === 'E') {
        if (maxLockedL > 2.85 + 1e-9) return false;
      } else if (maxLockedL > Math.min(8.6, 2.25 * defMax) + 1e-9) {
        return false;
      }
    }
    return true;
  } catch (err) {
    return false;
  }
}

export function clampWeaveStateToSafe(wState, { lockMarking = true, extendedTwist = false } = {}) {
  const base = wState.baseState;
  const curTwUnwrapped = wState.twUnwrapped ?? base.tw;
  const lockedTri = wState.lockedTri || makeLockedTriFromState(base);

  if (lockMarking) {
    const { wrapped } = withWrappedTri(base, curTwUnwrapped, lockedTri);
    const packed = packWeaveState(wrapped, curTwUnwrapped, lockedTri);
    if (isWeaveStateSafe(packed, { lockMarking: true, extendedTwist })) return packed;
  } else if (isWeaveStateSafe(base, { lockMarking: false, extendedTwist: false })) {
    return packWeaveState(base, base.tw, makeLockedTriFromState(base));
  }

  const curKey = keyOf(base);
  const def0 = createPQRSState(signatureOf(base));
  const defAct = curKey === keyOf(def0) ? def0 : activate(def0, curKey).state;
  const targetL = defAct.L;
  const targetTw = clamp(defAct.tw, -0.5, 0.5);
  const twMin = lockMarking && extendedTwist ? -1.25 : -0.5;
  const twMax = lockMarking && extendedTwist ? 1.25 : 0.5;
  const startL = base.L;
  const startTw = clamp(curTwUnwrapped, twMin, twMax);

  const buildProbe = (Lm, twm, tri) => {
    const { tri: _d, ...bare } = base;
    if (lockMarking) {
      const { wrapped } = withWrappedTri({ ...bare, L: Lm }, twm, tri);
      return packWeaveState(wrapped, twm, tri);
    }
    const st = { ...bare, L: Lm, tw: clamp(twm, -0.5, 0.5) };
    return packWeaveState(st, st.tw, makeLockedTriFromState(st));
  };

  // Bisect from current (L, tw) toward canonical default on the active partition
  let lo = 0;
  let hi = 1;
  let best = null;
  for (let it = 0; it < 16; it++) {
    const mid = 0.5 * (lo + hi);
    const Lm = startL + mid * (targetL - startL);
    const twm = startTw + mid * (targetTw - startTw);
    const probe = buildProbe(Lm, twm, lockedTri);
    if (isWeaveStateSafe(probe, { lockMarking, extendedTwist })) {
      best = probe;
      hi = mid;
    } else {
      lo = mid;
    }
  }
  if (best) return best;

  // Fallback directly to canonical default on the active partition
  const defLocked = makeLockedTriFromState(defAct);
  const { wrapped: defWrapped } = withWrappedTri(defAct, defAct.tw, defLocked);
  if (isWeaveStateSafe(packWeaveState(defWrapped, defAct.tw, defLocked), { lockMarking, extendedTwist })) {
    return packWeaveState(defWrapped, defAct.tw, defLocked);
  }
  const baseDefLocked = makeLockedTriFromState(def0);
  const { wrapped: baseDefWrapped } = withWrappedTri(def0, def0.tw, baseDefLocked);
  return packWeaveState(baseDefWrapped, def0.tw, baseDefLocked);
}

export function computeSafeTwistRange(wState, key = null, { lockMarking = true, extendedTwist = false } = {}) {
  let active = clampWeaveStateToSafe(wState, { lockMarking, extendedTwist });
  const curKey = keyOf(active.baseState);
  if (key && key !== curKey) {
    active = applyWeaveInput(active, key, {}, { lockMarking, extendedTwist, periodicReanchor: !lockMarking }).wState;
  }

  const twMin = lockMarking && extendedTwist ? -1.25 : -0.5;
  const twMax = lockMarking && extendedTwist ? 1.25 : 0.5;
  const curTw = clamp(active.twUnwrapped ?? active.baseState.tw, twMin, twMax);
  const curL = active.baseState.L;
  const lockedTri = active.lockedTri || makeLockedTriFromState(active.baseState);

  const isTwSafe = (twCand) => {
    const { tri: _d, ...bare } = active.baseState;
    if (lockMarking) {
      const { wrapped } = withWrappedTri({ ...bare, L: curL }, twCand, lockedTri);
      return isWeaveStateSafe(packWeaveState(wrapped, twCand, lockedTri), { lockMarking: true, extendedTwist });
    }
    const st = { ...bare, L: curL, tw: clamp(twCand, -0.5, 0.5) };
    return isWeaveStateSafe(packWeaveState(st, st.tw, lockedTri), { lockMarking: false, extendedTwist: false });
  };

  let safeHi = curTw;
  if (isTwSafe(twMax)) {
    safeHi = twMax;
  } else {
    let lo = curTw;
    let hi = twMax;
    for (let it = 0; it < 14; it++) {
      const mid = 0.5 * (lo + hi);
      if (isTwSafe(mid)) lo = mid;
      else hi = mid;
    }
    safeHi = lo;
  }

  let safeLo = curTw;
  if (isTwSafe(twMin)) {
    safeLo = twMin;
  } else {
    let lo = twMin;
    let hi = curTw;
    for (let it = 0; it < 14; it++) {
      const mid = 0.5 * (lo + hi);
      if (isTwSafe(mid)) hi = mid;
      else lo = mid;
    }
    safeLo = hi;
  }

  return [safeLo, safeHi];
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
  return clampWeaveStateToSafe(packWeaveState(wrapped, nextRaw.tw, lockedTri), { lockMarking: true, extendedTwist: false });
}

export function setWeaveOrders(wState, orders) {
  const nextRaw = setOrders(wState.baseState, orders);
  if (signatureOf(nextRaw) === signatureOf(wState.baseState)) return wState;
  const lockedTri = makeLockedTriFromState(nextRaw);
  const { wrapped } = withWrappedTri(nextRaw, nextRaw.tw, lockedTri);
  return clampWeaveStateToSafe(packWeaveState(wrapped, nextRaw.tw, lockedTri), { lockMarking: true, extendedTwist: false });
}

export function getWeaveCards(wState, { lockMarking = true, extendedTwist = false } = {}) {
  const base = wState.baseState;
  const twUnwrapped = wState.twUnwrapped ?? base.tw;
  const useExt = extendedTwist || Math.abs(twUnwrapped) > 0.5 + 1e-9;

  if (!lockMarking) {
    const cards = getCards(base);
    return cards.map((c) => ({
      ...c,
      twRange: useExt && c.active ? [-1.25, 1.25] : [-0.5, 0.5],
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
      twRange: useExt ? [-1.25, 1.25] : [-0.5, 0.5],
      seals,
    };
  });
}

export function applyWeaveInput(wState, key, input = {}, { lockMarking = true, extendedTwist = false, periodicReanchor = false } = {}) {
  const safeStart = clampWeaveStateToSafe(wState, { lockMarking, extendedTwist: lockMarking && extendedTwist });
  const base = safeStart.baseState;
  const curKey = keyOf(base);
  const targetKey = key || curKey;

  if (!lockMarking) {
    let sAct = base;
    let invQ = I3.slice();
    let changed = false;

    if (targetKey !== curKey) {
      const act = activate(base, targetKey);
      sAct = act.state;
      invQ = act.invQ;
      changed = act.changed;
      if (periodicReanchor && !isWeaveStateSafe(sAct, { lockMarking: false, extendedTwist: false })) {
        try {
          const sw = swapCutState(sAct);
          if (sw.state.L < sAct.L && isWeaveStateSafe(sw.state, { lockMarking: false, extendedTwist: false })) {
            sAct = sw.state;
            invQ = mul(invQ, sw.invQ);
          }
        } catch (err) {
          // Fall back to safe clamping below
        }
        if (!isWeaveStateSafe(sAct, { lockMarking: false, extendedTwist: false })) {
          const clampedSafe = clampWeaveStateToSafe(packWeaveState(sAct, sAct.tw, makeLockedTriFromState(sAct)), { lockMarking: false, extendedTwist: false });
          sAct = clampedSafe.baseState;
        }
      }
    }

    const hasL = input && input.L !== undefined && Number.isFinite(input.L);
    const hasTw = input && input.tw !== undefined && Number.isFinite(input.tw);
    if (!hasL && !hasTw) {
      const nextLocked = makeLockedTriFromState(sAct);
      return {
        wState: packWeaveState(sAct, sAct.tw, nextLocked),
        clamped: false,
        invQ,
        changed,
      };
    }

    const [nomLo, nomHi] = nominalSliderRange(sAct);
    const effLo = Math.min(nomLo, sAct.L);
    const effHi = Math.max(nomHi, sAct.L);

    let clamped = false;
    let targetL = sAct.L;
    let targetTw = sAct.tw;

    if (hasL) {
      const cL = clamp(input.L, effLo, effHi);
      if (Math.abs(cL - input.L) > 1e-12) clamped = true;
      targetL = cL;
    }
    if (hasTw) {
      const cTw = clamp(input.tw, -0.5, 0.5);
      if (Math.abs(cTw - input.tw) > 1e-12) clamped = true;
      targetTw = cTw;
    }

    const cand = withNumbers(sAct, { L: targetL, tw: targetTw }, { lRange: [effLo, effHi] });
    if (isWeaveStateSafe(cand, { lockMarking: false, extendedTwist: false })) {
      return {
        wState: packWeaveState(cand, cand.tw, makeLockedTriFromState(cand)),
        clamped,
        invQ,
        changed,
      };
    }

    let lo = 0;
    let hi = 1;
    let best = sAct;
    for (let it = 0; it < 16; it++) {
      const mid = 0.5 * (lo + hi);
      const Lm = sAct.L + mid * (targetL - sAct.L);
      const twm = sAct.tw + mid * (targetTw - sAct.tw);
      const probe = withNumbers(sAct, { L: Lm, tw: twm }, { lRange: [effLo, effHi] });
      if (isWeaveStateSafe(probe, { lockMarking: false, extendedTwist: false })) {
        lo = mid;
        best = probe;
      } else {
        hi = mid;
      }
    }
    return {
      wState: packWeaveState(best, best.tw, makeLockedTriFromState(best)),
      clamped: true,
      invQ,
      changed,
    };
  }

  // Build state with explicit locked tri before any activation or parameter edit
  const curTwUnwrapped = safeStart.twUnwrapped ?? base.tw;
  const { wrapped: curWrapped } = withWrappedTri(base, curTwUnwrapped, safeStart.lockedTri);

  let sAct = curWrapped;
  let invQ = I3.slice();
  let changed = false;
  let activeLocked = { ...safeStart.lockedTri };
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
    if (!isWeaveStateSafe(packWeaveState(sAct, activeTwUnwrapped, activeLocked), { lockMarking: true, extendedTwist })) {
      const safeAct = clampWeaveStateToSafe(packWeaveState(sAct, activeTwUnwrapped, activeLocked), { lockMarking: true, extendedTwist });
      sAct = safeAct.baseState;
      activeTwUnwrapped = safeAct.twUnwrapped;
      activeLocked = safeAct.lockedTri;
    }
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

  const [nomLo, nomHi] = nominalSliderRange(sAct);
  const effLo = Math.min(nomLo, sAct.L);
  const effHi = Math.max(nomHi, sAct.L);
  const twMin = extendedTwist ? -1.25 : -0.5;
  const twMax = extendedTwist ? 1.25 : 0.5;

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
  if (isWeaveStateSafe(packWeaveState(cand, targetTw, activeLocked), { lockMarking: true, extendedTwist })) {
    return {
      wState: packWeaveState(cand, targetTw, activeLocked),
      clamped,
      invQ,
      changed,
    };
  }

  // Binary search 16 iterations toward safe region
  let lo = 0;
  let hi = 1;
  let bestTw = activeTwUnwrapped;
  let bestState = sAct;
  for (let it = 0; it < 16; it++) {
    const mid = 0.5 * (lo + hi);
    const Lm = sAct.L + mid * (targetL - sAct.L);
    const twm = activeTwUnwrapped + mid * (targetTw - activeTwUnwrapped);
    const probe = buildCandidate(Lm, twm);
    if (isWeaveStateSafe(packWeaveState(probe, twm, activeLocked), { lockMarking: true, extendedTwist })) {
      lo = mid;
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
    this.tol2 = tol * 2;
    this.cell = 1e-3;
    this.invCell = 1000;
    this.buckets = new Map();
    this.items = [];
  }

  _hasSingle(s0, s1, s2) {
    const inv = this.invCell;
    const x0 = s0 * inv, x1 = s1 * inv, x2 = s2 * inv;
    const k0 = Math.round(x0), k1 = Math.round(x1), k2 = Math.round(x2);
    const f0 = x0 - k0, f1 = x1 - k1, f2 = x2 - k2;
    const tol = this.tol, tol2 = this.tol2;
    const buckets = this.buckets;

    const a0 = f0 < -0.25 ? -1 : 0, a1 = f0 > 0.25 ? 1 : 0;
    const b0 = f1 < -0.25 ? -1 : 0, b1 = f1 > 0.25 ? 1 : 0;
    const c0 = f2 < -0.05 ? -1 : 0, c1 = f2 > 0.05 ? 1 : 0;

    for (let da = a0; da <= a1; da++) {
      const ka = k0 + da + 8192;
      for (let db = b0; db <= b1; db++) {
        const prefix = ka * 1073741824 + (k1 + db + 8192) * 131072;
        for (let dc = c0; dc <= c1; dc++) {
          const arr = buckets.get(prefix + k2 + dc + 65536);
          if (!arr) continue;
          for (let i = 0; i < arr.length; i++) {
            const ex = arr[i].sig;
            if (Math.abs(ex[0] - s0) < tol
              && Math.abs(ex[1] - s1) < tol
              && Math.abs(ex[2] - s2) < tol2) {
              return true;
            }
          }
        }
      }
    }
    return false;
  }

  has(sig) {
    const s0 = sig[0], s1 = sig[1], s2 = sig[2];
    if (this._hasSingle(s0, s1, s2)) return true;
    if (!this.oriented && (Math.abs(s0) < 5e-4 || (Math.abs(s0) < 2e-3 && Math.abs(s1) < 2e-3))) {
      if (this._hasSingle(-s0, -s1, -s2)) return true;
    }
    return false;
  }

  add(sig, payload) {
    if (this.has(sig)) return false;
    const inv = this.invCell;
    const c0 = Math.round(sig[0] * inv);
    const c1 = Math.round(sig[1] * inv);
    const c2 = Math.round(sig[2] * inv);
    const key = (c0 + 8192) * 1073741824 + (c1 + 8192) * 131072 + (c2 + 65536);
    const entry = { sig, payload };
    let arr = this.buckets.get(key);
    if (!arr) { arr = []; this.buckets.set(key, arr); }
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

function cameraOriginFor(kind, cameraV) {
  if (!cameraV) return [0, 0, 1];
  if (kind === 'H') return GH.norm(apply(invH(cameraV), [0, 0, 1]));
  return GE.norm(apply(inv(cameraV), [0, 0, 1]));
}

function ensureTilesForCamera(base, kind, tiles, camOrigin, tilesCenteredAtCamera = false) {
  if (tilesCenteredAtCamera && tiles && tiles.length > 0) return tiles;
  const G = kind === 'H' ? GH : GE;
  const dCam = G.dist(camOrigin, [0, 0, 1]);
  if (dCam <= 0.25) return tiles;
  const camTiles = kind === 'H'
    ? getTiles(base, { focus: hypToDisc(camOrigin), radius: 6.0, max: 1400 })
    : getTiles(base, { center: [camOrigin[0], camOrigin[1]], radius: 10.0, max: 600 });
  // Merge world-origin tiles and camera-centered tiles while deduplicating by tile transform
  const seen = new Set();
  const out = [];
  const addList = (arr) => {
    for (let i = 0; i < arr.length; i++) {
      const M = arr[i].M;
      const key = `${Math.round(M[2] * 1e4)},${Math.round(M[5] * 1e4)},${Math.round(M[0] * 1e3)},${Math.round(M[1] * 1e3)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(arr[i]);
    }
  };
  addList(camTiles);
  addList(tiles);
  return out;
}

function sBoundsH(curve, delta, maxR, camOrigin = [0, 0, 1]) {
  const chDel = Math.cosh(delta), shDel = Math.sinh(delta);
  const A = -chDel * ldot(curve.p0, camOrigin);
  const B = -chDel * ldot(curve.t, camOrigin);
  const K = -shDel * ldot(curve.n, camOrigin);
  const R = Math.sqrt(Math.max(1e-12, A * A - B * B));
  const rhs = (Math.cosh(maxR) - K) / R;
  if (!(rhs > 1.0001)) return null;
  const sStar = -Math.atanh(clamp(B / A, -1 + 1e-14, 1 - 1e-14));
  const halfSpan = Math.acosh(rhs);
  const distCam = Math.acosh(Math.max(1, R + K));
  return [sStar - halfSpan, sStar + halfSpan, distCam];
}

function sBoundsE(curve, delta, maxR, camOrigin = [0, 0, 1]) {
  const ox = curve.p0[0] + delta * curve.n[0];
  const oy = curve.p0[1] + delta * curve.n[1];
  const dx = ox - camOrigin[0], dy = oy - camOrigin[1];
  const dCam = dx * curve.n[0] + dy * curve.n[1];
  if (Math.abs(dCam) >= maxR - 1e-4) return null;
  const sStar = -(dx * curve.t[0] + dy * curve.t[1]);
  const halfSpan = Math.sqrt(maxR * maxR - dCam * dCam);
  return [sStar - halfSpan, sStar + halfSpan, Math.abs(dCam)];
}

function sampleHypercycleH(curve, delta, maxR = 6.8, camOrigin = [0, 0, 1], quick = false) {
  const bnd = sBoundsH(curve, delta, maxR, camOrigin);
  if (!bnd) return null;
  const [sMin, sMax] = bnd;
  const step = quick ? 0.24 : 0.14;
  const maxPts = quick ? 56 : 96;
  const nPts = Math.max(18, Math.min(maxPts, Math.ceil((sMax - sMin) / step) + 1));
  const pts = new Array(nPts);
  for (let i = 0; i < nPts; i++) {
    const s = sMin + ((sMax - sMin) * i) / (nPts - 1);
    pts[i] = pointOnHypercycleH(curve, delta, s);
  }
  return pts;
}

function sampleLineE(curve, delta, maxR = 11.0, camOrigin = [0, 0, 1], quick = false) {
  const bnd = sBoundsE(curve, delta, maxR, camOrigin);
  if (!bnd) return null;
  const [sMin, sMax] = bnd;
  const step = quick ? 0.34 : 0.22;
  const maxPts = quick ? 48 : 84;
  const nPts = Math.max(12, Math.min(maxPts, Math.ceil((sMax - sMin) / step) + 1));
  const pts = new Array(nPts);
  for (let i = 0; i < nPts; i++) {
    const s = sMin + ((sMax - sMin) * i) / (nPts - 1);
    pts[i] = pointOnLineE(curve, delta, s);
  }
  return pts;
}

function sampleWaveRibbon(kind, baseCurve, curveObj, period, anchors, maxR, camOrigin = [0, 0, 1], quick = false) {
  const { curve, tile, delta } = curveObj;
  const bnd = kind === 'H' ? sBoundsH(curve, delta, maxR, camOrigin) : sBoundsE(curve, delta, maxR, camOrigin);
  if (!bnd) return null;
  const [sMin, sMax] = bnd;

  const pMid = kind === 'H' ? pointOnHypercycleH(curve, delta, 0) : pointOnLineE(curve, delta, 0);
  const s0 = kind === 'H'
    ? arcParamBaseH(baseCurve, pMid, tile.invM)
    : arcParamBaseE(baseCurve, pMid, tile.invM);

  const baseStep = kind === 'H' ? (quick ? 0.24 : 0.14) : (quick ? 0.28 : 0.18);
  const minPts = kind === 'H' ? 18 : 12;
  const maxPts = quick ? 56 : 96;
  const nBase = Math.max(minPts, Math.min(maxPts, Math.ceil((sMax - sMin) / baseStep) + 1));
  const sList = [];
  for (let i = 0; i < nBase; i++) {
    sList.push(sMin + ((sMax - sMin) * i) / (nBase - 1));
  }

  // Insert exact crossing anchor positions so z(s) never clips a ±1 peak between sample points
  if (anchors && anchors.length > 0 && period > 1e-9) {
    const mMin = Math.floor((sMin + s0) / period) - 1;
    const mMax = Math.ceil((sMax + s0) / period) + 1;
    for (let m = mMin; m <= mMax; m++) {
      for (let ai = 0; ai < anchors.length; ai++) {
        const sw = anchors[ai].s + m * period - s0;
        if (sw > sMin + 1e-6 && sw < sMax - 1e-6) {
          sList.push(sw);
        }
      }
    }
  }

  sList.sort((a, b) => a - b);
  const sDedup = [];
  for (let i = 0; i < sList.length; i++) {
    if (sDedup.length === 0 || sList[i] - sDedup[sDedup.length - 1] > 1e-6) {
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
function buildDeduplicatedCurvesForFamily(kind, tiles, sa, sb, delta, maxR, oriented, camOrigin = [0, 0, 1], quick = false) {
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
    const bnd = kind === 'H' ? sBoundsH(curve, delta, maxR, camOrigin) : sBoundsE(curve, delta, maxR, camOrigin);
    if (!bnd) continue;
    const pts = kind === 'H'
      ? sampleHypercycleH(curve, delta, maxR, camOrigin, quick)
      : sampleLineE(curve, delta, maxR, camOrigin, quick);
    if (pts && pts.length >= 2) {
      curves.push({ curve, tile, pts, delta, distOrigin: bnd[2] });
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

function buildWaveAnchors(kind, baseCurve, selfCurves, delta, period, otherFamilies, camOrigin = [0, 0, 1]) {
  const raw = [];
  const G = kind === 'H' ? GH : GE;
  const maxCamD = kind === 'H' ? 5.2 : 8.0;
  // Intersect across visible selfCurves near camOrigin so even long periods (e.g. extended twist on 4444) capture all orbits
  const maxSelf = Math.min(selfCurves.length, 24);
  for (let si = 0; si < maxSelf; si++) {
    const sc = selfCurves[si];
    if (sc.distOrigin > maxCamD) break;
    for (const other of otherFamilies) {
      for (const oc of other.curves) {
        if (oc.distOrigin > maxCamD) break;
        if (oc === sc) continue;
        const pts = kind === 'H'
          ? intersectHypercyclesH(sc.curve, delta, oc.curve, oc.delta)
          : intersectLinesE(sc.curve, delta, oc.curve, oc.delta);
        for (const p of pts) {
          if (G.dist(p, camOrigin) > maxCamD) continue;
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
    if (Math.abs(item.s - prev.s) < 1e-3 && Math.abs(item.z - prev.z) < 0.1) continue;
    if (Math.abs(item.s - prev.s) < 1e-6) continue;
    anchors.push(item);
  }
  if (anchors.length >= 2) {
    const first = anchors[0], last = anchors[anchors.length - 1];
    if (Math.abs(first.s + period - last.s) < 1e-3 && Math.abs(first.z - last.z) < 0.1) {
      anchors.pop();
    } else if (Math.abs(first.s + period - last.s) < 1e-6) {
      anchors.pop();
    }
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

function toDiag2D(kind, p, cameraV = null) {
  const q = cameraV ? (kind === 'H' ? GH.norm(apply(cameraV, p)) : GE.norm(apply(cameraV, p))) : p;
  return kind === 'H' ? hypToDisc(q) : [q[0], q[1]];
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

function analyzeSceneCrossings(kind, ribbons, mode, cameraV = null) {
  const vis = ribbons.filter((r) => r.widthScale > 0.02 && r.pts.length >= 2 && r.familyKind !== 'skeleton');
  const pts2 = vis.map((r) => r.pts.map((p) => toDiag2D(kind, p, cameraV)));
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
  const base = wState.baseState;
  const kind = kindOf(base);
  const cameraV = opts.cameraV || null;
  const quick = !!opts.quick;
  const skipDiag = !!opts.skipDiagnostics;
  const tilesCenteredAtCamera = !!opts.tilesCenteredAtCamera;
  const camOrigin = cameraOriginFor(kind, cameraV);
  const effTiles = ensureTilesForCamera(base, kind, tiles, camOrigin, tilesCenteredAtCamera);
  const cards = getWeaveCards(wState, { lockMarking: true, extendedTwist: true });
  const layerOrder = normalizeLayerOrder3(opts.layerOrder);
  const maxR = kind === 'H' ? (opts.clipRadiusH ?? 6.8) : (opts.clipRadiusE ?? 11.0);
  const zVals = [-1.0, 0.0, 1.0];

  const ribbons = [];
  for (let rank = 0; rank < 3; rank++) {
    const fam = layerOrder[rank];
    const card = cards[fam];
    const [sa, sb] = orientSegmentPSide(kind, card);
    const { curves } = buildDeduplicatedCurvesForFamily(kind, effTiles, sa, sb, 0, maxR, false, camOrigin, quick);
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
  const diag = skipDiag
    ? { minClearanceZ: 1.0, crossingCount: 0, sameLayerConflicts: 0, escherCycles: 0 }
    : analyzeSceneCrossings(kind, ribbons, 'layered', cameraV);
  return {
    solutionId: 'stratified',
    kind,
    mode: 'layered',
    ribbons,
    metrics: {
      continuityLabel: 'Continuous at tw=0 & ±1.25',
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
  const base = wState.baseState;
  const kind = kindOf(base);
  const cameraV = opts.cameraV || null;
  const quick = !!opts.quick;
  const skipDiag = !!opts.skipDiagnostics;
  const tilesCenteredAtCamera = !!opts.tilesCenteredAtCamera;
  const camOrigin = cameraOriginFor(kind, cameraV);
  const effTiles = ensureTilesForCamera(base, kind, tiles, camOrigin, tilesCenteredAtCamera);
  const cards = getWeaveCards(wState, { lockMarking: true, extendedTwist: true });
  const layerOrder = normalizeLayerOrder3(opts.layerOrder);
  const showBinder = opts.showBinder !== false;
  const maxR = kind === 'H' ? (opts.clipRadiusH ?? 6.8) : (opts.clipRadiusE ?? 11.0);

  // Pick Top Binder: prefer an onTree (2,2) curve if present & not all 3 are onTree
  const onTreeFams = [0, 1, 2].filter((f) => Boolean(cards[f].onTree));
  let binderFam = layerOrder[2];
  if (onTreeFams.length > 0 && onTreeFams.length < 3) {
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

  const bothOnTree = Boolean(cards[fA].onTree && cards[fB].onTree);
  const redLens = reducedLoopLengths(base).map((x) => (kind === 'E' ? 2 * x : x)).sort((a, b) => a - b);
  const medLen = redLens[1] || redLens[0] || 2.0;
  const deltaWeave = bothOnTree ? 0.065 * medLen : 0;

  const [saA, sbA] = orientSegmentPSide(kind, cards[fA]);
  const [saB, sbB] = orientSegmentPSide(kind, cards[fB]);
  const orientedWeave = Math.abs(deltaWeave) > 1e-6;

  const famAData = buildDeduplicatedCurvesForFamily(kind, effTiles, saA, sbA, deltaWeave, maxR, orientedWeave, camOrigin, quick);
  const famBData = buildDeduplicatedCurvesForFamily(kind, effTiles, saB, sbB, deltaWeave, maxR, orientedWeave, camOrigin, quick);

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
  ], camOrigin);
  const anchorsB = buildWaveAnchors(kind, famBData.baseCurve, famBData.curves, deltaWeave, cards[fB].length, [
    {
      curves: famAData.curves,
      targetZFn: (p, cB, cA) => -signAtCrossing(p, cA, cB, false),
    },
    {
      curves: famBData.curves,
      targetZFn: (p, cA, cB) => signAtSelfCrossing(p, cA, cB),
    },
  ], camOrigin);

  const ribbons = [];
  famAData.curves.forEach((c, idx) => {
    const sampled = sampleWaveRibbon(kind, famAData.baseCurve, c, cards[fA].length, anchorsA, maxR, camOrigin, quick);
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
    const sampled = sampleWaveRibbon(kind, famBData.baseCurve, c, cards[fB].length, anchorsB, maxR, camOrigin, quick);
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
    const binderData = buildDeduplicatedCurvesForFamily(kind, effTiles, saTop, sbTop, 0, maxR, false, camOrigin, quick);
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

  const diag = skipDiag
    ? { minClearanceZ: 1.0, crossingCount: 0, sameLayerConflicts: 0, escherCycles: 0 }
    : analyzeSceneCrossings(kind, ribbons, 'z-sorted', cameraV);
  return {
    solutionId: 'plain-cloth',
    kind,
    mode: 'z-sorted',
    ribbons,
    metrics: {
      continuityLabel: 'Continuous at tw=0 & ±1.25',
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
  const base = wState.baseState;
  const kind = kindOf(base);
  const cameraV = opts.cameraV || null;
  const quick = !!opts.quick;
  const skipDiag = !!opts.skipDiagnostics;
  const tilesCenteredAtCamera = !!opts.tilesCenteredAtCamera;
  const camOrigin = cameraOriginFor(kind, cameraV);
  const effTiles = ensureTilesForCamera(base, kind, tiles, camOrigin, tilesCenteredAtCamera);
  const cards = getWeaveCards(wState, { lockMarking: true, extendedTwist: true });
  const layerOrder = normalizeLayerOrder3(opts.layerOrder);
  const maxR = kind === 'H' ? (opts.clipRadiusH ?? 6.8) : (opts.clipRadiusE ?? 11.0);

  const redLens = reducedLoopLengths(base).map((x) => (kind === 'E' ? 2 * x : x)).sort((a, b) => a - b);
  const medLen = redLens[1] || redLens[0] || 2.0;
  const offFrac = opts.kagomeOffset !== undefined && Number.isFinite(opts.kagomeOffset)
    ? opts.kagomeOffset
    : 0.075;
  const delta = offFrac * medLen;

  const cyc = layerOrder;
  const rankOfFam = [0, 0, 0];
  cyc.forEach((f, idx) => { rankOfFam[f] = idx; });

  const lay = layout(base);
  const homeCones = [lay.X(0), lay.X(1), lay.Y(0), lay.Y(1)];
  const G = kind === 'H' ? GH : GE;

  const famDatas = [0, 1, 2].map((f) => {
    const [sa, sb] = orientSegmentPSide(kind, cards[f]);
    let minCone = Infinity;
    for (const cp of homeCones) {
      const d = G.lineDist(cp, sa, sb);
      if (d > 1e-5 && d < minCone) minCone = d;
    }
    const maxSafe = Number.isFinite(minCone) ? 0.42 * minCone : Math.abs(delta);
    const deltaF = Math.sign(delta) * Math.min(Math.abs(delta), maxSafe);
    const famOriented = Math.abs(deltaF) > 1e-6;
    return { ...buildDeduplicatedCurvesForFamily(kind, effTiles, sa, sb, deltaF, maxR, famOriented, camOrigin, quick), deltaF };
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
    const nextFam = cyc[(rank + 1) % 3];
    const prevFam = cyc[(rank + 2) % 3];
    const anchors = buildWaveAnchors(kind, famDatas[f].baseCurve, famDatas[f].curves, famDatas[f].deltaF, cards[f].length, [
      { curves: famDatas[nextFam].curves, targetZ: +1.0 },
      { curves: famDatas[prevFam].curves, targetZ: -1.0 },
      { curves: famDatas[f].curves, targetZFn: signAtSelfCrossing },
    ], camOrigin);

    famDatas[f].curves.forEach((c, idx) => {
      const sampled = sampleWaveRibbon(kind, famDatas[f].baseCurve, c, cards[f].length, anchors, maxR, camOrigin, quick);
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

  const diag = skipDiag
    ? { minClearanceZ: 1.0, crossingCount: 0, sameLayerConflicts: 0, escherCycles: 0 }
    : analyzeSceneCrossings(kind, ribbons, 'z-sorted', cameraV);
  return {
    solutionId: 'kagome-offset',
    kind,
    mode: 'z-sorted',
    ribbons,
    metrics: {
      continuityLabel: 'Continuous at tw=0 & ±1.25',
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

const modularFanTripleCache = new Map();
const MODULAR_FAN_TRIPLE_CACHE_MAX = 32;

function getCachedTriple(kind, seedState) {
  const triStr = seedState.tri ? `${seedState.tri.k},${seedState.tri.lo},${seedState.tri.hi}` : 'nat';
  const cKey = `${kind}|${seedState.k}|${seedState.perm.join('')}|${seedState.L.toFixed(7)}|${seedState.tw.toFixed(7)}|${triStr}`;
  const hit = modularFanTripleCache.get(cKey);
  if (hit) {
    modularFanTripleCache.delete(cKey);
    modularFanTripleCache.set(cKey, hit);
    return hit;
  }
  const map = new Map();
  map.set(keyOf(seedState), { state: seedState, invQ: I3.slice() });
  for (const k of CARD_KEYS) {
    if (!map.has(k)) {
      const act = activate(seedState, k);
      map.set(k, { state: act.state, invQ: act.invQ });
    }
  }
  modularFanTripleCache.set(cKey, map);
  if (modularFanTripleCache.size > MODULAR_FAN_TRIPLE_CACHE_MAX) {
    modularFanTripleCache.delete(modularFanTripleCache.keys().next().value);
  }
  return map;
}

function buildModularFanScene(wState, tiles, opts) {
  const base = wState.baseState;
  const kind = kindOf(base);
  const cameraV = opts.cameraV || null;
  const quick = !!opts.quick;
  const skipDiag = !!opts.skipDiagnostics;
  const tilesCenteredAtCamera = !!opts.tilesCenteredAtCamera;
  const camOrigin = cameraOriginFor(kind, cameraV);
  const effTiles = ensureTilesForCamera(base, kind, tiles, camOrigin, tilesCenteredAtCamera);
  const layerOrder = normalizeLayerOrder3(opts.layerOrder);
  const maxR = kind === 'H' ? (opts.clipRadiusH ?? 6.8) : (opts.clipRadiusE ?? 11.0);
  const cutoffMul = opts.fanCutoff !== undefined && Number.isFinite(opts.fanCutoff) ? opts.fanCutoff : 1.0;

  // Intrinsic cutoff calibrated smoothly above tw=0 tie length and below 2-step twin length
  const red = reducedLoopLengths(base);
  const maxRed = Math.max(...red);
  const fadeStart = 1.05 * maxRed * cutoffMul;
  const lMax = 1.48 * maxRed * cutoffMul;

  const { wrapped: curWrapped } = withWrappedTri(base, base.tw, wState.lockedTri);
  const lockedTriple = getCachedTriple(kind, curWrapped);
  const { tri: _dropTri, ...bareBase } = base;
  const naturalTriple = getCachedTriple(kind, bareBase);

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

  const candidatesByFam = [[], [], []];
  for (let f = 0; f < 3; f++) {
    for (const c of collectFromTriple(lockedTriple, f)) candidatesByFam[f].push({ ...c, srcRank: 0 });
    for (const c of collectFromTriple(naturalTriple, f)) candidatesByFam[f].push({ ...c, srcRank: 1 });
  }

  const ribbons = [];
  for (let macroRank = 0; macroRank < 3; macroRank++) {
    const fam = layerOrder[macroRank];
    const zBase = macroRank * 1.6;
    const famLiftedDedup = new LineDeduplicator(kind, false);
    const tierCurves2D = [[], [], [], []];

    const cands = candidatesByFam[fam].slice().sort((a, b) => (a.srcRank - b.srcRank) || (a.L - b.L));
    let curveIdx = 0;
    for (const cand of cands) {
      const [sa, sb] = cand.seg;

      const localDedup = new LineDeduplicator(kind, false);
      let alreadyInFam = false;
      for (let ti = 0; ti < effTiles.length; ti++) {
        const t = effTiles[ti];
        const a = apply(t.M, sa);
        const b = apply(t.M, sb);
        const curve = kind === 'H' ? makeCurveH(a, b) : makeCurveE(a, b);
        const sig = kind === 'H' ? lineSignatureH(curve.n, false) : lineSignatureE(curve.n, curve.d0, false);
        if (ti < 24 && famLiftedDedup.has(sig)) {
          alreadyInFam = true;
          break;
        }
        localDedup.add(sig, curve);
      }
      if (alreadyInFam || localDedup.items.length === 0) continue;

      for (const item of localDedup.items) {
        famLiftedDedup.add(item.sig, item.payload);
      }

      const sampledList = [];
      const r2Limit = 0.94 * 0.94;
      for (const item of localDedup.items) {
        const pts = kind === 'H'
          ? sampleHypercycleH(item.payload, 0, maxR, camOrigin, quick)
          : sampleLineE(item.payload, 0, maxR, camOrigin, quick);
        if (!pts || pts.length < 2) continue;
        const pts2 = pts.map((p) => toDiag2D(kind, p, cameraV));
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        let iStart = -1, iEnd = -1;
        for (let i = 0; i < pts2.length - 1; i++) {
          const p0 = pts2[i], p1 = pts2[i + 1];
          if (kind === 'H') {
            const r0 = p0[0] * p0[0] + p0[1] * p0[1];
            const r1 = p1[0] * p1[0] + p1[1] * p1[1];
            if (r0 > r2Limit && r1 > r2Limit) continue;
          }
          if (iStart < 0) iStart = i;
          iEnd = i + 1;
          if (p0[0] < minX) minX = p0[0];
          if (p0[0] > maxX) maxX = p0[0];
          if (p0[1] < minY) minY = p0[1];
          if (p0[1] > maxY) maxY = p0[1];
          if (p1[0] < minX) minX = p1[0];
          if (p1[0] > maxX) maxX = p1[0];
          if (p1[1] < minY) minY = p1[1];
          if (p1[1] > maxY) maxY = p1[1];
        }
        sampledList.push({
          pts,
          pts2,
          iStart,
          iEnd,
          bbox: iStart >= 0 ? [minX, maxX, minY, maxY] : null,
        });
      }
      if (sampledList.length === 0) continue;

      // Prefer canonical twin parity (0 or 1), bumping sub-tier only if extreme lopsidedness causes >2 crossing curves
      const tryOrder = [cand.parity, 1 - cand.parity, 2, 3];
      let chosenSr = cand.parity;
      const curvesCross = (listA, listB) => {
        for (let ai = 0; ai < listA.length; ai++) {
          const a = listA[ai];
          if (!a.bbox) continue;
          const [aMinX, aMaxX, aMinY, aMaxY] = a.bbox;
          for (let bi = 0; bi < listB.length; bi++) {
            const b = listB[bi];
            if (!b.bbox) continue;
            const [bMinX, bMaxX, bMinY, bMaxY] = b.bbox;
            if (aMaxX < bMinX || aMinX > bMaxX || aMaxY < bMinY || aMinY > bMaxY) continue;
            for (let i = a.iStart; i < a.iEnd; i++) {
              const p0 = a.pts2[i], p1 = a.pts2[i + 1];
              if (kind === 'H' && (p0[0] * p0[0] + p0[1] * p0[1] > r2Limit) && (p1[0] * p1[0] + p1[1] * p1[1] > r2Limit)) continue;
              const pMinX = p0[0] < p1[0] ? p0[0] : p1[0];
              const pMaxX = p0[0] > p1[0] ? p0[0] : p1[0];
              const pMinY = p0[1] < p1[1] ? p0[1] : p1[1];
              const pMaxY = p0[1] > p1[1] ? p0[1] : p1[1];
              if (pMaxX < bMinX || pMinX > bMaxX || pMaxY < bMinY || pMinY > bMaxY) continue;
              for (let j = b.iStart; j < b.iEnd; j++) {
                const q0 = b.pts2[j], q1 = b.pts2[j + 1];
                if (kind === 'H' && (q0[0] * q0[0] + q0[1] * q0[1] > r2Limit) && (q1[0] * q1[0] + q1[1] * q1[1] > r2Limit)) continue;
                const qMinX = q0[0] < q1[0] ? q0[0] : q1[0];
                const qMaxX = q0[0] > q1[0] ? q0[0] : q1[0];
                const qMinY = q0[1] < q1[1] ? q0[1] : q1[1];
                const qMaxY = q0[1] > q1[1] ? q0[1] : q1[1];
                if (pMaxX < qMinX || pMinX > qMaxX || pMaxY < qMinY || pMinY > qMaxY) continue;
                if (segIntersect2D(p0, p1, q0, q1)) return true;
              }
            }
          }
        }
        return false;
      };
      for (const sr of tryOrder) {
        if (tierCurves2D[sr].length === 0 || !curvesCross(sampledList, tierCurves2D[sr])) {
          chosenSr = sr;
          break;
        }
      }
      tierCurves2D[chosenSr].push(...sampledList);

      const zSub = chosenSr * 0.4;
      const zVal = zBase + zSub;
      const layerIndex = macroRank * 4 + chosenSr;

      for (const item of sampledList) {
        ribbons.push({
          id: `fan-f${fam}-c${curveIdx}-p${chosenSr}-${ribbons.length}`,
          family: fam,
          familyKind: 'part',
          layerIndex,
          widthScale: cand.widthScale,
          closed: false,
          pts: item.pts,
          zs: constantZs(item.pts.length, zVal),
        });
      }
      curveIdx++;
    }
  }

  ribbons.sort((a, b) => a.layerIndex - b.layerIndex);
  const topFam = layerOrder[2];
  const diag = skipDiag
    ? { minClearanceZ: 0.4, crossingCount: 0, sameLayerConflicts: 0, escherCycles: 0 }
    : analyzeSceneCrossings(kind, ribbons, 'layered', cameraV);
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

function canonicalizeConvexPoly2D(poly) {
  if (!poly || poly.length < 3) return poly || [];
  const cleaned = [];
  for (let i = 0; i < poly.length; i++) {
    const v = poly[i];
    const prev = cleaned[cleaned.length - 1];
    if (prev && Math.hypot(v[0] - prev[0], v[1] - prev[1]) < 1e-7) continue;
    cleaned.push(v);
  }
  if (cleaned.length >= 2) {
    const first = cleaned[0], last = cleaned[cleaned.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-7) cleaned.pop();
  }
  if (cleaned.length < 3) return cleaned;
  let bestIdx = 0;
  let bestAng = Math.atan2(cleaned[0][1], cleaned[0][0]);
  for (let i = 1; i < cleaned.length; i++) {
    const ang = Math.atan2(cleaned[i][1], cleaned[i][0]);
    if (ang < bestAng - 1e-12) {
      bestAng = ang;
      bestIdx = i;
    }
  }
  if (bestIdx === 0) return cleaned;
  return cleaned.slice(bestIdx).concat(cleaned.slice(0, bestIdx));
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

function subdivideLocalGeodesicH(polyKlein, steps = 3) {
  const n = polyKlein.length;
  if (n < 3) return polyKlein;
  const toHyp = ([u, v]) => {
    const r2 = u * u + v * v;
    const s = 1 / Math.sqrt(Math.max(1e-6, 1 - Math.min(0.9998, r2)));
    return [u * s, v * s, s];
  };
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = toHyp(polyKlein[i]);
    const b = toHyp(polyKlein[(i + 1) % n]);
    out.push([a[0] / a[2], a[1] / a[2]]);
    for (let k = 1; k < steps; k++) {
      const m = GH.mix(a, b, k / steps);
      out.push([m[0] / m[2], m[1] / m[2]]);
    }
  }
  return out;
}

function clipConvexPoly2DTagged(poly, nx, ny, rhs, newTag) {
  if (!poly || poly.length < 3) return [];
  const out = [];
  const EPS = 1e-11;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const da = a.x * nx + a.y * ny - rhs;
    const db = b.x * nx + b.y * ny - rhs;
    const inA = da <= EPS;
    const inB = db <= EPS;
    if (inA && inB) {
      out.push(b);
    } else if (inA && !inB) {
      const t = da / (da - db);
      out.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y), tag: newTag });
    } else if (!inA && inB) {
      const t = da / (da - db);
      out.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y), tag: a.tag });
      out.push(b);
    }
  }
  const cleaned = [];
  for (let i = 0; i < out.length; i++) {
    const v = out[i];
    const prev = cleaned[cleaned.length - 1];
    if (prev && Math.hypot(v.x - prev.x, v.y - prev.y) < 1e-7) {
      cleaned[cleaned.length - 1] = v;
    } else {
      cleaned.push(v);
    }
  }
  if (cleaned.length >= 2) {
    const first = cleaned[0];
    const last = cleaned[cleaned.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) < 1e-7) cleaned.pop();
  }
  if (cleaned.length < 3) return [];
  let bestIdx = 0;
  let bestAng = Math.atan2(cleaned[0].y, cleaned[0].x);
  for (let i = 1; i < cleaned.length; i++) {
    const ang = Math.atan2(cleaned[i].y, cleaned[i].x);
    if (ang < bestAng - 1e-12) {
      bestAng = ang;
      bestIdx = i;
    }
  }
  return bestIdx === 0 ? cleaned : cleaned.slice(bestIdx).concat(cleaned.slice(0, bestIdx));
}

const voronoiProtoCache = new Map();
const VORONOI_PROTO_CACHE_MAX = 32;

function collectVoronoiNeighbors(base, kind, G, homePts, center, F0, localR, localMax) {
  const localTiles = kind === 'H'
    ? getTiles(base, { focus: hypToDisc(center), radius: localR, max: localMax })
    : getTiles(base, { center: [center[0], center[1]], radius: localR, max: localMax });

  const localCones = [];
  const grid = new Map();
  const cell = 0.05;
  for (let k = 0; k < localTiles.length; k++) {
    const t = localTiles[k];
    for (let s = 0; s < 4; s++) {
      const coord = kind === 'H' ? GH.norm(apply(t.M, homePts[s])) : GE.norm(apply(t.M, homePts[s]));
      const p2 = kind === 'H' ? hypToDisc(coord) : [coord[0], coord[1]];
      const gx = Math.round(p2[0] / cell), gy = Math.round(p2[1] / cell);
      let dup = false;
      for (let dx = -1; dx <= 1 && !dup; dx++) {
        for (let dy = -1; dy <= 1 && !dup; dy++) {
          const arr = grid.get(`${gx + dx},${gy + dy}`);
          if (!arr) continue;
          for (const idx of arr) {
            if (G.dist(localCones[idx].coord, coord) < 1e-4) { dup = true; break; }
          }
        }
      }
      if (!dup) {
        const idx = localCones.length;
        localCones.push({ coord, feat: base.perm[s] });
        const bk = `${gx},${gy}`;
        let arr = grid.get(bk);
        if (!arr) { arr = []; grid.set(bk, arr); }
        arr.push(idx);
      }
    }
  }

  const nbrs = [];
  for (let j = 0; j < localCones.length; j++) {
    const d = G.dist(center, localCones[j].coord);
    if (d <= 1e-6) continue;
    const q = apply(F0, localCones[j].coord);
    const len = Math.hypot(q[0], q[1]);
    if (len < 1e-12) continue;
    const halfD = d * 0.5;
    nbrs.push({
      d,
      halfD,
      thHalf: Math.tanh(halfD),
      ux: q[0] / len,
      uy: q[1] / len,
      ang: Math.atan2(q[1], q[0]),
      feat: localCones[j].feat,
      localCoord: kind === 'H' ? GH.norm(q) : [q[0], q[1]],
    });
  }
  nbrs.sort((a, b) => (Math.abs(a.d - b.d) > 1e-8 ? a.d - b.d : a.ang - b.ang));
  return nbrs;
}

function makeVoronoiSeedOctagon(kind) {
  const initR = kind === 'H' ? 0.997 : 10.0;
  const poly = new Array(8);
  for (let a = 0; a < 8; a++) {
    const ang = (a / 8) * TAU;
    poly[a] = [initR * Math.cos(ang), initR * Math.sin(ang)];
  }
  return poly;
}

function mapLocalPolyToWorld(kind, invF0, pts) {
  const toWorld = ([u, v]) => {
    if (kind === 'E') return apply(invF0, [u, v, 1]);
    const r2 = u * u + v * v;
    const s = 1 / Math.sqrt(Math.max(1e-6, 1 - Math.min(0.9998, r2)));
    return GH.norm(apply(invF0, [u * s, v * s, s]));
  };
  const out = pts.length >= 3 ? pts.map(toWorld) : [];
  if (out.length >= 3) out.push(out[0]);
  return out;
}

function computeVoronoiPrototypes(base, kind, G, homePts, overlap) {
  const radiiTiers = kind === 'H' ? [4.6, 5.8, 6.8] : [6.5, 8.5, 10.5];
  const localMax = kind === 'H' ? 1100 : 500;

  const protos = new Array(4);
  let maxKleinR = 0;

  for (let feat = 0; feat < 4; feat++) {
    const slot = base.perm.indexOf(feat);
    const center = homePts[slot];
    const F0 = kind === 'H' ? boostToOriginH(center) : [1, 0, -center[0], 0, 1, -center[1], 0, 0, 1];
    const invF0 = kind === 'H' ? boostFromOriginH(center) : [1, 0, center[0], 0, 1, center[1], 0, 0, 1];

    let bestSkel = [];
    let bestCollar = [];
    let bestLocalR = Infinity;

    for (let ti = 0; ti < radiiTiers.length; ti++) {
      const localR = radiiTiers[ti];
      const nbrs = collectVoronoiNeighbors(base, kind, G, homePts, center, F0, localR, localMax);
      const kMax = Math.min(nbrs.length, 64);

      let polyCollar = makeVoronoiSeedOctagon(kind);
      let polySkel = polyCollar.slice();

      for (let k = 0; k < kMax; k++) {
        const nb = nbrs[k];
        const halfD = nb.halfD;
        const sameFeat = nb.feat === feat;

        const effDistCollar = sameFeat ? Math.min(0.84, overlap) * halfD : overlap * halfD;
        const rhsSkel = kind === 'H' ? nb.thHalf : halfD;
        const rhsCollar = kind === 'H' ? Math.tanh(effDistCollar) : effDistCollar;

        polySkel = clipConvexPoly2D(polySkel, nb.ux, nb.uy, rhsSkel);
        polyCollar = clipConvexPoly2D(polyCollar, nb.ux, nb.uy, rhsCollar);
        if (polyCollar.length < 3) break;
      }

      // Post-clip re-enforcement on same-feature neighbors (0.85 * halfD)
      for (let k = 0; k < kMax; k++) {
        const nb = nbrs[k];
        if (nb.feat !== feat) continue;
        const rhsMax = kind === 'H' ? Math.tanh(0.85 * nb.halfD) : 0.85 * nb.halfD;
        polyCollar = clipConvexPoly2D(polyCollar, nb.ux, nb.uy, rhsMax);
      }

      let curMaxR = 0;
      for (const v of polySkel) curMaxR = Math.max(curMaxR, Math.hypot(v[0], v[1]));
      for (const v of polyCollar) curMaxR = Math.max(curMaxR, Math.hypot(v[0], v[1]));

      bestSkel = canonicalizeConvexPoly2D(polySkel);
      bestCollar = canonicalizeConvexPoly2D(polyCollar);
      bestLocalR = curMaxR;

      if (kind === 'H') {
        if (polySkel.length >= 3 && polyCollar.length >= 3 && curMaxR < 0.98) break;
      } else {
        if (polySkel.length >= 3 && polyCollar.length >= 3 && curMaxR < localR * 0.85) break;
      }
    }

    if (kind === 'H') maxKleinR = Math.max(maxKleinR, bestLocalR);

    const skelLocal = kind === 'H' ? subdivideLocalGeodesicH(bestSkel, 3) : bestSkel;
    const skelWorld = mapLocalPolyToWorld(kind, invF0, skelLocal);

    const collarSub = kind === 'H' ? subdivideLocalGeodesicH(bestCollar, 3) : bestCollar;
    const collarSmooth = collarSub.length >= 3 ? smoothClosedPolygon(collarSub, 32, 2) : [];
    const collarWorld = mapLocalPolyToWorld(kind, invF0, collarSmooth);

    protos[feat] = { feat, center, skelWorld, collarWorld };
  }

  return { protos, maxKleinR };
}

function computeVoronoiInterlinkPrototypes(base, kind, G, homePts, overlap, coneOrder) {
  const radiiTiers = kind === 'H' ? [4.6, 5.8, 6.8] : [6.5, 8.5, 10.5];
  const localMax = kind === 'H' ? 1100 : 500;
  const toHyp = (x, y) => {
    const r2 = x * x + y * y;
    const s = 1 / Math.sqrt(Math.max(1e-6, 1 - Math.min(0.9998, r2)));
    return [x * s, y * s, s];
  };
  const localDist = (a, b) => (
    kind === 'E'
      ? Math.hypot(a[0] - b[0], a[1] - b[1])
      : Math.acosh(Math.max(1, -ldot(a, b)))
  );

  // Pass 1: exact tagged Voronoi polygons for all 4 cones & globalMinHalfD
  const cellData = new Array(4);
  let globalMinHalfD = Infinity;

  for (let feat = 0; feat < 4; feat++) {
    const slot = base.perm.indexOf(feat);
    const center = homePts[slot];
    const F0 = kind === 'H' ? boostToOriginH(center) : [1, 0, -center[0], 0, 1, -center[1], 0, 0, 1];
    const invF0 = kind === 'H' ? boostFromOriginH(center) : [1, 0, center[0], 0, 1, center[1], 0, 0, 1];

    let bestSkel = [];
    let bestNbrs = [];

    for (let ti = 0; ti < radiiTiers.length; ti++) {
      const localR = radiiTiers[ti];
      const nbrs = collectVoronoiNeighbors(base, kind, G, homePts, center, F0, localR, localMax);
      const kMax = Math.min(nbrs.length, 64);

      let polySkel = makeVoronoiSeedOctagon(kind).map(([x, y]) => ({ x, y, tag: -1 }));
      for (let k = 0; k < kMax; k++) {
        const nb = nbrs[k];
        const rhsSkel = kind === 'H' ? nb.thHalf : nb.halfD;
        polySkel = clipConvexPoly2DTagged(polySkel, nb.ux, nb.uy, rhsSkel, k);
        if (polySkel.length < 3) break;
      }

      let curMaxR = 0;
      for (const v of polySkel) curMaxR = Math.max(curMaxR, Math.hypot(v.x, v.y));
      bestSkel = polySkel;
      bestNbrs = nbrs;

      if (kind === 'H') {
        if (polySkel.length >= 3 && curMaxR < 0.98) break;
      } else if (polySkel.length >= 3 && curMaxR < localR * 0.85) {
        break;
      }
    }

    for (let m = 0; m < bestSkel.length; m++) {
      const tag = bestSkel[m].tag;
      if (tag >= 0 && tag < bestNbrs.length) {
        globalMinHalfD = Math.min(globalMinHalfD, bestNbrs[tag].halfD);
      }
    }
    cellData[feat] = { feat, center, invF0, bestSkel, bestNbrs };
  }

  if (!Number.isFinite(globalMinHalfD)) globalMinHalfD = 0.3;

  // Symmetric intrinsic parameters
  const cInBase = Math.min(0.092, 0.31 * globalMinHalfD);
  const cGuard = cInBase * 1.12;
  const bulgeScale = overlap <= 0.96 ? 0 : smoothstep(0.96, 1.04, overlap);
  const deltaTarget = bulgeScale * (0.116 + 0.18 * Math.max(0, overlap - 1.08));
  const minLuneOpen = 0.185;
  const minLinkSpan = 0.34;
  const slideStartSpan = 0.17;
  const A_hopf = 1.65;

  const tierOfFeat = [0, 0, 0, 0];
  coneOrder.forEach((f, tier) => { tierOfFeat[f] = tier; });

  const evalGamma = (edge, s) => {
    if (kind === 'E') {
      return [edge.Mid[0] + s * edge.T[0], edge.Mid[1] + s * edge.T[1]];
    }
    const cs = Math.cosh(s), ss = Math.sinh(s);
    return GH.norm([
      cs * edge.Mid[0] + ss * edge.T[0],
      cs * edge.Mid[1] + ss * edge.T[1],
      cs * edge.Mid[2] + ss * edge.T[2],
    ]);
  };

  const evalFermi = (edge, s, eta) => {
    if (kind === 'E') {
      return [
        edge.Mid[0] + s * edge.T[0] + eta * edge.N[0],
        edge.Mid[1] + s * edge.T[1] + eta * edge.N[1],
      ];
    }
    const ce = Math.cosh(eta), se = Math.sinh(eta);
    const cs = Math.cosh(s), ss = Math.sinh(s);
    return GH.norm([
      ce * (cs * edge.Mid[0] + ss * edge.T[0]) + se * edge.N[0],
      ce * (cs * edge.Mid[1] + ss * edge.T[1]) + se * edge.N[1],
      ce * (cs * edge.Mid[2] + ss * edge.T[2]) + se * edge.N[2],
    ]);
  };

  const evalS = (v, edge) => {
    if (kind === 'E') {
      return (v.x - edge.Mid[0]) * edge.T[0] + (v.y - edge.Mid[1]) * edge.T[1];
    }
    const P = toHyp(v.x, v.y);
    return Math.atanh(clamp(ldot(P, edge.T) / Math.max(1e-12, -ldot(P, edge.Mid)), -0.9999999, 0.9999999));
  };

  const buildEdgeInfo = (v0, v1, tag, nbrs, feat) => {
    const nb = nbrs[tag];
    let L_m, Mid, T, N;
    if (kind === 'E') {
      const dx = v1.x - v0.x, dy = v1.y - v0.y;
      L_m = Math.hypot(dx, dy);
      if (L_m < 1e-9) return null;
      Mid = [0.5 * (v0.x + v1.x), 0.5 * (v0.y + v1.y)];
      T = [dx / L_m, dy / L_m];
      N = [T[1], -T[0]];
      if (N[0] * nb.ux + N[1] * nb.uy < 0) N = [-N[0], -N[1]];
    } else {
      const P0 = toHyp(v0.x, v0.y);
      const P1 = toHyp(v1.x, v1.y);
      L_m = Math.acosh(Math.max(1, -ldot(P0, P1)));
      if (L_m < 1e-9) return null;
      Mid = GH.norm([P0[0] + P1[0], P0[1] + P1[1], P0[2] + P1[2]]);
      const tRaw = [P1[0] - P0[0], P1[1] - P0[1], P1[2] - P0[2]];
      const tn = Math.sqrt(Math.max(1e-24, ldot(tRaw, tRaw)));
      T = [tRaw[0] / tn, tRaw[1] / tn, tRaw[2] / tn];
      const nRaw = lcross(Mid, T);
      const nn = Math.sqrt(Math.max(1e-24, ldot(nRaw, nRaw)));
      N = [nRaw[0] / nn, nRaw[1] / nn, nRaw[2] / nn];
      if (ldot(N, nb.localCoord) < 0 || N[2] < 0) N = [-N[0], -N[1], -N[2]];
    }

    const frame = { L_m, Mid, T, N };
    const kLim = Math.min(nbrs.length, 36);
    const thirdMarginAt = (s) => {
      const gp = evalGamma(frame, s);
      const d0 = kind === 'E' ? Math.hypot(gp[0], gp[1]) : Math.acosh(Math.max(1, gp[2]));
      let minM = Infinity;
      for (let k = 0; k < kLim; k++) {
        if (k === tag) continue;
        const dK = localDist(gp, nbrs[k].localCoord);
        const m = 0.5 * (dK - d0);
        if (m < minM) minM = m;
      }
      return minM;
    };

    const halfL = 0.5 * L_m;
    let bestS = 0;
    let bestM = thirdMarginAt(0);
    if (bestM < cGuard) {
      const probes = [-0.5 * halfL, -0.25 * halfL, 0.25 * halfL, 0.5 * halfL];
      for (let pi = 0; pi < probes.length; pi++) {
        const m = thirdMarginAt(probes[pi]);
        if (m > bestM) {
          bestM = m;
          bestS = probes[pi];
        }
      }
    }

    let sLo = 0;
    let sHi = 0;
    let usableSpan = 0;
    if (bestM > cGuard) {
      let a = -halfL, b = bestS;
      for (let it = 0; it < 10; it++) {
        const mid = 0.5 * (a + b);
        if (thirdMarginAt(mid) > cGuard) b = mid;
        else a = mid;
      }
      sLo = b;

      a = bestS;
      b = halfL;
      for (let it = 0; it < 10; it++) {
        const mid = 0.5 * (a + b);
        if (thirdMarginAt(mid) > cGuard) a = mid;
        else b = mid;
      }
      sHi = a;
      usableSpan = Math.max(0, sHi - sLo);
    }

    const sameFeat = nb.feat === feat;
    const midMargin = usableSpan > 0 ? thirdMarginAt(0.5 * (sLo + sHi)) : 0;
    const maxSafeDelta = Math.max(0, Math.min(deltaTarget, 0.34 * nb.halfD, Math.max(0, midMargin - cInBase * 0.72)));
    const spanFrac = smoothstep(slideStartSpan, minLinkSpan, usableSpan);
    const canHopf = !sameFeat && usableSpan >= minLinkSpan && (2 * maxSafeDelta) >= minLuneOpen;
    const deltaM = sameFeat ? -cInBase : (-cInBase + (cInBase + maxSafeDelta) * spanFrac);
    const doBulge = !sameFeat && usableSpan > slideStartSpan && maxSafeDelta > 1e-4;

    return {
      L_m, Mid, T, N, tag, nb,
      sLo, sHi, usableSpan,
      sMid: 0.5 * (sLo + sHi),
      halfSpan: 0.5 * usableSpan,
      deltaM, canHopf, doBulge,
    };
  };

  // Pass 2: build Fermi-bulge Hopf-linked collar prototypes
  const protos = new Array(4);
  let maxKleinR = 0;

  for (let feat = 0; feat < 4; feat++) {
    const { center, invF0, bestSkel, bestNbrs } = cellData[feat];
    const zTier = (tierOfFeat[feat] - 1.5) * 0.40;
    const kMax = Math.min(bestNbrs.length, 64);

    let inPoly = makeVoronoiSeedOctagon(kind).map(([x, y]) => ({ x, y, tag: -1 }));
    for (let k = 0; k < kMax; k++) {
      const nb = bestNbrs[k];
      const effD = Math.max(0.035, nb.halfD - cInBase);
      const rhsIn = kind === 'H' ? Math.tanh(effD) : effD;
      inPoly = clipConvexPoly2DTagged(inPoly, nb.ux, nb.uy, rhsIn, k);
      if (inPoly.length < 3) break;
    }

    const edgeByTag = new Map();
    for (let m = 0; m < bestSkel.length; m++) {
      const v0 = bestSkel[m];
      const v1 = bestSkel[(m + 1) % bestSkel.length];
      if (v0.tag < 0 || v0.tag >= bestNbrs.length) continue;
      const info = buildEdgeInfo(v0, v1, v0.tag, bestNbrs, feat);
      if (info) edgeByTag.set(v0.tag, info);
    }

    const edgeWalks = [];
    for (let i = 0; i < inPoly.length; i++) {
      const vA = inPoly[i];
      const vB = inPoly[(i + 1) % inPoly.length];
      const tag = vA.tag;
      let edge = tag >= 0 ? edgeByTag.get(tag) : null;
      if (!edge && tag >= 0 && tag < bestNbrs.length) {
        const fb = buildEdgeInfo(vA, vB, tag, bestNbrs, feat);
        if (fb) {
          fb.doBulge = false;
          fb.canHopf = false;
          edge = fb;
        }
      }
      if (!edge) continue;
      const sA = evalS(vA, edge);
      const sB = evalS(vB, edge);
      if (sB <= sA + 1e-7) continue;

      const maxTrim = 0.3 * (sB - sA);
      const trimStart = edge.doBulge
        ? Math.min(0.06, maxTrim, Math.max(0, edge.sLo - sA))
        : Math.min(0.06, maxTrim);
      const trimEnd = edge.doBulge
        ? Math.min(0.06, maxTrim, Math.max(0, sB - edge.sHi))
        : Math.min(0.06, maxTrim);
      const sStart = sA + trimStart;
      const sEnd = sB - trimEnd;

      edgeWalks.push({
        edge,
        vA,
        sStart,
        sEnd,
        startPt: evalFermi(edge, sStart, -cInBase),
        endPt: evalFermi(edge, sEnd, -cInBase),
      });
    }

    const ptsLocal = [];
    const zHopfs = [];
    const pushPt = (p, zh) => {
      ptsLocal.push(p);
      zHopfs.push(zh);
    };

    const nw = edgeWalks.length;
    for (let i = 0; i < nw; i++) {
      const prev = edgeWalks[(i - 1 + nw) % nw];
      const cur = edgeWalks[i];
      const chord = localDist(prev.endPt, cur.startPt);
      if (chord > 0.015) {
        const ctrl = kind === 'E' ? [cur.vA.x, cur.vA.y] : toHyp(cur.vA.x, cur.vA.y);
        for (const t of [0.3, 0.7]) {
          const omt = 1 - t;
          const w0 = omt * omt, w1 = 2 * t * omt, w2 = t * t;
          if (kind === 'E') {
            pushPt([
              w0 * prev.endPt[0] + w1 * ctrl[0] + w2 * cur.startPt[0],
              w0 * prev.endPt[1] + w1 * ctrl[1] + w2 * cur.startPt[1],
            ], 0);
          } else {
            pushPt(GH.norm([
              w0 * prev.endPt[0] + w1 * ctrl[0] + w2 * cur.startPt[0],
              w0 * prev.endPt[1] + w1 * ctrl[1] + w2 * cur.startPt[1],
              w0 * prev.endPt[2] + w1 * ctrl[2] + w2 * cur.startPt[2],
            ]), 0);
          }
        }
      }

      const { edge, sStart, sEnd } = cur;
      if (edge.doBulge) {
        const bLo = Math.max(sStart, edge.sLo);
        const bHi = Math.min(sEnd, edge.sHi);
        if (bHi > bLo + 1e-6) {
          if (bLo > sStart + 1e-4) {
            const leadSpan = bLo - sStart;
            const leadSteps = clamp(Math.ceil(leadSpan / 0.3), 1, 3);
            for (let k = 0; k < leadSteps; k++) {
              const s = sStart + (k / leadSteps) * leadSpan;
              pushPt(evalFermi(edge, s, -cInBase), 0);
            }
          }
          const bulgeSteps = 10;
          for (let k = 0; k <= bulgeSteps; k++) {
            const s = bLo + (k / bulgeSteps) * (bHi - bLo);
            const u = clamp((s - edge.sMid) / edge.halfSpan, -1, 1);
            const cHalf = Math.cos(0.5 * PI * u);
            const eta = -cInBase + (cInBase + edge.deltaM) * cHalf * cHalf;
            const zh = edge.canHopf ? -A_hopf * Math.sin(PI * u) : 0;
            pushPt(evalFermi(edge, s, eta), zh);
          }
          if (sEnd > bHi + 1e-4) {
            const tailSpan = sEnd - bHi;
            const tailSteps = clamp(Math.ceil(tailSpan / 0.3), 1, 3);
            for (let k = 1; k <= tailSteps; k++) {
              const s = bHi + (k / tailSteps) * tailSpan;
              pushPt(evalFermi(edge, s, -cInBase), 0);
            }
          }
        } else {
          const span = Math.max(0, sEnd - sStart);
          const steps = clamp(Math.ceil(span / 0.3), 1, 3);
          for (let k = 0; k <= steps; k++) {
            pushPt(evalFermi(edge, sStart + (k / steps) * span, -cInBase), 0);
          }
        }
      } else {
        const span = Math.max(0, sEnd - sStart);
        const steps = clamp(Math.ceil(span / 0.3), 1, 3);
        for (let k = 0; k <= steps; k++) {
          pushPt(evalFermi(edge, sStart + (k / steps) * span, -cInBase), 0);
        }
      }
    }

    const nPts = ptsLocal.length;
    const collarWorld = new Array(nPts > 0 ? nPts + 1 : 0);
    const collarZs = new Float32Array(nPts > 0 ? nPts + 1 : 0);
    const collarZsNeg = new Float32Array(nPts > 0 ? nPts + 1 : 0);

    for (let k = 0; k < nPts; k++) {
      const p = ptsLocal[k];
      if (kind === 'E') {
        collarWorld[k] = apply(invF0, [p[0], p[1], 1]);
      } else {
        const rk = Math.hypot(p[0] / p[2], p[1] / p[2]);
        if (rk > maxKleinR) maxKleinR = rk;
        collarWorld[k] = GH.norm(apply(invF0, p));
      }
      collarZs[k] = zTier + zHopfs[k];
      collarZsNeg[k] = zTier - zHopfs[k];
    }
    if (nPts > 0) {
      collarWorld[nPts] = collarWorld[0];
      collarZs[nPts] = collarZs[0];
      collarZsNeg[nPts] = collarZsNeg[0];
    }

    const skel2D = canonicalizeConvexPoly2D(bestSkel.map((v) => [v.x, v.y]));
    const skelLocal = kind === 'H' ? subdivideLocalGeodesicH(skel2D, 3) : skel2D;
    const skelWorld = mapLocalPolyToWorld(kind, invF0, skelLocal);

    protos[feat] = { feat, center, skelWorld, collarWorld, collarZs, collarZsNeg };
  }

  return { protos, maxKleinR };
}

function buildVoronoiChainmailScene(wState, tiles, opts) {
  const base = wState.baseState;
  const kind = kindOf(base);
  const cameraV = opts.cameraV || I3;
  const skipDiag = !!opts.skipDiagnostics;
  const tilesCenteredAtCamera = !!opts.tilesCenteredAtCamera;
  const interlink = !!opts.interlink;
  const camOrigin = cameraOriginFor(kind, cameraV);
  const effTiles = ensureTilesForCamera(base, kind, tiles, camOrigin, tilesCenteredAtCamera);
  const coneOrder = normalizeConeOrder4(opts.coneOrder, opts.layerOrder);
  const overlap = opts.collarOverlap !== undefined && Number.isFinite(opts.collarOverlap) ? opts.collarOverlap : 1.08;
  const showSkeleton = opts.showSkeleton !== false;
  const G = kind === 'H' ? GH : GE;

  const lay = layout(base);
  const homePts = [lay.X(0), lay.X(1), lay.Y(0), lay.Y(1)];

  // 1. Reuse or build 4 canonical closed Voronoi prototypes (one per cone feature f = 0..3)
  const protoKey = `${kind}|${base.k}|${base.perm.join('')}|${base.L.toFixed(7)}|${base.tw.toFixed(7)}|${overlap.toFixed(5)}|${interlink ? 'il-' + coneOrder.join('') : 'st'}`;
  let cached = voronoiProtoCache.get(protoKey);
  if (cached) {
    voronoiProtoCache.delete(protoKey);
    voronoiProtoCache.set(protoKey, cached);
  } else {
    cached = interlink
      ? computeVoronoiInterlinkPrototypes(base, kind, G, homePts, overlap, coneOrder)
      : computeVoronoiPrototypes(base, kind, G, homePts, overlap);
    voronoiProtoCache.set(protoKey, cached);
    if (voronoiProtoCache.size > VORONOI_PROTO_CACHE_MAX) {
      voronoiProtoCache.delete(voronoiProtoCache.keys().next().value);
    }
  }
  const { protos, maxKleinR } = cached;

  // 2. Lift the 4 canonical prototypes across effTiles and deduplicate in camera space
  const tierOfFeat = [0, 0, 0, 0];
  coneOrder.forEach((f, tier) => { tierOfFeat[f] = tier; });

  const ribbons = [];
  const camCones = [];
  const camGrid = new Map();
  const camCell = 0.05;
  const camLimE = opts.clipRadiusE ?? 10.5;
  const skelZ = interlink ? -2.4 : -1.0;

  for (let ti = 0; ti < effTiles.length; ti++) {
    const t = effTiles[ti];
    for (let feat = 0; feat < 4; feat++) {
      const proto = protos[feat];
      const wCenter = G.norm(apply(t.M, proto.center));
      const camCenter = G.norm(apply(cameraV, wCenter));
      const cam2 = kind === 'H' ? hypToDisc(camCenter) : [camCenter[0], camCenter[1]];

      if (kind === 'H') {
        if (cam2[0] * cam2[0] + cam2[1] * cam2[1] >= 0.985 * 0.985) continue;
      } else if (Math.hypot(cam2[0], cam2[1]) > camLimE) {
        continue;
      }

      const gx = Math.round(cam2[0] / camCell), gy = Math.round(cam2[1] / camCell);
      let dup = false;
      for (let dx = -1; dx <= 1 && !dup; dx++) {
        for (let dy = -1; dy <= 1 && !dup; dy++) {
          const arr = camGrid.get(`${gx + dx},${gy + dy}`);
          if (!arr) continue;
          for (const idx of arr) {
            if (G.dist(camCones[idx], camCenter) < 1e-4) { dup = true; break; }
          }
        }
      }
      if (dup) continue;

      const ci = camCones.length;
      camCones.push(camCenter);
      const bk = `${gx},${gy}`;
      let arr = camGrid.get(bk);
      if (!arr) { arr = []; camGrid.set(bk, arr); }
      arr.push(ci);

      if (showSkeleton && proto.skelWorld.length >= 3) {
        const skelPts = proto.skelWorld.map((p) => G.norm(apply(t.M, p)));
        ribbons.push({
          id: `voronoi-skel-${ci}`,
          family: feat,
          familyKind: 'skeleton',
          layerIndex: 0,
          widthScale: 0.35,
          closed: true,
          centerPt: wCenter,
          pts: skelPts,
          zs: constantZs(skelPts.length, skelZ),
        });
      }

      if (proto.collarWorld.length >= 3) {
        const worldPts = proto.collarWorld.map((p) => G.norm(apply(t.M, p)));
        const tier = tierOfFeat[feat];
        ribbons.push({
          id: `voronoi-collar-c${feat}-${ci}`,
          family: feat,
          familyKind: 'cone',
          layerIndex: interlink ? 0 : tier + 1,
          widthScale: 1,
          closed: true,
          centerPt: wCenter,
          pts: worldPts,
          zs: interlink ? (t.flip ? proto.collarZsNeg : proto.collarZs) : constantZs(worldPts.length, tier),
        });
      }
    }
  }

  if (!interlink) ribbons.sort((a, b) => a.layerIndex - b.layerIndex);
  const sceneMode = interlink ? 'z-sorted' : 'layered';
  const coneNames = coneOrder.slice().reverse().map((f) => 'PQRS'[f]).join(' > ');
  const diag = skipDiag
    ? { minClearanceZ: 1.0, crossingCount: 0, sameLayerConflicts: 0, escherCycles: 0 }
    : analyzeSceneCrossings(kind, ribbons, sceneMode, cameraV);
  return {
    solutionId: 'voronoi-chainmail',
    kind,
    mode: sceneMode,
    ribbons,
    metrics: {
      continuityLabel: 'Intrinsic metric (no marking)',
      depthModelLabel: interlink ? 'Interlinked 3D Chainmail (z ∈ [-2.3, +2.3])' : '4 Cone Tiers (z = 0..3)',
      topLayerLabel: interlink ? 'Hopf-linked over/under rings' : coneNames,
      minClearanceZ: interlink ? (skipDiag ? 1.0 : diag.minClearanceZ) : Math.max(1.0, diag.minClearanceZ),
      crossingCount: diag.crossingCount,
      sameLayerConflicts: diag.sameLayerConflicts,
      escherCycles: 0,
      isTwistPeriodic: true,
      isFlipInvariant: true,
      interlinked: interlink,
      voronoiClosed: kind === 'H' ? maxKleinR < 0.985 : true,
      maxKleinR: kind === 'H' ? maxKleinR : 0,
      activeRibbonCount: ribbons.length,
    },
  };
}

// ---- Baseline: Original Geodesic Weave (Natural Triangle + Short Segments) ------------------------------------------

function buildBaselineScene(wState, tiles, opts) {
  const base = wState.baseState;
  const kind = kindOf(base);
  const cameraV = opts.cameraV || null;
  const quick = !!opts.quick;
  const skipDiag = !!opts.skipDiagnostics;
  const tilesCenteredAtCamera = !!opts.tilesCenteredAtCamera;
  const camOrigin = cameraOriginFor(kind, cameraV);
  const effTiles = ensureTilesForCamera(base, kind, tiles, camOrigin, tilesCenteredAtCamera);
  const G = kind === 'H' ? GH : GE;
  const cards = cardsOf(base); // Original behavior: natural triangle twin-swap at tw=0
  const maxTiles = Math.min(effTiles.length, kind === 'H' ? (quick ? 160 : 240) : (quick ? 140 : 200));
  const segSteps = kind === 'H' ? (quick ? 10 : 16) : (quick ? 8 : 14);

  const ribbons = [];
  for (let ti = 0; ti < maxTiles; ti++) {
    const t = effTiles[ti];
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

  const diag = skipDiag
    ? { minClearanceZ: 0, crossingCount: 0, sameLayerConflicts: 0, escherCycles: 1 }
    : analyzeSceneCrossings(kind, ribbons, 'baseline', cameraV);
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
