import test from 'node:test';
import assert from 'node:assert/strict';

import { makeModel, parseSignature, pan } from '../src/model.js';
import { setFlags, resetFlags } from '../src/flags.js';
import {
  euclidChartGeom,
  unprojectEuclid,
  euclidScaleAt,
  defaultRiemannView,
  spinRiemannView,
  EUCLID_RING_COPIES,
} from '../src/euclid-chart.js';
import { FLUID_SHADERS, createFluidGL } from '../src/fluid-gl.js';
import { DOMAIN_E_FS, canRenderDomainGL, createDomainGLPass } from '../src/domain-gl.js';
import { buildFluidDomain, picToDomMatrix, viewSplatRadius, strokeSplats, FLAT_PEN, flatTileInradius } from '../src/fluid-domain.js';
import { createFluidLoop } from '../src/fluid-loop.js';

function createTrackingGL() {
  let nextId = 1;
  let activeProg = null;
  let clearCalls = 0;
  const uniformCalls = [];
  const uniformNames = new Map();
  const progs = [];

  const gl = {
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    ACTIVE_UNIFORMS: 0x8b86,
    INVALID_INDEX: 0xffffffff,
    MAX_TEXTURE_SIZE: 0x0d33,
    TEXTURE_2D: 0x0de1,
    TEXTURE_CUBE_MAP: 0x8513,
    TEXTURE0: 0x84c0,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    NEAREST: 0x2600,
    LINEAR: 0x2601,
    LINEAR_MIPMAP_LINEAR: 0x2703,
    CLAMP_TO_EDGE: 0x812f,
    REPEAT: 0x2901,
    SRGB8_ALPHA8: 0x8c43,
    RGBA8: 0x8058,
    RGBA16F: 0x881a,
    RGBA32F: 0x8814,
    RG16F: 0x822f,
    RG32F: 0x8230,
    R16F: 0x822d,
    R32F: 0x822e,
    RGBA: 0x1908,
    RG: 0x8227,
    RED: 0x1903,
    UNSIGNED_BYTE: 0x1401,
    HALF_FLOAT: 0x140b,
    FLOAT: 0x1406,
    FRAMEBUFFER: 0x8d40,
    READ_FRAMEBUFFER: 0x8ca8,
    DRAW_FRAMEBUFFER: 0x8ca9,
    COLOR_ATTACHMENT0: 0x8ce0,
    FRAMEBUFFER_COMPLETE: 0x8cd5,
    COLOR_BUFFER_BIT: 0x4000,
    UNIFORM_BUFFER: 0x8a11,
    DYNAMIC_DRAW: 0x88e8,
    SCISSOR_TEST: 0x0c11,
    BLEND: 0x0be2,
    DEPTH_TEST: 0x0b71,
    CULL_FACE: 0x0b44,
    TRIANGLES: 0x0004,
    canvas: { width: 800, height: 800, addEventListener: () => {} },
    isContextLost: () => false,
    getParameter: (p) => (p === 0x0d33 ? 4096 : p === 0x84ff ? 8 : 0),
    getExtension: (name) => (name === 'EXT_color_buffer_float' ? {} : null),
    createVertexArray: () => ({ id: nextId++ }),
    bindVertexArray: () => {},
    createProgram: () => { const p = { id: nextId++, uniforms: [], shaders: [] }; progs.push(p); return p; },
    deleteProgram: () => {},
    createShader: (type) => ({ id: nextId++, type, src: '' }),
    deleteShader: () => {},
    shaderSource: (s, src) => { s.src = src; },
    compileShader: () => {},
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    attachShader: (p, s) => { p.shaders.push(s); },
    linkProgram: (p) => {
      const names = new Set();
      for (const s of p.shaders) {
        for (const m of s.src.matchAll(/\buniform\s+\w+\s+(\w+)(?:\[\d+\])?\s*;/g)) names.add(m[1]);
      }
      p.uniforms = Array.from(names);
      uniformNames.set(p, p.uniforms);
    },
    getProgramParameter: (p, pname) => (pname === 0x8b82 ? true : pname === 0x8b86 ? (uniformNames.get(p) || []).length : 0),
    getProgramInfoLog: () => '',
    getActiveUniform: (p, i) => ({ name: (uniformNames.get(p) || [])[i] }),
    getUniformLocation: (p, name) => ({ prog: p.id, name }),
    getUniformBlockIndex: () => 0,
    uniformBlockBinding: () => {},
    createBuffer: () => ({ id: nextId++ }),
    deleteBuffer: () => {},
    bindBuffer: () => {},
    bufferData: () => {},
    bufferSubData: () => {},
    bindBufferBase: () => {},
    createTexture: () => ({ id: nextId++ }),
    deleteTexture: () => {},
    bindTexture: () => {},
    activeTexture: () => {},
    texParameteri: () => {},
    texParameterf: () => {},
    texImage2D: () => {},
    texSubImage2D: () => {},
    generateMipmap: () => {},
    createFramebuffer: () => ({ id: nextId++ }),
    deleteFramebuffer: () => {},
    bindFramebuffer: () => {},
    framebufferTexture2D: () => {},
    checkFramebufferStatus: () => 0x8cd5,
    viewport: () => {},
    disable: () => {},
    enable: () => {},
    blendFunc: () => {},
    blendColor: () => {},
    POINTS: 0x0000,
    ZERO: 0,
    ONE: 1,
    CONSTANT_COLOR: 0x8001,
    clearColor: () => {},
    clear: () => { clearCalls++; },
    useProgram: (p) => { activeProg = p; },
    uniform1i: (loc, v) => { if (loc) uniformCalls.push({ prog: loc.prog, name: loc.name, v: [v] }); },
    uniform1iv: () => {},
    uniform1f: (loc, v) => { if (loc) uniformCalls.push({ prog: loc.prog, name: loc.name, v: [v] }); },
    uniform1fv: () => {},
    uniform2f: (loc, a, b) => { if (loc) uniformCalls.push({ prog: loc.prog, name: loc.name, v: [a, b] }); },
    uniform3f: (loc, a, b, c) => { if (loc) uniformCalls.push({ prog: loc.prog, name: loc.name, v: [a, b, c] }); },
    uniform4f: (loc, a, b, c, d) => { if (loc) uniformCalls.push({ prog: loc.prog, name: loc.name, v: [a, b, c, d] }); },
    uniform2fv: () => {},
    uniform3fv: () => {},
    uniform4fv: () => {},
    uniformMatrix3fv: (loc, _t, arr) => { if (loc) uniformCalls.push({ prog: loc.prog, name: loc.name, v: Array.from(arr) }); },
    drawArrays: () => {},
    drawBuffers: () => {},
    blitFramebuffer: () => {},
    readPixels: () => {},
    finish: () => {},
    _resetLog: () => { uniformCalls.length = 0; clearCalls = 0; },
    _lastUniform: (name) => {
      for (let i = uniformCalls.length - 1; i >= 0; i--) {
        if (uniformCalls[i].name === name) return uniformCalls[i].v;
      }
      return null;
    },
    _clearCalls: () => clearCalls,
    _activeProg: () => activeProg,
  };
  return gl;
}

