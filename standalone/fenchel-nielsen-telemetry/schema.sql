-- D1 schema for Fenchel-Nielsen operations & skip telemetry

CREATE TABLE IF NOT EXISTS devices (
  device_id TEXT PRIMARY KEY,
  alias TEXT,
  auto_name TEXT,
  device_class TEXT,
  os TEXT,
  browser TEXT,
  gpu TEXT,
  vp TEXT,
  dpr REAL,
  first_seen INTEGER,
  last_seen INTEGER,
  episode_count INTEGER DEFAULT 0,
  total_skips INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS episodes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  received_at INTEGER NOT NULL,
  duration_ms INTEGER DEFAULT 0,
  session_id TEXT,
  device_id TEXT,
  device_name TEXT,
  host TEXT,
  origin TEXT,
  app TEXT,
  reason TEXT,
  sig TEXT,
  kind TEXT,
  print TEXT,
  chart TEXT,
  mode TEXT,
  jets_look TEXT,
  zoom REAL DEFAULT 1,
  tier INTEGER DEFAULT 0,
  toy INTEGER DEFAULT 0,
  decomposing INTEGER DEFAULT 0,
  playing INTEGER DEFAULT 0,
  start_url_hash TEXT,
  url_hash TEXT,
  frames INTEGER DEFAULT 0,
  skips INTEGER DEFAULT 0,
  total_skips INTEGER DEFAULT 0,
  by_method TEXT,
  fps REAL DEFAULT 0,
  hz INTEGER DEFAULT 60,
  slow_frames INTEGER DEFAULT 0,
  handover_usual_ms REAL DEFAULT 0,
  handover_max_ms REAL DEFAULT 0,
  frame_work_usual_ms REAL DEFAULT 0,
  frame_work_max_ms REAL DEFAULT 0,
  interval_p50_ms REAL DEFAULT 0,
  interval_p95_ms REAL DEFAULT 0,
  interval_p99_ms REAL DEFAULT 0,
  interval_worst_ms REAL DEFAULT 0,
  shown_latency_ms REAL DEFAULT 0,
  max_shown_late_ms REAL DEFAULT 0,
  primary_action TEXT,
  actions_json TEXT,
  causes_json TEXT,
  slow_notes_json TEXT,
  top_stages_json TEXT,
  skip_events_json TEXT,
  trace_json TEXT,
  device_json TEXT
);

CREATE INDEX IF NOT EXISTS idx_episodes_ts ON episodes (ts);
CREATE INDEX IF NOT EXISTS idx_episodes_device_ts ON episodes (device_id, ts);
CREATE INDEX IF NOT EXISTS idx_episodes_skips_ts ON episodes (skips, ts);
CREATE INDEX IF NOT EXISTS idx_episodes_view_device ON episodes (sig, print, chart, device_id);
CREATE INDEX IF NOT EXISTS idx_episodes_session_ts ON episodes (session_id, ts);
CREATE INDEX IF NOT EXISTS idx_episodes_host_ts ON episodes (host, ts);
