// weaving.js — how the weave is shown: what each band parts, its colour, and its place in the pile.
//
// weave.js finds the bands (a band along every short simple closed geodesic) and says nothing of how they are
// drawn. This file says: a band's colour is the way its geodesic divides the surface's point features (cone points
// and cusps) in two, so that on a sphere with four of them there are three colours, one for each way of pairing
// them, as on his PQRS pages (PQ|RS blue, PR|QS orange, PS|QR purple); bands of one colour run into one another
// where they cross; and the colours lie in a pile whose order never changes. A band that divides nothing runs round
// a handle: it is coloured by which handles it runs through (it crosses such a handle's waist an odd number of
// times), and is gray if it runs through none.
//
// Why a pile and not a weave that goes over and under by turns: while a slider moves, three bands pass through one
// point now and then. Where each of three bands is over one of the others and under the other, that cannot happen
// without the three crossings changing at once, a jump; where the order is that of a pile (if a is over b and b
// over c then a is over c) it happens with no change at all. So the order here is a pile's.
//
// No DOM here and no drawing.

/** The colours of the ways of dividing the features, in order; and that of a band that divides nothing. */
export const PARTS = ['#0072B2', '#D55E00', '#882E72', '#009E73', '#E69F00', '#56B4E9', '#CC79A7', '#8C6D1F'];
export const PLAIN = '#56646f';
/**
 * The colours of the bands that run through handles, by which handles: through the first alone, the second alone,
 * both, the third alone, ... (the handles as bits). Why the waists and nothing finer: a band's colour must stay with
 * it while a slider moves, and be the same for one surface however it was reached. A full Twist of a cut brings the
 * surface back with its closed geodesics carried round that cut, so a colour may only say what no such twist changes;
 * the cuts that can be made all lie off the waists, so how often a band crosses a waist, odd or even, is that.
 */
export const THROUGH = ['#E69F00', '#56B4E9', '#CC79A7', '#8C6D1F', '#009E73', '#D55E00', '#0072B2'];

const bits = (x) => { let n = 0; for (; x; x &= x - 1) n++; return n; };

/**
 * What class k parts.
 *   lines   linesOf's list (weave.js): { n, k } in the hyperbolic plane (n a line's unit normal), { p, t, k } in the
 *           flat plane (a point of the line and its unit direction). Every line of the class that passes within R
 *           of the picture's centre must be in it.
 *   pts     copies of the point features that lie within R of the centre: { f, p } (a point: [x, y, w] with
 *           w^2 - x^2 - y^2 = 1, or [x, y] in the flat plane) or { f, X } (a cusp: a point of the rim, [x, y, w] with
 *           w^2 = x^2 + y^2)
 *   nF      how many point features there are (f runs from 0)
 *   wit     other points to tell by, each { g, p }: copies of one point of the surface share a g (the page gives
 *           the places on a handle's waist, once a turn). They add nothing to the mask; two of one g on different
 *           sides say that the class does not divide the surface, as two copies of a feature do. Near a handle
 *           they are what tells: the motion that carries one to the next goes through the handle, and moves the
 *           cone points, which lie off it, much farther, often out of sight.
 * Returns { sep, mask }: sep false if the class does not divide the surface (two copies of one point lie on
 * different sides of its lines: it runs round a handle), and mask: the features on the side away from the feature
 * of the lowest number, as bits. A class that is the segment between two cone points of order 2, there and back,
 * parts those two from the rest. null if there is nothing to tell by (no line, or no point in sight).
 * "Does not divide" is certain. "Divides" says that no two copies in sight were parted: a class that runs round a
 * handle whose every telling pair is out of sight is taken to divide (the page asks what it knows otherwise first:
 * groupsOf, opts.through and opts.plain).
 */
