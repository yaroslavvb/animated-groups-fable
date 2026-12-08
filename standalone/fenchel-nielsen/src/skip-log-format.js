// skip-log-format.js — Pure storage, URL/host, UA/GPU, cause, swipe, and episode
// formatting & normalization helpers for skip-log.js.

export const DEFAULT_TELEMETRY_ENDPOINT = 'https://fn-telemetry.mathornament.workers.dev/api/ingest';
export const DEFAULT_DASHBOARD_URL = 'https://fn-telemetry.mathornament.workers.dev/';
export const SKIP_LOG_STORAGE_KEY = 'fn.skipLog.v1';
export const SKIP_LOG_ENDPOINT_KEY = 'fn.skipLog.endpoint';
export const SKIP_LOG_DISABLED_KEY = 'fn.skipLog.disabled';
export const SKIP_LOG_DEVICE_ID_KEY = 'fn.skipLog.deviceId';
export const SKIP_LOG_DEVICE_NAME_KEY = 'fn.skipLog.deviceName';
export const SKIP_LOG_MAX_ENTRIES = 40;

export const MAX_ACTIONS_PER_EPISODE = 16;
export const MAX_TRACE_STEPS = 48;
export const MAX_SWIPES_PER_EPISODE = 24;
export const MAX_SKIP_EVENTS = 12;
export const MAX_POP_EVENTS = 16;
export const MAX_NEAR_MISS_POPS = 8;
export const MAX_TIER_EVENTS = 24;
export const MAX_ANOMALIES = 16;
export const MAX_SLOW_NOTES = 4;
export const MAX_TOP_STAGES = 6;
export const CADENCE_JERK_KINDS = new Set([
  'drag-cadence-jerk',
  'wheel-cadence-jerk',
  'motion-cadence-jerk',
]);
export const GRADE_RANK = { sharp: 0, soft: 1, blurry: 2 };
export const GHOST_RANK = { none: 0, mild: 1, moderate: 2, severe: 3 };
export const AUTO_HOST_RE = /^(yaroslavvb\.github\.io|(?:[a-z0-9-]+\.)?spacesheep\.(?:dev|app))$/i;

export function safeStorageGet(storage, key) {
  try {
    return storage ? storage.getItem(key) : null;
  } catch {
    return null;
  }
}

export function safeStorageSet(storage, key, val) {
  try {
    if (!storage) return false;
    if (val === null || val === undefined) storage.removeItem(key);
    else storage.setItem(key, String(val));
    return true;
  } catch {
    return false;
  }
}

export function readParam(name, search = '', hash = '') {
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

export function classifyHost(hostname = '', protocol = '') {
  const h = String(hostname || '').trim().toLowerCase();
  const p = String(protocol || '').trim().toLowerCase();
  if (h === 'yaroslavvb.github.io' || h.endsWith('.github.io')) return 'github-pages';
  if (h === 'spacesheep.dev' || h === 'spacesheep.app' || h.endsWith('.spacesheep.dev') || h.endsWith('.spacesheep.app')) return 'spacesheep';
  if (!h || p === 'file:' || h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1') return 'local';
  return h.slice(0, 80);
}

export function randomToken() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID().replace(/-/g, '').slice(0, 16);
    }
  } catch { /* fallback below */ }
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

export function clamp01(v) {
  return v < 0 ? 0 : (v > 1 ? 1 : v);
}

export function round1(v) {
  return Number.isFinite(v) ? +v.toFixed(1) : 0;
}

export function round2(v) {
  return Number.isFinite(v) ? +v.toFixed(2) : 0;
}

export function round3(v) {
  return Number.isFinite(v) ? +v.toFixed(3) : 0;
}

