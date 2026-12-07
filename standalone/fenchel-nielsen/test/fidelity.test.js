// fidelity.test.js — unit & mock-WebGL2 tests for src/fidelity.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FIDELITY_SHADERS,
  createFidelityTracker,
  fidelityMark,
  fidelityTitle,
} from '../src/fidelity.js';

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

function makeFakePboBytes({ l = 0, hf = 0, c = 0, w = 255 } = {}) {
  const arr = new Uint8Array(64);
  for (let i = 0; i < 16; i++) {
    const off = i * 4;
    arr[off] = l;
    arr[off + 1] = hf;
    arr[off + 2] = c;
    arr[off + 3] = w;
  }
  return arr;
}

function createMockWebGL2() {
  let nextId = 1;
  let boundFbo = null;
  let boundPbo = null;
  let boundProg = null;
  let boundVao = null;
  let activeTex = 0x84c0;
  const boundTex2D = new Map();
  const nextReadQueue = [];
  let syncStatus = 0x911c; // ALREADY_SIGNALED

  const stats = {
    programsCreated: 0,
    programsDeleted: 0,
    fbosCreated: 0,
    fbosDeleted: 0,
    texturesCreated: 0,
    texturesDeleted: 0,
    buffersCreated: 0,
    buffersDeleted: 0,
    syncsCreated: 0,
    syncsDeleted: 0,
    vaosCreated: 0,
    vaosDeleted: 0,
    draws: 0,
    readPixelsCalls: [],
    waitCalls: [],
    reduceUniforms: [],
  };

  const gl = {
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    TEXTURE_2D: 0x0de1,
    TEXTURE0: 0x84c0,
    TEXTURE1: 0x84c1,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    LINEAR: 0x2601,
    CLAMP_TO_EDGE: 0x812f,
    FRAMEBUFFER: 0x8d40,
    COLOR_ATTACHMENT0: 0x8ce0,
    FRAMEBUFFER_COMPLETE: 0x8cd5,
    RGBA8: 0x8058,
    RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401,
    PIXEL_PACK_BUFFER: 0x88eb,
    PIXEL_PACK_BUFFER_BINDING: 0x88ed,
    STREAM_READ: 0x88e1,
    SYNC_GPU_COMMANDS_COMPLETE: 0x9117,
    ALREADY_SIGNALED: 0x911a,
    TIMEOUT_EXPIRED: 0x911b,
    CONDITION_SATISFIED: 0x911c,
    WAIT_FAILED: 0x911d,
    CURRENT_PROGRAM: 0x8b8d,
    FRAMEBUFFER_BINDING: 0x8ca6,
    VERTEX_ARRAY_BINDING: 0x85b5,
    TEXTURE_BINDING_2D: 0x8069,
    VIEWPORT: 0x0ba2,
    ACTIVE_TEXTURE: 0x84e0,
    SCISSOR_TEST: 0x0c11,
    BLEND: 0x0be2,
    DEPTH_TEST: 0x0b71,
    CULL_FACE: 0x0b44,
    TRIANGLES: 0x0004,

    isContextLost: () => false,
    createVertexArray: () => { stats.vaosCreated++; return { id: nextId++ }; },
    deleteVertexArray: () => { stats.vaosDeleted++; },
    bindVertexArray: (v) => { boundVao = v; },
    createShader: (type) => ({ id: nextId++, type, src: '' }),
    deleteShader: () => {},
    shaderSource: (s, src) => { s.src = src; },
    compileShader: () => {},
    getShaderParameter: () => true,
    createProgram: () => { stats.programsCreated++; return { id: nextId++, isReduce: false }; },
    deleteProgram: () => { stats.programsDeleted++; },
    attachShader: (p, s) => { if (s.src.includes('uZoomRatio')) p.isReduce = true; },
    linkProgram: () => {},
    getProgramParameter: () => true,
    getUniformLocation: (p, name) => ({ prog: p, name }),
    useProgram: (p) => { boundProg = p; },
    uniform1i: () => {},
    uniform1f: (loc, v) => {
      if (loc && loc.prog && loc.prog.isReduce && loc.name === 'uZoomRatio') {
        const last = stats.reduceUniforms[stats.reduceUniforms.length - 1];
        if (last) last.zoomRatio = v;
      }
    },
    uniform2f: (loc, x, y) => {
      if (loc && loc.prog && loc.prog.isReduce && loc.name === 'uShiftUv') {
        stats.reduceUniforms.push({ shiftUv: [x, y], zoomRatio: 1 });
      }
    },
    createTexture: () => { stats.texturesCreated++; return { id: nextId++ }; },
    deleteTexture: () => { stats.texturesDeleted++; },
    bindTexture: (_t, tex) => { boundTex2D.set(activeTex, tex); },
    activeTexture: (u) => { activeTex = u; },
    texParameteri: () => {},
    texImage2D: () => {},
    createFramebuffer: () => { stats.fbosCreated++; return { id: nextId++ }; },
    deleteFramebuffer: () => { stats.fbosDeleted++; },
    bindFramebuffer: (_t, f) => { boundFbo = f; },
    framebufferTexture2D: () => {},
    checkFramebufferStatus: () => 0x8cd5,
    createBuffer: () => { stats.buffersCreated++; return { id: nextId++, data: new Uint8Array(64) }; },
    deleteBuffer: () => { stats.buffersDeleted++; },
    bindBuffer: (_t, b) => { boundPbo = b; },
    bufferData: (_t, size) => {
      if (boundPbo) boundPbo.data = new Uint8Array(size);
    },
    viewport: () => {},
    isEnabled: () => false,
    enable: () => {},
    disable: () => {},
    drawArrays: () => { stats.draws++; },
    readPixels: (x, y, w, h, fmt, type, dst) => {
      stats.readPixelsCalls.push({ x, y, w, h, pboBound: !!boundPbo, dstType: typeof dst });
      assert.ok(boundPbo, 'readPixels MUST have PIXEL_PACK_BUFFER bound (no sync readback)');
      assert.equal(typeof dst, 'number', 'readPixels MUST pass byte offset, never a TypedArray');
      const payload = nextReadQueue.length ? nextReadQueue.shift() : makeFakePboBytes();
      boundPbo.data.set(payload.subarray(0, 64), 0);
    },
    fenceSync: () => { stats.syncsCreated++; return { id: nextId++ }; },
    deleteSync: () => { stats.syncsDeleted++; },
    clientWaitSync: (_sync, flags, timeout) => {
      stats.waitCalls.push({ flags, timeout });
      assert.equal(timeout, 0, 'clientWaitSync timeout MUST be 0 (never blocking)');
      return syncStatus;
    },
    getBufferSubData: (_target, offset, out) => {
      assert.ok(boundPbo, 'getBufferSubData requires bound PIXEL_PACK_BUFFER');
      out.set(boundPbo.data.subarray(offset, offset + out.byteLength));
    },
    getParameter: (p) => {
      if (p === 0x8ca6) return boundFbo;
      if (p === 0x88ed) return boundPbo;
      if (p === 0x8b8d) return boundProg;
      if (p === 0x85b5) return boundVao;
      if (p === 0x84e0) return activeTex;
      if (p === 0x8069) return boundTex2D.get(activeTex) || null;
      if (p === 0x0ba2) return new Int32Array([0, 0, 800, 600]);
      return null;
    },
    pushPboPayload(bytes) { nextReadQueue.push(bytes); },
    setSyncStatus(s) { syncStatus = s; },
    stats,
  };
  return gl;
}

