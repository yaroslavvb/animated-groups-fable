# Fenchel–Nielsen

Tap two features of a sphere with cone points, press **Cut**, and the geodesic that isolates them carves them off as
a pair of pants: the surface in space comes apart there, and a card with the cut's Length and Twist appears. What was
carved off is a feature too, so it can be chosen for the next cut. The pattern beside it (commas tied to the cone
points, or Voronoi chainmail) is not moved by a cut and not broken by a slider.

- **GitHub Pages:** https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-cut.html
- **Spacesheep:** https://spacesheep.dev/@yaroslavvb/fenchel-nielsen
- **Builds on:** [Two features, two handles](https://spacesheep.dev/@yaroslavvb/two-features-two-handles) (one pair at a
  time, all five kinds of feature), the [Fenchel–Nielsen orbifold explorer](https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen.html)
  (random carvings, Reshuffle) and the Voronoi chainmail of [PQRS weaves](https://spacesheep.dev/@yaroslavvb/pqrs-weaves).

## The ask (Sat 28 Nov 2026, 23:23, session `b28002b1`)

> Create a new page building on …two-features-two-handles that lets me interactively create features to get
> Fenchel–Nielsen pants decomposition … I like the existing visualizations with the surface, and I want to be able to
> click a couple of points, which will then carve it off, and I want my surface to split at that point, which then gives
> me an option to select two more points when it will carve off again. And the existing thing forms a feature, so I can
> select it too. I want a three-dimensional dynamic visualization … This will be a dynamic 3D figure which breaks off, and
> creates extra controls. You should be able to modify controls without getting everything off. Also, I should be able to
> select the features by clicking them on the Poincaré disk and on the orbifold. There should be a button called "Cut",
> which does the cutting of the last two features that I've selected. Call the page Fenchel-Nielsen. Main focus is to
> have a nice 3D visualization where I can select the points on the surface. Also for the pattern, implement something
> like voronoi chainmail parametric pattern. The goal is to be able to visualize the composition without necessarily
> requiring obvious cuts.

with the e-mail thread "Twists of 2222" (Chaim Goodman-Strauss, 25 Nov 2026: between two features there is a shortest
arc; features and arc are a tree; one geodesic separates that tree from everything else; "at each step, the carving-off
geodesic becomes a feature in its own right"; "two 2's together become a new kind of feature … their tree is just a
line"). And, from the PQRS weaves session the next morning (06:57), about the chainmail: *"get rid of the dark lines
visualizing cuts, visualizing centers is sufficient"*; from the explorer session (27 Nov): mark the special points on
the two sides of a cut instead of drawing it, limits on lengths and twists, the parameters in the address.

A second ask reached a copy of the session while the page was being built (Sun 29 Nov 2026, 08:27 UTC, from the
board; `REQUESTS.md`): *"actually maybe voronoi chainmail is an overkill, also give an option (checkbox) to use a much
simpler rendering (ie, commas) that is fast"*. The copy answered that the plain print would be the default and the
chainmail the option (its reading of "maybe overkill"; he did not say which), and that is how it is built.

A third ask, in [the session](https://spacesheep.dev/sessions/claude-code/b28002b1-724b-561c-88f5-e85518377d71) (Sun 29 Nov 2026, after the page was
live; `REQUESTS.md`): *"There are a bit of excessive rotations
there when I select the cut. Can you find a way to rotate the corners less?"* Read as: the cone points of the figure
swing round more than they need to when Cut is pressed. They did: every Cut first gathered the two chosen ends side
by side, spread the others over the rest of the ring, parted the ball, spread both halves out evenly again, and turned
the far piece by the twist the cut was born with (a quarter turn for two opposite corners of 3333). Measured over 188
random cuts on eight surfaces, the cone point that travelled most went through 146 degrees on average. Now it is 22,
and 102 of those cuts move nothing at all (the table below, and "The figure" under How it works).

A fourth ask, from the page's board (Sun 29 Nov 2026, about 11:10; `REQUESTS.md`): *"move the button "Cut" to be right
below the row with P3, Q3 etc, and when the cut becomes available maybe flash or highlight it somehow. The reset view
button should just be a little icon."*

A fifth, from the board a little later: *"If the cut point has been used up and is no longer a valid feature, it should be
grayed out like the other used features."*

## What is built

| his words | here |
|---|---|
| click a couple of points … on the Poincaré disk and on the orbifold | a tap on a spike of the surface, on a collar of the pattern, or on a chip over the surface chooses that cone point; the last two chosen count; Esc lets go |
| a button called "Cut" | right below the row of feature chips, under the first of them (key `C`); it is on only when the two can be cut, and the pane's head says how long the cut would be, or why not |
| when the cut becomes available maybe flash or highlight it | the moment two features that can be cut are chosen, Cut pulses twice (a ring that runs outward) and stays ringed in the yellow of the two chosen until it is used or they are let go; with reduced motion only the ring |
| the reset view button should just be a little icon | a counter-clockwise arrow at the right of the pane's head, 32 px with a 44 px touch area, named "Reset view" on hover and for a screen reader |
| my surface to split at that point | the ball pinches along the loop round the two and comes apart into two pieces with open necks facing each other over a gap |
| the existing thing forms a feature, so I can select it too | a cut is chosen by its rim on the surface, by its card, or by a tap on any cone point it carved off (a cone point that cannot be cut any more stands for its piece) |
| if the cut point has been used up … grayed out like the other used features | a cut with a pair of pants on either side can be cut off with nothing any more: its chip is grayed exactly like the chips of carved cone points, and a tap on it chooses the cut round it, as a tap on those does. When nothing at all is left to cut, no chip is grayed (as before): each then simply chooses its feature |
| creates extra controls | a card per cut: Length, Twist, Join |
| modify controls without getting everything off | the cuts not made yet are hidden coordinates, held still; every slider moves one number |
| rotate the corners less | a Cut pinches the ball where the ends stand. Two that stand side by side: no cone point turns (it was 77 to 223 degrees). Two opposite, or with another between them: they lean about 20 degrees, the rest lean away, and the piece comes off; nothing is spread out again, and no piece is turned to show the twist (it was 208 to 289 degrees for two opposite corners of 3333; now 22 for the lean, and up to 40 more if the piece has to swing aside to stay in sight) |
| a much simpler rendering (ie, commas) that is fast | the print the page opens with: round every copy of a cone point of order p a pinwheel of p commas in its colour, rigid, tied to the cone point (no cells to work out: 2 to 3 ms a frame) |
| voronoi chainmail … without obvious cuts | tick `chainmail`: collars round every copy of every cone point, one colour and one tier per cone point. In either print cuts are not drawn (tick `cuts` for thin lines); pointing at a card marks the cone points on its carved side large |

**Which surfaces.** Spheres with 3 to 8 cone points of orders 2 to 9 that are hyperbolic, and 2222 (flat). Chips for a
few; any other typed in the gray field. Mirrors, crosscaps and handles are refused with a pointer to Two features, two
handles.

## How it works

`src/` (all pure except the last four):

- `hyp.js` the hyperbolic plane on the hyperboloid; motions as 3 x 3 matrices.
- `pants.js` a pair of pants as two copies of a generalized right-angled hexagon: three seam lines with
  `<w_j, w_k> = -c_i`, `c_i = cos(pi/p)` for a cone point, `cosh(L/2)` for a cuff. Two cone points of order 2 squeeze the
  hexagon onto a segment; the same formulas build it (`flat`).
- `tree.js` the state: a tree of pants, each cut with `len`, `tw` and `vis` (0 = a hidden coordinate). `geometry()`
  gives every tile's neighbours (in the cuff's own coordinate, so no large motions have to cancel), `tilesWithin()`
  walks the tiling. The default is the double of the polygon with an inscribed circle (3333: cut length 2.634, as on
  Two features, two handles).
- `carve.js` **Cut**. The shortest arc between the two features is found by walking the hexagon tiles of their piece
  outward (exact distances to tiles, so only tiles within reach are visited). If the cut it gives is a hidden cut, that
  cut is shown. Otherwise the hidden cuts it crosses are given up and that part is cut afresh as a chain grown from the
  new cut (the nearest free end, then the next; seen from a cut the nearest copy of an end always lies beyond it). The
  twists are read off the picture; the new view is laid on the old picture at two cone points, and the cut is refused
  if the pattern would slip by more than 1e-4 anywhere near the centre (only in shapes with cuts longer than about 8).
  Of a pair of pants' two hexagons the one is taken that keeps the twist within a quarter turn, so symmetric shapes
  read twist 0.
- `flat.js` 2222: the pillowcase, area 2, one cut.
- `pattern.js` the collars (Voronoi cell rims, pushed out by 1.08, held back to 0.84 from copies of the same cone
  point; sampled in directions counted from the nearest other cone point, so that a re-cut leaves them pixel for
  pixel) and the scene for the pane.
- `commas.js` the plain print. A comma's place is one angle per cone point, counted from the cone point's own frame
  on its pair of pants (the hexagon's corner, heading along the side that leaves it): a Length or a Twist moves the
  frame, and the commas with it; a Cut that re-cuts the piece re-reads the angles off the picture (`retie`), so no
  comma moves. Sizes are fixed from the surface's default shape and never change.
- `model.js` one set of verbs over both geometries; the address (`#k=…&p=…&c=…`, then `&print=chain` and the commas'
  angles `&a=…`).
- `figure.js` where the pieces stand: each a ball with a spike per cone point (tip angle of a paper cone of that order)
  and a neck per cut, as wide as the cut is long. **The figure** opens flat, the ends of the one piece on a ring; after
  that an end is a point of its ball and moves only when it must:
  - `capPlan`: a Cut pinches the ball along a circle with the two chosen ends on one side and the rest on the other.
    If the smallest circle round the two is free as they stand, nothing moves. If not (two opposite ends have no such
    circle on a ring), the circle is searched for that asks the ends to move least (weighted squares; a neck counts
    for more than a spike, the neck to the parent piece cannot move): for a ring that is a circle round its pole, and
    the two lean towards the pole by about 22 degrees, the rest away by about 16.
  - both halves keep their ends where they stood (`planCut`); where an end stands becomes its HOME, and `relax` moves
    it off its home only as far as a neighbour's foot needs (a longer cut is a wider neck; when it narrows the end
    is back).
  - a cut's `roll` is `base - 2 pi twist`, and `base` is set so that the roll is 0 when the cut is made (and unchanged
    for every other cut, whose twist a re-cut may have re-read): a piece turns only while the Twist slider moves. The
    bead on the far rim is fixed to the far piece where it faces the near bead at twist 0, so the two beads still
    show the twist.
  - `aside`: after ends had to lean, the loop often faces the eye, and the piece that comes off would land in front
    of the other. Then its neck swings aside while the two part, by the least of 4, 8, ... 40 degrees that puts the
    neck 45 degrees off the line of sight with no cone point of either piece behind the other's ball.
  - `planJoin` runs it backwards: the two balls run together with every end where it is (an end leans only if it
    would stand across the loop they meet at), and nothing is spread out afterwards.
  - `pose` places everything; `lensAt` is the pinch (two balls that start as one); half-way through a pinch the
    neck's flared foot stops short of the other ends' feet.
