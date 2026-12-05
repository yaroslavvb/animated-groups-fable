// fluid-cusp-gl.test.js — unit & mock-WebGL2 tests for the conformal hyperbolic cusp solver
// (src/fluid-cusp-gl.js), cusp frame extraction (src/fluid-domain.js), and hyperbolic fluid fixes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, setLen, setTw } from '../src/model.js';
import { buildFluidDomain, foldPoint, MAX_FLUID_CUSPS } from '../src/fluid-domain.js';
import { apply, mdot } from '../src/hyp.js';
import { createFluidGL, FLUID_SHADERS } from '../src/fluid-gl.js';
import {
  MAX_CUSP_PATCHES,
  CUSP_Y_MIN,
  CUSP_Y_MAX,
  CUSP_S_MIN,
  CUSP_S_MAX,
  CUSP_SHADERS,
  fromCuspXY,
  toCuspXY,
  cuspBasis,
  domainVelToCusp,
} from '../src/fluid-cusp-gl.js';
import { TUNE, buildJets, jetPackets } from '../src/jets.js';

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

test('CUSP_SHADERS are valid GLSL ES 3.00 with balanced delimiters and zero WebGL1 tokens', () => {
  const entries = Object.entries(CUSP_SHADERS).filter(([k]) => k.endsWith('_VS') || k.endsWith('_FS'));
  assert.equal(entries.length, 18);
  for (const [name, src] of entries) {
    assert.ok(src.startsWith('#version 300 es\n'), `${name}: must start with #version 300 es`);
    assert.ok(src.includes('precision highp float;'), `${name}: missing precision highp float`);
    assert.ok(src.includes('void main()'), `${name}: missing void main()`);
    assert.ok(!/\btexture2D\b/.test(src), `${name}: legacy texture2D`);
    assert.ok(!/\bgl_FragColor\b/.test(src), `${name}: legacy gl_FragColor`);
    assert.ok(!/\bvarying\b/.test(src), `${name}: legacy varying`);
    assert.ok(!/\battribute\b/.test(src), `${name}: legacy attribute`);
    if (name.endsWith('_FS')) assert.ok(src.includes('out vec4 o;'), `${name}: missing out vec4 o`);
    checkBalanced(src, name);
  }
  assert.ok(CUSP_Y_MIN > 0 && CUSP_Y_MAX > CUSP_Y_MIN);
  assert.ok(Math.abs(CUSP_S_MIN - Math.log(CUSP_Y_MIN)) < 1e-12);
  assert.ok(CUSP_S_MAX > 5.5);
  assert.equal(MAX_CUSP_PATCHES, MAX_FLUID_CUSPS);
});

test('hyperbolic anti-strobe, bicubic REMAP_FS, and weighted-Jacobi shader invariants hold', () => {
  assert.equal(TUNE.every, 1, 'wells fire smoothly every frame with zero period-4 strobe');
  assert.ok(FLUID_SHADERS.REMAP_FS.includes('sampleDyeCrispClamp('), 'REMAP_FS resamples dye with 5-tap Catmull-Rom');
  assert.ok(FLUID_SHADERS.SPLAT_DYE_FS.includes('uSplatHard > 0.5 ? 0.14 : 1.5'), 'SPLAT_DYE_FS uses gentle per-frame well rate');
  assert.ok(FLUID_SHADERS.PRESSURE_FS.includes('mix(pC, p, 0.85)'), 'PRESSURE_FS uses weighted Jacobi for uMode == 0');
  assert.ok(FLUID_SHADERS.DISPLAY_FS.includes('uniform int uCuspCount;'), 'DISPLAY_FS declares cusp uniforms');
  assert.ok(FLUID_SHADERS.DISPLAY_FS.includes('sampleCuspDye('), 'DISPLAY_FS blends high-res cusp patches');
});

