// frieze.js — the seven frieze groups: the flat orbifolds with a point at infinity. Pure: no DOM.
//
// His ask of Wed 2 Dec 2026: "go through suggestions in [the list of supported surfaces] and implement features like
// Frieze groups in [Two features, two handles]. Want to figure out designs for current missing things (like Frieze)
// or what's not obvious to do. This will be later used for Fenchel–Nielsen stuff".
//
// A signature with an ∞ whose cost is exactly 2 is flat, and there are seven: ∞∞, ∞×, ∞∗, ∗∞∞, 22∞, 2∗∞, ∗22∞. Each
// is the symmetry of a strip, a pattern that repeats along ONE line (its axis) with one period L. Until this file
// the page turned them away ("flat (a frieze strip), not hyperbolic").
//
// WHAT ∞ IS ON THE PLANE. On the hyperbolic plane an ∞ is a cusp: a turn about a point of the rim. On the plane it is
// a turn about a point at infinity, which is a SLIDE: the translation along the axis by the period. The orbifold has
// an END there: it runs off for ever as a flat tube of girth L (a cone point ∞: ∞∞, ∞×, ∞∗, 22∞) or as a flat strip
// between two mirrors that never meet (a corner ∞: ∗∞∞, 2∗∞, ∗22∞). A cusp narrows as it goes, so some horocycle
// round it has length 1 and stands for it; a flat end keeps its girth, and nothing stands for it but the period.
//
// THE TILE has no far side: it is a strip across the axis, or half of one (when a symmetry turns the axis over),
// and runs off to the end at infinity. It is written as the page's other tiles are (domains.js: corners
// counter-clockwise, an edge a mirror or glued to another), with one more kind of edge:
//   { open: true }     the tile is cut off here, FAR periods out, and nothing lies across the edge: this is the
//                      way to the end at infinity. Its `to` is itself, and its gluing is the identity, so a walk
//                      from tile to tile (orbifold.js tiles) and the pane's own search for the tile under the
//                      middle of the view find nothing new across it and need not know of it.
// analyseOpen() reads such a tile as orbifold.js analyse() reads a closed one: which corners land on one point (a
// chain of corners that ends on an open edge is the way to an end: no point of the orbifold, no mark), which
// mirror edges make one boundary (two that only meet at infinity, across an open edge, still do), the glides.
//
// ONE NUMBER. A frieze has its period L and nothing else: no Twist (an end at infinity has nothing to be turned
// against), and no second length. And L is its SIZE: two friezes of one type are similar. So it is shown still.
//
//   friezeKey(sig) -> 'ii' | 'ix' | 'i*' | '*ii' | '22i' | '2*i' | '*22i' | null
//   friezeDomain(key, L) -> D        analyseOpen(D) -> A        friezeDesign(D) -> [shape, ...]
//   friezeModel(key, L) -> what pattern-ext.js set() takes       friezeBinding(tokens, A)

import { geometry, apply, I3 } from '../../classification-of-surfaces/src/sym/geom.js';
import { makeDomain } from '../../classification-of-surfaces/src/sym/domains.js';
import { design } from '../../classification-of-surfaces/src/sym/motifs.js';
import { frac } from '../../classification-of-surfaces/src/sym/orbifold.js';

const GE = geometry('E');
const TAU = 2 * Math.PI;

/** How far a tile is drawn towards its end at infinity, in periods: far beyond any pane the page has. */
export const FAR = 64;
/**
 * The strip stays in the pane: the axis goes no nearer the pane's top or bottom than the print reaches from it (a
 * tile's width, and a twentieth more), and in a pane too low for that no farther from its middle than this share of
 * the pane's half height.
 */
export const AXIS_KEEP = 0.3, BAND = 1.05;

/**
 * The seven, by the name the page's reader gives a signature (cone points before the star, ∞ written i, ∞ last).
 *   label   as the book writes it;   iuc   the crystallographers' name;   step   Conway's name for the footprints
 *   width   the tile's width along the axis, in periods;   half   the tile is half a strip (one end), else a whole one (two)
 *   surface, cones, stars   what the signature lists (a cone or corner ∞ is an end)
 *   limit   the wallpaper group it is with one period sent to infinity, and the family of sphere groups it is the end of
 */
