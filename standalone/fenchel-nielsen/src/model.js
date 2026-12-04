// model.js — one surface with cone points and handles, hyperbolic or flat, behind one set of verbs for the page.
//
//   const m = makeModel([3, 3, 3, 3]);          m.kind is 'H' (hyperbolic) or 'E' (2222)
//   makeModel({ orders: [3, 3], handles: 1 })   o33: a handle is two features, its ends o- and o+
//   featuresOf(m)    the features in the order of their colours: [{ i, key, end, kind, name, color }]
//   cutsOf(m)        the cuts the person has made, oldest first: [{ id, len, tw, parts: [[f..], [f..]] }]
//   piecesOf(m)      what they part the surface into: [{ ends: [{ f } | { c }] }]
//   canCut / preview / doCut / doJoin, setLen / setTw / rangeOf, pan, encode / decode

import { I3, mul, inv, det, tx, rot, apply, frameToward, dist, fromDisc, posOf, toOrigin, tidy, ORIGIN } from './hyp.js';
import { defaultState, geometry, reposition, pieces, partOf, partKeys, setLength, setTwist, moveView, reroot, isHyperbolic, areaOf, cusped, funnelled, funnelAt, checkState, centreView, conePoint, tileHere, LEN_MIN, LEN_MAX, LEN_FLOOR, LEN_CEIL } from './tree.js';
import { canCut, findArc, cut, join, CUT_LEN_MAX } from './carve.js';
import { isFlat, defaultFlat, piecesFlat, canCutFlat, findArcFlat, cutFlat, joinFlat, setLengthFlat, setTwistFlat, move, conePointFlat, modelOf, FLAT_LEN_MIN, FLAT_LEN_MAX } from './flat.js';

export const LETTERS = 'PQRSTUVW';
export const MAX_CONES = 8;
/** A feature is a cone point or one end of a handle; a surface here has eight at most (one colour each). */
export const MAX_FEATURES = 8;
/** One colour per feature, for good: its print in the pattern, its mark on the surface, its name. */
export const COLORS = ['#0072B2', '#D55E00', '#009E73', '#882E72', '#E69F00', '#56B4E9', '#CC79A7', '#8C6D1F'];
/** Cuts are drawn in ink; they are told apart by their number. */
export const CUT_INK = '#22222a';

/**
 * Read a signature: handles (o), the orders of the cone points (digits 2..9, or ∞ for a cusp), then a * for each
 * mirror; spaces, commas and dots are skipped. { orders, handles, mirrors: [[corner orders], ...] } or { error }.
 * An ∞ is an order like any other (Chaim Goodman-Strauss's suggestion, in a call of Tue 1 Dec 2026); it is also read as the letter i, or inf, which any keyboard has (his ask of
 * that day: "maybe with an easier way to enter it"), and an address writes it so.
 * An ∞ may also stand after a *, among the corners of a mirror (his ask of Tue 1 Dec 2026, by an advice he passed
 * on: 22*∞, o*∞, 33*2∞): a corner at infinity, where two lines of the mirror run to one point of the rim. What is
 * asked of a signature is only what the mathematics asks: a hyperbolic surface, with three features at least.
 * An f is an OPEN FUNNEL (his ask of Wed 2 Dec 2026: "Find way to incorporate specifying open funnels ... as a valid
 * input"): an end of the surface that flares out to infinity beyond a closed geodesic, its cuff. It is written among
 * the cone points, before any *: 22f, 23f, fff, of, 2f*. (Orbifold notation has no letter for it: a funnel is a
 * boundary that nothing is reflected in, where a * is one that everything is. The page that listed what was missing
 * proposed F or b.) With a funnel the surface has no area to count: 22f is hyperbolic, where 22* is flat.
 */
/**
 * The seven friezes: ∞∞, ∞×, ∞∗, ∗∞∞, 22∞, 2∗∞, ∗22∞, the flat signatures with an ∞ in them. Which one a typed text
 * is, by the key Two features, two handles opens it with (its frieze.js: ii, ix, i*, *ii, 22i, 2*i, *22i), or null.
 * The order typed does not matter (2∞2 is 22∞; a mirror's corners 2∞2 are 22∞ turned round).
 */
export const FRIEZES = { ii: '∞∞', ix: '∞×', 'i*': '∞∗', '*ii': '∗∞∞', '22i': '22∞', '2*i': '2∗∞', '*22i': '∗22∞' };
export function friezeOf(text) {
  const t = String(text || '').replace(/[\s,.·]/g, '').replace(/∗/g, '*').replace(/infinity|inf/gi, '∞').replace(/i/gi, '∞');
  if (/^(∞[x×]|[x×]∞)$/i.test(t)) return 'ix';
  if (!/^[2∞*]+$/.test(t)) return null;
  const [head, ...tails] = t.split('*'), sorted = (x) => [...x].sort().join('');
  if (tails.length > 1) return null;
  const h = sorted(head), c = tails.length ? sorted(tails[0]) : null;
  if (c === null) return h === '∞∞' ? 'ii' : h === '22∞' ? '22i' : null;
  if (h === '∞' && c === '') return 'i*';
  if (h === '' && c === '∞∞') return '*ii';
  if (h === '2' && c === '∞') return '2*i';
  if (h === '' && c === '22∞') return '*22i';
  return null;
}

