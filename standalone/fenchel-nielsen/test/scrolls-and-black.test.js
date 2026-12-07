import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DRS_TIERS,
  BLUR_MAX_SIDE,
  blurCapOf,
  tier0BlurCapOf,
  euclidBakeZoomOf,
  tierScaleOf,
} from '../src/chain-gl.js';
import { createDisc } from '../src/disc.js';
import { createFidelityTracker } from '../src/fidelity.js';
import { defaultState, geometry } from '../src/tree.js';
import { scene } from '../src/pattern.js';
import { figuresFor } from '../src/commas.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_DIR = path.resolve(__dirname, '../src');

test('tier0BlurCapOf keeps desktop/Retina blur FBO near native density while preserving BLUR_MAX_SIDE', () => {
  assert.equal(BLUR_MAX_SIDE, 800);
  assert.ok(Math.abs(blurCapOf(1596, 1134) - 800 / 1596) < 1e-12);

  for (const [wPx, hPx] of [
    [800, 600],
    [1100, 700],
    [1596, 1134],
    [2990, 2200],
  ]) {
    const cap = tier0BlurCapOf(wPx, hPx);
    assert.ok(cap >= 0.85 && cap <= 1.0, `${wPx}x${hPx}: expected tier0 cap >= 0.85, got ${cap}`);
    assert.ok(1 - cap < 0.15, `${wPx}x${hPx}: delta from 1.0 (${(1 - cap).toFixed(3)}) must stay below drs-snap threshold 0.15`);
    assert.equal(tierScaleOf(0, 2, cap), DRS_TIERS[0]);
  }
});

test('euclidBakeZoomOf scales uWmax for canonical Euclidean bakes so o chain/plane keeps CSS thickness on Play', () => {
  assert.ok(euclidBakeZoomOf(1, 646.5, true, true) > 3.5);
  assert.equal(euclidBakeZoomOf(1, 180, true, true), 1);
  assert.equal(euclidBakeZoomOf(2, 180, true, true), 2);
  assert.equal(euclidBakeZoomOf(1, 646.5, false, true), 1);
  assert.equal(euclidBakeZoomOf(1, 646.5, true, false), 1);
});

