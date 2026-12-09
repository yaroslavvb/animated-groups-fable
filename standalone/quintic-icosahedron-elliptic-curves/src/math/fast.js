// fast.js — the forms V, F, E at a point of the sphere without making any objects: for colouring a picture point by
// point. The answers are left in the fields of OUT.
//
//   vfe(a, b, c)       the point (a, b, c) of the unit sphere:  OUT.vr, vi, fr, fi, er, ei
//   then  arg B = pi + 5 arg V - 2 arg E,   log|B| = 5 log|V| - 2 log|E|,   arg J = 3 arg F - 5 arg V

export const OUT = { vr: 0, vi: 0, fr: 0, fi: 0, er: 0, ei: 0 };

export function vfe(a, b, c) {
  // (u, v): on the southern half u = z, v = 1; on the northern u = 1, v = 1/z
  let ur, ui, vr, vi;
  if (c <= 0) { const k = 1 / (1 - c); ur = a * k; ui = b * k; vr = 1; vi = 0; } else { const k = 1 / (1 + c); ur = 1; ui = 0; vr = a * k; vi = -b * k; }
  // A = u^5, B = v^5
  let t2r = ur * ur - ui * ui, t2i = 2 * ur * ui, t4r = t2r * t2r - t2i * t2i, t4i = 2 * t2r * t2i;
  const Ar = t4r * ur - t4i * ui, Ai = t4r * ui + t4i * ur;
  t2r = vr * vr - vi * vi; t2i = 2 * vr * vi; t4r = t2r * t2r - t2i * t2i; t4i = 2 * t2r * t2i;
  const Br = t4r * vr - t4i * vi, Bi = t4r * vi + t4i * vr;
  const A2r = Ar * Ar - Ai * Ai, A2i = 2 * Ar * Ai, B2r = Br * Br - Bi * Bi, B2i = 2 * Br * Bi;
  const ABr = Ar * Br - Ai * Bi, ABi = Ar * Bi + Ai * Br;
  // V = u v (A^2 + 11 AB - B^2)
  const uvr = ur * vr - ui * vi, uvi = ur * vi + ui * vr, wr = A2r + 11 * ABr - B2r, wi = A2i + 11 * ABi - B2i;
  OUT.vr = uvr * wr - uvi * wi; OUT.vi = uvr * wi + uvi * wr;
  // F = -(A^4 + B^4) + 228 AB (A^2 - B^2) - 494 (AB)^2
  const A4r = A2r * A2r - A2i * A2i, A4i = 2 * A2r * A2i, B4r = B2r * B2r - B2i * B2i, B4i = 2 * B2r * B2i;
  const dr = A2r - B2r, di = A2i - B2i, AB2r = ABr * ABr - ABi * ABi, AB2i = 2 * ABr * ABi;
  OUT.fr = -(A4r + B4r) + 228 * (ABr * dr - ABi * di) - 494 * AB2r;
  OUT.fi = -(A4i + B4i) + 228 * (ABr * di + ABi * dr) - 494 * AB2i;
  // E = A^6 + B^6 + 522 AB (A^4 - B^4) - 10005 (AB)^2 (A^2 + B^2)
  const A6r = A4r * A2r - A4i * A2i, A6i = A4r * A2i + A4i * A2r, B6r = B4r * B2r - B4i * B2i, B6i = B4r * B2i + B4i * B2r;
  const d4r = A4r - B4r, d4i = A4i - B4i, sr = A2r + B2r, si = A2i + B2i;
  OUT.er = A6r + B6r + 522 * (ABr * d4r - ABi * d4i) - 10005 * (AB2r * sr - AB2i * si);
  OUT.ei = A6i + B6i + 522 * (ABr * d4i + ABi * d4r) - 10005 * (AB2r * si + AB2i * sr);
}

// hue (0..1), saturation, lightness -> r, g, b (0..255), left in RGB
export const RGB = [0, 0, 0];
export function hsl(h, s, l) {
  h = h - Math.floor(h);
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t) => { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  RGB[0] = 255 * f(h + 1 / 3); RGB[1] = 255 * f(h); RGB[2] = 255 * f(h - 1 / 3);
}
