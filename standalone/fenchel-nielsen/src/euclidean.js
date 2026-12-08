// euclidean.js — the 16 remaining Euclidean wallpaper groups (all except 2222, which stays in flat.js)
// and all 7 Euclidean frieze groups, at exact fixed orbifold area AREA = 2 (wallpapers) or period L = 2 (friezes).
// And the rosettes (Sat 5 Dec 2026): the groups that keep one point of the plane, n• (n turns about it) and ∗n• (the
// same with n mirrors through it); `•` alone is the plane with no symmetry, `∗•` the plane with one mirror. A rosette
// has no translation: its "cell" is one square of side ROSETTE_CELL with the kept point in its middle, the only cell
// there is (latticeRange gives that one), and the plane beyond it holds nothing. Its key ends in a dot: '5.', '*5.'.
//
// Pure math module (no DOM, no circular imports). All points are homogeneous [x, y, 1] and all motions are
// 3 x 3 flat row-major Euclidean isometries [a, b, tx, c, d, ty, 0, 0, 1] (det = +1 or -1), matching flat.js / disc.js.
//
// Contract B exports:
//   EUCLID_WALLPAPERS, EUCLID_FRIEZES, AREA, AXIS_KEEP, BAND,
//   euclidKey, defaultEuclid, modelOfEuclid, featuresEuclid, cutsEuclid, piecesEuclid,
//   setLengthEuclid, setTwistEuclid, rangeEuclid, panEuclid, fenceEuclid, recentreEuclid,
//   sceneEuclid, collarsEuclid, commasEuclid, weaveEuclid, linesWeaveEuclid, rippleStepEuclid,
//   pickEuclid, encodeEuclid, decodeEuclid, viewTokenEuclid, applyViewEuclid

import { mul, apply } from './hyp.js';
import { AREA, move, invMove, FLAT_LEN_MIN, FLAT_LEN_MAX, wrapTwFlat } from './flat.js';
import { figureOn, kaleidoOn, isMotif } from './motifs.js';

export { AREA };
export const EUCLID_WALLPAPERS = [
  'o', '**', '*x', 'xx', '22*', '22x', '*2222', '2*22',
  '*632', '632', '*442', '442', '4*2', '*333', '333', '3*3',
];
export const EUCLID_FRIEZES = ['ii', 'ix', 'i*', '*ii', '22i', '2*i', '*22i'];
export const FRIEZE_PERIOD = 2;
export const AXIS_KEEP = 0.3;
export const BAND = 1.05;
/**
 * A rosette's square: its side (the fluid of a rosette lives on this square, the kept point in its middle, and runs
 * out before the square's edge; fluid-domain.js), and how far from the middle of the picture the kept point may be
 * slid, as a part of the picture's half-height or half-width (it stays in sight: there is nothing else to see).
 */
export const ROSETTE_CELL = 6.4;
/**
 * How much of a rosette's plane the page holds: what lies within this of the kept point (the plane's own measure).
 * It is where the ink of a rosette's fluid begins to thin (fluid-domain.js, ROSETTE_FADE): the fluid is a round pool,
 * as it must be for the group to turn it about its middle. As the plain plane (•) opens, nothing of the pool's end is
 * to be seen: the picture's corners stand this far from its middle at zoom 1, whatever the picture's shape (disc.js,
 * setCover). (So did every rosette open from Sat 5 Dec to Mon 7 Dec 2026; one kept by its point opens whole since:
 * ROSETTE_WHOLE, below.)
 * His note of Sat 5 Dec 2026, 17:03: "For the rosette view, the dot should just be an infinite Euclidean plane, not a
 * circle. Actually, maybe the other rosettes also don't need to be circles. They could be extended to be infinite
 * planes". Until then a square picture showed 2.5 to each side and 3.54 to its corners, and the pool, 3 in radius
 * and thinning from 1.76, lay in it as a disc; the point could be moved to 0.8 of the picture's half-width.
 */
export const ROSETTE_VIEW = 2.88;
/**
 * A rosette kept by its point that has a fluid (rosetteWhole, below) opens with all of it in the picture.
 * His note of Mon 7 Dec 2026, 21:30: "for the star six dot, the default view is too zoomed in. It should really show
 * the whole rosette by default" (he had zoomed ∗6• out to 0.65, where its pool just fitted the picture's height). The
 * pool is round about the point and ends ROSETTE_RIM of the way to the side of its square (fluid-domain.js), so at
 * zoom 1 the picture's NEARER side stands the square's half side from the point: all of the pool is in the picture
 * with a little room, whatever the picture's shape (disc.js, setWhole; flatFit, below). Beyond the pool nothing is
 * painted: the rosette is a round flower on the page's ground again, which the note of Sat 5 Dec had taken away for a
 * plane to the picture's corners. A zoom in (1.57 on a square picture) gives that plane back. The plain plane (•) has
 * no point to be whole about, and a rosette beyond the fluid (its commas only) no pool: they open as before.
 */
export const ROSETTE_WHOLE = 0.5 * ROSETTE_CELL;
/**
 * A flat pattern's pixels to a unit of its plane at zoom 1, in a picture of W by H px (disc.js):
 *   whole > 0   the picture's nearer side stands `whole` units from its middle (a rosette kept by its point);
 *   cover > 0   the picture's corners stand `cover` units from its middle (the plain plane: a plane to its corners);
 *   neither     2.35 units in the disc's radius, which is 0.94 of the nearer half side (so 2.5 to the nearer side),
 *               times cellScale (<= 1, for a wallpaper whose torus is wider than 2222's): every other flat pattern.
 * `disc`: the disc's radius in px, where the caller holds it already.
 */
export function flatFit(W, H, { whole = 0, cover = 0, cellScale = 1, disc = Math.max(10, (0.94 * Math.min(W, H)) / 2) } = {}) {
  if (whole > 0) return (0.5 * Math.min(W, H)) / whole;
  if (cover > 0) return (0.5 * Math.hypot(W, H)) / cover;
  return (disc / 2.35) * cellScale;
}
/**
 * The leash of the plain plane (•): how far the middle of its picture may stand from the point its picture is laid
 * about, at every zoom. It is short of where the ink thins, so the middle of the picture is never off the pool.
 * Until his note of Sun 6 Dec 2026, 16:00, every rosette went on this leash; the others are now kept by their
 * point (rosetteLocked, below), and the leash is the plain plane's alone.
 * His note of Sun 6 Dec 2026, 12:46: "I'm looking at rosette visualizations, and still I can't zoom out and I can't
 * drag it around. I think I can zoom in. Wait. I just dragged it. ... something's wrong with functionality". From
 * his note of 22:39 the day before ("it should basically fix location in the center, but I should be able to zoom out
 * and move around. It's just tied to stay in the center, but I can zoom out and return") the picture was held with
 * all of it inside the plane above: at zoom 1 that left no room, so one finger moved nothing until the picture was
 * zoomed in, and it could not be zoomed out at all (I had read his "zoom out" as zooming in). Now a finger slides it
 * at every zoom, as far as the leash; it is zoomed out to ROSETTE_ZOOM_MIN, where the pool's end is seen; and no
 * zoom moves it.
 */
export const ROSETTE_REACH = 0.8 * ROSETTE_VIEW;
/**
 * Is this rosette kept by its point? Every rosette is, but the plain plane (•), which has no point of its own.
 * His note of Sun 6 Dec 2026, 16:00, of the leash made that morning: "The rosette, uh, navigation improved, but I
 * still want to keep the center in the center. So navigation gestures should work, but, uh, still have a rigid
 * locking in the center, but we can rotate around that point still". (And the day before, 17:19: "The rosette
 * views, except for the dot, the center should stay in the center, so it shouldn't allow me to move the center".)
 * So the point stands in the middle of the picture for good, and whatever the hand does to the picture is made of
 * the two motions that leave it there: a turn about it and a zoom about it (rosetteTurn, rosetteShare; the page's
 * movePattern, turnPattern and zoomPattern).
 */
export const rosetteLocked = (key) => { const ro = rosetteOfKey(key); return !!ro && (ro.n > 1 || ro.mirror); };
/**
 * The turn a hand makes of a picture that is kept by a point, where it would have slid another picture.
 * (hx, hy): where the hand now is, from the kept point; (dx, dy): how far it has just gone; r: half of how far two
 * fingers are apart, 0 for one finger, a mouse or a wheel. All in one measure, y up; the answer in radians,
 * counter-clockwise.
 * It is the turn about the point that fits the fingers' own moves best (least squares over the fingers: the sum of
 * their moves across the line to the point, over the sum of their squared distances from it; the turn of two
 * fingers about each other is the rest of that fit, rosetteShare). For one finger that is the angle it has gone
 * round the point as seen from the point, to the hair and for a move of any length: what is under the finger stays
 * on the line from the point to the finger, and a finger that comes back to where it was, without going round the
 * point, leaves the picture as it was. For two that slide side by side it is a little less than the point between
 * them goes round.
 * grip: nearer the point than this, the hand turns the picture as if it were this far out. A finger on the point
 * itself has no way round it, and one a hair beside it would spin the picture.
 */
export function rosetteTurn(hx, hy, dx, dy, r = 0, grip = 0) {
  if (!Number.isFinite(hx + hy + dx + dy + r + grip)) return 0;
  const mx = hx - dx / 2, my = hy - dy / 2;                                // (where the hand was half-way through this move)
  // (the tangent of half the turn is the cross product over den. For one finger out of the grip, that went from A
  // to B: D - q is A·B and the root is |A||B|, so the turn is the angle between A and B, exactly. For a small move
  // den is twice D, and the turn is the cross product over D: the fit. Half the turn is under a quarter turn
  // whatever the move, so no stroke turns the picture half-way round)
  const D = Math.max(mx * mx + my * my + r * r, grip * grip), q = (dx * dx + dy * dy) / 4, along = mx * dx + my * dy;
  const den = D - q + Math.sqrt(Math.max(0, (D + q) * (D + q) - along * along));
  if (!(den > 0)) return 0;
  return 2 * Math.atan((mx * dy - my * dx) / den);
}
/**
 * The share of the turn of two fingers about each other that a picture kept by a point makes about that point:
 * the fingers' half-distance squared over that and the squared distance of the place between them from the point.
 * All of it where they stand about the point; little where they turn about each other far off it, where a turn
 * about the point would carry them round it and they have not gone. One finger, a trackpad's twist, a key (r = 0):
 * all of it.
 */
export function rosetteShare(hx, hy, r = 0) {
  if (!(r > 0) || !Number.isFinite(hx + hy)) return 1;
  return (r * r) / (hx * hx + hy * hy + r * r);
}
/**
 * How far out a rosette's picture may be zoomed: to half size. The plain plane's pool is then all in a square picture,
 * with room round it; a rosette kept by its point has all of its pool in the picture at zoom 1 already (ROSETTE_WHOLE),
 * and at half size it is half as large.
 */
export const ROSETTE_ZOOM_MIN = 0.5;
/**
 * Where a rosette's point may stand in its picture (the plane's measure; the picture's middle is 0): the place
 * nearest to (px, py) that is no further than R from the middle. Inside, it is left where it is.
 */
export function rosetteHold(px, py, R = ROSETTE_REACH) {
  const far = Math.hypot(px, py);
  if (!(far > R + 1e-9)) return [px, py];                                  // (a hair of slack: where it puts the point, it is at rest)
  return [(px * R) / far, (py * R) / far];
}
/** The fluid carries this many symmetries at most (fluid-domain.js): n• up to 12•, ∗n• up to ∗6•. Beyond, a rosette has its commas only. */
export const ROSETTE_FLUID_MAX = 12;

const TAU = 2 * Math.PI;
const SQRT2 = Math.SQRT2;
const SQRT3 = Math.sqrt(3);
const OVERLAP = 1.08;
const OWN = 0.84;
const RIB_WIDE = 0.075;
const RIB_THIN = 0.011;
const RING_N = 72;
const BAND_N = 64;
const ROUND = 0.192;
const SOFT = 0.0765;
const RMAX = 5;

const COLORS = [
  '#0072B2', '#D55E00', '#009E73', '#882E72', '#E69F00', '#56B4E9', '#CC79A7', '#8C6D1F',
  '#332288', '#117733', '#44AA99', '#88CCEE', '#DDCC77', '#CC6677', '#AA4499', '#6699CC',
];
const PARTS = ['#0072B2', '#D55E00', '#882E72', '#009E73', '#E69F00', '#56B4E9', '#CC79A7', '#8C6D1F'];
const SUB = '₀₁₂₃₄₅₆₇₈₉';

const WP_SET = new Set(EUCLID_WALLPAPERS);
const FZ_SET = new Set(EUCLID_FRIEZES);

/** A rosette's key ('5.', '*5.', '.', '*.', '12.') read: { n, mirror }, or null where the key is no rosette's. */
export function rosetteOfKey(key) {
  const m = /^(\*)?(\d{0,2})\.$/.exec(String(key || ''));
  if (!m) return null;
  const n = m[2] ? Number(m[2]) : 1;
  return n >= 1 ? { n, mirror: !!m[1] } : null;
}
const rosetteKey = (n, mirror) => (mirror ? '*' : '') + (n > 1 ? String(n) : '') + '.';
/** Can the fluid run on the rosette of this key (the Fluid print and the Jets)? */
export const rosetteStreams = (key) => { const ro = rosetteOfKey(key); return !!ro && (ro.mirror ? 2 : 1) * ro.n <= ROSETTE_FLUID_MAX; };
/** Does this rosette open whole (ROSETTE_WHOLE)? One kept by its point that has a fluid: there is a pool, and a middle to it. */
export const rosetteWhole = (key) => rosetteLocked(key) && rosetteStreams(key);

