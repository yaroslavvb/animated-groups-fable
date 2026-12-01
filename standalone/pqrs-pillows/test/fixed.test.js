// fixed.test.js — the "fix" box: the chainmail held still on the round sphere while a Twist goes on (src/fixed.js),
// and the way back from the sphere to the pattern it stands on (src/spherelift.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixedChain, liftChain } from '../src/fixed.js';
import { createLift } from '../src/spherelift.js';
import { smoothOf } from '../src/smooth.js';
import { chainmailOf } from '../src/chainmail.js';
import { createSurfaceModel } from '../src/surface-model.js';
import { stateFor, withNumbers, cardsOf, toHash, fromHash } from '../src/state.js';

const twisted = (sig, tw, L = null) => { let st = withNumbers(stateFor(sig), { tw }); if (L) st = withNumbers(st, { L }); return st; };
const cut = (st) => cardsOf(st).find((c) => c.active);
const dH = (a, b) => 2 * Math.asinh(Math.sqrt(Math.max(0, (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 - (a[2] - b[2]) ** 2) / 4));
const dE = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const distOf = (kind) => (kind === 'H' ? dH : dE);
const lengthOf = (path, d) => { let s = 0; for (let i = 1; i < path.length; i++) s += d(path[i], path[i - 1]); return s; };

test('from the sphere back to the pattern: a loop laid on the sphere is followed as one straight piece, as long as it is', () => {
  for (const sig of ['3333', '2345', '2222', '2223', '4444']) for (const tw of [0.07, -0.33]) {
    const st = twisted(sig, tw), M = smoothOf(st, cut(st)), L = createLift(M.mesh(), M.kind, M.jumps), d = distOf(M.kind);
    for (const card of cardsOf(st)) {
      if (card.onTree || !card.seg) continue;
      // every partition's own loop: a closed line of the orbifold, one turn of it laid on the sphere
      const pts = M.trace(card.seg[0], card.seg[1], 64), path = L.path(pts), n = path.length;
      assert.equal(n, pts.length / 3);
      const whole = d(card.seg[0], card.seg[1]);
      let longest = 0, back = 0;
      for (let i = 0; i < n; i++) {
        if (i) longest = Math.max(longest, d(path[i], path[i - 1]));
        const p = M.place(path[i]);
        assert.ok(p, 'the point of the pattern is on the sphere');
        back = Math.max(back, Math.hypot(p[0] - pts[3 * i], p[1] - pts[3 * i + 1], p[2] - pts[3 * i + 2]));
      }
      // (to the mesh's own fineness: a point is read off a flat triangle of it, and laid by the grid's curved square)
      assert.ok(back < 1.2e-2, `${sig} tw ${tw} ${card.key}: every point lies where it came from (${back})`);
      assert.ok(longest < 0.25, `${sig} tw ${tw} ${card.key}: the path is in one piece (a step of ${longest})`);
      // a geodesic stays one: from its first point to its last it is as long as the loop, and no longer along the way
      assert.ok(Math.abs(d(path[0], path[n - 1]) - whole) < 0.02 * whole + 5e-3, `${sig} tw ${tw} ${card.key}: end to end ${d(path[0], path[n - 1])} for a loop of ${whole}`);
      assert.ok(Math.abs(lengthOf(path, d) - whole) < 0.02 * whole + 5e-3, `${sig}: ${lengthOf(path, d)} along it`);
    }
  }
});

test('the chain that is held: the state\'s own collars, laid on the unit sphere in the order they are drawn', () => {
  for (const sig of ['3333', '2345', '2222']) {
    const st = twisted(sig, 0.16), plain = fixedChain(st, cut(st)), linked = fixedChain(st, cut(st), { link: true });
    assert.deepEqual(plain.curves.map((c) => `${c.kind}${c.f}`), ['ring3', 'ring2', 'ring1', 'ring0'], 'S first, P last');
    assert.deepEqual(linked.curves.map((c) => `${c.kind}${c.f}`), ['ring3', 'ring2', 'piece3', 'ring1', 'ring0', 'piece1'], 'pillow by pillow, its two rings and the piece of one over the other');
    assert.notEqual(plain.key, linked.key);
    for (const c of [...plain.curves, ...linked.curves]) {
      const n = c.pts.length / 3;
      assert.ok(n >= 6);
      for (let i = 0; i < n; i++) assert.ok(Math.abs(Math.hypot(c.pts[3 * i], c.pts[3 * i + 1], c.pts[3 * i + 2]) - 1) < 1e-6, 'on the unit sphere');
      if (c.kind === 'ring') assert.ok(Math.hypot(c.pts[0] - c.pts[3 * n - 3], c.pts[1] - c.pts[3 * n - 2], c.pts[2] - c.pts[3 * n - 1]) < 1e-9, 'a ring ends where it began');
      else assert.ok(c.edge && c.edge.length >= 6 && c.edge.length <= c.pts.length, 'a piece has its dark edge\'s stretch, no longer than its colour\'s');
    }
  }
});

test('unmoved, the held chain is the state\'s own chainmail in the pattern: each ring one turn of its collar', () => {
  for (const sig of ['3333', '2345', '2222', '2223']) {
    const st = twisted(sig, 0.16), held = fixedChain(st, cut(st)), paths = liftChain(held, st, cut(st), null, { whole: true }), C = chainmailOf(st), d = distOf(C.kind);
    assert.equal(paths.length, 4);
    for (const c of paths) {
      const cone = C.cones[c.f], turn = cone.fine.length / cone.order, collar = cone.fine.slice(0, turn + 1);
      // as long as one turn of the collar, and from its first point to its last as far as the collar's turn carries a point
      assert.ok(Math.abs(lengthOf(c.path, d) - lengthOf(collar, d)) < 0.02 * lengthOf(collar, d), `${sig} ${'PQRS'[c.f]}: ${lengthOf(c.path, d)} for ${lengthOf(collar, d)}`);
      assert.ok(Math.abs(d(c.path[0], c.path[c.path.length - 1]) - d(collar[0], collar[turn])) < 0.02, `${sig} ${'PQRS'[c.f]}: its ends stand as the collar's turn has them`);
      // and every point of it is as far from some copy of the cone point as the collar is: it IS a copy of the collar
      const centre = C.copies(c.path[0], cone.reach + 0.3).filter((cp) => cp.f === c.f).map((cp) => [cp.M[0] * cone.centre[0] + cp.M[1] * cone.centre[1] + cp.M[2] * cone.centre[2], cp.M[3] * cone.centre[0] + cp.M[4] * cone.centre[1] + cp.M[5] * cone.centre[2], cp.M[6] * cone.centre[0] + cp.M[7] * cone.centre[1] + cp.M[8] * cone.centre[2]])
        .sort((a, b) => Math.abs(d(a, c.path[0]) - d(cone.centre, collar[0])) - Math.abs(d(b, c.path[0]) - d(cone.centre, collar[0])))[0];
      assert.ok(centre, 'a copy of its cone point is near');
      let worst = 0;
      for (let i = 0; i < c.path.length; i += 5) { let best = Infinity; for (const q of collar) best = Math.min(best, Math.abs(d(c.path[i], centre) - d(q, cone.centre))); worst = Math.max(worst, best); }
      assert.ok(worst < 0.02, `${sig} ${'PQRS'[c.f]}: the path keeps the collar's distances from its cone point (${worst})`);
    }
  }
});

test('held still while the Twist goes on: the same curves of the sphere, another pattern; a whole turn brings it back', () => {
  for (const sig of ['3333', '2345', '2222']) {
    const st0 = twisted(sig, 0.1), held = fixedChain(st0, cut(st0), { link: true }), d = distOf(sig === '2222' ? 'E' : 'H'), memo = {};
    const at = (tw) => { const st = twisted(sig, tw); return { st, paths: liftChain(held, st, cut(st), memo, { whole: true }), M: smoothOf(st, cut(st)) }; };
    const home = at(0.1), moved = at(0.31);
    assert.equal(moved.paths.length, held.curves.length);
    moved.paths.forEach((c, i) => {
      const pts = held.curves[i].pts;
      assert.equal(c.path.length, pts.length / 3);
      assert.equal(c.kind, held.curves[i].kind);
      if (c.kind === 'piece') assert.ok(c.edge && c.edge.length === held.curves[i].edge.length / 3);
      // every point is a point of the present pattern that lies on the sphere where the curve is
      let back = 0, longest = 0;
      for (let k = 0; k < c.path.length; k++) {
        const p = moved.M.place(c.path[k]);
        back = Math.max(back, Math.hypot(p[0] - pts[3 * k], p[1] - pts[3 * k + 1], p[2] - pts[3 * k + 2]));
        if (k) longest = Math.max(longest, d(c.path[k], c.path[k - 1]));
      }
      assert.ok(back < 1.2e-2 && longest < 0.4, `${sig} curve ${i}: on the sphere within ${back}, in one piece (${longest})`);
    });
    // the upper cap has turned under the curves: a ring that crosses into it is another curve of the pattern now
    const changed = moved.paths.filter((c, i) => Math.abs(lengthOf(c.path, d) - lengthOf(home.paths[i].path, d)) > 0.02).length;
    assert.ok(changed >= 2, `${sig}: ${changed} of the curves are other curves of the pattern`);
  }
});

test('the surface model: with { fixed } the sphere keeps the held curves, point for point, while its cone points turn', () => {
  const st0 = twisted('3333', 0.1), held = fixedChain(st0, cut(st0));
  const sm = createSurfaceModel({ levels: 3 }).set(st0), f0 = sm.frame(0, 0, { smooth: true, chain: true, fixed: held }), free0 = sm.frame(0, 0, { smooth: true, chain: true });
  assert.equal(f0.fixed, true);
  assert.ok(!free0.fixed);
  const rings = (fr) => fr.curves.filter((c) => c.id === 'ring' || c.id === 'ring-edge');
  assert.deepEqual(rings(f0).map((c) => `${c.id}${c.feature}`), ['ring-edge3', 'ring3', 'ring-edge2', 'ring2', 'ring-edge1', 'ring1', 'ring-edge0', 'ring0']);
  // (fixed at the state shown: the same rings as the state's own, to the laying's precision)
  rings(f0).forEach((c, i) => { const own = rings(free0)[i].points; assert.ok(Math.abs(c.points.length - own.length) <= 3); for (let k = 0; k < 9; k++) assert.ok(Math.abs(c.points[k] - own[k]) < 1e-3 * f0.frame.radius); });
  const before = rings(f0).map((c) => Array.from(c.points)), marks0 = f0.marks.map((m) => m.p.slice());
  sm.update(twisted('3333', 0.27));
  const f1 = sm.frame(0, 0, { smooth: true, chain: true, fixed: held }), free1 = sm.frame(0, 0, { smooth: true, chain: true });
  assert.deepEqual(rings(f1).map((c) => Array.from(c.points)), before, 'not one point of the held chain has moved');
  assert.notDeepEqual(Array.from(rings(free1)[1].points.slice(0, 9)), Array.from(rings(free0)[1].points.slice(0, 9)), 'while the state\'s own rings have');
  // the cone points: the cut's first pair where it was, the other pair turned
  const moved = f1.marks.map((m, i) => Math.hypot(m.p[0] - marks0[i][0], m.p[1] - marks0[i][1], m.p[2] - marks0[i][2]) / f1.frame.radius);
  assert.ok(moved[0] < 1e-9 && moved[1] < 1e-9 && moved[2] > 0.3 && moved[3] > 0.3, `P, Q stay and R, S turn (${moved.map((x) => x.toFixed(3))})`);
  // no sphere, or no chainmail: nothing is held
  assert.ok(!sm.frame(0, 0, { chain: true, fixed: held }).fixed && !sm.frame(0, 0, { smooth: true, fixed: held }).fixed);
});

test('every motion of the pattern near a place: the tiles the held chain is drawn by', () => {
  for (const sig of ['3333', '2345', '2222']) {
    const st = twisted(sig, 0.16), C = chainmailOf(st), tiles = C.tiles(C.cones[0].centre, 2.5);
    assert.ok(tiles.length >= 12, `${sig}: ${tiles.length} motions`);
    const keys = new Set(tiles.map((M) => M.map((x) => x.toFixed(6)).join(',')));
    assert.equal(keys.size, tiles.length, 'each once');
    for (const M of tiles) {
      assert.equal(M.length, 9);
      const det = M[0] * (M[4] * M[8] - M[5] * M[7]) - M[1] * (M[3] * M[8] - M[5] * M[6]) + M[2] * (M[3] * M[7] - M[4] * M[6]);
      assert.ok(Math.abs(det - 1) < 1e-6, 'a motion, the right way round');
    }
    // each carries the chainmail onto itself: a cone point goes to a cone point of its name
    const sites = C.copies(C.cones[0].centre, 6).filter((cp) => cp.f === 2).map((cp) => [0, 1, 2].map((r) => cp.M[3 * r] * C.cones[2].centre[0] + cp.M[3 * r + 1] * C.cones[2].centre[1] + cp.M[3 * r + 2] * C.cones[2].centre[2]));
    const d = distOf(C.kind);
    for (const M of tiles.slice(0, 12)) {
      const p = [0, 1, 2].map((r) => M[3 * r] * C.cones[2].centre[0] + M[3 * r + 1] * C.cones[2].centre[1] + M[3 * r + 2] * C.cones[2].centre[2]);
      if (d(p, C.cones[0].centre) > 4.5) continue;
      assert.ok(Math.min(...sites.map((q) => d(p, q))) < 1e-6, `${sig}: R goes to a copy of R`);
    }
  }
});

test('a held curve, sheet by sheet: the pieces that are drawn are the one unbroken path, cut at the seams, each near the middle', () => {
  for (const [sig, tw0, tw1, link] of [['3333', 0.05, 0.4, false], ['2345', 0.1, -0.3, false], ['2223', 0.05, 0.3, false], ['2222', 0.05, 0.3, false], ['3333', 0.1, 0.33, true]]) {
    const st0 = twisted(sig, tw0), held = fixedChain(st0, cut(st0), { link }), st = twisted(sig, tw1), d = distOf(chainmailOf(st).kind);
    let seams = 0;
    for (const c of liftChain(held, st, cut(st), null, { whole: true })) {
      for (const [runs, path] of c.edge ? [[c.pieces, c.path], [c.edges, c.edge]] : [[c.pieces, c.path]]) {
        assert.ok(runs.length >= 1 && runs.every((run) => run.length >= 2), `${sig}: ${runs.length} pieces, each a stretch`);
        // a point of the curve once, and the step two pieces share where they meet twice
        assert.equal(runs.reduce((n, run) => n + run.length, 0), path.length + 2 * (runs.length - 1));
        // as long as the path: every step of a piece is a step of the path (its first one, after the first piece, again)
        let k = 0;
        runs.forEach((run, r) => {
          for (let i = 1; i < run.length; i++) {
            const at = k + i - (r ? 1 : 0);          // (the step of the path this one is)
            if (at >= 1 && at < path.length) assert.ok(Math.abs(d(run[i], run[i - 1]) - d(path[at], path[at - 1])) < 1e-6, `${sig}: piece ${r}, step ${i}`);
          }
          k += run.length - (r ? 2 : 1);
        });
        seams += runs.length - 1;
      }
    }
    assert.ok(seams >= 2, `${sig}: the curves go over ${seams} seams`);
  }
});

test('a long loop: a held curve that goes over the loop and back is unbroken (it leapt across the disc at Length 4.6)', () => {
  // (the two caps' charts lie whole turns of the loop apart, more of them as the loop grows: smooth.js jumps; and
  // the seams' motions are not multiplied up: spherelift.js pieces)
  for (const [sig, L, tw0, turned] of [['3333', 4.6, 0.1, 0.3], ['3333', 6, 0.1, 0.1], ['3333', 6, 0.1, 0.5], ['2345', 6, 0.1, 0.1], ['4444', 6, 0.1, 0.3], ['2345', 4.6, -0.2, 0.3]]) {
    const st0 = twisted(sig, tw0, L), held = fixedChain(st0, cut(st0)), st = withNumbers(st0, { tw: tw0 + turned });
    let longest = 0, steps = 0, sum = 0, far = 0;
    for (const c of liftChain(held, st, cut(st))) for (const run of c.pieces) {
      for (const q of run) far = Math.max(far, Math.acosh(Math.max(1, q[2])));
      for (let i = 1; i < run.length; i++) { const step = dH(run[i], run[i - 1]); longest = Math.max(longest, step); sum += step; steps++; }
    }
    assert.ok(steps > 300 && longest < 0.45, `${sig} at Length ${L}: the longest step of a piece is ${longest.toFixed(3)} (the mean ${(sum / steps).toFixed(3)})`);
    // every piece in its own sheet: no farther from the middle than the charts reach
    assert.ok(far < 1.5 * L + 3, `${sig} at Length ${L}: a piece's point lies ${far.toFixed(1)} from the middle`);
  }
});

test('a held curve, tile by tile: its pieces, brought home, are the curve again under the tiles in sight, each stretch once', () => {
  const app = (M, p) => [0, 1, 2].map((r) => M[3 * r] * p[0] + M[3 * r + 1] * p[1] + M[3 * r + 2] * p[2]);
  for (const [sig, tw0, tw1, link] of [['3333', 0.05, 0.4, false], ['2345', 0.1, -0.3, false], ['2223', 0.05, 0.3, false], ['3333', 0.1, 0.33, true]]) {
    const st0 = twisted(sig, tw0), held = fixedChain(st0, cut(st0), { link }), st = twisted(sig, tw1), C = chainmailOf(st, { link });
    assert.equal(typeof C.pieces, 'function', `${sig}: the hyperbolic chain cuts a curve tile by tile`);
    let far = 0, joints = 0, once = 0, seen = 0;
    for (const c of liftChain(held, st, cut(st), null, { whole: true })) {
      for (const [runs, path] of c.edge ? [[c.pieces, c.path], [c.edges, c.edge]] : [[c.pieces, c.path]]) {
        // what the Pattern pane draws: each sheet's piece cut where it leaves a tile, each part brought home
        const list = [];
        let reach = 0;
        for (const run of runs) {
          const got = C.pieces(run);
          assert.ok(got.list.length >= 1 && got.list.every((piece) => piece.pts.length >= 2), `${sig}: ${got.list.length} parts, each a stretch`);
          assert.deepEqual([got.list.filter((piece) => piece.first).length, got.list.filter((piece) => piece.last).length, got.list[0].first, got.list[got.list.length - 1].last], [1, 1, true, true], 'a piece\'s own two ends are marked');
          // nothing is added but the one step two parts share where they meet
          const points = got.list.reduce((n, piece) => n + piece.pts.length, 0);
          assert.equal(points, run.length + 2 * (got.list.length - 1), `${sig}: ${points} points for ${run.length}`);
          reach = Math.max(reach, got.reach);
          joints += got.list.length - 1;
          for (const piece of got.list) list.push(piece.pts);
        }
        assert.ok(reach >= 0 && reach < 4, `${sig}: a part lies ${reach.toFixed(2)} from its tile's marks at most`);
        for (const piece of list) for (const q of piece) assert.ok(Math.abs(q[2] * q[2] - q[0] * q[0] - q[1] * q[1] - 1) < 1e-6 * q[2] * q[2], 'points of the plane');
        for (const p of path) far = Math.max(far, Math.acosh(Math.max(1, p[2])));
        // under the tiles within reach of a point of the curve, a part passes through that point: once, or a few
        // times where parts share a step (at a seam of the sphere, on the border of a tile, where the curve begins)
        for (let i = 0; i < path.length; i += 9) {
          const p = path[i], tiles = C.tiles(p, 0.02 + reach);
          let hits = 0;
          for (const M of tiles) for (const piece of list) for (const q of piece) if (dH(app(M, q), p) < 1e-6) hits++;
          assert.ok(hits >= 1 && hits <= 6, `${sig}: point ${i} of a ${c.kind} is drawn ${hits} times by ${tiles.length} tiles`);
          if (i > 9 && i < path.length - 10) once += hits === 1 ? 1 : 0, seen++;
        }
      }
    }
    // (the curves do run beyond one tile: otherwise this test shows nothing)
    assert.ok(joints >= 2 && far > 1, `${sig}: ${joints} joints, the curves reach ${far.toFixed(2)} from the middle`);
    assert.ok(once >= 0.7 * seen, `${sig}: ${once} of ${seen} points away from a curve's ends are drawn exactly once`);
  }
  assert.equal(chainmailOf(twisted('2222', 0.1)).pieces, undefined, 'on the plane a curve\'s pieces are drawn as they are, under the lattice');
});

test('the address says fix=<Twist>,<Length> when the chain is held, only beside the sphere and the chainmail', () => {
  const st = twisted('2345', 0.2), held = { tw: 0.0731, L: 2.536 };
  const h = toHash(st, { j: 0, chain: true, smooth: true, fix: held });
  assert.match(h, /(^#|&)fix=0\.0731%2C2\.536(&|$)/);
  assert.deepEqual(fromHash(h).ui.fix, { tw: 0.0731, L: 2.536 });
  assert.ok(!toHash(st, { j: 0, chain: true, smooth: false, fix: held }).includes('fix='), 'no sphere, nothing held');
  assert.ok(!toHash(st, { j: 0, chain: false, smooth: true, fix: held }).includes('fix='), 'no chainmail, nothing held');
  assert.ok(!toHash(st, { j: 0, chain: true, smooth: true }).includes('fix='));
  // (the sphere and the chainmail are what an address opens with: fix= alone says the rest)
  assert.match(toHash(st, { j: 0, fix: held }), /^#k=2345&m=0132&l=[0-9.]+&tw=0\.2&fix=0\.0731%2C2\.536$/);
  assert.deepEqual(fromHash('#k=2345&fix=0.1%2C2.5').ui.fix, { tw: 0.1, L: 2.5 });
  assert.ok(!fromHash('#k=2345&print=commas&fix=0.1%2C2.5').ui.fix, 'read only beside the chainmail');
  assert.ok(!fromHash('#k=2345&surf=solid&fix=0.1%2C2.5').ui.fix, 'and only on the sphere');
  assert.ok(!fromHash('#k=2345&print=chain&surf=smooth&fix=0.9%2C2.5').ui.fix, 'a Twist out of range holds nothing');
  assert.deepEqual(fromHash('#k=2345&print=linked&surf=smooth&fix=-0.25%2C3').ui.fix, { tw: -0.25, L: 3 });
});
