// stats.js — normalization, aggregation, repro-URL generation, and export formatting
// for the Fenchel-Nielsen operations & skip telemetry Worker.

export const MAX_BODY_BYTES = 64 * 1024;
export const DEFAULT_LIMIT = 100;
export const MAX_LIMIT = 500;
export const EXPORT_MAX_LIMIT = 1000;

export const GH_BASE_CUT = 'https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-cut.html';
export const GH_BASE_SIMPLE = 'https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-simple.html';
export const SPACESHEEP_BASE = 'https://spacesheep.dev/@yaroslavvb/fenchel-nielsen';

export const WINDOW_MS = {
  '1h': 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
  all: null,
};

export function sanitizeStr(val, maxLen = 128) {
  if (val === null || val === undefined) return '';
  if (typeof val === 'object') return '';
  return String(val).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, maxLen);
}

export function sanitizeHash(val, maxLen = 1024) {
  const s = sanitizeStr(val, maxLen);
  return s.replace(/^#+/, '');
}

export function clampNum(val, min, max, fallback = 0) {
  if (val === null || val === undefined || typeof val === 'boolean' || typeof val === 'object') {
    return fallback;
  }
  if (typeof val === 'string' && val.trim() === '') return fallback;
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function clampInt(val, min, max, fallback = 0) {
  return Math.round(clampNum(val, min, max, fallback));
}

export function round2(val) {
  return Math.round((Number(val) || 0) * 100) / 100;
}

export function round3(val) {
  return Math.round((Number(val) || 0) * 1000) / 1000;
}

export function round1(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

export function safeJsonParse(raw, fallback) {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function isPlainObject(val) {
  return !!val && typeof val === 'object' && !Array.isArray(val);
}

function parseNonNegNumber(val) {
  if (val === null || val === undefined || typeof val === 'boolean' || typeof val === 'object') {
    return null;
  }
  if (typeof val === 'string' && val.trim() === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

export function parseUserAgent(ua = '', device = {}) {
  const s = String(ua || '');
  const platformHint = sanitizeStr(device.platform || '', 48);
  const platformVer = sanitizeStr(device.platformVersion || '', 32);
  const isTouch = !!device.touch;

  let os = sanitizeStr(device.os || '', 48);
  if (!os) {
    if (/iPad/i.test(s) || (/Macintosh/i.test(s) && isTouch)) {
      os = 'iPadOS';
    } else if (/iPhone|iPod/i.test(s)) {
      os = 'iOS';
    } else if (/Android/i.test(s) || /^Android$/i.test(platformHint)) {
      const m = s.match(/Android\s+(\d+(?:\.\d+)?)/i);
      const ver = platformVer ? platformVer.split('.')[0] : (m ? m[1] : '');
      os = ver ? `Android ${ver}` : 'Android';
    } else if (/Mac OS X|Macintosh/i.test(s) || /^macOS$/i.test(platformHint)) {
      os = 'macOS';
    } else if (/Windows/i.test(s) || /^Windows$/i.test(platformHint)) {
      os = 'Windows';
    } else if (/CrOS/i.test(s) || /^Chrome OS$/i.test(platformHint)) {
      os = 'ChromeOS';
    } else if (/Linux/i.test(s) || /^Linux$/i.test(platformHint)) {
      os = 'Linux';
    } else {
      os = 'Unknown';
    }
  }

  let browser = sanitizeStr(device.browser || '', 48);
  if (!browser) {
    if (/Edg(?:A|iOS)?\//i.test(s)) browser = 'Edge';
    else if (/OPR\/|Opera/i.test(s)) browser = 'Opera';
    else if (/CriOS\//i.test(s) || /Chrome\/|Chromium\//i.test(s)) browser = 'Chrome';
    else if (/FxiOS\//i.test(s) || /Firefox\//i.test(s)) browser = 'Firefox';
    else if (/Safari\//i.test(s)) browser = 'Safari';
    else browser = 'Unknown';
  }

  return { os, browser };
}

function cleanGpuLabel(gpu = '') {
  let g = String(gpu || '').trim();
  if (!g) return '';
  const angleMatch = g.match(/^ANGLE\s*\([^,]+,\s*([^,)]+)/i);
  if (angleMatch) g = angleMatch[1].trim();
  g = g.replace(/,\s*or similar$/i, '').replace(/\s+GPU$/i, ' GPU').trim();
  return g.slice(0, 40);
}

export function deriveAutoName({ deviceClass, os, browser, gpu, model, vp }) {
  const parts = [];
  if (model) {
    parts.push(model);
  } else if (os && os !== 'Unknown') {
    parts.push(os);
  } else if (deviceClass) {
    parts.push(deviceClass);
  }
  if (browser && browser !== 'Unknown') parts.push(browser);
  const shortGpu = cleanGpuLabel(gpu);
  if (shortGpu && !parts.join(' ').toLowerCase().includes(shortGpu.toLowerCase())) {
    parts.push(shortGpu);
  } else if (!shortGpu && vp && vp !== '0x0') {
    parts.push(vp);
  }
  return parts.join(' · ').slice(0, 120) || 'Unknown device';
}

export function computeFallbackDeviceId({ deviceClass, os, browser, gpu, vp, dpr }) {
  const sig = `${deviceClass}|${os}|${browser}|${gpu}|${vp}|${dpr}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < sig.length; i++) {
    const ch = sig.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `dev_${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(4, '0').slice(0, 4)}`;
}

export function classifyHost(rawHost = '', rawOrigin = '') {
  const check = (val) => {
    const s = String(val || '').trim().toLowerCase();
    if (!s) return '';
    if (s === 'github-pages' || s === 'spacesheep' || s === 'local') return s;
    let host = s;
    try {
      if (s.includes('://')) host = new URL(s).hostname.toLowerCase();
    } catch {
      host = s.split('/')[0].split(':')[0];
    }
    if (!host && s.startsWith('file:')) return 'local';
    if (host.endsWith('github.io')) return 'github-pages';
    if (host === 'spacesheep.dev' || host.endsWith('.spacesheep.dev') || host.endsWith('.spacesheep.app')) {
      return 'spacesheep';
    }
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '[::1]' ||
      host.endsWith('.local') ||
      host.endsWith('.ts.net') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host)
    ) {
      return 'local';
    }
    return sanitizeStr(host, 80);
  };
  return check(rawHost) || check(rawOrigin) || 'unknown';
}

export function classifyApp(rawApp = '', hintUrl = '') {
  const s = String(rawApp || '').trim().toLowerCase();
  if (s === 'simple' || s.includes('simple')) return 'simple';
  if (s === 'cut' || s === 'full' || s.includes('cut')) return 'cut';
  const h = String(hintUrl || '').toLowerCase();
  if (h.includes('fenchel-nielsen-simple')) return 'simple';
  return s ? sanitizeStr(s, 32) : 'cut';
}

function sanitizeStringArray(arr, maxItems = 32, maxLen = 64) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (let i = 0; i < arr.length && out.length < maxItems; i++) {
    const s = sanitizeStr(arr[i], maxLen);
    if (s) out.push(s);
  }
  return out;
}

function sanitizeCauses(raw) {
  if (!isPlainObject(raw)) return {};
  const out = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (count >= 24) break;
    const key = sanitizeStr(k, 48);
    if (!key) continue;
    const n = clampInt(v, 0, 1000000, 0);
    if (n > 0) {
      out[key] = n;
      count++;
    }
  }
  return out;
}

function sanitizeTopStages(raw) {
  const out = [];
  if (Array.isArray(raw)) {
    for (let i = 0; i < raw.length && out.length < 16; i++) {
      const item = raw[i];
      if (!isPlainObject(item)) continue;
      const name = sanitizeStr(item.name ?? item.stage ?? item.key ?? '', 64);
      if (!name) continue;
      out.push({
        name,
        ms: round2(clampNum(item.ms ?? item.p95Ms ?? item.maxMs ?? item.meanMs ?? item.avgMs ?? 0, 0, 60000, 0)),
        ...(item.p95Ms !== undefined ? { p95Ms: round2(clampNum(item.p95Ms, 0, 60000, 0)) } : {}),
        ...(item.maxMs !== undefined ? { maxMs: round2(clampNum(item.maxMs, 0, 60000, 0)) } : {}),
        ...(item.meanMs !== undefined ? { meanMs: round2(clampNum(item.meanMs, 0, 60000, 0)) } : {}),
        ...(item.avgMs !== undefined ? { avgMs: round2(clampNum(item.avgMs, 0, 60000, 0)) } : {}),
        ...(item.calls !== undefined ? { calls: clampInt(item.calls, 0, 1000000, 0) } : {}),
      });
    }
    return out;
  }
  if (isPlainObject(raw)) {
    for (const [k, v] of Object.entries(raw)) {
      if (out.length >= 16) break;
      const name = sanitizeStr(k, 64);
      if (!name) continue;
      if (isPlainObject(v)) {
        out.push({
          name,
          ms: round2(clampNum(v.ms ?? v.p95Ms ?? v.maxMs ?? v.meanMs ?? v.avgMs ?? 0, 0, 60000, 0)),
          ...(v.p95Ms !== undefined ? { p95Ms: round2(clampNum(v.p95Ms, 0, 60000, 0)) } : {}),
          ...(v.maxMs !== undefined ? { maxMs: round2(clampNum(v.maxMs, 0, 60000, 0)) } : {}),
          ...(v.meanMs !== undefined ? { meanMs: round2(clampNum(v.meanMs, 0, 60000, 0)) } : {}),
        });
      } else {
        out.push({ name, ms: round2(clampNum(v, 0, 60000, 0)) });
      }
    }
  }
  return out;
}

function sanitizeSkipEvents(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (let i = 0; i < raw.length && out.length < 32; i++) {
    const ev = raw[i];
    if (!isPlainObject(ev)) continue;
    const entry = {
      tRelMs: clampInt(ev.tRelMs ?? ev.t ?? 0, 0, 86400000, 0),
      cause: sanitizeStr(ev.cause || ev.why || ev.kind || 'skip', 240) || 'skip',
      handedMs: round2(clampNum(ev.handedMs ?? ev.handoverMs ?? 0, 0, 60000, 0)),
      shownMs: round2(clampNum(ev.shownMs ?? ev.lateMs ?? 0, 0, 60000, 0)),
      clockMs: round2(clampNum(ev.clockMs ?? ev.ms ?? 0, 0, 60000, 0)),
      refreshes: clampInt(ev.refreshes ?? ev.n ?? 1, 0, 1000, 1),
    };
    if (Array.isArray(ev.kinds)) {
      entry.kinds = sanitizeStringArray(ev.kinds, 8, 32);
    } else if (ev.kind) {
      entry.kinds = [sanitizeStr(ev.kind, 32)].filter(Boolean);
    }
    out.push(entry);
  }
  return out;
}

function sanitizeTrace(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (let i = 0; i < raw.length && out.length < 128; i++) {
    const step = raw[i];
    if (!isPlainObject(step)) continue;
    const op = sanitizeStr(step.op || step.action || '', 32);
    if (!op) continue;
    const clean = {
      op,
      t: clampInt(step.t ?? 0, 0, 86400000, 0),
      dt: clampInt(step.dt ?? 0, 0, 600000, 0),
    };
    for (const numKey of ['x0', 'y0', 'x1', 'y1', 'x', 'y', 'dx', 'dy', 'from', 'to']) {
      if (step[numKey] !== undefined && Number.isFinite(Number(step[numKey]))) {
        clean[numKey] = Math.round(clampNum(step[numKey], -100000, 100000, 0) * 10000) / 10000;
      }
    }
    for (const boolKey of ['flick', 'ctrlKey']) {
      if (step[boolKey] !== undefined) clean[boolKey] = !!step[boolKey];
    }
    for (const strKey of ['ptr', 'cutId', 'param', 'value', 'note']) {
      if (step[strKey] !== undefined) {
        const sv = sanitizeStr(step[strKey], 64);
        if (sv) clean[strKey] = sv;
      }
    }
    out.push(clean);
  }
  return out;
}

const GRADE_RANK = { sharp: 0, soft: 1, blurry: 2 };

function sanitizePopEvents(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (let i = 0; i < raw.length && out.length < 32; i++) {
    const ev = raw[i];
    if (!isPlainObject(ev)) continue;
    out.push({
      tRelMs: clampInt(ev.tRelMs ?? ev.t ?? 0, 0, 86400000, 0),
      ...(ev.ts !== undefined ? { ts: clampInt(ev.ts, 0, 9999999999999, 0) } : {}),
      kind: sanitizeStr(ev.kind || 'visual-jump', 48) || 'visual-jump',
      score: round2(clampNum(ev.score ?? 0, 0, 100, 0)),
      thresh: round2(clampNum(ev.thresh ?? 0, 0, 100, 0)),
      dL: round2(clampNum(ev.dL ?? 0, 0, 10, 0)),
      dHF: round2(clampNum(ev.dHF ?? 0, 0, 10, 0)),
      dFine: round2(clampNum(ev.dFine ?? 0, 0, 10, 0)),
      speedPx: round1(clampNum(ev.speedPx ?? 0, 0, 100000, 0)),
      ...(ev.ppt !== null && ev.ppt !== undefined ? { ppt: round2(clampNum(ev.ppt, 0, 1000, 0)) } : {}),
      ...(ev.tier !== undefined ? { tier: clampInt(ev.tier, -10, 100, 0) } : {}),
      ...(ev.abrupt ? { abrupt: true } : {}),
    });
  }
  return out;
}

function sanitizeNearMissPops(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (let i = 0; i < raw.length && out.length < 16; i++) {
    const ev = raw[i];
    if (!isPlainObject(ev)) continue;
    out.push({
      tRelMs: clampInt(ev.tRelMs ?? ev.t ?? 0, 0, 86400000, 0),
      ...(ev.ts !== undefined ? { ts: clampInt(ev.ts, 0, 9999999999999, 0) } : {}),
      kind: sanitizeStr(ev.kind || 'visual-jump', 48) || 'visual-jump',
      score: round2(clampNum(ev.score ?? 0, 0, 100, 0)),
      thresh: round2(clampNum(ev.thresh ?? 0, 0, 100, 0)),
      dL: round2(clampNum(ev.dL ?? 0, 0, 10, 0)),
      dHF: round2(clampNum(ev.dHF ?? 0, 0, 10, 0)),
      dFine: round2(clampNum(ev.dFine ?? 0, 0, 10, 0)),
      speedPx: round1(clampNum(ev.speedPx ?? 0, 0, 100000, 0)),
      suppressed: !!ev.suppressed,
      reason: sanitizeStr(ev.reason || '', 32),
    });
  }
  return out;
}

function sanitizeTierEvents(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (let i = 0; i < raw.length && out.length < 32; i++) {
    const ev = raw[i];
    if (!isPlainObject(ev)) continue;
    out.push({
      tRelMs: clampInt(ev.tRelMs ?? ev.t ?? 0, 0, 86400000, 0),
      ...(ev.ts !== undefined ? { ts: clampInt(ev.ts, 0, 9999999999999, 0) } : {}),
      kind: sanitizeStr(ev.kind || 'tier', 32) || 'tier',
      fromTier: ev.fromTier !== null && ev.fromTier !== undefined ? clampInt(ev.fromTier, -10, 100, 0) : null,
      toTier: ev.toTier !== null && ev.toTier !== undefined ? clampInt(ev.toTier, -10, 100, 0) : null,
      reason: sanitizeStr(ev.reason || '', 48),
      mode: sanitizeStr(ev.mode || '', 24),
      detail: sanitizeStr(ev.detail || '', 64),
      dyeRes: clampInt(ev.dyeRes ?? 0, 0, 32768, 0),
      drsScale: round2(clampNum(ev.drsScale ?? 1, 0.05, 4, 1)),
      canvasPx: sanitizeStr(ev.canvasPx || '', 32),
      childActive: !!ev.childActive,
    });
  }
  return out;
}

function sanitizeGrade(val, fallback = '') {
  const s = sanitizeStr(val || '', 16).toLowerCase();
  if (s === 'sharp' || s === 'soft' || s === 'blurry') return s;
  return fallback;
}

function sanitizeGhostGrade(val, ghostMax = 0) {
  const s = sanitizeStr(val || '', 16).toLowerCase();
  if (s === 'none' || s === 'mild' || s === 'moderate' || s === 'severe') return s;
  if (ghostMax >= 0.70) return 'severe';
  if (ghostMax >= 0.40) return 'moderate';
  if (ghostMax >= 0.15) return 'mild';
  if (ghostMax > 0) return 'none';
  return '';
}

function sanitizeAnomalies(raw, cap = 24) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (let i = 0; i < raw.length && out.length < cap; i++) {
    const an = raw[i];
    if (!isPlainObject(an)) continue;
    const kind = sanitizeStr(an.kind || 'anomaly', 48);
    if (!kind) continue;
    const severity = sanitizeStr(an.severity || 'medium', 16) || 'medium';
    const clean = {
      tRelMs: clampInt(an.tRelMs ?? an.t ?? 0, 0, 86400000, 0),
      ...(an.ts !== undefined ? { ts: clampInt(an.ts, 0, 9999999999999, 0) } : {}),
      kind,
      severity,
    };
    const numFields = [
      'ppt', 'simPpt', 'ghostMax', 'stepPx', 'copies', 'velPxPerSec', 'drawHz',
      'centerBlurRatio', 'centerSharpness', 'edgeSharpness', 'lumaMean', 'lumaStd',
      'prevLumaStd', 'blackFrac', 'whiteFrac', 'flatFrac', 'seamScore', 'ms',
      'tierChanges', 'durationMs', 'code',
    ];
    for (const nf of numFields) {
      if (an[nf] !== null && an[nf] !== undefined && Number.isFinite(Number(an[nf]))) {
        clean[nf] = round3(clampNum(an[nf], -1000000, 10000000, 0));
      }
    }
    for (const sf of ['source', 'reportedGrade']) {
      if (an[sf]) {
        const sv = sanitizeStr(an[sf], 48);
        if (sv) clean[sf] = sv;
      }
    }
    out.push(clean);
  }
  return out;
}

const VALID_SWIPE_DIRS = new Set(['vert', 'horiz', 'diag']);
const VALID_SWIPE_OPS = new Set(['drag', 'paint', 'surface-drag']);

function swipeDirFromDelta(dx, dy) {
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  if (ady >= 2 * adx) return 'vert';
  if (adx >= 2 * ady) return 'horiz';
  return 'diag';
}

function swipeAngleDeg(dx, dy) {
  const raw = Math.atan2(dy, dx) * (180 / Math.PI);
  return Math.round(((raw % 360) + 360) % 360);
}

export function sanitizeSwipes(rawSwipes, rawTrace = [], epCtx = {}) {
  const out = [];
  const epTs = Number(epCtx.ts) || 0;
  const epStartTs = Number(epCtx.episode_start_ts) || 0;
  const computeSwipeTs = (tRel) => {
    if (epStartTs > 0 && epTs > 0) return Math.min(epTs, epStartTs + tRel);
    return epTs;
  };
  const baseFields = {
    ts: epTs,
    device_id: epCtx.device_id || '',
    sig: epCtx.sig || '',
    kind: epCtx.kind || '',
    print: epCtx.print || '',
    chart: epCtx.chart || '',
    mode: epCtx.mode || '',
  };

  if (Array.isArray(rawSwipes) && rawSwipes.length > 0) {
    for (let i = 0; i < rawSwipes.length && out.length < 24; i++) {
      const s = rawSwipes[i];
      if (!isPlainObject(s)) continue;
      const op = VALID_SWIPE_OPS.has(String(s.op || 'drag')) ? String(s.op || 'drag') : 'drag';
      const target = sanitizeStr(s.target || (op === 'surface-drag' ? 'surface' : 'pattern'), 16) || 'pattern';
      const x0 = round3(clampNum(s.x0 ?? 0, 0, 1, 0));
      const y0 = round3(clampNum(s.y0 ?? 0, 0, 1, 0));
      const x1 = round3(clampNum(s.x1 ?? x0, 0, 1, x0));
      const y1 = round3(clampNum(s.y1 ?? y0, 0, 1, y0));
      const dx = x1 - x0;
      const dy = y1 - y0;
      const straightDist = Math.hypot(dx, dy);
      const dist = round3(clampNum(s.dist ?? straightDist, 0, 10, straightDist));
      const pathLen = round3(clampNum(s.pathLen ?? s.path_len ?? dist, dist, 100, dist));
      const straightness = round3(clampNum(
        s.straightness ?? (pathLen > 1e-4 ? Math.min(1, dist / pathLen) : 1),
        0,
        1,
        1
      ));
      const dtMs = clampInt(s.dt ?? s.dtMs ?? s.dt_ms ?? 0, 0, 86400000, 0);
      const coastMs = clampInt(s.coastMs ?? s.coast_ms ?? 0, 0, 86400000, 0);
      const tRelMs = clampInt(s.t ?? s.tRelMs ?? s.t_rel_ms ?? 0, 0, 86400000, 0);
      const dirRaw = sanitizeStr(s.dir || '', 8).toLowerCase();
      const dir = VALID_SWIPE_DIRS.has(dirRaw) ? dirRaw : swipeDirFromDelta(dx, dy);
      const angleDeg = Math.round(clampNum(s.angleDeg ?? s.angle_deg ?? swipeAngleDeg(dx, dy), 0, 360, 0));
      const vMeanFallback = dtMs > 0 ? dist / (dtMs / 1000) : 0;
      const ffRaw = s.firstFrameMs ?? s.first_frame_ms;
      const firstFrameMs = ffRaw !== null && ffRaw !== undefined && Number.isFinite(Number(ffRaw))
        ? round1(clampNum(ffRaw, 0, 10000, 0))
        : null;

      out.push({
        ...baseFields,
        ts: computeSwipeTs(tRelMs),
        op,
        target,
        t_rel_ms: tRelMs,
        dt_ms: dtMs,
        coast_ms: coastMs,
        x0,
        y0,
        x1,
        y1,
        dist,
        path_len: pathLen,
        straightness,
        angle_deg: angleDeg,
        dir,
        flick: s.flick ? 1 : 0,
        ptr: sanitizeStr(s.ptr || 'touch', 16) || 'touch',
        fingers: clampInt(s.fingers ?? 1, 1, 10, 1),
        v_mean: round3(clampNum(s.vMean ?? s.v_mean ?? vMeanFallback, 0, 1000, vMeanFallback)),
        v_release: round3(clampNum(s.vRelease ?? s.v_release ?? 0, 0, 1000, 0)),
        v_peak_px: round1(clampNum(s.vPeakPx ?? s.v_peak_px ?? 0, 0, 200000, 0)),
        step_max_px: round1(clampNum(s.stepMaxPx ?? s.step_max_px ?? 0, 0, 20000, 0)),
        frames: clampInt(s.frames ?? 0, 0, 1000000, 0),
        skips: clampInt(s.skips ?? 0, 0, 1000000, 0),
        pops: clampInt(s.pops ?? 0, 0, 100000, 0),
        tier_changes: clampInt(s.tierChanges ?? s.tier_changes ?? 0, 0, 10000, 0),
        ghost_max: round3(clampNum(s.ghostMax ?? s.ghost_max ?? 0, 0, 10, 0)),
        first_frame_ms: firstFrameMs,
        handed_max_ms: round2(clampNum(s.handedMaxMs ?? s.handed_max_ms ?? 0, 0, 100000, 0)),
        surrogate: s.surrogate ? 1 : 0,
        backfilled: 0,
      });
    }
    return out;
  }

  // Fallback extraction from trace steps for payloads without raw.swipes.
  if (!Array.isArray(rawTrace) || rawTrace.length === 0) return out;
  const drags = [];
  for (let i = 0; i < rawTrace.length && drags.length < 24; i++) {
    const st = rawTrace[i];
    if (!isPlainObject(st) || !VALID_SWIPE_OPS.has(String(st.op || ''))) continue;
    const x0 = round3(clampNum(st.x0 ?? 0, 0, 1, 0));
    const y0 = round3(clampNum(st.y0 ?? 0, 0, 1, 0));
    const x1 = round3(clampNum(st.x1 ?? x0, 0, 1, x0));
    const y1 = round3(clampNum(st.y1 ?? y0, 0, 1, y0));
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = round3(Math.hypot(dx, dy));
    if (!st.flick && dist < 0.012) continue;
    drags.push({ st, x0, y0, x1, y1, dx, dy, dist });
  }
  const singleDrag = drags.length === 1;
  for (const d of drags) {
    const dtMs = clampInt(d.st.dt ?? 0, 0, 86400000, 0);
    const tRelMs = clampInt(d.st.t ?? 0, 0, 86400000, 0);
    const vMean = dtMs > 0 ? round3(d.dist / (dtMs / 1000)) : 0;
    out.push({
      ...baseFields,
      ts: computeSwipeTs(tRelMs),
      op: d.st.op,
      target: d.st.op === 'surface-drag' ? 'surface' : 'pattern',
      t_rel_ms: tRelMs,
      dt_ms: dtMs,
      coast_ms: 0,
      x0: d.x0,
      y0: d.y0,
      x1: d.x1,
      y1: d.y1,
      dist: d.dist,
      path_len: d.dist,
      straightness: 1,
      angle_deg: swipeAngleDeg(d.dx, d.dy),
      dir: swipeDirFromDelta(d.dx, d.dy),
      flick: d.st.flick ? 1 : 0,
      ptr: sanitizeStr(d.st.ptr || 'touch', 16) || 'touch',
      fingers: 1,
      v_mean: vMean,
      v_release: 0,
      v_peak_px: 0,
      step_max_px: 0,
      frames: singleDrag ? clampInt(epCtx.frames ?? 0, 0, 1000000, 0) : 0,
      skips: singleDrag ? clampInt(epCtx.skips ?? 0, 0, 1000000, 0) : 0,
      pops: singleDrag ? clampInt(epCtx.pops ?? 0, 0, 100000, 0) : 0,
      tier_changes: singleDrag ? clampInt(epCtx.tier_changes ?? 0, 0, 10000, 0) : 0,
      ghost_max: singleDrag ? round3(clampNum(epCtx.ghost_max ?? 0, 0, 10, 0)) : 0,
      first_frame_ms: null,
      handed_max_ms: singleDrag ? round2(clampNum(epCtx.handover_max_ms ?? 0, 0, 100000, 0)) : 0,
      surrogate: 0,
      backfilled: 1,
    });
  }
  return out;
}

function normalizeSingleEpisode(raw, ctx = {}) {
  if (!isPlainObject(raw)) {
    return { error: 'episode must be a JSON object' };
  }
  if (raw.skips === undefined) {
    return { error: 'missing skips' };
  }
  const skips = parseNonNegNumber(raw.skips);
  if (skips === null) {
    return { error: 'skips must be a non-negative number' };
  }
  let frames = 0;
  if (raw.frames !== undefined) {
    const parsedFrames = parseNonNegNumber(raw.frames);
    if (parsedFrames === null) {
      return { error: 'frames must be a non-negative number' };
    }
    frames = Math.round(parsedFrames);
  }

  const receivedAt = Number.isFinite(ctx.now) ? Math.round(ctx.now) : Date.now();
  const ts = clampInt(raw.ts, 1, 9999999999999, receivedAt);
  const durationMs = clampInt(raw.durationMs ?? raw.duration_ms ?? 0, 0, 86400000, 0);
  const episodeStartTs = clampInt(
    raw.episodeStartTs ?? raw.episode_start_ts ?? (ts > durationMs ? ts - durationMs : ts),
    0,
    9999999999999,
    ts > durationMs ? ts - durationMs : ts
  );

  const fidRaw = isPlainObject(raw.fidelity) ? raw.fidelity : {};
  const pops = clampInt(raw.pops ?? 0, 0, 1000000, 0);
  const totalPops = clampInt(raw.totalPops ?? raw.total_pops ?? pops, 0, 100000000, pops);
  const popReadbacks = clampInt(raw.popReadbacks ?? raw.pop_readbacks ?? fidRaw.readbacks ?? 0, 0, 100000000, 0);
  const popEvents = sanitizePopEvents(raw.popEvents ?? raw.pop_events);
  const nearMissPops = sanitizeNearMissPops(raw.nearMissPops ?? raw.near_miss_pops ?? fidRaw.nearMissPops);
  const tierEvents = sanitizeTierEvents(raw.tierEvents ?? raw.tier_events);
  const tierVal = clampInt(raw.tier ?? 0, -10, 100, 0);
  let tierMin = clampInt(raw.tierMin ?? raw.tier_min ?? tierVal, -10, 100, tierVal);
  let tierMax = clampInt(raw.tierMax ?? raw.tier_max ?? tierVal, -10, 100, tierVal);
  for (const te of tierEvents) {
    if (te.fromTier !== null) {
      if (te.fromTier < tierMin) tierMin = te.fromTier;
      if (te.fromTier > tierMax) tierMax = te.fromTier;
    }
    if (te.toTier !== null) {
      if (te.toTier < tierMin) tierMin = te.toTier;
      if (te.toTier > tierMax) tierMax = te.toTier;
    }
  }
  const tierChanges = clampInt(raw.tierChanges ?? raw.tier_changes ?? tierEvents.length, 0, 10000, tierEvents.length);
  const maxPopScoreRaw = Math.max(
    Number(raw.maxPopScore ?? raw.max_pop_score ?? fidRaw.maxScore ?? 0) || 0,
    ...popEvents.map((p) => p.score || 0),
    ...nearMissPops.map((n) => n.score || 0)
  );
  const maxPopScore = Math.round(clampNum(maxPopScoreRaw, 0, 100, 0) * 1000) / 1000;
  const fidGrade = sanitizeGrade(raw.fidGrade ?? raw.fid_grade ?? fidRaw.grade, '');
  const fidWorstGrade = sanitizeGrade(raw.fidWorstGrade ?? raw.fid_worst_grade ?? fidRaw.worstGrade ?? fidGrade, fidGrade);
  const rawPpt = raw.fidPpt ?? raw.fid_ppt ?? fidRaw.ppt;
  const fidPpt = rawPpt !== null && rawPpt !== undefined && Number.isFinite(Number(rawPpt)) && Number(rawPpt) > 0
    ? round2(clampNum(rawPpt, 0, 1000, 0))
    : null;
  const rawWorstPpt = raw.fidWorstPpt ?? raw.fid_worst_ppt ?? fidRaw.worstPpt ?? fidPpt;
  const fidWorstPpt = rawWorstPpt !== null && rawWorstPpt !== undefined && Number.isFinite(Number(rawWorstPpt)) && Number(rawWorstPpt) > 0
    ? round2(clampNum(rawWorstPpt, 0, 1000, 0))
    : fidPpt;
  const dyeRes = clampInt(raw.dyeRes ?? raw.dye_res ?? fidRaw.dyeRes ?? 0, 0, 32768, 0);
  const simRes = clampInt(raw.simRes ?? raw.sim_res ?? fidRaw.simRes ?? 0, 0, 32768, 0);
  const drsScale = round2(clampNum(raw.drsScale ?? raw.drs_scale ?? fidRaw.drsScale ?? 1, 0.05, 4, 1));
  const childActive = (raw.childActive ?? raw.child_active ?? fidRaw.childActive) ? 1 : 0;
  const gpuReady = (raw.gpuReady ?? raw.gpu_ready ?? fidRaw.gpuReady) ? 1 : 0;
  const fidSource = sanitizeStr(raw.fidSource ?? raw.fid_source ?? fidRaw.source ?? '', 32);
  const canvasPx = sanitizeStr(raw.canvasPx ?? raw.canvas_px ?? fidRaw.canvasPx ?? '', 32);
  const displayFilter = sanitizeStr(raw.displayFilter ?? raw.display_filter ?? fidRaw.displayFilter ?? '', 16);
  const bloomLevels = clampInt(raw.bloomLevels ?? raw.bloom_levels ?? fidRaw.bloomLevels ?? 0, 0, 16, 0);
  const rawSimPpt = raw.simPpt ?? raw.sim_ppt ?? fidRaw.simPpt;
  const simPpt = rawSimPpt !== null && rawSimPpt !== undefined && Number.isFinite(Number(rawSimPpt)) && Number(rawSimPpt) > 0
    ? round2(clampNum(rawSimPpt, 0, 1000, 0))
    : null;
  const fidGhostRaw = isPlainObject(fidRaw.ghost) ? fidRaw.ghost : {};
  const fidSpatialRaw = isPlainObject(fidRaw.spatial) ? fidRaw.spatial : {};
  const ghostMax = round3(clampNum(
    raw.ghostMax ?? raw.ghost_max ?? fidRaw.ghostMax ?? fidGhostRaw.maxScore ?? 0,
    0, 10, 0
  ));
  const ghostGrade = sanitizeGhostGrade(
    raw.ghostGrade ?? raw.ghost_grade ?? fidRaw.ghostGrade ?? fidGhostRaw.grade,
    ghostMax
  );
  const ghostStepPx = round2(clampNum(
    raw.ghostStepPx ?? raw.ghost_step_px ?? fidRaw.ghostStepPx ?? fidGhostRaw.stepPx ?? 0,
    0, 5000, 0
  ));
  const ghostCopies = round2(clampNum(
    raw.ghostCopies ?? raw.ghost_copies ?? fidRaw.ghostCopies ?? fidGhostRaw.copies ?? 1,
    0, 100, 1
  ));
  const mprtBlurPx = round2(clampNum(
    raw.mprtBlurPx ?? raw.mprt_blur_px ?? fidRaw.mprtBlurPx ?? fidGhostRaw.mprtBlurPx ?? 0,
    0, 5000, 0
  ));
  const scrollVelPx = round1(clampNum(
    raw.scrollVelPx ?? raw.scroll_vel_px ?? fidRaw.scrollVelPx ?? fidGhostRaw.scrollVelPx ?? 0,
    0, 1000000, 0
  ));
  const shutterCoveredPct = round1(clampNum(
    raw.shutterCoveredPct ?? raw.shutter_covered_pct ?? fidRaw.shutterCoveredPct ?? fidGhostRaw.shutterCoveredPct ?? 100,
    0, 100, 100
  ));
  const imgSharpness = round3(clampNum(
    raw.imgSharpness ?? raw.img_sharpness ?? fidRaw.imgSharpness ?? fidSpatialRaw.imgSharpness ?? 0,
    0, 100, 0
  ));
  const centerSharpness = round3(clampNum(
    raw.centerSharpness ?? raw.center_sharpness ?? fidRaw.centerSharpness ?? fidSpatialRaw.centerSharpness ?? 0,
    0, 100, 0
  ));
  const edgeSharpness = round3(clampNum(
    raw.edgeSharpness ?? raw.edge_sharpness ?? fidRaw.edgeSharpness ?? fidSpatialRaw.edgeSharpness ?? 0,
    0, 100, 0
  ));
  const centerBlurRatio = round3(clampNum(
    raw.centerBlurRatio ?? raw.center_blur_ratio ?? fidRaw.centerBlurRatio ?? fidSpatialRaw.centerBlurRatio ?? 1,
    0, 100, 1
  ));
  const lumaMean = round3(clampNum(
    raw.lumaMean ?? raw.luma_mean ?? fidRaw.lumaMean ?? fidSpatialRaw.lumaMean ?? 0,
    0, 1, 0
  ));
  const lumaStd = round3(clampNum(
    raw.lumaStd ?? raw.luma_std ?? fidRaw.lumaStd ?? fidSpatialRaw.lumaStd ?? 0,
    0, 1, 0
  ));
  const flatFrac = round3(clampNum(
    raw.flatFrac ?? raw.flat_frac ?? fidRaw.flatFrac ?? fidSpatialRaw.flatFrac ?? 0,
    0, 1, 0
  ));
  const whiteFrac = round3(clampNum(
    raw.whiteFrac ?? raw.white_frac ?? fidRaw.whiteFrac ?? fidSpatialRaw.whiteFrac ?? 0,
    0, 1, 0
  ));
  const blackFrac = round3(clampNum(
    raw.blackFrac ?? raw.black_frac ?? fidRaw.blackFrac ?? fidSpatialRaw.blackFrac ?? 0,
    0, 1, 0
  ));
  const seamScore = round3(clampNum(
    raw.seamScore ?? raw.seam_score ?? fidRaw.seamScore ?? fidSpatialRaw.seamScore ?? 0,
    0, 10, 0
  ));
  const blankFrames = clampInt(
    raw.blankFrames ?? raw.blank_frames ?? fidRaw.blankFrames ?? 0,
    0, 1000000, 0
  );
  const viewSwitchMs = round1(clampNum(
    raw.viewSwitchMs ?? raw.view_switch_ms ?? fidRaw.viewSwitchMs ?? 0,
    0, 600000, 0
  ));
  const anomalies = sanitizeAnomalies(raw.anomalies ?? fidRaw.anomalies);
  const anomalyCount = Math.max(
    anomalies.length,
    clampInt(raw.anomalyCount ?? raw.anomaly_count ?? fidRaw.anomalyCount ?? anomalies.length, 0, 10000, anomalies.length)
  );
  const cleanFidelity = {
    grade: fidGrade || 'sharp',
    worstGrade: fidWorstGrade || fidGrade || 'sharp',
    ppt: fidPpt,
    worstPpt: fidWorstPpt,
    simPpt,
    simRes,
    dyeRes,
    drsScale,
    childActive: !!childActive,
    childSpan: round2(clampNum(fidRaw.childSpan ?? 0, 0, 100, 0)),
    childBlend: round2(clampNum(fidRaw.childBlend ?? 0, 0, 2, 0)),
    gpuReady: !!gpuReady,
    source: fidSource,
    canvasPx,
    displayFilter,
    bloomLevels,
    readbacks: popReadbacks,
    maxScore: maxPopScore,
    maxDL: round2(clampNum(raw.maxPopDL ?? fidRaw.maxDL ?? 0, 0, 10, 0)),
    maxDHF: round2(clampNum(raw.maxPopDHF ?? fidRaw.maxDHF ?? 0, 0, 10, 0)),
    maxDFine: round2(clampNum(raw.maxPopDFine ?? fidRaw.maxDFine ?? 0, 0, 10, 0)),
    ghostMax,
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
  const diagRaw = isPlainObject(raw.diagnostics) ? raw.diagnostics : {};
  const cleanDiagnostics = {
    govMode: sanitizeStr(diagRaw.govMode || '', 24),
    govReason: sanitizeStr(diagRaw.govReason || '', 48),
    govLatched: !!diagRaw.govLatched,
    govGpuClass: sanitizeStr(diagRaw.govGpuClass || '', 24),
    recentGpuSkipPct: round2(clampNum(diagRaw.recentGpuSkipPct ?? 0, 0, 100, 0)),
    pacerDiv: clampInt(raw.pacerDiv ?? diagRaw.pacerDiv ?? 1, 1, 16, 1),
    drawHz: round1(clampNum(raw.drawHz ?? diagRaw.drawHz ?? 60, 1, 1000, 60)),
    longTasks: clampInt(diagRaw.longTasks ?? 0, 0, 100000, 0),
    maxLongTaskMs: round1(clampNum(diagRaw.maxLongTaskMs ?? 0, 0, 60000, 0)),
    jsErrors: clampInt(diagRaw.jsErrors ?? 0, 0, 100000, 0),
  };

  const devObj = isPlainObject(raw.device) ? raw.device : {};
  const ua = sanitizeStr(devObj.ua || raw.ua || ctx.userAgent || '', 300);
  const model = sanitizeStr(devObj.model || raw.model || '', 64);
  const { os, browser } = parseUserAgent(ua, devObj);
  const touch = !!(devObj.touch ?? raw.touch);
  const hasClassSignal = !!(devObj.deviceClass || raw.deviceClass || devObj.touch !== undefined || raw.touch !== undefined || ua);
  const deviceClass = sanitizeStr(
    devObj.deviceClass || raw.deviceClass || (touch ? 'tablet' : (hasClassSignal ? 'desktop' : '')),
    32
  );
  const gpu = sanitizeStr(devObj.gpu || raw.gpu || '', 160);
  const vp = sanitizeStr(devObj.vp || raw.vp || '', 32);
  const dpr = round2(clampNum(devObj.dpr ?? raw.dpr ?? 0, 0, 10, 0));

  const hasAutoNameSignal = !!(
    raw.autoName || devObj.autoName || raw.deviceName || devObj.deviceName ||
    model || (os && os !== 'Unknown') || (browser && browser !== 'Unknown') || gpu || vp
  );
  const explicitName = sanitizeStr(raw.deviceName || devObj.deviceName || '', 120);
  const explicitAutoName = sanitizeStr(raw.autoName || devObj.autoName || '', 120);
  const autoName = explicitName || explicitAutoName || (hasAutoNameSignal
    ? deriveAutoName({ deviceClass: deviceClass || 'desktop', os, browser, gpu, model, vp })
    : '');

  const deviceName = explicitName || autoName;

  const explicitDeviceId = sanitizeStr(raw.deviceId || devObj.deviceId || devObj.id || '', 128);
  const deviceId = explicitDeviceId || computeFallbackDeviceId({
    deviceClass: deviceClass || 'desktop',
    os,
    browser,
    gpu,
    vp,
    dpr: dpr || 1,
  });

  const reqOrigin = sanitizeStr(ctx.origin || '', 240);
  const origin = sanitizeStr(raw.origin || reqOrigin || '', 240);
  const host = classifyHost(raw.host, origin);
  const app = classifyApp(raw.app, raw.pagePath || raw.pathname || origin);

  const actions = sanitizeStringArray(raw.actions, 32, 48);
  const primaryAction = sanitizeStr(
    raw.primaryAction || raw.primary_action || actions[0] || (raw.playing ? 'play' : ''),
    64
  );

  const handoverMaxMs = round2(clampNum(
    raw.handoverMaxMs ?? raw.maxHandoverMs ?? raw.handover_max_ms ?? 0,
    0, 60000, 0
  ));
  const handoverUsualMs = round2(clampNum(
    raw.handoverUsualMs ?? raw.handover_usual_ms ?? 0,
    0, 60000, 0
  ));
  const frameWorkUsualMs = round2(clampNum(
    raw.frameWorkUsualMs ?? raw.frame_work_usual_ms ?? 0,
    0, 60000, 0
  ));
  const frameWorkMaxMs = round2(clampNum(
    raw.frameWorkMaxMs ?? raw.frame_work_max_ms ?? 0,
    0, 60000, 0
  ));
  const intervalP50Ms = round2(clampNum(raw.intervalP50Ms ?? raw.interval_p50_ms ?? 0, 0, 60000, 0));
  const intervalP95Ms = round2(clampNum(raw.intervalP95Ms ?? raw.interval_p95_ms ?? 0, 0, 60000, 0));
  const intervalP99Ms = round2(clampNum(raw.intervalP99Ms ?? raw.interval_p99_ms ?? 0, 0, 60000, 0));
  const intervalWorstMs = round2(clampNum(raw.intervalWorstMs ?? raw.interval_worst_ms ?? 0, 0, 60000, 0));
  const shownLatencyMs = round2(clampNum(raw.shownLatencyMs ?? raw.shown_latency_ms ?? 0, 0, 60000, 0));
  const maxShownLateMs = round2(clampNum(raw.maxShownLateMs ?? raw.max_shown_late_ms ?? 0, 0, 60000, 0));

  const startUrlHash = sanitizeHash(raw.startUrlHash ?? raw.start_url_hash ?? raw.url ?? '', 1024);
  const urlHash = sanitizeHash(raw.urlHash ?? raw.url_hash ?? raw.url ?? raw.startUrlHash ?? '', 1024);
  const cleanTrace = sanitizeTrace(raw.trace);
  const sigStr = sanitizeStr(raw.sig ?? '', 64);
  const kindStr = sanitizeStr(raw.kind ?? '', 32);
  const printStr = sanitizeStr(raw.print ?? '', 64);
  const chartStr = sanitizeStr(raw.chart ?? '', 64);
  const modeStr = sanitizeStr(raw.mode ?? raw.fluidMode ?? '', 64);
  const cleanSwipes = sanitizeSwipes(raw.swipes, cleanTrace, {
    ts,
    episode_start_ts: episodeStartTs,
    device_id: deviceId,
    sig: sigStr,
    kind: kindStr,
    print: printStr,
    chart: chartStr,
    mode: modeStr,
    frames,
    skips: Math.round(skips),
    pops,
    tier_changes: tierChanges,
    ghost_max: ghostMax,
    handover_max_ms: handoverMaxMs,
  });

  const cleanDevice = {
    deviceId,
    deviceName,
    autoName,
    deviceClass: deviceClass || 'desktop',
    os,
    browser,
    gpu,
    vp,
    dpr: dpr || 1,
    touch,
    ...(model ? { model } : {}),
    ...(ua ? { ua } : {}),
  };

  return {
    episode: {
      ts,
      received_at: receivedAt,
      episode_start_ts: episodeStartTs,
      duration_ms: durationMs,
      session_id: sanitizeStr(raw.sessionId ?? raw.session_id ?? '', 128),
      device_id: deviceId,
      device_name: deviceName,
      host,
      origin,
      app,
      build_id: sanitizeStr(raw.buildId ?? raw.build_id ?? '', 48),
      mark_face: sanitizeStr(raw.markFace ?? raw.mark_face ?? '', 120),
      pacer_div: cleanDiagnostics.pacerDiv,
      draw_hz: cleanDiagnostics.drawHz,
      reason: sanitizeStr(raw.reason ?? 'auto', 64) || 'auto',
      sig: sigStr,
      kind: kindStr,
      print: printStr,
      chart: chartStr,
      mode: modeStr,
      jets_look: sanitizeStr(raw.jetsLook ?? raw.jets_look ?? '', 64),
      zoom: round2(clampNum(raw.zoom ?? 1, 0.001, 10000, 1)),
      tier: tierVal,
      tier_min: tierMin,
      tier_max: tierMax,
      tier_changes: tierChanges,
      toy: raw.toy ? 1 : 0,
      decomposing: (raw.decomposing ?? raw.dec) ? 1 : 0,
      playing: raw.playing ? 1 : 0,
      start_url_hash: startUrlHash,
      url_hash: urlHash,
      frames,
      skips: Math.round(skips),
      total_skips: clampInt(raw.totalSkips ?? raw.total_skips ?? skips, 0, 100000000, Math.round(skips)),
      pops,
      total_pops: totalPops,
      pop_readbacks: popReadbacks,
      max_pop_score: maxPopScore,
      fid_grade: fidGrade,
      fid_worst_grade: fidWorstGrade,
      fid_ppt: fidPpt,
      fid_worst_ppt: fidWorstPpt,
      dye_res: dyeRes,
      sim_res: simRes,
      drs_scale: drsScale,
      child_active: childActive,
      gpu_ready: gpuReady,
      fid_source: fidSource,
      canvas_px: canvasPx,
      display_filter: displayFilter,
      bloom_levels: bloomLevels,
      by_method: sanitizeStr(raw.by ?? raw.byMethod ?? raw.by_method ?? '', 32),
      fps: round1(clampNum(raw.fps ?? 0, 0, 1000, 0)),
      hz: clampInt(raw.hz ?? 60, 0, 1000, 60),
      slow_frames: clampInt(raw.slowFrames ?? raw.slow_frames ?? 0, 0, 1000000, 0),
      handover_usual_ms: handoverUsualMs,
      handover_max_ms: handoverMaxMs,
      frame_work_usual_ms: frameWorkUsualMs,
      frame_work_max_ms: frameWorkMaxMs,
      interval_p50_ms: intervalP50Ms,
      interval_p95_ms: intervalP95Ms,
      interval_p99_ms: intervalP99Ms,
      interval_worst_ms: intervalWorstMs,
      shown_latency_ms: shownLatencyMs,
      max_shown_late_ms: maxShownLateMs,
      primary_action: primaryAction,
      actions_json: JSON.stringify(actions),
      causes_json: JSON.stringify(sanitizeCauses(raw.causes)),
      slow_notes_json: JSON.stringify(sanitizeStringArray(raw.slowNotes ?? raw.slow_notes, 16, 120)),
      top_stages_json: JSON.stringify(sanitizeTopStages(raw.topStages ?? raw.top_stages)),
      skip_events_json: JSON.stringify(sanitizeSkipEvents(raw.skipEvents ?? raw.skip_events)),
      pop_events_json: JSON.stringify(popEvents),
      near_miss_pops_json: JSON.stringify(nearMissPops),
      tier_events_json: JSON.stringify(tierEvents),
      fidelity_json: JSON.stringify(cleanFidelity),
      diagnostics_json: JSON.stringify(cleanDiagnostics),
      trace_json: JSON.stringify(cleanTrace),
      device_json: JSON.stringify(cleanDevice),
      ghost_max: ghostMax,
      ghost_grade: ghostGrade,
      ghost_step_px: ghostStepPx,
      ghost_copies: ghostCopies,
      mprt_blur_px: mprtBlurPx,
      scroll_vel_px: scrollVelPx,
      shutter_covered_pct: shutterCoveredPct,
      img_sharpness: imgSharpness,
      center_sharpness: centerSharpness,
      edge_sharpness: edgeSharpness,
      center_blur_ratio: centerBlurRatio,
      luma_mean: lumaMean,
      luma_std: lumaStd,
      flat_frac: flatFrac,
      white_frac: whiteFrac,
      black_frac: blackFrac,
      seam_score: seamScore,
      blank_frames: blankFrames,
      view_switch_ms: viewSwitchMs,
      anomaly_count: anomalyCount,
      anomalies_json: JSON.stringify(anomalies),
    },
    device: {
      device_id: deviceId,
      auto_name: autoName,
      device_class: deviceClass,
      os,
      browser,
      gpu,
      vp,
      dpr,
      ts,
      skips: Math.round(skips),
      pops,
    },
    swipes: cleanSwipes,
  };
}

export function normalizeIngestPayload(bodyText, ctx = {}) {
  if (!bodyText || typeof bodyText !== 'string' || !bodyText.trim()) {
    return { ok: false, status: 400, error: 'empty request body' };
  }
  let parsed;
  try {
    parsed = JSON.parse(bodyText);
  } catch {
    return { ok: false, status: 400, error: 'invalid JSON' };
  }
  if (!isPlainObject(parsed)) {
    return { ok: false, status: 400, error: 'payload must be a JSON object' };
  }

  let rawList;
  if ('episodes' in parsed) {
    if (!Array.isArray(parsed.episodes)) {
      return { ok: false, status: 400, error: 'episodes must be an array' };
    }
    if (parsed.episodes.length === 0) {
      return { ok: false, status: 400, error: 'episodes array must not be empty' };
    }
    rawList = parsed.episodes;
  } else {
    rawList = [parsed];
  }

  const items = [];
  for (let i = 0; i < rawList.length; i++) {
    const res = normalizeSingleEpisode(rawList[i], ctx);
    if (res.error) {
      return { ok: false, status: 400, error: `episode[${i}]: ${res.error}` };
    }
    items.push(res);
  }
  return { ok: true, items };
}

export function buildReproUrls({ id, startUrlHash, app }) {
  const ghBase = app === 'simple' ? GH_BASE_SIMPLE : GH_BASE_CUT;
  const cleanHash = sanitizeHash(startUrlHash || '', 1024);
  const ssHash = cleanHash.replace(/[^A-Za-z0-9_.=&/%-]/g, (ch) =>
    '%' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')
  );
  const suffix = id !== undefined && id !== null && id !== '' ? `repro=${id}` : '';
  const ghFrag = [cleanHash, suffix].filter(Boolean).join('&');
  const ssFrag = [ssHash, suffix].filter(Boolean).join('&');
  return {
    githubPages: ghFrag ? `${ghBase}#${ghFrag}` : ghBase,
    spacesheep: ssFrag ? `${SPACESHEEP_BASE}#${ssFrag}` : SPACESHEEP_BASE,
  };
}

export function computeRowMaxDelayMs(row) {
  return round2(Math.max(
    Number(row.handover_max_ms) || 0,
    Number(row.frame_work_max_ms) || 0,
    Number(row.interval_worst_ms) || 0,
    Number(row.max_shown_late_ms) || 0
  ));
}

export function rowToEpisode(row, deviceMap = null) {
  const devRow = deviceMap && row.device_id ? deviceMap.get(row.device_id) : null;
  const parsedDev = safeJsonParse(row.device_json, {});
  const deviceLabel = (
    (devRow && (devRow.alias || devRow.auto_name)) ||
    row.device_name ||
    parsedDev.autoName ||
    row.device_id ||
    'Unknown device'
  );
  const os = (devRow && devRow.os) || parsedDev.os || 'Unknown';
  const browser = (devRow && devRow.browser) || parsedDev.browser || 'Unknown';
  const gpu = (devRow && devRow.gpu) || parsedDev.gpu || '';
  const vp = (devRow && devRow.vp) || parsedDev.vp || '';
  const dpr = Number((devRow && devRow.dpr) ?? parsedDev.dpr ?? 1) || 1;
  const deviceClass = (devRow && devRow.device_class) || parsedDev.deviceClass || 'desktop';
  const startUrlHash = sanitizeHash(row.start_url_hash || row.url_hash || '', 1024);
  const urlHash = sanitizeHash(row.url_hash || row.start_url_hash || '', 1024);
  const handoverMaxMs = round2(row.handover_max_ms || 0);

  const parsedFidelity = safeJsonParse(row.fidelity_json, {});
  const parsedDiag = safeJsonParse(row.diagnostics_json, {});
  const tierEvents = safeJsonParse(row.tier_events_json, []);
  const popEvents = safeJsonParse(row.pop_events_json, []);
  const nearMissPops = safeJsonParse(row.near_miss_pops_json, []);
  const durationMs = Number(row.duration_ms || 0);
  const tsVal = Number(row.ts);
  const episodeStartTs = Number(row.episode_start_ts || 0) || Math.max(0, tsVal - durationMs);
  const tierVal = Number(row.tier ?? 0);
  const tierMin = row.tier_min !== null && row.tier_min !== undefined ? Number(row.tier_min) : tierVal;
  const tierMax = row.tier_max !== null && row.tier_max !== undefined ? Number(row.tier_max) : tierVal;
  const tierChanges = Number(row.tier_changes ?? tierEvents.length ?? 0);
  const pops = Number(row.pops ?? 0);
  const fidPpt = row.fid_ppt !== null && row.fid_ppt !== undefined ? Number(row.fid_ppt) : (parsedFidelity.ppt ?? null);
  const fidWorstPpt = row.fid_worst_ppt !== null && row.fid_worst_ppt !== undefined ? Number(row.fid_worst_ppt) : (parsedFidelity.worstPpt ?? fidPpt);

  return {
    id: Number(row.id),
    ts: tsVal,
    receivedAt: Number(row.received_at),
    episodeStartTs,
    durationMs,
    sessionId: row.session_id || '',
    deviceId: row.device_id || '',
    deviceName: row.device_name || '',
    deviceLabel,
    deviceClass,
    os,
    browser,
    gpu,
    vp,
    dpr,
    host: row.host || 'unknown',
    origin: row.origin || '',
    app: row.app || 'cut',
    buildId: row.build_id || '',
    markFace: row.mark_face || '',
    pacerDiv: Number(row.pacer_div || parsedDiag.pacerDiv || 1),
    drawHz: Number(row.draw_hz || parsedDiag.drawHz || 60),
    reason: row.reason || '',
    sig: row.sig || '',
    kind: row.kind || '',
    print: row.print || '',
    chart: row.chart || '',
    mode: row.mode || '',
    jetsLook: row.jets_look || '',
    zoom: Number(row.zoom ?? 1),
    tier: tierVal,
    tierMin,
    tierMax,
    tierChanges,
    tierEvents,
    toy: !!row.toy,
    decomposing: !!row.decomposing,
    playing: !!row.playing,
    startUrlHash,
    urlHash,
    frames: Number(row.frames || 0),
    skips: Number(row.skips || 0),
    totalSkips: Number(row.total_skips || 0),
    pops,
    totalPops: Number(row.total_pops || 0),
    popReadbacks: Number(row.pop_readbacks ?? parsedFidelity.readbacks ?? 0),
    maxPopScore: Number(row.max_pop_score ?? parsedFidelity.maxScore ?? 0),
    popEvents,
    nearMissPops,
    fidGrade: row.fid_grade || parsedFidelity.grade || '',
    fidWorstGrade: row.fid_worst_grade || parsedFidelity.worstGrade || row.fid_grade || '',
    fidPpt,
    fidWorstPpt,
    simPpt: parsedFidelity.simPpt ?? null,
    dyeRes: Number(row.dye_res ?? parsedFidelity.dyeRes ?? 0),
    simRes: Number(row.sim_res ?? parsedFidelity.simRes ?? 0),
    drsScale: Number(row.drs_scale ?? parsedFidelity.drsScale ?? 1),
    childActive: !!(row.child_active ?? parsedFidelity.childActive),
    gpuReady: !!(row.gpu_ready ?? parsedFidelity.gpuReady),
    fidSource: row.fid_source || parsedFidelity.source || '',
    canvasPx: row.canvas_px || parsedFidelity.canvasPx || '',
    displayFilter: row.display_filter || parsedFidelity.displayFilter || '',
    bloomLevels: Number(row.bloom_levels ?? parsedFidelity.bloomLevels ?? 0),
    ghostMax: round3(row.ghost_max ?? parsedFidelity.ghostMax ?? 0),
    ghostGrade: row.ghost_grade || parsedFidelity.ghostGrade || '',
    ghostStepPx: round2(row.ghost_step_px ?? parsedFidelity.ghostStepPx ?? 0),
    ghostCopies: round2(row.ghost_copies ?? parsedFidelity.ghostCopies ?? 1),
    mprtBlurPx: round2(row.mprt_blur_px ?? parsedFidelity.mprtBlurPx ?? 0),
    scrollVelPx: round1(row.scroll_vel_px ?? parsedFidelity.scrollVelPx ?? 0),
    shutterCoveredPct: round1(row.shutter_covered_pct ?? parsedFidelity.shutterCoveredPct ?? 100),
    imgSharpness: round3(row.img_sharpness ?? parsedFidelity.imgSharpness ?? 0),
    centerSharpness: round3(row.center_sharpness ?? parsedFidelity.centerSharpness ?? 0),
    edgeSharpness: round3(row.edge_sharpness ?? parsedFidelity.edgeSharpness ?? 0),
    centerBlurRatio: round3(row.center_blur_ratio ?? parsedFidelity.centerBlurRatio ?? 1),
    lumaMean: round3(row.luma_mean ?? parsedFidelity.lumaMean ?? 0),
    lumaStd: round3(row.luma_std ?? parsedFidelity.lumaStd ?? 0),
    flatFrac: round3(row.flat_frac ?? parsedFidelity.flatFrac ?? 0),
    whiteFrac: round3(row.white_frac ?? parsedFidelity.whiteFrac ?? 0),
    blackFrac: round3(row.black_frac ?? parsedFidelity.blackFrac ?? 0),
    seamScore: round3(row.seam_score ?? parsedFidelity.seamScore ?? 0),
    blankFrames: Number(row.blank_frames ?? parsedFidelity.blankFrames ?? 0),
    viewSwitchMs: round1(row.view_switch_ms ?? parsedFidelity.viewSwitchMs ?? 0),
    anomalyCount: Number(row.anomaly_count ?? parsedFidelity.anomalyCount ?? 0),
    anomalies: safeJsonParse(row.anomalies_json, []),
    fidelity: parsedFidelity,
    diagnostics: parsedDiag,
    by: row.by_method || '',
    fps: Number(row.fps || 0),
    hz: Number(row.hz || 60),
    slowFrames: Number(row.slow_frames || 0),
    handoverUsualMs: round2(row.handover_usual_ms || 0),
    handoverMaxMs,
    maxHandoverMs: handoverMaxMs,
    frameWorkUsualMs: round2(row.frame_work_usual_ms || 0),
    frameWorkMaxMs: round2(row.frame_work_max_ms || 0),
    intervalP50Ms: round2(row.interval_p50_ms || 0),
    intervalP95Ms: round2(row.interval_p95_ms || 0),
    intervalP99Ms: round2(row.interval_p99_ms || 0),
    intervalWorstMs: round2(row.interval_worst_ms || 0),
    shownLatencyMs: round2(row.shown_latency_ms || 0),
    maxShownLateMs: round2(row.max_shown_late_ms || 0),
    maxDelayMs: computeRowMaxDelayMs(row),
    primaryAction: row.primary_action || '',
    actions: safeJsonParse(row.actions_json, []),
    causes: safeJsonParse(row.causes_json, {}),
    slowNotes: safeJsonParse(row.slow_notes_json, []),
    topStages: safeJsonParse(row.top_stages_json, []),
    skipEvents: safeJsonParse(row.skip_events_json, []),
    trace: safeJsonParse(row.trace_json, []),
    device: {
      ...parsedDev,
      deviceId: row.device_id || parsedDev.deviceId || '',
      alias: (devRow && devRow.alias) || null,
      autoName: (devRow && devRow.auto_name) || parsedDev.autoName || row.device_name || '',
      deviceClass,
      os,
      browser,
      gpu,
      vp,
      dpr,
    },
    reproUrls: buildReproUrls({ id: row.id, startUrlHash, app: row.app || 'cut' }),
  };
}

export function buildReproSteps(ep) {
  const steps = [];
  const viewParts = [
    ep.sig ? `orbifold ${ep.sig}` : null,
    ep.print ? `print=${ep.print}` : null,
    ep.chart ? `chart=${ep.chart}` : null,
    ep.mode ? `mode=${ep.mode}` : null,
    ep.jetsLook ? `jetsLook=${ep.jetsLook}` : null,
    ep.zoom && ep.zoom !== 1 ? `zoom=${ep.zoom}` : null,
    ep.toy ? 'toy=1' : null,
    ep.decomposing ? 'decomposing' : null,
  ].filter(Boolean);
  steps.push(
    `Open fenchel-nielsen-${ep.app === 'simple' ? 'simple' : 'cut'}.html` +
    (ep.startUrlHash ? ` at #${ep.startUrlHash}` : '') +
    (viewParts.length ? ` (${viewParts.join(', ')})` : '')
  );
  steps.push(
    `Device: ${ep.deviceLabel} [${ep.deviceClass}, ${ep.os}/${ep.browser}` +
    (ep.vp ? `, ${ep.vp} @${ep.dpr}x` : '') +
    (ep.gpu ? `, GPU: ${ep.gpu}` : '') + ']'
  );

  if (Array.isArray(ep.trace) && ep.trace.length > 0) {
    for (const s of ep.trace) {
      const tLabel = `t+${s.t || 0}ms`;
      if (s.op === 'drag' || s.op === 'paint' || s.op === 'surface-drag') {
        const label = s.op === 'paint'
          ? 'Paint fluid on pattern'
          : s.op === 'surface-drag'
            ? 'Rotate 3D surface'
            : 'Drag pattern';
        steps.push(
          `${tLabel}: ${label} from (${s.x0 ?? 0.5}, ${s.y0 ?? 0.5}) to (${s.x1 ?? 0.5}, ${s.y1 ?? 0.5}) over ${s.dt || 0}ms${s.flick ? ' (flick)' : ''}`
        );
      } else if (s.op === 'wheel' || s.op === 'zoom') {
        steps.push(
          `${tLabel}: ${s.op === 'zoom' ? 'Zoom' : 'Wheel scroll'} (dx=${s.dx ?? 0}, dy=${s.dy ?? 0}) at (${s.x ?? 0.5}, ${s.y ?? 0.5}) over ${s.dt || 0}ms`
        );
      } else if (s.op === 'slide') {
        steps.push(
          `${tLabel}: Scrub slider ${s.param || 'param'}${s.cutId ? ` (cut ${s.cutId})` : ''} from ${s.from ?? '?'} to ${s.to ?? '?'} over ${s.dt || 0}ms`
        );
      } else {
        steps.push(`${tLabel}: ${s.op}${s.dt ? ` (${s.dt}ms)` : ''}${s.note ? ` — ${s.note}` : ''}`);
      }
    }
  } else {
    if (ep.playing) steps.push('Start Play animation (#go2)');
    if (ep.actions && ep.actions.length > 0) {
      steps.push(`Perform actions: ${ep.actions.join(' -> ')}`);
    }
  }

  const popDetails = [];
  if (ep.pops > 0) popDetails.push(`${ep.pops} pop(s)`);
  if (ep.tierChanges > 0) popDetails.push(`${ep.tierChanges} tier shift(s) T${ep.tierMin}->T${ep.tierMax}`);
  if (ep.fidGrade && ep.fidGrade !== 'sharp') popDetails.push(`sharpness=${ep.fidWorstGrade || ep.fidGrade}`);
  steps.push(
    `Result: ${ep.skips} skip(s) across ${ep.frames} frames (${ep.fps} fps @ ${ep.hz} Hz; ` +
    `handover max ${ep.handoverMaxMs} ms, work max ${ep.frameWorkMaxMs} ms, worst interval ${ep.intervalWorstMs} ms` +
    (ep.maxShownLateMs > 0 ? `, shown late max ${ep.maxShownLateMs} ms` : '') +
    (popDetails.length ? `; ${popDetails.join(', ')}` : '') + ')'
  );
  return steps;
}

export function formatEpisodeMarkdown(ep) {
  const iso = new Date(ep.ts).toISOString();
  const startIso = ep.episodeStartTs ? new Date(ep.episodeStartTs).toISOString() : '';
  const tierLabel = ep.tierMin !== ep.tierMax ? `T${ep.tierMin}->T${ep.tierMax} (end ${ep.tier})` : `${ep.tier}`;
  const lines = [
    `# Episode #${ep.id} — ${ep.sig || '?'} / ${ep.print || '?'} / ${ep.chart || '?'} (${ep.skips} skip${ep.skips === 1 ? '' : 's'}${ep.pops > 0 ? `, ${ep.pops} pop${ep.pops === 1 ? '' : 's'}` : ''})`,
    '',
    `- **Timestamp:** ${startIso ? `${startIso} → ` : ''}${iso} (duration ${ep.durationMs} ms, reason: \`${ep.reason}\`${ep.buildId ? `, build \`${ep.buildId}\`` : ''})`,
    `- **Device:** ${ep.deviceLabel} (\`${ep.deviceId}\`, ${ep.deviceClass}, ${ep.os} / ${ep.browser}, ${ep.vp || '?'} @${ep.dpr}x)`,
    `- **GPU:** ${ep.gpu || 'unknown'}`,
    `- **Host / App:** ${ep.host} / \`${ep.app}\` (session \`${ep.sessionId || '-'}\`)`,
    `- **View:** sig=\`${ep.sig || '-'}\`, kind=\`${ep.kind || '-'}\`, print=\`${ep.print || '-'}\`, chart=\`${ep.chart || '-'}\`, mode=\`${ep.mode || '-'}\`, jetsLook=\`${ep.jetsLook || '-'}\`, zoom=${ep.zoom}, tier=${tierLabel}, toy=${ep.toy ? 1 : 0}, decomposing=${ep.decomposing ? 1 : 0}, playing=${ep.playing ? 1 : 0}`,
    ...(ep.markFace ? [`- **Top Bar:** \`${ep.markFace}\``] : []),
    `- **Actions:** primary=\`${ep.primaryAction || '-'}\`, all=[${(ep.actions || []).join(', ')}]`,
    '',
    '## Fidelity, Pops & Quality',
    '',
    `- **Visual Pops:** **${ep.pops || 0}** (maxScore=${ep.maxPopScore || 0}, readbacks=${ep.popReadbacks || 0}, session total=${ep.totalPops || 0})`,
    `- **Sharpness / Buffers:** grade=\`${ep.fidGrade || '-'}\` (worst \`${ep.fidWorstGrade || '-'}\`), ppt=${ep.fidPpt ?? '-'} (worst ${ep.fidWorstPpt ?? '-'}${ep.simPpt ? `, simPpt=${ep.simPpt}` : ''}), sim/dye=${ep.simRes || '-'}/${ep.dyeRes || '-'}, canvas=${ep.canvasPx || '-'}, drs=${ep.drsScale ?? 1}, child=${ep.childActive ? 'on' : 'off'}, filter=${ep.displayFilter || '-'}, bloom=${ep.bloomLevels || 0}`,
    `- **Scroll Ghosting (Watson):** score=${ep.ghostMax ?? 0} (\`${ep.ghostGrade || 'none'}\`), step=${ep.ghostStepPx ?? 0}px, copies=${ep.ghostCopies ?? 1}x, MPRT=${ep.mprtBlurPx ?? 0}px, vel=${ep.scrollVelPx ?? 0}px/s, shutter=${ep.shutterCoveredPct ?? 100}%`,
    `- **Empirical Quality / Anomalies:** imgSharp=${ep.imgSharpness ?? 0}, centerBlurRatio=${ep.centerBlurRatio ?? 1} (c=${ep.centerSharpness ?? 0}/e=${ep.edgeSharpness ?? 0}), luma=${ep.lumaMean ?? 0}±${ep.lumaStd ?? 0}, white=${ep.whiteFrac ?? 0}, black=${ep.blackFrac ?? 0}, seam=${ep.seamScore ?? 0}, blanks=${ep.blankFrames || 0}, viewSwitch=${ep.viewSwitchMs || 0}ms, **anomalies=${ep.anomalyCount || 0}**${ep.anomalies?.length ? ' [' + ep.anomalies.map((a) => `+${a.tRelMs}ms ${a.kind}`).join(', ') + ']' : ''}`,
    `- **Tier / Quality Changes:** ${ep.tierChanges || 0}${ep.tierEvents?.length ? ' — ' + ep.tierEvents.map((t) => `+${t.tRelMs}ms ${t.kind} T${t.fromTier ?? '?'}->T${t.toTier ?? '?'}${t.detail ? ` (${t.detail})` : ''}${t.reason ? ` [${t.reason}]` : ''}`).join('; ') : ''}`,
    '',
    '## Timing & Delays',
    '',
    `- **Frames / Skips:** ${ep.frames} frames, **${ep.skips} skips** (session total ${ep.totalSkips}), ${ep.fps} fps @ ${ep.hz} Hz (method: \`${ep.by || '-'}\`, slowFrames=${ep.slowFrames})`,
    `- **Handover:** usual ${ep.handoverUsualMs} ms, max **${ep.handoverMaxMs} ms**`,
    `- **Frame Work:** usual ${ep.frameWorkUsualMs} ms, max **${ep.frameWorkMaxMs} ms**`,
    `- **Frame Intervals:** p50=${ep.intervalP50Ms} ms, p95=${ep.intervalP95Ms} ms, p99=${ep.intervalP99Ms} ms, worst=**${ep.intervalWorstMs} ms**`,
    `- **Android Shown Latency:** usual ${ep.shownLatencyMs} ms, max late **${ep.maxShownLateMs} ms**`,
    `- **Causes:** ${Object.keys(ep.causes || {}).length ? Object.entries(ep.causes).map(([k, v]) => `\`${k}\`: ${v}`).join(', ') : 'none'}`,
    `- **Slow Notes / Culprits:** ${(ep.slowNotes || []).length ? ep.slowNotes.join('; ') : 'none'}`,
  ];

  if (ep.popEvents && ep.popEvents.length) {
    lines.push('', '## Pop Events', '', '| +ms | Kind | Score | Thresh | dL / dHF / dFine | Speed | ppt |', '|---:|---|---:|---:|---|---:|---:|');
    for (const p of ep.popEvents) {
      lines.push(`| +${p.tRelMs} | \`${p.kind}\` | ${p.score} | ${p.thresh} | ${p.dL} / ${p.dHF} / ${p.dFine} | ${p.speedPx} px | ${p.ppt ?? '-'} |`);
    }
  }
  if (ep.nearMissPops && ep.nearMissPops.length) {
    lines.push('', '## Near-Miss / Suppressed Pops', '', '| +ms | Kind | Score | Thresh | Reason | dL / dHF / dFine |', '|---:|---|---:|---:|---|---|');
    for (const n of ep.nearMissPops) {
      lines.push(`| +${n.tRelMs} | \`${n.kind}\` | ${n.score} | ${n.thresh} | \`${n.reason || (n.suppressed ? 'suppressed' : 'below')}\` | ${n.dL} / ${n.dHF} / ${n.dFine} |`);
    }
  }

  if (ep.topStages && ep.topStages.length) {
    lines.push('', '## Top Perf Stages', '', '| Stage | ms |', '|---|---:|');
    for (const st of ep.topStages) {
      lines.push(`| \`${st.name}\` | ${st.ms} |`);
    }
  }

  lines.push(
    '',
    '## Repro',
    '',
    `- **CLI Repro:** \`node standalone/fenchel-nielsen/tools/repro-episode.mjs ${ep.id}\``,
    `- **GitHub Pages:** ${ep.reproUrls.githubPages}`,
    `- **Spacesheep:** ${ep.reproUrls.spacesheep}`,
    '',
    '### Steps',
    ''
  );
  const steps = ep.reproSteps || buildReproSteps(ep);
  steps.forEach((s, i) => lines.push(`${i + 1}. ${s}`));
  return lines.join('\n') + '\n';
}

export function parseQueryFilters(searchParams, options = {}) {
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const defaultWindow = options.defaultWindow || '7d';
  const rawWin = (searchParams.get('window') || defaultWindow).toLowerCase();
  const windowKey = Object.prototype.hasOwnProperty.call(WINDOW_MS, rawWin) ? rawWin : defaultWindow;
  const winSpan = WINDOW_MS[windowKey];
  const windowStartTs = winSpan ? now - winSpan : null;

  const device = sanitizeStr(searchParams.get('device') || '', 128);
  const host = sanitizeStr(searchParams.get('host') || 'all', 80).toLowerCase();
  const app = sanitizeStr(searchParams.get('app') || 'all', 32).toLowerCase();
  const sig = sanitizeStr(searchParams.get('sig') || '', 64);
  const print = sanitizeStr(searchParams.get('print') || '', 64);
  const chart = sanitizeStr(searchParams.get('chart') || '', 64);
  const action = sanitizeStr(searchParams.get('action') || '', 64);
  const session = sanitizeStr(searchParams.get('session') || '', 128);
  const onlySkipsRaw = searchParams.get('onlySkips');
  const onlySkips = onlySkipsRaw === '1' || onlySkipsRaw === 'true';
  const onlyPopsRaw = searchParams.get('onlyPops');
  const onlyPops = onlyPopsRaw === '1' || onlyPopsRaw === 'true';
  const onlyTierRaw = searchParams.get('onlyTierChanges');
  const onlyTierChanges = onlyTierRaw === '1' || onlyTierRaw === 'true';
  const onlyBlurryRaw = searchParams.get('onlyBlurry');
  const onlyBlurry = onlyBlurryRaw === '1' || onlyBlurryRaw === 'true';
  const onlyGhostingRaw = searchParams.get('onlyGhosting');
  const onlyGhosting = onlyGhostingRaw === '1' || onlyGhostingRaw === 'true';
  const onlyAnomaliesRaw = searchParams.get('onlyAnomalies');
  const onlyAnomalies = onlyAnomaliesRaw === '1' || onlyAnomaliesRaw === 'true';
  const onlyIssuesRaw = searchParams.get('onlyIssues');
  const onlyIssues = onlyIssuesRaw === '1' || onlyIssuesRaw === 'true';

  const bucketFromRaw = searchParams.get('bucketFrom');
  const bucketToRaw = searchParams.get('bucketTo');
  const bucketFrom = bucketFromRaw !== null && bucketFromRaw !== '' && Number.isFinite(Number(bucketFromRaw))
    ? Math.round(Number(bucketFromRaw))
    : null;
  const bucketTo = bucketToRaw !== null && bucketToRaw !== '' && Number.isFinite(Number(bucketToRaw))
    ? Math.round(Number(bucketToRaw))
    : null;

  const sortParam = (searchParams.get('sort') || 'ts').toLowerCase();
  let sortSql = 'ts DESC, id DESC';
  if (sortParam === 'skips') sortSql = 'skips DESC, handover_max_ms DESC, ts DESC, id DESC';
  else if (sortParam === 'pops') sortSql = 'COALESCE(pops, 0) DESC, COALESCE(max_pop_score, 0) DESC, ts DESC, id DESC';
  else if (sortParam === 'popscore') sortSql = 'COALESCE(max_pop_score, 0) DESC, COALESCE(pops, 0) DESC, ts DESC, id DESC';
  else if (sortParam === 'tierchanges') sortSql = 'COALESCE(tier_changes, 0) DESC, COALESCE(pops, 0) DESC, ts DESC, id DESC';
  else if (sortParam === 'ghost') sortSql = 'COALESCE(ghost_max, 0) DESC, COALESCE(ghost_step_px, 0) DESC, ts DESC, id DESC';
  else if (sortParam === 'anomalies') sortSql = 'COALESCE(anomaly_count, 0) DESC, COALESCE(blank_frames, 0) DESC, ts DESC, id DESC';
  else if (sortParam === 'delay') sortSql = 'MAX(handover_max_ms, frame_work_max_ms, interval_worst_ms, max_shown_late_ms) DESC, skips DESC, ts DESC, id DESC';

  const maxLim = options.maxLimit || MAX_LIMIT;
  const defLim = options.defaultLimit || DEFAULT_LIMIT;
  const rawLimit = searchParams.get('limit');
  const limit = rawLimit !== null && rawLimit !== ''
    ? clampInt(rawLimit, 1, maxLim, defLim)
    : defLim;
  const rawOffset = searchParams.get('offset');
  const offset = rawOffset !== null && rawOffset !== ''
    ? clampInt(rawOffset, 0, 10000000, 0)
    : 0;

  const clauses = [];
  const params = [];
  const noDeviceClauses = [];
  const noDeviceParams = [];

  const pushBoth = (sql, ...vals) => {
    clauses.push(sql);
    params.push(...vals);
    noDeviceClauses.push(sql);
    noDeviceParams.push(...vals);
  };

  if (windowStartTs !== null) pushBoth('ts >= ?', windowStartTs);
  if (bucketFrom !== null) pushBoth('ts >= ?', bucketFrom);
  if (bucketTo !== null) pushBoth('ts < ?', bucketTo);
  if (host && host !== 'all') pushBoth('host = ?', host);
  if (app && app !== 'all') pushBoth('app = ?', app);
  if (sig) pushBoth('sig = ?', sig);
  if (print) pushBoth('print = ?', print);
  if (chart) pushBoth('chart = ?', chart);
  if (session) pushBoth('session_id = ?', session);
  if (onlySkips) pushBoth('skips > 0');
  if (onlyPops) pushBoth('COALESCE(pops, 0) > 0');
  if (onlyTierChanges) pushBoth('COALESCE(tier_changes, 0) > 0');
  if (onlyBlurry) pushBoth("(fid_worst_grade IN ('soft', 'blurry') OR fid_grade IN ('soft', 'blurry'))");
  if (onlyGhosting) pushBoth('COALESCE(ghost_max, 0) >= 0.40');
  if (onlyAnomalies) pushBoth('(COALESCE(anomaly_count, 0) > 0 OR COALESCE(blank_frames, 0) > 0)');
  if (onlyIssues) pushBoth("(skips > 0 OR COALESCE(pops, 0) > 0 OR COALESCE(tier_changes, 0) > 0 OR fid_worst_grade IN ('soft', 'blurry') OR COALESCE(ghost_max, 0) >= 0.40 OR COALESCE(anomaly_count, 0) > 0 OR COALESCE(blank_frames, 0) > 0)");
  if (action) {
    pushBoth(
      `(primary_action = ? OR EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(actions_json) THEN actions_json ELSE '[]' END) WHERE value = ?))`,
      action,
      action
    );
  }
  if (device) {
    clauses.push('device_id = ?');
    params.push(device);
  }

  return {
    window: windowKey,
    windowStartTs,
    windowEndTs: now,
    device,
    host,
    app,
    sig,
    print,
    chart,
    action,
    session,
    onlySkips,
    onlyPops,
    onlyTierChanges,
    onlyBlurry,
    onlyGhosting,
    onlyAnomalies,
    onlyIssues,
    bucketFrom,
    bucketTo,
    sort: sortParam,
    sortSql,
    limit,
    offset,
    whereSql: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '',
    whereParams: params,
    noDeviceWhereSql: noDeviceClauses.length ? `WHERE ${noDeviceClauses.join(' AND ')}` : '',
    noDeviceWhereParams: noDeviceParams,
  };
}

function createAggSlot(base) {
  return {
    ...base,
    episodes: 0,
    skippedEpisodes: 0,
    smoothEpisodes: 0,
    poppedEpisodes: 0,
    tierChangedEpisodes: 0,
    softEpisodes: 0,
    blurryEpisodes: 0,
    ghostedEpisodes: 0,
    severeGhostEpisodes: 0,
    anomalyEpisodes: 0,
    skips: 0,
    pops: 0,
    tierChanges: 0,
    popReadbacks: 0,
    totalAnomalies: 0,
    totalBlankFrames: 0,
    frames: 0,
    fpsSum: 0,
    fpsCount: 0,
    maxHandoverMs: 0,
    maxWorkMs: 0,
    maxIntervalMs: 0,
    maxShownLateMs: 0,
    maxDelayMs: 0,
    maxPopScore: 0,
    maxGhostScore: 0,
    maxGhostStepPx: 0,
    worstPpt: null,
    worstCenterBlurRatio: null,
    lastTs: 0,
    sampleEpisodeId: null,
    sampleStartHash: '',
    sampleHost: '',
    sampleApp: 'cut',
    _bestScore: -1,
    _stageStats: new Map(),
    _causes: {},
    _popCauses: {},
    _anomalyKinds: {},
    _slowNotes: new Set(),
  };
}

function accumulateSlot(slot, row, ep) {
  slot.episodes += 1;
  if (row.skips > 0) slot.skippedEpisodes += 1;
  else slot.smoothEpisodes += 1;
  if (ep.pops > 0) slot.poppedEpisodes += 1;
  if (ep.tierChanges > 0) slot.tierChangedEpisodes += 1;
  const wg = ep.fidWorstGrade || ep.fidGrade || '';
  if (wg === 'blurry') slot.blurryEpisodes += 1;
  else if (wg === 'soft') slot.softEpisodes += 1;
  if ((ep.ghostMax || 0) >= 0.40) slot.ghostedEpisodes += 1;
  if ((ep.ghostMax || 0) >= 0.70) slot.severeGhostEpisodes += 1;
  if ((ep.anomalyCount || 0) > 0 || (ep.blankFrames || 0) > 0) slot.anomalyEpisodes += 1;
  slot.skips += Number(row.skips || 0);
  slot.pops += ep.pops || 0;
  slot.tierChanges += ep.tierChanges || 0;
  slot.popReadbacks += ep.popReadbacks || 0;
  slot.totalAnomalies += ep.anomalyCount || 0;
  slot.totalBlankFrames += ep.blankFrames || 0;
  slot.frames += Number(row.frames || 0);
  if (ep.maxPopScore > slot.maxPopScore) slot.maxPopScore = round2(ep.maxPopScore);
  if ((ep.ghostMax || 0) > slot.maxGhostScore) slot.maxGhostScore = round3(ep.ghostMax);
  if ((ep.ghostStepPx || 0) > slot.maxGhostStepPx) slot.maxGhostStepPx = round2(ep.ghostStepPx);
  if (ep.fidWorstPpt !== null && ep.fidWorstPpt > 0 && (slot.worstPpt === null || ep.fidWorstPpt > slot.worstPpt)) {
    slot.worstPpt = round2(ep.fidWorstPpt);
  }
  if ((ep.edgeSharpness || 0) >= 0.04 && (ep.centerBlurRatio || 0) > 0) {
    slot.worstCenterBlurRatio = slot.worstCenterBlurRatio === null
      ? round3(ep.centerBlurRatio)
      : round3(Math.min(slot.worstCenterBlurRatio, ep.centerBlurRatio));
  }
  if (Number(row.fps) > 0) {
    slot.fpsSum += Number(row.fps);
    slot.fpsCount += 1;
  }
  const ho = round2(row.handover_max_ms || 0);
  const wk = round2(row.frame_work_max_ms || 0);
  const iv = round2(row.interval_worst_ms || 0);
  const sl = round2(row.max_shown_late_ms || 0);
  const delay = Math.max(ho, wk, iv, sl);
  if (ho > slot.maxHandoverMs) slot.maxHandoverMs = ho;
  if (wk > slot.maxWorkMs) slot.maxWorkMs = wk;
  if (iv > slot.maxIntervalMs) slot.maxIntervalMs = iv;
  if (sl > slot.maxShownLateMs) slot.maxShownLateMs = sl;
  if (delay > slot.maxDelayMs) slot.maxDelayMs = round2(delay);
  if (Number(row.ts) > slot.lastTs) slot.lastTs = Number(row.ts);

  // Pick the most representative worst episode as the sample for 1-click replay
  const score = (Number(row.skips || 0) * 1000) + ((ep.pops || 0) * 800) + ((ep.anomalyCount || 0) * 700) + ((ep.ghostMax || 0) >= 0.70 ? 500 : 0) + ((ep.tierChanges || 0) * 200) + delay + (ep.trace.length ? 50 : 0);
  if (slot.sampleEpisodeId === null || score > slot._bestScore) {
    slot._bestScore = score;
    slot.sampleEpisodeId = Number(row.id);
    slot.sampleStartHash = ep.startUrlHash;
    slot.sampleHost = ep.host;
    slot.sampleApp = ep.app;
  }

  for (const [ck, cv] of Object.entries(ep.causes || {})) {
    slot._causes[ck] = (slot._causes[ck] || 0) + (Number(cv) || 0);
  }
  for (const pv of ep.popEvents || []) {
    if (pv && pv.kind) slot._popCauses[pv.kind] = (slot._popCauses[pv.kind] || 0) + 1;
  }
  for (const an of ep.anomalies || []) {
    if (an && an.kind) slot._anomalyKinds[an.kind] = (slot._anomalyKinds[an.kind] || 0) + 1;
  }
  for (const note of ep.slowNotes || []) {
    if (slot._slowNotes.size < 6) slot._slowNotes.add(note);
  }
  for (const st of ep.topStages || []) {
    let acc = slot._stageStats.get(st.name);
    if (!acc) {
      acc = { name: st.name, maxMs: 0, sumMs: 0, count: 0 };
      slot._stageStats.set(st.name, acc);
    }
    const ms = Number(st.ms || 0);
    if (ms > acc.maxMs) acc.maxMs = round2(ms);
    acc.sumMs += ms;
    acc.count += 1;
  }
}

function finalizeSlot(slot, includeDetails = false) {
  const skipRatePer1kFrames = slot.frames > 0
    ? round2((slot.skips * 1000) / slot.frames)
    : 0;
  const popRatePer1kFrames = slot.frames > 0
    ? round2((slot.pops * 1000) / slot.frames)
    : 0;
  const avgFps = slot.fpsCount > 0 ? round1(slot.fpsSum / slot.fpsCount) : 0;
  const base = {
    episodes: slot.episodes,
    skippedEpisodes: slot.skippedEpisodes,
    smoothEpisodes: slot.smoothEpisodes,
    poppedEpisodes: slot.poppedEpisodes,
    tierChangedEpisodes: slot.tierChangedEpisodes,
    softEpisodes: slot.softEpisodes,
    blurryEpisodes: slot.blurryEpisodes,
    ghostedEpisodes: slot.ghostedEpisodes,
    severeGhostEpisodes: slot.severeGhostEpisodes,
    anomalyEpisodes: slot.anomalyEpisodes,
    skips: slot.skips,
    pops: slot.pops,
    tierChanges: slot.tierChanges,
    popReadbacks: slot.popReadbacks,
    totalAnomalies: slot.totalAnomalies,
    totalBlankFrames: slot.totalBlankFrames,
    frames: slot.frames,
    skipRatePer1kFrames,
    popRatePer1kFrames,
    avgFps,
    maxHandoverMs: slot.maxHandoverMs,
    maxWorkMs: slot.maxWorkMs,
    maxIntervalMs: slot.maxIntervalMs,
    maxShownLateMs: slot.maxShownLateMs,
    maxDelayMs: slot.maxDelayMs,
    maxPopScore: slot.maxPopScore,
    maxGhostScore: slot.maxGhostScore,
    maxGhostStepPx: slot.maxGhostStepPx,
    worstPpt: slot.worstPpt,
    worstCenterBlurRatio: slot.worstCenterBlurRatio,
    lastTs: slot.lastTs,
  };
  if (includeDetails === 'combo') {
    const topStages = [...slot._stageStats.values()]
      .sort((a, b) => b.maxMs - a.maxMs)
      .slice(0, 5)
      .map((s) => ({
        name: s.name,
        maxMs: s.maxMs,
        avgMs: round2(s.sumMs / s.count),
        count: s.count,
      }));
    return {
      key: slot.key,
      sig: slot.sig,
      kind: slot.kind,
      print: slot.print,
      chart: slot.chart,
      mode: slot.mode,
      primaryAction: slot.primaryAction,
      deviceId: slot.deviceId,
      deviceLabel: slot.deviceLabel,
      deviceClass: slot.deviceClass,
      ...base,
      topStages,
      causes: slot._causes,
      popCauses: slot._popCauses,
      anomalyKinds: slot._anomalyKinds,
      slowNotes: [...slot._slowNotes],
      sampleEpisodeId: slot.sampleEpisodeId,
      sampleStartHash: slot.sampleStartHash,
      sampleHost: slot.sampleHost,
      sampleApp: slot.sampleApp,
      reproUrls: buildReproUrls({
        id: slot.sampleEpisodeId,
        startUrlHash: slot.sampleStartHash,
        app: slot.sampleApp,
      }),
    };
  }
  if (includeDetails === 'sample') {
    return {
      ...base,
      sampleEpisodeId: slot.sampleEpisodeId,
      sampleStartHash: slot.sampleStartHash,
      sampleHost: slot.sampleHost,
      sampleApp: slot.sampleApp,
    };
  }
  return base;
}

function sortGroupsDesc(a, b) {
  return (
    b.skips - a.skips ||
    b.pops - a.pops ||
    b.totalAnomalies - a.totalAnomalies ||
    b.severeGhostEpisodes - a.severeGhostEpisodes ||
    b.tierChanges - a.tierChanges ||
    b.maxGhostScore - a.maxGhostScore ||
    b.maxDelayMs - a.maxDelayMs ||
    b.episodes - a.episodes ||
    b.lastTs - a.lastTs
  );
}

function buildTimelineBuckets({ window, windowStartTs, windowEndTs, bucketFrom, bucketTo, episodeRows }) {
  if (!episodeRows.length && window === 'all' && bucketFrom === null && bucketTo === null) {
    return [];
  }
  let startTs;
  let endTs;
  let bucketCount;

  if (bucketFrom !== null && bucketTo !== null && bucketTo > bucketFrom) {
    startTs = bucketFrom;
    endTs = bucketTo;
    bucketCount = 12;
  } else if (windowStartTs !== null) {
    startTs = windowStartTs;
    endTs = Math.max(windowEndTs, ...episodeRows.map((r) => Number(r.ts) + 1));
    bucketCount = window === '1h' ? 20 : window === '24h' ? 24 : window === '7d' ? 28 : 30;
  } else {
    const minTs = Math.min(...episodeRows.map((r) => Number(r.ts)));
    const maxTs = Math.max(...episodeRows.map((r) => Number(r.ts)));
    startTs = minTs;
    endTs = Math.max(maxTs + 1, minTs + 60000);
    bucketCount = 24;
  }

  const span = Math.max(bucketCount, endTs - startTs);
  const step = Math.ceil(span / bucketCount);
  const buckets = [];
  for (let i = 0; i < bucketCount; i++) {
    const bStart = startTs + i * step;
    const bEnd = bStart + step;
    buckets.push({
      bucketTs: bStart,
      bucketEndTs: bEnd,
      episodes: 0,
      skippedEpisodes: 0,
      smoothEpisodes: 0,
      poppedEpisodes: 0,
      tierChangedEpisodes: 0,
      blurryEpisodes: 0,
      ghostedEpisodes: 0,
      severeGhostEpisodes: 0,
      anomalyEpisodes: 0,
      skips: 0,
      pops: 0,
      tierChanges: 0,
      anomalies: 0,
      blankFrames: 0,
      maxPopScore: 0,
      maxGhostScore: 0,
      frames: 0,
      maxDelayMs: 0,
      maxHandoverMs: 0,
      maxWorkMs: 0,
      maxIntervalMs: 0,
      maxShownLateMs: 0,
    });
  }

  for (const row of episodeRows) {
    const ts = Number(row.ts);
    let idx = Math.floor((ts - startTs) / step);
    if (idx < 0) idx = 0;
    if (idx >= buckets.length) idx = buckets.length - 1;
    const b = buckets[idx];
    b.episodes += 1;
    if (row.skips > 0) b.skippedEpisodes += 1;
    else b.smoothEpisodes += 1;
    const pCount = Number(row.pops || 0);
    const tcCount = Number(row.tier_changes || 0);
    if (pCount > 0) b.poppedEpisodes += 1;
    if (tcCount > 0) b.tierChangedEpisodes += 1;
    if (row.fid_worst_grade === 'blurry' || row.fid_grade === 'blurry') b.blurryEpisodes += 1;
    const gm = round3(row.ghost_max || 0);
    const ac = Number(row.anomaly_count || 0);
    const bf = Number(row.blank_frames || 0);
    if (gm >= 0.40) b.ghostedEpisodes += 1;
    if (gm >= 0.70) b.severeGhostEpisodes += 1;
    if (ac > 0 || bf > 0) b.anomalyEpisodes += 1;
    b.skips += Number(row.skips || 0);
    b.pops += pCount;
    b.tierChanges += tcCount;
    b.anomalies += ac;
    b.blankFrames += bf;
    if (Number(row.max_pop_score || 0) > b.maxPopScore) b.maxPopScore = round2(row.max_pop_score);
    if (gm > b.maxGhostScore) b.maxGhostScore = gm;
    b.frames += Number(row.frames || 0);
    const ho = round2(row.handover_max_ms || 0);
    const wk = round2(row.frame_work_max_ms || 0);
    const iv = round2(row.interval_worst_ms || 0);
    const sl = round2(row.max_shown_late_ms || 0);
    const delay = round2(Math.max(ho, wk, iv, sl));
    if (ho > b.maxHandoverMs) b.maxHandoverMs = ho;
    if (wk > b.maxWorkMs) b.maxWorkMs = wk;
    if (iv > b.maxIntervalMs) b.maxIntervalMs = iv;
    if (sl > b.maxShownLateMs) b.maxShownLateMs = sl;
    if (delay > b.maxDelayMs) b.maxDelayMs = delay;
  }

  return buckets;
}

export function buildSummary({
  window,
  windowStartTs,
  windowEndTs,
  bucketFrom = null,
  bucketTo = null,
  episodeRows = [],
  noDeviceEpisodeRows = null,
  deviceRows = [],
}) {
  const deviceMap = new Map();
  for (const d of deviceRows) {
    deviceMap.set(d.device_id, d);
  }

  let totalEpisodes = 0;
  let skippedEpisodes = 0;
  let smoothEpisodes = 0;
  let poppedEpisodes = 0;
  let tierChangedEpisodes = 0;
  let softEpisodes = 0;
  let blurryEpisodes = 0;
  let ghostedEpisodes = 0;
  let severeGhostEpisodes = 0;
  let anomalyEpisodes = 0;
  let totalSkips = 0;
  let totalPops = 0;
  let totalTierChanges = 0;
  let totalPopReadbacks = 0;
  let totalAnomalies = 0;
  let totalBlankFrames = 0;
  let fluidEpisodes = 0;
  let fluidWithReadbacks = 0;
  let maxPopScore = 0;
  let maxGhostScore = 0;
  let maxGhostStepPx = 0;
  let worstPpt = null;
  let worstCenterBlurRatio = null;
  const anomalyKinds = {};
  let totalFrames = 0;
  let worstHandoverMs = 0;
  let worstFrameWorkMs = 0;
  let worstIntervalMs = 0;
  let worstShownLateMs = 0;
  const activeDeviceSet = new Set();
  const activeSessionSet = new Set();

  const comboMap = new Map();
  const actionMap = new Map();
  const printMap = new Map();
  const orbifoldMap = new Map();
  const sessionMap = new Map();

  for (const row of episodeRows) {
    const ep = rowToEpisode(row, deviceMap);
    totalEpisodes += 1;
    if (ep.skips > 0) skippedEpisodes += 1;
    else smoothEpisodes += 1;
    if (ep.pops > 0) poppedEpisodes += 1;
    if (ep.tierChanges > 0) tierChangedEpisodes += 1;
    const wg = ep.fidWorstGrade || ep.fidGrade || '';
    if (wg === 'blurry') blurryEpisodes += 1;
    else if (wg === 'soft') softEpisodes += 1;
    if ((ep.ghostMax || 0) >= 0.40) ghostedEpisodes += 1;
    if ((ep.ghostMax || 0) >= 0.70) severeGhostEpisodes += 1;
    if ((ep.anomalyCount || 0) > 0 || (ep.blankFrames || 0) > 0) anomalyEpisodes += 1;
    totalSkips += ep.skips;
    totalPops += ep.pops;
    totalTierChanges += ep.tierChanges;
    totalPopReadbacks += ep.popReadbacks;
    totalAnomalies += ep.anomalyCount || 0;
    totalBlankFrames += ep.blankFrames || 0;
    for (const an of ep.anomalies || []) {
      if (an && an.kind) anomalyKinds[an.kind] = (anomalyKinds[an.kind] || 0) + 1;
    }
    if (ep.print === 'fluid' || ep.print === 'jets') {
      fluidEpisodes += 1;
      if (ep.popReadbacks > 0) fluidWithReadbacks += 1;
    }
    if (ep.maxPopScore > maxPopScore) maxPopScore = round2(ep.maxPopScore);
    if ((ep.ghostMax || 0) > maxGhostScore) maxGhostScore = round3(ep.ghostMax);
    if ((ep.ghostStepPx || 0) > maxGhostStepPx) maxGhostStepPx = round2(ep.ghostStepPx);
    if (ep.fidWorstPpt !== null && ep.fidWorstPpt > 0 && (worstPpt === null || ep.fidWorstPpt > worstPpt)) {
      worstPpt = round2(ep.fidWorstPpt);
    }
    if ((ep.edgeSharpness || 0) >= 0.04 && (ep.centerBlurRatio || 0) > 0) {
      worstCenterBlurRatio = worstCenterBlurRatio === null
        ? round3(ep.centerBlurRatio)
        : round3(Math.min(worstCenterBlurRatio, ep.centerBlurRatio));
    }
    totalFrames += ep.frames;
    if (ep.handoverMaxMs > worstHandoverMs) worstHandoverMs = ep.handoverMaxMs;
    if (ep.frameWorkMaxMs > worstFrameWorkMs) worstFrameWorkMs = ep.frameWorkMaxMs;
    if (ep.intervalWorstMs > worstIntervalMs) worstIntervalMs = ep.intervalWorstMs;
    if (ep.maxShownLateMs > worstShownLateMs) worstShownLateMs = ep.maxShownLateMs;
    if (ep.deviceId) activeDeviceSet.add(ep.deviceId);
    if (ep.sessionId) activeSessionSet.add(ep.sessionId);

    // byCombo
    const comboKey = `${ep.sig || '?'}|${ep.print || '?'}|${ep.chart || '?'}|${ep.mode || ''}|${ep.primaryAction || ''}|${ep.deviceId || ''}`;
    let combo = comboMap.get(comboKey);
    if (!combo) {
      combo = createAggSlot({
        key: comboKey,
        sig: ep.sig || '?',
        kind: ep.kind || '',
        print: ep.print || '?',
        chart: ep.chart || '?',
        mode: ep.mode || '',
        primaryAction: ep.primaryAction || '-',
        deviceId: ep.deviceId || '',
        deviceLabel: ep.deviceLabel,
        deviceClass: ep.deviceClass,
      });
      comboMap.set(comboKey, combo);
    }
    accumulateSlot(combo, row, ep);

    // byAction (use actions array if non-empty, else primaryAction or 'idle')
    const actList = ep.actions && ep.actions.length
      ? ep.actions
      : [ep.primaryAction || (ep.playing ? 'play' : 'idle')];
    const seenActs = new Set();
    for (const act of actList) {
      if (!act || seenActs.has(act)) continue;
      seenActs.add(act);
      let ag = actionMap.get(act);
      if (!ag) {
        ag = createAggSlot({ action: act });
        actionMap.set(act, ag);
      }
      accumulateSlot(ag, row, ep);
    }

    // byPrint
    const printKey = ep.print || '?';
    let pg = printMap.get(printKey);
    if (!pg) {
      pg = createAggSlot({ print: printKey });
      printMap.set(printKey, pg);
    }
    accumulateSlot(pg, row, ep);

    // byOrbifold
    const sigKey = ep.sig || '?';
    let og = orbifoldMap.get(sigKey);
    if (!og) {
      og = createAggSlot({ sig: sigKey, kind: ep.kind || '' });
      orbifoldMap.set(sigKey, og);
    }
    accumulateSlot(og, row, ep);

    // sessions
    const sesKey = ep.sessionId || `anon_${ep.deviceId || 'dev'}_${Math.floor(ep.ts / 1800000)}`;
    let ses = sessionMap.get(sesKey);
    if (!ses) {
      ses = {
        sessionId: sesKey,
        deviceId: ep.deviceId,
        deviceLabel: ep.deviceLabel,
        deviceClass: ep.deviceClass,
        host: ep.host,
        app: ep.app,
        startTs: ep.ts,
        endTs: ep.ts,
        durationMs: 0,
        episodes: 0,
        skippedEpisodes: 0,
        skips: 0,
        frames: 0,
        maxDelayMs: 0,
        steps: [],
      };
      sessionMap.set(sesKey, ses);
    }
    if (ep.ts < ses.startTs) ses.startTs = ep.ts;
    if (ep.ts > ses.endTs) ses.endTs = ep.ts;
    ses.episodes += 1;
    if (ep.skips > 0) ses.skippedEpisodes += 1;
    ses.skips += ep.skips;
    ses.frames += ep.frames;
    if (ep.maxDelayMs > ses.maxDelayMs) ses.maxDelayMs = ep.maxDelayMs;
    ses.steps.push({
      episodeId: ep.id,
      ts: ep.ts,
      sig: ep.sig,
      print: ep.print,
      chart: ep.chart,
      primaryAction: ep.primaryAction,
      skips: ep.skips,
      pops: ep.pops,
      tierChanges: ep.tierChanges,
      fidWorstGrade: ep.fidWorstGrade || ep.fidGrade || '',
      frames: ep.frames,
      maxDelayMs: ep.maxDelayMs,
      reason: ep.reason,
    });
  }

  // Devices breakdown uses window/other-filtered rows (ignoring device= filter so device pills stay visible)
  const devSourceRows = noDeviceEpisodeRows || episodeRows;
  const devWindowAgg = new Map();
  for (const row of devSourceRows) {
    if (!row.device_id) continue;
    let dg = devWindowAgg.get(row.device_id);
    if (!dg) {
      dg = createAggSlot({ deviceId: row.device_id });
      devWindowAgg.set(row.device_id, dg);
    }
    const ep = rowToEpisode(row, deviceMap);
    accumulateSlot(dg, row, ep);
  }

  const devices = deviceRows.map((d) => {
    const winStats = devWindowAgg.get(d.device_id);
    const finalized = winStats ? finalizeSlot(winStats) : {
      episodes: 0,
      skippedEpisodes: 0,
      smoothEpisodes: 0,
      poppedEpisodes: 0,
      tierChangedEpisodes: 0,
      softEpisodes: 0,
      blurryEpisodes: 0,
      ghostedEpisodes: 0,
      severeGhostEpisodes: 0,
      anomalyEpisodes: 0,
      skips: 0,
      pops: 0,
      tierChanges: 0,
      popReadbacks: 0,
      totalAnomalies: 0,
      totalBlankFrames: 0,
      frames: 0,
      skipRatePer1kFrames: 0,
      popRatePer1kFrames: 0,
      avgFps: 0,
      maxHandoverMs: 0,
      maxWorkMs: 0,
      maxIntervalMs: 0,
      maxShownLateMs: 0,
      maxDelayMs: 0,
      maxPopScore: 0,
      maxGhostScore: 0,
      maxGhostStepPx: 0,
      worstPpt: null,
      worstCenterBlurRatio: null,
    };
    return {
      deviceId: d.device_id,
      alias: d.alias || null,
      autoName: d.auto_name || '',
      deviceLabel: d.alias || d.auto_name || d.device_id,
      deviceClass: d.device_class || 'desktop',
      os: d.os || 'Unknown',
      browser: d.browser || 'Unknown',
      gpu: d.gpu || '',
      vp: d.vp || '',
      dpr: Number(d.dpr ?? 1),
      firstSeen: Number(d.first_seen || 0),
      lastSeen: Number(d.last_seen || 0),
      totalEpisodes: Number(d.episode_count || 0),
      totalSkips: Number(d.total_skips || 0),
      ...finalized,
    };
  }).sort((a, b) => b.skips - a.skips || b.lastSeen - a.lastSeen);

  const sessions = [...sessionMap.values()].map((s) => {
    s.steps.sort((a, b) => a.ts - b.ts || a.episodeId - b.episodeId);
    s.durationMs = Math.max(0, s.endTs - s.startTs);
    if (s.steps.length > 32) s.steps = s.steps.slice(-32);
    return s;
  }).sort((a, b) => b.endTs - a.endTs);

  const worstDelayMs = round2(Math.max(
    worstHandoverMs,
    worstFrameWorkMs,
    worstIntervalMs,
    worstShownLateMs
  ));

  return {
    window,
    windowStartTs,
    windowEndTs,
    kpis: {
      totalEpisodes,
      skippedEpisodes,
      smoothEpisodes,
      poppedEpisodes,
      tierChangedEpisodes,
      softEpisodes,
      blurryEpisodes,
      ghostedEpisodes,
      severeGhostEpisodes,
      anomalyEpisodes,
      totalSkips,
      totalPops,
      totalTierChanges,
      totalPopReadbacks,
      totalAnomalies,
      totalBlankFrames,
      fluidEpisodes,
      fluidWithReadbacks,
      maxPopScore,
      maxGhostScore,
      maxGhostStepPx,
      worstPpt,
      worstCenterBlurRatio,
      anomalyKinds,
      totalFrames,
      skipRatePer1kFrames: totalFrames > 0 ? round2((totalSkips * 1000) / totalFrames) : 0,
      popRatePer1kFrames: totalFrames > 0 ? round2((totalPops * 1000) / totalFrames) : 0,
      skippedPct: totalEpisodes > 0 ? round1((skippedEpisodes * 100) / totalEpisodes) : 0,
      worstHandoverMs,
      worstFrameWorkMs,
      worstIntervalMs,
      worstShownLateMs,
      worstDelayMs,
      activeDevices: activeDeviceSet.size,
      activeSessions: activeSessionSet.size,
    },
    timeline: buildTimelineBuckets({
      window,
      windowStartTs,
      windowEndTs,
      bucketFrom,
      bucketTo,
      episodeRows,
    }),
    byCombo: [...comboMap.values()].map((s) => finalizeSlot(s, 'combo')).sort(sortGroupsDesc),
    byAction: [...actionMap.values()].map((s) => ({ action: s.action, ...finalizeSlot(s) })).sort(sortGroupsDesc),
    byPrint: [...printMap.values()].map((s) => ({ print: s.print, ...finalizeSlot(s, 'sample') })).sort(sortGroupsDesc),
    byOrbifold: [...orbifoldMap.values()].map((s) => ({ sig: s.sig, kind: s.kind, ...finalizeSlot(s, 'sample') })).sort(sortGroupsDesc),
    devices,
    sessions,
  };
}

export function buildLegacyByView(episodes) {
  const groups = new Map();
  let totalSkips = 0;
  for (const ep of episodes) {
    if (!(ep.skips > 0)) continue;
    totalSkips += ep.skips;
    const sig = ep.sig || '?';
    const print = ep.print || '?';
    const chart = ep.chart || '?';
    const dev = ep.deviceClass || 'unknown';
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
    g.skips += ep.skips;
    g.episodes += 1;
    if (ep.handoverMaxMs > g.maxHandoverMs) g.maxHandoverMs = ep.handoverMaxMs;
    if (ep.ts > g.lastTs) g.lastTs = ep.ts;
    for (const a of ep.actions || []) g.actions[a] = (g.actions[a] || 0) + 1;
    for (const [ck, cv] of Object.entries(ep.causes || {})) {
      g.causes[ck] = (g.causes[ck] || 0) + (Number(cv) || 0);
    }
  }
  return {
    totalSkips,
    byView: [...groups.values()].sort((a, b) => b.skips - a.skips || b.episodes - a.episodes),
  };
}

function csvCell(val) {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function episodesToCsv(episodes) {
  const headers = [
    'id', 'ts', 'episodeStartTs', 'isoTime', 'deviceId', 'deviceLabel', 'deviceClass', 'os', 'browser', 'gpu',
    'host', 'app', 'buildId', 'reason', 'sig', 'kind', 'print', 'chart', 'mode', 'jetsLook',
    'zoom', 'tier', 'tierMin', 'tierMax', 'tierChanges', 'toy', 'decomposing', 'playing', 'primaryAction', 'actions',
    'frames', 'skips', 'totalSkips', 'pops', 'totalPops', 'maxPopScore', 'fidGrade', 'fidWorstGrade', 'fidPpt', 'fidWorstPpt',
    'dyeRes', 'drsScale', 'childActive', 'fps', 'hz',
    'handoverUsualMs', 'handoverMaxMs', 'frameWorkUsualMs', 'frameWorkMaxMs',
    'intervalP95Ms', 'intervalWorstMs', 'shownLatencyMs', 'maxShownLateMs', 'startUrlHash',
    'ghostMax', 'ghostGrade', 'ghostStepPx', 'ghostCopies', 'imgSharpness', 'centerBlurRatio', 'blankFrames', 'viewSwitchMs', 'anomalyCount',
  ];
  const lines = [headers.join(',')];
  for (const ep of episodes) {
    lines.push([
      ep.id,
      ep.ts,
      ep.episodeStartTs || ep.ts,
      new Date(ep.ts).toISOString(),
      ep.deviceId,
      ep.deviceLabel,
      ep.deviceClass,
      ep.os,
      ep.browser,
      ep.gpu,
      ep.host,
      ep.app,
      ep.buildId || '',
      ep.reason,
      ep.sig,
      ep.kind,
      ep.print,
      ep.chart,
      ep.mode,
      ep.jetsLook,
      ep.zoom,
      ep.tier,
      ep.tierMin ?? ep.tier,
      ep.tierMax ?? ep.tier,
      ep.tierChanges ?? 0,
      ep.toy ? 1 : 0,
      ep.decomposing ? 1 : 0,
      ep.playing ? 1 : 0,
      ep.primaryAction,
      (ep.actions || []).join('|'),
      ep.frames,
      ep.skips,
      ep.totalSkips,
      ep.pops ?? 0,
      ep.totalPops ?? 0,
      ep.maxPopScore ?? 0,
      ep.fidGrade || '',
      ep.fidWorstGrade || '',
      ep.fidPpt ?? '',
      ep.fidWorstPpt ?? '',
      ep.dyeRes ?? 0,
      ep.drsScale ?? 1,
      ep.childActive ? 1 : 0,
      ep.fps,
      ep.hz,
      ep.handoverUsualMs,
      ep.handoverMaxMs,
      ep.frameWorkUsualMs,
      ep.frameWorkMaxMs,
      ep.intervalP95Ms,
      ep.intervalWorstMs,
      ep.shownLatencyMs,
      ep.maxShownLateMs,
      ep.startUrlHash,
      ep.ghostMax ?? 0,
      ep.ghostGrade || '',
      ep.ghostStepPx ?? 0,
      ep.ghostCopies ?? 1,
      ep.imgSharpness ?? 0,
      ep.centerBlurRatio ?? 1,
      ep.blankFrames ?? 0,
      ep.viewSwitchMs ?? 0,
      ep.anomalyCount ?? 0,
    ].map(csvCell).join(','));
  }
  return lines.join('\n') + '\n';
}

export function buildExportMarkdown(summary, episodes, filters = {}) {
  const k = summary.kpis;
  const lines = [
    '# Fenchel–Nielsen Telemetry Perf Brief',
    '',
    `- **Window:** \`${summary.window}\`${filters.device ? `, device=\`${filters.device}\`` : ''}${filters.host && filters.host !== 'all' ? `, host=\`${filters.host}\`` : ''}`,
    `- **Operations:** ${k.totalEpisodes} total (${k.skippedEpisodes} skipped / ${k.skippedPct}%, ${k.smoothEpisodes} smooth)`,
    `- **Skips / Frames:** ${k.totalSkips} skips across ${k.totalFrames} frames (**${k.skipRatePer1kFrames} skips / 1k frames**)`,
    `- **Worst Delays:** handover ${k.worstHandoverMs} ms · work ${k.worstFrameWorkMs} ms · interval ${k.worstIntervalMs} ms · shown late ${k.worstShownLateMs} ms`,
    `- **Active:** ${k.activeDevices} device(s), ${k.activeSessions} session(s)`,
  ];

  if (summary.byCombo.length) {
    lines.push(
      '',
      '## Top Hotspots',
      '',
      '| View | Action | Device | Skips | Rate/1k | Max HO | Max Work | Max Int | Repro |',
      '|---|---|---|---:|---:|---:|---:|---:|---|'
    );
    for (const c of summary.byCombo.slice(0, 12)) {
      lines.push(
        `| \`${c.sig}\` · ${c.print} · ${c.chart} | ${c.primaryAction} | ${c.deviceLabel} | ${c.skips} | ${c.skipRatePer1kFrames} | ${c.maxHandoverMs} ms | ${c.maxWorkMs} ms | ${c.maxIntervalMs} ms | \`repro-episode.mjs ${c.sampleEpisodeId}\` |`
      );
    }
  }

  const worstEps = [...episodes]
    .sort((a, b) => b.skips - a.skips || b.maxDelayMs - a.maxDelayMs || b.ts - a.ts)
    .slice(0, 10);
  if (worstEps.length) {
    lines.push('', '## Worst Episodes', '');
    for (const ep of worstEps) {
      lines.push(
        `- **#${ep.id}** (${new Date(ep.ts).toISOString()}): \`${ep.sig}\` · ${ep.print} · ${ep.chart} · ${ep.deviceLabel} — **${ep.skips} skips** / ${ep.frames} frames, maxDelay=${ep.maxDelayMs} ms → \`node standalone/fenchel-nielsen/tools/repro-episode.mjs ${ep.id}\``
      );
    }
  }

  return lines.join('\n') + '\n';
}

function formatAgentEpisode(ep, baseUrl) {
  const id = ep.id;
  return {
    id,
    ts: ep.ts,
    episodeStartTs: ep.episodeStartTs || ep.ts,
    tsIso: new Date(ep.ts).toISOString(),
    durationMs: ep.durationMs,
    host: ep.host,
    app: ep.app,
    buildId: ep.buildId || '',
    reason: ep.reason,
    device: {
      deviceId: ep.deviceId,
      label: ep.deviceLabel,
      deviceClass: ep.deviceClass,
      os: ep.os,
      browser: ep.browser,
      gpu: ep.gpu,
      vp: ep.vp,
      dpr: ep.dpr,
    },
    view: {
      sig: ep.sig,
      kind: ep.kind,
      print: ep.print,
      chart: ep.chart,
      mode: ep.mode,
      jetsLook: ep.jetsLook,
      zoom: ep.zoom,
      tier: ep.tier,
      tierMin: ep.tierMin ?? ep.tier,
      tierMax: ep.tierMax ?? ep.tier,
      tierChanges: ep.tierChanges ?? 0,
      toy: ep.toy,
      decomposing: ep.decomposing,
      playing: ep.playing,
      startUrlHash: ep.startUrlHash,
    },
    metrics: {
      frames: ep.frames,
      skips: ep.skips,
      totalSkips: ep.totalSkips,
      pops: ep.pops ?? 0,
      totalPops: ep.totalPops ?? 0,
      popReadbacks: ep.popReadbacks ?? 0,
      maxPopScore: ep.maxPopScore ?? 0,
      fidGrade: ep.fidGrade || '',
      fidWorstGrade: ep.fidWorstGrade || '',
      fidPpt: ep.fidPpt ?? null,
      fidWorstPpt: ep.fidWorstPpt ?? null,
      simPpt: ep.simPpt ?? null,
      dyeRes: ep.dyeRes ?? 0,
      drsScale: ep.drsScale ?? 1,
      childActive: !!ep.childActive,
      canvasPx: ep.canvasPx || '',
      displayFilter: ep.displayFilter || '',
      bloomLevels: ep.bloomLevels ?? 0,
      ghostMax: ep.ghostMax ?? 0,
      ghostGrade: ep.ghostGrade || '',
      ghostStepPx: ep.ghostStepPx ?? 0,
      ghostCopies: ep.ghostCopies ?? 1,
      mprtBlurPx: ep.mprtBlurPx ?? 0,
      scrollVelPx: ep.scrollVelPx ?? 0,
      shutterCoveredPct: ep.shutterCoveredPct ?? 100,
      imgSharpness: ep.imgSharpness ?? 0,
      centerSharpness: ep.centerSharpness ?? 0,
      edgeSharpness: ep.edgeSharpness ?? 0,
      centerBlurRatio: ep.centerBlurRatio ?? 1,
      lumaMean: ep.lumaMean ?? 0,
      lumaStd: ep.lumaStd ?? 0,
      flatFrac: ep.flatFrac ?? 0,
      whiteFrac: ep.whiteFrac ?? 0,
      blackFrac: ep.blackFrac ?? 0,
      seamScore: ep.seamScore ?? 0,
      blankFrames: ep.blankFrames ?? 0,
      viewSwitchMs: ep.viewSwitchMs ?? 0,
      anomalyCount: ep.anomalyCount ?? 0,
      by: ep.by,
      fps: ep.fps,
      hz: ep.hz,
      slowFrames: ep.slowFrames,
      handoverUsualMs: ep.handoverUsualMs,
      handoverMaxMs: ep.handoverMaxMs,
      frameWorkUsualMs: ep.frameWorkUsualMs,
      frameWorkMaxMs: ep.frameWorkMaxMs,
      intervalP50Ms: ep.intervalP50Ms,
      intervalP95Ms: ep.intervalP95Ms,
      intervalP99Ms: ep.intervalP99Ms,
      intervalWorstMs: ep.intervalWorstMs,
      shownLatencyMs: ep.shownLatencyMs,
      maxShownLateMs: ep.maxShownLateMs,
      maxDelayMs: ep.maxDelayMs,
    },
    primaryAction: ep.primaryAction,
    actions: ep.actions || [],
    causes: ep.causes || {},
    slowNotes: (ep.slowNotes || []).slice(0, 6),
    topStages: (ep.topStages || []).slice(0, 8),
    skipEvents: (ep.skipEvents || []).slice(0, 12),
    popEvents: (ep.popEvents || []).slice(0, 16),
    nearMissPops: (ep.nearMissPops || []).slice(0, 8),
    tierEvents: (ep.tierEvents || []).slice(0, 24),
    anomalies: (ep.anomalies || []).slice(0, 24),
    diagnostics: ep.diagnostics || {},
    trace: (ep.trace || []).slice(0, 32),
    reproSteps: ep.reproSteps || buildReproSteps(ep),
    repro: {
      githubPagesUrl: ep.reproUrls?.githubPages || '',
      spacesheepUrl: ep.reproUrls?.spacesheep || '',
      episodeApiUrl: `${baseUrl}/api/episodes/${id}`,
      episodeMarkdownUrl: `${baseUrl}/api/episodes/${id}?format=md`,
      cli: `node standalone/fenchel-nielsen/tools/repro-episode.mjs ${id}`,
    },
  };
}

/**
 * Build a compact, self-describing machine-readable telemetry report for AI performance agents.
 * Summarizes KPIs, device breakdown, top hotspots, worst skipped episodes, and recent skipped
 * episodes with full trace, stage culprits, and 1-click/CLI repro references.
 */
export function buildAgentReport({
  summary,
  worstEpisodes = [],
  recentSkippedEpisodes = [],
  worstPoppedEpisodes = [],
  worstGhostEpisodes = [],
  recentAnomalyEpisodes = [],
  recentIssueEpisodes = [],
  swipesReport = null,
  swipeCorpus = null,
  filters = {},
  baseUrl = 'https://fn-telemetry.mathornament.workers.dev',
  now = Date.now(),
  topN = 15,
  recentN = 15,
}) {
  const cleanBase = String(baseUrl || 'https://fn-telemetry.mathornament.workers.dev').replace(/\/+$/, '');
  const k = summary.kpis || {};
  const hotspotsSorted = [...(summary.byCombo || [])].sort(
    (a, b) =>
      ((b.skips > 0 || b.pops > 0 || b.tierChanges > 0 || b.totalAnomalies > 0 || b.severeGhostEpisodes > 0) ? 1 : 0) -
      ((a.skips > 0 || a.pops > 0 || a.tierChanges > 0 || a.totalAnomalies > 0 || a.severeGhostEpisodes > 0) ? 1 : 0) ||
      b.skips - a.skips ||
      b.pops - a.pops ||
      b.totalAnomalies - a.totalAnomalies ||
      b.severeGhostEpisodes - a.severeGhostEpisodes ||
      b.tierChanges - a.tierChanges ||
      b.maxDelayMs - a.maxDelayMs ||
      b.lastTs - a.lastTs
  );

  return {
    schemaVersion: '4.0',
    generatedAt: new Date(now).toISOString(),
    generatedAtMs: now,
    service: {
      name: 'Fenchel-Nielsen Operations & Skip Telemetry',
      description: 'Live frame-skip, rendering delay, perf-stage culprit, and gesture-trace telemetry from real user devices for automated performance optimization.',
      dashboardUrl: `${cleanBase}/`,
      targetUrls: {
        githubPages: GH_BASE_CUT,
        spacesheep: SPACESHEEP_BASE,
      },
      endpoints: {
        agentJson: `${cleanBase}/agent.json`,
        agentMarkdown: `${cleanBase}/agent.md`,
        llmsTxt: `${cleanBase}/llms.txt`,
        summary: `${cleanBase}/api/summary`,
        episodes: `${cleanBase}/api/episodes`,
        episodeById: `${cleanBase}/api/episodes/{id}`,
        swipes: `${cleanBase}/api/swipes`,
        swipeCorpus: `${cleanBase}/api/swipes/corpus`,
        exportCsv: `${cleanBase}/api/export?format=csv`,
        health: `${cleanBase}/api/health`,
      },
      queryParams: {
        window: '1h | 24h | 7d | 30d | all (default 7d)',
        device: 'exact deviceId',
        deviceMatch: 'case-insensitive substring match against device label/model/os/browser/gpu (e.g. Pixel, iPad, Safari)',
        host: 'all | github-pages | spacesheep | local',
        app: 'all | cut | simple',
        sig: 'exact orbifold signature (e.g. 3333, *432, 22infty)',
        print: 'print name (e.g. jets, chain, pebbles, weave, kagome, commas)',
        chart: 'chart name (e.g. disc, uhp, klein, globe, peirce)',
        action: 'action tag (e.g. drag, zoom, play, paint, slide, surface-drag)',
        onlySkips: '0 | 1',
        onlyPops: '0 | 1',
        onlyTierChanges: '0 | 1',
        onlyBlurry: '0 | 1',
        onlyGhosting: '0 | 1',
        onlyAnomalies: '0 | 1',
        onlyIssues: '0 | 1',
        sort: 'ts | skips | pops | popscore | tierchanges | ghost | anomalies | delay',
        top: '1..50 max hotspots & worstEpisodes (default 15)',
        recent: '1..50 max recentSkippedEpisodes (default 15)',
      },
      reproCli: 'node standalone/fenchel-nielsen/tools/repro-episode.mjs <episodeId> [--url https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-cut.html]',
      metricDefinitions: {
        skips: 'Frames missed/held/lost during the episode as measured by sync monitor.',
        pops: 'Perceptual visual discontinuities caught by the GPU 2-pass PBO pop detector or abrupt transition flags.',
        maxPopScore: 'Highest normalized pop score seen in episode (thresholds: 0.12-0.18 depending on transition/motion; useful for tuning near-misses).',
        tierChanges: 'Count of quality/tier, render-res, dye-res, child-zoom, or DRS transitions recorded during the episode.',
        fidPpt: 'Physical screen pixels per fluid/atlas texel (<= 1.65 sharp, <= 2.60 soft, > 2.60 blurry).',
        simPpt: 'Physical screen pixels per coarse velocity/advection texel.',
        ghostMax: 'Watson (2013) Window of Visibility scrolling ghosting severity score (0-2.0; >=0.40 moderate, >=0.70 severe).',
        ghostStepPx: 'Worst CSS-pixel displacement per frame step during scroll.',
        ghostCopies: 'Estimated visible stroboscopic ghost copies across ~55ms persistence window.',
        mprtBlurPx: 'Sample-and-hold MPRT blur width in CSS pixels.',
        shutterCoveredPct: 'Percentage of fast scrolling frames (>=3 px/step) covered by directional motion blur shutter.',
        imgSharpness: 'Empirical fine-gradient to macro-edge sharpness ratio measured from rendered pixels.',
        centerBlurRatio: 'Center-to-outer fine-sharpness ratio (<0.52 indicates pixelated center relative to corners).',
        blankFrames: 'Frames where empirical lumaStd < 0.015 with >=92% black or >=97% flat pixels.',
        viewSwitchMs: 'Elapsed ms from view/print switch to first rendered frame (>=150ms flags view-switch-stall).',
        anomalyCount: 'Total automated visual anomalies detected in episode (blank-screen, content-vanished, white-swath, center-pixelated, center-seam, severe-ghosting, drs-thrash, view-switch-stall, gl-error).',
        anomalies: 'Array of structured anomaly events with +tRelMs timestamps and empirical evidence.',
        by: 'Measurement mode: "shown" (Android Element Timing / SurfaceFlinger), "handover" (desktop draw-ahead handover timing), or "clock" (frame-clock interval).',
        handoverMaxMs: 'Worst ms elapsed from rAF timestamp until post-commit handover on draw-ahead desktops (> ~5.3 ms at 60 Hz misses vsync).',
        frameWorkMaxMs: 'Worst main-thread JS+WebGL frame work duration in ms.',
        intervalWorstMs: 'Longest inter-frame presentation interval in ms (~16.7 ms = 60 Hz, ~8.3 ms = 120 Hz).',
        maxShownLateMs: 'Worst browser-reported compositor lateness on mobile (ms beyond vsync due time).',
        topStages: 'Top slow perf.js stage durations (ms) recorded during the episode.',
        trace: 'Normalized [0..1] pointer/wheel/slider gestures relative to episode start for deterministic reproduction.',
        swipes: 'Structured per-swipe kinematics (dist, pathLen, straightness, dir, vMean, vRelease, vPeakPx, stepMaxPx) + coast tail (coastMs, frames, skips, pops, ghostMax, handedMaxMs, surrogate).',
      },
    },
    filters: {
      window: filters.window || '7d',
      device: filters.device || null,
      deviceMatch: filters.deviceMatch || null,
      host: filters.host || 'all',
      app: filters.app || 'all',
      sig: filters.sig || null,
      print: filters.print || null,
      chart: filters.chart || null,
      action: filters.action || null,
      onlySkips: !!filters.onlySkips,
      onlyPops: !!filters.onlyPops,
      onlyTierChanges: !!filters.onlyTierChanges,
      onlyBlurry: !!filters.onlyBlurry,
      onlyGhosting: !!filters.onlyGhosting,
      onlyAnomalies: !!filters.onlyAnomalies,
      onlyIssues: !!filters.onlyIssues,
      top: topN,
      recent: recentN,
    },
    kpis: {
      totalEpisodes: k.totalEpisodes || 0,
      skippedEpisodes: k.skippedEpisodes || 0,
      smoothEpisodes: k.smoothEpisodes || 0,
      poppedEpisodes: k.poppedEpisodes || 0,
      tierChangedEpisodes: k.tierChangedEpisodes || 0,
      softEpisodes: k.softEpisodes || 0,
      blurryEpisodes: k.blurryEpisodes || 0,
      ghostedEpisodes: k.ghostedEpisodes || 0,
      severeGhostEpisodes: k.severeGhostEpisodes || 0,
      anomalyEpisodes: k.anomalyEpisodes || 0,
      skippedPct: k.skippedPct || 0,
      totalSkips: k.totalSkips || 0,
      totalPops: k.totalPops || 0,
      totalTierChanges: k.totalTierChanges || 0,
      totalAnomalies: k.totalAnomalies || 0,
      totalBlankFrames: k.totalBlankFrames || 0,
      maxPopScore: k.maxPopScore || 0,
      maxGhostScore: k.maxGhostScore || 0,
      maxGhostStepPx: k.maxGhostStepPx || 0,
      worstPpt: k.worstPpt ?? null,
      worstCenterBlurRatio: k.worstCenterBlurRatio ?? null,
      anomalyKinds: k.anomalyKinds || {},
      totalFrames: k.totalFrames || 0,
      skipRatePer1kFrames: k.skipRatePer1kFrames || 0,
      popRatePer1kFrames: k.popRatePer1kFrames || 0,
      worstHandoverMs: k.worstHandoverMs || 0,
      worstFrameWorkMs: k.worstFrameWorkMs || 0,
      worstIntervalMs: k.worstIntervalMs || 0,
      worstShownLateMs: k.worstShownLateMs || 0,
      worstDelayMs: k.worstDelayMs || 0,
      activeDevices: k.activeDevices || 0,
      activeSessions: k.activeSessions || 0,
    },
    devices: (summary.devices || [])
      .filter((d) => d.episodes > 0)
      .slice(0, 30)
      .map((d) => ({
        deviceId: d.deviceId,
        label: d.deviceLabel,
        deviceClass: d.deviceClass,
        os: d.os,
        browser: d.browser,
        gpu: d.gpu,
        vp: d.vp,
        dpr: d.dpr,
        episodes: d.episodes,
        skippedEpisodes: d.skippedEpisodes,
        skips: d.skips,
        frames: d.frames,
        skipRatePer1kFrames: d.skipRatePer1kFrames,
        worstDelayMs: d.maxDelayMs,
        lastSeenIso: d.lastSeen ? new Date(d.lastSeen).toISOString() : null,
      })),
    breakdowns: {
      byPrint: (summary.byPrint || []).slice(0, 20).map((p) => ({
        print: p.print,
        skips: p.skips,
        episodes: p.episodes,
        skippedEpisodes: p.skippedEpisodes,
        frames: p.frames,
        skipRatePer1kFrames: p.skipRatePer1kFrames,
        maxDelayMs: p.maxDelayMs,
      })),
      byAction: (summary.byAction || []).slice(0, 20).map((a) => ({
        action: a.action,
        skips: a.skips,
        episodes: a.episodes,
        skippedEpisodes: a.skippedEpisodes,
        frames: a.frames,
        skipRatePer1kFrames: a.skipRatePer1kFrames,
        maxDelayMs: a.maxDelayMs,
      })),
      byOrbifold: (summary.byOrbifold || []).slice(0, 20).map((o) => ({
        sig: o.sig,
        kind: o.kind,
        skips: o.skips,
        episodes: o.episodes,
        skippedEpisodes: o.skippedEpisodes,
        frames: o.frames,
        skipRatePer1kFrames: o.skipRatePer1kFrames,
        maxDelayMs: o.maxDelayMs,
      })),
    },
    hotspots: hotspotsSorted.slice(0, topN).map((c, idx) => {
      const repro = c.reproUrls || buildReproUrls({
        id: c.sampleEpisodeId,
        startUrlHash: c.sampleStartHash,
        app: c.sampleApp,
      });
      return {
        rank: idx + 1,
        sig: c.sig,
        kind: c.kind,
        print: c.print,
        chart: c.chart,
        mode: c.mode,
        primaryAction: c.primaryAction,
        deviceId: c.deviceId,
        deviceLabel: c.deviceLabel,
        deviceClass: c.deviceClass,
        skips: c.skips,
        episodes: c.episodes,
        skippedEpisodes: c.skippedEpisodes,
        frames: c.frames,
        skipRatePer1kFrames: c.skipRatePer1kFrames,
        avgFps: c.avgFps,
        delaysMs: {
          handoverMax: c.maxHandoverMs,
          frameWorkMax: c.maxWorkMs,
          intervalWorst: c.maxIntervalMs,
          shownLateMax: c.maxShownLateMs,
        },
        causes: c.causes || {},
        topStages: (c.topStages || []).slice(0, 6),
        slowNotes: (c.slowNotes || []).slice(0, 4),
        lastSeenIso: c.lastTs ? new Date(c.lastTs).toISOString() : null,
        sampleEpisodeId: c.sampleEpisodeId || null,
        repro: c.sampleEpisodeId ? {
          githubPagesUrl: repro.githubPages,
          spacesheepUrl: repro.spacesheep,
          episodeApiUrl: `${cleanBase}/api/episodes/${c.sampleEpisodeId}`,
          cli: `node standalone/fenchel-nielsen/tools/repro-episode.mjs ${c.sampleEpisodeId}`,
        } : null,
      };
    }),
    worstEpisodes: worstEpisodes.slice(0, topN).map((ep) => formatAgentEpisode(ep, cleanBase)),
    recentSkippedEpisodes: recentSkippedEpisodes.slice(0, recentN).map((ep) => formatAgentEpisode(ep, cleanBase)),
    worstPoppedEpisodes: worstPoppedEpisodes.slice(0, topN).map((ep) => formatAgentEpisode(ep, cleanBase)),
    worstGhostEpisodes: worstGhostEpisodes.slice(0, topN).map((ep) => formatAgentEpisode(ep, cleanBase)),
    recentAnomalyEpisodes: recentAnomalyEpisodes.slice(0, recentN).map((ep) => formatAgentEpisode(ep, cleanBase)),
    recentIssueEpisodes: recentIssueEpisodes.slice(0, recentN).map((ep) => formatAgentEpisode(ep, cleanBase)),
    ...(swipesReport ? { swipesSummary: swipesReport } : {}),
    ...(swipeCorpus ? { swipeCorpus } : {}),
  };
}

/** Render a token-efficient Markdown brief from a `buildAgentReport()` object. */
export function buildAgentMarkdown(report) {
  const k = report.kpis || {};
  const f = report.filters || {};
  const anomKindStr = Object.entries(k.anomalyKinds || {}).map(([ak, av]) => `${ak}:${av}`).join(', ');
  const lines = [
    '# Fenchel–Nielsen Agent Performance Report',
    '',
    `- **Machine JSON:** ${report.service.endpoints.agentJson}`,
    `- **Dashboard:** ${report.service.dashboardUrl}`,
    `- **Generated:** \`${report.generatedAt}\` | **Window:** \`${f.window || '7d'}\`${f.deviceMatch ? ` | **deviceMatch:** \`${f.deviceMatch}\`` : ''}${f.device ? ` | **device:** \`${f.device}\`` : ''}${f.sig ? ` | **sig:** \`${f.sig}\`` : ''}${f.print ? ` | **print:** \`${f.print}\`` : ''}`,
    `- **Totals:** ${k.totalEpisodes} ops (${k.skippedEpisodes} skipped / ${k.skippedPct}%, ${k.smoothEpisodes} smooth), **${k.totalSkips} skips** / ${k.totalFrames} frames (**${k.skipRatePer1kFrames} skips/1k**)`,
    `- **Pops & Quality:** **${k.totalPops || 0} pops** (${k.poppedEpisodes || 0} ops, maxScore=${k.maxPopScore || 0}), ${k.totalTierChanges || 0} tier shifts (${k.tierChangedEpisodes || 0} ops), ${k.softEpisodes || 0} soft / ${k.blurryEpisodes || 0} blurry ops`,
    `- **Ghosting & Anomalies:** maxGhost=${k.maxGhostScore || 0} (step=${k.maxGhostStepPx || 0}px, ${k.ghostedEpisodes || 0} ghosted / ${k.severeGhostEpisodes || 0} severe ops), **${k.totalAnomalies || 0} anomalies** (${k.anomalyEpisodes || 0} ops, ${k.totalBlankFrames || 0} blank frames${anomKindStr ? `: ${anomKindStr}` : ''})`,
    `- **Worst Delays:** handover ${k.worstHandoverMs} ms · work ${k.worstFrameWorkMs} ms · interval ${k.worstIntervalMs} ms · shownLate ${k.worstShownLateMs} ms`,
  ];

  if (report.devices?.length) {
    lines.push('', '## Devices', '', '| Device | Class | Ops | Skips | Rate/1k | Worst Delay |', '|---|---|---:|---:|---:|---:|');
    for (const d of report.devices) {
      lines.push(`| ${d.label} | ${d.deviceClass} | ${d.episodes} (${d.skippedEpisodes} skipped) | ${d.skips} | ${d.skipRatePer1kFrames} | ${d.worstDelayMs} ms |`);
    }
  }

  if (report.hotspots?.length) {
    lines.push('', '## Top Hotspots', '', '| # | View | Action | Device | Skips | Rate/1k | Max HO / Work / Int / Late | Stages | Repro |', '|---:|---|---|---|---:|---:|---|---|---|');
    for (const h of report.hotspots) {
      const stages = (h.topStages || []).slice(0, 3).map((s) => `${s.name}:${s.maxMs ?? s.ms}ms`).join(', ') || '-';
      const d = h.delaysMs || {};
      const reproCmd = h.repro ? `\`${h.repro.cli}\`` : '-';
      lines.push(`| ${h.rank} | \`${h.sig}\` · ${h.print} · ${h.chart} | ${h.primaryAction || '-'} | ${h.deviceLabel} | ${h.skips} | ${h.skipRatePer1kFrames} | ${d.handoverMax}/${d.frameWorkMax}/${d.intervalWorst}/${d.shownLateMax} ms | ${stages} | ${reproCmd} |`);
    }
  }

  if (report.recentSkippedEpisodes?.length) {
    lines.push('', '## Recent Skipped Episodes', '');
    for (const ep of report.recentSkippedEpisodes.slice(0, 10)) {
      const m = ep.metrics;
      const stages = (ep.topStages || []).slice(0, 3).map((s) => `${s.name}:${s.ms}ms`).join(', ');
      lines.push(`- **#${ep.id}** (${ep.tsIso}): \`${ep.view.sig}\` · ${ep.view.print} · ${ep.view.chart} · ${ep.device.label} — **${m.skips} skips**/${m.frames}f, fps=${m.fps}/${m.hz}Hz, maxDelay=${m.maxDelayMs}ms${stages ? ` [${stages}]` : ''} → \`${ep.repro.cli}\``);
    }
  }

  if (report.swipesSummary && report.swipesSummary.totalSwipes > 0) {
    const sw = report.swipesSummary;
    const q = sw.quantiles || {};
    lines.push(
      '',
      '## Swipes & Corpus',
      '',
      `- **Swipes:** ${sw.totalSwipes} total (${sw.flicks} flicks / ${sw.drags} drags, touch=${sw.touchSwipes}, surrogate=${sw.surrogateSwipes}), **${sw.totalSkips} skips**, ${sw.totalPops} pops`,
      `- **Kinematics (p50 / p90):** dt=${q.dtMs?.p50 ?? 0}/${q.dtMs?.p90 ?? 0}ms · dist=${q.dist?.p50 ?? 0}/${q.dist?.p90 ?? 0} · vMean=${q.vMean?.p50 ?? 0}/${q.vMean?.p90 ?? 0} scr/s · vRelease=${q.vRelease?.p50 ?? 0}/${q.vRelease?.p90 ?? 0} scr/s · handedMax=${q.handedMaxMs?.p50 ?? 0}/${q.handedMaxMs?.p90 ?? 0}ms`,
    );
    if (report.swipeCorpus?.combos?.length) {
      lines.push('', '| View | Swipes | Flicks | Skips | Dir | Med dt | Med dist |', '|---|---:|---:|---:|---|---:|---:|');
      for (const c of report.swipeCorpus.combos.slice(0, 8)) {
        lines.push(`| \`${c.sig}\` · ${c.print} · ${c.chart} | ${c.swipes} | ${c.flicks} | ${c.skips} | ${c.dominantDir} | ${c.medianDtMs}ms | ${c.medianDist} |`);
      }
    }
  }

  lines.push(
    '',
    '## Query Tips for Agents',
    `- Full machine JSON: \`${report.service.endpoints.agentJson}\``,
    `- Filter by device substring: \`${report.service.endpoints.agentJson}?deviceMatch=Pixel&window=24h\``,
    `- Inspect single episode JSON: \`${report.service.endpoints.agentJson.replace('/agent.json', '/api/episodes/<id>')}\``,
  );

  return lines.join('\n') + '\n';
}

