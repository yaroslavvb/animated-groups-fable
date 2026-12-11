// A corner at infinity (Fri 11 Dec 2026, for the Fenchel–Nielsen page's Unfold on a surface with a cusp: his words,
// "add the Unfolding animation to surfaces with infinities like 23i"). A kaleidoscope's cell may have a corner on the
// rim: the orbifold then has a cusp there (two glued sides), or its mirror a corner at infinity. These tests hold the
// cell, the search for cells, the tile and its pairings, the mesh with its needles, the fold, the pattern and the
// print of such an orbifold; polygons.test.js holds the same of the compact ones, and that nothing of them changed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { form, apply, mul, inv, det, dist, onSheet, toKlein, toDisc, fromKlein, matEquals } from '../src/h2.js';
import { tangentialPolygon, makeKaleidoscope, incentre, towardRim, rimPoint, TIP_DEPTH } from '../src/kaleido.js';
import { buildOrbifold, defFor } from '../src/orbifolds.js';
import { buildDomain, tilePoints } from '../src/domain.js';
import { buildMesh, fineCell, NEEDLE_STEP, NEEDLE_DEEP } from '../src/mesh.js';
import { createFold } from '../src/fold.js';
import { buildPlan, buildTiling, mapTiling, motionAt, parabolicAt, planCaption, grownOutline, rimFrame, strayOf, NEEDLE, GROW_MOST, MAX_VERTICES_RIM } from '../src/tiling.js';
import { bakePrint, printSd } from '../src/print.js';

