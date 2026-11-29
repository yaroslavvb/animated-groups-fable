// node dev/solid/probe-chain.mjs [k ...]  : the chainmail's numbers for a few states, and (with --weaves) how far the
// collars are from PQRS weaves' own (docs/pqrs-weaves/weave-math.mjs), ring against ring.
import { chainmailOf } from '../../src/chainmail.js';
import { stateFor, withNumbers } from '../../src/state.js';

const args = process.argv.slice(2), weaves = args.includes('--weaves');
const ks = args.filter((a) => /^[2-9]{4}$/.test(a));
const mdot = (a, b) => a[2] * b[2] - a[0] * b[0] - a[1] * b[1];
const distH = (a, b) => Math.acosh(Math.max(1, mdot(a, b)));
const distE = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

let W = null;
if (weaves) W = await import('../../../../docs/pqrs-weaves/weave-math.mjs');

for (const k of ks.length ? ks : ['3333', '2222', '2223', '2345', '4444']) {
  for (const tweak of [null, { tw: 0.2 }, { L: 'long' }]) {
    let st = stateFor(k);
    if (tweak && tweak.tw) st = withNumbers(st, { tw: tweak.tw });
    if (tweak && tweak.L) st = withNumbers(st, { L: st.L * 1.8 });
    const t0 = performance.now(), C = chainmailOf(st), ms = performance.now() - t0;
    const dist = C.kind === 'H' ? distH : distE;
    const rows = C.cones.map((c) => {
      const N = c.ring.length;
      // the ring is closed under the cone point's turn: point i + m is point i turned; so |c - p_i| = |c - p_(i+m)|
      let sym = 0;
      for (let i = 0; i < N; i++) sym = Math.max(sym, Math.abs(dist(c.centre, c.ring[i]) - dist(c.centre, c.ring[(i + c.m) % N])));
      return `${'PQRS'[c.f]}${c.order} N=${N} m=${c.m} reach=${c.reach.toFixed(3)} cell=${c.cell.length} exact=${c.exact} sym=${sym.toExponential(1)}`;
    });
    const t1 = performance.now(), copies = C.copies(C.kind === 'H' ? [0, 0, 1] : [0, 0, 1], C.kind === 'H' ? 5.4 : 6), ms2 = performance.now() - t1;
    console.log(`${k} L=${st.L.toFixed(3)} tw=${st.tw.toFixed(3)}  ${ms.toFixed(1)} ms; copies ${copies.length} in ${ms2.toFixed(1)} ms\n   ` + rows.join('\n   '));
  }
}
