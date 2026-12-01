// smooth.test.js — the orbifold laid on a round sphere (src/smooth.js), on which a Twist is a plain turn: the Surface
// pane's "smooth" box.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smoothOf } from '../src/smooth.js';
import { chainmailOf } from '../src/chainmail.js';
import { solidOf } from '../src/solid.js';
import { createSurfaceModel } from '../src/surface-model.js';
import { stateFor, withNumbers, cardsOf, toHash, fromHash } from '../src/state.js';

const TAU = 2 * Math.PI;
const twisted = (sig, tw, L = null) => { let st = withNumbers(stateFor(sig), { tw }); if (L) st = withNumbers(st, { L }); return st; };
const cut = (st) => cardsOf(st).find((c) => c.active);
const sphere = (sig, tw, o = {}) => { const st = twisted(sig, tw); return { st, M: smoothOf(st, cut(st), { radius: 1, ...o }) }; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const det = (a, b, c) => dot(a, cross(b, c));
const at = (arr, i) => [arr[3 * i], arr[3 * i + 1], arr[3 * i + 2]];
/** Do the arcs a-b and c-d of the unit sphere cross? */
const arcsCross = (a, b, c, d) => {
  const n1 = cross(a, b), n2 = cross(c, d);
  let t = cross(n1, n2);
  const l = Math.hypot(t[0], t[1], t[2]);
  if (l < 1e-14) return false;
  t = t.map((x) => x / l);
  const on = (p, q, n, x) => dot(cross(p, x), n) > 0 && dot(cross(x, q), n) > 0;
  const back = t.map((x) => -x);
  return (on(a, b, n1, t) && on(c, d, n2, t)) || (on(a, b, n1, back) && on(c, d, n2, back));
};
const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };

test('a round sphere: every point at the radius, every triangle facing outward, the print the right way round', () => {
  for (const sig of ['3333', '2345', '2222', '4444', '2223', '2246']) for (const tw of [0, 0.07, 0.31, -0.42]) {
    const { M } = sphere(sig, tw, { radius: 1.7 }), mesh = M.mesh(), P = mesh.positions, T = mesh.triangles, C = mesh.corners;
    assert.equal(M.radius, 1.7);
    assert.equal(C.length, 3 * T.length);
    for (let v = 0; v < P.length; v += 3) assert.ok(Math.abs(Math.hypot(P[v], P[v + 1], P[v + 2]) - 1.7) < 1e-9, 'on the sphere');
    let inward = 0, mirrored = 0, sized = 0;
    for (let t = 0; t < T.length; t += 3) {
      const a = at(P, T[t]), b = at(P, T[t + 1]), c = at(P, T[t + 2]), n = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
      if (Math.hypot(n[0], n[1], n[2]) < 1e-9) continue;
      sized++;
      if (dot(n, [a[0] + b[0] + c[0], a[1] + b[1] + c[1], a[2] + b[2] + c[2]]) < 0) inward++;
      // counter-clockwise seen from outside is counter-clockwise in the pattern's plane: the print is not a mirror image
      if (det(at(C, t), at(C, t + 1), at(C, t + 2)) < -1e-12) mirrored++;
    }
    assert.ok(sized > 3000, `${sig}: ${sized} triangles`);
    // (where a pair of 2s lies on the loop the two ends of its seal are fold points: a sliver there may lie either way)
    assert.ok(inward <= (M.degenerate.includes(true) ? 3 : 0), `${sig} tw ${tw}: ${inward} triangles face inward`);
    assert.equal(mirrored, 0, `${sig} tw ${tw}: the print is the right way round`);
  }
});

test('a point of the pattern lies where the mesh has it, whichever sheet of the pattern it is taken from', () => {
  for (const sig of ['3333', '2345', '2222', '2223']) for (const tw of [0, 0.2]) {
    const { M } = sphere(sig, tw), mesh = M.mesh(), P = mesh.positions, T = mesh.triangles, C = mesh.corners;
    let worst = 0, n = 0;
    for (let c = 0; c < T.length; c += 37) {
      const p = M.place(at(C, c));
      assert.ok(p, 'placed');
      worst = Math.max(worst, Math.hypot(p[0] - P[3 * T[c]], p[1] - P[3 * T[c] + 1], p[2] - P[3 * T[c] + 2]));
      n++;
    }
    // (the loop is a polygon of 96 sides on the mesh: a point of it between two corners lies 5e-4 inside the circle)
    assert.ok(n > 150 && worst < 1e-3, `${sig} tw ${tw}: ${worst}`);
  }
});

