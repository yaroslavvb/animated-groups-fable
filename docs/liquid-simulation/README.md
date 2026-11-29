# Liquid simulation

Based on [Vladimir Bulatov](https://bulatov.org/)'s work: a WebGL fluid simulation you stir by dragging, with a
dat.gui panel (Start Simulation, solver and splat settings, screenshots) and a symmetry picker. With symmetry
`2222`, the velocity and the dye are symmetrized after every splat by `frag/sym_2222_VelocityShader.glsl` and
`frag/sym_2222_DyeShader.glsl`. The folder also carries his `js/invlib` and `js/grouplib` libraries.

- GitHub Pages: https://yaroslavvb.github.io/animated-groups-fable/liquid-simulation/
- Cloudflare Pages: https://liquid-simulation.pages.dev/ (`bash docs/liquid-simulation/deploy.sh`; the script says
  why wrangler runs from a folder under /tmp)

## Where it came from

`liquid_simulation_v2.zip`, downloaded on 29 Nov 2026; its code is dated Feb–Mar 2022 and the zip Jun 2022. The first
commit of this folder is the zip as received, byte for byte, without its 13 `.bak` editor backups.
`git log -p -- docs/liquid-simulation` shows every change since:

- `index.html`, a copy of `simulation.html`, so the folder's URL opens the app;
- the credit line at the bottom right of both pages, linking Vladimir Bulatov's site and this folder on GitHub;
- this README, `deploy.sh` and `LICENSE-WebGL-Fluid-Simulation.txt`;
- touch input (29 Nov 2026). The touch handlers in `js/fluid_simulation.js` called `updatePointerDownData` without its
  first argument, `canvas`, so every `touchstart` threw a TypeError ("Attempted to assign to readonly property." in
  Safari) and no finger registered: on an iPad only the trackpad stirred the fluid. Now each finger has its own pointer,
  found by its touch identifier, so fingers can land and lift in any order; `touchcancel` ends a touch like
  `touchend`; and the canvas has `touch-action: none`.

## Credits

- Vladimir Bulatov: this version of the simulation, its symmetry option and the `invlib` and `grouplib` libraries.
- The fluid solver is derived from Pavel Dobryakov's
  [WebGL Fluid Simulation](https://github.com/PavelDoGreat/WebGL-Fluid-Simulation) (MIT): the configuration names and
  defaults match (`SPLAT_FORCE` 6000, `PRESSURE_ITERATIONS` 20, `COLOR_UPDATE_SPEED` 10). Its licence notice is in
  `LICENSE-WebGL-Fluid-Simulation.txt`.
- `js/lib`: dat.gui (Apache 2.0, Data Arts Team, Google Creative Lab) and twgl.js 4.21.2 (MIT, Gregg Tavares). Their
  notices are at the top of each file.

## Running it locally

The shaders are fetched from `frag/`, so the page needs HTTP, not `file://`:

    python3 -m http.server 8770 --directory docs/liquid-simulation

then open http://localhost:8770/ and press Start Simulation.

## Known quirks

- The console shows `Globals.LIBRARY_PATH is undefined`: `js/invlib/AnimationControl.js` looks for an optional zip
  library that this page does not set up. The simulation is not affected.
- The canvas is a fixed 1000×1000 CSS pixels, so a smaller window shows part of it.
- `tests_viewports.html`, `tests_drawing.html`, `tests_multiGL.html` and `multi_bufers.html` are the zip's own test
  pages, left as they came.
