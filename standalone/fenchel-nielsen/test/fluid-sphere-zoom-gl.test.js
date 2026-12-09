// fluid-sphere-zoom-gl.test.js — unit & mock-WebGL2 tests for conformal stereographic spherical zoom solver.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { buildFluidDomain } from '../src/fluid-domain.js';
import { flag, setFlags, resetFlags } from '../src/flags.js';
import {
  SPHERE_ZOOM_SHADERS,
  SPHERE_ZOOM_SPLAT_SHADERS,
  SPHERE_ZOOM_TAU_S,
  stereoToS2,
  s2ToStereo,
  snapSphereSpan,
  createFluidSphereZoomGL,
} from '../src/fluid-sphere-zoom-gl.js';

function checkBalanced(src, name) {
  let p = 0, b = 0, s = 0;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '(') p++; else if (c === ')') p--;
    else if (c === '{') b++; else if (c === '}') b--;
    else if (c === '[') s++; else if (c === ']') s--;
    assert.ok(p >= 0 && b >= 0 && s >= 0, `${name}: unbalanced delimiter at offset ${i}`);
  }
  assert.equal(p, 0, `${name}: unclosed (`);
  assert.equal(b, 0, `${name}: unclosed {`);
  assert.equal(s, 0, `${name}: unclosed [`);
}

test('SPHERE_ZOOM_SHADERS and splat shaders are valid GLSL ES 3.00 and balanced', () => {
  const entries = [
    ...Object.entries(SPHERE_ZOOM_SHADERS),
    ...Object.entries(SPHERE_ZOOM_SPLAT_SHADERS),
  ].filter(([k]) => k.endsWith('_VS') || k.endsWith('_FS'));
  assert.equal(entries.length, 14);
  for (const [name, src] of entries) {
    assert.ok(src.startsWith('#version 300 es\n'), `${name}: must start with #version 300 es`);
    assert.ok(src.includes('precision highp float;'), `${name}: missing precision highp float`);
    assert.ok(src.includes('precision highp int;'), `${name}: missing precision highp int`);
    assert.ok(/\bvoid\s+main\s*\(\s*\)/.test(src), `${name}: missing void main()`);
    assert.ok(!/\btexture2D\b/.test(src), `${name}: legacy texture2D`);
    assert.ok(!/\bgl_FragColor\b/.test(src), `${name}: legacy gl_FragColor`);
    if (name.endsWith('_FS')) assert.ok(src.includes('out vec4 o;'), `${name}: missing out vec4 o`);
    checkBalanced(src, name);
  }
});

test('stereoToS2 / s2ToStereo round-trip on S^2 and snapSphereSpan quantizes cleanly', () => {
  for (const w of [[0, 0], [0.2, -0.3], [-0.45, 0.35], [0.7, 0.1]]) {
    const p = stereoToS2(w);
    const norm = Math.hypot(p[0], p[1], p[2]);
    assert.ok(Math.abs(norm - 1) < 1e-12);
    const wr = s2ToStereo(p);
    assert.ok(Math.hypot(wr[0] - w[0], wr[1] - w[1]) < 1e-12);
  }
  const h0 = snapSphereSpan(0.24, 0);
  assert.ok(h0 >= 0.24 && h0 <= 0.32);
  assert.equal(snapSphereSpan(h0 * 0.78, h0), h0);
  assert.ok(snapSphereSpan(h0 * 0.45, h0) < h0 * 0.8);
});

