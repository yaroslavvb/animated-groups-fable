import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyPQR,
  conwayInfo,
  describeWythoff,
  geoDist,
  geoDot,
  makeTriangle,
  parsePQR,
  pointToWeights,
  reflectPoint,
  solveSnubPoint,
  weightsToPoint,
  wythoffData,
} from '../src/geom.js';
import { buildPolyhedron, buildSphericalGroup } from '../src/poly3d.js';

describe('parsePQR & conwayInfo', () => {
  it('parses standard, infinity, and multi-digit signatures', () => {
    assert.deepEqual(parsePQR('*532'), { orders: [5, 3, 2], snubHint: false });
    assert.deepEqual(parsePQR('532'), { orders: [5, 3, 2], snubHint: true });
    assert.deepEqual(parsePQR('*23i'), { orders: [2, 3, Infinity], snubHint: false });
    assert.deepEqual(parsePQR('∗23∞'), { orders: [2, 3, Infinity], snubHint: false });
    assert.deepEqual(parsePQR('*2 3 12'), { orders: [2, 3, 12], snubHint: false });
    assert.deepEqual(parsePQR('*23(12)'), { orders: [2, 3, 12], snubHint: false });
    assert.deepEqual(parsePQR('*∞∞∞'), { orders: [Infinity, Infinity, Infinity], snubHint: false });
    assert.ok(parsePQR('*132').error);
    assert.ok(parsePQR('*2345').error);
  });

  it('classifies geometries and computes exact Conway cost and Euler characteristic', () => {
    assert.equal(classifyPQR([5, 3, 2]), 'S');
    assert.equal(classifyPQR([6, 3, 2]), 'E');
    assert.equal(classifyPQR([4, 4, 2]), 'E');
    assert.equal(classifyPQR([3, 3, 3]), 'E');
    assert.equal(classifyPQR([2, 3, 7]), 'H');
    assert.equal(classifyPQR([2, 3, Infinity]), 'H');
    assert.equal(classifyPQR([Infinity, Infinity, Infinity]), 'H');

    const c532 = conwayInfo([5, 3, 2], false);
    assert.ok(Math.abs(c532.cost - 119 / 60) < 1e-12);
    assert.ok(Math.abs(c532.chi - 1 / 60) < 1e-12);

    const c632 = conwayInfo([6, 3, 2], false);
    assert.ok(Math.abs(c632.cost - 2) < 1e-12);
    assert.ok(Math.abs(c632.chi) < 1e-12);

    const c237 = conwayInfo([2, 3, 7], false);
    assert.ok(Math.abs(c237.chi - (-1 / 84)) < 1e-12);

    const c23i = conwayInfo([2, 3, Infinity], false);
    assert.ok(Math.abs(c23i.chi - (-1 / 12)) < 1e-12);
  });
});

describe('makeTriangle Gram identities & centered incenter', () => {
  const cases = [
    [5, 3, 2], [4, 3, 2], [3, 3, 2], [2, 2, 5],
    [6, 3, 2], [4, 4, 2], [3, 3, 3],
    [2, 3, 7], [2, 3, 8], [2, 4, 5], [3, 3, 4],
    [2, 3, Infinity], [3, 3, Infinity], [Infinity, Infinity, Infinity],
    [2, 3, 12],
  ];

  for (const orders of cases) {
    it(`builds exact triangle for *${orders.join(',')}`, () => {
      const tri = makeTriangle(orders);
      for (let i = 0; i < 3; i++) {
        if (tri.geom === 'E') {
          const len = Math.hypot(tri.N[i][0], tri.N[i][1]);
          assert.ok(Math.abs(len - 1) < 1e-10);
          assert.ok(Math.abs(tri.N[i][2] - tri.N[0][2]) < 1e-10);
        } else {
          const self = geoDot(tri.geom, tri.N[i], tri.N[i]);
          assert.ok(Math.abs(self - 1) < 1e-10, `self=${self}`);
          const j = (i + 1) % 3, k = (i + 2) % 3;
          const expected = -(orders[i] === Infinity ? 1 : Math.cos(Math.PI / orders[i]));
          const got = geoDot(tri.geom, tri.N[j], tri.N[k]);
          assert.ok(Math.abs(got - expected) < 1e-9, `corner ${i}: got ${got}, expected ${expected}`);
        }
      }
      // Incenter (0, 0, 1) is equidistant from all three walls
      const d0 = geoDot(tri.geom, tri.incenter, tri.N[0]) + (tri.geom === 'E' ? tri.N[0][2] : 0);
      const d1 = geoDot(tri.geom, tri.incenter, tri.N[1]) + (tri.geom === 'E' ? tri.N[1][2] : 0);
      const d2 = geoDot(tri.geom, tri.incenter, tri.N[2]) + (tri.geom === 'E' ? tri.N[2][2] : 0);
      assert.ok(d0 > 0);
      assert.ok(Math.abs(d0 - d1) < 1e-9 && Math.abs(d1 - d2) < 1e-9);
    });
  }
});