function quantilesOf(values, digits = 3) {
  const clean = values.filter((v) => v !== null && v !== undefined && Number.isFinite(Number(v))).map(Number);
  if (!clean.length) return { count: 0, p25: 0, p50: 0, p75: 0, p90: 0, max: 0 };
  clean.sort((a, b) => a - b);
  const pick = (q) => {
    const pos = q * (clean.length - 1);
    const lo = Math.floor(pos);
    const hi = Math.min(clean.length - 1, Math.ceil(pos));
    const val = lo === hi ? clean[lo] : clean[lo] + (clean[hi] - clean[lo]) * (pos - lo);
    const mul = 10 ** digits;
    return Math.round(val * mul) / mul;
  };
  const mul = 10 ** digits;
  return {
    count: clean.length,
    p25: pick(0.25),
    p50: pick(0.50),
    p75: pick(0.75),
    p90: pick(0.90),
    max: Math.round(clean[clean.length - 1] * mul) / mul,
  };
}

export function rowToSwipe(row, deviceMap = null) {
  const devRow = deviceMap && row.device_id ? deviceMap.get(row.device_id) : null;
  const deviceLabel = (devRow && (devRow.alias || devRow.auto_name)) || row.device_id || 'Unknown device';
  const deviceClass = (devRow && devRow.device_class) || 'desktop';
  return {
    id: Number(row.id),
    episodeId: Number(row.episode_id),
    ts: Number(row.ts),
    deviceId: row.device_id || '',
    deviceLabel,
    deviceClass,
    sig: row.sig || '',
    kind: row.kind || '',
    print: row.print || '',
    chart: row.chart || '',
    mode: row.mode || '',
    op: row.op || 'drag',
    target: row.target || 'pattern',
    tRelMs: Number(row.t_rel_ms || 0),
    dtMs: Number(row.dt_ms || 0),
    coastMs: Number(row.coast_ms || 0),
    x0: round3(row.x0 || 0),
    y0: round3(row.y0 || 0),
    x1: round3(row.x1 || 0),
    y1: round3(row.y1 || 0),
    dist: round3(row.dist || 0),
    pathLen: round3(row.path_len || 0),
    straightness: round3(row.straightness ?? 1),
    angleDeg: Math.round(Number(row.angle_deg || 0)),
    dir: row.dir || 'diag',
    flick: !!row.flick,
    ptr: row.ptr || 'touch',
    fingers: Number(row.fingers || 1),
    vMean: round3(row.v_mean || 0),
    vRelease: round3(row.v_release || 0),
    vPeakPx: round1(row.v_peak_px || 0),
    stepMaxPx: round1(row.step_max_px || 0),
    frames: Number(row.frames || 0),
    skips: Number(row.skips || 0),
    pops: Number(row.pops || 0),
    tierChanges: Number(row.tier_changes || 0),
    ghostMax: round3(row.ghost_max || 0),
    firstFrameMs: row.first_frame_ms !== null && row.first_frame_ms !== undefined ? round1(row.first_frame_ms) : null,
    handedMaxMs: round2(row.handed_max_ms || 0),
    surrogate: !!row.surrogate,
    backfilled: !!row.backfilled,
  };
}

