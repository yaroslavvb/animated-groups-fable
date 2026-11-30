// surface-model.test.js — src/surface/model.js: pillows' surface model at j = 0, with the flat states eased.
//   · the pose rules of pillows hold (level pose cold; a move on another cut of the same orbifold changes nothing;
//     relevel returns the turn; steady comes back after a whole turn);
//   · fat solids are the exact solid (s = 1), flat ones eased (s < 1), and the field's points (corners) are never touched;
//   · no step of a Twist sweep through 0 and +-1/2 moves a cone point more than 3 times the median step (the exact
//     solid: 14.7 times on 3333), nor a Length sweep through the solid's change of triangulation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { stateFor, withNumbers, activate, keyOf, CARD_KEYS, turnTwist } from '../../pqrs-pillows/src/state.js';
import { createSurfaceModel as pillowsModel } from '../../pqrs-pillows/src/surface-model.js';
import { createSurfaceModel } from '../src/surface/model.js';
import { flatShare, flatEasing, eigenSym3, FLAT } from '../src/surface/show.js';

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const median = (a) => { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };

test('the easing profile: continuous with its slope, 0 at 0, 1 from 1.25 on, never more than 2 in rate', () => {
  assert.equal(flatShare(0), 0); assert.equal(flatShare(1.25), 1); assert.equal(flatShare(7), 1); assert.equal(flatShare(0.5), 0.5);
  let prev = 0;
  for (let u = 0.001; u < 2; u += 0.001) {
    const s = flatShare(u), ds = (flatShare(u + 1e-6) - flatShare(u - 1e-6)) / 2e-6;
    assert.ok(s >= prev - 1e-15 && s <= 1, `monotone at ${u}`);
    assert.ok(s / u + ds <= 2 + 1e-6, `rate at ${u}`);                // d(u s)/du / u: the shown thickness's pace
    prev = s;
  }
  const e = eigenSym3([2, 0.5, 0, 0.5, 1, 0, 0, 0, 3]);
  assert.ok(Math.abs(e.values[0] - 3) < 1e-12 && Math.abs(e.values[2] - (1.5 - Math.sqrt(0.5))) < 1e-12);
});

test('fat solids are exact; the field points are the exact model\'s, eased or not', () => {
  for (const [sig, L, tw] of [['3333', 3.2, 0.25], ['4444', 2.6, 0.25], ['2222', 1.1, 0.25]]) {
    const st = withNumbers(stateFor(sig), { L, tw });
    const a = createSurfaceModel(), b = pillowsModel({ levels: 5 });
    a.set(st); b.set(st);
    const fa = a.frame(), fb = b.frame(0);
    assert.equal(fa.ease.s, 1, `${sig} exact`);
    assert.deepEqual(Array.from(fa.corners), Array.from(fb.corners));
    for (let i = 0; i < fa.positions.length; i++) assert.ok(Math.abs(fa.positions[i] - fb.positions[i]) < 1e-6, `${sig} positions ${i}`);
  }
  // a flat one (3333 opens at Twist 0) is eased, its corners still the exact model's
  const st = stateFor('3333'), a = createSurfaceModel(), b = pillowsModel({ levels: 5 });
  a.set(withNumbers(st, { tw: 0.01 })); b.set(withNumbers(st, { tw: 0.01 }));
  assert.ok(a.frame().ease.s < 0.8);
  assert.deepEqual(Array.from(a.frame().corners), Array.from(b.frame(0).corners));
});

test('a press changes nothing: the same orbifold on another cut is laid exactly where it was', () => {
  for (const sig of ['3333', '2345', '2223', '2222']) {
    for (const tw of [0, 0.004, 0.17]) {
      const st = withNumbers(stateFor(sig), { tw }), sm = createSurfaceModel();
      sm.set(st);
      sm.update(withNumbers(st, { tw: tw + 0.003 }), { hold: [st.perm[0], st.perm[1]] });
      const before = sm.frame().marks.map((m) => m.p.slice()), posBefore = Float32Array.from(sm.frame().positions);
      for (const key of CARD_KEYS) {
        const r = activate(sm.state, key);
        if (!r.changed) continue;
        sm.update(r.state, { hold: null });                          // the first move after the press, of zero size
        const after = sm.frame().marks.map((m) => m.p);
        for (let f = 0; f < 4; f++) assert.ok(dist(before[f], after[f]) < 1e-9, `${sig} tw ${tw} ${key}: cone point ${f} moved ${dist(before[f], after[f])}`);
        // and back to the first cut
        sm.update(activate(r.state, keyOf(st)).state, { hold: null });
        void posBefore;
      }
    }
  }
});

