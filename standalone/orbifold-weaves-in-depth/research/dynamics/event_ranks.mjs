// event_ranks.mjs — which bands meet at the triple points the census saw on spheres with four points (Thu 3 Dec 2026).
//   node event_ranks.mjs > data/event_ranks.txt                   (on the mini: mini_ranks.sh)
//   node event_ranks.mjs twist_longer > data/event_ranks_longer.txt   (other files of data/, named without .jsonl)
//
// Every triple point of the census on a sphere with four points has two classes of one colour (data/tables.md,
// data/colours479.txt). In a pile whose order goes by colour, with the bands of one colour run into one another,
// such a point changes nothing. A rule that lifts some classes out of the pile (a woven pair on top of it) can be
// hurt by it: if a lifted class p and a class p' of its own colour, left in the pile, run into one another where they
// cross, and a class x of another colour lies under p and over p', the three cannot pass through one point.
// So, for each triple point: the three classes by their rank in length among those in sight and by what they part;
// whether the two of one colour are one of the two shortest classes and a longer colour-mate, or hold the shortest
// class of that colour; and whether the third class is one of the two shortest.
//
// The classes are found again without their numbers (a replayed sweep meets them in another order): the slider is
// set just before the value the census gives (by 0.00005 of the slider's range), and the triangles nearest to a point
// are read, as many as the census has triples of classes at that value.
import fs from 'node:fs';
import path from 'node:path';
import { surface, Follower, triangles, partOf, rankOf, apply, setTw, setLen, refresh, rangeOf } from './dyn.mjs';

