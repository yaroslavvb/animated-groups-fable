-- D1 migration 003b: idempotent backfill of historical drag/swipe traces from episodes.trace_json.
INSERT INTO swipes (
  episode_id, ts, device_id, sig, kind, print, chart, mode,
  op, target, t_rel_ms, dt_ms, coast_ms,
  x0, y0, x1, y1, dist, path_len, straightness, angle_deg, dir,
  flick, ptr, fingers, v_mean, v_release, v_peak_px, step_max_px,
  frames, skips, pops, tier_changes, ghost_max, first_frame_ms, handed_max_ms,
  surrogate, backfilled
)
WITH drag_steps AS (
  SELECT
    e.id AS episode_id,
    e.ts AS ep_ts,
    COALESCE(NULLIF(e.episode_start_ts, 0), MAX(0, e.ts - COALESCE(e.duration_ms, 0))) AS ep_start_ts,
    COALESCE(e.device_id, '') AS device_id,
    COALESCE(e.sig, '') AS sig,
    COALESCE(e.kind, '') AS kind,
    COALESCE(e.print, '') AS print,
    COALESCE(e.chart, '') AS chart,
    COALESCE(e.mode, '') AS mode,
    COALESCE(e.frames, 0) AS ep_frames,
    COALESCE(e.skips, 0) AS ep_skips,
    COALESCE(e.pops, 0) AS ep_pops,
    COALESCE(e.tier_changes, 0) AS ep_tier_changes,
    COALESCE(e.ghost_max, 0) AS ep_ghost_max,
    COALESCE(e.handover_max_ms, 0) AS ep_handed_max_ms,
    COALESCE(CAST(json_extract(j.value, '$.op') AS TEXT), 'drag') AS op,
    CASE
      WHEN json_extract(j.value, '$.op') = 'surface-drag' THEN 'surface'
      ELSE 'pattern'
    END AS target,
    CAST(COALESCE(json_extract(j.value, '$.t'), 0) AS INTEGER) AS t_rel_ms,
    CAST(COALESCE(json_extract(j.value, '$.dt'), 0) AS INTEGER) AS dt_ms,
    COALESCE(CAST(json_extract(j.value, '$.x0') AS REAL), 0.0) AS x0,
    COALESCE(CAST(json_extract(j.value, '$.y0') AS REAL), 0.0) AS y0,
    COALESCE(CAST(json_extract(j.value, '$.x1') AS REAL), CAST(json_extract(j.value, '$.x0') AS REAL), 0.0) AS x1,
    COALESCE(CAST(json_extract(j.value, '$.y1') AS REAL), CAST(json_extract(j.value, '$.y0') AS REAL), 0.0) AS y1,
    CASE WHEN json_extract(j.value, '$.flick') IN (1, 'true', true) THEN 1 ELSE 0 END AS flick,
    COALESCE(CAST(json_extract(j.value, '$.ptr') AS TEXT), 'touch') AS ptr,
    COUNT(*) OVER (PARTITION BY e.id) AS drag_cnt
  FROM episodes e
  JOIN json_each(e.trace_json) j
  WHERE json_valid(e.trace_json) = 1
    AND json_extract(j.value, '$.op') IN ('drag', 'paint', 'surface-drag')
    AND NOT EXISTS (SELECT 1 FROM swipes s WHERE s.episode_id = e.id)
)
SELECT
  episode_id,
  CASE
    WHEN ep_start_ts + MAX(0, t_rel_ms) > ep_ts THEN ep_ts
    ELSE ep_start_ts + MAX(0, t_rel_ms)
  END,
  device_id,
  sig,
  kind,
  print,
  chart,
  mode,
  op,
  target,
  MAX(0, t_rel_ms),
  MAX(0, dt_ms),
  0,
  ROUND(x0, 3),
  ROUND(y0, 3),
  ROUND(x1, 3),
  ROUND(y1, 3),
  ROUND(SQRT((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0)), 3),
  ROUND(SQRT((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0)), 3),
  1.0,
  ROUND(
    CASE
      WHEN DEGREES(ATAN2(y1 - y0, x1 - x0)) < 0 THEN DEGREES(ATAN2(y1 - y0, x1 - x0)) + 360.0
      ELSE DEGREES(ATAN2(y1 - y0, x1 - x0))
    END,
    0
  ),
  CASE
    WHEN ABS(y1 - y0) >= 2.0 * ABS(x1 - x0) THEN 'vert'
    WHEN ABS(x1 - x0) >= 2.0 * ABS(y1 - y0) THEN 'horiz'
    ELSE 'diag'
  END,
  flick,
  ptr,
  1,
  CASE
    WHEN dt_ms > 0 THEN ROUND(SQRT((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0)) / (dt_ms / 1000.0), 3)
    ELSE 0
  END,
  0,
  0,
  0,
  CASE WHEN drag_cnt = 1 THEN ep_frames ELSE 0 END,
  CASE WHEN drag_cnt = 1 THEN ep_skips ELSE 0 END,
  CASE WHEN drag_cnt = 1 THEN ep_pops ELSE 0 END,
  CASE WHEN drag_cnt = 1 THEN ep_tier_changes ELSE 0 END,
  CASE WHEN drag_cnt = 1 THEN ep_ghost_max ELSE 0 END,
  NULL,
  CASE WHEN drag_cnt = 1 THEN ep_handed_max_ms ELSE 0 END,
  0,
  1
FROM drag_steps
WHERE flick = 1 OR SQRT((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0)) >= 0.012;