export function parseSignature(text) {
  const t = String(text || '').replace(/[\s,.·]/g, '').replace(/∗/g, '*').replace(/infinity|inf/gi, '∞').replace(/i/gi, '∞');
  if (!t) return { error: '' };
  // A frieze (his note of Wed 2 Dec 2026: "the Fenchel-Nielsen is rejecting my frieze groups, and it should probably
  // add them"). It is flat, with an end at infinity, and has three features at most: there is nothing to cut, and
  // this page has no picture for it yet. All seven are named as what they are, and the page links each to Two
  // features, two handles, which draws it (`frieze`: the key that page opens it with).
  const fz = friezeOf(t);
  if (fz) return { frieze: fz, error: t + ' is flat: its pattern is a frieze, a strip, which this page does not draw' + (fz === '2*i' ? '. With one more cone point it is hyperbolic: 22*∞' : fz === '22i' ? '. Raise a 2' : '') };
  if (/[x×]/i.test(t)) return { error: 'crosscaps are not cut on this page: they are on the Orbifold editor' };
  if (!/^[oO2-9∞*fF]+$/.test(t)) return { error: 'type handles (o), the orders of the cone points (2 to 9, or ∞: the letter i), funnels (f) and mirrors (*): 2345, o33, 33*, 23∞, 22f' };
  const [head0, ...tails] = t.split('*');
  if (tails.some((x) => /o/i.test(x))) return { error: 'write the handles first: o33*, not 33*o' };
  if (tails.some((x) => /f/i.test(x))) return { error: 'write a funnel (f) before the first *: 23f*, not 23*f (after a * stand the corners of that mirror)' };
  const funnels = (head0.match(/f/gi) || []).length, head = head0.replace(/f/gi, '');
  // (an ∞ after a *: a corner of a mirror at infinity, where two of its lines run to one point of the rim and never meet)
  const ord = (ch) => (ch === '∞' ? Infinity : Number(ch));
  const handles = (head.match(/o/gi) || []).length, orders = [...head.replace(/o/gi, '')].map(ord), mirrors = tails.map((x) => [...x].map(ord));
  const feats = orders.length + 2 * handles + mirrors.length + funnels;
  if (mirrors.some((c) => c.length > 6)) return { error: 'six corners at most on a mirror on this page' };
  // (2*∞, *∞∞: flat, the frieze groups; with two features at most there is no neck, and nothing to cut)
  if (mirrors.some((c) => c.includes(Infinity)) && feats < 3 && !handles && Math.abs(areaOf(orders, 0, mirrors)) < 1e-9) return { error: t + ' is flat: its pattern is a frieze, a strip, which this page does not draw' + (orders.length === 1 && mirrors.length === 1 ? '. With one more cone point it is hyperbolic: ' + orderText(orders[0]) + '2*' + mirrors[0].map(orderText).join('') : '') };
  if (mirrors.some((c) => c.length) && feats < 3) return { error: t + ' has a mirror with corners (a crown) and less than three features: such a crown has no neck to cut round (polygons like *2345 are on the Orbifold editor)' };
  if (handles === 1 && feats === 2) return { error: 'o alone is flat: a torus, with nothing to cut it into (it is on The twist of o)' };
  // (ff: a cylinder, flaring both ways from its one closed geodesic; 2f, f: no closed geodesic at all, so no funnel)
  if (funnels && feats < 3) return { error: (funnels === 2 ? 'ff is a cylinder round one closed geodesic, with nothing to cut. ' : '') + 'Three features at least (a cone point is one, a funnel one, a mirror one, a handle two): 22f, 2ff, of' };
  if (feats < 3) return { error: 'three features at least (a cone point is one, a mirror one, a handle two)' };
  if (feats > MAX_FEATURES) return { error: 'eight features at most on this page (a cone point is one, a mirror one, a funnel one, a handle two)' };
  if (funnels) {
    // (with a funnel every surface of three features or more is hyperbolic: the least, 22f, has a core with no area)
    if (!isHyperbolic(orders, handles, [...Array.from({ length: funnels }, () => []), ...mirrors], funnels)) return { error: t + ' is not hyperbolic' };
    return { orders, handles, mirrors, funnels };
  }
  if (!handles && !mirrors.length && isFlat(orders)) return { orders, handles: 0, mirrors: [] };
  if (!handles && !mirrors.length && orders.length === 3 && orders.filter((p) => p === 2).length === 2 && orders.includes(Infinity)) return { error: t + ' is flat: its pattern is a frieze, a strip, which this page does not draw. Raise a 2' };
  if (!isHyperbolic(orders, handles, mirrors)) return { error: t + ' is not hyperbolic (its features take up too little): add a feature or raise an order' };
  return { orders, handles, mirrors };                                    // (funnels: only when there are some)
}