const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ''} ${a} vs ${b}`);
const I = Infinity, PI = Math.PI;
const finite = (a) => { for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false; return true; };

/** The orbifolds of these tests: spheres with cusps, kaleidoscopes with a corner at infinity, and both inside one mirror. */
const CASES = [
  { name: '23∞', sig: { cones: [2, 3, I] }, id: '23i', edges: 5, cusps: 1 },
  { name: '∞∞∞', sig: { cones: [I, I, I] }, id: 'iii', edges: 6, cusps: 3 },
  { name: '2∞∞', sig: { cones: [2, I, I] }, id: '2ii', edges: 5, cusps: 2 },
  { name: '222∞', sig: { cones: [2, 2, 2, I] }, id: '222i', edges: 5, cusps: 1 },
  { name: '∗23∞', sig: { cones: [], corners: [2, 3, I] }, id: '*23i', edges: 3, cusps: 1 },
  { name: '∗∞∞∞', sig: { cones: [], corners: [I, I, I] }, id: '*iii', edges: 3, cusps: 3 },
  { name: '22∗∞', sig: { cones: [2, 2], corners: [I] }, id: '22*i', edges: 6, cusps: 1 },
  { name: '∞∗2', sig: { cones: [I], corners: [2] }, id: 'i*2', edges: 4, cusps: 1 },
];
const made = new Map();
function world(c) {
  if (!made.has(c.id)) {
    const def = defFor(c.sig), O = buildOrbifold(def), D = buildDomain(O, O.seedOf(def.presets[0]));
    made.set(c.id, { def, O, D, K: O.K });
  }
  return made.get(c.id);
}
const meshes = new Map();
const meshOf = (c, density) => { const k = c.id + '@' + density; if (!meshes.has(k)) { const W = world(c); meshes.set(k, buildMesh(W.O, W.D, { density })); } return meshes.get(k); };

test('a polygon with a corner at infinity: two sides that meet on the rim, and a kaleidoscope that knows it', () => {
  for (const orders of [[2, 3, I], [I, I, I], [2, I, I], [3, I, 4], [2, 2, 2, I], [I, I, I, I], [3, 3, 3, I, 2]]) {
    const P = tangentialPolygon(orders), k = orders.length;
    assert.ok(P.inradius > 0 && Number.isFinite(P.inradius), `${orders}: the circle`);
    for (let i = 0; i < k; i++) {
      near(form(P.normals[i], P.normals[i]), 1, 1e-12, 'a unit normal');
      near(Math.asinh(form([0, 0, 1], P.normals[i])), P.inradius, 1e-12, `${orders}: side ${i} touches the circle`);
      // the angle between the two sides at vertex i: form(n, m) = −cos of it; 0 at a corner at infinity
      near(-form(P.normals[(i + k - 1) % k], P.normals[i]), Math.cos(orders[i] === I ? 0 : PI / orders[i]), 1e-12, `${orders}: the angle at vertex ${i}`);
    }
    const K = makeKaleidoscope(P, { tight: true, centre: (n) => incentre(n) || [0, 0, 1] });
    assert.equal(K.cusped, true);
    assert.deepEqual(K.ideal, orders.map((m) => m === I));
    near(K.area, (k - 2) * PI - orders.reduce((s, m) => s + (m === I ? 0 : PI / m), 0), 1e-12, `${orders}: the area`);
    near(K.inradius, P.inradius, 1e-9, `${orders}: the largest disc is the one the sides touch`);
    for (let i = 0; i < k; i++) {
      if (!K.ideal[i]) { assert.equal(K.xi[i], null); near(form(K.verts[i], K.verts[i]), -1, 1e-9); continue; }
      const x = K.xi[i], a = K.normals[(i + k - 1) % k], b = K.normals[i];
      // the rim's point: a null vector on both sides
      near(x[0] * x[0] + x[1] * x[1], 1, 1e-12); assert.equal(x[2], 1);
      near(form(x, a), 0, 1e-9, 'on the side before'); near(form(x, b), 0, 1e-9, 'on the side after');
      assert.deepEqual(rimPoint(a, b), x);
      // the point that stands for the corner: on the sheet, TIP_DEPTH from the middle along the ray to the rim's point, in T, a hair from both sides
      const v = K.verts[i];
      near(form(v, v), -1, 1e-6); near(dist([0, 0, 1], v), TIP_DEPTH, 1e-9, 'its depth');
      near(Math.atan2(v[1], v[0]), Math.atan2(x[1], x[0]), 1e-12, 'on the ray');
      for (const n of K.normals) assert.ok(form(v, n) > 0, 'inside T');
      assert.ok(Math.asinh(form(v, a)) < 2e-3 && Math.asinh(form(v, b)) < 2e-3, 'a hair from both sides');
      assert.ok(1 - Math.hypot(...toDisc(v)) < 1e-3, 'less than a thousandth of the radius from the rim');
    }
    // rho and diam are those of the corners in the plane
    let rho = 0;
    K.verts.forEach((v, i) => { if (!K.ideal[i]) rho = Math.max(rho, dist([0, 0, 1], v)); });
    near(K.rho, rho, 1e-12);
  }
  for (const bad of [[2, 2, I], [2, I], [I, I], [2, 3, -I], [2, 3, NaN]]) assert.throws(() => tangentialPolygon(bad), undefined, String(bad));
  // towardRim: a ray from p whose points are s from p, nearing the rim's point
  const p = onSheet([0.3, -0.2, 1.1]), x = [Math.cos(1), Math.sin(1), 1];
  for (const s of [0.5, 2, 6]) near(dist(p, towardRim(p, x, s)), s, 1e-9);
  const far = toKlein(towardRim(p, x, 14));
  assert.ok(Math.hypot(far[0] - x[0], far[1] - x[1]) < 1e-9);
});

test('the search for cells needs no margin: the walk through the middles within a radius finds every one of them', () => {
  for (const orders of [[2, 3, I], [I, I, I], [2, 2, 2, I]]) {
    const K = makeKaleidoscope(tangentialPolygon(orders), { tight: true, centre: (n) => incentre(n) || [0, 0, 1] });
    for (const centre of [[0, 0, 1], onSheet([0.7, 0.4, 1.3]), onSheet([-2.1, 1.3, 2.7])]) {
      const big = K.cellsNear(centre, 5.4);
      for (const R of [0.4, 1.3, 2.6, 3.9]) {
        const got = K.cellsNear(centre, R), want = big.filter((c) => dist(c.mid, centre) <= R + 1e-9);
        assert.equal(got.length, want.length, `${orders} within ${R}`);
        for (const c of got) assert.ok(dist(c.mid, centre) <= R + 1e-9);
        // no cell twice
        const keys = new Set(got.map((c) => c.mid.map((t) => t.toFixed(6)).join()));
        assert.equal(keys.size, got.length, `${orders} within ${R}: a cell twice`);
      }
    }
    // a cell is the set of points nearer to its own middle than to any other: so is the fold's answer
    for (let t = 0; t < 60; t++) {
      const far = 0.3 + 2.4 * Math.abs(Math.sin(0.9 * t)), q = [Math.sinh(far) * Math.cos(2.3 * t + 1), Math.sinh(far) * Math.sin(2.3 * t + 1), Math.cosh(far)], f = K.fold(q), m = onSheet(apply(f.M, [0, 0, 1]));
      for (const n of K.normals) assert.ok(form(f.u, n) > -1e-9, 'the folded point is in T');
      const back = apply(f.M, f.u);
      assert.ok(Math.hypot(back[0] - q[0], back[1] - q[1], back[2] - q[2]) < 1e-8 * (1 + q[2]));
      for (const c of K.cellsNear(q, dist(q, m) + 0.5)) assert.ok(dist(q, c.mid) >= dist(q, m) - 1e-9, 'a nearer middle than its own cell\'s');
    }
  }
});

test('the definitions: a cusp is the letter i in an id and ∞ where it is read; what is not hyperbolic has none', () => {
  for (const c of CASES) {
    const { def, O } = world(c);
    assert.equal(def.id, c.id); assert.equal(def.label, c.name);
    assert.equal(O.K.cusped, true);
    assert.equal(O.features.filter((f) => f && f.ideal).length, c.sig.cones.filter((m) => m === I).length + (c.sig.corners || []).filter((m) => m === I).length, `${c.name}: its points at infinity`);
    for (const f of O.features) if (f && f.ideal) { assert.equal(f.order, I); assert.equal(f.label, f.kind === 'cone' ? '∞' : '∗∞'); }
    assert.equal(defFor(c.sig), def, 'made once');
  }
  assert.equal(defFor({ cones: [2, 2, I] }), null, 'the frieze 22∞ is flat');
  assert.equal(defFor({ cones: [I, I] }), null);
  assert.equal(defFor({ cones: [], corners: [2, 2, I] }), null);
  assert.equal(defFor({ cones: [2, 3, 7] }).id, '237', 'the page\'s own, as it was');
  // the guard on a far corner is for the corners in the plane
  assert.ok(defFor({ cones: [2, 9, I] }), '2 9 ∞');
  assert.equal(defFor({ cones: [2, 99, I] }), null, 'a cone point too far for the search');
  assert.match(world(CASES[0]).def.topology, /cone points of order 2, 3 and a cusp/);
  assert.match(world(CASES[1]).def.topology, /3 cusps/);
  assert.match(world(CASES[4]).def.topology, /corners of order 2, 3, ∞/);
});

test('the tile: its area is the orbifold\'s, its edges are paired, and at a corner on the rim two edges run side by side', () => {
  for (const c of CASES) {
    const { O, D, K } = world(c), n = D.edges.length;
    assert.equal(D.cusped, true);
    assert.equal(n, c.edges, `${c.name}: ${n} edges`);
    near(D.area, O.area, 1e-6, `${c.name}: the area`);
    assert.equal(D.ideal.filter(Boolean).length, c.cusps, `${c.name}: its corners on the rim`);
    assert.deepEqual(D.centre, D.seed, 'the middle is the seed');
    // the pairings: partners, inverse of each other; a mirror is its own
    for (let i = 0; i < n; i++) {
      const e = D.edges[i];
      assert.ok(e.partner >= 0);
      if (e.kind === 'mirror') { assert.equal(e.partner, i); assert.equal(e.motion.kind, 'reflection'); continue; }
      assert.ok(matEquals(D.edges[e.partner].g, inv(e.g), 1e-7), `${c.name}: edge ${i}'s partner`);
      assert.equal(D.edges[e.partner].cls, e.cls);
    }
    for (let i = 0; i < n; i++) {
      // an edge lies on the bisector of the seed and its copy
      const e = D.edges[i], q = onSheet(apply(e.g, D.seed));
      for (const v of [D.verts[i], D.verts[(i + 1) % n]]) if (!D.ideal[D.verts.indexOf(v)]) near(dist(v, D.seed), dist(v, q), 1e-7, `${c.name}: a corner off the bisector`);
    }
    for (let i = 0; i < n; i++) {
      if (!D.ideal[i]) { assert.equal(D.xi[i], null); continue; }
      const x = D.xi[i], before = D.edges[(i + n - 1) % n], after = D.edges[i];
      near(x[0] * x[0] + x[1] * x[1], 1, 1e-12);
      // both edges run to the rim's point, and their pairings keep it
      for (const e of [before, after]) {
        near(form(x, e.normal), 0, 1e-8, `${c.name}: an edge that misses the rim's point`);
        const gx = apply(e.g, x);
        assert.ok(Math.hypot(gx[0] / gx[2] - x[0], gx[1] / gx[2] - x[1]) < 1e-7, `${c.name}: a pairing that moves the rim's point`);
        assert.ok(e.motion.kind === 'parabolic' || e.motion.kind === 'reflection', `${c.name}: ${e.motion.kind} at a corner on the rim`);
      }
      assert.equal(D.angles[i], 0);
      // the point that stands for the corner: in the tile, on the ray from the seed
      near(dist(D.seed, D.verts[i]), TIP_DEPTH, 1e-8);
      assert.ok(D.contains(D.verts[i], 1e-9) && D.contains(towardRim(D.seed, x, 12), 1e-6), `${c.name}: the needle is the tile's all the way`);
    }
    assert.ok(D.body > 0 && D.body < 3 && D.radius >= TIP_DEPTH - 1e-6);
    // points of the tile are nearer to the seed than to any copy of it (the copies within 8)
    const cells = K.cellsNear(D.seed, 8).filter((x) => x.word.length && O.inG(x)), qs = cells.map((x) => onSheet(apply(x.M, D.seed)));
    let k = 0;
    for (let t = 0; t < 300; t++) {
      const w = D.verts.map((_, i) => (0.5 + 0.5 * Math.sin(1.37 * t + 2.1 * i)) ** 3), sum = w.reduce((a, b) => a + b, 0), kl = [0, 0];
      D.poly.forEach((v, i) => { kl[0] += (w[i] / sum) * v[0]; kl[1] += (w[i] / sum) * v[1]; });
      const X = fromKlein(kl[0], kl[1]);
      if (dist(X, D.seed) > 3.5) continue;
      assert.ok(D.contains(X, 1e-9));
      for (const q of qs) assert.ok(dist(X, q) >= dist(X, D.seed) - 1e-7, `${c.name}: a point of the tile nearer to a copy of the seed`);
      k++;
    }
    assert.ok(k > 100);
  }
});

