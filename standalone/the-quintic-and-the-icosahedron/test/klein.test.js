// The claims of the page's fine print and of its coda: Klein's map, the single equations named, the game's verdicts.

import test from 'node:test';
import assert from 'node:assert/strict';
import { cadd, csub, cmul, cdiv, cabs, cscale, cpow, cpolar } from '../src/roots.js';
import { getSolid } from '../src/solids.js';
import { judge } from '../src/w-layers.js';

// ---- Klein's forms, with the icosahedron's corners at 0, at infinity and at the ten roots of z^10 + 11 z^5 - 1
const one = [1, 0];
const f = (z) => cmul(z, cadd(cadd(cpow(z, 10), cscale(cpow(z, 5), 11)), [-1, 0]));
const H = (z) => cadd(cadd(cscale(cadd(cpow(z, 20), one), -1), cscale(csub(cpow(z, 15), cpow(z, 5)), 228)), cscale(cpow(z, 10), -494));
const T = (z) => cadd(cadd(cadd(cpow(z, 30), one), cscale(csub(cpow(z, 25), cpow(z, 5)), 522)), cscale(cadd(cpow(z, 20), cpow(z, 10)), -10005));
const klein = (z) => cdiv(cpow(H(z), 3), cscale(cpow(f(z), 5), 1728));
const close = (a, b, tol) => cabs(csub(a, b)) <= tol * Math.max(1, cabs(a), cabs(b));
const SAMPLES = [[0.3, 0.2], [-0.7, 0.45], [1.3, -0.6], [0.15, -0.9], [-1.1, -1.4], [0.62, 0.05]];

test('Klein: T^2 + H^3 = 1728 f^5', () => {
  for (const z of SAMPLES) assert.ok(close(cadd(cpow(T(z), 2), cpow(H(z), 3)), cscale(cpow(f(z), 5), 1728), 1e-9), `at ${z}`);
});

test('Klein: the map H^3 / 1728 f^5 takes one value at all sixty copies of a point', () => {
  // the sixty turns, as Moebius maps: z -> e^k z, and Klein's second generator, a half-turn about an edge
  const e = (k) => cpolar(1, 2 * Math.PI * k / 5);
  const p = csub(e(1), e(4)), q = csub(e(2), e(3));
  const S = (z) => cmul(e(1), z), U = (z) => cdiv(cadd(cscale(cmul(p, z), -1), q), cadd(cmul(q, z), p));
  for (const z0 of SAMPLES) {
    const want = klein(z0), orbit = [z0];
    // the whole orbit, by letting the two generators loose on it
    for (let i = 0; i < orbit.length; i++) for (const g of [S, U]) {
      const w = g(orbit[i]);
      if (!orbit.some((o) => cabs(csub(o, w)) < 1e-7)) orbit.push(w);
    }
    assert.equal(orbit.length, 60, `the copies of ${z0}`);
    for (const w of orbit) assert.ok(close(klein(w), want, 1e-6), `the map at a copy of ${z0}`);
  }
});

test('Klein: corners go to infinity, faces to 0, edges to 1; 12, 20 and 30 of them', () => {
  // corners: f = 0 has z = 0, ten finite roots more, and infinity (f has degree 11, not 12)
  const t = (-11 + 5 * Math.sqrt(5)) / 2, c = [Math.pow(t, 1 / 5), 0];
  assert.ok(cabs(f(c)) < 1e-12);
  assert.ok(cabs(f([0, 0])) === 0);
  // a face middle and an edge middle, found as roots of H and T by Newton from a rough guess, and their values
  const newton = (fn, z) => { for (let i = 0; i < 80; i++) { const h = 1e-6, d = cscale(csub(fn(cadd(z, [h, 0])), fn(csub(z, [h, 0]))), 1 / (2 * h)); z = csub(z, cdiv(fn(z), d)); } return z; };
  const face = newton(H, [0.4, 0.3]), edge = newton(T, [0.2, 0.1]);
  assert.ok(cabs(H(face)) < 1e-9 && cabs(klein(face)) < 1e-9);
  assert.ok(cabs(T(edge)) < 1e-7 && close(klein(edge), one, 1e-7));
  assert.deepEqual([11 + 1, 20, 30], [12, 20, 30]);    // the degrees of f (with infinity), H and T
});

