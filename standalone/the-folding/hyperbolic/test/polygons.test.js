// Any orbifold that is a kaleidoscope's cell doubled (Tue 8 Dec 2026, for the Fenchel–Nielsen page's Unfold on a
// hyperbolic surface): the polygon with given angles whose sides touch one circle, its fine triangulation with five
// corners and more, the definitions made from a signature, and that the tile, the mesh, the fold, the pattern and the
// print of such an orbifold hold what the page's four hold.
import test from 'node:test';
import assert from 'node:assert/strict';
import { form, apply, inv, dist, angleAt, toKlein } from '../src/h2.js';
import { tangentialPolygon, trianglePolygon, polygonVertices, makeKaleidoscope } from '../src/kaleido.js';
import { ORBIFOLDS, BY_ID, buildOrbifold, defFor, RHO_MOST } from '../src/orbifolds.js';
import { buildDomain, tilePoints } from '../src/domain.js';
import { buildMesh, fineCell } from '../src/mesh.js';
import { createFold } from '../src/fold.js';
import { buildPlan, buildTiling, mapTiling } from '../src/tiling.js';
import { bakePrint, printDiscs, printBox, BOX_WHOLE } from '../src/print.js';

const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ''} ${a} vs ${b}`);
const PI = Math.PI;

test('the polygon whose sides touch one circle: its angles, its circle, its sides in order', () => {
  for (const orders of [[2, 3, 7], [7, 3, 2], [3, 3, 4], [2, 2, 2, 3], [3, 3, 3, 3], [2, 3, 2, 3], [2, 2, 2, 2, 2], [2, 2, 2, 2, 2, 2], [2, 3, 4, 5, 6], [4, 8, 2], [3, 3, 2, 2, 2]]) {
    const P = tangentialPolygon(orders), k = orders.length, V = polygonVertices(P.normals);
    assert.equal(P.normals.length, k);
    assert.deepEqual(P.orders, orders);
    for (let i = 0; i < k; i++) {
      near(angleAt(V[(i + k - 1) % k], V[i], V[(i + 1) % k]), PI / orders[i], 1e-12, `${orders}: the angle at vertex ${i}`);
      near(form(P.normals[i], P.normals[i]), 1, 1e-12, 'a unit normal');
      near(Math.asinh(form([0, 0, 1], P.normals[i])), P.inradius, 1e-12, `${orders}: side ${i} touches the circle`);
      // the polygon is convex and its sides go round counter-clockwise: every vertex is on the inner side of every side
      for (let j = 0; j < k; j++) assert.ok(form(V[j], P.normals[i]) > -1e-9, `${orders}: vertex ${j} inside side ${i}`);
      // side i runs from vertex i to vertex i + 1
      near(form(V[i], P.normals[i]), 0, 1e-9); near(form(V[(i + 1) % k], P.normals[i]), 0, 1e-9);
    }
    near(Math.atan2(V[0][1], V[0][0]), 0, 1e-12, 'vertex 0 lies along +x');
    assert.doesNotThrow(() => makeKaleidoscope(P), 'a kaleidoscope takes it');
  }
  // three angles have one triangle: its sides are trianglePolygon's
  const a = polygonVertices(tangentialPolygon([7, 2, 3]).normals), b = polygonVertices(trianglePolygon(7, 2, 3).normals);
  for (let i = 0; i < 3; i++) near(dist(a[i], a[(i + 1) % 3]), dist(b[i], b[(i + 1) % 3]), 1e-12, 'the same triangle');
  // not a hyperbolic polygon, or not a polygon
  // (a corner at infinity is a polygon's since Fri 11 Dec 2026: test/cusps.test.js)
  for (const bad of [[2, 3, 6], [3, 3, 3], [2, 2, 2, 2], [2, 3, 5], [2, 3], [2, 3, 1], [2, 2, Infinity], [2, 3, NaN]]) assert.throws(() => tangentialPolygon(bad), undefined, String(bad));
});

test('five corners and more: the fan about the middle is a triangulation of the cell, the same along a side from either end', () => {
  for (const orders of [[2, 2, 2, 2, 2], [2, 2, 2, 2, 2, 2], [2, 3, 4, 5, 6], [3, 3, 2, 2, 2], [2, 2, 2, 2, 2, 2, 2]]) {
    const K = makeKaleidoscope(tangentialPolygon(orders), { tight: true, centre: () => [0, 0, 1] }), k = K.k;
    for (const N of [1, 2, 5, 9]) {
      const F = fineCell(K, N);
      assert.equal(F.P.length, 1 + (k * N * (N + 1)) / 2, `${orders} at ${N}: the points`);
      assert.equal(F.tri.length, k * N * N, `${orders} at ${N}: the triangles`);
      assert.equal(fineCell(K, N), F, 'made once');
      // every triangle counter-clockwise, none of no area, and together they are the cell (areas in the Klein picture)
      let sum = 0;
      for (const t of F.tri) {
        const a = F.P[t[0]], b = F.P[t[1]], c = F.P[t[2]], cr = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        assert.ok(cr > 1e-12, `${orders} at ${N}: a triangle of no area, or the wrong way round`);
        sum += cr / 2;
      }
      const V = K.verts.map((v) => toKlein(v));
      let whole = 0;
      for (let i = 0; i < k; i++) whole += (V[i][0] * V[(i + 1) % k][1] - V[i][1] * V[(i + 1) % k][0]) / 2;
      near(sum, whole, 1e-12, `${orders} at ${N}: the cell's area`);
      // every point in the cell; the outer ring on the sides, and a side's points the same read from either end
      for (const p of F.H) for (const n of K.normals) assert.ok(form(p, n) > -1e-9);
      const ring = F.P.slice(1 + (k * N * (N - 1)) / 2);
      assert.equal(ring.length, k * N);
      for (let i = 0; i < k; i++) {
        const a = V[i], b = V[(i + 1) % k];
        for (let m = 0; m <= N; m++) {
          const p = ring[(i * N + m) % (k * N)], q = ring[(i * N + N - m) % (k * N)];
          const s = Math.hypot(p[0] - a[0], p[1] - a[1]), t = Math.hypot(q[0] - b[0], q[1] - b[1]);
          near(s, t, 1e-12, `${orders}: side ${i}, step ${m}`);
          near((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0]), 0, 1e-12, 'on the side');
        }
      }
    }
  }
});

