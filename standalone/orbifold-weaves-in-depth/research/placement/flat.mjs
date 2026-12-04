// flat.mjs — the pillow 2222 with the page's own engine (weave.js weaveFlat / linesFlat), three ways of placing the
// lines of a class:
//   through   the lines through the cone points (the engine's default: each is two seals, segments between cone points)
//   between   the lines half way between the rows of cone points (opts.between: one closed geodesic for each class)
//   two-ply   both lines at the distance f * step on either side of every through-line (0 < f < 1/2; the engine has
//             no such option: the lines are made here from the engine's through-lines)
// For each: the orbits of crossing points under the group, how many lines pass through one point, and where the
// points are (a cone point; a hidden centre = a quarter-lattice point; neither).
//
//   node flat.mjs

import path from 'node:path';
import { weave, linesOf, bandOf } from './weavelab.mjs';

// (copy in orbifold-weaves-in-depth/research: the repo is the one this file sits in, four folders up; was a fixed path)
const REPO = process.env.AGF_REPO || path.resolve(import.meta.dirname, '../../../..');
const FN = path.join(REPO, 'standalone/fenchel-nielsen/src');
const { decode, encode } = await import(path.join(FN, 'model.js'));
const flat = await import(path.join(FN, 'flat.js'));
const f5 = (x) => x.toFixed(5);

