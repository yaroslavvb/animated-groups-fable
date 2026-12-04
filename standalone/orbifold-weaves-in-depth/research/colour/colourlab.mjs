// colourlab.mjs — the Fenchel–Nielsen page's weave read in node, with the page's own colour rule (weaving.js,
// unchanged) and what a study of colour needs beside it: which classes cross (and how often), the invariants a
// colour could say, the stabiliser of a strand, and where the crossings fall.
//
// Everything is computed from standalone/fenchel-nielsen/src of the repo, which is only read (AGF_REPO to point at
// another checkout, as recipe/weavelab.mjs does).
//
//   const P = picture('3333', { R: 4.2 })     the surface as the page shows it: classes in sight, each with the colour
//                                             the page gives it, and the lines within R of the middle
//   stabiliserOf(P, k)                        the frieze type of the stabiliser of a line of class k
//   crossingMatrix(P, stabs)                  how often two classes cross
//   orbifoldStats(P, stabs)                   the crossings along a fundamental stretch of every class: same-coloured
//                                             ones, points where three lines or more meet, centres of hidden half turns
//   pointStats(P, r)                          the same, for the crossing points within r of the picture's middle
//   chromatic(adj)                            the chromatic number of a small graph, exactly

import path from 'node:path';

// (copy in orbifold-weaves-in-depth/research: the repo is the one this file sits in, four folders up; was a fixed path)
const REPO = process.env.AGF_REPO || path.resolve(import.meta.dirname, '../../../..');
const FN = path.join(REPO, 'standalone/fenchel-nielsen/src');
const { weave, linesOf, bandOf, crossingsOf, kindOf, motionOf } = await import(path.join(FN, 'weave.js'));
const { partOf, rankOf, colorOf, groupsOf, PARTS, PLAIN, ALONE, THROUGH } = await import(path.join(FN, 'weaving.js'));
const { makeModel, parseSignature, decode, featuresOf, piecesOf, doCut, setLen, setTw, refresh, encode, cutsOf, COLORS } = await import(path.join(FN, 'model.js'));
const { scene } = await import(path.join(FN, 'pattern.js'));
const { mdot, mcross, mul, inv, apply, det, reflect } = await import(path.join(FN, 'hyp.js'));

export { weave, linesOf, bandOf, crossingsOf, motionOf, kindOf, partOf, rankOf, colorOf, groupsOf, PARTS, PLAIN, ALONE, THROUGH, COLORS, makeModel, parseSignature, decode, featuresOf, piecesOf, doCut, setLen, setTw, refresh, encode, cutsOf, scene, mdot, mcross, mul, inv, apply, det, reflect, REPO, FN };

export const NAMES = { '#0072B2': 'blue', '#D55E00': 'vermilion', '#882E72': 'purple', '#009E73': 'green', '#E69F00': 'amber', '#56B4E9': 'sky', '#CC79A7': 'pink', '#8C6D1F': 'ochre', '#56646f': 'gray' };
export const nameOf = (hex) => NAMES[hex] || hex;

/** A model from a signature ('3333', 'o33', '23**') or from an address ('k=3333&p=...'). */
export function modelOf(sig) {
  if (/=/.test(sig)) { const m = decode(sig); if (!m) throw new Error('no such address: ' + sig); return m; }
  const p = parseSignature(sig);
  if (p.error !== undefined) throw new Error(sig + ': ' + p.error);
  return makeModel(p);
}
/** A generator of numbers in [0, 1) from a seed (the same on every machine). */
export function rng(seed) { let s = (seed * 2654435761) % 4294967296; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }
/** The surface cut into pairs of pants, with every Length and Twist moved off its default (a generic shape). */
export function shake(m, seed = 1, amount = 1) {
  const R = rng(seed);
  for (let k = 0; k < 8; k++) { const open = piecesOf(m).find((p) => p.ends.length >= 4); if (!open) break; try { doCut(m, open.ends[0], open.ends[1]); } catch { break; } }
  if (m.kind === 'E') { setLen(m, 1, 2 * (1 + amount * (R() - 0.5) * 0.4), true); setTw(m, 1, amount * (R() - 0.5) * 0.5, true); return refresh(m); }
  for (const [id, cut] of Object.entries(m.st.cuts)) {
    if (cut.arc !== undefined) continue;
    setLen(m, id, Math.min(4.2, Math.max(1, cut.len * (1 + amount * (R() - 0.5) * 0.5))), true);
    if (cut.mir === undefined) setTw(m, id, amount * (R() - 0.5) * 0.7, true);
  }
  return refresh(m);
}

