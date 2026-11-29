// node dev/solid/probe-apart.mjs [k] : how far apart two cone points on opposite sides of the cut's loop are after
// n whole turns of its Twist (the copy of the far pair's first point that stands by the near pair's first at Twist 0),
// and how far a collar reaches: the numbers of README § "The chainmail, interlinked".
import { chainmailOf } from '../../src/chainmail.js';
import { layout } from '../../src/flips.js';
import * as S from '../../src/state.js';
for (const k of process.argv.slice(2).length ? process.argv.slice(2) : ['3333', '2345', '2222']) {
  const st = S.stateFor(k), flat = k === '2222';
  const d = (a, b) => (flat ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 2 * Math.asinh(Math.sqrt(Math.max(0, (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 - (a[2] - b[2]) ** 2) / 4)));
  const apart = [0, 1, 2, 3, 4].map((n) => { const K = layout({ ...st, tw: n, tri: undefined }); return d(K.X(0), K.Y(0)); });
  const plain = chainmailOf(st), linked = chainmailOf(st, { link: true });
  console.log(`${k} (L ${st.L.toFixed(3)}): after 0, 1, 2, 3, 4 turns ${apart.map((x) => x.toFixed(2)).join(', ')} apart; a plain collar reaches ${Math.max(...plain.cones.map((c) => c.reach)).toFixed(2)}, a linked one ${Math.max(...linked.cones.map((c) => c.reach)).toFixed(2)}`);
}
