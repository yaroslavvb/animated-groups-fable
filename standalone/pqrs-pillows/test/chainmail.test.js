// chainmail.test.js — the Voronoi chainmail (src/chainmail.js): the collars are the cone points' Voronoi cells, pushed
// out; they belong to the orbifold and not to the cut; the solid and the address carry them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chainmailOf, OVERLAP, OWN, FINE } from '../src/chainmail.js';
import { CHAIN_PALETTE, CONE_RGB, ribbonPx } from '../src/chainmail-layer.js';
import { createSurfaceModel } from '../src/surface-model.js';
import { PRESETS, CARD_KEYS, stateFor, withNumbers, activate, toHash, fromHash } from '../src/state.js';

const app = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
// (sinh^2(d / 2) from the difference of the two points: near 0 the arcosh of their product is only good to 1e-8)
const distH = (a, b) => 2 * Math.asinh(Math.sqrt(Math.max(0, (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 - (a[2] - b[2]) ** 2) / 4));
const distE = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const distOf = (C) => (C.kind === 'H' ? distH : distE);
const twisted = (sig, tw, L = null) => { let st = withNumbers(stateFor(sig), { tw }); if (L) st = withNumbers(st, { L }); return st; };
/** Every copy of every cone point within r of a place, as points: [{ f, p }]. */
const sites = (C, focus, r) => C.copies(focus, r).map((cp) => ({ f: cp.f, p: app(cp.M, C.cones[cp.f].centre) }));

test('four collars: one a cone point, closed, the same under its cone point\'s own turn, every near cone point looked at', () => {
  for (const sig of [...PRESETS, '2346', '2229']) for (const tw of [0, 0.17, -0.31]) {
    const st = twisted(sig, tw), C = chainmailOf(st), d = distOf(C);
    assert.equal(C.kind, sig === '2222' ? 'E' : 'H');
    assert.equal(C.cones.length, 4);
    C.cones.forEach((c, f) => {
      assert.equal(c.f, f);
      assert.equal(st.perm[c.slot], f, 'the slot holds that feature');
      assert.equal(c.order, st.orders[c.slot]);
      assert.equal(c.ring.length, c.order * c.m, `${sig}: ${c.ring.length} points`);
      assert.equal(c.fine.length, FINE * c.ring.length);
      assert.ok(c.exact, `${sig} tw ${tw}: every cone point that could cut ${'PQRS'[f]}'s collar was looked at`);
      assert.ok(c.cell.length >= 3 && c.reach > 0);
      for (const p of [...c.ring, ...c.fine, ...c.cell]) assert.ok(p.every(Number.isFinite));
      const N = c.ring.length;
      for (let i = 0; i < N; i++) {
        assert.ok(Math.abs(d(c.centre, c.ring[i]) - d(c.centre, c.ring[(i + c.m) % N])) < 1e-9, 'the turn carries point i to point i + m');
        assert.ok(d(c.ring[i], c.fine[FINE * i]) < 1e-9, 'the fine ring passes through the ring\'s points');
      }
      // a ring, not a spike: no point at the centre, none farther than the reach
      for (const p of c.ring) assert.ok(d(c.centre, p) > 0.05 * c.reach && d(c.centre, p) <= c.reach + 1e-9);
    });
  }
});

test('the cell is the Voronoi cell: a corner is as far from its cone point as from two others, and no cone point is nearer', () => {
  for (const sig of ['3333', '2345', '2223', '2222']) for (const tw of [0.13, -0.27]) {
    const st = twisted(sig, tw), C = chainmailOf(st), d = distOf(C);
    for (const c of C.cones) {
      const all = sites(C, c.centre, 2.6 * c.reach + 0.5), others = all.filter((s) => d(s.p, c.centre) > 1e-7);
      assert.ok(others.length >= 3);
      // (on the hyperbolic plane a side is handed over in six pieces: every sixth point is a corner)
      const corners = C.kind === 'H' ? c.cell.filter((_, i) => i % 6 === 0) : c.cell;
      for (const v of corners) {
        const own = d(v, c.centre), ds = others.map((s) => d(s.p, v)).sort((a, b) => a - b);
        assert.ok(ds[0] > own - 1e-6, `${sig}: no cone point is nearer a corner than its own (${ds[0]} against ${own})`);
        assert.ok(Math.abs(ds[1] - own) < 1e-6, `${sig}: two others are as far (${ds[0]}, ${ds[1]} against ${own})`);
      }
      // every point of the collar: within OVERLAP of the half way to a cone point of another name, within OWN to its own
      for (const p of c.ring) for (const s of others) {
        const half = d(c.centre, s.p) / 2, along = project(C.kind, c.centre, s.p, p);
        assert.ok(along <= (s.f === c.f ? OWN : OVERLAP) * half + 1e-6, `${sig}: a collar stays within its share of the way to a neighbour`);
      }
    }
  }
});
/** How far p lies along the way from c toward s: the distance from c of p's foot on that line. */
function project(kind, c, s, p) {
  if (kind === 'E') { const l = Math.hypot(s[0] - c[0], s[1] - c[1]); return ((p[0] - c[0]) * (s[0] - c[0]) + (p[1] - c[1]) * (s[1] - c[1])) / l; }
  // the foot of p on the line c s: with q = <p, c>, r = <p, s>, D = <c, s> (Minkowski, positive), tanh t = (r - q cosh? ...)
  // p's foot at distance t from c along the line: tanh(t) = (r / q - cosh(d)) / sinh(d), from the line c cosh t + e sinh t
  const q = p[2] * c[2] - p[0] * c[0] - p[1] * c[1], r = p[2] * s[2] - p[0] * s[0] - p[1] * s[1], D = s[2] * c[2] - s[0] * c[0] - s[1] * c[1];
  const dd = Math.acosh(Math.max(1, D));
  // <p, e> with e the unit direction at c toward s: s = c cosh d + e sinh d, so <p, e> = (r - q cosh d) / sinh d (as positive forms: -<p, e>_M)
  const pe = (q * Math.cosh(dd) - r) / Math.sinh(dd);
  return Math.atanh(pe / q);
}

test('the chainmail belongs to the orbifold, not to the cut: another partition made the cut, the same cells', () => {
  for (const sig of ['3333', '2345', '2223', '2222']) {
    const st = twisted(sig, 0.19), C = chainmailOf(st), d = distOf(C);
    const shape = (X, f) => { const dx = distOf(X), c = X.cones[f]; return (X.kind === 'H' ? c.cell.filter((_, i) => i % 6 === 0) : c.cell).map((v) => dx(v, c.centre)).sort((a, b) => a - b); };
    for (const key of CARD_KEYS) {
      const r = activate(st, key);
      if (!r.changed) continue;
      const C2 = chainmailOf(r.state);
      for (let f = 0; f < 4; f++) {
        const a = shape(C, f), b = shape(C2, f);
        assert.equal(a.length, b.length, `${sig} ${key}: ${'PQRS'[f]}'s cell has as many corners`);
        a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < 1e-6, `${sig} ${key}: corner ${i} of ${'PQRS'[f]}'s cell is as far from it (${x}, ${b[i]})`));
        assert.ok(Math.abs(C.cones[f].reach - C2.cones[f].reach) < 0.02 * C.cones[f].reach, 'and its collar reaches as far');
      }
    }
    assert.ok(d(C.cones[0].centre, C.cones[1].centre) > 0);
  }
});

