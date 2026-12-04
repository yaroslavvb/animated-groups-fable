// fig-schematic.mjs — the schematic panels of "Orbifold weaves in depth", with the facts each one rests on.
//
//   node tools/fig-schematic.mjs
//
// writes (STUDY = standalone/orbifold-weaves-in-depth):
//   figures/flat2222-through.svg, -between, -kagome, -square (+ .json)   the pillow 2222, lines from the page's engine
//   figures/oct-pile.svg, -borromean, -binder, -chain, -direction (+ .json)  three round circles, four cone points
//   data/facts/flat2222.json, data/facts/oct.json                         the numbers behind them
//
// Its own drawing code (the study's lib/ is written alongside; nothing here waits for it). The look is the page's
// (standalone/fenchel-nielsen/src/disc.js, the Weave): ground #f3faf8, a band in its colour over a dark edge 1.34
// times as wide (the colour mixed 0.62 of the way to #1d1d24), cone points as ink dots; and at every crossing the
// lower band is interrupted by a gap of GAP units in the ground colour on either side of the upper band.
//
// HOW OVER AND UNDER IS DRAWN. Every band is drawn whole; then at every crossing the piece of the upper band U that
// lies on the lower band L is painted again: the part of L's strip (out to its dark edge and MARGIN beyond) that lies
// within GAP of U's dark edge in the ground colour, then U's dark edge, then U's colour, each cut exactly by straight
// lines (flat) or by circles (the octahedral arrangement); the three layers reach a little further each along U
// (patchReach), so that no two end at one place and leave a seam. No clip paths. Patches are painted in the order of their
// upper band in the pile, so that at a point where three bands of a pile meet (the cone points of 2222) the top band
// is painted last. A cycle of three bands is drawn right as long as the three bands have no common point (rho > 1):
// then no two patches overlap.
//
// THE FLAT PANELS (2222). The lines, their classes and lengths come from weave.js (weave, linesOf; option between for
// the lines half way between), the cone points from flat.js sceneFlat, the colours from weaving.js (partOf, rankOf,
// PARTS) on the lines through the cone points. The picture is centred on the cone point P (the model's origin): the
// page centres the four cone points' middle instead, a translation.
//
// THE OCTAHEDRAL PANELS. Three round circles A, B, C, pairwise crossing twice, eight triangular faces, four dots
// P, Q, R, S in the faces of one colour of the checkerboard (P in the outer face). Two pictures of one arrangement:
//   EXACT   the coordinate great circles x = 0, y = 0, z = 0 of the unit sphere, projected stereographically from the
//           centre of the octant (+,+,+) (P at infinity). The three half turns about the axes are Moebius maps of the
//           plane there; they carry each circle onto itself and exchange the cone points in pairs.
//   DRAWN   three circles of radius r, centres at 0.6 r from the middle (the exact picture has 0.8165 r and a small
//           central triangle). Every combinatorial fact is computed on both pictures and the two must agree.
// Of the 64 interlacings (which circle is on top at each of the six crossings) the tool counts the kinds, the
// triangles that are cyclic, the interlacings kept by the half turns, those of the rules of the SPEC's section 4, and
// names each kind's link: by its linking numbers, and by the Kauffman bracket of the diagram (state sum over the
// 2^6 smoothings), compared up to a unit +-A^n and mirror image with the brackets of standard diagrams (closed
// braids), which are themselves checked against known Jones polynomials.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { weave, linesOf, bandOf } from '../../fenchel-nielsen/src/weave.js';
import { decode, encode } from '../../fenchel-nielsen/src/model.js';
import { modelOf as flatModelOf, sceneFlat, move } from '../../fenchel-nielsen/src/flat.js';
import { partOf, rankOf, PARTS } from '../../fenchel-nielsen/src/weaving.js';

const STUDY = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIG = path.join(STUDY, 'figures'), FACTS = path.join(STUDY, 'data/facts');

// ---------------------------------------------------------------------------------------------------------------
// the look

const GROUND = '#f3faf8', INK = '#22222a', EDGE = '#1d1d24', EDGE_MIX = 0.62, RIM = 1.34, RIM_INK = '#7d8a87';
const SIZE = 360, GAP = 1.3, MARGIN = 1.0, DOT = 4.4, FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const TINT = '#F0E442', TINT_OPACITY = 0.42;
const NAMES = ['P', 'Q', 'R', 'S'];
const TYPE_NAMES = ['PQ|RS', 'PR|QS', 'PS|QR'];
const PILE_RANK = (type) => 2 - type;                // the page's pile (weaving.js TIER): PARTS[0] on top, then 1, then 2

const f2 = (v) => { const s = (Math.round(v * 100) / 100).toFixed(2); return s === '-0.00' ? '0.00' : s; };
const hex2 = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
const mixHex = (a, b, t) => { const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16), ch = (s) => hex2(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t); return '#' + ch(16) + ch(8) + ch(0); };
const edgeOf = (c) => mixHex(c, EDGE, EDGE_MIX);
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const det2 = (a, b) => a[0] * b[1] - a[1] * b[0];
const dot2 = (a, b) => a[0] * b[0] + a[1] * b[1];
const r5 = (x) => Math.round(x * 1e5) / 1e5;

/** A polygon cut to the box [x0, x1] x [y0, y1] (Sutherland-Hodgman). */
function clipPoly(poly, x0 = 0, y0 = 0, x1 = SIZE, y1 = SIZE) {
  const planes = [(p) => p[0] - x0, (p) => x1 - p[0], (p) => p[1] - y0, (p) => y1 - p[1]];
  let out = poly;
  for (const f of planes) {
    const inp = out; out = [];
    for (let i = 0; i < inp.length; i++) {
      const a = inp[i], b = inp[(i + 1) % inp.length], fa = f(a), fb = f(b);
      if (fa >= 0) out.push(a);
      if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); }
    }
    if (!out.length) return out;
  }
  return out;
}
const polyD = (poly) => (poly.length < 3 ? '' : 'M' + poly.map((p) => f2(p[0]) + ' ' + f2(p[1])).join('L') + 'Z');
const svgDoc = (label, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}" role="img" aria-label="${esc(label)}">\n${body}</svg>\n`;
const groundRect = () => `<rect width="${SIZE}" height="${SIZE}" fill="${GROUND}"/>\n`;
const frameRect = () => `<rect x="0.60" y="0.60" width="358.80" height="358.80" fill="none" stroke="${RIM_INK}" stroke-width="1.20"/>\n`;
const dotEl = (p, r = DOT) => `<circle cx="${f2(p[0])}" cy="${f2(p[1])}" r="${f2(r)}" fill="${INK}" stroke="${GROUND}" stroke-width="1.20"/>\n`;
const ringEl = (p, r = 6.4) => `<circle cx="${f2(p[0])}" cy="${f2(p[1])}" r="${f2(r)}" fill="none" stroke="${GROUND}" stroke-width="3.60"/>\n<circle cx="${f2(p[0])}" cy="${f2(p[1])}" r="${f2(r)}" fill="none" stroke="${INK}" stroke-width="1.50"/>\n`;
/** How far along the upper band each layer of a patch reaches past the lower band's centre: the ground just past the
 *  lower band's dark edge (MARGIN), the dark edge further and the colour further still, so that no two layers end at
 *  one place (coinciding anti-aliased ends leave a faint seam across the upper band). */
const patchReach = (half) => [RIM * half + MARGIN, RIM * half + MARGIN + 0.8, RIM * half + MARGIN + 1.4];
const labelEl = (p, text, size = 15) => `<text x="${f2(p[0])}" y="${f2(p[1])}" font-family="${esc(FONT)}" font-size="${size}" fill="${INK}" text-anchor="middle" dominant-baseline="central">${esc(text)}</text>\n`;

// ---------------------------------------------------------------------------------------------------------------
// Laurent polynomials in A, the Kauffman bracket, the Jones polynomial

const P = {
  mono: (e, c = 1) => new Map([[e, c]]),
  add(a, b) { const r = new Map(a); for (const [e, c] of b) { const v = (r.get(e) || 0) + c; if (v) r.set(e, v); else r.delete(e); } return r; },
  mul(a, b) { let r = new Map(); for (const [e1, c1] of a) for (const [e2, c2] of b) r = P.add(r, P.mono(e1 + e2, c1 * c2)); return r; },
  pow(a, n) { let r = P.mono(0, 1); for (let i = 0; i < n; i++) r = P.mul(r, a); return r; },
};
const LOOP = new Map([[2, -1], [-2, -1]]);                     // d = -A^2 - A^-2, the value of a loop
/**
 * The Kauffman bracket <D> (<O> = 1) of a diagram { ports: n, edges: [[h, h']], crossings: [{ q: [h0, h1, h2, h3]
 * counterclockwise round the crossing, over: 0 (h0, h2 the strand on top) or 1 (h1, h3) }], free: loops with no
 * crossing }. At a crossing whose strand on top runs q0 q2 (q counterclockwise from a port of that strand), the A
 * smoothing joins q0 with q3 and q1 with q2 (it opens the regions swept when the upper strand turns counterclockwise),
 * the B smoothing q0 with q1 and q2 with q3.
 */
function bracket(D) {
  const n = D.ports, X = D.crossings.length;
  let sum = new Map();
  for (let s = 0; s < 1 << X; s++) {
    const par = Array.from({ length: n }, (_, i) => i), find = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; }, join = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
    for (const [a, b] of D.edges) join(a, b);
    let na = 0;
    D.crossings.forEach((c, k) => {
      const q = c.over === 0 ? c.q : [c.q[1], c.q[2], c.q[3], c.q[0]];
      if ((s >> k) & 1) { na++; join(q[0], q[3]); join(q[1], q[2]); } else { join(q[0], q[1]); join(q[2], q[3]); }
    });
    let loops = D.free || 0;
    for (let i = 0; i < n; i++) if (find(i) === i) loops++;
    sum = P.add(sum, P.mul(P.mono(na - (X - na)), P.pow(LOOP, loops - 1)));
  }
  return sum;
}
/** The Jones polynomial from <D> and the writhe: V(t) = (-A^3)^-w <D> at A = t^(-1/4); as { exponent of t: coefficient }. */
function jones(br, w) {
  const f = P.mul(br, P.mono(-3 * w, w % 2 ? -1 : 1)), V = new Map();
  for (const [e, c] of f) V.set(-e / 4, c);
  return V;
}
const tPow = (e) => (Number.isInteger(e) ? String(e) : (2 * e) + '/2');
function polyText(V, x = 't') {
  const terms = [...V].filter(([, c]) => c).sort((a, b) => b[0] - a[0]);
  if (!terms.length) return '0';
  return terms.map(([e, c], i) => {
    const sg = c < 0 ? (i ? ' - ' : '-') : i ? ' + ' : '', a = Math.abs(c), mon = e === 0 ? '' : e === 1 ? x : `${x}^${tPow(e)}`;
    return sg + (mon ? (a === 1 ? '' : a) + mon : String(a));
  }).join('');
}
/** The bracket up to a unit +-A^n and up to mirror image (A -> 1/A): a key for "the same link, as far as the bracket tells". */
function bracketKey(br) {
  const es = [...br.keys()].sort((a, b) => a - b), lo = es[0], hi = es[es.length - 1], list = [];
  for (let e = lo; e <= hi; e += 4) list.push(br.get(e) || 0);
  if (es.some((e) => (e - lo) % 4)) throw new Error('bracket exponents not all congruent mod 4');
  const norm = (l) => (l[0] < 0 ? l.map((x) => -x) : l);
  const a = JSON.stringify(norm(list)), b = JSON.stringify(norm(list.slice().reverse()));
  return a < b ? a : b;
}
/** A closed braid as a diagram: strands go up; sigma_k (k > 0) has the strand from bottom left to top right on top (a positive crossing). */
function braidDiagram(nStrands, word) {
  let id = 0;
  const bottom = Array.from({ length: nStrands }, () => id++), cur = bottom.slice(), edges = [], crossings = [];
  let writhe = 0;
  for (const g of word) {
    const k = Math.abs(g) - 1;
    const BR = id++, TR = id++, TL = id++, BL = id++;         // counterclockwise round the crossing, from bottom right
    edges.push([cur[k], BL], [cur[k + 1], BR]);
    cur[k] = TL; cur[k + 1] = TR;
    crossings.push({ q: [BR, TR, TL, BL], over: g > 0 ? 1 : 0 });
    writhe += g > 0 ? 1 : -1;
  }
  for (let p = 0; p < nStrands; p++) edges.push([cur[p], bottom[p]]);
  return { ports: id, edges, crossings, free: 0, writhe };
}

