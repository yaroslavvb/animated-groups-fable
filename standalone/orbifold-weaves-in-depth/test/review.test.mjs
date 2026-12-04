// test/review.test.mjs — lib-review's independent checks (SPEC section 8, lib-review), each against something the
// library does not compute itself:
//   (1) alternate against the parity of the lines met by a path from the base point (through a waypoint), and against
//       RES/math/sidedness-hyperbolic/lab.mjs interlace, on 3333, 2345, o33, 23**;
//   (2) 'window' against data/facts/today.json (audit-today: the page's own colours at the 21 hyperbolic surfaces'
//       opening states and over its 720 sweep states); the live page in Chrome is in test/draw.test.mjs;
//   (3) P-sides carried to P-sides by at least 20 motions on 3333, 2345, 22222, 234567; on 3333 direction gives over,
//       over, under, under along every band and one cyclic empty triangle per fundamental domain;
//   (4) cycle = alternating up to the global sign on 3333, 3344, 2345, 2223, iiii;
//   (5) the exact clearance against a grid minimum on 200 random triples, with the optimality certificate;
//   (7) shortestPerType on 3333 over 20 states: three classes, one of each type, crossing twice per period;
//   and hiddenCentres' own flag against the cone points of even order.
//   node --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { sceneOf, hiddenCentres, COLOUR_NAMES } from '../lib/engine.mjs';
import * as G from '../lib/geometry.mjs';
import * as R from '../lib/rules.mjs';
import { mixHex } from '../lib/draw.mjs';

const STUDY = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RES = process.env.ORBIFOLD_WEAVES_RES || path.join(os.homedir(), 'drive.unsynced/artifacts/orbifold-weaves');
const TODAY = path.join(STUDY, 'data/facts/today.json');
const TYPES = { 0: ['PQ|RS', '#0072B2'], 1: ['PR|QS', '#D55E00'], 2: ['PS|QR', '#882E72'] };

// (this file's own geometry, none of lib/geometry.mjs: the Minkowski product, the tangent along a line, a step)
const md = (a, b) => a[0] * b[0] + a[1] * b[1] - a[2] * b[2];
const det = (a, b, c) => a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
const unitT = (v) => { const s = Math.sqrt(md(v, v)); return [v[0] / s, v[1] / s, v[2] / s]; };
/** The unit tangent of the line n at its point p (either way along). */
const along = (n, p) => unitT([n[1] * p[2] - n[2] * p[1], n[2] * p[0] - n[0] * p[2], -(n[0] * p[1] - n[1] * p[0])]);
/** The point at distance e from p in the unit tangent direction w. */
const step = (p, w, e) => [0, 1, 2].map((k) => Math.cosh(e) * p[k] + Math.sinh(e) * w[k]);
/** How many of the lines a straight path from a to b crosses, mod 2. */
const parity = (lines, a, b) => { let n = 0; for (const l of lines) if ((md(l.n, a) > 0) !== (md(l.n, b) > 0)) n ^= 1; return n; };
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }

// ---------------------------------------------------------------------------------------------------------------
// (1) the checkerboard rule

