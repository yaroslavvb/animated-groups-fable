# Website delivery

For every user-requested website change in this repository, treat commit, push, GitHub Pages deployment, and live verification as part of the request. This is standing authorization; do not ask again before completing those steps.

- Before editing, fetch `origin` and integrate the latest `origin/main` safely without discarding local work.
- After the change, run checks proportional to the change, including a mobile-width visual check for visual or responsive work.
- Commit all changes made for the request and push them to `origin/main`. Preserve unrelated user changes; never discard or overwrite them.
- GitHub Pages publishes from `main` at `/docs`. Wait for the Pages deployment for the pushed commit to succeed, then verify the affected live URL loads successfully and reflects the change.
- End every completed website-change response with a clickable affected GitHub Pages URL under `https://yaroslavvb.github.io/animated-groups-fable/`.
- Do not report the task complete until the push and live verification are complete. If either fails, keep troubleshooting when safe; otherwise report the exact blocker and current commit.

# Local previews

For preview links, host the current work on the local webserver using the existing Claude/Tailscale setup. Discover this machine's current Tailscale DNS name or IP and provide a verified URL with the server port and page path, so the user can open it from any device on their tailnet. A localhost-only link is insufficient. Reuse `.claude/launch.json` and the existing server when possible; this preference does not replace the GitHub Pages delivery steps above.

# 120 Hz smoothness & headless verification

- Before publishing changes to `standalone/two-features-two-handles` (or any real-time canvas/WebGL explorer), run `cd standalone/two-features-two-handles && npm run test:120hz` on `mini`. It drives headless Chrome (Metal WebGL2 + virtual `8.3333 ms` 120 Hz pacer + CDP `Performance.getMetrics` + opt-in `window.__handles.trace`) to catch `> 12.5 ms` frame drops, per-frame `getBoundingClientRect()` layout reads, wheel-coalescing surges, negative first-frame `rAF` clock skew, Thomas-precession rotation, `E`/`S` 60 Hz caps, or unthrottled `1×` slider scrubs. Pass `--headed` when running on a real ProMotion Mac (with Energy Saver disabled if on low battery, since Chrome caps rAF to `30 Hz` below ~20% battery).
- Key invariants to preserve: map hyperbolic wheel deltas linearly (`2 * hypot(dx, dy) / R`), smooth all geometries (`H`, `E`, `S`) via the 2-stage tangent-space vector filter (`psuBoostVec`), estimate frame-1 `dt` from prior rAF intervals rather than `performance.now()`, defer `1×` native WebGL refine after scroll/coast (`markGlInteractive`), cache canvas bounds across `ResizeObserver`/`resize`, and coalesce interactive slider scrubs onto `requestAnimationFrame` with interactive resolution scaling.
- On WebKit/iPadOS (`WKWebView`, including Chrome on iPad), cross-origin embeds (`spacesheep.dev` wrapping `*.spacesheep.app`) start throttled at half refresh rate (`NonInteractedCrossOriginFrame`: `120 → 60 Hz`) until tapped inside the iframe, so verify both embedded and direct top-level URLs and ensure `SyncJitterMonitor` resets cleanly on `60 → 120 Hz` transitions without false stutters.

## Changelog

- **2026-11-29 (Sun, week 48)** — Documented WebKit cross-origin iframe `NonInteractedCrossOriginFrame` half-rate throttling (`120 → 60 Hz`) and `SyncJitterMonitor` `60 → 120 Hz` transition handling under `# 120 Hz smoothness & headless verification`. *Why:* preference + constraint — Yaroslav's ask on 29 Nov 2026 to diagnose and fix `#debug` running at 60 Hz in Chrome on iPad M4 Pro while `testufo.com` ran at 120 Hz (re-check: inspect WebKit `Document.cpp` `NonInteractedCrossOriginFrame` and run `cd standalone/two-features-two-handles && npm test`).

- **2026-11-28 (Sat, week 48)** — Documented 120 Hz smoothness lessons/invariants and added the `npm run test:120hz` headless verification guideline on `mini`. *Why:* preference + constraint — Yaroslav's ask on 28 Nov 2026 to summarize 120 Hz lessons and add instrumentation for testing 120 Hz jitter in headless browser on `mini` (re-check: run `cd standalone/two-features-two-handles && npm run test:120hz`).
