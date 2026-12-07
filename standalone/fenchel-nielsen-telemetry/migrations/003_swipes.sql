-- D1 migration 003: normalized swipes table for per-swipe kinematics, coast tail, and corpus mining.
CREATE TABLE IF NOT EXISTS swipes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  episode_id INTEGER NOT NULL REFERENCES episodes(id) ON DELETE CASCADE,
  ts INTEGER NOT NULL,
  device_id TEXT NOT NULL DEFAULT '',
  sig TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT '',
  print TEXT NOT NULL DEFAULT '',
  chart TEXT NOT NULL DEFAULT '',
  mode TEXT NOT NULL DEFAULT '',
  op TEXT NOT NULL DEFAULT 'drag',
  target TEXT NOT NULL DEFAULT 'pattern',
  t_rel_ms INTEGER NOT NULL DEFAULT 0,
  dt_ms INTEGER NOT NULL DEFAULT 0,
  coast_ms INTEGER NOT NULL DEFAULT 0,
  x0 REAL NOT NULL DEFAULT 0,
  y0 REAL NOT NULL DEFAULT 0,
  x1 REAL NOT NULL DEFAULT 0,
  y1 REAL NOT NULL DEFAULT 0,
  dist REAL NOT NULL DEFAULT 0,
  path_len REAL NOT NULL DEFAULT 0,
  straightness REAL NOT NULL DEFAULT 1,
  angle_deg REAL NOT NULL DEFAULT 0,
  dir TEXT NOT NULL DEFAULT 'diag',
  flick INTEGER NOT NULL DEFAULT 0,
  ptr TEXT NOT NULL DEFAULT 'touch',
  fingers INTEGER NOT NULL DEFAULT 1,
  v_mean REAL NOT NULL DEFAULT 0,
  v_release REAL NOT NULL DEFAULT 0,
  v_peak_px REAL NOT NULL DEFAULT 0,
  step_max_px REAL NOT NULL DEFAULT 0,
  frames INTEGER NOT NULL DEFAULT 0,
  skips INTEGER NOT NULL DEFAULT 0,
  pops INTEGER NOT NULL DEFAULT 0,
  tier_changes INTEGER NOT NULL DEFAULT 0,
  ghost_max REAL NOT NULL DEFAULT 0,
  first_frame_ms REAL,
  handed_max_ms REAL NOT NULL DEFAULT 0,
  surrogate INTEGER NOT NULL DEFAULT 0,
  backfilled INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_swipes_ts ON swipes (ts DESC);
CREATE INDEX IF NOT EXISTS idx_swipes_combo_ts ON swipes (sig, print, chart, ts DESC);
CREATE INDEX IF NOT EXISTS idx_swipes_device_ts ON swipes (device_id, ts DESC);
CREATE INDEX IF NOT EXISTS idx_swipes_flick_dir ON swipes (flick, dir, ts DESC);
CREATE INDEX IF NOT EXISTS idx_swipes_ep ON swipes (episode_id);