export function parseUserAgentInfo(ua = '', nav = null, hints = null) {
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

export function normalizeCause(ev, by = '') {
  if (!ev || typeof ev !== 'object') return 'skip';
  const kinds = Array.isArray(ev.kinds) ? ev.kinds : null;
  const rawCause = String(ev.cause || ev.why || ev.kind || '').trim();
  if (kinds && kinds.length > 0) {
    if (kinds.includes('lost')) return 'shown-lost';
    if (kinds.includes('held')) return 'shown-held';
    if (kinds.includes('screen')) return 'screen';
    if (kinds.includes('gpu')) return 'gpu';
    if (kinds.includes('late')) {
      if ((Number(ev.handedMs) > 0) || /handed over/i.test(rawCause)) return 'handover';
      if ((Number(ev.clockMs) > 0) || /clock/i.test(rawCause)) return 'clock';
      return by === 'clock' ? 'clock' : 'handover';
    }
  }
  const low = rawCause.toLowerCase();
  if (low === 'gpu' || /^gpu\b/.test(low)) return 'gpu';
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
  let totalDragCadenceJerks = 0;
  const anomalyKinds = {};
  const skipBreakdown = {
    cpuJs: 0,
    shaderCompile: 0,
    fboAlloc: 0,
    gpuBackpressure: 0,
    inputCadence: 0,
    displayExternal: 0,
  };
  for (const r of list) {
    if (!r) continue;
    const skips = Number(r.skips) || 0;
    let rJerks = 0;
    if (Array.isArray(r.anomalies)) {
      for (const an of r.anomalies) {
        if (!an || !an.kind) continue;
        anomalyKinds[an.kind] = (anomalyKinds[an.kind] || 0) + 1;
        if (CADENCE_JERK_KINDS.has(an.kind)) rJerks += 1;
      }
    }
    const rSb = (r.diagnostics && r.diagnostics.skipBreakdown) || r.skipBreakdown || null;
    if (rSb && typeof rSb === 'object') {
      for (const k of Object.keys(skipBreakdown)) {
        skipBreakdown[k] += Number(rSb[k]) || 0;
      }
      if (rJerks === 0 && (Number(rSb.inputCadence) || 0) > 0) {
        rJerks = Number(rSb.inputCadence) || 0;
      }
    }
    totalDragCadenceJerks += rJerks;
    if (!(skips > 0) && !(rJerks > 0)) continue;
    totalSkips += skips;
    const sig = r.sig || '?';
    const print = r.print || '?';
    const chart = r.chart || '?';
    const dev = (r.device && (r.device.gpuClass || r.device.deviceClass)) || r.deviceClass || 'unknown';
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
        dragCadenceJerks: 0,
        episodes: 0,
        maxHandoverMs: 0,
        actions: {},
        causes: {},
        anomalyKinds: {},
        skipBreakdown: {
          cpuJs: 0,
          shaderCompile: 0,
          fboAlloc: 0,
          gpuBackpressure: 0,
          inputCadence: 0,
          displayExternal: 0,
        },
        lastTs: 0,
      };
      groups.set(key, g);
    }
    g.skips += skips;
    g.dragCadenceJerks += rJerks;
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
    if (Array.isArray(r.anomalies)) {
      for (const an of r.anomalies) {
        if (an && an.kind) g.anomalyKinds[an.kind] = (g.anomalyKinds[an.kind] || 0) + 1;
      }
    }
    if (rSb && typeof rSb === 'object') {
      for (const k of Object.keys(g.skipBreakdown)) {
        g.skipBreakdown[k] += Number(rSb[k]) || 0;
      }
    }
  }
  const byView = [...groups.values()].sort(
    (a, b) => b.skips - a.skips || b.dragCadenceJerks - a.dragCadenceJerks || b.episodes - a.episodes
  );
  return {
    totalSkips,
    totalDragCadenceJerks,
    anomalyKinds,
    skipBreakdown,
    episodes: list.length,
    byView,
  };
}

export function shortGpuLabel(gpu) {
  const raw = String(gpu || '').trim();
  if (!raw) return '';
  let clean = raw;
  const angleStart = /^ANGLE\s*\([^,]+,\s*(?:ANGLE\s+Metal\s+Renderer:\s*)?/i.exec(raw);
  if (angleStart) {
    clean = raw.slice(angleStart[0].length).replace(/\)\s*$/, '').trim();
    clean = clean.replace(/,\s*(?:Direct3D|D3D|OpenGL|Vulkan|Metal|SwiftShader|Unspecified).*$/i, '').trim();
  }
  return clean.replace(/^Apple\s+/i, '').slice(0, 36);
}

export function collectDeviceInfo(deps = {}, uaHints = null) {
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
    try { deviceClass = deps.getDeviceClass() || deviceClass; } catch { /* ignore */ }
  }
  let gpu = '';
  if (typeof deps.getGpuRenderer === 'function') {
    try { gpu = deps.getGpuRenderer() || ''; } catch { gpu = ''; }
  }
  const gpuStr = String(gpu).slice(0, 120);
  const gpuShort = shortGpuLabel(gpuStr);
  const autoName = [parsed.model || parsed.os, parsed.browser, gpuShort].filter(Boolean).join(' · ').slice(0, 96);
  return {
    deviceClass,
    gpuClass: deviceClass,
    formFactor,
    os: parsed.os,
    browser: parsed.browser,
    model: parsed.model,
    autoName,
    ua: ua.slice(0, 220),
    dpr,
    vp: `${w}x${h}`,
    touch,
    gpu: gpuStr,
    gpuRenderer: gpuStr,
    gpuLabel: gpuShort,
  };
}

export function normalizeViewSnapshot(rawView) {
  const v = rawView || {};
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
    url: typeof v.url === 'string' ? v.url.slice(0, 480) : '',
  };
}

export function formatWheelStep(b, episodeStartMs) {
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
  if (b.wheelKind) step.kind = String(b.wheelKind).slice(0, 16);
  if (b.routed) step.routed = String(b.routed).slice(0, 16);
  if (Number.isFinite(b.deltaMode) && b.deltaMode > 0) step.deltaMode = Math.round(b.deltaMode);
  if (Number.isFinite(b.maxDeltaPx) && b.maxDeltaPx > 0) step.maxDeltaPx = round1(b.maxDeltaPx);
  if (Number.isFinite(b.events) && b.events > 0) step.events = Math.round(b.events);
  if (Number.isFinite(b.maxGapMs) && b.maxGapMs > 0) step.maxGapMs = round1(b.maxGapMs);
  if (b.firstFrameMs !== null && b.firstFrameMs !== undefined && Number.isFinite(Number(b.firstFrameMs))) {
    step.firstFrameMs = round1(Number(b.firstFrameMs));
  }
  if (Number.isFinite(b.startZoom) && Number.isFinite(b.endZoom) && Math.abs(b.endZoom - b.startZoom) > 1e-3) {
    step.from = round2(b.startZoom);
    step.to = round2(b.endZoom);
  }
  if (Number.isFinite(b.ghostMax) && b.ghostMax > 0) step.ghostMax = round3(b.ghostMax);
  if (Number.isFinite(b.ghostFrames) && b.ghostFrames > 0) step.ghostFrames = Math.round(b.ghostFrames);
  return step;
}