test('FIDELITY_SHADERS are valid GLSL ES 3.00 with balanced delimiters and no WebGL1 tokens', () => {
  const entries = Object.entries(FIDELITY_SHADERS);
  assert.equal(entries.length, 3);
  for (const [name, src] of entries) {
    assert.ok(src.startsWith('#version 300 es\n'), `${name}: must start with #version 300 es`);
    assert.ok(src.includes('precision highp float;'), `${name}: missing precision highp float`);
    assert.ok(/\bvoid\s+main\s*\(\s*\)/.test(src), `${name}: missing void main()`);
    assert.ok(!/\btexture2D\b/.test(src), `${name}: legacy texture2D`);
    assert.ok(!/\bgl_FragColor\b/.test(src), `${name}: legacy gl_FragColor`);
    assert.ok(!/\bvarying\b/.test(src), `${name}: legacy varying`);
    assert.ok(!/\battribute\b/.test(src), `${name}: legacy attribute`);
    if (name.endsWith('_FS')) assert.ok(src.includes('out vec4 o;'), `${name}: missing out vec4 o`);
    checkBalanced(src, name);
  }
});

test('sampleMetrics tracks EMA, worstPpt, sharpness grades, 0.15 hysteresis, and null/vector reset', () => {
  const t = createFidelityTracker();

  // First valid sample grades directly against base thresholds
  t.sampleMetrics({ ppt: 1.5, source: 'fluid', simRes: 256, dyeRes: 512 });
  let st = t.get();
  assert.equal(st.grade, 'sharp');
  assert.equal(st.ppt, 1.5);
  assert.equal(st.pptEma, 1.5);
  assert.equal(st.worstPpt, 1.5);
  assert.equal(st.simRes, 256);
  assert.equal(st.dyeRes, 512);

  // Hysteresis 0.15 around 1.65: 1.72 stays 'sharp' (<= 1.80)
  t.sampleMetrics({ ppt: 1.72 });
  st = t.get();
  assert.equal(st.grade, 'sharp');
  assert.ok(st.pptEma > 1.5 && st.pptEma < 1.72);
  assert.equal(st.worstPpt, 1.72);

  // Crosses 1.65 + 0.15 = 1.80 -> 'soft'
  t.sampleMetrics({ ppt: 1.85 });
  assert.equal(t.get().grade, 'soft');

  // Hysteresis 0.15 downward: 1.60 stays 'soft' (> 1.50)
  t.sampleMetrics({ ppt: 1.60 });
  assert.equal(t.get().grade, 'soft');

  // Drops below 1.65 - 0.15 = 1.50 -> back to 'sharp'
  t.sampleMetrics({ ppt: 1.48 });
  assert.equal(t.get().grade, 'sharp');

  // Jump into 'soft' then test 2.60 boundary hysteresis
  t.sampleMetrics({ ppt: 2.20 });
  assert.equal(t.get().grade, 'soft');
  t.sampleMetrics({ ppt: 2.70 }); // <= 2.75 stays 'soft'
  assert.equal(t.get().grade, 'soft');
  t.sampleMetrics({ ppt: 2.80 }); // > 2.75 -> 'blurry'
  assert.equal(t.get().grade, 'blurry');
  assert.equal(t.get().worstPpt, 2.80);

  t.sampleMetrics({ ppt: 2.50 }); // > 2.45 stays 'blurry'
  assert.equal(t.get().grade, 'blurry');
  t.sampleMetrics({ ppt: 2.40 }); // <= 2.45 -> 'soft'
  assert.equal(t.get().grade, 'soft');

  // Vector / chain / atlas modes (ppt == null or <= 0) keep grade at 'sharp'
  t.sampleMetrics({ ppt: 3.1 });
  assert.equal(t.get().grade, 'blurry');
  t.sampleMetrics({ ppt: null, source: 'chain' });
  assert.equal(t.get().grade, 'sharp');
  assert.equal(t.get().ppt, null);
  t.sampleMetrics({ ppt: 0, source: 'atlas' });
  assert.equal(t.get().grade, 'sharp');

  // Honest worstPpt: blurry UHP top overrides crisp center ppt
  t.sampleMetrics({ ppt: 0.35, worstPpt: 2.95, source: 'fluid-h' });
  assert.equal(t.get().grade, 'blurry');
  assert.ok(t.get().worstPpt >= 2.95);
});