test('the motion round a cusp: a parabolic pairing, from the identity to itself along the horocycles', () => {
  for (const c of CASES) {
    const { D } = world(c);
    D.edges.forEach((e, i) => {
      if (e.motion.kind !== 'parabolic') return;
      const m = e.motion, g = e.g;
      near(det(g), 1, 1e-9); near(g[0] + g[4] + g[8], 3, 1e-9, 'its trace');
      // g = I + A, A³ = 0
      const A3 = mul(mul(m.A, m.A), m.A);
      for (const t of A3) near(t, 0, 1e-9);
      assert.ok(matEquals(parabolicAt(m, 0), [1, 0, 0, 0, 1, 0, 0, 0, 1], 1e-12) && matEquals(parabolicAt(m, 1), g, 1e-12));
      // one group: the motion to s, then to t, is the motion to s + t; and each keeps the form (an isometry)
      const a = parabolicAt(m, 0.3), b = parabolicAt(m, 0.45);
      assert.ok(matEquals(mul(a, b), parabolicAt(m, 0.75), 1e-10));
      const p = onSheet([0.4, -0.7, 1.3]), q = onSheet([-0.2, 0.1, 1.1]);
      near(form(apply(a, p), apply(a, q)), form(p, q), 1e-10);
      // it keeps the cusp, and every point goes along its horocycle: form(x, xi) stays
      const x = D.xi.find((v, j) => v && (j === i || j === (i + 1) % D.edges.length));
      for (const s of [0.2, 0.6, 1]) { const h = parabolicAt(m, s); near(form(apply(h, p), x), form(p, x), 1e-9, 'off its horocycle'); }
      // in space: the 4 x 4 motion ends as the pairing, on the paper
      const M = motionAt(D, i, 1), u = apply(g, p);
      near(M[0] * p[0] + M[1] * p[1] + M[3] * p[2], u[0], 1e-9); near(M[12] * p[0] + M[13] * p[1] + M[15] * p[2], u[2], 1e-9);
      for (const s of [0, 0.3, 0.7, 1]) assert.ok(finite(motionAt(D, i, s, 0.01)));
    });
    const kinds = new Set(D.edges.map((e) => e.motion.kind));
    assert.equal(kinds.has('parabolic'), c.sig.cones.includes(I), `${c.name}: a cusp has a parabolic pairing, a mirror's corner at infinity none`);
  }
});

