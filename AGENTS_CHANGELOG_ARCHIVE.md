# AGENTS.md Changelog Archive

Older changelog entries moved verbatim from [`AGENTS.md`](AGENTS.md) so the newest 15 remain inline.

- **2026-11-29 (Sun, week 48)** — Documented WebKit cross-origin iframe `NonInteractedCrossOriginFrame` half-rate throttling (`120 → 60 Hz`) and `SyncJitterMonitor` `60 → 120 Hz` transition handling under `# 120 Hz smoothness & headless verification`. *Why:* preference + constraint — Yaroslav's ask on 29 Nov 2026 to diagnose and fix `#debug` running at 60 Hz in Chrome on iPad M4 Pro while `testufo.com` ran at 120 Hz (re-check: inspect WebKit `Document.cpp` `NonInteractedCrossOriginFrame` and run `cd standalone/two-features-two-handles && npm test`).

- **2026-11-28 (Sat, week 48)** — Documented 120 Hz smoothness lessons/invariants and added the `npm run test:120hz` headless verification guideline on `mini`. *Why:* preference + constraint — Yaroslav's ask on 28 Nov 2026 to summarize 120 Hz lessons and add instrumentation for testing 120 Hz jitter in headless browser on `mini` (re-check: run `cd standalone/two-features-two-handles && npm run test:120hz`).