/** The pillow at Length L and Twist tw, with what the study reads off it. */
function pillow(L, tw) {
  const m = decode(`k=2222&e=01.32_${L}_${tw}_0`);
  const fm = flat.modelOf(m.st), V = m.st.view, a = V[0], b = V[1], c = V[3], d = V[4], dt = a * d - b * c;
  const toModel = (p) => { const x = p[0] - V[2], y = p[1] - V[5]; return [(d * x - b * y) / dt, (-c * x + a * y) / dt]; };
  const D = fm.v1[0] * fm.v2[1] - fm.v1[1] * fm.v2[0];
  const lat = (q) => [(q[0] * fm.v2[1] - q[1] * fm.v2[0]) / D, (fm.v1[0] * q[1] - fm.v1[1] * q[0]) / D];   // q = al v1 + be v2
  return { m, fm, toModel, lat, D };
}
const frac = (x) => { const r = x - Math.floor(x + 1e-7); return r < 1e-7 ? 0 : r; };
/** A point of the picture: its place in the lattice (al, be), its orbit under the group (x ~ -x ~ x + lattice), and what it is. */
function place(P, p) {
  const [al, be] = P.lat(P.toModel(p));
  const k1 = [frac(al), frac(be)], k2 = [frac(-al), frac(-be)];
  const key = (k1[0] < k2[0] - 1e-6 || (Math.abs(k1[0] - k2[0]) < 1e-6 && k1[1] <= k2[1] + 1e-6) ? k1 : k2).map((x) => x.toFixed(5)).join(',');
  const isMult = (x, q) => Math.abs(x * q - Math.round(x * q)) < 1e-6;
  const what = isMult(al, 2) && isMult(be, 2) ? 'cone' : isMult(al, 4) && isMult(be, 4) ? 'centre' : 'plain';
  return { key, what };
}
/** The lines of the chosen classes within R: the engine's (through or between), or two plies made from its through-lines. */
function linesFor(P, { between = false, ply = 0, plyAbs = 0, pick = null, R = 5, opts = {} }) {
  const W = weave(P.m, null, { W0: 0.055, between, ...opts });
  const sight = W.classes.map((c, k) => k).filter((k) => bandOf(W, k).half > 0);
  const ks = pick ? pick.map((key) => W.classes.findIndex((c) => c.key === key)) : sight;
  if (ks.some((k) => k < 0)) throw new Error('no such class among ' + W.classes.map((c) => c.key).join(' '));
  let lines = linesOf(P.m, W, null, R + 1).filter((l) => ks.includes(l.k)).map((l) => ({ n: [-l.t[1], l.t[0]], c: -l.t[1] * l.p[0] + l.t[0] * l.p[1], k: l.k }));
  if (ply || plyAbs) {
    const out = [];
    for (const l of lines) { const step = W.D / (2 * W.classes[l.k].len), e = plyAbs || ply * step; out.push({ n: l.n, c: l.c + e, k: l.k }, { n: l.n, c: l.c - e, k: l.k }); }
    lines = out;
  }
  return { W, ks, lines, sight };
}
/** The crossing points within R, each with its lines; then orbits. */
function arrangement(P, lines, R = 3.2) {
  const pts = new Map();
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    const A = lines[i], B = lines[j], dt = A.n[0] * B.n[1] - A.n[1] * B.n[0];
    if (Math.abs(dt) < 1e-9) continue;
    const x = (A.c * B.n[1] - B.c * A.n[1]) / dt, y = (A.n[0] * B.c - B.n[0] * A.c) / dt;
    if (x * x + y * y > R * R) continue;
    const key = Math.round(x * 1e5) + ',' + Math.round(y * 1e5);
    let v = pts.get(key);
    if (!v) pts.set(key, v = { p: [x, y], lines: new Set(), angle: Math.acos(Math.min(1, Math.abs(A.n[0] * B.n[0] + A.n[1] * B.n[1]))) });
    v.lines.add(i); v.lines.add(j);
  }
  const orbits = new Map();
  for (const v of pts.values()) {
    const pl = place(P, v.p);
    let o = orbits.get(pl.key);
    if (!o) orbits.set(pl.key, o = { what: pl.what, mult: 0, classes: new Set(), rep: v.p });
    o.mult = Math.max(o.mult, v.lines.size);
    for (const i of v.lines) o.classes.add(lines[i].k);
  }
  return { pts, orbits };
}
function report(P, label, cfg) {
  const { W, ks, lines } = linesFor(P, cfg), A = arrangement(P, lines);
  const by = { cone: 0, centre: 0, plain: 0 }, mult = new Map();
  for (const o of A.orbits.values()) { by[o.what]++; const key = o.mult + ' lines' + (o.what === 'plain' ? '' : ' at a ' + (o.what === 'cone' ? 'cone point' : 'hidden centre')); mult.set(key, (mult.get(key) || 0) + 1); }
  const worst = Math.max(2, ...[...A.orbits.values()].map((o) => o.mult));
  const angles = new Map();
  for (const v of A.pts.values()) { const key = ((v.angle * 180) / Math.PI).toFixed(2); angles.set(key, (angles.get(key) || 0) + 1); }
  console.log(`  ${label}: classes ${ks.map((k) => '(' + W.classes[k].key + ') ' + W.classes[k].len.toFixed(4)).join(', ')}`);
  console.log(`    orbits of crossing points ${A.orbits.size}: at cone points ${by.cone}, at hidden centres ${by.centre}, elsewhere ${by.plain}; most lines through a point ${worst}; general position ${worst === 2}`);
  console.log(`    ${[...mult].sort().map(([k, n]) => n + ' x ' + k).join('; ')}`);
  if (cfg.angles) console.log(`    crossing angles: ${[...angles].sort().map(([a, n]) => a + '° x' + n).join(', ')}`);
  return { orbits: A.orbits.size, worst, by };
}

