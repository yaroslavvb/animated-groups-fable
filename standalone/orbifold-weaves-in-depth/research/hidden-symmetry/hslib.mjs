// hslib.mjs — hidden symmetry of the Fenchel–Nielsen page's weave, computed from the page's own modules (unchanged).
//
//   genericState(sig, seed)        the surface cut into pairs of pants, every Length and Twist drawn at random
//   sceneOf(m, { R, CUT })         its weave W, the tiles, the lines within R of the middle, the cone points' copies
//   symmetriesOf(S, opts)          EVERY isometry of the plane that carries the list of lines to itself (found from
//                                  flags: a crossing point, a line through it, a side), each tested on all lines
//   groupKeyOf / orbitsOf          which points are carried to which by the surface's own group (tile by tile)
//   hiddenCentres(S, sym, rho)     the centres of the half turns (and other turns) that are symmetries and not in the group
//   periodOf(S, li, ...)           the crossings met along one period of a line
//
// A scouting/verification library (Thu 3 Dec 2026). Nothing in the repo is written.

import path from 'node:path';
import { fileURLToPath } from 'node:url';

// (copy in orbifold-weaves-in-depth/research: the engine is read from the repo this file sits in, four folders up)
export const REPO = process.env.AGF_REPO || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const FN = path.join(REPO, 'standalone/fenchel-nielsen/src');
export const { weave, linesOf, bandOf, kindOf, crossingsOf, motionOf } = await import(path.join(FN, 'weave.js'));
export const { makeModel, parseSignature, decode, encode, piecesOf, doCut, setLen, setTw, refresh, featuresOf, cutsOf, sigText, shift, settle } = await import(path.join(FN, 'model.js'));
export const { tilesNear, locate, geometry } = await import(path.join(FN, 'tree.js'));
export const { mdot, mcross, mul, inv, apply, det, halfTurn, reflect, toDisc, fromDisc, unitPt, unitLn, turnAbout, frameAt, dist, tx, rot, toOrigin } = await import(path.join(FN, 'hyp.js'));
export const weaving = await import(path.join(FN, 'weaving.js'));

export const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const FLIPY = [1, 0, 0, 0, -1, 0, 0, 0, 1];
export const side = (n, v) => n[0] * v[0] + n[1] * v[1] - n[2] * v[2];
export const cosh2 = (u, v) => u[2] * v[2] - u[0] * v[0] - u[1] * v[1];        // cosh of the distance between two points
export const hdist = (u, v) => dist(u, v);

export function rng(seed) { let s = (seed * 2654435761) % 4294967296; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }

/** A model from a signature or from an address ('k=3333&p=...'). */
export function modelOf(sig) {
  if (/=/.test(sig)) { const m = decode(sig); if (!m) throw new Error('bad address ' + sig); return m; }
  const p = parseSignature(sig);
  if (p.error !== undefined) throw new Error(sig + ': ' + p.error);
  return makeModel(p);
}

/** Cut the surface into pairs of pants (the page's own Cut, first two ends of each open piece). */
export function cutAll(m) {
  for (let k = 0; k < 12; k++) { const open = piecesOf(m).find((p) => p.ends.length >= 4); if (!open) break; doCut(m, open.ends[0], open.ends[1]); }
  return m;
}

/**
 * A generic state: the surface cut into pants, every cut's Length drawn in [lo, hi] (as a factor of what it is, held
 * to the page's own range) and every Twist in [-tw, tw]. A mirror and a funnel's cuff have a Length and no Twist; the
 * arcs of a crown's collar are left alone.
 */
export function genericState(sig, seed = 1, { spread = 0.5, tw = 0.35, lenLo = 1, lenHi = 4.2 } = {}) {
  const m = cutAll(modelOf(sig)), rnd = rng(seed);
  if (m.kind !== 'H') return m;
  for (const [id, cut] of Object.entries(m.st.cuts)) {
    if (cut.arc !== undefined) continue;
    setLen(m, id, Math.min(lenHi, Math.max(lenLo, cut.len * (1 + (rnd() - 0.5) * spread))), true);
    if (cut.mir === undefined) setTw(m, id, (rnd() - 0.5) * 2 * tw, true);
  }
  refresh(m);
  return m;
}

