// tiers_check.mjs — two statements about triangles, checked on the engine's lines (Thu 3 Dec 2026).
//   node tiers_check.mjs <sig> <seed> [--R 2.5]        (several states: run_tiers.sh > data/tiers_check.txt)
//
// (1) In the ALTERNATING interlacing of everything in sight, a triangle of three lines is cyclic exactly when each
//     of its sides is crossed by an even number of other lines between its two corners (so every triangle that no
//     other line crosses is cyclic).
// (2) In an interlacing by TIERS (the classes in sight by rising length, two a tier: the two of a tier alternate
//     with one another, a shorter tier lies over every longer one) no triangle is cyclic.
// Triangles with a corner through which another line passes are left out of (1) (the alternating rule says nothing
// there) and counted.
import { surface, Follower, triangles, meet, det3, mdot } from './dyn.mjs';

const args = process.argv.slice(2), opt = (name, d) => { const j = args.indexOf('--' + name); if (j < 0) return d; const v = args[j + 1]; args.splice(j, 2); return v; };
const R = Number(opt('R', 2.5)), [sig, seedText] = args, seed = Number(seedText || 0);
const m = surface(sig, { seed }), F = new Follower(m);
F.deep();
const sight = F.inSight(), lens = F.lens(), { lines } = F.lines(sight, R);
const sgn = (v) => (v < 0 ? -1 : 1), p0 = [Math.sinh(0.123) * Math.cos(0.7), Math.sinh(0.123) * Math.sin(0.7), Math.cosh(0.123)];
/** Line ia over line ib in the alternating interlacing of the lines `use` (places in lines); null if another of them passes through the crossing. */
function over(ia, ib, use) {
  const a = lines[ia].n, b = lines[ib].n, X = meet(a, b), s = sgn(det3(X, a, b));
  let c = (mdot(p0, a) < 0 ? 1 : 0) ^ (-s * mdot(p0, b) < 0 ? 1 : 0);
  for (const k of use) { if (k === ia || k === ib) continue; const u = mdot(X, lines[k].n); if (Math.abs(u) < 1e-9) return null; if (u * mdot(p0, lines[k].n) < 0) c ^= 1; }
  return c;
}
const all = lines.map((_, i) => i);
// tiers: the classes in sight by rising length, two a tier
const rank = new Map(sight.slice().sort((a, b) => lens[a] - lens[b]).map((id, i) => [id, i])), tierOf = (c) => Math.floor(rank.get(c) / 2);
const byTier = new Map();
for (let i = 0; i < lines.length; i++) { const t = tierOf(lines[i].c); if (!byTier.has(t)) byTier.set(t, []); byTier.get(t).push(i); }
const overTiers = (ia, ib) => { const ta = tierOf(lines[ia].c), tb = tierOf(lines[ib].c); return ta !== tb ? (ta < tb ? 1 : 0) : over(ia, ib, byTier.get(ta)); };
let n = 0, left = 0, cyc = 0, agree = 0, faces = 0, facesCyclic = 0, tierCyclic = 0, tierLeft = 0, tierN = 0;
for (const t of triangles(lines, R)) {
  if (Math.abs(t.d) <= 1e-8 * t.scale) { left++; continue; }
  const I = [t.a, t.b, t.c], V = [meet(lines[t.b].n, lines[t.c].n), meet(lines[t.a].n, lines[t.c].n), meet(lines[t.a].n, lines[t.b].n)];
  // (2) tiers
  const ot = [overTiers(t.a, t.b), overTiers(t.b, t.c), overTiers(t.c, t.a)];
  if (ot.includes(null)) tierLeft++; else { tierN++; if (ot[0] === ot[1] && ot[1] === ot[2]) tierCyclic++; }
  // (1) alternating
  const o = [over(t.a, t.b, all), over(t.b, t.c, all), over(t.c, t.a, all)];
  if (o.includes(null)) { left++; continue; }
  // the other lines that cross each side between its corners: side i lies on line I[i], between the two corners V[j], j != i
  let even = true, crossed = false, bad = false;
  for (let i = 0; i < 3 && !bad; i++) {
    const [P, Q] = [V[(i + 1) % 3], V[(i + 2) % 3]];
    let k = 0;
    for (let j = 0; j < lines.length; j++) { if (I.includes(j)) continue; const u = mdot(P, lines[j].n), v = mdot(Q, lines[j].n); if (Math.abs(u) < 1e-9 || Math.abs(v) < 1e-9) { bad = true; break; } if (u * v < 0) k++; }
    if (k) crossed = true;
    if (k & 1) even = false;
  }
  if (bad) { left++; continue; }
  n++;
  const cyclic = o[0] === o[1] && o[1] === o[2];
  if (cyclic) cyc++;
  if (cyclic === even) agree++;
  if (!crossed) { faces++; if (cyclic) facesCyclic++; }
}
console.log(`${sig} seed ${seed}: ${sight.length} classes in sight, ${lines.length} lines within ${R}. (1) alternating: triangles judged ${n} (left out ${left}); cyclic ${cyc}; "cyclic exactly when every side is crossed an even number of times" holds for ${agree} of ${n}; triangles no other line crosses ${faces}, of them cyclic ${facesCyclic}. (2) tiers of two by length: triangles judged ${tierN} (left out ${tierLeft}); cyclic ${tierCyclic}`);
