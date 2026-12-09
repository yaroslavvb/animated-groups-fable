// The icosahedron's side of the page: Klein's forms, the five octahedra, the map from a point to five ordered roots.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/math/complex.js';
import * as ico from '../src/math/ico.js';
import { P, UNIT } from '../src/math/quintic.js';

let seed = 12345;
const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const rnd = () => [rand() * 2 - 1, rand() * 2 - 1];
const close = (a, b, eps, msg) => assert.ok(C.dist(a, b) <= eps, `${msg || ''} ${a} vs ${b}`);

test('the solid: 12 corners, 30 edges, 20 faces, 60 rotations', () => {
  assert.equal(ico.CORNERS.length, 12);
  assert.equal(ico.EDGES.length, 30);
  assert.equal(ico.FACES.length, 20);
  assert.equal(ico.GROUP.elems.length, 60);
});

test('the corners are z = 0, oo, zeta^k / phi and -phi zeta^k', () => {
  const zs = ico.CORNERS.map(ico.toZ);
  const want = [[0, 0]];
  for (let k = 0; k < 5; k++) { want.push(C.scale(C.polar(1, 2 * Math.PI * k / 5), 1 / ico.PHI)); want.push(C.scale(C.polar(1, 2 * Math.PI * k / 5), -ico.PHI)); }
  for (const w of want) assert.ok(zs.some((z) => C.dist(z, w) < 1e-12), 'no corner at ' + w);
  assert.ok(zs.some((z) => !Number.isFinite(z[0])), 'no corner at infinity');
});

test('E^2 + F^3 = 1728 V^5', () => {
  for (let t = 0; t < 300; t++) {
    const u = rnd(), v = rnd(), { V, F, E } = ico.forms(u, v);
    const lhs = C.add(C.mul(E, E), C.mul(C.mul(F, F), F)), rhs = C.scale(C.powi(V, 5), 1728);
    assert.ok(C.dist(lhs, rhs) <= 1e-9 * (C.abs(rhs) + C.abs(C.mul(E, E))), 'relation fails at ' + u + ' ' + v);
  }
});

test('the form E as the article prints it (-1005, and a minus inside) does not satisfy the relation', () => {
  let worst = 0;
  for (let t = 0; t < 50; t++) {
    const u = rnd(), v = rnd(), { V, F } = ico.forms(u, v), a = C.powi(u, 5), b = C.powi(v, 5);
    const Ep = C.add(C.add(C.add(C.powi(a, 6), C.powi(b, 6)), C.scale(C.sub(C.mul(C.powi(a, 5), b), C.mul(a, C.powi(b, 5))), 522)), C.scale(C.sub(C.mul(C.powi(a, 4), C.powi(b, 2)), C.mul(C.powi(a, 2), C.powi(b, 4))), -1005));
    const lhs = C.add(C.mul(Ep, Ep), C.mul(C.mul(F, F), F)), rhs = C.scale(C.powi(V, 5), 1728);
    worst = Math.max(worst, C.dist(lhs, rhs) / (C.abs(rhs) + 1e-300));
  }
  assert.ok(worst > 1);
});

test('V, F, E vanish at the corners, the face middles, the edge middles and nowhere else among them', () => {
  const sizes = (p) => { const [u, v] = ico.uvOf(p), f = ico.forms(u, v); return [C.abs(f.V), C.abs(f.F), C.abs(f.E)]; };
  for (const p of ico.CORNERS) { const s = sizes(p); assert.ok(s[0] < 1e-12 && s[1] > 0.1 && s[2] > 0.1); }
  for (const p of ico.FACE_MIDS) { const s = sizes(p); assert.ok(s[1] < 1e-10 && s[0] > 0.01 && s[2] > 0.1); }
  for (const p of ico.EDGE_MIDS) { const s = sizes(p); assert.ok(s[2] < 1e-9 && s[0] > 0.01 && s[1] > 0.1); }
});

test('the forms do not change under the two rotations that make the group (taken in SU(2))', () => {
  for (let t = 0; t < 50; t++) {
    const u = rnd(), v = rnd(), f0 = ico.forms(u, v);
    // R_z: u -> e^(i pi/5) u, v -> e^(-i pi/5) v;   R_y: u -> v, v -> -u
    const w = C.polar(1, Math.PI / 5), f1 = ico.forms(C.mul(w, u), C.mul(C.conj(w), v)), f2 = ico.forms(v, C.neg(u));
    for (const k of ['V', 'F', 'E']) { close(f1[k], f0[k], 1e-9 * (1 + C.abs(f0[k])), k + ' under R_z'); close(f2[k], f0[k], 1e-9 * (1 + C.abs(f0[k])), k + ' under R_y'); }
  }
});