/** The copies of the point features within R of the middle: cone points { f, p, order }, cusps { f, X, order: Infinity } (X: the ideal point, scaled to X[2] = 1). */
export function conesOf(m, tiles, R) {
  const { st, geo } = m, out = [], zmax = Math.cosh(R), seen = [];
  for (const t of tiles) {
    const pp = st.pants[t.y], H = geo.hex[t.y];
    for (let i = 0; i < 3; i++) {
      const e = pp[i];
      if (e.f === undefined) continue;
      if (H.end[i].kind === 'cusp') {
        const X = apply(t.M, H.end[i].X), u = [X[0] / X[2], X[1] / X[2], 1];
        if (!seen.some((q) => q.f === e.f && q.X && Math.abs(q.X[0] - u[0]) + Math.abs(q.X[1] - u[1]) < 1e-7)) { const o = { f: e.f, X: u, order: Infinity }; seen.push(o); out.push(o); }
        continue;
      }
      const p = apply(t.M, H.end[i].P);
      if (p[2] > zmax) continue;
      if (seen.some((q) => q.f === e.f && q.p && cosh2(q.p, p) < 1 + 1e-12 * p[2] * p[2] + 1e-13)) continue;
      const o = { f: e.f, p, order: st.orders[e.f] };
      seen.push(o); out.push(o);
    }
  }
  return out;
}

/**
 * The surface's weave and what is in the picture. CUT: how long a class may be, in units of the shortest (the page: 1.9).
 * With `wide` the bands do not narrow (every class kept is "in sight").
 */
export function sceneOf(m, { R = 3.4, CUT = 1.9, W0 = 0.055, wide = false, LMAX, simple = true, tilesR, maxTiles } = {}) {
  if (m.kind !== 'H') throw new Error('flat: use the flat recipe');
  const opts = { W0, CUT, simple };
  if (wide) opts.FADE0 = CUT - 1e-6;
  if (LMAX) opts.LMAX = LMAX;
  if (maxTiles) opts.maxTiles = maxTiles;
  let W = weave(m, null, opts), loose = false;
  if (!(W.lmin > 0) && simple) { W = weave(m, null, { ...opts, simple: false, CUT: Math.min(CUT, 1.4), FADE0: 1.15 }); loose = true; }
  const tiles = tilesNear(m.geo, tilesR || R + 0.5);
  const lines = linesOf(m, W, tiles, R).filter((l) => bandOf(W, l.k).half > 0);
  return { m, W, tiles, lines, R, loose, cones: conesOf(m, tiles, R) };
}

/** The same classes (W's words) read again for the model's present numbers, all of them in sight whatever their lengths. */
export function followOf(m, W, { R = 3.4, keep = null } = {}) {
  const prev = { ...W, classes: keep ? keep.map((k) => W.classes[k]) : W.classes, opt: { ...W.opt, CUT: 60, FADE0: 59, LMAX: 1e9 }, hold: undefined, capped: null };
  const W2 = weave(m, prev);
  const tiles = tilesNear(m.geo, R + 0.5);
  const lines = linesOf(m, W2, tiles, R);
  return { m, W: W2, tiles, lines, R, cones: conesOf(m, tiles, R) };
}

// ---------------------------------------------------------------------------------------------------------------
// lines, looked up by their normals

