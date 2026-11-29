// model.js — one surface with cone points, hyperbolic or flat, behind one set of verbs for the page.
//
//   const m = makeModel([3, 3, 3, 3]);          m.kind is 'H' (hyperbolic) or 'E' (2222)
//   cutsOf(m)        the cuts the person has made, oldest first: [{ id, len, tw, parts: [[f..], [f..]] }]
//   piecesOf(m)      what they part the surface into: [{ ends: [{ f } | { c }] }]
//   canCut / preview / doCut / doJoin, setLen / setTw / rangeOf, pan, encode / decode

import { mul, inv, tx, apply, frameToward, dist, fromDisc, ORIGIN } from './hyp.js';
import { defaultState, geometry, pieces, partOf, setLength, setTwist, moveView, reroot, isHyperbolic, checkState, centreView, conePoint, LEN_MIN, LEN_MAX } from './tree.js';
import { canCut, findArc, cut, join, CUT_LEN_MAX } from './carve.js';
import { isFlat, defaultFlat, piecesFlat, canCutFlat, findArcFlat, cutFlat, joinFlat, setLengthFlat, setTwistFlat, move, conePointFlat, FLAT_LEN_MIN, FLAT_LEN_MAX } from './flat.js';

export const LETTERS = 'PQRSTUVW';
export const MAX_CONES = 8;
/** One colour per cone point, for good: the collars round it, its mark on the surface, its letter. */
export const COLORS = ['#0072B2', '#D55E00', '#009E73', '#882E72', '#E69F00', '#56B4E9', '#CC79A7', '#8C6D1F'];
/** Cuts are drawn in ink; they are told apart by their number. */
export const CUT_INK = '#22222a';

/** Read a signature: digits 2..9, at least three; spaces, commas and dots are skipped. { orders } or { error }. */
export function parseSignature(text) {
  const t = String(text || '').replace(/[\s,.·]/g, '');
  if (!t) return { error: '' };
  if (/[*x×o∗]/i.test(t)) return { error: 'this page cuts spheres with cone points only: mirrors, crosscaps and handles are on Two features, two handles' };
  if (!/^[2-9]+$/.test(t)) return { error: 'type the orders of the cone points, each 2 to 9: 2345, 22233' };
  const orders = [...t].map(Number);
  if (orders.length < 3) return { error: 'three cone points at least' };
  if (orders.length > MAX_CONES) return { error: 'eight cone points at most on this page' };
  if (!isFlat(orders) && !isHyperbolic(orders)) return { error: orders.join('') + ' is not hyperbolic (the cone points take up too little): add a cone point or raise an order' };
  return { orders };
}

export function makeModel(orders) {
  if (isFlat(orders)) return { kind: 'E', st: defaultFlat() };
  const st = defaultState(orders);
  reroot(st);
  return { kind: 'H', st, geo: geometry(st) };
}
export const refresh = (m) => { if (m.kind === 'H') m.geo = geometry(m.st); return m; };
export const ordersOf = (m) => m.st.orders;
export const nameOf = (m, f) => LETTERS[f] + m.st.orders[f];

export function cutsOf(m) {
  if (m.kind === 'E') return m.st.vis ? [{ id: 1, len: m.st.len, tw: m.st.tw, born: m.st.vis, parts: [m.st.pair.slice().sort(), m.st.other.slice().sort()] }] : [];
  return Object.entries(m.st.cuts).filter(([, c]) => c.vis).map(([id, c]) => ({ id: Number(id), len: c.len, tw: c.tw, born: c.vis, parts: partOf(m.st, id) })).sort((a, b) => a.born - b.born);
}
export const piecesOf = (m) => (m.kind === 'E' ? piecesFlat(m.st) : pieces(m.st).list.map((p) => ({ ends: p.ends })));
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
    const r = { ok: !A.tooLong, a: A.a, b: A.b, len: A.len, line: A.line };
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
export function setLen(m, id, v) { if (m.kind === 'E') setLengthFlat(m.st, v); else setLength(m.st, id, v); refresh(m); }
export function setTw(m, id, v) { if (m.kind === 'E') setTwistFlat(m.st, v); else setTwist(m.st, id, v); refresh(m); }

