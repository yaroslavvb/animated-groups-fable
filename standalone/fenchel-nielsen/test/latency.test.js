import test from 'node:test';
import assert from 'node:assert/strict';
import { createLatencyMeter, fmtFps, fmtMs } from '../src/latency.js';

test('fmtFps and fmtMs format empty, integer, and sub-10 fps values cleanly', () => {
  assert.equal(fmtFps(0), '—');
  assert.equal(fmtFps(-5), '—');
  assert.equal(fmtFps(NaN), '—');
  assert.equal(fmtFps(120), '120');
  assert.equal(fmtFps(59.8), '60');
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
    worstFps: 0, p99Fps: 0, p95Fps: 0, medianFps: 0,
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
