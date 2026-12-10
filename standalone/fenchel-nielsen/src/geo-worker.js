// geo-worker.js — Off-main-thread geometry worker for hyperbolic Voronoi rims and fluid domains (inlined by tools/build-geo-worker.mjs).

import { geometry } from './tree.js';
import { rims, OVERLAP } from './collars-h.js';
import { buildFluidDomain, picToDomMatrix } from './fluid-domain.js';

const nowMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

const hydrateModel = (m) => (!m || typeof m !== 'object' ? null
  : m.kind === 'H' && !m.geo && m.st ? { kind: 'H', st: m.st, geo: geometry(m.st), _rev: m._rev || 0 } : m);

/** Compute hyperbolic rims and/or fluid domain for a model snapshot (Worker or synchronous fallback). */
export function computeGeoTask(req) {
  const t0 = nowMs();
  const id = req?.id !== undefined ? req.id : 0;
  const seq = req?.seq !== undefined ? req.seq : 0;
  const key = req?.key !== undefined ? String(req.key) : '';
  try {
    const model = hydrateModel(req?.m);
    if (!model) return { id, seq, key, ok: false, error: 'missing model', ms: nowMs() - t0 };
    const wantRims = req.wantRims !== undefined ? !!req.wantRims : model.kind === 'H';
    const wantDomain = !!(req.wantDomain || req.needDomain);
    const rimsOut = wantRims && model.kind === 'H'
      ? rims(model, req.starts || {}, req.overlap === undefined ? OVERLAP : req.overlap, req.opts || {})
      : null;
    const domainOut = wantDomain ? buildFluidDomain(model) : null;
    const picToDomOut = wantDomain && (req.wantPicToDom || req.needPicToDom) && domainOut ? picToDomMatrix(model, domainOut) : null;
    return { id, seq, key, ok: true, rims: rimsOut, domain: domainOut, picToDom: picToDomOut, ms: nowMs() - t0 };
  } catch (err) {
    return { id, seq, key, ok: false, error: String(err?.message || err), ms: nowMs() - t0 };
  }
}

if (typeof self !== 'undefined' && typeof self.postMessage === 'function' && typeof window === 'undefined' && typeof document === 'undefined') {
  self.onmessage = (ev) => {
    const msg = ev?.data;
    if (!msg || typeof msg !== 'object') return;
    self.postMessage(msg.type === 'ping' ? { type: 'pong', id: msg.id ?? 0 } : computeGeoTask(msg));
  };
}