test('(1) alternate = the checkerboard rule read off the parity of the lines a path meets, and = lab.mjs interlace (3333, 2345, o33, 23**)', async (t) => {
  let lab = null;
  const labFile = path.join(RES, 'math/sidedness-hyperbolic/lab.mjs');
  if (fs.existsSync(labFile)) {
    process.env.AGF_REPO = path.resolve(STUDY, '../..');
    lab = await import(pathToFileURL(labFile).href);
  }
  const seen = { crossings: 0, compared: 0, triple: 0, lab: 0 };
  for (const sig of ['3333', '2345', 'o33', '23**']) for (const seed of [0, 1]) {
    const S = sceneOf(sig, { seed }), lines = S.lines, X = G.crossingsOf(lines, S.R - 0.3), A = G.alternate(lines, X);
    // the path: from the base point to a waypoint, then to a point in the face
    const way = [[1.3, 2.2], [1.1, 4], [0.9, 0.4]].map(([d, a]) => [Math.sinh(d) * Math.cos(a), Math.sinh(d) * Math.sin(a), Math.cosh(d)]).find((w) => lines.every((l) => Math.abs(md(l.n, w)) > 1e-6));
    const toWay = parity(lines, A.base, way);
    let same = 0, n = 0;
    X.forEach((x, q) => {
      seen.crossings++;
      const p = x.p, others = lines.filter((l, k) => k !== x.i && k !== x.j), dmin = Math.min(...others.map((l) => Math.asinh(Math.abs(md(l.n, p)))));
      if (dmin < 1e-7) { seen.triple++; assert.equal(A.top[q], -1, 'a third line through a crossing: alternate must say nothing there'); return; }
      // turn line i counterclockwise (det[u, w, p] > 0) onto line j: the face swept first
      const u = along(lines[x.i].n, p), v = along(lines[x.j].n, p), w = det(u, v, p) > 0 ? v : v.map((c) => -c);
      const qf = step(p, unitT(u.map((c, k) => c + w[k])), Math.min(1e-3, 0.4 * dmin));
      const colour = toWay ^ parity(lines, way, qf), top = colour === 0 ? x.i : x.j;
      n++;
      if (top === A.top[q]) same++;
    });
    assert.equal(same, n, `${sig} seed ${seed}: the checkerboard rule by path parity differs from alternate at ${n - same} of ${n} crossings`);
    seen.compared += n;
    if (lab) {
      const Y = X.map((x) => ({ i: x.i, j: x.j, p: x.p }));
      lab.interlace(lines, Y, A.base);
      Y.forEach((y, q) => assert.equal(y.over, A.top[q], `${sig} seed ${seed}: lab.mjs interlace differs at crossing ${q}`));
      seen.lab += Y.length;
    }
  }
  assert.ok(seen.compared > 1000, JSON.stringify(seen));
  t.diagnostic(`${seen.compared} crossings by path parity, ${seen.lab} against lab.mjs${lab ? '' : ' (RES not found: lab.mjs not compared)'}, ${seen.triple} with a third line through them`);
});

// ---------------------------------------------------------------------------------------------------------------
// (2) the page's own classes and colours, as audit-today read them

test("(2) 'window' against data/facts/today.json: the 21 hyperbolic surfaces at their opening states (length, colour, type) and 720 states of the sweeps (classes in sight, colours)", (t) => {
  if (!fs.existsSync(TODAY)) { t.skip('no data/facts/today.json (audit-today has not run)'); return; }
  const T = JSON.parse(fs.readFileSync(TODAY, 'utf8'));
  let surfaces = 0, otherKey = 0, classes = 0;
  for (const [slug, s] of Object.entries(T.surfaces)) {
    if (s.kind !== 'H') continue;
    const want = (s.classes || []).filter((c) => c.drawn > 0);
    if (!want.length) { assert.throws(() => sceneOf(s.address), /no class to show/, slug); surfaces++; continue; }
    const S = sceneOf(s.address), left = [...want], keys = new Set(want.map((q) => q.key));
    assert.equal(S.classes.length, want.length, `${slug}: classes in sight`);
    for (const c of S.classes) {
      const j = left.findIndex((q) => Math.abs(q.len - c.len) < 1e-4 && q.colour.toUpperCase() === c.colour.toUpperCase() && (!/^parts:/.test(q.type || '') || q.type.slice(6) === c.typeName));
      assert.ok(j >= 0, `${slug}: a class of length ${c.len.toFixed(5)}, ${c.colour} ${c.typeName || ''} is not in today.json`);
      if (!keys.has(c.key)) otherKey++;
      left.splice(j, 1);
      classes++;
    }
    surfaces++;
  }
  assert.equal(surfaces, 22);
  // the sweeps: 8 surfaces x 90 states
  const byName = Object.fromEntries(Object.entries(COLOUR_NAMES).map(([h, n]) => [n, h]));
  let states = 0;
  for (const [slug, sw] of Object.entries(T.sweep)) for (const st of sw.stateList) {
    states++;
    let S;
    try { S = sceneOf(st.address); } catch (e) { assert.match(e.message, /no class to show/); assert.equal(st.inSight, 0, st.address); continue; }
    assert.equal(S.classes.length, st.inSight, `${st.address}: classes in sight`);
    assert.deepEqual([...new Set(S.classes.map((c) => c.colourName))].sort(), [...st.colourNames].sort(), `${st.address}: colours`);
    // (and a blend's name is its colour: 'amber→vermilion 25%')
    for (const c of S.classes) { const m = /^(\w+)→(\w+) (\d+)%$/.exec(c.colourName); if (m) { const h = mixHex(byName[m[1]], byName[m[2]], Number(m[3]) / 100).toUpperCase(), a = parseInt(h.slice(1), 16), b = parseInt(c.colour.slice(1), 16); for (const sh of [16, 8, 0]) assert.ok(Math.abs(((a >> sh) & 255) - ((b >> sh) & 255)) <= 3, `${c.colour} named ${c.colourName}`); } }
  }
  assert.equal(states, 720);
  t.diagnostic(`${surfaces} surfaces, ${classes} classes (${otherKey} under another key than today.json's: keys name a class within one search only), ${states} sweep states`);
});

