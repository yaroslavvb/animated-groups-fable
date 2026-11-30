# The Pattern pane with the field under its overlay (part "pattern")

**Differences from the fixed interfaces** (everything else is as specified):
- `createPatternGlue(canvas, opts)`: opts also take `labels` (`'legend'`, the default; `'pills'`; `'none'`), `preserve`
  (preserveDrawingBuffer on the field and overlay canvases, for checks) and `afterFrame()` (called at the end of every
  draw of the pane, for checks). Labels: the **small fixed legend** is the default, not pills: pills cannot be proved
  hop-free through slider steps (below).
- `glue.probe()` returns, per cone point, `{ f, n, q, x, y, css, F, rgb, pixel? }`: device px `x, y` of the copy nearest
  the view's middle, its model point `q`, the field `F` there (float64) and its colour `rgb` (0..255), and with `preserve`
  the field canvas's own pixel there.
- `glue.camera` also carries `W, H, dpr` (the layer's buffer size). Extra getters: `frame, frames, model, kind,
  shownState, fd, look, lines, labels, legend, pills, pillStats, fieldError, waiting, fieldCanvas, layer, pattern`.
  `still(invQ, nextState?, o?)` as pillows.
- Two behaviours differ from PQRS pillows' glue on purpose: `reset()` keeps a flip that waits for the next slider move
  (pillows drops it, and the next move then lays the new cut through the reset view of the old one); and the first
  slider step after a press lays the new cut by the tile of the FLIPPED orbifold (`carry.js`), not of the model after
  the step: pillows' way holds still a far copy of the new pair frame in that one step (measured on 2345: the held
  pair's copies near the middle moved 3-4 css px, a 3.6 x jump of the picture; `dbg-pressjump.mjs`). PQRS pillows has
  that jump today.
- The overlay is the pane's own WebGL shader (generated copy) with **no paper** and a **fixed resolution**
  (`glOpts.fixedScale`): the pane's dynamic resolution while moving (0.40-0.68 of the pixels, then sharp at rest) is
  off, so marks and lines never pop; everything else of the pane's 120 Hz work is kept (the sibling's own tests run).

## Files (page folder `standalone/pqrs-kernel-fields/`)

| file | what |
|---|---|
| `src/pattern/make-pane.mjs` | generator: reads `two-features-two-handles/src/pattern-ext.js`, `pattern-gl.js` and three of its tests, applies exact replacements (each must match its count, or it stops), writes the five files below. `--check`: exit 1 if any is stale |
| `src/pattern/pane.gen.js` | the pane (GENERATED): hooks `onFrame(frame)` (head of every draw), `afterFrame()` (every exit), `onRight(g, kind)` (every right-multiplication of the view by a group element: recentring, set(keepView)'s fold, stepAuto), `onReset()` (firstView); `model.paper === false`; `opts.webgl`, `opts.gl` |
| `src/pattern/overlay-gl.gen.js` | the overlay shader (GENERATED): premultiplied over a transparent ground; `glOpts.fixedScale`, `glOpts.preserve` |
| `src/pattern/glue.js` | `createPatternGlue`, `overlayModel(state, { lines })`, `cameraOf(frame)` |
| `src/pattern/carry.js` | the view arithmetic of a press (`carriedView`, `layModelFor`, `recentreStartView`) |
| `src/pattern/seals.js` | the partition lines: six seals, 1 css px, 75 %, held 0.3 own radii off the cone points; each card's (and the cut's) seals cross-faded with its twin's within 12 % of their loops' tie, so a twin exchange (Twist 0, the wrap) and a press change no line |
| `src/pattern/copies.js` | feature -> cone class, the tile holding a point, copies of a cone point near a point, projections |
| `src/pattern/legend.js` | the fixed legend: per label its mark (inline SVG) on the field's colour at that cone point |
| `src/pattern/pills.js` | the pill option: a tracker (exact through slides and presses) and its DOM |
| `test/pattern-gen.test.js` | the generated files are current; the overlay has no paper; the hooks are there; no build-refused text |
| `test/pattern-pane.test.js` | hooks on a recording canvas: once a draw, the frame's numbers, every right-multiplication reported (carried points keep their screen place through wheel slides, recentring, settle, keepView), no paper |
| `test/pattern-seals.test.js` | the seals, own radii, the twins against flips.js swap, no weight jump through Twist 0 and the wrap, a press changes no line (also at a tie) |
| `test/pattern-pills.test.js` | pills exact through slides and presses; the first step after a press no larger than the next |
| `test/pattern-glue.test.js` | the overlay model; the camera against the layer's pixel convention |
| `test/pattern-sibling-{scroll,gltiles,markscale}.test.js` | the sibling's own pane tests on the fork (GENERATED) |

## The stack in `#pat-wrap` (bottom to top)

`canvas.kf-field` (inserted first; the field, `src/kf/layer.js`, whole pane, buffer = the pane's `round(W dpr) x
round(H dpr)`), `canvas.pat-gl` (hyperbolic: marks, seals, rim on transparent), `#pattern` (2222: marks and seals;
all pointer events), `div.kf-legend` (top left, pointer-events none). The field is drawn inside the pane's own draw
(onFrame), before the overlay, in the same task.

## Checks (browser: `tools/browser.mjs`, the mini's Chrome, Apple M4; dev page `dev/pattern/index.html?sig=3333[&lines=1][&labels=pills][&kf=stub][&pane=300]`)

    node dev/pattern/checks/smoke.mjs            pictures, probe CPU colour vs GPU pixel
    node dev/pattern/checks/check-align.mjs      drawn marks vs the field's rotation centres (device px)
    node dev/pattern/checks/check-sync.mjs       the same on every frame of coast, wheel, Play, slider drag
    node dev/pattern/checks/check-press.mjs      a press changes no pixel
    node dev/pattern/checks/check-film.mjs [--lines 1] [--press-tw -0.01]   jumps in slider films
    node dev/pattern/checks/check-perf.mjs [--lines 1]                      frame times
    bash tools/remote-node.sh --test <test files>                           the node tests on the mini

Results and notes: `S/build/pattern/` (`NOTES.md`, `SUMMARY.md`, `*.json`, `shots/`).
