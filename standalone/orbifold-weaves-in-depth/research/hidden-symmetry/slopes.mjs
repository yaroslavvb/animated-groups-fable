// slopes.mjs — every simple class up to a length, read along ONE PERIOD of one of its lines: which hidden centres it
// passes through, and for every pair of classes how many times they cross, how many of those crossings are at hidden
// centres and how many elsewhere. On a sphere with four cone points and on a torus with one, the classes get slopes
// p/q (from their crossings with three of them) and the counts are held against the formulas.
//
//   node slopes.mjs <sig> [seed=1] [LEN=8.2] [--json=<file>] [--rows=10]
//
// The surface's state is the generic one of hslib (seed). Hidden centres are first found by analyse.mjs with the
// page's own rule (CUT 1.9); the longer list of classes is then read with the same engine (CUT = LEN / lmin).

import fs from 'node:fs';
import { genericState, modelOf, sceneOf, tilesNear, groupElements, apply, crossPoint, lineFrame, nearestLine, partsOf, side, hdist, featuresOf, encode } from './hslib.mjs';
import { analyse } from './analyse.mjs';

const args = process.argv.slice(2), flags = args.filter((a) => a.startsWith('--')), pos = args.filter((a) => !a.startsWith('--'));
const opt = (name, dflt) => { const f = flags.find((a) => a.startsWith('--' + name + '=')); return f ? f.slice(name.length + 3) : dflt; };
const sig = pos[0] || '3333', seed = Number(pos[1] || 1), LEN = Number(pos[2] || 8.2), rows = Number(opt('rows', 10));
const t0 = Date.now();
const m = /=/.test(sig) ? modelOf(sig) : genericState(sig, seed);
const A = analyse(m, { RsMax: Number(opt('rsmax', 2.7)) });
if (!A.centres) { console.log(sig, 'no crossing: nothing to do'); process.exit(0); }
const lmin = A.out.lmin, cov = A.cov.radius;
const R = Math.min(7.3, LEN / 2 + cov + 0.6);
const S = sceneOf(m, { R, CUT: LEN / lmin, wide: true, LMAX: LEN + 0.2 * lmin + 0.05 });
const cls = S.W.classes, ks = [...new Set(S.lines.map((l) => l.k))].filter((k) => cls[k].len <= LEN * (1 + 1e-9)).sort((a, b) => cls[a].len - cls[b].len);
const feats = featuresOf(m);

// every copy of every hidden centre within R, in a grid
class PointIndex {
  constructor(tol = 1e-6) { this.tol = tol; this.map = new Map(); this.pts = []; }
  cell(p) { const k = 1 / (1 + p[2]); return [Math.floor(p[0] * k * 2048), Math.floor(p[1] * k * 2048)]; }
  find(p) { const [cx, cy] = this.cell(p); for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const c = this.map.get((cx + dx) * 100003 + cy + dy); if (c) for (const q of c) if (hdist(this.pts[q].p, p) < this.tol) return this.pts[q]; } return null; }
  add(p, tag) { if (this.find(p)) return false; const [cx, cy] = this.cell(p), key = cx * 100003 + cy, c = this.map.get(key); if (c) c.push(this.pts.length); else this.map.set(key, [this.pts.length]); this.pts.push({ p, tag }); return true; }
}
const tilesBig = tilesNear(m.geo, Math.min(9.6, R + cov + 1.6)), G = groupElements(m, tilesBig).list, zR = Math.cosh(R + 0.05);
const centres = A.centres.map((c, i) => ({ ...c, i, cone: S.cones.find((q) => q.p && hdist(q.p, c.p) < 1e-6) ? true : false, swaps: [...c.perm].filter(([a, b]) => a < b).map(([a, b]) => '(' + feats[a].name[0] + feats[b].name[0] + ')').join('') }));
const hid = new PointIndex();
for (const c of centres) for (const e of G) { const p = apply(e.g, c.p); if (p[2] <= zR) hid.add(p, c.i); }
// (a group that turns the plane over: its mirrors carry centres to centres too; the tiles' motions hold them)

