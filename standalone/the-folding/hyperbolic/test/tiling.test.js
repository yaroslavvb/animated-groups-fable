// The pattern: the copies of a hyperbolic tile, each coming out of its parent by a rigid motion of space.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, inv, mul, matEquals, dist, toDisc, fromDisc, onSheet } from '../src/h2.js';
import { embed, apply4, form4, toBall } from '../src/h3.js';
import { ORBIFOLDS, buildOrbifold } from '../src/orbifolds.js';
import { buildDomain } from '../src/domain.js';
import { buildPlan, buildTiling, mapTiling, placement, copyState, planCaption, strayOf, LIMITS, TOLERANCE, NEAR, MAX_VERTICES } from '../src/tiling.js';

const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ''} ${a} vs ${b}`);
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const J = [1, 1, 1, -1];
/** How far a 4 x 4 matrix is from keeping the form: max |MᵀJM − J|, relative to its size. */
function formError(M) {
  let worst = 0, scale = 1;
  for (let i = 0; i < 16; i++) scale = Math.max(scale, Math.abs(M[i]));
  for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += M[4 * k + a] * J[k] * M[4 * k + b];
    worst = Math.max(worst, Math.abs(s - (a === b ? J[a] : 0)));
  }
  return worst / (scale * scale);
}

for (const def of ORBIFOLDS) {
  test(`${def.id}: the plan of copies`, () => {
    const O = buildOrbifold(def);
    for (const pr of O.presets) {
      const D = buildDomain(O, O.seedOf(pr)), plan = buildPlan(O, D, { rim: 0.93, copies: 5000 });
      const C = plan.copies;
      assert.ok(C.length > 20, `${pr.name}: only ${C.length} copies`);
      assert.ok(matEquals(C[0].g, [1, 0, 0, 0, 1, 0, 0, 0, 1]));
      for (const c of C) {
        if (c.index === 0) continue;
        const p = C[c.parent];
        assert.equal(c.depth, p.depth + 1);
        assert.ok(c.parent < c.index);
        assert.ok(matEquals(c.g, mul(p.g, D.edges[c.edge].g), 1e-9), `${pr.name}: copy ${c.index} is not its parent's neighbour`);
        assert.ok(c.r <= 0.93 + 1e-9);
        assert.ok(c.t1 > c.t0 && c.t0 >= p.t1 - 1e-9, `${pr.name}: copy ${c.index} moves before its parent has landed`);
        // the parent is nearer the middle of the disc: the pattern grows outward (a copy of layer 1 has the tile)
        assert.ok(c.depth === 1 || p.r <= c.r + 0.35, `${pr.name}: copy ${c.index} grows inward`);
      }
      // a tiling: a point of the disc well inside the rim lies in exactly one copy
      const reach = 2 * Math.atanh(0.93) - 2 * D.radius - 1e-3, r = rng(11);
      let tested = 0;
      for (let i = 0; i < 400 && reach > 0; i++) {
        const rad = Math.tanh(reach / 2) * Math.sqrt(r()), ang = 2 * Math.PI * r(), x = fromDisc(rad * Math.cos(ang), rad * Math.sin(ang));
        let inside = 0, onEdge = false;
        for (const c of C) {
          const y = onSheet(apply(inv(c.g), x));
          if (D.contains(y, -1e-7)) inside++; else if (D.contains(y, 1e-7)) onEdge = true;
        }
        if (onEdge) continue;
        tested++;
        assert.equal(inside, 1, `${pr.name}: a point of the disc in ${inside} copies`);
      }
      assert.ok(reach <= 0 || tested > 300);
      // the timing
      assert.ok(plan.T > 1 && plan.T < 12, `${pr.name}: the pattern takes ${plan.T} s`);
      assert.equal(plan.phases.at(-1).t1, plan.T);
      for (const ph of plan.phases) assert.ok(ph.copies.length > 0 && ph.t1 > ph.t0);
      for (let t = 0.01; t < plan.T; t += 0.37) assert.ok(typeof planCaption(plan, t) === 'string' && planCaption(plan, t).length > 0, `${pr.name}: no words at ${t}`);
      assert.equal(planCaption(plan, 0), ''); assert.equal(planCaption(plan, plan.T), '');
    }
  });

  test(`${def.id}: a copy comes out of its parent by a rigid motion and lands on its own element`, () => {
    const O = buildOrbifold(def);
    for (const pr of O.presets) {
      const D = buildDomain(O, O.seedOf(pr)), plan = buildPlan(O, D, { rim: 0.8, copies: 400 });
      const c4 = [D.centre[0], D.centre[1], 0, D.centre[2]];
      for (const c of plan.copies) {
        if (c.index === 0) continue;
        const kind = D.edges[c.edge].motion.kind, p = plan.copies[c.parent];
        assert.ok(matEquals16(placement(plan, c, 0), embed(p.g), 1e-9), `${pr.name}: copy ${c.index} does not start on its parent`);
        assert.ok(matEquals16(placement(plan, c, 1), embed(c.g), 1e-9), `${pr.name}: copy ${c.index} does not land on its element`);
        let prev = null, low = 0, high = 0;
        for (let i = 0; i <= 60; i++) {
          const s = i / 60, M = placement(plan, c, s);
          assert.ok(formError(M) < 1e-9, `${pr.name}: copy ${c.index} is not rigid at ${s} (${formError(M)})`);
          const P = apply4(M, c4);
          near(form4(P, P), -1, 1e-6 * P[3] * P[3], 'on the hyperboloid');
          const b = toBall(P);
          assert.ok(b.every(Number.isFinite));
          if (prev) assert.ok(Math.hypot(b[0] - prev[0], b[1] - prev[1], b[2] - prev[2]) < 0.12, `${pr.name}: copy ${c.index} jumps at ${s}`);
          prev = b;
          low = Math.min(low, b[2]); high = Math.max(high, b[2]);
        }
        // a mirror's copy goes under the paper, a turn or a slide stays just over it
        if (kind === 'reflection') { assert.ok(low < -1e-4, `${pr.name}: a mirror copy that stays on the paper`); assert.ok(high < 1e-9); }
        if (kind === 'rotation' || kind === 'translation') { assert.ok(low > -1e-12); assert.ok(high > 0 && high < 0.05, `${pr.name}: lift ${high}`); }
      }
    }
  });

  test(`${def.id}: the mesh of the pattern`, () => {
    const O = buildOrbifold(def), D = buildDomain(O, O.seedOf(O.presets[0]));
    const plan = buildPlan(O, D, { rim: 0.9, copies: 600 }), T = buildTiling(O, D, plan);
    assert.equal(T.pos.length, 3 * T.n); assert.equal(T.uv.length, 2 * T.n);
    for (let i = 0; i < T.tri.length; i++) assert.ok(T.tri[i] < T.n);
    mapTiling(T, 0);
    assert.equal(T.shown, 1);
    const d0 = plan.copies[0].disc;
    near(T.frame.center[0], d0[0], 1e-9); near(T.frame.center[1], d0[1], 1e-9); near(T.frame.radius, d0[2], 1e-9);
    // the tile's own vertices are the paper's points; every other copy is folded away into a point
    const own = T.levels[T.level[0]];
    assert.equal(T.off[0], 0); assert.equal(T.off[plan.copies.length], T.n);
    for (let v = 0; v < own.nv; v++) { near(T.pos[3 * v], own.uv[2 * v], 1e-6); near(T.pos[3 * v + 1], own.uv[2 * v + 1], 1e-6); near(T.pos[3 * v + 2], 0, 1e-12); }
    for (const c of plan.copies) {
      if (!c.index) continue;
      const o = 3 * T.off[c.index];
      for (let v = 1; v < T.levels[T.level[c.index]].nv; v++) assert.ok(T.pos[o + 3 * v] === T.pos[o] && T.pos[o + 3 * v + 1] === T.pos[o + 1], 'a copy not yet made is not folded away');
    }
    let prevFrame = T.frame, prevPos = T.pos.slice();
    const steps = 500;
    for (let i = 1; i <= steps; i++) {
      mapTiling(T, i / steps);
      for (let k = 0; k < T.pos.length; k++) assert.ok(Number.isFinite(T.pos[k]), 'a position that is not a number');
      const f = T.frame;
      assert.ok(Math.abs(f.radius - prevFrame.radius) < 0.06 && Math.hypot(f.center[0] - prevFrame.center[0], f.center[1] - prevFrame.center[1]) < 0.06, `the frame jumps at ${i / steps}`);
      assert.ok(f.radius <= 1 + 1e-9 && f.radius >= d0[2] - 1e-9);
      // a copy that is already shown does not jump (one that appears starts on its parent)
      for (const c of plan.copies) {
        const st = T.state[c.index];
        if (!st) continue;
        const o = 3 * T.off[c.index];
        const wasHidden = prevPos[o] === prevPos[o + 3] && prevPos[o + 1] === prevPos[o + 4] && prevPos[o] === prevPos[o + 6];
        if (wasHidden) continue;
        assert.ok(Math.hypot(T.pos[o] - prevPos[o], T.pos[o + 1] - prevPos[o + 1], T.pos[o + 2] - prevPos[o + 2]) < 0.2, `copy ${c.index} jumps at ${i / steps}`);
      }
      prevFrame = f; prevPos = T.pos.slice();
    }
    assert.equal(T.shown, plan.copies.length);
    // at the end every copy lies in the paper, on its own element
    for (const c of plan.copies) {
      const L = T.levels[T.level[c.index]];
      for (let v = 0; v < L.nv; v += 3) {
        const o = 3 * (T.off[c.index] + v), x = [L.X[3 * v], L.X[3 * v + 1], L.X[3 * v + 2]], d = toDisc(onSheet(apply(c.g, x)));
        near(T.pos[o], d[0], 2e-6); near(T.pos[o + 1], d[1], 2e-6); near(T.pos[o + 2], 0, 1e-12);
      }
    }
    // every outline lies in the paper, and an edge two copies share is drawn once: by the nearer copy, or by the tile
    const ends = (L) => {
      const n = L.out.length, a = Math.round(L.out[0] * 1e5) + ',' + Math.round(L.out[1] * 1e5), b = Math.round(L.out[n - 3] * 1e5) + ',' + Math.round(L.out[n - 2] * 1e5);
      return a < b ? a + '|' + b : b + '|' + a;
    };
    const seen = new Map();
    for (const L of T.outlines) {
      for (let k = 2; k < L.out.length; k += 3) near(L.out[k], 0, 1e-9);
      assert.equal(L.shown, L.dup < 0, 'an edge whose nearer copy draws it is drawn again');
      if (L.shown) { assert.ok(!seen.has(ends(L)), 'an edge is drawn twice'); seen.set(ends(L), L.copy); }
      assert.ok(L.alpha >= 0 && L.alpha <= 1);
    }
    for (const L of T.outlines) {
      if (L.shown || L.dup === 0) continue;
      assert.equal(seen.get(ends(L)), L.dup, 'an edge left to another copy is not drawn by it');
    }
    assert.ok(T.outlines.some((L) => L.dup === 0) && T.outlines.some((L) => L.dup > 0) && T.outlines.some((L) => L.dup < 0));
    // backwards too: scrubbing to the start folds everything away again
    mapTiling(T, 0.4); mapTiling(T, 0);
    assert.equal(T.shown, 1);
    assert.ok(T.outlines.every((L) => !L.shown));
  });
}

