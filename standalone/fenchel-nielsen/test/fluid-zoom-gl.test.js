// fluid-zoom-gl.test.js — unit & mock-WebGL2 tests for the nested multi-scale Euclidean wallpaper zoom solver.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { buildFluidDomain } from '../src/fluid-domain.js';
import { createFluidGL, FLUID_SHADERS } from '../src/fluid-gl.js';
import { ZOOM_SHADERS, snapZoomWindow, createFluidZoomGL } from '../src/fluid-zoom-gl.js';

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

test('ZOOM_SHADERS are valid GLSL ES 3.00 with balanced delimiters and zero WebGL1 tokens', () => {
  const entries = Object.entries(ZOOM_SHADERS).filter(([k]) => k.endsWith('_VS') || k.endsWith('_FS'));
  assert.equal(entries.length, 10);
  for (const [name, src] of entries) {
    assert.ok(src.startsWith('#version 300 es\n'), `${name}: must start with #version 300 es`);
    assert.ok(src.includes('precision highp float;'), `${name}: missing precision highp float`);
    assert.ok(src.includes('precision highp int;'), `${name}: missing precision highp int`);
    assert.ok(/\bvoid\s+main\s*\(\s*\)/.test(src), `${name}: missing void main()`);
    assert.ok(!/\btexture2D\b/.test(src), `${name}: legacy texture2D`);
    assert.ok(!/\bgl_FragColor\b/.test(src), `${name}: legacy gl_FragColor`);
    assert.ok(!/\bvarying\b/.test(src), `${name}: legacy varying`);
    assert.ok(!/\battribute\b/.test(src), `${name}: legacy attribute`);
    if (name.endsWith('_FS')) assert.ok(src.includes('out vec4 o;'), `${name}: missing out vec4 o`);
    checkBalanced(src, name);
  }
  assert.ok(FLUID_SHADERS.DISPLAY_E_FS.includes('uniform sampler2D uChildDye;'));
  assert.ok(FLUID_SHADERS.DISPLAY_E_FS.includes('uniform vec4 uChildRect;'));
});

test('snapZoomWindow quantizes span with hysteresis and produces exact integer texel pan shifts', () => {
  const simRes = 256;
  const w0 = snapZoomWindow(0.3, -0.2, 1.65, simRes, 0);
  assert.ok(w0.span >= 1.65 && w0.span <= 2.1, `snapped span ${w0.span} hugs wantSpan=1.65`);
  // Small zoom jitter within hysteresis band preserves exact span (zero octave thrashing)
  const wJitter = snapZoomWindow(0.3, -0.2, w0.span * 0.80, simRes, w0.span);
  assert.equal(wJitter.span, w0.span);
  // Panning shifts origin by exact integer multiples of simDx
  const wPan = snapZoomWindow(0.3 + 7.2 * w0.simDx, -0.2 - 3.8 * w0.simDx, w0.span * 0.82, simRes, w0.span);
  assert.equal(wPan.span, w0.span);
  const dxTex = (wPan.originX - w0.originX) / w0.simDx;
  const dyTex = (wPan.originY - w0.originY) / w0.simDx;
  assert.ok(Math.abs(dxTex - Math.round(dxTex)) < 1e-9, `exact integer X shift, got ${dxTex}`);
  assert.ok(Math.abs(dyTex - Math.round(dyTex)) < 1e-9, `exact integer Y shift, got ${dyTex}`);
  // Zooming much closer steps down cleanly to a finer span
  const wDeep = snapZoomWindow(0.3, -0.2, w0.span * 0.50, simRes, w0.span);
  assert.ok(wDeep.span < w0.span * 0.8, `deep zoom steps down span (${wDeep.span} < ${w0.span})`);
});