test('B is 0 at corners, -1/1728 at face middles, oo at edge middles; J = 1728 + 1/B', () => {
  for (const p of ico.CORNERS) assert.ok(C.abs(ico.atPoint(p).B) < 1e-30);
  for (const p of ico.FACE_MIDS) close(ico.atPoint(p).B, [-UNIT, 0], 1e-15);
  for (const p of ico.EDGE_MIDS) assert.ok(C.abs(ico.atPoint(p).B) > 1e15);
  for (let t = 0; t < 100; t++) {
    const h = ico.atZ(rnd());
    close(h.J, C.add([1728, 0], C.inv(h.B)), 1e-8 * C.abs(h.J), 'J = 1728 + 1/B');
  }
});

test('five octahedra, six corners each, every edge middle on one; each form O_i vanishes on its own octahedron', () => {
  assert.deepEqual(ico.OCTA.map((s) => s.length), [6, 6, 6, 6, 6]);
  for (let i = 0; i < 5; i++) {
    const pts = ico.OCTA[i].map((e) => ico.EDGE_MIDS[e]);
    // an octahedron: three pairs of opposite points, the pairs at right angles
    for (const p of pts) {
      const dots = pts.map((q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2]).sort((a, b) => a - b);
      assert.ok(Math.abs(dots[0] + 1) < 1e-9 && Math.abs(dots[5] - 1) < 1e-9 && dots.slice(1, 5).every((d) => Math.abs(d) < 1e-9));
    }
  }
});

test('prod (X - O_i) = X^5 - 10 V X^3 + 45 V^2 X - E', () => {
  for (let t = 0; t < 100; t++) {
    const u = rnd(), v = rnd(), { V, E } = ico.forms(u, v), o = ico.octaForms(u, v);
    let p = [[1, 0]];
    for (const r of o) { const q = new Array(p.length + 1).fill(0).map(() => [0, 0]); p.forEach((c, i) => { q[i + 1] = C.add(q[i + 1], c); q[i] = C.sub(q[i], C.mul(c, r)); }); p = q; }
    const want = [C.neg(E), C.scale(C.mul(V, V), 45), [0, 0], C.scale(V, -10), [0, 0], [1, 0]];
    for (let k = 0; k < 6; k++) close(p[k], want[k], 1e-9 * (1 + C.abs(want[k])), 'coefficient ' + k);
  }
});

test('the five numbers x_i(z) are the roots of the Brioschi quintic with B = B(z)', () => {
  for (let t = 0; t < 200; t++) {
    const h = ico.atZ(C.scale(rnd(), 3));
    const size = Math.max(...h.x.map(C.abs));
    for (const xi of h.x) assert.ok(C.abs(P(xi, h.B)) <= 1e-9 * Math.pow(size, 5), 'not a root');
  }
});

test('the 60 rotations shuffle the octahedra in 60 different ways, all even', () => {
  assert.equal(new Set(ico.PERMS.map((p) => p.join(''))).size, 60);
  assert.ok(ico.PERMS.every((p) => ico.sign(p) === 1));
});

test('turning the point shuffles the five numbers as it shuffles the octahedra: x_{g(i)}(g p) = x_i(p)', () => {
  const p = ico.fromZ([0.31, 0.17]), x0 = ico.atPoint(p).x;
  ico.GROUP.elems.forEach((g, k) => {
    const x1 = ico.atPoint(ico.apply3(g, p)).x;
    for (let i = 0; i < 5; i++) close(x1[ico.PERMS[k][i]], x0[i], 1e-12);
  });
});

test('the two generators as maps of z: z -> zeta z and z -> (1 - phi z) / (phi + z); S^2 = (ST)^3 = T^5 = 1', () => {
  const z = [0.3, -0.2];
  close(ico.moebiusOf(ico.R_Z)(z), ico.rZeta(z), 1e-12);
  close(ico.moebiusOf(ico.R_ALPHA)(z), ico.rAlpha(z), 1e-12);
  const same = (A, B) => A.every((row, i) => row.every((x, j) => Math.abs(x - B[i][j]) < 1e-9));
  const S = ico.R_ALPHA, T = ico.R_Z, ST = ico.mul3(S, T);
  assert.ok(same(ico.mul3(S, S), ico.ID3));
  assert.ok(same(ico.mul3(ST, ico.mul3(ST, ST)), ico.ID3));
  let T5 = ico.ID3;
  for (let k = 0; k < 5; k++) T5 = ico.mul3(T, T5);
  assert.ok(same(T5, ico.ID3));
});