/**
 * A model of a signature: makeModel([3, 3, 3, 3]) or makeModel({ orders: [3, 3], handles: 1, mirrors: [[], [2, 3]] })
 * (a mirror: the orders of its corners), or with funnels: 2 (the number of open funnels).
 */
export function makeModel(sig) {
  const orders = Array.isArray(sig) ? sig : sig.orders, H = Array.isArray(sig) ? 0 : sig.handles || 0, mirrors = Array.isArray(sig) ? [] : sig.mirrors || [], F = Array.isArray(sig) ? 0 : sig.funnels || 0;
  if (!H && !mirrors.length && !F && isFlat(orders)) return { kind: 'E', st: defaultFlat() };
  const st = defaultState(orders, H, mirrors, F);
  reroot(st);
  return { kind: 'H', st, geo: geometry(st) };
}
export const refresh = (m) => { if (m.kind === 'H') m.geo = geometry(m.st); return m; };
export const refreshView = (m) => { if (m.kind === 'H') m.geo = m.geo ? reposition(m.geo, m.st) : geometry(m.st); return m; };
export const ordersOf = (m) => m.st.orders;
/** The corners of each mirror, in the order of the mirrors: [] for a mirror with none. */
const mirrorsIn = (st) => Array.from({ length: st.B || 0 }, (_, k) => ((st.crowns || [])[k] ? st.crowns[k].corners.map((j) => st.corners[j]) : []));
/** How many open funnels (they are the first of the state's mirrors). */
export const funnelsOf = (m) => (m.kind === 'H' ? m.st.F || 0 : 0);
export const sigOf = (m) => ({ orders: m.st.orders.slice(), handles: m.st.H || 0, mirrors: m.kind === 'H' ? mirrorsIn(m.st).slice(m.st.F || 0) : [], ...(funnelsOf(m) ? { funnels: funnelsOf(m) } : {}) });
/** An order as it is written: a digit, or ∞ for a cusp. */
export const orderText = (p) => (p === Infinity ? '∞' : String(p));
export const sigText = (m) => 'o'.repeat(m.st.H || 0) + m.st.orders.map(orderText).join('') + 'f'.repeat(funnelsOf(m)) + (m.kind === 'H' ? mirrorsIn(m.st).slice(m.st.F || 0).map((c) => '*' + c.map(orderText).join('')).join('') : '');
/** The signature as an address writes it: i for ∞ (Spacesheep's viewer takes letters and digits into its own bar, and no ∞). */
export const sigToken = (m) => sigText(m).replace(/∞/g, 'i');   // (a funnel is its f)
export const nameOf = (m, f) => LETTERS[f] + orderText(m.st.orders[f]);
const SUB = '₀₁₂₃₄₅₆₇₈₉';
/**
 * The features, in the order of their colours: the cone points, the two ends of each handle (o- and o+), the mirrors.
 * A mirror with corners is a crown: its feature is the neck it hangs by. An open funnel is its cuff (kind 'funnel').
 * Each { i, key, end, kind: 'cone' | 'port' | 'funnel' | 'mirror' | 'crown', name, color } (end: what the engine calls it).
 */
export function featuresOf(m) {
  // (a cone point of order infinity is a cusp: kind 'cusp')
  const out = m.st.orders.map((p, f) => ({ key: 'f' + f, end: { f }, kind: p === Infinity ? 'cusp' : 'cone', order: p, name: LETTERS[f] + orderText(p) }));
  if (m.kind === 'H') {
    const H = m.st.H || 0, waists = Object.entries(m.st.cuts).filter(([, c]) => c.o !== undefined).sort((a, b) => a[1].o - b[1].o);
    for (const [id, c] of waists) for (const s of [0, 1]) out.push({ key: 'c' + id + (s ? '+' : '-'), end: { c: Number(id), s }, kind: 'port', o: c.o, cut: Number(id), name: 'o' + (H > 1 ? SUB[c.o + 1] : '') + (s ? '⁺' : '⁻') });
    // a mirror; or a mirror with corners, a crown, which is the neck it hangs by
    const mirrors = Object.entries(m.st.cuts).filter(([, c]) => c.mir !== undefined || c.crown !== undefined).sort((a, b) => (a[1].mir ?? a[1].crown) - (b[1].mir ?? b[1].crown)), plain = mirrors.filter(([, c]) => c.mir !== undefined && !c.open).length, flared = mirrors.filter(([, c]) => c.open).length;
    for (const [id, c] of mirrors) {
      // (an open funnel: a mirror's cuff with nothing reflected in it; f, and with several f₁ f₂ ...)
      if (c.open) out.push({ key: 'c' + id, end: { c: Number(id) }, kind: 'funnel', mir: c.mir, cut: Number(id), name: 'f' + (flared > 1 ? SUB[mirrors.filter(([, q]) => q.open && q.mir <= c.mir).length] : '') });
      else if (c.mir !== undefined) out.push({ key: 'c' + id, end: { c: Number(id) }, kind: 'mirror', mir: c.mir, cut: Number(id), name: '∗' + (plain > 1 ? SUB[mirrors.filter(([, q]) => q.mir !== undefined && !q.open && q.mir <= c.mir).length] : '') });
      else out.push({ key: 'c' + id, end: { c: Number(id) }, kind: 'crown', crown: c.crown, cut: Number(id), corners: m.st.crowns[c.crown].corners.slice(), orders: m.st.crowns[c.crown].corners.map((j) => m.st.corners[j]), name: '∗' + m.st.crowns[c.crown].corners.map((j) => orderText(m.st.corners[j])).join('') });
    }
    // two crowns with the same corners are told apart by a number on the star, as two mirrors are (2*2*2: ∗₁2 and ∗₂2)
    const crowns = out.filter((x) => x.kind === 'crown'), base = crowns.map((x) => x.name);
    crowns.forEach((x, i) => { if (base.filter((b) => b === base[i]).length > 1) x.name = '∗' + SUB[base.slice(0, i + 1).filter((b) => b === base[i]).length] + base[i].slice(1); });
  }
  out.forEach((x, i) => { x.i = i; x.color = COLORS[i % COLORS.length]; });
  return out;
}

