// region-ontrack.test.js — a card ON its track is on it for every rule (verification round, Sun 29 Nov 2026).
// The code verifier's F3 and F4 (S/verify/code/tests/), as page tests: a Length at a track's end read back through a
// press away and back comes back a rounding (4e-16 to 3e-15) beyond the end. limit() and startPlay() used a strict
// test there while rangesOf() used OFF = 1e-11, so such a card was shown on its track while
//   F4  its Twist froze near -1/4 (limit went to the search, whose box budget ran out at the tie clause's interior
//       minimum: 'region' stops that were not the region's edge), and
//   F3  Play began with a 0.4 s glide over 1e-15 in which the Twist stood still.
// Both failed before the fix (region.js onTrack) and pass after it. Also: a search that runs out of boxes says
// 'budget', not 'region'.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stateFor, keyOf, CARD_KEYS } from '../../pqrs-pillows/src/state.js';
import { flip } from '../../pqrs-pillows/src/flips.js';
import * as R from '../src/region.js';

const press = (st, key) => (key === keyOf(st) ? st : { ...flip(st, key).state, print: null });

test('F4: after Play\'s glide and a press away and back, the Twist of a card on its track is not stopped', () => {
  let st = press(R.admit(stateFor('3333')).state, '03|12');
  st = R.limit(st, { tw: -0.5 }).state;                                   // PQ|RS is carried above its track
  assert.equal(R.rangesOf(st)[0].off, true);
  st = press(st, '01|23');                                                // page.js startPlay: a press, then playStep
  let play = null;
  for (let f = 0; f < 60; f++) { const r = R.playStep(st, play, 1 / 60); st = r.state; play = r.play; }
  st = press(press(st, '02|13'), '01|23');                                // Play stopped; a press away and back
  assert.equal(R.rangesOf(st)[0].off, false, 'PQ|RS is on its track');
  const stops = [];
  for (let i = 0; i < 400 && st.tw > -0.5 + 1e-12; i++) {
    const r = R.limit(st, { tw: Math.max(-0.5, st.tw - 0.002) });
    if (r.stopped === 'region' || r.stopped === 'budget') { stops.push(`${r.stopped} ${st.tw.toFixed(4)}`); if (stops.length > 5) break; }
    st = r.state;
  }
  assert.deepEqual(stops, [], `the Twist was stopped at ${stops.join(', ')} (L - lmax ${(st.L - R.tracksOf(st)[0].lmax).toExponential(1)})`);
  assert.ok(st.tw <= -0.5 + 1e-12, `the Twist reached -1/2 (it is at ${st.tw})`);
});

test('F3: a card that rangesOf calls on its track starts Play in the loop phase', () => {
  const bad = [];
  for (const sig of ['3333', '2345', '4444']) {
    const open = R.admit(stateFor(sig)).state;
    for (const key of CARD_KEYS) {
      const st = keyOf(open) === key ? open : press(open, key);
      for (const tw of [-0.37, -0.2, 0.05, 0.31]) {
        const top = R.limit(R.limit(st, { tw }).state, { L: 99 }).state;
        for (const other of CARD_KEYS.filter((k) => k !== key)) {
          const back = press(press(top, other), key);
          const onTrack = !R.rangesOf(back)[CARD_KEYS.indexOf(key)].off;
          if (onTrack && R.startPlay(back).phase !== 'loop') bad.push(`${sig} ${key} tw ${tw} via ${other}: L - lmax ${(back.L - R.tracksOf(back)[CARD_KEYS.indexOf(key)].lmax).toExponential(1)}`);
        }
      }
    }
  }
  assert.deepEqual(bad, [], `Play glides first (0.4 s, the Twist still) for cards on their track: ${bad.slice(0, 4).join('; ')} ... (${bad.length})`);
});

test('a search that runs out of its box budget is a "budget" stop, never a "region" stop at a free state', () => {
  // the walk of F4 on the strict test is the only known way to exhaust the budget; with onTrack it never searches, so
  // drive exitAlong directly at that state (the internals): its result names the budget
  let st = press(R.admit(stateFor('3333')).state, '03|12');
  st = R.limit(st, { tw: -0.5 }).state;
  st = press(st, '01|23');
  let play = null;
  for (let f = 0; f < 60; f++) { const r = R.playStep(st, play, 1 / 60); st = r.state; play = r.play; }
  st = press(press(st, '02|13'), '01|23');
  const I = R._internals, F = I.frameOf(st), a = Math.min(0.5, Math.abs(st.tw));
  const m0 = I.boxMargins(F, st.L, st.L, a, a, {});
  const ex = I.exitAlong(F, st.L, st.tw, st.L, -0.5, I.thresholds(m0));
  if (ex.evals > 6000) assert.equal(ex.budget, true);
  else assert.equal(!!ex.budget, false);
});
