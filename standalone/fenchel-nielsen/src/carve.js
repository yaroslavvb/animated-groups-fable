// carve.js — "Cut": carve the two chosen features off along the geodesic that isolates them.
//
// After Chaim Goodman-Strauss (25 Nov 2026): between two features there is a shortest arc; the features and the arc
// are one tree; the geodesic that parts that tree from everything else is the cut, and it is a feature in its own
// right from then on. Here a feature is a cone point or a cut already made, and the arc is looked for inside the
// PIECE that has both as ends (what the visible cuts leave of the surface around them).
//
//   canCut(st, x, y)   -> { ok, piece, why }        x, y: { f } (a cone point) or { c } (a visible cut)
//   findArc(st, x, y)  -> { d, a, b, line, K, len, ... }   the shortest arc and the cut it gives, in the picture
//   cut(st, x, y)      -> { st, id, fresh }         a NEW state with the cut made visible; the pattern is not moved
//   join(st, c)        -> st                        the cut c is hidden again (it stays a coordinate)
//
// How a cut is made. The piece is tiled by the hexagons of its hidden pants; the shortest arc is found by walking
// those tiles outward from one copy of x until no nearer copy of y can be left. If the cut is one of the hidden
// cuts, it is only shown. If not, the hidden cuts it crosses are given up, and the part of the piece they held
// together is cut afresh, as a chain grown from the new cut: next to the cut the nearest end still free is carved
// off, and so on (the nearest copy of an end, seen from a cut, always lies beyond it and not back over what is
// already carved, so no test for crossings is needed). Every twist that touches the new pants is then read off the
// picture: the coordinates change, the pattern does not.
//
// Numbers. In the hyperbolic plane a rounding error far from where one looks is magnified on the way back, so every
// walk is done in LOCAL coordinates: the tile it starts from stands in its standard position, and W carries local
// coordinates to the picture's. What comes out of a walk is a handful of plain numbers (lengths, twists) and one
// motion for the view, each a product taken outward.

import { I3, mul, mulAll, apply, inv, tx, mdot, unitPt, dist, footOn, meet, commonPerp, frameToward, posOf, leftOf, reflect, tidy, ROT_PI } from './hyp.js';
import { hexagon, thirdFrom } from './pants.js';
import { geometry, pieces, endSpec, TileSet, evenAt, locate, reroot, cloneState, wrapTw, checkState, tilesWithin } from './tree.js';

const same = (a, b) => (a.f !== undefined ? a.f === b.f : a.c !== undefined && String(a.c) === String(b.c));
const nameOf = (e) => (e.f !== undefined ? 'f' + e.f : 'c' + e.c);
const atanhC = (x) => Math.atanh(Math.max(-1 + 1e-15, Math.min(1 - 1e-15, x)));