function createMockCanvasEnv(gl) {
  const children = [];
  const parent = {
    insertBefore(newEl, refEl) {
      const idx = children.indexOf(refEl);
      if (idx >= 0) children.splice(idx, 0, newEl);
      else children.push(newEl);
    },
  };
  const overlayCanvas = { parentElement: parent, setAttribute() {} };
  children.push(overlayCanvas);
  const createdCanvas = {
    className: '',
    width: 0,
    height: 0,
    style: {},
    attrs: {},
    setAttribute(k, v) { this.attrs[k] = v; },
    getAttribute(k) { return this.attrs[k]; },
    addEventListener: () => {},
    getContext: (kind) => (kind === 'webgl2' ? gl : null),
  };
  gl.canvas = createdCanvas;
  return { overlayCanvas, createdCanvas };
}

test('DISPLAY_E_FS, DISPLAY_FS, and DOMAIN_E_FS declare Euclidean chart uniforms and paths', () => {
  for (const [label, src] of [
    ['DISPLAY_E_FS', FLUID_SHADERS.DISPLAY_E_FS],
    ['DISPLAY_FS', FLUID_SHADERS.DISPLAY_FS],
  ]) {
    for (const sym of [
      'uniform int uEuclidChart;',
      'uniform vec4 uEuclidParam;',
      'uniform mat3 uRiemannT;',
      'uniform mat3 uRiemannTPrev;',
      'uniform float uLpPanYPrev;',
      'uniform float uRpx;',
      'uniform float uDpr;',
      'uEuclidChart == 1',
      'uEuclidChart == 2',
      'uEuclidChart == 3',
      'globeShade',
    ]) {
      assert.ok(src.includes(sym), `${label} missing ${sym}`);
    }
  }
  for (const sym of [
    'uniform int uEuclidChart;',
    'uniform vec4 uEuclidParam;',
    'uniform float uRpx;',
    'uniform float uDpr;',
    'uniform mat3 uRiemannT;',
    'textureGrad(uBakeTex, uv, ddx, ddy)',
    'globeShade',
  ]) {
    assert.ok(DOMAIN_E_FS.includes(sym), `DOMAIN_E_FS missing ${sym}`);
  }
});

