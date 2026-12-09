import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { makeModel, parseSignature, COLORS } from '../src/model.js';
import { sceneEuclid } from '../src/euclidean.js';
import { printOf } from '../src/prints.js';
import { createDiscPaint2D } from '../src/disc-paint-2d.js';
import { drawRibbonsLayer } from '../src/chain-gl-layers.js';
import { buildDomainBakeKey } from '../src/domain-gl.js';
import { parseHexRgb } from '../src/chain-gl-geom.js';
import { rims } from '../src/collars-h.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeMockPath2D() {
  return class MockPath2D {
    moveTo() {}
    lineTo() {}
    quadraticCurveTo() {}
    arc() {}
    rect() {}
    closePath() {}
  };
}

function makeMockCanvas2D() {
  const fills = [];
  const strokes = [];
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    save() {},
    restore() {},
    beginPath() {},
    rect() {},
    arc() {},
    clip() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    fill() { fills.push(String(this.fillStyle)); },
    stroke() { strokes.push(String(this.strokeStyle)); },
    setTransform() {},
    clearRect() {},
  };
  return { ctx, fills, strokes };
}

test('3*3 and 2*22 Pebbles tag flipColor on touching flipped cone sites while non-pebbles and other audited orbifolds stay unchanged', () => {
  const m3s3 = makeModel(parseSignature('3*3'));
  const peb3s3 = printOf(m3s3, [0, 0], 'pebbles');
  assert.ok(peb3s3[0].flipColor, '3*3 f=0 gets flipColor');
  assert.notEqual(peb3s3[0].flipColor, COLORS[0], '3*3 flipColor differs from COLORS[0]');
  assert.notEqual(peb3s3[0].flipColor, COLORS[1], '3*3 flipColor differs from COLORS[1]');
  assert.equal(peb3s3[1].flipColor, undefined, '3*3 corner site f=1 has no flipColor');

  const ring3s3 = printOf(m3s3, [0, 0], 'rings');
  const rip3s3 = printOf(m3s3, [0, 0], 'ripples');
  assert.equal(ring3s3[0].flipColor, undefined, '3*3 rings unchanged');
  assert.equal(rip3s3[0].flipColor, undefined, '3*3 ripples unchanged');

  const m2s22 = makeModel(parseSignature('2*22'));
  const peb2s22 = printOf(m2s22, [0, 0, 0], 'pebbles');
  assert.ok(peb2s22[0].flipColor, '2*22 f=0 gets flipColor');
  assert.ok(!COLORS.slice(0, 3).includes(peb2s22[0].flipColor), '2*22 flipColor differs from feature colors 0..2');

  for (const sig of ['4*2', '333', '*333', '632', '*632', '22×', '∗∗', '∗×']) {
    const m = makeModel(parseSignature(sig));
    const peb = printOf(m, new Array(10).fill(0), 'pebbles');
    for (let f = 0; f < peb.length; f++) {
      if (peb[f]) assert.equal(peb[f].flipColor, undefined, `${sig} f=${f} needs no flipColor`);
    }
  }
});

test('2D rest rendering (disc-paint-2d) paints 3*3 flipped pebbles with distinct flipColor', () => {
  const prevPath2D = globalThis.Path2D;
  globalThis.Path2D = makeMockPath2D();
  try {
    const m = makeModel(parseSignature('3*3'));
    const peb = printOf(m, [0, 0], 'pebbles');
    const sc = sceneEuclid(m.st, 4);
    const byF = [[], []];
    for (const c of sc.cones) byF[c.f].push(c);

    const painter = createDiscPaint2D();
    const { ctx, fills } = makeMockCanvas2D();
    painter.paintPattern(ctx, {
      o: { kind: 'E', collar: peb, colors: [COLORS[0], COLORS[1]], model: m, sel: {}, marks: false },
      G: { cx: 300, cy: 300, Rpx: 200 },
      W: 600,
      H: 600,
      cx: 300,
      cy: 300,
      Rpx: 200,
      scaleE: 80,
      zoom: 1,
      chart: 'plane',
      uhpAngle: 0,
      isUhp: false,
      isKlein: false,
      isDisc: false,
      chartScale: 80,
      baseS: 80,
      baseR: 200,
      collarWmax: (poly) => (poly.wmax || 11),
      dark: false,
      ground: '#f3faf8',
      ink: '#22222a',
      edge: '#1d1d24',
      isFluid: false,
      over: false,
      marksOff: true,
      lod: 0,
      fastLod: false,
      sc,
      n: 2,
      byF,
      selC: new Set(),
      selK: new Set(),
      RIB: 0.075,
      conesShown: [],
      linesShown: [],
      segsShown: [],
      glidesShown: [],
      idealShown: [],
      funnels: null,
      showRungs: false,
      usedGL: false,
      glWeave: false,
      glCommas: false,
      glDrewCones: false,
      glDrewLines: false,
      glDrewSegs: false,
      glDrewIdeal: false,
      hasRingOrder: false,
      commaStats: { round: 0, plain: 0 },
      markStats: { n: {}, big: {}, dots: 0 },
      tags: { list: [], fresh: false, picked: true, force: false },
    });

    assert.ok(fills.includes(COLORS[0]), '2D paints unflipped P3 with COLORS[0]');
    assert.ok(fills.includes(peb[0].flipColor), '2D paints flipped P3 with flipColor');
    assert.ok(fills.includes(COLORS[1]), '2D paints *3 with COLORS[1]');
  } finally {
    globalThis.Path2D = prevPath2D;
  }
});