export class LineIndex {
  constructor(lines, eps = 2e-7) {
    this.lines = lines; this.eps = eps; this.map = new Map();
    lines.forEach((l, i) => {
      const n = l.n, s = n[2] < 0 ? -1 : 1;
      this.put(s * n[0], s * n[1], s * n[2], i);
      if (Math.abs(n[2]) < 1e-5) this.put(-s * n[0], -s * n[1], -s * n[2], i);
    });
  }
  static key(ix, iy) { return (ix + 8192) * 16384 + (iy + 8192); }
  put(a, b, c, i) { const w = 1 + Math.abs(a) + Math.abs(b), k = LineIndex.key(Math.floor((a / w) * 2048), Math.floor((b / w) * 2048)), cell = this.map.get(k); if (cell) cell.push(a, b, c, i); else this.map.set(k, [a, b, c, i]); }
  /** The index of the listed line with the normal n (either way round), or -1. */
  find(n) {
    const s = n[2] < 0 ? -1 : 1, a = s * n[0], b = s * n[1], c = s * n[2], w = 1 + Math.abs(a) + Math.abs(b), tol = this.eps * w, fx = (a / w) * 2048, fy = (b / w) * 2048, ix = Math.floor(fx), iy = Math.floor(fy);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const cell = this.map.get(LineIndex.key(ix + dx, iy + dy));
      if (!cell) continue;
      for (let q = 0; q < cell.length; q += 4) if (Math.abs(cell[q] - a) < tol && Math.abs(cell[q + 1] - b) < tol && Math.abs(cell[q + 2] - c) < tol) return cell[q + 3];
    }
    return -1;
  }
}

/** Where two crossing lines meet (null if they do not cross). */
export function crossPoint(a, b) {
  const c = mdot(a, b);
  if (!(Math.abs(c) < 1 - 1e-10)) return null;
  const q = mcross(a, b), s = q[2] * q[2] - q[0] * q[0] - q[1] * q[1];
  if (!(s > 0)) return null;
  const k = (q[2] < 0 ? -1 : 1) / Math.sqrt(s);
  return [q[0] * k, q[1] * k, q[2] * k];
}

/** Every crossing of two lines within Rx of the middle: { i, j, p, angle }. */
export function crossings(lines, Rx) {
  const out = [], zmax = Math.cosh(Rx), sh = Math.sinh(Rx) * (1 + 1e-9) + 1e-9, near = [];
  // (only a line that comes within Rx of the middle can hold a crossing there)
  for (let i = 0; i < lines.length; i++) if (Math.abs(lines[i].n[2]) <= sh) near.push(i);
  for (let a = 0; a < near.length; a++) for (let b = a + 1; b < near.length; b++) {
    const i = near[a], j = near[b], p = crossPoint(lines[i].n, lines[j].n);
    if (p && p[2] <= zmax) out.push({ i, j, p, angle: Math.acos(Math.min(1, Math.abs(mdot(lines[i].n, lines[j].n)))) });
  }
  return out;
}

/** Points gathered into places: each place { p, members: [index] } holds the points within tol (a distance) of its first. */
export function gather(points, tol = 1e-6) {
  const places = [], map = new Map(), Q = 4096;
  const cellOf = (p) => { const k = 1 / (1 + p[2]); return [Math.floor(p[0] * k * Q), Math.floor(p[1] * k * Q)]; };
  points.forEach((p, idx) => {
    const [cx, cy] = cellOf(p);
    let hit = -1;
    for (let dx = -1; dx <= 1 && hit < 0; dx++) for (let dy = -1; dy <= 1 && hit < 0; dy++) {
      const cell = map.get((cx + dx) * 100003 + (cy + dy));
      if (!cell) continue;
      for (const q of cell) if (hdist(places[q].p, p) < tol) { hit = q; break; }
    }
    if (hit < 0) { hit = places.length; places.push({ p, members: [] }); const key = cx * 100003 + cy; const cell = map.get(key); if (cell) cell.push(hit); else map.set(key, [hit]); }
    places[hit].members.push(idx);
  });
  return places;
}

/** The places where lines cross, each with the lines through it: [{ p, lines: [index], classes: [k] }] (mult = lines.length). */
export function crossingPlaces(lines, X, tol = 1e-6) {
  const places = gather(X.map((x) => x.p), tol);
  return places.map((pl) => {
    const set = new Set();
    for (const q of pl.members) { set.add(X[q].i); set.add(X[q].j); }
    const ls = [...set].sort((a, b) => a - b);
    return { p: pl.p, lines: ls, classes: [...new Set(ls.map((i) => lines[i].k))].sort((a, b) => a - b), pairs: pl.members.length };
  });
}