// one period of the line of each class that passes nearest the middle
const per = new Map();
let fits = true;
for (const k of ks) {
  const li = nearestLine(S, k), L = S.lines[li], len = cls[k].len, fr = lineFrame(L.n), all = [];
  for (let j = 0; j < S.lines.length; j++) {
    if (j === li) continue;
    const p = crossPoint(L.n, S.lines[j].n);
    if (p) all.push({ s: fr.s(p), k: S.lines[j].k, p });
  }
  const onLine = hid.pts.filter((h) => Math.abs(side(L.n, h.p)) < 1e-7 * h.p[2]).map((h) => ({ s: fr.s(h.p), i: h.tag }));
  // a start of the period that is no nearer than 1e-4 to any crossing or centre
  let s0 = -len / 2;
  for (let it = 0; it < 400; it++) { const c = -len / 2 + (it % 2 ? 1 : -1) * 0.0011 * Math.ceil(it / 2); if (all.every((x) => Math.abs(x.s - c) > 1e-4 && Math.abs(x.s - c - len) > 1e-4) && onLine.every((x) => Math.abs(x.s - c) > 1e-4 && Math.abs(x.s - c - len) > 1e-4)) { s0 = c; break; } }
  const reach = Math.acosh(Math.cosh(Math.asinh(Math.abs(L.n[2]))) * Math.cosh(Math.max(Math.abs(s0), Math.abs(s0 + len))));
  if (reach > R - 0.02) fits = false;
  const inP = (x) => x.s >= s0 && x.s < s0 + len;
  per.set(k, { len, cross: all.filter(inP), centres: onLine.filter(inP), reach });
}

// the table of crossings
const N = new Map(), key = (a, b) => a + ':' + b;
for (const k of ks) for (const x of per.get(k).cross) {
  if (!per.has(x.k)) continue;
  const e = N.get(key(k, x.k)) || { n: 0, at: 0, where: [] };
  e.n++;
  const h = hid.find(x.p);
  if (h) { e.at++; e.where.push(h.tag); }
  N.set(key(k, x.k), e);
}
const get = (a, b) => N.get(key(a, b)) || { n: 0, at: 0, where: [] };
// (a class that runs between two cone points of order 2, there and back, has each of its crossings twice on a period
// of its line: pairs with such a class are counted apart)
const seg = new Map(ks.map((k) => [k, partsOf(S, k).sides.includes('on')]));
let asym = 0;
for (const a of ks) for (const b of ks) if (!seg.get(a) && !seg.get(b) && (get(a, b).n !== get(b, a).n || get(a, b).at !== get(b, a).at)) asym++;
const selfX = ks.filter((k) => get(k, k).n > 0).length;

const out = { sig, seed, state: encode(m), LEN, lmin, R, searchCapped: S.W.capped, classes: ks.length, lines: S.lines.length, periodsFit: fits, notSymmetric: asym, classesCrossingThemselves: selfX, hiddenCentres: centres.map((c) => ({ i: c.i, coset: c.coset, cone: c.cone, swaps: c.swaps })) };
console.log(`${sig} seed ${seed}  state ${out.state}`);
console.log(`  classes up to length ${LEN}: ${ks.length} (shortest ${lmin.toFixed(4)}; the engine's search was ${S.W.capped ? 'CUT SHORT: ' + S.W.capped : 'not cut short'}), lines within ${R.toFixed(2)}: ${S.lines.length}; every period inside the window: ${fits}; N(a,b) = N(b,a) fails ${asym} times; classes that cross themselves: ${selfX}`);
console.log(`  hidden centres per fundamental domain: ` + centres.map((c) => `#${c.i}${c.cone ? '(cone point)' : ''}[coset ${c.coset}${c.swaps ? ' ' + c.swaps : ''}]`).join('  '));

// which centres each class passes through
const thru = new Map();
for (const k of ks) { const cnt = new Array(centres.length).fill(0); for (const c of per.get(k).centres) cnt[c.i]++; thru.set(k, cnt); }
const nThru = {};
for (const k of ks) { const n = thru.get(k).reduce((a, b) => a + b, 0), d = thru.get(k).filter((x) => x > 0).length; const kk = n + ' on a period, ' + d + ' different'; nThru[kk] = (nThru[kk] || 0) + 1; }
out.centresOnAClass = nThru;
console.log(`  hidden centres on one period of a class (how many classes): ${JSON.stringify(nThru)}`);

