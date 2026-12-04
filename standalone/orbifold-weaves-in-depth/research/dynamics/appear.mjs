// appear.mjs — what a band coming into sight does to an alternating weave of everything in sight (Thu 3 Dec 2026).
//   node appear.mjs <sig> <seed> <cut> <len|tw> [--steps 400] [--R 2.5] [--show 1]
//
// The alternating interlacing of a set of lines is read off the two-colouring of their faces (colour of a face: the
// parity of the number of lines between it and a base point). Here the base point is a copy of the first cone
// point, P: on a sphere with cone points of order 3 and more every copy of P then has the same colour (checked
// below at every event), so the rule is the pattern's own.
// A new class c adds its lines to the count: the colour changes exactly where an odd number of lines of c lie
// between the place and the base point, and so does who is on top at every OLD crossing there. The other alternating
// interlacing of the new set is this one turned over, which changes the complementary set of old crossings. So at
// least min(s, 1 - s) of the old crossings change hands at the instant the band appears (with no width yet).
// For every class that comes into sight during the sweep: the old crossings within R of the middle, the share s that
// changes, and min(s, 1 - s). With --show: the same split by the two classes that cross.

import { surface, Follower, setLen, setTw, refresh, rangeOf, mdot, meet, crosses, det3 } from './dyn.mjs';

const args = process.argv.slice(2), opt = (name, d) => { const j = args.indexOf('--' + name); if (j < 0) return d; const v = args[j + 1]; args.splice(j, 2); return v; };
const nSteps = Number(opt('steps', 400)), R = Number(opt('R', 2.5)), show = Number(opt('show', 0));
const [sig, seedText, cutId, kind] = args, seed = Number(seedText);
const m = surface(sig, { seed }), F = new Follower(m), nF = m.st.orders.length;
const range = kind === 'len' ? rangeOf(m) : { lo: -0.5, hi: 0.5 };
const sgn = (x) => (x < 0 ? -1 : 1);

/** over(a, b) at their crossing X among the lines `all` with base point p0: is a on top? (the colour of the sector on a's + side that b leaves behind) */
function over(all, ia, ib, p0) {
  const a = all[ia].n, b = all[ib].n, X = meet(a, b), s = sgn(det3(X, a, b));
  let c = (mdot(p0, a) < 0 ? 1 : 0) ^ (-s * mdot(p0, b) < 0 ? 1 : 0);
  for (let k = 0; k < all.length; k++) { if (k === ia || k === ib) continue; if (mdot(X, all[k].n) * mdot(p0, all[k].n) < 0) c ^= 1; }
  return c;
}

let prev = null; const events = [];
for (let i = 0; i <= nSteps; i++) {
  const v = range.lo + ((range.hi - range.lo) * i) / nSteps;
  if (kind === 'len') setLen(m, cutId, v, true); else setTw(m, cutId, v, true);
  refresh(m);
  F.step();
  const sight = F.inSight(), sset = new Set(sight);
  if (prev) {
    const born = sight.filter((id) => !prev.has(id));
    if (born.length) {
      // the picture: every line in sight that meets the disc of radius R + 1 (a line farther off parts nothing in the disc from the base point)
      const { lines } = F.lines(sight, R + 1.2);
      F.tiles.grow(R + 1.5);
      const pts = F.tiles.points(R + 1), P = pts.filter((q) => q.f === 0).sort((a, b) => a.p[2] - b.p[2]);
      const p0 = P[0].p;
      for (const c of born) {
        const neu = lines.filter((l) => l.c === c), old = lines.filter((l) => l.c !== c && !born.includes(l.c) || (l.c !== c && born.indexOf(l.c) < born.indexOf(c)));
        // (classes born at the same step are taken one after the other)
        const all = [...old, ...neu];
        const parity = (X) => { let n = 0; for (const l of neu) if (mdot(X, l.n) * mdot(p0, l.n) < 0) n ^= 1; return n; };
        // is the colouring the pattern's own? every copy of P of one colour, before and after
        let badOld = 0, badNew = 0;
        for (const q of P) { let a = 0, b = 0; for (const l of old) if (mdot(q.p, l.n) * mdot(p0, l.n) < 0) a ^= 1; for (const l of all) if (mdot(q.p, l.n) * mdot(p0, l.n) < 0) b ^= 1; badOld += a; badNew += b; }
        // which features lie beyond c, seen from P
        const beyond = new Map();
        for (const q of pts) { const b = parity(q.p); const was = beyond.get(q.f); beyond.set(q.f, was === undefined ? b : was === b ? b : -1); }
        let n = 0, flipped = 0, checked = 0, agree = 0; const byPair = new Map();
        const z = Math.cosh(R);
        for (let a = 0; a < old.length; a++) for (let b = a + 1; b < old.length; b++) {
          if (old[a].c === old[b].c || !crosses(old[a].n, old[b].n)) continue;
          const X = meet(old[a].n, old[b].n);
          if (!(X[2] <= z)) continue;
          const f = parity(X);
          n++; flipped += f;
          // (the same, by the rule itself: who is on top among the old lines, and among all)
          if (checked < 400) { checked++; if ((over(old, a, b, p0) ^ over(all, a, b, p0)) === f) agree++; }
          const key = Math.min(old[a].c, old[b].c) + 'x' + Math.max(old[a].c, old[b].c), row = byPair.get(key) || [0, 0];
          row[0]++; row[1] += f; byPair.set(key, row);
        }
        const s = n ? flipped / n : 0;
        events.push({ x: v, c, len: F.lens()[c], lmin: F.W.lmin, oldClasses: new Set(old.map((l) => l.c)).size, crossings: n, flipped, s, min: Math.min(s, 1 - s), badOld, badNew, P: P.length, checked, agree, beyond: [...beyond].sort((a, b) => a[0] - b[0]).map(([f, b]) => (b < 0 ? '?' : b)).join(''), byPair });
      }
    }
  }
  prev = sset;
}
console.log(`${sig} seed ${seed} cut ${cutId} ${kind}: ${nSteps} steps, R ${R}: ${events.length} classes come into sight`);
for (const e of events) {
  console.log(`  at ${e.x.toFixed(4)} class ${e.c} (length ${e.len.toFixed(3)} = ${(e.len / e.lmin).toFixed(3)} x the shortest), ${e.oldClasses} classes already in sight: ${e.crossings} old crossings within R, ${e.flipped} change (s = ${e.s.toFixed(3)}), min(s, 1-s) = ${e.min.toFixed(3)}; features beyond the new class, seen from P: ${e.beyond}; copies of P of the other colour before/after: ${e.badOld}/${e.badNew} of ${e.P}; the rule itself agrees at ${e.agree} of ${e.checked} crossings`);
  if (show) for (const [k, r] of e.byPair) console.log(`      classes ${k}: ${r[1]} of ${r[0]} change`);
}
const withX = events.filter((e) => e.crossings > 0);
if (withX.length) {
  const mins = withX.map((e) => e.min).sort((a, b) => a - b), tot = withX.reduce((a, e) => a + e.crossings, 0), fl = withX.reduce((a, e) => a + Math.min(e.flipped, e.crossings - e.flipped), 0);
  console.log(`  over the ${withX.length} events with old crossings: min(s, 1-s) from ${mins[0].toFixed(3)} to ${mins[mins.length - 1].toFixed(3)}, median ${mins[Math.floor(mins.length / 2)].toFixed(3)}; crossings that must change, summed: ${fl} of ${tot} (${(100 * fl / tot).toFixed(1)}%)`);
}
