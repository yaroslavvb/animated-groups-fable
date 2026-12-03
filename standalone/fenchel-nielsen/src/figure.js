// figure.js — the surface as a figure in space that comes apart: where its pieces stand, and how a cut pinches one off.
//
// The surface is drawn piece by piece (a piece: what the cuts made so far leave connected). A piece is a ball with a
// SPIKE for every cone point on it (as sharp as a paper cone of that order) and an open NECK for every cut on its rim;
// across a cut two necks face each other over a gap, and a neck is as wide as its cut is LONG.
//
// WHERE THE ENDS STAND. An end is a point of its ball. A figure built from nothing has the ends of every piece on a
// ring, so it is flat, like the surface it stands for (the double of a polygon). After that an end moves only when it
// has to. His ask, Sun 29 Nov 2026: "There are a bit of excessive rotations there when I select the cut. Can you find
// a way to rotate the corners less?" So:
//   - a Cut pinches the ball along a circle with the two chosen ends on one side of it and the rest on the other. If
//     there is such a circle as the ends stand, nothing moves: the ball parts there. If there is none (the two stand
//     opposite each other, or another end stands between them), the circle is taken that asks the ends to move least,
//     and they lean just far enough: the ones inside it towards its middle, the others away from it;
//   - the two halves keep every end where it was. Nothing is spread out again afterwards;
//   - when ends had to lean, the loop often faces the eye, and the far piece would land in front of the other: then
//     its neck swings aside as it comes off, by as little as leaves every cone point of the two in sight;
//   - the far piece is not turned to show the twist its cut is born with. A piece turns about its neck only while
//     the Twist slider moves (a full turn for a twist of 1). The twist itself is read off the two beads on the rims:
//     they face each other exactly when the twist is 0;
//   - a longer cut is a wider neck, and what stands too near it makes room, and comes back when it narrows: every end
//     has a HOME, and stands at its home pushed off only as far as its neighbours' feet need.
//
// A HANDLE is a tube from one of its ends to the other, cut open at its waist: each end (o- and o+, features like the
// cone points) is a PORT on the ball of its piece, and the tube runs from port to port through space, whichever
// pieces the two have come to stand on. A waist is no edge of the tree of pieces: with the waists open the surface
// is a sphere with holes, and every other cut parts it.
//
// A MIRROR is an end where the surface stops: a neck that leads nowhere, its rim the mirror itself. A CROWN (a
// mirror with corners) is a neck with a gap, a cut like any other, and beyond it a cup with a point for every corner
// (for a corner at infinity a tongue that narrows as a cusp's horn does and ends open: gl3.js).
//
// Everything here is plain numbers; no drawing. A LAYOUT is the tree of pieces with what places it:
//   { root, next, pieces: { id: { id, parent: cutId | null, R, ends: [end] } },
//     cuts: { id: { id, a: pieceId (the near side), b: pieceId, roll, base, rho, sep, lens } } }
//   (a handle's waist is in cuts too, with waist: true and no pieces a, b; its two ends have s = 0 and 1)
//   end: { key, f | c (, s), d, h, fr, hf }   d: where it stands, a unit vector in its piece's own frame (the ring is the
//        x-z plane, z up, y the front; the neck to the parent piece is at [0, 0, -1]); h: its home; fr: for a neck,
//        the front of what hangs there (a unit vector across d), hf: that at home
//   roll: how far the far piece is turned about the neck, roll = base - 2 pi twist; base is set when the cut is made
//   sep: 1 = the cut stands open, below 1 the two pieces are still pinching apart (lens: how they started as one ball)
//
//   build(view)                  -> layout                    a figure for a model from nothing
//   planCut(layout, view, info)  -> [phase, ...]              the phases of a cut: each { from, to, seconds }
//   planJoin(layout, view, id)   -> [phase, ...]
//   retarget(layout, view)       -> layout                    new lengths and twists: same pieces
//   mix(a, b, t)                 -> layout                    between two layouts of one tree
//   capOf(layout, view, x, y)    -> { piece, still, u, alpha } where Cut would pinch, and whether anything moves first
//   pose(layout, view)           -> { pieces: [...], centre, radius }  where everything is, for the renderer
//
// view (from the model): { orders, pieces: [{ ends: [{ f } | { c }] }], cuts: [{ id, len, tw }] }

export const Q2 = 0.5, GAP = 0.17;
const TAU = 2 * Math.PI, DEG = Math.PI / 180;
/** The least room between two feet on a ball; between a foot and a loop about to pinch, inside it and outside. */
const PAD = 5 * DEG, CAP_IN = 3 * DEG, CAP_OUT = 5 * DEG;
/** The loop that pinches is a circle this far from its middle at most (so that the part inside is the smaller one). */
const ALPHA_MAX = 86 * DEG;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const wrapPi = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const keyOf = (e) => (e.f !== undefined ? 'f' + e.f : 'c' + e.c + (e.s === 0 ? '-' : e.s === 1 ? '+' : ''));

export const bodyR = (k) => 0.64 + 0.1 * k;
export const rhoOf = (len) => clamp(0.19 + 0.042 * len, 0.2, 0.5);
/**
 * An OPEN FUNNEL's end (his ask, Wed 2 Dec 2026: "Find way to incorporate specifying open funnels ... as a valid
 * input"): beyond the rim of its neck the surface flares into a bell and stops there, open. The bell's profile is a
 * true funnel's. Beyond a cuff of length 2 pi a the funnel is, at the distance rho, a circle of length
 * 2 pi a cosh(rho); the surface of revolution with that radius has the funnel's own metric, for as long as it fits in
 * space: to sinh(rho) = 1 / a, where its lip stands straight out from the axis. One shape for every funnel (BELL_A:
 * a bell 1.7 of its neck's radius long, that widens to 1.9 of it), scaled with the neck.
 *   BELL.rings[k] = { A, B, nA, nB }: along the axis from the rim, and from the axis, in units of the rim's radius;
 *   BELL.len, BELL.wide: how far it reaches past the rim, and how wide its lip is, in the same units.
 */
