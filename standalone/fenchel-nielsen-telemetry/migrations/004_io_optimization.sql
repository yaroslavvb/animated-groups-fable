-- D1 migration 004: cut D1 row-write amplification (drop redundant secondary indexes)
-- and add cross-PoP persistent snapshot cache table for read-heavy analytics endpoints.

DROP INDEX IF EXISTS idx_episodes_skips_ts;
DROP INDEX IF EXISTS idx_episodes_pops_ts;
DROP INDEX IF EXISTS idx_episodes_tier_changes_ts;
DROP INDEX IF EXISTS idx_episodes_view_device;
DROP INDEX IF EXISTS idx_episodes_host_ts;
DROP INDEX IF EXISTS idx_episodes_ghost_ts;
DROP INDEX IF EXISTS idx_episodes_anomalies_ts;

DROP INDEX IF EXISTS idx_swipes_combo_ts;
DROP INDEX IF EXISTS idx_swipes_device_ts;
DROP INDEX IF EXISTS idx_swipes_flick_dir;

CREATE TABLE IF NOT EXISTS cache_snapshots (
  cache_key TEXT PRIMARY KEY,
  body TEXT NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'application/json; charset=utf-8',
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  data_version TEXT NOT NULL DEFAULT ''
);