test('fromCuspXY, toCuspXY, cuspBasis, and domainVelToCusp are exact hyperbolic isometries', () => {
  const m = makeModel(parseSignature('25i'));
  const d = buildFluidDomain(m);
  assert.equal(d.cusps.length, 1);
  const cusp = d.cusps[0];

  for (const x of [-0.35, 0, 0.27, 0.83]) {
    for (const y of [0.7, 1.0, 2.5, 8.0]) {
      const p = fromCuspXY(x, y);
      assert.ok(Math.abs(mdot(p, p) + 1) < 1e-11, `hyperboloid norm at (${x}, ${y})`);
      const [xr, yr] = toCuspXY(p);
      assert.ok(Math.abs(xr - x) < 1e-11 && Math.abs(yr - y) < 1e-11, `round-trip at (${x}, ${y})`);

      const { ex, ey } = cuspBasis(x, y);
      assert.ok(Math.abs(mdot(p, ex)) < 1e-11, 'ex tangent to H^2');
      assert.ok(Math.abs(mdot(p, ey)) < 1e-11, 'ey tangent to H^2');
      assert.ok(Math.abs(mdot(ex, ex) - 1) < 1e-11, '|ex| = 1');
      assert.ok(Math.abs(mdot(ey, ey) - 1) < 1e-11, '|ey| = 1');
      assert.ok(Math.abs(mdot(ex, ey)) < 1e-11, 'ex perp ey');

      // Velocity pushforward from Poincaré domain tangent frame preserves hyperbolic speed identically
      const q = apply(cusp.F, p);
      const vDom = [1.3, -0.7];
      const out = domainVelToCusp(cusp.Finv, q, vDom);
      assert.ok(Math.abs(out.xs - x) < 1e-10 && Math.abs(out.ys - y) < 1e-10);
      assert.ok(Math.abs(Math.hypot(out.vx, out.vy) - Math.hypot(vDom[0], vDom[1])) < 1e-11, 'speed preserved');
    }
  }
});

test('buildFluidDomain extracts accurate cusps and ideal corners across orbifolds', () => {
  const cases = [
    { sig: '23i', count: 1, ideals: 0 },
    { sig: '25i', count: 1, ideals: 0 },
    { sig: 'iif', count: 2, ideals: 0 },
    { sig: 'iiii', count: 4, ideals: 0 },
    { sig: '*23i', count: 1, ideals: 1 },
    { sig: '22*i', count: 1, ideals: 1 },
    { sig: '*iii', count: 3, ideals: 3 },
    { sig: '3333', count: 0, ideals: 0 },
    { sig: 'ff', count: 0, ideals: 0 },
  ];
  for (const tc of cases) {
    const m = makeModel(parseSignature(tc.sig));
    const d = buildFluidDomain(m);
    assert.equal(d.cusps.length, tc.count, `${tc.sig}: cusp count`);
    assert.equal(d.cusps.filter((c) => c.ideal).length, tc.ideals, `${tc.sig}: ideal corner count`);
    for (const c of d.cusps) {
      // Period-1 invariance (and mirror invariance for ideal corners) under foldPoint at y = 2.0
      for (const x of [0.13, 0.37, 0.71]) {
        const a = foldPoint(d, apply(c.F, fromCuspXY(x, 2.0))).q;
        const b = foldPoint(d, apply(c.F, fromCuspXY(x + 1, 2.0))).q;
        const dist = Math.acosh(Math.max(1, -mdot(a, b)));
        assert.ok(dist < 1e-4, `${tc.sig} ${c.key}: period-1 fold mismatch ${dist}`);
        // No wall crossing above y = 1.20
        const f12 = foldPoint(d, apply(c.F, fromCuspXY(x, 1.25)));
        const [, yOut] = toCuspXY(apply(c.Finv, f12.q));
        assert.ok(Math.abs(yOut - 1.25) < 1e-2, `${tc.sig} ${c.key}: y=1.25 shifted to ${yOut}`);
        if (c.ideal) {
          const mPt = foldPoint(d, apply(c.F, fromCuspXY(1 - x, 2.0))).q;
          const mDist = Math.acosh(Math.max(1, -mdot(a, mPt)));
          assert.ok(mDist < 1e-4, `${tc.sig} ${c.key}: mirror x <-> 1-x mismatch ${mDist}`);
        }
      }
    }
  }
});

