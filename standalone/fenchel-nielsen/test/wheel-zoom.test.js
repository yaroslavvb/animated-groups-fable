import test from 'node:test';
import assert from 'node:assert/strict';
import { attachPatternGestures } from '../src/pattern-gestures.js';
import { WHEEL } from '../src/wheel-kind.js';

function makeWheelRig(opts = {}) {
  const listeners = new Map();
  const canvas = {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    setPointerCapture() {},
  };
  const zooms = [];
  let panEnds = 0;
  let motions = 0;
  const D = {
    kind: opts.kind || 'E',
    chart: opts.chart || 'disc',
    scaleE: 100,
    lockY: !!opts.lockY,
    toPoint: (x, y) => ({ z: [(x - 200) / 100, -(y - 200) / 100], p: [(x - 200) / 100, -(y - 200) / 100, 1] }),
  };
  const rect = { left: 10, top: 20, width: 400, height: 400 };
  attachPatternGestures(
    canvas,
    D,
    {
      getRect: () => rect,
      getWheelRect: () => rect,
      invalidateRect: () => {},
      getRpx: () => 200,
      getCx: () => 200,
      getCy: () => 200,
      geom: () => ({ S: 100, Rpx: 200, cx: 200, y0: 200, originScale: 100 }),
      scaleAt: () => 100,
    },
    {
      onPanEnd: () => { panEnds++; },
      onMotion: () => { motions++; },
      onZoom: (factor, x, y) => { zooms.push({ factor, log: Math.log(factor), x, y }); },
    },
  );
  return {
    D,
    zooms,
    get panEnds() { return panEnds; },
    get motions() { return motions; },
    wheel(ev) {
      return D.wheel({
        clientX: 210,
        clientY: 220,
        deltaMode: 0,
        deltaX: 0,
        preventDefault() {},
        ...ev,
      });
    },
  };
}

function runSchedule(rig, events, dt, maxMs = 2500, useOverride = true) {
  const steps = [];
  let ei = 0;
  let t = 0;
  for (let frame = 0; t <= maxMs; frame++) {
    while (ei < events.length && events[ei].t <= t + 1e-9) {
      rig.wheel({ ...events[ei].ev, timeStamp: events[ei].t });
      ei++;
    }
    const before = rig.zooms.length;
    const active = rig.D.step(t, useOverride ? dt : NaN);
    let frameLog = 0;
    for (let i = before; i < rig.zooms.length; i++) frameLog += rig.zooms[i].log;
    steps.push({ t, log: frameLog, active });
    if (ei >= events.length && !active && frame > 0) break;
    t += dt;
  }
  return steps;
}

test('discrete mouse-wheel notches 80ms apart glide smoothly without per-notch step-jerks at 60Hz and 120Hz', () => {
  for (const dt of [16.6667, 8.3333]) {
    const rig = makeWheelRig({ kind: 'E' });
    const nNotches = 10;
    const events = Array.from({ length: nNotches }, (_, i) => ({
      t: i * 80,
      ev: { deltaY: -4.000244140625, wheelDeltaY: 120 },
    }));
    const steps = runSchedule(rig, events, dt);
    const totalLog = steps.reduce((s, f) => s + f.log, 0);
    assert.ok(Math.abs(totalLog - nNotches * WHEEL.zoom) < 1e-6, `dt=${dt}: total=${totalLog}`);
    assert.equal(rig.D.wheelKind(), 'mouse');
    assert.equal(rig.panEnds, 1);

    // Steady-state glide window across notches 5..9: low ripple, no stop-start troughs
    const steady = steps.filter((f) => f.t >= 400 && f.t <= 720).map((f) => f.log);
    const maxS = Math.max(...steady);
    const minS = Math.min(...steady);
    const ripple = (maxS - minS) / maxS;
    assert.ok(ripple < 0.18, `dt=${dt}: steady-state ripple=${(ripple * 100).toFixed(1)}% must stay smooth (<18%)`);

    // Frame-to-frame velocity jumps stay small (normalized to 16.67ms frame)
    let maxJump = 0;
    for (let i = 1; i < steps.length; i++) {
      maxJump = Math.max(maxJump, Math.abs(steps[i].log - steps[i - 1].log) * (16.6667 / dt));
    }
    assert.ok(maxJump < 0.005, `dt=${dt}: maxJump=${maxJump.toFixed(4)} must avoid sawtooth lurches`);

    // C1 smooth ramp-in on frame 1 (no abrupt first-frame jump)
    const firstActive = steps.find((f) => f.log > 0);
    assert.ok(firstActive && firstActive.log < 0.005, `dt=${dt}: gentle frame-1 start=${firstActive?.log}`);
  }
});

test('fast macOS-accelerated mouse wheel spin glides smoothly and conserves all notches', () => {
  const rig = makeWheelRig({ kind: 'E' });
  const events = [
    { t: 0, ev: { deltaY: -4.000244140625, wheelDeltaY: 120 } },
    { t: 16, ev: { deltaY: -40, wheelDeltaY: 120 } },
    { t: 32, ev: { deltaY: -40, wheelDeltaY: 120 } },
    { t: 48, ev: { deltaY: -80, wheelDeltaY: 240 } },
  ];
  const steps = runSchedule(rig, events, 16.6667);
  const totalLog = steps.reduce((s, f) => s + f.log, 0);
  assert.ok(Math.abs(totalLog - 5 * WHEEL.zoom) < 1e-6, `totalLog=${totalLog}`);
  assert.equal(rig.D.wheelKind(), 'mouse');

  const peak = Math.max(...steps.map((f) => f.log));
  let maxJump = 0;
  for (let i = 1; i < steps.length; i++) maxJump = Math.max(maxJump, Math.abs(steps[i].log - steps[i - 1].log));
  assert.ok(peak < 0.06, `peak step ${peak.toFixed(4)} stays bounded (was ~0.158)`);
  assert.ok(maxJump < 0.015, `max frame jump ${maxJump.toFixed(4)} stays smooth (was ~0.053)`);
});