export function parseSwipeFilters(searchParams, options = {}) {
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const defaultWindow = options.defaultWindow || '7d';
  const rawWin = (searchParams.get('window') || defaultWindow).toLowerCase();
  const windowKey = Object.prototype.hasOwnProperty.call(WINDOW_MS, rawWin) ? rawWin : defaultWindow;
  const winSpan = WINDOW_MS[windowKey];
  const windowStartTs = winSpan ? now - winSpan : null;

  const device = sanitizeStr(searchParams.get('device') || '', 128);
  const sig = sanitizeStr(searchParams.get('sig') || '', 64);
  const print = sanitizeStr(searchParams.get('print') || '', 64);
  const chart = sanitizeStr(searchParams.get('chart') || '', 64);
  const dirRaw = sanitizeStr(searchParams.get('dir') || '', 16).toLowerCase();
  const dir = VALID_SWIPE_DIRS.has(dirRaw) ? dirRaw : '';
  const ptr = sanitizeStr(searchParams.get('ptr') || '', 16).toLowerCase();
  const flickRaw = searchParams.get('flick');
  const flick = flickRaw === '1' || flickRaw === 'true' ? 1 : (flickRaw === '0' || flickRaw === 'false' ? 0 : null);
  const surrogateRaw = searchParams.get('surrogate');
  const surrogate = surrogateRaw === '1' || surrogateRaw === 'true' ? 1 : (surrogateRaw === '0' || surrogateRaw === 'false' ? 0 : null);
  const onlySkips = searchParams.get('onlySkips') === '1' || searchParams.get('onlySkips') === 'true';
  const onlyIssues = searchParams.get('onlyIssues') === '1' || searchParams.get('onlyIssues') === 'true';

  const bucketFromRaw = searchParams.get('bucketFrom');
  const bucketToRaw = searchParams.get('bucketTo');
  const bucketFrom = bucketFromRaw !== null && bucketFromRaw !== '' && Number.isFinite(Number(bucketFromRaw))
    ? Math.round(Number(bucketFromRaw)) : null;
  const bucketTo = bucketToRaw !== null && bucketToRaw !== '' && Number.isFinite(Number(bucketToRaw))
    ? Math.round(Number(bucketToRaw)) : null;

  const sortParam = (searchParams.get('sort') || 'ts').toLowerCase();
  let sortSql = 'ts DESC, id DESC';
  if (sortParam === 'skips') sortSql = 'skips DESC, handed_max_ms DESC, ts DESC, id DESC';
  else if (sortParam === 'pops') sortSql = 'pops DESC, skips DESC, ts DESC, id DESC';
  else if (sortParam === 'vpeak') sortSql = 'v_peak_px DESC, v_mean DESC, ts DESC, id DESC';
  else if (sortParam === 'dist') sortSql = 'dist DESC, ts DESC, id DESC';
  else if (sortParam === 'handed') sortSql = 'handed_max_ms DESC, skips DESC, ts DESC, id DESC';

  const maxLim = options.maxLimit || MAX_LIMIT;
  const defLim = options.defaultLimit || DEFAULT_LIMIT;
  const rawLimit = searchParams.get('limit');
  const limit = rawLimit !== null && rawLimit !== '' ? clampInt(rawLimit, 1, maxLim, defLim) : defLim;
  const rawOffset = searchParams.get('offset');
  const offset = rawOffset !== null && rawOffset !== '' ? clampInt(rawOffset, 0, 10000000, 0) : 0;

  const clauses = [];
  const params = [];
  if (windowStartTs !== null) { clauses.push('ts >= ?'); params.push(windowStartTs); }
  if (bucketFrom !== null) { clauses.push('ts >= ?'); params.push(bucketFrom); }
  if (bucketTo !== null) { clauses.push('ts < ?'); params.push(bucketTo); }
  if (device) { clauses.push('device_id = ?'); params.push(device); }
  if (sig) { clauses.push('sig = ?'); params.push(sig); }
  if (print) { clauses.push('print = ?'); params.push(print); }
  if (chart) { clauses.push('chart = ?'); params.push(chart); }
  if (dir) { clauses.push('dir = ?'); params.push(dir); }
  if (ptr) { clauses.push('ptr = ?'); params.push(ptr); }
  if (flick !== null) { clauses.push('flick = ?'); params.push(flick); }
  if (surrogate !== null) { clauses.push('surrogate = ?'); params.push(surrogate); }
  if (onlySkips) { clauses.push('skips > 0'); }
  if (onlyIssues) { clauses.push('(skips > 0 OR pops > 0 OR ghost_max >= 0.40)'); }

  return {
    window: windowKey,
    windowStartTs,
    windowEndTs: now,
    device,
    sig,
    print,
    chart,
    dir,
    ptr,
    flick,
    surrogate,
    onlySkips,
    onlyIssues,
    sort: sortParam,
    sortSql,
    limit,
    offset,
    whereSql: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '',
    whereParams: params,
  };
}

