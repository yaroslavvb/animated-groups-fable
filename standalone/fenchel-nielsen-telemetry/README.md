# Fenchel–Nielsen Telemetry Collector & Dashboard

Cloudflare Worker + D1 backend for Fenchel–Nielsen operations and frame-skip telemetry (`fn-telemetry`).

## Layout

- `wrangler.jsonc` — Cloudflare Worker + D1 (`DB`) + Static Assets (`public/`) configuration
- `schema.sql` — D1 schema (`devices` and `episodes` tables + query indexes)
- `src/worker.js` — HTTP API router, CORS handling, D1 ingest/query/export/delete handlers
- `src/stats.js` — payload normalization, UA/device auto-naming, summary aggregations, repro URL/markdown builders
- `public/` — self-contained telemetry dashboard (`index.html`)
- `test/worker.test.js` — unit & integration tests running against `node:sqlite` via a D1-compatible adapter

## API Endpoints

- `GET /api/health` — DB health and total episode/device counts
- `POST /api/ingest`, `POST /log` — ingest single episode or `{ episodes: [...] }` (`skips >= 0`, max 64 KB, `text/plain` or `application/json`)
- `GET /api/summary` — KPIs, timeline buckets, `byCombo`, `byAction`, `byPrint`, `byOrbifold`, `devices`, and `sessions` (`window=1h|24h|7d|30d|all`, `device`, `host`, `app`, `sig`, `print`, `chart`, `action`, `onlySkips`, `bucketFrom`, `bucketTo`)
- `GET /api/episodes`, `GET /reports` — paginated/filtered episode list (`sort=ts|skips|delay`, `limit`, `offset`, `session`)
- `GET /api/episodes/:id` — full episode details, `reproUrls` (GitHub Pages & Spacesheep), `reproSteps`, or `?format=md` agent repro brief
- `GET /api/export` — export filtered telemetry as `?format=json|csv|md`
- `GET /agent.json`, `GET /api/agent` — self-describing machine-readable report for AI performance agents (`schemaVersion`, `service.endpoints`, `kpis`, `devices`, `breakdowns`, `hotspots`, `worstEpisodes`, `recentSkippedEpisodes` with full traces/culprits/repro URLs; supports `?deviceMatch=Pixel`, `?window=24h`, `?sig=`, `?print=`, `?top=`, `?recent=`)
- `GET /agent.md`, `GET /llms.txt` — compact Markdown summary pointing to `/agent.json` and exact CLI repro commands
- `PATCH /api/devices/:deviceId` — set or clear `{ alias }` (preserved across future ingests)
- `DELETE /api/episodes?confirm=1` — delete all or filtered (`id`, `device`, `deviceName`, `beforeTs`) episodes and prune orphaned devices

## Local Testing

```bash
cd standalone/fenchel-nielsen-telemetry
npm test
```

## Deployment (Coordinator)

1. Provision D1 (`wrangler d1 create fn-telemetry-db`) and set `database_id` in `wrangler.jsonc`.
2. Initialize schema (`npm run db:init`).
3. Deploy Worker + Assets (`npm run deploy`).
