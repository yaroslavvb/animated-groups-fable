// survey.mjs <signature> [seed] — one surface of the brief's list, at its default shape (seed 0) or at a shape with
// every Length and Twist moved (seed 1, 2, ...): the simple classes the page's rule has in sight, the orbits of
// crossings for every pair, the multiple points, how wide a band may be, and the least-crossing pair that fills.
// Writes data/<signature>-<seed>.json and prints the same.
//
//   node survey.mjs 3333        node survey.mjs 3333 1

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, arrange, xmatrix, faces, gaps, conesOn, onMirror, isCentre, areaD, perturb, modelOf, weave, encode, bandOf, coneAt } from './orb.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const sig = process.argv[2] || '3333', seed = Number(process.argv[3] || 0), T0 = Date.now();
const WEAVE = { W0: 0.055 }, NARROW = 0.032;
const m = modelOf(sig);
if (seed) perturb(m, seed);
const out = { sig, seed, address: encode(m) };

// the page's own weave
let W = weave(m, null, WEAVE), loose = false;
if (!(W.lmin > 0)) { const all = weave(m, null, { ...WEAVE, simple: false, CUT: 1.4, FADE0: 1.15 }); if (all.lmin > 0) { W = all; loose = true; } }
out.loose = loose; out.lmin = W.lmin; out.kept = W.classes.length; out.capped = W.capped;
if (!(W.lmin > 0)) {
  out.note = 'the engine finds no class at all (every tile is squeezed onto a segment, or nothing is as short as it looks)';
  out.inSight = 0;
  fs.mkdirSync(path.join(HERE, 'data'), { recursive: true });
  fs.writeFileSync(path.join(HERE, 'data', sig.replace(/\*/g, 's') + '-' + seed + '.json'), JSON.stringify(out, null, 1));
  console.log(JSON.stringify(out));
  process.exit(0);
}
const sight = W.classes.map((c, k) => k).filter((k) => bandOf(W, k).half > 0);
let S = build(m, { R: 3, W });
S = build(m, { R: S.Rf + 2.0, W });
if (S.R < S.Rf + 1.9) S = build(m, { R: S.Rf + 2.0, W });
out.Rf = S.Rf; out.R = S.R; out.area = areaD(S) / (S.mirrored ? 2 : 1); out.mirrored = S.mirrored;
out.pageHalf = Math.min(WEAVE.W0, NARROW * W.lmin);

// the classes in sight
const info = new Map();
for (const k of sight) {
  const c = W.classes[k], on = conesOn(S, k), g = gaps(S, k);
  const seal = c.simple && on.length > 0 && on.every((x) => x.order === 2);
  info.set(k, { k, len: c.len, simple: c.simple, glide: !!c.glide, mirror: !!c.mirror || onMirror(S, k), cut: c.cut === undefined ? null : c.cut, through: on.map((x) => x.key + '^' + x.order), seal, half: bandOf(W, k).half * (out.pageHalf / WEAVE.W0), gapHalf: g.gap / 2, selfCross: g.crossing, clear: g.clear, clearTo: g.who });
}
// what each class parts, as the page's colour rule reads it (weaving.js partOf), where every feature is a point
if (!(m.st.H || 0) && !(m.st.B || 0) && !loose) {
  // (copy in orbifold-weaves-in-depth/research: the repo is the one this file sits in, four folders up; was a fixed path)
  const { partOf, rankOf } = await import(path.join(process.env.AGF_REPO || path.resolve(import.meta.dirname, '../../../..'), 'standalone/fenchel-nielsen/src/weaving.js'));
  const nF = m.st.orders.length, pts = [...S.cones.map((c) => ({ f: Number(c.key.slice(1)), p: c.p })), ...S.cusps.map((c) => ({ f: Number(c.key.slice(1)), X: c.X }))];
  for (const k of sight) { const part = partOf(S.lines, k, pts, nF); if (part) { const bits = []; for (let f = 0; f < nF; f++) if (part.mask >> f & 1) bits.push(f); info.get(k).part = bits.join(''); info.get(k).rank = rankOf(part, nF); } }
}
out.classes = [...info.values()];
out.inSight = sight.length;
out.seals = out.classes.filter((c) => c.seal).length;
out.mirrors = out.classes.filter((c) => c.mirror).length;
out.glides = out.classes.filter((c) => c.glide && !c.mirror).length;

