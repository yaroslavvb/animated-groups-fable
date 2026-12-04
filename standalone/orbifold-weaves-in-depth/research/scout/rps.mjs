// rps.mjs — scouting: "rock, paper, scissors". The three partition colours in a CYCLIC order (0 over 1, 1 over 2, 2 over 0).
// With one class of each type: is that the alternating interlacing? With every class in sight: how alternating is it?
import { crossings, alternationDefects } from '../recipe/weavelab.mjs';
import { build, points } from './types.mjs';
const sig = process.argv[2] || '3333', seed = Number(process.argv[3] || 0), R = Number(process.argv[4] || 3.6);
const S = build(sig, { seed, R });
const beats = (s, t) => (s - t + 3) % 3 === 2;            // 0 beats 1, 1 beats 2, 2 beats 0
function run(keep, label) {
  const lines = S.lines.filter((l) => keep.has(l.k)), X = crossings(lines, R - 0.3).filter((x) => S.type.get(lines[x.i].k) !== S.type.get(lines[x.j].k));
  for (const x of X) { const ti = S.type.get(lines[x.i].k), tj = S.type.get(lines[x.j].k); x.over = beats(ti, tj) ? x.i : x.j; }
  const inner = X.filter((x) => x.p[2] <= Math.cosh(R - 1.4)), d = alternationDefects(lines, inner);
  console.log(`${sig} seed ${seed} ${label}: classes ${[...keep].length}, lines ${lines.length}, crossings between types ${X.length}; neighbours along a line that do not alternate: ${d.bad} of ${d.pairs}`);
}
const byType = new Map();
for (const [k, t] of S.type) { if (t === null || t < 0) continue; const cur = byType.get(t); if (cur === undefined || S.W.classes[k].len < S.W.classes[cur].len) byType.set(t, k); }
console.log('types present', [...byType].map(([t, k]) => `type ${t}: #${k} (${S.W.classes[k].len.toFixed(3)})`).join(', '));
run(new Set(byType.values()), 'one class of each type');
run(new Set([...S.type].filter(([, t]) => t !== null && t >= 0).map(([k]) => k)), 'every class in sight');
