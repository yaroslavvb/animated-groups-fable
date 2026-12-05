# ∗532 Voronoi — Spherical Fast-Scroll Playground

Standalone, ultra-fast WebGL2 rendering of the **∗532** icosahedral spherical Voronoi chainmail (12 pentagons, 20 triangles, 30 ovals, 15 mirror great circles, and 62 crystallographer's marks), factored out from `standalone/fenchel-nielsen` (`#k=s532`) as a dedicated playground for debugging and optimizing spherical scrolling, frame pacing, motion blur, and display ghosting.

- **GitHub Pages:** https://yaroslavvb.github.io/animated-groups-fable/voronoi-star532.html
- **Spacesheep:** https://spacesheep.dev/@yaroslavvb/voronoi-star532

## Architecture

- **GPU Icosahedral Reflection Folding (`src/voronoi-star532.js`, `src/renderer.js`)**: Replaces the 2D CPU Canvas `Path2D` loop in `fenchel-nielsen` (`chainGL: false` on spherical orbifolds) with an exact per-pixel WebGL2 shader. Every pixel unprojects onto $S^2$, folds into the canonical right-angled spherical triangle $\Delta(\pi/2, \pi/3, \pi/5)$ in at most 5 reflections (`2.70` average), and evaluates a single `192×192` `RGBA16F` exact spherical SDF texture baked once at startup (~46 ms) plus all 15 mirror great circles, 62 crystallographer's marks, 3D globe radial shading, and `2×2` RGSS supersampling near the orthographic limb (`p0.z < 0.35`).
- **Exact `SO(3)` Motion & Blur**:
  - **Exact** (default): single-pass analytic shader integration along $V \exp(\tau [\omega]_\times)$, staying exact even as features wrap around the curved globe horizon where 2D screen-space flow breaks down.
  - **Flow**: 2-pass 144-moment `SRGB8_ALPHA8` Lie-group `SO(3)` flow blur for direct A/B comparison.
- **Bright High-Contrast Palette**: Defaults to vivid luminous cyan-blue (`*5`), neon orange (`*3`), and bright emerald (`*2`) in both dark and light modes to make display ghosting and scroll micro-stutter unmistakable, with a 1-click toggle to the original `fenchel-nielsen` Okabe-Ito `Classic` palette.
- **Scrolling Playground Controls**:
  - **Chart**: `Globe` (3D orthographic sphere) ↔ `Stereographic` (full-plane conformal chart).
  - **Rate**: `Native` (full 120 Hz on ProMotion / iPad), `60 Hz`, or `30 Hz`.
  - **Blur**: `Off`, `1f`, or `2f` shutter exposure, with `Exact` vs `Flow` mode toggle.
  - **Marks**: Toggle the 62 crystallographer's symmetry marks on/off.
  - **Gestures**: Trackball spherical drag (`panRotation`), 2-stage tangent-space trackpad wheel filter (`rodrigues(-sy, sx, 0)`), high-speed `SO(3)` fling inertia, two-finger touch roll + twist, Safari trackpad twist, and hands-free adjustable-speed `Play` (`0.2–6.0 rad/s`).
- **Sync Telemetry**: Top zero-DOM-churn `<canvas>` meter (`fps · Hz · skips · px/s · ms`) backed by `ahead.js` (with Chromium `DeferRendererTasksAfterInput` discrete-input rescue), `vsync.js`, and `frame-clock.js` (full-rate WebKit cross-origin embed clock).

## Build & Verify

```sh
cd standalone/voronoi-star532
npm test            # unit tests (geometry, folding, SO(3), SDF parity vs fenchel-nielsen, pacer, vsync)
npm run build       # bundles self-contained site/index.html -> ../../docs/voronoi-star532.html
npm run check       # headless Chrome functional + color + mobile-width (390x844) checks
npm run test:120hz  # 120 Hz smoothness, zero-layout-thrash, and SO(3) precision benchmark
```
