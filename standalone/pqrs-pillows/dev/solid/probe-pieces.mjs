// node dev/solid/probe-pieces.mjs [hash-like 'k l tw' ...] | --sweep : the over-pieces of the interlinked chainmail:
// for each linked pair how far its piece goes either way from the crossing (forward: away from the lens; back: into
// it), where the mate's ribbon lies clear (covered) and where another ribbon of its name comes on (blocked).
import { chainmailOf } from '../../src/chainmail.js';
import * as S from '../../src/state.js';
const fmt = (w) => `body ${w.body.toFixed(3)} covered ${w.covered < 0 ? '-' : w.covered.toFixed(3)} blocked ${w.blocked < 0 ? '-' : w.blocked.toFixed(3)} ${w.clean ? 'clean' : 'TIGHT'}`;
const one = (k, L, tw, perm, say = true) => {
  let st = S.stateFor(k);
  if (perm) st = { ...st, perm: perm.split('').map(Number) };
  st = S.withNumbers(st, { ...(L ? { L } : {}), tw });
  const t0 = performance.now(), C = chainmailOf(st, { link: true }), ms = performance.now() - t0;
  const out = [];
  for (const pr of C.link.pairs) {
    if (say) console.log(`${k} L ${st.L.toFixed(3)} tw ${tw} ${'PQRS'[pr.x]}${'PQRS'[pr.y]}: free ${pr.free} ok ${pr.ok}` + (pr.ok ? ` sin ${pr.sin.toFixed(2)} rooms ${pr.rooms.map((x) => x.toFixed(2))} | forward ${fmt(pr.walked[0])} | back ${fmt(pr.walked[1])}` : '') + ` (${ms.toFixed(0)} ms)`);
    out.push(pr);
  }
  return out;
};
const args = process.argv.slice(2);
if (args[0] === '--sweep') {
  const ks = ['2222', '3333', '2223', '2345', '4444', '2233', '2333', '2244', '3456', '2226', '2255', '3344', '2399', '9999'];
  let n = 0, linked = 0, tightF = 0, tightB = 0, never = 0;
  const worst = [];
  for (const k of ks) {
    const base = S.stateFor(k);
    for (const Lf of [0.6, 0.8, 1, 1.25, 1.5]) for (let t = 0; t < 8; t++) {
      const tw = -0.5 + (t + 0.5) / 8;
      let prs;
      try { prs = one(k, base.L * Lf, tw, null, false); } catch (err) { continue; }
      for (const pr of prs) {
        n++;
        if (!pr.ok) continue;
        linked++;
        if (!pr.walked[0].clean) { tightF++; if (pr.walked[0].covered < 0) never++; worst.push(`${k} L ${(base.L * Lf).toFixed(3)} tw ${tw} ${'PQRS'[pr.x]}${'PQRS'[pr.y]} forward ${fmt(pr.walked[0])}`); }
        if (!pr.walked[1].clean) tightB++;
      }
    }
  }
  console.log(`${n} pillows, ${linked} linked; forward not clean ${tightF} (of them ${never} never clear of the mate), back (into the lens) not clean ${tightB}`);
  console.log(worst.slice(0, 40).join('\n'));
} else for (let i = 0; i + 2 < args.length + 1; i += 4) one(args[i], Number(args[i + 1]), Number(args[i + 2]), args[i + 3] === '-' ? null : args[i + 3]);