// orbits of crossings
const A = arrange(S, (k) => sight.includes(k), S.Rf + 0.05), M = xmatrix(S, A);
out.V = M.V; out.general = M.general;
out.X = [...M.X].map(([key, v]) => { const [a, b] = key.split(',').map(Number); return [a, b, v]; }).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
out.pairsThatCross = out.X.filter((x) => x[0] !== x[1]).length;
out.pairs = (sight.length * (sight.length - 1)) / 2;
out.multi = M.multi.map((e) => ({ lines: e.mult, classes: e.classes, orbits: e.n, cone: e.cone, centre: isCentre(S, e.rep, (k) => sight.includes(k), 0.9) }));
// the points where lines meet, by what they are: a cone point, a centre of a half turn of the whole picture, or neither
{
  let atCone = 0, atCentre = 0, plain = 0, undecided = 0, worst = 2;
  for (const o of M.orbits.values()) { const cone = coneAt(S, o.rep.p); if (o.mult > worst) worst = o.mult; if (cone) { atCone++; continue; } const c = isCentre(S, o.rep.p, (k) => sight.includes(k), 0.9); if (c === true) atCentre++; else if (c === null) undecided++; else plain++; }
  out.points = { atCone, atCentre, plain, undecided, worst };
}
// the topological intersection number of the two simple closed curves: a seal counts twice (its curve runs along both sides of the segment)
const itop = new Map();
if (!S.mirrored && !loose) for (const o of M.orbits.values()) {
  const cone = coneAt(S, o.rep.p), v = o.rep;
  for (let a = 0; a < v.lines.length; a++) for (let b = a + 1; b < v.lines.length; b++) {
    const ka = S.lines[v.lines[a]].k, kb = S.lines[v.lines[b]].k;
    if (ka === kb) continue;
    const key = Math.min(ka, kb) + ',' + Math.max(ka, kb), w = (info.get(ka).seal ? 2 : 1) * (info.get(kb).seal ? 2 : 1) / (cone ? cone.order : 1);
    itop.set(key, (itop.get(key) || 0) + w);
  }
}
out.itop = [...itop].map(([key, v]) => { const [a, b] = key.split(',').map(Number); return [a, b, v]; }).sort((p, q) => p[0] - q[0] || p[1] - q[1]);

// widths
const short = out.classes[0];
out.shortest = { len: short.len, gapHalf: short.gapHalf, clear: short.clear, clearTo: short.clearTo, seal: short.seal };
out.gapHalfMin = Math.min(...out.classes.filter((c) => !c.selfCross).map((c) => c.gapHalf));
out.clearMin = Math.min(...out.classes.map((c) => c.clear));

