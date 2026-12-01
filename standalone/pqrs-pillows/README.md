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

And that afternoon, typed in the session, four more (this file's § "The smooth sphere", § "Full screen for the
Pattern pane", § "The Voronoi chainmail" on its marks, § "The chainmail, interlinked" on where a piece ends):

> add a checkbox called "smooth" to the surface pane vis which allows me to do a twist without experiencing any
> creases. I still want to see the corners as special feature points, and I want to see the chainmail drawn over
> there. I want this visualization for better understanding why we can't have interlocking of all the rings

> add afunctional "full screen" icon to the poincare disk

> For the point career disc, also add a slight three-dimensional embossing to the markers of the orbifold centers. To
> match the style of the braids

> I think there's a bug. You can see blue and mauve links intersecting each other, in
> https://spacesheep.dev/@yaroslavvb/pqrs-pillows#k=2223&m=0132&l=1.925&tw=0.29&print=linked&v=-101.2%2C68.8

("point career disc" is the Poincaré disc as a voice note wrote it.)

And about 15:00, from the Session tab again (message `T1X0C5G39B9A`; this file's § "The symbols"):

> Use the symbols as much as possible instead of P3, Q3, R3, S3, I want to have a legend, and then in many other
> places, just use the symbols. For instance, in the visualization of the sphere, don't get rid of the label marking.
> Just have the symbols, and also perhaps use 3d icons of symbols. Take the little embossed versions of the four
> different symbols and render as if they're stuck on top of that sphere, when doing the "smooth" animation (on top
> of sphere)

(Read as: on the sphere no letters, the symbols only, as 3D icons lying on it.)

And three more that evening, typed in the session (this file's § "The chain held still", and § "The smooth sphere" on
its being opaque and on how far the cone points stand apart):

> Add a checkbox "fix" to the rightmost visualization which fixes the current state of chainmail on the sphere, that
> still allows the centers to rotate, and computues corresponding pattern accordingly

> Also, when I use a smooth visualization on the right box, don't use opacity. Make the sphere non-transparent.

> That visualization, when using the smooth sphere version, right now it seems like the centers are coming quite close
> to each other, much closer than on the poincare disk. Stanislav, can you make sure that the visualization of
> spheres' centers on the sphere uses some kind of coordinate so that the distances between the centers on the sphere
> are a better apprxoimation of true ditsances

And on Monday 30 November, through the page's Session tab, with a picture of a Twist playing on 3333 after the pattern
had been slid (see "What a slider leaves still in the Pattern pane"):

> There is something weird in the current setting. The animation, as I'm twisting, sometimes becomes unreasonably fast
> at the edges, but then I jiggle it around, and the position and speed become normal. Improve the consistency of the
> animation. I think it has to do with how I'm doing the centering, so improve the centering so that maybe the thing
> in the center moves the least.

And on Tuesday 1 December, the same way (see "How the page opens"):

> "voronoi" and "smooth" should be the default settings of on

What started it is Chaim Goodman-Strauss's reply to Two features, two handles, public on the critique page linked
above: *"So the PQRS orbifold is made of two of these pillows, each with two regular corners and with one joining
loop."* The page is built from that reply as Yaroslav Bulatov understood it; Chaim Goodman-Strauss has not seen it.

## What is on the page

| Part | What it shows |
|---|---|
| Presets `2222 3333 2223 2345 4444` and a text field | four orders, each 2 to 9; 2222 is flat, the rest hyperbolic |
| Pattern pane | the pattern in the Poincaré disc (the plane for 2222), from Two features, two handles; on it, at all times, every partition's two seals (bold) and its loop (thin) in the partition's colour |
| A legend under the Pattern pane | the four cone points' symbols and names: a blue disc `P3`, a vermillion square `Q3`, a green lozenge `R3`, a purple triangle `S3`. Everywhere else on the tab a cone point is drawn as its symbol: the keys, the cards' heads, the journey's chips, the table, the labels on the solid |
| The box `Voronoi chainmail` in the Pattern pane's head | ticked (the page opens so, since 1 Dec): PQRS weaves' Voronoi chainmail in place of the commas and the partitions' lines, in both panes (a collar round every copy of every cone point; on the solid one ring round each); unticked: the commas, and every partition's lines |
| The box `interlinked` in the chainmail's key | the two collars of each pillow of the loop moved last are linked (larger rings, each under and over its mate); a Twist slides the two pillows' rings over one another and never undoes a link |
| A full-screen button in the Pattern pane's corner | the pane over the whole screen (the browser's own full screen, or laid over the page where that is refused); the same button or Esc brings it back |
| Surface pane | the solid, a turntable; the pattern's own commas printed on it; the same six seals and three loops; each cone point a dot in its colour with its symbol beside it |
| The box `smooth` in the Surface pane's head | ticked (the page opens so, since 1 Dec; unticked: the solid): a round, opaque sphere in place of the solid, the loop moved last a parallel of it, a Twist a plain turn of one cap against the other; the print, the lines and the chainmail's rings laid on it, each cone point its symbol as a stud lying on the sphere |
| The box `fix` beside it | ticked: the chainmail is left on the sphere as it is at that moment, the Twist goes on turning the cone points under it, and the Pattern pane shows what those fixed curves are in the pattern now. It ticks `smooth` and `Voronoi chainmail` with it |
| Three cards `PQ\|RS` blue, `PR\|QS` vermillion, `PS\|QR` purple | Length and Twist of each partition's loop; all three are equals, none is shown as "active". The name of each Twist row is a play button: it runs that Twist round and round |
| The pillows of each partition, a table | for each partition its two pillows: corners, loop, seal, heights, area; a line that says the solid is exact, when it is flat, and when a loop has left the edges |
| Journey: Join, Part, a scrubber, three chips | one move from the `surface` to the `open crowns` and back: one press each way; along the loop of the partition its chips choose |
| Tutorial tab | six short sections with the formulas (`src/tutorial.html`) |
| Address | `#k=<orders>&m=<marking>&l=<Length>&tw=<Twist>[&tri=…][&j=<journey>[&jp=<loop>]][&print=commas \| linked][&surf=solid][&fix=<Twist>,<Length>][&v=<az>,<el>]`; what is not said is how the page opens (the chainmail, the sphere) |