export const BELL_A = 0.62;
export const BELL = (() => {
  const a = BELL_A, top = Math.asinh(1 / a), m = 20, rings = [], w = (t) => Math.sqrt(Math.max(0, 1 - (a * Math.sinh(t)) ** 2));
  let A = 0;
  for (let i = 0; i <= m; i++) {
    const rho = (top * i) / m;
    // (the way along the axis: the integral of w, by Simpson's rule over eight parts of each step)
    if (i) { const r0 = (top * (i - 1)) / m, h = (rho - r0) / 8; let s = w(r0) + w(rho); for (let j = 1; j < 8; j++) s += (j % 2 ? 4 : 2) * w(r0 + j * h); A += (s * h) / 3; }
    rings.push({ A: A / a, B: Math.cosh(rho), nA: -a * Math.sinh(rho), nB: w(rho) });
  }
  return { rings, len: A / a, wide: Math.cosh(top) };
})();
/** A cone point's spike on a ball of radius R: its foot's angular radius and its height (the tip is the cone of angle 2 pi / order). */
export function spikeOf(order, R) {
  // (a cusp, order infinity: the cone of angle 0 has no tip to draw. A thin horn stands for it, taller than any
  // cone's spike, that narrows as a pseudosphere does and ends open: the end of a pseudosphere is what a cusp looks
  // like, as Chaim Goodman-Strauss put it that day)
  if (order === Infinity) return { th0: 0.17, h: 1.02 * R, cusp: true };
  const slope = Math.sqrt(order * order - 1), hmax = 0.62 * R, r0 = Math.min(0.26 * R, (1.5 * hmax) / slope);
  return { th0: r0 / R, h: (r0 * slope) / 1.5 };
}
/** An open neck of radius rho on a ball of radius R, the cut standing open: where its rim and its foot are. */
export function neckOf(rho, R) {
  const x = Math.sqrt(R * R + Q2), rb = Math.min(0.93 * R, rho + 0.3 * R), zb = Math.sqrt(R * R - rb * rb);
  return { x, zb, thB: Math.acos(zb / R), delta: x - zb };
}
const footOf = (view, cuts, R, e) => (e.f !== undefined ? spikeOf(view.orders[e.f], R).th0 : neckOf(cuts[e.c] ? cuts[e.c].rho : 0.3, R).thB);

// ---------------------------------------------------------------------------------------------------------------
// vectors, and points of a ball

const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  /** v turned about the unit axis k by the angle t */
  turn: (v, k, t) => { const c = Math.cos(t), s = Math.sin(t), kv = V.cross(k, v), kd = V.dot(k, v) * (1 - c); return [v[0] * c + kv[0] * s + k[0] * kd, v[1] * c + kv[1] * s + k[1] * kd, v[2] * c + kv[2] * s + k[2] * kd]; },
};
export { V };
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
const FRONT = [0, 1, 0], UP = [0, 0, 1], DOWN = [0, 0, -1], I3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
/** The angle between two unit vectors (exact for near ones and for opposite ones alike). */
const ang = (a, b) => Math.atan2(len3(V.cross(a, b)), V.dot(a, b));
/** Some unit vector across a. */
const perp = (a) => V.norm(V.cross(a, Math.abs(a[1]) < 0.9 ? FRONT : [1, 0, 0]));
/** p moved along the great circle through q: away from q by t (towards it when t < 0). */
function away(p, q, t) { const k = V.cross(q, p), l = len3(k); return V.norm(V.turn(p, l < 1e-9 ? perp(p) : V.scale(k, 1 / l), t)); }
/** From a to b along the great circle, t in [0, 1]. */
function slerp(a, b, t) { const k = V.cross(a, b), l = len3(k), w = Math.atan2(l, V.dot(a, b)); if (w < 1e-12) return a; return V.norm(V.turn(a, l < 1e-9 ? perp(a) : V.scale(k, 1 / l), w * t)); }
/** v, a vector across a, carried to b by the shortest turn (it stays across). */
function carry(v, a, b) { const k = V.cross(a, b), l = len3(k), r = l < 1e-12 ? v : V.turn(v, V.scale(k, 1 / l), Math.atan2(l, V.dot(a, b))); return V.norm(V.sub(r, V.scale(b, V.dot(r, b)))); }
/** In a frame F = [x, y, z] (unit vectors): where the direction v stands, and what stands at w. */
const span = (F, v) => V.norm(V.add(V.add(V.scale(F[0], v[0]), V.scale(F[1], v[1])), V.scale(F[2], v[2])));
const into = (F, w) => [V.dot(w, F[0]), V.dot(w, F[1]), V.dot(w, F[2])];
/** The frame of the piece that hangs at the neck e of a piece whose frame is F: its z along the neck, its front e.fr turned by the roll. */
function childFrame(F, e, roll) { const zq = span(F, e.d), yq = V.turn(span(F, e.fr), zq, roll); return [V.cross(yq, zq), yq, zq]; }

/** The angles of a piece's ends on a ring, in their order; with a parent the first end is the neck to it, at the bottom. */
function ring(view, cuts, ends, R, hasParent) {
  const k = ends.length, out = new Array(k);
  if (k === 3) { for (let i = 0; i < 3; i++) out[i] = Math.PI + (i * TAU) / 3; return out; }
  const fp = ends.map((e) => footOf(view, cuts, R, e)), room = TAU - 2 * fp.reduce((s, x) => s + x, 0);
  const a0 = hasParent ? Math.PI : Math.PI - Math.PI / k;
  if (room < 0) { for (let i = 0; i < k; i++) out[i] = a0 + (i * TAU) / k; return out; }
  out[0] = a0;
  for (let i = 1; i < k; i++) out[i] = out[i - 1] + fp[i - 1] + fp[i] + room / k;
  return out;
}

/**
 * Where ends stand, given their homes: each at its home, pushed off only as far as the others' feet need.
 * home: [unit vector], feet: [angular radius], mob: [how readily it gives way: 0 never (the neck to the parent),
 * less for a neck (all that hangs on it swings with it) than for a spike],
 * wall: { u, alpha, inside: [bool] } | null: a loop about to pinch; the ends marked inside keep within the circle
 * round u, the others out of it.
 */
function relax(home, feet, mob, wall = null) {
  const n = home.length, P = home.slice();
  for (let it = 0; it < 120; it++) {
    let worst = 0;
    if (wall) for (let i = 0; i < n; i++) {
      if (!mob[i]) continue;
      const th = ang(P[i], wall.u), lim = wall.inside[i] ? Math.max(0, wall.alpha - feet[i] - CAP_IN) : Math.min(Math.PI, wall.alpha + feet[i] + CAP_OUT);
      if (wall.inside[i] ? th > lim + 1e-10 : th < lim - 1e-10) { P[i] = away(P[i], wall.u, lim - th); worst = Math.max(worst, Math.abs(lim - th)); }
    }
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      if (!mob[i] && !mob[j]) continue;
      const lack = feet[i] + feet[j] + PAD - ang(P[i], P[j]);
      if (lack <= 1e-10) continue;
      const a = P[i], b = P[j], si = mob[i] / (mob[i] + mob[j]);
      if (si > 0) P[i] = away(a, b, lack * si);
      if (si < 1) P[j] = away(b, a, lack * (1 - si));
      worst = Math.max(worst, lack);
    }
    if (worst < 1e-9) break;
  }
  return P;
}
/** How readily each end of a piece gives way. */
const mobOf = (p, ends = p.ends) => ends.map((e) => (isUp(p, e) ? 0 : e.c !== undefined ? 0.3 : 1));

// ---------------------------------------------------------------------------------------------------------------
const cutMap = (view) => Object.fromEntries(view.cuts.map((c) => [c.id, c]));
/** (vectors are never changed in place, so a copy of a layout may share them) */
const cloneLayout = (L) => ({ root: L.root, next: L.next, pieces: Object.fromEntries(Object.entries(L.pieces).map(([id, p]) => [id, { ...p, ends: p.ends.map((e) => ({ ...e })) }])), cuts: Object.fromEntries(Object.entries(L.cuts).map(([id, c]) => [id, { ...c, lens: c.lens ? { ...c.lens } : null }])) });
const isUp = (p, e) => p.parent !== null && e.c === p.parent;