test('the loop is a parallel, each pillow a cap with its two cone points on an arc over its pole', () => {
  for (const sig of ['3333', '2345', '2222', '4444']) {
    const { st, M } = sphere(sig, 0.13);
    assert.deepEqual(M.degenerate, [false, false]);
    assert.equal(M.cones.length, 4);
    assert.deepEqual(M.cones.map((c) => c.feature), st.perm, 'the cut\'s first pair, then its second');
    assert.ok(Math.abs(M.caps[0] + M.caps[1] - Math.PI) < 1e-12, 'the two caps are the whole sphere');
    const zL = -Math.cos(M.caps[0]), [a, b, c, d] = M.cones.map((x) => x.p);
    assert.ok(a[2] < zL - 0.05 && b[2] < zL - 0.05 && c[2] > zL + 0.05 && d[2] > zL + 0.05, `${sig}: the first pair below the loop, the second above`);
    // the two cone points of a pillow and its pole lie on one great circle
    assert.ok(Math.abs(det(a, b, [0, 0, -1])) < 1e-9 && Math.abs(det(c, d, [0, 0, 1])) < 1e-9);
    // the loop: a circle about the axis, where the caps meet, and the cut's loop is laid on it
    assert.ok(M.equator && M.equator.length >= 3 * 60);
    for (let i = 0; i < M.equator.length; i += 3) assert.ok(Math.abs(M.equator[i + 2] - zL) < 1e-6 && Math.abs(Math.hypot(M.equator[i], M.equator[i + 1]) - Math.sin(M.caps[0])) < 1e-6);
    const loop = M.trace(cut(st).seg[0], cut(st).seg[1], 24);
    for (let i = 0; i < loop.length; i += 3) assert.ok(Math.abs(loop[i + 2] - zL) < 2e-3, `${sig}: the loop lies on its parallel (${loop[i + 2]} against ${zL})`);
  }
});

test('one great circle is to scale: a cone point stands its height from the loop, a seal has its length', () => {
  // his word (Sun 29 Nov 2026): "the centers are coming quite close to each other, much closer than on the poincare
  // disk … the distances between the centers on the sphere [should be] a better approximation of true distances"
  const arc = (p, q) => Math.acos(Math.max(-1, Math.min(1, dot(p, q))));
  for (const sig of ['3333', '2345', '2222', '4444', '2399', '2346']) for (const tw of [0, 0.21]) {
    const { M } = sphere(sig, tw), pl = M.chart.pillows;
    assert.ok(Math.abs(M.scale - (pl[0].hP + pl[0].d + pl[0].hQ + pl[1].hP + pl[1].d + pl[1].hQ) / TAU) < 1e-12);
    for (let k = 0; k < 2; k++) {
      const pole = [0, 0, k ? 1 : -1], first = M.cones[2 * k].p, second = M.cones[2 * k + 1].p;
      assert.ok(Math.abs(M.caps[k] * M.scale - (pl[k].hP + pl[k].d + pl[k].hQ) / 2) < 1e-9, 'the cap reaches half its pillow\'s way round');
      assert.ok(Math.abs((M.caps[k] - arc(pole, first)) * M.scale - pl[k].hP) < 1e-6, `${sig}: the first cone point stands its height from the loop`);
      assert.ok(Math.abs((M.caps[k] - arc(pole, second)) * M.scale - pl[k].hQ) < 1e-6, `${sig}: and the second`);
      assert.ok(Math.abs(arc(first, second) * M.scale - pl[k].d) < 1e-6, `${sig}: the seal has its length`);
    }
  }
});

test('no two cone points stand much closer on the sphere than they are; at the flat states their four sides are true', () => {
  const arc = (p, q) => Math.acos(Math.max(-1, Math.min(1, dot(p, q))));
  let least = Infinity;
  for (const sig of ['3333', '2345', '2222', '4444', '2223', '2246', '2229']) for (const tw of [0, 0.125, 0.25, 0.375, 0.5, -0.3]) {
    const st = twisted(sig, tw), M = smoothOf(st, cut(st), { radius: 1 }), truth = solidOf(st).dist, at = (f) => M.cones.find((c) => c.feature === f).p;
    const ratios = [];
    for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) ratios.push((arc(at(a), at(b)) * M.scale) / truth[a][b]);
    least = Math.min(least, ...ratios);
    assert.ok(Math.min(...ratios) > 0.85, `${sig} tw ${tw}: a pair stands at ${Math.min(...ratios).toFixed(2)} of its true distance`);
    // flat (Twist 0 and 1/2): the orbifold is a doubled quadrilateral, and its four sides are arcs of one great circle
    if (tw === 0 || tw === 0.5) assert.equal(ratios.filter((r) => Math.abs(r - 1) < 1e-4).length, 4, `${sig} tw ${tw}: four true sides (${ratios.map((r) => r.toFixed(3))})`);
  }
  assert.ok(least < 1, 'and the sphere does not flatter them either');
});

