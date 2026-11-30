// kf-proto/params.js — DEV ONLY: a stand-in for src/kf/params.js (another builder's), with the fixed names, so the
// Surface pane could be built and tested before src/kf/ existed. Not shipped.
export const KERNEL_KEYS = ['alpha', 'omega', 'beta', 'mu'];
export const KERNEL = {
  alpha: { min: 1.4, max: 3.6, step: 0.01, def: 2.1, label: 'Decay', tex: '\\alpha', help: '' },
  omega: { min: 0, max: 1.6, step: 0.01, def: 0.5, label: 'Frequency', tex: '\\omega', help: '' },
  beta: { min: -2, max: 2, step: 0.01, def: 1, label: 'Swirl', tex: '\\beta', help: '' },
  mu: { min: 0.5, max: 1.6, step: 0.01, def: 1, label: 'Arms', tex: '\\mu', help: '' },
};
export const STYLES = [{ key: 'print', label: 'Print' }, { key: 'contours', label: 'Contours' }, { key: 'glass', label: 'Glass' }];
export const PALETTES = {
  print: [
    { key: 'mint', label: 'Mint', paper: '#9AD5CC', inks: ['#0E4F57', '#F4F1E4', '#E3C04E', '#6B8F3F'] },
    { key: 'paper', label: 'Paper', paper: '#F6F3EA', inks: ['#14505C', '#2F9C95', '#E8C24A', '#7C8F3C'] },
  ],
  contours: [{ key: 'emerald', label: 'Emerald', paper: '#F3F1E8', inks: ['#0B3D2E', '#2E7D5B', '#A7C957', '#E9D8A6'] }],
  glass: [{ key: 'emerald', label: 'Emerald', paper: '#F3F1E8', inks: ['#0B3D2E', '#2E7D5B', '#A7C957', '#E9D8A6'] }],
};
export const DEFAULT_LOOK = Object.freeze({ style: 'print', palette: 'mint', alpha: 2.1, omega: 0.5, beta: 1, mu: 1 });
export const LOOK_PRESETS = [{ key: 'pinwheels', label: 'Pinwheels', look: { ...DEFAULT_LOOK } }];
export function normalizeLook(look = {}) {
  const out = { ...DEFAULT_LOOK };
  if (look && STYLES.some((s) => s.key === look.style)) out.style = look.style;
  const pals = PALETTES[out.style] || PALETTES.print;
  out.palette = pals.some((p) => p.key === (look && look.palette)) ? look.palette : pals[0].key;
  for (const k of KERNEL_KEYS) { const v = Number(look && look[k]); if (Number.isFinite(v)) out[k] = Math.min(KERNEL[k].max, Math.max(KERNEL[k].min, v)); }
  return out;
}
export const paletteOf = (look) => { const L = normalizeLook(look), pals = PALETTES[L.style] || PALETTES.print; return pals.find((p) => p.key === L.palette) || pals[0]; };
export const paperOf = (look) => paletteOf(look).paper.toLowerCase();