test('the search for cells keeps to what it needs for the new polygons, and to what it always did for the page\'s four', () => {
  for (const def of ORBIFOLDS) { const K = buildOrbifold(def).K; assert.equal(K.margin, K.diam, `${def.id}: as it was`); assert.ok(K.rho > 0 && K.rho <= K.diam + 1e-12); }
  const K = buildOrbifold(defFor({ cones: [2, 2, 2, 2, 2] })).K;
  assert.equal(K.margin, K.rho);
  assert.ok(K.rho < 0.75 * K.diam, `a cell lies within ${K.rho} of its middle, and is ${K.diam} across`);
  // every cell whose middle is in the disc is found, with the lesser margin too: as many as the disc's area holds
  const got = K.cellsNear([0, 0, 1], 4.5), ids = new Set(got.map((c) => Math.round(c.mid[0] * 1e6) + ',' + Math.round(c.mid[1] * 1e6)));
  assert.equal(ids.size, got.length, 'each cell once');
  for (const c of got) assert.ok(dist(c.mid, [0, 0, 1]) <= 4.5 + 1e-9);
  const wide = makeKaleidoscope(tangentialPolygon([2, 2, 2, 2, 2]), { centre: () => [0, 0, 1] });
  assert.equal(wide.margin, wide.diam);
  assert.equal(wide.cellsNear([0, 0, 1], 4.5).length, got.length, 'the same cells as the wider search finds');
});

