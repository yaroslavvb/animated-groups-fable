// summarize-all.mjs — read S/build/region/all/tracks-*.json and print the facts that decide the floors and the tie tolerance.
import fs from 'node:fs';
const DIR = '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/region/all';
const rows = [];
for (const f of fs.readdirSync(DIR).filter((f) => /^tracks-\d+\.json$/.test(f))) rows.push(...JSON.parse(fs.readFileSync(`${DIR}/${f}`, 'utf8')));
rows.sort((a, b) => a.k.localeCompare(b.k));
console.log('signatures', rows.length, 'errors', rows.filter((r) => r.error).length);
const ok = rows.filter((r) => !r.error);
const minShare = (r) => Math.min(...r.share);
const thin = ok.filter((r) => minShare(r) < 0.2);
console.log('a track under 20 % of the natural slider range:', thin.length, 'e.g.', thin.slice(0, 30).map((r) => `${r.k}:${minShare(r).toFixed(3)}`).join(' '));
const empty = ok.filter((r) => r.tracks.some((t) => t[1] <= t[0]));
console.log('an empty track:', empty.length, empty.slice(0, 20).map((r) => r.k).join(' '));
// relative to R's own reach (lmaxR - lmin): how thin is the track against what R allows that card?
const relThin = ok.filter((r) => r.tracks.some((t) => (t[1] - t[0]) / Math.max(1e-9, t[3] - t[0]) < 0.2));
console.log('a track under 20 % of [lmin, R-top]:', relThin.length);
const ends = {}; for (const r of ok) for (const t of r.tracks) ends[t[2]] = (ends[t[2]] || 0) + 1;
console.log('what ends a track:', JSON.stringify(ends));
const notIn = ok.filter((r) => !r.open.allowed), offCut = ok.filter((r) => !r.open.onTrack), tieBad = ok.filter((r) => r.open.tie < 0), unred = ok.filter((r) => !r.open.reduced);
console.log('openings: outside R', notIn.length, notIn.slice(0, 10).map((r) => r.k).join(' '), '| cut off its track', offCut.length, offCut.slice(0, 10).map((r) => r.k).join(' '), '| cut longer than its twin', tieBad.length, '| triangle not reduced', unred.length);
// the opening's cards that stand at a tie (own ~ 0) and above their track: the lobe depth there
const atTie = [];
for (const r of ok) r.cards.forEach((c, j) => { if (Math.abs(c.own) < 1e-6 && c.excess > 0) atTie.push({ k: r.k, j, excess: c.excess, lobe: c.lobe, end: r.tracks[j][2] }); });
const tieEnded = atTie.filter((x) => x.end === 'tie');
tieEnded.sort((a, b) => a.lobe - b.lobe);
console.log('opening cards at a tie above a tie-ended track:', tieEnded.length, ' deepest lobes:', tieEnded.slice(0, 12).map((x) => `${x.k}#${x.j}:${x.lobe.toExponential(2)} (excess ${x.excess.toExponential(1)})`).join(' '));
const q = (arr, p) => (arr.length ? arr[Math.min(arr.length - 1, Math.floor(p * arr.length))] : NaN);
const depths = tieEnded.map((x) => -x.lobe).sort((a, b) => a - b);
console.log('lobe depth quantiles (50/90/99/100 %):', [0.5, 0.9, 0.99, 1].map((p) => (Number.isFinite(q(depths, p)) ? q(depths, p).toExponential(2) : '-')).join(' '));
const offAtOpen = []; for (const r of ok) r.cards.forEach((c, j) => { if (c.excess > 1e-9) offAtOpen.push({ k: r.k, j, excess: c.excess, end: r.tracks[j][2] }); });
offAtOpen.sort((a, b) => b.excess - a.excess);
console.log('opening cards above their track (R\'s own reach):', offAtOpen.length, 'in', new Set(offAtOpen.map((x) => x.k)).size, 'signatures; ends', JSON.stringify(offAtOpen.reduce((m, x) => { m[x.end] = (m[x.end] || 0) + 1; return m; }, {})), '; largest', offAtOpen.slice(0, 6).map((x) => `${x.k}#${x.j}:${(100 * x.excess).toFixed(1)}%`).join(' '));
const shares = ok.map(minShare).sort((a, b) => a - b);
console.log('least share quantiles (0/1/10/50 %):', [0, 0.01, 0.1, 0.5].map((p) => q(shares, p).toFixed(3)).join(' '));
const ms = ok.map((r) => r.ms).sort((a, b) => a - b);
console.log('tracksOf ms on the mini (50/90/100 %):', [0.5, 0.9, 1].map((p) => q(ms, p)).join(' '));
for (const k of ['2222', '2223', '2229', '2233', '2299', '3333', '2345', '4444', '9999', '2232', '2322', '3222', '2224', '2225', '2226', '2227', '2228', '2244', '2255', '2266', '2277', '2288']) {
  const r = rows.find((x) => x.k === k);
  if (r) console.log(k, 'tracks', r.tracks.map((t) => `[${t[0].toFixed(3)},${t[1].toFixed(3)}]${t[2]}`).join(' '), 'share', r.share.join(' '), 'bounds', r.why.join(','));
}