// the least-crossing pair that fills
function fillsPair(Wany, a, b) {
  let last = null;
  for (const extra of [0.9, 1.8, 2.9, 4.2]) {
    const R = S.Rf + extra;
    if (R > 8.3) break;
    const S2 = build(m, { R, W: Wany, only: [a, b] });
    const F = faces(S2, (k) => k === a || k === b, { Rx: R - 0.15 });
    last = { ...F, R, areaOf: areaD(S2) };
    if (F.ok) return last;
  }
  return last;
}
const summary = (F) => { const t = new Map(); for (const f of F.faces) { const key = f.kind === 'cone' ? 'disc round a cone point of order ' + f.order + ' (' + f.sides + ' sides, ' + f.sides * f.order + ' in the plane)' : f.kind === 'disc' ? 'disc (' + f.sides + ' sides)' : f.kind + ' (' + f.sides + ' sides' + (f.len ? ', holds a closed geodesic of length ' + f.len.toFixed(3) : '') + ')'; t.set(key, (t.get(key) || 0) + 1); } return [...t].map(([k, v]) => v + ' x ' + k); };
// a pair of simple closed curves that miss the cone points cuts a closed surface of genus g into X + 2 - 2g faces, and
// each of its n points needs a face of its own: X >= n - 2 + 2g (pairs with fewer crossings are not tried)
const nPts = m.st.orders.length, genus = m.st.H || 0, EULER = !(m.st.B || 0) ? nPts - 2 + 2 * genus : 0;
function search(Wany, ks, Xm, label, budget = 40, sealOf = () => false, want = 'fills') {
  const cand = [];
  for (let a = 0; a < ks.length; a++) for (let b = a + 1; b < ks.length; b++) { const x = Xm.get(Math.min(ks[a], ks[b]) + ',' + Math.max(ks[a], ks[b])); if (x && (x >= EULER || sealOf(ks[a]) || sealOf(ks[b]))) cand.push({ a: ks[a], b: ks[b], x, len: Wany.classes[ks[a]].len + Wany.classes[ks[b]].len }); }
  cand.sort((p, q) => p.x - q.x || p.len - q.len);
  let tried = 0, unknown = 0;
  const tally = new Map();
  for (const c of cand) {
    if (tried >= budget || Date.now() - T0 > 42000) return { found: null, tried, unknown, of: cand.length, stopped: true, tally: [...tally] };
    const F = fillsPair(Wany, c.a, c.b);
    tried++;
    if (!F || !F.ok) { unknown++; continue; }
    tally.set(c.x, (tally.get(c.x) || 0) + 1);
    if (F[want]) return { found: { strict: F.fills, a: c.a, b: c.b, X: c.x, lens: [Wany.classes[c.a].len, Wany.classes[c.b].len], faces: summary(F), area: F.area, areaOf: F.areaOf, V: F.V, Vdouble: F.Vp, from: label }, tried, unknown, of: cand.length, tally: [...tally] };
  }
  return { found: null, tried, unknown, of: cand.length, tally: [...tally] };
}
const sealK = (k) => !!(info.get(k) && info.get(k).seal);
let fill = search(W, sight, M.X, 'in sight', 400, sealK);
out.euler = EULER;
// with mirrors: also in the sense of a surface with a border (a face may run along a mirror or round a crown's neck)
if (S.mirrored) { const fb = search(W, sight, M.X, 'in sight', 400, sealK, 'fillsB'); out.fillInSightB = fb.found; }
// one class alone (a class that is not simple may fill by itself)
if (loose) { out.alone = []; for (const k of sight) { const F = fillsPair(W, k, k); out.alone.push({ k, ok: !!(F && F.ok), fills: F ? F.fills : null, faces: F && F.ok ? summary(F) : null, area: F ? F.area : null, V: F ? F.V : null }); } }
out.fillInSight = fill.found; out.fillSearch = { tried: fill.tried, unknown: fill.unknown, pairs: fill.of, stopped: !!fill.stopped };
if (!fill.found && !loose) {
  // farther: every simple class up to 3.2 times the shortest (or as far as the engine goes), the 70 shortest of them
  const Wx = weave(m, null, { ...WEAVE, CUT: 3.2, FADE0: 3.1, maxClasses: 400 });
  const ksx = Wx.classes.map((c, k) => k).filter((k) => bandOf(Wx, k).half > 0).slice(0, 70);
  const Sx = build(m, { R: S.Rf + 0.35, W: Wx, only: ksx });
  out.beyondNote = 'classes beyond what is in sight are numbered in their own list';
  const Ax = arrange(Sx, (k) => ksx.includes(k), Sx.Rf + 0.05), Mx = xmatrix(Sx, Ax);
  const sealX = new Set(ksx.filter((k) => { const on = conesOn(Sx, k); return on.length > 0 && on.every((x) => x.order === 2); }));
  const f2 = search(Wx, ksx, Mx.X, 'beyond what is in sight (the ' + ksx.length + ' shortest simple classes, up to ' + Wx.classes[ksx[ksx.length - 1]].len.toFixed(2) + ')', 400, (k) => sealX.has(k));
  out.fillBeyond = f2.found; out.fillSearchBeyond = { tried: f2.tried, unknown: f2.unknown, pairs: f2.of, classes: ksx.length, upTo: Wx.classes[ksx[ksx.length - 1]].len, capped: Wx.capped, stopped: !!f2.stopped, tally: f2.tally };
}
out.ms = Date.now() - T0;
fs.mkdirSync(path.join(HERE, 'data'), { recursive: true });
fs.writeFileSync(path.join(HERE, 'data', sig.replace(/\*/g, 's') + '-' + seed + '.json'), JSON.stringify(out, null, 1));

