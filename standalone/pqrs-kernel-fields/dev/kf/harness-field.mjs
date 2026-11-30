// harness-field.mjs (re-exported by S/build/core/field.mjs) — the SHIPPED field core (standalone/pqrs-kernel-fields/src/kf/) in the judge harness's interface
// (S/design/harness/README.md section 1): PARAMS, REGION, makeField, render. Nothing of the field is defined here.
//   makeField(state, params) = fieldData(state, look) + evalField: the page's own float64 mirror of its shader.
//   REGION: src/region.js (the region builder's) if it is there, adapted to the harness's lmin / lmax / allowed;
//   without it (KF_REGION=none, or the file missing) the harness runs over the page's whole Length ranges.
import fs from 'node:fs';
import { fieldData, evalField } from '../../src/kf/data.js';
import { KERNEL, KERNEL_KEYS } from '../../src/kf/params.js';
import { colourOf } from '../../src/kf/colour.js';
import { keyOf } from '../../../pqrs-pillows/src/state.js';

export const PARAMS = Object.fromEntries(KERNEL_KEYS.map((k) => [k, { min: KERNEL[k].min, max: KERNEL[k].max, def: KERNEL[k].def, label: `${KERNEL[k].label} (${k})`, help: KERNEL[k].help }]));

const REGION_FILE = new URL('../../src/region.js', import.meta.url);
let region = null;
if (process.env.KF_REGION !== 'none' && fs.existsSync(REGION_FILE)) region = await import(REGION_FILE);
const CARD_ORDER = ['01|23', '02|13', '03|12'];
/** The harness's REGION from src/region.js: lmin, lmax = the track of the state's CUT card; allowed = the region's own. */
export const REGION = region ? {
  lmin: (state) => region.tracksOf(state)[CARD_ORDER.indexOf(keyOf(state))].lmin,
  lmax: (state) => region.tracksOf(state)[CARD_ORDER.indexOf(keyOf(state))].lmax,
  allowed: (state) => region.allowed(state),
  describe: 'src/region.js: tracksOf (the cut card\'s track) and allowed',
} : undefined;

const lookOf = (params) => ({ style: 'print', palette: 'mint', ...Object.fromEntries(KERNEL_KEYS.map((k) => [k, params?.[k] ?? KERNEL[k].def])) });

export function makeField(state, params = {}) {
  const fd = fieldData(state, lookOf(params));
  return {
    channels: 2,
    evalAt: (pt) => evalField(fd, pt),
    atoms: fd.stats.atoms,
    info: { cellRadius: fd.stats.cellRadius, foldElements: fd.stats.foldElements, tiles: fd.stats.tiles, leastV: fd.stats.leastV, texels: fd.stats.texels, cpuMs: fd.stats.cpuMs },
  };
}

/** A plain picture through the float64 mirror and the Print map (Mint): the Poincare disc of the pair frame (2222: |x|, |y| <= half). */
export function render(state, params = {}, opts = {}) {
  const width = opts.width || opts.size || 256, height = opts.height || opts.size || 256, half = opts.half || 2.6;
  const look = lookOf(params), fd = fieldData(state, look), H = fd.kind === 'H', rgba = new Uint8Array(4 * width * height);
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const u = (2 * (i + 0.5)) / width - 1, v = 1 - (2 * (j + 0.5)) / height, o = 4 * (j * width + i);
    let p = null;
    if (H) { const r2 = u * u + v * v; if (r2 < 0.985 * 0.985) { const s = 2 / (1 - r2); p = [s * u, s * v, (1 + r2) / (1 - r2)]; } } else p = [u * half, v * half, 1];
    const c = p ? colourOf(evalField(fd, p), look) : [1, 1, 1];
    rgba[o] = Math.round(255 * c[0]); rgba[o + 1] = Math.round(255 * c[1]); rgba[o + 2] = Math.round(255 * c[2]); rgba[o + 3] = 255;
  }
  return { width, height, rgba };
}