export function partOf(lines, k, pts, nF, wit = []) {
  const full = nF >= 31 ? 0x7fffffff : (1 << nF) - 1, norm = (mask) => (mask & 1 ? ~mask & full : mask);
  const own = [];
  for (const l of lines) if (l.k === k) own.push(l);
  if (!own.length || (nF >= 1 ? !pts.length : !wit.length)) return null;
  if (own[0].t) {
    // the flat plane (2222): every line of a class runs through cone points, two kinds of them by turns; the class
    // is the segment between two, there and back, and parts those two from the other two
    let line = null, f0 = Infinity;
    for (const q of pts) {
      if (!q.p || q.f >= f0) continue;
      for (const l of own) if (Math.abs((q.p[0] - l.p[0]) * l.t[1] - (q.p[1] - l.p[1]) * l.t[0]) < 1e-6) { line = l; f0 = q.f; break; }
    }
    if (!line) return null;
    let mask = 0;                                                         // (the flat plane has no handles: no wit)
    for (const q of pts) if (q.p && Math.abs((q.p[0] - line.p[0]) * line.t[1] - (q.p[1] - line.p[1]) * line.t[0]) < 1e-6) mask |= 1 << q.f;
    return { sep: true, mask: norm(mask) };
  }
  // The hyperbolic plane. The lines of a class that divides the surface divide the plane into pieces of two kinds
  // by turns: which kind a point is in is whether an even or an odd number of the lines pass between it and a fixed
  // point. The fixed point is one that lies on none of them.
  const side = (n, v) => n[0] * v[0] + n[1] * v[1] - n[2] * v[2];
  let base = null;
  for (const [d, a] of [[0, 0], [0.31, 0.7], [0.23, 2.9], [0.17, 4.6], [0.4, 1.9]]) {
    const b = [Math.sinh(d) * Math.cos(a), Math.sinh(d) * Math.sin(a), Math.cosh(d)];
    let clear = true;
    for (const l of own) if (Math.abs(side(l.n, b)) < 1e-6) { clear = false; break; }
    if (clear) { base = b; break; }
  }
  if (!base) return null;
  const sb = own.map((l) => side(l.n, base) > 0);
  const par = new Int8Array(nF).fill(-1);
  let on = 0, sep = true, any = false;
  for (const q of pts) {
    const v = q.p || q.X;
    if (!v || q.f >= nF) continue;
    let odd = 0, lies = false;
    for (let j = 0; j < own.length; j++) {
      const s = side(own[j].n, v);
      if (Math.abs(s) < 1e-7 * Math.max(1, v[2])) { lies = true; break; }
      if ((s > 0) !== sb[j]) odd ^= 1;
    }
    any = true;
    if (lies) { on |= 1 << q.f; continue; }
    if (par[q.f] < 0) par[q.f] = odd; else if (par[q.f] !== odd) sep = false;
  }
  const seen = new Map();
  for (const q of wit) {
    let odd = 0, lies = false;
    for (let j = 0; j < own.length; j++) {
      const s = side(own[j].n, q.p);
      if (Math.abs(s) < 1e-7 * Math.max(1, q.p[2])) { lies = true; break; }
      if ((s > 0) !== sb[j]) odd ^= 1;
    }
    if (lies) continue;
    any = true;
    const was = seen.get(q.g);
    if (was === undefined) seen.set(q.g, odd); else if (was !== odd) sep = false;
  }
  if (!any) return null;
  if (!sep && !on) return { sep: false, mask: 0 };
  // (a feature with no copy in sight: nothing can be said of the class yet)
  for (let f = 0; f < nF; f++) if (par[f] < 0 && !(on >> f & 1)) return null;
  if (on) return { sep: true, mask: norm(on) };
  if (!sep) return { sep: false, mask: 0 };
  let mask = 0;
  for (let f = 0; f < nF; f++) if (par[f] === 1) mask |= 1 << f;
  return { sep: true, mask: norm(mask) };
}

/**
 * A band's number among the ways of dividing nF features with two or more on each side (so four features have
 * three, in the order PQ|RS, PR|QS, PS|QR); -1 for a band that divides nothing, -2 for one that leaves fewer than
 * two features on a side (it carves off a handle or a mirror, with one feature or with none).
 */
export function rankOf(part, nF) {
  if (!part || !part.sep) return -1;
  const m = part.mask, side = Math.min(bits(m), nF - bits(m));
  if (side < 2) return -2;
  // (masks with bit 0 clear and two or more on each side, from the largest down; nF is small: a surface this page
  // takes has few features)
  if (nF > 16) return m % PARTS.length;
  let rank = 0;
  const full = (1 << nF) - 1;
  for (let x = full - 1; x > m; x -= 2) { const b = bits(x); if (Math.min(b, nF - b) >= 2) rank++; }
  return rank;
}
/**
 * The colour of a band from what it parts. Two or more features on each side: the colour of that way of dividing
 * them. One feature alone on a side (the rest of that side is a handle or a mirror): that feature's own colour
 * (colors: the features' colours, by number). No feature on a side: ALONE. A band that divides nothing: PLAIN.
 */
