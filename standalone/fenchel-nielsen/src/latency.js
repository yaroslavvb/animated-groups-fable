// latency.js — Zero-allocation rolling frame-interval tracker for scroll/drag latency inspection.
//
// Tracks active motion frame intervals (ms) across independent render streams (pattern, surface, pane)
// and reports reciprocals in fps for worst, 1% (p99), 5% (p95), and median delays.

/** Format a frames-per-second value cleanly for display. */
export function fmtFps(fps) {
  if (!(fps > 0)) return '—';
  return fps >= 10 ? String(Math.round(fps)) : fps.toFixed(1);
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
export function createLatencyMeter({ capacity = 300, maxGapMs = 5000 } = {}) {
  const buf = new Float64Array(capacity);
  const scratch = new Float64Array(capacity);
  const streams = { pattern: 0, surface: 0, pane: 0 };
  const streamCounts = { pattern: 0, surface: 0, pane: 0 };

  let head = 0;
  let count = 0;
  let total = 0;
  let peakMs = 0;

  function frame(stream, t) {
    if (!Number.isFinite(t) || t <= 0) return { dt: 0, newWorst: false };
    const prev = streams[stream] || 0;
    streams[stream] = t;
    if (prev > 0) {
      const dt = t - prev;
      if (dt > 0.5 && dt <= maxGapMs) {
        buf[head] = dt;
        head = (head + 1) % capacity;
        if (count < capacity) count++;
        total++;
        if (streamCounts[stream] !== undefined) streamCounts[stream]++;
        else streamCounts[stream] = 1;
        const newWorst = dt > peakMs;
        if (newWorst) peakMs = dt;
        return { dt, newWorst };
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
    for (const k of Object.keys(streamCounts)) streamCounts[k] = 0;
    breakStreak();
  }

  function stats() {
    if (count === 0) {
      return {
        n: 0, total: 0,
        byStream: { ...streamCounts },
        worstMs: 0, p99Ms: 0, p95Ms: 0, medianMs: 0,
        worstFps: 0, p99Fps: 0, p95Fps: 0, medianFps: 0,
      };
    }
    const s = scratch.subarray(0, count);
    s.set(buf.subarray(0, count));
    s.sort();

    const worstMs = s[count - 1];
    const p99Ms = s[Math.max(0, Math.min(count - 1, Math.ceil(count * 0.99) - 1))];
    const p95Ms = s[Math.max(0, Math.min(count - 1, Math.ceil(count * 0.95) - 1))];
    const medianMs = (count & 1) ? s[(count - 1) >> 1] : 0.5 * (s[(count >> 1) - 1] + s[count >> 1]);
    peakMs = worstMs;

    return {
      n: count,
      total,
      byStream: { ...streamCounts },
      worstMs,
      p99Ms,
      p95Ms,
      medianMs,
      worstFps: 1000 / worstMs,
      p99Fps: 1000 / p99Ms,
      p95Fps: 1000 / p95Ms,
      medianFps: 1000 / medianMs,
    };
  }

  return { frame, breakStreak, reset, stats };
}
