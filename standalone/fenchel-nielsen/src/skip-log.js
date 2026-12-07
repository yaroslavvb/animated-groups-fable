// skip-log.js — zero-UI smooth & skip telemetry recorder for Fenchel-Nielsen.
// Records smooth and skipped motion episodes (count, frames, orbifold/print/chart/zoom/tier,
// recent user actions, gesture trace, rendering delays, top perf stages, and device/GPU info)
// into a localStorage ring buffer and optionally beacons them to a collector endpoint.
// Zero-overhead fast path when idle/inside rAF: all summary/JSON/beacon work runs at flush time only.

export const DEFAULT_TELEMETRY_ENDPOINT = 'https://fn-telemetry.mathornament.workers.dev/api/ingest';
export const DEFAULT_DASHBOARD_URL = 'https://fn-telemetry.mathornament.workers.dev/';
export const SKIP_LOG_STORAGE_KEY = 'fn.skipLog.v1';
export const SKIP_LOG_ENDPOINT_KEY = 'fn.skipLog.endpoint';
export const SKIP_LOG_DISABLED_KEY = 'fn.skipLog.disabled';
export const SKIP_LOG_DEVICE_ID_KEY = 'fn.skipLog.deviceId';
export const SKIP_LOG_DEVICE_NAME_KEY = 'fn.skipLog.deviceName';
export const SKIP_LOG_MAX_ENTRIES = 40;
const PERSIST_IDLE_MS = 800;

const ACTION_WINDOW_MS = 12_000;
const MAX_ACTIONS_PER_EPISODE = 16;
const MAX_TRACE_STEPS = 48;
const MAX_SKIP_EVENTS = 12;
const MAX_SLOW_NOTES = 4;
const MAX_TOP_STAGES = 6;
const AUTO_HOST_RE = /^(yaroslavvb\.github\.io|(?:[a-z0-9-]+\.)?spacesheep\.(?:dev|app))$/i;