## How the page opens (`state.js` `DEFAULT_UI`, `toHash`, `fromHash`)

His ask of 1 December (above): '"voronoi" and "smooth" should be the default settings of on'.

- A plain link opens with `Voronoi chainmail` and `smooth` ticked (`DEFAULT_UI.chain`, `.smooth`); `interlinked`
  and `fix` are not. The page's shell stands that way before any script runs (the boxes `checked`, the chainmail's
  key shown): nothing flashes.
- **The address says what is NOT as the page opens.** Till then it said `print=chain` and `surf=smooth` where a box
  was ticked and nothing for the commas and the solid. Now nothing is said of the chainmail or the sphere,
  `print=commas` and `surf=solid` say a box is unticked, `print=linked` the links. `#` alone is still the page as it
  opens. The old words are still read as what they said.
- **Addresses written before 1 December that name neither now open with both** (the orbifold, its cut and numbers
  as they were; the print and the surface as the page now opens). That is what "default" means, and it keeps an
  address short; the other way (an address that names a state keeps the old meaning of saying nothing) would have
  had a plain link and `#k=3333` open differently. The link of his report of 29 Nov (`…&print=linked&v=…`) opens
  with its links, on the sphere.
- The gate's own page is opened at `#print=commas&surf=solid`: most of its checks were written for the commas and
  the solid and tick what they need. `opens` is the check of the plain link.
- Under way the journey is the solid's, as before: Part, pressed on the sphere, shows the solid parting.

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
  thins toward its rim; 5 to 14 px at the middle, in step with the pane: 7 px in the page's own pane, 14 over the
  whole screen); the cone points in their colour and their own shape (P a disc, Q a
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

**The cone points' marks are embossed** (his ask of that afternoon, above: "a slight three-dimensional embossing … To
match the style of the braids"; `chainmail-layer.js`). A mark of 3 px or more is a stud in the collars' own style:
their soft shadow down and to the right, their dark edge, the colour, and a bevel inside the edge, light on the upper
left and dark on the lower right (what of the stud is not covered by itself moved away from the light, and toward
it). Its middle keeps the plain colour. A mark is 0.76 of its collar's ribbon width in half size (it was 0.6: the
bevel needs the room). In the Pattern pane with the chainmail only: the commas' own cone-point marks are the shared
pane's, used by other pages, and were left.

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

**Where a piece ends** (his report of that afternoon, above: "blue and mauve links intersecting each other"). A collar
is drawn whole, then its mate's collars whole, then the PIECE of it that lies over a mate once more, on top. A piece
was as long as a ribbon is wide over the crossing's sine, 0.16 to 0.46, whatever stood near. Round a cone point of
order 3 the next mate's collar stands that near: the piece's far end lay on it, where the collar passes UNDER, and
its square cut showed in the middle of that ribbon (on 2223 at Length 1.925, Twist 0.29: the mauve collar of S3 cut
on the green collars of R2, inside a blue ring). Two fixes, `chainmail.js` `overPieces`:

- **in the Pattern pane a piece is painted only on its own mate's ribbon** (`chainmail-layer.js` `overs`: clipped to
  the stretch of the mate's collar round the crossing, `over[k].band`, as wide as that ribbon with its dark edge and
  shadow). It is drawn there as any collar lying on another, its shadow on the mate included, and shows nowhere
  else, however crowded the place is. `tools/check.mjs` "linked crossings" reads the picture at both crossings of
  each linked pair, on three addresses (his among them): the collar's own colour where it is over, its mate's where
  it is under;