// ---------------------------------------------------------------------------------------------------------------
// (3) P-sides and the direction rule

for (const [sig, seed, classes] of [['3333', 1, 'shortestPerType'], ['2345', 1, 'shortestPerType'], ['22222', 1, 'window'], ['234567', 0, 'window']]) {
  test(`(3) ${sig} (seed ${seed}, ${classes}): at least 20 motions of the group carry every listed line to a line of its class, and P-sides to P-sides`, (t) => {
    const S = sceneOf(sig, { seed, classes }), idx = new G.LineIndex(), lim = Math.sinh(S.R - 0.3);
    S.lines.forEach((l, i) => idx.add(l.n, i));
    const M = G.motionsOf(S, { far: 3.6, most: 200 });
    let motions = 0, sides = 0;
    for (const m of M) {
      let n = 0;
      for (const l of S.lines) {
        const gn = G.apply(m.g, l.n);
        if (Math.abs(gn[2]) > lim) continue;
        const j = idx.find(gn);
        assert.ok(j >= 0 && S.lines[j].k === l.k, `${sig}: a ${m.type} carries a line to no listed line of its class`);
        if (l.pSide) { assert.equal(S.lines[j].pSide, l.pSide * Math.sign(md(gn, S.lines[j].n)), `${sig}: a ${m.type} does not carry a P-side to a P-side`); n++; }
      }
      if (n > 0 || !S.lines.some((l) => l.pSide)) motions++;
      sides += n;
    }
    assert.ok(motions >= 20, `${sig}: ${motions} motions tested`);
    if (sig === '22222') {
      // every class of 22222 parts the five order-2 points two and three: a seal (two cone points on its lines), no P-side
      for (const c of S.classes) { assert.equal(c.twoSided, false); assert.ok(c.on > 0, `${c.typeName} is no seal`); }
      assert.equal(sides, 0);
    } else assert.ok(sides >= 20 * 20, `${sig}: ${sides} P-sides compared`);
    t.diagnostic(`${sig}: ${motions} motions (${M.filter((m) => m.det < 0).length} of det -1), ${sides} P-sides compared, ${S.classes.filter((c) => c.twoSided).length} of ${S.classes.length} classes two-sided`);
  });
}

