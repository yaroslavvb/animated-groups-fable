# Turbulence Multi-Scale

Real-time WebGL2 Navier–Stokes fluid turbulence explorer of the **two-fluid laminar-to-turbulent boundary transition** with an **unbounded infinite-zoom** sliding octave hierarchy (`O(1)` VRAM, `<= 7` active levels from `1×` beyond `10^330×`), Galilean velocity renormalization, relative-scale Kolmogorov time dilation, and live 2D turbulence statistics.

- **GitHub Pages:** https://yaroslavvb.github.io/animated-groups-fable/turbulence-multi-scale.html
- **Spacesheep:** https://spacesheep.dev/@yaroslavvb/turbulence-multi-scale

## Infinite-Zoom & Physics Architecture

- **Two-Fluid Laminar → Turbulent Transition (`src/flow.js`, `src/shaders.js`, `src/solver.js`)**: Upper Sapphire Fluid A and Lower Amber Fluid B enter an open shear channel with physical implicit Laplacian viscosity (`VISCOSITY_FS`) and a live Reynolds number readout (`computeFlowRegime`). At low Flow Speed (`Re < 720`), streamlines glide parallel and smooth (`turbFactor = 0`); raising Flow Speed past critical (`Re > 720`) triggers Kelvin–Helmholtz billows along the interface that cascade into turbulent boundary filaments (`turbFactor → 1`).
- **O(1)-VRAM Sliding Octave Ring & Local Rebasing (`src/math.js`, `src/solver.js`)**: Instead of allocating a fixed depth pyramid, the solver keeps a warm `pinnedRoot` (`L0`, channel inlet/outlet sponge BCs and instant `1×` return) plus a recyclable `6`-slot GPU ring (`WINDOW_SLOTS = 6`, `<= 7` active octaves at any zoom depth). As `cam.log2Zoom` crosses octave boundaries, `rebaseCameraAndSlots` shifts camera `(relX, relY)` and surviving slot coordinates into the new `baseOctave` frame, preventing float64/float32 precision loss far beyond `Number.MAX_VALUE` (`L1100+`, `> 10^331×`).
- **Galilean Velocity Renormalization & Scale-Stationary Cascade**: On each upward rebase, `VEL_MEAN_FS` + `VEL_RENORM_FS` subtract uniform mean sweep and rescale eddy fluctuations by Kolmogorov K41 gain across all surviving slots, while `VORTICITY_CASCADE_FS` and child dye sharpening keep sub-octave curls self-similar across arbitrary depth.
- **Relative-Scale Kolmogorov Time Dilation**: Under `Auto` time scale, `computeRelativeScaleDt` drives each octave relative to the active view octave (`L - lo`) with 2/3 eddy turnover scaling, so eddy motion remains visually steady and smooth at `L0`, `L40`, and `L1100+`.

## Play Dive & Controls

- **Play Dive (`Play` / `Stop`, `Z` key)**: Press **Play** in the Zoom card (or `Z`) to start a continuous infinite dive (`cam.log2Zoom += diveSpeed * dt`). Play automatically unpauses the flow, enables **Lock Edge**, and steers along the **50/50 fractal fluid boundary** using a summed-area-table balanced boundary finder (`findBalancedBoundaryFromBuffer`, checking A/B balance at two radii so the camera follows the main turbulent interface rather than drifting onto isolated droplets).
- **Dive Speed (`Settings` → `Dive Speed`)**: Adjusts continuous dive rate from `0.20` to `1.60` octaves/s (default `0.65`).
- **Stopping a Dive**: Click **Stop** / press `Z`, manually pan or two-finger pinch, click `1×` (`0` / `R`) to return immediately to `L0`, or drag the zoom slider below current zoom when deep.
- **Flow Speed Dock**: Use `Laminar` (`0.35`) / `Onset` (`1.05`) / `Turbulent` (`2.15`) regime buttons or the continuous `Flow Speed` slider (`0.10`–`3.00`).
- **Zoom Dock (`#zoom-slider`, `+`/`−`, pinch, wheel)**: Logarithmic slider spans `1×`–`1,000,000×` (`SLIDER_MAX_LOG2_ZOOM`); scrolling, pinching, or pressing **Play** continues seamlessly beyond `1,000,000×` with scientific-notation zoom readouts (`1.4×10¹²× · L40 · 50/50 · 60 fps`).
- **Presets (`Settings` → `Flow Preset`)**: `Mixing Layer`, `Counter-Shear`, `Splitter Wake`, and `Free Draw`.
- **Keyboard**: `Z` play/stop infinite dive, `E` toggle Lock Edge, `P` pause/resume, `Space` pulse edge, `+`/`-` zoom in/out, `0`/`R` reset view, `G` settings drawer, `L` level bounding boxes.

## Infinite-Scale Statistics & Literature Expectations

Opening **Settings** displays live **Infinite-Scale Statistics** (`#stats-panel`, updated ~2×/sec via `src/stats.js` & `solver.measureStatistics(cam)`):

- **A / B Split & Bimodality**: Centered on the 50/50 interface (`fracA ≈ 0.50`, `fracB ≈ 0.50`), maintaining crisp two-fluid separation without gray diffusive washout (`bimodality > 0.55` in turbulent cascades).
- **Interface Fractal Dimension ($D_f$)**: Box-counting dimension of the $\phi = 0$ iso-contour across box sizes $s \in [1, 32]$:
  - **Laminar (`Re < 720`)**: flat smooth shear layer, $D_f \approx 1.00$ (`< 1.15`).
  - **Turbulent (`Re > 1650`)**: Sreenivasan / Mandelbrot 2D passive scalar interface scaling, targeting $D_f \approx 4/3 \approx 1.33\text{–}1.38$ (`[1.15, 1.65]`).
- **Scalar Variance Spectrum ($E_\phi(k) \propto k^{-\alpha}$)**: 2D Hann-windowed radix-2 FFT shell spectrum over inertial wavenumbers $k \in [4, 32]$:
  - **Laminar smooth step**: steep $\alpha \approx 2.0$.
  - **Turbulent inertial-convective range**: Obukhov–Corrsin / Kolmogorov scaling, targeting $\alpha \approx 5/3 \approx 1.67$ (`[1.15, 2.25]`).
- **Intermittency (Gradient Kurtosis)**: Heavy-tailed velocity/scalar gradients along sharp filaments ($\text{kurtosis} > 2.5$).

## Build & Test

```sh
cd standalone/turbulence-multi-scale
npm test       # pure math, two-fluid flow, and turbulence stats unit tests
npm run build  # bundles into site/index.html and ../../docs/turbulence-multi-scale.html
npm run check  # headless verification suite
node tools/infinite-stats.mjs  # deep-dive & L1100+ literature statistics check
```

## Attribution

Fluid advection, vorticity confinement, and HDR post-processing (shading, bloom, sunrays) are inspired by and adapted from Pavel Dobryakov's [WebGL-Fluid-Simulation](https://github.com/PavelDoGreat/WebGL-Fluid-Simulation) (MIT License).