test('WebGL2 drawRibbonsLayer paints 3*3 flipped pebbles with the exact same distinct flipColor as 2D', () => {
  const m = makeModel(parseSignature('3*3'));
  const peb = printOf(m, [0, 0], 'pebbles');
  const sc = sceneEuclid(m.st, 4);
  const byF = [[], []];
  for (const c of sc.cones) byF[c.f].push(c);

  const fillColors = [];
  const commaProg = { prog: { id: 'comma' }, u: { uSize: 1, uCenter: 2, uRpx: 3, uDpr: 4, uColor: 5 } };
  const ribbonProg = { prog: { id: 'ribbon' }, u: { uSize: 1, uCenter: 2, uRpx: 3, uDpr: 4, uRib2: 5, uWmax: 6, uPass: 7, uColor: 8 } };
  let curProg = null;
  const mockGl = {
    ARRAY_BUFFER: 0x8892,
    TRIANGLES: 0x0004,
    TRIANGLE_STRIP: 0x0005,
    bindBuffer() {},
    bufferSubData() {},
    useProgram(p) { curProg = p; },
    bindVertexArray() {},
    uniform1f() {},
    uniform2f() {},
    uniform4f(loc, r, g, b, a) {
      if (curProg === commaProg.prog && loc === commaProg.u.uColor) {
        fillColors.push([+r.toFixed(4), +g.toFixed(4), +b.toFixed(4), a]);
      }
    },
    drawArraysInstanced() {},
  };

  const ctx = {
    gl: mockGl,
    commaP: commaProg,
    ribbonP: ribbonProg,
    dotP: ribbonProg,
    instVbo: {},
    loInstVbo: {},
    midInstVbo: {},
    tinyInstVbo: {},
    instBuf: new Float32Array(256 * 9),
    loInstBuf: new Float32Array(256 * 9),
    midInstBuf: new Float32Array(256 * 9),
    tinyInstBuf: new Float32Array(256 * 9),
    _strandCounts: { tinyCount: 0, midCount: 0, loCount: 0, hiCount: 0 },
    ensureInstCap(cnt) {
      if (cnt * 9 > this.instBuf.length) {
        this.instBuf = new Float32Array(cnt * 9);
        this.loInstBuf = new Float32Array(cnt * 9);
      }
    },
    setChartUniforms() {},
    getFillPolyEntry: () => ({ slot: { vertCount: 12 }, maxExtent: 2 }),
    getPolyEntry: () => ({ collapsed: false, lo: { vertCount: 12 }, hi: null, maxExtent: 2 }),
    bindCommaInstAttrib() {},
    bindInstAttrib() {},
    ribbonWmax: (poly, z) => (poly.wmax || 11.0) * z,
    strandWmaxPad: (poly, z) => (poly.wmax || 11) * z,
  };

  drawRibbonsLayer(ctx, {
    collar: peb,
    n: 2,
    byF,
    rimByF: null,
    isEuclid: true,
    isDisc: false,
    isUhp: false,
    isKlein: false,
    lod: 0,
    useBlur: false,
    colors: [COLORS[0], COLORS[1]],
    sharpLinear: false,
    edgeRgb: parseHexRgb('#1d1d24'),
    selC: new Set(),
    hiCol: [1, 0.8, 0, 0.95],
    W: 600,
    H: 600,
    G: { cx: 300, cy: 300, Rpx: 200, chartId: 0 },
    chartRpx: 80,
    fboDpr: 1,
    scaleE: 80,
    zWmax: 1,
    ribbon: 0.075,
    levelGap: 0,
    useCull: true,
    sceneR: 4,
  });

  const c0 = parseHexRgb(COLORS[0]).map((v) => +v.toFixed(4));
  const cFlip = parseHexRgb(peb[0].flipColor).map((v) => +v.toFixed(4));
  const c1 = parseHexRgb(COLORS[1]).map((v) => +v.toFixed(4));
  assert.ok(fillColors.some((x) => x[0] === c0[0] && x[1] === c0[1] && x[2] === c0[2]), 'GL draws COLORS[0] fill');
  assert.ok(fillColors.some((x) => x[0] === cFlip[0] && x[1] === cFlip[1] && x[2] === cFlip[2]), 'GL draws flipColor fill');
  assert.ok(fillColors.some((x) => x[0] === c1[0] && x[1] === c1[1] && x[2] === c1[2]), 'GL draws COLORS[1] fill');
});

