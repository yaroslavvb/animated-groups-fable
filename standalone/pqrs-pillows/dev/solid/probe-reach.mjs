// probe-reach.mjs — how far a held curve's pieces lie from their tile's marks (the room the tile walk is given), and
// how many tiles that asks for (node).   node dev/solid/probe-reach.mjs
import { stateFor, turnTwist, withNumbers, cardsOf } from '../../src/state.js';
import { chainmailOf } from '../../src/chainmail.js';
import { fixedChain, liftChain } from '../../src/fixed.js';
const now = () => Number(process.hrtime.bigint()) / 1e6;
for (const [sig, L] of [['3333', null], ['2345', null], ['2223', null], ['3333', 4.6], ['4444', null]]) {
  let st0 = turnTwist(stateFor(sig), 0.05);
  if (L) st0 = withNumbers(st0, { L });
  const held = fixedChain(st0, cardsOf(st0).find((c) => c.active), {});
  const st = turnTwist(st0, 0.3), C = chainmailOf(st, {}), lifted = liftChain(held, st, cardsOf(st).find((c) => c.active));
  let reach = 0, parts = 0, t = now();
  for (const c of lifted) { const got = C.pieces(c.path); reach = Math.max(reach, got.reach); parts += got.list.length; }
  const tCut = now() - t;
  t = now();
  const view = C.tiles([0, 0, 1], 4.26), tA = now() - t;
  const C2 = chainmailOf(st, {});
  t = now();
  const all = C2.tiles([0, 0, 1], 4.26 + reach), tB = now() - t;
  console.log(sig, L || '', 'reach', reach.toFixed(2), 'pieces', parts, 'cut', tCut.toFixed(2), 'ms | tiles in sight', view.length, tA.toFixed(2), 'ms | with the reach', all.length, tB.toFixed(2), 'ms');
}
