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

test('the address says nothing of the chainmail (the page opens with it), and print=commas when the box is unticked', () => {
  // (till 1 Dec 2026 it was the other way round: print=chain where the box was ticked, nothing for the commas)
  const st = twisted('2345', 0.2);
  assert.ok(!toHash(st, { j: 0 }).includes('print'), 'what is not said is the chainmail');
  assert.ok(!toHash(st, { j: 0, chain: true }).includes('print'));
  const h = toHash(st, { j: 0, chain: false });
  assert.match(h, /(^#|&)print=commas(&|$)/);
  assert.equal(fromHash(h).ui.chain, false);
  assert.equal(fromHash(toHash(st, { j: 0 })).ui.chain, true);
  assert.equal(toHash(stateFor('3333'), { chain: true }), '#');
  assert.equal(toHash(stateFor('3333'), { chain: false }), '#print=commas');
  // an older address's own word for it is still read
  assert.equal(fromHash('#print=chain').state.k, '3333');
  assert.equal(fromHash('#print=chain').ui.chain, true);
  assert.equal(fromHash('#print=commas').ui.chain, false);
  assert.equal(fromHash('#').ui.chain, true);
});

test('the look: PQRS weaves\' four cone colours, P blue, Q vermillion, R green, S purple; a ribbon is 5 to 14 px', () => {
  assert.deepEqual(CHAIN_PALETTE.light.cones, ['#0072B2', '#D55E00', '#009E73', '#882E72']);
  assert.equal(CONE_RGB.length, 4);
  for (const c of CONE_RGB) assert.ok(c.length === 3 && c.every((x) => x >= 0 && x <= 1));
  for (const R of [60, 120, 165, 240, 320, 420, 900]) for (const kind of ['H', 'E']) { const w = ribbonPx(R, kind); assert.ok(w >= 4.5 && w <= 14, `${kind} ${R}: ${w}`); }
  // a pane of the page's own size keeps the ribbon it had; over the whole screen it grows with the disc
  assert.ok(Math.abs(ribbonPx(209, 'H') - 7.106) < 1e-3 && ribbonPx(420, 'H') === 14 && ribbonPx(420, 'H') > ribbonPx(260, 'H'));
});

// ---- INTERLINKED (his question of Sun 29 Nov 2026: can the chainmail be interlinked and the twists go on without breaking the chain?) ----
import { LINK } from '../src/chainmail.js';
import { layout } from '../src/flips.js';
import { turnTwist, cardsOf } from '../src/state.js';

/** How often two closed chains of points cross (as the pattern draws them: straight between the points, in the disc or the plane). */
function crossCount(A, B) {
  const flat = (p) => (p.length === 3 && p[2] !== 1 ? [p[0] / (1 + p[2]), p[1] / (1 + p[2])] : [p[0], p[1]]);
  const a = A.map(flat), b = B.map(flat);
  let n = 0;
  for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) {
    const p = a[i], q = a[(i + 1) % a.length], r = b[j], s = b[(j + 1) % b.length];
    const d = (q[0] - p[0]) * (s[1] - r[1]) - (q[1] - p[1]) * (s[0] - r[0]);
    if (Math.abs(d) < 1e-18) continue;
    const t = ((r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0])) / d, u = ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / d;
    if (t >= 0 && t < 1 && u >= 0 && u < 1) n++;
  }
  return n;
}

test('what cannot be: across the loop that is twisted two cone points slide a whole period apart every turn, further than any collar reaches', () => {
  for (const sig of ['3333', '2345', '2222']) {
    const st = stateFor(sig), C = chainmailOf(st, { link: true }), d = distOf(C), reach = Math.max(...C.cones.map((c) => c.reach));
    // the copy of the far pair's first cone point that stands by the near pair's first at Twist 0, followed for three turns
    const apart = [0, 1, 2, 3].map((turns) => { const K = layout({ ...st, tw: turns, tri: undefined }); return d(K.X(0), K.Y(0)); });
    for (let n = 1; n < apart.length; n++) assert.ok(apart[n] > apart[n - 1] + 0.5 * (sig === '2222' ? 2 * st.L : st.L), `${sig}: after ${n} turns they are ${apart[n]} apart (${apart[n - 1]} before)`);
    assert.ok(apart[0] < 2 * reach, `${sig}: at Twist 0 their collars could meet (${apart[0]} apart, a collar reaches ${reach})`);
    assert.ok(apart[2] > 2 * reach, `${sig}: two turns on they cannot (${apart[2]} apart)`);
    // and the same picture after every turn: the two states are the same orbifold
    const once = turnTwist(st, 1 - 1e-13);
    cardsOf(once).forEach((c, i) => assert.ok(Math.abs(c.L - cardsOf(st)[i].L) < 1e-7));
  }
});

