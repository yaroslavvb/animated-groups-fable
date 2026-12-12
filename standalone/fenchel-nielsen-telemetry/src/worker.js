// worker.js — Cloudflare Worker + D1 backend for Fenchel-Nielsen operations & skip telemetry.

import {
  COMPACT_EPISODE_SELECT,
  EXPORT_MAX_LIMIT,
  MAX_BODY_BYTES,
  buildAgentMarkdown,
  buildAgentReport,
  buildExportMarkdown,
  buildReproSteps,
  buildSummary,
  clampInt,
  episodesToCsv,
  formatApproxLocation,
  formatEpisodeMarkdown,
  ipToApproxPrefix,
  isPrivateIp,
  lookupApproxLocation,
  normalizeIngestPayload,
  parseQueryFilters,
  parseSwipeFilters,
  rowToEpisode,
  sanitizeStr,
} from './stats.js';
import {
  queryAgentTopEpisodesFromDb,
  queryLegacyByViewFromDb,
  querySummaryFromDb,
  querySwipesFromDb,
  withEpisodeDeviceMatch,
  withSwipeDeviceMatch,
} from './sql-queries.js';

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Telemetry-Key',
  'Access-Control-Max-Age': '86400',
};

export const OWNER_DEVICE_IDS = Object.freeze([
  'dev_ff916c28cd724398',
  'dev_7c9b44cc6ffa46e5',
  'dev_a3c42aea241b4650',
  'dev_9a4067f647c343ed',
  'dev_917677e46a194b1f',
  'dev_4979a2998dd14bc6',
  'dev_237a763591744822',
  'dev_15a5141c7c6a4848',
  'dev_1918daf1024f403c',
  'dev_7b892b797c7b4252',
  'dev_b798d284fb4a43ce',
  'dev_9552f207cb6c4875',
]);
const OWNER_DEVICE_ID_SET = new Set(OWNER_DEVICE_IDS);
const OWNER_IP_LOOKBACK_MS = 30 * 86400_000;
const DASHBOARD_AUTH_COOKIE = 'fn_dash_auth';
const DASHBOARD_COOKIE_TTL_SEC = 365 * 86400;
// SHA-256 hex digest of the dashboard gate password (overrideable via env.DASHBOARD_PASS_SHA256).
const DEFAULT_DASHBOARD_PASS_SHA256 = '603afba73d6ba02dcae9891d97316f0eafc133b14bf54b87f14a77e5a71286b6';

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text || ''));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function constantTimeEqual(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  const len = Math.max(sa.length, sb.length);
  let diff = sa.length ^ sb.length;
  for (let i = 0; i < len; i++) {
    diff |= (sa.charCodeAt(i) || 0) ^ (sb.charCodeAt(i) || 0);
  }
  return diff === 0;
}

function parseCookies(cookieHeader) {
  const out = new Map();
  if (!cookieHeader || typeof cookieHeader !== 'string') return out;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k) out.set(k, v);
  }
  return out;
}

function resolveExpectedPassHash(env) {
  const custom = sanitizeStr(env?.DASHBOARD_PASS_SHA256 || '', 128).toLowerCase();
  return /^[0-9a-f]{64}$/.test(custom) ? custom : DEFAULT_DASHBOARD_PASS_SHA256;
}

async function createAuthToken(expectedPassHash, nowTs) {
  const expMs = Math.round(nowTs) + DASHBOARD_COOKIE_TTL_SEC * 1000;
  const sig = await sha256Hex(`fn-dash-cookie-v1:${expectedPassHash}:${expMs}`);
  return `${expMs}.${sig}`;
}

async function verifyAuthToken(token, expectedPassHash, nowTs) {
  if (!token || typeof token !== 'string') return false;
  const dot = token.indexOf('.');
  if (dot <= 0) return false;
  const expStr = token.slice(0, dot);
  const sigHex = token.slice(dot + 1).toLowerCase();
  if (!/^\d{10,16}$/.test(expStr) || !/^[0-9a-f]{64}$/.test(sigHex)) return false;
  if (Number(expStr) <= nowTs) return false;
  const expectedSig = await sha256Hex(`fn-dash-cookie-v1:${expectedPassHash}:${expStr}`);
  return constantTimeEqual(sigHex, expectedSig);
}

function makeAuthCookieHeader(token, isHttps) {
  return `${DASHBOARD_AUTH_COOKIE}=${token}; Path=/; Max-Age=${DASHBOARD_COOKIE_TTL_SEC}; HttpOnly; SameSite=Lax${isHttps ? '; Secure' : ''}`;
}

/**
 * Deleting records and renaming a device take a key (Sat 12 Dec 2026; the Orbiflow Hub's first open item). This
 * address stands in the source of a public page, and until then anyone who read it could erase the record his notes
 * are checked against. The key is its own: neither the dashboard's password nor its cookie opens these calls. The
 * Worker holds the key's SHA-256 alone, the Cloudflare secret WRITE_KEY_SHA256 (scripts/new-secret.sh write-key
 * makes the key and sets it); without that secret nothing can be deleted or renamed. Returns the refusal, or null
 * where the key is the right one.
 */
async function refuseWrite(request, env) {
  const want = sanitizeStr(env?.WRITE_KEY_SHA256 || '', 128).toLowerCase();
  const bearer = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') || '');
  const key = (request.headers.get('x-telemetry-key') || (bearer ? bearer[1] : '')).trim().slice(0, 256);
  const refuse = (error) => jsonResponse({ ok: false, needsKey: true, error }, 401, { 'Cache-Control': 'no-store' });
  if (!/^[0-9a-f]{64}$/.test(want)) return refuse('locked: no key has been set (scripts/new-secret.sh write-key)');
  if (!key) return refuse('a key is needed to delete records or rename a device');
  return constantTimeEqual(await sha256Hex(key), want) ? null : refuse('that is not the key');
}

function isDashboardPath(pathname) {
  return pathname === '/' || pathname === '/index.html' || pathname === '/index';
}

function escHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[c]);
}