// 1. the default pillow (a square one: Length 2, Twist 0)
{
  const P = pillow(2, 0);
  console.log(`## 2222 default ${encode(P.m)}: lattice v1 = (${P.fm.v1.map(f5)}), v2 = (${P.fm.v2.map(f5)})`);
  report(P, 'through, all in sight', {});
  report(P, 'between, all in sight', { between: true });
  report(P, 'through, the two shortest', { pick: ['1,0', '0,1'] });
  report(P, 'between, the two shortest', { between: true, pick: ['1,0', '0,1'], angles: true });
  report(P, 'between, three of three types', { between: true, pick: ['1,0', '0,1', '1,1'], angles: true });
}
// 2. the regular tetrahedron: L^4 = 64 / 3, Twist 1/4
{
  const L = Math.pow(64 / 3, 0.25), P = pillow(L.toFixed(5), 0.25);
  console.log(`\n## 2222 at the regular tetrahedron ${encode(P.m)}: L = ${L.toFixed(6)}, v1 = (${P.fm.v1.map(f5)}), v2 = (${P.fm.v2.map(f5)}), |v2| = ${Math.hypot(...P.fm.v2).toFixed(5)}, |v2 - v1| = ${Math.hypot(P.fm.v2[0] - P.fm.v1[0], P.fm.v2[1] - P.fm.v1[1]).toFixed(5)}`);
  const g = linesFor(P, {});
  console.log(`  in sight by the page's rule: ${g.sight.map((k) => '(' + g.W.classes[k].key + ') ' + g.W.classes[k].len.toFixed(4)).join(', ')}`);
  const three = g.sight.slice(0, 3).map((k) => g.W.classes[k].key);
  report(P, 'through, the three shortest', { pick: three, angles: true });
  const r = report(P, 'between, the three shortest', { between: true, pick: three, angles: true });
  // the kagome test: three directions at 60 degrees, one spacing d, and the offsets c1 + c2 + c3 = d / 2 mod d for normals that add up to 0
  {
    const { W, ks, lines } = linesFor(P, { between: true, pick: three });
    const dirs = ks.map((k) => lines.find((l) => l.k === k).n);
    // orient the normals so that they add up to nothing
    const n0 = dirs[0]; let n1 = dirs[1], n2 = dirs[2], s1 = 1, s2 = 1;
    if (Math.hypot(n0[0] + n1[0] + n2[0], n0[1] + n1[1] + n2[1]) > 1e-6) { for (const a of [1, -1]) for (const b of [1, -1]) if (Math.hypot(n0[0] + a * n1[0] + b * n2[0], n0[1] + a * n1[1] + b * n2[1]) < 1e-6) { s1 = a; s2 = b; } }
    const d = ks.map((k) => W.D / (2 * W.classes[k].len));
    const off = (k, s) => { const l = lines.find((q) => q.k === k); return s * l.c; };
    const sum = off(ks[0], 1) + off(ks[1], s1) + off(ks[2], s2), rem = ((sum / d[0]) % 1 + 1) % 1;
    console.log(`    kagome test: normals add up to ${Math.hypot(n0[0] + s1 * n1[0] + s2 * n2[0], n0[1] + s1 * n1[1] + s2 * n2[1]).toExponential(1)}; spacings ${d.map(f5).join(', ')}; (c1 + c2 + c3) / d mod 1 = ${rem.toFixed(5)} (1/2: the kagome 3.6.3.6; 0: the triangular tiling's lines)`);
    console.log(`    on the pillow: V = ${r.orbits} crossings, E = ${2 * r.orbits}, F = ${r.orbits + 2} (4 hexagons, each round a cone point and cut to a triangle by its half turn, and 4 triangles): the octahedron`);
  }
  {
    const { W, ks, lines } = linesFor(P, { pick: three });
    const n = ks.map((k) => lines.find((l) => l.k === k));
    console.log(`    through-lines for comparison: every cone point has ${three.length} lines through it (the lines of the triangular tiling)`);
  }
  report(P, 'between, all in sight', { between: true });
  report(P, 'through, all in sight', {});
}
// 3. a shape with no symmetry of its own: Length 2.3, Twist 0.13
{
  const P = pillow(2.3, 0.13);
  console.log(`\n## 2222 at a shape with no symmetry of its own ${encode(P.m)}`);
  const g = linesFor(P, { opts: { CUT: 3.2, FADE0: 3.1 } });
  const keys = g.sight.map((k) => g.W.classes[k].key);
  console.log(`  classes up to 3.2 times the shortest: ${g.sight.map((k) => '(' + g.W.classes[k].key + ') ' + g.W.classes[k].len.toFixed(3)).join(', ')}`);
  const type = (key) => key.split(',').map((x) => ((Number(x) % 2) + 2) % 2).join('');
  // every triple of classes, lines half way between: in general position exactly when the three types differ?
  let agree = 0, total = 0, gpDiff = 0, diff = 0, gpSame = 0, same = 0;
  for (let a = 0; a < keys.length; a++) for (let b = a + 1; b < keys.length; b++) for (let c = b + 1; c < keys.length; c++) {
    const pick = [keys[a], keys[b], keys[c]], { lines } = linesFor(P, { between: true, pick, opts: { CUT: 3.2, FADE0: 3.1 } }), A = arrangement(P, lines);
    const worst = Math.max(2, ...[...A.orbits.values()].map((o) => o.mult)), types = new Set(pick.map(type)).size;
    total++;
    if (types === 3) { diff++; if (worst === 2) gpDiff++; } else { same++; if (worst === 2) gpSame++; }
    if ((types === 3) === (worst === 2)) agree++;
  }
  console.log(`  between-lines, every triple of these ${keys.length} classes: ${total} triples; of three different types ${diff}, in general position ${gpDiff}; with two of one type ${same}, in general position ${gpSame}`);
  // every pair: X = 2 |det|, and how many of the crossings are at hidden centres
  const dets = new Map();
  for (let a = 0; a < keys.length; a++) for (let b = a + 1; b < keys.length; b++) {
    const u = keys[a].split(',').map(Number), v = keys[b].split(',').map(Number), det = Math.abs(u[0] * v[1] - u[1] * v[0]);
    const { lines } = linesFor(P, { between: true, pick: [keys[a], keys[b]], opts: { CUT: 3.2, FADE0: 3.1 } }), A = arrangement(P, lines);
    const atC = [...A.orbits.values()].filter((o) => o.what === 'centre').length;
    const key = `|det| ${det}, ${type(keys[a]) === type(keys[b]) ? 'one type' : 'two types'}: X = ${A.orbits.size}, at hidden centres ${atC}`;
    dets.set(key, (dets.get(key) || 0) + 1);
  }
  for (const [k, n] of [...dets].sort()) console.log(`    ${n} pair(s) with ${k}`);
  report(P, 'between, a Farey triple', { between: true, pick: ['1,0', '0,1', '1,1'] });
  report(P, 'through, the same three', { pick: ['1,0', '0,1', '1,1'] });
  report(P, 'through, two classes', { pick: ['1,0', '0,1'] });
  // two plies at the fraction f of the step
  for (const f of [0.1, 0.2, 0.25, 1 / 3, 0.4, 0.5]) report(P, `two-ply at f = ${f.toFixed(4)}, the Farey triple`, { ply: f, pick: ['1,0', '0,1', '1,1'] });
  for (const f of [0.1, 0.25]) report(P, `two-ply at f = ${f.toFixed(4)}, two classes`, { ply: f, pick: ['1,0', '0,1'] });
  for (const f of [0.1, 0.2, 0.25, 1 / 3]) report(P, `two-ply at f = ${f.toFixed(4)}, four classes`, { ply: f, pick: ['1,0', '0,1', '1,1', '1,-1'] });
  // the same distance delta for every class (as on a hyperbolic surface), not the same fraction of each class's own step
  {
    const g4 = linesFor(P, { pick: ['1,0', '0,1', '1,1', '1,-1'] });
    console.log(`  half the step of each of the four classes: ${g4.ks.map((k) => '(' + g4.W.classes[k].key + ') ' + (g4.W.D / (4 * g4.W.classes[k].len)).toFixed(4)).join(', ')}`);
    for (const d of [0.05, 0.1, 0.17, 0.25]) report(P, `two-ply at the distance ${d}, four classes`, { plyAbs: d, pick: ['1,0', '0,1', '1,1', '1,-1'] });
    for (const d of [0.05, 0.1]) report(P, `two-ply at the distance ${d}, all nine classes up to 3.2 times the shortest`, { plyAbs: d, opts: { CUT: 3.2, FADE0: 3.1 } });
  }
}
