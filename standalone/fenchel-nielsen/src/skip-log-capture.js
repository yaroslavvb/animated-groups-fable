// skip-log-capture.js — DOM gesture capture (pointer/wheel/slider) and collector queue/persistence for skip-log.js.

import {
  SKIP_LOG_STORAGE_KEY,
  SKIP_LOG_ENDPOINT_KEY,
  SKIP_LOG_DISABLED_KEY,
  MAX_SWIPES_PER_EPISODE,
  AUTO_HOST_RE,
  safeStorageGet,
  safeStorageSet,
  parseSkipLogParam,
  normalizeEndpoint,
  clamp01,
  round1,
  round3,
  formatWheelStep,
  formatSlideStep,
  compactReportForStorage,
  swipeDirFromDelta,
  relMsFromEventTime,
  formatSwipeEntry,
} from './skip-log-format.js';

/**
 * Create the localStorage ring-buffer persistence & batched HTTP/beacon collector queue.
 */
export function createTelemetryTransport({
  storage = null,
  maxEntries = 40,
  defaultEndpoint = '',
  searchStr = '',
  hashStr = '',
  hostname = '',
  isWebdriver = false,
  persistIdleMs = 800,
  batchDelayMs = 15000,
  batchMaxItems = 5,
  batchMaxBytes = 28000,
  now = () => Date.now(),
  getLastActivityAt = () => Date.now(),
  isPaused = () => false,
  customSend = null,
  fetchFn = null,
  sendBeaconFn = null,
  random = Math.random,
  requestTimeoutMs = 8000,
  backoffBaseMs = 60000,
  backoffMaxMs = 1800000,
  maxConsecutiveFailures = 3,
} = {}) {
  let endpoint = '';
  const paramEp = parseSkipLogParam(searchStr, hashStr);
  const hasExplicitEndpointParam = paramEp !== null && paramEp !== '';
  if (paramEp !== null) {
    if (paramEp === '') {
      safeStorageSet(storage, SKIP_LOG_ENDPOINT_KEY, null);
      if (defaultEndpoint) safeStorageSet(storage, SKIP_LOG_DISABLED_KEY, '1');
      endpoint = '';
    } else if (/^(on|default|1|true)$/i.test(paramEp)) {
      safeStorageSet(storage, SKIP_LOG_DISABLED_KEY, null);
      safeStorageSet(storage, SKIP_LOG_ENDPOINT_KEY, null);
      endpoint = defaultEndpoint;
    } else {
      const norm = normalizeEndpoint(paramEp);
      if (norm) {
        safeStorageSet(storage, SKIP_LOG_DISABLED_KEY, null);
        safeStorageSet(storage, SKIP_LOG_ENDPOINT_KEY, norm);
        endpoint = norm;
      } else {
        safeStorageSet(storage, SKIP_LOG_ENDPOINT_KEY, null);
        endpoint = '';
      }
    }
  } else {
    const storedEp = normalizeEndpoint(safeStorageGet(storage, SKIP_LOG_ENDPOINT_KEY) || '');
    if (storedEp) {
      endpoint = storedEp;
    } else if (safeStorageGet(storage, SKIP_LOG_DISABLED_KEY) !== '1' && defaultEndpoint && AUTO_HOST_RE.test(hostname) && !isWebdriver) {
      endpoint = defaultEndpoint;
    }
  }

  let persistTimer = null;
  let batchTimer = null;
  let persistDirty = false;
  const sendQueue = [];
  let sendQueueBytes = 0;

  let consecutiveFailures = 0;
  let backoffUntil = 0;
  let circuitOpen = false;
  let inFlight = 0;
  let droppedCount = 0;
  let sampleRate = 1;
  let lastStatus = 0;
  let lastError = '';

  function resetTransportHealth() {
    consecutiveFailures = 0;
    backoffUntil = 0;
    circuitOpen = false;
    sampleRate = 1;
    lastStatus = 0;
    lastError = '';
  }

  function clearSendQueue() {
    if (batchTimer !== null) {
      clearTimeout(batchTimer);
      batchTimer = null;
    }
    sendQueue.length = 0;
    sendQueueBytes = 0;
  }

  function isTransportBlocked() {
    return !endpoint || isPaused() || circuitOpen || now() < backoffUntil;
  }

  function readHeader(res, name) {
    try {
      const hdrs = res && res.headers;
      if (!hdrs) return '';
      if (typeof hdrs.get === 'function') {
        let val = hdrs.get(name);
        if (val === null || val === undefined) {
          const lower = name.toLowerCase();
          if (lower !== name) val = hdrs.get(lower);
        }
        return val === null || val === undefined ? '' : String(val);
      }
      if (typeof hdrs === 'object') {
        const lower = name.toLowerCase();
        for (const [k, v] of Object.entries(hdrs)) {
          if (k.toLowerCase() === lower && v !== null && v !== undefined) return String(v);
        }
      }
    } catch { /* ignore */ }
    return '';
  }

  function parseRetryAfterMs(raw) {
    if (!raw || typeof raw !== 'string') return 0;
    const trimmed = raw.trim();
    if (!trimmed) return 0;
    const minClamp = Math.min(30000, backoffMaxMs);
    let ms = 0;
    if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
      ms = Number(trimmed) * 1000;
    } else {
      const parsedDate = Date.parse(trimmed);
      if (Number.isFinite(parsedDate)) {
        ms = parsedDate - now();
      }
    }
    if (!Number.isFinite(ms) || ms <= 0) return 0;
    return Math.min(backoffMaxMs, Math.max(minClamp, Math.round(ms)));
  }

  function recordSuccess(status, retryAfterMs, nextSampleRate) {
    consecutiveFailures = 0;
    lastStatus = status;
    lastError = '';
    if (Number.isFinite(nextSampleRate) && nextSampleRate >= 0 && nextSampleRate <= 1) {
      sampleRate = nextSampleRate;
      if (sampleRate === 0) {
        circuitOpen = true;
        clearSendQueue();
      }
    }
    if (retryAfterMs > 0) {
      backoffUntil = Math.max(backoffUntil, now() + retryAfterMs);
    }
  }

  function recordFailure(status, retryAfterMs, errCode, permanent = false) {
    lastStatus = status;
    lastError = errCode;
    clearSendQueue();
    if (permanent || ++consecutiveFailures >= maxConsecutiveFailures) {
      circuitOpen = true;
      return;
    }
    const base = backoffBaseMs * Math.pow(3, consecutiveFailures - 1);
    const randVal = Math.min(1, Math.max(0, Number(random()) || 0));
    const jittered = Math.round(base * (0.8 + 0.4 * randVal));
    const delay = Math.min(backoffMaxMs, Math.max(jittered, retryAfterMs || 0));
    backoffUntil = now() + Math.max(0, delay);
  }

  function loadStoredReports() {
    const raw = safeStorageGet(storage, SKIP_LOG_STORAGE_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.slice(-maxEntries) : [];
    } catch {
      return [];
    }
  }

  function clearPersistTimer() {
    if (persistTimer !== null) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
  }

  function persistNow(reports) {
    persistDirty = false;
    clearPersistTimer();
    const compact = reports.slice(-maxEntries).map(compactReportForStorage);
    safeStorageSet(storage, SKIP_LOG_STORAGE_KEY, JSON.stringify(compact));
  }

  function schedulePersist(getReports) {
    persistDirty = true;
    if (persistIdleMs <= 0) {
      persistNow(getReports());
      return;
    }
    if (persistTimer !== null) return;
    const idleElapsed = Math.max(0, now() - getLastActivityAt());
    const delay = Math.max(80, persistIdleMs - idleElapsed);
    persistTimer = setTimeout(() => {
      persistTimer = null;
      if (!persistDirty) return;
      if (now() - getLastActivityAt() < persistIdleMs) {
        schedulePersist(getReports);
        return;
      }
      persistNow(getReports());
    }, delay);
    if (persistTimer && typeof persistTimer.unref === 'function') persistTimer.unref();
  }

  function dispatchPayload(body, entryOrBatch, { preferBeacon = false } = {}) {
    if (isTransportBlocked()) {
      droppedCount += Array.isArray(entryOrBatch) ? entryOrBatch.length : 1;
      return;
    }
    if (typeof customSend === 'function') {
      try { customSend(endpoint, body, entryOrBatch); } catch { /* ignore */ }
      return;
    }
    try {
      const beaconFn = typeof sendBeaconFn === 'function'
        ? sendBeaconFn
        : (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function'
          ? (u, b) => navigator.sendBeacon(u, b)
          : null);
      const doFetch = typeof fetchFn === 'function'
        ? fetchFn
        : (typeof fetch === 'function' ? fetch : null);

      const sendViaBeacon = () => {
        if (!beaconFn) return false;
        const blob = typeof Blob !== 'undefined' ? new Blob([body], { type: 'text/plain;charset=UTF-8' }) : body;
        return !!beaconFn(endpoint, blob);
      };

      if (preferBeacon && sendViaBeacon()) return;

      if (doFetch) {
        if (!preferBeacon && inFlight > 0) {
          droppedCount += Array.isArray(entryOrBatch) ? entryOrBatch.length : 1;
          return;
        }
        inFlight += 1;
        let controller = null;
        let timeoutTimer = null;
        if (!preferBeacon && requestTimeoutMs > 0 && typeof AbortController === 'function') {
          try {
            controller = new AbortController();
            timeoutTimer = setTimeout(() => {
              try { controller.abort(); } catch { /* ignore */ }
            }, requestTimeoutMs);
            if (timeoutTimer && typeof timeoutTimer.unref === 'function') timeoutTimer.unref();
          } catch {
            controller = null;
            timeoutTimer = null;
          }
        }
        const fetchOpts = {
          method: 'POST',
          mode: 'cors',
          keepalive: true,
          headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
          body,
          ...(controller ? { signal: controller.signal } : {}),
        };
        Promise.resolve(doFetch(endpoint, fetchOpts)).then((res) => {
          if (timeoutTimer !== null) clearTimeout(timeoutTimer);
          inFlight = Math.max(0, inFlight - 1);
          if (!res) {
            recordFailure(0, 0, 'empty-response', false);
            return;
          }
          const status = Number(res.status) || 0;
          const retryAfterMs = parseRetryAfterMs(readHeader(res, 'Retry-After'));
          const sampleHdr = readHeader(res, 'X-Telemetry-Sample').trim();
          const nextSampleRate = sampleHdr !== '' ? Number(sampleHdr) : NaN;
          if (res.ok) {
            recordSuccess(status, retryAfterMs, nextSampleRate);
            try {
              if (res.body && typeof res.body.cancel === 'function') {
                res.body.cancel().catch(() => {});
              }
            } catch { /* ignore */ }
            return;
          }
          if (status === 401 || status === 403 || status === 404 || status === 405 || status === 410) {
            recordFailure(status, retryAfterMs, `http-${status}`, true);
            return;
          }
          if (status === 413) {
            lastStatus = 413;
            lastError = 'http-413';
            droppedCount += Array.isArray(entryOrBatch) ? entryOrBatch.length : 1;
            return;
          }
          recordFailure(status, retryAfterMs, `http-${status}`, false);
        }, (err) => {
          if (timeoutTimer !== null) clearTimeout(timeoutTimer);
          inFlight = Math.max(0, inFlight - 1);
          const errCode = (err && err.name === 'AbortError') ? 'timeout' : 'network-error';
          recordFailure(0, 0, errCode, false);
        }).catch(() => {});
        return;
      }

      if (!preferBeacon) {
        sendViaBeacon();
      }
    } catch {
      // Never disturb rendering if collector is offline
    }
  }

  function flushSendQueue({ preferBeacon = false } = {}) {
    if (batchTimer !== null) {
      clearTimeout(batchTimer);
      batchTimer = null;
    }
    if (sendQueue.length === 0) return;
    const batch = sendQueue.splice(0, sendQueue.length);
    sendQueueBytes = 0;
    if (isTransportBlocked() || (!preferBeacon && typeof customSend !== 'function' && inFlight > 0)) {
      droppedCount += batch.length;
      return;
    }
    if (batch.length === 1) {
      dispatchPayload(batch[0].json, batch[0].entry, { preferBeacon });
      return;
    }
    const payload = `{"episodes":[${batch.map((b) => b.json).join(',')}]}`;
    dispatchPayload(payload, batch.map((b) => b.entry), { preferBeacon });
  }

  function sendToCollector(entry, reason = 'auto') {
    if (isTransportBlocked()) {
      droppedCount += 1;
      clearSendQueue();
      return;
    }
    if (reason !== 'marker' && sampleRate < 1 && random() >= sampleRate) {
      droppedCount += 1;
      return;
    }
    const preferBeacon = reason === 'hidden' || reason === 'pagehide';
    const body = JSON.stringify(entry);
    const immediate = batchDelayMs <= 0
      || reason === 'hidden'
      || reason === 'pagehide'
      || reason === 'idle-sleep'
      || reason === 'marker';
    if (immediate) {
      if (sendQueue.length > 0) {
        if (sendQueueBytes + body.length + 32 <= batchMaxBytes) {
          sendQueue.push({ entry, json: body });
          sendQueueBytes += body.length + 1;
          flushSendQueue({ preferBeacon });
          return;
        }
        flushSendQueue({ preferBeacon });
      }
      dispatchPayload(body, entry, { preferBeacon });
      return;
    }
    if (sendQueue.length > 0 && (sendQueueBytes + body.length + 32 > batchMaxBytes || sendQueue.length >= batchMaxItems)) {
      flushSendQueue({ preferBeacon: false });
    }
    sendQueue.push({ entry, json: body });
    sendQueueBytes += body.length + 1;
    if (sendQueue.length >= batchMaxItems || sendQueueBytes >= batchMaxBytes) {
      flushSendQueue({ preferBeacon: false });
      return;
    }
    if (batchTimer === null) {
      batchTimer = setTimeout(() => {
        batchTimer = null;
        flushSendQueue({ preferBeacon: false });
      }, batchDelayMs);
      if (batchTimer && typeof batchTimer.unref === 'function') batchTimer.unref();
    }
  }

  function setEndpoint(url) {
    const raw = typeof url === 'string' ? url.trim() : '';
    const low = raw.toLowerCase();
    resetTransportHealth();
    clearSendQueue();
    if (!raw || low === 'off' || low === '0' || low === 'false' || low === 'none') {
      endpoint = '';
      safeStorageSet(storage, SKIP_LOG_ENDPOINT_KEY, null);
      if (defaultEndpoint) safeStorageSet(storage, SKIP_LOG_DISABLED_KEY, '1');
      return '';
    }
    if (low === 'on' || low === 'default' || low === '1' || low === 'true') {
      safeStorageSet(storage, SKIP_LOG_DISABLED_KEY, null);
      safeStorageSet(storage, SKIP_LOG_ENDPOINT_KEY, null);
      endpoint = defaultEndpoint;
      return endpoint;
    }
    const norm = normalizeEndpoint(raw);
    if (norm) {
      safeStorageSet(storage, SKIP_LOG_DISABLED_KEY, null);
      safeStorageSet(storage, SKIP_LOG_ENDPOINT_KEY, norm);
      endpoint = norm;
    } else {
      safeStorageSet(storage, SKIP_LOG_ENDPOINT_KEY, null);
      endpoint = '';
    }
    return endpoint;
  }

  function close() {
    flushSendQueue({ preferBeacon: true });
    clearPersistTimer();
  }

  return {
    loadStoredReports,
    persistNow,
    schedulePersist,
    isPersistDirty: () => persistDirty,
    flushSendQueue,
    sendToCollector,
    setEndpoint,
    getEndpoint: () => endpoint,
    hasExplicitEndpointParam: () => hasExplicitEndpointParam,
    getTransportState: () => ({
      endpoint,
      circuitOpen,
      consecutiveFailures,
      backoffUntil,
      inFlight,
      droppedCount,
      sampleRate,
      lastStatus,
      lastError,
    }),
    close,
  };
}

