// The quintic's side: the numbering of Figure 1, the two loops, the lift to the sphere, the algorithm, and the bases.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/math/complex.js';
import * as ico from '../src/math/ico.js';
import * as mod from '../src/math/modular.js';
import * as Q from '../src/math/quintic.js';
import * as tor from '../src/math/torsion.js';

let seed = 777;
const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

test('home: x5 is real, x3 and x2 the pair on the right, x1 and x4 the pair on the left (Figure 1)', () => {
  const x = Q.numberedRootsOnAxis(Q.HOME_W);
  assert.ok(Math.abs(x[4][1]) < 1e-15 && x[4][0] < 0);
  assert.ok(x[2][0] > 0 && x[2][1] > 0 && C.dist(x[1], C.conj(x[2])) < 1e-15);
  assert.ok(x[0][0] < 0 && x[0][1] > 0 && C.dist(x[3], C.conj(x[0])) < 1e-15);
  for (const xi of x) assert.ok(C.abs(Q.P(xi, [Q.HOME_W * Q.UNIT, 0])) < 1e-13 * C.abs(xi) ** 5);
});

test('the loop sigma round 0 shuffles the roots as (1 4 3 5 2); the loop gamma round -1/1728 as (1 5 3)', () => {
  const d = new Q.Dance();
  assert.equal(ico.cycleText(d.walk(Q.loopSigma)), '(1 4 3 5 2)');
  d.reset();
  assert.equal(ico.cycleText(d.walk(Q.loopGamma)), '(1 5 3)');
});

test('gamma keeps clear of the pins, passes over 0 and goes once round -1 counter-clockwise', () => {
  let turnsMinus1 = 0, turns0 = 0, prev = Q.loopGamma(0), minPin = Infinity;
  const ang = (a, b) => { let x = Math.atan2(b[1], b[0]) - Math.atan2(a[1], a[0]); while (x > Math.PI) x -= 2 * Math.PI; while (x < -Math.PI) x += 2 * Math.PI; return x; };
  for (let k = 1; k <= 4000; k++) {
    const w = Q.loopGamma(k / 4000);
    turnsMinus1 += ang(C.sub(prev, [-1, 0]), C.sub(w, [-1, 0]));
    turns0 += ang(prev, w);
    minPin = Math.min(minPin, C.abs(w), C.dist(w, [-1, 0]));
    prev = w;
  }
  assert.ok(Math.abs(turnsMinus1 - 2 * Math.PI) < 1e-6 && Math.abs(turns0) < 1e-6);
  assert.ok(minPin > 0.25);
});

test('the two shuffles generate all 60 even shuffles of five things', () => {
  const s = [3, 0, 4, 2, 1], g = [4, 1, 0, 3, 2];             // (1 4 3 5 2) and (1 5 3) as maps of 0..4
  const seen = new Set(['01234']), queue = [[0, 1, 2, 3, 4]];
  while (queue.length) {
    const p = queue.pop();
    for (const h of [s, g]) { const n = p.map((i) => h[i]), k = n.join(''); if (!seen.has(k)) { seen.add(k); queue.push(n); } }
  }
  assert.equal(seen.size, 60);
});

test('dragging: any closed walk of w brings the roots back to places, as an even shuffle', () => {
  const d = new Q.Dance();
  for (let t = 0; t < 12; t++) {
    d.reset();
    for (let k = 0; k < 6; k++) d.moveTo([rand() * 4 - 2.5, rand() * 3 - 1.5]);
    assert.equal(ico.sign(d.goHome()), 1);
  }
});

test('over home the sphere has 60 points, giving the 60 even orders; one of them is Figure 1 itself', () => {
  const p = Q.homePoint(), places = Q.numberedRootsOnAxis(Q.HOME_W), orders = new Set();
  for (const g of ico.GROUP.elems) {
    const h = ico.atPoint(ico.apply3(g, p));
    assert.ok(C.dist(h.B, [Q.HOME_W * Q.UNIT, 0]) < 1e-15);
    const perm = h.x.map((xi) => places.findIndex((pl) => C.dist(pl, xi) < 1e-9));
    assert.ok(perm.every((k) => k >= 0) && ico.sign(perm) === 1);
    orders.add(perm.join(''));
  }
  assert.equal(orders.size, 60);
  assert.ok(orders.has('01234'));
});

