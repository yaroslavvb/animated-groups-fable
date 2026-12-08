// gl-math.js — Shared tiny zero-dep 3x3 matrix and sRGB/hex color helpers for WebGL modules.

/** Write row-major 3x3 matrix `M` in column-major order into `out` and return `out`. */
export function toColMajor3(M, out) {
  out[0] = M[0]; out[1] = M[3]; out[2] = M[6];
  out[3] = M[1]; out[4] = M[4]; out[5] = M[7];
  out[6] = M[2]; out[7] = M[5]; out[8] = M[8];
  return out;
}

/** Determinant of a row-major 3x3 matrix `M`. */
export function det3(M) {
  return (
    M[0] * (M[4] * M[8] - M[5] * M[7]) -
    M[1] * (M[3] * M[8] - M[5] * M[6]) +
    M[2] * (M[3] * M[7] - M[4] * M[6])
  );
}

/** Convert a single sRGB channel in [0, 1] to linear light. */
export function srgbChanToLin(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** Convert an sRGB `[r, g, b]` triple in [0, 1] to linear light. */
export function rgbToLin(rgb) {
  return [srgbChanToLin(rgb[0]), srgbChanToLin(rgb[1]), srgbChanToLin(rgb[2])];
}

/** Parse a `#rrggbb` hex color string into normalized `[r, g, b]` in [0, 1]. */
export function parseHexRgb(hex) {
  if (typeof hex !== 'string' || hex.length < 7 || hex[0] !== '#') return [0.5, 0.5, 0.5];
  const n = parseInt(hex.slice(1, 7), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** Maximum elementwise absolute difference between two 3x3 matrices `A` and `B`. */
export function maxAbsDiff3(A, B) {
  let m = 0;
  for (let i = 0; i < 9; i++) {
    const d = Math.abs(A[i] - B[i]);
    if (d > m) m = d;
  }
  return m;
}