const side = (n, v) => n[0] * v[0] + n[1] * v[1] - n[2] * v[2];
export const hypc = (u, v) => u[2] * v[2] - u[0] * v[0] - u[1] * v[1];     // cosh of the distance between two points
const unit = (v) => { const s = Math.sqrt(v[2] * v[2] - v[0] * v[0] - v[1] * v[1]); return [v[0] / s, v[1] / s, v[2] / s]; };
/** The foot of the origin on the line n (the unit tangent there is mcross(n, foot)). */
export const footOf = (n) => unit([n[2] * n[0], n[2] * n[1], 1 + n[2] * n[2]]);
const bitsOf = (x) => { let n = 0; for (; x; x &= x - 1) n++; return n; };
const sameLine = (a, b, tol = 1e-6) => { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < 0 ? -1 : 1, w = tol * (1 + Math.abs(a[0]) + Math.abs(a[1])); return Math.abs(a[0] - s * b[0]) < w && Math.abs(a[1] - s * b[1]) < w && Math.abs(a[2] - s * b[2]) < w; };

/**
 * The picture as the page makes it (page.js weaveOf; test/weaving.test.js picture): the weave, its lines within R,
 * the copies of the point features and the places on the waists, and the colour weaving.js gives every class.
 */
export function picture(sigOrModel, { R = 4.2, weaveOpts = { W0: 0.055 }, prev = null } = {}) {
  const m = typeof sigOrModel === 'string' ? modelOf(sigOrModel) : sigOrModel;
  if (m.kind !== 'H') throw new Error('flat: use flat2222.mjs');
  let W = weave(m, prev, weaveOpts), loose = false;
  if (!(W.lmin > 0)) { const all = weave(m, null, { ...weaveOpts, simple: false, CUT: 1.4, FADE0: 1.15 }); if (all.lmin > 0) { W = all; loose = true; } }
  const raw = scene(m, R), lines = W.lmin > 0 ? linesOf(m, W, raw.tiles, R) : [];
  const feats = featuresOf(m), pointy = feats.filter((x) => x.kind === 'cone' || x.kind === 'cusp'), at = new Map(pointy.map((x, j) => [x.i, j])), featAt = new Map(feats.map((x) => [x.key, x]));
  const lim = Math.cosh(R - 0.05), pts = [], wit = [];
  for (const c of raw.cones) { const j = at.get(c.f); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p }); }
  for (const c of raw.cusps || []) { const j = at.get(c.f); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p }); }
  for (const r of raw.rows || []) if (r.p[2] < lim) wit.push({ g: r.c + ':' + r.s, p: r.p });
  const waists = Object.entries(m.st.cuts).filter(([, q]) => q.o !== undefined).map(([id, q]) => [id, q.o]);
  const through = (c) => { if (!c.word) return 0; const n = crossingsOf(m, c); let bits = 0; for (const [id, o] of waists) if ((n[id] || 0) & 1) bits |= 1 << o; return bits; };
  const plain = (c) => c.cut !== undefined && !!m.st.cuts[c.cut] && m.st.cuts[c.cut].o !== undefined;
  const own = (c) => { const q = c.cut !== undefined ? m.st.cuts[c.cut] : null, x = q && q.open ? featAt.get('c' + c.cut) : null; return x ? x.color : null; };
  const colors = pointy.map((x) => x.color), nF = at.size, memo = new Map();
  const groups = groupsOf(W, lines, bandOf, pts, nF, memo, { colors, loose, through, plain, own, wit });
  const byClass = new Map();
  lines.forEach((l, i) => { let a = byClass.get(l.k); if (!a) byClass.set(l.k, a = []); a.push(i); });
  const classes = [];
  (W.classes || []).forEach((c, k) => {
    const half = bandOf(W, k).half;
    if (!(half > 0) || !byClass.has(k)) return;
    const part = loose ? null : partOf(lines, k, pts, nF, wit);
    // which rule of weaving.js groupsOf gave the colour (in its order)
    const rule = own(c) ? 'cuff' : loose ? 'loose' : c.mirror ? 'mirror' : through(c) > 0 ? 'through' : plain(c) ? 'waist' : !part ? 'unknown' : !part.sep ? 'no-divide' : rankOf(part, nF) >= 0 ? 'parts' : bitsOf(part.mask) === 1 || bitsOf(~part.mask & ((1 << nF) - 1)) === 1 ? 'lone' : 'alone';
    classes.push({ k, key: c.key, len: c.len, rel: c.len / W.lmin, half, simple: c.simple, mirror: !!c.mirror, glide: !!c.glide, cut: c.cut, through: through(c), waist: plain(c), cuff: !!own(c), colour: memo.get(c.key) || PLAIN, part, rank: part ? rankOf(part, nF) : null, rule, lines: byClass.get(k) });
  });
  const P = { sig: typeof sigOrModel === 'string' ? sigOrModel : encode(m), m, W, loose, raw, lines, pts, wit, nF, feats, classes, groups, R, waists };
  P.index = lineIndex(lines);
  return P;
}

