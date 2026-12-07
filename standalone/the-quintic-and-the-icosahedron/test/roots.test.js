// What the page says about the roots that trade places, each held by following them numerically.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../src/perm.js';
import { Roots, cabs, csub, cmul, cdiv, cscale, cpolar } from '../src/roots.js';

const dist = (a, b) => cabs(csub(a, b));
const residual = (r) => Math.max(...r.roots.map((x) => cabs(r.f(x, r.a))));

test('x^n - x + a: a loop round pin k swaps the middle root with outer root k, for n = 2..5, either way round', () => {
  for (const n of [2, 3, 4, 5]) for (const dir of [1, -1]) for (let k = 0; k < n - 1; k++) {
    const r = new Roots('dance', n);
    let worst = 0;
    const s = r.walk(k, dir, () => { worst = Math.max(worst, residual(r)); });
    assert.deepEqual(s, P.fromCycles(n, [[0, k + 1]]), `n=${n} pin ${k}`);
    assert.ok(worst < 1e-9, 'the followed points are roots all the way');
  }
});

test('the pins are where two roots meet, in the direction of the outer root', () => {
  for (const n of [2, 3, 4, 5]) {
    const r = new Roots('dance', n);
    r.pins.forEach((p, k) => {
      const x = cscale(r.places[k + 1], Math.pow(n, -1 / (n - 1)));       // the double root
      assert.ok(cabs(r.f(x, p)) < 1e-12 && cabs(r.df(x)) < 1e-12);
    });
  }
  assert.ok(Math.abs(new Roots('dance', 5).pins[0][0] - 0.8 * Math.pow(5, -0.25)) < 1e-12);
});

test('degree 5: the four swaps make all 120 shuffles; loops walked one after another compose', () => {
  const r = new Roots('dance', 5), seen = new Map([[P.rank(P.identity(5)), P.identity(5)]]);
  const swaps = [0, 1, 2, 3].map((k) => P.fromCycles(5, [[0, k + 1]]));
  for (const p of seen.values()) for (const s of swaps) { const q = P.compose(s, p); if (!seen.has(P.rank(q))) seen.set(P.rank(q), q); }
  assert.equal(seen.size, 120);
  // east, north, east: roots 2 and 3 trade places and root 1 is back in the middle
  r.walk(0); r.walk(1);
  assert.deepEqual(r.walk(0), P.fromCycles(5, [[1, 2]]));
  // and on from there: the shuffle read is the whole walk's
  r.walk(2);
  assert.deepEqual(r.shuffle, P.compose(P.fromCycles(5, [[0, 3]]), P.fromCycles(5, [[1, 2]])));
});

test('a drag straight through a pin goes round its rim, and the roots are followed', () => {
  const r = new Roots('dance', 5);
  let worst = 0, closest = Infinity;
  const watch = () => { worst = Math.max(worst, residual(r)); closest = Math.min(closest, ...r.pins.map((p) => dist(r.a, p))); };
  r.moveTo([0.9, 0], watch);          // through the east pin
  r.moveTo([0.9, 0.9], watch);
  r.moveTo([-0.9, 0.9], watch);
  r.moveTo([-0.535, 0.0001], watch);  // to within a hair of the west pin
  r.moveTo([0, -0.9], watch);
  const s = r.goHome(watch);
  assert.ok(worst < 1e-9);
  assert.ok(closest > r.keep * 0.97, 'a never came nearer a pin than the rim');
  assert.equal(P.sign(s) * P.sign(s), 1);
  assert.deepEqual(P.inverse(P.inverse(s)), s);
});

test('x^n = a: one loop moves every root to the next corner; any two loops commute', () => {
  for (const n of [2, 3, 5]) {
    const r = new Roots('radical', n);
    assert.deepEqual(r.walk(0, 1), P.identity(n).map((i) => (i + 1) % n));
    assert.deepEqual(r.walk(0, 1), P.identity(n).map((i) => (i + 2) % n));
    assert.deepEqual(r.walk(0, -1), P.identity(n).map((i) => (i + 1) % n));
    // a wander that does not go round the pin changes nothing
    r.reset();
    r.moveTo([1.2, 0.4]); r.moveTo([0.5, 0.5]); r.moveTo([0.6, -0.3]);
    assert.deepEqual(r.goHome(), P.identity(n));
    // a drag through the pin goes round its rim
    r.moveTo([-1, 0.0]);
    assert.ok(r.roots.every((x) => cabs(csub(cmul(cmul(x, x), n === 2 ? [1, 0] : n === 3 ? x : cmul(cmul(x, x), x)), r.a)) < 1e-9));
  }
});

