import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createDisc } from '../src/disc.js';
import { createFluidGL } from '../src/fluid-gl.js';
import { createFluidLoop } from '../src/fluid-loop.js';
import { chartGeom, defaultUhpAngle } from '../src/chart.js';
import { makeModel, parseSignature, shift } from '../src/model.js';
import { tx } from '../src/hyp.js';
import { buildFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { resetFlags } from '../src/flags.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_DIR = path.resolve(__dirname, '../src');

function makeMock2DCanvas(W = 800, H = 600, dpr = 1) {
  const ops = [];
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
    save: () => ops.push(['save']),
    restore: () => ops.push(['restore']),
    beginPath: () => ops.push(['beginPath']),
    closePath: () => ops.push(['closePath']),
    rect: (x, y, w, h) => ops.push(['rect', x, y, w, h]),
    clip: () => ops.push(['clip']),
    arc: (x, y, r) => ops.push(['arc', x, y, r]),
    moveTo: () => {},
    lineTo: () => {},
    quadraticCurveTo: () => {},
    roundRect: () => {},
    fill: () => {},
    stroke: () => {},
    fillText: () => {},
    drawImage: () => {},
    setLineDash: () => {},
    measureText: (s) => ({ width: String(s || '').length * 7 }),
    createRadialGradient: () => ({ addColorStop: () => {} }),
  });
  const listeners = new Map();
  const makeCanvas = () => ({
    width: Math.round(W * dpr),
    height: Math.round(H * dpr),
    style: {},
    parentElement: null,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H }),
    getContext: (type) => (type === '2d' ? makeCtx() : null),
    addEventListener: (t, fn) => {
      if (!listeners.has(t)) listeners.set(t, []);
      listeners.get(t).push(fn);
    },
    setAttribute: () => {},
    setPointerCapture: () => {},
    remove: () => {},
  });
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevPath2D = globalThis.Path2D;
  globalThis.document = { createElement: () => makeCanvas() };
  globalThis.window = {
    devicePixelRatio: dpr,
    addEventListener: () => {},
    matchMedia: () => ({ matches: false }),
  };
  globalThis.Path2D = class Path2D {
    moveTo() {}
    lineTo() {}
    arc() {}
    quadraticCurveTo() {}
    closePath() {}
  };
  const canvas = makeCanvas();
  const restore = () => {
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevPath2D === undefined) delete globalThis.Path2D; else globalThis.Path2D = prevPath2D;
  };
  return { canvas, ops, restore };
}