// crossings at centres = centres in common?
let commonFails = 0, oddElsewhere = 0, pairs = 0;
for (let x = 0; x < ks.length; x++) for (let y = x + 1; y < ks.length; y++) {
  const a = ks[x], b = ks[y], e = get(a, b), ta = thru.get(a), tb = thru.get(b);
  let common = 0;
  for (let i = 0; i < centres.length; i++) common += Math.min(ta[i], tb[i]);
  if (seg.get(a) || seg.get(b)) continue;
  pairs++;
  if (common !== e.at) commonFails++;
  if ((e.n - e.at) % 2) oddElsewhere++;
}
out.pairs = pairs; out.crossingsAtCentresNotEqualCommonCentres = commonFails; out.pairsWithOddCrossingsElsewhere = oddElsewhere;
console.log(`  classes that run between two cone points of order 2: ${[...seg.values()].filter(Boolean).length}; pairs of the other classes ${pairs}: crossings at hidden centres differ from the centres the two have in common in ${commonFails} pairs; crossings elsewhere odd in ${oddElsewhere} pairs`);

// slopes, where the classes are the slopes p/q
const four = /^[3-9i]{4}$/.test(sig), torus1 = /^o[2-9i]$/.test(sig);
if (four || torus1) {
  const u = four ? 2 : 1, a0 = ks[0], formula = torus1 || /^([3-9i])\1{3}$/.test(sig);
  const b0 = ks.find((k) => get(a0, k).n === u), d0 = ks.find((k) => k !== b0 && get(a0, k).n === u && get(b0, k).n === u);
  const slope = new Map();
  for (const k of ks) {
    const q = get(k, a0).n / u, p = get(k, b0).n / u, r = get(k, d0).n / u;
    if (k === a0) { slope.set(k, [1, 0]); continue; }
    if (k === b0) { slope.set(k, [0, 1]); continue; }
    slope.set(k, r === Math.abs(p - q) ? [p, q] : r === p + q ? [p, -q] : [NaN, NaN]);
  }
  const bad = ks.filter((k) => !Number.isFinite(slope.get(k)[0]) || !Number.isInteger(slope.get(k)[0]) || !Number.isInteger(slope.get(k)[1])).length;
  const par = (k) => { const [p, q] = slope.get(k); return (Math.abs(p) % 2) + '' + (Math.abs(q) % 2); };
  // the formulas
  let wrongN = 0, wrongAt = 0, wrongElse = 0, same = 0, diff = 0;
  const hist = {};
  for (let x = 0; x < ks.length; x++) for (let y = x + 1; y < ks.length; y++) {
    const a = ks[x], b = ks[y], [p, q] = slope.get(a), [r, s] = slope.get(b), D = Math.abs(p * s - q * r), e = get(a, b), sm = par(a) === par(b);
    if (sm) same++; else diff++;
    if (e.n !== u * D) wrongN++;
    const atWant = four ? (sm ? 4 : 2) : (sm ? 2 : 1), elseWant = u * D - atWant;
    if (formula && e.at !== atWant) wrongAt++;
    if (formula && e.n - e.at !== elseWant) wrongElse++;
    if (sm !== (D % 2 === 0)) wrongN += 1000;
    const hk = (sm ? 'same type' : 'different types') + ', D=' + D + ': ' + e.n + ' crossings = ' + e.at + ' at hidden centres + ' + (e.n - e.at) + ' elsewhere';
    hist[hk] = hist[hk] || { pairs: 0, D, crossings: e.n, atCentres: e.at, elsewhere: e.n - e.at };
    hist[hk].pairs++;
  }
  // type by what the class parts (the sphere) against the slope's parity
  const typeOf = new Map();
  let typeClash = 0;
  for (const k of ks) { const t = four ? partsOf(S, k).text : thru.get(k).map((x, i) => (x && !centres[i].cone ? i : '')).join(''); const pk = par(k); if (!typeOf.has(pk)) typeOf.set(pk, t); else if (typeOf.get(pk) !== t && typeOf.get(pk) !== t.replace(/[01]/g, (c) => 1 - c)) typeClash++; }
  out.slopes = { unit: u, basis: [a0, b0, d0].map((k) => +cls[k].len.toFixed(4)), notAssigned: bad, pairsSameType: same, pairsDifferentTypes: diff, wrongCrossingNumber: wrongN, wrongAtCentres: wrongAt, wrongElsewhere: wrongElse, typeClashes: typeClash, parityToType: Object.fromEntries(typeOf), byDeterminant: hist };
  console.log(`  slopes from the crossings with the classes of lengths ${out.slopes.basis.join(', ')} (taken as 1/0, 0/1, 1/1): not assigned ${bad}`);
  console.log(`  pairs of one type ${same}, of different types ${diff}; i(a,b) = ${u}|ps - qr| fails in ${wrongN} pairs; ${formula ? `crossings at hidden centres (${four ? '4 / 2' : '2 / 1'}) fail in ${wrongAt}; crossings elsewhere (${four ? '2D-4 / 2D-2' : 'D-2 / D-1'}) fail in ${wrongElse};` : ''} parity of the slope against the type: ${typeClash} clashes  ${JSON.stringify(Object.fromEntries(typeOf))}`);
  console.log('  by determinant D = |ps - qr|:');
  for (const hk of Object.keys(hist).sort((x, y) => hist[x].D - hist[y].D || x.localeCompare(y))) console.log(`     ${hk}: ${hist[hk].pairs} pairs`);
  console.log('  the shortest classes:  length  slope  parity  hidden centres passed on one period (by centre #)');
  out.table = ks.map((k) => ({ len: +cls[k].len.toFixed(5), slope: slope.get(k), parity: par(k), centres: thru.get(k) }));
  for (const k of ks.slice(0, rows)) console.log(`     ${cls[k].len.toFixed(4)}  ${slope.get(k).join('/')}  ${par(k)}  [${thru.get(k).join(' ')}]${four ? '  parts ' + partsOf(S, k).text : ''}`);
} else {
  out.table = ks.map((k) => { const pt = partsOf(S, k); return { len: +cls[k].len.toFixed(5), segment: seg.get(k), sep: pt.sep, parts: pt.text, centres: thru.get(k) }; });
  console.log('  the shortest classes:  length  divides the surface?  hidden centres passed on one period (by centre #)');
  for (const k of ks.slice(0, rows)) { const pt = partsOf(S, k); console.log(`     ${cls[k].len.toFixed(4)}  ${seg.get(k) ? 'segment ' : pt.sep ? 'divides ' : 'does not'}  [${thru.get(k).join(' ')}]  parts ${pt.text || '-'}`); }
  // how many crossings at centres and elsewhere, over all pairs
  const hist = {};
  for (let x = 0; x < ks.length; x++) for (let y = x + 1; y < ks.length; y++) { if (seg.get(ks[x]) || seg.get(ks[y])) continue; const e = get(ks[x], ks[y]); const hk = `${e.n} crossings = ${e.at} at hidden centres + ${e.n - e.at} elsewhere`; hist[hk] = (hist[hk] || 0) + 1; }
  out.byCount = hist;
  console.log('  pairs of classes by their crossings:');
  for (const hk of Object.keys(hist).sort((x, y) => parseInt(x) - parseInt(y) || x.localeCompare(y))) console.log(`     ${hk}: ${hist[hk]} pairs`);
  const sepThru = ks.filter((k) => !seg.get(k) && partsOf(S, k).sep && thru.get(k).some((x) => x > 0)).length, nonsepCounts = {};
  for (const k of ks) if (!seg.get(k) && !partsOf(S, k).sep) { const n = thru.get(k).reduce((a, b) => a + b, 0); nonsepCounts[n] = (nonsepCounts[n] || 0) + 1; }
  out.dividingClassesThroughACentre = sepThru; out.nonDividingByCentres = nonsepCounts;
  console.log(`  classes that divide the surface and pass through a hidden centre: ${sepThru}; classes that do not divide it, by the number of hidden centres on a period: ${JSON.stringify(nonsepCounts)}`);
}
console.log(`  (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
const jf = opt('json', null);
if (jf) fs.writeFileSync(jf, JSON.stringify(out, null, 1));
