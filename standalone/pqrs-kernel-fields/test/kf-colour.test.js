// kf-colour.test.js — the colour maps: continuous in F, paper at a zero, the decided Print formula exactly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { colourOf } from '../src/kf/colour.js';
import { PALETTES } from '../src/kf/params.js';

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const ss = (a, b, x) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
const LOOKS = [['print', 'mint'], ['print', 'paper'], ['print', 'two-tone'], ['contours', 'emerald'], ['contours', 'moss'], ['glass', 'emerald'], ['glass', 'moss']].map(([style, palette]) => ({ style, palette }));

test('Print is mix(paper, ink(p), (0.10 + 0.86 smoothstep(0.06, 0.34, m)) tanh 4m), the inks eased at p = 0, 1/4, 1/2, 3/4', () => {
  const P = PALETTES.print[0], paper = hex(P.paper), inks = P.inks.map(hex);
  for (const [k, F] of [[0, [-1, -1e-30]], [1, [0, -1]], [2, [1, 0]], [3, [0, 1]]]) {          // arg F = -pi (p = 0), -pi/2, 0, pi/2
    const m = Math.hypot(...F), a = (0.10 + 0.86 * ss(0.06, 0.34, m)) * Math.tanh(4 * m), c = colourOf(F, { style: 'print', palette: 'mint' });
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(c[i] - (paper[i] + (inks[k][i] - paper[i]) * a)) < 1e-12, `stop ${k}`);
  }
});

test('every map is continuous in F: through F = 0, across arg F = pi, and at every magnitude', () => {
  for (const look of LOOKS) {
    let worst = 0;
    for (let i = 0; i < 4000; i++) {
      const m = 2.5 * (i / 4000) ** 2, th = 7.3 * i, F = [m * Math.cos(th), m * Math.sin(th)], h = 1e-7;
      const a = colourOf(F, look), b = colourOf([F[0] + h, F[1] - h], look);
      worst = Math.max(worst, ...a.map((v, k) => Math.abs(v - b[k])));
    }
    // a step of 1.4e-7 in F moves no channel by more than 1e-4 (Lipschitz well under 1e3)
    assert.ok(worst < 1e-4, `${look.style}/${look.palette}: ${worst}`);
    const z = colourOf([0, 0], look);
    for (const F of [[1e-9, 0], [-1e-9, 0], [0, 1e-9], [0, -1e-9]]) assert.ok(colourOf(F, look).every((v, k) => Math.abs(v - z[k]) < 1e-6), 'a zero of F is paper whatever its phase');
    const up = colourOf([-0.7, 1e-12], look), down = colourOf([-0.7, -1e-12], look);
    assert.ok(up.every((v, k) => Math.abs(v - down[k]) < 1e-9), 'no cut along arg F = pi');
  }
});

test('lines (Contours, Glass) only where the screen derivatives are given, and continuous in F', () => {
  const grad = [0.02, 0.01, -0.01, 0.03];
  for (const look of LOOKS.filter((l) => l.style !== 'print')) {
    let worst = 0;
    for (let i = 0; i < 3000; i++) {
      const m = 2 * (i / 3000), th = 3.1 * i, F = [m * Math.cos(th), m * Math.sin(th)];
      const a = colourOf(F, look, grad), b = colourOf([F[0] + 1e-8, F[1]], look, grad);
      worst = Math.max(worst, ...a.map((v, k) => Math.abs(v - b[k])));
    }
    assert.ok(worst < 1e-3, `${look.style}: ${worst}`);
  }
});
