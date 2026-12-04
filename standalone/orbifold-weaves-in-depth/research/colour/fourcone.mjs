// fourcone.mjs — a sphere with four point features: is the number of crossings of two classes 2|ps - qr| for slopes
// p/q and r/s, is the page's colour the slope taken mod 2, and where do the crossings fall (hidden centres)?
//
//   node fourcone.mjs <signature> [seed] [cut]     cut: how long a class may be, in units of the shortest (default 2.3)
//   appends one line of JSON to data/fourcone.jsonl and prints a summary
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { picture, modelOf, shake, stabiliserOf, crossingMatrix, alongOne, centreKind, nameOf } from './colourlab.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const sig = process.argv[2] || '3333', seed = Number(process.argv[3] || 0), cut = Number(process.argv[4] || 2.3);
const t0 = Date.now(), m = modelOf(sig);
if (seed) shake(m, seed);
const weaveOpts = { W0: 0.055, CUT: cut, FADE0: Math.max(1.2, cut - 0.4) };
let P = picture(m, { R: 2.6, weaveOpts });
const longest = Math.max(...P.classes.map((c) => c.len)), R = Math.min(Number(process.argv[5] || 7.2), Math.max(4.4, longest / 2 + 2.9));
P = picture(m, { R, weaveOpts });
const N = P.classes.length, stabs = P.classes.map((c) => stabiliserOf(P, c.k)), X = crossingMatrix(P, stabs), T = X.top;
const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));

