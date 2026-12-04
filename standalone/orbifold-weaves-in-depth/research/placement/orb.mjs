// orb.mjs — the placement study's own tools, on top of the page's engine (weavelab.mjs, unchanged):
//
//   build(sig | model, opts)      the surface, its weave, tiles, lines, and the copies of its special points in the picture
//   arrange(S, sel, Rx)           the crossing points of the selected classes: planar points, their orbits under the group,
//                                 how many lines pass through each
//   xmatrix(S, A)                 orbits of crossings for every pair of classes; the multiple points
//   faces(S, sel)                 the faces of the arrangement on the orbifold, each with the holonomy of its boundary:
//                                 a disc (trivial), a disc round a cone point (elliptic), round a cusp (parabolic), or a
//                                 face that holds a closed geodesic (hyperbolic): the selected classes FILL iff no face
//                                 is of the last kind (a funnel's cuff excepted)
//   gaps(S, k)                    half the least distance between two lines of class k; its least distance to a cone point
//
// ORBITS. The plane is tiled by the hexagons of the pairs of pants (tree.js); the group carries each kind of tile onto
// itself, and the tiles of one kind are one orbit (weave.js kitOf). So a point's orbit is known by (kind of a tile that
// holds it, its place in that tile's own frame); a point on a border is in several tiles, and a union-find joins what
// they say. With mirrors, the orbits under the motions that keep the plane's hand (the group of the orientable double)
// are told by the sign of the tile's frame as well.

import path from 'node:path';
import { modelOf, weave, linesOf, bandOf, kindOf, tilesNear, mdot, mcross, mul, inv, apply, det } from './weavelab.mjs';

// (copy in orbifold-weaves-in-depth/research: the repo is the one this file sits in, four folders up; was a fixed path)
const REPO = process.env.AGF_REPO || path.resolve(import.meta.dirname, '../../../..');
const FN = path.join(REPO, 'standalone/fenchel-nielsen/src');
const { setLen, setTw, refresh, encode, decode, featuresOf, cutsOf, sigText } = await import(path.join(FN, 'model.js'));
const { reflect } = await import(path.join(FN, 'hyp.js'));
const { areaOf } = await import(path.join(FN, 'tree.js'));
export { modelOf, weave, linesOf, bandOf, kindOf, tilesNear, mdot, mcross, mul, inv, apply, det, setLen, setTw, refresh, encode, decode, featuresOf, cutsOf, sigText, reflect, areaOf };

const I9 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export const hyp = (u, v) => u[2] * v[2] - u[0] * v[0] - u[1] * v[1];          // cosh of the distance between two points
export const sameLine = (a, b, tol = 1e-6) => { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < 0 ? -1 : 1, w = tol * (1 + Math.abs(a[0]) + Math.abs(a[1])); return Math.abs(a[0] - s * b[0]) < w && Math.abs(a[1] - s * b[1]) < w && Math.abs(a[2] - s * b[2]) < w; };
export const footOf = (n) => { const v = [n[2] * n[0], n[2] * n[1], 1 + n[2] * n[2]], s = Math.sqrt(v[2] * v[2] - v[0] * v[0] - v[1] * v[1]); return [v[0] / s, v[1] / s, v[2] / s]; };
export const meetOf = (a, b) => { const q = mcross(a, b), s = q[2] * q[2] - q[0] * q[0] - q[1] * q[1]; if (!(s > 0)) return null; const k = (q[2] < 0 ? -1 : 1) / Math.sqrt(s); return [q[0] * k, q[1] * k, q[2] * k]; };

