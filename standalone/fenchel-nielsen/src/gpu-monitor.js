// gpu-monitor.js — Lightweight WebGL2 frame timer & non-blocking fenceSync queue-depth monitor.
// Detects both single-GPU shader overruns (EXT_disjoint_timer_query_webgl2) and cross-tab/cross-window
// GPU command-queue contention (gl.fenceSync + gl.flush polled via non-blocking clientWaitSync(..., 0, 0)).

const GPU_QUERY_RING_SIZE = 4;
const GPU_MS_HISTORY_SIZE = 64;

function defaultNow() {
  return (typeof performance !== 'undefined' && typeof performance.now === 'function')
    ? performance.now()
    : Date.now();
}

/**
 * Track GPU command-queue depth across frames using a bounded ring of WebGL2 fence syncs.
 * Never blocks: polls with timeout `0`, calls `gl.flush()` once on push so the fence enters
 * the GPU stream immediately, and prunes stale syncs after idle/hidden gaps.
 */
export function createGpuFenceTracker(targetGl, { maxInFlight = 12, staleMs = 1000, now = defaultNow } = {}) {
  const cap = Math.max(2, Math.round(maxInFlight) || 12);
  const ring = Array.from({ length: cap }, () => ({ sync: null, submittedAt: 0 }));
  let gl = targetGl || null;
  let head = 0;
  let count = 0;
  let fenceSeq = 0;
  let lastInFlight = 0;
  let lastQueueMs = 0;
  let queueMsMax = 0;

  function canSync(g = gl) {
    return !!(
      g
      && typeof g.fenceSync === 'function'
      && typeof g.clientWaitSync === 'function'
      && typeof g.SYNC_GPU_COMMANDS_COMPLETE === 'number'
    );
  }

  function deleteSyncSafe(g, sync) {
    if (!g || !sync || typeof g.deleteSync !== 'function') return;
    try { g.deleteSync(sync); } catch { /* ignore */ }
  }

  function poll(tNow = now()) {
    if (!canSync()) {
      lastInFlight = 0;
      lastQueueMs = 0;
      return { inFlight: 0, queueMs: 0 };
    }
    while (count > 0) {
      const slot = ring[head];
      let st = gl.WAIT_FAILED;
      try {
        st = gl.clientWaitSync(slot.sync, 0, 0);
      } catch {
        st = gl.WAIT_FAILED;
      }
      const retired = st === gl.ALREADY_SIGNALED
        || st === gl.CONDITION_SATISFIED
        || st === gl.WAIT_FAILED;
      const stale = (tNow - slot.submittedAt) > staleMs;
      if (!retired && !stale) break;
      deleteSyncSafe(gl, slot.sync);
      slot.sync = null;
      slot.submittedAt = 0;
      head = (head + 1) % cap;
      count -= 1;
    }
    lastInFlight = count;
    lastQueueMs = count > 0 ? Math.max(0, tNow - ring[head].submittedAt) : 0;
    if (lastQueueMs > queueMsMax) queueMsMax = lastQueueMs;
    return { inFlight: lastInFlight, queueMs: lastQueueMs };
  }

  function push(tNow = now()) {
    if (!canSync()) return false;
    let sync = null;
    try {
      sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    } catch {
      sync = null;
    }
    if (!sync) return false;
    try {
      if (typeof gl.flush === 'function') gl.flush();
    } catch { /* ignore */ }
    if (count >= cap) {
      const oldest = ring[head];
      deleteSyncSafe(gl, oldest.sync);
      oldest.sync = null;
      oldest.submittedAt = 0;
      head = (head + 1) % cap;
      count -= 1;
    }
    const idx = (head + count) % cap;
    ring[idx].sync = sync;
    ring[idx].submittedAt = tNow;
    count += 1;
    fenceSeq += 1;
    return true;
  }

  function reset() {
    for (let i = 0; i < cap; i++) {
      if (ring[i].sync) deleteSyncSafe(gl, ring[i].sync);
      ring[i].sync = null;
      ring[i].submittedAt = 0;
    }
    head = 0;
    count = 0;
    fenceSeq = 0;
    lastInFlight = 0;
    lastQueueMs = 0;
    queueMsMax = 0;
  }

  function onContextLost() {
    for (let i = 0; i < cap; i++) {
      ring[i].sync = null;
      ring[i].submittedAt = 0;
    }
    head = 0;
    count = 0;
    lastInFlight = 0;
    lastQueueMs = 0;
    queueMsMax = 0;
    gl = null;
  }

  function reinit(newGl) {
    if (gl && gl !== newGl) reset();
    else onContextLost();
    gl = newGl || null;
    fenceSeq = 0;
    queueMsMax = 0;
  }

  function stats() {
    return {
      inFlight: lastInFlight,
      queueMs: lastQueueMs,
      queueMsMax,
      fenceSeq,
    };
  }

  return {
    poll,
    push,
    reset,
    onContextLost,
    reinit,
    stats,
  };
}