test('what can: the two collars of each pillow of the cut are linked, and stay so all the way round the Twist', () => {
  for (const sig of ['3333', '2345', '2223', '2222', '4444']) {
    let st = stateFor(sig);
    const first = chainmailOf(st, { link: true }).link.pairs.map((p) => `${p.x}${p.y}`);
    for (let i = 0; i < 24; i++) {
      st = turnTwist(st, 1 / 24);
      const C = chainmailOf(st, { link: true });
      assert.deepEqual(C.link.pairs.map((p) => `${p.x}${p.y}`), first, 'the same two pairs');
      // the cut's pillows: slots 0, 1 and 2, 3; the pillow of P on top (last)
      const want = [[st.perm[0], st.perm[1]], [st.perm[2], st.perm[3]]].map((pr) => pr.slice().sort()).sort((a, b) => (a[0] === 0 ? 1 : 0) - (b[0] === 0 ? 1 : 0));
      assert.deepEqual(C.link.pairs.map((p) => [p.x, p.y]), want);
      assert.equal(C.link.pairs[1].x, 0, 'the pillow of P is the upper layer');
      for (const pr of C.link.pairs) {
        assert.ok(pr.free && pr.ok, `${sig} at Twist ${st.tw}: ${'PQRS'[pr.x]} and ${'PQRS'[pr.y]} are linked`);
        const X = C.cones[pr.x], Y = C.cones[pr.y];
        assert.equal(crossCount(X.fine, Y.fine), 2, `${sig} at Twist ${st.tw}: the two collars cross twice`);
        assert.equal(Y.over.length, Y.order, 'one piece over each mate');
        assert.equal(X.over.length, 0);
        for (const piece of Y.over) {
          assert.ok(piece.edge.length >= 3 && piece.body.length >= piece.edge.length);
          for (const p of [...piece.edge, ...piece.body]) assert.ok(p.every(Number.isFinite));
        }
        // larger rings: toward its mate a collar reaches LINK of the half distance, past the middle of the seal
        const d = distOf(C), seal = d(X.centre, Y.centre);
        assert.ok(X.reach > 0.55 * seal && Y.reach > 0.55 * seal && X.reach < 0.95 * seal, `${sig}: a collar reaches ${X.reach} of a seal of ${seal}`);
        assert.ok(LINK > 1.2);
      }
      // two collars of one colour never touch: a collar's own copies round its mate
      for (const c of C.cones) {
        const copies = C.copies(c.centre, 2.2 * c.reach + 0.2).filter((cp) => cp.f === c.f).map((cp) => c.fine.map((p) => app(cp.M, p)));
        const d = distOf(C), others = copies.filter((ring) => d(app([1, 0, 0, 0, 1, 0, 0, 0, 1], ring[0]), c.fine[0]) > 1e-6);
        for (const ring of others) assert.equal(crossCount(c.fine, ring), 0, `${sig} at Twist ${st.tw}: two collars of ${'PQRS'[c.f]} touch`);
      }
    }
  }
});

test('whether a pillow can be linked depends on the Length alone, never on the Twist; where it cannot, its collars are the plain ones', () => {
  for (const sig of ['3333', '2345', '2222']) {
    const base = stateFor(sig), [lo, hi] = cardsOf(base)[0].lRange;
    let sawFree = false, sawNot = false;
    for (const share of [0.05, 0.3, 0.5, 0.75, 1]) {
      let st = withNumbers(base, { L: lo + share * (hi - lo) }, { lRange: [lo, hi] }), first = null;
      for (let i = 0; i < 12; i++) {
        st = turnTwist(st, 1 / 12);
        const C = chainmailOf(st, { link: true }), free = C.link.pairs.map((p) => p.free).join();
        if (first === null) first = free;
        assert.equal(free, first, `${sig} at Length ${st.L}: the answer is the same at Twist ${st.tw}`);
        const plain = chainmailOf(st);
        for (const pr of C.link.pairs) {
          if (pr.free) { sawFree = true; assert.ok(pr.ok, `${sig} L ${st.L} tw ${st.tw}: free, so linked`); continue; }
          sawNot = true;
          assert.ok(!pr.ok);
          for (const f of [pr.x, pr.y]) {
            assert.equal(C.cones[f].over.length, 0);
            C.cones[f].ring.forEach((p, i) => p.forEach((v, k) => assert.ok(Math.abs(v - plain.cones[f].ring[i][k]) < 1e-9, `${sig}: the plain collar of ${'PQRS'[f]}`)));
          }
        }
      }
    }
    assert.ok(sawFree && sawNot, `${sig}: linked at its short Lengths, not at its longest`);
  }
});