// Exact metadata per wallpaper/frieze key: default length, slider range, moduli dimension.
const META = {
  // 2D wallpaper
  o:      { dim: 2, len0: SQRT2, lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: true,  iuc: 'p1',   pg: 1 },
  // 7 x 1D wallpapers
  '**':   { dim: 1, len0: 2,     lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'pm',   pg: 2 },
  '*x':   { dim: 1, len0: 2,     lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'cm',   pg: 2 },
  xx:     { dim: 1, len0: 2,     lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'pg',   pg: 2 },
  '22*':  { dim: 1, len0: 2,     lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'pmg',  pg: 4 },
  '22x':  { dim: 1, len0: 2,     lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'pgg',  pg: 4 },
  '*2222':{ dim: 1, len0: SQRT2, lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'pmm',  pg: 4 },
  '2*22': { dim: 1, len0: 2,     lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'cmm',  pg: 4 },
  // 8 x 0D rigid wallpapers
  '*632': { dim: 0, len0: 2,     lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'p6m',  pg: 12 },
  '632':  { dim: 0, len0: 2,     lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'p6',   pg: 6 },
  '*442': { dim: 0, len0: 2,     lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'p4m',  pg: 8 },
  '442':  { dim: 0, len0: 2,     lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'p4',   pg: 4 },
  '4*2':  { dim: 0, len0: 2,     lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'p4g',  pg: 8 },
  '*333': { dim: 0, len0: 2,     lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'p3m1', pg: 6 },
  '333':  { dim: 0, len0: 2,     lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'p3',   pg: 3 },
  '3*3':  { dim: 0, len0: 2,     lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'p31m', pg: 6 },
  // 7 x Euclidean friezes (0D up to scale, fixed period L = 2)
  ii:     { dim: 0, len0: FRIEZE_PERIOD, lo: FRIEZE_PERIOD, hi: FRIEZE_PERIOD, hasTwist: false, iuc: 'p1',   frieze: true },
  ix:     { dim: 0, len0: FRIEZE_PERIOD, lo: FRIEZE_PERIOD, hi: FRIEZE_PERIOD, hasTwist: false, iuc: 'p11g', frieze: true },
  'i*':   { dim: 0, len0: FRIEZE_PERIOD, lo: FRIEZE_PERIOD, hi: FRIEZE_PERIOD, hasTwist: false, iuc: 'p1m1', frieze: true },
  '*ii':  { dim: 0, len0: FRIEZE_PERIOD, lo: FRIEZE_PERIOD, hi: FRIEZE_PERIOD, hasTwist: false, iuc: 'pm11', frieze: true },
  '22i':  { dim: 0, len0: FRIEZE_PERIOD, lo: FRIEZE_PERIOD, hi: FRIEZE_PERIOD, hasTwist: false, iuc: 'p112', frieze: true },
  '2*i':  { dim: 0, len0: FRIEZE_PERIOD, lo: FRIEZE_PERIOD, hi: FRIEZE_PERIOD, hasTwist: false, iuc: 'p2mg', frieze: true },
  '*22i': { dim: 0, len0: FRIEZE_PERIOD, lo: FRIEZE_PERIOD, hi: FRIEZE_PERIOD, hasTwist: false, iuc: 'p2mm', frieze: true },
};

const ROSETTE_META = { dim: 0, len0: ROSETTE_CELL, lo: ROSETTE_CELL, hi: ROSETTE_CELL, hasTwist: false, rosette: true };
/** The metadata of a key: the table's, or a rosette's (rigid: nothing of it can be varied, its scale least of all). */
function metaOf(key) {
  if (META[key]) return META[key];
  const ro = rosetteOfKey(key);
  return ro ? { ...ROSETTE_META, iuc: (ro.mirror ? 'D' : 'C') + ro.n, pg: ro.mirror ? 2 * ro.n : ro.n } : undefined;
}

function ribOf(room, overlap = OVERLAP, own = OWN) {
  if (!room) return RIB_WIDE;
  const gap = Math.min(2 * (overlap - 1) * room.oth, 2 * (1 - own) * room.own);
  return Math.max(RIB_THIN, Math.min(RIB_WIDE, 0.5 * gap));
}

function frameE(x, y, ang = 0, flip = false) {
  const c = Math.cos(ang), s = Math.sin(ang);
  return flip ? [c, s, x, s, -c, y, 0, 0, 1] : [c, -s, x, s, c, y, 0, 0, 1];
}

function invE(M) {
  // Exact inverse for any 2D Euclidean isometry (det = +1 or -1)
  const a = M[0], b = M[1], tx = M[2], c = M[3], d = M[4], ty = M[5];
  return [a, c, -(a * tx + c * ty), b, d, -(b * tx + d * ty), 0, 0, 1];
}

const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) { [a, b] = [b, a % b]; } return a; };

// ---------------------------------------------------------------------------------------------------------------
// Classification: euclidKey(sig)

function normalizeSig(sig) {
  if (!sig) return null;
  if (typeof sig === 'string') {
    // (a rosette: what stands at its point, and a dot or a bullet at the very end)
    const rm = /^([*∗＊⋆✱⁎sS])?\s*(?:([1-9])|\((\d{1,2})\)|\.(\d{1,2}))?\s*[.•∙●·]$/.exec(sig.trim());
    if (rm) {
      const n = rm[2] ? Number(rm[2]) : rm[3] ? Number(rm[3]) : rm[4] ? Number(rm[4]) : 1;
      return n >= 1 ? { directKey: rosetteKey(n, !!rm[1]) } : null;
    }
    const s = sig.trim()
      .replace(/[\s,.·;]/g, '')
      .replace(/[∗＊⋆✱⁎]/g, '*')
      .replace(/[×✕✖X]/g, 'x')
      .replace(/[○◦∘◯O]/g, 'o')
      .replace(/infinity|inf/gi, '∞')
      .replace(/[iI]/g, '∞');
    if (s === '2222') return null;
    if (WP_SET.has(s)) return { directKey: s };
    const asF = s.replace(/∞/g, 'i');
    if (FZ_SET.has(asF)) return { directKey: asF };
    // Parse simple Conway string
    if (/[fF|]/.test(s) || s === '1' || !s) return null;
    const parts = s.split('*');
    const head = parts[0];
    const tails = parts.slice(1);
    const handles = (head.match(/o/g) || []).length + tails.reduce((n, t) => n + (t.match(/o/g) || []).length, 0);
    const cross = (head.match(/x/g) || []).length + tails.reduce((n, t) => n + (t.match(/x/g) || []).length, 0);
    const readOrds = (str) => [...str.replace(/[ox]/g, '')].map((ch) => (ch === '∞' ? Infinity : Number(ch)));
    const orders = readOrds(head);
    const mirrors = tails.map(readOrds);
    if (orders.some((p) => !(p === Infinity || (Number.isInteger(p) && p >= 2)))) return null;
    if (mirrors.some((m) => m.some((p) => !(p === Infinity || (Number.isInteger(p) && p >= 2))))) return null;
    return { orders, handles, mirrors, cross, funnels: 0, halfFunnels: 0 };
  }
  if (sig.rosette) {
    const mirror = (sig.mirrors || []).length > 0;
    const n = mirror ? ((sig.mirrors[0] || [])[0] || 1) : ((sig.orders || [])[0] || 1);
    return Number.isInteger(n) && n >= 1 && n <= 99 ? { directKey: rosetteKey(n, mirror) } : null;
  }
  return {
    orders: (sig.orders || sig.cones || []).slice(),
    handles: sig.handles || sig.o || 0,
    mirrors: (sig.mirrors || sig.stars || []).map((m) => m.slice()),
    cross: sig.cross || sig.x || 0,
    funnels: sig.funnels || 0,
    halfFunnels: sig.halfFunnels || 0,
    trivial: !!sig.trivial,
    frieze: sig.frieze || null,
  };
}

/**
 * Identify which of the 16 Euclidean wallpapers (excluding 2222) or 7 Euclidean friezes `sig` is, or null.
 * Returns null for 2222 (handled by flat.js), hyperbolic, spherical, and bad orbifolds.
 */