describe('wythoffData & Snub solver equal edge lengths', () => {
  const cases = [
    [5, 3, 2], [4, 3, 2], [6, 3, 2], [4, 4, 2], [2, 3, 7], [2, 3, Infinity], [Infinity, Infinity, Infinity],
  ];

  for (const orders of cases) {
    it(`equal edge lengths on canonical presets and Snub for *${orders.join(',')}`, () => {
      const tri = makeTriangle(orders);

      // Incenter: all 3 edge lengths equal
      const inc = wythoffData(tri, [1 / 3, 1 / 3, 1 / 3], false);
      assert.ok(Math.abs(inc.edgeLens[0] - inc.edgeLens[1]) < 1e-6);
      assert.ok(Math.abs(inc.edgeLens[1] - inc.edgeLens[2]) < 1e-6);

      // Edge midpoint M2: edgeLens[0] == edgeLens[1]
      const m2 = wythoffData(tri, [0.5, 0.5, 0], false);
      assert.ok(Math.abs(m2.edgeLens[0] - m2.edgeLens[1]) < 1e-6);
      assert.ok(m2.edgeLens[2] < 1e-6);

      // Roundtrip pointToWeights(weightsToPoint)
      const wTest = [0.22, 0.45, 0.33];
      const wBack = pointToWeights(tri, weightsToPoint(tri, wTest));
      assert.ok(Math.hypot(wTest[0] - wBack[0], wTest[1] - wBack[1], wTest[2] - wBack[2]) < 1e-6);

      // Snub point solver
      const wSnub = solveSnubPoint(tri);
      const G = weightsToPoint(tri, wSnub);
      const g0 = reflectPoint(tri.geom, reflectPoint(tri.geom, G, tri.N[2]), tri.N[1]);
      const g1 = reflectPoint(tri.geom, reflectPoint(tri.geom, G, tri.N[0]), tri.N[2]);
      const g2 = reflectPoint(tri.geom, reflectPoint(tri.geom, G, tri.N[1]), tri.N[0]);
      const d0 = geoDist(tri.geom, G, g0);
      const d1 = geoDist(tri.geom, G, g1);
      const d2 = geoDist(tri.geom, G, g2);
      assert.ok(Math.abs(d0 - d1) < 1e-6 && Math.abs(d1 - d2) < 1e-6, `snub lengths ${d0}, ${d1}, ${d2}`);
    });
  }
});

describe('poly3d exact spherical polyhedra & Catalan duals', () => {
  it('builds all Platonic, Archimedean, Snub, and Catalan solids for *532 with V - E + F = 2', () => {
    const tri = makeTriangle([5, 3, 2]);
    const group = buildSphericalGroup(tri);
    assert.equal(group.length, 120);

    const wSnub = solveSnubPoint(tri);
    const expected = [
      { name: 'Icosahedron', w: [1, 0, 0], snub: false, V: 12, E: 30, F: 20 },
      { name: 'Dodecahedron', w: [0, 1, 0], snub: false, V: 20, E: 30, F: 12 },
      { name: 'Icosidodecahedron', w: [0, 0, 1], snub: false, V: 30, E: 60, F: 32 },
      { name: 'Truncated dodecahedron', w: [0, 0.5, 0.5], snub: false, V: 60, E: 90, F: 32 },
      { name: 'Truncated icosahedron', w: [0.5, 0, 0.5], snub: false, V: 60, E: 90, F: 32 },
      { name: 'Rhombicosidodecahedron', w: [0.5, 0.5, 0], snub: false, V: 60, E: 120, F: 62 },
      { name: 'Truncated icosidodecahedron', w: [1 / 3, 1 / 3, 1 / 3], snub: false, V: 120, E: 180, F: 62 },
      { name: 'Snub dodecahedron', w: wSnub, snub: true, V: 60, E: 150, F: 92 },
    ];

    for (const ex of expected) {
      const res = buildPolyhedron(tri, group, ex.w, ex.snub);
      assert.deepEqual(res.primal.counts, { V: ex.V, E: ex.E, F: ex.F }, ex.name);
      assert.ok(res.dual, `dual exists for ${ex.name}`);
      assert.deepEqual(res.dual.counts, { V: ex.F, E: ex.E, F: ex.V }, `dual of ${ex.name}`);
      assert.equal(res.primal.counts.V - res.primal.counts.E + res.primal.counts.F, 2);
      assert.equal(res.dual.counts.V - res.dual.counts.E + res.dual.counts.F, 2);
    }
  });

  it('names *532, *632, *442 configurations accurately', () => {
    const t532 = makeTriangle([5, 3, 2]);
    assert.equal(describeWythoff(t532, [0.5, 0, 0.5], false, 'primal').name, 'Truncated icosahedron');
    assert.equal(describeWythoff(t532, [0.5, 0, 0.5], false, 'primal').vConfig, '5.6.6');
    assert.equal(describeWythoff(t532, [0.5, 0.5, 0], false, 'primal').vConfig, '3.4.5.4');

    const t442 = makeTriangle([4, 4, 2]);
    const sn442 = solveSnubPoint(t442);
    assert.equal(describeWythoff(t442, sn442, true, 'dual').name, 'Cairo pentagonal tiling');
  });
});