test('the loops lifted to the sphere: sigma is a fifth of a turn about a corner, gamma a third about a face middle', () => {
  const p0 = Q.homePoint();
  const lift = (path) => { let p = p0; for (let k = 1; k <= 3000; k++) p = Q.liftTo(p, C.scale(path(k / 3000), Q.UNIT)); return p; };
  const turnOf = (p1) => ico.GROUP.elems.findIndex((g) => { const q = ico.apply3(g, p0); return Math.hypot(q[0] - p1[0], q[1] - p1[1], q[2] - p1[2]) < 1e-6; });
  const angle = (g) => Math.acos((g[0][0] + g[1][1] + g[2][2] - 1) / 2) * 180 / Math.PI;
  const axis = (g) => { const a = [g[2][1] - g[1][2], g[0][2] - g[2][0], g[1][0] - g[0][1]], l = Math.hypot(...a); return a.map((x) => x / l); };
  const onOneOf = (list, a) => list.some((c) => Math.abs(Math.abs(c[0] * a[0] + c[1] * a[1] + c[2] * a[2]) - 1) < 1e-9);
  const ks = turnOf(lift(Q.loopSigma)), kg = turnOf(lift(Q.loopGamma));
  assert.ok(ks > 0 && kg > 0);
  assert.ok(Math.abs(angle(ico.GROUP.elems[ks]) - 72) < 1e-6 && onOneOf(ico.CORNERS, axis(ico.GROUP.elems[ks])));
  assert.ok(Math.abs(angle(ico.GROUP.elems[kg]) - 120) < 1e-6 && onOneOf(ico.FACE_MIDS, axis(ico.GROUP.elems[kg])));
  // and the five numbers at the far end are the shuffled ones
  const places = Q.numberedRootsOnAxis(Q.HOME_W);
  const end = (k) => ico.atPoint(ico.apply3(ico.GROUP.elems[k], p0)).x.map((xi) => places.findIndex((pl) => C.dist(pl, xi) < 1e-9));
  assert.equal(ico.cycleText(end(ks)), '(1 4 3 5 2)');
  assert.equal(ico.cycleText(end(kg)), '(1 5 3)');
});

test('the algorithm finds the five roots, for B all over the plane', () => {
  let n = 0;
  for (let t = 0; t < 2500; t++) {
    const w = C.polar(Math.exp((rand() * 2 - 1) * Math.log(40)), rand() * 2 * Math.PI);
    if (C.dist(w, [-1, 0]) < 0.02) continue;
    const B = C.scale(w, Q.UNIT), s = Q.solve(B), direct = Q.rootsDirect(B), size = Math.max(...direct.map(C.abs));
    const used = new Set();
    for (const xi of s.x) {
      const k = direct.findIndex((dx, i) => !used.has(i) && C.dist(dx, xi) < 1e-9 * size);
      assert.ok(k >= 0, `a root is missing at w = ${w}`);
      used.add(k);
    }
    assert.ok(C.dist(s.Bback, B) < 1e-10 * C.abs(B));
    assert.ok(s.tau[1] >= Math.sqrt(3) / 2 - 1e-9 && Math.abs(s.tau[0]) <= 0.5 + 1e-9);
    n++;
  }
  assert.ok(n > 2000);
});

test('the algorithm gives the roots in an even order of Figure 1, all along the positive axis', () => {
  for (const w of [0.02, 0.1, 0.5, 1, 3, 12]) {
    const x = Q.numberedRootsOnAxis(w), s = Q.solve([w * Q.UNIT, 0]);
    const perm = s.x.map((xi) => x.findIndex((pl) => C.dist(pl, xi) < 1e-9 * C.abs(pl)));
    assert.ok(perm.every((k) => k >= 0), 'roots do not match at w = ' + w);
    assert.equal(ico.sign(perm), 1, 'odd order at w = ' + w);
  }
});

test('bases of the 5-torsion: 480 = 24 x 20, 120 primitive, 60 up to sign', () => {
  assert.deepEqual(tor.counts(), { bases: 480, primitive: 120, upToSign: 60 });
  assert.equal(tor.SL25.size, 120);
});