export function euclidKey(sig) {
  const s = normalizeSig(sig);
  if (!s) return null;
  if (s.directKey) return s.directKey;
  if (s.trivial || s.funnels > 0 || s.halfFunnels > 0) return null;
  const { orders, handles, mirrors, cross } = s;
  const hasInf = orders.includes(Infinity) || mirrors.some((m) => m.includes(Infinity));

  if (hasInf) {
    if (handles > 0) return null;
    const ordDesc = orders.slice().sort((a, b) => (a === b ? 0 : a === Infinity ? 1 : b === Infinity ? -1 : a - b));
    if (mirrors.length === 0) {
      if (cross === 0 && ordDesc.length === 2 && ordDesc[0] === Infinity && ordDesc[1] === Infinity) return 'ii';
      if (cross === 1 && ordDesc.length === 1 && ordDesc[0] === Infinity) return 'ix';
      if (cross === 0 && ordDesc.length === 3 && ordDesc[0] === 2 && ordDesc[1] === 2 && ordDesc[2] === Infinity) return '22i';
      return null;
    }
    if (mirrors.length === 1 && cross === 0) {
      const m = mirrors[0].slice().sort((a, b) => (a === b ? 0 : a === Infinity ? 1 : b === Infinity ? -1 : a - b));
      if (ordDesc.length === 1 && ordDesc[0] === Infinity && m.length === 0) return 'i*';
      if (ordDesc.length === 0 && m.length === 2 && m[0] === Infinity && m[1] === Infinity) return '*ii';
      if (ordDesc.length === 1 && ordDesc[0] === 2 && m.length === 1 && m[0] === Infinity) return '2*i';
      if (ordDesc.length === 0 && m.length === 3 && m[0] === 2 && m[1] === 2 && m[2] === Infinity) return '*22i';
    }
    return null;
  }

  // Wallpapers (no Infinity)
  if (handles === 1 && orders.length === 0 && mirrors.length === 0 && cross === 0) return 'o';
  if (handles > 0) return null;

  const cones = orders.slice().sort((a, b) => b - a);
  const stars = mirrors.map((m) => m.slice().sort((a, b) => b - a));
  const cKey = cones.join(',');

  if (mirrors.length === 0) {
    if (cross === 2 && cones.length === 0) return 'xx';
    if (cross === 1 && cKey === '2,2') return '22x';
    if (cross === 0) {
      if (cKey === '2,2,2,2') return null; // stays in flat.js
      if (cKey === '6,3,2') return '632';
      if (cKey === '4,4,2') return '442';
      if (cKey === '3,3,3') return '333';
    }
    return null;
  }

  if (mirrors.length === 2 && cross === 0 && cones.length === 0 && stars[0].length === 0 && stars[1].length === 0) {
    return '**';
  }

  if (mirrors.length === 1) {
    const mKey = stars[0].join(',');
    if (cross === 1 && cones.length === 0 && mKey === '') return '*x';
    if (cross > 0) return null;
    if (cKey === '2,2' && mKey === '') return '22*';
    if (cones.length === 0) {
      if (mKey === '2,2,2,2') return '*2222';
      if (mKey === '6,3,2') return '*632';
      if (mKey === '4,4,2') return '*442';
      if (mKey === '3,3,3') return '*333';
    }
    if (cKey === '2' && mKey === '2,2') return '2*22';
    if (cKey === '4' && mKey === '2') return '4*2';
    if (cKey === '3' && mKey === '3') return '3*3';
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
// Exact geometric realizations (AREA = 2 for all 16 wallpapers; period L = 2 for all 7 friezes)

function featList(defs) {
  return defs.map((d, i) => ({
    i,
    key: d.key,
    end: d.end,
    kind: d.kind,
    ...(d.order !== undefined ? { order: d.order } : {}),
    ...(d.o !== undefined ? { o: d.o } : {}),
    ...(d.cut !== undefined ? { cut: d.cut } : {}),
    name: d.name,
    color: COLORS[i % COLORS.length],
    siteKind: d.siteKind,
    // (an open end that a mirror runs out to: it is a stretch of that mirror's rim, not a rim of its own. And a
    // rosette's far end. zipword.js reads both: his note of Sat 5 Dec 2026, 22:54)
    ...(d.onMirror ? { onMirror: true } : {}),
    ...(d.rosette ? { rosette: true } : {}),
  }));
}

/**
 * Compute exact Euclidean geometry for state `st`:
 *   lattice: { v1, v2, det, area, pgOrder } (v2 is null for friezes)
 *   features: feature descriptors
 *   pointSites: [{ f, x, y, ang, flip, corner, port, order }] in one primitive cell
 *   bandSites: [{ f, x, y, ang, flip, span, bounded, kind }] in one primitive cell
 *   mirrorLines: [{ x, y, tx, ty, bounded?, yMin?, yMax?, c? }] in one primitive cell
 *   glideLines: [{ x, y, tx, ty, c? }] in one primitive cell
 *   waistLines: [{ x, y, tx, ty, c }] in one primitive cell
 *   openLines: [{ x, y, tx, ty, side }] (frieze open-end guide lines y = +-L/2)
 *   tileFrames: [{ M, flip }] (point-group / cell tiles in one primitive cell, for commas & checks)
 *   center: [cx, cy] default view center in model coordinates
 */
export function modelOfEuclid(st) {
  const key = st.key;
  const L = st.len;
  const tw = st.tw || 0;
  const meta = metaOf(key);
  const frieze = !!meta.frieze;
  const rosette = meta.rosette ? rosetteOfKey(key) : null;

  let v1 = null, v2 = null, pgOrder = meta.pg || 1;
  let features = [], pointSites = [], bandSites = [], mirrorLines = [], glideLines = [], waistLines = [], openLines = [];
  let center = [0, 0];

  if (key === 'o') {
    const h = AREA / L, s = tw * L;
    v1 = [L, 0]; v2 = [s, h];
    features = featList([
      { key: 'c1-', end: { c: 1, s: 0 }, kind: 'port', o: 0, cut: 1, name: 'o⁻', siteKind: 'point' },
      { key: 'c1+', end: { c: 1, s: 1 }, kind: 'port', o: 0, cut: 1, name: 'o⁺', siteKind: 'none' },
    ]);
    pointSites = [{ f: 0, x: 0, y: 0, ang: 0, flip: false, corner: false, port: true, order: 0 }];
    waistLines = [{ x: 0, y: 0.5 * h, tx: 1, ty: 0, c: 1 }];
    center = [0, 0];
  } else if (key === '**') {
    const h = AREA / L;
    v1 = [L, 0]; v2 = [0, 2 * h];
    features = featList([
      { key: 'c1', end: { c: 1 }, kind: 'mirror', cut: 1, name: '∗₁', siteKind: 'band' },
      { key: 'c2', end: { c: 2 }, kind: 'mirror', cut: 1, name: '∗₂', siteKind: 'band' },
    ]);
    bandSites = [
      { f: 0, x: 0, y: 0, ang: 0, flip: false, span: L, bounded: false, kind: 'mirror' },
      { f: 0, x: 0, y: 0, ang: 0, flip: true,  span: L, bounded: false, kind: 'mirror' },
      { f: 1, x: 0, y: h, ang: 0, flip: false, span: L, bounded: false, kind: 'mirror' },
      { f: 1, x: 0, y: h, ang: 0, flip: true,  span: L, bounded: false, kind: 'mirror' },
    ];
    mirrorLines = [
      { x: 0, y: 0, tx: 1, ty: 0, c: 1 },
      { x: 0, y: h, tx: 1, ty: 0, c: 2 },
    ];
    center = [0.5 * L, 0.5 * h];
  } else if (key === '*x') {
    const h = AREA / L;
    v1 = [L, 0]; v2 = [0.5 * L, 2 * h];
    features = featList([
      { key: 'c1', end: { c: 1 }, kind: 'mirror', cut: 1, name: '∗', siteKind: 'band' },
      { key: 'c2', end: { c: 2 }, kind: 'cross',  cut: 1, name: '×', siteKind: 'band' },
    ]);
    bandSites = [
      { f: 0, x: 0,       y: 0, ang: 0, flip: false, span: L, bounded: false, kind: 'mirror' },
      { f: 0, x: 0,       y: 0, ang: 0, flip: true,  span: L, bounded: false, kind: 'mirror' },
      { f: 1, x: 0,       y: h, ang: 0, flip: false, span: L, bounded: false, kind: 'cross' },
      { f: 1, x: 0.5 * L, y: h, ang: 0, flip: true,  span: L, bounded: false, kind: 'cross' },
    ];
    mirrorLines = [{ x: 0, y: 0, tx: 1, ty: 0, c: 1 }];
    glideLines  = [{ x: 0, y: h, tx: 1, ty: 0, c: 2 }];
    center = [0.25 * L, 0.5 * h];
  } else if (key === 'xx') {
    const h = AREA / L;
    v1 = [L, 0]; v2 = [0, 2 * h];
    features = featList([
      { key: 'c1', end: { c: 1 }, kind: 'cross', cut: 1, name: '×₁', siteKind: 'band' },
      { key: 'c2', end: { c: 2 }, kind: 'cross', cut: 1, name: '×₂', siteKind: 'band' },
    ]);
    bandSites = [
      { f: 0, x: 0,       y: 0, ang: 0, flip: false, span: L, bounded: false, kind: 'cross' },
      { f: 0, x: 0.5 * L, y: 0, ang: 0, flip: true,  span: L, bounded: false, kind: 'cross' },
      { f: 1, x: 0,       y: h, ang: 0, flip: false, span: L, bounded: false, kind: 'cross' },
      { f: 1, x: 0.5 * L, y: h, ang: 0, flip: true,  span: L, bounded: false, kind: 'cross' },
    ];
    glideLines = [
      { x: 0, y: 0, tx: 1, ty: 0, c: 1 },
      { x: 0, y: h, tx: 1, ty: 0, c: 2 },
    ];
    center = [0.5 * L, 0.5 * h];
  } else if (key === '22*') {
    const h = AREA / L;
    v1 = [L, 0]; v2 = [0, 4 * h];
    features = featList([
      { key: 'f0', end: { f: 0 }, kind: 'cone', order: 2, name: 'P2', siteKind: 'point' },
      { key: 'f1', end: { f: 1 }, kind: 'cone', order: 2, name: 'Q2', siteKind: 'point' },
      { key: 'c1', end: { c: 1 }, kind: 'mirror', cut: 1, name: '∗',  siteKind: 'band' },
    ]);
    pointSites = [
      { f: 0, x: 0,       y: h,     ang: 0, flip: false, corner: false, port: false, order: 2 },
      { f: 0, x: 0,       y: 3 * h, ang: 0, flip: true,  corner: false, port: false, order: 2 },
      { f: 1, x: 0.5 * L, y: h,     ang: 0, flip: false, corner: false, port: false, order: 2 },
      { f: 1, x: 0.5 * L, y: 3 * h, ang: 0, flip: true,  corner: false, port: false, order: 2 },
    ];
    bandSites = [
      { f: 2, x: 0, y: 0,     ang: 0, flip: false, span: L, bounded: false, kind: 'mirror' },
      { f: 2, x: 0, y: 0,     ang: 0, flip: true,  span: L, bounded: false, kind: 'mirror' },
      { f: 2, x: 0, y: 2 * h, ang: 0, flip: false, span: L, bounded: false, kind: 'mirror' },
      { f: 2, x: 0, y: 2 * h, ang: 0, flip: true,  span: L, bounded: false, kind: 'mirror' },
    ];
    mirrorLines = [
      { x: 0, y: 0,     tx: 1, ty: 0, c: 1 },
      { x: 0, y: 2 * h, tx: 1, ty: 0, c: 1 },
    ];
    glideLines = [
      { x: 0,       y: 0, tx: 0, ty: 1 },
      { x: 0.5 * L, y: 0, tx: 0, ty: 1 },
    ];
    center = [0.25 * L, 0.5 * h];
  } else if (key === '22x') {
    const h = AREA / L;
    v1 = [L, 0]; v2 = [0, 4 * h];
    features = featList([
      { key: 'f0', end: { f: 0 }, kind: 'cone', order: 2, name: 'P2', siteKind: 'point' },
      { key: 'f1', end: { f: 1 }, kind: 'cone', order: 2, name: 'Q2', siteKind: 'point' },
      { key: 'c1', end: { c: 1 }, kind: 'cross', cut: 1,  name: '×',  siteKind: 'band' },
    ]);
    pointSites = [
      { f: 0, x: 0,       y: 0,     ang: 0, flip: false, corner: false, port: false, order: 2 },
      { f: 0, x: 0.5 * L, y: 2 * h, ang: 0, flip: true,  corner: false, port: false, order: 2 },
      { f: 1, x: 0.5 * L, y: 0,     ang: 0, flip: false, corner: false, port: false, order: 2 },
      { f: 1, x: 0,       y: 2 * h, ang: 0, flip: true,  corner: false, port: false, order: 2 },
    ];
    bandSites = [
      { f: 2, x: 0,       y: h,     ang: 0, flip: false, span: L, bounded: false, kind: 'cross' },
      { f: 2, x: 0.5 * L, y: h,     ang: 0, flip: true,  span: L, bounded: false, kind: 'cross' },
      { f: 2, x: 0,       y: 3 * h, ang: 0, flip: false, span: L, bounded: false, kind: 'cross' },
      { f: 2, x: 0.5 * L, y: 3 * h, ang: 0, flip: true,  span: L, bounded: false, kind: 'cross' },
    ];
    glideLines = [
      { x: 0,        y: h,     tx: 1, ty: 0, c: 1 },
      { x: 0,        y: 3 * h, tx: 1, ty: 0, c: 1 },
      { x: 0.25 * L, y: 0,     tx: 0, ty: 1 },
      { x: 0.75 * L, y: 0,     tx: 0, ty: 1 },
    ];
    center = [0.25 * L, 0.5 * h];
  } else if (key === '*2222') {
    const a = L, b = AREA / a;
    v1 = [2 * a, 0]; v2 = [0, 2 * b];
    features = featList([
      { key: 'k0', end: { k: 0 }, kind: 'corner', order: 2, name: '∗2₁', siteKind: 'point' },
      { key: 'k1', end: { k: 1 }, kind: 'corner', order: 2, name: '∗2₂', siteKind: 'point' },
      { key: 'k2', end: { k: 2 }, kind: 'corner', order: 2, name: '∗2₃', siteKind: 'point' },
      { key: 'k3', end: { k: 3 }, kind: 'corner', order: 2, name: '∗2₄', siteKind: 'point' },
    ]);
    pointSites = [
      { f: 0, x: 0, y: 0, ang: 0, flip: false, corner: true, port: false, order: 2 },
      { f: 1, x: a, y: 0, ang: 0, flip: false, corner: true, port: false, order: 2 },
      { f: 2, x: a, y: b, ang: 0, flip: false, corner: true, port: false, order: 2 },
      { f: 3, x: 0, y: b, ang: 0, flip: false, corner: true, port: false, order: 2 },
    ];
    mirrorLines = [
      { x: 0, y: 0, tx: 1, ty: 0 },
      { x: 0, y: b, tx: 1, ty: 0 },
      { x: 0, y: 0, tx: 0, ty: 1 },
      { x: a, y: 0, tx: 0, ty: 1 },
    ];
    center = [0.5 * a, 0.5 * b];
  } else if (key === '2*22') {
    const a = L, b = (2 * AREA) / a;
    v1 = [a, b]; v2 = [-a, b];
    features = featList([
      { key: 'f0', end: { f: 0 }, kind: 'cone',   order: 2, name: 'P2',  siteKind: 'point' },
      { key: 'k0', end: { k: 0 }, kind: 'corner', order: 2, name: '∗2₁', siteKind: 'point' },
      { key: 'k1', end: { k: 1 }, kind: 'corner', order: 2, name: '∗2₂', siteKind: 'point' },
    ]);
    pointSites = [
      { f: 0, x:  0.5 * a, y: 0.5 * b, ang: 0, flip: false, corner: false, port: false, order: 2 },
      { f: 0, x: -0.5 * a, y: 0.5 * b, ang: 0, flip: true,  corner: false, port: false, order: 2 },
      { f: 1, x: 0,        y: 0,       ang: 0, flip: false, corner: true,  port: false, order: 2 },
      { f: 2, x: a,        y: 0,       ang: 0, flip: false, corner: true,  port: false, order: 2 },
    ];
    mirrorLines = [
      { x: 0, y: 0, tx: 1, ty: 0 },
      { x: 0, y: b, tx: 1, ty: 0 },
      { x: 0, y: 0, tx: 0, ty: 1 },
      { x: a, y: 0, tx: 0, ty: 1 },
    ];
    center = [0.25 * a, 0.25 * b];
  } else if (key === '*632') {
    // Lattice area = 12 * AREA = 24 -> a^2 * sqrt(3)/2 = 24 -> a = sqrt(48 / sqrt(3)) = sqrt(16 * sqrt(3))
    const a = Math.sqrt((24 * AREA) / SQRT3);
    v1 = [a, 0]; v2 = [0.5 * a, 0.5 * a * SQRT3];
    const c3a = [(v1[0] + v2[0]) / 3, (v1[1] + v2[1]) / 3];
    const c3b = [2 * c3a[0], 2 * c3a[1]];
    features = featList([
      { key: 'k0', end: { k: 0 }, kind: 'corner', order: 6, name: '∗6', siteKind: 'point' },
      { key: 'k1', end: { k: 1 }, kind: 'corner', order: 3, name: '∗3', siteKind: 'point' },
      { key: 'k2', end: { k: 2 }, kind: 'corner', order: 2, name: '∗2', siteKind: 'point' },
    ]);
    pointSites = [
      { f: 0, x: 0,                  y: 0,                  ang: 0,               flip: false, corner: true, port: false, order: 6 },
      { f: 1, x: c3a[0],             y: c3a[1],             ang: Math.PI / 6,     flip: false, corner: true, port: false, order: 3 },
      { f: 1, x: c3b[0],             y: c3b[1],             ang: Math.PI / 6,     flip: false, corner: true, port: false, order: 3 },
      { f: 2, x: 0.5 * v1[0],        y: 0.5 * v1[1],        ang: 0,               flip: false, corner: true, port: false, order: 2 },
      { f: 2, x: 0.5 * v2[0],        y: 0.5 * v2[1],        ang: Math.PI / 3,     flip: false, corner: true, port: false, order: 2 },
      { f: 2, x: 0.5 * (v1[0]+v2[0]),y: 0.5 * (v1[1]+v2[1]),ang: (2 * Math.PI)/3, flip: false, corner: true, port: false, order: 2 },
    ];
    for (let k = 0; k < 6; k++) {
      const ang = (k * Math.PI) / 6;
      mirrorLines.push({ x: 0, y: 0, tx: Math.cos(ang), ty: Math.sin(ang) });
    }
    // Plus the half-shifted mirrors through the midpoints
    for (let k = 0; k < 3; k++) {
      const ang = (k * Math.PI) / 3 + Math.PI / 2;
      const mx = k === 0 ? 0.5 * v1[0] : k === 1 ? 0.5 * v2[0] : 0.5 * (v1[0] + v2[0]);
      const my = k === 0 ? 0.5 * v1[1] : k === 1 ? 0.5 * v2[1] : 0.5 * (v1[1] + v2[1]);
      mirrorLines.push({ x: mx, y: my, tx: Math.cos(ang), ty: Math.sin(ang) });
    }
    center = [0.25 * a, a / (6 * SQRT3)];
  } else if (key === '632') {
    const a = Math.sqrt((12 * AREA) / SQRT3);
    v1 = [a, 0]; v2 = [0.5 * a, 0.5 * a * SQRT3];
    const c3a = [(v1[0] + v2[0]) / 3, (v1[1] + v2[1]) / 3];
    const c3b = [2 * c3a[0], 2 * c3a[1]];
    features = featList([
      { key: 'f0', end: { f: 0 }, kind: 'cone', order: 6, name: 'P6', siteKind: 'point' },
      { key: 'f1', end: { f: 1 }, kind: 'cone', order: 3, name: 'Q3', siteKind: 'point' },
      { key: 'f2', end: { f: 2 }, kind: 'cone', order: 2, name: 'R2', siteKind: 'point' },
    ]);
    pointSites = [
      { f: 0, x: 0,                  y: 0,                  ang: 0,               flip: false, corner: false, port: false, order: 6 },
      { f: 1, x: c3a[0],             y: c3a[1],             ang: Math.PI / 6,     flip: false, corner: false, port: false, order: 3 },
      { f: 1, x: c3b[0],             y: c3b[1],             ang: Math.PI / 2,     flip: false, corner: false, port: false, order: 3 },
      { f: 2, x: 0.5 * v1[0],        y: 0.5 * v1[1],        ang: 0,               flip: false, corner: false, port: false, order: 2 },
      { f: 2, x: 0.5 * v2[0],        y: 0.5 * v2[1],        ang: Math.PI / 3,     flip: false, corner: false, port: false, order: 2 },
      { f: 2, x: 0.5 * (v1[0]+v2[0]),y: 0.5 * (v1[1]+v2[1]),ang: (2 * Math.PI)/3, flip: false, corner: false, port: false, order: 2 },
    ];
    center = [0.25 * a, a / (6 * SQRT3)];
  } else if (key === '*442') {
    const a = Math.sqrt(8 * AREA); // 4
    v1 = [a, 0]; v2 = [0, a];
    features = featList([
      { key: 'k0', end: { k: 0 }, kind: 'corner', order: 4, name: '∗4₁', siteKind: 'point' },
      { key: 'k1', end: { k: 1 }, kind: 'corner', order: 4, name: '∗4₂', siteKind: 'point' },
      { key: 'k2', end: { k: 2 }, kind: 'corner', order: 2, name: '∗2',  siteKind: 'point' },
    ]);
    pointSites = [
      { f: 0, x: 0,       y: 0,       ang: 0, flip: false, corner: true, port: false, order: 4 },
      { f: 1, x: 0.5 * a, y: 0.5 * a, ang: 0, flip: false, corner: true, port: false, order: 4 },
      { f: 2, x: 0.5 * a, y: 0,       ang: 0, flip: false, corner: true, port: false, order: 2 },
      { f: 2, x: 0,       y: 0.5 * a, ang: 0, flip: false, corner: true, port: false, order: 2 },
    ];
    const s2 = Math.SQRT1_2;
    mirrorLines = [
      { x: 0,       y: 0,       tx: 1,  ty: 0 },
      { x: 0,       y: 0.5 * a, tx: 1,  ty: 0 },
      { x: 0,       y: 0,       tx: 0,  ty: 1 },
      { x: 0.5 * a, y: 0,       tx: 0,  ty: 1 },
      { x: 0,       y: 0,       tx: s2, ty: s2 },
      { x: 0,       y: 0,       tx: s2, ty: -s2 },
    ];
    center = [0.25 * a, 0.25 * a];
  } else if (key === '442') {
    const a = Math.sqrt(4 * AREA); // 2*sqrt(2)
    v1 = [a, 0]; v2 = [0, a];
    features = featList([
      { key: 'f0', end: { f: 0 }, kind: 'cone', order: 4, name: 'P4', siteKind: 'point' },
      { key: 'f1', end: { f: 1 }, kind: 'cone', order: 4, name: 'Q4', siteKind: 'point' },
      { key: 'f2', end: { f: 2 }, kind: 'cone', order: 2, name: 'R2', siteKind: 'point' },
    ]);
    pointSites = [
      { f: 0, x: 0,       y: 0,       ang: 0,           flip: false, corner: false, port: false, order: 4 },
      { f: 1, x: 0.5 * a, y: 0.5 * a, ang: 0,           flip: false, corner: false, port: false, order: 4 },
      { f: 2, x: 0.5 * a, y: 0,       ang: 0,           flip: false, corner: false, port: false, order: 2 },
      { f: 2, x: 0,       y: 0.5 * a, ang: Math.PI / 2, flip: false, corner: false, port: false, order: 2 },
    ];
    center = [0.25 * a, 0.25 * a];
  } else if (key === '4*2') {
    const a = Math.sqrt(8 * AREA); // 4
    v1 = [a, 0]; v2 = [0, a];
    features = featList([
      { key: 'f0', end: { f: 0 }, kind: 'cone',   order: 4, name: 'P4', siteKind: 'point' },
      { key: 'k0', end: { k: 0 }, kind: 'corner', order: 2, name: '∗2', siteKind: 'point' },
    ]);
    pointSites = [
      { f: 0, x: 0,       y: 0,       ang: 0,           flip: false, corner: false, port: false, order: 4 },
      { f: 0, x: 0.5 * a, y: 0.5 * a, ang: Math.PI / 2, flip: true,  corner: false, port: false, order: 4 },
      { f: 1, x: 0.5 * a, y: 0,       ang: Math.PI / 4, flip: false, corner: true,  port: false, order: 2 },
      { f: 1, x: 0,       y: 0.5 * a, ang: Math.PI / 4, flip: false, corner: true,  port: false, order: 2 },
    ];
    const s2 = Math.SQRT1_2;
    mirrorLines = [
      { x: 0.5 * a, y: 0, tx: s2, ty: -s2 },
      { x: 0.5 * a, y: 0, tx: s2, ty:  s2 },
    ];
    glideLines = [
      { x: 0.25 * a, y: 0,        tx: 0, ty: 1 },
      { x: 0.75 * a, y: 0,        tx: 0, ty: 1 },
      { x: 0,        y: 0.25 * a, tx: 1, ty: 0 },
      { x: 0,        y: 0.75 * a, tx: 1, ty: 0 },
    ];
    center = [0.25 * a, 0.25 * a];
  } else if (key === '*333') {
    const a = Math.sqrt((12 * AREA) / SQRT3);
    v1 = [a, 0]; v2 = [0.5 * a, 0.5 * a * SQRT3];
    const c3a = [(v1[0] + v2[0]) / 3, (v1[1] + v2[1]) / 3];
    const c3b = [2 * c3a[0], 2 * c3a[1]];
    features = featList([
      { key: 'k0', end: { k: 0 }, kind: 'corner', order: 3, name: '∗3₁', siteKind: 'point' },
      { key: 'k1', end: { k: 1 }, kind: 'corner', order: 3, name: '∗3₂', siteKind: 'point' },
      { key: 'k2', end: { k: 2 }, kind: 'corner', order: 3, name: '∗3₃', siteKind: 'point' },
    ]);
    pointSites = [
      { f: 0, x: 0,      y: 0,      ang: Math.PI / 6, flip: false, corner: true, port: false, order: 3 },
      { f: 1, x: c3a[0], y: c3a[1], ang: Math.PI / 6, flip: false, corner: true, port: false, order: 3 },
      { f: 2, x: c3b[0], y: c3b[1], ang: Math.PI / 6, flip: false, corner: true, port: false, order: 3 },
    ];
    mirrorLines = [
      { x: 0, y: 0, tx: Math.cos(Math.PI / 6),     ty: Math.sin(Math.PI / 6) },
      { x: 0, y: 0, tx: Math.cos(Math.PI / 2),     ty: Math.sin(Math.PI / 2) },
      { x: 0, y: 0, tx: Math.cos((5 * Math.PI)/6), ty: Math.sin((5 * Math.PI)/6) },
    ];
    center = [0.5 * c3a[0], 0.5 * c3a[1]];
  } else if (key === '333') {
    const a = Math.sqrt((6 * AREA) / SQRT3);
    v1 = [a, 0]; v2 = [0.5 * a, 0.5 * a * SQRT3];
    const c3a = [(v1[0] + v2[0]) / 3, (v1[1] + v2[1]) / 3];
    const c3b = [2 * c3a[0], 2 * c3a[1]];
    features = featList([
      { key: 'f0', end: { f: 0 }, kind: 'cone', order: 3, name: 'P3', siteKind: 'point' },
      { key: 'f1', end: { f: 1 }, kind: 'cone', order: 3, name: 'Q3', siteKind: 'point' },
      { key: 'f2', end: { f: 2 }, kind: 'cone', order: 3, name: 'R3', siteKind: 'point' },
    ]);
    pointSites = [
      { f: 0, x: 0,      y: 0,      ang: 0, flip: false, corner: false, port: false, order: 3 },
      { f: 1, x: c3a[0], y: c3a[1], ang: 0, flip: false, corner: false, port: false, order: 3 },
      { f: 2, x: c3b[0], y: c3b[1], ang: 0, flip: false, corner: false, port: false, order: 3 },
    ];
    center = [0.5 * c3a[0], 0.5 * c3a[1]];
  } else if (key === '3*3') {
    const a = Math.sqrt((12 * AREA) / SQRT3);
    v1 = [a, 0]; v2 = [0.5 * a, 0.5 * a * SQRT3];
    const c3a = [(v1[0] + v2[0]) / 3, (v1[1] + v2[1]) / 3];
    const c3b = [2 * c3a[0], 2 * c3a[1]];
    features = featList([
      { key: 'f0', end: { f: 0 }, kind: 'cone',   order: 3, name: 'P3', siteKind: 'point' },
      { key: 'k0', end: { k: 0 }, kind: 'corner', order: 3, name: '∗3', siteKind: 'point' },
    ]);
    pointSites = [
      { f: 0, x: c3a[0], y: c3a[1], ang: 0, flip: false, corner: false, port: false, order: 3 },
      { f: 0, x: c3b[0], y: c3b[1], ang: 0, flip: true,  corner: false, port: false, order: 3 },
      { f: 1, x: 0,      y: 0,      ang: 0, flip: false, corner: true,  port: false, order: 3 },
    ];
    mirrorLines = [
      { x: 0, y: 0, tx: 1,                  ty: 0 },
      { x: 0, y: 0, tx: Math.cos(Math.PI/3), ty: Math.sin(Math.PI/3) },
      { x: 0, y: 0, tx: Math.cos(2*Math.PI/3), ty: Math.sin(2*Math.PI/3) },
    ];
    center = [0.5 * c3a[0], 0.5 * c3a[1]];
  } else if (key === 'ii') {
    const h = 0.5 * L; // open ends at y = +L/2 and y = -L/2
    v1 = [L, 0]; v2 = null;
    features = featList([
      { key: 'e0', end: { f: 0 }, kind: 'end', order: Infinity, name: '∞₁', siteKind: 'band' },
      { key: 'e1', end: { f: 1 }, kind: 'end', order: Infinity, name: '∞₂', siteKind: 'band' },
    ]);
    bandSites = [
      { f: 0, x: 0, y:  h, ang: 0, flip: true,  span: L, bounded: false, kind: 'end' },
      { f: 1, x: 0, y: -h, ang: 0, flip: false, span: L, bounded: false, kind: 'end' },
    ];
    openLines = [
      { x: 0, y:  h, tx: 1, ty: 0, side:  1 },
      { x: 0, y: -h, tx: 1, ty: 0, side: -1 },
    ];
    center = [0, 0];
  } else if (key === 'ix') {
    const h = 0.5 * L;
    v1 = [L, 0]; v2 = null;
    features = featList([
      { key: 'c1', end: { c: 1 }, kind: 'cross', name: '×', siteKind: 'band' },
      { key: 'e0', end: { f: 0 }, kind: 'end', order: Infinity, name: '∞', siteKind: 'band' },
    ]);
    bandSites = [
      { f: 0, x: 0,       y:  0, ang: 0, flip: false, span: L, bounded: false, kind: 'cross' },
      { f: 0, x: 0.5 * L, y:  0, ang: 0, flip: true,  span: L, bounded: false, kind: 'cross' },
      { f: 1, x: 0,       y:  h, ang: 0, flip: true,  span: L, bounded: false, kind: 'end' },
      { f: 1, x: 0.5 * L, y: -h, ang: 0, flip: false, span: L, bounded: false, kind: 'end' },
    ];
    glideLines = [{ x: 0, y: 0, tx: 1, ty: 0 }];
    openLines = [
      { x: 0, y:  h, tx: 1, ty: 0, side:  1 },
      { x: 0, y: -h, tx: 1, ty: 0, side: -1 },
    ];
    center = [0, 0];
  } else if (key === 'i*') {
    const h = 0.5 * L;
    v1 = [L, 0]; v2 = null;
    features = featList([
      { key: 'c1', end: { c: 1 }, kind: 'mirror', name: '∗', siteKind: 'band' },
      { key: 'e0', end: { f: 0 }, kind: 'end', order: Infinity, name: '∞', siteKind: 'band' },
    ]);
    bandSites = [
      { f: 0, x: 0, y:  0, ang: 0, flip: false, span: L, bounded: false, kind: 'mirror' },
      { f: 0, x: 0, y:  0, ang: 0, flip: true,  span: L, bounded: false, kind: 'mirror' },
      { f: 1, x: 0, y:  h, ang: 0, flip: true,  span: L, bounded: false, kind: 'end' },
      { f: 1, x: 0, y: -h, ang: 0, flip: false, span: L, bounded: false, kind: 'end' },
    ];
    mirrorLines = [{ x: 0, y: 0, tx: 1, ty: 0 }];
    openLines = [
      { x: 0, y:  h, tx: 1, ty: 0, side:  1 },
      { x: 0, y: -h, tx: 1, ty: 0, side: -1 },
    ];
    center = [0, 0];
  } else if (key === '*ii') {
    const h = 0.5 * L;
    v1 = [L, 0]; v2 = null;
    features = featList([
      { key: 'c1', end: { c: 1 }, kind: 'mirror', name: '∗', siteKind: 'band' },
      { key: 'e0', end: { f: 0 }, kind: 'end', order: Infinity, name: '∞₁', siteKind: 'band', onMirror: true },
      { key: 'e1', end: { f: 1 }, kind: 'end', order: Infinity, name: '∞₂', siteKind: 'band', onMirror: true },
    ]);
    // Vertical mirrors at x = 0 and x = L/2 (bounded vertically to [-h, h]); open ends at y = +-h.
    // (the strip between the two mirrors is one disc: mirror, end, mirror, end. Both ends lie on the mirrors' rim)
    bandSites = [
      { f: 0, x: 0,       y:  0, ang: Math.PI / 2, flip: false, span: L, bounded: true,  kind: 'mirror' },
      { f: 0, x: 0,       y:  0, ang: Math.PI / 2, flip: true,  span: L, bounded: true,  kind: 'mirror' },
      { f: 0, x: 0.5 * L, y:  0, ang: Math.PI / 2, flip: false, span: L, bounded: true,  kind: 'mirror' },
      { f: 0, x: 0.5 * L, y:  0, ang: Math.PI / 2, flip: true,  span: L, bounded: true,  kind: 'mirror' },
      { f: 1, x: 0.25 * L, y:  h, ang: 0,          flip: true,  span: L, bounded: false, kind: 'end' },
      { f: 2, x: 0.25 * L, y: -h, ang: 0,          flip: false, span: L, bounded: false, kind: 'end' },
    ];
    mirrorLines = [
      { x: 0,       y: 0, tx: 0, ty: 1, bounded: true, yMin: -h, yMax: h },
      { x: 0.5 * L, y: 0, tx: 0, ty: 1, bounded: true, yMin: -h, yMax: h },
    ];
    openLines = [
      { x: 0, y:  h, tx: 1, ty: 0, side:  1 },
      { x: 0, y: -h, tx: 1, ty: 0, side: -1 },
    ];
    center = [0.25 * L, 0];
  } else if (key === '22i') {
    const h = 0.5 * L;
    v1 = [L, 0]; v2 = null;
    features = featList([
      { key: 'f0', end: { f: 0 }, kind: 'cone', order: 2,        name: 'P2', siteKind: 'point' },
      { key: 'f1', end: { f: 1 }, kind: 'cone', order: 2,        name: 'Q2', siteKind: 'point' },
      { key: 'e0', end: { f: 2 }, kind: 'end',  order: Infinity, name: '∞',  siteKind: 'band' },
    ]);
    pointSites = [
      { f: 0, x: 0,       y: 0, ang: 0,           flip: false, corner: false, port: false, order: 2 },
      { f: 1, x: 0.5 * L, y: 0, ang: Math.PI / 2, flip: false, corner: false, port: false, order: 2 },
    ];
    bandSites = [
      { f: 2, x: 0, y:  h, ang: 0, flip: true,  span: L, bounded: false, kind: 'end' },
      { f: 2, x: 0, y: -h, ang: 0, flip: false, span: L, bounded: false, kind: 'end' },
    ];
    openLines = [
      { x: 0, y:  h, tx: 1, ty: 0, side:  1 },
      { x: 0, y: -h, tx: 1, ty: 0, side: -1 },
    ];
    center = [0.25 * L, 0];
  } else if (key === '2*i') {
    const h = 0.5 * L;
    v1 = [L, 0]; v2 = null;
    features = featList([
      { key: 'f0', end: { f: 0 }, kind: 'cone',   order: 2,        name: 'P2', siteKind: 'point' },
      { key: 'c1', end: { c: 1 }, kind: 'mirror',                  name: '∗',  siteKind: 'band' },
      { key: 'e0', end: { f: 1 }, kind: 'end',    order: Infinity, name: '∞',  siteKind: 'band', onMirror: true },
    ]);
    pointSites = [
      { f: 0, x: 0.25 * L, y: 0, ang: 0, flip: false, corner: false, port: false, order: 2 },
      { f: 0, x: 0.75 * L, y: 0, ang: 0, flip: true,  corner: false, port: false, order: 2 },
    ];
    bandSites = [
      { f: 1, x: 0,       y:  0, ang: Math.PI / 2, flip: false, span: L, bounded: true,  kind: 'mirror' },
      { f: 1, x: 0,       y:  0, ang: Math.PI / 2, flip: true,  span: L, bounded: true,  kind: 'mirror' },
      { f: 1, x: 0.5 * L, y:  0, ang: Math.PI / 2, flip: false, span: L, bounded: true,  kind: 'mirror' },
      { f: 1, x: 0.5 * L, y:  0, ang: Math.PI / 2, flip: true,  span: L, bounded: true,  kind: 'mirror' },
      { f: 2, x: 0,       y:  h, ang: 0,           flip: true,  span: L, bounded: false, kind: 'end' },
      { f: 2, x: 0.5 * L, y: -h, ang: 0,           flip: false, span: L, bounded: false, kind: 'end' },
    ];
    mirrorLines = [
      { x: 0,       y: 0, tx: 0, ty: 1, bounded: true, yMin: -h, yMax: h },
      { x: 0.5 * L, y: 0, tx: 0, ty: 1, bounded: true, yMin: -h, yMax: h },
    ];
    glideLines = [{ x: 0, y: 0, tx: 1, ty: 0 }];
    openLines = [
      { x: 0, y:  h, tx: 1, ty: 0, side:  1 },
      { x: 0, y: -h, tx: 1, ty: 0, side: -1 },
    ];
    center = [0.25 * L, 0];
  } else if (key === '*22i') {
    const h = 0.5 * L;
    v1 = [L, 0]; v2 = null;
    features = featList([
      { key: 'k0', end: { k: 0 }, kind: 'corner', order: 2,        name: '∗2₁', siteKind: 'point' },
      { key: 'k1', end: { k: 1 }, kind: 'corner', order: 2,        name: '∗2₂', siteKind: 'point' },
      { key: 'e0', end: { f: 0 }, kind: 'end',    order: Infinity, name: '∞',   siteKind: 'band', onMirror: true },
    ]);
    pointSites = [
      { f: 0, x: 0,       y: 0, ang: 0, flip: false, corner: true, port: false, order: 2 },
      { f: 1, x: 0.5 * L, y: 0, ang: 0, flip: false, corner: true, port: false, order: 2 },
    ];
    bandSites = [
      { f: 2, x: 0, y:  h, ang: 0, flip: true,  span: L, bounded: false, kind: 'end' },
      { f: 2, x: 0, y: -h, ang: 0, flip: false, span: L, bounded: false, kind: 'end' },
    ];
    mirrorLines = [
      { x: 0,       y: 0, tx: 1, ty: 0 },
      { x: 0,       y: 0, tx: 0, ty: 1, bounded: true, yMin: -h, yMax: h },
      { x: 0.5 * L, y: 0, tx: 0, ty: 1, bounded: true, yMin: -h, yMax: h },
    ];
    openLines = [
      { x: 0, y:  h, tx: 1, ty: 0, side:  1 },
      { x: 0, y: -h, tx: 1, ty: 0, side: -1 },
    ];
    center = [0.25 * L, 0];
  } else if (rosette) {
    // The kept point stands in the middle of the one square, C. With mirrors, one of them stands upright (a figure
    // with one mirror is drawn as a butterfly is: left and right), and the others turn from it by pi / n.
    const S = ROSETTE_CELL, c = 0.5 * S, n = rosette.n;
    v1 = [S, 0]; v2 = [0, S];
    const defs = [];
    if (rosette.mirror && n >= 2) {
      defs.push({ key: 'k0', end: { k: 0 }, kind: 'corner', order: n, name: '∗' + (n >= 10 ? `(${n})` : n), siteKind: 'point' });
      pointSites = [{ f: 0, x: c, y: c, ang: Math.PI / 2, flip: false, corner: true, port: false, order: n }];
    } else if (rosette.mirror) {
      defs.push({ key: 'c1', end: { c: 1 }, kind: 'mirror', name: '∗', siteKind: 'band' });
      bandSites = [
        { f: 0, x: c, y: c, ang: Math.PI / 2, flip: false, span: S, bounded: false, kind: 'mirror' },
        { f: 0, x: c, y: c, ang: Math.PI / 2, flip: true,  span: S, bounded: false, kind: 'mirror' },
      ];
    } else if (n >= 2) {
      defs.push({ key: 'f0', end: { f: 0 }, kind: 'cone', order: n, name: 'P' + (n >= 10 ? `(${n})` : n), siteKind: 'point' });
      pointSites = [{ f: 0, x: c, y: c, ang: 0, flip: false, corner: false, port: false, order: n }];
    } else {
      // (the plane with no symmetry: the picture's own point, as the torus has one. It is no point of the group,
      // carries no mark, and the lone comma is drawn at it)
      pointSites = [{ f: 0, x: c, y: c, ang: 0, flip: false, corner: false, port: true, order: 0 }];
    }
    // (the dot: where the plane runs off. It is a feature, with its colour, and stands nowhere in the plane)
    // (with mirrors the wedge between two of them runs out there: the end lies on the mirrors' rim)
    defs.push({ key: 'e0', end: { f: defs.length }, kind: 'end', order: Infinity, name: '•', siteKind: 'none', rosette: true, ...(rosette.mirror ? { onMirror: true } : {}) });
    features = featList(defs);
    if (rosette.mirror) {
      for (let k = 0; k < n; k++) {
        const a = Math.PI / 2 + (Math.PI * k) / n;
        mirrorLines.push({ x: c, y: c, tx: Math.cos(a), ty: Math.sin(a), ...(n < 2 ? { c: 1 } : {}) });
      }
    }
    center = [c, c];
  } else {
    throw new Error('euclidean: unknown key ' + key);
  }

  const det = v2 ? Math.abs(v1[0] * v2[1] - v1[1] * v2[0]) : 0;
  const area = rosette ? 0 : v2 ? det / pgOrder : 0;

  return {
    key, frieze, iuc: meta.iuc, dim: meta.dim,
    L, tw, v1, v2, det, area, pgOrder,
    features, pointSites, bandSites, mirrorLines, glideLines, waistLines, openLines, center,
    ...(rosette ? { rosette: { n: rosette.n, mirror: rosette.mirror, cell: ROSETTE_CELL } } : {}),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// State construction & editing

function sigOrdersFor(key) {
  switch (key) {
    case '22*': case '22x': return [2, 2];
    case '2*22': return [2];
    case '632': return [6, 3, 2];
    case '442': return [4, 4, 2];
    case '4*2': return [4];
    case '333': return [3, 3, 3];
    case '3*3': return [3];
    case 'ii': return [Infinity, Infinity];
    case 'ix': case 'i*': return [Infinity];
    case '22i': return [2, 2, Infinity];
    case '2*i': return [2];
    default: { const ro = rosetteOfKey(key); return ro && !ro.mirror && ro.n >= 2 ? [ro.n] : []; }
  }
}

function sigMirrorsFor(key) {
  switch (key) {
    case '**': return [[], []];
    case '*x': case '22*': case 'i*': return [[]];
    case '*2222': return [[2, 2, 2, 2]];
    case '2*22': return [[2, 2]];
    case '*632': return [[6, 3, 2]];
    case '*442': return [[4, 4, 2]];
    case '4*2': return [[2]];
    case '*333': return [[3, 3, 3]];
    case '3*3': return [[3]];
    case '*ii': return [[Infinity, Infinity]];
    case '2*i': return [[Infinity]];
    case '*22i': return [[2, 2, Infinity]];
    default: { const ro = rosetteOfKey(key); return ro && ro.mirror ? [ro.n >= 2 ? [ro.n] : []] : []; }
  }
}

export function defaultEuclid(sig) {
  const key = euclidKey(sig);
  if (!key) throw new Error('defaultEuclid: not an extended Euclidean orbifold');
  const meta = metaOf(key);
  const st = {
    kind: 'E',
    key,
    ...(meta.rosette ? { rosette: key } : {}),
    frieze: meta.frieze ? key : null,
    iuc: meta.iuc,
    dim: meta.dim,
    len: meta.len0,
    tw: 0,
    L: meta.frieze ? FRIEZE_PERIOD : meta.len0,
    orders: sigOrdersFor(key),
    handles: key === 'o' ? 1 : 0,
    mirrors: sigMirrorsFor(key),
    cross: key === 'xx' ? 2 : (key === '*x' || key === '22x' || key === 'ix') ? 1 : 0,
    view: move(0, 0),
  };
  recentreEuclid(st);
  return st;
}

export function featuresEuclid(st) {
  return modelOfEuclid(st).features;
}

export function rangeEuclid(st) {
  const meta = metaOf(st.key);
  return meta ? { lo: meta.lo, hi: meta.hi } : { lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX };
}

export function setLengthEuclid(st, len) {
  const meta = metaOf(st.key);
  if (!meta || meta.dim === 0 || !Number.isFinite(len)) return st;
  st.len = Math.max(Math.min(meta.lo, st.len), Math.min(Math.max(meta.hi, st.len), len));
  st.L = st.len;
  return st;
}

export function setTwistEuclid(st, tw) {
  const meta = metaOf(st.key);
  if (!meta || !meta.hasTwist || !Number.isFinite(tw)) return st;
  st.tw = Math.max(-0.5, Math.min(0.5, wrapTwFlat(tw)));
  return st;
}

export function cutsEuclid(st) {
  const meta = metaOf(st.key);
  if (!meta || meta.dim === 0) return [];
  const key = st.key;
  if (key === 'o') {
    return [{
      id: 1, len: st.len, tw: st.tw, hasTwist: true, fixed: true, o: 0,
      kind: 'handle', label: 'Handle waist',
      parts: [[0], [1]], sides: [['c1-'], ['c1+']],
    }];
  }
  const labels = {
    '**':    { kind: 'mirror', label: 'Mirrors ∗₁, ∗₂', mir: 0, sides: [['c1', 'c2'], []] },
    '*x':    { kind: 'mirror', label: 'Mirror ∗ / ×',   mir: 0, sides: [['c1', 'c2'], []] },
    xx:      { kind: 'cross',  label: 'Crosscaps ×₁, ×₂', cross: 0, sides: [['c1', 'c2'], []] },
    '22*':   { kind: 'mirror', label: 'Mirror ∗',       mir: 0, sides: [['c1'], ['f0', 'f1']] },
    '22x':   { kind: 'cross',  label: 'Crosscap ×',     cross: 0, sides: [['c1'], ['f0', 'f1']] },
    '*2222': { kind: 'arc',    label: 'Rectangle side', arc: 0, sides: [['k0', 'k1'], ['k2', 'k3']] },
    '2*22':  { kind: 'arc',    label: 'Mirror stretch', arc: 0, sides: [['k0', 'k1'], ['f0']] },
  };
  const info = labels[key];
  return [{
    id: 1, len: st.len, tw: 0, hasTwist: false, fixed: true,
    ...info,
    parts: [[0], [1]],
  }];
}

/**
 * Contract E 3D surface descriptors for figure.js / gl3.js.
 */
export function piecesEuclid(st) {
  const key = st.key, L = st.len;
  switch (key) {
    case 'o':
      return [{ ends: [{ c: 1, s: 0 }, { c: 1, s: 1 }], shape: 'ball' }];
    case '**':
      return [{ ends: [], shape: 'tube', tube: { variant: 'annulus', len: L, height: AREA / L, mirrors: 2 } }];
    case '*x':
      return [{ ends: [], shape: 'tube', tube: { variant: 'mobius', len: L, height: AREA / L, mirrors: 1 } }];
    case 'xx':
      return [{ ends: [{ c: 1, kind: 'cross', len: L }, { c: 2, kind: 'cross', len: L }], shape: 'ball' }];
    case '22*':
      return [{ ends: [{ f: 0 }, { f: 1 }, { c: 1 }], shape: 'ball' }];
    case '22x':
      return [{ ends: [{ f: 0 }, { f: 1 }, { c: 1, kind: 'cross', len: L }], shape: 'ball' }];
    case '*2222': {
      const a = L, b = AREA / a;
      return [{ ends: [], shape: 'plate', plate: { corners: [2, 2, 2, 2], aspect: a / b, arcs: [{ len: a }] } }];
    }
    case '2*22': {
      const a = L, b = (2 * AREA) / a;
      return [{ ends: [], shape: 'plate', plate: { corners: [2, 2], interiorCones: [2], aspect: a / b, arcs: [{ len: a }] } }];
    }
    case '*632':
      return [{ ends: [], shape: 'plate', plate: { corners: [6, 3, 2] } }];
    case '632':
      return [{ ends: [{ f: 0 }, { f: 1 }, { f: 2 }], shape: 'ball' }];
    case '*442':
      return [{ ends: [], shape: 'plate', plate: { corners: [4, 4, 2] } }];
    case '442':
      return [{ ends: [{ f: 0 }, { f: 1 }, { f: 2 }], shape: 'ball' }];
    case '4*2':
      return [{ ends: [], shape: 'plate', plate: { corners: [2], interiorCones: [4] } }];
    case '*333':
      return [{ ends: [], shape: 'plate', plate: { corners: [3, 3, 3] } }];
    case '333':
      return [{ ends: [{ f: 0 }, { f: 1 }, { f: 2 }], shape: 'ball' }];
    case '3*3':
      return [{ ends: [], shape: 'plate', plate: { corners: [3], interiorCones: [3] } }];
    // 7 Euclidean friezes
    case 'ii':
      return [{ ends: [], shape: 'tube', tube: { variant: 'hyperboloid', sub: 'ii', len: L, open: 2, flat: true } }];
    case 'ix':
      return [{ ends: [], shape: 'tube', tube: { variant: 'mobius', sub: 'ix', len: L, mirrors: 0, open: 1 } }];
    case 'i*':
      return [{ ends: [], shape: 'tube', tube: { variant: 'strip', sub: 'i*', len: L, mirrors: 1, open: 1 } }];
    case '*ii':
      return [{ ends: [], shape: 'tube', tube: { variant: 'strip', sub: '*ii', len: L, mirrors: 2, open: 2 } }];
    case '22i':
      return [{ ends: [{ f: 0 }, { f: 1 }], shape: 'tube', tube: { variant: 'strip', sub: '22i', len: L, cones: [2, 2], open: 1 } }];
    case '2*i':
      return [{ ends: [{ f: 0 }], shape: 'tube', tube: { variant: 'strip', sub: '2*i', len: L, cones: [2], mirrors: 1, open: 1 } }];
    case '*22i':
      return [{ ends: [], shape: 'tube', tube: { variant: 'strip', sub: '*22i', len: L, corners: [2, 2], mirrors: 1, open: 1 } }];
    default: {
      // A rosette's surface: the plane rolled up about its point, a cone (n•: its angle a turn / n), or folded
      // along its mirrors, a wedge (∗n•: its angle half a turn / n); it runs off at its far side, which is open.
      const ro = rosetteOfKey(key);
      if (ro) return [{ ends: ro.mirror || ro.n < 2 ? [] : [{ f: 0 }], shape: 'tube', tube: { variant: 'rosette', sub: key, n: ro.n, mirror: ro.mirror, len: L, open: 1 } }];
      return [{ ends: [], shape: 'ball' }];
    }
  }
}

export function panEuclid(st, from, to) {
  if (!from || !to) return st;
  const dx = to[0] - from[0], dy = to[1] - from[1];
  if (!Number.isFinite(dx + dy)) return st;
  st.view = mul(move(dx, dy), st.view);
  return st;
}

/**
 * Vertical fence for friezes: keeps the strip axis centered vertically within `lim` while allowing
 * infinite horizontal pan along x. Returns the clamped view (and mutates st.view) if clamped, else null.
 */
export function fenceEuclid(st, halfW = 2.35, halfH = 2.35) {
  if (st.rosette) {
    // (a rosette is one figure about one point. The view is an isometry: where it puts the point is V applied to
    // it. Since his note of Sun 6 Dec 2026, 16:00, the point is held in the middle of the picture (rosetteLocked:
    // "still have a rigid locking in the center"); the plain plane alone is tied to the middle by a leash,
    // ROSETTE_REACH, the same at every zoom and for every shape of picture: halfW and halfH are not asked. How it
    // came to this, in his notes: Sat 5 Dec 2026, 17:19, "The rosette views,
    // except for the dot, the center should stay in the center, so it shouldn't allow me to move the center" (it
    // was then held in the middle at every zoom); 22:39, "the single finger should still work ... I should be able
    // to zoom out and move around. It's just tied to stay in the center, but I can zoom out and return" (it was
    // then held with all of the picture inside the pool, which left no room at zoom 1); and Sun 6 Dec, 12:46,
    // "still I can't zoom out and I can't drag it around". Centre brings it back to the middle.)
    const c = 0.5 * ROSETTE_CELL, V = st.view;
    const px = V[0] * c + V[1] * c + V[2], py = V[3] * c + V[4] * c + V[5];
    const [qx, qy] = rosetteHold(px, py, rosetteLocked(st.rosette) ? 0 : ROSETTE_REACH);
    if (Math.abs(qx - px) < 1e-12 && Math.abs(qy - py) < 1e-12) return null;
    st.view = st.view.slice();
    st.view[2] += qx - px;
    st.view[5] += qy - py;
    return st.view;
  }
  if (!st.frieze) return null;
  const hH = Number.isFinite(halfH) && halfH > 0 ? halfH : 2.35;
  const stripHalf = 0.5 * (st.L || FRIEZE_PERIOD);
  const lim = Math.max(AXIS_KEEP * hH, hH - BAND * stripHalf);
  const y = st.view[5];
  if (!(Math.abs(y) > lim)) return null;
  st.view = st.view.slice();
  st.view[5] = y > 0 ? lim : -lim;
  return st.view;
}

export function recentreEuclid(st) {
  const m = modelOfEuclid(st);
  st.view = move(-m.center[0], -m.center[1]);
  return st;
}

// ---------------------------------------------------------------------------------------------------------------
// Lattice iteration helper

function latticeRange(m, o, R) {
  if (m.rosette) return { a0: 0, na: 0, b0: 0, nb: 0 };
  if (m.frieze) {
    const a0 = Math.round(o[0] / m.L);
    const na = Math.ceil((R + m.L) / m.L) + 1;
    return { a0, na, b0: 0, nb: 0 };
  }
  const det = m.v1[0] * m.v2[1] - m.v1[1] * m.v2[0];
  const a0 = Math.round((o[0] * m.v2[1] - o[1] * m.v2[0]) / det);
  const b0 = Math.round((m.v1[0] * o[1] - m.v1[1] * o[0]) / det);
  const na = Math.ceil((R * Math.hypot(m.v2[0], m.v2[1])) / Math.abs(det)) + 2;
  const nb = Math.ceil((R * Math.hypot(m.v1[0], m.v1[1])) / Math.abs(det)) + 2;
  return { a0, na, b0, nb };
}

// ---------------------------------------------------------------------------------------------------------------
// Scene generation (compatible with disc.js / pattern.js)

/**
 * Everything the pattern pane draws within radius R of the picture's centre:
 *   kind:    'E'
 *   key:     canonical wallpaper/frieze key
 *   frieze:  frieze key or null
 *   cones:   [{ f, T, p, port?, corner?, order? }] — all point-feature copies (cones, corners, o-lattice)
 *   rims:    [{ f, T, p }]                         — all band-feature copies (mirrors, crosscaps, frieze ends)
 *   rows:    [{ c, s, F, p }]                      — waist rows (for handle o)
 *   corners: subset of cones where corner === true (do NOT concat onto cones again!)
 *   lines:   [{ c?, p, t, mirror?, glide?, waist?, open? }] — infinite lines in picture coordinates
 *   segs:    [[a, b], ...]                         — bounded mirror segments (frieze vertical mirrors)
 *   glides:  [{ p, t, c? }]                        — glide reflection axes in picture coordinates
 */
export function sceneEuclid(st, R = 4) {
  const m = modelOfEuclid(st), V = st.view, Vi = invE(V), o = apply(Vi, [0, 0, 1]);
  const { a0, na, b0, nb } = latticeRange(m, o, R);
  const pad = Math.max(1.5, m.L);
  const cones = [], rims = [], rows = [], corners = [], lines = [], segs = [], glides = [];

  for (let i = a0 - na; i <= a0 + na; i++) {
    for (let j = b0 - nb; j <= b0 + nb; j++) {
      const tx = i * m.v1[0] + (m.v2 ? j * m.v2[0] : 0);
      const ty = i * m.v1[1] + (m.v2 ? j * m.v2[1] : 0);
      const Tr = move(tx, ty);

      for (const s of m.pointSites) {
        const qx = s.x + tx, qy = s.y + ty;
        if (Math.hypot(qx - o[0], qy - o[1]) > R + pad) continue;
        const T = mul(V, mul(Tr, frameE(s.x, s.y, s.ang, s.flip)));
        const entry = {
          f: s.f, T, p: [T[2], T[5], 1],
          ...(s.port ? { port: true } : {}),
          ...(s.corner ? { corner: true } : {}),
          ...(s.order ? { order: s.order } : {}),
        };
        cones.push(entry);
        if (s.corner) corners.push(entry);
      }

      for (const b of m.bandSites) {
        const bx = b.x + tx, by = b.y + ty;
        if (Math.hypot(bx - o[0], by - o[1]) > R + pad + 0.5 * b.span) continue;
        const T = mul(V, mul(Tr, frameE(b.x, b.y, b.ang, b.flip)));
        rims.push({ f: b.f, T, p: [T[2], T[5], 1], kind: b.kind });
      }
    }
  }

  // Deduplicate infinite lines by (direction, signed offset) in picture space
  const addLineFamily = (specs, target, flags) => {
    const seen = new Set();
    const Vdir = (tx, ty) => {
      let dx = V[0] * tx + V[1] * ty, dy = V[3] * tx + V[4] * ty;
      const dl = Math.hypot(dx, dy) || 1;
      dx /= dl; dy /= dl;
      if (dx < -1e-9 || (Math.abs(dx) <= 1e-9 && dy < 0)) { dx = -dx; dy = -dy; }
      return [dx, dy];
    };
    for (const ln of specs) {
      if (ln.bounded) {
        // Emit finite segments per lattice shift (e.g. vertical mirrors of *ii, 2*i, *22i)
        for (let i = a0 - na; i <= a0 + na; i++) {
          const sx = ln.x + i * m.v1[0];
          if (Math.abs(sx - o[0]) > R + pad) continue;
          const a = apply(V, [sx, ln.yMin, 1]), b = apply(V, [sx, ln.yMax, 1]);
          segs.push([a, b]);
        }
        continue;
      }
      const t = Vdir(ln.tx, ln.ty), nx = -t[1], ny = t[0];
      // Find step between parallel copies from lattice translations
      const d1 = m.rosette ? 0 : Math.abs(nx * (V[0] * m.v1[0] + V[1] * m.v1[1]) + ny * (V[3] * m.v1[0] + V[4] * m.v1[1]));
      const d2 = m.rosette ? 0 : m.v2 ? Math.abs(nx * (V[0] * m.v2[0] + V[1] * m.v2[1]) + ny * (V[3] * m.v2[0] + V[4] * m.v2[1])) : 0;
      let step = 0;
      if (d1 > 1e-7 && d2 > 1e-7) {
        // Minimal non-zero spacing of a*d1 + b*d2: ratio is always small rational (1, 1/2, 2, etc.)
        const r = Math.min(d1, d2), M = Math.max(d1, d2);
        const k = Math.round(M / r);
        step = Math.abs(M - k * r) < 1e-6 * M ? r : Math.abs(M - (k - 0.5) * r) < 1e-6 * M ? 0.5 * r : r;
      } else {
        step = Math.max(d1, d2);
      }
      const p0 = apply(V, [ln.x, ln.y, 1]);
      const baseOff = nx * p0[0] + ny * p0[1];
      if (step < 1e-7) {
        // (a rosette's line is listed wherever it is: one line through one point, and the picture may be anywhere)
        if (m.rosette || Math.abs(baseOff) <= R + pad) {
          const kKey = `${Math.round(t[0] * 1e4)},${Math.round(t[1] * 1e4)},${Math.round(baseOff * 1e4)}`;
          if (!seen.has(kKey)) {
            seen.add(kKey);
            const item = { ...(ln.c !== undefined ? { c: ln.c } : {}), p: [baseOff * nx, baseOff * ny, 1], t, ...flags };
            target.push(item);
          }
        }
      } else {
        const kMin = Math.ceil((-R - pad - baseOff) / step);
        const kMax = Math.floor((R + pad - baseOff) / step);
        for (let k = kMin; k <= kMax; k++) {
          const off = baseOff + k * step;
          const kKey = `${Math.round(t[0] * 1e4)},${Math.round(t[1] * 1e4)},${Math.round(off * 1e4)}`;
          if (seen.has(kKey)) continue;
          seen.add(kKey);
          const item = { ...(ln.c !== undefined ? { c: ln.c } : {}), p: [off * nx, off * ny, 1], t, ...flags };
          target.push(item);
        }
      }
    }
  };

  addLineFamily(m.mirrorLines, lines, { mirror: true });
  addLineFamily(m.waistLines,  lines, { waist: true });
  addLineFamily(m.openLines,   lines, { open: true });
  addLineFamily(m.glideLines,  glides, { glide: true });

  // (a rosette's point is listed however far the picture's middle is from it: there is one, and the jets stand by it)
  if (m.rosette && !cones.length && m.pointSites.length) {
    for (const s of m.pointSites) {
      const T = mul(V, frameE(s.x, s.y, s.ang, s.flip));
      const entry = { f: s.f, T, p: [T[2], T[5], 1], ...(s.port ? { port: true } : {}), ...(s.corner ? { corner: true } : {}), ...(s.order ? { order: s.order } : {}) };
      cones.push(entry);
      if (s.corner) corners.push(entry);
    }
  }

  return {
    kind: 'E',
    key: st.key,
    frieze: st.frieze || null,
    ...(m.rosette ? { rosette: { n: m.rosette.n, mirror: m.rosette.mirror, at: apply(V, [m.center[0], m.center[1], 1]) } } : {}),
    cones,
    rims,
    rows,
    corners,
    lines,
    segs,
    glides,
    cusps: [],
    ideal: [],
    tips: [],
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Unified Euclidean ray-Voronoi engine (points + lines + parabolic arches!)

function softenClosed(rs, v) {
  if (!(v > 0)) return rs.slice();
  const n = rs.length;
  const P = 12 * Math.max(1, Math.min(40, Math.ceil(v / 6)));
  const w = Math.min(0.25, v / (2 * P));
  let a = rs.slice();
  for (let p = 0; p < P; p++) {
    const b = new Array(n);
    for (let i = 0; i < n; i++) b[i] = w * a[(i + n - 1) % n] + (1 - 2 * w) * a[i] + w * a[(i + 1) % n];
    a = b;
  }
  return a;
}

function softenOpen(rs, v) {
  if (!(v > 0)) return rs.slice();
  const n = rs.length;
  const P = 12 * Math.max(1, Math.min(40, Math.ceil(v / 6)));
  const w = Math.min(0.25, v / (2 * P));
  let a = rs.slice();
  for (let p = 0; p < P; p++) {
    const b = a.slice();
    for (let i = 1; i < n - 1; i++) b[i] = w * a[i - 1] + (1 - 2 * w) * a[i] + w * a[i + 1];
    a = b;
  }
  return a;
}

/**
 * Gather all competing Voronoi neighbors (point sites and infinite/bounded band lines)
 * in the local frame `F0` (inverse `Fi`), within radius `rad` of the origin.
 */
function gatherNeighbors(m, F0, selfFeature, selfKind, rad) {
  const Fi = invE(F0);
  const o = [F0[2], F0[5]];
  const { a0, na, b0, nb } = latticeRange(m, o, rad);
  const pts = [], lines = [];
  const seenL = new Set();

  for (let i = a0 - na; i <= a0 + na; i++) {
    for (let j = b0 - nb; j <= b0 + nb; j++) {
      const tx = i * m.v1[0] + (m.v2 ? j * m.v2[0] : 0);
      const ty = i * m.v1[1] + (m.v2 ? j * m.v2[1] : 0);

      for (const s of m.pointSites) {
        const q = apply(Fi, [s.x + tx, s.y + ty, 1]);
        const d2 = q[0] * q[0] + q[1] * q[1];
        if (d2 > rad * rad) continue;
        if (selfKind === 'point' && d2 < 1e-10) continue;
        pts.push({ x: q[0], y: q[1], own: s.f === selfFeature });
      }

      for (const b of m.bandSites) {
        // Each band site represents the straight line passing through (b.x + tx, b.y + ty) with tangent (cos b.ang, sin b.ang).
        // Deduplicate identical lines (since two-sided bands share the same line!).
        const p1 = apply(Fi, [b.x + tx, b.y + ty, 1]);
        const ca = Math.cos(b.ang), sa = Math.sin(b.ang);
        let dx = Fi[0] * ca + Fi[1] * sa, dy = Fi[3] * ca + Fi[4] * sa;
        const dl = Math.hypot(dx, dy) || 1;
        dx /= dl; dy /= dl;
        // Normal n pointing toward the origin (or +y if through origin)
        let nx = -dy, ny = dx;
        let off = nx * p1[0] + ny * p1[1];
        if (off < -1e-9 || (Math.abs(off) <= 1e-9 && (ny < -1e-9 || (Math.abs(ny) <= 1e-9 && nx < 0)))) {
          nx = -nx; ny = -ny; off = -off;
        }
        // Ignore the feature's own base line (y = 0 in local band frame)
        if (selfKind === 'band' && Math.abs(off) < 1e-7 && Math.abs(nx) < 1e-7 && b.f === selfFeature) continue;
        if (off > rad) continue;
        const lKey = `${b.f}:${Math.round(nx * 1e4)},${Math.round(ny * 1e4)},${Math.round(off * 1e4)}`;
        if (seenL.has(lKey)) continue;
        seenL.add(lKey);
        lines.push({ nx, ny, c: off, own: b.f === selfFeature });
      }
    }
  }
  return { pts, lines };
}

/**
 * Evaluate exact Euclidean Voronoi distance along a ray from (ax, ay) in unit direction (vx, vy)
 * against competing points `pts` and lines `lines` (where line is { nx, ny, c } with nx*x + ny*y = c).
 */
function rayDistance(ax, ay, vx, vy, pts, lines) {
  let rOwn = RMAX, rOth = RMAX;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], dx = p.x - ax, dy = p.y - ay;
    const B = dx * vx + dy * vy;
    if (!(B > 1e-9)) continue;
    const r = (dx * dx + dy * dy) / (2 * B);
    if (p.own) { if (r < rOwn) rOwn = r; } else { if (r < rOth) rOth = r; }
  }
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    // Signed distance from (ax, ay) to line ln: d = c - (nx*ax + ny*ay) (or flipped so d >= 0)
    let nx = ln.nx, ny = ln.ny, d = ln.c - (nx * ax + ny * ay);
    if (d < 0) { nx = -nx; ny = -ny; d = -d; }
    // Ray point (ax + r vx, ay + r vy) has distance |d - r*(nx*vx + ny*vy)| to the line.
    // Equidistant from foot (distance r) when d - r*(nx*vx + ny*vy) = r => r = d / (1 + nx*vx + ny*vy).
    const D = 1 + nx * vx + ny * vy;
    if (!(D > 1e-9)) continue;
    const r = d < 1e-12 ? 0 : d / D;
    if (ln.own) { if (r < rOwn) rOwn = r; } else { if (r < rOth) rOth = r; }
  }
  return [rOwn, rOth];
}

/**
 * Ripple step for prints.js Ripples: a third of the radius of a disc with one feature's share of AREA.
 */
export function rippleStepEuclid(st) {
  const m = modelOfEuclid(st);
  if (m.rosette) return 0.25;
  if (m.frieze) return (m.L / 4) / 3;
  const active = m.features.filter((f) => f.siteKind !== 'none').length;
  return Math.sqrt(AREA / Math.max(1, active) / Math.PI) / 3;
}

function clipPolyE(poly, nx, ny, rhs) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = a[0] * nx + a[1] * ny - rhs, db = b[0] * nx + b[1] * ny - rhs;
    if (da <= 0) out.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    }
  }
  return out;
}