export const FRIEZES = {
  ii: { key: 'ii', label: '∞∞', iuc: 'p1', step: 'hop', width: 1, half: false, surface: { o: 0, star: 0, x: 0 }, cones: [Infinity, Infinity], stars: [], limit: ['o', 'NN'], says: 'a slide along the axis and nothing else: a flat tube open at both ends' },
  ix: { key: 'ix', label: '∞×', iuc: 'p11g', step: 'step', width: 1, half: true, surface: { o: 0, star: 0, x: 1 }, cones: [Infinity], stars: [], limit: ['××', 'N×'], says: 'a glide along the axis: half a period on and turned over. A flat tube closed by a crosscap' },
  'i*': { key: 'i*', label: '∞∗', iuc: 'p1m1', step: 'jump', width: 1, half: true, surface: { o: 0, star: 1, x: 0 }, cones: [Infinity], stars: [[]], limit: ['∗∗', 'N∗'], says: 'the axis is a mirror: a flat tube that ends at a mirror' },
  '*ii': { key: '*ii', label: '∗∞∞', iuc: 'pm11', step: 'sidle', width: 0.5, half: false, surface: { o: 0, star: 1, x: 0 }, cones: [], stars: [[Infinity, Infinity]], limit: ['∗∗', '∗NN'], says: 'mirrors across the axis, half a period apart: a flat strip between two mirrors that never meet' },
  '22i': { key: '22i', label: '22∞', iuc: 'p112', step: 'spinning hop', width: 1, half: true, surface: { o: 0, star: 0, x: 0 }, cones: [2, 2, Infinity], stars: [], limit: ['2222', '22N'], says: 'half turns about points of the axis, half a period apart: a flat tube pinched shut on a segment between two cone points' },
  '2*i': { key: '2*i', label: '2∗∞', iuc: 'p2mg', step: 'spinning sidle', width: 0.5, half: true, surface: { o: 0, star: 1, x: 0 }, cones: [2], stars: [[Infinity]], limit: ['22∗', '2∗N'], says: 'mirrors across the axis and a half turn midway between two of them: a strip between two mirrors, folded shut about a cone point' },
  '*22i': { key: '*22i', label: '∗22∞', iuc: 'p2mm', step: 'spinning jump', width: 0.5, half: true, surface: { o: 0, star: 1, x: 0 }, cones: [], stars: [[2, 2, Infinity]], limit: ['∗2222', '∗22N'], says: 'the axis a mirror, and mirrors across it: half a strip with two square corners' },
};

/** The frieze a signature names, by its key above; null for any other signature. The order typed does not matter. */
export function friezeKey(sig) {
  if (!sig || sig.o) return null;
  const word = (list) => list.slice().sort((a, b) => a - b).map((n) => (n === Infinity ? 'i' : String(n))).join('');
  const key = word(sig.cones) + sig.stars.map((c) => '*' + word(c)).join('') + 'x'.repeat(sig.x);
  return Object.prototype.hasOwnProperty.call(FRIEZES, key) ? key : null;
}

/**
 * The tile of a frieze of period L: its axis is the line y = 0, its near corner the origin. A whole strip runs
 * FAR periods both ways; half a strip stands on the axis. Every tile is one period, or half of one, wide.
 */