for (const def of ORBIFOLDS) {
  test(`${def.id}: every copy is as fine as its place in the disc asks, and no gap opens between copies`, () => {
    const O = buildOrbifold(def);
    let worstGap = 0, worstStray = 0, samples = 0, mixed = 0;
    for (const pr of O.presets) {
      const D = buildDomain(O, O.seedOf(pr)), plan = buildPlan(O, D, { rim: 0.975, copies: 4000 }), T = buildTiling(O, D, plan);
      mapTiling(T, 1);
      assert.ok(T.n <= MAX_VERTICES, `${pr.name}: ${T.n} vertices`);
      assert.ok(T.tolerance <= TOLERANCE * 1.7, `${pr.name}: the tolerance had to grow to ${T.tolerance}`);
      const finest = T.levels.length - 1;
      for (const c of plan.copies) {
        if (!c.index) { assert.equal(T.level[0], 0); continue; }
        const li = T.level[c.index], tol = T.tolerance * Math.max(NEAR, c.r), st = strayOf(T.levels[li], c.g);
        assert.ok(li >= 1 && li <= finest);
        if (li < finest) assert.ok(st <= tol * (1 + 1e-9), `${pr.name}: copy ${c.index} strays by ${st}`);
        if (li > 1) assert.ok(strayOf(T.levels[li - 1], c.g) > tol, `${pr.name}: copy ${c.index} could be coarser`);
        worstStray = Math.max(worstStray, st / tol);
      }
      // cover: beside every edge two copies share, on either side and as near as a tolerance, every point lies in a
      // triangle of some copy (but for a hair at a sharp corner: a fifth of the tolerance at most). The slivers a
      // coarse copy's chords would leave against a finer one's lie just there.
      const H = 64, cells = new Map(), P = T.pos;
      const cellOf = (x, y) => Math.floor((x + 1) * H) * 4096 + Math.floor((y + 1) * H);
      for (let t = 0; t < T.tri.length; t += 3) {
        const a = 3 * T.tri[t], b = 3 * T.tri[t + 1], c = 3 * T.tri[t + 2];
        const x0 = Math.floor((Math.min(P[a], P[b], P[c]) + 1) * H), x1 = Math.floor((Math.max(P[a], P[b], P[c]) + 1) * H);
        const y0 = Math.floor((Math.min(P[a + 1], P[b + 1], P[c + 1]) + 1) * H), y1 = Math.floor((Math.max(P[a + 1], P[b + 1], P[c + 1]) + 1) * H);
        for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const k = x * 4096 + y, l = cells.get(k); if (l) l.push(t); else cells.set(k, [t]); }
      }
      const slack = (px, py) => {                                // > 0: inside a triangle by that much; < 0: that far from all
        let best = -Infinity;
        for (const t of cells.get(cellOf(px, py)) || []) {
          const a = 3 * T.tri[t], b = 3 * T.tri[t + 1], c = 3 * T.tri[t + 2];
          const area = (P[b] - P[a]) * (P[c + 1] - P[a + 1]) - (P[b + 1] - P[a + 1]) * (P[c] - P[a]), sg = area < 0 ? -1 : 1;
          let m = Infinity;
          for (const [u, v] of [[a, b], [b, c], [c, a]]) {
            const ex = P[v] - P[u], ey = P[v + 1] - P[u + 1], l = Math.hypot(ex, ey) || 1e-300;
            m = Math.min(m, (sg * (ex * (py - P[u + 1]) - ey * (px - P[u]))) / l);
          }
          if (m > best) best = m;
        }
        return best;
      };
      const key = (q) => Math.round(q[0] * 2e4) + ',' + Math.round(q[1] * 2e4);
      const at = new Map(plan.copies.map((c) => [key(c.centre), c.index]));
      // within `safe` of the middle every tile of the plane is in the plan
      const safe = Math.tanh(Math.atanh(plan.rim) - D.radius / 2) - 0.01;
      const rim = T.levels[finest].mesh.boundary;
      for (const c of plan.copies) {
        if (c.index % 3 === 1) continue;
        for (const b of rim) {
          const nb = at.get(key(onSheet(apply(mul(c.g, D.edges[b.edge].g), D.centre))));
          if (nb === undefined) continue;
          if (T.level[nb] !== T.level[c.index]) mixed++;
          const tol = T.tolerance * Math.max(NEAR, Math.min(c.r, plan.copies[nb].r));
          const pts = [];
          for (let i = 0; i < b.X.length; i += 3) pts.push(toDisc(onSheet(apply(c.g, [b.X[i], b.X[i + 1], b.X[i + 2]]))));
          for (let i = 0; i < pts.length; i++) {
            const p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
            const nx = -(p1[1] - p0[1]) / l, ny = (p1[0] - p0[0]) / l;
            for (const f of [-1, -0.6, -0.3, -0.1, 0, 0.1, 0.3, 0.6, 1]) {
              const qx = pts[i][0] + f * tol * nx, qy = pts[i][1] + f * tol * ny;
              if (Math.hypot(qx, qy) > safe) continue;
              const gap = Math.max(0, -slack(qx, qy));
              worstGap = Math.max(worstGap, gap / tol); samples++;
              assert.ok(gap <= 0.2 * tol, `${pr.name}: a gap of ${gap} (${(gap / tol).toFixed(2)} tolerances) beside the edge of copies ${c.index} and ${nb}`);
            }
          }
        }
      }
    }
    assert.ok(samples > 5000 && mixed > 20, `${samples} points on shared edges, ${mixed} edges between copies of different meshes`);
    console.log(`  ${def.id}: chords within ${worstStray.toFixed(2)} of the tolerance; ${samples} points on shared edges (${mixed} edges between different meshes), the widest gap ${worstGap.toFixed(3)} of the tolerance`);
  });
}