// ---------------------------------------------------------------------------------------------------------------
// self-test of the bracket against known values (the tool stops if one fails)

function selfTest() {
  const out = [], check = (name, got, want) => { const ok = got === want; out.push({ name, got, want, ok }); if (!ok) throw new Error(`bracket self-test ${name}: got ${got}, want ${want}`); };
  const J = (n, word) => { const D = braidDiagram(n, word); return polyText(jones(bracket(D), D.writhe)); };
  check('closure of sigma1 (unknot)', J(2, [1]), '1');
  check('closure of sigma1^2 (positive Hopf link)', J(2, [1, 1]), '-t^5/2 - t^1/2');
  check('closure of sigma1^3 (positive trefoil)', J(2, [1, 1, 1]), '-t^4 + t^3 + t');
  check('closure of sigma1^3 sigma2 (Markov: still the trefoil)', J(3, [1, 1, 1, 2]), '-t^4 + t^3 + t');
  check('closure of (sigma1 sigma2^-1)^3 (Borromean rings)', J(3, [1, -2, 1, -2, 1, -2]), '-t^3 + 3t^2 - 2t + 4 - 2t^-1 + 3t^-2 - t^-3');
  check('identity braid on 3 strands (unlink of three)', J(3, []), 't + 2 + t^-1');
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// FLAT 2222

const TETRA = 'k=2222&e=01.32_2.14914_0.25_0', SQUARE = 'k=2222&e=01.32_2_0_0';

/** The pillow at a state, from the page's engine: lattice, cone points, and the classes of the picture. */
function pillowOf(state, nClasses, between, R) {
  const m = decode(state);
  if (!m || m.kind !== 'E') throw new Error('not a flat state: ' + state);
  m.st.view = move(0, 0);                                  // the picture's centre at the model's origin: the cone point P
  const fm = flatModelOf(m.st), v1 = fm.v1, v2 = fm.v2, D = det2(v1, v2);
  const W = weave(m, null, { W0: 0.055, between });
  const byLen = W.classes.map((c, k) => k).sort((a, b) => W.classes[a].len - W.classes[b].len || (W.classes[a].key < W.classes[b].key ? -1 : 1));
  const ks = byLen.slice(0, nClasses);
  const sight = W.classes.map((c, k) => k).filter((k) => bandOf(W, k).half > 0);
  const cones = sceneFlat(m.st, R + 2).cones.map((c) => ({ f: c.f, p: [c.p[0], c.p[1]] }));
  const lines = linesOf(m, W, null, R).filter((l) => ks.includes(l.k)).map((l) => {
    const t = [l.t[0], l.t[1]], n = [-t[1], t[0]];
    return { k: l.k, key: W.classes[l.k].key, p: [l.p[0], l.p[1]], t, n, e: dot2(n, l.p) };
  });
  // the colour of a class: what the class parts, read by weaving.js partOf on its lines THROUGH the cone points
  // (on the lines half way between no cone point lies on a line and partOf has nothing to tell by: it returns null)
  const Wt = weave(m, null, { W0: 0.055, between: false }), tl = linesOf(m, Wt, null, R);
  const type = new Map();
  for (const k of ks) {
    const kt = Wt.classes.findIndex((c) => c.key === W.classes[k].key);
    const part = partOf(tl, kt, cones, 4), rank = rankOf(part, 4);
    type.set(k, { part, rank, colour: PARTS[rank], partOfHere: partOf(linesOf(m, W, null, R), k, cones, 4) });
  }
  return { m, state: encode(m), v1, v2, D, W, ks, sight, cones, lines, type };
}
const latOf = (pl, x) => [det2(x, pl.v2) / pl.D, det2(pl.v1, x) / pl.D];          // x = al v1 + be v2
const isMult = (x, q, tol = 1e-6) => Math.abs(x * q - Math.round(x * q)) < tol;
/** The orbit of a point under the pillow's group (x ~ -x ~ x + lattice): a key; and what the point is. */
function placeOf(pl, x) {
  const [a, b] = latOf(pl, x), fr = (u) => { const r = u - Math.floor(u + 1e-7); return r < 1e-7 ? 0 : r; };
  const k1 = [fr(a), fr(b)], k2 = [fr(-a), fr(-b)], key = (k1[0] < k2[0] - 1e-6 || (Math.abs(k1[0] - k2[0]) < 1e-6 && k1[1] <= k2[1] + 1e-6) ? k1 : k2).map((u) => u.toFixed(5)).join(',');
  const what = isMult(a, 2) && isMult(b, 2) ? 'cone point' : isMult(a, 4) && isMult(b, 4) ? 'hidden centre' : 'other';
  return { key, what };
}
const meet = (a, b) => { const d = det2(a.n, b.n); if (Math.abs(d) < 1e-12) return null; return [(a.e * b.n[1] - b.e * a.n[1]) / d, (a.n[0] * b.e - b.n[0] * a.e) / d]; };
/** Every crossing of two lines of different classes within the disc |x| <= H: { i, j, p, angle }. (A disc, not a box: with
 *  H < R every line that parts a crossing from a point near the middle is among the lines, so face parities are exact.) */
function crossingsFlat(lines, H) {
  const X = [];
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    if (lines[i].k === lines[j].k) continue;
    const p = meet(lines[i], lines[j]);
    if (!p || Math.hypot(p[0], p[1]) > H) continue;
    X.push({ i, j, p, angle: (Math.acos(Math.min(1, Math.abs(dot2(lines[i].t, lines[j].t)))) * 180) / Math.PI });
  }
  return X;
}
/** Crossing points (several crossings at one point gathered), with how many lines pass through each; nearest the middle first. */
function pointsOf(X) {
  const pts = [];
  for (const x of X) {
    let q = pts.find((u) => Math.hypot(u.p[0] - x.p[0], u.p[1] - x.p[1]) < 1e-7);
    if (!q) pts.push(q = { p: x.p, lines: new Set() });
    q.lines.add(x.i); q.lines.add(x.j);
  }
  return pts.sort((a, b) => Math.hypot(...a.p) - Math.hypot(...b.p));
}
// the rules on flat lines (each sets x.over, the index of the line on top)
const ruleFlat = {
  pile: (pl, L, X) => X.forEach((x) => { x.over = PILE_RANK(pl.type.get(L[x.i].k).rank) > PILE_RANK(pl.type.get(L[x.j].k).rank) ? x.i : x.j; }),
  cycle: (pl, L, X, sign = 1) => X.forEach((x) => { const s = pl.type.get(L[x.i].k).rank, t = pl.type.get(L[x.j].k).rank, iOver = (s - t + 3) % 3 === 2; x.over = (sign > 0) === iOver ? x.i : x.j; }),
  /** The checkerboard rule (weavelab.mjs alternate): the line that turns counterclockwise onto the other through the faces of colour 0 is on top; a face's colour is the parity of the lines that part it from o. */
  alternating: (pl, L, X, o) => X.forEach((x) => {
    const a = L[x.i], b = L[x.j];
    let N = 0;
    for (let k = 0; k < L.length; k++) if (k !== x.i && k !== x.j && (dot2(L[k].n, x.p) - L[k].e > 0) !== (dot2(L[k].n, o) - L[k].e > 0)) N ^= 1;
    const oa = dot2(a.n, o) - a.e > 0 ? 1 : -1, ob = dot2(b.n, o) - b.e > 0 ? 1 : -1;
    const ra = a.t.map((v) => v * Math.sign(dot2(b.n, a.t)) * ob), rb = b.t.map((v) => v * Math.sign(dot2(a.n, b.t)) * oa);
    x.over = (det2(ra, rb) > 0) !== (N === 1) ? x.i : x.j;
  }),
};
/** Along each line its crossings in order: neighbours that are both over or both under (0 for an alternating interlacing). */
function defectsFlat(L, X) {
  const by = L.map(() => []);
  for (const x of X) { by[x.i].push(x); by[x.j].push(x); }
  let bad = 0, pairs = 0;
  by.forEach((list, i) => { list.sort((u, v) => dot2(L[i].t, u.p) - dot2(L[i].t, v.p)); for (let q = 1; q < list.length; q++) { pairs++; if ((list[q].over === i) === (list[q - 1].over === i)) bad++; } });
  return { bad, pairs };
}
/** A motion of the plane x -> R x + t (R a rotation, or a rotation after the flip y -> -y when f = -1), as a function, with its det. */
const motion = (ang, f, t) => { const c = Math.cos(ang), s = Math.sin(ang); return { det: f, at: (x) => [c * x[0] - s * f * x[1] + t[0], s * x[0] + c * f * x[1] + t[1]], dir: (v) => [c * v[0] - s * f * v[1], s * v[0] + c * f * v[1]] }; };
const halfTurnAbout = (p) => motion(Math.PI, 1, [2 * p[0], 2 * p[1]]);
const shiftBy = (v) => motion(0, 1, v);
/** Does g carry every line within Rt onto a line of the same class (key), and every cone point onto a cone point? */
function keeps(pl, L, g, Rt) {
  let tested = 0, sameClass = true;
  for (const l of L) {
    if (Math.abs(l.e) > Rt) continue;
    tested++;
    const p = g.at(l.p), t = g.dir(l.t), n = [-t[1], t[0]], e = dot2(n, p);
    const hit = L.find((q) => Math.abs(Math.abs(dot2(q.n, n)) - 1) < 1e-9 && Math.abs(dot2(q.n, n) * e - q.e) < 1e-7);
    if (!hit) return { ok: false, tested, why: 'a line is carried off the lines' };
    if (hit.key !== l.key) sameClass = false;
  }
  const perm = new Map();
  for (const c of pl.cones) {
    if (Math.hypot(...c.p) > Rt) continue;
    const q = g.at(c.p), hit = pl.cones.find((u) => Math.hypot(u.p[0] - q[0], u.p[1] - q[1]) < 1e-7);
    if (!hit) return { ok: false, tested, why: 'a cone point is carried off the cone points' };
    if (perm.has(c.f) && perm.get(c.f) !== hit.f) return { ok: false, tested, why: 'a cone point is carried to two different ones' };
    perm.set(c.f, hit.f);
  }
  return { ok: true, tested, sameClass, perm };
}
const permText = (perm) => { const seen = new Set(), out = []; for (const [a, b] of [...perm].sort()) { if (seen.has(a)) continue; seen.add(a); seen.add(b); out.push(a === b ? NAMES[a] + ' fixed' : NAMES[a] + '<->' + NAMES[b]); } return out.join(', '); };
/** How the motion g acts on the interlacing (X with over set): +1 if every crossing's top line goes to the top line at the image, -1 if every one goes under, 0 if mixed; and det, kappa (parity of lines between o and g o). */
function actionFlat(L, X, g, o, inner) {
  let plus = 0, minus = 0, lost = 0;
  for (const x of X) {
    if (Math.abs(x.p[0]) > inner || Math.abs(x.p[1]) > inner) continue;
    const q = g.at(x.p), y = X.find((u) => Math.hypot(u.p[0] - q[0], u.p[1] - q[1]) < 1e-7);
    if (!y) { lost++; continue; }
    const top = L[x.over], tt = g.dir(top.t), nn = [-tt[1], tt[0]], ee = dot2(nn, g.at(top.p));
    const on = (k) => Math.abs(Math.abs(dot2(L[k].n, nn)) - 1) < 1e-9 && Math.abs(dot2(L[k].n, nn) * ee - L[k].e) < 1e-7;
    const yi = on(y.i) ? y.i : on(y.j) ? y.j : -1;
    if (yi < 0) { lost++; continue; }
    if (y.over === yi) plus++; else minus++;
  }
  const go = g.at(o);
  let par = 0;
  for (const l of L) if ((dot2(l.n, o) - l.e > 0) !== (dot2(l.n, go) - l.e > 0)) par ^= 1;
  return { eps: plus && !minus ? 1 : minus && !plus ? -1 : 0, crossingsTested: plus + minus, lost, det: g.det, kappa: par ? -1 : 1 };
}
/** The clearance of the triangles of a family of lines with one half-width w: the least inradius / w over the triangles of three lines that pairwise cross near the middle (equal widths: the exact minimum of max_i d(q, l_i) / w is at the incentre). */
function triangleClearance(L, X, w, inner) {
  let best = Infinity, count = 0;
  const near = X.filter((x) => Math.abs(x.p[0]) < inner && Math.abs(x.p[1]) < inner);
  for (let a = 0; a < near.length; a++) for (let b = a + 1; b < near.length; b++) for (let c = b + 1; c < near.length; c++) {
    const ids = new Set([near[a].i, near[a].j, near[b].i, near[b].j, near[c].i, near[c].j]);
    if (ids.size !== 3) continue;
    const P3 = [near[a].p, near[b].p, near[c].p];
    const s = [0, 1, 2].map((q) => Math.hypot(P3[(q + 1) % 3][0] - P3[(q + 2) % 3][0], P3[(q + 1) % 3][1] - P3[(q + 2) % 3][1]));
    const area = Math.abs(det2([P3[1][0] - P3[0][0], P3[1][1] - P3[0][1]], [P3[2][0] - P3[0][0], P3[2][1] - P3[0][1]])) / 2;
    if (area < 1e-12) continue;
    count++;
    best = Math.min(best, (2 * area) / (s[0] + s[1] + s[2]) / w);
  }
  return { rho: best, triangles: count };
}

