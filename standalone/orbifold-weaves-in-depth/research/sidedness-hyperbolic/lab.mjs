// lab.mjs — the sound test of the sidedness formula eps_alt = det * kappa on the Fenchel–Nielsen page's own bands.
//
// Everything is computed from standalone/fenchel-nielsen/src unchanged (weave.js, model.js, tree.js, hyp.js,
// weaving.js): this file only reads what those modules give. It grew out of recipe/weavelab.mjs and dbg2.mjs (copies
// beside this file), whose test it replaces by one that is sound:
//
//   * a motion g is tested only where the list of lines is COMPLETE: kappa(g) is read at a point x chosen so that x
//     and g x both lie within R - DELTA of the picture's middle (every line that parts them passes through the
//     segment between them, which stays in that disc; the list holds every line that meets the disc of radius R);
//   * before anything is read off g, g is checked to be a symmetry of the listed family: every listed line whose
//     image passes within R - DELTA of the middle must be a listed line again;
//   * a crossing is matched to its image BY POSITION AND BY LINE: the image point must be a listed crossing, and its
//     two lines must be the images of the two lines;
//   * scenes with coincident crossings (three or more lines through one point) are detected first and reported;
//     no interlacing is read at such a point, and the family is not tested as it stands (see subfamily).
//
// Conventions: the hyperboloid x0^2 + x1^2 - x2^2 = -1, <u, v> = u0 v0 + u1 v1 - u2 v2 (hyp.js); a line is its unit
// spacelike normal n; the picture's middle is (0, 0, 1); the distance of the line n from the middle is asinh |n2|.

import path from 'node:path';
import fs from 'node:fs';

// the repo: AGF_REPO, or the one this file sits in, four folders up
// (copy in orbifold-weaves-in-depth/research: was AGF_REPO, or its place on this Mac, or its place on the mini)
const REPO = [process.env.AGF_REPO, path.resolve(import.meta.dirname, '../../../..')].find((d) => d && fs.existsSync(path.join(d, 'standalone/fenchel-nielsen/src/weave.js')));
if (!REPO) throw new Error('the repo is not found: set AGF_REPO');
const FN = path.join(REPO, 'standalone/fenchel-nielsen/src');
const { weave, linesOf, bandOf, kindOf, crossingsOf, motionOf } = await import(path.join(FN, 'weave.js'));
const { makeModel, parseSignature, decode, encode, featuresOf, cutsOf, piecesOf, doCut, setLen, setTw, refresh, recentre, sigText, canCutM, LETTERS, orderText } = await import(path.join(FN, 'model.js'));
const { tilesNear, coshGap } = await import(path.join(FN, 'tree.js'));
const { mdot, mcross, mul, inv, apply, det, reflect, unitPt, unitLn, halfTurn, matDiff, turnAbout, frameAt, tx, dist, I3 } = await import(path.join(FN, 'hyp.js'));
const { partOf } = await import(path.join(FN, 'weaving.js'));

export { weave, linesOf, bandOf, kindOf, crossingsOf, motionOf, makeModel, decode, encode, featuresOf, cutsOf, piecesOf, sigText, tilesNear, mdot, mcross, mul, inv, apply, det, reflect, unitPt, unitLn, halfTurn, matDiff, turnAbout, frameAt, tx, dist, I3, partOf, REPO };

export const side = (n, v) => n[0] * v[0] + n[1] * v[1] - n[2] * v[2];
export const MID = [0, 0, 1];
const FLIP = [1, 0, 0, 0, -1, 0, 0, 0, 1];
const TAU = 2 * Math.PI;

// ---------------------------------------------------------------------------------------------------------------
// the surface and its state

/** A model from a signature ('3333', 'o33', '23**') or from an address ('k=3333&p=...'). */
export function modelOf(sig) {
  if (/=/.test(sig)) { const m = decode(sig); if (!m) throw new Error('not an address: ' + sig); return m; }
  const p = parseSignature(sig);
  if (p.error !== undefined) throw new Error(sig + ': ' + p.error);
  return makeModel(p);
}

/**
 * The state of a surface: seed 0, the DEFAULT state (as the page opens on the bare signature); seed 1, 2, 3 ..., a
 * GENERIC state made as recipe/dbg2.mjs makes it (the same generator, so seed 1 is the scouting run's state): the
 * surface is cut into pairs of pants (Cut on two ends of any piece with four ends or more, until none is left), then
 * every cut of the state, shown or hidden, gets its Length times a factor in 0.75 .. 1.25 (held to 1 .. 4.2) and,
 * unless it is a mirror, a Twist in -0.35 .. 0.35 turns. The arcs inside a crown's collar are left as they are (the
 * page has no slider for them). The picture is then centred as the page's Centre button does.
 */
