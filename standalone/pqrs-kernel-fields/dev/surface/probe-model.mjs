// probe-model.mjs — per-step motion of the shown cone points and seal curves, src/surface/model.js (eased) against
// the exact solid (ease off), through a sweep. node probe-model.mjs sig tw|L from to steps [fixed] [k,k,...] [card]
import { stateFor, withNumbers, activate, CARD_KEYS } from '../../../pqrs-pillows/src/state.js';
import { createSurfaceModel } from '../../src/surface/model.js';

const [sig = '3333', what = 'tw', from = '-0.5', to = '0.5', steps = '500', fixed = '', ks = '0,0.32', card = '0'] = process.argv.slice(2);
let st0 = stateFor(sig);
if (card !== '0') st0 = activate(st0, CARD_KEYS[Number(card)]).state;
if (fixed) st0 = withNumbers(st0, what === 'tw' ? { L: Number(fixed) } : { tw: Number(fixed) });
const med = (a) => { const b = a.filter(Number.isFinite).sort((x, y) => x - y); return b[b.length >> 1]; };
for (const k of ks.split(',').map(Number)) {
  const sm = createSurfaceModel({ levels: 5, ease: k > 0, flat: { k } });
  let prev = null;
  const rows = [];
  for (let i = 0; i <= Number(steps); i++) {
    const v = Number(from) + (Number(to) - Number(from)) * i / Number(steps);
    const next = withNumbers(st0, what === 'tw' ? { tw: v } : { L: v });
    if (i === 0) sm.set(next); else sm.update(next, { hold: [next.perm[0], next.perm[1]] });
    const fr = sm.frame();
    const P = fr.marks.map((m) => m.p.slice());
    const seals = fr.curves.filter((c) => c.id === 'seal').map((c) => [c.key, c.points]);
    if (prev) {
      let mk = 0;
      for (let f = 0; f < 4; f++) mk = Math.max(mk, Math.hypot(...[0, 1, 2].map((x) => P[f][x] - prev.P[f][x])));
      // seal ends and middles (curves can gain points where they cross an edge: compare 3 points of each)
      let cv = 0;
      for (const [key, pts] of seals) {
        const q = prev.seals.find((s) => s[0] === key && s !== undefined && s[1].length === pts.length);
        if (!q) continue;
        for (const j of [0, Math.floor(pts.length / 6) * 3, pts.length - 3]) cv = Math.max(cv, Math.hypot(pts[j] - q[1][j], pts[j + 1] - q[1][j + 1], pts[j + 2] - q[1][j + 2]));
      }
      rows.push({ v, mk, cv, s: fr.ease ? fr.ease.s : 1, R: fr.frame.radius });
    }
    prev = { P, seals };
  }
  const m = med(rows.map((r) => r.mk)), w = rows.reduce((a, b) => (b.mk > a.mk ? b : a));
  const sorted = rows.slice().sort((a, b) => b.mk - a.mk).slice(0, 4).map((r) => `${r.v.toFixed(4)}:${(r.mk / m).toFixed(2)}x`).join(' ');
  const radii = new Set(rows.map((r) => r.R.toFixed(4))).size;
  console.log(`${sig} ${what} card ${card} ${fixed ? 'at ' + fixed : ''} k ${k}: median ${m.toExponential(2)}; worst ${sorted}; eased steps ${rows.filter((r) => r.s < 0.999).length}/${rows.length} (s<0.9: ${rows.filter((r) => r.s < 0.9).length}, min s over the fattest half ${rows.map((r) => r.s).sort((a, b) => b - a)[rows.length >> 1].toFixed(2)}); camera radii ${radii}`);
}
