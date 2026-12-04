// run.mjs — the whole symmetry group of the weave's lines at a generic state, against the surface's own group.
//
//   node run.mjs <sig | address> [seed=1] [--default] [--cut=1.9] [--rsmax=2.7] [--json=<file>] [--wide] [--loose]
//
// The surface is cut into pairs of pants and every Length and Twist drawn at random (seed), unless --default (the
// state the page opens on) or an address is given. See analyse.mjs for what is computed and why nothing is missed.

import fs from 'node:fs';
import { genericState, modelOf } from './hslib.mjs';
import { analyse, report } from './analyse.mjs';

const args = process.argv.slice(2), flags = args.filter((a) => a.startsWith('--')), pos = args.filter((a) => !a.startsWith('--'));
const opt = (name, dflt) => { const f = flags.find((a) => a.startsWith('--' + name + '=')); return f ? f.slice(name.length + 3) : dflt; };
const sig = pos[0] || '3333', seed = Number(pos[1] || 1);
const m = flags.includes('--default') || /=/.test(sig) ? modelOf(sig) : genericState(sig, seed);
const t0 = Date.now();
const r = analyse(m, { CUT: Number(opt('cut', 1.9)), RsMax: Number(opt('rsmax', 2.7)), Rtest: Number(opt('rtest', 2.2)), wide: flags.includes('--wide'), simple: !flags.includes('--loose') });
console.log(report(sig, flags.includes('--default') ? 'default' : seed, r.out));
console.log(`  (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
const jf = opt('json', null);
if (jf) fs.writeFileSync(jf, JSON.stringify({ sig, seed, ...r.out }, null, 1));