/** Exact half-plane clipped convex Voronoi polygon around (0, 0) against point neighbors `pts`. */
function voronoiPolyE(pts, hold, overlap, big) {
  let poly = [];
  for (let i = 0; i < 16; i++) {
    const a = (TAU * i) / 16;
    poly.push([big * Math.cos(a), big * Math.sin(a)]);
  }
  const sorted = pts.slice().sort((a, b) => (a.x * a.x + a.y * a.y) - (b.x * b.x + b.y * b.y));
  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i], d = Math.hypot(p.x, p.y);
    if (!(d > 1e-9)) continue;
    const rhs = ((p.own ? hold : overlap) * d) / 2;
    poly = clipPolyE(poly, p.x / d, p.y / d, rhs);
    if (poly.length < 3) break;
  }
  return poly;
}

/**
 * Round every corner of a convex Euclidean polygon in arc-length space (preserving full length of elongated
 * cells like stretched `o` instead of collapsing tips with polar-angle Gaussian blur).
 */
function roundConvexPolyE(poly, segsPerCorner = 6, cornerFrac = 0.25) {
  const m = poly.length;
  if (m < 3) return poly.map(([x, y]) => [x, y, 1]);
  const edges = new Array(m);
  let minEdge = Infinity;
  for (let i = 0; i < m; i++) {
    const a = poly[i], b = poly[(i + 1) % m];
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
    edges[i] = { dx, dy, len, ux: len > 1e-12 ? dx / len : 0, uy: len > 1e-12 ? dy / len : 0 };
    if (len > 1e-9 && len < minEdge) minEdge = len;
  }
  const maxStep = Math.max(0.12, 0.35 * (Number.isFinite(minEdge) ? minEdge : 0.4));
  const out = [];
  const cornersA = new Array(m), cornersB = new Array(m);
  for (let i = 0; i < m; i++) {
    const prev = edges[(i + m - 1) % m], next = edges[i];
    const s = cornerFrac * Math.min(prev.len, next.len);
    const v = poly[i];
    cornersA[i] = [v[0] - s * prev.ux, v[1] - s * prev.uy];
    cornersB[i] = [v[0] + s * next.ux, v[1] + s * next.uy];
  }
  for (let i = 0; i < m; i++) {
    const A = cornersA[i], V = poly[i], B = cornersB[i];
    for (let k = 0; k <= segsPerCorner; k++) {
      const t = k / segsPerCorner, u = 1 - t;
      const x = u * u * A[0] + 2 * u * t * V[0] + t * t * B[0];
      const y = u * u * A[1] + 2 * u * t * V[1] + t * t * B[1];
      out.push([x, y, 1]);
    }
    const nxtA = cornersA[(i + 1) % m];
    const sLen = Math.hypot(nxtA[0] - B[0], nxtA[1] - B[1]);
    const subs = Math.min(24, Math.floor(sLen / maxStep));
    for (let k = 1; k < subs; k++) {
      const t = k / subs;
      out.push([B[0] + t * (nxtA[0] - B[0]), B[1] + t * (nxtA[1] - B[1]), 1]);
    }
  }
  return out;
}

