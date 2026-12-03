// The crystallographers' marks (src/marks.js): his note of Thu 3 Dec 2026, "use crystallographic symbols like in
// https://spacesheep.dev/@yaroslavvb/classification-of-surfaces to mark the location of those features".
import test from 'node:test';
import assert from 'node:assert/strict';
import { MARK_MAX, MARK_UNIT, MARK_UNIT_MIN, MARK_ROOM, MARK_FADE, markRadius, markUnits, marked, cornerRadius, markShape, markAngle, markPath, LENS_LONG, LENS_WIDE } from '../src/marks.js';
import { mul, tx, rot, apply, ORIGIN } from '../src/hyp.js';

/** A path that writes down what is drawn into it. */
const pen = () => { const ops = []; return { ops, moveTo: (x, y) => ops.push(['M', x, y]), lineTo: (x, y) => ops.push(['L', x, y]), quadraticCurveTo: (a, b, x, y) => ops.push(['Q', a, b, x, y]), closePath: () => ops.push(['Z']) }; };

test('which orders have a mark: 2, 3, 4, ... and nothing without a finite order', () => {
  for (const n of [2, 3, 4, 5, 6, 7, 12]) assert.equal(marked(n), true, String(n));
  for (const n of [0, 1, Infinity, NaN, undefined, null]) assert.equal(marked(n), false, String(n));
});

test('a mark is 0.08 of a unit of length in radius, and never more than 5 px (smaller since his note that they were too prominent)', () => {
  assert.equal(MARK_MAX, 5);
  assert.equal(MARK_UNIT, 0.08);
  assert.equal(markRadius(1000), 5);
  assert.equal(markRadius(65), 5);
  assert.ok(Math.abs(markRadius(40) - 3.2) < 1e-12);
  assert.equal(markRadius(1), 0.7);
  // (a point with little room has a smaller one)
  assert.ok(Math.abs(markRadius(40, 0.05) - 2) < 1e-12);
  assert.ok(MARK_FADE > 0.3 && MARK_FADE < 0.7);
  // (it grows with the picture's scale and never falls)
  let last = 0;
  for (let k = 0; k < 200; k += 3) { const r = markRadius(k); assert.ok(r >= last); last = r; }
});

test('a point of order n is a regular n-gon with a corner along the mark\'s angle; a triangle is drawn a little larger', () => {
  for (const n of [3, 4, 5, 6, 7]) {
    const p = pen(), ang = 0.37, r = 5;
    markShape(p, n, 100, 50, r, ang);
    assert.equal(p.ops.length, n + 1);
    assert.equal(p.ops[0][0], 'M');
    assert.equal(p.ops[n][0], 'Z');
    const rr = cornerRadius(n, r);
    assert.ok(Math.abs(rr - r * (n === 3 ? 1.25 : 1.08)) < 1e-12);
    p.ops.slice(0, n).forEach((o, k) => {
      const a = ang + (2 * Math.PI * k) / n;
      assert.ok(Math.abs(o[1] - (100 + rr * Math.cos(a))) < 1e-9 && Math.abs(o[2] - (50 + rr * Math.sin(a))) < 1e-9, `corner ${k} of ${n}`);
    });
  }
});

test('a point of order 2 is a lens, its long axis along the mark\'s angle', () => {
  const p = pen(), ang = Math.PI / 2, r = 4;
  markShape(p, 2, 10, 20, r, ang);
  assert.deepEqual(p.ops.map((o) => o[0]), ['M', 'Q', 'Q', 'Z']);
  // (its two tips, LENS_LONG radii from the middle along the angle: straight down and straight up here)
  assert.ok(Math.abs(p.ops[0][1] - 10) < 1e-9 && Math.abs(p.ops[0][2] - (20 + LENS_LONG * r)) < 1e-9);
  assert.ok(Math.abs(p.ops[1][3] - 10) < 1e-9 && Math.abs(p.ops[1][4] - (20 - LENS_LONG * r)) < 1e-9);
  // (its two sides bulge across the angle, by the control points LENS_WIDE radii off)
  assert.ok(Math.abs(Math.abs(p.ops[1][1] - 10) - LENS_WIDE * r) < 1e-9 && Math.abs(p.ops[1][2] - 20) < 1e-9);
  assert.ok(Math.abs(p.ops[1][1] + p.ops[2][1] - 20) < 1e-9);
});

test('the same shapes as a path for the figure\'s tips: a lens on its side, an odd polygon corner up, an even one on a side', () => {
  assert.match(markPath(2, 6), /^M7\.5 0Q0 5\.7 -7\.5 0Q0 -5\.7 7\.5 0Z$/);
  for (const n of [3, 4, 5, 6]) {
    const d = markPath(n, 6), pts = d.slice(1, -1).split('L').map((t) => t.split(' ').map(Number));
    assert.equal(pts.length, n);
    const top = Math.min(...pts.map((q) => q[1])), atTop = pts.filter((q) => q[1] < top + 0.02);
    assert.equal(atTop.length, n % 2 ? 1 : 2, n % 2 ? 'one corner is straight up' : 'a side is on top');
    assert.ok(Math.abs(atTop.reduce((s, q) => s + q[0], 0)) < 0.02);
    for (const q of pts) assert.ok(Math.abs(Math.hypot(q[0], q[1]) - cornerRadius(n, 6)) < 0.02);
  }
});