test('canRenderDomainGL accepts wallpapers in plane, proj, riemann (including 2222) and rejects frieze/rosette/ring/logpolar', () => {
  resetFlags();
  const mockChain = { isReady: () => true, renderToFbo: () => true };

  for (const sig of ['2222', '*632', '333', 'o']) {
    const m = makeModel(parseSignature(sig));
    assert.equal(canRenderDomainGL({ kind: 'E', model: m, chart: 'plane' }, { chainGL: mockChain }), true, `${sig} plane`);
    assert.equal(canRenderDomainGL({ kind: 'E', model: m, chart: 'proj' }, { chainGL: mockChain }), true, `${sig} proj`);
    assert.equal(canRenderDomainGL({ kind: 'E', model: m, chart: 'riemann' }, { chainGL: mockChain }), true, `${sig} riemann`);
    assert.equal(canRenderDomainGL({ kind: 'E', model: m, chart: 'ring' }, { chainGL: mockChain }), false, `${sig} ring`);
    assert.equal(canRenderDomainGL({ kind: 'E', model: m, chart: 'logpolar' }, { chainGL: mockChain }), false, `${sig} logpolar`);
  }

  for (const sig of ['ii', '2*i', '5.', '*5.', '.']) {
    const m = makeModel(parseSignature(sig));
    for (const ch of ['plane', 'proj', 'riemann', 'ring', 'logpolar']) {
      assert.equal(canRenderDomainGL({ kind: 'E', model: m, chart: ch }, { chainGL: mockChain }), false, `${sig} ${ch}`);
    }
  }
});

