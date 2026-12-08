// perf.js — per-frame performance ruler, GPU sync hooks, and frame-indexed trace player.
//
// Zero per-frame allocations after stage/counter registration via preallocated column-major
// Float64Array rings (default 600 frames = 10 s at 60 Hz). Safe in plain Node and browsers.
//
// Under stepped-cost.mjs (which replaces performance.now with a deterministic 1/60 s virtual clock),
// globalThis.__perfRealNow holds the saved real performance.now so spans and GPU syncs still measure
// real wall-clock durations while simulation state stays deterministic.

export const DEFAULT_RING = 600;

function readRealNow() {
  if (typeof globalThis !== 'undefined' && typeof globalThis.__perfRealNow === 'function') {
    return globalThis.__perfRealNow();
  }
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function readLocationPart(part) {
  try {
    if (typeof location !== 'undefined' && location && typeof location[part] === 'string') {
      return location[part];
    }
  } catch { /* plain Node or restricted context */ }
  return '';
}

function parseBoolParam(raw) {
  if (raw === null || raw === undefined) return false;
  const v = String(raw).trim().toLowerCase();
  return v === '1' || v === 'true' || v === 'yes' || v === 'on';
}

/**
 * Parse optional URL/hash ruler switches:
 *   ?gpuStage=1  — desktop per-stage gl.finish() timing inside endSpan
 *   ?gpuFrame=1  — end-of-frame gl.finish() + 1px readPixels (safe for mobile TBDR GPUs)
 *   ?trace=<id>  — frame-indexed trace name to auto-run on device
 *   ?perf=1      — enable verbose perf reporting
 */
export function parsePerfConfig(search = readLocationPart('search'), hash = readLocationPart('hash')) {
  const qs = String(search || '').replace(/^\?/, '');
  const hs = String(hash || '').replace(/^#/, '');
  const combined = [qs, hs].filter(Boolean).join('&');
  const params = new URLSearchParams(combined);
  const pick = (k) => (params.has(k) ? params.get(k) : null);
  return {
    gpuStage: parseBoolParam(pick('gpuStage')),
    gpuFrame: parseBoolParam(pick('gpuFrame')),
    trace: pick('trace') || null,
    perf: parseBoolParam(pick('perf')),
  };
}

function medianSorted(arr, len) {
  if (len <= 0) return 0;
  return (len & 1) ? arr[(len - 1) >> 1] : 0.5 * (arr[(len >> 1) - 1] + arr[len >> 1]);
}

function percentileSorted(arr, len, p) {
  if (len <= 0) return 0;
  if (p <= 0) return arr[0];
  if (p >= 1) return arr[len - 1];
  const idx = Math.max(0, Math.min(len - 1, Math.ceil(len * p) - 1));
  return arr[idx];
}

function summarizeInto(scratch, len, sum) {
  if (len <= 0) return { n: 0, mean: 0, p50: 0, p95: 0, p99: 0, max: 0 };
  const sub = scratch.subarray(0, len);
  sub.sort();
  return {
    n: len,
    mean: sum / len,
    p50: medianSorted(sub, len),
    p95: percentileSorted(sub, len, 0.95),
    p99: percentileSorted(sub, len, 0.99),
    max: sub[len - 1],
  };
}

/** Summarize an arbitrary numeric array/typed array: { n, mean, p50, p95, p99, max }. */
export function summarizeValues(values) {
  if (!values || !values.length) return { n: 0, mean: 0, p50: 0, p95: 0, p99: 0, max: 0 };
  const scratch = new Float64Array(values.length);
  let k = 0, sum = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (Number.isFinite(v)) {
      scratch[k++] = v;
      sum += v;
    }
  }
  return summarizeInto(scratch, k, sum);
}

/**
 * Create a per-frame performance ruler with a preallocated ring of `ring` frames (default 600).
 */
export function createPerf({
  ring = DEFAULT_RING,
  now = readRealNow,
  gpuStage,
  gpuFrame,
  search,
  hash,
} = {}) {
  const CAP = Math.max(1, Math.floor(Number(ring) || DEFAULT_RING));
  const urlCfg = parsePerfConfig(search, hash);
  const cfg = {
    gpuStage: gpuStage !== undefined ? !!gpuStage : urlCfg.gpuStage,
    gpuFrame: gpuFrame !== undefined ? !!gpuFrame : urlCfg.gpuFrame,
  };

  // Preallocated per-frame numeric columns (zero per-frame allocations)
  const frameSerial = new Int32Array(CAP);
  const frameTRaf = new Float64Array(CAP);
  const frameScriptMs = new Float64Array(CAP);
  const frameGpuMs = new Float64Array(CAP).fill(NaN);
  const frameHandoverMs = new Float64Array(CAP).fill(NaN);
  const frameSkip = new Uint8Array(CAP);

  // Preallocated low-cardinality per-frame slots
  const frameLateKind = new Array(CAP).fill('');
  const frameCause = new Array(CAP).fill('');
  const frameMeta = new Array(CAP).fill(null);
  const frameFlags = new Array(CAP).fill(null);
  const frameKnobs = new Array(CAP).fill(null);

  // Dynamic stages (column-major Float64Array allocated ONCE per registered stage)
  const stageByName = new Map();
  const stageNamesList = [];
  const stageMsCols = [];
  const stageGpuCols = [];
  const stageGpuHasCols = [];
  let spanStart = new Float64Array(32);
  let spanDepth = new Uint16Array(32);

  // Dynamic counters (column-major Float64Array allocated ONCE per seen counter)
  const countByName = new Map();
  const countNamesList = [];
  const countCols = [];
  const countTotal = [];

  // Preallocated scratch buffer for sorting in summary() & 1px GL readback buffer
  const scratch = new Float64Array(CAP);
  const pxBuf = new Uint8Array(4);

  // Tracked WebGL2 contexts
  const glMap = new Map();

  // Ring cursor and open-frame state
  let totalFrames = 0;
  let stored = 0;
  let writeHead = 0;
  let open = false;
  let curSlot = 0;
  let curSerial = -1;
  let frameWallStart = 0;
  let frameGpuStageWait = 0;
  let lastFlags = null;
  let lastKnobs = null;

  function growSpanScratch(minLen) {
    if (minLen <= spanStart.length) return;
    let nextLen = spanStart.length;
    while (nextLen < minLen) nextLen *= 2;
    const ns = new Float64Array(nextLen);
    ns.set(spanStart);
    spanStart = ns;
    const nd = new Uint16Array(nextLen);
    nd.set(spanDepth);
    spanDepth = nd;
  }

  /** Register a stage name and return its stable integer slot id (0..N-1). */
  function registerStage(name) {
    const key = String(name);
    const existing = stageByName.get(key);
    if (existing !== undefined) return existing;
    const id = stageNamesList.length;
    stageByName.set(key, id);
    stageNamesList.push(key);
    stageMsCols.push(new Float64Array(CAP));
    stageGpuCols.push(new Float64Array(CAP));
    stageGpuHasCols.push(new Uint8Array(CAP));
    growSpanScratch(id + 1);
    return id;
  }

  function resolveStageId(idOrName) {
    if (typeof idOrName === 'number') {
      return idOrName >= 0 && idOrName < stageNamesList.length ? idOrName : -1;
    }
    return registerStage(idOrName);
  }

  function registerCount(name) {
    const key = String(name);
    const existing = countByName.get(key);
    if (existing !== undefined) return existing;
    const id = countNamesList.length;
    countByName.set(key, id);
    countNamesList.push(key);
    countCols.push(new Float64Array(CAP));
    countTotal.push(0);
    return id;
  }

  /** Register an active WebGL/WebGL2 context for GPU finish/readback timing. */
  function registerGl(name, gl) {
    const key = String(name || `gl${glMap.size}`);
    if (!gl) {
      glMap.delete(key);
    } else {
      glMap.set(key, gl);
    }
    return glMap.size;
  }

  function unregisterGl(name) {
    return glMap.delete(String(name));
  }

  /** Synchronize all registered WebGL contexts; returns elapsed wall ms. */
  function finishGl({ readback = true } = {}) {
    if (glMap.size === 0) return 0;
    const t0 = now();
    for (const gl of glMap.values()) {
      try {
        if (gl && (!gl.isContextLost || !gl.isContextLost())) {
          if (typeof gl.finish === 'function') gl.finish();
          if (readback && typeof gl.readPixels === 'function') {
            gl.readPixels(0, 0, 1, 1, gl.RGBA ?? 0x1908, gl.UNSIGNED_BYTE ?? 0x1401, pxBuf);
          }
        }
      } catch { /* context lost or readback disallowed */ }
    }
    return Math.max(0, now() - t0);
  }

  function setConfig(patch = {}) {
    if (patch.gpuStage !== undefined) cfg.gpuStage = !!patch.gpuStage;
    if (patch.gpuFrame !== undefined) cfg.gpuFrame = !!patch.gpuFrame;
    return getConfig();
  }

  function getConfig() {
    return {
      gpuStage: cfg.gpuStage,
      gpuFrame: cfg.gpuFrame,
      ring: CAP,
      glContexts: [...glMap.keys()],
    };
  }

  /** Open a new frame record in the ring. Zero allocations after registration. */
  function beginFrame(tRaf = 0, meta = null) {
    if (open) endFrame();
    curSlot = writeHead;
    curSerial = totalFrames;
    open = true;
    frameSerial[curSlot] = curSerial;
    frameTRaf[curSlot] = Number.isFinite(tRaf) ? tRaf : 0;
    frameScriptMs[curSlot] = 0;
    frameGpuMs[curSlot] = NaN;
    frameHandoverMs[curSlot] = NaN;
    frameSkip[curSlot] = 0;
    frameLateKind[curSlot] = '';
    frameCause[curSlot] = '';
    frameMeta[curSlot] = meta || null;
    frameFlags[curSlot] = null;
    frameKnobs[curSlot] = null;

    for (let i = 0; i < stageMsCols.length; i++) {
      stageMsCols[i][curSlot] = 0;
      stageGpuCols[i][curSlot] = 0;
      stageGpuHasCols[i][curSlot] = 0;
      spanDepth[i] = 0;
    }
    for (let i = 0; i < countCols.length; i++) {
      countCols[i][curSlot] = 0;
    }

    frameGpuStageWait = 0;
    frameWallStart = now();
    return curSerial;
  }

  /** Begin timing a registered stage (by integer id or name). Supports re-entrancy. */
  function startSpan(idOrName) {
    const id = resolveStageId(idOrName);
    if (id < 0) return -1;
    if (spanDepth[id] === 0) {
      spanStart[id] = now();
    }
    spanDepth[id]++;
    return id;
  }

  /**
   * End timing a stage. Accumulates script ms into the current frame's slot.
   * When ?gpuStage=1 is enabled, also executes gpuFinishFn (or gl.finish() on registered GLs)
   * and records stage GPU ms separately without polluting scriptTotalMs.
   */
  function endSpan(idOrName, gpuFinishFn = null) {
    const id = resolveStageId(idOrName);
    if (id < 0 || spanDepth[id] === 0) return 0;
    const t1 = now();
    spanDepth[id]--;
    if (spanDepth[id] > 0) return 0;
    const dt = Math.max(0, t1 - spanStart[id]);
    if (open) {
      stageMsCols[id][curSlot] += dt;
    }
    if (cfg.gpuStage && (typeof gpuFinishFn === 'function' || glMap.size > 0)) {
      let gMs = 0;
      if (typeof gpuFinishFn === 'function') {
        const tg0 = now();
        try { gpuFinishFn(); } catch { /* ignore gpu finish failure */ }
        gMs = Math.max(0, now() - tg0);
      } else {
        gMs = finishGl({ readback: false });
      }
      if (open) {
        stageGpuCols[id][curSlot] += gMs;
        stageGpuHasCols[id][curSlot] = 1;
        frameGpuStageWait += gMs;
      }
    }
    return dt;
  }

  /** Convenience helper wrapping a synchronous callback in startSpan/endSpan. */
  function span(idOrName, fn, gpuFinishFn = null) {
    const id = startSpan(idOrName);
    try {
      return fn();
    } finally {
      endSpan(id, gpuFinishFn);
    }
  }

  /** Add `delta` to a named per-frame counter (zero allocation after first registration). */
  function addCount(name, delta = 1) {
    const id = registerCount(name);
    if (!open) return 0;
    const d = Number(delta);
    if (Number.isFinite(d)) {
      countCols[id][curSlot] += d;
      countTotal[id] += d;
    }
    return countCols[id][curSlot];
  }

  /** Return cumulative total recorded via addCount for a counter name. */
  function totalCount(name) {
    const id = countByName.get(String(name));
    return id === undefined ? 0 : countTotal[id];
  }

  /** Set a named per-frame counter to `val`. */
  function setCount(name, val) {
    const id = registerCount(name);
    if (!open) return 0;
    const v = Number(val);
    countCols[id][curSlot] = Number.isFinite(v) ? v : 0;
    return countCols[id][curSlot];
  }

  /** Attach or merge metadata onto the current open frame. */
  function setMeta(patch) {
    if (!open || !patch || typeof patch !== 'object') return;
    const prev = frameMeta[curSlot];
    if (!prev) {
      frameMeta[curSlot] = patch;
    } else {
      Object.assign(prev, patch);
    }
  }

  /** Close and commit the current frame record. */
  function endFrame({
    handoverMs,
    skip,
    lateKind,
    cause,
    flags,
    knobs,
    gpuTotalMs,
    scriptTotalMs,
  } = {}) {
    if (!open) return -1;
    const rawElapsed = Math.max(0, now() - frameWallStart);
    const scriptMs = Number.isFinite(scriptTotalMs)
      ? Math.max(0, scriptTotalMs)
      : Math.max(0, rawElapsed - frameGpuStageWait);
    frameScriptMs[curSlot] = scriptMs;

    if (Number.isFinite(gpuTotalMs)) {
      frameGpuMs[curSlot] = Math.max(0, gpuTotalMs);
    } else if (cfg.gpuFrame && glMap.size > 0) {
      frameGpuMs[curSlot] = finishGl({ readback: true });
    } else {
      frameGpuMs[curSlot] = NaN;
    }

    frameHandoverMs[curSlot] = Number.isFinite(handoverMs) && handoverMs >= 0 ? handoverMs : NaN;
    frameSkip[curSlot] = skip ? 1 : 0;
    frameLateKind[curSlot] = lateKind ? String(lateKind) : '';
    frameCause[curSlot] = cause ? String(cause) : '';
    if (flags !== undefined) {
      frameFlags[curSlot] = flags;
      lastFlags = flags;
    }
    if (knobs !== undefined) {
      frameKnobs[curSlot] = knobs;
      lastKnobs = knobs;
    }

    open = false;
    const committed = curSerial;
    totalFrames++;
    writeHead = (writeHead + 1) % CAP;
    if (stored < CAP) stored++;
    return committed;
  }

  function windowRange(n) {
    const want = n === undefined || n === null ? stored : Math.max(0, Math.min(stored, Math.floor(Number(n) || 0)));
    const startIdx = (writeHead - want + CAP) % CAP;
    return { count: want, startIdx };
  }

  /** Return the last `n` completed frame records (oldest first). */
  function getRing(n) {
    const { count, startIdx } = windowRange(n);
    const out = new Array(count);
    const nStages = stageNamesList.length;
    const nCounts = countNamesList.length;
    for (let k = 0; k < count; k++) {
      const idx = (startIdx + k) % CAP;
      const stages = {};
      let stageGpu = null;
      for (let s = 0; s < nStages; s++) {
        const name = stageNamesList[s];
        stages[name] = stageMsCols[s][idx];
        if (stageGpuHasCols[s][idx]) {
          if (!stageGpu) stageGpu = {};
          stageGpu[name] = stageGpuCols[s][idx];
        }
      }
      const counts = {};
      for (let c = 0; c < nCounts; c++) {
        counts[countNamesList[c]] = countCols[c][idx];
      }
      const rec = {
        frame: frameSerial[idx],
        tRaf: frameTRaf[idx],
        scriptTotalMs: frameScriptMs[idx],
        gpuTotalMs: Number.isFinite(frameGpuMs[idx]) ? frameGpuMs[idx] : null,
        handoverMs: Number.isFinite(frameHandoverMs[idx]) ? frameHandoverMs[idx] : null,
        skip: !!frameSkip[idx],
        lateKind: frameLateKind[idx],
        cause: frameCause[idx],
        stages,
        counts,
        meta: frameMeta[idx],
        flags: frameFlags[idx],
        knobs: frameKnobs[idx],
      };
      if (stageGpu) rec.stageGpu = stageGpu;
      out[k] = rec;
    }
    return out;
  }

  /** Summarize the last `n` completed frames: p50, p95, p99, mean, max per stage + totals + counters. */
  function summary(n) {
    const { count, startIdx } = windowRange(n);

    // scriptTotalMs
    let sLen = 0, sSum = 0;
    let gLen = 0, gSum = 0;
    let hLen = 0, hSum = 0;
    let skips = 0;
    const lateKinds = {};

    for (let k = 0; k < count; k++) {
      const idx = (startIdx + k) % CAP;
      const sm = frameScriptMs[idx];
      if (Number.isFinite(sm)) { scratch[sLen++] = sm; sSum += sm; }
      if (frameSkip[idx]) {
        skips++;
        const lk = frameLateKind[idx] || 'unknown';
        lateKinds[lk] = (lateKinds[lk] || 0) + 1;
      }
    }
    const scriptStats = summarizeInto(scratch, sLen, sSum);

    // gpuTotalMs
    for (let k = 0; k < count; k++) {
      const idx = (startIdx + k) % CAP;
      const gm = frameGpuMs[idx];
      if (Number.isFinite(gm)) { scratch[gLen++] = gm; gSum += gm; }
    }
    const gpuStats = summarizeInto(scratch, gLen, gSum);

    // handoverMs
    for (let k = 0; k < count; k++) {
      const idx = (startIdx + k) % CAP;
      const hm = frameHandoverMs[idx];
      if (Number.isFinite(hm)) { scratch[hLen++] = hm; hSum += hm; }
    }
    const handoverStats = summarizeInto(scratch, hLen, hSum);

    // Per-stage stats
    const stages = {};
    for (let s = 0; s < stageNamesList.length; s++) {
      const col = stageMsCols[s];
      let len = 0, sum = 0;
      for (let k = 0; k < count; k++) {
        const v = col[(startIdx + k) % CAP];
        scratch[len++] = v;
        sum += v;
      }
      const st = summarizeInto(scratch, len, sum);

      // Per-stage GPU stats (only if recorded)
      const gCol = stageGpuCols[s];
      const gHas = stageGpuHasCols[s];
      let gl = 0, gs = 0;
      for (let k = 0; k < count; k++) {
        const idx = (startIdx + k) % CAP;
        if (gHas[idx]) {
          const gv = gCol[idx];
          scratch[gl++] = gv;
          gs += gv;
        }
      }
      if (gl > 0) {
        st.gpu = summarizeInto(scratch, gl, gs);
      }
      stages[stageNamesList[s]] = st;
    }

    // Per-counter stats
    const counts = {};
    for (let c = 0; c < countNamesList.length; c++) {
      const col = countCols[c];
      let len = 0, sum = 0, last = 0;
      for (let k = 0; k < count; k++) {
        const v = col[(startIdx + k) % CAP];
        scratch[len++] = v;
        sum += v;
        last = v;
      }
      counts[countNamesList[c]] = { ...summarizeInto(scratch, len, sum), sum, last };
    }

    return {
      frames: count,
      totalFrames,
      ringSize: CAP,
      scriptTotalMs: scriptStats,
      gpuTotalMs: gpuStats,
      handoverMs: handoverStats,
      skips,
      skipPct: count > 0 ? (100 * skips) / count : 0,
      lateKinds,
      stages,
      counts,
      config: getConfig(),
      flags: lastFlags,
      knobs: lastKnobs,
    };
  }

  /** Clear recorded frames and counters while preserving registered stages and GL contexts. */
  function reset() {
    totalFrames = 0;
    stored = 0;
    writeHead = 0;
    open = false;
    curSlot = 0;
    curSerial = -1;
    frameWallStart = 0;
    frameGpuStageWait = 0;
    frameSerial.fill(0);
    frameTRaf.fill(0);
    frameScriptMs.fill(0);
    frameGpuMs.fill(NaN);
    frameHandoverMs.fill(NaN);
    frameSkip.fill(0);
    frameLateKind.fill('');
    frameCause.fill('');
    frameMeta.fill(null);
    frameFlags.fill(null);
    frameKnobs.fill(null);
    for (let i = 0; i < stageMsCols.length; i++) {
      stageMsCols[i].fill(0);
      stageGpuCols[i].fill(0);
      stageGpuHasCols[i].fill(0);
      spanDepth[i] = 0;
    }
    for (let i = 0; i < countCols.length; i++) {
      countCols[i].fill(0);
      countTotal[i] = 0;
    }
    lastFlags = null;
    lastKnobs = null;
  }

  /** Lightweight snapshot of the last committed frame (called lazily on skip/flush, never in hot loop). */
  function lastFrame() {
    if (stored <= 0) return null;
    const idx = (writeHead - 1 + CAP) % CAP;
    let topStage = '';
    let topStageMs = 0;
    for (let s = 0; s < stageNamesList.length; s++) {
      const ms = stageMsCols[s][idx];
      if (ms > topStageMs) {
        topStageMs = ms;
        topStage = stageNamesList[s];
      }
    }
    const fboId = countByName.get('fboPasses');
    const drawId = countByName.get('drawCalls');
    return {
      frame: frameSerial[idx],
      tRaf: frameTRaf[idx],
      scriptTotalMs: frameScriptMs[idx],
      gpuTotalMs: Number.isFinite(frameGpuMs[idx]) ? frameGpuMs[idx] : null,
      handoverMs: Number.isFinite(frameHandoverMs[idx]) ? frameHandoverMs[idx] : null,
      skip: !!frameSkip[idx],
      lateKind: frameLateKind[idx],
      cause: frameCause[idx],
      topStage,
      topStageMs,
      fboPasses: fboId !== undefined ? countCols[fboId][idx] : 0,
      drawCalls: drawId !== undefined ? countCols[drawId][idx] : 0,
    };
  }

  /** Summarize GPU frame durations across the last `n` frames using preallocated scratch. */
  function gpuStats(n) {
    const { count, startIdx } = windowRange(n);
    let gLen = 0, gSum = 0;
    for (let k = 0; k < count; k++) {
      const gm = frameGpuMs[(startIdx + k) % CAP];
      if (Number.isFinite(gm)) {
        scratch[gLen++] = gm;
        gSum += gm;
      }
    }
    return summarizeInto(scratch, gLen, gSum);
  }

  return {
    registerStage,
    stageId: (name) => {
      const id = stageByName.get(String(name));
      return id === undefined ? -1 : id;
    },
    stageNames: () => stageNamesList.slice(),
    registerGl,
    unregisterGl,
    glContexts: () => [...glMap.keys()],
    finishGl,
    setConfig,
    getConfig,
    beginFrame,
    startSpan,
    endSpan,
    span,
    addCount,
    setCount,
    totalCount,
    setMeta,
    endFrame,
    ring: getRing,
    lastFrame,
    gpuStats,
    summary,
    reset,
    playTrace,
  };
}

function evalWave(wave, u, cycles, lo, hi, origin) {
  const mid = 0.5 * (lo + hi);
  const amp = 0.5 * (hi - lo);
  if (!(amp > 0)) return mid;
  const orig = Number.isFinite(origin) ? Math.max(lo, Math.min(hi, origin)) : mid;
  if (wave === 'ramp') {
    return lo + (hi - lo) * u;
  }
  if (wave === 'triangle') {
    const phase = (u * cycles) % 1;
    const tri = phase < 0.25 ? 4 * phase : phase < 0.75 ? 2 - 4 * phase : 4 * phase - 4;
    return mid + amp * tri;
  }
  // Default 'sin' starting cleanly at origin
  const sin0 = Math.max(-1, Math.min(1, (orig - mid) / amp));
  const phase0 = Math.asin(sin0);
  return mid + amp * Math.sin(phase0 + u * cycles * 2 * Math.PI);
}

/**
 * Default DOM drivers for playTrace() in a browser page (used by both stepped-cost.mjs and ?trace=<id>).
 * Uses synthetic PointerEvents and native range input value setters so input fires synchronously on the
 * current frame clock with zero IPC or wall-clock drift.
 */
export function createDomTraceDrivers(doc = typeof document !== 'undefined' ? document : null) {
  const sliderSetter = typeof HTMLInputElement !== 'undefined'
    ? Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    : null;
  const cachedRects = new Map();

  function targetEl(target) {
    if (!doc) return null;
    if (target === 'surface') return doc.querySelector('#c3');
    if (target === 'pattern') {
      const st2 = doc.querySelector('#stage2');
      if (st2 && st2.dataset && st2.dataset.pane === '1') {
        const p2 = doc.querySelector('#p2');
        if (p2) return p2;
      }
      return doc.querySelector('#c2');
    }
    return doc.querySelector(String(target));
  }

  function toClient(el, nx, ny, refreshRect = false) {
    let r = !refreshRect ? cachedRects.get(el) : null;
    if (!r || !(r.width > 0) || !(r.height > 0)) {
      r = el.getBoundingClientRect();
      cachedRects.set(el, r);
    }
    return [r.left + r.width * nx, r.top + r.height * ny];
  }

  function dispatchPointer(el, type, clientX, clientY, opts = {}) {
    if (!el || typeof PointerEvent !== 'function') return false;
    const pointerType = opts.pointerType || 'mouse';
    const pointerId = opts.pointerId ?? 1;
    const buttons = type === 'pointerup' || type === 'pointercancel' ? 0 : 1;
    const ev = new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      composed: true,
      clientX,
      clientY,
      pointerId,
      pointerType,
      isPrimary: true,
      button: 0,
      buttons,
      pressure: buttons ? 0.5 : 0,
    });
    el.dispatchEvent(ev);
    return true;
  }

  return {
    setSlider(selector, value, info = {}) {
      if (!doc) return false;
      const el = doc.querySelector(selector);
      if (!el) return false;
      const elMin = Number(el.min);
      const elMax = Number(el.max);
      let v = value;
      if (Number.isFinite(elMin) && Number.isFinite(elMax) && elMax > elMin) {
        const lo = Number.isFinite(info.min) ? Math.max(elMin, info.min) : elMin;
        const hi = Number.isFinite(info.max) ? Math.min(elMax, info.max) : elMax;
        if (info.action && Number.isFinite(info.u)) {
          v = evalWave(info.action.wave || 'sin', info.u, info.action.cycles ?? 1.5, lo, hi, info.origin);
        }
        v = Math.max(elMin, Math.min(elMax, v));
      }
      if (sliderSetter) sliderSetter.call(el, String(v));
      else el.value = String(v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      if (info.final) el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    },
    pointerDown(target, nx, ny, opts = {}) {
      const el = targetEl(target);
      if (!el) return false;
      const [x, y] = toClient(el, nx, ny, true);
      return dispatchPointer(el, 'pointerdown', x, y, opts);
    },
    pointerMove(target, nx, ny, opts = {}) {
      const el = targetEl(target);
      if (!el) return false;
      const [x, y] = toClient(el, nx, ny, false);
      return dispatchPointer(el, 'pointermove', x, y, opts);
    },
    pointerUp(target, nx, ny, opts = {}) {
      const el = targetEl(target);
      if (!el) return false;
      const [x, y] = toClient(el, nx, ny, false);
      return dispatchPointer(el, 'pointerup', x, y, opts);
    },
    setPlay(on, opts = {}) {
      const fn = typeof window !== 'undefined' ? window.fn : null;
      if (fn && typeof fn.goOn === 'function') {
        const st = typeof fn.state === 'function' ? fn.state() : null;
        const playing = !!(fn.play && fn.play() && fn.play().kind === 'go');
        if (!!on !== playing) {
          fn.goOn(!!on, opts.until, opts.speed);
        } else if (on && st && !st.moving) {
          fn.goOn(true, opts.until, opts.speed);
        }
        return true;
      }
      return false;
    },
    click(selector) {
      if (!doc) return false;
      const el = doc.querySelector(selector);
      if (!el) return false;
      el.click();
      return true;
    },
    onEvent(ev) {
      if (ev && ev.type === 'click' && ev.selector) return this.click(ev.selector);
      return false;
    },
  };
}