/** One flat panel as SVG: bands (pile order, bottom first), then a patch at every crossing, dots and rings. */
function drawFlat({ pl, L, X, H, half, rule, rings = [], label }) {
  const s = SIZE / (2 * H), toS = (x) => [SIZE / 2 + s * x[0], SIZE / 2 - s * x[1]];
  const hp = half * s;                                                            // the band's half-width in panel units
  const S = L.map((l) => { const P0 = toS(l.p), T = [l.t[0], -l.t[1]], N = [-T[1], T[0]], ty = pl.type.get(l.k); return { P0, T, N, c: dot2(N, P0), colour: ty.colour, z: PILE_RANK(ty.rank) }; });
  const strip = (b, h) => clipPoly([[b.P0[0] - 900 * b.T[0] + h * b.N[0], b.P0[1] - 900 * b.T[1] + h * b.N[1]], [b.P0[0] + 900 * b.T[0] + h * b.N[0], b.P0[1] + 900 * b.T[1] + h * b.N[1]], [b.P0[0] + 900 * b.T[0] - h * b.N[0], b.P0[1] + 900 * b.T[1] - h * b.N[1]], [b.P0[0] - 900 * b.T[0] - h * b.N[0], b.P0[1] - 900 * b.T[1] - h * b.N[1]]]);
  let body = groundRect();
  const zs = [...new Set(S.map((b) => b.z))].sort((a, b) => a - b);
  for (const z of zs) {
    const group = S.filter((b) => b.z === z);
    body += `<path fill="${edgeOf(group[0].colour)}" d="${group.map((b) => polyD(strip(b, RIM * hp))).join('')}"/>\n`;
    body += `<path fill="${group[0].colour}" d="${group.map((b) => polyD(strip(b, hp))).join('')}"/>\n`;
  }
  // the patches: U over L, painted in the order of U in the pile (a cycle has no order, and needs none: rho > 1)
  const quad = (U, Lb, a, bb) => {
    const corner = (s1, s2) => { const c1 = Lb.c + s1 * a, c2 = U.c + s2 * bb, d = det2(Lb.N, U.N); return [(c1 * U.N[1] - c2 * Lb.N[1]) / d, (Lb.N[0] * c2 - U.N[0] * c1) / d]; };
    return clipPoly([corner(1, 1), corner(1, -1), corner(-1, -1), corner(-1, 1)]);
  };
  const order = X.map((x, q) => q).sort((p, q) => S[X[p].over].z - S[X[q].over].z || p - q);
  let patches = 0;
  for (const q of order) {
    const x = X[q], U = S[x.over], Lb = S[x.over === x.i ? x.j : x.i], [aG, aD, aC] = patchReach(hp);
    const parts = [[GROUND, quad(U, Lb, aG, RIM * hp + GAP)], [edgeOf(U.colour), quad(U, Lb, aD, RIM * hp)], [U.colour, quad(U, Lb, aC, hp)]];
    if (parts.every(([, poly]) => poly.length < 3)) continue;
    patches++;
    for (const [fill, poly] of parts) if (poly.length >= 3) body += `<path fill="${fill}" d="${polyD(poly)}"/>\n`;
  }
  for (const c of pl.cones) { const p = toS(c.p); if (p[0] > DOT && p[0] < SIZE - DOT && p[1] > DOT && p[1] < SIZE - DOT) body += dotEl(p); }
  for (const r of rings) { const p = toS(r); if (p[0] > 8 && p[0] < SIZE - 8 && p[1] > 8 && p[1] < SIZE - 8) body += ringEl(p); }
  body += frameRect();
  return { svg: svgDoc(label, body), patches, scale: s };
}

