import test from 'node:test';
import assert from 'node:assert/strict';
import { FIRST, SECOND, sweepAll } from './_weave-helpers.js';

test('under every Twist and every Length nothing jumps: his two states of oo33, with cuts 7 long', (t) => {
  assert.equal(sweepAll(t, FIRST), 6);
  assert.equal(sweepAll(t, SECOND), 10);
});
