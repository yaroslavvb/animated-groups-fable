# PQRS pillows

One self-contained page: the orbifold PQRS (a sphere with four cone points of orders P, Q, R, S) drawn in space as
**the exact solid whose surface it is**, a tetrahedron with pointed corners, beside its symmetric pattern, with
**three coupled partition cards**. Each of the three ways to pair the four cone points has its own loop, Length,
Twist and **colour**; moving any slider moves the other two cards' numbers, and touching another card changes
nothing at all on the page.

- Live: https://spacesheep.dev/@yaroslavvb/pqrs-pillows and https://yaroslavvb.github.io/animated-groups-fable/pqrs-pillows.html
- `SPEC.md` is the build's first spec (27 Nov, afternoon); its § "v2" at the top says what replaced what. This file
  says how the page is now and how to work on it.

## The request it answers

Yaroslav Bulatov, Fri 27 Nov 2026:

> Come up with a way to visualize PQRS decomposition described in
> https://spacesheep.dev/@yaroslavvb/critique-of-chaim-s-reply . In particular, I'm interested in having a
> visualizaiton of the pillow. Create a separate PQRS orbifold visualizer that lets me change twist/length, but I want
> to see this also in the surface visualization, ie, there's twisting happening in
> https://spacesheep.dev/@yaroslavvb/twist-of-2222#l=1&t=0&c=0.296, I want to see this kind of twist and
> lengthening, but also, I should be able to change my parameterization using geometry preseving local flips […]
> Find a way to do those flips without changing the visualization of the actual symmetric pattern (poincare disk or
> flat for the 2222 use-case).

And the same day, in two sibling sessions (`SPEC.md` § 0): *"simultaneously give controls for all partitions … I
should be able to adjust the twist between two pairs and simultaneously see the sliders adjust for the other choice
of pants"*; *"use two different colors to mark special points on two different sides of the twist"*; *"I want to
have some kind of pattern which covers the entire pillow"*.

And on Fri 27 Nov 2026, 22:55, about the first version (this file's § "What changed on 27 November, late"; the
message is the first of https://spacesheep.dev/sessions/claude-code/94cfed98-d56b-5611-97e6-34341fb98c60, and the
fixes are the commits `a2de3b78`, `7238d8f1`, `60ed340f`, `25456d34`):

> I don't want to switch colors, so the lines between different edges should keep their colors. I should be able to
> adjust different sliders, and when I switch between sliders, there shouldn't be any change. The only change will be
> when I'm actually moving the slider, so maybe the image can always be painted there correspondingly. The surface
> currently looks quite wobbly maybe find a better surface parameterization

And on Sun 29 Nov 2026, 09:52, from the page's own Session tab (it reaches the session as a message from
"spacesheep.dev board", message `G0W82HPM3J4W`; this file's § "The Voronoi chainmail"):

> add a checkbox called "Voronoi chainmail" which for the pattern, impplements Voronoi chainmail from
> https://spacesheep.dev/@yaroslavvb/pqrs-weaves

