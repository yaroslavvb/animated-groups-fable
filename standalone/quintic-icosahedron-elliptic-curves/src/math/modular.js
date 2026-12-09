// modular.js — the upper half-plane side: j, the Rogers–Ramanujan continued fraction r, and the moves T and S.
//
//     q = e^(2 pi i tau)
//     j(tau) = 1728 E4^3 / (E4^3 - E6^2) = 1/q + 744 + 196884 q + ...
//     r(tau) = q^(1/5) / (1 + q / (1 + q^2 / (1 + q^3 / ...)))
//            = q^(1/5) prod_{n >= 1} (1 - q^n)^(n|5)            (n|5) = +1, -1, -1, +1, 0 for n = 1, 2, 3, 4, 5 mod 5
//
// Duke's form of the theorem (2005):  r(tau + 1) = zeta r(tau),   r(-1/tau) = (1 - phi r(tau)) / (phi + r(tau)),
// so r carries the moves T and S of the half-plane to two rotations of the icosahedron, and
//     j(tau) = J(r(tau)),      J = F^3 / V^5        (ico.js)

import { add, sub, mul, div, scale, exp, abs, polar, powi } from './complex.js';
import { rAlpha } from './ico.js';

const TWO_PI = 2 * Math.PI;

// bring tau into the usual region (|Re tau| <= 1/2, |tau| >= 1) by whole steps tau -> tau + n and flips tau -> -1/tau.
// moves: the steps made, in order, ['T', n] or ['S'].
export function reduce(tau) {
  let t = [tau[0], tau[1]];
  const moves = [];
  for (let it = 0; it < 400; it++) {
    const n = Math.round(t[0]);
    if (n !== 0) { t = [t[0] - n, t[1]]; moves.push(['T', -n]); }
    const d = t[0] * t[0] + t[1] * t[1];
    if (d < 1 - 1e-14) { t = [-t[0] / d, t[1] / d]; moves.push(['S']); } else break;
  }
  return { tau: t, moves };
}

// the product, as it stands: good when Im tau is not small
export function rProduct(tau) {
  const q = exp(mul([0, TWO_PI], tau)), q15 = exp(mul([0, TWO_PI / 5], tau)), aq = abs(q);
  const N = aq < 1e-300 ? 1 : Math.min(2000, Math.ceil(-40 / Math.log(aq)));
  let num = [1, 0], den = [1, 0], qn = [1, 0];
  for (let n = 1; n <= N; n++) {
    qn = mul(qn, q);
    const f = sub([1, 0], qn), m = n % 5;
    if (m === 1 || m === 4) num = mul(num, f);
    else if (m === 2 || m === 3) den = mul(den, f);
  }
  return mul(q15, div(num, den));
}

// the continued fraction itself, cut after `depth` levels (for showing that it is the same number)
export function rFraction(tau, depth = 60) {
  const q = exp(mul([0, TWO_PI], tau)), q15 = exp(mul([0, TWO_PI / 5], tau));
  let tail = [1, 0];
  for (let n = depth; n >= 1; n--) {
    let qn = [1, 0];
    for (let k = 0; k < n; k++) qn = mul(qn, q);
    tail = add([1, 0], div(qn, tail));
  }
  return div(q15, tail);
}

// r at any tau of the upper half-plane: bring tau into the usual region, take the product there, and undo the moves
// with the two rotations
export function rr(tau) {
  const { tau: t, moves } = reduce(tau);
  let z = rProduct(t);
  for (let i = moves.length - 1; i >= 0; i--) {
    const m = moves[i];
    z = m[0] === 'S' ? rAlpha(z) : mul(polar(1, -TWO_PI * m[1] / 5), z);
  }
  return z;
}

const sigma = (k, n) => { let s = 0; for (let d = 1; d <= n; d++) if (n % d === 0) s += Math.pow(d, k); return s; };
const TERMS = 40, S3 = [], S5 = [];
for (let n = 1; n <= TERMS; n++) { S3.push(sigma(3, n)); S5.push(sigma(5, n)); }

export function eisenstein(tau) {
  const q = exp(mul([0, TWO_PI], tau));
  let e4 = [1, 0], e6 = [1, 0], qn = [1, 0];
  for (let n = 1; n <= TERMS; n++) {
    qn = mul(qn, q);
    if (abs(qn) * S5[n - 1] < 1e-18) break;
    e4 = add(e4, scale(qn, 240 * S3[n - 1]));
    e6 = sub(e6, scale(qn, 504 * S5[n - 1]));
  }
  return { E4: e4, E6: e6, q };
}

// j at any tau of the upper half-plane:  j = E4^3 / Delta,  Delta = q prod (1 - q^n)^24
// (not 1728 E4^3 / (E4^3 - E6^2) in floating point: for small q the two terms cancel)
export function jOf(tau) {
  const { E4, q } = eisenstein(reduce(tau).tau);
  let p = [1, 0], qn = [1, 0];
  for (let n = 1; n <= TERMS; n++) {
    qn = mul(qn, q);
    if (abs(qn) < 1e-18) break;
    p = mul(p, sub([1, 0], qn));
  }
  return div(mul(mul(E4, E4), E4), mul(q, powi(p, 24)));
}

export const moveT = (tau) => [tau[0] + 1, tau[1]];
export const moveS = (tau) => { const d = tau[0] * tau[0] + tau[1] * tau[1]; return [-tau[0] / d, tau[1] / d]; };
