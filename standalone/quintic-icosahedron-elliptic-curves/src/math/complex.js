// complex.js — complex numbers as [re, im].

export const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
export const div = (a, b) => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };
export const scale = (a, s) => [a[0] * s, a[1] * s];
export const neg = (a) => [-a[0], -a[1]];
export const conj = (a) => [a[0], -a[1]];
export const inv = (a) => { const d = a[0] * a[0] + a[1] * a[1]; return [a[0] / d, -a[1] / d]; };
export const abs = (a) => Math.hypot(a[0], a[1]);
export const arg = (a) => Math.atan2(a[1], a[0]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const polar = (r, t) => [r * Math.cos(t), r * Math.sin(t)];
export const exp = (a) => { const e = Math.exp(a[0]); return [e * Math.cos(a[1]), e * Math.sin(a[1])]; };
export const ONE = [1, 0], ZERO = [0, 0], I = [0, 1];

// the square root with real part >= 0 (on the negative real axis: the one with imaginary part > 0)
export function sqrt(a) {
  const r = Math.hypot(a[0], a[1]);
  if (r === 0) return [0, 0];
  if (a[0] >= 0) { const re = Math.sqrt((r + a[0]) / 2); return [re, a[1] / (2 * re)]; }
  const im = Math.sqrt((r - a[0]) / 2);
  return a[1] >= 0 ? [a[1] / (2 * im), im] : [-a[1] / (2 * im), -im];
}

// a to a whole power n >= 0
export function powi(a, n) {
  let r = [1, 0], b = a;
  for (let k = n; k > 0; k >>= 1) { if (k & 1) r = mul(r, b); b = mul(b, b); }
  return r;
}

// the k-th root of z nearest to `prev`
export function rootNear(z, k, prev) {
  const r = Math.pow(abs(z), 1 / k), t = arg(z) / k;
  let best = null, bd = Infinity;
  for (let j = 0; j < k; j++) { const c = polar(r, t + 2 * Math.PI * j / k), d = dist(c, prev); if (d < bd) { bd = d; best = c; } }
  return best;
}

// all roots of a polynomial with complex coefficients c[0] + c[1] x + ... + c[n] x^n (Durand and Kerner's method)
export function polyRoots(c) {
  const n = c.length - 1, lead = c[n], a = c.map((x) => div(x, lead));
  const ev = (x) => { let s = [1, 0]; for (let k = n - 1; k >= 0; k--) s = add(mul(s, x), a[k]); return s; };
  let size = 0;
  for (let k = 0; k < n; k++) size = Math.max(size, Math.pow(abs(a[k]), 1 / (n - k)));
  let x = Array.from({ length: n }, (_v, k) => polar(size * 0.9 + 1e-300, 0.4 + 2 * Math.PI * k / n));
  for (let it = 0; it < 500; it++) {
    let moved = 0;
    x = x.map((xi, i) => {
      let d = [1, 0];
      for (let j = 0; j < n; j++) if (j !== i) d = mul(d, sub(xi, x[j]));
      const step = div(ev(xi), d);
      moved = Math.max(moved, abs(step) / (abs(xi) + 1e-300));
      return sub(xi, step);
    });
    if (moved < 1e-16) break;
  }
  return x;
}