test('a Twist turns the upper hemisphere against the lower by its share of a whole turn, and nothing else moves', () => {
  for (const sig of ['3333', '2345', '2222']) {
    const memo = {}, lon = (p) => Math.atan2(p[1], p[0]);
    const at0 = smoothOf(twisted(sig, 0.05), cut(twisted(sig, 0.05)), { memo }), disc = memo[0].disc;
    for (const tw of [0.15, 0.3, -0.2]) {
      const st = twisted(sig, tw), M = smoothOf(st, cut(st), { memo });
      assert.equal(memo[0].disc, disc, 'the pillows\' own maps are not made again: they do not depend on the Twist');
      for (let k = 0; k < 2; k++) assert.ok(Math.hypot(...M.cones[k].p.map((x, i) => x - at0.cones[k].p[i])) < 1e-9, `${sig}: the lower pair stays`);
      for (let k = 2; k < 4; k++) {
        assert.ok(Math.abs(M.cones[k].p[2] - at0.cones[k].p[2]) < 1e-9, 'the upper pair keeps its height');
        let turn = (lon(M.cones[k].p) - lon(at0.cones[k].p)) / TAU - (tw - 0.05);
        turn -= Math.round(turn);
        assert.ok(Math.abs(turn) < 1e-9, `${sig}: turned by the Twist's share of a turn (off by ${turn})`);
      }
    }
  }
});

test('no creases: a line that crosses a seal or the loop goes on without a corner', () => {
  // every partition's loop, laid on the sphere of another partition's cut: it crosses that cut's two seals and its loop
  for (const sig of ['3333', '2345', '2222']) for (const tw of [0.11, 0.37]) {
    const { st, M } = sphere(sig, tw);
    for (const card of cardsOf(st)) {
      if (card.active || !card.seg) continue;
      const pts = M.trace(card.seg[0], card.seg[1], 48), n = pts.length / 3;
      assert.ok(n > 40);
      let sharpest = 0, longest = 0;
      for (let i = 1; i + 1 < n; i++) {
        const a = at(pts, i - 1), b = at(pts, i), c = at(pts, i + 1), u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - b[0], c[1] - b[1], c[2] - b[2]];
        const lu = Math.hypot(...u), lv = Math.hypot(...v);
        longest = Math.max(longest, lu, lv);
        if (lu < 1e-4 || lv < 1e-4) continue;
        sharpest = Math.max(sharpest, Math.acos(Math.max(-1, Math.min(1, dot(u, v) / (lu * lv)))));
      }
      assert.ok(longest < 0.09, `${sig}: steps no longer than the sphere's (${longest})`);
      assert.ok(sharpest < 0.5, `${sig} tw ${tw} ${card.key}: the sharpest turn of the line is ${sharpest} rad`);
    }
  }
});

test('the chainmail on the sphere: every collar is one ring round its own cone point, and round no other', () => {
  for (const sig of ['3333', '2345', '2222', '2223']) for (const link of [false, true]) {
    const { st, M } = sphere(sig, 0.31), C = chainmailOf(st, { link });
    for (let f = 0; f < 4; f++) {
      const cone = C.cones[f], ring = cone.fine, turn = ring.length / cone.order, pts = [];
      for (let i = 0; i < turn; i++) { const seg = M.trace(ring[i], ring[(i + 1) % ring.length], 1); for (let q = 0; q + 5 < seg.length; q += 3) pts.push(unit(at(seg, q / 3))); }
      const n = pts.length, first = M.place(ring[0]), last = M.place(ring[turn % ring.length]);
      assert.ok(Math.hypot(first[0] - last[0], first[1] - last[1], first[2] - last[2]) < 2e-3, `${sig}: the ring closes after one turn of its cone point`);
      // from its own cone point to each other one (a little off both, so that no arc runs along a seal's own line):
      // the arc crosses the ring an odd number of times
      const nudge = (p) => unit([p[0] + 0.013, p[1] - 0.007, p[2] + 0.011]), me = nudge(M.cones.find((c) => c.feature === f).p);
      for (const other of M.cones) {
        if (other.feature === f) continue;
        let x = 0;
        for (let i = 0; i < n; i++) if (arcsCross(pts[i], pts[(i + 1) % n], me, nudge(other.p))) x++;
        assert.equal(x % 2, 1, `${sig}${link ? ' linked' : ''}: ${'PQRS'[f]}'s ring parts ${'PQRS'[f]} from ${'PQRS'[other.feature]} (${x} crossings)`);
      }
    }
  }
});