/** Feature keys in the order of the features: the cone points by number, then the cuts that are features by number (waists come before mirrors), o- before o+. */
const byFeature = (a, b) => (a[0] === b[0] ? (a[0] === 'f' ? Number(a.slice(1)) - Number(b.slice(1)) : parseInt(a.slice(1), 10) - parseInt(b.slice(1), 10) || (a.endsWith('-') ? -1 : 1)) : a[0] === 'f' ? -1 : 1);
export function cutsOf(m) {
  if (m.kind === 'E') return m.st.vis ? [{ id: 1, len: m.st.len, tw: m.st.tw, born: m.st.vis, parts: [m.st.pair.slice().sort(), m.st.other.slice().sort()], sides: [m.st.pair.slice().sort().map((f) => 'f' + f), m.st.other.slice().sort().map((f) => 'f' + f)] }] : [];
  // (a handle's waist is among them from the start, with o = the handle's number; sides: the features on either side, by key)
  return Object.entries(m.st.cuts).filter(([, c]) => c.vis).map(([id, c]) => ({ id: Number(id), len: c.len, tw: c.tw, born: c.vis, parts: partOf(m.st, id), sides: partKeys(m.st, id).map((side) => side.sort(byFeature)), ...(c.o !== undefined ? { o: c.o } : {}), ...(c.mir !== undefined ? { mir: c.mir } : {}), ...(c.open ? { open: 1 } : {}), ...(c.crown !== undefined ? { crown: c.crown, corners: m.st.crowns[c.crown].corners.map((j) => m.st.corners[j]) } : {}) })).sort((a, b) => a.born - b.born);
}
/** The pieces of the surface that can be cut (a crown's collar, behind its neck, is not one: the neck stands for the crown). */
export const piecesOf = (m) => (m.kind === 'E' ? piecesFlat(m.st) : pieces(m.st).list.filter((p) => !p.collar).map((p) => ({ ends: p.ends })));
export const canCutM = (m, x, y) => (m.kind === 'E' ? canCutFlat(m.st, x, y) : canCut(m.st, x, y));

/** What Cut would do with x and y: { ok, why } or { ok: true, a, b, line | (p, t), len }, in the picture's coordinates. */
export function preview(m, x, y) {
  const can = canCutM(m, x, y);
  if (!can.ok) return { ok: false, why: can.why };
  try {
    if (m.kind === 'E') {
      const A = findArcFlat(m.st, x, y), mid = [(A.a[0] + A.b[0]) / 2, (A.a[1] + A.b[1]) / 2], d = Math.hypot(A.b[0] - A.a[0], A.b[1] - A.a[1]);
      const t = [(A.b[0] - A.a[0]) / d, (A.b[1] - A.a[1]) / d], h = 1 / A.len;      // the waist lies half the pillow's height (2 / len) / 2 above the fold
      const r = { ok: !A.tooLong, a: A.a, b: A.b, len: A.len, p: [mid[0] - t[1] * h, mid[1] + t[0] * h, 1], t };
      if (A.tooLong) r.why = 'the cut round these two would be ' + A.len.toFixed(1) + ' long: more than this page goes to';
      return r;
    }
    const A = findArc(m.st, x, y, m.geo);
    // (an end that is a cusp: the arc is drawn on from its horocycle towards the ideal point, far enough to reach the rim of any picture)
    const on = (p, X) => { if (!X) return p; const k = Math.exp(-9), sh = Math.sinh(9); return [k * p[0] + sh * X[0], k * p[1] + sh * X[1], k * p[2] + sh * X[2]]; };
    const r = { ok: !A.tooLong, a: on(A.a, A.ax), b: on(A.b, A.bx), len: A.len, line: A.line };
    if (A.tooLong) r.why = 'the cut round these two would be ' + A.len.toFixed(1) + ' long: more than this page goes to (' + CUT_LEN_MAX + ')';
    return r;
  } catch (e) { return { ok: false, why: e.message.replace(/^carve: /, '') }; }
}
/** Make the cut. Returns { id, fresh }; throws with a reason when it cannot be made. */
export function doCut(m, x, y) {
  const r = m.kind === 'E' ? cutFlat(m.st, x, y) : cut(m.st, x, y);
  m.st = r.st;
  refresh(m);
  return { id: r.id, fresh: r.fresh };
}
export function doJoin(m, id) { m.st = m.kind === 'E' ? joinFlat(m.st) : join(m.st, id); refresh(m); }