test('disc.setZoom clamps zoom and updates Rpx, scaleE, radius, toPoint, unitAt, paintView across H, E, S, B', () => {
  const env = makeMock2DCanvas(800, 600, 1);
  try {
    const zoomCalls = [];
    const disc = createDisc(env.canvas, {
      onZoom: (f, x, y) => zoomCalls.push({ f, x, y }),
      isWheelZoomKey: (ev) => !!ev.ctrlKey,
    });
    assert.equal(disc.zoom, 1);
    const RpxBase = Math.max(10, (0.94 * 600) / 2);
    const scaleEBase = RpxBase / 2.35;
    assert.equal(disc.Rpx(), RpxBase);
    assert.ok(Math.abs(disc.scaleE - scaleEBase) < 1e-12);

    // Clamp bounds (8.0 for non-H, 32.0 for hyperbolic 'H')
    assert.equal(disc.setZoom(0.05), 0.35);
    assert.equal(disc.zoom, 0.35);
    disc.kind = 'S';
    assert.equal(disc.setZoom(25), 8.0);
    assert.equal(disc.zoom, 8.0);
    disc.kind = 'H';
    assert.equal(disc.setZoom(25), 25);
    assert.equal(disc.zoom, 25);
    assert.equal(disc.setZoom(40), 32.0);
    assert.equal(disc.zoom, 32.0);
    assert.equal(disc.setZoom(1), 1);

    // H - disc
    disc.kind = 'H';
    disc.setChart('disc', 0);
    const r1 = disc.radius();
    const pt1 = disc.toPoint(400 + 80, 300);
    const u1 = disc.unitAt([0, 0, 1]);
    const pv1 = disc.paintView();
    assert.equal(pv1.zoom, 1);
    assert.equal(pv1.Rpx, RpxBase);
    assert.ok(Math.abs(pv1.originScale - RpxBase / 2) < 1e-12);

    disc.setZoom(2.5);
    assert.equal(disc.zoom, 2.5);
    assert.ok(Math.abs(disc.Rpx() - RpxBase * 2.5) < 1e-12);
    assert.ok(Math.abs(disc.scaleE - scaleEBase * 2.5) < 1e-12);
    const r2 = disc.radius();
    const pt2 = disc.toPoint(400 + 80, 300);
    const u2 = disc.unitAt([0, 0, 1]);
    const pv2 = disc.paintView();
    assert.equal(pv2.zoom, 2.5);
    assert.ok(Math.abs(pv2.Rpx - RpxBase * 2.5) < 1e-12);
    assert.ok(Math.abs(pv2.originScale - (RpxBase * 2.5) / 2) < 1e-12);
    assert.ok(Math.abs(u2 - u1 / 2.5) < 1e-12);
    assert.ok(Math.abs(pt2.z[0] - pt1.z[0] / 2.5) < 1e-12);
    assert.ok(Number.isFinite(r2) && r2 > 0 && r2 !== r1);

    // H - uhp: ORIGIN stays anchored at (cx, y0Base - SBase), horizon y0 moves off-screen when zoom > 1
    disc.setZoom(1);
    disc.setChart('uhp', 0);
    const gU1 = disc.paintView().geom;
    const cyUhp = gU1.y0 - gU1.S;
    const origin1 = disc.toPoint(400, cyUhp);
    assert.ok(Math.hypot(origin1.p[0], origin1.p[1], origin1.p[2] - 1) < 1e-12);

    disc.setZoom(3);
    const pvU3 = disc.paintView();
    const gU3 = pvU3.geom;
    const origin3 = disc.toPoint(400, cyUhp);
    assert.ok(Math.hypot(origin3.p[0], origin3.p[1], origin3.p[2] - 1) < 1e-12, 'UHP ORIGIN must stay anchored across zoom');
    assert.ok(gU3.y0 > 600, 'UHP horizon pushes below canvas bottom at zoom=3');
    assert.ok(Math.abs(gU3.S - gU1.S * 3) < 1e-12);
    assert.ok(Math.abs(disc.unitAt([0, 0, 1]) - 1 / (gU1.S * 3)) < 1e-12);
    assert.ok(Math.abs(pvU3.originScale - gU1.S * 3) < 1e-12);

    // H - klein
    disc.setChart('klein', 0);
    disc.setZoom(1);
    const uK1 = disc.unitAt([0, 0, 1]);
    const ptK1 = disc.toPoint(400 + 60, 300);
    disc.setZoom(2);
    const uK2 = disc.unitAt([0, 0, 1]);
    const ptK2 = disc.toPoint(400 + 60, 300);
    const pvK2 = disc.paintView();
    assert.ok(Math.abs(uK2 - uK1 / 2) < 1e-12);
    assert.ok(Math.hypot(ptK2.p[0], ptK2.p[1]) < Math.hypot(ptK1.p[0], ptK1.p[1]));
    assert.ok(Math.abs(pvK2.originScale - RpxBase * 2) < 1e-12);

    // E - Euclidean plane
    disc.kind = 'E';
    disc.setZoom(1);
    const rE1 = disc.radius();
    const uE1 = disc.unitAt([0, 0, 1]);
    const ptE1 = disc.toPoint(400 + 100, 300);
    disc.setZoom(2);
    const rE2 = disc.radius();
    const uE2 = disc.unitAt([0, 0, 1]);
    const ptE2 = disc.toPoint(400 + 100, 300);
    const pvE2 = disc.paintView();
    assert.ok(rE2 < rE1);
    assert.ok(Math.abs(uE2 - uE1 / 2) < 1e-12);
    assert.ok(Math.abs(ptE2.z[0] - ptE1.z[0] / 2) < 1e-12);
    assert.ok(Math.abs(pvE2.scaleE - scaleEBase * 2) < 1e-12);
    assert.ok(Math.abs(pvE2.originScale - scaleEBase * 2) < 1e-12);

    // S - Sphere globe
    disc.kind = 'S';
    disc.setZoom(1);
    assert.equal(disc.radius(), 2);
    const uS1 = disc.unitAt([0, 0, 1]);
    const ptS1 = disc.toPoint(400 + 50, 300);
    const pvS1 = disc.paintView();
    disc.setZoom(2);
    const uS2 = disc.unitAt([0, 0, 1]);
    const ptS2 = disc.toPoint(400 + 50, 300);
    const pvS2 = disc.paintView();
    assert.ok(Math.abs(uS2 - uS1 / 2) < 1e-12, 'globe unitAt halves at zoom=2');
    assert.ok(Math.abs(pvS2.originScale - pvS1.originScale * 2) < 1e-12, 'globe originScale doubles at zoom=2');
    assert.ok(Math.hypot(ptS2.p[0], ptS2.p[1]) < Math.hypot(ptS1.p[0], ptS1.p[1]), 'globe toPoint scales with zoom');

    // B - Bad orbifold + clipping at high zoom
    disc.kind = 'B';
    disc.setZoom(3);
    assert.equal(disc.toPoint(400, 300), null);
    assert.equal(disc.radius(), 2);
    const pvB = disc.paintView();
    assert.equal(pvB.zoom, 3);
    assert.ok(Math.abs(pvB.Rpx - RpxBase * 3) < 1e-12);

    env.ops.length = 0;
    disc.draw({
      kind: 'B',
      zoom: 4,
      bad: {
        wedges: [[[0, 0], [1.5, 0], [0, 1.5]]],
        topPole: { x: 0, y: 0.4, label: '2' },
        title: 'Bad *2',
      },
      colors: ['#0072B2', '#D55E00'],
      names: [],
    });
    assert.equal(disc.zoom, 4);
    assert.ok(env.ops.some((op) => op[0] === 'rect' && op[1] === 0 && op[2] === 0 && op[3] === 800 && op[4] === 600));
    assert.ok(env.ops.some((op) => op[0] === 'clip'));
    assert.ok(env.ops.some((op) => op[0] === 'arc' && Math.abs(op[3] - RpxBase * 4 * 0.72 * 1.02) < 1e-6));
    assert.equal(zoomCalls.length, 0);
  } finally {
    env.restore();
  }
});