And the same day, about 11:00, again from the Session tab (message `JXP3SEAA4N26`; this file's § "A Twist that
plays"):

> the twist controls should have a button which plays the twist in a loop, like was done for the
> https://spacesheep.dev/@yaroslavvb/pqrs-weaves animation

And the same day, about 12:10, typed in the session (this file's § "The chainmail, interlinked"):

> Is it possible to make the chainmail interlinked and have the twists proceed without breaking the chain? This would
> certainly require making the individual rings larger. Analyze if it's possible, and if it's possible, proceed and
> do it.

What started it is Chaim Goodman-Strauss's reply to Two features, two handles, public on the critique page linked
above: *"So the PQRS orbifold is made of two of these pillows, each with two regular corners and with one joining
loop."* The page is built from that reply as Yaroslav Bulatov understood it; Chaim Goodman-Strauss has not seen it.

## What is on the page

| Part | What it shows |
|---|---|
| Presets `2222 3333 2223 2345 4444` and a text field | four orders, each 2 to 9; 2222 is flat, the rest hyperbolic |
| Pattern pane | the pattern in the Poincaré disc (the plane for 2222), from Two features, two handles; on it, at all times, every partition's two seals (bold) and its loop (thin) in the partition's colour |
| The box `Voronoi chainmail` in the Pattern pane's head | ticked: PQRS weaves' Voronoi chainmail in place of the commas and the partitions' lines, in both panes (a collar round every copy of every cone point; on the solid one ring round each); unticked (the page opens so): everything as it was |
| The box `interlinked` in the chainmail's key | the two collars of each pillow of the loop moved last are linked (larger rings, each under and over its mate); a Twist slides the two pillows' rings over one another and never undoes a link |
| Surface pane | the solid, a turntable; the pattern's own commas printed on it; the same six seals and three loops; the cone points labelled `P3` … |
| Three cards `PQ\|RS` blue, `PR\|QS` vermillion, `PS\|QR` purple | Length and Twist of each partition's loop; all three are equals, none is shown as "active". The name of each Twist row is a play button: it runs that Twist round and round |
| The pillows of each partition, a table | for each partition its two pillows: corners, loop, seal, heights, area; a line that says the solid is exact, when it is flat, and when a loop has left the edges |
| Journey: Join, Part, a scrubber, three chips | one move from the `surface` to the `open crowns` and back: one press each way; along the loop of the partition its chips choose |
| Tutorial tab | six short sections with the formulas (`src/tutorial.html`) |
| Address | `#k=<orders>&m=<marking>&l=<Length>&tw=<Twist>[&tri=…][&j=<journey>[&jp=<loop>]][&print=chain \| linked][&v=<az>,<el>]` |

## What changed on 27 November, late (his three asks, 22:55)

**1. The colours stay.** A partition owns a colour for good (`src/colors.js`; the same three values in `page.css`):
its two seals, its loop, its card, its rows of the table. The first version painted "the active partition's first
pair blue, its second pair orange", so the colours jumped from line to line with every card touched. Blue and
vermillion are the two he had; the purple `#882E72` is the third that stays apart from both for every kind of
colour vision (checked with the dataviz validator on white, on the print's paper and on its comma tone, all pairs:
worst pair purple against blue under deuteranopia, 10.5 where 8 is the target). On the print the vermillion has a
contrast of 2.35 : 1, so colour is never the only sign: a seal is also named by the two labelled cone points it
joins, a card by its letters.

**2. Switching between sliders changes nothing.** Three things had changed when another card was touched: the
colours (above), the pillows' two paper tones, and the surface itself, which was carried onto another mesh and
relaxed again (2.6 to 5.8 px). Now:

- everything drawn is drawn for all three partitions at once, so there is nothing to switch;
- the solid does not depend on which loop is the engine's cut (below), and neither does the table;
- a flip (the engine taking another loop as its cut) is **not an event for either pane**: nothing is redrawn. The
  Surface pane keeps the picture it has (`surface.sm.state` is the state it was made for); the Pattern pane keeps
  its model and remembers the flip's motion (`pattern-glue.js` `still`), and lays the new cut's model where the
  picture is when a slider next moves;
- on 2222 the shared pattern pane sizes its marks by the engine's tile, another polygon for every cut:
  `pattern-glue.js` hands it a size of the orbifold's own instead.

Measured by `tools/check.mjs` ("switch"): press and release on another card's slider, on 3333, 2345, 2223 and 2222,
desktop and phone: **not one pixel differs** in the Surface pane, the Pattern pane or the cards.

**3. The surface is exact, not relaxed.** See the next section. The solver (`src/solver.js`, a mesh relaxed toward
the right lengths in ordinary space: 0.5 to 1.1 % mean stretch, uneven to look at) is gone; it is in the history
at `295f1921`.

## The solid (`src/solid.js`)

Three loops, one for each pairing, any two meeting twice, have six seals that do not cross: they cut the orbifold
into four geodesic triangles, glued as the faces of a tetrahedron. A tetrahedron of hyperbolic 3-space with those
six edge lengths has faces congruent to the four triangles, glued the same way: **its surface is the orbifold,
exactly**, creased along the six seals. (2222: a Euclidean tetrahedron, the solid of Twist of 2222.) By
Alexandrov's theorem there is exactly one such convex solid for every metric, flat ones included, so it does not
depend on any choice of loops.

- **Which three loops.** Only one triangle of loops has its seals along the edges: the reduced one, in which no loop
  is longer than its twin (an edge is the shortest way between its ends). `reducedTriangulation` gets there from the
  cards' triangle by twin moves on the developed picture; `swaps` counts them. In 360 random states the tetrahedron
  existed for the reduced triangle every time (`test/solid.test.js`).
- **Where it is flat.** Exactly where the orbifold has a mirror through its four cone points: Twist 0 and ±1/2 of a
  loop that runs round two edges. Every preset opens there: a doubled quadrilateral, as Twist of 2222 opens on its
  "square envelope". The thickness grows like the square root of the Twist.
- **How it is drawn.** Vertices on the hyperboloid of R^{3,1} from the six cosh of distances, moved so that their
  middle is the origin, shown in the Poincaré ball at twice its scale: faces are caps of spheres, edges arcs of
  circles. Each face is cut into 4^5 triangles by halving (even hyperbolic size); every vertex keeps its point of
  the engine's pair frame, which is what the print's chart needs (`print3d.js chartOf`).
- **Lines on it.** `trace(a, b)` lays any geodesic of the pattern on the solid by walking the developed triangles,
  with a point at every edge crossed: the cards' seals and loops, on any lift. Seals of the reduced triangle are
  the edges themselves; a loop dragged longer than its twin has seals that cross the faces (the table's line says so).
- **The pose** (`src/surface-model.js`). A cold start lays the first pair below, its seal along y, the other pair
  above. While a slider moves the solid is turned as little as can be from the last picture (the best rotation of
  the four named cone points), and the moved card's first pair is held still (weight 30 to 1): the same pair the
  Pattern pane keeps in place (the engine's picked pair of that cut), so in both panes a Twist shows as the other
  pair moving against it. The reset button lays it level again.

Why not ordinary space: two smooth faces that meet at an angle along a curve that is a geodesic of both force that
curve to be straight, so a surface of curvature −1 with the faces of a tetrahedron, creased along geodesics, would
have faces with the Euclidean angle sum (the Tutorial, § 2).

## The journey (`src/journey.js`)

From the `surface` to the `open crowns`, in ONE move: the solid is parted along one partition's loop while each
pillow opens along its seal onto its crown. One press of **Part** runs the whole way, one press of **Join** runs
back; the scrubber can be dragged to any place between. (His ask, Sat 28 Nov 2026, 22:05, on the page's Session tab:
*"the part and join should have a 1 stage animation not a 2 stages of animation. I should only want to click once to
fully unzip"*. Until then the way had a stop in the middle, "two pillows", and two more words, Zip and Unzip.)
`surface-model.js journeyPhases(j)` has the two motions as shares of the way: parting is done by `j = 1.1`, opening
runs from `j = 0.4`; they overlap, so a run never comes to rest before its end.

**Which loop is the journey's own choice** (the three chips "part along", `ui.jp`, `&jp=` in the address): no slider
changes it, and pressing a card's slider while the pillows are open changes not one pixel (`tools/check.mjs`
"journey").

- **Cells.** In the loop's own chart (Fermi coordinates about it) a pillow is the strip between the loop and its
  roof, the seal's copies laid end to end: a convex strip. Every face of the solid, a triangle of the pattern's
  plane, is cut into cells that each lie in one copy of one pillow's strip: a polygon is moved by the group until its
  middle lies in a strip (`fold`: turns about the copies of a pillow's first cone point, as `pillow.js toPillow`
  walks), cut by the strip's lines, and what sticks out goes round again. Eight cells when the loop runs round two
  edges, more when it has left them, four when one pair is a pair of 2s.
- **Two places a point.** A cell's point has true Fermi coordinates, hence its place on the crown
  `r = (L / 2π) cosh s` (exact in ordinary space up to the rim `arsinh(2π / L)`; a flange past it; a tube for 2222),
  and, as a point of its face, its place on the solid. The two sides of a seal are different cells, so the seal can
  open; the two sides of the loop are different cells, so the pillows can part. Checked in `test/journey.test.js`:
  the crowns' area is the orbifold's (within 1.2 %, the triangles' chords), and a side's length on the crown is its
  length in the pattern's plane (within 2 %).
- **The frames** (`surface-model.js frame(j, part)`, `j` from 0 to 2): the pillows part by a gap along the line
  through the two seals' middles; each pillow goes from its closed shape to its crown, laid on the solid by the best
  rigid motion (so the crowns stand where the pillows stood) and turned back gradually, so the shape opens instead
  of cross-fading. One mesh for the whole way; the other partitions' lines fade out in the first eighth of it.
- A pair of 2s in a hyperbolic orbifold has no pillow of its own: its pillow is its seal, lying on the loop, and
  the other pillow is the whole surface. The line under the table says so.

Cost: the journey's mesh is made anew for every slider frame while the solid is parted, about 10 ms in headless
Chrome on the Intel (`node dev/solid/perf-journey.mjs`: 17 to 34 ms a frame in all, against 12 to 16 closed).

## The Voronoi chainmail (`src/chainmail.js`, `src/chainmail-layer.js`)

His ask of Sun 29 Nov 2026 (above). It is solution 5 of [PQRS weaves](https://spacesheep.dev/@yaroslavvb/pqrs-weaves),
"Intrinsic Voronoi Chainmail Collars" (`docs/pqrs-weaves/weave-math.mjs` `computeVoronoiPrototypes`), built again on
this page's own engine imports, with that page's defaults: collar overlap 1.08, cone tiers P over Q over R over S, no
Interlink, its parchment palette (P `#0072B2`, Q `#D55E00`, R `#009E73`, S `#882E72`).

- **A collar.** Round every copy of every cone point: the rim of that copy's Voronoi cell among all copies of all four
  cone points, pushed out to 1.08 of the half distance toward cone points of another name (neighbouring collars lie
  over one another and link) and held to 0.84 of it toward copies of its own name (two collars of one colour never
  touch). The cell is worked out in the chart round the cone point in which straight lines are geodesics (the Klein
  disc; the plane for 2222): a convex polygon, one cut a neighbour, nearest first, until no farther cone point can
  cut. `exact` says that every cone point near enough to cut was looked at (the tiles are walked out to 3.4, then
  4.6, 5.8, 6.8 until it is so). The polygon is handed over as about 36 points evenly spaced along it, rounded by two
  passes of averaging, the same under the cone point's own turn.
- **It belongs to the orbifold, not to a cut.** Nothing in it reads which loop is the engine's cut except to find the
  cone points: `test/chainmail.test.js` makes each other partition the cut and finds the same cells, corner for corner.
  It moves continuously with every Length and Twist.
- **In the Pattern pane** (`chainmail-layer.js`, `pattern-glue.js` `setChain`) it is drawn on a canvas of its own lying
  over the shared pane's two, opaque where the pane draws. The pane goes on underneath exactly as it is: its view, its
  slide, the stillness of a flip. So unticking the box shows the commas as they were, pixel for pixel, and a flip
  changes nothing in the chainmail either (it is drawn for the state the pane last drew). The pane has no word for
  "the view moved", so while the box is ticked its view is read every frame and the chainmail redrawn when it changed.
  The pane's own layout (the middle of the view, a unit in px) is read off the pane with `projectTile`, not copied.
  The look is PQRS weaves' layered mode: pale floor; the cells' own rims thin and pale; the collars tier by tier, each
  a soft shadow, a dark edge, its colour and a light middle line, as wide as the pattern is large there (the disc
  thins toward its rim; 5 to 9 px at the middle); the cone points in their colour and their own shape (P a disc, Q a
  square, R a diamond, S a triangle). The partitions' lines are not drawn (his words about the chainmail on PQRS
  weaves, 29 Nov, 06:57: *"get rid of the dark lines visualizing cuts, visualizing centers is sufficient"*).
- **On the solid** (`surface-model.js` `frame(j, part, { chain: true })`) each collar is ONE closed ring round its
  cone point (the collar's first turn: the cone point's own turn closes it), laid along the faces and over the edges
  by `solid.trace`, a dark edge under its colour, S first and P last; the paper is plain (no commas are baked) and the
  cone points' dots take their collars' colours. Under way in the journey the rings fade out in the first quarter, as
  the other partitions' lines do, and the loop the solid parts along is drawn as always.
- **Cost** (`node dev/solid/perf.mjs --chain`, headless Chrome on the Intel, device scale 2): a slider frame with the
  box ticked is 9 to 11 ms of script on 3333, 15 to 16 on 2345, 11 on 2222, against 13 to 17 with the commas (nothing
  is baked for the solid meanwhile). Of it the collars are 3 to 5 ms a state (worked out once and shared by the two
  panes: `chainmailOf` keeps the one made for a state), their copies in sight 2 to 5 ms, the drawing 2 to 4 ms.

## The chainmail, interlinked (`src/chainmail.js`, the box `interlinked` in the chainmail's key)

His question of Sun 29 Nov 2026 (above). PQRS weaves had an Interlink mode (every collar Hopf-linked with all its
neighbours) and took it out again the same day (`0f3009e3`): its links opened and closed as the Twist moved.

**What cannot be** (`src/chainmail.js`, head; `test/chainmail.test.js` "what cannot be"). Let the cut's Twist go round
once. The orbifold is the one it was, and so is every picture of it; but in the plane every copy on one side of a
lift of the loop has slid by one whole period of the loop against the copies on its other side: that is what a Twist
is. Two rings that are linked stay linked for as long as neither is broken, wherever their cone points go. So a ring
linked with a ring across the loop would, after n turns, be linked with a ring n periods away. On 3333 the copy of R
that stands 1.76 from P at Twist 0 is 3.40 away after one turn, 5.97 after two, 8.60 after three, and a collar
reaches 1.1 (1.3 where it is linked; `node dev/solid/probe-apart.mjs`): larger rings buy turns, a ring's reach of 1.3 more for each one, and never the endless loop the play
button runs. If the picture is to be the same after every turn, a ring must be linked with all the copies along the
loop or with none. **Nothing can be linked across the loop that is twisted.** And any two of the four cone points are
parted by one of the three loops, so nothing stays linked under the Twists of all three cards.

**What can.** The copies that do not slide against one another are those of one pillow of the loop. So the two
collars of each pillow of the cut are linked, for ever:

- toward its mate a collar reaches 1.4 of the half distance instead of 1.08 (the rings are larger there, as he
  foresaw), the two lie over one another round the middle of the seal, and each goes under and then over its mate
  (each collar is over at the crossing on its left as it looks to its mate). Round a cone point of order n there are
  n mates: a tree of linked rings, one tree for each lift of a pillow; on 2222 they are chains;
- the two pillows are two layers. The pillow of P lies over the other everywhere; a Twist slides one layer over the
  other, and nothing is undone: `test/chainmail.test.js` goes round the Twist on five orbifolds (the two collars
  cross twice at every step; two collars of one colour never touch), `tools/check.mjs` plays a Twist in the browser
  for 6.6 s and reads the links at 44 moments;
- the cut is the loop whose slider moved last. A press on another card's slider changes nothing (as everywhere on
  the page); once that slider moves, the links are those of that card's pillows. That is the one moment rings are
  taken apart, and by the paragraph above it cannot be avoided;
- **not at every Length.** With a long loop the two cone points of a pillow stand far apart and copies of their own
  names come between them, and two collars of one colour never touch (an order-2 turn exchanges two such copies:
  were they to cross, they would be linked across the loop). `freeToLink` tries the Twists round a whole turn and
  links a pillow only if at every one both collars keep the middle of the seal: it depends on the Length alone, so
  a Twist never undoes a link and never makes one. On 3333 a pillow is linked up to Length 4.25 (it opens at 2.63),
  on 2222 up to 1.69 (opens at 1); beyond, its two collars are the plain ones, one lying on the other, and the key
  says "no room at this Length";
- on the solid the same: pillow by pillow its two rings, and the piece of one that lies over the other drawn again
  on top; in the address `print=linked`.

## A Twist that plays (`src/play.js`, `state.js` `turnTwist`, `page.js`)

His ask of Sun 29 Nov 2026, about 11:00 (above): as on [PQRS weaves](https://spacesheep.dev/@yaroslavvb/pqrs-weaves),
whose every slider row begins with a small round play button and whose Twist plays at 0.16 turns a second, coming
round at the end of its range.

- **The button** (`cards.js`). The name of a Twist row is the button: "Twist" and a small round mark, a triangle
  that turns into two bars in the card's own colour while that Twist plays. One Twist plays at a time. The same
  button stops it; so does a slider grabbed or moved with the keys, another orbifold, an address, the Tutorial tab.
  The play is not written into the address (the Twist it stops at is).
- **Round and round** (`state.js` `turnTwist`). A Twist is read up to whole turns: the far pair's chain of copies is
  the same row of points at Twist `tw` and at `tw - 1`, each named two steps on. So at +1/2 the state is written anew
  at -1/2 with the triangle's index moved by two (`oneTurnOn`), and nothing of the orbifold, of the three loops or of
  their numbers changes: only the cut's own number, and its slider's thumb goes from one end to the other.
  `test/state.test.js`: the same seals and numbers on both sides; a whole turn in small steps returns all three
  cards' numbers. In the browser the Pattern pane differs by 0.13 % of its pixels by 1 of 255 across that moment.
- **What does change on the way**, as under a drag: at Twist 0 and at ±1/2 one of the two other cards' loops is as
  long as its twin and gives way to it (its Length goes on, its Twist changes sign, its lines in the Pattern pane go
  over to their mirror images). In an endless twist a loop has to be let go somewhere; this is the one place where
  nothing else moves. Each of the two other cards does it once a turn.
- **The solid's pose** (`surface-model.js` `update(state, { steady: true })`). Under a slider the solid is fitted step
  by step to the picture before; played round, that drifts (after one turn the cone points stood 0.14 to 0.5 of the
  solid's size from where they began, and further every turn: `node dev/solid/probe-play.mjs --fit`). While a Twist
  plays the pose is therefore a function of the state: the level pose of the cut's own two pairs (the first pair's
  seal along one line, the other pair turning about the line through the two seals' middles), turned once and for
  all by what the picture was turned by when the play began. Nothing jumps at the start, and every whole turn ends
  exactly where it began (`test/play.test.js`).
- **The pace** (`play.js`). 0.16 turns a second, a whole turn in 6.4 s. One thing is this page's own: at Twist 0 and
  ±1/2 the solid is flat and its thickness grows like the square root of the Twist's distance from there, so at an
  even pace it would go through the flat state in three frames (a sixth of its size in one of them). Within 0.006
  of a flat Twist the pace is the square root's instead: the solid closes and opens at an even speed (no frame moves
  a cone point by more than 6 % of its size), and the Twist is slower for 0.15 s.

## Files

| File | What |
|---|---|
| `src/solid.js`, `test/solid.test.js` | the solid: reduced triangle, the tetrahedron, the developed walk, mesh, traces |
| `src/surface-model.js`, `test/surface-model.test.js` | what the Surface pane is handed: the solid's mesh, every partition's curves, marks, the pose |
| `src/journey.js`, `test/journey.test.js` | the journey: the solid cut along one loop into cells, each point's place on the crowns |
| `src/colors.js`, `test/colors.test.js` | the three partitions' colours (and that `page.css` has the same) |
| `src/chainmail.js`, `src/chainmail-layer.js`, `test/chainmail.test.js` | the Voronoi chainmail: the four collars of a state and their copies near a place (pure); its drawing over the Pattern pane, the palette |
| `src/flips.js`, `test/flips.test.js` | the three loops, their numbers, a flip and its motion |
| `src/state.js`, `test/state.test.js` | presets, typed orders, cards, activation, numbers, address, the pillows in numbers |
| `src/pillow.js`, `test/pillow.test.js` | one pillow {p, q, L}: its six data, Fermi charts, the crown (the table and the journey read them; its meshes are no longer drawn) |
| `src/surface-pane.js` | the renderer's glue (The Folding's `render3d.js`), the look by partition, the turn of a reset |
| `src/print3d.js`, `test/print3d.test.js` | comma outlines baked into a signed-distance texture; chart points |
| `src/play.js`, `test/play.test.js` | the pace of a Twist that plays; the tests of its button, of the solid's pose meanwhile |
| `src/cards.js`, `src/pattern-glue.js`, `test/cards.test.js`, `test/pattern-glue.test.js` | the three cards; the Pattern pane with all three partitions' lines, left alone on a flip |
| `src/page.js`, `src/page.template.html`, `src/page.css`, `test/page.test.js` | the page |
| `src/tutorial.html` | the Tutorial tab's text; `node dev/integration/paste-tutorial.mjs` puts it between the template's markers |
| `src/flat2222.js`, `test/flat2222.test.js` | Twist of 2222's own solid, copied: no longer drawn, kept as the witness `test/solid.test.js` checks 2222 against |
| `test/contract.test.js` | pins what the page leans on in files it does not own |
| `tools/check.mjs` | the built page in headless Chrome |
| `site/index.html` | the build |
| `dev/solid/` | this round's tools: `probe.mjs`, `probe-journey.mjs` (the solid and the journey in numbers), `shot.mjs` (pictures of states), `perf.mjs`, `perf-journey.mjs`, `pixdiff.mjs`, `diffmap.mjs`, `sheet.mjs`, `crop.mjs` |
| `dev/core`, `dev/pane`, `dev/shell`, `dev/surface`, `dev/final`, `dev/integration` | the first build's scratch (27 Nov, afternoon). What imports the solver or the old surface model there no longer runs |

Nothing is copied from the sibling pages except `flat2222.js`; the rest is imported by relative path (`SPEC.md` § 2.1):
the engine and the Pattern pane from `../two-features-two-handles/src/`, the 3D renderer and the print bake from
`../the-folding/src/`, the slider, the address helper, the geometry helpers and the build from
`../classification-of-surfaces/`. Those files belong to other pages and change under this one: that is what
`test/contract.test.js` is for.

## Test

```sh
cd standalone/pqrs-pillows
node --test                              # every module's tests (no browser; 141 passed in 30 s on the Intel, 29 Nov)
node --test test/contract.test.js        # under a second: run it after every fast-forward of the branch
```

`test/contract.test.js` fails when a sibling page's file stops giving what this page reads: a name of the import
block of `SPEC.md` § 2.1, any name a file in `src/` imports from outside this folder (read off the source), the
engine's opening numbers (3333 at L 2.633916, 2345 at 2.535706, 2223 at 1.316958, 2222 at 1), the keys of
`buildPatternModel` and `centredFor`, the frame `home = Pmat · X(s, θ)` the print on the surface stands on, `recut`'s
`Q` and `invQ`, the tile motions, the SDF bake, the renderer's methods. It cannot run `createPattern` or WebGL
(no DOM): the pattern's methods are pinned by name in the source text, the renderer through its no-WebGL stub.

## Build

One HTML file, with the shared build of Classification of Surfaces (esbuild, MathJax at build time):

```sh
cd standalone/pqrs-pillows
npm run build        # = from ../classification-of-surfaces:
                     #   node build.mjs --template ../pqrs-pillows/src/page.template.html --entry ../pqrs-pillows/src/page.js \
                     #        --css src/styles.css,../two-features-two-handles/src/page.css,../pqrs-pillows/src/page.css \
                     #        --out ../pqrs-pillows/site/index.html
```

- The build refuses a page with a second `<script>` or `<style>`, a `<link>`, an `<img>`, an `<iframe>`, a CSS
  `url()`, or a URL off its allow-list (`https://spacesheep.dev/@yaroslavvb/…`,
  `https://yaroslavvb.github.io/animated-groups-fable/…` and a few more: see `build.mjs`).
- It rewrites the tracked `../classification-of-surfaces/src/gen/math.js` with the same bytes: leave it. Two builds
  at once clash on that file: a build that is not the page's own goes elsewhere with `--out`
  (`node dev/words/build-page.mjs` builds the whole page into `dev/words/page.html`).
- A publish refuses a page that holds any of three letter sequences (`SPEC.md` § 1.8 names them) anywhere, also
  inside identifiers; `tools/check.mjs` looks for them in the built file.
- Formulas are written `\( … \)` and `\[ … \]` in the template and typeset at build time; an undefined command
  stops the build.

## Check (the gate before the page is shown)

```sh
node tools/check.mjs --budget 800         # site/index.html, desktop 1280x900 and phone 390x844, about 4.5 min
node tools/check.mjs <file | url> [--only desktop|phone] [--shots <dir>]
node tools/check.mjs --compare a.png b.png        # no browser: the pixel measures on two saved pictures
```

Playwright with the system Chrome (paths at the top of the file; `PLAYWRIGHT_MJS` and `CHROME` override them). One
line a check, `ok …`, `FAIL …` or `skip …` (a part of the page that is not there), exit code 1 on any `FAIL`:

- no console error, no page error; both panes draw; each preset chip opens, and four typed orders;
- a drag of a card's Twist changes the other two cards' numbers and the Surface's pixels; the same for its Length;
  a drag on a card that is not the cut makes it the cut;
- the table has its six rows and the line that says the solid is exact;
- **colours**: the three cards wear three colours, the same after each of them was made the cut;
- **switch**: on 3333, 2345, 2223 and 2222, each after a Twist drag: press and release on another card's slider
  (Twist, then Length, then back). Gate: no pixel differs by more than 1 of 255 in the Surface pane, in the Pattern
  pane or in the cards, read off screenshots of the three elements; on the built file none differs at all (inside
  the spacesheep viewer on a phone-size screen the browser's compositing moves about 2 % of the pixels by exactly 1). Each run prints a gauge first, for the reader (what a shift of
  the Pattern picture by one device pixel would read);
- **journey**: one press of Part runs from the surface to the open crowns (the scrubber is under way after 0.7 s
  and rests at its end), one press of Join runs back to the same solid; opened, pressing another card's slider
  changes nothing; choosing another loop does, and back on the first loop the crowns are the same. These pictures
  are taken without the cone points' labels: the renderer keeps a label on its side of a cone point until another
  side is clearly better, so after a round trip a label may sit elsewhere while the solid is the same to the pixel;
- **chainmail**: the box ticked by a press on its label: both panes change, every collar had all its neighbours, each
  cone point's mark lies where the pane itself has that cone point (also after the pattern is slid), the address
  says `print=chain` and opens ticked in a browser of its own; unticked: both panes as they were, no pixel differing
  by more than 1 of 255. Then the **switch** lines again with the box ticked, on 3333 and 2222;
- **interlinked**: the chainmail's `interlinked` box: on 3333 R with S and P with Q are linked; card 1's Twist played
  for 6.6 s (it comes round once): both links are there at every one of 44 reads; another card's slider pressed
  changes no pixel; after that card's Twist moved the links are Q with S and P with R; the address says
  `print=linked`;
- **play**: card 2's play button pressed (a card that is not the cut): its Twist rises read after read, comes round
  once in 4.5 s, no card's Length jumps, both panes move; card 3's button takes over (one at a time); the same button
  stops it and the numbers rest; a press on another card's slider stops a play;
- nothing is wider than the screen; the panes stay side by side; on the phone, tap targets of 44 px and 16 px field text;
- opening the address again restores the state; the Tutorial tab has its sections, typeset;
- the built file holds none of the three refused letter sequences.

On the build of 29 Nov (with the chainmail's, the play's and the links' lines): 93 ok, 0 FAIL, 0 skip in 267 s.

`node dev/solid/perf.mjs`: script time of a slider frame in headless Chrome on the Intel, at device scale 2: 12 to
16 ms, of which the solid 1.4 ms, the print's bake 3 to 9 ms, the Pattern pane 2 to 6 ms.

## Deploy

- **spacesheep**: space `75f2b910-0d2a-4d4a-a85e-2b1b7e8f220c` (https://spacesheep.dev/@yaroslavvb/pqrs-pillows,
  anyone with the link). Copy `site/index.html` into a folder of its own (`~/spacesheep/yaroslavvb/pqrs-pillows/`) and
  `spacesheep deploy . --space 75f2b910-0d2a-4d4a-a85e-2b1b7e8f220c --base <the live version's sha> -m "<what changed>"`;
  `spacesheep versions pqrs-pillows` lists the versions (the CLI is signed in on the Intel and on the mini).
- **GitHub Pages**: `npm run build` also copies the page to `docs/pqrs-pillows.html`; commit both and push to main.

## Not built

Mirrors, crosscaps, handles, more than four cone points, cusps; dragging on the pattern to change Length or Twist;
a paper net; sound; saving pictures; the twin move as a control (the triangle follows the sliders); a pick on the 3D
marks. Of PQRS weaves' chainmail: its Interlink mode (collars linked over and under), its choice of the cone tiers'
order, of the ribbon's width and of the palette, its 3D relief. The chainmail's rings are not carried through the
journey (they fade out; the solid's print is one signed-distance texture of two tones, which cannot hold four
colours). Safari / WebKit and a real phone have not been looked at.

## Where the mathematics is written down

- This file's § "The solid", `src/solid.js`'s head, and the Tutorial tab § 2.
- On the mini, from the first build: `/Users/solid/drive.unsynced/artifacts/pqrs-pillows/proto/pillow-math/NOTES.md`
  (the pillow, the crown, the charts, 2222) and `…/proto/flips/NOTES.md` (loops, the triangle and its face, the
  cubic, the flip's closed forms).
