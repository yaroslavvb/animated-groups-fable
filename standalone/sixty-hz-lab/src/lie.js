// lie.js — one-parameter motions of the Poincaré disc, as 2×2 spinors.
//
// A motion of the disc that keeps its hand is w -> (a w + b) / (conj(b) w + conj(a)), |a|^2 - |b|^2 = 1, stored the
// way the page stores it: [Re a, Im a, Re b, Im b, flip] (handles.js psu*). A steady motion of the screen is
// exp(t X) with X = [[i k, b], [conj(b), -i k]]: k is half the turning rate (radians per second, counter-clockwise),
// b half the sliding velocity (hyperbolic units per second, as a complex number). X^2 = (|b|^2 - k^2) I, so
//
//   exp(t X) = c I + s X,   c = cosh(th), s = sinh(th) / th * t   (th = t sqrt(|b|^2 - k^2), cos / sin when negative).
//
// Every technique in the lab asks one question: where was the thing now at screen point w, a time tau ago (or
// where will it be)? The answer is exp(tau X) w, and both the JavaScript here and the shaders (labExp in lab-gl.js)
// compute it by the same three lines.

/** A steady motion: turning rate in radians per second, sliding velocity (vx, vy) in hyperbolic units per second. */
export const gen = (turn = 0, vx = 0, vy = 0) => ({ k: turn / 2, br: vx / 2, bi: vy / 2 });

export const genDelta = (X) => X.br * X.br + X.bi * X.bi - X.k * X.k;

/** exp(tau X) as a spinor [Re a, Im a, Re b, Im b, 0]. */
export function genExp(X, tau) {
  const d = genDelta(X) * tau * tau;
  let c, s;
  if (d > 1e-10) { const th = Math.sqrt(d); c = Math.cosh(th); s = Math.sinh(th) / th; }
  else if (d < -1e-10) { const th = Math.sqrt(-d); c = Math.cos(th); s = Math.sin(th) / th; }
  else { c = 1 + d / 2; s = 1 + d / 6; }
  s *= tau;
  return [c, s * X.k, s * X.br, s * X.bi, 0];
}

/** The steady motion that makes the step g in the time T: X with exp(T X) = g (g keeps the plane's hand). */
export function genLog(g, T) {
  const sign = g[0] < 0 ? -1 : 1;
  const n = Math.sqrt(Math.max(1e-30, g[0] * g[0] + g[1] * g[1] - g[2] * g[2] - g[3] * g[3]));
  const c = (sign * g[0]) / n, ai = (sign * g[1]) / n, br = (sign * g[2]) / n, bi = (sign * g[3]) / n;
  let f;
  if (c > 1 + 1e-12) { const th = Math.acosh(c); f = th / Math.sinh(th); }
  else if (c < 1 - 1e-12) { const th = Math.acos(Math.max(-1, c)); f = th / Math.sin(th); }
  else f = 1;
  return { k: (ai * f) / T, br: (br * f) / T, bi: (bi * f) / T };
}

export const genZero = () => ({ k: 0, br: 0, bi: 0 });
export const genIsZero = (X) => Math.abs(X.k) + Math.abs(X.br) + Math.abs(X.bi) < 1e-12;

/** How far (in units of the disc's radius) the screen point w moves in the time tau. */
export function travel(X, tau, w) {
  const g = genExp(X, tau);
  const u = w[0], v = w[1];
  const nr = g[0] * u - g[1] * v + g[2], ni = g[0] * v + g[1] * u + g[3];
  const dr = g[2] * u + g[3] * v + g[0], di = g[2] * v - g[3] * u - g[1];
  const d2 = dr * dr + di * di;
  return Math.hypot((nr * dr + ni * di) / d2 - u, (ni * dr - nr * di) / d2 - v);
}
