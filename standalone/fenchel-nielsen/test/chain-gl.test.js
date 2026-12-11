import test from 'node:test';
import assert from 'node:assert/strict';

import { createChainGL } from '../src/chain-gl.js';
import { resolveBlurPlan, tier0BlurCapOf, blurOnsetRamp } from '../src/chain-gl-geom.js';

function makeChainMock() {
  let nextId = 1;
  let currentProg = null;
  const uniformNames = new Map();
  const recordedPasses = [];
  let passUniforms = {};

  const gl = {
    VERTEX_SHADER: 0x8b31, FRAGMENT_SHADER: 0x8b30, COMPILE_STATUS: 0x8b81, LINK_STATUS: 0x8b82,
    ACTIVE_UNIFORMS: 0x8b86, TEXTURE_2D: 0x0de1, TEXTURE0: 0x84c0,
    TEXTURE_MIN_FILTER: 0x2801, TEXTURE_MAG_FILTER: 0x2800, TEXTURE_WRAP_S: 0x2802, TEXTURE_WRAP_T: 0x2803,
    LINEAR: 0x2601, CLAMP_TO_EDGE: 0x812f, FRAMEBUFFER: 0x8d40, COLOR_ATTACHMENT0: 0x8ce0,
    FRAMEBUFFER_COMPLETE: 0x8cd5, RGBA8: 0x8058, SRGB8_ALPHA8: 0x8c43, RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401, ARRAY_BUFFER: 0x8892, DYNAMIC_DRAW: 0x88e8, FLOAT: 0x1406,
    COLOR_BUFFER_BIT: 0x4000, SCISSOR_TEST: 0x0c11, BLEND: 0x0be2, DEPTH_TEST: 0x0b71,
    CULL_FACE: 0x0b44, TRIANGLES: 0x0004, TRIANGLE_STRIP: 0x0005, INVALID_INDEX: 0xffffffff,
    ONE: 1, ONE_MINUS_SRC_ALPHA: 0x0303,
    getExtension: () => null,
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
    createVertexArray: () => ({ id: nextId++ }),
    bindVertexArray: () => {},
    deleteVertexArray: () => {},
    createBuffer: () => ({ id: nextId++ }),
    deleteBuffer: () => {},
    bindBuffer: () => {},
    bufferData: () => {},
    bufferSubData: () => {},
    enableVertexAttribArray: () => {},
    vertexAttribPointer: () => {},
    vertexAttribDivisor: () => {},
    createTexture: () => ({ id: nextId++ }),
    deleteTexture: () => {},
    activeTexture: () => {},
    bindTexture: () => {},
    texParameteri: () => {},
    texImage2D: () => {},
    texSubImage2D: () => {},
    createFramebuffer: () => ({ id: nextId++ }),
    deleteFramebuffer: () => {},
    bindFramebuffer: () => {},
    framebufferTexture2D: () => {},
    checkFramebufferStatus: () => 0x8cd5,
    viewport: () => {},
    scissor: () => {},
    enable: () => {},
    disable: () => {},
    blendFunc: () => {},
    clearColor: () => {},
    clear: () => {},
    useProgram: (p) => { currentProg = p; passUniforms = {}; },
    drawArrays: () => { recordedPasses.push({ prog: currentProg, uniforms: { ...passUniforms } }); },
    drawArraysInstanced: () => {},
    uniform1i: (loc, v) => { if (loc) passUniforms[loc.name] = v; },
    uniform1f: (loc, v) => { if (loc) passUniforms[loc.name] = v; },
    uniform2f: (loc, x, y) => { if (loc) passUniforms[loc.name] = [x, y]; },
    uniform3f: (loc, x, y, z) => { if (loc) passUniforms[loc.name] = [x, y, z]; },
    uniform4f: (loc, x, y, z, w) => { if (loc) passUniforms[loc.name] = [x, y, z, w]; },
    uniform4fv: (loc, v) => { if (loc) passUniforms[loc.name] = Array.from(v); },
  };
  const canvas = {
    width: 1800, height: 1400, className: 'chain-gl', style: {},
    parentElement: { insertBefore: () => {} },
    getContext: (t) => (t === 'webgl2' ? gl : null),
    addEventListener: () => {}, setAttribute: () => {}, remove: () => {},
  };
  const overlayCanvas = {
    width: 1800, height: 1400,
    parentElement: canvas.parentElement,
    getContext: () => null,
    addEventListener: () => {}, setAttribute: () => {},
  };
  return { canvas, overlayCanvas, recordedPasses };
}