test('attachGL handles missing WebGL2 / PBO gracefully and disposes cleanly', () => {
  const t = createFidelityTracker();
  assert.equal(t.attachGL(null, null), false);
  assert.equal(t.get().gpuReady, false);

  assert.equal(t.attachGL({ createProgram: () => ({}) }, null), false);
  assert.equal(t.get().gpuReady, false);

  // Sample frame safely no-ops without GL
  t.sampleFrame({ id: 1 }, 512, 512, {});
  assert.equal(t.get().pops, 0);

  // Full mock GL attaches and disposes all created resources
  const gl = createMockWebGL2();
  const vao = { id: 999 };
  assert.equal(t.attachGL(gl, vao), true);
  assert.equal(t.get().gpuReady, true);
  assert.equal(gl.stats.programsCreated, 2);
  assert.equal(gl.stats.texturesCreated, 3);
  assert.equal(gl.stats.fbosCreated, 3);
  assert.equal(gl.stats.buffersCreated, 2);

  t.dispose();
  assert.equal(t.get().gpuReady, false);
  assert.equal(gl.stats.programsDeleted, 2);
  assert.equal(gl.stats.texturesDeleted, 3);
  assert.equal(gl.stats.fbosDeleted, 3);
  assert.equal(gl.stats.buffersDeleted, 2);
});