test('the default limits: the size of the pattern', () => {
  for (const def of ORBIFOLDS) {
    const O = buildOrbifold(def), D = buildDomain(O, O.seedOf(O.presets[0]));
    const t0 = performance.now(), plan = buildPlan(O, D), t1 = performance.now(), T = buildTiling(O, D, plan), t2 = performance.now();
    mapTiling(T, 0.5);
    const t3 = performance.now();
    assert.ok(plan.copies.length <= LIMITS.copies + 1, `${def.id}: ${plan.copies.length} copies`);
    assert.ok(plan.copies.length > 60);
    assert.ok(plan.T >= 3 && plan.T <= 10.5, `${def.id}: ${plan.T} s`);
    console.log(`  ${def.id}: ${plan.copies.length} copies in ${plan.layers} layers, rim ${plan.rim.toFixed(3)}, ${plan.T.toFixed(2)} s; ${T.n} vertices, ${T.m} triangles, ${T.outlines.length} outline strips; plan ${(t1 - t0).toFixed(0)} ms, mesh ${(t2 - t1).toFixed(0)} ms, one frame ${(t3 - t2).toFixed(1)} ms`);
  }
});

function matEquals16(A, B, eps) {
  let scale = 1;
  for (let i = 0; i < 16; i++) scale = Math.max(scale, Math.abs(B[i]));
  for (let i = 0; i < 16; i++) if (Math.abs(A[i] - B[i]) > eps * scale) return false;
  return true;
}