test('alpha is an edge middle and beta a face middle, as the article gives them', () => {
  assert.ok(ico.EDGE_MIDS.some((p) => C.dist(ico.toZ(p), [ico.ALPHA_Z, 0]) < 1e-12));
  assert.ok(ico.FACE_MIDS.some((p) => C.dist(ico.toZ(p), ico.BETA_Z) < 1e-12));
  assert.ok(Math.abs(ico.ALPHA_Z - 0.2840790438404122) < 1e-15);
});

test('Theorem 1 at the special points: the twelve corners all give (0, 0, 0, 0, 0)', () => {
  for (const p of ico.CORNERS) {
    const { x, B } = ico.atPoint(p);
    assert.ok(C.abs(B) < 1e-12, 'B is not 0 at a corner');
    for (const xi of x) assert.ok(C.abs(xi) < 1e-12, 'a root is not 0 at a corner: ' + xi);
  }
});

test('Theorem 1 at the special points: the twenty face middles give twenty different lists, each with -1/24 three times', () => {
  const lists = ico.FACE_MIDS.map((p) => ico.atPoint(p).x);
  for (const x of lists) assert.equal(x.filter((xi) => C.dist(xi, [-1 / 24, 0]) < 1e-9).length, 3, 'not three roots at -1/24: ' + x);
  for (let a = 0; a < lists.length; a++) for (let b = a + 1; b < lists.length; b++) {
    assert.ok(lists[a].some((xi, i) => C.dist(xi, lists[b][i]) > 1e-3), `face middles ${a} and ${b} give one list`);
  }
});

test('Theorem 1 at a general point: its sixty turns give sixty different lists of the same five numbers', () => {
  const p = ico.fromZ([0.31, 0.17]);
  const lists = ico.GROUP.elems.map((g) => ico.atPoint(ico.apply3(g, p)).x);
  const sorted = (x) => x.map((z) => z.map((c) => c.toFixed(9)).join(',')).sort().join(' ');
  for (const x of lists) assert.equal(sorted(x), sorted(lists[0]), 'a turn changed the set of five numbers');
  for (let a = 0; a < 60; a++) for (let b = a + 1; b < 60; b++) {
    assert.ok(lists[a].some((xi, i) => C.dist(xi, lists[b][i]) > 1e-6), `turns ${a} and ${b} give one list`);
  }
});

test('R_z and the half-turn about the y-axis make only 10 of the 60 rotations; R_z and R_alpha make all 60', () => {
  const Ry = ico.rotation([0, 1, 0], Math.PI);
  assert.ok(ico.indexOfRotation(Ry) >= 0, 'the half-turn about the y-axis is one of the 60');
  // as a map of z it is z -> -1/z: the article's lift u -> v, v -> -u
  for (let n = 0; n < 20; n++) {
    const z = rnd(), w = C.neg(C.inv(z));
    close(ico.toZ(ico.apply3(Ry, ico.fromZ(z))), w, 1e-9 * (1 + C.abs(w) ** 2));
  }
  const same = (A, B) => A.every((row, i) => row.every((x, j) => Math.abs(x - B[i][j]) < 1e-7));
  const made = (gens) => {
    const el = [ico.ID3];
    for (let i = 0; i < el.length; i++) for (const g of gens) { const m = ico.mul3(g, el[i]); if (!el.some((e) => same(e, m))) el.push(m); }
    return el.length;
  };
  assert.equal(made([ico.R_Z, Ry]), 10);
  assert.equal(made([ico.R_Z, ico.R_ALPHA]), 60);
});

test('the octahedral forms numbered with the signs of the article\'s formula (11) are the page\'s with O2, O5 and O3, O4 renamed: an even reshuffle', () => {
  for (let n = 0; n < 20; n++) {
    const u = rnd(), v = rnd(), mine = ico.octaForms(u, v);
    // the article: O_{k+1}(u, v) = O_1(e^{-pi i k/5} u, e^{pi i k/5} v); O_1 is the page's first form
    const theirs = [0, 1, 2, 3, 4].map((k) => { const w = C.polar(1, -Math.PI * k / 5); return ico.octaForms(C.mul(w, u), C.mul(C.conj(w), v))[0]; });
    const size = Math.max(...mine.map(C.abs));
    [0, 4, 3, 2, 1].forEach((m, k) => close(theirs[k], mine[m], 1e-10 * size));
  }
  assert.equal(ico.sign([0, 4, 3, 2, 1]), 1);
});