function createMockWebGL2({ parallel = false } = {}) {
  let nextId = 1;
  let compileDone = !parallel;
  const events = {
    programsCompiled: 0,
    drawsByTag: new Map(),
    uniformsByTag: new Map(),
    deletedPrograms: 0,
    deletedFbos: 0,
    deletedTextures: 0,
    deletedVaos: 0,
    texSubImageCalls: 0,
  };
  const recordU = (loc, val) => {
    if (!loc || !loc.p || !loc.name) return;
    const tag = loc.p.tag || 'unknown';
    let rec = events.uniformsByTag.get(tag);
    if (!rec) { rec = {}; events.uniformsByTag.set(tag, rec); }
    rec[loc.name] = val;
  };
  const uniformNames = new Map();
  let curProg = null;
  const allShaders = { ...SPHERE_ZOOM_SHADERS, ...SPHERE_ZOOM_SPLAT_SHADERS };
  function tagShader(src) {
    for (const [k, v] of Object.entries(allShaders)) if (v === src) return k;
    return 'unknown';
  }
  const gl = {
    VERTEX_SHADER: 0x8b31, FRAGMENT_SHADER: 0x8b30, COMPILE_STATUS: 0x8b81, LINK_STATUS: 0x8b82,
    ACTIVE_UNIFORMS: 0x8b86, TEXTURE_2D: 0x0de1, TEXTURE_CUBE_MAP: 0x8513, TEXTURE_CUBE_MAP_POSITIVE_X: 0x8515,
    TEXTURE0: 0x84c0, TEXTURE_MIN_FILTER: 0x2801, TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_WRAP_S: 0x2802, TEXTURE_WRAP_T: 0x2803, TEXTURE_WRAP_R: 0x8072,
    LINEAR: 0x2601, NEAREST: 0x2600, CLAMP_TO_EDGE: 0x812f,
    FRAMEBUFFER: 0x8d40, COLOR_ATTACHMENT0: 0x8ce0,
    RGBA16F: 0x881a, RG16F: 0x822f, R16F: 0x822d, RGBA32F: 0x8814, RGBA8: 0x8058,
    RGBA: 0x1908, RG: 0x8227, RED: 0x1903, HALF_FLOAT: 0x140b, FLOAT: 0x1406, UNSIGNED_BYTE: 0x1401,
    COLOR_BUFFER_BIT: 0x4000, SCISSOR_TEST: 0x0c11, BLEND: 0x0be2, DEPTH_TEST: 0x0b71, CULL_FACE: 0x0b44,
    TRIANGLES: 0x0004, ONE: 1, ONE_MINUS_SRC_ALPHA: 0x0303,
    getExtension: (name) => (parallel && name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: 0x91B1 } : null),
    createProgram: () => ({ id: nextId++, uniforms: [], tag: '' }),
    deleteProgram: () => { events.deletedPrograms++; },
    createShader: (type) => ({ id: nextId++, type, src: '' }),
    deleteShader: () => {},
    shaderSource: (s, src) => { s.src = src; },
    compileShader: (s) => {
      const matches = [...s.src.matchAll(/uniform\s+\w+\s+(\w+)(?:\[\d+\])?\s*;/g)];
      s.uniforms = matches.map((m) => m[1]);
    },
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    attachShader: (p, s) => {
      if (s.uniforms) p.uniforms.push(...s.uniforms);
      if (s.type === gl.FRAGMENT_SHADER) p.tag = tagShader(s.src);
    },
    linkProgram: (p) => {
      events.programsCompiled++;
      p.uniforms = [...new Set(p.uniforms)];
      uniformNames.set(p, p.uniforms);
    },
    getProgramParameter: (p, pname) => {
      if (pname === 0x91B1) return compileDone;
      if (pname === gl.LINK_STATUS) return true;
      if (pname === gl.ACTIVE_UNIFORMS) return (uniformNames.get(p) || []).length;
      return 0;
    },
    getProgramInfoLog: () => '',
    getActiveUniform: (p, i) => ({ name: (uniformNames.get(p) || [])[i] }),
    getUniformLocation: (p, name) => ({ p, name }),
    useProgram: (p) => { curProg = p; },
    createVertexArray: () => ({ id: nextId++ }),
    deleteVertexArray: () => { events.deletedVaos++; },
    bindVertexArray: () => {},
    createTexture: () => ({ id: nextId++ }),
    deleteTexture: () => { events.deletedTextures++; },
    bindTexture: () => {},
    activeTexture: () => {},
    texParameteri: () => {},
    texImage2D: () => {},
    texSubImage2D: () => { events.texSubImageCalls++; },
    createFramebuffer: () => ({ id: nextId++ }),
    deleteFramebuffer: () => { events.deletedFbos++; },
    bindFramebuffer: () => {},
    framebufferTexture2D: () => {},
    viewport: () => {},
    clearColor: () => {},
    clear: () => {},
    enable: () => {},
    disable: () => {},
    blendFunc: () => {},
    drawArrays: () => {
      const tag = curProg ? curProg.tag : 'unknown';
      events.drawsByTag.set(tag, (events.drawsByTag.get(tag) || 0) + 1);
    },
    uniform1i: (loc, v) => { recordU(loc, v); }, uniform2i: () => {}, uniform1f: (loc, v) => { recordU(loc, v); },
    uniform2f: () => {}, uniform3f: () => {}, uniform4f: () => {},
    uniform2fv: () => {}, uniform3fv: () => {}, uniform4fv: () => {},
    uniformMatrix3fv: () => {},
  };
  return {
    gl,
    events,
    finishCompile() { compileDone = true; },
  };
}