export function stateOf(sig, seed = 0) {
  const m = modelOf(sig);
  if (m.kind !== 'H') throw new Error(sig + ': flat (not this file)');
  const cutsMade = [];
  if (seed) {
    let s = (seed * 2654435761) % 4294967296;
    const rnd = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
    for (let round = 0; round < 12; round++) {
      const open = piecesOf(m).find((p) => p.ends.length >= 4);
      if (!open) break;
      let done = false;
      for (let a = 0; a < open.ends.length && !done; a++) for (let b = a + 1; b < open.ends.length && !done; b++) {
        try { if (!canCutM(m, open.ends[a], open.ends[b]).ok) continue; const r = doCut(m, open.ends[a], open.ends[b]); cutsMade.push(r.id); done = true; } catch { /* try the next pair */ }
      }
      if (!done) break;
    }
    for (const [id, cut] of Object.entries(m.st.cuts)) {
      if (cut.arc !== undefined) continue;
      setLen(m, id, Math.min(4.2, Math.max(1, cut.len * (1 + (rnd() - 0.5) * 0.5))), true);
      if (cut.mir === undefined) setTw(m, id, (rnd() - 0.5) * 0.7, true);
    }
    refresh(m);
  }
  recentre(m);
  return m;
}

/** The weave as the page makes it: the simple classes; where there is none (three features), the loose rule. */
export function weaveOf(m) {
  let W = weave(m, null, { W0: 0.055 }), loose = false;
  if (!(W.lmin > 0)) { const all = weave(m, null, { W0: 0.055, simple: false, CUT: 1.4, FADE0: 1.15 }); if (all.lmin > 0) { W = all; loose = true; } }
  return { W, loose };
}

// ---------------------------------------------------------------------------------------------------------------
// looking things up: points by where they lie, lines by their normals

/** Points of the plane, found again within a hyperbolic distance tol (1e-3 at most). */
export class PointIndex {
  constructor(cell = 2e-3) { this.map = new Map(); this.cell = cell; this.pts = []; }
  _xy(p) { const k = 1 / (1 + p[2]); return [p[0] * k, p[1] * k]; }
  add(p, id) {
    const [x, y] = this._xy(p), ix = Math.floor(x / this.cell), iy = Math.floor(y / this.cell), key = (ix + 4096) * 16384 + (iy + 4096);
    const at = this.pts.length;
    this.pts.push({ p, id });
    const c = this.map.get(key);
    if (c) c.push(at); else this.map.set(key, [at]);
  }
  /** Every stored point within tol of p: [{ p, id, d }], nearest first. */
  near(p, tol = 1e-6) {
    const [x, y] = this._xy(p), ix = Math.floor(x / this.cell), iy = Math.floor(y / this.cell), out = [];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const c = this.map.get((ix + a + 4096) * 16384 + (iy + b + 4096));
      if (!c) continue;
      for (const at of c) { const q = this.pts[at], d = dist(p, q.p); if (d <= tol) out.push({ p: q.p, id: q.id, d }); }
    }
    return out.sort((u, v) => u.d - v.d);
  }
}

