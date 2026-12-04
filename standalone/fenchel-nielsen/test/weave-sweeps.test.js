import test from 'node:test';
import assert from 'node:assert/strict';
import { sweepAll } from './_weave-helpers.js';

test('under every Twist and every Length nothing jumps: cone points (3333, 2345, 23456 with two cuts)', (t) => {
  assert.equal(sweepAll(t, '3333', 1), 2);
  assert.equal(sweepAll(t, '2345', 1), 2);
  assert.equal(sweepAll(t, '23456', 2), 4);
});

test('under every Twist and every Length nothing jumps: handles (o33 with a cut, oo), cusps (33∞∞), 2223', (t) => {
  assert.equal(sweepAll(t, 'o33', 1), 4);
  assert.equal(sweepAll(t, 'oo'), 4);
  assert.equal(sweepAll(t, '33ii', 1), 2);
  assert.equal(sweepAll(t, '2223', 1), 2);
});

test('under every Twist and every Length nothing jumps: a mirror (333*), crowns (22*3, 33*23, 22*∞, 333*4)', (t) => {
  assert.equal(sweepAll(t, '333*', 1), 3);
  assert.equal(sweepAll(t, '22*3'), 2);
  assert.equal(sweepAll(t, '33*23'), 2);
  assert.equal(sweepAll(t, '22*i'), 2);
  assert.equal(sweepAll(t, '333*4'), 2);
});

test('2222: under its Twist and its Length nothing jumps, and a class keeps its name', (t) => {
  assert.equal(sweepAll(t, '2222', 1), 2);
});