// ---------------------------------------------------------------------------------------------------------------
// lines, looked up by their normals

function lineIndex(lines) {
  // (a line is kept under its normal as given; it is looked up under the normal asked for and under its opposite)
  const map = new Map(), Q = 512;
  const cell = (n, s) => { const w = 1 + Math.abs(n[0]) + Math.abs(n[1]); return [Math.floor(((s * n[0]) / w) * Q), Math.floor(((s * n[1]) / w) * Q)]; };
  lines.forEach((l, i) => { const [x, y] = cell(l.n, 1), key = x * 100003 + y; let c = map.get(key); if (!c) map.set(key, c = []); c.push(i); });
  /** The index of the line with normal n (either way round), or -1. */
  const find = (n) => {
    for (const s of [1, -1]) {
      const [a, b] = cell(n, s);
      for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) { const c = map.get((a + da) * 100003 + (b + db)); if (c) for (const i of c) if (sameLine(lines[i].n, n)) return i; }
    }
    return -1;
  };
  return { find };
}

/** The line of class k that passes nearest the middle: its index in P.lines. */
export function refLine(P, k) {
  let best = -1, d = Infinity;
  for (const i of P.classes.find((c) => c.k === k).lines) { const z = Math.abs(P.lines[i].n[2]); if (z < d) { d = z; best = i; } }
  return best;
}
/** Where two lines (unit normals a, b) cross: a point of the hyperboloid, or null. */
export function meetOf(a, b) {
  const c = mdot(a, b);
  if (!(Math.abs(c) < 1 - 1e-9)) return null;
  const q = mcross(a, b), s = q[2] * q[2] - q[0] * q[0] - q[1] * q[1];
  if (!(s > 0)) return null;
  const k = (q[2] < 0 ? -1 : 1) / Math.sqrt(s);
  return [q[0] * k, q[1] * k, q[2] * k];
}
export const meet = (P, i, j) => meetOf(P.lines[i].n, P.lines[j].n);

// ---------------------------------------------------------------------------------------------------------------
// the stabiliser of a strand

/**
 * The stabiliser S of the line of class k that passes nearest the middle, read off the group itself: the motions that
 * carry the tile nearest the line's foot to every tile of its kind in the picture, and of those the ones that keep
 * the line. What each does to the line: keep or turn its direction, keep or swap its two sides, and how far it
 * slides. The least slide that keeps the direction is the class's own motion (its length c.len; a glide if the engine
 * says so).
 * -> { type (the frieze group of S, in orbifold notation), abstract, centres (where on the line, from the foot, the
 *      motions that turn its direction have their fixed points), period (the least translation), stretch (the length
 *      of a piece of the line that S carries all over it: from one turning point to the next, or c.len) }
 */