/** Stand a piece's ends: at their homes, as far as their feet allow. */
function stand(L, view, p) {
  const P = relax(p.ends.map((e) => e.h), p.ends.map((e) => footOf(view, L.cuts, p.R, e)), mobOf(p));
  p.ends.forEach((e, i) => { e.fr = carry(e.hf, e.h, P[i]); e.d = P[i]; });
}
/** Everything as it is at rest: every piece's size, every neck's width, every cut open and turned by its twist. */
function settle(L, view) {
  const cm = cutMap(view);
  for (const c of Object.values(L.cuts)) { const m = cm[c.id]; if (m) { c.rho = rhoOf(m.len); c.roll = (c.base || 0) - TAU * m.tw; } c.sep = 1; c.lens = null; }
  for (const p of Object.values(L.pieces)) { p.R = bodyR(p.ends.length); stand(L, view, p); }
  return L;
}
/** After a Cut or a Join the twists may read differently (the same surface, other coordinates): no piece turns for that. */
function rebase(L, view) {
  const cm = cutMap(view);
  for (const c of Object.values(L.cuts)) { const m = cm[c.id]; if (m) c.base = c.roll + TAU * m.tw; }
  return L;
}

export function build(view) {
  const L = { root: 0, next: 0, pieces: {}, cuts: {} };
  if (!view.pieces.length) return L;
  const cm = cutMap(view);
  // the root: the piece with the most ends (the first of them)
  let r = 0;
  view.pieces.forEach((p, i) => { if (p.ends.length > view.pieces[r].ends.length) r = i; });
  const idOf = new Map(), todo = [[r, null]];
  while (todo.length) {
    const [mi, parentCut] = todo.shift(), id = L.next++;
    idOf.set(mi, id);
    let ends = view.pieces[mi].ends.map((e) => ({ key: keyOf(e), ...e }));
    if (parentCut !== null) { const i0 = ends.findIndex((e) => e.c === parentCut); ends = ends.slice(i0).concat(ends.slice(0, i0)); }
    L.pieces[id] = { id, parent: parentCut, ends, R: bodyR(ends.length) };
    if (parentCut !== null) L.cuts[parentCut].b = id;
    for (const e of ends) {
      if (e.c === undefined || e.c === parentCut) continue;
      if (e.s !== undefined) { if (!L.cuts[e.c]) L.cuts[e.c] = { id: e.c, waist: true, a: -1, b: -1, roll: 0, base: 0, rho: rhoOf(cm[e.c] ? cm[e.c].len : 2), sep: 1, lens: null }; continue; }
      if (cm[e.c] && cm[e.c].mir !== undefined) { L.cuts[e.c] = { id: e.c, mirror: true, flare: !!cm[e.c].open, a: -1, b: -1, roll: 0, base: 0, rho: rhoOf(cm[e.c].len), sep: 1, lens: null }; continue; }
      if (cm[e.c] && cm[e.c].crown !== undefined) { L.cuts[e.c] = { id: e.c, crown: cm[e.c].corners.slice(), a: -1, b: -1, roll: 0, base: 0, rho: rhoOf(cm[e.c].len), sep: 1, lens: null }; continue; }
      const other = view.pieces.findIndex((q, j) => j !== mi && q.ends.some((x) => x.c === e.c));
      if (other < 0) continue;
      L.cuts[e.c] = { id: e.c, a: id, b: -1, roll: 0, base: 0, rho: rhoOf(cm[e.c] ? cm[e.c].len : 2.6), sep: 1, lens: null };
      todo.push([other, e.c]);
    }
  }
  L.root = idOf.get(r);
  // every piece's ends on a ring, in the model's order (counter-clockwise seen from the front)
  for (const p of Object.values(L.pieces)) {
    const a = ring(view, L.cuts, p.ends, p.R, p.parent !== null);
    p.ends.forEach((e, i) => { e.h = isUp(p, e) ? DOWN : [Math.sin(a[i]), 0, Math.cos(a[i])]; e.d = e.h; e.hf = FRONT; e.fr = FRONT; });
  }
  return settle(L, view);
}

/** The same pieces, with the model's current lengths and twists. */
export function retarget(L0, view) { return settle(cloneLayout(L0), view); }

/** Between two layouts of the same tree (every end along its great circle, every roll the short way round). */
export function mix(A, B, t) {
  const L = cloneLayout(B);
  for (const id of Object.keys(L.pieces)) {
    const pa = A.pieces[id], p = L.pieces[id];
    if (!pa) continue;
    p.R = lerp(pa.R, p.R, t);
    for (const e of p.ends) {
      const ea = pa.ends.find((x) => x.key === e.key);
      if (!ea) continue;
      const d = slerp(ea.d, e.d, t), f0 = carry(ea.fr, ea.d, d), f1 = carry(e.fr, e.d, d);
      e.fr = V.turn(f0, d, Math.atan2(V.dot(V.cross(f0, f1), d), V.dot(f0, f1)) * t); e.d = d;
    }
  }
  for (const id of Object.keys(L.cuts)) {
    const ca = A.cuts[id], cb = B.cuts[id], c = L.cuts[id];
    if (!ca) continue;
    c.roll = ca.roll + wrapPi(cb.roll - ca.roll) * t; c.rho = lerp(ca.rho, cb.rho, t); c.sep = lerp(ca.sep, cb.sep, t);
    c.lens = cb.lens || ca.lens;
  }
  return L;
}

// ---------------------------------------------------------------------------------------------------------------
// a figure at rest, written down (his ask, Sun 29 Nov 2026: "make sure that the URL encoded whatever I'm doing on
// the screen"): a figure opened from an address stands as it stood, not built anew. At rest a layout is its tree, the
// order of every piece's ends, each end's home and front, and each cut's base; settle() makes the rest.
const B36 = 46656;                                                        // three digits in base 36
const b36 = (q) => (((Math.round(q) % B36) + B36) % B36).toString(36).padStart(3, '0');
/** A unit vector in six characters: its angle from z (both poles exact) and its angle round z. */
const packDir = (v) => Math.min(B36 - 1, Math.max(0, Math.round((Math.acos(clamp(v[2], -1, 1)) / Math.PI) * (B36 - 1)))).toString(36).padStart(3, '0') + b36(((Math.atan2(v[1], v[0]) + Math.PI) / TAU) * B36);
function unpackDir(t) {
  const a = parseInt(t.slice(0, 3), 36), b = parseInt(t.slice(3, 6), 36);
  if (!Number.isFinite(a) || !Number.isFinite(b)) throw new Error('figure: not a direction');
  const th = (a / (B36 - 1)) * Math.PI, ph = (b / B36) * TAU - Math.PI;
  return [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)];
}
/** A front in three characters: the angle of f about h, counted from a direction that h alone gives (h as it is read back). */
function packFront(hText, f) { const h = unpackDir(hText), e1 = perp(h), e2 = V.cross(h, e1); return b36((Math.atan2(V.dot(f, e2), V.dot(f, e1)) / TAU) * B36); }
function unpackFront(hText, t) { const h = unpackDir(hText), e1 = perp(h), e2 = V.cross(h, e1), q = parseInt(t, 36); if (!Number.isFinite(q)) throw new Error('figure: not a front'); const a = (q / B36) * TAU; return V.norm(V.add(V.scale(e1, Math.cos(a)), V.scale(e2, Math.sin(a)))); }
/** An end's place in nine characters (home, then front), and back. */
const packEnd = (e) => { const h = packDir(e.h); return h + packFront(h, e.hf); };
const PLACE = 9;
/**
 * A layout at rest, as text: its pieces from the root outward, each "ends-neck-places" (the ends by the names
 * `name` gives them, in their order; which of them is the neck to the parent piece, x for the root; nine
 * characters an end: home, then front), parted by dots; then _ and each cut's name with its base.
 */