test('tier0BlurCapOf keeps 1.0 native scale up to 4096 px desktop/iPad viewports', () => {
  for (const [w, h] of [[800, 600], [1600, 1200], [2048, 2732], [2560, 1920], [3768, 2816], [4096, 2160]]) {
    assert.equal(tier0BlurCapOf(w, h), 1.0, `tier0BlurCapOf(${w}, ${h}) must stay 1.0`);
  }
  const ultra = tier0BlurCapOf(5120, 2880);
  assert.ok(ultra >= 0.75 && ultra <= 1.0, `5K cap (${ultra}) remains >= 0.75`);
});

test('blurOnsetRamp and resolveBlurPlan suppress sub-threshold blur and low-speed 1-pass jitter', () => {
  assert.equal(blurOnsetRamp(0), 0);
  assert.equal(blurOnsetRamp(0.75), 0);
  assert.equal(blurOnsetRamp(1.49), 0);
  assert.ok(blurOnsetRamp(1.5) === 0);
  assert.ok(blurOnsetRamp(2.3) > 0 && blurOnsetRamp(2.3) < 1);
  assert.equal(blurOnsetRamp(3.25), 1);

  const frameT = 1 / 60;
  const open = 2 * frameT;
  const slow1p = resolveBlurPlan({ kind: 'H', open, frameT, tent: false, taps: 8, jitter: true }, 2.5, {
    kTaps: 8, kPasses: 1, adaptive: true, allowTent: true, isTouch: false,
  });
  assert.equal(slow1p.passes, 1);
  assert.equal(slow1p.jitter, false, 'adaptive 1-pass disables jitter at low travel to prevent flicker-pop');

  const fast1p = resolveBlurPlan({ kind: 'H', open, frameT, tent: false, taps: 8, jitter: true }, 20, {
    kTaps: 8, kPasses: 1, adaptive: true, allowTent: true, isTouch: false,
  });
  assert.equal(fast1p.passes, 1);
  assert.equal(fast1p.jitter, true, 'adaptive 1-pass keeps jitter at fast travel');
});