/** The triangular faces of the arrangement of S.lines whose centroid lies within reach: { ids (three line indices), xs (crossing indices), corners, centroid, empty }. */
function trianglesOf(S, X, reach) {
  const key = (i, j) => (i < j ? i * S.lines.length + j : j * S.lines.length + i), at = new Map(), out = [];
  X.forEach((x, q) => at.set(key(x.i, x.j), q));
  for (const x of X) for (let c = x.j + 1; c < S.lines.length; c++) {
    const qac = at.get(key(x.i, c)), qbc = at.get(key(x.j, c));
    if (qac === undefined || qbc === undefined) continue;
    const xs = [at.get(key(x.i, x.j)), qac, qbc], P = xs.map((q) => X[q].p), ids = [x.i, x.j, c];
    if (!S.lines.every((l, k) => ids.includes(k) || P.every((p) => md(l.n, p) > 0) || P.every((p) => md(l.n, p) < 0))) continue;
    const cen = G.unitPt([0, 1, 2].map((k) => P[0][k] + P[1][k] + P[2][k]));
    if (cen[2] > Math.cosh(reach)) continue;
    // (corner 2 - t is the one off line t: P holds the crossings of (0,1), (0,2), (1,2))
    const inside = (p) => [0, 1, 2].every((k) => md(S.lines[ids[k]].n, p) * md(S.lines[ids[k]].n, P[2 - k]) > 0);
    out.push({ ids, xs, corners: P, centroid: cen, empty: !S.points.some((q) => inside(q.p)) });
  }
  return out;
}

for (const seed of [0, 1, 2]) {
  test(`(3) 3333 (seed ${seed}), one class per type, direction(+1) and (-1): over, over, under, under along every band; one cyclic empty triangle per fundamental domain, on no line's P-side`, () => {
    const S = sceneOf('3333', { seed, classes: 'shortestPerType' }), X = G.crossingsOf(S.lines, S.R - 0.3);
    for (const sign of [1, -1]) {
      const A = R.answersOf(S, R.direction(sign), X);
      assert.equal(A.fellBack, 0);
      // along every line, the runs of over and of under between its first and its last are two long
      const by = S.lines.map(() => []);
      X.forEach((x, q) => { by[x.i].push(q); by[x.j].push(q); });
      let runs = 0;
      by.forEach((list, i) => {
        const n = S.lines[i].n, f = G.footOf(n), T = G.mcross(n, f), s = (q) => Math.atanh(md(T, X[q].p) / -md(f, X[q].p));
        list.sort((u, v) => s(u) - s(v));
        const inner = (list.map((q) => (A.top[q] === i ? 'O' : 'U')).join('').match(/O+|U+/g) || []).slice(1, -1);
        for (const r of inner) { assert.equal(r.length, 2, `a run of ${r.length} along line ${i}`); runs++; }
      });
      assert.ok(runs > 80, `runs ${runs}`);
      // the triangles, by orbit of the group
      const reach = G.orbitsOf(S, []).reach, tri = trianglesOf(S, X, reach), O = G.orbitsOf(S, tri.map((x) => x.centroid));
      const orbits = new Map();
      tri.forEach((x, k) => {
        const cyc = !R.consistent(x.ids[0], x.ids[1], x.ids[2], A.top[x.xs[0]], A.top[x.xs[1]], A.top[x.xs[2]]);
        const off = x.ids.every((i) => S.lines[i].pSide * md(S.lines[i].n, x.centroid) < 0);
        const o = orbits.get(O.orbit[k]) || { empty: x.empty, cyc, off, n: 0 };
        assert.equal(o.empty, x.empty); assert.equal(o.cyc, cyc); assert.equal(o.off, off);
        o.n++; orbits.set(O.orbit[k], o);
      });
      const list = [...orbits.values()];
      assert.equal(Math.max(0, ...O.fixed), 0, 'a triangle kept by a motion');
      assert.equal(list.length, 4, `triangles in ${list.length} orbits`);
      assert.ok(list.every((o) => o.empty), 'a triangle with a cone point in it');
      const cyclic = list.filter((o) => o.cyc);
      assert.equal(cyclic.length, 1, `cyclic empty triangles in ${cyclic.length} orbits`);
      assert.equal(cyclic[0].off, true, 'the cyclic triangle lies on a P-side');
      assert.equal(list.filter((o) => o.off).length, 1);
    }
  });
}

// ---------------------------------------------------------------------------------------------------------------
// (4) cycle = alternating up to the global sign

