// test/engine.test.mjs — lib/engine.mjs sceneOf: the classes it gives with one class per type, their colours and
// P-sides; an address read back gives the same scene; centre: 'crossing'; what it refuses, and why.
//   node --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sceneOf, bestCrossing, hiddenCentres } from '../lib/engine.mjs';
import * as G from '../lib/geometry.mjs';

const COLOUR = { 0: '#0072B2', 1: '#D55E00', 2: '#882E72' };
const NAME = { 0: 'PQ|RS', 1: 'PR|QS', 2: 'PS|QR' };

for (const sig of ['3333', '2345']) {
  test(`${sig}: one class per type, coloured as the page colours the types, separating and two-sided, every line with a P-side`, () => {
    const S = sceneOf(sig, { seed: 1, classes: 'shortestPerType' });
    assert.equal(S.nF, 4);
    assert.equal(S.classes.length, 3);
    for (const c of S.classes) {
      assert.equal(c.colour.toUpperCase(), COLOUR[c.type]);
      assert.equal(c.typeName, NAME[c.type]);
      assert.equal(c.separating, true);
      assert.equal(c.twoSided, true);
      assert.equal(c.pSides, 'read');
      assert.ok(c.lines > 20);
    }
    assert.ok(S.lines.every((l) => l.pSide === 1 || l.pSide === -1));
    // a copy of P lies on the P-side of the nearest line of each class (no line of that class parts them, so the face
    // between them lies on P's side of the curve)
    const P = S.points.filter((q) => q.f === 0);
    assert.ok(P.length >= 1);
    for (const q of P) {
      for (const c of S.classes) {
        let best = null, bd = Infinity;
        for (const l of S.lines) if (l.k === c.k) { const d = Math.abs(G.side(l.n, q.p)); if (d < bd) { bd = d; best = l; } }
        if (best && q.p[2] < Math.cosh(S.R - 1.5)) assert.ok(best.pSide * G.side(best.n, q.p) > 0, `copy of P on the wrong side of its nearest ${c.typeName} line`);
      }
    }
  });
}

test('an address read back gives the same scene; centre: "crossing" puts a crossing in the middle', () => {
  const S = sceneOf('2345', { seed: 3, classes: 'shortestPerType', centre: 'crossing' });
  assert.match(S.address, /^k=2345&p=.*&v=/);
  const X = G.crossingsOf(S.lines, 1).sort((a, b) => a.p[2] - b.p[2]);
  assert.ok(Math.acosh(Math.max(1, X[0].p[2])) < 1e-9, 'no crossing in the middle');
  const T = sceneOf(S.address, { classes: 'shortestPerType' });
  assert.equal(T.lines.length, S.lines.length);
  const idx = new G.LineIndex();
  T.lines.forEach((l, i) => idx.add(l.n, i));
  for (const l of S.lines) { const j = idx.find(l.n); assert.ok(j >= 0); assert.equal(T.lines[j].pSide * Math.sign(G.mdot(l.n, T.lines[j].n)), l.pSide); }
  assert.deepEqual(bestCrossing(T), bestCrossing(S));
});

test('hidden centres of half turns: every crossing of 3333 (a sphere with four equal cone points has a Klein four-group of symmetries), none of 2345', () => {
  const A = sceneOf('3333', { seed: 1, classes: 'shortestPerType' }), XA = G.crossingsOf(A.lines, 2.5), HA = hiddenCentres(A, XA);
  assert.ok(XA.length > 20);
  assert.equal(HA.length, XA.length);
  for (const h of HA) assert.ok(h.tested >= 4);
  const B = sceneOf('2345', { seed: 1, classes: 'shortestPerType' }), XB = G.crossingsOf(B.lines, 2.5);
  assert.equal(hiddenCentres(B, XB).length, 0);
});

test("'window': the classes and colours the page draws at its opening state (as the audit read them off the live page, figures/today-*.json)", () => {
  const want = {
    'k=3333&p=01a.a23&c=2.63392_0_0': { '#882E72': 1, '#0072B2': 1, '#D55E00': 2 },
    'k=23**&p=01c.cab&c=2.4_0_1_m0/2.4_0_2_m1/3.6_0_0': { '#882E72': 1, '#009E73': 2, '#D55E00': 2, '#56646F': 1 },
    'k=o33&p=aAb.b01&c=2_0_1_o0/3.6_0_0': { '#56646F': 2, '#E69F00': 1, '#A23E4C': 2, '#009E73': 1 },
  };
  for (const [address, colours] of Object.entries(want)) {
    const got = {};
    for (const c of sceneOf(address).classes) { const h = c.colour.toUpperCase(); got[h] = (got[h] || 0) + 1; }
    assert.deepEqual(got, colours, address);
  }
});

test('sceneOf says why it cannot: the flat 2222, 22f (no class shown), o33 and 237 with one class per type', () => {
  assert.throws(() => sceneOf('2222'), /flat/);
  assert.throws(() => sceneOf('22f'), /no class to show/);
  assert.throws(() => sceneOf('o33', { classes: 'shortestPerType' }), /parts its point features two and two/);
  assert.throws(() => sceneOf('237', { classes: 'shortestPerType' }), /no simple closed geodesic/);
});
