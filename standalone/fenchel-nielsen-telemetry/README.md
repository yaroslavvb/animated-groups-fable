# Fenchel–Nielsen Telemetry Collector & Dashboard

Cloudflare Worker + D1 backend for Fenchel–Nielsen operations and frame-skip telemetry (`fn-telemetry`).

**Two pages report here.** The Fenchel–Nielsen page of this repository sends `app: 'cut'` (its simplified page
`'simple'`). Orbiflow, the same page in a repository of its own since Fri 11 Dec 2026
([yaroslavvb/orbiflow](https://github.com/yaroslavvb/orbiflow)), sends `app: 'orbiflow'`, from GitHub Pages and from
its Spacesheep space. Every address and every replay command the collector writes goes by the page that sent the
episode (`pageOf`, `buildReproUrls`, `reproCliFor` in `src/stats-episodes.js`): an Orbiflow episode links to
`https://yaroslavvb.github.io/orbiflow/` and `https://spacesheep.dev/@yaroslavvb/orbiflow` and replays with
`node tools/repro-episode.mjs <id>` in that repository. His words that day: *"the telemetry links to the old
[Fenchel] Nielsen page that should be linking to the OrbiFlow page"*, then *"Yes, the report Orbiflow has a page of
its own, so the collector can link to it."* Orbiflow's builds of its first day still said `'cut'`; from its own
space they are told by the space's origin, from GitHub Pages they cannot be. `?app=orbiflow` (or `cut`) filters
every list, and the dashboard has a Page filter. The API keeps answering with the visitor's address and place: his
decision of the same day (*"The API should keep addresses and locations"*).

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
- `PATCH /api/devices/:deviceId` — set or clear `{ alias }` (preserved across future ingests); takes the key (below)
- `DELETE /api/episodes?confirm=1` — delete all or filtered (`id`, `device`, `deviceName`, `beforeTs`) episodes and prune orphaned devices; takes the key (below)

## Keys

Deleting records and renaming a device take a key, sent as `X-Telemetry-Key: <key>` or `Authorization: Bearer <key>`;
without it the answer is 401 and nothing changes. The dashboard asks for it the first time it is needed and keeps it in
that browser. The Worker holds only its SHA-256, the secret `WRITE_KEY_SHA256`; with no such secret these calls are shut.
Reporting (`POST /api/ingest`) and reading take no key. The dashboard's password is a separate secret,
`DASHBOARD_PASS_SHA256`.

`bash scripts/new-secret.sh write-key` and `bash scripts/new-secret.sh password` each make a new one, keep it in this
Mac's login Keychain (`orbiflow-telemetry-write-key`, `orbiflow-telemetry`), print it nowhere, and set the secret;
`--dry-run` tries every step that stays on the Mac.

## Local Testing

```bash
cd standalone/fenchel-nielsen-telemetry
npm test
```

## Deployment (Coordinator)

1. Provision D1 (`wrangler d1 create fn-telemetry-db`) and set `database_id` in `wrangler.jsonc`.
2. Initialize schema (`npm run db:init`).
3. Deploy Worker + Assets (`npm run deploy`). Deploy only a tree that holds `origin/main`: the live Worker is
   whatever tree was deployed last, so a deploy from an older tree takes away what `main` had gained since (the
   links to Orbiflow, for one). `curl -s https://fn-telemetry.mathornament.workers.dev/agent.json | grep -c
   orbiflowGithubPages` says 1 while they are there.
