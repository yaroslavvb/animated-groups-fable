// probe-tiles-time.mjs — what the walk over the pattern's tiles costs, by radius (node): the chain's copies (what the
// free chainmail asks for) against the tiles a held chain asked for.
//   node dev/solid/probe-tiles-time.mjs [3333|2345|2223]
import { stateFor, turnTwist, cardsOf } from '../../src/state.js';
import { chainmailOf } from '../../src/chainmail.js';
import { fixedChain, liftChain } from '../../src/fixed.js';
const sig = process.argv[2] && /^\d{4}$/.test(process.argv[2]) ? process.argv[2] : '3333';
const now = () => Number(process.hrtime.bigint()) / 1e6;
let st = turnTwist(stateFor(sig), 0.05);
const held = fixedChain(st, cardsOf(st).find((c) => c.active), {});
const focus = [0, 0, 1], memo = {};
for (const r of [4.26, 4.9]) {
  let tC = 0, tT = 0, nC = 0, nT = 0, far = 0, s2 = st;
  const N = 12;
  for (let i = 0; i < N; i++) {
    s2 = turnTwist(s2, 0.006);
    const C = chainmailOf(s2, {});
    let a = now(); const cps = C.copies(focus, r); tC += now() - a; nC = cps.length;
    a = now(); const tl = C.tiles(focus, r + 2.5); tT += now() - a; nT = tl.length;
    const lifted = liftChain(held, s2, cardsOf(s2).find((c) => c.active), memo);
    for (const c of lifted) for (const p of c.path) far = Math.max(far, Math.acosh(Math.max(1, p[2])));
  }
  console.log(sig, 'view radius', r, '| copies:', nC, (tC / N).toFixed(2), 'ms | tiles (+2.5):', nT, (tT / N).toFixed(2), 'ms | farthest path point from the origin', far.toFixed(2));
}