test('async PBO pipeline: zero sync readPixels, motion-dampened pop scoring, refractory debounce, and causeHint', () => {
  let now = 1000;
  const t = createFidelityTracker({ nowFn: () => now, ring: 5 });
  const gl = createMockWebGL2();
  t.attachGL(gl, { id: 1 });
  t.sampleMetrics({ ppt: 1.25 });

  const tex = { id: 10 };

  // Frame 1: initializes curr slot (no PBO read yet because prev not valid)
  t.sampleFrame(tex, 512, 512, { speedPx: 0 });
  assert.equal(gl.stats.readPixelsCalls.length, 0);

  // Frame 2: steady frame -> PBO reads 0 delta -> 0 pops
  gl.pushPboPayload(makeFakePboBytes({ l: 0, hf: 0 }));
  now += 16;
  t.sampleFrame(tex, 512, 512, { shiftUv: [0.02, -0.01], zoomRatio: 1.02 });
  assert.equal(gl.stats.readPixelsCalls.length, 1);
  assert.deepEqual(gl.stats.reduceUniforms[0], { shiftUv: [0.02, -0.01], zoomRatio: 1.02 });

  // Frame 3 polls Frame 2 (0 delta -> 0 pops) and submits Frame 3 with a zoom-octave hint and jump payload
  t.noteTransition('zoom-octave');
  gl.pushPboPayload(makeFakePboBytes({ l: 30, hf: 10 })); // dL ≈ 30/255 = 0.1176 -> score ≈ 0.259 > 0.14
  now += 16;
  t.sampleFrame(tex, 512, 512, { speedPx: 0, moving: false });
  assert.equal(t.get().pops, 0);

  // While PBO is TIMEOUT_EXPIRED, polling never stalls and emits nothing
  gl.setSyncStatus(gl.TIMEOUT_EXPIRED);
  now += 16;
  t.sampleFrame(tex, 512, 512, { speedPx: 0 });
  assert.equal(t.get().pops, 0);

  // Once signaled on next frame, pop is recorded with the zoom-octave hint!
  gl.setSyncStatus(gl.CONDITION_SATISFIED);
  gl.pushPboPayload(makeFakePboBytes({ l: 30, hf: 10 })); // another large jump right after
  now += 16;
  t.sampleFrame(tex, 512, 512, { speedPx: 0 });
  let st = t.get();
  assert.equal(st.pops, 1);
  assert.equal(st.events[0].kind, 'zoom-octave');
  assert.equal(st.events[0].ppt, 1.25);
  assert.ok(st.events[0].score > 0.14);

  // Frame submitted within 250ms refractory debounce is suppressed even if score > threshold
  now += 50;
  t.sampleFrame(tex, 512, 512, { speedPx: 0 });
  assert.equal(t.get().pops, 1);

  // After 250ms refractory window, fast motion dampens the same delta below moving threshold (0.18)
  // dL = 30/255 = 0.1176 -> 2.2 * dL = 0.2588; at speedPx = 80 -> 0.2588 / (1 + 1.2) = 0.1176 < 0.18
  now += 300;
  gl.pushPboPayload(makeFakePboBytes({ l: 30, hf: 10 }));
  t.sampleFrame(tex, 512, 512, { speedPx: 80, moving: true });
  now += 16;
  t.sampleFrame(tex, 512, 512, { speedPx: 80, moving: true });
  assert.equal(t.get().pops, 1);

  // Stationary jump after hint expired (after > 2 frames) falls back to 'visual-jump'
  now += 300;
  gl.pushPboPayload(makeFakePboBytes({ l: 40, hf: 10 })); // dL ≈ 0.157 -> score ≈ 0.345 > 0.14
  t.sampleFrame(tex, 512, 512, { speedPx: 0, moving: false });
  now += 16;
  t.sampleFrame(tex, 512, 512, { speedPx: 0, moving: false });
  st = t.get();
  assert.equal(st.pops, 2);
  assert.equal(st.events[1].kind, 'visual-jump');

  // ring=5 decay check: 5 quiet frames decay recentPops to 0 while total pops stays 2
  gl.pushPboPayload(makeFakePboBytes({ l: 0, hf: 0 }));
  gl.pushPboPayload(makeFakePboBytes({ l: 0, hf: 0 }));
  for (let i = 0; i < 6; i++) {
    now += 16;
    gl.pushPboPayload(makeFakePboBytes({ l: 0, hf: 0 }));
    t.sampleFrame(tex, 512, 512, {});
  }
  assert.equal(t.get().pops, 2);
  assert.equal(t.get().recentPops, 0);
});