function flatPanels() {
  const H = 1.5, HALF = 0.085, R = 9, inner = 2.6, facts = { states: { tetrahedron: TETRA, square: SQUARE }, halfWidth: HALF, window: `|x|, |y| <= ${H} (plane units), centred on the cone point P`, panels: {} };
  const panels = [];
  const classInfo = (pl) => pl.ks.map((k) => { const c = pl.W.classes[k], ty = pl.type.get(k); return { key: c.key, len: r5(c.len), type: ty.rank, parts: TYPE_NAMES[ty.rank], colour: ty.colour }; });
  // the classes' partition read independently on the lines half way between: parity of the lines of the class between a cone point and a base point
  const partsByParity = (pl) => pl.ks.map((k) => {
    const own = pl.lines.filter((l) => l.k === k), o = [0.0123, 0.0371], par = new Map();
    let consistent = true;
    for (const c of pl.cones) { if (Math.hypot(...c.p) > 4) continue; let odd = 0; for (const l of own) if ((dot2(l.n, c.p) - l.e > 0) !== (dot2(l.n, o) - l.e > 0)) odd ^= 1; if (par.has(c.f) && par.get(c.f) !== odd) consistent = false; par.set(c.f, odd); }
    let mask = 0; for (const [f, odd] of par) if (odd !== par.get(0)) mask |= 1 << f;
    return { key: pl.W.classes[k].key, consistent, mask, rank: rankOf({ sep: consistent, mask }, 4) };
  });

  // --- the regular tetrahedron: through, between, kagome
  const thr = pillowOf(TETRA, 3, false, R), bet = pillowOf(TETRA, 3, true, R);
  const keysT = thr.ks.map((k) => thr.W.classes[k].key).sort().join(' ');
  if (keysT !== '0,1 1,-1 1,0') throw new Error('tetrahedron: the three shortest are ' + keysT);
  const lensT = thr.ks.map((k) => thr.W.classes[k].len), fourth = thr.W.classes.map((c) => c.len).sort((a, b) => a - b)[3];
  const v1 = thr.v1, v2 = thr.v2, ang12 = (Math.acos(dot2(v1, v2) / Math.hypot(...v1) / Math.hypot(...v2)) * 180) / Math.PI;
  const shape = { L: r5(Math.hypot(...v1)), v1: v1.map(r5), v2: v2.map(r5), lattice: 'v1, v2 of the page\'s model (flat.js modelOf): the cone points are half the lattice', angleV1V2: r5(ang12), lengths: lensT.map(r5), fourth: r5(fourth), regularTetrahedron: 'L^4 = 64/3 gives L = ' + Math.pow(64 / 3, 0.25).toFixed(6) + '; the address rounds it to 2.14914', classesInSightByThePage: thr.sight.map((k) => `(${thr.W.classes[k].key}) ${thr.W.classes[k].len.toFixed(5)}`) };

  // through
  {
    const pl = thr, L = pl.lines, X = crossingsFlat(L, R - 1), pts = pointsOf(X);
    ruleFlat.pile(pl, L, X);
    const orbits = new Map();
    for (const q of pts) { const pc = placeOf(pl, q.p); if (!orbits.has(pc.key)) orbits.set(pc.key, { what: pc.what, lines: q.lines.size }); }
    const most = Math.max(...pts.map((q) => q.lines.size));
    const D = drawFlat({ pl, L, X, H, half: HALF, rule: 'pile', label: 'The flat pillow 2222 at the regular tetrahedron: the three shortest classes drawn as lines through the cone points, three bands through every cone point, piled in the page\'s order.' });
    const f = { sig: '2222', state: pl.state, placement: 'through the cone points (the page\'s weave.js default)', rule: 'pile, the page\'s order (weaving.js TIER): blue over vermilion over purple', classes: classInfo(pl), shape,
      crossings: D.patches, crossingPoints: { orbitsPerPillow: orbits.size, at: [...orbits.values()].map((o) => o.what + ' (' + o.lines + ' lines)'), mostLinesThroughOnePoint: most, generalPosition: most === 2, pointsInPicture: pts.filter((q) => Math.abs(q.p[0]) < H && Math.abs(q.p[1]) < H).length },
      woven: 0, leftAsPile: 0, unresolved: 0, halfWidth: HALF,
      note: 'Every crossing is a cone point with all three classes through it: no two bands cross anywhere else, so no interlacing but a pile can be drawn without a triple point. The page\'s rule keeps six classes in sight at this shape (three more of length ' + fourth.toFixed(5) + ', narrow); only the three shortest are drawn.' };
    panels.push(['flat2222-through', D.svg, f]);
  }
  // between
  let kagomeLines, kagomeX, pillowPicture;
  {
    const pl = bet, L = pl.lines, X = crossingsFlat(L, R - 1), pts = pointsOf(X);
    ruleFlat.pile(pl, L, X);
    const orbits = new Map();
    for (const q of pts) { const pc = placeOf(pl, q.p); if (!orbits.has(pc.key)) orbits.set(pc.key, { key: pc.key, what: pc.what, lines: q.lines.size, p: q.p, pair: [...q.lines].map((i) => '(' + L[i].key + ')').sort().join(' x ') }); }
    const most = Math.max(...pts.map((q) => q.lines.size)), angles = [...new Set(X.map((x) => x.angle.toFixed(3)))];
    // the picture on the pillow: a line n.x = e of a class of length len goes to n.x = e + (D/len) Z under the lattice and to
    // n.x = -e under the half turn about P, so its orbit is e mod D/len folded by the sign; each orbit is a closed curve
    const curves = pl.ks.map((k) => { const per = pl.D / pl.W.classes[k].len, keys = new Set(); for (const l of L) if (l.k === k) { const r = ((l.e % per) + per) % per; keys.add(Math.min(r, per - r).toFixed(5)); } return { key: pl.W.classes[k].key, curves: keys.size }; });
    const byPair = {}; for (const o of orbits.values()) byPair[o.pair] = (byPair[o.pair] || 0) + 1;
    const V = orbits.size, E = 2 * V;                                              // each crossing orbit cuts two curves once
    pillowPicture = { curvesPerClass: curves, crossingOrbits: V, crossingOrbitsByPairOfClasses: byPair, edges: E, faces: 2 - V + E, how: 'faces = 2 - V + E (the pillow is a sphere); the cone points lie on no line, one in each of the faces around them' };
    // each orbit of crossings: the half turn about it keeps the lines (each class onto itself) and the cone points, and is not in the pillow's group
    const hidden = [...orbits.values()].map((o) => { const g = halfTurnAbout(o.p), k = keeps(pl, L, g, 3.2), [a, b] = latOf(pl, o.p); return { lattice: [r5(a), r5(b)], what: o.what, lines: o.lines, keepsLines: k.ok, eachClassToItself: k.sameClass, linesTested: k.tested, conePoints: k.ok ? permText(k.perm) : k.why, inPillowGroup: isMult(2 * a, 1) && isMult(2 * b, 1) }; });
    const spacing = pl.ks.map((k) => pl.D / (2 * pl.W.classes[k].len));
    const parity = partsByParity(pl);
    const D = drawFlat({ pl, L, X, H, half: HALF, rule: 'pile', rings: pts.map((q) => q.p), label: 'The same three classes drawn half way between the rows of cone points: the kagome lines; every crossing, ringed, is the centre of a hidden half turn.' });
    const f = { sig: '2222', state: pl.state, placement: 'half way between (weave.js option between)', rule: 'pile, the page\'s order', classes: classInfo(pl), colourCheck: { partOfOnTheseLines: pl.ks.map((k) => pl.type.get(k).partOfHere), byParityOfLines: parity, agree: parity.every((q, i) => q.consistent && q.rank === pl.type.get(pl.ks[i]).rank) },
      crossings: D.patches, crossingPoints: { orbitsPerPillow: orbits.size, mostLinesThroughOnePoint: most, generalPosition: most === 2, anglesDeg: angles, spacing: spacing.map(r5), pointsInPicture: pts.filter((q) => Math.abs(q.p[0]) < H && Math.abs(q.p[1]) < H).length, allAtHiddenCentres: [...orbits.values()].every((o) => o.what === 'hidden centre') },
      hiddenCentres: hidden, onThePillow: pillowPicture, woven: 0, leftAsPile: 0, unresolved: 0, halfWidth: HALF,
      note: 'Each crossing is a point of a quarter of the lattice that is not a cone point; the half turn about it carries every line to a line of its own class and exchanges the cone points in pairs, and is not in the pillow\'s group: a hidden symmetry. On the page, partOf finds no cone point on these lines and would colour them PLAIN grey; here the colour is that of the same class through the cone points, which parts the cone points the same way (checked by the parity of lines).' };
    panels.push(['flat2222-between', D.svg, f]);
    kagomeLines = L; kagomeX = X;
  }
  // kagome: the between-lines woven in a cycle by type
  {
    const pl = bet, L = kagomeLines, X = kagomeX.map((x) => ({ ...x }));
    ruleFlat.cycle(pl, L, X, 1);
    const Y = kagomeX.map((x) => ({ ...x })), o = [0.0137, 0.0211];
    ruleFlat.alternating(pl, L, Y, o);
    const agree = X.filter((x, q) => x.over === Y[q].over).length;
    const def = defectsFlat(L, X.filter((x) => Math.abs(x.p[0]) < 7 && Math.abs(x.p[1]) < 7));
    const cone = pl.cones.find((c) => c.f !== 0 && Math.hypot(...c.p) < 1.2) || pl.cones.find((c) => c.f === 0);
    const hc = pointsOf(X).map((q) => q.p).sort((a, b) => Math.hypot(...a) - Math.hypot(...b))[0];
    const motions = [
      ['translation by v1 (pillow)', shiftBy(pl.v1)], ['translation by v2 (pillow)', shiftBy(pl.v2)], ['half turn about P (pillow)', halfTurnAbout([0, 0])], ['half turn about ' + NAMES[cone.f] + ' (pillow)', halfTurnAbout(cone.p)],
      ['translation by v1/2 (hidden)', shiftBy([pl.v1[0] / 2, pl.v1[1] / 2])], ['translation by v2/2 (hidden)', shiftBy([pl.v2[0] / 2, pl.v2[1] / 2])], ['half turn about the crossing nearest P (hidden)', halfTurnAbout(hc)],
    ];
    const eps = motions.map(([name, g]) => { const a = actionFlat(L, X, g, o, 3); return { motion: name, eps: a.eps, det: a.det, kappa: a.kappa, detTimesKappa: a.det * a.kappa, crossingsTested: a.crossingsTested, lost: a.lost }; });
    const rho = triangleClearance(L, X, HALF, 2);
    // the weave on the pillow: which class is on top at the crossings of each orbit, and at the two orbits of each pair of classes
    const tops = {};
    for (const x of X) { if (Math.hypot(...x.p) > 3) continue; const pair = ['(' + L[x.i].key + ')', '(' + L[x.j].key + ')'].sort().join(' x '), orb = placeOf(pl, x.p).key; ((tops[pair] ||= {})[orb] ||= new Set()).add('(' + L[x.over].key + ')'); }
    const pairTops = Object.fromEntries(Object.entries(tops).map(([pair, byOrb]) => [pair, [...new Set(Object.values(byOrb).flatMap((s) => [...s]))]]));
    const oneTopPerOrbit = Object.values(tops).every((byOrb) => Object.values(byOrb).every((s) => s.size === 1));
    const unwoven = Object.values(pairTops).filter((t) => t.length === 1).map((t) => t[0]);
    const cyclicOnPillow = unwoven.length === 3 && new Set(unwoven).size === 3;
    const onThePillow = { ...pillowPicture, oneTopPerCrossingOrbit: oneTopPerOrbit, topAtTheCrossingsOfEachPair: pairTops, pairsWoven: Object.values(pairTops).filter((t) => t.length > 1).length,
      kind: cyclicOnPillow ? 'cyclic: no pair woven, each class over the next at both of their crossings: on the pillow this is the octahedral arrangement of the oct- panels (3 curves pairwise crossing twice, 8 faces, a cone point in every other face) with the cyclic interlacing, the Borromean rings, one of the 8 interlacings the three hidden half turns keep' : 'not cyclic' };
    const D = drawFlat({ pl, L, X, H, half: HALF, rule: 'cycle', label: 'The kagome lines woven in a cycle by type, blue over vermilion over purple over blue: the triaxial weave.' });
    const f = { sig: '2222', state: pl.state, placement: 'half way between', rule: 'cycle(+1): type s over type t iff (s - t + 3) % 3 == 2: blue over vermilion, vermilion over purple, purple over blue', classes: classInfo(pl),
      equalsAlternating: { crossings: X.length, agreeWithCheckerboard: agree, disagree: X.length - agree, verdict: agree === X.length ? 'the checkerboard rule itself' : agree === 0 ? 'the checkerboard rule with the other sign' : 'NOT the checkerboard rule' },
      defects: def, epsilon: eps, epsilonIsDetKappa: eps.every((e) => e.eps === e.detTimesKappa), descends: eps.filter((e) => /pillow/.test(e.motion)).every((e) => e.eps === 1), onThePillow,
      rho: { least: r5(rho.rho), triangles: rho.triangles, at: 'inradius / half-width, the kagome\'s triangles, half-width ' + HALF }, crossings: D.patches, woven: D.patches, leftAsPile: 0, unresolved: 0, halfWidth: HALF,
      note: 'Along every strand the crossings go over, under, over: the triaxial (kagome) weave. Its sides do not change under the pillow\'s group (epsilon +1 on its generators): the weave is a picture on the pillow; nor under the hidden half turns and the translations by half the lattice (all three are type-preserving, and the rule reads types only).' };
    panels.push(['flat2222-kagome', D.svg, f]);
  }
  // --- the default square: the two shortest between-classes, plain weave
  {
    const pl = pillowOf(SQUARE, 2, true, R), L = pl.lines, X = crossingsFlat(L, R - 1), pts = pointsOf(X);
    const keysS = pl.ks.map((k) => pl.W.classes[k].key).sort().join(' ');
    if (keysS !== '0,1 1,0') throw new Error('square: the two shortest are ' + keysS);
    const o = [0.0137, 0.0211];
    ruleFlat.alternating(pl, L, X, o);
    const Z = X.map((x) => ({ ...x })); ruleFlat.cycle(pl, L, Z, 1);
    const cyc = Z.filter((z, q) => z.over === X[q].over).length;
    const def = defectsFlat(L, X.filter((x) => Math.abs(x.p[0]) < 7 && Math.abs(x.p[1]) < 7));
    const orbits = new Map();
    for (const q of pts) { const pc = placeOf(pl, q.p); if (!orbits.has(pc.key)) orbits.set(pc.key, { what: pc.what, lines: q.lines.size }); }
    const hc = pts[0].p, cone = pl.cones.filter((c) => c.f === 2).sort((a, b) => Math.hypot(...a.p) - Math.hypot(...b.p))[0];
    const motions = [
      ['translation by v1 (pillow)', shiftBy(pl.v1)], ['translation by v2 (pillow)', shiftBy(pl.v2)], ['half turn about P (pillow)', halfTurnAbout([0, 0])], ['half turn about R (pillow)', halfTurnAbout(cone.p)],
      ['translation by v1/2 (hidden)', shiftBy([pl.v1[0] / 2, pl.v1[1] / 2])], ['translation by (v1 + v2)/2 (hidden)', shiftBy([(pl.v1[0] + pl.v2[0]) / 2, (pl.v1[1] + pl.v2[1]) / 2])], ['half turn about the crossing nearest P (hidden)', halfTurnAbout(hc)],
    ];
    const eps = motions.map(([name, g]) => { const a = actionFlat(L, X, g, o, 3); return { motion: name, eps: a.eps, det: a.det, kappa: a.kappa, detTimesKappa: a.det * a.kappa, crossingsTested: a.crossingsTested, lost: a.lost }; });
    const D = drawFlat({ pl, L, X, H, half: HALF, rule: 'alternating', label: 'The square pillow 2222: its two shortest classes half way between, woven over and under by turns: the plain weave.' });
    const f = { sig: '2222', state: pl.state, placement: 'half way between', rule: 'alternating (the checkerboard rule, base point near P); with two types the cycle rule would be a pile (it agrees at ' + cyc + ' of ' + X.length + ' crossings)', classes: classInfo(pl),
      lattice: { v1: pl.v1.map(r5), v2: pl.v2.map(r5) }, crossings: D.patches, crossingPoints: { orbitsPerPillow: orbits.size, at: [...new Set([...orbits.values()].map((q) => q.what))], anglesDeg: [...new Set(X.map((x) => x.angle.toFixed(3)))], mostLinesThroughOnePoint: Math.max(...pts.map((q) => q.lines.size)) },
      defects: def, epsilon: eps, epsilonIsDetKappa: eps.every((e) => e.eps === e.detTimesKappa), descends: eps.filter((e) => /pillow/.test(e.motion)).every((e) => e.eps === 1),
      woven: D.patches, leftAsPile: 0, unresolved: 0, halfWidth: HALF,
      note: 'The plain weave is a picture on the square pillow (epsilon +1 on the pillow\'s generators). The hidden translation by half a lattice vector turns it over (epsilon -1); the hidden half turns about the crossings keep it.' };
    panels.push(['flat2222-square', D.svg, f]);
  }
  for (const [name, , f] of panels) facts.panels[name] = f;
  facts.shape = shape;
  return { panels, facts };
}

// ---------------------------------------------------------------------------------------------------------------
// THE OCTAHEDRAL ARRANGEMENT

const CIRC = ['A', 'B', 'C'];
const PAIRS = [[0, 1], [1, 2], [0, 2]];                    // AB, BC, AC; the third circle of a pair: 3 - i - j
const third = (i, j) => 3 - i - j;