test('chain-gl blur passes are strictly unidirectional trailing (tau >= 0, zero forward pre-echo)', (t) => {
  const { canvas, overlayCanvas, recordedPasses } = makeChainMock();
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevPath2D = globalThis.Path2D;
  globalThis.Path2D = class {
    moveTo() {} lineTo() {} quadraticCurveTo() {} arc() {} rect() {} closePath() {} addPath() {}
  };
  globalThis.document = { createElement: () => canvas };
  globalThis.window = { devicePixelRatio: 2, matchMedia: () => ({ matches: false }) };

  try {
    const chain = createChainGL(overlayCanvas);
    assert.ok(chain && chain.isReady());
    const target = chain.getBlurTarget(1800, 1400, 0, 2, 0);

    // 1. Disc tent 2-pass blur: both passes strictly tau >= 0 ([0, T] * [0, T])
    recordedPasses.length = 0;
    const discTent = chain.applyBlurToFbo(target.sharpTex, null, 1800, 1400, {
      W: 900, H: 700, dpr: 2, kind: 'H', chart: 'disc',
      motion: { X: { k: 0, br: 1.2, bi: 0 }, open: 1 / 30, frameT: 1 / 60, tent: true, taps: 12 },
      travelPx: 140,
    });
    assert.equal(discTent.blurred, true);
    assert.equal(discTent.passes, 2);
    assert.equal(recordedPasses.length, 2);
    for (const [idx, pass] of recordedPasses.entries()) {
      const span = pass.uniforms.uLabSpan;
      assert.ok(Array.isArray(span), `disc pass ${idx} sets uLabSpan`);
      assert.ok(span[0] >= 0, `disc pass ${idx} tau0=${span[0]} must be >= 0 (no forward pre-echo)`);
      assert.ok(span[1] > span[0], `disc pass ${idx} tau1=${span[1]} > tau0=${span[0]}`);
      assert.ok(Math.abs(span[1] - 1 / 60) < 1e-6, `disc pass ${idx} covers [0, T=1/60]`);
    }

    // 2. Disc non-tent 2-pass blur: both passes strictly tau >= 0 with total support [0, open]
    recordedPasses.length = 0;
    const discBox = chain.applyBlurToFbo(target.sharpTex, null, 1800, 1400, {
      W: 900, H: 700, dpr: 2, kind: 'H', chart: 'disc',
      motion: { X: { k: 0, br: 1.2, bi: 0 }, open: 1 / 30, frameT: 1 / 60, tent: false, passes: 2, taps: 10 },
      travelPx: 140,
    });
    assert.equal(discBox.passes, 2);
    assert.equal(recordedPasses.length, 2);
    let totalSupport = 0;
    for (const [idx, pass] of recordedPasses.entries()) {
      const span = pass.uniforms.uLabSpan;
      assert.ok(span[0] >= 0, `disc non-tent pass ${idx} tau0=${span[0]} >= 0`);
      assert.ok(span[1] > span[0], `disc non-tent pass ${idx} tau1=${span[1]} > tau0`);
      totalSupport += span[1] - span[0];
    }
    assert.ok(Math.abs(totalSupport - 1 / 30) < 1e-6, `total support (${totalSupport}) equals open (1/30)`);

    // 3. UHP / Klein chart blur (runChartBlurPass): both tent & non-tent passes strictly tau >= 0
    for (const chart of ['uhp', 'klein']) {
      for (const tent of [true, false]) {
        recordedPasses.length = 0;
        const res = chain.applyBlurToFbo(target.sharpTex, null, 1800, 1400, {
          W: 900, H: 700, dpr: 2, kind: 'H', chart,
          motion: { X: { k: 0, br: 1.0, bi: 0 }, open: 1 / 30, frameT: 1 / 60, tent, passes: 2, taps: 12 },
          travelPx: 120,
        });
        assert.equal(res.passes, 2);
        assert.equal(recordedPasses.length, 2);
        for (const [idx, pass] of recordedPasses.entries()) {
          const span = pass.uniforms.uLabSpan;
          assert.ok(span[0] >= 0, `${chart} tent=${tent} pass ${idx} tau0=${span[0]} >= 0`);
          assert.ok(span[1] > span[0], `${chart} tent=${tent} pass ${idx} tau1 > tau0`);
        }
      }
    }

    // 4. Euclidean plane pure translation: all tap offsets strictly on the non-negative (+vx, +vy) trailing ray
    recordedPasses.length = 0;
    const euclidRes = chain.applyBlurToFbo(target.sharpTex, null, 1800, 1400, {
      W: 900, H: 700, dpr: 2, kind: 'E', chart: 'plane', scaleE: 200,
      motion: { X: { k: 0, br: 3.0, bi: 0 }, open: 1 / 30, frameT: 1 / 60, tent: true, taps: 12 },
      travelPx: 120,
    });
    assert.equal(euclidRes.passes, 2);
    assert.equal(recordedPasses.length, 2);
    for (const [idx, pass] of recordedPasses.entries()) {
      const n = pass.uniforms.uTaps;
      const mat = pass.uniforms.uTapsMat;
      for (let j = 0; j < n; j++) {
        const dx = mat[j * 4 + 2];
        assert.ok(dx > 0, `Euclidean pure-trans pass ${idx} tap ${j} dx=${dx} must be strictly trailing (> 0)`);
      }
    }

    // 5. Sub-threshold travel (< 1.5 px) skips motion blur cleanly
    const subThresh = chain.applyBlurToFbo(target.sharpTex, null, 1800, 1400, {
      W: 900, H: 700, dpr: 2, kind: 'H', chart: 'disc',
      motion: { X: { k: 0, br: 0.002, bi: 0 }, open: 1 / 30, frameT: 1 / 60, tent: true, taps: 12 },
    });
    assert.equal(subThresh, false, 'applyBlurToFbo must skip blur below 1.5 px travel');

    // 6. Pure radial wheel/pinch zoom blur (X = 0, zoomLog != 0) runs 2-pass tent radial shutter blur
    recordedPasses.length = 0;
    const zoomBlur = chain.applyBlurToFbo(target.sharpTex, null, 1800, 1400, {
      W: 900, H: 700, dpr: 2, kind: 'H', chart: 'disc', zoom: 3.0,
      motion: { X: { k: 0, br: 0, bi: 0 }, open: 1 / 30, frameT: 1 / 60, tent: true, taps: 12, zoomLog: 0.08, zoomTravelPx: 38 },
    });
    assert.equal(zoomBlur.blurred, true);
    assert.equal(zoomBlur.passes, 2);
    assert.equal(recordedPasses.length, 2);
    for (const [idx, pass] of recordedPasses.entries()) {
      const zSpan = pass.uniforms.uZoomSpan;
      assert.ok(Array.isArray(zSpan), `zoom pass ${idx} sets uZoomSpan`);
      assert.equal(zSpan[0], 0);
      assert.ok(zSpan[1] > 0.05, `zoom-in pass ${idx} uZoomSpan[1]=${zSpan[1]} > 0.05`);
    }
  } finally {
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevPath2D === undefined) delete globalThis.Path2D; else globalThis.Path2D = prevPath2D;
  }
});

