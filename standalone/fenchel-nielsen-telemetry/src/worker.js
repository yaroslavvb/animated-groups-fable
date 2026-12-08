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
  formatEpisodeMarkdown,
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
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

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
    first_seen, last_seen, episode_count, total_skips, total_pops
  ) VALUES (?, NULL, ?, COALESCE(NULLIF(?, ''), 'desktop'), ?, ?, ?, ?, CASE WHEN ? > 0 THEN ? ELSE 1 END, ?, ?, 1, ?, ?)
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
    episode_count = COALESCE(devices.episode_count, 0) + 1,
    total_skips = COALESCE(devices.total_skips, 0) + excluded.total_skips,
    total_pops = COALESCE(devices.total_pops, 0) + COALESCE(excluded.total_pops, 0)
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

async function handleHealth(db, now) {
  const epCount = await db.prepare(
    'SELECT COUNT(*) AS cnt, COALESCE(SUM(COALESCE(pops, 0)), 0) AS pops, COALESCE(SUM(COALESCE(anomaly_count, 0)), 0) AS anomalies, COALESCE(SUM(CASE WHEN COALESCE(ghost_max, 0) >= 0.70 THEN 1 ELSE 0 END), 0) AS severe_ghost_ops FROM episodes'
  ).first();
  const devCount = await db.prepare('SELECT COUNT(*) AS cnt FROM devices').first();
  let swipesCount = 0;
  try {
    const swCount = await db.prepare('SELECT COUNT(*) AS cnt FROM swipes').first();
    swipesCount = Number(swCount?.cnt || 0);
  } catch { swipesCount = 0; }
  return jsonResponse({
    ok: true,
    db: 'ok',
    schemaVersion: 4,
    episodes: Number(epCount?.cnt || 0),
    swipes: swipesCount,
    pops: Number(epCount?.pops || 0),
    anomalies: Number(epCount?.anomalies || 0),
    severeGhostOps: Number(epCount?.severe_ghost_ops || 0),
    devices: Number(devCount?.cnt || 0),
    now,
  });
}

