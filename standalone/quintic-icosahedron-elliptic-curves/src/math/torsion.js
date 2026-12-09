// torsion.js — the 25 points of order 5 on the torus C / (Z tau + Z), and their bases.
//
// A point is (a, b), a and b mod 5: the class of (a tau + b) / 5.
// A pair (p, q) is a basis when  det = p_a q_b - p_b q_a  is not 0 mod 5, and a primitive basis when det = 1.
//     480 = 24 x 20 bases,  120 primitive ones,  60 after  (p, q) ~ (-p, -q)   (the flip x -> -x of the curve).
// A primitive basis is a matrix of SL(2, Z/5) with rows p and q. Lifted to SL(2, Z) it moves tau to
//     tau' = (p_a tau + p_b) / (q_a tau + q_b),
// and the pair (curve, basis) is the point r(tau') of the icosahedron: the rotation rho(matrix) applied to r(tau),
// with rho(T) = R_Z and rho(S) = R_ALPHA.

import { R_Z, R_ALPHA, ID3, mul3 } from './ico.js';

export const mod5 = (n) => ((n % 5) + 5) % 5;
export const det5 = (p, q) => mod5(p[0] * q[1] - p[1] * q[0]);
const mulM = (x, y) => [x[0] * y[0] + x[1] * y[2], x[0] * y[1] + x[1] * y[3], x[2] * y[0] + x[3] * y[2], x[2] * y[1] + x[3] * y[3]].map(mod5);
export const T5 = [1, 1, 0, 1], S5 = [0, 4, 1, 0];

// SL(2, Z/5) by words in T and S: key 'abcd' -> { m, word, rot }
function build() {
  const out = new Map(), start = { m: [1, 0, 0, 1], word: '', rot: ID3 };
  out.set('1001', start);
  const queue = [start];
  while (queue.length) {
    const cur = queue.shift();
    for (const [name, g, rot] of [['T', T5, R_Z], ['S', S5, R_ALPHA]]) {
      const m = mulM(g, cur.m), key = m.join('');
      if (out.has(key)) continue;
      const next = { m, word: name + cur.word, rot: mul3(rot, cur.rot) };
      out.set(key, next);
      queue.push(next);
    }
  }
  return out;
}
export const SL25 = build();

// the rotation of the icosahedron that belongs to the primitive basis (p, q); null if the pair is not one
export function rotationOfBasis(p, q) {
  if (det5(p, q) !== 1) return null;
  return SL25.get([p[0], p[1], q[0], q[1]].map(mod5).join('')).rot;
}

export const POINTS = [];
for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) POINTS.push([a, b]);
export const isZero = (p) => mod5(p[0]) === 0 && mod5(p[1]) === 0;
export function counts() {
  let bases = 0, primitive = 0;
  for (const p of POINTS) for (const q of POINTS) {
    const d = det5(p, q);
    if (d !== 0) bases++;
    if (d === 1) primitive++;
  }
  return { bases, primitive, upToSign: primitive / 2 };
}