class UF {
  constructor() { this.p = []; }
  make() { this.p.push(this.p.length); return this.p.length - 1; }
  find(x) { while (this.p[x] !== x) { this.p[x] = this.p[this.p[x]]; x = this.p[x]; } return x; }
  union(a, b) { a = this.find(a); b = this.find(b); if (a !== b) this.p[Math.max(a, b)] = Math.min(a, b); return Math.min(a, b); }
}
/** Vectors known again within tol: find(tag, v) gives the id of a vector of that tag that agrees with v, or a new id. */
class Keyed {
  constructor(tol = 2e-6, cell = 1e-3) { this.tol = tol; this.h = cell; this.map = new Map(); this.n = 0; this.items = []; }
  find(tag, v) {
    const d = v.length, lo = [], hi = [];
    for (let i = 0; i < d; i++) { lo.push(Math.floor((v[i] - this.tol) / this.h)); hi.push(Math.floor((v[i] + this.tol) / this.h)); }
    const cells = [[]];
    for (let i = 0; i < d; i++) { const n = cells.length; for (let c = 0; c < n; c++) { const base = cells[c]; if (hi[i] !== lo[i]) cells.push(base.concat(hi[i])); base.push(lo[i]); } }
    for (const c of cells) {
      const list = this.map.get(tag + '|' + c.join(','));
      if (!list) continue;
      for (const it of list) { let ok = true; for (let i = 0; i < d; i++) if (Math.abs(it.v[i] - v[i]) > this.tol) { ok = false; break; } if (ok) return it.id; }
    }
    const id = this.n++, key = tag + '|' + v.map((x) => Math.floor(x / this.h)).join(',');
    let list = this.map.get(key);
    if (!list) this.map.set(key, list = []);
    list.push({ v: v.slice(), id });
    this.items.push({ tag, v: v.slice() });
    return id;
  }
}

/**
 * The surface with everything the study reads off it.
 *   sig     a signature ('3333'), an address ('k=3333&p=...'), or a model
 *   R       lines are listed that pass within R of the picture's middle
 *   weaveOpts, prev   as weave.js takes them (prev: the same classes read again for new numbers)
 *   loose   on a surface with no simple class, take the page's fallback (all classes up to 1.4 times the shortest)
 */
