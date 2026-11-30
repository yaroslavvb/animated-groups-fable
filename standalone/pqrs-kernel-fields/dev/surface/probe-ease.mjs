// probe-ease.mjs — the solid's motion per slider step with and without the flat-state easing of src/surface/show.js.
// node probe-ease.mjs sig what(tw|L) from to steps [fixed] [k1,k2,...]
import { stateFor, withNumbers } from '../../../pqrs-pillows/src/state.js';
import { createSurfaceModel } from '../../../pqrs-pillows/src/surface-model.js';
import { easeFlat, flatEasing } from '../../src/surface/show.js';

const [sig = '3333', what = 'tw', from = '-0.5', to = '0.5', steps = '500', fixed = '', ks = '0,0.2,0.32,0.45'] = process.argv.slice(2);
let st0 = stateFor(sig);
if (fixed) st0 = withNumbers(st0, what === 'tw' ? { L: Number(fixed) } : { tw: Number(fixed) });
const med = (a) => { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
for (const k of ks.split(',').map(Number)) {
  const sm = createSurfaceModel({ levels: 5 });
  let prev = null, prevMarks = null;
  const rows = [];
  let uMin = Infinity, uFat = [];
  for (let i = 0; i <= Number(steps); i++) {
    const v = Number(from) + (Number(to) - Number(from)) * i / Number(steps);
    const next = withNumbers(st0, what === 'tw' ? { tw: v } : { L: v });
    if (i === 0) sm.set(next); else sm.update(next, { hold: [next.perm[0], next.perm[1]] });
    const raw = sm.frame(0), fr = k > 0 ? easeFlat(raw, { k, sep: [2, 6] }) : raw;
    const E = flatEasing(raw.marks.map((m) => m.p), { k: 1, sep: [2, 6] });
    uFat.push(E.sigma / E.size);
    // the shown positions compared by POINT, not vertex index: per vertex, corners give the orbifold point, but indices
    // can change meaning at Twist 0 (the reduced triangulation's base face changes). Compare marks and a fixed set of
    // traced points instead: the seals' points (curves keep their order).
    const pts = []; for (const c of fr.curves) for (let j = 0; j < c.points.length; j++) pts.push(c.points[j]);
    if (prev && prev.length === pts.length) {
      let mx = 0, s2 = 0;
      for (let q = 0; q < pts.length; q += 3) { const d = Math.hypot(pts[q] - prev[q], pts[q + 1] - prev[q + 1], pts[q + 2] - prev[q + 2]); mx = Math.max(mx, d); s2 += d * d; }
      let mk = 0;
      for (let f = 0; f < 4; f++) mk = Math.max(mk, Math.hypot(...[0, 1, 2].map((x) => fr.marks[f].p[x] - prevMarks[f][x])));
      rows.push({ i, v, rms: Math.sqrt(s2 / (pts.length / 3)), max: mx, marks: mk, s: fr.ease ? fr.ease.s : 1 });
    } else if (prev) rows.push({ i, v, rms: NaN, max: NaN, marks: NaN, s: fr.ease ? fr.ease.s : 1, note: 'curves changed' });
    prev = pts; prevMarks = fr.marks.map((m) => m.p.slice());
  }
  const good = rows.filter((r) => Number.isFinite(r.marks));
  const mM = med(good.map((r) => r.marks)), mR = med(good.map((r) => r.rms));
  const worst = good.reduce((a, b) => (b.marks > a.marks ? b : a)), worstR = good.reduce((a, b) => (b.rms > a.rms ? b : a));
  const eased = rows.filter((r) => r.s < 0.999).length;
  console.log(`k ${k}: marks median ${mM.toExponential(2)} worst ${(worst.marks / mM).toFixed(2)}x at ${worst.v.toFixed(4)}; curves rms median ${mR.toExponential(2)} worst ${(worstR.rms / mR).toFixed(2)}x at ${worstR.v.toFixed(4)}; eased steps ${eased}/${rows.length}; curve-count changes ${rows.length - good.length}; sigma/size min ${Math.min(...uFat).toFixed(3)} median ${med(uFat).toFixed(3)} max ${Math.max(...uFat).toFixed(3)}`);
}