export function layoutToken(L, name) {
  if (!L || !L.pieces[L.root]) return '';
  const order = [];
  const go = (id) => { order.push(id); for (const e of L.pieces[id].ends) { const c = e.c === undefined ? null : L.cuts[e.c]; if (c && c.a === id && L.pieces[c.b]) go(c.b); } };
  go(L.root);
  const pieces = order.map((id) => { const p = L.pieces[id], up = p.ends.findIndex((e) => isUp(p, e)); return p.ends.map(name).join('') + '-' + (up < 0 ? 'x' : String(up)) + '-' + p.ends.map(packEnd).join(''); });
  const cuts = Object.values(L.cuts).map((c) => [name(c.waist ? { c: c.id, s: 0 } : { c: c.id }), c]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([ch, c]) => ch + b36(((c.base || 0) / TAU) * B36)).join('');
  return pieces.join('.') + '_' + cuts;
}
/** The layout a layoutToken describes, for this view; null if it is not one of this view's (then build() it). */
export function layoutFrom(view, token, endOf) {
  try {
    const [body, bases = ''] = String(token || '').split('_'), groups = body.split('.'), cm = cutMap(view);
    if (!body || groups.length !== view.pieces.length) return null;
    const L = { root: 0, next: 0, pieces: {}, cuts: {} }, used = new Set();
    for (const g of groups) {
      const [names, up, data] = g.split('-');
      if (!names || data === undefined || data.length !== PLACE * names.length) return null;
      const ends = [...names].map((ch, i) => {
        const e = endOf(ch);
        if (!e) throw new Error('figure: no such end');
        const at = data.slice(PLACE * i, PLACE * i + 6);
        return { key: keyOf(e), ...e, h: unpackDir(at), hf: unpackFront(at, data.slice(PLACE * i + 6, PLACE * i + PLACE)) };
      });
      // one of the model's pieces, each once
      const keys = ends.map((e) => e.key).sort().join(), mi = view.pieces.findIndex((q, i) => !used.has(i) && q.ends.map(keyOf).sort().join() === keys);
      if (mi < 0) return null;
      used.add(mi);
      const id = L.next++, neck = up === 'x' ? null : ends[Number(up)];
      if (up !== 'x' && (!neck || neck.c === undefined || neck.s !== undefined)) return null;
      if ((up === 'x') !== (id === 0)) return null;
      L.pieces[id] = { id, parent: neck ? neck.c : null, ends, R: bodyR(ends.length) };
    }
    for (const p of Object.values(L.pieces)) for (const e of p.ends) {
      if (e.c === undefined) continue;
      const mc = cm[e.c];
      if (!mc) return null;
      const fresh = { id: e.c, a: -1, b: -1, roll: 0, base: 0, rho: rhoOf(mc.len), sep: 1, lens: null };
      if (e.s !== undefined) { L.cuts[e.c] = L.cuts[e.c] || { ...fresh, waist: true }; continue; }
      if (mc.mir !== undefined) { L.cuts[e.c] = { ...fresh, mirror: true, flare: !!mc.open }; continue; }
      if (mc.crown !== undefined) { L.cuts[e.c] = { ...fresh, crown: mc.corners.slice() }; continue; }
      const c = L.cuts[e.c] = L.cuts[e.c] || fresh;
      if (p.parent === e.c) c.b = p.id; else c.a = p.id;
    }
    // every other cut has a piece on either side, and every piece hangs from the root
    for (const c of Object.values(L.cuts)) if (!c.waist && !c.mirror && !c.crown && (c.a < 0 || c.b < 0 || L.pieces[c.b].parent !== c.id)) return null;
    for (let i = 0; i + 4 <= bases.length; i += 4) { const e = endOf(bases[i]), q = parseInt(bases.slice(i + 1, i + 4), 36); if (e && e.c !== undefined && L.cuts[e.c] && Number.isFinite(q)) L.cuts[e.c].base = (q / B36) * TAU; }
    settle(L, view);
    if (Object.keys(frames(L)).length !== groups.length) return null;
    return L;
  } catch { return null; }
}

