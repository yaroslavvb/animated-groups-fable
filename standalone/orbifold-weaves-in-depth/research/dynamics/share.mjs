// share.mjs — how much of a picture each rule weaves (Thu 3 Dec 2026).   bash run_share.sh > data/share.txt
//   node share.mjs <sig> <seed> [--R 2.5]
// At the opening or shaken state, among the crossings of bands in sight within R of the middle: how many are between
// the two shortest classes, between the two shortest that cross one another, among the three shortest, and inside a
// tier when the classes are taken two a tier by rising length. (Crossings where both bands have a width; a point
// where several lines meet counts once for each pair.)
import { surface, Follower, meet, crosses } from './dyn.mjs';

const args = process.argv.slice(2), opt = (name, d) => { const j = args.indexOf('--' + name); if (j < 0) return d; const v = args[j + 1]; args.splice(j, 2); return v; };
const R = Number(opt('R', 2.5)), [sig, seedText] = args, seed = Number(seedText || 0);
const m = surface(sig, { seed }), F = new Follower(m);
F.deep();
const sight = F.inSight(), lens = F.lens(), { lines } = F.lines(sight, R), z = Math.cosh(R);
const order = sight.slice().sort((a, b) => lens[a] - lens[b]), rank = new Map(order.map((id, i) => [id, i]));
const pair = new Map();
let total = 0;
for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
  if (lines[i].c === lines[j].c || !crosses(lines[i].n, lines[j].n) || !(meet(lines[i].n, lines[j].n)[2] <= z)) continue;
  total++;
  const a = Math.min(rank.get(lines[i].c), rank.get(lines[j].c)), b = Math.max(rank.get(lines[i].c), rank.get(lines[j].c)), key = a + ',' + b;
  pair.set(key, (pair.get(key) || 0) + 1);
}
const get = (a, b) => pair.get(a + ',' + b) || 0;
let firstCrossing = null;
for (let b = 1; b < order.length && !firstCrossing; b++) for (let a = 0; a < b && !firstCrossing; a++) if (get(a, b)) firstCrossing = [a, b];
let tiers = 0; for (let a = 0; a + 1 < order.length; a += 2) tiers += get(a, a + 1);
const pct = (x) => (total ? (100 * x / total).toFixed(1) + '%' : 'n/a');
console.log(`${sig} seed ${seed}: ${sight.length} classes in sight, ${lines.length} lines, ${total} crossings within ${R}; between the two shortest ${get(0, 1)} (${pct(get(0, 1))}); between the two shortest that cross (ranks ${firstCrossing ? firstCrossing.map((x) => x + 1).join(' and ') : 'none'}) ${firstCrossing ? get(...firstCrossing) : 0} (${pct(firstCrossing ? get(...firstCrossing) : 0)}); among the three shortest ${get(0, 1) + get(0, 2) + get(1, 2)} (${pct(get(0, 1) + get(0, 2) + get(1, 2))}); inside tiers of two ${tiers} (${pct(tiers)})`);
