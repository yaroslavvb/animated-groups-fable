// dyn.mjs — the Fenchel–Nielsen page's weave followed under a slider, line by line (Thu 3 Dec 2026).
//
// Everything is computed with the page's own modules, unchanged (standalone/fenchel-nielsen/src, read from AGF_REPO).
// What this file adds is NAMES THAT LAST: the engine lists the lines of a picture anew at every frame, in no fixed
// order, so by itself it cannot say that "the same three lines" have changed the way they lie. Here
//   - a TILE is named by the steps of a walk to it from the tile the picture stands on (tree.js stepOf: the names of
//     the steps stay good whatever the Lengths and Twists are);
//   - a CLASS is kept by the word the engine first found it by (frozen: weave.js motionOf reads it for any numbers);
//   - a LINE of a class is the class's axis carried to a tile of the kind its word sets out from, so it is named by
//     (class, tile); several tiles name one line (the tiles along it), which is told by the numbers once and kept.
// The engine's own list (linesOf) says WHICH lines are in the picture at every step; every one of them must find its
// name here, or the sweep says so.
//
//   surface(sig, { seed })        the model cut into pairs of pants as the page would, at its opening numbers or shaken
//   sliders(m)                    its sliders: [{ id, kind: 'len' | 'tw' }]
//   new Follower(m, opts)         .at() lists the classes and the named lines for the model's present numbers
//   sweep(m, id, kind, opts)      one slider from end to end: the census of events

import path from 'node:path';

// (copy in orbifold-weaves-in-depth/research: the repo is the one this file sits in, four folders up; was a fixed path)
export const REPO = process.env.AGF_REPO || path.resolve(import.meta.dirname, '../../../..');
const FN = path.join(REPO, 'standalone/fenchel-nielsen/src');
const WV = await import(path.join(FN, 'weave.js'));
const MD = await import(path.join(FN, 'model.js'));
const TR = await import(path.join(FN, 'tree.js'));
const HY = await import(path.join(FN, 'hyp.js'));
const WG = await import(path.join(FN, 'weaving.js'));
export const { weave, linesOf, bandOf, kindOf, crossingsOf, motionOf } = WV;
export const { makeModel, parseSignature, piecesOf, doCut, setLen, setTw, refresh, encode, decode, rangeOf, cutsOf } = MD;
export const { tilesNear, stepOf, coshGap } = TR;
export const { mdot, mcross, mul, inv, apply, det, halfTurn } = HY;
export const { partOf, rankOf, colorOf } = WG;

export const WEAVE = { W0: 0.055 };                                       // (page.js WEAVE)
const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];

// ---------------------------------------------------------------------------------------------------------------
// the surface