for (const sig of ['3333', '3344', '2345', '2223', 'iiii']) {
  test(`(4) ${sig}, one class per type, seeds 0 to 2: cycle(+1) = alternating up to one sign at every crossing, and neither has a defect`, () => {
    for (const seed of [0, 1, 2]) {
      const S = sceneOf(sig, { seed, classes: 'shortestPerType' }), X = G.crossingsOf(S.lines, S.R - 0.3);
      assert.deepEqual(S.classes.map((c) => c.type).sort(), [0, 1, 2]);
      const alt = R.answersOf(S, R.alternating(), X), cyc = R.answersOf(S, R.cycle(1), X);
      assert.equal(alt.fellBack, 0, `${sig} seed ${seed}: ` + JSON.stringify(alt.why));
      assert.equal(cyc.fellBack + cyc.fused, 0);
      let same = 0;
      X.forEach((x, q) => { if (alt.top[q] === cyc.top[q]) same++; });
      assert.ok(same === 0 || same === X.length, `${sig} seed ${seed}: cycle = alternating at ${same} of ${X.length} crossings`);
      assert.equal(G.alternationDefects(S.lines, X, cyc.top).bad, 0);
      assert.ok(X.length > 60, `${sig} seed ${seed}: ${X.length} crossings`);
    }
  });
}

// ---------------------------------------------------------------------------------------------------------------
// (5) the exact clearance against a grid

// (this file's own: F, the disc point (u, v) on the hyperboloid, the line through a disc point in a direction)
const hypOf = (u, v) => { const r2 = u * u + v * v, k = 1 / (1 - r2); return [2 * u * k, 2 * v * k, (1 + r2) * k]; };
const Fof = (ns, ws, q) => { let m = 0; for (let i = 0; i < 3; i++) { const d = Math.asinh(Math.abs(md(ns[i], q))) / ws[i]; if (d > m) m = d; } return m; };
function lineAt(u, v, a) {
  const p = hypOf(u, v), n0 = [-Math.sin(a), Math.cos(a), 0], k = 1 / (1 + p[2]);
  const B = [1 + p[0] * p[0] * k, p[0] * p[1] * k, p[0], p[1] * p[0] * k, 1 + p[1] * p[1] * k, p[1], p[0], p[1], p[2]];
  const m = [0, 1, 2].map((r) => B[3 * r] * n0[0] + B[3 * r + 1] * n0[1] + B[3 * r + 2] * n0[2]), s = Math.sqrt(md(m, m));
  return m.map((x) => x / s);
}
/** The least F found from the disc point (u, v) by grids of 25 x 25 points of spacing h / 12, h quartered down to 1e-12. */
function walk(ns, ws, u, v, h) {
  let f = Fof(ns, ws, hypOf(u, v));
  for (; h > 1e-12; h /= 4) for (let moved = true, n = 0; moved && n < 400; n++) {
    moved = false;
    let bu = u, bv = v, bf = f;
    for (let a = -12; a <= 12; a++) for (let b = -12; b <= 12; b++) { const x = u + (a * h) / 12, y = v + (b * h) / 12; if (x * x + y * y < 0.9999999) { const g = Fof(ns, ws, hypOf(x, y)); if (g < bf) { bf = g; bu = x; bv = y; } } }
    if (bf < f) { u = bu; v = bv; f = bf; moved = true; }
  }
  return f;
}
/** 0 lies in the convex hull of the gradients of the largest terms at q (relative distance from 0 to the hull): q is the least point of the convex F. */
function certificate(ns, ws, q, rho) {
  const t1 = unitT([1 + md([1, 0, 0], q) * q[0], md([1, 0, 0], q) * q[1], md([1, 0, 0], q) * q[2]]);
  const t2 = unitT([q[1] * t1[2] - q[2] * t1[1], q[2] * t1[0] - q[0] * t1[2], -(q[0] * t1[1] - q[1] * t1[0])]);
  const gr = [];
  for (let i = 0; i < 3; i++) { const s = md(ns[i], q), d = Math.asinh(Math.abs(s)); if (d / ws[i] >= rho * (1 - 1e-7) - 1e-12) { const c = (s < 0 ? -1 : 1) / (Math.cosh(d) * ws[i]); gr.push([c * md(ns[i], t1), c * md(ns[i], t2)]); } }
  const big = Math.max(...gr.map((g) => Math.hypot(g[0], g[1]))), seg = (p, r) => { const dx = r[0] - p[0], dy = r[1] - p[1], L = dx * dx + dy * dy, t = L > 0 ? Math.max(0, Math.min(1, -(p[0] * dx + p[1] * dy) / L)) : 0; return Math.hypot(p[0] + t * dx, p[1] + t * dy); };
  if (gr.length === 1) return 1;
  if (gr.length === 2) return seg(gr[0], gr[1]) / big;
  const [A, B, C] = gr, cr = (p, r) => p[0] * r[1] - p[1] * r[0], s1 = cr([B[0] - A[0], B[1] - A[1]], [-A[0], -A[1]]), s2 = cr([C[0] - B[0], C[1] - B[1]], [-B[0], -B[1]]), s3 = cr([A[0] - C[0], A[1] - C[1]], [-C[0], -C[1]]);
  return (s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0) ? 0 : Math.min(seg(A, B), seg(B, C), seg(C, A)) / big;
}

