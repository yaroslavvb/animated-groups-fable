// probe-ease2.mjs — per step near a flat state: the cone points' motion, split along / across the thin direction.
import { stateFor, withNumbers } from '../../../pqrs-pillows/src/state.js';
import { createSurfaceModel } from '../../../pqrs-pillows/src/surface-model.js';
import { easeFlat } from '../../src/surface/show.js';

const [sig = '3333', what = 'tw', from = '-0.5', to = '0.5', steps = '500', fixed = '', k = '0.32', lo = '-0.03', hi = '0.03'] = process.argv.slice(2);
let st0 = stateFor(sig);
if (fixed) st0 = withNumbers(st0, what === 'tw' ? { L: Number(fixed) } : { tw: Number(fixed) });
const sm = createSurfaceModel({ levels: 5 });
let prev = null;
const all = [];
for (let i = 0; i <= Number(steps); i++) {
  const v = Number(from) + (Number(to) - Number(from)) * i / Number(steps);
  const next = withNumbers(st0, what === 'tw' ? { tw: v } : { L: v });
  if (i === 0) sm.set(next); else sm.update(next, { hold: [next.perm[0], next.perm[1]] });
  const raw = sm.frame(0), fr = Number(k) > 0 ? easeFlat(raw, { k: Number(k), sep: [2, 6] }) : { ...raw, ease: null };
  const P = fr.marks.map((m) => m.p.slice()), R = raw.marks.map((m) => m.p.slice());
  if (prev) {
    const e = fr.ease ? fr.ease.e : [0, 0, 1];
    let mk = 0, across = 0, along = 0, rawMk = 0;
    for (let f = 0; f < 4; f++) {
      const d = [0, 1, 2].map((x) => P[f][x] - prev.P[f][x]), dn = d[0] * e[0] + d[1] * e[1] + d[2] * e[2];
      mk = Math.max(mk, Math.hypot(...d)); across = Math.max(across, Math.abs(dn)); along = Math.max(along, Math.hypot(d[0] - dn * e[0], d[1] - dn * e[1], d[2] - dn * e[2]));
      rawMk = Math.max(rawMk, Math.hypot(...[0, 1, 2].map((x) => R[f][x] - prev.R[f][x])));
    }
    all.push({ i, v, mk, across, along, rawMk, s: fr.ease ? fr.ease.s : 1, sig: fr.ease ? fr.ease.sigma / fr.ease.size : NaN, thick: raw.thick });
  }
  prev = { P, R };
}
const med = (a) => { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
const m = med(all.map((r) => r.mk)), mr = med(all.map((r) => r.rawMk));
console.log(`${sig} ${what} k ${k}: median eased ${m.toExponential(2)}, exact ${mr.toExponential(2)}`);
for (const r of all) if (r.v >= Number(lo) && r.v <= Number(hi) || r.mk > 2.5 * m) console.log(`  ${r.v.toFixed(4)} eased ${(r.mk / m).toFixed(2)}x (across ${(r.across / m).toFixed(2)} along ${(r.along / m).toFixed(2)})  exact ${(r.rawMk / mr).toFixed(2)}x  s ${r.s.toFixed(3)} sigma/size ${r.sig.toFixed(3)} thick ${r.thick.toFixed(3)}`);
