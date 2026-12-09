// skip-log.js — zero-UI smooth & skip telemetry recorder for Fenchel-Nielsen.
// Records smooth and skipped motion episodes (count, frames, orbifold/print/chart/zoom/tier,
// recent user actions, gesture trace, rendering delays, top perf stages, and device/GPU info)
// into a localStorage ring buffer and optionally beacons them to a collector endpoint.
// Zero-overhead fast path when idle/inside rAF: all summary/JSON/beacon work runs at flush time only.

import {
  DEFAULT_TELEMETRY_ENDPOINT,
  DEFAULT_DASHBOARD_URL,
  SKIP_LOG_STORAGE_KEY,
  SKIP_LOG_ENDPOINT_KEY,
  SKIP_LOG_DISABLED_KEY,
  SKIP_LOG_DEVICE_ID_KEY,
  SKIP_LOG_DEVICE_NAME_KEY,
  SKIP_LOG_MAX_ENTRIES,
  MAX_ACTIONS_PER_EPISODE,
  MAX_TRACE_STEPS,
  MAX_SWIPES_PER_EPISODE,
  MAX_TIER_EVENTS,
  GRADE_RANK,
  AUTO_HOST_RE,
  safeStorageGet,
  safeStorageSet,
  readParam,
  parseSkipLogParam,
  normalizeEndpoint,
  classifyHost,
  randomToken,
  clamp01,
  round1,
  round2,
  round3,
  shortGpuLabel,
  collectDeviceInfo,
  normalizeViewSnapshot,
  formatWheelStep,
  formatUiEventStep,
  formatSlideStep,
  compactReportForStorage,
  formatTopStages,
  swipeDirFromDelta,
  relMsFromEventTime,
  formatSwipeEntry,
  formatTierEventEntry,
  createSlowNotesCollector,
  formatSkipEventsBatch,
  formatPopAndNearMissBatch,
  formatAnomaliesBatch,
  formatFidelityAndDiagnostics,
  summarizeSkipReports,
} from './skip-log-format.js';

export {
  DEFAULT_TELEMETRY_ENDPOINT,
  DEFAULT_DASHBOARD_URL,
  SKIP_LOG_STORAGE_KEY,
  SKIP_LOG_ENDPOINT_KEY,
  SKIP_LOG_DISABLED_KEY,
  SKIP_LOG_DEVICE_ID_KEY,
  SKIP_LOG_DEVICE_NAME_KEY,
  SKIP_LOG_MAX_ENTRIES,
  parseSkipLogParam,
  normalizeEndpoint,
  summarizeSkipReports,
} from './skip-log-format.js';

const PERSIST_IDLE_MS = 800;
const ACTION_WINDOW_MS = 12_000;

/**
 * Create a lightweight smooth + skip telemetry recorder bound to `syncMon` and page view state.
 *
 * `deps`:
 *  - `getSync()`: returns sync stats `{ skips, frames, clockHz, displayHz, by, handoverMs, usualMs, worstMs, latencyMs, slowFrames, events }`
 *  - `getView()`: returns `{ sig, kind, print, chart, mode, jetsLook, zoom, tier, toy, decomposing, playing, url }`
 *  - `getLatency?()`: returns `latencyMeter.stats()` `{ recentFps, medianMs, p95Ms, p99Ms, worstMs }`
 *  - `getPerfStages?()`: returns `perf.summary(...).stages`
 *  - `getAddressHash?()`: returns current canonical hash string
 *  - `app?`: `'cut' | 'simple'`
 *  - `defaultEndpoint?`: fallback collector URL on allowlisted live hosts
 *  - `getDeviceClass?()`: optional device tier/class string
 *  - `getGpuRenderer?()`: optional WebGL GPU renderer string
 *  - `getGpuMetrics?()`: optional GPU metrics snapshot `{ gpuMs, gpuMsP95, gpuMsMax, fboPasses, drawCalls, renderW, renderH, simRes, dyeRes, childActive, childRes, cuspCount, bloomLevels, shutTaps, compiledThisFrame, fboAllocThisFrame, totalCompiles, totalFboAllocs }`
 *  - `getFramePhase?()`: optional frame phase snapshot `{ phase, jsMs, stage, resChanged }`
 *  - `storage?`: Storage implementation (defaults to `globalThis.localStorage`)
 *  - `send?`: custom sender `(endpoint, jsonString, entry) => void` (defaults to `sendBeacon` / `fetch`)
 *  - `now?`: epoch ms clock (defaults to `Date.now`)
 *  - `perfNow?`: monotonic ms clock (defaults to `performance.now`)
 *  - `search?`, `hash?`, `hostname?`, `protocol?`, `origin?`, `webdriver?`, `navigator?`: overrides for tests
 *  - `flushDelayMs?`: debounce after skip/pop/anomaly burst (default `12000`)
 *  - `idleFlushDelayMs?`: idle flush after motion ends (default `8000`)
 *  - `maxEpisodeMs?`: periodic flush interval for active motion (default `60000`)
 *  - `smoothPeriodicMs?`: initial periodic interval for zero-issue smooth Play (default `maxEpisodeMs`, `60000`, backing off to `180000` after `maxConsecutiveSmoothPeriodic`)
 *  - `batchDelayMs?`: client-side `{ episodes: [...] }` batching window (default `15000` for network transport, `0` when custom `deps.send` is injected)
 */
/** The device's store, or none. Inside another site's frame a browser may refuse the very read of `localStorage`
 *  (Chrome, where the frame may keep nothing: "Failed to read the 'localStorage' property from 'Window': Access is
 *  denied for this document"), and `typeof` does not shield from that: the page did not start there (found Mon 7 Dec
 *  2026, framing the page for his note of 21:16). */
function ownStorage() {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}