function createMinimalFluidGLMockEnv() {
  const uniformCalls = [];
  let nextId = 1;
  const uniformNames = new Map();
  const gl = {
    VERTEX_SHADER: 0x8b31, FRAGMENT_SHADER: 0x8b30, COMPILE_STATUS: 0x8b81, LINK_STATUS: 0x8b82,
    ACTIVE_UNIFORMS: 0x8b86, TEXTURE_2D: 0x0de1, TEXTURE_CUBE_MAP: 0x8513, TEXTURE_CUBE_MAP_POSITIVE_X: 0x8515,
    TEXTURE0: 0x84c0, TEXTURE_MIN_FILTER: 0x2801, TEXTURE_MAG_FILTER: 0x2800, TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803, TEXTURE_WRAP_R: 0x8072, LINEAR: 0x2601, NEAREST: 0x2600,
    CLAMP_TO_EDGE: 0x812f, REPEAT: 0x2901, FRAMEBUFFER: 0x8d40, COLOR_ATTACHMENT0: 0x8ce0,
    FRAMEBUFFER_COMPLETE: 0x8cd5, RGBA16F: 0x881a, RG16F: 0x822f, R16F: 0x822d, RGBA32F: 0x8814,
    RG32F: 0x8230, RGBA8: 0x8058, RGBA: 0x1908, RG: 0x8227, RED: 0x1903, HALF_FLOAT: 0x140b,
    FLOAT: 0x1406, UNSIGNED_BYTE: 0x1401, UNIFORM_BUFFER: 0x8a11, DYNAMIC_DRAW: 0x88e8,
    COLOR_BUFFER_BIT: 0x4000, SCISSOR_TEST: 0x0c11, BLEND: 0x0be2, DEPTH_TEST: 0x0b71,
    CULL_FACE: 0x0b44, TRIANGLES: 0x0004, INVALID_INDEX: 0xffffffff,
    POINTS: 0x0000, ZERO: 0, ONE: 1, CONSTANT_COLOR: 0x8001,
    getExtension: () => ({}),
    createProgram: () => ({ id: nextId++, uniforms: [] }),
    deleteProgram: () => {},
    createShader: (type) => ({ id: nextId++, type, src: '' }),
    deleteShader: () => {},
    shaderSource: (s, src) => { s.src = src; },
    compileShader: (s) => {
      s.uniforms = [...s.src.matchAll(/uniform\s+\w+\s+(\w+)(?:\[\d+\])?\s*;/g)].map((m) => m[1]);
    },
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    attachShader: (p, s) => { if (s.uniforms) p.uniforms.push(...s.uniforms); },
    linkProgram: (p) => { p.uniforms = [...new Set(p.uniforms)]; uniformNames.set(p, p.uniforms); },
    getProgramParameter: (p, pname) => (pname === 0x8b82 ? true : pname === 0x8b86 ? (uniformNames.get(p) || []).length : 0),
    getProgramInfoLog: () => '',
    getActiveUniform: (p, i) => ({ name: (uniformNames.get(p) || [])[i] }),
    getUniformLocation: (p, name) => ({ p, name }),
    getUniformBlockIndex: () => 0,
    uniformBlockBinding: () => {},
    useProgram: () => {},
    createVertexArray: () => ({ id: nextId++ }),
    bindVertexArray: () => {},
    createBuffer: () => ({ id: nextId++ }),
    bindBuffer: () => {},
    bufferData: () => {},
    bufferSubData: () => {},
    bindBufferBase: () => {},
    createTexture: () => ({ id: nextId++ }),
    deleteTexture: () => {},
    activeTexture: () => {},
    bindTexture: () => {},
    texParameteri: () => {},
    texImage2D: () => {},
    texSubImage2D: () => {},        // (the Jets' sparks are laid into their row with it, and drawn with a blend)
    enable: () => {},
    blendFunc: () => {},
    blendColor: () => {},
    createFramebuffer: () => ({ id: nextId++ }),
    deleteFramebuffer: () => {},
    bindFramebuffer: () => {},
    framebufferTexture2D: () => {},
    checkFramebufferStatus: () => 0x8cd5,
    viewport: () => {},
    disable: () => {},
    clearColor: () => {},
    clear: () => {},
    drawArrays: () => {},
    uniform1i: (loc, v) => { if (loc) uniformCalls.push([loc.name, v]); },
    uniform2i: (loc, a, b) => { if (loc) uniformCalls.push([loc.name, a, b]); },
    uniform1f: (loc, v) => { if (loc) uniformCalls.push([loc.name, v]); },
    uniform2f: (loc, a, b) => { if (loc) uniformCalls.push([loc.name, a, b]); },
    uniform3f: (loc, a, b, c) => { if (loc) uniformCalls.push([loc.name, a, b, c]); },
    uniform4f: (loc, a, b, c, d) => { if (loc) uniformCalls.push([loc.name, a, b, c, d]); },
    uniform1fv: () => {},
    uniform2fv: () => {},
    uniform3fv: () => {},
    uniform4fv: () => {},
    uniformMatrix3fv: () => {},
  };
  const canvas = {
    width: 0,
    height: 0,
    className: 'fluid-gl',
    style: {},
    parentElement: { insertBefore: () => {} },
    getContext: (type) => (type === 'webgl2' ? gl : null),
    addEventListener: () => {},
    setAttribute: () => {},
  };
  const overlayCanvas = {
    parentElement: canvas.parentElement,
    getContext: () => null,
    addEventListener: () => {},
    setAttribute: () => {},
  };
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  globalThis.document = { createElement: () => canvas };
  globalThis.window = { devicePixelRatio: 1 };
  const restore = () => {
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
  };
  return { overlayCanvas, uniformCalls, restore };
}