export const rangeOf = (m) => (m.kind === 'E' ? { lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX } : { lo: LEN_MIN, hi: LEN_MAX });
export function setLen(m, id, v, defer = false) { if (m.kind === 'E') setLengthFlat(m.st, v); else setLength(m.st, id, v); if (!defer) refresh(m); }
export function setTw(m, id, v, defer = false) { if (m.kind === 'E') setTwistFlat(m.st, v); else setTwist(m.st, id, v); if (!defer) refresh(m); }

function advanceCam(m, S) {
  if (!m.geo) return;
  const c = tidy(mul(S, m.geo.cam || I3));
  if (c[8] > 50) {
    m.geo.camPrev = c;
    m.geo.cam = I3.slice();
    m.geo.camEpoch = (m.geo.camEpoch || 0) + 1;
  } else {
    m.geo.cam = c;
  }
  m.geo._expectedView = m.st.view.slice();
  m.geo._expectedRoot = m.st.root;
}

/** Slide the picture so that the point at `from` comes to `to` (both points of the picture: disc or plane coordinates). */
export function pan(m, from, to) {
  if (m.kind === 'E') { m.st.view = mul(move(to[0] - from[0], to[1] - from[1]), m.st.view); return; }
  const a = fromDisc(from[0], from[1]), b = fromDisc(to[0], to[1]), d = dist(a, b);
  if (!(d > 1e-12)) return;
  if (!Number.isFinite(d) || !(a[2] >= 1) || !(b[2] >= 1)) return;         // (a point at or beyond the rim: no move)
  const F = frameToward(a, b), was = m.st.view, S = mul(mul(F, tx(d)), inv(F));
  moveView(m.st, S);
  if (!m.st.view.every(Number.isFinite)) { m.st.view = was; return; }
  refreshView(m);
  advanceCam(m, S);
}
/** Move the picture by a motion of the picture: what was at x comes to S x. (The hyperbolic plane; 2222 slides with pan.) */
export function shift(m, S) {
  if (m.kind !== 'H' || !S.every(Number.isFinite)) return;
  const was = m.st.view;
  moveView(m.st, S);
  if (!m.st.view.every(Number.isFinite)) { m.st.view = was; return; }
  refreshView(m);
  advanceCam(m, S);
}
/**
 * How deep into a cusp the middle of the picture may go: this far inside the cusp's horocycle of length 1. Deeper
 * there is nothing to see (the pattern lies outside that horocycle, and is by then a sliver at the far edge of the
 * disc), and no end to it: the cusp is infinitely far, and thirty units in the numbers no longer hold a picture.
 */
export const CUSP_DEPTH_MAX = 2;
/**
 * Hold the picture's middle out of the depths of a cusp: if it stands deeper than CUSP_DEPTH_MAX in a cusp's
 * horoball, the picture is slid straight back out to that depth (along the line from the middle to the cusp), and the
 * motion that did it is returned; null if nothing was moved. A slide into a cusp so ends as a slide along its
 * horocycle: the part of the move towards the cusp is taken back, the part across it stays.
 */
