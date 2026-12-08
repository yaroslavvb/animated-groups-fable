// The guard on late frames of the 3D figure's shutter (src/blur3.js): frames first, moments second,
// plus exact group-motion shutter transport (src/fluid-domain.js & src/fluid-loop.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGuard, MOST } from '../src/blur3.js';
import { makeModel, parseSignature, shift, pan, settle } from '../src/model.js';
import { buildFluidDomain, picToDomMatrix, picToDomBefore, picToDomBeforeExact, foldPoint } from '../src/fluid-domain.js';
import { createFluidLoop } from '../src/fluid-loop.js';
import { mul, tx, rot, apply, dist, fromDisc } from '../src/hyp.js';
import { stepSphere, panPeirce } from '../src/sphere.js';
import { resetFlags } from '../src/flags.js';
import { so21StepToPSU, eMul, eI } from '../../two-features-two-handles/src/motion-60hz.js';
import { psuMul } from '../../two-features-two-handles/src/handles.js';

test('the guard: nothing is taken away while frames come on time, or late only now and then', () => {
  const G = createGuard();
  assert.equal(G.most, MOST); assert.equal(G.fine, true);
  for (let i = 0; i < 600; i++) G.heed({ K: MOST, small: true }, false);
  // (one late frame in fifteen, for a long while: the machine was busy, the card is not too slow)
  for (let i = 0; i < 1500; i++) { G.heed({ K: MOST, small: true }, i % 15 === 0); G.heed({ K: 1, small: false }, i % 15 === 7); }
  assert.equal(G.most, MOST); assert.equal(G.fine, true);
});

test('the guard: a card that cannot keep up loses a moment at a time, down to one, and never the frame', () => {
  const G = createGuard();
  // (a card on which every moment costs: six of them take three frames of the grid, one takes a frame and a third.
  // Every frame late: one moment fewer after five frames, and so on for as long as they stay late)
  const apart = (K) => 1 + K / 3;
  const seen = [];
  let frames = 0;
  for (let i = 0; i < 200 && G.most > 1; i++) { if (seen[seen.length - 1] !== G.most) seen.push(G.most); G.heed({ K: G.most, small: true }, true, apart(G.most)); frames++; }
  assert.deepEqual(seen, [MOST, MOST - 1, MOST - 2, MOST - 3, MOST - 4].filter((k) => k > 1));
  assert.equal(frames, 5 * (MOST - 1), 'five late frames for each moment given up');
  // (with one moment the frames are late still, but less than half as far apart as with six: the moments were what
  // made them late, and it stays at one)
  for (let i = 0; i < 500; i++) G.heed({ K: 1, small: true }, true, apart(1));
  assert.equal(G.most, 1);
  assert.equal(G.away, 0);
  assert.equal(G.fine, true, 'a fast turn that is late says nothing of a slow one');
});

test('the guard: a steady one late frame in ten is too many (five of sixty)', () => {
  const G = createGuard();
  for (let i = 0; i < 60 && G.most === MOST; i++) G.heed({ K: MOST, small: true }, i % 10 === 0);
  assert.equal(G.most, MOST - 1);
});

test('the guard: it stops where the frames are on time again', () => {
  const G = createGuard();
  // (a card that makes four moments in a frame and no more)
  for (let i = 0; i < 200; i++) G.heed({ K: G.most, small: true }, G.most > 4);
  assert.equal(G.most, 4);
  // (late frames of three moments while six are allowed: at most two from then on)
  const H = createGuard();
  for (let i = 0; i < 5; i++) H.heed({ K: 3, small: true }, true);
  assert.equal(H.most, 2);
});