/** A circle-circle crossing: the two points (math coordinates). */
function circleMeet(c1, r1, c2, r2) {
  const dx = c2[0] - c1[0], dy = c2[1] - c1[1], d = Math.hypot(dx, dy), a = (r1 * r1 - r2 * r2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
  const mx = c1[0] + (a * dx) / d, my = c1[1] + (a * dy) / d;
  return [[mx - (h * dy) / d, my + (h * dx) / d], [mx + (h * dy) / d, my - (h * dx) / d]];
}
const inside = (C, q) => Math.hypot(q[0] - C.c[0], q[1] - C.c[1]) < C.r;
const ccwTangent = (C, q) => [-(q[1] - C.c[1]) / C.r, (q[0] - C.c[0]) / C.r];

/**
 * An arrangement of three circles: its six crossings, each named by its pair and by whether it lies inside the
 * third circle ('in') or not ('out'); faces by membership (mA, mB, mC); the dots' faces.
 */
function arrangementOf(circles, dots) {
  const X = [];
  for (const [i, j] of PAIRS) for (const p of circleMeet(circles[i].c, circles[i].r, circles[j].c, circles[j].r)) X.push({ i, j, p, side: inside(circles[third(i, j)], p) ? 'in' : 'out' });
  for (const [i, j] of PAIRS) { const s = X.filter((x) => x.i === i && x.j === j).map((x) => x.side).sort().join(); if (s !== 'in,out') throw new Error('a pair does not have one crossing inside the third circle and one outside'); }
  const name = (x) => CIRC[x.i] + CIRC[x.j] + ':' + x.side;
  X.forEach((x) => { x.name = name(x); });
  const memb = (q) => circles.map((C) => (inside(C, q) ? 1 : 0));
  const dotFaces = dots.map((d) => (d.at === Infinity ? [0, 0, 0] : memb(d.p)));
  return { circles, X, memb, dotFaces };
}
/** The face with membership m: its vertex on each pair (the crossing whose side of the third circle is m's). */
const faceVerts = (arr, m) => PAIRS.map(([i, j]) => arr.X.find((x) => x.i === i && x.j === j && x.side === (m[third(i, j)] ? 'in' : 'out')));
const FACES = [];
for (let b = 0; b < 8; b++) FACES.push([(b >> 2) & 1, (b >> 1) & 1, b & 1]);
const isEmptyFace = (m) => (m[0] + m[1] + m[2]) % 2 === 1;  // the cone points sit in the faces of even membership

// interlacings: over[name] = index of the circle on top at that crossing; w (0..63) by bits over the crossings in
// the order of NAMES6 (bit 1: the pair's first circle on top)
const NAMES6 = ['AB:out', 'AB:in', 'BC:out', 'BC:in', 'AC:out', 'AC:in'];
const overOf = (w) => Object.fromEntries(NAMES6.map((n, b) => { const [i, j] = [CIRC.indexOf(n[0]), CIRC.indexOf(n[1])]; return [n, (w >> b) & 1 ? i : j]; }));
const wOf = (over) => NAMES6.reduce((w, n, b) => w | ((over[n] === CIRC.indexOf(n[0]) ? 1 : 0) << b), 0);

function kindOf(over) {
  const pairState = PAIRS.map(([i, j]) => { const a = over[CIRC[i] + CIRC[j] + ':out'], b = over[CIRC[i] + CIRC[j] + ':in']; return a !== b ? 'woven' : a; });
  const woven = pairState.filter((s) => s === 'woven').length;
  if (woven === 0) {
    // above[i][j]: i over j at both crossings
    const above = (i, j) => pairState[PAIRS.findIndex((p) => p.includes(i) && p.includes(j))] === i;
    const cyc = (above(0, 1) && above(1, 2) && above(2, 0)) || (above(1, 0) && above(2, 1) && above(0, 2));
    if (cyc) return { key: 'cyclic', woven };
    const height = [0, 1, 2].map((i) => [0, 1, 2].filter((j) => j !== i && above(i, j)).length);
    return { key: 'pile', woven, order: [0, 1, 2].sort((a, b) => height[b] - height[a]).map((i) => CIRC[i]).join(' > ') };
  }
  if (woven === 1) {
    const q = pairState.findIndex((s) => s === 'woven'), [i, j] = PAIRS[q], k = third(i, j);
    const stateWith = (u) => pairState[PAIRS.findIndex((p) => p.includes(k) && p.includes(u))];
    const overI = stateWith(i) === k, overJ = stateWith(j) === k;
    if (overI && overJ) return { key: 'pair-apart', woven, apart: CIRC[k] + ' over both' };
    if (!overI && !overJ) return { key: 'pair-apart', woven, apart: CIRC[k] + ' under both' };
    return { key: 'pair-between', woven, apart: CIRC[k] + ' between' };
  }
  return { key: woven === 2 ? 'chain' : 'all-woven', woven };
}
/** The triangle of face m is cyclic iff its three crossings say A > B > C > A or the reverse. */
function cyclicFace(arr, over, m) {
  const v = faceVerts(arr, m), top = (i, j) => over[v.find((x) => x.i === Math.min(i, j) && x.j === Math.max(i, j)).name];
  const ab = top(0, 1), bc = top(1, 2), ca = top(0, 2);
  return (ab === 0 && bc === 1 && ca === 2) || (ab === 1 && bc === 2 && ca === 0);
}
/** The diagram of an interlacing for the bracket (circles counterclockwise), its writhe, and the linking numbers of the pairs. */
function circleDiagram(arr, over) {
  const { circles, X } = arr, edges = [], crossings = [], port = new Map(), sgn = [];
  X.forEach((x, k) => {
    const ti = ccwTangent(circles[x.i], x.p), tj = ccwTangent(circles[x.j], x.p);
    const hs = [{ id: 4 * k, c: x.i, d: ti, out: true }, { id: 4 * k + 1, c: x.i, d: ti.map((v) => -v), out: false }, { id: 4 * k + 2, c: x.j, d: tj, out: true }, { id: 4 * k + 3, c: x.j, d: tj.map((v) => -v), out: false }];
    hs.sort((a, b) => Math.atan2(a.d[1], a.d[0]) - Math.atan2(b.d[1], b.d[0]));
    if (hs[0].c !== hs[2].c) throw new Error('ports do not alternate');
    const o = over[x.name];
    crossings.push({ q: hs.map((h) => h.id), over: hs[0].c === o ? 0 : 1 });
    for (const h of hs) port.set(k + ':' + h.c + ':' + (h.out ? 'out' : 'in'), h.id);
    const tOver = o === x.i ? ti : tj, tUnder = o === x.i ? tj : ti;
    sgn.push(det2(tOver, tUnder) > 0 ? 1 : -1);
  });
  circles.forEach((C, ci) => {
    const on = X.map((x, k) => ({ x, k })).filter((u) => u.x.i === ci || u.x.j === ci).sort((a, b) => Math.atan2(a.x.p[1] - C.c[1], a.x.p[0] - C.c[0]) - Math.atan2(b.x.p[1] - C.c[1], b.x.p[0] - C.c[0]));
    on.forEach((u, s) => { const v = on[(s + 1) % on.length]; edges.push([port.get(u.k + ':' + ci + ':out'), port.get(v.k + ':' + ci + ':in')]); });
  });
  const lk = PAIRS.map(([i, j]) => X.reduce((s, x, k) => s + (x.i === i && x.j === j ? sgn[k] : 0), 0) / 2);
  return { D: { ports: 4 * X.length, edges, crossings, free: 0 }, writhe: sgn.reduce((a, b) => a + b, 0), lk };
}
/** Along each circle (counterclockwise) its four crossings: neighbours where it is over at both or under at both. */
function defectsCircles(arr, over) {
  let bad = 0, pairs = 0;
  arr.circles.forEach((C, ci) => {
    const on = arr.X.filter((x) => x.i === ci || x.j === ci).sort((a, b) => Math.atan2(a.p[1] - C.c[1], a.p[0] - C.c[0]) - Math.atan2(b.p[1] - C.c[1], b.p[0] - C.c[0]));
    on.forEach((x, s) => { const y = on[(s + 1) % on.length]; pairs++; if ((over[x.name] === ci) === (over[y.name] === ci)) bad++; });
  });
  return { bad, pairs };
}

// the rules of the SPEC's section 4 on this arrangement (types: circle A is type 0, B 1, C 2: checked below)
function ruleDirection(arr, feature, sign) {
  const { circles, X } = arr, fm = arr.dotFaces[feature], over = {}, leaving = [];
  const orient = circles.map((C, ci) => (fm[ci] ? 1 : -1));        // the feature on the left: counterclockwise if it is inside
  for (const x of X) {
    const ti = ccwTangent(circles[x.i], x.p).map((v) => v * orient[x.i]), tj = ccwTangent(circles[x.j], x.p).map((v) => v * orient[x.j]);
    const iOver = sign * det2(ti, tj) > 0;
    over[x.name] = iOver ? x.i : x.j;
    // is the band on top leaving the other's feature side? (the normal of circle c toward its feature side)
    const toSide = (c) => { const C = circles[c], u = [(x.p[0] - C.c[0]) / C.r, (x.p[1] - C.c[1]) / C.r]; return fm[c] ? u.map((v) => -v) : u; };
    const top = iOver ? x.i : x.j, other = iOver ? x.j : x.i, tTop = iOver ? ti : tj;
    leaving.push(dot2(tTop, toSide(other)) < 0);
  }
  return { over, leaving: leaving.every(Boolean) ? 'leaving' : leaving.every((v) => !v) ? 'entering' : 'mixed' };
}
function ruleCycle(arr, type, sign) { const over = {}; for (const x of arr.X) { const s = type[x.i], t = type[x.j], iOver = (s - t + 3) % 3 === 2; over[x.name] = (sign > 0) === iOver ? x.i : x.j; } return over; }
function rulePile(arr, order) { const over = {}; for (const x of arr.X) over[x.name] = order.indexOf(x.i) > order.indexOf(x.j) ? x.i : x.j; return over; }  // order: bottom first
/** The checkerboard rule with the base point o (math coordinates), as for lines: the circle that turns counterclockwise onto the other through the faces of colour 0 is on top. */
function ruleAlternating(arr, o) {
  const over = {}, par0 = arr.memb(o).reduce((a, b) => a + b, 0) % 2;
  for (const x of arr.X) {
    const ti = ccwTangent(arr.circles[x.i], x.p), tj = ccwTangent(arr.circles[x.j], x.p);
    const rays = [{ c: x.i, d: ti }, { c: x.i, d: ti.map((v) => -v) }, { c: x.j, d: tj }, { c: x.j, d: tj.map((v) => -v) }].sort((a, b) => Math.atan2(a.d[1], a.d[0]) - Math.atan2(b.d[1], b.d[0]));
    for (let q = 0; q < 4; q++) {
      const r1 = rays[q], r2 = rays[(q + 1) % 4], bis = [r1.d[0] + r2.d[0], r1.d[1] + r2.d[1]], nb = Math.hypot(...bis);
      const pt = [x.p[0] + (1e-4 * bis[0]) / nb, x.p[1] + (1e-4 * bis[1]) / nb];
      if ((arr.memb(pt).reduce((a, b) => a + b, 0) + par0) % 2 === 0) { over[x.name] = r1.c; break; }   // r1 turns counterclockwise onto r2 through this colour-0 sector
    }
  }
  return over;
}
function ruleBinder(arr, type, binderType, top, sign) {
  const dir = ruleDirection(arr, 0, sign).over, over = {};
  for (const x of arr.X) {
    const ti = type[x.i], tj = type[x.j];
    if (ti === binderType) over[x.name] = top ? x.i : x.j; else if (tj === binderType) over[x.name] = top ? x.j : x.i; else over[x.name] = dir[x.name];
  }
  return over;
}

/** The exact picture: the coordinate great circles projected from the centre of the octant (+,+,+). */
function exactModel() {
  const N = [1, 1, 1].map((x) => x / Math.sqrt(3)), e1 = [1, -1, 0].map((x) => x / Math.sqrt(2)), e2 = [-1, -1, 2].map((x) => x / Math.sqrt(6));
  const d3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const sig = (X) => { const t = 1 / (1 - d3(X, N)), Y = X.map((x, i) => N[i] + t * (x - N[i])); return [d3(Y, e1), d3(Y, e2)]; };
  const unsig = (q) => { const Y = [0, 1, 2].map((i) => q[0] * e1[i] + q[1] * e2[i]), s = 2 / (q[0] * q[0] + q[1] * q[1] + 1); return Y.map((y, i) => N[i] + s * (y - N[i])); };
  const gc = (axis, ph) => { const a = Math.cos(ph), b = Math.sin(ph); return axis === 0 ? [0, a, b] : axis === 1 ? [a, 0, b] : [a, b, 0]; };
  const circles = [0, 1, 2].map((ax) => {
    const P3 = [0.3, 2.1, 4.4].map((ph) => sig(gc(ax, ph))), [p, q, r] = P3;
    const d = 2 * (p[0] * (q[1] - r[1]) + q[0] * (r[1] - p[1]) + r[0] * (p[1] - q[1]));
    const ux = ((p[0] ** 2 + p[1] ** 2) * (q[1] - r[1]) + (q[0] ** 2 + q[1] ** 2) * (r[1] - p[1]) + (r[0] ** 2 + r[1] ** 2) * (p[1] - q[1])) / d;
    const uy = ((p[0] ** 2 + p[1] ** 2) * (r[0] - q[0]) + (q[0] ** 2 + q[1] ** 2) * (p[0] - r[0]) + (r[0] ** 2 + r[1] ** 2) * (q[0] - p[0])) / d;
    const C = { c: [ux, uy], r: Math.hypot(p[0] - ux, p[1] - uy) };
    let worst = 0; for (let k = 0; k < 64; k++) { const z = sig(gc(ax, k * 0.0982)); worst = Math.max(worst, Math.abs(Math.hypot(z[0] - C.c[0], z[1] - C.c[1]) - C.r)); }
    if (worst > 1e-9) throw new Error('a projected great circle is not round');
    return C;
  });
  const cen = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].map((v) => v.map((x) => x / Math.sqrt(3)));
  const dots = cen.map((v, f) => (f === 0 ? { f, at: Infinity, X: v } : { f, p: sig(v), X: v }));
  const arr = arrangementOf(circles, dots);
  // the crossings are the images of +-e_x, +-e_y, +-e_z
  const E = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  for (const x of arr.X) if (!E.some((v) => Math.hypot(...sig(v).map((u, i) => u - x.p[i])) < 1e-9)) throw new Error('a crossing is not the image of a coordinate point');
  // the half turns about the axes, as maps of the plane: where they send each crossing (by name), each circle, each cone point
  const turns = [0, 1, 2].map((axis) => {
    const R = (X) => X.map((v, i) => (i === axis ? v : -v)), g = (q) => sig(R(unsig(q)));
    const perm = {};
    for (const x of arr.X) { const q = g(x.p), y = arr.X.find((u) => Math.hypot(u.p[0] - q[0], u.p[1] - q[1]) < 1e-9); if (!y) throw new Error('a half turn carries a crossing off the crossings'); perm[x.name] = y.name; }
    for (let ci = 0; ci < 3; ci++) for (let k = 0; k < 24; k++) { const z = g(sig(gc(ci, k * 0.26 + 0.1))), C = circles[ci]; if (Math.abs(Math.hypot(z[0] - C.c[0], z[1] - C.c[1]) - C.r) > 1e-9) throw new Error('a half turn does not keep a circle'); }
    const dotPerm = cen.map((v) => { const w = R(v); return cen.findIndex((u) => Math.hypot(u[0] - w[0], u[1] - w[1], u[2] - w[2]) < 1e-12); });
    return { axis: 'xyz'[axis], perm, dotPerm };
  });
  return { arr, turns, circles, dots, ratio: Math.hypot(...circles[0].c) / circles[0].r };
}