test('createFluidSphereZoomGL activates on *532 zoom, bakes O(1) fold LUT, ramps C2 detail, splats, and composites', () => {
  resetFlags();
  assert.equal(flag('fluid.sphereZoom'), true);

  const env = createMockWebGL2();
  const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
  const sz = createFluidSphereZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt, isPhone: false });
  assert.equal(sz.simRes, 192);
  assert.equal(sz.dyeRes, 1024);
  assert.equal(sz.isReady(), true);
  assert.equal(env.events.programsCompiled, 11);

  const d532 = buildFluidDomain(makeModel(parseSignature('*532')));
  const cubeTex = { tex: { id: 888 } };

  // Inactive at 1x with low parentPpt
  assert.equal(sz.syncWindow(d532, { zoom: 1.0, parentPpt: 1.1, parentDyeTex: cubeTex }), false);
  assert.equal(sz.isActive(), false);

  // Active at 4x
  assert.equal(sz.syncWindow(d532, { wantHalfR: 0.24, zoom: 4.0, parentPpt: 4.5, parentDyeTex: cubeTex, dt: 0 }), true);
  assert.equal(sz.isActive(), true);
  assert.equal(sz.blendWeight(), 0);
  assert.equal(env.events.texSubImageCalls, 1, 'uploads 128-entry group tex once');
  assert.equal(env.events.drawsByTag.get('SPHERE_ZOOM_BAKE_FOLD_FS'), 1);
  assert.equal(env.events.drawsByTag.get('SPHERE_ZOOM_SHIFT_INIT_FS'), 2);

  // Ramp blendAlpha & detailWeight (safeDt clamps single frame to 0.1s)
  sz.syncWindow(d532, { wantHalfR: 0.24, zoom: 4.0, parentPpt: 4.5, parentDyeTex: cubeTex, dt: 0.1 });
  sz.syncWindow(d532, { wantHalfR: 0.24, zoom: 4.0, parentPpt: 4.5, parentDyeTex: cubeTex, dt: 0.1 });
  assert.ok(sz.blendWeight() > 0.4 && sz.detailWeight() > 0.2);

  // Splat injection & step
  assert.equal(sz.applySplatBatch([
    { kind: 'S', splats: [{ p: [0, 0, 1], v: [1, 0, 0] }], color: [0.2, 0.9, 0.8], radius: 0.04, alphaGain: 1.2 },
  ]), true);
  assert.equal(sz.step({ dt: 1 / 60, parentDyeTex: cubeTex }), true);
  assert.equal(sz.composite({ wPx: 1280, hPx: 800, W: 1280, H: 800, cx: 640, cy: 400, Rpx: 1504, zoom: 4 }), true);

  const ppt = sz.effectivePpt(1504, 1);
  assert.ok(ppt > 0 && ppt < 1.5, `sharp spherical effectivePpt=${ppt}`);

  // Flag off disables
  setFlags({ 'fluid.sphereZoom': false });
  assert.equal(sz.syncWindow(d532, { zoom: 4.0, parentPpt: 4.5 }), false);
  assert.equal(sz.isActive(), false);

  sz.dispose();
  assert.equal(env.events.deletedPrograms, 13);
  resetFlags();
});

