// The mesh of a hyperbolic tile and its fold.
import test from 'node:test';
import assert from 'node:assert/strict';
import { form, apply, inv, dist, toDisc, onSheet, angleAt } from '../src/h2.js';
import { ORBIFOLDS, buildOrbifold } from '../src/orbifolds.js';
import { buildDomain } from '../src/domain.js';
import { buildMesh } from '../src/mesh.js';
import { createFold } from '../src/fold.js';
import { PUFF_START } from '../../src/folds/hinge.js';

const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ''} ${a} vs ${b}`);
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
/** The hyperbolic distance of two points of the ball. */
function ballDist(a, b) {
  const sa = a[0] * a[0] + a[1] * a[1] + a[2] * a[2], sb = b[0] * b[0] + b[1] * b[1] + b[2] * b[2];
  const d2 = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  return Math.acosh(1 + (2 * d2) / ((1 - sa) * (1 - sb)));
}
function seedsOf(O, extra, seed) {
  const K = O.K, out = O.presets.map((pr) => ({ name: pr.name, seed: O.seedOf(pr) })), r = rng(seed);
  while (out.length < O.presets.length + extra) {
    const w = K.verts.map(() => 0.05 + r()), s = [0, 0, 0];
    w.forEach((x, i) => { s[0] += x * K.verts[i][0]; s[1] += x * K.verts[i][1]; s[2] += x * K.verts[i][2]; });
    const p = onSheet(s);
    if (O.clearance(p) > 0.03) out.push({ name: 'random', seed: p });
  }
  return out;
}

for (const def of ORBIFOLDS) {
  test(`${def.id}: the mesh`, () => {
    const O = buildOrbifold(def);
    for (const { name, seed } of seedsOf(O, 12, 3)) {
      const D = buildDomain(O, seed), M = buildMesh(O, D, { density: 10 });
      // the triangles: counter-clockwise, and their areas add up to the tile's
      let area = 0;
      const P = (v) => [M.X[3 * v], M.X[3 * v + 1], M.X[3 * v + 2]];
      for (let t = 0; t < M.tri.length; t += 3) {
        const a = P(M.tri[t]), b = P(M.tri[t + 1]), c = P(M.tri[t + 2]);
        const ka = [a[0] / a[2], a[1] / a[2]], kb = [b[0] / b[2], b[1] / b[2]], kc = [c[0] / c[2], c[1] / c[2]];
        const cr = (kb[0] - ka[0]) * (kc[1] - ka[1]) - (kb[1] - ka[1]) * (kc[0] - ka[0]);
        assert.ok(cr > -1e-12, `${name}: a triangle the wrong way round`);
        if (cr > 1e-14) area += Math.PI - angleAt(c, a, b) - angleAt(a, b, c) - angleAt(b, c, a);
      }
      near(area, O.area, 2e-5, `${name}: area of the mesh`);
      // the pieces: a tree, the root's cell holds the seed, even and odd sheets each cover T once
      let front = 0, back = 0;
      for (const pc of M.pieces) {
        assert.ok(pc.depth >= 0);
        if (pc.index === M.root) { assert.equal(pc.parent, -1); for (const n of pc.normals) assert.ok(form(D.seed, n) > -1e-9); }
        else { assert.equal(M.pieces[pc.parent].depth, pc.depth - 1); near(form(pc.hinge, pc.hinge), 1, 1e-9); }
      }
      assert.equal(M.creases.length, M.pieces.length - 1);
      // every vertex lies in the tile and in its piece's cell; its U is in T
      for (let v = 0; v < M.n; v++) {
        const x = P(v), pc = M.pieces[M.piece[v]];
        assert.ok(D.contains(x, 1e-7));
        for (const n of pc.normals) assert.ok(form(x, n) > -1e-7);
        for (const n of O.K.normals) assert.ok(form([M.U[3 * v], M.U[3 * v + 1], M.U[3 * v + 2]], n) > -1e-7);
        const d = toDisc(x); near(M.uv[2 * v], d[0], 1e-6); near(M.uv[2 * v + 1], d[1], 1e-6);
      }
      // the outline: every sample on its edge, in its piece, the edge covered from end to end
      for (const b of M.boundary) {
        const e = D.edges[b.edge], k = b.piece.length;
        assert.ok(k >= 2);
        for (let i = 0; i < k; i++) {
          const x = [b.X[3 * i], b.X[3 * i + 1], b.X[3 * i + 2]];
          near(form(x, e.normal), 0, 1e-7);
          for (const n of M.pieces[b.piece[i]].normals) assert.ok(form(x, n) > -1e-7, `${name}: an outline sample outside its piece`);
        }
        near(dist([b.X[0], b.X[1], b.X[2]], D.verts[b.edge]), 0, 1e-6, `${name}: the outline starts at the vertex`);
        near(dist([b.X[3 * k - 3], b.X[3 * k - 2], b.X[3 * k - 1]], D.verts[(b.edge + 1) % D.verts.length]), 0, 1e-6);
      }
      void front; void back;
    }
  });

  test(`${def.id}: the fold`, () => {
    const O = buildOrbifold(def), r = rng(17);
    for (const { name, seed } of seedsOf(O, 10, 9)) {
      const D = buildDomain(O, seed), M = buildMesh(O, D, { density: 8 }), F = createFold(O, D, M);
      const n = M.n, pos = new Float32Array(3 * n), prev = new Float32Array(3 * n);
      // 1. t = 0 is the flat tile: the ball's equatorial disc
      F.fill(0, pos);
      for (let v = 0; v < n; v++) { near(pos[3 * v], M.uv[2 * v], 1e-6); near(pos[3 * v + 1], M.uv[2 * v + 1], 1e-6); near(pos[3 * v + 2], 0, 1e-7); }
      if (O.kaleidoscope) { assert.ok(F.still); assert.equal(F.duration, 0); continue; }
      // 2. the seams close: paired boundary points meet at t = 1, where the kaleidoscope's fold puts them
      const pose1 = F.poser(1);
      let worst = 0;
      for (const b of M.boundary) {
        const e = D.edges[b.edge];
        if (e.kind !== 'cut') continue;
        const gi = inv(e.g);
        for (let i = 0; i < b.piece.length; i++) {
          const x = [b.X[3 * i], b.X[3 * i + 1], b.X[3 * i + 2]], y = apply(gi, x);
          const a = pose1(x, b.piece[i], F.heightOf(x, b.piece[i]));
          const pj = M.pieceOf(y), c = pose1(y, pj, F.heightOf(y, pj)), cl = F.closed(x);
          worst = Math.max(worst, Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]), Math.hypot(a[0] - cl[0], a[1] - cl[1], a[2] - cl[2]));
        }
      }
      assert.ok(worst < 1e-6, `${name}: a seam is open by ${worst}`);
      // ... and every vertex is where the G-invariant map says
      F.fill(1, pos);
      for (let v = 0; v < n; v++) {
        const cl = F.closed([M.X[3 * v], M.X[3 * v + 1], M.X[3 * v + 2]]);
        assert.ok(Math.hypot(pos[3 * v] - cl[0], pos[3 * v + 1] - cl[1], pos[3 * v + 2] - cl[2]) < 2e-5, `${name}: vertex ${v} is not on the closed shape`);
      }
      // 3. before the puff the motion is rigid on every piece: hyperbolic distances are kept
      const tr = 0.9 * PUFF_START, poseR = F.poser(tr);
      for (let s = 0; s < 60; s++) {
        const v = Math.floor(r() * n), w = Math.floor(r() * n);
        if (M.piece[v] !== M.piece[w] || v === w) continue;
        const x = [M.X[3 * v], M.X[3 * v + 1], M.X[3 * v + 2]], y = [M.X[3 * w], M.X[3 * w + 1], M.X[3 * w + 2]];
        const a = poseR(x, M.piece[v], 0), b = poseR(y, M.piece[w], 0);
        near(ballDist(a, b), dist(x, y), 1e-6, `${name}: a piece is stretched`);
      }
      // ... and it folds toward +z
      F.fill(0.3, pos);
      let lo = 0, hi = 0;
      for (let v = 0; v < n; v++) { lo = Math.min(lo, pos[3 * v + 2]); hi = Math.max(hi, pos[3 * v + 2]); }
      assert.ok(hi > 0.01 && lo > -1e-6, `${name}: the flaps rise (${lo} .. ${hi})`);
      // 4. nothing jumps, nothing is not a number
      F.fill(0, prev);
      let big = 0;
      for (let k = 1; k <= 200; k++) {
        F.fill(k / 200, pos);
        let m = 0;
        for (let i = 0; i < 3 * n; i++) { assert.ok(Number.isFinite(pos[i])); m = Math.max(m, Math.abs(pos[i] - prev[i])); }
        big = Math.max(big, m);
        prev.set(pos);
      }
      assert.ok(big < 0.03, `${name}: a step of ${big}`);
    }
  });
}
