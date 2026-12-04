import test from 'node:test';
import assert from 'node:assert/strict';
import { createLatencyMeter, fmtFps, fmtMs } from '../src/latency.js';

test('fmtFps and fmtMs format empty, integer, float-artifact, and sub-10 fps values cleanly', () => {
  assert.equal(fmtFps(0), '—');
  assert.equal(fmtFps(-5), '—');
  assert.equal(fmtFps(NaN), '—');
  assert.equal(fmtFps(120), '120');
  assert.equal(fmtFps(59.8), '60');
  assert.equal(fmtFps(59.9999999), '60');
  assert.equal(fmtFps(59.94), '60');
  assert.equal(fmtFps(1000 / ((2 * 1000) / 120)), '60');
  assert.equal(fmtFps(9.9999999), '10');
  assert.equal(fmtFps(10), '10');
  assert.equal(fmtFps(4.24), '4.2');
  assert.equal(fmtMs(0), '—');
  assert.equal(fmtMs(16.666), '16.7 ms');
});

test('empty state and first frame baseline', () => {
  const m = createLatencyMeter();
  assert.deepEqual(m.stats(), {
    n: 0, total: 0,
    byStream: { pattern: 0, surface: 0, pane: 0 },
    worstMs: 0, p99Ms: 0, p95Ms: 0, medianMs: 0,
    worstEffMs: 0, p99EffMs: 0, p95EffMs: 0, medianEffMs: 0,
    worstFps: 0, p99Fps: 0, p95Fps: 0, medianFps: 0,
    rawWorstFps: 0, rawP99Fps: 0, rawP95Fps: 0, rawMedianFps: 0,
    recentFps: 0, recentN: 0,
    skips: 0, skipPct: 0, skippedRefreshes: 0,
  });
  const r1 = m.frame('pattern', 1000);
  assert.deepEqual(r1, { dt: 0, newWorst: false });
  assert.equal(m.stats().n, 0);
});

test('constant 60 Hz and 120 Hz streams', () => {
  const m60 = createLatencyMeter();
  let t = 100;
  m60.frame('pattern', t);
  for (let i = 0; i < 60; i++) {
    t += 1000 / 60;
    m60.frame('pattern', t);
  }
  const s60 = m60.stats();
  assert.equal(s60.n, 60);
  assert.ok(Math.abs(s60.worstFps - 60) < 0.01);
  assert.ok(Math.abs(s60.p99Fps - 60) < 0.01);
  assert.ok(Math.abs(s60.p95Fps - 60) < 0.01);
  assert.ok(Math.abs(s60.medianFps - 60) < 0.01);

  const m120 = createLatencyMeter();
  t = 100;
  m120.frame('surface', t);
  for (let i = 0; i < 120; i++) {
    t += 1000 / 120;
    m120.frame('surface', t);
  }
  const s120 = m120.stats();
  assert.equal(s120.n, 120);
  assert.ok(Math.abs(s120.worstFps - 120) < 0.01);
  assert.ok(Math.abs(s120.medianFps - 120) < 0.01);
});

test('mixed stream with injected pauses reports worst, 1%, 5%, and median monotonically', () => {
  const m = createLatencyMeter({ capacity: 300 });
  let t = 1000;
  m.frame('pattern', t);
  for (let i = 0; i < 95; i++) { t += 1000 / 60; m.frame('pattern', t); }
  for (let i = 0; i < 4; i++) { t += 1000 / 30; m.frame('pattern', t); }
  t += 100;
  const rSpike = m.frame('pattern', t);
  assert.equal(rSpike.newWorst, true);

  const s = m.stats();
  assert.equal(s.n, 100);
  assert.ok(Math.abs(s.worstFps - 10) < 0.01);
  assert.ok(Math.abs(s.p99Fps - 30) < 0.05);
  assert.ok(Math.abs(s.p95Fps - 60) < 0.1);
  assert.ok(Math.abs(s.medianFps - 60) < 0.1);
  assert.ok(s.worstFps <= s.p99Fps && s.p99Fps <= s.p95Fps && s.p95Fps <= s.medianFps);
});