test('the guard: what was taken away is tried again, and ever more rarely on a card that cannot keep up', () => {
  // (a card that makes four moments in a frame and no more, turned fast for half an hour: 108000 frames)
  const G = createGuard();
  let late = 0, was = G.most;
  const tries = [];
  for (let i = 0; i < 108000; i++) {
    const K = G.most, isLate = K > 4;
    if (isLate) late++;
    G.heed({ K, small: true }, isLate);
    assert.ok(G.most >= 4 && G.most <= MOST);
    if (G.most > was) tries.push(i);                                       // (a fifth moment is tried)
    was = G.most;
  }
  // (the first ten late frames take it from six to four. The first try comes 300 frames on. It fails, as every one
  // after it does, and each failure puts the next try twice as far off, 19200 frames at the most; a try costs five
  // late frames)
  assert.equal(tries[0], 309);
  assert.deepEqual(tries.slice(1).map((t, i) => t - tries[i] - 5), [600, 1200, 2400, 4800, 9600, 19200, 19200, 19200, 19200]);
  assert.equal(late, 10 + 5 * tries.length);
  assert.ok(late / 108000 < 0.001, 'one frame in a thousand at the most');
});

test('the guard: a card that was only busy for a while gets all of it back, a step every 300 frames', () => {
  const G = createGuard();
  for (let i = 0; i < 5; i++) G.heed({ K: MOST, small: true }, true);
  assert.equal(G.most, MOST - 1);
  // (slow turns in between say nothing of what a fast one costs)
  for (let i = 0; i < 5000; i++) G.heed({ K: 2, small: true }, false);
  assert.equal(G.most, MOST - 1);
  for (let i = 0; i < 299; i++) G.heed({ K: MOST - 1, small: true }, false);
  assert.equal(G.most, MOST - 1);
  G.heed({ K: MOST - 1, small: true }, false);
  assert.equal(G.most, MOST, 'after 300 frames on time with all the moments allowed');
  for (let i = 0; i < 5000; i++) G.heed({ K: MOST, small: true }, i % 40 === 0);
  assert.equal(G.most, MOST);
  // (a longer busy spell, fifteen frames in a row: three moments gone. No try has failed, so each comes back after
  // 300 frames on time, not after 300, 600 and 1200)
  const H = createGuard();
  for (let i = 0; i < 15; i++) H.heed({ K: H.most, small: true }, true, 2 + H.most / 6);
  assert.equal(H.most, MOST - 3);
  let n = 0;
  while (H.most < MOST && n < 5000) { H.heed({ K: H.most, small: true }, false); n++; }
  assert.equal(n, 900);
});

test('the guard: frames that come late whatever is drawn are not blamed on the moments', () => {
  // (a page held to half its rate: every frame comes a frame late, with six moments or with one)
  const G = createGuard();
  let frames = 0;
  while (G.most > 1) { G.heed({ K: G.most, small: true }, true, 2); frames++; }
  assert.equal(frames, 5 * (MOST - 1));
  for (let i = 0; i < 4; i++) G.heed({ K: 1, small: true }, true, 2);
  assert.equal(G.most, 1);
  G.heed({ K: 1, small: true }, true, 2);
  assert.equal(G.most, MOST, 'one moment came no nearer to its time than six had: all of them are back');
  assert.equal(G.away, 300, 'and the guard looks away');
  // (late frames change nothing while it looks away)
  for (let i = 0; i < 299; i++) G.heed({ K: MOST, small: true }, true, 2);
  assert.equal(G.most, MOST); assert.equal(G.away, 1);
  G.heed({ K: MOST, small: true }, true, 2);
  assert.equal(G.away, 0);
  // (it looks again, finds the same in thirty frames, and looks away for twice as long)
  for (let i = 0; i < 5 * MOST; i++) G.heed({ K: G.most, small: true }, true, 2);
  assert.equal(G.most, MOST); assert.equal(G.away, 600);
  // (the page is tapped and the frames come on time: after sixty of them the guard looks again, and a card that is
  // too slow for six moments is found as before)
  for (let i = 0; i < 59; i++) G.heed({ K: MOST, small: true }, false, 1);
  assert.equal(G.away, 600 - 59);
  G.heed({ K: MOST, small: true }, false, 1);
  assert.equal(G.away, 0);
  for (let i = 0; i < 200; i++) G.heed({ K: G.most, small: true }, G.most > 4, G.most > 4 ? 2 : 1);
  assert.equal(G.most, 4);
});