// ---------------------------------------------------------------------------------------------------------------
// isometries: what kind, and its centre or axis

/** { kind: 'id' | 'turn' | 'slide' | 'para' | 'mirror' | 'glide', angle, centre | n, len } of a motion of the hyperboloid. */
export function describe(g) {
  const d = det(g), tr = g[0] + g[4] + g[8];
  if (d > 0) {
    if (Math.abs(tr - 3) < 1e-9) { let off = 0; for (let i = 0; i < 9; i++) off = Math.max(off, Math.abs(g[i] - I3[i])); return off < 1e-7 ? { kind: 'id' } : { kind: 'para' }; }
    if (tr < 3 - 1e-9) {
      const cs = (tr - 1) / 2, gi = inv(g), S = (i) => (g[i] + gi[i]) / 2;
      // (g + g^-1) / 2 = cos I - (1 - cos) p p^T J: the last column is cos e3 + (1 - cos) p3 p
      const k = 1 / (1 - cs), c2 = (S(8) - cs) * k, p2 = Math.sqrt(Math.max(c2, 1e-300)), p = [(S(2) * k) / p2, (S(5) * k) / p2, p2];
      // (a half turn is told by its trace, -1, to 1e-9: the arc cosine there turns an error of 1e-12 into 1.4e-6)
      return { kind: 'turn', angle: cs < -1 + 5e-10 ? Math.PI : Math.acos(Math.max(-1, Math.min(1, cs))), centre: unitPt(p) };
    }
    if (Math.abs(tr - 3) < 1e-7) return { kind: 'para' };
    return { kind: 'slide', len: Math.acosh((tr - 1) / 2) };
  }
  // turning the plane over: tr = 2 cosh(len) - 1
  const ch = (tr + 1) / 2;
  if (ch < 1 + 1e-9) {
    // a mirror: g = I - 2 n n^T J; the last column is e3 + 2 n3 n
    const n2sq = (g[8] - 1) / 2;
    if (n2sq > 1e-12) { const n2 = Math.sqrt(n2sq); return { kind: 'mirror', n: [g[2] / (2 * n2), g[5] / (2 * n2), n2] }; }
    const n0sq = (1 - g[0]) / 2;
    if (n0sq > 1e-12) { const n0 = Math.sqrt(n0sq); return { kind: 'mirror', n: [n0, -g[3] / (2 * n0), 0] }; }
    return { kind: 'mirror', n: [0, 1, 0] };
  }
  return { kind: 'glide', len: Math.acosh(ch) };
}

// ---------------------------------------------------------------------------------------------------------------
// the symmetries of a list of lines

/**
 * Does the motion g carry the list of lines to itself? Every line within Rtest of the middle must go to a listed line
 * whose class has the same length (to lenTol). -> { ok, tested, missed, samek (every line went to a line of its own class) }
 */
export function carries(S, idx, g, Rtest, { lenTol = 1e-6, stop = true } = {}) {
  const sh = Math.sinh(Rtest), lines = S.lines, cls = S.W.classes;
  let tested = 0, missed = 0, samek = true;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (Math.abs(l.n[2]) > sh) continue;
    tested++;
    const j = idx.find(apply(g, l.n));
    if (j < 0 || Math.abs(cls[lines[j].k].len - cls[l.k].len) > lenTol * (1 + cls[l.k].len)) { missed++; if (stop) return { ok: false, tested, missed, samek: false }; continue; }
    if (lines[j].k !== l.k) samek = false;
  }
  return { ok: missed === 0 && tested > 0, tested, missed, samek };
}

