-- D1 migration 005: record client IP on devices (per-episode IP lives in episodes.device_json $.ip
-- since Cloudflare D1 enforces a 100-column limit per table and `episodes` is at 100 columns),
-- and track UTC-day Cloudflare Free-tier usage.

ALTER TABLE devices ADD COLUMN last_ip TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS daily_usage (
  day_utc TEXT PRIMARY KEY,
  worker_reqs INTEGER NOT NULL DEFAULT 0,
  d1_queries INTEGER NOT NULL DEFAULT 0,
  rows_read INTEGER NOT NULL DEFAULT 0,
  rows_written INTEGER NOT NULL DEFAULT 0,
  db_size_bytes INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0
);
