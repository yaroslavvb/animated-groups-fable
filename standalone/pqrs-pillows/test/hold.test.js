// hold.test.js — what a moving slider leaves still in the Pattern pane: the pillow under the middle of the view
// (src/hold.js; his ask of Mon 30 Nov 2026: "improve the centering so that maybe the thing in the center moves the
// least").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holdFor } from '../src/hold.js';
import { buildPatternModel, invH } from '../../two-features-two-handles/src/handles.js';
import { tilesPSU } from '../../two-features-two-handles/src/pattern-ext.js';
import { mul, apply, inv, I3 } from '../../classification-of-surfaces/src/sym/geom.js';
import { stateFor, withNumbers, turnTwist } from '../src/state.js';

const modelOf = (st) => buildPatternModel(st, {});
const dH = (a, b) => 2 * Math.asinh(Math.sqrt(Math.max(0, (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 - (a[2] - b[2]) ** 2) / 4));
const dE = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const distOf = (m) => (m.D.G.kind === 'H' ? dH : dE);
const off = (M) => M.reduce((s, x, i) => s + Math.abs(x - I3[i]), 0);
/** Every motion of a model's pattern near a point: the tiles round it. */
function tilesNear(m, p, radius) {
  const { D, A } = m;
  if (D.G.kind === 'H') return tilesPSU(D, A, { focus: [p[0] / (1 + p[2]), p[1] / (1 + p[2])], radius, max: 400 }).map((t) => t.M);
  const out = [I3.slice()], seen = new Set(['1.000,0.000,0.000,1.000,0.000,0.000']), key = (M) => [M[0], M[1], M[3], M[4], M[2], M[5]].map((x) => x.toFixed(3)).join(',');
  for (let at = 0; at < out.length && out.length < 400; at++) for (const g of A.maps) {
    const M = mul(out[at], g), c = apply(M, D.at);
    if (dE(c, p) > radius + 3 || seen.has(key(M))) continue;
    seen.add(key(M)); out.push(M);
  }
  return out;
}
/** Every copy of the cone point `slot` (0..3, the cut's first pair first) near a point, in the model's own frame. */
const copiesNear = (m, slot, p, radius) => tilesNear(m, p, radius).map((M) => apply(M, m.home[slot]));
const nearest = (pts, p, d) => pts.reduce((best, q) => Math.min(best, d(p, q)), Infinity);
const mid = (m, i) => m.D.G.mix(m.home[i], m.home[i + 1], 0.5);

test('where the page opens (the middle of the first pair\'s seal) the first pair\'s pillow stays, and the view does not move at all', () => {
  for (const sig of ['3333', '2345', '2223', '4444', '2222']) {
    const from = stateFor(sig), to = turnTwist(from, 0.01), mf = modelOf(from), mt = modelOf(to);
    // (the pane opens with the model's centre in the middle of the view: handles.js `center`, the first seal's middle)
    assert.ok(distOf(mf)(mf.center, mid(mf, 0)) < 1e-9, `${sig}: the view opens on the middle of the first pair's seal`);
    const got = holdFor(mf, mt, mf.center);
    assert.equal(got.part, 'first', sig);
    assert.ok(off(got.K) < 1e-9, `${sig}: the view goes on by no motion (${off(got.K).toExponential(1)})`);
  }
});

test('with the second pair\'s seal under the middle, that pillow stays: its seal is where it was, and so is every turn of it', () => {
  for (const sig of ['3333', '2345', '4444', '2222']) {
    const from = withNumbers(stateFor(sig), { tw: 0.12 }), to = turnTwist(from, 0.02), mf = modelOf(from), mt = modelOf(to), d = distOf(mf), G = mf.D.G;
    const got = holdFor(mf, mt, mid(mf, 2));
    assert.equal(got.part, 'second', sig);
    // the new pattern, seen by the view gone on by K, has the second pair's seal where the old one had it
    for (const i of [2, 3]) assert.ok(d(apply(got.K, mt.home[i]), mf.home[i]) < 1e-9, `${sig}: cone point ${i} stays`);
    // ... and the pillow is rigid: the first of the pair turned about the second (a copy of it in the same part) stays too
    const order = from.orders[3], turned = apply(G.rotate(mf.home[3], (2 * Math.PI) / order), mf.home[2]);
    const after = copiesNear(mt, 2, mt.home[3], 2.2).map((p) => apply(got.K, p));
    assert.ok(nearest(after, turned, d) < 1e-7, `${sig}: the pair's own turn of its seal stays (${nearest(after, turned, d).toExponential(1)} off)`);
    // while the first pair, across the loop, has gone by: about the Twist's step along the loop, and not less
    const first = copiesNear(mt, 0, mt.home[0], 2.2).map((p) => apply(got.K, p)), gone = nearest(first, mf.home[0], d);
    assert.ok(gone > 0.01 && gone < 0.5, `${sig}: the first pair went by ${gone.toFixed(3)}`);
  }
});

test('under the middle of the view, whichever tile that is: the pillow there stays, the tile the pane\'s outline is on does not matter', () => {
  for (const sig of ['3333', '2345', '2222']) {
    const from = withNumbers(stateFor(sig), { tw: -0.2 }), to = turnTwist(from, 0.015), mf = modelOf(from), mt = modelOf(to), d = distOf(mf), G = mf.D.G;
    // a tile three steps away, and in it a point between the first pair's seal and the loop: the view's middle
    const N = mul(mul(mf.A.maps[1], mf.A.maps[3]), mf.A.maps[5]);
    const inside = G.mix(mid(mf, 0), G.mix(mf.activeCut[0], mf.activeCut[1], 0.5), 0.4), focus = apply(N, inside);
    const got = holdFor(mf, mt, focus);
    assert.equal(got.part, 'first', sig);
    assert.ok(off(got.K) > 1e-3, `${sig}: the view goes on by a motion (the tile is not the engine's own)`);
    // the seal of THAT tile's first pair stays: the new pattern has a copy of each of the two exactly there
    for (const i of [0, 1]) {
      const was = apply(got.tile, mf.home[i]), now = copiesNear(mt, i, apply(inv3(mf, got.K), was), 2.2).map((p) => apply(got.K, p));
      assert.ok(nearest(now, was, d) < 1e-7, `${sig}: cone point ${i} of the tile under the middle stays (${nearest(now, was, d).toExponential(1)} off)`);
    }
    // and the point under the middle is in that tile's stretch of the first pair's pillow
    assert.ok(d(apply(got.tile, inside), focus) < 1e-9);
  }
});
function inv3(m, K) { return m.D.G.kind === 'H' ? invH(K) : inv(K); }

test('a Twist that comes round: over the end of its range nothing leaps, whichever pillow stays', () => {
  for (const sig of ['3333', '2345', '2222']) {
    const from = withNumbers(stateFor(sig), { tw: 0.497 }), to = turnTwist(from, 0.006), mf = modelOf(from), mt = modelOf(to), d = distOf(mf);
    assert.ok(to.tw < -0.49, `${sig}: the Twist came in again at the other end (${to.tw})`);
    for (const [focus, part, held, other] of [[mid(mf, 2), 'second', 2, 0], [mf.center, 'first', 0, 2]]) {
      const got = holdFor(mf, mt, focus);
      assert.equal(got.part, part, sig);
      const see = (slot) => copiesNear(mt, slot, apply(inv3(mf, got.K), mf.home[slot]), 2.4).map((p) => apply(got.K, p));
      assert.ok(nearest(see(held), mf.home[held], d) < 1e-7, `${sig}: the ${part} pair stays over the end of the range`);
      // the other pair has gone on by the step, not by a whole loop
      const gone = nearest(see(other), mf.home[other], d);
      assert.ok(gone > 0.002 && gone < 0.2, `${sig}: with the ${part} pair still, the other went on by ${gone.toFixed(3)}`);
    }
  }
});

test('a Length: the seal under the middle keeps its middle and its direction (the pillow changes shape round it)', () => {
  for (const sig of ['3333', '2345', '2222']) {
    const from = withNumbers(stateFor(sig), { tw: 0.1 }), to = withNumbers(from, { L: from.L * 1.04 }), mf = modelOf(from), mt = modelOf(to), d = distOf(mf), G = mf.D.G;
    for (const [i, part] of [[0, 'first'], [2, 'second']]) {
      const got = holdFor(mf, mt, mid(mf, i));
      assert.equal(got.part, part, sig);
      assert.ok(d(apply(got.K, mid(mt, i)), mid(mf, i)) < 1e-9, `${sig}: the ${part} seal's middle stays`);
      assert.ok(G.lineDist(apply(got.K, mt.home[i + 1]), mf.home[i], mf.home[i + 1]) < 1e-9, `${sig}: and its line`);
      assert.ok(d(apply(got.K, mt.home[i + 1]), mf.home[i + 1]) < 0.2, `${sig}: its end has not turned round`);
    }
  }
});

test('a pair of 2s on the loop (2223): the other pair\'s pillow is the part under any place, and a Twist leaves it exactly still', () => {
  const from = withNumbers(stateFor('2223'), { tw: 0.08 }), to = turnTwist(from, 0.02), mf = modelOf(from), mt = modelOf(to), G = mf.D.G;
  // (the loop IS the pair's seal there: the chord's ends are the two cone points)
  assert.ok(dH(mf.activeCut[0], mf.home[2]) + dH(mf.activeCut[1], mf.home[3]) < 1e-9 || dH(mf.activeCut[0], mf.home[3]) + dH(mf.activeCut[1], mf.home[2]) < 1e-9);
  for (const focus of [mf.center, mf.D.at, mid(mf, 2), apply(mf.A.maps[2], mf.D.at), apply(mul(mf.A.maps[4], mf.A.maps[1]), mf.D.at), G.polar(1.3, 2.1)]) {
    const got = holdFor(mf, mt, focus);
    assert.equal(got.part, 'first');
    // the view goes on by a motion of the old pattern (the tile under the middle), nothing else: the first pair's
    // pillow does not move under a Twist
    assert.ok(off(mul(invH(got.tile), got.K)) < 1e-9);
    for (const i of [0, 1]) {
      const was = apply(got.tile, mf.home[i]), now = copiesNear(mt, i, apply(invH(got.K), was), 2).map((p) => apply(got.K, p));
      assert.ok(nearest(now, was, dH) < 1e-7, `cone point ${i} of the tile under the middle stays`);
    }
  }
});

test('on the loop itself the first pair\'s side stays; a hair beyond it, the second pair\'s', () => {
  const from = withNumbers(stateFor('3333'), { tw: 0.05 }), to = turnTwist(from, 0.01), mf = modelOf(from), mt = modelOf(to), G = mf.D.G;
  const on = G.mix(mf.activeCut[0], mf.activeCut[1], 0.37);
  assert.equal(holdFor(mf, mt, on).part, 'first');
  assert.equal(holdFor(mf, mt, G.mix(on, mid(mf, 2), 0.01)).part, 'second');
  assert.equal(holdFor(mf, mt, G.mix(on, mid(mf, 0), 0.01)).part, 'first');
});

test('what it cannot answer it says so: no loop, two kinds of plane', () => {
  const a = modelOf(stateFor('3333')), b = modelOf(stateFor('2222'));
  assert.equal(holdFor(a, b, a.center), null);
  assert.equal(holdFor({ ...a, activeCut: null }, a, a.center), null);
  assert.equal(holdFor(null, a, [0, 0, 1]), null);
});