export function build(sig, { R = 4, weaveOpts = { W0: 0.055 }, prev = null, W: given = null, only = null, loose = true, pad = 0.6 } = {}) {
  const m = typeof sig === 'string' ? modelOf(sig) : sig;
  if (!m) throw new Error('no such surface: ' + sig);
  if (m.kind !== 'H') throw new Error('flat: use flat.mjs');
  let W = given || (prev ? weave(m, prev) : weave(m, null, weaveOpts)), isLoose = !!(W.opt && W.opt.simple === false);
  if (!given && !prev && !(W.lmin > 0) && loose) { W = weave(m, null, { ...weaveOpts, simple: false, CUT: weaveOpts.CUT || 1.4, FADE0: weaveOpts.FADE0 || 1.15 }); isLoose = true; }
  // (only: the lines of these classes alone are listed, for a window too wide to list them all)
  const Wl = only ? { ...W, pack: new Map([...W.pack].map(([ty, pk]) => { const keep = []; for (let j = 0; j < pk.m; j++) if (only.includes(pk.a[4 * j + 3])) keep.push(pk.a[4 * j], pk.a[4 * j + 1], pk.a[4 * j + 2], pk.a[4 * j + 3]); return [ty, { m: keep.length / 4, a: Float64Array.from(keep) }]; })) } : W;
  const geo = m.geo, st = m.st;
  const raw = tilesNear(geo, R + pad);
  const top = st.pants.map((pp) => !!pp[1].twin), both = st.pants.map((pp, y) => !top[y] && pp.some((e) => e.k !== undefined));
  const flipOf = st.pants.map((pp, y) => (top[y] ? reflect(apply(geo.Ci[y], [1, 0, 0])) : null));
  const real = geo.hex.map((H) => H.sides.map((s, j) => (s.chord === undefined ? j : -1)).filter((j) => j >= 0));
  const mirrored = (st.B || 0) > (st.F || 0);
  const tiles = raw.map((t) => {
    const Mc = t.Mc, sgn = det(Mc) > 0 ? 1 : -1, hc = geo.hc[t.y];
    return { y: t.y, par: t.par, Mc, Mi: inv(Mc), sgn, kind: kindOf(m, t.y, t.par), flat: !!hc.flat, c: [Mc[2], Mc[5], Mc[8]], zr: geo.hex[t.y].cusped ? Infinity : Math.cosh(hc.radius + 1e-5), flip: flipOf[t.y] };
  });
  const lines = linesOf(m, Wl, raw, R);
  // the copies of the cone points (and of a crown's corners) and of the cusps in the picture
  const cones = [], cusps = [], seenC = new Keyed(1e-7, 1e-3), mirrors = [], cuffs = [], waists = [], necks = [];
  const addLine = (list, n, tag) => { for (const q of list) if (sameLine(q.n, n)) return; list.push({ n, tag }); };
  for (const t of tiles) {
    const hc = geo.hc[t.y], pp = st.pants[t.y];
    for (let i = 0; i < 3; i++) {
      const e = hc.end[i], w = pp[i];
      if (e.kind === 'cone') {
        const p = apply(t.Mc, e.P);
        if (p[2] > Math.cosh(R + pad)) continue;
        const key = w.f !== undefined ? 'f' + w.f : 'k' + w.k, order = w.f !== undefined ? st.orders[w.f] : st.corners[w.k];
        const before = seenC.n, id = seenC.find(key, [p[0] / (1 + p[2]), p[1] / (1 + p[2])]);
        if (id === before) cones.push({ key, order, corner: w.k !== undefined, p });
      } else if (e.kind === 'cusp') {
        const X = apply(t.Mc, e.X), u = [X[0] / X[2], X[1] / X[2]];
        const key = w.f !== undefined ? 'f' + w.f : 'k' + w.k;
        const before = seenC.n, id = seenC.find('X' + key, u);
        if (id === before) cusps.push({ key, X, corner: w.k !== undefined });
      } else if (w.c !== undefined && !w.twin) {
        const n = apply(t.Mc, e.n), q = st.cuts[w.c];
        if (Math.abs(n[2]) > Math.sinh(R + pad)) continue;
        if (q.mir !== undefined && !q.open) addLine(mirrors, n, 'c' + w.c);
        else if (q.open) addLine(cuffs, n, 'c' + w.c);
        else if (q.o !== undefined) addLine(waists, n, 'c' + w.c);
        else if (q.crown !== undefined) addLine(necks, n, 'c' + w.c);
      }
    }
    if (both[t.y]) for (let k = 0; k < 3; k++) { const n = apply(t.Mc, apply(geo.Ci[t.y], geo.hex[t.y].w[k])); if (Math.abs(n[2]) <= Math.sinh(R + pad)) addLine(mirrors, n, 'crown'); }
    if (top[t.y]) { const n = apply(t.Mc, apply(geo.Ci[t.y], [1, 0, 0])); if (Math.abs(n[2]) <= Math.sinh(R + pad)) addLine(mirrors, n, 'crown'); }
  }
  // how far the nearest tile of every kind (and hand) reaches: the middle's own fundamental region lies within Rf
  const reach = new Map();
  for (const t of tiles) {
    if (t.flat) continue;
    const key = t.kind + (mirrored && !t.flip ? (t.sgn > 0 ? '+' : '-') : ''), d = Math.acosh(Math.max(1, t.c[2])) + geo.hc[t.y].radius;
    if (!reach.has(key) || d < reach.get(key)) reach.set(key, d);
  }
  const Rf = reach.size ? Math.max(...reach.values()) : 0;
  const S = { sig: typeof sig === 'string' ? sig : sigText(m), m, W, geo, st, tiles, lines, R, pad, loose: isLoose, cones, cusps, mirrors, cuffs, waists, necks, Rf, mirrored, real };
  return S;
}
export const shown = (S, k) => bandOf(S.W, k).half > 0;

/** The tiles that hold the point p (not the squeezed ones), each with p in the tile's own frame. */
export function localsOf(S, p, tol = 2e-7) {
  const out = [];
  for (let ti = 0; ti < S.tiles.length; ti++) {
    const t = S.tiles[ti];
    if (t.flat) continue;
    if (hyp(t.c, p) > t.zr * (1 + 1e-9)) continue;
    const Mi = t.Mi, q = [Mi[0] * p[0] + Mi[1] * p[1] + Mi[2] * p[2], Mi[3] * p[0] + Mi[4] * p[1] + Mi[5] * p[2], Mi[6] * p[0] + Mi[7] * p[1] + Mi[8] * p[2]];
    const sn = S.geo.hc[t.y].sides, real = S.real[t.y];
    let inside = true;
    for (const j of real) { const n = sn[j].n; if (q[0] * n[0] + q[1] * n[1] - q[2] * n[2] > tol * q[2]) { inside = false; break; } }
    if (inside) out.push({ ti, q });
  }
  return out;
}

