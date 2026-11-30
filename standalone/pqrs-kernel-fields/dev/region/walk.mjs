// walk.mjs — random page moves through region.js (drags of any card's Length or Twist, presses, Play), with checks.
//   node walk.mjs <sig> <moves> [seed]
import { stateFor, cardsOf, activate, keyOf, CARD_KEYS } from '../../../pqrs-pillows/src/state.js';
import * as RG from '../../src/region.js';

const [sig = '3333', movesText = '300', seedText = '1'] = process.argv.slice(2);
let seed = Number(seedText) >>> 0;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
let st = stateFor(sig);
const stats = { moves: 0, drags: 0, presses: 0, plays: 0, stops: { L: 0, tw: 0, region: 0 }, outside: 0, tieBad: 0, unreduced: 0, frozen: 0, maxL: 0, exchanges: 0, worstStepL: 0, ms: 0, limitCalls: 0 };
const tr = RG.tracksOf(st);
const frozenCheck = (s) => {
  for (const key of CARD_KEYS) {
    const a = activate(s, key).state, i = CARD_KEYS.indexOf(key);
    for (const which of ['L', 'tw']) {
      const v = which === 'L' ? a.L : a.tw, d = which === 'L' ? 0.004 : 0.004;
      const up = RG.limit(a, { [which]: v + d }).state, dn = RG.limit(a, { [which]: v - d }).state;
      if (up[which] === v && dn[which] === v) return `${key} ${which} at ${v}`;
    }
  }
  return null;
};
for (let n = 0; n < Number(movesText); n++) {
  const r = rnd(), key = CARD_KEYS[Math.floor(rnd() * 3)];
  const kind = r < 0.15 ? 'press' : r < 0.85 ? 'drag' : 'play';
  const t0 = performance.now();
  if (r < 0.15) { st = activate(st, key).state; stats.presses++; }
  else if (r < 0.85) {
    st = activate(st, key).state;
    const i = CARD_KEYS.indexOf(key), which = rnd() < 0.5 ? 'L' : 'tw';
    const target = which === 'L' ? tr[i].lmin - 0.3 + rnd() * (tr[i].lmax - tr[i].lmin + 0.6) : rnd() - 0.5;
    const from = which === 'L' ? st.L : st.tw, per = 0.002 + 0.008 * rnd(), steps = Math.max(1, Math.min(400, Math.ceil(Math.abs(target - from) / per)));
    let prev = cardsOf(st);
    for (let s = 1; s <= steps; s++) {
      const want = from + ((target - from) * s) / steps, res = RG.limit(st, { [which]: want });
      stats.limitCalls++;
      if (res.stopped) stats.stops[res.stopped]++;
      st = res.state;
      const cs = cardsOf(st);
      for (let j = 0; j < 3; j++) {
        const dL = Math.abs(cs[j].L - prev[j].L);
        const dT = Math.abs(((cs[j].tw - prev[j].tw + 0.5) % 1 + 1) % 1 - 0.5);
        const step = Math.abs(target - from) / steps;
        if (dT > 0.05) stats.exchanges++;
        else if (cs[j].key !== key) stats.worstStepL = Math.max(stats.worstStepL, dL / step);
      }
      prev = cs;
    }
    stats.drags++;
  } else {
    st = activate(st, key).state;
    let p = null;
    const frames = 30 + Math.floor(rnd() * 200);
    for (let f = 0; f < frames; f++) { const res = RG.playStep(st, p, 1 / 60); st = res.state; p = res.play; }
    stats.plays++;
  }
  stats.ms += performance.now() - t0;
  stats.moves++;
  const m = RG.margins(st);
  if (m.least < 0) stats.outside++;
  if (m.clauses.tie < 0) stats.tieBad++;
  if (!m.reduced) { stats.unreduced++; if (kind !== 'press') console.log('UNREDUCED after', kind, JSON.stringify({ L: st.L, tw: st.tw, tri: st.tri })); }
  stats.maxL = Math.max(stats.maxL, ...cardsOf(st).map((c) => c.L));
  if (n % 25 === 0) { const fz = frozenCheck(st); if (fz) { stats.frozen++; console.log('FROZEN', fz, JSON.stringify({ L: st.L, tw: st.tw, k: keyOf(st) })); } }
}
console.log(sig, JSON.stringify(stats), 'tracks', tr.map((t) => `[${t.lmin.toFixed(3)},${t.lmax.toFixed(3)}]`).join(' '));