export function formatUiEventStep(op, detail, tNow, episodeStartMs) {
  const step = {
    op: String(op || 'event').slice(0, 32),
    t: Math.max(0, Math.round(tNow - episodeStartMs)),
    dt: Number.isFinite(detail?.dt) ? Math.max(0, Math.round(detail.dt)) : 0,
  };
  if (detail && typeof detail === 'object') {
    for (const k of ['label', 'note', 'kind', 'routed', 'bag', 'param', 'cutId', 'ink']) {
      if (detail[k] !== undefined && detail[k] !== null && detail[k] !== '') {
        step[k] = String(detail[k]).slice(0, 64);
      }
    }
    for (const k of ['from', 'to']) {
      if (detail[k] !== undefined && detail[k] !== null && detail[k] !== '') {
        step[k] = typeof detail[k] === 'number' ? round3(detail[k]) : String(detail[k]).slice(0, 48);
      }
    }
    for (const k of [
      'dir', 'v', 'ms', 'brushPx', 'x', 'y',
      'firstFrameMs', 'events', 'maxGapMs',
      'frames', 'actualMs', 'half1MaxDtMs', 'half2MaxDtMs', 'half2Frames', 'blurChanges',
      'dirDeg', 'prevDirDeg', 'nextDirDeg', 'deltaDeg', 'tabReturnMs',
    ]) {
      if (detail[k] !== undefined && detail[k] !== null && Number.isFinite(Number(detail[k]))) {
        step[k] = round3(Number(detail[k]));
      }
    }
    for (const k of ['dearTripped', 'timedOut']) {
      if (detail[k] !== undefined) step[k] = !!detail[k];
    }
  }
  return step;
}

export function formatSlideStep(b, episodeStartMs) {
  return {
    op: 'slide',
    t: Math.max(0, Math.round(b.t0 - episodeStartMs)),
    dt: Math.max(0, Math.round(b.lastAt - b.t0)),
    cutId: b.cutId,
    param: b.param,
    from: round3(b.from),
    to: round3(b.to),
  };
}

export function compactReportForStorage(entry) {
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
    tierMin: entry.tierMin ?? entry.tier ?? 0,
    tierMax: entry.tierMax ?? entry.tier ?? 0,
    tierChanges: entry.tierChanges ?? 0,
    frames: entry.frames,
    skips: entry.skips,
    totalSkips: entry.totalSkips,
    pops: entry.pops ?? 0,
    totalPops: entry.totalPops ?? 0,
    maxPopScore: entry.maxPopScore ?? 0,
    fidGrade: entry.fidGrade || 'sharp',
    fidWorstGrade: entry.fidWorstGrade || 'sharp',
    fidPpt: entry.fidPpt ?? null,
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
    ...(entry.buildId ? { buildId: entry.buildId } : {}),
    ...(entry.gpuMetrics ? { gpuMetrics: entry.gpuMetrics } : {}),
    ...(entry.diagnostics?.skipBreakdown ? { skipBreakdown: entry.diagnostics.skipBreakdown } : {}),
    ...(Array.isArray(entry.anomalies) && entry.anomalies.length
      ? { anomalies: entry.anomalies.slice(0, 8).map((a) => ({ kind: a.kind, severity: a.severity, tRelMs: a.tRelMs })) }
      : {}),
    device: entry.device
      ? {
          deviceClass: entry.device.deviceClass || 'unknown',
          ...(entry.device.gpuClass ? { gpuClass: entry.device.gpuClass } : {}),
        }
      : { deviceClass: 'unknown' },
  };
}