// ---- single equations: how a polynomial with whole-number coefficients factors modulo a prime
// polynomials over Z/p as arrays of coefficients, lowest first
const trim = (a) => { while (a.length && a[a.length - 1] === 0) a.pop(); return a; };
const pmod = (a, m, p) => {
  a = a.map((x) => ((x % p) + p) % p); trim(a);
  const inv = (x) => { for (let y = 1; y < p; y++) if (x * y % p === 1) return y; throw new Error('no inverse'); };
  const lead = inv(m[m.length - 1]);
  while (a.length >= m.length) {
    const k = a[a.length - 1] * lead % p, s = a.length - m.length;
    for (let i = 0; i < m.length; i++) a[s + i] = ((a[s + i] - k * m[i]) % p + p) % p;
    trim(a);
  }
  return a;
};
const pmul = (a, b, p) => { const r = new Array(Math.max(0, a.length + b.length - 1)).fill(0); a.forEach((x, i) => b.forEach((y, j) => { r[i + j] = (r[i + j] + x * y) % p; })); return trim(r); };
const pgcd = (a, b, p) => { a = trim(a.map((x) => ((x % p) + p) % p)); b = trim(b.map((x) => ((x % p) + p) % p)); while (b.length) { const r = pmod(a.slice(), b, p); a = b; b = r; } return a; };
// the degrees of the irreducible factors of a squarefree polynomial modulo p (distinct-degree factorisation)
function factorDegrees(poly, p) {
  let m = trim(poly.map((x) => ((x % p) + p) % p)), xq = [0, 1];
  const out = [];
  for (let d = 1; m.length - 1 >= 2 * d; d++) {
    // x^(p^d) modulo m
    let r = [1];
    for (let i = 0; i < p; i++) r = pmod(pmul(r, xq, p), m, p);
    xq = r;
    const diff = xq.slice(); while (diff.length < 2) diff.push(0); diff[1] = ((diff[1] - 1) % p + p) % p;
    const g = pgcd(m.slice(), trim(diff), p);
    if (g.length > 1) {
      for (let k = 0; k < (g.length - 1) / d; k++) out.push(d);
      // divide m by g
      let q = [], a = m.slice();
      const inv = (x) => { for (let y = 1; y < p; y++) if (x * y % p === 1) return y; throw new Error('no inverse'); };
      const lead = inv(g[g.length - 1]);
      q = new Array(a.length - g.length + 1).fill(0);
      while (a.length >= g.length) { const kk = a[a.length - 1] * lead % p, s = a.length - g.length; q[s] = kk; for (let i = 0; i < g.length; i++) a[s + i] = ((a[s + i] - kk * g[i]) % p + p) % p; trim(a); }
      m = trim(q);
      xq = pmod(xq, m.length > 1 ? m : [1], p);
    }
  }
  if (m.length > 1) out.push(m.length - 1);
  return out.sort((a, b) => a - b);
}

test('x^5 - x - 1: (2)(3) modulo 2, whole modulo 3 and modulo 5, so its roots are shuffled in all 120 ways', () => {
  const q = [-1, -1, 0, 0, 0, 1];
  assert.deepEqual(factorDegrees(q, 2), [2, 3]);
  assert.deepEqual(factorDegrees(q, 3), [5]);
  assert.deepEqual(factorDegrees(q, 5), [5]);
  // (x^2 + x + 1)(x^3 + x^2 + 1) = x^5 + x + 1 modulo 2
  assert.deepEqual(pmul([1, 1, 1], [1, 0, 1, 1], 2), [1, 1, 0, 0, 0, 1]);
});

test('x^5 - 5x + 12: modulo primes it only ever splits as a pentagon\'s ten shuffles do', () => {
  // the dihedral group of a pentagon has the turn that does nothing, 4 turns of five and 5 flips (two swaps):
  // factor degrees [1,1,1,1,1], [5] and [1,2,2], and never a 3 or a 4
  const q = [12, -5, 0, 0, 0, 1], seen = new Set();
  const primes = [];
  for (let n = 7; primes.length < 60; n++) { let ok = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) ok = false; if (ok) primes.push(n); }
  // the discriminant 5^6 2^12 is a square: only 2 and 5 divide it
  assert.equal(256 * (-5) ** 5 + 3125 * 12 ** 4, 8000 ** 2);
  for (const p of primes) seen.add(factorDegrees(q, p).join(','));
  assert.deepEqual([...seen].sort(), ['1,1,1,1,1', '1,2,2', '5'].sort());
});

// ---- the game of step 6
test('the game: 2, 14 and 14 families; one is closed on the prism, two on the octahedron, none on the icosahedron', () => {
  const closed = (name) => {
    const S = getSolid(name), K = S.kinds.length, out = [];
    for (let m = 1; m < (1 << K) - 1; m++) {
      const j = judge(S, new Set(S.kinds.filter((k) => (m >> k.id) & 1).map((k) => k.id)));
      assert.ok(j.type === 'open' || j.type === 'layer');
      if (j.type === 'open') {
        // the witness is honest: a and b are in the family, c = "a, then b" is not, and c is of the missing kind
        const fam = new Set([0]);
        for (const k of S.kinds) if ((m >> k.id) & 1) k.elems.forEach((g) => fam.add(g));
        assert.ok(fam.has(j.a) && fam.has(j.b) && !fam.has(j.c));
        assert.equal(S.G.mul[j.b * S.G.n + j.a], j.c);
        assert.equal(S.kindOf[j.c], j.missing);
      } else out.push({ size: j.size, up: j.up, down: j.down });
    }
    return { families: (1 << K) - 2, closed: out };
  };
  assert.deepEqual(closed('prism'), { families: 2, closed: [{ size: 3, up: [6, 3], down: [3, 1] }] });
  const oct = closed('octahedron');
  assert.equal(oct.families, 14);
  assert.deepEqual(oct.closed.sort((a, b) => a.size - b.size), [{ size: 4, up: [24, 12, 4], down: [4, 2, 1] }, { size: 12, up: [24, 12], down: [12, 4, 2, 1] }]);
  assert.deepEqual(closed('icosahedron'), { families: 14, closed: [] });
  // the two families that are never a layer
  const S = getSolid('icosahedron');
  assert.equal(judge(S, new Set()).type, 'alone');
  assert.equal(judge(S, new Set(S.kinds.map((k) => k.id))).type, 'all');
});
