// batch.mjs — run.mjs for several surfaces and seeds in one process; each result is printed and kept in data/.
//
//   node batch.mjs <sig,sig,...> <seed,seed,...> [--cut=1.9] [--rsmax=2.7] [--rtest=2.2] [--budget=50] [--tag=x] [--default] [--loose] [--wide]
import fs from 'node:fs';
import { genericState, modelOf } from './hslib.mjs';
import { analyse, report } from './analyse.mjs';

const args = process.argv.slice(2), flags = args.filter((a) => a.startsWith('--')), pos = args.filter((a) => !a.startsWith('--'));
const opt = (name, dflt) => { const f = flags.find((a) => a.startsWith('--' + name + '=')); return f ? f.slice(name.length + 3) : dflt; };
const sigs = pos[0].split(','), seeds = (pos[1] || '1').split(',').map(Number), budget = Number(opt('budget', 50)) * 1000, tag = opt('tag', '');
// (copy in research/: the JSON of each run goes to $HS_JSON_DIR, default data/json; digest.mjs condenses it)
const JDIR = process.env.HS_JSON_DIR || 'data/json';
fs.mkdirSync(JDIR, { recursive: true });
const t00 = Date.now();
for (const sig of sigs) for (const seed of seeds) {
  if (Date.now() - t00 > budget) { console.log(`${sig} seed ${seed}: NOT RUN (out of time)`); continue; }
  const t0 = Date.now();
  try {
    const m = flags.includes('--default') ? modelOf(sig) : genericState(sig, seed);
    const r = analyse(m, { CUT: Number(opt('cut', 1.9)), RsMax: Number(opt('rsmax', 2.7)), Rtest: Number(opt('rtest', 2.2)), simple: !flags.includes('--loose'), wide: flags.includes('--wide') });
    console.log(report(sig, flags.includes('--default') ? 'default' : seed, r.out));
    fs.writeFileSync(`${JDIR}/sym-${sig.replace(/\*/g, 'x')}-${flags.includes('--default') ? 'default' : seed}${tag ? '-' + tag : ''}.json`, JSON.stringify({ sig, seed, ...r.out }, null, 1));
  } catch (e) { console.log(`${sig} seed ${seed}: ERROR ${e.message}`); }
  console.log(`  (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}
