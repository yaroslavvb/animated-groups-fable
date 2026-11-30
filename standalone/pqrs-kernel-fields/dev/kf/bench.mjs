// bench.mjs — CPU ms of fieldData per slider frame (warm): the cut's Twist stepped as a drag would, a fresh state each frame.
// node dev/kf/bench.mjs [sig ...] [--frames 40]
import { stateFor, withNumbers } from '../../../pqrs-pillows/src/state.js';
import { fieldData } from '../../src/kf/data.js';
import { DEFAULT_LOOK } from '../../src/kf/params.js';
const args = process.argv.slice(2), fi = args.indexOf('--frames'), frames = fi >= 0 ? Number(args[fi + 1]) : 40;
const sigs = args.filter((a, i) => !a.startsWith('--') && (fi < 0 || i !== fi + 1));
const list = sigs.length ? sigs : ['2222', '3333', '2223', '2345', '4444', '2229', '9999'];
const out = {};
for (const sig of list) {
  let st = stateFor(sig);
  const ms = [], parts = [];
  for (let i = 0; i < frames; i++) {
    st = withNumbers(st, { tw: Math.max(-0.5, Math.min(0.5, st.tw + 0.003)) });
    const t0 = performance.now(), fd = fieldData(st, DEFAULT_LOOK), t = performance.now() - t0;
    ms.push(t); parts.push(fd.stats.ms);
  }
  const warm = ms.slice(Math.floor(frames / 4)).sort((a, b) => a - b), med = warm[Math.floor(warm.length / 2)];
  const pm = (k) => { const v = parts.slice(Math.floor(frames / 4)).map((p) => p[k]).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; };
  out[sig] = { first: ms[0], median: med, p90: warm[Math.floor(0.9 * warm.length)], max: warm[warm.length - 1], group: pm('group'), reference: pm('reference'), atoms: pm('atoms'), texture: pm('texture') };
  console.log(sig.padEnd(5), Object.entries(out[sig]).map(([k, v]) => `${k} ${v.toFixed(2)}`).join('  '));
}
if (process.env.KF_BENCH_OUT) (await import('node:fs')).writeFileSync(process.env.KF_BENCH_OUT, JSON.stringify(out, null, 1));
