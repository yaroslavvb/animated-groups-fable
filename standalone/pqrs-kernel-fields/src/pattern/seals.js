// seals.js — the partition lines of the Pattern pane (the "Partition lines" box): the six seals of the three cards,
// as PQRS pillows draws them (state.js cardsOf: two arcs between cone points a card), each in its partition's colour
// (pillows' colors.js), drawn 1 css px at 75 % and HELD 0.3 OWN RADII OFF the cone points at both ends (the visual
// panel's advice, JUDGE-visual 3.6: at the pillows page's widths the web of lines buries the field and meets exactly
// on every rosette's middle). Loops are not drawn.
//
// NO POP AT A TWIN EXCHANGE. Where the cut's Twist passes the value at which an inactive card's loop and its twin are
// equally long (Twist 0, and +-1/2, on the natural triangle), the card's loop gives way to the twin (state.js), and
// pillows' seals jump there to other arcs. Here a card's seals and its twin's are cross-faded by their loops'
// relative difference in length g: the twin is drawn at w = (1 - g / FADE) / 2 of the seals' alpha and the card's own
// at 1 - w, for g < FADE; beyond it the card's own alone. At the tie both are at one half, so the exchange swaps two
// lines of (nearly) equal weight: nothing jumps (the visual panel's suggestion, JUDGE-visual 3.6, "not built" there).
// The cut's own loop is cross-faded with its twin the same way (so a press, which makes a card the cut, changes no
// line): its twin's seals come from flips.js swap 'cut', carried back by its invQ. An inactive card's twin's seals are
// chain points of the cut (flips.js loopOf with the triangle's index moved, as flips.js swap does):
// the twin of 'lo' (loop k -> k + 2) runs round [Y(k+2), X(0)] and [X(1), Y(k+3)]; of 'hi' (loop k + 1 -> k - 1) round
// [X(1), Y(k)] and [X(0), Y(k-1)] (test/pattern-seals.test.js checks them against flips.js swap).
//
//   ownRadius(kind, n, area)   cosh r = 1 + n A / 8 pi (2222: r = sqrt(n A / 4 pi)): the radius of a disc round a
//                              cone point of order n holding a quarter of the orbifold's area A
//   orbifoldArea(kind, orders) 2 pi (2 - sum 1/n) on H; 2 on the plane (the engine's 2222 has area 2 whatever L)
//   sealLines(state, model)    the pane's model.lines for the six seals: [{ a, b, color, width, alpha, steps, role, part }]
import { CARD_KEYS } from '../../../pqrs-pillows/src/state.js';
import { triangle, layout, swap } from '../../../pqrs-pillows/src/flips.js';
import { cardsOf } from '../../../pqrs-pillows/src/state.js';
import { apply } from '../../../classification-of-surfaces/src/sym/geom.js';
import { PART_RGB } from '../../../pqrs-pillows/src/colors.js';
import { featureClasses, nearestCopy, dist } from './copies.js';

export const SEAL = Object.freeze({ width: 1, alpha: 0.75, hold: 0.3, fade: 0.12 });

export function orbifoldArea(kind, orders) {
  if (kind === 'E') return 2;
  return 2 * Math.PI * (2 - orders.reduce((s, n) => s + 1 / n, 0));
}
export function ownRadius(kind, n, area) {
  return kind === 'E' ? Math.sqrt((n * area) / (4 * Math.PI)) : Math.acosh(1 + (n * area) / (8 * Math.PI));
}

/** The point at distance s from a toward b along the straight line (H: the geodesic; exact). */
export function along(kind, a, b, s) {
  const l = dist(kind, a, b);
  if (!(l > 0)) return a.slice();
  if (kind === 'E') { const t = s / l; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 1]; }
  const sh = Math.sinh(l), wa = Math.sinh(l - s) / sh, wb = Math.sinh(s) / sh;
  return [wa * a[0] + wb * b[0], wa * a[1] + wb * b[1], wa * a[2] + wb * b[2]];
}