const canon = (n) => { const s = n[2] < 0 ? -1 : 1; return [s * n[0], s * n[1], s * n[2]]; };
/** Two lines are one if their normals agree, either way round, to tol times the normal's size. */
export const sameLine = (a, b, tol = 1e-7) => { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < 0 ? -1 : 1, w = tol * (1 + Math.abs(a[0]) + Math.abs(a[1])); return Math.abs(a[0] - s * b[0]) < w && Math.abs(a[1] - s * b[1]) < w && Math.abs(a[2] - s * b[2]) < w; };
/** Lines, found again by their normals (either way round). */
export class LineIndex {
  constructor(tol = 1e-7) { this.map = new Map(); this.tol = tol; this.list = []; }
  _cells(n, spread) {
    const out = [];
    for (const sg of Math.abs(n[2]) < 1e-5 ? [1, -1] : [1]) {
      const c = canon(n).map((v) => v * sg), w = 1 + Math.abs(c[0]) + Math.abs(c[1]), Q = 512, fx = (c[0] / w) * Q, fy = (c[1] / w) * Q, ix = Math.floor(fx), iy = Math.floor(fy);
      if (!spread) { out.push((ix + 1024) * 4096 + (iy + 1024)); continue; }
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) out.push((ix + a + 1024) * 4096 + (iy + b + 1024));
    }
    return out;
  }
  add(n, id) { const at = this.list.length; this.list.push({ n, id }); for (const key of this._cells(n, false)) { const c = this.map.get(key); if (c) c.push(at); else this.map.set(key, [at]); } }
  /** The id of the stored line that n is, or -1. */
  find(n) {
    for (const key of this._cells(n, true)) { const c = this.map.get(key); if (!c) continue; for (const at of c) if (sameLine(this.list[at].n, n, this.tol)) return this.list[at].id; }
    return -1;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// the picture: tiles, lines, the features in sight

/**
 * The picture of a surface out to R: the tiles that meet the disc of radius R + 0.5, the lines of every class in
 * sight that pass within R of the middle (complete: weave.js linesOf), the copies of the cone points and corners,
 * the mirror lines, the lines of the cuts. `kind` of a tile: weave.js kindOf (the group carries a tile onto every
 * tile of its kind, and onto no other).
 */
export function pictureOf(m, R) {
  const { W, loose } = weaveOf(m), geo = m.geo, st = m.st;
  const tiles = tilesNear(geo, R + 0.5);
  if (tiles.length >= 60000) throw new Error('too many tiles');
  const top = st.pants.map((pp) => !!pp[1].twin), both = st.pants.map((pp, y) => !top[y] && pp.some((e) => e.k !== undefined));
  for (const t of tiles) { t.kind = kindOf(m, t.y, t.par); t.c = [t.Mc[2], t.Mc[5], t.Mc[8]]; }
  const lines = W.lmin > 0 ? linesOf(m, W, tiles, R) : [];
  if (lines.capped) throw new Error('linesOf: capped');
  // the features in sight
  const cones = [], coneIdx = new PointIndex(), mirrors = [], mirIdx = new LineIndex(), cutLines = [], cutIdx = new LineIndex();
  const zmax = Math.cosh(R + 0.5);
  const tagUp = new Map();
  const tagFind = (a) => { if (!tagUp.has(a)) tagUp.set(a, a); let r = a; while (tagUp.get(r) !== r) r = tagUp.get(r); tagUp.set(a, r); return r; };
  const tagJoin = (a, b) => { a = tagFind(a); b = tagFind(b); if (a !== b) tagUp.set(a < b ? b : a, a < b ? a : b); };
  for (const t of tiles) {
    const hc = geo.hc[t.y], pp = st.pants[t.y];
    for (let i = 0; i < 3; i++) {
      const e = pp[i], h = hc.end[i];
      if (h.kind === 'cone') {
        const p = unitPt(apply(t.Mc, h.P));
        if (p[2] > zmax || coneIdx.near(p, 1e-6).length) continue;
        const info = e.f !== undefined ? { f: e.f, order: st.orders[e.f], name: LETTERS[e.f] + orderText(st.orders[e.f]) } : { corner: e.k, order: st.corners[e.k], name: 'corner' + e.k + '(' + orderText(st.corners[e.k]) + ')' };
        coneIdx.add(p, cones.length); cones.push({ p, ...info });
      } else if (h.kind === 'cuff' && e.c !== undefined && !e.twin) {
        const n = apply(t.Mc, h.n), cut = st.cuts[e.c];
        if (Math.abs(n[2]) > Math.sinh(R + 0.5)) continue;
        if (cutIdx.find(n) < 0) { cutIdx.add(n, cutLines.length); cutLines.push({ n, cut: Number(e.c), what: cut.o !== undefined ? 'waist' : cut.open ? 'funnel' : cut.mir !== undefined ? 'mirror' : cut.crown !== undefined ? 'neck' : cut.arc !== undefined ? 'arc' : 'cut', o: cut.o, len: cut.len }); }
        if (cut.mir !== undefined && !cut.open && mirIdx.find(n) < 0) { mirIdx.add(n, mirrors.length); mirrors.push({ n, what: 'mirror', mir: cut.mir, cut: Number(e.c), name: 'mirror ' + cut.mir }); }
      }
    }
    // (a crown's collar: the seams of its pants are mirror lines, and its top pair of pants has one through its middle)
    // Each such line is tagged by the kind of its tile and which seam it is: the group carries a tile onto the tiles
    // of its kind, seam onto seam, so one tag is one sort of line under the group; a line found from two tags joins them.
    const extra = [];
    if (both[t.y]) for (let k = 0; k < 3; k++) extra.push([apply(geo.Ci[t.y], geo.hex[t.y].w[k]), t.kind + ':w' + k]);
    if (top[t.y]) extra.push([apply(geo.Ci[t.y], [1, 0, 0]), t.kind + ':flip']);
    for (const [w, tag] of extra) {
      const n = apply(t.Mc, w);
      if (Math.abs(n[2]) > Math.sinh(R + 0.5)) continue;
      const j = mirIdx.find(n);
      if (j < 0) { mirIdx.add(n, mirrors.length); mirrors.push({ n, what: 'crown', name: 'crown side', tag }); tagFind(tag); }
      else if (mirrors[j].tag) tagJoin(mirrors[j].tag, tag);
    }
  }
  for (const mr of mirrors) if (mr.tag) mr.sort = tagFind(mr.tag);
  return { m, W, loose, R, tiles, lines, top, both, cones, coneIdx, mirrors, mirIdx, cutLines, cutIdx };
}

// ---------------------------------------------------------------------------------------------------------------
// crossings and vertices

/** Every crossing of two of the lines within Rx of the middle: { i, j, p, ang } (p on the hyperboloid; ang the angle, 0 .. pi/2). */
export function crossings(lines, Rx) {
  const out = [], zmax = Math.cosh(Rx);
  for (let i = 0; i < lines.length; i++) {
    const a = lines[i].n;
    for (let j = i + 1; j < lines.length; j++) {
      const b = lines[j].n, c = a[0] * b[0] + a[1] * b[1] - a[2] * b[2];
      if (!(Math.abs(c) < 1 - 1e-12)) continue;
      const q = mcross(a, b), s = q[2] * q[2] - q[0] * q[0] - q[1] * q[1];
      if (!(s > 0)) continue;
      const k = (q[2] < 0 ? -1 : 1) / Math.sqrt(s), p = [q[0] * k, q[1] * k, q[2] * k];
      if (p[2] <= zmax) out.push({ i, j, p, ang: Math.acos(Math.min(1, Math.abs(c))) });
    }
  }
  return out;
}

/**
 * The vertices of the arrangement: crossings that share a point (within tol) are one vertex.
 *   -> { V: [{ p, xs: [crossing index], lines: [line index] }], idx (PointIndex of the vertices), gap: the least
 *        distance found between two different vertices that are nearer than 1e-3 (Infinity if none) }
 * A vertex with more than two lines is a COINCIDENCE: the family is not in general position there.
 */
export function verticesOf(X, tol = 1e-6) {
  const V = [], idx = new PointIndex();
  let gap = Infinity;
  X.forEach((x, q) => {
    const hits = idx.near(x.p, 1e-3);
    if (hits.length && hits[0].d <= tol) { const v = V[hits[0].id]; v.xs.push(q); x.v = hits[0].id; if (!v.lines.includes(x.i)) v.lines.push(x.i); if (!v.lines.includes(x.j)) v.lines.push(x.j); for (const h of hits) if (h.d > tol && h.d < gap) gap = h.d; return; }
    for (const h of hits) if (h.d < gap) gap = h.d;
    x.v = V.length; idx.add(x.p, V.length); V.push({ p: x.p, xs: [q], lines: [x.i, x.j] });
  });
  return { V, idx, gap };
}

/** A point a little off the middle that lies on no line (and not within 1e-6 of one). */
export function basePoint(lines) {
  for (const [d, a] of [[0.0137, 0.7], [0.0211, 2.9], [0.0173, 4.6], [0.0291, 1.9], [0.0071, 5.3], [0.0333, 3.7], [0.041, 0.2]]) {
    const b = [Math.sinh(d) * Math.cos(a), Math.sinh(d) * Math.sin(a), Math.cosh(d)];
    if (lines.every((l) => Math.abs(side(l.n, b)) > 1e-6)) return b;
  }
  throw new Error('no base point');
}

/**
 * The alternating interlacing by the checkerboard rule (as recipe/weavelab.mjs alternate, with the parity counted
 * only where it is defined). The faces of the arrangement are coloured by whether an even or an odd number of lines
 * part them from the base point o; at a crossing the line on top is the one that turns counterclockwise onto the
 * other through the faces of colour 0. Sets x.over (the index of the line on top) and x.N. A crossing through which
 * a third line passes gets x.over = -1 (no rule there); returns how many such there are.
 */
export function interlace(lines, X, o) {
  const so = lines.map((l) => side(l.n, o) > 0);
  let undef = 0;
  for (const x of X) {
    const a = lines[x.i].n, b = lines[x.j].n, p = x.p, tiny = 1e-7 * p[2];
    let N = 0, third = false;
    for (let k = 0; k < lines.length; k++) {
      if (k === x.i || k === x.j) continue;
      const s = side(lines[k].n, p);
      if (Math.abs(s) < tiny) { third = true; break; }
      if ((s > 0) !== so[k]) N ^= 1;
    }
    if (third) { x.over = -1; x.N = -1; undef++; continue; }
    const ta = mcross(a, p), tb = mcross(b, p);
    // the rays from the crossing that bound the sector on o's side of both lines
    const sa = Math.sign(mdot(b, ta)) * (so[x.j] ? 1 : -1), sb = Math.sign(mdot(a, tb)) * (so[x.i] ? 1 : -1);
    const ra = ta.map((v) => v * sa), rb = tb.map((v) => v * sb);
    // (ra, rb, p) positively oriented: ra turns counterclockwise onto rb through that sector
    const o3 = ra[0] * (rb[1] * p[2] - rb[2] * p[1]) - ra[1] * (rb[0] * p[2] - rb[2] * p[0]) + ra[2] * (rb[0] * p[1] - rb[1] * p[0]);
    x.N = N;
    x.over = (o3 > 0) !== (N === 1) ? x.i : x.j;
  }
  return undef;
}

const footOf = (n) => unitPt([n[2] * n[0], n[2] * n[1], 1 + n[2] * n[2]]);
/**
 * Along each line its crossings in order: how many neighbours along a line are both over or both under (0 for an
 * alternating interlacing), out of how many. Every crossing within Rx is listed, and the part of a line within Rx
 * is one stretch, so neighbours in the list are neighbours on the line.
 */
export function alternationDefects(lines, X) {
  const by = lines.map(() => []);
  for (const x of X) { by[x.i].push(x); by[x.j].push(x); }
  let bad = 0, pairs = 0, same = 0;
  by.forEach((list, i) => {
    if (list.length < 2) return;
    const n = lines[i].n, f = footOf(n), T = mcross(n, f);
    const pos = (x) => Math.atanh(mdot(T, x.p) / -mdot(f, x.p));
    for (const x of list) x._s = pos(x);
    list.sort((u, v) => u._s - v._s);
    for (let q = 1; q < list.length; q++) {
      if (list[q]._s - list[q - 1]._s < 1e-6) { same++; continue; }       // (one point: a coincidence, not a neighbour)
      if (list[q].over < 0 || list[q - 1].over < 0) continue;
      pairs++;
      if ((list[q].over === i) === (list[q - 1].over === i)) bad++;
    }
  });
  return { bad, pairs, same };
}

// ---------------------------------------------------------------------------------------------------------------
// a family of classes, ready to be tested

export const DELTA = 0.15;

/**
 * The family of the classes ks (indices into W.classes; null: all in sight) in the picture P: its lines, its
 * crossings within Rx = R - DELTA, its vertices, and (where it is in general position) the alternating interlacing.
 */
export function familyOf(P, ks = null) {
  const keep = ks ? new Set(ks) : null, lines = keep ? P.lines.filter((l) => keep.has(l.k)) : P.lines.slice();
  const R = P.R, Rx = R - DELTA, lidx = new LineIndex();
  lines.forEach((l, i) => lidx.add(l.n, i));
  // (one line listed twice, under two classes, would be a fault of the list)
  let twice = 0;
  { const seen = new LineIndex(); lines.forEach((l, i) => { if (seen.find(l.n) >= 0) twice++; else seen.add(l.n, i); }); }
  const X = crossings(lines, Rx), { V, idx: vidx, gap } = verticesOf(X);
  const multi = V.filter((v) => v.lines.length > 2);
  const F = { P, ks: ks ? ks.slice() : [...new Set(lines.map((l) => l.k))].sort((a, b) => a - b), lines, lidx, R, Rx, X, V, vidx, gap, twice, multi, gp: multi.length === 0 && twice === 0 };
  if (lines.length) { F.o = basePoint(lines); F.undef = interlace(lines, X, F.o); F.defects = alternationDefects(lines, X); }
  return F;
}

// ---------------------------------------------------------------------------------------------------------------
// motions: what kind each is

/**
 * What a motion of the plane is: { type: 'identity' | 'rotation' | 'parabolic' | 'translation' | 'reflection' |
 * 'glide', det, and: a rotation's centre c, angle and order (2 pi / angle, rounded; turn: angle * order / 2 pi);
 * a translation's or glide's length len and axis n; a reflection's axis n; d: how far it moves the middle }.
 */
export function classify(g) {
  const dt = det(g) < 0 ? -1 : 1, tr = g[0] + g[4] + g[8], d = Math.acosh(Math.max(1, g[8]));
  if (dt > 0) {
    if (matDiff(g, I3) < 1e-8) return { type: 'identity', det: 1, d };
    if (tr < 3 - 1e-7) {
      const ang = Math.acos(Math.max(-1, Math.min(1, (tr - 1) / 2))), co = Math.cos(ang), gi = inv(g);
      // (g + g^-1 - 2 cos(angle) is 2 - 2 cos(angle) on the centre and 0 across it)
      let best = null, norm = 0;
      for (const u of [[0, 0, 1], [1, 0, 1.5], [0, 1, 1.5]]) { const a = apply(g, u), b = apply(gi, u), v = [a[0] + b[0] - 2 * co * u[0], a[1] + b[1] - 2 * co * u[1], a[2] + b[2] - 2 * co * u[2]], q = v[2] * v[2] - v[0] * v[0] - v[1] * v[1]; if (q > norm) { norm = q; best = v; } }
      const c = unitPt(best), order = Math.round(TAU / ang);
      return { type: 'rotation', det: 1, c, ang, order: Math.abs(TAU / ang - order) < 1e-5 ? order : TAU / ang, d };
    }
    if (tr < 3 + 1e-7) return { type: 'parabolic', det: 1, d };
    const len = Math.acosh((tr - 1) / 2), k = 1 / (2 * Math.sinh(len));
    const n = unitLn([-(g[5] + g[7]) * k, (g[2] + g[6]) * k, (g[3] - g[1]) * k]);
    return { type: 'translation', det: 1, len, n, d };
  }
  // (a mirror: I - 2 n n^T J; (g - I) u = -2 n <n, u>)
  const ch = (tr + 1) / 2;
  if (ch < 1 + 1e-9) {
    let best = null, norm = 0;
    for (const u of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) { const a = apply(g, u), v = [a[0] - u[0], a[1] - u[1], a[2] - u[2]], q = v[0] * v[0] + v[1] * v[1] - v[2] * v[2]; if (q > norm) { norm = q; best = v; } }
    return { type: 'reflection', det: -1, n: unitLn(best), d };
  }
  const len = Math.acosh(ch), h = mul(g, g), k = 1 / (2 * Math.sinh(2 * len));
  const n = unitLn([-(h[5] + h[7]) * k, (h[2] + h[6]) * k, (h[3] - h[1]) * k]);
  return { type: 'glide', det: -1, len, n, d };
}

/** The translation by len along the line n (towards mcross(n, foot)). */
export function slideAlong(n, len) { const p = footOf(n), F = frameAt(p, mcross(n, p)); return mul(mul(F, tx(len)), inv(F)); }

// ---------------------------------------------------------------------------------------------------------------
// the group in the picture

/**
 * The group's own motions near the middle.
 *   D: one tile of each kind, the nearest to the middle (their union is carried over the whole plane by the group).
 *   gens: for every tile T of D and every tile B next to T (tree.js geo.nb), the motion that carries D's tile of
 *     B's kind onto B; and for a tile with a mirror through its middle (a collar's top pair of pants), that mirror.
 *     THESE GENERATE THE GROUP: let H be the group they generate; the tiles of H D are closed under "next to"
 *     (B next to h T is h (B' next to T) = h g T1), every tile is reached from D by such steps, so H D is all the
 *     tiles; and g T = h T for T in D means h^-1 g keeps T, the identity or T's own mirror.
 *   inG(h): is the motion h in the group? (It carries D's first tile onto a tile of its kind, as that tile stands.)
 */
export function groupOf(P) {
  const { m, tiles, top } = P, geo = m.geo;
  const D = new Map();
  for (const t of tiles) {
    const z = coshGap(geo.hc[t.y], t.Mc), cur = D.get(t.kind);
    if (!cur || z < cur.z - 1e-12 || (Math.abs(z - cur.z) <= 1e-12 && t.c[2] < cur.t.c[2] - 1e-12)) D.set(t.kind, { t, z });
  }
  for (const [k, v] of D) D.set(k, v.t);
  const flipOf = (y) => reflect(apply(geo.Ci[y], [1, 0, 0]));
  const gens = [];
  for (const T of D.values()) {
    for (const r of geo.nb[T.y][T.par]) {
      const Bm = mul(T.Mc, r.Mc), T1 = D.get(kindOf(m, r.y, r.par));
      if (!T1) throw new Error('a kind of tile with no tile in sight');
      const g = mul(Bm, inv(T1.Mc));
      if (matDiff(g, I3) > 1e-8) gens.push({ g, src: 'gen', via: r.via });
    }
    if (top[T.y]) gens.push({ g: mul(mul(T.Mc, flipOf(T.y)), inv(T.Mc)), src: 'gen', via: { flip: 1 } });
  }
  // membership: h is in the group exactly when it carries a tile onto a tile of its kind, as that tile stands (or
  // turned over in its own mirror, for a collar's top pair of pants). The tile asked is the one nearest the point half
  // way between the middle and where h brings the middle from, so that it and its image are both in the picture.
  const kIdx = new Map();
  tiles.forEach((t, q) => { let ix = kIdx.get(t.kind); if (!ix) kIdx.set(t.kind, ix = new PointIndex()); ix.add(unitPt(t.c), q); });
  const A0 = [...D.values()].sort((a, b) => a.c[2] - b.c[2])[0];
  const inG = (h) => {
    const far = apply(inv(h), MID), mid = unitPt([far[0], far[1], far[2] + 1]);
    let A = null, best = Infinity;
    for (const t of tiles) { const z = t.c[2] * mid[2] - t.c[0] * mid[0] - t.c[1] * mid[1]; if (z < best) { best = z; A = t; } }
    const M = mul(h, A.Mc), c = unitPt([M[2], M[5], M[8]]);
    if (c[2] > Math.cosh(P.R + 0.3)) return null;                          // (out of the picture: not known)
    for (const hit of kIdx.get(A.kind).near(c, 1e-5)) {
      const B = tiles[hit.id], tol = 1e-6 * (1 + Math.abs(M[8]));
      if (matDiff(M, B.Mc) < tol) return true;
      if (top[B.y] && matDiff(M, mul(B.Mc, flipOf(B.y))) < tol) return true;
    }
    return false;
  };
  return { D, gens, inG, A0 };
}

/** Motions of the group between tiles of one kind: D's tile of each kind onto every tile of that kind whose centre is within far of the middle, each motion once, the nearest first, `most` at most. */
export function bulkMotions(P, G, far, most = 1500) {
  const out = [], seen = new Set(), zf = Math.cosh(far);
  const tiles = P.tiles.filter((t) => t.c[2] <= zf).sort((a, b) => a.c[2] - b.c[2]);
  for (const B of tiles) {
    const A = G.D.get(B.kind);
    if (!A || A === B) continue;
    const g = mul(B.Mc, inv(A.Mc)), key = g.map((v) => Math.round(v * 1e5)).join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ g, src: 'bulk' });
    if (out.length >= most) break;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// the test

/**
 * How the motion g acts on the family F and on its alternating interlacing.
 *   sym: is g a symmetry of the listed lines? { kept, lost }: listed lines whose image passes within R - DELTA of
 *        the middle and is (kept) or is not (lost) a listed line of a class of the same length. lost must be 0.
 *   kappa: +1 / -1: whether an even or an odd number of the lines part x from g x, for a point x chosen so that both
 *        lie within R - DELTA of the middle; 0 if no such point (g moves the middle farther than 2 (R - DELTA)).
 *        kappa2: the same from a second point (they must agree; 0 if there is no second point).
 *   eps: +1 if at every crossing x tested the line on top is carried to the line on top at g x, -1 if at every one
 *        to the line underneath; 0 if none could be tested; NaN if they disagree. plus, minus: how many of each.
 *        A crossing is tested when it and its image both lie within Rx; the image must be a listed crossing at
 *        that point whose two lines are the images of the two lines (else `lost`, which must be 0).
 * Only read eps where F.gp (the family is in general position).
 */
export function actionOf(F, g) {
  const { lines, lidx, X, vidx, R, Rx } = F, shIn = Math.sinh(R - DELTA), zx = Math.cosh(Rx), W = F.P.W;
  // is it a symmetry of the lines?
  let kept = 0, lostL = 0;
  const img = new Int32Array(lines.length).fill(-2);
  for (let i = 0; i < lines.length; i++) {
    const n = apply(g, lines[i].n);
    if (Math.abs(n[2]) > shIn) continue;
    const j = lidx.find(n);
    img[i] = j;
    if (j >= 0 && Math.abs(W.classes[lines[j].k].len - W.classes[lines[i].k].len) < 1e-6 * (1 + W.classes[lines[i].k].len)) kept++; else lostL++;
  }
  // kappa, at two points
  const gi = inv(g), far = apply(gi, MID), mid = unitPt([far[0], far[1], far[2] + 1]);
  const kappaAt = (x) => {
    const gx = apply(g, x);
    if (x[2] > Math.cosh(R - DELTA) || gx[2] > Math.cosh(R - DELTA)) return 0;
    let par = 0;
    for (const l of lines) {
      const s = side(l.n, x), t = side(l.n, gx);
      if (Math.abs(s) < 1e-7 * x[2] || Math.abs(t) < 1e-7 * gx[2]) return 0;
      if ((s > 0) !== (t > 0)) par ^= 1;
    }
    return par ? -1 : 1;
  };
  // (points near the one half way between the middle and where g brings the middle from)
  const tries = [[0.0137, 0.7], [0.0211, 2.9], [0.0173, 4.6], [0.0291, 1.9], [0.0071, 5.3], [0.0333, 3.7]];
  const T = mul(frameAt(mid, Math.abs(mid[0]) + Math.abs(mid[1]) < 1e-12 ? [1, 0, 0] : unitLn([mid[2] * mid[0], mid[2] * mid[1], mid[0] * mid[0] + mid[1] * mid[1]])), I3);
  let kappa = 0, kappa2 = 0;
  for (const [dd, a] of tries) {
    const x = apply(T, [Math.sinh(dd) * Math.cos(a), Math.sinh(dd) * Math.sin(a), Math.cosh(dd)]), k = kappaAt(x);
    if (!k) continue;
    if (!kappa) kappa = k; else if (!kappa2) { kappa2 = k; break; }
  }
  // eps, crossing by crossing
  let plus = 0, minus = 0, lost = 0, tested = 0;
  if (F.gp) for (const x of X) {
    const gp = apply(g, x.p);
    if (gp[2] > zx) continue;
    tested++;
    const hits = vidx.near(gp, 1e-5);
    if (!hits.length) { lost++; continue; }
    const v = F.V[hits[0].id], y = X[v.xs[0]], ti = img[x.i] !== -2 ? img[x.i] : lidx.find(apply(g, lines[x.i].n)), tj = img[x.j] !== -2 ? img[x.j] : lidx.find(apply(g, lines[x.j].n));
    if (v.xs.length !== 1 || !((ti === y.i && tj === y.j) || (ti === y.j && tj === y.i))) { lost++; continue; }
    const topImg = x.over === x.i ? ti : tj;
    if (y.over === topImg) plus++; else minus++;
  }
  const eps = plus && minus ? NaN : plus ? 1 : minus ? -1 : 0;
  return { eps, plus, minus, lost, tested, det: det(g) < 0 ? -1 : 1, kappa, kappa2, sym: { kept, lost: lostL } };
}

/** For each class of the family: -1 if an odd number of ITS lines part x from g x (x as actionOf chooses it). { [k]: +1 | -1 }, or null if no point serves. */
export function kappaByClass(F, g) {
  const R = F.R, gi = inv(g), far = apply(gi, MID), mid = unitPt([far[0], far[1], far[2] + 1]);
  const T = frameAt(mid, Math.abs(mid[0]) + Math.abs(mid[1]) < 1e-12 ? [1, 0, 0] : unitLn([mid[2] * mid[0], mid[2] * mid[1], mid[0] * mid[0] + mid[1] * mid[1]]));
  for (const [dd, a] of [[0.0137, 0.7], [0.0211, 2.9], [0.0173, 4.6], [0.0291, 1.9], [0.0071, 5.3], [0.0333, 3.7]]) {
    const x = apply(T, [Math.sinh(dd) * Math.cos(a), Math.sinh(dd) * Math.sin(a), Math.cosh(dd)]), gx = apply(g, x);
    if (x[2] > Math.cosh(R - DELTA) || gx[2] > Math.cosh(R - DELTA)) continue;
    const par = {};
    let ok = true;
    for (const l of F.lines) {
      const s = side(l.n, x), t = side(l.n, gx);
      if (Math.abs(s) < 1e-7 * x[2] || Math.abs(t) < 1e-7 * gx[2]) { ok = false; break; }
      if ((s > 0) !== (t > 0)) par[l.k] = (par[l.k] || 0) ^ 1;
    }
    if (!ok) continue;
    const out = {};
    for (const k of F.ks) out[k] = par[k] ? -1 : 1;
    return out;
  }
  return null;
}

/** How many of the lines `ls` part x from g x, odd (-1) or even (+1): for a handle's waists, whether g runs through the handle. 0 if not known. */
export function parityAcross(P, ls, g) {
  const R = P.R, gi = inv(g), far = apply(gi, MID), mid = unitPt([far[0], far[1], far[2] + 1]);
  const T = frameAt(mid, Math.abs(mid[0]) + Math.abs(mid[1]) < 1e-12 ? [1, 0, 0] : unitLn([mid[2] * mid[0], mid[2] * mid[1], mid[0] * mid[0] + mid[1] * mid[1]]));
  for (const [dd, a] of [[0.0137, 0.7], [0.0211, 2.9], [0.0173, 4.6], [0.0291, 1.9], [0.0071, 5.3], [0.0333, 3.7]]) {
    const x = apply(T, [Math.sinh(dd) * Math.cos(a), Math.sinh(dd) * Math.sin(a), Math.cosh(dd)]), gx = apply(g, x);
    if (x[2] > Math.cosh(R + 0.3) || gx[2] > Math.cosh(R + 0.3)) return 0;
    let par = 0, ok = true;
    for (const l of ls) { const s = side(l.n, x), t = side(l.n, gx); if (Math.abs(s) < 1e-7 * x[2] || Math.abs(t) < 1e-7 * gx[2]) { ok = false; break; } if ((s > 0) !== (t > 0)) par ^= 1; }
    if (ok) return par ? -1 : 1;
  }
  return 0;
}
