// sweep-mirror.mjs — at which Twists of a sweep the whole symmetry group of the lines is larger than the hidden group
// alone (index 8 on 3333, 4 on o3: a mirror state), and where the whole search was not made.
//   node sweep-mirror.mjs data/sweep-3333.jsonl
import fs from 'node:fs';
const rows = fs.readFileSync(process.argv[2], 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const byIndex = {}, notMade = {}, pageOne = {};
let made = 0;
for (const r of rows) {
  const w = r.short && r.short.whole;
  if (w && !w.note) { made++; const k = w.index; (byIndex[k] = byIndex[k] || new Set()).add(r.tw); }
  else notMade[r.len] = (notMade[r.len] || 0) + 1;
  if (r.page && r.page.classes === 1) pageOne[r.len] = (pageOne[r.len] || 0) + 1;
}
console.log('whole search of the short triple made at', made, 'of', rows.length, 'states');
for (const [k, s] of Object.entries(byIndex)) console.log('  index', k, 'at Twists', [...s].sort((a, b) => a - b).join(' '));
console.log('  not made (covering radius above the cap, or no triple), states by Length:', JSON.stringify(notMade));
console.log('the page shows one class only, states by Length (of 41 Twists):', JSON.stringify(pageOne));
// the thinnest triangle of the short triple by Length
const thin = {};
for (const r of rows) { const a = r.short && r.short.minAngle; if (a === undefined) continue; if (!(r.len in thin) || a < thin[r.len].a) thin[r.len] = { a, tw: r.tw }; }
console.log('smallest angle of the short triple\'s empty triangle, by Length (and the Twist where):', Object.entries(thin).filter((e, i) => i % 4 === 0).map(([l, o]) => `${l}: ${o.a.toFixed(4)} (${o.tw})`).join('  '));