test('the marked points: the cone points and corners as before, and one point for each corner on the rim', () => {
  for (const c of CASES) {
    const { O, D } = world(c), pts = tilePoints(D), far = pts.filter((p) => p.ideal);
    assert.equal(far.length, c.cusps, `${c.name}`);
    for (const p of far) {
      assert.equal(p.order, I);
      assert.ok(O.features[p.vertex] && O.features[p.vertex].ideal);
      assert.ok(D.verts.includes(p.p), 'the tile\'s point that stands for it');
    }
    for (const p of pts) if (!p.ideal) { assert.ok(Number.isFinite(p.order) && D.contains(p.p, 1e-7)); near(form(p.p, p.p), -1, 1e-8); }
  }
  const labels = (c) => tilePoints(world(c).D).map((p) => p.label).sort().join(' ');
  assert.equal(labels(CASES[0]), '2 3 ∞');
  assert.equal(labels(CASES[4]), '∗2 ∗3 ∗∞');
  assert.equal(labels(CASES[6]), '2 2 ∗∞');
});

test('the mesh: counter-clockwise, in the tile, whole along the creases, and its needles have rows', () => {
  for (const c of CASES) {
    const { D } = world(c);
    for (const density of [1, 3, 8, 22]) {
      const M = meshOf(c, density), nv = M.n, hyp = (v) => [M.X[3 * v], M.X[3 * v + 1], M.X[3 * v + 2]];
      assert.ok(finite(M.X) && finite(M.uv) && M.tri.length > 0);
      let area = 0;
      const count = new Map();
      for (let t = 0; t < M.tri.length; t += 3) {
        const a = M.tri[t], b = M.tri[t + 1], cc = M.tri[t + 2], A = toKlein(hyp(a)), B = toKlein(hyp(b)), C = toKlein(hyp(cc));
        const cr = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
        assert.ok(cr > 0, `${c.name} at ${density}: a triangle the wrong way round, or of no area`);
        // its hyperbolic area: π less its angles
        const ang = (p, q, r) => { const cp = -form(q, p), cq = -form(q, r), u = [p[0] - cp * q[0], p[1] - cp * q[1], p[2] - cp * q[2]], w = [r[0] - cq * q[0], r[1] - cq * q[1], r[2] - cq * q[2]]; return Math.acos(Math.max(-1, Math.min(1, form(u, w) / Math.sqrt(form(u, u) * form(w, w))))); };
        const P = hyp(a), Q = hyp(b), R = hyp(cc);
        area += PI - ang(Q, P, R) - ang(P, Q, R) - ang(P, R, Q);
        for (let e = 0; e < 3; e++) { const u = M.tri[t + e], w = M.tri[t + ((e + 1) % 3)], key = u < w ? u * nv + w : w * nv + u; count.set(key, (count.get(key) || 0) + 1); }
      }
      // all of the tile but the ends of its needles (an edge of the mesh is a geodesic, so nothing else is cut off)
      assert.ok(area <= D.area + 1e-6 && area > D.area - 3e-3 * c.cusps, `${c.name} at ${density}: the mesh's area ${area} of ${D.area}`);
      for (let v = 0; v < nv; v++) assert.ok(D.contains(hyp(v), 1e-7 * (1 + M.X[3 * v + 2])), `${c.name} at ${density}: a vertex outside the tile`);
      // whole: an edge has two triangles, or lies on the outline: on an edge of the tile, or across the end of a needle
      const deep = Math.cosh(D.body + NEEDLE_DEEP - 0.6);
      let longest = 0;
      for (const [key, n] of count) {
        assert.ok(n <= 2, `${c.name} at ${density}: an edge of three triangles`);
        if (n !== 1) continue;
        const u = Math.floor(key / nv), w = key % nv, P = hyp(u), Q = hyp(w);
        const onEdge = D.edges.some((e) => Math.abs(form(P, e.normal)) < 1e-6 * (1 + P[2]) && Math.abs(form(Q, e.normal)) < 1e-6 * (1 + Q[2]));
        const atEnd = -form(P, D.seed) > deep && -form(Q, D.seed) > deep;
        assert.ok(onEdge || atEnd, `${c.name} at ${density}: a crack in the mesh`);
        // down a needle the outline goes by rows: from 2 beyond the tile's corners in the plane no chord is longer than a step
        if (onEdge && Math.min(-form(P, D.seed), -form(Q, D.seed)) > Math.cosh(D.body + 2.4)) longest = Math.max(longest, dist(P, Q));
      }
      assert.ok(longest > 0 && longest < NEEDLE_STEP + 0.02, `${c.name} at ${density}: a chord of ${longest.toFixed(3)} down a needle`);
      // the outline, edge by edge: finite, on its edge, from one corner to the next
      assert.equal(M.boundary.length, D.edges.length);
      for (const b of M.boundary) {
        assert.ok(finite(b.X) && b.X.length >= 6);
        for (let i = 0; i < b.X.length; i += 3) near(form([b.X[i], b.X[i + 1], b.X[i + 2]], D.edges[b.edge].normal) / (1 + b.X[i + 2]), 0, 1e-3, `${c.name}: the outline off its edge`);
      }
      for (const cr of M.creases) assert.ok(finite(cr.X));
    }
    // the same along a side from either end: a cell and its mirror image share their vertices there (no vertex of a crease is alone)
    const K = world(c).K, F = fineCell(K, 8), G = fineCell(K, 8);
    assert.equal(F, G, 'made once');
    for (const p of F.P) assert.ok(p[0] * p[0] + p[1] * p[1] < 1, 'no vertex on the rim');
  }
});