- **on the solid and the sphere a piece is a line and cannot be clipped**: there it is `over[k].body`, which ends
  before any collar of the mate's name comes onto the collar again (walked from the crossing in steps of 0.015).
  Where no clear place is left between the mate's ribbon and the next one it ends between the two and covers less
  than the crossing: 33 of 1,048 linked pillows in a sweep of 14 orbifolds, 5 Lengths and 8 Twists
  (`node dev/solid/probe-pieces.mjs --sweep`); `test/chainmail.test.js` holds the rest to it.

## The smooth sphere (`src/smooth.js`, the box `smooth` in the Surface pane's head)

His ask of that afternoon (above): a Twist without creases, the corners still marked, the chainmail on it, "for better
understanding why we can't have interlocking of all the rings". The solid is exact, so it is creased, and its creases
move with every Twist. The sphere is the other thing: **not to scale**, and nothing on it moves under a Twist but the
Twist itself.

- **What is where.** The loop moved last (the engine's cut) is a parallel of the sphere. Each of its two pillows is
  a cap: the cut's first pair below the loop, the other above. A pillow's seal is an arc of a great circle over its
  pole, its two cone points the ends of that arc. A Twist turns the upper cap against the lower by the Twist's share
  of a whole turn (`test/smooth.test.js`: to 1e-9; the lower pair does not move at all).
- **How far the cone points stand apart** (his word, about 16:40: "the centers are coming quite close to each other,
  much closer than on the poincare disk … the distances between the centers on the sphere [should be] a better
  approximation of true distances"). One great circle is to scale: the one through both poles on which all four cone
  points stand at Twist 0. Round it: from the loop up to a cone point (its height h), along the seal (d) to the other
  one, down to the loop, and the same through the other pillow. So the sphere's radius is
  (hP + d + hQ + hR + d' + hS) / 2π of the pattern's lengths (`M.scale`), a pillow's cap reaches half its own share
  of that circle, and a cone point stands h from the loop. At the flat states (Twist 0, ±1/2) the four sides of the
  doubled quadrilateral are true arcs; the two diagonals read long (3333: 3.53 for 2.29), and so does a distance
  across the loop while its two points are not on one meridian: a sphere has no room for the width of a hyperbolic
  plane. No pair stands closer than 0.87 of its true distance (`node dev/solid/probe-centres.mjs`). Before, a cone
  point stood where a conformal map put it: on 2223, 13 degrees from one neighbour and 167 from the next, which are
  equally far from it. The disc is brought there by two smooth moves that leave its rim alone: its inside slid along
  the seal's line, and every radius drawn in or out by one power.
- **How a pillow is laid on its hemisphere.** In the loop's own chart a pillow is the strip between the loop and its
  seal, folded along the seal. That disc gets a grid (96 round, 18 across; the seal's points counted once) and is
  laid in the unit disc with the loop evenly round the rim and every other point at the mean of its neighbours,
  weighed by the pillow's own angles and lengths (Floater's mean value coordinates; one to one by Tutte's theorem).
  The seal is a line INSIDE that disc, not an edge of it, so whatever crosses the seal crosses its arc on the sphere
  without a corner; the first map tried (each point slid along a great arc from the seal to the equator) folded
  there, and every ring had a sharp peak on the seal. The disc is then the hemisphere seen from its pole. It depends
  on the pillow alone: a Twist does not make it again (kept in a memo), a Length does, starting from the last one
  carried on by as much again as the loop grew since (3 rounds of the solver instead of 265; a frame of a Length drag
  takes the sphere 15 ms instead of 50, a frame of a Twist 2 to 3 ms: `node dev/solid/probe-smooth-time.mjs`,
  `probe-smooth-sweeps.mjs`).
- **The sphere is opaque** (his word, about 16:20: "when I use a smooth visualization on the right box, don't use
  opacity. Make the sphere non-transparent"): drawn with no see-through, and no line or stud is shown through it
  (`frame.opaque`, every curve's `xray` 0). What lies on the far side is seen by turning it. The solid stays as it
  was, slightly translucent with its far lines showing.
- **A cone point is no corner here.** Round one of order n the sphere shows the pattern n times as wide (the print's
  commas swell there), and a line that passes near it winds round it. What says where it is is its symbol, a stud
  lying on the sphere (§ "The symbols").
- **A pair of 2s on the loop** (2223, 22xy when that pair is cut off): it has no pillow, the loop is its seal run
  there and back. The other pillow is then the whole sphere, its disc closed along its rim as the loop is folded
  (confocal coordinates round the seal), and the pair's seal is an arc over the other pole, as long as it is. The
  other two cone points stand their heights from the loop, each at its foot on that arc: at Twist 0 all four are on
  the arc's great circle, to scale. A Twist slides the pillow round under the arc: no plain turn there, and no
  parallel is drawn. (A cone point of order 2 is opened to twice its angle on the sphere, so the true distances from
  a cone point to BOTH ends of the arc cannot be kept: the pillow's own seal reads up to 1.75 of its length at
  Twist 1/4.)
- **What it shows about the links.** With the chainmail on, the equator is drawn (thin, the cut's colour) and the
  four rings lie two below it and two above, each over the equator a little. A Twist carries the upper two round
  against the lower two. On 3333 at Twist 0 the ring of R lies over the ring of P along half the equator; a quarter
  turn on, along a quarter of it, and over the ring of Q along another; after a half turn it lies over Q's alone.
  Linked with P's it could not go: it would be held there, and wound once round the sphere with every turn. The two
  rings of one hemisphere turn together, and stay linked.
- **What stays as it was.** Pressing another card's slider changes nothing; once that slider moves, its loop is the
  equator (the picture is laid anew: a sphere has one equator). The journey parts the solid: under way the picture
  is the solid's. In the address nothing is said of the sphere (it is how the page opens); `&surf=solid` is the solid.
- Lines on it are true geodesics of the pattern, laid point by point (`trace`: a point the share t of the way is
  `sinh((1-t)d) a + sinh(td) b` over `sinh d`; a first version took the chord's point straight up to the
  hyperboloid, which is right only through the frame's origin, and drew the cut's own loop 60 degrees off the
  equator: `test/smooth.test.js` "the loop is the equator" found it).

## The chain held still (`src/fixed.js`, `src/spherelift.js`, the box `fix` in the Surface pane's head)

His ask of that evening (above). Everywhere else on the page the pattern is the given thing and the sphere is laid by
it; the chainmail belongs to the orbifold, so at every state its collars are that state's, and while a Twist turns the
two upper cone points the collars re-form round them all the time. With `fix` it is the other way round:

- **What is held.** The chainmail of the state shown when the box is ticked, as curves on the unit sphere
  (`fixedChain`: each collar's one turn, a closed curve; interlinked, also the pieces that lie over a mate). They are
  drawn where they are from then on, point for point (`sm.frame(0, 0, { smooth, chain, fixed })`;
  `test/fixed.test.js`: not one point moves under an update).
- **What goes on.** The cut's Twist (and Length): the upper cap turns under the held curves, with its two cone
  points, whose studs are seen going.
- **The pattern, from the sphere** (`spherelift.js`, `liftChain`). No formula of the sphere is turned round: its
  mesh is walked. Each triangle knows its three corners' points of the pattern, so a point of the sphere inside it
  has one; going on to the next triangle, where the two have their corners in two sheets of the pattern (at the seam
  where the loop closes, along a seal) the motion that carries one sheet's edge onto the other's is exact; where two
  meshes only touch (the loop, the two caps' rims being two polygons; a pair of 2s' seal) the next triangle is
  looked for among all and the motion is the one of a short list that keeps the chain in one piece (whole turns of
  the loop, half turns about the pair of 2s). Tests: every partition's own loop, laid on the sphere and followed
  back, is one straight piece as long as the loop, on five orbifolds; unmoved, each held ring is one turn of its
  collar.
- **How it is drawn** (`spherelift.js pieces`, `chainmail.js pieces` and `tiles`, `chainmail-layer.js`). Three
  things, each found the hard way that evening:
  - *Sheet by sheet.* A held curve is handed over as the stretches it has in each sheet of the pattern, in the
    chart's own points (near the middle of the pattern), two stretches sharing the step where they meet. The one
    unbroken path (`path`, still there for the tests) multiplies the seams' motions up as it goes; a loop of Length
    4.6 gone over twice left the product with no figures, a far candidate read as "0 away", and R's ring was drawn
    with straight lines across the disc. `smooth.js jumps` also lists the right whole turns now: the two caps' charts
    lie whole turns of the loop apart, more as the loop grows, and one and two turns either way were not always
    among them. `node dev/solid/probe-lift-breaks.mjs <orders>`: the longest step of every curve over six Lengths,
    two Twists held and five turned (3333, 2345, 4444, 2222 and 3333 interlinked: no break).
  - *Tile by tile.* Each stretch is cut where it leaves a tile and brought home (`locateTilePSU`); the tiles in
    sight, with room for how far a part lies from its tile's own marks, then carry all of it. Drawn whole, a curve
    that ran 3.5 from where it began asked for every tile within 7 of the middle (3,400 for 3333, the 9,000 the walk
    stops at for 2223).
  - *Strips, not strokes.* In the disc a part is laid as a strip, at each point as wide as the pattern is large
    there: a held curve runs from the middle of the disc to its rim, and stroked part by part it stepped in width
    where two parts met, the steps creeping along it while a Twist moved the tiles. Strips are also cheaper: a Twist
    frame of 3333 with the chain held takes 32 ms from frame to frame in headless Chrome on the Intel (27 ms free;
    57 ms drawn whole and stroked), 2223 58 ms (68 ms free). On the plane (2222) a curve is stroked as before.
  - *Not right yet:* where a pair of 2s lies on the loop (2223) and the Length is at the far end of its slider
    (6), a held curve that passes close to one of the pair is drawn with a kink there, up to 0.8 along the loop:
    the sphere's mesh is too coarse at the fold's end to be followed back. And magnified 16 times, a wide ribbon
    shows a faint rung where two of its parts meet: the browser's fill leaves a hairline of less than full cover at
    the end of a strip that lies inside another. Laying the three opaque layers twice takes it away and costs 40 to
    60 % of the time from frame to frame (3333: 32 to 44 ms; 2223: 58 to 95 ms), so it was not kept; one outline
    for all the parts of a curve that a tile shows in a row would be the way.
- **What it shows.** A collar is a ring round its cone point only while the cone point is inside it. Turned on, an
  upper cone point walks to the edge of its own ring and through it into its neighbour's: a held ring then has two
  cone points inside, or none, or another one, and in the pattern it is an endless line, or a small loop that
  repeats, or a ring of another kind. A whole turn brings the cone points back, and the first picture with them
  (`tools/check.mjs` "fix": within 0.02 of the pane).
- **When it is let go.** By its own box; by `smooth` or `Voronoi chainmail` unticked (it needs both); when another
  card's slider MOVES (a press changes nothing, as everywhere), or another orbifold or address comes: the sphere is
  then laid by another loop, and the curves would mean nothing on it. `interlinked` may be ticked or unticked while
  the chain is held: the held chain is then that state's with or without its links.
- **The address** says `fix=<Twist>,<Length>`: the chain of this cut as it was at those two numbers.
- **Another reading of his words** was not built: the chain glued to the SURFACE, so that the upper cap carries its
  part of every ring along and a ring that crosses the loop is drawn out along it, one turn of the loop longer with
  every turn of the Twist. That is the picture of why nothing stays linked across the loop; here the chain is held
  in space, and the picture repeats with every whole turn.

## The symbols (`src/symbols.js`)

His ask of about 15:00 (above). The four cone points had symbols already, in the chainmail: P a disc, Q a square, R a
diamond, S a triangle, blue, vermillion, green, purple (PQRS weaves'). Now they stand for the cone points everywhere
on the Play tab.

- **A legend** under the Pattern pane (`#sym-key`), always shown: each symbol with its name and order, `P3`. It is
  the one place the letters are written.
- **Everywhere else, the symbol**: the partitions' key, the cards' heads, the journey's three chips, the table's first
  column, the line that says what is linked, the cone points' labels on the solid. `symbolHtml(f, name)` is a small
  embossed picture (the collars' shadow and dark edge, the colour, a lit line inside the upper left of the rim and a
  shaded one inside the lower right), and the name stays in it as text nobody sees: a screen reader, a copy, the
  tests and the gate still read `P3 Q3 | R3 S3`. Its colours are the sheet's `--pq-cone-0 … 3`, with a set for the
  dark.
- **On the round sphere a cone point IS its symbol, as a stud** (`studOf`): a raised plate in the symbol's shape,
  bevelled, with a dark rim, lying on the sphere at the cone point, its top 3 % of the radius above it. No dot, no
  letters. It is part of the surface's own mesh, in the renderer's palette tints (which carry no print), so the
  renderer lights it from the upper left like everything else (that is the emboss) and hides it behind the sphere.
  Its outline is drawn once more as two thin lines, which is how a stud on the far side is seen through the sphere.
  A stud's "up" is the sphere's north: a triangle points to the pole along its meridian and turns with a Twist as
  its cone point does.
- **The diamond is a lozenge now** (0.88 wide, 1.32 tall, in all three places; `chainmail-layer.js` `MARK_CORNERS` is
  the one list of the shapes). It was a square on its corner, and lying on a sphere, seen from any side, that is a
  square.
- **On the solid** the cone points are corners, and a plate on a corner would be seen edge on from most sides. There
  each keeps a dot, in its colour now with either print, and its label is the symbol in place of `P3`
  (`surface-pane.js` `styleLabels`).
- **Not done:** with the commas, the Pattern pane marks its cone points with the shared pane's own polygons (other
  pages use them), not with these symbols; with the chainmail it does. The Tutorial tab's prose keeps the letters.

## Full screen for the Pattern pane (`page.js` `togglePatternFs`, the button `#fs2`)

His ask of that afternoon (above). A button in the pane's corner, where the Surface pane has its reset. It is Two
features, two handles' own way, whose sheet the page already carries (`#pane2.pane-fs`, `#pane2:fullscreen`): the
browser's full screen where it is allowed; where it is refused (a frame without the permission, an iPhone) the pane
is laid over the whole page instead, so the button always does something. The same button, or Esc, brings the pane
back; the chainmail's canvas follows the pane's size. Leaving for the Tutorial tab leaves full screen.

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

## What a slider leaves still in the Pattern pane (`src/hold.js`, `pattern-glue.js` `show`)

His ask of 30 November (above): the animation was "sometimes unreasonably fast", and "normal" again after the pattern
was jiggled; "improve the centering so that maybe the thing in the center moves the least".

- **What a Twist does to the pattern.** The lifts of the cut's loop part the plane. Each part is the pattern of one
  pillow: a copy of its seal and every turn of it about the pillow's two cone points. A Twist changes nothing inside
  a part: the parts slide along the loops between them, each as a whole. So one part can stay exactly where it is on
  the screen; the part across one loop then goes by at the Twist's own pace, the part across two loops faster, and so
  on outward.
- **Which part stayed, till then.** The one the shared pane's outline was on (`pattern-ext.js` `set(model, { keepView
  })` lays the new model where the OUTLINED tile was, `view . base`). The outline is the tile that was under the
  middle of the view when the pattern was last slid a long way: it only follows the view once it is nearly out of
  sight, 0.77 of the disc's radius from the middle. (This page draws no outline, so nothing showed where it was.)
  Slide the pattern a little, and the part that stayed was out by the rim, the middle of the picture several loops
  from it. Measured on 3333 (`node dev/centre/probe-speed.mjs 3333`, the pattern dragged 150 px down, a step of
  0.004 turn, which is a frame of a playing Twist): the copies of P and Q nearest the middle went 5.1 and 4.5 px a
  step, against 0.85 px for the pair that moves when the page has just opened. A longer drag moved the outline, and
  it was "normal" again.
- **Now** the part under THE MIDDLE OF THE VIEW stays, at every step of a slider (`holdFor`). It is found from the
  tile under the middle: the engine's tile holds the loop once, as one chord, and the chord parts the tile into the
  stretch of the cut's first pair's pillow and the stretch of the second pair's. It is held by its seal: the seal's
  middle and direction stay where they are. For a Twist that is the whole part, exactly; for a Length it is the
  natural thing to hold of a pillow that changes shape. On the loop itself the first pair's side stays (as on the
  Surface pane, where the first pair's cap stays and the other turns). The same drag now: the pair under the middle
  0 px a step, the other pair 1.0 to 1.2. Where the page opens (the middle of the first pair's seal) nothing has
  changed: the view goes on by no motion at all (`test/hold.test.js`).
- **How it reaches the pane.** On the hyperbolic plane by the pane's own word, `set(model, { keepView, carry })`:
  the motion by which the new pattern's frame differs, with the outline's offset undone in it; a drag of the pattern
  under way goes on. On the plane (2222) the pane has no such word: the model is set as ever and the view put right
  after it, in the same task; while the pattern itself is being dragged there, the pane's own rule stands (its drag
  knows nothing of a view put right behind its back). After a flip (another card pressed) the first move is laid as
  before, with the same motion in it; the page hands over the state as the flip left it
  (`glue.still(invQ, null, { now })`). It costs 0.1 ms a step.
- **What the page says of it** (for the checks): `__pqrs.held()` is the pillow left still at the last step (which
  pair, its two cone points, where they are in the pane), `__pqrs.coneAt(f, x, y)` where the chainmail has the copy
  of a cone point nearest a place. `node dev/centre/probe-held.mjs 3333 0.04 0.3 "03|12"` prints both step by step;
  `node dev/centre/probe-speed.mjs 3333 [--card 3] [--file <an older build>]` the speeds after eleven slides.
- **One-sided on purpose.** A whole turn of the Twist brings the picture back: the part that stayed is the same
  part, the others have gone on by whole turns of the loop. Sharing the slide between the two sides of a loop that
  runs under the middle would halve the speed there, and after a whole turn the picture would be the same pattern
  half a loop along. Not done.
- **Over the end of the Twist's range** (a played Twist comes in again at the other end) nothing leaps: the seal
  that is held is a seal of the picture, not the engine's number for it (`test/hold.test.js`).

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
| `src/smooth.js`, `test/smooth.test.js` | the orbifold on a round sphere: each pillow's disc, the two hemispheres, a point's place, a geodesic's chain, the mesh with the print's chart |
| `src/hold.js`, `test/hold.test.js` | which pillow of the pattern a moving slider leaves where it is: the one under the middle of the view |
| `src/fixed.js`, `src/spherelift.js`, `test/fixed.test.js` | the chain held still on the sphere (the box `fix`): its curves; a chain of the sphere followed back into the pattern by walking the sphere's mesh |
| `src/symbols.js`, `test/symbols.test.js` | the four cone points' symbols: their outlines, the embossed picture the page draws in place of a name, the stud that lies on the sphere |
| `src/cards.js`, `src/pattern-glue.js`, `test/cards.test.js`, `test/pattern-glue.test.js` | the three cards; the Pattern pane with all three partitions' lines, left alone on a flip |
| `src/page.js`, `src/page.template.html`, `src/page.css`, `test/page.test.js` | the page |
| `src/tutorial.html` | the Tutorial tab's text; `node dev/integration/paste-tutorial.mjs` puts it between the template's markers |
| `src/flat2222.js`, `test/flat2222.test.js` | Twist of 2222's own solid, copied: no longer drawn, kept as the witness `test/solid.test.js` checks 2222 against |
| `test/contract.test.js` | pins what the page leans on in files it does not own |
| `tools/check.mjs` | the built page in headless Chrome |
| `site/index.html` | the build |
| `dev/solid/` | this round's tools: `probe.mjs`, `probe-journey.mjs` (the solid and the journey in numbers), `shot.mjs` (pictures of states), `perf.mjs`, `perf-journey.mjs`, `pixdiff.mjs`, `diffmap.mjs`, `sheet.mjs`, `crop.mjs`; of 29 Nov: `probe-smooth.mjs`, `probe-smooth2.mjs`, `probe-smooth3.mjs` (the sphere in numbers: its mesh, the print's handedness, the rings round their cone points, the lines' sharpest turns), `probe-pieces.mjs`, `probe-pieces2.mjs` (the over-pieces of linked collars, one state or a sweep), `probe-tips.mjs` (which collar is on top at each crossing, read off the page), `probe-time.mjs` |
| `dev/core`, `dev/pane`, `dev/shell`, `dev/surface`, `dev/final`, `dev/integration` | the first build's scratch (27 Nov, afternoon). What imports the solver or the old surface model there no longer runs |

Nothing is copied from the sibling pages except `flat2222.js`; the rest is imported by relative path (`SPEC.md` § 2.1):
the engine and the Pattern pane from `../two-features-two-handles/src/`, the 3D renderer and the print bake from
`../the-folding/src/`, the slider, the address helper, the geometry helpers and the build from
`../classification-of-surfaces/`. Those files belong to other pages and change under this one: that is what
`test/contract.test.js` is for.

## Test

```sh
cd standalone/pqrs-pillows
node --test                              # every module's tests (no browser; 175 passed in 30 s on the Intel, 30 Nov)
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
node tools/check.mjs --budget 1000        # site/index.html, desktop 1280x900 and phone 390x844, about 6.5 min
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
  names no print (unticked: `print=commas`) and opens ticked in a browser of its own, with the solid it names;
  unticked: both panes as they were, no pixel differing by more than 1 of 255. Then the **switch** lines again with the box ticked, on 3333 and 2222;
- **interlinked**: the chainmail's `interlinked` box: on 3333 R with S and P with Q are linked; card 1's Twist played
  for 6.6 s (it comes round once): both links are there at every one of 44 reads; another card's slider pressed
  changes no pixel; after that card's Twist moved the links are Q with S and P with R; the address says
  `print=linked`;
- **play**: card 2's play button pressed (a card that is not the cut): its Twist rises read after read, comes round
  once in 4.5 s, no card's Length jumps, both panes move; card 3's button takes over (one at a time); the same button
  stops it and the numbers rest; a press on another card's slider stops a play;
- **linked crossings**: three addresses with `print=linked` (the one of his report, 3333, and a 2222 where the
  rings stand close), each in a browser of its own: at the two crossings of each linked pair the picture is the
  collar's own colour where it lies over its mate, and the mate's where it lies under; pieces were painted;
- **smooth**: the box ticked by a press on its label: the Surface pane changes, its line says so, the address
  names no surface (unticked: `surf=solid`) and opens ticked in a browser of its own, with the commas it names;
  unticked: the solid as it was, no pixel differing by more than 1 of 255; on the sphere a Twist of 0.12 leaves the marks of the cut's first pair where they are (under 1.5 px)
  and moves the other pair's;
- **fix**: the box ticked from the plain page: `smooth` and the chainmail come with it and the chain is held; a
  Twist of 0.12: the rings stay on the sphere, the cut's first pair stays and the other pair turns under them, the
  Pattern pane changes; a whole turn on, the first picture again, and 0.12 further the second; unticked there: the
  state's own chainmail (at the whole turn itself it IS the held one), and the two other boxes stay ticked; the
  address says `fix=` and opens with the chain held in a browser of its own;
- **opens**: a plain link in a browser of its own: `Voronoi chainmail` and `smooth` are ticked, `fix` and
  `interlinked` are not, both panes show it, the address is `#`; both unticked, the address is
  `#print=commas&surf=solid`, which opens with the commas and the solid in another browser; ticked again, `#`;
- **middle**: three times in a browser of its own: the pattern slid by the mouse (down; left and up; down, with
  another loop's Twist), then the Twist turned by six steps of 0.004 turn: the two cone points of the pillow under
  the middle of the Pattern pane (the page says which, and where; each is followed by the chainmail's own copy of
  it) stay within 0.2 px a step, and the other two go by;
- **symbols**: on 2345 the legend reads `P2, Q3, R4, S5` beside the four symbols; the cards' heads, the journey's
  chips and the table's six rows draw symbols and show no letters; on the solid the four labels are the four
  symbols; on the sphere four studs are drawn and no label is shown;
- **full screen**: a press on the Pattern pane's button: the pane fills the window, its canvas is larger and drawn;
  a second press: the pane where it was, its picture as it was;
- nothing is wider than the screen; the panes stay side by side; on the phone, tap targets of 44 px and 16 px field text;
- opening the address again restores the state; the Tutorial tab has its sections, typeset;
- the built file holds none of the three refused letter sequences.

Inside a viewer's frame, and only there, up to 0.02 % of a "switch" picture may differ by up to 6 of 255: a handful
of pixels on the slanted edge of a play button's triangle came out 2 to 4 lighter from one raster of the frame to the
next (the live page on a phone-size screen, 29 Nov). On the built file not one pixel may.

A check that opens an address in a browser of its own waits until the page says it is there (the box ticked, the
Twist the address names): inside a viewer the address reaches the framed page a moment after it has loaded. And each
address has a browser of its own (see the next paragraph for why). The `middle` check did neither at first: it slid
the pattern of a page that was still opening, which stopped the whole run on the live page (1 Dec), and then found
its second and third case at the opening state. On the built file it had passed both times.

**A link to a state, inside a viewer: it is lost there now and then, and not by this page** (found 1 Dec 2026,
when the third live run had `middle` pass and three address checks fail that had always passed: the page had opened
on 3333).

- *How the address comes down.* spacesheep's viewer (`viewer-main.*.js`) has the page in a frame whose `src` has no
  fragment. When its own script runs, once, it does `frame.contentWindow.location.replace(src + location.hash)`
  (and again only on a `hashchange` of its own). The page tells the viewer its address with
  `{ type: 'ss-hash', hash }`; `#` clears the viewer's fragment.
- *Where it is lost.* If the frame's first address is just being committed when that `replace` is made, the
  `replace` is dropped: the frame stays at the address without the fragment and the page opens on 3333. A frame that
  is still far from loaded has its load aborted and begun again with the fragment (that works), and one that has
  loaded gets the fragment as a `hashchange` (that works too). The content comes with `cache-control: public,
  max-age=300`, and from a cache it is committed within 5 to 15 ms of being asked for, which is when the viewer's
  script runs. Measured on the live page: in browsers of their own (a cold cache) 2 of 11 openings lost, 5 of 36,
  3 of 16; in ONE browser, opened ten times (a warm cache, as a returning reader has for five minutes), 9 of 10
  lost: `node dev/centre/probe-handdown.mjs <url>` prints the frame's requests of a lost opening,
  `node dev/centre/probe-warm.mjs <url>` the ten, `node dev/centre/probe-address.mjs <url> [times]` three addresses.
  On GitHub Pages, with no viewer, 12 of 12 arrive. Nothing of this page has run when it happens, and a framed page
  cannot read the viewer's address: the cure is the viewer's (hand the fragment down again when the frame has
  loaded).
- *What the page did to make it worse, and no longer does* (`page.js` `quietStart`). Opened with no fragment, it drew
  its opening state and said `#` at once, which cleared the viewer's fragment: the link was gone from the address
  bar too, and a reload could not bring it back. Now a framed page that opened with no fragment says nothing until
  the viewer has spoken (a `hashchange`) or the page has something other than `#` to say (the reader changed
  something). After a lost opening the bar still has the link, and a reload tries again.
  `node dev/centre/viewer-race.mjs [built file ...]` shows this part in a stand-in viewer that hands the fragment
  down AFTER the frame has loaded and clears on `#`: the build of 30 Nov loses the link, this one keeps it. (The
  stand-in is not spacesheep's viewer: it does not drop the hand-down.)
- *The gate* (`tools/check.mjs` `open`). Where an address's fragment has not come down (the page has none, the
  viewer's bar still has it) the check hands it down itself, as the viewer does: the frame is navigated to its own
  address with the fragment, and the page gets a `hashchange`. The run says how often (`note … viewer: N addresses
  handed down … by the check itself`, and in its last line): that counts the viewer, not the page. Opening again
  in a new browser was tried first: on a run where half the openings were lost, eleven had to be repeated and two
  were lost four times in a row. In one browser a second opening meets the warm cache: each case of a check has a
  browser of its own.

Every picture is taken with its element in the middle of the window: a viewer lays its own bar over the top of the
frame that holds the page, and on a phone-size screen the bar's shadow fell on a pane that stood under it after a
scroll (14 % of the pane "changed" on the live page, 29 Nov; nothing of the page's).

On the build of 29 Nov (with the chainmail's, the play's, the links', the sphere's and the full screen's lines):
111 ok, 0 FAIL, 0 skip in 439 s (with the symbols' line, the two of `fix`, on 30 Nov `middle`, on 1 Dec `opens`). Once in
some thirty runs `play` has said "only 0.02 % of the Surface pane changed" on the desktop: the picture taken was the
frame from before the play; the same build passed when run again (1 Dec).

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
colours). The sphere is not carried through the journey either (under way the picture is the solid's), and it is not
to scale: no sphere of four cone points is. Full screen for the Surface pane; the symbols in place of the commas' own
cone-point marks (the shared pane's); studs on the solid's corners (they are dots with their symbol beside them). Safari / WebKit and a real phone have not been looked at.

## Where the mathematics is written down

- This file's § "The solid", `src/solid.js`'s head, and the Tutorial tab § 2.
- On the mini, from the first build: `/Users/solid/drive.unsynced/artifacts/pqrs-pillows/proto/pillow-math/NOTES.md`
  (the pillow, the crown, the charts, 2222) and `…/proto/flips/NOTES.md` (loops, the triangle and its face, the
  cubic, the flip's closed forms).