/** Every piece's own frame in space, by id. */
function frames(L) {
  const out = {};
  const go = (id, F) => { out[id] = F; for (const e of L.pieces[id].ends) { const cc = e.c === undefined ? null : L.cuts[e.c]; if (cc && cc.a === id && L.pieces[cc.b]) go(cc.b, childFrame(F, e, cc.roll)); } };
  if (L.pieces[L.root]) go(L.root, I3);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// where a ball is pinched

/**
 * How much a loop asks of the ends: the circle round u, as wide as suits it best. The ends marked inside must stand
 * within it and the others out of it, each by its foot and a little more; what they would have to move, squared and
 * weighted (a neck swings all that hangs on it: it counts for more; the neck to the parent cannot move at all).
 */
function scorer(dirs, feet, inside, pinned, neck, toward) {
  const n = dirs.length, w = dirs.map((_, i) => (pinned[i] ? 4000 : neck[i] ? 2.5 : 1)), ins = [], outs = [], th = new Array(n);
  for (let i = 0; i < n; i++) (inside[i] ? ins : outs).push(i);
  // the room the ends inside need between them
  const need = ins.length === 2 ? feet[ins[0]] + feet[ins[1]] + PAD / 2 + CAP_IN : ins.length === 1 ? feet[ins[0]] + CAP_IN : 0;
  let cen = [0, 0, 0];
  for (const i of ins) cen = V.add(cen, dirs[i]);
  const cl = len3(cen);
  const cost = (a) => {
    let s = need > a ? 30 * (need - a) * (need - a) : 0;
    for (const i of ins) { const x = th[i] + feet[i] + CAP_IN - a; if (x > 0) s += w[i] * x * x; }
    for (const o of outs) { const x = a + feet[o] + CAP_OUT - th[o]; if (x > 0) s += w[o] * x * x; }
    return s;
  };
  return (u) => {
    for (let i = 0; i < n; i++) th[i] = ang(dirs[i], u);
    // the narrowest circle that holds what is inside, the widest that keeps clear of what is outside
    let lo = Math.max(need, 0.15), hi = ALPHA_MAX;
    for (const i of ins) lo = Math.max(lo, th[i] + feet[i] + CAP_IN);
    for (const o of outs) hi = Math.min(hi, th[o] - feet[o] - CAP_OUT);
    let alpha = lo, s = 0;
    if (lo > hi) {
      // none fits as the ends stand: the width that asks least (the cost is convex in it)
      lo = 0.15; hi = ALPHA_MAX;
      for (let k = 0; k < 28; k++) { const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3; if (cost(m1) <= cost(m2)) hi = m2; else lo = m1; }
      alpha = (lo + hi) / 2; s = cost(alpha);
    }
    // of loops that ask the same: the narrower, the one nearer the middle of what it holds, the one that faces the eye
    s += 0.004 * alpha * alpha;
    if (cl > 0.3) s += 0.01 * (1 - V.dot(u, cen) / cl);
    if (toward) s -= 0.004 * V.dot(u, toward);
    return { s, alpha, u };
  };
}
/** The loop that asks least: a look all over the ball, then closer round the best few. */
function bestCap(dirs, feet, inside, pinned, neck, toward) {
  const score = scorer(dirs, feet, inside, pinned, neck, toward), seeds = [[0, 1, 0], [0, -1, 0]];
  const N = 320, ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < N; i++) { const y = 1 - (2 * (i + 0.5)) / N, r = Math.sqrt(1 - y * y); seeds.push([r * Math.cos(ga * i), y, r * Math.sin(ga * i)]); }
  let cen = [0, 0, 0];
  dirs.forEach((d, i) => { if (inside[i]) { cen = V.add(cen, d); seeds.push(d); } });
  if (len3(cen) > 1e-6) seeds.push(V.norm(cen));
  if (toward) seeds.push(toward);
  let best = null;
  for (let c of seeds.map(score).sort((p, q) => p.s - q.s).slice(0, 5)) {
    for (let step = 0.12; step > 2e-4; step *= 0.5) {
      for (let again = true; again;) {
        again = false;
        const e1 = perp(c.u), e2 = V.cross(c.u, e1);
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI) / 4, t = score(V.norm(V.add(c.u, V.scale(V.add(V.scale(e1, Math.cos(a)), V.scale(e2, Math.sin(a))), Math.tan(step)))));
          if (t.s < c.s - 1e-12) { c = t; again = true; }
        }
      }
    }
    if (!best || c.s < best.s) best = c;
  }
  return best;
}

/**
 * Where the piece X is pinched to part its ends kx and ky from the others (toward: a direction in X's own frame that
 * breaks a tie, or null).  -> { u, alpha, inside: [bool per end], dirs: [where each end stands when it is pinched], still }
 */
function capPlan(view, cuts, X, kx, ky, toward) {
  const ends = X.ends, n = ends.length, dirs = ends.map((e) => e.d), feet = ends.map((e) => footOf(view, cuts, X.R, e));
  const pinned = ends.map((e) => isUp(X, e)), neck = ends.map((e) => e.c !== undefined), pair = ends.map((e) => e.key === kx || e.key === ky);
  // 1. as they stand: the smallest circle round the two (or, of four ends, round the other two)
  const two = (inside) => {
    const i = inside.indexOf(true), j = inside.lastIndexOf(true), th = ang(dirs[i], dirs[j]);
    if (th > 3) return null;
    const t = clamp((th + feet[j] - feet[i]) / 2, 0, th), alpha = Math.max(t + feet[i], th - t + feet[j]) + CAP_IN;
    if (alpha > ALPHA_MAX) return null;
    const u = slerp(dirs[i], dirs[j], th > 1e-9 ? t / th : 0);
    return ends.every((_, q) => inside[q] || ang(dirs[q], u) >= alpha + feet[q] + CAP_OUT - 1e-9) ? { u, alpha, inside } : null;
  };
  const hit = two(pair) || (n === 4 ? two(pair.map((b) => !b)) : null);
  if (hit) return { ...hit, dirs, still: true };
  // 2. else the circle that asks the ends to move least, with the two inside it or outside it
  let best = null;
  for (const inside of [pair, pair.map((b) => !b)]) {
    const c = bestCap(dirs, feet, inside, pinned, neck, toward);
    if (!best || c.s < best.s - 1e-9) best = { ...c, inside };
  }
  const P = relax(dirs, feet, mobOf(X), { u: best.u, alpha: best.alpha, inside: best.inside });
  const still = Math.max(...P.map((p, i) => ang(p, dirs[i]))) < 0.2 * DEG;
  return { u: best.u, alpha: best.alpha, inside: best.inside, dirs: still ? dirs : P, still };
}

/**
 * Where Cut would pinch the figure for the ends x and y (keys), in space: the loop is the circle round u at the angle
 * alpha from it, on the ball of `piece`; still: nothing has to move first. toward: the direction of the eye, or null.
 */
export function capOf(L, view, x, y, toward = null) {
  const X = Object.values(L.pieces).find((p) => p.ends.some((e) => e.key === x) && p.ends.some((e) => e.key === y));
  if (!X || X.ends.length < 4) return null;
  const F = frames(L)[X.id];
  if (!F) return null;
  const cap = capPlan(view, L.cuts, X, x, y, toward ? V.norm(into(F, toward)) : null);
  return { piece: X.id, still: cap.still, u: span(F, cap.u), alpha: cap.alpha };
}

// ---------------------------------------------------------------------------------------------------------------
// a cut

/**
 * Where a new neck comes to rest so that the eye sees both of its pieces: null (where it is), or swung aside by as
 * little as does it, at most 40 degrees. It is seen well when the neck lies at least 45 degrees off the line of
 * sight and no cone point of either piece stands behind the other piece's ball. keep: the piece that stays (the
 * neck is its end), far: the one that hangs on it; eye: a unit vector in keep's own frame.
 */