test('cold start is the level pose; relevel turns back to it and returns the turn', () => {
  const st = withNumbers(stateFor('2345'), { tw: 0.2 }), sm = createSurfaceModel();
  sm.set(st);
  const V = sm.frame().marks.map((m) => m.p), [a, b, c, d] = st.perm;
  // the first pair below, its seal along y with a at -y; the second pair above
  assert.ok(V[a][1] < V[b][1] && (V[a][2] + V[b][2]) / 2 < (V[c][2] + V[d][2]) / 2);
  for (let i = 1; i <= 30; i++) sm.update(withNumbers(st, { tw: 0.2 + 0.01 * i }), { hold: [a, b] });
  const turn = sm.relevel();
  assert.ok(turn && turn.length === 9);
  const fresh = createSurfaceModel(); fresh.set(sm.state);
  const A = sm.frame().marks.map((m) => m.p), B = fresh.frame().marks.map((m) => m.p);
  for (let f = 0; f < 4; f++) assert.ok(dist(A[f], B[f]) < 1e-9);
});

test('steady where the level pose loses an axis (3333 PS|QR, 4444 PR|QS, 2222 PS|QR, 2229 PR|QS at Twist -1/4): no flip, and whole turns still return', () => {
  for (const [sig, card] of [['3333', 2], ['4444', 1], ['2222', 2], ['2229', 1]]) {
    let st = withNumbers(activate(stateFor(sig), CARD_KEYS[card]).state, { tw: 0.3 });
    const sm = createSurfaceModel();
    sm.set(st);
    const start = sm.frame().marks.map((m) => m.p.slice());
    let prev = start, moves = [];
    for (let i = 0; i < 500; i++) {                                  // one whole turn in steps of 0.002
      st = turnTwist(st, 0.002); sm.update(st, { steady: true });
      const P = sm.frame().marks.map((m) => m.p.slice());
      moves.push(Math.max(...P.map((p, f) => dist(p, prev[f])))); prev = P;
    }
    const m = median(moves), worst = Math.max(...moves) / m;
    assert.ok(worst < 4, `${sig} card ${card}: worst Play step ${worst.toFixed(2)} x the median (the level pose alone: 178-188 x)`);
    for (let f = 0; f < 4; f++) assert.ok(dist(start[f], prev[f]) < 1e-6, `${sig} card ${card}: cone point ${f} after a whole turn ${dist(start[f], prev[f])}`);
  }
});

test('steady (a Twist playing): after a whole turn the solid stands where it stood', () => {
  const st0 = withNumbers(stateFor('3333'), { tw: 0.1 }), sm = createSurfaceModel();
  sm.set(st0);
  sm.update(withNumbers(st0, { tw: 0.101 }), { hold: [st0.perm[0], st0.perm[1]] });
  let st = sm.state;
  const start = sm.frame().marks.map((m) => m.p.slice());
  for (let i = 0; i < 100; i++) { st = turnTwist(st, 0.01); sm.update(st, { steady: true }); }
  const end = sm.frame().marks.map((m) => m.p);
  for (let f = 0; f < 4; f++) assert.ok(dist(start[f], end[f]) < 1e-6, `cone point ${f}: ${dist(start[f], end[f])}`);
});

/** The largest move of a cone point per step of a sweep, as a multiple of the sweep's median step. */
function sweep(make, sig, what, from, to, steps, { card = 0, fixed = null } = {}) {
  let st0 = stateFor(sig);
  if (card) st0 = activate(st0, CARD_KEYS[card]).state;
  if (fixed != null) st0 = withNumbers(st0, what === 'tw' ? { L: fixed } : { tw: fixed });
  const sm = make();
  let prev = null;
  const moves = [];
  for (let i = 0; i <= steps; i++) {
    const v = from + ((to - from) * i) / steps, st = withNumbers(st0, what === 'tw' ? { tw: v } : { L: v });
    if (i === 0) sm.set(st); else sm.update(st, { hold: [st.perm[0], st.perm[1]] });
    const P = sm.frame(0).marks.map((m) => m.p.slice());
    if (prev) moves.push(Math.max(...P.map((p, f) => dist(p, prev[f]))));
    prev = P;
  }
  const m = median(moves);
  return { worst: Math.max(...moves) / m, median: m };
}

test('no pop at the flat states: Twist sweeps through 0 and +-1/2, a Length sweep through a change of triangulation', () => {
  const cases = [
    ['3333', 'tw', -0.5, 0.5, 250, {}], ['2345', 'tw', -0.5, 0.5, 250, { card: 1 }], ['2345', 'tw', -0.5, 0.5, 250, { card: 2 }],
    ['2222', 'tw', -0.5, 0.5, 250, {}], ['2223', 'tw', -0.5, 0.5, 250, {}], ['3333', 'L', 3.6, 4.3, 140, { fixed: 0.18 }],
    ['3333', 'tw', -0.5, 0.5, 250, { card: 1 }], ['3333', 'tw', -0.5, 0.5, 250, { card: 2 }], ['4444', 'tw', -0.5, 0.5, 250, { card: 1 }],
  ];
  for (const [sig, what, from, to, steps, o] of cases) {
    const eased = sweep(() => createSurfaceModel(), sig, what, from, to, steps, o);
    const exact = sweep(() => pillowsModel({ levels: 5 }), sig, what, from, to, steps, o);
    // (in pixels jumpscan calls a step a jump above 3 x the median + 0.5; the cone points are the strictest measure)
    assert.ok(eased.worst < 3.5, `${sig} ${what} ${JSON.stringify(o)}: worst step ${eased.worst.toFixed(2)} x the median (exact solid: ${exact.worst.toFixed(2)})`);
    assert.ok(exact.worst > 3.5, `${sig} ${what}: the exact solid pops here (${exact.worst.toFixed(2)}), the test means something`);
  }
});