test('a primitive basis and its negative give one rotation; the 120 give all 60', () => {
  const same = (A, B) => A.every((row, i) => row.every((x, j) => Math.abs(x - B[i][j]) < 1e-9));
  const rots = [];
  for (const p of tor.POINTS) for (const q of tor.POINTS) {
    const r = tor.rotationOfBasis(p, q);
    if (!r) continue;
    assert.ok(same(r, tor.rotationOfBasis(p.map((x) => -x), q.map((x) => -x))));
    if (!rots.some((x) => same(x, r))) rots.push(r);
  }
  assert.equal(rots.length, 60);
});

test('the basis (p, q) of C/(Z tau + Z) is the point r((p_a tau + p_b)/(q_a tau + q_b)) = rotation(r(tau))', () => {
  const tau = [0.21, 1.13], z = mod.rr(tau);
  // whole-number lifts of a few matrices of determinant 1
  for (const [a, b, c, d] of [[1, 1, 0, 1], [0, -1, 1, 0], [2, 1, 1, 1], [3, 2, 4, 3], [1, 0, 3, 1], [7, 3, 2, 1], [4, -1, 1, 0]]) {
    assert.equal(a * d - b * c, 1);
    const tau2 = C.div(C.add(C.scale(tau, a), [b, 0]), C.add(C.scale(tau, c), [d, 0]));
    const rot = tor.rotationOfBasis([a, b], [c, d]);
    assert.ok(C.dist(mod.rr(tau2), ico.toZ(ico.apply3(rot, ico.fromZ(z)))) < 1e-11, `matrix ${[a, b, c, d]}`);
  }
});

test('fibres of X(5) over j = 1728, 0, oo have 30, 20, 12 points: so do the edge middles, face middles, corners', () => {
  // points of the upper half-plane mod Gamma(5) over tau = i, rho, i oo  <->  cosets of the stabilisers in PSL(2, 5)
  const orbit = (start) => { const seen = []; for (const g of ico.GROUP.elems) { const q = ico.apply3(g, start); if (!seen.some((s) => Math.hypot(s[0] - q[0], s[1] - q[1], s[2] - q[2]) < 1e-9)) seen.push(q); } return seen.length; };
  assert.equal(orbit(ico.fromZ(mod.rr([0, 1]))), 30);
  assert.equal(orbit(ico.fromZ(mod.rr([-0.5, Math.sqrt(3) / 2]))), 20);
  assert.equal(orbit(ico.fromZ(mod.rr([0, 50]))), 12);
});

// ---------- the algorithm's choice of order (the last figure of the page) ----------
const rootsAt = (w) => Q.solve([w[0] * Q.UNIT, w[1] * Q.UNIT]).x;
// the shuffle p with y[i] = x[p[i]]
const matchRoots = (x, y) => y.map((yi) => { let b = -1, bd = Infinity; x.forEach((xj, j) => { const d = C.dist(xj, yi); if (d < bd) { bd = d; b = j; } }); return b; });

test('at home the algorithm numbers the roots as Figure 1 does, shuffled by (1 5 3)', () => {
  const p = matchRoots(Q.numberedRootsOnAxis(Q.HOME_W), rootsAt([Q.HOME_W, 0]));
  assert.equal(ico.cycleText(p), '(1 5 3)');
});

test('the algorithm changes its numbering only where B crosses the negative real axis', () => {
  let s = 4242;
  const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  let offCut = 0, quietCrossing = 0, crossings = 0;
  for (let trial = 0; trial < 60; trial++) {
    const a = [-3 + 5 * rnd(), -2 + 4 * rnd()], b = [-3 + 5 * rnd(), -2 + 4 * rnd()], N = 240;
    let prev = null, prevW = null;
    for (let k = 0; k <= N; k++) {
      const w = [a[0] + (b[0] - a[0]) * k / N, a[1] + (b[1] - a[1]) * k / N];
      if (Math.hypot(w[0], w[1]) < 0.06 || Math.hypot(w[0] + 1, w[1]) < 0.04) { prev = null; continue; }
      const x = rootsAt(w);
      if (prev) {
        const size = Math.max(...x.map((v) => C.abs(v))), move = Math.max(...x.map((v, i) => C.dist(v, prev[i]))) / size;
        const crosses = (prevW[1] > 0) !== (w[1] > 0) && (w[0] + prevW[0]) / 2 < 0;
        if (crosses) { crossings++; if (move <= 0.2) quietCrossing++; } else if (move > 0.2) offCut++;
      }
      prev = x; prevW = w;
    }
  }
  assert.ok(crossings > 10);
  assert.equal(offCut, 0);
  assert.equal(quietCrossing, 0);
});

