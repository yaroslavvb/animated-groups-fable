// test/geometry.test.mjs — lib/geometry.mjs: the clearance of three bands (exact, against the hyperbolic inradius and
// a brute-force search; the first-order formula against it on fat triangles), crossings, and the checkerboard rule.
//   node --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../lib/geometry.mjs';

/** A seeded random number in [0, 1). */
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }
/** The motion that carries the middle to the point c along the line between them. */
function moveTo(c) {
  const d = Math.acosh(Math.max(1, c[2])), a = Math.atan2(c[1], c[0]), ch = Math.cosh(d), sh = Math.sinh(d), co = Math.cos(a), si = Math.sin(a);
  return G.mul(G.mul([co, -si, 0, si, co, 0, 0, 0, 1], [ch, 0, sh, 0, 1, 0, sh, 0, ch]), [co, si, 0, -si, co, 0, 0, 0, 1]);
}
/** The angle at A of the triangle ABC (hyperbolic law of cosines). */
function angleAt(A, B, C) { const u = G.dist(A, B), v = G.dist(A, C), w = G.dist(B, C); return Math.acos((Math.cosh(u) * Math.cosh(v) - Math.cosh(w)) / (Math.sinh(u) * Math.sinh(v))); }
/** A fat triangle (every angle 30 degrees or more) of about the given size, somewhere within 1.5 of the middle: its corners Q, the lines of its sides ns, its sides a, b, c (opposite Q0, Q1, Q2) and the longest L. */
function fatTriangle(rnd, size) {
  for (;;) {
    const T = moveTo(G.pointAt(rnd() * 1.5, rnd() * 2 * Math.PI)), a0 = rnd() * 2 * Math.PI;
    const Q = [0, 2.094 + (rnd() - 0.5), 4.189 + (rnd() - 0.5)].map((t) => G.apply(T, G.pointAt((size / Math.sqrt(3)) * (0.8 + 0.4 * rnd()), a0 + t)));
    if (Math.min(angleAt(Q[0], Q[1], Q[2]), angleAt(Q[1], Q[0], Q[2]), angleAt(Q[2], Q[0], Q[1])) < Math.PI / 6) continue;
    const ns = [[0, 1], [1, 2], [2, 0]].map(([i, j]) => G.unitLn(G.mcross(Q[i], Q[j])));
    const a = G.dist(Q[1], Q[2]), b = G.dist(Q[0], Q[2]), c = G.dist(Q[0], Q[1]);
    return { Q, ns, a, b, c, L: Math.max(a, b, c) };
  }
}
const F = (ns, ws, q) => Math.max(...ns.map((n, i) => Math.asinh(Math.abs(G.side(n, q))) / ws[i]));
/** The least of F by a compass search (64 directions, step halved down to 1e-12) from each start: independent of lib/geometry.mjs clearance. */
function bruteMin(ns, ws, starts) {
  let best = Infinity;
  for (const q0 of starts) {
    let q = q0, v = F(ns, ws, q), step = 0.05;
    while (step > 1e-12) {
      let moved = false;
      const T = moveTo(q);
      for (let k = 0; k < 64 && !moved; k++) { const p = G.apply(T, G.pointAt(step, (k * 2 * Math.PI) / 64)), fp = F(ns, ws, p); if (fp < v) { v = fp; q = p; moved = true; } }
      if (!moved) step /= 2;
    }
    best = Math.min(best, v);
  }
  return best;
}

test('clearance with equal widths w is the inradius over w (tanh r = sqrt(sinh(s-a) sinh(s-b) sinh(s-c) / sinh s))', () => {
  const rnd = rng(1);
  let n = 0, worst = 0;
  for (const size of [0.02, 0.1, 0.3, 0.6, 1.2, 2]) for (let t = 0; t < 12; t++) {
    const { ns, a, b, c } = fatTriangle(rnd, size), w = 0.05 + 0.06 * rnd(), s = (a + b + c) / 2;
    const r = Math.atanh(Math.sqrt((Math.sinh(s - a) * Math.sinh(s - b) * Math.sinh(s - c)) / Math.sinh(s)));
    const cl = G.clearance(ns, [w, w, w]);
    worst = Math.max(worst, Math.abs(cl.rho - r / w) / (r / w));
    assert.equal(cl.kind, 'equal');
    n++;
  }
  assert.ok(worst < 1e-9, `worst relative difference ${worst}`);
  assert.equal(n, 72);
});

test('the exact clearance is the least value of max d(q, l_i) / w_i: a brute-force search reaches it and finds nothing lower', () => {
  const rnd = rng(2);
  for (const size of [0.05, 0.4, 1.5]) for (let t = 0; t < 5; t++) {
    const { Q, ns } = fatTriangle(rnd, size), ws = [0.05 + 0.06 * rnd(), 0.05 + 0.06 * rnd(), 0.05 + 0.06 * rnd()];
    const cl = G.clearance(ns, ws), mid = G.unitPt([0, 1, 2].map((k) => Q[0][k] + Q[1][k] + Q[2][k]));
    const br = bruteMin(ns, ws, [mid, ...Q]);
    assert.ok(br >= cl.rho * (1 - 1e-12), `brute force ${br} below exact ${cl.rho}`);
    assert.ok(br <= cl.rho * (1 + 1e-6), `brute force ${br} does not reach exact ${cl.rho}`);
    assert.ok(Math.abs(F(ns, ws, cl.q) - cl.rho) <= 1e-12 * (1 + cl.rho), 'rho is reached at q');
  }
  // two lines that do not cross and a third across both: the least value is on the common perpendicular or where all three are equal
  const n1 = G.unitLn([1, 0, 0.6]), n2 = G.unitLn([-1, 0, 0.6]), n3 = G.unitLn([0, 1, 0.1]), ws = [0.1, 0.07, 0.09];
  const cl = G.clearance([n1, n2, n3], ws), br = bruteMin([n1, n2, n3], ws, [G.MID, G.pointAt(0.5, 1), G.pointAt(0.5, 4)]);
  assert.ok(Math.abs(br - cl.rho) <= 1e-6 * cl.rho, `${br} against ${cl.rho}`);
});

