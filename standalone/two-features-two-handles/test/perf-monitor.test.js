import test from 'node:test';
import assert from 'node:assert/strict';
import { STATUS, RefreshRateCalculator, SyncJitterMonitor, drawJitterGraph, writeHudLine, fitAdvance } from '../src/perf-monitor.js';

test('RefreshRateCalculator recovers 60 Hz, 59.94 Hz, and 120 Hz to < 0.01 Hz with realistic jitter', () => {
  for (const targetHz of [60, 59.94, 120]) {
    const period = 1000 / targetHz;
    const calc = new RefreshRateCalculator({ warmupCycles: 10, validateMs: 50, timerQuantum: 0.005 });
    let t = 100;
    for (let i = 0; i < 180; i++) {
      // Zero-mean bounded sawtooth phase jitter (±0.15 ms) well within tight grouping threshold
      const noise = ((i % 5) - 2) * 0.06;
      calc.countCycle(t + noise);
      t += period;
    }
    const est = calc.getFilteredHz(t, 200);
    assert.ok(Math.abs(est - targetHz) < 0.01, `expected ~${targetHz} Hz, got ${est}`);
    const drift = calc.getDrift();
    assert.ok(drift && drift.max - drift.min < period * 0.5, 'drift stays within half-frame bound');
    assert.ok(calc.getSampleCount() > 50);
  }
});

test('RefreshRateCalculator adapts across 60 Hz -> 120 Hz switch, ignores stutter cycles, and resets on excessive drift', () => {
  const calc = new RefreshRateCalculator({ warmupCycles: 5, validateMs: 40, timerQuantum: 0.005 });
  let t = 0;
  for (let i = 0; i < 90; i++) {
    calc.countCycle(t);
    t += 1000 / 60;
  }
  assert.ok(Math.abs(calc.getCurrentFrequency() - 60) < 0.05);

  // Inject one skipped cycle (stutter) with ignoreNextCycle: estimate must remain ~60 Hz
  calc.ignoreNextCycle(1);
  t += 1000 / 30;
  calc.countCycle(t);
  for (let i = 0; i < 20; i++) {
    t += 1000 / 60;
    calc.countCycle(t);
  }
  assert.ok(Math.abs(calc.getCurrentFrequency() - 60) < 0.05);

  // Switch cleanly to 120 Hz (> 20 shifted cycles triggers auto-reset and re-lock)
  for (let i = 0; i < 120; i++) {
    t += 1000 / 120;
    calc.countCycle(t);
  }
  const hz120 = calc.getFilteredHz(t, 100);
  assert.ok(Math.abs(hz120 - 120) < 0.05, `expected ~120 Hz after switch, got ${hz120}`);

  // Excessive cumulative drift (> 0.5 * period) resets validator
  const driftCalc = new RefreshRateCalculator({ warmupCycles: 4, validateMs: 20, msChange: 4, timerQuantum: 0.005 });
  let td = 0;
  for (let i = 0; i < 140; i++) {
    // Slewing period gently inside MSCHANGE stays within consecutive threshold until cumulative drift exceeds T/2
    const step = 16.6667 + (i > 45 ? 0.25 : 0);
    driftCalc.countCycle(td);
    td += step;
  }
  assert.equal(driftCalc.getCurrentFrequency() === 0 || driftCalc._lastResetReason.length > 0, true);
});

