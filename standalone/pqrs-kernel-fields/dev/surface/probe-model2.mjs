// probe-model2.mjs — the per-step detail of probe-model.mjs between lo and hi.
import { stateFor, withNumbers, activate, CARD_KEYS } from '../../../pqrs-pillows/src/state.js';
import { createSurfaceModel } from '../../src/surface/model.js';
import { flatEasing } from '../../src/surface/show.js';
const [sig, what, from, to, steps, fixed, k, card, lo, hi] = process.argv.slice(2);
let st0 = stateFor(sig);
if (card !== '0') st0 = activate(st0, CARD_KEYS[Number(card)]).state;
if (fixed) st0 = withNumbers(st0, what === 'tw' ? { L: Number(fixed) } : { tw: Number(fixed) });
const sm = createSurfaceModel({ levels: 5, ease: Number(k) > 0, flat: { k: Number(k) } });
let prev = null; const rows = [];
for (let i = 0; i <= Number(steps); i++) {
  const v = Number(from) + (Number(to) - Number(from)) * i / Number(steps);
  const next = withNumbers(st0, what === 'tw' ? { tw: v } : { L: v });
  if (i === 0) sm.set(next); else sm.update(next, { hold: [next.perm[0], next.perm[1]] });
  const fr = sm.frame(), P = fr.marks.map((m) => m.p.slice());
  const E = flatEasing(sm.solid.vertex0, { k: Number(k) || 1 });
  if (prev) { let mk = 0; for (let f = 0; f < 4; f++) mk = Math.max(mk, Math.hypot(...[0, 1, 2].map((x) => P[f][x] - prev[f][x]))); rows.push({ v, mk, s: fr.ease ? fr.ease.s : 1, u: E.sigma / E.wide, thick: fr.thick, swaps: JSON.stringify(fr.swaps) }); }
  prev = P;
}
const med = (a) => { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
const m = med(rows.map((r) => r.mk));
for (const r of rows) if (r.v >= Number(lo) && r.v <= Number(hi)) console.log(`${r.v.toFixed(4)} ${(r.mk / m).toFixed(2)}x s ${r.s.toFixed(3)} sigma/wide ${r.u.toFixed(3)} thick ${r.thick.toFixed(3)} swaps ${r.swaps}`);