export function friezeDomain(key, L = 1) {
  const F = FRIEZES[key];
  if (!F || !(L > 0)) return null;
  const Y = FAR * L, w = F.width * L, P = (x, y) => [x, y, 1], OPEN = (i) => ({ open: true, to: i, rev: false }), M = () => ({ mirror: true });
  let verts, edges;
  if (key === 'ii') { verts = [P(0, -Y), P(w, -Y), P(w, Y), P(0, Y)]; edges = [OPEN(0), { to: 3, rev: false }, OPEN(2), { to: 1, rev: false }]; }
  else if (key === '*ii') { verts = [P(0, -Y), P(w, -Y), P(w, Y), P(0, Y)]; edges = [OPEN(0), M(), OPEN(2), M()]; }
  else if (key === 'i*') { verts = [P(0, 0), P(w, 0), P(w, Y), P(0, Y)]; edges = [M(), { to: 3, rev: false }, OPEN(2), { to: 1, rev: false }]; }
  // (the floor of the tile, in two halves: glued to each other by the glide, or by the half turn about its middle)
  else if (key === 'ix') { verts = [P(0, 0), P(w / 2, 0), P(w, 0), P(w, Y), P(0, Y)]; edges = [{ to: 1, rev: true }, { to: 0, rev: true }, { to: 4, rev: false }, OPEN(3), { to: 2, rev: false }]; }
  else if (key === '22i') { verts = [P(0, 0), P(w / 2, 0), P(w, 0), P(w, Y), P(0, Y)]; edges = [{ to: 1, rev: false }, { to: 0, rev: false }, { to: 4, rev: false }, OPEN(3), { to: 2, rev: false }]; }
  else if (key === '2*i') { verts = [P(0, 0), P(w / 2, 0), P(w, 0), P(w, Y), P(0, Y)]; edges = [{ to: 1, rev: false }, { to: 0, rev: false }, M(), OPEN(3), M()]; }
  else { verts = [P(0, 0), P(w, 0), P(w, Y), P(0, Y)]; edges = [M(), M(), OPEN(2), M()]; }
  // where the print's big comma sits: on the axis in a whole strip, as high above it as the tile is wide in half of one
  const at = P(w / 2, F.half ? w / 2 : 0);
  const D = makeDomain(GE, verts, edges, { at, cells: [{ verts, at }] });
  D.frieze = key; D.period = L; D.width = w;
  return D;
}

/**
 * Read a tile that may have open edges: what orbifold.js analyse() returns, as far as the pattern pane and the page
 * read it. A chain of corners that ends on an open edge is a class of kind 'end' (order 1: nothing is drawn there).
 */
