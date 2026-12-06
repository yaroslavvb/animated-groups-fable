// geo-worker.js — Off-main-thread geometry worker for hyperbolic Voronoi rims and fluid domains.
// Bundled into an inline string in src/geo-worker-data.js by tools/build-geo-worker.mjs so single-file
// HTML builds work with zero external script files.

import { geometry } from './tree.js';
import { rims, OVERLAP } from './collars-h.js';
import { buildFluidDomain, picToDomMatrix } from './fluid-domain.js';

function nowMs() {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function hydrateModel(m) {
  if (!m || typeof m !== 'object') return null;
  if (m.kind === 'H' && !m.geo && m.st) {
    return {
      kind: 'H',
      st: m.st,
      geo: geometry(m.st),
      _rev: m._rev || 0,
    };
  }
  return m;
}

/**
 * Compute exact (or requested-opts) hyperbolic rims and/or fluid fundamental domain for a model snapshot.
 * Pure & safe to call either inside a Web Worker or directly in Node tests / synchronous fallback.
 */
export function computeGeoTask(req) {
  const t0 = nowMs();
  const id = req && req.id !== undefined ? req.id : 0;
  const seq = req && req.seq !== undefined ? req.seq : 0;
  const key = req && req.key !== undefined ? String(req.key) : '';

  try {
    const model = hydrateModel(req && req.m);
    if (!model) {
      return { id, seq, key, ok: false, error: 'missing model', ms: nowMs() - t0 };
    }

    const wantRims = req.wantRims !== undefined ? !!req.wantRims : model.kind === 'H';
    const wantDomain = !!(req.wantDomain || req.needDomain);
    const wantPicToDom = !!(req.wantPicToDom || req.needPicToDom);

    let rimsOut = null;
    if (wantRims && model.kind === 'H') {
      const starts = req.starts || {};
      const overlap = req.overlap === undefined ? OVERLAP : req.overlap;
      const opts = req.opts || {};
      rimsOut = rims(model, starts, overlap, opts);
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
      ms: nowMs() - t0,
    };
  } catch (err) {
    return {
      id,
      seq,
      key,
      ok: false,
      error: String((err && err.message) || err),
      ms: nowMs() - t0,
    };
  }
}

const isDedicatedWorker = typeof self !== 'undefined'
  && typeof self.postMessage === 'function'
  && typeof window === 'undefined'
  && typeof document === 'undefined';

if (isDedicatedWorker) {
  self.onmessage = (ev) => {
    const msg = ev && ev.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'ping') {
      self.postMessage({ type: 'pong', id: msg.id ?? 0 });
      return;
    }
    const res = computeGeoTask(msg);
    self.postMessage(res);
  };
}