export function formatTopStages(raw) {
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

export function swipeDirFromDelta(dx, dy) {
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  if (ady >= 2 * adx) return 'vert';
  if (adx >= 2 * ady) return 'horiz';
  return 'diag';
}

export function relMsFromEventTime(rawT, episodeStartMs, episodeStartPerfMs) {
  const evAt = Number(rawT);
  if (!Number.isFinite(evAt) || evAt <= 0) return 0;
  return evAt > 1e12
    ? Math.max(0, Math.round(evAt - episodeStartMs))
    : Math.max(0, Math.round(evAt - episodeStartPerfMs));
}

export function formatSwipeEntry(sw, {
  frames,
  skips,
  pops,
  tierChanges,
  coastMs,
  firstFrameMs,
  handedMaxMs,
  surrogate,
}) {
  return {
    op: sw.op,
    target: sw.target,
    t: sw.t,
    dt: sw.dt,
    coastMs,
    x0: sw.x0,
    y0: sw.y0,
    x1: sw.x1,
    y1: sw.y1,
    dist: sw.dist,
    pathLen: sw.pathLen,
    straightness: sw.straightness,
    angleDeg: sw.angleDeg,
    dir: sw.dir,
    flick: sw.flick,
    ptr: sw.ptr,
    fingers: sw.fingers,
    vMean: sw.vMean,
    vRelease: sw.vRelease,
    vPeakPx: sw.vPeakPx,
    stepMaxPx: sw.stepMaxPx,
    frames,
    skips,
    pops,
    tierChanges,
    ghostMax: round3(sw.ghostMax),
    ghostFrames: Math.max(0, Math.round(Number(sw.ghostFrames) || 0)),
    firstFrameMs: firstFrameMs !== null ? round1(firstFrameMs) : null,
    handedMaxMs: round2(handedMaxMs),
    surrogate,
  };
}

export function formatTierEventEntry(ev, fid, toT, fromT, tNow, episodeStartMs) {
  const tRelMs = Math.max(0, Math.round(tNow - episodeStartMs));
  const detailParts = [];
  if (ev.fromPx && ev.toPx) detailParts.push(`${ev.fromPx}->${ev.toPx}`);
  else if (ev.fromRes && ev.toRes) detailParts.push(`${ev.fromRes}->${ev.toRes}`);
  else if (ev.fromDrs !== undefined && ev.toDrs !== undefined) detailParts.push(`drs ${ev.fromDrs}->${ev.toDrs}`);
  else if (ev.fromFilter && ev.toFilter && ev.fromFilter !== ev.toFilter) detailParts.push(`${ev.fromFilter}->${ev.toFilter}`);
  else if (ev.prevBlend !== undefined) detailParts.push(`blend=${ev.prevBlend}`);
  return {
    tRelMs,
    ts: tNow,
    kind: String(ev.kind || 'tier').slice(0, 32),
    fromTier: fromT,
    toTier: Number.isFinite(toT) ? toT : null,
    reason: String(ev.reason || '').slice(0, 48),
    mode: String(ev.mode || '').slice(0, 24),
    detail: detailParts.join(' ').slice(0, 64),
    dyeRes: fid && Number.isFinite(fid.dyeRes) ? Math.round(fid.dyeRes) : 0,
    drsScale: fid && Number.isFinite(fid.drsScale) ? round2(fid.drsScale) : 1,
    canvasPx: fid && fid.canvasW > 0 && fid.canvasH > 0 ? `${fid.canvasW}x${fid.canvasH}` : '',
    childActive: !!(fid && fid.childActive),
  };
}

export function createSlowNotesCollector(maxNotes = MAX_SLOW_NOTES) {
  const slowNotes = [];
  const slowNotesSet = new Set();
  const addSlowNote = (raw) => {
    const s = String(raw || '').trim().slice(0, 96);
    if (!s || slowNotesSet.has(s) || slowNotes.length >= maxNotes) return;
    slowNotesSet.add(s);
    slowNotes.push(s);
  };
  return { slowNotes, addSlowNote };
}

function firstFinite(...vals) {
  for (let i = 0; i < vals.length; i++) {
    if (vals[i] !== null && vals[i] !== undefined && typeof vals[i] !== 'boolean' && Number.isFinite(Number(vals[i]))) {
      return Number(vals[i]);
    }
  }
  return NaN;
}

function matchesSlowFrame(ev, newSlowFrames, episodeStartMs, episodeStartPerfMs) {
  if (ev.cause && String(ev.cause).includes('; ')) return true;
  if (!Array.isArray(newSlowFrames) || newSlowFrames.length === 0) return false;
  const evFirst = typeof ev.first === 'number' ? ev.first : null;
  const evLast = typeof ev.last === 'number' ? ev.last : evFirst;
  const evRel = ev.at !== undefined ? relMsFromEventTime(ev.at, episodeStartMs, episodeStartPerfMs) : null;
  for (let i = 0; i < newSlowFrames.length; i++) {
    const sf = newSlowFrames[i];
    if (!sf) continue;
    if (evFirst !== null && typeof sf.frame === 'number') {
      if (sf.frame >= evFirst - 2 && sf.frame <= evLast + 2) return true;
    } else if (evRel !== null && sf.at !== undefined) {
      const sfRel = relMsFromEventTime(sf.at, episodeStartMs, episodeStartPerfMs);
      if (Math.abs(sfRel - evRel) <= 50) return true;
    }
  }
  return false;
}

export function formatSkipEventsBatch(
  newEvents,
  newSlowFrames,
  by,
  episodeStartMs,
  episodeStartPerfMs,
  addSlowNote,
  opts = {},
) {
  const causes = {};
  const skipBreakdown = {
    cpuJs: 0,
    shaderCompile: 0,
    fboAlloc: 0,
    gpuBackpressure: 0,
    inputCadence: 0,
    displayExternal: 0,
  };
  let maxHandoverMs = 0;
  let maxShownLateMs = 0;
  let maxSlowFrameMs = 0;
  const skipEvents = [];

  const ctxMap = opts && opts.skipContextMap instanceof Map ? opts.skipContextMap : null;
  const fallbackPhase = opts && opts.fallbackPhase ? opts.fallbackPhase : null;
  const fallbackGpu = opts && opts.fallbackGpu ? opts.fallbackGpu : null;
  const fallbackTier = opts && Number.isFinite(opts.fallbackTier) ? Math.round(opts.fallbackTier) : null;
  const compilesInEpisode = opts && Number.isFinite(opts.compilesInEpisode) ? opts.compilesInEpisode : 0;
  const fboAllocsInEpisode = opts && Number.isFinite(opts.fboAllocsInEpisode) ? opts.fboAllocsInEpisode : 0;

  for (let i = 0; i < newEvents.length; i++) {
    const ev = newEvents[i];
    if (!ev) continue;
    const causeKey = normalizeCause(ev, by);
    const weight = Number(ev.n) || 1;
    causes[causeKey] = (causes[causeKey] || 0) + weight;
    const hm = Number(ev.handedMs ?? ev.handoverMs ?? ev.lateMs ?? ev.ms ?? 0);
    if (Number.isFinite(hm) && hm > maxHandoverMs) maxHandoverMs = hm;
    const sm = Number(ev.shownMs ?? 0);
    if (Number.isFinite(sm) && sm > maxShownLateMs) maxShownLateMs = sm;
    if (ev.cause) {
      const semi = String(ev.cause).indexOf('; ');
      if (semi >= 0) addSlowNote(String(ev.cause).slice(semi + 2));
    }

    const evCtx = ctxMap
      ? ((typeof ev.first === 'number' ? ctxMap.get(ev.first) : null) || ctxMap.get(ev) || null)
      : null;

    const phaseRaw = (evCtx && evCtx.phase) || ev.phase || (fallbackPhase && fallbackPhase.phase) || '';
    const phase = phaseRaw ? String(phaseRaw).slice(0, 24) : '';
    const jsMs = firstFinite(evCtx && evCtx.jsMs, ev.jsMs, fallbackPhase && fallbackPhase.jsMs);
    const stageRaw = (evCtx && evCtx.stage) || ev.stage || (fallbackPhase && fallbackPhase.stage) || '';
    const stage = stageRaw ? String(stageRaw).slice(0, 48) : '';
    const gpuMs = firstFinite(evCtx && evCtx.gpuMs, ev.gpuMs, fallbackGpu && fallbackGpu.gpuMs);
    const fboPasses = firstFinite(evCtx && evCtx.fboPasses, ev.fboPasses, fallbackGpu && fallbackGpu.fboPasses);
    const compiled = evCtx && evCtx.compiled !== undefined
      ? !!evCtx.compiled
      : (ev.compiled !== undefined
        ? !!ev.compiled
        : (ev.compiledThisFrame !== undefined
          ? !!ev.compiledThisFrame
          : (fallbackGpu && fallbackGpu.compiledThisFrame !== undefined ? !!fallbackGpu.compiledThisFrame : undefined)));
    const fboAlloc = evCtx && evCtx.fboAlloc !== undefined
      ? !!evCtx.fboAlloc
      : (ev.fboAlloc !== undefined
        ? !!ev.fboAlloc
        : (ev.fboAllocThisFrame !== undefined
          ? !!ev.fboAllocThisFrame
          : (fallbackGpu && fallbackGpu.fboAllocThisFrame !== undefined ? !!fallbackGpu.fboAllocThisFrame : undefined)));
    const resChanged = evCtx && evCtx.resChanged !== undefined
      ? !!evCtx.resChanged
      : (ev.resChanged !== undefined
        ? !!ev.resChanged
        : (fallbackPhase && fallbackPhase.resChanged !== undefined ? !!fallbackPhase.resChanged : undefined));
    const tier = firstFinite(evCtx && evCtx.tier, ev.tier, fallbackTier);

    const kindsArr = Array.isArray(ev.kinds) ? ev.kinds : null;
    const isScreen = causeKey === 'screen' || !!(kindsArr && kindsArr.includes('screen'));
    const isGpu = causeKey === 'gpu' || !!(kindsArr && kindsArr.includes('gpu'));
    const isCompileJump = !evCtx && compiled !== true && compilesInEpisode > 0 && i === 0;
    const isFboJump = !evCtx && fboAlloc !== true && fboAllocsInEpisode > 0 && i === 0;
    const slowMatch = matchesSlowFrame(ev, newSlowFrames, episodeStartMs, episodeStartPerfMs);
    const isHeldOrLate = causeKey === 'shown-held' || causeKey === 'shown-lost' || causeKey === 'handover' || causeKey === 'clock'
      || !!(kindsArr && (kindsArr.includes('held') || kindsArr.includes('late')));

    if (isScreen) {
      skipBreakdown.displayExternal += weight;
    } else if (compiled === true || isCompileJump) {
      skipBreakdown.shaderCompile += weight;
    } else if (resChanged === true || fboAlloc === true || isFboJump) {
      skipBreakdown.fboAlloc += weight;
    } else if (isGpu) {
      skipBreakdown.gpuBackpressure += weight;
    } else if ((Number.isFinite(jsMs) && jsMs >= 8) || slowMatch) {
      skipBreakdown.cpuJs += weight;
    } else if (Number.isFinite(jsMs) && jsMs < 4 && isHeldOrLate) {
      skipBreakdown.gpuBackpressure += weight;
    }

    if (skipEvents.length < MAX_SKIP_EVENTS) {
      const formatted = {
        tRelMs: relMsFromEventTime(ev.at, episodeStartMs, episodeStartPerfMs),
        kinds: kindsArr ? kindsArr.slice(0, 4) : [causeKey],
        handedMs: round2(hm),
        shownMs: round2(sm),
        clockMs: round2(Number(ev.clockMs) || 0),
        refreshes: Number(ev.refreshes) || 1,
        cause: ev.cause ? String(ev.cause).slice(0, 140) : causeKey,
      };
      if (phase) formatted.phase = phase;
      if (Number.isFinite(jsMs)) formatted.jsMs = round2(jsMs);
      if (stage) formatted.stage = stage;
      if (Number.isFinite(gpuMs)) formatted.gpuMs = round2(gpuMs);
      if (Number.isFinite(fboPasses)) formatted.fboPasses = Math.round(fboPasses);
      if (compiled !== undefined) formatted.compiled = compiled;
      if (resChanged !== undefined) formatted.resChanged = resChanged;
      if (Number.isFinite(tier)) formatted.tier = Math.round(tier);
      skipEvents.push(formatted);
    }
  }

  for (let i = 0; i < newSlowFrames.length; i++) {
    const sf = newSlowFrames[i];
    if (sf && sf.what) addSlowNote(sf.what);
    const sms = Number(sf && sf.ms);
    if (Number.isFinite(sms) && sms > maxSlowFrameMs) maxSlowFrameMs = sms;
  }

  return { causes, skipBreakdown, maxHandoverMs, maxShownLateMs, maxSlowFrameMs, skipEvents };
}

const POP_DIAG_NUM_FIELDS = ['dFg', 'dSat', 'dRimL', 'dRimSat', 'dRimC', 'cv', 'zeroFrac'];

function pickPopDiagnostics(ev) {
  const out = {};
  for (let i = 0; i < POP_DIAG_NUM_FIELDS.length; i++) {
    const k = POP_DIAG_NUM_FIELDS[i];
    if (ev[k] !== undefined && Number.isFinite(Number(ev[k]))) {
      out[k] = round3(Number(ev[k]));
    }
  }
  if (ev.direction !== undefined && ev.direction !== null && ev.direction !== '') {
    out.direction = String(ev.direction).slice(0, 24);
  }
  if (ev.flicker !== undefined) {
    out.flicker = !!ev.flicker;
  }
  if (ev.renderPathFrom !== undefined && ev.renderPathFrom !== null && ev.renderPathFrom !== '') {
    out.renderPathFrom = String(ev.renderPathFrom).slice(0, 24);
  }
  if (ev.renderPathTo !== undefined && ev.renderPathTo !== null && ev.renderPathTo !== '') {
    out.renderPathTo = String(ev.renderPathTo).slice(0, 24);
  }
  return out;
}

export function formatPopAndNearMissBatch(
  newPopEventsRaw,
  newNearMissRaw,
  viewTier,
  fid,
  deltaFrames,
  episodeStartMs,
  episodeStartPerfMs,
) {
  const popEvents = [];
  let maxPopScore = 0;
  let maxPopDL = 0;
  let maxPopDHF = 0;
  let maxPopDFine = 0;

  for (let i = 0; i < newPopEventsRaw.length && popEvents.length < MAX_POP_EVENTS; i++) {
    const pev = newPopEventsRaw[i];
    if (!pev) continue;
    const tRelMs = relMsFromEventTime(pev.t, episodeStartMs, episodeStartPerfMs);
    const sc = Number(pev.score) || 0;
    const dl = Number(pev.dL) || 0;
    const dhf = Number(pev.dHF) || 0;
    const dfine = Number(pev.dFine) || 0;
    if (sc > maxPopScore) maxPopScore = sc;
    if (dl > maxPopDL) maxPopDL = dl;
    if (dhf > maxPopDHF) maxPopDHF = dhf;
    if (dfine > maxPopDFine) maxPopDFine = dfine;
    popEvents.push({
      tRelMs,
      ts: Math.round(episodeStartMs + tRelMs),
      kind: String(pev.kind || 'visual-jump').slice(0, 48),
      score: round3(sc),
      thresh: round3(Number(pev.thresh) || 0),
      dL: round3(dl),
      dHF: round3(dhf),
      dFine: round3(dfine),
      speedPx: round1(Number(pev.speedPx) || 0),
      ppt: Number.isFinite(pev.ppt) ? round2(pev.ppt) : null,
      tier: Number.isFinite(pev.tier) ? Math.round(pev.tier) : viewTier,
      abrupt: !!pev.abrupt,
      ...pickPopDiagnostics(pev),
    });
  }

  const nearMissPops = [];
  for (let i = 0; i < newNearMissRaw.length && nearMissPops.length < MAX_NEAR_MISS_POPS; i++) {
    const nev = newNearMissRaw[i];
    if (!nev) continue;
    const tRelMs = relMsFromEventTime(nev.t, episodeStartMs, episodeStartPerfMs);
    const sc = Number(nev.score) || 0;
    const dl = Number(nev.dL) || 0;
    const dhf = Number(nev.dHF) || 0;
    const dfine = Number(nev.dFine) || 0;
    if (sc > maxPopScore) maxPopScore = sc;
    if (dl > maxPopDL) maxPopDL = dl;
    if (dhf > maxPopDHF) maxPopDHF = dhf;
    if (dfine > maxPopDFine) maxPopDFine = dfine;
    nearMissPops.push({
      tRelMs,
      ts: Math.round(episodeStartMs + tRelMs),
      kind: String(nev.kind || 'visual-jump').slice(0, 48),
      score: round3(sc),
      thresh: round3(Number(nev.thresh) || 0),
      dL: round3(dl),
      dHF: round3(dhf),
      dFine: round3(dfine),
      speedPx: round1(Number(nev.speedPx) || 0),
      ppt: Number.isFinite(nev.ppt) ? round2(nev.ppt) : null,
      suppressed: !!nev.suppressed,
      reason: String(nev.reason || '').slice(0, 32),
      ...pickPopDiagnostics(nev),
    });
  }

  if (fid) {
    if (Number(fid.lastScore) > maxPopScore && deltaFrames > 0) {
      maxPopScore = Math.max(maxPopScore, Number(fid.lastScore) || 0);
    }
    maxPopScore = round3(maxPopScore);
    maxPopDL = round3(maxPopDL);
    maxPopDHF = round3(maxPopDHF);
    maxPopDFine = round3(maxPopDFine);
  }

  return { popEvents, nearMissPops, maxPopScore, maxPopDL, maxPopDHF, maxPopDFine };
}

export function formatAnomaliesBatch(newAnomsRaw, tierEventsOut, durationMsNow, tNow, episodeStartMs, episodeStartPerfMs) {
  const anomaliesOut = [];
  for (let i = 0; i < newAnomsRaw.length && anomaliesOut.length < MAX_ANOMALIES; i++) {
    const an = newAnomsRaw[i];
    if (!an) continue;
    const tRelMs = relMsFromEventTime(an.t, episodeStartMs, episodeStartPerfMs);
    const kind = String(an.kind || 'anomaly').slice(0, 48);
    const entry = {
      ...an,
      tRelMs,
      ts: Math.round(episodeStartMs + tRelMs),
      kind,
      severity: String(an.severity || 'medium').slice(0, 16),
    };
    if (CADENCE_JERK_KINDS.has(kind)) {
      if (Number.isFinite(Number(an.cv))) entry.cv = round3(Number(an.cv));
      if (Number.isFinite(Number(an.zeroFrac))) entry.zeroFrac = round3(Number(an.zeroFrac));
      if (Number.isFinite(Number(an.maxStepPx))) entry.maxStepPx = round1(Number(an.maxStepPx));
      if (Number.isFinite(Number(an.meanStepPx))) entry.meanStepPx = round1(Number(an.meanStepPx));
      if (Number.isFinite(Number(an.streak))) entry.streak = Math.round(Number(an.streak));
    }
    anomaliesOut.push(entry);
  }
  if (tierEventsOut.length >= 4 && durationMsNow <= 6000 && anomaliesOut.length < MAX_ANOMALIES && !anomaliesOut.some((a) => a.kind === 'drs-thrash')) {
    anomaliesOut.push({
      tRelMs: durationMsNow,
      ts: Math.round(tNow),
      kind: 'drs-thrash',
      severity: 'medium',
      tierChanges: tierEventsOut.length,
      durationMs: durationMsNow,
    });
  }
  return anomaliesOut;
}

export function formatFidelityAndDiagnostics({
  fid,
  st,
  gw,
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
  jsErrorMsgs,
  uiState,
  prevView,
  zoomRange,
  playSummary,
  lastPaint,
  addSlowNote,
  skipBreakdown: rawSkipBreakdown,
  gpuMetrics: rawGpuMetrics,
  firstInteractionMs = null,
  tabReturnMs = null,
  surfaceDiag = null,
}) {
  const fidGhost = fid && fid.ghost ? fid.ghost : null;
  const useGhost = (gw && gw.samples > 0) ? gw : fidGhost;
  const ghostMax = round3(useGhost ? (useGhost.maxScore ?? useGhost.score ?? 0) : 0);
  const ghostFrames = Math.max(0, Math.round(useGhost && Number.isFinite(useGhost.ghostFrames) ? useGhost.ghostFrames : 0));
  const ghostGrade = String((useGhost && useGhost.grade) || (ghostMax >= 0.70 ? 'severe' : ghostMax >= 0.40 ? 'moderate' : ghostMax >= 0.15 ? 'mild' : 'none')).slice(0, 16);
  const ghostStepPx = round2(useGhost ? (useGhost.stepPx ?? 0) : 0);
  const ghostCopies = round2(useGhost ? (useGhost.copies ?? 1) : 1);
  const mprtBlurPx = round2(useGhost ? (useGhost.mprtBlurPx ?? 0) : 0);
  const scrollVelPx = round1(useGhost ? (useGhost.scrollVelPx ?? 0) : 0);
  const shutterCoveredPct = Math.round(useGhost && Number.isFinite(useGhost.shutterCoveredPct) ? useGhost.shutterCoveredPct : 100);

  const sp = fid && fid.spatial ? fid.spatial : null;
  const imgSharpness = round3(sp && sp.valid ? sp.imgSharpness : 0);
  const centerSharpness = round3(sp && sp.valid ? sp.centerSharpness : 0);
  const edgeSharpness = round3(sp && sp.valid ? sp.edgeSharpness : 0);
  const centerBlurRatio = round3(sp && sp.valid ? sp.centerBlurRatio : 1);
  const lumaMean = round3(sp && sp.valid ? sp.lumaMean : 0);
  const lumaStd = round3(sp && sp.valid ? sp.lumaStd : 0);
  const flatFrac = round3(sp && sp.valid ? sp.flatFrac : 0);
  const whiteFrac = round3(sp && sp.valid ? sp.whiteFrac : 0);
  const blackFrac = round3(sp && sp.valid ? sp.blackFrac : 0);
  const seamScore = round3(sp && sp.valid ? sp.seamScore : 0);
  const blankFrames = fid && Number.isFinite(fid.blankFrames) ? Math.round(fid.blankFrames) : 0;
  const viewSwitchMs = round1(episodeViewSwitchMs);
  const anomalyCount = anomaliesOut.length;

  const fidGrade = (fid && fid.grade) || 'sharp';
  const fidWorstGrade = (GRADE_RANK[episodeWorstGrade] || 0) >= (GRADE_RANK[fidGrade] || 0)
    ? episodeWorstGrade : fidGrade;
  const fidPpt = fid && Number.isFinite(fid.ppt) ? round2(fid.ppt) : null;
  const fidWorstPpt = episodeWorstPpt !== null
    ? episodeWorstPpt
    : (fid && Number.isFinite(fid.worstPpt) ? round2(fid.worstPpt) : fidPpt);
  const dyeRes = fid && Number.isFinite(fid.dyeRes) ? Math.round(fid.dyeRes) : 0;
  const simRes = fid && Number.isFinite(fid.simRes) ? Math.round(fid.simRes) : 0;
  const drsScale = fid && Number.isFinite(fid.drsScale) ? round2(fid.drsScale) : 1;
  const childActive = !!(fid && fid.childActive);
  const gpuReady = !!(fid && fid.gpuReady);
  const fidSource = fid && fid.source ? String(fid.source).slice(0, 32) : '';
  const canvasPx = fid && fid.canvasW > 0 && fid.canvasH > 0 ? `${fid.canvasW}x${fid.canvasH}` : '';
  const displayFilter = fid && fid.displayFilter ? String(fid.displayFilter).slice(0, 16) : '';
  const bloomLevels = fid && Number.isFinite(fid.bloomLevels) ? Math.round(fid.bloomLevels) : 0;

  const fidelitySummary = {
    grade: fidGrade,
    worstGrade: fidWorstGrade,
    ppt: fidPpt,
    pptEma: fid && Number.isFinite(fid.pptEma) ? round2(fid.pptEma) : null,
    worstPpt: fidWorstPpt,
    simPpt: fid && Number.isFinite(fid.simPpt) ? round2(fid.simPpt) : null,
    simRes,
    dyeRes,
    drsScale,
    childActive,
    childSpan: fid && Number.isFinite(fid.childSpan) ? round3(fid.childSpan) : 0,
    childBlend: fid && Number.isFinite(fid.childBlend) ? round3(fid.childBlend) : 0,
    gpuReady,
    source: fidSource,
    canvasPx,
    displayFilter,
    bloomLevels,
    readbacks: deltaReadbacks,
    maxScore: maxPopScore,
    maxDL: maxPopDL,
    maxDHF: maxPopDHF,
    maxDFine: maxPopDFine,
    nearMissPops,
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
  };

  if (deltaPops > 0) addSlowNote(`pop:${deltaPops} max=${maxPopScore}`);
  if (tierEventsOut.length > 0) addSlowNote(`tier:${tierMin}->${tierMax} (${tierEventsOut.length})`);
  if (fidWorstGrade === 'soft' || fidWorstGrade === 'blurry') {
    addSlowNote(`fid:${fidWorstGrade}${fidWorstPpt ? ` ppt=${fidWorstPpt}` : ''}`);
  }
  if ((GHOST_RANK[ghostGrade] || 0) >= 2) {
    addSlowNote(`ghost:${ghostGrade}${ghostFrames > 0 ? ` ${ghostFrames}f` : ''} ${ghostStepPx}px`);
  }
  for (let i = 0; i < anomaliesOut.length; i++) {
    addSlowNote(`anom:${anomaliesOut[i].kind}`);
  }

  const pacerDiv = pacer && Number.isFinite(pacer.div) ? Math.round(pacer.div) : 1;
  const drawHz = pacer && Number.isFinite(pacer.drawHz) ? round1(pacer.drawHz) : (st.drawHz ? round1(st.drawHz) : 60);

  const skipBreakdown = {
    cpuJs: Number(rawSkipBreakdown?.cpuJs) || 0,
    shaderCompile: Number(rawSkipBreakdown?.shaderCompile) || 0,
    fboAlloc: Number(rawSkipBreakdown?.fboAlloc) || 0,
    gpuBackpressure: Number(rawSkipBreakdown?.gpuBackpressure) || 0,
    inputCadence: Number(rawSkipBreakdown?.inputCadence) || 0,
    displayExternal: Number(rawSkipBreakdown?.displayExternal) || 0,
  };
  for (let i = 0; i < anomaliesOut.length; i++) {
    if (anomaliesOut[i] && CADENCE_JERK_KINDS.has(anomaliesOut[i].kind)) {
      skipBreakdown.inputCadence += 1;
    }
  }

  const diagnostics = {
    govMode: gov && gov.mode ? String(gov.mode) : '',
    govReason: gov && gov.reason ? String(gov.reason) : '',
    govLatched: !!(gov && gov.latched),
    govGpuClass: gov && gov.gpuClass ? String(gov.gpuClass) : '',
    recentGpuSkipPct: gov && Number.isFinite(gov.recentGpuSkipPct) ? round2(gov.recentGpuSkipPct) : 0,
    pacerDiv,
    drawHz,
    longTasks: episodeLongTasks,
    maxLongTaskMs: round1(episodeMaxLongTaskMs),
    jsErrors: episodeJsErrors,
    ...(Array.isArray(jsErrorMsgs) && jsErrorMsgs.length ? { jsErrorMsgs: jsErrorMsgs.slice(0, 3) } : {}),
    skipBreakdown,
    ...(rawGpuMetrics ? { gpuMetrics: rawGpuMetrics } : {}),
    ...(firstInteractionMs !== null && firstInteractionMs !== undefined && Number.isFinite(Number(firstInteractionMs))
      ? { firstInteractionMs: round1(Number(firstInteractionMs)) } : {}),
    ...(tabReturnMs !== null && tabReturnMs !== undefined && Number.isFinite(Number(tabReturnMs))
      ? { tabReturnMs: round1(Number(tabReturnMs)) } : {}),
    ...(surfaceDiag && typeof surfaceDiag === 'object' ? { surface: surfaceDiag } : {}),
    ...(uiState ? { ui: uiState } : {}),
    ...(prevView ? { prevView } : {}),
    ...(zoomRange ? { zoomRange } : {}),
    ...(playSummary ? { play: playSummary } : {}),
    ...(lastPaint ? { lastPaint } : {}),
  };

  return {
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
  };
}