test('the definition of an orbifold by its signature: the page\'s own four, the new ones, and what is no doubled cell', () => {
  // the page's own, whichever way round the orders are given
  assert.equal(defFor({ cones: [2, 3, 7] }), BY_ID.get('237'));
  assert.equal(defFor({ cones: [7, 2, 3] }), BY_ID.get('237'));
  assert.equal(defFor({ cones: [2, 2, 2, 3] }), BY_ID.get('2223'));
  assert.equal(defFor({ cones: [2, 3, 2, 2] }), BY_ID.get('2223'));
  assert.equal(defFor({ cones: [3], corners: [4] }), BY_ID.get('3*4'));
  assert.equal(defFor({ cones: [], corners: [3, 7, 2] }), BY_ID.get('*237'));
  assert.equal(defFor({ cones: [2, 3, 7] }), defFor({ cones: [2, 3, 7] }), 'made once');
  // made here: [what is asked, the cell's orders, its glued sides, its marked points]
  const cases = [
    [{ cones: [3, 3, 4] }, [3, 3, 4], '111', ['3', '3', '4']],
    [{ cones: [3, 3, 3, 3] }, [3, 3, 3, 3], '1111', ['3', '3', '3', '3']],
    [{ cones: [2, 3, 2, 3] }, [2, 3, 2, 3], '1111', ['2', '3', '2', '3']],
    [{ cones: [2, 2, 2, 2, 2] }, [2, 2, 2, 2, 2], '11111', ['2', '2', '2', '2', '2']],
    [{ cones: [2, 3, 13] }, [2, 3, 13], '111', ['2', '3', '13']],
    [{ cones: [], corners: [2, 2, 2, 3] }, [2, 2, 2, 3], '0000', ['∗2', '∗2', '∗2', '∗3']],
    [{ cones: [], corners: [2, 4, 5] }, [2, 4, 5], '000', ['∗2', '∗4', '∗5']],
    // a cone point inside a mirror with one corner: the line ends on the corner (its angle halved) and between corners
    [{ cones: [4], corners: [3] }, [4, 6, 2], '101', ['4', '∗3', null]],
    // ... with two corners: on both
    [{ cones: [2], corners: [2, 3] }, [2, 4, 6], '101', ['2', '∗2', '∗3']],
    // two cone points and a mirror with no corner: both ends between corners
    [{ cones: [2, 3], corners: [] }, [2, 3, 2, 2], '1101', ['2', '3', null, null]],
    [{ cones: [3, 3, 3], corners: [] }, [3, 3, 3, 2, 2], '11101', ['3', '3', '3', null, null]],
    // two corners alike: one on each copy of the cell
    [{ cones: [3, 3], corners: [2, 2] }, [3, 3, 2, 2, 2], '11001', ['3', '3', null, '∗2', null]],
    // three corners, two alike: the line through the odd one
    [{ cones: [5], corners: [2, 3, 2] }, [5, 6, 2, 2], '1001', ['5', '∗3', '∗2', null]],
  ];
  for (const [ask, orders, glued, feats] of cases) {
    const def = defFor(ask), name = JSON.stringify(ask);
    assert.ok(def, name);
    assert.ok(!ORBIFOLDS.includes(def), `${name}: made here`);
    const O = buildOrbifold(def);
    assert.deepEqual(O.K.orders, orders, `${name}: the cell`);
    assert.equal(O.glued.map((g) => (g ? 1 : 0)).join(''), glued, `${name}: the glued sides`);
    assert.deepEqual(O.features.map((f) => (f ? f.label : null)), feats, `${name}: the marked points`);
    assert.equal(O.kaleidoscope, !glued.includes('1'));
    near(O.area, O.K.area * (O.kaleidoscope ? 1 : 2), 1e-12);
    assert.deepEqual(O.seedOf(def.presets[0]), [0, 0, 1], `${name}: the seed stands on the middle of the circle the sides touch`);
    assert.ok(O.clearance(O.seedOf(def.presets[0])) > 0.05, `${name}: clear of the mirrors and the cone points`);
    // the orbifold's area by its signature: 2π (−χ)
    const chi = 2 - (ask.corners ? 1 : 0) - ask.cones.reduce((s, m) => s + 1 - 1 / m, 0) - (ask.corners || []).reduce((s, m) => s + (1 - 1 / m) / 2, 0);
    near(O.area, -2 * PI * chi, 1e-9, `${name}: the area`);
  }
  // no doubled cell, or not hyperbolic, or not an orbifold of this kind
  for (const ask of [
    { cones: [2, 3, 6] }, { cones: [2, 2, 2, 2] }, { cones: [2, 3, 5] }, { cones: [2, 3] }, { cones: [] },
    { cones: [], corners: [2, 3, 6] }, { cones: [], corners: [2, 2] }, { cones: [3], corners: [3] }, { cones: [4], corners: [2] }, { cones: [2, 2], corners: [] },
    { cones: [2], corners: [2, 3, 4] },                            // (its corners lie evenly about no line)
    { cones: [2, 3, null] }, { cones: [2, 3, 1] }, { cones: [2, 3, 7.5] }, { cones: [2, 3, 100] }, { cones: [2], corners: [null] }, { cones: 'x' },
  ]) assert.equal(defFor(ask), null, JSON.stringify(ask));
  // a cell that reaches too far is not made: the cells to look through would be without number
  assert.equal(defFor({ cones: [2, 2, 2, 2, 60] }), null);
  assert.ok(defFor({ cones: [2, 3, 30] }), 'a triangle with a far corner is small enough');
  assert.equal(RHO_MOST, 2.6);
  // (what the bound leaves out, and what it keeps)
  for (const [cones, made] of [[[2, 3, 50], true], [[2, 3, 51], false], [[2, 2, 2, 20], true], [[2, 2, 2, 21], false], [[2, 2, 2, 2, 12], true], [[2, 2, 2, 2, 13], false], [[9, 9, 9, 9], true]]) {
    assert.equal(!!defFor({ cones }), made, `${cones.join(' ')}: ${made ? 'made' : 'not made'}`);
  }
});