test('(5) the exact clearance against a grid minimum on 200 random triples (random, nearly concurrent, thin, two lines apart, very unequal widths): reached at its point, certified least, nothing lower on the grid', (tt) => {
  const rnd = rng(7), kinds = ['random', 'concurrent', 'thin', 'apart', 'unequal'], tally = {}, worst = { below: 0, above: 0, cert: 0 };
  const pt = () => { const r = 0.55 * Math.sqrt(rnd()), a = 2 * Math.PI * rnd(); return [r * Math.cos(a), r * Math.sin(a)]; }, w = () => 0.03 + 0.09 * rnd();
  for (let t = 0; t < 200; t++) {
    const kind = kinds[t % kinds.length];
    let ns, ws;
    if (kind === 'random') { ns = [0, 1, 2].map(() => { const [u, v] = pt(); return lineAt(u, v, Math.PI * rnd()); }); ws = [w(), w(), w()]; }
    else if (kind === 'concurrent') { const [u, v] = pt(), e = Math.pow(10, -1 - 6 * rnd()); ns = [0, 1, 2].map((i) => lineAt(u + e * (rnd() - 0.5), v + e * (rnd() - 0.5), Math.PI * (i / 3 + 0.2 * rnd()))); ws = [w(), w(), w()]; }
    else if (kind === 'thin') { const [u, v] = pt(), a = Math.PI * rnd(), e = 0.002 + 0.05 * rnd(); ns = [lineAt(u, v, a), lineAt(u + 0.2 * Math.cos(a), v + 0.2 * Math.sin(a), a + e), lineAt(u - 0.15 * Math.sin(a), v + 0.15 * Math.cos(a), a + 1.2 + rnd())]; ws = [w(), w(), w()]; }
    else if (kind === 'apart') { const a = 2 * Math.PI * rnd(); ns = [lineAt(0.3 * Math.cos(a), 0.3 * Math.sin(a), a + Math.PI / 2), lineAt(-0.35 * Math.cos(a), -0.35 * Math.sin(a), a + Math.PI / 2 + 0.3 * (rnd() - 0.5)), lineAt(0.05, 0.02, a + 0.2 * (rnd() - 0.5))]; ws = [w(), w(), w()]; }
    else { ns = [0, 1, 2].map(() => { const [u, v] = pt(); return lineAt(u, v, Math.PI * rnd()); }); ws = [0.005 + 0.01 * rnd(), 0.05, 0.3 + 0.5 * rnd()]; }
    const ex = G.clearance(ns, ws);
    tally[ex.kind] = (tally[ex.kind] || 0) + 1;
    // the grid: 161 x 161 on the disc of radius 0.985, the best two cells walked down; and a walk from the exact point
    const cells = [];
    for (let a = 0; a < 161; a++) for (let b = 0; b < 161; b++) { const u = -0.985 + (1.97 * a) / 160, v = -0.985 + (1.97 * b) / 160; if (u * u + v * v < 0.985 * 0.985) cells.push([u, v, Fof(ns, ws, hypOf(u, v))]); }
    cells.sort((x, y) => x[2] - y[2]);
    const grid = Math.min(...cells.slice(0, 2).map(([u, v]) => walk(ns, ws, u, v, 1.97 / 160)));
    const qd = [ex.q[0] / (1 + ex.q[2]), ex.q[1] / (1 + ex.q[2])], local = walk(ns, ws, qd[0], qd[1], 1e-3);
    assert.ok(Math.abs(Fof(ns, ws, ex.q) - ex.rho) <= 1e-12 * (1 + ex.rho), `${t} ${kind}: rho is not F at q`);
    if (ex.rho < 1e-9) { assert.ok(grid < 1e-5, `${t}: clearance ${ex.rho}, grid ${grid}`); continue; }
    const c = certificate(ns, ws, ex.q, ex.rho);
    // (<n, q> carries an absolute error near 1e-16: F lower by 1e-14 is noise)
    assert.ok(Math.min(grid, local) >= ex.rho * (1 - 1e-9) - 1e-14, `${t} ${kind}: the grid finds ${Math.min(grid, local)} below ${ex.rho}`);
    assert.ok(c <= 1e-6, `${t} ${kind}: certificate ${c}`);
    worst.below = Math.max(worst.below, ex.rho - Math.min(grid, local));
    worst.above = Math.max(worst.above, (grid - ex.rho) / ex.rho);
    worst.cert = Math.max(worst.cert, c);
  }
  assert.ok(worst.above < 0.05, `the grid's walk stops ${worst.above} above the exact value`);
  tt.diagnostic(`kinds of least point ${JSON.stringify(tally)}; worst certificate ${worst.cert.toExponential(1)}, the grid's least value below rho by at most ${worst.below.toExponential(1)} (absolute: rounding), its walk from the grid stopping above rho by at most ${(100 * worst.above).toFixed(2)}%`);
});