- `gl3.js` WebGL2: balls with per-pixel holes, spikes and necks as surfaces of revolution, labels, picking, turning.
- `disc.js` the pattern on a 2D canvas; `page.js`, `page.template.html`, `page.css`.

## Build, test, check

```sh
npm run build        # the shared classification-of-surfaces/build.mjs -> site/index.html, copied to docs/fenchel-nielsen-cut.html
node --test          # 33 tests, about 10 s: tiling covers the plane once (any tree, cuts to length 7.5), a cut never moves a
                     # cone point's copies, cut after cut down to pants, 2222, collars, the figure's phases join up, a
                     # Cut of two ends side by side turns no cone point, two opposite lean less than 33 degrees, only
                     # the Twist slider turns a piece, a Join is the Cut backwards, no two feet ever overlap at rest
node tools/check.mjs [--url <live url>]   # 70 checks in headless Chrome: taps in both panes, chips, drags, Cut, sliders,
                     # Join, the address, both prints, 2222, typing, a phone, dark; the pattern is compared pixel by
                     # pixel across cuts (0 pixels differ, in either print); the figure's cone points are read before
                     # and after a Cut (0 degrees for two side by side)
node tools/shots.mjs <dir> --steps steps.json   # pictures of any states
```

Deploy: commit and push `main` (Pages serves `docs/`); Spacesheep: copy `site/index.html` to
`~/spacesheep/yaroslavvb/fenchel-nielsen/index.html`, then `spacesheep deploy . --space <uuid> -m "…"` there.