export function stabiliserOf(P, k) {
  const c = P.classes.find((x) => x.k === k), i0 = refLine(P, k), n = P.lines[i0].n, f = footOf(n), T = mcross(n, f), geo = P.m.geo, st = P.m.st;
  // the tiles nearest the foot, one of each kind
  const nearest = new Map();
  for (const t of P.raw.tiles) { const key = kindOf(P.m, t.y, t.par) + ':' + t.y, z = hypc([t.Mc[2], t.Mc[5], t.Mc[8]], f), was = nearest.get(key); if (!was || z < was.z) nearest.set(key, { t, z }); }
  const kinds = { slide: [], glide: [], along: 0, halfTurn: [], across: [] };
  const take = (g) => {
    const gn = apply(g, n);
    if (!sameLine(gn, n)) return;
    const s = gn[0] * n[0] + gn[1] * n[1] + gn[2] * n[2] < 0 ? -1 : 1;
    const gf = apply(g, f), gT = apply(g, T), pos = Math.atanh(Math.max(-1 + 1e-16, Math.min(1 - 1e-16, mdot(T, gf) / -mdot(f, gf))));
    const Tat = [f[0] * Math.sinh(pos) + T[0] * Math.cosh(pos), f[1] * Math.sinh(pos) + T[1] * Math.cosh(pos), f[2] * Math.sinh(pos) + T[2] * Math.cosh(pos)];
    const dir = mdot(gT, Tat) > 0 ? 1 : -1;
    if (dir > 0 && s > 0) { if (Math.abs(pos) > 1e-6) kinds.slide.push(Math.abs(pos)); }
    else if (dir > 0 && s < 0) { if (Math.abs(pos) < 1e-6) kinds.along++; else kinds.glide.push(Math.abs(pos)); }
    else if (dir < 0 && s < 0) kinds.halfTurn.push(pos / 2);              // (its centre: half way from the foot to its image)
    else kinds.across.push(pos / 2);
  };
  for (const { t: A } of nearest.values()) {
    const Ai = inv(A.Mc), top = !!st.pants[A.y][1].twin, F = top ? reflect(apply(geo.Ci[A.y], [1, 0, 0])) : null, kindA = kindOf(P.m, A.y, A.par);
    for (const B of P.raw.tiles) {
      if (B.y !== A.y || kindOf(P.m, B.y, B.par) !== kindA) continue;
      if (B !== A) take(mul(B.Mc, Ai));
      if (F) take(mul(mul(B.Mc, F), Ai));                                  // (a collar's top pants turned over in its own mirror: weave.js kitOf)
    }
  }
  const uniq = (a) => a.sort((x, y) => x - y).filter((x, i) => i === 0 || x - a[i - 1] > 1e-6);
  const halves = uniq(kinds.halfTurn), acrosses = uniq(kinds.across);
  const has = { along: kinds.along > 0 || c.mirror, half: halves.length > 0, across: acrosses.length > 0, glide: c.glide || kinds.glide.some((x) => x < c.len * (1 - 1e-6)) };
  const turns = has.half || has.across;
  let type, abstract;
  if (has.along) { type = turns ? '*22∞' : '∞*'; abstract = turns ? 'D∞×Z2' : 'Z×Z2'; }
  else if (turns && (c.glide || (has.half && has.across))) { type = '2*∞'; abstract = 'D∞'; }
  else if (has.half) { type = '22∞'; abstract = 'D∞'; }
  else if (has.across) { type = '*∞∞'; abstract = 'D∞'; }
  else if (has.glide) { type = '∞×'; abstract = 'Z'; }
  else { type = '∞∞'; abstract = 'Z'; }
  const centres = uniq([...halves, ...acrosses]);
  return { type, abstract, centres, halves, acrosses, has, turns, period: c.glide ? 2 * c.len : c.len, stretch: turns ? c.len / 2 : c.len, found: { slide: kinds.slide.length ? Math.min(...kinds.slide) : null, glide: kinds.glide.length ? Math.min(...kinds.glide) : null } };
}

// ---------------------------------------------------------------------------------------------------------------
// crossings

/**
 * The crossings along the line of class k nearest the middle.
 *   full: over one period of the least translation along it (half open, set a little off the foot so that nothing
 *         falls on its ends): what the closed geodesic of the class meets, walked once round (a segment between two
 *         turning points: there and back)
 *   else: over a stretch that the stabiliser carries all over the line: the least slide where no motion turns the
 *         line's direction, and from one turning point to the next (both ends counted) where some do. That is what
 *         one copy of the surface holds of the class.
 * -> { hits: [{ s, j, k, p }], ok (the picture reaches far enough), lo, hi, closed }
 */
export function alongOne(P, k, stab, { full = false, shift = 0.0137 } = {}) {
  const c = P.classes.find((x) => x.k === k), i0 = refLine(P, k), n = P.lines[i0].n, f = footOf(n), T = mcross(n, f), d0 = Math.asinh(Math.abs(n[2]));
  let lo, hi, closed = false;
  if (!full && stab && stab.turns) {
    let c0 = stab.centres[0]; for (const x of stab.centres) if (Math.abs(x) < Math.abs(c0)) c0 = x;
    lo = c0; hi = c0 + stab.stretch; closed = true;
    if (Math.abs(hi) > Math.abs(c0 - stab.stretch)) { lo = c0 - stab.stretch; hi = c0; }
  } else { const per = full ? (stab ? stab.period : c.len) : (stab ? stab.stretch : c.len); lo = -per / 2 + shift * per; hi = lo + per; }
  const reach = d0 + Math.max(Math.abs(lo), Math.abs(hi));
  let edge = false;
  const hits = [];
  for (let j = 0; j < P.lines.length; j++) {
    if (j === i0) continue;
    const p = meet(P, i0, j);
    if (!p) continue;
    const s = Math.atanh(mdot(T, p) / -mdot(f, p));
    if (closed) { if (s < lo - 1e-7 || s > hi + 1e-7) continue; }
    else { if (Math.abs(s - lo) < 1e-7 || Math.abs(s - hi) < 1e-7) edge = true; if (s < lo || s >= hi) continue; }
    hits.push({ s, j, k: P.lines[j].k, p });
  }
  if (edge && shift < 0.3) return alongOne(P, k, stab, { full, shift: shift + 0.0731 });
  hits.sort((a, b) => a.s - b.s);
  return { hits, ok: reach < P.R - 0.05 && !edge, reach, lo, hi, closed, i0, f, T };
}
/**
 * How often two classes cross.
 *   I[a][b]   the lines of b that cross a fundamental stretch of a line of a: the crossings of a and b that one copy
 *             of the surface holds. Symmetric (asym lists the pairs where it is not).
 *   top[a][b] the same over a full period of a, times 2 if b is a segment walked there and back: what the simple
 *             closed curves of the two classes meet (the curve of a segment is the rim of a strip round it).
 */
