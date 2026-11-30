// colour.js — the colour of a field value F = re + i im, in float64: the same map the shader's kfColour draws
// (glsl.js), statement for statement. Pure; no DOM.
//
//   Print     colour = mix(paper, ink(p), a(m) tanh 4m),  a(m) = 0.10 + 0.86 smoothstep(0.06, 0.34, m),
//             m = |F|, p = arg F / 2 pi + 1/2, ink(p) the cyclic passage through four inks at p = 0, 1/4, 1/2, 3/4,
//             eased at each stop (JUDGE-visual.md 3.3). A zero of F is paper whatever its phase.
//   Contours  the style designer's repaired "contour" map (S/design/style/field.mjs colourOf) on G = 0.6 F: the
//             palette at 0.75 u + 0.06 (1 + Im G |G| / (|G|^2 + M0^2)), u = 0.5 + 0.48 tanh(1.35 Re G); thin lines where
//             Re G = 0 and where 5.5 ln(1 + 2.4 |G|) is whole (no branch cut: no line follows arg F = pi).
//   Glass     the style designer's repaired "stained" map on G = 0.6 F: the palette at p + 0.08 ln(1 + 2.4 |G|), darkened
//             by 0.5 + 0.5 tanh(2.2 |G|), faded to the palette's neutral as |G| falls under M0 = 0.035; thin lines
//             where sin 3 arg G = 0 and where 3.2 ln(1 + 2.4 |G|) is whole, faded with it.
//   (The gain 0.6 brings this field's peak, about 1, to the style design's 0.5 to 0.84: the visual panel's choice.)
//
// The thin lines need the change of F per pixel. colourOf(F, look) draws none; colourOf(F, look, grad, px) draws them
// as the shader does: grad = [dRe/dx, dIm/dx, dRe/dy, dIm/dy] per device pixel, px device pixels per line pixel (1: hairlines);
// a line is full within 0.55 line px of its level and gone at 1.45 (the style designer's smoothstep).

import { normalizeLook, paletteOf } from './params.js';

const TAU = 2 * Math.PI, M0 = 0.035, GAIN = 0.6;
export const STYLE_ID = { print: 0, contours: 1, glass: 2 };
const hexRGB = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const smoothstep = (a, b, x) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** The print's cyclic ink, eased at each stop. */
function easedInk(inks, t) {
  t -= Math.floor(t);
  const x = t * 4, i = Math.floor(x) % 4, f = x - Math.floor(x), e = f * f * (3 - 2 * f);
  return mix3(inks[i], inks[(i + 1) % 4], e);
}
/** The style designer's palette: linear between the stops. */
function linearInk(inks, t) {
  t -= Math.floor(t);
  const x = t * 4, i = Math.floor(x) % 4, f = x - Math.floor(x);
  return mix3(inks[i], inks[(i + 1) % 4], f);
}

/** Everything a colour map reads of a look, made once per look. */
const prepared = new Map();
export function colourSpec(look) {
  const L = normalizeLook(look), name = L.style + ':' + L.palette;
  let s = prepared.get(name);
  if (!s) {
    const P = paletteOf(L), inks = P.inks.map(hexRGB);
    s = {
      style: L.style, id: STYLE_ID[L.style], inks, paper: hexRGB(P.paper),
      neutral: [0, 1, 2].map((c) => (0.55 * (inks[0][c] + inks[1][c] + inks[2][c] + inks[3][c])) / 4),
      lineInk: hexRGB(L.style === 'contours' ? '#12141A' : '#14141A'),
    };
    prepared.set(name, s);
  }
  return s;
}

/** The weight of a thin line at the level g = 0 of a function whose change per css pixel is fw. */
const lineWeight = (g, fw) => 1 - smoothstep(0.55, 1.45, Math.abs(g) / Math.max(fw, 1e-9));

/**
 * The colour of F = [re, im] in a look: [r, g, b] in 0..1. grad (optional): the change of F per device pixel,
 * [dRe/dx, dIm/dx, dRe/dy, dIm/dy]; px: device pixels per line pixel (lines are drawn only when grad is given).
 */