test('the guard: so with a slow turn: fine frames late whatever is drawn are given back fine', () => {
  const G = createGuard();
  for (let i = 0; i < 5; i++) G.heed({ K: 1, small: false }, true, 2);
  assert.equal(G.fine, false); assert.equal(G.most, MOST);
  // (drawn small now, and late all the same)
  for (let i = 0; i < 5; i++) G.heed({ K: 1, small: true }, true, 2);
  assert.equal(G.most, 1, 'one small moment late: no more than one from then on');
  for (let i = 0; i < 5; i++) G.heed({ K: 1, small: true }, true, 2);
  assert.equal(G.fine, true); assert.equal(G.most, MOST); assert.equal(G.away, 300);
  // (but a card on which the fine drawing is what costs: drawn small the frames come on time, and it stays small)
  const H = createGuard();
  for (let i = 0; i < 5; i++) H.heed({ K: 1, small: false }, true, 2);
  for (let i = 0; i < 200; i++) H.heed({ K: 1, small: true }, false, 1);
  assert.equal(H.fine, false); assert.equal(H.most, MOST); assert.equal(H.away, 0);
});

test('the guard: a slow turn that is late is drawn small from then on, and fine again after a calm while; reset gives all of it back', () => {
  const G = createGuard();
  for (let i = 0; i < 4; i++) G.heed({ K: 1, small: false }, true);
  assert.equal(G.fine, true);
  G.heed({ K: 1, small: false }, true);
  assert.equal(G.fine, false); assert.equal(G.most, MOST);
  // (slow turns are drawn small now; 300 of them on time, and the fine drawing is tried again)
  for (let i = 0; i < 299; i++) G.heed({ K: 1, small: true }, false);
  assert.equal(G.fine, false);
  G.heed({ K: 1, small: true }, false);
  assert.equal(G.fine, true);
  // (late again: the try has failed. Small again, and twice as long until the next try)
  for (let i = 0; i < 5; i++) G.heed({ K: 1, small: false }, true);
  assert.equal(G.fine, false);
  for (let i = 0; i < 599; i++) G.heed({ K: 1, small: true }, false);
  assert.equal(G.fine, false);
  G.heed({ K: 1, small: true }, false);
  assert.equal(G.fine, true);
  for (let i = 0; i < 5; i++) G.heed({ K: 1, small: false }, true);
  assert.equal(G.fine, false);
  G.reset();
  assert.equal(G.fine, true);
  G.reset(3);
  assert.equal(G.most, 3); assert.equal(G.cap, 3);
  for (let i = 0; i < 5; i++) G.heed({ K: 3, small: true }, true);
  assert.equal(G.most, 2);
  G.reset();
  assert.equal(G.most, 3, 'what the page set stays set');
  G.reset(99); assert.equal(G.most, MOST);
  G.reset(0); assert.equal(G.most, 1);
});