test('createDomainGLPass renders wallpapers on proj and riemann, sets uRiemannT as R^T, and skips affine blur', () => {
  resetFlags();
  const gl = createTrackingGL();
  let blurCalls = 0;
  const chainGL = {
    isReady: () => true,
    renderToFbo: () => true,
    applyBlurToFbo: () => { blurCalls++; return { blurred: true }; },
    setVisible: () => {},
  };
  const pass = createDomainGLPass(gl, { id: 99 }, chainGL);
  const m = makeModel(parseSignature('2222'));
  const rv = spinRiemannView(defaultRiemannView('wallpaper'), 0.45);
  const motion = { open: 1, gate: 0, X: { k: 0, br: 1, bi: 0 } };

  gl._resetLog();
  const resProj = pass.render({
    kind: 'E',
    model: m,
    W: 800,
    H: 800,
    dpr: 2,
    chart: 'proj',
    scaleE: 140,
    motion,
  });
  assert.equal(resProj.rendered, true);
  assert.equal(resProj.chart, 'proj');
  assert.equal(resProj.blurActive, false);
  assert.equal(blurCalls, 0);
  assert.deepEqual(gl._lastUniform('uEuclidChart'), [1]);
  const GeProj = euclidChartGeom('proj', 800, 800, { subtype: 'wallpaper', scaleE: 140 });
  assert.ok(Math.abs(gl._lastUniform('uEuclidParam')[0] - GeProj.projR) < 1e-5);

  gl._resetLog();
  const resRiem = pass.render({
    kind: 'E',
    model: m,
    W: 800,
    H: 800,
    dpr: 2,
    chart: 'riemann',
    riemannView: rv,
    scaleE: 140,
    motion,
  });
  assert.equal(resRiem.rendered, true);
  assert.equal(resRiem.chart, 'riemann');
  assert.equal(resRiem.blurActive, false);
  assert.equal(blurCalls, 0);
  assert.deepEqual(gl._lastUniform('uEuclidChart'), [2]);

  // Verify column-major uRiemannT applied to pScreen = [0, 0, 1] gives q = R^T * [0, 0, 1] = [R[6], R[7], R[8]]
  const mat = gl._lastUniform('uRiemannT');
  assert.equal(mat.length, 9);
  const GeRiem = euclidChartGeom('riemann', 800, 800, { subtype: 'wallpaper', riemannView: rv });
  const unp = unprojectEuclid(GeRiem, GeRiem.cx, GeRiem.cy);
  const denom = Math.max(1e-4, 1 + mat[8]);
  assert.ok(Math.abs(GeRiem.stereoR * mat[6] / denom - unp.z[0]) < 1e-6);
  assert.ok(Math.abs(GeRiem.stereoR * mat[7] / denom - unp.z[1]) < 1e-6);

  pass.destroy();
});

test('createFluidGL binds Euclidean chart uniforms across all 5 charts in both fastDisplay and fallback paths', () => {
  resetFlags();
  const gl = createTrackingGL();
  const { overlayCanvas, createdCanvas } = createMockCanvasEnv(gl);
  const origDoc = globalThis.document;
  globalThis.document = { createElement: () => createdCanvas };
  try {
    const fluid = createFluidGL(overlayCanvas, { fast: true });
    fluid.setVisible(true);

    const cases = [
      { sig: '2222', chart: 'proj', id: 1, subtype: 'wallpaper' },
      { sig: '*632', chart: 'riemann', id: 2, subtype: 'wallpaper' },
      { sig: 'ii', chart: 'ring', id: 3, subtype: 'frieze' },
      { sig: '5.', chart: 'logpolar', id: 4, subtype: 'rosette' },
    ];

    for (const fast of [true, false]) {
      setFlags({ 'fluid.fastDisplay': fast, 'fluid.bloom': false });
      for (const c of cases) {
        const m = makeModel(parseSignature(c.sig));
        const dom = buildFluidDomain(m);
        const pic = picToDomMatrix(m, dom);
        const rv = spinRiemannView(defaultRiemannView(c.subtype), 0.3);
        const rvPrev = defaultRiemannView(c.subtype);
        fluid.setDomain(dom, { preserve: false });
        fluid.step(1 / 60);
        gl._resetLog();
        const ok = fluid.render({
          W: 800,
          H: 600,
          dpr: 2,
          chart: c.chart,
          picToDom: pic,
          dark: true,
          kind: 'E',
          subtype: c.subtype,
          riemannView: rv,
          lpPanY: 0.4,
          before: { kind: 'E', Vi: pic.Vi, riemannView: rvPrev, lpPanY: 0.1 },
          open: 1,
          taps: 4,
        });
        assert.equal(ok, true, `${c.sig} ${c.chart} fast=${fast}`);
        assert.deepEqual(gl._lastUniform('uEuclidChart'), [c.id], `${c.sig} ${c.chart} fast=${fast} id`);
        assert.ok(gl._clearCalls() >= 1, `${c.sig} ${c.chart} fast=${fast} clears framebuffer`);
        if (c.chart === 'logpolar') {
          const lpPrev = gl._lastUniform('uLpPanYPrev')[0];
          const Ge = euclidChartGeom('logpolar', 800, 600, { subtype: 'rosette', lpPanY: 0.4 });
          assert.ok(Math.abs(lpPrev - (Ge.lpLogR0 + 0.1)) < 1e-5);
        }
      }
    }
  } finally {
    globalThis.document = origDoc;
    resetFlags();
  }
});

