// test/rules.test.mjs — lib/rules.mjs on the page's own scenes (lib/engine.mjs sceneOf, one class per type):
// the alternating and the cyclic rule have no alternation defect and are one interlacing up to its sign; direction is
// antisymmetric, puts the band leaving the other's P-side on top, and is carried to itself by the group's motions as
// det says (eps = det, mirrors included); P-sides are carried to P-sides; consistency of three bands; widthFor.
//   node --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sceneOf } from '../lib/engine.mjs';
import * as G from '../lib/geometry.mjs';
import * as R from '../lib/rules.mjs';

const cache = new Map();
/** A scene, made once per file run. */
function scene(sig, seed, classes = 'shortestPerType') {
  const key = sig + ':' + seed + ':' + classes;
  if (!cache.has(key)) cache.set(key, sceneOf(sig, { seed, classes }));
  return cache.get(key);
}

for (const sig of ['3333', '2345', '2223']) {
  for (const seed of [0, 1]) {
    test(`${sig} (seed ${seed}), one class per type: alternating and cycle(+1) have no alternation defect and agree up to one sign`, () => {
      const S = scene(sig, seed);
      assert.deepEqual(S.classes.map((c) => c.type).sort(), [0, 1, 2]);
      const X = G.crossingsOf(S.lines, S.R - 0.3);
      const alt = R.answersOf(S, R.alternating(), X), cyc = R.answersOf(S, R.cycle(1), X);
      assert.equal(alt.fellBack, 0, JSON.stringify(alt.why));
      assert.equal(cyc.fellBack, 0, JSON.stringify(cyc.why));
      assert.equal(cyc.fused, 0);
      const dA = G.alternationDefects(S.lines, X, alt.top), dC = G.alternationDefects(S.lines, X, cyc.top);
      assert.equal(dA.bad, 0);
      assert.equal(dC.bad, 0);
      assert.ok(dC.pairs > 250, `pairs ${dC.pairs}`);
      let same = 0;
      X.forEach((x, q) => { if (alt.top[q] === cyc.top[q]) same++; });
      assert.ok(same === 0 || same === X.length, `cycle = alternating at ${same} of ${X.length} crossings`);
      // cycle(-1) is the other one
      const back = R.answersOf(S, R.cycle(-1), X);
      X.forEach((x, q) => assert.notEqual(back.top[q], cyc.top[q]));
    });
  }
}

test('2223: its three classes are seals (two cone points of order 2 on their lines): no P-side, direction says nothing', () => {
  const S = scene('2223', 1);
  for (const c of S.classes) { assert.equal(c.twoSided, false); assert.ok(c.on > 0); }
  const X = G.crossingsOf(S.lines, 2);
  assert.equal(R.answersOf(S, R.direction(1), X).fellBack, X.length);
  assert.equal(R.direction(1).applies(S).ok, false);
});

for (const [sig, seed] of [['3333', 1], ['2345', 1], ['2345', 0]]) {
  test(`${sig} (seed ${seed}): direction is antisymmetric, and the band on top is the one leaving the other's P-side`, () => {
    const S = scene(sig, seed), X = G.crossingsOf(S.lines, S.R - 0.3), plus = R.direction(1), minus = R.direction(-1);
    assert.equal(plus.applies(S).ok, true);
    for (const x of X) {
      const a = plus(S, x), b = minus(S, x), swapped = plus(S, { i: x.j, j: x.i, p: x.p });
      assert.ok(a.over === x.i || a.over === x.j, JSON.stringify(a));
      assert.notEqual(a.over, b.over);
      assert.equal(swapped.over, a.over);
      const under = a.over === x.i ? x.j : x.i;
      assert.equal(R.leaves(S, a.over, under, x.p), true);
      assert.equal(R.leaves(S, under, a.over, x.p), false);
    }
    assert.ok(X.length > 200);
  });
}

