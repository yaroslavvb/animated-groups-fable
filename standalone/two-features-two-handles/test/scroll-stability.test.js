import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  GH, GE, FAMILIES, normalizeFamilyKey, multiState,
  buildPatternModel, defaultCommas, psuInv, psuApplyDisc, psuToSO21, so21ToPSU, discDist,
} from '../src/handles.js';
import { createPattern, tilesPSU, wheelPanTransform } from '../src/pattern-ext.js';
import { geometry, mul, apply, I3 } from '../../classification-of-surfaces/src/sym/geom.js';

const GS = geometry('S');

describe('Debug scroll stability & center-anchored wheel pan', () => {
  it('center-anchored vertical wheel pan (dx=0) yields exact identity across H, E, and S after up/down cycles', () => {
    const R = 300;
    for (const [label, G] of [['H', GH], ['E', GE], ['S', GS]]) {
      let M = I3.slice();
      for (let cycle = 0; cycle < 10; cycle++) {
        for (const dy of [-90, -45, 45, 90]) {
          M = G.fix(mul(wheelPanTransform(G, R, 0, dy), M), 1);
        }
      }
      const rotSin = Math.abs(M[3]);
      const drift = Math.max(...M.map((x, i) => Math.abs(x - I3[i])));
      assert.ok(rotSin < 1e-12, `${label}: vertical wheel cycles rotated by sin=${rotSin}`);
      assert.ok(drift < 1e-11, `${label}: vertical wheel cycles drifted by ${drift}`);
    }

    // Contrast: off-center translation in H produces non-zero holonomy if anchored at cursor instead of origin
    const offA = [0.7, 0.25, Math.sqrt(1 + 0.7 * 0.7 + 0.25 * 0.25)];
    const offB = GH.norm([0.7, 0.55, Math.sqrt(1 + 0.7 * 0.7 + 0.55 * 0.55)]);
    const T_off_up = GH.translate(offA, offB);
    const T_off_dn = GH.translate(offB, offA);
    const M_off = mul(T_off_dn, mul(GH.translate(GH.origin, GH.polar(0.5, 0)), T_off_up));
    assert.ok(Math.abs(M_off[3]) > 0.1, 'Sanity check: uncentered hyperbolic holonomy produces large tilt');
  });

  it('stepAuto keeps the isolating cut strictly horizontal (< 1e-9 rad) over 3000 frames', () => {
    const prevWin = globalThis.window;
    const prevPath2D = globalThis.Path2D;
    const noop = () => {};
    const stubCtx = {
      setTransform: noop, clearRect: noop, save: noop, restore: noop,
      beginPath: noop, arc: noop, clip: noop, fillRect: noop, fill: noop,
      stroke: noop, setLineDash: noop, moveTo: noop, lineTo: noop,
      quadraticCurveTo: noop, bezierCurveTo: noop, closePath: noop,
      createRadialGradient: () => ({ addColorStop: noop }),
    };
    const stubCanvas = {
      width: 500, height: 500,
      getContext: () => stubCtx,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 500, height: 500 }),
      addEventListener: noop,
    };
    globalThis.window = { matchMedia: () => ({ matches: false }), devicePixelRatio: 1 };
    globalThis.Path2D = class { moveTo() {} lineTo() {} quadraticCurveTo() {} bezierCurveTo() {} closePath() {} arc() {} };

    try {
      const scenarios = [
        ['3333 default (Reset)', () => buildPatternModel({
          k: '3333', perm: [0, 1, 2, 3], orders: [3, 3, 3, 3],
          L: FAMILIES['3333'].defaultL, tw: 0, b: 0, tau: 0,
          thetas: defaultCommas('3333').map((s) => (s ? s.theta : 0)),
        }), false],
        ['2223 twisted (pair-centered)', () => buildPatternModel({
          k: '2223', perm: [0, 1, 2, 3], orders: [2, 2, 2, 3],
          L: 2.1, tw: 0.15, b: 0, tau: 0,
          thetas: defaultCommas('2223').map((s) => (s ? s.theta : 0)),
        }), true],
        ['222222 twisted (multi p=3)', () => buildPatternModel(multiState(
          normalizeFamilyKey('222222'),
          { active: 2, shown: 3, Ls: [2.634, 2.634, 2.634], tws: [0.0002, -0.03, 0.021] }
        )), true],
      ];

      for (const [label, makeModel, usePose] of scenarios) {
        const P = createPattern(stubCanvas);
        const m = makeModel();
        assert.ok(m.activeCut && m.cutPeriod > 0, `${label}: missing activeCut/cutPeriod`);
        P.set(m);
        if (usePose && m.pose) {
          P.setView({ V: m.pose, base: I3.slice(), turned: false }, { sync: true });
        }

        const assertHorizontalCut = (frame) => {
          const V = P.getView().V;
          const vPsu = so21ToPSU(V, false);
          const focus = psuApplyDisc(psuInv(vPsu), [0, 0]);
          const ts = tilesPSU(m.D, m.A, { focus, radius: 2.5, max: 120 });
          let best = null, bd = Infinity;
          for (const t of ts) {
            const a = apply(V, apply(t.M, m.activeCut[0]));
            const b = apply(V, apply(t.M, m.activeCut[1]));
            const d = GH.lineDist(GH.origin, a, b);
            if (d < bd) { bd = d; best = { a, b }; }
          }
          const tol = frame === 0 ? 1e-4 : 1e-9;
          assert.ok(best && bd < tol, `${label} frame ${frame}: cut drifted off origin (${bd})`);
          const foot = GH.foot(GH.origin, best.a, best.b);
          const toward = GH.dist(foot, best.b) > 1e-6 ? best.b : best.a;
          const F = GH.frame(foot, toward);
          assert.ok(Math.abs(F[3]) < tol, `${label} frame ${frame}: cut tilted by sin=${F[3]}`);
        };

        assertHorizontalCut(0);
        for (let frame = 1; frame <= 3000; frame++) {
          assert.equal(P.stepAuto(16.6667, { speed: 0.75, angle: 0, useScale: false }), true);
          if (frame === 500 || frame === 1500 || frame === 3000) {
            assertHorizontalCut(frame);
          }
        }
      }
    } finally {
      globalThis.window = prevWin;
      globalThis.Path2D = prevPath2D;
    }
  });

  it('wheelPanTransform is linearly additive under event coalescing on H', () => {
    const R = 260;
    const step1 = wheelPanTransform(GH, R, 0, 120);
    const twoSteps = GH.fix(mul(step1, step1), 1);
    const coalesced = wheelPanTransform(GH, R, 0, 240);
    const maxDiff = Math.max(...twoSteps.map((v, i) => Math.abs(v - coalesced[i])));
    assert.ok(maxDiff < 1e-12, `coalesced wheel pan mismatch ${maxDiff}`);
    const dH = GH.dist(GH.origin, [coalesced[2], coalesced[5], coalesced[8]]);
    assert.ok(Math.abs(dH - (2 * 240) / R) < 1e-12, `linear hyperbolic dist ${dH}`);
  });

  it('120 Hz tangent-vector wheel smoother avoids first-frame jump, 60-on-120 ripple, Thomas rotation, and stale latch', () => {
    const prevWin = globalThis.window;
    const prevDoc = globalThis.document;
    const prevPath2D = globalThis.Path2D;
    const prevPerf = globalThis.performance;
    const prevRAF = globalThis.requestAnimationFrame;
    const prevCAF = globalThis.cancelAnimationFrame;

    const noop = () => {};
    let nowPerf = 1000;
    let nextRafId = 1;
    let rafQueue = new Map();
    const canvasListeners = {};
    const stubCtx = {
      setTransform: noop, clearRect: noop, save: noop, restore: noop,
      beginPath: noop, arc: noop, clip: noop, fillRect: noop, fill: noop,
      stroke: noop, setLineDash: noop, moveTo: noop, lineTo: noop,
      quadraticCurveTo: noop, bezierCurveTo: noop, closePath: noop,
      createRadialGradient: () => ({ addColorStop: noop }),
    };
    const stubCanvas = {
      width: 500, height: 500,
      getContext: () => stubCtx,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 500, height: 500 }),
      addEventListener: (type, fn) => { (canvasListeners[type] ||= []).push(fn); },
    };

    globalThis.window = { matchMedia: () => ({ matches: false }), devicePixelRatio: 1, addEventListener: noop };
    globalThis.document = { addEventListener: noop };
    globalThis.Path2D = class { moveTo() {} lineTo() {} quadraticCurveTo() {} bezierCurveTo() {} closePath() {} arc() {} };
    globalThis.performance = { now: () => nowPerf };
    globalThis.requestAnimationFrame = (cb) => { const id = nextRafId++; rafQueue.set(id, cb); return id; };
    globalThis.cancelAnimationFrame = (id) => { rafQueue.delete(id); };

    const flushRaf = (rafTs) => {
      const entries = [...rafQueue.entries()];
      rafQueue.clear();
      for (const [, cb] of entries) cb(rafTs);
    };

    try {
      const m = buildPatternModel({
        k: '3333', perm: [0, 1, 2, 3], orders: [3, 3, 3, 3],
        L: FAMILIES['3333'].defaultL, tw: 0, b: 0, tau: 0,
        thetas: defaultCommas('3333').map((s) => (s ? s.theta : 0)),
      });
      let allowWheel = true;
      const P = createPattern(stubCanvas, { canWheel: () => allowWheel });
      P.set(m);
      const emitWheel = (dx, dy) => {
        for (const fn of canvasListeners.wheel || []) {
          fn({ deltaX: dx, deltaY: dy, deltaMode: 0, ctrlKey: false, preventDefault: noop });
        }
      };

      // 1. Frame-1 rAF timestamp before performance.now() (-3 ms): should use estFrameMs (~10 ms), no huge jump on frame 2
      nowPerf = 1003;
      emitWheel(0, 150);
      const p0 = P.state().panDist;
      flushRaf(1000); // rAF ts 3ms earlier than event performance.now()
      const s1 = P.state().panDist - p0;
      nowPerf = 1008.3333;
      flushRaf(1008.3333);
      const s2 = P.state().panDist - p0 - s1;
      assert.ok(s1 > 0.05 && s2 / s1 < 2.5, `first-frame negative-dt ratio=${(s2 / Math.max(1e-9, s1)).toFixed(2)}`);

      // Drain remaining motion before next sub-check
      for (let i = 0; i < 60; i++) {
        nowPerf += 1000 / 120;
        flushRaf(nowPerf);
      }

      // 2a. Default 60 Hz refresh-counted grid on 120 Hz display: draws strictly every 2nd refresh with low CV
      const stepsDefault60 = [];
      for (let f = 0; f < 96; f++) {
        nowPerf += 1000 / 120;
        if (f % 2 === 0) emitWheel(0, 150);
        const beforePan = P.state().panDist;
        flushRaf(nowPerf);
        stepsDefault60.push(P.state().panDist - beforePan);
      }
      const steady60Window = stepsDefault60.slice(32, 92);
      const drawn60 = steady60Window.filter((v) => v > 1e-4);
      const skipped60 = steady60Window.filter((v) => v <= 1e-4);
      assert.equal(drawn60.length, 30, `expected 30 drawn 60Hz frames in 60 120Hz ticks, got ${drawn60.length}`);
      assert.equal(skipped60.length, 30, `expected 30 skipped odd ticks in 60 120Hz ticks, got ${skipped60.length}`);
      const mean60 = drawn60.reduce((a, b) => a + b, 0) / drawn60.length;
      const sd60 = Math.sqrt(drawn60.reduce((a, b) => a + (b - mean60) ** 2, 0) / drawn60.length);
      assert.ok(sd60 / mean60 < 0.04, `expected default 60Hz grid steady CV < 0.04, got ${(sd60 / mean60).toFixed(4)}`);

      for (let i = 0; i < 60; i++) {
        nowPerf += 1000 / 120;
        flushRaf(nowPerf);
      }

      // 2b. Native 120 Hz mode: steady 60 Hz wheel events smoothed across every 120 Hz frame with low CV
      P.setMotionConfig({ rate: 'native', shutter: 0 });
      const steps60on120 = [];
      for (let f = 0; f < 96; f++) {
        nowPerf += 1000 / 120;
        if (f % 2 === 0) emitWheel(0, 150);
        const beforePan = P.state().panDist;
        flushRaf(nowPerf);
        steps60on120.push(P.state().panDist - beforePan);
      }
      const steady = steps60on120.slice(32, 92);
      const mean = steady.reduce((a, b) => a + b, 0) / steady.length;
      const sd = Math.sqrt(steady.reduce((a, b) => a + (b - mean) ** 2, 0) / steady.length);
      const cv = sd / mean;
      const maxAdjRatio = Math.max(...steady.slice(1).map((v, i) => Math.max(v / steady[i], steady[i] / v)));
      assert.ok(cv < 0.04, `expected 60-on-120 steady CV < 0.04, got ${cv.toFixed(4)}`);
      assert.ok(maxAdjRatio < 1.08, `expected max adjacent step ratio < 1.08, got ${maxAdjRatio.toFixed(4)}`);
      P.setMotionConfig({ rate: '60hz', shutter: 2 });

      for (let i = 0; i < 60; i++) {
        nowPerf += 1000 / 120;
        flushRaf(nowPerf);
      }

      // 3. Fast vertical up/down burst cycle drains back to exact identity (zero holonomy)
      P.resetView();
      flushRaf(nowPerf);
      const vInit = P.getView().V;
      for (let f = 0; f < 16; f++) {
        nowPerf += 1000 / 120;
        emitWheel(0, f < 8 ? 180 : -180);
        flushRaf(nowPerf);
      }
      for (let i = 0; i < 80; i++) {
        nowPerf += 1000 / 120;
        flushRaf(nowPerf);
      }
      const viewEnd = P.getView();
      const vWorld = mul(viewEnd.V, viewEnd.base);
      const rotSin = Math.abs(vWorld[3] - vInit[3]);
      const maxDrift = Math.max(...vWorld.map((x, i) => Math.abs(x - vInit[i])));
      assert.ok(rotSin < 1e-11, `fast vertical burst rotated by ${rotSin}`);
      assert.ok(maxDrift < 1e-10, `fast vertical burst drifted by ${maxDrift}`);

      // 4. Stale pageScrollLatched expires automatically after 450ms without pointermove
      allowWheel = false;
      nowPerf += 20;
      emitWheel(0, 60); // latches page scroll until nowPerf + 450
      allowWheel = true;
      nowPerf += 500;
      const beforeExpirePan = P.state().panDist;
      emitWheel(0, 60);
      nowPerf += 1000 / 120;
      flushRaf(nowPerf);
      assert.ok(P.state().panDist > beforeExpirePan + 0.01, 'expired pageScrollLatched should allow canvas wheel without pointermove');
    } finally {
      globalThis.window = prevWin;
      globalThis.document = prevDoc;
      globalThis.Path2D = prevPath2D;
      globalThis.performance = prevPerf;
      globalThis.requestAnimationFrame = prevRAF;
      globalThis.cancelAnimationFrame = prevCAF;
    }
  });

  it('Euclidean 2222 and Spherical 332 drive stepWheel smoothly at full 120 Hz', () => {
    const prevWin = globalThis.window;
    const prevDoc = globalThis.document;
    const prevPath2D = globalThis.Path2D;
    const prevPerf = globalThis.performance;
    const prevRAF = globalThis.requestAnimationFrame;
    const prevCAF = globalThis.cancelAnimationFrame;

    const noop = () => {};
    let nowPerf = 1000;
    let nextRafId = 1;
    let rafQueue = new Map();
    const canvasListeners = {};
    const stubCtx = {
      setTransform: noop, clearRect: noop, save: noop, restore: noop,
      beginPath: noop, arc: noop, clip: noop, fillRect: noop, fill: noop,
      stroke: noop, setLineDash: noop, moveTo: noop, lineTo: noop,
      quadraticCurveTo: noop, bezierCurveTo: noop, closePath: noop,
      createRadialGradient: () => ({ addColorStop: noop }),
    };
    const stubCanvas = {
      width: 500, height: 500,
      getContext: () => stubCtx,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 500, height: 500 }),
      addEventListener: (type, fn) => { (canvasListeners[type] ||= []).push(fn); },
    };

    globalThis.window = { matchMedia: () => ({ matches: false }), devicePixelRatio: 1, addEventListener: noop };
    globalThis.document = { addEventListener: noop };
    globalThis.Path2D = class { moveTo() {} lineTo() {} quadraticCurveTo() {} bezierCurveTo() {} closePath() {} arc() {} };
    globalThis.performance = { now: () => nowPerf };
    globalThis.requestAnimationFrame = (cb) => { const id = nextRafId++; rafQueue.set(id, cb); return id; };
    globalThis.cancelAnimationFrame = (id) => { rafQueue.delete(id); };

    const flushRaf = (rafTs) => {
      const entries = [...rafQueue.entries()];
      rafQueue.clear();
      for (const [, cb] of entries) cb(rafTs);
    };

    try {
      const mE = buildPatternModel({
        k: '2222', perm: [0, 1, 2, 3], orders: [2, 2, 2, 2],
        L: FAMILIES['2222'].defaultL, tw: 0, b: 0, tau: 0,
        thetas: defaultCommas('2222').map((s) => (s ? s.theta : 0)),
      });
      const P = createPattern(stubCanvas);
      P.set(mE);
      const emitWheel = (dx, dy) => {
        for (const fn of canvasListeners.wheel || []) {
          fn({ deltaX: dx, deltaY: dy, deltaMode: 0, ctrlKey: false, preventDefault: noop });
        }
      };

      // Default 60 Hz grid on 120 Hz display for Euclidean 2222
      const stepsE60 = [];
      for (let f = 0; f < 96; f++) {
        nowPerf += 1000 / 120;
        if (f % 2 === 0) emitWheel(0, 150);
        const before = P.state().panDist;
        flushRaf(nowPerf);
        stepsE60.push(P.state().panDist - before);
      }
      const steadyE60 = stepsE60.slice(32, 92).filter((v) => v > 1e-4);
      assert.equal(steadyE60.length, 30, '2222 default 60 Hz grid should draw 30 frames in 60 120 Hz ticks');
      for (let i = 0; i < 60; i++) {
        nowPerf += 1000 / 120;
        flushRaf(nowPerf);
      }

      // Native 120 Hz mode for Euclidean 2222 and Spherical 332
      P.setMotionConfig({ rate: 'native', shutter: 0 });
      const stepsE = [];
      for (let f = 0; f < 96; f++) {
        nowPerf += 1000 / 120;
        if (f % 2 === 0) emitWheel(0, 150);
        const before = P.state().panDist;
        flushRaf(nowPerf);
        stepsE.push(P.state().panDist - before);
      }
      const steadyE = stepsE.slice(32, 92);
      assert.equal(steadyE.filter((v) => v <= 1e-4).length, 0, '2222 should step on every 120 Hz frame');
      const meanE = steadyE.reduce((a, b) => a + b, 0) / steadyE.length;
      const sdE = Math.sqrt(steadyE.reduce((a, b) => a + (b - meanE) ** 2, 0) / steadyE.length);
      const maxRatioE = Math.max(...steadyE.slice(1).map((v, i) => Math.max(v / steadyE[i], steadyE[i] / v)));
      assert.ok(sdE / meanE < 0.04, `2222 60-on-120 CV ${(sdE / meanE).toFixed(4)}`);
      assert.ok(maxRatioE < 1.08, `2222 maxAdjRatio ${maxRatioE.toFixed(4)}`);

      for (let i = 0; i < 60; i++) {
        nowPerf += 1000 / 120;
        flushRaf(nowPerf);
      }
      P.resetView();
      flushRaf(nowPerf);
      const vInitE = P.getView().V;
      for (let f = 0; f < 16; f++) {
        nowPerf += 1000 / 120;
        emitWheel(0, f < 8 ? 150 : -150);
        flushRaf(nowPerf);
      }
      for (let i = 0; i < 80; i++) {
        nowPerf += 1000 / 120;
        flushRaf(nowPerf);
      }
      const viewEndE = P.getView();
      const vWorldE = mul(viewEndE.V, viewEndE.base);
      const driftE = Math.max(...vWorldE.map((x, i) => Math.abs(x - vInitE[i])));
      assert.ok(driftE < 1e-10, `2222 vertical burst drifted by ${driftE}`);

      const mS = buildPatternModel({ k: normalizeFamilyKey('332'), mode: 'still' });
      P.set(mS);
      const stepsS = [];
      for (let f = 0; f < 96; f++) {
        nowPerf += 1000 / 120;
        if (f % 2 === 0) emitWheel(0, 120);
        const before = P.state().panDist;
        flushRaf(nowPerf);
        stepsS.push(P.state().panDist - before);
      }
      const steadyS = stepsS.slice(32, 92);
      assert.equal(steadyS.filter((v) => v <= 1e-4).length, 0, '332 should step on every 120 Hz frame');
      const meanS = steadyS.reduce((a, b) => a + b, 0) / steadyS.length;
      const sdS = Math.sqrt(steadyS.reduce((a, b) => a + (b - meanS) ** 2, 0) / steadyS.length);
      assert.ok(sdS / meanS < 0.04, `332 60-on-120 CV ${(sdS / meanS).toFixed(4)}`);

      // Opt-in in-page trace API records 120 Hz telemetry without leaking state when stopped
      assert.equal(P.stopTrace(), null, 'stopTrace returns null when inactive');
      for (let i = 0; i < 60; i++) {
        nowPerf += 1000 / 120;
        flushRaf(nowPerf);
      }
      const mH = buildPatternModel({
        k: '3333', perm: [0, 1, 2, 3], orders: [3, 3, 3, 3],
        L: FAMILIES['3333'].defaultL, tw: 0, b: 0, tau: 0,
        thetas: defaultCommas('3333').map((s) => (s ? s.theta : 0)),
      });
      P.set(mH);
      assert.equal(P.startTrace({ maxFrames: 200 }), true);
      assert.equal(P.isTracing(), true);
      for (let f = 0; f < 90; f++) {
        nowPerf += 1000 / 120;
        if (f % 2 === 0) emitWheel(Math.round(40 * Math.sin(f * 0.2)), 160);
        flushRaf(nowPerf);
      }
      const tr = P.stopTrace();
      assert.equal(P.isTracing(), false);
      assert.ok(tr && tr.summary.count > 40, `expected > 40 traced frames, got ${tr?.summary?.count}`);
      assert.equal(tr.summary.drops120, 0, `expected 0 drops in trace, got ${tr.summary.drops120}`);
      assert.ok(tr.summary.maxStepRotDeg < 1e-9, `expected zero Thomas rotation, got ${tr.summary.maxStepRotDeg}`);
      assert.ok(tr.summary.panCV < 0.04, `expected trace panCV < 0.04, got ${tr.summary.panCV}`);
    } finally {
      globalThis.window = prevWin;
      globalThis.document = prevDoc;
      globalThis.Path2D = prevPath2D;
      globalThis.performance = prevPerf;
      globalThis.requestAnimationFrame = prevRAF;
      globalThis.cancelAnimationFrame = prevCAF;
    }
  });
});