test('the fold: finite from flat to closed, and the closed pillow joins along its glued edges', () => {
  for (const c of CASES) {
    const { O, D } = world(c), M = meshOf(c, 22), F = createFold(O, D, M), pos = new Float32Array(3 * M.n);
    for (const t of [0, 0.2, 0.5, 0.8, 1]) {
      F.fill(t, pos);
      assert.ok(finite(pos), `${c.name} at ${t}`);
      for (let v = 0; v < M.n; v++) assert.ok(Math.hypot(pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]) < 1, `${c.name} at ${t}: a point outside the ball`);
    }
    // flat at 0: the Poincaré disc's picture of the tile
    F.fill(0, pos);
    for (let v = 0; v < M.n; v += 7) { near(pos[3 * v], M.uv[2 * v], 1e-6); near(pos[3 * v + 1], M.uv[2 * v + 1], 1e-6); near(pos[3 * v + 2], 0, 1e-6); }
    if (F.still) { assert.equal(O.kaleidoscope, true, `${c.name}: only a kaleidoscope does not fold`); continue; }
    // closed at 1: a point of a cut edge and its partner's point are one point
    const pose = F.poser(1), a = [0, 0, 0], b = [0, 0, 0];
    for (const bd of M.boundary) {
      const e = D.edges[bd.edge];
      if (e.kind === 'mirror') continue;
      const gi = inv(e.g);
      for (let i = 0; i < bd.X.length; i += 9) {
        const x = [bd.X[i], bd.X[i + 1], bd.X[i + 2]], y = onSheet(apply(gi, x));
        pose(x, bd.piece[i / 3], F.heightOf(x, bd.piece[i / 3]), a);
        const pc = M.pieceOf(y);
        pose(y, pc, F.heightOf(y, pc), b);
        assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 2e-5, `${c.name}: the closed surface is open along a glued edge`);
      }
    }
    // the puff: something in the middle; down a cusp's needle it falls away as the needle narrows. (A mirror's
    // corner at infinity is another thing: the mirror is the pillow's open rim, and there the two leaves stand
    // apart by more than the needle is wide: a fin, not a horn. Its height is only held to be finite, above.)
    let top = 0;
    for (let v = 0; v < M.n; v++) top = Math.max(top, F.heights[v]);
    assert.ok(top > 0.1 * O.K.inradius);
    if (O.features.some((f) => f && f.ideal && f.kind !== 'cone')) continue;
    for (let v = 0; v < M.n; v++) {
      const deep = -form([M.X[3 * v], M.X[3 * v + 1], M.X[3 * v + 2]], D.seed);
      if (deep > Math.cosh(D.body + 4)) assert.ok(F.heights[v] < 0.1 * top, `${c.name}: a needle that stays plump`);
      if (deep > Math.cosh(D.body + 6)) assert.ok(F.heights[v] < 0.02 * top, `${c.name}: a needle that stays plump to its end`);
    }
  }
});