function createMockWebGL2() {
  let nextId = 1;
  const events = {
    programsCompiled: 0,
    drawsByTag: new Map(),
    deletedPrograms: 0,
    deletedFbos: 0,
    deletedTextures: 0,
  };
  const uniformNames = new Map();
  let curProg = null;
  function tagShader(src) {
    for (const [k, v] of Object.entries(ZOOM_SHADERS)) if (v === src) return k;
    for (const [k, v] of Object.entries(FLUID_SHADERS)) if (v === src) return k;
    return 'unknown';
  }
  const gl = {
    VERTEX_SHADER: 0x8b31, FRAGMENT_SHADER: 0x8b30, COMPILE_STATUS: 0x8b81, LINK_STATUS: 0x8b82,
    ACTIVE_UNIFORMS: 0x8b86, TEXTURE_2D: 0x0de1, TEXTURE0: 0x84c0,
    TEXTURE_MIN_FILTER: 0x2801, TEXTURE_MAG_FILTER: 0x2800, TEXTURE_WRAP_S: 0x2802, TEXTURE_WRAP_T: 0x2803,
    LINEAR: 0x2601, NEAREST: 0x2600, CLAMP_TO_EDGE: 0x812f, REPEAT: 0x2901,
    FRAMEBUFFER: 0x8d40, COLOR_ATTACHMENT0: 0x8ce0, FRAMEBUFFER_COMPLETE: 0x8cd5,
    RGBA16F: 0x881a, RG16F: 0x822f, R16F: 0x822d, RGBA32F: 0x8814, RG32F: 0x8230, RGBA8: 0x8058,
    RGBA: 0x1908, RG: 0x8227, RED: 0x1903, HALF_FLOAT: 0x140b, FLOAT: 0x1406, UNSIGNED_BYTE: 0x1401,
    UNIFORM_BUFFER: 0x8a11, DYNAMIC_DRAW: 0x88e8, COLOR_BUFFER_BIT: 0x4000,
    SCISSOR_TEST: 0x0c11, BLEND: 0x0be2, DEPTH_TEST: 0x0b71, CULL_FACE: 0x0b44,
    TRIANGLES: 0x0004, INVALID_INDEX: 0xffffffff, POINTS: 0x0000, ZERO: 0, ONE: 1, CONSTANT_COLOR: 0x8001,
    getExtension: () => ({}),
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
    getProgramParameter: (p, pname) => (pname === gl.LINK_STATUS ? true : pname === gl.ACTIVE_UNIFORMS ? (uniformNames.get(p) || []).length : 0),
    getProgramInfoLog: () => '',
    getActiveUniform: (p, i) => ({ name: (uniformNames.get(p) || [])[i] }),
    getUniformLocation: (p, name) => ({ p, name }),
    getUniformBlockIndex: () => 0,
    uniformBlockBinding: () => {},
    useProgram: (p) => { curProg = p; },
    createVertexArray: () => ({ id: nextId++ }),
    deleteVertexArray: () => {},
    bindVertexArray: () => {},
    createBuffer: () => ({ id: nextId++ }),
    bindBuffer: () => {},
    bufferData: () => {},
    bufferSubData: () => {},
    bindBufferBase: () => {},
    createTexture: () => ({ id: nextId++ }),
    deleteTexture: () => { events.deletedTextures++; },
    bindTexture: () => {},
    activeTexture: () => {},
    texParameteri: () => {},
    texImage2D: () => {},
    texSubImage2D: () => {},
    createFramebuffer: () => ({ id: nextId++ }),
    deleteFramebuffer: () => { events.deletedFbos++; },
    bindFramebuffer: () => {},
    framebufferTexture2D: () => {},
    checkFramebufferStatus: () => gl.FRAMEBUFFER_COMPLETE,
    viewport: () => {},
    clearColor: () => {},
    clear: () => {},
    enable: () => {},
    disable: () => {},
    blendFunc: () => {},
    blendColor: () => {},
    drawArrays: () => {
      const tag = curProg ? curProg.tag : 'unknown';
      events.drawsByTag.set(tag, (events.drawsByTag.get(tag) || 0) + 1);
    },
    uniform1i: () => {}, uniform2i: () => {}, uniform1f: () => {}, uniform1fv: () => {},
    uniform2f: () => {}, uniform3f: () => {}, uniform4f: () => {},
    uniform2fv: () => {}, uniform3fv: () => {}, uniform4fv: () => {}, uniformMatrix3fv: () => {},
  };
  const listeners = new Map();
  const createdCanvas = {
    className: '', width: 0, height: 0, style: {}, attrs: {},
    setAttribute(k, v) { this.attrs[k] = v; },
    getAttribute(k) { return this.attrs[k]; },
    addEventListener(t, fn) { listeners.set(t, fn); },
    getContext: (k) => (k === 'webgl2' ? gl : null),
  };
  const overlayCanvas = { parentElement: { insertBefore() {} } };
  const prevDoc = globalThis.document;
  globalThis.document = { createElement: () => createdCanvas };
  return {
    gl, overlayCanvas, events, listeners,
    restore() { if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc; },
  };
}