/** Does g carry the copies of the point features (within Rtest) to copies of features of the same order? -> { ok, tested, missed, perm: Map f -> f' } */
export function carriesCones(S, g, Rtest) {
  const z = Math.cosh(Rtest), perm = new Map();
  let tested = 0, missed = 0;
  for (const c of S.cones) {
    if (c.X) {
      // a cusp: tested when it stands in a direction whose image is listed (all listed: every cusp of the tiles)
      const u = apply(g, c.X), v = [u[0] / u[2], u[1] / u[2]];
      const hit = S.cones.find((q) => q.X && Math.abs(q.X[0] - v[0]) + Math.abs(q.X[1] - v[1]) < 1e-6);
      if (hit) { tested++; perm.set(c.f, hit.f); }
      continue;
    }
    if (c.p[2] > z) continue;
    tested++;
    const q = apply(g, c.p), hit = S.cones.find((o) => o.p && o.order === c.order && cosh2(o.p, q) < 1 + 1e-10 * q[2] * q[2] + 1e-12);
    if (!hit) missed++; else perm.set(c.f, hit.f);
  }
  return { ok: missed === 0, tested, missed, perm };
}

/**
 * Every isometry of the plane that carries the list of lines to itself and carries the base flag (a crossing point x0
 * of two lines near the middle, one of the two lines, a side) to a flag at a crossing within Rs of the middle.
 * Isometries act freely on flags, so this is the whole symmetry group of the list, as far as the window shows it.
 *   -> { flag: { x0, i, j }, list: [{ g, det, kind, angle, centre, n, samek, tested }], Rtest }
 */
export function symmetriesOf(S, { Rs = 1.2, lenTol = 1e-6, X = null, verbose = false } = {}) {
  const lines = S.lines, cls = S.W.classes, idx = new LineIndex(lines);
  X = X || crossings(lines, Rs);
  if (!X.length) return { flag: null, list: [], Rtest: 0 };
  // the base flag: the crossing nearest the middle
  let x = X[0];
  for (const y of X) if (y.p[2] < x.p[2]) x = y;
  const d0 = Math.acosh(Math.max(1, x.p[2])), Rtest = S.R - 2 * Rs - 0.05;
  if (!(Rtest > 0.5)) throw new Error('window too small for Rs: R ' + S.R + ' Rs ' + Rs);
  const len1 = cls[lines[x.i].k].len, len2 = cls[lines[x.j].k].len, n1 = lines[x.i].n, n2 = lines[x.j].n;
  const same = (a, b) => Math.abs(a - b) <= lenTol * (1 + b);
  const F0 = frameAt(x.p, unitLn(mcross(n1, x.p))), F0i = inv(F0);
  const out = [], seen = [];
  for (const y of X) {
    for (const [a, b] of [[y.i, y.j], [y.j, y.i]]) {
      if (!same(cls[lines[a].k].len, len1) || !same(cls[lines[b].k].len, len2)) continue;
      if (Math.abs(y.angle - x.angle) > 1e-6) continue;
      const T = unitLn(mcross(lines[a].n, y.p));
      for (const sgn of [1, -1]) for (const flip of [false, true]) {
        const F1 = frameAt(y.p, sgn > 0 ? T : [-T[0], -T[1], -T[2]]);
        const g = flip ? mul(mul(F1, FLIPY), F0i) : mul(F1, F0i);
        // the second line of the flag must go to the second line there
        const j2 = idx.find(apply(g, n2));
        if (j2 !== b) continue;
        // (the same motion found twice: all nine entries compared. Five of them are not enough: a quarter turn about
        // the middle and the mirror in a diagonal through it share the entries 0, 1, 2, 4, 5)
        if (seen.some((h) => { let dd = 0; for (let q = 0; q < 9; q++) dd += Math.abs(h[q] - g[q]); return dd < 1e-7 * (1 + Math.abs(g[8])); })) continue;
        const r = carries(S, idx, g, Rtest, { lenTol });
        if (!r.ok) continue;
        const c = carriesCones(S, g, Rtest);
        seen.push(g);
        out.push({ g, det: flip ? -1 : 1, ...describe(g), samek: r.samek, tested: r.tested, cones: c });
      }
    }
  }
  return { flag: { x0: x.p, i: x.i, j: x.j, d0 }, list: out, Rtest, X };
}

// ---------------------------------------------------------------------------------------------------------------
// the surface's own group, tile by tile