test('the pattern: the rows round the points of the rim, each copy grown by its own need, none turned over', () => {
  for (const c of CASES) {
    const { O, D } = world(c), plan = buildPlan(O, D), copies = plan.copies;
    assert.ok(copies.length > 40 && copies.length < 9000, `${c.name}: ${copies.length} copies`);
    // each copy is its parent's across an edge; no two are one
    const keys = new Set();
    for (const cp of copies) {
      keys.add(toDisc(cp.centre).map((t) => t.toFixed(7)).join());
      if (cp.parent < 0) continue;
      assert.ok(matEquals(cp.g, mul(copies[cp.parent].g, D.edges[cp.edge].g), 1e-9));
      assert.equal(cp.depth, copies[cp.parent].depth + 1);
      // shown: its middle within the rim, or a needle of it NEEDLE long in the picture
      const d = toDisc(cp.centre);
      let long = 0;
      for (const x of D.xi) { if (!x) continue; const y = apply(cp.g, x); long = Math.max(long, Math.hypot(y[0] / y[2] - d[0], y[1] / y[2] - d[1])); }
      assert.ok(cp.r <= plan.rim + 1e-12 || long >= NEEDLE - 1e-12, `${c.name}: a copy that should not be shown`);
    }
    assert.equal(keys.size, copies.length, `${c.name}: a copy twice`);
    // round a cusp the copies stand in a row: the parabolic pairing's powers, a dozen each way at least
    const par = D.edges.find((e) => e.motion.kind === 'parabolic');
    if (par) {
      const at = new Set(copies.map((cp) => cp.centre.map((t) => t.toFixed(5)).join()));
      for (const g0 of [par.g, inv(par.g)]) {
        let g = [1, 0, 0, 0, 1, 0, 0, 0, 1], k = 0;
        for (; k < 80; k++) { g = mul(g, g0); if (!at.has(onSheet(apply(g, D.centre)).map((t) => t.toFixed(5)).join())) break; }
        assert.ok(k >= 12, `${c.name}: the row round the cusp stops after ${k}`);
      }
    }
    const T = buildTiling(O, D, plan, { tileMesh: meshOf(c, 22) });
    assert.ok(T.n <= MAX_VERTICES_RIM, `${c.name}: ${T.n} vertices`);
    near(T.tolerance, 1e-3, 1e-12, `${c.name}: the meshes fit without loosening`);
    assert.ok(T.rims && T.rims.length === copies.length && T.rims[0] === null);
    // each copy's level strays by no more than its tolerance, where a level does
    for (let k = 1; k < copies.length; k += 9) {
      const L = T.levels[T.level[k]];
      if (T.level[k] < T.levels.length - 1) assert.ok(strayOf(L, copies[k].g) <= T.tolerance * Math.max(0.35, copies[k].r) + 1e-12, `${c.name}: copy ${k} strays`);
    }
    // each copy's grown outline: outward, by GROW_MOST at most twice (a corner), and in the picture by little
    for (let k = 1; k < copies.length; k += 5) {
      const L = T.levels[T.level[k]], G = T.rims[k], g = copies[k].g;
      assert.ok(finite(G.X) && finite(G.uv) && G.most <= 2 * GROW_MOST + 1e-12);
      const again = grownOutline(D, L, g);
      assert.deepEqual(again.X, G.X);
      for (let j = 0; j < G.v.length; j++) {
        const v = G.v[j], x = [L.X0[3 * v], L.X0[3 * v + 1], L.X0[3 * v + 2]], y = [G.X[3 * j], G.X[3 * j + 1], G.X[3 * j + 2]];
        for (const e of D.edges) if (Math.abs(form(x, e.normal)) < 1e-7 * (1 + x[2])) assert.ok(form(y, e.normal) <= 1e-7 * (1 + y[2]), `${c.name}: an outline grown inward`);
        const a = toDisc(apply(g, x)), b = toDisc(apply(g, y));
        assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.02, `${c.name}: copy ${k} is grown by ${Math.hypot(a[0] - b[0], a[1] - b[1]).toFixed(4)} of the radius`);
      }
    }
    for (const u of [0, 0.02, 0.2, 0.6, 1]) { mapTiling(T, u); assert.ok(finite(T.pos), `${c.name} at ${u}`); assert.ok(T.frame && T.frame.radius > 0); }
    // the frame: the tile's own disc alone, the whole disc of the plane at the end
    mapTiling(T, 0);
    near(T.frame.radius, T.discs[0][2], 1e-12); near(T.frame.center[0], T.discs[0][0], 1e-12);
    mapTiling(T, 1);
    near(T.frame.radius, 1, 1e-12); near(T.frame.center[0], 0, 1e-12); near(T.frame.center[1], 0, 1e-12);
    assert.deepEqual(rimFrame([0.3, -0.1, 0.6], [1, 0, 0]), [0.3, -0.1, 0.6, 0]);
    assert.deepEqual(rimFrame([0.3, -0.1, 0.6], [1, 0.5, 0.2]).map((t) => +t.toFixed(9)), [0.15, -0.05, 0.8, 0.5]);
    // at the end every copy lies in the disc, and none of its triangles is turned over: a copy that keeps the
    // orientation is counter-clockwise in the picture, one that turns it over clockwise. (A triangle many times
    // longer than wide can stand the other way round where the picture bends: the pattern names its corners as the
    // picture has them, T.turned of them, a small share.)
    assert.ok(T.turned < 0.08 * T.m, `${c.name}: ${T.turned} of ${T.m} triangles had to be named the other way round`);
    let turned = 0, seen = 0;
    for (let k = 0; k < copies.length; k++) {
      const flip = det(copies[k].g) < 0, o = T.off[k];
      for (let t = 3 * T.toff[k]; t < 3 * T.toff[k + 1]; t += 3) {
        const a = T.tri[t], b = T.tri[t + 1], cc = T.tri[t + 2];
        const cr = (T.pos[3 * b] - T.pos[3 * a]) * (T.pos[3 * cc + 1] - T.pos[3 * a + 1]) - (T.pos[3 * b + 1] - T.pos[3 * a + 1]) * (T.pos[3 * cc] - T.pos[3 * a]);
        // (the positions are single floats: a triangle some hundred-thousandths of the radius across has no way round left in them)
        if (Math.abs(cr) < 1e-9) continue;
        seen++;
        if ((cr > 0) === flip) turned++;
        assert.ok(a >= o && a < T.off[k + 1]);
      }
      for (let v = o; v < T.off[k + 1]; v += 3) assert.ok(Math.hypot(T.pos[3 * v], T.pos[3 * v + 1]) < 1 + 1e-6, `${c.name}: copy ${k} outside the disc`);
    }
    assert.ok(seen > 1000);
    assert.ok(turned <= 2, `${c.name}: ${turned} of ${seen} triangles turned over`);
    // the words of the first layer name the motion round the cusp
    const words = new Set();
    for (let i = 1; i < 400; i++) words.add(planCaption(plan, (i / 400) * plan.T));
    assert.equal(words.has('slides round the cusp ∞'), !!par, `${c.name}`);
  }
});