// slopes from the crossing numbers: two classes that cross twice are 1/0 and 0/1; the first class that crosses each of
// them twice is 1/1; every other class has |q| and |p| from its crossings with the first two, and the sign of p q from
// its crossings with the third
const order = P.classes.map((c, i) => i).sort((a, b) => P.classes[a].len - P.classes[b].len);
let A = -1, B = -1, C = -1;
search: for (const a of order) for (const b of order) if (b !== a && T[a][b] === 2) for (const c of order) if (c !== a && c !== b && T[c][a] === 2 && T[c][b] === 2) { A = a; B = b; C = c; break search; }
const out = { sig, seed, cut, R, state: P.sig, N, whole: X.ok, asymTop: X.asymTop.length };
if (A < 0) { out.error = 'no three classes that cross one another twice'; console.log(JSON.stringify(out)); process.exit(0); }
const slope = new Array(N).fill(null);
slope[A] = [1, 0]; slope[B] = [0, 1]; slope[C] = [1, 1];
for (let c = 0; c < N; c++) {
  if (slope[c]) continue;
  const q = T[c][A] / 2, p = T[c][B] / 2;
  const fits = [1, -1].filter((s) => 2 * Math.abs(p * 1 - s * q * 1) === T[c][C]);
  slope[c] = p * q === 0 ? [p, q] : fits.length === 1 ? [p, fits[0] * q] : null;
}
let pairs = 0, hold = 0, used = 0;
const bad = [];
for (let a = 0; a < N; a++) for (let b = a + 1; b < N; b++) {
  if (!slope[a] || !slope[b]) continue;
  pairs++;
  const want = 2 * Math.abs(slope[a][0] * slope[b][1] - slope[a][1] * slope[b][0]);
  if (want === T[a][b] && want === T[b][a]) hold++; else bad.push([a, b, want, T[a][b], T[b][a]]);
}
// (the crossing numbers that fixed the slopes hold by construction: 3 for the first three classes, 3 for each other one)
used = 3 + 3 * Math.max(0, N - 3);
const integral = slope.every((s) => s && Number.isInteger(s[0]) && Number.isInteger(s[1]) && gcd(s[0], s[1]) === 1);
const keyOf = (s) => (s[1] < 0 || (s[1] === 0 && s[0] < 0) ? [-s[0], -s[1]] : s).join('/');
const distinct = new Set(slope.filter(Boolean).map(keyOf)).size === N;
// the page's colour against the slope mod 2
const typeOf = (s) => (((s[0] % 2) + 2) % 2) + '' + (((s[1] % 2) + 2) % 2);
const colourOfType = new Map(), typeOfColour = new Map();
let colourIsType = true;
P.classes.forEach((c, i) => {
  if (!slope[i]) return;
  const t = typeOf(slope[i]);
  if (colourOfType.has(t) && colourOfType.get(t) !== c.colour) colourIsType = false;
  if (typeOfColour.has(c.colour) && typeOfColour.get(c.colour) !== t) colourIsType = false;
  colourOfType.set(t, c.colour); typeOfColour.set(c.colour, t);
});
// where the crossings of every pair fall: along one full period of the first, the points where lines of the second cross
const where = { same: { pairs: 0, hidden: {}, crossings: 0, atHidden: 0, atCone: 0, unknown: 0 }, other: { pairs: 0, hidden: {}, crossings: 0, atHidden: 0, atCone: 0, unknown: 0 } };
const sameNoHidden = [];
P.classes.forEach((c, a) => {
  if (!slope[a]) return;
  const r = alongOne(P, c.k, stabs[a], { full: true });
  if (!r.ok) return;
  const per = new Map();
  for (const h of r.hits) { const b = X.ks.indexOf(h.k); if (b < 0 || b === a || !slope[b]) continue; let e = per.get(b); if (!e) per.set(b, e = { n: 0, hidden: 0, cone: 0, unknown: 0 }); const kd = centreKind(P, h.p); e.n++; if (kd === 'hidden') e.hidden++; else if (kd === 'cone') e.cone++; else if (kd === '?') e.unknown++; }
  for (const [b, e] of per) {
    const w = typeOf(slope[a]) === typeOf(slope[b]) ? where.same : where.other;
    w.pairs++; w.crossings += e.n; w.atHidden += e.hidden; w.atCone += e.cone; w.unknown += e.unknown;
    if (!e.unknown) w.hidden[e.hidden] = (w.hidden[e.hidden] || 0) + 1;
    if (w === where.same && !e.unknown && e.hidden === 0 && e.cone === 0) sameNoHidden.push([a, b, e.n]);
  }
});
Object.assign(out, { slopesFound: slope.filter(Boolean).length, integral, distinct, pairs, hold, fixedByConstruction: Math.min(pairs, used), bad, colourIsType, types: [...colourOfType].map(([t, c]) => t + ' ' + nameOf(c)), stab: [...new Set(stabs.map((s) => s.type))], where, slopes: P.classes.map((c, i) => ({ len: +c.len.toFixed(4), colour: nameOf(c.colour), slope: slope[i] ? keyOf(slope[i]) : null, stab: stabs[i].type })), ms: Date.now() - t0 });
fs.mkdirSync(path.join(HERE, 'data'), { recursive: true });
fs.appendFileSync(path.join(HERE, 'data', 'fourcone.jsonl'), JSON.stringify(out) + '\n');
console.log(`${sig} seed ${seed} cut ${cut} R ${R.toFixed(2)}: ${N} classes (${out.stab.join(', ')}), slopes found ${out.slopesFound}, primitive ${integral}, distinct ${distinct}; i = 2|ps-qr| holds for ${hold} of ${pairs} pairs (${Math.max(0, pairs - used)} of them not used to fix a slope); colour = slope mod 2: ${colourIsType} (${out.types.join(', ')}); whole ${X.ok}; ${out.ms} ms`);
console.log(`   same type: ${where.same.pairs} ordered pairs, ${where.same.crossings} crossings, ${where.same.atHidden} at hidden centres, ${where.same.atCone} at cone points, ${where.same.unknown} not known; pairs by crossings at hidden centres ${JSON.stringify(where.same.hidden)}`);
console.log(`   two types: ${where.other.pairs} ordered pairs, ${where.other.crossings} crossings, ${where.other.atHidden} at hidden centres, ${where.other.atCone} at cone points, ${where.other.unknown} not known; pairs by crossings at hidden centres ${JSON.stringify(where.other.hidden)}`);
if (bad.length) console.log('   BAD', JSON.stringify(bad.slice(0, 6)));
