// skip-log.js — zero-UI skip telemetry recorder for Fenchel-Nielsen (Hi-Q 2026-12-05 16:05).
// Records non-zero skip episodes (count, orbifold/print/chart/zoom/tier, recent user actions,
// cause breakdown, handover max, and device/GPU info) into a localStorage ring buffer and
// optionally beacons them to a collector endpoint configured via `?skiplog=<url>` (or `setEndpoint`).
// Zero-overhead fast path when no skips occur.

export const SKIP_LOG_STORAGE_KEY = 'fn.skipLog.v1';
export const SKIP_LOG_ENDPOINT_KEY = 'fn.skipLog.endpoint';
export const SKIP_LOG_MAX_ENTRIES = 200;

const ACTION_WINDOW_MS = 12_000;
const MAX_ACTIONS_PER_EPISODE = 16;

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

/** Parse `?skiplog=...` or `#...&skiplog=...` from a URL search/hash pair. Returns `null` if absent, `''` if `off`. */
export function parseSkipLogParam(search = '', hash = '') {
  const fromQuery = (raw) => {
    if (!raw || typeof raw !== 'string') return null;
    const clean = raw.replace(/^[?#]/, '');
    if (!clean) return null;
    for (const part of clean.split('&')) {
      const eq = part.indexOf('=');
      if (eq <= 0) continue;
      const k = decodeURIComponent(part.slice(0, eq));
      if (k !== 'skiplog') continue;
      const v = decodeURIComponent(part.slice(eq + 1)).trim();
      if (!v || v === 'off' || v === '0' || v === 'false' || v === 'none') return '';
      return v;
    }
    return null;
  };
  const q = fromQuery(search);
  if (q !== null) return q;
  return fromQuery(hash);
}

/** Validate a collector endpoint URL (http/https or same-origin relative path). */
export function normalizeEndpoint(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'off' || trimmed === '0' || trimmed === 'false') return '';
  if (trimmed.startsWith('/')) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return '';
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
    if (Number.isFinite(r.maxHandoverMs) && r.maxHandoverMs > g.maxHandoverMs) {
      g.maxHandoverMs = r.maxHandoverMs;
    }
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

function collectDeviceInfo(deps = {}) {
  const nav = typeof navigator !== 'undefined' ? navigator : null;
  const win = typeof window !== 'undefined' ? window : null;
  const scr = typeof screen !== 'undefined' ? screen : null;
  const ua = nav && typeof nav.userAgent === 'string' ? nav.userAgent : '';
  const touch = !!(win && typeof win.matchMedia === 'function' && win.matchMedia('(pointer: coarse)').matches);
  const w = win ? Math.round(win.innerWidth || 0) : 0;
  const h = win ? Math.round(win.innerHeight || 0) : 0;
  const dpr = win && Number.isFinite(win.devicePixelRatio) ? +win.devicePixelRatio.toFixed(2) : 1;
  const minSide = scr ? Math.min(scr.width || 0, scr.height || 0) : Math.min(w, h);
  let deviceClass = 'desktop';
  if (typeof deps.getDeviceClass === 'function') {
    deviceClass = deps.getDeviceClass() || deviceClass;
  } else if (touch) {
    deviceClass = minSide > 0 && minSide < 600 ? 'phone' : 'tablet';
  }
  let gpu = '';
  if (typeof deps.getGpuRenderer === 'function') {
    try { gpu = deps.getGpuRenderer() || ''; } catch { gpu = ''; }
  }
  return {
    deviceClass,
    ua: ua.slice(0, 220),
    dpr,
    vp: `${w}x${h}`,
    touch,
    gpu: String(gpu).slice(0, 120),
  };
}

/**
 * Create a lightweight skip telemetry recorder bound to `syncMon` and page view state.
 *
 * `deps`:
 *  - `getSync()`: returns sync stats `{ skips, fps, clockHz, by, maxHandoverMs, slowFrames, events }`
 *  - `getView()`: returns `{ sig, kind, print, chart, zoom, tier, playing, url }`
 *  - `getDeviceClass?()`: optional device tier/class string
 *  - `getGpuRenderer?()`: optional WebGL GPU renderer string
 *  - `storage?`: Storage implementation (defaults to `globalThis.localStorage`)
 *  - `send?`: custom sender `(endpoint, jsonString) => void` (defaults to `sendBeacon` / `fetch`)
 *  - `now?`: timestamp ms clock (defaults to `Date.now`)
 *  - `search?`, `hash?`: URL query/hash for initial `?skiplog=` discovery
 *  - `flushDelayMs?`: debounce after skip burst (default `4000`)
 */
export function createSkipLogger(deps = {}) {
  const storage = deps.storage !== undefined
    ? deps.storage
    : (typeof localStorage !== 'undefined' ? localStorage : null);
  const now = typeof deps.now === 'function' ? deps.now : () => Date.now();
  const flushDelayMs = Number.isFinite(deps.flushDelayMs) ? deps.flushDelayMs : 4000;
  const maxEntries = Number.isFinite(deps.maxEntries) ? deps.maxEntries : SKIP_LOG_MAX_ENTRIES;

  let endpoint = normalizeEndpoint(safeStorageGet(storage, SKIP_LOG_ENDPOINT_KEY) || '');
  const searchStr = deps.search !== undefined ? deps.search : (typeof location !== 'undefined' ? location.search : '');
  const hashStr = deps.hash !== undefined ? deps.hash : (typeof location !== 'undefined' ? location.hash : '');
  const paramEp = parseSkipLogParam(searchStr, hashStr);
  if (paramEp !== null) {
    endpoint = normalizeEndpoint(paramEp);
    safeStorageSet(storage, SKIP_LOG_ENDPOINT_KEY, endpoint || null);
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

  let lastReportedSkips = 0;
  let lastReportedEventIdx = 0;
  let viewStartMs = now();
  let currentView = null;
  let flushTimer = null;
  let cachedDevice = null;
  const recentActions = []; // [{ tag, at }]

  function getDevice() {
    if (!cachedDevice) cachedDevice = collectDeviceInfo(deps);
    else if (typeof deps.getGpuRenderer === 'function' && !cachedDevice.gpu) {
      try { cachedDevice.gpu = String(deps.getGpuRenderer() || '').slice(0, 120); } catch { /* ignore */ }
    }
    return cachedDevice;
  }

  function snapshotView() {
    if (typeof deps.getView !== 'function') return { sig: '', kind: '', print: '', chart: '', zoom: 1, tier: 0, playing: false, url: '' };
    try {
      const v = deps.getView() || {};
      return {
        sig: v.sig || '',
        kind: v.kind || '',
        print: v.print || '',
        chart: v.chart || '',
        zoom: Number.isFinite(v.zoom) ? +v.zoom.toFixed(2) : 1,
        tier: Number.isFinite(v.tier) ? v.tier : 0,
        playing: !!v.playing,
        url: typeof v.url === 'string' ? v.url.slice(0, 240) : '',
      };
    } catch {
      return { sig: '', kind: '', print: '', chart: '', zoom: 1, tier: 0, playing: false, url: '' };
    }
  }

  function persist() {
    safeStorageSet(storage, SKIP_LOG_STORAGE_KEY, JSON.stringify(reports));
  }

  function sendToCollector(entry) {
    if (!endpoint) return;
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
    if (view && view.playing && !seen.has('play')) out.push('play');
    return out;
  }

  function flush(reason = 'auto', viewOverride = null) {
    if (flushTimer !== null) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    if (typeof deps.getSync !== 'function') return null;
    const st = deps.getSync();
    if (!st) return null;
    const total = Number(st.skips) || 0;
    if (total < lastReportedSkips) {
      lastReportedSkips = 0;
      lastReportedEventIdx = 0;
    }
    const delta = total - lastReportedSkips;
    if (delta <= 0) return null;

    const tNow = now();
    const view = viewOverride || currentView || snapshotView();
    const events = Array.isArray(st.events) ? st.events : [];
    const causes = {};
    let maxHandoverMs = 0;
    const startIdx = lastReportedEventIdx <= events.length ? lastReportedEventIdx : 0;
    for (let i = startIdx; i < events.length; i++) {
      const ev = events[i];
      if (!ev) continue;
      const cause = ev.cause || ev.why || ev.kind || 'skip';
      causes[cause] = (causes[cause] || 0) + (Number(ev.n) || 1);
      const hm = Number(ev.handedMs ?? ev.handoverMs ?? ev.lateMs ?? ev.ms ?? 0);
      if (Number.isFinite(hm) && hm > maxHandoverMs) maxHandoverMs = hm;
    }
    const stHandover = typeof st.handoverMs === 'object' && st.handoverMs !== null
      ? Number(st.handoverMs.worst ?? st.handoverMs.usual ?? 0)
      : Number(st.handoverMs ?? 0);
    if (Number.isFinite(stHandover) && stHandover > maxHandoverMs) {
      maxHandoverMs = stHandover;
    }

    lastReportedSkips = total;
    lastReportedEventIdx = events.length;

    const entry = {
      ts: tNow,
      reason,
      sig: view.sig,
      kind: view.kind,
      print: view.print,
      chart: view.chart,
      zoom: view.zoom,
      tier: view.tier,
      url: view.url,
      durationMs: Math.max(0, Math.round(tNow - viewStartMs)),
      skips: delta,
      totalSkips: total,
      by: st.by || '',
      fps: Number.isFinite(st.fps) ? +st.fps.toFixed(1) : 0,
      hz: Number.isFinite(st.clockHz) ? Math.round(st.clockHz) : 0,
      slowFrames: Array.isArray(st.slowFrames) ? st.slowFrames.length : (Number(st.slowFrames) || 0),
      maxHandoverMs: +maxHandoverMs.toFixed(2),
      causes,
      actions: activeActionsList(tNow, view),
      device: getDevice(),
    };

    reports.push(entry);
    if (reports.length > maxEntries) reports.splice(0, reports.length - maxEntries);
    persist();
    sendToCollector(entry);
    return entry;
  }

  function scheduleFlush() {
    if (flushTimer !== null || flushDelayMs <= 0) return;
    flushTimer = setTimeout(() => {
      flushTimer = null;
      flush('burst');
    }, flushDelayMs);
  }

  function recordAction(tag) {
    if (!tag || typeof tag !== 'string') return;
    const tNow = now();
    const last = recentActions[recentActions.length - 1];
    if (last && last.tag === tag && tNow - last.at < 350) {
      last.at = tNow;
      return;
    }
    recentActions.push({ tag, at: tNow });
    if (recentActions.length > MAX_ACTIONS_PER_EPISODE) recentActions.shift();
  }

  function onSkipsChanged() {
    if (!currentView) currentView = snapshotView();
    scheduleFlush();
  }

  function onViewChange(reason = 'view') {
    const next = snapshotView();
    if (currentView && (currentView.sig !== next.sig || currentView.print !== next.print || currentView.chart !== next.chart)) {
      flush(reason, currentView);
      viewStartMs = now();
    } else if (!currentView) {
      viewStartMs = now();
    }
    currentView = next;
  }

  function onSyncReset() {
    flush('reset');
    lastReportedSkips = 0;
    lastReportedEventIdx = 0;
    viewStartMs = now();
  }

  function setEndpoint(url) {
    endpoint = normalizeEndpoint(url || '');
    safeStorageSet(storage, SKIP_LOG_ENDPOINT_KEY, endpoint || null);
    return endpoint;
  }

  function clear() {
    reports = [];
    persist();
  }

  const onVisibility = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') flush('hidden');
  };
  const onPageHide = () => flush('pagehide');

  if (deps.attachLifecycle !== false && typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', onVisibility);
  }
  if (deps.attachLifecycle !== false && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('pagehide', onPageHide);
  }

  function close() {
    if (flushTimer !== null) { clearTimeout(flushTimer); flushTimer = null; }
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
    onViewChange,
    onSyncReset,
    flush,
    clear,
    setEndpoint,
    getEndpoint: () => endpoint,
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
      recordAction,
    }),
  };
}