// what is printed
const f4 = (x) => (Number.isFinite(x) ? x.toFixed(4) : String(x));
console.log(`## ${sig} ${seed ? 'shape ' + seed : 'default'}   ${out.address}`);
console.log(`in sight ${out.inSight} of ${out.kept} kept${loose ? ' (LOOSE: no simple class, the page falls back to all classes up to 1.4 lmin)' : ''}; lmin ${f4(W.lmin)}; seals ${out.seals}, mirrors ${out.mirrors}, glides ${out.glides}; area ${f4(out.area)}; Rf ${f4(S.Rf)}`);
for (const c of out.classes) console.log(`  ${String(c.k).padStart(2)}  len ${f4(c.len)}  ${c.simple ? 'simple' : 'NOT simple'}${c.seal ? ' SEAL' : ''}${c.mirror ? ' MIRROR' : ''}${c.glide ? ' glide' : ''}${c.cut !== null ? ' cut' + c.cut : ''}${c.part !== undefined ? '  parts off {' + c.part + '}' : ''}  through ${c.through.join(' ') || '-'}  gap/2 ${f4(c.gapHalf)}  clear ${f4(c.clear)} ${c.clearTo || ''}`);
console.log(`orbits of crossing points ${out.V}: at a cone point ${out.points.atCone}, at a centre of a half turn of the picture ${out.points.atCentre}, elsewhere ${out.points.plain}${out.points.undecided ? ' (and ' + out.points.undecided + ' not decided)' : ''}; most lines through one point ${out.points.worst}; general position ${out.general}`);
console.log(`pairs that cross ${out.pairsThatCross} of ${out.pairs};  X: ${out.X.map((x) => x[0] + ',' + x[1] + ':' + x[2]).join(' ')}`);
if (out.itop.length) console.log(`i (topological): ${out.itop.map((x) => x[0] + ',' + x[1] + ':' + x[2]).join(' ')}`);
for (const e of out.multi) console.log(`  ${e.lines} lines through one point, classes ${e.classes.join(',')}: ${e.orbits} orbit(s)${e.cone ? ', at the cone point ' + e.cone : ''}${e.centre ? ', a centre of a half turn of the picture' : ''}`);
console.log(`shortest class: half the least distance between two of its lines ${f4(out.shortest.gapHalf)}; nearest cone point off it ${f4(out.shortest.clear)} (${out.shortest.clearTo}); the page's half-width ${f4(out.pageHalf)}; over all in sight: least gap/2 ${f4(out.gapHalfMin)}, least clearance ${f4(out.clearMin)}`);
const show = (f) => (f ? `classes ${f.a},${f.b} (lengths ${f.lens.map(f4).join(', ')}), ${f.X} orbit(s) of crossings; faces: ${f.faces.join('; ')}; area of the faces ${f.area === null ? '-' : f4(f.area)} of ${f4(f.areaOf)}` : 'none');
if (out.alone) for (const a of out.alone) console.log(`class ${a.k} alone: ${a.ok ? (a.fills ? 'FILLS' : 'does not fill') + '; ' + a.V + ' orbit(s) of crossings; faces: ' + a.faces.join('; ') + '; area ' + (a.area === null ? '-' : f4(a.area)) : 'undecided'}`);
if (out.fillInSightB !== undefined) console.log(`least-crossing pair in sight that fills the surface with its border (faces along a mirror or round a crown's neck allowed): ${show(out.fillInSightB)}`);
console.log(`least-crossing filling pair in sight (Euler bound X >= ${out.euler}): ${show(out.fillInSight)}  [tried ${out.fillSearch.tried} of ${out.fillSearch.pairs} crossing pairs, ${out.fillSearch.unknown} undecided${out.fillSearch.stopped ? ', STOPPED' : ''}]`);
if (out.fillSearchBeyond) console.log(`  beyond: ${show(out.fillBeyond)}  [${out.fillSearchBeyond.classes} classes up to ${f4(out.fillSearchBeyond.upTo)}, tried ${out.fillSearchBeyond.tried} of ${out.fillSearchBeyond.pairs}, ${out.fillSearchBeyond.unknown} undecided${out.fillSearchBeyond.stopped ? ', STOPPED' : ''}; decided by X: ${out.fillSearchBeyond.tally.map(([x, n]) => x + ':' + n).join(' ')}]`);
console.log(`(${out.ms} ms)`);
