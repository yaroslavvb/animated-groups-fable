# The Folding: hyperbolic

Private space: https://spacesheep.dev/@yaroslavvb/the-folding-hyperbolic (uuid `e4c1bbea-ecea-4c75-9699-aa7c9f5e18b5`;
versions of 6 Dec 2026: `3aeef9649a86` = commit 85bbdf60, then `feba1d5dc2f0`, the phone header). On the tailnet:
http://intel/scratch/the-folding-hyperbolic/the-folding-hyperbolic.html

[The Folding](../README.md)'s journey, **surface — tile — pattern**, for four orbifolds of the hyperbolic plane, in
the same paper, colours, scrubber and buttons. Asked for on 6 Dec 2026 (dictated, tidied here): "extend the folding to
a couple of hyperbolic orbifolds, so that I can check out the animation and see what it looks like … a similar kind of
style, so that it unfolds in a nice way."

| chip | the orbifold | its cuts (tiles) |
|---|---|---|
| `237` | a sphere with cone points of order 2, 3, 7 | Envelope, Kite, Wedge |
| `2223` | a sphere with cone points of order 2, 2, 2, 3 | Envelope, Book, Hexagon |
| `3∗4` | a punched sphere with a cone point of order 3; its rim is a mirror with a corner of order 4 | Pouch, Kite, Fan |
| `∗237` | a punched sphere; its rim is a mirror with corners of order 2, 3, 7 (a kaleidoscope) | Triangle |

One pane: the Poincaré ball, turned like The Folding's 3D view. The paper is the ball's middle disc, which is the
Poincaré disc, so the flat tile and the pattern are the usual picture of the hyperbolic plane and the fold happens in
hyperbolic space above and below it.

- **Fold / Unfold.** Each orbifold is a kaleidoscope's cell doubled along some of its sides (`src/orbifolds.js`); a
  tile is the Dirichlet cell of a seed (`src/domain.js`). The tile is cut into pieces along the kaleidoscope's lines
  and every piece turns about a geodesic by a rotation of hyperbolic space, θ from 0 to π, so that zipped edges meet
  exactly (`src/fold.js`). The closed surface is then puffed to one side. The puff is the only step that is not a
  rigid motion of hyperbolic space; everything before it is exact.
- **Tile.** Every copy of the tile comes out of its parent by a rigid motion of hyperbolic space (`src/tiling.js`): a
  rotation about a cone point or a slide along an axis a hair above the paper, and a mirror's copy by a half-turn
  about the mirror line, under the paper, so its sand back shows as it turns (a glide does that while it slides). The
  first layer goes zipper by zipper with words for what acts; the later layers go faster, out to 99 % of the disc's
  radius (585 to 8,274 copies).
- **The print** is one design, hyperbolic Paisley: the union of the group's copies of a few commas, baked into a
  distance texture of the tile (`src/print.js`), front teal, back sand.
- **The pattern's mesh.** A copy near the rim is a few pixels wide, so each copy takes the coarsest mesh of a ladder
  whose outline stays within a thousandth of the disc's radius of the true arcs, scaled by its distance from the
  middle (`TOLERANCE`, `NEAR`). Coarser outlines are grown outward by a hair so that no gap opens between copies of
  different meshes; the overlaps show the same print. About 20,000 to 45,000 vertices, 1 to 5 ms a frame in Chrome.
- **The address** holds the state: `#g=<orbifold>&cut=<n>&j=<journey>&view=<az>/<el>/<zoom>` (`g`: `237`, `2223`,
  `3%2A4`, `%2A237`; `j`: 0 the surface, 0.5 the flat tile, 1 the pattern; a key at its default is left out). A viewer
  that frames the page is told (`ss-hash`), throttled as in The Folding.

