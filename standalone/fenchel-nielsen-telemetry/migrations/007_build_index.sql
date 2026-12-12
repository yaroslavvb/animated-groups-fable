-- D1 migration 007: a build's episodes by an index of their own. Every check of a publish asks for one build
-- (tools/telemetry-hosts.mjs, "End, once the change is live"), and read every episode of the week to find its few.

CREATE INDEX IF NOT EXISTS idx_episodes_build_ts ON episodes (build_id, ts);
