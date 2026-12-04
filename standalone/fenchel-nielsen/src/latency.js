// latency.js — Zero-allocation rolling frame-interval tracker for scroll/drag latency inspection.
//
// Tracks active motion frame intervals (ms) across independent render streams (pattern, surface, pane)
// and reports skip-quantized reciprocals in fps for worst, 1% (p99), 5% (p95), and median delays, and
// `recentFps`: how many frames a second the last frames came at (the one rate on the page's meter).

/** Format a frames-per-second value cleanly for display. */
export function fmtFps(fps) {
  if (!(fps > 0)) return '—';
  return fps >= 10 - 1e-6 ? String(Math.round(fps)) : fps.toFixed(1);
}

/** Format a frame delay in milliseconds for tooltips / aria labels. */
export function fmtMs(ms) {
  if (!(ms > 0)) return '—';
  return ms.toFixed(1) + ' ms';
}

/**
 * Create a rolling frame-interval meter with fixed pre-allocated buffers (zero heap allocations
 * on hot animation frames).
 */
export function createLatencyMeter({ capacity = 300, maxGapMs = 5000, recent = 60 } = {}) {
  const buf = new Float64Array(capacity);
  const effBuf = new Float64Array(capacity);
  const skipBuf = new Uint16Array(capacity);
  const scratch = new Float64Array(capacity);
  const effScratch = new Float64Array(capacity);
  const streams = { pattern: 0, surface: 0, pane: 0 };
  const streamCounts = { pattern: 0, surface: 0, pane: 0 };

  let head = 0;
  let count = 0;
  let total = 0;
  let peakMs = 0;
  let peakEffMs = 0;

  function frame(stream, t, opts = null) {
    if (!Number.isFinite(t) || t <= 0) return { dt: 0, newWorst: false };
    const prev = streams[stream] || 0;
    streams[stream] = t;
    if (prev > 0) {
      const dt = t - prev;
      if (dt > 0.5 && dt <= maxGapMs) {
        let effMs = dt;
        let skipSlots = 0;
        if (opts && Number.isFinite(opts.hz) && opts.hz > 0) {
          const hz = opts.hz;
          const div = Math.max(1, Math.round(opts.div || 1));
          // On 60 Hz streams (e.g. Android Chrome on a 120 Hz LTPO panel), single-vsync slips
          // land at odd multiples of 8.33 ms (24.9–25.0 ms = 40 fps, 41.6–41.7 ms = 24 fps).
          // Quantize on the 120 Hz half-frame grid so 24.9/25.0 ms doesn't cliff between 60 and 30 fps.
          const gridHz = hz < 100 ? hz * 2 : hz;
          const gridDiv = hz < 100 ? div * 2 : div;
          const slotMs = 1000 / gridHz;
          const rawTicks = Math.max(1, Math.round(dt / slotMs));
          const effTicks = Math.max(gridDiv, rawTicks);
          effMs = (effTicks * 1000) / gridHz;
          skipSlots = Math.max(0, rawTicks - gridDiv);
        }
        buf[head] = dt;
        effBuf[head] = effMs;
        skipBuf[head] = skipSlots;
        head = (head + 1) % capacity;
        if (count < capacity) count++;
        total++;
        if (streamCounts[stream] !== undefined) streamCounts[stream]++;
        else streamCounts[stream] = 1;
        if (dt > peakMs) peakMs = dt;
        const newWorst = effMs > peakEffMs;
        if (newWorst) peakEffMs = effMs;
        return { dt, effMs, skipSlots, newWorst };
      }
    }
    return { dt: 0, newWorst: false };
  }

  function breakStreak(stream) {
    if (stream !== undefined) {
      streams[stream] = 0;
      return;
    }
    for (const k of Object.keys(streams)) streams[k] = 0;
  }

  function reset() {
    head = 0;
    count = 0;
    total = 0;
    peakMs = 0;
    peakEffMs = 0;
    for (const k of Object.keys(streamCounts)) streamCounts[k] = 0;
    breakStreak();
  }

  function stats() {
    if (count === 0) {
      return {
        n: 0, total: 0,
        byStream: { ...streamCounts },
        worstMs: 0, p99Ms: 0, p95Ms: 0, medianMs: 0,
        worstEffMs: 0, p99EffMs: 0, p95EffMs: 0, medianEffMs: 0,
        worstFps: 0, p99Fps: 0, p95Fps: 0, medianFps: 0,
        rawWorstFps: 0, rawP99Fps: 0, rawP95Fps: 0, rawMedianFps: 0,
        recentFps: 0, recentN: 0,
        skips: 0, skipPct: 0, skippedRefreshes: 0,
      };
    }
    // the rate of the frames just drawn: how many a second the last `recent` intervals came at (a second of
    // motion at 60 frames a second). The intervals as they were, not set on the grid: 59 after one skipped refresh.
    const recentN = Math.min(count, Math.max(1, recent));
    let recentSum = 0;
    for (let i = 1; i <= recentN; i++) recentSum += buf[(head - i + capacity) % capacity];
    const recentFps = recentSum > 0 ? (1000 * recentN) / recentSum : 0;
    const s = scratch.subarray(0, count);
    s.set(buf.subarray(0, count));
    s.sort();

    const e = effScratch.subarray(0, count);
    e.set(effBuf.subarray(0, count));
    e.sort();

    const p99Idx = Math.max(0, Math.min(count - 1, Math.ceil(count * 0.99) - 1));
    const p95Idx = Math.max(0, Math.min(count - 1, Math.ceil(count * 0.95) - 1));
    const mid = count >> 1;

    const worstMs = s[count - 1];
    const p99Ms = s[p99Idx];
    const p95Ms = s[p95Idx];
    const medianMs = (count & 1) ? s[mid] : 0.5 * (s[mid - 1] + s[mid]);

    const worstEffMs = e[count - 1];
    const p99EffMs = e[p99Idx];
    const p95EffMs = e[p95Idx];
    const medianEffMs = (count & 1) ? e[mid] : 0.5 * (e[mid - 1] + e[mid]);

    peakMs = worstMs;
    peakEffMs = worstEffMs;

    let skips = 0;
    let skippedRefreshes = 0;
    for (let i = 0; i < count; i++) {
      const sk = skipBuf[i];
      if (sk > 0) {
        skips++;
        skippedRefreshes += sk;
      }
    }

    return {
      n: count,
      total,
      byStream: { ...streamCounts },
      worstMs,
      p99Ms,
      p95Ms,
      medianMs,
      worstEffMs,
      p99EffMs,
      p95EffMs,
      medianEffMs,
      worstFps: 1000 / worstEffMs,
      p99Fps: 1000 / p99EffMs,
      p95Fps: 1000 / p95EffMs,
      medianFps: 1000 / medianEffMs,
      rawWorstFps: 1000 / worstMs,
      rawP99Fps: 1000 / p99Ms,
      rawP95Fps: 1000 / p95Ms,
      rawMedianFps: 1000 / medianMs,
      recentFps,
      recentN,
      skips,
      skipPct: count ? (100 * skips) / count : 0,
      skippedRefreshes,
    };
  }

  return { frame, breakStreak, reset, stats };
}