/** The order of the cone point at the model point p (a seal's end): the class of the tile corner it lies on. */
function orderAt(model, p) {
  const { A } = model;
  let best = null;
  for (const c of A.classes) {
    if (!(c.n > 1)) continue;
    const q = nearestCopy(model, c.id, p);
    if (q && (!best || q.d < best.d)) best = { d: q.d, n: c.n };
  }
  if (!best || best.d > 1e-6) throw new Error(`seals: a seal's end is no cone point (${best && best.d})`);
  return best.n;
}

/** A loop's length from its X (H: cosh of half the length; 2222: the Length itself, flips.js relation). */
const lengthOfX = (kind, X) => (kind === 'E' ? X : 2 * Math.acosh(Math.max(1, X)));

/**
 * Per card, in the cards' fixed order: its own seals and, near a twin exchange, its twin's, with their weights.
 * [{ key, part, id, seals: [[p, q], [p, q]], twin: null | [[p, q], [p, q]], w (the twin's weight 0 .. 1/2), gap }]
 */
export function sealSets(state, { fade = SEAL.fade } = {}) {
  const tr = triangle(state), kind = tr.kind, k = tr.k;
  let lay = null;
  return CARD_KEYS.map((key) => {
    const lp = tr.loops.find((l) => l.key === key);
    if (!lp) throw new Error(`seals: the triangle has no loop for ${key}`);
    const out = { key, part: CARD_KEYS.indexOf(key), id: lp.id, seals: lp.seals, twin: null, w: 0, gap: Infinity };
    if (!(fade > 0) || !Number.isFinite(lp.partner)) return out;
    const len = lengthOfX(kind, lp.X), len2 = lengthOfX(kind, lp.partner);
    out.gap = Math.abs(len2 - len) / Math.max(1e-12, len);
    if (out.gap >= fade) return out;
    if (lp.id === 'cut') {
      // the cut's own twin (a press on a card at its tie makes that card the cut, still at the tie): flips.js swap
      // 'cut' gives the state in which the twin is the cut; its seals are carried back into this state's frame
      const r = swap(state, 'cut'), tc = cardsOf(r.state).find((c) => c.key === key);
      if (!tc) return out;
      out.twin = tc.seals.map(([p, q]) => [apply(r.invQ, p), apply(r.invQ, q)]);
    } else {
      lay = lay || layout(state);
      const { X, Y } = lay;
      out.twin = lp.id === 'lo' ? [[Y(k + 2), X(0)], [X(1), Y(k + 3)]] : [[X(1), Y(k)], [X(0), Y(k - 1)]];
    }
    out.w = 0.5 * (1 - out.gap / fade);
    return out;
  });
}

/** The six seals (and, near a twin exchange, their twins, cross-faded), held off the cone points, as the pane's lines. */
export function sealLines(state, model, style = SEAL) {
  const kind = model.D.G.kind, area = orbifoldArea(kind, state.orders), out = [];
  featureClasses(state, model);                 // (throws if the model is not this state's)
  let sets = [];
  try { sets = sealSets(state, style); } catch (err) { sets = []; }
  const add = (pairs, part, alpha, twin) => {
    for (const [p, q] of pairs) {
      const np = kind === 'E' ? 2 : orderAt(model, p), nq = kind === 'E' ? 2 : orderAt(model, q);
      const hp = style.hold * ownRadius(kind, np, area), hq = style.hold * ownRadius(kind, nq, area), l = dist(kind, p, q);
      if (!(l > hp + hq + 1e-9) || !(alpha > 0.002)) continue;      // (a seal no longer than the two holds: nothing to draw)
      out.push({ a: along(kind, p, q, hp), b: along(kind, q, p, hq), color: PART_RGB[part], width: style.width, alpha, steps: 6, role: 'seal', part, ends: [np, nq], twin });
    }
  };
  for (const s of sets) {
    add(s.seals, s.part, style.alpha * (1 - s.w), false);
    if (s.twin) add(s.twin, s.part, style.alpha * s.w, true);
  }
  return out;
}