// ---------------------------------------------------------------------------------------------------------------
// (7) one class of each type on 3333, over 20 states

/** How many lines of class kb the line l (of a class of length len) meets in one period, or null if a period does not fit within R - 0.2. */
function perPeriod(S, l, len, kb) {
  const f = G.footOf(l.n), half = Math.acosh(Math.cosh(S.R - 0.2) / f[2]), T = G.mcross(l.n, f), s = (p) => Math.atanh(md(T, p) / -md(f, p));
  const pos = [];
  for (const m of S.lines) { if (m.k !== kb) continue; const p = G.meet(l.n, m.n); if (p) { const x = s(p); if (Math.abs(x) <= half) pos.push(x); } }
  if (!(half > len / 2 + 1e-5)) return null;
  // (one period about the line's foot, [-len/2, len/2) moved by 1e-6: a crossing at one end has its translate at the
  // other, and the two are counted once)
  return pos.filter((x) => x >= -len / 2 - 1e-6 && x < len / 2 - 1e-6).length;
}

test("(7) 3333, shortestPerType, 20 states (the cut's Length 0.8 to 6 x Twist -0.4 to 0.45): three classes, one of each type in its colour, each pair crossing twice in a period of either", (t) => {
  let measured = 0;
  for (const L of [0.8, 1.6, 2.6, 4, 6]) for (const T of [-0.4, -0.1, 0.15, 0.45]) {
    const S = sceneOf(`k=3333&p=01a.a23&c=${L}_${T}_1`, { classes: 'shortestPerType', R: 5 });
    assert.equal(S.classes.length, 3, S.state);
    assert.deepEqual(S.classes.map((c) => c.type).sort(), [0, 1, 2], S.state);
    for (const c of S.classes) { assert.equal(c.typeName, TYPES[c.type][0]); assert.equal(c.colour.toUpperCase(), TYPES[c.type][1]); assert.ok(c.twoSided); }
    for (let a = 0; a < 3; a++) for (let b = a + 1; b < 3; b++) {
      const counts = [];
      for (const [x, y] of [[a, b], [b, a]]) {
        const l = S.lines.filter((q) => q.k === S.classes[x].k).sort((u, v) => Math.abs(u.n[2]) - Math.abs(v.n[2]))[0];
        const n = perPeriod(S, l, S.classes[x].len, S.classes[y].k);
        if (n !== null) counts.push(n);
      }
      assert.ok(counts.length >= 1, `${S.state}: no period of ${S.classes[a].typeName} or ${S.classes[b].typeName} fits`);
      for (const n of counts) assert.equal(n, 2, `${S.state}: ${S.classes[a].typeName} and ${S.classes[b].typeName} cross ${n} times in a period`);
      measured += counts.length;
    }
  }
  assert.ok(measured >= 100, `measured ${measured}`);
  t.diagnostic(`${measured} periods of 120 measured, every one 2 crossings`);
});