test('trackpad pinch (ctrlKey) stays crisp and responsive', () => {
  const rig = makeWheelRig({ kind: 'E' });
  rig.wheel({ deltaY: -15, ctrlKey: true, timeStamp: 0 });
  let cum = 0;
  for (let i = 1; i <= 6; i++) {
    const before = rig.zooms.length;
    rig.D.step(i * 16, 16);
    for (let j = before; j < rig.zooms.length; j++) cum += rig.zooms[j].log;
  }
  // 2-stage 24ms filter reaches ~91% of 0.15 within 96ms (6 frames)
  assert.ok(cum / 0.15 > 0.85, `pinch 96ms progress=${(cum / 0.15).toFixed(3)}`);
  for (let i = 7; i <= 20; i++) {
    const before = rig.zooms.length;
    rig.D.step(i * 16, 16);
    for (let j = before; j < rig.zooms.length; j++) cum += rig.zooms[j].log;
  }
  assert.equal(rig.D.moving(), false, 'pinch settles within ~320ms');
  assert.ok(Math.abs(cum - 0.15) < 1e-6);
});

test('mouse wheel reversal, pinch interleaving, and D.stop() conserve or clear cleanly', () => {
  // Direction reversal cancels cleanly without premature snap
  {
    const rig = makeWheelRig({ kind: 'E' });
    const events = [
      { t: 0, ev: { deltaY: -4.000244140625, wheelDeltaY: 120 } },
      { t: 32, ev: { deltaY: -40, wheelDeltaY: 120 } },
      { t: 64, ev: { deltaY: 4.000244140625, wheelDeltaY: -120 } },
      { t: 96, ev: { deltaY: 40, wheelDeltaY: -120 } },
    ];
    const steps = runSchedule(rig, events, 16.6667);
    const totalLog = steps.reduce((s, f) => s + f.log, 0);
    assert.ok(Math.abs(totalLog) < 1e-6, `exact reversal cancels to 0, got ${totalLog}`);
  }

  // Interleaving mouse wheel and ctrlKey pinch conserves both
  {
    const rig = makeWheelRig({ kind: 'E' });
    const events = [
      { t: 0, ev: { deltaY: -4.000244140625, wheelDeltaY: 120 } },
      { t: 48, ev: { deltaY: -10, ctrlKey: true } },
    ];
    const steps = runSchedule(rig, events, 16.6667);
    const totalLog = steps.reduce((s, f) => s + f.log, 0);
    assert.ok(Math.abs(totalLog - (WHEEL.zoom + 0.1)) < 1e-6, `combined total=${totalLog}`);
  }

  // D.stop() cancels pending mouse zoom immediately
  {
    const rig = makeWheelRig({ kind: 'E' });
    rig.wheel({ deltaY: -4.000244140625, wheelDeltaY: 120, timeStamp: 0 });
    rig.D.step(16, 16);
    assert.equal(rig.D.moving(), true);
    rig.D.stop();
    assert.equal(rig.D.moving(), false);
    const n = rig.zooms.length;
    assert.equal(rig.D.step(32, 16), false);
    assert.equal(rig.zooms.length, n);
  }
});

test('stepZoom calibrates frameMs from rAF intervals when dtOverrideMs is omitted', () => {
  const rig = makeWheelRig({ kind: 'E' });
  // Run one pinch zoom at 60Hz (16.67ms intervals) without dtOverrideMs
  rig.wheel({ deltaY: -10, ctrlKey: true, timeStamp: 100 });
  let t = 100;
  for (let i = 0; i < 30 && rig.D.moving(); i++) {
    t += 16.6667;
    rig.D.step(t);
  }
  assert.equal(rig.D.moving(), false);

  // Subsequent zoom burst starts frame-1 using the calibrated ~16.67ms step, not 8.33ms
  rig.zooms.length = 0;
  rig.wheel({ deltaY: -10, ctrlKey: true, timeStamp: t + 100 });
  rig.D.step(t + 116.6667);
  const f1 = rig.zooms[0].log;
  const expected60 = 0.1 * Math.pow(1 - Math.exp(-16.6667 / 24), 2);
  assert.ok(Math.abs(f1 - expected60) < 2e-3, `frame-1 log=${f1} should match 60Hz calibrated dt (~${expected60.toFixed(4)})`);
});

test('modifier + genuine mouse wheel zoom uses 3-stage MOUSE_ZOOM_TAU smoothing instead of 2-stage jitter', () => {
  const rig = makeWheelRig({ kind: 'E' });
  const events = Array.from({ length: 8 }, (_, i) => ({
    t: i * 80,
    ev: { deltaY: -4.000244140625, wheelDeltaY: 120, altKey: true },
  }));
  const steps = runSchedule(rig, events, 16.6667);
  const steady = steps.filter((f) => f.t >= 280 && f.t <= 560).map((f) => f.log);
  const maxS = Math.max(...steady);
  const minS = Math.min(...steady);
  const ripple = (maxS - minS) / maxS;
  assert.ok(ripple < 0.20, `modifier+mouse zoom ripple=${(ripple * 100).toFixed(1)}% should stay smooth`);
  assert.equal(rig.D.wheelKind(), 'mouse');
});
