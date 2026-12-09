// gpu-monitor.js — Lightweight WebGL2 frame timer, GL counter hooks, & non-blocking fenceSync queue-depth monitor.
// Detects both single-GPU shader overruns (EXT_disjoint_timer_query_webgl2) and cross-tab/cross-window
// GPU command-queue contention (gl.fenceSync + gl.flush polled via non-blocking clientWaitSync(..., 0, 0)).
// Supports both `chain-gl` (`createChainGpuTimer` / `beginFrame`/`endFrame`) and `fluid-gl`
// (`beginGpuFrameCounters` / `snapshot`) lifecycles.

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

const HOOK_STATE_PROP = '__fnGpuMonitorHooks';

/**
 * Re-entrant WebGL2 frame GPU timer, GL call counter, and fence-queue monitor for both
 * `chain-gl`/`domain-gl`/`sphere-gl` and `fluid-gl`. Nested `beginFrame`/`endFrame` calls
 * coalesce into a single frame measurement and fence push, while `beginGpuFrameCounters` +
 * `snapshot(fromRender)` supports split `step()` -> `render()` frames.
 */
export function createGpuFrameMonitor(targetGl, {
  source = 'chain-gl',
  everyNthMoving = 1,
  ringSize = GPU_QUERY_RING_SIZE,
  historySize = GPU_MS_HISTORY_SIZE,
  getDims = null,
  getRenderSize = null,
  getMeta = null,
  now = defaultNow,
  maxInFlight = 12,
  staleMs = 1000,
  installGlHooks = true,
  strictDrawCounts = false,
} = {}) {
  const qSize = Math.max(1, ringSize | 0);
  const hSize = Math.max(4, historySize | 0);
  const stride = Math.max(1, everyNthMoving | 0);
  const resolveDims = typeof getDims === 'function' ? getDims : (typeof getRenderSize === 'function' ? getRenderSize : null);

  let gl = null;
  let timerExt = null;
  const queries = new Array(qSize).fill(null);
  const queryInFlight = new Array(qSize).fill(false);
  let queryWriteIdx = 0;
  let queryActive = false;

  const msRing = new Float64Array(hSize);
  const msSort = new Float64Array(hSize);
  let msCount = 0;
  let msHead = 0;
  let lastGpuMs = 0;
  let lastGpuMsP95 = 0;
  let lastGpuMsMax = 0;
  let gpuSampleSeq = 0;
  let movingQueryTick = 0;

  let depth = 0;
  let frameDrew = false;
  let frameCountersActive = false;
  let frameInFlight = 0;
  let frameQueueMs = 0;
  let renderW = 0;
  let renderH = 0;

  let gpuBoundFbo = null;
  let frameFboPasses = 0;
  let frameDrawCalls = 0;
  let frameCompiles = 0;
  let frameFboAllocs = 0;
  let totalCompilesCount = 0;
  let totalFboAllocsCount = 0;

  const fence = createGpuFenceTracker(targetGl, { maxInFlight, staleMs, now });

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

  const hookSink = {
    onBindFbo(fb) {
      gpuBoundFbo = fb || null;
    },
    onDraw() {
      frameDrawCalls += 1;
      if (gpuBoundFbo !== null) frameFboPasses += 1;
    },
    onCompile() {
      frameCompiles += 1;
      totalCompilesCount += 1;
    },
    onFboAlloc() {
      frameFboAllocs += 1;
      totalFboAllocsCount += 1;
    },
  };

  function installHooks(g) {
    if (!installGlHooks || !g) return;
    gpuBoundFbo = null;
    if (g[HOOK_STATE_PROP]) {
      g[HOOK_STATE_PROP].sink = hookSink;
      return;
    }
    const originals = {};
    const state = { sink: hookSink, originals };
    Object.defineProperty(g, HOOK_STATE_PROP, {
      value: state,
      configurable: true,
      writable: true,
    });

    if (typeof g.bindFramebuffer === 'function') {
      originals.bindFramebuffer = g.bindFramebuffer;
      g.bindFramebuffer = function (target, framebuffer) {
        if (
          target === g.FRAMEBUFFER
          || target === g.DRAW_FRAMEBUFFER
          || (g.FRAMEBUFFER === undefined && g.DRAW_FRAMEBUFFER === undefined)
        ) {
          state.sink.onBindFbo(framebuffer || null);
        }
        return originals.bindFramebuffer.call(this, target, framebuffer);
      };
    }

    for (const drawName of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
      if (typeof g[drawName] === 'function') {
        const origDraw = g[drawName];
        originals[drawName] = origDraw;
        g[drawName] = function () {
          state.sink.onDraw();
          return origDraw.apply(this, arguments);
        };
      }
    }

    if (typeof g.linkProgram === 'function') {
      originals.linkProgram = g.linkProgram;
      g.linkProgram = function () {
        state.sink.onCompile();
        return originals.linkProgram.apply(this, arguments);
      };
    } else if (typeof g.compileShader === 'function') {
      originals.compileShader = g.compileShader;
      g.compileShader = function () {
        state.sink.onCompile();
        return originals.compileShader.apply(this, arguments);
      };
    }

    if (typeof g.createFramebuffer === 'function') {
      originals.createFramebuffer = g.createFramebuffer;
      g.createFramebuffer = function () {
        state.sink.onFboAlloc();
        return originals.createFramebuffer.apply(this, arguments);
      };
    }
  }

  function uninstallHooks(g) {
    if (!g || !g[HOOK_STATE_PROP]) return;
    const state = g[HOOK_STATE_PROP];
    if (state.sink !== hookSink) return;
    for (const [name, fn] of Object.entries(state.originals)) {
      g[name] = fn;
    }
    delete g[HOOK_STATE_PROP];
  }

  function deleteQueriesSafe(g) {
    if (!g || typeof g.deleteQuery !== 'function') return;
    for (let i = 0; i < qSize; i++) {
      if (queries[i]) {
        try { g.deleteQuery(queries[i]); } catch { /* ignore */ }
      }
      queries[i] = null;
      queryInFlight[i] = false;
    }
  }

  function initTimer(g) {
    gl = g || null;
    queryActive = false;
    queryWriteIdx = 0;
    for (let i = 0; i < qSize; i++) {
      queries[i] = null;
      queryInFlight[i] = false;
    }
    installHooks(gl);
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
        for (let i = 0; i < qSize; i++) {
          queries[i] = gl.createQuery();
        }
      } catch {
        timerExt = null;
      }
    } else {
      timerExt = null;
    }
  }

  function poll() {
    if (!gl || !timerExt || !gl.QUERY_RESULT_AVAILABLE || !gl.QUERY_RESULT) return false;
    const disjoint = typeof timerExt.GPU_DISJOINT_EXT === 'number'
      ? !!gl.getParameter(timerExt.GPU_DISJOINT_EXT)
      : false;
    if (disjoint) {
      for (let i = 0; i < qSize; i++) queryInFlight[i] = false;
      return false;
    }
    let updated = false;
    for (let i = 0; i < qSize; i++) {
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
          msHead = (msHead + 1) % hSize;
          if (msCount < hSize) msCount += 1;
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
    return updated;
  }

  function syncScratch(drew, metaOverride = null) {
    const fst = fence.stats();
    const dims = resolveDims ? resolveDims() : null;
    const meta = metaOverride || (typeof getMeta === 'function' ? getMeta() : null);
    const w = dims && dims.w > 0 ? Math.round(dims.w) : (meta && meta.renderW > 0 ? Math.round(meta.renderW) : renderW);
    const h = dims && dims.h > 0 ? Math.round(dims.h) : (meta && meta.renderH > 0 ? Math.round(meta.renderH) : renderH);
    const useHookedDraws = strictDrawCounts || frameDrawCalls > 0 || frameFboPasses > 0;

    metricsScratch.source = (meta && meta.source) || source;
    metricsScratch.gpuMs = +lastGpuMs.toFixed(3);
    metricsScratch.gpuMsP95 = +lastGpuMsP95.toFixed(3);
    metricsScratch.gpuMsMax = +lastGpuMsMax.toFixed(3);
    metricsScratch.gpuSampleSeq = gpuSampleSeq;
    metricsScratch.gpuInFlight = frameInFlight;
    metricsScratch.gpuQueueMs = +frameQueueMs.toFixed(2);
    metricsScratch.gpuQueueMsMax = +fst.queueMsMax.toFixed(2);
    metricsScratch.gpuFenceSeq = fst.fenceSeq;
    metricsScratch.fboPasses = useHookedDraws ? frameFboPasses : (drew ? 1 : 0);
    metricsScratch.drawCalls = useHookedDraws ? frameDrawCalls : (drew ? 1 : 0);
    metricsScratch.renderW = w;
    metricsScratch.renderH = h;
    metricsScratch.simRes = meta && Number.isFinite(meta.simRes) && meta.simRes > 0 ? meta.simRes : 0;
    metricsScratch.dyeRes = meta && Number.isFinite(meta.dyeRes) && meta.dyeRes > 0 ? meta.dyeRes : 0;
    metricsScratch.childActive = !!(meta && meta.childActive);
    metricsScratch.childRes = meta && Number.isFinite(meta.childRes) && meta.childRes > 0 ? meta.childRes : 0;
    metricsScratch.cuspCount = meta && Number.isFinite(meta.cuspCount) && meta.cuspCount > 0 ? meta.cuspCount : 0;
    metricsScratch.bloomLevels = meta && Number.isFinite(meta.bloomLevels) && meta.bloomLevels > 0 ? meta.bloomLevels : 0;
    metricsScratch.shutTaps = meta && Number.isFinite(meta.shutTaps) && meta.shutTaps > 0 ? meta.shutTaps : 0;
    metricsScratch.compiledThisFrame = frameCompiles;
    metricsScratch.fboAllocThisFrame = frameFboAllocs;
    metricsScratch.totalCompiles = totalCompilesCount;
    metricsScratch.totalFboAllocs = totalFboAllocsCount;
    return metricsScratch;
  }

  function startQuery() {
    if (!gl || !timerExt || queryActive || queryInFlight[queryWriteIdx] || !queries[queryWriteIdx]) {
      return false;
    }
    try {
      gl.beginQuery(timerExt.TIME_ELAPSED_EXT, queries[queryWriteIdx]);
      queryActive = true;
      return true;
    } catch {
      queryActive = false;
      return false;
    }
  }

  function finishQuery() {
    if (!gl || !timerExt || !queryActive) return;
    try {
      gl.endQuery(timerExt.TIME_ELAPSED_EXT);
      queryInFlight[queryWriteIdx] = true;
      queryWriteIdx = (queryWriteIdx + 1) % qSize;
    } catch { /* ignore */ }
    queryActive = false;
  }

  function beginFrame(arg1 = false, arg2 = undefined, arg3 = undefined, arg4 = undefined) {
    let isMoving = false;
    let tNow;
    if (typeof arg1 === 'boolean') {
      isMoving = arg1;
      tNow = typeof arg2 === 'number' ? arg2 : now();
    } else if (typeof arg1 === 'number') {
      if (Number.isFinite(arg1) && arg1 > 0) renderW = Math.round(arg1);
      if (Number.isFinite(arg2) && arg2 > 0) renderH = Math.round(arg2);
      tNow = typeof arg3 === 'number' ? arg3 : now();
      isMoving = typeof arg4 === 'boolean' ? arg4 : true;
    } else {
      tNow = now();
    }

    depth += 1;
    if (depth > 1) return false;
    frameDrew = false;
    frameFboPasses = 0;
    frameDrawCalls = 0;
    frameCompiles = 0;
    frameFboAllocs = 0;
    poll();
    const fs = fence.poll(tNow);
    frameInFlight = fs.inFlight;
    frameQueueMs = fs.queueMs;
    if (isMoving) {
      const sampleNow = (movingQueryTick % stride) === 0;
      movingQueryTick += 1;
      if (sampleNow) return startQuery();
    }
    return false;
  }

  function endFrame(drew = true, tNow = now()) {
    if (drew) frameDrew = true;
    if (depth <= 0) return metricsScratch;
    depth -= 1;
    if (depth > 0) return metricsScratch;
    finishQuery();
    poll();
    if (frameDrew) fence.push(tNow);
    return syncScratch(frameDrew);
  }

  function beginGpuFrameCounters(tNow = now()) {
    if (frameCountersActive) return false;
    frameCountersActive = true;
    frameFboPasses = 0;
    frameDrawCalls = 0;
    frameCompiles = 0;
    frameFboAllocs = 0;
    poll();
    const fs = fence.poll(tNow);
    frameInFlight = fs.inFlight;
    frameQueueMs = fs.queueMs;
    return startQuery();
  }

  function snapshot(fromRender = false, meta = null, tNow = now()) {
    if (fromRender) {
      finishQuery();
      poll();
      fence.push(tNow);
    }
    syncScratch(fromRender || frameDrawCalls > 0 || frameDrew, meta);
    if (fromRender) frameCountersActive = false;
    return metricsScratch;
  }

  function onContextLost() {
    depth = 0;
    frameDrew = false;
    frameCountersActive = false;
    queryActive = false;
    timerExt = null;
    gpuBoundFbo = null;
    for (let i = 0; i < qSize; i++) {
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
    frameCountersActive = false;
    queryActive = false;
    movingQueryTick = 0;
    for (let i = 0; i < qSize; i++) queryInFlight[i] = false;
    msCount = 0;
    msHead = 0;
    lastGpuMs = 0;
    lastGpuMsP95 = 0;
    lastGpuMsMax = 0;
    gpuSampleSeq = 0;
    frameInFlight = 0;
    frameQueueMs = 0;
    frameFboPasses = 0;
    frameDrawCalls = 0;
    frameCompiles = 0;
    frameFboAllocs = 0;
    fence.reset();
    syncScratch(false);
  }

  function resetTimer() {
    reset();
    if (gl) initTimer(gl);
  }

  function reinit(newGl) {
    if (gl && gl !== newGl) uninstallHooks(gl);
    reset();
    initTimer(newGl);
    fence.reinit(newGl);
    syncScratch(false);
  }

  function dispose() {
    deleteQueriesSafe(gl);
    uninstallHooks(gl);
    reset();
    fence.onContextLost();
    gl = null;
    timerExt = null;
  }

  function getMetrics() {
    poll();
    return syncScratch(frameDrew || frameDrawCalls > 0);
  }

  initTimer(targetGl);

  return {
    beginFrame,
    endFrame,
    beginGpuFrameCounters,
    poll,
    snapshot,
    onContextLost,
    reinit,
    reset,
    resetTimer,
    dispose,
    getMetrics,
    get metrics() { return getMetrics(); },
    hasTimerExt: () => Boolean(timerExt),
    fence,
  };
}

/**
 * Adapter factory for `chain-gl` / `domain-gl` / `sphere-gl` renderers:
 * 2-slot non-blocking `EXT_disjoint_timer_query_webgl2` ring sampling 1-in-`everyNthMoving`
 * moving frames with GL draw/FBO/compile hooks and fence-queue tracking.
 */
export function createChainGpuTimer(gl, {
  everyNthMoving = 4,
  ringSize = 2,
  historySize = 32,
  getDims = null,
  getRenderSize = null,
  getMeta = null,
  now = defaultNow,
  maxInFlight = 12,
  staleMs = 1000,
} = {}) {
  const mon = createGpuFrameMonitor(gl, {
    source: 'chain-gl',
    everyNthMoving,
    ringSize,
    historySize,
    getDims: getDims || getRenderSize,
    getMeta,
    now,
    maxInFlight,
    staleMs,
    installGlHooks: true,
    strictDrawCounts: true,
  });

  return {
    beginFrame: (isMoving = false) => mon.beginFrame(Boolean(isMoving)),
    endFrame: () => mon.endFrame(true),
    poll: () => mon.poll(),
    snapshot: () => mon.snapshot(false),
    resetTimer: () => mon.resetTimer(),
    reset: () => mon.reset(),
    onContextLost: () => mon.onContextLost(),
    reinit: (newGl) => mon.reinit(newGl),
    dispose: () => mon.dispose(),
    getMetrics: () => mon.getMetrics(),
    get metrics() { return mon.getMetrics(); },
    hasTimerExt: () => mon.hasTimerExt(),
  };
}
