-- D1 migration 001: add pops, quality-tier transition events, sharpness/fidelity, and troubleshooting metadata.
ALTER TABLE devices ADD COLUMN total_pops INTEGER DEFAULT 0;

ALTER TABLE episodes ADD COLUMN episode_start_ts INTEGER DEFAULT 0;
ALTER TABLE episodes ADD COLUMN build_id TEXT;
ALTER TABLE episodes ADD COLUMN mark_face TEXT;
ALTER TABLE episodes ADD COLUMN pacer_div INTEGER DEFAULT 1;
ALTER TABLE episodes ADD COLUMN draw_hz REAL DEFAULT 60;
ALTER TABLE episodes ADD COLUMN tier_min INTEGER DEFAULT 0;
ALTER TABLE episodes ADD COLUMN tier_max INTEGER DEFAULT 0;
ALTER TABLE episodes ADD COLUMN tier_changes INTEGER DEFAULT 0;
ALTER TABLE episodes ADD COLUMN pops INTEGER DEFAULT 0;
ALTER TABLE episodes ADD COLUMN total_pops INTEGER DEFAULT 0;
ALTER TABLE episodes ADD COLUMN pop_readbacks INTEGER DEFAULT 0;
ALTER TABLE episodes ADD COLUMN max_pop_score REAL DEFAULT 0;
ALTER TABLE episodes ADD COLUMN fid_grade TEXT;
ALTER TABLE episodes ADD COLUMN fid_worst_grade TEXT;
ALTER TABLE episodes ADD COLUMN fid_ppt REAL;
ALTER TABLE episodes ADD COLUMN fid_worst_ppt REAL;
ALTER TABLE episodes ADD COLUMN dye_res INTEGER DEFAULT 0;
ALTER TABLE episodes ADD COLUMN sim_res INTEGER DEFAULT 0;
ALTER TABLE episodes ADD COLUMN drs_scale REAL DEFAULT 1;
ALTER TABLE episodes ADD COLUMN child_active INTEGER DEFAULT 0;
ALTER TABLE episodes ADD COLUMN gpu_ready INTEGER DEFAULT 0;
ALTER TABLE episodes ADD COLUMN fid_source TEXT;
ALTER TABLE episodes ADD COLUMN canvas_px TEXT;
ALTER TABLE episodes ADD COLUMN display_filter TEXT;
ALTER TABLE episodes ADD COLUMN bloom_levels INTEGER DEFAULT 0;
ALTER TABLE episodes ADD COLUMN pop_events_json TEXT;
ALTER TABLE episodes ADD COLUMN near_miss_pops_json TEXT;
ALTER TABLE episodes ADD COLUMN tier_events_json TEXT;
ALTER TABLE episodes ADD COLUMN fidelity_json TEXT;
ALTER TABLE episodes ADD COLUMN diagnostics_json TEXT;

CREATE INDEX IF NOT EXISTS idx_episodes_pops_ts ON episodes (pops, ts);
CREATE INDEX IF NOT EXISTS idx_episodes_tier_changes_ts ON episodes (tier_changes, ts);
