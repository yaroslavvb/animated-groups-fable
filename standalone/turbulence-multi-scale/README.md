# Turbulence Multi-Scale

Real-time WebGL2 Navier–Stokes fluid turbulence explorer of the **two-fluid laminar-to-turbulent boundary transition** with nested adaptive grid refinement up to **1,000,000×** zoom (`21` octave levels, `L0`–`L20`), exact scale-invariant Kolmogorov time dilation, and physical implicit viscosity.

- **GitHub Pages:** https://yaroslavvb.github.io/animated-groups-fable/turbulence-multi-scale.html
- **Spacesheep:** https://spacesheep.dev/@yaroslavvb/turbulence-multi-scale

## Physics & Multi-Scale Architecture

- **Two-Fluid Laminar → Turbulent Transition (`src/flow.js`, `src/shaders.js`, `src/solver.js`)**: Upper Sapphire Fluid A and Lower Amber Fluid B enter an open shear channel with physical implicit Laplacian viscosity (`VISCOSITY_FS`) and a live Reynolds number readout (`computeFlowRegime`). At low Flow Speed (`Re < 800`), streamlines glide parallel and smooth (`turbFactor = 0`); raising Flow Speed past critical (`Re > 800`) triggers Kelvin–Helmholtz billows along the interface that cascade into turbulent boundary filaments (`turbFactor → 1`).
- **21-Level Nested Hierarchy (`src/math.js`)**: Covers zoom `1.0×` through `1,000,000×` (`L0`–`L20`) with `0.88`-octave $C^2$ quintic blending, coarse-to-fine subcycling (`up to 64×` period), and integer-snapped tile centers (`snapLevelCenter`) with lossless shifts and Catmull-Rom bicubic parent anchoring.
- **Exact Scale-Invariant Time Dilation**: Under `Auto` time scale, `TIME_BETA = 1.0` scales world time as `dt / zoom` so both bulk advection and local eddy turnover glide at a steady, crisp visual speed from `1×` down to `1,000,000×`.

## Controls

- **Flow Speed Dock**: Use the centered `Laminar` (`0.35`) / `Onset` (`1.05`) / `Turbulent` (`2.15`) regime buttons or drag the continuous gradient `Flow Speed` slider (`0.10`–`3.00`) to cross from smooth parallel layers through transitional eddies into full multi-scale turbulence.
- **Boundary Zoom Dock (`1×`–`1,000,000×`)**:
  - **Lock Edge** (`E` key or button, ON by default): Continuously steers and tracks the nearest two-fluid interface curl in center frame while zooming with `#zoom-slider`, `+`/`−` hold buttons, or wheel zoom; panning or pinching unlocks it automatically so you can freely explore anywhere.
  - **Zoom Slider / `+` `−` Buttons**: Logarithmic `1×`–`1,000,000×` rate-limited zoom slider and tap/hold buttons.
  - Two-finger pinch simultaneously zooms and pans around the midpoint; double-click/double-tap zooms `2.2×` (`Shift` + double-click zooms out); trackpad pinch/pan and mouse wheel also work smoothly.
- **Presets (`Settings` → `Flow Preset`)**: `Mixing Layer`, `Counter-Shear`, `Splitter Wake`, and `Free Draw`.
- **Keyboard**: `E` toggle Lock Edge, `P` pause/resume, `Space` pulse edge, `+`/`-` zoom in/out, `0`/`R` reset view, `G` settings drawer, `L` level bounding boxes.

## Build & Test

```sh
cd standalone/turbulence-multi-scale
npm test       # pure math & two-fluid flow unit tests
npm run build  # bundles into site/index.html and ../../docs/turbulence-multi-scale.html
npm run check  # headless verification suite
```

## Attribution

Fluid advection, vorticity confinement, and HDR post-processing (shading, bloom, sunrays) are inspired by and adapted from Pavel Dobryakov's [WebGL-Fluid-Simulation](https://github.com/PavelDoGreat/WebGL-Fluid-Simulation) (MIT License).