// The group's motions near the middle (geometry.mjs motionsOf: each carries a tile onto a tile of its kind).
const MOVED = [['3333', 1, 'shortestPerType'], ['2345', 1, 'shortestPerType'], ['2222*', 1, 'window']];
for (const [sig, seed, classes] of MOVED) {
  test(`${sig} (seed ${seed}, ${classes}): the group carries direction(+1) to itself as det says (eps = det), the cyclic rule to itself, and P-sides to P-sides`, () => {
    const S = scene(sig, seed, classes), X = G.crossingsOf(S.lines);
    const dir = R.answersOf(S, R.direction(1), X), top = dir.top.map((t, q) => (dir.asked[q] ? t : -1));
    const cyc = S.nF === 4 && classes === 'shortestPerType' ? R.answersOf(S, R.cycle(1), X).top : null;
    const M = G.motionsOf(S, { far: 1.6, most: 60 });
    let tested = 0, mirrored = 0;
    for (const m of M) {
      const a = G.actionOf({ lines: S.lines, R: S.R }, X, top, m.g, { Rx: S.R - 1 });
      assert.equal(a.sym.lost, 0, 'a listed line carried to no line of its class');
      if (!a.tested) continue;
      assert.equal(a.lost, 0);
      assert.equal(a.eps, a.det, `${m.type}: eps ${a.eps} (+${a.plus} -${a.minus}), det ${a.det}`);
      tested++;
      if (a.det < 0) mirrored++;
      if (cyc) assert.equal(G.actionOf({ lines: S.lines, R: S.R }, X, cyc, m.g, { Rx: S.R - 1 }).eps, 1);
    }
    assert.ok(tested >= 4, `motions tested ${tested}`);
    if (sig.includes('*')) assert.ok(mirrored >= 1, 'no motion of det -1 tested');
    // P-sides: the P-side of g l is g (the P-side of l)
    const idx = new G.LineIndex();
    S.lines.forEach((l, i) => idx.add(l.n, i));
    let sides = 0;
    for (const m of M) for (const l of S.lines) {
      if (!l.pSide) continue;
      const gn = G.apply(m.g, l.n);
      if (Math.abs(gn[2]) > Math.sinh(S.R - 0.3)) continue;
      const j = idx.find(gn);
      assert.ok(j >= 0, 'image line not listed');
      assert.equal(S.lines[j].pSide, l.pSide * Math.sign(G.mdot(gn, S.lines[j].n)));
      sides++;
    }
    assert.ok(sides > 100, `P-sides compared ${sides}`);
  });
}

test('alternating: eps = det * kappa under the group\'s motions (SPEC section 4, Sidedness), with mirrors and kappa -1 among them', () => {
  const seen = { det: 0, kappa: 0, tested: 0 };
  for (const [sig, seed] of [['2222*', 1], ['o33', 1], ['22*33', 0]]) {
    const S = scene(sig, seed, 'window'), X = G.crossingsOf(S.lines);
    const alt = R.answersOf(S, R.alternating(), X), top = alt.top.map((t, q) => (alt.asked[q] ? t : -1));
    for (const m of G.motionsOf(S, { far: 1.6, most: 80 })) {
      const a = G.actionOf({ lines: S.lines, R: S.R }, X, top, m.g, { Rx: S.R - 1 });
      if (!a.tested || !a.kappa) continue;
      assert.equal(a.lost, 0);
      assert.equal(a.eps, a.det * a.kappa, `${sig} ${m.type}: eps ${a.eps}, det ${a.det}, kappa ${a.kappa}`);
      seen.tested++;
      if (a.det < 0) seen.det++;
      if (a.kappa < 0) seen.kappa++;
    }
  }
  assert.ok(seen.tested >= 20 && seen.det >= 3 && seen.kappa >= 5, JSON.stringify(seen));
});

test('consistent: all three fused yes; two fused no; one fused iff the third band is over both or under both; none iff no cycle', () => {
  const [a, b, c] = [0, 1, 2], F = -1;
  assert.equal(R.consistent(a, b, c, F, F, F), true);
  assert.equal(R.consistent(a, b, c, F, F, b), false);
  assert.equal(R.consistent(a, b, c, a, F, F), false);
  assert.equal(R.consistent(a, b, c, F, c, c), true); // c over a and b
  assert.equal(R.consistent(a, b, c, F, a, b), true); // c under both
  assert.equal(R.consistent(a, b, c, F, c, b), false); // c over a, under b, and a, b one
  assert.equal(R.consistent(a, b, c, a, F, c), true); // b under a and c (a, c one)
  assert.equal(R.consistent(a, b, c, a, F, b), false); // a over b, b over c, and a, c one
  assert.equal(R.consistent(a, b, c, a, c, b), false); // a over b, b over c, c over a
  assert.equal(R.consistent(a, b, c, b, a, c), false); // b over a, a over c, c over b
  assert.equal(R.consistent(a, b, c, a, a, b), true); // a over both, b over c
});

test('widthFor (2345, seed 1, cycle): no inconsistent triple within rho 1.15 at the width it gives, and it is SPEC\'s widest', () => {
  const S = scene('2345', 1), X = G.crossingsOf(S.lines, S.R - 0.3), w = R.widthFor(S, R.cycle(1), { X });
  assert.ok(w.half > 0 && w.half <= 0.11);
  const c = R.contradictionsOf(S, w.answers.top, X, { widths: () => w.half, rhoMax: 1.5 });
  assert.equal(c.near, 0, `least rho ${c.least}`);
  if (w.half < 0.11) {
    // a little wider and the nearest inconsistent triple is within 1.15
    const c2 = R.contradictionsOf(S, w.answers.top, X, { widths: () => w.half * 1.001, rhoMax: 1.5 });
    assert.ok(c2.near >= 1);
  }
  // the drawn reach (lib/draw.mjs: 1.34 h plus the gap's halo) asks a narrower width
  const drawn = R.widthFor(S, R.cycle(1), { X, edge: 1.34, plus: 0.015 });
  assert.ok(drawn.half < w.half || w.half === 0.11);
});