test('the print: baked in a blink, and the group\'s own across every pairing, the parabolic one too', () => {
  for (const c of [CASES[0], CASES[1], CASES[4], CASES[6]]) {
    const { O, D } = world(c), t0 = performance.now(), P = bakePrint(O, D, { size: 256 });
    assert.ok(performance.now() - t0 < 4000, `${c.name}: the print took ${(performance.now() - t0).toFixed(0)} ms`);
    assert.equal(P.mode, 3); assert.ok(P.discs > 100 && P.discs < 200000, `${c.name}: ${P.discs} discs`);
    let dark = 0;
    for (const t of P.tex.data) if (t < 128) dark++;
    assert.ok(dark > 0.002 * P.tex.data.length && dark < 0.6 * P.tex.data.length, `${c.name}: the dark share of the texture`);
    // a point and its copy across an edge have the same print
    for (const e of D.edges) {
      for (const q of [[0.05, 0.02], [-0.08, 0.11], [0.12, -0.06]]) {
        const p = onSheet([2 * q[0] / (1 - q[0] * q[0] - q[1] * q[1]), 2 * q[1] / (1 - q[0] * q[0] - q[1] * q[1]), (1 + q[0] * q[0] + q[1] * q[1]) / (1 - q[0] * q[0] - q[1] * q[1])]);
        const y = apply(e.g, p), d = toDisc(y);
        if (Math.hypot(d[0], d[1]) > 0.8) continue;
        // (a signed distance is a length of the picture: it scales by the picture's own scale at the two points)
        const s0 = printSd(O, q), s1 = printSd(O, d), k = (1 + p[2]) / (1 + y[2]);
        assert.ok(Math.sign(s0) === Math.sign(s1) || Math.abs(s0) < 1e-6, `${c.name}: the print is not the group's`);
        if (Math.abs(s0) < 0.03) near(s1, s0 * k, 0.25 * Math.abs(s0) * k + 1e-6, `${c.name}: the print's distance across a pairing`);
      }
    }
  }
});