test('breakStreak prevents idle gaps from recording while separate streams stay isolated', () => {
  const m = createLatencyMeter();
  m.frame('pattern', 100);
  m.frame('pattern', 116);
  m.frame('surface', 105);
  m.frame('surface', 113.333);
  assert.equal(m.stats().n, 2);

  m.breakStreak('pattern');
  // 2 seconds pass while idle; resuming pattern should not log a 2000ms pause
  m.frame('pattern', 2116);
  assert.equal(m.stats().n, 2);
  // Continuing pattern after resume logs the real delta
  m.frame('pattern', 2132);
  assert.equal(m.stats().n, 3);
  // Surface stream was unaffected by breakStreak('pattern')
  m.frame('surface', 121.666);
  assert.equal(m.stats().n, 4);
  assert.deepEqual(m.stats().byStream, { pattern: 2, surface: 2, pane: 0 });

  m.breakStreak();
  m.frame('surface', 3000);
  assert.equal(m.stats().n, 4);
});

test('maxGapMs filters extreme stalls while real scroll pauses are recorded', () => {
  const m = createLatencyMeter({ maxGapMs: 5000 });
  let t = 100;
  m.frame('pattern', t);
  t += 150;
  m.frame('pattern', t);
  t += 400;
  m.frame('pattern', t);
  t += 6000; // > maxGapMs, ignored
  m.frame('pattern', t);
  const s = m.stats();
  assert.equal(s.n, 2);
  assert.equal(s.worstMs, 400);
});

test('rolling capacity evicts old spikes and reset clears everything', () => {
  const m = createLatencyMeter({ capacity: 10 });
  let t = 0;
  m.frame('pattern', 100);
  t = 100 + 250; // spike at slot 0
  m.frame('pattern', t);
  assert.equal(m.stats().worstMs, 250);

  for (let i = 0; i < 10; i++) {
    t += 10;
    m.frame('pattern', t);
  }
  const s = m.stats();
  assert.equal(s.n, 10);
  assert.equal(s.total, 11);
  assert.equal(s.worstMs, 10);
  assert.equal(s.worstFps, 100);

  m.reset();
  assert.equal(m.stats().n, 0);
  assert.equal(m.stats().total, 0);
  assert.deepEqual(m.stats().byStream, { pattern: 0, surface: 0, pane: 0 });
  m.frame('pattern', t + 50);
  assert.equal(m.stats().n, 0);
});

test('60 Hz with ±1.2 ms jitter and 59.94 Hz quantize to 60 fps with 0 skips', () => {
  const m60 = createLatencyMeter();
  const opts60 = { hz: 60, div: 1 };
  let t = 1000;
  m60.frame('pattern', t, opts60);
  const deltas = [-1.2, 1.2, -0.8, 0.9, -1.1, 1.15, 0, 0.4];
  for (let i = 0; i < 40; i++) {
    t += 1000 / 60 + deltas[i % deltas.length];
    const r = m60.frame('pattern', t, opts60);
    assert.equal(r.skipSlots, 0);
    if (i > 0) assert.equal(r.newWorst, false);
  }
  const s60 = m60.stats();
  assert.equal(s60.n, 40);
  assert.equal(s60.skips, 0);
  assert.equal(s60.skipPct, 0);
  assert.equal(s60.skippedRefreshes, 0);
  assert.ok(Math.abs(s60.worstFps - 60) < 1e-9);
  assert.equal(fmtFps(s60.worstFps), '60');
  assert.ok(s60.rawWorstFps < 57);

  const m5994 = createLatencyMeter();
  const opts5994 = { hz: 59.94, div: 1 };
  t = 1000;
  m5994.frame('surface', t, opts5994);
  for (let i = 0; i < 30; i++) {
    t += 1000 / 59.94 + (i % 2 === 0 ? 0.9 : -0.9);
    const r = m5994.frame('surface', t, opts5994);
    assert.equal(r.skipSlots, 0);
  }
  const s5994 = m5994.stats();
  assert.equal(s5994.skips, 0);
  assert.equal(fmtFps(s5994.worstFps), '60');
  assert.equal(fmtFps(s5994.medianFps), '60');
});