class Heap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(t) { const a = this.a; let i = a.length; a.push(t); while (i > 0) { const p = (i - 1) >> 1; if (a[p].lb <= a[i].lb) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() { const a = this.a, top = a[0], last = a.pop(); if (a.length) { a[0] = last; let i = 0; for (;;) { let m = i; const l = 2 * i + 1, r = l + 1; if (l < a.length && a[l].lb < a[m].lb) m = l; if (r < a.length && a[r].lb < a[m].lb) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } } return top; }
}

/** The piece that has both x and y as ends. */
export function canCut(st, x, y) {
  if (!x || !y) return { ok: false, why: 'pick two features' };
  if (same(x, y)) return { ok: false, why: 'pick two different features' };
  for (const e of [x, y]) if (e.c !== undefined && !(st.cuts[e.c] && st.cuts[e.c].vis)) return { ok: false, why: 'that cut is not there' };
  const P = pieces(st);
  const has = (p, e) => p.ends.some((q) => same(q, e));
  const piece = P.list.findIndex((p) => has(p, x) && has(p, y));
  if (piece < 0) return { ok: false, why: 'these two lie in different pieces' };
  if (P.list[piece].ends.length < 4) return { ok: false, why: 'that piece is a pair of pants already: nothing is left to cut in it' };
  return { ok: true, piece, P };
}

// ---- distances to a tile (exact: the walk then visits only the tiles within reach)
const between = (f, u, v) => { const c = -mdot(u, v) * (1 + 1e-9) + 1e-9; return -mdot(u, f) <= c && -mdot(v, f) <= c; };
function ptSeg(p, u, v, n) {
  const s = mdot(p, n), f = unitPt([p[0] - s * n[0], p[1] - s * n[1], p[2] - s * n[2]]);
  return between(f, u, v) ? Math.abs(Math.asinh(s)) : Math.min(dist(p, u), dist(p, v));
}
function segSeg(u1, v1, n1, u2, v2, n2) {
  const g = Math.abs(mdot(n1, n2));
  if (g < 1 - 1e-12) { const X = meet(n1, n2); if (between(X, u1, v1) && between(X, u2, v2)) return 0; }
  else if (g > 1 + 1e-12) { const perp = commonPerp(n1, n2), f1 = meet(n1, perp), f2 = meet(n2, perp); if (between(f1, u1, v1) && between(f2, u2, v2)) return Math.acosh(g); }
  return Math.min(ptSeg(u1, u2, v2, n2), ptSeg(v1, u2, v2, n2), ptSeg(u2, u1, v1, n1), ptSeg(v2, u1, v1, n1));
}
/** How far the start (a point or a segment) is from the tile of hexagon H carried by M. */
function gapTo(start, H, M) {
  const m = H.verts.length, V = new Array(m), N = new Array(m);
  for (let k = 0; k < m; k++) { V[k] = apply(M, H.verts[k]); N[k] = apply(M, H.sides[k].n); }
  const inside = (p) => { for (let k = 0; k < m; k++) if (mdot(p, N[k]) > 1e-12) return false; return true; };
  let best = Infinity;
  if (start.kind === 'pt') {
    if (!H.flat && inside(start.p)) return 0;
    for (let k = 0; k < m; k++) best = Math.min(best, ptSeg(start.p, V[k], V[(k + 1) % m], N[k]));
    return best;
  }
  if (!H.flat && (inside(start.u) || inside(start.v))) return 0;
  for (let k = 0; k < m; k++) best = Math.min(best, segSeg(start.u, start.v, start.n, V[k], V[(k + 1) % m], N[k]));
  return best;
}

// ---- a start: one copy of an end, as a point or as one full turn of a cuff
function segStart(F, len, more = {}) { return { kind: 'seg', F, Fi: inv(F), n: leftOf(F), len, u: posOf(F), v: apply(F, [Math.sinh(len), 0, Math.cosh(len)]), ...more }; }
const coordIn = (seg, p) => { const y = apply(seg.Fi, p); return { s: atanhC(y[0] / y[2]), h: Math.asinh(y[1]) }; };

/** The distance from the start to one copy of an end (a point P or a line n), with the two feet; null if this copy is not the one to look at. */
function reach(start, target, anywhere = false) {
  if (start.kind === 'pt') {
    if (target.P) return { d: dist(start.p, target.P), a: start.p, b: target.P };
    return { d: Math.abs(Math.asinh(mdot(start.p, target.n))), a: start.p, b: footOn(start.p, target.n) };
  }
  if (target.P) {
    const q = coordIn(start, target.P);
    if (!anywhere && (q.s < -1e-12 || q.s >= start.len - 1e-12)) return null;
    return { d: Math.abs(q.h), a: footOn(target.P, start.n), b: target.P };
  }
  const g = Math.abs(mdot(start.n, target.n));
  if (g <= 1 + 1e-13) return anywhere ? { d: 0, a: start.u, b: start.u } : null;      // the same line, or lines that meet
  const perp = commonPerp(start.n, target.n), a = meet(start.n, perp), b = meet(target.n, perp), s = coordIn(start, a).s;
  if (!anywhere && (s < -1e-12 || s >= start.len - 1e-12)) return null;
  return { d: Math.acosh(g), a, b };
}

/**
 * The nearest copy of any of the `targets` (ends of the piece), walking the tiles outward from `from`.
 * allowed(c): may the walk cross the cut c. Returns { d, a, b, tile, i, end } or null.
 */
function nearest(st, geo, start, targets, allowed, from, max = 80000) {
  const seen = new TileSet(), heap = new Heap();
  const add = (t) => { const H = geo.hex[t.y]; if (!seen.add(t.y, t.par, apply(t.M, H.centre))) return; t.lb = gapTo(start, H, t.M); heap.push(t); };
  add({ y: from.y, par: from.par, M: from.M });
  let best = null, count = 0;
  while (heap.size) {
    const t = heap.pop();
    if (best && t.lb > best.d + 1e-9) break;
    if (++count > max) throw new Error('these two are too far apart: no shortest arc between them was found');
    const H = geo.hex[t.y], ends = st.pants[t.y];
    for (let i = 0; i < 3; i++) {
      const tg = targets.find((q) => same(q, ends[i]));
      if (!tg) continue;
      const E = H.end[i], r = reach(start, E.kind === 'cone' ? { P: apply(t.M, E.P) } : { n: apply(t.M, E.n) });
      if (r && r.d > 1e-9 && (!best || r.d < best.d - 1e-9)) best = { ...r, tile: t, i, end: tg };
    }
    for (const r of geo.nb[t.y][t.par]) {
      if (r.via.cut !== undefined && !allowed(r.via.cut)) continue;
      add({ y: r.y, par: r.par, M: mul(t.M, r.M) });
    }
  }
  return best;
}

/** The tiles that touch a segment (walking from the tile that holds its first point). */
function tilesAlong(st, geo, seg, from, allowed, accept = null, tol = 1e-9) {
  const first = locate(geo, seg.u, from, 30000, accept, tol);
  if (!first) return [];
  const seen = new TileSet(), out = [first];
  seen.add(first.y, first.par, apply(first.M, geo.hex[first.y].centre));
  for (let q = 0; q < out.length; q++) {
    const t = out[q];
    for (const r of geo.nb[t.y][t.par]) {
      if (r.via.cut !== undefined && !allowed(r.via.cut)) continue;
      const Mn = mul(t.M, r.M), Hn = geo.hex[r.y];
      if (gapTo(seg, Hn, Mn) > tol) continue;
      if (seen.add(r.y, r.par, apply(Mn, Hn.centre))) out.push({ y: r.y, par: r.par, M: Mn });
    }
  }
  return out;
}

/** Local coordinates in which the tile t stands in (or mirrored next to) its standard position: { L, tile }, old = L * new. */
function standOn(geo, t) {
  if (t.par === 0) return { L: t.M, tile: { y: t.y, par: 0, M: I3.slice() } };
  const R = geo.hex[t.y].refl[2];
  return { L: mul(t.M, R), tile: { y: t.y, par: 1, M: R } };
}

/** The pair of pants on the left of the arc a -> b between a copy of e0 (at a) and a copy of e1 (at b). */
function pantsOn(spec0, spec1, a, b, d, third = null) {
  let s2 = third;
  if (!s2) {
    const c2 = thirdFrom(spec0, spec1, d);
    if (!(c2 > 1 + 1e-9)) throw new Error('carve: these two features are not parted from the rest by a geodesic');
    s2 = { cuff: 2 * Math.acosh(c2) };
  }
  const H = hexagon([spec0, spec1, s2]);
  if (third && Math.abs(H.d - d) > 1e-5 * (1 + d)) throw new Error('carve: the last pair of pants does not close (' + (H.d - d).toExponential(2) + ')');
  return { H, N: mul(frameToward(a, b), tx(H.d / 2)) };
}

const sameLine = (n1, n2) => Math.min(Math.max(Math.abs(n1[0] - n2[0]), Math.abs(n1[1] - n2[1]), Math.abs(n1[2] - n2[2])), Math.max(Math.abs(n1[0] + n2[0]), Math.abs(n1[1] + n2[1]), Math.abs(n1[2] + n2[2]))) < 1e-5 * (1 + Math.abs(n1[2]));

/**
 * Walking coordinates: `from` is a tile standing in (or mirrored next to) its standard position, W carries these
 * coordinates to the picture's. restand moves them onto the tile that holds the point p and returns the motion that
 * re-expresses anything known in the old coordinates (null if p was not found: nothing changes).
 */
function restand(geo, fr, p, accept) {
  const t = locate(geo, p, fr.from, 30000, accept, 1e-7);
  if (!t) return null;
  const s = standOn(geo, t);
  fr.W = mul(fr.W, s.L); fr.from = s.tile;
  return inv(s.L);
}

/**
 * The same arc, measured again from close by: the coordinates are moved onto the arc's foot on the start, and the
 * copy of the end it reaches is found again from there (a motion known 8 away is only good to 1e-9 or so; one known
 * 12 away to 1e-6). Returns { start, hit, Li } in the new coordinates (Li re-expresses anything else), or null.
 */
function refine(st, geo, fr, start, hit, accept) {
  const Li = restand(geo, fr, hit.a, accept);
  if (!Li) return null;
  const start2 = start.kind === 'pt' ? { kind: 'pt', p: apply(Li, start.p) } : segStart(mul(Li, start.F), start.len);
  const b2 = apply(Li, hit.b), want = hit.end;
  const pick = (q) => {
    for (let i = 0; i < 3; i++) {
      if (!same(st.pants[q.y][i], want)) continue;
      const E = geo.hex[q.y].end[i];
      if (E.kind === 'cone' ? dist(apply(q.M, E.P), b2) < 1e-4 : Math.abs(mdot(b2, apply(q.M, E.n))) < 1e-4) return i;
    }
    return -1;
  };
  const tb = locate(geo, b2, fr.from, 30000, (q) => (!accept || accept(q)) && pick(q) >= 0, 1e-5, true);
  if (!tb) return { start: start2, hit: { ...hit, a: apply(Li, hit.a), b: b2, tile: { y: hit.tile.y, par: hit.tile.par, M: mul(Li, hit.tile.M) } }, Li };
  const i = pick(tb), E = geo.hex[tb.y].end[i];
  const r = reach(start2, E.kind === 'cone' ? { P: apply(tb.M, E.P) } : { n: apply(tb.M, E.n) }, true);
  return { start: start2, hit: { ...r, tile: tb, i, end: want }, Li };
}

/**
 * The shortest arc between x and y in their piece, and the pair of pants and the cut it gives. a, b (the arc's ends),
 * K (the cut's frame), line (its normal) are in the picture's coordinates; `loc` holds the same in the walk's own.
 */
export function findArc(st, x, y, geo = null) {
  const can = canCut(st, x, y);
  if (!can.ok) throw new Error(can.why);
  geo = geo || geometry(st);
  const inPiece = (yy) => can.P.of[yy] === can.piece, hidden = (c) => !st.cuts[c].vis, inP = (t) => inPiece(t.y);
  // the walk's coordinates: the pants that has x stands in its standard position (a cuff: with its middle near the centre)
  const home = x.f !== undefined ? geo.home[x.f] : geo.sides[x.c].find((q) => inPiece(q.y));
  const fr = { W: geo.M[home.y], from: { y: home.y, par: 0, M: I3.slice() } }, E = geo.hex[home.y].end[home.i], sx = endSpec(st, x), sy = endSpec(st, y);
  let start = x.f !== undefined ? { kind: 'pt', p: E.P } : segStart(E.K, st.cuts[x.c].len);
  let xTile = fr.from;
  if (start.kind === 'seg') {
    const Li = restand(geo, fr, apply(start.F, [Math.sinh(start.len / 2), 0, Math.cosh(start.len / 2)]), inP);
    if (Li) { start = segStart(mul(Li, start.F), start.len); xTile = { y: home.y, par: 0, M: Li }; }
  }
  let hit = nearest(st, geo, start, [y], hidden, fr.from);
  if (!hit) throw new Error('carve: no arc between these two was found');
  if (start.kind === 'seg') {
    const r = refine(st, geo, fr, start, hit, inP);
    if (r) { start = r.start; hit = r.hit; xTile = { y: xTile.y, par: 0, M: mul(r.Li, xTile.M) }; }
  }
  const xLift = { tile: xTile, i: home.i }, yLift = { tile: hit.tile, i: hit.i };
  const orient = (flip) => {
    const P = flip ? pantsOn(sy, sx, hit.b, hit.a, hit.d) : pantsOn(sx, sy, hit.a, hit.b, hit.d);
    const K = mul(P.N, P.H.end[2].K);
    return { H: P.H, N: P.N, K, line: leftOf(K), len: P.H.end[2].len, ends: flip ? [y, x] : [x, y], lifts: flip ? [yLift, xLift] : [xLift, yLift] };
  };
  const o = orient(false), K = mul(fr.W, o.K);
  return { can, geo, inPiece, fr, hit, orient, loc: o, a: apply(fr.W, hit.a), b: apply(fr.W, hit.b), d: hit.d, K, line: leftOf(K), len: o.len, tooLong: o.len > CUT_LEN_MAX };
}

/** Read a twist off two frames that lie on one line, heading opposite ways. A squeezed pair of pants may be turned round (alt). */
function twistOf(FA, FB, L, altA = null, altB = null) {
  let rel = mul(inv(FA), FB);
  if (rel[0] > 0 && altA) rel = mul(inv(altA), FB);
  else if (rel[0] > 0 && altB) rel = mul(inv(FA), altB);
  if (Math.abs(rel[5]) > 1e-4 * (1 + Math.abs(rel[8])) || rel[0] > 0) throw new Error('carve: two sides of a cut do not lie on one line');
  return wrapTw((atanhC(rel[2] / rel[8]) - L / 2) / L);
}
const QUARTER = 0.25 + 1e-9;
/** A cut is refused if making it would move the pattern by more than this near the picture's centre (about a twentieth of a pixel). */
export const SLIP_MAX = 1e-4;
/** ... or if it would be longer than this: such a cut cannot be drawn or held exactly. */
export const CUT_LEN_MAX = 8;

export function cut(st, x, y) {
  const A = findArc(st, x, y), { geo, inPiece, hit, fr } = A;
  if (A.tooLong) throw new Error('these two are too far apart: the cut round them would be ' + A.len.toFixed(1) + ' long (this page goes to ' + CUT_LEN_MAX + ')');
  const hiddenIn = (c) => !st.cuts[c].vis, inP = (t) => inPiece(t.y);
  const born = (st.born || 0) + 1;
  // 1. is the cut one of the hidden ones? Then its line is a side of a tile that the arc runs along.
  {
    const arc = segStart(frameToward(hit.a, hit.b), hit.d), other = apply(reflect(arc.n), A.loc.line);
    for (const t of tilesAlong(st, geo, arc, fr.from, hiddenIn, inP)) for (let i = 0; i < 3; i++) {
      const e = st.pants[t.y][i];
      if (e.c === undefined || st.cuts[e.c].vis) continue;
      const m = apply(t.M, geo.hex[t.y].end[i].n);
      if (sameLine(m, A.loc.line) || sameLine(m, other)) { const out = cloneState(st); out.cuts[e.c].vis = born; out.born = born; return { st: out, id: e.c, fresh: false }; }
    }
  }
  // the twist of a cut that leads out of what is cut afresh: the pants beyond it stand next to the tile where this copy of it was found
  const outTwist = (m, i, lf) => {
    const e = m.ends[i], t = lf.tile, o = geo.sides[e.c].find((q) => !(q.y === t.y && q.i === lf.i)), Ho = geo.hex[o.y];
    const Tout = mul(evenAt(geo, t, lf.i), geo.glueOf[t.y + ':' + lf.i]), FB = mul(Tout, Ho.end[o.i].K);
    return twistOf(mul(m.N, m.H.end[i].K), FB, st.cuts[e.c].len, null, Ho.flat ? mulAll(Tout, Ho.gen[(o.i + 2) % 3], Ho.end[o.i].K) : null);
  };
  // the first pants: of its two hexagons, the one that keeps the twist of x (or of y) within a quarter turn
  let P0 = A.orient(false);
  {
    const k = P0.ends.findIndex((e) => e.c !== undefined);
    if (k >= 0 && Math.abs(outTwist(P0, k, P0.lifts[k])) > QUARTER) P0 = A.orient(true);
  }
  const view = mul(fr.W, P0.N);
  // 2. the hidden cuts the new one crosses: on the tiles that one turn of it runs through
  const crossed = new Set();
  {
    const seg = segStart(P0.K, P0.len);
    for (const t of tilesAlong(st, geo, seg, fr.from, hiddenIn, inP)) for (let i = 0; i < 3; i++) {
      const e = st.pants[t.y][i];
      if (e.c === undefined || st.cuts[e.c].vis) continue;
      const m = apply(t.M, geo.hex[t.y].end[i].n);
      if (Math.abs(mdot(m, seg.n)) >= 1 - 1e-12) continue;
      const s = coordIn(seg, meet(seg.n, m)).s;
      if (s > -1e-6 && s < seg.len + 1e-6) crossed.add(String(e.c));
    }
  }
  // 3. Z: the hidden pants those cuts held together round x (all of the piece if that cannot be told)
  const homeOf = (e) => (e.f !== undefined ? geo.home[e.f].y : geo.sides[e.c].find((q) => inPiece(q.y)).y);
  let inZ = new Set([homeOf(x)]);
  {
    const todo = [homeOf(x)];
    while (todo.length) { const yy = todo.pop(); for (const e of st.pants[yy]) if (e.c !== undefined && crossed.has(String(e.c))) for (const s of geo.sides[e.c]) if (!inZ.has(s.y)) { inZ.add(s.y); todo.push(s.y); } }
  }
  if (!crossed.size || !inZ.has(homeOf(y))) {
    inZ = new Set(st.pants.map((_, yy) => yy).filter(inPiece));
    crossed.clear();
    for (const yy of inZ) for (const e of st.pants[yy]) if (e.c !== undefined && !st.cuts[e.c].vis) crossed.add(String(e.c));
  }
  const within = (c) => crossed.has(String(c)), inZt = (t) => inZ.has(t.y);
  const zEnds = [];
  for (const yy of inZ) for (const e of st.pants[yy]) if (e.f !== undefined || !within(e.c)) zEnds.push(e);
  let free = zEnds.filter((e) => !same(e, x) && !same(e, y));
  if (free.length < 2) throw new Error('carve: nothing is left beyond the cut');

  // 4. the new pants, each where it was found (in the coordinates of its own walk): { ends, H, N, lifts }
  const out = cloneState(st);
  for (const c of crossed) delete out.cuts[c];
  const newId = () => out.nextCut++;
  const idCut = newId(), fresh = new Set([idCut]);
  const made = [{ ends: [P0.ends[0], P0.ends[1], { c: idCut }], H: P0.H, N: P0.N, lifts: [P0.lifts[0], P0.lifts[1], null] }];
  out.cuts[idCut] = { len: P0.len, tw: 0, vis: born };
  let cur = { id: idCut, K: P0.K, len: P0.len, alt: P0.H.flat ? mulAll(P0.N, P0.H.gen[1], P0.H.end[2].K) : null };
  const carry = (Li) => { if (Li) cur = { ...cur, K: mul(Li, cur.K), alt: cur.alt ? mul(Li, cur.alt) : null }; };
  // the cut `cur` as a start, in coordinates whose centre lies at its middle
  const curStart = () => {
    carry(restand(geo, fr, apply(cur.K, [Math.sinh(cur.len / 2), 0, Math.cosh(cur.len / 2)]), inZt));
    return segStart(cur.K, cur.len);
  };
  // the nearest free end beyond `cur`, measured from close by
  const next = () => {
    const s = curStart();
    let h = nearest(st, geo, s, free, within, fr.from);
    if (!h) return null;
    const r = refine(st, geo, fr, s, h, inZt);
    if (r) { carry(r.Li); h = r.hit; }
    return h;
  };
  // one more pair of pants on the cut `cur`, with the end found at `h`; of its two hexagons the one that keeps cur's twist within a quarter turn
  const grow = (h, third) => {
    const sc = { cuff: cur.len }, sv = endSpec(st, h.end);
    let P = pantsOn(sc, sv, h.a, h.b, h.d, third), ci = 0;
    let tw = twistOf(cur.K, mul(P.N, P.H.end[0].K), cur.len, cur.alt);
    if (Math.abs(tw) > QUARTER) { P = pantsOn(sv, sc, h.b, h.a, h.d, third); ci = 1; tw = twistOf(cur.K, mul(P.N, P.H.end[1].K), cur.len, cur.alt); }
    out.cuts[cur.id].tw = tw;
    return { P, ci };
  };
  while (free.length > 2) {
    const h = next();
    if (!h) throw new Error('carve: no end was found beyond a cut');
    const { P, ci } = grow(h, null), id = newId();
    fresh.add(id);
    out.cuts[id] = { len: P.H.end[2].len, tw: 0, vis: 0 };
    const ends = [null, null, { c: id }], lifts = [null, null, null];
    ends[ci] = { c: cur.id }; ends[1 - ci] = h.end; lifts[1 - ci] = { tile: h.tile, i: h.i };
    made.push({ ends, H: P.H, N: P.N, lifts });
    cur = { id, K: mul(P.N, P.H.end[2].K), len: P.H.end[2].len, alt: null };
    free = free.filter((e) => !same(e, h.end));
  }
  if (free.every((e) => e.f !== undefined && st.orders[e.f] === 2)) {
    // the two ends left are two cone points of order 2: they lie ON the cut, and the last pair of pants is squeezed onto it
    const lastSeg = curStart();
    let best = null;
    for (const t of tilesAlong(st, geo, lastSeg, fr.from, within, inZt)) for (let i = 0; i < 3; i++) {
      const e = st.pants[t.y][i];
      if (e.f === undefined || !free.some((q) => same(q, e))) continue;
      const q = coordIn(lastSeg, apply(t.M, geo.hex[t.y].end[i].P));
      if (Math.abs(q.h) > 1e-5 || q.s < -1e-9 || q.s >= cur.len - 1e-9) continue;
      const tw = wrapTw((q.s - cur.len / 2) / cur.len);
      if (!best || Math.abs(tw) < Math.abs(best.tw) - 1e-9) best = { tw, s: q.s, end: e };
    }
    if (!best) throw new Error('carve: the two cone points of order 2 were not found on their cut');
    const H = hexagon([{ cuff: cur.len }, { cone: 2 }, { cone: 2 }]);
    out.cuts[cur.id].tw = best.tw;
    made.push({ ends: [{ c: cur.id }, free.find((e) => !same(e, best.end)), best.end], H, N: mulAll(cur.K, tx(best.s), ROT_PI, inv(H.end[0].K)), lifts: [null, null, null] });
  } else {
    const h = next();
    if (!h) throw new Error('carve: the last pair of pants was not found');
    const other = free.find((e) => !same(e, h.end));
    const { P, ci } = grow(h, endSpec(st, other));
    // the third end is where it must be; if it is a cut, find the tile that has that very line as a side
    let lift = null;
    if (other.c !== undefined) {
      const line = apply(P.N, P.H.end[2].n), probe = segStart(mul(P.N, P.H.end[2].K), P.H.end[2].len);
      for (const t of tilesAlong(st, geo, probe, fr.from, within, inZt, 1e-6)) {
        for (let i = 0; i < 3 && !lift; i++) if (same(st.pants[t.y][i], other) && sameLine(apply(t.M, geo.hex[t.y].end[i].n), line)) lift = { tile: t, i };
        if (lift) break;
      }
      if (!lift) throw new Error('carve: the last pair of pants does not end on the cut it should');
    }
    const ends = [null, null, other], lifts = [null, null, lift];
    ends[ci] = { c: cur.id }; ends[1 - ci] = h.end; lifts[1 - ci] = { tile: h.tile, i: h.i };
    made.push({ ends, H: P.H, N: P.N, lifts });
  }

  // 5. the new tree: the pants outside Z as they were, then the new ones
  const keep = st.pants.map((_, yy) => yy).filter((yy) => !inZ.has(yy));
  out.pants = keep.map((yy) => st.pants[yy].map((e) => ({ ...e })));
  const base = out.pants.length;
  for (const m of made) out.pants.push(m.ends.map((e) => ({ ...e })));
  // 6. the twists of the cuts that lead out of what was cut afresh, read off the picture
  for (const m of made) for (let i = 0; i < 3; i++) {
    const e = m.ends[i];
    if (e.c === undefined || fresh.has(e.c)) continue;
    out.cuts[e.c].tw = outTwist(m, i, m.lifts[i]);
  }
  out.root = base; out.view = view; out.born = born;
  const bad = checkState(out);
  if (bad) throw new Error('carve: ' + bad);
  reroot(out);
  const slip = snapView(st, geo, out);
  if (!(slip < SLIP_MAX)) throw new Error('this cut cannot be made exactly here: the shape is too stretched (the pattern would slip by ' + (slip === Infinity ? 'much' : slip.toExponential(1)) + ')');
  return { st: out, id: idCut, fresh: true, crossed: [...crossed], slip };
}

/**
 * The new tree stands where its first pants were found, and that can be far from the picture's centre, where a
 * rounding error is a small turn that swings the centre by much more. So the new picture is laid exactly on the old
 * one: two cone points near the centre are looked up in both, and the view is moved by the motion that carries the new
 * pair onto the old. Then the two pictures are compared at the other cone points near the centre: the largest
 * distance between a point and its twin is returned (the pattern must not have moved; a cut that cannot be made
 * exactly, in a shape too stretched for the arithmetic, is refused by the caller).
 */
function snapView(st, geo, out) {
  const near = (state, g, R) => {
    const pts = [];
    for (const t of tilesWithin(g, Math.cosh(R), { max: 6000 })) for (let i = 0; i < 3; i++) {
      const e = state.pants[t.y][i];
      if (e.f === undefined) continue;
      const p = apply(t.M, g.hex[t.y].end[i].P);
      if (!pts.some((q) => q.f === e.f && dist(q.p, p) < 1e-5)) pts.push({ f: e.f, p });
    }
    return pts.sort((a, b) => a.p[2] - b.p[2]);
  };
  let R = 2.5, olds = [];
  for (; R <= 7.5 && olds.length < 8; R += 1) olds = near(st, geo, R);
  olds = olds.slice(0, 12);
  const twin = (news, o, tol) => { let best = null; for (const q of news) if (q.f === o.f) { const d = dist(o.p, q.p); if (d < tol && (!best || d < best.d)) best = { d, q }; } return best; };
  let news = near(out, geometry(out), R + 0.5);
  const pairs = [];
  for (const o of olds) {
    const b = twin(news, o, 3e-2);
    if (!b) continue;
    if (pairs.length === 0) pairs.push([o.p, b.q.p]);
    else if (dist(pairs[0][0], o.p) > 0.3) { pairs.push([o.p, b.q.p]); break; }
  }
  if (pairs.length < 2) return Infinity;
  out.view = tidy(mul(mul(frameToward(pairs[0][0], pairs[1][0]), inv(frameToward(pairs[0][1], pairs[1][1]))), out.view));
  news = near(out, geometry(out), R + 0.5);
  let worst = 0;
  for (const o of olds) { const b = twin(news, o, Infinity); worst = Math.max(worst, b ? b.d : Infinity); }
  return worst;
}

/** Hide a cut again: the pieces on its two sides are one piece, and its numbers stay as hidden coordinates. */
export function join(st0, c) { const st = cloneState(st0); if (st.cuts[c]) st.cuts[c].vis = 0; return st; }

export { nameOf, same, Heap, gapTo };
