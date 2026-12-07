// The kaleidoscopes, the groups and the tiles of the hyperbolic page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { form, apply, inv, mul, dist, det, matEquals, ident, reflection, classify, rotationAbout, translationAlong, onSheet, fromDisc, toDisc, fromKlein, toKlein, boost, lineThrough, unit } from '../src/h2.js';
import { ORBIFOLDS, buildOrbifold } from '../src/orbifolds.js';
import { buildDomain, tilePoints } from '../src/domain.js';

const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ''} ${a} vs ${b}`);
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

test('h2: charts, reflections, classify', () => {
  const p = fromDisc(0.3, -0.2), d = toDisc(p);
  near(d[0], 0.3, 1e-14); near(d[1], -0.2, 1e-14); near(form(p, p), -1, 1e-13);
  const k = toKlein(p), p2 = fromKlein(k[0], k[1]);
  near(dist(p, p2), 0, 1e-7);
  const q = fromDisc(-0.1, 0.5), n = lineThrough(p, q), R = reflection(n);
  near(form(n, n), 1, 1e-12); near(form(p, n), 0, 1e-12); near(form(q, n), 0, 1e-12);
  assert.ok(matEquals(mul(R, R), ident()));
  near(det(R), -1, 1e-12);
  near(dist(apply(R, p), p), 0, 1e-7);
  const c = classify(R);
  assert.equal(c.kind, 'reflection');
  const rot = rotationAbout(p, 0.7), cr = classify(rot);
  assert.equal(cr.kind, 'rotation'); near(cr.angle, 0.7, 1e-10); near(dist(cr.centre, p), 0, 1e-7);
  assert.ok(matEquals(rotationAbout(cr.centre, cr.angle), rot));
  const half = classify(rotationAbout(q, Math.PI));
  assert.equal(half.kind, 'rotation'); near(Math.abs(half.angle), Math.PI, 1e-9);
  // a translation along the line through p and q
  const ch = -form(p, q), sh = Math.sqrt(ch * ch - 1), u = [(q[0] - ch * p[0]) / sh, (q[1] - ch * p[1]) / sh, (q[2] - ch * p[2]) / sh];
  const tr = translationAlong(p, u, n, 0.8), ct = classify(tr);
  assert.equal(ct.kind, 'translation'); near(ct.length, 0.8, 1e-9);
  assert.ok(matEquals(translationAlong(ct.base, ct.dir, ct.normal, ct.length), tr, 1e-7));
  const gl = mul(R, tr), cg = classify(gl);
  assert.equal(cg.kind, 'glide'); near(cg.length, 0.8, 1e-9);
  assert.ok(matEquals(mul(reflection(cg.normal), translationAlong(cg.base, cg.dir, cg.normal, cg.length)), gl, 1e-7));
  // inverse
  assert.ok(matEquals(mul(gl, inv(gl)), ident()));
  assert.ok(matEquals(boost(p), mul(boost(p), ident())));
  near(dist(apply(boost(p), [0, 0, 1]), p), 0, 1e-7);
  assert.ok(unit([2, 0, 0])[0] === 1);
  assert.ok(onSheet([0, 0, 2])[2] === 1);
});

for (const def of ORBIFOLDS) {
  test(`${def.id}: the kaleidoscope`, () => {
    const O = buildOrbifold(def), K = O.K;
    // the corners have their angles, the sides their mirrors
    for (let i = 0; i < K.k; i++) {
      const a = K.normals[(i + K.k - 1) % K.k], b = K.normals[i];
      near(form(a, b), -Math.cos(Math.PI / K.orders[i]), 1e-9, `corner ${i}`);
      near(form(K.verts[i], a), 0, 1e-9); near(form(K.verts[i], b), 0, 1e-9);
      const m = mul(K.refl[(i + K.k - 1) % K.k], K.refl[i]), c = classify(m);
      assert.equal(c.kind, 'rotation');
      near(Math.abs(c.angle), (2 * Math.PI) / K.orders[i], 1e-8);
    }
    for (const n of K.normals) assert.ok(form([0, 0, 1], n) > 0, 'the origin is inside T');
    // fold: random points land in T, and M u = p
    const r = rng(11);
    for (let s = 0; s < 300; s++) {
      const rad = 0.97 * Math.sqrt(r()), th = 2 * Math.PI * r(), p = fromDisc(rad * Math.cos(th), rad * Math.sin(th));
      const f = K.fold(p);
      for (const n of K.normals) assert.ok(form(f.u, n) > -1e-9);
      near(dist(apply(f.M, f.u), p), 0, 1e-5 * p[2]);
      assert.equal(f.flip, f.word.length & 1);
    }
    // the cells near the origin: no two alike, the number the area gives
    const R = 2.2, cells = K.cellsNear([0, 0, 1], R);
    for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < cells.length; j++) assert.ok(dist(cells[i].mid, cells[j].mid) > 1e-3);
    const expect = (2 * Math.PI * (Math.cosh(R) - 1)) / K.area;
    assert.ok(Math.abs(cells.length - expect) < 0.35 * expect + 8, `${cells.length} cells, the area says ${expect.toFixed(1)}`);
    // G is closed: the product of two of its cells' elements is in it
    const inG = cells.filter((c) => O.inG(c)).slice(0, 12);
    for (const a of inG) for (const b of inG) {
      const f = K.fold(apply(mul(a.M, b.M), [0, 0, 1]));
      assert.ok(O.inG(f), 'closed under products');
    }
  });

  test(`${def.id}: the tiles`, () => {
    const O = buildOrbifold(def), K = O.K;
    const seeds = O.presets.map((pr) => ({ name: pr.name, seed: O.seedOf(pr) }));
    // random seeds inside T, clear of mirrors and cone points
    const r = rng(5 + def.id.length);
    while (seeds.length < O.presets.length + 24) {
      const w = K.verts.map(() => 0.05 + r()), s = [0, 0, 0];
      w.forEach((x, i) => { s[0] += x * K.verts[i][0]; s[1] += x * K.verts[i][1]; s[2] += x * K.verts[i][2]; });
      const p = onSheet(s);
      if (O.clearance(p) > 0.03) seeds.push({ name: 'random', seed: p });
    }
    for (const { name, seed } of seeds) {
      const D = buildDomain(O, seed), n = D.edges.length;
      near(D.area, O.area, 1e-7, `${name}: area`);
      assert.ok(D.contains(seed, 0));
      for (let i = 0; i < n; i++) {
        const e = D.edges[i], a = D.verts[i], b = D.verts[(i + 1) % n];
        near(form(a, e.normal), 0, 1e-7); near(form(b, e.normal), 0, 1e-7);
        assert.ok(dist(a, b) > 1e-6, `${name}: an edge of no length`);
        // g carries the seed across the edge: the edge is their bisector
        near(dist(a, seed), dist(a, apply(e.g, seed)), 1e-7);
        assert.ok(O.inG(K.fold(apply(e.g, [0, 0, 1]))), 'the pairing is in G');
        const j = e.partner;
        assert.ok(j >= 0);
        if (e.kind === 'mirror') { assert.equal(j, i); assert.equal(e.cls, -1); near(dist(apply(e.g, a), a), 0, 1e-7); continue; }
        assert.equal(D.edges[j].partner, i); assert.equal(D.edges[j].cls, e.cls);
        // g⁻¹ carries edge i onto edge j, end for end
        const gi = inv(e.g), a2 = apply(gi, a), b2 = apply(gi, b), c = D.verts[j], d = D.verts[(j + 1) % n];
        near(dist(a2, d), 0, 1e-6, `${name}: edge ${i} -> ${j}`); near(dist(b2, c), 0, 1e-6);
        if (j === i) assert.ok(e.halfTurn, 'an edge glued to itself is a half-turn');
      }
      // the tiling property: a random point lies in exactly one copy g(D)
      const cells = K.cellsNear(D.centre, 3 * K.diam + D.radius).filter((c) => O.inG(c));
      for (let s = 0; s < 40; s++) {
        const rad = 0.3 * Math.sqrt(r()), th = 2 * Math.PI * r(), x = fromDisc(rad * Math.cos(th), rad * Math.sin(th));
        let count = 0, edge = false;
        for (const c of cells) {
          const y = apply(inv(c.M), x);
          if (D.contains(y, -1e-9)) count++; else if (D.contains(y, 1e-9)) edge = true;
        }
        if (!edge) assert.equal(count, 1, `${name}: a point in ${count} copies`);
      }
      // its marked points lie on its boundary
      const pts = tilePoints(D);
      for (const q of pts) {
        assert.ok(D.contains(q.p, 1e-6));
        assert.ok(D.edges.some((e) => Math.abs(form(q.p, e.normal)) < 1e-6), 'a marked point on the boundary');
      }
      if (!O.kaleidoscope) assert.ok(pts.some((q) => q.kind === 'cone'), 'a tile of a glued orbifold shows a cone point');
    }
  });
}