test('interlinked on the solid: pillow by pillow, its two rings and then the piece of one that lies over the other; and in the address', () => {
  const sm = createSurfaceModel({ levels: 3 }).set(twisted('3333', 0.16)), f = sm.frame(0, 0, { chain: true, link: true });
  assert.deepEqual(f.linked.map((p) => [p.x, p.y, p.ok]), [[2, 3, true], [0, 1, true]]);
  assert.deepEqual(f.curves.map((c) => `${c.id}${c.feature}${c.piece ? '+' : ''}`), [
    'ring-edge3', 'ring3', 'ring-edge2', 'ring2', 'ring-edge3+', 'ring3+',
    'ring-edge1', 'ring1', 'ring-edge0', 'ring0', 'ring-edge1+', 'ring1+',
  ]);
  for (const c of f.curves) { assert.equal(c.closed, !c.piece); assert.ok(c.points.length >= 9 && Array.from(c.points).every(Number.isFinite)); }
  assert.equal(sm.frame(0, 0, { chain: true }).linked, null);
  assert.ok(!sm.frame().linked);
  const st = twisted('2345', 0.2), h = toHash(st, { j: 0, chain: true, link: true });
  assert.match(h, /(^#|&)print=linked$/);
  assert.deepEqual([fromHash(h).ui.chain, fromHash(h).ui.link], [true, true]);
  assert.ok(!fromHash(toHash(st, { j: 0, chain: true })).ui.link);
  assert.match(toHash(st, { j: 0, chain: false, link: true }), /(^#|&)print=commas(&|$)/, 'no chainmail, nothing to link');
  assert.equal(fromHash(toHash(st, { j: 0, chain: false, link: true })).ui.link, false);
  assert.match(toHash(st, { j: 0, link: true }), /(^#|&)print=linked(&|$)/, 'the chainmail is what is not said: its links are');
});

test('interlinked: a piece ends where only its own collar is seen, never on another collar of its mate\'s name', () => {
  // his report (Sun 29 Nov 2026), of the first address below: "You can see blue and mauve links intersecting each
  // other": a piece of S's collar, laid over its mate R's, ran on until it lay on the next R's collar, and was cut there
  const states = [fromHash('#k=2223&m=0132&l=1.925&tw=0.29').state, twisted('3333', 0.15), twisted('2345', 0.3), twisted('4444', -0.2), twisted('2222', 0.15), twisted('2223', 0.4375, 1.975)];
  let pieces = 0, clean = 0;
  for (const st of states) {
    const C = chainmailOf(st, { link: true }), d = distOf(C), flat = C.kind === 'E';
    const mid = (a, b) => (flat ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 1] : (() => { const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, z = (a[2] + b[2]) / 2, k = 1 / Math.sqrt(z * z - x * x - y * y); return [x * k, y * k, z * k]; })());
    /** How far a point is from a closed chain (its points and the middles of its steps). */
    const off = (p, ring) => { let best = Infinity; for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; best = Math.min(best, d(p, a), d(p, mid(a, b))); } return best; };
    for (const pr of C.link.pairs) {
      if (!pr.ok) continue;
      const y = C.cones[pr.y], x = C.cones[pr.x];
      assert.equal(y.over.length, y.order, 'a piece for each mate round the cone point');
      // every collar of the mate's name near this cone point
      const rings = C.copies(y.centre, y.reach + x.reach + 0.4).filter((cp) => cp.f === pr.x).map((cp) => ({ centre: app(cp.M, x.centre), ring: x.fine.map((p) => app(cp.M, p)) }));
      for (const piece of y.over) {
        pieces++;
        const mate = rings.find((r) => d(r.centre, piece.centre) < 1e-6);
        assert.ok(mate, 'the piece knows its mate');
        // the band is a stretch of that mate's collar, round the crossing
        for (const p of piece.band) assert.ok(off(p, mate.ring) < 0.04, 'the band lies on the mate\'s collar');
        for (const chain of [piece.edge, piece.body, piece.full]) { assert.ok(chain.length >= 3); for (const p of chain) assert.ok(off(p, y.fine) < 0.04, 'a piece is a stretch of its own collar'); }
        // forward (the last point: away from the lens the two collars make) the piece as it is laid down ends clear of
        // every other collar of the mate's name: it used to end ON the next one. (Where the next one stands so near
        // that no clear place is left, clean: false, it ends between the two: not on it, but nearer.)
        const end = piece.body[piece.body.length - 1];
        for (const r of rings) if (r !== mate) assert.ok(off(end, r.ring) > (pr.clean[0] ? 0.08 : 0.045), `${st.k}: a piece ends ${off(end, r.ring).toFixed(3)} from another collar of its mate's name`);
        if (pr.clean[0]) { clean++; assert.ok(off(end, mate.ring) > 0.1, 'and, where there is room, clear of its mate\'s too'); }
        // the piece that is painted only on the mate's ribbon is at least as long, both ways
        assert.ok(piece.full.length >= piece.body.length - 1);
        const far = piece.full[piece.full.length - 1];
        if (pr.walked[0].covered > 0) assert.ok(off(far, mate.ring) > 0.1, 'full: past the mate\'s ribbon');
      }
    }
  }
  assert.ok(pieces >= 24 && clean >= 0.5 * pieces, `${clean} of ${pieces} pieces end in the clear`);
});