function createShutterMockEnv() {
  let nextId = 1;
  const uniformNames = new Map();
  const gl = {
    VERTEX_SHADER: 0x8b31, FRAGMENT_SHADER: 0x8b30, COMPILE_STATUS: 0x8b81, LINK_STATUS: 0x8b82,
    ACTIVE_UNIFORMS: 0x8b86, TEXTURE_2D: 0x0de1, TEXTURE_CUBE_MAP: 0x8513, TEXTURE_CUBE_MAP_POSITIVE_X: 0x8515,
    TEXTURE0: 0x84c0, TEXTURE_MIN_FILTER: 0x2801, TEXTURE_MAG_FILTER: 0x2800, TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803, TEXTURE_WRAP_R: 0x8072, LINEAR: 0x2601, NEAREST: 0x2600,
    CLAMP_TO_EDGE: 0x812f, REPEAT: 0x2901, FRAMEBUFFER: 0x8d40, COLOR_ATTACHMENT0: 0x8ce0,
    FRAMEBUFFER_COMPLETE: 0x8cd5, RGBA16F: 0x881a, RG16F: 0x822f, R16F: 0x822d, RGBA32F: 0x8814,
    RG32F: 0x8230, RGBA8: 0x8058, SRGB8_ALPHA8: 0x8c43, RGBA: 0x1908, RG: 0x8227, RED: 0x1903,
    HALF_FLOAT: 0x140b, FLOAT: 0x1406, UNSIGNED_BYTE: 0x1401, UNIFORM_BUFFER: 0x8a11, DYNAMIC_DRAW: 0x88e8,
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
    texSubImage2D: () => {},
    enable: () => {},
    blendFunc: () => {},
    blendColor: () => {},
    createFramebuffer: () => ({ id: nextId++ }),
    deleteFramebuffer: () => {},
    bindFramebuffer: () => {},
    framebufferTexture2D: () => {},
    checkFramebufferStatus: () => 0x8cd5,
    viewport: () => {},
    scissor: () => {},
    disable: () => {},
    clearColor: () => {},
    clear: () => {},
    drawArrays: () => {},
    uniform1i: () => {}, uniform1f: () => {}, uniform2f: () => {}, uniform3f: () => {}, uniform4f: () => {},
    uniform1fv: () => {}, uniform2fv: () => {}, uniform3fv: () => {}, uniform4fv: () => {}, uniformMatrix3fv: () => {},
  };
  const canvas = {
    width: 0, height: 0, className: 'fluid-gl', style: {},
    parentElement: { insertBefore: () => {} },
    getContext: (type) => (type === 'webgl2' ? gl : null),
    addEventListener: () => {}, setAttribute: () => {},
  };
  const overlayCanvas = {
    parentElement: canvas.parentElement,
    getContext: () => null,
    addEventListener: () => {}, setAttribute: () => {},
  };
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  globalThis.document = { createElement: () => canvas };
  globalThis.window = { devicePixelRatio: 2, innerWidth: 1024, innerHeight: 1366, matchMedia: () => ({ matches: true }) };
  const restore = () => {
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
  };
  return { overlayCanvas, restore };
}