/** A model from a signature, cut into pairs of pants (the first two ends of every piece that can still be cut, as recipe/dbg2.mjs). seed > 0: every Length and Twist shaken, the same way for one seed. */
export function surface(sig, { seed = 0 } = {}) {
  let m;
  if (/=/.test(sig)) m = decode(sig);
  else { const p = parseSignature(sig); if (p.error !== undefined) throw new Error(sig + ': ' + p.error); m = makeModel(p); }
  if (!m || m.kind !== 'H') throw new Error(sig + ': not a hyperbolic surface of this page');
  for (let k = 0; k < 8; k++) { const open = piecesOf(m).find((q) => q.ends.length >= 4); if (!open) break; doCut(m, open.ends[0], open.ends[1]); }
  if (seed) {
    let s = (seed * 2654435761) % 4294967296;
    const rnd = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
    for (const [id, cut] of Object.entries(m.st.cuts)) {
      if (cut.arc !== undefined) continue;
      setLen(m, id, Math.min(4.2, Math.max(1, cut.len * (1 + (rnd() - 0.5) * 0.5))), true);
      if (cut.mir === undefined) setTw(m, id, (rnd() - 0.5) * 0.7, true);
    }
  }
  refresh(m);
  return m;
}
/** The sliders of a model: a Length for every cut, a Twist for every cut that is no mirror. */
export function sliders(m) {
  const out = [];
  for (const [id, c] of Object.entries(m.st.cuts)) { if (c.arc !== undefined) continue; out.push({ id, kind: 'len' }); if (c.mir === undefined) out.push({ id, kind: 'tw' }); }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// steps and words (weave.js codeOf / viaOf / stepBy, copied: they are not exported)

export const codeOf = (via) => (via.seam !== undefined ? 's' + via.seam : via.twin ? 't' + via.m + ':' + via.d : via.mirror !== undefined ? 'm' + via.i : 'c' + via.i + ':' + via.m + ':' + via.d);
export function viaOf(code) {
  const k = code[0];
  if (k === 's') return { seam: Number(code.slice(1)) };
  if (k === 'f') return { flip: 1 };
  if (k === 'm') return { mirror: 0, i: Number(code.slice(1)) };
  const q = code.slice(1).split(':').map(Number);
  return k === 't' ? { mirror: 0, twin: 1, m: q[0], d: q[1] } : { cut: 0, i: q[0], m: q[1], d: q[2] };
}
function stepBy(geo, steps, y, par, code) {
  if (code === 'p') return { Mc: I, y, par: 1 - par };
  const key = y * 2 + par + '|' + code;
  let s = steps.get(key);
  if (!s) { s = stepOf(geo, y, par, viaOf(code)); steps.set(key, s); }
  return s;
}
/**
 * The class c after k full twists about the cut `cutId`, as a word: every step across that cut stands k tiles further
 * along it (tree.js stepOf: the tiles across a cut stand at L/2 + tw L + m L, so m + k at the Twist tw is m at tw + k).
 * So the motion of twisted(m, c, cut, k) at the Twist tw is the motion of c at the Twist tw + k, which no slider reaches.
 */
export function twisted(m, c, cutId, k) {
  const geo = m.geo, word = [];
  let y = c.base.y, par = c.base.par;
  for (const code of c.word) {
    let out = code;
    if (code[0] === 'c') { const q = code.slice(1).split(':').map(Number), e = geo.st.pants[y][q[0]]; if (e && String(e.c) === String(cutId)) out = 'c' + q[0] + ':' + (q[1] + k) + ':' + q[2]; }
    word.push(out);
    if (code === 'p') par = 1 - par; else { const s = stepOf(geo, y, par, viaOf(code)); y = s.y; par = s.par; }
  }
  return { base: c.base, word, simple: c.simple, mirror: c.mirror, glide: c.glide, cut: c.cut, key: 'twisted:' + cutId + ':' + k + ':' + c.key };
}
/** The engine's own list of the lines of any classes (objects with base and word) within R of the middle: [{ n, k }]. */
export function linesOfClasses(m, W, classes, R) {
  const Wt = weave(m, { ...W, classes, opt: { ...W.opt, CUT: 1e3, LMAX: 1e4 }, hold: undefined });
  return linesOf(m, Wt, tilesNear(m.geo, R + 0.5), R);
}

/** weave.js axisOf, copied: { len, n, glide } of a motion that slides along a line; null for any other. */
export function axisOf(g) {
  const rev = det(g) < 0, tr = g[0] + g[4] + g[8], ch = rev ? (tr + 1) / 2 : (tr - 1) / 2;
  if (!(ch > 1 + 1e-6)) return null;
  const len = Math.acosh(ch), h = rev ? mul(g, g) : g, k = 1 / (2 * Math.sinh(rev ? 2 * len : len));
  const a = -(h[5] + h[7]) * k, b = (h[2] + h[6]) * k, c = (h[3] - h[1]) * k, q = a * a + b * b - c * c;
  if (!(q > 0.25)) return null;
  const s = 1 / Math.sqrt(q);
  return { len, n: [a * s, b * s, c * s], glide: rev };
}
export const sameLine = (a, b, eps = 1e-7) => { const tol = eps * (1 + Math.abs(a[0]) + Math.abs(a[1])), s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < 0 ? -1 : 1; return Math.abs(a[0] - s * b[0]) < tol && Math.abs(a[1] - s * b[1]) < tol && Math.abs(a[2] - s * b[2]) < tol ? s : 0; };

// ---------------------------------------------------------------------------------------------------------------
// tiles with names that last

class Spot {
  constructor() { this.map = new Map(); }
  static tol(x, w) { return 1e-9 + 2e-6 * Math.max(0, 1 - x * x - w * w); }
  find(tag, M) {
    const k = 1 / (1 + M[8]), x = M[2] * k, w = M[5] * k, tol = Spot.tol(x, w), Q = 512;
    const x0 = Math.floor((x - tol) * Q), x1 = Math.floor((x + tol) * Q), y0 = Math.floor((w - tol) * Q), y1 = Math.floor((w + tol) * Q);
    for (let ix = x0; ix <= x1; ix++) for (let iy = y0; iy <= y1; iy++) {
      const cell = this.map.get(((ix + 1024) * 2048 + (iy + 1024)) * 64 + tag);
      if (!cell) continue;
      for (let q = 0; q < cell.length; q += 3) if (Math.abs(cell[q] - x) < tol && Math.abs(cell[q + 1] - w) < tol) return cell[q + 2];
    }
    return -1;
  }
  add(tag, M, id) {
    const k = 1 / (1 + M[8]), x = M[2] * k, w = M[5] * k, Q = 512, key = ((Math.floor(x * Q) + 1024) * 2048 + (Math.floor(w * Q) + 1024)) * 64 + tag, cell = this.map.get(key);
    if (cell) cell.push(x, w, id); else this.map.set(key, [x, w, id]);
  }
}

/**
 * The tiles met so far, each named for good by its parent and one step. evaluate() places them all for the model's
 * present numbers (each in the frame at its own centre, as tree.js tilesNear does: Mc); grow(R) walks over every tile
 * that meets the disc of radius R round the picture's centre and adds those not yet known.
 */
export class Tiles {
  constructor(m) { this.m = m; this.y = [m.st.root]; this.par = [0]; this.up = [-1]; this.code = [null]; this.Mc = [null]; this.byKind = new Map(); this.kindAdd(0); }
  get size() { return this.y.length; }
  kindAdd(q) { const k = this.y[q] * 2 + this.par[q]; let a = this.byKind.get(k); if (!a) this.byKind.set(k, a = []); a.push(q); }
  evaluate() {
    const geo = this.m.geo, steps = new Map(), n = this.y.length, Mc = this.Mc;
    Mc[0] = mul(geo.M[this.y[0]], geo.C[this.y[0]]);
    for (let q = 1; q < n; q++) { const u = this.up[q]; Mc[q] = mul(Mc[u], stepBy(geo, steps, this.y[u], this.par[u], this.code[q]).Mc); }
    return this;
  }
  grow(R) {
    const geo = this.m.geo, zmax = Math.cosh(R), zh = Math.cosh(R + 3), Mc = this.Mc, hash = new Spot();
    let start = 0;
    for (let q = 0; q < this.y.length; q++) { if (Mc[q][8] <= zh) hash.add(this.y[q] * 2 + this.par[q], Mc[q], q); if (Mc[q][8] < Mc[start][8]) start = q; }
    const seen = new Set([start]), queue = [start];
    let added = 0;
    for (let h = 0; h < queue.length; h++) {
      const q = queue[h], list = geo.nb[this.y[q]][this.par[q]];
      for (let j = 0; j < list.length; j++) {
        const r = list[j], Mn = mul(Mc[q], r.Mc);
        if (!(coshGap(geo.hc[r.y], Mn) <= zmax)) continue;
        const tag = r.y * 2 + r.par;
        let id = hash.find(tag, Mn);
        if (id < 0) { id = this.y.length; this.y.push(r.y); this.par.push(r.par); this.up.push(q); this.code.push(codeOf(r.via)); Mc.push(Mn); this.kindAdd(id); hash.add(tag, Mn, id); added++; }
        if (!seen.has(id)) { seen.add(id); queue.push(id); }
      }
    }
    return added;
  }
  /** The word of a tile: the steps to it from the tile the picture stands on. */
  wordOf(q) { const w = []; for (; this.up[q] >= 0; q = this.up[q]) w.push(this.code[q]); return w.reverse(); }
  /** Copies of the point features (cone points) within R of the middle: [{ f, p }]. */
  points(R) {
    const geo = this.m.geo, st = geo.st, z = Math.cosh(R), zt = Math.cosh(R + 4), out = [], seen = new Map();
    for (let q = 0; q < this.y.length; q++) {
      const M = this.Mc[q];
      if (!(M[8] <= zt)) continue;
      const pp = st.pants[this.y[q]], ends = geo.hc[this.y[q]].end;
      for (let i = 0; i < 3; i++) {
        if (pp[i].f === undefined || ends[i].kind !== 'cone') continue;
        const p = apply(M, ends[i].P);
        if (!(p[2] <= z)) continue;
        const key = pp[i].f + ':' + Math.round((p[0] / (1 + p[2])) * 2e5) + ':' + Math.round((p[1] / (1 + p[2])) * 2e5);
        if (seen.has(key)) continue;
        seen.set(key, 1);
        out.push({ f: pp[i].f, p });
      }
    }
    return out;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// classes and lines with names that last

/**
 * Follows a surface's classes and their lines while its numbers move.
 *   F.reg            every class ever met: the engine's own class objects, frozen (key, base, word); a class's number is its place
 *   F.W              the page's weave for the present numbers (what is in sight is read from it)
 *   F.step()         after the model's numbers changed: reads W again, searches when the engine asks (W.stale >= 1), and
 *                    takes in whatever the search found; returns { searched, late: [class numbers found already in sight] }
 *   F.lens()         the present length of every class of the register (by its own word): Float64Array
 *   F.inSight()      the numbers of the classes in sight (a width > 0 in F.W)
 *   F.lines(ids, R)  the lines of those classes within R of the middle, named: [{ id, c, n }] (n: the unit normal, turned
 *                    the same way at every step for one line)
 */
export class Follower {
  constructor(m, opts = WEAVE) {
    this.m = m;
    this.tiles = new Tiles(m);
    this.reg = [];
    this.keyId = new Map();
    this.lineOfTile = [];                // per class: Map tile -> { id, s }
    this.nLines = 0;
    this.lineClass = [];
    this.W = weave(m, null, opts);
    this.take(this.W);
    this.searches = 1;
    this.deeps = 0;
    this.unnamed = 0;
    this.grows = 0;
    this.hot = [];
  }
  take(W) {
    const fresh = [];
    for (const c of W.classes) {
      if (this.keyId.has(c.key)) continue;
      const id = this.reg.length;
      this.reg.push({ ...c, chords: null });
      this.keyId.set(c.key, id);
      this.lineOfTile.push(new Map());
      fresh.push(id);
    }
    return fresh;
  }
  master() { return { ...this.W, classes: this.reg, hold: undefined, capped: null }; }
  /** A search that knows every class of the register (so that a class met again keeps its number). opts: the engine's (CUT: 20 looks as far as it can). */
  search(opts = {}) {
    const next = weave(this.m, null, { was: this.master(), ...opts });
    const fresh = this.take(next);
    return { next, fresh };
  }
  step() {
    let W = weave(this.m, this.W), searched = false;
    const late = [];
    if (W.fresh) this.take(W);                                             // (another surface: should not happen in a sweep)
    if (W.stale >= 1) {
      const { next } = this.search();
      for (let k = 0; k < next.classes.length; k++) if (next.classes[k].born) late.push({ id: this.keyId.get(next.classes[k].key), half: bandOf(next, k).half });
      W = next; searched = true; this.searches++;
    }
    this.W = W;
    return { searched, late };
  }
  deep() { this.deeps++; return this.search({ CUT: 20 }); }
  axis(id) { const g = motionOf(this.m, this.reg[id]); return g ? axisOf(g) : null; }
  lens() {
    const out = new Float64Array(this.reg.length);
    for (let id = 0; id < out.length; id++) { const ax = this.axis(id); out[id] = ax ? ax.len : Infinity; }
    return out;
  }
  inSight() {
    const out = [], W = this.W;
    for (let k = 0; k < W.classes.length; k++) if (bandOf(W, k).half > 0) out.push(this.keyId.get(W.classes[k].key));
    return out;
  }
  half(id) { const W = this.W, k = W.classes.findIndex((c) => this.keyId.get(c.key) === id); return k < 0 ? 0 : bandOf(W, k).half; }
  /** The engine's own list of the lines of the classes `ids` within R of the middle: [{ n, k }], k a place in ids. */
  engineLines(ids, R) {
    const Wt = weave(this.m, { ...this.W, classes: ids.map((id) => this.reg[id]), opt: { ...this.W.opt, CUT: 1e3, LMAX: 1e4 }, hold: undefined });
    return { Wt, lines: linesOf(this.m, Wt, tilesNear(this.m.geo, R + 0.5), R) };
  }
  lines(ids, R) {
    const { Wt, lines: raw } = this.engineLines(ids, R), T = this.tiles, out = [];
    T.evaluate();
    const by = ids.map(() => []);
    for (const l of raw) by[l.k].push(l.n);
    let grown = -1;
    for (let j = 0; j < ids.length; j++) {
      if (!by[j].length) continue;
      const id = ids[j], c = this.reg[id], ax = this.axis(id);
      if (!ax) continue;
      const tag = c.base.y * 2 + c.base.par, map = this.lineOfTile[id];
      // every tile of the kind the word sets out from, near enough to hold a piece of a line in the picture
      let pending = by[j].map((n) => ({ n, tiles: [] })), reach = R + ax.len / 2 + 1.5;
      // (the tiles at hand are tried first; the walk for more is made only when a line of the engine's finds no name)
      // (and before those, the tiles that named this class's lines at the steps before: mostly they still do)
      const hot = this.hot[id] || (this.hot[id] = new Set());
      for (let pass = -1; pass < 8; pass++) {
        const zlim = Math.cosh(reach + 4), cand = pass < 0 ? hot : T.byKind.get(tag) || [];
        for (const p of pending) p.tiles.length = 0;
        for (const q of cand) {
          const M = T.Mc[q];
          if (!(M[8] <= zlim)) continue;
          const v = apply(M, ax.n);
          for (const p of pending) { const s = sameLine(v, p.n, 1e-6); if (s) { p.tiles.push(q, s); break; } }
        }
        if (pending.every((p) => p.tiles.length)) break;
        if (pass < 0) continue;
        if (grown >= reach) reach += 1;
        T.grow(reach); grown = reach; this.grows++;
      }
      for (const p of pending) {
        if (!p.tiles.length) { this.unnamed++; continue; }
        // the name: the least number a tile of this line already has, or a new one
        let name = -1, turn = 0;
        for (let q = 0; q < p.tiles.length; q += 2) { const was = map.get(p.tiles[q]); if (was && (name < 0 || was.id < name)) { name = was.id; turn = was.s * p.tiles[q + 1]; } }
        if (name < 0) { name = this.nLines++; this.lineClass.push(id); turn = p.tiles[1]; }
        // (turn: the engine's normal times turn is the line's own normal, the same way round at every step)
        for (let q = 0; q < p.tiles.length; q += 2) { const was = map.get(p.tiles[q]); if (!was || was.id !== name) map.set(p.tiles[q], { id: name, s: turn * p.tiles[q + 1] }); }
        hot.add(p.tiles[0]);
        out.push({ id: name, c: id, n: turn > 0 ? p.n : [-p.n[0], -p.n[1], -p.n[2]] });
      }
    }
    return { lines: out, Wt };
  }
}

// ---------------------------------------------------------------------------------------------------------------
// crossings and triangles

export const det3 = (a, b, c) => a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
const enorm = (a) => Math.hypot(a[0], a[1], a[2]);
/** The point where two crossing lines meet (on the hyperboloid). */
export function meet(a, b) { const q = mcross(a, b), s = q[2] * q[2] - q[0] * q[0] - q[1] * q[1], k = (q[2] < 0 ? -1 : 1) / Math.sqrt(s); return [q[0] * k, q[1] * k, q[2] * k]; }
export const crosses = (a, b) => Math.abs(mdot(a, b)) < 1 - 1e-9;

/**
 * The triangles of a list of named lines: every three that cross pairwise, with all three corners within R.
 * -> [{ a, b, c (places in lines, by rising name), d (the determinant of the three normals: 0 when they pass through one point), scale }]
 * and { sameClassCrossings } (lines of one class that cross: none, for simple classes).
 */
export function triangles(lines, R) {
  const L = lines.length, order = lines.map((_, i) => i).sort((i, j) => lines[i].id - lines[j].id), z = Math.cosh(R), out = [];
  const X = new Uint8Array(L * L);
  let same = 0, pairs = 0;
  for (let u = 0; u < L; u++) for (let v = u + 1; v < L; v++) {
    const i = order[u], j = order[v];
    if (!crosses(lines[i].n, lines[j].n)) continue;
    if (lines[i].c === lines[j].c) { same++; continue; }
    if (!(meet(lines[i].n, lines[j].n)[2] <= z)) continue;
    X[u * L + v] = 1; pairs++;
  }
  for (let u = 0; u < L; u++) for (let v = u + 1; v < L; v++) {
    if (!X[u * L + v]) continue;
    for (let w = v + 1; w < L; w++) {
      if (!X[u * L + w] || !X[v * L + w]) continue;
      const A = lines[order[u]], B = lines[order[v]], C = lines[order[w]];
      out.push({ a: order[u], b: order[v], c: order[w], d: det3(A.n, B.n, C.n), scale: enorm(A.n) * enorm(B.n) * enorm(C.n) });
    }
  }
  out.sameClassCrossings = same; out.pairs = pairs;
  return out;
}