export function createSkipLogger(deps = {}) {
  const storage = deps.storage !== undefined
    ? deps.storage
    : ownStorage();
  const now = typeof deps.now === 'function' ? deps.now : () => Date.now();
  const perfNow = typeof deps.perfNow === 'function'
    ? deps.perfNow
    : () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : now());
  const flushDelayMs = Number.isFinite(deps.flushDelayMs) ? deps.flushDelayMs : 12000;
  const idleFlushDelayMs = Number.isFinite(deps.idleFlushDelayMs) ? deps.idleFlushDelayMs : 8000;
  const visitDwellMs = Number.isFinite(deps.visitDwellMs)
    ? Math.max(0, deps.visitDwellMs)
    : (deps.attachLifecycle === false ? 0 : 2000);
  const persistIdleMs = Number.isFinite(deps.persistIdleMs) ? deps.persistIdleMs : PERSIST_IDLE_MS;
  const maxEpisodeMs = Number.isFinite(deps.maxEpisodeMs) ? deps.maxEpisodeMs : 60000;
  const smoothPeriodicMs = Number.isFinite(deps.smoothPeriodicMs) ? deps.smoothPeriodicMs : maxEpisodeMs;
  const maxConsecutiveSmoothPeriodic = Number.isFinite(deps.maxConsecutiveSmoothPeriodic) ? deps.maxConsecutiveSmoothPeriodic : 2;
  const batchDelayMs = Number.isFinite(deps.batchDelayMs)
    ? Math.max(0, deps.batchDelayMs)
    : (typeof deps.send === 'function' ? 0 : 15000);
  const batchMaxItems = Number.isFinite(deps.batchMaxItems) ? Math.max(1, deps.batchMaxItems) : 5;
  const batchMaxBytes = Number.isFinite(deps.batchMaxBytes) ? Math.max(1024, deps.batchMaxBytes) : 28000;
  const maxEntries = Number.isFinite(deps.maxEntries) ? Math.min(SKIP_LOG_MAX_ENTRIES, Math.max(1, deps.maxEntries)) : SKIP_LOG_MAX_ENTRIES;
  const defaultEndpoint = normalizeEndpoint(deps.defaultEndpoint || '');
  const nav = deps.navigator !== undefined ? deps.navigator : (typeof navigator !== 'undefined' ? navigator : null);
  const loc = deps.location !== undefined ? deps.location : (typeof location !== 'undefined' ? location : null);
  const hostname = String(deps.hostname !== undefined ? deps.hostname : (loc && loc.hostname) || '');
  const protocol = String(deps.protocol !== undefined ? deps.protocol : (loc && loc.protocol) || '');
  const origin = String(deps.origin !== undefined ? deps.origin : (loc && loc.origin && loc.origin !== 'null' ? loc.origin : '') || '');
  const isWebdriver = !!(deps.webdriver !== undefined ? deps.webdriver : (nav && nav.webdriver));
  const host = classifyHost(hostname, protocol);
  const app = String(deps.app || 'cut');

  const searchStr = deps.search !== undefined ? deps.search : (loc && typeof loc.search === 'string' ? loc.search : '');
  const hashStr = deps.hash !== undefined ? deps.hash : (loc && typeof loc.hash === 'string' ? loc.hash : '');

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

  let deviceId = safeStorageGet(storage, SKIP_LOG_DEVICE_ID_KEY);
  if (!deviceId || typeof deviceId !== 'string' || !deviceId.trim()) {
    deviceId = 'dev_' + randomToken();
    safeStorageSet(storage, SKIP_LOG_DEVICE_ID_KEY, deviceId);
  }
  const sessionId = 'ses_' + randomToken();

  let deviceName = '';
  const paramDev = readParam('device', searchStr, hashStr);
  if (paramDev !== null) {
    const cleanDev = paramDev.trim().slice(0, 64);
    if (!cleanDev || /^(off|none|clear)$/i.test(cleanDev)) {
      safeStorageSet(storage, SKIP_LOG_DEVICE_NAME_KEY, null);
      deviceName = '';
    } else {
      safeStorageSet(storage, SKIP_LOG_DEVICE_NAME_KEY, cleanDev);
      deviceName = cleanDev;
    }
  } else {
    deviceName = String(safeStorageGet(storage, SKIP_LOG_DEVICE_NAME_KEY) || deps.deviceName || '').slice(0, 64);
  }

  let reports = [];
  {
    const raw = safeStorageGet(storage, SKIP_LOG_STORAGE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) reports = parsed.slice(-maxEntries);
      } catch {
        reports = [];
      }
    }
  }

  let paused = !!deps.paused;
  let lastReportedFrames = 0;
  let lastReportedSkips = 0;
  let lastReportedEventIdx = 0;
  let lastReportedEventFirst = -1;
  let lastReportedSlowIdx = 0;
  let lastReportedSlowFrame = -1;
  let lastReportedSyncSerial = -1;
  let lastReportedPops = 0;
  let lastReportedPopIdx = 0;
  let lastReportedPopSeq = -1;
  let lastReportedNearIdx = 0;
  let lastReportedNearSeq = -1;
  let lastReportedAnomIdx = 0;
  let lastReportedAnomSeq = -1;
  let lastReportedGhostSerial = -1;
  let lastReportedGhostMax = 0;
  let lastReportedReadbacks = 0;
  let episodeStartMs = now();
  let episodeStartPerfMs = perfNow();
  let episodeStartHash = safeGetAddressHash();
  let currentView = null;
  let currentUiState = null;
  let flushTimer = null;
  let idleTimer = null;
  let visitTimer = null;
  let periodicTimer = null;
  let persistTimer = null;
  let batchTimer = null;
  let persistDirty = false;
  let visitLoggedForView = false;
  let hasUiEventInEpisode = false;
  let prevViewSnapshot = null;
  let episodeZoomStart = null;
  let episodeZoomMin = null;
  let episodeZoomMax = null;
  let episodeZoomEnd = null;
  let paintStartStrokes = 0;
  let lastActivityAt = now();
  let sameViewAnomOnlyBursts = 0;
  let sameViewGhostOnlyBursts = 0;
  let consecutiveSmoothPeriodic = 0;
  const sendQueue = [];
  let sendQueueBytes = 0;
  let cachedDevice = null;
  let uaHints = null;
  const recentActions = []; // [{ tag, at }]
  const episodeTrace = [];  // up to MAX_TRACE_STEPS
  const episodeSwipes = []; // up to MAX_SWIPES_PER_EPISODE
  const episodeTierEvents = []; // up to MAX_TIER_EVENTS
  let openSwipe = null;
  let episodeTierMin = null;
  let episodeTierMax = null;
  let episodeWorstGrade = 'sharp';
  let episodeWorstPpt = null;
  let epGhostMax = 0;
  let epGhostFrames = 0;
  let epGhostStepPx = 0;
  let epGhostCopies = 1;
  let epMprtBlurPx = 0;
  let epScrollVelPx = 0;
  let epShutterCoveredPct = 100;
  let epGhostSamples = 0;
  let epGhostLastSerial = -1;
  let epGhostBaseFrames = 0;
  let episodeViewSwitchMs = 0;
  let episodeLongTasks = 0;
  let episodeMaxLongTaskMs = 0;
  let episodeJsErrors = 0;
  const episodeJsErrorMsgs = [];
  const cleanupFns = [];

  const GPU_SAMPLE_CAP = 64;
  const epGpuSamples = new Float64Array(GPU_SAMPLE_CAP);
  const epGpuScratch = new Float64Array(GPU_SAMPLE_CAP);
  let epGpuCount = 0;
  let epGpuHead = 0;
  let epGpuMax = 0;
  let epGpuP95Hint = 0;
  let epGpuQueueMsMax = 0;
  let epGpuInFlightMax = 0;
  let epGpuSource = '';
  let epFboPassesMax = 0;
  let epDrawCallsMax = 0;
  let epSimRes = 0;
  let epDyeRes = 0;
  let epChildActive = false;
  let epChildRes = 0;
  let epCuspCount = 0;
  let epBloomLevels = 0;
  let epShutTaps = 0;
  let epRenderW = 0;
  let epRenderH = 0;
  let epHasGpuSample = false;
  let epStartTotalCompiles = null;
  let epStartTotalFboAllocs = null;
  let epLastTotalCompiles = null;
  let epLastTotalFboAllocs = null;
  let epCompileHits = 0;
  let epFboAllocHits = 0;
  let lastCapturedTotalCompiles = null;
  let lastCapturedTotalFboAllocs = null;
  let lastCapturedEventFirst = -1;
  let lastCapturedEventIdx = 0;
  const skipContextMap = new Map();

  let wheelBatch = null;
  let wheelBatchTimer = null;
  let slideBatch = null;
  let slideBatchTimer = null;
  let zoomBatch = null;
  let zoomBatchTimer = null;
  let viscBatch = null;
  let viscBatchTimer = null;

  const LAST_HIDDEN_KEY = 'fn.lastHidden';
  // (in a frame that Chrome refuses its store, the read of `sessionStorage` itself throws, `typeof` included: the
  // page did not start there. tools/check.mjs, "a page that is refused every read of its two stores")
  let sStorage = null;
  if (deps.sessionStorage !== undefined) sStorage = deps.sessionStorage;
  else { try { sStorage = typeof sessionStorage !== 'undefined' ? sessionStorage : null; } catch { sStorage = null; } }
  let firstInteractionPending = true;
  let firstInteractionStartPerf = 0;
  let firstInteractionStartFrames = 0;
  let episodeFirstInteractionMs = null;
  let tabReturnPendingPerf = 0;
  let tabReturnStartFrames = 0;
  let episodeTabReturnMs = null;
  let pendingBootTabReturnStep = null;

  function curLocationUrl() {
    if (typeof deps.getLocationUrl === 'function') {
      try { return String(deps.getLocationUrl() || ''); } catch { return ''; }
    }
    if (loc) return `${loc.origin || ''}${loc.pathname || ''}${loc.search || ''}${loc.hash || ''}`;
    return '';
  }

  function readLastHidden() {
    if (!sStorage || typeof sStorage.getItem !== 'function') return null;
    try {
      const raw = sStorage.getItem(LAST_HIDDEN_KEY);
      if (!raw) return null;
      const obj = JSON.parse(raw);
      return obj && typeof obj === 'object' ? obj : null;
    } catch {
      return null;
    }
  }

  function writeLastHidden(rec) {
    if (!sStorage || typeof sStorage.setItem !== 'function') return;
    try { sStorage.setItem(LAST_HIDDEN_KEY, JSON.stringify(rec)); } catch { /* ignore */ }
  }

  function clearLastHidden() {
    if (!sStorage || typeof sStorage.removeItem !== 'function') return;
    try { sStorage.removeItem(LAST_HIDDEN_KEY); } catch { /* ignore */ }
  }

  function currentSyncFrames() {
    if (typeof deps.getSync !== 'function') return 0;
    try {
      const st = deps.getSync();
      return st ? (Number(st.frames) || 0) : 0;
    } catch {
      return 0;
    }
  }

  function noteInteractionStart(op) {
    if (!firstInteractionPending || episodeFirstInteractionMs !== null || firstInteractionStartPerf > 0) return;
    if (op !== 'drag' && op !== 'wheel' && op !== 'zoom' && op !== 'play' && op !== 'surface-turn' && op !== 'paint') return;
    firstInteractionPending = false;
    firstInteractionStartPerf = perfNow();
    firstInteractionStartFrames = currentSyncFrames();
  }

  function samplePendingLatencies(ptNow = perfNow()) {
    if (!wheelBatch && !(firstInteractionStartPerf > 0) && !(tabReturnPendingPerf > 0)) return;
    const framesNow = currentSyncFrames();
    if (wheelBatch && wheelBatch.firstFrameMs === null && framesNow > wheelBatch.startFrames) {
      wheelBatch.firstFrameMs = Math.max(0, ptNow - wheelBatch.startPerfT);
    }
    if (firstInteractionStartPerf > 0 && episodeFirstInteractionMs === null && framesNow > firstInteractionStartFrames) {
      episodeFirstInteractionMs = Math.max(0, ptNow - firstInteractionStartPerf);
      firstInteractionStartPerf = 0;
    }
    if (tabReturnPendingPerf > 0 && episodeTabReturnMs === null && framesNow > tabReturnStartFrames) {
      episodeTabReturnMs = Math.max(0, ptNow - tabReturnPendingPerf);
      tabReturnPendingPerf = 0;
    }
  }

  function snapshotSurfaceDiag() {
    if (typeof deps.getSurfaceStats !== 'function') return null;
    try {
      const s = deps.getSurfaceStats();
      if (!s || typeof s !== 'object') return null;
      return {
        nonFiniteVerts: Math.max(0, Math.round(Number(s.nonFiniteVerts) || 0)),
        zeroAreaTris: Math.max(0, Math.round(Number(s.zeroAreaTris) || 0)),
        maxCuffGap: round3(Math.max(0, Number(s.maxCuffGap) || 0)),
        glErr: Math.max(0, Math.round(Number(s.glErr) || 0)),
      };
    } catch {
      return null;
    }
  }

  // Non-blocking high-entropy UA hints query to recover exact Pixel/Android model names.
  if (nav && nav.userAgentData && typeof nav.userAgentData.getHighEntropyValues === 'function') {
    try {
      Promise.resolve(nav.userAgentData.getHighEntropyValues(['model', 'platform', 'platformVersion', 'fullVersionList']))
        .then((hints) => {
          if (hints && typeof hints === 'object') {
            uaHints = hints;
            cachedDevice = null; // rebuild lazily at next flush
          }
        })
        .catch(() => {});
    } catch { /* ignore */ }
  }

  function safeGetAddressHash() {
    if (typeof deps.getAddressHash === 'function') {
      try {
        const h = deps.getAddressHash();
        return typeof h === 'string' ? h.slice(0, 480) : '';
      } catch { /* ignore */ }
    }
    if (loc && typeof loc.hash === 'string') return loc.hash.slice(0, 480);
    return '';
  }

  function readCurrentZoom(fallback = null) {
    if (typeof deps.getZoom === 'function') {
      try {
        const z = Number(deps.getZoom());
        if (Number.isFinite(z) && z > 0) return z;
      } catch { /* ignore */ }
    }
    return Number.isFinite(fallback) && fallback > 0 ? fallback : null;
  }

  function noteZoomSample(z) {
    if (!Number.isFinite(z) || z <= 0) return;
    if (episodeZoomStart === null) episodeZoomStart = z;
    if (episodeZoomMin === null || z < episodeZoomMin) episodeZoomMin = z;
    if (episodeZoomMax === null || z > episodeZoomMax) episodeZoomMax = z;
    episodeZoomEnd = z;
  }

  function formatRgbHex(c) {
    if (!c) return '';
    if (typeof c === 'string') return c.slice(0, 24);
    if (Array.isArray(c) && c.length >= 3) {
      const r0 = Number(c[0]), g0 = Number(c[1]), b0 = Number(c[2]);
      if (!Number.isFinite(r0) || !Number.isFinite(g0) || !Number.isFinite(b0)) return '';
      const scale = (r0 <= 1 && g0 <= 1 && b0 <= 1 && (r0 !== Math.round(r0) || g0 !== Math.round(g0) || b0 !== Math.round(b0) || Math.max(r0, g0, b0) <= 1)) ? 255 : 1;
      const toHex = (v) => Math.max(0, Math.min(255, Math.round(v * scale))).toString(16).padStart(2, '0');
      return `#${toHex(r0)}${toHex(g0)}${toHex(b0)}`;
    }
    return '';
  }

  function snapshotUiState() {
    if (typeof deps.getUiState !== 'function') return null;
    try {
      const raw = deps.getUiState();
      if (!raw || typeof raw !== 'object') return null;
      const out = {};
      if (raw.mainTab) out.mainTab = String(raw.mainTab).slice(0, 16);
      if (raw.theme) out.theme = String(raw.theme).slice(0, 12);
      if (raw.framed) out.framed = true;
      if (raw.marksOn !== undefined) out.marksOn = !!raw.marksOn;
      if (raw.full) out.full = true;
      if (Number.isFinite(Number(raw.visc))) out.visc = round3(Number(raw.visc));
      // (the Jets' Multiscale box, said whichever way it stands: until Tue 8 Dec 2026, 22:39, the page opened with it
      // ticked and a record said `multiscale: false` only while it was not; it opens unticked since)
      if (typeof raw.multiscale === 'boolean') out.multiscale = raw.multiscale;
      if (raw.fluidMode) out.fluidMode = String(raw.fluidMode).slice(0, 16);
      if (raw.toplineOn !== undefined) out.toplineOn = !!raw.toplineOn;
      if (raw.quality) out.quality = String(raw.quality).slice(0, 20);
      if (raw.cssPx) out.cssPx = String(raw.cssPx).slice(0, 24);
      if (raw.catalogOpen) {
        out.catalogOpen = true;
        if (raw.catalogCat) out.catalogCat = String(raw.catalogCat).slice(0, 32);
      }
      if (raw.printMenuOpen) out.printMenuOpen = true;
      if (raw.printTuning) out.printTuning = true;
      if (raw.viewsNoteOpen) out.viewsNoteOpen = true;
      if (raw.infoOpen) out.infoOpen = true;
      if (raw.zipOpen) out.zipOpen = true;
      if (raw.unfoldOpen) out.unfoldOpen = true;
      if (raw.focused !== undefined) out.focused = !!raw.focused;
      if (raw.hidden) out.hidden = true;
      if (raw.idleSleep) out.idleSleep = true;
      return Object.keys(out).length ? out : null;
    } catch {
      return null;
    }
  }

  function snapshotPlaySummary(view, actions) {
    if (typeof deps.getPlaySummary !== 'function') return null;
    if (!(view && view.playing) && !(Array.isArray(actions) && actions.includes('play'))) return null;
    try {
      const p = deps.getPlaySummary();
      if (!p || typeof p !== 'object') return null;
      const out = {};
      if (p.kind) out.kind = String(p.kind).slice(0, 24);
      if (Number.isFinite(Number(p.v))) out.v = round3(Number(p.v));
      if (Number.isFinite(Number(p.spin)) && Math.abs(Number(p.spin)) > 1e-4) out.spin = round3(Number(p.spin));
      if (Number.isFinite(Number(p.pan)) && Math.abs(Number(p.pan)) > 1e-4) out.pan = round3(Number(p.pan));
      if (Number.isFinite(Number(p.kept))) out.kept = Math.round(Number(p.kept));
      if (Number.isFinite(Number(p.anew))) out.anew = Math.round(Number(p.anew));
      if (Number.isFinite(Number(p.slipped)) && Number(p.slipped) > 0) out.slipped = Math.round(Number(p.slipped));
      if (p.avoiding) out.avoiding = true;
      if (p.blocked) out.blocked = true;
      if (Number.isFinite(Number(p.laps)) && Number(p.laps) > 0) out.laps = Math.round(Number(p.laps));
      if (p.led && typeof p.led === 'object' && Number.isFinite(Number(p.led.turn))) {
        out.ledTurn = round2(Number(p.led.turn));
      }
      if (Number.isFinite(Number(p.dirDeg))) out.dirDeg = round1(Number(p.dirDeg));
      return Object.keys(out).length ? out : null;
    } catch {
      return null;
    }
  }

  function snapshotPaintState(force = false) {
    if (typeof deps.getPaintState !== 'function') return null;
    try {
      const p = deps.getPaintState();
      if (!p || typeof p !== 'object') return null;
      const strokes = Number(p.strokes) || 0;
      if (!force && strokes <= paintStartStrokes) return null;
      const out = { strokes: Math.max(0, Math.round(strokes - paintStartStrokes)) };
      if (Number.isFinite(Number(p.radius)) && Number(p.radius) > 0) out.radius = round2(Number(p.radius));
      if (Number.isFinite(Number(p.force)) && Number(p.force) > 0) out.force = round2(Number(p.force));
      if (Number.isFinite(Number(p.speed)) && Number(p.speed) > 0) out.speed = round1(Number(p.speed));
      const seenHex = formatRgbHex(p.seen);
      const inkHex = formatRgbHex(p.ink);
      if (seenHex) out.seen = seenHex;
      if (inkHex) out.ink = inkHex;
      if (p.last && typeof p.last === 'object' && Number.isFinite(Number(p.last.radius))) {
        out.lastRadius = round2(Number(p.last.radius));
      }
      return out;
    } catch {
      return null;
    }
  }

  function compactPrevView(view, ui, reason) {
    if (!view) return null;
    const out = {};
    if (view.sig) out.sig = view.sig;
    if (view.print) out.print = view.print;
    if (view.chart) out.chart = view.chart;
    if (view.mode) out.mode = view.mode;
    if (ui && ui.mainTab) out.mainTab = ui.mainTab;
    if (Number.isFinite(view.zoom)) out.zoom = round2(view.zoom);
    if (reason) out.reason = String(reason).slice(0, 24);
    return Object.keys(out).length ? out : null;
  }

  function refreshDevice() {
    cachedDevice = collectDeviceInfo(deps, uaHints);
    return cachedDevice;
  }

  function getDevice() {
    if (!cachedDevice) {
      cachedDevice = collectDeviceInfo(deps, uaHints);
    } else if (typeof deps.getGpuRenderer === 'function' && !(cachedDevice.gpuRenderer || cachedDevice.gpu)) {
      try {
        const gpu = String(deps.getGpuRenderer() || '').slice(0, 120);
        if (gpu) {
          cachedDevice.gpu = gpu;
          cachedDevice.gpuRenderer = gpu;
          const gpuShort = shortGpuLabel(gpu);
          cachedDevice.gpuLabel = gpuShort;
          if (typeof deps.getDeviceClass === 'function') {
            try {
              const cls = deps.getDeviceClass();
              if (cls) {
                cachedDevice.deviceClass = cls;
                cachedDevice.gpuClass = cls;
              }
            } catch { /* ignore */ }
          }
          cachedDevice.autoName = [cachedDevice.model || cachedDevice.os, cachedDevice.browser, gpuShort].filter(Boolean).join(' · ').slice(0, 96);
        }
      } catch { /* ignore */ }
    }
    return cachedDevice;
  }

  function snapshotView() {
    const empty = {
      sig: '', kind: '', print: '', chart: '', mode: '', jetsLook: '',
      zoom: 1, tier: 0, toy: false, decomposing: false, playing: false, url: '',
    };
    if (typeof deps.getView !== 'function') return empty;
    try {
      return normalizeViewSnapshot(deps.getView());
    } catch {
      return empty;
    }
  }

  function pushTrace(step) {
    if (!step || episodeTrace.length >= MAX_TRACE_STEPS) return;
    episodeTrace.push(step);
  }

  function readCurrentGhostSerial() {
    if (typeof deps.getGhostWindowMax !== 'function') return null;
    try {
      const gw0 = deps.getGhostWindowMax(Infinity);
      return gw0 && Number.isFinite(gw0.serial) ? gw0.serial : null;
    } catch {
      return null;
    }
  }

  function flushWheelBatch() {
    if (wheelBatchTimer !== null) { clearTimeout(wheelBatchTimer); wheelBatchTimer = null; }
    if (!wheelBatch) return;
    samplePendingLatencies();
    const b = wheelBatch;
    wheelBatch = null;
    if (b.dx === 0 && b.dy === 0) return;

    const st = typeof deps.getSync === 'function' ? (() => { try { return deps.getSync(); } catch { return null; } })() : null;
    const fid = snapshotFidelity();
    let gw = null;
    let ghostMax = 0;
    let ghostFrames = 0;
    if (b.startGhostSerial !== null && typeof deps.getGhostWindowMax === 'function') {
      try {
        gw = deps.getGhostWindowMax(b.startGhostSerial);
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
    if (!b.wheelKind && typeof deps.getWheelKind === 'function') {
      try { b.wheelKind = String(deps.getWheelKind() || '').slice(0, 16); } catch { /* ignore */ }
    }
    const zoomed = Number.isFinite(b.startZoom) && Number.isFinite(b.endZoom) && Math.abs(b.endZoom - b.startZoom) > 1e-3;
    b.routed = zoomed || b.op === 'zoom' ? 'zoom' : 'pan';
    pushTrace(formatWheelStep(b, episodeStartMs));

    const endFrames = st ? (Number(st.frames) || 0) : (b.startFrames || 0);
    const endSkips = st ? (Number(st.skips) || 0) : (b.startSkips || 0);
    const endPops = fid ? (Number(fid.pops) || 0) : (b.startPops || 0);
    const frames = Math.max(0, endFrames - (b.startFrames || 0));
    const skips = Math.max(0, endSkips - (b.startSkips || 0));
    const pops = Math.max(0, endPops - (b.startPops || 0));
    const tierChanges = Math.max(0, episodeTierEvents.length - (b.startTierEventsIdx || 0));

    if ((ghostMax >= 0.40 || skips > 0 || pops > 0) && episodeSwipes.length < MAX_SWIPES_PER_EPISODE) {
      let handedMaxMs = 0;
      const events = st && Array.isArray(st.events) ? st.events : [];
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        if (!ev) continue;
        if (relMsFromEventTime(ev.at, episodeStartMs, episodeStartPerfMs) >= (b.startRelMs || 0)) {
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
      episodeSwipes.push(formatSwipeEntry({
        op: b.op,
        target: b.target,
        t: Math.max(0, Math.round(b.t0 - episodeStartMs)),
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
    pushTrace(formatSlideStep(b, episodeStartMs));
  }

  function flushZoomBatch() {
    if (zoomBatchTimer !== null) { clearTimeout(zoomBatchTimer); zoomBatchTimer = null; }
    if (!zoomBatch) return;
    const b = zoomBatch;
    zoomBatch = null;
    if (!Number.isFinite(b.from) || !Number.isFinite(b.to) || Math.abs(b.to - b.from) < 1e-3) return;
    pushTrace(formatUiEventStep('zoom-pinch', {
      from: round2(b.from),
      to: round2(b.to),
      dt: Math.max(0, Math.round(b.lastAt - b.t0)),
      x: b.x,
      y: b.y,
    }, b.t0, episodeStartMs));
  }

  function flushViscBatch() {
    if (viscBatchTimer !== null) { clearTimeout(viscBatchTimer); viscBatchTimer = null; }
    if (!viscBatch) return;
    const b = viscBatch;
    viscBatch = null;
    pushTrace(formatUiEventStep('visc', {
      from: round3(b.from),
      to: round3(b.to),
      dt: Math.max(0, Math.round(b.lastAt - b.t0)),
    }, b.t0, episodeStartMs));
  }

  function scheduleVisitBreadcrumb() {
    if (visitDwellMs <= 0 || visitLoggedForView) return;
    if (visitTimer !== null) { clearTimeout(visitTimer); visitTimer = null; }
    visitTimer = setTimeout(() => {
      visitTimer = null;
      if (!visitLoggedForView) flush('visit');
    }, visitDwellMs);
    if (visitTimer && typeof visitTimer.unref === 'function') visitTimer.unref();
  }

  function clearPersistTimer() {
    if (persistTimer !== null) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
  }

  function persistNow() {
    persistDirty = false;
    clearPersistTimer();
    const compact = reports.slice(-maxEntries).map(compactReportForStorage);
    safeStorageSet(storage, SKIP_LOG_STORAGE_KEY, JSON.stringify(compact));
  }

  function schedulePersist() {
    persistDirty = true;
    if (persistIdleMs <= 0) {
      persistNow();
      return;
    }
    if (persistTimer !== null) return;
    const idleElapsed = Math.max(0, now() - lastActivityAt);
    const delay = Math.max(80, persistIdleMs - idleElapsed);
    persistTimer = setTimeout(() => {
      persistTimer = null;
      if (!persistDirty) return;
      if (now() - lastActivityAt < persistIdleMs) {
        schedulePersist();
        return;
      }
      persistNow();
    }, delay);
    if (persistTimer && typeof persistTimer.unref === 'function') persistTimer.unref();
  }

  function noteActivity(t = now()) {
    if (t > lastActivityAt) lastActivityAt = t;
  }

  function dispatchPayload(body, entryOrBatch) {
    if (!endpoint || paused) return;
    if (typeof deps.send === 'function') {
      try { deps.send(endpoint, body, entryOrBatch); } catch { /* ignore */ }
      return;
    }
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        const blob = typeof Blob !== 'undefined' ? new Blob([body], { type: 'text/plain;charset=UTF-8' }) : body;
        if (navigator.sendBeacon(endpoint, blob)) return;
      }
      if (typeof fetch === 'function') {
        fetch(endpoint, {
          method: 'POST',
          mode: 'cors',
          keepalive: true,
          headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
          body,
        }).catch(() => {});
      }
    } catch {
      // Never disturb rendering if collector is offline
    }
  }

  function flushSendQueue() {
    if (batchTimer !== null) {
      clearTimeout(batchTimer);
      batchTimer = null;
    }
    if (sendQueue.length === 0) return;
    const batch = sendQueue.splice(0, sendQueue.length);
    sendQueueBytes = 0;
    if (!endpoint || paused) return;
    if (batch.length === 1) {
      dispatchPayload(batch[0].json, batch[0].entry);
      return;
    }
    const payload = `{"episodes":[${batch.map((b) => b.json).join(',')}]}`;
    dispatchPayload(payload, batch.map((b) => b.entry));
  }

  function sendToCollector(entry, reason = 'auto') {
    if (!endpoint || paused) return;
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
          flushSendQueue();
          return;
        }
        flushSendQueue();
      }
      dispatchPayload(body, entry);
      return;
    }
    if (sendQueue.length > 0 && (sendQueueBytes + body.length + 32 > batchMaxBytes || sendQueue.length >= batchMaxItems)) {
      flushSendQueue();
    }
    sendQueue.push({ entry, json: body });
    sendQueueBytes += body.length + 1;
    if (sendQueue.length >= batchMaxItems || sendQueueBytes >= batchMaxBytes) {
      flushSendQueue();
      return;
    }
    if (batchTimer === null) {
      batchTimer = setTimeout(() => {
        batchTimer = null;
        flushSendQueue();
      }, batchDelayMs);
      if (batchTimer && typeof batchTimer.unref === 'function') batchTimer.unref();
    }
  }

  function activeActionsList(tNow, view) {
    const cutoff = tNow - ACTION_WINDOW_MS;
    while (recentActions.length && recentActions[0].at < cutoff) recentActions.shift();
    const seen = new Set();
    const out = [];
    for (let i = recentActions.length - 1; i >= 0; i--) {
      const tag = recentActions[i].tag;
      if (!seen.has(tag)) {
        seen.add(tag);
        out.push(tag);
      }
    }
    for (let i = episodeTrace.length - 1; i >= 0; i--) {
      const op = episodeTrace[i] && episodeTrace[i].op;
      if (op && !seen.has(op)) {
        seen.add(op);
        out.push(op);
      }
    }
    if (view && view.playing && !seen.has('play')) out.push('play');
    return out;
  }

  function sliceNewEvents(events) {
    if (!Array.isArray(events) || events.length === 0) return [];
    const hasSerial = events[0] && typeof events[0].first === 'number';
    if (hasSerial) {
      const out = [];
      let maxFirst = lastReportedEventFirst;
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        if (ev && ev.first > lastReportedEventFirst) {
          out.push(ev);
          if (ev.first > maxFirst) maxFirst = ev.first;
        }
      }
      lastReportedEventFirst = maxFirst;
      lastReportedEventIdx = events.length;
      return out;
    }
    const startIdx = lastReportedEventIdx <= events.length ? lastReportedEventIdx : 0;
    lastReportedEventIdx = events.length;
    return events.slice(startIdx);
  }

  function sliceNewSlowFrames(slowFrames) {
    if (!Array.isArray(slowFrames) || slowFrames.length === 0) return [];
    const hasSerial = slowFrames[0] && typeof slowFrames[0].frame === 'number';
    if (hasSerial) {
      const out = [];
      let maxFrame = lastReportedSlowFrame;
      for (let i = 0; i < slowFrames.length; i++) {
        const sf = slowFrames[i];
        if (sf && sf.frame > lastReportedSlowFrame) {
          out.push(sf);
          if (sf.frame > maxFrame) maxFrame = sf.frame;
        }
      }
      lastReportedSlowFrame = maxFrame;
      lastReportedSlowIdx = slowFrames.length;
      return out;
    }
    const startIdx = lastReportedSlowIdx <= slowFrames.length ? lastReportedSlowIdx : 0;
    lastReportedSlowIdx = slowFrames.length;
    return slowFrames.slice(startIdx);
  }

  function computeTopStages() {
    if (typeof deps.getPerfStages !== 'function') return [];
    let raw = null;
    try { raw = deps.getPerfStages(); } catch { raw = null; }
    return formatTopStages(raw);
  }

  function snapshotFidelity() {
    if (typeof deps.getFidelity !== 'function') return null;
    try { return deps.getFidelity() || null; } catch { return null; }
  }

  function snapshotGovernor() {
    if (typeof deps.getGovernor !== 'function') return null;
    try { return deps.getGovernor() || null; } catch { return null; }
  }

  function snapshotPacer() {
    if (typeof deps.getPacer !== 'function') return null;
    try { return deps.getPacer() || null; } catch { return null; }
  }

  function snapshotFluidStats() {
    if (typeof deps.getFluidStats !== 'function') return null;
    try { return deps.getFluidStats() || null; } catch { return null; }
  }

  function snapshotGpuMetrics() {
    if (typeof deps.getGpuMetrics !== 'function') return null;
    try { return deps.getGpuMetrics() || null; } catch { return null; }
  }

  function snapshotFramePhase() {
    if (typeof deps.getFramePhase !== 'function') return null;
    try { return deps.getFramePhase() || null; } catch { return null; }
  }

  function sampleGpuMetrics(gm = snapshotGpuMetrics()) {
    if (!gm || typeof gm !== 'object') return null;
    epHasGpuSample = true;
    const gms = Number(gm.gpuMs);
    if (Number.isFinite(gms) && gms >= 0) {
      epGpuSamples[epGpuHead] = gms;
      epGpuHead = (epGpuHead + 1) % GPU_SAMPLE_CAP;
      if (epGpuCount < GPU_SAMPLE_CAP) epGpuCount++;
      if (gms > epGpuMax) epGpuMax = gms;
    }
    const gMax = Number(gm.gpuMsMax);
    if (Number.isFinite(gMax) && gMax > epGpuMax) epGpuMax = gMax;
    const gP95 = Number(gm.gpuMsP95);
    if (Number.isFinite(gP95) && gP95 > epGpuP95Hint) epGpuP95Hint = gP95;
    if (gm.source) epGpuSource = String(gm.source).slice(0, 24);
    const qMs = Number(gm.gpuQueueMs);
    if (Number.isFinite(qMs) && qMs > epGpuQueueMsMax) epGpuQueueMsMax = qMs;
    const qMax = Number(gm.gpuQueueMsMax);
    if (Number.isFinite(qMax) && qMax > epGpuQueueMsMax) epGpuQueueMsMax = qMax;
    const inFl = Number(gm.gpuInFlight);
    if (Number.isFinite(inFl) && inFl > epGpuInFlightMax) epGpuInFlightMax = inFl;

    const fbo = Number(gm.fboPasses);
    if (Number.isFinite(fbo) && fbo > epFboPassesMax) epFboPassesMax = fbo;
    const dc = Number(gm.drawCalls);
    if (Number.isFinite(dc) && dc > epDrawCallsMax) epDrawCallsMax = dc;

    if (Number.isFinite(Number(gm.simRes)) && Number(gm.simRes) > 0) epSimRes = Math.round(Number(gm.simRes));
    if (Number.isFinite(Number(gm.dyeRes)) && Number(gm.dyeRes) > 0) epDyeRes = Math.round(Number(gm.dyeRes));
    if (gm.childActive !== undefined) epChildActive = !!gm.childActive;
    if (Number.isFinite(Number(gm.childRes)) && Number(gm.childRes) >= 0) epChildRes = Math.round(Number(gm.childRes));
    if (Number.isFinite(Number(gm.cuspCount)) && Number(gm.cuspCount) >= 0) epCuspCount = Math.round(Number(gm.cuspCount));
    if (Number.isFinite(Number(gm.bloomLevels)) && Number(gm.bloomLevels) >= 0) epBloomLevels = Math.round(Number(gm.bloomLevels));
    if (Number.isFinite(Number(gm.shutTaps)) && Number(gm.shutTaps) >= 0) epShutTaps = Math.round(Number(gm.shutTaps));
    if (Number.isFinite(Number(gm.renderW)) && Number(gm.renderW) > 0) epRenderW = Math.round(Number(gm.renderW));
    if (Number.isFinite(Number(gm.renderH)) && Number(gm.renderH) > 0) epRenderH = Math.round(Number(gm.renderH));

    const compHit = gm.compiledThisFrame ? (typeof gm.compiledThisFrame === 'number' ? gm.compiledThisFrame : 1) : 0;
    if (compHit > 0) epCompileHits += compHit;
    if (Number.isFinite(Number(gm.totalCompiles))) {
      const tc = Math.max(0, Math.round(Number(gm.totalCompiles)));
      if (epStartTotalCompiles === null) epStartTotalCompiles = Math.max(0, tc - compHit);
      epLastTotalCompiles = tc;
    }

    const allocHit = gm.fboAllocThisFrame ? (typeof gm.fboAllocThisFrame === 'number' ? gm.fboAllocThisFrame : 1) : 0;
    if (allocHit > 0) epFboAllocHits += allocHit;
    if (Number.isFinite(Number(gm.totalFboAllocs))) {
      const ta = Math.max(0, Math.round(Number(gm.totalFboAllocs)));
      if (epStartTotalFboAllocs === null) epStartTotalFboAllocs = Math.max(0, ta - allocHit);
      epLastTotalFboAllocs = ta;
    }
    return gm;
  }

  function summarizeGpuMetrics() {
    if (!epHasGpuSample) return null;
    let p50 = 0;
    let p95 = 0;
    if (epGpuCount > 0) {
      for (let i = 0; i < epGpuCount; i++) epGpuScratch[i] = epGpuSamples[i];
      const sub = epGpuScratch.subarray(0, epGpuCount);
      sub.sort();
      p50 = (epGpuCount & 1) ? sub[(epGpuCount - 1) >> 1] : 0.5 * (sub[(epGpuCount >> 1) - 1] + sub[epGpuCount >> 1]);
      const p95Idx = Math.max(0, Math.min(epGpuCount - 1, Math.ceil(epGpuCount * 0.95) - 1));
      const sampledP95 = sub[p95Idx];
      p95 = epGpuCount >= 4 ? sampledP95 : (epGpuP95Hint > 0 ? epGpuP95Hint : sampledP95);
    } else if (epGpuP95Hint > 0) {
      p95 = epGpuP95Hint;
    }
    const hasTotalCompiles = epLastTotalCompiles !== null && epStartTotalCompiles !== null;
    const compilesInEpisode = hasTotalCompiles
      ? Math.max(0, epLastTotalCompiles - epStartTotalCompiles)
      : epCompileHits;
    const hasTotalAllocs = epLastTotalFboAllocs !== null && epStartTotalFboAllocs !== null;
    const fboAllocsInEpisode = hasTotalAllocs
      ? Math.max(0, epLastTotalFboAllocs - epStartTotalFboAllocs)
      : epFboAllocHits;
    return {
      ...(epGpuSource ? { source: epGpuSource } : {}),
      gpuMsP50: round2(p50),
      gpuMsP95: round2(p95),
      gpuMsMax: round2(epGpuMax),
      ...(epGpuQueueMsMax > 0 || epGpuInFlightMax > 0 ? {
        gpuQueueMsMax: round2(epGpuQueueMsMax),
        gpuInFlightMax: Math.round(epGpuInFlightMax),
      } : {}),
      fboPassesMax: Math.round(epFboPassesMax),
      drawCallsMax: Math.round(epDrawCallsMax),
      simRes: epSimRes,
      dyeRes: epDyeRes,
      childActive: epChildActive,
      childRes: epChildRes,
      cuspCount: epCuspCount,
      bloomLevels: epBloomLevels,
      shutTaps: epShutTaps,
      compilesInEpisode,
      fboAllocsInEpisode,
      renderW: epRenderW,
      renderH: epRenderH,
    };
  }

  function resetGpuEpisodeStats() {
    epGpuCount = 0;
    epGpuHead = 0;
    epGpuMax = 0;
    epGpuP95Hint = 0;
    epGpuQueueMsMax = 0;
    epGpuInFlightMax = 0;
    epGpuSource = '';
    epFboPassesMax = 0;
    epDrawCallsMax = 0;
    epSimRes = 0;
    epDyeRes = 0;
    epChildActive = false;
    epChildRes = 0;
    epCuspCount = 0;
    epBloomLevels = 0;
    epShutTaps = 0;
    epRenderW = 0;
    epRenderH = 0;
    epHasGpuSample = false;
    epStartTotalCompiles = epLastTotalCompiles;
    epStartTotalFboAllocs = epLastTotalFboAllocs;
    epCompileHits = 0;
    epFboAllocHits = 0;
    skipContextMap.clear();
  }

  function sampleSwipeRuntime(sw, ptNow = perfNow()) {
    if (!sw) return;
    const st = typeof deps.getSync === 'function' ? (() => { try { return deps.getSync(); } catch { return null; } })() : null;
    const fid = snapshotFidelity();
    const fl = snapshotFluidStats();
    const framesNow = st ? (Number(st.frames) || 0) : sw.startFrames;
    if (sw.firstFrameMs === null && framesNow > sw.startFrames) {
      sw.firstFrameMs = Math.max(0, ptNow - sw.startPerfT);
    }
    if (sw.startGhostSerial !== null && sw.startGhostSerial !== undefined && typeof deps.getGhostWindowMax === 'function') {
      try {
        const gw = deps.getGhostWindowMax(sw.startGhostSerial);
        const gwMax = Number(gw && gw.maxScore) || 0;
        const gwFrames = Math.max(0, Math.round(Number(gw && gw.ghostFrames) || 0));
        if (gwMax > sw.ghostMax) sw.ghostMax = gwMax;
        if (gwFrames > sw.ghostFrames) sw.ghostFrames = gwFrames;
      } catch { /* ignore */ }
    } else {
      const gScore = Number(fid && fid.ghost && fid.ghost.score) || 0;
      const gMaxNow = Number(fid && fid.ghost && fid.ghost.maxScore) || Number(fid && fid.ghostMax) || 0;
      const gFrDelta = Math.max(0, Math.round((Number(fid && fid.ghost && fid.ghost.ghostFrames) || 0) - (sw.startGhostFrames || 0)));
      if (gScore > sw.ghostMax) sw.ghostMax = gScore;
      if (gMaxNow > sw.startGhostMax && gMaxNow > sw.ghostMax) sw.ghostMax = gMaxNow;
      if (gFrDelta > sw.ghostFrames) sw.ghostFrames = gFrDelta;
    }
    if (fl && (fl.swipeSurrogateActive || (Number(fl.swipeSurrogateFrames) || 0) > (sw.startSurrogateFrames || 0))) {
      sw.surrogate = true;
    }
  }

  function finalizeOpenSwipe(closeT = now()) {
    if (!openSwipe) return;
    const sw = openSwipe;
    openSwipe = null;
    const st = typeof deps.getSync === 'function' ? (() => { try { return deps.getSync(); } catch { return null; } })() : null;
    const fid = snapshotFidelity();
    const fl = snapshotFluidStats();
    sampleSwipeRuntime(sw, perfNow());

    const endFrames = st ? (Number(st.frames) || 0) : sw.startFrames;
    const endSkips = st ? (Number(st.skips) || 0) : sw.startSkips;
    const endPops = fid ? (Number(fid.pops) || 0) : sw.startPops;
    const frames = Math.max(0, endFrames - sw.startFrames);
    const skips = Math.max(0, endSkips - sw.startSkips);
    const pops = Math.max(0, endPops - sw.startPops);
    const tierChanges = Math.max(0, episodeTierEvents.length - sw.startTierEventsIdx);

    let handedMaxMs = sw.handedMaxMs;
    const events = st && Array.isArray(st.events) ? st.events : [];
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (!ev) continue;
      if (relMsFromEventTime(ev.at, episodeStartMs, episodeStartPerfMs) >= sw.startRelMs) {
        const hm = Number(ev.handedMs ?? ev.handoverMs ?? ev.lateMs ?? ev.ms ?? 0);
        if (Number.isFinite(hm) && hm > handedMaxMs) handedMaxMs = hm;
      }
    }
    const slows = st && Array.isArray(st.slowFrames) ? st.slowFrames : [];
    for (let i = 0; i < slows.length; i++) {
      const sf = slows[i];
      if (!sf) continue;
      if (sf.at !== undefined && relMsFromEventTime(sf.at, episodeStartMs, episodeStartPerfMs) < sw.startRelMs) continue;
      const sms = Number(sf.ms ?? 0);
      if (Number.isFinite(sms) && sms > handedMaxMs && sf.frame > sw.startFrames) handedMaxMs = sms;
    }
    if (frames > 0 && st && typeof st.handoverMs === 'object' && st.handoverMs !== null) {
      const wMs = Number(st.handoverMs.worst ?? 0);
      const uMs = Number(st.handoverMs.usual ?? 0);
      if (Number.isFinite(wMs) && wMs > sw.startHandoverWorst && wMs > handedMaxMs) handedMaxMs = wMs;
      if (handedMaxMs === 0 && Number.isFinite(uMs) && uMs > 0) handedMaxMs = uMs;
    }

    let firstFrameMs = sw.firstFrameMs;
    if (firstFrameMs === null && frames > 0 && handedMaxMs > 0) {
      firstFrameMs = handedMaxMs;
    }

    let coastMs = Math.max(0, Math.round(closeT - sw.upT));
    if (coastMs > 3000) coastMs = 3000;

    if (episodeSwipes.length < MAX_SWIPES_PER_EPISODE) {
      episodeSwipes.push(formatSwipeEntry(sw, {
        frames,
        skips,
        pops,
        tierChanges,
        coastMs,
        firstFrameMs,
        handedMaxMs,
        surrogate: !!(sw.surrogate || (fl && (fl.swipeSurrogateActive || (Number(fl.swipeSurrogateFrames) || 0) > (sw.startSurrogateFrames || 0)))),
      }));
    }
  }

  function sampleGhostExtremes(fid = snapshotFidelity()) {
    if (typeof deps.getGhostWindowMax === 'function') {
      try {
        let gw = deps.getGhostWindowMax(epGhostLastSerial);
        if (gw && Number.isFinite(gw.serial) && gw.serial < epGhostLastSerial) {
          epGhostLastSerial = -1;
          gw = deps.getGhostWindowMax(-1);
        }
        if (gw && gw.samples > 0) {
          epGhostSamples += Number(gw.samples) || 0;
          const gMax = Number(gw.maxScore) || 0;
          const gFrames = Math.max(0, Math.round(Number(gw.ghostFrames) || 0));
          const gStep = Number(gw.stepPx) || 0;
          const gCopies = Number(gw.copies) || 1;
          const gMprt = Number(gw.mprtBlurPx) || 0;
          const gVel = Number(gw.scrollVelPx) || 0;
          if (gMax > epGhostMax) epGhostMax = gMax;
          epGhostFrames += gFrames;
          if (gStep > epGhostStepPx) epGhostStepPx = gStep;
          if (gCopies > epGhostCopies) epGhostCopies = gCopies;
          if (gMprt > epMprtBlurPx) epMprtBlurPx = gMprt;
          if (gVel > epScrollVelPx) epScrollVelPx = gVel;
          if (Number.isFinite(gw.shutterCoveredPct)) {
            epShutterCoveredPct = Math.min(epShutterCoveredPct, Math.round(gw.shutterCoveredPct));
          }
        }
        if (gw && Number.isFinite(gw.serial)) {
          epGhostLastSerial = gw.serial;
        }
      } catch { /* ignore */ }
    }
    if (fid && fid.ghost) {
      const fFrames = Math.max(0, Math.round(Number(fid.ghost.ghostFrames) || 0));
      if (fFrames < epGhostBaseFrames) epGhostBaseFrames = 0;
      const deltaFramesGhost = Math.max(0, fFrames - epGhostBaseFrames);
      if (deltaFramesGhost > epGhostFrames) epGhostFrames = deltaFramesGhost;
      const fScore = Number(fid.ghost.score) || 0;
      const fMax = Number(fid.ghost.maxScore) || Number(fid.ghostMax) || 0;
      if (fScore > epGhostMax) epGhostMax = fScore;
      if ((fMax > lastReportedGhostMax || epGhostFrames > 0) && fMax > epGhostMax) {
        epGhostMax = fMax;
      }
    }
  }

  function updateEpisodeFidelityExtremes(fid) {
    if (!fid) return;
    const g = fid.grade || 'sharp';
    if ((GRADE_RANK[g] || 0) > (GRADE_RANK[episodeWorstGrade] || 0)) {
      episodeWorstGrade = g;
    }
    const wp = Number(fid.worstPpt ?? fid.ppt);
    if (Number.isFinite(wp) && wp > 0 && (episodeWorstPpt === null || wp > episodeWorstPpt)) {
      episodeWorstPpt = round2(wp);
    }
    sampleGhostExtremes(fid);
  }

  function sliceNewPops(events) {
    if (!Array.isArray(events) || events.length === 0) return [];
    const hasSeq = events[0] && typeof events[0].seq === 'number';
    if (hasSeq) {
      const out = [];
      let maxSeq = lastReportedPopSeq;
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        if (ev && ev.seq > lastReportedPopSeq) {
          out.push(ev);
          if (ev.seq > maxSeq) maxSeq = ev.seq;
        }
      }
      lastReportedPopSeq = maxSeq;
      lastReportedPopIdx = events.length;
      return out;
    }
    const startIdx = lastReportedPopIdx <= events.length ? lastReportedPopIdx : 0;
    lastReportedPopIdx = events.length;
    return events.slice(startIdx);
  }

  function sliceNewNearMisses(list) {
    if (!Array.isArray(list) || list.length === 0) return [];
    const hasSeq = list[0] && typeof list[0].seq === 'number';
    if (hasSeq) {
      const out = [];
      let maxSeq = lastReportedNearSeq;
      for (let i = 0; i < list.length; i++) {
        const ev = list[i];
        if (ev && ev.seq > lastReportedNearSeq) {
          out.push(ev);
          if (ev.seq > maxSeq) maxSeq = ev.seq;
        }
      }
      lastReportedNearSeq = maxSeq;
      lastReportedNearIdx = list.length;
      return out;
    }
    const startIdx = lastReportedNearIdx <= list.length ? lastReportedNearIdx : 0;
    lastReportedNearIdx = list.length;
    return list.slice(startIdx);
  }

  function sliceNewAnomalies(list) {
    if (!Array.isArray(list) || list.length === 0) return [];
    const hasSeq = list[0] && typeof list[0].seq === 'number';
    if (hasSeq) {
      const out = [];
      let maxSeq = lastReportedAnomSeq;
      for (let i = 0; i < list.length; i++) {
        const ev = list[i];
        if (ev && ev.seq > lastReportedAnomSeq) {
          out.push(ev);
          if (ev.seq > maxSeq) maxSeq = ev.seq;
        }
      }
      lastReportedAnomSeq = maxSeq;
      lastReportedAnomIdx = list.length;
      return out;
    }
    const startIdx = lastReportedAnomIdx <= list.length ? lastReportedAnomIdx : 0;
    lastReportedAnomIdx = list.length;
    return list.slice(startIdx);
  }

  function syncCursors(st, fid = null) {
    if (st) {
      lastReportedSkips = Number(st.skips) || 0;
      lastReportedFrames = Number(st.frames) || 0;
      const events = Array.isArray(st.events) ? st.events : [];
      lastReportedEventIdx = events.length;
      lastReportedEventFirst = events.length && typeof events[events.length - 1].first === 'number'
        ? events[events.length - 1].first : -1;
      const slows = Array.isArray(st.slowFrames) ? st.slowFrames : [];
      lastReportedSlowIdx = slows.length;
      lastReportedSlowFrame = slows.length && typeof slows[slows.length - 1].frame === 'number'
        ? slows[slows.length - 1].frame : -1;
    }
    if (fid) {
      lastReportedPops = Number(fid.pops) || 0;
      lastReportedReadbacks = Number(fid.readbacks) || 0;
      const pevs = Array.isArray(fid.events) ? fid.events : [];
      lastReportedPopIdx = pevs.length;
      lastReportedPopSeq = pevs.length && typeof pevs[pevs.length - 1].seq === 'number'
        ? pevs[pevs.length - 1].seq : -1;
      const nears = Array.isArray(fid.nearMisses) ? fid.nearMisses : [];
      lastReportedNearIdx = nears.length;
      lastReportedNearSeq = nears.length && typeof nears[nears.length - 1].seq === 'number'
        ? nears[nears.length - 1].seq : -1;
      const anoms = Array.isArray(fid.anomalies) ? fid.anomalies : [];
      lastReportedAnomIdx = anoms.length;
      lastReportedAnomSeq = anoms.length && typeof anoms[anoms.length - 1].seq === 'number'
        ? anoms[anoms.length - 1].seq : -1;
      lastReportedGhostMax = Number(fid.ghost && fid.ghost.maxScore) || Number(fid.ghostMax) || 0;
    }
    if (typeof deps.getGhostWindowMax === 'function') {
      try {
        const gw = deps.getGhostWindowMax(Infinity);
        if (gw && Number.isFinite(gw.serial)) lastReportedGhostSerial = gw.serial;
      } catch { /* ignore */ }
    }
    epGhostLastSerial = lastReportedGhostSerial;
    epGhostBaseFrames = Math.max(0, Math.round(Number(fid && fid.ghost && fid.ghost.ghostFrames) || 0));
    if (typeof deps.getSyncWindowMax === 'function') {
      try {
        const wm = deps.getSyncWindowMax(lastReportedSyncSerial);
        if (wm && Number.isFinite(wm.serial)) lastReportedSyncSerial = wm.serial;
      } catch { /* ignore */ }
    }
  }

  function resetEpisodeWindow(nextHash = '') {
    episodeStartMs = now();
    episodeStartPerfMs = perfNow();
    episodeStartHash = nextHash || safeGetAddressHash();
    episodeTrace.length = 0;
    episodeSwipes.length = 0;
    openSwipe = null;
    recentActions.length = 0;
    episodeTierEvents.length = 0;
    const vNow = snapshotView();
    episodeTierMin = Number.isFinite(vNow.tier) ? vNow.tier : null;
    episodeTierMax = Number.isFinite(vNow.tier) ? vNow.tier : null;
    episodeWorstGrade = 'sharp';
    episodeWorstPpt = null;
    epGhostMax = 0;
    epGhostFrames = 0;
    epGhostStepPx = 0;
    epGhostCopies = 1;
    epMprtBlurPx = 0;
    epScrollVelPx = 0;
    epShutterCoveredPct = 100;
    epGhostSamples = 0;
    epGhostLastSerial = lastReportedGhostSerial;
    const fidReset = snapshotFidelity();
    epGhostBaseFrames = Math.max(0, Math.round(Number(fidReset && fidReset.ghost && fidReset.ghost.ghostFrames) || 0));
    episodeViewSwitchMs = 0;
    episodeLongTasks = 0;
    episodeMaxLongTaskMs = 0;
    episodeJsErrors = 0;
    episodeJsErrorMsgs.length = 0;
    episodeFirstInteractionMs = null;
    episodeTabReturnMs = null;
    hasUiEventInEpisode = false;
    const zInit = readCurrentZoom(vNow.zoom);
    episodeZoomStart = zInit;
    episodeZoomMin = zInit;
    episodeZoomMax = zInit;
    episodeZoomEnd = zInit;
    if (typeof deps.getPaintState === 'function') {
      try {
        const ps = deps.getPaintState();
        paintStartStrokes = Number(ps && ps.strokes) || 0;
      } catch { paintStartStrokes = 0; }
    } else {
      paintStartStrokes = 0;
    }
    resetGpuEpisodeStats();
  }

  function clearTimers() {
    if (flushTimer !== null) { clearTimeout(flushTimer); flushTimer = null; }
    if (idleTimer !== null) { clearTimeout(idleTimer); idleTimer = null; }
    if (visitTimer !== null) { clearTimeout(visitTimer); visitTimer = null; }
  }

  function armPeriodic() {
    if (periodicTimer !== null || maxEpisodeMs <= 0 || deps.attachLifecycle === false) return;
    periodicTimer = setTimeout(() => {
      periodicTimer = null;
      if (typeof deps.getSync !== 'function') return;
      const st = deps.getSync();
      if (!st) return;
      const fid = snapshotFidelity();
      const frames = Number(st.frames) || 0;
      const skips = Number(st.skips) || 0;
      const popsNow = fid ? (Number(fid.pops) || 0) : 0;
      const deltaFrames = frames < lastReportedFrames ? frames : frames - lastReportedFrames;
      const deltaSkips = skips < lastReportedSkips ? skips : skips - lastReportedSkips;
      const deltaPops = popsNow < lastReportedPops ? popsNow : popsNow - lastReportedPops;
      const hasNewAnom = !!(fid && Array.isArray(fid.anomalies) && fid.anomalies.length > lastReportedAnomIdx);
      sampleGhostExtremes(fid);
      let hasGhosting = epGhostMax >= 0.40;
      if (!hasGhosting && typeof deps.getGhostWindowMax === 'function') {
        try {
          const gwPeek = deps.getGhostWindowMax(lastReportedGhostSerial);
          if (gwPeek && (Number(gwPeek.maxScore) || 0) >= 0.40) hasGhosting = true;
        } catch { /* ignore */ }
      }
      if (!hasGhosting && fid) {
        const curGhostMax = Number(fid.ghost && fid.ghost.maxScore) || Number(fid.ghostMax) || 0;
        if (curGhostMax >= 0.40 && curGhostMax > lastReportedGhostMax) hasGhosting = true;
      }
      const hasIssuesOrSwipes = deltaSkips > 0 || deltaPops > 0 || episodeTierEvents.length > 0 || hasNewAnom || episodeSwipes.length > 0 || hasGhosting;
      const elapsed = now() - episodeStartMs;
      if (hasIssuesOrSwipes) {
        consecutiveSmoothPeriodic = 0;
        flush('periodic');
      } else if (deltaFrames >= 60) {
        const smoothInterval = consecutiveSmoothPeriodic < maxConsecutiveSmoothPeriodic
          ? smoothPeriodicMs
          : Math.max(smoothPeriodicMs * 3, 180000);
        if (elapsed >= smoothInterval * 0.85) {
          consecutiveSmoothPeriodic += 1;
          flush('periodic');
        }
      }
      const view = snapshotView();
      if (view.playing || deltaFrames > 0) armPeriodic();
    }, maxEpisodeMs);
    if (periodicTimer && typeof periodicTimer.unref === 'function') periodicTimer.unref();
  }

  function flush(reason = 'auto', viewOverride = null) {
    clearTimers();
    flushWheelBatch();
    flushSlideBatch();
    flushZoomBatch();
    flushViscBatch();
    finalizeOpenSwipe(now());
    if (typeof deps.getSync !== 'function') return null;
    const st = deps.getSync();
    if (!st) return null;

    const totalSkips = Number(st.skips) || 0;
    const totalFrames = Number(st.frames) || 0;
    if (totalSkips < lastReportedSkips || totalFrames < lastReportedFrames) {
      lastReportedSkips = 0;
      lastReportedFrames = 0;
      lastReportedEventIdx = 0;
      lastReportedEventFirst = -1;
      lastReportedSlowIdx = 0;
      lastReportedSlowFrame = -1;
      lastReportedSyncSerial = -1;
    }

    const fid = snapshotFidelity();
    updateEpisodeFidelityExtremes(fid);
    const totalPops = fid ? (Number(fid.pops) || 0) : 0;
    if (fid && totalPops < lastReportedPops) {
      lastReportedPops = 0;
      lastReportedPopIdx = 0;
      lastReportedPopSeq = -1;
      lastReportedNearIdx = 0;
      lastReportedNearSeq = -1;
    }

    let gw = null;
    if (typeof deps.getGhostWindowMax === 'function') {
      try {
        gw = deps.getGhostWindowMax(lastReportedGhostSerial);
        if (gw && Number.isFinite(gw.serial) && gw.serial < lastReportedGhostSerial) {
          lastReportedGhostSerial = gw.serial;
        }
      } catch { gw = null; }
    }
    const curGhostMax = Number(fid && fid.ghost && fid.ghost.maxScore) || Number(fid && fid.ghostMax) || 0;
    if (curGhostMax < lastReportedGhostMax) lastReportedGhostMax = 0;
    const hasGhosting = !!(
      epGhostMax >= 0.40
      || (gw && (Number(gw.maxScore) || 0) >= 0.40)
      || (curGhostMax >= 0.40 && curGhostMax > lastReportedGhostMax)
    );

    const deltaSkips = Math.max(0, totalSkips - lastReportedSkips);
    const deltaFrames = Math.max(0, totalFrames - lastReportedFrames);
    const deltaPops = Math.max(0, totalPops - lastReportedPops);
    const tNow = now();
    const liveView = snapshotView();
    const view = viewOverride || liveView;
    currentView = liveView;
    noteZoomSample(readCurrentZoom(view.zoom));
    const actions = activeActionsList(tNow, view);
    const hasActionsOrTrace = actions.length > 0 || episodeTrace.length > 0 || episodeSwipes.length > 0 || episodeTierEvents.length > 0 || deltaPops > 0;
    const hasNewAnom = fid && Array.isArray(fid.anomalies) && fid.anomalies.length > lastReportedAnomIdx;
    const hasAnyIssueOrSwipe = deltaSkips > 0 || deltaPops > 0 || episodeTierEvents.length > 0 || hasNewAnom || episodeSwipes.length > 0 || hasGhosting;
    const elapsedForVisit = Math.max(0, tNow - episodeStartMs);
    const allowStaticVisit = reason === 'visit'
      || hasUiEventInEpisode
      || episodeJsErrors > 0
      || ((reason === 'hidden' || reason === 'pagehide') && !visitLoggedForView && elapsedForVisit >= 1200);

    if (!hasAnyIssueOrSwipe && reason !== 'marker' && !allowStaticVisit && (deltaFrames === 0 || (deltaFrames < 10 && !hasActionsOrTrace))) {
      if (reason === 'hidden' || reason === 'pagehide' || reason === 'idle-sleep') flushSendQueue();
      return null;
    }

    const gmFlush = sampleGpuMetrics();
    const fpFlush = snapshotFramePhase();
    const gpuMetricsSummary = summarizeGpuMetrics();
    const newEvents = sliceNewEvents(st.events);
    const newSlowFrames = sliceNewSlowFrames(st.slowFrames);
    const by = st.by || '';

    const { slowNotes, addSlowNote } = createSlowNotesCollector();
    const {
      causes,
      skipBreakdown,
      maxHandoverMs: rawMaxHandoverMs,
      maxShownLateMs,
      maxSlowFrameMs,
      skipEvents,
    } = formatSkipEventsBatch(newEvents, newSlowFrames, by, episodeStartMs, episodeStartPerfMs, addSlowNote, {
      skipContextMap,
      fallbackPhase: fpFlush,
      fallbackGpu: gmFlush,
      fallbackTier: Number.isFinite(view.tier) ? view.tier : null,
      compilesInEpisode: gpuMetricsSummary ? gpuMetricsSummary.compilesInEpisode : 0,
      fboAllocsInEpisode: gpuMetricsSummary ? gpuMetricsSummary.fboAllocsInEpisode : 0,
    });
    let maxHandoverMs = rawMaxHandoverMs;

    const handoverUsualMs = typeof st.handoverMs === 'object' && st.handoverMs !== null
      ? round2(st.handoverMs.usual ?? 0)
      : 0;
    let hasWindowMax = false;
    let windowWorkMaxMs = 0;
    if (typeof deps.getSyncWindowMax === 'function') {
      try {
        const wm = deps.getSyncWindowMax(lastReportedSyncSerial);
        if (wm && Number.isFinite(wm.serial)) {
          hasWindowMax = true;
          lastReportedSyncSerial = wm.serial;
          if (Number.isFinite(wm.handoverMaxMs) && wm.handoverMaxMs > maxHandoverMs) {
            maxHandoverMs = wm.handoverMaxMs;
          }
          if (Number.isFinite(wm.workMaxMs)) {
            windowWorkMaxMs = wm.workMaxMs;
          }
        }
      } catch { /* ignore */ }
    }
    if (!hasWindowMax) {
      const stHandoverWorst = typeof st.handoverMs === 'object' && st.handoverMs !== null
        ? Number(st.handoverMs.worst ?? st.handoverMs.usual ?? 0)
        : Number(st.handoverMs ?? 0);
      if (Number.isFinite(stHandoverWorst) && stHandoverWorst > maxHandoverMs) {
        maxHandoverMs = stHandoverWorst;
      }
    } else if (maxHandoverMs === 0 && handoverUsualMs > 0) {
      maxHandoverMs = handoverUsualMs;
    }

    const frameWorkUsualMs = round2(st.usualMs ?? 0);
    const frameWorkMaxMs = round2(
      hasWindowMax
        ? Math.max(windowWorkMaxMs, maxSlowFrameMs, st.usualMs ?? 0)
        : (Number.isFinite(Number(st.worstMs)) ? Number(st.worstMs) : Math.max(maxSlowFrameMs, st.usualMs ?? 0))
    );

    const newPopEventsRaw = fid ? sliceNewPops(fid.events) : [];
    const newNearMissRaw = fid ? sliceNewNearMisses(fid.nearMisses) : [];
    const {
      popEvents,
      nearMissPops,
      maxPopScore,
      maxPopDL,
      maxPopDHF,
      maxPopDFine,
    } = formatPopAndNearMissBatch(
      newPopEventsRaw,
      newNearMissRaw,
      view.tier,
      fid,
      deltaFrames,
      episodeStartMs,
      episodeStartPerfMs,
    );

    const totalReadbacks = fid ? (Number(fid.readbacks) || 0) : 0;
    const deltaReadbacks = totalReadbacks < lastReportedReadbacks
      ? totalReadbacks
      : totalReadbacks - lastReportedReadbacks;
    lastReportedPops = totalPops;
    lastReportedReadbacks = totalReadbacks;

    const lat = typeof deps.getLatency === 'function' ? (() => { try { return deps.getLatency(); } catch { return null; } })() : null;
    const fpsRaw = Number.isFinite(st.fps) && st.fps > 0
      ? st.fps
      : (lat && Number.isFinite(lat.recentFps) && lat.recentFps > 0 ? lat.recentFps : (lat && Number.isFinite(lat.medianFps) ? lat.medianFps : 0));
    const hzRaw = Number.isFinite(st.clockHz) && st.clockHz > 0
      ? st.clockHz
      : (Number.isFinite(st.displayHz) && st.displayHz > 0 ? st.displayHz : 0);

    const slowFramesCount = Array.isArray(st.slowFrames)
      ? (newSlowFrames.length || (lastReportedFrames === 0 ? st.slowFrames.length : 0))
      : (Number(st.slowFrames) || 0);

    lastReportedSkips = totalSkips;
    lastReportedFrames = totalFrames;

    const gov = snapshotGovernor();
    const pacer = snapshotPacer();
    const buildId = typeof deps.getBuildId === 'function'
      ? (() => { try { return String(deps.getBuildId() || '').slice(0, 48); } catch { return ''; } })()
      : '';
    const markFace = typeof deps.getMarkFace === 'function'
      ? (() => { try { return String(deps.getMarkFace() || '').slice(0, 120); } catch { return ''; } })()
      : '';

    const tierVal = Number.isFinite(view.tier) ? view.tier : 0;
    const tierMin = episodeTierMin === null ? tierVal : Math.min(episodeTierMin, tierVal);
    const tierMax = episodeTierMax === null ? tierVal : Math.max(episodeTierMax, tierVal);
    const tierEventsOut = episodeTierEvents.slice(0, MAX_TIER_EVENTS);

    const newAnomsRaw = fid ? sliceNewAnomalies(fid.anomalies) : [];
    const durationMsNow = Math.max(0, Math.round(tNow - episodeStartMs));
    const anomaliesOut = formatAnomaliesBatch(newAnomsRaw, tierEventsOut, durationMsNow, tNow, episodeStartMs, episodeStartPerfMs);

    if (gw && Number.isFinite(gw.serial)) lastReportedGhostSerial = gw.serial;
    lastReportedGhostMax = Math.max(lastReportedGhostMax, curGhostMax);

    const gwEffective = (epGhostMax > 0 || epGhostFrames > 0)
      ? {
          serial: gw && Number.isFinite(gw.serial) ? gw.serial : epGhostLastSerial,
          samples: Math.max(Number(gw && gw.samples) || 0, epGhostSamples, epGhostFrames > 0 ? 1 : 0),
          maxScore: Math.max(Number(gw && gw.maxScore) || 0, epGhostMax),
          ghostFrames: Math.max(Number(gw && gw.ghostFrames) || 0, epGhostFrames),
          stepPx: Math.max(Number(gw && gw.stepPx) || 0, epGhostStepPx),
          copies: Math.max(Number(gw && gw.copies) || 1, epGhostCopies),
          mprtBlurPx: Math.max(Number(gw && gw.mprtBlurPx) || 0, epMprtBlurPx),
          scrollVelPx: Math.max(Number(gw && gw.scrollVelPx) || 0, epScrollVelPx),
          shutterCoveredPct: gw && gw.samples > 0 && Number.isFinite(gw.shutterCoveredPct)
            ? Math.min(Math.round(gw.shutterCoveredPct), epShutterCoveredPct)
            : epShutterCoveredPct,
        }
      : gw;

    samplePendingLatencies();
    const uiState = snapshotUiState();
    const playSummary = snapshotPlaySummary(view, actions);
    const lastPaint = snapshotPaintState(actions.includes('paint'));
    const surfaceDiag = snapshotSurfaceDiag();
    const zoomRange = (episodeZoomStart !== null && episodeZoomMin !== null && episodeZoomMax !== null && episodeZoomEnd !== null
      && (Math.abs(episodeZoomMax - episodeZoomMin) > 0.01 || Math.abs(episodeZoomStart - 1) > 0.02 || Math.abs(episodeZoomEnd - 1) > 0.02))
      ? {
          start: round2(episodeZoomStart),
          min: round2(episodeZoomMin),
          max: round2(episodeZoomMax),
          end: round2(episodeZoomEnd),
        }
      : null;

    const {
      fidelitySummary,
      diagnostics,
      pacerDiv,
      drawHz,
      fidGrade,
      fidWorstGrade,
      fidPpt,
      fidWorstPpt,
      dyeRes,
      simRes,
      drsScale,
      childActive,
      gpuReady,
      fidSource,
      canvasPx,
      displayFilter,
      bloomLevels,
      ghostMax,
      ghostFrames,
      ghostGrade,
      ghostStepPx,
      ghostCopies,
      mprtBlurPx,
      scrollVelPx,
      shutterCoveredPct,
      imgSharpness,
      centerSharpness,
      edgeSharpness,
      centerBlurRatio,
      lumaMean,
      lumaStd,
      flatFrac,
      whiteFrac,
      blackFrac,
      seamScore,
      blankFrames,
      viewSwitchMs,
      anomalyCount,
    } = formatFidelityAndDiagnostics({
      fid,
      st,
      gw: gwEffective,
      gov,
      pacer,
      episodeWorstGrade,
      episodeWorstPpt,
      deltaReadbacks,
      maxPopScore,
      maxPopDL,
      maxPopDHF,
      maxPopDFine,
      nearMissPops,
      tierEventsOut,
      tierMin,
      tierMax,
      deltaPops,
      anomaliesOut,
      episodeViewSwitchMs,
      episodeLongTasks,
      episodeMaxLongTaskMs,
      episodeJsErrors,
      jsErrorMsgs: episodeJsErrorMsgs,
      uiState,
      prevView: prevViewSnapshot,
      zoomRange,
      playSummary,
      lastPaint,
      addSlowNote,
      skipBreakdown,
      gpuMetrics: gpuMetricsSummary,
      firstInteractionMs: episodeFirstInteractionMs,
      tabReturnMs: episodeTabReturnMs,
      surfaceDiag,
    });

    const traceOut = episodeTrace.slice(0, MAX_TRACE_STEPS);
    const swipesOut = episodeSwipes.slice(0, MAX_SWIPES_PER_EPISODE);
    const startHash = episodeStartHash || view.url || safeGetAddressHash();
    const currentHash = safeGetAddressHash() || view.url || startHash;
    const roundedHandoverMax = round2(maxHandoverMs);

    const entry = {
      ts: tNow,
      episodeStartTs: episodeStartMs,
      durationMs: Math.max(0, Math.round(tNow - episodeStartMs)),
      sessionId,
      deviceId,
      deviceName,
      host,
      origin,
      app,
      buildId,
      markFace,
      pacerDiv,
      drawHz,
      reason,
      sig: view.sig,
      kind: view.kind,
      print: view.print,
      chart: view.chart,
      mode: view.mode,
      jetsLook: view.jetsLook,
      zoom: view.zoom,
      tier: tierVal,
      tierMin,
      tierMax,
      tierChanges: tierEventsOut.length,
      tierEvents: tierEventsOut,
      toy: view.toy,
      decomposing: view.decomposing,
      playing: view.playing,
      startUrlHash: startHash,
      url: currentHash,
      frames: deltaFrames,
      skips: deltaSkips,
      totalSkips,
      pops: deltaPops,
      totalPops,
      popReadbacks: deltaReadbacks,
      maxPopScore,
      maxPopDL,
      maxPopDHF,
      maxPopDFine,
      popEvents,
      nearMissPops,
      fidGrade,
      fidWorstGrade,
      fidPpt,
      fidWorstPpt,
      dyeRes,
      simRes,
      drsScale,
      childActive,
      gpuReady,
      fidSource,
      canvasPx,
      displayFilter,
      bloomLevels,
      ghostMax,
      ghostFrames,
      ghostGrade,
      ghostStepPx,
      ghostCopies,
      mprtBlurPx,
      scrollVelPx,
      shutterCoveredPct,
      imgSharpness,
      centerSharpness,
      edgeSharpness,
      centerBlurRatio,
      lumaMean,
      lumaStd,
      flatFrac,
      whiteFrac,
      blackFrac,
      seamScore,
      blankFrames,
      viewSwitchMs,
      anomalyCount,
      anomalies: anomaliesOut,
      fidelity: fidelitySummary,
      diagnostics,
      ...(gpuMetricsSummary ? { gpuMetrics: gpuMetricsSummary } : {}),
      by,
      fps: Number.isFinite(fpsRaw) ? +fpsRaw.toFixed(1) : 0,
      hz: Math.round(hzRaw),
      slowFrames: slowFramesCount,
      handoverUsualMs,
      handoverMaxMs: roundedHandoverMax,
      maxHandoverMs: roundedHandoverMax,
      frameWorkUsualMs,
      frameWorkMaxMs,
      intervalP50Ms: round2(lat ? lat.medianMs : 0),
      intervalP95Ms: round2(lat ? lat.p95Ms : 0),
      intervalP99Ms: round2(lat ? lat.p99Ms : 0),
      intervalWorstMs: round2(lat ? lat.worstMs : 0),
      shownLatencyMs: round2(st.latencyMs ?? (st.browser && st.browser.latencyMs) ?? 0),
      maxShownLateMs: round2(maxShownLateMs),
      primaryAction: actions[0] || '',
      actions,
      causes,
      slowNotes,
      topStages: computeTopStages(),
      skipEvents,
      trace: traceOut,
      swipes: swipesOut,
      device: getDevice(),
    };

    if (reason === 'burst' && deltaSkips === 0 && deltaPops === 0 && tierEventsOut.length === 0 && swipesOut.length === 0) {
      if (anomalyCount > 0) sameViewAnomOnlyBursts += 1;
      if (hasGhosting) sameViewGhostOnlyBursts += 1;
    } else if (deltaSkips > 0 || deltaPops > 0 || tierEventsOut.length > 0 || swipesOut.length > 0) {
      sameViewAnomOnlyBursts = 0;
      sameViewGhostOnlyBursts = 0;
    }
    if (reason !== 'periodic' || hasAnyIssueOrSwipe) {
      consecutiveSmoothPeriodic = 0;
    }
    visitLoggedForView = true;
    reports.push(entry);
    if (reports.length > maxEntries) reports.splice(0, reports.length - maxEntries);
    if (reason === 'hidden' || reason === 'pagehide') persistNow();
    else schedulePersist();
    sendToCollector(entry, reason);
    resetEpisodeWindow(currentHash);
    return entry;
  }

  function scheduleFlush(delayOverride = null) {
    const delay = Number.isFinite(delayOverride) ? delayOverride : flushDelayMs;
    if (flushTimer !== null || delay <= 0) return;
    flushTimer = setTimeout(() => {
      flushTimer = null;
      flush('burst');
    }, delay);
  }

  function scheduleIdleFlush() {
    if (idleFlushDelayMs <= 0) return;
    if (idleTimer !== null) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      idleTimer = null;
      flush('idle');
    }, idleFlushDelayMs);
  }

  function recordAction(tag) {
    if (!tag || typeof tag !== 'string') return;
    const tNow = now();
    noteActivity(tNow);
    consecutiveSmoothPeriodic = 0;
    updateEpisodeFidelityExtremes(snapshotFidelity());
    const last = recentActions[recentActions.length - 1];
    if (last && last.tag === tag && tNow - last.at < 350) {
      last.at = tNow;
    } else {
      recentActions.push({ tag, at: tNow });
      if (recentActions.length > MAX_ACTIONS_PER_EPISODE) recentActions.shift();
    }
    armPeriodic();
  }

  function recordGhosting() {
    currentView = snapshotView();
    noteActivity();
    sampleGpuMetrics();
    updateEpisodeFidelityExtremes(snapshotFidelity());
    if (flushDelayMs > 0) {
      if (sameViewGhostOnlyBursts === 0) {
        scheduleFlush(flushDelayMs);
      } else if (sameViewGhostOnlyBursts === 1) {
        scheduleFlush(Math.max(flushDelayMs, 30000));
      } else if (sameViewGhostOnlyBursts === 2) {
        scheduleFlush(Math.max(flushDelayMs, 60000));
      }
    }
    armPeriodic();
  }

  function onSkipsChanged() {
    currentView = snapshotView();
    noteActivity();
    const gm = sampleGpuMetrics();
    const fp = snapshotFramePhase();
    const compJumped = !!(gm && Number.isFinite(Number(gm.totalCompiles)) && lastCapturedTotalCompiles !== null && Number(gm.totalCompiles) > lastCapturedTotalCompiles);
    const allocJumped = !!(gm && Number.isFinite(Number(gm.totalFboAllocs)) && lastCapturedTotalFboAllocs !== null && Number(gm.totalFboAllocs) > lastCapturedTotalFboAllocs);
    if (gm && Number.isFinite(Number(gm.totalCompiles))) lastCapturedTotalCompiles = Number(gm.totalCompiles);
    if (gm && Number.isFinite(Number(gm.totalFboAllocs))) lastCapturedTotalFboAllocs = Number(gm.totalFboAllocs);
    if ((gm || fp || currentView) && typeof deps.getSync === 'function') {
      try {
        const st = deps.getSync();
        const events = st && Array.isArray(st.events) ? st.events : [];
        if (events.length > 0 && skipContextMap.size < 32) {
          const hasSerial = events[0] && typeof events[0].first === 'number';
          const ctxSnapshot = {
            phase: fp && fp.phase ? String(fp.phase) : '',
            jsMs: fp && Number.isFinite(Number(fp.jsMs)) ? Number(fp.jsMs) : undefined,
            stage: fp && fp.stage ? String(fp.stage) : '',
            gpuMs: gm && Number.isFinite(Number(gm.gpuMs)) ? Number(gm.gpuMs) : undefined,
            fboPasses: gm && Number.isFinite(Number(gm.fboPasses)) ? Number(gm.fboPasses) : undefined,
            compiled: gm ? !!(gm.compiledThisFrame || compJumped) : undefined,
            fboAlloc: gm ? !!(gm.fboAllocThisFrame || allocJumped) : undefined,
            resChanged: fp && fp.resChanged !== undefined ? !!fp.resChanged : undefined,
            tier: currentView && Number.isFinite(currentView.tier) ? currentView.tier : undefined,
          };
          if (hasSerial) {
            for (let i = 0; i < events.length; i++) {
              const ev = events[i];
              if (ev && typeof ev.first === 'number' && ev.first > lastCapturedEventFirst) {
                lastCapturedEventFirst = ev.first;
                if (!skipContextMap.has(ev.first)) skipContextMap.set(ev.first, ctxSnapshot);
              }
            }
          } else {
            const start = lastCapturedEventIdx <= events.length ? lastCapturedEventIdx : 0;
            for (let i = start; i < events.length; i++) {
              const ev = events[i];
              if (ev && !skipContextMap.has(ev)) skipContextMap.set(ev, ctxSnapshot);
            }
            lastCapturedEventIdx = events.length;
          }
        }
      } catch { /* ignore */ }
    }
    scheduleFlush();
    armPeriodic();
  }

  function tick() {
    samplePendingLatencies();
    sampleGpuMetrics();
    updateEpisodeFidelityExtremes(snapshotFidelity());
  }

  function noteFrameRendered() {
    samplePendingLatencies();
  }

  function onPopsChanged() {
    currentView = snapshotView();
    noteActivity();
    sampleGpuMetrics();
    updateEpisodeFidelityExtremes(snapshotFidelity());
    scheduleFlush();
    armPeriodic();
  }

  function onAnomalyChanged() {
    currentView = snapshotView();
    noteActivity();
    sampleGpuMetrics();
    // Exponential backoff for repeated anomaly-only bursts on the same view
    // (prevents persistent spatial anomalies like center-pixelated from spamming 13 POSTs/min).
    if (flushDelayMs > 0) {
      if (sameViewAnomOnlyBursts === 0) {
        scheduleFlush(flushDelayMs);
      } else if (sameViewAnomOnlyBursts === 1) {
        scheduleFlush(Math.max(flushDelayMs, 30000));
      } else if (sameViewAnomOnlyBursts === 2) {
        scheduleFlush(Math.max(flushDelayMs, 60000));
      }
      // >= 3: let subsequent identical anomalies accumulate into periodic/view-change flush
    }
    armPeriodic();
  }

  function recordViewSwitchMs(ms) {
    const v = Number(ms);
    if (Number.isFinite(v) && v >= 0) {
      episodeViewSwitchMs = Math.max(episodeViewSwitchMs, v);
    }
  }

  function recordTierChange(ev = {}) {
    if (!ev || typeof ev !== 'object') return;
    const tNow = now();
    noteActivity(tNow);
    const liveView = snapshotView();
    currentView = liveView;
    const fid = snapshotFidelity();
    updateEpisodeFidelityExtremes(fid);
    const fromT = Number.isFinite(ev.fromTier) ? Math.round(ev.fromTier) : null;
    const toT = Number.isFinite(ev.toTier)
      ? Math.round(ev.toTier)
      : (Number.isFinite(ev.tier) ? Math.round(ev.tier) : liveView.tier);
    if (fromT !== null) {
      episodeTierMin = episodeTierMin === null ? fromT : Math.min(episodeTierMin, fromT);
      episodeTierMax = episodeTierMax === null ? fromT : Math.max(episodeTierMax, fromT);
    }
    if (Number.isFinite(toT)) {
      episodeTierMin = episodeTierMin === null ? toT : Math.min(episodeTierMin, toT);
      episodeTierMax = episodeTierMax === null ? toT : Math.max(episodeTierMax, toT);
    }
    if (episodeTierEvents.length < MAX_TIER_EVENTS) {
      episodeTierEvents.push(formatTierEventEntry(ev, fid, toT, fromT, tNow, episodeStartMs));
    }
    scheduleFlush();
    armPeriodic();
  }

  function recordMarker(note = 'user-mark') {
    const tNow = now();
    noteActivity(tNow);
    pushTrace({
      op: 'mark',
      t: Math.max(0, Math.round(tNow - episodeStartMs)),
      dt: 0,
      note: String(note || 'user-mark').slice(0, 64),
    });
    return flush('marker');
  }

  function recordEvent(op, detail = {}) {
    if (!op || typeof op !== 'string') return;
    const tNow = now();
    noteActivity(tNow);
    if (op === 'play' && detail && detail.to === 'on') noteInteractionStart('play');
    consecutiveSmoothPeriodic = 0;
    hasUiEventInEpisode = true;
    recordAction(op);
    pushTrace(formatUiEventStep(op, detail, tNow, episodeStartMs));
    scheduleIdleFlush();
  }

  function recordZoom(zoomVal, x = null, y = null) {
    const z = Number(zoomVal);
    if (!Number.isFinite(z) || z <= 0) return;
    const tNow = now();
    const prevZ = episodeZoomEnd !== null ? episodeZoomEnd : readCurrentZoom(z);
    noteZoomSample(z);
    noteActivity(tNow);
    // Avoid duplicating wheel-driven zoom, which already captures from/to zoom on the wheel step.
    if (wheelBatch && tNow - wheelBatch.lastAt < 120) return;
    if (!zoomBatch || tNow - zoomBatch.lastAt > 280) {
      if (zoomBatch) flushZoomBatch();
      zoomBatch = {
        t0: tNow,
        lastAt: tNow,
        from: prevZ !== null ? prevZ : z,
        to: z,
        x: Number.isFinite(Number(x)) ? round3(Number(x)) : undefined,
        y: Number.isFinite(Number(y)) ? round3(Number(y)) : undefined,
      };
    } else {
      zoomBatch.to = z;
      zoomBatch.lastAt = tNow;
    }
    if (zoomBatchTimer !== null) clearTimeout(zoomBatchTimer);
    zoomBatchTimer = setTimeout(() => { flushZoomBatch(); }, 280);
    if (zoomBatchTimer && typeof zoomBatchTimer.unref === 'function') zoomBatchTimer.unref();
    hasUiEventInEpisode = true;
    recordAction('zoom-pinch');
    onMotionEnd();
  }

  function recordViscosity(fromVal, toVal) {
    const f = Number(fromVal);
    const t = Number(toVal);
    if (!Number.isFinite(t)) return;
    const tNow = now();
    noteActivity(tNow);
    if (!viscBatch || tNow - viscBatch.lastAt > 360) {
      if (viscBatch) flushViscBatch();
      viscBatch = {
        t0: tNow,
        lastAt: tNow,
        from: Number.isFinite(f) ? f : t,
        to: t,
      };
    } else {
      viscBatch.to = t;
      viscBatch.lastAt = tNow;
    }
    if (viscBatchTimer !== null) clearTimeout(viscBatchTimer);
    viscBatchTimer = setTimeout(() => { flushViscBatch(); }, 360);
    if (viscBatchTimer && typeof viscBatchTimer.unref === 'function') viscBatchTimer.unref();
    hasUiEventInEpisode = true;
    recordAction('visc');
    onMotionEnd();
  }

  function onMotionEnd() {
    samplePendingLatencies();
    currentView = snapshotView();
    scheduleIdleFlush();
  }

  function onViewChange(reason = 'view') {
    const next = snapshotView();
    const changed = currentView && (
      reason === 'tab' ||
      currentView.sig !== next.sig ||
      currentView.print !== next.print ||
      currentView.chart !== next.chart ||
      currentView.mode !== next.mode ||
      currentView.jetsLook !== next.jetsLook
    );
    if (changed) {
      const leavingView = currentView;
      const leavingUi = currentUiState || snapshotUiState();
      sameViewAnomOnlyBursts = 0;
      sameViewGhostOnlyBursts = 0;
      consecutiveSmoothPeriodic = 0;
      const tNow = now();
      const elapsed = Math.max(0, tNow - episodeStartMs);
      const st = typeof deps.getSync === 'function' ? deps.getSync() : null;
      const fid = snapshotFidelity();
      sampleGhostExtremes(fid);
      const totalSkips = st ? (Number(st.skips) || 0) : 0;
      const totalFrames = st ? (Number(st.frames) || 0) : 0;
      const totalPops = fid ? (Number(fid.pops) || 0) : 0;
      const curGhostMax = Number(fid && fid.ghost && fid.ghost.maxScore) || Number(fid && fid.ghostMax) || 0;
      const hasDeltaGhost = epGhostMax >= 0.40 || (curGhostMax >= 0.40 && curGhostMax > lastReportedGhostMax);
      const deltaSkips = Math.max(0, totalSkips - lastReportedSkips);
      const deltaFrames = Math.max(0, totalFrames - lastReportedFrames);
      const deltaPops = Math.max(0, totalPops - lastReportedPops);
      const hasActionsOrTrace = recentActions.length > 0 || episodeTrace.length > 0 || episodeSwipes.length > 0 || openSwipe !== null || episodeTierEvents.length > 0 || currentView.playing || hasUiEventInEpisode;
      if (deltaSkips > 0 || deltaPops > 0 || episodeTierEvents.length > 0 || hasDeltaGhost || deltaFrames >= 10 || hasUiEventInEpisode || (elapsed >= 1500 && hasActionsOrTrace)) {
        flush(reason, { ...currentView, tier: next.tier ?? currentView.tier });
      } else {
        clearTimers();
        syncCursors(st, fid);
      }
      prevViewSnapshot = compactPrevView(leavingView, leavingUi, reason);
      visitLoggedForView = false;
      firstInteractionPending = true;
      firstInteractionStartPerf = 0;
      resetEpisodeWindow(safeGetAddressHash() || next.url || '');
      scheduleVisitBreadcrumb();
    } else if (!currentView) {
      visitLoggedForView = false;
      resetEpisodeWindow(safeGetAddressHash() || next.url || '');
      if (pendingBootTabReturnStep) {
        pushTrace(pendingBootTabReturnStep);
        hasUiEventInEpisode = true;
        pendingBootTabReturnStep = null;
      }
      scheduleVisitBreadcrumb();
    }
    currentView = next;
    currentUiState = snapshotUiState();
    noteZoomSample(readCurrentZoom(next.zoom));
    if (episodeTierMin === null && Number.isFinite(next.tier)) {
      episodeTierMin = next.tier;
      episodeTierMax = next.tier;
    }
    if (next.playing) armPeriodic();
  }

  function onSyncReset() {
    flush('reset');
    lastReportedSkips = 0;
    lastReportedFrames = 0;
    lastReportedEventIdx = 0;
    lastReportedEventFirst = -1;
    lastReportedSlowIdx = 0;
    lastReportedSlowFrame = -1;
    lastReportedSyncSerial = -1;
    lastReportedPops = 0;
    lastReportedPopIdx = 0;
    lastReportedPopSeq = -1;
    lastReportedNearIdx = 0;
    lastReportedNearSeq = -1;
    lastReportedAnomIdx = 0;
    lastReportedAnomSeq = -1;
    lastReportedGhostSerial = -1;
    lastReportedGhostMax = 0;
    sameViewAnomOnlyBursts = 0;
    sameViewGhostOnlyBursts = 0;
    lastCapturedEventFirst = -1;
    lastCapturedEventIdx = 0;
    resetEpisodeWindow(safeGetAddressHash());
  }

  function setEndpoint(url) {
    const raw = typeof url === 'string' ? url.trim() : '';
    const low = raw.toLowerCase();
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

  function setDeviceName(name) {
    const clean = typeof name === 'string' ? name.trim().slice(0, 64) : '';
    deviceName = clean;
    safeStorageSet(storage, SKIP_LOG_DEVICE_NAME_KEY, clean || null);
    return deviceName;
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
        const st0 = typeof deps.getSync === 'function' ? (() => { try { return deps.getSync(); } catch { return null; } })() : null;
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
          startTierEventsIdx: episodeTierEvents.length,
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
        const traceStep = {
          op: p.op,
          t: Math.max(0, Math.round(p.t0 - episodeStartMs)),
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
          const straightness = pathLen > 1e-4 ? Math.min(1, dist / pathLen) : 1;
          const angleDeg = Math.round(((Math.atan2(dy, dx) * 180 / Math.PI) + 360) % 360);
          openSwipe = {
            op: p.op,
            target: p.target,
            t: Math.max(0, Math.round(p.t0 - episodeStartMs)),
            dt,
            upT: tNow,
            startT: p.t0,
            startRelMs: Math.max(0, Math.round(p.t0 - episodeStartMs)),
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
          };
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
          const st0 = typeof deps.getSync === 'function' ? (() => { try { return deps.getSync(); } catch { return null; } })() : null;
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
            startRelMs: Math.max(0, Math.round(tNow - episodeStartMs)),
            dx: 0,
            dy: 0,
            maxDeltaPx: 0,
            deltaMode: Number(ev.deltaMode) || 0,
            wheelKind: typeof deps.getWheelKind === 'function' ? (() => { try { return String(deps.getWheelKind() || '').slice(0, 16); } catch { return ''; } })() : '',
            startZoom: z0,
            endZoom: z0,
            rectW: w,
            rectH: h,
            x: clamp01((ev.clientX - rect.left) / w),
            y: clamp01((ev.clientY - rect.top) / h),
            startFrames: st0 ? (Number(st0.frames) || 0) : 0,
            startSkips: st0 ? (Number(st0.skips) || 0) : 0,
            startPops: fid0 ? (Number(fid0.pops) || 0) : 0,
            startTierEventsIdx: episodeTierEvents.length,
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

    return () => {
      while (cleanupFns.length) {
        const fn = cleanupFns.pop();
        try { fn(); } catch { /* ignore */ }
      }
    };
  }

  function clear() {
    reports = [];
    episodeSwipes.length = 0;
    openSwipe = null;
    persistNow();
  }

  const onVisibility = () => {
    if (typeof document === 'undefined') return;
    if (document.visibilityState === 'hidden') {
      const vNow = currentView || snapshotView();
      writeLastHidden({
        ts: now(),
        sig: vNow.sig || '',
        print: vNow.print || '',
        url: curLocationUrl(),
        sessionId,
      });
      const flushed = flush('hidden');
      if (!flushed && persistDirty) persistNow();
    } else if (document.visibilityState === 'visible') {
      const prev = readLastHidden();
      if (prev && Number.isFinite(prev.ts)) {
        const hiddenMs = Math.max(0, Math.round(now() - prev.ts));
        clearLastHidden();
        if (hiddenMs <= 30000) {
          tabReturnPendingPerf = perfNow();
          tabReturnStartFrames = currentSyncFrames();
          episodeTabReturnMs = null;
          if (typeof deps.onTabReturn === 'function') {
            try {
              deps.onTabReturn({
                kind: 'tab-return',
                reload: false,
                hiddenMs,
                prevSig: prev.sig || '',
                prevPrint: prev.print || '',
              });
            } catch { /* ignore */ }
          }
          recordEvent('tab-return', { ms: hiddenMs, tabReturnMs: hiddenMs });
        }
      }
    }
  };

  // Detect WKWebView/browser cold reload within 30s of tab hide on the same URL.
  {
    const prevHidden = readLastHidden();
    if (prevHidden && Number.isFinite(prevHidden.ts) && prevHidden.sessionId && prevHidden.sessionId !== sessionId) {
      const hiddenMs = now() - prevHidden.ts;
      const curUrl = curLocationUrl();
      const sameUrl = !prevHidden.url || !curUrl || prevHidden.url === curUrl;
      clearLastHidden();
      if (sameUrl && hiddenMs >= 0 && hiddenMs <= 30000) {
        const roundedMs = Math.round(hiddenMs);
        tabReturnPendingPerf = perfNow();
        tabReturnStartFrames = currentSyncFrames();
        episodeTabReturnMs = null;
        const step = formatUiEventStep('tab-return-reload', { ms: roundedMs, tabReturnMs: roundedMs }, now(), episodeStartMs);
        pushTrace(step);
        pendingBootTabReturnStep = step;
        hasUiEventInEpisode = true;
        if (typeof deps.onTabReturn === 'function') {
          try {
            deps.onTabReturn({
              kind: 'tab-return-reload',
              reload: true,
              hiddenMs: roundedMs,
              prevSig: prevHidden.sig || '',
              prevPrint: prevHidden.print || '',
            });
          } catch { /* ignore */ }
        }
      }
    }
  }
  const onPageHide = () => {
    const flushed = flush('pagehide');
    if (!flushed && persistDirty) persistNow();
  };

  if (deps.attachLifecycle !== false && typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', onVisibility);
  }
  if (deps.attachLifecycle !== false && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('pagehide', onPageHide);
  }
  if (deps.attachLifecycle !== false && typeof PerformanceObserver === 'function') {
    try {
      const sup = Array.isArray(PerformanceObserver.supportedEntryTypes) ? PerformanceObserver.supportedEntryTypes : [];
      if (sup.includes('longtask')) {
        const ltObs = new PerformanceObserver((list) => {
          for (const e of list.getEntries()) {
            const dur = Number(e && e.duration) || 0;
            episodeLongTasks++;
            if (dur > episodeMaxLongTaskMs) episodeMaxLongTaskMs = dur;
          }
        });
        ltObs.observe({ type: 'longtask', buffered: false });
        cleanupFns.push(() => { try { ltObs.disconnect(); } catch {} });
      }
    } catch { /* ignore */ }
  }
  if (deps.attachLifecycle !== false && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    const onErr = (ev) => {
      episodeJsErrors++;
      try {
        let msg = '';
        if (ev && typeof ev.message === 'string' && ev.message) {
          const src = ev.filename ? String(ev.filename).split('/').pop() : '';
          msg = src ? `${ev.message} @${src}:${ev.lineno || 0}` : ev.message;
        } else if (ev && ev.reason !== undefined) {
          msg = ev.reason && typeof ev.reason.message === 'string' ? ev.reason.message : String(ev.reason);
        }
        const clean = msg.replace(/\s+/g, ' ').trim().slice(0, 120);
        if (clean && episodeJsErrorMsgs.length < 3 && !episodeJsErrorMsgs.includes(clean)) {
          episodeJsErrorMsgs.push(clean);
        }
      } catch { /* ignore */ }
      scheduleFlush();
    };
    window.addEventListener('error', onErr);
    window.addEventListener('unhandledrejection', onErr);
    cleanupFns.push(() => {
      window.removeEventListener('error', onErr);
      window.removeEventListener('unhandledrejection', onErr);
    });
  }

  function close() {
    flushSendQueue();
    clearTimers();
    clearPersistTimer();
    if (periodicTimer !== null) { clearTimeout(periodicTimer); periodicTimer = null; }
    if (wheelBatchTimer !== null) { clearTimeout(wheelBatchTimer); wheelBatchTimer = null; }
    if (slideBatchTimer !== null) { clearTimeout(slideBatchTimer); slideBatchTimer = null; }
    if (zoomBatchTimer !== null) { clearTimeout(zoomBatchTimer); zoomBatchTimer = null; }
    if (viscBatchTimer !== null) { clearTimeout(viscBatchTimer); viscBatchTimer = null; }
    while (cleanupFns.length) {
      const fn = cleanupFns.pop();
      try { fn(); } catch { /* ignore */ }
    }
    if (deps.attachLifecycle !== false && typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', onVisibility);
    }
    if (deps.attachLifecycle !== false && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('pagehide', onPageHide);
    }
  }

  return {
    recordAction,
    recordEvent,
    recordZoom,
    recordViscosity,
    onSkipsChanged,
    onPopsChanged,
    onAnomalyChanged,
    recordGhosting,
    recordTierChange,
    recordViewSwitchMs,
    recordMarker,
    onMotionEnd,
    onViewChange,
    onSyncReset,
    refreshDevice,
    tick,
    noteFrameRendered,
    flush,
    clear,
    setEndpoint,
    getEndpoint: () => endpoint,
    hasExplicitEndpointParam: () => hasExplicitEndpointParam,
    setPaused: (v) => { paused = !!v; },
    isPaused: () => paused,
    setDeviceName,
    getDeviceName: () => deviceName,
    getDeviceId: () => deviceId,
    getSessionId: () => sessionId,
    getHost: () => host,
    attachGestureCapture,
    list: () => reports.slice(),
    swipes: () => {
      const out = [];
      for (const r of reports) {
        if (r && Array.isArray(r.swipes)) out.push(...r.swipes);
      }
      if (episodeSwipes.length) out.push(...episodeSwipes);
      return out;
    },
    summary: () => summarizeSkipReports(reports),
    close,
    api: () => ({
      list: () => reports.slice(),
      swipes: () => {
        const out = [];
        for (const r of reports) {
          if (r && Array.isArray(r.swipes)) out.push(...r.swipes);
        }
        if (episodeSwipes.length) out.push(...episodeSwipes);
        return out;
      },
      summary: () => summarizeSkipReports(reports),
      refreshDevice,
      tick,
      flush: (reason = 'manual') => flush(reason),
      mark: (note = 'user-mark') => recordMarker(note),
      clear,
      setEndpoint,
      getEndpoint: () => endpoint,
      setPaused: (v) => { paused = !!v; },
      isPaused: () => paused,
      setDeviceName,
      getDeviceName: () => deviceName,
      getDeviceId: () => deviceId,
      getSessionId: () => sessionId,
      recordAction,
      recordEvent,
      recordZoom,
      recordViscosity,
      recordViewSwitchMs,
    }),
  };
}