async function handleIngest(request, db, now) {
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
  const normalized = normalizeIngestPayload(bodyText, {
    now,
    origin: request.headers.get('origin') || '',
    userAgent: request.headers.get('user-agent') || '',
  });
  if (!normalized.ok) {
    return jsonResponse({ ok: false, error: normalized.error }, normalized.status || 400);
  }

  const stmts = [];
  for (const { device, episode } of normalized.items) {
    stmts.push(
      db.prepare(UPSERT_DEVICE_SQL).bind(
        device.device_id,
        device.auto_name,
        device.device_class,
        device.os,
        device.browser,
        device.gpu,
        device.vp,
        device.dpr,
        device.dpr,
        device.ts,
        device.ts,
        device.skips,
        device.pops,
        device.device_class,
        device.device_class,
        device.dpr,
        device.dpr
      )
    );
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
  for (let i = 1; i < results.length; i += 2) {
    const id = Number(results[i]?.meta?.last_row_id || 0);
    if (id > 0) ids.push(id);
  }

  const swipeStmts = [];
  for (let idx = 0; idx < normalized.items.length; idx++) {
    const epId = Number(results[1 + idx * 2]?.meta?.last_row_id || 0);
    if (epId <= 0) continue;
    const swipes = normalized.items[idx]?.swipes || [];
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

  return jsonResponse({
    ok: true,
    inserted: ids.length,
    swipesInserted: swipeStmts.length,
    ids,
  });
}

async function handleSwipes(url, db, now) {
  const filters = parseSwipeFilters(url.searchParams, { now, defaultWindow: '7d' });
  const { total, report, swipes } = await querySwipesFromDb(db, filters, {
    includePage: true,
    includeRecent: true,
    includeArchetypes: false,
    recentLimit: Math.min(filters.limit, 100),
  });

  return jsonResponse({
    window: filters.window,
    total,
    limit: filters.limit,
    offset: filters.offset,
    ...report,
    swipes,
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

async function handleSummary(url, db, now) {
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
  return jsonResponse(summary);
}

async function handleEpisodesList(url, db, now, isLegacyReports = false) {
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
  const episodes = (listRes?.results || []).map((row) =>
    rowToEpisode(row, deviceMap, { compact: useCompact })
  );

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

async function handleEpisodeById(idRaw, url, db) {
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
  ep.reproSteps = buildReproSteps(ep);

  const fmt = (url.searchParams.get('format') || 'json').toLowerCase();
  if (fmt === 'md' || fmt === 'markdown') {
    return textResponse(formatEpisodeMarkdown(ep), 200, 'text/markdown; charset=utf-8');
  }
  return jsonResponse(ep);
}

async function handleExport(url, db, now) {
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
      onlySkips: filters.onlySkips,
      bucketFrom: filters.bucketFrom,
      bucketTo: filters.bucketTo,
      session: filters.session || null,
    },
    summary,
    episodes,
  });
}

async function handleAgentReport(url, db, now, asMarkdown = false) {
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

  const [summary, topEpisodes, swipeData] = await Promise.all([
    querySummaryFromDb(db, filters, {
      comboLimit: topN,
      includeTimeline: false,
      includeSessions: false,
      includeDevices: true,
      includeAvailableBuilds: false,
      deviceRows,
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
      ep = rowToEpisode(row, deviceMap);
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
    return textResponse(buildAgentMarkdown(report), 200, 'text/markdown; charset=utf-8', {
      'Cache-Control': 'no-store',
    });
  }
  return jsonResponse(report, 200, { 'Cache-Control': 'no-store' });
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

export function createWorkerHandler({ now: nowFn, cacheTtlMs } = {}) {
  // Short-TTL in-isolate + Cloudflare Edge cache for read-heavy dashboard endpoints
  // (disabled by default when a fixed nowFn is injected in unit tests).
  const ttlMs = Number.isFinite(cacheTtlMs) ? cacheTtlMs : (typeof nowFn === 'function' ? 0 : 25000);
  const agentTtlMs = ttlMs > 0 ? Math.min(ttlMs, 15000) : 0;
  const staleGraceMs = 300000; // serve last good snapshot up to 5 min if D1 transiently throttles
  const ttlSec = Math.max(1, Math.floor(ttlMs / 1000));
  const inflightByDb = new WeakMap();
  const memCacheByDb = new WeakMap();

  const getDbMap = (wm, db) => {
    let map = wm.get(db);
    if (!map) {
      map = new Map();
      wm.set(db, map);
    }
    return map;
  };

  const clearDbCache = (db) => {
    const m = memCacheByDb.get(db);
    if (m) m.clear();
  };

  const serveCachedGet = async (
    request,
    url,
    db,
    ctx,
    key,
    fn,
    { allowEdgeCache = true, effectiveTtlMs = ttlMs } = {}
  ) => {
    const bypass = url.searchParams.has('_fresh') || effectiveTtlMs <= 0;
    const nowTs = typeof nowFn === 'function' ? nowFn() : Date.now();
    const memMap = getDbMap(memCacheByDb, db);
    const prevHit = memMap.get(key);

    if (!bypass) {
      if (prevHit && prevHit.expiresAt > nowTs) {
        return new Response(prevHit.body, { status: prevHit.status, headers: prevHit.headers });
      }
      if (allowEdgeCache && typeof caches !== 'undefined' && caches?.default) {
        try {
          const edgeHit = await caches.default.match(request);
          if (edgeHit) return edgeHit;
        } catch { /* ignore edge cache read error */ }
      }
    }

    const inflight = getDbMap(inflightByDb, db);
    let pending = inflight.get(key);
    if (!pending) {
      pending = (async () => {
        let lastErr = null;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const res = await fn();
            const body = await res.text();
            const headers = [...res.headers.entries()];
            if (res.status === 200 && allowEdgeCache && effectiveTtlMs > 0 && !bypass) {
              const hasCc = headers.some(([k]) => k.toLowerCase() === 'cache-control');
              if (!hasCc) {
                headers.push(['Cache-Control', `public, max-age=${ttlSec}, stale-while-revalidate=${ttlSec * 2}`]);
              }
            }
            return { body, status: res.status, headers };
          } catch (err) {
            lastErr = err;
            const msg = err instanceof Error ? err.message : String(err || '');
            const isOverloaded = /overloaded|too many resources|busy|locked/i.test(msg);
            if (isOverloaded && prevHit && (nowTs - prevHit.storedAt) < staleGraceMs) {
              return {
                body: prevHit.body,
                status: prevHit.status,
                headers: [...prevHit.headers, ['X-Telemetry-Stale', '1']],
                staleFallback: true,
              };
            }
            if (attempt === 0 && isOverloaded) {
              await new Promise((r) => setTimeout(r, 350));
              continue;
            }
            throw err;
          }
        }
        throw lastErr;
      })().finally(() => {
        if (inflight.get(key) === pending) inflight.delete(key);
      });
      inflight.set(key, pending);
    }

    const entry = await pending;
    if (entry.status === 200 && effectiveTtlMs > 0 && !entry.staleFallback) {
      if (memMap.size >= 64) {
        const oldestKey = memMap.keys().next().value;
        if (oldestKey !== undefined) memMap.delete(oldestKey);
      }
      memMap.set(key, {
        body: entry.body,
        status: entry.status,
        headers: entry.headers,
        storedAt: nowTs,
        expiresAt: nowTs + effectiveTtlMs,
      });
      if (allowEdgeCache && !bypass && typeof caches !== 'undefined' && caches?.default) {
        try {
          const putPromise = caches.default.put(
            request,
            new Response(entry.body, { status: entry.status, headers: entry.headers })
          );
          if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(putPromise);
        } catch { /* ignore edge cache write error */ }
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
      const db = env?.DB;

      const isApiRoute =
        path === '/api/health' ||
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

      if (isApiRoute && !db) {
        return jsonResponse({ ok: false, db: 'error', error: 'D1 binding DB is missing' }, 500);
      }

      try {
        const isGetOrHead = request.method === 'GET' || request.method === 'HEAD';
        const finalize = (res) => (request.method === 'HEAD' ? new Response(null, { status: res.status, headers: res.headers }) : res);

        if (isGetOrHead && path === '/api/health') {
          return finalize(await handleHealth(db, now));
        }

        if (request.method === 'POST' && (path === '/api/ingest' || path === '/log')) {
          return await handleIngest(request, db, now);
        }

        if (isGetOrHead && path === '/api/summary') {
          return finalize(await serveCachedGet(request, url, db, ctx, `summary:${url.search}`, () => handleSummary(url, db, now)));
        }

        if (isGetOrHead && (path === '/api/episodes' || path === '/reports')) {
          return finalize(await serveCachedGet(
            request,
            url,
            db,
            ctx,
            `${path}:${url.search}`,
            () => handleEpisodesList(url, db, now, path === '/reports')
          ));
        }

        if (isGetOrHead && path === '/api/swipes') {
          return finalize(await serveCachedGet(request, url, db, ctx, `swipes:${url.search}`, () => handleSwipes(url, db, now)));
        }

        if (isGetOrHead && path === '/api/swipes/corpus') {
          return finalize(await serveCachedGet(request, url, db, ctx, `corpus:${url.search}`, () => handleSwipeCorpus(url, db, now)));
        }

        if (isGetOrHead && path.startsWith('/api/episodes/')) {
          const idPart = path.slice('/api/episodes/'.length);
          return finalize(await handleEpisodeById(idPart, url, db));
        }

        if (isGetOrHead && path === '/api/export') {
          return finalize(await handleExport(url, db, now));
        }

        if (isGetOrHead && (path === '/agent.json' || path === '/api/agent')) {
          return finalize(await serveCachedGet(
            request,
            url,
            db,
            ctx,
            `agentj:${url.host}${url.search}`,
            () => handleAgentReport(url, db, now, false),
            { allowEdgeCache: false, effectiveTtlMs: agentTtlMs }
          ));
        }

        if (isGetOrHead && (path === '/agent.md' || path === '/llms.txt')) {
          return finalize(await serveCachedGet(
            request,
            url,
            db,
            ctx,
            `agentm:${url.host}${url.search}`,
            () => handleAgentReport(url, db, now, true),
            { allowEdgeCache: false, effectiveTtlMs: agentTtlMs }
          ));
        }

        if (request.method === 'PATCH' && path.startsWith('/api/devices/')) {
          const devIdPart = path.slice('/api/devices/'.length);
          const res = await handlePatchDevice(devIdPart, request, db);
          clearDbCache(db);
          return res;
        }

        if (request.method === 'DELETE' && path === '/api/episodes') {
          const res = await handleDeleteEpisodes(url, db);
          clearDbCache(db);
          return res;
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