test('degree 2: the formula follows the roots; one loop flips its square root', () => {
  const r = new Roots('dance', 2);
  assert.equal(r.formulaRoot().index, 1);
  let miss = 0;
  r.walk(0, 1, () => { miss = Math.max(miss, r.formulaRoot().miss); });
  assert.ok(miss < 1e-9);
  assert.ok(dist(r.dials.s, [-1, 0]) < 1e-9);
  assert.equal(r.shuffle[r.formulaRoot().index], 0, 'the formula now gives the root that sits in the middle');
});

test('degree 3, Cardano: the formula follows a root everywhere; one loop flips the square root', () => {
  const r = new Roots('dance', 3), s0 = r.dials.s.slice();
  assert.equal(r.formulaRoot().index, 1);
  let miss = 0;
  r.walk(0, 1, () => { miss = Math.max(miss, r.formulaRoot().miss); });
  assert.ok(miss < 1e-9);
  assert.ok(dist(r.dials.s, cscale(s0, -1)) < 1e-9);
  assert.deepEqual(r.shuffle, P.fromCycles(3, [[0, 1]]));
});

test('degree 3: after the four loops the square root is back, the cube root has clicked, the roots have turned', () => {
  const r = new Roots('dance', 3), s0 = r.dials.s.slice(), u0 = r.dials.u.slice();
  let miss = 0;
  const watch = () => { miss = Math.max(miss, r.formulaRoot().miss); };
  r.walk(0, 1, watch); r.walk(1, 1, watch); r.walk(0, -1, watch); r.walk(1, -1, watch);
  assert.ok(miss < 1e-9);
  assert.ok(dist(r.dials.s, s0) < 1e-9, 'the square root is where it began');
  const turn = cdiv(r.dials.u, u0), w = cpolar(1, 2 * Math.PI / 3), w2 = cpolar(1, -2 * Math.PI / 3);
  assert.ok(dist(turn, w) < 1e-9 || dist(turn, w2) < 1e-9, 'the cube root is a third of a turn on');
  assert.equal(P.kindOf(r.shuffle), 'a turn of three');
  // the product of the differences of the roots is a square root of the discriminant: back after an even shuffle
  const d = r.rootOfDiscriminant(), d0 = new Roots('dance', 3).rootOfDiscriminant();
  assert.ok(dist(d, d0) < 1e-9);
});

test('the product of the differences changes sign with every swap (the first dial of every degree)', () => {
  for (const n of [2, 3, 4, 5]) {
    const r = new Roots('dance', n), d0 = r.rootOfDiscriminant();
    r.walk(0);
    assert.ok(dist(r.rootOfDiscriminant(), cscale(d0, -1)) < 1e-9, 'n=' + n);
    r.walk(n > 2 ? 1 : 0);
    assert.ok(dist(r.rootOfDiscriminant(), d0) < 1e-9);
  }
});

test('x^5 - x + 1 over the rationals has every shuffle: no root and no quadratic factor mod 5, and (2)(3) mod 2', () => {
  const mulmod = (a, b, p) => { const r = new Array(a.length + b.length - 1).fill(0); a.forEach((x, i) => b.forEach((y, j) => { r[i + j] = (r[i + j] + x * y) % p; })); return r; };
  // coefficients from the constant up: x^5 - x + 1
  const f5 = [1, 4, 0, 0, 0, 1], f2 = [1, 1, 0, 0, 0, 1];
  assert.deepEqual(mulmod([1, 1, 1], [1, 0, 1, 1], 2), f2, '(x^2 + x + 1)(x^3 + x^2 + 1) mod 2');
  const value = (c, x, p) => c.reduceRight((t, k) => (t * x + k) % p, 0);
  for (let x = 0; x < 5; x++) assert.notEqual(value(f5, x, 5), 0);
  // no monic quadratic x^2 + bx + c divides it mod 5: divide and look at the remainder
  for (let b = 0; b < 5; b++) for (let c = 0; c < 5; c++) {
    const r = f5.slice();
    for (let i = 5; i >= 2; i--) { const q = r[i]; r[i] = 0; r[i - 1] = ((r[i - 1] - q * b) % 5 + 5) % 5; r[i - 2] = ((r[i - 2] - q * c) % 5 + 5) % 5; }
    assert.ok(r[0] !== 0 || r[1] !== 0, `x^2 + ${b}x + ${c} does not divide it`);
  }
});