/**
 * Create DOM pointer/wheel/slider capture + batching controller for `createSkipLogger`.
 */
export function createGestureCaptureController({
  now,
  perfNow,
  cleanupFns,
  getEpisodeStartMs,
  getEpisodeStartPerfMs,
  getSync,
  snapshotFidelity,
  snapshotFluidStats,
  snapshotPaintState,
  getGhostWindowMax,
  readCurrentZoom,
  readCurrentGhostSerial,
  getWheelKind,
  noteActivity,
  noteInteractionStart,
  noteZoomSample,
  recordAction,
  recordEvent = null,
  pushTrace,
  getEventSeq = null,
  getJsErrorCount = null,
  getAddressHash = null,
  pushSwipe,
  getSwipeCount,
  getTierEventCount,
  samplePendingLatencies,
  sampleSwipeRuntime,
  finalizeOpenSwipe,
  setOpenSwipe,
  onMotionEnd,
} = {}) {
  let wheelBatch = null;
  let wheelBatchTimer = null;
  let slideBatch = null;
  let slideBatchTimer = null;
  let lastDragEndAt = -1e9;
  const deadClickCleanups = new Set();

  function flushWheelBatch() {
    if (wheelBatchTimer !== null) { clearTimeout(wheelBatchTimer); wheelBatchTimer = null; }
    if (!wheelBatch) return;
    samplePendingLatencies();
    const b = wheelBatch;
    wheelBatch = null;
    if (b.dx === 0 && b.dy === 0) return;

    const st = getSync();
    const fid = snapshotFidelity();
    let gw = null;
    let ghostMax = 0;
    let ghostFrames = 0;
    if (b.startGhostSerial !== null && typeof getGhostWindowMax === 'function') {
      try {
        gw = getGhostWindowMax(b.startGhostSerial);
        ghostMax = Number(gw && gw.maxScore) || 0;
        ghostFrames = Math.max(0, Math.round(Number(gw && gw.ghostFrames) || 0));
      } catch { /* ignore */ }
    } else if (fid) {
      const gScore = Number(fid.ghost && fid.ghost.score) || 0;
      const gMaxNow = Number(fid.ghost && fid.ghost.maxScore) || Number(fid.ghostMax) || 0;
      const gFrNow = Number(fid.ghost && fid.ghost.ghostFrames) || 0;
      ghostMax = Math.max(gScore, gMaxNow > (b.startGhostMax || 0) ? gMaxNow : 0);
      ghostFrames = Math.max(0, Math.round(gFrNow - (b.startGhostFrames || 0)));
    }
    b.ghostMax = ghostMax;
    b.ghostFrames = ghostFrames;
    const endZoom = readCurrentZoom();
    if (endZoom !== null) {
      b.endZoom = endZoom;
      noteZoomSample(endZoom);
    }
    if (!b.wheelKind && typeof getWheelKind === 'function') {
      try { b.wheelKind = String(getWheelKind() || '').slice(0, 16); } catch { /* ignore */ }
    }
    const zoomed = Number.isFinite(b.startZoom) && Number.isFinite(b.endZoom) && Math.abs(b.endZoom - b.startZoom) > 1e-3;
    b.routed = zoomed || b.op === 'zoom' ? 'zoom' : 'pan';
    const epStartMs = getEpisodeStartMs();
    const epStartPerfMs = getEpisodeStartPerfMs();
    pushTrace(formatWheelStep(b, epStartMs));

    const endFrames = st ? (Number(st.frames) || 0) : (b.startFrames || 0);
    const endSkips = st ? (Number(st.skips) || 0) : (b.startSkips || 0);
    const endPops = fid ? (Number(fid.pops) || 0) : (b.startPops || 0);
    const frames = Math.max(0, endFrames - (b.startFrames || 0));
    const skips = Math.max(0, endSkips - (b.startSkips || 0));
    const pops = Math.max(0, endPops - (b.startPops || 0));
    const tierChanges = Math.max(0, getTierEventCount() - (b.startTierEventsIdx || 0));

    if ((ghostMax >= 0.40 || skips > 0 || pops > 0) && getSwipeCount() < MAX_SWIPES_PER_EPISODE) {
      let handedMaxMs = 0;
      const events = st && Array.isArray(st.events) ? st.events : [];
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        if (!ev) continue;
        if (relMsFromEventTime(ev.at, epStartMs, epStartPerfMs) >= (b.startRelMs || 0)) {
          const hm = Number(ev.handedMs ?? ev.handoverMs ?? ev.lateMs ?? ev.ms ?? 0);
          if (Number.isFinite(hm) && hm > handedMaxMs) handedMaxMs = hm;
        }
      }
      if (frames > 0 && st && typeof st.handoverMs === 'object' && st.handoverMs !== null) {
        const wMs = Number(st.handoverMs.worst ?? 0);
        if (Number.isFinite(wMs) && wMs > (b.startHandoverWorst || 0) && wMs > handedMaxMs) handedMaxMs = wMs;
      }
      const dt = Math.max(0, Math.round(b.lastAt - b.t0));
      const normDx = b.dx / Math.max(1, b.rectW || 1);
      const normDy = b.dy / Math.max(1, b.rectH || 1);
      const dist = Math.hypot(normDx, normDy);
      const vPeakPx = Math.max(
        Number(gw && gw.scrollVelPx) || 0,
        dt > 0 ? Math.hypot(b.dx, b.dy) / (dt / 1000) : (b.maxDeltaPx || 0) * 60
      );
      const stepMaxPx = Math.max(Number(gw && gw.stepPx) || 0, b.maxDeltaPx || 0);
      pushSwipe(formatSwipeEntry({
        op: b.op,
        target: b.target,
        t: Math.max(0, Math.round(b.t0 - epStartMs)),
        dt,
        x0: round3(b.x),
        y0: round3(b.y),
        x1: round3(b.x),
        y1: round3(b.y),
        dist: round3(dist),
        pathLen: round3(dist),
        straightness: 1,
        angleDeg: Math.round(((Math.atan2(b.dy, b.dx) * 180 / Math.PI) + 360) % 360),
        dir: swipeDirFromDelta(b.dx, b.dy),
        flick: false,
        ptr: 'wheel',
        fingers: b.op === 'zoom' ? 2 : 1,
        vMean: dt > 0 ? round3(dist / (dt / 1000)) : 0,
        vRelease: 0,
        vPeakPx: round1(vPeakPx),
        stepMaxPx: round1(stepMaxPx),
        ghostMax,
        ghostFrames,
      }, {
        frames,
        skips,
        pops,
        tierChanges,
        coastMs: 0,
        firstFrameMs: b.firstFrameMs !== null ? b.firstFrameMs : (frames > 0 && handedMaxMs > 0 ? handedMaxMs : null),
        handedMaxMs,
        surrogate: false,
      }));
    }
  }

  function flushSlideBatch() {
    if (slideBatchTimer !== null) { clearTimeout(slideBatchTimer); slideBatchTimer = null; }
    if (!slideBatch) return;
    const b = slideBatch;
    slideBatch = null;
    pushTrace(formatSlideStep(b, getEpisodeStartMs()));
  }

  function attachGestureCapture({ patternEl = null, surfaceEl = null, cardsEl = null, isPainting = null } = {}) {
    const activePointers = new Map();
    const lastSliderVal = typeof WeakMap !== 'undefined' ? new WeakMap() : null;

    const bindPointerTarget = (el, targetKind) => {
      if (!el || typeof el.addEventListener !== 'function') return;
      let cachedRect = null;
      const getRect = () => {
        if (cachedRect) return cachedRect;
        if (typeof el.getBoundingClientRect === 'function') {
          cachedRect = el.getBoundingClientRect();
        } else {
          cachedRect = { left: 0, top: 0, width: el.clientWidth || 1, height: el.clientHeight || 1 };
        }
        return cachedRect;
      };
      const invalidateRect = () => { cachedRect = null; };
      let resizeObserver = null;
      if (typeof ResizeObserver === 'function') {
        try {
          resizeObserver = new ResizeObserver(invalidateRect);
          resizeObserver.observe(el);
        } catch {
          resizeObserver = null;
        }
      }
      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('resize', invalidateRect, { passive: true });
      }
      const onDown = (ev) => {
        if (!ev) return;
        flushWheelBatch();
        flushSlideBatch();
        if (activePointers.size === 0) finalizeOpenSwipe(now());
        const rect = getRect();
        const w = Math.max(1, rect.width || el.clientWidth || 1);
        const h = Math.max(1, rect.height || el.clientHeight || 1);
        const x0 = clamp01((ev.clientX - rect.left) / w);
        const y0 = clamp01((ev.clientY - rect.top) / h);
        const op = targetKind === 'surface'
          ? 'surface-drag'
          : ((typeof isPainting === 'function' && isPainting()) ? 'paint' : 'drag');
        const t0 = now();
        noteActivity(t0);
        const pt = perfNow();
        const st0 = getSync();
        const fid0 = snapshotFidelity();
        const fl0 = snapshotFluidStats();
        const fingersNow = activePointers.size + 1;
        for (const existing of activePointers.values()) {
          if (fingersNow > existing.maxFingers) existing.maxFingers = fingersNow;
        }
        activePointers.set(ev.pointerId, {
          op,
          target: targetKind,
          t0,
          perfT0: pt,
          lastT: pt,
          tailT: pt,
          x0,
          y0,
          x1: x0,
          y1: y0,
          tailX: x0,
          tailY: y0,
          pathLen: 0,
          vPeakPx: 0,
          stepMaxPx: 0,
          maxFingers: fingersNow,
          startFrames: st0 ? (Number(st0.frames) || 0) : 0,
          startSkips: st0 ? (Number(st0.skips) || 0) : 0,
          startPops: fid0 ? (Number(fid0.pops) || 0) : 0,
          startTierEventsIdx: getTierEventCount(),
          startGhostSerial: readCurrentGhostSerial(),
          startGhostMax: Number(fid0 && fid0.ghost && fid0.ghost.maxScore) || Number(fid0 && fid0.ghostMax) || 0,
          startGhostFrames: Number(fid0 && fid0.ghost && fid0.ghost.ghostFrames) || 0,
          startHandoverWorst: (st0 && typeof st0.handoverMs === 'object' && st0.handoverMs !== null)
            ? (Number(st0.handoverMs.worst) || 0)
            : 0,
          firstFrameMs: null,
          ghostMax: 0,
          ghostFrames: 0,
          surrogate: !!(fl0 && fl0.swipeSurrogateActive),
          startSurrogateFrames: Number(fl0 && fl0.swipeSurrogateFrames) || 0,
          rect,
          ptr: ev.pointerType || 'mouse',
        });
        recordAction(op);
        noteInteractionStart(op);
      };
      const onMove = (ev) => {
        const p = activePointers.get(ev.pointerId);
        if (!p) return;
        noteActivity();
        const w = Math.max(1, p.rect.width || 1);
        const h = Math.max(1, p.rect.height || 1);
        const nx = clamp01((ev.clientX - p.rect.left) / w);
        const ny = clamp01((ev.clientY - p.rect.top) / h);
        const pt = perfNow();
        const dxNorm = nx - p.x1;
        const dyNorm = ny - p.y1;
        const segLenNorm = Math.hypot(dxNorm, dyNorm);
        p.pathLen += segLenNorm;
        const stepPx = Math.hypot(dxNorm * w, dyNorm * h);
        if (stepPx > p.stepMaxPx) p.stepMaxPx = stepPx;
        if (pt > p.lastT) {
          const dtSec = Math.max(0.004, (pt - p.lastT) / 1000);
          const instVPx = stepPx / dtSec;
          if (instVPx > p.vPeakPx) p.vPeakPx = instVPx;
        }
        if (activePointers.size > p.maxFingers) p.maxFingers = activePointers.size;
        sampleSwipeRuntime(p, pt);
        if (pt - p.tailT >= 60) {
          p.tailX = p.x1;
          p.tailY = p.y1;
          p.tailT = p.lastT;
        }
        p.x1 = nx;
        p.y1 = ny;
        p.lastT = pt;
      };
      const onUp = (ev) => {
        const p = activePointers.get(ev.pointerId);
        if (!p) return;
        activePointers.delete(ev.pointerId);
        const tNow = now();
        noteActivity(tNow);
        const ptNow = perfNow();
        sampleSwipeRuntime(p, ptNow);
        const dt = Math.max(0, Math.round(tNow - p.t0));
        const tailDt = Math.max(16, p.lastT - p.tailT);
        const tailDist = Math.hypot(p.x1 - p.tailX, p.y1 - p.tailY);
        const flick = tailDist > 0.025 && (tailDist / (tailDt / 1000)) > 0.35;
        const epStartMs = getEpisodeStartMs();
        const traceStep = {
          op: p.op,
          t: Math.max(0, Math.round(p.t0 - epStartMs)),
          dt,
          x0: round3(p.x0),
          y0: round3(p.y0),
          x1: round3(p.x1),
          y1: round3(p.y1),
          flick,
          ptr: p.ptr,
        };
        if (p.op === 'paint') {
          const ps = snapshotPaintState(true);
          if (ps) {
            if (Number.isFinite(ps.radius)) traceStep.brushPx = ps.radius;
            if (ps.ink) traceStep.ink = ps.ink;
          }
        }
        pushTrace(traceStep);
        const dx = p.x1 - p.x0;
        const dy = p.y1 - p.y0;
        const dist = Math.hypot(dx, dy);
        const pathLen = Math.max(dist, p.pathLen);
        if (flick || dist >= 0.012 || pathLen >= 0.015) {
          lastDragEndAt = tNow;
          const straightness = pathLen > 1e-4 ? Math.min(1, dist / pathLen) : 1;
          const angleDeg = Math.round(((Math.atan2(dy, dx) * 180 / Math.PI) + 360) % 360);
          setOpenSwipe({
            op: p.op,
            target: p.target,
            t: Math.max(0, Math.round(p.t0 - epStartMs)),
            dt,
            upT: tNow,
            startT: p.t0,
            startRelMs: Math.max(0, Math.round(p.t0 - epStartMs)),
            startPerfT: p.perfT0,
            x0: round3(p.x0),
            y0: round3(p.y0),
            x1: round3(p.x1),
            y1: round3(p.y1),
            dist: round3(dist),
            pathLen: round3(pathLen),
            straightness: round3(straightness),
            angleDeg,
            dir: swipeDirFromDelta(dx, dy),
            flick,
            ptr: p.ptr,
            fingers: p.maxFingers || 1,
            vMean: dt > 0 ? round3(dist / (dt / 1000)) : 0,
            vRelease: round3(tailDist / (tailDt / 1000)),
            vPeakPx: round1(p.vPeakPx),
            stepMaxPx: round1(p.stepMaxPx),
            startFrames: p.startFrames,
            startSkips: p.startSkips,
            startPops: p.startPops,
            startTierEventsIdx: p.startTierEventsIdx,
            startGhostSerial: p.startGhostSerial,
            startGhostMax: p.startGhostMax,
            startGhostFrames: p.startGhostFrames,
            startHandoverWorst: p.startHandoverWorst,
            firstFrameMs: p.firstFrameMs,
            ghostMax: p.ghostMax,
            ghostFrames: p.ghostFrames,
            handedMaxMs: 0,
            surrogate: p.surrogate,
            startSurrogateFrames: p.startSurrogateFrames || 0,
          });
        }
        onMotionEnd();
      };
      const onWheel = (ev) => {
        if (!ev) return;
        flushSlideBatch();
        const tNow = now();
        noteActivity(tNow);
        const op = (ev.ctrlKey || ev.metaKey) ? 'zoom' : 'wheel';
        if (wheelBatch && (wheelBatch.op !== op || wheelBatch.target !== targetKind || tNow - wheelBatch.lastAt > 250)) {
          flushWheelBatch();
        }
        if (!wheelBatch) {
          const rect = getRect();
          const w = Math.max(1, rect.width || 1);
          const h = Math.max(1, rect.height || 1);
          const st0 = getSync();
          const fid0 = snapshotFidelity();
          const z0 = readCurrentZoom();
          if (z0 !== null) noteZoomSample(z0);
          wheelBatch = {
            op,
            target: targetKind,
            t0: tNow,
            lastAt: tNow,
            startPerfT: perfNow(),
            firstFrameMs: null,
            events: 0,
            maxGapMs: 0,
            startRelMs: Math.max(0, Math.round(tNow - getEpisodeStartMs())),
            dx: 0,
            dy: 0,
            maxDeltaPx: 0,
            deltaMode: Number(ev.deltaMode) || 0,
            wheelKind: typeof getWheelKind === 'function' ? (() => { try { return String(getWheelKind() || '').slice(0, 16); } catch { return ''; } })() : '',
            startZoom: z0,
            endZoom: z0,
            rectW: w,
            rectH: h,
            x: clamp01((ev.clientX - rect.left) / w),
            y: clamp01((ev.clientY - rect.top) / h),
            startFrames: st0 ? (Number(st0.frames) || 0) : 0,
            startSkips: st0 ? (Number(st0.skips) || 0) : 0,
            startPops: fid0 ? (Number(fid0.pops) || 0) : 0,
            startTierEventsIdx: getTierEventCount(),
            startGhostSerial: readCurrentGhostSerial(),
            startGhostMax: Number(fid0 && fid0.ghost && fid0.ghost.maxScore) || Number(fid0 && fid0.ghostMax) || 0,
            startGhostFrames: Number(fid0 && fid0.ghost && fid0.ghost.ghostFrames) || 0,
            startHandoverWorst: (st0 && typeof st0.handoverMs === 'object' && st0.handoverMs !== null)
              ? (Number(st0.handoverMs.worst) || 0)
              : 0,
          };
        }
        const evDx = Number(ev.deltaX) || 0;
        const evDy = Number(ev.deltaY) || 0;
        if (wheelBatch.events > 0) {
          const gapMs = Math.max(0, tNow - wheelBatch.lastAt);
          if (gapMs > wheelBatch.maxGapMs) wheelBatch.maxGapMs = gapMs;
        }
        wheelBatch.events += 1;
        wheelBatch.dx += evDx;
        wheelBatch.dy += evDy;
        const evMode = Number(ev.deltaMode) || 0;
        if (evMode > (wheelBatch.deltaMode || 0)) wheelBatch.deltaMode = evMode;
        const dMag = Math.hypot(evDx, evDy);
        if (dMag > wheelBatch.maxDeltaPx) wheelBatch.maxDeltaPx = dMag;
        wheelBatch.lastAt = tNow;
        samplePendingLatencies();
        if (wheelBatchTimer !== null) clearTimeout(wheelBatchTimer);
        wheelBatchTimer = setTimeout(() => { flushWheelBatch(); }, 260);
        if (wheelBatchTimer && typeof wheelBatchTimer.unref === 'function') wheelBatchTimer.unref();
        recordAction(op);
        noteInteractionStart(op);
        onMotionEnd();
      };

      el.addEventListener('pointerdown', onDown, { passive: true });
      el.addEventListener('pointermove', onMove, { passive: true });
      el.addEventListener('pointerup', onUp, { passive: true });
      el.addEventListener('pointercancel', onUp, { passive: true });
      el.addEventListener('wheel', onWheel, { passive: true });
      cleanupFns.push(() => {
        if (resizeObserver) { try { resizeObserver.disconnect(); } catch {} resizeObserver = null; }
        if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
          window.removeEventListener('resize', invalidateRect);
        }
        el.removeEventListener('pointerdown', onDown);
        el.removeEventListener('pointermove', onMove);
        el.removeEventListener('pointerup', onUp);
        el.removeEventListener('pointercancel', onUp);
        el.removeEventListener('wheel', onWheel);
      });
    };

    bindPointerTarget(patternEl, 'pattern');
    bindPointerTarget(surfaceEl, 'surface');

    if (cardsEl && typeof cardsEl.addEventListener === 'function') {
      const onInput = (ev) => {
        const input = ev && ev.target;
        if (!input || input.tagName !== 'INPUT' || input.type !== 'range') return;
        flushWheelBatch();
        const tNow = now();
        const idStr = String(input.id || '');
        const card = typeof input.closest === 'function' ? input.closest('.card') : null;
        const cutId = (card && card.dataset && card.dataset.cut) ? String(card.dataset.cut) : idStr.replace(/^(?:len|tw)/, '');
        const param = idStr.startsWith('tw') ? 'tw' : 'len';
        const val = Number(input.value);
        if (!Number.isFinite(val)) return;
        if (slideBatch && (slideBatch.cutId !== cutId || slideBatch.param !== param || tNow - slideBatch.lastAt > 350)) {
          flushSlideBatch();
        }
        if (!slideBatch) {
          const defVal = Number(input.defaultValue);
          const from = (lastSliderVal && lastSliderVal.has(input))
            ? lastSliderVal.get(input)
            : (Number.isFinite(defVal) ? defVal : val);
          slideBatch = { op: 'slide', t0: tNow, lastAt: tNow, cutId, param, from, to: val };
        } else {
          slideBatch.to = val;
          slideBatch.lastAt = tNow;
        }
        if (lastSliderVal) lastSliderVal.set(input, val);
        if (slideBatchTimer !== null) clearTimeout(slideBatchTimer);
        slideBatchTimer = setTimeout(() => { flushSlideBatch(); }, 360);
        recordAction('slide');
        onMotionEnd();
      };
      const onChange = (ev) => {
        const input = ev && ev.target;
        if (!input || input.tagName !== 'INPUT' || input.type !== 'range') return;
        const val = Number(input.value);
        if (lastSliderVal && Number.isFinite(val)) lastSliderVal.set(input, val);
        flushSlideBatch();
        onMotionEnd();
      };
      cardsEl.addEventListener('input', onInput, { passive: true });
      cardsEl.addEventListener('change', onChange, { passive: true });
      cleanupFns.push(() => {
        cardsEl.removeEventListener('input', onInput);
        cardsEl.removeEventListener('change', onChange);
      });
    }

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function' && typeof MutationObserver === 'function' && typeof recordEvent === 'function') {
      const onClickCapture = (ev) => {
        const target = ev && ev.target;
        const btn = target && typeof target.closest === 'function' ? target.closest('button, [role="button"]') : null;
        if (!btn || ev.defaultPrevented) return;
        if (btn.disabled || (typeof btn.getAttribute === 'function' && btn.getAttribute('aria-disabled') === 'true')) return;
        if (btn.isConnected === false) return;
        const tClick = now();
        if (tClick - lastDragEndAt < 120) return;
        const seq0 = typeof getEventSeq === 'function' ? getEventSeq() : 0;
        const hash0 = typeof getAddressHash === 'function' ? getAddressHash() : '';
        const err0 = typeof getJsErrorCount === 'function' ? getJsErrorCount() : 0;
        const rawLabel = (
          (btn.id ? String(btn.id) : '')
          || (typeof btn.getAttribute === 'function' ? (btn.getAttribute('data-action') || btn.getAttribute('aria-label') || '') : '')
          || String(btn.textContent || '')
        ).trim().slice(0, 32);
        let mutCount = 0;
        let obs = null;
        const rootNode = document.body || document.documentElement;
        if (!rootNode) return;
        try {
          obs = new MutationObserver(() => { mutCount++; });
          obs.observe(rootNode, { subtree: true, childList: true, attributes: true, characterData: true });
        } catch {
          return;
        }
        let timerId = null;
        const cancelDeadClick = () => {
          if (timerId !== null) { clearTimeout(timerId); timerId = null; }
          if (obs) { try { obs.disconnect(); } catch {} obs = null; }
          deadClickCleanups.delete(cancelDeadClick);
        };
        timerId = setTimeout(() => {
          timerId = null;
          if (obs) { try { obs.disconnect(); } catch {} obs = null; }
          deadClickCleanups.delete(cancelDeadClick);
          const seq1 = typeof getEventSeq === 'function' ? getEventSeq() : seq0;
          const hash1 = typeof getAddressHash === 'function' ? getAddressHash() : hash0;
          const err1 = typeof getJsErrorCount === 'function' ? getJsErrorCount() : err0;
          if (mutCount === 0 && seq1 === seq0 && hash1 === hash0 && err1 === err0) {
            recordEvent('dead-click', { id: String(btn.id || '').slice(0, 32), label: rawLabel });
          }
        }, 280);
        if (timerId && typeof timerId.unref === 'function') timerId.unref();
        deadClickCleanups.add(cancelDeadClick);
      };
      document.addEventListener('click', onClickCapture, { capture: true, passive: true });
      cleanupFns.push(() => {
        document.removeEventListener('click', onClickCapture, { capture: true });
        for (const fn of [...deadClickCleanups]) fn();
      });
    }

    return () => {
      while (cleanupFns.length) {
        const fn = cleanupFns.pop();
        try { fn(); } catch { /* ignore */ }
      }
    };
  }

  return {
    attachGestureCapture,
    flushWheelBatch,
    flushSlideBatch,
    hasPendingWheel: () => Boolean(wheelBatch),
    isWheelRecentlyActive: (tNow) => Boolean(wheelBatch && tNow - wheelBatch.lastAt < 120),
    sampleWheelLatency(framesNow, ptNow) {
      if (wheelBatch && wheelBatch.firstFrameMs === null && framesNow > wheelBatch.startFrames) {
        wheelBatch.firstFrameMs = Math.max(0, ptNow - wheelBatch.startPerfT);
      }
    },
    close() {
      if (wheelBatchTimer !== null) { clearTimeout(wheelBatchTimer); wheelBatchTimer = null; }
      if (slideBatchTimer !== null) { clearTimeout(slideBatchTimer); slideBatchTimer = null; }
      for (const fn of [...deadClickCleanups]) fn();
    },
  };
}