test('the copies: every copy of every cone point near a place, once', () => {
  for (const sig of ['3333', '2223', '2222']) {
    const st = twisted(sig, 0.11), C = chainmailOf(st), d = distOf(C), focus = C.cones[2].centre, r = sig === '2222' ? 4 : 4.2;
    const all = sites(C, focus, r).filter((s) => d(s.p, focus) <= r);
    assert.ok(all.length > 30, `${sig}: ${all.length} copies`);
    let least = Infinity;
    for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) if (all[i].f === all[j].f) least = Math.min(least, d(all[i].p, all[j].p));
    assert.ok(least > 1e-3, `${sig}: no copy twice (two of one name ${least} apart)`);
    // every cone point within reach of a copy's collar is in the list: the nearest other site to a copy near the middle is a real neighbour
    const nearMiddle = all.filter((s) => d(s.p, focus) < 1);
    for (const s of nearMiddle) {
      const reach = C.cones[s.f].reach, nb = all.filter((t) => t !== s && d(t.p, s.p) < 2.4 * reach);
      assert.ok(nb.length >= 3, `${sig}: a copy near the middle has its neighbours in the list`);
    }
    // asked again from nearby, the list is the same one
    if (C.kind === 'H') assert.equal(C.copies(focus, r), C.copies(focus, r));
  }
});