## Choices of mine he has not judged

- The figure is schematic (how the pieces hang together), not metric; a neck's width follows the cut's length.
- Since his 29 Nov ask the figure no longer shows the twist a cut is born with by how the far piece is turned (that
  turn was most of the "excessive rotation"): a piece turns only while its Twist slider moves, and the two beads on a
  cut's rims show the twist (they face each other at 0). So the figure is flat when it opens, and after cuts it is
  whatever the least moving left it; a page opened from an address with cuts in it is still drawn the old way (flat
  at twist 0), because there is no "as it stood" to keep.
- Two opposite ends part front to back (the loop round them passes over the front of the ball). The piece that comes
  off then swings up to 40 degrees to the side when it would hide a cone point from where he looks; so where it comes
  to rest depends on the view at the moment of the Cut. Without that swing it lands in front of the other piece and
  he has to turn the figure to see it; the swing is `aside` in `figure.js`, one line to take out.
- The loop Cut will pinch is drawn dashed on the ball when nothing has to move first; otherwise only the arc between
  the two (over the front, for two that stand opposite).
- A label of something that stands behind another piece's ball is not drawn; a cut's number sits on the side of its
  rim that faces the eye.
- A cone point that cannot be cut any more stands for the cut that carved it off (so a carved pair is chosen with one
  tap, in either pane).
- The plain print is the default and the chainmail the option; the commas are pinwheels at the cone points (not one
  large comma per tile as on the Classification page: a comma there would have to be re-laid at every cut).
- Cuts are not drawn in the pattern unless `cuts` is ticked; a chosen cut lights the commas (or collars) of what it
  carved off.
- The hidden coordinates: when a cut crosses hidden cuts, the twists of neighbouring visible cuts are re-read and
  their sliders may show new numbers (the pattern does not move).
- Lengths 0.6 to 7, twists within half a turn; a cut longer than 8 is refused.
- Eight colours, one per cone point (blue, vermillion, green, purple, as on PQRS, then four more).

## Not built

- Mirrors, crosscaps, handles (Chaim's other features); more than eight cone points.
- The pattern on the surface itself (the figure carries only the cone points' colours).
- A twist beyond half a turn; a flip that re-cuts without joining first (Join, then Cut).
- Safari / WebKit and a real phone were not run; the check is Chrome only.
