// region-tracks.test.js — the tracks of every typed signature (src/region.js), and the signatures whose floors were
// lowered (LOWERED). Reads S/build/region/tracks.json (made by dev/region/all-tracks.mjs + merge-tracks.mjs, all 4096
// signatures, on the mini) where it is there, and recomputes a sample of it here. REGION_LONG=1 (or a run on the mini,
// PQRS_REMOTE=1) also opens all 4096 signatures afresh.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { stateFor, keyOf, CARD_KEYS } from '../../pqrs-pillows/src/state.js';
import * as RG from '../src/region.js';

const TABLE = '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/region/tracks.json';
const LONG = process.env.REGION_LONG === '1' || process.env.PQRS_REMOTE === '1';
const share = (R) => RG.trackShare(R);

test('LOWERED: every listed signature reaches 20 % with its scale, not without, and the scale is the largest step of 0.005', () => {
  const list = Object.keys(RG.LOWERED);
  assert.equal(list.length, 28);
  // the four placements of three 2s and one n are the same signature up to relabelling: one of each is computed in
  // full; the others must carry the same scale
  for (const k of list) {
    const n = [...k].find((d) => d !== '2'), same = list.filter((x) => [...x].find((d) => d !== '2') === n);
    assert.equal(same.length, 4, `${k}: four placements`);
    for (const x of same) assert.equal(RG.LOWERED[x], RG.LOWERED[k]);
  }
  for (const k of ['2223', '2224', '2225', '2226', '2227', '2228', '2229']) {
    const s = RG.LOWERED[k];
    assert.ok(share(RG.regionAt(k, s)) >= RG.MIN_SHARE, `${k} at ${s}`);
    assert.ok(share(RG.regionAt(k, 1)) < RG.MIN_SHARE, `${k} needs no lowering`);
    assert.ok(share(RG.regionAt(k, s + 0.005)) < RG.MIN_SHARE, `${k}: ${s + 0.005} would do`);
    // and the signature as the page opens it uses that scale
    assert.equal(RG.regionOf(k).scale, s);
  }
  // a signature not listed keeps the lead's floors
  assert.equal(RG.regionOf('3333').scale, 1);
  assert.equal(RG.boundsOf(stateFor('3333')).floor, RG.FLOOR);
});

test('the table of all 4096 signatures (tracks.json): no empty or thin track, every opening inside with its cut on its track', { skip: !fs.existsSync(TABLE) && 'no S/build/region/tracks.json here' }, () => {
  const T = JSON.parse(fs.readFileSync(TABLE, 'utf8'));
  assert.equal(T.count, 4096);
  assert.deepEqual(T.errors, []);
  assert.deepEqual(T.lowered, { ...RG.LOWERED });
  assert.equal(T.settings.TIE_SLACK, RG.TIE_SLACK);
  assert.equal(T.settings.FLOOR, RG.FLOOR);
  assert.equal(T.settings.EDGE, RG.EDGE);
  let n = 0;
  for (const [k, r] of Object.entries(T.table)) {
    n++;
    r.tracks.forEach((t, i) => {
      assert.ok(t.lmax > t.lmin, `${k} card ${i}: empty`);
      assert.ok(r.share[i] >= RG.MIN_SHARE - 1e-4, `${k} card ${i}: share ${r.share[i]}`);
      assert.ok(['tie', 'even', 'odd'].includes(t.end), `${k} card ${i}: ends by ${t.end}`);
    });
    const o = r.opening;
    assert.ok(o.allowed && o.least > 0, `${k}: opens outside`);
    assert.ok(o.onTrack, `${k}: the cut opens off its track`);
    assert.ok(o.tie >= 0 && o.reduced, `${k}: the cut opens longer than its twin`);
  }
  assert.equal(n, 4096);
  // a sample recomputed here equals the table
  for (const k of ['2222', '3333', '2223', '2345', '4444', '9999', '2299', '5432', '2468', '7777', '3229', '8888']) {
    const tr = RG.tracksOf(stateFor(k)), row = T.table[k];
    tr.forEach((t, i) => {
      assert.ok(Math.abs(t.lmin - row.tracks[i].lmin) < 2e-6 && Math.abs(t.lmax - row.tracks[i].lmax) < 2e-6 && t.end === row.tracks[i].end, `${k} card ${i}: [${t.lmin}, ${t.lmax}] ${t.end} against the table's ${JSON.stringify(row.tracks[i])}`);
    });
  }
});

test('all 4096 openings afresh (long): inside R, the cut on its track and no longer than its twin', { skip: !LONG && 'REGION_LONG=1 for this one' }, () => {
  for (let n = 0; n < 4096; n++) {
    const k = [n >> 9, (n >> 6) & 7, (n >> 3) & 7, n & 7].map((x) => x + 2).join(''), open = stateFor(k);
    const tr = RG.tracksOf(open), t = tr[CARD_KEYS.indexOf(keyOf(open))], m = RG.margins(open);
    assert.ok(m.least > 0 && open.L >= t.lmin && open.L <= t.lmax && m.clauses.tie >= 0 && m.reduced, `${k}`);
    assert.ok(RG.trackShare(RG.regionOf(k)) >= RG.MIN_SHARE, `${k}: a thin track`);
  }
});
