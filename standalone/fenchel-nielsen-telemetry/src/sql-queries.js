// sql-queries.js — SQLite/D1 pushdown queries for /api/summary, /api/swipes,
// /api/swipes/corpus, /reports, and /agent.json.
//
// Optimized for BOTH Cloudflare Workers Free-tier (10 ms JS CPU limit) AND
// D1's single-database 10-second resource budget:
//  - Every compound SELECT stays at <= 5 UNION ALL branches (D1 limit = 5).
//  - Zero ROW_NUMBER() full-table sorts for sample/first row selection: uses
//    O(N) packed-MAX/MIN with ASCII unit separator (char(31)).
//  - Pre-filters diagnostics_json with LIKE once per row so 90%+ of rows never
//    invoke json_valid() or json_extract().
//  - Session steps query uses idx_episodes_session_ts on the top session IDs
//    rather than scanning the whole table.

import {
  clampInt,
  round1,
  round2,
  round3,
  safeJsonParse,
  sanitizeHash,
} from './stats-ingest.js';
import { buildReproUrls } from './stats-episodes.js';
import { rowToSwipe } from './stats-swipes.js';

const SEP = '\x1f';
const D1_IN_CHUNK_SIZE = 75;

function chunkValues(items, maxSize = D1_IN_CHUNK_SIZE) {
  const size = Math.max(1, Math.min(D1_IN_CHUNK_SIZE, Math.floor(maxSize) || D1_IN_CHUNK_SIZE));
  const chunks = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

async function queryInChunks(items, runBatch, maxSize = D1_IN_CHUNK_SIZE) {
  if (!items || items.length === 0) return [];
  const batches = chunkValues(items, maxSize);
  const results = await Promise.all(
    batches.map((batch) => runBatch(batch.map(() => '?').join(', '), batch))
  );
  const rows = [];
  for (const res of results) {
    if (res?.results?.length) rows.push(...res.results);
  }
  return rows;
}

function andWhere(whereSql, extraClause) {
  return whereSql ? `${whereSql} AND (${extraClause})` : `WHERE (${extraClause})`;
}

function escapeLike(str) {
  return String(str || '').replace(/[\\%_]/g, (ch) => '\\' + ch);
}

export function withEpisodeDeviceMatch(filters, deviceMatch) {
  const needle = String(deviceMatch || '').trim().toLowerCase();
  if (!needle) return filters;
  const pat = `%${escapeLike(needle)}%`;
  const clause = `(
    LOWER(COALESCE(device_name, '')) LIKE ? ESCAPE '\\'
    OR LOWER(COALESCE(device_id, '')) LIKE ? ESCAPE '\\'
    OR LOWER(COALESCE(device_json, '')) LIKE ? ESCAPE '\\'
    OR device_id IN (
      SELECT device_id FROM devices
      WHERE LOWER(
        COALESCE(alias, '') || ' ' || COALESCE(auto_name, '') || ' ' ||
        COALESCE(os, '') || ' ' || COALESCE(browser, '') || ' ' || COALESCE(gpu, '')
      ) LIKE ? ESCAPE '\\'
    )
  )`;
  const extraParams = [pat, pat, pat, pat];
  return {
    ...filters,
    whereSql: andWhere(filters.whereSql, clause),
    whereParams: [...filters.whereParams, ...extraParams],
    noDeviceWhereSql: andWhere(filters.noDeviceWhereSql, clause),
    noDeviceWhereParams: [...filters.noDeviceWhereParams, ...extraParams],
    noBuildWhereSql: andWhere(filters.noBuildWhereSql, clause),
    noBuildWhereParams: [...filters.noBuildWhereParams, ...extraParams],
    noDeviceOrBuildWhereSql: andWhere(filters.noDeviceOrBuildWhereSql, clause),
    noDeviceOrBuildWhereParams: [...filters.noDeviceOrBuildWhereParams, ...extraParams],
  };
}

export function withSwipeDeviceMatch(filters, deviceMatch) {
  const needle = String(deviceMatch || '').trim().toLowerCase();
  if (!needle) return filters;
  const pat = `%${escapeLike(needle)}%`;
  const clause = `(
    LOWER(COALESCE(device_id, '')) LIKE ? ESCAPE '\\'
    OR device_id IN (
      SELECT device_id FROM devices
      WHERE LOWER(
        COALESCE(alias, '') || ' ' || COALESCE(auto_name, '') || ' ' ||
        COALESCE(os, '') || ' ' || COALESCE(browser, '') || ' ' || COALESCE(gpu, '')
      ) LIKE ? ESCAPE '\\'
    )
  )`;
  return {
    ...filters,
    whereSql: andWhere(filters.whereSql, clause),
    whereParams: [...filters.whereParams, pat, pat],
  };
}

function emptySkipBreakdown() {
  return {
    cpuJs: 0,
    shaderCompile: 0,
    fboAlloc: 0,
    gpuBackpressure: 0,
    inputCadence: 0,
    displayExternal: 0,
  };
}

const E_MAX_DELAY = `MAX(
  COALESCE(e.handover_max_ms, 0),
  COALESCE(e.frame_work_max_ms, 0),
  COALESCE(e.interval_worst_ms, 0),
  COALESCE(e.max_shown_late_ms, 0)
)`;

const E_WORST_GRADE = `CASE
  WHEN COALESCE(e.fid_worst_grade, '') != '' THEN e.fid_worst_grade
  WHEN COALESCE(e.fid_grade, '') != '' THEN e.fid_grade
  WHEN LENGTH(COALESCE(e.fidelity_json, '')) > 2 AND json_valid(e.fidelity_json)
    THEN COALESCE(NULLIF(json_extract(e.fidelity_json, '$.worstGrade'), ''), NULLIF(json_extract(e.fidelity_json, '$.grade'), ''), '')
  ELSE ''
END`;

const E_WORST_PPT = `CASE
  WHEN e.fid_worst_ppt IS NOT NULL THEN e.fid_worst_ppt
  WHEN e.fid_ppt IS NOT NULL THEN e.fid_ppt
  WHEN LENGTH(COALESCE(e.fidelity_json, '')) > 2 AND json_valid(e.fidelity_json)
    THEN COALESCE(CAST(json_extract(e.fidelity_json, '$.worstPpt') AS REAL), CAST(json_extract(e.fidelity_json, '$.ppt') AS REAL))
  ELSE NULL
END`;

const E_SCORE = `(
  COALESCE(e.skips, 0) * 1000.0
  + COALESCE(e.pops, 0) * 800.0
  + COALESCE(e.anomaly_count, 0) * 700.0
  + CASE WHEN COALESCE(e.ghost_max, 0) >= 0.70 THEN 500.0 ELSE 0.0 END
  + COALESCE(e.tier_changes, 0) * 200.0
  + ${E_MAX_DELAY}
  + CASE WHEN LENGTH(COALESCE(e.trace_json, '')) > 2 THEN 50.0 ELSE 0.0 END
)`;

const E_SES_KEY = `COALESCE(NULLIF(e.session_id, ''), 'anon_' || COALESCE(NULLIF(e.device_id, ''), 'dev') || '_' || CAST(e.ts / 1800000 AS INTEGER))`;

// Single-pass CTE that validates diagnostics_json ONCE per matching row (~10% of rows)
function buildFilteredCte(whereSql, { includeGpu = false, includeAnomJson = false } = {}) {
  return `
    raw_f AS (
      SELECT
        e.id,
        e.ts,
        COALESCE(e.session_id, '') AS session_id,
        ${E_SES_KEY} AS ses_key,
        COALESCE(e.device_id, '') AS device_id,
        COALESCE(e.device_name, '') AS device_name,
        COALESCE(NULLIF(e.host, ''), 'unknown') AS host,
        COALESCE(NULLIF(e.app, ''), 'cut') AS app,
        COALESCE(e.build_id, '') AS build_id,
        COALESCE(NULLIF(e.sig, ''), '?') AS sig,
        COALESCE(e.kind, '') AS kind,
        COALESCE(NULLIF(e.print, ''), '?') AS print,
        COALESCE(NULLIF(e.chart, ''), '?') AS chart,
        COALESCE(e.mode, '') AS mode,
        COALESCE(e.primary_action, '') AS primary_action,
        COALESCE(NULLIF(e.start_url_hash, ''), e.url_hash, '') AS start_url_hash,
        COALESCE(e.frames, 0) AS frames,
        COALESCE(e.skips, 0) AS skips,
        COALESCE(e.pops, 0) AS pops,
        COALESCE(e.tier_changes, 0) AS tier_changes,
        COALESCE(e.pop_readbacks, 0) AS pop_readbacks,
        COALESCE(e.max_pop_score, 0) AS max_pop_score,
        COALESCE(e.ghost_max, 0) AS ghost_max,
        COALESCE(e.ghost_step_px, 0) AS ghost_step_px,
        COALESCE(e.edge_sharpness, 0) AS edge_sharpness,
        COALESCE(e.center_blur_ratio, 1) AS center_blur_ratio,
        COALESCE(e.anomaly_count, 0) AS anomaly_count,
        COALESCE(e.blank_frames, 0) AS blank_frames,
        COALESCE(e.fps, 0) AS fps,
        COALESCE(e.handover_max_ms, 0) AS handover_max_ms,
        COALESCE(e.frame_work_max_ms, 0) AS frame_work_max_ms,
        COALESCE(e.interval_worst_ms, 0) AS interval_worst_ms,
        COALESCE(e.max_shown_late_ms, 0) AS max_shown_late_ms,
        ${E_MAX_DELAY} AS max_delay,
        ${E_WORST_GRADE} AS eff_grade,
        ${E_WORST_PPT} AS eff_ppt,
        ${E_SCORE} AS score,
        CASE WHEN e.diagnostics_json LIKE '%skipBreakdown%' AND json_valid(e.diagnostics_json)
             AND json_type(e.diagnostics_json, '$.skipBreakdown') = 'object'
             THEN e.diagnostics_json ELSE NULL END AS sbj,
        CASE WHEN e.diagnostics_json LIKE '%gpuMetrics%' AND json_valid(e.diagnostics_json)
             AND json_type(e.diagnostics_json, '$.gpuMetrics') = 'object'
             THEN e.diagnostics_json ELSE NULL END AS gmj,
        CASE WHEN e.causes_json LIKE '%"screen"%' AND json_valid(e.causes_json)
             THEN COALESCE(CAST(json_extract(e.causes_json, '$.screen') AS INTEGER), 0) ELSE 0 END AS screen_skips,
        CASE WHEN e.anomalies_json LIKE '%drag-cadence-jerk%' AND json_valid(e.anomalies_json)
             THEN (SELECT COUNT(*) FROM json_each(e.anomalies_json) WHERE json_extract(value, '$.kind') = 'drag-cadence-jerk') ELSE 0 END AS cadence_anom
        ${includeAnomJson ? `, e.anomalies_json` : ''}
      FROM episodes e
      ${whereSql}
    ),
    filtered AS MATERIALIZED (
      SELECT
        id, ts, session_id, ses_key, device_id, device_name, host, app, build_id,
        sig, kind, print, chart, mode, primary_action, start_url_hash,
        frames, skips, pops, tier_changes, pop_readbacks, max_pop_score,
        ghost_max, ghost_step_px, edge_sharpness, center_blur_ratio,
        anomaly_count, blank_frames, fps,
        handover_max_ms, frame_work_max_ms, interval_worst_ms, max_shown_late_ms,
        max_delay, eff_grade, eff_ppt, score,
        CASE WHEN sbj IS NOT NULL THEN COALESCE(CAST(json_extract(sbj, '$.skipBreakdown.cpuJs') AS INTEGER), 0) ELSE 0 END AS sb_cpu,
        CASE WHEN sbj IS NOT NULL THEN COALESCE(CAST(json_extract(sbj, '$.skipBreakdown.shaderCompile') AS INTEGER), 0) ELSE 0 END AS sb_shader,
        CASE WHEN sbj IS NOT NULL THEN COALESCE(CAST(json_extract(sbj, '$.skipBreakdown.fboAlloc') AS INTEGER), 0) ELSE 0 END AS sb_fbo,
        CASE WHEN sbj IS NOT NULL THEN COALESCE(CAST(json_extract(sbj, '$.skipBreakdown.gpuBackpressure') AS INTEGER), 0) ELSE 0 END AS sb_gpu,
        CASE WHEN sbj IS NOT NULL THEN COALESCE(CAST(json_extract(sbj, '$.skipBreakdown.inputCadence') AS INTEGER), 0) ELSE cadence_anom END AS sb_cadence,
        CASE WHEN sbj IS NOT NULL THEN COALESCE(CAST(json_extract(sbj, '$.skipBreakdown.displayExternal') AS INTEGER), 0) ELSE screen_skips END AS sb_display,
        CASE WHEN gmj IS NOT NULL THEN COALESCE(CAST(json_extract(gmj, '$.gpuMetrics.gpuMsP95') AS REAL), 0) ELSE 0 END AS gm_p95,
        CASE WHEN gmj IS NOT NULL THEN COALESCE(CAST(json_extract(gmj, '$.gpuMetrics.gpuMsMax') AS REAL), 0) ELSE 0 END AS gm_max,
        CASE WHEN gmj IS NOT NULL THEN COALESCE(CAST(json_extract(gmj, '$.gpuMetrics.fboPassesMax') AS INTEGER), 0) ELSE 0 END AS gm_fbo,
        CASE WHEN gmj IS NOT NULL THEN COALESCE(CAST(json_extract(gmj, '$.gpuMetrics.drawCallsMax') AS INTEGER), 0) ELSE 0 END AS gm_draws
        ${includeGpu ? `, gmj` : ''}
        ${includeAnomJson ? `, anomalies_json` : ''}
      FROM raw_f
    )
  `;
}

// O(N) packed-MAX sample episode expression (exact tie-break: score DESC, ts ASC, id ASC)
const PACK_SAMPLE_SQL = `MAX(printf('%014.2f' || char(31) || '%016d' || char(31) || '%010d' || char(31) || '%d' || char(31) || '%s' || char(31) || '%s' || char(31) || '%s', score, 9999999999999999 - ts, 9999999999 - id, id, host, app, start_url_hash))`;
const PACK_FIRST_KIND_SQL = `MIN(printf('%016d' || char(31) || '%010d' || char(31) || '%s' || char(31) || '%s', ts, id, kind, device_name))`;
const PACK_FIRST_SES_SQL = `MIN(printf('%016d' || char(31) || '%010d' || char(31) || '%s' || char(31) || '%s' || char(31) || '%s' || char(31) || '%s', ts, id, host, app, device_id, device_name))`;

function unpackSample(packed) {
  if (!packed || typeof packed !== 'string') {
    return { sampleEpisodeId: null, sampleHost: 'unknown', sampleApp: 'cut', sampleStartHash: '' };
  }
  const parts = packed.split(SEP);
  const id = Number(parts[3] || 0);
  return {
    sampleEpisodeId: id > 0 ? id : null,
    sampleHost: parts[4] || 'unknown',
    sampleApp: parts[5] || 'cut',
    sampleStartHash: sanitizeHash(parts.slice(6).join(SEP), 1024),
  };
}

function unpackFirstKind(packed) {
  if (!packed || typeof packed !== 'string') return { kind: '', deviceName: '' };
  const parts = packed.split(SEP);
  return { kind: parts[2] || '', deviceName: parts.slice(3).join(SEP) || '' };
}

function unpackFirstSes(packed) {
  if (!packed || typeof packed !== 'string') {
    return { host: 'unknown', app: 'cut', deviceId: '', deviceName: '' };
  }
  const parts = packed.split(SEP);
  return {
    host: parts[2] || 'unknown',
    app: parts[3] || 'cut',
    deviceId: parts[4] || '',
    deviceName: parts.slice(5).join(SEP) || '',
  };
}

const SLOT_METRICS_SQL = `
  'episodes', COUNT(*),
  'skippedEpisodes', SUM(CASE WHEN skips > 0 THEN 1 ELSE 0 END),
  'smoothEpisodes', SUM(CASE WHEN skips > 0 THEN 0 ELSE 1 END),
  'poppedEpisodes', SUM(CASE WHEN pops > 0 THEN 1 ELSE 0 END),
  'tierChangedEpisodes', SUM(CASE WHEN tier_changes > 0 THEN 1 ELSE 0 END),
  'softEpisodes', SUM(CASE WHEN eff_grade = 'soft' THEN 1 ELSE 0 END),
  'blurryEpisodes', SUM(CASE WHEN eff_grade = 'blurry' THEN 1 ELSE 0 END),
  'ghostedEpisodes', SUM(CASE WHEN ghost_max >= 0.40 THEN 1 ELSE 0 END),
  'severeGhostEpisodes', SUM(CASE WHEN ghost_max >= 0.70 THEN 1 ELSE 0 END),
  'anomalyEpisodes', SUM(CASE WHEN anomaly_count > 0 OR blank_frames > 0 THEN 1 ELSE 0 END),
  'skips', SUM(skips),
  'pops', SUM(pops),
  'tierChanges', SUM(tier_changes),
  'popReadbacks', SUM(pop_readbacks),
  'totalAnomalies', SUM(anomaly_count),
  'totalBlankFrames', SUM(blank_frames),
  'frames', SUM(frames),
  'fpsSum', SUM(CASE WHEN fps > 0 THEN fps ELSE 0 END),
  'fpsCount', SUM(CASE WHEN fps > 0 THEN 1 ELSE 0 END),
  'maxHandoverMs', MAX(handover_max_ms),
  'maxWorkMs', MAX(frame_work_max_ms),
  'maxIntervalMs', MAX(interval_worst_ms),
  'maxShownLateMs', MAX(max_shown_late_ms),
  'maxDelayMs', MAX(max_delay),
  'maxPopScore', MAX(max_pop_score),
  'maxGhostScore', MAX(ghost_max),
  'maxGhostStepPx', MAX(ghost_step_px),
  'worstPpt', MAX(CASE WHEN eff_ppt IS NOT NULL AND eff_ppt > 0 THEN eff_ppt END),
  'worstCenterBlurRatio', MIN(CASE WHEN edge_sharpness >= 0.04 AND center_blur_ratio > 0 THEN center_blur_ratio END),
  'lastTs', MAX(ts)
`;

const SLOT_ORDER_SQL = `
  skips DESC, pops DESC, total_anomalies DESC, severe_ghost_episodes DESC,
  tier_changes DESC, max_ghost_score DESC, max_delay_ms DESC, episodes DESC, last_ts DESC
`;

function formatSlotBase(raw) {
  const frames = Number(raw.frames || 0);
  const skips = Number(raw.skips || 0);
  const pops = Number(raw.pops || 0);
  const fpsCnt = Number(raw.fpsCount || 0);
  return {
    episodes: Number(raw.episodes || 0),
    skippedEpisodes: Number(raw.skippedEpisodes || 0),
    smoothEpisodes: Number(raw.smoothEpisodes || 0),
    poppedEpisodes: Number(raw.poppedEpisodes || 0),
    tierChangedEpisodes: Number(raw.tierChangedEpisodes || 0),
    softEpisodes: Number(raw.softEpisodes || 0),
    blurryEpisodes: Number(raw.blurryEpisodes || 0),
    ghostedEpisodes: Number(raw.ghostedEpisodes || 0),
    severeGhostEpisodes: Number(raw.severeGhostEpisodes || 0),
    anomalyEpisodes: Number(raw.anomalyEpisodes || 0),
    skips,
    pops,
    tierChanges: Number(raw.tierChanges || 0),
    popReadbacks: Number(raw.popReadbacks || 0),
    totalAnomalies: Number(raw.totalAnomalies || 0),
    totalBlankFrames: Number(raw.totalBlankFrames || 0),
    frames,
    skipRatePer1kFrames: frames > 0 ? round2((skips * 1000) / frames) : 0,
    popRatePer1kFrames: frames > 0 ? round2((pops * 1000) / frames) : 0,
    avgFps: fpsCnt > 0 ? round1(Number(raw.fpsSum || 0) / fpsCnt) : 0,
    maxHandoverMs: round2(raw.maxHandoverMs || 0),
    maxWorkMs: round2(raw.maxWorkMs || 0),
    maxIntervalMs: round2(raw.maxIntervalMs || 0),
    maxShownLateMs: round2(raw.maxShownLateMs || 0),
    maxDelayMs: round2(raw.maxDelayMs || 0),
    maxPopScore: round2(raw.maxPopScore || 0),
    maxGhostScore: round3(raw.maxGhostScore || 0),
    maxGhostStepPx: round2(raw.maxGhostStepPx || 0),
    worstPpt: raw.worstPpt !== null && raw.worstPpt !== undefined ? round2(raw.worstPpt) : null,
    worstCenterBlurRatio: raw.worstCenterBlurRatio !== null && raw.worstCenterBlurRatio !== undefined
      ? round3(raw.worstCenterBlurRatio)
      : null,
    lastTs: Number(raw.lastTs || 0),
  };
}

function resolveDeviceInfo(deviceId, fallbackName, deviceMap) {
  const devRow = deviceId ? deviceMap.get(deviceId) : null;
  const deviceLabel = (devRow && (devRow.alias || devRow.auto_name)) || fallbackName || deviceId || 'Unknown device';
  const deviceClass = (devRow && devRow.device_class) || 'desktop';
  return { deviceLabel, deviceClass };
}

function computeTimelineParams({ window, windowStartTs, windowEndTs, bucketFrom, bucketTo, minTs, maxTs, totalEpisodes }) {
  if (!totalEpisodes && window === 'all' && bucketFrom === null && bucketTo === null) {
    return null;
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
    endTs = maxTs !== null && maxTs !== undefined ? Math.max(windowEndTs, Number(maxTs) + 1) : windowEndTs;
    bucketCount = window === '1h' ? 20 : window === '24h' ? 24 : window === '7d' ? 28 : 30;
  } else {
    const lo = Number(minTs || 0);
    const hi = Number(maxTs || lo);
    startTs = lo;
    endTs = Math.max(hi + 1, lo + 60000);
    bucketCount = 24;
  }
  const span = Math.max(bucketCount, endTs - startTs);
  const step = Math.ceil(span / bucketCount);
  return { startTs, endTs, bucketCount, step };
}

async function runTimelineSql(db, whereSql, whereParams, params) {
  const { startTs, bucketCount, step } = params;
  const sql = `
    SELECT
      MIN(?, MAX(0, CAST((e.ts - ?) / ? AS INTEGER))) AS b_idx,
      COUNT(*) AS episodes,
      SUM(CASE WHEN e.skips > 0 THEN 1 ELSE 0 END) AS skippedEpisodes,
      SUM(CASE WHEN e.skips > 0 THEN 0 ELSE 1 END) AS smoothEpisodes,
      SUM(CASE WHEN COALESCE(e.pops, 0) > 0 THEN 1 ELSE 0 END) AS poppedEpisodes,
      SUM(CASE WHEN COALESCE(e.tier_changes, 0) > 0 THEN 1 ELSE 0 END) AS tierChangedEpisodes,
      SUM(CASE WHEN e.fid_worst_grade = 'blurry' OR e.fid_grade = 'blurry' THEN 1 ELSE 0 END) AS blurryEpisodes,
      SUM(CASE WHEN COALESCE(e.ghost_max, 0) >= 0.40 THEN 1 ELSE 0 END) AS ghostedEpisodes,
      SUM(CASE WHEN COALESCE(e.ghost_max, 0) >= 0.70 THEN 1 ELSE 0 END) AS severeGhostEpisodes,
      SUM(CASE WHEN COALESCE(e.anomaly_count, 0) > 0 OR COALESCE(e.blank_frames, 0) > 0 THEN 1 ELSE 0 END) AS anomalyEpisodes,
      SUM(COALESCE(e.skips, 0)) AS skips,
      SUM(COALESCE(e.pops, 0)) AS pops,
      SUM(COALESCE(e.tier_changes, 0)) AS tierChanges,
      SUM(COALESCE(e.anomaly_count, 0)) AS anomalies,
      SUM(COALESCE(e.blank_frames, 0)) AS blankFrames,
      MAX(COALESCE(e.max_pop_score, 0)) AS maxPopScore,
      MAX(COALESCE(e.ghost_max, 0)) AS maxGhostScore,
      SUM(COALESCE(e.frames, 0)) AS frames,
      MAX(COALESCE(e.handover_max_ms, 0)) AS maxHandoverMs,
      MAX(COALESCE(e.frame_work_max_ms, 0)) AS maxWorkMs,
      MAX(COALESCE(e.interval_worst_ms, 0)) AS maxIntervalMs,
      MAX(COALESCE(e.max_shown_late_ms, 0)) AS maxShownLateMs,
      MAX(${E_MAX_DELAY}) AS maxDelayMs
    FROM episodes e
    ${whereSql}
    GROUP BY b_idx
  `;
  const res = await db.prepare(sql).bind(bucketCount - 1, startTs, step, ...whereParams).all();
  const byIdx = new Map();
  for (const r of res?.results || []) {
    byIdx.set(Number(r.b_idx), r);
  }
  const buckets = [];
  for (let i = 0; i < bucketCount; i++) {
    const bStart = startTs + i * step;
    const bEnd = bStart + step;
    const r = byIdx.get(i);
    buckets.push({
      bucketTs: bStart,
      bucketEndTs: bEnd,
      episodes: Number(r?.episodes || 0),
      skippedEpisodes: Number(r?.skippedEpisodes || 0),
      smoothEpisodes: Number(r?.smoothEpisodes || 0),
      poppedEpisodes: Number(r?.poppedEpisodes || 0),
      tierChangedEpisodes: Number(r?.tierChangedEpisodes || 0),
      blurryEpisodes: Number(r?.blurryEpisodes || 0),
      ghostedEpisodes: Number(r?.ghostedEpisodes || 0),
      severeGhostEpisodes: Number(r?.severeGhostEpisodes || 0),
      anomalyEpisodes: Number(r?.anomalyEpisodes || 0),
      skips: Number(r?.skips || 0),
      pops: Number(r?.pops || 0),
      tierChanges: Number(r?.tierChanges || 0),
      anomalies: Number(r?.anomalies || 0),
      blankFrames: Number(r?.blankFrames || 0),
      maxPopScore: round2(r?.maxPopScore || 0),
      maxGhostScore: round3(r?.maxGhostScore || 0),
      frames: Number(r?.frames || 0),
      maxDelayMs: round2(r?.maxDelayMs || 0),
      maxHandoverMs: round2(r?.maxHandoverMs || 0),
      maxWorkMs: round2(r?.maxWorkMs || 0),
      maxIntervalMs: round2(r?.maxIntervalMs || 0),
      maxShownLateMs: round2(r?.maxShownLateMs || 0),
    });
  }
  return buckets;
}

export async function querySummaryFromDb(db, filters, options = {}) {
  const comboLimit = clampInt(options.comboLimit ?? filters.comboLimit ?? 40, 1, 500, 40);
  const sessionLimit = clampInt(options.sessionLimit ?? 25, 1, 200, 25);
  const sessionStepsLimit = clampInt(options.sessionStepsLimit ?? 12, 1, 32, 12);
  const includeTimeline = options.includeTimeline !== false;
  const includeSessions = options.includeSessions !== false;
  const includeDevices = options.includeDevices !== false;
  const includeAvailableBuilds = options.includeAvailableBuilds !== false;

  const whereSql = filters.whereSql || '';
  const whereParams = filters.whereParams || [];

  // Query 1A (5 compound terms <= D1 limit, ZERO ROW_NUMBER sorts): kpi, print, orbifold, build, gpu
  const corePart1Sql = `
    WITH ${buildFilteredCte(whereSql, { includeGpu: true })},
    print_agg AS (
      SELECT print,
        SUM(skips) AS skips, SUM(pops) AS pops, SUM(anomaly_count) AS total_anomalies,
        SUM(CASE WHEN ghost_max >= 0.70 THEN 1 ELSE 0 END) AS severe_ghost_episodes,
        SUM(tier_changes) AS tier_changes, MAX(ghost_max) AS max_ghost_score,
        MAX(max_delay) AS max_delay_ms, COUNT(*) AS episodes, MAX(ts) AS last_ts,
        json_object('print', print, ${SLOT_METRICS_SQL}, 'sp', ${PACK_SAMPLE_SQL}) AS j
      FROM filtered GROUP BY print
    ),
    orb_agg AS (
      SELECT sig,
        SUM(skips) AS skips, SUM(pops) AS pops, SUM(anomaly_count) AS total_anomalies,
        SUM(CASE WHEN ghost_max >= 0.70 THEN 1 ELSE 0 END) AS severe_ghost_episodes,
        SUM(tier_changes) AS tier_changes, MAX(ghost_max) AS max_ghost_score,
        MAX(max_delay) AS max_delay_ms, COUNT(*) AS episodes, MAX(ts) AS last_ts,
        json_object('sig', sig, ${SLOT_METRICS_SQL}, 'sp', ${PACK_SAMPLE_SQL}, 'fk', ${PACK_FIRST_KIND_SQL}) AS j
      FROM filtered GROUP BY sig
    ),
    build_agg AS (
      SELECT
        COALESCE(NULLIF(build_id, ''), 'untagged') AS build_id,
        COUNT(*) AS episodes,
        MAX(ts) AS last_ts,
        json_object(
          'buildId', COALESCE(NULLIF(build_id, ''), 'untagged'),
          'episodes', COUNT(*),
          'skippedEpisodes', SUM(CASE WHEN skips > 0 THEN 1 ELSE 0 END),
          'smoothEpisodes', SUM(CASE WHEN skips > 0 THEN 0 ELSE 1 END),
          'poppedEpisodes', SUM(CASE WHEN pops > 0 THEN 1 ELSE 0 END),
          'anomalyEpisodes', SUM(CASE WHEN anomaly_count > 0 OR blank_frames > 0 THEN 1 ELSE 0 END),
          'skips', SUM(skips),
          'pops', SUM(pops),
          'frames', SUM(frames),
          'totalAnomalies', SUM(anomaly_count),
          'maxDelayMs', MAX(max_delay),
          'maxHandoverMs', MAX(handover_max_ms),
          'maxWorkMs', MAX(frame_work_max_ms),
          'gpuMsP95Max', MAX(gm_p95),
          'fboPassesMax', MAX(gm_fbo),
          'activeDevices', COUNT(DISTINCT CASE WHEN device_id != '' THEN device_id END),
          'skipBreakdown', json_object(
            'cpuJs', SUM(sb_cpu),
            'shaderCompile', SUM(sb_shader),
            'fboAlloc', SUM(sb_fbo),
            'gpuBackpressure', SUM(sb_gpu),
            'inputCadence', SUM(sb_cadence),
            'displayExternal', SUM(sb_display)
          ),
          'firstTs', MIN(ts),
          'lastTs', MAX(ts)
        ) AS j
      FROM filtered
      GROUP BY COALESCE(NULLIF(build_id, ''), 'untagged')
    ),
    gpu_rows AS (
      SELECT
        id, ts, device_id, device_name, sig, kind, print, chart, skips, frames,
        gm_p95, gm_max, gm_fbo, gm_draws,
        COALESCE(CAST(json_extract(gmj, '$.gpuMetrics.gpuMsP50') AS REAL), 0) AS gm_p50,
        COALESCE(CAST(json_extract(gmj, '$.gpuMetrics.compilesInEpisode') AS INTEGER), 0) AS gm_comp,
        COALESCE(CAST(json_extract(gmj, '$.gpuMetrics.fboAllocsInEpisode') AS INTEGER), 0) AS gm_alloc,
        COALESCE(CAST(json_extract(gmj, '$.gpuMetrics.simRes') AS INTEGER), 0) AS gm_sim,
        COALESCE(CAST(json_extract(gmj, '$.gpuMetrics.dyeRes') AS INTEGER), 0) AS gm_dye,
        CASE WHEN COALESCE(json_extract(gmj, '$.gpuMetrics.childActive'), 0) THEN 1 ELSE 0 END AS gm_child_active,
        COALESCE(CAST(json_extract(gmj, '$.gpuMetrics.childRes') AS INTEGER), 0) AS gm_child_res,
        COALESCE(CAST(json_extract(gmj, '$.gpuMetrics.cuspCount') AS INTEGER), 0) AS gm_cusps,
        COALESCE(CAST(json_extract(gmj, '$.gpuMetrics.bloomLevels') AS INTEGER), 0) AS gm_bloom,
        COALESCE(CAST(json_extract(gmj, '$.gpuMetrics.shutTaps') AS INTEGER), 0) AS gm_shut,
        COALESCE(CAST(json_extract(gmj, '$.gpuMetrics.renderW') AS INTEGER), 0) AS gm_rw,
        COALESCE(CAST(json_extract(gmj, '$.gpuMetrics.renderH') AS INTEGER), 0) AS gm_rh
      FROM filtered
      WHERE gmj IS NOT NULL
    ),
    gpu_agg AS (
      SELECT
        MAX(gm_p95) AS p95_max, MAX(gm_max) AS gm_max, MAX(gm_fbo) AS fbo_max, SUM(skips) AS skips_sum,
        json_object(
          'key', device_id || '|' || sig || '|' || print || '|' || chart,
          'deviceId', device_id,
          'sig', sig,
          'print', print,
          'chart', chart,
          'episodes', COUNT(*),
          'skips', SUM(skips),
          'frames', SUM(frames),
          'gpuMsP50Sum', SUM(CASE WHEN gm_p50 > 0 THEN gm_p50 ELSE 0 END),
          'gpuMsP50Cnt', SUM(CASE WHEN gm_p50 > 0 THEN 1 ELSE 0 END),
          'gpuMsP95', MAX(gm_p95),
          'gpuMsMax', MAX(gm_max),
          'fboPassesMax', MAX(gm_fbo),
          'drawCallsMax', MAX(gm_draws),
          'compiles', SUM(gm_comp),
          'fboAllocs', SUM(gm_alloc),
          'simResMax', MAX(gm_sim),
          'dyeResMax', MAX(gm_dye),
          'childActive', MAX(gm_child_active),
          'childResMax', MAX(gm_child_res),
          'cuspCount', MAX(gm_cusps),
          'bloomLevels', MAX(gm_bloom),
          'shutTaps', MAX(gm_shut),
          'renderWMax', MAX(gm_rw),
          'renderHMax', MAX(gm_rh),
          'gp', MAX(printf('%010.2f' || char(31) || '%016d' || char(31) || '%010d' || char(31) || '%d', gm_p95, ts, id, id)),
          'gl', MAX(printf('%016d' || char(31) || '%010d' || char(31) || '%d' || char(31) || '%d' || char(31) || '%d' || char(31) || '%d' || char(31) || '%d' || char(31) || '%s' || char(31) || '%s', ts, id, gm_sim, gm_dye, gm_child_res, gm_rw, gm_rh, kind, device_name))
        ) AS j
      FROM gpu_rows
      WHERE gm_p95 > 0 OR gm_max > 0 OR gm_fbo > 0 OR gm_draws > 0 OR gm_sim > 0 OR gm_dye > 0
      GROUP BY device_id, sig, print, chart
      ORDER BY p95_max DESC, gm_max DESC, fbo_max DESC, skips_sum DESC
      LIMIT 20
    )
    SELECT 'kpi' AS sec, 0 AS ord, json_object(
      'totalEpisodes', COUNT(*),
      'skippedEpisodes', SUM(CASE WHEN skips > 0 THEN 1 ELSE 0 END),
      'smoothEpisodes', SUM(CASE WHEN skips > 0 THEN 0 ELSE 1 END),
      'poppedEpisodes', SUM(CASE WHEN pops > 0 THEN 1 ELSE 0 END),
      'tierChangedEpisodes', SUM(CASE WHEN tier_changes > 0 THEN 1 ELSE 0 END),
      'softEpisodes', SUM(CASE WHEN eff_grade = 'soft' THEN 1 ELSE 0 END),
      'blurryEpisodes', SUM(CASE WHEN eff_grade = 'blurry' THEN 1 ELSE 0 END),
      'ghostedEpisodes', SUM(CASE WHEN ghost_max >= 0.40 THEN 1 ELSE 0 END),
      'severeGhostEpisodes', SUM(CASE WHEN ghost_max >= 0.70 THEN 1 ELSE 0 END),
      'anomalyEpisodes', SUM(CASE WHEN anomaly_count > 0 OR blank_frames > 0 THEN 1 ELSE 0 END),
      'totalSkips', COALESCE(SUM(skips), 0),
      'totalPops', COALESCE(SUM(pops), 0),
      'totalTierChanges', COALESCE(SUM(tier_changes), 0),
      'totalPopReadbacks', COALESCE(SUM(pop_readbacks), 0),
      'totalAnomalies', COALESCE(SUM(anomaly_count), 0),
      'totalBlankFrames', COALESCE(SUM(blank_frames), 0),
      'fluidEpisodes', SUM(CASE WHEN print IN ('fluid', 'jets') THEN 1 ELSE 0 END),
      'fluidWithReadbacks', SUM(CASE WHEN print IN ('fluid', 'jets') AND pop_readbacks > 0 THEN 1 ELSE 0 END),
      'maxPopScore', COALESCE(MAX(max_pop_score), 0),
      'maxGhostScore', COALESCE(MAX(ghost_max), 0),
      'maxGhostStepPx', COALESCE(MAX(ghost_step_px), 0),
      'worstPpt', MAX(CASE WHEN eff_ppt IS NOT NULL AND eff_ppt > 0 THEN eff_ppt END),
      'worstCenterBlurRatio', MIN(CASE WHEN edge_sharpness >= 0.04 AND center_blur_ratio > 0 THEN center_blur_ratio END),
      'totalFrames', COALESCE(SUM(frames), 0),
      'worstHandoverMs', COALESCE(MAX(handover_max_ms), 0),
      'worstFrameWorkMs', COALESCE(MAX(frame_work_max_ms), 0),
      'worstIntervalMs', COALESCE(MAX(interval_worst_ms), 0),
      'worstShownLateMs', COALESCE(MAX(max_shown_late_ms), 0),
      'activeDevices', COUNT(DISTINCT CASE WHEN device_id != '' THEN device_id END),
      'activeSessions', COUNT(DISTINCT CASE WHEN session_id != '' THEN session_id END),
      'minTs', MIN(ts),
      'maxTs', MAX(ts),
      'skipBreakdown', json_object(
        'cpuJs', COALESCE(SUM(sb_cpu), 0),
        'shaderCompile', COALESCE(SUM(sb_shader), 0),
        'fboAlloc', COALESCE(SUM(sb_fbo), 0),
        'gpuBackpressure', COALESCE(SUM(sb_gpu), 0),
        'inputCadence', COALESCE(SUM(sb_cadence), 0),
        'displayExternal', COALESCE(SUM(sb_display), 0)
      )
    ) AS data FROM filtered
    UNION ALL
    SELECT 'print' AS sec, ROW_NUMBER() OVER (ORDER BY ${SLOT_ORDER_SQL}) AS ord, j AS data FROM print_agg
    UNION ALL
    SELECT 'orbifold' AS sec, ROW_NUMBER() OVER (ORDER BY ${SLOT_ORDER_SQL}) AS ord, j AS data FROM orb_agg
    UNION ALL
    SELECT 'build' AS sec, ROW_NUMBER() OVER (ORDER BY last_ts DESC, episodes DESC) AS ord, j AS data FROM build_agg
    UNION ALL
    SELECT 'gpu' AS sec, ROW_NUMBER() OVER (ORDER BY p95_max DESC, gm_max DESC, fbo_max DESC, skips_sum DESC) AS ord, j AS data FROM gpu_agg
  `;

  // Query 1B (<= 5 compound terms, ZERO full-table ROW_NUMBER sorts): combo, session, device, avail_build, anom_kind
  const part2Branches = [];
  part2Branches.push(`
    SELECT 'combo' AS sec, ord, json_set(j, '$.totalCombos', total_combos) AS data
    FROM combo_ranked WHERE ord <= ?
  `);
  if (includeSessions) {
    part2Branches.push(`
      SELECT 'session' AS sec, ROW_NUMBER() OVER (ORDER BY end_ts DESC, ses_key ASC) AS ord, j AS data
      FROM ses_top
    `);
  }
  if (includeDevices && !filters.device) {
    part2Branches.push(`
      SELECT 'device' AS sec, 0 AS ord,
        json_object('deviceId', device_id, ${SLOT_METRICS_SQL}) AS data
      FROM filtered
      WHERE device_id != ''
      GROUP BY device_id
    `);
  }
  if (includeAvailableBuilds && !filters.buildId) {
    part2Branches.push(`
      SELECT 'avail_build' AS sec, ROW_NUMBER() OVER (ORDER BY MAX(ts) DESC, COUNT(*) DESC) AS ord,
        json_object(
          'buildId', TRIM(build_id),
          'episodes', COUNT(*),
          'skips', SUM(skips),
          'pops', SUM(pops),
          'lastTs', MAX(ts)
        ) AS data
      FROM filtered
      WHERE TRIM(build_id) != ''
      GROUP BY TRIM(build_id)
    `);
  }
  part2Branches.push(`
    SELECT 'anom_kind' AS sec, 0 AS ord,
      json_object('kind', json_extract(j.value, '$.kind'), 'cnt', COUNT(*)) AS data
    FROM filtered f, json_each(f.anomalies_json) j
    WHERE LENGTH(COALESCE(f.anomalies_json, '')) > 2 AND json_valid(f.anomalies_json)
      AND json_extract(j.value, '$.kind') IS NOT NULL
    GROUP BY json_extract(j.value, '$.kind')
  `);

  const corePart2Sql = `
    WITH ${buildFilteredCte(whereSql, { includeGpu: false, includeAnomJson: true })},
    combo_all AS (
      SELECT
        SUM(skips) AS skips, SUM(pops) AS pops, SUM(anomaly_count) AS total_anomalies,
        SUM(CASE WHEN ghost_max >= 0.70 THEN 1 ELSE 0 END) AS severe_ghost_episodes,
        SUM(tier_changes) AS tier_changes, MAX(ghost_max) AS max_ghost_score,
        MAX(max_delay) AS max_delay_ms, COUNT(*) AS episodes, MAX(ts) AS last_ts,
        json_object(
          'key', sig || '|' || print || '|' || chart || '|' || mode || '|' || primary_action || '|' || device_id,
          'sig', sig,
          'print', print,
          'chart', chart,
          'mode', mode,
          'primaryAction', COALESCE(NULLIF(primary_action, ''), '-'),
          'deviceId', device_id,
          ${SLOT_METRICS_SQL},
          'skipBreakdown', json_object(
            'cpuJs', SUM(sb_cpu),
            'shaderCompile', SUM(sb_shader),
            'fboAlloc', SUM(sb_fbo),
            'gpuBackpressure', SUM(sb_gpu),
            'inputCadence', SUM(sb_cadence),
            'displayExternal', SUM(sb_display)
          ),
          'gpuMsP95', MAX(gm_p95),
          'gpuMsMax', MAX(gm_max),
          'fboPassesMax', MAX(gm_fbo),
          'drawCallsMax', MAX(gm_draws),
          'sp', ${PACK_SAMPLE_SQL},
          'fk', ${PACK_FIRST_KIND_SQL}
        ) AS j
      FROM filtered
      GROUP BY sig, print, chart, mode, primary_action, device_id
    ),
    combo_ranked AS (
      SELECT j,
        ROW_NUMBER() OVER (ORDER BY ${SLOT_ORDER_SQL}) AS ord,
        COUNT(*) OVER () AS total_combos
      FROM combo_all
    )
    ${includeSessions ? `,
    ses_top AS (
      SELECT
        ses_key,
        MAX(ts) AS end_ts,
        json_object(
          'sessionId', ses_key,
          'startTs', MIN(ts),
          'endTs', MAX(ts),
          'durationMs', MAX(0, MAX(ts) - MIN(ts)),
          'episodes', COUNT(*),
          'skippedEpisodes', SUM(CASE WHEN skips > 0 THEN 1 ELSE 0 END),
          'skips', SUM(skips),
          'frames', SUM(frames),
          'maxDelayMs', MAX(max_delay),
          'fs', ${PACK_FIRST_SES_SQL}
        ) AS j
      FROM filtered
      GROUP BY ses_key
      ORDER BY end_ts DESC, ses_key ASC
      LIMIT ?
    )` : ''}
    ${part2Branches.join('\nUNION ALL\n')}
  `;
  const corePart2Params = includeSessions
    ? [...whereParams, sessionLimit, comboLimit]
    : [...whereParams, comboLimit];

  // Query 2 (5 compound terms): combo details ONLY for top comboLimit combos
  const comboDetailsSql = `
    WITH base AS MATERIALIZED (
      SELECT
        COALESCE(NULLIF(e.sig, ''), '?') AS sig,
        COALESCE(NULLIF(e.print, ''), '?') AS print,
        COALESCE(NULLIF(e.chart, ''), '?') AS chart,
        COALESCE(e.mode, '') AS mode,
        COALESCE(e.primary_action, '') AS primary_action,
        COALESCE(e.device_id, '') AS device_id,
        COALESCE(e.skips, 0) AS skips,
        COALESCE(e.pops, 0) AS pops,
        COALESCE(e.anomaly_count, 0) AS anomaly_count,
        COALESCE(e.ghost_max, 0) AS ghost_max,
        COALESCE(e.tier_changes, 0) AS tier_changes,
        ${E_MAX_DELAY} AS max_delay,
        e.ts,
        e.causes_json,
        e.top_stages_json,
        e.pop_events_json,
        e.anomalies_json,
        e.slow_notes_json
      FROM episodes e
      ${whereSql}
    ),
    top_combos AS MATERIALIZED (
      SELECT sig, print, chart, mode, primary_action, device_id,
        sig || '|' || print || '|' || chart || '|' || mode || '|' || primary_action || '|' || device_id AS ckey
      FROM base
      GROUP BY sig, print, chart, mode, primary_action, device_id
      ORDER BY
        SUM(skips) DESC,
        SUM(pops) DESC,
        SUM(anomaly_count) DESC,
        SUM(CASE WHEN ghost_max >= 0.70 THEN 1 ELSE 0 END) DESC,
        SUM(tier_changes) DESC,
        MAX(ghost_max) DESC,
        MAX(max_delay) DESC,
        COUNT(*) DESC,
        MAX(ts) DESC
      LIMIT ?
    ),
    matched AS MATERIALIZED (
      SELECT tc.ckey, b.causes_json, b.top_stages_json, b.pop_events_json, b.anomalies_json, b.slow_notes_json
      FROM base b
      JOIN top_combos tc
        ON b.sig = tc.sig AND b.print = tc.print AND b.chart = tc.chart
       AND b.mode = tc.mode AND b.primary_action = tc.primary_action AND b.device_id = tc.device_id
    ),
    stages AS (
      SELECT m.ckey, json_extract(j.value, '$.name') AS k,
        MAX(COALESCE(CAST(json_extract(j.value, '$.ms') AS REAL), 0)) AS v1,
        AVG(COALESCE(CAST(json_extract(j.value, '$.ms') AS REAL), 0)) AS v2,
        COUNT(*) AS cnt,
        ROW_NUMBER() OVER (PARTITION BY m.ckey ORDER BY MAX(COALESCE(CAST(json_extract(j.value, '$.ms') AS REAL), 0)) DESC) AS rn
      FROM matched m, json_each(m.top_stages_json) j
      WHERE LENGTH(COALESCE(m.top_stages_json, '')) > 2 AND json_valid(m.top_stages_json)
        AND json_extract(j.value, '$.name') IS NOT NULL
      GROUP BY m.ckey, k
    ),
    notes AS (
      SELECT ckey, k, ROW_NUMBER() OVER (PARTITION BY ckey ORDER BY k) AS rn
      FROM (
        SELECT DISTINCT m.ckey, CAST(j.value AS TEXT) AS k
        FROM matched m, json_each(m.slow_notes_json) j
        WHERE LENGTH(COALESCE(m.slow_notes_json, '')) > 2 AND json_valid(m.slow_notes_json)
          AND j.value IS NOT NULL AND CAST(j.value AS TEXT) != ''
      )
    )
    SELECT 'stage' AS kind, ckey, k, v1, v2, cnt FROM stages WHERE rn <= 5
    UNION ALL
    SELECT 'cause' AS kind, m.ckey, j.key AS k, SUM(COALESCE(CAST(j.value AS REAL), 0)) AS v1, 0 AS v2, 0 AS cnt
      FROM matched m, json_each(m.causes_json) j
      WHERE LENGTH(COALESCE(m.causes_json, '')) > 2 AND json_valid(m.causes_json)
      GROUP BY m.ckey, j.key
    UNION ALL
    SELECT 'pop' AS kind, m.ckey, json_extract(j.value, '$.kind') AS k, COUNT(*) AS v1, 0 AS v2, 0 AS cnt
      FROM matched m, json_each(m.pop_events_json) j
      WHERE LENGTH(COALESCE(m.pop_events_json, '')) > 2 AND json_valid(m.pop_events_json)
        AND json_extract(j.value, '$.kind') IS NOT NULL
      GROUP BY m.ckey, k
    UNION ALL
    SELECT 'anom' AS kind, m.ckey, json_extract(j.value, '$.kind') AS k, COUNT(*) AS v1, 0 AS v2, 0 AS cnt
      FROM matched m, json_each(m.anomalies_json) j
      WHERE LENGTH(COALESCE(m.anomalies_json, '')) > 2 AND json_valid(m.anomalies_json)
        AND json_extract(j.value, '$.kind') IS NOT NULL
      GROUP BY m.ckey, k
    UNION ALL
    SELECT 'note' AS kind, ckey, k, 0 AS v1, 0 AS v2, 0 AS cnt FROM notes WHERE rn <= 6
  `;

  // Query 3: byAction (lean direct projection, 2 compound terms inside act_pairs)
  const byActionSql = `
    WITH base AS MATERIALIZED (
      SELECT
        e.id, e.ts, e.playing,
        COALESCE(e.primary_action, '') AS primary_action,
        e.actions_json,
        COALESCE(e.frames, 0) AS frames,
        COALESCE(e.skips, 0) AS skips,
        COALESCE(e.pops, 0) AS pops,
        COALESCE(e.tier_changes, 0) AS tier_changes,
        COALESCE(e.pop_readbacks, 0) AS pop_readbacks,
        COALESCE(e.max_pop_score, 0) AS max_pop_score,
        COALESCE(e.ghost_max, 0) AS ghost_max,
        COALESCE(e.ghost_step_px, 0) AS ghost_step_px,
        COALESCE(e.edge_sharpness, 0) AS edge_sharpness,
        COALESCE(e.center_blur_ratio, 1) AS center_blur_ratio,
        COALESCE(e.anomaly_count, 0) AS anomaly_count,
        COALESCE(e.blank_frames, 0) AS blank_frames,
        COALESCE(e.fps, 0) AS fps,
        COALESCE(e.handover_max_ms, 0) AS handover_max_ms,
        COALESCE(e.frame_work_max_ms, 0) AS frame_work_max_ms,
        COALESCE(e.interval_worst_ms, 0) AS interval_worst_ms,
        COALESCE(e.max_shown_late_ms, 0) AS max_shown_late_ms,
        ${E_MAX_DELAY} AS max_delay,
        ${E_WORST_GRADE} AS eff_grade,
        ${E_WORST_PPT} AS eff_ppt
      FROM episodes e
      ${whereSql}
    ),
    act_rows AS (
      SELECT DISTINCT b.id, CAST(j.value AS TEXT) AS act
      FROM base b, json_each(b.actions_json) j
      WHERE LENGTH(COALESCE(b.actions_json, '')) > 2 AND json_valid(b.actions_json)
        AND j.value IS NOT NULL AND CAST(j.value AS TEXT) != ''
      UNION ALL
      SELECT b.id, COALESCE(NULLIF(b.primary_action, ''), CASE WHEN b.playing THEN 'play' ELSE 'idle' END) AS act
      FROM base b
      WHERE LENGTH(COALESCE(b.actions_json, '')) <= 2 OR NOT json_valid(b.actions_json)
    ),
    agg AS (
      SELECT ar.act,
        SUM(b.skips) AS skips, SUM(b.pops) AS pops, SUM(b.anomaly_count) AS total_anomalies,
        SUM(CASE WHEN b.ghost_max >= 0.70 THEN 1 ELSE 0 END) AS severe_ghost_episodes,
        SUM(b.tier_changes) AS tier_changes, MAX(b.ghost_max) AS max_ghost_score,
        MAX(b.max_delay) AS max_delay_ms, COUNT(*) AS episodes, MAX(b.ts) AS last_ts,
        json_object(
          'action', ar.act,
          'episodes', COUNT(*),
          'skippedEpisodes', SUM(CASE WHEN b.skips > 0 THEN 1 ELSE 0 END),
          'smoothEpisodes', SUM(CASE WHEN b.skips > 0 THEN 0 ELSE 1 END),
          'poppedEpisodes', SUM(CASE WHEN b.pops > 0 THEN 1 ELSE 0 END),
          'tierChangedEpisodes', SUM(CASE WHEN b.tier_changes > 0 THEN 1 ELSE 0 END),
          'softEpisodes', SUM(CASE WHEN b.eff_grade = 'soft' THEN 1 ELSE 0 END),
          'blurryEpisodes', SUM(CASE WHEN b.eff_grade = 'blurry' THEN 1 ELSE 0 END),
          'ghostedEpisodes', SUM(CASE WHEN b.ghost_max >= 0.40 THEN 1 ELSE 0 END),
          'severeGhostEpisodes', SUM(CASE WHEN b.ghost_max >= 0.70 THEN 1 ELSE 0 END),
          'anomalyEpisodes', SUM(CASE WHEN b.anomaly_count > 0 OR b.blank_frames > 0 THEN 1 ELSE 0 END),
          'skips', SUM(b.skips),
          'pops', SUM(b.pops),
          'tierChanges', SUM(b.tier_changes),
          'popReadbacks', SUM(b.pop_readbacks),
          'totalAnomalies', SUM(b.anomaly_count),
          'totalBlankFrames', SUM(b.blank_frames),
          'frames', SUM(b.frames),
          'fpsSum', SUM(CASE WHEN b.fps > 0 THEN b.fps ELSE 0 END),
          'fpsCount', SUM(CASE WHEN b.fps > 0 THEN 1 ELSE 0 END),
          'maxHandoverMs', MAX(b.handover_max_ms),
          'maxWorkMs', MAX(b.frame_work_max_ms),
          'maxIntervalMs', MAX(b.interval_worst_ms),
          'maxShownLateMs', MAX(b.max_shown_late_ms),
          'maxDelayMs', MAX(b.max_delay),
          'maxPopScore', MAX(b.max_pop_score),
          'maxGhostScore', MAX(b.ghost_max),
          'maxGhostStepPx', MAX(b.ghost_step_px),
          'worstPpt', MAX(CASE WHEN b.eff_ppt IS NOT NULL AND b.eff_ppt > 0 THEN b.eff_ppt END),
          'worstCenterBlurRatio', MIN(CASE WHEN b.edge_sharpness >= 0.04 AND b.center_blur_ratio > 0 THEN b.center_blur_ratio END),
          'lastTs', MAX(b.ts)
        ) AS data
      FROM act_rows ar
      JOIN base b ON b.id = ar.id
      GROUP BY ar.act
    )
    SELECT data FROM agg ORDER BY ${SLOT_ORDER_SQL}
  `;

  // Optional Query 5: devices window stats when filters.device is active
  const noDeviceSql = `
    WITH ${buildFilteredCte(filters.noDeviceWhereSql || '', { includeGpu: false })}
    SELECT json_object('deviceId', device_id, ${SLOT_METRICS_SQL}) AS data
    FROM filtered
    WHERE device_id != ''
    GROUP BY device_id
  `;

  // Optional Query 6: availableBuilds when filters.buildId is active
  const noBuildSql = `
    SELECT
      TRIM(build_id) AS buildId,
      COUNT(*) AS episodes,
      SUM(COALESCE(skips, 0)) AS skips,
      SUM(COALESCE(pops, 0)) AS pops,
      MAX(ts) AS lastTs
    FROM episodes
    ${andWhere(filters.noBuildWhereSql || '', "TRIM(COALESCE(build_id, '')) != ''")}
    GROUP BY TRIM(build_id)
    ORDER BY lastTs DESC, episodes DESC
  `;

  const canPreRunTimeline = includeTimeline && (
    (filters.bucketFrom !== null && filters.bucketTo !== null && filters.bucketTo > filters.bucketFrom) ||
    filters.windowStartTs !== null
  );
  const preTimelineParams = canPreRunTimeline
    ? computeTimelineParams({
        window: filters.window,
        windowStartTs: filters.windowStartTs,
        windowEndTs: filters.windowEndTs,
        bucketFrom: filters.bucketFrom,
        bucketTo: filters.bucketTo,
        minTs: null,
        maxTs: null,
        totalEpisodes: 1,
      })
    : null;

  const [
    devRowsRes,
    part1Res,
    part2Res,
    comboDetRes,
    byActionRes,
    noDevRes,
    noBuildRes,
    preTimelineRes,
  ] = await Promise.all([
    options.deviceRows
      ? Promise.resolve({ results: options.deviceRows })
      : db.prepare('SELECT * FROM devices ORDER BY last_seen DESC').all(),
    db.prepare(corePart1Sql).bind(...whereParams).all(),
    db.prepare(corePart2Sql).bind(...corePart2Params).all(),
    db.prepare(comboDetailsSql).bind(...whereParams, comboLimit).all(),
    db.prepare(byActionSql).bind(...whereParams).all(),
    includeDevices && filters.device
      ? db.prepare(noDeviceSql).bind(...(filters.noDeviceWhereParams || [])).all()
      : Promise.resolve({ results: [] }),
    includeAvailableBuilds && filters.buildId
      ? db.prepare(noBuildSql).bind(...(filters.noBuildWhereParams || [])).all()
      : Promise.resolve({ results: [] }),
    preTimelineParams
      ? runTimelineSql(db, whereSql, whereParams, preTimelineParams)
      : Promise.resolve(null),
  ]);

  const deviceRows = devRowsRes?.results || [];
  const deviceMap = new Map();
  for (const d of deviceRows) deviceMap.set(d.device_id, d);

  let rawKpi = null;
  const rawPrints = [];
  const rawOrbifolds = [];
  const rawBuilds = [];
  const rawGpus = [];

  for (const r of part1Res?.results || []) {
    const obj = safeJsonParse(r.data, null);
    if (!obj) continue;
    if (r.sec === 'kpi') rawKpi = obj;
    else if (r.sec === 'print') rawPrints.push({ ord: Number(r.ord || 0), obj });
    else if (r.sec === 'orbifold') rawOrbifolds.push({ ord: Number(r.ord || 0), obj });
    else if (r.sec === 'build') rawBuilds.push({ ord: Number(r.ord || 0), obj });
    else if (r.sec === 'gpu') rawGpus.push({ ord: Number(r.ord || 0), obj });
  }
  rawPrints.sort((a, b) => a.ord - b.ord);
  rawOrbifolds.sort((a, b) => a.ord - b.ord);
  rawBuilds.sort((a, b) => a.ord - b.ord);
  rawGpus.sort((a, b) => a.ord - b.ord);

  const rawCombos = [];
  const rawSessions = [];
  const devWindowMap = new Map();
  const availBuilds = [];
  const anomalyKinds = {};
  let totalCombos = 0;

  for (const r of part2Res?.results || []) {
    const obj = safeJsonParse(r.data, null);
    if (!obj) continue;
    if (r.sec === 'combo') {
      if (obj.totalCombos > totalCombos) totalCombos = Number(obj.totalCombos);
      rawCombos.push({ ord: Number(r.ord || 0), obj });
    } else if (r.sec === 'session') {
      rawSessions.push({ ord: Number(r.ord || 0), obj });
    } else if (r.sec === 'device') {
      if (obj.deviceId) devWindowMap.set(obj.deviceId, obj);
    } else if (r.sec === 'avail_build') {
      availBuilds.push({ ord: Number(r.ord || 0), obj });
    } else if (r.sec === 'anom_kind') {
      if (obj.kind) anomalyKinds[obj.kind] = Number(obj.cnt || 0);
    }
  }
  rawCombos.sort((a, b) => a.ord - b.ord);
  rawSessions.sort((a, b) => a.ord - b.ord);
  availBuilds.sort((a, b) => a.ord - b.ord);

  // Fetch recent steps ONLY for the top sessions (uses idx_episodes_session_ts for real sessions!)
  const rk = rawKpi || {};
  const totalEpisodes = Number(rk.totalEpisodes || 0);
  const needsFallbackTimeline = includeTimeline && (
    !preTimelineParams ||
    (filters.windowStartTs !== null && filters.bucketFrom === null && rk.maxTs !== null && rk.maxTs !== undefined && Number(rk.maxTs) >= filters.windowEndTs)
  );

  const fetchSessionSteps = async () => {
    if (!includeSessions || rawSessions.length === 0) return [];
    const realIds = [];
    let hasAnon = false;
    let anonMinTs = Infinity;
    let anonMaxTs = -Infinity;
    for (const { obj } of rawSessions) {
      if (obj.sessionId && !obj.sessionId.startsWith('anon_')) {
        realIds.push(obj.sessionId);
      } else {
        hasAnon = true;
        if (Number(obj.startTs) < anonMinTs) anonMinTs = Number(obj.startTs);
        if (Number(obj.endTs) > anonMaxTs) anonMaxTs = Number(obj.endTs);
      }
    }
    const hasAnonWindow = hasAnon && Number.isFinite(anonMinTs);
    if (realIds.length === 0 && !hasAnonWindow) return [];

    const runStepQuery = async (clause, params) => {
      const stepWhere = andWhere(whereSql, clause);
      const sql = `
        WITH ranked AS (
          SELECT
            ${E_SES_KEY} AS ses_key,
            e.id, e.ts,
            COALESCE(e.sig, '') AS sig,
            COALESCE(e.print, '') AS print,
            COALESCE(e.chart, '') AS chart,
            COALESCE(e.primary_action, '') AS primary_action,
            COALESCE(e.skips, 0) AS skips,
            COALESCE(e.pops, 0) AS pops,
            COALESCE(e.tier_changes, 0) AS tier_changes,
            ${E_WORST_GRADE} AS fid_worst_grade,
            COALESCE(e.frames, 0) AS frames,
            ${E_MAX_DELAY} AS max_delay_ms,
            COALESCE(e.reason, '') AS reason,
            ROW_NUMBER() OVER (PARTITION BY ${E_SES_KEY} ORDER BY e.ts DESC, e.id DESC) AS rn
          FROM episodes e
          ${stepWhere}
        )
        SELECT ses_key, id, ts, sig, print, chart, primary_action, skips, pops, tier_changes,
               fid_worst_grade, frames, max_delay_ms, reason
        FROM ranked
        WHERE rn <= ?
        ORDER BY ses_key ASC, ts ASC, id ASC
      `;
      const res = await db.prepare(sql).bind(...whereParams, ...params, sessionStepsLimit).all();
      return res?.results || [];
    };

    const maxIdsPerBatch = Math.max(1, Math.min(D1_IN_CHUNK_SIZE, 90 - whereParams.length - 1));
    const uniqueRealIds = realIds.length > 1 ? [...new Set(realIds)] : realIds;
    const tasks = [];

    if (uniqueRealIds.length > 0 && hasAnonWindow && uniqueRealIds.length <= maxIdsPerBatch - 2) {
      tasks.push(runStepQuery(
        `session_id IN (${uniqueRealIds.map(() => '?').join(', ')}) OR (COALESCE(session_id, '') = '' AND ts >= ? AND ts <= ?)`,
        [...uniqueRealIds, anonMinTs, anonMaxTs]
      ));
    } else {
      for (const batch of chunkValues(uniqueRealIds, maxIdsPerBatch)) {
        tasks.push(runStepQuery(`session_id IN (${batch.map(() => '?').join(', ')})`, batch));
      }
      if (hasAnonWindow) {
        tasks.push(runStepQuery(`(COALESCE(session_id, '') = '' AND ts >= ? AND ts <= ?)`, [anonMinTs, anonMaxTs]));
      }
    }

    const parts = await Promise.all(tasks);
    if (parts.length <= 1) return parts[0] || [];
    const merged = [];
    for (const part of parts) merged.push(...part);
    merged.sort((a, b) => {
      const ka = String(a.ses_key || '');
      const kb = String(b.ses_key || '');
      if (ka !== kb) return ka < kb ? -1 : 1;
      return (Number(a.ts) - Number(b.ts)) || (Number(a.id) - Number(b.id));
    });
    return merged;
  };

  const [sessionStepRows, fallbackTimeline] = await Promise.all([
    fetchSessionSteps(),
    needsFallbackTimeline
      ? (() => {
          const tlParams = computeTimelineParams({
            window: filters.window,
            windowStartTs: filters.windowStartTs,
            windowEndTs: filters.windowEndTs,
            bucketFrom: filters.bucketFrom,
            bucketTo: filters.bucketTo,
            minTs: rk.minTs,
            maxTs: rk.maxTs,
            totalEpisodes,
          });
          return tlParams ? runTimelineSql(db, whereSql, whereParams, tlParams) : Promise.resolve([]);
        })()
      : Promise.resolve(null),
  ]);

  if (includeDevices && filters.device) {
    for (const r of noDevRes?.results || []) {
      const obj = safeJsonParse(r.data, null);
      if (obj && obj.deviceId) devWindowMap.set(obj.deviceId, obj);
    }
  }

  const availableBuilds = includeAvailableBuilds
    ? (filters.buildId
        ? (noBuildRes?.results || []).map((r) => ({
            buildId: String(r.buildId || ''),
            episodes: Number(r.episodes || 0),
            skips: Number(r.skips || 0),
            pops: Number(r.pops || 0),
            lastTs: Number(r.lastTs || 0),
          }))
        : availBuilds.map(({ obj }) => ({
            buildId: String(obj.buildId || ''),
            episodes: Number(obj.episodes || 0),
            skips: Number(obj.skips || 0),
            pops: Number(obj.pops || 0),
            lastTs: Number(obj.lastTs || 0),
          })))
    : [];

  const comboDetailsMap = new Map();
  const ensureComboDet = (ckey) => {
    let d = comboDetailsMap.get(ckey);
    if (!d) {
      d = { topStages: [], causes: {}, popCauses: {}, anomalyKinds: {}, slowNotes: [] };
      comboDetailsMap.set(ckey, d);
    }
    return d;
  };
  for (const r of comboDetRes?.results || []) {
    if (!r.ckey || !r.k) continue;
    const d = ensureComboDet(r.ckey);
    if (r.kind === 'stage') {
      d.topStages.push({
        name: String(r.k),
        maxMs: round2(r.v1 || 0),
        avgMs: round2(r.v2 || 0),
        count: Number(r.cnt || 0),
      });
    } else if (r.kind === 'cause') {
      const v = Number(r.v1 || 0);
      if (v > 0) d.causes[r.k] = v;
    } else if (r.kind === 'pop') {
      d.popCauses[r.k] = Number(r.v1 || 0);
    } else if (r.kind === 'anom') {
      d.anomalyKinds[r.k] = Number(r.v1 || 0);
    } else if (r.kind === 'note') {
      d.slowNotes.push(String(r.k));
    }
  }
  for (const d of comboDetailsMap.values()) {
    d.topStages.sort((a, b) => b.maxMs - a.maxMs);
  }

  const skippedEpisodes = Number(rk.skippedEpisodes || 0);
  const totalSkips = Number(rk.totalSkips || 0);
  const totalPops = Number(rk.totalPops || 0);
  const totalFrames = Number(rk.totalFrames || 0);
  const worstHandoverMs = round2(rk.worstHandoverMs || 0);
  const worstFrameWorkMs = round2(rk.worstFrameWorkMs || 0);
  const worstIntervalMs = round2(rk.worstIntervalMs || 0);
  const worstShownLateMs = round2(rk.worstShownLateMs || 0);
  const worstDelayMs = round2(Math.max(worstHandoverMs, worstFrameWorkMs, worstIntervalMs, worstShownLateMs));
  const sb = rk.skipBreakdown || emptySkipBreakdown();
  const skipBreakdown = {
    cpuJs: Number(sb.cpuJs || 0),
    shaderCompile: Number(sb.shaderCompile || 0),
    fboAlloc: Number(sb.fboAlloc || 0),
    gpuBackpressure: Number(sb.gpuBackpressure || 0),
    inputCadence: Number(sb.inputCadence || 0),
    displayExternal: Number(sb.displayExternal || 0),
  };

  const timeline = includeTimeline ? (needsFallbackTimeline ? (fallbackTimeline || []) : (preTimelineRes || [])) : [];

  const byCombo = rawCombos.map(({ obj }) => {
    const det = comboDetailsMap.get(obj.key) || {
      topStages: [], causes: {}, popCauses: {}, anomalyKinds: {}, slowNotes: [],
    };
    const { kind, deviceName } = unpackFirstKind(obj.fk);
    const { sampleEpisodeId, sampleHost, sampleApp, sampleStartHash } = unpackSample(obj.sp);
    const { deviceLabel, deviceClass } = resolveDeviceInfo(obj.deviceId, deviceName, deviceMap);
    const csb = obj.skipBreakdown || emptySkipBreakdown();
    return {
      key: obj.key,
      sig: obj.sig,
      kind,
      print: obj.print,
      chart: obj.chart,
      mode: obj.mode || '',
      primaryAction: obj.primaryAction || '-',
      deviceId: obj.deviceId || '',
      deviceLabel,
      deviceClass,
      ...formatSlotBase(obj),
      topStages: det.topStages,
      causes: det.causes,
      skipBreakdown: {
        cpuJs: Number(csb.cpuJs || 0),
        shaderCompile: Number(csb.shaderCompile || 0),
        fboAlloc: Number(csb.fboAlloc || 0),
        gpuBackpressure: Number(csb.gpuBackpressure || 0),
        inputCadence: Number(csb.inputCadence || 0),
        displayExternal: Number(csb.displayExternal || 0),
      },
      gpuMsP95: round2(obj.gpuMsP95 || 0),
      gpuMsMax: round2(obj.gpuMsMax || 0),
      fboPassesMax: Math.round(Number(obj.fboPassesMax || 0)),
      drawCallsMax: Math.round(Number(obj.drawCallsMax || 0)),
      popCauses: det.popCauses,
      anomalyKinds: det.anomalyKinds,
      slowNotes: det.slowNotes,
      sampleEpisodeId,
      sampleStartHash,
      sampleHost,
      sampleApp,
      reproUrls: buildReproUrls({
        id: sampleEpisodeId,
        startUrlHash: sampleStartHash,
        app: sampleApp,
      }),
    };
  });

  const byPrint = rawPrints.map(({ obj }) => {
    const { sampleEpisodeId, sampleHost, sampleApp, sampleStartHash } = unpackSample(obj.sp);
    return {
      print: obj.print,
      ...formatSlotBase(obj),
      sampleEpisodeId,
      sampleStartHash,
      sampleHost,
      sampleApp,
    };
  });

  const byOrbifold = rawOrbifolds.map(({ obj }) => {
    const { kind } = unpackFirstKind(obj.fk);
    const { sampleEpisodeId, sampleHost, sampleApp, sampleStartHash } = unpackSample(obj.sp);
    return {
      sig: obj.sig,
      kind,
      ...formatSlotBase(obj),
      sampleEpisodeId,
      sampleStartHash,
      sampleHost,
      sampleApp,
    };
  });

  const byAction = [];
  for (const r of byActionRes?.results || []) {
    const obj = safeJsonParse(r.data, null);
    if (!obj) continue;
    byAction.push({ action: obj.action, ...formatSlotBase(obj) });
  }

  const gpuHotspots = rawGpus.map(({ obj }) => {
    const gpParts = typeof obj.gp === 'string' ? obj.gp.split(SEP) : [];
    const glParts = typeof obj.gl === 'string' ? obj.gl.split(SEP) : [];
    const sampleId = Number(gpParts[3] || 0) || null;
    const latestSim = Number(glParts[2] || 0);
    const latestDye = Number(glParts[3] || 0);
    const latestChildRes = Number(glParts[4] || 0);
    const latestRw = Number(glParts[5] || 0);
    const latestRh = Number(glParts[6] || 0);
    const kind = glParts[7] || '';
    const deviceName = glParts.slice(8).join(SEP) || '';
    const { deviceLabel, deviceClass } = resolveDeviceInfo(obj.deviceId, deviceName, deviceMap);
    const p50Cnt = Number(obj.gpuMsP50Cnt || 0);
    return {
      deviceId: obj.deviceId || '',
      deviceLabel,
      deviceClass,
      sig: obj.sig || '?',
      kind,
      print: obj.print || '?',
      chart: obj.chart || '?',
      episodes: Number(obj.episodes || 0),
      skips: Number(obj.skips || 0),
      frames: Number(obj.frames || 0),
      gpuMsP50: p50Cnt > 0 ? round2(Number(obj.gpuMsP50Sum || 0) / p50Cnt) : 0,
      gpuMsP95: round2(obj.gpuMsP95 || 0),
      gpuMsMax: round2(obj.gpuMsMax || 0),
      fboPassesMax: Math.round(Number(obj.fboPassesMax || 0)),
      drawCallsMax: Math.round(Number(obj.drawCallsMax || 0)),
      compiles: Number(obj.compiles || 0),
      fboAllocs: Number(obj.fboAllocs || 0),
      simRes: latestSim || Math.round(Number(obj.simResMax || 0)),
      dyeRes: latestDye || Math.round(Number(obj.dyeResMax || 0)),
      childActive: !!obj.childActive,
      childRes: latestChildRes || Math.round(Number(obj.childResMax || 0)),
      cuspCount: Math.round(Number(obj.cuspCount || 0)),
      bloomLevels: Math.round(Number(obj.bloomLevels || 0)),
      shutTaps: Math.round(Number(obj.shutTaps || 0)),
      renderW: latestRw || Math.round(Number(obj.renderWMax || 0)),
      renderH: latestRh || Math.round(Number(obj.renderHMax || 0)),
      sampleEpisodeId: sampleId,
    };
  });

  const byBuildId = rawBuilds.map(({ obj }) => {
    const frames = Number(obj.frames || 0);
    const skips = Number(obj.skips || 0);
    const pops = Number(obj.pops || 0);
    const bsb = obj.skipBreakdown || emptySkipBreakdown();
    return {
      buildId: obj.buildId,
      episodes: Number(obj.episodes || 0),
      skippedEpisodes: Number(obj.skippedEpisodes || 0),
      smoothEpisodes: Number(obj.smoothEpisodes || 0),
      poppedEpisodes: Number(obj.poppedEpisodes || 0),
      anomalyEpisodes: Number(obj.anomalyEpisodes || 0),
      skips,
      pops,
      frames,
      totalAnomalies: Number(obj.totalAnomalies || 0),
      skipRatePer1kFrames: frames > 0 ? round2((skips * 1000) / frames) : 0,
      popRatePer1kFrames: frames > 0 ? round2((pops * 1000) / frames) : 0,
      maxDelayMs: round2(obj.maxDelayMs || 0),
      maxHandoverMs: round2(obj.maxHandoverMs || 0),
      maxWorkMs: round2(obj.maxWorkMs || 0),
      gpuMsP95Max: round2(obj.gpuMsP95Max || 0),
      fboPassesMax: Math.round(Number(obj.fboPassesMax || 0)),
      activeDevices: Number(obj.activeDevices || 0),
      skipBreakdown: {
        cpuJs: Number(bsb.cpuJs || 0),
        shaderCompile: Number(bsb.shaderCompile || 0),
        fboAlloc: Number(bsb.fboAlloc || 0),
        gpuBackpressure: Number(bsb.gpuBackpressure || 0),
        inputCadence: Number(bsb.inputCadence || 0),
        displayExternal: Number(bsb.displayExternal || 0),
      },
      firstTs: Number(obj.firstTs || 0),
      lastTs: Number(obj.lastTs || 0),
    };
  });

  const emptyDeviceSlot = {
    episodes: 0, skippedEpisodes: 0, smoothEpisodes: 0, poppedEpisodes: 0,
    tierChangedEpisodes: 0, softEpisodes: 0, blurryEpisodes: 0, ghostedEpisodes: 0,
    severeGhostEpisodes: 0, anomalyEpisodes: 0, skips: 0, pops: 0, tierChanges: 0,
    popReadbacks: 0, totalAnomalies: 0, totalBlankFrames: 0, frames: 0,
    skipRatePer1kFrames: 0, popRatePer1kFrames: 0, avgFps: 0,
    maxHandoverMs: 0, maxWorkMs: 0, maxIntervalMs: 0, maxShownLateMs: 0, maxDelayMs: 0,
    maxPopScore: 0, maxGhostScore: 0, maxGhostStepPx: 0,
    worstPpt: null, worstCenterBlurRatio: null, lastTs: 0,
  };
  const devices = includeDevices
    ? deviceRows.map((d) => {
        const winStats = devWindowMap.get(d.device_id);
        const finalized = winStats ? formatSlotBase(winStats) : emptyDeviceSlot;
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
      }).sort((a, b) => b.skips - a.skips || b.lastSeen - a.lastSeen)
    : [];

  const stepsBySession = new Map();
  for (const r of sessionStepRows) {
    let arr = stepsBySession.get(r.ses_key);
    if (!arr) {
      arr = [];
      stepsBySession.set(r.ses_key, arr);
    }
    arr.push({
      episodeId: Number(r.id),
      ts: Number(r.ts),
      sig: r.sig || '',
      print: r.print || '',
      chart: r.chart || '',
      primaryAction: r.primary_action || '',
      skips: Number(r.skips || 0),
      pops: Number(r.pops || 0),
      tierChanges: Number(r.tier_changes || 0),
      fidWorstGrade: r.fid_worst_grade || '',
      frames: Number(r.frames || 0),
      maxDelayMs: round2(r.max_delay_ms || 0),
      reason: r.reason || '',
    });
  }

  const sessions = includeSessions
    ? rawSessions.map(({ obj }) => {
        const { host, app, deviceId, deviceName } = unpackFirstSes(obj.fs);
        const { deviceLabel, deviceClass } = resolveDeviceInfo(deviceId, deviceName, deviceMap);
        return {
          sessionId: obj.sessionId,
          deviceId,
          deviceLabel,
          deviceClass,
          host,
          app,
          startTs: Number(obj.startTs || 0),
          endTs: Number(obj.endTs || 0),
          durationMs: Number(obj.durationMs || 0),
          episodes: Number(obj.episodes || 0),
          skippedEpisodes: Number(obj.skippedEpisodes || 0),
          skips: Number(obj.skips || 0),
          frames: Number(obj.frames || 0),
          maxDelayMs: round2(obj.maxDelayMs || 0),
          steps: stepsBySession.get(obj.sessionId) || [],
        };
      })
    : [];

  return {
    window: filters.window,
    windowStartTs: filters.windowStartTs,
    windowEndTs: filters.windowEndTs,
    kpis: {
      totalEpisodes,
      skippedEpisodes,
      smoothEpisodes: Number(rk.smoothEpisodes || 0),
      poppedEpisodes: Number(rk.poppedEpisodes || 0),
      tierChangedEpisodes: Number(rk.tierChangedEpisodes || 0),
      softEpisodes: Number(rk.softEpisodes || 0),
      blurryEpisodes: Number(rk.blurryEpisodes || 0),
      ghostedEpisodes: Number(rk.ghostedEpisodes || 0),
      severeGhostEpisodes: Number(rk.severeGhostEpisodes || 0),
      anomalyEpisodes: Number(rk.anomalyEpisodes || 0),
      totalSkips,
      totalPops,
      totalTierChanges: Number(rk.totalTierChanges || 0),
      totalPopReadbacks: Number(rk.totalPopReadbacks || 0),
      totalAnomalies: Number(rk.totalAnomalies || 0),
      totalBlankFrames: Number(rk.totalBlankFrames || 0),
      fluidEpisodes: Number(rk.fluidEpisodes || 0),
      fluidWithReadbacks: Number(rk.fluidWithReadbacks || 0),
      maxPopScore: round2(rk.maxPopScore || 0),
      maxGhostScore: round3(rk.maxGhostScore || 0),
      maxGhostStepPx: round2(rk.maxGhostStepPx || 0),
      worstPpt: rk.worstPpt !== null && rk.worstPpt !== undefined ? round2(rk.worstPpt) : null,
      worstCenterBlurRatio: rk.worstCenterBlurRatio !== null && rk.worstCenterBlurRatio !== undefined
        ? round3(rk.worstCenterBlurRatio)
        : null,
      anomalyKinds,
      skipBreakdown,
      totalFrames,
      skipRatePer1kFrames: totalFrames > 0 ? round2((totalSkips * 1000) / totalFrames) : 0,
      popRatePer1kFrames: totalFrames > 0 ? round2((totalPops * 1000) / totalFrames) : 0,
      skippedPct: totalEpisodes > 0 ? round1((skippedEpisodes * 100) / totalEpisodes) : 0,
      worstHandoverMs,
      worstFrameWorkMs,
      worstIntervalMs,
      worstShownLateMs,
      worstDelayMs,
      activeDevices: Number(rk.activeDevices || 0),
      activeSessions: Number(rk.activeSessions || 0),
    },
    skipBreakdown,
    gpuHotspots,
    byBuildId,
    availableBuilds,
    timeline,
    totalCombos,
    byCombo,
    byAction,
    byPrint,
    byOrbifold,
    devices,
    sessions,
  };
}

// ---------- Swipes & Swipe Corpus SQL Pushdown ----------

function interpolateQuantile(cnt, q, lo, hi, digits) {
  if (!cnt || lo === null || lo === undefined) return 0;
  const pos = q * (cnt - 1);
  const frac = pos - Math.floor(pos);
  const loNum = Number(lo);
  const hiNum = hi !== null && hi !== undefined ? Number(hi) : loNum;
  const val = loNum + (hiNum - loNum) * frac;
  const mul = 10 ** digits;
  return Math.round(val * mul) / mul;
}

function makeEmptyQuantile() {
  return { count: 0, p25: 0, p50: 0, p75: 0, p90: 0, max: 0 };
}

const SWIPE_QUANT_DIGITS = {
  dtMs: 0,
  dist: 3,
  vMean: 3,
  vRelease: 3,
  vPeakPx: 1,
  stepMaxPx: 1,
  coastMs: 0,
  handedMaxMs: 2,
  firstFrameMs: 1,
};

function quantileExprSql(q, alias) {
  const loPos = `CAST(${q} * (cnt - 1) AS INTEGER) + 1`;
  const hiPos = `CAST(${q} * (cnt - 1) AS INTEGER) + 1 + CASE WHEN ${q} * (cnt - 1) > CAST(${q} * (cnt - 1) AS INTEGER) THEN 1 ELSE 0 END`;
  return `
    MAX(CASE WHEN rn = ${loPos} THEN v END) AS ${alias}_lo,
    MAX(CASE WHEN rn = ${hiPos} THEN v END) AS ${alias}_hi
  `;
}

export async function querySwipesFromDb(db, filters, options = {}) {
  const includePage = options.includePage !== false;
  const includeRecent = options.includeRecent !== false;
  const includeArchetypes = !!options.includeArchetypes;
  const recentLimit = clampInt(options.recentLimit ?? Math.min(filters.limit || 50, 100), 1, 200, 50);
  const maxTemplates = clampInt(options.maxTemplates ?? 12, 1, 32, 12);
  const maxCombos = clampInt(options.maxCombos ?? 15, 1, 25, 15);
  const comboFetchLimit = Math.max(15, maxCombos);

  const whereSql = filters.whereSql || '';
  const whereParams = filters.whereParams || [];
  const sortSql = filters.sortSql || 'ts DESC, id DESC';

  // S1 (4 compound terms <= 5): totals, byDir, byPtr, byTarget
  const aggSql = `
    WITH s AS MATERIALIZED (
      SELECT
        COALESCE(flick, 0) AS flick,
        COALESCE(NULLIF(ptr, ''), 'touch') AS ptr,
        COALESCE(NULLIF(target, ''), 'pattern') AS target,
        CASE WHEN dir IN ('vert', 'horiz', 'diag') THEN dir ELSE 'diag' END AS dir,
        COALESCE(surrogate, 0) AS surrogate,
        COALESCE(skips, 0) AS skips,
        COALESCE(pops, 0) AS pops
      FROM swipes
      ${whereSql}
    )
    SELECT 'totals' AS sec, '' AS k, json_object(
      'total', COUNT(*),
      'flicks', SUM(CASE WHEN flick != 0 THEN 1 ELSE 0 END),
      'drags', SUM(CASE WHEN flick = 0 THEN 1 ELSE 0 END),
      'touchSwipes', SUM(CASE WHEN ptr = 'touch' THEN 1 ELSE 0 END),
      'mouseSwipes', SUM(CASE WHEN ptr = 'mouse' THEN 1 ELSE 0 END),
      'surrogateSwipes', SUM(CASE WHEN surrogate != 0 THEN 1 ELSE 0 END),
      'skippedSwipes', SUM(CASE WHEN skips > 0 THEN 1 ELSE 0 END),
      'poppedSwipes', SUM(CASE WHEN pops > 0 THEN 1 ELSE 0 END),
      'totalSkips', COALESCE(SUM(skips), 0),
      'totalPops', COALESCE(SUM(pops), 0)
    ) AS data FROM s
    UNION ALL
    SELECT 'dir' AS sec, dir AS k, json_object(
      'count', COUNT(*),
      'flicks', SUM(CASE WHEN flick != 0 THEN 1 ELSE 0 END),
      'skips', COALESCE(SUM(skips), 0)
    ) AS data FROM s GROUP BY dir
    UNION ALL
    SELECT 'ptr' AS sec, ptr AS k, json_object(
      'count', COUNT(*),
      'flicks', SUM(CASE WHEN flick != 0 THEN 1 ELSE 0 END),
      'skips', COALESCE(SUM(skips), 0)
    ) AS data FROM s GROUP BY ptr
    UNION ALL
    SELECT 'target' AS sec, target AS k, json_object(
      'count', COUNT(*),
      'flicks', SUM(CASE WHEN flick != 0 THEN 1 ELSE 0 END),
      'skips', COALESCE(SUM(skips), 0)
    ) AS data FROM s GROUP BY target
  `;

  // S2 (1 compound term, json_each unpivot): all 9 metrics quantiles with exact lo/hi interpolation bounds
  const quantSql = `
    WITH s AS MATERIALIZED (
      SELECT dt_ms, dist, v_mean, v_release, v_peak_px, step_max_px, coast_ms, handed_max_ms, first_frame_ms
      FROM swipes
      ${whereSql}
    ),
    q_raw AS (
      SELECT
        m.value AS m,
        CASE m.value
          WHEN 'dtMs' THEN CASE WHEN s.dt_ms > 0 THEN s.dt_ms END
          WHEN 'dist' THEN CASE WHEN s.dist > 0 THEN s.dist END
          WHEN 'vMean' THEN CASE WHEN s.v_mean > 0 THEN s.v_mean END
          WHEN 'vRelease' THEN CASE WHEN s.v_release > 0 THEN s.v_release END
          WHEN 'vPeakPx' THEN CASE WHEN s.v_peak_px > 0 THEN s.v_peak_px END
          WHEN 'stepMaxPx' THEN CASE WHEN s.step_max_px > 0 THEN s.step_max_px END
          WHEN 'coastMs' THEN CASE WHEN s.coast_ms > 0 THEN s.coast_ms END
          WHEN 'handedMaxMs' THEN CASE WHEN s.handed_max_ms > 0 THEN s.handed_max_ms END
          WHEN 'firstFrameMs' THEN s.first_frame_ms
        END AS v
      FROM s, json_each('["dtMs","dist","vMean","vRelease","vPeakPx","stepMaxPx","coastMs","handedMaxMs","firstFrameMs"]') m
    ),
    q_ranked AS (
      SELECT m, v, ROW_NUMBER() OVER (PARTITION BY m ORDER BY v) AS rn, COUNT(*) OVER (PARTITION BY m) AS cnt
      FROM q_raw
      WHERE v IS NOT NULL
    )
    SELECT
      m,
      MAX(cnt) AS cnt,
      ${quantileExprSql(0.25, 'p25')},
      ${quantileExprSql(0.50, 'p50')},
      ${quantileExprSql(0.75, 'p75')},
      ${quantileExprSql(0.90, 'p90')},
      MAX(v) AS mx
    FROM q_ranked
    GROUP BY m
  `;

  // S3 (2 compound terms): top combos + exact medians (dtMs, dist, vMean)
  const combosSql = `
    WITH s AS MATERIALIZED (
      SELECT
        id, ts,
        COALESCE(sig, '') AS sig,
        COALESCE(kind, '') AS kind,
        COALESCE(print, '') AS print,
        COALESCE(chart, '') AS chart,
        COALESCE(mode, '') AS mode,
        CASE WHEN dir IN ('vert', 'horiz', 'diag') THEN dir ELSE 'diag' END AS dir,
        COALESCE(flick, 0) AS flick,
        COALESCE(surrogate, 0) AS surrogate,
        COALESCE(skips, 0) AS skips,
        COALESCE(pops, 0) AS pops,
        COALESCE(ghost_max, 0) AS ghost_max,
        COALESCE(handed_max_ms, 0) AS handed_max_ms,
        COALESCE(dt_ms, 0) AS dt_ms,
        COALESCE(dist, 0) AS dist,
        COALESCE(v_mean, 0) AS v_mean,
        COALESCE(v_peak_px, 0) AS v_peak_px,
        COALESCE(sig, '') || '|' || COALESCE(kind, '') || '|' || COALESCE(print, '') || '|' || COALESCE(chart, '') AS ckey
      FROM swipes
      ${whereSql}
    ),
    top_c AS MATERIALIZED (
      SELECT
        ckey, sig, kind, print, chart,
        COUNT(*) AS swipes,
        SUM(CASE WHEN flick != 0 THEN 1 ELSE 0 END) AS flicks,
        SUM(CASE WHEN surrogate != 0 THEN 1 ELSE 0 END) AS surrogate_swipes,
        SUM(skips) AS skips,
        SUM(pops) AS pops,
        MAX(ghost_max) AS ghost_max,
        MAX(handed_max_ms) AS handed_max_ms,
        SUM(CASE WHEN dir = 'vert' THEN 1 ELSE 0 END) AS vert_cnt,
        SUM(CASE WHEN dir = 'horiz' THEN 1 ELSE 0 END) AS horiz_cnt,
        SUM(CASE WHEN dir = 'diag' THEN 1 ELSE 0 END) AS diag_cnt,
        MAX(printf('%016d' || char(31) || '%010d' || char(31) || '%d' || char(31) || '%s', ts, id, id, mode)) AS sample_pack
      FROM s
      GROUP BY ckey, sig, kind, print, chart
      ORDER BY (SUM(skips) + SUM(pops)) DESC, COUNT(*) DESC
      LIMIT ?
    ),
    c_med_raw AS (
      SELECT
        s.ckey,
        m.value AS m,
        CASE m.value
          WHEN 'dt' THEN CASE WHEN s.dt_ms > 0 THEN s.dt_ms END
          WHEN 'dist' THEN CASE WHEN s.dist > 0 THEN s.dist END
          WHEN 'v' THEN CASE WHEN s.v_mean > 0 THEN s.v_mean END
        END AS v
      FROM s
      JOIN top_c tc ON tc.ckey = s.ckey,
      json_each('["dt","dist","v"]') m
    ),
    c_med_ranked AS (
      SELECT ckey, m, v,
        ROW_NUMBER() OVER (PARTITION BY ckey, m ORDER BY v) AS rn,
        COUNT(*) OVER (PARTITION BY ckey, m) AS cnt
      FROM c_med_raw
      WHERE v IS NOT NULL
    )
    SELECT 'combo' AS sec, tc.ckey, '' AS m, json_object(
      'sig', tc.sig,
      'kind', tc.kind,
      'print', tc.print,
      'chart', tc.chart,
      'swipes', tc.swipes,
      'flicks', tc.flicks,
      'surrogateSwipes', tc.surrogate_swipes,
      'skips', tc.skips,
      'pops', tc.pops,
      'ghostMax', tc.ghost_max,
      'handedMaxMs', tc.handed_max_ms,
      'vertCnt', tc.vert_cnt,
      'horizCnt', tc.horiz_cnt,
      'diagCnt', tc.diag_cnt,
      'sp', tc.sample_pack
    ) AS data
    FROM top_c tc
    UNION ALL
    SELECT 'med' AS sec, ckey, m, json_object(
      'cnt', MAX(cnt),
      'lo', MAX(CASE WHEN rn = CAST(0.50 * (cnt - 1) AS INTEGER) + 1 THEN v END),
      'hi', MAX(CASE WHEN rn = CAST(0.50 * (cnt - 1) AS INTEGER) + 1 + CASE WHEN 0.50 * (cnt - 1) > CAST(0.50 * (cnt - 1) AS INTEGER) THEN 1 ELSE 0 END THEN v END)
    ) AS data
    FROM c_med_ranked
    GROUP BY ckey, m
  `;

  // S4 (optional): archetypes for /api/swipes/corpus
  const archetypesSql = `
    WITH s AS MATERIALIZED (
      SELECT
        id, ts,
        COALESCE(NULLIF(ptr, ''), 'touch') AS ptr,
        CASE WHEN dir IN ('vert', 'horiz', 'diag') THEN dir ELSE 'diag' END AS dir,
        CASE WHEN COALESCE(flick, 0) != 0 THEN 1 ELSE 0 END AS flick,
        COALESCE(x0, 0) AS x0,
        COALESCE(y0, 0) AS y0,
        COALESCE(x1, 0) AS x1,
        COALESCE(y1, 0) AS y1,
        COALESCE(dt_ms, 0) AS dt_ms,
        COALESCE(dist, 0) AS dist,
        COALESCE(v_mean, 0) AS v_mean,
        COALESCE(v_release, 0) AS v_release,
        COALESCE(v_peak_px, 0) AS v_peak_px,
        COALESCE(NULLIF(ptr, ''), 'touch') || '|' || (CASE WHEN dir IN ('vert', 'horiz', 'diag') THEN dir ELSE 'diag' END) || '|' || (CASE WHEN COALESCE(flick, 0) != 0 THEN 1 ELSE 0 END) AS akey
      FROM swipes
      ${whereSql}
    ),
    a_counts AS MATERIALIZED (
      SELECT akey, ptr, dir, flick, COUNT(*) AS cnt
      FROM s
      GROUP BY akey, ptr, dir, flick
      ORDER BY cnt DESC
      LIMIT ?
    ),
    a_med_raw AS (
      SELECT
        s.akey,
        m.value AS m,
        CASE m.value
          WHEN 'dt' THEN s.dt_ms
          WHEN 'dist' THEN s.dist
          WHEN 'vMean' THEN s.v_mean
          WHEN 'vRelease' THEN s.v_release
          WHEN 'vPeakPx' THEN s.v_peak_px
        END AS v
      FROM s
      JOIN a_counts ac ON ac.akey = s.akey,
      json_each('["dt","dist","vMean","vRelease","vPeakPx"]') m
    ),
    a_med_ranked AS (
      SELECT akey, m, v,
        ROW_NUMBER() OVER (PARTITION BY akey, m ORDER BY v) AS rn,
        COUNT(*) OVER (PARTITION BY akey, m) AS cnt
      FROM a_med_raw
    ),
    a_meds AS MATERIALIZED (
      SELECT akey,
        MAX(CASE WHEN m = 'dt' AND rn = CAST(0.50 * (cnt - 1) AS INTEGER) + 1 THEN v END) AS dt_lo,
        MAX(CASE WHEN m = 'dt' AND rn = CAST(0.50 * (cnt - 1) AS INTEGER) + 1 + CASE WHEN 0.50 * (cnt - 1) > CAST(0.50 * (cnt - 1) AS INTEGER) THEN 1 ELSE 0 END THEN v END) AS dt_hi,
        MAX(CASE WHEN m = 'dist' AND rn = CAST(0.50 * (cnt - 1) AS INTEGER) + 1 THEN v END) AS dist_lo,
        MAX(CASE WHEN m = 'dist' AND rn = CAST(0.50 * (cnt - 1) AS INTEGER) + 1 + CASE WHEN 0.50 * (cnt - 1) > CAST(0.50 * (cnt - 1) AS INTEGER) THEN 1 ELSE 0 END THEN v END) AS dist_hi,
        MAX(CASE WHEN m = 'vMean' AND rn = CAST(0.50 * (cnt - 1) AS INTEGER) + 1 THEN v END) AS vm_lo,
        MAX(CASE WHEN m = 'vMean' AND rn = CAST(0.50 * (cnt - 1) AS INTEGER) + 1 + CASE WHEN 0.50 * (cnt - 1) > CAST(0.50 * (cnt - 1) AS INTEGER) THEN 1 ELSE 0 END THEN v END) AS vm_hi,
        MAX(CASE WHEN m = 'vRelease' AND rn = CAST(0.50 * (cnt - 1) AS INTEGER) + 1 THEN v END) AS vr_lo,
        MAX(CASE WHEN m = 'vRelease' AND rn = CAST(0.50 * (cnt - 1) AS INTEGER) + 1 + CASE WHEN 0.50 * (cnt - 1) > CAST(0.50 * (cnt - 1) AS INTEGER) THEN 1 ELSE 0 END THEN v END) AS vr_hi,
        MAX(CASE WHEN m = 'vPeakPx' AND rn = CAST(0.50 * (cnt - 1) AS INTEGER) + 1 THEN v END) AS vp_lo,
        MAX(CASE WHEN m = 'vPeakPx' AND rn = CAST(0.50 * (cnt - 1) AS INTEGER) + 1 + CASE WHEN 0.50 * (cnt - 1) > CAST(0.50 * (cnt - 1) AS INTEGER) THEN 1 ELSE 0 END THEN v END) AS vp_hi
      FROM a_med_ranked
      GROUP BY akey
    ),
    a_rep AS (
      SELECT
        s.akey,
        MIN(printf('%014.4f' || char(31) || '%016d' || char(31) || '%010d' || char(31) || '%.4f' || char(31) || '%.4f' || char(31) || '%.4f' || char(31) || '%.4f' || char(31) || '%.2f' || char(31) || '%.4f',
          ABS(s.dist - ((am.dist_lo + am.dist_hi) * 0.5)) * 10.0 + ABS(s.dt_ms - ((am.dt_lo + am.dt_hi) * 0.5)) / 100.0,
          9999999999999999 - s.ts, 9999999999 - s.id,
          s.x0, s.y0, s.x1, s.y1, s.dt_ms, s.dist)) AS rep_pack
      FROM s
      JOIN a_meds am ON am.akey = s.akey
      GROUP BY s.akey
    )
    SELECT
      ac.ptr, ac.dir, ac.flick, ac.cnt,
      am.dt_lo, am.dt_hi, am.dist_lo, am.dist_hi, am.vm_lo, am.vm_hi, am.vr_lo, am.vr_hi, am.vp_lo, am.vp_hi,
      ar.rep_pack
    FROM a_counts ac
    JOIN a_meds am ON am.akey = ac.akey
    JOIN a_rep ar ON ar.akey = ac.akey
    ORDER BY ac.cnt DESC
  `;

  const canReusePageAsRecent = includePage && includeRecent &&
    (filters.sort || 'ts') === 'ts' && Number(filters.offset || 0) === 0 && Number(filters.limit || 50) >= recentLimit;

  const [devRowsRes, aggRes, quantRes, combosRes, archRes, pageRes, recentRes] = await Promise.all([
    options.deviceRows
      ? Promise.resolve({ results: options.deviceRows })
      : db.prepare('SELECT * FROM devices ORDER BY last_seen DESC').all(),
    db.prepare(aggSql).bind(...whereParams).all(),
    db.prepare(quantSql).bind(...whereParams).all(),
    db.prepare(combosSql).bind(...whereParams, comboFetchLimit).all(),
    includeArchetypes
      ? db.prepare(archetypesSql).bind(...whereParams, maxTemplates).all()
      : Promise.resolve({ results: [] }),
    includePage
      ? db.prepare(`SELECT * FROM swipes ${whereSql} ORDER BY ${sortSql} LIMIT ? OFFSET ?`)
          .bind(...whereParams, filters.limit, filters.offset)
          .all()
      : Promise.resolve({ results: [] }),
    includeRecent && !canReusePageAsRecent
      ? db.prepare(`SELECT * FROM swipes ${whereSql} ORDER BY ts DESC, id DESC LIMIT ?`)
          .bind(...whereParams, recentLimit)
          .all()
      : Promise.resolve({ results: [] }),
  ]);

  const deviceRows = devRowsRes?.results || [];
  const deviceMap = new Map();
  for (const d of deviceRows) deviceMap.set(d.device_id, d);

  let totals = {
    total: 0, flicks: 0, drags: 0, touchSwipes: 0, mouseSwipes: 0,
    surrogateSwipes: 0, skippedSwipes: 0, poppedSwipes: 0, totalSkips: 0, totalPops: 0,
  };
  const byDir = {
    vert: { count: 0, flicks: 0, skips: 0, pct: 0 },
    horiz: { count: 0, flicks: 0, skips: 0, pct: 0 },
    diag: { count: 0, flicks: 0, skips: 0, pct: 0 },
  };
  const byPtr = {};
  const byTarget = {};

  for (const r of aggRes?.results || []) {
    const obj = safeJsonParse(r.data, null);
    if (!obj) continue;
    if (r.sec === 'totals') {
      totals = {
        total: Number(obj.total || 0),
        flicks: Number(obj.flicks || 0),
        drags: Number(obj.drags || 0),
        touchSwipes: Number(obj.touchSwipes || 0),
        mouseSwipes: Number(obj.mouseSwipes || 0),
        surrogateSwipes: Number(obj.surrogateSwipes || 0),
        skippedSwipes: Number(obj.skippedSwipes || 0),
        poppedSwipes: Number(obj.poppedSwipes || 0),
        totalSkips: Number(obj.totalSkips || 0),
        totalPops: Number(obj.totalPops || 0),
      };
    } else if (r.sec === 'dir' && byDir[r.k]) {
      byDir[r.k].count = Number(obj.count || 0);
      byDir[r.k].flicks = Number(obj.flicks || 0);
      byDir[r.k].skips = Number(obj.skips || 0);
    } else if (r.sec === 'ptr' && r.k) {
      byPtr[r.k] = {
        count: Number(obj.count || 0),
        flicks: Number(obj.flicks || 0),
        skips: Number(obj.skips || 0),
      };
    } else if (r.sec === 'target' && r.k) {
      byTarget[r.k] = {
        count: Number(obj.count || 0),
        flicks: Number(obj.flicks || 0),
        skips: Number(obj.skips || 0),
      };
    }
  }

  for (const dk of ['vert', 'horiz', 'diag']) {
    byDir[dk].pct = totals.total > 0 ? round1((byDir[dk].count * 100) / totals.total) : 0;
  }

  const quantiles = {
    dtMs: makeEmptyQuantile(),
    dist: makeEmptyQuantile(),
    vMean: makeEmptyQuantile(),
    vRelease: makeEmptyQuantile(),
    vPeakPx: makeEmptyQuantile(),
    stepMaxPx: makeEmptyQuantile(),
    coastMs: makeEmptyQuantile(),
    handedMaxMs: makeEmptyQuantile(),
    firstFrameMs: makeEmptyQuantile(),
  };
  for (const r of quantRes?.results || []) {
    const digits = SWIPE_QUANT_DIGITS[r.m];
    if (digits === undefined) continue;
    const cnt = Number(r.cnt || 0);
    if (!cnt) continue;
    const mul = 10 ** digits;
    quantiles[r.m] = {
      count: cnt,
      p25: interpolateQuantile(cnt, 0.25, r.p25_lo, r.p25_hi, digits),
      p50: interpolateQuantile(cnt, 0.50, r.p50_lo, r.p50_hi, digits),
      p75: interpolateQuantile(cnt, 0.75, r.p75_lo, r.p75_hi, digits),
      p90: interpolateQuantile(cnt, 0.90, r.p90_lo, r.p90_hi, digits),
      max: Math.round(Number(r.mx || 0) * mul) / mul,
    };
  }

  const rawComboRows = [];
  const comboMedMap = new Map();
  const sampleIds = [];
  for (const r of combosRes?.results || []) {
    const obj = safeJsonParse(r.data, null);
    if (!obj) continue;
    if (r.sec === 'combo') {
      const spParts = typeof obj.sp === 'string' ? obj.sp.split(SEP) : [];
      const sampleSwipeId = Number(spParts[2] || 0);
      const mode = spParts.slice(3).join(SEP) || '';
      rawComboRows.push({ ckey: r.ckey, obj: { ...obj, sampleSwipeId, mode } });
      if (sampleSwipeId) sampleIds.push(sampleSwipeId);
    } else if (r.sec === 'med') {
      let cm = comboMedMap.get(r.ckey);
      if (!cm) {
        cm = {};
        comboMedMap.set(r.ckey, cm);
      }
      cm[r.m] = obj;
    }
  }

  const swipes = (pageRes?.results || []).map((r) => rowToSwipe(r, deviceMap));
  const recent = canReusePageAsRecent
    ? swipes.slice(0, recentLimit)
    : (recentRes?.results || []).map((r) => rowToSwipe(r, deviceMap));

  const hydratedById = new Map();
  for (const sw of swipes) hydratedById.set(sw.id, sw);
  for (const sw of recent) hydratedById.set(sw.id, sw);

  const missingSampleIds = [...new Set(sampleIds)].filter((id) => !hydratedById.has(id));
  if (missingSampleIds.length > 0) {
    const sampRows = await queryInChunks(missingSampleIds, (ph, batch) =>
      db.prepare(`SELECT * FROM swipes WHERE id IN (${ph})`).bind(...batch).all()
    );
    for (const r of sampRows) {
      const sw = rowToSwipe(r, deviceMap);
      hydratedById.set(sw.id, sw);
    }
  }

  const byCombo = rawComboRows.map(({ ckey, obj }) => {
    const cm = comboMedMap.get(ckey) || {};
    const dtMed = cm.dt ? interpolateQuantile(Number(cm.dt.cnt || 0), 0.5, cm.dt.lo, cm.dt.hi, 0) : 0;
    const distMed = cm.dist ? interpolateQuantile(Number(cm.dist.cnt || 0), 0.5, cm.dist.lo, cm.dist.hi, 3) : 0;
    const vMed = cm.v ? interpolateQuantile(Number(cm.v.cnt || 0), 0.5, cm.v.lo, cm.v.hi, 3) : 0;
    const dirs = [
      ['vert', Number(obj.vertCnt || 0)],
      ['horiz', Number(obj.horizCnt || 0)],
      ['diag', Number(obj.diagCnt || 0)],
    ].sort((a, b) => b[1] - a[1]);
    return {
      sig: obj.sig || '',
      kind: obj.kind || '',
      print: obj.print || '',
      chart: obj.chart || '',
      mode: obj.mode || '',
      swipes: Number(obj.swipes || 0),
      flicks: Number(obj.flicks || 0),
      surrogateSwipes: Number(obj.surrogateSwipes || 0),
      skips: Number(obj.skips || 0),
      pops: Number(obj.pops || 0),
      vMeanP50: vMed,
      distP50: distMed,
      dtP50: dtMed,
      dominantDir: dirs[0]?.[0] || 'diag',
      ghostMax: round3(obj.ghostMax || 0),
      handedMaxMs: round2(obj.handedMaxMs || 0),
      sampleSwipe: hydratedById.get(Number(obj.sampleSwipeId)) || null,
    };
  }).sort((a, b) => (b.skips + b.pops) - (a.skips + a.pops) || b.swipes - a.swipes);

  const report = {
    totalSwipes: totals.total,
    flicks: totals.flicks,
    drags: totals.drags,
    touchSwipes: totals.touchSwipes,
    mouseSwipes: totals.mouseSwipes,
    surrogateSwipes: totals.surrogateSwipes,
    skippedSwipes: totals.skippedSwipes,
    poppedSwipes: totals.poppedSwipes,
    totalSkips: totals.totalSkips,
    totalPops: totals.totalPops,
    quantiles,
    byDir,
    byPtr,
    byTarget,
    byCombo: byCombo.slice(0, 15),
    recent,
  };

  let corpus = null;
  if (includeArchetypes) {
    const archetypes = (archRes?.results || []).map((r) => {
      const cnt = Number(r.cnt || 0);
      const dtP50 = interpolateQuantile(cnt, 0.5, r.dt_lo, r.dt_hi, 0);
      const distP50 = interpolateQuantile(cnt, 0.5, r.dist_lo, r.dist_hi, 3);
      const rp = typeof r.rep_pack === 'string' ? r.rep_pack.split(SEP) : [];
      return {
        ptr: r.ptr || 'touch',
        dir: r.dir || 'diag',
        flick: !!r.flick,
        count: cnt,
        share: totals.total > 0 ? round3(cnt / totals.total) : 0,
        x0: round3(rp[3] || 0),
        y0: round3(rp[4] || 0),
        x1: round3(rp[5] || 0),
        y1: round3(rp[6] || 0),
        dtMs: dtP50 || Math.round(Number(rp[7] || 0)),
        dist: distP50 || round3(rp[8] || 0),
        vMean: interpolateQuantile(cnt, 0.5, r.vm_lo, r.vm_hi, 3),
        vRelease: interpolateQuantile(cnt, 0.5, r.vr_lo, r.vr_hi, 3),
        vPeakPx: interpolateQuantile(cnt, 0.5, r.vp_lo, r.vp_hi, 1),
      };
    });

    const combos = byCombo.slice(0, maxCombos).map((c) => {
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

    corpus = {
      summary: {
        totalSwipes: totals.total,
        flickCount: totals.flicks,
        flickPct: totals.total > 0 ? round1((totals.flicks * 100) / totals.total) : 0,
        surrogateSwipes: totals.surrogateSwipes,
        quantiles,
      },
      archetypes,
      combos,
    };
  }

  return {
    total: totals.total,
    report,
    swipes,
    corpus,
  };
}

// ---------- Legacy /reports byView SQL Pushdown ----------

export async function queryLegacyByViewFromDb(db, filters) {
  const epWhereSql = andWhere(filters.whereSql || '', 'skips > 0');
  const whereParams = filters.whereParams || [];

  const mainSql = `
    WITH ep AS (
      SELECT sig, print, chart, device_id, skips, handover_max_ms, ts
      FROM episodes
      ${epWhereSql}
    )
    SELECT
      COALESCE(NULLIF(ep.sig, ''), '?') AS sig,
      COALESCE(NULLIF(ep.print, ''), '?') AS print,
      COALESCE(NULLIF(ep.chart, ''), '?') AS chart,
      COALESCE(NULLIF(d.device_class, ''), 'unknown') AS deviceClass,
      SUM(COALESCE(ep.skips, 0)) AS skips,
      COUNT(*) AS episodes,
      MAX(COALESCE(ep.handover_max_ms, 0)) AS maxHandoverMs,
      MAX(ep.ts) AS lastTs
    FROM ep
    LEFT JOIN devices d ON d.device_id = ep.device_id
    GROUP BY sig, print, chart, deviceClass
    ORDER BY skips DESC, episodes DESC
    LIMIT 200
  `;
  const detailSql = `
    WITH ep AS (
      SELECT sig, print, chart, device_id, actions_json, causes_json
      FROM episodes
      ${epWhereSql}
    ),
    base AS MATERIALIZED (
      SELECT
        COALESCE(NULLIF(ep.sig, ''), '?') || '|' || COALESCE(NULLIF(ep.print, ''), '?') || '|' ||
        COALESCE(NULLIF(ep.chart, ''), '?') || '|' || COALESCE(NULLIF(d.device_class, ''), 'unknown') AS vkey,
        ep.actions_json,
        ep.causes_json
      FROM ep
      LEFT JOIN devices d ON d.device_id = ep.device_id
    )
    SELECT 'act' AS kind, b.vkey, CAST(j.value AS TEXT) AS k, COUNT(*) AS val
    FROM base b, json_each(b.actions_json) j
    WHERE LENGTH(COALESCE(b.actions_json, '')) > 2 AND json_valid(b.actions_json)
      AND j.value IS NOT NULL AND CAST(j.value AS TEXT) != ''
    GROUP BY b.vkey, k
    UNION ALL
    SELECT 'cause' AS kind, b.vkey, j.key AS k, SUM(COALESCE(CAST(j.value AS REAL), 0)) AS val
    FROM base b, json_each(b.causes_json) j
    WHERE LENGTH(COALESCE(b.causes_json, '')) > 2 AND json_valid(b.causes_json)
    GROUP BY b.vkey, j.key
  `;

  const [mainRes, detRes] = await Promise.all([
    db.prepare(mainSql).bind(...whereParams).all(),
    db.prepare(detailSql).bind(...whereParams).all(),
  ]);

  const actMap = new Map();
  const causeMap = new Map();
  for (const r of detRes?.results || []) {
    if (!r.vkey || !r.k) continue;
    const target = r.kind === 'act' ? actMap : causeMap;
    let obj = target.get(r.vkey);
    if (!obj) {
      obj = {};
      target.set(r.vkey, obj);
    }
    obj[r.k] = Number(r.val || 0);
  }

  let totalSkips = 0;
  const byView = (mainRes?.results || []).map((r) => {
    const skips = Number(r.skips || 0);
    totalSkips += skips;
    const key = `${r.sig}|${r.print}|${r.chart}|${r.deviceClass}`;
    return {
      key,
      sig: r.sig,
      print: r.print,
      chart: r.chart,
      deviceClass: r.deviceClass,
      skips,
      episodes: Number(r.episodes || 0),
      maxHandoverMs: round2(r.maxHandoverMs || 0),
      actions: actMap.get(key) || {},
      causes: causeMap.get(key) || {},
      lastTs: Number(r.lastTs || 0),
    };
  });
  return { totalSkips, byView };
}

// ---------- Agent Report Top-Episode Selection SQL Pushdown ----------

export async function queryAgentTopEpisodesFromDb(db, filters, { topN = 10, recentN = 10, markdownOnly = false } = {}) {
  const whereSql = filters.whereSql || '';
  const whereParams = filters.whereParams || [];

  if (markdownOnly) {
    const recentSql = `
      SELECT * FROM episodes
      ${andWhere(whereSql, 'skips > 0')}
      ORDER BY ts DESC, id DESC
      LIMIT ?
    `;
    const res = await db.prepare(recentSql).bind(...whereParams, Math.min(recentN, 10)).all();
    return {
      worstRows: [],
      recentSkippedRows: res?.results || [],
      worstPoppedRows: [],
      worstGhostRows: [],
      recentAnomalyRows: [],
      recentIssueRows: [],
    };
  }

  const idsPart1Sql = `
    WITH base AS MATERIALIZED (
      SELECT id, ts, skips, pops, max_pop_score,
        ${E_MAX_DELAY} AS max_delay
      FROM episodes e
      ${whereSql}
    )
    SELECT 'worst' AS bucket, id, ord FROM (
      SELECT id, ROW_NUMBER() OVER (ORDER BY skips DESC, max_delay DESC, ts DESC, id DESC) AS ord
      FROM base WHERE skips > 0
      ORDER BY skips DESC, max_delay DESC, ts DESC, id DESC LIMIT ?
    )
    UNION ALL
    SELECT 'recentSkipped' AS bucket, id, ord FROM (
      SELECT id, ROW_NUMBER() OVER (ORDER BY ts DESC, id DESC) AS ord
      FROM base WHERE skips > 0
      ORDER BY ts DESC, id DESC LIMIT ?
    )
    UNION ALL
    SELECT 'worstPopped' AS bucket, id, ord FROM (
      SELECT id, ROW_NUMBER() OVER (ORDER BY pops DESC, max_pop_score DESC, ts DESC, id DESC) AS ord
      FROM base WHERE COALESCE(pops, 0) > 0
      ORDER BY pops DESC, max_pop_score DESC, ts DESC, id DESC LIMIT ?
    )
  `;

  const idsPart2Sql = `
    WITH base AS MATERIALIZED (
      SELECT id, ts, skips, pops, tier_changes, fid_worst_grade, ghost_max, ghost_step_px, anomaly_count, blank_frames
      FROM episodes e
      ${whereSql}
    )
    SELECT 'worstGhost' AS bucket, id, ord FROM (
      SELECT id, ROW_NUMBER() OVER (ORDER BY ghost_max DESC, ghost_step_px DESC, ts DESC, id DESC) AS ord
      FROM base WHERE COALESCE(ghost_max, 0) >= 0.40
      ORDER BY ghost_max DESC, ghost_step_px DESC, ts DESC, id DESC LIMIT ?
    )
    UNION ALL
    SELECT 'recentAnomaly' AS bucket, id, ord FROM (
      SELECT id, ROW_NUMBER() OVER (ORDER BY ts DESC, id DESC) AS ord
      FROM base WHERE COALESCE(anomaly_count, 0) > 0 OR COALESCE(blank_frames, 0) > 0
      ORDER BY ts DESC, id DESC LIMIT ?
    )
    UNION ALL
    SELECT 'recentIssue' AS bucket, id, ord FROM (
      SELECT id, ROW_NUMBER() OVER (ORDER BY ts DESC, id DESC) AS ord
      FROM base WHERE skips > 0 OR COALESCE(pops, 0) > 0 OR COALESCE(tier_changes, 0) > 0
        OR fid_worst_grade IN ('soft', 'blurry')
        OR COALESCE(ghost_max, 0) >= 0.40 OR COALESCE(anomaly_count, 0) > 0 OR COALESCE(blank_frames, 0) > 0
      ORDER BY ts DESC, id DESC LIMIT ?
    )
  `;

  const [p1, p2] = await Promise.all([
    db.prepare(idsPart1Sql).bind(...whereParams, topN, recentN, topN).all(),
    db.prepare(idsPart2Sql).bind(...whereParams, topN, recentN, recentN).all(),
  ]);

  const buckets = {
    worst: [],
    recentSkipped: [],
    worstPopped: [],
    worstGhost: [],
    recentAnomaly: [],
    recentIssue: [],
  };
  const allIds = new Set();
  for (const r of [...(p1?.results || []), ...(p2?.results || [])]) {
    const id = Number(r.id);
    if (!id || !buckets[r.bucket]) continue;
    buckets[r.bucket].push({ id, ord: Number(r.ord || 0) });
    allIds.add(id);
  }

  const rowsById = new Map();
  if (allIds.size > 0) {
    const idArr = [...allIds];
    const fullRows = await queryInChunks(idArr, (ph, batch) =>
      db.prepare(`SELECT * FROM episodes WHERE id IN (${ph})`).bind(...batch).all()
    );
    for (const row of fullRows) {
      rowsById.set(Number(row.id), row);
    }
  }

  const resolveList = (list) =>
    list
      .sort((a, b) => a.ord - b.ord)
      .map((item) => rowsById.get(item.id))
      .filter(Boolean);

  return {
    worstRows: resolveList(buckets.worst),
    recentSkippedRows: resolveList(buckets.recentSkipped),
    worstPoppedRows: resolveList(buckets.worstPopped),
    worstGhostRows: resolveList(buckets.worstGhost),
    recentAnomalyRows: resolveList(buckets.recentAnomaly),
    recentIssueRows: resolveList(buckets.recentIssue),
  };
}