export function colourOf(F, look, grad = null, px = 1) {
  const S = colourSpec(look), re = F[0], im = F[1];
  if (S.id === 0) {
    const m = Math.hypot(re, im), p = m > 1e-30 ? Math.atan2(im, re) / TAU + 0.5 : 0;
    const a = (0.10 + 0.86 * smoothstep(0.06, 0.34, m)) * Math.tanh(4 * m);
    return mix3(S.paper, easedInk(S.inks, p), a);
  }
  const gr = GAIN * re, gi = GAIN * im, m = Math.hypot(gr, gi), l = Math.log(1 + 2.4 * m);
  // the derivatives of the two line functions, from those of F (chain rule), per css pixel
  const lines = (g1, d1, g2, d2, w1, w2) => {
    if (!grad) return 0;
    const fw1 = (Math.abs(d1[0]) + Math.abs(d1[1])) * px, fw2 = (Math.abs(d2[0]) + Math.abs(d2[1])) * px;
    return Math.max(w1 * lineWeight(g1, fw1), w2 * lineWeight(g2, fw2));
  };
  // d|G| and dl in the two screen directions
  const dG = grad ? [GAIN * grad[0], GAIN * grad[1], GAIN * grad[2], GAIN * grad[3]] : null;
  const dm = dG ? [m > 1e-30 ? (gr * dG[0] + gi * dG[1]) / m : 0, m > 1e-30 ? (gr * dG[2] + gi * dG[3]) / m : 0] : null;
  const dl = dm ? [(2.4 * dm[0]) / (1 + 2.4 * m), (2.4 * dm[1]) / (1 + 2.4 * m)] : null;
  if (S.id === 1) {
    const u = 0.5 + 0.48 * Math.tanh(1.35 * gr), t = 0.75 * u + 0.06 * (1 + (gi * m) / (m * m + M0 * M0));
    let col = linearInk(S.inks, t);
    const g1 = Math.sin(Math.PI * 5.5 * l), g2 = gr;
    const d1 = dl ? [Math.PI * 5.5 * Math.cos(Math.PI * 5.5 * l) * dl[0], Math.PI * 5.5 * Math.cos(Math.PI * 5.5 * l) * dl[1]] : null;
    const d2 = dG ? [dG[0], dG[2]] : null;
    const w = lines(g1, d1, g2, d2, 0.3, 0.75);
    if (w > 0) col = mix3(col, S.lineInk, 0.5 * w);
    return col;
  }
  const p = m > 1e-30 ? Math.atan2(gi, gr) / TAU + 0.5 : 0, k = 0.5 + 0.5 * Math.tanh(2.2 * m);
  let col = linearInk(S.inks, p + 0.08 * l).map((v) => v * k);
  const s = (m * m) / (m * m + M0 * M0);
  col = mix3(S.neutral, col, s);
  if (grad && m > 1e-30) {
    const ur = gr / m, ui = gi / m, g1 = 3 * ur * ur * ui - ui * ui * ui, g2 = Math.sin(Math.PI * 3.2 * l);
    // d(sin 3 theta) = 3 cos 3 theta d theta, d theta = (gr dgi - gi dgr) / m^2
    const c3 = ur * ur * ur - 3 * ur * ui * ui, dth = [(gr * dG[1] - gi * dG[0]) / (m * m), (gr * dG[3] - gi * dG[2]) / (m * m)];
    const d1 = [3 * c3 * dth[0], 3 * c3 * dth[1]];
    const d2 = [Math.PI * 3.2 * Math.cos(Math.PI * 3.2 * l) * dl[0], Math.PI * 3.2 * Math.cos(Math.PI * 3.2 * l) * dl[1]];
    const w = lines(g1, d1, g2, d2, 0.9, 0.45);
    if (w > 0) col = mix3(col, S.lineInk, 0.38 * w * s);
  }
  return col;
}

/** The uniforms of the colour map: { style, inks: Float32Array(12), paper, lineInk, neutral }. */
export function colourUniforms(look) {
  const S = colourSpec(look);
  return {
    style: S.id, inks: new Float32Array(S.inks.flat()), paper: new Float32Array(S.paper),
    neutral: new Float32Array(S.neutral), lineInk: new Float32Array(S.lineInk),
  };
}
