// probe-play2.mjs — Play as the harness films it (a cold set at Twist 0.3, then steady steps of 0.002): per step the
// largest cone-point move, the camera radius (fitView), and the level pose's axis (the seals' middles) near the worst.
import { stateFor, withNumbers, turnTwist, activate, CARD_KEYS } from '../../../pqrs-pillows/src/state.js';
import { createSurfaceModel } from '../../src/surface/model.js';
const [sig = '3333', card = '2'] = process.argv.slice(2);
let st = stateFor(sig);
if (card !== '0') st = activate(st, CARD_KEYS[Number(card)]).state;
st = withNumbers(st, { tw: 0.3 });
const sm = createSurfaceModel(); sm.set(st);
let prev = sm.frame().marks.map((m) => m.p.slice()), prevR = sm.frame().frame.radius;
const rows = [];
for (let i = 0; i < 560; i++) {
  st = turnTwist(st, 0.002); sm.update(st, { steady: true });
  const fr = sm.frame(), P = fr.marks.map((m) => m.p.slice());
  const [a, b, c, d] = st.perm, V = P;
  const m1 = [0, 1, 2].map((x) => (V[a][x] + V[b][x]) / 2), m2 = [0, 1, 2].map((x) => (V[c][x] + V[d][x]) / 2);
  rows.push({ tw: st.tw, mv: Math.max(...P.map((p, f) => Math.hypot(p[0] - prev[f][0], p[1] - prev[f][1], p[2] - prev[f][2]))), R: fr.frame.radius, dR: fr.frame.radius - prevR, mid: Math.hypot(m2[0] - m1[0], m2[1] - m1[1], m2[2] - m1[2]), s: fr.ease ? fr.ease.s : 1 });
  prev = P; prevR = fr.frame.radius;
}
const med = rows.map((r) => r.mv).sort((x, y) => x - y)[rows.length >> 1];
const w = rows.reduce((x, y) => (y.mv > x.mv ? y : x));
console.log(`${sig} card ${card}: median ${med.toExponential(2)}, worst ${(w.mv / med).toFixed(2)}x at ${w.tw.toFixed(3)}; radius changes: ${rows.filter((r) => Math.abs(r.dR) > 1e-12).map((r) => r.tw.toFixed(3) + ':' + r.R.toFixed(3)).join(' ') || 'none'}; least seal-middle gap ${Math.min(...rows.map((r) => r.mid)).toFixed(3)}`);
for (const r of rows) if (Math.abs(r.tw - Number(process.env.AT || -0.248)) < 0.014 || Math.abs(r.tw + Number(process.env.AT || -0.248)) < 0.014) console.log(`  tw ${r.tw.toFixed(3)} move ${(r.mv / med).toFixed(2)}x R ${r.R.toFixed(3)} gap ${r.mid.toFixed(3)} s ${r.s.toFixed(3)}`);
