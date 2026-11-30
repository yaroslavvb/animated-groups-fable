// kf-params.test.js — the kernel panel's numbers, palettes and looks are the lead's decision 1, exactly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { KERNEL_KEYS, KERNEL, STYLES, PALETTES, LOOK_PRESETS, DEFAULT_LOOK, normalizeLook, paperOf, lookKey } from '../src/kf/params.js';
import { colourOf } from '../src/kf/colour.js';

test('four sliders with the decided ranges, openings and labels', () => {
  assert.deepEqual(KERNEL_KEYS, ['alpha', 'omega', 'beta', 'mu']);
  const want = { alpha: [1.4, 3.6, 2.1, 'Decay'], omega: [0, 1.6, 0.5, 'Frequency'], beta: [-2, 2, 1, 'Swirl'], mu: [0.5, 1.6, 1, 'Arms'] };
  for (const k of KERNEL_KEYS) {
    const [min, max, def, label] = want[k], P = KERNEL[k];
    assert.equal(P.min, min); assert.equal(P.max, max); assert.equal(P.def, def); assert.equal(P.label, label);
    assert.ok(P.step > 0 && typeof P.tex === 'string' && P.help.length > 20);
  }
});

test('styles, palettes and presets as decided', () => {
  assert.deepEqual(STYLES.map((s) => s.key), ['print', 'contours', 'glass']);
  assert.deepEqual(STYLES.map((s) => s.label), ['Print', 'Contours', 'Glass']);
  assert.deepEqual(PALETTES.print.map((p) => p.key), ['mint', 'paper', 'two-tone']);
  assert.deepEqual(PALETTES.contours.map((p) => p.key), ['emerald', 'moss']);
  assert.deepEqual(PALETTES.glass.map((p) => p.key), ['emerald', 'moss']);
  const mint = PALETTES.print[0], paper = PALETTES.print[1];
  assert.equal(mint.paper, '#9AD5CC'); assert.deepEqual(mint.inks, ['#0E4F57', '#F4F1E4', '#E3C04E', '#6B8F3F']);
  assert.equal(paper.paper, '#F6F3EA'); assert.deepEqual(paper.inks, ['#14505C', '#2F9C95', '#E8C24A', '#7C8F3C']);
  assert.deepEqual(PALETTES.contours[0].inks, ['#0D3D33', '#249475', '#F5F2E3', '#DB9E1F']);
  for (const list of Object.values(PALETTES)) for (const p of list) { assert.match(p.paper, /^#[0-9A-F]{6}$/); assert.equal(p.inks.length, 4); }
  const by = Object.fromEntries(LOOK_PRESETS.map((p) => [p.key, p]));
  assert.deepEqual(LOOK_PRESETS.map((p) => p.label), ['Pinwheels', 'Beads', 'Rippling Wells', 'Chiral Glass']);
  assert.deepEqual(by.pinwheels.look, { style: 'print', palette: 'mint', alpha: 2.1, omega: 0.5, beta: 1, mu: 1 });
  assert.deepEqual(by.beads.look, { style: 'print', palette: 'mint', alpha: 3.2, omega: 0.3, beta: 1, mu: 0.9 });
  assert.deepEqual(by.wells.look, { style: 'contours', palette: 'emerald', alpha: 1.8, omega: 1.2, beta: 1, mu: 0.6 });
  assert.deepEqual(by.glass.look, { style: 'glass', palette: 'emerald', alpha: 2.1, omega: 0.5, beta: 1, mu: 1 });
  assert.deepEqual({ ...DEFAULT_LOOK }, by.pinwheels.look);
});

test('normalizeLook fills, clamps and repairs; paperOf is the colour of F = 0', () => {
  assert.deepEqual(normalizeLook(null), { ...DEFAULT_LOOK });
  assert.deepEqual(normalizeLook({ style: 'nope', alpha: 99, mu: -1, omega: 'x', beta: NaN }), { ...DEFAULT_LOOK, alpha: 3.6, mu: 0.5 });
  assert.equal(normalizeLook({ style: 'glass', palette: 'mint' }).palette, 'emerald');
  assert.equal(normalizeLook({ style: 'print', palette: 'moss' }).palette, 'mint');
  const L = { style: 'contours', palette: 'moss', alpha: 2 };
  assert.notEqual(normalizeLook(L), L);
  assert.equal(paperOf(DEFAULT_LOOK), '#9AD5CC');
  for (const style of ['print', 'contours', 'glass']) for (const p of PALETTES[style]) {
    const look = { style, palette: p.key }, c = colourOf([0, 0], look), hex = '#' + c.map((v) => Math.round(255 * v).toString(16).padStart(2, '0')).join('').toUpperCase();
    assert.equal(hex, paperOf(look), `${style}/${p.key}`);
  }
  assert.equal(lookKey({ style: 'print' }), lookKey(DEFAULT_LOOK));
});