test('in the plane a mark is turned as its frame is', () => {
  for (const a of [0, 0.3, 1.2, -2.5]) {
    const T = rot(a);
    // (the screen's y runs down: a frame turned by a, anticlockwise on the page, has the screen angle -a)
    let d = markAngle(false, T, null, [0, 0, 1]) + a; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
    assert.ok(Math.abs(d) < 1e-12);
    // (and a point's own frame C turns it further)
    let e = markAngle(false, T, rot(0.4), [0, 0, 1]) + a + 0.4; e -= 2 * Math.PI * Math.round(e / (2 * Math.PI));
    assert.ok(Math.abs(e) < 1e-12);
  }
});

test('in the disc a mark is turned as the disc shows its frame there: the heading, seen through the disc\'s map', () => {
  // a copy at T = (a turn)(a slide)(a turn): its heading is the first column of T, a tangent vector at T's origin.
  // The disc's picture of it, measured by a small step along the heading:
  const disc = (p) => [p[0] / (1 + p[2]), p[1] / (1 + p[2])];
  for (const [a, s, b] of [[0, 0, 0], [0.4, 0.9, 1.1], [2.2, 1.7, -0.6], [-1.3, 2.4, 2.9]]) {
    const T = mul(mul(rot(a), tx(s)), rot(b)), p = apply(T, ORIGIN), e = 1e-6;
    const q = apply(T, [Math.sinh(e), 0, Math.cosh(e)]), z0 = disc(p), z1 = disc(q);
    const want = Math.atan2(-(z1[1] - z0[1]), z1[0] - z0[0]);
    let d = markAngle(true, T, null, p) - want; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
    assert.ok(Math.abs(d) < 1e-5, `${a} ${s} ${b}: ${d}`);
    // (with the point's own frame C the heading is that of T C)
    const C = rot(0.7), TC = mul(T, C), q2 = apply(TC, [Math.sinh(e), 0, Math.cosh(e)]), z2 = disc(q2);
    let d2 = markAngle(true, T, C, p) - Math.atan2(-(z2[1] - z0[1]), z2[0] - z0[0]); d2 -= 2 * Math.PI * Math.round(d2 / (2 * Math.PI));
    assert.ok(Math.abs(d2) < 1e-5);
  }
});

test('the marks have the pattern\'s symmetry: a turn of the point\'s frame by 2 pi / n turns an n-gon onto itself', () => {
  const T = mul(rot(0.3), tx(1.1)), p = apply(T, ORIGIN);
  for (const n of [2, 3, 4, 5, 7]) {
    const a0 = markAngle(true, T, rot(0.2), p), a1 = markAngle(true, T, rot(0.2 + (2 * Math.PI) / n), p);
    let d = (a1 - a0) / ((2 * Math.PI) / n); d -= Math.round(d);
    assert.ok(Math.abs(d) < 1e-9, String(n));
  }
});

test('a mark has no more than its point\'s room: a share of the way to the nearest wall of its cell', () => {
  const at = (d, a = 0) => apply(mul(rot(a), tx(d)), ORIGIN);
  // two points 1 apart, and a third far off: room for the full mark
  let u = markUnits([{ f: 0, p: at(0) }, { f: 1, p: at(1) }, { f: 2, p: at(3, 2) }], 3, true);
  assert.deepEqual(u, [MARK_UNIT, MARK_UNIT, MARK_UNIT]);
  // 0.4 apart: MARK_ROOM of half of that
  u = markUnits([{ f: 0, p: at(0) }, { f: 1, p: at(0.4) }], 2, true);
  assert.ok(Math.abs(u[0] - (MARK_ROOM * 0.4) / 2) < 1e-9 && Math.abs(u[1] - u[0]) < 1e-12);
  // very near: no less than the least
  u = markUnits([{ f: 0, p: at(0) }, { f: 1, p: at(0.05) }], 2, true);
  assert.deepEqual(u, [MARK_UNIT_MIN, MARK_UNIT_MIN]);
  // a copy of itself counts; a place on a handle's waist or a cusp's horocycle does not (and has no mark of its own);
  // a mirror's corner does
  u = markUnits([{ f: 0, p: at(0) }, { f: 0, p: at(0.3) }, { f: 1, p: at(0.2, 2), port: true }], 2, true);
  assert.ok(Math.abs(u[0] - (MARK_ROOM * 0.3) / 2) < 1e-9);
  assert.equal(u[1], MARK_UNIT);
  u = markUnits([{ f: 0, p: at(0) }, { f: 1, p: at(0.2, 2), port: true, corner: true }], 2, true);
  assert.ok(Math.abs(u[0] - (MARK_ROOM * 0.2) / 2) < 1e-9 && Math.abs(u[1] - u[0]) < 1e-12);
  // every copy has the same answer: the list moved by an isometry
  const M = mul(rot(0.7), tx(1.3)), list = [{ f: 0, p: at(0) }, { f: 1, p: at(0.37, 1) }, { f: 2, p: at(0.5, 4) }];
  const a = markUnits(list, 3, true), b = markUnits(list.map((c) => ({ ...c, p: apply(M, c.p) })), 3, true);
  for (let f = 0; f < 3; f++) assert.ok(Math.abs(a[f] - b[f]) < 1e-9);
  // the plane
  u = markUnits([{ f: 0, p: [0, 0, 1] }, { f: 1, p: [0.3, 0.4, 1] }], 2, false);
  assert.ok(Math.abs(u[0] - (MARK_ROOM * 0.5) / 2) < 1e-12);
  // nothing in sight: the full mark
  assert.deepEqual(markUnits([], 2, true), [MARK_UNIT, MARK_UNIT]);
});
