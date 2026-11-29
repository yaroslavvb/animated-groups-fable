// build-engine.mjs — Bundles pure PQRS math from standalone/ using npx esbuild --bundle --format=esm
// into self-contained docs/pqrs-visualizations/pqrs-engine.mjs (zero external runtime dependencies).

import { execFileSync } from 'node:child_process';
import { writeFileSync, unlinkSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '../..');
const outFile = resolve(__dirname, 'pqrs-engine.mjs');
const tmpEntry = resolve(__dirname, '.tmp-engine-entry.mjs');

const entrySource = `// Generated wrapper entry bundled by build-engine.mjs
import {
  PRESETS, CARD_KEYS, DEFAULT_UI,
  stateFor, kindOf, keyOf, featureName, featureOrder, featureLabel,
  cardsOf, activate, withNumbers, toHash, fromHash,
  pillowsOf, lengthText, twistText,
} from '../../standalone/pqrs-pillows/src/state.js';
import { triangle, flip, layout, decomposition, neighbour, isFlat } from '../../standalone/pqrs-pillows/src/flips.js';
import { solidOf, reducedTriangulation, loopQuantity, partnerQuantity } from '../../standalone/pqrs-pillows/src/solid.js';
import { PART_HEX, PART_RGB } from '../../standalone/pqrs-pillows/src/colors.js';
import {
  GH, GE, hypToDisc, discToHyp, centredFor, fourConeCentered, pillowCentered,
  invH, psuI, psuNorm, psuInv, psuMul, psuApplyDisc, psuToSO21, so21ToPSU, psuBoostX, psuRotate, discDist,
} from '../../standalone/two-features-two-handles/src/handles.js';
import { tilesPSU, locateTilePSU, psuPow, wheelPanTransform } from '../../standalone/two-features-two-handles/src/pattern-ext.js';
import { I3, mul, apply, inv, det } from '../../standalone/classification-of-surfaces/src/sym/geom.js';

export const PARTITION_COLORS = Object.freeze({
  '01|23': PART_HEX[0],
  '02|13': PART_HEX[1],
  '03|12': PART_HEX[2],
});

const CARD_LABELS = Object.freeze({
  '01|23': 'PQ|RS',
  '02|13': 'PR|QS',
  '03|12': 'PS|QR',
});

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const clampOrder = (n) => Math.max(2, Math.min(9, Math.round(Number(n) || 2)));

/** Returns the 4 orders in canonical feature order [P, Q, R, S]. */
export function ordersOf(state) {
  return [0, 1, 2, 3].map((f) => featureOrder(state, f));
}

/** Returns the 4-digit signature string in feature order, e.g. '2345'. */
export function signatureOf(state) {
  return ordersOf(state).join('');
}

/** Computes the 3 reduced-triangle loop lengths [L0, L1, L2] (for 'E', half the closed loop; for 'H', full length). */
export function reducedLoopLengths(state) {
  const { T } = reducedTriangulation(state);
  const [i, j, k, l] = T.f;
  const o = T.orders;
  void l;
  return [[i, j], [i, k], [j, k]].map(([a, b]) => {
    const X = loopQuantity(T.kind, T.q[a][b], o[a], o[b]);
    return T.kind === 'E' ? X : 2 * Math.acosh(Math.max(1, X));
  });
}

/** Nominal slider range [lo, hi] for a given state/signature. */
export function nominalSliderRange(state) {
  const kind = kindOf(state);
  if (kind === 'E') return [0.65, 1.65];
  const def = stateFor(signatureOf(state));
  const Ldef = def ? def.L : state.L;
  return [Math.max(0.85, 0.48 * Ldef), Math.min(5.2, 1.75 * Ldef)];
}

/** Checks anti-lopsided global bounds on the reduced triangle. */
export function isWithinBounds(state, LdefOverride = null) {
  try {
    const kind = kindOf(state);
    const lens = reducedLoopLengths(state);
    if (!lens.every((x) => Number.isFinite(x) && x > 0)) return false;
    const minL = Math.min(...lens);
    const maxL = Math.max(...lens);
    if (kind === 'E') {
      return minL >= 0.60 - 1e-9 && maxL / minL <= 2.6 + 1e-9;
    }
    const Ldef = LdefOverride ?? (stateFor(signatureOf(state))?.L || state.L);
    const gLo = Math.max(0.75, 0.42 * Ldef);
    const gHi = Math.min(6.2, 2.2 * Ldef);
    if (minL < gLo - 1e-9 || maxL > gHi + 1e-9) return false;
    const tr = triangle(state);
    if (!tr || !Number.isFinite(tr.err) || tr.err > 1e-3) return false;
    const sol = solidOf(state);
    if (!sol || !sol.faces || sol.faces.length !== 4) return false;
    return true;
  } catch (err) {
    return false;
  }
}

/** Creates a PQRS state for orders (array [p,q,r,s] or string '2222'), defaulting to [2,2,2,2]. */
export function createPQRSState(orders = [2, 2, 2, 2]) {
  let arr;
  if (typeof orders === 'string') {
    const clean = orders.replace(/[\\s,;·]+/g, '');
    if (/^[2-9]{4}$/.test(clean)) arr = clean.split('').map(Number);
    else arr = [2, 2, 2, 2];
  } else if (Array.isArray(orders) && orders.length === 4) {
    arr = orders.map(clampOrder);
  } else {
    arr = [2, 2, 2, 2];
  }
  const st = stateFor(arr.join(''));
  if (!st) throw new Error('createPQRSState: invalid orders ' + JSON.stringify(orders));
  return st;
}

/** Sets all 4 orders (clamped to 2..9), preserving reasonable parameters or resetting cleanly within safe bounds. */
export function setOrders(state, orders) {
  if (!Array.isArray(orders) || orders.length !== 4) {
    throw new Error('setOrders: expected [p, q, r, s]');
  }
  const nextArr = orders.map(clampOrder);
  const nextSig = nextArr.join('');
  const oldSig = state ? signatureOf(state) : '';
  if (state && nextSig === oldSig) return state;

  const base = createPQRSState(nextArr);
  if (!state) return base;

  const oldKind = kindOf(state);
  const newKind = kindOf(base);
  if (oldKind !== newKind) return base;

  // Preserve relative L ratio and twist on the same active partition if valid
  try {
    const oldKey = keyOf(state);
    const oldBase = createPQRSState(oldSig);
    const oldBaseAct = activate(oldBase, oldKey).state;
    const newBaseAct = activate(base, oldKey).state;
    const ratio = oldBaseAct.L > 0 ? state.L / oldBaseAct.L : 1;
    const scaledL = newBaseAct.L * ratio;
    const res = applyCardInput(newBaseAct, oldKey, { L: scaledL, tw: state.tw });
    if (isWithinBounds(res.state, base.L)) return res.state;
  } catch (err) {
    // Fall back cleanly to canonical base state
  }
  return base;
}

/** Steps the order of feature featIdx (0=P, 1=Q, 2=R, 3=S) by delta (+1 / -1), clamped to 2..9. */
export function stepOrder(state, featIdx, delta) {
  if (featIdx < 0 || featIdx > 3) throw new Error('stepOrder: featIdx must be 0..3');
  const cur = ordersOf(state);
  const next = cur.slice();
  next[featIdx] = clampOrder(cur[featIdx] + delta);
  if (next[featIdx] === cur[featIdx]) return state;
  return setOrders(state, next);
}

/** Returns the 3 partition cards in fixed order: 01|23 (PQ|RS), 02|13 (PR|QS), 03|12 (PS|QR). */
export function getCards(state) {
  const cards = cardsOf(state);
  const [nomLo, nomHi] = nominalSliderRange(state);
  return cards.map((c) => ({
    key: c.key,
    label: CARD_LABELS[c.key],
    color: PARTITION_COLORS[c.key],
    pairs: c.pairs,
    L: c.L,
    tw: c.tw,
    length: c.length,
    active: c.active,
    minimal: c.minimal,
    lRange: [Math.min(nomLo, c.L), Math.max(nomHi, c.L)],
    twRange: [-0.5, 0.5],
    seals: c.seals,
    seg: c.seg,
    ends: c.ends,
    dir: c.dir,
    onTree: c.onTree,
    id: c.id,
    index: c.index,
    perm: c.perm,
    orders: c.orders,
  }));
}

/**
 * Applies card input ({ L, tw }) to partition \`key\`:
 *  - Activates \`key\` if not active (stillness via invQ)
 *  - Enforces anti-lopsided bounds via 10-iteration binary search if global bounds are violated.
 * Returns { state, clamped, invQ, changed }.
 */
export function applyCardInput(state, key, input = {}) {
  const act = activate(state, key);
  const sAct = act.state;
  const invQ = act.invQ;
  const changed = act.changed;

  const hasL = input && input.L !== undefined && Number.isFinite(input.L);
  const hasTw = input && input.tw !== undefined && Number.isFinite(input.tw);
  if (!hasL && !hasTw) {
    return { state: sAct, clamped: false, invQ, changed };
  }

  const kind = kindOf(sAct);
  const Ldef = stateFor(signatureOf(sAct))?.L || sAct.L;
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
  if (isWithinBounds(cand, Ldef)) {
    return { state: cand, clamped, invQ, changed };
  }

  // Violates global anti-lopsided bounds: binary-search 10 iterations from sAct to target
  let lo = 0;
  let hi = 1;
  let best = sAct;
  if (!isWithinBounds(sAct, Ldef)) {
    // Fallback if starting state was somehow out of bounds: still try binary search toward cand or default
    best = cand;
  }
  for (let it = 0; it < 10; it++) {
    const mid = 0.5 * (lo + hi);
    const Lm = sAct.L + mid * (targetL - sAct.L);
    const twm = sAct.tw + mid * (targetTw - sAct.tw);
    const probe = withNumbers(sAct, { L: Lm, tw: twm }, { lRange: [effLo, effHi] });
    if (isWithinBounds(probe, Ldef)) {
      lo = mid;
      best = probe;
    } else {
      hi = mid;
    }
  }
  return { state: best, clamped: true, invQ, changed };
}

/** Reduces a 2D Euclidean lattice basis (e1, e2) via Gauss reduction so tile loops stay compact even under shear. */
function reduceBasis2D(a, b) {
  let u = [a[0], a[1]];
  let v = [b[0], b[1]];
  for (let i = 0; i < 32; i++) {
    const uu = u[0] * u[0] + u[1] * u[1];
    const vv = v[0] * v[0] + v[1] * v[1];
    if (vv < uu) { const tmp = u; u = v; v = tmp; }
    const dot = u[0] * v[0] + u[1] * v[1];
    const den = u[0] * u[0] + u[1] * u[1];
    if (den < 1e-18) break;
    const mu = Math.round(dot / den);
    if (mu === 0) break;
    v = [v[0] - mu * u[0], v[1] - mu * u[1]];
  }
  return [u, v];
}

/**
 * Returns group isometries tiling the visible Poincaré disc ('H') or Euclidean plane ('E').
 *   For 'H': [{ M, invM, g, d, flip }, ...] where M is 3x3 row-major SO(2,1).
 *   For 'E': [{ c, s, tx, ty, M, invM, rot180, d }, ...] from p2 lattice + 180-deg rotation around B.
 */
export function getTiles(state, opts = {}) {
  const kind = kindOf(state);
  if (kind === 'E') {
    const ell = state.L;
    const tw = state.tw;
    const center = opts.center || [0, 0];
    const radius = opts.radius ?? 8.0;
    const max = opts.max ?? 1200;

    // p2 lattice of pillowCentered: translations by 2*ell and (4*ell*tw, 2/ell), plus half-turn R_B(x,y)=(ell-x,-y)
    const rawE1 = [2 * ell, 0];
    const rawE2 = [4 * ell * tw, 2 / ell];
    const [b1, b2] = reduceBasis2D(rawE1, rawE2);
    const detB = b1[0] * b2[1] - b1[1] * b2[0];
    const invB = Math.abs(detB) > 1e-12
      ? (px, py) => [(b2[1] * px - b2[0] * py) / detB, (-b1[1] * px + b1[0] * py) / detB]
      : () => [0, 0];

    const sol = solidOf(state);
    let tileRad = 0;
    for (const fc of sol.faces) {
      for (const p of fc.P) tileRad = Math.max(tileRad, Math.hypot(p[0], p[1]));
    }
    const rLim = radius + tileRad + 0.5;
    const rLim2 = rLim * rLim;

    // Bounds in reduced basis coordinates for a disk of radius rLim around center and reflected center
    const len1 = Math.hypot(b1[0], b1[1]) || 1;
    const len2 = Math.hypot(b2[0], b2[1]) || 1;
    const sinAng = Math.abs(detB) / (len1 * len2) || 0.2;
    const span1 = Math.ceil(rLim / (len1 * sinAng)) + 1;
    const span2 = Math.ceil(rLim / (len2 * sinAng)) + 1;

    const [c0u, c0v] = invB(center[0], center[1]);
    const [c1u, c1v] = invB(center[0] - ell, center[1]);
    const m0 = Math.round(c0u), n0 = Math.round(c0v);
    const m1 = Math.round(c1u), n1 = Math.round(c1v);

    const out = [];
    // Identity translations
    for (let dm = -span1; dm <= span1; dm++) {
      for (let dn = -span2; dn <= span2; dn++) {
        const m = m0 + dm, n = n0 + dn;
        const tx = m * b1[0] + n * b2[0];
        const ty = m * b1[1] + n * b2[1];
        const dx = tx - center[0], dy = ty - center[1];
        const d2 = dx * dx + dy * dy;
        if (d2 <= rLim2) {
          out.push({
            c: 1, s: 0, tx, ty,
            M: [1, 0, tx, 0, 1, ty, 0, 0, 1],
            invM: [1, 0, -tx, 0, 1, -ty, 0, 0, 1],
            rot180: false,
            d: Math.sqrt(d2),
          });
        }
      }
    }
    // 180-deg rotated coset: (x, y) -> (-x + ell + vx, -y + vy)
    for (let dm = -span1; dm <= span1; dm++) {
      for (let dn = -span2; dn <= span2; dn++) {
        const m = m1 + dm, n = n1 + dn;
        const tx = ell + m * b1[0] + n * b2[0];
        const ty = m * b1[1] + n * b2[1];
        const dx = tx - center[0], dy = ty - center[1];
        const d2 = dx * dx + dy * dy;
        if (d2 <= rLim2) {
          out.push({
            c: -1, s: 0, tx, ty,
            M: [-1, 0, tx, 0, -1, ty, 0, 0, 1],
            invM: [-1, 0, tx, 0, -1, ty, 0, 0, 1],
            rot180: true,
            d: Math.sqrt(d2),
          });
        }
      }
    }
    out.sort((a, b) => a.d - b.d);
    return out.length > max ? out.slice(0, max) : out;
  }

  // Hyperbolic 'H': tilesPSU via fourConeCentered + extraSamples from solidOf(state).faces
  const { D, A } = fourConeCentered(state.orders, state.L, state.tw, {
    commas: [null, null, null, null],
    perm: state.perm,
    k: state.k,
  });
  const sol = solidOf(state);
  const extraSamples = [];
  for (const fc of sol.faces) {
    extraSamples.push(fc.P[0], fc.P[1], fc.P[2]);
    extraSamples.push(GH.norm([
      fc.P[0][0] + fc.P[1][0] + fc.P[2][0],
      fc.P[0][1] + fc.P[1][1] + fc.P[2][1],
      fc.P[0][2] + fc.P[1][2] + fc.P[2][2],
    ]));
  }
  const focus = opts.focus || [0, 0];
  const radius = opts.radius ?? 5.4;
  const max = opts.max ?? 3500;
  const ms = opts.ms ?? 1200;
  const raw = tilesPSU(D, A, { focus, radius, max, ms, extraSamples });
  return raw.map((t) => ({
    M: t.M,
    invM: invH(t.M),
    g: t.g,
    d: t.d,
    flip: t.flip,
  }));
}

export {
  PRESETS, CARD_KEYS, DEFAULT_UI, PART_HEX, PART_RGB,
  GH, GE, hypToDisc, discToHyp, centredFor, layout, triangle, stateFor,
  solidOf, kindOf, keyOf, featureName, featureLabel, featureOrder,
  cardsOf, activate, withNumbers, flip, decomposition, neighbour, isFlat,
  toHash, fromHash, pillowsOf, lengthText, twistText,
  reducedTriangulation, loopQuantity, partnerQuantity,
  invH, psuI, psuNorm, psuInv, psuMul, psuApplyDisc, psuToSO21, so21ToPSU, psuBoostX, psuRotate, discDist,
  tilesPSU, locateTilePSU, psuPow, wheelPanTransform,
  I3, mul, apply, inv, det,
};
`;

mkdirSync(__dirname, { recursive: true });
writeFileSync(tmpEntry, entrySource, 'utf8');

try {
  execFileSync('npx', ['esbuild', tmpEntry, '--bundle', '--format=esm', `--outfile=${outFile}`], {
    cwd: repoRoot,
    stdio: 'inherit',
  });
  const size = readFileSync(outFile, 'utf8').length;
  console.log(`Built ${outFile} (${(size / 1024).toFixed(1)} KB)`);
} finally {
  try { unlinkSync(tmpEntry); } catch (_) {}
}
