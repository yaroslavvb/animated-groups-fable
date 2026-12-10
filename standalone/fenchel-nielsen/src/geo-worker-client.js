// geo-worker-client.js — Coalescing main-thread client for the inline-Blob geometry Web Worker with sync fallback.

import { defineFlag, flag } from './flags.js';
import { OVERLAP } from './collars-h.js';
import { computeGeoTask } from './geo-worker.js';
import { GEO_WORKER_SOURCE } from './geo-worker-data.js';

defineFlag('slider.worker', true, {
  desc: 'Offload exact hyperbolic collar rims and fluid domain builds to an inline-Blob Web Worker during slider scrubs',
});

/** Strip heavy derived caches (`m.geo`) before structured-cloning a model across `postMessage`. */
export function serializeModel(m) {
  if (!m || typeof m !== 'object') return null;
  if (m.kind === 'H') return { kind: 'H', st: m.st, _rev: m._rev || 0 };
  return { kind: m.kind, ...(m.euclid ? { euclid: true } : {}), st: m.st, _rev: m._rev || 0 };
}

/** Synchronous `{ fast: true }` fallback when the worker is unavailable or warming up. */
export function computeSyncFast(req) {
  const baseOpts = req?.opts && typeof req.opts === 'object' ? req.opts : {};
  const fastOpts = { ...baseOpts, fast: baseOpts.fast === false ? false : true };
  return { ...computeGeoTask({ ...(req || {}), opts: fastOpts }), fallback: true, fast: true };
}

const canCreateWorkerBlob = () => typeof Worker === 'function' && typeof Blob === 'function'
  && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';