export function crossingMatrix(P, stabs) {
  const ks = P.classes.map((c) => c.k), idx = new Map(ks.map((k, i) => [k, i])), N = ks.length;
  const I = Array.from({ length: N }, () => new Array(N).fill(0)), top = Array.from({ length: N }, () => new Array(N).fill(0)), okRow = [];
  ks.forEach((k, a) => {
    const r = alongOne(P, k, stabs[a]), rf = alongOne(P, k, stabs[a], { full: true });
    okRow.push(r.ok && rf.ok);
    for (const h of r.hits) if (idx.has(h.k)) I[a][idx.get(h.k)]++;
    for (const h of rf.hits) if (idx.has(h.k)) top[a][idx.get(h.k)] += stabs[idx.get(h.k)].turns ? 2 : 1;
  });
  const asym = [], asymTop = [];
  for (let a = 0; a < N; a++) for (let b = a + 1; b < N; b++) if (okRow[a] && okRow[b]) { if (I[a][b] !== I[b][a]) asym.push([ks[a], ks[b], I[a][b], I[b][a]]); if (top[a][b] !== top[b][a]) asymTop.push([ks[a], ks[b], top[a][b], top[b][a]]); }
  return { ks, I, top, okRow, ok: okRow.every(Boolean), asym, asymTop };
}

/** The half turn about the point p. */
const halfTurn = (p) => (x) => { const t = -2 * mdot(x, p); return [-x[0] + t * p[0], -x[1] + t * p[1], -x[2] + t * p[2]]; };
/**
 * What stands at the point p. 'cone': a cone point of even order (a half turn of the group about p); 'odd-cone': one
 * of odd order; 'hidden': no cone point, and yet the half turn about p is a symmetry of all that the picture shows
 * near p (it carries every cone point within r0 of p to a cone point of the same order, every cusp whose horocycle of
 * length 1 passes within r0 + 0.45 to such a cusp, and every line of the weave within r1 to a line of a class of the
 * same length; three things at least must have been tried); '' if it is none; '?' if the picture does not reach.
 */
export function centreKind(P, p, r0 = 1.9, r1 = 1.2) {
  const orders = P.m.st.orders, zr = Math.cosh(r0), cones = P.raw.cones;
  for (const c of cones) if (hypc(c.p, p) < 1 + 1e-9) return orders[c.f] % 2 === 0 ? 'cone' : 'odd-cone';
  if (Math.acosh(Math.max(1, p[2])) + r0 > P.R - 0.3) return '?';
  const h = halfTurn(p);
  let tested = 0;
  for (const c of cones) {
    if (hypc(c.p, p) > zr) continue;
    tested++;
    const q = h(c.p);
    let hit = false;
    for (const d of cones) if (orders[d.f] === orders[c.f] && hypc(d.p, q) < 1 + 1e-8) { hit = true; break; }
    if (!hit) return '';
  }
  const er = Math.exp(r0 + 0.45);
  for (const c of P.raw.ideal || []) {
    if (!(-mdot(p, c.X) < er)) continue;
    tested++;
    const q = h(c.X);
    let hit = false;
    for (const d of P.raw.ideal) if (Math.abs(d.X[0] - q[0]) + Math.abs(d.X[1] - q[1]) + Math.abs(d.X[2] - q[2]) < 1e-6 * (1 + Math.abs(q[2]))) { hit = true; break; }
    if (!hit) return '';
  }
  const s1 = Math.sinh(r1), lenOf = new Map(P.classes.map((c) => [c.k, c.len]));
  for (const l of P.lines) {
    if (Math.abs(mdot(p, l.n)) > s1 || !lenOf.has(l.k)) continue;
    tested++;
    const j = P.index.find(h(l.n));
    if (j < 0 || !lenOf.has(P.lines[j].k) || Math.abs(lenOf.get(P.lines[j].k) - lenOf.get(l.k)) > 1e-6 * (1 + lenOf.get(l.k))) return '';
  }
  return tested >= 3 ? 'hidden' : '?';
}
const slotOf = (kind) => (kind === 'cone' ? 'cone' : kind === 'hidden' ? 'hidden' : kind === '?' ? 'unknown' : 'elsewhere');