export function buildSwipesReport(swipeRows = [], deviceRows = [], { limit = 50 } = {}) {
  const deviceMap = new Map();
  for (const d of deviceRows) deviceMap.set(d.device_id, d);

  const items = swipeRows.map((r) => (r && r.episodeId !== undefined ? r : rowToSwipe(r, deviceMap)));
  const totalSwipes = items.length;
  let flicks = 0;
  let drags = 0;
  let touchSwipes = 0;
  let mouseSwipes = 0;
  let surrogateSwipes = 0;
  let skippedSwipes = 0;
  let poppedSwipes = 0;
  let totalSkips = 0;
  let totalPops = 0;

  const dtArr = [];
  const distArr = [];
  const vMeanArr = [];
  const vReleaseArr = [];
  const vPeakArr = [];
  const stepMaxArr = [];
  const coastArr = [];
  const handedArr = [];
  const firstFrameArr = [];

  const byDir = {
    vert: { count: 0, flicks: 0, skips: 0, pct: 0 },
    horiz: { count: 0, flicks: 0, skips: 0, pct: 0 },
    diag: { count: 0, flicks: 0, skips: 0, pct: 0 },
  };
  const byPtr = {};
  const byTarget = {};
  const comboMap = new Map();

  for (const s of items) {
    if (s.flick) flicks++;
    else drags++;
    if (s.ptr === 'touch') touchSwipes++;
    else if (s.ptr === 'mouse') mouseSwipes++;
    if (s.surrogate) surrogateSwipes++;
    if (s.skips > 0) skippedSwipes++;
    if (s.pops > 0) poppedSwipes++;
    totalSkips += s.skips;
    totalPops += s.pops;

    if (s.dtMs > 0) dtArr.push(s.dtMs);
    if (s.dist > 0) distArr.push(s.dist);
    if (s.vMean > 0) vMeanArr.push(s.vMean);
    if (s.vRelease > 0) vReleaseArr.push(s.vRelease);
    if (s.vPeakPx > 0) vPeakArr.push(s.vPeakPx);
    if (s.stepMaxPx > 0) stepMaxArr.push(s.stepMaxPx);
    if (s.coastMs > 0) coastArr.push(s.coastMs);
    if (s.handedMaxMs > 0) handedArr.push(s.handedMaxMs);
    if (s.firstFrameMs !== null && s.firstFrameMs !== undefined) firstFrameArr.push(s.firstFrameMs);

    const dk = byDir[s.dir] ? s.dir : 'diag';
    byDir[dk].count++;
    if (s.flick) byDir[dk].flicks++;
    byDir[dk].skips += s.skips;

    const pk = s.ptr || 'touch';
    if (!byPtr[pk]) byPtr[pk] = { count: 0, flicks: 0, skips: 0 };
    byPtr[pk].count++;
    if (s.flick) byPtr[pk].flicks++;
    byPtr[pk].skips += s.skips;

    const tk = s.target || 'pattern';
    if (!byTarget[tk]) byTarget[tk] = { count: 0, flicks: 0, skips: 0 };
    byTarget[tk].count++;
    if (s.flick) byTarget[tk].flicks++;
    byTarget[tk].skips += s.skips;

    const cKey = `${s.sig}|${s.kind}|${s.print}|${s.chart}`;
    let c = comboMap.get(cKey);
    if (!c) {
      c = {
        sig: s.sig,
        kind: s.kind,
        print: s.print,
        chart: s.chart,
        mode: s.mode,
        swipes: 0,
        flicks: 0,
        surrogateSwipes: 0,
        skips: 0,
        pops: 0,
        ghostMax: 0,
        handedMaxMs: 0,
        dts: [],
        dists: [],
        vMeans: [],
        dirs: { vert: 0, horiz: 0, diag: 0 },
        sampleSwipe: s,
      };
      comboMap.set(cKey, c);
    }
    c.swipes++;
    if (s.flick) c.flicks++;
    if (s.surrogate) c.surrogateSwipes++;
    c.skips += s.skips;
    c.pops += s.pops;
    if (s.ghostMax > c.ghostMax) c.ghostMax = s.ghostMax;
    if (s.handedMaxMs > c.handedMaxMs) c.handedMaxMs = s.handedMaxMs;
    if (s.dtMs > 0) c.dts.push(s.dtMs);
    if (s.dist > 0) c.dists.push(s.dist);
    if (s.vMean > 0) c.vMeans.push(s.vMean);
    c.dirs[dk]++;
  }

  for (const dk of ['vert', 'horiz', 'diag']) {
    byDir[dk].pct = totalSwipes > 0 ? round1((byDir[dk].count * 100) / totalSwipes) : 0;
  }

  const byCombo = [...comboMap.values()]
    .map((c) => {
      const domDir = Object.entries(c.dirs).sort((a, b) => b[1] - a[1])[0]?.[0] || 'diag';
      return {
        sig: c.sig,
        kind: c.kind,
        print: c.print,
        chart: c.chart,
        mode: c.mode,
        swipes: c.swipes,
        flicks: c.flicks,
        surrogateSwipes: c.surrogateSwipes,
        skips: c.skips,
        pops: c.pops,
        vMeanP50: quantilesOf(c.vMeans, 3).p50,
        distP50: quantilesOf(c.dists, 3).p50,
        dtP50: quantilesOf(c.dts, 0).p50,
        dominantDir: domDir,
        ghostMax: round3(c.ghostMax),
        handedMaxMs: round2(c.handedMaxMs),
        sampleSwipe: c.sampleSwipe,
      };
    })
    .sort((a, b) => (b.skips + b.pops) - (a.skips + a.pops) || b.swipes - a.swipes)
    .slice(0, 15);

  const recent = [...items]
    .sort((a, b) => b.ts - a.ts || b.id - a.id)
    .slice(0, clampInt(limit, 1, 200, 50));

  return {
    totalSwipes,
    flicks,
    drags,
    touchSwipes,
    mouseSwipes,
    surrogateSwipes,
    skippedSwipes,
    poppedSwipes,
    totalSkips,
    totalPops,
    quantiles: {
      dtMs: quantilesOf(dtArr, 0),
      dist: quantilesOf(distArr, 3),
      vMean: quantilesOf(vMeanArr, 3),
      vRelease: quantilesOf(vReleaseArr, 3),
      vPeakPx: quantilesOf(vPeakArr, 1),
      stepMaxPx: quantilesOf(stepMaxArr, 1),
      coastMs: quantilesOf(coastArr, 0),
      handedMaxMs: quantilesOf(handedArr, 2),
      firstFrameMs: quantilesOf(firstFrameArr, 1),
    },
    byDir,
    byPtr,
    byTarget,
    byCombo,
    recent,
  };
}