/** What the page's tiles say of the surface: which pairs of pants are a collar's (their front and back are one kind), which a collar's top (turned over by its own mirror). */
function shapeOf(m) {
  const st = m.st, top = st.pants.map((pp) => !!pp[1].twin), both = st.pants.map((pp, y) => !top[y] && pp.some((e) => e.k !== undefined));
  return { top, both };
}
/** Does the surface's group turn the plane over (a mirror or a crown among the features)? */
export function hasMirrors(m) { const sh = shapeOf(m); return sh.top.some(Boolean) || sh.both.some(Boolean); }
/**
 * The keys of the point x: one for every tile (of `tiles`) that holds it, { kind, loc } with loc the point in that
 * tile's own frame (at its centre). Two points are carried to each other by the group exactly when they share a key.
 */
export function groupKeysOf(m, tiles, x, tol = 1e-7) {
  const { geo } = m, sh = shapeOf(m), out = [];
  for (const t of tiles) {
    const hc = geo.hc[t.y];
    if (hc.flat) continue;
    const Mc = t.Mc || mul(t.M, geo.C[t.y]);
    // (a quick look first: the tile's centre is within its radius of x)
    if (Mc[8] * x[2] - Mc[2] * x[0] - Mc[5] * x[1] > Math.cosh(hc.radius + 0.01) && !geo.hex[t.y].cusped) continue;
    const loc = apply(inv(Mc), x), sides = geo.hex[t.y].sides;
    let inside = true;
    for (let q = 0; q < sides.length; q++) if (sides[q].chord === undefined && mdot(loc, hc.sides[q].n) > tol * loc[2]) { inside = false; break; }
    if (!inside) continue;
    const kind = sh.both[t.y] ? 2 * t.y : 2 * t.y + t.par;
    out.push({ kind, loc, flip: sh.top[t.y] ? reflect(apply(geo.Ci[t.y], [1, 0, 0])) : null });
  }
  return out;
}
const near3 = (a, b, tol) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < tol * (1 + a[2]);
export function sameOrbit(ka, kb, tol = 1e-6) {
  for (const a of ka) for (const b of kb) {
    if (a.kind !== b.kind) continue;
    if (near3(a.loc, b.loc, tol)) return true;
    if (a.flip && near3(apply(a.flip, a.loc), b.loc, tol)) return true;
  }
  return false;
}
/** The points sorted into the group's orbits: [[index, ...], ...] (the keys are made here unless given). */
export function orbitsOf(m, tiles, points, tol = 1e-6) {
  const keys = points.map((p) => groupKeysOf(m, tiles, p)), orb = [];
  points.forEach((p, i) => {
    let hit = null;
    for (const o of orb) if (sameOrbit(keys[o[0]], keys[i], tol)) { hit = o; break; }
    if (hit) hit.push(i); else orb.push([i]);
  });
  return { orbits: orb, keys };
}

/** The group's motions that carry the tile under the base point to the other tiles of its kind: each { g } (the identity among them). */
export function groupElements(m, tiles) {
  const { geo } = m, sh = shapeOf(m);
  let t0 = null;
  for (const t of tiles) { if (geo.hc[t.y].flat) continue; const Mc = t.Mc || mul(t.M, geo.C[t.y]); if (!t0 || Mc[8] < t0.Mc[8]) t0 = { ...t, Mc }; }
  const out = [], Ai = inv(t0.Mc), k0 = sh.both[t0.y] ? 2 * t0.y : 2 * t0.y + t0.par;
  for (const t of tiles) {
    if (t.y !== t0.y) continue;
    if ((sh.both[t.y] ? 2 * t.y : 2 * t.y + t.par) !== k0) continue;
    const Mc = t.Mc || mul(t.M, geo.C[t.y]);
    out.push({ g: mul(Mc, Ai), z: Mc[8] });
    if (sh.top[t.y]) out.push({ g: mul(mul(Mc, reflect(apply(geo.Ci[t.y], [1, 0, 0]))), Ai), z: Mc[8] });
  }
  return { t0, list: out };
}