test('picToDomBeforeExact matches picToDomBefore (< 1e-10) on small steps across H, E, and S', () => {
  // 1. Hyperbolic (*238, *288, 237, 3333) including reflection walls and PSU(1,1) vs 3x3 SO+(2,1) steps
  for (const sig of ['*238', '*288', '237', '3333']) {
    const m = makeModel(parseSignature(sig));
    const dom = buildFluidDomain(m);
    let was = picToDomMatrix(m, dom);
    for (let k = 0; k < 20; k++) {
      const s1 = mul(rot(0.03), mul(rot(0.25 * k), mul(tx(0.055), rot(-0.25 * k))));
      const s2 = mul(rot(-0.015), tx(0.04));
      const S = mul(s2, s1);
      const accH = psuMul(so21StepToPSU(s2), so21StepToPSU(s1));
      shift(m, s1);
      shift(m, s2);
      const now = picToDomMatrix(m, dom);

      const bfs = picToDomBefore(now, was, dom);
      assert.ok(bfs && bfs.kind === 'H', `${sig} step ${k}: BFS must succeed on small step`);

      const exactMat = picToDomBeforeExact(now, was, S, dom);
      const exactPsu = picToDomBeforeExact(now, was, accH, dom);
      const fallback = picToDomBeforeExact(now, was, null, dom);
      assert.ok(exactMat && exactPsu && fallback);
      for (let i = 0; i < 9; i++) {
        assert.ok(Math.abs(exactMat.M[i] - bfs.M[i]) < 1e-10, `${sig} step ${k} mat[${i}]: diff=${Math.abs(exactMat.M[i] - bfs.M[i])}`);
        assert.ok(Math.abs(exactPsu.M[i] - bfs.M[i]) < 1e-10, `${sig} step ${k} psu[${i}]: diff=${Math.abs(exactPsu.M[i] - bfs.M[i])}`);
        assert.ok(Math.abs(fallback.M[i] - bfs.M[i]) < 1e-12);
      }
      assert.ok(Math.abs(exactMat.travel - bfs.travel) < 1e-10);
      assert.ok(Math.abs(exactPsu.travel - bfs.travel) < 1e-10);
      was = now;
    }
  }

  // 2. Euclidean (2222 and *442) with translation + rotation frameAccE
  for (const sig of ['2222', '*442']) {
    const mE = makeModel(parseSignature(sig));
    const domE = buildFluidDomain(mE);
    const e0 = picToDomMatrix(mE, domE);
    const dx = 0.14, dy = -0.09, ang = 0.08;
    const c = Math.cos(ang), s = Math.sin(ang);
    pan(mE, [0, 0], [dx, dy]);
    const R = [c, -s, 0, s, c, 0, 0, 0, 1];
    mE.st.view = mul(R, mE.st.view);
    const accE = eMul([c, s, 0, 0], eMul([1, 0, dx, dy], eI()));
    const e1 = picToDomMatrix(mE, domE);

    const bfsE = picToDomBefore(e1, e0, domE);
    const exactE = picToDomBeforeExact(e1, e0, accE, domE);
    assert.ok(bfsE && exactE);
    for (let i = 0; i < 9; i++) {
      assert.ok(Math.abs(exactE.Vi[i] - bfsE.Vi[i]) < 1e-10, `${sig} E Vi[${i}] parity`);
    }
    assert.ok(Math.abs(exactE.travel - bfsE.travel) < 1e-10);
  }

  // 3. Spherical (532, including Peirce pan)
  const mS = makeModel(parseSignature('532'));
  const domS = buildFluidDomain(mS);
  const s0 = picToDomMatrix(mS, domS);
  stepSphere(mS.st, 0.08, -0.06, 0.03);
  panPeirce(mS.st, 0.25, -0.15);
  const s1 = picToDomMatrix(mS, domS);
  const bfsS = picToDomBefore(s1, s0, domS);
  const exactS = picToDomBeforeExact(s1, s0, { prevView: s0.view, prevPeircePan: s0.peircePan }, domS);
  assert.ok(bfsS && exactS);
  for (let i = 0; i < 9; i++) {
    assert.ok(Math.abs(exactS.view[i] - bfsS.view[i]) < 1e-10, `S view[${i}] parity`);
  }
  assert.ok(Math.abs(exactS.peircePan[0] - bfsS.peircePan[0]) < 1e-10);
  assert.ok(Math.abs(exactS.peircePan[1] - bfsS.peircePan[1]) < 1e-10);
  assert.ok(Math.abs(exactS.travel - bfsS.travel) < 1e-10);
});