test('a pair of 2s on the loop: the other pillow is the whole sphere, the pair\'s seal an arc over a pole, as long as it is', () => {
  const arc = (p, q) => Math.acos(Math.max(-1, Math.min(1, dot(p, q))));
  for (const sig of ['2223', '2246']) for (const tw of [0, 0.2]) {
    const { st, M } = sphere(sig, tw), k = M.degenerate.indexOf(true);
    assert.ok(k === 0 || k === 1, `${sig}: one pillow is no pillow`);
    assert.equal(M.equator, null);
    const pair = M.cones.filter((c) => c.pillow === k), rest = M.cones.filter((c) => c.pillow !== k), pole = [0, 0, k ? 1 : -1];
    assert.deepEqual(pair.map((c) => st.orders[st.perm.indexOf(c.feature)]), [2, 2]);
    // its two ends: as far from the pole either way as half the seal is long, on one great circle through the pole
    for (const c of pair) assert.ok(Math.abs(arc(pole, c.p) - M.caps[k]) < 1e-6, `${sig}: an end of the seal stands ${arc(pole, c.p)} from the pole (${M.caps[k]})`);
    assert.ok(Math.abs(det(pair[0].p, pair[1].p, pole)) < 1e-6 && arc(pair[0].p, pair[1].p) > 1.99 * M.caps[k]);
    assert.ok(Math.abs(arc(pair[0].p, pair[1].p) * M.scale - M.cuff / 2) < 1e-6, 'the seal is half the loop long');
    // the other two cone points: each its height from the loop, measured to its foot on the seal
    for (const a of rest) for (const b of pair) assert.ok(arc(a.p, b.p) * M.scale > 0.5);
    if (tw === 0) {
      // flat: all four on the seal's great circle, each of the other two its height beyond an end
      const pl = M.chart.pillows[1 - k], heights = [pl.hP, pl.hQ].sort(), gaps = rest.map((a) => Math.min(...pair.map((b) => arc(a.p, b.p))) * M.scale).sort();
      for (const a of rest) assert.ok(Math.abs(det(a.p, pair[0].p, pair[1].p)) < 1e-6);
      assert.ok(Math.abs(gaps[0] - heights[0]) < 1e-5 && Math.abs(gaps[1] - heights[1]) < 1e-5, `${sig}: ${gaps} against ${heights}`);
    }
  }
});

