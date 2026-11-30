# The Surface pane printed with the field (the Surface part of PQRS kernel fields)

**Differences from the fixed interfaces** (read first):

1. `src/surface/model.js` is NEW (not in the fixed list): a fork of pqrs-pillows' `surface-model.js` at j = 0 that
   eases the solid near its flat states (below). The page must make its model with
   `createSurfaceModel` from `src/surface/model.js` (src/page.js does). Pillows' model still works with the pane, but
   then the solid pops at every flat state.
2. `showSurface(pane, sm, state, fdOf, look, opts)` also takes `opts.lookOnly` (the kernel panel changed: the model is
   not called) and `opts.ease` (default true), and returns `{ drawn, frame, fd, ease }`. `resetSurface(pane, sm, fdOf,
   look, { reducedMotion })` is added (the reset button's half of pillows' page.js).
3. `createSurfacePane(canvas, opts)`: the API of pillows' surface-pane.js minus `setPrint`, plus `setField(fd, look)`,
   and: `opts.maxDpr` (2), `opts.antialias` (true; false for exact read-back), `opts.fieldBack` (the far side's flat
   tone; default the look's paper x 0.82), `opts.renderer` (a factory, for the tests' spy only); `pane.debug(mode)`
   (0 picture, 1..4 the raw field / point in 24 bits, unlit: checks only); `pane.field` ({ fd, look } shown);
   `pane.charted` now means "the frame shown carries a field". `showFrame(frame, { y })` takes the corners' points
   (default `frame.corners`) instead of `uv`.
4. The renderer copy `src/surface/render3d-field.gen.js` (generated) adds to The Folding's interface:
   `createRenderer(canvas, { field, maxDpr, antialias })`, `setSurface({ …, y })`, `updatePositions(positions, y)`,
   `setStyle({ fieldBack, fieldRaw })`, `stats.field`.

5. Two of pillows' pose rules are changed, both for continuity (model.js): (a) the camera's frame (P4) is no longer
   re-taken in a step when the solid leaves [0.52, 0.96] of it: the radius is clamped to that band continuously;
   (b) Play's steady pose (the level pose) no longer turns in one step where it loses an axis (the cut's seals crossing
   at their middles: 3333 PS|QR, 2222 PS|QR, 4444 PR|QS at Twist -1/4; the first seal along the middles' axis: 2229
   PR|QS at Twist -1/4): of the level pose and the same turned half a turn about each of its axes, the nearest to the
   picture before is taken, and a frame still more than 20 degrees off takes the drag's pose. Whole turns of Play still
   end where they began.

## Files

| file | what |
|---|---|
| `src/surface/make-render3d.mjs` | writes `render3d-field.gen.js` from `standalone/the-folding/src/render3d.js` by 28 anchored edits (each must occur exactly once, or nothing is written); `--check` |
| `src/surface/render3d-field.gen.js` | GENERATED: The Folding's renderer with a field hook: attribute 4 `aY` (vec3) -> `vY`; the field's GLSL pasted into the surface fragment shader; front faces `base = fieldBase(vY)`, lit exactly as The Folding lights its paper; back faces a flat tone; the read-back mode |
| `src/surface/pane.js` | fork of pillows' `surface-pane.js` (main 53a75d1c): field per fragment, `setField`, no print / chart / chainmail; the paper's thickness ("puff") welded at seams and cone points (one direction for all copies of a point, so no crack opens along a seal) |
| `src/surface/show.js` | `showSurface`, `resetSurface` (pillows' page.js showSurface without the bake); the easing's maths (`flatShare`, `flatEasing`, `eigenSym3`, `FLAT`) |
| `src/surface/model.js` | the surface model with the easing (see 1.) |
| `test/surface-render3d.test.js` | the generated renderer is current byte for byte; anchors; what the copy adds; the build's text rules |
| `test/surface-pane.test.js` | what the pane hands the renderer (a spy): y per corner on every frame, no split, the field hook, the shader text, no crack along a seal |
| `test/surface-show.test.js` | press draws nothing; the field is always sm.state's; hold / steady / lookOnly; reset |
| `test/surface-model.test.js` | pose rules (cold, press, relevel, steady incl. the seal crossing), exactness of fat solids, the easing, no pop in 9 sweeps, the continuous camera frame |
| `test/surface-seams.test.js` | float64: the field on both sides of every seal of the real mesh; cone points; invariance under each cone point's turn |
| `dev/surface/` | the harness page (`index.html`, `harness.js`), `drive.mjs` (readback, cone, film, time, shots), `jumps.sh` (jumpscan batch), probes (`probe-*.mjs`, `seams.mjs`), `kf-proto/` (the stand-in for src/kf before it existed; unused now) |

Regenerate the renderer: `node src/surface/make-render3d.mjs` (after reading what changed upstream). Tests:
`node --test test/surface-*.test.js` (24 tests, about 13 s).

## How the print gets on the solid

Every vertex of the solid's mesh carries its point of the PAIR FRAME of the state the mesh was made for
(surface-model's `frame.corners`, the raw chart: per face one developed triangle; faces share no vertices, so no
vertex is split). The renderer interpolates that vector linearly; the fragment shader normalises it (H: onto the
hyperboloid; E: to [x, y, 1]) and colours the fragment `kfColour(kfField(p))` (src/kf/glsl.js). A group element is
linear on these vectors, so the two sides of a seal, which carry y and g y, name the same point of the orbifold at
every fragment: measured seam mismatch 1.5e-13 or less in float64 (192 seal edges, half of them on another lift).
The fd is always `fieldData(sm.state, look)`: after a press the page's state is another cut, but the mesh is still
the old cut's, and so is the field it is printed with, so a press changes no pixel. The far side (back faces) is one
flat tone: it shows through the front at 1 - opacity = 4 %, and costs no field evaluation.

## The flat states (a finding, and what was done)

The exact solid opens like a square root wherever it is flat (Twist 0 and +-1/2 of every card; every change of the
solid's triangulation). Measured: on 3333 one slider step of 0.002 next to Twist 0 moves a cone point 14.7 times the
median step; in pixels (jumpscan, exact solid) 10 jumps of 5 to 9 times the median at Twist 0 and +-1/2. The pane
now shows an EASED solid: of its four cone points' principal spreads size >= wide >= sigma, the thickness sigma is
shown as sigma s(sigma / (0.55 wide)), s(u) = u up to 0.75, 1 from 1.25 on; the squash is made in the solid's own
frame before the pose is fitted, toward the plane through the solid's middle parallel to the cone points' best-fit
plane (toward the centroid's plane the whole solid slid, like a square root, at an asymmetric change of triangulation:
2345 PQ|RS at Twist .31, L 3.8197). Shown thickness ~ |t - t*|. A solid not thin beside its two larger spreads is exact.
Only positions change; the print is exact everywhere. The price: near flat states the solid is drawn flatter than it
is (3333 PQ|RS: s 0.16 at Twist .02, 0.69 at .08, exact from about .1; the slender PR|QS family of 2345 at about 60 %
of its thickness over the fattest half of its Twist circle).