test('createFluidLoop tracks riemannView and lpPanY in fluidShutter for camera-only motion', () => {
  resetFlags();
  const gl = createTrackingGL();
  const { overlayCanvas, createdCanvas } = createMockCanvasEnv(gl);
  const origDoc = globalThis.document;
  globalThis.document = { createElement: () => createdCanvas };
  try {
    let m = makeModel(parseSignature('2222'));
    let curChart = 'riemann';
    let curRv = defaultRiemannView('wallpaper');
    let curLpPanY = 0;
    const discStub = {
      rect: () => ({ width: 800, height: 800 }),
      zoom: 1,
      Rpx: () => 376,
      scaleE: 160,
      stop: () => {},
      paintView: () => ({ kind: 'E', chart: curChart, W: 800, H: 800, zoom: 1, originScale: 376, scaleE: 160, targetPx: 14 }),
    };

    const loop = createFluidLoop({
      canvas: overlayCanvas,
      getModel: () => m,
      getPrintKind: () => 'fluid',
      getChartKind: () => curChart,
      getUhpAngle: () => 0,
      getRiemannView: () => curRv,
      getLpPanY: () => curLpPanY,
      getCellScale: () => 1,
      getMotionShutter: () => 1,
      isDark: () => true,
      isShown2: () => true,
      isDecomposing: () => false,
      getDisc: () => discStub,
      request: () => {},
    });

    loop.applyOnLoad();
    const pace = { openSec: 1 / 60, stepSec: 1 / 60, fresh: false, div: 1, gap: 0 };
    loop.stepAndRender(1 / 60, pace);
    assert.equal(loop.wasShut(), false);

    // Rotate ONLY riemannView (model.st.view unchanged)
    curRv = spinRiemannView(curRv, 0.25);
    loop.stepAndRender(1 / 60, pace);
    assert.equal(loop.wasShut(), true, 'Riemann camera-only turn engages shutter');

    // Switch to rosette + logpolar and pan ONLY lpPanY
    m = makeModel(parseSignature('5.'));
    curChart = 'logpolar';
    loop.ensureDomain(false, null, { force: true });
    loop.stepAndRender(1 / 60, pace);
    curLpPanY = 0.25;
    loop.stepAndRender(1 / 60, pace);
    assert.equal(loop.wasShut(), true, 'Log-polar camera-only pan engages shutter');
  } finally {
    globalThis.document = origDoc;
    resetFlags();
  }
});