function renderLoginGateHtml(errorMsg = '') {
  const errBlock = errorMsg
    ? `<div class="gate-err" role="alert">${escHtml(errorMsg)}</div>`
    : '<div class="gate-err" id="gate-err" role="alert" hidden></div>';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>Telemetry Access</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
      padding: 20px; background: #070c0f; color: #e7f1f3;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
    }
    .gate-card {
      width: min(380px, 100%); background: #0d1519; border: 1px solid #1e313a;
      border-radius: 14px; padding: 24px 22px; box-shadow: 0 16px 40px rgba(0, 0, 0, 0.5);
    }
    h1 { margin: 0 0 6px; font-size: 18px; font-weight: 700; letter-spacing: -0.01em; }
    p { margin: 0 0 18px; font-size: 13px; color: #8da6b0; line-height: 1.45; }
    label { display: block; font-size: 11.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #8da6b0; margin-bottom: 6px; }
    input[type="password"] {
      width: 100%; padding: 10px 12px; border-radius: 8px; border: 1px solid #2b4552;
      background: #070c0f; color: #e7f1f3; font-size: 15px; outline: none;
    }
    input[type="password"]:focus { border-color: #2dd4bf; }
    button {
      margin-top: 14px; width: 100%; padding: 10px 14px; border-radius: 8px; border: none;
      background: #2dd4bf; color: #04221f; font-size: 14px; font-weight: 700; cursor: pointer;
    }
    button:hover { filter: brightness(1.06); }
    button:disabled { opacity: 0.6; cursor: wait; }
    .gate-err {
      margin-top: 12px; padding: 8px 10px; border-radius: 8px; font-size: 12.5px;
      background: rgba(244, 63, 94, 0.15); border: 1px solid rgba(251, 113, 133, 0.38); color: #fb7185;
    }
    .gate-err[hidden] { display: none; }
  </style>
</head>
<body>
  <main class="gate-card">
    <h1>Telemetry Dashboard</h1>
    <p>Unrecognized device. Enter the dashboard password to unlock this browser.</p>
    <form id="gate-form" method="POST" action="/api/auth">
      <label for="gate-password">Password</label>
      <input id="gate-password" name="password" type="password" autocomplete="current-password" required autofocus>
      <button id="gate-submit" type="submit">Unlock Dashboard</button>
      ${errBlock}
    </form>
  </main>
  <script>
  (() => {
    const form = document.getElementById('gate-form');
    const inp = document.getElementById('gate-password');
    const btn = document.getElementById('gate-submit');
    const err = document.querySelector('.gate-err');
    if (!form) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (err) { err.hidden = true; err.textContent = ''; }
      btn.disabled = true;
      try {
        const res = await fetch('/api/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ password: inp ? inp.value : '' }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.ok) {
          location.reload();
          return;
        }
        if (err) {
          err.textContent = data.error || 'Incorrect password.';
          err.hidden = false;
        }
        if (inp) { inp.select(); inp.focus(); }
      } catch {
        form.submit();
      } finally {
        btn.disabled = false;
      }
    });
  })();
  </script>
</body>
</html>`;
}

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function textResponse(body, status = 200, contentType = 'text/plain; charset=utf-8', extraHeaders = {}) {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': contentType,
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

const UPSERT_DEVICE_SQL = `
  INSERT INTO devices (
    device_id, alias, auto_name, device_class, os, browser, gpu, vp, dpr,
    first_seen, last_seen, episode_count, total_skips, total_pops, last_ip
  ) VALUES (?, NULL, ?, COALESCE(NULLIF(?, ''), 'desktop'), ?, ?, ?, ?, CASE WHEN ? > 0 THEN ? ELSE 1 END, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(device_id) DO UPDATE SET
    auto_name = CASE WHEN excluded.auto_name != '' THEN excluded.auto_name ELSE devices.auto_name END,
    device_class = CASE WHEN ? != '' THEN ? ELSE devices.device_class END,
    os = CASE WHEN excluded.os != '' AND excluded.os != 'Unknown' THEN excluded.os ELSE devices.os END,
    browser = CASE WHEN excluded.browser != '' AND excluded.browser != 'Unknown' THEN excluded.browser ELSE devices.browser END,
    gpu = CASE WHEN excluded.gpu != '' THEN excluded.gpu ELSE devices.gpu END,
    vp = CASE WHEN excluded.vp != '' THEN excluded.vp ELSE devices.vp END,
    dpr = CASE WHEN ? > 0 THEN ? ELSE devices.dpr END,
    first_seen = MIN(COALESCE(devices.first_seen, excluded.first_seen), excluded.first_seen),
    last_seen = MAX(COALESCE(devices.last_seen, excluded.last_seen), excluded.last_seen),
    episode_count = COALESCE(devices.episode_count, 0) + excluded.episode_count,
    total_skips = COALESCE(devices.total_skips, 0) + excluded.total_skips,
    total_pops = COALESCE(devices.total_pops, 0) + COALESCE(excluded.total_pops, 0),
    last_ip = CASE WHEN excluded.last_ip != '' THEN excluded.last_ip ELSE devices.last_ip END
`;

const INSERT_EPISODE_SQL = `
  INSERT INTO episodes (
    ts, received_at, episode_start_ts, duration_ms, session_id, device_id, device_name,
    host, origin, app, build_id, mark_face, pacer_div, draw_hz,
    reason, sig, kind, print, chart, mode, jets_look,
    zoom, tier, tier_min, tier_max, tier_changes,
    toy, decomposing, playing, start_url_hash, url_hash,
    frames, skips, total_skips, pops, total_pops, pop_readbacks, max_pop_score,
    fid_grade, fid_worst_grade, fid_ppt, fid_worst_ppt,
    dye_res, sim_res, drs_scale, child_active, gpu_ready, fid_source, canvas_px, display_filter, bloom_levels,
    by_method, fps, hz, slow_frames,
    handover_usual_ms, handover_max_ms, frame_work_usual_ms, frame_work_max_ms,
    interval_p50_ms, interval_p95_ms, interval_p99_ms, interval_worst_ms,
    shown_latency_ms, max_shown_late_ms, primary_action,
    actions_json, causes_json, slow_notes_json, top_stages_json,
    skip_events_json, pop_events_json, near_miss_pops_json, tier_events_json,
    fidelity_json, diagnostics_json, trace_json, device_json,
    ghost_max, ghost_grade, ghost_step_px, ghost_copies, mprt_blur_px, scroll_vel_px, shutter_covered_pct,
    img_sharpness, center_sharpness, edge_sharpness, center_blur_ratio, luma_mean, luma_std, flat_frac, white_frac, black_frac, seam_score, blank_frames,
    view_switch_ms, anomaly_count, anomalies_json
  ) VALUES (
    ?, ?, ?, ?, ?, ?, ?,
    ?, ?, ?, ?, ?, ?, ?,
    ?, ?, ?, ?, ?, ?, ?,
    ?, ?, ?, ?, ?,
    ?, ?, ?, ?, ?,
    ?, ?, ?, ?, ?, ?, ?,
    ?, ?, ?, ?,
    ?, ?, ?, ?, ?, ?, ?, ?, ?,
    ?, ?, ?, ?,
    ?, ?, ?, ?,
    ?, ?, ?, ?,
    ?, ?, ?,
    ?, ?, ?, ?,
    ?, ?, ?, ?,
    ?, ?, ?, ?,
    ?, ?, ?, ?, ?, ?, ?,
    ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
    ?, ?, ?
  )
`;

function buildDeviceMap(deviceRows) {
  const map = new Map();
  for (const d of deviceRows || []) {
    map.set(d.device_id, d);
  }
  return map;
}

const INSERT_SWIPE_SQL = `
INSERT INTO swipes (
  episode_id, ts, device_id, sig, kind, print, chart, mode,
  op, target, t_rel_ms, dt_ms, coast_ms,
  x0, y0, x1, y1, dist, path_len, straightness, angle_deg, dir,
  flick, ptr, fingers, v_mean, v_release, v_peak_px, step_max_px,
  frames, skips, pops, tier_changes, ghost_max, first_frame_ms, handed_max_ms,
  surrogate, backfilled
) VALUES (
  ?, ?, ?, ?, ?, ?, ?, ?,
  ?, ?, ?, ?, ?,
  ?, ?, ?, ?, ?, ?, ?, ?, ?,
  ?, ?, ?, ?, ?, ?, ?,
  ?, ?, ?, ?, ?, ?, ?,
  ?, ?
)`;

const CF_FREE_LIMITS = {
  rowsReadDaily: 5_000_000,
  rowsWrittenDaily: 100_000,
  workerReqsDaily: 100_000,
  storageBytes: 5 * 1024 * 1024 * 1024, // 5 GB
};

const UPSERT_DAILY_USAGE_SQL = `
  INSERT INTO daily_usage (day_utc, worker_reqs, d1_queries, rows_read, rows_written, db_size_bytes, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(day_utc) DO UPDATE SET
    worker_reqs = daily_usage.worker_reqs + excluded.worker_reqs,
    d1_queries = daily_usage.d1_queries + excluded.d1_queries,
    rows_read = daily_usage.rows_read + excluded.rows_read,
    rows_written = daily_usage.rows_written + excluded.rows_written,
    db_size_bytes = CASE WHEN excluded.db_size_bytes > 0 THEN excluded.db_size_bytes ELSE daily_usage.db_size_bytes END,
    updated_at = MAX(daily_usage.updated_at, excluded.updated_at)
`;

const UPSERT_IP_GEO_SQL = `
  INSERT INTO ip_geo (ip_prefix, location, city, region, country, updated_at)
  VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT(ip_prefix) DO UPDATE SET
    location = CASE WHEN excluded.location != '' THEN excluded.location ELSE ip_geo.location END,
    city = CASE WHEN excluded.city != '' THEN excluded.city ELSE ip_geo.city END,
    region = CASE WHEN excluded.region != '' THEN excluded.region ELSE ip_geo.region END,
    country = CASE WHEN excluded.country != '' THEN excluded.country ELSE ip_geo.country END,
    updated_at = MAX(ip_geo.updated_at, excluded.updated_at)
`;

const RAW_STMT = Symbol('rawStmt');

function utcDayInfo(ts) {
  const d = new Date(Number.isFinite(ts) ? ts : Date.now());
  const dayUtc = d.toISOString().slice(0, 10);
  const nextDayMs = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  return { dayUtc, resetsAtUtc: new Date(nextDayMs).toISOString() };
}

function pct2(numVal, lim) {
  if (!lim || !Number.isFinite(numVal) || numVal <= 0) return 0;
  return Math.round((numVal * 10000) / lim) / 100;
}

function extractClientIp(request) {
  const cfIp = request.headers.get('cf-connecting-ip');
  if (cfIp) return sanitizeStr(cfIp, 64);
  const xff = request.headers.get('x-forwarded-for');
  if (xff) return sanitizeStr(xff.split(',')[0], 64);
  const xri = request.headers.get('x-real-ip');
  if (xri) return sanitizeStr(xri, 64);
  return '';
}

function extractClientGeo(request) {
  const cf = request && typeof request === 'object' && request.cf && typeof request.cf === 'object' ? request.cf : {};
  const city = sanitizeStr(cf.city || request.headers.get('cf-ipcity') || '', 48);
  const regionCode = sanitizeStr(cf.regionCode || request.headers.get('cf-region-code') || '', 12);
  const region = sanitizeStr(cf.region || request.headers.get('cf-region') || '', 48);
  const country = sanitizeStr(cf.country || request.headers.get('cf-ipcountry') || '', 8).toUpperCase();
  const location = formatApproxLocation({ city, region, regionCode, country });
  return {
    location,
    city,
    region: regionCode || region,
    country,
  };
}

function isDocOrTestIp(ip) {
  const s = String(ip || '').trim().toLowerCase();
  return (
    s.startsWith('192.0.2.') ||
    s.startsWith('198.51.100.') ||
    s.startsWith('203.0.113.') ||
    s.startsWith('2001:db8:') ||
    s.startsWith('2001:0db8:')
  );
}

async function defaultGeoLookup(ip) {
  if (!ip || isPrivateIp(ip) || isDocOrTestIp(ip) || typeof fetch !== 'function') return null;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 1500) : null;
  try {
    const res = await fetch(
      `https://ipwho.is/${encodeURIComponent(ip)}?fields=success,city,region,region_code,country_code`,
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
        ...(controller ? { signal: controller.signal } : {}),
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || data.success === false) return null;
    const city = sanitizeStr(data.city || '', 48);
    const regionCode = sanitizeStr(data.region_code || '', 12);
    const region = sanitizeStr(data.region || '', 48);
    const country = sanitizeStr(data.country_code || '', 8).toUpperCase();
    const location = formatApproxLocation({ city, region, regionCode, country });
    if (!location) return null;
    return { location, city, region: regionCode || region, country };
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function wrapMeteredDb(rawDb, onMeta) {
  if (!rawDb || typeof rawDb.prepare !== 'function') return rawDb;
  const wrapStmt = (rawStmt) => {
    const wrapped = {
      [RAW_STMT]: rawStmt,
      bind(...args) {
        return wrapStmt(rawStmt.bind(...args));
      },
      async run() {
        const res = await rawStmt.run();
        onMeta(res?.meta || null, 'run', 0);
        return res;
      },
      async all() {
        const res = await rawStmt.all();
        onMeta(res?.meta || null, 'all', Array.isArray(res?.results) ? res.results.length : 0);
        return res;
      },
      async first(col) {
        // Real Cloudflare D1 prepared statements expose `.raw()`; routing `.first()` via `.all()`
        // preserves exact `meta.rows_read` / `meta.size_after` without changing return value.
        if (typeof rawStmt.raw === 'function' && typeof rawStmt.all === 'function') {
          const res = await rawStmt.all();
          onMeta(res?.meta || null, 'first', Array.isArray(res?.results) ? res.results.length : 0);
          const row = res?.results?.[0];
          if (row === undefined) return null;
          return col !== undefined ? (row[col] ?? null) : row;
        }
        const row = await rawStmt.first(col);
        onMeta(null, 'first', row ? 1 : 0);
        return row;
      },
    };
    return wrapped;
  };
  return {
    prepare(sql) {
      return wrapStmt(rawDb.prepare(sql));
    },
    ...(typeof rawDb.batch === 'function'
      ? {
          async batch(stmts) {
            const rawStmts = (stmts || []).map((s) => (s && s[RAW_STMT]) ? s[RAW_STMT] : s);
            const results = await rawDb.batch(rawStmts);
            if (Array.isArray(results)) {
              for (let i = 0; i < results.length; i++) {
                onMeta(results[i]?.meta || null, 'batch', Array.isArray(results[i]?.results) ? results[i].results.length : 0);
              }
            }
            return results;
          },
        }
      : {}),
    ...(typeof rawDb.exec === 'function' ? { exec: (...args) => rawDb.exec(...args) } : {}),
  };
}

async function handleHealth(db, now, readCfUsage = null) {
  const epCount = await db.prepare(
    'SELECT COUNT(*) AS cnt, COALESCE(SUM(COALESCE(pops, 0)), 0) AS pops, COALESCE(SUM(COALESCE(anomaly_count, 0)), 0) AS anomalies, COALESCE(SUM(CASE WHEN COALESCE(ghost_max, 0) >= 0.70 THEN 1 ELSE 0 END), 0) AS severe_ghost_ops FROM episodes'
  ).first();
  const devCount = await db.prepare('SELECT COUNT(*) AS cnt FROM devices').first();
  let swipesCount = 0;
  try {
    const swCount = await db.prepare('SELECT COUNT(*) AS cnt FROM swipes').first();
    swipesCount = Number(swCount?.cnt || 0);
  } catch { swipesCount = 0; }
  const cfUsage = typeof readCfUsage === 'function' ? await readCfUsage(now) : null;
  return jsonResponse({
    ok: true,
    db: 'ok',
    schemaVersion: 6,
    episodes: Number(epCount?.cnt || 0),
    swipes: swipesCount,
    pops: Number(epCount?.pops || 0),
    anomalies: Number(epCount?.anomalies || 0),
    severeGhostOps: Number(epCount?.severe_ghost_ops || 0),
    devices: Number(devCount?.cnt || 0),
    ...(cfUsage ? { cfUsage } : {}),
    now,
  });
}

function anomalyKindsSignature(anomaliesJson) {
  if (!anomaliesJson || anomaliesJson.length <= 2) return '';
  try {
    const arr = JSON.parse(anomaliesJson);
    if (!Array.isArray(arr) || arr.length === 0) return '';
    const kinds = new Set();
    for (let i = 0; i < arr.length; i++) {
      const k = arr[i] && typeof arr[i].kind === 'string' ? arr[i].kind : '';
      if (k) kinds.add(k);
    }
    return [...kinds].sort().join(',');
  } catch {
    return '';
  }
}

async function handleIngest(
  request,
  db,
  now,
  { burstDedupeMap = null, burstDedupeMs = 0, resolveCachedLocation = null, onGeoObserved = null, onIngested = null } = {}
) {
  const contentLength = request.headers.get('content-length');
  if (contentLength && Number(contentLength) > MAX_BODY_BYTES) {
    return jsonResponse({ ok: false, error: 'payload exceeds 64KB limit' }, 413);
  }

  let buf;
  try {
    buf = await request.arrayBuffer();
  } catch {
    return jsonResponse({ ok: false, error: 'failed to read body' }, 400);
  }
  if (buf.byteLength > MAX_BODY_BYTES) {
    return jsonResponse({ ok: false, error: 'payload exceeds 64KB limit' }, 413);
  }

  const bodyText = new TextDecoder().decode(buf);
  const clientIp = extractClientIp(request);
  const cfGeo = extractClientGeo(request);
  let clientLocation = cfGeo.location || '';
  if (clientIp && cfGeo.location && typeof onGeoObserved === 'function') {
    onGeoObserved(clientIp, cfGeo);
  } else if (clientIp && !clientLocation && typeof resolveCachedLocation === 'function') {
    clientLocation = resolveCachedLocation(clientIp) || '';
  }
  const normalized = normalizeIngestPayload(bodyText, {
    now,
    origin: request.headers.get('origin') || '',
    userAgent: request.headers.get('user-agent') || '',
    ip: clientIp,
    location: clientLocation,
  });
  if (!normalized.ok) {
    return jsonResponse({ ok: false, error: normalized.error }, normalized.status || 400);
  }

  // Filter out empty 0-frame hidden/pagehide heartbeats and repetitive anomaly-only bursts
  // from stale browser tabs (zero D1 reads/writes).
  const acceptedItems = [];
  let deduplicated = 0;
  let droppedEmpty = 0;
  for (const item of normalized.items) {
    const ep = item.episode;
    const swipes = item.swipes || [];
    if (
      (ep.reason === 'hidden' || ep.reason === 'pagehide')
      && ep.frames === 0
      && ep.skips === 0
      && ep.pops === 0
      && ep.tier_changes === 0
      && ep.anomaly_count === 0
      && ep.ghost_max < 0.40
      && swipes.length === 0
      && ep.actions_json === '[]'
      && ep.trace_json === '[]'
      && ep.duration_ms < 1200
    ) {
      droppedEmpty++;
      continue;
    }
    if (
      burstDedupeMap
      && burstDedupeMs > 0
      && ep.reason === 'burst'
      && ep.skips === 0
      && ep.pops === 0
      && ep.tier_changes === 0
      && ep.anomaly_count > 0
      && swipes.length === 0
    ) {
      const kindsSig = anomalyKindsSignature(ep.anomalies_json);
      if (kindsSig) {
        const dKey = `${ep.device_id}|${ep.session_id}|${ep.sig}|${ep.print}|${ep.chart}|${kindsSig}`;
        const prevTs = burstDedupeMap.get(dKey);
        if (prevTs !== undefined && (now - prevTs) < burstDedupeMs) {
          deduplicated++;
          continue;
        }
        if (burstDedupeMap.size >= 256) {
          const oldest = burstDedupeMap.keys().next().value;
          if (oldest !== undefined) burstDedupeMap.delete(oldest);
        }
        burstDedupeMap.set(dKey, now);
      }
    }
    acceptedItems.push(item);
  }

  if (acceptedItems.length === 0) {
    return jsonResponse({
      ok: true,
      inserted: 0,
      swipesInserted: 0,
      ids: [],
      ...(deduplicated > 0 ? { deduplicated } : {}),
      ...(droppedEmpty > 0 ? { droppedEmpty } : {}),
    });
  }

  // Coalesce device upserts per unique device_id within a batch (1 write per device, not N).
  const devBatches = new Map();
  for (const { device } of acceptedItems) {
    const prev = devBatches.get(device.device_id);
    if (!prev) {
      devBatches.set(device.device_id, {
        ...device,
        first_seen: device.ts,
        last_seen: device.ts,
        count: 1,
      });
    } else {
      if (device.auto_name) prev.auto_name = device.auto_name;
      if (device.device_class) prev.device_class = device.device_class;
      if (device.os && device.os !== 'Unknown') prev.os = device.os;
      if (device.browser && device.browser !== 'Unknown') prev.browser = device.browser;
      if (device.gpu) prev.gpu = device.gpu;
      if (device.vp) prev.vp = device.vp;
      if (device.dpr > 0) prev.dpr = device.dpr;
      if (device.last_ip) prev.last_ip = device.last_ip;
      if (device.ts < prev.first_seen) prev.first_seen = device.ts;
      if (device.ts > prev.last_seen) prev.last_seen = device.ts;
      prev.count += 1;
      prev.skips += device.skips;
      prev.pops += device.pops;
    }
  }

  const stmts = [];
  for (const d of devBatches.values()) {
    stmts.push(
      db.prepare(UPSERT_DEVICE_SQL).bind(
        d.device_id,
        d.auto_name,
        d.device_class,
        d.os,
        d.browser,
        d.gpu,
        d.vp,
        d.dpr,
        d.dpr,
        d.first_seen,
        d.last_seen,
        d.count,
        d.skips,
        d.pops,
        d.last_ip || '',
        d.device_class,
        d.device_class,
        d.dpr,
        d.dpr
      )
    );
  }
  const epStartIdx = stmts.length;
  for (const { episode } of acceptedItems) {
    stmts.push(
      db.prepare(INSERT_EPISODE_SQL).bind(
        episode.ts,
        episode.received_at,
        episode.episode_start_ts,
        episode.duration_ms,
        episode.session_id,
        episode.device_id,
        episode.device_name,
        episode.host,
        episode.origin,
        episode.app,
        episode.build_id,
        episode.mark_face,
        episode.pacer_div,
        episode.draw_hz,
        episode.reason,
        episode.sig,
        episode.kind,
        episode.print,
        episode.chart,
        episode.mode,
        episode.jets_look,
        episode.zoom,
        episode.tier,
        episode.tier_min,
        episode.tier_max,
        episode.tier_changes,
        episode.toy,
        episode.decomposing,
        episode.playing,
        episode.start_url_hash,
        episode.url_hash,
        episode.frames,
        episode.skips,
        episode.total_skips,
        episode.pops,
        episode.total_pops,
        episode.pop_readbacks,
        episode.max_pop_score,
        episode.fid_grade,
        episode.fid_worst_grade,
        episode.fid_ppt,
        episode.fid_worst_ppt,
        episode.dye_res,
        episode.sim_res,
        episode.drs_scale,
        episode.child_active,
        episode.gpu_ready,
        episode.fid_source,
        episode.canvas_px,
        episode.display_filter,
        episode.bloom_levels,
        episode.by_method,
        episode.fps,
        episode.hz,
        episode.slow_frames,
        episode.handover_usual_ms,
        episode.handover_max_ms,
        episode.frame_work_usual_ms,
        episode.frame_work_max_ms,
        episode.interval_p50_ms,
        episode.interval_p95_ms,
        episode.interval_p99_ms,
        episode.interval_worst_ms,
        episode.shown_latency_ms,
        episode.max_shown_late_ms,
        episode.primary_action,
        episode.actions_json,
        episode.causes_json,
        episode.slow_notes_json,
        episode.top_stages_json,
        episode.skip_events_json,
        episode.pop_events_json,
        episode.near_miss_pops_json,
        episode.tier_events_json,
        episode.fidelity_json,
        episode.diagnostics_json,
        episode.trace_json,
        episode.device_json,
        episode.ghost_max,
        episode.ghost_grade,
        episode.ghost_step_px,
        episode.ghost_copies,
        episode.mprt_blur_px,
        episode.scroll_vel_px,
        episode.shutter_covered_pct,
        episode.img_sharpness,
        episode.center_sharpness,
        episode.edge_sharpness,
        episode.center_blur_ratio,
        episode.luma_mean,
        episode.luma_std,
        episode.flat_frac,
        episode.white_frac,
        episode.black_frac,
        episode.seam_score,
        episode.blank_frames,
        episode.view_switch_ms,
        episode.anomaly_count,
        episode.anomalies_json
      )
    );
  }

  let results;
  if (typeof db.batch === 'function') {
    results = await db.batch(stmts);
  } else {
    results = [];
    for (const s of stmts) results.push(await s.run());
  }

  const ids = [];
  for (let i = epStartIdx; i < results.length; i++) {
    const id = Number(results[i]?.meta?.last_row_id || 0);
    if (id > 0) ids.push(id);
  }

  const swipeStmts = [];
  for (let idx = 0; idx < acceptedItems.length; idx++) {
    const epId = Number(results[epStartIdx + idx]?.meta?.last_row_id || 0);
    if (epId <= 0) continue;
    const swipes = acceptedItems[idx]?.swipes || [];
    for (const s of swipes) {
      swipeStmts.push(
        db.prepare(INSERT_SWIPE_SQL).bind(
          epId,
          s.ts,
          s.device_id,
          s.sig,
          s.kind,
          s.print,
          s.chart,
          s.mode,
          s.op,
          s.target,
          s.t_rel_ms,
          s.dt_ms,
          s.coast_ms,
          s.x0,
          s.y0,
          s.x1,
          s.y1,
          s.dist,
          s.path_len,
          s.straightness,
          s.angle_deg,
          s.dir,
          s.flick,
          s.ptr,
          s.fingers,
          s.v_mean,
          s.v_release,
          s.v_peak_px,
          s.step_max_px,
          s.frames,
          s.skips,
          s.pops,
          s.tier_changes,
          s.ghost_max,
          s.first_frame_ms,
          s.handed_max_ms,
          s.surrogate,
          s.backfilled
        )
      );
    }
  }
  if (swipeStmts.length > 0) {
    if (typeof db.batch === 'function') {
      await db.batch(swipeStmts);
    } else {
      for (const st of swipeStmts) await st.run();
    }
  }

  if (typeof onIngested === 'function' && (ids.length > 0 || swipeStmts.length > 0)) {
    onIngested({
      ids,
      swipesInserted: swipeStmts.length,
      deviceIds: [...devBatches.keys()],
      clientIp,
    });
  }

  return jsonResponse({
    ok: true,
    inserted: ids.length,
    swipesInserted: swipeStmts.length,
    ids,
    ...(deduplicated > 0 ? { deduplicated } : {}),
    ...(droppedEmpty > 0 ? { droppedEmpty } : {}),
  });
}

async function handleSwipes(url, db, now) {
  const filters = parseSwipeFilters(url.searchParams, { now, defaultWindow: '7d' });
  const includeCorpus = url.searchParams.get('includeCorpus') === '1' || url.searchParams.get('includeCorpus') === 'true';
  const maxTemplates = includeCorpus ? clampInt(url.searchParams.get('templates') ?? 12, 1, 32, 12) : 12;
  const maxCombos = includeCorpus ? clampInt(url.searchParams.get('combos') ?? 10, 1, 25, 10) : 15;
  const { total, report, swipes, corpus } = await querySwipesFromDb(db, filters, {
    includePage: true,
    includeRecent: true,
    includeArchetypes: includeCorpus,
    recentLimit: Math.min(filters.limit, 100),
    maxTemplates,
    maxCombos,
  });

  return jsonResponse({
    window: filters.window,
    total,
    limit: filters.limit,
    offset: filters.offset,
    ...report,
    swipes,
    ...(includeCorpus ? { corpus } : {}),
  });
}

async function handleSwipeCorpus(url, db, now) {
  const filters = parseSwipeFilters(url.searchParams, {
    now,
    defaultWindow: '30d',
    defaultLimit: 5000,
    maxLimit: 5000,
  });
  const maxTemplates = clampInt(url.searchParams.get('templates') ?? 12, 1, 32, 12);
  const maxCombos = clampInt(url.searchParams.get('combos') ?? 10, 1, 25, 10);
  const { corpus } = await querySwipesFromDb(db, filters, {
    includePage: false,
    includeRecent: false,
    includeArchetypes: true,
    maxTemplates,
    maxCombos,
  });

  return jsonResponse({
    window: filters.window,
    ...corpus,
  });
}

async function handleSummary(url, db, now, readCfUsage = null, resolveGeoMap = null) {
  const filters = parseQueryFilters(url.searchParams, { now, defaultWindow: '7d' });
  const summary = await querySummaryFromDb(db, filters, {
    comboLimit: filters.comboLimit,
    sessionLimit: 25,
    sessionStepsLimit: 12,
    includeTimeline: true,
    includeSessions: true,
    includeDevices: true,
    includeAvailableBuilds: true,
  });
  if (typeof resolveGeoMap === 'function' && Array.isArray(summary.devices)) {
    const ips = summary.devices.map((d) => d.lastIp).filter(Boolean);
    if (ips.length > 0) {
      const geoMap = await resolveGeoMap(ips, now);
      for (const d of summary.devices) {
        if (d.lastIp && !d.lastLocation) {
          d.lastLocation = lookupApproxLocation(geoMap, d.lastIp);
        }
      }
    }
  }
  const cfUsage = typeof readCfUsage === 'function' ? await readCfUsage(now) : null;
  if (cfUsage) summary.cfUsage = cfUsage;
  try {
    const latestRow = await db.prepare('SELECT ts, received_at FROM episodes ORDER BY id DESC LIMIT 1').first();
    if (latestRow) {
      summary.lastIngestedAt = Number(latestRow.received_at || latestRow.ts || 0);
      summary.latestEpisodeTs = Number(latestRow.ts || 0);
    } else {
      summary.lastIngestedAt = 0;
      summary.latestEpisodeTs = 0;
    }
  } catch { /* ignore if mocked db omits episodes table */ }
  return jsonResponse(summary);
}

async function handleEpisodesList(url, db, now, isLegacyReports = false, resolveGeoMap = null) {
  const filters = parseQueryFilters(url.searchParams, {
    now,
    defaultWindow: isLegacyReports ? 'all' : '7d',
  });
  const useCompact = !isLegacyReports && filters.compact;
  const selectCols = useCompact ? COMPACT_EPISODE_SELECT : '*';
  const listSql = `SELECT ${selectCols} FROM episodes ${filters.whereSql} ORDER BY ${filters.sortSql} LIMIT ? OFFSET ?`;

  const [countRes, listRes, devRes, legacyRes] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS cnt FROM episodes ${filters.whereSql}`).bind(...filters.whereParams).first(),
    db.prepare(listSql).bind(...filters.whereParams, filters.limit, filters.offset).all(),
    db.prepare('SELECT * FROM devices').all(),
    isLegacyReports ? queryLegacyByViewFromDb(db, filters) : Promise.resolve(null),
  ]);

  const total = Number(countRes?.cnt || 0);
  const deviceMap = buildDeviceMap(devRes?.results || []);
  const rows = listRes?.results || [];
  let episodes = rows.map((row) => rowToEpisode(row, deviceMap, { compact: useCompact }));

  if (typeof resolveGeoMap === 'function') {
    const missingIps = episodes.filter((ep) => ep.clientIp && !ep.clientLocation).map((ep) => ep.clientIp);
    if (missingIps.length > 0) {
      const geoMap = await resolveGeoMap(missingIps, now);
      episodes = episodes.map((ep) => {
        if (ep.clientIp && !ep.clientLocation) {
          const loc = lookupApproxLocation(geoMap, ep.clientIp);
          if (loc) {
            ep.clientLocation = loc;
            if (ep.device && typeof ep.device === 'object') ep.device.location = loc;
          }
        }
        return ep;
      });
    }
  }

  if (!isLegacyReports) {
    return jsonResponse({
      total,
      limit: filters.limit,
      offset: filters.offset,
      episodes,
    });
  }

  return jsonResponse({
    total,
    limit: filters.limit,
    offset: filters.offset,
    episodes,
    totalSkips: legacyRes.totalSkips,
    byView: legacyRes.byView,
    recent: episodes,
  });
}

async function handleEpisodeById(idRaw, url, db, now = Date.now(), resolveGeoMap = null) {
  const id = Number(idRaw);
  if (!Number.isInteger(id) || id <= 0) {
    return jsonResponse({ ok: false, error: 'invalid episode id' }, 400);
  }
  const row = await db.prepare('SELECT * FROM episodes WHERE id = ?').bind(id).first();
  if (!row) {
    return jsonResponse({ ok: false, error: 'episode not found' }, 404);
  }

  const deviceMap = new Map();
  if (row.device_id) {
    const devRow = await db
      .prepare('SELECT * FROM devices WHERE device_id = ?')
      .bind(row.device_id)
      .first();
    if (devRow) deviceMap.set(devRow.device_id, devRow);
  }

  const ep = rowToEpisode(row, deviceMap);
  if (ep.clientIp && !ep.clientLocation && typeof resolveGeoMap === 'function') {
    const geoMap = await resolveGeoMap([ep.clientIp], now);
    const loc = lookupApproxLocation(geoMap, ep.clientIp);
    if (loc) {
      ep.clientLocation = loc;
      if (ep.device && typeof ep.device === 'object') ep.device.location = loc;
    }
  }
  ep.reproSteps = buildReproSteps(ep);

  const fmt = (url.searchParams.get('format') || 'json').toLowerCase();
  if (fmt === 'md' || fmt === 'markdown') {
    return textResponse(formatEpisodeMarkdown(ep), 200, 'text/markdown; charset=utf-8');
  }
  return jsonResponse(ep);
}

async function handleExport(url, db, now, resolveGeoMap = null) {
  const filters = parseQueryFilters(url.searchParams, {
    now,
    defaultWindow: '7d',
    defaultLimit: 500,
    maxLimit: EXPORT_MAX_LIMIT,
  });

  const listSql = `SELECT * FROM episodes ${filters.whereSql} ORDER BY ${filters.sortSql} LIMIT ? OFFSET ?`;
  const [devRes, listRes] = await Promise.all([
    db.prepare('SELECT * FROM devices ORDER BY last_seen DESC').all(),
    db.prepare(listSql).bind(...filters.whereParams, filters.limit, filters.offset).all(),
  ]);
  const deviceRows = devRes?.results || [];
  const deviceMap = buildDeviceMap(deviceRows);
  const rows = listRes?.results || [];
  const episodes = rows.map((r) => rowToEpisode(r, deviceMap));
  let geoMap = null;
  if (typeof resolveGeoMap === 'function') {
    const ips = [
      ...episodes.filter((ep) => ep.clientIp && !ep.clientLocation).map((ep) => ep.clientIp),
      ...deviceRows.map((d) => d.last_ip).filter(Boolean),
    ];
    if (ips.length > 0) {
      geoMap = await resolveGeoMap(ips, now);
      for (const ep of episodes) {
        if (ep.clientIp && !ep.clientLocation) {
          const loc = lookupApproxLocation(geoMap, ep.clientIp);
          if (loc) {
            ep.clientLocation = loc;
            if (ep.device && typeof ep.device === 'object') ep.device.location = loc;
          }
        }
      }
    }
  }

  const fmt = (url.searchParams.get('format') || 'json').toLowerCase();
  if (fmt === 'csv') {
    return textResponse(episodesToCsv(episodes), 200, 'text/csv; charset=utf-8', {
      'Content-Disposition': 'attachment; filename="fn-telemetry.csv"',
    });
  }

  const summary = buildSummary({
    window: filters.window,
    windowStartTs: filters.windowStartTs,
    windowEndTs: filters.windowEndTs,
    bucketFrom: filters.bucketFrom,
    bucketTo: filters.bucketTo,
    episodeRows: rows,
    deviceRows,
    geoMap,
  });

  if (fmt === 'md' || fmt === 'markdown') {
    return textResponse(buildExportMarkdown(summary, episodes, filters), 200, 'text/markdown; charset=utf-8');
  }

  return jsonResponse({
    exportedAt: now,
    total: episodes.length,
    filters: {
      window: filters.window,
      device: filters.device || null,
      host: filters.host,
      app: filters.app,
      sig: filters.sig || null,
      print: filters.print || null,
      chart: filters.chart || null,
      action: filters.action || null,
      buildId: filters.buildId || null,
      hz: filters.hz || null,
      onlySkips: filters.onlySkips,
      bucketFrom: filters.bucketFrom,
      bucketTo: filters.bucketTo,
      session: filters.session || null,
    },
    summary,
    episodes,
  });
}

async function handleAgentReport(url, db, now, asMarkdown = false, extraHeaders = null, resolveGeoMap = null) {
  const baseFilters = parseQueryFilters(url.searchParams, { now, defaultWindow: '7d' });
  const deviceMatch = sanitizeStr(url.searchParams.get('deviceMatch') || '', 80);
  const rawTop = url.searchParams.get('top');
  const rawRecent = url.searchParams.get('recent');
  const topN = rawTop !== null && rawTop !== '' ? clampInt(rawTop, 1, 50, 8) : 8;
  const recentN = rawRecent !== null && rawRecent !== '' ? clampInt(rawRecent, 1, 50, 8) : 8;
  const fmt = (url.searchParams.get('format') || '').toLowerCase();
  const wantMd = asMarkdown || fmt === 'md' || fmt === 'markdown';

  const filters = withEpisodeDeviceMatch(baseFilters, deviceMatch);
  const swipeFilters = withSwipeDeviceMatch(
    parseSwipeFilters(url.searchParams, {
      now,
      defaultWindow: filters.window || '7d',
      defaultLimit: 5000,
      maxLimit: 5000,
    }),
    deviceMatch
  );

  const devRes = await db.prepare('SELECT * FROM devices ORDER BY last_seen DESC').all();
  const deviceRows = devRes?.results || [];
  const deviceMap = buildDeviceMap(deviceRows);
  let geoMap = null;
  if (typeof resolveGeoMap === 'function') {
    const devIps = deviceRows.map((d) => d.last_ip).filter(Boolean);
    if (devIps.length > 0) geoMap = await resolveGeoMap(devIps, now);
  }

  const [summary, topEpisodes, swipeData] = await Promise.all([
    querySummaryFromDb(db, filters, {
      comboLimit: topN,
      includeTimeline: false,
      includeSessions: false,
      includeDevices: true,
      includeAvailableBuilds: false,
      deviceRows,
      geoMap,
    }),
    queryAgentTopEpisodesFromDb(db, filters, { topN, recentN, markdownOnly: wantMd }),
    querySwipesFromDb(db, swipeFilters, {
      includePage: false,
      includeRecent: !wantMd,
      includeArchetypes: true,
      recentLimit: wantMd ? 1 : 20,
      maxTemplates: 12,
      maxCombos: 10,
      deviceRows,
    }).catch(() => ({ report: null, corpus: null })),
  ]);

  const hydratedCache = new Map();
  const hydrate = (row) => {
    let ep = hydratedCache.get(row.id);
    if (!ep) {
      ep = rowToEpisode(row, deviceMap, { geoMap });
      ep.reproSteps = buildReproSteps(ep);
      hydratedCache.set(row.id, ep);
    }
    return ep;
  };

  const baseUrl = `${url.protocol}//${url.host}`;
  const report = buildAgentReport({
    summary,
    worstEpisodes: topEpisodes.worstRows.map(hydrate),
    recentSkippedEpisodes: topEpisodes.recentSkippedRows.map(hydrate),
    worstPoppedEpisodes: topEpisodes.worstPoppedRows.map(hydrate),
    worstGhostEpisodes: topEpisodes.worstGhostRows.map(hydrate),
    recentAnomalyEpisodes: topEpisodes.recentAnomalyRows.map(hydrate),
    recentIssueEpisodes: topEpisodes.recentIssueRows.map(hydrate),
    swipesReport: swipeData?.report || null,
    swipeCorpus: swipeData?.corpus || null,
    filters: { ...filters, deviceMatch },
    baseUrl,
    now,
    topN,
    recentN,
  });

  if (wantMd) {
    return textResponse(buildAgentMarkdown(report), 200, 'text/markdown; charset=utf-8', extraHeaders || {});
  }
  return jsonResponse(report, 200, extraHeaders || {});
}

async function handlePatchDevice(deviceIdRaw, request, db) {
  let deviceId;
  try {
    deviceId = sanitizeStr(decodeURIComponent(deviceIdRaw || ''), 128);
  } catch {
    return jsonResponse({ ok: false, error: 'invalid deviceId' }, 400);
  }
  if (!deviceId) {
    return jsonResponse({ ok: false, error: 'missing deviceId' }, 400);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: 'invalid JSON' }, 400);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body) || !('alias' in body)) {
    return jsonResponse({ ok: false, error: 'body must contain alias' }, 400);
  }
  if (body.alias !== null && typeof body.alias !== 'string') {
    return jsonResponse({ ok: false, error: 'alias must be a string or null' }, 400);
  }

  const existing = await db
    .prepare('SELECT device_id FROM devices WHERE device_id = ?')
    .bind(deviceId)
    .first();
  if (!existing) {
    return jsonResponse({ ok: false, error: 'device not found' }, 404);
  }

  const cleanAlias = body.alias === null ? '' : sanitizeStr(body.alias, 80);
  const dbAlias = cleanAlias || null;
  await db
    .prepare('UPDATE devices SET alias = ? WHERE device_id = ?')
    .bind(dbAlias, deviceId)
    .run();

  return jsonResponse({
    ok: true,
    deviceId,
    alias: cleanAlias,
  });
}