export function fence(m) {
  if (m.kind !== 'H' || !m.st.view.every(Number.isFinite)) return null;
  if (funnelled(m.st)) {
    // (in a funnel: slid straight back towards its cuff, to FUNNEL_DEPTH_MAX from it)
    const fa = funnelAt(m.geo);
    if (fa && fa.depth > FUNNEL_DEPTH_MAX) {
      const phi = Math.atan2(fa.n[1], fa.n[0]), C = mul(mul(rot(phi), tx(-(fa.depth - FUNNEL_DEPTH_MAX))), rot(-phi));
      const was = m.st.view;
      moveView(m.st, C);
      if (!m.st.view.every(Number.isFinite)) { m.st.view = was; return null; }
      refreshView(m);
      advanceCam(m, C);
      return C;
    }
    if (fa) return null;
  }
  if (!cusped(m.st)) return null;
  const t = tileHere(m.geo);
  if (!t) return null;
  const H = m.geo.hex[t.y];
  for (let i = 0; i < 3; i++) {
    if (H.end[i].kind !== 'cusp') continue;
    const X = apply(t.M, H.end[i].X), depth = -Math.log(X[2]);
    if (!(depth > CUSP_DEPTH_MAX)) continue;
    const phi = Math.atan2(X[1], X[0]), C = mul(mul(rot(phi), tx(depth - CUSP_DEPTH_MAX)), rot(-phi));
    const was = m.st.view;
    moveView(m.st, C);
    if (!m.st.view.every(Number.isFinite)) { m.st.view = was; return null; }
    refreshView(m);
    advanceCam(m, C);
    return C;
  }
  return null;
}
/**
 * How deep into an open funnel the middle of the picture may go: this far beyond the funnel's cuff. Beyond the cuff
 * there is no pattern (a funnel flares out for ever, and nothing of the surface comes back from it): deeper, the
 * pattern would be a sliver at the edge of the disc, and thirty units in the numbers hold no picture.
 */
export const FUNNEL_DEPTH_MAX = 1.5;
/**
 * How deep the middle of the picture stands in an open funnel, beyond its cuff (0 on the cuff); -Infinity when it
 * stands on the pattern, or the surface has no funnel. Nothing is moved.
 */
export function funnelDepth(m) {
  if (m.kind !== 'H' || !funnelled(m.st) || !m.st.view.every(Number.isFinite)) return -Infinity;
  const fa = funnelAt(m.geo);
  return fa ? fa.depth : -Infinity;
}
/** Is the middle of the picture somewhere: on a tile of the pattern, or in an open funnel? (Else the picture is lost.) */
export function placed(m) {
  if (m.kind !== 'H') return true;
  if (!m.st.view.every(Number.isFinite)) return false;
  return !!tileHere(m.geo) || (funnelled(m.st) && !!funnelAt(m.geo));
}
/**
 * How deep the middle of the picture stands inside a cusp's horocycle of length 1: the deepest, of the cusps of the
 * tile it stands on (negative outside them all); -Infinity on a surface with no cusp. Nothing is moved.
 * (A corner at infinity of a crown counts: it is a cusp of its tile, with the same horocycle of length 1.)
 */
export function cuspDepth(m) {
  if (m.kind !== 'H' || !cusped(m.st) || !m.st.view.every(Number.isFinite)) return -Infinity;
  const t = tileHere(m.geo);
  if (!t) return -Infinity;
  const H = m.geo.hex[t.y];
  let deep = -Infinity;
  for (let i = 0; i < 3; i++) if (H.end[i].kind === 'cusp') deep = Math.max(deep, -Math.log(apply(t.M, H.end[i].X)[2]));
  return deep;
}
/** After a pan: stand the tree on the tile under the centre again (numbers stay small). */
export function settle(m) {
  if (m.kind === 'H') {
    reroot(m.st, m.geo);
    refreshView(m);
    if (m.geo) { m.geo._expectedView = m.st.view.slice(); m.geo._expectedRoot = m.st.root; }
  }
}
/**
 * Centre: the pattern as a page opened on this shape's bare address shows it, its middle in the middle AND turned as
 * it is there (his note from the page's board, Tue 1 Dec 2026: "the centre button should also centre the
 * orientation"). Until then it put the middle of the cone points of the pair of pants the page happened to stand on
 * in the middle, turned as that pair of pants lay: after a few drags that was any way round, or a mirror image.
 */
export function recentre(m) {
  if (m.kind === 'E') { const p = modelOf(m.st).pts; m.st.view = move(-(p[0][0] + p[1][0] + p[2][0] + p[3][0]) / 4, -(p[0][1] + p[1][1] + p[2][1] + p[3][1]) / 4); return; }
  m.st.root = 0;
  centreView(m.st); reroot(m.st); refreshView(m);
  if (m.geo) { m.geo.cam = null; m.geo._expectedView = null; m.geo._expectedRoot = -1; }
}
export const coneAt = (m, f) => (m.kind === 'E' ? conePointFlat(m.st, f) : conePoint(m.geo, f));

// ---- the address: enough to come back to the same shape and the same cuts
// (written with letters, digits and _ . = & / - only, and * for a mirror: Spacesheep's viewer takes no other
// characters into its own address bar, so a list is parted by / and no longer by a comma; both are read)
const num = (v) => String(Math.round(v * 1e5) / 1e5);
const fine = (v) => String(Math.round(v * 1e7) / 1e7);
/**
 * The address's own names for the ends: a cone point is its digit, a cut a letter in the order of the cuts'
 * numbers, the o+ end of a handle's waist that letter as a capital. { of(end) -> char, end(char) -> end | null }
 */