/**
 * The crossing points of the lines of the selected classes within Rx of the middle.
 *   -> { idx (the selected lines, as indices of S.lines), verts: [{ p, lines: [i], classes: [k], mult, orbit, orbitP, locals }], nOrbits }
 * orbit: the point's orbit under the whole group (an id); orbitP: under the motions that keep the plane's hand.
 * A vertex whose point no listed tile holds (it lies too far out, or deep in a cusp) has orbit -1 and is not counted.
 */
export function arrange(S, sel, Rx = S.R - 0.2) {
  const idx = [];
  S.lines.forEach((l, i) => { if (sel(l.k, l)) idx.push(i); });
  const zmax = Math.cosh(Rx), uf = new UF(), planar = new Keyed(), orb = new Keyed(), orbP = new Keyed();
  const nodeOf = new Map();                                                // 'P' + id | 'O' + id | 'Q' + id -> union-find node
  const node = (key) => { let v = nodeOf.get(key); if (v === undefined) { v = uf.make(); nodeOf.set(key, v); } return v; };
  const raw = [];
  for (let a = 0; a < idx.length; a++) for (let b = a + 1; b < idx.length; b++) {
    const i = idx[a], j = idx[b], na = S.lines[i].n, nb = S.lines[j].n, c = mdot(na, nb);
    if (!(Math.abs(c) < 1 - 1e-9)) continue;
    const p = meetOf(na, nb);
    if (!p || p[2] > zmax) continue;
    raw.push({ i, j, p, angle: Math.acos(Math.max(-1, Math.min(1, Math.abs(c)))) });
  }
  // planar points: by (a tile, the place in it)
  const pv = new UF(), pvNode = new Map();
  for (const x of raw) {
    x.locals = localsOf(S, x.p);
    let first = -1;
    for (const L of x.locals) {
      const id = planar.find('t' + L.ti, [L.q[0], L.q[1]]);
      let v = pvNode.get(id);
      if (v === undefined) { v = pv.make(); pvNode.set(id, v); }
      first = first < 0 ? v : pv.union(first, v);
    }
    x.pv = first;
  }
  const byPoint = new Map(), verts = [];
  for (const x of raw) {
    if (x.pv < 0) { verts.push({ p: x.p, lines: [x.i, x.j], locals: [], lost: true, angle: x.angle }); continue; }
    const r = pv.find(x.pv);
    let v = byPoint.get(r);
    if (!v) { v = { p: x.p, lines: [], locals: x.locals, angle: x.angle }; byPoint.set(r, v); verts.push(v); }
    if (!v.lines.includes(x.i)) v.lines.push(x.i);
    if (!v.lines.includes(x.j)) v.lines.push(x.j);
  }
  // orbits
  for (const v of verts) {
    v.mult = v.lines.length;
    v.classes = [...new Set(v.lines.map((i) => S.lines[i].k))].sort((a, b) => a - b);
    if (v.lost) { v.orbit = -1; v.orbitP = -1; continue; }
    let o = -1, oP = -1;
    for (const L of v.locals) {
      const t = S.tiles[L.ti], q = [L.q[0], L.q[1]];
      const ids = [node('O' + orb.find('k' + t.kind, q))];
      let qP = q, tagP = 'k' + t.kind + (S.mirrored ? (t.sgn > 0 ? '+' : '-') : '');
      if (t.flip) {
        const f = apply(t.flip, L.q);
        ids.push(node('O' + orb.find('k' + t.kind, [f[0], f[1]])));
        tagP = 'k' + t.kind;
        if (t.sgn < 0) qP = [f[0], f[1]];
      }
      for (const id of ids) o = o < 0 ? id : uf.union(o, id);
      const idP = node('Q' + orbP.find(tagP, qP));
      oP = oP < 0 ? idP : uf.union(oP, idP);
    }
    v.o = o; v.oP = oP;
  }
  for (const v of verts) if (!v.lost) { v.orbit = uf.find(v.o); v.orbitP = uf.find(v.oP); }
  return { idx, verts, Rx };
}

/**
 * Orbits of crossings, class by class, from an arrangement A of S within Rc of the middle (Rc: at least S.Rf, so
 * that every orbit has a point there).
 *   -> { X: Map('a,b' -> number of orbits of points where a line of a crosses a line of b), V (orbits of crossing points),
 *        multi: [{ mult, classes, n (orbits), cone (the cone point there, if one) , centre (a half turn about it keeps the lines) }], general }
 */