test('createFluidSphereZoomGL supports staggered rest warmup and mobile phone grid', () => {
  const env = createMockWebGL2({ parallel: true });
  const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
  const sz = createFluidSphereZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt, isPhone: true, staggered: true });
  assert.equal(sz.simRes, 128);
  assert.equal(sz.dyeRes, 512);
  assert.equal(sz.isReady(), false);
  assert.equal(env.events.programsCompiled, 0);

  // Staggered warmup queues 2 shaders per call
  for (let i = 0; i < 6; i++) sz.warmStep(2);
  assert.equal(env.events.programsCompiled, 11);
  assert.equal(sz.isReady(), false);

  env.finishCompile();
  for (let i = 0; i < 5; i++) sz.warmStep(2);
  assert.equal(sz.isReady(), true);
  sz.dispose();
});

test('createFluidSphereZoomGL enforces 1.48/1.24 hysteresis, 0.35s dwell guard, and smooth fadeout without pops', () => {
  resetFlags();
  const env = createMockWebGL2();
  const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
  const sz = createFluidSphereZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt, isPhone: false, dyeRes: 2048 });
  assert.equal(sz.dyeRes, 2048, 'desktop_high override supports 2048 nested dyeRes');
  const d222 = buildFluidDomain(makeModel(parseSignature('222')));
  const cubeTex = { tex: { id: 901 } };

  // Hysteresis enter threshold: 1.44 < 1.48 stays inactive when parentPpt < 1.85
  assert.equal(sz.syncWindow(d222, { wantHalfR: 0.72, zoom: 1.44, parentPpt: 1.54, parentDyeTex: cubeTex, dt: 1 / 60 }), false);
  assert.equal(sz.isActive(), false);

  // Crossing enter threshold activates cleanly
  assert.equal(sz.syncWindow(d222, { wantHalfR: 0.65, zoom: 1.55, parentPpt: 1.90, parentDyeTex: cubeTex, dt: 1 / 60 }), true);
  assert.equal(sz.isActive(), true);
  assert.equal(sz.didTransition()?.kind, 'init');

  // Ramp up inside dwell window, then jitter zoom between 1.30 and 1.50 -> must NOT drop or thrash
  let transitions = 0;
  for (let i = 0; i < 12; i++) {
    const z = i % 2 === 0 ? 1.32 : 1.52;
    assert.equal(sz.syncWindow(d222, { wantHalfR: 0.68, zoom: z, parentPpt: 1.35, parentDyeTex: cubeTex, dt: 1 / 60 }), true);
    if (sz.didTransition()) transitions++;
    sz.step({ dt: 1 / 60, parentDyeTex: cubeTex });
  }
  assert.equal(transitions, 0, 'hysteresis + dwell prevent child-drop/child-init thrashing on boundary jitter');
  assert.equal(sz.isActive(), true);
  assert.ok(sz.blendWeight() > 0.3);

  // Even during zoom-out below exit threshold, min dwell (0.35s) holds active briefly then fades smoothly without abrupt pop
  for (let i = 0; i < 6; i++) {
    assert.equal(sz.syncWindow(d222, { wantHalfR: 1.0, zoom: 1.05, parentPpt: 0.9, parentDyeTex: cubeTex, dt: 1 / 60 }), true);
    sz.step({ dt: 1 / 60, parentDyeTex: cubeTex });
  }
  assert.equal(sz.isActive(), true, 'dwell + smooth fadeout prevents immediate frame-1 drop');

  let sawAbrupt = false;
  let fadeSteps = 0;
  for (let i = 0; i < 240 && sz.isActive(); i++) {
    sz.syncWindow(d222, { wantHalfR: 1.0, zoom: 1.0, parentPpt: 0.9, parentDyeTex: cubeTex, dt: 1 / 60 });
    const tr = sz.didTransition();
    if (tr && tr.abrupt) sawAbrupt = true;
    sz.step({ dt: 1 / 60, parentDyeTex: cubeTex });
    fadeSteps++;
  }
  assert.equal(sz.isActive(), false, 'fades out to inactive cleanly');
  assert.equal(sz.blendWeight(), 0, 'blendWeight settles cleanly at 0');
  assert.ok(fadeSteps > 30, `smooth fadeout spans ${fadeSteps} frames rather than snapping off`);
  assert.equal(sawAbrupt, false, 'smooth crossfade never marks transition abrupt');

  // Verify activePlay composite preserves child opacity under nTaps=8, whereas idle gesture fades it down
  const szPlay = createFluidSphereZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
  for (let i = 0; i < 40; i++) {
    szPlay.syncWindow(d222, { wantHalfR: 0.4, zoom: 3.21, parentPpt: 3.5, parentDyeTex: cubeTex, dt: 1 / 60 });
    szPlay.step({ dt: 1 / 60, parentDyeTex: cubeTex });
  }
  assert.ok(szPlay.blendWeight() > 0.9);
  szPlay.composite({ W: 900, H: 900, zoom: 3.21, nTaps: 8, motionAlpha: 0.4, activePlay: true });
  const wPlay = szPlay.effectiveBlendWeight();
  assert.ok(wPlay > 0.9, `activePlay nTaps=8 preserves effectiveBlendWeight (${wPlay})`);
  szPlay.composite({ W: 900, H: 900, zoom: 3.21, nTaps: 8, motionAlpha: 0.4, activePlay: false });
  const wIdle = szPlay.effectiveBlendWeight();
  assert.ok(wIdle < 0.1, `non-Play nTaps=8 fades child weight (${wIdle})`);
  szPlay.dispose();

  sz.dispose();
  resetFlags();
});

