// page-press.test.js — the page's press (src/page.js press(): flips.js flip, the state's print set to null) is pillows'
// state.js activate without its re-tie of the comma print, which this page never draws (40 to 110 ms a press on the
// Intel: dev/integrate/press-cost.mjs): the same cut, numbers, triangle, comma angles and cards, and the Pattern pane's
// overlay model builds on it. Also pins that page.js presses so.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stateFor, withNumbers, activate, cardsOf, CARD_KEYS, keyOf } from '../../pqrs-pillows/src/state.js';
import { flip } from '../../pqrs-pillows/src/flips.js';
import { overlayModel } from '../src/pattern/glue.js';

test('page.js presses with flips.js flip and print null, not with state.js activate', () => {
  const page = readFileSync(new URL('../src/page.js', import.meta.url), 'utf8');
  assert.match(page, /import \{ flip \} from '\.\.\/\.\.\/pqrs-pillows\/src\/flips\.js';/);
  assert.match(page, /const r = flip\(st, key\);\n\s+return \{ state: \{ \.\.\.r\.state, print: null \}, invQ: r\.invQ, Q: r\.Q, before: st, changed: true \};/);
  assert.ok(!/\bactivate\(state, key\)/.test(page), 'no activate(state, key) left');
});

test('a flip with print null is activate but for the print: cut, numbers, triangle, thetas, cards (2 states x 2 presses x 3 signatures)', () => {
  for (const sig of ['3333', '2345', '2222']) {
    for (const tw of [0.137, -0.31]) {
      const st = withNumbers(stateFor(sig), { tw });
      for (const key of CARD_KEYS) {
        if (key === keyOf(st)) continue;
        const a = activate(st, key), f = flip(st, key), mine = { ...f.state, print: null };
        for (const n of ['k', 'L', 'tw', 'b', 'tau']) assert.equal(mine[n], a.state[n], `${sig} ${key} ${n}`);
        assert.deepEqual(mine.perm, a.state.perm); assert.deepEqual(mine.orders, a.state.orders);
        assert.deepEqual(mine.tri, a.state.tri); assert.deepEqual(mine.thetas, a.state.thetas);
        assert.deepEqual(Array.from(f.invQ), Array.from(a.invQ));
        const ca = cardsOf(a.state), cf = cardsOf(mine);
        ca.forEach((c, i) => { assert.equal(cf[i].key, c.key); assert.equal(cf[i].L, c.L); assert.equal(cf[i].tw, c.tw); assert.equal(cf[i].active, c.active); });
        const m = overlayModel(mine);
        assert.equal(m.marks.length, 4, `${sig} ${key}: the overlay model builds`);
      }
    }
  }
});
