// region-exchange.test.js — region.js exchanges(state): each card's count of twin exchanges along a path (carry), which
// the page's cards glide at and only at (verification round 2, Sun 29 Nov 2026: a fixed 0.05-turn threshold took brisk
// ordinary drags for exchanges; verify/revisual-1 inactive-card-twist-lags, verify/rejumps-1 C). At fine steps:
//   · the count of a card changes exactly where its own Twist leaps (more than 0.1 turn on the circle), and the leap is
//     a change of sign on the circle (the twin's Twist is minus the loop's at the tie);
//   · a wrap of the cut's own Twist (Play past +1/2, oneTurnOn) is no exchange;
//   · 3333 at its opening, the cut through Twist 0: PS|QR's count goes up by one, +1/4 -> -1/4;
//   · otherEnd writes a cut at +-1/2 from the other end: the same cards, the cut's Twist the other end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stateFor, cardsOf, CARD_KEYS } from '../../pqrs-pillows/src/state.js';
import { flip } from '../../pqrs-pillows/src/flips.js';
import { limit, turn, moveTo, exchanges, otherEnd } from '../src/region.js';

const wrapT = (x) => x - Math.round(x);
function walk(st, steps) {
  const out = { leaps: 0, counted: 0, bad: [] };
  let prev = cardsOf(st), prevEx = exchanges(st).slice();
  steps.forEach((f, s) => {
    st = f(st);
    const cs = cardsOf(st), ex = exchanges(st);
    cs.forEach((c, i) => {
      if (c.active) return;
      const dc = Math.abs(wrapT(c.tw - prev[i].tw)), chg = ex[i] !== prevEx[i];
      if (dc > 0.1) out.leaps++;
      if (chg) out.counted++;
      if ((dc > 0.1) !== chg) out.bad.push(`step ${s} card ${i + 1}: ${prev[i].tw.toFixed(5)} -> ${c.tw.toFixed(5)}, count ${prevEx[i]} -> ${ex[i]}`);
      if (chg && Math.abs(wrapT(c.tw + prev[i].tw)) > 0.05) out.bad.push(`step ${s} card ${i + 1}: an exchange that is not a change of sign: ${prev[i].tw.toFixed(5)} -> ${c.tw.toFixed(5)}`);
    });
    prev = cs; prevEx = ex.slice();
  });
  return { ...out, st };
}
const fine = (n, step) => Array.from({ length: n }, () => (s) => turn(s, step));
const drag = (from, to, k) => Array.from({ length: k }, (_, i) => (s) => limit(s, { tw: from + ((to - from) * (i + 1)) / k }).state);

test('3333 at its opening, the cut through Twist 0: PS|QR gives way to its twin, +1/4 -> -1/4, counted once', () => {
  let st = stateFor('3333');
  assert.deepEqual(exchanges(st), [0, 0, 0]);
  st = limit(st, { tw: 0.01 }).state;
  const a = cardsOf(st), e0 = exchanges(st).slice();
  st = limit(st, { tw: -0.002 }).state;
  const b = cardsOf(st), e1 = exchanges(st);
  const k = CARD_KEYS.indexOf('03|12');
  assert.equal(e1[k] - e0[k], 1, `PS|QR's count ${e0[k]} -> ${e1[k]}`);
  assert.ok(a[k].tw > 0.24 && b[k].tw < -0.24, `its Twist ${a[k].tw} -> ${b[k].tw}`);
  for (const i of [0, 1]) assert.equal(e1[i], e0[i], `card ${i + 1} not counted`);
});

test('in Play (fine steps, several turns) the counts change exactly where a card leaps, and a wrap of the cut is none', () => {
  for (const [sig, n, step] of [['3333', 800, 0.004], ['2345', 800, 0.004], ['2222', 600, 0.005], ['4444', 600, 0.005], ['2299', 400, 0.006]]) {
    const r = walk(stateFor(sig), fine(n, step));
    assert.deepEqual(r.bad, [], `${sig}`);
    assert.ok(r.counted >= 2, `${sig}: ${r.counted} exchanges in ${(n * step).toFixed(1)} turns`);
  }
});

test('slow drags of each card across its whole slider (each made the cut by a press): counted exactly where a card leaps', () => {
  for (const sig of ['3333', '2345', '2223', '9999']) {
    for (const key of CARD_KEYS) {
      let st = stateFor(sig);
      if (cardsOf(st).find((c) => c.key === key && !c.active)) st = flip(st, key).state;       // the page's press
      // slowly to the start (fine steps), then across: 0.004 turn a step
      for (let i = 1; i <= 120; i++) st = limit(st, { tw: st.tw + (0.49 - st.tw) / (121 - i) }).state;
      const r = walk(st, drag(0.49, -0.49, 245));
      assert.deepEqual(r.bad, [], `${sig} ${key}`);
    }
  }
});

test('the counts ride on the state: moveTo and otherEnd keep them', () => {
  let st = stateFor('3333');
  for (let i = 0; i < 400; i++) st = turn(st, 0.004);
  const ex = exchanges(st).slice();
  assert.ok(ex.some((x) => x > 0));
  assert.deepEqual(exchanges(moveTo(st, st.L, st.tw)), ex, 'moveTo to the same numbers: the same counts');
  const half = limit(st, { tw: 0.5 }).state;
  assert.deepEqual(exchanges(otherEnd(half)), exchanges(half), 'written from the other end: the same counts');
});

test('otherEnd: a cut at +-1/2 written from the other end is the same orbifold with the same cards', () => {
  for (const sig of ['3333', '2345', '2222']) {
    for (const end of [0.5, -0.5]) {
      const s0 = limit(stateFor(sig), { tw: end }).state;
      assert.equal(s0.tw, end, `${sig} reaches ${end}`);
      const s1 = otherEnd(s0), a = cardsOf(s0), b = cardsOf(s1);
      assert.equal(s1.tw, -end);
      a.forEach((c, i) => {
        assert.ok(Math.abs(c.L - b[i].L) < 1e-9 * Math.max(1, c.L), `${sig} ${end} card ${i + 1} L ${c.L} ${b[i].L}`);
        assert.ok(Math.abs(wrapT(c.tw - b[i].tw)) < 1e-9, `${sig} ${end} card ${i + 1} tw ${c.tw} ${b[i].tw}`);
      });
      assert.equal(otherEnd(limit(s0, { tw: end * 0.9 }).state).tw, end * 0.9, 'any other Twist is left as it is');
    }
  }
});