test('fluidGL.render threads zoom into Rpx, UHP geometry, and meshYMax clamping', () => {
  const env = createMinimalFluidGLMockEnv();
  try {
    resetFlags();
    const m = makeModel(parseSignature('23i'));
    const dom = buildFluidDomain(m);
    const fgl = createFluidGL(env.overlayCanvas);
    fgl.setVisible(true);
    fgl.setDomain(dom, { preserve: false });
    const pic = picToDomMatrix(m, dom);

    const G1 = chartGeom('uhp', 800, 600, defaultUhpAngle(m));
    env.uniformCalls.length = 0;
    fgl.render({ W: 800, H: 600, dpr: 1, chart: 'uhp', uhpAngle: G1.uhpAngle, zoom: 3, picToDom: pic });

    const uRpx = env.uniformCalls.filter((c) => c[0] === 'uRpx').pop();
    const uUhp = env.uniformCalls.filter((c) => c[0] === 'uUhp').pop();
    const uMeshYMax = env.uniformCalls.filter((c) => c[0] === 'uMeshYMax').pop();
    assert.ok(uRpx && Math.abs(uRpx[1] - G1.Rpx * 3) < 1e-9, 'uRpx uses zoomed Rpx');
    const expectedY0 = (G1.y0 - G1.S) + G1.S * 3;
    assert.ok(uUhp && Math.abs(uUhp[1] - expectedY0) < 1e-9 && Math.abs(uUhp[2] - G1.S * 3) < 1e-9, 'uUhp uses zoomed y0 and S');
    assert.ok(uMeshYMax && uMeshYMax[1] === 600, 'uMeshYMax clamps zoomed G.y0 > H to H');
  } finally {
    env.restore();
  }
});

