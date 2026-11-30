// lower-floors.mjs — for every typed signature whose least track is under MIN_SHARE of the Length slider's natural range
// at the lead's floors, the largest scale of both floors (FLOOR and EDGE times it, a multiple of 0.005 below the exact
// one) that brings every track to at least MIN_SHARE. -> S/build/region/lowered.json, and the table to paste.
//   node lower-floors.mjs [sigs...]   (no arguments: all 4096; run it remote)
import fs from 'node:fs';
import { stateFor } from '../../../pqrs-pillows/src/state.js';
import * as RG from '../../src/region.js';
const OUT = '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/region';
const all = [];
for (let n = 0; n < 4096; n++) all.push([n >> 9, (n >> 6) & 7, (n >> 3) & 7, n & 7].map((x) => x + 2).join(''));
const sigs = process.argv.slice(2).length ? process.argv.slice(2) : all;
const shareAt = (k, scale) => RG.trackShare(RG.regionAt(k, scale));
const t0 = Date.now(), lowered = {}, rows = [];
for (const k of sigs) {
  const s1 = shareAt(k, 1);
  if (s1 >= RG.MIN_SHARE) continue;
  let lo = 0.05, hi = 1;                      // shareAt(lo) >= MIN_SHARE > shareAt(hi)
  if (shareAt(k, lo) < RG.MIN_SHARE) { rows.push({ k, s1, scale: null }); continue; }
  for (let it = 0; it < 40; it++) { const m = 0.5 * (lo + hi); if (shareAt(k, m) >= RG.MIN_SHARE) lo = m; else hi = m; }
  const scale = Math.floor(lo / 0.005) * 0.005;           // a round number at or below the exact one
  lowered[k] = +scale.toFixed(3);
  rows.push({ k, s1: +s1.toFixed(4), exact: +lo.toFixed(5), scale: lowered[k], share: +shareAt(k, lowered[k]).toFixed(4) });
}
fs.writeFileSync(`${OUT}/lowered.json`, JSON.stringify({ when: new Date().toISOString(), minShare: RG.MIN_SHARE, tieSlack: RG.TIE_SLACK, rows, lowered }, null, 1));
console.log(rows.map((r) => `${r.k}: share ${r.s1} -> scale ${r.scale} (exact ${r.exact}) share ${r.share}`).join('\n'));
console.log('table:', JSON.stringify(lowered));
console.log(`${sigs.length} signatures scanned in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
