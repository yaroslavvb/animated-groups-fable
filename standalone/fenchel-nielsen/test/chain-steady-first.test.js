import test from 'node:test';
import assert from 'node:assert/strict';
import { decode, cutsOf, setTw, setLen } from '../src/model.js';
import { FIRST, thetaOf, jumpsAlong } from './_chain-steady-helpers.js';

test('no rim jumps on the two states he reported: his first state', () => {
  const theta = thetaOf(FIRST);
  for (const c of cutsOf(decode(FIRST))) {
    const tw = jumpsAlong(FIRST, theta, (m, v) => setTw(m, c.id, v), -0.5, 0.5, 24);
    assert.deepEqual(tw, [], `his first state: the Twist of cut ${c.id}`);
    const ln = jumpsAlong(FIRST, theta, (m, v) => setLen(m, c.id, v), Math.min(0.6, c.len), Math.max(7, c.len), 24);
    assert.deepEqual(ln, [], `his first state: the Length of cut ${c.id}`);
  }
});