test('viewSplatRadius and strokeSplats handle curved Euclidean charts, ring 6-o-clock seam wrap, and rosette-centered logpolar', () => {
  // 1. viewSplatRadius scales with euclidScaleAt when euclidGeom is supplied
  const mWp = makeModel(parseSignature('2222'));
  const domWp = buildFluidDomain(mWp);
  const GeProj = euclidChartGeom('proj', 800, 800, { subtype: 'wallpaper' });
  // (a brush of 2 px: small enough that the screen's measure rules at the middle, not the tile's bound of 7 Dec 2026)
  const rCenter = viewSplatRadius(domWp, [0, 0, 1], { targetPx: 2, euclidGeom: GeProj });
  const rRim = viewSplatRadius(domWp, [6, 0, 1], { targetPx: 2, euclidGeom: GeProj });
  assert.ok(rRim > rCenter, `proj radius near rim (${rRim}) > center (${rCenter})`);
  // (a brush of 14 px there would be wider than an eighth of the tile's inradius: the tile's bound rules, at the middle and at the rim)
  const capWp = FLAT_PEN * flatTileInradius(domWp);
  assert.ok(capWp > 0.05 && capWp < 0.1, `the bound of 2222's tile: ${capWp}`);
  assert.ok(Math.abs(viewSplatRadius(domWp, [0, 0, 1], { targetPx: 14, euclidGeom: GeProj }) - capWp) < 1e-12);
  assert.ok(Math.abs(viewSplatRadius(domWp, [6, 0, 1], { targetPx: 14, euclidGeom: GeProj }) - capWp) < 1e-12);
  assert.ok(Math.abs(euclidScaleAt(GeProj, [0, 0, 1]) - GeProj.originScale) < 1e-9);

  // 2. ring seam wrap across x = ±8 (period = 16)
  const mFz = makeModel(parseSignature('ii'));
  const domFz = buildFluidDomain(mFz);
  const GeRing = euclidChartGeom('ring', 800, 800, { subtype: 'frieze' });
  const halfPeriod = EUCLID_RING_COPIES; // 8
  const splatsSeam = strokeSplats(
    mFz,
    domFz,
    { z: [halfPeriod - 0.1, 0.1], p: [halfPeriod - 0.1, 0.1, 1] },
    { z: [-(halfPeriod - 0.1), 0.1], p: [-(halfPeriod - 0.1), 0.1, 1] },
    [0.2, 0.8, 0.9],
    { chart: 'ring', euclidGeom: GeRing, targetPx: 14 },
  );
  // (0.2 across the seam: a few steps of the brush, which since 7 Dec 2026 is no wider than an eighth of the tile's
  // inradius; the long way round, 15.8, would take all 8 a stroke may have)
  assert.ok(splatsSeam.length >= 1 && splatsSeam.length <= 5, `seam wrap should take 1..5 steps, got ${splatsSeam.length}`);
  assert.ok(splatsSeam[0].v[0] > 0, `wrapped velocity across +8 -> -8 should be positive, got ${splatsSeam[0].v[0]}`);

  // 3. logpolar stays rosette-centered even when model.st.view is panned
  const mRo = makeModel(parseSignature('5.'));
  const ang = 0.4, ca = Math.cos(ang), sa = Math.sin(ang);
  const v0 = mRo.st.view;
  mRo.st.view = [
    ca * v0[0] - sa * v0[3], ca * v0[1] - sa * v0[4], ca * v0[2] - sa * v0[5],
    sa * v0[0] + ca * v0[3], sa * v0[1] + ca * v0[4], sa * v0[2] + ca * v0[5],
    0, 0, 1,
  ];
  const domRo = buildFluidDomain(mRo);
  const GeLp = euclidChartGeom('logpolar', 800, 800, { subtype: 'rosette' });
  const p0 = { z: [0.6, 0.5], p: [0.6, 0.5, 1] };
  const p1 = { z: [0.7, 0.55], p: [0.7, 0.55, 1] };
  const unpanned = strokeSplats(mRo, domRo, p0, p1, [0.9, 0.4, 0.2], { chart: 'logpolar', euclidGeom: GeLp, targetPx: 14 });
  assert.ok(unpanned.length >= 1);

  pan(mRo, [0, 0], [1.8, -1.1]);
  const panned = strokeSplats(mRo, domRo, p0, p1, [0.9, 0.4, 0.2], { chart: 'logpolar', euclidGeom: GeLp, targetPx: 14 });
  assert.equal(panned.length, unpanned.length);
  for (let i = 0; i < unpanned.length; i++) {
    assert.ok(Math.abs(panned[i].uv[0] - unpanned[i].uv[0]) < 1e-12);
    assert.ok(Math.abs(panned[i].uv[1] - unpanned[i].uv[1]) < 1e-12);
    assert.ok(Math.abs(panned[i].v[0] - unpanned[i].v[0]) < 1e-12);
    assert.ok(Math.abs(panned[i].v[1] - unpanned[i].v[1]) < 1e-12);
  }
});
