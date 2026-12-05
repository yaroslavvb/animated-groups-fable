# Turbulence Multi-Scale

Real-time WebGL2 Navier–Stokes fluid turbulence explorer with nested adaptive grid refinement up to **16,000×** zoom (`14` octave levels, `L0`–`L13`), scale-invariant Kolmogorov time dilation, and shear-triggered curl-noise subgrid cascade.

- **GitHub Pages:** https://yaroslavvb.github.io/animated-groups-fable/turbulence-multi-scale.html
- **Spacesheep:** https://spacesheep.dev/@yaroslavvb/turbulence-multi-scale

## Multi-Scale Architecture

- **Nested Octave Hierarchy (`src/math.js`, `src/solver.js`)**: Covers zoom `1.0×` through `16,000×` using `14` dyadic levels (`LEVEL_RATIO = 2.0`), allocated lazily around the camera viewport (`lo`, `hi`, and `hi + 1`) and evicted when zooming back out.
- **Integer-Snapped Tiles**: Each active child level snaps its world center to exact integer sim-texel steps (`snapLevelCenter`), while dye resolution is an exact integer multiple of simulation resolution (`5×` desktop, `4×` mobile), allowing lossless `texelFetch` shifts and clamped Catmull-Rom bicubic parent initialization on newly revealed edges.
- **Scale-Invariant Kolmogorov Time Dilation**: Under `Auto` time scale, world time advances as `dt / zoom^0.78`, and each level advances at its local eddy turnover `min(dtWorld * 2^(0.78 * level), 0.032)` via a temporal subcycle schedule (`computeSubcycleSchedule`), keeping swirling motion crisp and visually steady at any magnification.
- **MacCormack & Subgrid Cascade (`src/shaders.js`)**: Combines BFECC/MacCormack advection (with local extrema clamping), vorticity confinement, world-locked shear/dye-gradient-triggered 2D curl-noise cascade, and Pavel-style shading, bloom, and sunrays.

## Controls

- **Stir / Pan**: Drag with 1 finger or left mouse button to stir (or pan when `Pan` mode, `Shift`, `Space`, right-drag, or middle-drag is active). World splat radius and impulse scale inversely with zoom so deep zooms produce fine swirls.
- **Zoom & Pan (Touch / Trackpad / Mouse)**:
  - Two-finger pinch simultaneously zooms and pans around the pinch midpoint (remaining finger stays in pan mode until all fingers lift).
  - Double-click (or double-tap) smoothly zooms `2.2×` around cursor (`Shift` + double-click zooms out).
  - Trackpad pinch (`ctrlKey` wheel / Safari `gesture*`), discrete mouse wheel, and 2D trackpad pan.
- **Keyboard**: `Space` burst, `P` pause/resume, `+`/`-` zoom in/out, `0`/`R` reset view, `G` settings drawer, `L` level bounding boxes.

## Build & Test

```sh
cd standalone/turbulence-multi-scale
npm test       # pure math & jet preset unit tests
npm run build  # bundles into site/index.html and ../../docs/turbulence-multi-scale.html
npm run check  # headless verification suite
```

## Attribution

Fluid physics, vorticity confinement, and HDR post-processing (shading, bloom, sunrays) are inspired by and adapted from Pavel Dobryakov's [WebGL-Fluid-Simulation](https://github.com/PavelDoGreat/WebGL-Fluid-Simulation) (MIT License).