/** Subdivide a raw convex Euclidean polygon to at least `minPts` points preserving exact vertices and edge midpoints. */
function subdividePolyE(poly, minPts = 72) {
  const m = poly.length;
  if (m < 3) return poly.map(([x, y]) => [x, y, 1]);
  const perEdge = Math.max(2, 2 * Math.ceil(minPts / (2 * m)));
  const out = [];
  for (let i = 0; i < m; i++) {
    const a = poly[i], b = poly[(i + 1) % m];
    for (let k = 0; k < perEdge; k++) {
      const t = k / perEdge;
      out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), 1]);
    }
  }
  return out;
}

/** Ray distances from (0, 0) to a closed star-shaped polygon along n angles starting at phi0. */
function raysFromPolyE(poly, n, phi0) {
  const m = poly.length, out = new Array(n);
  for (let k = 0; k < n; k++) {
    const a = phi0 + (TAU * k) / n, dx = Math.cos(a), dy = Math.sin(a);
    let best = RMAX;
    for (let i = 0; i < m; i++) {
      const p0 = poly[i], p1 = poly[(i + 1) % m];
      const ex = p1[0] - p0[0], ey = p1[1] - p0[1], den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-14) continue;
      const t = (p0[0] * ey - p0[1] * ex) / den, u = (p0[0] * dy - p0[1] * dx) / den;
      if (t > 0 && u >= -1e-7 && u <= 1 + 1e-7 && t < best) best = t;
    }
    out[k] = best;
  }
  return out;
}