test('createDisc exposes disc.lodState() tracking full vs coarse-collar/drs/domain-stretch quality transitions', async () => {
  const { createDisc } = await import('../src/disc.js');
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevPath2D = globalThis.Path2D;
  globalThis.Path2D = class {
    moveTo() {} lineTo() {} quadraticCurveTo() {} arc() {} rect() {} closePath() {} addPath() {}
  };
  const make2dCtx = () => ({
    setTransform: () => {}, clearRect: () => {}, save: () => {}, restore: () => {},
    beginPath: () => {}, arc: () => {}, rect: () => {}, clip: () => {}, fill: () => {},
    stroke: () => {}, fillRect: () => {}, moveTo: () => {}, lineTo: () => {}, closePath: () => {},
    quadraticCurveTo: () => {}, drawImage: () => {}, setLineDash: () => {},
  });
  const mkCanvas = () => ({
    width: 800, height: 800, style: {}, parentElement: { insertBefore: () => {} },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400 }),
    getContext: (t) => (t === '2d' ? make2dCtx() : null),
    addEventListener: () => {}, setAttribute: () => {}, remove: () => {},
  });
  globalThis.document = { createElement: () => mkCanvas() };
  globalThis.window = { devicePixelRatio: 2, addEventListener: () => {}, matchMedia: () => ({ matches: false }) };
  try {
    const D = createDisc(mkCanvas());
    assert.equal(typeof D.lodState, 'function');
    const s0 = D.lodState();
    assert.equal(s0.reduced, false);
    assert.equal(s0.source, 'full');
    assert.equal(s0.scale, 1);
    assert.equal(s0.ppt, 1);

    const fastCollar = [];
    fastCollar.fast = true;
    D.draw({
      kind: 'H', scene: { cones: [], lines: [], rims: [], funnels: [] },
      collar: fastCollar, colors: [], lod: 0, drsTier: 0,
    });
    const sCoarse = D.lodState();
    assert.equal(sCoarse.reduced, true);
    assert.equal(sCoarse.coarseCollar, true);
    assert.ok(sCoarse.source.includes('coarse-collar'), `expected coarse-collar in source, got ${sCoarse.source}`);

    D.draw({
      kind: 'H', scene: { cones: [], lines: [], rims: [], funnels: [] },
      collar: [], colors: [], lod: 0, drsTier: 0,
    });
    const sFull = D.lodState();
    assert.equal(sFull.reduced, false);
    assert.equal(sFull.coarseCollar, false);
    assert.equal(sFull.source, 'full');
  } finally {
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevPath2D === undefined) delete globalThis.Path2D; else globalThis.Path2D = prevPath2D;
  }
});