function safeStorageGet(storage, key) {
  try {
    return storage ? storage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeStorageSet(storage, key, val) {
  try {
    if (!storage) return false;
    if (val === null || val === undefined) storage.removeItem(key);
    else storage.setItem(key, String(val));
    return true;
  } catch {
    return false;
  }
}

function readParam(name, search = '', hash = '') {
  const fromQuery = (raw) => {
    if (!raw || typeof raw !== 'string') return null;
    const clean = raw.replace(/^[?#]/, '');
    if (!clean) return null;
    for (const part of clean.split('&')) {
      const eq = part.indexOf('=');
      if (eq <= 0) continue;
      let k = '';
      try { k = decodeURIComponent(part.slice(0, eq)); } catch { continue; }
      if (k !== name) continue;
      try {
        return decodeURIComponent(part.slice(eq + 1)).trim();
      } catch {
        return part.slice(eq + 1).trim();
      }
    }
    return null;
  };
  const q = fromQuery(search);
  if (q !== null) return q;
  return fromQuery(hash);
}

/** Parse `?skiplog=...` or `#...&skiplog=...` from a URL search/hash pair. Returns `null` if absent, `''` if `off`. */
export function parseSkipLogParam(search = '', hash = '') {
  const v = readParam('skiplog', search, hash);
  if (v === null) return null;
  const low = v.toLowerCase();
  if (!low || low === 'off' || low === '0' || low === 'false' || low === 'none') return '';
  return v;
}

/** Validate a collector endpoint URL (http/https or same-origin relative path). */
export function normalizeEndpoint(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  const low = trimmed.toLowerCase();
  if (!trimmed || low === 'off' || low === '0' || low === 'false' || low === 'none') return '';
  if (trimmed.startsWith('/')) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return '';
}

function classifyHost(hostname = '', protocol = '') {
  const h = String(hostname || '').trim().toLowerCase();
  const p = String(protocol || '').trim().toLowerCase();
  if (h === 'yaroslavvb.github.io' || h.endsWith('.github.io')) return 'github-pages';
  if (h === 'spacesheep.dev' || h === 'spacesheep.app' || h.endsWith('.spacesheep.dev') || h.endsWith('.spacesheep.app')) return 'spacesheep';
  if (!h || p === 'file:' || h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1') return 'local';
  return h.slice(0, 80);
}

function randomToken() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID().replace(/-/g, '').slice(0, 16);
    }
  } catch { /* fallback below */ }
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

function clamp01(v) {
  return v < 0 ? 0 : (v > 1 ? 1 : v);
}

function round2(v) {
  return Number.isFinite(v) ? +v.toFixed(2) : 0;
}

function round3(v) {
  return Number.isFinite(v) ? +v.toFixed(3) : 0;
}

function parseUserAgentInfo(ua = '', nav = null, hints = null) {
  const s = String(ua || '');
  const maxTouch = nav && Number.isFinite(nav.maxTouchPoints) ? nav.maxTouchPoints : 0;
  let os = '';
  let model = '';
  let browser = '';
  let formFactor = 'desktop';

  if (hints && typeof hints === 'object') {
    if (typeof hints.model === 'string' && hints.model.trim()) model = hints.model.trim().slice(0, 48);
    if (typeof hints.platform === 'string' && hints.platform.trim()) {
      const plat = hints.platform.trim();
      const ver = typeof hints.platformVersion === 'string' ? hints.platformVersion.trim().split('.')[0] : '';
      os = ver && ver !== '0' ? `${plat} ${ver}` : plat;
    }
    if (Array.isArray(hints.fullVersionList)) {
      const preferred = ['Google Chrome', 'Microsoft Edge', 'Opera', 'Chromium'];
      let picked = null;
      for (const brand of preferred) {
        picked = hints.fullVersionList.find((b) => b && b.brand === brand);
        if (picked) break;
      }
      if (!picked) {
        picked = hints.fullVersionList.find((b) => b && b.brand && !/^Not/i.test(b.brand));
      }
      if (picked && picked.brand) {
        const shortBrand = picked.brand === 'Google Chrome' ? 'Chrome' : picked.brand === 'Microsoft Edge' ? 'Edge' : picked.brand;
        const maj = String(picked.version || '').split('.')[0];
        browser = maj ? `${shortBrand} ${maj}` : shortBrand;
      }
    }
  }

  if (!os) {
    if (/iPad/.test(s) || (/Macintosh/.test(s) && maxTouch > 1)) {
      const m = /OS (\d+)[_.](\d+)/.exec(s);
      os = m ? `iPadOS ${m[1]}` : 'iPadOS';
      if (!model) model = 'iPad';
      formFactor = 'tablet';
    } else if (/iPhone|iPod/.test(s)) {
      const m = /OS (\d+)[_.](\d+)/.exec(s);
      os = m ? `iOS ${m[1]}` : 'iOS';
      if (!model) model = /iPod/.test(s) ? 'iPod' : 'iPhone';
      formFactor = 'phone';
    } else if (/Android/i.test(s)) {
      const m = /Android (\d+)/i.exec(s);
      os = m ? `Android ${m[1]}` : 'Android';
      if (!model) {
        const modMatch = /;\s*([^;)]+?)\s*(?:Build\/|\))/i.exec(s);
        if (modMatch && modMatch[1] && !/^K$/i.test(modMatch[1].trim()) && !/^Mobile$/i.test(modMatch[1].trim())) {
          model = modMatch[1].trim().slice(0, 48);
        }
      }
      formFactor = /Mobile/i.test(s) ? 'phone' : 'tablet';
    } else if (/Mac OS X|Macintosh/i.test(s)) {
      const m = /Mac OS X (\d+)[_.](\d+)/.exec(s);
      os = m ? `macOS ${m[1]}.${m[2]}` : 'macOS';
    } else if (/Windows NT/i.test(s)) {
      os = 'Windows';
    } else if (/CrOS/i.test(s)) {
      os = 'ChromeOS';
    } else if (/Linux/i.test(s)) {
      os = 'Linux';
    }
  } else if (/Android/i.test(os)) {
    formFactor = /Mobile/i.test(s) ? 'phone' : 'tablet';
  } else if (/iPad/i.test(os) || /iPad/i.test(model)) {
    formFactor = 'tablet';
  } else if (/iOS/i.test(os)) {
    formFactor = 'phone';
  }

  if (!browser) {
    let m;
    if ((m = /CriOS\/(\d+)/.exec(s))) browser = `Chrome ${m[1]}`;
    else if ((m = /Edg[A-Za-z]*\/(\d+)/.exec(s))) browser = `Edge ${m[1]}`;
    else if ((m = /(?:Firefox|FxiOS)\/(\d+)/.exec(s))) browser = `Firefox ${m[1]}`;
    else if ((m = /OPR\/(\d+)/.exec(s))) browser = `Opera ${m[1]}`;
    else if ((m = /Chrome\/(\d+)/.exec(s))) browser = `Chrome ${m[1]}`;
    else if (/Safari\//.test(s) && !/Chrome|Chromium/.test(s)) {
      const vm = /Version\/(\d+(?:\.\d+)?)/.exec(s);
      browser = vm ? `Safari ${vm[1]}` : 'Safari';
    }
  }

  return { os, browser, model, formFactor };
}

function normalizeCause(ev, by = '') {
  if (!ev || typeof ev !== 'object') return 'skip';
  const kinds = Array.isArray(ev.kinds) ? ev.kinds : null;
  const rawCause = String(ev.cause || ev.why || ev.kind || '').trim();
  if (kinds && kinds.length > 0) {
    if (kinds.includes('lost')) return 'shown-lost';
    if (kinds.includes('held')) return 'shown-held';
    if (kinds.includes('screen')) return 'screen';
    if (kinds.includes('late')) {
      if ((Number(ev.handedMs) > 0) || /handed over/i.test(rawCause)) return 'handover';
      if ((Number(ev.clockMs) > 0) || /clock/i.test(rawCause)) return 'clock';
      return by === 'clock' ? 'clock' : 'handover';
    }
  }
  const low = rawCause.toLowerCase();
  if (low === 'shown-held' || low === 'held' || low.includes('picture came') || low.includes('shown late')) return 'shown-held';
  if (low === 'shown-lost' || low === 'lost' || low.includes('never reached') || low.includes('never shown')) return 'shown-lost';
  if (low === 'screen' || low.includes('old picture stayed') || low.includes('left out on its way')) return 'screen';
  if (low === 'clock' || low.includes('frame clock')) return 'clock';
  if (low === 'handover' || low.includes('handed over')) return 'handover';
  return rawCause || 'skip';
}

/** Summarize an array of skip reports grouped by `(sig, print, chart, deviceClass)` sorted by total skips desc. */
export function summarizeSkipReports(reports) {
  const list = Array.isArray(reports) ? reports : [];
  const groups = new Map();
  let totalSkips = 0;
  for (const r of list) {
    if (!r || !(r.skips > 0)) continue;
    totalSkips += r.skips;
    const sig = r.sig || '?';
    const print = r.print || '?';
    const chart = r.chart || '?';
    const dev = (r.device && r.device.deviceClass) || r.deviceClass || 'unknown';
    const key = `${sig}|${print}|${chart}|${dev}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        key,
        sig,
        print,
        chart,
        deviceClass: dev,
        skips: 0,
        episodes: 0,
        maxHandoverMs: 0,
        actions: {},
        causes: {},
        lastTs: 0,
      };
      groups.set(key, g);
    }
    g.skips += r.skips;
    g.episodes++;
    const hm = Number(r.handoverMaxMs ?? r.maxHandoverMs ?? 0);
    if (Number.isFinite(hm) && hm > g.maxHandoverMs) g.maxHandoverMs = hm;
    if (Number.isFinite(r.ts) && r.ts > g.lastTs) g.lastTs = r.ts;
    if (Array.isArray(r.actions)) {
      for (const a of r.actions) g.actions[a] = (g.actions[a] || 0) + 1;
    }
    if (r.causes && typeof r.causes === 'object') {
      for (const [k, v] of Object.entries(r.causes)) {
        g.causes[k] = (g.causes[k] || 0) + (Number(v) || 0);
      }
    }
  }
  const byView = [...groups.values()].sort((a, b) => b.skips - a.skips || b.episodes - a.episodes);
  return {
    totalSkips,
    episodes: list.length,
    byView,
  };
}

function shortGpuLabel(gpu) {
  const raw = String(gpu || '').trim();
  if (!raw) return '';
  const angleM = /^ANGLE\s*\([^,]+,\s*(?:ANGLE\s+Metal\s+Renderer:\s*)?([^,)]+)/i.exec(raw);
  const clean = angleM ? angleM[1].trim() : raw;
  return clean.replace(/^Apple\s+/i, '').slice(0, 36);
}

function collectDeviceInfo(deps = {}, uaHints = null) {
  const nav = deps.navigator !== undefined ? deps.navigator : (typeof navigator !== 'undefined' ? navigator : null);
  const win = typeof window !== 'undefined' ? window : null;
  const scr = typeof screen !== 'undefined' ? screen : null;
  const ua = nav && typeof nav.userAgent === 'string' ? nav.userAgent : '';
  const touch = !!(win && typeof win.matchMedia === 'function' && win.matchMedia('(pointer: coarse)').matches);
  const w = win ? Math.round(win.innerWidth || 0) : 0;
  const h = win ? Math.round(win.innerHeight || 0) : 0;
  const dpr = win && Number.isFinite(win.devicePixelRatio) ? +win.devicePixelRatio.toFixed(2) : 1;
  const minSide = scr ? Math.min(scr.width || 0, scr.height || 0) : Math.min(w, h);
  const parsed = parseUserAgentInfo(ua, nav, uaHints);
  let formFactor = parsed.formFactor;
  if (touch && formFactor === 'desktop') {
    formFactor = minSide > 0 && minSide < 600 ? 'phone' : 'tablet';
  }
  let deviceClass = formFactor;
  if (typeof deps.getDeviceClass === 'function') {
    deviceClass = deps.getDeviceClass() || deviceClass;
  }
  let gpu = '';
  if (typeof deps.getGpuRenderer === 'function') {
    try { gpu = deps.getGpuRenderer() || ''; } catch { gpu = ''; }
  }
  const gpuShort = shortGpuLabel(gpu);
  const autoName = [parsed.model || parsed.os, parsed.browser, gpuShort].filter(Boolean).join(' · ').slice(0, 96);
  return {
    deviceClass,
    formFactor,
    os: parsed.os,
    browser: parsed.browser,
    model: parsed.model,
    autoName,
    ua: ua.slice(0, 220),
    dpr,
    vp: `${w}x${h}`,
    touch,
    gpu: String(gpu).slice(0, 120),
  };
}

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
 *  - `storage?`: Storage implementation (defaults to `globalThis.localStorage`)
 *  - `send?`: custom sender `(endpoint, jsonString, entry) => void` (defaults to `sendBeacon` / `fetch`)
 *  - `now?`: epoch ms clock (defaults to `Date.now`)
 *  - `perfNow?`: monotonic ms clock (defaults to `performance.now`)
 *  - `search?`, `hash?`, `hostname?`, `protocol?`, `origin?`, `webdriver?`, `navigator?`: overrides for tests
 *  - `flushDelayMs?`: debounce after skip burst (default `4000`)
 *  - `idleFlushDelayMs?`: idle flush after motion ends (default `2500`)
 *  - `maxEpisodeMs?`: periodic flush interval for long smooth motion (default `20000`)
 */
export function createSkipLogger(deps = {}) {
  const storage = deps.storage !== undefined
    ? deps.storage
    : (typeof localStorage !== 'undefined' ? localStorage : null);
  const now = typeof deps.now === 'function' ? deps.now : () => Date.now();
  const perfNow = typeof deps.perfNow === 'function'
    ? deps.perfNow
    : () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : now());
  const flushDelayMs = Number.isFinite(deps.flushDelayMs) ? deps.flushDelayMs : 4000;
  const idleFlushDelayMs = Number.isFinite(deps.idleFlushDelayMs) ? deps.idleFlushDelayMs : 2500;
  const persistIdleMs = Number.isFinite(deps.persistIdleMs) ? deps.persistIdleMs : PERSIST_IDLE_MS;
  const maxEpisodeMs = Number.isFinite(deps.maxEpisodeMs) ? deps.maxEpisodeMs : 20000;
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
  let episodeStartMs = now();
  let episodeStartPerfMs = perfNow();
  let episodeStartHash = safeGetAddressHash();
  let currentView = null;
  let flushTimer = null;
  let idleTimer = null;
  let periodicTimer = null;
  let persistTimer = null;
  let persistDirty = false;
  let lastActivityAt = now();
  let cachedDevice = null;
  let uaHints = null;
  const recentActions = []; // [{ tag, at }]
  const episodeTrace = [];  // up to MAX_TRACE_STEPS
  const cleanupFns = [];

  let wheelBatch = null;
  let wheelBatchTimer = null;
  let slideBatch = null;
  let slideBatchTimer = null;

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
        return typeof h === 'string' ? h.slice(0, 240) : '';
      } catch { /* ignore */ }
    }
    if (loc && typeof loc.hash === 'string') return loc.hash.slice(0, 240);
    return '';
  }

  function getDevice() {
    if (!cachedDevice) cachedDevice = collectDeviceInfo(deps, uaHints);
    else if (typeof deps.getGpuRenderer === 'function' && !cachedDevice.gpu) {
      try {
        const gpu = String(deps.getGpuRenderer() || '').slice(0, 120);
        if (gpu) {
          cachedDevice.gpu = gpu;
          const gpuShort = shortGpuLabel(gpu);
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
      const v = deps.getView() || {};
      return {
        sig: typeof v.sig === 'string' ? v.sig : '',
        kind: v.kind || '',
        print: v.print || '',
        chart: v.chart || '',
        mode: v.mode || '',
        jetsLook: v.jetsLook || '',
        zoom: Number.isFinite(v.zoom) ? +v.zoom.toFixed(2) : 1,
        tier: Number.isFinite(v.tier) ? v.tier : 0,
        toy: !!v.toy,
        decomposing: !!v.decomposing,
        playing: !!v.playing,
        url: typeof v.url === 'string' ? v.url.slice(0, 240) : '',
      };
    } catch {
      return empty;
    }
  }

  function pushTrace(step) {
    if (!step || episodeTrace.length >= MAX_TRACE_STEPS) return;
    episodeTrace.push(step);
  }

  function flushWheelBatch() {
    if (wheelBatchTimer !== null) { clearTimeout(wheelBatchTimer); wheelBatchTimer = null; }
    if (!wheelBatch) return;
    const b = wheelBatch;
    wheelBatch = null;
    if (b.dx === 0 && b.dy === 0) return;
    const step = {
      op: b.op,
      t: Math.max(0, Math.round(b.t0 - episodeStartMs)),
      dt: Math.max(0, Math.round(b.lastAt - b.t0)),
      dx: Math.round(b.dx),
      dy: Math.round(b.dy),
      x: round3(b.x),
      y: round3(b.y),
    };
    if (b.target && b.target !== 'pattern') step.target = b.target;
    pushTrace(step);
  }

  function flushSlideBatch() {
    if (slideBatchTimer !== null) { clearTimeout(slideBatchTimer); slideBatchTimer = null; }
    if (!slideBatch) return;
    const b = slideBatch;
    slideBatch = null;
    pushTrace({
      op: 'slide',
      t: Math.max(0, Math.round(b.t0 - episodeStartMs)),
      dt: Math.max(0, Math.round(b.lastAt - b.t0)),
      cutId: b.cutId,
      param: b.param,
      from: round3(b.from),
      to: round3(b.to),
    });
  }

  function compactReportForStorage(entry) {
    if (!entry || typeof entry !== 'object') return entry;
    return {
      ts: entry.ts,
      durationMs: entry.durationMs,
      reason: entry.reason,
      sig: entry.sig,
      kind: entry.kind,
      print: entry.print,
      chart: entry.chart,
      mode: entry.mode,
      jetsLook: entry.jetsLook,
      zoom: entry.zoom,
      tier: entry.tier,
      frames: entry.frames,
      skips: entry.skips,
      totalSkips: entry.totalSkips,
      by: entry.by,
      fps: entry.fps,
      hz: entry.hz,
      slowFrames: entry.slowFrames,
      handoverUsualMs: entry.handoverUsualMs,
      handoverMaxMs: entry.handoverMaxMs,
      maxHandoverMs: entry.maxHandoverMs,
      frameWorkUsualMs: entry.frameWorkUsualMs,
      frameWorkMaxMs: entry.frameWorkMaxMs,
      primaryAction: entry.primaryAction,
      actions: Array.isArray(entry.actions) ? entry.actions.slice(0, 6) : [],
      causes: entry.causes || {},
      slowNotes: Array.isArray(entry.slowNotes) ? entry.slowNotes.slice(0, 3) : [],
      device: entry.device ? { deviceClass: entry.device.deviceClass || 'unknown' } : { deviceClass: 'unknown' },
    };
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

  function sendToCollector(entry) {
    if (!endpoint || paused) return;
    const body = JSON.stringify(entry);
    if (typeof deps.send === 'function') {
      try { deps.send(endpoint, body, entry); } catch { /* ignore */ }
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
    if (!raw || typeof raw !== 'object') return [];
    const list = [];
    if (Array.isArray(raw)) {
      for (const item of raw) {
        if (!item || !item.name) continue;
        const meanMs = round2(item.meanMs ?? item.mean ?? 0);
        const p95Ms = round2(item.p95Ms ?? item.p95 ?? 0);
        const maxMs = round2(item.maxMs ?? item.max ?? 0);
        if (Math.max(meanMs, p95Ms, maxMs) >= 0.3) {
          list.push({ name: String(item.name).slice(0, 48), meanMs, p95Ms, maxMs });
        }
      }
    } else {
      for (const [name, st] of Object.entries(raw)) {
        if (!st || typeof st !== 'object') continue;
        const meanMs = round2(st.mean ?? st.meanMs ?? 0);
        const p95Ms = round2(st.p95 ?? st.p95Ms ?? 0);
        const maxMs = round2(st.max ?? st.maxMs ?? 0);
        if (Math.max(meanMs, p95Ms, maxMs) >= 0.3) {
          list.push({ name: String(name).slice(0, 48), meanMs, p95Ms, maxMs });
        }
      }
    }
    list.sort((a, b) => (b.p95Ms - a.p95Ms) || (b.maxMs - a.maxMs) || (b.meanMs - a.meanMs));
    return list.slice(0, MAX_TOP_STAGES);
  }

  function syncCursors(st) {
    if (!st) return;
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

  function resetEpisodeWindow(nextHash = '') {
    episodeStartMs = now();
    episodeStartPerfMs = perfNow();
    episodeStartHash = nextHash || safeGetAddressHash();
    episodeTrace.length = 0;
    recentActions.length = 0;
  }

  function clearTimers() {
    if (flushTimer !== null) { clearTimeout(flushTimer); flushTimer = null; }
    if (idleTimer !== null) { clearTimeout(idleTimer); idleTimer = null; }
  }

  function armPeriodic() {
    if (periodicTimer !== null || maxEpisodeMs <= 0 || deps.attachLifecycle === false) return;
    periodicTimer = setTimeout(() => {
      periodicTimer = null;
      if (typeof deps.getSync !== 'function') return;
      const st = deps.getSync();
      if (!st) return;
      const frames = Number(st.frames) || 0;
      const skips = Number(st.skips) || 0;
      const deltaFrames = frames < lastReportedFrames ? frames : frames - lastReportedFrames;
      const deltaSkips = skips < lastReportedSkips ? skips : skips - lastReportedSkips;
      const elapsed = now() - episodeStartMs;
      if ((deltaFrames >= 60 && elapsed >= maxEpisodeMs * 0.85) || deltaSkips > 0) {
        flush('periodic');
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
    }

    const deltaSkips = Math.max(0, totalSkips - lastReportedSkips);
    const deltaFrames = Math.max(0, totalFrames - lastReportedFrames);
    const tNow = now();
    const view = viewOverride || currentView || snapshotView();
    const actions = activeActionsList(tNow, view);
    const hasActionsOrTrace = actions.length > 0 || episodeTrace.length > 0;

    if (deltaSkips <= 0 && deltaFrames < 10 && !hasActionsOrTrace) {
      return null;
    }

    const newEvents = sliceNewEvents(st.events);
    const newSlowFrames = sliceNewSlowFrames(st.slowFrames);
    const by = st.by || '';

    const causes = {};
    let maxHandoverMs = 0;
    let maxShownLateMs = 0;
    const slowNotes = [];
    const slowNotesSet = new Set();
    const addSlowNote = (raw) => {
      const s = String(raw || '').trim().slice(0, 96);
      if (!s || slowNotesSet.has(s) || slowNotes.length >= MAX_SLOW_NOTES) return;
      slowNotesSet.add(s);
      slowNotes.push(s);
    };

    const skipEvents = [];
    for (let i = 0; i < newEvents.length; i++) {
      const ev = newEvents[i];
      if (!ev) continue;
      const causeKey = normalizeCause(ev, by);
      causes[causeKey] = (causes[causeKey] || 0) + (Number(ev.n) || 1);
      const hm = Number(ev.handedMs ?? ev.handoverMs ?? ev.lateMs ?? ev.ms ?? 0);
      if (Number.isFinite(hm) && hm > maxHandoverMs) maxHandoverMs = hm;
      const sm = Number(ev.shownMs ?? 0);
      if (Number.isFinite(sm) && sm > maxShownLateMs) maxShownLateMs = sm;
      if (ev.cause) {
        const semi = String(ev.cause).indexOf('; ');
        if (semi >= 0) addSlowNote(String(ev.cause).slice(semi + 2));
      }
      if (skipEvents.length < MAX_SKIP_EVENTS) {
        const evAt = Number(ev.at);
        let tRelMs = 0;
        if (Number.isFinite(evAt) && evAt > 0) {
          tRelMs = evAt > 1e12
            ? Math.max(0, Math.round(evAt - episodeStartMs))
            : Math.max(0, Math.round(evAt - episodeStartPerfMs));
        }
        skipEvents.push({
          tRelMs,
          kinds: Array.isArray(ev.kinds) ? ev.kinds.slice(0, 4) : [causeKey],
          handedMs: round2(hm),
          shownMs: round2(sm),
          clockMs: round2(Number(ev.clockMs) || 0),
          refreshes: Number(ev.refreshes) || 1,
          cause: ev.cause ? String(ev.cause).slice(0, 140) : causeKey,
        });
      }
    }

    for (let i = 0; i < newSlowFrames.length; i++) {
      const sf = newSlowFrames[i];
      if (sf && sf.what) addSlowNote(sf.what);
    }

    const handoverUsualMs = typeof st.handoverMs === 'object' && st.handoverMs !== null
      ? round2(st.handoverMs.usual ?? 0)
      : 0;
    const stHandoverWorst = typeof st.handoverMs === 'object' && st.handoverMs !== null
      ? Number(st.handoverMs.worst ?? st.handoverMs.usual ?? 0)
      : Number(st.handoverMs ?? 0);
    if (Number.isFinite(stHandoverWorst) && stHandoverWorst > maxHandoverMs) {
      maxHandoverMs = stHandoverWorst;
    }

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

    const traceOut = episodeTrace.slice(0, MAX_TRACE_STEPS);
    const startHash = episodeStartHash || view.url || safeGetAddressHash();
    const currentHash = safeGetAddressHash() || view.url || startHash;
    const roundedHandoverMax = round2(maxHandoverMs);

    const entry = {
      ts: tNow,
      durationMs: Math.max(0, Math.round(tNow - episodeStartMs)),
      sessionId,
      deviceId,
      deviceName,
      host,
      origin,
      app,
      reason,
      sig: view.sig,
      kind: view.kind,
      print: view.print,
      chart: view.chart,
      mode: view.mode,
      jetsLook: view.jetsLook,
      zoom: view.zoom,
      tier: view.tier,
      toy: view.toy,
      decomposing: view.decomposing,
      playing: view.playing,
      startUrlHash: startHash,
      url: currentHash,
      frames: deltaFrames,
      skips: deltaSkips,
      totalSkips,
      by,
      fps: Number.isFinite(fpsRaw) ? +fpsRaw.toFixed(1) : 0,
      hz: Math.round(hzRaw),
      slowFrames: slowFramesCount,
      handoverUsualMs,
      handoverMaxMs: roundedHandoverMax,
      maxHandoverMs: roundedHandoverMax,
      frameWorkUsualMs: round2(st.usualMs ?? 0),
      frameWorkMaxMs: round2(st.worstMs ?? 0),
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
      device: getDevice(),
    };

    reports.push(entry);
    if (reports.length > maxEntries) reports.splice(0, reports.length - maxEntries);
    if (reason === 'hidden' || reason === 'pagehide') persistNow();
    else schedulePersist();
    sendToCollector(entry);
    resetEpisodeWindow(currentHash);
    return entry;
  }

  function scheduleFlush() {
    if (flushTimer !== null || flushDelayMs <= 0) return;
    flushTimer = setTimeout(() => {
      flushTimer = null;
      flush('burst');
    }, flushDelayMs);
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
    const last = recentActions[recentActions.length - 1];
    if (last && last.tag === tag && tNow - last.at < 350) {
      last.at = tNow;
    } else {
      recentActions.push({ tag, at: tNow });
      if (recentActions.length > MAX_ACTIONS_PER_EPISODE) recentActions.shift();
    }
    armPeriodic();
  }

  function onSkipsChanged() {
    if (!currentView) currentView = snapshotView();
    noteActivity();
    scheduleFlush();
    armPeriodic();
  }

  function onMotionEnd() {
    if (!currentView) currentView = snapshotView();
    scheduleIdleFlush();
  }

  function onViewChange(reason = 'view') {
    const next = snapshotView();
    const changed = currentView && (
      currentView.sig !== next.sig ||
      currentView.print !== next.print ||
      currentView.chart !== next.chart ||
      currentView.mode !== next.mode ||
      currentView.jetsLook !== next.jetsLook
    );
    if (changed) {
      const tNow = now();
      const elapsed = Math.max(0, tNow - episodeStartMs);
      const st = typeof deps.getSync === 'function' ? deps.getSync() : null;
      const totalSkips = st ? (Number(st.skips) || 0) : 0;
      const totalFrames = st ? (Number(st.frames) || 0) : 0;
      const deltaSkips = Math.max(0, totalSkips - lastReportedSkips);
      const deltaFrames = Math.max(0, totalFrames - lastReportedFrames);
      const hasActionsOrTrace = recentActions.length > 0 || episodeTrace.length > 0 || currentView.playing;
      if (deltaSkips > 0 || deltaFrames >= 10 || (elapsed >= 1500 && hasActionsOrTrace)) {
        flush(reason, currentView);
      } else {
        clearTimers();
        syncCursors(st);
      }
      resetEpisodeWindow(safeGetAddressHash() || next.url || '');
    } else if (!currentView) {
      resetEpisodeWindow(safeGetAddressHash() || next.url || '');
    }
    currentView = next;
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
        activePointers.set(ev.pointerId, {
          op,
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
          rect,
          ptr: ev.pointerType || 'mouse',
        });
        recordAction(op);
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
        const dt = Math.max(0, Math.round(tNow - p.t0));
        const tailDt = Math.max(16, p.lastT - p.tailT);
        const tailDist = Math.hypot(p.x1 - p.tailX, p.y1 - p.tailY);
        const flick = tailDist > 0.025 && (tailDist / (tailDt / 1000)) > 0.35;
        pushTrace({
          op: p.op,
          t: Math.max(0, Math.round(p.t0 - episodeStartMs)),
          dt,
          x0: round3(p.x0),
          y0: round3(p.y0),
          x1: round3(p.x1),
          y1: round3(p.y1),
          flick,
          ptr: p.ptr,
        });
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
          wheelBatch = {
            op,
            target: targetKind,
            t0: tNow,
            lastAt: tNow,
            dx: 0,
            dy: 0,
            x: clamp01((ev.clientX - rect.left) / w),
            y: clamp01((ev.clientY - rect.top) / h),
          };
        }
        wheelBatch.dx += Number(ev.deltaX) || 0;
        wheelBatch.dy += Number(ev.deltaY) || 0;
        wheelBatch.lastAt = tNow;
        if (wheelBatchTimer !== null) clearTimeout(wheelBatchTimer);
        wheelBatchTimer = setTimeout(() => { flushWheelBatch(); }, 260);
        recordAction(op);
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
    persistNow();
  }

  const onVisibility = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      const flushed = flush('hidden');
      if (!flushed && persistDirty) persistNow();
    }
  };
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

  function close() {
    clearTimers();
    clearPersistTimer();
    if (periodicTimer !== null) { clearTimeout(periodicTimer); periodicTimer = null; }
    if (wheelBatchTimer !== null) { clearTimeout(wheelBatchTimer); wheelBatchTimer = null; }
    if (slideBatchTimer !== null) { clearTimeout(slideBatchTimer); slideBatchTimer = null; }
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
    onSkipsChanged,
    onMotionEnd,
    onViewChange,
    onSyncReset,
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
    summary: () => summarizeSkipReports(reports),
    close,
    api: () => ({
      list: () => reports.slice(),
      summary: () => summarizeSkipReports(reports),
      flush: (reason = 'manual') => flush(reason),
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
    }),
  };
}