test('120 Hz paced to 60 Hz with ±1.5 ms jitter quantizes to exact 60 fps and suppresses spurious newWorst', () => {
  const m = createLatencyMeter();
  const opts = { hz: 120, div: 2 };
  let t = 500;
  m.frame('pattern', t, opts);
  const jitter = [1.5, -1.5, 1.2, -1.1, 0.7, -0.9, 1.4, -1.3];
  for (let i = 0; i < 48; i++) {
    t += 1000 / 60 + jitter[i % jitter.length];
    const r = m.frame('pattern', t, opts);
    assert.equal(r.skipSlots, 0);
    if (i > 0) assert.equal(r.newWorst, false);
  }
  const s = m.stats();
  assert.equal(s.n, 48);
  assert.equal(s.skips, 0);
  assert.equal(s.skipPct, 0);
  assert.equal(s.skippedRefreshes, 0);
  assert.equal(fmtFps(s.worstFps), '60');
  assert.equal(fmtFps(s.p99Fps), '60');
  assert.equal(fmtFps(s.p95Fps), '60');
  assert.equal(fmtFps(s.medianFps), '60');
  assert.ok(s.rawWorstFps < 56);
});

test('120 Hz 1-vsync slip -> 40 fps (1 skip) and 60 Hz 1-frame skip -> 30 fps (1 skip)', () => {
  const m120 = createLatencyMeter();
  const opts120 = { hz: 120, div: 2 };
  let t = 1000;
  m120.frame('surface', t, opts120);
  for (let i = 0; i < 9; i++) {
    t += 1000 / 60;
    m120.frame('surface', t, opts120);
  }
  t += 25; // 3 refresh slots at 120 Hz => 1 vsync slip
  const slip = m120.frame('surface', t, opts120);
  assert.equal(slip.skipSlots, 1);
  assert.equal(slip.newWorst, true);

  const s120 = m120.stats();
  assert.equal(s120.n, 10);
  assert.equal(s120.skips, 1);
  assert.equal(s120.skipPct, 10);
  assert.equal(s120.skippedRefreshes, 1);
  assert.equal(s120.worstFps, 40);
  assert.equal(fmtFps(s120.worstFps), '40');

  const m60 = createLatencyMeter();
  const opts60 = { hz: 60, div: 1 };
  let t60 = 1000;
  m60.frame('pattern', t60, opts60);
  for (let i = 0; i < 9; i++) {
    t60 += 1000 / 60;
    m60.frame('pattern', t60, opts60);
  }
  t60 += 2000 / 60; // 1 full 60 Hz frame skip (= 2 half-frame 120 Hz slots)
  const skip60 = m60.frame('pattern', t60, opts60);
  assert.equal(skip60.skipSlots, 2);
  assert.equal(skip60.newWorst, true);

  const s60 = m60.stats();
  assert.equal(s60.skips, 1);
  assert.equal(s60.skippedRefreshes, 2);
  assert.ok(Math.abs(s60.worstFps - 30) < 1e-9);
  assert.equal(fmtFps(s60.worstFps), '30');

  // Same 33.33 ms 1-frame skip on 120 Hz paced to 60 Hz counts 2 skipped refresh slots => 30 fps
  t += 4000 / 120;
  const skip120 = m120.frame('surface', t, opts120);
  assert.equal(skip120.skipSlots, 2);
  assert.ok(Math.abs(m120.stats().worstFps - 30) < 1e-9);
  assert.equal(m120.stats().skips, 2);
  assert.equal(m120.stats().skippedRefreshes, 3);
});