test('fluidShutter suppresses shutter blur on zoom changes and fluid-loop passes zoom/Rpx/scaleE to fluidGL.render', () => {
  const env = createMinimalFluidGLMockEnv();
  try {
    resetFlags();
    const m = makeModel(parseSignature('23i'));
    let zoom = 1;
    const RpxBase = (0.94 * 600) / 2;
    const discMock = {
      get zoom() { return zoom; },
      get scaleE() { return (RpxBase / 2.35) * zoom; },
      Rpx: () => RpxBase * zoom,
      rect: () => ({ width: 800, height: 600 }),
      stop: () => {},
      paintView: () => ({ W: 800, H: 600, targetPx: 20, originScale: 200 * zoom }),
    };
    const loopCtrl = createFluidLoop({
      canvas: env.overlayCanvas,
      getModel: () => m,
      getPrintKind: () => 'fluid',
      getChartKind: () => 'disc',
      getUhpAngle: () => 0,
      isDark: () => false,
      isShown2: () => true,
      isDecomposing: () => false,
      getMotionShutter: () => 1,
      getDisc: () => discMock,
      request: () => {},
    });
    loopCtrl.applyOnLoad();

    // Frame 1 at zoom = 1
    assert.equal(loopCtrl.stepAndRender(1 / 60, { stepSec: 1 / 60, openSec: 1 / 60 }), true);
    assert.equal(loopCtrl.fluidShutter().shut, 0);
    assert.equal(loopCtrl.wasShut(), false);

    // Frame 2 at zoom = 1 with motion -> shutter active (after shifting model so travel > threshold)
    shift(m, tx(0.15));
    assert.equal(loopCtrl.stepAndRender(1 / 60, { stepSec: 1 / 60, openSec: 1 / 60 }), true);
    const shutCountBeforeZoom = loopCtrl.fluidShutter().shut;
    assert.equal(shutCountBeforeZoom, 1);
    assert.equal(loopCtrl.wasShut(), true);

    // Frame 3: zoom changes to 1.5 with motion -> shutter MUST be suppressed
    zoom = 1.5;
    shift(m, tx(0.15));
    env.uniformCalls.length = 0;
    assert.equal(loopCtrl.stepAndRender(1 / 60, { stepSec: 1 / 60, openSec: 1 / 60 }), true);
    assert.equal(loopCtrl.fluidShutter().shut, shutCountBeforeZoom, 'zoom change must suppress shutter blur');
    assert.equal(loopCtrl.wasShut(), false, 'wasShut must be false when zoom changed');
    const uRpx = env.uniformCalls.filter((c) => c[0] === 'uRpx').pop();
    assert.ok(uRpx && Math.abs(uRpx[1] - RpxBase * 1.5) < 1e-9, 'stepAndRender passes zoomed Rpx');

    // Frame 4 at steady zoom = 1.5 with motion -> shutter resumes
    shift(m, tx(0.15));
    assert.equal(loopCtrl.stepAndRender(1 / 60, { stepSec: 1 / 60, openSec: 1 / 60 }), true);
    assert.equal(loopCtrl.fluidShutter().shut, shutCountBeforeZoom + 1);
    assert.equal(loopCtrl.wasShut(), true);

    // stepForShot also passes zoomed Rpx
    zoom = 2.0;
    loopCtrl.setNeedsRender(true);
    env.uniformCalls.length = 0;
    loopCtrl.stepForShot({ width: 800, height: 600 }, 1);
    const uRpx2 = env.uniformCalls.filter((c) => c[0] === 'uRpx').pop();
    assert.ok(uRpx2 && Math.abs(uRpx2[1] - RpxBase * 2.0) < 1e-9, 'stepForShot passes zoomed Rpx');
  } finally {
    env.restore();
  }
});