test('orbitsOf: on 3333 (seeds 0 to 3, one class per type) the crossings of two classes fall in two orbits, none kept by a motion', () => {
  for (const seed of [0, 1, 2, 3]) {
    const S = sceneOf('3333', { seed, classes: 'shortestPerType' }), reach = G.orbitsOf(S, []).reach, X = G.crossingsOf(S.lines, reach);
    assert.ok(reach > 1.9, `reach ${reach}`);
    for (let a = 0; a < 3; a++) for (let b = a + 1; b < 3; b++) {
      const ks = [S.classes[a].k, S.classes[b].k], pts = X.filter((x) => ks.includes(S.lines[x.i].k) && ks.includes(S.lines[x.j].k)).map((x) => x.p), O = G.orbitsOf(S, pts);
      assert.equal(O.count, 2, `seed ${seed}: ${S.classes[a].typeName} x ${S.classes[b].typeName}: ${pts.length} crossings in ${O.count} orbits`);
      assert.equal(Math.max(...O.fixed), 0);
    }
  }
  assert.throws(() => G.orbitsOf(sceneOf('3333', { seed: 1, classes: 'shortestPerType' }), [G.pointAt(3, 1)]), /beyond reach/);
});

// ---------------------------------------------------------------------------------------------------------------
// hidden centres: the group's own half turns told from hidden ones

test('hiddenCentres: own (a half turn of the group) exactly at the copies of cone points of even order; 3333 all hidden, 2223 all own, 2345 none', (t) => {
  const counts = {};
  for (const [sig, seed] of [['3333', 1], ['3344', 1], ['2223', 1], ['2233', 1], ['2345', 1]]) {
    const S = sceneOf(sig, { seed, classes: 'shortestPerType' }), H = hiddenCentres(S, G.crossingsOf(S.lines, 2.5));
    const even = S.cones.filter((q) => q.order % 2 === 0);
    for (const h of H) assert.equal(h.own, even.some((q) => G.dist(q.p, h.p) < 1e-6), `${sig}: a centre ${h.own ? 'own' : 'hidden'} ${h.own ? 'off' : 'at'} an even cone point`);
    counts[sig] = { hidden: H.filter((h) => !h.own).length, own: H.filter((h) => h.own).length };
  }
  assert.ok(counts['3333'].hidden > 20 && counts['3333'].own === 0, JSON.stringify(counts));
  assert.ok(counts['2223'].own > 20 && counts['2223'].hidden === 0, JSON.stringify(counts));
  assert.ok(counts['3344'].hidden > 0, JSON.stringify(counts));
  assert.equal(counts['2345'].hidden + counts['2345'].own, 0);
  t.diagnostic('centres within 2.5, seed 1, one class per type: ' + Object.entries(counts).map(([s, c]) => `${s} ${c.hidden} hidden, ${c.own} own`).join('; '));
});