test('60 Hz half-frame grid avoids 24.9/25.0 ms and 41.6/41.7 ms rounding cliffs', () => {
  const m = createLatencyMeter();
  const opts = { hz: 60, div: 1 };
  let t = 1000;
  m.frame('pattern', t, opts);

  // Jitter up to 18.2 ms stays 60 fps / 0 skips
  t += 18.2;
  const rOk = m.frame('pattern', t, opts);
  assert.equal(rOk.skipSlots, 0);
  assert.equal(fmtFps(m.stats().worstFps), '60');

  // Both 24.9 ms and 25.0 ms (single 120 Hz vsync slip) -> 40 fps / 1 skip slot
  for (const dt of [24.9, 25.0]) {
    const mc = createLatencyMeter();
    mc.frame('pattern', 1000, opts);
    const r = mc.frame('pattern', 1000 + dt, opts);
    assert.equal(r.skipSlots, 1);
    assert.equal(fmtFps(mc.stats().worstFps), '40');
  }

  // Both 41.6 ms and 41.7 ms (5 half-frame slots) -> 24 fps / 3 skip slots
  for (const dt of [41.6, 41.7]) {
    const mc = createLatencyMeter();
    mc.frame('pattern', 1000, opts);
    const r = mc.frame('pattern', 1000 + dt, opts);
    assert.equal(r.skipSlots, 3);
    assert.equal(fmtFps(mc.stats().worstFps), '24');
  }
});

test('native 120 Hz -> 120 fps with 0 skips and rolling window evicts old skips', () => {
  const m = createLatencyMeter({ capacity: 10 });
  const opts = { hz: 120, div: 1 };
  let t = 1000;
  m.frame('surface', t, opts);
  t += 1000 / 60; // 1 native refresh skip
  const rSkip = m.frame('surface', t, opts);
  assert.equal(rSkip.skipSlots, 1);
  assert.ok(Math.abs(m.stats().worstFps - 60) < 1e-9);
  assert.equal(m.stats().skips, 1);

  for (let i = 0; i < 10; i++) {
    t += 1000 / 120 + (i % 2 === 0 ? 0.6 : -0.6);
    const r = m.frame('surface', t, opts);
    assert.equal(r.skipSlots, 0);
  }
  const s = m.stats();
  assert.equal(s.n, 10);
  assert.equal(s.skips, 0);
  assert.equal(s.skipPct, 0);
  assert.equal(s.skippedRefreshes, 0);
  assert.ok(Math.abs(s.worstFps - 120) < 1e-9);
  assert.equal(fmtFps(s.worstFps), '120');
});

// His ask of Fri 4 Dec 2026: "Right now, it shows three different FPS settings. Maybe just keep a single FPS and then
// the skips." The one rate is how many frames a second the last frames came at.
test('recentFps: the rate of the last frames, 59 after one skipped refresh and the device\'s own rate when it is slow', () => {
  const m = createLatencyMeter({ recent: 60 });
  const T = 1000 / 60;
  let t = 100;
  m.frame('pattern', t);
  for (let i = 0; i < 30; i++) { t += T; m.frame('pattern', t, { hz: 60, div: 1 }); }
  let st = m.stats();
  assert.equal(st.recentN, 30, 'fewer frames than the window: all of them');
  assert.equal(fmtFps(st.recentFps), '60');
  for (let i = 0; i < 100; i++) { t += T; m.frame('pattern', t, { hz: 60, div: 1 }); }
  t += 2 * T; m.frame('pattern', t, { hz: 60, div: 1 });          // (one refresh skipped)
  st = m.stats();
  assert.equal(st.recentN, 60);
  assert.equal(fmtFps(st.recentFps), '59', '60 intervals in 61 refreshes');
  for (let i = 0; i < 60; i++) { t += T; m.frame('pattern', t, { hz: 60, div: 1 }); }
  assert.equal(fmtFps(m.stats().recentFps), '60', 'and 60 again once the skip is a second old');
  for (let i = 0; i < 60; i++) { t += 2 * T; m.frame('pattern', t, { hz: 60, div: 1 }); }
  assert.equal(fmtFps(m.stats().recentFps), '30', 'a device that draws every second refresh reads 30');
  // (the ring has gone round: the last frames are still the last)
  const small = createLatencyMeter({ capacity: 8, recent: 4 });
  let u = 50;
  small.frame('pattern', u);
  for (let i = 0; i < 20; i++) { u += i < 16 ? 10 : 20; small.frame('pattern', u); }
  assert.equal(small.stats().recentN, 4);
  assert.ok(Math.abs(small.stats().recentFps - 50) < 1e-9, 'four intervals of 20 ms');
  small.reset();
  assert.equal(small.stats().recentFps, 0);
});