test('SyncJitterMonitor locks to READY at 60 Hz, flags stutters & MAJOR STUTTERING, HIGH_CPU, freeze, and aggregates latencies', () => {
  const period = 1000 / 60;
  const mon = new SyncJitterMonitor({ warmupCycles: 6, validateMs: 40, timerQuantum: 0.005 });
  let t = 50;

  // 2.5 seconds of clean 60 Hz frames (~150 frames) should lock to STATUS.GOOD ('READY')
  for (let i = 0; i < 155; i++) {
    mon.beginFrame(t, t - 0.8);
    if (i === 10) mon.recordInput(t - 5.2, t);
    mon.endFrame(t + 1.2, { gpuSamples: [2.1, 3.3], glScale: 0.75 });
    t += period;
  }
  let snap = mon.snapshot();
  assert.equal(snap.status.code, STATUS.GOOD.code);
  assert.equal(snap.stutters, 0);
  assert.equal(snap.droppedFrames, 0);
  assert.ok(snap.goodSeconds >= 2);
  assert.ok(Math.abs(snap.hz - 60) < 0.05);
  assert.ok(snap.gpuP50Ms > 2 && snap.gpuP95Ms >= snap.gpuP50Ms);
  assert.ok(snap.inputLatencyP95Ms >= 5);

  // Single 50 ms frame stall -> immediate stutter detection & goodSeconds reset
  t += 50 - period;
  mon.beginFrame(t, t - 1.0);
  mon.endFrame(t + 1.5, { gpuSamples: [2.4], glScale: 0.75 });
  snap = mon.snapshot();
  assert.equal(snap.stutters, 1);
  assert.ok(snap.droppedFrames >= 2);
  assert.equal(snap.goodSeconds, 0);
  assert.notEqual(snap.status.code, STATUS.GOOD.code);

  // Escalate with 12 back-to-back stutters inside one second -> MAJOR STUTTERING
  for (let i = 0; i < 12; i++) {
    t += 48;
    mon.beginFrame(t, t - 0.5);
    mon.endFrame(t + 1.0, { glScale: 0.75 });
  }
  snap = mon.snapshot();
  assert.equal(snap.status.code, STATUS.STUTTER_MAJOR.code);
  assert.ok(snap.stutters >= 13);

  // High CPU usage detection (> 700 ms/s render time over 3s window)
  const cpuMon = new SyncJitterMonitor({ warmupCycles: 6, validateMs: 40, timerQuantum: 0.005 });
  let tc = 10;
  for (let i = 0; i < 240; i++) {
    cpuMon.beginFrame(tc, tc - 0.3);
    cpuMon.endFrame(tc + 13.5, { glScale: 1 });
    tc += period;
  }
  assert.equal(cpuMon.snapshot().status.code, STATUS.HIGH_CPU.code);

  // Pause/freeze detection (> 200 ms gap triggers resync to SYNCING)
  mon.beginFrame(t + 400, t + 400);
  mon.endFrame(t + 401, { glScale: 1 });
  assert.equal(mon.snapshot().status.code, STATUS.SYNCING.code);
});

test('SyncJitterMonitor transitions cleanly from 60 Hz to 120 Hz on both sub-ms and 1 ms WebKit clocks', () => {
  for (const quant of [0, 1]) {
    const mon = new SyncJitterMonitor({ timerQuantum: quant || 0.005 });
    let t = 1000;
    const q = (x) => (quant ? Math.round(x / quant) * quant : x);
    for (let i = 0; i < 240; i++) {
      t += 1000 / 60;
      const ts = q(t);
      mon.beginFrame(ts, ts);
      mon.endFrame(ts + 0.4, { glScale: 0.75 });
    }
    const s60 = mon.snapshot();
    assert.equal(s60.status.code, STATUS.GOOD.code);
    assert.equal(s60.fps, 60);

    // Step up to 120 Hz (e.g. WebKit cross-origin iframe unlocked by tap)
    for (let i = 0; i < 420; i++) {
      t += 1000 / 120;
      const ts = q(t);
      mon.beginFrame(ts, ts);
      mon.endFrame(ts + 0.4, { glScale: 0.75 });
    }
    const s120 = mon.snapshot();
    assert.equal(s120.status.code, STATUS.GOOD.code);
    assert.ok(Math.abs(s120.hz - 120) < 0.1, `quant=${quant}: expected ~120 Hz, got ${s120.hz}`);
    assert.equal(s120.fps, 120);
    assert.equal(s120.stutters, 0);
    assert.equal(s120.droppedFrames, 0);
  }
});

test('drawJitterGraph uses cached size without calling getBoundingClientRect()', () => {
  const origWindow = globalThis.window;
  globalThis.window = { devicePixelRatio: 2 };
  try {
    let rectCalls = 0;
    const noop = () => {};
    const ctx = {
      setTransform: noop, clearRect: noop, setLineDash: noop, beginPath: noop,
      moveTo: noop, lineTo: noop, stroke: noop, fillRect: noop, fillText: noop,
    };
    const canvas = {
      width: 0,
      height: 0,
      getBoundingClientRect() { rectCalls++; return { width: 320, height: 68 }; },
      getContext() { return ctx; },
    };
    const mon = new SyncJitterMonitor({ timerQuantum: 0.005 });
    mon.beginFrame(16, 16);
    mon.endFrame(17, { glScale: 1 });
    drawJitterGraph(canvas, mon, false, { w: 320, h: 68 });
    assert.equal(rectCalls, 0);
    assert.equal(canvas.width, 640);
    assert.equal(canvas.height, 136);
  } finally {
    if (origWindow === undefined) delete globalThis.window;
    else globalThis.window = origWindow;
  }
});

