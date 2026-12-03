// What an address says of the toy (src/toy.js): his note, Thu 3 Dec 2026, "Maybe add version "?toy" or something".
import test from 'node:test';
import assert from 'node:assert/strict';
import { toyOf, withoutToy } from '../src/toy.js';

test('the word alone asks for the toy, after a "?" or a "#"', () => {
  assert.equal(toyOf('?toy'), true);
  assert.equal(toyOf('#toy'), true);
  assert.equal(toyOf('toy'), true);
  assert.equal(toyOf('?toy=1'), true);
  assert.equal(toyOf('#toy=1'), true);
});

test('among the rest of an address it is read wherever it stands', () => {
  assert.equal(toyOf('#k=3333&toy=1'), true);
  assert.equal(toyOf('#k=234567&p=01a.a2b.b3c.c45&c=3.53_0_1/4.73_0_0/4.29_0_0&tab=surface&toy=1&zip=2'), true);
  assert.equal(toyOf('#toy=1&k=o33'), true);
  assert.equal(toyOf('#k=33*23&toy=0'), false);
});

test('toy=0 says: not the toy, whatever the device kept', () => {
  assert.equal(toyOf('?toy=0'), false);
  assert.equal(toyOf('#toy=0'), false);
});

test('an address that does not name it says nothing', () => {
  assert.equal(toyOf(''), null);
  assert.equal(toyOf('#'), null);
  assert.equal(toyOf(null), null);
  assert.equal(toyOf(undefined), null);
  assert.equal(toyOf('#k=3333'), null);
  assert.equal(toyOf('#k=o33&print=weave&s=01'), null);
  assert.equal(toyOf('?toys=1'), null);                    // (another word that begins the same)
  assert.equal(toyOf('#k=3333&notoy=1'), null);
});

test('the word is taken out of what follows the "?", and the rest is kept', () => {
  assert.equal(withoutToy('?toy'), '');
  assert.equal(withoutToy('?toy=1'), '');
  assert.equal(withoutToy(''), '');
  assert.equal(withoutToy('?a=1&toy=1&b=2'), '?a=1&b=2');
  assert.equal(withoutToy('?a=1'), '?a=1');
});
