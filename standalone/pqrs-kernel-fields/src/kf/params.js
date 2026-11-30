// params.js — the kernel panel's numbers, styles, palettes and looks (the lead's decision 1, Sun 29 Nov 2026).
// Pure data and two small functions; no DOM.
//
//   KERNEL_KEYS, KERNEL        the four sliders, in framefree's units (every length in own radii of its cone point)
//   STYLES, PALETTES           Print (four inks on paper), Contours and Glass (the style designer's repaired maps)
//   LOOK_PRESETS, DEFAULT_LOOK the four presets of the visual panel; the page opens on Pinwheels
//   normalizeLook(look)        a full valid look from anything (unknown keys dropped, numbers clamped)
//   paperOf(look)              '#rrggbb': the colour a zero of F takes in that look (the rim fades to it)

export const KERNEL_KEYS = ['alpha', 'omega', 'beta', 'mu'];

export const KERNEL = {
  alpha: {
    min: 1.4, max: 3.6, step: 0.01, def: 2.1, label: 'Decay', tex: '\\alpha',
    help: 'How fast each kernel fades: e-folds per own radius of its cone point. Low: neighbouring rosettes run into one another; high: one small rosette at each cone point.',
  },
  omega: {
    min: 0, max: 1.6, step: 0.01, def: 0.5, label: 'Frequency', tex: '\\omega',
    help: 'Rings per own radius: how fast the phase of every kernel turns going out from its cone point. 0: no rings; only the arms move the phase.',
  },
  beta: {
    min: -2, max: 2, step: 0.01, def: 1, label: 'Swirl', tex: '\\beta',
    help: 'The pitch of the arms: an arm turns by β/n of a turn per own radius. Its sign is the hand of every spiral; 0 gives straight arms.',
  },
  mu: {
    min: 0.5, max: 1.6, step: 0.01, def: 1, label: 'Arms', tex: '\\mu',
    help: 'The weight of the n arms against the rings. Past about 1.3 each centre is ringed by n zeros of the field, drawn as paper.',
  },
};

export const STYLES = [
  { key: 'print', label: 'Print' },
  { key: 'contours', label: 'Contours' },
  { key: 'glass', label: 'Glass' },
];

// ---- palettes ------------------------------------------------------------------------------------------------------------
// Print: a paper and four inks at p = 0, 1/4, 1/2, 3/4 of the phase (the visual panel's, JUDGE-visual.md 3.3).
// Contours and Glass: the four stops of the hub's palettes as the style designer kept them (S/design/style/field.mjs);
// their `paper` is not a free choice but the colour the style gives a zero of F (computed below), so that the rim fades
// to what the field itself shows where it vanishes.

const hexRGB = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const rgbHex = (c) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
/** The style designer's linear cyclic palette at t (no easing), as Contours and Glass use it. */
const linPal = (stops, t) => {
  t -= Math.floor(t);
  const x = t * 4, i = Math.floor(x) % 4, u = x - Math.floor(x), a = stops[i], b = stops[(i + 1) % 4];
  return [0, 1, 2].map((c) => a[c] + (b[c] - a[c]) * u);
};
/** Contours at F = 0: u = 1/2, so t = 0.75 / 2 + 0.06 = 0.435. Glass at F = 0: the palette's neutral, 0.55 x the stops' mean. */
const contourZero = (inks) => rgbHex(linPal(inks.map(hexRGB), 0.435));
const glassZero = (inks) => { const s = inks.map(hexRGB); return rgbHex([0, 1, 2].map((c) => (0.55 * (s[0][c] + s[1][c] + s[2][c] + s[3][c])) / 4)); };

const EMERALD = ['#0D3D33', '#249475', '#F5F2E3', '#DB9E1F'];          // the hub's botanical, "Emerald & Gold"
const MOSS = ['#2B3A2E', '#7A9A62', '#F3F0E1', '#B88B4A'];             // the style designer's moss

export const PALETTES = {
  print: [
    { key: 'mint', label: 'Mint', paper: '#9AD5CC', inks: ['#0E4F57', '#F4F1E4', '#E3C04E', '#6B8F3F'] },
    { key: 'paper', label: 'Paper', paper: '#F6F3EA', inks: ['#14505C', '#2F9C95', '#E8C24A', '#7C8F3C'] },
    { key: 'two-tone', label: 'Two-tone', help: 'One ink for every label: where the orders differ the rosettes are told apart by their shapes alone; on equal orders (3333) they are not told apart at all', paper: '#9AD5CC', inks: ['#4FA397', '#4FA397', '#4FA397', '#4FA397'] },
  ],
  contours: [
    { key: 'emerald', label: 'Emerald', paper: contourZero(EMERALD), inks: EMERALD.slice() },
    { key: 'moss', label: 'Moss', paper: contourZero(MOSS), inks: MOSS.slice() },
  ],
  glass: [
    { key: 'emerald', label: 'Emerald', paper: glassZero(EMERALD), inks: EMERALD.slice() },
    { key: 'moss', label: 'Moss', paper: glassZero(MOSS), inks: MOSS.slice() },
  ],
};

export const DEFAULT_LOOK = Object.freeze({ style: 'print', palette: 'mint', alpha: 2.1, omega: 0.5, beta: 1, mu: 1 });

export const LOOK_PRESETS = [
  { key: 'pinwheels', label: 'Pinwheels', look: { style: 'print', palette: 'mint', alpha: 2.1, omega: 0.5, beta: 1, mu: 1 } },
  { key: 'beads', label: 'Beads', look: { style: 'print', palette: 'mint', alpha: 3.2, omega: 0.3, beta: 1, mu: 0.9 } },
  { key: 'wells', label: 'Rippling Wells', look: { style: 'contours', palette: 'emerald', alpha: 1.8, omega: 1.2, beta: 1, mu: 0.6 } },
  { key: 'glass', label: 'Chiral Glass', look: { style: 'glass', palette: 'emerald', alpha: 2.1, omega: 0.5, beta: 1, mu: 1 } },
];

/** A full valid look: the style if known (else Print), the palette if the style has it (else the style's first), each
 *  number clamped to its slider's range (a number that is not finite takes the default). Never the same object. */
export function normalizeLook(look) {
  const L = look && typeof look === 'object' ? look : {};
  const style = STYLES.some((s) => s.key === L.style) ? L.style : DEFAULT_LOOK.style;
  const pals = PALETTES[style];
  const palette = pals.some((p) => p.key === L.palette) ? L.palette : pals[0].key;
  const out = { style, palette };
  for (const k of KERNEL_KEYS) {
    const v = Number(L[k]), P = KERNEL[k];
    out[k] = L[k] !== null && L[k] !== undefined && L[k] !== '' && Number.isFinite(v) ? Math.max(P.min, Math.min(P.max, v)) : P.def;
  }
  return out;
}

/** The palette record of a look (after normalizeLook). */
export function paletteOf(look) {
  const L = normalizeLook(look);
  return PALETTES[L.style].find((p) => p.key === L.palette);
}

/** '#rrggbb': the colour a zero of the field takes in this look; the rim of the disc fades to it. */
export const paperOf = (look) => paletteOf(look).paper.toUpperCase();

/** A short text that names a look exactly (for memo keys). */
export const lookKey = (look) => { const L = normalizeLook(look); return [L.style, L.palette, ...KERNEL_KEYS.map((k) => L[k])].join(','); };