/**
 * The crossings of the weave that one copy of the surface holds, class by class (along a fundamental stretch of a
 * line of each): for every class how many lines cross it, how many of them in its own colour, at how many points, how
 * many of those points carry three lines or more, and where the same-coloured and the multiple points lie.
 * Totals: `pairs` (crossings of two lines, each once) and `samePairs` (of one colour); `weighted` the same with a
 * crossing at a turning point counted as a half (it is its own image there: the plane shows half as many of them).
 */
export function orbifoldStats(P, stabs) {
  const colourOf = new Map(P.classes.map((c) => [c.k, c.colour])), per = [], kindAt = new Map();
  const kindOfPoint = (p) => {
    const key = Math.round((p[0] / (1 + p[2])) * 1e6) + ':' + Math.round((p[1] / (1 + p[2])) * 1e6);
    if (!kindAt.has(key)) kindAt.set(key, slotOf(centreKind(P, p)));
    return kindAt.get(key);
  };
  let pairs2 = 0, same2 = 0, wPairs2 = 0, wSame2 = 0;
  const zero = () => ({ cone: 0, hidden: 0, elsewhere: 0, unknown: 0 });
  P.classes.forEach((c, a) => {
    const r = alongOne(P, c.k, stabs[a]), mine = c.colour, row = { k: c.k, ok: r.ok, crossings: r.hits.length, same: 0, points: 0, multi: 0, sameAt: zero(), multiAt: zero(), allAt: zero() };
    for (let i = 0; i < r.hits.length;) {
      let j = i; while (j + 1 < r.hits.length && r.hits[j + 1].s - r.hits[i].s < 1e-7) j++;
      const group = r.hits.slice(i, j + 1), sameHere = group.filter((h) => colourOf.get(h.k) === mine).length;
      const atEnd = r.closed && (Math.abs(group[0].s - r.lo) < 1e-7 || Math.abs(group[0].s - r.hi) < 1e-7), w = atEnd ? 0.5 : 1;
      row.points++; row.same += sameHere;
      pairs2 += group.length; same2 += sameHere; wPairs2 += w * group.length; wSame2 += w * sameHere;
      const where = (group.length >= 2 || sameHere) ? kindOfPoint(group[0].p) : null;
      if (group.length >= 2) { row.multi++; row.multiAt[where]++; }
      if (sameHere) row.sameAt[where] += sameHere;
      i = j + 1;
    }
    per.push(row);
  });
  const sum = (f) => per.reduce((s, r) => s + f(r), 0), add = (key) => ({ cone: sum((r) => r[key].cone), hidden: sum((r) => r[key].hidden), elsewhere: sum((r) => r[key].elsewhere), unknown: sum((r) => r[key].unknown) });
  // (every crossing of two lines is met twice: once along each)
  const sameAt2 = add('sameAt');
  return { per, pairs: pairs2 / 2, samePairs: same2 / 2, weighted: { pairs: wPairs2 / 2, samePairs: wSame2 / 2 }, sameAt: { cone: sameAt2.cone / 2, hidden: sameAt2.hidden / 2, elsewhere: sameAt2.elsewhere / 2, unknown: sameAt2.unknown / 2 }, multiSeen: sum((r) => r.multi), multiAt: add('multiAt'), ok: per.every((r) => r.ok) };
}

/**
 * The crossing points within r of the point `mid` (the picture's middle if none). Lines that pass through one point
 * are one point: pairs (of lines that cross), sameColourPairs, points, multi (points with three lines or more),
 * samePoints (points where two lines of one colour cross), and where those lie.
 */