/**
 * Frame-indexed trace player driven strictly by frame index f = 0..N-1 (no wall-clock timers).
 * Works identically inside stepped-cost.mjs (explicit step()) and on live devices via ?trace=<name> (start()).
 */
export function playTrace(trace, drivers = null) {
  if (!trace || typeof trace !== 'object') {
    throw new Error('playTrace: trace object is required');
  }
  const drv = drivers || createDomTraceDrivers();
  const totalFrames = Math.max(1, Math.floor(Number(trace.frames) || 180));
  const actions = Array.isArray(trace.actions) ? trace.actions : [];
  const events = Array.isArray(trace.events) ? trace.events : [];

  let curFrame = 0;
  let running = false;
  let rafHandle = 0;
  let activePointers = [];

  function applyFrame(f) {
    const applied = [];
    for (let i = 0; i < actions.length; i++) {
      const act = actions[i];
      if (!act || typeof act !== 'object') continue;

      if (act.kind === 'play') {
        const sf = act.startFrame ?? 0;
        const ef = act.stopFrame ?? null;
        if (f === sf && drv.setPlay) {
          drv.setPlay(true, { frame: f, ...act });
          applied.push({ kind: 'play', on: true, frame: f });
        } else if (ef !== null && f === ef && drv.setPlay) {
          drv.setPlay(false, { frame: f, ...act });
          applied.push({ kind: 'play', on: false, frame: f });
        }
      } else if (act.kind === 'slider') {
        const sf = act.startFrame ?? 0;
        const ef = act.endFrame ?? (totalFrames - 1);
        if (f >= sf && f <= ef && drv.setSlider) {
          const span = Math.max(1, ef - sf);
          const u = (f - sf) / span;
          const lo = act.lo ?? act.min ?? 0;
          const hi = act.hi ?? act.max ?? 1;
          const cycles = act.cycles ?? 1.5;
          const wave = act.wave || 'sin';
          const value = evalWave(wave, u, cycles, lo, hi, act.origin);
          const final = f === ef;
          drv.setSlider(act.selector, value, { frame: f, u, min: lo, max: hi, origin: act.origin, final, action: act });
          applied.push({ kind: 'slider', selector: act.selector, value, final, frame: f });
        }
      } else if (act.kind === 'pointer') {
        const target = act.target || 'pattern';
        const mode = act.mode || 'pan';
        const pointerType = act.pointerType || 'mouse';
        const pointerId = act.pointerId ?? 1;
        const strokes = Array.isArray(act.strokes) ? act.strokes : [];
        for (let sIdx = 0; sIdx < strokes.length; sIdx++) {
          const s = strokes[sIdx];
          const sf = s.startFrame ?? 0;
          const ef = s.endFrame ?? sf;
          if (f < sf || f > ef) continue;
          const baseOpts = { frame: f, mode, pointerType: s.pointerType || pointerType, pointerId: s.pointerId ?? pointerId, stroke: s };
          if (f === sf) {
            if (drv.pointerDown) drv.pointerDown(target, s.from[0], s.from[1], baseOpts);
            activePointers.push({ target, x: s.from[0], y: s.from[1], opts: baseOpts });
            applied.push({ kind: 'pointerDown', target, x: s.from[0], y: s.from[1], frame: f });
            if (ef === sf) {
              if (drv.pointerMove) drv.pointerMove(target, s.to[0], s.to[1], { ...baseOpts, u: 1 });
              if (s.lift !== false && drv.pointerUp) {
                drv.pointerUp(target, s.to[0], s.to[1], baseOpts);
                activePointers = activePointers.filter((p) => p.opts.pointerId !== baseOpts.pointerId || p.target !== target);
              }
            }
          } else {
            const uRaw = (f - sf) / Math.max(1, ef - sf);
            const u = s.ease === 'smooth' ? uRaw * uRaw * (3 - 2 * uRaw) : uRaw;
            const arcOff = s.arc ? Math.sin(Math.PI * uRaw) * s.arc : 0;
            const x = s.from[0] + (s.to[0] - s.from[0]) * u;
            const y = s.from[1] + (s.to[1] - s.from[1]) * u - arcOff;
            if (drv.pointerMove) drv.pointerMove(target, x, y, { ...baseOpts, u });
            for (const p of activePointers) {
              if (p.opts.pointerId === baseOpts.pointerId && p.target === target) { p.x = x; p.y = y; }
            }
            applied.push({ kind: 'pointerMove', target, x, y, u, frame: f });
            if (f === ef && s.lift !== false) {
              if (drv.pointerUp) drv.pointerUp(target, x, y, baseOpts);
              activePointers = activePointers.filter((p) => p.opts.pointerId !== baseOpts.pointerId || p.target !== target);
              applied.push({ kind: 'pointerUp', target, x, y, frame: f });
            }
          }
        }
      } else if (act.kind === 'event' && f === act.frame) {
        if (drv.onEvent) drv.onEvent(act, f);
        applied.push({ kind: 'event', type: act.type, frame: f });
      }
    }

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev && ev.frame === f) {
        if (ev.type === 'click' && drv.click) drv.click(ev.selector, { frame: f, event: ev });
        else if (drv.onEvent) drv.onEvent(ev, f);
        applied.push({ kind: 'event', type: ev.type, frame: f });
      }
    }
    return applied;
  }

  function step(explicitFrame) {
    const f = explicitFrame !== undefined && explicitFrame !== null ? Math.floor(explicitFrame) : curFrame;
    if (f < 0 || f >= totalFrames) {
      return { frame: f, done: f >= totalFrames, applied: [] };
    }
    const applied = applyFrame(f);
    curFrame = f + 1;
    const isDone = curFrame >= totalFrames;
    if (isDone && drv.onDone) drv.onDone({ trace, frames: totalFrames });
    return { frame: f, done: isDone, applied };
  }

  function releaseActivePointers() {
    if (!activePointers.length) return;
    const list = activePointers;
    activePointers = [];
    for (const p of list) {
      if (drv.pointerUp) drv.pointerUp(p.target, p.x, p.y, p.opts);
    }
  }

  function reset() {
    stop();
    curFrame = 0;
  }

  function stop() {
    running = false;
    if (rafHandle) {
      const cancelFn = drv.cancelFrame || (typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame : null);
      if (cancelFn) try { cancelFn(rafHandle); } catch { /* ignore */ }
      rafHandle = 0;
    }
    releaseActivePointers();
  }

  function start(requestFn = null) {
    const req = requestFn || drv.requestFrame || (typeof requestAnimationFrame === 'function' ? requestAnimationFrame : null);
    if (typeof req !== 'function') {
      throw new Error('playTrace.start: no requestAnimationFrame/requestFn available; use step() in Node');
    }
    stop();
    curFrame = 0;
    running = true;
    const pump = () => {
      rafHandle = 0;
      if (!running) return;
      const res = step();
      if (!res.done && running) {
        rafHandle = req(pump);
      } else {
        running = false;
      }
    };
    rafHandle = req(pump);
    return player;
  }

  const player = {
    trace,
    totalFrames,
    frame: () => curFrame,
    done: () => curFrame >= totalFrames,
    running: () => running,
    step,
    start,
    stop,
    reset,
  };
  return player;
}

/** Shared default ruler instance for app modules. */
export const perf = createPerf();

export const registerStage = (name) => perf.registerStage(name);
export const beginFrame = (tRaf, meta) => perf.beginFrame(tRaf, meta);
export const startSpan = (idOrName) => perf.startSpan(idOrName);
export const endSpan = (idOrName, gpuFinishFn) => perf.endSpan(idOrName, gpuFinishFn);
export const addCount = (name, delta) => perf.addCount(name, delta);
export const setCount = (name, val) => perf.setCount(name, val);
export const setMeta = (patch) => perf.setMeta(patch);
export const endFrame = (info) => perf.endFrame(info);
export const registerGl = (name, gl) => perf.registerGl(name, gl);
export const unregisterGl = (name) => perf.unregisterGl(name);
export const ring = (n) => perf.ring(n);
export const summary = (n) => perf.summary(n);
export const reset = () => perf.reset();