async function handleDeleteEpisodes(url, db) {
  if (url.searchParams.get('confirm') !== '1') {
    return jsonResponse({ ok: false, error: 'confirm=1 query parameter is required' }, 400);
  }

  const clauses = [];
  const params = [];

  const idRaw = url.searchParams.get('id');
  if (idRaw !== null && idRaw !== '') {
    const id = Number(idRaw);
    if (!Number.isInteger(id) || id <= 0) {
      return jsonResponse({ ok: false, error: 'invalid id' }, 400);
    }
    clauses.push('id = ?');
    params.push(id);
  }

  const device = sanitizeStr(url.searchParams.get('device') || '', 128);
  if (device) {
    clauses.push('device_id = ?');
    params.push(device);
  }

  const deviceName = sanitizeStr(url.searchParams.get('deviceName') || '', 120);
  if (deviceName) {
    clauses.push('device_name = ?');
    params.push(deviceName);
  }

  const beforeTsRaw = url.searchParams.get('beforeTs');
  if (beforeTsRaw !== null && beforeTsRaw !== '') {
    const beforeTs = Number(beforeTsRaw);
    if (!Number.isFinite(beforeTs) || beforeTs < 0) {
      return jsonResponse({ ok: false, error: 'invalid beforeTs' }, 400);
    }
    clauses.push('ts < ?');
    params.push(Math.round(beforeTs));
  }

  const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const delEpRes = await db
    .prepare(`DELETE FROM episodes ${whereSql}`)
    .bind(...params)
    .run();
  const deleted = Number(delEpRes?.meta?.changes || 0);

  try {
    await db
      .prepare('DELETE FROM swipes WHERE episode_id NOT IN (SELECT id FROM episodes)')
      .run();
  } catch { /* ignore if swipes table absent */ }

  const delDevRes = await db
    .prepare(
      `DELETE FROM devices WHERE device_id NOT IN (
        SELECT DISTINCT device_id FROM episodes WHERE device_id IS NOT NULL AND device_id != ''
      )`
    )
    .run();
  const orphanedDevicesRemoved = Number(delDevRes?.meta?.changes || 0);

  await db
    .prepare(
      `UPDATE devices SET
        episode_count = COALESCE((SELECT COUNT(*) FROM episodes e WHERE e.device_id = devices.device_id), 0),
        total_skips = COALESCE((SELECT SUM(e.skips) FROM episodes e WHERE e.device_id = devices.device_id), 0),
        total_pops = COALESCE((SELECT SUM(COALESCE(e.pops, 0)) FROM episodes e WHERE e.device_id = devices.device_id), 0),
        first_seen = (SELECT MIN(e.ts) FROM episodes e WHERE e.device_id = devices.device_id),
        last_seen = (SELECT MAX(e.ts) FROM episodes e WHERE e.device_id = devices.device_id)`
    )
    .run();

  return jsonResponse({
    ok: true,
    deleted,
    orphanedDevicesRemoved,
  });
}