test('createFluidSphereZoomGL unifies Jets turbulence/viscosity and projects parentVelTex', () => {
  resetFlags();
  const env = createMockWebGL2();
  const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
  const sz = createFluidSphereZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
  const d432 = buildFluidDomain(makeModel(parseSignature('*432')));
  const dyeCube = { tex: { id: 101 } };
  const velCube = { tex: { id: 102 } };

  sz.setTuning({ velFade: 0.992, curl: 6, viscosity: 0.5 });
  assert.equal(sz.syncWindow(d432, { wantHalfR: 0.25, zoom: 3.5, parentPpt: 3.2, parentVelTex: velCube, parentDyeTex: dyeCube, dt: 0.1 }), true);
  sz.syncWindow(d432, { wantHalfR: 0.25, zoom: 3.5, parentPpt: 3.2, parentVelTex: velCube, parentDyeTex: dyeCube, dt: 0.2 });

  const shiftU = env.events.uniformsByTag.get('SPHERE_ZOOM_SHIFT_INIT_FS');
  assert.equal(shiftU.uHasParentVel, 1);
  assert.equal(shiftU.uCascadeAmp, 0);

  sz.step({ dt: 1 / 60, velFade: 0.992, curlStrength: 6, viscosity: 0.5, parentDyeTex: dyeCube });
  const vortMid = env.events.uniformsByTag.get('SPHERE_ZOOM_VORTICITY_CASCADE_FS');
  assert.equal(vortMid.uCascadeAmp, 0);
  assert.ok(vortMid.uCurlStrength > 0 && vortMid.uCurlStrength <= 6.0001);
  const smoothMid = vortMid.uVelSmooth;

  sz.step({ dt: 1 / 60, velFade: 0.992, curlStrength: 6, viscosity: 1.0, parentDyeTex: dyeCube });
  const vortHigh = env.events.uniformsByTag.get('SPHERE_ZOOM_VORTICITY_CASCADE_FS');
  assert.equal(vortHigh.uCascadeAmp, 0);
  assert.ok(vortHigh.uVelSmooth > smoothMid);

  sz.dispose();
  resetFlags();
});