/**
 * The cosets of the surface's group G in the symmetry group found: the symmetries sorted by the orbit of the image of a
 * base point y0 that lies on no mirror and at no centre. -> { index, cosets: [[i, ...]], y0 } (cosets[0] holds the identity)
 */
export function cosetsOf(S, sym, tilesBig = null) {
  const tiles = tilesBig || S.tiles, x0 = sym.flag.x0;
  // a point a little off the flag's crossing, in no special position
  const F = frameAt(x0, unitLn(mcross(S.lines[sym.flag.i].n, x0))), y0 = apply(F, [Math.sinh(0.0731) * Math.cos(0.611), Math.sinh(0.0731) * Math.sin(0.611), Math.cosh(0.0731)]);
  const pts = sym.list.map((s) => apply(s.g, y0)), { orbits } = orbitsOf(S.m, tiles, pts);
  const idn = sym.list.findIndex((s) => s.kind === 'id');
  orbits.sort((a, b) => (a.includes(idn) ? -1 : b.includes(idn) ? 1 : 0));
  return { index: orbits.length, cosets: orbits, y0 };
}

/**
 * The centres of the turns that are symmetries of the lines and are not in the surface's group, within rho of the
 * middle: each coset of G other than G itself is g h (h one hidden symmetry, g through the group's motions), and
 * those of them that are turns have their centres listed. -> [{ p, angle, coset }]
 */