export function xmatrix(S, A, Rc = Math.min(A.Rx, S.Rf + 0.05)) {
  const zc = Math.cosh(Rc), orbits = new Map();
  for (const v of A.verts) {
    if (v.lost || v.p[2] > zc) continue;
    let o = orbits.get(v.orbit);
    if (!o) orbits.set(v.orbit, o = { rep: v, mult: v.mult, pairs: new Set() });
    if (v.p[2] < o.rep.p[2]) o.rep = v;
    if (v.mult > o.mult) o.mult = v.mult;
    // every pair of classes with two different lines through the point
    for (let a = 0; a < v.lines.length; a++) for (let b = a + 1; b < v.lines.length; b++) { const ka = S.lines[v.lines[a]].k, kb = S.lines[v.lines[b]].k; o.pairs.add(Math.min(ka, kb) + ',' + Math.max(ka, kb)); }
  }
  const X = new Map(), multi = new Map();
  let general = true;
  for (const o of orbits.values()) {
    for (const key of o.pairs) X.set(key, (X.get(key) || 0) + 1);
    if (o.mult > 2) {
      general = false;
      const cone = coneAt(S, o.rep.p), key = o.mult + '|' + o.rep.classes.join(',') + '|' + (cone ? cone.key : '');
      let e = multi.get(key);
      if (!e) multi.set(key, e = { mult: o.mult, classes: o.rep.classes, n: 0, cone: cone ? cone.key + ' (order ' + cone.order + ')' : null, rep: o.rep.p });
      e.n++;
    }
  }
  return { X, V: orbits.size, multi: [...multi.values()], general, orbits };
}
/** The cone point at p, if one is there. */
export function coneAt(S, p, tol = 1e-9) { for (const c of S.cones) if (hyp(c.p, p) < 1 + tol) return c; return null; }
/**
 * Is p a centre of a half turn of the whole picture? Two tests, both must pass, and at least one must have something
 * to say (a test with nothing to look at proves nothing: two lines that cross at p are always swapped or kept by
 * the half turn there):
 *   - every cone point within r + 0.4 of p is carried to a cone point of the same order (needs two of them);
 *   - every listed line (of the classes sel) that passes within r of p is carried onto a listed line of a class of
 *     the same length (needs two such lines that do not pass through p).
 * null: p is too near the window's edge to tell, or there was nothing to look at.
 */
export function isCentre(S, p, sel = () => true, r = 1.2) {
  // (where there is too little to look at within r, look farther, as far as the window allows)
  for (const rr of [r, r + 0.5, r + 1.0]) { const v = isCentre1(S, p, sel, rr); if (v !== null) return v; }
  return null;
}
function isCentre1(S, p, sel, r) {
  const a = p[0], b = p[1], c = p[2], H = [-1 - 2 * a * a, -2 * a * b, 2 * a * c, -2 * a * b, -1 - 2 * b * b, 2 * b * c, -2 * a * c, -2 * b * c, -1 + 2 * c * c];
  const rho = r + 0.4;
  if (Math.acosh(c) + rho > S.R + (S.pad || 0) - 0.05 || Math.acosh(c) + r > S.R - 0.05) return null;
  let nc = 0;
  const zr = Math.cosh(rho);
  for (const q of S.cones) {
    const d = hyp(q.p, p);
    if (d > zr || d < 1 + 1e-9) continue;
    const im = apply(H, q.p);
    nc++;
    if (!S.cones.some((w) => w.order === q.order && hyp(w.p, im) < 1 + 1e-8)) return false;
  }
  let n = 0;
  for (const l of S.lines) {
    const s0 = Math.abs(mdot(l.n, p));
    if (!sel(l.k) || s0 > Math.sinh(r)) continue;
    const im = apply(H, l.n), len = S.W.classes[l.k].len;
    if (s0 > 1e-7 * c) n++;
    if (!S.lines.some((q) => Math.abs(S.W.classes[q.k].len - len) < 1e-6 && sameLine(q.n, im))) return false;
  }
  if (nc < 2 && n < 2) return null;
  return true;
}

