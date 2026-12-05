# ∗532 Voronoi — Spherical Fast-Scroll Playground

Standalone, ultra-fast WebGL2 rendering of the **∗532** icosahedral spherical Voronoi chainmail (12 pentagons, 20 triangles, 30 ovals, 15 mirror great circles, and 62 crystallographer's marks), factored out from `standalone/fenchel-nielsen` (`#k=s532`) as a dedicated playground for debugging and optimizing spherical scrolling, frame pacing, motion blur, and display ghosting.

- **GitHub Pages:** https://yaroslavvb.github.io/animated-groups-fable/voronoi-star532.html
- **Spacesheep:** https://spacesheep.dev/@yaroslavvb/voronoi-star532

## Architecture

- **GPU Icosahedral Reflection Folding (`src/voronoi-star532.js`, `src/renderer.js`)**: Replaces the 2D CPU Canvas `Path2D` loop in `fenchel-nielsen` (`chainGL: false` on spherical orbifolds) with an opaque (`alpha: false`), branchless unrolled 5-step WebGL2 folding shader into $\Delta(\pi/2, \pi/3, \pi/5)$ sampling a one-time `192×192` `RGBA16F` exact spherical SDF texture (~50 ms desktop / ~100 ms mobile startup bake), with hardware `fwidth()` anisotropic limb AA, hybrid `highp` geometry + `mediump` (FP16) shading, compact `1.25×` tight-square blur FBOs on portrait phones, and zero per-frame DOM mutations (keeping Chrome Android's zero-commit WebGL fast-path: `0.35 ms` Sharp / `1.1–2.0 ms` Flow GPU on Pixel 9 Mali-G715).
- **Multi-Imprint Ghosting Suppression (`Tent` $\text{sinc}^2$ Shutter & Benchmark)**:
  - **Tent** (default, paired with **Flow**): asymmetric coprime 2-pass `SO(3)` B-spline convolution (Pass 1 over $[-0.5T, +0.5T]$ on compact FBO $\times$ Pass 2 over $[0, T]$ on screen with coprime tap pairs `(9,5)/(11,6)/(11,8)` = 45–88 sub-pixel moments). Achieves exact partition of unity across consecutive frames ($\sum_k \Lambda(t/T - k) \equiv 1$, `-26.5 dB` sidelobes), collapsing `10` discrete white-line retinal imprints (`23%` valley modulation) at `60 Hz` fast flick down to **`1` imprint (`0%` valley)** in `npm run bench:ghosting`.
  - **1f / 2f / Off** and **Flow / Exact**: instant A/B toggles to compare raw stroboscopic multi-imprint ghosting (`Off`), boxcar shutters (`1f`, `2f`), and single-pass limb-exact `SO(3)` integration (`Exact`).
- **Bright High-Contrast Palette**: Defaults to vivid luminous cyan-blue (`*5`), neon orange (`*3`), and bright emerald (`*2`) in both dark and light modes, with a 1-click toggle to the original `fenchel-nielsen` Okabe-Ito `Classic` palette.
- **Scrolling Playground Controls**:
  - **Chart**: `Globe` (3D orthographic sphere) ↔ `Stereographic` (full-plane conformal chart).
  - **Rate**: `Native` (full 120 Hz on ProMotion / iPad / Pixel touch), `60 Hz`, or `30 Hz`.
  - **Blur**: `Off`, `1f`, `Tent` (default), or `2f`, with `Flow` (default) vs `Exact` method toggle.
  - **Marks**: Toggle the 62 crystallographer's symmetry marks and 15 mirror great circles on/off.
  - **Gestures**: Trackball spherical drag (`panRotation`), 2-stage tangent-space wheel filter (`rodrigues(-sy, sx, 0)`), high-speed `SO(3)` fling inertia, two-finger touch roll + twist, Safari trackpad twist, and hands-free adjustable-speed `Play` (`0.2–6.0 rad/s`).
- **Sync Telemetry**: Top zero-DOM-churn `<canvas>` meter (`fps · Hz · skips · px/s · ms`) backed by `ahead.js` (with Chromium `DeferRendererTasksAfterInput` discrete-input rescue), zero-GC `vsync.js` (calibrated for both desktop and Android Choreographer, plus opt-in Element Timing `#sync=shown`), and `frame-clock.js` (full-rate WebKit cross-origin embed clock).

## Build & Verify

```sh
cd standalone/voronoi-star532
npm test                # unit tests (geometry, folding, SO(3), SDF parity vs fenchel-nielsen, pacer, vsync)
npm run build           # bundles self-contained site/index.html -> ../../docs/voronoi-star532.html
npm run check           # headless Chrome functional + color + mobile-width (390x844) checks
npm run test:120hz      # 120 Hz smoothness, zero-layout-thrash, and SO(3) precision benchmark
npm run bench:ghosting  # perceptual retinal multi-imprint ghosting benchmark (Kelly-Watson 64 ms kernel)
node tools/bench-android.mjs --html site/index.html   # real Pixel Android ADB + SurfaceFlinger benchmark
```