const MAX_D1_SNAPSHOT_BYTES = 1536 * 1024;

function canonicalSearch(url) {
  const pairs = [];
  for (const [k, v] of url.searchParams.entries()) {
    if (k === '_fresh' || k === '_live') continue;
    pairs.push([k, v]);
  }
  if (pairs.length === 0) return '';
  pairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  return '?' + pairs.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
}

function unchangedSnapshotMaxAgeMs(url, fallbackMs) {
  const win = (url.searchParams.get('window') || '').toLowerCase();
  if (win === '1h') return Math.max(fallbackMs, 15 * 60 * 1000);
  if (win === '24h') return Math.max(fallbackMs, 30 * 60 * 1000);
  return Math.max(fallbackMs, 60 * 60 * 1000);
}

function isPersistableSnapshotKey(url, allowD1Snapshot) {
  if (!allowD1Snapshot) return false;
  if (url.searchParams.has('bucketFrom') || url.searchParams.has('bucketTo') || url.searchParams.has('around')) return false;
  const off = Number(url.searchParams.get('offset') || 0);
  if (Number.isFinite(off) && off > 0) return false;
  return true;
}

async function readD1DataVersion(db) {
  try {
    const row = await db.prepare(
      'SELECT COALESCE((SELECT MAX(id) FROM episodes), 0) AS ep_max, COALESCE((SELECT MAX(id) FROM swipes), 0) AS sw_max'
    ).first();
    if (!row || (row.ep_max === undefined && row.sw_max === undefined)) return '';
    return `${Number(row.ep_max || 0)}:${Number(row.sw_max || 0)}`;
  } catch {
    return '';
  }
}