/**
 * Re-entrant WebGL2 frame GPU timer + fence-queue monitor for non-fluid WebGL2 renderers
 * (`chain-gl` / `domain-gl` / `sphere-gl`). Nested calls (e.g. `domain-gl` -> `chain-gl`)
 * coalesce into a single frame measurement and a single fence per rendered frame.
 */
export function createGpuFrameMonitor(targetGl, { source = 'chain-gl', now = defaultNow } = {}) {
  let gl = null;
  let timerExt = null;
  const queries = new Array(GPU_QUERY_RING_SIZE).fill(null);
  const queryInFlight = new Array(GPU_QUERY_RING_SIZE).fill(false);
  let queryWriteIdx = 0;
  let queryActive = false;

  const msRing = new Float64Array(GPU_MS_HISTORY_SIZE);
  const msSort = new Float64Array(GPU_MS_HISTORY_SIZE);
  let msCount = 0;
  let msHead = 0;
  let lastGpuMs = 0;
  let lastGpuMsP95 = 0;
  let lastGpuMsMax = 0;
  let gpuSampleSeq = 0;

  let depth = 0;
  let frameDrew = false;
  let frameInFlight = 0;
  let frameQueueMs = 0;
  let renderW = 0;
  let renderH = 0;

  const fence = createGpuFenceTracker(targetGl, { now });

  const metricsScratch = {
    source,
    gpuMs: 0,
    gpuMsP95: 0,
    gpuMsMax: 0,
    gpuSampleSeq: 0,
    gpuInFlight: 0,
    gpuQueueMs: 0,
    gpuQueueMsMax: 0,
    gpuFenceSeq: 0,
    fboPasses: 0,
    drawCalls: 0,
    renderW: 0,
    renderH: 0,
    simRes: 0,
    dyeRes: 0,
    childActive: false,
    childRes: 0,
    cuspCount: 0,
    bloomLevels: 0,
    shutTaps: 0,
    compiledThisFrame: 0,
    fboAllocThisFrame: 0,
    totalCompiles: 0,
    totalFboAllocs: 0,
  };

  function initTimer(g) {
    gl = g || null;
    queryActive = false;
    queryWriteIdx = 0;
    for (let i = 0; i < GPU_QUERY_RING_SIZE; i++) {
      queries[i] = null;
      queryInFlight[i] = false;
    }
    timerExt = (gl && typeof gl.getExtension === 'function')
      ? gl.getExtension('EXT_disjoint_timer_query_webgl2')
      : null;
    if (
      timerExt
      && typeof gl.createQuery === 'function'
      && typeof gl.beginQuery === 'function'
      && typeof gl.endQuery === 'function'
      && typeof gl.getQueryParameter === 'function'
      && typeof timerExt.TIME_ELAPSED_EXT === 'number'
    ) {
      try {
        for (let i = 0; i < GPU_QUERY_RING_SIZE; i++) {
          queries[i] = gl.createQuery();
        }
      } catch {
        timerExt = null;
      }
    } else {
      timerExt = null;
    }
  }

  function pollTimerRing() {
    if (!gl || !timerExt || !gl.QUERY_RESULT_AVAILABLE || !gl.QUERY_RESULT) return;
    const disjoint = typeof timerExt.GPU_DISJOINT_EXT === 'number'
      ? !!gl.getParameter(timerExt.GPU_DISJOINT_EXT)
      : false;
    if (disjoint) {
      for (let i = 0; i < GPU_QUERY_RING_SIZE; i++) queryInFlight[i] = false;
      return;
    }
    let updated = false;
    for (let i = 0; i < GPU_QUERY_RING_SIZE; i++) {
      if (!queryInFlight[i] || !queries[i]) continue;
      let avail = false;
      try { avail = !!gl.getQueryParameter(queries[i], gl.QUERY_RESULT_AVAILABLE); } catch { avail = false; }
      if (!avail) continue;
      let ns = -1;
      try { ns = gl.getQueryParameter(queries[i], gl.QUERY_RESULT); } catch { ns = -1; }
      queryInFlight[i] = false;
      if (Number.isFinite(ns) && ns >= 0) {
        const ms = ns * 1e-6;
        if (ms <= 5000) {
          lastGpuMs = ms;
          gpuSampleSeq += 1;
          msRing[msHead] = ms;
          msHead = (msHead + 1) % GPU_MS_HISTORY_SIZE;
          if (msCount < GPU_MS_HISTORY_SIZE) msCount += 1;
          updated = true;
        }
      }
    }
    if (updated && msCount > 0) {
      let mx = 0;
      for (let k = 0; k < msCount; k++) {
        const v = msRing[k];
        msSort[k] = v;
        if (v > mx) mx = v;
      }
      for (let a = 1; a < msCount; a++) {
        const key = msSort[a];
        let b = a - 1;
        while (b >= 0 && msSort[b] > key) {
          msSort[b + 1] = msSort[b];
          b -= 1;
        }
        msSort[b + 1] = key;
      }
      const p95Idx = Math.min(msCount - 1, Math.floor((msCount - 1) * 0.95));
      lastGpuMsP95 = msSort[p95Idx];
      lastGpuMsMax = mx;
    }
  }

  function syncScratch(drew) {
    const fst = fence.stats();
    metricsScratch.source = source;
    metricsScratch.gpuMs = +lastGpuMs.toFixed(3);
    metricsScratch.gpuMsP95 = +lastGpuMsP95.toFixed(3);
    metricsScratch.gpuMsMax = +lastGpuMsMax.toFixed(3);
    metricsScratch.gpuSampleSeq = gpuSampleSeq;
    metricsScratch.gpuInFlight = frameInFlight;
    metricsScratch.gpuQueueMs = +frameQueueMs.toFixed(2);
    metricsScratch.gpuQueueMsMax = +fst.queueMsMax.toFixed(2);
    metricsScratch.gpuFenceSeq = fst.fenceSeq;
    metricsScratch.fboPasses = drew ? 1 : 0;
    metricsScratch.drawCalls = drew ? 1 : 0;
    metricsScratch.renderW = renderW;
    metricsScratch.renderH = renderH;
  }

  function beginFrame(wPx = 0, hPx = 0, tNow = now()) {
    if (Number.isFinite(wPx) && wPx > 0) renderW = Math.round(wPx);
    if (Number.isFinite(hPx) && hPx > 0) renderH = Math.round(hPx);
    depth += 1;
    if (depth > 1) return;
    frameDrew = false;
    pollTimerRing();
    const fs = fence.poll(tNow);
    frameInFlight = fs.inFlight;
    frameQueueMs = fs.queueMs;
    if (gl && timerExt && !queryActive && !queryInFlight[queryWriteIdx] && queries[queryWriteIdx]) {
      try {
        gl.beginQuery(timerExt.TIME_ELAPSED_EXT, queries[queryWriteIdx]);
        queryActive = true;
      } catch {
        queryActive = false;
      }
    }
  }

  function endFrame(drew = true, tNow = now()) {
    if (drew) frameDrew = true;
    if (depth <= 0) return;
    depth -= 1;
    if (depth > 0) return;
    if (gl && timerExt && queryActive) {
      try {
        gl.endQuery(timerExt.TIME_ELAPSED_EXT);
        queryInFlight[queryWriteIdx] = true;
        queryWriteIdx = (queryWriteIdx + 1) % GPU_QUERY_RING_SIZE;
      } catch { /* ignore */ }
      queryActive = false;
    }
    pollTimerRing();
    if (frameDrew) fence.push(tNow);
    syncScratch(frameDrew);
  }

  function onContextLost() {
    depth = 0;
    frameDrew = false;
    queryActive = false;
    timerExt = null;
    for (let i = 0; i < GPU_QUERY_RING_SIZE; i++) {
      queries[i] = null;
      queryInFlight[i] = false;
    }
    frameInFlight = 0;
    frameQueueMs = 0;
    fence.onContextLost();
    gl = null;
    syncScratch(false);
  }

  function reset() {
    depth = 0;
    frameDrew = false;
    queryActive = false;
    for (let i = 0; i < GPU_QUERY_RING_SIZE; i++) queryInFlight[i] = false;
    msCount = 0;
    msHead = 0;
    lastGpuMs = 0;
    lastGpuMsP95 = 0;
    lastGpuMsMax = 0;
    gpuSampleSeq = 0;
    frameInFlight = 0;
    frameQueueMs = 0;
    fence.reset();
    syncScratch(false);
  }

  function reinit(newGl) {
    reset();
    initTimer(newGl);
    fence.reinit(newGl);
  }

  initTimer(targetGl);

  return {
    beginFrame,
    endFrame,
    onContextLost,
    reinit,
    reset,
    getMetrics: () => metricsScratch,
  };
}
