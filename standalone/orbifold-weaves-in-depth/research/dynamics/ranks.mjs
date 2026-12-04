// ranks.mjs — what a rule that reads the bands' ranks by length has to change while a slider moves (Thu 3 Dec 2026).
//   node ranks.mjs <sig> <seed> [<cut> <len|tw> | all] [--steps 400] [--R 2.5]        (one JSON line a sweep)
//   all surfaces: mini_ranks.sh -> data/ranks.jsonl;   node ranks_digest.mjs > data/ranks.md
//
// Three rules read ranks: "the two shortest are woven", "the two shortest that cross one another are woven", and
// "tiers of two by rising length". None of them changes at a triple point (every triangle is acyclic under each),
// and none changes when a class comes into sight or leaves (it does so as the longest, with no width). What does
// change them is two classes having the same length for a moment and swapping places. Counted along each sweep:
//   - the swaps of two classes in sight, by the place of the upper one (1: the two shortest swap, 2: the second and
//     the third, ...); lengths nearer than 1e-9 count as equal and keep the order of their numbers;
//   - how often the pair of the two shortest changes, and at how many steps those two do not cross at all;
//   - how often the pair of the two shortest THAT CROSS changes (the first pair by rank whose lines cross within R),
//     and how many crossings in the picture lie between the bands of the old pair or of the new one, against all;
//   - tiers of two: the steps at which some two classes (both in sight before and after) change their relation
//     (in one tier / one above the other), how many such pairs, and how many crossings in the picture are theirs.
import { surface, sliders, Follower, meet, crosses, setLen, setTw, refresh, rangeOf } from './dyn.mjs';

export function sweep(sig, seed, cutId, kind, { nSteps = 400, R = 2.5 } = {}) {
  const m = surface(sig, { seed }), F = new Follower(m), z = Math.cosh(R);
  F.deep();
  const range = kind === 'len' ? rangeOf(m) : { lo: -0.5, hi: 0.5 };
  const o = { sig, seed, cut: Number(cutId), kind, steps: nSteps + 1, R, steps2: 0, twoNoCross: 0, noCrossingPair: 0, pairChanges: 0, crossPairChanges: 0, crossPairCrossings: 0, crossPairOfAll: 0,
    swaps: [0, 0, 0, 0, 0, 0], tierSteps: 0, tierPairs: 0, tierCrossings: 0, tierOfAll: 0, sightMax: 0, where: { pair: [], crossPair: [], tier: [] } };
  let prev = null;
  for (let i = 0; i <= nSteps; i++) {
    const v = range.lo + ((range.hi - range.lo) * i) / nSteps;
    if (kind === 'len') setLen(m, cutId, v, true); else setTw(m, cutId, v, true);
    refresh(m); F.step();
    const sight = F.inSight(), lens = F.lens();
    o.sightMax = Math.max(o.sightMax, sight.length);
    const order = sight.slice().sort((a, b) => Math.round(lens[a] * 1e9) - Math.round(lens[b] * 1e9) || a - b), rank = new Map(order.map((id, k) => [id, k]));
    const { lines } = F.lines(sight, R), X = new Map();
    let total = 0;
    for (let a = 0; a < lines.length; a++) for (let b = a + 1; b < lines.length; b++) {
      if (lines[a].c === lines[b].c || !crosses(lines[a].n, lines[b].n) || !(meet(lines[a].n, lines[b].n)[2] <= z)) continue;
      const key = Math.min(lines[a].c, lines[b].c) + ',' + Math.max(lines[a].c, lines[b].c);
      X.set(key, (X.get(key) || 0) + 1); total++;
    }
    const xOf = (a, b) => X.get(Math.min(a, b) + ',' + Math.max(a, b)) || 0;
    const two = order.length >= 2 ? [order[0], order[1]].sort((a, b) => a - b) : null;
    let cp = null;
    for (let b = 1; b < order.length && !cp; b++) for (let a = 0; a < b && !cp; a++) if (xOf(order[a], order[b])) cp = [order[a], order[b]].sort((x, y) => x - y);
    if (order.length >= 2) { o.steps2++; if (!xOf(order[0], order[1])) o.twoNoCross++; if (!cp) o.noCrossingPair++; }
    if (prev) {
      if (two && prev.two && two.join() !== prev.two.join()) { o.pairChanges++; o.where.pair.push(+v.toFixed(4)); }
      if (cp && prev.cp && cp.join() !== prev.cp.join()) {
        o.crossPairChanges++; o.where.crossPair.push(+v.toFixed(4));
        const n = xOf(cp[0], cp[1]) + (prev.cp.every((id) => rank.has(id)) ? xOf(prev.cp[0], prev.cp[1]) : 0);
        o.crossPairCrossings += n; o.crossPairOfAll += total;
      }
      // swaps, among the classes in sight before and now
      const common = order.filter((id) => prev.rank.has(id));
      for (let a = 0; a < common.length; a++) for (let b = a + 1; b < common.length; b++) if (prev.rank.get(common[a]) > prev.rank.get(common[b])) o.swaps[Math.min(5, rank.get(common[a]))]++;
      // tiers of two
      const tier = (r, id) => Math.floor(r.get(id) / 2), rel = (r, a, b) => Math.sign(tier(r, a) - tier(r, b));
      let pairs = 0, cr = 0;
      for (let a = 0; a < common.length; a++) for (let b = a + 1; b < common.length; b++) if (rel(rank, common[a], common[b]) !== rel(prev.rank, common[a], common[b])) { pairs++; cr += xOf(common[a], common[b]); }
      if (pairs) { o.tierSteps++; o.tierPairs += pairs; o.tierCrossings += cr; o.tierOfAll += total; o.where.tier.push(+v.toFixed(4)); }
    }
    prev = { rank, two, cp };
  }
  return o;
}

if (process.argv[1] && process.argv[1].endsWith('ranks.mjs')) {
  const args = process.argv.slice(2), opt = (name, d) => { const j = args.indexOf('--' + name); if (j < 0) return d; const v = args[j + 1]; args.splice(j, 2); return v; };
  const nSteps = Number(opt('steps', 400)), R = Number(opt('R', 2.5));
  const [sig, seedText, which, kindArg] = args, seed = Number(seedText || 0);
  const todo = !which || which === 'all' ? sliders(surface(sig, { seed })) : [{ id: which, kind: kindArg }];
  for (const s of todo) {
    try { console.log(JSON.stringify(sweep(sig, seed, s.id, s.kind, { nSteps, R }))); }
    catch (e) { console.log(JSON.stringify({ sig, seed, cut: Number(s.id), kind: s.kind, failed: String(e && e.message || e) })); }
  }
}
