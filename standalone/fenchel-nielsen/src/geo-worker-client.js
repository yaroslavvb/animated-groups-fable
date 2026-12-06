// geo-worker-client.js — Main-thread client for the inline-Blob geometry Web Worker.
// Provides latest-wins coalescing (1 in-flight + 1 pending slot), stale-seq filtering,
// live A/B flag `slider.worker`, and automatic synchronous `{ fast: true }` fallback
// when Worker/Blob is unavailable, disabled, or still warming up.

import { defineFlag, flag } from './flags.js';
import { rims, OVERLAP } from './collars-h.js';
import { buildFluidDomain, picToDomMatrix } from './fluid-domain.js';
import { GEO_WORKER_SOURCE } from './geo-worker-data.js';

defineFlag('slider.worker', true, {
  desc: 'Offload exact hyperbolic collar rims and fluid domain builds to an inline-Blob Web Worker during slider scrubs',
});

function nowMs() {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

/**
 * Strip heavy derived caches (`m.geo`) before structured-cloning a model across `postMessage`.
 * The worker reconstructs `geometry(m.st)` in ~0.07 ms.
 */
export function serializeModel(m) {
  if (!m || typeof m !== 'object') return null;
  if (m.kind === 'H') {
    return {
      kind: 'H',
      st: m.st,
      _rev: m._rev || 0,
    };
  }
  return {
    kind: m.kind,
    ...(m.euclid ? { euclid: true } : {}),
    st: m.st,
    _rev: m._rev || 0,
  };
}

/**
 * Synchronous `{ fast: true }` fallback for rims and/or fluid domain when the worker is
 * disabled, unsupported, blocked by CSP, or still warming up.
 */
export function computeSyncFast(req) {
  const t0 = nowMs();
  const id = req && req.id !== undefined ? req.id : 0;
  const seq = req && req.seq !== undefined ? req.seq : 0;
  const key = req && req.key !== undefined ? String(req.key) : '';

  try {
    const model = req && req.m;
    if (!model || typeof model !== 'object') {
      return { id, seq, key, ok: false, fallback: true, fast: true, error: 'missing model', ms: nowMs() - t0 };
    }

    const wantRims = req.wantRims !== undefined ? !!req.wantRims : model.kind === 'H';
    const wantDomain = !!(req.wantDomain || req.needDomain);
    const wantPicToDom = !!(req.wantPicToDom || req.needPicToDom);

    let rimsOut = null;
    if (wantRims && model.kind === 'H') {
      const starts = req.starts || {};
      const overlap = req.overlap === undefined ? OVERLAP : req.overlap;
      const baseOpts = req.opts && typeof req.opts === 'object' ? req.opts : {};
      const fastOpts = { ...baseOpts, fast: baseOpts.fast === false ? false : true };
      rimsOut = rims(model, starts, overlap, fastOpts);
    }

    let domainOut = null;
    let picToDomOut = null;
    if (wantDomain) {
      domainOut = buildFluidDomain(model);
      if (wantPicToDom && domainOut) {
        picToDomOut = picToDomMatrix(model, domainOut);
      }
    }

    return {
      id,
      seq,
      key,
      ok: true,
      rims: rimsOut,
      domain: domainOut,
      picToDom: picToDomOut,
      fallback: true,
      fast: true,
      ms: nowMs() - t0,
    };
  } catch (err) {
    return {
      id,
      seq,
      key,
      ok: false,
      fallback: true,
      fast: true,
      error: String((err && err.message) || err),
      ms: nowMs() - t0,
    };
  }
}

function defaultWorkerFactory(source) {
  if (
    typeof Worker !== 'function'
    || typeof Blob !== 'function'
    || typeof URL === 'undefined'
    || typeof URL.createObjectURL !== 'function'
  ) {
    return null;
  }
  const blob = new Blob([source], { type: 'application/javascript' });
  const blobUrl = URL.createObjectURL(blob);
  try {
    const worker = new Worker(blobUrl);
    return { worker, blobUrl };
  } catch (err) {
    if (typeof URL.revokeObjectURL === 'function') {
      try { URL.revokeObjectURL(blobUrl); } catch { /* ignore */ }
    }
    throw err;
  }
}

/**
 * Create a coalescing client for the inline-Blob geometry Web Worker.
 */
export function createGeoWorkerClient(opts = {}) {
  const source = typeof opts.source === 'string' ? opts.source : GEO_WORKER_SOURCE;
  const workerFactory = typeof opts.workerFactory === 'function' ? opts.workerFactory : defaultWorkerFactory;
  const syncFallback = typeof opts.syncFallback === 'function' ? opts.syncFallback : computeSyncFast;
  const emitStale = !!opts.emitStale;

  let onResult = typeof opts.onResult === 'function' ? opts.onResult : null;
  let worker = null;
  let blobUrl = '';
  let workerDead = false;
  let workerReady = false;
  let warmupSent = false;

  let nextId = 1;
  let latestSeq = 0;
  let lastAppliedSeq = 0;

  let inFlight = null;
  let pending = null;

  let submittedCount = 0;
  let completedCount = 0;
  let droppedCount = 0;
  let fallbackCount = 0;
  let errorCount = 0;

  function isEnabled() {
    return flag('slider.worker') === true;
  }

  function isSupported() {
    if (workerDead || !source) return false;
    if (opts.workerFactory) return true;
    return typeof Worker === 'function'
      && typeof Blob === 'function'
      && typeof URL !== 'undefined'
      && typeof URL.createObjectURL === 'function';
  }

  function canUseWorker() {
    return isEnabled() && isSupported();
  }

  function revokeBlob() {
    if (!blobUrl) return;
    const u = blobUrl;
    blobUrl = '';
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      try { URL.revokeObjectURL(u); } catch { /* ignore */ }
    }
  }

  function failOverEntry(entry, errMsg) {
    if (!entry) return;
    fallbackCount++;
    const fb = syncFallback(entry.rawReq);
    if (errMsg && !fb.workerError) fb.workerError = errMsg;
    if (!fb.stale && fb.seq >= lastAppliedSeq) {
      lastAppliedSeq = fb.seq;
      if (onResult && fb.ok && entry.notifyOnComplete) {
        try { onResult(fb); } catch { /* ignore listener error */ }
      }
    }
    entry.resolve(fb);
  }

  function handleWorkerFailure(err) {
    errorCount++;
    const msg = String((err && (err.message || err)) || 'worker error');
    workerDead = true;
    workerReady = false;
    const oldW = worker;
    worker = null;
    if (oldW && typeof oldW.terminate === 'function') {
      try { oldW.terminate(); } catch { /* ignore */ }
    }
    revokeBlob();

    const cur = inFlight;
    const nxt = pending;
    inFlight = null;
    pending = null;
    if (cur) failOverEntry(cur, msg);
    if (nxt) failOverEntry(nxt, msg);
  }

  function dispatchPending() {
    if (inFlight || !pending) return;
    if (!worker || workerDead) {
      const nxt = pending;
      pending = null;
      failOverEntry(nxt, 'worker unavailable');
      return;
    }
    const entry = pending;
    pending = null;
    inFlight = entry;
    try {
      worker.postMessage(entry.payload);
    } catch (err) {
      inFlight = null;
      pending = entry;
      handleWorkerFailure(err);
    }
  }

  function handleWorkerMessage(ev) {
    const data = ev && ev.data;
    if (!data || typeof data !== 'object') return;
    workerReady = true;
    if (data.type === 'pong') return;

    const entry = inFlight;
    inFlight = null;
    completedCount++;

    const resSeq = Number.isFinite(data.seq) ? data.seq : (entry ? entry.seq : 0);
    const stale = resSeq < latestSeq;
    const out = {
      ...data,
      seq: resSeq,
      fallback: false,
      stale,
    };

    // Dispatch newest pending request before invoking listener so worker overlaps with main thread.
    if (pending) dispatchPending();

    if (out.ok && (!stale || emitStale) && resSeq >= lastAppliedSeq) {
      lastAppliedSeq = resSeq;
      if (onResult && (!entry || entry.notifyOnComplete)) {
        try { onResult(out); } catch { /* ignore listener error */ }
      }
    }
    if (entry) entry.resolve(out);
  }

  function ensureWorker() {
    if (worker) return worker;
    if (!canUseWorker()) return null;
    try {
      const created = workerFactory(source);
      if (!created) {
        workerDead = true;
        return null;
      }
      const w = created.worker || created;
      if (!w || typeof w.postMessage !== 'function') {
        workerDead = true;
        return null;
      }
      worker = w;
      blobUrl = typeof created.blobUrl === 'string' ? created.blobUrl : '';
      worker.onmessage = handleWorkerMessage;
      worker.onerror = handleWorkerFailure;
      if (!warmupSent) {
        warmupSent = true;
        try {
          worker.postMessage({ type: 'ping', id: 0 });
        } catch (err) {
          handleWorkerFailure(err);
          return null;
        }
      }
      return worker;
    } catch (err) {
      errorCount++;
      workerDead = true;
      worker = null;
      revokeBlob();
      return null;
    }
  }

  function buildPayload(req, id, seq) {
    const m = req && req.m;
    return {
      id,
      seq,
      key: req && req.key !== undefined ? String(req.key) : '',
      m: serializeModel(m),
      starts: req && req.starts ? req.starts : {},
      overlap: req && req.overlap !== undefined ? req.overlap : OVERLAP,
      opts: req && req.opts ? req.opts : {},
      wantRims: req && req.wantRims !== undefined ? !!req.wantRims : !!(m && m.kind === 'H'),
      wantDomain: !!(req && (req.wantDomain || req.needDomain)),
      wantPicToDom: !!(req && (req.wantPicToDom || req.needPicToDom)),
    };
  }

  function enqueueWorker(req, seq, notifyOnComplete = true) {
    const id = req && req.id !== undefined ? req.id : nextId++;
    const payload = buildPayload(req, id, seq);
    return new Promise((resolve) => {
      const entry = {
        id,
        seq,
        key: payload.key,
        payload,
        rawReq: { ...req, id, seq, key: payload.key },
        notifyOnComplete,
        resolve,
      };
      if (!inFlight) {
        inFlight = entry;
        try {
          worker.postMessage(payload);
        } catch (err) {
          inFlight = null;
          pending = entry;
          handleWorkerFailure(err);
        }
      } else {
        if (pending) {
          droppedCount++;
          const prev = pending;
          pending = entry;
          prev.resolve({
            id: prev.id,
            seq: prev.seq,
            key: prev.key,
            ok: true,
            dropped: true,
            supersededBy: seq,
          });
        } else {
          pending = entry;
        }
      }
    });
  }

  function nextSeqFor(req) {
    if (req && Number.isFinite(req.seq) && req.seq > latestSeq) {
      latestSeq = req.seq;
    } else {
      latestSeq += 1;
    }
    return latestSeq;
  }

  /**
   * Warm up the inline-Blob Web Worker early so it is ready before the first slider scrub.
   * Safe no-op when `slider.worker` is disabled or Worker/Blob is unsupported.
   */
  function warmUp() {
    if (!canUseWorker()) return false;
    return !!ensureWorker();
  }

  /** Set or clear the asynchronous completion callback invoked on non-stale worker results. */
  function setOnResult(fn) {
    onResult = typeof fn === 'function' ? fn : null;
  }

  /**
   * Non-blocking slider-scrub submission:
   * - If Worker is disabled/unavailable: computes synchronous `{ fast: true }` fallback immediately.
   * - If Worker is still warming up: computes synchronous `{ fast: true }` fallback for this frame
   *   AND enqueues the exact request so `onResult` receives the exact geometry once warm.
   * - If Worker is ready: coalesces into `(inFlight + pending[1])` and returns `{ mode: 'worker', seq, queued }`.
   */
  function submit(req) {
    submittedCount++;
    const seq = nextSeqFor(req);
    const id = req && req.id !== undefined ? req.id : nextId++;
    const key = req && req.key !== undefined ? String(req.key) : '';
    const normReq = { ...req, id, seq, key };

    if (!canUseWorker() || !ensureWorker()) {
      fallbackCount++;
      const result = syncFallback(normReq);
      if (result.ok && seq >= lastAppliedSeq) lastAppliedSeq = seq;
      if (normReq.notifySync && onResult && result.ok) {
        try { onResult(result); } catch { /* ignore */ }
      }
      return { mode: 'sync', seq, result };
    }

    if (!workerReady) {
      fallbackCount++;
      const result = syncFallback(normReq);
      if (result.ok && seq >= lastAppliedSeq) lastAppliedSeq = seq;
      const promise = enqueueWorker(normReq, seq, true);
      return { mode: 'warmup-fallback', seq, result, promise };
    }

    const queued = !!inFlight;
    const promise = enqueueWorker(normReq, seq, true);
    return { mode: 'worker', seq, queued, promise };
  }

  /**
   * Promise-based geometry request with latest-wins coalescing and automatic sync fallback.
   * Dropped intermediate requests resolve with `{ ok: true, dropped: true, supersededBy }`.
   */
  function request(req) {
    submittedCount++;
    const seq = nextSeqFor(req);
    const id = req && req.id !== undefined ? req.id : nextId++;
    const key = req && req.key !== undefined ? String(req.key) : '';
    const normReq = { ...req, id, seq, key };

    if (!canUseWorker() || !ensureWorker()) {
      fallbackCount++;
      const res = syncFallback(normReq);
      if (res.ok && seq >= lastAppliedSeq) lastAppliedSeq = seq;
      return Promise.resolve(res);
    }
    return enqueueWorker(normReq, seq, false);
  }

  /** Compute an immediate synchronous `{ fast: true }` result without touching the worker queue. */
  function requestFast(req) {
    fallbackCount++;
    return syncFallback(req);
  }

  /** Drop any queued pending request (e.g. on surface switch). */
  function cancelPending() {
    if (!pending) return false;
    const prev = pending;
    pending = null;
    droppedCount++;
    prev.resolve({
      id: prev.id,
      seq: prev.seq,
      key: prev.key,
      ok: true,
      dropped: true,
      cancelled: true,
    });
    return true;
  }

  function stats() {
    return {
      enabled: isEnabled(),
      supported: isSupported(),
      ready: workerReady,
      dead: workerDead,
      inFlight: !!inFlight,
      hasPending: !!pending,
      submitted: submittedCount,
      completed: completedCount,
      dropped: droppedCount,
      fallbacks: fallbackCount,
      errors: errorCount,
      lastSeq: latestSeq,
      lastAppliedSeq,
    };
  }

  function dispose() {
    cancelPending();
    if (inFlight) {
      const cur = inFlight;
      inFlight = null;
      cur.resolve({ id: cur.id, seq: cur.seq, key: cur.key, ok: true, dropped: true, disposed: true });
    }
    if (worker && typeof worker.terminate === 'function') {
      try { worker.terminate(); } catch { /* ignore */ }
    }
    worker = null;
    workerReady = false;
    warmupSent = false;
    revokeBlob();
  }

  return {
    isEnabled,
    isSupported,
    isReady: () => workerReady,
    warmUp,
    setOnResult,
    submit,
    request,
    requestFast,
    cancelPending,
    stats,
    dispose,
  };
}

/** Shared lazy singleton for `page.js` (zero side effects until first `warmUp` / `submit` / `request`). */
export const geoWorker = createGeoWorkerClient();