function defaultWorkerFactory(source) {
  if (!canCreateWorkerBlob()) return null;
  const blobUrl = URL.createObjectURL(new Blob([source], { type: 'application/javascript' }));
  try {
    return { worker: new Worker(blobUrl), blobUrl };
  } catch (err) {
    if (typeof URL.revokeObjectURL === 'function') { try { URL.revokeObjectURL(blobUrl); } catch { /* ignore */ } }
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

  const isEnabled = () => flag('slider.worker') === true;
  const isSupported = () => !workerDead && !!source && (!!opts.workerFactory || canCreateWorkerBlob());
  const canUseWorker = () => isEnabled() && isSupported();

  function revokeBlob() {
    if (!blobUrl) return;
    const u = blobUrl;
    blobUrl = '';
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      try { URL.revokeObjectURL(u); } catch { /* ignore */ }
    }
  }

  function terminateWorker() {
    const oldW = worker;
    worker = null;
    workerReady = false;
    if (oldW && typeof oldW.terminate === 'function') { try { oldW.terminate(); } catch { /* ignore */ } }
    revokeBlob();
  }

  function postEntry(entry) {
    inFlight = entry;
    try {
      worker.postMessage(entry.payload);
    } catch (err) {
      inFlight = null;
      pending = entry;
      handleWorkerFailure(err);
    }
  }

  function failOverEntry(entry, errMsg) {
    if (!entry) return;
    fallbackCount++;
    const fb = syncFallback(entry.rawReq);
    if (errMsg && !fb.workerError) fb.workerError = errMsg;
    if (!fb.stale && fb.seq >= lastAppliedSeq) {
      lastAppliedSeq = fb.seq;
      if (onResult && fb.ok && entry.notifyOnComplete) { try { onResult(fb); } catch { /* ignore */ } }
    }
    entry.resolve(fb);
  }

  function handleWorkerFailure(err) {
    errorCount++;
    const msg = String((err && (err.message || err)) || 'worker error');
    workerDead = true;
    terminateWorker();
    const cur = inFlight, nxt = pending;
    inFlight = pending = null;
    if (cur) failOverEntry(cur, msg);
    if (nxt) failOverEntry(nxt, msg);
  }

  function dispatchPending() {
    if (inFlight || !pending) return;
    const entry = pending;
    pending = null;
    if (!worker || workerDead) failOverEntry(entry, 'worker unavailable');
    else postEntry(entry);
  }

  function handleWorkerMessage(ev) {
    const data = ev?.data;
    if (!data || typeof data !== 'object') return;
    workerReady = true;
    if (data.type === 'pong') return;

    const entry = inFlight;
    inFlight = null;
    completedCount++;
    const resSeq = Number.isFinite(data.seq) ? data.seq : (entry ? entry.seq : 0);
    const stale = resSeq < latestSeq;
    const out = { ...data, seq: resSeq, fallback: false, stale };

    if (pending) dispatchPending();
    if (out.ok && (!stale || emitStale) && resSeq >= lastAppliedSeq) {
      lastAppliedSeq = resSeq;
      if (onResult && (!entry || entry.notifyOnComplete)) { try { onResult(out); } catch { /* ignore */ } }
    }
    if (entry) entry.resolve(out);
  }

  function ensureWorker() {
    if (worker) return worker;
    if (!canUseWorker()) return null;
    try {
      const created = workerFactory(source);
      const w = created && (created.worker || created);
      if (!w || typeof w.postMessage !== 'function') { workerDead = true; return null; }
      worker = w;
      blobUrl = typeof created.blobUrl === 'string' ? created.blobUrl : '';
      worker.onmessage = handleWorkerMessage;
      worker.onerror = handleWorkerFailure;
      if (!warmupSent) {
        warmupSent = true;
        try { worker.postMessage({ type: 'ping', id: 0 }); } catch (err) { handleWorkerFailure(err); return null; }
      }
      return worker;
    } catch {
      errorCount++;
      workerDead = true;
      terminateWorker();
      return null;
    }
  }

  function enqueueWorker(normReq, seq, notifyOnComplete = true) {
    const { id, key } = normReq, m = normReq.m;
    const payload = {
      id, seq, key,
      m: serializeModel(m),
      starts: normReq.starts || {},
      overlap: normReq.overlap !== undefined ? normReq.overlap : OVERLAP,
      opts: normReq.opts || {},
      wantRims: normReq.wantRims !== undefined ? !!normReq.wantRims : !!(m && m.kind === 'H'),
      wantDomain: !!(normReq.wantDomain || normReq.needDomain),
      wantPicToDom: !!(normReq.wantPicToDom || normReq.needPicToDom),
    };
    return new Promise((resolve) => {
      const entry = { id, seq, key, payload, rawReq: normReq, notifyOnComplete, resolve };
      if (!inFlight) postEntry(entry);
      else {
        if (pending) {
          droppedCount++;
          pending.resolve({ id: pending.id, seq: pending.seq, key: pending.key, ok: true, dropped: true, supersededBy: seq });
        }
        pending = entry;
      }
    });
  }

  function normalizeReq(req) {
    submittedCount++;
    latestSeq = req && Number.isFinite(req.seq) && req.seq > latestSeq ? req.seq : latestSeq + 1;
    const id = req?.id !== undefined ? req.id : nextId++;
    const key = req?.key !== undefined ? String(req.key) : '';
    return { ...req, id, seq: latestSeq, key };
  }

  function runSync(normReq) {
    fallbackCount++;
    const res = syncFallback(normReq);
    if (res.ok && normReq.seq >= lastAppliedSeq) lastAppliedSeq = normReq.seq;
    return res;
  }

  const warmUp = () => (canUseWorker() ? !!ensureWorker() : false);
  const setOnResult = (fn) => { onResult = typeof fn === 'function' ? fn : null; };

  function submit(req) {
    const normReq = normalizeReq(req);
    const { seq } = normReq;
    if (!canUseWorker() || !ensureWorker()) {
      const result = runSync(normReq);
      if (normReq.notifySync && onResult && result.ok) { try { onResult(result); } catch { /* ignore */ } }
      return { mode: 'sync', seq, result };
    }
    if (!workerReady) return { mode: 'warmup-fallback', seq, result: runSync(normReq), promise: enqueueWorker(normReq, seq, true) };
    const queued = !!inFlight;
    return { mode: 'worker', seq, queued, promise: enqueueWorker(normReq, seq, true) };
  }

  function request(req) {
    const normReq = normalizeReq(req);
    if (!canUseWorker() || !ensureWorker()) return Promise.resolve(runSync(normReq));
    return enqueueWorker(normReq, normReq.seq, false);
  }

  function requestFast(req) { fallbackCount++; return syncFallback(req); }

  function cancelPending(reason = { cancelled: true }) {
    if (!pending) return false;
    const prev = pending;
    pending = null;
    droppedCount++;
    prev.resolve({ id: prev.id, seq: prev.seq, key: prev.key, ok: true, dropped: true, ...reason });
    return true;
  }

  const stats = () => ({
    enabled: isEnabled(), supported: isSupported(), ready: workerReady, dead: workerDead,
    inFlight: !!inFlight, hasPending: !!pending, submitted: submittedCount, completed: completedCount,
    dropped: droppedCount, fallbacks: fallbackCount, errors: errorCount, lastSeq: latestSeq, lastAppliedSeq,
  });

  function dispose() {
    cancelPending();
    if (inFlight) {
      const cur = inFlight;
      inFlight = null;
      cur.resolve({ id: cur.id, seq: cur.seq, key: cur.key, ok: true, dropped: true, disposed: true });
    }
    terminateWorker();
    warmupSent = false;
  }

  return {
    isEnabled, isSupported, isReady: () => workerReady, warmUp, setOnResult,
    submit, request, requestFast, cancelPending, stats, dispose,
  };
}

/** Shared lazy singleton for `page.js`. */
export const geoWorker = createGeoWorkerClient();