/** The drawn picture: three circles of radius 1 with centres at 0.6 in the directions 150, 30, 270 degrees (A, B, C), as the exact picture has them. */
function drawnModel(cr = 0.6) {
  const circles = [150, 30, 270].map((deg) => ({ c: [cr * Math.cos((deg * Math.PI) / 180), cr * Math.sin((deg * Math.PI) / 180)], r: 1 }));
  // the cone points: P above everything (the outer face), Q, R, S at the centres of the largest discs in their lenses
  const lensCentre = (m) => {
    let best = null;
    for (let x = -1.6; x <= 1.6; x += 0.01) for (let y = -1.8; y <= 1.8; y += 0.01) {
      const q = [x, y], mm = circles.map((C) => (inside(C, q) ? 1 : 0));
      if (mm.join() !== m.join()) continue;
      const d = Math.min(...circles.map((C) => Math.abs(Math.hypot(q[0] - C.c[0], q[1] - C.c[1]) - C.r)));
      if (!best || d > best.d) best = { p: q, d };
    }
    return best;
  };
  const lens = { 1: [0, 1, 1], 2: [1, 0, 1], 3: [1, 1, 0] };      // Q in BC, R in AC, S in AB (as the exact picture has them)
  const dots = [{ f: 0, at: Infinity, p: null }, ...[1, 2, 3].map((f) => ({ f, ...lensCentre(lens[f]) }))];
  return { circles, dots, arr: arrangementOf(circles, dots) };
}

function octFacts() {
  const ex = exactModel(), dr = drawnModel();
  // the two pictures agree: the cone points' faces, and every face's vertices by name
  const facesOf = (arr) => FACES.map((m) => m.join('') + ':' + faceVerts(arr, m).map((x) => x.name).join('/')).join(' ');
  if (facesOf(ex.arr) !== facesOf(dr.arr)) throw new Error('the two pictures have different faces');
  const exDots = ex.arr.dotFaces.map((m) => m.join('')).join(' '), drDots = dr.arr.dotFaces.map((m) => m.join('')).join(' ');
  if (exDots !== drDots || exDots !== '000 011 101 110') throw new Error('cone points: exact ' + exDots + ', drawn ' + drDots);
  // the types: what each circle parts (P outside every circle)
  const type = [0, 1, 2].map((ci) => { let mask = 0; ex.arr.dotFaces.forEach((m, f) => { if (m[ci]) mask |= 1 << f; }); return rankOf({ sep: true, mask }, 4); });
  if (type.join() !== '0,1,2') throw new Error('types of A, B, C: ' + type);
  const brCache = new Map();
  const study = (arr, over) => {
    const { D, writhe, lk } = circleDiagram(arr, over), br = bracket(D);
    const cyc = FACES.map((m) => ({ m: m.join(''), empty: isEmptyFace(m), cyclic: cyclicFace(arr, over, m) }));
    return { br, key: bracketKey(br), jones: polyText(jones(br, writhe)), writhe, lk, cyc, defects: defectsCircles(arr, over) };
  };
  const rows = [];
  for (let w = 0; w < 64; w++) {
    const over = overOf(w), k = kindOf(over), a = study(ex.arr, over), b = study(dr.arr, over);
    if (a.key !== b.key || a.lk.join() !== b.lk.join() || a.writhe !== b.writhe || JSON.stringify(a.cyc) !== JSON.stringify(b.cyc)) throw new Error('the two pictures disagree at interlacing ' + w);
    const kept = ex.turns.map((t) => NAMES6.every((n) => over[t.perm[n]] === over[n]));
    rows.push({ w, over, kind: k, ...a, kept });
  }
  // the references: standard diagrams of the candidate links
  const spanOf = (br) => Math.max(...br.keys()) - Math.min(...br.keys());
  const ref = (name, n, word, extra = 0) => { const D = braidDiagram(n, word); D.free = extra; const br = bracket(D); return { name, how: `closure of the ${n}-strand braid ${word.length ? word.map((g) => 's' + Math.abs(g) + (g < 0 ? '^-1' : '')).join(' ') : '1'}`, key: bracketKey(br), jones: polyText(jones(br, D.writhe)), span: spanOf(br) }; };
  const refs = [
    ref('unlink of three rings', 3, []),
    ref('a Hopf link and a loose ring', 3, [1, 1]),
    ref('a chain of three (two Hopf links in a row)', 3, [1, 1, 2, 2]),
    ref('Borromean rings', 3, [1, -2, 1, -2, 1, -2]),
    ref('the torus link T(3,3): three rings linked pairwise, all crossings of one sign', 3, [1, 2, 1, 2, 1, 2]),
  ];
  // and the closed chain of three rings drawn alternating (three circles in a ring, each pair overlapping, no point in all three)
  {
    const circles = [90, 210, 330].map((deg) => ({ c: [1.1 * Math.cos((deg * Math.PI) / 180), 1.1 * Math.sin((deg * Math.PI) / 180)], r: 1 }));
    const X = [];
    for (const [i, j] of PAIRS) for (const p of circleMeet(circles[i].c, circles[i].r, circles[j].c, circles[j].r)) X.push({ i, j, p, name: CIRC[i] + CIRC[j] + ':' + X.length });
    const arr = { circles, X, memb: (q) => circles.map((C) => (inside(C, q) ? 1 : 0)) };
    if (circles.every((C) => inside(C, [0, 0]))) throw new Error('the ring of circles has a common point');
    const over = ruleAlternating(arr, [0, 3]), { D, writhe, lk } = circleDiagram(arr, over), br = bracket(D);
    const span = spanOf(br);
    refs.push({ name: 'three rings linked pairwise in a ring, drawn alternating (a reduced alternating diagram of 6 crossings: its bracket spans ' + span + ' = 4 x 6, so it has 6 crossings at least)', how: 'three unit circles with centres 1.1 from the middle, the checkerboard rule', key: bracketKey(br), jones: polyText(jones(br, writhe)), lk, span });
  }
  const nameOf = (key) => { const r = refs.filter((q) => q.key === key); return r.length ? r.map((q) => q.name).join(' = ') : 'no reference matches'; };
  // tally by kind
  const ORDER = ['pile', 'cyclic', 'pair-apart', 'pair-between', 'chain', 'all-woven'];
  const LABEL = { pile: 'a pile (no pair woven, an order by height)', cyclic: 'cyclic: no pair woven, each circle over the next', 'pair-apart': 'one pair woven, the third over both or under both', 'pair-between': 'one pair woven, the third between them', chain: 'two pairs woven', 'all-woven': 'all three pairs woven' };
  const EXPECT = { pile: 6, cyclic: 2, 'pair-apart': 12, 'pair-between': 12, chain: 24, 'all-woven': 8 };
  const kinds = ORDER.map((key) => {
    const rs = rows.filter((r) => r.kind.key === key), set = (f) => [...new Set(rs.map(f))].sort();
    const links = set((r) => nameOf(r.key));
    return { key, kind: LABEL[key], count: rs.length, expected: EXPECT[key], acyclicOnEmpty: rs.filter((r) => r.cyc.every((c) => !c.empty || !c.cyclic)).length, acyclicOnAll: rs.filter((r) => r.cyc.every((c) => !c.cyclic)).length,
      cyclicEmptyTriangles: set((r) => r.cyc.filter((c) => c.empty && c.cyclic).length), cyclicTrianglesWithAPoint: set((r) => r.cyc.filter((c) => !c.empty && c.cyclic).length),
      linkingNumbers: set((r) => r.lk.map(Math.abs).sort().join(',')), link: links.length === 1 ? links[0] : links, bracketClasses: set((r) => r.key).length, bracketSpan: set((r) => spanOf(r.br)),
      keptByAllThreeHalfTurns: rs.filter((r) => r.kept.every(Boolean)).length, keptByOneHalfTurnAtLeast: rs.filter((r) => r.kept.some(Boolean)).length, alternationDefects: set((r) => r.defects.bad) };
  });
  // the rules
  const dirs = [];
  for (let f = 0; f < 4; f++) for (const sign of [1, -1]) { const d = ruleDirection(dr.arr, f, sign), e = ruleDirection(ex.arr, f, sign), w = wOf(d.over); if (w !== wOf(e.over)) throw new Error('direction: the pictures disagree'); dirs.push({ feature: NAMES[f], sign, w, kind: kindOf(d.over).key, topBand: d.leaving }); }
  const piles = [];
  for (const order of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) piles.push(wOf(rulePile(dr.arr, order)));
  const binders = [];
  for (const bt of [0, 1, 2]) for (const top of [true, false]) for (const sign of [1, -1]) binders.push({ binder: CIRC[bt], top, sign, w: wOf(ruleBinder(dr.arr, type, bt, top, sign)) });
  const alt = [[0, 1.9], [0, 0], [0.75, 0.2], [-0.3, 0.65]].map((o) => { const w = wOf(ruleAlternating(dr.arr, o)); return { base: 'face ' + dr.arr.memb(o).join(''), w, kind: kindOf(overOf(w)).key }; });
  const rules = {
    direction: { interlacings: dirs, distinct: new Set(dirs.map((d) => d.w)).size, allAllWoven: dirs.every((d) => d.kind === 'all-woven'), exactlyTheAllWoven: [...new Set(dirs.map((d) => d.w))].sort((a, b) => a - b).join() === rows.filter((r) => r.kind.key === 'all-woven').map((r) => r.w).join(), topBandForSignPlus: [...new Set(dirs.filter((d) => d.sign > 0).map((d) => d.topBand))].join() },
    cycle: [1, -1].map((sign) => { const w = wOf(ruleCycle(dr.arr, type, sign)); return { sign, w, kind: kindOf(overOf(w)).key }; }),
    alternating: alt,
    pile: { orders: 6, distinct: new Set(piles).size, allPiles: piles.every((w) => kindOf(overOf(w)).key === 'pile') },
    clothAndBinder: { choices: binders.length, distinct: new Set(binders.map((b) => b.w)).size, kinds: [...new Set(binders.map((b) => kindOf(overOf(b.w)).key))], exactlyThePairApart: [...new Set(binders.map((b) => b.w))].sort((a, b) => a - b).join() === rows.filter((r) => r.kind.key === 'pair-apart').map((r) => r.w).join() },
  };
  const turns = ex.turns.map((t) => ({ axis: t.axis, conePoints: t.dotPerm.map((g, f) => (f < g ? NAMES[f] + '<->' + NAMES[g] : null)).filter(Boolean).join(', '), crossings: Object.entries(t.perm).filter(([a, b]) => a < b).map(([a, b]) => a + '<->' + b).join(', ') || 'none moved', fixed: Object.entries(t.perm).filter(([a, b]) => a === b).map(([a]) => a).join(', ') }));
  const keptAll = rows.filter((r) => r.kept.every(Boolean));
  return {
    ex, dr, type, rows, refs, kinds, rules, turns,
    summary: {
      interlacings: rows.length, acyclicOnTheFourEmptyTriangles: rows.filter((r) => r.cyc.every((c) => !c.empty || !c.cyclic)).length, acyclicOnAllEight: rows.filter((r) => r.cyc.every((c) => !c.cyclic)).length,
      keptByTheThreeHalfTurns: keptAll.length, keptByTheThreeHalfTurnsByKind: Object.fromEntries(ORDER.map((k) => [k, keptAll.filter((r) => r.kind.key === k).length]).filter(([, n]) => n)),
      keptByEachHalfTurn: ex.turns.map((t, q) => ({ axis: t.axis, kept: rows.filter((r) => r.kept[q]).length })),
    },
  };
}