const MADE = [
  { cones: [3, 3, 4] }, { cones: [3, 3, 3, 3] }, { cones: [2, 2, 3, 3] }, { cones: [2, 2, 2, 2, 2] }, { cones: [2, 2, 2, 2, 2, 2] }, { cones: [2, 3, 4, 5, 6] },
  { cones: [], corners: [2, 2, 2, 3] }, { cones: [], corners: [2, 2, 2, 2, 2] },
  { cones: [4], corners: [3] }, { cones: [2], corners: [2, 3] }, { cones: [2, 3], corners: [] }, { cones: [3, 3], corners: [2, 2] }, { cones: [5], corners: [2, 3, 2] },
];
for (const ask of MADE) {
  const def = defFor(ask);
  test(`${def.id}: its tile, its mesh, its fold, its pattern and its print`, () => {
    const O = buildOrbifold(def), K = O.K, D = buildDomain(O, O.seedOf(def.presets[0]));
    // the tile: the orbifold's area, its edges paired, none of no length
    near(D.area, O.area, 1e-8, 'the tile\'s area');
    for (let i = 0; i < D.edges.length; i++) {
      const e = D.edges[i];
      assert.ok(dist(D.verts[i], D.verts[(i + 1) % D.verts.length]) > 1e-3, 'an edge of no length');
      if (e.kind === 'mirror') assert.equal(e.partner, i); else assert.equal(D.edges[e.partner].partner, i);
    }
    if (O.kaleidoscope) assert.equal(D.edges.length, K.k, 'a kaleidoscope\'s tile is its cell');
    // (the envelope: the cell and a flap over each glued side, two edges a flap, fewer where a cone point of order 2 makes two of them one)
    else assert.ok(D.edges.length >= K.k && D.edges.length <= 2 * K.k, `${D.edges.length} edges`);
    // the marked points: every feature of the cell is on the tile
    const pts = tilePoints(D);
    for (let i = 0; i < K.k; i++) if (O.features[i]) assert.ok(pts.some((p) => p.vertex === i), `the point of vertex ${i}`);
    // the mesh: counter-clockwise triangles whose areas add up to the tile's; pieces in a tree
    const M = buildMesh(O, D, { density: 10 });
    let area = 0;
    const P = (v) => [M.X[3 * v], M.X[3 * v + 1], M.X[3 * v + 2]];
    for (let t = 0; t < M.tri.length; t += 3) {
      const a = P(M.tri[t]), b = P(M.tri[t + 1]), c = P(M.tri[t + 2]);
      const ka = [a[0] / a[2], a[1] / a[2]], kb = [b[0] / b[2], b[1] / b[2]], kc = [c[0] / c[2], c[1] / c[2]];
      const cr = (kb[0] - ka[0]) * (kc[1] - ka[1]) - (kb[1] - ka[1]) * (kc[0] - ka[0]);
      assert.ok(cr > -1e-12, 'a triangle the wrong way round');
      if (cr > 1e-14) area += PI - angleAt(c, a, b) - angleAt(a, b, c) - angleAt(b, c, a);
    }
    near(area, O.area, 5e-5, 'the mesh\'s area');
    assert.equal(M.creases.length, M.pieces.length - 1);
    for (const pc of M.pieces) assert.ok(pc.depth >= 0);
    for (let v = 0; v < M.n; v++) assert.ok(D.contains(P(v), 1e-7));
    // the fold: flat at 0; at 1 the seams are closed and every vertex is where the kaleidoscope's own fold puts it
    const F = createFold(O, D, M), pos = new Float32Array(3 * M.n);
    F.fill(0, pos);
    for (let v = 0; v < M.n; v++) { near(pos[3 * v], M.uv[2 * v], 1e-6); near(pos[3 * v + 1], M.uv[2 * v + 1], 1e-6); near(pos[3 * v + 2], 0, 1e-7); }
    if (O.kaleidoscope) { assert.ok(F.still); assert.equal(F.duration, 0); }
    else {
      const pose1 = F.poser(1);
      let worst = 0;
      for (const b of M.boundary) {
        const e = D.edges[b.edge];
        if (e.kind !== 'cut') continue;
        const gi = inv(e.g);
        for (let i = 0; i < b.piece.length; i++) {
          const x = [b.X[3 * i], b.X[3 * i + 1], b.X[3 * i + 2]], y = apply(gi, x);
          const a = pose1(x, b.piece[i], F.heightOf(x, b.piece[i])), pj = M.pieceOf(y), c = pose1(y, pj, F.heightOf(y, pj)), cl = F.closed(x);
          worst = Math.max(worst, Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]), Math.hypot(a[0] - cl[0], a[1] - cl[1], a[2] - cl[2]));
        }
      }
      assert.ok(worst < 1e-6, `a seam is open by ${worst}`);
      F.fill(1, pos);
      for (let v = 0; v < M.n; v++) {
        const cl = F.closed(P(v));
        assert.ok(Math.hypot(pos[3 * v] - cl[0], pos[3 * v + 1] - cl[1], pos[3 * v + 2] - cl[2]) < 2e-5, `vertex ${v} is not on the closed shape`);
      }
      for (const t of [0.2, 0.5, 0.8]) { F.fill(t, pos); for (let i = 0; i < pos.length; i++) assert.ok(Number.isFinite(pos[i])); }
    }
    // the pattern: the copies out to the rim, every one a copy of the tile in the paper when all are made
    const plan = buildPlan(O, D), T = buildTiling(O, D, plan, { tileMesh: M });
    assert.ok(plan.copies.length >= 20 && plan.copies.length <= 9000, `${plan.copies.length} copies`);
    assert.ok(plan.T > 0 && plan.layers >= 2);
    mapTiling(T, 1);
    assert.equal(T.shown, plan.copies.length);
    for (let i = 0; i < T.pos.length; i += 3) { assert.ok(Number.isFinite(T.pos[i] + T.pos[i + 1])); assert.ok(Math.abs(T.pos[i + 2]) < 1e-9); assert.ok(T.pos[i] * T.pos[i] + T.pos[i + 1] * T.pos[i + 1] < 1); }
    near(T.frame.radius, 1, 0.02, 'the whole pattern fills the disc');
    mapTiling(T, 0.4);
    for (let i = 0; i < T.pos.length; i++) assert.ok(Number.isFinite(T.pos[i]));
    // the print: baked, and both tones on the tile
    const pr = bakePrint(O, D, { size: 128 });
    assert.equal(pr.mode, 3);
    assert.equal(pr.tex.data.length, 128 * 128);
    let dark = 0, light = 0;
    for (const v of pr.tex.data) { if (v < 120) dark++; else if (v > 136) light++; }
    assert.ok(dark > 40 && light > 40, `the print has its two tones (${dark} dark, ${light} light texels)`);
  });
}

