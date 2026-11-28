// anchor.test.js — a view of the hyperbolic plane re-anchored on the tile under its middle never wanders off
// (sym/anchor.js; his note of Sat 28 Nov 2026: on 2323 a fast scroll ran off and left the pane blank).
import test from 'node:test';
import assert from 'node:assert/strict';
import { viewAnchor, viewMiddle } from '../src/sym/anchor.js';
import { mul, apply, det, inv, geometry } from '../src/sym/geom.js';
import { parse, domainOf, ALL } from '../src/sym/catalog.js';
import { analyse } from '../src/sym/orbifold.js';

const G = geometry('H');
const rng = (seed) => () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const OFFERED = ALL.filter((k) => domainOf(parse(k)).G.kind === 'H');
const TYPED = ['2323', '2233', '23232', '2*32', 'o*2', '22xx', 'ooo', 'xxxx', '*2*3', '33*', 'o2x', '3*33', '*23*', '2222x', 'oox', '**2', '2*223', '*2323', '22223', '9*2'];
const tileOf = (k) => { const D = domainOf(parse(k)); return { D, A: analyse(D), reach: Math.max(...D.verts.map((v) => G.dist(v, D.at))) }; };
const STEP = 2 * Math.atanh(0.93);          // the longest step a frame can take (wheelPanTransform holds the target inside 0.93 of the disc)

test('the 14 offered hyperbolic signatures and the typed ones used here are hyperbolic', () => {
  assert.equal(OFFERED.length, 14);
  for (const k of TYPED) assert.equal(domainOf(parse(k)).G.kind, 'H', k);
});

test('the old walk to the nearer middle stands still on 2323, and the anchor does not', () => {
  const { D, A } = tileOf('2323');
  const far = (M) => { const p = apply(M, D.at); return p[0] * p[0] + p[1] * p[1]; };
  let stuck = 0;
  for (let k = 0; k < 16; k++) {
    // one fast frame from the first view, in sixteen directions
    let V = mul(G.translate(G.origin, G.polar(STEP, (k * Math.PI) / 8)), G.translate(D.at, G.origin));
    const W = V.slice();
    for (let guard = 0; guard < 400; guard++) {
      let best = -1, bd = far(V) - 1e-9;
      for (let i = 0; i < D.n; i++) { const d = far(mul(V, A.maps[i])); if (d < bd) { bd = d; best = i; } }
      if (best < 0) break;
      V = mul(V, A.maps[best]);
    }
    const left = G.dist(viewMiddle(V), D.at);
    if (left > 2) stuck++;
    const a = viewAnchor(W, D, A), U = a ? mul(W, a.M) : W;
    assert.ok(G.dist(viewMiddle(U), D.at) <= tileOf('2323').reach + 1e-6, `direction ${k}: anchored within the tile`);
  }
  assert.ok(stuck >= 1, `the old walk stood still in ${stuck} of 16 directions`);
});

test('scrolling on and on: 1,500 fast frames in random directions, the view stays on the tile under its middle', () => {
  for (const k of [...OFFERED, ...TYPED]) {
    const { D, A, reach } = tileOf(k), rnd = rng(17 + k.length * 97 + k.charCodeAt(0) * 13);
    let V = G.translate(D.at, G.origin), base = [1, 0, 0, 0, 1, 0, 0, 0, 1], hand = 1, bhand = 1, worst = 0, flips = 0;
    for (let i = 0; i < 1500; i++) {
      // a frame: a step of up to the longest a frame can take, mostly in one direction (a long scroll), sometimes turned
      const th = i < 750 ? 0.7 + 0.3 * rnd() : 7 * rnd(), d = STEP * (0.25 + 0.75 * rnd());
      const W0 = mul(V, base);
      V = G.fix(mul(G.translate(G.origin, G.polar(d, th)), V), hand);
      const W1 = mul(V, base);
      const a = viewAnchor(V, D, A);
      if (a) {
        assert.equal(det(a.M) < 0, a.flip, `${k}: flip agrees with the determinant`);
        V = mul(V, a.M); base = mul(a.Minv, base);
        if (a.flip) { hand = -hand; bhand = -bhand; flips++; }
        // the outline does not move when the view is re-anchored
        const W2 = mul(V, base);
        for (let j = 0; j < 9; j++) assert.ok(Math.abs(W2[j] - W1[j]) <= 1e-6 * Math.max(1, Math.abs(W1[j])), `${k}: outline kept`);
      }
      V = G.fix(V, hand);
      assert.ok(V.every(Number.isFinite), `${k}: a number at frame ${i}`);
      const left = G.dist(viewMiddle(V), D.at);
      worst = Math.max(worst, left);
      assert.ok(left <= reach + 1e-6, `${k}: frame ${i}, the middle of the view is ${left.toFixed(3)} from the tile's middle (reach ${reach.toFixed(3)})`);
      assert.ok(Math.abs(V[8]) < 1e4, `${k}: the view's matrix stays small (${V[8]})`);
      if (base.some((x) => Math.abs(x) > 2e4)) { base = [1, 0, 0, 0, 1, 0, 0, 0, 1]; bhand = 1; }   // as the pane does
      void W0;
    }
    assert.ok(worst > 0, k);
  }
});

test('the anchor on a view already in the tile is nothing, and on nonsense is nothing', () => {
  const { D, A } = tileOf('2323');
  assert.equal(viewAnchor(G.translate(D.at, G.origin), D, A), null);
  assert.equal(viewAnchor([NaN, 0, 0, 0, 1, 0, 0, 0, 1], D, A), null);
  // viewMiddle is V^-1 applied to the middle of the screen
  const V = mul(G.translate(G.origin, G.polar(1.3, 0.4)), G.translate(G.polar(0.7, 2), G.origin)), p = apply(inv(V), [0, 0, 1]), q = viewMiddle(V);
  for (let j = 0; j < 3; j++) assert.ok(Math.abs(p[j] - q[j]) < 1e-9);
});