export function buildSwipeCorpus(swipeRows = [], deviceRows = [], { maxTemplates = 12, maxCombos = 10 } = {}) {
  const report = buildSwipesReport(swipeRows, deviceRows, { limit: 1 });
  const deviceMap = new Map();
  for (const d of deviceRows) deviceMap.set(d.device_id, d);
  const items = swipeRows.map((r) => (r && r.episodeId !== undefined ? r : rowToSwipe(r, deviceMap)));

  const archMap = new Map();
  for (const s of items) {
    const key = `${s.ptr}|${s.dir}|${s.flick ? 1 : 0}`;
    let g = archMap.get(key);
    if (!g) {
      g = { ptr: s.ptr, dir: s.dir, flick: !!s.flick, items: [] };
      archMap.set(key, g);
    }
    g.items.push(s);
  }

  const archetypes = [...archMap.values()]
    .map((g) => {
      const qDt = quantilesOf(g.items.map((x) => x.dtMs), 0);
      const qDist = quantilesOf(g.items.map((x) => x.dist), 3);
      const qV = quantilesOf(g.items.map((x) => x.vMean), 3);
      const qVr = quantilesOf(g.items.map((x) => x.vRelease), 3);
      const qVp = quantilesOf(g.items.map((x) => x.vPeakPx), 1);
      // Pick the item closest to median (dist, dtMs) as canonical template.
      let rep = g.items[0];
      let bestErr = Infinity;
      for (const it of g.items) {
        const err = Math.abs(it.dist - qDist.p50) * 10 + Math.abs(it.dtMs - qDt.p50) / 100;
        if (err < bestErr) {
          bestErr = err;
          rep = it;
        }
      }
      return {
        ptr: g.ptr,
        dir: g.dir,
        flick: g.flick,
        count: g.items.length,
        share: items.length > 0 ? round3(g.items.length / items.length) : 0,
        x0: rep.x0,
        y0: rep.y0,
        x1: rep.x1,
        y1: rep.y1,
        dtMs: qDt.p50 || rep.dtMs,
        dist: qDist.p50 || rep.dist,
        vMean: qV.p50,
        vRelease: qVr.p50,
        vPeakPx: qVp.p50,
      };
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, clampInt(maxTemplates, 1, 32, 12));

  const combos = report.byCombo.slice(0, clampInt(maxCombos, 1, 25, 10)).map((c) => {
    const ss = c.sampleSwipe || {};
    return {
      sig: c.sig,
      kind: c.kind,
      print: c.print,
      chart: c.chart,
      mode: c.mode,
      swipes: c.swipes,
      flicks: c.flicks,
      skips: c.skips,
      pops: c.pops,
      skipRate: c.swipes > 0 ? round3(c.skips / c.swipes) : 0,
      dominantDir: c.dominantDir,
      medianDtMs: c.dtP50,
      medianDist: c.distP50,
      medianVMean: c.vMeanP50,
      sample: {
        x0: ss.x0 ?? 0.5,
        y0: ss.y0 ?? 0.72,
        x1: ss.x1 ?? 0.5,
        y1: ss.y1 ?? 0.32,
        dtMs: ss.dtMs || 90,
        flick: ss.flick !== undefined ? !!ss.flick : true,
        ptr: ss.ptr || 'touch',
      },
    };
  });

  return {
    summary: {
      totalSwipes: report.totalSwipes,
      flickCount: report.flicks,
      flickPct: report.totalSwipes > 0 ? round1((report.flicks * 100) / report.totalSwipes) : 0,
      surrogateSwipes: report.surrogateSwipes,
      quantiles: report.quantiles,
    },
    archetypes,
    combos,
  };
}