// --- drawing the arrangement
function octLayout(dr) {
  // math coordinates (radius 1) to panel coordinates: scale s, the middle at (X0, Y0); P above the notch between A and B
  const r = 100, s = r, top = Math.max(...dr.circles.map((C) => C.c[1] + C.r));
  const pY = top + 0.2;                                   // P: above the tops of A and B, on the axis of symmetry
  const ys = [pY + 0.1, ...dr.circles.map((C) => C.c[1] - C.r - 0.13)], ymax = Math.max(...ys), ymin = Math.min(...ys);
  const Y0 = SIZE / 2 + (s * (ymax + ymin)) / 2, X0 = SIZE / 2;
  const toS = (q) => [X0 + s * q[0], Y0 - s * q[1]];
  return { s, toS, pAt: [0, pY] };
}
function drawOct({ fx, over, label, tinted = [], arrows = null }) {
  const { dr, type } = fx, arr = dr.arr, L = octLayout(dr), s = L.s, toS = L.toS, half = 8.5;
  const C = dr.circles.map((c, ci) => ({ c: toS(c.c), r: c.r * s, colour: PARTS[type[ci]] }));
  let body = groundRect();
  // tinted faces (under the bands): each a triangle of three circular arcs
  for (const m of tinted) {
    const v = faceVerts(arr, m), byPair = (i, j) => v.find((x) => x.i === i && x.j === j);
    const V = [byPair(0, 1), byPair(1, 2), byPair(0, 2)];                       // AB, BC, AC: sides B (AB->BC), C (BC->AC), A (AC->AB)
    const sides = [1, 2, 0];
    let d = 'M' + f2(toS(V[0].p)[0]) + ' ' + f2(toS(V[0].p)[1]);
    for (let q = 0; q < 3; q++) {
      const a = V[q], b = V[(q + 1) % 3], ci = sides[q], Cm = dr.circles[ci];
      const th0 = Math.atan2(a.p[1] - Cm.c[1], a.p[0] - Cm.c[0]), th1 = Math.atan2(b.p[1] - Cm.c[1], b.p[0] - Cm.c[0]);
      let dth = th1 - th0; while (dth <= -Math.PI) dth += 2 * Math.PI; while (dth > Math.PI) dth -= 2 * Math.PI;
      // of the two arcs from a to b, the one whose middle lies in the face (the other two circles as m has them)
      const mid = (t) => [Cm.c[0] + Cm.r * Math.cos(t), Cm.c[1] + Cm.r * Math.sin(t)], okMid = (t) => { const mm = arr.memb(mid(t)); return [0, 1, 2].every((k) => k === ci || mm[k] === m[k]); };
      let sweepMath = dth, ok = okMid(th0 + dth / 2);
      if (!ok) sweepMath = dth > 0 ? dth - 2 * Math.PI : dth + 2 * Math.PI;
      if (!okMid(th0 + sweepMath / 2)) throw new Error('no arc of the face');
      const large = Math.abs(sweepMath) > Math.PI ? 1 : 0, sweep = sweepMath > 0 ? 0 : 1;   // math counterclockwise is clockwise on the screen
      const pb = toS(b.p);
      d += `A${f2(Cm.r * s)} ${f2(Cm.r * s)} 0 ${large} ${sweep} ${f2(pb[0])} ${f2(pb[1])}`;
    }
    body += `<path fill="${TINT}" fill-opacity="${TINT_OPACITY}" d="${d}Z"/>\n`;
  }
  // the bands, in the page's pile (bottom first)
  for (const ci of [0, 1, 2].sort((a, b) => PILE_RANK(type[a]) - PILE_RANK(type[b]))) {
    const c = C[ci];
    body += `<circle cx="${f2(c.c[0])}" cy="${f2(c.c[1])}" r="${f2(c.r)}" fill="none" stroke="${edgeOf(c.colour)}" stroke-width="${f2(2 * RIM * half)}"/>\n`;
    body += `<circle cx="${f2(c.c[0])}" cy="${f2(c.c[1])}" r="${f2(c.r)}" fill="none" stroke="${c.colour}" stroke-width="${f2(2 * half)}"/>\n`;
  }
  // the patches: the upper band U over the lower band L at each crossing (curvilinear quadrilaterals cut by circles)
  const meetNear = (c1, r1, c2, r2, near) => { const pts = circleMeet([c1[0], -c1[1]], r1, [c2[0], -c2[1]], r2).map((p) => [p[0], -p[1]]); return pts.sort((a, b) => Math.hypot(a[0] - near[0], a[1] - near[1]) - Math.hypot(b[0] - near[0], b[1] - near[1]))[0]; };
  const arcTo = (cc, rr, from, to) => { const sw = det2([from[0] - cc[0], from[1] - cc[1]], [to[0] - cc[0], to[1] - cc[1]]) > 0 ? 1 : 0; return `A${f2(rr)} ${f2(rr)} 0 0 ${sw} ${f2(to[0])} ${f2(to[1])}`; };
  const quad = (U, Lb, a, b, near) => {
    const k = (sa, sb) => meetNear(Lb.c, Lb.r + sa * a, U.c, U.r + sb * b, near);
    const p1 = k(1, -1), p2 = k(1, 1), p3 = k(-1, 1), p4 = k(-1, -1);
    return `M${f2(p1[0])} ${f2(p1[1])}` + arcTo(Lb.c, Lb.r + a, p1, p2) + arcTo(U.c, U.r + b, p2, p3) + arcTo(Lb.c, Lb.r - a, p3, p4) + arcTo(U.c, U.r - b, p4, p1) + 'Z';
  };
  const order = arr.X.map((x, q) => q).sort((p, q) => PILE_RANK(type[over[arr.X[p].name]]) - PILE_RANK(type[over[arr.X[q].name]]) || p - q);
  for (const q of order) {
    const x = arr.X[q], u = over[x.name], l = u === x.i ? x.j : x.i, U = C[u], Lb = C[l], near = toS(x.p), [aG, aD, aC] = patchReach(half);
    body += `<path fill="${GROUND}" d="${quad(U, Lb, aG, RIM * half + GAP, near)}"/>\n`;
    body += `<path fill="${edgeOf(U.colour)}" d="${quad(U, Lb, aD, RIM * half, near)}"/>\n`;
    body += `<path fill="${U.colour}" d="${quad(U, Lb, aC, half, near)}"/>\n`;
  }
  // arrows: which way each circle runs (the direction rule orients each with P on its left)
  if (arrows) {
    for (let ci = 0; ci < 3; ci++) {
      const Cm = dr.circles[ci], u = [Cm.c[0] / Math.hypot(...Cm.c), Cm.c[1] / Math.hypot(...Cm.c)], q = [Cm.c[0] + Cm.r * u[0], Cm.c[1] + Cm.r * u[1]];
      const t = [-u[1] * arrows[ci], u[0] * arrows[ci]];                         // counterclockwise times the orientation (math)
      const Q = toS(q), T = [t[0], -t[1]], Nn = [-T[1], T[0]], a = 3.6, b = 5.6;
      for (const off of [-5.2, 5.2]) {                                             // a double chevron, centred on the band
        const c0 = [Q[0] + off * T[0], Q[1] + off * T[1]];
        const tip = [c0[0] + a * T[0], c0[1] + a * T[1]], w1 = [c0[0] - a * T[0] + b * Nn[0], c0[1] - a * T[1] + b * Nn[1]], w2 = [c0[0] - a * T[0] - b * Nn[0], c0[1] - a * T[1] - b * Nn[1]];
        body += `<path fill="none" stroke="#ffffff" stroke-width="2.60" stroke-linecap="round" stroke-linejoin="round" d="M${f2(w1[0])} ${f2(w1[1])}L${f2(tip[0])} ${f2(tip[1])}L${f2(w2[0])} ${f2(w2[1])}"/>\n`;
      }
    }
  }
  // the cone points and their names
  const pS = toS(L.pAt);
  body += dotEl(pS, 5) + labelEl([pS[0] + 14, pS[1]], 'P');
  const outward = { 1: 330, 2: 210, 3: 90 };
  for (const d of dr.dots.slice(1)) {
    const dir = (outward[d.f] * Math.PI) / 180, at = [d.p[0] - 0.05 * Math.cos(dir), d.p[1] - 0.05 * Math.sin(dir)], lab = [d.p[0] + 0.1 * Math.cos(dir), d.p[1] + 0.1 * Math.sin(dir)];
    body += dotEl(toS(at), 5) + labelEl(toS(lab), NAMES[d.f]);
  }
  body += frameRect();
  // the least clearance of the eight faces at this width: min over q in a face of max_i |d(q, circle i)| / half (panel units)
  const rho = FACES.map((m) => {
    let best = Infinity, bq = null;
    for (let X = 2; X < SIZE; X += 2) for (let Y = 2; Y < SIZE; Y += 2) {
      const q = [(X - L.toS([0, 0])[0]) / s, (L.toS([0, 0])[1] - Y) / s];
      if (arr.memb(q).join() !== m.join()) continue;
      const v = Math.max(...dr.circles.map((Cm) => Math.abs(Math.hypot(q[0] - Cm.c[0], q[1] - Cm.c[1]) - Cm.r))) * s / half;
      if (v < best) { best = v; bq = q; }
    }
    if (bq) { let step = 0.01; let q = bq; const F = (z) => (arr.memb(z).join() === m.join() ? Math.max(...dr.circles.map((Cm) => Math.abs(Math.hypot(z[0] - Cm.c[0], z[1] - Cm.c[1]) - Cm.r))) * s / half : Infinity); while (step > 1e-7) { let moved = false; for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) { const z = [q[0] + step * d[0], q[1] + step * d[1]]; if (F(z) < F(q)) { q = z; moved = true; } } if (!moved) step /= 2; } best = F(q); }
    return { face: m.join(''), empty: isEmptyFace(m), rho: best };
  });
  return { svg: svgDoc(label, body), half, rho };
}

