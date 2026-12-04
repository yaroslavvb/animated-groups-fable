// handles.mjs — surfaces with handles: how often each class in sight crosses each waist (the number, not only its
// parity), against the colour the page gives it.     node handles.mjs > logs/handles.log   (writes data/handles.json)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { picture, modelOf, shake, stabiliserOf, alongWaists, nameOf } from './colourlab.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url)), out = [];
for (const [sig, seed, CUT] of [['o3', 0, 3.4], ['o3', 1, 3.4], ['o33', 0, 3.0], ['o33', 1, 3.0], ['of', 0, 3.2], ['o*', 0, 3.2], ['o2222', 1, 2.8], ['oo', 0, 2.6], ['oo', 1, 2.6]]) {
  const m = modelOf(sig); if (seed) shake(m, seed);
  const weaveOpts = { W0: 0.055, CUT, FADE0: CUT - 0.5 };
  let P = picture(m, { R: 2.6, weaveOpts });
  const longest = Math.max(...P.classes.map((c) => c.len));
  P = picture(m, { R: Math.min(6.4, longest / 2 + 2.2), weaveOpts });
  const table = new Map();
  let short = 0;
  for (const c of P.classes) {
    const st = stabiliserOf(P, c.k), al = alongWaists(P, c, st), v = P.waists.map(([id]) => al[id] || 0);
    // (a count is whole only if the picture reaches along the whole period)
    const key = v.join(',') + ' | ' + c.rule + ' | ' + nameOf(c.colour);
    table.set(key, (table.get(key) || 0) + 1);
  }
  const rows = [...table].map(([k, n]) => { const [v, rule, colour] = k.split(' | '); return { crossings: v, rule, colour, classes: n }; }).sort((a, b) => (a.crossings < b.crossings ? -1 : 1));
  const byColour = new Map(); for (const r of rows) { let s = byColour.get(r.colour); if (!s) byColour.set(r.colour, s = new Set()); s.add(r.crossings + ' ' + r.rule); }
  out.push({ sig, seed, CUT, classes: P.classes.length, waists: P.waists.length, rows });
  console.log(`${sig} seed ${seed}, classes up to ${CUT} times the shortest: ${P.classes.length} in sight; crossings of each waist in one period -> rule, colour: classes`);
  for (const r of rows) console.log(`     ${r.crossings.padEnd(5)} ${r.rule.padEnd(10)} ${r.colour.padEnd(9)} ${r.classes}`);
  console.log('     kinds (crossings, rule) under one colour: ' + [...byColour].map(([c, s]) => c + ' ' + s.size).join(', '));
}
fs.writeFileSync(path.join(HERE, 'data', 'handles.json'), JSON.stringify(out, null, 1));