export function endTokens(m) {
  if (m.kind === 'E') return { of: (e) => (e.f !== undefined ? String(e.f) : 'a'), end: (ch) => (/^[0-3]$/.test(ch) ? { f: Number(ch) } : ch === 'a' && m.st.vis ? { c: 1 } : null) };
  const ids = Object.keys(m.st.cuts).map(Number).sort((a, b) => a - b), letter = new Map(ids.map((id, i) => [id, String.fromCharCode(97 + i)]));
  return {
    of: (e) => (e.f !== undefined ? String(e.f) : e.s === 1 ? letter.get(Number(e.c)).toUpperCase() : letter.get(Number(e.c))),
    end: (ch) => {
      if (/^[0-9]$/.test(ch)) return Number(ch) < m.st.orders.length ? { f: Number(ch) } : null;
      const id = ids[ch.toLowerCase().charCodeAt(0) - 97], c = id === undefined ? null : m.st.cuts[id];
      if (!c || !c.vis) return null;
      if (c.o !== undefined) return { c: id, s: ch === ch.toLowerCase() ? 0 : 1 };
      return ch === ch.toLowerCase() ? { c: id } : null;
    },
  };
}
export function encode(m) {
  const k = sigToken(m);
  if (m.kind === 'E') return `k=${k}&e=${m.st.pair.join('')}.${m.st.other.join('')}_${num(m.st.len)}_${num(m.st.tw)}_${m.st.vis | 0}`;
  // a cut is a letter, in the order of the cuts' numbers; the o+ end of a handle's waist is that letter as a capital
  const ids = Object.keys(m.st.cuts).map(Number).sort((a, b) => a - b), letter = new Map(ids.map((id, i) => [id, String.fromCharCode(97 + i)]));
  // (a crown: the corner k is the letter k back from z; the twin of its neck is the neck's letter as a capital)
  const p = m.st.pants.map((pp) => pp.map((e) => (e.f !== undefined ? String(e.f) : e.k !== undefined ? String.fromCharCode(122 - e.k) : e.s === 1 || e.twin ? letter.get(e.c).toUpperCase() : letter.get(e.c))).join('')).join('.');
  const mark = (q) => (q.o !== undefined ? '_o' + q.o : q.mir !== undefined ? '_m' + q.mir : q.crown !== undefined ? '_c' + q.crown : q.arc !== undefined ? '_a' + q.arc : '');
  const c = ids.map((id) => `${num(m.st.cuts[id].len)}_${num(m.st.cuts[id].tw)}_${m.st.cuts[id].vis | 0}` + mark(m.st.cuts[id])).join('/');
  return `k=${k}&p=${p}&c=${c}`;
}
/**
 * Where the pattern stands in its pane, as the address writes it: the pair of pants the picture stands on, and how
 * that pair of pants lies (the direction and the distance of its own origin from the picture's centre, and its turn).
 * For 2222: the plane's shift and turn.
 */