test('the surface model: with { smooth } the frame is the sphere, with the same lines, rings and four marked cone points', () => {
  const sm = createSurfaceModel({ levels: 3 }).set(twisted('3333', 0.16)), solid = sm.frame(), f = sm.frame(0, 0, { smooth: true });
  assert.equal(f.smooth, true);
  assert.equal(f.exact, false);
  assert.ok(!solid.smooth && solid.exact);
  assert.notEqual(f.version, solid.version);
  assert.equal(f.corners.length, 3 * f.triangles.length);
  // every partition's two seals and its loop, as on the solid
  assert.deepEqual(f.curves.filter((c) => c.id === 'seal' || c.id === 'loop').map((c) => `${c.id}${c.part}`).sort(), solid.curves.map((c) => `${c.id}${c.part}`).sort());
  // the four cone points: no dot and no letters (the studs are the marks), but the page is told where they are
  assert.deepEqual(f.marks.map((m) => m.name), ['P3', 'Q3', 'R3', 'S3']);
  for (const m of f.marks) { assert.equal(m.label, ''); assert.equal(m.alpha, 0); assert.ok(m.stud); assert.ok(Math.abs(Math.hypot(...m.p) - Math.hypot(...f.marks[0].p)) < 1e-9, 'on the sphere'); }
  const lines = (fr) => fr.curves.filter((c) => c.id !== 'stud' && c.id !== 'stud-edge'), studLines = (fr) => fr.curves.filter((c) => c.id === 'stud' || c.id === 'stud-edge');
  // with the chainmail: the equator (the loop the Twist turns about), then the rings as on the solid
  const chain = sm.frame(0, 0, { smooth: true, chain: true }), linked = sm.frame(0, 0, { smooth: true, chain: true, link: true });
  assert.deepEqual(lines(chain).map((c) => (c.id === 'loop' ? 'loop' : `${c.id}${c.feature}`)), ['loop', 'ring-edge3', 'ring3', 'ring-edge2', 'ring2', 'ring-edge1', 'ring1', 'ring-edge0', 'ring0']);
  // the studs' outlines come last (over the rings), a rim and a crown for each cone point, P to S
  for (const fr of [f, chain, linked]) {
    assert.deepEqual(studLines(fr).map((c) => `${c.id}${c.feature}`), ['stud-edge0', 'stud0', 'stud-edge1', 'stud1', 'stud-edge2', 'stud2', 'stud-edge3', 'stud3']);
    assert.deepEqual(fr.curves.slice(-8), studLines(fr));
  }
  assert.deepEqual(lines(linked).map((c) => (c.id === 'loop' ? 'loop' : `${c.id}${c.feature}${c.piece ? '+' : ''}`)), [
    'loop', 'ring-edge3', 'ring3', 'ring-edge2', 'ring2', 'ring-edge3+', 'ring3+', 'ring-edge1', 'ring1', 'ring-edge0', 'ring0', 'ring-edge1+', 'ring1+',
  ]);
  assert.deepEqual(linked.linked.map((p) => [p.x, p.y, p.ok]), [[2, 3, true], [0, 1, true]]);
  // the studs are part of the mesh: their triangles come after the sphere's, in the renderer's palette tints (4 + f
  // the cone point's colour, 8 the dark rim), and carry no print
  assert.equal(f.pillow.length, f.triangles.length / 3);
  const tints = [...new Set(Array.from(f.pillow))].sort((a, b) => a - b);
  assert.deepEqual(tints, [0, 4, 5, 6, 7, 8]);
  assert.ok(Array.from(f.pillow).lastIndexOf(0) < Array.from(f.pillow).indexOf(4), 'the sphere first, then the studs');
  assert.equal(f.positions.length, 3 * f.nVertices);
  assert.ok(Math.max(...Array.from(f.triangles)) === f.nVertices - 1);
  // the rings are the solid's rings, laid on the sphere: not the same points
  assert.notDeepEqual(Array.from(chain.curves[2].points.slice(0, 6)), Array.from(sm.frame(0, 0, { chain: true }).curves[1].points.slice(0, 6)));
  // the sphere is opaque: the pane is told so, and no line is drawn through it
  for (const fr of [f, chain, linked]) { assert.equal(fr.opaque, true); assert.ok(fr.curves.every((c) => c.xray === 0)); }
  assert.ok(!solid.opaque && solid.curves.every((c) => c.xray === undefined));
  // the journey parts the solid: under way the frame is the solid's
  assert.ok(!sm.frame(0.8, 0, { smooth: true }).smooth);
  // a Twist: the sphere's mesh keeps its triangles (the pane only moves its points)
  sm.update(twisted('3333', 0.21));
  assert.equal(sm.frame(0, 0, { smooth: true }).version, f.version);
});

test('the address says nothing of the sphere (the page opens with it), and surf=solid when the box is unticked', () => {
  // (till 1 Dec 2026 it was the other way round: surf=smooth where the box was ticked, nothing for the solid)
  const st = twisted('2345', 0.2);
  assert.ok(!toHash(st, { j: 0 }).includes('surf'), 'what is not said is the sphere');
  assert.ok(!toHash(st, { j: 0, smooth: true }).includes('surf'));
  const h = toHash(st, { j: 0, smooth: false });
  assert.match(h, /(^#|&)surf=solid(&|$)/);
  assert.equal(fromHash(h).ui.smooth, false);
  assert.equal(fromHash(toHash(st, { j: 0 })).ui.smooth, true);
  assert.equal(fromHash('#surf=solid').ui.smooth, false);
  assert.equal(fromHash('#surf=smooth').ui.smooth, true, 'an older address\'s own word for it is still read');
  assert.equal(fromHash('#').ui.smooth, true);
  const both = toHash(st, { j: 0, chain: true, link: true, smooth: true });
  assert.deepEqual([fromHash(both).ui.chain, fromHash(both).ui.link, fromHash(both).ui.smooth], [true, true, true]);
  const neither = toHash(st, { j: 0, chain: false, smooth: false });
  assert.deepEqual([fromHash(neither).ui.chain, fromHash(neither).ui.link, fromHash(neither).ui.smooth], [false, false, false]);
});