| path | what |
|---|---|
| `dist/index.html` | the built page, one self-contained file (what is deployed) |
| `src/h2.js`, `src/h3.js` | the hyperbolic plane and space on the hyperboloid: points, isometries, the disc and the ball |
| `src/kaleido.js`, `src/orbifolds.js`, `src/domain.js` | kaleidoscopes, the four orbifolds, tiles and their side pairings |
| `src/mesh.js`, `src/fold.js` | the tile's mesh and its fold |
| `src/tiling.js` | the plan of copies, their motions, the pattern's mesh and outlines, the frame |
| `src/print.js` | the print |
| `src/main.js` | the page: the pure half (scene, lines, marks, the URL) and `start()` |
| `src/page.template.html`, `src/page.css` | the one-pane shell; `page.css` is what it adds to The Folding's `../src/styles.css` |
| `test/` | node:test, 86 tests |
| `dev/browser-check.mjs` | the built page in a real Chrome with real clicks and drags, 36 checks |
| `dev/grow-print.mjs`, `dev/tiles-svg.mjs` | the search that grew the print's commas; the tiles as SVG |

From The Folding, unchanged: the renderer (`../src/render3d.js`), the scrubber (`../src/timeline.js`), the journey
(`../src/journey.js`), the palette and the stylesheet. Rebuild and recheck this page when those change.

```
cd standalone/the-folding
node hyperbolic/build.mjs                      # -> hyperbolic/dist/index.html (about 146 kB, 54 kB gzipped)
node --test 'hyperbolic/test/*.test.js'        # 86 tests, about 6 s
node hyperbolic/dev/browser-check.mjs          # 36 checks in Chrome, about 2 minutes
node tools/shot.mjs --page hyperbolic/dist/index.html --steps steps.json --w 1280 --h 720   # pictures
```

On the mini the browser tools need
`export PLAYWRIGHT_MJS=$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs FOLDING_BROWSER=local`.
`window.__folding` drives the page from a tool: `setOrbifold(id, cut, j)`, `setCut(i)`, `setJourney(j)`,
`setView(az, el, zoom)`, `play('surface' | 'pattern')`, `playTo(j)`, `getState()`.

Publish (a copy under a folder the artifact server serves gives the tailnet link too):

```
cp hyperbolic/dist/index.html ~/drive.unsynced/artifacts/the-folding-hyperbolic/the-folding-hyperbolic.html
~/git0/flush-util/sheep publish ~/drive.unsynced/artifacts/the-folding-hyperbolic/the-folding-hyperbolic.html --private --as-rendered --name '<what changed>'
scp ~/drive.unsynced/artifacts/the-folding-hyperbolic/the-folding-hyperbolic.html intel:drive.unsynced/artifacts/the-folding-hyperbolic/   # off the Intel: the tailnet link is served from there
```

To tell which build is live: `spacesheep read the-folding-hyperbolic -o <dir>` and compare its `<script>` with the
build's (the served shell differs by the service's `data-ss-id` marks; the script and the stylesheet are identical).

## Not built

- The plane pane of The Folding: no drag of the cut, no Wavy, no second print. The cuts are the chips.
- Orbifolds with a handle or a crosscap. They are not a kaleidoscope's cell doubled, so this fold does not make them;
  as with The Folding's torus and Klein bottle the tile would have to bend, which gives a topological picture, not a
  rigid one.
- Spherical orbifolds. They work the same way and are the easiest case: the tiling is finite (60 copies for `532`,
  120 for `∗532`) and closes up into the sphere.
- Safari's engine has not been tried: the M5, the one machine with WebKit, was offline on 6 Dec 2026. The renderer is
  The Folding's, which runs there.

## Choices nobody has judged yet

- The four orbifolds and their cuts; the page opens on the pattern of `237`.
- One pane. The flat pattern is seen at an angle unless the view is turned to look straight down.
- The pattern reaches 99 % of the disc's radius, with coarser copies toward the rim.
- The timing: 6 s for the fold, 7 to 8 s for the tiling.
- The camera's frame is not strictly monotone during the tiling: it can come back in by up to 0.4 % while its middle
  goes from the tile's to the disc's.
