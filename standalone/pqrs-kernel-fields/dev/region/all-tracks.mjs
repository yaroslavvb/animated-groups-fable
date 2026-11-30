// all-tracks.mjs — every typed signature 2222 .. 9999 (4096): the three tracks, their share of the slider's natural
// range, the opening (inside R? its cut on its track? its cut no longer than its twin? the cards' triangle reduced?),
// and how far each opening card stands above its track (and the depth of its tie lobe there).
//   node all-tracks.mjs <chunk 0..3> [chunks=4]     -> S/build/region/all/tracks-<chunk>.json
// (remote: bash tools/remote-node.sh dev/region/all-tracks.mjs 0)
import fs from 'node:fs';
import { stateFor, cardsOf, keyOf, CARD_KEYS } from '../../../pqrs-pillows/src/state.js';
import * as RG from '../../src/region.js';
const I = RG._internals;
const chunk = Number(process.argv[2] || 0), chunks = Number(process.argv[3] || 4);
const OUT = '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/region/all';
fs.mkdirSync(OUT, { recursive: true });
const sigs = [];
for (let n = 0; n < 4096; n++) { const d = [n >> 9, (n >> 6) & 7, (n >> 3) & 7, n & 7].map((x) => x + 2); sigs.push(d.join('')); }
const mine = sigs.filter((_, i) => i % chunks === chunk);
const rows = [], t0 = Date.now();
for (const k of mine) {
  const r = { k };
  try {
    const open = stateFor(k), ta = performance.now(), tracks = RG.tracksOf(open);
    r.ms = +(performance.now() - ta).toFixed(1);
    const kind = open.orders.every((n) => n === 2) ? 'E' : 'H', nat = kind === 'E' ? [0.5, 2] : [0.4, 7], width = nat[1] - nat[0];
    const b = RG.boundsOf(open), R = RG.regionOf(k);
    r.scale = R.scale; r.floor = R.floor; r.edge = R.edge;
    r.bounds = CARD_KEYS.map((key) => +b.lengths[key].toFixed(6)); r.why = CARD_KEYS.map((key) => b.why[key]);
    r.tracks = tracks.map((t) => [+t.lmin.toFixed(6), +t.lmax.toFixed(6), t.end, +t.lmaxR.toFixed(6)]);
    r.share = tracks.map((t) => +((t.lmax - t.lmin) / width).toFixed(4));
    const m = RG.margins(open), i = CARD_KEYS.indexOf(keyOf(open)), t = tracks[i];
    r.open = { cut: keyOf(open), L: +open.L.toFixed(6), least: +m.least.toExponential(4), tie: +m.clauses.tie.toExponential(4), reduced: m.reduced, onTrack: open.L >= t.lmin && open.L <= t.lmax, allowed: RG.allowed(open) };
    const cs = cardsOf(open);
    r.cards = cs.map((c, j) => {
      const F = I.cardFrame(R, c.key), cm = I.circleMargins(F, c.L, c.L, {}), a = Math.min(0.5, Math.abs(c.tw)), own = I.boxMargins(F, c.L, c.L, a, a, {});
      return { L: +c.L.toFixed(6), tw: +c.tw.toFixed(5), excess: +((c.L - tracks[j].lmax) / tracks[j].lmax).toExponential(3), lobe: +cm.tie.toExponential(3), own: +own.tie.toExponential(3) };
    });
  } catch (err) { r.error = String(err && err.message || err); }
  rows.push(r);
}
fs.writeFileSync(`${OUT}/tracks-${chunk}.json`, JSON.stringify(rows));
console.log(`chunk ${chunk}: ${rows.length} signatures, ${rows.filter((r) => r.error).length} errors, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