test('three lines through one point have clearance 0', () => {
  const p = G.pointAt(0.7, 1.1), T = moveTo(p);
  const ns = [0.3, 1.4, 2.6].map((a) => G.unitLn(G.apply(T, [Math.cos(a), Math.sin(a), 0])));
  const cl = G.clearance(ns, [0.1, 0.1, 0.1]);
  assert.ok(cl.rho < 1e-9, `rho ${cl.rho}`);
  assert.equal(cl.kind, 'concurrent');
});

test('the first-order clearance (2A / sum w s, Heron; RES/scout/rps-census.mjs) agrees with the exact one on fat triangles: relative error under 0.15 L^2', () => {
  // measured: the worst of 1,591 fat triangles of sides 0.02 to 1.4 is 0.096 L^2 (build/foundation-lib/fat-ratio.mjs);
  // 5e-5 at L 0.02, 1.2e-3 at 0.1, 1.1e-2 at 0.3, 0.12 at 1
  const rnd = rng(3);
  let worst = 0;
  for (const size of [0.02, 0.05, 0.1, 0.2, 0.3, 0.5, 1]) for (let t = 0; t < 20; t++) {
    const { ns, L } = fatTriangle(rnd, size);
    for (const ws of [[0.08, 0.08, 0.08], [0.05 + 0.06 * rnd(), 0.05 + 0.06 * rnd(), 0.05 + 0.06 * rnd()]]) {
      const ex = G.clearance(ns, ws).rho, fo = G.clearanceFirstOrder(ns, ws).rho, rel = Math.abs(fo - ex) / ex;
      assert.ok(rel <= 0.15 * L * L, `relative error ${rel} at L ${L}`);
      if (L < 0.12) assert.ok(rel < 2e-3, `relative error ${rel} at L ${L}`);
      worst = Math.max(worst, rel / (L * L));
    }
  }
  assert.ok(worst > 0.01, 'the two formulas are not the same (the test would be empty)');
});

test('crossingsOf: every pair of crossing lines once, the point on both lines; triplesOf finds a triple of nearly concurrent lines', () => {
  const rnd = rng(4), lines = [];
  for (let k = 0; k < 40; k++) { const T = moveTo(G.pointAt(rnd() * 2, rnd() * 6.3)), a = rnd() * Math.PI; lines.push({ n: G.unitLn(G.apply(T, [Math.cos(a), Math.sin(a), 0])), half: 0.08 }); }
  const X = G.crossingsOf(lines);
  let pairs = 0;
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) if (G.meet(lines[i].n, lines[j].n)) pairs++;
  assert.equal(X.length, pairs);
  for (const x of X) { assert.ok(Math.abs(G.side(lines[x.i].n, x.p)) < 1e-9 * x.p[2]); assert.ok(Math.abs(G.side(lines[x.j].n, x.p)) < 1e-9 * x.p[2]); }
  // a third line through a point near the crossing of lines 0 and 1
  const x0 = X.find((x) => x.i === 0 && x.j === 1) || X[0], near = G.apply(moveTo(x0.p), G.pointAt(0.004, 0.3));
  const third = { n: G.unitLn(G.apply(moveTo(near), [Math.cos(2.2), Math.sin(2.2), 0])), half: 0.08 };
  const L2 = [lines[x0.i], lines[x0.j], third], T3 = G.triplesOf(L2, G.crossingsOf(L2), { rhoMax: 2 });
  assert.equal(T3.length, 1);
  assert.ok(T3[0].rho < 0.5 && T3[0].rho > 0, `rho ${T3[0].rho}`);
});

test('alternate (the checkerboard rule) has no alternation defect on lines in general position, and its sign flips every crossing', () => {
  const rnd = rng(5), lines = [];
  for (let k = 0; k < 60; k++) { const T = moveTo(G.pointAt(rnd() * 2.5, rnd() * 6.3)), a = rnd() * Math.PI; lines.push({ n: G.unitLn(G.apply(T, [Math.cos(a), Math.sin(a), 0])) }); }
  const X = G.crossingsOf(lines), A = G.alternate(lines, X), B = G.alternate(lines, X, { sign: -1 });
  assert.equal(A.undefinedAt, 0);
  const d = G.alternationDefects(lines, X, A.top);
  assert.equal(d.bad, 0);
  assert.ok(d.pairs > 300, `pairs ${d.pairs}`);
  X.forEach((x, q) => assert.notEqual(A.top[q], B.top[q]));
  // a different base point gives the same interlacing or the other one
  const C = G.alternate(lines, X, { base: G.pointAt(1.3, 2) });
  let same = 0;
  X.forEach((x, q) => { if (C.top[q] === A.top[q]) same++; });
  assert.ok(same === 0 || same === X.length, `same at ${same} of ${X.length}`);
});