test('across the cut the numbering changes by the shuffle of T between 0 and -1/1728, of S beyond', () => {
  const across = (re) => ico.cycleText(matchRoots(rootsAt([re, 1e-6]), rootsAt([re, -1e-6])));
  const shuffleOf = (rot) => ico.cycleText(ico.PERMS[ico.indexOfRotation(rot)]);
  assert.equal(across(-0.5), '(1 5 4 3 2)');
  assert.equal(across(-2), '(2 3)(4 5)');
  assert.equal(shuffleOf(ico.R_Z), '(1 5 4 3 2)');
  assert.equal(shuffleOf(ico.R_ALPHA), '(2 3)(4 5)');
});

test('the discriminant of P_B is 5^5 B^8 (1 + 1728 B)^2', () => {
  for (let n = 0; n < 12; n++) {
    const B = C.scale(C.polar(0.3 + 2.5 * rand(), 2 * Math.PI * rand()), Q.UNIT), x = Q.rootsDirect(B);
    let disc = C.ONE;
    for (let i = 0; i < 5; i++) for (let k = i + 1; k < 5; k++) { const d = C.sub(x[i], x[k]); disc = C.mul(disc, C.mul(d, d)); }
    const f = C.add(C.ONE, C.scale(B, 1728)), want = C.scale(C.mul(C.powi(B, 8), C.mul(f, f)), 3125);
    assert.ok(C.dist(disc, want) < 1e-7 * C.abs(want), `B = ${B}: ${disc} against ${want}`);
  }
});

test('at B = -1/1728 three roots meet, at x = -1/24: P, P\' and P\'\' vanish there together', () => {
  const B = [-Q.UNIT, 0], x = [-1 / 24, 0];
  assert.ok(C.abs(Q.P(x, B)) < 1e-20 && C.abs(Q.dP(x, B)) < 1e-18);
  const second = C.add(C.scale(C.powi(x, 3), 20), C.scale(C.mul(B, x), 60));        // P'' = 20 x^3 + 60 B x
  assert.ok(C.abs(second) < 1e-17);
  const third = C.add(C.scale(C.mul(x, x), 60), C.scale(B, 60));                   // P''' = 60 x^2 + 60 B, not zero: three roots, not four
  assert.ok(C.abs(third) > 0.05);
});

test('the last figure: the tau it shows is the ratio of the two periods it shows, all over its window', () => {
  let n = 0;
  for (let re = -2.28; re <= 1.28; re += 0.04) for (let im = -1.78; im <= 1.78; im += 0.04) {
    const w = [re, im];
    if (Math.hypot(w[0], w[1]) < 0.06 || Math.hypot(w[0] + 1, w[1]) < 0.035) continue;
    const s = Q.solve(C.scale(w, Q.UNIT)), ratio = C.div(s.w2, s.w1);
    assert.ok(s.tauRaw[1] > 0, `tau below the real line at w = ${w}`);
    assert.ok(C.dist(ratio, s.tauRaw) <= 1e-12 * C.abs(s.tauRaw), `w = ${w}: tau ${s.tauRaw}, w2/w1 ${ratio}`);
    n++;
  }
  assert.ok(n > 7000);
});

test('the point depends on B alone: any other tau of the same torus is moved to the same tau', () => {
  const T = mod.moveT, S = mod.moveS;
  const others = [(t) => T(t), (t) => S(t), (t) => S(T(T(t))), (t) => T(S(T(S(T(t))))), (t) => S(T(S(S(T(T(T(t)))))))];
  let n = 0;
  for (let t = 0; t < 700; t++) {
    const w = C.polar(Math.exp((rand() * 2 - 1) * Math.log(40)), rand() * 2 * Math.PI);
    if (C.dist(w, [-1, 0]) < 0.02 || (w[0] < 0 && Math.abs(w[1]) < 0.02 * Math.abs(w[0]))) continue;      // keep off the cut
    const s = Q.solve(C.scale(w, Q.UNIT));
    for (const g of others) assert.ok(C.dist(mod.reduce(g(s.tauRaw)).tau, s.tau) < 1e-9, `w = ${w}`);
    n++;
  }
  assert.ok(n > 500);
});