/** The cone points that the lines of class k pass through: [{ key, order }] (by feature), from the lines near the middle. */
export function conesOn(S, k) {
  const out = new Map();
  for (const l of S.lines) {
    if (l.k !== k) continue;
    for (const c of S.cones) if (Math.abs(mdot(c.p, l.n)) < 1e-7 * c.p[2]) out.set(c.key, c.order);
  }
  return [...out].map(([key, order]) => ({ key, order }));
}
/** Is a line of class k a mirror line of the picture? */
export const onMirror = (S, k) => { const l = S.lines.find((q) => q.k === k); return !!l && S.mirrors.some((mm) => sameLine(mm.n, l.n)); };

/**
 * Widths. gap: the least distance between two lines of class k that do not meet (so a band of half-width gap / 2
 * touches its neighbour); clear: the least distance from a line of the class to a cone point that is not on it (a
 * band of that half-width reaches a cone point). Good if R >= Rf + the number found.
 */
export function gaps(S, k) {
  const mine = S.lines.filter((l) => l.k === k);
  let cmin = Infinity, crossing = false;
  for (let a = 0; a < mine.length; a++) for (let b = a + 1; b < mine.length; b++) { const c = Math.abs(mdot(mine[a].n, mine[b].n)); if (c < 1 - 1e-9) crossing = true; else if (c < cmin) cmin = c; }
  let clear = Infinity, who = null;
  for (const l of mine) for (const c of S.cones) { const s = Math.abs(mdot(c.p, l.n)); if (s > 1e-7 * c.p[2] && s < clear) { clear = s; who = c; } }
  return { gap: Number.isFinite(cmin) ? Math.acosh(Math.max(1, cmin)) : Infinity, crossing, clear: Math.asinh(clear), who: who ? who.key + ' (order ' + who.order + ')' : null, lines: mine.length };
}

// ---------------------------------------------------------------------------------------------------------------
// faces

const trace3 = (M) => M[0] + M[4] + M[8];
/** The axis of a motion that slides along a line (weave.js axisOf, for motions that keep the plane's hand). */
function axisOf(g) {
  const ch = (trace3(g) - 1) / 2;
  if (!(ch > 1 + 1e-9)) return null;
  const len = Math.acosh(ch), k = 1 / (2 * Math.sinh(len));
  const a = -(g[5] + g[7]) * k, b = (g[2] + g[6]) * k, c = (g[3] - g[1]) * k, q = a * a + b * b - c * c;
  if (!(q > 0.25)) return null;
  const s = 1 / Math.sqrt(q);
  return { len, n: [a * s, b * s, c * s] };
}

/**
 * The faces that the lines of the selected classes cut the orbifold into, each with what its boundary's holonomy is.
 * Works with the motions that keep the plane's hand (on a surface with mirrors: on its orientable double).
 *   -> { ok, why, faces: [{ sides, kind: 'disc' | 'cone' | 'cusp' | 'cuff' | 'mirror' | 'essential', order, len, turn }], fills, area, V }
 * A face is traced corner by corner in the plane; each corner is brought back to the one nearest the middle of its
 * orbit, and the motions that do it multiply up to the holonomy h of the face's boundary. h = 1: the face is a disc
 * (its polygon closes). h a turn of order s: a disc round a cone point of order s. h keeps a cusp: a disc round the
 * cusp. h slides along a line: the face holds that closed geodesic (it is a funnel's own cuff: 'cuff'; a mirror:
 * 'mirror'; otherwise 'essential').
 * fills: no face is 'essential' or 'mirror'.
 */