async function readD1Snapshot(db, cacheKey) {
  try {
    const row = await db.prepare(
      'SELECT body, content_type, created_at, expires_at, data_version FROM cache_snapshots WHERE cache_key = ?'
    ).bind(cacheKey).first();
    if (!row || typeof row.body !== 'string') return null;
    return row;
  } catch {
    return null;
  }
}

async function writeD1Snapshot(db, cacheKey, body, contentType, nowTs, expiresAt, dataVersion, staleGraceMs) {
  if (!body || body.length > MAX_D1_SNAPSHOT_BYTES) return;
  try {
    await db.prepare(
      `INSERT OR REPLACE INTO cache_snapshots (cache_key, body, content_type, created_at, expires_at, data_version)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).bind(cacheKey, body, contentType || 'application/json; charset=utf-8', nowTs, expiresAt, dataVersion || '').run();
    // Occasional lazy prune of long-expired snapshots so the table stays tiny
    if (Math.random() < 0.05) {
      await db.prepare('DELETE FROM cache_snapshots WHERE expires_at < ?').bind(nowTs - staleGraceMs).run();
    }
  } catch { /* ignore if cache_snapshots table absent or read-only */ }
}

export function createWorkerHandler({ now: nowFn, cacheTtlMs, burstDedupeMs, geoLookupFn = defaultGeoLookup } = {}) {
  // Multi-layer cache (in-isolate memCache -> Cloudflare Edge -> global D1 cache_snapshots)
  // for read-heavy dashboard & agent endpoints (disabled by default when a fixed nowFn is injected in unit tests).
  // Short edge/isolate TTL (15s) + data_version validation ensures newly ingested episodes appear immediately
  // while keeping D1 read cost low via unchanged-version snapshot reuse.
  const ttlMs = Number.isFinite(cacheTtlMs) ? cacheTtlMs : (typeof nowFn === 'function' ? 0 : 15000);
  const agentTtlMs = Number.isFinite(cacheTtlMs)
    ? (ttlMs > 0 ? Math.min(ttlMs, Math.max(60000, Math.floor(ttlMs / 2))) : 0)
    : (ttlMs > 0 ? 90000 : 0);
  const summaryMinRecomputeMs = ttlMs > 0 ? Math.min(ttlMs, 5000) : 0;
  const staleGraceMs = 7200000; // serve last good snapshot up to 2h if D1 throttles or hits quota
  const dedupeMs = Number.isFinite(burstDedupeMs) ? burstDedupeMs : (typeof nowFn === 'function' ? 0 : 45000);
  // Plain-data in-isolate cache (strings + header tuples ONLY — never store I/O objects
  // or Promises across requests, which Cloudflare Workers forbids).
  const memCache = new Map();
  const burstDedupeMap = new Map();
  // Runtime cache of recent owner IP lookups against `devices.last_ip` for OWNER_DEVICE_IDS.
  const ownerIpCache = new Map(); // ip -> { allowed, expiresAt }
  const OWNER_IP_CACHE_TTL_MS = 60_000;
  // Approximate IP-prefix geo cache (/24 IPv4, /48 IPv6) backed by D1 `ip_geo`.
  const geoMemCache = new Map(); // ip_prefix -> { location, updatedAt }
  const geoNegCache = new Map(); // ip_prefix -> failedAtMs
  let geoLoadedAt = 0;
  const GEO_DB_SYNC_MS = 600_000; // re-sync ip_geo table at most once per 10 min per isolate
  const GEO_ENTRY_TTL_MS = 30 * 86400_000; // reuse cached approximate location for 30 days
  const GEO_NEG_TTL_MS = 3600_000; // don't retry failed geo lookup for 1 hour

  const buildGeoStringMap = () => {
    const out = new Map();
    for (const [k, v] of geoMemCache.entries()) {
      if (v && v.location) out.set(k, v.location);
    }
    return out;
  };

  const syncGeoFromDb = async (rawDb, nowTs, { force = false } = {}) => {
    if (!rawDb || typeof rawDb.prepare !== 'function') return;
    if (!force && geoLoadedAt > 0 && (nowTs - geoLoadedAt) < GEO_DB_SYNC_MS) return;
    geoLoadedAt = nowTs;
    try {
      const res = await rawDb.prepare('SELECT ip_prefix, location, updated_at FROM ip_geo').all();
      const rows = res?.results || [];
      for (const r of rows) {
        if (r && r.ip_prefix && r.location) {
          geoMemCache.set(r.ip_prefix, { location: r.location, updatedAt: Number(r.updated_at || nowTs) });
        }
      }
    } catch { /* ignore if ip_geo table absent */ }
  };

  const persistIpGeo = async (rawDb, ip, geo, nowTs) => {
    const prefix = ipToApproxPrefix(ip);
    if (!prefix || !geo || !geo.location) return;
    const prev = geoMemCache.get(prefix);
    if (prev && prev.location === geo.location && (nowTs - prev.updatedAt) < 86400_000) return;
    geoMemCache.set(prefix, { location: geo.location, updatedAt: nowTs });
    geoNegCache.delete(prefix);
    if (!rawDb || typeof rawDb.prepare !== 'function') return;
    try {
      await rawDb.prepare(UPSERT_IP_GEO_SQL)
        .bind(prefix, geo.location, geo.city || '', geo.region || '', geo.country || '', nowTs)
        .run();
    } catch { /* ignore if ip_geo table absent */ }
  };

  const resolveGeoMapForIps = async (rawDb, ips, nowTs, { maxLookups = 3 } = {}) => {
    const uniquePrefixes = new Map(); // prefix -> sampleIp
    for (const ip of ips || []) {
      if (!ip || isPrivateIp(ip)) continue;
      const prefix = ipToApproxPrefix(ip);
      if (prefix && !uniquePrefixes.has(prefix)) uniquePrefixes.set(prefix, ip);
    }
    if (uniquePrefixes.size === 0) return buildGeoStringMap();

    await syncGeoFromDb(rawDb, nowTs, { force: false });

    const missing = [];
    for (const [prefix, sampleIp] of uniquePrefixes.entries()) {
      const hit = geoMemCache.get(prefix);
      if (hit && hit.location && (nowTs - hit.updatedAt) < GEO_ENTRY_TTL_MS) continue;
      const negTs = geoNegCache.get(prefix);
      if (negTs !== undefined && (nowTs - negTs) < GEO_NEG_TTL_MS) continue;
      missing.push([prefix, sampleIp]);
    }

    // If a prefix wasn't in memory and our in-memory snapshot was older than 5s, re-check D1 once
    // before hitting any external geo API (another isolate may have already cached it!).
    if (missing.length > 0 && (nowTs - geoLoadedAt) > 5000) {
      await syncGeoFromDb(rawDb, nowTs, { force: true });
    }

    if (typeof geoLookupFn === 'function') {
      let looked = 0;
      for (const [prefix, sampleIp] of missing) {
        if (looked >= maxLookups) break;
        const recheck = geoMemCache.get(prefix);
        if (recheck && recheck.location && (nowTs - recheck.updatedAt) < GEO_ENTRY_TTL_MS) continue;
        looked++;
        const geo = await geoLookupFn(sampleIp);
        if (geo && geo.location) {
          await persistIpGeo(rawDb, sampleIp, geo, nowTs);
        } else {
          geoNegCache.set(prefix, nowTs);
        }
      }
    }
    return buildGeoStringMap();
  };
  const pendingUsage = {
    dayUtc: '',
    workerReqs: 0,
    d1Queries: 0,
    rowsRead: 0,
    rowsWritten: 0,
    dbSizeBytes: 0,
    lastFlushedAt: 0,
  };

  const ensurePendingDay = (nowTs) => {
    const { dayUtc } = utcDayInfo(nowTs);
    if (pendingUsage.dayUtc !== dayUtc) {
      pendingUsage.dayUtc = dayUtc;
      pendingUsage.workerReqs = 0;
      pendingUsage.d1Queries = 0;
      pendingUsage.rowsRead = 0;
      pendingUsage.rowsWritten = 0;
      pendingUsage.lastFlushedAt = 0;
    }
    return dayUtc;
  };

  const recordD1Meta = (nowTs, meta, kind, rowCount) => {
    ensurePendingDay(nowTs);
    pendingUsage.d1Queries += 1;
    if (meta && typeof meta === 'object') {
      const rr = Number(meta.rows_read);
      const rw = Number(meta.rows_written);
      const sz = Number(meta.size_after);
      if (Number.isFinite(rr) && rr > 0) pendingUsage.rowsRead += rr;
      if (Number.isFinite(rw) && rw > 0) pendingUsage.rowsWritten += rw;
      if (Number.isFinite(sz) && sz > 0) pendingUsage.dbSizeBytes = sz;
    } else if (kind === 'run') {
      pendingUsage.rowsWritten += 1;
    } else if (rowCount > 0) {
      pendingUsage.rowsRead += rowCount;
    }
  };

  const flushUsageToDb = async (rawDb, nowTs, { force = false } = {}) => {
    if (!rawDb || typeof rawDb.prepare !== 'function') return;
    const dayUtc = ensurePendingDay(nowTs);
    const hasDelta = pendingUsage.workerReqs > 0 || pendingUsage.d1Queries > 0
      || pendingUsage.rowsRead > 0 || pendingUsage.rowsWritten > 0;
    if (!hasDelta) return;
    const shouldFlush = force
      || pendingUsage.workerReqs >= 20
      || pendingUsage.rowsRead >= 20000
      || pendingUsage.rowsWritten >= 25
      || (pendingUsage.lastFlushedAt > 0 ? (nowTs - pendingUsage.lastFlushedAt) >= 60000 : pendingUsage.d1Queries > 0);
    if (!shouldFlush) return;

    const wReqs = pendingUsage.workerReqs;
    const d1Q = pendingUsage.d1Queries;
    const rRead = pendingUsage.rowsRead;
    const rWrite = pendingUsage.rowsWritten;
    const sz = pendingUsage.dbSizeBytes;
    pendingUsage.workerReqs = 0;
    pendingUsage.d1Queries = 0;
    pendingUsage.rowsRead = 0;
    pendingUsage.rowsWritten = 0;
    pendingUsage.lastFlushedAt = nowTs;
    try {
      const res = await rawDb.prepare(UPSERT_DAILY_USAGE_SQL)
        .bind(dayUtc, wReqs, d1Q, rRead, rWrite, sz, nowTs)
        .run();
      if (res?.meta && typeof res.meta === 'object') {
        const rr = Number(res.meta.rows_read);
        const rw = Number(res.meta.rows_written);
        const szAfter = Number(res.meta.size_after);
        if (Number.isFinite(rr) && rr > 0) pendingUsage.rowsRead += rr;
        if (Number.isFinite(rw) && rw > 0) pendingUsage.rowsWritten += rw;
        if (Number.isFinite(szAfter) && szAfter > 0) pendingUsage.dbSizeBytes = szAfter;
        pendingUsage.d1Queries += 1;
      }
    } catch { /* ignore if daily_usage table absent or read-only */ }
  };

  const readCfUsage = async (rawDb, nowTs) => {
    const { dayUtc, resetsAtUtc } = utcDayInfo(nowTs);
    ensurePendingDay(nowTs);
    let stored = null;
    if (rawDb && typeof rawDb.prepare === 'function') {
      try {
        stored = await rawDb.prepare(
          'SELECT worker_reqs, d1_queries, rows_read, rows_written, db_size_bytes, updated_at FROM daily_usage WHERE day_utc = ?'
        ).bind(dayUtc).first();
      } catch {
        stored = null;
      }
    }
    const rowsRead = Number(stored?.rows_read || 0) + pendingUsage.rowsRead;
    const rowsWritten = Number(stored?.rows_written || 0) + pendingUsage.rowsWritten;
    const workerReqs = Number(stored?.worker_reqs || 0) + pendingUsage.workerReqs;
    const d1Queries = Number(stored?.d1_queries || 0) + pendingUsage.d1Queries;
    const dbSizeBytes = pendingUsage.dbSizeBytes || Number(stored?.db_size_bytes || 0);
    const updatedAt = Math.max(Number(stored?.updated_at || 0), nowTs);
    return {
      dayUtc,
      resetsAtUtc,
      updatedAt,
      limits: { ...CF_FREE_LIMITS },
      today: {
        rowsRead,
        rowsWritten,
        workerReqs,
        d1Queries,
        dbSizeBytes,
      },
      pct: {
        rowsRead: pct2(rowsRead, CF_FREE_LIMITS.rowsReadDaily),
        rowsWritten: pct2(rowsWritten, CF_FREE_LIMITS.rowsWrittenDaily),
        workerReqs: pct2(workerReqs, CF_FREE_LIMITS.workerReqsDaily),
        storage: pct2(dbSizeBytes, CF_FREE_LIMITS.storageBytes),
      },
    };
  };

  const clearDbCache = async (db) => {
    memCache.clear();
    if (db) {
      try {
        await db.prepare('DELETE FROM cache_snapshots').run();
      } catch { /* ignore if cache_snapshots table absent */ }
    }
  };

  const isKnownOwnerIp = async (rawDb, clientIp, nowTs) => {
    if (!clientIp || !rawDb || typeof rawDb.prepare !== 'function' || OWNER_DEVICE_IDS.length === 0) {
      return false;
    }
    const cached = ownerIpCache.get(clientIp);
    if (cached && cached.expiresAt > nowTs) {
      return cached.allowed;
    }
    let allowed = false;
    try {
      const placeholders = OWNER_DEVICE_IDS.map(() => '?').join(', ');
      const cutoffTs = Math.max(0, nowTs - OWNER_IP_LOOKBACK_MS);
      const row = await rawDb.prepare(
        `SELECT 1 AS ok FROM devices WHERE device_id IN (${placeholders}) AND last_ip = ? AND COALESCE(last_seen, 0) >= ? LIMIT 1`
      ).bind(...OWNER_DEVICE_IDS, clientIp, cutoffTs).first();
      allowed = !!(row && row.ok);
    } catch {
      allowed = false;
    }
    if (ownerIpCache.size >= 128) {
      const oldest = ownerIpCache.keys().next().value;
      if (oldest !== undefined) ownerIpCache.delete(oldest);
    }
    ownerIpCache.set(clientIp, { allowed, expiresAt: nowTs + OWNER_IP_CACHE_TTL_MS });
    return allowed;
  };

  const withLiveNoStore = (headers) => {
    const out = headers.filter(([k]) => k.toLowerCase() !== 'cache-control');
    out.push(['Cache-Control', 'no-store']);
    return out;
  };

  const serveCachedGet = async (
    request,
    url,
    db,
    ctx,
    key,
    fn,
    { allowEdgeCache = true, allowD1Snapshot = true, effectiveTtlMs = ttlMs, minRecomputeMs = 0 } = {}
  ) => {
    const isLive = url.searchParams.has('_live');
    const bypass = url.searchParams.has('_fresh') || effectiveTtlMs <= 0;
    const nowTs = typeof nowFn === 'function' ? nowFn() : Date.now();
    const prevHit = memCache.get(key);
    const cacheKey = (!isLive && allowEdgeCache && typeof caches !== 'undefined' && caches?.default)
      ? new Request(url.toString(), { method: 'GET' })
      : null;
    const useD1Snap = effectiveTtlMs > 0 && isPersistableSnapshotKey(url, allowD1Snapshot);

    if (!bypass && !isLive) {
      if (prevHit && !prevHit.invalidated && prevHit.expiresAt > nowTs) {
        return new Response(prevHit.body, { status: prevHit.status, headers: prevHit.headers });
      }
      if (cacheKey) {
        try {
          const edgeHit = await caches.default.match(cacheKey);
          if (edgeHit) return edgeHit;
        } catch { /* ignore edge cache read error */ }
      }
    }

    // Layer 3: Global cross-PoP D1 snapshot cache (3 rows read instead of 50k-100k+ on PoP/isolate miss).
    let d1Snap = null;
    let curVersion = '';
    if (useD1Snap) {
      const [snapRow, verStr] = await Promise.all([
        !bypass ? readD1Snapshot(db, key) : Promise.resolve(null),
        readD1DataVersion(db),
      ]);
      d1Snap = snapRow;
      curVersion = verStr;

      // In live dashboard mode (_live=1), validate memCache against curVersion first (0 heavy SQL scans if unchanged).
      if (isLive && !bypass && prevHit && !prevHit.invalidated) {
        const memVerOk = !curVersion || !prevHit.dataVersion || prevHit.dataVersion === curVersion;
        const memWithinCooldown = minRecomputeMs > 0 && (nowTs - prevHit.storedAt) < minRecomputeMs;
        const memMaxAge = unchangedSnapshotMaxAgeMs(url, effectiveTtlMs);
        if ((memVerOk && (nowTs - prevHit.storedAt) < memMaxAge) || memWithinCooldown) {
          return new Response(prevHit.body, {
            status: prevHit.status,
            headers: [...withLiveNoStore(prevHit.headers), ['X-Telemetry-Cache', 'mem-live']],
          });
        }
      }

      if (!bypass && d1Snap) {
        const snapExpiresAt = Number(d1Snap.expires_at || 0);
        const snapCreatedAt = Number(d1Snap.created_at || 0);
        const versionKnown = !!curVersion && !!d1Snap.data_version;
        const versionMatches = !versionKnown || d1Snap.data_version === curVersion;
        const withinCooldown = minRecomputeMs > 0 && (nowTs - snapCreatedAt) < minRecomputeMs;
        const unchangedOk = versionKnown
          && d1Snap.data_version === curVersion
          && (nowTs - snapCreatedAt) < unchangedSnapshotMaxAgeMs(url, effectiveTtlMs);
        if ((versionMatches && (snapExpiresAt > nowTs || unchangedOk)) || withinCooldown) {
          const effTtlSec = Math.max(1, Math.floor(effectiveTtlMs / 1000));
          const remMs = snapExpiresAt > nowTs ? Math.min(effectiveTtlMs, snapExpiresAt - nowTs) : effectiveTtlMs;
          const headers = [
            ['Content-Type', d1Snap.content_type || 'application/json; charset=utf-8'],
            ...Object.entries(CORS_HEADERS),
            ['Cache-Control', isLive ? 'no-store' : `public, max-age=${effTtlSec}, stale-while-revalidate=${effTtlSec * 2}`],
            ['X-Telemetry-Cache', 'd1-snapshot'],
          ];
          if (memCache.size >= 64) {
            const oldestKey = memCache.keys().next().value;
            if (oldestKey !== undefined) memCache.delete(oldestKey);
          }
          memCache.set(key, {
            body: d1Snap.body,
            status: 200,
            headers,
            storedAt: snapCreatedAt || nowTs,
            expiresAt: nowTs + Math.max(5000, remMs),
            dataVersion: curVersion || d1Snap.data_version || '',
          });
          if (cacheKey) {
            try {
              const putPromise = caches.default.put(cacheKey, new Response(d1Snap.body, { status: 200, headers }));
              if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(putPromise);
            } catch { /* ignore edge cache write error */ }
          }
          return new Response(d1Snap.body, { status: 200, headers });
        }
      }
    } else if (isLive && !bypass && prevHit && !prevHit.invalidated && prevHit.expiresAt > nowTs) {
      return new Response(prevHit.body, {
        status: prevHit.status,
        headers: withLiveNoStore(prevHit.headers),
      });
    }

    let entry = null;
    let lastErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fn();
        const body = await res.text();
        let headers = [...res.headers.entries()];
        if (res.status === 200) {
          if (isLive) {
            headers = withLiveNoStore(headers);
          } else if (allowEdgeCache && effectiveTtlMs > 0 && !bypass) {
            const hasCc = headers.some(([k]) => k.toLowerCase() === 'cache-control');
            if (!hasCc) {
              const effTtlSec = Math.max(1, Math.floor(effectiveTtlMs / 1000));
              headers.push(['Cache-Control', `public, max-age=${effTtlSec}, stale-while-revalidate=${effTtlSec * 2}`]);
            }
          }
        }
        entry = { body, status: res.status, headers, staleFallback: false };
        break;
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err || '');
        const isOverloaded = /overloaded|too many resources|busy|locked|exceeded.*limit|daily.*limit/i.test(msg);
        if (isOverloaded) {
          if (prevHit && (nowTs - prevHit.storedAt) < staleGraceMs) {
            entry = {
              body: prevHit.body,
              status: prevHit.status,
              headers: [...prevHit.headers, ['X-Telemetry-Stale', '1']],
              staleFallback: true,
            };
            break;
          }
          if (d1Snap && (nowTs - Number(d1Snap.created_at || 0)) < staleGraceMs) {
            entry = {
              body: d1Snap.body,
              status: 200,
              headers: [
                ['Content-Type', d1Snap.content_type || 'application/json; charset=utf-8'],
                ...Object.entries(CORS_HEADERS),
                ['X-Telemetry-Stale', '1'],
              ],
              staleFallback: true,
            };
            break;
          }
        }
        if (attempt === 0 && isOverloaded) {
          await new Promise((r) => setTimeout(r, 350));
          continue;
        }
        throw err;
      }
    }
    if (!entry) throw lastErr || new Error('failed to build response');

    if (entry.status === 200 && effectiveTtlMs > 0 && !entry.staleFallback) {
      if (memCache.size >= 64) {
        const oldestKey = memCache.keys().next().value;
        if (oldestKey !== undefined) memCache.delete(oldestKey);
      }
      const expiresAt = nowTs + effectiveTtlMs;
      memCache.set(key, {
        body: entry.body,
        status: entry.status,
        headers: entry.headers,
        storedAt: nowTs,
        expiresAt,
        dataVersion: curVersion,
      });
      if (cacheKey && !bypass) {
        try {
          const putPromise = caches.default.put(
            cacheKey,
            new Response(entry.body, { status: entry.status, headers: entry.headers })
          );
          if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(putPromise);
        } catch { /* ignore edge cache write error */ }
      }
      if (useD1Snap) {
        const ctHeader = entry.headers.find(([k]) => k.toLowerCase() === 'content-type');
        const contentType = ctHeader ? ctHeader[1] : 'application/json; charset=utf-8';
        const writePromise = writeD1Snapshot(db, key, entry.body, contentType, nowTs, expiresAt, curVersion, staleGraceMs);
        if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(writePromise);
        else await writePromise;
      }
    }
    return new Response(entry.body, { status: entry.status, headers: entry.headers });
  };

  return {
    async fetch(request, env = {}, ctx = null) {
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }

      const url = new URL(request.url);
      const path = url.pathname;
      const now = typeof nowFn === 'function' ? nowFn() : Date.now();
      const rawDb = env?.DB;

      if (request.method === 'POST' && path === '/api/auth') {
        const expectedPassHash = resolveExpectedPassHash(env);
        const ct = (request.headers.get('content-type') || '').toLowerCase();
        let submittedPassword = '';
        let isJsonBody = ct.includes('application/json');
        try {
          const rawText = await request.text();
          if (isJsonBody) {
            const parsed = JSON.parse(rawText || '{}');
            submittedPassword = typeof parsed?.password === 'string' ? parsed.password : '';
          } else {
            const params = new URLSearchParams(rawText);
            submittedPassword = params.get('password') || '';
          }
        } catch {
          submittedPassword = '';
        }
        const accept = (request.headers.get('accept') || '').toLowerCase();
        const wantsJson = isJsonBody || accept.includes('application/json');
        const submittedHash = submittedPassword ? await sha256Hex(submittedPassword) : '';
        if (submittedHash && constantTimeEqual(submittedHash, expectedPassHash)) {
          const token = await createAuthToken(expectedPassHash, now);
          const isHttps = url.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https';
          const setCookie = makeAuthCookieHeader(token, isHttps);
          if (wantsJson) {
            return new Response(JSON.stringify({ ok: true }), {
              status: 200,
              headers: {
                'Content-Type': 'application/json; charset=utf-8',
                'Cache-Control': 'no-store',
                'Set-Cookie': setCookie,
              },
            });
          }
          return new Response(null, {
            status: 303,
            headers: {
              Location: '/',
              'Cache-Control': 'no-store',
              'Set-Cookie': setCookie,
            },
          });
        }
        if (wantsJson) {
          return new Response(JSON.stringify({ ok: false, error: 'Invalid password' }), {
            status: 401,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'no-store',
            },
          });
        }
        return new Response(renderLoginGateHtml('Incorrect password.'), {
          status: 401,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'private, no-store',
          },
        });
      }

      const isApiRoute =
        path === '/api/health' ||
        path === '/api/usage' ||
        path === '/api/ingest' ||
        path === '/log' ||
        path === '/api/summary' ||
        path === '/api/episodes' ||
        path === '/api/swipes' ||
        path === '/api/swipes/corpus' ||
        path === '/reports' ||
        path.startsWith('/api/episodes/') ||
        path === '/api/export' ||
        path === '/agent.json' ||
        path === '/agent.md' ||
        path === '/llms.txt' ||
        path === '/api/agent' ||
        path.startsWith('/api/devices/');

      if (isApiRoute && !rawDb) {
        return jsonResponse({ ok: false, db: 'error', error: 'D1 binding DB is missing' }, 500);
      }

      ensurePendingDay(now);
      pendingUsage.workerReqs += 1;
      const db = rawDb ? wrapMeteredDb(rawDb, (meta, kind, cnt) => recordD1Meta(now, meta, kind, cnt)) : null;
      const scheduleUsageFlush = async (force = false) => {
        if (!rawDb) return;
        const p = flushUsageToDb(rawDb, now, { force });
        if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(p);
        else await p;
      };

      try {
        const isGetOrHead = request.method === 'GET' || request.method === 'HEAD';
        const finalize = async (res) => {
          await scheduleUsageFlush(false);
          return request.method === 'HEAD' ? new Response(null, { status: res.status, headers: res.headers }) : res;
        };
        const normQs = canonicalSearch(url);
        const resolveGeoMap = (ips, t) => resolveGeoMapForIps(rawDb, ips, t);

        if (isGetOrHead && path === '/api/health') {
          return await finalize(await serveCachedGet(
            request,
            url,
            db,
            ctx,
            `v6:health:${url.host}`,
            () => handleHealth(db, now, (t) => readCfUsage(rawDb, t)),
            { minRecomputeMs: ttlMs > 0 ? Math.min(ttlMs, 15000) : 0 }
          ));
        }

        if (isGetOrHead && path === '/api/usage') {
          const usage = await readCfUsage(rawDb, now);
          return await finalize(jsonResponse(usage, 200, { 'Cache-Control': 'public, max-age=30' }));
        }

        if (request.method === 'POST' && (path === '/api/ingest' || path === '/log')) {
          const preWriteCount = pendingUsage.rowsWritten;
          const geoPersistPromises = [];
          const res = await handleIngest(request, db, now, {
            burstDedupeMap,
            burstDedupeMs: dedupeMs,
            resolveCachedLocation: (ip) => lookupApproxLocation(buildGeoStringMap(), ip),
            onGeoObserved: (ip, geo) => {
              const p = persistIpGeo(rawDb, ip, geo, now);
              if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(p);
              else geoPersistPromises.push(p);
            },
            onIngested: ({ deviceIds, clientIp }) => {
              // Mark memCache entries invalidated rather than deleting so stale bodies remain available on D1 overload.
              for (const entry of memCache.values()) {
                entry.expiresAt = 0;
                entry.invalidated = true;
              }
              if (clientIp && Array.isArray(deviceIds) && deviceIds.some((id) => OWNER_DEVICE_ID_SET.has(id))) {
                ownerIpCache.set(clientIp, { allowed: true, expiresAt: now + OWNER_IP_CACHE_TTL_MS });
              }
            },
          });
          if (geoPersistPromises.length > 0) await Promise.all(geoPersistPromises);
          await scheduleUsageFlush(pendingUsage.rowsWritten > preWriteCount);
          return res;
        }

        if (isGetOrHead && path === '/api/summary') {
          return await finalize(await serveCachedGet(
            request,
            url,
            db,
            ctx,
            `v6:summary:${normQs}`,
            () => handleSummary(url, db, now, (t) => readCfUsage(rawDb, t), resolveGeoMap),
            { minRecomputeMs: summaryMinRecomputeMs }
          ));
        }

        if (isGetOrHead && (path === '/api/episodes' || path === '/reports')) {
          return await finalize(await serveCachedGet(
            request,
            url,
            db,
            ctx,
            `v6:${path}:${normQs}`,
            () => handleEpisodesList(url, db, now, path === '/reports', resolveGeoMap)
          ));
        }

        if (isGetOrHead && path === '/api/swipes') {
          return await finalize(await serveCachedGet(
            request,
            url,
            db,
            ctx,
            `swipes:${normQs}`,
            () => handleSwipes(url, db, now),
            { minRecomputeMs: summaryMinRecomputeMs }
          ));
        }

        if (isGetOrHead && path === '/api/swipes/corpus') {
          return await finalize(await serveCachedGet(request, url, db, ctx, `corpus:${normQs}`, () => handleSwipeCorpus(url, db, now)));
        }

        if (isGetOrHead && path.startsWith('/api/episodes/')) {
          const idPart = path.slice('/api/episodes/'.length);
          return await finalize(await serveCachedGet(
            request,
            url,
            db,
            ctx,
            `v6:ep:${idPart}:${normQs}`,
            () => handleEpisodeById(idPart, url, db, now, resolveGeoMap),
            { allowD1Snapshot: false }
          ));
        }

        if (isGetOrHead && path === '/api/export') {
          return await finalize(await handleExport(url, db, now, resolveGeoMap));
        }

        if (isGetOrHead && (path === '/agent.json' || path === '/api/agent')) {
          const agentHdrs = agentTtlMs > 0 ? undefined : { 'Cache-Control': 'no-store' };
          return await finalize(await serveCachedGet(
            request,
            url,
            db,
            ctx,
            `v6:agentj:${url.host}${normQs}`,
            () => handleAgentReport(url, db, now, false, agentHdrs, resolveGeoMap),
            { allowEdgeCache: true, effectiveTtlMs: agentTtlMs, minRecomputeMs: agentTtlMs > 0 ? Math.min(agentTtlMs, 30000) : 0 }
          ));
        }

        if (isGetOrHead && (path === '/agent.md' || path === '/llms.txt')) {
          const agentHdrs = agentTtlMs > 0 ? undefined : { 'Cache-Control': 'no-store' };
          return await finalize(await serveCachedGet(
            request,
            url,
            db,
            ctx,
            `v6:agentm:${url.host}${normQs}`,
            () => handleAgentReport(url, db, now, true, agentHdrs, resolveGeoMap),
            { allowEdgeCache: true, effectiveTtlMs: agentTtlMs, minRecomputeMs: agentTtlMs > 0 ? Math.min(agentTtlMs, 30000) : 0 }
          ));
        }

        if (request.method === 'PATCH' && path.startsWith('/api/devices/')) {
          const refused = await refuseWrite(request, env);
          if (refused) return refused;
          const devIdPart = path.slice('/api/devices/'.length);
          const res = await handlePatchDevice(devIdPart, request, db);
          await clearDbCache(db);
          await scheduleUsageFlush(true);
          return res;
        }

        if (request.method === 'DELETE' && path === '/api/episodes') {
          const refused = await refuseWrite(request, env);
          if (refused) return refused;
          const res = await handleDeleteEpisodes(url, db);
          await clearDbCache(db);
          await scheduleUsageFlush(true);
          return res;
        }

        if (isGetOrHead && isDashboardPath(path)) {
          const expectedPassHash = resolveExpectedPassHash(env);
          const cookies = parseCookies(request.headers.get('cookie') || '');
          const cookieToken = cookies.get(DASHBOARD_AUTH_COOKIE) || '';
          let authorized = await verifyAuthToken(cookieToken, expectedPassHash, now);
          let setCookieHeader = '';
          if (!authorized) {
            const clientIp = extractClientIp(request);
            const ownerMatch = await isKnownOwnerIp(rawDb, clientIp, now);
            if (ownerMatch) {
              authorized = true;
              const token = await createAuthToken(expectedPassHash, now);
              const isHttps = url.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https';
              setCookieHeader = makeAuthCookieHeader(token, isHttps);
            }
          }
          if (!authorized) {
            return await finalize(new Response(renderLoginGateHtml(), {
              status: 401,
              headers: {
                'Content-Type': 'text/html; charset=utf-8',
                'Cache-Control': 'private, no-store',
              },
            }));
          }
          if (env?.ASSETS && typeof env.ASSETS.fetch === 'function') {
            const assetReq = new Request(url.toString(), { method: request.method === 'HEAD' ? 'HEAD' : 'GET' });
            const assetRes = await env.ASSETS.fetch(assetReq);
            const headers = new Headers(assetRes.headers);
            headers.set('Cache-Control', 'private, no-store');
            if (setCookieHeader) headers.append('Set-Cookie', setCookieHeader);
            return await finalize(new Response(assetRes.body, { status: assetRes.status, headers }));
          }
          return await finalize(jsonResponse({ ok: false, error: 'not found' }, 404));
        }

        if (env?.ASSETS && typeof env.ASSETS.fetch === 'function') {
          return await env.ASSETS.fetch(request);
        }

        return jsonResponse({ ok: false, error: 'not found' }, 404);
      } catch (err) {
        return jsonResponse(
          { ok: false, error: err instanceof Error ? err.message : 'internal error' },
          500
        );
      }
    },
  };
}

export default createWorkerHandler();