function octPanels() {
  const fx = octFacts(), { dr, type, rows, refs } = fx, panels = [];
  const dirP = ruleDirection(dr.arr, 0, 1).over;
  const chain = { ...dirP, 'AB:out': 0, 'AB:in': 0 };                          // the direction panel with A put over B at both of their crossings
  const specs = [
    ['oct-pile', rulePile(dr.arr, [2, 1, 0]), 'pile, the page\'s order: blue over vermilion over purple (A > B > C)', 'Three circular bands, each pair crossing twice, piled: blue over vermilion over purple at every crossing.'],
    ['oct-borromean', ruleCycle(dr.arr, type, 1), 'cycle(+1): blue over vermilion, vermilion over purple, purple over blue', 'The three bands in a cycle, each over the next and under the one before: the Borromean rings; the four triangles without a cone point are all cyclic, tinted.'],
    ['oct-binder', ruleBinder(dr.arr, type, 2, true, 1), 'clothAndBinder(binder: purple, on top, sign +1): purple over both, blue and vermilion by direction(+1)', 'The purple band lies over both others, which go over and under each other: a Hopf link with a ring laid on top.'],
    ['oct-chain', chain, 'two pairs woven: blue and vermilion each woven with purple as direction(+1) has them, blue over vermilion at both of their crossings', 'Blue and vermilion each go over and under purple, blue lies over vermilion: a chain of three rings; one triangle without a cone point is cyclic, tinted.'],
    ['oct-direction', dirP, 'direction(+1) from P: each circle runs with P on its left (clockwise here); at a crossing the band entering the other circle, leaving the other\'s P-side, is on top', 'Each band runs with P on its left, as the arrows show; at every crossing the band that leaves the other band\'s P-side is on top: three rings linked pairwise; one triangle without a cone point is cyclic, tinted.'],
  ];
  for (const [name, over, rule, label] of specs) {
    const w = wOf(over), row = rows[w], k = kindOf(over);
    const tinted = FACES.filter((m) => isEmptyFace(m) && cyclicFace(dr.arr, over, m));
    const D = drawOct({ fx, over, label, tinted, arrows: name === 'oct-direction' ? dr.circles.map((C, ci) => (dr.arr.dotFaces[0][ci] ? 1 : -1)) : null });
    const ref = refs.filter((q) => q.key === row.key).map((q) => q.name);
    const f = { sig: 'schematic: three simple closed curves on a sphere with four cone points P, Q, R, S, one curve of each type', rule, w, crossingsOver: Object.fromEntries(NAMES6.map((n) => [n, CIRC[over[n]]])),
      classes: [0, 1, 2].map((ci) => ({ circle: CIRC[ci], type: type[ci], parts: TYPE_NAMES[type[ci]], colour: PARTS[type[ci]] })),
      kind: k.key + (k.order ? ' (' + k.order + ')' : k.apart ? ' (' + k.apart + ')' : ''), crossings: 6, woven: name === 'oct-pile' ? 0 : 6, leftAsPile: 0, unresolved: 0, defects: row.defects,
      linkingNumbers: { AB: row.lk[0], BC: row.lk[1], AC: row.lk[2], orientation: 'each circle counterclockwise' }, link: ref.length ? ref.join(' = ') : 'no reference matches', jones: row.jones,
      cyclicTriangles: { empty: row.cyc.filter((c) => c.empty && c.cyclic).map((c) => c.m), withAPoint: row.cyc.filter((c) => !c.empty && c.cyclic).map((c) => c.m) }, tinted: tinted.map((m) => m.join('')),
      keptByHalfTurns: fx.ex.turns.filter((t, q) => row.kept[q]).map((t) => 'about ' + t.axis), halfWidth: D.half, rho: { leastOverFaces: r5(Math.min(...D.rho.map((q) => q.rho))), leastOverEmptyFaces: r5(Math.min(...D.rho.filter((q) => q.empty).map((q) => q.rho))), byFace: D.rho.map((q) => ({ face: q.face, empty: q.empty, rho: r5(q.rho) })) },
      note: 'Faces are named by membership in A, B, C (1 inside): the cone points P, Q, R, S are in 000 (outer), 011, 101, 110; the four triangles without a cone point are 100, 010, 001, 111.' };
    panels.push([name, D.svg, f]);
  }
  return { panels, fx };
}

// ---------------------------------------------------------------------------------------------------------------
// main

const tests = selfTest();
const flat = flatPanels(), oct = octPanels();
fs.mkdirSync(FIG, { recursive: true }); fs.mkdirSync(FACTS, { recursive: true });
const sizes = {};
for (const [name, svg, f] of [...flat.panels, ...oct.panels]) {
  if (/\\\(/.test(svg)) throw new Error(name + ': TeX in an SVG');
  const bytes = Buffer.byteLength(svg);
  f.bytes = bytes;
  sizes[name] = bytes;
  fs.writeFileSync(path.join(FIG, name + '.svg'), svg);
  fs.writeFileSync(path.join(FIG, name + '.json'), JSON.stringify(f, null, 1) + '\n');
}
for (const [name, , f] of flat.panels) flat.facts.panels[name].bytes = f.bytes;
fs.writeFileSync(path.join(FACTS, 'flat2222.json'), JSON.stringify({ tool: 'tools/fig-schematic.mjs', engine: 'standalone/fenchel-nielsen/src (weave.js weave/linesOf, flat.js sceneFlat, weaving.js partOf/rankOf/PARTS)', ...flat.facts }, null, 1) + '\n');
const fx = oct.fx;
const octOut = {
  tool: 'tools/fig-schematic.mjs',
  arrangement: { circles: 3, crossings: 6, faces: 8, emptyTriangles: ['100', '010', '001', '111'], trianglesWithAPoint: { P: '000 (the outer face)', Q: '011', R: '101', S: '110' },
    exact: `the coordinate great circles of the unit sphere projected stereographically from the centre of the octant (+,+,+) (P at infinity): three circles of radius ${fx.ex.circles[0].r.toFixed(5)} with centres ${Math.hypot(...fx.ex.circles[0].c).toFixed(5)} from the middle (ratio ${fx.ex.ratio.toFixed(5)})`,
    drawn: 'three circles of radius 1 with centres 0.6 from the middle (A at 150 degrees, B at 30, C at 270): the same faces, cone points and crossings by name; every number below is computed on both pictures and they agree',
    types: { A: TYPE_NAMES[fx.type[0]] + ' ' + PARTS[fx.type[0]], B: TYPE_NAMES[fx.type[1]] + ' ' + PARTS[fx.type[1]], C: TYPE_NAMES[fx.type[2]] + ' ' + PARTS[fx.type[2]] } },
  ...fx.summary,
  kinds: fx.kinds,
  halfTurns: fx.turns,
  rules: fx.rules,
  references: fx.refs.map((r) => ({ name: r.name, how: r.how, jones: r.jones, bracketSpan: r.span })),
  method: {
    linkingNumbers: 'each circle oriented counterclockwise; a crossing is positive when (tangent of the upper, tangent of the lower) is positively oriented; lk = half the sum over the two crossings of a pair. Up to order and sign the linking numbers are 0,0,0 for the piles and for the cyclic kind, 0,0,1 for both one-pair kinds, 0,1,1 for two pairs woven, 1,1,1 for all three woven. They cannot tell the unlink from the Borromean rings (both 0,0,0), nor T(3,3) from the alternating ring of three rings linked pairwise (both 1,1,1, up to mirror image): the bracket tells both apart.',
    bracket: 'the Kauffman bracket of the diagram by the state sum over the 2^6 smoothings (A smoothing: opens the regions the upper strand sweeps turning counterclockwise), compared up to a unit +-A^n and mirror image with the brackets of the reference diagrams; Jones V(t) = (-A^3)^-w <D> at A = t^(-1/4). Self-test against known values: ' + tests.map((t) => t.name).join('; ') + '.',
    caveat: 'Equal brackets are necessary for two diagrams to be one link, not sufficient: each kind is named by the reference with its linking numbers and its bracket, and all interlacings of a kind have one bracket. Two names are also elementary: a pile is stacked flat rings (the unlink); in a one-pair kind the third ring bounds a flat disc missing the other two (the third ring over both or under both: lift it off; between them: the disc inside it or the one outside it, on the side where the woven pair crosses with the band above the third ring on top). Different brackets prove different links: the cyclic kind is not the unlink, and the all-woven kind (bracket span ' + fx.kinds.find((k) => k.key === 'all-woven').bracketSpan.join('/') + ' in A) is not the alternating ring of three (span ' + fx.refs[fx.refs.length - 1].span + ').',
  },
  interlacings: fx.rows.map((r) => ({ w: r.w, over: NAMES6.map((n) => CIRC[r.over[n]]).join(''), kind: r.kind.key, lk: r.lk, cyclicEmpty: r.cyc.filter((c) => c.empty && c.cyclic).map((c) => c.m), cyclicWithPoint: r.cyc.filter((c) => !c.empty && c.cyclic).map((c) => c.m), keptBy: fx.ex.turns.filter((t, q) => r.kept[q]).map((t) => t.axis).join('') })),
  interlacingKey: 'over: the circle on top at the crossings ' + NAMES6.join(', ') + ' (AB:in is the crossing of A and B inside C)',
};
fs.writeFileSync(path.join(FACTS, 'oct.json'), JSON.stringify(octOut, null, 1) + '\n');

console.log('bracket self-test:', tests.every((t) => t.ok) ? 'all ' + tests.length + ' pass' : 'FAIL');
console.log('sizes (bytes):', sizes);
console.log('oct summary:', JSON.stringify(fx.summary));
for (const k of fx.kinds) console.log(' ', k.key.padEnd(13), k.count, '(expected ' + k.expected + ')', 'acyclic empty', k.acyclicOnEmpty, 'all', k.acyclicOnAll, '| cyclic empty', k.cyclicEmptyTriangles.join('/'), 'with point', k.cyclicTrianglesWithAPoint.join('/'), '| lk', k.linkingNumbers.join(' '), '| kept by 3 turns', k.keptByAllThreeHalfTurns, '|', Array.isArray(k.link) ? k.link.join(' | ') : k.link);
console.log('rules:', JSON.stringify({ direction: { distinct: fx.rules.direction.distinct, allAllWoven: fx.rules.direction.allAllWoven, exactly: fx.rules.direction.exactlyTheAllWoven, top: fx.rules.direction.topBandForSignPlus }, cycle: fx.rules.cycle, alternating: fx.rules.alternating, pile: fx.rules.pile, binder: fx.rules.clothAndBinder }));
console.log('half turns:', JSON.stringify(fx.turns));
for (const r of fx.refs) console.log('ref', r.name, '|', r.jones);
for (const [name, , f] of flat.panels) console.log(name, JSON.stringify({ classes: f.classes.map((c) => `(${c.key}) ${c.len} ${c.parts} ${c.colour}`), crossings: f.crossings, crossingPoints: f.crossingPoints, defects: f.defects, rho: f.rho, eq: f.equalsAlternating, descends: f.descends, epsIsDetKappa: f.epsilonIsDetKappa }));