/** Slide the picture so that the point at `from` comes to `to` (both points of the picture: disc or plane coordinates). */
export function pan(m, from, to) {
  if (m.kind === 'E') { m.st.view = mul(move(to[0] - from[0], to[1] - from[1]), m.st.view); return; }
  const a = fromDisc(from[0], from[1]), b = fromDisc(to[0], to[1]), d = dist(a, b);
  if (!(d > 1e-12)) return;
  const F = frameToward(a, b);
  moveView(m.st, mul(mul(F, tx(d)), inv(F)));
  refresh(m);
}
/** After a pan: stand the tree on the tile under the centre again (numbers stay small). */
export function settle(m) { if (m.kind === 'H') { reroot(m.st, m.geo); refresh(m); } }
export function recentre(m) {
  if (m.kind === 'E') { const c = [0, 1, 2, 3].map((f) => conePointFlat(m.st, f)); m.st.view = mul(move(-(c[0][0] + c[1][0] + c[2][0] + c[3][0]) / 4, -(c[0][1] + c[1][1] + c[2][1] + c[3][1]) / 4), m.st.view); return; }
  const keep = m.st.view; void keep;
  centreView(m.st); reroot(m.st); refresh(m);
}
export const coneAt = (m, f) => (m.kind === 'E' ? conePointFlat(m.st, f) : conePoint(m.geo, f));

// ---- the address: enough to come back to the same shape and the same cuts
const num = (v) => String(Math.round(v * 1e5) / 1e5);
export function encode(m) {
  const k = m.st.orders.join('');
  if (m.kind === 'E') return `k=${k}&e=${m.st.pair.join('')}.${m.st.other.join('')}_${num(m.st.len)}_${num(m.st.tw)}_${m.st.vis | 0}`;
  const ids = Object.keys(m.st.cuts).map(Number).sort((a, b) => a - b), letter = new Map(ids.map((id, i) => [id, String.fromCharCode(97 + i)]));
  const p = m.st.pants.map((pp) => pp.map((e) => (e.f !== undefined ? String(e.f) : letter.get(e.c))).join('')).join('.');
  const c = ids.map((id) => `${num(m.st.cuts[id].len)}_${num(m.st.cuts[id].tw)}_${m.st.cuts[id].vis | 0}`).join(',');
  return `k=${k}&p=${p}&c=${c}`;
}
/** A model from an address, or null if it does not describe one. */
export function decode(text) {
  try {
    const q = new URLSearchParams(String(text || '').replace(/^#/, '')), sig = parseSignature(q.get('k') || '');
    if (!sig.orders) return null;
    const m = makeModel(sig.orders);
    if (m.kind === 'E') {
      const e = q.get('e');
      if (!e) return m;
      const [who, len, tw, vis] = e.split('_'), [pair, other] = who.split('.').map((s) => [...s].map(Number));
      if ([...pair, ...other].sort().join('') !== '0123') return m;
      Object.assign(m.st, { pair, other, len: Math.max(FLAT_LEN_MIN, Math.min(FLAT_LEN_MAX, Number(len))), tw: Math.max(-0.5, Math.min(0.5, Number(tw))), vis: Number(vis) | 0, born: Number(vis) | 0 });
      if (!Number.isFinite(m.st.len + m.st.tw)) return makeModel(sig.orders);
      recentre(m);
      return m;
    }
    const p = q.get('p'), c = q.get('c');
    if (!p) return m;
    const st = { orders: sig.orders, pants: [], cuts: {}, root: 0, view: [1, 0, 0, 0, 1, 0, 0, 0, 1], nextCut: 1, born: 0 };
    const cs = c ? c.split(',') : [];
    cs.forEach((t, i) => { const [len, tw, vis] = t.split('_').map(Number); st.cuts[i + 1] = { len: Math.max(LEN_MIN, Math.min(CUT_LEN_MAX + 1, len)), tw: Math.max(-0.5, Math.min(0.5, tw)), vis: vis | 0 }; st.born = Math.max(st.born, vis | 0); });
    st.nextCut = cs.length + 1;
    for (const pp of p.split('.')) st.pants.push([...pp].map((ch) => (/[0-9]/.test(ch) ? { f: Number(ch) } : { c: ch.charCodeAt(0) - 96 })));
    if (st.pants.some((pp) => pp.length !== 3) || Object.values(st.cuts).some((x) => !Number.isFinite(x.len + x.tw)) || checkState(st)) return m;
    centreView(st); reroot(st);
    return { kind: 'H', st, geo: geometry(st) };
  } catch { return null; }
}
export { ORIGIN, apply };
