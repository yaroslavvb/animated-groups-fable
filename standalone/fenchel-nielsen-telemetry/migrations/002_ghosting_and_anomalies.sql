-- D1 migration 002: add Watson scroll ghosting metrics, empirical image quality stats, and visual anomaly detection columns.
ALTER TABLE episodes ADD COLUMN ghost_max REAL NOT NULL DEFAULT 0;
ALTER TABLE episodes ADD COLUMN ghost_grade TEXT NOT NULL DEFAULT '';
ALTER TABLE episodes ADD COLUMN ghost_step_px REAL NOT NULL DEFAULT 0;
ALTER TABLE episodes ADD COLUMN ghost_copies REAL NOT NULL DEFAULT 1;
ALTER TABLE episodes ADD COLUMN mprt_blur_px REAL NOT NULL DEFAULT 0;
ALTER TABLE episodes ADD COLUMN scroll_vel_px REAL NOT NULL DEFAULT 0;
ALTER TABLE episodes ADD COLUMN shutter_covered_pct REAL NOT NULL DEFAULT 100;
ALTER TABLE episodes ADD COLUMN img_sharpness REAL NOT NULL DEFAULT 0;
ALTER TABLE episodes ADD COLUMN center_sharpness REAL NOT NULL DEFAULT 0;
ALTER TABLE episodes ADD COLUMN edge_sharpness REAL NOT NULL DEFAULT 0;
ALTER TABLE episodes ADD COLUMN center_blur_ratio REAL NOT NULL DEFAULT 1;
ALTER TABLE episodes ADD COLUMN luma_mean REAL NOT NULL DEFAULT 0;
ALTER TABLE episodes ADD COLUMN luma_std REAL NOT NULL DEFAULT 0;
ALTER TABLE episodes ADD COLUMN flat_frac REAL NOT NULL DEFAULT 0;
ALTER TABLE episodes ADD COLUMN white_frac REAL NOT NULL DEFAULT 0;
ALTER TABLE episodes ADD COLUMN black_frac REAL NOT NULL DEFAULT 0;
ALTER TABLE episodes ADD COLUMN seam_score REAL NOT NULL DEFAULT 0;
ALTER TABLE episodes ADD COLUMN blank_frames INTEGER NOT NULL DEFAULT 0;
ALTER TABLE episodes ADD COLUMN view_switch_ms REAL NOT NULL DEFAULT 0;
ALTER TABLE episodes ADD COLUMN anomaly_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE episodes ADD COLUMN anomalies_json TEXT NOT NULL DEFAULT '[]';

CREATE INDEX IF NOT EXISTS idx_episodes_ghost_ts ON episodes (ghost_max DESC, ts DESC);
CREATE INDEX IF NOT EXISTS idx_episodes_anomalies_ts ON episodes (anomaly_count DESC, ts DESC);