test('the graph\'s line of numbers says how many frames were dropped, wide and narrow', () => {
  // (his note of Wed 2 Dec 2026: "a count of dropped frames". The cards stand still while Zero-DOM is on: this line is the live one.)
  const line = (mon, hz, narrow) => { const buf = new Uint8Array(128), n = writeHudLine(buf, mon, hz, narrow); return String.fromCharCode(...buf.subarray(0, n)); };
  const period = 1000 / 120;
  const mon = new SyncJitterMonitor({ timerQuantum: 0.005 });
  let ts = 10;
  for (let i = 0; i < 700; i++) { mon.beginFrame(ts, ts); mon.endFrame(ts + 0.4, { glScale: 1 }); ts += period; }
  assert.equal(mon.snapshot().droppedFrames, 0);
  assert.match(line(mon, 120, false), /^120\.00Hz {2}DT \d+\.\d\dms {2}LAG \d+\.\dms {2}JS \d+\.\dms {2}DROP 0 {2}SK 0 M\d+ \d+R\/\d+L\/\d+G$/);
  assert.match(line(mon, 120, true), /^120\.00Hz D\d+\.\d L\d+\.\d J\d+\.\d DR0 S0 M\d+ \d+R\/\d+L\/\d+G$/);
  // three frames that each come three refreshes late: two refreshes with no frame, three times
  for (let k = 0; k < 3; k++) {
    for (let i = 0; i < 40; i++) { mon.beginFrame(ts, ts); mon.endFrame(ts + 0.4, { glScale: 1 }); ts += period; }
    ts += 2 * period;
  }
  for (let i = 0; i < 10; i++) { mon.beginFrame(ts, ts); mon.endFrame(ts + 0.4, { glScale: 1 }); ts += period; }
  const snap = mon.snapshot();
  assert.ok(snap.droppedFrames >= 3 && snap.stutters >= 3, `dropped ${snap.droppedFrames}, stutters ${snap.stutters}`);
  assert.ok(line(mon, 120, false).includes(`ms  DROP ${snap.droppedFrames}  SK ${snap.stutters} M`), line(mon, 120, false));
  assert.ok(line(mon, 120, true).includes(` DR${snap.droppedFrames} S${snap.stutters} M`), line(mon, 120, true));
  // no rate yet: the line still stands, and fits its buffer at any count
  assert.match(line(mon, 0, true), /^SYNC D/);
  mon.totalDroppedFrames = 123456; mon.totalStutters = 54321; mon.microJerks = 99999; mon.rafSkips = 9999; mon.lateSkips = 9999; mon.gpuSkips = 9999;
  assert.ok(line(mon, 119.88, false).length < 128 && line(mon, 119.88, false).endsWith('9999R/9999L/9999G'));
  // a line longer than its room is drawn narrower, never cut: on a phone (a graph some 326 px wide) the line ends inside it
  assert.equal(fitAdvance(7, 40, 306), 7);
  const long = line(mon, 119.88, true).length, adv = fitAdvance(7, long, 306);
  assert.ok(long * 7 > 306 && adv < 7 && Math.abs(long * adv - 306) < 1e-9, `${long} letters, ${adv} px each`);
  assert.equal(fitAdvance(7, 0, 306), 7);
});