export function pointStats(P, r = 1.8, { centres = true, mid = [0, 0, 1] } = {}) {
  const zr = Math.cosh(r), sh = Math.sinh(r), near = [];
  P.lines.forEach((l, i) => { if (Math.abs(mdot(l.n, mid)) <= sh) near.push(i); });
  const colourOf = new Map(P.classes.map((c) => [c.k, c.colour]));
  const cells = new Map(), points = [];
  const find = (p) => {
    const k = 1 / (1 + p[2]), x = p[0] * k, y = p[1] * k, Q = 2e4, ix = Math.floor(x * Q), iy = Math.floor(y * Q);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const cell = cells.get((ix + a) * 100003 + (iy + b)); if (cell) for (const q of cell) if (hypc(points[q].p, p) < 1 + 1e-10) return q; }
    const key = ix * 100003 + iy; let cell = cells.get(key); if (!cell) cells.set(key, cell = []);
    points.push({ p, lines: new Set() }); cell.push(points.length - 1);
    return points.length - 1;
  };
  let pairs = 0, same = 0;
  for (let a = 0; a < near.length; a++) for (let b = a + 1; b < near.length; b++) {
    const i = near[a], j = near[b];
    if (!colourOf.has(P.lines[i].k) || !colourOf.has(P.lines[j].k)) continue;
    const p = meet(P, i, j);
    if (!p || hypc(p, mid) > zr) continue;
    pairs++;
    if (colourOf.get(P.lines[i].k) === colourOf.get(P.lines[j].k)) same++;
    const q = find(p); points[q].lines.add(i); points[q].lines.add(j);
  }
  let multi = 0, samePoints = 0, doubleSame = 0;
  const sameAt = { cone: 0, hidden: 0, elsewhere: 0, unknown: 0 }, multiAt = { cone: 0, hidden: 0, elsewhere: 0, unknown: 0 };
  for (const pt of points) {
    const ls = [...pt.lines], cols = ls.map((i) => colourOf.get(P.lines[i].k));
    pt.n = ls.length; pt.classes = [...new Set(ls.map((i) => P.lines[i].k))]; pt.colours = [...new Set(cols)];
    pt.same = cols.length !== pt.colours.length;
    if (pt.n >= 3) multi++;
    if (centres && (pt.same || pt.n >= 3)) {
      const slot = slotOf(centreKind(P, pt.p));
      pt.at = slot;
      if (pt.same) sameAt[slot]++;
      if (pt.n >= 3) multiAt[slot]++;
    }
    if (pt.same) { samePoints++; if (pt.n === 2) doubleSame++; }
  }
  return { r, lines: near.length, pairs, sameColourPairs: same, points: points.length, multi, samePoints, doubleSame, sameAt, multiAt, list: points };
}

// ---------------------------------------------------------------------------------------------------------------
// a small graph's chromatic number, exactly (DSATUR with branch and bound)

/** adj: array of Sets (or arrays) of neighbours. -> { chi, lower (the size of a clique found), exact, colouring } */
export function chromatic(adjIn, { ms = 15000 } = {}) {
  const N = adjIn.length, adj = adjIn.map((a) => new Set(a));
  if (!N) return { chi: 0, lower: 0, exact: true, colouring: [] };
  // a clique, greedily from every vertex
  let clique = [];
  for (let s = 0; s < N; s++) {
    const cl = [s]; let cand = [...adj[s]];
    while (cand.length) { cand.sort((x, y) => adj[y].size - adj[x].size); const v = cand[0]; cl.push(v); cand = cand.filter((u) => u !== v && adj[v].has(u)); }
    if (cl.length > clique.length) clique = cl;
  }
  const lower = clique.length;
  let best = N + 1, bestCol = null, exact = true;
  const col = new Array(N).fill(-1), t0 = Date.now();
  const go = (done, used) => {
    if (used >= best) return;
    if (done === N) { best = used; bestCol = col.slice(); return; }
    if (Date.now() - t0 > ms) { exact = false; return; }
    // the vertex with the most colours round it
    let v = -1, sat = -1, deg = -1;
    for (let u = 0; u < N; u++) {
      if (col[u] >= 0) continue;
      const seen = new Set(); let d = 0;
      for (const w of adj[u]) { if (col[w] >= 0) seen.add(col[w]); else d++; }
      if (seen.size > sat || (seen.size === sat && d > deg)) { v = u; sat = seen.size; deg = d; }
    }
    const banned = new Set(); for (const w of adj[v]) if (col[w] >= 0) banned.add(col[w]);
    for (let c = 0; c <= used && c < best - 1; c++) {
      if (banned.has(c)) continue;
      col[v] = c; go(done + 1, Math.max(used, c + 1)); col[v] = -1;
      if (best === lower) return;
    }
  };
  clique.forEach((v, i) => { col[v] = i; });
  go(clique.length, clique.length);
  return { chi: best, lower, exact: exact || best === lower, colouring: bestCol };
}