test('domain-gl bake key reflects flipColor and source contracts across page.js, page-meter.js, chain-gl.js, domain-gl.js hold', () => {
  const m = makeModel(parseSignature('3*3'));
  const peb = printOf(m, [0, 0], 'pebbles');
  const kWithFlip = buildDomainBakeKey({ kind: 'E', collar: peb, colors: [COLORS[0], COLORS[1]] }, { kind: 'E', key: 'E|3*3' }, 1024, 1);
  const pebNoFlip = peb.map((e) => { const c = e.slice(); c.strands = true; return c; });
  const kNoFlip = buildDomainBakeKey({ kind: 'E', collar: pebNoFlip, colors: [COLORS[0], COLORS[1]] }, { kind: 'E', key: 'E|3*3' }, 1024, 1);
  assert.notEqual(kWithFlip, kNoFlip, 'domain bake key distinguishes flipColor');

  const pageSrc = ['page.js', 'page-loop.js', 'page-fidelity.js', 'page-ui-input.js']
    .map((f) => fs.readFileSync(path.join(ROOT, 'src', f), 'utf8')).join('\n');
  const meterSrc = fs.readFileSync(path.join(ROOT, 'src/page-meter.js'), 'utf8');
  const chainGlSrc = fs.readFileSync(path.join(ROOT, 'src/chain-gl.js'), 'utf8');
  const domainGlSrc = fs.readFileSync(path.join(ROOT, 'src/domain-gl.js'), 'utf8');

  // Task 1 & 2 wiring checks
  assert.ok(pageSrc.includes("const playingNow = !!(playCtrl.getPlay() && playCtrl.getPlay().kind === 'go');"));
  assert.ok(pageSrc.includes('const paintingNow = !!(fluidy() && fluid.isPainting && fluid.isPainting());'));
  assert.ok(pageSrc.includes('const movingTouchNow = !!(lastGestureTouch && !playingNow && !paintingNow && (activeTouchPtrs.size > 0 || disc.moving() || glide));'));
  assert.ok(pageSrc.includes('const swipingNow = !!(disc.moving() && !playingNow && !paintingNow && !glide);'));
  assert.ok(pageSrc.includes('playing: playingNow,'));
  assert.ok(pageSrc.includes('painting: paintingNow,'));
  assert.ok(pageSrc.includes('governor.reclassify(renderer)'));
  assert.ok(pageSrc.includes('skipLog.refreshDevice()'));
  assert.ok(pageSrc.includes('getGpuMetrics:'));
  assert.ok(pageSrc.includes('getFramePhase:'));
  assert.ok(pageSrc.includes('fidelity.sampleDragCadence('));
  assert.ok(meterSrc.includes('FIDELITY_IDLE_POLL_MIN_MS'));
  assert.ok(domainGlSrc.includes('chainGL.getBlurTarget(wPx, hPx, opts.drsTier || 0, dpr, travel)'));
  assert.ok(!chainGlSrc.includes('if (lastCollarRef !== collar || lastKind !== kind) {\n      recyclePolyCache();'));

  // Preserved verbatim source contracts
  for (const s of [
    'listed(kind)', 'PRINTS', 'entryOf', 'FIGURE_PRINT', 'paneOff()', 'wovenKind()', 'HOME_PRINT',
    'fstate.didMove || fstate.keepMoving || fstate.animating || fstate.restSnap || lastFrameBlurred',
    'lodGov.jsEma = 0.25 * jsFrame + 0.75 * lodGov.jsEma;', 'lockDesktopDrs', 'EYE0',
  ]) {
    assert.ok(pageSrc.includes(s), `page.js preserves verbatim contract: ${s}`);
  }
  for (const s of [
    'function resolveChartGeom(chart, W, H, uhpAngle, cx, cy, Rpx, zoom = 1)',
    'chartGeom(chart, W, H, uhpAngle, zoom)',
    '(poly.wmax || 11.0) * zWmax',
    '(poly.wmax || 11) * zWmax',
  ]) {
    assert.ok(chainGlSrc.includes(s), `chain-gl.js preserves verbatim contract: ${s}`);
  }
});

test('ff elementary band rims preserve floor === deep > 0 so pebbles keep separated strands', () => {
  const m = makeModel(parseSignature('ff'));
  const r = rims(m, { make: (spec) => spec });
  const bands = Object.values(r || {}).filter((x) => x && x.kind === 'band');
  assert.ok(bands.length > 0, 'ff produces elementary band rims');
  for (const b of bands) {
    assert.ok(b.deep > 0, `ff band deep > 0 (got ${b.deep})`);
    assert.equal(b.floor, b.deep, 'ff band floor equals deep so pebbles separate around waist');
  }
});
