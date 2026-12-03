// plane.js — the motions of the Euclidean plane, with the same handles as lie.js has for the disc.
//
// A motion is [c, s, x, y]: w -> (c + i s) w + (x + i y), a turn and then a shift. A steady motion is the same
// { k, br, bi } as in lie.js, read so that one slider means one speed on the screen in both pictures:
//   it turns by 2 k radians a second, and the picture's middle leaves at (br, bi) units a second.
// exp(tau X): the turn theta = 2 k tau, and the shift b (e^{i theta} - 1) / (2 i k)  (b tau when k is 0).

export const eI = () => [1, 0, 0, 0];
/** g after h. */
export function eMul(g, h) {
  return [g[0] * h[0] - g[1] * h[1], g[1] * h[0] + g[0] * h[1], g[0] * h[2] - g[1] * h[3] + g[2], g[1] * h[2] + g[0] * h[3] + g[3]];
}
export function eInv(g) {
  return [g[0], -g[1], -(g[0] * g[2] + g[1] * g[3]), -(-g[1] * g[2] + g[0] * g[3])];
}
export const eApply = (g, w) => [g[0] * w[0] - g[1] * w[1] + g[2], g[1] * w[0] + g[0] * w[1] + g[3]];
export const eIsId = (g) => Math.abs(g[0] - 1) < 1e-13 && Math.abs(g[1]) < 1e-13 && Math.hypot(g[2], g[3]) < 1e-13;

// (sin th) / th and (1 - cos th) / th
const AB = (th) => (Math.abs(th) > 1e-5 ? [Math.sin(th) / th, (1 - Math.cos(th)) / th] : [1 - (th * th) / 6, th / 2]);

export function eExp(X, tau) {
  const th = 2 * X.k * tau, [A, B] = AB(th);
  return [Math.cos(th), Math.sin(th), tau * (X.br * A - X.bi * B), tau * (X.br * B + X.bi * A)];
}
/** The steady motion that makes the step g in the time T. */
export function eLog(g, T) {
  const th = Math.atan2(g[1], g[0]), [A, B] = AB(th), d = (A * A + B * B) * T;
  return { k: th / (2 * T), br: (g[2] * A + g[3] * B) / d, bi: (g[3] * A - g[2] * B) / d };
}
/** How far the point w moves in the time tau. */
export function eTravel(X, tau, w) {
  const q = eApply(eExp(X, tau), w);
  return Math.hypot(q[0] - w[0], q[1] - w[1]);
}