export function analyseOpen(D) {
  const { G, verts, edges, n } = D;
  const next = (i) => (i + 1) % n, prev = (i) => (i + n - 1) % n;
  const angles = verts.map((v, i) => G.angle(v, verts[prev(i)], verts[next(i)]));
  const maps = edges.map((e, i) => {
    const a = verts[i], b = verts[next(i)];
    if (e.open) return I3.slice();
    if (e.mirror) return G.reflect(a, b);
    const c = verts[e.to], d = verts[next(e.to)];
    return e.rev ? G.fit(c, d, a, b, true) : G.fit(c, d, b, a, false);
  });
  // ---- corners that meet at one point (analyse's own walk; a chain stops at a mirror or at an open edge)
  const step = (v, e) => {
    const ed = edges[e];
    if (ed.mirror || ed.open) return null;
    const isStart = e === v, j = ed.to, atStart = ed.rev ? isStart : !isStart;
    return atStart ? [j, prev(j)] : [next(j), next(j)];
  };
  const cls = new Array(n).fill(-1), classes = [];
  for (let v0 = 0; v0 < n; v0++) {
    if (cls[v0] >= 0) continue;
    const members = [v0];
    let closed = false, ends = null, st = [v0, v0], guard = 0;
    for (;;) {
      const nx = step(st[0], st[1]);
      if (!nx) { ends = [null, { e: st[1], side: st[1] === st[0] ? 'start' : 'end' }]; break; }
      if (nx[0] === v0 && nx[1] === v0) { closed = true; break; }
      members.push(nx[0]); st = nx;
      if (++guard > 4 * n) throw new Error('analyseOpen: the corners do not close up');
    }
    if (!closed) {
      st = [v0, prev(v0)];
      for (;;) {
        const nx = step(st[0], st[1]);
        if (!nx) { ends[0] = { e: st[1], side: st[1] === st[0] ? 'start' : 'end' }; break; }
        members.unshift(nx[0]); st = nx;
        if (++guard > 8 * n) throw new Error('analyseOpen: the corners do not close up');
      }
    }
    const total = members.reduce((s, v) => s + angles[v], 0), away = !closed && ends.some((en) => edges[en.e].open);
    let order = 1;
    if (!away) {
      const q = (closed ? TAU : Math.PI) / total;
      order = Math.round(q);
      if (Math.abs(q - order) > 1e-6 || order < 1) throw new Error(`analyseOpen: corners ${members} meet with angle ${total}, not ${closed ? '2' : ''}pi / n`);
    }
    const id = classes.length;
    for (const v of members) { if (cls[v] >= 0) throw new Error('analyseOpen: a corner lies in two classes'); cls[v] = id; }
    classes.push({ id, kind: closed ? 'cone' : away ? 'end' : 'corner', n: order, verts: members, total, ends });
  }
  // ---- boundaries: the mirror edges that hang together, through corners or across an open edge (they meet at infinity)
  const boss = edges.map((_, i) => i), find = (i) => { while (boss[i] !== i) i = boss[i] = boss[boss[i]]; return i; }, join = (a, b) => { boss[find(a)] = find(b); };
  const mirrorAt = new Map();              // an open edge -> the mirror edges whose chains end on it
  for (const c of classes) {
    if (!c.ends) continue;
    const [a, b] = c.ends.map((en) => en.e);
    if (edges[a].mirror && edges[b].mirror) join(a, b);
    for (const [o, m] of [[a, b], [b, a]]) if (edges[o].open && edges[m].mirror) { if (mirrorAt.has(o)) join(mirrorAt.get(o), m); else mirrorAt.set(o, m); }
  }
  const stars = [], starOf = new Map();
  edges.forEach((e, i) => {
    if (!e.mirror) return;
    const r = find(i);
    if (!starOf.has(r)) { starOf.set(r, stars.length); stars.push({ edges: [], corners: [] }); }
    stars[starOf.get(r)].edges.push(i);
  });
  for (const c of classes) if (c.kind === 'corner' && c.n > 1) stars[starOf.get(find(c.ends[0].e))].corners.push(c.id);
  // ---- the gluings (analyse's own): pairs of edges, each once; a glide's axis runs through the middles of what it pairs
  const ids = 'abcdefghijklmnopqrstuvwxyz', letter = new Array(n).fill(null), pairs = [], glides = [];
  let k = 0;
  edges.forEach((ed, i) => { if (!ed.mirror && !ed.open && ed.to > i) letter[i] = letter[ed.to] = ids[k++]; });
  edges.forEach((ed, i) => {
    if (ed.mirror || ed.open || ed.to < i) return;
    const pr = { i, j: ed.to, rev: !!ed.rev, letter: letter[i] };
    pairs.push(pr);
    if (!ed.rev) return;
    const mid = (a, b) => G.mix(a, b, 0.5), Mi = maps[i], mj = mid(verts[ed.to], verts[next(ed.to)]), mi = mid(verts[i], verts[next(i)]);
    // (a glide carries the middle of one edge to the middle of the other, and its axis runs through the point half way)
    const a = mid(mj, apply(Mi, mj)), b = mid(D.at, apply(Mi, D.at));
    glides.push({ ...pr, seg: [G.foot(mj, a, b), G.foot(mi, a, b)] });
  });
  const F = FRIEZES[D.frieze] || null;
  const cones = classes.filter((c) => c.kind === 'cone' && c.n > 1).sort((x, y) => y.n - x.n).map((c) => c.id);
  return { angles, maps, classes, cls, stars, surface: F ? { ...F.surface, X: F.surface.x } : { o: 0, star: stars.length, x: 0, X: 0 }, cones, cost: frac(2), chi: frac(0), word: '', pairs, glides, letter };
}

/**
 * The print: the Classification page's own rule (motifs.js: a big comma in the middle of the cell, a small one in
 * every corner that has room), on the tile as far as it is a tile. Where the tile runs off to its end there is no
 * corner; the rule, given the cut-off tile, took the two far corners for corners and stacked a comma for each on
 * top of the big one. So it is given the near part of the tile, three widths of it, closed by a round cap: a cap
 * has no corner the rule counts (it counts one sharper than 2.3 radians), and no side nearer the middle than the
 * tile's own, so the big comma and the commas in the tile's true corners come out as they would.
 */