export function faces(S, sel, { Rx = S.R - 0.2 } = {}) {
  const A = arrange(S, sel, Rx), verts = A.verts.filter((v) => !v.lost);
  if (!verts.length) return { ok: false, why: 'no crossing', faces: [], fills: false, V: 0 };
  // along every line its vertices in order
  const along = new Map();
  verts.forEach((v, vi) => { for (const i of v.lines) { let a = along.get(i); if (!a) along.set(i, a = []); a.push(vi); } });
  const posOn = new Map();
  for (const [i, list] of along) {
    const n = S.lines[i].n, f = footOf(n), T = mcross(n, f), pos = new Map();
    for (const vi of list) { const p = verts[vi].p; pos.set(vi, Math.atanh(mdot(T, p) / -mdot(f, p))); }
    list.sort((a, b) => pos.get(a) - pos.get(b));
    posOn.set(i, { T, f, order: new Map(list.map((vi, q) => [vi, q])) });
  }
  // the rays at every vertex, counterclockwise: { line, dir (+1: the way the line's own T runs), ang, d (the tangent) }
  const dartKey = new Keyed(4e-6, 1e-3), uf = new UF(), nodeOf = new Map(), darts = [];
  const node = (id) => { let v = nodeOf.get(id); if (v === undefined) { v = uf.make(); nodeOf.set(id, v); } return v; };
  verts.forEach((v, vi) => {
    const p = v.p, rays = [];
    let e1 = null, e2 = null;
    for (const i of v.lines) {
      const n = S.lines[i].n, T0 = posOn.get(i).T;
      // the line's direction at p, the way T0 runs at its foot: the tangent at p is mcross(n, p) up to sign
      let t = mcross(n, p);
      // (T0 = mcross(n, f) at the foot; along the line the same formula gives the same heading)
      for (const dir of [1, -1]) { const d = [t[0] * dir, t[1] * dir, t[2] * dir]; if (!e1) { e1 = d; e2 = mcross(p, e1); } rays.push({ line: i, dir, d, ang: Math.atan2(mdot(d, e2), mdot(d, e1)) }); }
    }
    rays.sort((a, b) => a.ang - b.ang);
    v.rays = rays;
    rays.forEach((r, ri) => {
      const dart = { vi, ri, recs: [] };
      let first = -1;
      for (const L of v.locals) {
        const t = S.tiles[L.ti];
        let q = L.q, dl = apply(t.Mi, r.d), tag = 'k' + t.kind + (S.mirrored ? (t.sgn > 0 ? '+' : '-') : ''), Mc = t.Mc;
        if (t.flip) { tag = 'k' + t.kind; if (t.sgn < 0) { q = apply(t.flip, q); dl = apply(t.flip, dl); Mc = mul(t.Mc, t.flip); } }
        const id = dartKey.find(tag, [q[0], q[1], dl[0], dl[1]]);
        dart.recs.push({ id, Mc });
        const nd = node(id);
        first = first < 0 ? nd : uf.union(first, nd);
      }
      dart.node = first;
      r.dart = darts.length;
      darts.push(dart);
    });
  });
  for (const d of darts) d.orbit = uf.find(d.node);
  // next: along the dart's ray to the next vertex of its line, and there the ray next clockwise from the way back
  const nextOf = (di) => {
    const d = darts[di], v = verts[d.vi], r = v.rays[d.ri], list = along.get(r.line), q = posOn.get(r.line).order.get(d.vi) + r.dir;
    if (q < 0 || q >= list.length) return -1;
    const wi = list[q], w = verts[wi], back = w.rays.findIndex((x) => x.line === r.line && x.dir === -r.dir);
    const nx = (back - 1 + w.rays.length) % w.rays.length;
    return w.rays[nx].dart;
  };
  // the corner on the left of a dart: from its ray counterclockwise to the next ray
  const cornerOf = (di) => { const d = darts[di], v = verts[d.vi], a = v.rays[d.ri].ang, b = v.rays[(d.ri + 1) % v.rays.length].ang; let t = b - a; if (t <= 0) t += 2 * Math.PI; return t; };
  // one dart for each orbit: the nearest to the middle that has a next
  const rep = new Map();
  darts.forEach((d, di) => {
    const nx = nextOf(di);
    if (nx < 0) return;
    const was = rep.get(d.orbit);
    if (was === undefined || verts[d.vi].p[2] < verts[darts[was].vi].p[2]) rep.set(d.orbit, di);
  });
  // only orbits that have a dart within Rf matter (every orbit has one there): the others are far copies
  const zf = Math.cosh(Math.min(Rx, S.Rf + 0.05));
  const central = new Set();
  darts.forEach((d) => { if (verts[d.vi].p[2] <= zf) central.add(d.orbit); });
  const moveTo = (di, ri) => {
    // the motion g with dart di = g (dart ri), both of one orbit
    if (di === ri) return I9;
    for (const a of darts[di].recs) for (const b of darts[ri].recs) if (a.id === b.id) return mul(a.Mc, inv(b.Mc));
    return null;
  };
  const done = new Set(), out = [];
  let ok = true, why = '';
  for (const o of central) {
    if (done.has(o)) continue;
    let cur = o, h = I9, sides = 0, turn = 0, bad = false;
    const cyc = [];
    for (;;) {
      const r = rep.get(cur);
      if (r === undefined) { bad = true; why = 'a corner near the middle has no next vertex in the window'; break; }
      done.add(cur); cyc.push(cur);
      const nx = nextOf(r), no = darts[nx].orbit, rn = rep.get(no);
      if (rn === undefined) { bad = true; why = 'the next corner has no listed copy with a next vertex'; break; }
      const g = moveTo(nx, rn);
      if (!g) { bad = true; why = 'two corners of one orbit share no tile frame'; break; }
      h = mul(h, g); sides++; turn += Math.PI - cornerOf(nx);
      cur = no;
      if (cur === o) break;
      if (sides > 4000) { bad = true; why = 'a face with more than 4000 sides'; break; }
    }
    if (bad) { ok = false; continue; }
    // the holonomy
    let d = 0;
    for (let i = 0; i < 9; i++) d = Math.max(d, Math.abs(h[i] - I9[i]));
    const tr = trace3(h), f = { sides, turn };
    if (d < 1e-5) { f.kind = 'disc'; f.order = 1; f.area = turn - 2 * Math.PI; }
    else if (tr < 3 - 1e-6) { const th = Math.acos(Math.max(-1, Math.min(1, (tr - 1) / 2))); f.kind = 'cone'; f.order = Math.round((2 * Math.PI) / th); f.area = turn - (2 * Math.PI) / f.order; f.exact = Math.abs((2 * Math.PI) / th - f.order) < 1e-4; }
    else if (tr < 3 + 1e-6) { f.kind = 'cusp'; f.area = turn; }
    else {
      const ax = axisOf(h);
      f.len = ax ? ax.len : null;
      f.kind = ax && S.cuffs.some((q) => sameLine(q.n, ax.n, 1e-5)) ? 'cuff' : ax && S.mirrors.some((q) => sameLine(q.n, ax.n, 1e-5)) ? 'mirror' : ax && S.necks.some((q) => sameLine(q.n, ax.n, 1e-5)) ? 'collar' : 'essential';
      f.area = f.kind === 'cuff' ? turn : null;
      f.k = ax ? (S.lines.find((l) => sameLine(l.n, ax.n, 1e-5)) || { k: null }).k : null;
    }
    out.push(f);
  }
  // fills: every face is a disc with at most one cone point or cusp in it, or a funnel's collar (on a surface with
  // mirrors: so it is on the orientable double). fillsB: the same, and a face may also run along a mirror that is no
  // strand ('mirror') or round a crown's neck ('collar'): the pair fills the surface with its border.
  const fills = ok ? out.every((f) => f.kind !== 'essential' && f.kind !== 'mirror' && f.kind !== 'collar') : null;
  const fillsB = ok ? out.every((f) => f.kind !== 'essential') : null;
  const area = out.every((f) => f.area !== null && f.area !== undefined) ? out.reduce((s, f) => s + f.area, 0) : null;
  const Vp = new Set(verts.filter((v) => v.p[2] <= zf).map((v) => v.orbitP)).size, V = new Set(verts.filter((v) => v.p[2] <= zf).map((v) => v.orbit)).size;
  return { ok, why, faces: out, fills, fillsB, area, V, Vp };
}
/** The area of the surface the faces lie on: the orbifold's, or twice that where there are mirrors (its double). Infinity with a funnel. */
export function areaD(S) {
  const st = S.st, F = st.F || 0;
  if (F) return Infinity;
  const crowns = st.crowns || [], list = Array.from({ length: st.B || 0 }, (_, k) => (crowns[k] ? crowns[k].corners.map((j) => st.corners[j]) : []));
  return areaOf(st.orders, st.H || 0, list) * (S.mirrored ? 2 : 1);
}

/** A shape off the default: every cut's length and twist moved by a seeded amount (the recipe's dbg2, without the cuts). */
export function perturb(m, seed = 1, { dl = 0.25, dt = 0.35 } = {}) {
  let s = (seed * 2654435761) % 4294967296;
  const rnd = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  for (const [id, cut] of Object.entries(m.st.cuts)) {
    if (cut.arc !== undefined) continue;
    setLen(m, id, Math.min(4.2, Math.max(1, cut.len * (1 + (rnd() - 0.5) * 2 * dl))), true);
    if (cut.mir === undefined) setTw(m, id, (rnd() - 0.5) * 2 * dt, true);
  }
  refresh(m);
  return m;
}