function createMockWebGL2() {
  let nextId = 1;
  const events = { programsCompiled: 0, drawArraysCalls: 0, uboBindings: 0 };
  const uniformNames = new Map();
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
    TRIANGLES: 0x0004, INVALID_INDEX: 0xffffffff,
    getExtension: () => ({}),
    createProgram: () => ({ id: nextId++, uniforms: [] }),
    deleteProgram: () => {},
    createShader: (type) => ({ id: nextId++, type, src: '' }),
    deleteShader: () => {},
    shaderSource: (s, src) => { s.src = src; },
    compileShader: (s) => {
      const matches = [...s.src.matchAll(/uniform\s+\w+\s+(\w+)(?:\[\d+\])?\s*;/g)];
      s.uniforms = matches.map((m) => m[1]);
    },
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    attachShader: (p, s) => { if (s.uniforms) p.uniforms.push(...s.uniforms); },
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
    uniformBlockBinding: () => { events.uboBindings++; },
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
    bindTexture: () => {},
    activeTexture: () => {},
    texParameteri: () => {},
    texImage2D: () => {},
    createFramebuffer: () => ({ id: nextId++ }),
    deleteFramebuffer: () => {},
    bindFramebuffer: () => {},
    framebufferTexture2D: () => {},
    checkFramebufferStatus: () => gl.FRAMEBUFFER_COMPLETE,
    viewport: () => {},
    clearColor: () => {},
    clear: () => {},
    disable: () => {},
    drawArrays: () => { events.drawArraysCalls++; },
    uniform1i: () => {}, uniform1f: () => {}, uniform2f: () => {}, uniform3f: () => {}, uniform4f: () => {},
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
    overlayCanvas, events, listeners,
    restore() { if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc; },
  };
}

test('createFluidGL lazily initializes cusp solver on cusped domains and handles preserve, multi-cusp, ideal corners, and context loss', () => {
  const env = createMockWebGL2();
  try {
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    // Default init compiles only the 25 core programs (zero cusp overhead on non-cusped surfaces)
    assert.equal(env.events.programsCompiled, 25);
    assert.equal(f.stats().cuspCount, 0);

    // Non-cusped hyperbolic domain keeps cuspGL uninitialized
    const d3333 = buildFluidDomain(makeModel(parseSignature('3333')));
    f.setDomain(d3333, { preserve: false });
    assert.equal(env.events.programsCompiled, 25);
    assert.equal(f.stats().cuspCount, 0);

    // Cusped domain (25i) lazily compiles the 17 cusp programs and activates 1 cusp patch
    const m25i = makeModel(parseSignature('25i'));
    const d25i = buildFluidDomain(m25i);
    f.setDomain(d25i, { preserve: false, burst: false });
    assert.equal(env.events.programsCompiled, 42);
    assert.equal(f.stats().cuspCount, 1);

    // Feed real Jets packets (jets + deep wells) and step + render across all charts
    const jets = buildJets(m25i, d25i);
    for (const pkt of jetPackets(jets, 0.5, 1 / 60)) f.queueSplat(pkt);
    assert.equal(f.step(1 / 60), true);
    for (const chart of ['disc', 'uhp', 'klein']) {
      assert.equal(f.render({ W: 400, H: 400, dpr: 2, chart, picToDom: { kind: 'H', M: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, dark: true }), true);
    }

    // Slider preserve on iiii (4 cusps, Length + Twist) and ideal corner *23i
    let m4 = makeModel(parseSignature('iiii'));
    f.setDomain(buildFluidDomain(m4), { preserve: false });
    assert.equal(f.stats().cuspCount, 4);
    if (m4.cuts && m4.cuts.length) {
      setLen(m4, m4.cuts[0].id, 2.6);
      setTw(m4, m4.cuts[0].id, 0.25);
    }
    f.setDomain(buildFluidDomain(m4), { preserve: true, remapM: [1, 0, 0, 0, 1, 0, 0, 0, 1] });
    assert.equal(f.stats().cuspCount, 4);
    assert.equal(f.step(1 / 60), true);

    f.setDomain(buildFluidDomain(makeModel(parseSignature('iif'))), { preserve: false });
    assert.equal(f.stats().cuspCount, 2);
    assert.equal(f.step(1 / 60), true);

    f.setDomain(buildFluidDomain(makeModel(parseSignature('*23i'))), { preserve: false });
    assert.equal(f.stats().cuspCount, 1);
    assert.equal(f.step(1 / 60), true);

    // Switching back to non-cusped H or E disables cusp slots cleanly
    f.setDomain(d3333, { preserve: false });
    assert.equal(f.stats().cuspCount, 0);
    f.setDomain(buildFluidDomain(makeModel(parseSignature('2222'))), { preserve: false });
    assert.equal(f.stats().cuspCount, 0);

    // Context loss & restore on cusped domain
    f.setDomain(d25i, { preserve: false });
    assert.equal(f.stats().cuspCount, 1);
    env.listeners.get('webglcontextlost')({ preventDefault() {} });
    assert.equal(f.stats().cuspCount, 0);
    env.listeners.get('webglcontextrestored')();
    assert.equal(f.stats().cuspCount, 1);
    assert.equal(f.step(1 / 60), true);
  } finally {
    env.restore();
  }
});