const FLIP = [1, 0, 0, 0, -1, 0, 0, 0, 1];
export function viewToken(m) {
  const V = m.st.view;
  if (!V.every(Number.isFinite)) return '';                                // (no view to write: the address goes without)
  if (m.kind === 'E') return `${fine(V[2])}_${fine(V[5])}_${fine(Math.atan2(V[3], V[0]))}` + (V[0] * V[4] - V[1] * V[3] < 0 ? '_f' : '');
  // (beyond a mirror the page stands on a mirror image of a pair of pants: the view then turns the plane over, said by an f)
  const flip = det(V) < 0, P = flip ? mul(V, FLIP) : V;
  const p = posOf(P), d = Math.acosh(Math.max(1, p[2])), phi = d > 1e-9 ? Math.atan2(p[1], p[0]) : 0;
  const R = mul(inv(mul(rot(phi), tx(d))), P);
  // (ten places: on a surface with long cuts the pair of pants' own origin can lie 8 or 9 from the middle, and an
  // angle there counts e^9 times over at the middle)
  const finer = (v) => String(Math.round(v * 1e10) / 1e10);
  return `${m.st.root}_${finer(phi)}_${finer(d)}_${finer(Math.atan2(R[3], R[0]))}` + (flip ? '_f' : '');
}
/** Stand the pattern as a viewToken says. False (and nothing changed) if the token does not fit this surface. */
export function applyView(m, token) {
  const t = String(token || '').split('_'), n = t.map(Number);
  if (m.kind === 'E') {
    if (t.length < 3 || !n.slice(0, 3).every(Number.isFinite)) return false;
    const c = Math.cos(n[2]), s = Math.sin(n[2]), f = t[3] === 'f' ? -1 : 1;
    m.st.view = [c, -s * f, n[0], s, c * f, n[1], 0, 0, 1];
    return true;
  }
  const flip = t.length === 5 && t[4] === 'f';
  if ((t.length !== 4 && !flip) || !n.slice(0, 4).every(Number.isFinite) || !Number.isInteger(n[0]) || n[0] < 0 || n[0] >= m.st.pants.length || !(n[2] >= 0 && n[2] < 40) || (flip && !m.st.B)) return false;
  m.st.root = n[0];
  const P = mul(mul(rot(n[1]), tx(n[2])), rot(n[3]));
  m.st.view = tidy(flip ? mul(P, FLIP) : P);
  refresh(m);
  return true;
}
/** A model from an address, or null if it does not describe one. */
export function decode(text) {
  try {
    const q = new URLSearchParams(String(text || '').replace(/^#/, '')), sig = parseSignature(q.get('k') || '');
    if (!sig.orders) return null;
    const m = makeModel(sig);
    if (m.kind === 'E') {
      const e = q.get('e');
      if (!e) { if (q.get('v')) applyView(m, q.get('v')); return m; }
      const [who, len, tw, vis] = e.split('_'), [pair, other] = who.split('.').map((s) => [...s].map(Number));
      if ([...pair, ...other].sort().join('') !== '0123') return m;
      Object.assign(m.st, { pair, other, len: Math.max(FLAT_LEN_MIN, Math.min(FLAT_LEN_MAX, Number(len))), tw: Math.max(-0.5, Math.min(0.5, Number(tw))), vis: Number(vis) | 0, born: Number(vis) | 0 });
      if (!Number.isFinite(m.st.len + m.st.tw)) return makeModel(sig);
      recentre(m);
      if (q.get('v')) applyView(m, q.get('v'));
      return m;
    }
    const p = q.get('p'), c = q.get('c');
    if (!p) return m;
    // (the funnels are the first F of the mirrors: a cut marked _m<k> with k < F is a funnel's cuff)
    const F = sig.funnels || 0;
    const st = { orders: sig.orders, H: sig.handles, B: F + (sig.mirrors || []).length, F, corners: [], crowns: [], pants: [], cuts: {}, root: 0, view: [1, 0, 0, 0, 1, 0, 0, 0, 1], nextCut: 1, born: 0 };
    (sig.mirrors || []).forEach((cs, k) => { if (cs.length) { st.crowns[F + k] = { neck: 0, corners: cs.map((_, j) => st.corners.length + j) }; st.corners.push(...cs); } });
    const cs = c ? c.split(/[,/]/) : [];
    cs.forEach((t, i) => {
      const [len, tw, vis, o] = t.split('_');
      st.cuts[i + 1] = { len: Math.max(LEN_FLOOR, Math.min(LEN_CEIL, Number(len))), tw: Math.max(-0.5, Math.min(0.5, Number(tw))), vis: Number(vis) | 0 };
      if (o && /^o\d$/.test(o)) { st.cuts[i + 1].o = Number(o.slice(1)); st.cuts[i + 1].vis = Math.max(1, st.cuts[i + 1].vis); }
      if (o && /^m\d$/.test(o)) { st.cuts[i + 1].mir = Number(o.slice(1)); st.cuts[i + 1].tw = 0; st.cuts[i + 1].vis = Math.max(1, st.cuts[i + 1].vis); if (st.cuts[i + 1].mir < F) st.cuts[i + 1].open = 1; }
      if (o && /^c\d$/.test(o) && st.crowns[Number(o.slice(1))]) { st.cuts[i + 1].crown = Number(o.slice(1)); st.crowns[Number(o.slice(1))].neck = i + 1; st.cuts[i + 1].vis = Math.max(1, st.cuts[i + 1].vis); }
      if (o && /^a\d$/.test(o)) { st.cuts[i + 1].arc = Number(o.slice(1)); st.cuts[i + 1].vis = 0; }
      st.born = Math.max(st.born, st.cuts[i + 1].vis);
    });
    st.nextCut = cs.length + 1;
    const endOf = (ch) => {
      if (/[0-9]/.test(ch)) return { f: Number(ch) };
      const id = ch.toLowerCase().charCodeAt(0) - 96;
      if (!st.cuts[id] && ch === ch.toLowerCase() && 122 - ch.charCodeAt(0) < st.corners.length) return { k: 122 - ch.charCodeAt(0) };
      if (st.cuts[id] && st.cuts[id].crown !== undefined) return ch === ch.toLowerCase() ? { c: id } : { c: id, twin: 1 };
      return st.cuts[id] && st.cuts[id].o !== undefined ? { c: id, s: ch === ch.toLowerCase() ? 0 : 1 } : { c: id };
    };
    for (const pp of p.split('.')) st.pants.push([...pp].map(endOf));
    if (st.pants.some((pp) => pp.length !== 3) || Object.values(st.cuts).some((x) => !Number.isFinite(x.len + x.tw)) || checkState(st)) return m;
    centreView(st); reroot(st);
    const mm = { kind: 'H', st, geo: geometry(st) };
    if (q.get('v')) { applyView(mm, q.get('v')); if (!placed(mm)) recentre(mm); else if (fence(mm)) reroot(mm.st, mm.geo), refresh(mm); }
    return mm;
  } catch { return null; }
}
export { ORIGIN, apply };
