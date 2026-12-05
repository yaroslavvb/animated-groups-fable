# 238 Voronoi — Fast-Scroll Playground

Standalone, ultra-fast WebGL2 rendering of the **(2, 3, 8)** hyperbolic triangle group Voronoi chainmail, factored out from `standalone/fenchel-nielsen` as a focused playground for fast scrolling, frame pacing, motion blur, and display ghosting inspection.

- **GitHub Pages:** https://yaroslavvb.github.io/animated-groups-fable/voronoi-238.html
- **Spacesheep:** https://spacesheep.dev/@yaroslavvb/voronoi-238

## Architecture

- **Analytic Hyperbolic Reflection Folding (`src/voronoi-238.js`, `src/renderer.js`)**: Every pixel unprojects into the hyperboloid $\mathbb{H}^2$, folds into the canonical right-angled fundamental triangle $\Delta(\pi/2, \pi/3, \pi/8)$ in ~2.6 reflections on average (pure `abs` + Lorentzian dot product), and fetches a single `160×160` `RGBA16F` exact hyperbolic SDF texture baked once at startup (~30 ms). Zero CPU tile BFS, zero vertex buffer uploads, zero rim pop-in, and sub-millisecond frame times even at 120 Hz.
- **Exact $\Delta^+(2,3,8)$ Camera Re-Anchoring**: After every pan step, the `SO+(2,1)` camera matrix is reduced back into the fundamental quadrangle so entries stay $O(1)$ (`V[8] <= 1.36`) forever with zero precision drift during indefinite fast scrolling.
- **Bright High-Contrast Palette**: Defaults to vivid luminous cyan-blue (`P2`), neon orange (`Q3`), and bright emerald (`R8`) in both dark and light modes so display ghosting and frame-step artifacts stand out clearly, with a 1-click toggle to the original `fenchel-nielsen` Okabe-Ito `Classic` palette.
- **Scrolling Playground Controls**:
  - **Rate**: `Native` (full 120 Hz on ProMotion / iPad), `60 Hz`, or `30 Hz` refresh grid.
  - **Blur**: `Off` (sharp frames for raw ghosting), `1f`, or `2f` shutter exposure, switchable between **Flow** (2-pass 144-moment `SRGB8_ALPHA8` Lie-group flow blur) and **Exact** (single-pass analytic shader temporal integration along $V \exp(\tau X)$, zero FBOs, zero UHP border clipping).
  - **Charts**: Poincaré disc, Upper half-plane, and Klein disc.
  - **Gestures**: Linear hyperbolic trackpad scrolling with 2-stage tangent-space smoothing, straight-vs-curved swipe classification (`wayGoes`, no Thomas-precession wiggle on straight swipes and no holonomy drift on closed loops), high-speed geodesic fling inertia, two-finger touch rotate+pan, Safari trackpad twist, and hands-free adjustable-speed `Play`.
- **Sync Telemetry**: Top zero-DOM-churn `<canvas>` meter (`fps · Hz · skips · px/s · ms`) backed by `ahead.js` (with Chromium `DeferRendererTasksAfterInput` discrete-input rescue), `vsync.js`, and `frame-clock.js` (full-rate WebKit cross-origin embed clock).

## Build & Verify

```sh
cd standalone/voronoi-238
npm test        # unit tests (geometry, folding, re-anchoring, SDF parity vs fenchel-nielsen, pacer, vsync)
npm run build   # bundles self-contained site/index.html -> ../../docs/voronoi-238.html
npm run check   # headless Chrome functional + color + mobile-width (390x844) checks
npm run test:120hz  # 120 Hz smoothness, zero-layout-thrash, and re-anchoring benchmark
```
