// The half-plane's side: j, the Rogers–Ramanujan fraction, Duke's theorem, Gauss's mean and the periods.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/math/complex.js';
import * as ico from '../src/math/ico.js';
import * as mod from '../src/math/modular.js';
import * as A from '../src/math/agm.js';

let seed = 4242;
const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const close = (a, b, eps, msg) => assert.ok(C.dist(a, b) <= eps, `${msg || ''} ${a} vs ${b}`);
const RHO = [-0.5, Math.sqrt(3) / 2];

test('j(i) = 1728, j(rho) = 0, j(2i) = 66^3, j = 1/q + 744 + 196884 q + ...', () => {
  close(mod.jOf([0, 1]), [1728, 0], 1e-9);
  assert.ok(C.abs(mod.jOf(RHO)) < 1e-9);
  close(mod.jOf([0, 2]), [287496, 0], 1e-7);
  const tau = [0.123, 1.9], q = C.exp(C.mul([0, 2 * Math.PI], tau));
  const head = C.add(C.add(C.inv(q), [744, 0]), C.scale(q, 196884));
  assert.ok(C.dist(mod.jOf(tau), head) < 3e7 * C.abs(q) ** 2);          // the next term is 21493760 q^2
  const wrong = C.add(C.add(C.inv(q), [744, 0]), C.scale(C.mul(q, q), 196884));   // as the article prints it
  assert.ok(C.dist(mod.jOf(tau), wrong) > 0.5 * 196884 * C.abs(q));
});

test('E4^3 - E6^2 = 1728 Delta, Delta = q prod (1 - q^n)^24', () => {
  const tau = [0.2, 1.1], { E4, E6, q } = mod.eisenstein(tau);
  let p = [1, 0], qn = [1, 0];
  for (let n = 1; n < 200; n++) { qn = C.mul(qn, q); p = C.mul(p, C.sub([1, 0], qn)); }
  const delta = C.mul(q, C.powi(p, 24));
  close(C.sub(C.powi(E4, 3), C.mul(E6, E6)), C.scale(delta, 1728), 1e-12);
});

test('the fraction and the product are one function', () => {
  for (let t = 0; t < 40; t++) {
    const tau = [rand() * 2 - 1, 0.5 + rand()];
    close(mod.rFraction(tau, 80), mod.rProduct(tau), 1e-13);
  }
});

test('Ramanujan: r(e^(-2 pi)) = sqrt((5 + sqrt5)/2) - (sqrt5 + 1)/2', () => {
  close(mod.rr([0, 1]), [Math.sqrt((5 + Math.sqrt(5)) / 2) - (Math.sqrt(5) + 1) / 2, 0], 1e-15);
  close(mod.rFraction([0, 1]), [ico.ALPHA_Z, 0], 1e-15);
});

test('the three special values: r(i oo) = 0, r(i) = alpha, r(rho) = beta; and r((7 + i)/5) = i, r(0) = 1/phi', () => {
  assert.ok(C.abs(mod.rr([0, 40])) < 1e-20);
  close(mod.rr([0, 1]), [ico.ALPHA_Z, 0], 1e-15);
  close(mod.rr(RHO), ico.BETA_Z, 1e-15);
  close(mod.rr([1.4, 0.2]), [0, 1], 1e-14);
  close(mod.rr([0, 1e-4]), [1 / ico.PHI, 0], 1e-12);        // not (1 + sqrt5)/2, as the article prints
});

test('Duke: r(tau + 1) = zeta r(tau) and r(-1/tau) = (1 - phi r)/(phi + r), straight from the product', () => {
  for (let t = 0; t < 200; t++) {
    const tau = [rand() * 2 - 1, 0.45 + rand() * 0.9], r = mod.rProduct(tau);
    close(mod.rProduct(mod.moveT(tau)), ico.rZeta(r), 1e-13);
    close(mod.rProduct(mod.moveS(tau)), ico.rAlpha(r), 1e-12);
  }
});

test('r is unchanged by Gamma(5): tau -> tau + 5 and tau -> tau / (5 tau + 1)', () => {
  for (let t = 0; t < 50; t++) {
    const tau = [rand() * 2 - 1, 0.2 + rand()], r = mod.rr(tau);
    close(mod.rr([tau[0] + 5, tau[1]]), r, 1e-12 * (1 + C.abs(r)));
    close(mod.rr(C.div(tau, C.add(C.scale(tau, 5), [1, 0]))), r, 1e-10 * (1 + C.abs(r)));
  }
});

test('j(tau) = J(r(tau)), J = F^3 / V^5', () => {
  for (let t = 0; t < 300; t++) {
    const tau = [rand() * 3 - 1.5, 0.12 + rand() * 1.6], j = mod.jOf(tau), J = ico.atZ(mod.rr(tau)).J;
    assert.ok(C.dist(j, J) <= 1e-9 * C.abs(j) + 1e-7, `j ${j} J ${J} at ${tau}`);
  }
});

test('the mean: M(1, sqrt2) = pi / 2.62205755429..., in four steps', () => {
  const g = A.agmReal(1, Math.SQRT2);
  assert.ok(Math.abs(Math.PI / g.value - 2.6220575542921198) < 1e-14);
  assert.ok(g.steps.length - 1 <= 5);
  // the number of right digits about doubles: the gaps a_n - b_n go like the square of the one before
  const gaps = g.steps.map(([a, b]) => Math.abs(a - b));
  assert.ok(gaps[2] < gaps[1] * gaps[1] && gaps[3] < gaps[2] * gaps[2] * 2);
});