// ---------------------------------------------------------------------------------------------------------------
// finer things a colour could say

/** How often one full period of class c crosses each waist: { [cut id]: count }, from the scene's own lines of the visible cuts. */
export function alongWaists(P, c, stab) {
  const out = {};
  if (!P.waists.length) return out;
  const i0 = refLine(P, c.k), n = P.lines[i0].n, f = footOf(n), T = mcross(n, f), per = stab ? stab.period : c.len, lo = -per / 2 + 0.0137 * per, hi = lo + per;
  for (const l of P.raw.lines || []) {
    if (!P.waists.some(([id]) => String(id) === String(l.c))) continue;
    const p = meetOf(n, l.n);
    if (!p) continue;
    const s = Math.atanh(mdot(T, p) / -mdot(f, p));
    if (s >= lo && s < hi) out[l.c] = (out[l.c] || 0) + 1;
  }
  return out;
}
/**
 * What a colour could say of class c that the page's colour may not. For a class that divides the surface: on which
 * side of it every feature lies, the point features and the others (a handle's waist: one side, the other, or 'x' if
 * the class crosses it; a mirror, a crown's neck, a funnel's cuff). For a segment between two turning points: the
 * point features it runs through. For one that does not divide: how often it crosses each waist.
 * -> { key }: a text that two classes share exactly when all of that agrees.
 */
export function fineType(P, c, stab) {
  const m = P.m, lines = P.lines, own = c.lines.map((i) => lines[i]);
  if (P.loose) return { key: 'loose:' + c.k };
  const al = alongWaists(P, c, stab), nw = P.waists.map(([id]) => al[id] || 0);
  if (c.mirror) return { key: 'mirror:' + c.cut, waists: al };
  if (c.cuff) return { key: 'cuff:' + c.cut, waists: al };
  if (c.waist) return { key: 'waist:' + c.cut, waists: al };
  if (c.through) return { key: 'through:' + nw.join(','), waists: al };
  if (c.part && !c.part.sep) return { key: 'beside:' + nw.join(','), waists: al };
  if (!c.part) return { key: 'unknown', waists: al };
  // (a segment between two turning points, there and back: the point features its line runs through)
  { const on = []; for (const q of P.pts) { if (on.includes(q.f)) continue; if (own.some((l) => Math.abs(side(l.n, q.p)) < 1e-7 * Math.max(1, q.p[2]))) on.push(q.f); } if (on.length) return { key: 'segment:' + on.sort((a, b) => a - b).map((f) => 'f' + f).join(',') + ' mask=' + c.part.mask.toString(2), waists: al, on }; }
  // sides: an even or an odd number of the class's lines between the point and a base point
  let base = null;
  for (const [d, a] of [[0, 0], [0.31, 0.7], [0.23, 2.9], [0.17, 4.6], [0.4, 1.9]]) { const b = [Math.sinh(d) * Math.cos(a), Math.sinh(d) * Math.sin(a), Math.cosh(d)]; if (own.every((l) => Math.abs(side(l.n, b)) > 1e-6)) { base = b; break; } }
  const sb = own.map((l) => side(l.n, base) > 0);
  const par = (v) => { let odd = 0; for (let j = 0; j < own.length; j++) { const s = side(own[j].n, v); if (Math.abs(s) < 1e-7 * Math.max(1, v[2])) return 'on'; if ((s > 0) !== sb[j]) odd ^= 1; } return odd; };
  const seen = new Map();
  const note = (name, v) => { const q = par(v), was = seen.get(name); if (was === undefined) seen.set(name, q); else if (was !== q) seen.set(name, 'x'); };
  const lim = Math.cosh(P.R - 0.05);
  for (const q of P.pts) note('f' + q.f, q.p);
  for (const r of P.raw.rows || []) if (r.p[2] < lim) note('o' + m.st.cuts[r.c].o, r.p);
  for (const e of P.raw.edges || []) if (e.p[2] < lim) note('m' + e.c, e.p);
  for (const fl of P.raw.funnels || []) { const p = footOf(fl.n); if (p[2] < lim) note('u' + fl.c, p); }
  const names = [...seen.keys()].sort(), ref = seen.get(names[0]);
  const text = names.map((nm) => { const q = seen.get(nm); return nm + ':' + (q === 'x' || q === 'on' ? q : q === ref ? 'A' : 'B'); }).join(' ');
  return { key: 'part:' + text + (nw.some((x) => x) ? ' w=' + nw.join(',') : ''), sides: Object.fromEntries(seen), waists: al };
}