// His note of Tue 8 Dec 2026: "when I uncheck the checkbox it uses a single scale, and when I zoom in, instead of
// adding more turbulence, I just get nice flowing lines" (fluid-quality.js, ONE_SCALE).
test('one scale: with multiscale off the sphere\'s window takes the parent\'s flow at every step and runs none of its own', async () => {
  const { ONE_SCALE } = await import('../src/fluid-quality.js');
  resetFlags();
  const env = createMockWebGL2();
  const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
  const sz = createFluidSphereZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
  const d432 = buildFluidDomain(makeModel(parseSignature('*432')));
  const dyeCube = { tex: { id: 101 } }, velCube = { tex: { id: 102 } };
  const FLOW = ['SPHERE_ZOOM_CURL_FS', 'SPHERE_ZOOM_VORTICITY_CASCADE_FS', 'SPHERE_ZOOM_DIV_FS', 'SPHERE_ZOOM_PRESSURE_FS', 'SPHERE_ZOOM_GRAD_SUB_FS', 'SPHERE_ZOOM_ADVECT_VEL_FS'];
  const draws = () => Object.fromEntries(env.events.drawsByTag);
  const since = (a, b, tag) => (b[tag] || 0) - (a[tag] || 0);
  const args = { dt: 1 / 60, velFade: 0.992, curlStrength: 6, viscosity: 0.5, parentDyeTex: dyeCube, parentVelTex: velCube, parentSimRes: 208 };

  assert.equal(sz.isMultiscale(), true, 'a window makes eddies of its own until it is told not to');
  sz.setTuning({ velFade: 0.992, curl: 6, viscosity: 0.5 });
  assert.equal(sz.syncWindow(d432, { wantHalfR: 0.25, zoom: 3.5, parentPpt: 3.2, parentVelTex: velCube, parentDyeTex: dyeCube, dt: 0.1 }), true);
  sz.syncWindow(d432, { wantHalfR: 0.25, zoom: 3.5, parentPpt: 3.2, parentVelTex: velCube, parentDyeTex: dyeCube, dt: 0.2 });

  let a = draws();
  assert.equal(sz.step(args), true);
  let b = draws();
  for (const tag of FLOW) assert.ok(since(a, b, tag) >= 1, `multiscale runs ${tag}`);
  assert.equal(since(a, b, 'SPHERE_ZOOM_SHIFT_INIT_FS'), 0, 'and reads nothing afresh from the parent');
  assert.equal(env.events.uniformsByTag.get('SPHERE_ZOOM_MACCORMACK_DYE_FS').uAnchorRate, 2.6);

  sz.setTuning({ multiscale: false });
  assert.equal(sz.isMultiscale(), false);
  for (let i = 0; i < 40; i++) sz.step(args);                               // (past the first half second, in which any window is held hard to the parent)
  a = draws();
  assert.equal(sz.step(args), true);
  b = draws();
  for (const tag of FLOW) assert.equal(since(a, b, tag), 0, `one scale does not run ${tag}`);
  assert.equal(since(a, b, 'SPHERE_ZOOM_SHIFT_INIT_FS'), 1, 'the flow is read from the parent once a step');
  const init = env.events.uniformsByTag.get('SPHERE_ZOOM_SHIFT_INIT_FS');
  assert.equal(init.uIsVel, 1);
  assert.equal(init.uForceInit, 1);
  assert.equal(init.uHasParentVel, 1);
  assert.equal(init.uCascadeAmp, 0);
  assert.ok(Math.abs(init.uVelBox - (2 * ONE_SCALE.velBox) / 208) < 1e-12, `the mean over one cell of a cube's face 208 across (uVelBox ${init.uVelBox})`);
  const mc = env.events.uniformsByTag.get('SPHERE_ZOOM_MACCORMACK_DYE_FS');
  assert.equal(mc.uAnchorRate, ONE_SCALE.anchorRate);
  assert.ok(Math.abs(mc.uDyeLock - ONE_SCALE.anchorRate / 60) < 1e-9, `drawn to the parent's at ${ONE_SCALE.anchorRate} a second, no harder (${mc.uDyeLock})`);

  // with no flow of the parent's to read (a caller that hands none), the window's own goes on: nothing stops dead
  a = draws();
  sz.step({ ...args, parentVelTex: null });
  b = draws();
  assert.ok(since(a, b, 'SPHERE_ZOOM_ADVECT_VEL_FS') >= 1, 'without the parent\'s flow the window keeps its own');

  sz.setTuning({ multiscale: true });
  a = draws();
  sz.step(args);
  b = draws();
  for (const tag of FLOW) assert.ok(since(a, b, tag) >= 1, `multiscale again runs ${tag}`);
  assert.equal(env.events.uniformsByTag.get('SPHERE_ZOOM_MACCORMACK_DYE_FS').uAnchorRate, 2.6);
  sz.dispose();
  resetFlags();
});

