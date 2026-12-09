import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  gen,
  genExp,
  genLog,
  genIsZero,
  so21StepToPSU,
  psuTravel,
  psuMaxTravel,
  eI,
  eMul,
  eApply,
  eExp,
  eLog,
  eMaxTravelPx,
  buildPlaneLattice,
  rot3Log,
  rot3IsZero,
  parseMotionConfig,
  createMotionPacer,
} from '../src/motion-60hz.js';
import { psuMul, psuToSO21 } from '../src/handles.js';

const near = (a, b, tol = 1e-9, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b} (diff ${Math.abs(a - b)})`);

describe('motion-60hz: PSU(1,1) Lie algebra', () => {
  it('genExp / genLog roundtrips pure boost, pure rotation, and combined elliptic/hyperbolic/parabolic elements', () => {
    const cases = [
      { label: 'boost', X: gen(0, 1.4, -0.8), T: 1 / 60 },
      { label: 'rotation', X: gen(2.1, 0, 0), T: 1 / 60 },
      { label: 'combined hyperbolic', X: gen(0.6, 1.8, -0.5), T: 0.03 },
      { label: 'combined elliptic', X: gen(2.4, 0.4, 0.3), T: 0.02 },
      { label: 'parabolic (|b| = |k|)', X: gen(1.0, 0.6, 0.8), T: 0.025 },
    ];
    for (const { label, X, T } of cases) {
      const g = genExp(X, T);
      const X2 = genLog(g, T);
      near(X2.k, X.k, 1e-8, `${label} k`);
      near(X2.br, X.br, 1e-8, `${label} br`);
      near(X2.bi, X.bi, 1e-8, `${label} bi`);
      // exp(T X) = exp(T/2 X)^2
      const half = genExp(X, T / 2);
      const sq = psuMul(half, half);
      const sgn = sq[0] * g[0] < 0 ? -1 : 1;
      for (let i = 0; i < 4; i++) near(sgn * sq[i], g[i], 1e-10, `${label} half^2[${i}]`);
    }
  });

  it('so21StepToPSU matches genExp -> psuToSO21 roundtrip', () => {
    const X = gen(0.45, 1.2, -0.7);
    const g = genExp(X, 1 / 60);
    const S = psuToSO21(g);
    const g2 = so21StepToPSU(S);
    const X2 = genLog(g2, 1 / 60);
    near(X2.k, X.k, 1e-7, 'so21 k');
    near(X2.br, X.br, 1e-7, 'so21 br');
    near(X2.bi, X.bi, 1e-7, 'so21 bi');
  });

  it('psuMaxTravel increases monotonically with speed and shutter duration', () => {
    const X = gen(0, 1.5, 0);
    const d1 = psuMaxTravel(X, 1 / 60);
    const d2 = psuMaxTravel(X, 2 / 60);
    assert.ok(d1 > 0.005);
    assert.ok(d2 > d1 * 1.8 && d2 < d1 * 2.2);
    near(psuTravel(gen(0, 0, 0), 1 / 30, [0, 0]), 0, 1e-12);
    assert.equal(genIsZero(genLog([1, 0, 0, 0, 0], 1 / 60)), true);
  });
});

describe('motion-60hz: SE(2) Lie algebra and periodic lattice reduction', () => {
  it('eExp / eLog roundtrips translations, rotations, and screw motions', () => {
    const cases = [
      { label: 'translation', X: { k: 0, br: 1.5, bi: -0.9 }, T: 1 / 60 },
      { label: 'rotation', X: { k: 1.1, br: 0, bi: 0 }, T: 1 / 60 },
      { label: 'screw', X: { k: 0.7, br: 1.3, bi: -0.6 }, T: 1 / 30 },
    ];
    for (const { label, X, T } of cases) {
      const g = eExp(X, T);
      const X2 = eLog(g, T);
      near(X2.k, X.k, 1e-9, `${label} k`);
      near(X2.br, X.br, 1e-9, `${label} br`);
      near(X2.bi, X.bi, 1e-9, `${label} bi`);
      const half = eExp(X, T / 2);
      const sq = eMul(half, half);
      for (let i = 0; i < 4; i++) near(sq[i], g[i], 1e-10, `${label} half^2[${i}]`);
    }
    assert.deepEqual(eApply(eI(), [3, -2]), [3, -2]);
    assert.ok(eMaxTravelPx({ k: 0, br: 1, bi: 0 }, 1 / 30, 800, 600, 400, 300, 100) > 3.2);
  });

  it('buildPlaneLattice Lagrange-reduces sheared 2222 bases and handles 1D friezes', () => {
    // Heavily sheared 2222 basis (e.g. twist = 3.5 turns)
    const v1 = [100, 0];
    const v2 = [350, 100];
    const lat = buildPlaneLattice(v1, v2);
    assert.equal(lat.mode, 2);
    // Determinant preserved (100 * 100 = 10000)
    const det = Math.abs(lat.e1[0] * lat.e2[1] - lat.e1[1] * lat.e2[0]);
    near(det, 10000, 1e-6, 'area preserved');
    // Shortest reduced vectors: |e1| = 100, |e2| = hypot(50, 100) ~ 111.8
    near(Math.hypot(lat.e1[0], lat.e1[1]), 100, 1e-6, '|e1|');
    assert.ok(Math.hypot(lat.e2[0], lat.e2[1]) < 120, 'e2 reduced');
    // Inverse check: inv * [e1 e2] = I
    near(lat.inv[0] * lat.e1[0] + lat.inv[1] * lat.e1[1], 1, 1e-10);
    near(lat.inv[0] * lat.e2[0] + lat.inv[1] * lat.e2[1], 0, 1e-10);
    near(lat.inv[2] * lat.e1[0] + lat.inv[3] * lat.e1[1], 0, 1e-10);
    near(lat.inv[2] * lat.e2[0] + lat.inv[3] * lat.e2[1], 1, 1e-10);

    // 1D frieze
    const fr = buildPlaneLattice([120, 0], null);
    assert.equal(fr.mode, 1);
    near(fr.e1[0], 120, 1e-9);
  });

  it('rot3Log extracts axis-angle velocity from SO(3) rotation matrices', () => {
    const ang = 0.08;
    const c = Math.cos(ang), s = Math.sin(ang);
    const Rz = [c, -s, 0, s, c, 0, 0, 0, 1];
    const w = rot3Log(Rz, 1 / 60);
    near(w.wx, 0, 1e-9);
    near(w.wy, 0, 1e-9);
    near(w.wz, ang * 60, 1e-7);
    assert.equal(rot3IsZero(w), false);
    assert.equal(rot3IsZero(rot3Log([1, 0, 0, 0, 1, 0, 0, 0, 1], 1 / 60)), true);
  });
});

describe('motion-60hz: URL config parsing and 60 Hz refresh-counted pacer', () => {
  it('parseMotionConfig defaults to 60Hz 2-frame blur everywhere and never consumes Fenchel-Nielsen #g=', () => {
    const def = parseMotionConfig('', '#3333&g=0_1_2');
    assert.equal(def.rate, '60hz');
    assert.equal(def.shutter, 2);
    assert.equal(def.gate, 0);

    const q = parseMotionConfig('?rate=native&blur=1&gate=2.5', '');
    assert.equal(q.rate, 'native');
    assert.equal(q.shutter, 1);
    assert.equal(q.gate, 2.5);

    const h = parseMotionConfig('', '#k=3333&mrate=60hz&mblur=0&mgate=3');
    assert.equal(h.rate, '60hz');
    assert.equal(h.shutter, 0);
    assert.equal(h.gate, 3);
  });

  it('createMotionPacer finds the other rates above 60 Hz, and draws at 60 frames a second or more on each', () => {
    // (until Fri 4 Dec 2026 a 90 Hz screen stayed "60 Hz": motion that steps once a frame ran half as fast again)
    const want = { 72: [1, 72], 75: [1, 75], 90: [1, 90], 100: [1, 100], 165: [2, 82.5], 180: [3, 60], 200: [3, 200 / 3], 60: [1, 60], 120: [2, 60], 144: [2, 72], 240: [4, 60] };
    for (const [hzTxt, [div, drawHz]] of Object.entries(want)) {
      const hz = Number(hzTxt), pacer = createMotionPacer({ rate: '60hz', shutter: 2, gate: 0 });
      let t = 1000, sum = 0, n = 0;
      for (let i = 0; i < 90; i++) {
        const r = pacer.step(t + 0.15 * Math.sin(i * 1.7), { policy: 'step' });      // (a little jitter, as a frame clock has)
        if (i >= 40 && r.draw) { sum += r.frameT; n++; }
        t += 1000 / hz;
      }
      const snap = pacer.snapshot();
      assert.equal(snap.hz, hz, `${hz} Hz screen read as ${snap.hz}`);
      assert.equal(snap.known, true, `${hz} Hz not known`);
      assert.equal(snap.div, div, `${hz} Hz: every ${snap.div}th refresh`);
      assert.ok(Math.abs(snap.drawHz - drawHz) < 1e-9, `${hz} Hz drawn at ${snap.drawHz}`);
      // what motion takes as a frame's step is the time a frame is on the screen: in 50 refreshes, 50 refreshes' worth
      assert.ok(Math.abs(sum - (n * div) / hz) < 1e-9, `${hz} Hz: ${n} draws stepped ${sum} s`);
    }
    // frames at half a 144 Hz screen's rate are not a 72 Hz screen once the rate is known, and unsteady ones never are one
    const p = createMotionPacer({ rate: '60hz', shutter: 2, gate: 0 });
    let t = 1000;
    for (let i = 0; i < 60; i++) { p.step(t, { policy: 'step' }); t += 1000 / 144; }
    assert.equal(p.snapshot().hz, 144);
    for (let i = 0; i < 200; i++) { p.step(t, { policy: 'step' }); t += 2000 / 144; }
    assert.equal(p.snapshot().hz, 144);
    const q = createMotionPacer({ rate: '60hz', shutter: 2, gate: 0 });
    t = 1000;
    for (let i = 0; i < 200; i++) { q.step(t, { policy: 'step' }); t += 1000 / 90 + (i % 3 === 0 ? 2.4 : -1.2); }
    assert.equal(q.snapshot().hz, 60);
    // a screen under 60 Hz, or a page held to 30 frames a second, is left at 60 as before
    const lo = createMotionPacer({ rate: '60hz', shutter: 2, gate: 0 });
    t = 1000;
    for (let i = 0; i < 120; i++) { lo.step(t, { policy: 'step' }); t += 1000 / 30; }
    assert.equal(lo.snapshot().hz, 60);
  });

  it('createMotionPacer draws every 2nd refresh on a 120 Hz screen and every refresh on 60 Hz', () => {
    const pacer = createMotionPacer({ rate: '60hz', shutter: 2, gate: 0 });
    // Feed 120 Hz rAF intervals (8.3333 ms)
    let draws = 0;
    let t = 1000;
    for (let i = 0; i < 40; i++) {
      const r = pacer.step(t, { policy: 'step' });
      if (r.draw) draws++;
      t += 1000 / 120;
    }
    const snap = pacer.snapshot();
    assert.equal(snap.hz, 120);
    assert.equal(snap.div, 2);
    assert.equal(snap.drawHz, 60);
    // Draws should be close to half of total ticks (after initial lock within first ~6 ticks)
    assert.ok(draws >= 18 && draws <= 24, `expected ~20 draws in 40 120Hz ticks, got ${draws}`);

    // Now test 60 Hz screen
    const p60 = createMotionPacer({ rate: '60hz', shutter: 2, gate: 0 });
    let d60 = 0;
    t = 1000;
    for (let i = 0; i < 30; i++) {
      if (p60.step(t, { policy: 'step' }).draw) d60++;
      t += 1000 / 60;
    }
    assert.equal(p60.snapshot().hz, 60);
    assert.equal(p60.snapshot().div, 1);
    assert.equal(d60, 30);

    // auto120 stays on 60 Hz grid until setAuto120Ready(true), then unlocks native 120 Hz on >= 100 Hz panels
    const pAuto = createMotionPacer({ rate: 'auto120', shutter: 2, gate: 0 });
    t = 1000;
    for (let i = 0; i < 30; i++) { pAuto.step(t, { policy: 'step' }); t += 1000 / 120; }
    assert.equal(pAuto.snapshot().rate, 'auto120');
    assert.equal(pAuto.snapshot().div, 2);
    pAuto.setAuto120Ready(true);
    assert.equal(pAuto.snapshot().div, 1);
    assert.equal(pAuto.snapshot().drawHz, 120);
    pAuto.setAuto120Ready(false);
    assert.equal(pAuto.snapshot().div, 2);
  });

  it('policy=step never jumps on a late turn; policy=catch stretches shutter over > 2-frame gaps', () => {
    const pacer = createMotionPacer({ rate: '60hz', shutter: 2, gate: 0 });
    let t = 1000;
    // Lock at 120 Hz
    for (let i = 0; i < 20; i++) {
      pacer.step(t, { policy: 'step' });
      t += 1000 / 120;
    }
    // Simulate a 4-refresh (33.33 ms = 2 frame) stall under autonomous policy='step'
    t += 4 * (1000 / 120);
    const rStep = pacer.step(t, { policy: 'step' });
    assert.equal(rStep.draw, true);
    near(rStep.stepSec, 1 / 60, 1e-4, 'autonomous step never jumps beyond 1 nominal frame');
    near(rStep.openSec, 2 / 60, 1e-4, '2-frame shutter');

    // Simulate a 6-refresh (50 ms = 3 60Hz frames) stall under hand-driven policy='catch'
    t += 6 * (1000 / 120);
    const rCatch = pacer.step(t, { policy: 'catch' });
    assert.equal(rCatch.draw, true);
    assert.ok(rCatch.stepSec > 2.5 / 60, `catch stepSec should advance across gap, got ${rCatch.stepSec}`);
    assert.ok(rCatch.openSec >= rCatch.stepSec - 1e-6, 'shutter stretches to cover gap');
  });

  it('locks Safari 1ms-quantized [8, 8, 9] intervals to 120 Hz and resists 13-15ms heavy-frame drop', () => {
    const pacer = createMotionPacer({ rate: '60hz', shutter: 2, gate: 0 });
    let t = 1000;
    const quantizedDts = [8, 8, 9];
    for (let i = 0; i < 30; i++) {
      pacer.step(t, { policy: 'step' });
      t += quantizedDts[i % 3];
    }
    assert.equal(pacer.snapshot().hz, 120);
    assert.equal(pacer.snapshot().div, 2);
    assert.equal(pacer.snapshot().known, true);

    // Feed 50 heavy/jittery 13-15 ms intervals: hz must stay locked at 120, div=2
    for (let i = 0; i < 50; i++) {
      pacer.step(t, { policy: 'catch' });
      t += 13 + (i % 3);
    }
    assert.equal(pacer.snapshot().hz, 120);
    assert.equal(pacer.snapshot().div, 2);

    // Feed 50 steady 14.5 ms (69 Hz) intervals: must NOT snap down to 72 Hz or flip div=1
    for (let i = 0; i < 50; i++) {
      pacer.step(t, { policy: 'catch' });
      t += 14.5;
    }
    assert.equal(pacer.snapshot().hz, 120);
    assert.equal(pacer.snapshot().div, 2);

    // Feed 125 steady 16.667 ms (60 Hz) intervals (~2.1s, > full 120-sample ring): genuine 60 Hz mode change DOES update hz=60, div=1
    for (let i = 0; i < 125; i++) {
      pacer.step(t, { policy: 'step' });
      t += 1000 / 60;
    }
    assert.equal(pacer.snapshot().hz, 60);
    assert.equal(pacer.snapshot().div, 1);
  });

  it('elapsed-time guard prevents 8.3ms double-draws and false 25ms phase-drift skips', () => {
    const pacer = createMotionPacer({ rate: '60hz', shutter: 2, gate: 0 });
    let t = 1000;
    for (let i = 0; i < 24; i++) {
      pacer.step(t, { policy: 'step' });
      t += 1000 / 120;
    }
    pacer.resetCadence();
    // Draw at t, then arrive 8.33 ms later -> must NOT double-draw (< 0.65 * 16.67)
    assert.equal(pacer.step(t, { policy: 'catch' }).draw, true);
    t += 8.33;
    assert.equal(pacer.step(t, { policy: 'catch' }).draw, false);
    // Arrive 16.66 ms after first draw (even if tick rounding stalled) -> MUST draw (>= 0.85 * 16.67)
    t += 8.33;
    assert.equal(pacer.step(t, { policy: 'catch' }).draw, true);
  });

  it('strict 60 Hz spacing guard prevents < 13 ms double-draws on Android 60 -> 120 -> 60 Hz transitions', () => {
    const pacer = createMotionPacer({ rate: '60hz', shutter: 2, gate: 0 });
    const T60 = 1000 / 60;
    const T120 = 1000 / 120;
    let t = 1000;
    let lastDrawTs = 0;
    let minGapMs = Infinity;
    let doubleDraws = 0;

    const advanceAndCheck = (ts) => {
      const r = pacer.step(ts, { policy: 'catch' });
      if (r.draw) {
        if (lastDrawTs > 0) {
          const gap = ts - lastDrawTs;
          if (gap < minGapMs) minGapMs = gap;
          if (gap < 13.0) doubleDraws++;
        }
        lastDrawTs = ts;
      }
      return r;
    };

    // Phase 1: Steady 60 Hz
    for (let i = 0; i < 30; i++) {
      advanceAndCheck(t);
      t += T60;
    }
    // Phase 2: Immediate Android touchstart 120 Hz burst (starting at +8.333 ms on Beat 1!)
    t = lastDrawTs;
    for (let i = 0; i < 60; i++) {
      t += T120;
      const r = advanceAndCheck(t);
      if (i === 0) assert.equal(r.draw, false, 'Beat 1 (+8.33 ms) of 60->120 burst must not double-draw');
    }
    // Phase 3: Return to 60 Hz
    for (let i = 0; i < 30; i++) {
      t += T60;
      advanceAndCheck(t);
    }

    assert.equal(doubleDraws, 0, `expected zero < 13 ms double-draws, got ${doubleDraws} (minGap=${minGapMs.toFixed(2)} ms)`);
    assert.ok(minGapMs >= 13.0, `expected min draw gap >= 13.0 ms, got ${minGapMs.toFixed(2)} ms`);

    // Contrast: rate === 'native' draws every 120 Hz beat without 60 Hz spacing lock
    const nativePacer = createMotionPacer({ rate: 'native', shutter: 2, gate: 0 });
    let tn = 1000;
    let nativeDraws = 0;
    for (let i = 0; i < 20; i++, tn += T120) {
      if (nativePacer.step(tn, { policy: 'catch' }).draw) nativeDraws++;
    }
    assert.equal(nativeDraws, 20);
  });
});

// The one-pass blur (motion.passes === 1) takes each pixel's moments at places of its own: his note of Thu 3 Dec
// 2026, "when scrolling, my lines are kind of broken ... keep lines looking smooth and round without sacrificing
// speed performance". Eight moments at the same places for every pixel were eight copies of every line.
describe('one-pass blur: each pixel its own places along the way', async () => {
  const { tapPhase, FLOW_FS } = await import('../src/motion-60hz.js');

  it('the phase is a fraction, and any three-by-three pixels have nine well-spread ones', () => {
    let worstGap = 0;
    for (const [x0, y0, turn] of [[0.5, 0.5, 0], [311.5, 97.5, 0], [1200.5, 2040.5, 7], [640.5, 3.5, 63], [77.5, 901.5, 31]]) {
      const v = [];
      for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) { const p = tapPhase(x0 + dx, y0 + dy, turn); assert.ok(p >= 0 && p < 1); v.push(p); }
      v.sort((a, b) => a - b);
      // (round the circle: the largest stretch with none of the nine in it)
      let gap = v[0] + 1 - v[8];
      for (let i = 1; i < 9; i++) gap = Math.max(gap, v[i] - v[i - 1]);
      worstGap = Math.max(worstGap, gap);
    }
    assert.ok(worstGap < 0.25, `no quarter of the stretch is left out by nine neighbours (largest gap ${worstGap.toFixed(3)})`);
  });

  it('over a patch of the screen the phases are spread evenly, and so are one pixel\'s over the turns', () => {
    const bins = new Array(8).fill(0);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) bins[Math.floor(tapPhase(x + 0.5, y + 0.5, 3) * 8)]++;
    for (const b of bins) assert.ok(Math.abs(b - 512) < 64, `an eighth of the 4096 pixels in each eighth of the stretch (${bins.join(' ')})`);
    let sum = 0;
    const seen = new Set();
    for (let t = 0; t < 64; t++) { const p = tapPhase(200.5, 300.5, t); sum += p; seen.add(Math.floor(p * 8)); }
    assert.ok(Math.abs(sum / 64 - 0.5) < 0.06, `a pixel's phases average the middle over the turns (${(sum / 64).toFixed(3)})`);
    assert.equal(seen.size, 8, 'and reach every eighth of the stretch');
  });

  it('a turn gives another pattern: the grain does not stand still on the screen', () => {
    let same = 0;
    for (let i = 0; i < 200; i++) if (Math.abs(tapPhase(10.5 + i, 20.5 + 3 * i, 5) - tapPhase(10.5 + i, 20.5 + 3 * i, 6)) < 0.02) same++;
    assert.ok(same < 20, `${same} of 200 pixels kept their phase from one turn to the next`);
  });

  it('all three shaders take the phase, and only when asked: the two passes are as they were', () => {
    for (const [name, src] of Object.entries({ hyp: FLOW_FS.hyp, plane: FLOW_FS.plane, sphere: FLOW_FS.sphere })) {
      assert.match(src, /uniform vec2 uJit;/, `${name}: the uniform`);
      assert.match(src, /float ph = uJit\.x > 0\.5 \? fract\(52\.9829189 \* fract\(dot\(gl_FragCoord\.xy \+ 5\.588238 \* uJit\.y, vec2\(0\.06711056, 0\.00583715\)\)\)\) : 0\.5;/, `${name}: the same numbers as tapPhase, and the middle when not asked`);
      assert.match(src, /\(float\(j\) \+ ph\) \* invN/, `${name}: every moment shifted by it`);
      assert.doesNotMatch(src, /\(float\(j\) \+ 0\.5\) \* invN/, `${name}: none left at the middle regardless`);
      assert.match(src, /precision highp float;/, `${name}: the noise needs the precision`);
    }
  });

  it('all three shaders average in linear light with linear bilinear and premultiplied-alpha preservation', () => {
    for (const [name, src] of Object.entries({ hyp: FLOW_FS.hyp, plane: FLOW_FS.plane, sphere: FLOW_FS.sphere })) {
      assert.match(src, /uniform float uSrcLinear;/, `${name}: uSrcLinear uniform`);
      assert.match(src, /uniform float uDstLinear;/, `${name}: uDstLinear uniform`);
      assert.match(src, /vec3 srgbToLin\(vec3 c\)/, `${name}: srgbToLin helper`);
      assert.match(src, /vec3 linToSrgb\(vec3 c\)/, `${name}: linToSrgb helper`);
      assert.match(src, /vec4 texelToLin\(ivec2 p, ivec2 mx\)/, `${name}: texelToLin helper`);
      assert.match(src, /vec4 sampleLin\(vec2 uv\)/, `${name}: sampleLin helper`);
      assert.match(src, /vec4 encodePremul\(vec4 lin\)/, `${name}: encodePremul helper`);
      assert.match(src, /vec4 encodeOut\(vec4 lin\)/, `${name}: encodeOut helper`);
      assert.match(src, /acc \+= sampleLin\(/, `${name}: accumulates linear-light samples`);
      assert.match(src, /encodeOut\(/, `${name}: encodes sRGB or linear FBO output`);
    }
  });
});
