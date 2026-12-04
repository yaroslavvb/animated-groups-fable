import test from 'node:test';
import assert from 'node:assert/strict';
import { decode, cutsOf, setTw, setLen } from '../src/model.js';
import { SECOND, thetaOf, jumpsAlong } from './_chain-steady-helpers.js';

test('no rim jumps on the two states he reported: his second state (cut 1)', () => {
  const theta = thetaOf(SECOND);
  const c = cutsOf(decode(SECOND))[0];
  assert.deepEqual(jumpsAlong(SECOND, theta, (m, v) => setTw(m, c.id, v), -0.5, 0.5, 24), [], `his second state: the Twist of cut ${c.id}`);
  assert.deepEqual(jumpsAlong(SECOND, theta, (m, v) => setLen(m, c.id, v), Math.min(0.6, c.len), Math.max(7, c.len), 24), [], `his second state: the Length of cut ${c.id}`);
});