test('picToDomBeforeExact keeps exact fold parity and valid travel at extreme speed (0.8 and 1.5 disc radii/frame)', () => {
  // tx(2.15) -> travel ~ 0.90; tx(4.33) -> travel ~ 1.50 across ring(0.6)
  for (const sig of ['*238', '*288', '237']) {
    for (const stepDist of [2.15, 4.33]) {
      const m = makeModel(parseSignature(sig));
      const dom = buildFluidDomain(m);
      const was = picToDomMatrix(m, dom);
      const S = mul(rot(0.18), tx(stepDist));
      const accH = so21StepToPSU(S);
      shift(m, S);
      const now = picToDomMatrix(m, dom);

      const exact = picToDomBeforeExact(now, was, accH, dom);
      assert.ok(exact && exact.kind === 'H', `${sig} d=${stepDist}: must return non-null before`);
      assert.ok(exact.travel >= (stepDist > 3 ? 1.45 : 0.78), `${sig} d=${stepDist}: expected large travel, got ${exact.travel}`);

      // Exact fold parity: every point in the disc carried by exact.M folds to the exact same fundamental point as was.M!
      for (const z of [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) {
        const q = fromDisc(z[0], z[1]);
        const f0 = foldPoint(dom, apply(was.M, q)).q;
        const f1 = foldPoint(dom, apply(exact.M, q)).q;
        assert.ok(dist(f0, f1) < 1e-8, `${sig} d=${stepDist}: fold parity mismatch ${dist(f0, f1)}`);
      }
    }
  }

  // Euclidean extreme travel (> 1.2 limit of BFS)
  const mE = makeModel(parseSignature('2222'));
  const domE = buildFluidDomain(mE);
  const e0 = picToDomMatrix(mE, domE);
  pan(mE, [0, 0], [2.4, -0.7]);
  const e1 = picToDomMatrix(mE, domE);
  assert.equal(picToDomBefore(e1, e0, domE), null, 'BFS drops > 1.2 E slide');
  const exactE = picToDomBeforeExact(e1, e0, [1, 0, 2.4, -0.7], domE);
  assert.ok(exactE && exactE.kind === 'E' && Math.abs(exactE.travel - 2.5) < 1e-9);

  // Spherical extreme travel (> 0.72 limit of BFS)
  const mS = makeModel(parseSignature('532'));
  const domS = buildFluidDomain(mS);
  const s0 = picToDomMatrix(mS, domS);
  stepSphere(mS.st, 0, 1.3, 0);
  const s1 = picToDomMatrix(mS, domS);
  assert.equal(picToDomBefore(s1, s0, domS), null, 'BFS drops > 0.72 S rotation');
  const exactS = picToDomBeforeExact(s1, s0, { prevView: s0.view }, domS);
  assert.ok(exactS && exactS.kind === 'S' && exactS.travel > 0.8);
});

test('fluid-loop stepAndRender(stepSec, pace, frameMotion) eliminates apart drops on 1.5 disc-radii/frame flicks', () => {
  const env = createShutterMockEnv();
  try {
    resetFlags();
    for (const sig of ['*238', '*288', '237']) {
      const m = makeModel(parseSignature(sig));
      const discMock = {
        zoom: 1,
        scaleE: 120,
        Rpx: () => 400,
        rect: () => ({ width: 1024, height: 1366 }),
        stop: () => {},
        paintView: () => ({ W: 1024, H: 1366, targetPx: 16, originScale: 200 }),
      };
      const fl = createFluidLoop({
        canvas: env.overlayCanvas,
        getModel: () => m,
        getPrintKind: () => 'jets',
        getChartKind: () => 'disc',
        getUhpAngle: () => 0,
        isDark: () => true,
        isShown2: () => true,
        isDecomposing: () => false,
        getMotionShutter: () => 2,
        getDisc: () => discMock,
        request: () => {},
      });
      fl.applyOnLoad();

      // Frame 0 baseline
      const pace = { stepSec: 1 / 60, openSec: 1 / 30, div: 1, gap: 1, fresh: false };
      assert.equal(fl.stepAndRender(1 / 60, pace), true);
      assert.equal(fl.state().apart, 0);

      // 8 extreme flick frames (~0.9 to ~1.5 disc radii/frame) with exact deltaH and movingTouch
      for (let k = 0; k < 8; k++) {
        const S = mul(rot(0.12), tx(k % 2 === 0 ? 2.3 : 4.33));
        const deltaH = so21StepToPSU(S);
        shift(m, S);
        settle(m);
        assert.equal(fl.stepAndRender(1 / 60, pace, { deltaH, movingTouch: true }), true);
        assert.equal(fl.wasShut(), true, `${sig} frame ${k}: shutter must stay active on extreme flick`);
        assert.equal(fl.state().apart, 0, `${sig} frame ${k}: apart must stay 0`);
      }

      const st = fl.state();
      assert.equal(st.apart, 0);
      assert.equal(st.shutCount, 8);
      assert.equal(fl.fluidShutter().apart, 0);
      assert.equal(fl.fluidShutter().shut, 8);
      assert.equal(st.movingTouch, true);
      assert.equal(st.shutScale, 0.75);
      assert.equal(st.cuspCadence, 'half');

      // Backward-compatible 2-arg call restores rest state cleanly
      assert.equal(fl.stepAndRender(1 / 60, pace), true);
      assert.equal(fl.state().movingTouch, false);
      assert.equal(fl.state().shutScale, 1.0);
      assert.equal(fl.state().cuspCadence, 'auto');
    }
  } finally {
    resetFlags();
    env.restore();
  }
});

test('fluid-loop engages fluidShutter from frame 1 and across >200 ms warmup gaps when exact deltaH is supplied', () => {
  const env = createShutterMockEnv();
  const prevPerf = globalThis.performance;
  let fakeNow = 100;
  globalThis.performance = { now: () => fakeNow };
  try {
    resetFlags();
    const m = makeModel(parseSignature('o33'));
    const discMock = {
      zoom: 1,
      scaleE: 120,
      Rpx: () => 450,
      rect: () => ({ width: 1280, height: 960 }),
      stop: () => {},
      paintView: () => ({ W: 1280, H: 960, targetPx: 16, originScale: 200 }),
    };
    const fl = createFluidLoop({
      canvas: env.overlayCanvas,
      getModel: () => m,
      getPrintKind: () => 'jets',
      getChartKind: () => 'disc',
      getUhpAngle: () => 0,
      isDark: () => true,
      isShown2: () => true,
      isDecomposing: () => false,
      getMotionShutter: () => 2,
      getDisc: () => discMock,
      request: () => {},
    });
    fl.applyOnLoad();

    const pace = { stepSec: 1 / 60, openSec: 1 / 30, div: 1, gap: 1, fresh: false };
    // Frame 1 (fluidWas === null) with exact deltaH must engage shutter immediately
    const S1 = tx(0.035);
    const deltaH1 = so21StepToPSU(S1);
    shift(m, S1);
    settle(m);
    assert.equal(fl.stepAndRender(1 / 60, pace, { deltaH: deltaH1 }), true);
    assert.equal(fl.wasShut(), true, 'frame 1 with exact deltaH must engage fluidShutter');
    assert.equal(fl.fluidShutter().shut, 1);

    // Frame 2 after a 260 ms shader-warmup gap must STILL stay blurred
    fakeNow += 260;
    const S2 = tx(0.035);
    const deltaH2 = so21StepToPSU(S2);
    shift(m, S2);
    settle(m);
    assert.equal(fl.stepAndRender(1 / 60, pace, { deltaH: deltaH2 }), true);
    assert.equal(fl.wasShut(), true, 'frame 2 after >200ms warmup gap must stay blurred with exact deltaH');
    assert.equal(fl.fluidShutter().shut, 2);
  } finally {
    globalThis.performance = prevPerf;
    resetFlags();
    env.restore();
  }
});

test('fluidShutter carries forward decayed shutter blur across <=2 empty polling beats while holding', () => {
  const env = createShutterMockEnv();
  const prevPerf = globalThis.performance;
  let fakeNow = 500;
  globalThis.performance = { now: () => fakeNow };
  try {
    resetFlags();
    const m = makeModel(parseSignature('3333'));
    const discMock = {
      zoom: 1,
      scaleE: 120,
      Rpx: () => 450,
      rect: () => ({ width: 886, height: 886 }),
      stop: () => {},
      paintView: () => ({ W: 886, H: 886, targetPx: 16, originScale: 200 }),
    };
    const fl = createFluidLoop({
      canvas: env.overlayCanvas,
      getModel: () => m,
      getPrintKind: () => 'jets',
      getChartKind: () => 'disc',
      getUhpAngle: () => 0,
      isDark: () => true,
      isShown2: () => true,
      isDecomposing: () => false,
      getMotionShutter: () => 2,
      getDisc: () => discMock,
      request: () => {},
    });
    fl.applyOnLoad();

    const pace = { stepSec: 1 / 60, openSec: 1 / 30, div: 1, gap: 1, fresh: false };
    const idDelta = [1, 0, 0, 0, 1, 0, 0, 0, 1];

    // Frame 1: real fast drag step while holding=true -> shut active
    const S1 = tx(0.16);
    shift(m, S1);
    settle(m);
    assert.equal(fl.stepAndRender(1 / 60, pace, { deltaH: so21StepToPSU(S1), movingTouch: true, holding: true }), true);
    assert.equal(fl.wasShut(), true);
    const open0 = fl.gl.stats().shut.open;

    // Empty poll beat 1 (+16 ms, zero delta, holding=true): carries forward 0.85x open blur (no sharp strobe)
    fakeNow += 16;
    assert.equal(fl.stepAndRender(1 / 60, pace, { deltaH: idDelta, movingTouch: true, holding: true }), true);
    assert.equal(fl.wasShut(), true, 'empty beat 1 while holding keeps shutter active');
    assert.ok(Math.abs(fl.gl.stats().shut.open - open0 * 0.85) < 1e-6);

    // Empty poll beat 2 (+32 ms, zero delta, holding=true): carries forward 0.60x open blur
    fakeNow += 16;
    assert.equal(fl.stepAndRender(1 / 60, pace, { deltaH: idDelta, movingTouch: true, holding: true }), true);
    assert.equal(fl.wasShut(), true, 'empty beat 2 while holding keeps shutter active');
    assert.ok(Math.abs(fl.gl.stats().shut.open - open0 * 0.60) < 1e-6);

    // Empty poll beat 3 (+48 ms, holding=true): exceeds 2-beat hold cap -> snaps crisp sharp
    fakeNow += 16;
    assert.equal(fl.stepAndRender(1 / 60, pace, { deltaH: idDelta, movingTouch: true, holding: true }), true);
    assert.equal(fl.wasShut(), false, '3rd empty beat stops carry-forward and settles sharp');

    // Fresh drag step followed by pointer release (holding=false) -> immediately stops carry-forward
    fakeNow += 16;
    shift(m, S1);
    settle(m);
    assert.equal(fl.stepAndRender(1 / 60, pace, { deltaH: so21StepToPSU(S1), movingTouch: true, holding: true }), true);
    assert.equal(fl.wasShut(), true);
    fakeNow += 16;
    assert.equal(fl.stepAndRender(1 / 60, pace, { deltaH: idDelta, movingTouch: false, holding: false }), true);
    assert.equal(fl.wasShut(), false, 'lifting finger/mouse immediately ends heldGrace carry-forward');

    // Play and Paint flags suppress movingTouch/swipeSurrogate in fluid-loop and forward getGpuMetrics()
    shift(m, S1);
    settle(m);
    assert.equal(fl.stepAndRender(1 / 60, pace, { deltaH: so21StepToPSU(S1), movingTouch: true, swiping: true, playing: true }), true);
    assert.equal(fl.gl.stats().movingTouch, false, 'playing suppresses movingTouch');
    assert.equal(fl.gl.stats().swipeSurrogateActive, false, 'playing suppresses swipeSurrogateActive');
    assert.equal(fl.stepAndRender(1 / 60, pace, { deltaH: so21StepToPSU(S1), movingTouch: true, swiping: true, painting: true }), true);
    assert.equal(fl.gl.stats().movingTouch, false, 'painting suppresses movingTouch');
    assert.equal(fl.gl.stats().swipeSurrogateActive, false, 'painting suppresses swipeSurrogateActive');
    const gm = fl.getGpuMetrics();
    assert.ok(gm && gm.fboPasses > 0 && gm.drawCalls >= gm.fboPasses, 'fluidLoop.getGpuMetrics forwards fluidGL metrics');
  } finally {
    globalThis.performance = prevPerf;
    resetFlags();
    env.restore();
  }
});
