// dbg-2552.mjs — the state the long walk found with its cards' triangle not reduced after a Length drag.
import { stateFor, cardsOf, keyOf } from '../../../pqrs-pillows/src/state.js';
import { triangle } from '../../../pqrs-pillows/src/flips.js';
import * as RG from '../../src/region.js';
const I = RG._internals;
const s = { ...stateFor('2552'), perm: [3, 0, 2, 1], orders: [2, 2, 5, 5], L: 3.2759799559779994, tw: 4.939062207859335e-05, tri: { k: 0, lo: -1, hi: 0, L: 3.2759799559779994, tw: 4.939062207859335e-05 } };
const F = I.frameOf(s), k = I.carriedIndex0(s), r = I.reducedAt(F, s.L, s.tw, k);
console.log('carried k', k, 'reducedAt', r, 'tracks', RG.tracksOf(s).map((t) => [t.lmin, t.lmax]));
for (const j of [-2, -1, 0, 1, 2]) console.log('fan', j, I.fanX(F.c, F.flat, s.L, s.tw, j));
const tr = triangle(s);
console.log('engine triangle k', tr.k, 'reduced', tr.reduced, tr.loops.map((lp) => [lp.id, lp.key, lp.index, lp.L.toFixed(6), lp.tw.toFixed(6), lp.minimal]));
console.log('margins', JSON.stringify(RG.margins(s)));