test('suppress ignores pops, resets prevValid, and drops pre-suppress PBO epochs', () => {
  let now = 2000;
  const t = createFidelityTracker({ nowFn: () => now });
  const gl = createMockWebGL2();
  t.attachGL(gl, { id: 1 });
  const tex = { id: 1 };

  t.sampleFrame(tex, 256, 256);
  gl.pushPboPayload(makeFakePboBytes({ l: 120, hf: 120 }));
  now += 16;
  t.sampleFrame(tex, 256, 256); // submits PBO in epoch 0

  // Orbifold switch calls suppress(350): increments epoch & resets prevValid
  t.suppress(350);
  t.noteTransition('drs-snap', { abrupt: true });
  assert.equal(t.get().pops, 1 - 1); // suppressed!

  // Even after suppress expires, the stale pre-suppress PBO from epoch 0 must NOT trigger
  now += 500;
  t.sampleFrame(tex, 256, 256);
  assert.equal(t.get().pops, 0);

  // Also since suppress reset prevValid, that first post-suppress frame did not kick a PBO compare
  // until a fresh prev frame is established
  const readsBefore = gl.stats.readPixelsCalls.length;
  now += 16;
  gl.pushPboPayload(makeFakePboBytes({ l: 0, hf: 0 }));
  t.sampleFrame(tex, 256, 256);
  assert.equal(gl.stats.readPixelsCalls.length, readsBefore + 1);
  assert.equal(t.get().pops, 0);
});

test('noteTransition abrupt, injectPop, log cap, and reset preserve live metrics and GL', () => {
  let now = 500;
  const t = createFidelityTracker({ log: 3, nowFn: () => now });
  const gl = createMockWebGL2();
  t.attachGL(gl, { id: 1 });
  t.sampleMetrics({ ppt: 2.0, simRes: 128, dyeRes: 256, childActive: true, childSpan: 0.5, filamentSharpness: 0.85, source: 'fluid' });

  t.noteTransition('drs-snap', { abrupt: true, from: 256, to: 128 });
  now += 10;
  t.injectPop({ kind: 'synthetic-1' });
  now += 10;
  t.injectPop({ kind: 'synthetic-2' });
  now += 10;
  t.injectPop({ kind: 'synthetic-3' });

  let st = t.get();
  assert.equal(st.pops, 4);
  assert.equal(st.events.length, 3); // capped at log=3
  assert.deepEqual(st.events.map((e) => e.kind), ['synthetic-1', 'synthetic-2', 'synthetic-3']);
  assert.equal(st.lastPopAt, 530);

  t.reset();
  st = t.get();
  assert.equal(st.pops, 0);
  assert.equal(st.recentPops, 0);
  assert.equal(st.lastPopAt, -Infinity);
  assert.deepEqual(st.events, []);
  // Preserves live metrics & GL
  assert.equal(st.ppt, 2.0);
  assert.equal(st.grade, 'soft');
  assert.equal(st.simRes, 128);
  assert.equal(st.dyeRes, 256);
  assert.equal(st.childActive, true);
  assert.equal(st.childSpan, 0.5);
  assert.equal(st.filamentSharpness, 0.85);
  assert.equal(st.gpuReady, true);
});

test('fidelityMark and fidelityTitle produce expected tones, singular/plural labels, and tooltips', () => {
  assert.deepEqual(
    fidelityMark({ pops: 0, lastPopAt: -Infinity, grade: 'sharp' }, 5000),
    { popsText: '0 pops', popTone: 'muted', grade: 'sharp', gradeTone: 'muted' }
  );
  assert.deepEqual(
    fidelityMark({ pops: 1, lastPopAt: 4000, grade: 'soft' }, 5000),
    { popsText: '1 pop', popTone: 'bad', grade: 'soft', gradeTone: 'warn' }
  );
  assert.deepEqual(
    fidelityMark({ pops: 3, lastPopAt: 1000, grade: 'blurry' }, 5000),
    { popsText: '3 pops', popTone: 'warn', grade: 'blurry', gradeTone: 'bad' }
  );

  const title = fidelityTitle({
    pops: 2,
    events: [{ kind: 'zoom-octave' }, { kind: 'drs-snap' }],
    grade: 'soft',
    ppt: 2.1,
    worstPpt: 2.45,
    simRes: 256,
    dyeRes: 512,
    childActive: true,
    childSpan: 0.5,
  });
  assert.match(title, /2 pops/);
  assert.match(title, /drs-snap/);
  assert.match(title, /zoom-octave/);
  assert.match(title, /soft/);
  assert.match(title, /2\.10 px\/texel/);
  assert.match(title, /sim 256 \/ dye 512/);
  assert.match(title, /child \(span 0\.50\)/);
});