function aside(view, L, keep, far, neck, eye) {
  const Rk = bodyR(keep.ends.length), Rf = bodyR(far.ends.length), rho = L.cuts[neck.c].rho;
  const D = neckOf(rho, Rk).x + neckOf(rho, Rf).x, nf = neckOf(rho, Rk).thB;
  const others = keep.ends.filter((e) => e !== neck).map((e) => ({ d: e.d, foot: footOf(view, L.cuts, Rk, e), mid: e.f !== undefined ? Rk + 0.5 * spikeOf(view.orders[e.f], Rk).h : 0 }));
  const mine = far.ends.filter((e) => e.f !== undefined).map((e) => ({ d: e.d, mid: Rf + 0.5 * spikeOf(view.orders[e.f], Rf).h }));
  // how far the point T is from being hidden by the ball of radius r round B (the eye is near: what is in front
  // looks larger, so the ball is taken a fifth wider than it is)
  const clear = (T, B, r) => { const v = V.sub(B, T), along = V.dot(v, eye); return along > 0 ? len3(V.sub(v, V.scale(eye, along))) - 1.2 * r : Infinity; };
  const look = (n) => {
    for (const o of others) if (ang(n, o.d) - nf - o.foot < PAD + 5 * DEG) return null;
    const C = V.scale(n, D), Ff = childFrame(I3, { d: n, fr: carry(neck.fr, neck.d, n) }, 0);
    let seen = Infinity;
    for (const o of others) if (o.mid) seen = Math.min(seen, clear(V.scale(o.d, o.mid), C, Rf));
    for (const q of mine) seen = Math.min(seen, clear(V.add(C, V.scale(span(Ff, q.d), q.mid)), [0, 0, 0], Rk));
    return { seen, ok: seen > 0.2 && Math.abs(V.dot(n, eye)) < Math.SQRT1_2 };
  };
  const here = look(neck.d);
  if (!here || here.ok) return null;
  let best = { ...here, n: null };
  const e1 = perp(neck.d), e2 = V.cross(neck.d, e1);
  for (let sw = 4; sw <= 40 && !best.ok; sw += 4) for (let k = 0; k < 24; k++) {
    const a = (k * TAU) / 24, n = V.norm(V.add(V.scale(neck.d, Math.cos(sw * DEG)), V.scale(V.add(V.scale(e1, Math.cos(a)), V.scale(e2, Math.sin(a))), Math.sin(sw * DEG)))), t = look(n);
    // the first swing that does it, towards where the most is seen; if none does, the one that shows the most
    if (t && (t.ok ? !best.ok || t.seen > best.seen : !best.ok && Math.min(t.seen, 0.2) - Math.abs(V.dot(n, eye)) > Math.min(best.seen, 0.2) - Math.abs(V.dot(best.n || neck.d, eye)))) best = { ...t, n };
  }
  return best.n;
}

/**
 * The phases of a cut that carves the ends x and y (keys) off the piece that has both, along the new cut `id`.
 * view is the model AFTER the cut; toward: the direction of the eye (a tie between two loops goes to the one that
 * faces it). Each phase: { from, to, seconds } (layouts of one tree); the last `to` is at rest.
 */
export function planCut(L0, view, { x, y, id, toward = null }) {
  const A = cloneLayout(L0), X = Object.values(A.pieces).find((p) => p.ends.some((e) => e.key === x) && p.ends.some((e) => e.key === y));
  if (!X) return [{ from: L0, to: build(view), seconds: 0 }];
  const m = cutMap(view)[id], rho = rhoOf(m ? m.len : 2.6), F = frames(A)[X.id] || I3;
  const eye = V.norm(into(F, toward || FRONT)), cap = capPlan(view, A.cuts, X, x, y, eye);
  // 1. the ends that have to make room for the loop lean out of its way
  const G = cloneLayout(A), Xg = G.pieces[X.id];
  Xg.ends.forEach((e, i) => { e.fr = carry(e.fr, e.d, cap.dirs[i]); e.d = cap.dirs[i]; });
  const far = Math.max(...X.ends.map((e, i) => ang(e.d, cap.dirs[i])));
  // 2. the same picture with the piece already in two: what is inside the loop and what is outside, one ball still.
  // The side that has the neck to the parent keeps the piece's place and its frame; the other hangs on it.
  const S0 = cloneLayout(G), Xs = S0.pieces[X.id], RX = Xs.R;
  const capEnds = Xs.ends.filter((_, i) => cap.inside[i]), restEnds = Xs.ends.filter((_, i) => !cap.inside[i]);
  const keepCap = capEnds.some((e) => isUp(X, e)), stay = keepCap ? capEnds : restEnds, go = keepCap ? restEnds : capEnds;
  const nk = keepCap ? V.scale(cap.u, -1) : cap.u;                 // where the new neck stands on the side that stays
  let fr = V.sub(FRONT, V.scale(nk, V.dot(FRONT, nk)));
  if (len3(fr) < 0.35) fr = V.sub(UP, V.scale(nk, V.dot(UP, nk)));
  fr = V.norm(fr);
  const neck = { key: 'c' + id, c: id, d: nk, h: nk, fr, hf: fr }, Fc = childFrame(I3, neck, 0), childId = S0.next++;
  // (where an end stands now is its home from here on)
  S0.pieces[X.id] = { id: X.id, parent: X.parent, R: RX, ends: stay.map((e) => ({ ...e, h: e.d, hf: e.fr })).concat([neck]) };
  S0.pieces[childId] = { id: childId, parent: id, R: RX, ends: [{ key: 'c' + id, c: id, d: DOWN, h: DOWN, fr: FRONT, hf: FRONT }].concat(go.map((e) => { const d = V.norm(into(Fc, e.d)), f = carry(V.norm(into(Fc, e.fr)), d, d); return { ...e, d, h: d, fr: f, hf: f }; })) };
  S0.cuts[id] = { id, a: X.id, b: childId, roll: 0, base: 0, rho, sep: 0, lens: { RX, alpha: cap.alpha, cap: keepCap ? X.id : childId } };
  for (const c of Object.values(S0.cuts)) if (c.id !== id && c.a === X.id && go.some((e) => e.c === c.id)) c.a = childId;
  // 3. at rest: the two apart, each of its own size. No piece turns: the twists are counted from here. When ends had
  // to lean, the loop may face the eye, and the far piece would come to rest in front of the other (or behind it):
  // then its neck swings aside as it comes off, just far enough that neither hides a cone point of the other.
  if (!cap.still) { const to = aside(view, S0, S0.pieces[X.id], S0.pieces[childId], neck, eye); if (to) { neck.hf = carry(neck.fr, neck.d, to); neck.h = to; } }
  rebase(S0, view);
  const S1 = settle(cloneLayout(S0), view);
  S1.cuts[id].lens = S0.cuts[id].lens;
  const phases = [];
  if (!cap.still) phases.push({ from: A, to: G, seconds: clamp(0.25 + 0.5 * far, 0.3, 0.7) });
  phases.push({ from: S0, to: S1, seconds: 1.15, ease: 'split' });
  return phases;
}

/**
 * The phases of joining the two pieces at the cut `id`: the two balls run together into one, every end keeping its
 * place (an end leans only if it would stand across the loop the two meet at).
 */