export function hiddenTurns(S, sym, cos, { rho = 2.2, tilesBig } = {}) {
  const G = groupElements(S.m, tilesBig).list, out = [], zmax = Math.cosh(rho);
  cos.cosets.forEach((co, ci) => {
    if (ci === 0) return;
    const h = sym.list[co[0]].g;
    for (const e of G) {
      const gh = mul(e.g, h);
      if (det(gh) < 0) continue;
      const tr = gh[0] + gh[4] + gh[8];
      if (!(tr < 3 - 1e-7)) continue;
      const d = describe(gh);
      if (d.kind !== 'turn' || d.centre[2] > zmax) continue;
      if (out.some((q) => hdist(q.p, d.centre) < 1e-6 && Math.abs(q.angle - d.angle) < 2e-4)) continue;
      out.push({ p: d.centre, angle: d.angle, coset: ci, g: gh });
    }
  });
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// along a line

const footOf = (n) => unitPt([n[2] * n[0], n[2] * n[1], 1 + n[2] * n[2]]);
/** The frame of a line: its point nearest the middle and the unit tangent there; s(p): where the point p of the line stands. */
export function lineFrame(n) { const f = footOf(n), T = mcross(n, f); return { f, T, s: (p) => Math.atanh(mdot(T, p) / -mdot(f, p)), at: (s) => [f[0] * Math.cosh(s) + T[0] * Math.sinh(s), f[1] * Math.cosh(s) + T[1] * Math.sinh(s), f[2] * Math.cosh(s) + T[2] * Math.sinh(s)] }; }

/**
 * The crossings met along one period of the line li (its class's length), starting where no crossing is near:
 * [{ s, j, k, p }] in order. The window must hold the whole period (R >= len / 2 + the line's distance + a little).
 */
export function periodOf(S, li, { only = null } = {}) {
  const L = S.lines[li], len = S.W.classes[L.k].len, fr = lineFrame(L.n), all = [];
  for (let j = 0; j < S.lines.length; j++) {
    if (j === li) continue;
    if (only && !only(S.lines[j])) continue;
    const p = crossPoint(L.n, S.lines[j].n);
    if (!p) continue;
    all.push({ s: fr.s(p), j, k: S.lines[j].k, p });
  }
  all.sort((a, b) => a.s - b.s);
  // a start within [-len/2 - 0.3, -len/2 + 0.3] that is at least 1e-4 from every crossing
  let s0 = -len / 2;
  for (let it = 0; it < 200; it++) { const c = -len / 2 + (it % 2 ? 1 : -1) * 0.0015 * Math.ceil(it / 2); if (all.every((x) => Math.abs(x.s - c) > 1e-4 && Math.abs(x.s - c - len) > 1e-4)) { s0 = c; break; } }
  const reach = Math.acosh(Math.cosh(Math.asinh(Math.abs(L.n[2]))) * Math.cosh(Math.max(Math.abs(s0), Math.abs(s0 + len))));
  return { len, s0, list: all.filter((x) => x.s >= s0 && x.s < s0 + len), reach, ok: reach < S.R - 0.02 };
}

/** The line of class k nearest the middle: its index in S.lines (or -1). */
export function nearestLine(S, k) { let best = -1; S.lines.forEach((l, i) => { if (l.k === k && (best < 0 || Math.abs(l.n[2]) < Math.abs(S.lines[best].n[2]))) best = i; }); return best; }

// ---------------------------------------------------------------------------------------------------------------
// what a class parts

/**
 * Which side of class k's lines each copy of each point feature lies on (the parity of the lines that part it from a
 * base point). -> { sep (no feature has copies on both sides), sides: [0 | 1 | 'on' | 'both' | null] by feature, mask }
 */
export function partsOf(S, k) {
  const own = S.lines.filter((l) => l.k === k), nF = S.m.st.orders.length;
  let base = null;
  for (const [d, a] of [[0.0137, 0.7], [0.0211, 2.9], [0.0173, 4.6], [0.0291, 1.9], [0.0071, 5.3]]) { const b = [Math.sinh(d) * Math.cos(a), Math.sinh(d) * Math.sin(a), Math.cosh(d)]; if (own.every((l) => Math.abs(side(l.n, b)) > 1e-7)) { base = b; break; } }
  const sb = own.map((l) => side(l.n, base) > 0), sides = new Array(nF).fill(null);
  for (const c of S.cones) {
    const v = c.p || c.X;
    let odd = 0, on = false;
    for (let j = 0; j < own.length; j++) { const s = side(own[j].n, v); if (Math.abs(s) < 1e-7 * Math.max(1, v[2])) { on = true; break; } if ((s > 0) !== sb[j]) odd ^= 1; }
    const was = sides[c.f];
    if (on) { sides[c.f] = 'on'; continue; }
    if (was === 'on') continue;
    if (was === null) sides[c.f] = odd; else if (was !== odd) sides[c.f] = 'both';
  }
  // witnesses: the centres of the tiles of each kind (the copies of one point of the surface: a class that does not
  // divide the surface has two of them on different sides; near a handle only the tiles of that handle tell)
  const wit = new Map();
  let sepW = true;
  for (const t of S.tiles) {
    if (S.m.geo.hc[t.y].flat) continue;
    const Mc = t.Mc || mul(t.M, S.m.geo.C[t.y]), p = [Mc[2], Mc[5], Mc[8]];
    if (p[2] > Math.cosh(S.R - 0.3)) continue;
    let odd = 0, on = false;
    for (let j = 0; j < own.length; j++) { const s = side(own[j].n, p); if (Math.abs(s) < 1e-9) { on = true; break; } if ((s > 0) !== sb[j]) odd ^= 1; }
    if (on) continue;
    const kind = t.y * 2 + t.par, was = wit.get(kind);
    if (was === undefined) wit.set(kind, odd); else if (was !== odd) sepW = false;
  }
  const sep = sepW && !sides.includes('both');
  return { sep, sides, text: sides.map((s) => (s === null ? '?' : s === 'on' ? '*' : s === 'both' ? 'x' : String(s))).join('') };
}

/** The circle a line is drawn as in the Poincare disc: { cx, cy, r } or, through the middle, { dir: [x, y] }; and its two ends on the rim. */
export function discArc(n) {
  const a = n[0], b = n[1], c = n[2], h = Math.hypot(a, b), th = Math.atan2(b, a), d = Math.acos(Math.max(-1, Math.min(1, c / h)));
  const e1 = [Math.cos(th + d), Math.sin(th + d)], e2 = [Math.cos(th - d), Math.sin(th - d)];
  if (Math.abs(c) < 1e-9) return { line: true, e1, e2 };
  return { cx: a / c, cy: b / c, r: 1 / Math.abs(c), e1, e2 };
}