test('a large tile\'s print is baked from the copies near the tile, and is the same on the tile as the print baked whole', () => {
  // a small tile's square is baked whole, as ever
  for (const def of ORBIFOLDS) {
    const O = buildOrbifold(def), D = buildDomain(O, O.seedOf(def.presets[0])), box = printBox(D);
    assert.ok(Math.hypot(Math.abs(box[0] + box[2] / 2) + box[2] / 2, Math.abs(box[1] + box[2] / 2) + box[2] / 2) < BOX_WHOLE, `${def.id}: its square is well inside the disc`);
  }
  // a large one: the pillow with five cone points of order 2, whose square's corners lie out by the rim
  const def = defFor({ cones: [2, 2, 2, 2, 2] }), O = buildOrbifold(def), D = buildDomain(O, O.seedOf(def.presets[0])), box = printBox(D);
  assert.ok(Math.hypot(Math.abs(box[0] + box[2] / 2) + box[2] / 2, Math.abs(box[1] + box[2] / 2) + box[2] / 2) > BOX_WHOLE);
  const t0 = performance.now(), pr = bakePrint(O, D, { size: 256 }), ms = performance.now() - t0;
  assert.ok(ms < 4000, `baked in ${ms.toFixed(0)} ms`);
  assert.ok(pr.discs > 100 && pr.discs < 60000, `${pr.discs} discs`);
  // the discs kept: those of the copies within reach of the tile; on the tile nothing nearer was left out
  const texel = box[2] / 256, range = 6 * texel;
  const kept = printDiscs(O, box, range, null, { centre: D.centre, radius: D.radius + 0.3 });
  const more = printDiscs(O, box, range, null, { centre: D.centre, radius: D.radius + 1.6 });
  assert.ok(more.length > kept.length);
  const sd = (discs, x, y) => { let m = Infinity; for (let k = 0; k < discs.length; k += 3) m = Math.min(m, Math.hypot(x - discs[k], y - discs[k + 1]) - discs[k + 2]); return m; };
  const M = buildMesh(O, D, { density: 6 });
  let worst = 0;
  for (let v = 0; v < M.n; v++) { const x = M.uv[2 * v], y = M.uv[2 * v + 1], a = Math.min(range, sd(kept, x, y)), b = Math.min(range, sd(more, x, y)); worst = Math.max(worst, Math.abs(a - b)); }
  assert.ok(worst < 1e-12, `the field on the tile differs by ${worst}`);
});
