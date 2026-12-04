// check-sweeps.mjs — in the sweeps (data/sweep-*.json): did the entering rule ever fail along a ring? And the totals.
import fs from 'node:fs';
let states = 0, ringBad = 0, chainBad = 0, chainRuns = 0, ringLens = 0, chainLens = 0, chainTriple = 0;
for (const f of fs.readdirSync('data').filter((x) => x.startsWith('sweep-'))) {
  const d = JSON.parse(fs.readFileSync('data/' + f, 'utf8'));
  for (const [k, v] of Object.entries(d.sweeps)) {
    const rings = k.endsWith('rings');
    states += d.steps + 1;
    for (const r of v.runs) { const bad = r.d.split(',').some((x) => x !== '0' && x !== '-'); if (rings && bad) ringBad++; if (!rings) { chainRuns++; if (bad) chainBad++; } }
    if (rings) ringLens += v.lensEvents; else { chainLens += v.lensEvents; chainTriple += v.tripleEvents; }
  }
}
console.log(JSON.stringify({ files: fs.readdirSync('data').filter((x) => x.startsWith('sweep-')).length, statesPerPrint: states / 2, ringRunsWithDefects: ringBad, chainRuns, chainRunsWithDefects: chainBad, ringLensEvents: ringLens, chainLensEvents: chainLens, chainTripleEvents: chainTriple }));