test('the easing lets go for a needle and is intrinsic (a rotation of the points rotates it)', () => {
  const pts = [[0, -1, -0.02], [0, 1, 0.02], [0.03, -1, 1], [-0.03, 1, 1.01]];
  const E = flatEasing(pts);
  assert.ok(E.s < 1 && E.s > 0);
  const c = Math.cos(0.7), s = Math.sin(0.7), rot = (p) => [c * p[0] - s * p[1], s * p[0] + c * p[1], p[2]];
  const E2 = flatEasing(pts.map(rot));
  assert.ok(Math.abs(E.s - E2.s) < 1e-12);
  // a needle: its two smaller spreads alike (covariance diag(1, a^2 / 2, a^2 / 2)): not flat, left exact
  const a = 0.01, needle = flatEasing([[a, 0, 1], [-a, 0, 1], [0, a, -1], [0, -a, -1]]);
  assert.equal(needle.s, 1);
  // flat (one spread small beside the other two): eased, and the more the flatter
  const flat1 = flatEasing([[0, -1, -1], [0, 1, -1], [0.05, -1, 1], [-0.05, 1, 1]]), flat2 = flatEasing([[0, -1, -1], [0, 1, -1], [0.1, -1, 1], [-0.1, 1, 1]]);
  assert.ok(flat1.s < flat2.s && flat2.s < 1);
  assert.equal(FLAT.k, 0.55);
});

test('the camera frame follows the solid continuously (no re-fit step): a long Length sweep, Play through the wrap', () => {
  const runs = [['3333', 'L', 1.5, 6, 450], ['2222', 'tw', -0.5, 0.5, 500, 2]];
  for (const [sig, what, from, to, steps, card] of runs) {
    let st = stateFor(sig);
    if (card) st = activate(st, CARD_KEYS[card]).state;
    const sm = createSurfaceModel();
    let prevR = null, worst = 0;
    for (let i = 0; i <= steps; i++) {
      const v = from + ((to - from) * i) / steps;
      st = withNumbers(st, what === 'L' ? { L: v } : { tw: v });
      if (i === 0) sm.set(st); else sm.update(st, { hold: [st.perm[0], st.perm[1]] });
      const fr = sm.frame(), extent = Math.max(...fr.marks.map((m) => Math.hypot(...m.p)));
      assert.ok(extent <= fr.frame.radius / 1.04 + 1e-12 && extent >= 0.52 * fr.frame.radius - 1e-12, `${sig} ${what} ${v}: the solid in its frame`);
      if (prevR) worst = Math.max(worst, Math.abs(fr.frame.radius - prevR) / prevR);
      prevR = fr.frame.radius;
    }
    assert.ok(worst < 0.02, `${sig} ${what}: the radius changed by ${(100 * worst).toFixed(2)} % in one step`);
  }
});

test('through a change of the solid\'s triangulation the eased solid moves at a steady pace (2345 PQ|RS, Twist .31, L 3.8197)', () => {
  // The solid there is NOT symmetric: its middle (the origin) stands off the cone points' best-fit plane by an amount
  // that opens like a square root. Squashed about the cone points' centroid, the whole solid slid by it: 29x the median
  // step at a step of 1e-5. Squashed about the plane through the middle: steady.
  const st0 = withNumbers(stateFor('2345'), { tw: 0.31 });
  for (const h of [1e-4, 1e-5]) {
    const sm = createSurfaceModel();
    sm.set(withNumbers(st0, { L: 3.8197 - 60 * h }));
    let prev = sm.frame().marks.map((m) => m.p.slice());
    const moves = [];
    for (let i = -59; i <= 60; i++) {
      const st = withNumbers(st0, { L: 3.8197 + i * h });
      sm.update(st, { hold: [st.perm[0], st.perm[1]] });
      const P = sm.frame().marks.map((m) => m.p.slice());
      moves.push(Math.max(...P.map((p, f) => dist(p, prev[f])))); prev = P;
    }
    const worst = Math.max(...moves) / median(moves);
    assert.ok(worst < 1.5, `step ${h}: worst ${worst.toFixed(2)} x the median`);
  }
});