test('buildHypFillMeshData triangulates off pebbles bands with short curvature-conforming hyperbolic edges across all lengths and twists', async () => {
  const { makeModel, setLen, setTw } = await import('../src/model.js');
  const { scene } = await import('../src/pattern.js');
  const { printOf } = await import('../src/prints.js');
  const { buildHypFillMeshData } = await import('../src/chain-gl-geom.js');

  const hypDist = (a, b) => {
    const ch = a[2] * b[2] - a[0] * b[0] - a[1] * b[1];
    return ch > 1 ? Math.acosh(ch) : 0;
  };
  for (const L1 of [1.2, 2.0, 4.0, 5.5]) {
    const m = makeModel('off');
    setLen(m, 1, L1);
    for (const tw of [-0.45, -0.2, 0.0, 0.25, 0.48]) {
      setTw(m, 1, tw);
      const sc = scene(m, 3.6);
      const pr = printOf(m, sc.starts, 'pebbles');
      for (const key of ['c1-', 'c1+', 'c2', 'c3']) {
        const body = pr[key][0];
        assert.ok(body.half > 0 && body.length === 2 * body.half, `off L1=${L1} tw=${tw} ${key}: open strip body`);
        const mesh = buildHypFillMeshData(body);
        assert.ok(mesh.vertCount > 0 && mesh.vertCount % 3 === 0, `${key}: valid triangle mesh`);
        let maxHypEdge = 0;
        const d = mesh.data;
        for (let i = 0; i < mesh.vertCount; i += 3) {
          const v0 = [d[i * 8], d[i * 8 + 1], d[i * 8 + 2]];
          const v1 = [d[(i + 1) * 8], d[(i + 1) * 8 + 1], d[(i + 1) * 8 + 2]];
          const v2 = [d[(i + 2) * 8], d[(i + 2) * 8 + 1], d[(i + 2) * 8 + 2]];
          for (const v of [v0, v1, v2]) {
            assert.ok(v.every(Number.isFinite), `${key}: finite vertex`);
            const norm = v[2] * v[2] - v[0] * v[0] - v[1] * v[1];
            assert.ok(Math.abs(norm - 1) < 1e-4 * v[2] * v[2], `${key}: vertex stays on hyperboloid (${norm})`);
          }
          // Interior triangles (alpha=1 on all 3 verts) must have short hyperbolic edges (no giant chords!)
          if (d[i * 8 + 7] > 0.5 && d[(i + 1) * 8 + 7] > 0.5 && d[(i + 2) * 8 + 7] > 0.5) {
            maxHypEdge = Math.max(maxHypEdge, hypDist(v0, v1), hypDist(v1, v2), hypDist(v2, v0));
          }
        }
        assert.ok(maxHypEdge < 0.42, `off L1=${L1} tw=${tw} ${key}: maxHypEdge=${maxHypEdge.toFixed(3)} < 0.42`);
      }
    }
  }

  // Closed hyperbolic pebbles (e.g. 237) also keep bounded hyperbolic triangle edge lengths
  const m237 = makeModel('237');
  const pr237 = printOf(m237, scene(m237, 3.6).starts, 'pebbles');
  for (let f = 0; f < pr237.length; f++) {
    const body = pr237[f][0];
    const mesh = buildHypFillMeshData(body);
    assert.ok(mesh.vertCount > 0);
    let maxHypEdge = 0;
    const d = mesh.data;
    for (let i = 0; i < mesh.vertCount; i += 3) {
      if (d[i * 8 + 7] > 0.5 && d[(i + 1) * 8 + 7] > 0.5 && d[(i + 2) * 8 + 7] > 0.5) {
        const v0 = [d[i * 8], d[i * 8 + 1], d[i * 8 + 2]];
        const v1 = [d[(i + 1) * 8], d[(i + 1) * 8 + 1], d[(i + 1) * 8 + 2]];
        const v2 = [d[(i + 2) * 8], d[(i + 2) * 8 + 1], d[(i + 2) * 8 + 2]];
        maxHypEdge = Math.max(maxHypEdge, hypDist(v0, v1), hypDist(v1, v2), hypDist(v2, v0));
      }
    }
    assert.ok(maxHypEdge < 0.40, `237 cone ${f}: maxHypEdge=${maxHypEdge.toFixed(3)} < 0.40`);
  }
});