test('2222 at its opening state: the cells are the unit squares, the collars their rounded rims', () => {
  const C = chainmailOf(stateFor('2222'));
  for (const c of C.cones) {
    assert.equal(c.order, 2);
    assert.equal(c.cell.length, 4);
    for (const v of c.cell) assert.ok(Math.abs(distE(v, c.centre) - Math.SQRT1_2) < 1e-9);
    const N = c.ring.length;
    for (let i = 0; i < N; i++) {
      const a = c.ring[i], b = c.ring[(i + c.m) % N];
      assert.ok(Math.abs(a[0] + b[0] - 2 * c.centre[0]) < 1e-12 && Math.abs(a[1] + b[1] - 2 * c.centre[1]) < 1e-12, 'a half turn about the cone point');
    }
    // pushed out by OVERLAP toward the four neighbours of other names: the collar reaches past the cell's sides
    const far = Math.max(...c.ring.map((p) => Math.max(Math.abs(p[0] - c.centre[0]), Math.abs(p[1] - c.centre[1]))));
    assert.ok(far > 0.5 && far <= 0.5 * OVERLAP + 1e-9, `the collar reaches ${far} toward a neighbour`);
  }
});

test('on the solid: with { chain } a frame carries four rings (an edge and a colour each, S first, P last) in place of the partitions\' lines', () => {
  for (const sig of ['3333', '2345', '2222']) {
    const sm = createSurfaceModel({ levels: 3 }).set(twisted(sig, 0.16)), plain = sm.frame(), f = sm.frame(0, 0, { chain: true });
    assert.equal(f.chain, true);
    assert.ok(!plain.chain);
    assert.ok(plain.curves.every((c) => c.id === 'seal' || c.id === 'loop'), 'without the box: the partitions\' lines, as before');
    assert.deepEqual(f.curves.map((c) => `${c.id}${c.feature}`), ['ring-edge3', 'ring3', 'ring-edge2', 'ring2', 'ring-edge1', 'ring1', 'ring-edge0', 'ring0']);
    assert.equal(f.positions, plain.positions, 'the solid itself is the same');
    const size = Math.max(...Array.from(f.positions).map(Math.abs));
    for (const c of f.curves) {
      assert.equal(c.closed, true);
      const n = c.points.length / 3;
      assert.ok(n >= 12 && Array.from(c.points).every(Number.isFinite));
      // a closed ring: the gap from the last point to the first is a step like the others
      let longest = 0;
      for (let i = 1; i < n; i++) longest = Math.max(longest, Math.hypot(c.points[3 * i] - c.points[3 * i - 3], c.points[3 * i + 1] - c.points[3 * i - 2], c.points[3 * i + 2] - c.points[3 * i - 1]));
      const gap = Math.hypot(c.points[0] - c.points[3 * n - 3], c.points[1] - c.points[3 * n - 2], c.points[2] - c.points[3 * n - 1]);
      assert.ok(gap <= 2.5 * longest + 1e-9 && gap > 0, `${sig}: the ring closes (${gap} against steps up to ${longest})`);
      assert.ok(longest < 0.5 * size, 'no step jumps across the solid');
    }
    // the journey: the loop it parts along is drawn as always; the rings fade out in the first quarter
    const early = sm.frame(0.1, 1, { chain: true }), late = sm.frame(1.2, 1, { chain: true });
    assert.ok(early.curves.some((c) => c.id === 'ring' && c.fade > 0 && c.fade < 1));
    assert.ok(early.curves.some((c) => c.id === 'seal' && c.part === 1));
    assert.ok(late.curves.every((c) => c.id !== 'ring' && c.id !== 'ring-edge'));
    assert.ok(late.curves.every((c) => c.part === 1), 'under way, only the journey\'s own partition is drawn');
  }
});

test('the address says print=chain when the box is ticked, and nothing otherwise', () => {
  const st = twisted('2345', 0.2);
  assert.ok(!toHash(st, { j: 0 }).includes('print'));
  const h = toHash(st, { j: 0, chain: true });
  assert.match(h, /(^#|&)print=chain$/);
  assert.equal(fromHash(h).ui.chain, true);
  assert.ok(!fromHash(toHash(st, { j: 0 })).ui.chain);
  assert.equal(toHash(stateFor('3333'), { chain: true }), '#print=chain');
  assert.equal(fromHash('#print=chain').state.k, '3333');
  assert.ok(!fromHash('#print=commas').ui.chain);
});

test('the look: PQRS weaves\' four cone colours, P blue, Q vermillion, R green, S purple; a ribbon is 5 to 9 px', () => {
  assert.deepEqual(CHAIN_PALETTE.light.cones, ['#0072B2', '#D55E00', '#009E73', '#882E72']);
  assert.equal(CONE_RGB.length, 4);
  for (const c of CONE_RGB) assert.ok(c.length === 3 && c.every((x) => x >= 0 && x <= 1));
  for (const R of [120, 165, 240, 320]) for (const kind of ['H', 'E']) { const w = ribbonPx(R, kind); assert.ok(w >= 4.5 && w <= 9, `${kind} ${R}: ${w}`); }
});
