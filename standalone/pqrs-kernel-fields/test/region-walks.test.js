// region-walks.test.js — the long random walks of page moves through src/region.js (dev/region/walks.mjs): drags of the
// Length and the Twist of any card, presses, Play, the signature typed again; 2,000 moves on 2222 2223 2229 2233 2299
// 3333 2345 4444 9999 and 30 random typed signatures, run on the mini (bash tools/remote-node.sh dev/region/walks.mjs
// <chunk> 6). This file checks the reports they wrote (S/build/region/walks/), and with REGION_LONG=1 walks again
// itself (300 moves on three signatures, in a child process).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as RG from '../src/region.js';

const DIR = '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/region/walks';
const WALKS = fileURLToPath(new URL('../dev/region/walks.mjs', import.meta.url));
const LONG = process.env.REGION_LONG === '1' || process.env.PQRS_REMOTE === '1';
const NAMED = ['2222', '2223', '2229', '2233', '2299', '3333', '2345', '4444', '9999'];
const reports = (files) => files.flatMap((f) => JSON.parse(fs.readFileSync(f, 'utf8')).reports);

/** Every check of one signature's walk: nothing outside, nothing frozen, no jump, Play always back. */
function checkReport(r) {
  for (const what of ['outside', 'tieBad', 'unreduced', 'frozen', 'jumps', 'playFails', 'glideShort']) {
    assert.deepEqual(r[what], [], `${r.k}: ${what}: ${JSON.stringify(r[what]).slice(0, 600)}`);
  }
  // the facade cannot always search (orders 9 at long shapes: "beyond 13.5"); a null answer would be a failure
  for (const x of r.playIsoNull) assert.match(x, /beyond 13\.5/, `${r.k}: isometryBetween: ${x}`);
  assert.equal(r.playReturned, r.playLoops, `${r.k}: a Play loop did not come back`);
  // and the shape, read without frames (the three shortest loops), is the same after every whole turn
  assert.equal(r.playShape, r.playLoops, `${r.k}: a Play loop came back to another shape`);
  assert.ok(r.playLoops >= 2);
  // a twin exchange off an exact tie is the TIE_SLACK one: its Length step stays under the bound
  assert.ok(r.exchanges.worstNearL <= 2e-3, `${r.k}: a near-tie exchange of ${r.exchanges.worstNearL}`);
}

const files = fs.existsSync(DIR) ? fs.readdirSync(DIR).filter((f) => /^walks-[0-5]\.json$/.test(f)).map((f) => `${DIR}/${f}`) : [];

test('the recorded long walks (S/build/region/walks): 39 signatures x 2,000 moves, every check', { skip: files.length === 0 && 'no walk reports here' }, () => {
  const rs = reports(files), seen = new Set(rs.map((r) => r.k));
  for (const k of NAMED) assert.ok(seen.has(k), `${k} was walked`);
  assert.ok(rs.length >= 39, `${rs.length} signatures walked`);
  for (const r of rs) {
    assert.ok(r.moves >= 2000, `${r.k}: ${r.moves} moves`);
    checkReport(r);
  }
});

test('a fresh walk (long): 300 moves on 2222, 2345, 2299', { skip: !LONG && 'REGION_LONG=1 for this one' }, () => {
  execFileSync(process.execPath, [WALKS, '98', '1', '300'], { env: { ...process.env, WALK_SIGS: '2222,2345,2299' }, stdio: 'pipe', timeout: 600000 });
  const rs = reports([`${DIR}/walks-98.json`]);
  assert.equal(rs.length, 3);
  for (const r of rs) checkReport(r);
});