test('source contracts for zoom threading in disc.js, chain-gl.js, fluid-gl.js, and fluid-loop.js', () => {
  const discSrc = fs.readFileSync(path.join(SRC_DIR, 'disc.js'), 'utf8');
  const chainSrc = fs.readFileSync(path.join(SRC_DIR, 'chain-gl.js'), 'utf8');
  const fluidSrc = fs.readFileSync(path.join(SRC_DIR, 'fluid-gl.js'), 'utf8');
  const loopSrc = fs.readFileSync(path.join(SRC_DIR, 'fluid-loop.js'), 'utf8');

  // disc.js contracts
  assert.ok(discSrc.includes('onZoom = () => {}') && discSrc.includes('isWheelZoomKey = () => false'));
  assert.ok(discSrc.includes('yMin: Math.max(0, (G.y0 - G.H) / G.S)'));
  assert.ok(discSrc.includes('D.zoom.toFixed(4)'));
  assert.ok(discSrc.includes('(poly.wmax || 11) * Math.max(1, D.zoom)'));
  assert.ok(discSrc.includes('G.SBase || G.S') && discSrc.includes('G.RpxBase || Rpx'));
  assert.ok(discSrc.includes('zoom: D.zoom'));

  // chain-gl.js contracts
  assert.ok(chainSrc.includes('function resolveChartGeom(chart, W, H, uhpAngle, cx, cy, Rpx, zoom = 1)'));
  assert.ok(chainSrc.includes('chartGeom(chart, W, H, uhpAngle, zoom)'));
  assert.ok(chainSrc.includes('(poly.wmax || 11.0) * zWmax'));
  assert.ok(chainSrc.includes('(poly.wmax || 11) * zWmax'));

  // fluid-gl.js contracts
  assert.ok(fluidSrc.includes('chartGeom(chart, W, H, uhpAngle, zoom)'));

  // fluid-loop.js contracts
  assert.ok(loopSrc.includes('was.zoom !== zoom'));
  assert.ok(loopSrc.includes('stepForShot') && loopSrc.includes('disc.zoom'));
});
