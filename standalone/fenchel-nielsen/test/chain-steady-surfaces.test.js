import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, decode, encode, cutsOf, setTw, setLen, piecesOf, doCut } from '../src/model.js';
import { jumpsAlong } from './_chain-steady-helpers.js';

test('no rim jumps on the page\'s own surfaces either: cone points, handles, mirrors, a crown, a corner at infinity', () => {
  // (22*3 and 22*∞: the neck runs through both cone points of order 2. Until Wed 2 Dec 2026 a blob at each of them
  // and a notch in the crown's rim came and went as the neck's Length moved, and this sweep did not end on them)
  for (const text of ['3333', '23456', 'o33', 'oo', '333*', '33*23', '22*3', '22*∞', '33*2∞', '222*∞']) {
    const m = makeModel(parseSignature(text)), open = piecesOf(m).find((p) => p.ends.length >= 4);
    if (open) doCut(m, open.ends[0], open.ends[1]);
    const addr = encode(m);
    for (const c of cutsOf(decode(addr))) {
      if (c.mir === undefined) assert.deepEqual(jumpsAlong(addr, [], (q, v) => setTw(q, c.id, v), -0.5, 0.5, 10), [], `${text}: the Twist of cut ${c.id}`);
      assert.deepEqual(jumpsAlong(addr, [], (q, v) => setLen(q, c.id, v), 0.6, 7, 16), [], `${text}: the Length of cut ${c.id}`);
    }
  }
});