test('Gauss, 30 May 1799: the lemniscate integral 2 int_0^1 dx / sqrt(1 - x^4) is pi / M(1, sqrt2)', () => {
  // by the substitution x = sin(t) the integrand is 1 / sqrt(1 + sin^2 t) on [0, pi/2]; Simpson's rule
  const N = 2000, h = Math.PI / 2 / N, f = (t) => 1 / Math.sqrt(1 + Math.sin(t) ** 2);
  let s = f(0) + f(Math.PI / 2);
  for (let k = 1; k < N; k++) s += (k % 2 ? 4 : 2) * f(k * h);
  assert.ok(Math.abs(2 * s * h / 3 - Math.PI / A.agmReal(1, Math.SQRT2).value) < 1e-12);
});

test('the periods by the mean, real case, against the integral: w1 = 2 int_{e3}^oo dx / sqrt(4x^3 - g2 x - g3)', () => {
  // e = -2, 0.5, 1.5:  4(x + 2)(x - 0.5)(x - 1.5)
  const e = [-2, 0.5, 1.5], w1 = Math.PI / A.agmReal(Math.sqrt(e[2] - e[0]), Math.sqrt(e[2] - e[1])).value;
  // x = e3 + s^2/(1 - s)^2 ... simpler: x = e3 + t^2, dx = 2t dt, integrand 2t / sqrt(4 t^2 (t^2 + e3 - e1)(t^2 + e3 - e2))
  //   = 1 / sqrt((t^2 + 3.5)(t^2 + 1)) on [0, oo); t = tan(u)
  //   (at u = pi/2 the integrand tends to 1)
  const N = 4000, h = Math.PI / 2 / N, f = (u) => { const t = Math.tan(u), c = Math.cos(u); return u >= Math.PI / 2 - 1e-12 ? 1 : 1 / Math.sqrt((t * t + 3.5) * (t * t + 1)) / (c * c); };
  let s = f(0) + f(Math.PI / 2);
  for (let k = 1; k < N; k++) s += (k % 2 ? 4 : 2) * f(k * h);
  assert.ok(Math.abs(2 * s * h / 3 - w1) < 1e-9, `${2 * s * h / 3} vs ${w1}`);
});

test('tau from j by the mean has that j, for complex j', () => {
  let n = 0;
  for (let t = 0; t < 1500; t++) {
    const j = C.polar(Math.exp(rand() * 13 - 3), rand() * 2 * Math.PI);            // |j| from 0.05 to 22000
    if (C.dist(j, [1728, 0]) < 1) continue;
    const got = A.tauOfJ(j);
    assert.ok(got.tau[1] > 0);
    assert.ok(C.dist(mod.jOf(got.tau), j) <= 1e-8 * (1 + C.abs(j)), `j ${j}: got ${mod.jOf(got.tau)}`);
    n++;
  }
  assert.ok(n > 1000);
});

test('the tau the mean returns is the ratio of the two periods it returns, and lies above the real line', () => {
  let n = 0;
  for (let t = 0; t < 3000; t++) {
    const j = C.polar(Math.exp(rand() * 13 - 3), rand() * 2 * Math.PI);
    if (C.dist(j, [1728, 0]) < 1) continue;
    const got = A.tauOfJ(j), ratio = C.div(got.w2, got.w1);
    assert.ok(got.tau[1] > 0);
    assert.ok(C.dist(ratio, got.tau) <= 1e-12 * C.abs(got.tau), `j ${j}: tau ${got.tau}, w2/w1 ${ratio}`);
    n++;
  }
  assert.ok(n > 2000);
});

test('three real roots: the periods are step 9\'s, w1 = pi / M(sqrt(e3 - e1), sqrt(e3 - e2)), w2 = pi i / M(sqrt(e3 - e1), sqrt(e2 - e1))', () => {
  // j > 1728 is the curve of a positive B = w / 1728: its cubic has three real roots
  for (let k = 1; k <= 400; k++) {
    const w = k * 0.01, got = A.tauOfJ([1728 + 1728 / w, 0]);
    assert.ok(got.e.every((x) => Math.abs(x[1]) < 1e-12), `a root is not real at w = ${w}`);
    const e = got.e.map((x) => x[0]).sort((a, b) => a - b);
    const w1 = Math.PI / A.agmReal(Math.sqrt(e[2] - e[0]), Math.sqrt(e[2] - e[1])).value;
    const w2 = Math.PI / A.agmReal(Math.sqrt(e[2] - e[0]), Math.sqrt(e[1] - e[0])).value;
    close(got.w1, [w1, 0], 1e-11 * w1, `w1 at w = ${w}`);
    close(got.w2, [0, w2], 1e-11 * w2, `w2 at w = ${w}`);
    close(got.tau, [0, w2 / w1], 1e-11, `tau at w = ${w}`);
  }
});

test('only a positive B gives a curve with three real roots', () => {
  const rootsOf = (w) => A.tauOfJ(C.add([1728, 0], C.inv(C.scale(w, 1 / 1728)))).e;
  for (const w of [[0.03, 0], [0.5, 0], [7, 0]]) assert.ok(rootsOf(w).every((x) => Math.abs(x[1]) < 1e-12));
  for (const w of [[-0.03, 0], [-0.5, 0], [-0.99, 0], [-1.01, 0], [-7, 0], [0.5, 0.01], [0.5, -0.4], [-0.5, 0.3], [0, 1], [0, -2]]) {
    assert.ok(rootsOf(w).some((x) => Math.abs(x[1]) > 1e-6), `all three roots real at w = ${w}`);
  }
});