test('sphereZoomGL pole-drift deadband and fast-drag suppression skip redundant reprojection and step passes', () => {
  resetFlags();
  const env = createMockWebGL2();
  const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
  const sz = createFluidSphereZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
  const d532 = buildFluidDomain(makeModel(parseSignature('532')));
  const dyeCube = { tex: { id: 101 } }, velCube = { tex: { id: 102 } };

  const rotZ = (a) => {
    const c = Math.cos(a), s = Math.sin(a);
    return [c, -s, 0, s, c, 0, 0, 0, 1];
  };
  const rotY = (a) => {
    const c = Math.cos(a), s = Math.sin(a);
    return [c, 0, s, 0, 1, 0, -s, 0, c];
  };

  // Cold init seeds vel+dye once (2 shift-init draws)
  sz.syncWindow(d532, { B: rotZ(0), wantHalfR: 0.24, zoom: 4.0, parentPpt: 4.5, parentVelTex: velCube, parentDyeTex: dyeCube, dt: 0.1 });
  assert.equal(env.events.drawsByTag.get('SPHERE_ZOOM_SHIFT_INIT_FS'), 2);

  // Small pole drift (0.02 rad < 0.15 * 0.25 = 0.0375) AND arbitrary in-plane twist keep shift-init draws at 0
  env.events.drawsByTag.set('SPHERE_ZOOM_SHIFT_INIT_FS', 0);
  sz.syncWindow(d532, { B: rotZ(0.45), wantHalfR: 0.24, zoom: 4.0, parentPpt: 4.5, parentVelTex: velCube, parentDyeTex: dyeCube, dt: 1 / 60 });
  sz.syncWindow(d532, { B: rotY(0.02), wantHalfR: 0.24, zoom: 4.0, parentPpt: 4.5, parentVelTex: velCube, parentDyeTex: dyeCube, dt: 1 / 60 });
  assert.equal(env.events.drawsByTag.get('SPHERE_ZOOM_SHIFT_INIT_FS'), 0, 'twist and sub-deadband pole drift skip SPHERE_ZOOM_SHIFT_INIT_FS');

  // Larger pole drift (> 0.15 * 0.25) reprojects cleanly when not suppressed
  sz.syncWindow(d532, { B: rotY(0.06), wantHalfR: 0.24, zoom: 4.0, parentPpt: 4.5, parentVelTex: velCube, parentDyeTex: dyeCube, dt: 1 / 60 });
  assert.equal(env.events.drawsByTag.get('SPHERE_ZOOM_SHIFT_INIT_FS'), 2, 'super-deadband pole drift reprojects');

  // Fast drag suppression skips shift-init and GPU PDE step, then re-syncs cleanly when drag settles
  env.events.drawsByTag.clear();
  sz.syncWindow(d532, { B: rotY(0.25), wantHalfR: 0.24, zoom: 4.0, parentPpt: 4.5, parentVelTex: velCube, parentDyeTex: dyeCube, dt: 1 / 60, suppress: true });
  assert.equal(sz.isSuppressed(), true);
  assert.equal(env.events.drawsByTag.get('SPHERE_ZOOM_SHIFT_INIT_FS') || 0, 0, 'suppressed drag skips reprojection');
  assert.equal(sz.step({ dt: 1 / 60, parentDyeTex: dyeCube, parentVelTex: velCube }), false, 'suppressed drag skips sphereZoomGL.step');
  assert.equal(env.events.drawsByTag.get('SPHERE_ZOOM_PRESSURE_FS') || 0, 0, 'suppressed step runs 0 pressure passes');

  // Settle: suppress=false clears suppression and reprojects child window to settled basis
  sz.syncWindow(d532, { B: rotY(0.25), wantHalfR: 0.24, zoom: 4.0, parentPpt: 4.5, parentVelTex: velCube, parentDyeTex: dyeCube, dt: 1 / 60, suppress: false });
  assert.equal(sz.isSuppressed(), false);
  assert.equal(env.events.drawsByTag.get('SPHERE_ZOOM_SHIFT_INIT_FS'), 2, 'settling re-syncs suppressed child window');
  assert.equal(sz.step({ dt: 1 / 60, parentDyeTex: dyeCube, parentVelTex: velCube }), true);
  sz.dispose();
  resetFlags();
});