test('createFluidGL lazily activates nested zoom solver on zoomed 3*3 wallpaper and steps cleanly', () => {
  const env = createMockWebGL2();
  try {
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    const d33 = buildFluidDomain(makeModel(parseSignature('3*3')));
    f.setDomain(d33, { preserve: false, burst: false });
    assert.equal(env.events.programsCompiled, 22, '1x wallpaper compiles 0 zoom shaders (remapP precompiled)');
    assert.equal(f.stats().zoomActive, false);

    // 1x render keeps zoom solver inactive and uncompiled
    const idVi = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    assert.equal(f.render({ W: 1200, H: 900, dpr: 2, chart: 'disc', zoom: 1, picToDom: { kind: 'E', Vi: idVi }, dark: true }), true);
    assert.equal(env.events.programsCompiled, 22);
    assert.equal(f.stats().zoomActive, false);

    // Zoomed 4.5x render on 3*3 lazily compiles the 9 nested child programs (remapP already precompiled)
    assert.equal(f.render({ W: 1200, H: 900, dpr: 2, chart: 'disc', zoom: 4.5, picToDom: { kind: 'E', Vi: idVi }, dark: true }), true);
    assert.equal(env.events.programsCompiled, 31, 'zoomed wallpaper lazily compiles 9 zoom programs');
    assert.equal(f.stats().zoomActive, true);
    assert.ok(f.stats().zoomSpan > 0 && f.stats().zoomSpan < 2.2, `child span ${f.stats().zoomSpan} tightly frames 4.5x view`);

    // Stepping advances the nested PDE child solver (vorticity cascade + pressure + MacCormack dye)
    env.events.drawsByTag.clear();
    assert.equal(f.step(1 / 60), true);
    assert.equal(env.events.drawsByTag.get('ZOOM_VORTICITY_CASCADE_FS'), 1);
    assert.equal(env.events.drawsByTag.get('ZOOM_PRESSURE_FS'), 8);
    assert.equal(env.events.drawsByTag.get('ZOOM_MACCORMACK_DYE_FS'), 1);

    // Zooming back out to 1x disables the nested child solver cleanly
    assert.equal(f.render({ W: 1200, H: 900, dpr: 2, chart: 'disc', zoom: 1.0, picToDom: { kind: 'E', Vi: idVi }, dark: true }), true);
    assert.equal(f.stats().zoomActive, false);

    // Direct dispose releases all 9 programs and 9 FBOs/textures
    const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
    const zg = createFluidZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
    env.events.deletedPrograms = 0;
    env.events.deletedFbos = 0;
    env.events.deletedTextures = 0;
    zg.dispose();
    assert.equal(env.events.deletedPrograms, 9);
    assert.equal(env.events.deletedFbos, 9);
    assert.equal(env.events.deletedTextures, 9);
  } finally {
    env.restore();
  }
});

test('fluid-zoom-gl defers zoomGL activation while zooming:true and supports non-blocking KHR_parallel_shader_compile', () => {
  const env = createMockWebGL2();
  try {
    let compileDone = false;
    const origGetExt = env.gl.getExtension.bind(env.gl);
    const origGetProgParam = env.gl.getProgramParameter.bind(env.gl);
    env.gl.getExtension = (name) => {
      if (name === 'KHR_parallel_shader_compile') return { COMPLETION_STATUS_KHR: 0x91B1 };
      return origGetExt(name);
    };
    env.gl.getProgramParameter = (prog, pname) => {
      if (pname === 0x91B1) return compileDone;
      return origGetProgParam(prog, pname);
    };

    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    const d33 = buildFluidDomain(makeModel(parseSignature('3*3')));
    f.setDomain(d33, { preserve: false, burst: false });
    const idVi = [1, 0, 0, 0, 1, 0, 0, 0, 1];

    // Active pinch-zoom kicks off background compile via KHR_parallel_shader_compile while holding DYE_RES & zoomActive steady
    assert.equal(f.render({ W: 1200, H: 900, dpr: 2, chart: 'disc', zoom: 4.5, zooming: true, picToDom: { kind: 'E', Vi: idVi }, dark: true }), true);
    assert.equal(f.stats().dyeRes, 512, 'zooming: true holds dyeRes steady during pinch');
    assert.equal(f.stats().zoomActive, false, 'zooming: true defers zoomGL activation');

    // Settle frame while shaders are still compiling in background: remains non-blocking and inactive
    assert.equal(f.render({ W: 1200, H: 900, dpr: 2, chart: 'disc', zoom: 4.5, zooming: false, picToDom: { kind: 'E', Vi: idVi }, dark: true }), true);
    assert.equal(f.stats().dyeRes, 1024, 'settled zoom upgrades dyeRes to 1024');
    assert.equal(f.stats().zoomActive, false, 'still non-blocking while COMPLETION_STATUS_KHR is false');

    // Once background shader compile completes, next frame activates zoomGL cleanly
    compileDone = true;
    assert.equal(f.render({ W: 1200, H: 900, dpr: 2, chart: 'disc', zoom: 4.5, zooming: false, picToDom: { kind: 'E', Vi: idVi }, dark: true }), true);
    assert.equal(f.stats().zoomActive, true, 'zoomGL activates seamlessly once COMPLETION_STATUS_KHR is true');
  } finally {
    env.restore();
  }
});