export function friezeDesign(D) {
  const F = FRIEZES[D.frieze], w = D.width, h = 3 * w, K = 16, P = (x, y) => [x, y, 1];
  const cap = (cy, from) => Array.from({ length: K + 1 }, (_, k) => { const t = from + (Math.PI * k) / K; return P(w / 2 + (w / 2) * Math.cos(t), cy + (w / 2) * Math.sin(t)); });
  // (counter-clockwise: the floor with the tile's own corners, up the right side, over the cap, down the left; a whole strip has a cap at either end)
  const floor = F.half ? D.verts.filter((v) => Math.abs(v[1]) < 1e-12) : cap(-h, Math.PI);
  const verts = [...floor, ...cap(h, 0)];
  return design({ ...D, verts, n: verts.length, cells: [{ verts, at: D.at }] });
}

/** What each character of the signature stands for on the tile (catalog.js bind): an ∞ stands for an end, and has nothing to bring out. */
export function friezeBinding(tokens, A) {
  const cones = A.cones.slice(), corners = A.stars.map((s) => s.corners.slice());
  let star = -1, x = 0;
  return tokens.map((t) => {
    if (t.t === '*') { star++; return { t: '*', star }; }
    if (t.t === 'x') return A.glides.length ? { t: 'x', k: x++ } : null;
    if (t.t !== 'd' || !Number.isFinite(t.v)) return null;
    const pool = star < 0 ? cones : corners[star] || [], i = pool.findIndex((id) => A.classes[id].n === t.v);
    if (i < 0) return null;
    const cls = pool.splice(i, 1)[0];
    return star < 0 ? { t: 'd', role: 'cone', cls } : { t: 'd', role: 'corner', cls, star };
  });
}

/**
 * The pattern of a frieze as the pattern pane takes it (pattern-ext.js set): the tile, its reading, its print, and
 * what the pane cannot tell from a tile that has no far side:
 *   area     the square of the tile's width: the pane sets its scale by a tile's area, and this tile's is no number
 *   reach    how far from its middle a tile matters along the axis (the pane lists and draws the tiles this near the view)
 *   center   the point of the axis under the tile's middle: the pattern opens with its axis level through the middle
 *   fence    keeps the strip in the pane (the view may slide along the axis for ever, and across it only so far)
 */
export function friezeModel(key, L = 1) {
  const D = friezeDomain(key, L);
  if (!D) return null;
  const A = analyseOpen(D), shapes = friezeDesign(D), w = D.width;
  // A half-turn centre's mark is a lens. The pane turns a mark toward its tile's middle, which on a strip is aslant
  // for a centre at the tile's corner. Here every centre lies on the axis: the lens of one at a tile's corner lies
  // along the axis, and the lens of one in the middle of a tile's floor stands across it, so the two kinds of
  // centre of 22∞ are told apart as the two corners of ∗22∞ are.
  const markRefs = {};
  for (const c of A.classes) if (c.kind === 'cone' && c.n > 1) { const v = c.verts[0], corner = Math.abs(D.verts[v][0]) < 1e-12 || Math.abs(D.verts[v][0] - w) < 1e-12; markRefs[c.id] = { v, dir: corner ? [1, 0, 0] : [0, 1, 0] }; }
  return {
    D, A, home: [], outline: false, lines: [], dots: [], marks: null, markRefs,
    design: () => shapes,
    area: w * w, reach: 1.5 * w, center: [w / 2, 0, 1],
    fence: (V, box) => {
      // (the axis is the line y = 0 of every tile, and every symmetry keeps it: in the view it is level, at V[5])
      const lim = Math.max(AXIS_KEEP * box.halfH, box.halfH - BAND * w);
      if (!(Math.abs(V[5]) > lim)) return null;
      const out = V.slice();
      out[5] = V[5] > 0 ? lim : -lim;
      return out;
    },
  };
}
