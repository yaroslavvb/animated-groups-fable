// merge-tracks.mjs — S/build/region/all/tracks-*.json -> S/build/region/tracks.json: the table of the tracks of every
// typed signature 2222 .. 9999 (with the region.js settings of the run), and the list of signatures whose floors
// were lowered.
import fs from 'node:fs';
import * as RG from '../../src/region.js';
const S = '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/region';
const rows = [];
for (const f of fs.readdirSync(`${S}/all`).filter((f) => /^tracks-\d+\.json$/.test(f))) rows.push(...JSON.parse(fs.readFileSync(`${S}/all/${f}`, 'utf8')));
rows.sort((a, b) => a.k.localeCompare(b.k));
const table = {};
for (const r of rows) table[r.k] = {
  scale: r.scale, floor: r.floor, edge: r.edge, bounds: r.bounds, why: r.why,
  tracks: r.tracks.map((t) => ({ lmin: t[0], lmax: t[1], end: t[2], topOfR: t[3] })), share: r.share, opening: r.open,
};
const out = {
  made: new Date().toISOString(), by: 'dev/region/all-tracks.mjs + merge-tracks.mjs (region.js)',
  settings: { FLOOR: RG.FLOOR, EDGE: RG.EDGE, HAIR: RG.HAIR, TIE_SLACK: RG.TIE_SLACK, MIN_SHARE: RG.MIN_SHARE, natural: { H: [0.4, 7], E: [0.5, 2] } },
  cards: ['01|23 (PQ|RS)', '02|13 (PR|QS)', '03|12 (PS|QR)'],
  notes: 'lmin, lmax: the track of each card (Length; 2222: the engine\'s Length, half the loop). end: what ends it at the top: tie = the cut ties its twin, even/odd = another partition\'s shortest loop reaches its bound at Twist 0 / 1/2. topOfR: where R alone (no tie clause) would end it while the natural triangle is reduced. share: (lmax - lmin) / the natural range. scale: the floors\' scale (1, or LOWERED).',
  lowered: Object.fromEntries(rows.filter((r) => r.scale !== 1).map((r) => [r.k, r.scale])),
  count: rows.length, errors: rows.filter((r) => r.error).map((r) => r.k), table,
};
fs.writeFileSync(`${S}/tracks.json`, JSON.stringify(out));
console.log('tracks.json:', rows.length, 'signatures,', Object.keys(out.lowered).length, 'lowered,', out.errors.length, 'errors,', (fs.statSync(`${S}/tracks.json`).size / 1024).toFixed(0), 'KB');