export const ALONE = '#009E73';
export function colorOf(part, nF, colors = PARTS) {
  const r = rankOf(part, nF);
  if (r === -1) return PLAIN;
  if (r >= 0) return PARTS[r % PARTS.length];
  const m = part.mask, full = (1 << nF) - 1, lone = bits(m) === 1 ? m : bits(~m & full) === 1 ? ~m & full : 0;
  return lone ? colors[Math.round(Math.log2(lone)) % colors.length] : ALONE;
}

/** The pile, bottom first: a band that divides nothing, then the colours of the parts from the last to the first. */
const TIER = new Map([PLAIN, ...PARTS.slice().reverse()].map((c, i) => [c, i]));

/**
 * The groups disc.js draws, bottom first: one a colour, each with the lines of every class of that colour in sight
 * and how wide each is. Bands of one colour run into one another where they cross (two bands that part the features
 * the same way are of one kind), and the colours lie in a pile whose order is fixed. So the picture is the same
 * however the surface is cut and whatever the classes are called, and nothing in it changes place while a slider
 * moves. A class shown as chosen is drawn once more on top of the pile, as a group of its own with on: true.
 *   W, lines   weave.js: the weave, and linesOf's list
 *   bandOf     weave.js bandOf
 *   pts, nF    as partOf takes them
 *   memo       a Map the caller keeps while the surface and its cuts stay: a class's colour is worked out once
 *   opts.colors  the point features' own colours, by number
 *   opts.loose   the classes are not simple ones (a surface of three features has none): each has a colour by its
 *                place in the list, and they are not told apart by what they part
 *   opts.through  (class) -> which handles it runs through, as bits (0: none); a class that runs through one
 *                divides nothing, and has the colour of that set of handles
 *   opts.plain   (class) -> true if it is known to divide nothing (a handle's own waist)
 *   opts.own     (class) -> the colour of a class that is a feature's own curve (an open funnel's cuff: the funnel's), else null
 *   opts.wit     partOf's other points to tell by
 *   opts.grow  (key) -> 0..1: how far a class that has just been found has grown (1: all the way)
 *   opts.lit   (class) -> whether it is shown as chosen
 */
export function groupsOf(W, lines, bandOf, pts, nF, memo, opts = {}) {
  const by = new Map();
  for (const l of lines) { let g = by.get(l.k); if (!g) by.set(l.k, g = []); g.push(l); }
  const groups = new Map(), lit = [];
  for (const [k, ls] of by) {
    const c = W.classes[k];
    if (!c) continue;
    let half = bandOf(W, k).half;
    if (opts.grow) half *= opts.grow(c.key);
    if (!(half > 0)) continue;
    let color = memo.get(c.key);
    if (color === undefined) {
      const own = opts.own ? opts.own(c) : null;
      if (own) { color = own; memo.set(c.key, color); }                     // (a funnel's cuff: the funnel's colour)
      else if (opts.loose) { color = PARTS[k % PARTS.length]; memo.set(c.key, color); }
      else if (c.mirror) { color = PLAIN; memo.set(c.key, color); }         // (the mirror itself: its two sides are one)
      else if (opts.through && opts.through(c) > 0) { color = THROUGH[(opts.through(c) - 1) % THROUGH.length]; memo.set(c.key, color); }
      else if (opts.plain && opts.plain(c)) { color = PLAIN; memo.set(c.key, color); }
      else {
        const part = partOf(lines, k, pts, nF, opts.wit || []);
        color = colorOf(part, nF, opts.colors);
        if (part || (nF < 1 && !opts.wit)) memo.set(c.key, color);          // (nothing to tell by yet: asked again at the next picture)
      }
    }
    const mine = ls.map((l) => (l.n ? { n: l.n, half } : { p: l.p, t: l.t, half }));
    let g = groups.get(color);
    if (!g) groups.set(color, g = { color, lines: [] });
    for (const l of mine) g.lines.push(l);
    if (opts.lit && opts.lit(c)) lit.push({ color, on: true, lines: mine });
  }
  const tier = (c) => (TIER.has(c) ? TIER.get(c) : 0.5);
  return [...groups.values()].sort((a, b) => tier(a.color) - tier(b.color) || (a.color < b.color ? -1 : 1)).concat(lit);
}