test('SyncJitterMonitor tracks R/L/G skips and RefreshRateCalculator bounds sample storage', () => {
  const period = 1000 / 120;
  const calc = new RefreshRateCalculator({ warmupCycles: 4, validateMs: 20, maxStore: 60, timerQuantum: 0.005 });
  let tc = 10;
  for (let i = 0; i < 300; i++) {
    calc.countCycle(tc);
    tc += period;
  }
  assert.ok(calc.getSampleCount() <= 60, `expected bounded samples <= 60, got ${calc.getSampleCount()}`);

  const mon = new SyncJitterMonitor({ warmupCycles: 6, validateMs: 30, timerQuantum: 0.005 });
  let t = 100;
  for (let i = 0; i < 200; i++) {
    const rafTs = t;
    const now = t + 0.6;
    mon.beginFrame(now, rafTs);
    mon.endFrame(now + 0.3, { gpuSamples: [0.4], glScale: 0.68 });
    t += period;
  }
  let snap = mon.snapshot();
  assert.equal(snap.rafSkips, 0);
  assert.equal(snap.lateSkips, 0);
  assert.equal(snap.gpuSkips, 0);

  // 1. Late-commit / lag spike with flat rAF timestamp spacing (triggers L only)
  mon.beginFrame(t + 5.2, t);
  mon.endFrame(t + 5.5, { gpuSamples: [0.4], glScale: 0.68 });
  t += period;

  // 2. rAF skip (2 * period gap in rafTs, triggers R)
  t += period;
  mon.beginFrame(t + 0.6, t);
  mon.endFrame(t + 0.9, { gpuSamples: [0.4], glScale: 0.68 });
  t += period;

  // 3. GPU overrun (> 0.80 * 8.333 = 6.67 ms, triggers G)
  mon.beginFrame(t + 0.6, t);
  mon.endFrame(t + 0.9, { gpuSamples: [7.5], glScale: 1.0 });

  snap = mon.snapshot();
  assert.equal(snap.lateSkips, 1);
  assert.equal(snap.rafSkips, 1);
  assert.equal(snap.gpuSkips, 1);
});

test('SyncJitterMonitor ignores ±0.55 ms IPC noise and detects 7.33/9.33 ms beat and +2.2 ms phase slip', () => {
  const period = 1000 / 120;
  // 1. Deterministic i.i.d. ±0.55 ms IPC noise around 120 Hz -> zero micro-jerks & READY
  const cleanMon = new SyncJitterMonitor({ warmupCycles: 6, validateMs: 30, timerQuantum: 0.005 });
  let seed = 1337;
  let t = 100;
  for (let i = 0; i < 300; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const e = ((seed / 4294967296) - 0.5) * 1.1;
    const rafTs = t + e;
    const now = rafTs + 0.25;
    cleanMon.beginFrame(now, rafTs);
    cleanMon.endFrame(now + 0.25, { glScale: 0.68 });
    t += period;
  }
  const cleanSnap = cleanMon.snapshot();
  assert.equal(cleanSnap.status.code, STATUS.GOOD.code);
  assert.equal(cleanSnap.microJerks, 0);
  assert.equal(cleanSnap.phaseSlips, 0);
  assert.equal(cleanSnap.beatActive, false);

  // 2. Alternating 7.33 / 9.33 ms beat at 120 Hz -> beatActive & microJerks > 0
  const beatMon = new SyncJitterMonitor({ warmupCycles: 6, validateMs: 30, timerQuantum: 0.005 });
  let tb = 100;
  for (let i = 0; i < 60; i++) {
    beatMon.beginFrame(tb + 0.2, tb);
    beatMon.endFrame(tb + 0.4, { glScale: 0.68 });
    tb += period;
  }
  for (let i = 0; i < 200; i++) {
    tb += i % 2 === 0 ? (period - 1.0) : (period + 1.0);
    beatMon.beginFrame(tb + 0.2, tb);
    beatMon.endFrame(tb + 0.4, { glScale: 0.68 });
  }
  const beatSnap = beatMon.snapshot();
  assert.equal(beatSnap.beatActive, true);
  assert.ok(beatSnap.microJerks > 0, `expected microJerks > 0 on beat, got ${beatSnap.microJerks}`);

  // 3. Single +2.2 ms phase slip -> phaseSlips >= 1 & microJerks >= 1
  const slipMon = new SyncJitterMonitor({ warmupCycles: 6, validateMs: 30, timerQuantum: 0.005 });
  let ts = 100;
  for (let i = 0; i < 180; i++) {
    slipMon.beginFrame(ts + 0.2, ts);
    slipMon.endFrame(ts + 0.4, { glScale: 0.68 });
    ts += period;
  }
  const slippedTs = ts + 2.2;
  slipMon.beginFrame(slippedTs + 0.2, slippedTs);
  slipMon.endFrame(slippedTs + 0.4, { glScale: 0.68 });
  const slipSnap = slipMon.snapshot();
  assert.ok(slipSnap.phaseSlips >= 1, `expected phaseSlips >= 1, got ${slipSnap.phaseSlips}`);
  assert.ok(slipSnap.microJerks >= 1, `expected microJerks >= 1, got ${slipSnap.microJerks}`);
});
