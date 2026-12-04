// ranks_digest.mjs — data/ranks.jsonl (the output of mini_ranks.sh ranks) as a table.   node ranks_digest.mjs > data/ranks.md
import fs from 'node:fs';
import path from 'node:path';

const here = path.dirname(new URL(import.meta.url).pathname);
const rows = fs.readFileSync(path.join(here, 'data', 'ranks.jsonl'), 'utf8').split('\n').filter((l) => l.trim().startsWith('{')).map((l) => JSON.parse(l));
const bad = rows.filter((r) => r.failed), ok = rows.filter((r) => !r.failed);
const sigs = [...new Set(ok.map((r) => r.sig))];
const rng = (a) => (a.length ? (Math.min(...a) === Math.max(...a) ? String(a[0]) : Math.min(...a) + ' to ' + Math.max(...a)) : 'n/a');
const sum = (a, f) => a.reduce((s, r) => s + f(r), 0), pct = (a, b) => (b ? (100 * a / b).toFixed(1) + '%' : 'n/a');
console.log(`# Rules that read the ranks by length: what they change along a sweep (ranks.mjs, ${ok.length} sweeps of ${ok[0] ? ok[0].steps : '?'} steps, lines within ${ok[0] ? ok[0].R : '?'})\n`);
if (bad.length) console.log('FAILED: ' + bad.map((r) => `${r.sig} seed ${r.seed} ${r.kind || ''} ${r.cut || ''}: ${r.failed}`).join('; ') + '\n');
console.log('A change is counted when two classes that were both in sight at the step before have swapped places. "Crossings whose rule changes": the crossings in the picture between two bands whose relation changes (woven with one another / one over the other), as a share of all crossings in the picture at that step; not all of them change which band is on top.\n');
console.log('| surface | slider | sweeps | most in sight | the two shortest change, per sweep | steps at which the two shortest do not cross | the two shortest that cross change, per sweep | crossings whose rule changes then | tiers of two: steps with a change, per sweep | pairs of classes that change relation, per change | crossings whose rule changes then | swaps at places 1-2 / 2-3 / 3-4 / 4-5 / 5-6 / later, summed |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const sig of sigs) for (const kind of ['len', 'tw']) {
  const a = ok.filter((r) => r.sig === sig && r.kind === kind);
  if (!a.length) continue;
  const sw = [0, 1, 2, 3, 4, 5].map((k) => sum(a, (r) => r.swaps[k]));
  console.log(`| ${sig.replace(/\*/g, '\\*')} | ${kind === 'len' ? 'Length' : 'Twist'} | ${a.length} | ${Math.max(...a.map((r) => r.sightMax))} | ${rng(a.map((r) => r.pairChanges))} | ${pct(sum(a, (r) => r.twoNoCross), sum(a, (r) => r.steps2))} | ${rng(a.map((r) => r.crossPairChanges))} | ${pct(sum(a, (r) => r.crossPairCrossings), sum(a, (r) => r.crossPairOfAll))} | ${rng(a.map((r) => r.tierSteps))} | ${sum(a, (r) => r.tierSteps) ? (sum(a, (r) => r.tierPairs) / sum(a, (r) => r.tierSteps)).toFixed(1) : 'n/a'} | ${pct(sum(a, (r) => r.tierCrossings), sum(a, (r) => r.tierOfAll))} | ${sw.join(' / ')} |`);
}
console.log('\n## By sweep\n');
console.log('| surface | seed | slider | the two shortest change at | the two shortest that cross change at | tiers of two change at |');
console.log('|---|---|---|---|---|---|');
const list = (a) => (a.length ? (a.length > 14 ? a.slice(0, 14).join(', ') + ', ... (' + a.length + ')' : a.join(', ')) : 'never');
for (const r of ok) console.log(`| ${r.sig.replace(/\*/g, '\\*')} | ${r.seed} | ${r.kind === 'len' ? 'Length' : 'Twist'} ${r.cut} | ${list(r.where.pair)} | ${list(r.where.crossPair)} | ${list(r.where.tier)} |`);