export function planJoin(L0, view, id) {
  const A = cloneLayout(L0), c = A.cuts[id], P = c && A.pieces[c.a], Q = c && A.pieces[c.b];
  if (!P || !Q) return [{ from: L0, to: build(view), seconds: 0 }];
  const neck = P.ends.find((e) => e.c === id), Fq = childFrame(I3, neck, c.roll);
  // every end as it stands on the one ball, in the near piece's frame
  const all = P.ends.filter((e) => e.c !== id).map((e) => ({ e, q: false, d: e.d, fr: e.fr })).concat(Q.ends.filter((e) => e.c !== id).map((e) => ({ e, q: true, d: span(Fq, e.d), fr: span(Fq, e.fr) })));
  const RX = bodyR(all.length), feet = all.map((o) => footOf(view, A.cuts, RX, o.e)), pinned = all.map((o) => !o.q && isUp(P, o.e)), necks = all.map((o) => o.e.c !== undefined), dirs = all.map((o) => o.d);
  // the loop they meet at: round the neck with the far piece's ends inside it, or round its opposite with the near piece's
  let best = null;
  for (const far of [true, false]) {
    const inside = all.map((o) => o.q === far), s = scorer(dirs, feet, inside, pinned, necks, null)(far ? neck.d : V.scale(neck.d, -1));
    if (!best || s.s < best.s - 1e-9) best = { ...s, inside, far };
  }
  const to = relax(dirs, feet, all.map((o) => (o.q ? mobOf(Q, [o.e])[0] : mobOf(P, [o.e])[0])), { u: best.u, alpha: best.alpha, inside: best.inside });
  all.forEach((o, i) => { if (ang(to[i], o.d) < 1e-9) to[i] = o.d; o.to = to[i]; o.tf = carry(o.fr, o.d, to[i]); });
  // S1: still two pieces, drawn as one ball
  const S1 = cloneLayout(A), P1 = S1.pieces[c.a], Q1 = S1.pieces[c.b];
  for (const o of all) {
    const e = (o.q ? Q1 : P1).ends.find((t) => t.key === o.e.key);
    if (o.to === o.d) continue;
    e.d = o.q ? V.norm(into(Fq, o.to)) : o.to; e.fr = o.q ? carry(V.norm(into(Fq, o.tf)), e.d, e.d) : o.tf;
  }
  S1.cuts[id] = { ...S1.cuts[id], sep: 0, lens: { RX, alpha: best.alpha, cap: best.far ? Q.id : P.id } };
  P1.R = RX; Q1.R = RX;
  // M0: the same picture as one piece
  const M0 = cloneLayout(S1);
  M0.pieces[c.a] = { id: P.id, parent: P.parent, R: RX, ends: all.map((o) => ({ ...o.e, d: o.to, h: o.to, fr: o.tf, hf: o.tf })) };
  delete M0.pieces[c.b]; delete M0.cuts[id];
  for (const cc of Object.values(M0.cuts)) if (cc.a === c.b) cc.a = c.a;
  rebase(M0, view);
  const M1 = settle(cloneLayout(M0), view);
  const moved = M1.pieces[c.a].ends.some((e, i) => ang(e.d, M0.pieces[c.a].ends[i].d) > 0.2 * DEG);
  const A1 = cloneLayout(A);
  A1.cuts[id].lens = S1.cuts[id].lens;
  return [{ from: A1, to: S1, seconds: 1.0, ease: 'join' }, { from: M0, to: M1, seconds: moved ? 0.4 : 0 }];
}

// ---------------------------------------------------------------------------------------------------------------
// where everything is

/** How two balls that started as one stand while they pinch apart (s from 0, one ball, to 1, two with the cut open). */
export function lensAt(s, { RX, alpha }, Rcap, Roth, rhoC) {
  const c0 = RX * Math.cos(alpha), yf = Math.sqrt(Rcap * Rcap + Q2), s0 = c0 / (c0 + yf);
  const ycap = -c0 + (c0 + yf) * s;
  const Rd = Math.min(Rcap, RX * Math.sin(alpha)) * 0.98;
  const rc = s <= s0 ? lerp(RX, Rd, smooth(s / s0)) : lerp(Rd, Rcap, smooth((s - s0) / (1 - s0)));
  const q = rc * rc - ycap * ycap, ro = lerp(RX, Roth, smooth(s));
  const xoth = Math.sqrt(Math.max(0, ro * ro - q));
  const b = smooth(s / 0.4);
  return { rc, ro, ycap, xoth, q, rim: Math.sqrt(Math.max(q, 0) + b * b * rhoC * rhoC), gap: GAP * smooth(clamp(-q / Q2, 0, 1)), b };
}

/**
 * The middle line of a handle's tube, from the rim of one port (centre a.rimC, heading out along a.dir) to the rim of
 * the other: a smooth curve that leaves each port square to its rim and swings wide of the balls it starts from.
 * 49 points, evenly spaced in the curve's own parameter.
 */
export function tubePath(a, b) {
  const P0 = a.rimC, P3 = b.rimC, chord = Math.hypot(P3[0] - P0[0], P3[1] - P0[1], P3[2] - P0[2]);
  // (two ports that face away from each other need a longer swing than two that face each other)
  const away = 1 - V.dot(a.dir, V.norm(V.sub(P3, P0))) + 1 + V.dot(b.dir, V.norm(V.sub(P3, P0))), h = clamp(0.38 * chord * (0.7 + 0.45 * away), 0.45, 3.2);
  const P1 = V.add(P0, V.scale(a.dir, h)), P2 = V.add(P3, V.scale(b.dir, h)), out = [];
  for (let i = 0; i <= 48; i++) {
    const t = i / 48, u = 1 - t, k0 = u * u * u, k1 = 3 * u * u * t, k2 = 3 * u * t * t, k3 = t * t * t;
    out.push([k0 * P0[0] + k1 * P1[0] + k2 * P2[0] + k3 * P3[0], k0 * P0[1] + k1 * P1[1] + k2 * P2[1] + k3 * P3[1], k0 * P0[2] + k1 * P1[2] + k2 * P2[2] + k3 * P3[2]]);
  }
  return out;
}

/**
 * pose(layout, view) -> {
 *   pieces: [{ id, c, F: [x, y, z] (unit vectors), R, ends: [end] }],
 *   end: { key, f | c, dir (world unit), kind: 'spike', th0, h, tip }
 *      | { key, c, dir, kind: 'neck', rimH, rimR, zb, thB, blend, rimC (centre of the rim), open (0..1: the gap),
 *          mark (a point of the rim: the bead. The beads of the two sides of a cut face each other when its twist is 0) },
 *      | the same with kind: 'port', s (0: o-, 1: o+), front: one end of a handle, where its tube sets out,
 *   tubes: [{ c, a, b (the two ports), rho, tw, path: [points of its middle line] }],
 *   centre, radius }
 */