/**
 * Compute collars / Voronoi cells for all features of `st`, compatible with prints.js (`ringOf`,
 * `pebbleOf`, `rippleOf`) and disc.js.
 * Returns an array indexed by feature `f` (`0 .. features.length - 1`).
 */
export function collarsEuclid(st, overlap = OVERLAP, starts = null, opts = {}) {
  const m = modelOfEuclid(st);
  const own = opts.own === undefined ? OWN : opts.own;
  const hold = Math.min(own, overlap);
  const raw = !!opts.raw;
  const make = opts.make || null;
  const searchR = m.frieze ? 3 * m.L : 3.5 * Math.max(Math.hypot(m.v1[0], m.v1[1]), Math.hypot(m.v2[0], m.v2[1]));

  return m.features.map((feat, f) => {
    if (feat.siteKind === 'none') return null;

    if (feat.siteKind === 'point') {
      const s0 = m.pointSites.find((s) => s.f === f);
      if (!s0) return null;
      const F0 = frameE(s0.x, s0.y, s0.ang, s0.flip);
      const { pts, lines } = gatherNeighbors(m, F0, f, 'point', searchR);
      const ord = feat.order && Number.isFinite(feat.order) ? feat.order : 1;
      const phi0 = (starts && (Array.isArray(starts) ? starts[f] : starts[feat.key])) || 0;
      let minOwn = RMAX, minOth = RMAX;
      if (lines.length === 0 && pts.length >= 3) {
        for (let i = 0; i < pts.length; i++) {
          const d = Math.hypot(pts[i].x, pts[i].y) / 2;
          if (pts[i].own) { if (d < minOwn) minOwn = d; } else if (d < minOth) minOth = d;
        }
        const room = { own: minOwn, oth: minOth, hold, overlap };
        const clipped = voronoiPolyE(pts, hold, overlap, Math.max(RMAX, searchR));
        const rounded = raw ? subdividePolyE(clipped, RING_N) : roundConvexPolyE(clipped, 6, 0.25);
        if (make) {
          const n = ord * Math.max(1, Math.round((ord === 1 ? 144 : RING_N) / ord));
          const w = TAU / n;
          const rs = raysFromPolyE(clipped, n, phi0);
          const roundRs = raw ? rs : raysFromPolyE(rounded, n, phi0);
          return make({
            kind: 'cone', key: feat.key, order: ord, n, open: false, rs,
            round: () => roundRs.slice(),
            gap: (r) => w * r,
            reach: (r) => r,
            pt: (k, r) => { const a = phi0 + w * k; return [r * Math.cos(a), r * Math.sin(a), 1]; },
          });
        }
        let reach = 0, perim = 0;
        for (let i = 0; i < rounded.length; i++) {
          const a = rounded[i], b = rounded[(i + 1) % rounded.length];
          const rr = Math.hypot(a[0], a[1]);
          if (rr > reach) reach = rr;
          perim += Math.hypot(b[0] - a[0], b[1] - a[1]);
        }
        rounded.open = false;
        rounded.reach = reach;
        rounded.room = room;
        rounded.rib = ribOf(room, overlap, own);
        rounded.fine = true;
        rounded.h = perim / Math.max(1, rounded.length);
        return rounded;
      }
      const n = ord * Math.max(1, Math.round(RING_N / ord));
      const w = TAU / n;
      const rs = new Array(n);
      for (let k = 0; k < n; k++) {
        const a = phi0 + w * k;
        const [rOwn, rOth] = rayDistance(0, 0, Math.cos(a), Math.sin(a), pts, lines);
        if (rOwn < minOwn) minOwn = rOwn;
        if (rOth < minOth) minOth = rOth;
        rs[k] = Math.min(hold * rOwn, overlap * rOth);
      }
      const room = { own: minOwn, oth: minOth, hold, overlap };
      const blur = ((ROUND * n) / TAU) ** 2;
      const pt = (k, r) => {
        const a = phi0 + w * k;
        return [r * Math.cos(a), r * Math.sin(a), 1];
      };

      if (make) {
        return make({
          kind: 'cone', key: feat.key, order: ord, n, open: false, rs,
          round: (a) => (raw ? a.slice() : softenClosed(a, blur)),
          gap: (r) => w * r,
          reach: (r) => r,
          pt,
        });
      }
      const sm = raw ? rs : softenClosed(rs, blur);
      const poly = sm.map((r, k) => pt(k, r));
      poly.open = false;
      poly.reach = Math.max(...sm);
      poly.room = room;
      poly.rib = ribOf(room, overlap, own);
      poly.fine = true;
      poly.h = w * 0.7 * poly.reach;
      return poly;
    }

    // Band feature (mirror, crosscap, or frieze open end)
    const b0 = m.bandSites.find((b) => b.f === f);
    if (!b0) return null;
    const F0 = frameE(b0.x, b0.y, b0.ang, b0.flip);
    const { pts, lines } = gatherNeighbors(m, F0, f, 'band', searchR);
    const N = BAND_N, span = b0.span, h = span / N;
    const u0 = -0.5 * span;
    const rs = new Array(N + (b0.bounded ? 1 : 0));
    let minOwn = RMAX, minOth = RMAX;
    for (let k = 0; k < rs.length; k++) {
      const u = u0 + k * h;
      const [rOwn, rOth] = rayDistance(u, 0, 0, 1, pts, lines);
      if (rOwn > 1e-6 && rOwn < minOwn) minOwn = rOwn;
      if (rOth > 1e-6 && rOth < minOth) minOth = rOth;
      rs[k] = Math.min(hold * rOwn, overlap * rOth);
    }
    const room = { own: minOwn, oth: minOth, hold, overlap };
    const blur = (SOFT / h) ** 2;
    const pt = (k, r) => [u0 + k * h, r, 1];
    const roundFn = (a) => (raw ? a.slice() : b0.bounded ? softenOpen(a, blur) : softenClosed(a, blur));

    if (make) {
      // prints.js expects rs of length n for open bands (pt(k, rs[k % n]) for k = 0..n)
      const rsPrint = b0.bounded ? rs.slice(0, N) : rs;
      return make({
        kind: 'band', key: feat.key, n: N, open: true, rs: rsPrint,
        round: roundFn,
        gap: () => h,
        reach: (r) => r,
        i0: 0,
        floor: 0,
        pt,
      });
    }
    const sm = roundFn(rs);
    const poly = [];
    for (let k = 0; k <= N; k++) poly.push(pt(k, b0.bounded ? sm[k] : sm[k % N]));
    poly.open = true;
    poly.reach = Math.max(...sm);
    poly.room = room;
    poly.rib = ribOf(room, overlap, own);
    poly.fine = true;
    poly.h = h;
    poly.i0 = 0;
    if (!b0.bounded) {
      poly.prev = pt(-1, sm[N - 1]);
      poly.next = pt(N + 1, sm[1 % N]);
    }
    return poly;
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Commas (Euclidean pinwheels, kaleidoscopes, and band commas)

/** How large a rosette's figure of commas is drawn (the size the commas are made at; its ring is 0.6 of this). */
const ROSETTE_COMMA = 2.4;

function commaPolysE(order, size) {
  const p = order;
  const rh = 0.6 * size;
  const a = Math.min(0.38 * rh, (1.9 * rh) / p);
  const sweep = Math.min(2.0, (0.94 * TAU) / p);
  const out = [];
  const at = (r, phi) => [r * Math.cos(phi), r * Math.sin(phi), 1];
  for (let k = 0; k < p; k++) {
    const base = (TAU * k) / p, poly = [], N = 12;
    for (let i = 0; i <= N; i++) { const u = i / N, w = a * Math.pow(1 - u, 1.25); poly.push(at(rh * (1 - 0.08 * u) + w, base + sweep * u)); }
    for (let i = N; i >= 0; i--) { const u = i / N, w = a * Math.pow(1 - u, 1.25); poly.push(at(rh * (1 - 0.08 * u) - w, base + sweep * u)); }
    for (let i = 1; i < 6; i++) { const t = Math.PI + (Math.PI * i) / 6, hx = rh + a * Math.cos(t), hy = a * Math.sin(t) * 0.9; poly.push(at(Math.hypot(hx, hy), base + Math.atan2(hy, hx))); }
    out.push(poly);
  }
  return out;
}

function kaleidoPolysE(order, size) {
  const p = order, w = Math.PI / p, rh = 0.6 * size;
  const a = Math.min(0.34 * rh, 0.22 * rh * w);
  const phi0 = 1.25 * (a / rh), sweep = Math.max(0.05, w - 2 * phi0), N = 10;
  const at = (r, phi) => [r * Math.cos(phi), r * Math.sin(phi), 1];
  const one = (base, hand) => {
    const poly = [];
    for (let i = 0; i <= N; i++) { const u = i / N, v = a * Math.pow(1 - u, 1.25); poly.push(at(rh * (1 - 0.08 * u) + v, base + hand * (phi0 + sweep * u))); }
    for (let i = N; i >= 0; i--) { const u = i / N, v = a * Math.pow(1 - u, 1.25); poly.push(at(rh * (1 - 0.08 * u) - v, base + hand * (phi0 + sweep * u))); }
    for (let i = 1; i < 6; i++) { const t = Math.PI + (Math.PI * i) / 6, hx = rh + a * Math.cos(t), hy = a * Math.sin(t) * 0.9; poly.push(at(Math.hypot(hx, hy), base + hand * (phi0 + Math.atan2(hy, hx)))); }
    return poly;
  };
  const out = [];
  for (let k = 0; k < p; k++) { out.push(one((TAU * k) / p, 1)); out.push(one((TAU * k) / p, -1)); }
  return out;
}

/**
 * Commas for any extended Euclidean wallpaper or frieze:
 *   { frames: [mat3 per feature], polys: [[poly, ...] | null per feature], size: [number per feature], usesRims: [bool per feature] }
 * Point features attach to sc.cones (byF[f]); band features (when no point features exist, or as band commas)
 * attach to sc.rims (r.f === f), where det(r.T) = -1 automatically mirrors/glides the comma chirality!
 */
export function commasEuclid(st, style = 'commas') {
  const m = modelOfEuclid(st);
  const cols = collarsEuclid(st, 1, null, { own: 1, raw: true });
  const ID = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const frames = [], polys = [], size = [], usesRims = [], under = [];
  const hasPoints = m.pointSites.length > 0;
  // (a print of motifs.js: the same places and sizes, its own figure there and the figure's dark edge under it)
  const motif = isMotif(style);
  const cone = (order, sz) => { if (!motif) { polys.push(commaPolysE(order, sz)); under.push(null); return; } const got = figureOn(style, order, sz, 'E'); polys.push(got.polys); under.push(got.under); };
  const corner = (order, sz) => { if (!motif) { polys.push(kaleidoPolysE(order, sz)); under.push(null); return; } const got = kaleidoOn(style, order, sz, 'E'); polys.push(got.polys); under.push(got.under); };
  // (the plane with no symmetry at all: one comma, in the dot's colour, where the picture's own point stands)
  if (m.rosette && m.rosette.n < 2 && !m.rosette.mirror) {
    cone(1, ROSETTE_COMMA);
    return { frames: [ID], polys, size: [ROSETTE_COMMA], usesRims: [false], lone: true, under };
  }

  m.features.forEach((feat, f) => {
    const col = cols[f];
    if (!col || feat.siteKind === 'none') {
      frames.push(ID); polys.push(null); under.push(null); size.push(0); usesRims.push(false);
      return;
    }
    const minWall = Math.min(col.room ? col.room.own : 0.6, col.room ? col.room.oth : 0.6);
    // (a rosette is its one figure: it is drawn large, about the one point there is)
    const sz = m.rosette ? ROSETTE_COMMA : Math.max(0.16, Math.min(0.65, 0.72 * minWall));
    if (feat.siteKind === 'point') {
      frames.push(ID);
      if (feat.kind === 'corner') corner(feat.order, sz);
      else if (feat.kind === 'cone') cone(feat.order, sz);
      else cone(1, sz);                                                     // (a lattice point of the torus o: one figure a cell)
      size.push(sz);
      usesRims.push(false);
    } else {
      // Band feature: draw a band comma on pure-band groups (**, *x, xx, ii, ix, i*, *ii)
      // so the comma's symmetry matches the exact wallpaper/frieze group without cluttering cone groups.
      if (hasPoints) {
        frames.push(ID); polys.push(null); under.push(null); size.push(0); usesRims.push(false);
      } else {
        const offY = m.rosette ? 0.42 * ROSETTE_COMMA : Math.max(0.12, Math.min(0.5, 0.52 * minWall));
        const bSz = m.rosette ? 0.62 * ROSETTE_COMMA : Math.max(0.14, Math.min(0.45, 0.68 * offY));
        frames.push(move(0, offY));
        cone(1, bSz);
        size.push(bSz);
        usesRims.push(true);
      }
    }
  });
  return { frames, polys, size, usesRims, under };
}

// ---------------------------------------------------------------------------------------------------------------
// Weave (shortest primitive lattice geodesics for wallpapers, periodic strip bands for friezes)

export function weaveEuclid(st, opts = {}) {
  const m = modelOfEuclid(st);
  const CUT = opts.CUT || 1.9, FADE0 = opts.FADE0 || 1.35, MARGIN = opts.MARGIN === undefined ? 0.2 : opts.MARGIN, W0 = opts.W0 || 0.055;
  const reach = CUT + MARGIN;

  if (m.rosette) {
    return {
      kind: 'E', key: st.key, frieze: null, opt: { CUT, FADE0, MARGIN, W0 },
      CUT, MARGIN, W0, cut: CUT, fade0: FADE0, stale: 0, capped: null, fresh: true,
      lmin: 1, D: 1, classes: [],
      walk: { L: 0, tiles: 0, round: 0, passes: 1, ms: 0, dropped: 0, rough: 0 },
    };
  }

  if (m.frieze) {
    const h = 0.5 * m.L;
    const classes = [
      { key: 'axis', len: m.L, len0: m.L, simple: true, glide: false, mirror: false, v: [m.L, 0], yList: [0], color: PARTS[0], born: false, lost: false },
      { key: 'band', len: m.L * 1.15, len0: m.L * 1.15, simple: true, glide: false, mirror: false, v: [m.L, 0], yList: [0.5 * h, -0.5 * h], color: PARTS[1], born: false, lost: false },
    ];
    if (m.key === '*ii' || m.key === '2*i' || m.key === '*22i') {
      classes.push({ key: 'rung', len: m.L * 1.25, len0: m.L * 1.25, simple: true, glide: false, mirror: true, v: [0, m.L], xStep: 0.5 * m.L, yMin: -h, yMax: h, color: PARTS[2], born: false, lost: false });
    }
    return {
      kind: 'E', key: st.key, frieze: st.frieze, opt: { CUT, FADE0, MARGIN, W0 },
      CUT, MARGIN, W0, cut: CUT, fade0: FADE0, stale: 0, capped: null, fresh: true,
      lmin: m.L, D: m.L * m.L, classes,
      walk: { L: m.L * reach, tiles: 0, round: 0, passes: 1, ms: 0, dropped: 0, rough: 0 },
    };
  }

  const v1 = m.v1, v2 = m.v2, D = m.det;
  const first = Math.min(Math.hypot(v1[0], v1[1]), Math.hypot(v2[0], v2[1]));
  const far = reach * first * (1 + 1e-9);
  const A = Math.min(12, Math.ceil((far * Math.hypot(v2[0], v2[1])) / D) + 1);
  const B = Math.min(12, Math.ceil((far * Math.hypot(v1[0], v1[1])) / D) + 1);
  const list = [];
  for (let a = 0; a <= A; a++) {
    for (let b = a === 0 ? 1 : -B; b <= B; b++) {
      if (gcd(a, b) !== 1) continue;
      const v = [a * v1[0] + b * v2[0], a * v1[1] + b * v2[1]];
      const len = Math.hypot(v[0], v[1]);
      if (len <= far) {
        // Spacing between parallel bands in the orbifold's tiling
        const sub = m.pgOrder >= 6 ? 2 : m.pgOrder >= 4 ? 2 : 1;
        list.push({
          key: a + ',' + b, len, len0: len, simple: true, glide: false, mirror: false,
          cut: st.key === 'o' && a === 1 && b === 0 ? 1 : undefined,
          v, step: D / (sub * len),
          born: false, lost: false,
        });
      }
    }
  }
  list.sort((p, q) => p.len - q.len);
  const lmin = list.length ? list[0].len : 1;
  const kept = list.filter((c) => c.len <= reach * lmin * (1 + 1e-9));
  kept.forEach((c, idx) => { c.color = PARTS[idx % PARTS.length]; });
  return {
    kind: 'E', key: st.key, frieze: null, opt: { CUT, FADE0, MARGIN, W0 },
    CUT, MARGIN, W0, cut: CUT, fade0: FADE0, stale: 0, capped: null, fresh: true,
    lmin, D, classes: kept,
    walk: { L: far, tiles: 0, round: 0, passes: 1, ms: 0, dropped: 0, rough: 0 },
  };
}

/**
 * Visible weave lines in picture coordinates within radius R, matching weave.js `linesFlat` format:
 *   [{ p: [x, y, 1], t: [tx, ty], k, color, half, a?, b? }]
 */
export function linesWeaveEuclid(st, W, R = 4) {
  const V = st.view, a = V[0], b = V[1], c = V[3], d = V[4], dt = a * d - b * c;
  const ox = (b * V[5] - d * V[2]) / dt, oy = (c * V[2] - a * V[5]) / dt;
  const smooth = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
  const out = [];

  W.classes.forEach((cls, k) => {
    const x = cls.len / W.lmin;
    const half = W.W0 * (1 - smooth((x - W.fade0) / (W.cut - W.fade0)));
    if (!(half > 0)) return;

    if (W.frieze) {
      if (cls.yList) {
        const t = [a, c];
        for (const y0 of cls.yList) {
          const p = apply(V, [ox, y0, 1]);
          if (Math.hypot(p[0], p[1]) <= R + 1) out.push({ p, t, k, color: cls.color, half });
        }
      } else if (cls.xStep) {
        const t = [b, d];
        const jMin = Math.floor((ox - R - 1) / cls.xStep), jMax = Math.ceil((ox + R + 1) / cls.xStep);
        for (let j = jMin; j <= jMax; j++) {
          const x0 = j * cls.xStep;
          const pA = apply(V, [x0, cls.yMin, 1]), pB = apply(V, [x0, cls.yMax, 1]);
          const p = [0.5 * (pA[0] + pB[0]), 0.5 * (pA[1] + pB[1]), 1];
          out.push({ p, t, k, color: cls.color, half, a: pA, b: pB });
        }
      }
      return;
    }

    const ux = cls.v[0] / cls.len, uy = cls.v[1] / cls.len, nx = -uy, ny = ux;
    const step = cls.step || W.D / cls.len;
    const co = nx * ox + ny * oy;
    const t = [a * ux + b * uy, c * ux + d * uy];
    const np = [a * nx + b * ny, c * nx + d * ny];
    const jMin = Math.ceil((co - R) / step), jMax = Math.floor((co + R) / step);
    for (let j = jMin; j <= jMax; j++) {
      const e = j * step - co;
      out.push({ p: [e * np[0], e * np[1], 1], t, k, color: cls.color, half });
    }
  });
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Picking & URL state encoding / decoding

export function pickEuclid(st, sc, x, rC = 0.42, rL = 0.14) {
  if (!sc || !x) return null;
  let best = null;
  for (const c of sc.cones || []) {
    const d = Math.hypot(c.p[0] - x[0], c.p[1] - x[1]);
    if (d < rC && (!best || d < best.d)) best = { d, hit: { f: c.f } };
  }
  if (!best) {
    for (const l of sc.lines || []) {
      if (l.c === undefined) continue;
      const d = Math.abs((x[0] - l.p[0]) * -l.t[1] + (x[1] - l.p[1]) * l.t[0]);
      if (d < rL && (!best || d < best.d)) best = { d, hit: { c: l.c } };
    }
  }
  return best ? best.hit : null;
}

const num = (v) => String(Math.round(v * 1e5) / 1e5);
const fine = (v) => String(Math.round(v * 1e7) / 1e7);

export function encodeEuclid(st) {
  const meta = metaOf(st.key);
  if (!meta || meta.dim === 0) return '';
  if (meta.hasTwist) return `&e=${num(st.len)}_${num(st.tw)}`;
  return `&e=${num(st.len)}`;
}

export function decodeEuclid(st, q) {
  if (!q) return st;
  const e = typeof q.get === 'function' ? q.get('e') : q.e;
  if (e) {
    const parts = String(e).split('_').map(Number);
    if (Number.isFinite(parts[0])) setLengthEuclid(st, parts[0]);
    if (parts.length > 1 && Number.isFinite(parts[1])) setTwistEuclid(st, parts[1]);
  }
  const v = typeof q.get === 'function' ? q.get('v') : q.v;
  if (v) applyViewEuclid(st, v);
  return st;
}

export function viewTokenEuclid(st) {
  const V = st.view;
  if (!V || !V.every(Number.isFinite)) return '';
  return `${fine(V[2])}_${fine(V[5])}_${fine(Math.atan2(V[3], V[0]))}` + (V[0] * V[4] - V[1] * V[3] < 0 ? '_f' : '');
}

export function applyViewEuclid(st, token) {
  const t = String(token || '').split('_'), n = t.map(Number);
  if (t.length < 3 || !n.slice(0, 3).every(Number.isFinite)) return false;
  const c = Math.cos(n[2]), s = Math.sin(n[2]), f = t[3] === 'f' ? -1 : 1;
  st.view = [c, -s * f, n[0], s, c * f, n[1], 0, 0, 1];
  return true;
}