const here = path.dirname(new URL(import.meta.url).pathname);
const named = process.argv.slice(2);
const files = named.length ? named : ['census_s0', 'census_s1', 'census_s2', 'four_points', 'four_points_more', 'ttuu'];
const four = (sig) => /^[0-9i]{4}$/.test((sig.match(/^k=([^&]+)/) || [null, sig])[1]);        // (a signature, or an address k=<signature>&...)
const moments = [];
let orbitsInAll = 0;
for (const f of files) {
  const p = path.join(here, 'data', f + '.jsonl');
  if (!fs.existsSync(p)) { console.log('missing ' + p); continue; }
  for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const r = JSON.parse(line);
    if (r.error || !four(r.sig) || (r.CUT || 1.9) !== 1.9) continue;
    const span = r.hi - r.lo, A = r.tri.filter((e) => e.A).sort((a, b) => a.x - b.x), orbits = [];
    for (const e of A) if (!orbits.some((o) => o.cls.join() === e.cls.join() && Math.abs(o.x - e.x) < 1e-6 * span && Math.abs(Math.log(o.mag0 / e.mag0)) < 1e-4)) orbits.push(e);   // (summarize.mjs orbits)
    orbitsInAll += orbits.length;
    for (const o of orbits) {
      let mo = moments.find((q) => q.sig === r.sig && q.seed === r.seed && q.cut === String(r.cut) && q.kind === r.kind && Math.abs(q.x - o.x) < 2e-5 * span);
      if (!mo) { mo = { sig: r.sig, seed: r.seed, cut: String(r.cut), kind: r.kind, x: o.x, orbits: 0, triples: new Set() }; moments.push(mo); }
      mo.orbits++; mo.triples.add(o.cls.join());
    }
  }
}
const typeText = (part, nF) => { if (!part) return '?'; if (!part.sep) return 'o'; let a = '', b = ''; for (let f = 0; f < nF; f++) if (part.mask >> f & 1) b += f; else a += f; return a + '|' + b; };
/** Copies of every point feature near the middle, the cusps as points of the rim (colours479.mjs). */
function pointsOf(F, R) {
  const geo = F.m.geo, st = geo.st, T = F.tiles, zt = Math.cosh(R + 4), z = Math.cosh(R), out = [], seen = new Set();
  T.evaluate(); T.grow(R + 0.5);
  for (let q = 0; q < T.y.length; q++) {
    const M = T.Mc[q];
    if (!(M[8] <= zt)) continue;
    const pp = st.pants[T.y[q]], ends = geo.hc[T.y[q]].end;
    for (let i = 0; i < 3; i++) {
      if (pp[i].f === undefined || pp[i].f === null) continue;
      if (ends[i].kind === 'cone') {
        const p = apply(M, ends[i].P);
        if (!(p[2] <= z)) continue;
        const key = pp[i].f + ':' + Math.round((p[0] / (1 + p[2])) * 2e5) + ':' + Math.round((p[1] / (1 + p[2])) * 2e5);
        if (!seen.has(key)) { seen.add(key); out.push({ f: pp[i].f, p }); }
      } else if (ends[i].kind === 'cusp') {
        if (!(M[8] <= z)) continue;
        const X = apply(M, ends[i].X), key = pp[i].f + ':X:' + Math.round((X[0] / X[2]) * 2e5) + ':' + Math.round((X[1] / X[2]) * 2e5);
        if (!seen.has(key)) { seen.add(key); out.push({ f: pp[i].f, X }); }
      }
    }
  }
  return out;
}
const tally = { triples: 0, twoOfOne: 0, three: 0, one: 0, liftedMate: 0, liftedMateThirdBelow: 0, bothTop2: 0, matesBelow: 0, thirdIsTop2: 0, hasShortestOfColour: 0, unread: 0 };
moments.sort((a, b) => (a.sig + ' ' + a.seed + a.kind).localeCompare(b.sig + ' ' + b.seed + b.kind) || a.x - b.x);
for (const ev of moments) {
  const m = surface(ev.sig, { seed: ev.seed }), F = new Follower(m), nF = m.st.orders.length, range = ev.kind === 'len' ? rangeOf(m) : { lo: -0.5, hi: 0.5 };
  const x = ev.x - 5e-5 * (range.hi - range.lo);
  if (ev.kind === 'len') setLen(m, ev.cut, x, true); else setTw(m, ev.cut, x, true);
  refresh(m); F.step(); F.deep();
  const lens = F.lens(), sight = F.inSight(), order = sight.slice().sort((a, b) => lens[a] - lens[b]), rank = new Map(order.map((id, k) => [id, k + 1]));
  const { lines } = F.lines(sight, 2.5), tri = triangles(lines, 2.5);
  const types = new Map(), text = new Map(), pts = pointsOf(F, 4.35);
  for (const id of sight) { const own = F.lines([id], 4.4).lines.map((l) => ({ n: l.n, k: l.c })), part = partOf(own, id, pts, nF); types.set(id, part ? rankOf(part, nF) : -9 - id); text.set(id, typeText(part, nF)); }
  const shortestOf = new Map();
  for (const id of order) if (!shortestOf.has(types.get(id))) shortestOf.set(types.get(id), id);
  const small = new Map();
  for (const t of tri) { const r = Math.abs(t.d) / t.scale, cls = [lines[t.a].c, lines[t.b].c, lines[t.c].c].sort((a, b) => rank.get(a) - rank.get(b)).join(','); if (!small.has(cls) || r < small.get(cls)) small.set(cls, r); }
  const near = [...small].sort((a, b) => a[1] - b[1]);
  console.log(`${ev.sig} seed ${ev.seed} ${ev.kind === 'len' ? 'Length' : 'Twist'} ${ev.cut} at ${ev.x} (read at ${x.toFixed(5)}; the census has ${ev.orbits} orbits of ${ev.triples.size} triples of classes there): in sight ${order.map((id) => lens[id].toFixed(3) + ' ' + text.get(id)).join(', ')}`);
  for (let k = 0; k < Math.min(near.length, ev.triples.size + 1); k++) {
    const [cls, r] = near[k], counted = k < ev.triples.size, ids = cls.split(',').map(Number), cols = ids.map((id) => types.get(id)), nCol = new Set(cols).size;
    let note = '';
    if (counted) tally.triples++;
    if (cols.some((c) => c < 0)) { if (counted) tally.unread++; }
    else if (nCol === 2) {
      const pairCol = cols.find((c, i) => cols.indexOf(c) !== i), mates = ids.filter((id) => types.get(id) === pairCol), third = ids.find((id) => types.get(id) !== pairCol);
      const top = mates.filter((id) => rank.get(id) <= 2).length, hasShortest = mates.includes(shortestOf.get(pairCol));
      note = `two of one colour (ranks ${mates.map((id) => rank.get(id)).join(' and ')}; the shortest of that colour among them: ${hasShortest}), the third of rank ${rank.get(third)}`;
      if (counted) { tally.twoOfOne++; if (top === 1) tally.liftedMate++; if (top === 1 && rank.get(third) > 2) tally.liftedMateThirdBelow++; if (top === 2) tally.bothTop2++; if (top === 0) tally.matesBelow++; if (rank.get(third) <= 2) tally.thirdIsTop2++; if (hasShortest) tally.hasShortestOfColour++; }
    } else if (counted) { if (nCol === 3) tally.three++; else tally.one++; }
    console.log(`   ${counted ? 'the' : '(the next smallest, not counted:'} classes of ranks ${ids.map((id) => rank.get(id)).join(', ')} (${ids.map((id) => text.get(id)).join(' · ')}), determinant ${r.toExponential(2)} of its scale: ${nCol} colours${note ? '; ' + note : ''}${counted ? '' : ')'}`);
  }
}
console.log(`\nfiles ${files.join(', ')}: the census on spheres with four points (the page's window): ${orbitsInAll} orbits at ${moments.length} values of a slider, ${moments.reduce((a, q) => a + q.triples.size, 0)} triples of classes; read again here: ${tally.triples}`);
console.log(`of the ${tally.triples}: two classes of one colour ${tally.twoOfOne}, three colours ${tally.three}, one colour ${tally.one}, a colour not read ${tally.unread}`);
console.log(`of the ${tally.twoOfOne} with two of one colour: those two are one of the two shortest classes in sight and a longer class of its colour at ${tally.liftedMate} (the third class is then not one of the two shortest at ${tally.liftedMateThirdBelow}); both of the two shortest at ${tally.bothTop2}; neither at ${tally.matesBelow}; the two hold the shortest class of their colour at ${tally.hasShortestOfColour}; the third class is one of the two shortest at ${tally.thirdIsTop2}`);
