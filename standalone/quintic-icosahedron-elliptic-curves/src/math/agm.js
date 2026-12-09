// agm.js — Gauss's arithmetic–geometric mean, and the periods of an elliptic curve from it.
//
//     a, b  ->  (a + b) / 2,  sqrt(ab)        again and again; both run to one number M(a, b), doubling the number of
//                                             right digits at every step.
//
// For complex a and b a square root has two values. The right one is the one nearer to the new a (Cox 1984): then the
// two still close in on each other, and the limit is the "simplest" value of the mean.
//
// The curve  y^2 = 4x^3 - g2 x - g3 = 4(x - e1)(x - e2)(x - e3)  is C / (Z w1 + Z w2), and (Gauss for real roots;
// Cremona and Thongjunthug 2013 in general)
//     w_i = pi / M( sqrt(e_i - e_j), sqrt(e_i - e_k) )           {i, j, k} = {1, 2, 3}
// are periods when the two square roots are chosen on one side of each other (Re(a conj b) >= 0); any two of the
// three span the lattice.

import { add, sub, mul, div, scale, neg, sqrt, abs, polyRoots } from './complex.js';

// real a, b > 0: the list of pairs, until they agree to the last digit
export function agmReal(a, b) {
  const steps = [[a, b]];
  for (let n = 0; n < 40; n++) {
    const a1 = (a + b) / 2, b1 = Math.sqrt(a * b);
    a = a1; b = b1;
    steps.push([a, b]);
    if (Math.abs(a - b) <= 4e-16 * Math.abs(a)) break;
  }
  return { value: (a + b) / 2, steps };
}

const sameSide = (a, b) => a[0] * b[0] + a[1] * b[1] >= 0;

export function agm(a, b) {
  const steps = [[a, b]];
  for (let n = 0; n < 60; n++) {
    const a1 = scale(add(a, b), 0.5);
    let b1 = sqrt(mul(a, b));
    if (!sameSide(a1, b1)) b1 = neg(b1);
    a = a1; b = b1;
    steps.push([a, b]);
    if (abs(sub(a, b)) <= 4e-16 * abs(a)) break;
  }
  return { value: scale(add(a, b), 0.5), steps };
}

export function periods(g2, g3) {
  // the three roots: the one furthest right first, the one furthest left second, the middle one last. For three real
  // roots e1 < e2 < e3 that is e3, e1, e2, and the first two periods are then, up to sign, the two of step 9:
  //     pi / M(sqrt(e3 - e1), sqrt(e3 - e2))      and      pi i / M(sqrt(e3 - e1), sqrt(e2 - e1))
  const r = polyRoots([neg(g3), neg(g2), [0, 0], [4, 0]]).sort((a, b) => (b[0] - a[0]) || (b[1] - a[1]));
  const e = [r[0], r[2], r[1]];
  const one = (i, j, k) => {
    const a0 = sqrt(sub(e[i], e[j]));
    let b0 = sqrt(sub(e[i], e[k]));
    if (!sameSide(a0, b0)) b0 = neg(b0);
    const m = agm(a0, b0);
    return { w: div([Math.PI, 0], m.value), steps: m.steps };
  };
  const p1 = one(0, 1, 2), p2 = one(1, 2, 0), p3 = one(2, 0, 1);
  return { e, w: [p1.w, p2.w, p3.w], steps: [p1.steps, p2.steps, p3.steps] };
}

// a tau of the curve with invariant j (j not 0 and not 1728), by the mean; Im tau > 0
export function tauOfJ(j) {
  const k = div(j, sub(j, [1728, 0])), g2 = scale(k, 3), g3 = neg(k);
  const per = periods(g2, g3);
  // tau = w2 / w1 has to lie above the real line; when it does not, -w2 is taken for w2 (as good a period), so that
  // the tau returned is always the ratio of the two periods returned
  let w2 = per.w[1], tau = div(w2, per.w[0]);
  if (tau[1] < 0) { tau = neg(tau); w2 = neg(w2); }
  return { g2, g3, e: per.e, w1: per.w[0], w2, w3: per.w[2], steps: per.steps, tau };
}