export function pose(L, view) {
  const out = [], byId = {}, ports = [];
  const place = (id, c, F) => {
    const p = L.pieces[id];
    let R = p.R;
    // while a cut of this piece is still pinching, the piece's radius is the lens's
    const myLens = Object.values(L.cuts).find((cc) => cc.sep < 1 && cc.lens && (cc.a === id || cc.b === id));
    let lens = null;
    if (myLens) {
      const capP = L.pieces[myLens.lens.cap], othP = L.pieces[myLens.a === myLens.lens.cap ? myLens.b : myLens.a];
      lens = lensAt(myLens.sep, myLens.lens, bodyR(capP.ends.length), bodyR(othP.ends.length), myLens.rho);
      R = id === myLens.lens.cap ? lens.rc : lens.ro;
    }
    const rec = { id, c, F, R, ends: [] };
    out.push(rec); byId[id] = rec;
    // where every end points, and how wide the feet of those at rest are (a neck that is pinching keeps off them)
    const dirs = p.ends.map((e) => span(F, e.d));
    const feet = p.ends.map((e) => { if (e.f !== undefined) return spikeOf(view.orders[e.f], R).th0; const cc = L.cuts[e.c]; return cc.sep < 1 && cc.lens && lens ? null : neckOf(cc.rho, R).thB; });
    for (const [i, e] of p.ends.entries()) {
      const dir = dirs[i];
      if (e.f !== undefined) {
        const sp = spikeOf(view.orders[e.f], R);
        rec.ends.push({ key: e.key, f: e.f, dir, kind: 'spike', th0: sp.th0, h: sp.h, cusp: !!sp.cusp, tip: V.add(c, V.scale(dir, R + sp.h)) });
        continue;
      }
      const cc = L.cuts[e.c];
      let x, rimR, gap, blend, delta;
      if (cc.sep < 1 && cc.lens && lens) {
        x = id === cc.lens.cap ? lens.ycap : lens.xoth; rimR = lens.rim; gap = lens.gap; blend = lens.b;
        delta = blend * neckOf(cc.rho, id === cc.lens.cap ? bodyR(L.pieces[cc.lens.cap].ends.length) : bodyR(p.ends.length)).delta;
      } else { const nk = neckOf(cc.rho, R); x = nk.x; rimR = cc.rho; gap = GAP; blend = 1; delta = nk.delta; }
      let zb = clamp(x - delta, -0.995 * R, 0.995 * R);
      const rimH = x - gap / 2;
      if (feet[i] === null) {
        // half-way through a pinch the neck's flared foot is at its widest: it stops short of the other ends' feet
        let lim = Math.PI;
        for (let j = 0; j < dirs.length; j++) if (j !== i && feet[j] !== null) lim = Math.min(lim, ang(dir, dirs[j]) - feet[j] - 1.5 * DEG);
        zb = Math.max(zb, R * Math.cos(Math.max(0.05, lim)));
      }
      // the bead: on the near side at the front of what hangs there; on the far side where that front is when the twist is 0
      const bead = cc.b === id ? V.turn(F[1], F[2], -(cc.base || 0)) : span(F, e.fr);
      const end = { key: e.key, c: e.c, dir, kind: 'neck', x, rimH, rimR, zb, thB: Math.acos(zb / R), blend, open: gap / GAP, rimC: V.add(c, V.scale(dir, rimH)), mark: V.add(V.add(c, V.scale(dir, rimH)), V.scale(bead, rimR)) };
      // one end of a handle: a port, from which its tube sets out (front: a direction across it, to start the tube's own frame from)
      if (e.s !== undefined) { end.kind = 'port'; end.s = e.s; end.front = bead; end.piece = id; ports.push(end); }
      // a mirror: the surface ends there, at the rim (no gap: nothing lies across)
      // (an open funnel: a mirror's end with a bell in place of its pane of glass; flare, bell)
      else if (cc.mirror) { end.kind = 'mirror'; end.rimH = x; end.rimC = V.add(c, V.scale(dir, x)); if (cc.flare) { end.flare = true; end.bell = BELL; } }
      // a crown: across the neck's gap stands its collar, a cup whose rim is the mirror, with a point for every corner;
      // it is turned about the neck by the twist (roll), like any piece that hangs on a cut
      else if (cc.crown) { end.kind = 'crown'; end.corners = cc.crown; end.front = bead; end.roll = cc.roll; }
      rec.ends.push(end);
      // the piece across the cut, if this is the near side
      if (cc.a === id && L.pieces[cc.b]) {
        const child = L.pieces[cc.b];
        let y;
        if (cc.sep < 1 && cc.lens && lens) y = cc.b === cc.lens.cap ? lens.ycap : lens.xoth;
        else y = neckOf(cc.rho, child.R).x;
        // (a child that is itself pinching at another cut has that lens's radius; one cut pinches at a time)
        place(cc.b, V.add(c, V.scale(dir, x + y)), childFrame(F, e, cc.roll));
      }
    }
  };
  if (L.pieces[L.root]) place(L.root, [0, 0, 0], I3);
  // the handles: a tube from the port of o- to the port of o+, as wide as the waist is long; tw: its twist
  const tubes = [], cm = cutMap(view);
  for (const a of ports) {
    if (a.s !== 0) continue;
    const b = ports.find((q) => q.s === 1 && q.c === a.c);
    if (!b) continue;
    const path = tubePath(a, b);
    tubes.push({ c: a.c, a, b, rho: a.rimR, tw: cm[a.c] ? cm[a.c].tw : 0, path });
  }
  // What must stay in view: every ball, and all that stands out of one: a spike, a tube, a mirror's rim, an open
  // neck's, and a crown's cup, which reaches 0.77 past its rim and widens to 1.42 of it (gl3.js, crown). Each as a
  // point with room round it. The middle is the middle of them all, so that a figure with a crown on one side is
  // not held off-centre with half the canvas empty. (Until Tue 1 Dec 2026 only balls, spikes and tubes counted: a
  // crown stuck out of what was kept in view, and on a narrow canvas was cut off at the edge as the page opened.)
  const blobs = [];
  for (const p of out) {
    blobs.push([p.c, p.R + 0.1]);
    for (const e of p.ends) {
      if (e.kind === 'spike') blobs.push([e.tip, 0.34]);
      else if (e.kind === 'crown') {
        blobs.push([V.add(p.c, V.scale(e.dir, e.rimH + 0.77)), 1.42 * e.rimR + 0.3]);
        // (a corner at infinity: its tongue stands 0.75 above the cup's rim, a little outside it: gl3.js, crown)
        if (e.corners.includes(Infinity)) blobs.push([V.add(p.c, V.scale(e.dir, e.rimH + 0.85)), 1.67 * e.rimR + 0.5]);
      }
      // (an open funnel's bell reaches BELL.len past its rim and widens to BELL.wide of it)
      else if (e.flare && e.rimC && Number.isFinite(e.rimR)) blobs.push([V.add(e.rimC, V.scale(e.dir, BELL.len * e.rimR)), BELL.wide * e.rimR + 0.12]);
      else if (e.rimC && Number.isFinite(e.rimR)) blobs.push([e.rimC, e.rimR + 0.12]);
    }
  }
  for (const t of tubes) for (const q of t.path) blobs.push([q, t.rho + 0.25]);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const [q, pad] of blobs) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k] - pad); hi[k] = Math.max(hi[k], q[k] + pad); }
  const centre = blobs.length ? [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2] : [0, 0, 0];
  let radius = 1;
  for (const [q, pad] of blobs) radius = Math.max(radius, Math.hypot(q[0] - centre[0], q[1] - centre[1], q[2] - centre[2]) + pad);
  return { pieces: out, byId, centre, radius, tubes };
}

export { keyOf, cloneLayout };