test('disc suppresses ff waist rungs on scrolls and marks=false while keeping them on chain with marks=true', () => {
  const strokes = [];
  const prevPath2D = globalThis.Path2D;
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;

  class MockPath2D {
    constructor() { this.ops = 0; }
    moveTo() { this.ops++; }
    lineTo() { this.ops++; }
    quadraticCurveTo() {}
    bezierCurveTo() {}
    closePath() {}
    arc() {}
    rect() {}
  }

  const makeCtx = () => ({
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineJoin: 'miter',
    lineCap: 'butt',
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
    setTransform: () => {},
    clearRect: () => {},
    fillRect: () => {},
    save: () => {},
    restore: () => {},
    beginPath: () => {},
    closePath: () => {},
    rect: () => {},
    clip: () => {},
    arc: () => {},
    moveTo: () => {},
    lineTo: () => {},
    quadraticCurveTo: () => {},
    roundRect: () => {},
    fill: () => {},
    stroke: function stroke(p) {
      strokes.push({ lineWidth: this.lineWidth, strokeStyle: this.strokeStyle, hasPath: !!p });
    },
    fillText: () => {},
    drawImage: () => {},
    setLineDash: () => {},
    measureText: (s) => ({ width: String(s || '').length * 7 }),
    createRadialGradient: () => ({ addColorStop: () => {} }),
  });

  const makeCanvas = () => ({
    width: 1200,
    height: 800,
    style: {},
    parentElement: null,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 600, height: 400 }),
    getContext: (t) => (t === '2d' ? makeCtx() : null),
    addEventListener: () => {},
    setAttribute: () => {},
    remove: () => {},
  });

  globalThis.Path2D = MockPath2D;
  globalThis.document = { createElement: () => makeCanvas() };
  globalThis.window = { devicePixelRatio: 2, matchMedia: () => ({ matches: false }), addEventListener: () => {} };

  try {
    const st = defaultState([], 0, [], 2);
    const m = { kind: 'H', st, geo: geometry(st) };
    const sc = scene(m, 4.5);
    assert.ok(sc.rungs && sc.rungs.length > 0, 'ff scene still emits rungs in geometry');
    const figs = figuresFor(m, null, 'scrolls');
    const commasArg = {
      polys: figs.polys,
      frames: [[1, 0, 0, 0, 1, 0, 0, 0, 1], [1, 0, 0, 0, 1, 0, 0, 0, 1]],
      size: [0.3, 0.3],
      usesRims: [false, false],
      under: figs.under,
    };

    const D = createDisc(makeCanvas(), {});
    const isRungStroke = (s) => s.lineWidth === 1.1 && (s.strokeStyle === 'rgba(210,222,232,0.52)' || s.strokeStyle === 'rgba(60,74,90,0.48)');

    for (const chart of ['uhp', 'disc']) {
      strokes.length = 0;
      D.draw({
        kind: 'H', chart, scene: sc, collar: [], commas: commasArg,
        colors: ['#0072b2', '#d55e00'], marks: true, dark: true, print: 'scrolls',
      });
      assert.equal(strokes.filter(isRungStroke).length, 0, `scrolls (${chart}) must not draw waist rungs`);
    }

    strokes.length = 0;
    D.draw({
      kind: 'H', chart: 'uhp', scene: sc, collar: [], commas: null,
      colors: ['#0072b2', '#d55e00'], marks: false, dark: true, print: 'chain',
    });
    assert.equal(strokes.filter(isRungStroke).length, 0, 'chain with marks=false must not draw waist rungs');

    strokes.length = 0;
    D.draw({
      kind: 'H', chart: 'uhp', scene: sc, collar: [], commas: null,
      colors: ['#0072b2', '#d55e00'], marks: true, dark: true, print: 'chain',
    });
    assert.ok(strokes.filter(isRungStroke).length > 0, 'chain with marks=true still draws waist rungs');
  } finally {
    globalThis.Path2D = prevPath2D;
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('page.js drs-snap abrupt guard uses valid fstate motion flags rather than nonexistent fstate.moving', () => {
  const src = fs.readFileSync(path.join(SRC_DIR, 'page.js'), 'utf8');
  assert.equal(/\bfstate\.moving\b/.test(src), false, 'page.js must not reference nonexistent fstate.moving');
  assert.match(src, /fstate\.didMove \|\| fstate\.keepMoving \|\| fstate\.animating \|\| fstate\.restSnap \|\| lastFrameBlurred/);
});

test('page.js keeps desktop_high Tier 0 locked against velocity-only DRS drops and damps initial jsEma spikes', () => {
  const src = fs.readFileSync(path.join(SRC_DIR, 'page.js'), 'utf8');
  assert.equal(src.includes('lodGov.jsEma = lodGov.jsEma === 0 ? jsFrame'), false);
  assert.match(src, /lodGov\.jsEma = 0\.25 \* jsFrame \+ 0\.75 \* lodGov\.jsEma;/);
  assert.match(src, /const lockDesktopDrs = !!\(govSnap && govSnap\.tier === 0 && \(govSnap\.gpuClass === 'desktop_high' \|\| govSnap\.mode === 'manual'\)\);/);
});

test('sampleCanvasPixels suppresses center-pixelated on hyperbolic disc while still detecting it elsewhere', () => {
  const w = 32, h = 32;
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const inCenter = x >= 8 && x < 24 && y >= 8 && y < 24;
      const v = inCenter
        ? (((x >> 2) & 1) ? 140 : 120)
        : ((((x >> 1) + (y >> 1)) & 1) ? 210 : 30);
      rgba[idx] = rgba[idx + 1] = rgba[idx + 2] = v;
      rgba[idx + 3] = 255;
    }
  }

  let now = 5000;
  const hypDisc = createFidelityTracker({ now: () => now });
  for (let i = 0; i < 4; i++) {
    now += 500;
    hypDisc.sampleCanvasPixels(rgba, w, h, { t: now, source: 'scrolls', isHyperbolicDisc: true });
  }
  assert.equal(
    hypDisc.get().anomalies.some((a) => a.kind === 'center-pixelated'),
    false,
    'hyperbolic disc must suppress center-pixelated',
  );

  now = 5000;
  const nonDisc = createFidelityTracker({ now: () => now });
  for (let i = 0; i < 4; i++) {
    now += 500;
    nonDisc.sampleCanvasPixels(rgba, w, h, { t: now, source: 'fluid-sphere', isHyperbolicDisc: false });
  }
  assert.equal(
    nonDisc.get().anomalies.some((a) => a.kind === 'center-pixelated'),
    true,
    'non-disc pixelated center must still trigger center-pixelated',
  );
});

test('evaluateVisualAnomalies suppresses center-seam on sparse light ground while keeping filled-canvas center-seam detection', () => {
  const w = 32, h = 32;
  const makeRows = (bg, flank, mid) => {
    const rgba = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      const v = (y === 15 || y === 16) ? mid : (y >= 13 && y <= 18) ? flank : bg;
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        rgba[idx] = rgba[idx + 1] = rgba[idx + 2] = v;
        rgba[idx + 3] = 255;
      }
    }
    return rgba;
  };

  let now = 5000;
  const lightFrieze = createFidelityTracker({ now: () => now });
  const lightGrid = makeRows(250, 80, 250);
  for (let i = 0; i < 3; i++) {
    now += 500;
    lightFrieze.sampleCanvasPixels(lightGrid, w, h, { t: now, source: 'chain' });
  }
  assert.ok(lightFrieze.get().spatial.seamScore >= 0.15, 'fixture triggers horizontal seamScore >= 0.15');
  assert.equal(
    lightFrieze.get().anomalies.some((a) => a.kind === 'center-seam'),
    false,
    'light-ground 1D frieze strip must not emit false center-seam',
  );

  now = 5000;
  const darkSeam = createFidelityTracker({ now: () => now });
  const darkGrid = makeRows(70, 70, 245);
  for (let i = 0; i < 3; i++) {
    now += 500;
    darkSeam.sampleCanvasPixels(darkGrid, w, h, { t: now, source: 'scrolls' });
  }
  assert.equal(
    darkSeam.get().anomalies.some((a) => a.kind === 'center-seam'),
    true,
    'dark/filled pattern center seam must still trigger center-seam',
  );
});
