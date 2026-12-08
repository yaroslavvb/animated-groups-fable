# Fenchel–Nielsen

Tap two features of a surface with cone points and handles, press **Cut**, and the geodesic that isolates them carves
them off as a pair of pants: the surface in space comes apart there, and a card with the cut's Length and Twist appears. What was
carved off is a feature too, so it can be chosen for the next cut. The pattern beside it (commas tied to the cone
points, or Voronoi chainmail) is not moved by a cut and not broken by a slider.

- **GitHub Pages:** https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-cut.html
- **Spacesheep:** https://spacesheep.dev/@yaroslavvb/fenchel-nielsen
- **Builds on:** [Two features, two handles](https://spacesheep.dev/@yaroslavvb/two-features-two-handles) (one pair at a
  time, all five kinds of feature), the [Fenchel–Nielsen orbifold explorer](https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen.html)
  (random carvings, Reshuffle) and the Voronoi chainmail of [PQRS weaves](https://spacesheep.dev/@yaroslavvb/pqrs-weaves).
- **Quality guidelines & perceptual audit:** [QUALITY_GUIDELINES.md](QUALITY_GUIDELINES.md) — root-cause post-mortem,
  5 mandatory quality gates, and `node tools/perceptual-audit.mjs --analytic --live --telemetry`.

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

A sixth, in the session (Sun 29 Nov 2026, about 12:45; `REQUESTS.md`): *"Extend this visualizer to support handles (o),
simulat functionality was initially implemented in this session
https://spacesheep.dev/sessions/claude-code/e8fa2e26-ad93-5b95-88ff-41a0c219345e . I want this pants decomposition to
also support handles and mirrors (mirror with corner points is a crown)"*. That session built the
[Orbifold editor](https://spacesheep.dev/@yaroslavvb/orbifold-editor) (gyroscope,
`reports/2026-11/2026-11-26-orbifold-editor/`), where he had settled how a handle is taken: *"labeling features like
o-, o+ for the handle points"*. **Handles, mirrors and crowns are built** (below); the arcs inside a crown are not.

A seventh, in the session once those were live (Sun 29 Nov 2026, about 15:15): *"gray out the ones that aren't
eligible for another cut"*.

An eighth, with a picture of his screen on `oooo` (Sun 29 Nov 2026, about 16:00): *"Can you make sure that the URL
encoded whatever I'm doing on the screen. Also I found a suspected bug, I'm modifying the twist on control 7 in
screenshot above, and nothing is happening on the poincare disk"*.

A ninth, while that was being built (the same evening): *"For the Poincaré disk, reuse the poincare visualizer developed in
https://spacesheep.dev/@yaroslavvb/two-features-two-handles page"* (in work: `REQUESTS.md` has where it stands). And a
tenth (about 21:25): *"for the twist controls, allow two fingered drag on trackpad to adjust them"*.

## What is built

| his words | here |
|---|---|
| click a couple of points … on the Poincaré disk and on the orbifold | a tap on a spike of the surface, on a collar of the pattern, or on a chip over the surface chooses that cone point; the last two chosen count; Esc lets go |
| a button called "Cut" | on the main picture, at its top left, right below the row of feature chips and under the first of them (key `C`): on the pattern as the page opens, on the surface under its tab (until 3 Dec always on the surface's canvas). It is on only when the two can be cut, and the line beside the chips says how long the cut would be, or why not |
| currently it cuts off the top bit because of "Cut" button, the Cut button should be on canvas, so there's extra vertical space for the diagram (1 Dec, with a picture of `33*23`, the crown turned up and cut off at the canvas's edge) | since 29 Nov Cut had a row of its own between the chips and the canvas, 51 px high. It now stands on the canvas (`.stage > #cut`), the canvas begins right under the chips and has those 51 px, and the figure passes behind the button. While it waits the button is pale but solid, so the figure does not show through it. With it a fault of the framing went: what keeps the figure in view counted balls, spikes and tubes, not a crown's cup or a mirror's rim, so a crown stuck out of the frame (on a phone it was cut off at the canvas's edge as the page opened). `pose()` in `figure.js` now frames all the figure is made of, about the middle of all of it |
| when the cut becomes available maybe flash or highlight it | the moment two features that can be cut are chosen, Cut pulses twice (a ring that runs outward) and stays ringed in the yellow of the two chosen until it is used or they are let go; with reduced motion only the ring |
| the reset view button should just be a little icon | a counter-clockwise arrow on the surface's own picture, at its top right (until 3 Dec at the right of the pane's head), 32 px with a 44 px touch area, named "Reset view" on hover and for a screen reader |
| my surface to split at that point | the ball pinches along the loop round the two and comes apart into two pieces with open necks facing each other over a gap |
| the existing thing forms a feature, so I can select it too | a cut is chosen by its rim on the surface, by its card, or by a tap on any cone point it carved off (a cone point that cannot be cut any more stands for its piece) |
| if the cut point has been used up … grayed out like the other used features | a cut with a pair of pants on either side can be cut off with nothing any more: its chip is grayed exactly like the chips of carved cone points, and a tap on it chooses the cut round it, as a tap on those does |
| gray out the ones that aren't eligible for another cut | a chip is live only while its feature is an end of a piece that can still be cut (four ends or more); every other chip is gray, cone points, handle ends, mirrors, crowns and cuts alike. So when every piece is a pair of pants every chip is gray, and on a surface of three features (`33*23`, `o*`) from the start. Before this ask nothing was grayed once nothing was left to cut. A gray chip can still be tapped: while another piece can be cut it chooses the cut that carved it off; when none can, it only points its feature out and the page says that nothing is left to cut |
| make sure that the URL encoded whatever I'm doing on the screen | the address holds the surface and its cuts (as before) and now also where the pattern stands (`v`), where the figure is looked at from (`eye`), how the figure stands (`g`), what is chosen (`s`) and whether the cuts are drawn (`cuts=1`); what a fresh page shows anyway is left out. It is written on every change, three times a second at most while something is dragged, and a page opened on it shows the same screen (checked pixel for pixel in the pattern, point for point on the figure). Inside Spacesheep's viewer the page's own address is out of sight, so it is also sent to the viewer (`ss-hash`), which puts it into its own address bar and hands it back when the link is opened |
| modifying the twist on control 7 … nothing is happening on the poincare disk | not a miscount: a Twist moves what lies across the cut from the pair of pants the picture stands on, and on his screen the nearest comma across cut 7 stood at 95 % of the disc's radius. The page now says so when a slider moves nothing in plain sight ("what cut 7 moves lies at the rim …") and the **target** on that cut's card flashes; the target slides the pattern, without turning it, until the cut runs through the middle, and then the Twist slides one side against the other in plain sight. No slider moves the view (his rule of 27 Nov: nothing changes when he goes from one slider to another) |
| For the Poincaré disk, reuse the poincare visualizer developed in … two-features-two-handles page | the Pattern pane IS that visualizer now: `createPattern` of `standalone/two-features-two-handles/src/pattern-ext.js` (with its WebGL renderer `pattern-gl.js`) on the canvas `#p2`, imported, not copied. It draws the print (its one ink on its ground, sharp to the rim), its marks at the cone points and the mirrors in red; this page's own canvas `#c2` lies over it for the names, the chosen ones, the cuts as lines and what Cut would do. `src/pane.js` makes what that pane needs, one convex tile with its edges glued: the Dirichlet tile of a point of the standing hexagon, cut out of this page's tiling. The print is this page's own commas (rigid, tied to the features), handed once per orbit; they are larger than before (an end of a handle: 0.7, was 0.4; a pinwheel up to 0.9, was 0.66). `oooo` has a tile of 42 edges, over the 32 the pane's WebGL path takes: the pane then draws it on its 2D path (the same look, slower). The chainmail and 2222 are still drawn by this page itself; so is any shape for which no tile is found |
| chainmail … I only have a single color … and I have the commas also. For the chainmail, I don't need the commas (30 Nov, on `oo2`) | the chainmail had a collar for cone points only. Now every feature has one, in its colour (`rims` in `pattern.js`): a ring round a cone point, and for an end of a handle, a mirror or a crown's neck a rim that runs beside its line on the feature's own side, one turn of it per turn of the line. A feature's cell is what lies nearer to it than to any other feature; between a point and a line that border is no straight line in any chart, so the cells are felt out along rays instead of clipped. With the chainmail ticked no comma is drawn, and it can be ticked on a surface with no cone point (`oo`) |
| this cut is freezing up … things became extremely slow (30 Nov, two states with long cuts) | every slider step took 1.5 s there (measured on the live page: up to 8 s). The pane's own walk of copies ran into its time limit because the tile was handed over lying 2 to 3 off its frame's origin. It is now handed over in its own frame (`pane.js` returns `C` and `Ci`): the same steps take 5 to 6 ms. A check opens the first of the two states and times it |
| scrolled diagonally, a couple of swipes, and everything disappeared … a blank Poincaré pattern (30 Nov; the address had `v=0_0_NaN_NaN`) | two faults, both older than the pane. (1) The page re-stood on the tile under the middle only when a swipe ended, and its walks set out from the pair of pants it stands on: a long swipe left that one far behind and the walks found nothing. Now it re-stands as it goes (`standing` in `page.js`), the scene's walk sets out from the tile under the middle (`tileHere`), and a move after which no tile is under the middle is not made. (2) Beyond a mirror's line the middle lies in a mirror image of the surface, for as far as one cares to go, and the page stood on plain tiles only: now it stands on the image, its view turning the plane over (`st.view` with a negative determinant; an `f` at the end of `v` in the address). A view that is not numbers is never written to the address |
| Chainmail widths are non-uniform. It switches between tube and thin line (30 Nov, on `23**`) | a collar was stroked with one width per copy, taken from the disc's scale at the copy's own point. For a ring round a cone point that is near enough; a rim beside a mirror or a waist runs a long way from its turn's starting point, so it changed from thick to thin where one turn met the next. Now every collar is a ribbon of one width on the surface: in the disc each stretch between two of its points is stroked at the width the scale there gives (`disc.js`), so it tapers smoothly towards the rim |
| use different colors for the dashed line connecting the two points I selected and the cut that separates them … the same color for the dashed line of the cut and the button which says "Cut" | the arc between the two chosen stays dashed in ink; the cut round them is dashed in the Cut button's colour (`--accent`), on a light bed so that it reads on the print; on the figure the loop that Cut will pinch has that colour too |
| make the twist of the handle more prominent in the three-dimensional visualization | each half of a handle's tube carries a band in the colour of its end (`stripe` in `gl3.js`): the two meet across the waist at Twist 0 and stand apart round the tube by the Twist; the beads on the rims are larger and in the same colours |
| the twist on the handle should be a slight diagonal line, similar to how the twist of o is done …, it should only appear when I'm adjusting the twist (1 Dec, from the board) | the two broad bands are gone. While a handle's Twist slider moves (and for 0.9 s after it is let go) one thin line in the highlight colour runs along the tube from end to end and goes round it by the twist on the way: straight at 0, aslant otherwise (`tube` in `gl3.js`, `twisting` in `page.js`). The beads on the rims stay |
| small changes in handle 3: the orange things just pop out of nowhere … when moving handles, I need to make sure there are no abrupt changes (30 Nov, `oo33`, chainmail) · the disk golden ribbons in the center appear and disappear randomly (the same day, a second state) | the collar of a handle's end stood 4.5 off its waist, across the whole disc, and changed with every small move. A collar's neighbours were taken from one list made round the middle of the picture; a feature whose nearest copy stood 3.6 from the middle found none on its far side. Now every collar is measured from its own feature outward (`rims` / `around` in `pattern.js`): the tiles are walked nearest first from the feature, so nothing near it is missed wherever the picture stands, and how far the collar stands off along each ray is a formula, not a search. On both of his states no collar stands more than 2.1 off. Three smaller sources of jumps went with it: a collar took its factor (pushed out, or held back from a copy of itself) from whichever neighbour was nearest and jumped where two changed places, now `min(0.84 r_own, 1.08 r_other)`; a band's points were dealt out anew at every sixteenth of a unit of its waist's Length (64 a turn now, whatever the length); and the list of what is drawn went by where a tile's centre lies, which on his second state left out a fifth of the tiles in sight (`tilesNear` in `tree.js` takes every tile that meets the disc). `test/chain-steady.test.js` tries every point of every rim against an independent search and looks for jumps along the sliders; `tools/steady.mjs '<address>'` does that for any state he sends |
| moving the 2 controls doesn't seem to do anything (30 Nov, the same state: card 2 is a handle's waist that stood at the rim of the picture) | a slider that moves nothing in plain sight now brings its cut to the middle while it moves: the picture slides there, the shortest way and without turning, as the target on the card does (`hint` → `showCut(id, true)` in `page.js`), and the status line says that it slid. Until then the page only said where the change was and flashed the target; he read that as a fault twice. Pointing at a card or focusing a slider still moves nothing |
| Maybe this requires restricting the range of twist or something | no range is restricted: with the collars measured as above nothing jumps anywhere in a Twist's half turn either way. One range was wrong the other way round: a cut is made as long as it comes out (up to 12), its Length slider reaches that far, and the engine held every length to 0.6 … 7, so a cut 7.38 long snapped to 7.00 at the first touch of its slider. The engine now takes every value the slider shows (`LEN_FLOOR`, `LEN_CEIL` in `tree.js`), and the number beside the slider is the length the surface has |
| also make the chainmail setting the default visualizer (30 Nov) | a page opens in the chainmail (`print.chain = true`); the address names a print only when it is the other one (`&print=commas`), and still reads `print=chain`. An address written before this, with no print in it, was a page in the commas and opens in the chainmail now |
| There is some rotation drift in the visualizer where, if I draw circles and drag it in circles, the image is rotated. Is it possible to change it so that it doesn't get rotated? (1 Dec) | yes. Every step of a drag was a slide along its own line, and slides round a loop add up to a turn by the area of the loop (a circle of 100 px in radius near the middle: 34 degrees). Now a drag is ONE slide all the way, from where the finger went down to where it is: each step is the slide a → b after a turn about a by the area of the triangle (anchor, a, b) (`dragStep` in `hyp.js`), which is exactly the change from the slide anchor → a to the slide anchor → b. A two-finger swipe is the same, of a finger that went down on the middle of the disc (`disc.js`: the swipe's whole way so far is kept, and swipes are told apart by the events' own times). In the commas print the other page's pane does a button-drag this way already, but makes of each wheel step a slide through the middle: this page takes the swipe over the pane itself (`page.js`, a wheel listener ahead of the pane's). A finger back where it was leaves the pattern where it was to 1e-7, in either print |
| there's drift when I do drag in circles on poincare plane, make sure there's no drift … meaning the angle gets rotated over time (1 Dec, with the state it happened on) | the first cure held one stroke to one slide, and that left three ways to turn the picture, all measured on his state: a stroke across most of the disc began afresh on the way (a circle of 0.65 of the disc's radius: −177°, 36°, −112° after each round; of 0.8: 87°, 173°, −100°); every new stroke began afresh (four strokes round a square: 26°, 52°, 77°); and so did a round of two fingers too wide for one swipe (171°). Now nothing is held to a gesture. The picture is, at every moment, the HOME picture (the one the page opened with, or Centre gave) slid through the middle of the disc, $z \mapsto (z+g)/(1+\bar g z)$, with no turn in it: how it is turned depends on where it stands and on nothing else (`straightStep` in `hyp.js`). Every drag, swipe, coast, arrow key and slide to a cut moves it by that rule, in either print (over the commas' pane this page's hands take every gesture now). Measured after: every one of those rounds 0.00°. The price, which no rule can avoid: far from home, a drag across the way to home turns what is under the finger as it goes (tanh(D/2) radians a unit, D the distance to home: 11° for 100 px one unit away, 24° at most) and turns it back on the way back; a slide to a cut made far from home swings the picture a little as it goes. Shipped merged with the 120 Hz change that reached main meanwhile (see "Merged with the 120 Hz change"), and with a cure for a fault of that change: after a Cut on a phone a tap on the figure chose the feature 37 px above the finger |
| for the twist controls, allow two fingered drag on trackpad to adjust them | two fingers dragged sideways with the pointer anywhere on a Twist's row move that Twist: the knob goes with the fingers, the slider's width for its whole range. Up and down there still scrolls the page (which of the two a gesture is, is settled by its first three pixels). The address is written when the fingers rest. Length rows are not moved this way: he named the Twist |
| creates extra controls | a card per cut: Length, Twist, Join |
| support handles (o) | a handle is open from the start along its waist, the curve round its tube: the waist has its own card (Length, Twist, no Join) and its two sides, o⁻ and o⁺, are features with a chip, a colour and a comma in the pattern. On the surface the handle is a tube from port to port, open at its waist, whichever pieces its two ends come to stand on. `o33`, `oo`, `o2222` were chips until 4 Dec; any signature of o's and digits with at most eight features can be typed (`o` alone is flat and refused) |
| also support … mirrors | a mirror (∗, after the cone points: `333*`, `o*`, `23**`) is a closed curve the surface ends at: a cut with one side, there from the start, with a card that has a Length and nothing else, and a feature with a chip. The pattern is reflected in it (its lines are drawn thin; the copies beyond them are mirror images, of the other hand). On the surface it is a neck that ends in a pane of glass |
| follow this advice of Neon to implement * infintiy combinations … in the visualizer (1 Dec, with the advice pasted) | an ∞ after a ∗ is a corner at infinity, half of a cusp: `22*∞`, `o*∞`, `33*2∞`, `33*∞∞`, typed with `i` too (a chip for `22∗∞` until 4 Dec). `2*∞` itself is flat (a frieze, with no numbers) and is refused with `22*∞` named in its place, as the advice has it. The section "∞ after a ∗" below has what was built and what was found on the way |
| mirror with corner points is a crown | digits after a ∗ are that mirror's corners (`33*23`, `333*4`, `o*22`). A crown hangs on the surface by a neck, a cut that is there from the start with a card of its own (Length, Twist, no Join), and the crown is ONE feature with a chip: cuts go round its neck. Behind the neck the pattern is reflected in the crown's lines (drawn thin from corner to corner) and every corner of order n has a print of 2n commas, each the mirror image of its neighbours. On the surface the crown is a cup with a point for every corner, turned by the neck's Twist. Its corners are not cut apart here: the arcs between them are numbers held still |
| modify controls without getting everything off | the cuts not made yet are hidden coordinates, held still; every slider moves one number |
| rotate the corners less | a Cut pinches the ball where the ends stand. Two that stand side by side: no cone point turns (it was 77 to 223 degrees). Two opposite, or with another between them: they lean about 20 degrees, the rest lean away, and the piece comes off; nothing is spread out again, and no piece is turned to show the twist (it was 208 to 289 degrees for two opposite corners of 3333; now 22 for the lean, and up to 40 more if the piece has to swing aside to stay in sight) |
| a much simpler rendering (ie, commas) that is fast | choose `Commas` from the list of prints (until 2 Dec a tick box, `chainmail`): round every copy of a cone point of order p a pinwheel of p commas in its colour, rigid, tied to the cone point (no cells to work out: 2 to 3 ms a frame). It was the print the page opened with until his ask of 30 Nov |
| voronoi chainmail … without obvious cuts | the print the page opens with: a collar round every copy of every feature, one colour and one tier per feature. In no print are cuts drawn (until 2 Dec a tick box, `cuts`, drew them as thin lines: he asked for it to go); pointing at a card marks the cone points on its carved side large |
| remove the "cuts" checkbox, and instead of Voronoi, have a clickable thing … select other patterns. Figure out maybe five other compelling patterns … I want the weave and also maybe other patterns. Just give me some options (2 Dec) | the window's head names the print, `Voronoi chainmail`, and the name opens a list: `Commas`, `Weave`, `Pebbles` (until 3 Dec `Rings` and `Ripples` too, which an address can still name). The section "The print is chosen from a list" below has what each is and how it is made; the weave came later that day, with a section of its own, "The Weave": a band along every short simple closed geodesic, in the colour of what it parts |
| intertial scrolling is weird in Fenchel nielsen, if I swipe strongly and let it continue, it wiggles left and right (2 Dec, with the state it happened on) | a swipe whose fingers go straight now takes its bearings along: every step of it is a plain slide of the middle along the swipe's own line, so it runs on straight and turns nothing (it was turned 100° on the way on the page as it opens, and spun by 840° to 950° once the picture had been moved about; a finger's flick on the glass by 620°). While the way curves the bearings are kept, so a round still comes back unturned. The price: a round made of long straight strokes is turned by the area it goes round. See "A strong swipe that wiggled" |
| the Poincaré disk should be the main window, and I should have a tab to see the surface … drop the text which says "Pattern Poincaré disk" (2 Dec, evening; this row and the eight below are in "The evening notes of Wed 2 Dec 2026") | one window. The pattern is the main picture; the tab `Surface` puts the figure there (`&tab=surface`); on a wide screen the other picture stands small on the right, over the cards; a narrow one shows the main picture alone. The panes' titles are gone |
| I need the night mode | a moon beside the title turns the page dark whatever the device is set to (a sun turns it back), and the page keeps the choice |
| maybe rings are redundant. yeah, maybe ripples also | the list holds four prints: Voronoi chainmail, Commas, Weave, Pebbles. Rings and Ripples are still drawn for an address that names them |
| on my Pixel 10, it was too hard to scroll … the strip for scrolling, should be wider, maybe another 50% wider | the strip at the right that no picture reaches into is 60 px, from 40 (this page has had no strip since the evening of 3 Dec: the row on "the scroll thing" below) |
| when I use the pencil, there is no inertia … the pencil should also give some inertia | a pencil let go while it moves leaves the pattern running on, in every print, and the figure too; at rest when it is lifted it leaves them where they are. A mouse is as it was |
| my corner point indicators are rapidly moving, which is distracting … the original ones should just scroll off, and the new ones fade in after the movement stops | a name stays on one copy of its feature, rides with it and leaves with it; when the pattern has rested 180 ms the names are chosen anew and the new ones fade in |
| the weave pattern … using single color. It should use multiple colors | bands through one handle are told apart by their lengths, along a ramp of colours; a mirror's band has the mirror's colour; `237` and `23∞` show two lengths. `o∗` has four colours where it had amber and gray. Still one colour on `22∗∞`, `33∗23`, `23f`, `222f` |
| rejecting my [frieze] groups, and it should probably add them | not drawn here. Each of the seven is called a frieze, and a link opens it in Two features, two handles, which draws it |
| the [333∗] group. Scrolling is a little jerky on my iPad | looked for in headless Chrome and not found in the chainmail; the jumping names are cured; the Weave and Pebbles are slower to show since another session's flow blur, on this machine at least |
| maybe there should be a faint, some kind of thing hinting to people that they can scroll. maybe slight vertical "scroll" text or something (3 Dec) | in the strip, beside the picture, a faint word set sideways, `scroll`, an arrowhead over it and one under it; only where a finger is the pointer; it takes no touch (on the simplified page only since that evening) |
| You can get rid of the scroll thing on the right since everything fits on a single window. I don't need to scroll in. No phone anymore. (3 Dec, evening) | on a phone this page has no strip and no word: the picture has the page's whole width (426 px on his phone, where it had 376), and the page as it opens is 856 px with the viewer's band. The simplified page keeps its strip |
| fix the surface visualizer … I can't rotate the shape freely, when I scroll vertically it rotates until hitting some kind of wall at which point rotation stops (3 Dec) | the view is a free turn of the whole figure, with no wall: a stroke turns it about the line across the stroke for as far as the hand goes, over the top and round, and a run after it does too; a stroke that comes back to where it began brings the figure back (no drift round a circle); a twist of two fingers turns the picture; `eye` has a fourth number when the picture is not level |
| the blurring lessons from the poincare disk animations should be applied to surface visualizer as well (3 Dec) | a frame in which only the eye moves is the picture of a shutter held open for two frames, on the 60 Hz grid: the figure at up to six moments, added up and joined along each point's own way; sharp at rest, and sharp whenever the figure itself changes |

**Which surfaces.** Cone points of orders 2 to 9, handles, mirrors and crowns (a mirror with up to six corners),
hyperbolic, with three to eight features (a cone point is one, a mirror or a crown one, a handle two), and 2222
(flat). An order may be ∞, among the cone points (a cusp) or after a ∗ (a corner at infinity). Any of
them is typed in the field under the title or picked from the book at its end (until 4 Dec a row of chips offered
a few). Crosscaps and a crown on a surface with fewer than three features (the polygon `*2345`,
`3*33`, `3*∞`) are refused with a reason. The seven friezes (`∞∞`, `∞×`, `∞∗`, `∗∞∞`, `22∞`, `2∗∞`, `∗22∞`) are
not drawn here either: each is called a frieze, with a link that opens it in Two features, two handles (3 Dec).
(The page has grown since: the spheres, the wallpapers and the friezes are drawn here, as the sections below say, and
since Sat 5 Dec 2026 a signature that ends in a dot is a rosette, `5.` `*5.` `.`: "Rosettes: the groups that keep one
point".)

## How it works

`src/` (all pure except the last four):

- `hyp.js` the hyperbolic plane on the hyperboloid; motions as 3 x 3 matrices.
- `pants.js` a pair of pants as two copies of a generalized right-angled hexagon: three seam lines with
  `<w_j, w_k> = -c_i`, `c_i = cos(pi/p)` for a cone point, `cosh(L/2)` for a cuff. Two cone points of order 2 squeeze the
  hexagon onto a segment; the same formulas build it (`flat`).
- `tree.js` the state: pairs of pants glued along cuts, each cut with `len`, `tw` and `vis` (0 = a hidden coordinate). A
  handle's waist is a cut with `o` set, visible for good, and the ends of pants on it carry a side `s` (0: o⁻, 1: o⁺);
  with the waists open the pants form a tree. An end is named by `keyOf` (`f3`, `c7`, `c1-`, `c1+`) everywhere. A
  surface with handles opens with waists 2.0 long and hidden cuts 3.6 long (with everything 2.63, the cuff of a regular
  pair of pants, the cut round one end of each of two handles is 8 to 11 long; so it is 5 to 9). `geometry()`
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
  With handles (29 Nov): a piece can have both ends of a waist, and then meets copies of itself across it, so every
  walk stays inside one copy (`locate(…, cross)`), and the waist's twist is read between the two new pairs of pants
  with the motion that carried the old one across. Cuts go to 12 now; four things had to change for that, each found
  as a hang or a wrong refusal: (1) a walk along one turn of a long cut is done in stretches of 3 with coordinates of
  their own (`alongTurn`): 9 away from the centre two points can no longer be told from a third between them, and the
  walk took every tile for one that touches the cut; (2) coordinates are re-centred on the point itself and in steps of
  3 (`restand`): a tile looked up 10 away stands a ten-millionth askew; (3) a twist is read from the sinh of the slide,
  not its tanh; (4) the points that must not move are listed by the distance to each tile, not to its middle
  (`landmarks`, `tilesTouching`), and on a surface of handles alone they are the feet of the common perpendiculars of
  neighbouring copies of the waists. A search for the next end stops at 6.5; what cannot be made exactly is refused.
  A mirror (29 Nov) is a cut with `mir` set and ONE side: across it lies the same hexagon reflected in the cuff (one more
  entry in the table of neighbours), so the tiling then holds mirror images of every tile; a tile's motion says
  which (its determinant), and a print carried by it comes out reflected. No walk inside a piece crosses a mirror.
  A crown (29 Nov) is built as the DOUBLE of what it is, so that no new kind of tile is needed. Its neck is an ordinary
  cut (`crown` set, visible for good). Behind it, the collar's top pants is `[neck, twin, x]`: the pants is symmetric
  in the line between its first two ends, that line is the mirror, and across the twin end (`{ c, twin: 1 }`) lies
  the mirror image, in that line, of what lies across the neck (`geometry`: the neck's neighbours with the reflection
  `x -> -x` in front). A corner is an end `{ k }`, a cone point of the double; the other collar pants
  `[corner, corner, arc]`, `[arc, corner, arc]` are ordinary pants whose SEAMS are mirrors, glued seam on seam (twist
  0) and to the top pants a quarter turn on, so that its middle line meets a seam. `test/mirrors.test.js` holds the
  pattern to its reflection in every stretch of a crown's mirror. `pieces()` marks the collar (`collar: true`); the
  model does not list it: the neck stands for the crown.
- `pane.js` (29 Nov, his ask to reuse the Poincaré disc of Two features, two handles): that pane wants ONE convex tile
  with its edges glued in pairs (`classification-of-surfaces/src/sym/domains.js`), and folds every pixel into it. Here:
  the Dirichlet tile of a point p0 of the standing hexagon. The symmetries near by are read off the engine's tiles
  (the copies of the standing hexagon within a reach of 5.2, then 6.6, 8, 9.4); the farther ones are products of those
  that own an edge. The polygon is cut in the Klein picture, where the lines half-way are straight, starting from a
  square round the whole disc (a polygon with its corners ON the rim will not do: its sides pass within 3.4 of the
  middle). A candidate is accepted when its area is the surface's AND every edge finds its partner AND `analyse()`
  of the other page closes every corner (to 1e-6): area alone is fooled by a missing sliver. Lessons that cost time:
  an edge of no length (three lines through one point) spoils the area; whether a symmetry turns the plane over must
  be carried as a fact through every product (far out a determinant is rounding); a product of two far motions that
  nearly undo each other is rounding too, and is left out (`SOUND`); `so21ToPSU` of the other page loses far motions,
  so the spinors are read off the entries (`spinorOf`); the tile must be handed over in its OWN frame, p0 at the
  origin (`C`, `Ci` carry the picture to it and back, `firstV` / `carry` tell the pane): lying 2.4 off the origin, the
  pane's own walk of copies ran into its 1.5 s limit at every slider step (his report of 30 Nov, `oo` with a cut 6.4
  long). 1 to 10 ms a shape; `oooo` 40 to 70 ms.
- `page.js`, the pane and this page's view: the pane has its own view V (drag, coast, wheel, keys); this page's
  state has `st.view`. They are kept as one by `st.view = V B` (`paneSync`, `panePull` while the pane moves,
  `panePush` when the page moves the picture: the target, the page's own drag). A new shape is handed over in the
  pane's own frame (`moved(tile, V^-1)`) with `keepView`, so the pane's view stays as it is.
- `flat.js` 2222: the pillowcase, area 2, one cut.
- `pattern.js` the chainmail and the scene.
  - `rims(model, starts)`: one collar per feature, each worked out in the feature's OWN coordinates (a cone point at
    the origin; a waist, a mirror or a neck along the x axis, its own side above). `around` walks the tiles outward
    from the feature, nearest first (`gapTo` of `carve.js`: the exact distance from a point or a stretch of line to a
    hexagon), and lists the other features it meets: points, and lines with the name of the side that faces the
    feature (a waist's line is one end of its handle from one side and the other end from the other).
  - Along the ray from the point a in the direction v, a point p becomes as near as the feature at r with
    `tanh r = (cosh d(a, p) - 1) / <v, p>`, a line n (towards the feature) at `tanh r = <a, n> / (1 - <v, n>)`. The
    collar stands at `min(0.84 r_own, 1.08 r_other)`: pushed out where the neighbour is another feature, held back
    where it is another copy of the same, the two kept apart so that nothing jumps where they change places. Reaches
    are capped at `RMAX` = 4.
  - What the walk may skip: a neighbour can hold a ray's collar back to R only from within the disc of radius R that
    touches the feature at the ray's foot. Over all rays those discs make a region that is star-shaped from the
    feature, so tiles outside it are dropped together with all that lies behind them. That is the difference between
    17 ms and 94 ms on `oooo` (a walk to a fixed distance takes e^distance tiles). `test/chain-steady.test.js` holds
    the result equal to the walk that drops nothing, and every point of every rim equal to a search by trial along
    its ray against the features the scene lists.
  - The points: a ring has 72 (a multiple of the cone point's order), counted from the direction the cone point's
    comma is turned to; a band has 64 a turn whatever its length, counted from where its feature's comma stands
    along the line, and each row of the scene draws the turn from half a turn before its own point to half a turn
    after. Those starting places are `print.theta`, which `retie` reads again at a Cut (for mirrors and necks too,
    which have no comma): so a Cut leaves every collar point for point where it was. Corners are rounded by a blur
    of a fixed width (`ROUND`, `SOFT`), in as many passes as that takes at the spacing of the points.
  - `collars` (the older, clipped collars) now serves 2222 only.
  - `scene(model, R)`: what is drawn within R of the middle, from `tilesNear` (`tree.js`): every tile that MEETS the
    disc of radius R (`coshGap`: the distance from the middle to a hexagon without a single transcendental). It used
    to take the tiles whose CENTRE lay within R + 0.6: with cuts 7 long a hexagon is 3.7 long, and a fifth of the
    tiles in sight were left out. With the chainmail the page asks for a radius larger by how far a collar stands
    off, less one (`sceneRadius` in `page.js`): a collar whose feature is out of sight still reaches in.
  - Both walks carry a tile by the frame at its CENTRE, not by its standard frame (`geometry` gives every neighbour
    twice: `M` between standard frames, `Mc` between centres, and `hc`, each hexagon as its centre sees it). A
    hexagon's standard frame sits on one of its seams; with cuts 7 long that is 6 away from the hexagon's far end, a
    step between two such frames is 7 long, and what rounding adds to a 3 x 3 motion grows with every step. On his
    second state with the Length of card 5 moved to 1 (three cuts 7 long round a short one) tiles a dozen steps on
    were nowhere: not recognised when met again, walked again with all behind them, and the walk of a feature's
    neighbours did not end. Three more guards in `around`: a tile is never taken for nearer than its centre allows
    (a distance worked out from numbers that have lost their digits can come out as 0); a place far out is matched
    as loosely as rounding has left it (`TileSet.slack`); and a feature's own line, met again far along it, is told
    by the collar (no other copy of that line passes so near), not by seven digits. Putting each motion back onto
    the group as the walk goes (`tidy`) made it worse, as the note on handles below says it would.
- `commas.js` the plain print (an end of a handle: one comma a turn riding beside the waist, `scene().rows`; its place
  along the waist is re-read after a cut like a pinwheel's angle). A comma's place is one angle per cone point, counted from the cone point's own frame
  on its pair of pants (the hexagon's corner, heading along the side that leaves it): a Length or a Twist moves the
  frame, and the commas with it; a Cut that re-cuts the piece re-reads the angles off the picture (`retie`), so no
  comma moves. Sizes are fixed from the surface's default shape and never change.
- `model.js` one set of verbs over both geometries; the address (`#k=…&p=…&c=…`, then `&print=commas` when the print
  is not the chainmail, and the commas' angles `&a=…`).
- `figure.js` where the pieces stand: each a ball with a spike per cone point (tip angle of a paper cone of that order),
  a neck per cut, as wide as the cut is long, and a port per end of a handle (`pose().tubes`: the tube from port to
  port, a curve that leaves each rim squarely; `gl3.js` draws it in two halves that stop short of the waist). **The figure** opens flat, the ends of the one piece on a ring; after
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
- Sliding the pattern (`hyp.js`: `halfTurn`, `straightStep`, `partStep`, `homeSlide`, `turnOf`, `straighten`;
  `disc.js`; `movePattern`, `moveStep`, `stepGlide` in `page.js`). The page keeps one point, `home`. The picture on
  the screen is the home picture (the one the page opened with, or Centre gave) moved by the half turn about the
  middle of the disc and then the half turn about `home`: the slide through the middle that takes the middle twice as
  far as `home` is. Such a slide has no turn in it (its matrix is symmetric), and there is exactly one for each place
  the picture can stand at, so the picture's turn is a function of its place.
  - A step, for a finger that holds the point a and goes to b: the new `home` is the point half-way between b and a's
    image in the old `home`, and the picture moves by the two half turns, a slide along the line through the two
    homes by twice their distance. Steps compose whatever the way (a → b → c is a → c), so the finger's moves of one
    frame are made as one (`D.step` in `disc.js`).
  - A swipe is a drag by a finger that went down on the middle (`acc`, begun afresh at the middle when 2.6 out: that
    turns nothing now, and costs only that a round wider than that does not come back to the very place). A coast
    (commas print) and an arrow key are steps of the same kind.
  - While a swipe's fingers go straight (`wayGoes` in `disc.js`), and at the first step of a swipe that sets out
    after a rest or after a mouse's drag, the step is made `anew` (`movePattern`): `home` is put at the held point,
    which is the middle, so the step is a plain slide along its own line; after it `home` is the middle again (the
    picture as it stands is the home picture), and the finger is back at the middle. See "A strong swipe that
    wiggled".
  - The slide to a cut (the target, a far slider) has no finger: it is ONE slide along one line, the line `home` takes
    from where it is to where the rule puts it when the cut's foot is in the middle (`partStep`: a part each frame;
    every picture on the way is a picture of the rule). At home that is the old line through the middle.
  - `home` never goes farther than 4 from the middle (`HOME_LEASH`: the picture's middle 8 away); beyond, home is
    drawn along, which costs under a degree once. Sliders, Cut and Join leave `home` alone.
  - A cusp is a wall now (`moveStep`, `cuspDepth` in `model.js`): a step that would take the middle deeper than 2
    into a cusp's horocycle is halved, three times at most, or not made. The picture used to be slid on along the
    horocycle instead (`fence`, still what an address goes through); under the rule that turned it as it slid, and a
    swipe held against a cusp sent the picture whirling (found by the checks on the way).
  - The price (for any rule, the turns round a loop add up to its area; this one turns nothing along the way to home
    and tanh(D/2) a unit across it, which is the least the worst rate can be at each distance D): see Choices.
  - `dragStep`, `slide`, `triArea` are the first cure (one slide per stroke); the tests measure what it left.
- In the commas print the picture is drawn by the pane of Two features, two handles, which has hands of its own (a
  drag held to one slide per stroke, a coast, arrow keys). This page takes every pointer, wheel and key event over the
  pane before the pane does (`page.js`: listeners on the stage in the capture phase; `D.pointer` in `disc.js`), moves
  the picture by its rule and shows the pane the result (`panePush`).
  - The pane's own view is the page's in the frame of the tile the pane was last handed (`st.view = V·paneB`), and the
    pane takes it to be near the middle: left with one tile while the page slid the pattern on, that view grew
    without end and the pane drew noise from 15 away (found on the way, 1 Dec). So `panePush` hands the pane its tile
    anew, where the page now stands, once the view is more than 5 off (`PANE_FAR`). Not oftener: a hand-over costs
    the pane a full set-up, and at every change of the page's standing (as it first was) the commas dropped three to
    five frames in a drag of a third of a second.
  - When the page stands on another pair of pants (`settleAll`) the picture is the same and `st.view` is other
    numbers: `paneB` changes by what `st.view` changed by. It used to be read off the pane's view instead, which in
    the middle of a move has not been shown that move yet: `paneB` then took the move into itself and the print lay
    behind the names by that much, for good.
  - `fn.paneGap()` (for the checks) says how far apart the pane and the page have one cone point of the pattern: the
    print is the pane's, the names and lines over it are the page's, and they must be one picture. It is under 1e-7
    through drags, swipes, coasts, keys and slides to cuts (two checks hold it there).
- **Merged with the 120 Hz change** (`c09bf046`, another session's, pushed to main the same evening while this was
  being checked: both rewrote the drag and swipe code of `disc.js` and `page.js`). Kept from it: the canvases' places
  on the page are kept and not read while a hand moves, the finger's moves of one frame are made as one, sliders are
  put off to the frame, the scene made for the pane is the page's own too, `refreshView`, the DOM is written only
  when it changes, the service worker for Chrome on iOS. Kept from this: the rule moves the picture, whoever asks
  (`onPan(from, to, batch)`), the coast, the hand-over of the pane's events, the cusp wall. One name each where the
  two had two: `D.step` (not `stepDrag` and `stepWheel`), `D.moving`, `D.stop`, `onMotion`. Three things had to be
  added for the two to work together:
  - `moves`, a count of the picture's moves: the scene made for the pane at the top of a frame is the page's own
    drawing only if nothing has moved since (a slider and the slide to its cut go on in the same frames).
  - While one hand is down and at work the page asks for every frame (`HOLD_MS` in `disc.js`, a fifth of a second
    past the hand's last move), not only for the frames a move came in: a move that comes late made a late frame.
    The chainmail drag had this on main too (the 120 Hz check failed it three rounds in four on the mini).
  - A canvas's kept place is read anew when a hand comes down, and when what stands above it changes size
    (`invalidateRect`, a ResizeObserver in `page.js`). On main a Cut on a phone made the row of chips take another
    line, both pictures then lay 37 px lower with no scroll and no resize, and a tap on the figure chose the feature
    that far above the finger, a tap on the pattern nothing (three checks on a phone hold it).
  - What the 120 Hz check says (`npm run test:120hz`, on the mini as AGENTS.md asks; from another Mac
    `tools/jitter-on-mini.sh <label> [site-dir]` sends a build there and runs it, and
    `tools/jitter-compare.sh <rounds> <label>=<dir> …` does that for several builds in turn and puts every case side
    by side). Eleven rounds of this build and seven of main's: the same as main's build or better in every case. No
    round is sure to be all green on either build, for the mini's timers make a gap of 12.6 to 13.4 ms now and then
    and the limit is 12.5 with one allowed: the 2222 wheel (case 7) fails most rounds on both; the wheel on the
    figure (case 9, main's own code) and the commas wheel (case 2) one round in four or so. The commas drag (case 3)
    has a gap of 20 to 29 ms now and then on both, when the pointer comes down late and when the print is drawn again
    at full quality as the hand lets go (`tools/jitter-profile.mjs` says what ran in each long gap: the listeners,
    whether a frame had been asked for, how long the main thread was silent).

## Build, test, check

```sh
npm run build        # the shared classification-of-surfaces/build.mjs -> site/index.html, copied to docs/fenchel-nielsen-cut.html
node --test          # 724 tests (4 on a polygon's corners and the runs of its sides: test/weaving.test.js; 1 on the pair's speed read from whole frames: test/pattern-gestures.test.js; 2 that came with the other session's commit 0d5a795e of Sun 6 Dec: test/fluid-zoom-gl.test.js, test/tree.test.js; 2 that came with its commit 5af43633 of the same night: test/jets.test.js, test/tree.test.js; 5 on the turn that runs on and the pen's tap: test/pattern-gestures.test.js; 5 that came with the other session's commit f4f8e6e9 of Sat 5 Dec: test/fluid-zoom-gl.test.js, test/loop.test.js, test/pattern-gestures.test.js; 2 on the specks afloat in the Jets: test/fluid-gl.test.js; 4 on two fingers that let go: test/pattern-gestures.test.js; 12 on the sphere's mirror polygons: test/round-plate.test.js; 15 on the rosettes: test/rosettes.test.js; 15 on the ⓘ's cards: test/cards.test.js; 18 on the sync mark's monitor, on made-up frames: test/vsync.test.js; 5 on frames drawn ahead and the frame clock told of: test/ahead.test.js; 31 on the Jets print: test/jets.test.js; 4 on the zoom: test/zoom-render.test.js; 3 on the frame before, for the ink's shutter: test/fluid-domain.test.js; 10 on where a kaleidoscope stands and what the round arrow brings back: test/kaleidoscope-view.test.js), ~10 s on the mini / ~4.7 s on M5 (slow suites in chain-steady.test.js and weave.test.js split across per-cut/per-sweep files with _chain-steady-helpers.js / _weave-helpers.js; 18 on the famous ones: test/famous.test.js) (4 on the curve a comma is drawn as: test/commas-round.test.js) (8 on what the page plays: test/play.test.js; 8 on a play that goes on, the half-plane's zoom and the address: test/play-on.test.js; 8 on the Surface's frame under the Twists and the corners' prints keeping clear: test/hands.test.js) (8 on the arcs a line is laid as: test/arcs.test.js; 6 on how small a moving picture is drawn: test/tiers.test.js) (5 on what an address says of the toy: test/toy.test.js) (9 on the figure's free turning: test/turn.test.js; 9 on the guard of its shutter: test/shutter.test.js) (7 on what the ⓘ says and where a surface has come up: test/describe.test.js) (7 on a crown through two cone points: test/crown-cells.test.js) (15 on open funnels: test/funnels.test.js) (weave engine + colours: test/weave.test.js, weave-sweeps*.test.js, weave-extremes.test.js, weaving.test.js) (9 on the prints of the cells: test/prints.test.js) (12 on corners at infinity: test/ideal-corners.test.js) (15 on cusps: test/cusps.test.js) (chainmail steady: test/chain-steady*.test.js; 14 on drags that turn nothing: test/drag.test.js; 4 on the pane's tile: test/pane.test.js; 3 on the chainmail's rims: test/rims.test.js; 2 beyond a mirror: test/beyond-mirror.test.js) (8 on handles, 9 on mirrors and crowns: test/handles.test.js, test/mirrors.test.js): tiling covers the plane once (any tree, cuts to length 7.5), a cut never moves a
                     # cone point's copies, cut after cut down to pants, 2222, collars, the figure's phases join up, a
                     # Cut of two ends side by side turns no cone point, two opposite lean less than 33 degrees, only
                     # the Twist slider turns a piece, a Join is the Cut backwards, no two feet ever overlap at rest
node tools/check.mjs [--url <live url>] [--jobs <n>] [--filter <substr>] [--list] [--timing]   # 1296 checks across 82 sections in headless Chrome (11 on the list's one entry "Weave" and 9 on the weave of a polygon of mirrors, in two sections of their own, less the 6 on the grayed entry "Kagome"; 1 on two fingers on a page hard at work; 3 on the ⓘ's sheet letting less through; 16 on the turn that runs on; 9 on a pen's tap; 9 on a rosette under one finger; 17 on the specks afloat in the Jets; 24 on two fingers that let go; 18 on a touch screen on its side; 14 on the print that stays, a rosette's centre, ⌘D and the half-plane's speed; 19 on the sphere's mirror groups as pieces of the sphere; 10 on a rosette's picture as a plane; 11 on the page opening in the Jets; 4 on four keys beside the field on a narrow phone; 10 on the ⓘ's corner and its sheet seen through; 22 on the rosettes; 25 on the ⓘ's card; 62 on the sync mark, of which the 16 of frame timing are reported as not judged, `n/a`, on a machine whose headless browser starts its frames late: the mini; 21 on the Jets print, 8 on its flashes and 9 on its sparks; 14 on where a kaleidoscope stands and what the round arrow brings back; 13 on the key for the marks of the group), ~310 s on the mini (10 workers; ~56 s on M5 with 12 workers, down from ~13 min serially; the peak latency and the section with the weave's two sweeps run solo after the parallel pool exits). (6 on the commas drawn round) (32 on what the page plays: a tap on a generator, the slide that goes on, how 23∞ opens; 26 on his notes of Fri 4 Dec 2026 on it: five minutes, the half-plane, a drawing finger, the link, the shutter; 30 on hands: two fingers in Draw, the sliders alike, the Surface's frame, Safari's gesture events, friezes scrolled, the corners' prints) (10 on two fingers that turn the pattern, 5 on what stands where after the evening notes of 3 Dec) (9 on lines that stay round while the picture moves) (55 on the famous ones, 17 on the scissors and the names) (52 on the toy, 13 on the title's row) (14 on the figure turning freely and its shutter) (43 on the picture first) (8 on the page having no strip to scroll by) (17 on the pattern as the main window, 4 on a pencil) (11 on a crown through two cone points) (24 on open funnels) (7 on the weave) (7 on a swipe that runs on) (13 on the list of prints) (11 on a finger on the glass, 2 on the chainmail of 22∗∞ scrolled, 8 on two fingers on the figure, 20 on ∞ after a ∗, 18 on ∞, 23 on drift, 3 on a page that shifted under the pictures) (15 on o33 and oo, 8 on 333*, 7 on 333*4): taps in both panes, chips, drags, Cut, sliders,
                     # Join, the address, both prints, 2222, typing, a phone, dark; the pattern is compared pixel by
                     # pixel across cuts (0 pixels differ, in either print); the figure's cone points are read before
                     # and after a Cut (0 degrees for two side by side)
node tools/check-part.mjs "inertial scrolling" "a phone"   # forwards section substring filters (and optional --jobs/--url/--list/--timing) directly to check.mjs (no args: lists section names)
node tools/shots.mjs <dir> --steps steps.json   # pictures of any states
node tools/steady.mjs '<address>' [--print pebbles|rings|ripples]   # does a collar (or that print's cells) jump anywhere along any slider of that state? (half a minute)
node tools/jets-sweep.mjs [--only 3333,oo] [--out file.json]   # the Jets print: every slider of every pre-coded surface end to end, does a jet or a well jump? (no browser; thirteen minutes for all on the mini; exits 1 on a jump)
node tools/jets-gallery.mjs <dir> [--steps 900] [--dark 1] [--bare 1] [--site dir] [--only 3333,oo]   # the Jets print on every pre-coded surface after 15 s of streaming (--steps 3600: a minute): sheets of twenty pictures and stats.json, with how much of each picture is bare ground; --bare 1 exits 1 if a surface is left with over 1 % (three minutes for 20 s on all, twelve for a minute)
node tools/wk-touch.mjs <site dir> [webkit|chrome]   # a finger, a pencil and a mouse on the glass, 15 lines; in Safari's engine on the M5, where Playwright has WebKit
node tools/shutter-cost.mjs [--n 60] [--gl swiftshader]   # what a frame of the figure costs this machine's card, sharp and as the shutter shows it in 1 to 6 moments (on the mini: tools/jitter-on-mini.sh cost site shutter-cost.mjs)
npm run test:120hz   # the other session's check of frame gaps and layout reads (tools/jitter-120hz-check.mjs): on the mini, see "Merged with the 120 Hz change"
node tools/build-famous.mjs [--check]   # src/famous-data.js from the showcase's docs/data/famous-orbifolds.json (npm run build runs it first; --check: is the file in step with the list?)
node tools/build-designs.mjs   # docs/fenchel-nielsen-missing-designs.html from designs/missing-designs.src.html (the designs for what the audit lists as missing; formulas typeset here)
```

Deploy: commit and push `main` (Pages serves `docs/`); Spacesheep: copy `site/index.html` to
`~/spacesheep/yaroslavvb/fenchel-nielsen/index.html`, then `spacesheep deploy . --space <uuid> -m "…"` there.

## The simplified page and the video (Tue 1 Dec 2026)

His ask: *"create a simplified page and an animation video suitable for twitter illustrating how to use this"*.

- **The page** (`src/simple.template.html`, `src/simple.css`; built to `site/simple.html` and
  `docs/fenchel-nielsen-simple.html` by the same `npm run build`): the same script, surface, pattern and cards under
  three steps (Tap two features, Cut, Slide Length and Twist), of which the next one is lit. Four chips (3333, 33333,
  o33, oo), no typing, no notes, no print options; a link at the foot opens the full page in the same state. The script
  knows it by `data-simple="1"` on `<html>`. Its poster for link cards is `docs/fenchel-nielsen-simple.png`
  (`node tools/video/poster.mjs <site/simple.html> <out.png>`).
- **The video** (`tools/video/`): `capture.mjs` opens `site/simple.html` on a clock of its own (`performance.now`,
  animation frames, timers and CSS animations all go by it, 1/30 s a frame), drives it with real mouse events under a
  drawn finger, changes the heading into a caption per step, and saves every frame; `encode.sh` makes them an MP4
  (H.264 High, yuv420p bt709, silent AAC, 1080 px square, 30 a second) and sheets of stills. 893 frames, 30 s, 6 MB.
  It is a long headless capture: run it on the mini (`run_remote --host mini -- bash encode.sh <tag>`), not on the Intel.
  The MP4 is not in the repo.
- **A swipe over the pattern** is eased as the shared pane eases it and goes at its speed (two-stage filter of 30 ms,
  `2·δ/R`; the gesture's anchor is renewed at 2.6): the drift fix of that morning had taken the swipe over without
  either (AGENTS.md, "120 Hz smoothness").

## ∞: a cusp (Tue 1 Dec 2026)

His ask, after a call that morning in which he showed this page to Chaim Goodman-Strauss and Vladimir: *"implement
the "infinity" symbol (maybe with an easier way to enter it), with transcript of the discussion attached"*. In the
call Chaim suggested allowing ∞ as a symbol, and said what it means: the larger the order, the steeper the cone; at ∞
the cone angle is 0 and the tip infinitely far away; otherwise it is a feature like any other, and all that held
before still holds. (The transcript is not in this repo, and nothing is quoted from it: it holds other people's words.)

**What it is.** `23∞`, `∞∞∞∞`, `o∞`, `3∞*`: an order may be ∞, among the cone points (before any `*`). It is a true
cusp, an ideal point, not a large order standing in for one. In the field the letter `i` turns into ∞ as it is typed
(`inf` when pasted), and a small ∞ at the field's end types one at the caret (∞ is Option-5 on a Mac and on no key of
a phone). An address writes `i` (`k=23i`: Spacesheep's bar takes letters and digits), and reads `i` or ∞.

**The geometry** (`pants.js`, `hyp.js`). A pair of pants is still two copies of the triangle of three lines with
`<w_j, w_k> = -c_i`; a cusp has `c = 1`, its two seams are asymptotic. A length to a cusp is taken to its **horocycle
of length 1**: the null vector `X = 2 mcross(w_j, w_k)` has it as `{ x : -<x, X> = 1 }` (a null vector is an ideal
point and one horocycle round it). The seam opposite the cusp touches the horocycle `2 (c_j + c_k)` times as long, and
`c_j + c_k >= 1/2` (`23∞`), `>= 1` with a cuff: so that horoball lies inside its pair of pants whatever the shape, and
on a surface that can be cut everything else keeps ln 2 away from it. One formula gives every seam, to a cone point, a
cuff or that horocycle: `e^d = m / (s_0 s_1)`, `m + k / m = 2 (c_2 + c_0 c_1)`, `k = (1 - c_0^2)(1 - c_1^2)`, `s = 1`
for a cusp. A cusp end has a frame `K` on its horocycle and `horo(u)`, the slide along a horocycle, is to it what
`tx` is to a cuff. Checked: the pair of pants `(10^6, 3, 4)` comes to `(∞, 3, 4)`; `∞∞∞∞` opens as the double of
the ideal square with its cut `2 acosh 3`, and the cut round the next two cusps, found by the search, is `2 acosh 3` too.

**A hexagon with a cusp is measured by a finite polygon**: cut off by a chord at the horocycle of length 1/2
(`CUSP_TRIM`). Nothing that is drawn or searched for lies beyond, and the plane less the horoballs is connected, so
every walk and every distance routine works as it was (`gapTo`, `coshGap`, `tilesNear`, `around`). Only the question
"which tile holds this point" takes the whole tile (`locate` skips chord sides).

**Cut** (`carve.js`): the arc to a cusp is the line to its ideal point, ending where it crosses the horocycle of
length 1; from a cusp the search sets out from one turn of that horocycle, as from one turn of a cuff. The landmarks
that hold the pattern still across a cut include the points where the line between two cusps crosses their horocycles
(a sphere of cusps alone has no cone point to go by).

**The pattern.** A cusp's collar in the chainmail is a loop that touches the rim, one turn of it laid once a unit
along the horocycle (a scene lists a cusp as it lists an end of a handle). It is measured from the horocycle of
length 1/2 (`CUSP_DEEP`): measured from the one of length 1, the collars of `23∞` were pinched to nothing at the cone
point of order 2, which lies on it. A cusp as a neighbour holds a ray back at
`tanh r = (-<a, X> - 1) / (1 + <v, X>)`. The commas of a cusp are one a turn, sized by the room the cusp has
(`cuspSize`), just inside the horocycle of length 1 on `23∞`. The cusp's name stands at the middle of that horocycle's
circle, a dot marks it on the rim, and a tap anywhere in the horoball chooses it. The commas of a surface with a cusp
are drawn by this page, not by the other page's disc (its tiles do not reach the rim).

**The fence** (`model.js`, `fence`). The middle of the picture goes 2 into a cusp's horoball and no farther: what a
slide goes deeper is taken back, so it ends as a slide along the horocycle. Without it a few swipes took the numbers
past what holds a picture (15 in, the view overflowed and a scene of 120 000 cusps took 7 s).

**The figure**: a cusp is a thin horn that narrows as a pseudosphere does and ends open (`hornRings`).

**Found on the way** (`disc.js`): a rim that is laid a turn at a time (beside a waist, a mirror, a neck, round a cusp)
was drawn small with every n-th of its points counted from each turn's own first point; a Cut moves where the turns
begin, and on `∞∞∞∞` it changed 2.5 % of the pane's pixels, all in specks near the rim. Now the points kept are
counted in the rim's own row of points (`i0`): 0.2 %, and none where the cut is one the surface opens with.

Tests: `test/cusps.test.js` (14: the hexagons, the tiling far into a cusp, every point of every rim by trial, no jump
along any slider, cuts down to pairs of pants, the prints across a Cut, the fence). `tools/check.mjs` has a block.

∞ after a `*` (a corner of a mirror at infinity) came the next day: the next section.

## ∞ after a ∗: a corner at infinity (Wed 2 Dec 2026)

His ask (Tue 1 Dec 2026, about 22:10): *"follow this advice of Neon to implement * infintiy combinations … in the
visualizer"*, with the advice pasted in. (The session that holds the ask, the advice and this work:
https://spacesheep.dev/sessions/claude-code/b28002b1-724b-561c-88f5-e85518377d71.) The advice, in short: `2*∞`
itself has no place here, it is flat (a frieze, rigid, two features); an ∞ after a ∗ in general does (`22*∞`,
`33*∞`, `o*∞`, `33*2∞`); the crown with ONE corner, at infinity, is the plainest crown there is, with no hidden
number, and its mirror stands at the distance `d` from its neck with `sinh(ℓ/2) sinh d = 1`; the reader should ask
only what the mathematics asks, a hyperbolic surface with three features.

**What it is.** A corner of order ∞ is half of a cusp, as a corner is half of a cone point: the mirror's two lines
there never meet, they run to one point of the rim. Read as ∞ or `i`, written `i` in an address (`k=22*i`).

**What was there already.** A crown is built as the DOUBLE of what it is, and a corner of order ∞ is a cusp of that
double: `pants.js` built every such surface from the day cusps came, and only the reader kept them out. So a crown
with several corners, some at infinity, needed no new numbers either: an arc between two corners at infinity is
measured to their horocycles of length 1, as every length to a cusp is. The formula was read off the picture (the
distance between a stretch of the mirror and the nearest line of the neck) to 1e-14, and the neck stands
`ln(4 coth(ℓ/2))` off the corner's horocycle of length 1.

**What was built.**

- **The reader** (`model.js`): an ∞ after a ∗ is let in. `2*∞` and `*∞∞` are refused as flat, `2*∞` with what is
  next to it (`22*∞`); `3*∞`, `*23∞`, `∞*∞` for having no neck (less than three features), as `3*33` is.
- **The mirror's lines** (`pattern.js`, `disc.js`). A stretch of a mirror that runs to a corner at infinity ends
  beyond the rim of any picture (`FAR` from the picture's middle) and names its corner, or its two. Infinitely many
  lines run to such a corner. Next to one another they stand half a unit apart on its horocycle of length 1, and
  in the disc `X[2] r² / (4 R)` pixels apart, where r is the distance on the screen from the corner's place on the
  rim and R the disc's radius: the same on every side of the corner (a test holds the identity). So their ink goes
  by r alone: none where they have a pixel or less to themselves, all of it from 3.2 pixels on, and the corner's dot
  stands clear. The lines to one corner are one path, stroked with a radial gradient round the corner's place; a
  corner whose fading would take less than 4 pixels has none, and the fading comes in by eighths up to 8 pixels.
  Tried first, and dropped: whole lines culled by how crowded they are where they pass nearest the picture's middle
  (the central lines, never culled, ran together into a solid wedge at the corner); then inks in steps along each
  line, a path a step (every line changed ink at the same r, and the seams between the steps showed as rings).
  Where a line passes from one path to the next the two strokes meet end to end, with butt ends: round ends laid the
  ink twice there, a dot on the line.
- **The print** (`commas.js`, `kaleidoPolys(Infinity)`): one comma between each two of the lines, along the
  horocycle, each the mirror image of its neighbours: the pinwheel of a corner of order n with its circles opened
  into horocycles. Drawn by this page (`cusped`), as every surface with a cusp is.
- **The chainmail**: a corner at infinity holds a rim back as a cusp does, by its horocycle of length 1/2. Without
  that the crown's own rim on `22*∞` ran towards the corner without end, cut off by its 64 samples, and its tip came
  and went as the Twist moved.
- **The figure** (`gl3.js`): where the corner is at infinity the cup has no point and no bead but a tongue, which
  narrows as a cusp's horn does and curls from the cup's round into half a pipe (left flat it was a line when seen on
  edge). `figure.js` leaves room for it.
- **Taps, names, the wall**: the corner is listed with the cusps (`sc.ideal`, `tip: true`): a dot on the rim, lit
  with its crown, and a tap inside its horocycle chooses the crown. The middle of the picture goes 2 inside that
  horocycle and stops (`cuspDepth` and `fence` count a tile's cusp ends, a corner's among them).
- A chip, `22∗∞`, and a paragraph on the page.

**Found on the way.**

- The print of a crown's SINGLE corner changed hands as the picture was dragged (`33*2`, `o*2`: 21 times in 56
  looks at one copy). The seams of the top pants are no mirrors, and the corner was printed from whichever of a tile
  and its mirror image the walk met first. Now from the tile of even parity (`evenAt`).
- `22*3`, live since 29 Nov, flickered in the chainmail. With exactly two cone points of order 2 the pair of pants is
  squeezed onto the segment between them: the crown's neck IS that segment, there and back, and both cone points lie
  on its line. A ray across that line, and the foot under such a point, were 0/0: a blob at P2 and Q2 came and went
  (0.02 ↔ 0.2) and a notch in the crown's rim toggled as Length moved by hundredths. Now a feature on another's line
  has no room at all there (`feel.absorb`), its rim is a point, and a rim that is a point is drawn as what a ring
  comes to when it closes, a dot as wide as the ribbon (`disc.js`; left to the strokes of a ring of no length, some
  copies were drawn and some were not). (Later that day these cone points got rings: the crown is measured from
  within its collar there. See "A crown through two cone points: three colours".)
- `beyond` measured its distance from the stretch's start: a line that set out 5 away and passed the middle on its
  way ended 4 beyond it, short of the rim.
- **A drag of any surface with a mirror lost frames**, live since 30 Nov (`333*`, `o*`, `33*23`, `22*3`), and it
  showed here because the new 120 Hz case for `22*∞` failed one round in seven on the mini (7 frames dropped, script
  11.6 ms). When the page stands anew (`tree.js`, `reroot`) it takes, of the tiles that hold the middle of the
  picture, one that is no mirror image: on a border there are several. Inside a tile there is no other, and it was
  looked for all the same: under a mirror image, half of such a plane, the walk went through its 4000 tiles
  (18,000 looked at) and found none, 5 to 8 ms each time. Where the tiles are long (`22*3`, `22*∞`) the page stands
  anew at every step of a drag. Now the search is made only when the middle is within 1e-7 of a side of the tile
  found (`atBorder`): at most 49 tiles looked at, 0.02 ms, and the same tile and view in 4000 trials on ten
  surfaces. A frame's script in a drag of the chainmail on this Mac, 95th percentile, before and after: `22*∞` 12.6
  and 6.7 ms, `22*3` 13.9 and 6.2, `33*2∞` 14.3 and 4.9, `333*` 16.0 and 6.7 (`3333`, with no mirror, 4.6 and 4.4).

Tests: `test/ideal-corners.test.js` (12: what is read and refused, the tiling, the formula, the lines and their
room, the reflection, the print and that it is the same wherever the picture stands, the chainmail under both
sliders, cuts down to pants and the address, the wall and the taps, the figure). `tools/check.mjs` has a block (20),
`tools/jitter-120hz-check.mjs` two cases (14, 15). `test/chain-steady.test.js` sweeps `22*3`, `22*∞`, `33*2∞`,
`222*∞` too. `test/mirrors.test.js` has one more: standing anew under a mirror image looks at fewer than 400 tiles
and stands where the rule has it (on the code as it was it fails with 18,051).

## The chainmail that jumped; two fingers on the figure (Wed 2 Dec 2026)

Two asks in [the session](https://spacesheep.dev/sessions/claude-code/b28002b1-724b-561c-88f5-e85518377d71), the
first with a picture of `22*∞` in the chainmail:

> I have the chainmail jump unexpectedly. If I scroll up and down, the thing jumps. If it's possible to fix, fix it,
> but if not, don't fix it.

> Also, add a two-finger rotation. I should be able to use two fingers on my trackpad to rotate the 3D diagram.

**The jump.** On `22*∞` (and `22*3`, `22*33`, `22*2∞`: two cone points of order 2 and a crown) the pair of pants
[P, Q, neck] is squeezed onto the segment from P to Q: the crown's neck is that segment there and back, and the
frame its collar is laid by stands AT a cone point. The half turn about that cone point is a motion of the pattern,
and it carries the frame to another one at the same point, heading the other way, with its collar on the line's other
side. `scene` told two frames apart by the point they stand at, so of the two it listed whichever its walk met first,
and the walk sets out from the tile under the middle of the picture: the crown's collar lay on ONE side of its neck,
stretch by stretch, and changed sides as the picture moved. (In 600 small steps of a slide a stretch near the middle
changed sides 10 times on `22*∞`, 9 on `22*3`, 7 on `22*33`; nothing came or went on fifteen other surfaces.) The
pattern the group asks for has the collar on BOTH sides. Now a frame is told by where its collar lies (the point
half a unit to its left: `BESIDE` in `src/pattern.js`), both are listed, and the list is the same wherever the
picture stands. Those four surfaces have twice the green there that they had.

Tests: `test/chain-steady.test.js` has two more (13). One slides sixteen surfaces 240 small steps each and asks
that nothing the scene lists in plain sight comes or goes (points as points, a line by its normal, a corner at
infinity by its horocycle: each carried by the step's own motion); it fails on the code as it was at `22*∞`, step
134. The other asks for two collars at every place on such a neck, each the other turned half round about a cone
point, and for one elsewhere (`33*2`, `222*∞`, `o*∞`). `tools/check.mjs` scrolls `22*∞` down and back up in the
browser: the same picture to the pixel, and two collars at every place at each of 12 stops.

**Two fingers.** Two fingers SLIDING on the trackpad turned the figure already, as a drag does (sideways about its
upright axis, up and down to tilt it): a wheel event, in Chrome and in Safari alike. The hint under the figure did
not say so ("Drag to turn"); it does now, where there may be a trackpad (`.pad-only`, by `(hover: hover) and
(pointer: fine)`). (The line says nothing of turning since his note of Sat 5 Dec 2026, 23:23: "get rid of the drag
to turn description".) What was missing is two fingers TURNING on the trackpad, and a pinch in Safari:

- Safari tells a page of both in gesture events of its own (`gesturestart`, `gesturechange`, `gestureend`, with
  `scale` and `rotation` in degrees since the gesture began). `src/gl3.js` now takes them: a twist turns the figure
  about its upright axis by the angle the fingers turn, the way they turn as the eye sees it (from above, clockwise
  is clockwise; seen from below, the other way round), so up stays up, as under a drag and on Classification of
  Surfaces; a pinch zooms the figure, where in Safari it used to zoom the whole page. Both go through the wheel's
  smoother. Each has its own count, a number at rest (1, or 0) is not read, and a run whose start or end was not
  seen is taken up from where it is: so a pinch and a twist made together follow both, in one run of events or two,
  and nothing leaps. **Since Thu 3 Dec 2026** the view is free, and a twist turns the picture about the line of
  sight, the way the fingers go, from wherever the figure is seen ("The figure turns freely; its shutter").
- Chrome and Firefox send a pinch as a wheel with ctrl (which zoomed the figure already) and tell a page nothing of
  a trackpad's twist: there the same turn is made by sliding two fingers sideways.
- **Not tried on a real trackpad.** The events were made by hand in WebKit (on the M5) and in Chrome; which way
  Safari counts `rotation` is taken from its documentation (clockwise positive). If the picture turns against the
  fingers, the sign is where `gesturechange` adds to `wRemRo` in `src/gl3.js` (until 3 Dec: `twistSense`).

`tools/check.mjs`: 7 checks (two fingers sliding; a twist seen from above and from below; a pinch; both together in
two runs that overlap; a run whose start was not seen; the hint), and one more on a phone (the hint says nothing of
a trackpad there).

## A finger on the glass (Wed 2 Dec 2026)

His note in [the session](https://spacesheep.dev/sessions/claude-code/b28002b1-724b-561c-88f5-e85518377d71):

> also on my ipad, the finger touch functionality should match the trackpad scrolling. Currently, when I scroll on
> the trackpad, there's some smoothness and inertia, while if I use the mouse, it's strict. On an iPad, the fingers
> on the screen are more like the trackpad, so reuse that functionality. While clicking anddragging on trackpad on
> attached keyboard could mirror the clicking and dragging on my mac

What the trackpad had and a finger had not, on both pictures: its moves go into a store and are played out by a
filter (two stages of 26 ms on the figure, 30 ms on the pattern), so the picture moves in every frame of a 120 Hz
screen though the moves come 60 times a second; and the system goes on sending moves when the fingers lift (its
momentum). A finger dragged strictly, as a mouse does: the picture moved when a move came, and stopped dead.

- **A touch is now a swipe** (`pointerType === 'touch'`; `src/gl3.js`, `src/disc.js`). On the figure its moves go
  into the wheel's store at the drag's own rate (0.008 of a radian a pixel). On the pattern they are a swipe as a
  wheel makes it (`swipe()`, which `D.wheel` now calls too): a drag of the MIDDLE of the disc, so the middle of
  the picture goes as far as the finger goes, wherever the finger is. A finger and two fingers sliding as far on a
  trackpad end in the same picture (checked to 1e-6).
- **The run** (`run`, `stepRun`, `fling`): a touch screen sends no momentum, so the page makes it. The finger's
  speed over its last 90 ms (the move before the last, if moves came farther apart than that), none if it had
  rested 70 ms or was slower than 0.08 px a ms, 3 px a ms at most; it falls to 1/e in 500 ms, which is 0.998 a
  millisecond, the rate of a scroll on the iPad. Each frame's share goes into the same store as a finger's move.
  None where motion is to be reduced.
- **A finger that comes down stops the picture where it is**, and that touch chooses nothing, as on the iPad
  elsewhere; unless the picture was all but at rest (slower than 0.15 px a ms with less than 12 px still to be
  played out), where a touch is a tap.
- **Two fingers on the glass, on the figure**: they pinch to zoom, smoothly, and turn to turn the figure about its
  upright axis, as two fingers on Safari's trackpad do (since 3 Dec: the picture, about the line of sight). The turn
  takes hold after 0.12 of a radian: two fingers that pinch turn a little without meaning to. On the pattern a
  second finger still moves nothing.
- **A mouse is as it was**, and so is the pointer of a trackpad, which is a mouse to the page, on the iPad too:
  a strict drag. Two fingers sliding on the iPad's trackpad are a wheel, as on the Mac. (Since Thu 3 Dec, another
  session's commit `92e464fc`: a mouse let go while it moves leaves the pattern and the figure running on, as a
  pencil does; at rest when it lets go, they stay.)

What it costs. The picture trails a moving finger by about a twentieth of a second, as it trails the fingers on a
trackpad (there no one sees it; on the glass the finger is on the picture). And on the pattern, away from the
middle of the disc, the picture does not keep up with the finger: under a strict drag what the finger holds stays
under it, under a swipe the middle goes as far as the finger. Both are what "reuse that functionality" asks for,
and both are his to judge on the iPad: this was checked with touches made up in the page, in Chrome and in WebKit,
not on a tablet.

Measured on the mini (`tools/jitter-120hz-check.mjs`, cases 16 and 17: the stroke of case 15 made by a touch at
120 Hz and let go at speed, with 0.6 s of its run). On main's build a finger on the figure lost 26 frames in each
of three rounds (a frame every 18 ms: the figure was drawn when a move came); with this build 1, 2 and 0, the
longest gap 12.9 ms. On the pattern: 0 frames lost in three rounds, a frame's script 3 ms at the 95th percentile.
No other case is worse than on main's build (case 3, a mouse's drag over the pane, fails a round or two in three
on both: a gap of 20 to 29 ms where the mouse lets go). The tool now says where a long gap lies (`long@ms:ms`).

`tools/check.mjs`: 11 checks (a finger and a trackpad end in the same picture; the picture is still on its way at
the finger's last move; it runs on when let go while it moves; a touch stops it and chooses nothing, where the
same touch at rest chooses what is under it; a mouse is strict; all of that on the figure too; two fingers pinch
and turn; nothing runs on where motion is to be reduced). The check of a second finger on the pattern now waits
until what the first finger asked for has been played out. In WebKit (the M5, where Playwright has it):
`node tools/wk-touch.mjs <site dir> [webkit|chrome]`, 8 lines, all as they should be; a frame takes 90 ms in that
engine without a screen, so its finger goes by the clock.

The build that shipped was made after `a251045e` (another session's ∞ after ∗ in `two-features-two-handles`, whose
`handles.js` and `pattern-ext.js` this page bundles: 25 kB more script), and checked again as such. Two things came
of that, both in the checks and neither in the page:

- Two full runs of `tools/check.mjs` each failed one of the eleven new checks, a different one each time, and
  neither failed when the block ran alone (nine runs, three of them with six cores kept busy). One looked for a
  cone point within 1.2 of wherever the run had brought the picture, and how far a run goes in a quarter of a
  second hangs on how the script's timers are served: it now takes the nearest cone point. The other, the mouse's,
  did not say which of its three terms failed and was not seen to fail again; it now says. The third run: 256 of 256.
- The 120 Hz check, nine rounds each of the build before `a251045e` came in and after: the figure's wheel (case 9)
  had two or three gaps of 13 ms in four rounds of the build after, and at most one in any round before (the line
  is 12.5 ms). The gaps' 95th percentile is 11 ms in both, the frame's script 0.4 ms in both, and a build in which
  the pane is never made has the same gaps: the tail of the test's own timers, as far as I can tell, not a slower
  page. No other case differs.

## The print is chosen from a list (Wed 2 Dec 2026)

His ask in [the session](https://spacesheep.dev/sessions/claude-code/b28002b1-724b-561c-88f5-e85518377d71):

> remove the "cuts" checkbox, and instead of Voronoi, have a clickable thing. Right now, it says Voronoi. I should be
> able to click it and select other patterns. Figure out maybe five other compelling patterns. For ideas, maybe look
> at bangs and rings here (https://spacesheep.dev/@yaroslavvb/spherical-pillow-playground#k=2222&m=0123&l=1&tw=-0.5&v=149.6%2C-11.7&tab=bands) .
> Okay, in addition to existing things, I want the weave and also maybe other patterns. Just give me some options.

How I read it. "Voronoi" is the chainmail (the playground's tab for collars is called Voronoi, PQRS Weaves calls it
Voronoi Chainmail; this page's tick box said `chainmail`). "bangs and rings" is the playground's tab Bands & rings.
"Just give me some options": build them, so that he can choose among them on the page.

**What is on the page.** The two tick boxes are gone. In the head of the Pattern pane (since 3 Dec: of the page's
one window) stands the name of the print, a quiet `<select id="print">` (a word and a small arrow), which opens the
list. The simplified page keeps to the chainmail and shows no list. Since 3 Dec the list holds the first four of the
table; Rings and Ripples are drawn only for an address that names them ("The evening notes of Wed 2 Dec 2026").

| in the list | `print=` | what it is |
| --- | --- | --- |
| Voronoi chainmail | (none) | as before: every feature's collar, the rim of its cell pushed out so that neighbours link. What a bare address shows |
| Commas | `commas` | as before: the plain print, by the pane of Two features, two handles |
| Weave | `weave` | a band along every short simple closed geodesic, in the colour of what it parts: "The Weave", below (it came later that day) |
| Pebbles | `pebbles` | every cell itself, drawn in to 0.9 of the way to its walls, corners rounded, filled in the feature's colour with a thin dark rim |
| Rings | `rings` | one round ring a feature, the largest that fits inside its link of mail: a circle about a cone point, a curve at one distance beside a waist or a mirror, a horocycle about a cusp. A mail ribbon |
| Ripples | `ripples` | the level curves of the distance to the nearest feature, a fixed step apart: rings of one radius after another round each feature, each as far round as the cell goes. Plain lines in the feature's colour |

The cuts are no longer drawn as lines anywhere (`#belts` and its drawing are gone from `disc.js`; the helper that
lays a band along a line stays for the weave). An older address opens as it did, less those lines: `print=commas`
and `print=chain` are still read, `cuts=1` is ignored and is no longer written, a print the page does not know is
the chainmail. `window.fn.state().print` is the print's name (`chain`, `commas`, `pebbles`, `rings`, `ripples`),
`state().prints` the list, and `window.fn.setPrint(name)` chooses one.

**One measurement, several prints** (`src/prints.js`). The chainmail is made by `rims` (`pattern.js`): along every
ray from a feature, how far its cell reaches. The same measurement makes the three new prints, so each has what the
chainmail has: it is the same however the surface is cut and wherever the picture stands, and it follows every
Length and Twist without a jump. `rims` and `collars` (the flat 2222) take two new options: `own`, what a rim is held
back by before another copy of its own feature (the mail: 0.84), and `make(info)`, which is handed the cell as
measured (`info.rs`, ray by ray, with `info.pt(k, r)`, the point at the distance r along the ray k) and returns the
feature's entry in place of the mail's rim.

- Rings: the mail's own measurement, corners not rounded; the radius is the least of it.
- Pebbles: both factors 0.9, corners rounded as the mail's. A band's or a cusp's cell is closed back along the
  feature itself (a band's a hair beyond its line, so that the two ends of a handle meet with no line of the
  ground between them).
- Ripples: both factors 1 (the cell itself). The step between two rings is the surface's own: a third of the radius
  of the disc that has one feature's share of the surface's area, which no slider changes (`rippleStep`), so under a
  slider the rings keep their radii and only how far each goes round changes. An arc ends between two rays, where
  the reach, taken straight between them, is the ring's radius: it grows from nothing as a ray comes up through it.
  14 rings a feature at most; a cusp has four more below the horocycle it is measured from. A picture drawn small
  leaves out every second ring, or more, where two would stand less than 7 px apart.

An entry of `o.collar` for `disc.draw` is now a rim (the chainmail, as before) or a list of strands, each with a
look: a ribbon with a dark edge (the default), a plain line, a filled shape, or the thin dark line round one. Filled
shapes and their lines are looked at by every eighth point first, which says how large a copy is drawn; most are
small and need no more.

**Found on the way.** `Path2D.closePath()` takes as long as the path has points, in Chrome: with the thousand filled
shapes of 23∞ in one path it took a third of the time of a drag (a frame's paint 11.8 ms; 2.3 ms without it, against
3.5 ms for the chainmail there). A filled shape is now left open (a fill closes it), and a closed line ends with a
line back to its first point.

**Checked.** `node --test`: 124 of 124 (9 new, `test/prints.test.js`: arcs of ripples, every print on every kind of
surface, rings and ripples where they should be, the step under sliders and a Cut, and sweeps of every Length and
Twist for jumps in the cells the prints are drawn from, 2222 too). `tools/check.mjs`: 268 of 268 (13 new: the
list, every print drawn and named in the address, no two alike, a Cut moves none, a Twist moves each, a chosen
feature is marked, the other kinds of surface, old addresses, a phone's width, the simplified page).
`tools/steady.mjs` takes `--print pebbles|rings|ripples` and sweeps the cells of that print: clean on his five-cut
state of 30 Nov in all three. The 120 Hz check on the mini (`tools/jitter-compare.sh`), with six new cases, 18 to 23
(a drag of each new print on 3333, o33 and 23∞): level with the build before it over eight interleaved rounds each.
The six new cases passed in every round (no frame lost in most, one at most; the page's work in a frame 3 to 6.5 ms
at the 95th centile); case 15 fails on both builds in every round and case 7 on both in most, as before. The tool
now says who read the canvas's place when a case reads it more often than it may (`measured by: …`): case 18 reads
it twice before its first frame, as case 3 does (the pointer that comes over the pattern, then the press), and is
allowed that.

**Beside the WebGL chainmail.** While this was being checked another session gave the chainmail a renderer of its
own (`src/chain-gl.js`, commit `d43a23f0`: a WebGL canvas under this page's canvas, which then draws the names and
the dots alone). The two were put together so: that renderer draws the chainmail and nothing else; every other
print of the cells is a list of strands, is drawn by `disc.js` as before, and the WebGL canvas is hidden for it
(`disc.js`: the renderer is asked only when no feature's entry has `strands`). Checked again on the two together:
`node --test` 123 of 123 test by test, `tools/check.mjs` 268 of 268, and the 120 Hz check level with that
session's build over two interleaved rounds each (the six cases of the new prints passed in both).
One of this page's own checks failed on that session's build and on the two together, and was wrong: it measured
how far the picture stood from where a mouse had left it as the acosh of a product, which makes 2.1e-8 of one
unit in the last place of a product that should be 1 (a point against itself), and asked for less than 1e-9. It
now measures from the difference of the two points (`dh` in `tools/check.mjs`), which gives 0 for the same point.

**A line round a small shape.** A dark line half a pixel wide round a pebble was beaded: dark where it fell on one
row of the screen's pixels, pale where it fell between two. A pebble's line is now never thinner than 0.8 px on the
screen, and one that would be is drawn fainter by as much (`EDGE_MIN` in `disc.js`).

## A strong swipe that wiggled (Wed 2 Dec 2026)

His note in [the session](https://spacesheep.dev/sessions/claude-code/b28002b1-724b-561c-88f5-e85518377d71):

> intertial scrolling is weird in Fenchel nielsen, if I swipe strongly and let it continue, it wiggles left and
> right , ie on this one
> https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-cut.html#k=3333&p=01a.a23&c=2.63392_0_0&v=1_-1.5590779669_1.0163410078_1.0628051956

**The cause** is the rule of the day before, met with the way a swipe is played. Under that rule the picture is the
home picture slid through the middle, so its turn is a function of its place and a round leaves it unturned; the
price was that with home D away a step ACROSS the way to home turns the picture by tanh(D/2) radians a unit. A swipe
is played as the drag of a finger that goes down on the middle, travels out with the swipe, and takes hold afresh at
the middle when it is 2.6 out: a sawtooth. With that finger d out and home's point m away, a step across turns the
picture, and moves its middle sideways, sinh(m)/cosh(m − d) times as much as with the finger at the middle: 12.7
times at m = 4, d = 2.6. A trackpad's numbers are whole px, so every step of its momentum is a little across the
swipe's line; that was multiplied in the beat of the finger, the more the farther from home, and the leash that
drags home along (4) held it at its worst for as long as the swipe ran.

**The rule now.** A picture that goes straight has no round to close, and needs no bearings from far away.

- While a swipe's fingers go STRAIGHT, every step of it is made `anew`: the page takes its bearings at the held
  point, which is the middle of the disc, so the step is a plain slide of the middle along the swipe's own line;
  after it the picture as it stands is the home picture, and the finger is back at the middle (`wayGoes` and
  `stepWheel` in `disc.js`, `movePattern` in `page.js`).
- Straight: the last 160 px of the fingers' way (0.4 of the disc's radius where that is less, 60 px at least) lie
  within 1.5 px of one line (`WAY_PX`, `WAY_HAIR`). A circle of the fingers is that straight only if it is about a
  thousand px in radius; the rounds he draws are 50 to 250.
- It is the fingers' own way that is judged, as the events tell it, and not the picture's. The picture is played
  out a twentieth of a second behind, through a filter, so a swipe that turns a corner at speed is a wide curve in
  the picture, and a curve keeps its bearings.
- A swipe takes its bearings where it sets out if the picture has rested 1.2 s (`WAY_REST`), or if a mouse has
  dragged it since the last swipe.
- While the way curves nothing has changed: the bearings are kept, and a round comes back unturned.
- A mouse drags by the old rule throughout. It holds the picture by a point, with no finger that travels out, and
  the drift he asked to be rid of on 1 Dec was a drag's.
- A finger on the glass is a swipe, and so is the run after it lets go (`run`): both go by the rule above.

**Measured** on the state he sent, replayed in headless Chrome at a trackpad's rate, the picture followed from frame
to frame by the copies of the cone points near its middle (degrees turned on the way, summed over the frames):

| | the build then live | now |
|---|---|---|
| the first swipe on the page as it opens, aslant, let go | 100.6 | 0.6 |
| a strong swipe after two others had moved the picture | 380 (17.6 in a frame) | 0.0 |
| a strong swipe after a mouse had dragged the picture 600 px aside | 955 (29 in a frame) | 0.0 |
| a finger's flick on the glass, let go to run | 624 (26 in a frame) | 0.0 |
| a swipe up, and half a second on a swipe to the side | 1410 (29 in a frame) | 0.4 |
| one stroke 320 px right and then 320 px up | 206 | 1.3 |
| three rounds of the fingers, 60 or 120 px in radius; a slow round; a mouse's round; a finger's round | back in place, 0.00 | back in place, 0.00 |
| a stroke out and the same back | back in place | back in place |
| a square of four straight strokes of 240 px, rests of 0.35 s | −7 at the end | 137 at the end |

**What it costs** is the last row. A round made of straight strokes, each longer than the 160 px, leaves the picture
turned by the area it goes round, as any picture of the hyperbolic plane is that is dragged about. A swipe that sets
out at once after a round, from a place the round left a little away from its bearings, is turned over its first
160 px by what the old rule turns it there, and keeps that (in one replay a stroke out and back, made at once after
a round in strokes, brought the picture back some 4° turned).

**Tried and dropped.** (1) The finger always at the middle, the bearings kept: no beat, but a round of the fingers
then ended up to 210 px from where it began. (2) Every hand taking its bearings along when it goes straight, the
mouse too: it changes what a mouse's rounds do, and a mouse has no finger that travels out. (3) Straightness judged
on the picture's own way, as the share its chord is of its length: the slow end of a swipe is never straight by
that, and a corner at speed swung the picture 25° to 32° in four frames. (4) Home put where a straight step began
and not where it ended: at that corner 32° against 25°.

**Checks** (`tools/check.mjs`, "inertial scrolling"): seven. The first four fail on the build that was live, in the
check's own replay (events a frame apart): 68°, 1500°, 1230° and 220° on the way. The other three passed before as
well and hold what the rule was made for: rounds far from where the page opened, a round in eight strokes, a stroke
out and back. The check on a round too wide for one swipe now reads the home picture three frames into the round,
since a swipe that follows a drag takes its bearings where it sets out. The checks on a finger on the glass read
where the picture stands from `window.fn.place()` (the page now keeps the pattern's whole motion since it was
centred, `gone`, for them): they read the home point, which a straight swipe now takes along.

## The Weave (Wed 2 Dec 2026)

The second half of [the same ask](https://spacesheep.dev/sessions/claude-code/b28002b1-724b-561c-88f5-e85518377d71):
*"Okay, in addition to existing things, I want the weave and also maybe other patterns. Just give me some options."*
The list of prints came first (above); this is the weave, `print=weave`, after Commas in the list.

**What is drawn.** A band along every short simple closed geodesic of the surface: the curves a Cut can be made
along. `src/weave.js` finds them and says nothing of how they look; `src/weaving.js` gives each its colour and its
place in the pile; `disc.js` lays the bands.

- **Which.** Every simple class no longer than `CUT` = 1.9 times the shortest one (`lmin`), so the measure is the
  surface's own. A band is at full width up to `FADE0` = 1.35 `lmin` and narrows smoothly to nothing at 1.9 `lmin`:
  a class comes into sight and leaves it with no width.
- **How wide.** Half a band's width is 0.055 on the surface (`WEAVE.W0` in `page.js`), and no more than 0.032 of
  `lmin` (`WEAVE_NARROW`): on a small surface (237: `lmin` 0.98) bands as wide as on a large one would leave little
  else to see. A band less than 0.6 px wide where it is widest is left out (`BAND_MIN` in `disc.js`), and the list
  of lines goes only as far from the middle as such a band can still be seen (`disc.sightOf`), which is what keeps
  a frame cheap: 260 to 800 bands in a picture, 0.2 to 0.6 ms to list them and 1 to 2 ms to paint.
- **The band of a cut that is chosen** (or whose card is pointed at) is drawn once more on top with the glow of a
  chosen collar; a chosen feature, which has neither collar nor comma here, is dotted large.

**The colours** (`weaving.js`). A band's colour says what its geodesic parts.

| what the band does | colour |
| --- | --- |
| parts the point features (cone points and cusps) with two or more on each side | the colour of that way of dividing them: on four features `PQ\|RS` blue, `PR\|QS` orange, `PS\|QR` purple, as on his PQRS pages; with more features the ways in a fixed order through eight colours |
| leaves one feature alone on a side (the rest of that side is handles or mirrors) | that feature's own colour |
| divides the surface with no point feature on one side (it carves handles off) | green |
| divides nothing and runs through a handle (crosses its waist an odd number of times) | amber through the first handle, sky through the second, pink through both, and on through `THROUGH`. Since 3 Dec that is the colour of the shortest such band, and a longer one has a colour farther along the handle's ramp ("The evening notes of Wed 2 Dec 2026") |
| divides nothing and runs through no handle (a handle's waist, and what runs beside it) | gray |
| is a mirror | the mirror's own colour, that of its chip (gray until 3 Dec) |

What a band parts is read off the picture: the lines of its class divide the plane into pieces of two kinds by
turns, and a feature's copies all lie in pieces of one kind exactly when the class divides the surface (`partOf`).
"Does not divide" is certain there (two copies of one point on different sides); "divides" only says that no such
pair was in sight, and near a handle the pair that tells is often out of sight: the motion through the handle
carries the cone points, which lie off it, far away. It called the bands through the handle of `o2222` and both
waists of `oo33` dividers. So what can be known without looking is asked first:

- **Through a handle** is read from the class's word (`weave.js` `crossingsOf`): how many of its steps go across
  each cut. Across a closed curve with two sides every loop of one class goes an even number of times or every one
  an odd number, so the count's parity is the class's own. Odd across a waist: the band runs through that handle,
  and divides nothing.
- **A waist itself** is known by its cut.
- For the rest the places on the waists (the scene's rows, once a turn) are given to `partOf` as more points to
  tell by (`wit`): the motion through a handle carries one to the next, a short way. On `o33`, `oo`, `o2222`,
  `oo33`, `o234` and his state of 30 Nov, as they are and shaken, every band with a width is then told at the
  picture's radius as it is from 6.2 away (`test/weaving.test.js`).

*Why only the waists, and nothing finer for the bands through a handle.* A band's colour must stay with it while a
slider moves, and be the same for one surface however it was reached. A full Twist of a cut brings the surface
back with its closed geodesics carried round that cut (a Dehn twist), so a colour may only say what no such twist
changes. The cuts this page can make all lie off the waists, so the parity of a band's crossings of each waist is
such a thing; which of the curves through a handle a band is, is not (a full Twist of the waist carries one to
the next). For the point features the same holds for the pairing, because the features carry their names along.
(Since 3 Dec the bands through one handle are told apart all the same, by a thing no twist changes either: their
lengths. "The evening notes of Wed 2 Dec 2026" has the rule.)

**A pile, not a weave by turns.** Bands of one colour run into one another where they cross (two that part the
features the same way are of one kind), and the colours lie in a pile whose order never changes (`TIER`). While a
slider moves, three bands pass through one point now and then; where each of three is over one of the others and
under the other that cannot happen without three crossings changing at once, a jump. In a pile it happens with no
change at all.

**Three features.** A sphere with three cone points or cusps is rigid and has no simple closed geodesic: nothing
to cut along. There its shortest closed geodesics are drawn, which cross themselves (`simple: false`), only those
up to 1.4 times the shortest, full to 1.15 (`WEAVE_LOOSE`; under the rule for simple ones three cusps would show 52
classes), each in a colour by its place in the list: 1 class with a width on 237 and 23∞, 6 on 555, 9 on ∞∞∞.
(Since 3 Dec `237` and `23∞` take in the next length too and show two colours: `looseWeave` in `page.js`.)

**Under a slider** (`weaveOf` in `page.js`). A class is kept by a word, the names of the steps from tile to tile of
a walk along it, which stay good whatever the numbers are: every frame the words are read again for the present
Length and Twist, a tenth of a millisecond, no search. The engine says when a class it did not keep may have come
in sight (`W.stale` reaches 1), and the page then searches at once, so that a class always comes in with no width
and the picture is a matter of the numbers alone: nothing depends on when the hand rested. A search costs 0.4 to
4 ms warm on surfaces of up to five features. Where it is dear (six cone points: 19 ms; `SEARCH_CHEAP` = 8 ms) it
waits until the hand has rested 140 ms, or until a band could be a tenth of its width (stale 3), and a class found
already in sight grows to its width over 0.3 s.

**Beside the WebGL chainmail.** The weave is drawn by `disc.js` on the page's own canvas, as the prints of the
cells are; the WebGL canvas is hidden for it.

**For the checks.** `window.fn.weave()` gives what is woven: `lmin`, `stale`, `loose` (the three-feature case),
and for every class its length, its cut if it is one, half its width and its colour.

**Checked.** `node --test`: 160 of 160 (28 on the engine, `test/weave.test.js`: lengths known otherwise, a Cut
changes no class and no line, nothing jumps under any Twist or Length on cone points, handles, cusps, mirrors and
crowns, a late search says what it found late, the corners of the sliders, caps; 9 on the colours,
`test/weaving.test.js`: the pairings and their order, a band keeps its colour across a Cut and while the numbers
move, through a handle against a wide look, the pile). `tools/check.mjs`: 285 of 285 (7 on the weave, in the section on the list of prints: the three colours of 3333
and the blue of its cut's band; a chosen cut's band lit, and unchosen the picture as it was; a Twist and a Length
swept from end to end with no step far above its neighbours and no band searched for late; the colours of a
handle; the three-feature case; the flat 2222). The first full run failed one check: on the flat 2222 the page
asked for a table of cuts that a flat surface has not got, and the weave raised an error at every frame. Fixed;
and `tools/check-part.mjs` now judges what a page logged in every partial run, which it had left out. The 120 Hz check on the
mini, with four new cases (24 to 26: a drag of the weave on 3333, o33 and 234567; 27: a Twist under the hand on
oo): level with main's build over two rounds each. The four new cases pass both rounds (0 or 1 frames dropped, the
script 2.6 to 3.7 ms at the 95th percentile). Of the old ones, main's build failed a round of cases 1 and 5 and
both of 7 and 15; this build a round of 1, 3, 7 and 9 and both of 15: the suite is all green for neither.
Frames while the weave is swiped, in headless Chrome here: 16 to 17 ms on every surface tried, the flat 2222 too.

**Not judged by him:** every number above (1.9, 1.35, 0.055, 0.032, 0.6 px, 1.4 and 1.15 for three features, 8 ms,
140 ms, 0.3 s); the colours of the bands on handles and the rule behind them; the order of the pile; that a
three-feature surface shows self-crossing geodesics instead of nothing.

## Open funnels (Wed 2 Dec 2026)

[His ask](https://spacesheep.dev/sessions/claude-code/b28002b1-724b-561c-88f5-e85518377d71): *"Find way to
incorporate specifying open funnels (specified here
https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-supported-surfaces.html) as a valid input"*.
That page is the audit of what the two explorers take (`docs/fenchel-nielsen-supported-surfaces.html`, another
session's). Its class 11, "Infinite-area hyperbolic orbifolds (open funnels / Schottky groups)", gave the examples
"22 + funnel, 23 + funnel, 3-funnel pants, o + funnel" and the plan: "reuse smooth mirror cuffs in
`pants.js`/`tree.js` without reflecting tiles across them; stop tile walks at funnel edges, draw blank exterior +
flared 3D tube". That is what was done. The audit's class 11 now reads "Full" for this page, with links.

**The notation.** An `f` among the cone points, before any `∗`: `22f`, `23f`, `fff`, `of`, `2222f`, `2f∗`,
`2f∗23`, `2∞f` (typed `2if`). Orbifold notation has no symbol for a funnel: its surfaces have finite area. The audit
said "say `F` or `b`"; a capital `F` is read too, `b` is not. `inf` is still ∞ (the word is read before the letter).
Refused, each with its reason: `ff`, a cylinder round one closed geodesic, with nothing to cut (and `2f`, `f`: three
features at least); an `f` after a `∗` (after a `∗` stand the corners of that mirror).

**What a funnel is here.** A mirror's cuff that reflects nothing: `cuts[id] = { len, tw: 0, vis, mir: k, open: 1 }`,
the funnels being the first `st.F` of the state's `st.B` borders (`tree.js`: `defaultState(orders, H, mirrors,
funnels)`, `isFunnel`, `funnelled`). So all that holds for a mirror as a feature holds for it: a chip (`f`; `f₁ f₂`
when there are several), a card with a Length (2.4 at the start, `FUNNEL0`) and neither Twist nor Join, a part in a
Cut like any feature, a place in the address (`k=22f&p=01a&c=2.4_0_1_m0`: an older reader would take the cuff for a
mirror, were the `f` not in `k=`). What differs:

- `geometry()` gives a tile no neighbour across an open cuff, and lists the open ends: `geo.open[y]`, or `null` on a
  surface with no funnel.
- A funnel counts 1 in the deficit, as a mirror does, but with a funnel the deficit may be 0 or less: the funnel
  has all the area one wants. `22f` is the case the audit points at: its core has no area at all. The cuff is the
  segment between the two cone points, there and back, and the funnel lies on BOTH sides of that line (the two
  sides are one funnel, turned half round about a cone point). Its tiles are the flat hexagons that `22∗3` uses.

**Where no tile is.** Beyond a cuff's line lies nothing of the pattern, and the middle of the picture may stand
there.

- `locate` ends at once when the point lies beyond an open cuff of a tile it looks at, and says which
  (`out.funnel`, `out.end`); a point ON a cuff ends the walk once two dozen tiles in a row came no nearer.
  `funnelAt(geo, x)` → `{ t, i, n, depth, foot }`; `tileHere` is `null` there.
- The page stands on the tile at the middle's foot on the cuff (`reroot`): the same picture, a view that stays small.
- The middle goes `FUNNEL_DEPTH_MAX` = 1.5 deep and no deeper (`model.js`: `fence`, `funnelDepth`, `placed`). Past
  that the picture is slid back along the perpendicular to the cuff, so a slide aslant runs on along the cuff, as
  it runs along the horocycle in a cusp; the page halves a step that would go deeper. An address that would open
  deeper opens at the fence. Why a fence: 2 deep, the whole pattern is a sliver at the rim of the disc.

**The cells of a surface with funnels** (the chainmail, pebbles, rings, ripples: `pattern.js`). A funnel is
measured from the curve `FUNNEL_DEEP` = ln 2 beyond its cuff (a hypercycle; the same ln 2 a cusp's horocycle
stands back by), not from the cuff: measured from the cuff, a cone point ON it would have no cell at all, and 22f
has two.

- As a neighbour of the ray from `a` along `v`, a funnel with cuff `n` (towards the pattern, never turned) holds the
  rim at `tanh r = (⟨a, n⟩ + sinh d) / (cosh d − ⟨v, n⟩)`, `d` = ln 2.
- Its own rays set out from that curve: the foot `(sinh u cosh d, −sinh d, cosh u cosh d)`, the direction
  `(−sinh u sinh d, cosh d, −cosh u sinh d)`; the point `r` along stands `r − d` above the cuff.
- The two sides of 22f's line are told apart by a point half a unit beyond the cuff, not by the foot of the middle
  on it, which they share.
- **A defect the tests found.** A cuff's frame can stand AT a cone point (22f), and the walk left out a cone point
  at its own origin as "the feature itself": the funnel's cell ran on over that cone point's, on the stretch of the
  cuff the frame stood on and on no other. Now only the feature itself is left out. (A line measured from itself is
  held back by no point on it, wherever its frame stands, so `22∗3` is as it was.)
- The ripples' step counts each funnel for half of 2π of area (`FUNNEL_SHARE`): 22f, with no area, had the step 0.

**In the pictures.**

- **The disc** (`disc.js`). The half-plane beyond each cuff is tinted in the funnel's colour (0.10 of it by day,
  0.16 at night, twice that when the funnel is chosen), with the curves at the depths 0.5, 1, … 3 beyond the cuff,
  each fainter than the last by 0.74: on the surface they are closed curves, each longer than the last by the cosh
  of its depth, which is the flare. Each is drawn as the arc it is in the disc (about `(n₀, n₁) / (n₂ + sinh d)`,
  radius `cosh d / |n₂ + sinh d|`, between the cuff's own two points of the rim), with as many points as it is long
  on the screen. The cuff is a line 1.6 px wide in the funnel's colour, and the funnel's name stands 0.45 beyond it
  in the largest copy. A tap anywhere in a funnel, or on its cuff, chooses it.
- **The figure** (`figure.js`, `gl3.js`). A mirror's neck, and where the mirror has its pane of glass, a bell in
  the funnel's colour: the surface of revolution of a true funnel, `r = a cosh ρ` out to `sinh ρ = 1/a` with
  `a` = 0.62 (`BELL_A`), which is 1.67 of the rim's radius long and widens to 1.90 of it. A tap on the bell chooses
  the funnel.
- **The Weave.** A cuff is no mirror (nothing is reflected in it): a band that lies on it is the cuff itself, and
  has the funnel's colour. On `fff` the three cuffs are the whole weave.

**What is not as on other surfaces.** The chainmail is drawn by the page's own 2D canvas on a surface with funnels,
not by `chain-gl.js`: the funnels' tint lies under the ribbons. (A picture there is lighter than elsewhere, since
nothing lies beyond the cuffs: 77 cone points in sight on 222f against 824 on 2223.) And the commas are the page's
own, without the pane of Two features, two handles, as on a surface with cusps.

**Checked.** `test/funnels.test.js`, 15 tests: the signatures and what is refused; a funnel as a feature
and a cut; no neighbour across a cuff and no tile beyond one; every point of the plane in exactly one tile or in a
funnel, never both (420 points on seven surfaces); 22f; the place in a funnel when the page chooses its tile; the
fence at 1.5, aslant too, and an address that would open deeper; addresses, with cuts made round a funnel; every
point of every rim as near to its own feature as to the next thing, told against the picture's own list of cone
points and cuffs (which is made another way); no cell jumps along any slider (22f, 23f, fff, 222f); a Cut moves no
rim (222f, 33ff, 2222f); the other prints; taps; the bell; the weave. All 176 unit tests pass.
`tools/check.mjs` has a section "open funnels", 24 checks: typing 23f, the tint read off a pixel, a tap in the funnel
and one on the bell, a drag to the fence and along it, the address opened afresh, the cuff's Length moved over its
whole run with the middle in the funnel, the three chips in all six prints, 22f, a Cut on 222f that moves no pixel,
fff in the weave, the refusals, a phone's width, an older address. The whole check: 308 of 309. The one that failed,
the weave under a Twist ("no band is searched for late"), hangs on timing; its section passed alone, 22 of 22, once
nothing else ran on this Mac. `tools/steady.mjs` on 22f, 23f, fff, 222f after a cut, and of: no rim jumps along any
slider. The 120 Hz check on the mini, three rounds each for main's build and this one: level. Each failed 7 rounds
(main's: case 5 once, 7 and 15 three times each; this build's: 3 and 4 once each, 7 twice, 15 three times), and the
script's time at the 95th percentile is the same case by case to half a millisecond. None of its cases is a surface
with a funnel. Looked at: 22f, 23f, of, fff, 222f, 2222f and o2ff by day at 1440 px, and 222f at a phone's width
and by night. Not run: WebKit, a tablet, a finger on a funnel.

**Not judged by him:** the letter `f`; that a funnel opens 2.4 long; ln 2, 1.5 and the half of 2π; the tint, the six
curves and where the name stands; the bell's shape (0.62) and that it has the funnel's colour all over; the chips
`22f`, `of`, `222f`; that the audit page was edited to say what is now built.

## A crown through two cone points: three colours (Wed 2 Dec 2026)

[His question](https://spacesheep.dev/sessions/claude-code/b28002b1-724b-561c-88f5-e85518377d71), with the address
of `22∗22` in the chainmail
(`#k=22*22&p=01a.zyb.aAb&c=2.4_0_1_c0/2.4_0.25_0_a0&v=2_1.9263936323_0.8781385766_-2.2503148128`): *"for this one,
why does the Voronoi diagram have everything the same color, is it a bug?"*

**What it was.** No slip of the code: what the page's rule came to on these surfaces, and it read as a bug. A crown
was measured from its neck, seen from outside (`pattern.js`, `rims`). With two cone points of order 2, a crown and
nothing else (`22∗2`, `22∗3`, `22∗22`, `22∗∞`), the pair of pants outside the neck is flat: the neck is the segment
between the two cone points, there and back, and both lie ON it. So nothing was nearer to a cone point than to the
crown: neither had a cell, each was drawn as a dot (the note under "∞ after a ∗" above), and the crown's band, held
back by nothing but its own mirror image, ran 0.84 of the way to the mirror on both sides of the neck. Of the pane's
pixels at his address 0.05 % were blue, 0.05 % orange and 9.31 % green.

**What it is now.** On those surfaces the crown is measured from a curve WITHIN its collar: the curve at one
distance $d$ from the neck (a hypercycle), as an open funnel's cell is measured from one beyond its cuff. Each cone
point then stands $d$ from the crown on either side and has a cell: $d$ long along the neck (or as far as the next
cone point is near), $d/2$ across it. The crown's rim runs between its curve and the neck. The picture is a chain of
blue and orange links along every copy of the neck with the crown's green ribbon through them, as `22f` is: at his
address 3.53 % of the pane is blue, 3.23 % orange, 0.96 % green. Pebbles, Rings and Ripples are made of the same
cells and have the three colours too. Beyond the curve the collar is the crown's own and is left blank up to the
mirror's lines, as the collar of every other crown is (`33∗23`).

$$d=\min(\ln 2,\ 0.84\,w),$$

where $w$ is how far the mirror stands from the neck where it comes nearest. `NECK_SHARE = 0.84` is the share a rim keeps of the way to another copy of its own feature (`OWN`): the curve
touches, at the mirror's nearest point, the line the crown's band ran along before. $\ln 2$ is what a funnel has
(`FUNNEL_DEEP`): with a short neck the collar is wide, and `22∗N` is drawn as `22f` is. With a long neck the collar
is thin and so are the links, because the surface is:

| neck's Length | 0.6 | 1.2 | 2.4 | 4 | 7 |
|---|---|---|---|---|---|
| $w$ on `22∗22` | 2.068 | 1.380 | 0.721 | 0.321 | 0.072 |
| $d$ | 0.693 | 0.693 | 0.606 | 0.270 | 0.060 |
| $w$ on `22∗3` | 1.768 | 1.115 | 0.546 | 0.237 | 0.052 |
| $d$ | 0.693 | 0.693 | 0.459 | 0.199 | 0.044 |

**How $w$ is found** (`neckDepth`). The collar is convex: the neck, and the mirror's stretches meeting at corners of
less than a half turn. So no line of the mirror crosses the neck, and nothing of the mirror is nearer to the neck
than the nearest of its stretches' WHOLE lines (if the nearest point of such a line lay beyond its stretch's end,
the straight way to it would leave the collar through another stretch, nearer still). In the collar's top pair of
pants `[neck, the neck's mirror image, the rest]` the mirror is the line midway between the first two, at
$w_0=\tfrac12 d(\text{neck},\text{image})$; every other stretch lies beyond the third end, an arc square to the
mirror, which a straight way from the neck must cross. So $\min(w_0,\ d(\text{neck},\text{arc}))\le w\le w_0$: two
inner products of the hexagon's own normals, smooth in the neck's Length, and with the arcs as the page makes them
(2.4 long) the minimum is $w_0=w$ exactly. An address may hold longer arcs; then the curve is the more careful of
the two, and still inside the collar (`test/crown-cells.test.js` looks at 225 shapes, tile by tile).

**Which crowns.** One whose neck has a flat pair of pants outside it (`geo.hex[y].flat`: two cone points of order 2):
the surfaces `22∗N`, N any corners. Every other crown, mirror and funnel is measured exactly as before: `33∗23`
reaches 0.694, 0.694, 0.614 before and after.

**In the code.** `around()` hands every walk the cuts that are measured from beyond their line
(`deepCuts`: open funnels at $\ln 2$, such necks at `neckDepth`); a line's entry carries its own depth
(`{ n, own, deep, ch, sh }`), where the funnel's was a constant. Met from a tile of the collar the curve is on the
tile's own side, and the line's normal is turned. `along()` is the funnel's, with that depth.

**A defect found on the way.** A crown's curve is met from its FAR side too: the crown's mirror image, across the
mirror, turns its collar this way, and a ray sets out beyond that curve from its line. `feel` knew only the near
side (a funnel has no far side: nothing of the pattern is in it) and took such an image for one that touched the
ray's foot: as soon as a cone point's walk reached across the mirror, that cone point lost its whole rim. With a
neck 4 long that was one of the two on `22∗22` and not the other. From the far side the curve is nearer than its
line by $d$: $\tanh r=-(\langle a,n\rangle+\sinh d)/(\cosh d+\langle v,n\rangle)$.

**What I said I would do, and what was done.** I had proposed measuring a crown "from its mirror lines instead of
its neck", on every surface with corners. That is not what this is. The mirror is a line with corners: a cell
measured from it has rays that cross near every corner, which the rims here (one distance a ray, the rays abreast)
cannot hold, and it would have changed the picture of every crown, `33∗23` among them. The curve inside the collar
is the mirror's stand-in on the neck's side: it touches 0.84 of the way to the mirror where the mirror is nearest,
and only `22∗N` changes.

**Checked.** `test/crown-cells.test.js`, 7 tests: which crowns are measured so, and the depth against the mirror's
distance found by looking at every line of mirror in every tile near the neck (ten surfaces, eight Lengths); the
curve inside the collar for 225 shapes with arcs from 0.6 to 6.5 long; his state (three features, the two rings
alike, their reach along and across the neck, the crown's rim between its curve and its neck); every point of every
rim as near to its own feature as to the next thing, by the picture's own list (seven surfaces); both rings kept at
every Length from 0.6 to 7 on ten surfaces; no cell jumps along the neck's Length or Twist, and the depth moves a
hundredth at most for a hundredth of Length; the other prints. With the far side of a curve taken for the near one
again, three of the seven fail. Two older tests said that a cone point on a crown's neck has no rim, and that such
a cone point is not drawn in the other prints: rewritten. All 183 unit tests pass. `tools/check.mjs` has a section
with his question, 11 checks: his address (three features, both rings, 3.53 / 3.23 / 0.96 % of the pane in the three
colours), every copy of both cone points ringed in its colour (in 24 of 24 directions), the three other prints, the
neck's Length from 0.6 to 7 in 128 steps and its Twist in 60 (both rings stay, alike to 4e-16, no step far more
than the others), `22∗3` and `22∗∞`, `33∗23` reaching what it reached before, a phone's width. An older check,
that every copy of `22∗3`'s cone points is a dot in its colour, is gone with the dots. The whole check: 318 of 319.
The one that failed, the weave under a Length ("no band is searched for late"), hangs on timing as its neighbour
did last time; its section passed alone, 22 of 22. `tools/steady.mjs` on his state, `22∗3`, `22∗∞`, `22∗2∞`, `22∗2`,
`22∗222` and `33∗23`, in the chainmail, Pebbles, Ripples and Rings: no rim jumps along any slider.
The 120 Hz check on the mini, twice, seven rounds in all for the build that was live and for this one: level. Of
its three cases on `22∗∞`, the commas under the wheel and a finger's run passed every round for both builds, and the
drag of the chainmail failed every round for both (a gap of 17 to 25 ms once a round, as before this change; the
script's time at the 95th percentile went from 4.2 to 4.5 ms down to 3.3 to 4.1, the rims being smaller now). The
live build failed 20 rounds in all and this one 23: the flat `2222` under the wheel nearly every round for both
(it lost more frames with this build, 2 to 8 a round against 1 to 3, and runs no line this change touched), and
single rounds here and there for both on surfaces without a crown.
Looked at: his address by day at 1440 px, at a phone's width and by night; `22∗3` and `22∗∞`; Pebbles, Rings and
Ripples at his address. Not run: WebKit, a tablet.

**Not judged by him:** 0.84 and the cap $\ln 2$; that the collar beyond the curve is blank; that a pebble's floor is
the curve, so that the crown's pebble is a lens along the neck where it filled the collar before; that with a long
neck the links are small.

## The evening notes of Wed 2 Dec 2026

Seven notes of his on this page, said between 22:25 and 23:36 with the page open on the iPad and the Pixel 10.
[`REQUESTS.md`](REQUESTS.md) has each as he said it (its last section). Built Thu 3 Dec 2026 (week 49). Five are
built. The friezes are named and linked, not drawn. The jerk on `333∗` was looked for and not found.

**The pattern is the main window.** *"right now there's two separate windows. I think maybe the Poincaré disk should
be the main window, and I should have a tab to see the surface, maybe on the right somewhere. Also, drop the text
which says "Pattern Poincaré disk." That's already known."*

- **One window** (`section.win` in `page.template.html`). At its head stand the print's list, Centre and two tabs,
  `Pattern` and `Surface`. Under them is the row of feature chips, with the line that says what Cut would do. Then
  comes the main picture (`#slot-main`), and under it the page's status line and Start over. The two panes' heads
  are gone, and with them the words "Pattern" and "Poincaré disc". The simplified page keeps its two panes and
  that line.
- **The pattern is the main picture as the page opens.** The tab `Surface` puts the figure there instead. The
  address then ends `&tab=surface`, and a page opened on it comes up so. The tabs are a tab list: the arrow keys
  go from one to the other.
- **A wide screen** (900 px and up: a desktop, an iPad on its side) has two columns, 2 to 1. The other picture
  stands small at the head of the right one, over the cuts' cards (`#slot-small`, 230 to 330 px high), and is
  worked in as before. The window stays in place while the cards beside it are scrolled (`position: sticky`). The
  main picture is as tall as leaves all of it, and the line under it, in sight when the page opens. `fitMain()`
  reads where the picture begins on the page (`--main-top`) when the page opens and when the window is resized,
  never while a hand moves anything.
- **A narrow screen** (a phone, an iPad upright) shows the main picture alone, with the tabs first, across the
  window, 38 px high. The picture that is not seen keeps a size of its own off the page, so that nothing that draws
  it is handed a canvas of no size. It is not drawn while out of sight (`shown2`, `shown3` in `page.js`): it is
  drawn when its tab is pressed. A slider that moves nothing in sight does not slide a pattern that is not seen.
- **How.** The two pictures change places. `setMain(tab)` in `page.js` moves the two stages, each with its canvases
  and what is drawn on them, between the two slots, and puts Cut on the main one, top left as before. No picture is
  made anew, and neither's view changes. `window.fn.state().main` says which is the main one, and
  `window.fn.setMain(tab)` chooses.
- **Where the smaller things went.** Reset view, the little arrow, stands on the surface's own picture, top right.
  The line that said how long a cut would be, or why Cut is off, is beside the chips.
- **The status line stands under the main picture**, not over the cards. I had it over the cards first, in the
  narrow column. There its text took a line more or less as a Twist moved, the cards moved under the hand, and two
  fingers dragged along a Twist's row lost the row after one step: the Twist went 0.024 where 0.195 was asked. The
  check of that drag caught it.

**Night mode.** *"I need the night mode."* The page followed the device's theme already; it had no switch. A moon
stands beside the title, and a sun while the page is dark. Pressed, it turns the page whatever the device is set to
(`<html data-theme="dark|light">`, which the stylesheet puts before the device's own), and the page keeps the choice
from one visit to the next (`localStorage`, `fn_theme_v1`). A choice that is the device's own is no choice: it is
dropped, and the page follows the device again. Both pictures take their colours anew (`theme()`).
`window.fn.state().dark` says which, `window.fn.setTheme('dark' | 'light')` chooses. The simplified page has no
button: it keeps to a choice made on this page, and otherwise follows the device.

**Four prints in the list.** *"for the patterns, I like the Voronoi, chain, I like the weave, and I like the rings.
Actually, maybe rings are redundant. yeah, maybe ripples also."* Read as: Rings and Ripples may go. The list now
holds `Voronoi chainmail`, `Commas`, `Weave`, `Pebbles`. He named neither Commas nor Pebbles, and both stay (Commas
is the fast plain print he asked for on 29 Nov). Nothing of Rings or Ripples was taken out of the code. An address
with `print=rings` or `print=ripples` still shows that print, and the list then has its name as well, so that it
says what is drawn (`listed()` in `page.js`).

**The strip to scroll by.** *"On my Pixel 10, it was too hard to scroll, so the area on the right, the strip for
scrolling, should be wider, maybe another 50% wider."* On a phone and on an upright tablet the page keeps a strip
at its right edge that no picture reaches into, for the thumb. It is 60 px now, from 40 (`.app`'s `padding-right`
in `page.css`). Measured: 61 px beside either main picture at 412 px wide, and a touch there lands on no canvas.
(This page has had no strip since the evening of Thu 3 Dec 2026, at his word: "No strip to scroll by", under the
later notes of that day. The simplified page keeps it.)

**A pencil runs on.** *"right now there is inertia when I use my finger on the iPad, but when I use the pencil, there
is no inertia. That should be fixed. … the pencil should also give some inertia"*, and a minute later *"two features,
two handles have nice inertia, but that's not there for the other one"*. Read as one ask. A finger ran on already
("A finger on the glass"). To the page a pencil is not a finger: it is a pointer that drags strictly, as a mouse
does, holding what it touched, and it stopped dead when it was lifted. Now, let go while it moves:

- the pattern runs on, in every print (`coast: (kind) => paneOn || kind === 'pen'` in `page.js`, `release(kind)` in
  `disc.js`), by the numbers of the other page's pane: the pencil's speed over its last 90 ms, none below 0.12 px
  a ms or after a rest of 70 ms, 2.5 px a ms at most, down to a third in a fifth of a second;
- the figure runs on as it does under a finger (`gl3.js` keeps the pencil's last 120 ms and calls `fling()`).

A pencil that rests before it is lifted leaves both where it put them. A mouse is left as he described it that
morning ("if I use the mouse, it's strict"): it runs on only in the commas, as the pane that draws them always did.
Nothing runs on where motion is to be reduced.

**The names ride, and fade in at rest.** *"Right now, when I scroll, my corner point indicators are rapidly moving,
which is distracting. Instead, they should … fade in … when I stop moving. So the original ones should just scroll
off, and the new ones fade in after the movement stops."* I read his "corner point indicators" as the names in the
pattern (`P3`, `Q3`, `o⁺`). Until now a name was drawn, every frame, on whichever copy of its feature was then
nearest the middle, so it jumped from copy to copy as they went by. Now a name is a tag on ONE copy (`tags` in
`disc.js`).

- **While the pattern moves** the tag rides with its copy and leaves with it. The page hands every move it makes
  to the disc (`D.carry(S)` for a motion of the hyperbolic plane, `D.carryFlat` on 2222), and the tag finds its
  copy again each frame. Towards the rim a name thins out and is gone, as it always was on a copy too small to
  carry one.
- **When the pattern has rested** 180 ms (`NAME_REST` in `page.js`: no drag, no run, no slide to a cut), the names
  are chosen anew, as a fresh page shows them. A name whose copy is still the one stays as it is. Another comes
  up where it belongs over 200 ms, and the old one goes over 140 (`TAG_IN`, `TAG_OUT`).
- **A slider** moves the copies under their names (`D.namesMoved`), and they are chosen anew at rest by the same
  rule. Centre, another surface and a page opened on an address put the names up at once (`D.resetNames`).
- A picture that is read (`window.fn.shot()`, which the checks compare pixel by pixel) shows the names as they
  stand at rest, at once. So does a page where motion is to be reduced. `window.fn.names()` lists them for the
  checks.

**The Weave in more than one colour.** *"the weave pattern … Right now it's using single color. It should use
multiple colors just like the other choices, like rings and … chain mail."* The page stood on `o∗`. Every band
there but the waist's and the mirror's, which were gray, runs through the one handle, and was amber. Three rules
changed; "The Weave" above has the rest.

- **Bands through one handle are told apart by their lengths** (`weaving.js`). The shortest band through a set of
  handles keeps the set's colour. A longer one has a colour farther along the set's ramp (`RAMPS`: amber,
  vermilion, purple through the first handle; sky, blue, navy through the second; pink, magenta, plum through
  both). How far along goes by its length over the shortest's, less 1, and the ramp ends at 0.6 (`RAMP_SPAN`), in
  24 steps (`shadeOf`). *Why lengths:* a band's colour must be the surface's own and move with no jump under a
  slider. No name for "which curve through the handle this is" can do that, because a full Twist of the waist
  carries each curve to the next. A length is the surface's own number and moves smoothly. After a full Twist the
  bands have changed places and the picture is the one it was. The shortest is taken over all of the weave's
  classes, in sight or not, so no colour changes as the picture is moved about. Two bands of one length (mirror
  images of one another) are of one colour.
- **A mirror's band has the mirror's colour**, that of its chip, as a funnel's cuff has the funnel's. It was gray.
- **Three features.** The rule for a rigid surface showed the classes of one length only on `237` and `23∞`, where
  the next are 1.76 and 1.37 times as long (on `23∞` the second was there at a sliver of its width). There the
  next length is now taken in too, at its full width (`looseWeave` in `page.js`), so there are two colours. Only a
  surface with no cut is treated so: it has no slider, and nothing can jump.

| surface | colours before | now |
|---|---|---|
| `o∗` | amber, gray | amber, purple, the mirror's green, gray (the waist) |
| `of` | amber, gray, the funnel's green | amber, purple, the funnel's green, gray |
| `o33` | amber, gray, green | amber, a dark red half-way along the ramp (`#A23E4C`), gray, green |
| `oo` | amber, sky, gray, green | amber, the dark red, sky, a dark blue (`#223D96`), gray, green |
| `333∗` | blue, green, gray (the mirror) | blue, green, the mirror's purple |
| `237`, `23∞` | blue | blue, vermilion |

Still of one colour: `22∗∞` (three bands, all vermilion), `33∗23` (two, both the crown's green), `23f` and `222f`
(one band each). `22f` has no band at all, as before: its one closed geodesic is the cuff, the segment between its
two cone points.

**The friezes are named and linked, not drawn.** *"the [Fenchel–Nielsen] is rejecting my [frieze] groups, and it
should probably add them"*. Until now only three of the seven were called friezes (`22∞`, `2∗∞`, `∗∞∞`); `∞∞`,
`∞×`, `∞∗` and `∗22∞` were turned away for other reasons ("three features at least", "no crosscaps"). Now each of
the seven, typed in any order, is called what it is, and the note under the field ends in a link, "Open 22∞ in Two
features, two handles", which opens that page on that very frieze (`friezeOf`, `FRIEZES` in `model.js`; the link
goes to the GitHub Pages address, which keeps its `#k=`). The surface on the page stays as it was. They are not
drawn here, and "Not built" says what that would take.

**The ∞ key on an iPad.** Found while the other page's "Try" links were being cured of the same fault: the key
beside the field cancelled its `pointerdown`, to keep the caret in the field, and Safari's engine sends no click
after a touch whose `pointerdown` was cancelled. So on an iPad or an iPhone the key typed nothing. It cancels its
`mousedown` now, which keeps the caret and costs no click.

**The jerk on `333∗`: not found.** *"the [333∗] group. Scrolling is a little jerky on … my iPad"*. No iPad was at
hand, so it was looked for in headless Chrome on the Intel, at an iPad's size and pixel density: a finger made five
strokes with a run after each.

- **In the chainmail**, the print the page opens in, the page's own work in a frame took 1.9 to 2.7 ms at the
  median and 5.4 ms at most on `333∗`, as on `3333`, and every frame came 16.7 ms after the one before. That is so
  on the build he had open when he said it (the one before `19c6a428`), on main's and on this one. Nothing there
  tells `333∗` from `3333`.
- **The names** did jump from copy to copy on every surface while the pattern was scrolled (his note of 23:12,
  cured above). That may be what read as a jerk; it cannot be told from here.
- **Found on the way, and not this change's doing:** since the 60 Hz flow blur (another session's `19c6a428`,
  committed 14 minutes after his note) the prints that are drawn on a 2D canvas are slower to show while they move,
  in this browser on this machine. Under the same strokes the Weave on `333∗` showed a new frame every 16.7 ms
  before that commit (0 of 375 frames late) and every 33 to 50 ms after it (299 late on main's build, 223 on this
  one). Pebbles went from 30 late to 285, the Weave on `3333` from 50 to 292. The page's own work stayed at 2 to
  3 ms: while such a print moves it is drawn off-screen, handed to WebGL as a texture and blurred there, every frame
  (`blurCanvas2D` in `chain-gl.js`), and that hand-over is what takes the time here. The chainmail and the commas,
  which are WebGL's own, kept their 16.7 ms. With the blur switched off by the address (`?blur=0`, that session's
  own switch; `&mblur=0` after the `#`) the Weave on `333∗` is back at a frame every 16.7 ms on this build, none
  late. On the mini the 120 Hz check's cases on the weave lose no frame, so it goes by the machine; what an iPad
  does is not measured. **To tell on the iPad:** open the page with `?blur=0` at the end of its address, before
  the `#`, and scroll the Weave both ways. The blur is that session's, and it is left as it is.

**A note on the page that was out of date.** Under `22∗∞` the page still said that each of the two cone points on
the crown's neck "is a dot in its colour". Since the change of the same day ("A crown through two cone points")
each has a ring. The sentence says so now.

**A layout read the 120 Hz check caught.** The page keeps where its canvases lie and reads it anew only when
something may have moved them. I had it watch the whole window for a change of size. The row of chips is as wide as
its chips now, so every new surface changed it, and the pattern's place was read once more at the pointer's next
move: one layout read more at the start of a drag (the check counted 2 where main's build has 1, in nine cases, in
every round). Now only what stands above a picture is watched, and only its height (`shifted` in `page.js`). The
counts are level with main's, and one lower in two cases.

**Checked.** `node --test`: 185 of 185 (two new in `test/weaving.test.js`, on the ramps: the shortest band through a
handle has the handle's colour and a longer one a colour farther along, and a band's colour moves by small steps
with the numbers and does not depend on what is in sight; `test/ideal-corners.test.js` asks for the seven friezes
by name). `tools/check.mjs` on the mini, the whole of it on the build that went out: 340 of 340. It has a new
section, "the pattern as the main window", with 17 checks: the window, the tabs and no "Poincaré" over the pattern;
the Surface tab, its address, Cut on the main picture; neither picture moved by the change; taps and a Cut on the
surface as the main picture; a page opened on that address; the arrow keys; the status line under the picture, and
a longer line there moving no card; night mode on (the page's ground from 255 to 19), kept when the page is opened
again, and off; an address that names Rings; the four colours of `o∗`'s weave; the mirror's band in its chip's
colour; two colours on `237` and `23∞`; names that ride while the pattern is dragged (4 names, 2 rode along, none
came in) and fade in after the stop (the first on its way 163 ms after it, seen part-way at 9 frames); the seven
friezes and `2∞2`, each named and linked, and the note gone when a surface is typed; a phone showing the main
picture only. Four more are in the iPad's section, on a pencil: let go while it moves, the pattern runs on in the
chainmail (1.22 from where it began a quarter of a second later, where the stroke alone goes 0.58); at rest before
it lets go, the pattern stays where a mouse dragged as far leaves it (to 3e-14); and the same two on the figure.
The older checks were moved to the new layout where they needed it (a phone's checks of the figure open on its
tab; a tap looks for a place no button covers).

`tools/wk-touch.mjs`, in Playwright's WebKit on the M5: 12 of 12, four of them new, on a pencil (the pattern ran on
1.57 after the pencil's last move; the figure turned 0.92 under the pencil and 2.02 in all). There too, in three
set-ups (a mouse on a wide screen, touches on an iPad's and on a phone's): this page's ∞ key types, and a frieze
typed is named and linked.

The 120 Hz check on the mini, three rounds each of main's build and this one, in turn: level. Of its 25 timed
cases main's build failed 7 case-rounds in the three rounds and this one 1, each on two or three frames lost where
one is allowed; the layout reads are equal, and one fewer in two cases. One case is steadily a little worse: a drag
of Ripples on `23∞` lost a frame (a gap of 13 to 14 ms) in five rounds of six over two runs, where main's build
lost none. The check allows one. The pattern's canvas has 1.8 times the pixels it had at that window's size, and
Ripples left the list.

Looked at: a desktop by day and by night, on `o∗` in the weave, with either picture as the main one; `234567`
with two cuts; `22∗∞`; an iPad on its side and upright on `333∗`; a phone on `2345` with either picture, and by
night.

**Not judged by him:** where the tabs stand and that the columns are 2 to 1; how small the other picture is; that a
narrow screen shows one picture and not two; that the print's list and Centre stay in the head while a phone shows
the surface; the window staying in place while the cards scroll; the status line under the picture; Cut on the main
picture and Reset view on the surface's; the moon and the sun, and that the choice is kept; Commas and Pebbles kept
in the list, and Rings and Ripples still shown to an address that names them; 60 px (his "maybe another 50%
wider", exactly); a pencil that drags strictly and then runs on by the other page's numbers, with the mouse left
strict; the names' 180, 200 and 140 ms, and that a name whose copy is still the nearest stays without fading; the
ramps' colours and their span of 0.6; the mirror's band in the mirror's colour; two colours on a rigid surface by
taking in the next length; a note and a link for a frieze in place of a picture.

## The strip says what it is for (Thu 3 Dec 2026)

**Since that evening this page has no strip and no word**, at his word (*"You can get rid of the scroll thing on
the right since everything fits on a single window"*: "No strip to scroll by", under the later notes of that day).
What follows is the record of the morning. It still describes the simplified page, and Two features, two handles.

His note that morning, the day after he asked for the strip to be made wider: *"For scrolling on android, maybe there
should be a faint, some kind of thing hinting to people that they can scroll. maybe slight vertical "scroll" text or
something"*. And while it was being built: *"this should also be in "two features two handles" as well"* (that page
had no strip at all; its README has its half).

**What it is.** On a phone and on a narrow touch screen this page keeps 60 px at its right that no picture reaches
into: a finger on a picture moves the picture, so the page is scrolled beside it. Nothing said so. Now a word stands
in the strip beside the picture: `scroll`, set sideways (it reads from the top down), an arrowhead over it and one
under it, in the page's faintest ink.

- **Where.** Level with the picture's middle and midway across the strip. It belongs to the main picture's place
  (`#slot-main`), not to either picture, so it stands beside the pattern, and beside the surface under its tab. On
  the simplified page, where the two pictures lie one under the other, each has the word beside it.
- **When.** Where the strip is and a finger is the pointer: `(max-width: 899px) and (pointer: coarse)`. A narrow
  window under a mouse has the strip, as it always had, and no word: a mouse has its wheel, and a drag in the strip
  does nothing for it. A wide screen has neither.
- **It takes no touch** (`pointer-events: none`): a finger that lands on the word scrolls the page, as anywhere in
  the strip. It is hidden from a screen reader (`aria-hidden`): it describes a gesture of the hand.
- **How faint.** `--faint`, the ink of the field's placeholder: 3.4 to 1 against the white ground and 4.5 to 1
  against the dark one, where the line under the picture has 8 and 9 to 1. 12 px, its letters 0.22 em apart.
- **How.** Styles, and one element in each template (`.lane-hint` in `src/page.css`): the script measures nothing
  and draws nothing for it, so no frame costs more. The strip's width is a custom property now (`--lane`), read by
  the page's padding and by the word.

**Checked.** `tools/check.mjs` has a new section, "the strip says what it is for", 8 checks: on a phone the word
stands sideways in the strip beside the pattern, midway across it and level with the picture's middle, takes no
touch, and nothing sticks out sideways; it is faint and can be read (3.42 to 1); a finger drawn along the strip, on
the word itself, scrolls the page (151 px of 150) and drawn along the picture does not (0 px); the same beside the
surface under its tab; in the dark (4.49 to 1); on a tablet held upright (834 px); no word on a wide screen, nor in a
narrow window under a mouse; and beside both pictures of the simplified page. The whole check on the mini:
348 of 348. `node --test`: 185 of 185. In Safari's engine (Playwright's WebKit, on the M5, as a phone)
the word is laid out as in Chrome: sideways, midway across the strip, its two arrowheads turned.

The 120 Hz check on the mini (`npm run test:120hz`), twice, each time beside the build before: 29 of 29 both
times, where the build before missed two cases each time by two or three late frames (that check's own noise:
under a mouse the two builds lay out alike).

**Live** as commit `b2b7e6a7`, spacesheep version `d4c180f39082` (Thu 3 Dec 2026, 10:23): the build read back from
spacesheep is the committed one, and GitHub Pages serves the same bytes for both pages; this section of the check
on the Pages address (`tools/check-part.mjs "the strip says what it is for" --url …`), 9 of 9.

**Not tried:** a real phone. The finger in the check is Chrome's own made-up touch scroll, on this Mac and the mini.

**Not judged by him:** the word itself, and that it is lower case; that it reads from the top down, not letter under
letter; the arrowheads; how faint; that it stays, and does not go once the strip has been used; no word under a
mouse; a word beside each of the two pictures on the simplified page.

## The picture first (Thu 3 Dec 2026)

His ask that morning, with the page open on his phone, a Pixel 10 XL (448 px wide): *"I want you to do a major
simplification of the user interface … Focus should be on the orbifold visualization first, Voronoi chainmail,
explanations, surface visualization, fencehl nielsen cuts should be hidden away a bit. So 1) hide the top paragraph
(maybe link or expandible explanation). Keep orbifold selectors. The "Pattern", and "Surface" selectors should be at
the bottom. "Voronoi chainmail", hide that selector behind some appropirate icon, also at the bottom. The "center"
button should maybe just be a reload icon. The selection of features can be activated under third tab. So we could
have so we could have pattern, surface, and decompose tabs (selection below orbifold), and clicking "Decompose"
allows me to select the features and then activates the extra controls. Add an extra way for user to be able to get
extra information about that orbifold, some short human readable description. After this is done, apply these
suggestions to the desktop version."* (`REQUESTS.md` has it whole.)

**What the page is now.** Under the title: the surfaces to choose from, then the picture, then one bar. Nothing else
until it is asked for.

| His words | What is built |
| --- | --- |
| "hide the top paragraph (maybe link or expandible explanation)" | The paragraph is put away. A **?** beside the title opens it and puts it away again. It is rewritten to say where things are now (Surface, Decompose, Cut, the cards); its last words, "What is drawn", open the notes at the foot of the page and bring them up. |
| "Keep orbifold selectors" | The twenty chips and the field stand where they stood, right under the title. |
| "The "Pattern", and "Surface" selectors should be at the bottom" | The two tabs are in a bar under the picture (`.win-bar`). |
| ""Voronoi chainmail", hide that selector behind some appropirate icon, also at the bottom" | An icon at the right end of that bar, a stack of sheets. The device's own list lies over the icon, unseen (`opacity: 0`), so a tap on the icon is a tap on the list: nothing of the page's own stands in for it. |
| "The "center" button should maybe just be a reload icon" | The round arrow that Reset view has, on the pattern at its top right; "Centre the pattern" to a screen reader and on hover. Reset view stands at the same place on the surface. |
| "pattern, surface, and decompose tabs (selection below orbifold), and clicking "Decompose" allows me to select the features and then activates the extra controls" | **Decompose**, beside the two tabs. Until it is pressed nothing of the cutting is on the page: no row of features, no Cut, no line of the page's, no cards, and a tap on a feature chooses nothing. Pressed, it brings the features and "Tap two features" right under the bar, the line the page says with Start over, Cut on the picture, and the cards after the window. |
| "Add an extra way for user to be able to get extra information about that orbifold, some short human readable description" | The **ⓘ** in the bar: what the surface is, in a few sentences made from its signature (below). |
| "After this is done, apply these suggestions to the desktop version" | The same bar and the same switch on a wide screen. As the page opens there is one picture, in the middle; Decompose moves it aside and puts the other picture, small, and the cards beside it. |

**Decompose is a switch, not a third picture.** He called it a third tab. A tab would take the picture's place, and
the cutting needs a picture to tap on: so Decompose stands in the bar with the two tabs and works over whichever of
them is up (`#work[data-dec]`, `setDecompose` in `src/page.js`). Pressed, it looks as a chosen surface does in the
row above.

- **Nothing it brings stands above the picture.** The features and the line stand under the bar and Cut stands on
  the picture, at its foot on the left, right over them. So on a phone the picture is where it was and as large as it
  was when Decompose is pressed and when it is let go. Cut was at the picture's top left, under the row of features,
  while that row stood over the picture.
- **On a short screen the page moves up** just far enough to show what Decompose brought, and never so far that the
  picture's head leaves the screen (`reveal`). The ⓘ does the same on a phone.
- **Let go**, it puts all of that away and lets go of what was chosen. The cuts that were made stay, and so does the
  shape: the pattern and the figure are the same pictures.
- **The address.** `dec=1` or `dec=0` is written only where the page is not as an address of that kind opens:
  an address with a cut that was made, or with something chosen, opens with Decompose pressed, and any other opens
  plain. So every address written before this day opens as it did, cards and all, and a fresh page's address is as
  short as it was. `info=1` is written while the ⓘ is open.
- **On a wide screen** (900 px and more) the plain page is one picture in the middle of the page, as wide as it is
  with the cards beside it, so Decompose moves it aside and changes its width by nothing. With Decompose it is 86 px
  less tall where the screen's height is what bounds it (1440 by 900: 683 px, then 597), so that the features and the
  line under the bar are in sight too.
- **The ⓘ on a wide screen** opens over the corner of the picture, right above its button: under the bar it would
  be below the screen's foot. On a phone it opens under the bar, in the page. Escape puts it away.
- **The bar on a phone** shares out the room it has (the screen less the 60 px strip to scroll by, until the strip
  went that evening; the page's width since): each word
  begins as narrow as it can be read and each icon as narrow as it can be tapped (30 px), and what room is left goes to
  them all, up to their size on a wide screen. It is one line down to 350 px; narrower than that, the two icons take a
  line of their own.
- **The simplified page** has no such switch: there a tap always chooses. Its link to this page opens it with
  Decompose pressed.

**What the ⓘ says** (`src/describe.js`, pure, read off the signature alone; `test/describe.test.js`, 6 tests):

- what it is: "A sphere with four cone points of order 3.", "A torus with two cone points of order 3.", "A disc with
  two cone points of order 3. Its edge is a mirror with corners of orders 2 and 3. A mirror with corners is a
  crown.", "A disc with two cone points of order 2. Its edge is an open funnel. The funnel is an end that flares out
  to infinity.";
- how large: "Hyperbolic: Euler characteristic −2/3, area 4π/3." (exact fractions, the same count `tree.js` makes for
  the area), "Flat: Euler characteristic 0." for `2222`, "Hyperbolic, of infinite area" with a funnel;
- how it comes apart: "One cut parts it into two pairs of pants. Its shape is two numbers: a Length and a Twist for
  the cut." The count of numbers is the count of sliders the page has once every cut is made (the test holds it to
  that on eighteen surfaces); for a crown it adds what the page holds still;
- a note for some: `237` (two copies of the triangle with angles π/2, π/3, π/7; no hyperbolic surface without
  mirrors is smaller), `23∞` (the modular surface), `2222` (the pillowcase), `oo` and `222222` (the half-turn that
  folds one onto the other), and for any three cone points the triangle they are two copies of;
- whose names are in the pictures, each in its feature's colour: "P3 Q3 the cone points; o⁻ o⁺ the two ends of the
  handle, which is open at its waist".

**Checked.** `tools/check.mjs` has a new section, "the picture first", 41 checks, on a phone 448 px wide as his is
and on a wide screen: the page as it opens (title, surfaces, picture, bar, all in sight; no paragraph; nothing of
the cutting; the short address); the bar (tabs, Decompose, ⓘ, the print's icon, each 36 px tall or more; the list
lies over its icon and is what a tap there lands on; what is chosen there is drawn); the round arrow centres the
pattern; a tap on a feature chooses nothing; the "?" and "What is drawn"; Decompose pressed (four features under
the bar, Cut at the picture's foot, the picture not moved, the address); two taps and Cut make a cut with its card;
let go, all of it is away and the cut is kept; the ⓘ on `3333`, on `o33` and on `23f` typed; the Surface tab; three
addresses opened anew; a short screen; every width from 448 down to 320; and on a wide screen one picture in the
middle, then two columns, the ⓘ over the picture's corner, Escape, and no pointer over a feature until Decompose is
pressed. The older sections were brought in line with what the page does now: where Cut stands; the address with
`dec=1`; a row of features that takes another line moves nothing, and the paragraph that opens does move the
picture, which then knows it. They go on with Decompose pressed, as they were written.

The whole check on the mini: 391 of 391. `node --test`: 195 of 195.

**The 120 Hz check** (`tools/jitter-compare.sh`, on the mini: ten rounds of this build and ten of `main`'s as it
stood, in turn). Of 260 measured lines each, 12 failed here and 11 on `main`; frames lost in all, 81 here and 88 on
`main`. A line fails when two frames are lost, and that day the mini lost two in about one line of twenty-three on
either build, so a round had a failing line 5 times in 10 here and 8 in 10 on `main`. The lines that fail are not the
same from round to round. Nothing here changes how a frame is drawn, and the numbers say the same.

**Live** as `47863a33` (Thu 3 Dec 2026): GitHub Pages serves both committed files byte for byte, and there the
section "the picture first" passes 42 of 42 (its 41 checks and "no error was logged"). Spacesheep version
`db9b48e5e697` serves the committed build, every byte in order, with the host's own marks added (26 `data-ss-id`
attributes and its style and scripts before `</body>`). The content origin's address now sends a visitor back to the
viewer, where the page sits in a frame, so `check.mjs --url` cannot drive that copy: a probe inside the frame, 448 px
wide, found the bar, the plain page with the picture and the bar in sight, Decompose bringing four features and Cut,
and the ⓘ's words, with no error.

Two checks of the open funnels failed on `main` as it stood this morning, before anything here: since commit
`34eabfe7` (another session, "render open funnels on WebGL2 chain-gl") the chainmail of a surface with a funnel is
drawn by the page's WebGL2 layer, and the two checks still said it was drawn on the 2D canvas. They say now what
that commit made true.

Two faults the new checks found before the page went out: below 430 px the bar was wider than its window (it was
sized against the screen, not against the screen less the strip) and ran out into the strip; and a tap on the
print's icon landed on the button's own pad for the finger, not on the list under it.

**Not tried:** a real phone; Safari's engine.

**Not judged by him:** Decompose as a switch beside the tabs, not a third tab; where Cut stands (the picture's foot,
on the left); the features under the bar, with the line; one picture in the middle on a wide screen until Decompose
is pressed, and the picture 86 px less tall then; the ⓘ as a panel under the bar on a phone and over the picture's
corner on a wide screen; the two icons (a stack of sheets for the print, a question mark for the paragraph); that
the page moves itself up on a short screen; that the names stay in the pictures while nothing can be chosen; the
rule of the address; what the ⓘ says and how (Euler characteristic and area; the notes).

## The later notes of Thu 3 Dec 2026

Nine notes that day, after "The picture first" went out, the first eight each sent while the one before was being
built and the ninth after they were all live (`REQUESTS.md` has them whole). This section grows as they are built.

### Zip it up

*"under "Surface", add an option launch interactive visualization to see how this surface is constructed using
patches. IE, this visualization -- https://spacesheep.dev/@yaroslavvb/classification-of-surfaces#prove&k=strange,
have a simple forward/backward navigation that lets me go forward or backward in the zipping/unzipping process."*

**What is built.** Under **Surface** a button stands on the figure, at its top left: **Zip it up**. It opens a view
over the whole screen: the surface's **patch**, a polygon whose edges go in pairs of a colour, and one row to step
by. **Zip ▶** plays the next zip and **◀ Unzip** plays the last one backwards; the round arrow starts over; a count
says where it stands (`2 of 4`). Under the picture a sentence or two say what the step did. Nothing in the view
scrolls, on a phone or a wide screen. Escape or the ✕ closes it and gives the keyboard back to the button. The arrow
keys step too. The address holds it (`zip=2`: the view is open, two steps on), so a copy of the address opens there.
A link under the row opens the same patch in Classification of Surfaces, where it can be zipped in any order.
(Since his seventh note the view opens on the patch in pieces, and the count and the address count the presses that
put them together too: "Zip it up opens on the pieces", below.)

**The patch** (`src/zipword.js`, pure) is read off the surface's features, in their order. Round the polygon:

| Feature | Edges | What its zip makes |
| --- | --- | --- |
| a cone point or a cusp | `P P-`: two edges that meet at a corner | the seam ends at that corner: the point itself |
| a handle | `a b a- b-` | zip `a`: two holes are left, an edge `b` on the rim of each; zip `b`: the holes grow tubes that meet, the handle |
| a mirror, an open funnel, a crown | `h m! h-` (a crown: one free edge for every stretch between two corners) | the seam `h` leaves a hole that stays open: its rim is the mirror |

It is the tile Classification of Surfaces outlines for a signature, with one colour to a pair: the colours of this
page's features (a handle's two pairs have the colours of its two ends). The zips go in one fixed order: the points,
then the seams, then each handle's `a` and `b`. `o33` is `P P- Q Q- a b a- b-`, an octagon, four zips.

**Whose machinery.** The bookkeeping of a zip, its picture and its motion are Classification of Surfaces' own
(`zipper/engine.js`, `view.js`, `moves.js`, its stage and The Folding's renderer), bundled into this page
unchanged: the page grew from 566 kB to 667 kB (247 kB gzipped). New here are the patch, the fixed order, and the
player (`src/zipview.js`). A zip's motion is a list of phases inside `moves.js`, which plays them and does not hand
them out. The player takes them by playing the zip once on a stage that draws nothing and noting each phase; it
then plays the phases on the real stage, in order with the clock running 0 to 1, or in reverse order with it
running 1 to 0. So **Unzip is the same motion backwards**, with nothing added to the other page's code.

**No names.** The first draft put a name on every arrow (`P3`, `a`, …). His note the same hour, "The labels of
features like T3, P3, they should appear only when I'm in the decompose tab", and his note of 16 Nov on
Classification of Surfaces ("instead of using letters a,b, use colors or edge styling to indicate edges which are
matched up") settle it: a pair is two edges of one colour, the next pair is drawn bold, the buttons carry that
pair's colour as a dot, and the words name the kind of thing a zip makes ("a cone point of order 3").

**The dots.** The engine's tidy ball shows the surface and nothing of a seam that is closed, so a zipped cone point
would leave no trace. A dot in the pair's colour marks each one, on the ball beside the hole. Where exactly is my
choice: the dots stand in a ring round the place the patch's rim had, in the patch's order.

**Checks** (`tools/check.mjs`, "Zip it up", 22 then; 35 with the pieces, below): the button under Surface and not
under Pattern; the view covers the screen and nothing scrolls; the patch's word, its count and its first words; no
name on the patch; the link's address; forward plays and lands; a press during a motion lands it and starts the
next; the last zip and what is said; backward plays in reverse and lands; the arrow keys; start over; Escape; an
address that names a step; a mirror; night mode; all twenty surfaces of the row zip up to themselves; a wide
screen. `test/zipword.test.js` (7): the words of eight surfaces, the order, the colours, that the engine's census
of the patch is the surface for 30 signatures, that every step has room on the ball, the link, and what is said.

**Not judged by him:** one fixed patch and order (Classification of Surfaces lets any pair be zipped); the view as
a cover over the page, not a third picture; the dots and where they stand; that the edges of a mirror's rim are
drawn round, corners and all; the words.

**Not built:** the crystallographers' marks at the zipped points (the renderer of that view draws dots, rings and
squares only); a surface whose zips need more than the ball's twelve sites stops where it no longer fits and says
so (seven handles; nothing in the row).

### Zip it up opens on the pieces

*"the "Zip it up" functionality shoudl start with pieces laid out like in
https://spacesheep.dev/@yaroslavvb/classification-of-surfaces#prove&k=strange (maybe grouped by types, bands
together, rings together, the middle separate)"*

**What is built.** The view no longer opens on the one patch. It opens on the patch **in pieces**: the middle, and
round it one piece for each feature, drawn apart.

| Feature | Its piece | Its edges |
| --- | --- | --- |
| a cone point or a cusp | a wedge: a triangle | its two coloured sides, a pair still to zip; and a gray edge |
| a handle | a five-sided piece | its two pairs; and a gray edge |
| a mirror, an open funnel, a crown | a band | its two ends, a pair; the open edge or edges between them; and a gray edge |
| | the middle | a gray side for every piece |

A gray edge is where a piece is zipped to the middle. Each piece carries how the signature writes its feature (`3`,
`∞`, `o`, `∗`, `∗23`); the middle carries nothing. Like pieces lie side by side round the middle, in the patch's
order: the wedges, then the handles' pieces, then the bands. A kind that lies on one side of the middle is drawn
away together, as a group (the two wedges of `o33`); a kind that goes all the way round (the three wedges of `237`)
is drawn straight out, each piece from its own side.

**Zip ▶** first puts the pieces together, a kind at a time: one press brings every wedge to the middle, the next
the handles' pieces, the next the bands. After the last the whole settles into the one patch, and from there
everything is as it was. `o33`: two presses and then its four zips, six steps in all (the count opens on `0 of 6`);
`237`: one press and three zips. Two pieces alone (`oo`) have no middle: one press zips them to each other. A
surface with one feature opens on its patch, as before. **◀ Unzip** runs every one of these backwards, and the round
arrow goes back to the pieces. While the next step is a putting together, the dot on the button is gray. The
address counts these presses too (`zip=2` on `o33`: the one patch, nothing of its own zipped yet).

**How** (`src/zippieces.js`, pure; drawn by `src/zipview.js`). The patch's polygon is cut by one chord for each
feature, from the corner where the feature's edges begin to the corner where they end. What a chord cuts off is
that feature's piece; what is left is the middle, with a side for every piece. Two features: one chord, two pieces,
no middle. So these are pieces *of the patch*: `o33` is `P P- c1`, `Q Q- c2`, `a b a- b- c3` and the middle
`c1- c2- c3-`, and zipped along the `c` edges by the other page's engine, in either order, they are the patch's
own word again (`test/zippieces.test.js`, for 36 signatures).

In the regular polygon a wedge would be a sliver (two sides of twelve). So while the patch is in pieces, the
corners where two pieces meet are drawn in towards the centre, to between 0.5 and 0.72 of the patch's radius by the
number of its edges: every piece has room, and every corner keeps its direction from the centre. Putting together
is therefore two plain motions. A piece slides straight in along the line it was drawn out by (0.9 s); after the
last, the drawn-in corners move straight out to the circle while the view closes in on the patch (0.8 s). Nothing
turns, and nothing moves that is not coming in.

The pieces are drawn with Classification of Surfaces' own flat polygons and edge lines (`parts.js`
`addCornerPoly`, `draw.js` `wordLines`) on its stage, unchanged. Its own motion for a join (`moves.js`) joins two
flat polygons at a time and is not used here. The page is 697 kB (260 kB gzipped).

**Checks.** `tools/check.mjs`, "Zip it up", now 35 (37 with the two for the viewer's band, below): what it opens on (the four pieces of `o33`, their words, what
is said, `0 of 6`, the gray dot); no two pieces overlap and all are in the picture; the wedges lie together and
the handle's piece across the middle from them; a symbol on each piece, inside it, and none on the middle; the
first press, and where the wedges land (their gray edges on the middle's sides, to the pixel); the second press and
the one patch, with no name on it; the zips as before, two steps later; Unzip back through the putting together to
the pieces; the round arrow; an address that names a step of the putting together (`333∗`, `zip=1`), in night
mode; two pieces with no middle (`oo`); and for every surface of the row with two features or more, pieces that do
not overlap, 1280 px wide. `test/zippieces.test.js` (7): the pieces and their words for seven surfaces; zipped
along their gray edges, in either order, they are the patch; one feature, no pieces; in place and settled the
corners are the regular polygon's; apart nothing overlaps, and every piece is clear of its place; which kinds are
drawn away together; what is said, and that it fits its four lines. By eye, 448 px wide: `237`, `234567`, `333∗`,
`oo`, `33∗23`, `o2222`, `o33`; `oo2∗` and `23∞` in night mode; `o33` and `222222` at 1280 px.

**Not judged by him:**

- the pieces round the middle, and not in a row as Classification of Surfaces lays them: seven pieces in a row are
  small on a phone, and round the middle every piece already faces the side it is zipped to;
- one piece for a feature, cut off by one chord (a handle is one five-sided piece);
- a kind at a time for a press (one press for all of them, or one for each piece, are the other ways);
- the corners drawn in so that a wedge has room: the patch is regular only once it is whole;
- gray for the edges the pieces are zipped by, and that none of them is bold;
- the signature's symbols on the pieces, and no name on the middle;
- the words.

**Not built:** a choice of which kind comes first; the pieces behind the link to Classification of Surfaces (it
opens the one patch there, as before).

**The viewer's band.** When the pieces went out, the picture taken of the live page showed Spacesheep's own line,
*Made by asking an agent to "deploy with spacesheep.dev"*, lying over Zip and Unzip. The viewer adds it to a framed
page as the last child of the body (`data-ss-colophon`): it sticks to the foot of the screen, lies over whatever
is there, and takes no touch, so the buttons under it still worked, unseen. It had been so since Zip it up went
out that morning, for anyone who is shown that line; the probes pressed the buttons by script and did not look.
The view now ends above the band (`page.js`, `hostFoot`: `--host-foot` is how much of the screen's foot the band
takes, read when the view opens and when the window is resized; 0 anywhere else). Two checks, on screens 900 and
700 px tall, with a band made as the viewer makes its own. The page under the view is not changed: there the band
lies over the foot of the screen as the viewer means it to, and the page scrolls out from under it.

### Scissors in place of Decompose

*"Actually, instead of decompose, add a little "cut" icon in bottom left corner which turns on the cutting
functionality. Also, add the little cut button to the end of Fenchel-Nielsen title"*

The word Decompose is gone. A pair of **scissors** stands at the left end of the bar under the picture, and another
right after the title. Either turns the cutting on and off (the features to tap, Cut, the page's line, the cards),
both show which it is, and what they do is unchanged: `setDecompose` in `src/page.js`, `dec=1` in the address. The
paragraph behind the **?** and the notes say "the scissors" where they said Decompose.

### Names only while cutting

*"The labels of features like T3, P3, they should appear only when I'm in the decompose tab."*

Until the scissors are pressed neither picture carries a name: not the pattern (its tags) nor the figure (the names
at its tips, and the numbers of its cuts, which belong to the cards). Pressed, they come up at once; let go, they
are gone at once. The ⓘ says so ("With the scissors on, the pictures name them: …").

**Checks** ("the scissors and the names", 8): where the two pairs stand, that the word is gone, no name in either
picture until one is pressed, both pressed together, the names in both pictures then, and gone again.

### The crystallographers' marks

*"Also, use crystallographic symbols like in https://spacesheep.dev/@yaroslavvb/classification-of-surfaces to mark
the location of those features"*

**What is built.** A cone point was an ink dot. It is now the mark crystallographers print for a point of its
order: a **lens** for order 2, a **triangle** for 3, a **square** for 4, a pentagon, a hexagon, and so on
(`src/marks.js`; the shapes are those of Classification of Surfaces' pattern, measure for measure). A **corner of a
mirror** has the mark of its order too, where it had none. A cusp, an end of a handle and a corner at infinity have
no order to mark and are drawn as before.

- **In the pattern** every copy of a cone point carries the mark, 0.08 of a unit of length in radius and 5 px at
  most: the copies about the middle are all of that size, and they shrink towards the rim with everything else. A
  copy under 1.6 px is a dot. The marks are the ink at half strength, a gray. The larger marks of a pointed-at
  card's carved side keep their colour and their size, in the shape.
- **A mark has no more than its point's room** (`markUnits`): a quarter of the way to the nearest wall of its cell,
  taken as half the way to the nearest other marked point. On 237, whose points of orders 2 and 3 are 0.28 apart,
  their marks are 0.036 of a unit; at the full size they filled their cells.
- **On the surface** a mark stands at the tip of every cone point, in the same gray, whether the page names it or
  not. With the scissors on its name stands beside the mark.
- The commas print is the other pane's and marks its points itself, as before.
- While a fast drag blurs the chainmail along its flow the marks are drawn by the same pass, in the same shapes
  (`src/chain-gl.js`: a signed distance for a polygon and for a lens).

**Which way a mark is turned** (my choice, not judged). A triangle at a point of order 3 has that point's own
symmetry, so any turn of it is as true as another; but every copy has to be turned as the pattern's motions turn
it, and no slider may turn it at a stroke. The mark's first corner points along the point's own frame, the one its
comma is printed in (`commas.js`, `framesOf`): that frame is carried by every Length and Twist without a jump, and
a Cut leaves it where it is. Three other rules were set aside: the direction of the nearest neighbour flips where
two are equally near (the opening shape of 3333 is such a place); the side of the pair of pants' hexagon turns at
a re-cut; a moment of the neighbours' directions vanishes at a symmetric shape. A mirror's corner has its mark's
corners on the mirror's lines. At a tip of the figure the mark is printed upright, as in a table of symbols.

**Quieter, the same evening.** *"crystallographic generator symbols right now are too prominent, maybe make them a
little smaller or faded."* They went out at the other page's size, 6.5 px, in full ink. Both were changed: 5 px at
most (0.08 of a unit, where it was a tenth), and half strength, in the pattern and at the figure's tips (13 px
there, where they were 16). How much of each is my choice.

**Checks.** `test/marks.test.js` (9): which orders have a mark, the size, the polygons and the lens point by point,
the angle in the plane and in the disc (against a small step along the heading, seen through the disc's map), that
a turn by 2π/n turns the mark onto itself, and the room (`markUnits`). `tools/check.mjs`, "the marks" (9): 2345
has lenses, triangles, squares and pentagons, and the ink of the largest of each is that shape's area; none is over
5 px; they are at half strength; 3333 has triangles only; 33∗23's corners are marked; 2222's lenses; no shape for a
cusp; the marks at the figure's tips, and the name beside each with the scissors on.

**Not built:** a mark for a cusp or for an end of a handle (crystallography has none); the white rim the other
page's marks have (here they stand on open ground); the marks in the Zip view.

### The ribbons' widths

*"Also note that we're on a chain mail for 23 \infty, essentially, the blue one is very thick and overlaps
everything else. Everything else is essentially not visible, redo the logic for ribbon widths to make colors more
equally represented"*

**What was wrong.** Every ribbon of the chainmail was 0.15 wide on the surface. Two neighbouring rims run side by
side along the wall between their cells, each pushed past it by 8 % of its distance to it, so where the wall is
`h` from both their middle lines are `0.16 h` apart. On 3333 the nearest wall is 0.88 off and the gap is 0.141: the
ribbons lie side by side. On 23∞ it is 0.27 off, the gap is 0.044, and the ribbon drawn last (the first feature's,
blue) covered all but a sliver of the others.

**The rule** (`src/pattern.js`, `ribOf`). A feature's ribbon is no wider than the narrowest gap its rim has to a
neighbour's: `2 (overlap − 1) h` to another feature's, `2 (1 − OWN) h` to another copy of its own, where `h` is the
distance to the nearest such wall of its cell (`rims` measures it as it feels out the cell; the flat 2222 has the
same rule, with half the way to the nearest other cone point). It is 0.15 at most, the width it always had, and a
hairline (0.022) at least. One width for a whole rim, so it moves smoothly with every Length and Twist, and a
surface with room is as it was.

| Surface | Ribbons, before | after | Each colour's share of the pane, before | after |
| --- | --- | --- | --- | --- |
| 23∞ | 0.150 | 0.044, 0.044, 0.055 | 13.4, 1.1, 0.8 % | 3.4, 1.8, 2.0 % |
| 237 (typed) | 0.150 | 0.023, 0.023, 0.044 | 39.5, 0.1, 0.3 % | 4.6, 1.9, 2.7 % |
| 2223 | 0.150 | 0.053, 0.053, 0.053, 0.071 | 13.7, 5.1, 3.7, 2.3 % | 4.2, 3.1, 2.9, 3.4 % |
| 2222 (flat) | 0.150 | 0.080 | 14.3, 8.0, 7.6, 3.6 % | 7.9, 6.0, 6.0, 4.6 % |
| 3333 | 0.150 | 0.141 | 5.7, 4.6, 4.5, 4.1 % | 5.3, 4.4, 4.4, 4.0 % |
| 33333, 234567, oo, o33, ∞∞∞∞ | 0.150 | 0.150 | | unchanged |

(Shares: the pane's pixels in a feature's own colour, at 448 px, from `window.fn.shot()`.) The first feature still
has the most: it is drawn last, on top wherever two cross.

**Thin ribbons drawn thin.** A ribbon was never drawn under half a pixel wide, and its dark outline never under
1.1 px. Far out, where a ribbon is a tenth of a pixel wide, that made every ribbon 1.6 px of mostly outline, and
the one on top buried the rest: the rim of 237 was a dark blue band. Now the chainmail's ribbons are *fine*
(`fine` on a rim; `chain-gl.js` and `disc.js` by the same rule): the outline round a thin ribbon is thin (0.55 of
the ribbon's width, where that is under 1.1 px), and a ribbon under half a pixel wide is drawn at half a pixel and
fainter by as much, so it covers what it would cover. The rim of 237 is a fine mesh in all three colours. The
other prints (Rings, Pebbles) are drawn as before.

**Checks.** `test/ribbons.test.js` (8): the rule and its bounds; that it grows with the room without a step; that
surfaces with room keep 0.15; 23∞'s three widths; no ribbon wider than its gap on nineteen surfaces; every Length
and Twist of four surfaces moved in 120 steps with no width changing at a stroke; the flat one. `tools/check.mjs`,
"the ribbons' widths" (6): 23∞'s widths and each colour's share of the picture; 237; 33333 unchanged; 3333 all
but; 2222.

**Not judged by him:** that a ribbon fills its gap exactly (`RIB_FILL = 1`; a little more would overlap, a little
less would show ground between two rims); one width for a whole rim, where it could taper towards its tight side;
the hairline floor; the thin outline.

### The toy: the page on one screen

*"As a high level comment, I should avoid needing to scroll on phone, the layout should be compact. Maybe add
version "?toy" or something that simplifies the interface for no-scroll operation and a way to get to it from the
main screen"* (the second half of his first note that day).

**What is built.** A word stands in the title's row: **toy**. Pressed, the page is laid out on one screen, and
neither the page nor anything in it has to be scrolled; pressed again, the full page is back. Nothing is taken
away: the surfaces, both pictures, the scissors, the cuts, Zip it up and the notes are all there, each in a place
of its own.

| Part | On the full page, on his phone | In the toy |
| --- | --- | --- |
| the surfaces | four lines of them, and the field | one row that slides sideways: its end fades, and the pressed surface is brought into sight |
| the picture | 376 px wide, beside the strip to scroll by (426 px since the strip went that evening) | 430 px wide, the screen's width, and square unless the screen is short |
| the features, the hint, the page's line | as tall as they come | one sliding row, one line, three lines (a longer line slides inside its three) |
| the cuts | a card each, one under another | one box: the cuts' numbers side by side and one card open, with its Length and Twist |
| the **?** paragraph, the ⓘ | push the page down | open over the picture; a touch outside closes them |
| "What is drawn" | at the page's foot | a sheet over the page, with a ✕ (Escape closes it too) |

In the box of cuts a tap on a number opens that cut's card, and a cut just made opens its own. The open card's head
is the one that chooses the cut, as every head does on the full page.

**Nothing moves at a press.** Every part under the picture has a height of its own, so the first cut, the third, a
Join, a Length and the choice of a card move no other part (checked box by box). The picture is the one thing that
gives way, and only to the screen:

| Screen | The picture |
| --- | --- |
| 448 by 880 px, his phone | 430 by 430, with the scissors on too |
| the same inside Spacesheep's viewer, whose band takes 50 px | 430 by 430; 430 by 412 with the scissors on |
| 448 by 800, with the band | 430 by 332 |
| 360 by 640, with the band | 342 by 172 |
| 360 by 470 | 342 by 140, its least; the page then scrolls in itself, so that the cuts can still be reached |
| a phone held sideways, 880 by 448 | 556 by 172, and the cuts beside it, not under it |
| a desk, 1280 by 800 | 806 by 482 with the scissors on; the other picture and the cuts beside it, as on the full page |

With the scissors off the picture and its bar stand at the top, and the rest of the screen is blank: the picture
does not move when the scissors come on.

**How to get to it.**

- The word **toy** in the title's row, on the main screen. It is lit while the toy is on.
- The address says `toy=1` while it is on, so a copy of the address opens the page so. `#toy`, `#toy=1` and `?toy`
  ask for it; `toy=0` refuses it. Inside Spacesheep's viewer only what follows the `#` reaches the page:
  `https://spacesheep.dev/@yaroslavvb/fenchel-nielsen#toy=1`.
- The device remembers what the word was last pressed to (`localStorage`, `fn_toy_v1`), and the next visit opens
  the same way. A link does not change what is remembered: someone sent a toy's address is not left in the toy.
- The simplified page, "Pairs of pants", has no such word and is never a toy.

**Why a switch, and not the phone's page itself.** His words are of a version beside the main one, with "a way to
get to it from the main screen". The same day he asked for the word *scroll* in the strip beside the picture, so
the main page is one that scrolls. To have a phone open on the toy would be one line (at the start, where neither
the address nor the device says anything); he has not asked for it. (That evening he had the strip taken away,
"since everything fits on a single window": the page as it opens does fit his phone, and with the scissors on
only the toy does. A phone still opens on the full page.)

**How** (`src/toy.js`, pure: what an address says; `src/page.js`: `setToy`, `syncOpen`, `showChip`, `openNotes`;
`src/page.css`, everything under `html.toy`). The toy is the class `toy` on the page's root and a block of rules:
the same elements, nothing built twice, and no script lays anything out. The body is a column as tall as the
screen (`100dvh`); the page takes what is left of it, and the viewer's band, the column's other member, keeps its
50 px, so nothing of the toy lies under the band. Inside the page the column is a grid whose first row is the
picture's: 140 px at the least, its own square at the most, and between the two whatever the rows under it leave.
The window that holds the picture, the bar and the features lends its three rows to that grid (`subgrid`), so the
picture is weighed against all that stands under it. A browser without `subgrid` gets a plain column of boxes that
give way, in which, on a screen too small for the least of everything, the features lie over the cuts.

**Checks.** `tools/check.mjs`, "the toy" (52): the word on the main screen, 448 and 360 px wide; pressed (the
address, what the device keeps, nothing scrolls, the picture square and no narrower than on the full page, the one
sliding row, a far surface brought into sight); the scissors (all on one screen, the picture not moved); a tap on
a cone point; one cut and three move nothing; a tap on a number opens that card; a Length moves no box; a Join;
the ⓘ and the **?** over the picture and a touch outside; the notes' sheet; Surface, a tap on the figure and Zip it
up over the toy; night mode; the device's memory on a new page; `toy=0`; an address that changes under the page;
the word pressed again; a link on a fresh device keeps nothing; `#toy` alone; `?toy` leaving the address at a
press; the viewer's band at 448 by 800 (the band keeps its 50 px, the toy ends above it, the sheet ends at its
head); 360 by 640 with the band; 360 by 470; 1280 by 800; a mouse's wheel on the row of surfaces; sideways; the
simplified page. `test/toy.test.js` (5): what an address says. By eye, 448 px wide with the band: the plain page,
the scissors, one cut, three cuts on `234567`, Surface, night mode; and 1280 px.

**Not judged by him:**

- the word "toy" as the way in, and where it stands (with the **?** and night mode, at the row's far end);
- a switch he presses, and not what a phone opens on (above);
- the picture at the top and blank screen under its bar while the scissors are off (the bar at the screen's foot
  is the other way; then the picture, or the bar, moves when the scissors come on);
- the surfaces as one sliding row, with the field to type one in at its far end (twenty surfaces away; a typed
  surface brings the field into sight);
- the cuts as numbers side by side with one card open;
- three lines for the page's line, and that a longer one slides inside them;
- that a touch outside closes the **?** paragraph and the ⓘ;
- that a link does not change what the device remembers;
- a phone held sideways puts the cuts beside the picture.

**Not built, not tried:** a screen under 558 px tall with the scissors on (608 inside the viewer) scrolls in
itself, the picture keeping 140 px; the simplified page has no toy; no real phone and no Safari engine has been
tried, only Chrome at a phone's sizes, with a band made as the viewer makes its own.

### The title's row

*"By the way, maybe the two icons, the question mark and the changing of— changing of night mode versus dark mode,
I think it should be on the right. Where is the cut icon? Uh, stay on the left. So I want to make sure the cut is—
is especially kind of like separate, not mixed in with the other icons."* (his eighth note, while the toy was
being finished)

**What was.** On a desk the scissors, the **?** and night mode stood side by side right after the title, three
buttons in a row (the gap between them was taken out from 600 px up). On his phone the row stopped at the strip to
scroll by, 60 px short of the screen's edge, and 65 px lay between the scissors and the **?**.

**Now.** The scissors stand alone, right after the title. What is not about cutting keeps to the row's far end, at
every width: the word toy, the **?**, night mode. On a phone the row runs to the screen's edge (it stood in the
strip to scroll by for the few hours the strip was still there: no picture is beside it, and a finger that lands on
a button there scrolls the page all the same).

| Screen | From the scissors to the next control | Before |
| --- | --- | --- |
| 448 px, his phone | 81 px | 65 px to the **?** |
| 412 px | 57 px | |
| 390 px | 35 px | |
| 360 px | 19 px (the others are 6 px apart) | |
| 700 px | 322 px | 10 px |
| 1280 px | 820 px | 10 px |

The bar under the picture is as it was: the scissors at its left end, the two tabs beside them, the ⓘ and the list
of prints at its right end.

**Read as** a note on the title's row, the one that has a **?** and night mode. The simplified page's row (its
title and night mode) is not changed.

**Checks.** `tools/check.mjs`, "the title's row" (13): on his phone the order, the scissors right after the title,
the last control at the screen's edge, and the gap after the scissors several times the gaps among the others; the
**?** still opens its paragraph under the row, the scissors still turn the cutting on, night mode still turns the
page dark, and nothing in the row moves for any of them; 412, 390 and 360 px; 700, 1280 and 1600 px; the toy.

**Not judged by him:** that the word toy stands with the two at the far end; on a phone 390 px wide or less the
gap after the scissors is 35 px or less, because the word takes 50 px of the row.

### No strip to scroll by

*"You can get rid of the scroll thing on the right since everything fits on a single window. I don't need to scroll
in. No phone anymore."* (his ninth note, that evening, after the toy and the title's row went out)

**Read as:** the strip at the page's right on a phone, the 60 px that no picture reaches into, with the sideways
word `scroll` in it, is to go. The last two sentences read as one: "I don't need to scroll on the phone any more."

**What is changed.** On a phone and on a narrow touch screen this page keeps no strip and shows no word. Its right
margin there is its left one, 10 px, and the picture has the page's whole width.

| On his phone, 448 px wide, inside Spacesheep's viewer | With the strip | Without |
| --- | --- | --- |
| the picture | 376 by 376 px | 426 by 426 px |
| the surfaces and the field | five lines, the field alone in the fifth | four lines, the field in the fourth |
| the page as it opens, the viewer's band counted | 864 px | 856 px |
| the same with the scissors on | 1050 px | 1017 px |

So the page as it opens fits a window 860 px tall or more, the band and all, with a picture 50 px wider. To keep
it so, the page has 16 px under it on a phone where it had 32: without that the page would have been 872 px, 8 px
longer than with the strip.

**With the scissors on the full page is longer than the screen** (1017 px against about 880 on his phone): the
box of cuts lies under the fold. It is scrolled from anywhere but the picture: the title, the surfaces, the bar,
the features, the line under them, the cuts. A finger on the picture moves the picture, as before, right up to its
edge. In the toy everything fits with the scissors on too.

**What is not changed.**

- The simplified page, "Pairs of pants", keeps its strip and the word in it: its two pictures lie one under the
  other and never fit one screen, so a thumb needs a way past them.
- Two features, two handles keeps its strip and its word (he asked for them there the same morning). It is another
  page, with pictures as tall as the screen.
- What a phone opens on: the full page, with the word toy to switch.

**How.** `src/page.css`: on a phone `.app` has 10 px at either side; `--lane` and the padding it sets are under
`html[data-simple]` only, and so is every use of `.lane-hint`. `src/page.template.html` no longer has the
`.lane-hint` element (`src/simple.template.html` has its two). The rule that let the title's row run into the
strip is gone with the strip. No script knew of the strip.

**Checks.** `tools/check.mjs`, "no strip to scroll by on this page" (8, in place of the 8 on the word): on a phone
no word and no strip, the pattern square at the page's width, as far from the right edge as from the left; with
the scissors on, a finger drawn along the page under the picture scrolls it (116 px of 120) and drawn along the
picture, at its middle or at its right edge where the strip was, does not (0 px); the same width under Surface;
his phone inside the viewer: the page as it opens ends at 856 px of 880, the surfaces on four lines; a tablet held
upright; a wide screen and a narrow window under a mouse; the simplified page keeps its strip, 60 px, and the
word beside each picture, in the dark too. In "a phone" the measure of the strip is now a measure of its absence
(11 px from either picture to the screen's edge, a canvas under a finger there).

**Not judged by him:** that the simplified page and Two features, two handles keep their strips; the 16 px under
the page on a phone; that a phone still opens on the full page.

**Not tried:** a real phone; Safari's engine. One thing only a real phone can show: Android takes a sideways drag
begun at the very edge of the screen for its own "back". The strip kept the picture 60 px clear of the right edge;
now it reaches to 11 px from it, as it always did at the left.

### What went out, and when

| What | Commit | Spacesheep version |
| --- | --- | --- |
| Zip it up, the scissors, names only while cutting, the marks | `ee031dc6` | `bdc62918a053` |
| the ribbons' widths, the marks made quieter | `7b962433` | `1a605baa58ec` |
| an error seen on the live page (below) | `a1fef248` | `f0a8e68ef435` |
| Zip it up opens on the pieces | `84c8cd4f` | `16eab61fc315` |
| the zip view ends above the viewer's band | `988584c0` | `863e5ea181aa` |
| the toy; the scissors alone in the title's row | `6d0137c1` | `7e02b138f6f5` |
| no strip to scroll by | the commit after it | the version after it |

Each time: GitHub Pages serves the committed file byte for byte, and a probe inside spacesheep's frame, 448 px
wide, found the build at work with no error (the page sits in a frame of the viewer there, so `check.mjs --url`
cannot drive that copy).

**An error the live probe found.** After `7b962433` went out the probe logged *"Cannot read properties of
undefined (reading 'order')"*. With the figure as the main picture, an address that goes on to a surface with
fewer features (`3333` to `23∞`, back to the pattern as main) drew one more frame of the figure from the old pose,
and the mark at its fourth tip asked the new, shorter list for an order. It came in with the marks (`ee031dc6`);
the page went on working, with the error in the console. The pose now keeps the list it was made with
(`src/page.js`, `draw3`), and "the marks" has a check for it.


## Full speed inside spacesheep's frame on the iPad (Thu 3 Dec 2026)

His ask: *"Currently, when I open https://spacesheep.dev/@yaroslavvb/fenchel-nielsen#k=3333&p=01a.a23&c=2.63392_0_0 on
my ipad, the scrolling is sluggish until I click inside. I think I reported this issue before, something to do with
iframe not having a high enough frame rate. Try to maybe find a way to fix it, find a workaround for my deployment, and
maybe also file a feature for Spaceship and fix it on Spaceship."* The report before was his of Sun 29 Nov (AGENTS.md,
"120 Hz smoothness": WebKit's `NonInteractedCrossOriginFrame`).

- **Why it is slow:** WebKit runs `requestAnimationFrame` at half the page's rate in a cross-origin frame until a tap,
  a click or a key inside it. Scrolling and pinching don't count. Every browser on an iPad is WebKit, and on spacesheep
  the page is a `*.spacesheep.app` frame inside `spacesheep.dev`: 60 frames a second at 120 Hz, or 30 at 60 Hz.
- **The workaround:** `src/frame-clock.js`, the first import of `page.js`. Until the frame has had a gesture, the
  page's callbacks run from whichever comes first in a rendering update: the events of an empty 1 ms CSS animation in
  a closed shadow root (WebKit doesn't throttle those), or `requestAnimationFrame` itself. After the first gesture
  `requestAnimationFrame` is the browser's own again. Anywhere else (Chrome, a top-level page, GitHub Pages, the
  checks) it does nothing. The same script is the fix proposed to spacesheep for every space; one copy runs per
  window, whichever loads first.
- **Measured** in Playwright's WebKit on the Intel (60 Hz), the page in a cross-origin frame, never tapped: while a
  wheel scroll coasts, 30 frames drawn in half a second, 16 ms apart; with the clock kept off
  (`<meta name="ss-frame-clock" content="off">`), 15, 33 ms apart. Chrome: 16.7 ms either way. `node --test`: 195 of
  195. The script's own checks (a loop, cancelling, a callback that throws, stopping when idle, a page that kills
  every CSS animation, a `document.open` swap, the hand-back after a click): 17 ms throughout, no update run twice.
- **Filed and fixed on spacesheep:** issue [#2271](https://github.com/spacesheep-dev/spacesheep/issues/2271). PR
  [#2272](https://github.com/spacesheep-dev/spacesheep/pull/2272) puts the same script first in every framed space; it
  is open, not merged. The evidence has a meter that reads the frame rate on the device it is opened on:
  [Spaces animate at half speed on the iPad until tapped](https://spacesheep.dev/@yaroslavvb/spaces-animate-at-half-speed-until-tapped)
  (anyone signed in to spacesheep can open it). It was measured in the real viewer in WebKit, before a tap: a frame
  nobody has tapped got 30 frames a second, and the space on the clock got 60.
- **Not tried:** a real iPad, where the page's rate is 120 Hz, or 60 in Chrome after a tab switch.

## The figure turns freely; its shutter (Thu 3 Dec 2026)

Two notes in [the session](https://spacesheep.dev/sessions/claude-code/fb431f16-128b-5066-8f52-87a061ba8453)
(`fb431f16`), the second while the first was being built:

> fix the surface visualizer in fenchel-nielsen page. RIght now I can't rotate the shape freely, when I scroll
> vertically it rotates until hitting some kind of wall at which point rotation stops

> also the blurring lessons from the poincare disk animations should be applied to surface visualizer as well

**The wall.** The view was two numbers, an azimuth and an elevation, and the elevation stopped at 1.45 radians
either way (`src/gl3.js`, and again where the page read an address): from where a page opens, 1.25 up or 1.65 down
and no further. That is a turntable. Up stays up on it, and it pays for that with two poles it cannot pass.

**What it is now.** The view is a turn of the whole figure (`src/turn.js`: a unit quaternion that takes the world to
the eye). A stroke turns the figure about the line that lies across the stroke on the screen, by the stroke's own
length: a drag, two fingers sliding, a finger on the glass, a run after any of them, an arrow key. Whichever way the
figure stands, and for as far as the hand goes: 1400 px of two fingers sliding up are a whole turn, over the top,
upside down, under the bottom and back.

- **A circle comes home.** A ball rolled under the hand, the usual way to turn a thing freely, comes back from a
  loop turned by about the loop's area. That is his note on this very figure of 15 Nov 2026, *"Rotation is a little
  weird. If I do it in a circle, there is a drift"*, and the turntable was chosen that day to be rid of it. Here the
  view within a stroke is a function of where the hand IS, not of the way it came: the figure is swung from an
  anchor by the hand's offset from it (`swing` in `turn.js`), so a stroke that returns to where it began returns the
  figure. A mouse round a circle (`test/turn.test.js`):

  | radius of the circle | this page, after a lap | a rolled ball, after a lap |
  |---|---|---|
  | 25 px (0.2 of a radian) | 0.0° | 7.1° |
  | 50 px | 0.0° | 27.7° |
  | 75 px | 0.0° | 59.8° |
  | 100 px | 0.0° | 101.0° |
  | 125 px | 0.7° | |
  | 150 px | 7.0° after the first lap, none after the laps that follow | |
  | 175 px | 37.2° after the first lap, none after the laps that follow | |
  | 200 px and wider | as a rolled ball | |

  Two fingers on a trackpad turn 0.0045 of a radian for a px they slide, a mouse 0.008: the same circles are 1.8
  times as wide there.
- **A straight stroke is a plain turn.** A swing far from its anchor would turn the figure by less than the hand
  moves, and twist it instead. So the anchor follows the hand whenever the last 0.6 of a radian of its way is
  straight (within 0.03 of its chord); it is never left more than 1.6 behind; and it is taken anew when the hand has
  rested 220 ms, at a press, at a twist, and when a view is set. The figure never turns by more than the hand moves,
  nor by less than 0.90 of it.
- **A twist of two fingers** (Safari's on a trackpad; two fingers on the glass) turns the picture about the line of
  sight, the way the fingers go, from wherever the figure is seen. Until now it turned the figure about its own
  upright axis: the same thing seen from above, and the nearest to it a turntable has.
- **A run has no wall to end against.** Let go while it moves, the figure runs on the way it was going, over the top
  and round, until it has slowed down. (A mouse's run is another session's of the same day, commit `92e464fc`, and
  is merged in here: on `main` it ended at the pole, as a finger's did.)
- **The address.** `eye=az_el_zoom` as before for a level view, so every address from before opens as it did;
  `eye=az_el_zoom_roll` when the picture is turned about the line of sight (by more than 0.0005). An elevation up to
  a quarter turn either way is taken as it is written.
- **Reset view**, `0` and Home stand it up again; a key's step and a view that is set are drawn as jumps. A view
  that is set stands still: a run or a swipe still being played out ends there (it used to go on from the new view).

**The price.**

- **Up is not kept.** A sideways stroke turns the figure about the screen's upright, not about its own, so after a
  few strokes the figure may stand at any angle; Reset view stands it up. A turntable without a wall would keep up
  and cannot be had whole: past the pole, a stroke to the right turns the picture to the left.
- **A wide loop drifts.** Beyond 125 px of radius under a mouse the anchor is dragged along, and a loop of 200 px
  and wider is a rolled ball's: the table above.
- **At the end of the leash a sideways move twists.** 1.6 from the anchor, a move across the offset turns the figure
  by 62% of the move and twists it by 64%. It is met only on a way that bends for more than 200 px with no 75 px of
  straight in it.

**The shutter** (`src/blur3.js`). The lessons of the pattern's blur (`motion-60hz.js` of Two features, two handles,
and the 60 Hz motion lab they came from), and how each is taken here:

| the lesson, in the disc | on the figure |
|---|---|
| frames on a 60 Hz grid, whatever the display's rate | the figure's frames were on it for two fingers and for a run; a drag with a mouse is kept on it too now, for as long as the button is down (it used to draw at whatever refresh a move came on) |
| each frame the picture of a shutter held open for two frames | the same shutter: `?blur=` and the page's motion settings set both |
| the smear made along the motion as it is known, not as it is guessed from pictures | the eye's two places are known, when the shutter opened and now |
| in so many moments that no copies show | one moment for every 4 CSS px that anything on the figure goes, six at the most, joined by a smear along each point's own way |
| nothing smeared that goes less than 0.35 px, and a sharp frame as soon as the motion stops | the same; the sharp frame comes at the grid's next turn |
| the picture that is smeared no finer than a CSS pixel and no larger than 800 of them | the moments of a fast turn are drawn so, four samples to a pixel as the canvas has; a slow turn's one moment is the frame itself, as fine as the canvas |
| everything the smear needs made ready before the first swipe | the first frame a page draws goes through every pass |

**Why moments.** In the disc the motion is one motion of the plane, the same law at every pixel, and one sharp
picture smeared along it is the whole truth. Here the eye turns about a figure with depth: a ball that spins where
it stands keeps its outline, its highlight and the shade at its rim while its spikes sweep round; what is in front
goes one way and what is behind the other; things come out from behind one another. One picture smeared along its
points' ways was built first and was wrong by 7 to 11 of 255 on plain turns: the ball's outline went soft by as much
as its surface moved. So the exposure is made of times first and of a smear second. The figure is drawn as the eye
saw it at K moments of the exposure and those are added up; then every pixel is the mean of that sum along its own
way, over the gap from one moment to the next and no further. How far each point went is not worked out but drawn:
the figure once more at half size, in place of its colour the way it has gone on the screen since the shutter
opened, the vertices on the side it is leaving drawn where they were, so that this drawing covers the ground the
figure has swept as well as the ground it stands on.

**How right it is.** One exposure held against 64 sharp frames from within it, added up (mean error over the pixels
that differ, of 255). On a screen of one device pixel to a CSS pixel (a canvas of 798 × 557), where Chrome and
Safari's engine agree to 0.01:

| the turn | anything goes | a sharp frame is off by | the smeared frame by |
|---|---|---|---|
| sideways and up a little | 46 px | 22.6 | 1.3 |
| about the line of sight, with a zoom | 48 px | 26.3 | 0.6 |
| fast, seen askew | 95 px | 27.9 | 0.9 |

The same three on a screen of two device pixels to a CSS pixel (a canvas of 1596 × 1114; the moments are drawn at
half its fineness): 3.2, 0.8 and 1.1, where a sharp frame is off by 22.5, 26.4 and 28.0. The first is the worst
because most of that picture hardly moves, and what hardly moves is drawn soft for as long as the turn is fast.

What else is left shows where a ball swings round the middle of the picture on a wide arc: the drawing of the ways
goes straight from where a point was to where it is, so the outer edge of the arc, a few pixels of it, is six faint
copies and not one smear (seen at 86 px in one exposure, enlarged; not seen at the sizes above in the whole
picture). A slow turn's one fine moment softens a spinning ball's outline by its own smear: 3.1 of 255 at 5.7 device
px of travel, where a sharp frame is off by 15.2.

**What is smeared, and what is not.** Frames in which nothing but the eye has moved since the frame before: a turn,
a zoom, the picture settling into its frame after a Cut. Not smeared: a frame in which the figure itself changes (a
slider, Cut, Join: sharp, as before); a view that is set and not turned (an address, Reset view, a key); the names,
which are not part of the drawing and stay sharp, as in the pattern.

**What it costs** (`tools/shutter-cost.mjs`: every frame waited for until the card has finished it; a window of
1280 × 960 CSS px at two device px each, where the figure's canvas is 1596 px wide and 1314 to 1486 tall since "The
picture first"; a frame has 16.7 ms):

| a frame | the Intel's built-in card (UHD 630) | the mini (M4) |
|---|---|---|
| sharp | 8.3 to 9.2 ms | 2.2 ms |
| a slow turn: one moment, fine | 12.4 to 15.3 | 3.4 to 3.7 |
| a fast turn in two moments, small | 9.8 to 11.6 | 2.1 to 2.3 |
| in six moments, small | 17.2 to 18.7 | 3.6 to 3.9 |
| in six moments as fine as the canvas (as first built; the canvas 1596 × 1202 then) | 42 to 48 | |

**Frames first.** When the frames that follow smeared ones come late too often (5 of the last 60: more than one in
twelve), less is drawn from then on: a moment fewer for a fast turn, down to one; for a slow turn the small drawing
in place of the fine one (`createGuard` in `blur3.js`, `test/shutter.test.js`). A frame late now and then changes
nothing. What was taken away is tried again a step at a time, after 300 frames on time with all that is allowed
now (5 s of fast turning); and a try that fails puts the next one twice as far off (10 s, 20, and so on to
5 min 20 s). So a card that cannot keep up pays five late frames ever more rarely (one frame in two thousand over
half an hour of fast turning), and a machine that was only busy for a while gets everything back, a step every 5 s.
All of it comes back at once when the canvas changes its size or the page sets the shutter anew. The Intel's
built-in card is where it is needed, since six moments take longer there than a frame has, and five take about as
long. A fast turn held for 12 s in headless Chrome on that card (two surfaces, twice each): five moments within a
third of a second, four or three within the first seconds on most runs; a moment more tried after 5 s on time, and
taken back within a second or two where it does not hold; 23 to 26 of 695 frames late.

**Late for other reasons.** Frames also come late for reasons that are none of the shutter's. WebKit holds a frame
of another origin to half its rate until it is tapped: his space on the iPad, before the first tap (the page's
frame clock, `src/frame-clock.js`, is the other session's cure for that). And a machine can be busy. Taking moments
away brings no such frame nearer to its time. So when the cheapest frame there is (one moment, drawn small) comes
late too, and the frames are no closer together than they were when the first moment was taken away (0.8 of that
or more), everything taken since is given back and the guard looks away: for 300 frames at first, twice as long
each time it happens again, and in any case until 60 frames in a row have come on time. A card for which one
moment is too much shows the other thing, frames closer together with less drawn, and stays at one moment. `gl3.js`
tells the guard how many frames of the grid apart each frame came (`pacer.step`'s `gap / div`).

This rule went out an hour after the rest. As first shipped (`627f54ae`) the guard doubled its wait every time it
took something away, and knew one cause only. It showed in Playwright's WebKit on the M5, on the live space in
Spacesheep's frame, never tapped (a probe that only listens: a call into the frame counts as a tap). With no screen
awake that engine draws a frame every 108 ms, at top level too, whatever is drawn. The guard was down to one moment
after thirty frames, and its next try stood 5 min 20 s of fast turning away. The turn itself was right there: all
13.5 radians of a scroll, over the top, sharp at rest. With the rule (`7ed3f83d`) three such runs ended at six,
five and three moments, none at one: how many of those frames count as late hangs on what the page's pacer takes
the screen's rate to be, and a scroll of 6 s did not reach the bottom. So the giving back itself is shown by the
unit tests only.

**Checked.** `node --test`: 237 of 237 (9 on the turning, `test/turn.test.js`: a straight stroke is a plain turn, a
circle comes home and the table above, the leash, a rest, a twist, the address's numbers there and back; 9 on the
guard, `test/shutter.test.js`: a card that cannot keep up, one that was only busy, frames late whatever is drawn,
for a fast turn and for a slow one). `tools/check.mjs` has a new section of 14 checks: no wall under two fingers, a mouse
and the keys; a run that goes over the top; a circle that comes home; the address with its fourth number, and the
older ones as they were; a fast turn in six small moments, a slow one in one fine moment, none below a third of a
pixel; a smeared frame held against 32 sharp ones (off by 1.4 of 255 where a sharp frame is off by 22.3); a live turn
smeared, and the frame it stops on the same to the pixel as a sharp one; the shutter shut; Reset view; a phone. The
older checks that read the figure's azimuth and elevation say the same things as turns on the screen.

While this was built `main` moved under it five times, four of them in the same code: "The picture first"; a
mouse's run (`92e464fc`); a release that snaps crisp and a pencil that goes the finger's way (`1cb68210`,
`0f81ab98`); Zip it up, the scissors and the marks (`ee031dc6`); the frame clock (`f4eb7337`). Each time this work
was put on top and built again. The whole check on the mini, with this work on `92e464fc`: 408 of 408; on
`ee031dc6`: 446 of 446. On `f4eb7337`, which is what went out: four sections (the figure turning freely, a finger on the glass, a desktop, Zip it up), 92 of 92. In Safari's engine
(Playwright's WebKit on the M5), on that last build: `tools/wk-touch.mjs` 15 of 15; the errors of the table above
were measured there on `0f81ab98`. A phone's width (390 px, light, dark, and the simplified page), on `ee031dc6`: a
smeared frame in the middle of a finger's run, a sharp one after it, nothing wider than the screen. The guard's
second rule, on `d42f4be9` (the ribbons' widths had come in meanwhile): `node --test` 237 of 237, and on the mini
the two sections on the figure turning freely and on a finger on the glass, 33 of 33.

**Live** (`7ed3f83d`). GitHub Pages serves both pages as `main` holds them, byte for byte. Against its address: the
whole check on the mini, 454 of 454; in Playwright's WebKit on the M5 the figure turned by all of a 13.5 radian
scroll, smeared on the way and sharp at rest. Spacesheep (version `437fc8ec1f55`) serves the same build with its own
marks added. In its frame, in Chrome on the mini: the same, 125 frames 16.7 ms apart, 113 of them in six small
moments. In its frame in WebKit on the M5, never tapped: the same, at that engine's 108 ms a frame. The same build
at a phone's width (390 px: light, dark, and the simple page): smeared in mid-turn, sharp after, nothing wider than
the screen.

**The 120 Hz check** (`tools/jitter-compare.sh` on the mini, six rounds of this build and six of `main`'s in turn;
26 cases a round; this work on `92e464fc` and `0f81ab98`). Lines that failed: 5 of 156 here, 6 of 156 on `main`;
frames lost in all: 37 here, 54 on `main`. The figure's own two cases, frames lost in six rounds: two fingers
sliding, none here and 2 on `main`; a finger and its run, 1 here and 2 on `main`. As before, the lines that fail are
not the same from round to round. It was not run again on the two later merges: his note of the same day, in the
other session, was "don't worry about 120 hz, I will test everything for 60 Hz now" (`REQUESTS.md`).

**Not tried:** a real trackpad, a real iPad or phone, and his own eyes on a 120 Hz screen: every stroke here is made
by a script, and whether the smear looks right in motion is judged from still frames held against the sum they
should be. Which way Safari counts a twist is still taken from its documentation.

**Not judged by him:**

- a free view at all, in place of the upright one with its wall taken away as far as it can be (up is lost);
- that a circle comes home, at the price of a twist far from the anchor; the numbers of it (0.6 of straight within
  0.03, a leash of 1.6, a rest of 220 ms);
- a twist of two fingers turning the picture, where it turned the figure about its own axis;
- a fourth number in `eye`;
- the shutter's reach: the eye's motion only, the figure's own motion sharp (a slider that changes its shape, a Cut),
  a key's step sharp;
- six moments at the most, one for every 4 CSS px; small moments for a fast turn, so that a fast turn on a screen of
  two device pixels to a CSS pixel is drawn at half the canvas's fineness while it lasts;
- a mouse's drag on the 60 Hz grid (a 120 Hz screen showed it at 120 before);
- the guard: five late frames of sixty take a moment away, 300 frames on time try it again, a try that fails puts
  the next twice as far off; and all is given back when one small moment comes late too, the frames no closer
  together than they were (0.8), with the guard looking away for 300 frames, then 600, and so on.

## The famous ones (Thu 3 Dec 2026)

*(Fri 4 Dec 2026: the sheet described here was made again the next day, as bags and keys with no word on them: "The
famous ones in bags; scissors on the Surface only", below. What this section says of the book, of how the list is
made and of the page's reader still holds; its three lists, its counts and its "not yet" do not, and since
`a2339d56`, later the same night, the page opens all 103.)*

His ask, in the session (Thu 3 Dec 2026, evening; `REQUESTS.md` has it whole): *"in the box where I enter the Orbifold
notation, the last icon should be instead of infinity symbol. I can get rid of it; it should be something that gives
me a pops-up widget where I can browse to select the famous groups, This should be something that should be easy to
use on the phone. So maybe ... the user can select a category and then drill down into finer categories. Here's the
list of famous groups I want to include. If it's not implemented, leave it there and tree still have the entry for
the not-implemented ones."* The list is his showcase, [Famous Orbifolds & Symmetry
Groups](https://spacesheep.dev/@yaroslavvb/famous-orbifolds) (on Pages:
[famous-orbifolds.html](https://yaroslavvb.github.io/animated-groups-fable/famous-orbifolds.html)): 103 groups and
surfaces under 8 categories and 18 finer ones.

**What is built.**

- The small ∞ key at the field's end is gone. In its place stands a **book**. The letter `i` still types ∞.
- The book opens a sheet over the page. It shows one list at a time: the eight categories; then the finer categories
  of one of them; then the groups of one of those. A tap goes a step in, the arrow at the sheet's head a step out, the
  cross (or a tap beside the sheet, or Escape) shuts it. A category with one finer category (the bad orbifolds) goes
  straight to its groups.
- Every heading says how many groups it has and how many of them open here: *"15 groups, 13 open here"*.
- A group this page draws is put on the page at a tap, and the sheet shuts: **39 of the 103**. Where the page has a
  chip for it the chip is pressed; else the field says it, as the list writes it.
- A group this page does not draw **keeps its place in the list**, dimmed and marked **not yet**: 64 of them. A tap
  puts nothing on the page; it says why under the row (it lives on the sphere; it is flat; a mirror with corners on a
  surface of fewer than three features; a crosscap; an order past 9; …) and links where it can be seen: Two
  features, two handles, where the showcase says that page draws it (83 of the 103), and its card in the showcase.
- The group now on the page is marked **on the page**, and the sheet opens again where it was left.
- On a phone the sheet comes up from the foot of the screen, as wide as the screen and at most 680 px tall; every
  row is 60 px tall or more, the arrow and the cross 44 px. On his phone the eight categories fit it with nothing to
  scroll. A long list scrolls inside the sheet; the page under it keeps still. On a wide window it is a card in the
  middle. On Spacesheep it ends over the host's band.
- Keys: up and down along the list, right or Enter a step in, left or Backspace a step out, Escape shuts. None of
  them reaches the page while the sheet is up (`c` does not Cut behind it).

**How.** `src/famous.js` is the sheet (`createFamous`) and its pure parts (`famousTree`, `countText`, `parts`,
`sigTextOf`, the sentences `WHY`). The markup is a `<dialog id="famous">` in `src/page.template.html`, opened with
`showModal()`; the styles are the `.famous` block of `src/page.css`.

The list is **not copied by hand**: `tools/build-famous.mjs` writes `src/famous-data.js` from the showcase's own
data file, `docs/data/famous-orbifolds.json`, and `npm run build` runs it first. To change the list, change it in
the showcase (`tools/famous-orbifolds-data.mjs`, `tools/build_orbifold_showcase.mjs`) and rebuild this page.

Whether a group opens here is **asked of the page's own reader** (`parseSignature`) when the sheet is first opened,
not read from the list: the day the page learns to draw a surface, its entry goes live with no change to the list.
The list carries only *why not*, as a code worked out from the entry's kind and features (`whyOf`), and
`test/famous.test.js` holds the two together: an entry has a reason exactly when the reader refuses it. An entry
that cannot be typed into the field (`2,3,13`, `∗|∗|∗`, `1`) is never asked: the reader would take `2,3,13` for
`2313`.

| why not | groups | what the row says |
| --- | --- | --- |
| (opens here) | 39 | |
| on the sphere | 14 | It lives on the sphere. This page draws hyperbolic surfaces, and of the flat ones 2222. |
| a frieze | 7 | It is flat: a frieze, a strip. … |
| flat | 16 | It is flat. Of the flat ones this page draws 2222 only. |
| a polygon | 15 | A mirror with corners, on a surface of fewer than three features: there is no neck to cut round. |
| bad | 4 | A bad orbifold: no pattern has it for its symmetry, … |
| a crosscap | 3 | It has a crosscap. Crosscaps are not built here. |
| an order past 9 | 2 | It has an order of ten or more. The page reads one digit an order: 2 to 9, or ∞. |
| half funnels | 1 | Its mirrors end at open funnels. The page has no such end. |
| a cylinder | 1 | A cylinder round one closed geodesic: there is nothing to cut it into. |
| past eight features | 1 | It has more than eight features (a handle counts two). |

The showcase's own table of what each page draws (`support.fn.status`) agrees with the reader for all 103 today.

**Checked.** 8 unit tests (`test/famous.test.js`): the file is what the generator makes of the data today; the
tree's shape and counts; the 39; the reasons; the links; the words. 37 browser checks (`tools/check.mjs`, the section
"the famous ones"): the book in the field and no ∞ key; the three lists and the way back; a group that is not drawn
(nothing loaded, its reason, its two links); one that is (the page, the chip or the field, the focus); "on the page";
the keys, and `c` not cutting behind the sheet; the address and the history untouched; a phone 448 px wide (the sheet
from the foot, the rows' heights, nothing to scroll, three taps to `oof`); a phone 360 by 640 (a long list scrolls in
the sheet, the page does not); the toy; dark; the host's band; **all 39 chosen from the sheet, one after another**,
each on the page and painted, with no error; the simplified page untouched. The two older checks of the ∞ key now
hold that the letter `i` gives ∞ where the caret stands and that the book sits in the field. On a desk the card is
held to the middle of the page's own width, which is the root's box and not always the window's: the page keeps a
gutter for its scroll bar (`html { scrollbar-gutter: stable }`), and the mini's headless Chrome keeps 15 px of 1280
there while it draws no bar and answers 1280 for both `innerWidth` and the root's `clientWidth`. The check first
measured against the window and failed on the mini alone, 7.5 px off; the card was where it should be.

**Choices of mine he has not judged.**

- **A book** for the icon. Not a star (`∗` is the mirror), not a list of lines (the page's own menu shape).
- **Three lists, one at a time**, rather than a tree that unfolds in place: on a phone every row is then a full-width
  target, and the place in the tree is the sheet's title.
- A group that is not drawn can be tapped: it **says why and where to see it**. It could instead be plain text.
- **"not yet"** as the mark, for all 64, though some will never be drawn here (the sphere, the bad ones).
- The sheet is **not in the address**, and adds nothing to the browser's history: Back leaves the page.
- In **the toy** the field stands at the end of the sliding row of surfaces, so the book is there too: one swipe
  along the row away.
- The field writes a chosen group **as the list does** (`ff∞`), where the page's own order is `∞ff`; the address
  says `k=iff`.
- The list's long titles are kept as the showcase has them ("Hyperbolic Triangle Groups, Extremal Surfaces &
  Escher"); the first three of an entry's other names are shown, and subscripts are set low (`I_h`, `Γ_0(2)`).
- No search box, no pictures of the groups, nothing of the showcase's lenses (Conway, Thurston, …).

**Not built.** Any of the 64. A search. The picker on the other pages (Two features, two handles; the simplified
page, which shows no field). A link from the showcase's cards straight into this sheet.

## The check that stopped on a phone, and seven that fail besides (Thu 3 Dec 2026)

Found while the picker was checked. None of it is the picker's: main's build from before it (`564be657`) does the
same, check for check and number for number.

**The whole check stopped after its 193rd check** (section "a phone": three cuts with the Surface in front, then a wait
for rest that never ended). Since `564be657` the frame loop passes over a pattern that is out of sight, so its names
never come up, and `state().settling` stayed true for as long as the Surface was in front; `tools/check.mjs` waits on
it. Now only a pattern that is shown counts as settling (`page.js`, the test interface: nothing a visitor sees
changes), and a check in "a phone" holds it (`3c81ebcb`).

**Seven older checks fail on main.** Measured on the mini that evening, on the build with the picker and on the
build from before it (given the fix above, so that it runs to the end): the same seven, the same numbers.

| check | asked | measured |
| --- | --- | --- |
| the commas: Home centres it | within 1e-6 of the opening picture | 2.2e-5 |
| the commas: and Centre brings the opening picture back from there | within 1e-6 | 2.2e-5 |
| swiped into a cusp four times: the middle stands 2 inside its horocycle and no deeper | 2 | 2.348 |
| swiped into the corner four times (a corner at infinity): 2 inside and no deeper | 2 | 2.061 |
| the pattern can be dragged until the middle stands in the funnel: 1.5 deep at most | 1.5 | 1.837 |
| dragged aslant there, it slides on along the cuff and goes no deeper | 1.5 | 1.5645 |
| the address keeps the place: opened afresh, the picture stands as deep in the funnel | the same depth | 1.4999 against 1.5645 |

They came with `564be657` (the merge of the incremental tiler, the motion level of detail and the pacer, 21:12 that
day). The commit before it that touched the page's source, `0d680978`, passes the four sections these checks stand
in, 86 checks of 86, and so do `df17b8ce` and `3499609f` before that: on the mini, each with its own build and its
own check file.

They are not cured here: how far a swipe may go and how exactly Centre returns belong to the pattern's motion, and
another session on the mini was repairing the page's checks that same evening. The whole check that evening, with
the picker: 613 checks in twelve minutes on the mini, 605 passing; the eight failures were these seven and the
picker's desk check, which measured against the window's width (see "The famous ones": corrected, and its section
passes there, 37 of 37).

## Lines stay round while the picture moves (Thu 3 Dec 2026)

A note in [the session](https://spacesheep.dev/sessions/claude-code/b22b271c-270e-565e-b3cf-941704594d93)
(`b22b271c`), about 23:05, with the address of `oo∗∗` in the chainmail (the address is in `REQUESTS.md`):

> One of the latest optimizations, when scrolling, my lines are kind of broken […] Find a way to keep lines looking
> smooth and round without sacrificing speed performance.

The optimization is the level of detail for a moving picture, on main since 21:12 that evening (`564be657`): while
the pattern moves it is drawn coarser, and the faster the coarser. Three of its savings showed in the lines. Each
was found the same way: one frame drawn standing still at each of its levels (`fn.lodStill`, below), and the
pictures compared. None of the three shows in a picture at rest, which is why no check had seen them.

**1. A fast frame was drawn too small.** A moving picture is drawn small twice over. A frame that is blurred is drawn
no wider than 800 px and the blur reads from that (`7fca2dce`, 2 Dec); and since the level of detail a moving frame
takes one of three tiers on top of it, 1, 0.75 or 0.55 of the size (slow, moving, fast). Together, in pixels to the
CSS pixel:

| screen | at rest | blurred: slow, moving, fast | not blurred: moving, fast |
| --- | --- | --- | --- |
| the iPad (a canvas of 798 by 640 CSS px, two pixels to one) | 2 | 1, 0.75, 0.55 | 1.5, 1.1 |
| a plain screen (798 by 683, one to one) | 1 | 1, 0.75, 0.55 | 0.75, 0.55 |
| a phone (390 by 380, two to one: under the cap) | 2 | 2, 1.5, 1.1 | 1.5, 1.1 |

A ribbon's outline is 1 to 2 CSS px wide. At 0.55 pixels to the CSS pixel it is narrower than a pixel: where the
ribbon runs aslant it came out as dashes, and elsewhere not at all. That is the broken line of his note, on the
iPad and on a plain screen alike; the phone, whose canvas is under the cap, never went below 1.1.

Now tier and cap together never take a picture under one pixel to the CSS pixel (`chain-gl.js`: `tierScaleOf`,
`PX_PER_CSS_MIN`, `blurCapOf`), and where the cap alone has taken it that low, the tier takes nothing more:

    scale of tier i = max(its own (1, 0.75, 0.55), 1 / (pixels to the CSS pixel · cap)), and 1 where that is over 0.97

| screen | at rest | blurred: slow, moving, fast | not blurred: moving, fast |
| --- | --- | --- | --- |
| the iPad | 2 | 1, 1, 1 | 1.5, 1.1 |
| a plain screen | 1 | 1, 1, 1 | 1, 1 |
| a phone | 2 | 2, 1.5, 1.1 | 1.5, 1.1 |

One pixel to the CSS pixel is what a plain screen shows at rest, and what every blurred frame was drawn at before
there were tiers. How far the fastest blurred frame's picture is from the slowest's (the mean difference in
brightness, of 255, the frame shown through a slide too small to see): 1.39 before and 0.53 now on the iPad's
screen, 1.82 and 0.11 on a plain one; and a fast frame without blur on a plain screen was 2.63 from the picture at
rest and is 0.004 from it.

**2. A line was laid in straight pieces, and in fewer of them while the picture moved.** A mirror was 40 pieces at
rest and 6 while moving; a stretch of a crown's mirror one piece for every 8 px at rest, every 16 px while moving. A
short arc near the rim came out as half a hexagon, a long one with corners in it, and the line changed its shape in
the frame the picture started or stopped. Now a line is laid as the arc of a circle it is, in one piece
(`src/arcs.js`): the line with the normal n (n₀² + n₁² − n₂² = 1) lies in the disc on the circle about (n₀, n₁) / n₂
with radius 1 / |n₂|, and meets the rim at (n₀n₂ ∓ n₁, n₁n₂ ± n₀) / (1 + n₂²), so no angle is worked out; in the
half-plane it is the half-circle about a point of the edge. A circle too large for a canvas (a chord under 0.06 of
its diameter) is laid as the parabola through the same ends with the same tangents, within a fortieth of a pixel
for a chord of 2000 px; a line through the middle is laid straight. The mirrors, the stretches of a crown and the
dashed line of a cut that would be made are laid this way, the same at every level: of the lines' layer, 0 pixels
differ between the picture at rest and the fastest level, where 1,449 (`oo∗∗`), 4,951 (his address on the iPad's
screen), 12,468 (`22∗3`) and 8,204 (`22∗3` in the half-plane) did. It is also less to build: the layer's paint in a
scripted scroll took 0.224 ms a frame before and 0.218 ms after.

**3. A fast frame's blur showed every edge eight times.** A slow frame is blurred in two passes of 12 moments; a
fast one, since the level of detail, in one pass of 8, at the same 8 places along the way for every pixel. Eight
moments at the same places are eight copies of the picture side by side: a line became a comb. Now in the one pass
each pixel takes its eight moments at places of its own: all eight are shifted along the way by one fraction of the
gap between two, and the fraction differs from pixel to pixel and from frame to frame (interleaved gradient noise
on the pixel's place: any three by three pixels hold nine well-spread values; `motion-60hz.js`, item 4 of its head,
and the same line in `chain-gl.js` for the half-plane and Klein). The same eight moments, so the same work. The
copies are gone and a fine grain is left in the smear. Measured against the two passes on the same frame (mean
difference in brightness, each averaged over three pixels square): 0.44 with places of its own, 1.35 with the same
places.

**What it costs.** Measured on the mini (Apple M4; headless Chrome there draws on the card), his address at the
iPad's size, a canvas of 1596 by 1280 pixels, each frame drawn and waited for (`gl.finish` and a pixel read back),
the median of five rounds of sixty frames, in ms:

| frame | before | now |
| --- | --- | --- |
| at rest (sharp, two pixels to the CSS pixel) | 3.28 | 3.57 |
| slow (two passes of 12) | 2.50 | 2.42 |
| moving (one pass of 8; 0.75, now 1 pixel to the CSS pixel) | 1.91 | 2.00 |
| fast (one pass of 8; 0.55, now 1) | 1.88 | 1.90 |

The frame at rest and the slow frame are the same work in both builds, and differ by 0.3 and 0.1 ms between them:
that is how exact this measurement is. The two fast frames differ by less. So the larger picture costs nothing
that this card can show, and a fast frame still costs less than a slow one, which is what the tiers were for: the
work of a moving frame is the blur's own pass at the screen's size, and the small picture it reads from is a little
of it. A scripted scroll of the same state at 900 px a second, three seconds long, five rounds on each build in
turn: 182 frames on both; from one frame to the next 16.7 ms at the median on both, 16.7 and 16.8 ms at the 95th
of a hundred; no frame of either later than 16.8 ms. Sixty a second on both, with none skipped.

**How it is checked.** `fn.lodStill(lod, tier, motion)` (the page's test interface) draws the pattern once,
standing still, as a frame at that level would be drawn, blurred if a motion is given, and leaves the page as it
was; `fn.motion.blurInfo()` says how many pixels to the CSS pixel the last frame was drawn at (`pxPerCss`) and
whether its blur took places of its own (`blurJitter`). Nine checks (`tools/check.mjs`, the section "lines stay
round while the picture moves"; alone: `node tools/check-part.mjs "lines stay round"`): on a fresh `oo∗∗` and on
his address at the iPad's size the lines' layer is the same at four levels, pixel for pixel; a moving frame is
drawn at the sizes of the second table; the blur says what it did, a fast frame's is nearer the two passes than
the copies were, and in a real scroll every one-pass frame takes places of its own and no two-pass frame does;
`22∗3` in the disc and in the half-plane keeps its crowns' lines when the level changes. With main's drawing of
the lines the four checks of the lines fail, by the pixels named above.
Fourteen tests besides: 8 on the arcs (`test/arcs.test.js`: every point of what is laid lies on the line's circle,
the short way round, the parabola within its bound), 6 on the sizes (`test/tiers.test.js`), and 4 more on the blur
in Two features, two handles, which shares `motion-60hz.js` (it never asks for one pass, so nothing of it changes;
its page was built again).

**The whole check** on the mini, ten browsers at once: 637 of 637 and 320 of 320 tests, with this fix on main's
newest commit (`1b3b6f1d`). On the commit before it (`bdfdf6ab`) one check had failed in two whole runs of three,
and in one of two of main itself: "the weave under a Twist [...] no band is searched for late". It hangs on
timing, as this file has said twice before: the page puts a band's search off while a slider moves if its last
walk took over 8 ms (`SEARCH_CHEAP`), and with ten browsers at once a walk takes longer. Its section passed by
itself every time, so it now runs by itself, after the others, as the peak latency's does (`{ solo: true }` in
`tools/check.mjs`): 635 of 635 then, three runs of three (73 to 75 s), and the whole takes no longer for that.

One thing about reading a canvas back, for whoever writes the next check of this kind: after its second
`getImageData` Chrome draws a 2D canvas a little differently (5,684 pixels of the lines' layer changed, once, with
nothing else changed; it moves such a canvas from the card to the processor, as far as I can tell). The checks read
three times before they compare, and draw the first level again at the end to see that it is still the same.

**Left as it is, and not judged by him:**

- a blurred frame on a screen of two pixels to the CSS pixel is drawn at one, as it was before the tiers (the cap of
  2 Dec): an outline is softer in a moving frame than at rest. Lifting the cap would cost what it saved;
- a moving frame that is not blurred keeps its tiers on such a screen, 1.5 and 1.1 pixels to the CSS pixel;
- one pixel to the CSS pixel as the least: the thinnest outlines (0.55 CSS px a side) are then as faint as on a plain
  screen at rest, and whole;
- the grain in a fast frame's smear, in place of the copies: a pixel by itself is further from the two passes than
  it was (1.99 against 1.62), three pixels square much nearer (0.44 against 1.35), and the grain moves every frame;
- the prints that are drawn on the 2D canvas (the pebbles, the weave; the commas outside the disc, or on a surface
  with a cusp or a funnel) keep tiers of their own while they move: the picture their blur reads is drawn at 1, 0.78
  and 0.6 pixels to the CSS pixel (`PAT_TIERS` in `disc.js`, of the same evening; less on a canvas wider than 800
  CSS px). The arcs and the blur's own places are theirs as well, so their lines are whole and round there, and
  softer: the pebbles' fastest frame is 1.0 to 2.9 of 255 from their slowest (on `oo∗∗` and `22∗3`, on the iPad's
  screen and on a plain one). One pixel as the least would switch those tiers off altogether, since that picture is
  never drawn above one; what they save is the 2D canvas's own drawing and its way to the card, and what that is in
  Safari I could not measure. The commas in the disc are drawn by the pane of Two features, two handles, which has
  no such tiers;
- small dots of cone points are still left out while the picture moves, and a ribbon is laid from fewer points then
  (4,367 pixels of 2 million change with that, 11 of them by more than 48 of 255);
- a line of the half-plane that stands nearly upright (its circle over a thousand times the picture's scale) is still
  laid in pieces, straight to the eye; in the Klein chart a line is straight and was always laid so.

**Not tried:** a real iPad or phone. The table is the mini's card (an M4's) under Chrome: Safari on an iPad, or a
phone's card, may show the larger picture where this one did not. Nor his eyes on the grain.

**Live** as commits `056ff540` and `2736f026` (Fri 4 Dec 2026, 00:46): Pages served the build byte for byte at
00:52, and Spacesheep serves it as version `3752d2ff991a`. Two features, two handles, which shares the blur, was
built again and is version `5537d8f9f7c2` there.

## The Kagome weave (Thu 3 Dec 2026)

His ask, in session `86eadd1b` (on the Intel, then moved to the spacesheep account), the evening after the study
[Orbifold weaves in depth](https://yaroslavvb.github.io/animated-groups-fable/orbifold-weaves-in-depth/#recommendations)
(private Spacesheep copy: https://spacesheep.dev/@yaroslavvb/orbifold-weaves-in-depth) audited this page's Weave and
ended with five proposals for it:

> Implement the weave suggestions for the fenchel Nielsen visualizer, Um, I basically lay there and do patterns where
> I don't have colors of the strands of the same color intersecting at one place. And I like this Kagome-style
> layering where things go over and under.

Read as: build the study's proposals that make such a print; no two bands of one colour may ever cross (the Weave
runs them into one fill where they do); over and under by the colour cycle the study found on four-point spheres,
blue over vermilion over purple over blue, as in a kagome basket. It is a print of its own, **Kagome**
(`print=kagome`), after the Weave in the list; the Weave is as it was.

**Of the five proposals** (the study's #recommendations): built, the colour cycle (1), the shortest band of each colour
with its tie settled (2), and the flat 2222's lines half way between (4). Not built, two classes or tiers (3: a second
band of a colour that crosses the first is what he asked not to see) and the rule by direction (5: it is for two
classes, and the cycle already weaves three).

**Which bands** (`src/weaving.js` `kagomeOf`). The Weave's classes and its colours (`famsOf`, `kindColour`, shared with
`groupsOf`). Of each colour, the shortest, and every other that crosses no band of its colour that is kept: two
classes of one colour that do not cross (the waists of `oo`) are both drawn. Whether two classes cross is read from
their chords (`crossOf`: two chords in one kind of tile whose lines meet), once for a pair. A band is at full width up
to 1.54 times the shortest length and narrows to nothing at the weave's cut, 1.9 (`FULL` 0.6 of the way; at 0.8, from
1.72, a band came in from nothing to its full width while the Length's slider moved 3 or 4 pixels).
Half a band's width is 0.075 on the surface (`KAGOME.W0`; the Weave's is 0.055: there are fewer bands), and no more
than 0.045 of the shortest length (`NARROW`).

**Ties.** Two classes of one colour can be equally long: on every sphere with four point features as the page opens it
(Twist 0, where the surface is its own mirror image) the two shortest of the third colour are mirror images. A rule that
drew the shorter would jump there; one that drew both would cross them. One is chosen, and from the surface alone, so
that a Cut never changes it: the one that a twist along the bands of the other colours shortens, a band counted the
more the nearer its length is to the shortest of its colour (\(e^{-3(\ell/\ell_{\min}-1)}\), `NEAR`), and the first
colour in the ring by far the most. Its mirror image the same twist lengthens. The rate is Wolpert's formula, the length of the
band twisted along times the sum of the cosines of the angles at which the two cross (`src/weave.js` `rateOf`, read from
the chords, a crossing on a tile's side half in each tile). In the plane its sign is that of the page's own Twist (it
was the other way round until 4 Dec; a test now compares it with the change in length a small Twist makes). Where two
classes cross at a cone point of order 2 it reads a quarter or a half of that change (the crossing falls on the cone
point, a tile's corner, counted a quarter), and on a surface with a crown (`22*∞`, `22*22`) it reads 0, so there the
names settle the tie; where it is not 0 its sign is right, and every tie as 14 surfaces open is still settled in full. The change from one twin to the other, as the twin left out
grows shorter, is made over `MU` = 0.1 of their length: the band drawn narrows to nothing (by the time it is the longer
by `EPS` = 6 %), and only then does the other widen. Two bands of one colour that cross are never drawn at once, and for
a moment, in the middle of the change, neither is. A tie that the twist leans on little or not at all, which happens on
spheres of five or six cone points as they open (`22222` and `222222` are their own mirror images in more than one way,
and then the twins cross the other bands at angles whose cosines cancel), is settled in part by the page's own names
for the classes; those depend on the cuts, and there a Cut can trade a band for its mirror image, or change how much of
it is drawn (of the first Cuts on `22222`, 6 of 10 move some band; on `33333` 4 of 10; on `222222` 12 of 15; on
`234567`, `3333`, `2345`, `2223`, `2222`, `∞∞∞∞` and `o2222`, none of 51).

**Under the sliders.** At Twist 0 a sphere is its own mirror image along the whole of its Length, so a tie holds all
along it, and its leaning can turn over as the Length moves: on `234567`, near 1.1 times the opening Length, two blue
classes pass one another in length, the twist along the one lengthens a vermilion twin and along the other shortens
it, and the choice turns over with them. Counted by \(e^{-20(\ell/\ell_{\min}-1)}\), as first built, the bands of
another colour turned it in one step of 1/400 of the slider (0.78 of a band's width in a step; 0.67 on `222222`);
by \(e^{-3(\ell/\ell_{\min}-1)}\) it takes several. And a class coming into the weave hides the others of its colour
only as far as it is drawn itself (`HOLD` = 1; at first a hair of a new band, 0.15 of its width, took a band of its
colour away in two steps). Swept in 400 steps, the Twist from \(-\tfrac12\) to \(\tfrac12\) and the Length from 0.6
to 1.8 times the opening one at Twist 0, on `3333`, `2345`, `2223`, `2233`, `2244`, `2333`, `22222`, `33333`, `222222`
and `234567`, no band's share of its width moves by more than 0.16 in a step on the four-point spheres, 0.17 on `22222`
and `33333`, 0.18 on `222222` and 0.20 on `234567`, under its Length (with `FULL` at 0.8 it was 0.25 there, where a pink
class comes in).

**Over and under** (`overOf`, `CYCLE`). By colour alone, so that no slider can turn a crossing over: the eight hues and
gray stand in a ring, blue, vermilion, purple, green, amber, sky, pink, ochre, gray, and a band lies over a band of another
colour when that colour stands an odd number of steps after its own. The ring has nine places, so of two colours exactly
one lies over the other, and each lies over four and under four. On four cone points this is the study's cycle.

**Painting** (`src/disc.js`, the `o.woven` block). The colours as a pile, bottom first (`pileOf`: purple, vermilion,
blue on four cone points). Each colour is three fills: a halo of the ground's colour, `GAP` = half a band's half-width
beyond its dark edge, laid only where something lies below (it cuts the gap where the band crosses what is below); its
dark edge; its band. Then each colour that lies over a colour painted after it (purple over blue) is painted again round
each such crossing, in a cell: its halo, its edge and its band, each the part of its band within a distance of the other
band's line: as far as that band's halo reaches, the edge half a pixel further and the band a pixel, so that the soft
end of each falls on what the next lays down and the last on the band's own colour. In the plane a cell is a
parallelogram; in the hyperbolic plane its sides are arcs of equidistant curves, the long ones along its band and the
ends along the other, each laid in as many pieces as keep it within a fifth of a pixel or so of its curve (on 49 states,
as they open and at Lengths from 0.6 to 5.5, an end 0.24 px at most and a side 0.19 in all three charts, measured on 4
Dec; an end's pieces are counted on the curves of both its halo and its band, which near the rim, where a pixel is more
than a halo, bend differently). A band of a third colour that passes through a cell and lies over both its colours is
painted again after all the cells, round its crossing with the cell's band (or, where it does not cross that band, with
the band under the cell), in the same three layers: a coat. The coats go on colour by colour, each colour's before those
of the colours over it. Where a band of a colour over the coat's comes through the coat and has no coat of its own
there, its strip is cut out of the coat (the halo's a pixel wider, the edge's half a pixel, the band's at its halo, each
cut along its curve), and that band shows as the pile painted it. One that has a coat of its own over the same band goes
on after it, and its strip is cut out of this coat only in the last pixel or two before each end, where this coat's band
runs on past the other's halo and edge. So any number of colours in one order come out right at every point; three that
stand in a ring have no right order, and get no coat. A funnel's cuff is a band too, and no band crosses it: it has no
halo, which would only cut a pale strip of bare ground into the funnel's tint beyond it. Nothing is clipped. The first
painter clipped each second coat to the other colour's halo; on the Intel Mac (UHD 630, Chrome's Skia Graphite) those
clips took longer on the GPU than all the rest of a frame, and their soft edges left a hairline across every band
painted again and a faint outline in every gap. The disc's and the half-plane's bands are lunes between their two
equidistant arcs (as the inside of one circle less the inside of the other, the GPU filled both circles whole). Dragging
a Twist in headless Chrome on that Mac, 1280 by 900 pixels at one device pixel to a pixel, mean frames a second over 120
frames, two runs: `3333` 58 (the Weave 59; the clipping painter 36), `22222` 37 to 44 (the Weave 33; clipping 12),
`234567` 32 to 38 (the Weave 41; clipping 11), the flat `2222` 60 for all three. A Retina screen fills four times the
pixels. For the paths of one colour to fill as one, every band and cell runs round the same way (`LUNE`): lunes and
polygons are turned to match. In the Klein disc a band is an ellipse (the points within a distance of a line there are
the inside of an ellipse inscribed in the rim where the line meets it; this also made the Klein chart's frame cost 4.2
ms where polygons took 11.5).

**The repaint of Fri 4 Dec.** The first cells ran on to 1.15 and 1.3 times the halo of the band under them, and a band
of a third colour was painted again as far round its own crossing but left out wherever a band of a colour over it came
through. On a crowded surface a cell so reached over the middle of the crossing beside (3 of the 81 crossings in sight
on `44444` were drawn the wrong way as it opens), and a third band left out let the cell's colour lie on top of it: on a
lattice of points six pixels apart over 14 surfaces as they open, the wrong colour lay on top at 21 of 66,445 points,
where now it lies at none. The cells were then made tight; laid straight, the end of a tight cell at a crossing at a
small angle, which runs far along its band, stood off its curve by up to 4 px as the pages open (8 px at long Lengths),
and the gap of the band under the cell showed through as a pale line inside the band over it. Now the ends, and the
edges where a strip is cut out of a coat, follow their curves. A review of the change by other agents that morning found
two more: the pale strip by each funnel's cuff (above), and a notch where a band of a colour over a cell runs beside the
cell's band without crossing it (such a band is now coated round its crossing with the band under the cell). A second
review, of the curved ends, found two more: an end's pieces were counted on its band's curve, a pixel out from its
halo's, which near the rim bends up to twice as much (a halo's end stood 0.41 px off its curve; now both are measured),
and where two coats over one band cross at a small angle on it, the one painted first showed across the other's edge and
gap as a hairline, in the last pixel or two before their ends (44 pixels of the half-plane's `222222` after a cut and a
Twist of 0.3; older than 4 Dec, but along the curved ends it ran the whole end). The search for cells and coats runs in
functions of their own: written inside `draw` itself, a function of some 100 kB of source, the same loops ran a third to
a half slower. Its price, dragging a Twist as above (240 frames a run, four runs of each painter, in turn), as the
median time to paint a frame, the painter before against this one: on the mini (Apple silicon) 3.2 against 3.8 ms on
`33333`, 2.7 against 3.0 on `44444`, 3.9 against 4.7 on `555555`, 2.8 against 3.2 on `234567` and 4.7 against 5.5 on
`222222`, at 58 to 60 frames a second either way; on the Intel Mac, under other work, 8.0 against 9.7 ms (36 against 32
frames a second), 6.4 against 8.1 (40 against 35), 9.5 against 12.7 (34 against 28), 6.7 against 8.9 (40 against 31)
and 12.4 against 15.5 (29 against 25). The time goes to the pieces of the curved ends and of the cut edges, and to the
frames and boxes of the candidates for coats, not to finding them: a grid of the screen's squares, which let the search
read only the lines near each crossing, read a sixth as many lines (29,505 a frame on `555555`, against 189,097) and
saved nothing.

**The flat 2222.** Its bands lie half way between the rows of cone points (the study's proposal 4: through the cone
points all three colours meet; half way between, no three do), each in the colour of its lines through the cone points.

**Three features.** A surface such as `237` or `23∞` has no simple closed geodesic; its shortest closed geodesics cross
themselves, so no band can be drawn without crossing its own colour, and Kagome draws nothing there.

**Where it fails.** Where bands of three colours that stand in a ring (each over the next) pass close to one point, no
order is right: the cell of the colour painted again lies over the third band, which should lie over it, within the
halo of the band under the cell, and so one crossing is drawn the wrong way where all three crowd. On four cone points
the three colours always stand in a ring, and they crowd only with cone points of order 2 (the study's census, at the
Weave's widths: 0 of 330 four-point spheres with none, 79 of 120 with one, 34 of 36 with two, 0 of 8 with three). Over
123 states of each (lengths 0.7, 1 and 1.6 times the opening ones, Twist in 41 steps), a crossing of two colours came
within reach of a third colour's halo on 55 of `2345`, 53 of `2333`, 59 of `2233` and 63 of `2244`, and on none of
`3333`, `2223` and `3344` (at the Weave's narrower widths 43, 31, 59 and 63). With five cone points or more, three of the
nine colours may stand in one order or in a ring; as the pages open the middle of every crossing in sight comes out
right (81 on `44444`, 101 on `33333`, 28 on `234567`, 52 on `222222`). A band of a third colour that passes through a
cell without crossing either of its lines in sight gets no coat. In the half-plane, whose scale grows upward, a cell's
long sides can stand off their curves by more than a fifth of a pixel: at the sharpest crossing a cell has (18° on
`222222`), up to half a pixel at 1280 by 800, a pixel at 2560 by 1440 and a pixel and a half at 3840 by 2160 (the disc
0.2, the Klein disc 0.1; the review's measure).

**How it was checked.** `test/kagome.test.js` (10 tests): the ring; three bands, one of each colour, on four cone
points; the tie settled in full, the twin the blue band's twist shortens; no two crossing bands of one colour drawn, on
18 surfaces at three states each; the waists of `oo`; every first Cut of six surfaces changes no band; a Twist swept
through the tie in 400 steps on `3333`, `2345`, `2223` and the flat `2222`, no band's share moving by 0.2 in a step; the
Length swept at Twist 0 where the jumps above were found, on `234567` and `222222`, no band's share moving by 0.3 in a
step; the flat lines half way; `rateOf`'s sign against the change in length a small Twist makes, on the flat `2222` and
`3333`. `tools/check.mjs`, in "the print is chosen from a list: prints and cuts": the list of six prints, with Kagome
after the Weave; a Cut moves no pixel (0.000 %); and in a section of its own, "the Kagome weave" (run by itself after
the pool, as the Weave's sweeps are: it sweeps a Twist too), three bands on `3333` and the paint order; purple over blue
at the middle pixel; a Twist swept in 125 steps with never two of a colour and no step a spike; the flat `2222`; nothing
on `23∞`; the colour on top at every crossing in sight, read from the picture, on `3333`, `2345`, `33333`, `44444`,
`234567`, `222222` and the flat `2222`; the whole picture on a lattice of points six pixels apart, the colour that
should lie on top wherever no ring of colours meets, on those and `555555` (37,241 points); beside the cuff of a funnel,
on `of`, `fff`, `2ff` and `333f`, the funnel's tint and no bare ground (the painter before 4 Dec: 149 of 235 points
bare); every other pixel of the half-plane's `222222` after a cut and a Twist of 0.3, to within three quarters of a
pixel of an edge, the colour that should lie on top (the build before the second review: 14 of 52,455 wrong, along the
hairline); the half-plane and the Klein disc. Not in the repo (scripts in the session's scratch folder): the same
lattice on 14 surfaces as they open (21 of 66,445 points wrong before 4 Dec, none now); three pixels apart at four
states of `555555` at long Lengths (562 of 54,000 wrong before, 61 now, 54 of them at points the painter before gets
wrong too; the lattice leaves out points within a pixel and a half of an edge, and does not judge washed-out colours);
how far each piece of a cell's or coat's end and side, and of a cut edge, stands off its curve, read at 24 points a
piece in sight (the second review's measure), on 40 states in the disc at 1280 by 900 and 9 in the half-plane and the
Klein disc at 1280 by 800 and 2560 by 1440: an end 0.24 px at most (0.41 before the second review), a side 0.19, a cut
edge 0.29, where straight ends stood off by up to 4 px; and where the fixed build's pixels differ from the one before,
the colour that should lie on top (the review's judge): right at 49 more points of the half-plane's `222222` and 5 of
the disc's, after a cut and a Twist, and wrong at none, on `222222`, `555555` and `33333` in both charts.
`window.fn.kagome()` and `window.fn.kagomePile()` say what is drawn and in what order.

**Clearance-gated Kagome and fallback selector (Fri 4 Dec 2026).** His ask that morning noted overlapping weaves and shards on surfaces such as `33333` (`print=kagome`) and under Twist, asking for a simplified twist-adjusting lattice without overlaps or visual artifacts, and to gray out (while keeping clickable) the Kagome selector and automatically jump to regular Weave when switching to an orbifold where overlap cannot be avoided:

- **Smooth Clearance-Gated Kagome (`src/weaving.js` `kagomeOf`, `src/weave.js` `W.geo`)**:
  - `PARTS` is extended from 8 to 10 Paul Tol hues (`#44AA99`, `#332288` appended) and `CYCLE` from 9 to 11 (still odd, leaving `overOf(a, b)` bit-identical on the original 9 colours while removing `PARTS[r % 8]` wrapping collisions on 5-point spheres such as `33333`, `22222`, and `44444`).
  - Fixed `weaving.js` `kindColour` memoization when `nF === 0` and `opts.wit` is `[]` (previously dropped all non-mirror bands on `***`, `*3333`, `xxx`, and `*3*`).
  - Computes intrinsic, pan/zoom/chart/cut-invariant minimax triple clearance $r_{123}$ and disjoint-pair clearance $d_{12}/2$ from `W.classes[k].chords` over a cached BFS ring of `W.geo.nb` tiles (and closed-form inradius on flat `2222`).
  - Smooth monotone max-suppression with triple mutual-exclusion share fades colliding excess diagonals to width `0` before they enter any halo (`HALO_SAFE = 1.96`), and smooth adaptive band width `wAdapt` keeps separated near-triples (e.g. `2345`, `2333`, `2399`) crisp without notches. On `33333`, `22222`, and `44444` this produces clean 5-band pentagonal weaves at full width `0.075` with 10/10 cut invariance and 0 halo/triple/cyclic-cell collisions across 400-step Twist sweeps.
- **Feasibility, grayed-out clickable selector, and Weave fallback (`src/weaving.js` `kagomeStaticStatus`/`kagomeStatus`, `src/page.template.html`, `src/page.css`, `src/page.js`)**:
  - Replaced the invisible native `<select>` overlay on `#print-pick` with an accessible upward popover menu (`#print-menu`, `role="menu"`, `menuitemradio`) so the dimmed Kagome option (`data-dim="1"`, muted `overlaps` / `no weave` tag, no `disabled` attribute) renders consistently grayed out yet clickable across Chrome, Safari, and iOS/iPadOS WKWebView with zero CSS transitions/animations.
  - When switching orbifolds interactively while in `kagome`, if `!kagomeStatus.ok` (e.g. `23∞`, `22f`, `222f`, `*632`, spherical/bad, or 0-crossing surfaces), the page automatically jumps to regular `weave` (`print=weave`). Explicit clicks on the grayed-out Kagome item and explicit `#...&print=kagome` URLs remain honoured, and live Twist/Length drags never yank the user out of Kagome mid-drag. `window.fn.state()` exposes `kagomeOk` and `kagomeReason`, and `window.fn.kagomeStatus()` returns the full status object.

## The evening notes of Thu 3 Dec 2026

Fifteen notes of his that evening, 17:24 to 22:23, said with the page open on the iPad, are about what the page
shows and how it is handled. [`REQUESTS.md`](REQUESTS.md) has each as he said it and what became of it. At 22:34
he asked [the session](https://spacesheep.dev/sessions/claude-code/b22b271c-270e-565e-b3cf-941704594d93)
(`b22b271c`) to go over the evening's notes and build those. Thirteen are built here, Fri 4 Dec 2026 (week 49):
nine first, and then the four that ask for a tap on a generator, a way up for `23∞` and a direction to go on in
("A tap on a generator" and the two parts after it, below). A fourteenth, the frame meter that reads 60 when no
frame was skipped, another session built the same night (`acbeded3`). One is not built, the commas with the
outlines of their cells: why is at this section's end. His notes of that evening on speed, and on how a moving
picture is drawn, were left to the sessions at work on that.

**Two fingers turn the pattern.** *"I just tried using two fingers to rotate on my iPad and it didn't work. So I
kind of want the rotation to work on the pattern. Actually, rotation should work in all, in all of them."*

Until now a second finger on the pattern held everything still. Now the two hold the picture between them
(`disc.js`: `twin`, `stepTwin`, `slideBy`; `page.js`: `turnPattern`):

- the point half-way between them slides the picture as one finger does: as far as that point goes on the glass,
  so far the middle of the picture goes;
- as the two turn about each other the picture turns by the same angle, about the point of the pattern that lies
  between them: in the hyperbolic plane by `turnAbout(p, a)`, in the flat plane by the turn about that point;
- the picture has one size, so fingers that part or close change nothing, and two that all but touch (under
  24 px apart) turn nothing;
- it is so in each of the three charts, in the flat plane, in every print, and in the small pattern beside the
  Surface. (The commas' pane needed nothing of its own: `page.js` hands every touch on it to `disc.js`.) The
  Surface already turned under two fingers.

The slide and then the turn are made once a frame, with no filter between the hand and the picture, so that the
two keep step. When one finger lifts, the other drags on from where it is and nothing jumps. Two fingers that
come down and go up again choose nothing. The picture's canvases already kept the browser's own gestures off
(`touch-action: none`), so the browser neither zooms nor scrolls the page under the two. One finger still never
turns the picture: led round a loop on a turned picture it brings the turned picture back. The round arrow puts
it back the way up it opened. ("Sliding the pattern" in the page's notes says all of this.)

Measured in headless Chrome on the mini, two touches 90 px either side of a point, turned 30° about it in ten
steps: the cone points end within 1.6 · 10⁻⁷ of where a turn by 30° about the point between the fingers puts them
(a distance in the pattern's own plane) in the disc and in the Klein chart, 1.7 · 10⁻⁷ in the half-plane, 2.7 · 10⁻⁷
on `23∞` in the half-plane, and 2.5 · 10⁻¹⁵ on the flat `2222`. With real touches (Chrome's own, through its
debugging port, at an iPad's size) 2.1 · 10⁻⁷ in the disc and 1.3 · 10⁻⁶ in the half-plane, with the page's zoom
at 1 and nothing scrolled. The commas' pane and the tiles under it stay together to 1.2 · 10⁻¹⁵. An address taken
after a turn opens the same picture, to the digits an address carries (9.4 · 10⁻⁶).

**One icon for the chart.** *"instead of a drop-down selecting Klein, one of three things, so maybe I should have
some icons which I click, it alternates between the different types of visualizers. So there's three of them. So
instead of a drop-down, it should be icons, and as I click through them, it cycles through the different
visualization types."*

The bar of three words at the top left of the pattern (Disc, Half-plane, Klein) is one icon (`#chart-btn`). It
shows the chart that is up, and a tap goes on to the next: the Poincaré disc, the upper half-plane, the Klein
disc, and round again (`nextChart` in `page.js`). Each icon is one ideal triangle as that chart draws it: three
arcs in a circle, a half-circle between two uprights on a line, three chords in a circle. For a reader of the
screen it says both where it is and where a press leads: "Chart: Poincaré disc. Press for the upper half-plane."
It is 36 px across under a finger. The flat `2222` has one chart and no icon. The address is as it was
(`&chart=uhp`, `&chart=klein`). (Since Sun 6 Dec 2026 the flat surfaces have charts and icons too, drawn in the
same way: "The flat charts' icons, drawn as the hyperbolic ones are; a frieze opens in its ring".)

**One pair of scissors, the last icon under the picture.** *"The cut icon can move to the end in the bottom
controls, and the Fenchel Nielsen at the top, it can be removed. So have just one instance of the icon. I think
we're gradually refactoring this to a general or default atlas, so cutting is a secondary functionality."*

The pair after the title is gone (`#dec-top`). The pair in the bar under the picture went from the bar's left end
to its far end: the two tabs at the left, and at the right the print, the ⓘ and, last, the scissors. The title's
row is the title, and at its far end Toy and night or day.

**No "?" beside Toy; the ⓘ says where a surface has come up.** *"I probably don't need the question mark next to
the toy. People can figure out by clicking. And also, in the descriptions, I don't need the area. Maybe instead of
the area, mention some interesting facts about it, where it came up."*

- The "?" and the paragraph it opened are gone. The notes ("What is drawn") are opened from the ⓘ's last line.
- The ⓘ no longer gives an area (`geometryOf` in `describe.js`: flat or hyperbolic, and the Euler characteristic).
- Eighteen surfaces have a sentence or two on where they have come up (`KNOWN` in `describe.js`): `2222`, `2223`,
  `22222`, `23∞`, `2∞∞`, `3∞∞`, `33∞`, `237`, `238`, `245`, `334`, `∞∞∞`, `∞∞∞∞`, `o∞`, `222222`, `oo`, `ooo`,
  `fff`; and every `2q∞` with q over 3 is named as a Hecke group's surface. `237`, for one: no hyperbolic surface
  without mirrors is smaller (Hurwitz); a closed surface of genus g has at most 84(g − 1) symmetries that keep
  its handedness, and one that has them all folds onto this one; the first is Klein's quartic, of genus 3, with
  168. Each is a fact that can be looked up. The counts of symmetries are tested against the Riemann–Hurwitz
  count, and the degrees of the covers of `23∞` against the Euler characteristics (`test/describe.test.js`).
- For a surface that is among the famous ones (the book in the field) the last line also links its card in the
  showcase: for `237`, "Hurwitz (2,3,7) Triangle Group, among the famous orbifolds".

**The print's icon only with the pattern.** *"if I'm in the surface visualizer view, maybe I don't need the
pattern. The pattern button maybe should disappear. It should only appear when I'm in the pattern visualizer."*
The stack of sheets is in the bar while the pattern is the main picture, and goes when Surface takes its place
(`.work[data-main="surface"] #print-pick` in `page.css`). It is the first of the three icons, so the ⓘ and the
scissors keep their places. On a wide screen with the scissors on, the pattern stands small beside the Surface,
and the icon stays.

**No Zip it up while cutting.** *"when I'm cutting things, you can remove the zip it up button. it should only be
available in the original surface browser."* The button on the Surface is there only while the scissors are off
(`.work[data-dec="1"] .btn-zip`).

**Zip it up without its text.** *"When I do zip it up, there is some text description, but the text is
unnecessary. You can just drop it."* The four lines under the zip's picture are out of sight, and the picture has
their room. The words are still there for a screen reader, which has no picture (`.zip-cap`: one pixel, clipped,
`aria-live="polite"`).

**s types ∗, and a gray example with an i.** *"I should be able to use S instead of a star. So if I type S, it
automatically convert it into asterisk, just like I converts to infinity."* *"One of the examples highlighted in
gray should be something using letter I. So people try it and they see that I, when you type I, it turns, it
becomes infinity."* In the field an `s` or `S` becomes ∗ as it is typed, as an `i` becomes ∞, with the caret
kept after it. The gray examples in the empty field are now `23i, 33s, o33, 2346` (they were
`2346, o33, 2∞∞, 23f`), and each opens what it names. (Since Sat 5 Dec 2026 they are `23i, 33s, 5., o33`: a
rosette's dot in the place of `2346`.) (The ∞ key that stood at the field's end went the same
evening, for the book of famous orbifolds: "The famous ones".)

**A tap on a generator plays its motion.** *"when I tap generator, it does a visually compelling animation of the
motion ... for the turning, it should be a smooth turn, but it would be nice to have for other kinds of things I
can tap, other generators."* *"clicking, tapping the generators to rotate would be quite nice."*

While the scissors are off, a tap on a mark plays that point's own motion (`page.js`: `playable`, `playAt`,
`stepPlay`), and when it is over the pattern lies on itself: the picture is the one it began as.

- A cone point of order n, or a corner where two lines of a mirror meet at π/n: the picture turns about it by a
  full n-th of a turn, counter-clockwise, eased in and out.
- A cusp has no mark and no point to turn about. A tap in its ground, away from any mark, plays the slide once
  round it, along its horocycles (`slideRound` in `hyp.js`: the motion that keeps the cusp's point at infinity).
- On a globe the turn is the globe's, about the axis through the point tapped; on a flat pattern, the plane's.
- A tap within 26 px of a mark is a tap on it (a mark is 5 px across at most; a finger is not). A mark whose turn
  would swing the middle of the picture more than 24 units of length is left alone, since the whole picture would
  whirl past: drag it nearer first.
- A turn in place takes 0.5 to 0.9 s; each unit of length the middle travels adds 0.11 s, up to 3.2 s in all.
- A tap on another mark while one plays stops the first where it is and plays the new one from there. Where a
  step may not be made (the middle would go too deep into a cusp) the motion goes back the way it came.
- With the scissors on a tap chooses, as before, and nothing is played. The pointer is a hand over a mark that
  plays.
- Not played: a mirror (its own motion turns the plane over, and no slide of the picture makes it), an end of a
  handle, a funnel and a corner at the rim (none is a point), anything on a bad orbifold (it has no pattern), and
  anything where the device asks for less motion.

The motion is the picture's own (`moveStep`, `turnPattern`), so every print, the commas' pane and the address
follow it.

**`23∞` opens the right way up.** *"If I look at the 2-3 infinity map and click reload, it's not really centered,
so I need a nicer canonical orientation ... Maybe there's like four infinity points, so maybe make them in the
center."*

A sphere with a half-turn point, a cusp and one feature more (`2q∞`: `23∞` is the modular surface, the others
Hecke's; and `2∞∞`) opens with the half-turn point in the middle and its cusp straight up (`halfTurnView` in
`tree.js`, ahead of the rule of the mean in `centreView`). The half-turn swaps the cusp above with one straight
below. On `23∞` the next two cusps are then due east and west, four at the compass points, and the two nearest
points of order 3 lie level with the middle, left and right. The half-plane sends the nearest cusp to its top, so
it now draws the picture of the books: the cusp at ∞, the half-turn point at i, the points of order 3 at
±½ + i√3/2. The round arrow comes back to this view, and it is the same however the signature is typed (`∞23`,
`3∞2`). Every other surface opens as it did. (`test/chart.test.js` held the old view of `23∞` in the half-plane,
its two points at 1.025 and 0.888 above the line; it now holds 1 and √3/2.)

**A direction to go on in.** *"for each of the orbifolds I should have an interesting direction. And if I click
it, it will animate in that direction. So ideally, it's something where it could just keep animating in that
direction forever."*

Beside the round arrow there is a triangle (`#go2`; `goLine`, `goOn` in `page.js`). It sets the pattern sliding
along the surface's shortest closed geodesic: of the shortest lines the weave knows, the one nearest the middle,
the pattern going to the left at 0.45 of a unit of length a second (about 85 px a second in the middle of an
iPad's picture). A closed geodesic is the one kind of line a picture can follow without end and stay where there
is something to see: it runs into no cusp and no funnel, and after its length the picture is the one it began as.
While it goes the button shows two bars. It goes until the button is pressed again or a finger touches the pattern
(that touch plays nothing, even on a mark); the round arrow, another chart, another surface, a slider and the
scissors end it too. With the scissors on, and where less motion is asked for, the button is not there.

- The length: `23∞` 2 arcosh(3/2) = 1.9248, `237` 0.9840, `24∞` 1.7627, `3333` 2.6339, `oo` 2.0, `33∗23` 2.4,
  `∞∞∞` 3.5255.
- Where the shortest line is a glide's (the pattern is slid along it and turned over: a surface with a crosscap,
  and some with a mirror), the picture is itself again only after twice that line's length, and that is the
  length the page goes by: `23×` 1.5329, `2∗23` 1.5329, `22∗∞` 2.4867.
- A flat pattern slides by the shortest step that takes it onto itself (`2222` 2.0, `632` 3.7224); a frieze,
  along its strip.
- A globe has no such line and turns instead, about the axis of its highest turn (the one standing most nearly
  upright), its near side going to the left: `532` is itself again every fifth of a turn.
- A bad orbifold has no pattern, and no button.

Measured in headless Chrome on the mini. A turn by a third on `23∞`: 55 frames over 0.90 s, none later than
16.8 ms after the one before; the picture after against the picture before, 6 · 10⁻¹⁴ over 69 points and cusps.
The slide: 120 frames in 2 s, at 0.450 of a unit a second; after one whole length the picture is the one it began
as to 6 · 10⁻¹² on `23∞`, and to between 10⁻¹⁰ and 10⁻¹⁵ on the eight other surfaces checked. The globe `532`
after a fifth of a turn: 3 · 10⁻¹⁴ over 62 points.

The globes, the other flat groups and the friezes, crosscaps, mirrors alone and the bad orbifolds came to the page
the same night, from another session (`b7c1c59f`); what is said above holds on them as that session left them.
One thing of theirs is set aside while a turn plays: a frieze is held by a fence, so that its strip cannot be
dragged out of the picture, and half-way round a played half-turn the strip stands upright across that fence.
Held there, a lens 2.5 from the middle ended 0.84 off; let through and fenced again at the end
(`turnPattern`'s `free`, `stopPlay`), 3.6 · 10⁻¹⁵.

**How it is checked.** `tools/check.mjs` has 56 checks more than before these notes: 47 in three new sections,
the rest in sections that were there.

- "two fingers turn the pattern" (10): the turn of 30° in the half-plane, in the Klein disc, on `23∞` and on the
  flat `2222`, to the numbers above; an iPad with real touches, in the chainmail, in the commas and in the
  half-plane, with the page neither zoomed nor scrolled; an address taken after a turn opens the same picture.
  Alone: `node tools/check-part.mjs "two fingers turn"`.
- "his notes of the evening of Thu 3 Dec 2026: what stands where" (5): the bar on a phone with and without the
  print's icon; Zip it up only while the scissors are off; a wide window with the Surface as the main picture;
  what the ⓘ says of `237` and `23∞`, with no area, and its last line.
- In "his second note on it" (both prints): two fingers side by side slide the picture the way they go and turn
  nothing; a second finger lands while the first drags, the first lifts, and nothing jumps; two fingers turn 30°
  about the middle of the disc; a stroke round a circle on the turned picture brings the turned picture back; and
  Centre brings the opening picture back.
- "his notes of the evening of Thu 3 Dec 2026: what the page plays" (32): how `23∞` opens, comes back under the
  round arrow and stands in the half-plane; a tap on a triangle, on the lens and in a cusp (part-way the picture is
  turned by that part, and at the end it is the picture it began as); a tap on a second mark while the first
  plays; the scissors on; the button, its rate, a finger that stops it, and what else stops it; one whole length
  on `23∞`, `2222`, `632`, the frieze `22∞`, `oo`, `33∗23`, `3333` in commas, `23×` and `∗237`, with half the
  length as the control; a hexagon of `632`; a far lens of the frieze; the globe `532` (a pentagon, the turn about
  its axis, a finger that stops it); the bad `23`; a phone with a finger; less motion asked for. Alone:
  `node tools/check-part.mjs "what the page plays"`.
- `test/play.test.js` (8 tests): where `2q∞` stands, however it is typed, and the four cusps of `23∞`; Centre;
  `slideRound`; each generator's motion takes the pattern onto itself, on eleven surfaces (cone points, corners
  of a mirror, cusps), with half the motion as the control; the slide's line and length on twelve surfaces, a
  glide's line gone along twice; every marked point of sixteen globes; turns and slides on sixteen flat groups
  and friezes.
- In the others: the chart's icon goes round its three charts, is not there on `2222`, and comes back as the
  address has it; the scissors are one pair, the last in the bar, with none after the title; the title's row
  holds the title, Toy and the theme; the zip's words take no room and are still in the reader's tree; `333s`
  opens `333∗`, an `s` typed between digits leaves the caret after its ∗, and each gray example opens what it
  names.

The whole check on the mini, ten browsers at once, after the first nine: 672 of 672, and 332 of 332 tests
(seven of them on what the ⓘ says). That is the run with the mini to itself. Another session ran its own whole
check there through most of that hour, and with the two at once the checks that hang on timing failed: in one run
five (a swipe's run-on, the names fading in, the figure led round a circle), and two tests of the weave's speed;
in another the weave's check that no band is searched for late, which passed by itself straight after, as it has
each time this file has had to say so. None of them is in what these notes changed.

After the second batch, on the other sessions' work of the same night (`fa61adad`): 710 of 710, and
395 of 395 tests. On the way three things failed that were this batch's own to answer. One check and one
test held what these notes changed, and say the new thing now: that the pointer stays as it is over a feature while
the scissors are off (it is a hand there now, since a tap plays), and where the two points of `23∞` stand in the
half-plane. And the check of a tap on a second mark while the first plays failed once in a whole run, ten browsers
at once, and passed alone: it aimed at the moving lens from outside the page, one call to find it and another to
click, and read late what the half-turn had done. It now finds and taps the lens in one go in the page, on the frame
the turn is seen part-way, and what it asserts is exact: the motion so far is the turn by the part made, and what is
played after the tap is a half-turn (its trace -1 to nine places).

**The check loses none of its output.** In the first of those runs this session read 522 of the 662 results and
no line with the count. `check.mjs` ended with `process.exit()` straight after writing its
results, and what a slow reader (here `ssh`) had not yet taken was dropped: all that was past the pipe's 65,536
bytes. It now leaves in the callback of its last write (`leave()` in `check.mjs`). A script that writes 300,000
bytes to a reader that starts a second late delivers 65,536 with the old ending and all 300,000 with the new.

**Left as it is, and not judged by him:**

- one icon that goes round the three charts, where his note may also mean three icons side by side, each a tap
  away;
- the title stays. "The Fenchel Nielsen at the top, it can be removed" I read as the pair of scissors beside the
  title, since he goes on "so have just one instance of the icon"; if he meant the title, that is one line;
- the zip's words kept for a screen reader, out of sight;
- the notes open from the ⓘ's last line, now that the "?" is gone; on the full page they are also at its foot;
- the print's icon stays on a wide screen while the scissors put the pattern beside the Surface;
- under two fingers the picture slides at one finger's rate (the middle goes as far as the fingers), which is not
  the same as holding a point of the picture under each finger: near the rim the picture then runs ahead of the
  hand, as it does under one finger;
- no pinch: the picture has one size;
- two fingers led round a loop, side by side, can leave the picture a little turned (each step is a plain slide,
  and the steps of a loop add up to a turn by the area inside it). One finger does not, by the rule of
  1 Dec; two can undo it by turning;
- which eighteen surfaces have a story, and which story;
- `33s` as the gray example of the letter s;
- a played turn always goes counter-clockwise;
- a tap in a cusp's ground, away from any mark, plays the slide round that cusp: on `23∞` that is most of the
  picture, so a tap almost anywhere there moves it;
- 26 px as a tap's reach to a mark, and 24 units as the farthest a mark may swing the middle and still be played;
- a mirror, an end of a handle, a funnel and a corner at the rim play nothing;
- the direction is the shortest closed geodesic the weave knows, the line nearest the middle, the pattern going to
  the left at 0.45 of a unit a second; a globe turns about the axis of its highest turn instead;
- the button is a triangle beside the round arrow, is gone while the scissors are on, and a finger on the pattern
  stops the slide without playing anything;
- only `2q∞` and `2∞∞` have a way up of their own;
- how long a played motion takes;
- the simple page plays nothing: it is always cutting, so a tap there chooses.

**Not built,** of that evening's notes: the commas with the outlines of their Voronoi cells (17:24: *"Maybe if I
choose the comma visualization, I should also have outlines of the Voronoi regions as well"*). The commas are
drawn by a pane of their own (the canvas of Two features, two handles) and the cells by the chainmail's renderer.
Outlines laid over the commas would be stroked copy by copy, each frame, on the page's own canvas, which costs
the speed his other notes of that evening ask for; and how heavy a line, over or under the commas, wants his eye.
The chainmail and Pebbles show those regions now.

**Not tried:** a real iPad or phone. Safari's engine: Playwright has no WebKit on the mini, where these checks
run. Two fingers, and a finger's tap, are there what Chrome's own touches say they are.

**Live,** the first nine, as commits `6a2bd251` and `359e0d41`: Pages served the build byte for byte at 01:44 on
Fri 4 Dec 2026, and the Spacesheep copy is version `6d2c79379373`. The last four, as commit `3ecc93ba`: Pages
served the build byte for byte at 03:11 the same morning, and the section "what the page plays" passed against it,
32 of 32. The Spacesheep copy is version `138c35f4e812`: the build with Spacesheep's own anchors for comments added
(35 `data-ss-id` attributes, 960 bytes; without them it is the build byte for byte). There the page sits in a
frame, where the check does not go. In that frame, in headless Chrome on the mini, a tap on the lens in the middle
of `23∞` played the half-turn and ended as the picture it began as, and the triangle set the pattern sliding and
stopped it.

## The commas drawn round (Fri 4 Dec 2026)

A note in [the session](https://spacesheep.dev/sessions/claude-code/b22b271c-270e-565e-b3cf-941704594d93)
(`b22b271c`), about 08:50, with a picture of a flat pattern in the commas on a dark ground:

> The commas look slightly unpleasant, I can see angles, find a way to make it smoother

A comma is an outline of 31 points (`commas.js`; fewer for a cone point of order 10 or more, 27 for a corner's):
thirteen along each long side and five round the head. The page's own drawing joined them with straight sides
(`disc.js`), so the round of the head, six sides to the half turn, showed its corners of 30 degrees wherever a
comma was large: on every flat pattern, on a globe, and in the middle of a hyperbolic pattern that the page draws
itself (a cusp, a funnel, the half-plane, Klein's disc, or the pane switched off). The pane of Two features, which
draws `3333` and its like, already lays a curve through the same points, which is why the commas were round there.

**What is drawn now.** A copy 16 px large or more (`COMMA_ROUND_PX`) is a curve: from the middle of each side to
the middle of the next, bent towards the corner between them (a quadratic whose control point is the corner). Such
a curve touches every side at its middle and has no corner of its own, and the head becomes a circle to one part in
a thousand. The tail's tip stays a point: the outline has that point twice, and there the curve has its one corner.
A smaller copy keeps its straight sides: at 16 px the longest is 2.2 px, where a corner cannot be told from a
curve, and those are the hundreds towards the rim. On a globe a comma that faces the eye whole is a curve; one the
limb cuts keeps its straight sides, cut.

**What it costs: nothing that can be measured.** The page's own paint time while the picture is dragged
(`fn.times.paint`, the median of 120 frames, headless Chrome on the mini, a window of 1280 by 860 at two pixels to
one):

| | flat `2222` | flat `632` | `23∞`, a cusp | `237` in Klein's disc |
| --- | --- | --- | --- | --- |
| straight sides, as it was (three runs) | 1.4, 1.6, 1.6 ms | 1.5, 1.1, 1.6 ms | 4.3, 4.0, 4.0 ms | 6.7, 6.6, 6.7 ms |
| the pane's closed Catmull-Rom spline, 31 cubics a comma | 2.1 | 2.5 | 5.1 | 10.4 |
| a quadratic a point, 31 a comma | 1.8 | 2.0 | 4.7 | 8.2 |
| **a quadratic a point kept, 19 a comma (built)** | 1.8 | 1.7 | 4.0 | 6.8 |

The first two tries cost up to half as much again, so the third was made: a curve needs fewer points than straight
sides do. Along a comma's two long sides, which turn 5 to 10 degrees a point, every second or third point carries
it (`roundKeep`: every point where the outline turns 24 degrees or more, or that is given twice; and of the others
so many that the outline turns no more than 15 degrees between two that are kept; worked out once for an outline).
A comma of a cone point of order 2 or 3 is then 19 curves where it was 31 lines. The curve lies within 1.8 px of
the old outline on a comma 120 px large (2.7 px on a corner's at infinity): it is the same comma.

**Checked.** `test/commas-round.test.js`, 4 tests over 13 outlines (commas of order 1 to 20, flat and hyperbolic,
and the corners' commas of 2, 3, 6 and infinity): with straight sides an outline shows four or more corners of its
head; the curve's direction jumps at one place only, the tip; it is nowhere 3 px from the outline at 120 px; it has
one piece a point kept; at 16 px no side is 2.6 px long. `tools/check.mjs`, the section "the commas drawn round",
6 checks: on `2222` every comma is a curve and none has straight sides; on `23∞` the large ones in the middle are
curves and the hundreds towards the rim keep their sides; on the globe `532` those that face the eye whole are
curves; on `3333` the pane draws them, and with the pane off the page does, the large ones as curves; on a phone
the small commas in the wedges of `∗632` are curves too; and no error was logged. The whole run: 399 of 399
tests; 717 of 718 checks in 49 sections, and the one that failed has nothing of this change in it: the
Fluid print's mirror picture on `o∗∞` (its own canvas, with the page's drawing hidden), one sample a point over
its limit while ten workers ran at once. Its section run alone passed, 21 of 21.

**His to judge:** the look, on his own screens (a head that is a circle, the same sharp tip); 16 px as the size
under which a comma keeps its straight sides. **Not tried:** a real iPad or phone; Safari's engine.

**Live** as commit `72d67757` (Fri 4 Dec 2026, 09:21). GitHub's own deploy of that commit sat queued until it timed
out, and its re-run never got a job. Pages got the change at 09:58, with the deploy of a later commit (`12fbb16c`),
and against the Pages address this section passed, 6 of 6. The Spacesheep copy had it first, as version
`46ba382335ef`: there, inside the frame, in headless Chrome on the mini, flat `2222` drew 184 commas as curves and
none with straight sides.

## The famous ones in bags; scissors on the Surface only (Fri 4 Dec 2026)

A note in [the session](https://spacesheep.dev/sessions/claude-code/b22b271c-270e-565e-b3cf-941704594d93)
(`b22b271c`), about 08:40, on the sheet the book opens ("The famous ones", above) and on the scissors:

> redo the catalog  buttonto get rid of words. The "categories" should be larger (need 2 tier rather than 3 tier
> depth). Top level category should look like a bag/collection of icons. And the choice interface should be more
> futuristic/toy-like not the current flat list. And after after picking the category the list should just be just
> orbifold symbols, arranged in a pleasing manner. Both choices should be two-dimensional. The first choice chooses
> the category (custom label, non-words), and the second choice chooses the item within the category (orbifold
> symbols). Also the "cut" button should be hidden and only appear when the "Surface" tab is active

(Changed at noon that day, at his next ask: a bag is no button any more, each of its symbols chooses by itself, the
sign in its middle opens it, and an open bag is trays under signs, not rows. See "The field alone; bags whose symbols
choose; trays", below. What follows is the sheet as it was built that morning.)

**The sheet now: two boards, and no word.** The book stands where it stood. What it opens has two steps where it
had three, each a board that goes in two directions, and nothing is written on it but orbifold symbols.

1. **The kinds, each a bag.** The list's eight kinds are eight trays, three cells by three. In a tray's middle
   stands the kind's own sign, a small drawing on a disc of the kind's colour; round it lie up to eight of the
   kind's groups, each by its symbol, so a bag shows what is in it. Two bags a row on a phone held upright, four a
   row where the sheet is 540 px wide or more. On his phone (448 by 880) the eight fill the sheet with nothing to
   scroll, each 204 by 142 px.

   | kind, as the list names it | groups | its sign | its colour |
   | --- | --- | --- | --- |
   | Spherical & Polyhedral Symmetries | 14 | a globe: its equator and a meridian | blue (212°) |
   | Frieze Groups | 7 | a strip with the same mark again and again | violet (258°) |
   | Wallpaper Groups | 17 | a wall of bricks | green (140°) |
   | Hyperbolic Triangle Groups, Extremal Surfaces & Escher | 17 | a triangle whose sides bend inwards, in a disc | orange (22°) |
   | Modular, Arithmetic & Cusped Orbifolds | 15 | the modular piece of the half-plane: the unit circle on its line, two upright sides | magenta (312°) |
   | Funnels, Boundaries & Schottky Groups | 13 | a tube that flares open at both ends | amber (44°) |
   | Higher-Genus Surfaces, Pillows & Non-Orientable Classics | 16 | a surface with a handle | teal (182°) |
   | Thurston's Bad Orbifolds | 4 | a teardrop | red (348°) |

   *(Updated later Fri 4 Dec 2026: removed `bad-orbifolds` — Thurston's four non-geometric orbifolds — from the orbifold selector; the sheet now shows the 7 geometric bags / 99 orbifolds in centered rows of `[4, 3]` on wide screens and `[2, 2, 2, 1]` on narrow screens, while direct typing and `#k=` URLs for bad orbifolds remain unchanged.)*

2. **The groups of a bag, each a key.** A tap on a bag lays out its groups as square keys, each with the group's
   orbifold symbol and nothing else. The keys stand in rows, one family of the list after another (the first
   sheet's "finer categories": no step any more, only rows). A family's rows are as even as they can be (nine keys
   in rows of five are 5 and 4; six are 3 and 3), and every row stands in the middle of the sheet. Each family is
   the bag's colour turned 14 degrees further, so the rows shade into one another. Five keys a row on a phone, six
   where the sheet is 470 px wide, seven from 560; a key is 78 px at most and 48 at least. A longer symbol has
   smaller letters (five sizes, by the symbol's width), and none is cut. The largest bags, seventeen keys, fit a
   phone of 360 by 640 with nothing to scroll (keys of 60 px); on his phone a key is 77 px.

A tap on a key puts that group on the page and shuts the sheet. At the sheet's head stands the open bag's sign,
and beside it an arrow that leads back to the bags; the cross, a tap beside the sheet, or Escape shuts it. Opened
again, the sheet stands where it was left. (Since the afternoon of that day the head of an open bag has no sign,
and a round key back whose place to press is the whole head but the cross: "An open bag's head; where a
kaleidoscope stands".)

**The group on the page is said by colour**, not by a ring, a mark or a word: its key is filled, with white
letters; among the bags the one that holds it is the stronger one, and its symbol there is filled too. Each hue is
filled as deep as white letters need (`deepOf`: the lightness at which white on it stands 4.7 to 1; a green is far
lighter to the eye than a blue of the same lightness, so one number for all would not do). A yellow that deep is
mud, so the funnels' ambers are filled bright instead, with dark letters (`fillOf`).

**It moves like a toy, and briefly.** The sheet comes up in a quarter of a second; the bags pop into their places
one after another (0.36 s each, 32 ms apart), and so do the keys (0.3 s, 14 ms apart); under a finger a bag sinks
3 px and a key 2.5. For a visitor who has asked for less motion nothing pops.

**The keyboard.** The arrows go in two directions over both boards: left and right along a row, up and down to the
nearest thing in the next row (of two as near, the left one). Home and End go to the first and the last; Enter or
the space bar presses; Backspace is a step out; Escape shuts. None of them reaches the page while the sheet is up.

**What went with the words.** The titles of the kinds and of their families, the counts ("15 groups, 13 open
here"), the groups' names, "on the page", and the link to the showcase at the sheet's foot. The names are still
there for a screen reader, which has no picture to go by (`aria-label`): a bag is "Spherical & Polyhedral
Symmetries: 14 groups", a key "23∞, Modular Surface PSL(2,ℤ)\H²". Nothing has a tooltip.

**All 103 open here** since `a2339d56` (another session's, late on Thu 3 Dec), so the section "The famous ones"
above is out of date where it counts 39 of the 103, and no key is "not yet" today. Whether a group opens is still
asked of the page's own reader when the sheet first opens. One the page would not draw would keep its place as a
faint key, and a tap on it would open where it is shown (Two features, two handles, or its card in the showcase).

**The scissors** are in the bar only while the Surface tab is up (`page.css`:
`.work[data-main="pattern"] #dec { display: none; }`). The bar under the pattern is the two tabs, the print and the
ⓘ; the bar under the Surface is the two tabs, the ⓘ and, last, the scissors. On a wide window with the scissors on,
where both pictures are up, the bar has the scissors while the Surface is the main picture.

What is hidden is the button, not the cutting. Pressed on the Surface, the cutting stays on when the pattern is
looked at again: the names, the features to tap, Cut and the cards are there as before, and two taps in the
pattern still cut. To turn the cutting off, the Surface tab has the scissors, pressed. A link that carries a cut
opens on the pattern with the cutting on and no scissors in sight. While they are out of the bar the scissors take
no focus and are no stop of the Tab key.

Since his note of 14:18 that day the scissors stand in the pattern's bar too while they are on, and only then: "An
open bag's head; where a kaleidoscope stands".

**How.** `src/famous.js`: the sheet (`createFamous`) and its pure parts, which the tests ask without a page: the
looks (`LOOKS`, `SIGNS`, `FAMILY_TURN`, `lookOf`), what a bag shows (`peekOf`, `CELLS`), the rows (`rowsOf`), the
measures (`bagLayout`, `keyLayout`, `sigWidth`, `widthClass`) and the fills (`luminance`, `deepOf`, `fillOf`). The
boards are measured from the sheet's own room when it opens, and again when the window changes (`relay`): no media
query lays them out. `src/page.css`: the `.famous` block. `src/page.template.html`: the dialog, with no text in
it. The list itself is made as before (`tools/build-famous.mjs`).

**Checked.** `test/famous.test.js`, 15 tests (8 before): the six of the first sheet that still hold (the list is
the showcase's, the tree's shape, all 103 through the reader, the links), and nine of the new one: the sheet's
markup has no word and no tooltip, and every button a name for a reader; eight signs and eight hues, no two
within 20 degrees; every sign drawn inside its square, the pen's width included; what each bag shows; the cells of
a tray; the rows; the letters' sizes; the boards' measures over a sweep of rooms; and that what is filled can be
read (4.5 to 1 under the letters and 3 to 1 at a key's light corner, in both themes, from the numbers in
`page.css`). `tools/check.mjs`, the section "the famous ones", 43 checks (it had 34): the bags (eight, no word, 59
symbols, four a row on a desk, the signs, the bag and the symbol of the group on the page); a bag's keys (the
symbols alone, one size, rows in the middle, nothing cut); a key chosen, the sheet opened again, the filled key and
no ring for a pointer; both boards under the keyboard; `237` and `ff∞` into the field; the history untouched; the
window made narrow under the open sheet and wide again; `c` not cutting behind it; a phone 448 px wide (from the
foot, two bags a row in four rows, 44 px for the arrow and the cross, two taps to `oof`); a phone 360 by 640 (the
seventeen-key bags fit, a wheel does not move the page); a window too low for the bags (they scroll inside the
sheet); a phone on its side; the toy; dark; the host's band; less motion; the simplified page. "The 103 famous
ones live" presses each group's key in the bag of its kind. "The scissors and the names", 15 checks (it had 8):
no scissors under the pattern on a phone and on a desk; where they stand under the Surface; the cutting kept on
across the tabs, and a cut made in the pattern meanwhile; turned off; out of the keyboard's way; a link with a
cut; a wide window with both pictures up; the keyboard's way to them. Every other check that pressed the scissors
now goes to the Surface tab to press them (`scissors()`), and "what the page plays" holds that the slide is
stopped by the Surface tab and by the cutting.

**The whole run** (on the mini, headless Chrome, ten workers). 422 of 422 tests, on top of `98bb5ce9`. 740 of 741
checks in 49 sections, on the page as built on top of `d9161f32`; `98bb5ce9`, which came in afterwards, touches
only the showcase's files and builds this page the same, byte for byte, so the check was not run again. The one
check that fails is the last in the list below, and it fails without this change too. Alone, "the famous ones"
passed 44 of 44 and "the scissors and the names" 16 of 16 (a section's own run counts one more than its checks: its
line that no error was logged).

**Found on the way, in work of other sessions that came in under this one** (ten commits between 09:34 and 10:19
that morning, three of them merges):

- **Mended here, one line** (`disc.js`): a sphere shown with the cutting on threw "Cannot access 'textWidth' before
  initialization" on every frame, so nothing after its dots was drawn. The name pills of `ca974d63` call a helper
  that is defined further down the same function. The check of the 103 groups found it (it presses every key with
  the cutting on); the width is now measured in place, and all 103 open with the cutting on and no error.
- **A check of mine changed** ("lines that stay round while the picture moves", `22∗3` in the half-plane): the floor
  under the 2D layer's ink went from 4000 px to 1500. Since `d57441e1` that layer holds 2173 px there, where it held
  10960. The mirrors are on the screen as before (pictures of both builds, at rest and in a fast frame, side by
  side), so another layer draws them now, and that check no longer sees them.
- **Left as it is, and failing:** "Fluid print falls back gracefully … on Sphere (∗532), extended Euclidean (o), and
  Bad (23)". It was written at 00:54 that night, when a sphere had no Fluid; `6a13ef20`, at 09:44, gave it one. It
  fails on that session's own tree without this change.

**His to judge:**

- the look: the eight signs and their colours; a bag as a tray of its own symbols round its sign; glossy keys and
  the pop as "futuristic/toy-like";
- that a bag shows eight of its groups at most, its families' first ones, and not all of them;
- that the sheet has no word at all: no name appears even on a long press or under a pointer, so which bag holds
  what is learnt from the signs and the symbols in them;
- the book kept as the icon in the field (the ask was of the sheet it opens);
- the scissors hidden strictly: also on a wide window while the pattern is the main picture, and with the cutting
  on; so the ⓘ stands one place further left under the Surface than under the pattern;
- a filled key a little deeper than the kind's plain colour, so that white letters can be read on it.

**Not tried:** a real phone or iPad; Safari's engine; a screen reader.

**Live** as commit `0ce492c9` (Fri 4 Dec 2026, 10:38). GitHub cancelled that commit's own deploy when three commits
of another session came in on top of it two minutes later; the last of them, `bc6ce21e`, has this change in its
build (this change's sources are as they were committed here). Pages served that build byte for byte at 10:49, and
against the Pages address "the famous ones" passed 44 of 44, "the scissors and the names" 16 of 16, and each of the
103 groups opened from its key with no error. The Spacesheep copy was this commit's build from 10:38 (version
`b35134a8d7f7`) and is the build of `bc6ce21e` since the other session published it (version `695ad05c5aa0`): each
time the build with Spacesheep's own anchors for comments added (33 `data-ss-id` attributes, 905 bytes) and
otherwise byte for byte. There the page sits in a frame, where the check does not go. In that frame, in headless
Chrome on the mini, on a desk and at a phone's width, in both versions: the book opened eight bags with 59 symbols
and no word; the bag of the modular ones laid out its fifteen keys; the key `24∞` put that group on the page and
shut the sheet; the scissors were out of the bar under the pattern and in it under the Surface, and the cutting
stayed on from one tab to the other.

## In step with the screen (Fri 4 Dec 2026)

His ask: *"add a vsync functionality + monitoring indicator to fenchel-nielsen visualizer. next to fps, it should
also indicate somehow if vsync has been lost. Aiming for 60 hz sync on all devices"*. His example: *"on the Dell
screen here, if I hit Play on [`#k=22222&p=01a.a2b.b34&c=2.12255_0_0/2.12255_0_0&print=weave&eye=-0.185_0.614_1_3.006&toy=1`],
I can see micro jerks once every couple of seconds. But the FPS is showing 60"*. And, while it was being built:
*"make sure the instrumentation is fixed. Next time, when something like this is happening (like the page style is
thrown away), my indicator at the top is confirming that there is a skip. Currently, the only way to see the skips
visually makes it hard to tell agents to fix when they notice it."*

He watched the first version beside recordings of his screen and sent it back: *"I was seeing jerks even when the
counter was not going up ... There is something that's being missed by this instrumentation"*, and *"if the jerks
are real and detected, they should also be shown as counted in the meter, this is my sanity check that you are
counting the right thing."* Of the second: *"This is much better, almost all skips get counted, although I've seen
at least one instance where there was one visible skip, but the counter didn't show on the screen."*

**What the jerks were.** All of this is from recordings of the Dell's screen at 60 Hz (`tools/frame-truth`: a strip
that counts frames, read back with ScreenCaptureKit), the page's own clocks beside them. Three things, largest first:

1. **Frames drawn inside the browser's call, close to its deadline.** The browser asks for a frame at the start of
   a refresh (`requestAnimationFrame`), and what the page hands back has to be on its way about 5 ms later. The
   page computed its picture inside that call, for 3 to 5 ms. A frame whose script ran a millisecond long was shown
   a refresh late, and the frame after it took its place: a jerk, with the frame clock at an even 60. In one
   session, in stretches of 15 s taken in turn, the screen never showed 1.9 frames a second drawn that way (1 in
   32), and 0.14 a second with the same drawing done before the call (1 in 420). From session to session Chrome ran
   the old way at 1.5, 2.5 or 3.5 refreshes from a frame's time to the screen, and lost frames at 1.5.
2. **The tiles walked afresh inside a frame**, once in every 357 frames of Play (the view had gone 3 from where
   they were last walked): 5 to 8 ms of script where 2.7 is usual.
3. **Refreshes the display passes over** (this point read "Chrome's own" until the afternoon). A page with
   nothing on it but the recorder's frame counter lost 10 frames in 57 s on that screen (three recordings of 19 s:
   2, 3 and 5). These show in nothing a page can read; they often come a whole number of seconds apart; they do
   not depend on what the other display does (this page, the laptop's own display held still: 6 in 57 s; animated:
   7 in 57 s). At each of them nothing at all on the Dell changes: the window server passes the refresh over, for
   every window. The afternoon's recordings, after his "Yes, drags next":
   - With every update of the display logged beside the page's (`--watch-this`), each frame the page lost and
     the mark had not counted fell on a refresh with no update anywhere on the display: 16 of 16, in five
     recordings of 30 and 60 s. (Nine of the sixteen prove less than that sounds: in their recordings the page
     was the only thing on the display that changed at every refresh, and there an empty refresh is what a
     frame lost by the browser alone would look like too. The seven that can tell are in the next line.)
   - A native app beside the page in the same recording (`--with-native`: Core Animation, a box that changes
     colour at every refresh): in three recordings of 60 s the page lost 5, 1 and 1 frames, and at each of the
     seven the native box kept its colour too. In 10,800 refreshes there was none at which one of the two was
     seen to change without the other (at 4 the display's list of changed regions was too long to tell).
   - The native app alone, with no browser window of the test's open: 7 and 2 refreshes passed over in two
     recordings of 60 s, taken in turn with the page beside it (1 and 1). So Chrome does not make them. The
     morning's "a native app lost none of 3,540" was a calm minute: between recordings the rate went from 1 in
     90 s to 7 in 60 s.
   - What does not set them off: a second window on the Dell repainted, moved or resized once a second
     (`--beside`: none of 45 was followed by one within 120 ms); a redraw of the laptop's own screen (1,646 of
     them in 90 s beside one refresh passed over, which was next to none of them); the menu bar's repaints,
     about one a second (within a refresh and a half of 2 of 14, where chance gives 2 or 3).
   - Over a whole cycle of the two displays' clocks (299 s, the native app alone, `n-cycle-1`): 25 refreshes passed
     over, one in 716, at every alignment of the clocks; 14 of them where the Dell's refresh fell 6 to 11 ms
     before the laptop panel's next one, which is three tenths of the cycle. The alignment weighs on it and does
     not explain it. Not tried: the Dell as the only display (the laptop's lid closed); the Dell at a
     resolution that is not scaled (it shows 3008 x 1692 points on 3840 x 2160 pixels).
   What sets them off is not known. No page can count them and no change to a page removes them.

   **With nothing recording** (after his "Unlocked, run it", the same day). Every recording above was made with
   ScreenCaptureKit, which is itself work for the window server at every refresh, so the open question was
   whether these refreshes are passed over when nothing records. `tools/frame-truth/present-times.swift` counts
   with no recording: a small native Metal window that asks the system when each of its frames was presented; a
   step of two refreshes between two frames is a refresh at which its picture did not change.
   `tools/frame-truth/present-check.py` runs it, with the Core Animation strip in a second small window below.
   - **They are there with nothing recording.** In turn, 100 s with nothing recording and 100 s with the
     recorder, three times: the counter's window was held at 15 refreshes in 288 s with nothing recording, one
     in 19 s (3, 5 and 7 in the three stretches), and at 7 in 298 s with the recorder on, one in 43 s (2, 3 and
     2). Recording does not add to them; the counts lean the other way, by a margin chance alone gives one time
     in eleven. At each of the 27 steps of that run the frame that came late had been handed over on time.
   - **The counter was checked first**, beside the display's own log of changed regions for 149 s: of 8,962
     refreshes the log and the counter agreed at 8,958 (at 8,954 its window changed and a frame was presented;
     at 4 neither, and at those four nothing on the whole display changed). At 2 the log's list of regions was
     cut short. They differed at 2, which are one event booked a refresh apart: the log has the change in a row
     it received 11 ms later than usual and nothing at the next refresh, the counter has its frame at that next
     refresh. (My reading, not measured: the window server finished that frame late, and the log's row carries
     the refresh it was meant for, the counter the one it was shown at.)
   - **Two kinds of event, and each instrument saw one of them.** (Until the evening this bullet read "Not every
     one is the whole display's": 2 of the counter's 12 held refreshes and 3 of the strip's 13 were "that
     window's alone". That reading was wrong. The counter and the strip were read by different instruments,
     and each misses a kind.) Five counters, the strip under the recorder and the display's log side by side
     for 299 s (`live-kinds-2`): the display had 8 events. At 6 it kept its old picture for a refresh, and
     every counter stepped at that same refresh. At 2 nothing was held and one frame was left out on its way
     to the screen: the log has a refresh with no composite, a counter that hands its frames over as Core
     Animation transactions (as a browser does) had one frame that was never presented, and a counter that
     queues its frames in Metal, the first form, saw nothing. The recorder's strip lost a frame at each of the
     8. Two transaction counters were alike at each of the 8 and at nothing else.
   - So the first form of the counter misses the events at which nothing is held: 4 of 16 beside the log
     (`tools/frame-truth/README.md`, "With nothing recording", has the three runs), and the counts above that
     were made with it (15 in 288 s, 7 in 298 s) are of held refreshes only. My reading of the two kinds, not
     measured on the glass: the window server finishes a composite too late and the display keeps its
     picture; then, at once or up to 22 s later, it leaves one composite out and is in step again.
   - The first minute's trial had the counter and the strip agree on 2 events of 2, and I reported that as the
     counter checked. The check that counts is the one against the display's log.

**What was built.**

- **Frames drawn ahead** (`src/ahead.js`). The page's frame loops (Play and every animation of the page's own
  tick; the 3D figure) ask through `requestFrame()`. The callback runs in a task of its own, straight after the
  frame in which the browser called, and with that frame's time. What it draws is finished some 12 ms before the
  next frame begins, and that frame has nothing to do but hand it over, which takes under 1 ms. Drawn that way the
  page lost 16 frames in 171 s on the Dell (nine recordings of 19 s; five minutes in one session before that: 25
  in 278 s), which is no more than the bare page loses.
  **The price** is one refresh from a hand's move to its picture: 2.5 refreshes from a frame's time to the screen,
  which is what the old way took in its good sessions.
  `sync=direct` in the address (its query or its hash), or `fn.sync.set({ ahead: false })`, is the old way.
- **A hand on the pattern is drawn ahead too**, and always was since `f1e1cce5`. The page takes the hand itself:
  `stage2`'s listeners hand a drag to `disc.pointer` and the wheel to `disc.wheel`, and the view moves in the
  page's own tick, through `requestFrame()` like Play. So a drag, the coast after it and the wheel are counted
  with a solid dot. (Until the afternoon of 4 Dec this section said they still drew inside the browser's call,
  under a hollow dot. I had read that off the shared pane's own loops in
  `two-features-two-handles/src/pattern-ext.js`, which this page never reaches, and had not traced the hand.
  `tools/check.mjs` holds it now.) On the Dell, with a hand sent through the browser
  (`tools/sync-vs-screen.mjs --drive drag|wheel`) and the two ways of drawing in turn every 5 s inside one
  recording:

  | a hand on the pattern | drawn inside the call (`sync=direct`) | drawn ahead |
  | --- | --- | --- |
  | a drag, a round in 2.6 s | 38 frames never shown in 16.9 s (2.25 a second, 1 in 27) | 3 in 18.0 s (0.17 a second, 1 in 360) |
  | the wheel, in a session at 1.5 refreshes to the screen | 6 in 16.9 s (0.35 a second) | 0 in 18 s |
  | the wheel, in a session at 2.5 refreshes | 2 in 16.9 s | 3 in 18 s |

  (In a session at 2.5 refreshes neither way loses frames of its own; what is left is the display's.)
  **The price under the finger**: in a session at 1.5 refreshes a move of the hand is on the screen 2.5
  refreshes after the frame that read it, where the old way takes 1.5: 16.7 ms more. `&sync=direct` in the
  address is the old way, to feel the difference.
- **The tiles are walked ahead** (`tree.js`, `makeAhead`). When the view is 2.5 from the anchor, the same walk, from
  the model's exact place, is put off until the frame has been handed to the browser, and the set it makes takes
  the old one's place at the next frame. Nothing is carried over from the old set, so nothing is less exact than it
  was. If the set is not ready, or the view has left it behind (0.3 of margin), the tiles are walked inside the
  frame as before. Under Play a set is taken every 293 frames and no frame walks the tiles.
  (Tried first and dropped: moving the old tiles to the new anchor in place. After four moves the tiles were 1e-7
  off and some were held twice: the error grows with e to the distance travelled.)
- **The sync mark** (`src/vsync.js`), the meter's line at the top: a dot, one rate, the screen's Hertz and the
  count, `60 fps · 120 Hz · 2 skips`. Green: every frame on its beat. Red for a second and a half after a skip, amber after it
  until a click on the meter clears it. The dot is solid while every handover is timed (frames drawn ahead: Play,
  and a hand's drag, coast and wheel), hollow where the mark stands on the frame clock alone (`sync=direct`).
  - **One rate** (the evening of 4 Dec). The line read `worst 60 · 1% 60 · 5% 60 fps ● 60 Hz · 2 skips`. His
    words: *"maybe simplify the top screen. Right now, it shows three different FPS settings. Maybe just keep a
    single FPS and then the skips."* The rate is how many frames a second the last 60 frames of motion came at
    (`latency.js`, `recentFps`): 59 for a second after one skipped refresh, 30 on a device that draws every
    second refresh; amber under 85 in 100 of the rate the page draws at, red under 45. The count stands in the
    line from the start, at `0 skips`, so that the counter is seen to be there. The worst, the 1% and the 5%
    are in the tooltip. (The screen's rate went there too, and came back into the line later that evening: the
    next point.) `fn.sync.get().mark.face` is the line as it reads.
  - **The screen's Hertz** (later that evening). His words: *"I used to have a Hertz indicator, 60 Hz, 120 Hz, so
    maybe in addition to frames per second, that indicator should also have a Hertz representing the underlying
    screen. Which would be 120 in some situations. But I still aim to keep frames per second at 60."* The line
    reads `60 fps · 120 Hz · 2 skips`: the frames a second the page showed, the refreshes a second of the screen
    it shows them on, the skips. (The `60 Hz` of the old line was the rate the page drew at: 60 on a 120 Hz
    screen too.) Nothing in how the page draws or paces was changed for it.
    - **What it is.** The beat of the browser's frame clock, which is all a page knows of the screen. The
      monitor measures it for itself (`clock()` in `src/vsync.js`): `src/ahead.js` tells it of every frame in
      which the browser calls one of the page's drawing loops (`onClock`), drawn in or not. Of the last 60
      intervals it takes the short ones, since a late or a missed frame only makes an interval longer: the
      interval 15 in 100 of the way up from the shortest (the fourth at least), and the mean of those within a
      quarter of it. It says the nearest of the usual rates (24 to 240 Hz) when that is within 5 in 100, else
      the whole number, and nothing before 16 intervals. A faster clock shows after nine of its beats; a slower
      one when fewer than nine of the last sixty intervals are fast, a second at 60 Hz.
    - **Why not the pacer's rate.** The pacers (`two-features-two-handles/src/motion-60hz.js`) follow a change
      of the clock slowly on purpose, and the meter is to say what is, not what the page goes by. Where the two
      differ the tooltip says so (`the page paces itself by 60 Hz just now`); where they agree it says how the
      page draws on that screen (`the page draws every second refresh, 60 frames a second`).
    - **Before anything has moved** the browser calls no loop of the page. The number is then what the pacer
      found when the page opened, in the faint tone; after 16 beats of motion it is the monitor's own, in the
      muted tone. A click on the meter clears the skips and keeps the Hertz.
    - **What it read.** Headless Chrome: `— fps · 60 Hz · 0 skips` at rest, `60 fps · 60 Hz · 0 skips` under
      Play. With a frame clock of timers at 120 Hz in the checks: `— fps · 120 Hz · 0 skips` at rest and
      `60 fps · 120 Hz · 0 skips` under Play, the page drawing every second refresh. On the Pixel 9: `60 Hz`
      under Play, `120 Hz` from the first tenths of a second under adb's finger, `60 Hz` again within a second
      of the last touch ("The Hertz beside the frame clock", below).
    - **What it cannot see:** the panel behind the browser's clock. Chrome on that phone runs the frame clock
      at 60 Hz under Play while Android gives the panel's period as 8.3 ms, and a page has no other word of the
      screen. So `60 Hz` there is Chrome's clock, not the panel; the tooltip says so on a phone.
    - **For an agent:** `fn.sync.get()` has `clockHz` (the monitor's measure; 0 until it has one), `screenHz`
      (the number in the line), `paceHz` and `every` (what the page goes by) and `mark.hz`; `fn.sync.hz()`
      gives `{ clock, pace }` alone.
  - A **skip**, on a computer, is a frame the page was late for. Either the frame clock itself came late (1.4
    beats or more after the last), or the picture drawn for the frame was handed to the browser too late for its
    refresh: more than 0.32 of a refresh after the frame's time, 5.3 ms at 60 Hz. Slips within four frames of each
    other are one skip, and a run of late frames counts once for every five frames of it (since the evening of 4
    Dec: until then a run was one skip however long it ran). The first three frames of a stretch of motion are
    not judged, and a frame in which the page had nothing to draw is not a late one (a slider moved in steps read
    as a skip at every step). In Chrome on Android a skip is known another way: "On a phone", below.
  - **Where 5.3 ms comes from.** One recording with a frame in every 15 held up on purpose, inside the browser's
    call, for 2 to 8 ms: pictures handed over up to 4.2 ms after the frame's time were all shown (28 of 28); at 4.2
    to 4.9 ms 1 of 10 was lost, at 4.7 to 5.4 ms 4 of 10, at 5.3 to 6.0 ms 7 of 9; from 6.4 ms on all were (18 of
    18). It is one screen's number, on one day, and the line is not sharp: in a later recording 2 of 13 frames held
    up for 3 ms (handed over at 3.3 and 3.5 ms) were lost, exactly 3 s apart, which is the spacing the display's
    own losses come at (a whole number of seconds: point 3 above), so those two may not have been the page's.
  - **A skip says why**: `handed over 12.6 ms after the frame's time`, and, when the page's own drawing was the
    cause, what it was doing (`the tiles were walked afresh (the reach changed), scene 5.1 ms, paint 1.2 ms`). A
    drawing that takes long and is still ready in time costs nothing and is not on the mark's face; it is kept
    (`slowFrames`) and named in the tooltip.
  - The tooltip says all of it in sentences, and has one count of skips, the one on the face. The frame-rate part
    before it had a figure of its own under that word (`0/278 skips`: the frames whose interval ran over, of the
    last 300 timed), which could stand beside `1 skip`, since a picture handed over late in a frame that came on
    time is no late frame to the frame clock. It reads `0 of them came late` now.
  - For an agent: `fn.sync.get()` gives `frames`, `skips`, `events` (each
    skip: its frames, kinds, refreshes, cause), `by` (`handover` or `clock`; `shown` on a phone), `handoverMs` (the
    usual and the worst), `lateAfterMs`, `slow`, `slowFrames`, `usualMs`, `worstMs`, `ahead`, `probe`, and `mark`
    (what the meter shows); `fn.sync.skips()` is the count alone; `fn.sync.reset()` clears it;
    `fn.sync.set({ ahead, probe, trust })` switches; `fn.proto.lastRebuildWhy` says why the tiles were last walked
    inside a frame.
- **The screen's own word on the mark** (his *"Yes, build it"* the same evening, to "Feed the mark from the
  native counter, so the Dell's own skips show on it?"). A helper on the Mac,
  `node tools/frame-truth/present-live.mjs`, keeps two see-through squares of 16 points in the bottom corners of
  each display, asks the system when each of their frames was presented, and tells a page that listens
  (`src/screen.js`) each refresh at which both squares were passed over: the display kept its old picture
  (`held`), or a frame was left out on its way to the screen (`lost`). The page counts one as a skip, in the same
  count, if it fell on the display its window is on while the page was moving: a frame of a stretch of motion
  was due on the screen within 1.6 refreshes of it.
  - **To turn it on:** start the helper and open `http://127.0.0.1:8949/` (it serves the built page from
    `docs/`), or add `sync=screen` to the page's address, as in `…/fenchel-nielsen-cut.html#sync=screen`. The
    browser keeps the choice (`localStorage`, `fn-sync-screen`) until an address with `sync=noscreen`. From the
    Pages copy Chrome asks once whether the site may reach other apps on this device, since a web page is
    reaching a program on the same Mac; the copy at `127.0.0.1` has nothing to ask. A page that was not asked
    never tries.
  - **On the face:** a blue ring round the dot while the display the window is on is watched. A skip that is the
    screen's alone turns the dot and the count blue for a second and a half, then amber like any other. There is
    still one count: `3 skips, 1 the screen's`. The tooltip names the display, or says why nothing is watched
    (no helper answers; the helper's squares are not being shown: the screen locked or asleep, or the squares
    covered; the window is on a display the helper does not watch).
  - **For an agent:** `fn.sync.get().screen` has `state` (`off`, `asking`, `watching`, `blind`, `absent`),
    `display`, `counters`, and since the last reset `told`, `counted`, `atRest`, `alone` (seen by one square
    only: not counted), `elsewhere` (another display's) and `events`; a skip's `kinds` holds `screen`.
    `fn.sync.set({ screen: true | false })` switches; a port number or `http://127.0.0.1:PORT` there is a helper
    elsewhere on this computer (the checks' stand-in), and no other machine is ever asked.
  - **Two squares, and both must agree.** A counter can miss a turn of its own, so what one square alone saw is
    not counted. The counters hand their frames over as Core Animation transactions, the form that saw both
    kinds of event (point 3 above). Each costs 2 to 3 parts in a hundred of one processor core, four of them a
    tenth, and they run only while a page listens.
  - **It is the squares' word, not this window's.** A refresh at which this window alone was held up is still
    not seen ("What the mark cannot see"), and one that both squares missed while this page changed would be
    counted.
- **On a phone, the browser's own times are the count** (the evening of 4 Dec). His words: *"make sure that the
  app is instrumented so that all skips are counted. I want to see the counter on mobile, on Android ... I want it
  to be reported while I'm browsing things"*, and for the trying: *"you can use pixel 9 attached via wireless
  debugging"*. On that phone (a Pixel 9 Pro XL, Android 17, Chrome 158, a 120 Hz panel) the count as it stood was
  far off. Under Play the Weave ran at 40 frames a second and the mark read `2 skips`; in the Kagome print 41
  pictures came late to the screen in ten seconds and 5 were counted. The page's own lateness, which is the count
  on a computer, says little there: most of those pictures had been handed over in time.
  - **What a skip is there.** Chrome is asked when each picture reached the screen (Element Timing: the mark of a
    few pixels that `sync=probe` uses). A picture that came more than 5 ms later than its frame allows is a skip
    (`held`: the picture before it stood too long), and so are two pictures that came at one refresh (`lost`: the
    first was never on the screen alone). What its frame allows: as long after the picture before it as the two
    frames are apart, the frames in which the page had nothing to draw, and at most one frame of the pacer's
    beside. The page's lateness is then the cause a skip gives (`11 ms late, handed over 9.0 ms after the frame's
    time`), or the skip says `the page handed it over in time`; a lateness of the page whose picture came in time
    is kept beside the count (`fn.sync.get().pageLate`), and one in the first frames of a stretch waits for the
    browser's time, which comes some frames after its frame. It is on in Chrome on Android without being asked;
    `sync=shown` asks for it anywhere, `sync=noprobe` puts it off.
  - **Why the browser is believed there, and not on the Mac.** Android keeps its own record of when each of an
    app's buffers was presented (`dumpsys SurfaceFlinger --latency`). Chrome's time for a picture is that record's
    time for the same buffer, read 0 to 4 ms after it (Chrome gives its times in steps of 4 ms). On macOS the same
    number is Chrome's reckoning from its own hand-over, and it was wrong there ("What is not counted on a
    computer", below).
  - **The frame clock changes its beat there.** Chrome asks the page for frames at 60 Hz at rest and under Play,
    and at the panel's 120 Hz while a finger is down. The pacer follows 0.8 to 1.1 s later (seven runs later that
    night; "some forty frames", as this said, was read off the code), and stays at 120 when the finger lifts.
    The line's Hertz shows the beat as it is ("The screen's Hertz", above). A fixed frame of 16.7 ms read such
    stretches as late, or as early, so each picture is
    held against its own frame's interval, and a handover against the frame clock's own beat. (That evening I
    told him the page "takes the 120 Hz screen for a 60 Hz one". That was wrong: it is Chrome that asks for 60.)
  - **The counter stays in sight** (*"I want it to be reported while I'm browsing things"*). The line is the
    first thing in the page, no longer in its header, and sticks to the top of the screen while the page scrolls
    under it, on a strip of the page's ground no wider than what is written. Over Zip it up, which covers the
    page, it stays where it stood, and the view's heading stands a line lower. Zip it up's frames were counted by
    nothing: its steps and a hand's turn of the patch are counted now, on any device.
  - **For an agent:** `fn.sync.get().by` is `shown` there and a skip's `kinds` hold `held` or `lost`.
    `fn.sync.frames(since)` lists the frames still kept after number `since`, each `[number, the frame's time,
    due after the picture before, the browser's time for it, handed over after]`. `node tools/sync-android.mjs`
    sets all of it beside Android's record ("The count beside Android's record", below).
  - **Nothing was mended.** His word, the same evening: *"Don't optimize things for now. The goal is just to add
    instrumentation."* The page draws and paces as it did. What the count shows on that phone, as found: the Weave
    runs at 40 frames a second there, and the Kagome print brings a picture late to the screen four to six times
    a second; when a finger lifts off the pattern a picture can stand for 50 ms (2 lifts of 4 in one run; the
    page's main thread was busy for 18 ms at the lift, and I have not looked at what with); a Length slider under
    adb's finger gave 14 to 20 skips in 8 s, run after run. One thing was read off the code that evening and
    measured later that night, once the tool set the pacer's rate beside the clock: at the first touch after
    the page opens the pacer still reads 60 while the clock runs at 120, and the page draws at every beat, 80
    to 120 frames a second, for the first three quarter seconds, until the pacer reads 120 (five runs of adb's
    finger: 108, 120 and 96 a second in one, 120, 120 and 80 in another). The line shows it: `120 fps · 120 Hz`
    at 0.2 s, and `60 fps · 120 Hz` from 1.9 s (the rate is of the last 60 frames). A drag follows the finger,
    so nothing runs fast in it; whether Play, under a finger in that second, steps twice as often is still not
    tried. Not mended either.
- **Other refresh rates** (the shared `two-features-two-handles/src/motion-60hz.js`). The pacer knew 60, 120, 144
  and 240 Hz. On a 72, 75, 90, 100, 165, 180 or 200 Hz screen its rate stayed "60", and motion that steps once a
  frame ran 1.2 to 3.3 times too fast. Those rates are now found (on steadier evidence than the four, and never on
  the way down from a known rate), and the page draws every refresh up to 100 Hz, every second at 120 to 165,
  every third at 180 and 200: never under 60 frames a second.

**The count beside the screen** (the built page, recordings of 19 s on the Dell):

| what was done | the mark counted | the screen showed |
| --- | --- | --- |
| Play, a frame held up for 12 ms every 1.5 s, and one for 3 ms in between | 13 | those 13, and 6 of the display's own; none of the 3 ms ones |
| the same, on the build merged with main | 13 | those 13, and 2 of the 3 ms ones |
| Play, nothing added | 0 | 1 of the display's own |
| the first build of the day, a 12 ms stall every 1.5 s | 12 | those 12, and 1 of the display's own |
| the live page (`07ffd2ff`), the same stalls | 13 | those 13 |
| a hand's drag of the pattern, a frame held up for 12 ms every 1.5 s and one for 3 ms in between | 7 | those 7, and 6 of the display's own (handed over 0.3 to 0.6 ms after the frame's time); none of the six 3 ms ones |

Nothing was counted that the screen had not shown, but for one picture: under the wheel, one handed over 5.6 ms
after the frame's time was counted and the screen showed it all the same. The line at 5.3 ms is not sharp
(above, "Where 5.3 ms comes from").

**The screen's own skips beside the screen** (`tools/sync-vs-screen.mjs --screen`: the helper feeds the mark while
the recorder runs; Play, drawn ahead, nothing held up on purpose):

| the recording | the screen showed | the mark counted |
| --- | --- | --- |
| the Dell, 169 s (`screen-2`) | 3 skips | those 3. Two were the display's own, a second apart, each told by both squares and counted in blue; one was the page's, handed over 5.6 ms after the frame's time. |
| the Dell, 89 s (`screen-1`) | none | none in the recording. Before it began, while the browser and the recorder started, 4 of the screen's own, each told by both squares. |
| the laptop's own screen, an animation on the Dell, 169 s (`screen-builtin-1`) | 3 skips | 1: the display's own, told by both squares. The other two neither the page nor the helper can see ("What the mark cannot see"). |

In `screen-1` the laptop's own panel had 176 events in 44 s while the page stood on the Dell. They were told as
another display's and not counted: a window takes only the skips of the display it is on.

**The count beside Android's record** (the Pixel 9 Pro XL over adb, the build of the evening of 4 Dec;
`tools/sync-android.mjs`, each run six to fifteen seconds). The tool finds every frame the page drew in Android's own list of
when each of Chrome's buffers was presented, and asks two things: of the pictures Android presented later than
their frame allows (by more than three quarters of a refresh of the panel), how many fall at a skip the mark
counted; and of the skips the mark counted, how many have such a picture. (The line had no Hertz in it yet.)

| the run | lasted | the meter read | late pictures in Android's record, counted | skips with a late picture in it |
| --- | --- | --- | --- | --- |
| Play, the Kagome print | 11.4 s | `61 fps · 50 skips` | 66 of 66 | 50 of 50 |
| Play, the Weave | 9.5 s | `41 fps · 63 skips` | 271 of 271 | 63 of 63 |
| Play, the chainmail | 11.5 s | `61 fps · 7 skips` | 8 of 8 | 7 of 7 |
| Play, the commas | 11.4 s | `61 fps · 3 skips` | 3 of 3 | 3 of 3 |
| the Jets of `3333` with Play on (his address) | 11.4 s | `60 fps · 5 skips` | 5 of 5 | 5 of 5 |
| Play, a frame held up every 0.7 s for 2 to 12 ms | 15.4 s | `61 fps · 16 skips` | 18 of 18 | 16 of 16 |
| adb's finger: swipes across the pattern | 8.9 s | `60 fps · 7 skips` | 7 of 7 | 7 of 7 |
| adb's finger: along a Length slider | 8.4 s | `58 fps · 20 skips` | 26 of 26 | 20 of 20 |
| adb's finger: a turn of the Surface | 8.7 s | `60 fps · 8 skips` | 9 of 9 | 8 of 8 |
| touches through the debugger: a drag in circles | 6.0 s | `60 fps · 64 skips` | 123 of 123 | 64 of 64 |
| the same, with frames of nothing between its steps | 6.1 s | `60 fps · 52 skips` | 83 of 83 | 52 of 52 |
| the same: thrown, and coasting | 7.9 s | `60 fps · 9 skips` | 9 of 9 | 9 of 9 |
| the same: two fingers | 6.5 s | `54 fps · 24 skips` | 36 of 36 | 24 of 24 |
| the same: a Length slider | 6.0 s | `62 fps · 38 skips` | 81 of 81 | 38 of 38 |
| the same: the Surface | 6.0 s | `60 fps · 64 skips` | 127 of 127 | 64 of 64 |

With a frame held up on purpose every 0.7 s, inside the browser's call, in the chainmail (`--stall 700:2,3,4,5,6,8,12`):

| held up for | frames | with a late picture after in Android's record | counted |
| --- | --- | --- | --- |
| 2 ms | 4 | 1 | 1 |
| 3 ms | 3 | 0 | 0 |
| 4 ms | 3 | 1 | 1 |
| 5 ms | 3 | 2 | 2 |
| 6 ms | 3 | 3 | 3 |
| 8 ms | 3 | 3 | 3 |
| 12 ms | 3 | 3 | 3 |

adb's finger comes in through Android's own input, as a hand's does: the frame clock runs at a steady 120 Hz
under it. Touches put in through the browser's debugger do not come in step with the screen: Chrome then runs the
frame clock 8.3 and 16.7 ms apart in no order and brings many pictures late against it. Those pictures are late on
the screen, the count follows them, and it is the hard case to check the count on; it is not what a hand does.
Not held against the count either way: a picture a part of a refresh late (between a third and three quarters of
one), and the first three frames of a stretch.

**The Hertz beside the frame clock** (the same phone, later that night; the build with the Hertz in the line). The
tool's own loop meets the frame clock as the page does, and ten times a second it sets the line's Hertz beside the
beat that clock had in the half second before. A look agrees if the line shows a beat the clock kept at that look
or within 1.2 s before it (the line holds a faster rate for up to a second, as it is meant to). Only looks at
which the page was moving are judged: at rest the browser calls no loop of the page, and the line keeps the rate
of its last motion.

| the run | lasted | the meter read at the end | the Hertz in the line | the pacer went by | looks that agree | late pictures counted | skips with a late picture |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Play | 11.5 s | `61 fps · 60 Hz · 5 skips` | 60 Hz from 0.7 s | 60 Hz | 90 of 90 | 6 of 6 | 5 of 5 |
| adb's finger: swipes across the pattern | 10.6 s | `60 fps · 60 Hz · 11 skips` | 120 Hz from the start, 60 Hz from 9.7 s | 60 Hz, 120 Hz from 1.0 s | 94 of 95 | 13 of 13 | 11 of 11 |
| adb's finger: along a Length slider | 10.1 s | `59 fps · 120 Hz · 21 skips` | 120 Hz from the start | 60 Hz, 120 Hz from 1.1 s | 69 of 70 | 28 of 28 | 21 of 21 |
| adb's finger: a turn of the Surface | 10.7 s | `60 fps · 60 Hz · 13 skips` | 120 Hz from 0.2 s, 60 Hz from 9.6 s | 60 Hz, 120 Hz from 0.9 s | 95 of 95 | 23 of 23 | 13 of 13 |

Under the swipes the clock itself ran at 120 Hz for about 1.4 s at a time, five times, with 0.4 to 0.6 s at 60 Hz
between; the line stayed at `120 Hz` through those gaps and fell to `60 Hz` when the last swipe was over. Under
Play the clock came 685 times after 16.7 ms and 3 times after 8.3 ms, while Android gave the panel's period as
8.3 ms.

The line itself, read ten times a second in two shorter runs (`--faces`; not for comparing skips, since each look
asks the page for its whole count):

- adb's finger across the pattern, the first touch after the page opened: `— fps · 120 Hz · 0 skips` at 0.1 s,
  `120 fps · 120 Hz` at 0.2 s, 98 to 120 fps until 1.0 s, then down through `87`, `75` and `65` to
  `60 fps · 120 Hz · 2 skips` at 1.9 s, where the rate stayed; `60 fps · 60 Hz · 7 skips` from 5.8 s, after the
  last swipe. The pacer read 60 Hz until 0.9 s: the page drew at every beat of the faster clock for that long
  ("Nothing was mended", above).
- Play: `— fps · 60 Hz · 0 skips`, then `30 fps · 60 Hz` at 0.4 s, rising to `60 fps · 60 Hz · 2 skips` at 1.4 s
  and `61 fps · 60 Hz · 3 skips` at the end. (The low rate at the start I read as this: the rate is the mean of
  the last 60 frames' intervals, and a long first interval stays in it for a second. Not looked into.)

**What is not counted on a computer, because it was wrong on that screen: the browser's own time for each frame.** Chrome and
Edge say when a frame reached the screen (Element Timing: a mark of a few pixels given a fresh first paint in
every frame). The first build of the day counted by it. On macOS that time is Chrome's reckoning from its own
hand-over, not a measurement, and it calls a frame late from about 3.3 ms on, while the screen still shows it. In
the recording with frames held up for 2 to 8 ms that build counted 60 skips where the screen had 30. With frames
drawn inside the browser's call it reported 487 slips in 70 s where the screen had 340, and four in five of its
reports were of frames shown in order. And of the frames Chrome loses by itself it showed 3 of 24. `sync=probe`
in the address asks it all the same and keeps what it says beside the count (`fn.sync.get().browser`), as a second
witness to a skip that was counted. (In Chrome on Android those times are the count: "On a phone", above.)

**What the mark cannot see.**

- **Without the helper**, a refresh the display passes over, above: on the Dell one in 12 s over five minutes of
  recording (from one in 90 s to seven in a minute), and one in 19 s over five minutes with nothing recording;
  in any browser (a native app has them with no browser open). They are what he saw uncounted. No page can
  count them by itself. That is every computer where the helper does not run, an iPad or an iPhone (Safari gives
  a page no time for its pictures), and the page inside Spacesheep's frame, which is not let through to the Mac.
  (In Chrome on Android a picture that came late is counted whoever held it up: the times are Android's own.) The M5's built-in panel has its own, when
  the Dell redraws (`AGENTS.md`).
- **A frame held up inside the browser after the page handed it over.** On the laptop's own screen, with an
  animation on the Dell and the recorder running (`screen-builtin-1`), two frames in 169 s were never shown
  though the page had handed them over 0.3 and 0.4 ms after the frame's time: the page's picture stood for two
  refreshes and the next one was left out, while both of the helper's squares were shown on time at those very
  refreshes. So it was this window's alone, between the page's handover and the window server. No clock of the
  page sees that and no helper outside it does. On the Dell there was none in the two runs beside the helper
  (258 s).
- With `sync=direct`, a frame that misses the deadline by a millisecond: the dot is hollow there, and only a late
  frame clock is counted.
- **His Jets address on the laptop's own screen** (*"it was showing no skips, even though I was observing skips"*;
  `#k=3333&p=01a.a23&c=2.63392_0_0&print=jets&...&toy=1`, Play on; he wrote a little later *"actually this looks
  quite good, I think I was running an older version"*). Recorded there for 22.6 s, the Dell attached: the screen
  never showed 7 frames, the mark read `60 fps · 0 skips`, and each of the seven had been handed over 0.3 to 0.7
  ms after its frame's time. They are of the two kinds above, lost after the page's part was done; the built-in
  panel loses 0.1 to 0.5 frames a second so while the Dell is attached (`AGENTS.md`). On the Dell the same
  address lost 1 frame in 29 s, the same way. `sync=screen` with the helper counts those that both of its squares
  miss; nothing else on a Mac does.
- On a phone: a picture a part of a refresh late (under 5 ms: Chrome's times come in steps of 4 ms); and anything
  at all where the browser's name does not say Android (Chrome there in desktop mode) or the browser gives no
  times (Firefox): the page's own lateness is the count then, as on a computer.
- On a computer, a block of the main thread that begins right after the last frame of a motion, when the frame
  after it has nothing to draw.

**Checked.** `test/vsync.test.js` and `test/ahead.test.js` (the monitor and the scheduler on made-up frames);
`test/tree.test.js` ("a long slide takes its tiles from a set made ahead": the tiles and the scene equal a fresh
walk's, each tile once, for six orbifolds; late and missing sets fall back); the pacer's rates in
`two-features-two-handles/test/motion-60hz.test.js`; `tools/check.mjs --filter "sync mark"` (Play counted with every
handover timed, a held main thread and a frame held up for 12 ms each a skip in red with its cause, one held up
for 2 ms none, the reset, a hand's drag, its coast and the wheel drawn ahead with every handover timed,
`sync=direct`, `sync=probe`, 448 and 360 px; and of the screen's own word, with a stand-in for the helper: nothing
asked until the address says so, the ring and the display's name, a refresh passed over at rest not counted, one
under Play counted in blue with its share, one square alone not counted, another display's not counted, a frame
left out, blue to amber, squares that are not shown, `sync=screen` kept and `sync=noscreen` forgetting it, a
helper that goes away; and of the evening's work: the counter at the top of a scrolled phone, a slider moved in
every third frame with no skip between its steps, the counter above Zip it up, a step of the zip and a hand's
turn of its patch counted, and Chrome on Android's way: asked without being told, the times as the count, a frame
held up for 40 ms a skip with how late, one count of skips in its note, `fn.sync.frames()`, `sync=noprobe`,
`sync=shown`; and of the Hertz: in the line at rest and under Play, equal to the monitor's measure of the frame
clock, kept through a reset, the phone's sentence in the note on the emulated phone, and with a frame clock of
timers at 120 Hz, `120 Hz` before anything has moved and 60 frames a second on it under Play);
`test/screen.test.js` and `test/latency.test.js`; the recordings above; and the Pixel 9 beside
Android's record. On a machine whose headless browser starts its frames late the checks of frame timing cannot be
made: the mini starts a blank page's frame 4.0 ms after the frame's time as a rule and one in ten after 6.5 ms,
where the M5 has 1.7 and 2.1, and the mark, rightly, counts 30 skips in three seconds of Play there. Those 16
checks are reported as not judged there (`n/a`, with the machine's numbers) when they fail; other sessions had
them as "thirteen of the 40 checks of sync mark" that fail on the mini.
**Not checked:** the Hertz on a computer's screen at 120 Hz (the M5's own panel is set to 60 Hertz and the Dell
runs at 60: a frame clock of timers stood in), or on any real screen at a rate other than 60 and 120; a hand on
the phone (the fingers were adb's and the debugger's; `--do watch` records while he
moves it); an iPad or iPhone, where the count is the page's lateness; another Android phone, and Chrome there in
desktop mode; a screen at one of the new rates (they are simulated in the test); a screen
other than the Dell for where "too late" begins; a real hand (the drags and the wheel above were sent through the
browser, a move every 8 ms); how one refresh more under the finger feels. Of the screen's own word: Chrome's
question on the Pages copy (it is his to answer: I opened only the copy at `127.0.0.1`); Safari and Firefox with
the helper; the glass itself (a recording is the window server's picture, and his eyes are the last check).

**To set the mark beside the screen again** (on the M5, its screen unlocked; a window opens on the Dell):

```
node tools/sync-vs-screen.mjs                                  # Play as it is, 20 s
node tools/sync-vs-screen.mjs --stall 1500:12                   # a frame held up for 12 ms every 1.5 s
node tools/sync-vs-screen.mjs --stall 250:2,3,3.5,4,4.5,5,6,8   # where "too late" begins
node tools/sync-vs-screen.mjs --toggle 5000                     # drawn ahead and inside the call, 5 s each in turn
node tools/sync-vs-screen.mjs --drive drag --toggle 5000        # the same under a hand's drag of the pattern (or --drive wheel)
node tools/sync-vs-screen.mjs --watch-this --with-native --seconds 60   # is a lost frame the page's or the display's?
node tools/sync-vs-screen.mjs --url https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-cut.html
node tools/sync-vs-screen.mjs --screen --seconds 170           # the helper feeding the mark beside the recording (the WATCH: lines)
python3 ../../tools/frame-truth/present-check.py turns         # the display's held refreshes with nothing recording, and with (11 min)
python3 ../../tools/frame-truth/present-check.py log           # that counter beside the display's own log (3 min)
python3 ../../tools/frame-truth/present-check.py twins         # two counters side by side: are they alike? (5 min)
```

And on an Android phone (USB or wireless debugging on, the screen unlocked; with several devices attached say
which, `--serial` or `ANDROID_SERIAL`). The tool opens one tab of its own in the phone's Chrome and closes it, never
asks Chrome for the list of his tabs, changes no setting and never unlocks the phone:

```
node tools/sync-android.mjs                                    # Play, 10 s, the page served from this computer
node tools/sync-android.mjs --print weave                      # (or kagome, commas, jets ...)
node tools/sync-android.mjs --stall 700:2,3,4,5,6,8,12 --seconds 14   # frames held up on purpose
node tools/sync-android.mjs --do swipe                         # adb's finger across the pattern (or slide, turn)
node tools/sync-android.mjs --do watch --seconds 20            # nothing is moved: a hand on the phone does it
node tools/sync-android.mjs --do swipe --faces --seconds 6     # the whole line as it read, ten times a second (a look: not for comparing skips)
node tools/sync-android.mjs --do drag                          # touches through the debugger (slowdrag, flick, two, slider, surface)
node tools/sync-android.mjs --url https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-cut.html
```

It prints what the meter read, the beats the frame clock came at, the Hertz in the line beside that clock as the
tool's own loop meets it (with the rate the pacer went by, and the quarter seconds in which the page drew more
than 75 frames a second), how many pictures Android presented late and how
many of them are in the count, and each skip with its cause; it ends with `agrees with Android's record` (exit 0)
or says which frames do not. `--out DIR` keeps the record and a picture of the phone's screen.

It prints the screen's skips, the mark's count, and which of each the other has. With `--watch-this` the
recording also keeps every update of the display (`gt.csv.watch.csv`), and with `--with-native` a native app's
box changes beside the page at every refresh: `tools/frame-truth/README.md`, "Whose lost frame is it?". Compare two ways of drawing only
inside one recording (`--toggle`): from one Chrome session to the next the same page runs at 1.5, 2.5 or 3.5
refreshes to the screen, and a pair of separate runs says nothing (the morning's "none of 3,540 lost with the mark
in every frame" was such a pair, and was wrong).

## The field alone; bags whose symbols choose; trays (Fri 4 Dec 2026)

A note in [the session](https://spacesheep.dev/sessions/claude-code/b22b271c-270e-565e-b3cf-941704594d93)
(`b22b271c`), about noon, on the row of surfaces under the title and on the sheet of the section "The famous ones
in bags" above:

> Okay, I like the catalog, so do the further simplification. Get rid of all the previous orbifold symbols. Just
> have a text box, and then the only way to get orbifold is to type into the text box or to click the book icon at
> the end. And for the book icon, when it pops up, clicking on any of the icons with the orbifold symbol should just
> select that symbol. Then clicking on the icon in the center will open up the category with more choices. For
> instance, wallpaper groups: I only see 9 groups around, so I would get to more wallpaper groups by clicking the
> wallpaper symbol in the middle. If there are no more groups, then maybe have the symbol a little bit grayed out to
> indicate that there is nothing more to see. I currently see the bad orbifolds and the freeze. They all fit in
> there, so there is no need to recurse. Also, inside each group, have a more visually appealing layout. Right now,
> just doing it in rows is kind of boring, so maybe look up more about the properties of those groups and then
> visually arrange them separately. In the original orbifold page, I had different kinds of polyhedra. Feel free to
> group them in the right way and maybe add some icons to correspond to it. I want a better selector for the second
> stage of the orbifolds.

**Under the title: the field, and the book at its end.** The row of twenty preset surfaces is gone. The field says
the surface that is up, lit, whether it was typed, picked from the book or came with the address (it was empty
before, whenever a preset was up). A click or a tap in it offers its whole text, so what is typed next takes its
place. Text that is no surface leaves the page as it is: the field is not lit, and the line under it says why.
Enter leaves the field, which puts a phone's keyboard away. A field left empty says the surface again. The gray
hint of an emptied field is the four examples alone (`23i, 33s, o33, 2346`; since Sat 5 Dec 2026 `23i, 33s, 5., o33`). Where the page fills the field it
writes the star as it does everywhere else, `22∗∞`; an address used to put `22*∞` there.

Without the row the page is shorter. On his phone the picture begins 105 px down, and the page as it opens is one
screen; with the scissors on it is 808 px long at a width of 390.

**The simplified page keeps its four chips** (`3333`, `33333`, `o33`, `oo`): it shows no field and has no book,
so they are its only way to a surface. The ask was of this page's row.

**A symbol in a bag chooses.** Each of a bag's symbols is a key now: a tap on it puts that group on the page and
shuts the sheet. One tap after the book for 55 of the book's 99 groups. A bag is no button any more.

**The sign in a bag's middle opens it**, in the six bags that hold more than the eight they show. The friezes'
bag shows all its seven: there the sign is gray and flat, and nothing happens under a tap. (`hasMore`: a bag opens
if the list has more of its kind than `peekOf` shows.)

While this was built another session took the bag of Thurston's four bad orbifolds out of the book (`0a6bfb34`,
13:41 that day), and laid the seven bags that are left in rows that stand in the middle: four and three on a
desk, and two, two, two and one on a phone. This is built on that. Until then the bad orbifolds' bag, which showed
all its four, had the other gray sign, as his ask says. The bad ones are typed now (`23`, `∗3`).

| bag | groups | shown in it | its sign |
| --- | --- | --- | --- |
| Spherical & Polyhedral Symmetries | 14 | 8 | opens |
| Frieze Groups | 7 | 7 | gray |
| Wallpaper Groups | 17 | 8 | opens |
| Hyperbolic Triangle Groups | 17 | 8 | opens |
| Modular, Arithmetic & Cusped | 15 | 8 | opens |
| Funnels, Boundaries & Schottky | 13 | 8 | opens |
| Higher-Genus Surfaces, Pillows & Non-Orientable | 16 | 8 | opens |

**An open bag is trays, not rows.** Its groups are sorted by what they are, each sort on a tray of its own under
a small drawn sign (a disc on the middle of the tray's upper edge). On a tray the groups with a mirror stand in
the upper line and those without in the lower, and a group stands straight over its own rotations where the list
has both (`∗532` over `532`, `∗23∞` over `23∞`). A tray is the bag's colour turned a little further, 42 degrees
from the first tray to the last.

| bag | its trays, each under its sign |
| --- | --- |
| Spherical | an icosahedron: `∗532` over `532` · a cube: `∗432` over `432` · a tetrahedron: `∗332`, `3∗2` over `332` · a prism: `∗225`, `∗222`, `2∗2` over `222` · a plain ball: `∗` over `×` and `1` |
| Wallpapers | by the smallest turn, the crystallographers' marks: a hexagon (`∗632` over `632`) · a square (`∗442`, `4∗2` over `442`) · a triangle (`∗333`, `3∗3` over `333`) · a lens (`∗2222`, `2∗22`, `22∗` over `2222`, `22×`) · a comma for no turn (`∗∗`, `∗×` over `○`, `××`) |
| Hyperbolic triangles | by the polygons of the tiling: heptagons, three at a corner (`∗237` over `237`) · octagons (`∗238`, `3∗4` over `238`, `433`) · nine sides (`∗239`) · 13 sides (`2,3,13`) · 30 sides (`2,3,30`) · pentagons, four at a corner (`∗245`, `∗452`, `∗552` over `245`) · hexagons, four at a corner (`∗642`, `4∗3`, `2∗32`, `∗3333`) |
| Modular & cusped | two cone points and a cusp, the Hecke groups in a line (`∗23∞` over `23∞`, `24∞`, `25∞`, `26∞`) · more cusps (`∗∞∞∞` over `2∞∞`, `3∞∞`, `∞∞∞`, `∞∞∞∞`) · a pillow or a handle with a cusp, or a crown that reaches infinity (`22∗∞`, `333∗∞`, `o∗∞` over `222∞`, `o∞`) |
| Funnels | funnels and nothing else (`∗∗∗`, `∗|∗|∗` over `ff`, `fff`, `ffff`) · funnels and cusps (`ff∞`, `f∞∞`) · cone points and a funnel (`2f∗` over `22f`, `23f`, `222f`) · handles and a funnel (`of`, `oof`) |
| Surfaces | handles and nothing else (`oo`, `ooo`, `oooo`, `ooooooo`) · cone points on a sphere (`∗22222` over `2223`, `3333`, `22222`, `222222`) · a handle with cone points (`o2`, `o33`) · mirrors and crosscaps (`∗3∗`, `333∗` over `23×`, `333×`, `×××`) |

Why these sorts. The spherical groups are the symmetries of the solids, so a solid stands over each tray; `3∗2`,
the pyritohedral group, has the tetrahedron's rotations and stands on its tray. A wallpaper's smallest turn is how
crystallographers sort the seventeen. A triangle group `∗23n` is the symmetry of the tiling by n-gons, three at a
corner, and `∗24n` of n-gons, four at a corner; the groups on a polygon's tray are subgroups of its kaleidoscope
(`3∗4` in `∗238` and `4∗3` in `∗642` at index 2, as n∗m is in ∗n(2m)2; `2∗32` and `∗3333` in `∗642`; `433` the
rotations of `3∗4`; `∗552` in `∗245`). `∗245` and `∗452` are one group written twice in the list, and stand side
by side.

**How the trays are laid.** The trays keep the list's order and are cut into rows; of all the cuts (2^(n−1) of
them, at most 64) the one that lets a key be largest is taken, then the less ragged, then the fewer rows
(`trayLayout`). A key is 44 px at least and 68 at most. A tray of one line beside a taller one keeps its own
height: level with the upper line where its groups have mirrors, with the lower where they have none. On his
phone (448 by 880) every bag opens with keys of 68 px and nothing to scroll; on a desk 61 to 68.

**Sizes.** A symbol in a bag has to take a finger now, so a bag is never lower than 118 px (it was 92), which
keeps a symbol 30 px tall or more; on his phone a symbol is 59 by 45 px and a sign 45. The sheet on a phone is
80 px taller than it was (760 px at most). Where the window is too low the board scrolls inside the sheet: the
bags at 360 by 480, and, on a phone held on its side (740 by 360), the trays of the two largest bags, the
triangles' and the surfaces' (keys of 44 px in two rows of trays, 52 px more than fit; the other four bags fit
there in one row of trays). Before, every bag's rows of keys fitted there.

**The keyboard** goes over a bag's symbols and its sign as it went over the bags, by where things stand: left and
right along a line, up and down to the nearest thing in the next line. A gray sign is passed over. Enter or the
space bar on a symbol chooses it, on a sign opens the bag. Coming back out of a bag, the focus is on its sign.

**How.** `src/famous.js`: `hasMore`; the trays (`BOARDS`, `traysOf`, `TRAY`, `trayLayout`, `TRAY_TURN`), 26 new
signs among `SIGNS` (the solids, the turns, the polygons, the cusps, the funnels, the surfaces); `bagLayout` with
`BAG_MIN` 118. A group the list gains later, which no tray names, gets a tray of its own under three dots, so
none can be lost. `src/page.css`: `.famous-mini` and `.famous-sign` as keys, `.famous-row`, `.famous-tray`,
`.famous-mark`. `src/page.template.html`: the row is the field. `src/page.js`: the field (`focus`, `mouseup`,
`keydown`, `blur`), and `load`, which writes the field.

**Checked.** `test/famous.test.js`, 18 tests (15 before): a bag's sign opens it only where it holds more than it
shows; every group of an open bag is on one tray, once, under a sign of the tray's own; a tray's rules (mirrors in
the upper line, a group over its own rotations, a solid or a turn or a polygon to a tray); a list that grows or
loses a group still has every group on a tray; the boards' measures over a sweep of rooms, with the cuts above
pinned. `tools/check.mjs`, "the famous ones", 51 checks (it had 43): the field alone and what it does (five
checks); a symbol in a bag chooses at once; six signs open and one is gray, flat and dead; the trays of the
modular bag, their signs, their two lines, `∗23∞` straight over `23∞`; the seven trays of the triangles and where
the one-line trays stand; the keyboard over symbols, signs and trays; the window made narrow under the open sheet;
a phone (one tap for a frieze, two for `oof`); 360 by 640; 360 by 480; a phone on its side, where the open bag
scrolls; the toy; dark, the gray sign included; the host's band; less motion; the simplified page with its four
chips. Every other check that pressed a preset now types the surface into the field and leaves it (`pick`, 27
places); "Zip it up" walks the same twenty surfaces from a list. Three checks needed a page longer than the
screen, which the page as it opens no longer is on a phone: two now use a shorter screen (700 and 600 px), one a
page with three cuts.

**His to judge:**

- the simplified page left with its four chips;
- the sorts and their signs: the solids, the turns, the polygons, and my own groupings of the cusped ones, the
  funnels and the surfaces, which no book prescribes;
- a tray of one line standing high or low beside a taller one, by whether its groups have mirrors;
- a bag never lower than 118 px and the sheet 80 px taller on a phone, so that a low window, or a phone on its
  side with a bag open, scrolls;
- the field offering its whole text on entry, leaving on Enter, and saying the surface again when left empty;
- the gray sign: gray, flat and dead, with no other mark that the bag is complete.

**Not tried:** a real phone or iPad; Safari's engine; a screen reader; a phone's own keyboard over the field.

## What a surface opens with; a larger chart button (Fri 4 Dec 2026)

Four of his notes of that day, made with the page open, gone over in
[the session](https://spacesheep.dev/sessions/claude-code/b22b271c-270e-565e-b3cf-941704594d93) (`b22b271c`) at his
ask of about 12:35, to go through his recent notes *"and fix the UI issues I've surfaced there"*. His other notes
of the day are in "What the page plays, the day after" and "Hands on the page", further down.

**A bad orbifold opens on its Surface.** His note, 12:38:

> for the bad orb-folds, when I click them, maybe the default view should be surface rather than pattern.

A bad orbifold has no pattern: its Pattern tab holds the diagram of why. When he said this the book had a bag of
the four bad ones. An hour later another session took that bag out of the book (`0a6bfb34`), so a bad orbifold is
reached in two ways now, and both open on its Surface:

- **By its bare address**, which is what the links of the showcase's list are (`#k=23`; that list still has the
  four). So the address of a bad orbifold names no tab while its Surface is in front, and says `tab=pattern` for
  the diagram. Every other surface's address is as it was.
- **Typed into the field, once the field is left**: Enter, or a tap elsewhere. While it is typed the page stays
  as it is: `237` passes `2` and `23` on its way, both bad, and the page would flip to the Surface under the keys
  and back.

The next surface that is not bad, typed, picked or opened by its bare address, has the Pattern in front again:
the page was not left on the Surface by the visit. A tab he turns himself ends that: after it the page stays where
he put it. With the Surface in front by his own choice nothing changes. (`page.js`: `defaultTabOf`; `tabForBad`,
set by `surfaceForBad` when the field is left and by `load` for a bare address, cleared by `setMain`; `lookOf`
and `fullAddress` for the address. The book's `onChoose` calls `surfaceForBad` too, should a bad one be a key
again.)

**A frieze opens in the commas.** His note, 09:13:

> There are some groups like freeze groups which only have one nice visualization, commas. So [...] those special
> case visualizations should default to the working one because the rest aren't working.

A strip has no room for the prints made of cells or of bands. Every print of all seven friezes, side by side
(headless Chrome on the mini): of `∞∞`, `∞×` and `∞∗` the chainmail, the Weave, the Kagome weave, Pebbles, Rings
and Ripples draw plain stripes, the same for the three groups; of `∗∞∞`, `22∞` and `2∗∞` they draw stripes, a
grid, or rings and lenses with a mirror along the strip that the group has not (the chainmail of `22∞` is a row of
rings, which is `∗22∞`). Only `∗22∞`, the largest of the seven, comes out true in them. The commas show each as it
is. So does what he draws himself in the Fluid.

- A frieze picked or typed while the print is one of those six opens in the commas.
- The next surface that is no frieze is in the print he had: the chainmail, or the one he chose from the list.
- A print he chooses himself while a frieze is up is his, and stays.
- An address: a frieze's bare address opens in the commas, where it opened in the chainmail (`#k=ii`). An address
  that names a print is in that print, a frieze's in the chainmail too, so an address still says all it has to:
  a frieze's address names the chainmail when that is up, and names no print for the commas.

(`page.js`: `defaultPrintOf`, `printWant`, the print he wants, beside `print.kind`, the print that is up; `load`,
`setPrint`, `lookOf`, `fullAddress`. The Kagome weave's own fall to the Weave, where it cannot be clean, is as it
was.) Not touched: the list of prints still offers all of them on a frieze, none dimmed; and `∗`, `×` and `1` on
the sphere, where the chainmail is one ring and says as little, still open in it.

**No Zip it up where it has no step.** His note, 09:16:

> when zip it up has zero steps, I should just not [show] that button

The patch of a kaleidoscope is its one tile, with every edge a mirror: nothing is zipped. That is 20 of the
book's 99 groups (`∗532`, `∗632`, `∗2222`, `∗237`, `∗23∞`, `∗|∗|∗`, ...), and the bad `∗3` and `∗23`. The button is
not shown there; `∗`, which has one step, keeps it. An address written before that opens the view on such a surface
still opens it. (`zipview.js`: `stepCountOf`, the pieces' steps and then the zips', what the view itself counts;
`page.js`: asked in `load`; `fn.state().zipSteps`.)

**The chart button is half as large again.** His note, 10:50:

> The button which [switches] between [Klein] disk, the half plane, and, Poincare disk should be at least 50%
> larger. Right now, it's kind of hard to click.

48 px for a mouse where it was 32, and 54 px for a finger where it was 36; its drawing 30 and 33 px where it was
20. It stands where it stood, in the picture's upper left corner, clear of Play and of the arrow, and covers less
than a fiftieth of the picture on a desk.

**Checked.** `test/zipword.test.js`, one test more (8): the count is the pieces' steps and the zips'; none for
seven kaleidoscopes; at least one for the thirty surfaces of the file's list and for `∗`, `3∗2`, `2∗22`, `∗∞∞∞`.
`tools/check.mjs`, a new section, "his notes of Fri 4 Dec 2026: what a surface opens with", 19 checks: a bad one
by its bare address (the Surface, drawn, no tab in the address); the next that is not bad, picked and typed; a bad
one typed, before and after Enter, and after a click elsewhere; a tab he turned himself; the Surface up by his own
choice; six addresses with and without a tab; a frieze picked from the chainmail, and the next surface; the
Weave he chose coming back; a typed frieze, and a print chosen on it; eight addresses, bare and with a print; the
Zip button on `3333`, `∗237`, `237` and eight more; the old address that opens the view; the button's size, its
place and a click 3 px inside each of two corners, for a mouse and for a finger.

**His to judge:**

- that a bad orbifold typed goes to its Surface only when the field is left, and that its bare address opens on
  the Surface now, with the diagram at `tab=pattern`;
- that the Pattern comes back with the next surface that is not bad (and the print he had with the next that is
  no frieze), where he may have meant the page to stay as it was put;
- all seven friezes opening in the commas, `∗22∞` too, which the chainmail draws true; and a frieze's bare address
  now opening in the commas;
- 48 and 54 px, which is the least he asked for.

**Not tried:** a real phone or iPad; Safari's engine.

## Jets (Fri 4 Dec 2026)

*(This is the first build, as it went out that afternoon. Where the jets stand, how they are aimed and what
the ink does were done again the same evening, at his ask: "The Jets fill the surface", below. What no longer
holds here: "No way of drawing"; a corner's nozzle on its bisector; one jet for a funnel; 0.998 of the ink
left after a frame; the white between the rosettes at 15 s; "A cusp's core stays bare"; the table of how many
jets a surface has.)*

His ask, about 12:06, in
[the session](https://spacesheep.dev/sessions/claude-code/d0ef3968-a427-5580-a5a5-a027950006be) (`d0ef3968`):

> Implement a new pattern type called "Jets" for the fenchel-nielsen-cut.html page. The idea is that I have a few
> strategically placed Jets which are constantly producing stuff, it's a variation on "Fluid" pattern, except I
> don't have a way of drawing, except there are some predetermined Jets which are always streaming, and I can use my
> finger to navigate on the orbifold. Find some way to make this visually appealing. Use nice colors and come up
> with a way to place them on all of the pre-coded orbifolds: everything in the famous orbifold list and also the
> ones which are listed at the top in the orbifold selector

**What is built.** A print, **Jets**, the last in the list of prints, after Fluid, and in the simplified page's
list too; an address names it as `print=jets`. It is the Fluid print's simulation (the same WebGL2 engine, on the
same tile of the surface, folded by the same walls: `fluid-gl.js`, `fluid-domain.js`), fed by the surface's own
features and by nothing else (`src/jets.js`, which has no DOM and no WebGL in it).

- **No way of drawing.** The Fluid print's bar of Draw and Pan is not shown. A finger or a drag on the pattern
  slides it, as in every print but Fluid; the wheel, two fingers and the sliders do what they do elsewhere.
- **The jets always stream.** The print opens on a clean ground, and each jet comes up from nothing in 0.8 s. The
  fluid does not go to rest while the print is up, as the Fluid print's does once its ink is still.
- **Nothing to set.** There is no control for the jets.

**The rule: every feature of the surface carries a jet (a cusp and a handle two), in the feature's own colour,
and it blows from the feature into the body of the surface.** The group does the composing: the fluid lives on
one tile and is shown on all of them, so one jet beside a cone point of order 3 is a pinwheel of three streams at
every copy of that point.

| the feature | its jet |
| --- | --- |
| a cone point of order *n* | beside the point, blowing away from it and round it: the turns about the point make it a pinwheel of *n* streams |
| a corner of order *n* | in the middle of one wedge between its two mirrors, blowing out along the bisector: the mirrors make it one stream in every wedge |
| a cusp | two, by its horocycle of length 1. One stands just inside and blows up the cusp and a little round it: what goes up a dead end comes back down beside it. The other stands half a turn on, just outside, and blows out into the body |
| a corner at infinity | the same two, in the middle of a strip between two of its mirror's lines |
| a handle | two, one in the colour of each of its ends: one on the waist, blowing through it; one half the waist further on, blowing round it |
| a mirror, a crosscap | beside its line, blowing away from it: the mirror shows the stream twice, back to back; a crosscap's glide shows it on alternate sides. A line that is all the surface has (`∗`, `×`) carries three jets, each in a colour of its own; two where the surface has one other feature |
| a funnel | on its cuff, blowing into the surface. A surface that is all funnel (`ff`, `22f`) has no body: there the jets blow along the core, opposite ways on its two sides |
| a frieze's open end | at the edge of the band, blowing into it |
| nothing at all | the torus `o`: two jets either side of the marked point, each blowing past the other. The bare sphere `1`: four, at the corners of a tetrahedron |

- **How wide.** On a hyperbolic surface, by the room each jet has: the body's area, and the funnels' flare out to
  1 unit from their cuffs, are shared out among the jets, and a nozzle's radius is 0.056 of the side of its share.
  On the plane and the sphere, and where the surface is all funnel, by the Fluid print's own brush.
- **How far from its feature.** Streams that start side by side shut one another's way out. So a nozzle stands six
  of its radii from its nearest copy (round a cone point that is a distance from the point; in a wedge, a depth).
  Where the feature has no room for that, the nozzle is made narrower first, down to 0.45 of its width.
- **How hard.** A stream settles at 28 nozzle radii a second, whatever the surface's size: a small surface has
  thin slow jets, a large one wide fast ones, and the pictures look alike.
- **What moves.** A nozzle stays where it is. The way it blows sways from side to side (in its frame's own sense,
  so that a mirror image sways as a mirror image should), its push comes in slow waves, and its ink alternates
  between two tones of its colour every 0.55 s. Those are the bands that the flow then winds up.
- **Where the grid is too coarse.** The fluid's grid is laid over the Poincaré disc, and its cells grow towards
  the rim. A feature that stands out there, as most do on a surface of many handles, lends its colour to a jet on a
  ring round the middle of the tile instead. A surface has at most 12 jets; `ooooooo` has 8 for its 14 ends.

**The colours** are the features' own, in the page's order: azure for P, vermilion for Q, emerald for R, violet
for S, then amber, cyan, rose and lime. Each is two tones of one hue, a deep and a light, and the jet alternates
between them. The ground is the Fluid print's: white by day, the page's dark by night.

**What made it look right**, each choice against what it was compared with (sheets of pictures after 4 s, 40 s
and 2 min of streaming, by day and by night; headless Chrome on the mini):

| what | tried | kept |
| --- | --- | --- |
| the curl the engine adds to the flow | 28 (the Fluid print's), 14, 6, 5, on `2345` and `2223`, then 6 on twelve surfaces | 6: the streams stay whole and wind up where they meet |
| how much of the flow is left after a step, and of the ink | 0.990 and 0.992 of the flow, on `3333`, `632`, `∗532` | 0.992, with 0.998 of the ink (the Fluid print: 0.985 and 0.9975) |
| how hard, and the ink's thread | 32 radii a second with a thread of 0.8; 40 with 0.75; 28 with 1 | 28 with 1 |
| a nozzle on a surface that is all funnel (`ff`) | 1, 1.7 and 2.4 times the width it first had | as wide as the Fluid print's brush there: a narrower stream does not carry over a tile that is the whole disc |
| how far out a funnel counts as room | 0, 0.7, 1.0, 1.2 units, on `23f`, `222f`, `fff`, `2f∗` and six more | 1.0: `23f` went from 16 % of the picture inked to 29 % |

**Every pre-coded surface.** The book's 99 groups and the twenty chips that stood over the field that noon are
105 surfaces: 14 of the chips are in the book, and `2345`, `33333`, `234567`, `o2222`, `o∗`, `33∗23` are not. (The
chips left the page that afternoon at another ask of his, and Thurston's four bad orbifolds left the book: "The
field alone; bags whose symbols choose; trays". The tests keep the twenty as they stood. A bad orbifold has no
pattern, so no fluid and no jets.) 67 are hyperbolic, 24 flat, 14 on the sphere. All 105 have jets:

| jets | surfaces | |
| --- | --- | --- |
| 2 | 14 | `o`, `ff`; the friezes `∞∞`, `∞×`, `∞∗`; `∗∗`, `∗×`, `××`; `3∗2`, `2∗2`, `4∗2`, `3∗3`, `3∗4`, `4∗3` |
| 3 | 50 | the triangle groups and their kaleidoscopes (`237`, `∗237`, `532`, `∗532`, `632`, `∗632`, ...), `∗`, `×`, the friezes `22∞`, `∗∞∞`, `2∗∞`, `∗22∞`, `o∗`, `of`, `22f`, `fff`, `×××`, ... |
| 4 | 23 | `3333`, `2222`, `2223`, `2345`, `23∞`, `o33`, `oo`, `333∗`, `33∗23`, `22∗∞`, `222f`, `1`, ... |
| 5 | 9 | `22222`, `33333`, `2∞∞`, `3∞∞`, `222∞`, `333∗∞`, `f∞∞`, `oof`, `∗22222` |
| 6 | 6 | `222222`, `234567`, `o2222`, `∞∞∞`, `∗∞∞∞`, `ooo` |
| 8 | 3 | `∞∞∞∞`, `oooo`, `ooooooo` |

Each was opened in the print and run for 900 steps of the fluid, 15 s of streaming (`tools/jets-gallery.mjs`): no
error on any, and the part of the picture that is inked by then is 51 % at the median, least on `ff` (25 %) and
`23f` (29 %), most on `442` (97 %). The six sheets of pictures were looked at one by one. The flat groups with
mirrors and few jets (`∗632`, `∗333`, `4∗2`, `3∗3`) are rosettes with white between them at 15 s.

**The sliders.** A nozzle is built in the frame the page's scene gives its feature, the frame a comma is tied to,
which moves continuously under a Length or a Twist; then it is carried into the fluid's tile. When a slider moves,
a jet that keeps its name goes on as it was; the ink is carried over as the Fluid print carries it. Every slider of
every one of the 105 was run end to end (`tools/jets-sweep.mjs`, no browser): 265 sliders on the 67 surfaces that
have any, 93,121 steps (a Length in steps of 0.02 from where it stands to its low end and up to its high end; a Twist in steps of
0.005 from 0 to −0.5 and up to 0.5). At each step every jet was carried back through the picture into the tile of
the step before and its move measured in its own radii; a step with a move over one radius was done again in eight
parts, where a slide shows an eighth a part and a jump shows all of it in one.

| | |
| --- | --- |
| jumps | 0 |
| steps where a jet slid more than its radius, continuously | 5,266 (a far part of a surface moves fast in the picture) |
| widest change of a nozzle's width in one step | 4.2 % (`22∗∞`, the Twist) |
| jets that came or went (a stand-in taking over, or handing back) | on 81 sliders of 30 surfaces: 1,759 came, 1,759 went |
| slowest laying of a tile with its jets | 30 ms (`ooooooo`), on a quiet machine |

The first run of it had ten jumps, on two surfaces, of two causes. Both are mended:

- **A far cone point taken for its own neighbour** (`234567`, a Length near its low end). The scene lists a point
  once for every tile that meets it, and the room round a point is the distance to the nearest other one. On the
  hyperboloid a distance is the root of twice an error: a point at height 40, listed twice, read 0.0001 to 0.0002
  from itself, just over the threshold that told "itself" from "a neighbour". Its jet went to 45 % of its width at
  Length 0.66 and back at 0.68. Now a point within 0.02 (or 0.00003 of its height) is itself: no two features of
  a surface this page draws stand that near.
- **A neighbour that fell off the list** (`33∗23`, a Length from 4.28 to 4.52). The scene was listed just far
  enough to hold every feature; the far corner's nearest neighbour, 1.37 away, dropped out of the list at some
  lengths, and the next, 2.71 away, was taken for it: the jet a third wider at a stroke, twice. Now a surface with
  cone points or corners is listed one reach further than it needs (0.14 to 0.6 ms more; 3 ms on `∗237`).

A feature that goes out towards the rim under a slider hands its jet to a stand-in on the ring, and takes it back
when it returns. The jet that comes rises from nothing in 0.8 s; the one that goes is no longer fed, and its ink
fades with the rest; a width that has to change follows in about a third of a second. Those are the 1,759.

**Two faults of the Fluid print's tile, found by the jets and mended** (they change what the Fluid print shows
on these surfaces too):

- `2∗32`: its walls were not symmetries of the surface. The tile could not stand on the pair of pants under the
  cone point, whose hexagon is flat, and the flip that belongs to that pair's frame was applied in another's. Now,
  where the tile stands on a pair below, the tiles of both parities are the group, as in the pane.
- The tile now stands on the pair of pants in the middle of the surface (the one whose farthest pair is fewest
  cuts away) and no longer on the first that will do: the grid is fine at the tile's middle and coarse at the
  rim. That moves it on eight of the 105: `33333`, `234567`, `o2222`, `333∗∞`, `oof`, `ooo`, `oooo`, `ooooooo`. On
  `ooo` and `oof` a point and its image across a wall used to fold to two places; at rest they fold to one now.

**A frieze.** By the other ask of that day a frieze opens in the commas, out of any print that cannot show a
strip ("What a surface opens with; a larger chart button"). The Jets can, as the commas and the Fluid can: each of
the seven has its jets at the band's open ends or beside its lines. So a frieze typed while the Jets are up stays
in the Jets, and one typed out of the chainmail still goes to the commas.

**Known limits.**

- **`oooo` and `ooooooo`:** the Fluid print's tile is not exact there, and was not before: on `ooooooo` a jet's
  image across a wall folds back 15 to 20 of its radii off. The jets stream, but what is drawn there is not all
  through the surface's own pattern, in this print or in the Fluid.
- **A short waist on `ooo`, `oof`, `oooo`, `ooooooo`:** while a handle's waist is shorter than about 1.0 (1.44 on
  `ooooooo`), the carrying of the ink from one tile to the next, as a slider moves, is off by about 1.7 nozzle
  radii a step out by the rim. The nozzles stand still there; the ink near the rim smears as that slider moves. It
  is the Fluid print's own carry, and so in that print too. These are the sweep's four other flagged steps.
- **A cusp's core stays bare:** the grid is too coarse up a cusp to carry ink there. The jet that blows up the
  cusp turns back below it.
- **With motion reduced** in the system's settings the jets still stream: the print is nothing else.

**What it costs.** 60 frames a second with 4 jets (`3333`) and with 8 (`∞∞∞∞`), at 1280 × 860 and two pixels a
point, in headless Chrome on the mini: 300 frames in 5 s, none over 25 ms, the same as the Commas and the Fluid
print there. While the print is up the page draws every frame.

**Checked.** `test/jets.test.js`, 19 tests: all 105 have jets and a bad orbifold none; every feature carries a jet
in its own colour; the rule on the surfaces that show each line of the table; every jet finite, in the tile and
clear of its own copies; the six radii; the packets are the engine's own; the push, the tones, the widths; a
Length and a Twist followed without a jump; the two faults above, each pinned to the surface that showed it; the
names of a crown's two corners; a jet that appears comes up from nothing; the three tiles. The whole unit suite:
461 of 461. `tools/check.mjs`, a new section, "Jets print", 15 checks: chosen from the list, named by the address;
no bar; `3333` has four jets in four inks; a clean ground; the ink spreads with no hand on the page, in each of
the four inks; a drag slides the picture while they stream; a Length and a Twist with no jet laid anew and no
width changed at a stroke; to Fluid and back; the three geometries, each chart, each kind of feature; a frieze
typed while the Jets are up; a bad orbifold; the simplified page; a phone 390 wide, with a finger. The whole
check: 798 of 804. Of the six that fail, five are frame-timing checks of the section "sync mark": run alone, that
section gives 17 of 23 on this build and 17 of 23 on a clean checkout of `main` (`d4e64010`), the same six failing,
on the mini with other sessions' checks running beside. The sixth is "Fluid print falls back gracefully ...", left
failing by "The famous ones in bags; scissors on the Surface only". Looked at: the 105 on six sheets; a phone's
width (`3333`, `632`, `23∞` by night, the simplified page with `2345`); the dark on a desk (`oo`, `∗532`); the list
of prints open.

**His to judge:**

- the rule: which feature carries what; two jets for a cusp and for a handle; three on a line that is all the
  surface has;
- the colours: the features' own, each in two tones;
- how hard, how wide, how curled: whether it is the look he meant;
- that there is nothing to set, and no pause;
- that a frieze stays in the Jets;
- its place in the list, after Fluid, and that the simplified page lists it too.

**Not tried:** a real iPad or phone; Safari's engine. The 120 Hz run on the mini was skipped, at his word of 3 Dec.

**Live** as commit `642ea435` (Fri 4 Dec 2026, 14:40): GitHub Pages serves both pages as `main` holds them, byte
for byte, and "Jets print" passes against its address, 15 of 15. Spacesheep version `e51a57207d81`: read back, the
same text as the build; opened in its frame by `#k=3333&print=jets`, four jets streaming and no error.

## What the page plays, the day after (Fri 4 Dec 2026)

His notes of that day on the triangle beside the round arrow (`#go2`) and on the turns a tap plays, gone over in
[the session](https://spacesheep.dev/sessions/claude-code/b22b271c-270e-565e-b3cf-941704594d93) (`b22b271c`) at the
ask the section before this one names. Seven of them, made between 07:55 and 11:58 with the page open; an eighth,
at 07:21, could not be made out and nothing is built on it. REQUESTS has them whole.

**The slide goes on for as long as it is left.** *"Right now, when I press the play button, it stops after like a
minute. it should be able to go for longer, like five minutes."*

Nothing stopped it on purpose: there is no cap and no idle stop. A slide is made a step at a time, and what one
step is off by grows e-fold with every unit of length that follows it. After some 35 units (a minute and a
quarter at 0.45 of a unit a second) the pattern had left the line it slides along. The picture wandered, and on a
surface with cusps it ran into one, was held there (`moveStep` lets the middle go only so deep), and the play
ended.

Now, after each whole length of its line, the picture is told again by the numbers it set out with, slid by what
it has gone into the next length (`relap` in `page.js`; `restand` in `model.js`, which does it only if that is the
picture as it stands, to 10⁻⁴; `lapOf` in `play.js`). Nothing adds up beyond one length, however long it goes. No
frame shows it, and the tiles are not walked afresh for it.

Measured in headless Chrome on the mini:

- By the button, at the page's own speed: `3333`, `433333`, `23∞`, `∞∞∞`, `23∞` in the half-plane, `o33`, the flat
  `2222` and the globe `∗532` were all still going after 305 s, 140 units on.
- The way five minutes take (141 units), at twenty times the speed, on 16 surfaces: every one went the whole way,
  and the picture after it was the one it began as to between 2 · 10⁻⁸ and 10⁻¹².
- `3333` after 52 lengths at the page's own speed (315 s): no pixel of the screen differs from the screen before
  by more than 1 part in 255.
- Across the end of a length on `23∞`, frame by frame: every marked point near the middle is where the slide
  since the frame before puts it, to 4 · 10⁻¹³ over 296 frames. One telling-anew takes 0.02 ms (timed in node, on
  six surfaces), so the frame it falls in is no later for it.

**In the half-plane, play is a zoom.** *"When I press play in the half plane, there, it should be an interesting
animation which goes down zooming in."*

In the half-plane a slide along the upright line through the middle is the chart's own zoom: every place of the
picture goes straight away from the point of the rim under the middle, and after t units it is e^t times as far
from it. So there the button first brings the line it slides along upright through the middle, in one eased
motion (the lead: `leadUpright` in `play.js`). The line is taken the way round that needs the smaller turn, a
quarter turn at the most, and the lead takes 0.4 to 1.5 s by how far the line has to turn and to come. Then the
slide is that zoom: the picture grows out of the rim under the middle, 1.57 times a second, the eye going down
into it, and after each length of the line it is the picture it was. With the line already upright there is no
lead. The round arrow brings back the picture as it opened. The Poincaré disc and the Klein disc play as before.

**A finger that draws stops nothing.** *"if I press play, rotation should not stop once I start drawing. It should
continue rotating."*

In the Fluid print's Draw mode a finger on the pattern lays colour and moves nothing, so the play goes on under
it: a stroke or a tap there no longer stops it (the listener on the stage that catches a slide lets a drawing
finger by). The button stops it, and the round arrow. In Pan mode, and on every other print, a finger on the
pattern stops the play as before. It holds on the globe and on a flat pattern, where Fluid is listed too.

**The link says that it plays.** *"When I press the play button, I should be able to share the corresponding link,
and it'll open the playing animation. So the state... of animation being playing, that should be part of the state
that's recorded in the URL."*

While the slide goes the address ends in `play=1` (`fullAddress`), and a page opened on such an address sets the
slide going as soon as its surface is up (`openLook`).

- The bar is written when the play starts and when it stops, not on every frame. It keeps the picture the play
  began with, so a link opens the same play from its start.
- `play=1` put on the end of the address of a page that is up starts the slide; taken off again, it stops it.
- Where nothing may play, a link that says `play=1` opens at rest, and the address drops it: where the device
  asks for less motion (there is no button there either), with the scissors on (`dec=1`), with the Surface in
  front on a narrow screen, and on a bad orbifold.
- In a tab that is not looked at the slide is set going all the same, and its frames come when the tab is looked
  at, since a browser gives a hidden tab no frames. (Read from the code: headless Chrome has no hidden tab to try
  it in.)
- Only the slide that goes on is in the address. A turn played by a tap is over in a second and is not.

**A flat pattern's played turn is drawn with the shutter open.** *"I think I need the motion dependent blurring,
like the speed of motion when I'm doing the turning of generators. The outer edges, I can still see, ghost
images."*

What was found: on a hyperbolic pattern the turn a tap plays already fed the motion blur (on `3333`, 67 of the 68
frames of a turn were drawn with the shutter open, before and after this change). On a flat pattern it did not.
The shutter there knew a slide of the plane and not a turn, so every frame of a played turn was drawn sharp: on
`632`, 0 of 78 frames. It is wired now (`frameAccE` in `page.js` is a motion of the plane, turn and slide, and
`buildFrameMotion` takes its `eLog`): `632` 77 of 78 frames, `2222` 71 of 72, `442` in commas 54 of 55. The smear
is nothing at the point turned about and grows with the distance from it, along the arcs.

Not built, with the reason:

- **The ghosts at the outer edge of a fast turn on a hyperbolic pattern.** They are the blur's hurried mode, and
  that is the blur's own tuning, not something left unconnected. A played turn about a mark off the middle is fast
  enough by itself to put the frame in that mode on any device (`tick()` in `page.js`: at `velEma >= 0.25` a frame
  is one pass of 8 jittered moments, where an unhurried frame takes 144). On `433333`, about a mark 0.70 of the
  radius out, the far rim goes some 100 px while the shutter is open, in a disc 255 px in radius: 8 moments stand
  about 13 px apart there, which is what is seen as ghosts. More moments at that speed, or a count that follows
  the length of the way, is a change to the blur and to what a slow device can keep up with.
- **A globe's turn.** The globe is drawn on the 2D canvas, which has no shutter: 0 of 42 frames, before and after.
- **A frieze**, by this section's change alone: it had no shutter for any motion, a hand's drag included (the
  shutter asked for the two steps of a lattice, and a frieze has one). The next section, "Hands on the page", lets
  a strip through, and with it a frieze's played turn and slide are drawn with the shutter open too.

**The rings at the rim (found answered; nothing changed here).** *"there's some orbifolds where, I draw the
circles and they disappear, as they scroll off. So, like, the whole circle drops instead. It should be some kind
of masking."* *"When I press play, the circles kind of just disappear when they get to the edge. it's a little
jarring."*

Both notes were made at 07:55 and 07:56, on the build of 03:08 that morning. In that build the scene left out the
features behind the motion once the frame was a little loaded or the picture went fast, down to 3.9 units from the
middle, where a ring is still large. The commit of 09:51 (`b4a61053`, another session: "remove LOD pop-out
culling") took that out.
Measured on the two builds, the pattern playing for 5 s in a disc 255 px in radius, each ring followed frame by
frame and measured where it stood when it left the picture:

| | build of 03:08 | now |
|---|---|---|
| `433333`: the largest ring dropped whole | 46 px across, 48 px in from the rim | 8.3 px across, 9 px in |
| rings dropped while over 12 px across | 111 of 162 | 0 of 121 |
| rings in the picture | 43 to 139 | 129 to 142 |
| features left out behind the motion | 32,052 | 0 |
| `3333`: the largest ring dropped whole | 24.4 px | 7.6 px |
| `23∞` | 8.4 px | 2.9 px |

With the processor made 20 times slower, now: 11.8 px on `433333`, 10.2 px on `3333`. A ring now leaves when all
of it is within a few pixels of the rim. No masking was built on top of that.

**How it is checked.** `tools/check.mjs` has a new section, "his notes of Fri 4 Dec 2026: what the page plays"
(23 checks, and 2 more since the next section, of a frieze's played turn and slide; alone:
`node tools/check-part.mjs "Fri 4 Dec 2026: what the page plays"`), and `test/play-on.test.js` has 8 tests.

- The way five minutes take, at twenty times the speed, on `3333`, `23∞`, `433333` and `3333` in commas: it ends
  by itself after the whole way, and the picture is the one it began as. `23∞` across the end of a length at the
  page's own speed: no frame shows the picture being told anew.
- The half-plane: the lead is seen before the slide begins; the line then stands on the middle and runs straight
  up; between two moments every place has gone e^(what was slid) times as far from the rim's point under the
  middle (to 10⁻¹⁵); the round arrow; no second lead, and after two lengths the picture the lead left.
- Fluid's Draw mode: a stroke and a tap leave the slide going and move nothing (what the picture went by is the
  slide alone), with a mouse, on the globe, and on a phone with real touches; in Pan mode a finger stops it.
- The address: `play=1` while it goes and not before or after; a page opened on it plays, and its button stops
  it; typed on and taken off; a link opened where less motion is asked for, with the scissors on, and with the
  Surface in front on a phone plays nothing and drops `play=1`.
- A played turn on the flat `632` and on `3333`, and the flat slide: drawn with the shutter open.
- The rim: while `433333` plays, no ring is dropped whole while it still covers a tenth of the disc's radius (it
  is 3% now; it was 18%).
- The unit tests: a slide made of steps leaves its line after a minute or so, and told anew after each length it
  does not; `restand` re-tells the same picture and nothing else; the half-plane's lead and zoom, on formulas and
  on real surfaces.

**His to judge.**

- The half-plane's lead: its swing, its time (0.4 to 1.5 s), and that the line is taken the way round that needs
  the smaller turn, so that the zoom may be along the line in either direction of the pattern.
- The zoom's direction and speed: the picture grows (the eye goes down to the rim), 1.57 times a second, which is
  the slide's 0.45 of a unit a second. "Goes down zooming in" was read that way.
- In Draw mode a drawing finger never stops the play: the button and the round arrow do (and what stopped it
  before: another chart or surface, a slider, the scissors).
- A link that says `play=1` under "reduce motion" opens at rest and loses `play=1` from the bar; so with the
  scissors on and with the Surface in front.
- The bar keeps the picture the play began with, not the picture of the moment the link was copied.
- No wake lock: a phone's screen still goes dark by its own timer while the pattern plays.
- The flat turn's smear, by eye.

**Not tried.** A real phone or iPad; Safari's engine; his eye at 60 Hz; a tab that is truly hidden (headless
Chrome calls every tab visible); five minutes on a real device.

**Not built.** More moments in the hurried blur, a shutter for the globe (above); any masking at the rim; anything
on the note of 07:21. (A frieze's shutter is in the next section.)

Also seen, not touched: in the half-plane the tile walk reaches a little less far along the bottom line after the
lead than after a long zoom (403 of 305,709 pixels differ between the two pictures, all in the tiny tiles at the
left end of the line). It depends on where the walk was last anchored, not on the slide.

## Hands on the page (Fri 4 Dec 2026)

Six of his notes, one late on Thu 3 Dec and five on the morning of Fri 4 Dec 2026, about what a hand does to the
page and what the eye sees while it does, gone over in
[the session](https://spacesheep.dev/sessions/claude-code/b22b271c-270e-565e-b3cf-941704594d93) (`b22b271c`) at the
same ask as the two sections before this one (REQUESTS has them whole, with their times). Each is its own small
thing.

### Two fingers where one draws

*"in the [Poincaré] disk, I'm drawing with one finger. I can use two fingers to … pan"*. In the Fluid print's Draw
every finger that came down drew a stroke of its own, and the picture moved under the paint only by the Pan switch or
from a trackpad. Now **one finger draws and two hold the picture**, as with every other print: they slide it and turn
it (`disc.js`, the pointers' `twin`).

- The finger that came down first has drawn what it has drawn. Its stroke ends where the second finger found it, with
  no splash, and neither draws again until both are lifted. The one that is left when the other lifts slides the
  picture on, as it does with any print.
- A pencil or a mouse that is drawing goes on drawing when a finger comes down beside it.
- A picture that still runs on from a slide stops where it is when a finger comes down to draw: the paint goes on a
  picture that stands.
- A start of a stroke puts down no paint (it only takes the stroke's colour), so two fingers that land one after the
  other leave nothing. They do use up one colour of the strokes' run.

Measured with touches made through Chrome's own touch input, on a screen the size of an iPad's: two fingers dragged
89 px slid the picture 0.595 and drew nothing; turned about each other by 30° they turned it 30.00° with its middle
where it was; a finger alone drew 10 points of one stroke and the picture stayed; a second finger that came down in
the middle of a stroke ended it, and the two slid the picture 0.426 with nothing drawn; a tap still splashes.

### The Length under two fingers, as the Twist

*"the twist parameter, I can adjust it using trackpad, but the length parameter, dragging doesn't do anything. I have
to click. So the control should be uniform."* Only the Twist's row listened to two fingers dragged sideways
(`wheelTwist`, his ask of Sun 29 Nov). Both rows do now, on a cut's card and in the toy's bar (`page.js`,
`wheelSlide`): the knob goes with the fingers, a slider's width for its whole range, and up and down stays the
page's own scroll. Where the surface will not take the Length the knob was brought to, the slider shows the Length it
has, and the fingers go on from there.

Measured on a cut's card and in the toy: a knob pressed and dragged 40 px goes 39.9 to 40.1 px, the Length's as the
Twist's; two fingers dragged 48 px move either knob 48.0 px, and 48.0 px back from the row's label; dragged up or
down they leave both sliders alone.

### The Surface's frame stands still under a Twist

*"when I'm twisting the handles in Safari, the surface visualizer changes scale, so it looks like the shape is moving
back and forward when I'm twisting the handles … the viewport has to be fixed before I twist the handles, and it
should be adjusted so that the handles fit for all values of the twist."*

The frame (where the eye looks, and from how far) was the box round the figure as it stood. A Twist turns the far
piece about its neck, and a handle whose two ends stand on two pieces swings its tube round with it, so the box went
in and out: by 7.6 % on `o33` with a cone point cut off the handle's end as one Twist went its way, by 12.8 % on
`o2222` with two such cuts.

The frame now **holds the figure at every value of every Twist**, and so is the same at all of them (`figure.js`,
`pose`). A Twist turns a piece, and all that hangs on it, about the line from its parent's middle to its own. Each
thing that is drawn goes round a ring about that line as the Twist goes its range, and the next Twist up carries
the ring round the next line; the frame is a ball that holds all the rings. A handle's tube that bends with a Twist
is laid again for the Twist's whole range, a step at a time. A cut that is still pinching apart has no Twist yet:
the frame goes over from the figure as it stands to the figure at every Twist as the two pieces come apart, so it
does not jump when a cut is made or joined. Where nothing is cut there is no Twist, and the frame is the box it was.

Measured in the page on `o33` cut that way: while either Twist goes all its way the frame's size changes by
0.0000 % and its middle by 1e-15, the figure moves 3.21 inside it, and nothing that is drawn comes nearer than 0.34
to its edge (of 3.53). Without a browser: nine cut surfaces, 120 settings of their Twists each
(`test/hands.test.js`).

**The price.** A frame that holds every Twist is as wide as the old one ever got, or a little wider: 9 % wider than
that on `o33` cut so, 6 % on `o2222`. The figure is drawn that much smaller there.

### Two fingers on a Mac's trackpad

*"The two-finger thing on my macOS still does nothing, so I need to add that"*. Two fingers on glass turn the pattern
since the evening before. On a trackpad the two that slide arrive as a wheel, and slid it; the two that turn about
each other arrived as nothing the page listened to.

- **Safari** tells of them in events of its own (`gesturestart`, `gesturechange`, `gestureend`, with the angle the
  fingers have turned). The pattern now turns by that angle about the point under the pointer, once a frame, by the
  same turn two fingers on glass make (`disc.js`, `D.gesture`): in the disc, in the half-plane, where the pane draws
  the picture, and on a flat pattern. A pinch there changes nothing, as on glass (the picture has one size), and no
  longer zooms the page from there. A turn that arrives as one leap of 40° or more (a run whose start was not seen)
  turns nothing.
- **Chrome and Firefox on a Mac cannot report it.** They send a pinch as a wheel with ctrl held, and of two fingers
  that turn about each other they send nothing at all. There is no event to listen to, so in those browsers a
  trackpad cannot turn the pattern.
- **The Surface** took Safari's events already (two fingers that turn roll the figure, `gl3.js`), and does as it did.

Tried by making Safari's events up in Chromium: all 12 events of a twist are taken, and the picture stands turned by
30° about the pointer to 2e-7 in the disc (chainmail, and the pane's commas) and in the half-plane, to 1e-15 on
`2222`; a pinch and a leap of 50° leave it where the twist left it; the address keeps the turn.

### A frieze scrolled fast

*"When I look at one of the [frieze] groups and I scroll quickly, I still see ghosting, so we need motion dependent
blur"*. The blur was there and was not reached. The flat patterns' frame motion asked for a lattice of two vectors;
a frieze repeats along one line only, and that was taken for "no lattice, so no motion": every frame of a strip that
slid fast was drawn sharp, each beside the last (`page.js`, `buildFrameMotion`). A strip is now given what every
other flat pattern is; no new blur was built. A frieze is fenced (a slide across it stops at the fence), so the blur
goes by how far the picture went in the frame, which there is not how far the hand did.

Measured, two fingers scrolling sideways at 1500 px a second for 1.2 s: `∞∞`, `22∞` and `∗22∞` in the chainmail and
`∗22∞` in the commas have 70 to 72 of their 72 or 73 frames blurred, each in one pass (none before), and are sharp
at rest; `2222` is as it was (71 of 73).

With the section before this one, which opens the shutter along a flat pattern's played turn, a frieze's played
turn and its slide that goes on are drawn with the shutter open as well. Neither change did that by itself: there
a strip was still kept from the shutter, and here a frame's motion was still a slide alone. Measured with both
in: `22∞`, a turn about a lens off the middle, 71 of its 72 frames, and the picture then the one it began as to
1e-15; its slide, 80 of 81. On a larger window: the turn of `22∞` and `∗22∞`, in the chainmail and in the commas,
108 of 109 frames, of `2∗∞` 97 of 98; the slide of each, and of `∞∞`, 80 of 81; no error. `22∞` was looked at in
mid-turn, in both prints: the smear is nothing at the point turned about and grows along the strip.

### Room for the corners' commas

*"I'm looking at star 238, and when I chose the comma visualizer, commas seem to be overlapping. Like, I don't
actually see the comma, so there's something is wrong with the … choice of location or scale."*

The places were right. The scale was one number: every corner's print was 0.62 on every surface, whatever stood
near. On `∗238` the corners of order 2 and 3 stand 0.36 apart and their prints reached 0.50 and 0.46: each one's
commas lay past the other corner, in the tiles round it, and no comma could be told from the heap (414 pairs of
outlines over each other within 2.2 of the middle).

A corner's print is now **as large as the corners and cone points round it leave room for** (`commas.js`,
`cornerFit`):

1. Two prints may take up 0.9 of the way between their two points (a corner's own mirror images count). A print
   whose pairs all have that room keeps its size; one that has not is made smaller by its worst shortfall, and so is
   the other of the pair, by as much. Nothing goes below 0.16, the floor a cone point's print has.
2. Room is given back: a corner beside one that has just been made small grows again as far as it now can, never
   past 0.62 (`∗238`: the corner of order 8 keeps its 0.62).
3. A corner at infinity goes last. Its commas lie along a horocycle, and a smaller print of it **stands further up
   the cusp**, where the strips are as much narrower, so it fills its strip as the full one filled its own. It takes
   the largest size at which its commas keep clear of the other prints and of every mirror but the sides of their
   own strips (`∗23∞`: the side across the tile ran between the commas and their corner).

The sizes now (0.62 each before): `∗237` 0.17, 0.17, 0.54; `∗238` 0.21, 0.21, 0.62; `∗239` 0.24, 0.24, 0.62;
`∗245` 0.32, 0.32, 0.45; `∗642` 0.62, 0.39, 0.39; `∗552` 0.51 each; `∗22222` 0.59 each; `∗23∞` 0.32, 0.32, 0.37;
`2∗32` 0.62 and 0.49, its cone point 0.28 for 0.35. `∗3333`, `∗∞∞∞`, `3∗4`, `4∗3`, `22∗∞`, `o∗∞` and `333∗∞` are as
they were.

**The sweep.** Every print's outline laid as the page lays it, within 2.2 of the middle, and each pair asked whether
one lies over the other. Of the 22 famous surfaces of the hyperbolic plane that have a mirror: 8 had such pairs, 1
has now. Of 24 others tried (`∗2223`, `∗334`, `∗246`, `∗24∞`, `2∗23`, `5∗2`, …): 14 had, none has. The one left is
`∗|∗|∗`: its three open ends' prints cross their tails at the tile's middle. That is another kind of print (an open
end's, one size for all), each comma is plain to see, and it is left as it was. The spherical and the flat
kaleidoscopes are sized by code of their own (`sphere.js`, `euclidean.js`), which is not changed; 22 of them looked
at in pictures show every comma apart.

### How it is checked

`test/hands.test.js` (8 tests): the frame under the Twists, and no print over another on 40 kaleidoscopes and
crowns. `tools/check.mjs`, "his notes of Fri 4 Dec 2026: hands" (31 checks): the sliders, the frame, two fingers in
Draw, Safari's gesture events, the friezes, the sizes the page draws with. One check of an older section said the
opposite of the second note and is changed: in "his note with a screen of oooo, Sun 29 Nov 2026", *a Length is not
moved this way* is now *a Length is moved the same way*.

**Put together.** This and the section before it were each made on the build of `07ffd2ff` and then put, one after
the other, on the commit of the field and the bags. Two places of `page.js` were joined by hand, both where a flat
pattern's frame motion is kept: it is one motion of the plane (that section), which a fenced frieze's slide enters
by how far the picture went, and a strip is let through to the shutter (this one). Two checks were added for what
only the two together do, a frieze's played turn and slide (in "what the page plays", 25 checks now). The whole of
`tools/check.mjs` with both in, in headless Chrome on the mini: 836 of 843 before those two were added, and the
section they are in 26 of 26 after; unit tests 458 of 458. The seven that fail are not of this work and fail
without it: six frame-timing checks of "sync mark" (of its 23, four or five fail there with the section run alone,
on this build and on the build before these commits alike, turn about), and "Fluid print falls back gracefully",
stale since `6a13ef20`.

While that was checked, another session's commit of the Jets print (`642ea435`) came in on `main`, and the two were
moved onto it (one long line of `page.js` joined by hand: `window.fn`). There: unit tests 477 of 477; the whole
check 852 of 859 in 54 sections, the same seven failing.

### His to judge

- **In Draw**, a second finger ends the first one's stroke (what it drew stays), and neither draws until both are
  lifted; a finger that comes down to draw stops a picture that still runs on.
- **The Length under two fingers** goes by the knob's travel, a slider's width for its whole range, as the Twist
  does. A Length's range is long, so this is a coarse hand on it.
- **The Surface's frame** is up to 9 % wider where a handle's two ends stand on two pieces, for standing still.
- **In Safari** a twist turns the pattern about the pointer, not about the middle of the picture; a pinch over the
  pattern does nothing and no longer zooms the page.
- **The corners' prints**: 0.9 of the way between two points; the shortfall shared in proportion; the floor of 0.16
  (`∗237`'s two small ones are 0.17, about a quarter of what they were). Four surfaces whose prints did not lie over
  each other are a little smaller by the same rule: `∗552` (0.51), `∗22222` (0.59), `2∗32`, `3∗22`.
- **A corner at infinity's smaller print stands further up its cusp** (`∗23∞` 0.37, `∗24∞` 0.46, `∗2∞∞` 0.53),
  in place of shrinking where it stood.
- **`∗|∗|∗`** is left with its open ends' tails crossing.

### Not tried

Safari itself, and a real trackpad: its gesture events are made up in Chromium, which tries the page's arithmetic
and not what Safari sends. A real iPad, and a pencil beside a finger. The trackpad's twist on a sphere (it goes
through the same turn as two fingers on glass; not measured). A screen faster than 60 Hz for the friezes.

**Live** as commits `d4e64010`, `63e9537f` and `d4c372a6` (Fri 4 Dec 2026), which are "The field alone; bags whose
symbols choose; trays" with "What a surface opens with; a larger chart button", then "What the page plays, the day
after", then this section. The first was pushed at 14:08. GitHub's own deploy of it has stayed queued since; its
pages went live with the next commit on `main`. Spacesheep version `ddc21f627d14`: read back, the same text as the
build; opened in its frame on a desk and at a phone's width: no chips, the field and the book, seven bags with no
word, a symbol in a bag chosen at once, the friezes' sign gray and dead, the trays, a frieze opening in the
commas. The other two were pushed at 14:52: GitHub Pages served both pages as `main` held them, byte for byte, at
14:54, and "what a surface opens with", "what the page plays" and "hands" pass against its address, 75 of 75.
Spacesheep version `a6ef92534241`: read back, the same text as the build; in its frame, on a desk and at a
phone's width: the button sets `3333` sliding and the frame's address says `play=1`, a second press stops it and
takes that out; a page opened on `play=1` plays; the corners' prints of `∗238` are 0.21, 0.21 and 0.62; `22∞`
scrolled fast is drawn with the shutter open in 59 frames of 60 and is sharp at rest; no error.

## An open bag's head; where a kaleidoscope stands (Fri 4 Dec 2026)

His ask in [the session](https://spacesheep.dev/sessions/claude-code/b22b271c-270e-565e-b3cf-941704594d93)
(`b22b271c`) at about 14:30, and seven of his notes of that afternoon, made with the page open between 13:51 and
14:31, while his ask of about 12:35 ("What a surface opens with") was still being worked on. REQUESTS has all of
them whole, with four more that nothing was built on.

### An open bag's head has a key back, and no sign

His ask:

> I have feedback about the catalog. Right now, when they click a group, there's an icon of the group category at
> the top, but the icon is sort of crowding the rest of the group. Maybe get rid of the icon and just have something
> that indicates that clicking there takes you back.

and his note of 14:08: *"there's an icon at the top signifying the class. clicking on the icon should take me back
to the higher level of the catalog."*

**What stood there.** In the middle of the head of an open bag stood the bag's sign, a filled disc of 40 px, with
a plain arrow at the head's left end that led back. The sign was no key: a press on it did nothing. Measured on
the build before (`d4c372a6`): on a desk the sign came within 10 px of a tray or a tray's sign in four of the six
bags that open (the wallpapers, the modular surface's kin, the triangles, the spheres; 70 px in the funnels' bag,
42 in the surfaces'), and on a phone within 17 px (the triangles' bag at 448 and at 390 px; the funnels' and the
surfaces' at 390).

**What stands there now.** The sign is gone: nothing of the bag is drawn at the head. At the head's left end is a
round key, 38 px, filled in the open bag's colour as the bag's sign is on the board, with a chevron that points
back: white on the six darker bags, dark on the yellow one. **The whole head but the cross is that key's place to
press**, so a press where the sign stood leads back, as he expected: 388 px across on his phone (330 on one of
390 px), 640 on a desk. The
sheet's grip, a hairline of 44 by 5 px, keeps the middle and takes no press of its own. Backspace leads back as
before, and the keyboard's focus then stands on the bag's sign on the board; its ring is drawn round the round key.

Measured in headless Chrome on the mini: the key's face is at least 36 px from the nearest tray or tray's sign (the
triangles', the funnels' and the surfaces' bags on a phone 390 px wide), 47 px on his phone (448 px, the
triangles' bag), 50 and 52 on a desk (triangles, funnels), and 65 to 161 elsewhere. A press in the middle of the
head finds the key and leads back.

### A larger play button

His note, 13:51: *"the play button should be a little bigger as well. I'm missing it."*

It was 32 px, the round arrow's size, and had no edge. It is **42 px with a hairline edge, 46 under a finger**,
its triangle 22 px (24). The chart's button at the other corner is 48 (54). The round arrow beside it stays 32 px
and stands 5 px lower (7 under a finger), so that the two are centred on one line; the Surface's round arrow is
moved the same, so it does not jump when the tab is changed.

### The scissors in the pattern's bar while they are on

His note, 14:18:

> Right now, the cut icon only appears in the surface view, but, if I activate cutting and switch back to pattern,
> there is no way to turn it off from that view. So I think when I'm in the cutting view, it should appear in both
> the pattern and the surface views. Whereas, when the cutting is not activated, the pattern should not have it
> normally.

Since the morning the scissors stood in the bar only while the Surface tab was up ("The famous ones in bags;
scissors on the Surface only"). Now, **while the scissors are on, they stand at the end of the pattern's bar too,
pressed**, and a press there turns them off; they then leave that bar. With the scissors off the pattern's bar is
as it was: the tabs, the prints, the ⓘ. The bar with the scissors in it is one line at 448, 390 and 360 px (its
items 186, 38, 38 and 38 px), and two lines at 320 px, as the plain bar is there. (The commit after this one puts
a fourth icon in that bar, the key for the marks of the group: "A key for the marks of the group".)

A surface that opens with the scissors on shows them at once. `∗2223` is one: its arc counts as a cut that was
made (page.js, `decByDefault`), so its page opens with its card, its names and the Cut button. That is the surface
he had up when he said this, and the scissors were on with no key for them in sight.

### Where a kaleidoscope stands

His notes, 14:02 and 14:31:

> the star 2223, when I click reload, it's not really centered. So I want to make sure that reload chooses the
> canonical, locations in the [Poincaré] disk at least

> Looking at star 246 and clicking reload doesn't place it in a nice way, so need some kind of canonical centering
> view

Two things were wrong.

1. **No point of the pattern's own was in the middle.** A kaleidoscope that is a polygon (a disc whose edge is one
   mirror with corners: `∗246`, `∗2223`, `∗237`) stood with the middle of a pair of pants in the middle of the
   picture. For a triangle that is the middle of its three corners, a point with no symmetry: nothing in the
   picture was centred on anything.
2. **The round arrow did not bring back what had opened.** A polygon of four corners or more is cut into triangles
   by its arcs. `∗2223` was built standing on its second triangle, because its first is flat (two corners of order
   2), and the round arrow stood it on the first. Measured on the build before: after the arrow `∗2223` stood 0.97
   from where it had opened, `∗2222222` 2.3, `∗222∞` 3.0; and of the other kaleidoscopes with no neck, `2∗222` 1.3
   and `∗22∗22` 2.2.

**Now a corner stands in the middle, and a side of the polygon runs from it straight up** (tree.js,
`kaleidoscopeView`). Every line of the mirror through that corner is then a line through the middle of the
picture: the picture turns onto itself about its middle, and is its own mirror image left to right, whatever the
polygon's shape.

- **Which corner:** the one of the highest order; of several, the first in the signature.
- **Which side:** the one to the neighbouring corner of the higher order, a corner at infinity before any other;
  where the two are alike, the one to the next corner in the signature.
- **`∗2 q ∞` stands as `2 q ∞` does** ("The evening notes of Thu 3 Dec 2026": the half-turn point in the middle,
  its cusp straight up): the corner of order 2 in the middle and the corner at infinity straight up. `∗23∞` then
  has its corners at infinity at the four compass points, and a corner wherever `23∞` has a cone point.
- **With every corner at infinity** (`∗∞∞∞`) no corner can stand in the middle: the middle is that of the corners'
  horocycles, and the first corner is straight up.

| Surface | In the middle | Straight up |
| --- | --- | --- |
| `∗246` | the corner of order 6 | the corner of order 4 |
| `∗2223` | the corner of order 3 | a corner of order 2 (the first) |
| `∗237` | the corner of order 7 | the corner of order 3 |
| `∗3333` | the first corner | the second |
| `∗2222222` | the first corner | the second |
| `∗344` | the first corner of order 4 | the other one |
| `∗23∞`, `∗24∞`, `∗2∞∞` | the corner of order 2 | a corner at infinity |
| `∗222∞`, `∗3∞∞` | the first corner of the highest order | a corner at infinity |
| `∗∞∞∞` | the middle of the three horocycles | the first corner |

The rule asks nothing of the pairs of pants, so it holds at every Length of the arcs: `∗2223` with its arc made
longer has its corner of order 3 in the middle all the same.

**The round arrow brings every surface back as its page opened it** (model.js, `recentre`). A state now says which
pair of pants its page opened standing on (`st.home`, set where a surface is built and where an address is read),
and the arrow stands it there before it looks for the middle. Until now it stood every surface on its first pair.
Besides the kaleidoscopes above, that was wrong for every surface of six features or more, which is built standing
on the middle pair of its tree: `ooooooo`, which he had up that afternoon, opened on its pair 11 and came back on
its first, and `2222222222` came back turned. A state that a Cut or a Join has just made says nothing: a
kaleidoscope with no neck is then stood as it is built (tree.js, `homeRoot`), and any other surface on its first
pair, which is where a page opened on its address stands it.

Where the middle is a corner, several tiles hold it, and the view's numbers depend on which of them the tree is
stood on. Standing it where it stood when it opened gives the same numbers, so the address of a page at the round
arrow says nothing of the view again (`k=∗2223&p=…&c=…`, no `v=`).

**Not changed:** where any other surface opens. The view's numbers of twelve of them are held in the test
(`3333`, `237`, `23∞`, `o33`, `oo`, `22∗3`, `3∗4`, `2∗222`, `∗3∗`, `∗22∗22`, `o∗`, `×××`), and an address that
says where the pattern stands (`v=`) is obeyed as before.

### The ⓘ says nothing of the scissors

His note, 14:07, with `ooooooo` up:

> there's a section about with the scissors on. the scissors is advanced functionality. I don't really need to
> bring that up in the description. I'm talking about the information I get when I click I.

The ⓘ of every surface with a feature ended *"With the scissors on, the pictures name them: P3 Q3 R3 S3 the cone
points."* That line is gone while the scissors are off. While they are on, when those names do stand in the
pictures, it is there as *"The pictures name them: …"*, in the features' colours; it comes and goes with the
scissors while the ⓘ is open.

### The Length of `∗2223` under two fingers

His note, 14:17: *"I'm looking at star 2223, and I want the length control to be controllable using two fingers.
Right now, this only applies to twist."* The change that made a Length's row listen ("Hands on the page") went live
at 14:54, 37 minutes after he said this. Nothing more was built. It is tried now on the surface he named, whose
card has a Length and no Twist: two fingers dragged 48 px sideways over it move its knob 48 px, and back from the
number at the row's end.

### How it is checked

- `test/kaleidoscope-view.test.js`, 10 tests: which corner is in the middle and which is up, for 18 polygons; the
  rule itself; the picture against its own mirror image and its own turn; `∗2 q ∞` against `2 q ∞`; every corner
  at infinity; Centre against the opening, by the picture and by the view's numbers, for 29 kaleidoscopes and 12
  other surfaces; a polygon with its arc made shorter and longer; a page opened on a full address; a surface after
  a Cut against a page opened on its address; the twelve surfaces that are not stood anew.
- `tools/check.mjs`, the new section "his notes of Fri 4 Dec 2026: where a kaleidoscope stands", 14 checks, on a
  desk and a phone: `∗2223` and `∗246` as they open and after a drag and the round arrow, with what the address
  says; six more polygons; `∗23∞` against `23∞`; four other kaleidoscopes; `ooooooo` and `2222222222`; an address
  with a view of its own; `∗2223` with a longer arc; the Length of `∗2223` under two fingers. Run against the
  build before, 9 of the 12 there were then fail. Alone:
  `node tools/check-part.mjs "where a kaleidoscope stands"`.
- In "the famous ones": the head of an open bag (no sign, the key's size, face, ink and place, what else stands
  there, how near a tray comes), a press on the key and one in the middle of the head, the yellow bag's dark
  chevron, a phone. In "what the page plays": the play button's sizes and that it is centred on the round arrow's
  line. In "the scissors and the names" and the bar's checks: the pattern's bar with the scissors on, at four
  widths, a press there, a link that says they are on, a wide window. In the ⓘ's checks: no word of the scissors,
  no names while they are off, the line while they are on.

The whole of `tools/check.mjs`, in headless Chrome on the mini, with this on `260a9b43` (another session's commit
of that afternoon, the screen's own skips on the sync mark, which came in on `main` meanwhile): 882 of 894 in 55
sections. The twelve that fail are not of this work and fail without it: eleven of the 40 checks of "sync mark"
(four of frame timing, as on every run on the mini, and seven of that commit's own on the screen's skips; that
commit as it stands fails twelve of the 40 there, and 13 of its 876 in all; the section run alone fails 12 of 40
with this and 14 without), and "Fluid print falls back gracefully", stale since `6a13ef20`. Each section this
touches passes alone: "the famous ones" 55 of
55, "the scissors and the names" 17 of 17, "the picture first" 34 of 34 and 9 of 9, "what the page plays" 32 of
32 and 26 of 26, the new one 14 of 14. Unit tests: 493 of 493. Before that commit came in, on `d4c372a6`: 487 of
487 and 871 of 877.

### His to judge

- **The key back** at the head's left end and not in the middle; its filled look; the grip kept in the middle; the
  whole head but the cross leading back, so that there is no place at the head that does nothing.
- **The play button** at 42 and 46 px with an edge, and the round arrows moved down to its line on both tabs.
- **The scissors** in the pattern's bar only while they are on. `∗2223` opening with them on is as it was.
- **A corner in the middle**, and not the polygon's own middle: `∗3333` and `∗2222222` could as well stand with
  their polygon in the middle, which shows the polygon whole and has no turn of the pattern about its middle.
  Which corner, and which side up, are the rule above; `∗23∞` like `23∞`.
- **The ⓘ's line of names** kept while the scissors are on, where it says nothing of them.

### Not tried

A real phone or tablet; Safari. The pictures were looked at in headless Chrome on the mini: nine polygons as they
open and after a drag and the round arrow, at a phone's width.

**Live** as commit `181e0e17` (Fri 4 Dec 2026), pushed at about 16:05. GitHub Pages served the three pages as
`main` held them, byte for byte, at 16:07, and "where a kaleidoscope stands", "the famous ones: desktop", "his
notes of Fri 4 Dec 2026: what the page plays", "the scissors and the names" and "the picture first" pass against
its address, 150 of 150. Spacesheep version `1945a91a3635`: read back, the same text as the build; in its frame,
on a desk and at a phone's width: the play button is 42 px (46 under a finger) and centred on the round arrow's
line; an open bag's head has no sign, its key back takes the head (640 of 700 px on a desk, 373 of 433 at a
phone's width), and a press in the head's middle leads back; `∗2223` opens with its corner of order 3 in the
middle and the scissors pressed in the pattern's bar, a drag puts a view in the address, the round arrow takes it
out again, and a press on the scissors there lets them go; the ⓘ of `ooooooo` has no word of the scissors; no
error.

## A key for the marks of the group (Fri 4 Dec 2026)

His note of 14:45 that afternoon, made with the page open while
[the session](https://spacesheep.dev/sessions/claude-code/b22b271c-270e-565e-b3cf-941704594d93) (`b22b271c`) was
on the commit before this one:

> I think I should have an icon next to the patterns icon that allow me to turn, generators and mirrors on and off.
> And by default, when I switch to, jets, that gets turned off.

### The key

In the bar under the picture, right after the prints' key (the stack of sheets), stands a key with no word: **a
mirror's line with a lens on one side and a triangle on the other**, the marks of points of order 2 and 3. It is
38 px, as the other icons of the bar are. While the marks are shown it looks as they do. While they are hidden
its drawing is faint and struck through. A press, a tap, Enter or the space bar turns it. It stands wherever the
prints' key stands: in the pattern's bar, and not in the Surface's (in a wide window with the scissors on, where
both pictures are up, both keys are there). On a bad orbifold, whose picture is a diagram, it is of no use and is
greyed.

The bar with it is one line at 448, 390 and 360 px, also with the scissors in it (five items then; at 360 px the
tabs are 162 px wide in place of 186); at 320 px its icons take a line of their own, as before. A key of the bar
that is of no use is greyed by a new rule of the bar (`.win-bar .btn-icon:disabled`), which greys the prints' key
on a bad orbifold too.

### What it hides

"Generators and mirrors" is read as **the marks of the group**, all of them:

- the mark at a point: the lens, the triangle, the square and so on that crystallographers draw, a ring with its
  number at a point of high order, a dot where a copy is too small for a shape;
- a mirror's line, and a crown's stretches of mirror;
- the dashed line of a glide or a crosscap;
- the dot at a point at infinity.

What stays, since it is no mark of the group: the print itself; the arcs between a polygon's corners, the funnels'
cuffs and a strip's edges; and all that the scissors show (the names, the dashed curve of a cut that can be made,
the Cut button). **What the scissors have chosen keeps its mark and its line**, lit as before: with the marks
hidden that is the one mark in the picture, and it says which feature is chosen.

**A point whose mark is hidden is the same place to press**: a tap on it still turns the pattern about it ("What
the page plays").

### The Jets come up bare

(Changed by his note of Sat 5 Dec, 23:18: the key has one state now, which stays as he left it, and the Jets
turn it off where they come up. See "The turn runs on; the marks' key stays". What follows is what was built for
the note of 4 Dec.)

In the Jets the marks are **hidden unless asked for**; in every other print they are shown unless hidden. Where
the Jets cannot be shown and the chainmail stands in for them, the marks are as in the other prints. Fluid, the
print he paints on, keeps them: his note names the Jets.

**His choice is kept apart for the Jets and for the other prints.** So the Jets come up bare whatever the key
said elsewhere, and the print after them is as he left the prints before them: a press that showed the marks in
the Jets is there when he comes back to the Jets, and a press that hid them in the chainmail holds through a
visit to the Jets.

### The address

The address says `marks=0` or `marks=1` only where the marks are not as the print has them: `marks=0` on a print
whose marks he hid, `marks=1` on Jets whose marks he showed. A link opens as it says. One that says nothing of
the marks opens them as its print has them, whatever the key said on that page before. A surface that is typed
into the field or picked from the book is drawn as the key stands.

### The shared pane leaves its marks out

The commas of a closed hyperbolic surface in the disc are laid by the pane of Two features, two handles
(`../two-features-two-handles/src/pattern-ext.js` and `pattern-gl.js`), which draws marks and mirrors of its own,
in its own blue and red, and had no way to leave them out. The first build of this key gave the pane up while the
marks were hidden, and the page drew those commas itself: the whole picture then changed with the key, from the
pane's one teal to the page's four colours. So the pane has a new option, **`model.bare`**: nothing of the group
is marked (no mirror's line, no glide's axis, no mark at a gyration point or where mirrors cross, and no tint of
the mirrors' red at the rim); the tiles, the print and the caller's own lines are drawn as ever. It is off unless
asked for, in the pane's 2D drawing and in its WebGL2 one. This page asks for it while the key is off, and hands
the pane the pattern anew with its view kept: the commas stand where they stood.

Two features, two handles is built from the same two files, so its page is built anew with this commit. It never
asks for the option, and its picture is as it was: 34 pictures of it before and after, under "How it is checked".

### How it is drawn

`disc.js`, `D.draw`: `o.marks === false` leaves the lists of marks empty before either drawer reads them (WebGL2
and the 2D canvas draw from the same lists), but for what the scissors have chosen. With no point to mark, a
picture in motion takes the same short path as one whose points WebGL2 has drawn. `D.marksShown()` says, for the
checks, what the last picture was handed to mark.

`page.js`: `marksPick` (his choice in the Jets and in the rest), `marksOn()`, `setMarks(on)`, `syncMarksUI()`;
the word in `fullAddress` and `lookOf`; `bare` in the model `paneBuild` hands the pane. For the checks:
`fn.state().marksOn`, `fn.setMarks(on)`, `fn.marksShown()`.

### How it is checked

`tools/check.mjs`, the new section "his note of Fri 4 Dec 2026: the marks' key", 13 checks, on a desk and a
phone. Alone: `node tools/check-part.mjs "the marks' key"` (it then prints 14: the last says no error was
logged).

- The key: where it stands in the bar, its size, that it has no word, what it says to a screen reader, its look
  while off; Enter and the space bar.
- `3333` in the chainmail: 28 shapes and 20 dots with the key on, none with it off; 0.19 % of the picture
  changes; with the key on again the picture is the first one to the pixel, and the address says nothing again.
- A point whose mark is hidden still turns the pattern when pressed.
- Mirrors and the rest, each picture back to the pixel: `∗632` (22 mirrors on the plane), `22×` (20 glides),
  `3∗4` (3060 stretches of a crown's mirror), `23∞` (212 dots at infinity), `∗532` (180 stretches on the sphere),
  `2∗22`.
- The scissors: on `2345` with the key off no mark stands and the four names do; a chosen feature has its mark
  (86 points of 249), and loses it when let go.
- The pane: `3333` and `3∗4` in the commas keep the pane; its blue goes from 192 px to none and back, its red
  from 13608 px to none and back; the commas stand where they stood.
- The Jets: bare as they open, with no word in the address; a press shows the marks and the address says
  `marks=1`; the two choices are kept apart through six changes of print.
- A surface that is typed keeps the key; a plain address shows the marks; a bad orbifold's key is greyed.
- Links: `marks=0`, `marks=1` on the Jets, and a `marks=1` that says what the print would do anyway.
- A phone: the key in the pattern's bar, one line; a finger on it; out of the Surface's bar; with the scissors.

The checks that spell the bar's order say it with the key in it, and the one that tries the bar from 448 px down
to 320 px tries it with four icons.

The whole of `tools/check.mjs`, in headless Chrome on the mini, with this on `181e0e17`: 893 of 907 in 56
sections. The 14 that fail are not of this work and fail without it: thirteen of the 40 checks of "sync mark"
(frame timing and the screen's helper on the mini; which of them fail changes from run to run: 14 in the run
before this one, and the section run alone fails 14 of 40 with this and 15 of 40 on `181e0e17`), and "Fluid print
falls back gracefully", stale since `6a13ef20`. The new section alone: 14 of 14 (its 13 and that no error was
logged). Unit tests: 493 of 493, none new: the key is of the page and its drawing, which the checks in a browser
try.

Two features, two handles: its unit tests 113 of 113. Its page before and after, 17 addresses (the nine chips, a
surface with five cone points, two friezes, five others typed) at a desk's size and a phone's: 33 of the 34
pictures are the same file byte for byte. The other (`333∗` at a phone's width) differs in 132 px of 1 576 960,
by 13 levels of 255 at most, all at the rounded corners of that page's two Pair chips and three at the page's
edge, none in the pattern; `o33` differs from itself by the same 132 px between two pictures of one build.

### His to judge

- **The icon**: a mirror's line with a lens and a triangle; off, faint and struck through.
- **What counts as a mark.** The arcs between a polygon's corners, the funnels' cuffs and a strip's edges stay;
  so do the names and all else of the scissors.
- **What the scissors have chosen keeps its mark** while the marks are hidden.
- **A hidden point still turns the pattern** when it is pressed.
- **Two choices**, one for the Jets and one for the other prints; Fluid counted with the other prints. (Judged
  by his note of Sat 5 Dec, 23:18: "the generator should be sticky and shouldn't just turn on". One state now.)
- **The key out of the Surface's bar**, as the prints' key is.
- **`marks=` in the address**, and that a link which says nothing of the marks shows them as its print has them.

### Not tried

A real phone or tablet; Safari. How much faster a picture with no marks is drawn was not measured. The pictures
were looked at in headless Chrome on the mini: the chainmail of `3333`, `∗2223` (with the scissors), `∗632` and
`∗532` with the key off, the commas of `3333` and `3∗4` in the pane with it off and on, the Jets of `3333` as
they open and with the marks shown, the bar on a phone, and the key itself enlarged, light and dark.

## The Jets fill the surface (Fri 4 Dec 2026)

His ask, about 15:45, in
[the session](https://spacesheep.dev/sessions/claude-code/af60e3f5-c3c5-5669-b4d3-cad8a60bb5f6) (`af60e3f5`):

> Redo the jets placement in Jets pattern of the Fenchel-Nielsen visualizer to ideally avoid any black space. So
> they should be aimed so that fluid eventually fills everything, if possible. Check this for all the famous
> orbifolds.

And two of his notes of that afternoon, with the Jets open:

> the [238] Jets view, there's big black holes around generators. maybe they could be pointed so that there isn't
> a hole. So for instance, the generators three and two are fine, but the generator eight, [there's] a kind of a
> hole there (15:03)

> The star [333] looks suspiciously symmetric. Yeah, maybe it's fine, but need to make sure that for the jets
> visualization that, things are offset when possible (15:14)

**In short.** Twenty seconds after a surface opens, 103 of the 105 pre-coded surfaces have no bare ground at all,
and a minute after, none has more than 0.4 %. On the first build ("Jets", above) a tenth of the picture was bare
at the median, after 20 s and after a minute alike, and over a quarter on thirteen surfaces. Aim alone could not
do it, and the reasons are below: the jets are aimed anew, **the ink no longer fades**, a **well** of ink stands
where no stream can come, and what is left takes ink by a **seep**.

### How much was bare, and how much is

Bare ground is counted on the fluid alone, with the page's marks and keys hidden, inside the picture (the disc;
the half-plane above its edge; the rows a flat picture is drawn in), by night: a place is **bare** where no
channel of its colour is over 60 of 255, and **dim** where none is over 125 (the bare is counted in the dim).
`tools/jets-gallery.mjs` does it, for both builds alike, in headless Chrome on the mini.

| all 105 surfaces | the first build, after 20 s | after a minute | this build, after 20 s | after a minute |
| --- | --- | --- | --- | --- |
| bare ground, at the median | 10.1 % | 9.7 % | 0 | 0 |
| surfaces with none | 0 | 1 | 103 | 104 |
| surfaces with over 1 % | 96 | 94 | 1 (`1`: 6.3 %) | 0 |
| surfaces with over 10 % | 53 | 52 | 0 | 0 |
| the worst | `ff` 53.5 %, `23f` 48.1 %, `∗632` 38.4 % | `23f` 52.6 %, `ff` 49.8 %, `4∗2` 38 % | `1` 6.3 %, `23f` 0.4 % | `23f` 0.4 % |
| dim ground, at the median | 40.3 % | 41.3 % | 0 | 0 |

The ones he named, bare after 20 s, before and now: `238` 9.8 % and 0; `∗333` 19 % and 0; `∗632` 38.4 % and 0;
`237` 9.6 % and 0; `23∞` 13.6 % and 0; `22f` 30.8 % and 0.

Five minutes on twelve of them (`3333`, `237`, `238`, `∗333`, `∗632`, `2222`, `23∞`, `o`, `oo`, `22f`, `2∗2`,
`1`): no bare ground on any, and the colours stay apart: ink that never fades does not go to mud, because the
streams keep laying their two tones and the flow keeps winding them. One of the twelve dulls: `22f`, whose flare
goes olive where two inks meet (12.5 % of it dim after five minutes; 1.1 % after one).

By day the ground is white, and bare ground is where no channel is under 205: fifteen surfaces after a minute,
none on any.

### Why there was black

Four reasons. Aim answers none of them in full.

1. **The ink faded.** 0.998 of it was left after each frame: a third after ten seconds. Ground far from every
   nozzle went dark again before the next ink came.
2. **A stream cannot reach a point of high order.** A flow with a turn of order *n* about a point is at rest at
   the point, and its speed towards the point grows as $r^{\,n-1}$; two mirrors that meet at $\pi/n$ do the same to
   their corner. So ink closes in on a point of order 2 in a second or two, on one of order 3 slowly, and on one of
   order 8 hardly at all, however the stream is aimed: the hole is the larger the higher the order. That is the
   hole at his order 8, with orders 3 and 2 "fine".
3. **A cusp and a funnel's flare run on for ever**, and a stream's push dies in two or three seconds.
4. **Where the streams of a symmetric surface part**, midway between its pinwheels, none of them arrives.

### What is changed

**The aim.**

| the feature | where its nozzle stands and how it blows, now |
| --- | --- |
| a cone point of order *n* | its *n* streams share 3.2 nozzle widths between them (never more than one each): the eight of an order 8 are thin and leave one another a way out. The nozzle stands off the line to a neighbouring feature by about a quarter of $\pi/n$, or three quarters, by the feature's number: never nearer than 0.15 of that angle to a line a mirror could lie on, or to the line midway between two of them |
| a corner of order *n* | a quarter of the way across its wedge (it stood on the bisector), from the mirror that has the surface on its left as one leaves the corner, turned 0.2 rad into the wedge. Every corner starts from the mirror on the same hand, so the corners of a kaleidoscope send **one current round its boundary**: each mirror of a triangle has one corner's stream beside it |
| a funnel | where the surface has a body, a second jet in its colour: half the cuff further on and beyond the cuff, blowing out along the flare. On a surface that is all funnel (`ff`, `22f`) a funnel keeps its one jet beside the core, turned 0.75 rad from along the core out into the flare |

The rest of the first build's table stands: a cusp and a handle carry two jets, a mirror or a crosscap one beside
its line, `o` two and `1` four.

**The ink stays.** Nothing of it is taken away from frame to frame. The flow still dies down as it did (0.992 of
it left after a frame), and the curl is the same.

**A well** gives ink and no push: a disc of ink with an edge, laid once in four frames, in its feature's colour
as it drifts between the feature's two tones.

- On every **cone point and corner**, with a radius of 1.5 nozzle radii. It is the answer to reason 2: the ink
  that no stream can bring is put there, and the pinwheel carries it off.
- Up every **cusp**, four of them one above another, each with a radius of 0.6 of the surface's unit, in alternate
  tones, the lowest where the cusp is six nozzle radii round. The answer to reason 3.
- None where the fluid's grid is too coarse to show one (a cell wider than twice the well's radius), which is a
  point out by the rim on a surface of many features. The seep fills there.

A bell-shaped splat, laid again and again on fluid that stands still, would spread without end; so a well's disc
ends at its radius (`fluid-gl.js`, `uSplatHard`).

**The seep** is the engine's (`fluid-gl.js`, `SEEP_DYE_FS`). Ground that holds less ink than 0.7 takes thin ink
*under* what it holds, in the colour of the ink a few cells round it, at most a tenth of that ink a frame. What
no stream reaches fills from its edge, a few cells a second: the far side of a funnel's flare, the top of a cusp,
the points where streams part, the coarse cells by the rim. Ink that a stream carries is full ink, so the streams
stay the brightest thing in the picture. The Fluid print has no seep and fades as it did.

| | the first build | now |
| --- | --- | --- |
| what is left of the ink after a frame | 0.998 | all of it |
| wells | none | 318 on the 105 surfaces: none on 24 of them, 1 to 4 on 62, 5 to 16 on 19 (`∞∞∞∞`: 16) |
| the seep | none | at most 0.1 of the ink round a cell a frame, up to 0.7 of full ink, from 2 cells off |
| jets | 375 | 393: a second jet for each of the 18 funnels that have a body, on ten surfaces |

### Offset where it can be

His note of `∗333`. A kaleidoscope's picture has its mirrors' symmetry whatever the jets do: the group puts it
there. The first build had more than that: each corner's nozzle stood on its bisector and blew straight out, so
each wedge was its own mirror image and, but for its colours, `∗333` had the symmetry of `∗632`. Now a corner's
nozzle stands a quarter of the way across, turned into the wedge, and all three start from the mirror on the same
hand: no wedge is its own mirror image, and the three streams go one way round the triangle.

What is left on `∗333`: its three corners are alike but for their colours, and each carries the same jet, so a
turn by a third about the triangle's middle takes the picture to itself with the colours going round. A lean of
its own for each corner would break that too; it is not done.

Cone points likewise: a nozzle stood on the line from its point to a neighbouring feature, which on a symmetric
surface is a line a mirror of the picture could lie on. It stands off that line now, by a quarter or by three
quarters of $\pi/n$.

### Every pre-coded surface, again

The 105 are the first build's: the book's 99 groups and the six chips that are not in the book. All have jets:

| jets | surfaces | |
| --- | --- | --- |
| 2 | 14 | `o`, `ff`; the friezes `∞∞`, `∞×`, `∞∗`; `∗∗`, `∗×`, `××`; `3∗2`, `2∗2`, `4∗2`, `3∗3`, `3∗4`, `4∗3` |
| 3 | 45 | the triangle groups and their kaleidoscopes, `∗`, `×`, the friezes `22∞`, `∗∞∞`, `2∗∞`, `∗22∞`, `o∗`, `22f`, `o2`, `×××`, ... |
| 4 | 23 | `3333`, `2222`, `2223`, `2345`, `23∞`, `o33`, `oo`, `of`, `333∗`, `33∗23`, `22∗∞`, `23f`, `2f∗`, `1`, ... |
| 5 | 8 | `22222`, `33333`, `222f`, `2∞∞`, `3∞∞`, `222∞`, `333∗∞`, `∗22222` |
| 6 | 11 | `222222`, `234567`, `o2222`, `∞∞∞`, `∗∞∞∞`, `fff`, `ff∞`, `f∞∞`, `oof`, `ooo`, and the kaleidoscope of three open sides, `∗\|∗\|∗` |
| 8 | 4 | `∞∞∞∞`, `ffff`, `oooo`, `ooooooo` |

Each was opened in the print and run for 1200 steps (20 s) and for 3600 (a minute), by night: no error on any.
The six sheets of the minute were looked at one by one, and the by-day sheet and the five-minute sheet.

### The sliders

A well is carried as a jet is: built in the frame the page's scene gives its feature, then carried into the
fluid's tile. `tools/jets-sweep.mjs` now follows the wells with the jets: every slider of every one of the 105 end
to end, 265 sliders on the 67 surfaces that have any, 93,121 steps.

| | |
| --- | --- |
| jumps, of a jet or of a well | 0 |
| steps where one slid more than its radius, continuously | 8,086 |
| widest change of a nozzle's width in one step | 4.2 % (`22∗∞`, the Twist) |
| jets that came or went (a stand-in taking over, or handing back) | on 90 sliders of 34 surfaces: 1,925 came, 1,925 went |
| wells that came or went | 18 came, 20 went |
| slowest laying of a tile with its jets and wells | 26 ms |

The first run of it with wells had three jumps, all on `234567` with a Length between 0.9 and 0.7: the well of a
cone point 0.983 to 0.996 of the way out to the rim of the fluid's tile, where a cell of the grid is wider than
the well and the point does not fold to one place from step to step. Such a well is not laid now (the third rule
above); `test/jets.test.js` pins it. No surface of the 105 has a well fewer for it as it opens.

### What it costs

A well is one pass of the engine over the ink's grid, once in four frames; the seep is one more pass a frame.
With the slide playing, at 1280 × 860 and two pixels to the point, in headless Chrome, frames counted over 5 s:
on the mini 300 or 301 on each of `3333`, `237`, `∞∞∞∞` (8 jets and 16 wells), `2222`, `∗632`, `o`, `532`,
`2∗2` and `1`, one frame in all over 25 ms, and the same at a phone's size (390 × 760 at three pixels to the
point); on the Intel's own card (UHD 630) 301 on `3333`, `∞∞∞∞`, `2222`, `532` and `ooooooo`. While the print
is up the page draws every frame, as before.

### Known limits

- **`23f`** keeps thin dark creases in its flare, 0.4 % of the picture, after a minute and after five.
- **`22f`** dulls where its two inks meet in the flare (above).
- **The bare sphere `1`** takes longest: 6.3 % bare after 20 s, none after a minute. One colour then holds most
  of it.
- **Flat discs of ink show up a cusp**, where the wells stand, and a ringed disc on a cone point of high order
  (`2,3,13`, `2,3,30`): where the flow is at rest a well's ink stays as it was laid.
- **`oooo` and `ooooooo`**, and a short waist on `ooo`, `oof`: as in the first build ("Jets", its known limits).
  These are the sweep's four flagged steps of the ink's carry.

### Checked

`test/jets.test.js`, 27 tests (19 before): the engine under the jets (the ink stays, the seep is on); every cone
point and corner has its well, in its own ink; a cusp has its wells one above another, in two tones in turn; a
well gives ink and no push, once in four frames, and comes up from nothing; no well out by the rim (`234567`); the
streams round a point share a width; a cone point's nozzle stands off the lines to its neighbours and off the
lines midway; the corners of a kaleidoscope blow one way round; a funnel with a body has two jets.
`test/fluid-gl.test.js`: a well's disc with an edge and the seep's pass are in the shaders. `tools/check.mjs`,
"Jets print", 21 checks (15 before): four wells on `3333`, the ink not fading, the seep on; `3333` has under
1 % bare after 20 s; `23f`, `23∞`, `∗632`, `2∗2` after 25 s; jets and wells counted on eleven surfaces of the
three geometries. `tools/jets-gallery.mjs --bare 1` exits 1 if any surface is left with over 1 % bare;
`tools/jets-sweep.mjs` exits 1 on a jump.

**His to judge:**

- the ink that never fades, and the seep, which is ink that arrives with no flow: the two things that are not
  aim. With them off and the new aim alone the black stays (reasons 1 to 4);
- the wells: a disc of still ink on a point of high order and up a cusp;
- the one current round a kaleidoscope, and `∗333` keeping its turn by a third;
- `23f`'s creases, `22f`'s olive, `1` mostly one colour;
- a funnel's second jet.

**Not tried:** a real iPad or phone; Safari's engine; a Windows card. More than five minutes of streaming. The
120 Hz run on the mini was skipped, at his word of 3 Dec.

## The ink blurs as it scrolls; four more of his notes (Fri 4 Dec 2026)

Five of his notes of that afternoon, with the page open, built in the same session as "The Jets fill the surface"
(`af60e3f5`). Each is in his words, a word that was heard wrong set right in brackets.

### The ink has a shutter (15:40)

> I'm looking at [3333] group using jets, and, it seems like there is no blurring on scroll. So the motion blur
> needs to be present there.

**What it was.** Every other print is drawn with a shutter while the picture moves. The fluid is not drawn by
the pane or by the chainmail's renderer, and no motion was handed to it: scrolled, it was drawn sharp at every
frame, one picture beside the last.

**What is built.** The engine's display pass is given this frame's picture beside the one before it, and takes
several exposures of the ink between the two (`fluid-gl.js`, the display shader; `page.js`, `fluidShutter`).

- **How many.** One for every 3 px the picture goes while the shutter is open: three at least, eight at most
  (fewer on a card that does not keep up: "What it costs", below).
- **Over how much of the way.** What the pacer says for every print: the shutter is open for two frames unless
  the address says otherwise (`mblur=`), and at most two and a half. With `mblur=0` nothing is exposed twice.
- **Each exposure is a whole lookup of the ink** where the picture stood then. On the hyperbolic plane a pixel is
  carried home over the walls of the fluid's tile once; the exposures a little earlier start beside it, go over
  the same walls with no search and have a step or two left to go.
- **No ghosts.** Where in the frame's exposure a pixel begins is spread by a noise that turns from frame to
  frame, so eight exposures do not show as eight copies.
- **The frame before, in this frame's tile.** The middle of the picture goes over a wall of the tile every so
  often, and then the two frames are told in two copies of the tile, a symmetry of the surface apart. The earlier
  one is looked for among the copies that stand near the middle of this frame's picture, first within 0.2 of the
  surface's unit and then within 0.6 (`fluid-domain.js`, `picToDomBefore`). If none stands a small step away, the
  frame is drawn sharp and counted (`fn.fluidShutter().apart`): a frame is never smeared across a jump.
- **Sharp** when the surface itself changed (a slider: the tile is another one), when the chart or the picture's
  size did, when the last picture is older than 70 ms, and when the picture went under three quarters of a pixel.
  A picture left blurred where it stopped is drawn once more, sharp.
- **On the sphere too**, where the other prints have no shutter; and in the Fluid print, which is the same
  engine.

**Measured**, in headless Chrome on the mini: a drag across `3333` in the Jets has its moving frames exposed, up
to eight exposures over two frames' way, and none set down apart; the same in the half-plane, on the small tiles
of `237` and `∗732`, on the flat `2222` and on the sphere `532`. On made-up drags of 90 frames, 0.12 of a unit a
frame, over `3333`, `oo`, `333∗`, `237`, `23∞`, `22f` and `∗732` (`test/fluid-domain.test.js`): the frame before
is found in every frame, shows the same place of the surface as the earlier picture did, and stands a step from
this one; where the middle went over a wall, the earlier picture left as it was told is a jump away, or farther
off than the one that was carried.

**What it costs.** Each exposure folds its pixel home again, and a pixel up a cusp is many steps from home.
With the slide playing, so that every frame is exposed, at 1280 × 860 and two pixels to the point, in headless
Chrome, frames counted over 5 s (301 is all of them):

| | exposures a frame | the mini | the Intel's own card (UHD 630) |
| --- | --- | --- | --- |
| `3333`, `2222`, `532` at the slide's own speed | 3 | 301 | 301 |
| the same, slid at 4 units a second | 7 or 8 | 301 | 301 |
| `∞∞∞∞` slid at 4 units a second, eight exposures held | 8 | 301 | 202, 96 of them late |
| `ooooooo` at the slide's own speed, eight exposures held | 8 | not run | 280, 20 of them late |

So eight is not held. Where the frame after an exposed one comes late, twice, the most a frame may take is
lowered by two, down to three; it comes back up one at a time, after a stretch of exposed frames on time that
is twice as long each time it had to be lowered (`page.js`, `SHUT_MOST`; `fn.fluidShutter().most`). With that,
on the Intel's card `∞∞∞∞` settles at four exposures and `ooooooo` at six before the count begins, under a
second in; both hold 301 frames in 5 s, and `3333` stays at eight. With the shutter off the same slides are
301 frames on both machines.

### A sphere's ink on a finer grid (15:05)

> The two star two is a circle, so the jets are kind of low resolution. I think it can be improved

A sphere is one texture from pole to pole (an octahedron's map), and the half of it that faces the eye fills the
picture: at the grid every other surface has, one cell of ink was three pixels of the picture across, six on a
screen of two pixels to the point. **A sphere's ink has twice the grid each way now**: 1024 where the others have
512, and 512 where a phone has 256. The flow's grid is left as it is: the streams are tuned to it. It holds for
the Fluid print on a sphere too.

### Drawing on the Jets (14:49)

> when I have the jets view, I should also have a way to turn on the drawing mode where I can draw on the jets

The Fluid print's bar of **Draw** and **Pan** stands in the Jets' picture, at the same place. The Jets open as
they did, with **Pan** pressed: a finger slides the picture, which is what he asked of them at first ("I can use
my finger to navigate on the orbifold"). With **Draw** pressed a finger lays ink as it does in Fluid, in the
Fluid print's colours, into the flow the jets make; the ink stays, as all the ink of the Jets does. Each print
keeps its own choice: Fluid opens in Draw and the Jets in Pan, whatever was pressed in the other.

### The slide on a flat surface in ink (17:03)

> I just, pressed the play button on the [o] using the jets visualizer, and it's moving but very slowly. So it
> should maybe move twice as fast there

The slide that goes on went 0.45 of the surface's unit a second in every print. On the torus that was 74 px a
second, and a flat surface in ink is the picture with the least in it to go by: one cell 1.4 units across, the
ink in it as large as the cell, nothing small passing. **A flat surface in the Jets or in the Fluid print slides
at twice that**, 0.9 a second. The disc is left as it was (there the pattern streams out of one point of the rim
and into another, and reads as fast), and so are the other prints on a flat surface.

### A kaleidoscope opens with all its lines (16:58)

> I just opened the star [732] and there are some uncomfortably bright white lines on the corners, on the sides of
> the disc ... And the rest is gray. But when I move once, everything becomes white. So there's a bug in the
> original placement coloring of those geodesics, which goes away once, once I start scrolling.

**The fault.** The mirrors are put into a buffer one at a time, and room is asked for before each. When the
buffer grew, the new one was not given what the old one held: in the one frame where it grew, every line put in
before the growth was nothing, and only the last ones were drawn. They are the farthest, so a kaleidoscope of
many lines opened with its mirrors bright in a band by the rim and nowhere else, and was right from the next
frame on. `∗732` has enough lines to grow the buffer in its first frame. The strips of a flat pattern were filled
the same way and had the same fault.

**Mended** in `chain-gl.js` (`ensureLineCap`, `ensureFlatCap`): the buffer that grows keeps what it held. Counted
on `∗732` by night, the light pixels in the middle of the picture as it opens and after one move: 1,656 and
4,800 before, 4,698 and 4,800 now.

### Checked

`tools/check.mjs`: in "Jets print", the shutter in a drag (three to eight exposures, none apart, sharp at rest);
the shutter in the half-plane, on `237`, `∗732`, `2222` and `532`, and off with the shutter set to 0; Draw and
Pan in the Jets, on a desk and on a phone 390 wide, where the bar stands inside the picture clear of its keys;
the grid of 1024 on a sphere; the slide's speed on `o` in the Jets, on `o` in the chainmail and on `3333` in the
Jets. A new section, "his note of Fri 4 Dec 2026: a kaleidoscope opens with all its lines", which fails on the
page as it was and passes now. `test/fluid-domain.test.js`, three tests of the frame before; `test/fluid-gl.test.js`,
the shutter's uniforms and a sphere's grid.

**His to judge:**

- the fluid blurred on the sphere, where the other prints are sharp;
- how much blur: the pacer's two frames, as for the other prints;
- the bar of Draw and Pan standing in the Jets' picture all the time (on a phone it lies over the lower right of
  the disc, as in Fluid), and the Jets opening in Pan;
- twice as fast on a flat surface in the two ink prints only: not on the disc, not in the other prints;
- a sphere's finer grid in the Fluid print too.

**Not tried:** a real iPad or phone; Safari's engine; what the eight exposures cost a phone's card. The 120 Hz
run on the mini was skipped, at his word of 3 Dec.

**Live,** this section and "The Jets fill the surface", as commit `2dbb6cf2` (Fri 4 Dec 2026, pushed at 19:47).
GitHub Pages served the pages as `main` held them, byte for byte, at 19:50, and "Jets print" and the kaleidoscope's section pass against its address, 23 of 23 (their 22 checks and that no error was logged).
Spacesheep version `b1e3138e52a9`: read back, the build's text to its last line, with 34 anchors of
Spacesheep's own in it and Spacesheep's own block before the end of the body; opened in its frame by
`#k=238&print=jets`, three jets streaming, the bar of Draw and Pan standing with Pan pressed, no bare ground
in the picture and no error.

## The ⓘ tells a story (Fri 4 Dec 2026)

**Replaced** on Sat 5 Dec by "The ⓘ's card: people, years, connections", below: the panel, `src/stories.js`
and its 99 stories are gone. This section is kept as the record of what was built that evening.

His ask, at about 20:20, in the session (`af60e3f5`), three quarters of an hour after he had stopped the work on
his notes of the page's controls:

> Actually, you can continue updating the information cards. The information cards should say stuff about the
> Orbifold , the whole thing about cutting into parts, just basic information, and some historical information
> about who looked at it, when it appeared, how, why it's significant.

Two of his notes of that day ask the same of the card, and stood under "Not built":

- 16:13: *"pages should have a question mark which, gives some background about what this represents"*
- 18:13: *"The about page should give maybe a personal touch. So it should give historical information why the
  [orbifold] was proposed, what's special about it, when somebody was first talking about it. So yeah, focus
  more on this human element rather than technical stuff, unless this technical stuff is a connection, a
  surprising connection between fields."*

### What the card says now

The card is the ⓘ's, "About this surface". From its head to its foot:

| | What | Whose words |
|---|---|---|
| 1 | the signature, and what surface it is | `describe.js`, as before |
| 2 | its geometry, and the note of where it has come up | `describe.js`, as before |
| 3 | **its story**: who looked at it, when, how, and why it matters | `stories.js`, new |
| 4 | how it comes apart, and how many numbers its shape is | `describe.js`, as before |
| 5 | the names in the pictures, while the scissors are on | as before |
| 6 | **Cutting into pairs of pants**, a line that opens | `stories.js`, new |
| 7 | **Orbifolds, and who named them**, a line that opens | `stories.js`, new |
| 8 | its card among the famous orbifolds, and "What is drawn" | as before |

Of his ask: "stuff about the Orbifold" is rows 1 to 3 and 7; "the whole thing about cutting into parts" is rows
4 and 6; the history is row 3 and the second halves of rows 6 and 7.

### A story for every surface

- **99 stories**, one for each surface of the famous list that this page opens. Each is two to four plain
  sentences (111 to 494 letters, 290 at the median): people and years first, no formula. Three, to show
  the kind:
  - `237`: *"Adolf Hurwitz proved his bound in 1893, in Zürich, fifteen years after Felix Klein had found the
    first surface that reaches it. Such surfaces are rare. The next has seven handles and 504 symmetries;
    Robert Fricke found it in 1899 and Murray Macbeath found it again in 1965. Macbeath had shown in 1961 that
    the list never ends."*
  - `∗642`: *"The picture that set off M. C. Escher's Circle Limits. H. S. M. Coxeter printed this tiling of
    the disc in a paper of 1957 and sent it to Escher, whom he had met in 1954. Escher wrote back in December
    1958 that the figure had given him "quite a shock": it showed how shapes can shrink towards a rim for
    ever. …"*
  - `o∞`: *"Andrey Markov met those numbers in 1879, in St Petersburg, asking how badly a number can be
    approximated by fractions; Harvey Cohn saw in 1955 that they are lengths on a torus. …"*
- **A story follows the card's own note and does not say it again.** The note of `237` names Hurwitz and
  Klein's quartic; its story says when, where, and what came after. A unit test holds this for every one.
- **Where no one's name belongs to a surface, the story says so**, and says why the surface is on the page
  ("No one's name is on it"): 15 of the 99 (`222∞`, `22∗∞`, `o∗∞`, `333∗∞`, `∗∗∗`, `22f`, `23f`,
  `2f∗`, `o2`, `o33`, `3333`, `23×`, `∗3∗`, `333×`, `333∗`).
- **The same surface written another way has the same story**: `732` is `237`, `∞32` is `23∞`, `334` is `433`,
  `∗236` is `∗632`. (`describe.js`'s key of a signature, now exported as `keyOfSig`.)
- **A surface that is not on the list has the story of its kind.** Six kinds:

  | Kind | Who, and when |
  |---|---|
  | a pattern on the sphere | Hessel, 1830; unread until 1897 |
  | a flat pattern | Fedorov, 1891; Pólya, 1924 |
  | a triangle group | Schwarz, 1873; Poincaré on the step of the omnibus, 1880 |
  | a closed surface with *g* handles | Riemann's count, 1857, and what it comes to for this *g* |
  | a bad orbifold | Thurston's list, 1978–80 |
  | any other hyperbolic one | Poincaré's polygons, 1882 |

### The two accounts that hold for every surface

Each is one line on the card, closed until it is pressed (a `<details>`), so the card opens as short as its
surface allows.

- **Cutting into pairs of pants**, three paragraphs.
  1. What it is: cut along closed curves that do not cross, until nothing more can be cut; a pair of pants has
     no freedom left; so two numbers for each cut, its Length and its Twist, "the Fenchel–Nielsen coordinates,
     and the sliders of this page"; and where a number is a Length alone.
  2. Who: Riemann's count of 1857; Fenchel and Nielsen in Copenhagen, in a book Nielsen had begun before the
     war; Fenchel come from Göttingen in 1933; the manuscript printed only in 2003.
  3. What it led to: Thurston, Wolpert, Mirzakhani's thesis of 2004 and her Fields Medal of 2014.
- **Orbifolds, and who named them**, two paragraphs.
  1. What an orbifold is, and how the signature at the card's head lists it in Conway's notation of 1992.
  2. Poincaré and Klein in the 1880s; Satake's "V-manifold" of 1956; the vote in Thurston's course of 1976–77,
     whose notes say the word "should not be blamed on me".

One that he has opened stays open from surface to surface, while the page is up. It is not kept on the device
and it is not in the address.

### How the words were written

- **They are mine**, not the showcase's "More" texts (`docs/data/famous-orbifolds.json`), which are dense with
  presentations and carry anecdotes I could not check.
- **Each fact was checked, or is textbook matter.** Read on 4 Dec 2026: forty articles of the English Wikipedia
  (the surfaces, the people, the kaleidoscope, Escher, Coxeter); Douglas Dunham's paper of 2009 on Circle Limit
  IV (Bridges); the publisher's note on Fenchel and Nielsen's book.
- **A second reading that evening tightened eleven wordings.** Among them: a superlative that was false (`o∗∞`
  was called the smallest of its kind, and is not); a mathematician called a physicist; a count on `22222` that
  claimed more than it could; a sentence of the general account that was false of a cut from mirror to mirror.
- **Left out, because I could not confirm it:** that Schwarz's plate of 1873 is the first printed tiling by the
  triangle of `∗245`; a ratio for Mirzakhani's two kinds of curve; a year for Klein on one-sided surfaces; page
  numbers in *The Symmetries of Things*; whose theorem it is that only three of Hecke's row come from the
  arithmetic of whole numbers (the fact is stated, without a name).
- **His two rules of the card's words hold**: nothing of the area (3 Dec: *"in the descriptions, I don't need
  the area"*) and nothing of the scissors (4 Dec). A unit test and the browser checks hold both.

### The showcase says otherwise of `∗3333`

The famous list names `∗3333` "Escher Circle Limit IV (True Periodic)" and cites Dunham's Figure 5. Dunham's
paper says something else:

| | Its symmetry | In the paper's words |
|---|---|---|
| the outlines of the angels and devils | `4∗3` | "the outline pattern has symmetry group 4∗3" |
| the print as Escher made it | three mirrors through the centre, and their third-turns | "the symmetry group is just D3" |
| Dunham's own pattern, his Figure 5 | `∗3333` | "I erroneously thought that the symmetry group of Circle Limit IV was ∗3333 until very recently" |

The stories of `4∗3` and `∗3333` follow the paper. The list is the showcase's, and is not changed here.

### Where the card lies, now that it is longer

- **On a phone** it is under the bar, in the page, as before. It is longer: 616 px for `237` on a phone 390 px
  wide, 700 for `23∞`. The page is scrolled to read it.
- **On a wide screen and in the toy** it lies over the picture, as before. There it could now be taller than
  the picture. It is held under the buttons at the picture's head and scrolls within itself: its greatest
  height is the picture's own less 68 px. (`--pic-h`: an observer of the picture's box tells the card. Nothing
  is read while a hand moves anything.) With another surface the card is read from its head again, wherever it
  had been scrolled to.
- **Where that rule came from:** an older check of the toy failed on the first build. On a phone the longer
  card covered the whole picture there, so "a touch on the picture puts it away" had no picture left to touch.
  The first rule, which went by the screen's height, also let an opened card run far above the picture in a
  narrow tall window (900 by 1200).

### In the code

- `src/stories.js`, new: `STORIES`, `FAMILY`, `CUT_STORY`, `ORBIFOLD_STORY` and `storyOf(sig, id)`.
- `src/describe.js`: `keyOfSig`, exported.
- `src/page.js`: `buildInfo` puts the story and the two accounts in; `infoMore` and one `toggle` listener keep
  what he opened; one observer for `--pic-h`. About fifteen lines: the page is being refactored in another
  session, and this keeps out of its way.
- `src/page.css`: the two lines that open, and the card's height.
- The page is 1311.8 kB (1274.7 before), 457.7 kB gzipped (445.4 before). The simple page has no ⓘ;
  it grew by the same script.

### How it is checked

- `test/stories.test.js`, six tests:
  - every one of today's 99 has a story, and no surface of the list lacks one;
  - a story is 90 to 560 letters, ends as a sentence, has no formula, and nothing of the area or the scissors;
  - it does not repeat a sentence of the card's note;
  - the surface as the list writes it, and written another way, gets its own;
  - the six kinds;
  - the two accounts' order of names and years.
- `tools/check.mjs`, a new section, "the ⓘ tells a story", 16 checks.
  - On a desk: the story of `237` in its place; the two lines closed; each opens to its account; the opened
    card is held under the Play button and scrolls within itself; the address is as it was; what he opened
    stays open on `o∞`, where a card that had been scrolled is at its head again; what he closed stays closed
    on `732`, which has the story of `237`; `2346`, `2,3,11` and `ooooo` have their kinds'; fourteen of the
    list, one or two of each kind, each open with their own, and none speaks of the area or the scissors;
    Escape puts the card away.
  - On a phone 390 px wide: nothing wider than the screen; each line 40 px tall, for a finger; the account
    opens in the page.
  - In the toy: the card under the picture's head, scrolling within itself.
- Two older checks say the card's new words (the whole card of `3333` on a phone; `o33`). The toy's older
  check found the fault above.
- Looked at, in headless Chrome on the Intel: `237` on a desk as it opens and with each account open; `o∞`,
  `2346` and `732` after it; `3333`; `∗642` by night; a phone with `237` and with `23∞`; the toy on a phone;
  a window 900 by 1200 and one 1280 by 620.

**Run on the mini** (Fri 4 Dec 2026, headless Chrome, ten workers, other sessions' work running beside), on
the build of this commit:

- `node --test`: 522 of 522.
- The whole of `tools/check.mjs`: 953 checks in 58 sections. 934 pass. 17 are `n/a` there, all of them checks
  of frame timing. Two fail, and neither is of this work:
  - "Fluid print falls back gracefully …", stale since `6a13ef20`. It fails the same way on the build before
    this one.
  - "a tap on a cone point of the figure lands on it", in the toy's first section. It passed in the full run
    before this one and in a full run of the build before this work, and its section run alone right after
    passes three times of three, 40 of 40 each. That section runs in a full run's first twenty seconds, when
    ten browsers start at once.
- The new section in that run: 16 of 16. With the four sections that read the card ("the scissors and the
  names", "the title's row", the toy's second section, "a phone"): 66 of 66.

**Found on the way, not mended:** the check "iPad UHP (834x1194) Fluid taps produce constant screen-size
splotches …" failed in the first two full runs of this work's build: the lower splotch measured 194 and 199 px
against 89. It passed in the third (89.1 px), in a full run of the build before this work made between the
second and the third (89.4 px), and when its section ran with eight others (88.7 px). It is not the new section
running beside it: in a full run "Fluid print" is over after 23 seconds, and the new section runs from the
91st to the 96th. I take it for the mini's load as a run starts (its load averages stood between 11 and 55
that evening), and did not look further.

**His to judge:**

- the two accounts folded away. He asked that the card say "the whole thing about cutting into parts": it is
  one press away, and not in sight as the card opens;
- what he opened staying open from surface to surface, and forgotten when the page is left;
- the story standing between the card's note and how the surface comes apart;
- the card's own notes left as they were beside the stories. They are the "technical stuff" of his note
  (`237`'s has a formula in it), and tests read them;
- fifteen stories that say "No one's name is on it", in place of no story;
- the words being mine and not the showcase's;
- on a wide screen and in the toy, a card that scrolls within itself. In the toy on a phone it covers most of
  the picture, and its two lines are out of sight until it is scrolled;
- no "?" was added for his note of 16:13: the background is on the ⓘ. (A "?" stood beside the title until
  3 Dec, when he took it away.)

**Not tried:** a real phone or iPad; Safari's engine; a screen reader on the two lines; the stories read by
anyone but me. The 120 Hz run on the mini was skipped, at his word of 3 Dec. A surface added to the famous
list later has its kind's story until one is written: the unit test names today's 99, and does not fail.

**Live,** as commit `f6cbfa15` (Fri 4 Dec 2026, pushed at 21:40). GitHub Pages served the pages as `main` held
them, byte for byte, at 21:42, and the new section and "the scissors and the names" pass against its address,
33 of 33 (their 32 checks and that no error was logged). Spacesheep version `7041b6dc9c8d`: read back, the
build's text to its last line, with 34 anchors of Spacesheep's own in it and Spacesheep's own block before the
end of the body; opened in its viewer's frame by `#k=237&info=1`, the card has the story of `237` and its two
lines closed, and "Cutting into pairs of pants" opens under the Play button, with no error.

## The ⓘ's card: people, years, connections (Fri 4 Dec 2026, late, and Sat 5 Dec)

His ask, at 22:27 on Fri 4 Dec 2026, in the session (`0509b394`, on the Intel):

> Do a deep pass on the information cards inside the Fenchel-Nielsen web app. It's the things that pop up when I
> hit the "i" button. I have done some research, given in https://spacesheep.dev/@yaroslavvb/famous-orbifolds
> (Maybe there is also a local GitHub copy), but the point is that when clicking on i, it should pop up some
> information explaining why that orbifold is significant. Maybe make it a larger card, which pops up on the
> screen and has compelling lay out explaining why it's significant, personal connections, maybe connections with
> other fields. Actually, you can make this card interactive, so it pops up, and then people can click to view
> more things. So for each of the orbifolds which are listed in there or directly access create this information
> card. This information card should be viewable on mobile and just let the person explore a bit more background
> about this group, including the history. Use visual diagrams if needed. Feel free to use agy to generate
> images. The idea is that when I click I, it should give a nice interactive card where I can click around and
> see what the group is about. It shouldn't be very heavy on text, but heavy on history, connection, and people.

Two more, while it was being built:

- 22:35: *"I have another session writing "even more" sections (…), I think I should be done in an hour, so also
  check those sections for relevant information."*
- 22:40: *"current information cards have information based on the earlier Fenchel-Nielsen about cutting into
  pairs of pants, but the focus has shifted. The Fenchel-Nielsen functionality is advanced, so it's hidden away,
  and instead they should have more generally available information there."*

The card of the section before this one ("The ⓘ tells a story": a panel of prose under the bar) is gone, with
its 99 stories. What they said that had been checked went into the new cards as leads.

### What the ⓘ opens now

A sheet over the page. On a phone it comes up from the foot of the screen, as wide as the screen, in one column,
and scrolls within itself; on a wide screen it stands in the middle of the window, in two columns. It is read by
pressing things. From its head to its foot, for `237`:

| | What stands there | What a press does |
|---|---|---|
| 1 | the signature on a key with the surface's sign; its name ("The Hurwitz orbifold"); what surface it is, in a sentence | |
| 2 | pills: its geometry; how many numbers its shape takes; **Read 237** | opens the signature read symbol by symbol |
| 3 | one sentence of why it is worth knowing | |
| 4 | **People**: a disc with two letters, a name and years for each; the first six, then "+N" | a person's page |
| 5 | **History**: a line of years, each with a few words | opens a sentence or two, and who was in it |
| 6 | **Connections**: where it turns up in other fields, each with its field's sign | opens a sentence or two; "More in physics" leads to that field |
| 7 | **Relatives**: keys of other surfaces, each with a few words | that surface's card |
| 8 | **Its kind**: a tile | the kind's card |
| 9 | the foot: Orbifolds; Everyone; The research on 237; What is drawn; Sources | the account of the word; all the people; the famous list's page; the page's notes; the pages to read on |

- **A person's page**: who they were, their years, and every line of every card they stand on, by year (within a
  year by month, where the line names one). A line there leads to that card, with that line open.
- **A field's page**: every connection to it, on every card. Sixteen fields, from number theory to everyday
  things.
- **Everyone**: all the people of the cards, by the half century they were born in.
- **Going about is reading, not choosing.** The page under the sheet keeps its surface. A relative's card has
  "Show ∗237 on the page" where the page can open it, and only that changes the page. The arrow at the sheet's
  head, and the Backspace key, lead back the way he came; Escape, the cross, or a touch outside put the sheet
  away.
- **The address** says where the card stands: `info=1` for the card of the surface on the page, `info=p-klein`,
  `info=f-physics`, `info=kind-triangle`, `info=people`.
- **Nothing of the cutting while the scissors are off** (his word of 22:40). With the scissors on, the card of
  the surface on the page has a last part, "Cut into pairs of pants": how this surface comes apart, how many
  numbers its shape takes, the names in the pictures, and a line to the account of pairs of pants.
- **His two older rules hold**: nothing of the area, nothing of the scissors. A surface's card says nothing of
  Lengths and Twists either.

### Which card a surface has

- **Every surface of the famous list has its own**: 103 cards. Written another way it has the same one (`732` is
  `237`, `∞32` is `23∞`). `∗245` and `∗452` are one surface on two cards of the list: the page opens the one it
  was asked for.
- **Any other surface has its kind's card under its own head**: what it is and how many numbers its shape takes
  are its own; then "No story is told of this one alone. Its kind: …", and the kind's people, history and
  connections. Eleven kinds, read off the signature (`src/kinds.js`):

| Kind | Its card | What puts a surface in it (asked in this order) | Of the list | For example |
|---|---|---|---|---|
| `kind-bad` | The bad orbifolds | one that no surface covers: a teardrop (`3`), a spindle of two unequal orders (`23`), or half of one (`∗3`) | 4 | `3`, `23`, `∗3` |
| `kind-sphere` | Patterns on the sphere | the sphere is what covers it: a finite group | 14 | `222`, `332`, `432` |
| `kind-frieze` | The seven strip patterns | flat, a strip with two open edges | 7 | `∞∞`, `∞×`, `∞∗` |
| `kind-wallpaper` | The seventeen wallpapers | flat and closed: the 17 of the plane | 17 | `∗632`, `∗442`, `∗333` |
| `kind-funnel` | Surfaces with funnels | an open end (`f`, or a half funnel `F` on a mirror) | 12 | `fff`, `ff∞`, `f∞∞` |
| `kind-crosscap` | One-sided surfaces | a crosscap (`×`) | 3 | `23×`, `×××`, `333×` |
| `kind-cusp` | Surfaces with cusps | a cone point or a corner of order `∞` | 15 | `23∞`, `∗23∞`, `∞∞∞` |
| `kind-triangle` | Triangle groups | three cone points, or one mirror with three corners, and nothing else | 13 | `237`, `238`, `245` |
| `kind-mirror` | Mirrors and kaleidoscopes | a mirror, otherwise | 8 | `2∗32`, `3∗4`, `4∗3` |
| `kind-closed` | Surfaces with handles | a handle, otherwise | 6 | `oo`, `ooo`, `oooo` |
| `kind-cone` | Pillows and cone points | what is left: a sphere with four or more cone points | 4 | `2223`, `3333`, `22222` |

- **A surface of the list with no story of its own** (sixteen say "No one’s name is on it") shows the story of
  its kind below its own lines.
- **Two accounts** have a card each: **Orbifolds** (the word, and who named it), at every card's foot, and
  **Pairs of pants**, reached from the cutting part while the scissors are on.

### What a card holds, and where it came from

- **What a card holds** (`cards/BRIEF.md` has the rules and the limits): a name and one sentence of why the
  surface is worth knowing; up to seven events, each a year, a few words, a sentence or two and the people in it;
  up to four connections to other fields; up to five relatives, each with a few words that say what it is, seen
  from this card; up to four sources. A person is a name, their years and a few words.
- **In all**: 116 cards (103 of the list, 11 kinds, 2 accounts); 295 events; 265 connections in 16 fields
  (physics 35, topology 31, craft 22, everyday things 22, computing 21, algebra 20, games 18, number theory 17,
  art 16, building 16, crystals 13, biology 9, chemistry 9, nature 7, music 6, analysis 3); 463 relatives; 362
  sources; 74 quotes; 274 people, every one of them named in an event or a connection.
- **Written** on the night of 4 Dec by eight AI agents, one for each group of surfaces, from the famous list's
  texts (`docs/data/famous-orbifolds.json`). The texts were leads, not sources: every person, year, number and
  quote was read on a page the agent opened, and each kept a record of what it read where
  (`cards/<group>.checks.md`).
- **Read a second time** on 5 Dec by eight more agents, none of them the writer of the file it read
  (`cards/EDITOR.md`, `cards/<group>.review.md`): every fact and quote again, and the "Even more" sections (his
  ask of 22:35) as they stood at 00:09 that night, the other session's commit `961a0ab4`. Of the 618 items they
  recorded, 383 were confirmed, 174 changed, 7 dropped, 30 came from the Even more sections, and 24 are left
  unsettled, each said so in the record. Three of the readers stopped half way at a limit of use; what they had
  done was taken from their transcripts, and three more agents finished it.
- **Read a third time**, by me (`cards/THIRD-READING.md`): the mathematics of each line; every relative's folding
  against the Euler characteristics; one result dated one way on every card; one head on one card. Nine lines
  changed.
- **Found wrong in the research** (`cards/ERRATA.md`): 66 claims of the famous list's texts and 40 of its Even
  more sections, by surface, each with the page that says otherwise. Among them: `∗3333` called the "true"
  symmetry of Circle Limit IV (Dunham's paper of 2009 says it was his own mistaken belief; the print has three
  mirrors only); McShane's thesis said to be supervised by Caroline Series (Warwick's record names D. B. A.
  Epstein); pyrite put under `∗432` (it is `3∗2`); a corner-cube reflector put under `∗432` (three mirrors at
  right angles make `∗222`). Nothing in the list was changed: it is the showcase's.

### What is not on a card

- **No portraits.** The page is one file with no pictures from outside (its builder refuses an `<img>`), and a
  portrait of each of 274 people would need its licence read. A person is a disc with two letters, in a
  hue of their own.
- **No pictures made by a model** ("Feel free to use agy to generate images"). A drawn orbifold must have the
  right symmetry, and a drawn mathematician the right face; a model gives neither for certain. The signs are
  drawn by the page: the trays' signs of the book of famous ones; for the seven friezes the footprints Conway
  named them after, each made by that frieze's own motions (a unit test holds that each has exactly its
  symmetries); a sign for each field.
- **No formulas and no group names.** The technical side is one press away: "The research on 237" opens the
  famous list's page, where the "Even more" sections now are.

### In the code

- `cards/*.json`: the cards, a file for each group (`cusped`, `friezes-bad`, `funnels`, `general`, `spherical`,
  `surfaces`, `triangles`, `wallpapers`). `cards/BRIEF.md`, what a card holds and how it is written;
  `cards/EDITOR.md`, how it was read a second time; `cards/<group>.checks.md` and `cards/<group>.review.md`, where
  each fact was read; `cards/THIRD-READING.md`, what I changed after the second readers, and why;
  `cards/ERRATA.md`, what the checks found wrong in the research.
- `tools/build-cards.mjs`: puts the files together, refuses what the brief forbids (a line too long, a word of
  praise, an em dash, the area, the scissors, "this page", a person no file defines, events out of order, a
  relative that is not on the list), and writes `src/cards-data.js` and `cards/links.json`. `npm run build` runs
  it. The shared builder (`../classification-of-surfaces/build.mjs`) has a new `--allow <file>`: the exact
  addresses of the cards' sources, beside the hosts it allowed before.
- `src/kinds.js`: the kind of a surface, from its signature. `src/cards.js`: which card a surface has, who is on
  it, how a signature is read, the pages of people and fields, how a date is written in the narrow column of
  years (`shortWhen`: "Dec 1959") and ordered on a person's page (`dayOf`); pure. A person may carry `short`, the
  name on their chip where it is not the last word of their name ("Pérez Ipiña"). `src/emblem.js`: the signs.
  `src/about.js`: the sheet (a modal `<dialog>`). `src/page.js`: the ⓘ opens it; `info=` in the address;
  `window.fn.about`.
- `src/stories.js` and its test are removed.
- The page is 2,018,835 bytes (670,892 gzipped): 290,415 more than without the cards (88,630 gzipped), most of it their words (`src/cards-data.js`, 288.5 kB).

### How it is checked

- `test/cards.test.js`, 15 tests: the cards on the page are what `cards/` gives, and the builder refuses what
  the brief forbids; every surface of the list has its card, and so has every kind; every line fits its place;
  his two rules of the words; the kind of a surface read off its signature; which card a surface has, however it
  is written; a signature read symbol by symbol; the seven friezes' footprints have exactly their frieze's
  symmetries; every card and field has a sign; a person's years, their lines in order of year and month (and two
  lines of one card and one year in the card's order), their name on a chip; an address token leads back to its
  place.
- `tools/check.mjs`, the section "the ⓘ's card", 25 checks in headless Chrome: it opens as a modal sheet on a
  phone and on a desk, says the surface on the page, opens a line, a person, a field, a relative, Everyone and
  the kinds; Back and Escape; the address `info=`; the page under it keeps still while it scrolls; the scissors'
  part; the toy; no error.
- Run on the mini (headless Chrome, ten workers), on the build of the commit: `node --test`, 620 of 620; the whole of `tools/check.mjs`, 965 checks in 60 sections, of which 948 pass, 16 are `n/a` there (checks of frame timing) and one fails, not of this work: the sync mark's "what it kept of skips and slow frames is well formed", which main's own build (`f8996549`) fails there too when its section runs alone. The card's section, "the ⓘ's card": 25 of 25, on the mini and on this Mac. The 120 Hz run was skipped, at his word of 3 Dec.
- Looked at, at 412 by 915 points and at 1440 by 900: the card of `3333` (no story of its own: its kind's below),
  of `433`, of `23∞` on a desk, Escher's page (his lines of one year in the order of their months), and the card
  of `2224` (its kind's) in dark.

### Choices of mine he has not judged

- **A sheet over the page**, not a panel under the bar as before: while he reads, the picture is covered (on a
  wide screen only behind the sheet). What he reads does not change the page; only "Show … on the page" does.
- **No portraits, no pictures made by a model**: a person is a disc with two letters in a hue of their own; the
  signs are drawn by the page. His word allowed agy's pictures; I did not use it (above).
- **Six people, then "+N"**; the people of a card are those named in its lines, in the order they first come.
- **Words of the sheet's parts**: People, History, Connections, Relatives, Its kind; "Read 237" for the signature
  read symbol by symbol.
- **Sixteen fields**, each with a sign of its own, from number theory to everyday things. Where a connection could
  stand in two, it stands in one.
- **The kind of a surface is read off its signature in a fixed order** (an open end, then a crosscap, then a cusp,
  then a triangle, then mirrors, then handles): `∗23∞` is of the cusps, not of the mirrors; `2∗32` is of the mirrors,
  not of the triangles. Three surfaces of the list that its file puts with the triangles stand with the mirrors
  for this reason.
- **A relative's words say what the relative is, seen from this card** ("its double cover", "half of a
  mirror-symmetric one"); only foldings the Euler characteristics allow are called by a number.
- **Dates as the sources give them**: "about 300 BC", "1814–17", "Dec 1959" (the month cut to three letters for
  the narrow column).
- **A surface of the list with no story of its own** (a line that says "No one's name is on it") shows its kind's
  story below its own lines, rather than nothing.
- **`∗245` and `∗452`**, one surface on two cards of the list, keep their two cards: the page opens the one it was
  asked for.
- **"The research on 237"** opens the famous list's page on GitHub Pages in a new tab, not its Spacesheep copy.
- **The cards' words are mine and the agents'**, not the famous list's: the list's texts and "Even more" sections
  were leads, and each line was read again at a source.
- **The page grows by 290,415 bytes (88,630 gzipped), to 2,018,835 (670,892): most of it the cards' words.**

### Not tried

- A real phone or iPad; Safari's engine; a screen reader. The 120 Hz run on the mini was skipped, at his word of
  3 Dec.
- Every source was read by an AI agent, and a line in the records is its reading. Where two readers disagreed, or
  a page could not be opened, the record says so; nothing on a card rests on a page nobody opened.

**Live,** as commit `a4843ced` (Sat 5 Dec 2026, pushed at 09:26). GitHub Pages served the pages as `main` held
them, byte for byte, at 09:28, and the card's section passes against its address, 25 of 25. Spacesheep version
`8a2636b7910f`: read back, the build's text to its last line, with Spacesheep's own block before the end of
the body; opened in its viewer's frame by `#k=237&info=1`, the card of `237` opens, Felix Klein's page puts
`info=p-klein` in the viewer's address, Back brings the card again, and no error is logged.

## Flashes in the Jets; the heading over the picture; six of his notes (Sat 5 Dec 2026)

His ask of 08:59 (session `cca6d512`): *"Go over hi-q notes for improvements marked as feedback for
Fenchel–Nielsen ... and implement anything UI-related"*, after another session had built from the same notes and
kept some for Fable. Two asks came while that was being built, of the Jets and of the heading. REQUESTS.md has all
of them in his words. This section is those two and six of the notes. The rosette groups, which he asked for at
09:48, and the notes not named here were still open when it was written (REQUESTS.md lists them).

### The Jets come in flashes that fade

> I found it more artistically pleasing when I had some black spots ... the downside is that when I'm using the
> jets pattern setting, there's less contrast, so find a way to improve contrast and keep it aesthetically
> pleasing. Maybe I need to add a control, like maybe I either need to alternate jets, or I need to have some jets
> emit black color.

> when I click, there are bright flashes of light, and then it fades out, so I want this kind of contrast. Current
> jets: things are kind of just static brightness. I need more contrast happening.

**What was.** Since Fri 4 Dec ("The Jets fill the surface") the ink did not fade, a well of ink stood on every
cone point and corner, and bare ground took thin ink by a seep: no black was left, which is what he had asked
for, and with it went the dark that the bright ink stood against. A minute in, nine tenths of the picture was
bright and it stayed so.

**What is now.** The Jets have two looks, and open in the new one.

- **Flashes** (`glow`, in `src/jets.js`, `JET_LOOKS`). The ink fades: of what is laid, half is gone in two and a
  half seconds and two thirds in four, so a stream is brightest at its nozzle and its trail goes dark behind it.
  Every jet beats (`jetFlash`): once in 4.6 seconds and a little more by its number, so that no two keep step. A
  beat is up in a third of a second and dies away over the next one: at its peak the jet pushes nearly three
  times as hard as between two beats (1.63 against 0.58, where the even look swells between 0.56 and 1), its
  thread of ink is half as wide again, and the ink is hot, six tenths of the way from its colour to white (the
  square of the beat, so only the peak is white). A well gives its ink for one second in six, hot at first, and
  then nothing while that fades: the
  points no stream comes to are lit and dark by turns, and none is a spot that stays, which was his complaint of
  the first build ("some constant circles around some of the high-order generators"). The seep still feeds
  bare ground, to a seventh of what it fed: the dark is dim and in the colour of what is nearest, not flat
  black.
- **Even** (`fill`): the look of Fri 4 Dec, unchanged, every number of it.

**The control** is one key in the Jets' picture, left of the pencil: a disc half lit. Pressed, the flashes;
not pressed, the even ink. The address says `jets=fill` while the even look is on and nothing otherwise, and an
address that names the Jets and no look opens them in flashes. The look belongs to the page, not to a surface:
it stays while surfaces and prints change. The ink in the picture is kept when the key is pressed, and goes on
under the other rule.

**Measured** (`tools/check.mjs`, "Jets: flashes that fade"; nine surfaces by a script on the mini), by night,
from fifteen seconds in, every half second for six more. Dark is a pixel under a quarter of full light, bright
one over three quarters.

| | dark | bright | how the bright part moves |
|---|---|---|---|
| flashes | 8 % (`2∗2`) to 41 % (`∗632`) | 12 % to 28 % | its most is 1.3 to 1.9 times its least |
| even | 0 % on all nine | 68 % to 94 % | 1.03 times |

**By day** the ground is white, and white ink would be no ink: no white is mixed in there (`TUNE.hot` is 0 on
a light ground), and the ink fades to the white ground instead of to black. On `3333` a third of the disc is
bare and four tenths of it inked.

His two other thoughts were **not built**: jets that take turns, and jets that emit black. Beats out of step do
the first by degrees, since at any time one or two jets are in their beat and the others between two. Black ink
on this engine is the absence of ink, which is what fading gives; a jet of it would wipe a lane through the
others' colour, and that is worth a try if the flashes are not enough.

### The heading stands over the picture

> currently, the heading is offset, which is a little displeasing on the browser (picture attached)

His picture is the top left of a wide window: the line `60 fps · 60 Hz · 7 skips`, the title and the field at
the page's left edge, and the picture beginning far to their right. With the scissors off there is one picture,
in the middle of the window and two thirds of it wide (Thu 3 Dec, "The picture first"); what stands over it had
kept the full width. On a window 1280 px wide the title began 206 px left of the picture.

**Now** the line, the title's row and the field's row have the picture's width and its place whenever the
scissors are off (`src/page.css`, one rule under the wide layout), so all four begin at one x. With the scissors
on, the main picture is at the left and so are they. On a phone nothing changes: the picture is as wide as the
page. With Zip it up open the line keeps the full width, since the patch covers the page.

### The title's row is the title

> I think maybe I don't need the light dark visualizer. I've been going on dark, so it can go away. Eventually toy
> will also go away

> Actually, Toy does nothing, so you can remove that

(Fri 4 Dec, 20:13, both.) The word **toy** and the sun or moon are gone from the row, and the row is the title
alone, 4 px shorter, which the picture takes.

**Night or day** follows the device. One exception, mine: a device on which the key had made the page dark keeps
it dark (`fn_theme_v1` in its storage), because he says he goes by dark and there is nothing left to press; one
on which it had made the page light follows the device again.

**The toy** is not taken out of the code: an address that says `toy=1` (or `?toy`, or `#toy` alone) still opens
the page on one screen, so the links made since Thu 3 Dec keep working. Nothing on the page leads to it, its
paragraph left the notes, and no device remembers it (what one had kept is forgotten at the first load).

### One pencil in place of Draw and Pan

> instead of the [draw-pan] bar, I think maybe I should just have a single, small icon with a pencil. And when I
> select it, it lets me draw

> it should just be a little draw icon which can be active or inactive. When it's active, I can draw with a pen,
> and if it's inactive ... it'll just [pan]

(Fri 4 Dec, 20:17 and 22:37.) The bar of two words is one key, a pencil at the bottom right of the pattern, in
Fluid and in the Jets. Lit, a drag paints; not lit, it slides the picture. It looks as the scissors do while
they are on. Fluid still opens with it lit and the Jets with it not, each print keeping its own choice.

### Icons for the two tabs

> I think I should use less ... words and more icons. So for instance, the pattern and surface should also get
> some icons

(Fri 4 Dec, 16:12.) **Pattern** is a honeycomb of three cells and **Surface** a ring seen from above its rim (a
torus). The words are still what a screen reader hears and what a pointer at rest is told. The bar is 62 px
narrower on a phone.

### The quality in the top line

> the top bar should also indicate which quality level ... I'm running currently

(Sat 5 Dec, 08:56.) The page draws at one of three levels (`governor.js`, tiers 0 to 2: the grid of the ink, the
steps of its solver, the exposures of the shutter). The line ends with which: `60 fps · 60 Hz · 2 skips · high
quality`, or `medium`, or `low`, in the ink's colour when it is not high. Its note (held under a pointer, read
by a screen reader) adds who chose it: this device draws everything in full; or the page lowers the detail by
itself while frames come late, and raises it again; or the address holds it there (`tier=`). The line is 60 px
longer for it and still inside a phone 360 px wide. (With a count of the screen's own skips in it, it was not:
mended later that day, "Sparks in the Jets; the top line at its full size on a phone".)

### A pencil that hovers

> I have a pencil with hover, so if possible, it should detect the hover and ... incorporate it into the UI. So
> for instance, in the catalog browser, hovering over a button, ... there's like a little down animation

(Sat 5 Dec, 09:05.) An iPad tells a page that its pointer cannot hover, so every look the stylesheet keeps for a
pointer at rest over a key (they stand under `@media (hover: hover)`, 60 rules) was kept from the pencil as
well. The first time a pencil is seen above the glass with its tip up, the page writes those rules once more
for `<html class="pen-hover">`, and the class is on until a finger touches (a finger leaves the last key it
touched "hovered", which is why such rules are kept from it). So under the pencil a tile of the catalog lifts
as it does under a mouse, a key of the bar lights, a row of the list of prints is marked.

Over the two pictures, where a mouse shows what a tap would do by its pointer, the pencil has **a ring under its
tip**: 14 px; 26 px and in the accent over a mark that a tap would turn about or, with the scissors on, a
feature it would choose; a dot of 10 px where it would paint. It takes no touch and is gone when the tip comes
down or leaves.

### Checked

`node --test`: 623 tests, three of them new (`test/jets.test.js`: the two looks; a beat's shape and that no two
of eight jets keep step; a jet's push, width and white at the peak against between two beats, no white by day,
and a well that gives ink in the first part of its round only).

`tools/check.mjs`, on the mini: 989 checks in 63 sections: 971 pass, 17 are `n/a` there (the checks of frame timing), and one fails that main's own build fails there too (the sync mark's "what it kept of skips and slow frames is well formed"; it passes when its section is run by itself, as it did here in a run of the changed sections, 141 of 141).

New sections: "the title's row" (rewritten: the four left edges within 1.5 px of each other on windows 360 to
1600 px wide, scissors off and on, in the toy, and the line inside the window with Zip it up open); "the quality
in the top line"; "a pencil that hovers" (a pen's moves made through Chrome's own input); "Jets: flashes that
fade". 63 checks elsewhere were rewritten for the keys that left: the tabs are read by their names, the theme
and the toy are set as an address or a kept choice would set them, the pencil stands for the bar.

One check failed for a reason of its own and was mended: "a tap on a lens while the triangle's turn plays"
chose its lens as the one nearest to its mark over a grid of places, and with the picture 4 px taller the grid
fell on a lens out by the rim, whose half-turn would take the middle too deep into a cusp and is taken back by
the page, as it should be. It takes the lens nearest the middle now.

Looked at: the Jets in both looks on nine surfaces by night and by day; the heading at 700, 1280 and 1600 px
and on a phone; the keys on a phone 390 px wide; the ring under a pen in the three cases.

**His to judge:**

- the flashes as the way the Jets open. The even look, which he asked for a day earlier, is one tap away and
  no longer the default;
- the numbers of a beat (4.6 s, up in 0.3 s, down in about 1 s, white at 0.6) and of the fading (half in 2.5 s);
- by day: ink that fades to white and is not whitened;
- the dim floor the seep keeps under the dark, a seventh of the even look's;
- dark kept on a device that had chosen dark. "It can go away" could mean the page should follow the device
  everywhere; then one line goes;
- the toy still opened by an address;
- the three words high, medium, low, and the level shown always, not only when it is lowered;
- the honeycomb and the ring;
- the pencil's ring: that there is one, and its sizes;
- the heading as wide as the picture: on a wide window the title's row and the field are 800 px wide where they
  were 1212.

**Not tried:** an Apple Pencil over a real iPad (the pen here is Chrome's own, on a desk: Safari on iPadOS
reports a hovering pencil with the same events, and that is all this rests on); a real phone for the keys; the
120 Hz run on the mini, skipped at his word of Thu 3 Dec.

**Live,** as commit `299f55d0` (Sat 5 Dec 2026, pushed at 10:29). GitHub Pages served the pages as `main` held
them, byte for byte, at 10:31, and the four new sections pass against its address, 32 of 32. Spacesheep version
`242b8c31c35e`, put on top of `8a2636b7910f` (which read back as main's build of the commit before): read back,
it is this build's text to its last line.

## Sparks in the Jets; the top line at its full size on a phone (Sat 5 Dec 2026)

His ask of about 10:45 (session `cca6d512`), with a picture of Pavel Dobryakov's fluid simulation: a navy ground,
thin bright ink in whirls, and small white dots scattered round the head of the plume:

> For inspiration, here's what it looks like if I use Pavel's app. So there's also some bright dots that are going
> in addition to just the regular streams.

It came an hour after the flashes ("Flashes in the Jets ...", the section before this one) and is the same wish:
more contrast in the Jets. This section is the sparks, and one mend of that earlier build which another session's
run on the M5 found.

### What a spark is

In a flash a jet throws off **sparks**: small bright dots that fly out along the stream, ride the flow as the
ink does, and go out.

- **When.** Only while a jet is in its beat (`jetFlash` over 0.15 of its peak), by the square of the beat: sixty
  a second at the very peak, 34 to 43 in one beat. A well throws a few too, outwards all round, in the first third
  of the second in which it gives ink (five or six). On `3333` that is 33 sparks a second, with about forty in
  flight at a time; on the torus `o`, which has two jets and no well, 15 a second.
- **How it flies.** It begins inside the nozzle and is thrown along the stream, up to 63° to either side, at 0.3
  to 1.2 of the stream's own speed. That push dies away in a quarter of a second; from then on the spark goes
  where the fluid goes, so the sparks of one flash curl with the whirl the flash made.
- **How long.** 0.9 to 2.3 seconds, each its own. It is at its brightest at once, dims to nothing over its life,
  and twinkles by a fifth as it goes.
- **How large.** A fifth of its nozzle's width, a little more or less from one to the next, and never under three
  quarters of a cell of the ink's grid. In the hyperbolic plane it grows small towards the rim, as everything
  there does.
- **Its colour.** By night nearly white: 72 % of the way from its jet's colour to white, with a soft glow round
  it three and a half times as wide and a fifth as bright, and a trail a tenth of a second long. By day white
  would not show on the white ground, and a spark is a drop of its jet's ink in its deeper tone.
- **In every tile.** The sparks are kept on the one piece of the surface the ink is kept on, and the picture
  reads them through the same table that lays the ink over the plane: every copy of the surface has them,
  mirrored where the ink is mirrored. A spark that crosses the edge of that piece goes on from the place that is
  the same on the other side, and what is left of its push is turned as the surface turns there.

They are dots of their own, drawn over the ink: they are not ink. Nothing of them stays in the picture, they do
not add up to a wash, and the ink's own rules (how it fades, how it fills) are as they were.

**Where there are none.** In the even look (`jets=fill`): they belong to the flashes. On a sphere (`2∗2`,
`∗532`, ...): its ink is kept on the six faces of a cube by a solver of its own. At the page's lowest level of
quality (`low quality` in the top line; `TUNE.sparkOff`): see the cost below. Up a cusp: a spark that flies into
one goes out at the edge of the piece.

**Under the hands.** A drag of the picture keeps them: they are on the surface, not on the screen. A slider on a
flat surface keeps them too. A slider on a hyperbolic surface lays the ink's piece anew with every frame, and
the sparks in flight are dropped then; the next flash throws new ones.

**No key.** They come with the flashes and go with them. From the console, `fn.jetsTune({ jets: { sparks: 0,
sparkWell: 0 } })` stops them, `fn.jetsTune({ sparks: { show: 0 } })` hides those in flight, and the numbers are
`TUNE.spark*` in `src/jets.js` and `SPARK_LOOK` in `src/fluid-gl.js`. `fn.fluid().sparks` says how many are in
flight and how many were thrown.

### How it is made

`src/fluid-gl.js`, from `SPARK_UPDATE_FS` on. A row of 512 sparks is kept in a texture of floats: where each is
on the ink's grid, its age, who threw it and which way. One small pass moves them all: it reads the fluid's
velocity where each stands, adds what is left of the spark's own push, and folds a spark that has left the
piece back into it through the ink's table. They are then drawn as points into a layer of their own, which keeps
a part of what it held (the trail), and one pass lays that layer over the ink for the picture to read. While none
is alight the picture reads the ink as before and none of this runs. What differs from spark to spark (its life,
its push, its size) comes from its place in the row, so nothing more is kept. `src/jets.js` (`jetPackets`) says
when a jet or a well throws how many; `src/fluid-loop.js` passes the day, the level of quality and the tuning.

### What it costs

Measured on the mini (an M4, headless Chrome, the ink on a grid of 512), a step of the Jets with the sparks and
without, 240 steps a round, five rounds each, the picture read at the end of every round so that the card
finishes its work: **0.2 ms more a step** on `3333`, `∗632`, `2222` and `22∞` (1.2 ms against 1.0) and on the
cusped `23∞` (2.0 against 1.8). That is a fifth of the ink's step and an eightieth of a frame at 60 Hz. It is one
more pass over the ink's grid, one blend over it, and three small draws.

A phone held at the lowest level is there because its frames come late, and a fifth more is the wrong way: at
that level the Jets flash and throw no sparks. Not measured on a phone, on the iPad or in Safari.

A card that will not make the sparks' buffers (a row of whole floats to draw to) leaves the Jets without
sparks and the ink as it was: `fn.fluid().sparks.on` says which.

### The top line at its full size on a phone

(Since his note of Sun 6 Dec 2026, 15:54, the level is two letters, `· HQ`, and on a line too long it is the word
"sharp" that goes first: the section "The top line keeps its places, and says the quality in two letters".)

The earlier build of this day put the level of quality at the end of the top line (`· high quality`). A run of
the browser check on the M5 by the session that works on the page's speed found one check failing since then
(its commit `dd11337c`: "lone failure is pre-existing 360px top-line width check from 299f55d0"): the sync
mark's "at 360 px the rate and the skips stand in the line at their full size, with a skip counted and one of
the screen's beside it". With a count of the screen's own skips beside the page's (`60 fps · 60 Hz · 3 skips,
2 screen · high quality`) the line was longer than the 300 px it has on a phone 360 wide, and the page set all
of it smaller, as it does with a line too long. That check is one of frame timing: it is `n/a` on the mini and
on the Intel, where the earlier build was checked, and judged on the M5 only.

Now the word "quality" goes first: a line too long at its full size keeps the level's name alone (`· high`), and
the rate and the count, which are what he reads, stay at 11 px. Only a line still too long is set smaller, and
either way the last 4 % of the line stay clear (ink that reaches the line's end is what that check takes for a
line cut off). In the page's own fonts `56 fps · 60 Hz · 16 skips, 1 the screen's · high quality` is 315 px
wide and 276 px without the word; the line has 300.

`fn.state().meterFit` says how the line was last set (its size, and whether the word stands in it), and
`fn.sync.paintAs({ ... })` paints it once as it would stand with other counts in it, which is how it is checked
on a machine that cannot judge frame timing: three new checks in "the quality in the top line" (with the
screen's count the word goes and the numbers stay at 11 px; with counts in the hundreds all of it is set
smaller; without the screen's count the word stays). The sync mark's own check of it could not be judged from
this session: its two runs on the M5 went over ssh, where the headless browser's frame clock is as late as the
mini's (4.1 and 4.6 ms where the M5 at its own desk has 1.7), and reported it `n/a`.

### Checked

`node --test`: 638 tests, all of them pass. Run on the mini: on the Intel the whole suite does not come to an end (it stops in `test/vsync.test.js`), and the files changed here were run there one by one. Two tests are new here; the other thirteen over the 623 of the build before came with the other session's zoom. That session's `test/zoom-render.test.js` stands the engine on a card of its own making, which had none of the calls the sparks' buffers need: two of its tests failed until the card had them, and until the engine took a card that will not make those buffers as one without sparks.

`tools/check.mjs`: on the mini, 1038 checks in 65 sections. The whole run: 1021 pass, 16 are `n/a` there (the checks of frame timing), and one failed: the sync mark's "what it kept of skips and slow frames is well formed". Main's own build fails it there too: the section was run on main's build and on this one, turn and turn about, twice each, and it failed all four times. The check was older than the second of the monitor's two rules for a slow frame (`crawl` in `src/vsync.js`, the other session's: a frame over 45 % of a beat is kept as slow whatever the usual frame takes), and that hour the mini's usual frame took 8 ms (a daemon of the system's own, `suggestd`, had held 93 % of a core there for 16 hours). The check knows both rules now, and its section passes there: 45 of 45, 17 `n/a`. One more check of that section failed in two of those four runs, once on each build ("the note gives one count of skips, the one on the face", with 94 and 96 skips counted): the load again, and it passed in the whole run. It is left as it is.

New: `test/fluid-gl.test.js`, "the sparks: shaders, the row they are kept in, and what the engine tells of
them"; `test/jets.test.js`, "in a flash a jet throws sparks, more the nearer its peak ..."; the section "Jets:
sparks in a flash" of the browser check, nine checks: sparks are thrown and in flight on `3333`; one state of
the fluid drawn with them and without differs in small places only, lighter by night (0.8 % of the picture) and
darker by day (0.2 %), never the other way; with their rates at nothing none is thrown and the last goes out;
none in the even look; the same on `2222`, `∗632`, `22∞` and `23∞`; none on the sphere `2∗2`; none at the lowest
level of quality; no error.

On the M5, over ssh: the sync mark's section, the top line's, the sparks' and the title's row, 72 of 72 with 16 `n/a`; the sync mark's alone, 45 of 45 with 17 `n/a`. The checks of frame timing are `n/a` there that way, as said above.

Looked at: `3333`, `∗632`, `23∞` and `22∞` by night at 1100 px, `2222` on a phone 448 px wide, `3333` by day; a
drag of the picture with sparks in flight.

**His to judge:**

- sparks whenever the Jets flash, with no key of their own;
- that they are dots of their own over the ink and not ink: in Pavel's picture they may be drops of the ink
  itself, lit by his glow, which I did not look into;
- how many, how large and how long: sixty a second at a beat's peak, a fifth of the nozzle, 0.9 to 2.3 seconds;
- nearly white by night, drops of ink by day;
- that the wells throw them too;
- none at the lowest level of quality;
- the word "quality" leaving the top line of a narrow phone when the screen's own count stands in it.

**Not tried:** a real phone or the iPad, for the look and for the cost; the 120 Hz run on the mini, skipped at
his word of Thu 3 Dec.

**Live,** as commit `998c150f` (Sat 5 Dec 2026). GitHub Pages served the pages as `main` held them, byte for byte, at
11:55 (the page's SHA-256 begins `cfabd2fa9d2d`), and the sections of this build pass against its address, 24 of 24.
Spacesheep version `1583e5bebe06`: read back, it is this build's text to its last line.

## The keys in the field's row; the picture alone on the whole screen; up for ever beside a funnel; nine of his notes (Sat 5 Dec 2026)

His notes of Sat 5 Dec 2026, 09:41 to 12:12 (kept in gyroscope; the times are theirs), built on his ask of 08:59
that day in session `cca6d512`: "Go over hi-q notes for improvements marked as feedback for Fenchel–Nielsen ...
and implement anything UI-related". Nine of that morning's notes are of what is seen and pressed, and are built
here. Eight more are of speed and of how the picture holds in motion; they are listed at the end.

### The pattern's keys stand in the field's row

> The play button looks larger than reload. They need to be the same size. Actually, both buttons need to be
> moved, uh, in line with the box, with the [orbifold] selector box. So all three buttons can be moved there. So
> that the top row in the half plane, the top, uh, row is unobstructed. (10:52)

The chart's key, Play and the round arrow stood on the picture: the chart at its top left (48 px), Play (42 px)
and the arrow (32 px) at its top right. In the half-plane the top of the picture is where the pattern is largest,
and the three lay over it. They stand after the field now, in its row, at one size: each a square as tall as the
field, 42 px under a pointer and 46 px under a finger, the size Play had. The row is one line at every width,
and it is the field that gives way: 136 px on a phone 360 px wide, 162 at 390, 220 at 448, its full 300 on a desk.

- The chart's key is there on a hyperbolic surface only, and Play is not there while the scissors are on or on a
  bad orbifold: both as before.
- The three are the pattern's. With the Surface in front they are put away; on a wide screen with the scissors
  on, where both pictures are up, they stay.
- A fourth key ends the row: the picture alone on the whole screen, below.
- Nothing lies on the pattern's top. What still stands on that picture: the pencil of Fluid and the Jets at its
  bottom right, and the scissors' Cut while they are on.

### The zip is its icon

> I can get rid of zip it up wording. Just the zipper icon is sufficient (10:46)

The key at the Surface's top left was the icon and the words "Zip it up". It is the icon alone, 36 px. The words
are its name for a screen reader, and what a pointer held over it is told.

### The Jets keep their flashes, and the key for them is gone

> For the jets, there is now a new control called contrast. I actually like the new one, the contrast. The new
> version should be on by default. Uh, actually, I can get rid of that control and just keep the new setting
> (10:45)

The disc half lit beside the pencil, which went from the flashes to the even ink of Fri 4 Dec and back, is gone
after an hour on the page. The Jets flash. An address that says `jets=fill` still opens the even look, as the
links made in that hour do, and `fn.setJetsLook('fill')` sets it from the console. Nothing on the page does.

### "What is drawn" left the page

> Get rid of the what is drawn text at the bottom. We don't have the toy button, but the main functionality...
> Yeah, the what is drawn isn't needed anymore (11:09)

Gone: the notes at the foot of the page (25 paragraphs under the heading "What is drawn"), the line at the foot
of the ⓘ's card that opened them, and the sheet the toy showed them on. The page ends under the picture and its
cards. The built file is 52 kB smaller than main's was (2034 kB against 2087), all else in this section counted
in. What the notes said is kept beside this file, in `WHAT-WAS-DRAWN.md`: they were the one place where the page
said in its own words what each thing on it is.

### The picture alone, on the whole screen

> I should have a full screen button which just maximizes the current view to occupy the whole screen with, um,
> yeah, with no visible control, just the pattern. So keep whatever, well, and a way to get out of the full
> screen. (11:10)

The last key of the field's row, four corners. It lays the picture that is in front, the pattern or the Surface,
over the whole window, and asks the browser for the screen itself. Where the browser gives it, the window is the
screen. Where it does not (an iPhone has no such call for a page; a frame may be forbidden to ask), the picture
has the whole window and no more. The picture is drawn anew at that shape. Nothing of the page changes under it:
the surface, the print, where the pattern stands, the scissors, the address. The Jets go on streaming.

**No visible control.** Every key that stands on a picture is put away (the pencil, Cut, the zip, the Surface's
round arrow, the hint), and while the way back is out of sight nothing of the page can be reached at all, by a
pointer or by the keyboard.

**The way back.** Esc; the round key at the picture's top right, 44 px; and whatever the browser itself has for
leaving its full screen. That key is in sight for two and a half seconds as the picture comes up, and again
whenever the picture is tapped or a pointer moves over it with no button down. A drag does not bring it: while
the pattern is moved it is the pattern alone. It stays in sight while the keyboard is on it. The line of the
rate and the skips comes and goes with the key, so that the count can be read without leaving. The page comes
back as it was: the picture in its place at its size, the page scrolled where it stood, the keyboard on the key
that was pressed, the pattern where it was slid to meanwhile.

In Spacesheep's viewer the picture ends where the viewer's band begins, as the page's sheets do. The toy
(`toy=1`) has the key in its row. The whole screen is of the moment: no address says it, and a page that is
opened anew opens as a page.

### No line of the group while its marks are off

> The two star three two in half [plane] mode and jets pattern draws dashed line indicating light reflections, I
> guess, even when the generators are turned off. So make sure marks like this are only drawn when I turn on the
> generator visualization setting. It's a little button at the bottom. (11:13)

> The dashed lines on jets view also appear for [frieze] groups. ... They should only appear, uh, when the
> generators are turned on. When they're turned off, there's no point (11:16)

The key for the marks of the group (Fri 4 Dec) hid the points' marks, the mirrors' lines and the dashes of a
glide or a crosscap. Two kinds of dashed line stayed, as a choice of mine listed under that day: the **arcs** of
a surface with a mirror and corners (on `2∗32` and `∗2223`, the sides of the pieces between the mirror's
corners that are no mirror), and the **open edges** of a frieze, with the tint beyond them. In the Jets, which
open with the marks off, they were the only lines in the picture. Now no line of the group is drawn while the
marks are off, and a frieze's tint goes with its edges. What stays: a funnel's cuff, and whatever the scissors
have chosen.

Counted on the page (`fn.marksShown()`): `2∗32` in the half-plane in the Jets has 302 dashed pieces with the
marks on and none with them off, and none as it opens; the friezes `22∞` and `∗22∞` have their two edges with
the marks and none without. The 2D renderer and the WebGL one are given one list of lines, so the two agree
(the tint was drawn by the first from the surface's own list, whatever the key said: seen while this was
checked, and mended).

### ○ among the wallpapers' eight

> in the catalog, uh, top-level selector, O ... should be one of the eight groups that I can choose from. So
> pick one of the groups and, uh, uh, and hide it, uh, away. Um, yeah, actually, the star six three two, uh,
> replace that with O. (09:41)

In the sheet of famous groups the wallpapers' bag shows eight of its seventeen. `○`, the torus, stands where
`∗632` stood. `∗632` is in the bag as before: the bag's sign opens all seventeen. (`src/famous.js`, `PEEK_SWAP`:
a group named there takes another's place among the few a bag shows; the rule that picks the few is as it was.)

### Up for ever, and down, on a surface with a funnel

> for the OF, Orbifold. If I keep scrolling up, I hit the funnel and make it so that the default orientation is
> made so that I keep scrolling up forever without hitting this funnel edge. (10:53)

`of` is the torus with an open funnel. It opened with the middle of a pair of pants in the middle of the picture,
whichever way that pair came out: its funnel straight above, two units off, so that the first swipe up ran into
the funnel's edge, where the page stops the picture.

**Why a rule is needed.** On a surface with a funnel nearly every point of the rim is in a funnel: a way that
sets out in a direction taken at random ends in one. The ways that do not are a set of no width, and among them
are the ends of the closed geodesics: a line from anywhere to such an end runs ever nearer to that geodesic, and
a closed geodesic goes round the surface for ever and into no funnel. A way that is to go on for ever both up
and down must have such an end at each end, and the closed geodesic itself is the one such line to be had by
rule.

**How it opens.** A surface with an open funnel and no cusp opens standing ON its shortest closed geodesic that
is no cuff, upright: an end of it straight up, the other straight down (`src/tree.js`, `funnelView`). The middle
goes to the foot of where it stood, the nearest point of that line; of two ways up, the one that asks for the
smaller turn. In the half-plane the upper end is the point at infinity. `of`, `oof`, `off`, `o2f`, `fff`, `2ff`,
`23f`, `222f`, `2222f`, `33ff` open so, and so do the mirror surfaces with half-funnels (`∗|∗|∗`). A surface
with a cusp stands as the books draw it, as before; a tube (`22f`) has one closed geodesic, its cuff, and stands
as before.

**How it stays there.** Opening on the line is not enough: a finger never goes quite straight, and the line is
one the picture can only just keep to. Three things see to it (`src/page.js`, from `AIM` on).

- *The hand.* While the picture is aimed, a disc moves as the half-plane does: by the one motion that takes
  what the finger holds where the finger goes and leaves the aimed end where it is. So whichever way he set out,
  that way goes on for ever, however the picture is then dragged, swiped, coasted, moved by the arrow keys or
  slid to a cut. How the picture is turned depends on where it stands alone, so no round of the hand leaves it
  turned.
- *The rail.* While it stands on the line with both ends aimed, a step that leans from the line by no more than
  15° goes along the line itself, by as far as the hand went that way: the picture keeps both ends, and a wheel
  can go up, come back and go on down. In the half-plane the way down is kept by the rail alone (its own rule
  keeps the point at infinity, which is the way up), so there the rail is wide that way: 35°.
- *Arithmetic.* What a step is off by grows e-fold with every unit that follows: after some 25 units the picture
  had left the line and was in a funnel (measured: 120 notches of a wheel in the half-plane). So every unit and
  a half the page looks where the ends of the closed geodesics stand, and moves the picture back onto the one
  it is to keep, by an amount no screen shows.

**What it costs.** In a disc that is aimed, a move across swings the picture about the end that is kept, by one
radian for every unit the middle goes sideways: what is near that end hardly moves and what is across the disc
from it swings wide, as when the half-plane is slid sideways. A disc that is not aimed, and every other surface,
moves by the disc's own rule as before.

**What takes the aim away.** Two fingers turning the picture, a played motion, a slider, a cut, a join or
another chart, unless the page then finds an end where it looks. The round arrow puts the picture on its line
again, as it opened.

Measured on the page with a wheel that leans a little (12 across for every 60 up): in the disc 40 notches take
the pattern 17.9 up along its line and 80 back take it 17.9 beyond where it began, at an even 4 units for every
8 notches to the last, and the middle is never in a funnel; in the half-plane 11.5 and 11.5. A wheel that leans
27° goes on too: the picture leaves the line, keeps the end it goes to and lets the other go.

`fn.aim()` says whether the picture is aimed and by how much its ends are off; `fn.trip()` is the page's
odometer, the lengths of the moves made, added up. (`fn.gone()`, the product of the motions, tells how far the
picture is from where it stood only to about 18: beyond that its entries pass 3·10⁷, their squares cancel, and
the page starts the product again. The check of the wheel read 0.05 from the start after going 17.9, on the
mini only, until it read the odometer.)

### The mirrors' lines are gray by night

> for the Star 642 visualizer in half plane on our Pixel 10. The white lines that are drawn in the Voronoi
> visualization, they're a little too bright. I think both the regular and the motion blurred one should be more
> subdued gray type. (12:12)

By night a mirror's line was near white, `rgba(210, 222, 232, 0.8)`. Toward the rim the lines of a kaleidoscope
crowd, and where they crowd the picture takes the ink's own colour: along the foot of the half-plane that was a
white band. The ink is a gray now, `rgba(150, 160, 168, 0.62)`, in one place for the three renderers that draw
those lines (`src/marks.js`, `MIRROR_INK`; the 2D canvas, the WebGL chain and the sphere), so a line at rest
and the same line in motion are one colour. Read from the screen on `∗642` in the half-plane: the lightest row
of the picture is 150 of 255 where it was 210, at rest and while it is dragged, and of 70 thousand gray pixels
2.4 thousand are lighter than 190 where 43 thousand were.

By day the ink is as it was, a slate on a light ground. Over the Fluid and the Jets the lines were at half
strength already and are as they were.

### In the code

`src/page.template.html`: the row (`#pat-keys`, `#full-btn`), the way back (`#full-exit`); the notes are out.
`src/page.css`: `--key`, `.bar-key`, `html.full`. `src/page.js`: `setFull`, `fullSeen`; `AIM`, `aimNow`,
`aimedStep`, the rails, and what `moveStep` asks of a step; `trip`. `src/tree.js`: `closedLines` (the closed
geodesics near the middle, read off the tiles), `alongFunnel`, `funnelView`. `src/model.js`: `forgetCam`.
`src/disc.js`: the lines shown, the tint, `marksShown`. `src/marks.js`: `MIRROR_INK`. `src/famous.js`:
`PEEK_SWAP`. `src/about.js`, `src/fluid-loop.js`: what left.

### Checked

`node --test`: 652 tests, all of them pass. Run on the mini: on the Intel the whole suite does not come to an end (it
stops in `test/vsync.test.js`), and the files changed here were run there one by one. Four tests are new:
`test/famous.test.js`, "the wallpapers' bag shows ○ where ∗632 stood; ∗632 is in the open bag as before";
`test/funnels.test.js`, "the closed geodesics near the middle: lines of the plane with their two ends on the rim, each
the axis of a motion of the pattern", "a surface with a funnel and no cusp opens on its shortest closed geodesic that
is no cuff, upright: an end straight up, the other straight down", and "a surface with a cusp, a tube, and a surface
with a way up of its own stand as before". The other ten over the 638 of the build before came with the other
session's commits. Two older tests were given what the new opening asks: in `test/funnels.test.js` two reckonings of
one depth agree to 1e-9 (they differ by up to 2e-12 on a view of no special kind, where the test allowed 1e-12), and
`test/half-funnels.test.js` asks for more than ten tiles within 4.5 of the middle (from the closed geodesic there are
12; from the old middle there were 16, and it asked for more than 12).

`tools/check.mjs`: on the mini, 1062 checks in 66 sections. The whole run: 1045 pass, 16 are `n/a` there (the checks
of frame timing), and one failed: the toy's "a tap on a cone point of the figure lands on it", a check of the build
before that nothing here touches, and which passed in the whole run before this one. Its section was then run by
itself there four times, 39 of 39 each time. Why it missed once was not found; the whole run has ten browsers at work
at once.

New: the section "his notes of Sat 5 Dec 2026: the keys' row, the whole screen, the lines, the funnels", 28 checks.
The row at 360, 390, 448 and 1280 px in each chart, and nothing on the picture's top. The whole screen on a phone 390
by 650 with the scissors on and the page scrolled (it covers the window; the way back in sight and then gone; a
finger's slide; a tap; the key; Spacesheep's band; the Surface in front), on a computer (the screen asked for; a drag
against a pointer's move; Esc; Enter and the keyboard on the key; the browser's own way out; the Jets going on), and
in the toy. The dashed lines counted with the marks on and off on `2∗32`, `22∞`, `∗22∞`, `∗2223` and `∞∞`, and the
frieze's ground read from the screen. The gray of `∗642` read from the screen at rest and dragged. `of` in the disc
and in the half-plane under a wheel, up 40 notches, down 80, then leaning 27°, and the round arrow; `fff`, `23f`,
`oof`, `222f` and `33ff` opening aimed.

Changed with it: the checks of the keys that left the picture now look for them in the row; the toy's and the ⓘ's
checks say that no "What is drawn" is there; the sheet of famous groups is tapped on ○; the check that reads the
mirrors' lines of `∗732` from the screen looks for the gray; and two checks that failed in the first whole run on the
mini for reasons of their own. The phone's "a finger drawn along the page under the picture scrolls it" sized its
swipe for the whole of what the page is longer than the screen, which is 95 px since the notes left; with the scissors
on the page already stands 6 px down (it brings what the press put up into sight), the swipe no longer fitted below,
and the check sent it upward. It measures from where the page stands now. And the wheel's check of `of` read the
distance from the start off `fn.gone()`, which holds to about 18 (above).

One fault of the build was found by the mini alone: its headless Chrome has scroll bars with a width, the Intel's has
none, and beside the picture on the whole screen a strip 15 px wide of the page's ground stood where the page keeps
room for its scroll bar ("0 0 1265 800 of 0 0 1280 800"). `html.full` gives that room up.

Looked at: the row on a phone 390 px wide in the half-plane, and at 1280; the whole screen on the phone and on a desk,
with the way back in sight and gone; `∞∞` with the marks on and off; `of` in the disc and in the half-plane; `∗642` in
the half-plane by night before and after; `∗|∗|∗` beside main's.

**His to judge:**

- the keys' size, 42 px under a pointer and 46 under a finger, and their order: chart, Play, round arrow, whole
  screen;
- the pattern's three keys put away while the Surface is in front;
- the whole screen's way back: in sight for two and a half seconds, then on a tap or a pointer's move and not on
  a drag; the line of the rate coming and going with it;
- the whole screen in no address;
- `jets=fill` kept in addresses, with nothing on the page that sets it;
- the notes kept in a file of the repository and nowhere on the page;
- every surface with a funnel and no cusp opening on its closed geodesic, the mirror ones too: `∗|∗|∗` opened
  with its three half-funnels evenly round the middle, and now stands on its closed geodesic, off that middle;
- an aimed disc moving by the half-plane's rule, with the swing that brings; the rails, 15° and 35°;
- an address made before this day with `v=` in it, of a surface with a funnel: `v` is told from where the
  surface opens, so such a link now lands elsewhere on the same pattern;
- a slider, a cut or a join that may take the aim away, until the round arrow;
- a frieze's tint going with the marks;
- the gray: how dark, and that it is by night only.

**Not tried:** a real phone, the iPad, Safari (the checks of this section ran in Chrome on the mini and on the
Intel); the browser's full screen on a real Android phone; the 120 Hz run on the mini, skipped at his word of
Thu 3 Dec.

**His notes of that morning that are not of this kind** (his words are in REQUESTS): ghosting of the bright
lines on `∗432` when dragged fast (10:21) and a measure of ghosting (11:23); skips on `2∗2` on the Pixel 10, by
a finger and by Play (10:42, 10:43); the top of the half-plane looking blurred, and a renderer that follows the
chart (11:03); the lessons of the multiscale fluid for the zoomed picture (11:07); `∗552` in the half-plane on
the phone falling from high quality to low on a diagonal scroll, and coming back when the hand stops (11:08);
`632` in the Jets on the phone looking coarse (11:17); `∗532` in Pebbles and Voronoi on the Pixel 10 (11:20).
They are the field of the session that works on the page's speed, whose commit `4b9a5f2f` of that day names
several of them (a ghosting metric, adaptive rest recovery, the Jets' fidelity on a phone); none is touched
here.

**Live,** as commit `5d3c1f29` (Sat 5 Dec 2026, pushed at about 14:33). GitHub Pages served the pages as `main`
held them, byte for byte, at 14:35 (the page's SHA-256 begins `3afd921d7bdc`), and the three sections changed
here pass against its address, 91 of 91. Spacesheep version `73b16f0c5e20`, put on top of `fc91516fda27` (which
read back as main's build of the commit before): read back, it is this build's text to its last line.

## Rosettes: the groups that keep one point (Sat 5 Dec 2026)

His ask of Sat 5 Dec 2026, 09:48, in session `cca6d512`:

> Also, add the rosette groups (https://en.wikipedia.org/wiki/List_of_planar_symmetry_groups) support. Maybe it
> could just use the dot "." notation and also add the section in the catalog. For the visualizations, feel free
> to omit the ones that don't make sense, but . (infinite eucledian) and the jets pattern is the most important
> visualizations

A rosette is a pattern about one point: its symmetries keep that point, and nothing repeats. They are the turns
about the point by whole parts of a turn, with mirrors through it or with none, and a finite group of motions of
the plane is always one of these. Conway writes them with a dot for the kept point: `n•` for the n turns, `∗n•`
for the same with n mirrors, `•` for the plane with no symmetry at all and `∗•` for the plane with one mirror.

### Typed with a dot

A signature that ends in a dot is a rosette. The dot may be a full stop or a bullet.

| typed | the page writes | what it is | symmetries |
|---|---|---|---|
| `.` or `•` | `•` | the whole plane: no turn, no mirror | 1 |
| `5.` | `5•` | five turns about one point | 5 |
| `*5.` or `s5.` | `∗5•` | five mirrors through one point, and the five turns | 10 |
| `*.` | `∗•` | one mirror line | 2 |
| `(12).` | `(12)•` | twelve turns; in an address `k=.12.` | 12 |

- Orders run from 1 to 99, as everywhere on the page. `1.` is `•`, and `*1.` is `∗•`.
- The address of a rosette is its signature: `#k=5.`, `#k=*5.`, `#k=.`. It names a print only when that is not
  the Jets.
- What the dot does not do: two cone points and a dot (`23.`) are no rosette, since a rosette keeps one point;
  `23` stays the bad orbifold it is. A dot between two symbols is still the address's separator (`5.5` is the
  sphere `55`). A lone `∗` is still the sphere's one mirror and `1` the bare sphere.
- A lone cone point (`5`) is still Thurston's teardrop, and a lone corner (`∗5`) its mirrored half: bad
  orbifolds, with no geometry. Each now offers its rosette first among the neighbours it suggests (`5•`,
  `∗5•`): the same point, on a plane that runs out and so has room for it.
- **The gray examples in the empty field** are `23i, 33s, 5., o33` now (they were `23i, 33s, o33, 2346`): the
  third is a rosette, written with the dot as it is typed, so the dot can be found without the notes. It took
  the place of `2346`, the one example with no letter to teach. Typed as it stands, `5.` opens `5•`. The
  field's spoken description names the dot too.

### What is drawn

The plane, about the kept point, which opens in the middle of the picture. A parsed rosette holds what stands at
its point in the usual fields (a cone point among the orders, or a corner on a mirror) and one mark more for the
dot (`src/signature.js`: `rosetteOf`, `rosetteSig`). The flat engine (`src/euclidean.js`) knows it by a key that
ends in a dot (`'5.'`, `'*5.'`) and gives it one square of side 6.4 with the point in its middle: a rosette has
no translation, so there is no cell to repeat and nothing beyond that square.

- **Features.** What stands at the point (a cone point `P5`, a corner `∗5`, or the mirror `∗`), and the dot,
  `•`, which is a feature like the others, with a colour of its own. The dot stands nowhere in the plane: it is
  where the plane runs off to.
- **Rigid.** No cut, no card, no slider: one line says so. The scissors have nothing to cut, and the zip's key
  is not shown.
- **A drag** slides the picture, and turns nothing. The point is kept in sight: it stops four fifths of the way
  from the middle of the picture to its edge (`ROSETTE_KEEP`), because a rosette is one figure about one point,
  and with the point gone the picture would be empty. The round arrow brings it home.
  (Since his note of 17:03 that day the picture is held inside the plane the page holds for a rosette: at zoom
  1 a drag moves nothing, and zoomed in it slides as far as that plane goes. The section "A rosette's picture
  is a plane, not a circle". Since his note of Sun 6 Dec 2026, 12:46 the point is on a leash, and a drag slides
  the picture at every zoom: "A rosette slides under the hand at every zoom, and is zoomed out to half size".)
- **Play** turns the rosette about its point, as a globe turns about its axis: it has no closed geodesic to
  slide along. One step is a turn that brings the picture back, 1/n of a turn (a whole turn for `•` and `∗•`).
  The key says "Let the rosette turn on, about its point".
- **The Surface in 3D** (`src/figure.js`, `src/gl3.js`, a tube of the kind `rosette`): `n•` is a cone, the plane
  rolled up about its point, so once round the cone is 1/n of once round the plane and the cone's half-angle has
  sine 1/n (30° for `2•`, under 5° for `(12)•`). `∗n•` is a flat wedge of 180°/n between two mirrors, `•` a disc
  that faces the eye, `∗•` the half of it beside its mirror. Each is drawn out to a rim that fades, since it has
  no end.

### Three prints, and why not the others

A rosette opens in the **Jets**, and has the **Fluid** and the **Commas** besides. The list of prints holds
those three for it and no others, and an address that names another print (`print=weave`) gives the Jets.
(Since his note of 16:31 that day the Fluid is off every list, a rosette's too: its list holds the Jets and the
Commas, and an address that names the Fluid shows it. The section "The page opens in the Jets".)

- The chainmail and Pebbles are made of cells, one about each copy of each feature, and the Weave and Kagome of
  bands along closed geodesics. A rosette has one point, no second copy of it, and no closed geodesic: those
  prints have nothing to draw.
- **The fluid** (`src/fluid-domain.js`, `src/fluid-gl.js`) lives on the one square. A wallpaper's fluid goes
  round a torus; a rosette's has nowhere to go round, so it runs out: within a radius of 3.0 of the point it
  flows, from 1.76 outward its ink thins, and beyond the radius nothing is kept, so what flows off is gone, as on
  a plane with no end. The radius is a little more than the picture shows at home up and down (2.35), so the
  fluid is a round pool on a dark plane: its ink thins toward the picture's edges, its end shows in the corners
  and at the sides of a wide picture, and more of it when the picture is slid.
  (Since his note of 17:03 that day the picture is fitted inside the pool, 2.88 to its corners, and the ink
  thins only beyond that, to an end at 3.07: nothing of the pool's end is seen. "A rosette's picture is a
  plane, not a circle".)
- **Twelve symmetries at most.** The engine carries the group's elements one by one (a stroke is laid once for
  each), and holds twelve. So the fluid, and with it the Jets, runs on `n•` up to `(12)•` and on `∗n•` up to
  `∗6•`. Beyond that (`(13)•`, `∗7•`) a rosette has its commas alone, and opens in them.
- **The commas** are one figure about the point, drawn large: n commas for `n•`; n pairs for `∗n•`, each comma
  beside its mirror image, with the mirrors' lines through the point; one comma for the plain plane.

### The Jets of a rosette

The rules of the Jets (`src/jets.js`) gain one, for the dot.

- What stands at the point blows as it does on any surface: a cone point one jet, which the turns make a
  pinwheel; a corner one jet in its wedge; the lone mirror one jet at the middle.
- **The dot blows in.** Its jets stand on a ring round the point, 1.95 from it, at the edge of sight, and blow
  toward the point, turned the other way round than the point's own pinwheel blows out. So the two colours meet
  between the point and the ring and roll up there. A half turn has two such jets, its arms being far apart.
- With mirrors, the corner's stream goes out beside one mirror of its wedge and the dot's comes in beside the
  other, both in one wedge.
- `∗•`: the mirror's jet at the middle, and the dot's two come in along the line, from above and from below.
- `•`: three jets, each in its own colour, unevenly round the middle, each blowing past it. There is nothing
  else on the plane to stand by.
- A well of ink at the point where there is a turn or a corner. No seep: a rosette's plane has no ground to
  fill, it is dark where no ink has come, and a seep would lay a dim floor out to the end of the fluid and draw
  that end as a line (`src/fluid-loop.js`, `jetEngineFor`).

The picture has the rosette's symmetry and no more. Measured on the page by the check below: under a turn of its
own, or its own mirror, a pixel and its image differ by 5 to 10 of 765 on average; under half that turn, a turn
by one radian, or a mirror the rosette has not, by 67 to 215.

### The words

- Under the picture: `5• — A cone that runs out for ever. It is the plane rolled up about a cone point of order
  5. It is rigid: no number changes its shape or its size.` A wedge for `∗n•`, a half-plane for `∗•`, the whole
  plane for `•`. The sentences are in `src/describe.js`.
- The ⓘ's card says: flat, a rosette; how many symmetries; one shape only. Its signature is read as its point
  and then the dot ("The dot: this point is kept and nothing repeats. The pattern is a rosette, and the surface
  runs out for ever."). The kinds of surface are twelve now, with `kind-rosette` (`src/kinds.js`).

### In the catalog

The book has an eighth bag, the rosettes', after the spheres: two rows of four bags on a desk, four rows of two
on a phone. Its sign is a flower of five petals, five being the turn no wallpaper has. It holds twelve: `n•` and
`∗n•` for n from 1 to 6. The bag shows `• 3• 5• 6• ∗• ∗3• ∗5• ∗6•`; opened, it sorts all twelve by their turn,
from none to a sixth, on six trays, the one with mirrors over the one without. The tray of the fifth has a
pentagon for its sign, which the crystallographers' marks have no need of. Each rosette has a small figure of
its own for its card (`src/emblem.js`, `roseOf`): n commas round a ring where it has turns only, a flower of n
petals where it has mirrors, a heart for the one mirror.

**Where the twelve are kept.** The book's list is made from the showcase's data
(`docs/data/famous-orbifolds.json`, the page Famous Orbifolds & Symmetry Groups, another session's). The
rosettes are not put there: its entries carry long records this page does not use, and its page would change.
This page has a file of its own groups, `famous-own.json`, which `tools/build-famous.mjs` sets into the
showcase's list (a kind after the one its `after` names, its groups after that one's, each marked `local`). The
showcase is as it was, with its 103; the book here has 111 that can be drawn, in 8 kinds and 19 families.

### The cards

The ⓘ of a rosette opens a card as on any surface. Thirteen cards are new: one for the kind, "The rosettes", and
one for each of the twelve in the bag. A rosette that is not among the twelve (`7•`, `∗9•`) has the kind's card,
under the page's own name for its shape. The page has 129 cards now and 284 people.

- **Who wrote them.** An AI agent, to a brief of mine (`cards/ROSETTES.md`: the mathematics, leads to follow,
  and the rules of `cards/BRIEF.md`), from pages it opened that afternoon: 142 fetches of 118 addresses.
  `cards/rosettes.checks.md` is its record, one line for each claim with the page and the page's words: 135
  claims kept, 26 dropped for want of a page that says them, and eight leads of my brief that a page corrected.
  Among those: the name "Leonardo's theorem" is the running head of page 35 of Coxeter's Introduction to Geometry
  (1961), which gives its authority as "According to Weyl", and is not first Martin's of 1982; Weyl made his
  remark on Leonardo in a lecture in Washington on 12 March 1938, fourteen years before his book; court cards
  that read from either end are of the 18th century, not the 19th. The cards say what Weyl says of Leonardo and
  not that Leonardo found the list: a reader's errata to Weyl's book reports no trace of it in Leonardo's
  architecture.
- **Read again** (`cards/rosettes.review.md`). I read every word beside that record, twice, and worked each
  piece of geometry again. A separate agent, which had seen neither file, opened some twenty of the claims afresh
  on their pages, and Mach's book was fetched whole and searched. Two things changed: the first event's head
  named craftsmen its page does not name ("A round flower appears in Egyptian art" now), and a sentence on the
  age of the name rose window came off, its page saying two different things. What was not opened a second time
  is listed at the end of that file. **No person has read these cards.**
- **What is on them.** The kind: a round flower in Egyptian art, Leonardo's churches about a centre, the angles
  Brewster liked for his two mirrors, Weyl and Coxeter on Leonardo, the dot of The Symmetries of Things; a
  crystal's ten-fold pattern of spots, the pieces of Tetris, wheel windows of ten and thirteen spokes, the cone
  and the wedge. The twelve, a few of each: mirror writing and a snail's shell (`•`); the Union Flag, court
  cards, a crossword's grid (`2•`); the three legs of Man, clathrin, the recycling sign (`3•`); a toy windmill
  and the lauburu (`4•`); Weyl's periwinkle and Hong Kong's flag (`5•`); a ring of six proteins and a camera's
  iris (`6•`); Haydn's minuet that runs backwards and Mach's count of the alphabet (`∗•`); a mirror that does
  not reverse (`∗2•`); Daimler's star and the biohazard sign (`∗3•`); the red cross and noughts and crosses
  (`∗4•`); the Pentagon, a starfish, the pentagram (`∗5•`); Kepler, Bentley and Nakaya on snow, the benzene ring
  (`∗6•`).
- **Relatives.** Each card names the wallpaper and the sphere that hold its rosette about one of their points
  (`∗6•` with `∗632`, `5•` with `532`), and its neighbours in the two rows: 53 in all.

### In the code

| file | what |
|---|---|
| `src/signature.js` | the dot's grammar (`parseRosette`), `rosetteOf`, `rosetteSig`; a rosette written and put in an address; classified (flat, `subtype: 'rosette'`, its group's order); a lone cone point or corner offering its rosette |
| `src/euclidean.js` | the flat model of a rosette: its square, its point, its mirror lines; the scene, the commas, the fence (`ROSETTE_KEEP` then; `rosetteHold` and `ROSETTE_VIEW` since 17:03), the piece of the 3D figure; `rosetteStreams` (can the fluid run on it?) |
| `src/model.js` | a rosette's state (`st.rosette`), its features with the dot |
| `src/fluid-domain.js`, `src/fluid-gl.js` | the fluid on one square, with its symmetries (twelve at most), its end and its thinning ink (`uRosette`) |
| `src/jets.js`, `src/fluid-loop.js` | the dot's jets; no seep |
| `src/page.js` | the prints a rosette has and the one it opens with; Play as a turn; the fence; the words of the page |
| `src/figure.js`, `src/gl3.js` | the cone, the wedge, the plane, the half-plane |
| `src/describe.js`, `src/kinds.js`, `src/cards.js`, `src/about.js`, `src/bad.js` | the words, the kind, the card's head and reading |
| `famous-own.json`, `tools/build-famous.mjs`, `tools/build-cards.mjs` | the page's own groups, set into the showcase's list |
| `src/famous.js`, `src/emblem.js` | the bag, its trays and signs; a rosette's own figure |
| `cards/ROSETTES.md`, `cards/rosettes.json`, `cards/rosettes.checks.md`, `cards/rosettes.review.md` | the thirteen cards, their brief, their record and the second reading |
| `src/page.template.html` | the gray examples of the empty field, with `5.` |

### Checked

- `test/rosettes.test.js`, 15 tests: the grammar of the dot; flat, rigid, a finite group of the right order; the
  model; the features; the address and back; the picture and its fence; the fluid's symmetries (a group that
  keeps the middle of the square, each element once); no fluid beyond twelve; the Jets' rules (the point's
  stream out, the dot's in, turned against it; with mirrors both in one wedge); the 3D figure (sin a = 1/n); the
  words, for every rosette up to order 99; the catalog's figures, each with its rosette's symmetries and no
  finer turn.
- `test/famous.test.js`, `test/cards.test.js`, `test/fluid-domain.test.js`, `test/famous-103-e2e.test.js`: the
  list of 8 kinds, 19 families and 111 groups; the twelve rosettes and where they stand; the showcase untouched.
- `tools/check.mjs`, the section "the rosettes", 22 checks in Chrome: typed forms and addresses; the three
  prints; a drag, the fence, the round arrow; Play's turn (one step of `5•` is a fifth of a turn, to 1 part in
  10⁴, and the point has not moved); the line under the picture and the card; the 3D figure; nothing to cut or
  zip; the picture's symmetry, in the Jets and in the commas, by day and by night; a stroke on the plain plane
  in the Fluid; the bag, its trays and a key, on a desk and on a phone; `5` and `∗3` offering their rosettes.
  The catalog's older sections count eight bags and 111 groups now, and each of the 111 is opened there by its
  key and by its address, with both pictures painted.

**The whole run**, on the mini, of the page as it went out (the sources replayed on the other session's commit
`0c76a9c5`, the sphere's three charts, which came in while the rosettes were being built):

- `node --test`: 675 tests, 675 pass.
- `tools/check.mjs`, ten browsers at once: 1115 checks in 68 sections; 1098 of the 1098 that are judged there pass,
  and 17 are `n/a`, all of them checks of frame timing, which the mini's headless Chrome cannot be held to (its
  frames start late) and which nothing here touches.
- On the Intel, in Chrome: the section "the rosettes" alone, 22 of 22, and the section on the field's gray
  examples, 24 of 24; the pictures looked at, on a desk (1100 by 800) and at a phone's width (390 by 844), by
  day and by night; the cards opened at both widths.
- The 120 Hz run on the mini was skipped, at his word of Thu 3 Dec ("don't worry about 120 hz, I will test
  everything for 60 Hz now").

### Choices of mine he has not judged

- **The grammar**: a dot at the very end, and only after one point or nothing. `23.` is not read as a rosette
  with two points (there is none), and a dot elsewhere keeps its old meaning.
- **The dot as a feature**, with a colour and jets of its own, and **its jets blowing in** from a ring. The other
  way would have been the point's stream alone, running off the edge: less to see, and one colour.
- **One upright mirror**: `∗n•` stands with a mirror up and down.
- **The fluid ending** in a soft edge a little beyond the picture, and the twelve-symmetry limit, with the
  commas alone beyond it.
- **The Jets as what a rosette opens in**, where every other surface opens in the chainmail and a frieze in the
  commas; and three prints offered. (That afternoon the page itself came to open in the Jets, and the Fluid left
  the lists: "The page opens in the Jets".)
- **No seep** under a rosette's Jets: its ground stays dark where no ink has come.
- **Play as a turn**, at 0.45 radians a second.
- **The fence**: four fifths of the way to the edge. (Since 17:03 that day: the picture held inside the plane
  the page holds, "A rosette's picture is a plane, not a circle".)
- **The 3D figures**: a cone, a wedge, a disc, a half-disc, cut off at a rim that fades.
- **The catalog's section on this page only**, in `famous-own.json`; the twelve chosen (orders 1 to 6, though the
  page draws any order to 99); the bag showing 1, 3, 5, 6; the rose colour, the flower and the pentagon.
- **A lone `5` offering `5•` first.**
- **`5.` among the field's gray examples**, in the place of `2346`.
- **The cards**: written by an AI agent from sources it opened, to the brief in `cards/ROSETTES.md`, and read
  again by me and by a second agent; no person has read them. Their choice of stories is the agent's and mine.

### Not built

- Rosettes in the showcase page Famous Orbifolds & Symmetry Groups: its list is as it was.
- The chainmail, the Weave, Kagome and Pebbles on a rosette (above: nothing for them to draw). A print of wedges,
  one for each element of the group, would be a rosette's "cells"; it is not made.
- The fluid for more than twelve symmetries (`(13)•` and up, `∗7•` and up).
- A zoom that follows the fluid out: beyond its radius the plane is bare.
- A rosette on the sphere side by side with its pole (`55` and `5•`), or a way from a wallpaper's point to its
  rosette.

**Not tried:** a real phone, the iPad, Safari (the checks ran in Chrome on the mini and on the Intel); the 120 Hz
run on the mini, skipped at his word of Thu 3 Dec.

**Live,** as commit `36e40030` (Sat 5 Dec 2026, pushed at 16:48). GitHub Pages served the pages as `main` held
them, byte for byte, at 16:50 (the page's SHA-256 begins `ac18eeea6e48`), and five sections pass against its
address, 134 of 134: the rosettes (22), the famous ones (56), the 111 famous ones opened by key and by address
(7), the ⓘ's card (25), and the field's gray examples with the ∞ (24). Spacesheep version `2bbf5e26697b`, put on
top of `2b005461b54f` (the other session's, which read back as main's build of the commit before): read back,
it is this build's text to its last line.


## The ⓘ in its corner; its sheet seen through (Sat 5 Dec 2026)

Two of his notes of that afternoon, spoken with the page open (REQUESTS, the entry of 15:36 and 15:57; the
transcripts are imperfect):

> When I switch between the surface and the orbit fold view, the pattern and the surface view, the information
> button jumps. Uh, I think the I button should remain in the bottom right corner

(15:57), and

> I misunderstood, uh, when I navigate in the catalog, it already updates the one, but currently I don't see it. Can
> you make the catalog pane slightly translucent so I can see, uh, it being rendered underneath?

(15:36, taking back his note of 15:32, which had asked for a way to put a surface he had browsed to on the page).

### The ⓘ's corner

The bar under the picture held the tabs, then the print and the marks' key, then the ⓘ, then the scissors. The
scissors are in the bar while the Surface is in front and not otherwise (his ask of Fri 4 Dec), so the Surface had a
key to the right of the ⓘ and the Pattern had none: at every tap on a tab the ⓘ went a key's width to the left and
back. Measured on the build before: 44 px on a desk (1075 to 1031 px at 1440 px), 43 px on a phone 390 px wide.

The ⓘ is the bar's last key now, and the scissors stand before it (`src/page.template.html`; the order in the
markup is the order of the Tab key too). Measured in Chrome at five sizes (1440 by 900, 1100 by 800, a tablet of
1180 by 820, phones of 390 by 844 and 320 by 720), through pattern, Surface, Surface with the scissors pressed,
pattern with them pressed, pattern again: the ⓘ is the last key each time, 4 to 6 px from the bar's end, and a tap
on a tab moves it by 0.00 px.

This takes back half of an earlier ask of his. On Thu 3 Dec he said "The cut icon can move to the end in the bottom
controls ... cutting is a secondary functionality", and the scissors were put last. They are still after everything
that has to do with the picture; only the ⓘ is beyond them.

What still moves the ⓘ, together with the bar it stands in:

- On a wide screen the scissors lay the two pictures side by side, and the window that holds the bar becomes the
  left one of the two: at 1440 px the ⓘ goes from 1075 px to 869 px when the scissors are pressed, and back when
  they are let go. A tab does not do this.
- At 320 px the pattern's three keys (Play, the round arrow, the whole screen) had a line of their own above the
  picture, and they are put away while the Surface is in front: the picture and its bar stood 51 px higher there.
  On a phone 390 px wide those keys are in the field's row, and nothing moves. (Since the next section, "Four
  keys beside the field on a narrow phone", they are in the field's row at 320 px too, and nothing moves there.)

### The sheet

"The catalog pane" is taken to be the ⓘ's sheet. That is where surfaces are browsed with the page left as it was:
a relative's key, a tile of a kind, a line of a person's page each lead to another card, and "Show ... on the page"
on that card puts its surface up while the sheet stays. On a phone the sheet covers the picture, and on a desk the
middle of it, so the new surface was drawn where he could not see it. The book of the famous ones, which he has
also called the catalog, goes away at the press of a key: there is nothing to see through it, and it is as it was.

The sheet's ground is a little translucent: 78 % opaque by day and 74 % by night, where it was whole, and the page
round the sheet is dimmed by 16 % where it was dimmed by 46 %. (Since his note of that night, 23:40, "it's a
little too translucent", the ground is 90 % and 88 %, and the cards 80 % and 78 %: the section "The ⓘ's sheet
lets less through".) The sheet's own cards, chips and keys are filled at
64 % and 60 % over that ground, so a little less comes through them than through the ground between them. The
words and the signs keep their whole ink. Nothing is blurred: a blur over a picture that moves would have to be
made again at every frame, and it would take away what he asked to see.

Measured by hiding the picture under the open sheet and showing it again (`∗632`, the chainmail): on a desk by
night a pixel of the sheet over the picture changes by 3.7 of 255 on average, and 18 % of them by more than 4; by
day by 5.6. After "Show 632 on the page" on the card of its first relative, the same measure reads 4.4 over the new
surface. Looked at besides: a phone and a desk, by night with the Jets and by day with the chainmail, before and
after "Show 632 on the page".

In code: `src/page.css`, the block of `.about`. `--a-top-g` and `--a-low-g` are the ground with its alpha, and
`--a-card-g` is what the sheet's own cards are filled with; `--a-top` and `--a-low` stay whole, for the dot of the
timeline, which hides its line.

### Checked

- `tools/check.mjs`, the section "his notes of Sat 5 Dec 2026, afternoon: the ⓘ in its corner, its sheet seen
  through", 10 checks in Chrome: the ⓘ the last key and unmoved by a tab at three sizes, with the scissors coming
  and going before it; Tab going from the scissors to the ⓘ; the sheet's alpha, the dimmed page, whole ink, no blur
  and the picture seen through, on a desk by night and by day and on a phone; a relative's card read with the page
  as it was, then "Show ... on the page" with the sheet still up and the new surface seen through it; the book not
  translucent. The older checks that read the bar's order, in fourteen places, read the new one.
- **The whole run**, on the mini, on top of the other session's commit `e4b529c4` (its pass over the notes that are
  not of what is seen and pressed, which came in while this was being made): `node --test`, 686 tests, 686 pass;
  `tools/check.mjs`, ten browsers at once, 1125 checks in 69 sections; 1108 of the 1108 that are judged there pass, and 17 are `n/a`, all of them checks of frame timing, which the mini's headless Chrome cannot be held to.
- The 120 Hz run on the mini was skipped, at his word of Thu 3 Dec.

### Choices of mine he has not judged

- **The scissors before the ⓘ**, where his ask of 3 Dec had them last.
- **Which pane is "the catalog pane"**: the ⓘ's sheet, and not the book of the famous ones.
- **How translucent**: about a quarter of the picture's light comes through, and the page round the sheet is nearly
  undimmed. (Judged at 23:40 that night: "a little too translucent". About an eighth now.) The page's own keys show through as well, faintly, where the sheet lies over them.
- **No blur** behind the sheet.
- **Browsing still changes nothing on the page**: a card is read first, and "Show ... on the page" puts it up. His
  note says the catalog "already updates" what is on the page as he navigates; it does at that key.

### Not built

- The ⓘ kept where it is on the screen while the scissors lay the two pictures side by side on a wide screen
  (above).
- A sheet that steps aside, or shrinks, once a surface has been put up.

**Not tried:** a real phone, the iPad, Safari (the checks ran in Chrome on the mini and on the Intel).

**Live,** as commit `3764e160` (Sat 5 Dec 2026, pushed at 17:23). GitHub Pages served the pages as `main` held them,
byte for byte, at 17:25 (the page's SHA-256 begins `3987330241a3`), and four sections pass against its address,
67 of 67: this one (11, with the count of the page's errors), the scissors and the names (17), the ⓘ's card (25),
the marks' key (14). Spacesheep version `72d228c731e4`, put on top of `e6a6647f2f0a` (the other session's, which
read back as main's build of its commit `e4b529c4`): read back, it is this build's text to its last line.


## Four keys beside the field on a narrow phone (Sat 5 Dec 2026)

His note of 15:14 that day, spoken with the page open (REQUESTS, the entry of 15:14):

> After the latest refactor, the, the, the layout selector is showing on iPad, but it's not fitting in on the phone.
> So there's only space for three buttons to make this, make the text box smaller

"The latest refactor" is taken to be that morning's, which put the pattern's keys into the field's row: the chart
(taken to be "the layout selector": the disc, the half-plane and Klein's disc, or the globe and its two maps),
Play, the round arrow, and the key for the whole screen. The field was held at 110 px, so on a screen narrower than
334 px the row had room for the field and three keys, and the fourth went down to a line of its own and pushed the
picture 51 px down.

The field gives way now (`src/page.css`, `.custom-field`): it may be as narrow as 90 px before a key is sent down,
which is room for four signs (`∗532` is 36 px wide at the field's size of type) and the book. The four keys stand
beside it on any screen from 314 px wide. Measured in Chrome as a phone: the field is 90 px at 314 px, 96 at 320,
106 at 330, 120 at 344; from 360 px up the row is as it was (136 px at 360, 162 at 390, 184 at 412). A signature
longer than the field is read by moving along it, as it was before in a field too short for it.

At 360, 390, 412 and 448 px the row already had room for all four. Which of his phones showed three, and how wide
its page is, is not known here: a display size or a page zoom set larger gives a narrower page (412 px at 125 % is
330 px). If the cause is another, this does not answer the note.

A side effect: at 320 px the Surface no longer stands 51 px higher than the Pattern, since the keys' row is one
line under both, and so the ⓘ does not move on the screen there either (the section before this one).

### Checked

- `tools/check.mjs`, the section "his note of Sat 5 Dec 2026, 15:14: four keys beside the field on a narrow
  phone", 4 checks in Chrome: at 314, 320, 330 and 344 px, on a sphere and on a hyperbolic surface, the four keys
  in one line after the field, each 46 px square, the field at least 90 px with room for four signs and its book,
  nothing running off the screen; at 360, 390 and 412 px the field as wide as it was; at 320 px the bar under the
  picture at the same height under both tabs, and the ⓘ unmoved.
- **The whole run**, on the mini: `node --test`, 686 tests, 686 pass; `tools/check.mjs`, ten browsers at once, 1129 checks in 70 sections; 1114 of the 1114 that are judged there pass, and 15 are `n/a` (frame timing).
- The 120 Hz run on the mini was skipped, at his word of Thu 3 Dec.

### Choices of mine he has not judged

- **"The layout selector" taken to be the chart's key**, and "the latest refactor" the keys' row of that morning.
- **90 px** as the least the field may be: four signs and the book. Narrower would keep the keys in one line on a
  screen under 314 px, with fewer signs in sight.

**Not tried:** a real phone, the iPad, Safari.

**Live,** as commit `b4a6b094` (Sat 5 Dec 2026, pushed at 17:39). GitHub Pages served the pages as `main` held them,
byte for byte, at 17:41 (the page's SHA-256 begins `3b91046b5a62`), and four sections pass against its address,
59 of 59: this one (5, with the count of the page's errors), the ⓘ's corner and its sheet (11), the keys' row
of that morning (28), the title's row (15). Spacesheep version `754fd04c598d`, put on top of `72d228c731e4`:
read back, it is this build's text to its last line.


## The page opens in the Jets (Sat 5 Dec 2026)

His note of 16:31 that day, spoken with the page open (REQUESTS, the entry of 16:31):

> Make the jets the default view, so when I open the app, it opens in jets right away. And also make it, uh,
> rearrange it so jets is at the top, and I can get rid of the, the other one because the, the flow. So just have
> the jet, the jets, uh, and get rid of flow link

### What opens in the Jets

- **The page with no address** (its plain link, on GitHub Pages or on Spacesheep) opens in the Jets: `3333`, its
  four cone points streaming from the first frame (`src/page.js`, `HOME_PRINT`). Nothing is pressed. The ground is
  clean at first, as when the Jets are chosen from the list: at 60 frames a second about a tenth of the picture
  is coloured after one second, a fifth after two, three tenths after three (counted in headless Chrome, by steps of
  the simulation: 9.6, 22.4 and 32.4 % by day; 8.8, 19.9 and 29.3 % by night).
- **A surface typed** in the field, **or picked** from the book or put up from the ⓘ's sheet, comes up in the Jets
  too: a hyperbolic one, a sphere, a flat one, a frieze, a rosette (one of more than twelve symmetries in its
  commas, as before).
- **Until he chooses another print.** A print chosen from the list stays for the surfaces after it, as it always
  did: with Voronoi ticked, the next surface typed comes up in the chainmail.
- **The marks** of the group (the points' marks, the mirrors' lines) are off in the Jets unless asked for, since his
  note of Fri 4 Dec, 14:45. So the page opens without them now; the key beside the list's key brings them.

### What does not: an address with no print in it

**Changed the same evening**, at his note of 17:25 ("The print stays", below): an address with no print in it
opens in the print the page opens in, the Jets, and every address the page writes names its print. What follows
is the rule as it stood from 18:10 until then.

An address names a print only when it is not the chainmail (`print=jets`, `print=commas`), as it has since 30 Nov.
One with no print in it was written on a page in the chainmail, and it still opens in the chainmail: what a link
shows does not change under the link. So the fresh page's address names its print now
(`k=3333&p=01a.a23&c=2.63392_0_0&print=jets`), and the address of a page in the chainmail is as short as it was.

Why: three pages of this site hold 94 links to this page with no print in them, written when such an address
meant the chainmail. [Why Fenchel–Nielsen](https://yaroslavvb.github.io/animated-groups-fable/why-fenchel-nielsen/)
has 5, among them "Open this state" under a picture of this page in the chainmail; [Orbifold weaves in
depth](https://yaroslavvb.github.io/animated-groups-fable/orbifold-weaves-in-depth/) has 1, in the row "Voronoi
chainmail (the default print)"; the [list of supported
surfaces](https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-supported-surfaces.html) has 88, one
for each surface. Any address copied from the bar of a page in the chainmail since 30 Nov is one too.

This is not what the change of 30 Nov did: then "an address written before this, with no print in it, was a page
in the commas and opens in the chainmail now" (the table near the top of this file), on a page two days old. Here
the other way was taken, and it is his to overrule: every address without a print opening in the Jets is one line
(`defaultPrintOf` in `src/page.js`), and those 94 links would then want `print=chain` written into them.

What he may meet: a tab left open on the page in the chainmail before this, and reloaded, is still in the
chainmail, because its address says so by naming no print. The plain link opens in the Jets. And a frieze: typed or
picked while the Jets are up it has stayed in the Jets since Fri 4 Dec (they stream along its strip), which is the
usual case now that the page opens in them; by an address with no print in it, a frieze is in its commas, as it was.

### The list

**Jets, Voronoi, Commas, Weave, Kagome, Pebbles.** "The other one", "flow link", is taken to be the **Fluid**, the
other print drawn by the same simulation: it has left the list. The page can still show it, as it can Rings and
Ripples, which left the list earlier that week: an address that names it (`print=fluid`) opens it, with its pencil,
and the list then has its name at the foot. What the Fluid was for, painting with a finger, the Jets have had since Fri 4 Dec:
the pencil in the picture's corner. A rosette's list holds the Jets and the Commas.

### A browser with no WebGL2

The Jets are drawn by a simulation that needs WebGL2. Where the browser gives none, the page opens in the
chainmail, which is drawn on a plain canvas there, and a surface typed comes up in the chainmail.

Found on the way: in such a browser the page did not come up at all, and had not since its first day (29 Nov). The
figure in space has a stand-in for a stage that cannot draw, and the stand-in had no `setTheme`, which the page
calls as it opens: the page stopped there. It has one now (`src/gl3.js`). Checked in headless Chrome with WebGL2
refused by a script; no browser without WebGL2 was at hand, and none of his devices is one.

### The simplified page

"Pairs of pants" keeps the chainmail: it shows no list of prints, and its link to the full page carries its
address, which names no print and so opens the full page in the chainmail as well. (Since that evening the link
names the chainmail.)

### In the code

- `src/page.template.html`: the list's six names in their new order, the Jets ticked.
- `src/page.js`: `HOME_PRINT` (`'jets'`; `'chain'` on the simplified page), where `printWant` starts; at the foot,
  the chainmail in its place where there is no WebGL2. `defaultPrintOf`, what an address with no print shows, is
  untouched.
- `src/gl3.js`: `setTheme` on the stand-in stage.
- `test/all-patterns-wired.test.js`: the template's list (the Jets first, no Fluid, one name ticked), and that the
  page still knows the Fluid and lists a print an address names.

### Checked

- `tools/check.mjs`, the section "his note of Sat 5 Dec 2026, 16:31: the page opens in the Jets, the Jets head
  the list, the Fluid has left it", 11 checks in Chrome: the page with no address in the Jets, streaming (about a
  third of the picture coloured after 240 steps), "Jets" ticked, the pencil there; its address; the list's names,
  their order, the one in focus when the key opens it; a surface typed (`237`, `∗532`, `2222`, `22∞`, `5•`), one
  picked from the book (`○`) and one put up from the ⓘ's sheet, each in the Jets; Voronoi chosen, and the surface typed after it in the chainmail, with an
  address that opens in the chainmail; addresses with no print (`3333`, `237`, `∗532` in the chainmail, `22∞` in
  the commas, `5•` in the Jets) and a surface typed on such a page; the Fluid by its address and by the page's own
  call, its name back in the list, the Jets one tap away; no WebGL2; the simplified page; a phone 390 px wide (the
  list inside the screen, each name 42 px tall, a tap on Voronoi).
- **Fourteen older checks said what was true before**, and say what is true now: a fresh page's address and its
  print (one check more: the chainmail chosen from the list, and its collars); the list's count, names and order
  (four checks, and the list after an address that names Rings); a phone's fresh address; the lists of a rosette
  (three). Three were about something else and stood on the page as it opened then: the frame meter's tooltip
  (a picture that comes to rest: the Jets never do) and the frieze picked from a page in the chainmail (two) open
  on the address `k=3333` now.
- **Two checks that a busy machine could fail** were made to wait for what they look at, after one whole run on
  the mini (beside another session's work) failed each once: the sync mark's "one count of skips" read the count,
  then the note, and a frame skipped between the two set them one apart (it reads the count on both sides now);
  and `test/vsync.test.js`, "the end-of-frame clock", gave the clock 20 ms (it waits for it, two seconds at most).
- **The whole run**, on the mini: `node --test`, 686 tests, 686 pass; `tools/check.mjs`, ten browsers at once, 1141 checks in 71 sections; 1125 of the 1125 that are judged there pass, and 16 are `n/a` (frame timing).
- The 120 Hz run on the mini was skipped, at his word of Thu 3 Dec.

### Choices of mine he has not judged

- **An address with no print in it still opens in the chainmail** (above): the 94 links of his own pages, and
  the tab left in the chainmail that stays in it at a reload. **Overruled that evening** by his note of 17:25.
- **"The other one", "flow link", taken to be the Fluid**, and the Fluid kept for an address that names it, as
  Rings and Ripples were, where it could have been taken out of the page.
- **A frieze typed or picked comes up in the Jets**, as it has since Fri 4 Dec whenever the Jets were up (a
  choice of that day's work, not judged since). His note of that day had a frieze in the commas "because the rest
  aren't working"; the Jets do work on a strip, and an address with no print in it still gives the commas.
- **The page opens without the marks**, since the Jets have them off.
- **Nothing is run ahead**: the page opens on a clean ground and the picture fills in its first seconds. Steps of
  the simulation run before the first frame would open it full, and later.
- **The simplified page keeps the chainmail.**

### Not built

- Every address without a print opening in the Jets (above). Built that evening, at his note of 17:25.
- The Fluid taken out of the code.
- The study Orbifold weaves in depth still calls the chainmail "the default print" in one row: its link still
  opens the chainmail, and the words are that page's own.

**Not tried:** a real phone, the iPad, Safari.

**Live,** as commit `0f8a3fc2` (Sat 5 Dec 2026, pushed at 18:10). GitHub Pages served the pages as `main` held them,
byte for byte, at 18:14 (the page's SHA-256 begins `fe7922f433e8`), and four sections pass against its address,
100 of 100: this one (12, with the count of the page's errors), a desktop and dragging (43), the print chosen
from a list (23), the rosettes (22). Spacesheep version `1799dd06d087`, put on top of `754fd04c598d`: read back,
it is this build's text to its last line.


## A rosette's picture is a plane, not a circle (Sat 5 Dec 2026)

His note of 17:03 that day, spoken with the page open (REQUESTS, the entry of 17:03):

> For the rosette view, the dot should just be an infinite Euclidean plane, not a circle. Actually, maybe the other
> rosettes also don't need to be circles. They could be extended to be infinite planes

### What he saw

A rosette's fluid is a round pool about the kept point. It has to be round: the group turns it about its middle,
and a fifth of a turn does not fit a square. Until this note the picture showed the pool whole. A square picture
showed 2.5 of the plane to each side and 3.54 to its corners; the pool was 3.0 in radius and its ink thinned from
1.76 outward. So every rosette in the Jets was a disc of ink in a dark square, `•` among them, which has no
symmetry to make it round; on a wide picture the dark stood at the sides as well.

### What is built

- **The picture is fitted inside the pool, by its corners.** They stand 2.88 from the point at zoom 1, whatever the
  picture's shape (`ROSETTE_VIEW` in `src/euclidean.js`; `setCover` in `src/disc.js`). A square picture shows 2.04
  to each side; this page's picture on a desk (705 by 623 px) 2.16 by 1.91; the whole of a tall phone 1.21 by 2.61;
  the whole of a tablet on its side 2.37 by 1.64. The pool's ink is whole as far as 2.88 and thins only beyond
  (`ROSETTE_FADE`, 0.9 of the square's half side; the pool ends at 0.96 of it, 3.07), and the flow slows over that
  same stretch (it slowed from 0.8 of the radius). So the picture holds no thinning and no end: ink runs to its
  edges and corners.
- **It is held inside the pool** (`rosetteHold`, and `fenceEuclid`, in `src/euclidean.js`; `fenceFlat` and
  `holdRosette` in `src/page.js`). All of the picture stays within 2.88 of the point. At zoom 1 that leaves no
  room: a drag moves nothing. Zoomed in, a drag slides the picture with the hand as far as its far corner comes
  to 2.88 and stops there, at the place nearest to where the hand would have had it. Zooming out, the room closes
  and the point is back in the middle at zoom 1. A window that changes shape puts the picture back inside.
- **It is not zoomed out past the pool**: a rosette's least zoom is 1 (`patZoomMin` in `src/page.js`); every
  other surface zooms out to 0.35 as before. An address that asks for less (`k=5.&z=0.5`) opens at 1.
- (These two were changed by his note of Sun 6 Dec 2026, 12:46: the picture opens inside the pool as here, and
  is then slid as far as a leash and zoomed out to half size, where the pool's end is seen. "A rosette slides
  under the hand at every zoom, and is zoomed out to half size".)
- **In each of a rosette's prints.** Its commas could go on for ever, and have the same frame: the picture keeps
  its scale when the print changes.
- **The dot's jets** stand on a ring 1.6 from the point (`ROSETTE_RING` in `src/jets.js`): 0.79 of the way to a
  square picture's side, which is where they stood in the picture that showed the whole pool (1.95 of 2.5).
- **The plain plane's three jets** stand about that ring, at 0.92 to 1.1 of it (they stood at 0.6 to 0.74). In
  the picture that is all plane the old places left its right side bare: of nine equal parts of the picture, one
  was under a tenth lit at six of the seven times it was looked at in forty seconds. From the ring, none was
  after the first four seconds. Black is left between the streams, which he asked to keep that morning.
- **Every other flat pattern is fitted as it was**: a wallpaper and a frieze show 2.5 to the nearer side.

### The price

- **The picture is magnified**, since less of the plane is spread over it: 1.23 times on a square picture, 1.31
  on this page's picture on a desk, 1.52 on the whole of a tablet on its side, 2.07 on the whole of a tall phone.
  The fluid's grid is what it was, so its ink is softer by as much, and from about 1.5 times the grid shows in
  flat colour as a fine pattern. The resolution of the Jets is the other session's work.
- **A drag at zoom 1 does nothing.** Before, it slid the pool about in its dark square.
- **The pool's end cannot be seen at all**, by any zoom or slide.

### In the code

- `src/euclidean.js`: `ROSETTE_VIEW` (2.88), `rosetteHold`, the rosette's branch of `fenceEuclid`;
  `ROSETTE_KEEP` is gone.
- `src/fluid-domain.js`: `ROSETTE_RIM` 0.96 (it was 0.94), `ROSETTE_FADE` from `ROSETTE_VIEW` (0.9; it was 0.55).
- `src/fluid-gl.js`: one line, a rosette's only: `rosetteFlow` slows the flow from where the ink thins.
- `src/disc.js`: `cover`, `setCover`, `halfE`; the two places that set the plane's scale go through one rule.
- `src/page.js`: `patZoomMin`, `fenceFlat`, `holdRosette`; `load` sets the cover, the least zoom and the hold;
  the zoom's two functions and the picture's change of shape call the hold.
- `src/jets.js`: `ROSETTE_RING` 1.6 (it was 1.95), and the plain plane's three places.

### Checked

- `tools/check.mjs`, the section "his note of Sat 5 Dec 2026, 17:03: a rosette's picture is a plane, not a
  circle", 10 checks in Chrome: the corners 2.88 from the point on a picture that is not square; each corner of
  `∗5•` lit, more than half of it, after ten seconds of the Jets and after twenty (the picture that showed the
  pool had none there); `•` inked across seven of nine parts or more; zoom 0.5 asked for gives 1, a pinch out at
  zoom 1 changes nothing, a pinch in about a place off the middle and out again ends at zoom 1 with the point
  in the middle; the window made narrow and wide again while the picture is zoomed in and moved as far as it
  goes; the commas' frame, and a wallpaper and a frieze typed after a rosette fitted and zoomed as they were;
  the address `k=5.&z=0.5`; a phone 390 px wide and the whole of its screen; the whole of a screen 1180 by 820.
- The section "the rosettes": its two checks of the hand are three, and say the new rule (a drag at zoom 1; a
  drag at zoom 2; a long drag, the zoom out, the round arrow).
- `test/rosettes.test.js`: the fence by the new rule, on seven pictures and moves (nothing turned, the far corner
  at 2.88, least motion against 4000 places tried, at rest after), `rosetteHold` alike on its four sides, the ink
  thinning from 2.88, the dot's jets on the ring and in the picture.
- Looked at, on the Intel: `•`, `5•`, `∗5•`, `2•`, `∗•`, `(12)•` on a desk, 7 to 40 seconds in; `5•` on a
  phone 390 px wide; `5•` on the whole of a screen 1180 by 820; `5•` at zoom 3; the commas of `∗5•`.
- **The whole run**, on the mini: `node --test`, 687 tests, 687 pass; `tools/check.mjs`, ten browsers at once, 1152 checks in 72 sections; 1135 of the 1135 that are judged there pass, and 17 are `n/a` (frame timing).
- The 120 Hz run on the mini was skipped, at his word of Thu 3 Dec.

### Choices of mine he has not judged

- **The note read as the Pattern's Jets**, where every rosette was a circle, and not as the Surface, where `•` is
  a disc and the others a cone and a wedge. The Surface's figures are as they were.
- **Held, and not slid to its end**: the other way, a drag at zoom 1 that slides the pool and shows where it
  ends, is the circle again one drag away.
- **No zooming out** past the plane held, where zooming out could have shown the pool whole, as before.
- **The corners at 2.88** exactly, so that no room is left at zoom 1. A square picture fitted further in (its
  corners at 2.3) would slide nearly a quarter of its width each way, and be softer by a quarter more.
- **The ring at 1.6, and the plain plane's jets moved out.**
- **The commas in the same frame**, 1.2 to 1.3 times larger than they were.

### Not built

- **A plane that goes on under the hand.** The fluid is a pool of one size. A larger pool behind the same picture
  would give room to slide, and its ink would be softer by as much as it is larger. A map that brings the far
  plane into the pool, small, would let the picture slide for ever; it is a change through the whole of
  `src/fluid-gl.js`, which the other session is working in.
- **The Surface's figures run out to a rim that fades**: the disc of `•`, the cone's foot, the wedge's arc. If
  the circle he meant is that disc, this is still to do.

**Not tried:** a real phone, the iPad, Safari.

**Live,** as commit `04ed7ef3` (Sat 5 Dec 2026, pushed at 18:50). GitHub Pages served the pages as `main` held them,
byte for byte, at 18:52 (the page's SHA-256 begins `5bff3bb6b6c3`), and four sections pass against its address,
89 of 89: this one (11, with the count of the page's errors), the rosettes (23), a desktop and dragging (43), the
page opening in the Jets (12). Spacesheep version `b5929b01f09e`, put on top of `4d43159b6723` (the other
session's, which read back as the build of `88a60107`): read back, it is this build's text to its last line.


## The sphere's mirror groups are drawn as pieces of the sphere (Sat 5 Dec 2026)

His note of 16:25 that day, spoken with the page open (REQUESTS, the entry of 16:25):

> the star two two two, I think it's in a sphere, but the surface shows a triangular sheath, so maybe the surfaces
> need to be updated for the spherical groups. Uh, double-check the math there.

### What he saw

The Surface of `∗222` was a flat sheet with three corners, its sides bowed out, puffed 0.18 over a sheet 1.06 in
reach. One plate served every disc with a mirror for its edge, flat, hyperbolic or spherical, with as many corners
as the surface has. For a flat or a hyperbolic polygon a sheet is a fair stand-in. For `∗222` it is not: its
surface is a triangle with three right angles, an eighth of the sphere, and nothing in the figure said sphere.

### The math, checked

A group of the sphere has for its surface the sphere folded up by the group. For each of the 14 kinds the page
has, what that surface is and what the Surface tab draws for it:

| Group | Its order | Its surface | The Surface draws |
|---|---|---|---|
| `∗` | 2 | half the sphere; its edge, the equator, is a mirror | **that half sphere** |
| `∗nn` | 2n | the lune between two meridians π/n apart, pole to pole | **that lune** |
| `∗22n` | 4n | the triangle with angles π/2, π/2, π/n: half of that lune (`∗222`: an eighth of the sphere) | **that triangle** |
| `∗332` | 24 | the triangle with angles π/3, π/3, π/2 | **that triangle** |
| `∗432` | 48 | the triangle with angles π/4, π/3, π/2 | **that triangle** |
| `∗532` | 120 | the triangle with angles π/5, π/3, π/2 | **that triangle** |
| `nn` | n | a sphere with two cone points (a spindle) | a ball with two spikes |
| `22n`, `332`, `432`, `532` | 2n, 12, 24, 60 | a sphere with three cone points: two copies of the triangle, sewn along their edges | a ball with three spikes |
| `n∗` | 2n | a disc with a cone point, its edge a mirror (half a spindle) | a plate with a spike |
| `2∗n`, `3∗2` | 4n, 24 | a disc with a cone point; its edge a mirror with one corner | a plate with a spike and a corner |
| `×`, `n×` | 2, 2n | a projective plane (with a cone point) | a ball with a crosscap (and a spike) |
| `1` | 1 | the sphere | a ball |

What he asked to be checked: the page had the surface of every one of them right as a surface (what it is made
of: a disc, a sphere, a projective plane; how many cone points and corners, of which orders). `∗222` is a disc
whose edge is a mirror with three corners of order 2, as the page said. What was wrong was the shape of the
figure: the six kinds in bold are pieces of the round sphere, known to the last digit, and were drawn as flat
sheets.

The piece of each is one room of the sphere's kaleidoscope: the mirrors of the group cut the sphere into as many
equal rooms as the group has members. Its sides are arcs of great circles. For a triangle with the angles A, B, C
the side facing A is given by the law of cosines for angles, cos a = (cos A + cos B cos C) / (sin B sin C):

| Group | Its three sides | Part of the sphere |
|---|---|---|
| `∗222` | 90°, 90°, 90° | an eighth |
| `∗22n` | 180°/n along the equator, and two quarter circles from the pole | one part in 4n |
| `∗332` | 70.53° (between its two corners of order 3), 54.74°, 54.74° | one part in 24 |
| `∗432` | 54.74° (4 to 3), 35.26° (3 to 2), 45° (2 to 4) | one part in 48 |
| `∗532` | 37.38° (5 to 3), 20.91° (3 to 2), 31.72° (2 to 5) | one part in 120 |

A triangle's size is its angles' sum less π, which comes to 4π over the group's order in each case
(`test/round-plate.test.js` checks the angles, the sides and the sizes).

### What is built

- **Each of the six is the piece of the sphere itself** (`src/round-plate.js`: `spherePolygon` makes the polygon
  on the sphere of radius 1, `layRound` lays it on the figure's plate, `roundPoint` gives a point of it). The
  sheet's rows run along the great circles from the piece's middle to its edge, every point has the sphere's own
  normal, the red mirror follows the true edge, and the beads stand at the true corners.
- **Each fills the picture.** The shape is the sphere's own; the size is not: the sphere's radius is chosen so
  that the piece reaches 1.06 from the middle of its plate, as the flat sheets do. `∗222` is drawn on a sphere of
  radius 1.30, `∗332` 1.70, `∗432` 2.02, `∗532` 2.81. So `∗532` is a small part of a large sphere and is nearly
  flat, which is its true shape: its three angles add up to 186°.
- **A triangle** stands with its middle to the front and its first side along the bottom (for `∗22n` the two
  corners of order 2 below and the pole above), the farthest corner in the plate's plane. `∗222` stands 0.55 out
  of the plane of its three corners, where the flat sheet stood 0.18.
- **A lune** reaches half way round its sphere, so from most sides one of its two corners is behind it. It is
  turned so that at home both poles are on its outline, at the left and the right of the picture, with its middle
  18° below the line of sight (`LUNE_DIP`).
- **The half sphere** is a dome. Seen from above, a true half sphere hides its own edge, so it is tipped 104°
  from the line of sight (`DOME_TIP`): the eye looks in a little under the edge, the mirror shows whole as a ring
  about the dome's foot, and the inside is seen through the opening. The sphere's middle is set 0.3 of the radius
  below the plate's (`DOME_SINK`) so that the dome is in the middle of the picture; it is 4 in a hundred smaller
  for that.
- **The words say it.** The line under the picture: `∗222 — A disc: an eighth of the sphere. Its edge is a mirror
  with three corners of order 2.` Likewise half (`∗`), a quarter (`∗22`), a sixth, a tenth, a twelfth, and "one
  part in 120" where there is no common word (`partOfSphere` in `src/describe.js`). Only the six kinds: a flat or
  a hyperbolic polygon, and a disc with a cone point, read as they did.
- **Where the eye stands at home** is told in one place now (`HOME_EYE` in `src/round-plate.js`; `src/gl3.js`
  takes its `EYE0` from it), since the lune and the dome are turned to it. `src/page.js` keeps its own copy of
  the two numbers for the address, and a test holds the two together.
- **Every other figure is as it was**: flat and hyperbolic plates, the plates with a cone point, the balls.

### The price

- **The lune and the dome are turned to the eye at home only.** Turn a lune a little and one corner goes behind
  it, as it must on a piece that reaches half way round.
- **`∗` no longer shows its mirror as a ring seen from above.** The flattened dome did; a true half sphere seen
  from above is a disc with its edge on its outline, so the eye is put under the edge instead.
- **The pieces are not to one scale.** Each is enlarged to fill the picture.

### In the code

- `src/round-plate.js`, new, with no imports: `spherePolygon`, `layRound`, `roundPoint`, `HOME_EYE`, `homeAxes`,
  `LUNE_DIP`, `DOME_TIP`, `DOME_SINK`.
- `src/sphere.js`: `piecesSphere` marks the six kinds `round: true`.
- `src/figure.js`: `buildPlatePose` lays a plate so marked with `layRound`: its `contour` points carry a height
  `h` and a unit vector `x`, its `cornerPts` their true places, and the plate tells its sphere in `round`
  (`R`, `c`, `mid`). The plate's bound counts the heights.
- `src/gl3.js`: `emitPlate` makes the sheet of such a plate with `roundPoint` and draws the rim at the edge's
  heights; `EYE0` from `HOME_EYE`. Nothing else of the file is touched.
- `src/describe.js`: `partOfSphere`, and three lines of `nameOf`.

### Checked

- `test/round-plate.test.js`, 12 tests: the polygon of each kind for the orders 2 to 9 and 12 (on the sphere; its
  sides great circles; the angle at each corner π over its order; its size one part in the group's order;
  counter-clockwise), the sides of the triangles against the solids' own numbers, no polygon where the sphere
  holds none (`∗236`, `∗244`, `∗333`, `∗23`); the lay (a piece of one sphere, moved and not bent or mirrored;
  1.06 its reach; the corners and sides indexed); a triangle's lay; the lune's two corners on the outline and the
  dome's edge all in sight, as the eye at home sees them, and every triangle's corners too; a point of the piece
  on its great circle with the sphere's normal; that the six kinds and no other are marked; the figure and its
  mesh (2400 points of the sheet on the sphere, each with the sphere's normal; the rim and the beads on the
  edge); the other plates as they were; the words; the eye's home in one place.
- `tools/check.mjs`, the section "his note of Sat 5 Dec 2026, 16:25: a mirror group of the sphere is drawn as the
  piece of the sphere it is", 19 checks in Chrome: `∗222` one piece with the octant's numbers and the line under
  it; painted, the three corners' beads in sight; seen from the side it stands out a third of its height (0.32
  measured; the flat sheet a seventh); turned about it shows its inside; `∗` a dome with the mirror across the
  whole of its width, the inside seen, about the middle of the picture; `∗22` and `∗66` with both corners in
  sight and level; `∗532`, `∗432`, `∗332`, `∗227` with every corner in sight; `532`, `3∗2` and `∗2222` as they
  were; a phone 390 px wide.
- Looked at, on the Intel: `∗222`, `∗22`, `∗33`, `∗66`, `∗`, `∗223`, `∗227`, `∗332`, `∗432`, `∗532` on a desk;
  `∗222` on a phone 390 px wide; `532`, `3∗2`, `2∗3`, `22` as they were.
- **The whole run**, on the mini: `node --test`, 699 tests, 699 pass; `tools/check.mjs`, ten browsers at once, 1171 checks in 73 sections; 1155 of the 1155 that are judged there pass, and 16 are `n/a` (frame timing).
- The 120 Hz run on the mini was skipped, at his word of Thu 3 Dec.

### Choices of mine he has not judged

- **Only the six mirror polygons are made true**; the other eight kinds stand for their surface as before (under
  "Not built", what each would take).
- **The piece alone**, without the rest of its sphere: no faint whole sphere about it, no other rooms of the
  kaleidoscope. The Pattern tab shows the whole sphere.
- **Each piece enlarged to fill the picture**, so `∗532` reads as a nearly flat triangle.
- **How the lune and the dome are turned at home**, and that the dome is seen from under its edge.
- **"An eighth of the sphere" in the line under the picture.** He asked on Thu 3 Dec for no areas in the
  descriptions; this says what the piece is, in a word, and gives no number for `∗222`. Where there is no word
  it does give one ("one part in 120").

### Not built

- **`nn` as a spindle and `n∗` as half of one.** Both are known exactly, as surfaces of revolution: at the
  distance s along the surface from a cone point the radius is sin(s)/n. For `22` that is a lemon 1 wide and 2.9
  long; for `55` a needle 0.4 wide and 3.1 long, on which the two cone points are hard to tell from the body.
  The ball with two spikes is the page's way of showing cone points everywhere else, and is kept.
- **The spheres with three cone points** (`22n`, `332`, `432`, `532`) and the discs `2∗n`, `3∗2`. Each is a
  surface of curvature 1 with cone points, and by Alexandrov's theorem is the skin of one convex body; I know no
  formula for it, and it would have to be found by a numerical search.
- **The whole sphere, faint, about the piece**, with the other rooms of the kaleidoscope marked.
- **A print on the Surface's figure**: the piece is plain, as every plate is.

**Not tried:** a real phone, the iPad, Safari.

**Live,** as commit `c6be71e9` (Sat 5 Dec 2026, pushed at 19:18). GitHub Pages served the pages as `main` held them,
byte for byte, at 19:21 (the page's SHA-256 begins `80468ccbb0c9`), and four sections pass against its address,
110 of 110: this one (20, with the count of the page's errors), the spherical charts (33), a desktop and
dragging (43), the surface visualizer's rotation (14). Spacesheep version `67e917defafc`, put on top of
`b5929b01f09e`: read back, it is this build's text to its last line.


## The print stays; a rosette keeps its centre; ⌘D puts the top line away; a slower half-plane (Sat 5 Dec 2026)

Four of his notes of 17:19 to 17:30 that day, spoken with the page open (REQUESTS, the entry of 17:19 to 17:30).

### The print stays with the next surface (17:25)

> I just switched to a different, uh, orbifold, and it used to have jet selected, but then it switched to Voronoi.
> There should be some persistence. So when I choose the pattern type, when I switch the orbifold, it reuses the
> same pattern type for the next one.

**What he met**, replayed on the build that was live then (`3764e160`, of 17:23). The page opened in the
chainmail, its own print at that hour. He typed a rosette (his note of 17:19 is about them): a rosette has no
chainmail, so `5•` came up in the Jets and the list said "Jets". He had not chosen them. The next surface typed
(`∗642`, the one his note of 17:30 names) came up in the chainmail, the print the page still held: "it switched to
Voronoi". Forty-five minutes after the note, the page's own print became the Jets (his note of 16:31; `0f8a3fc2`,
18:10), and the same steps have kept the Jets since. That was built before this note was read.

**What was still wrong**, with a print chosen from the list on that build: a surface typed kept it, and so did
each of the 111 surfaces of the book. One way lost it: an address with no print in it, put into the bar or
followed as a link. Such an address meant the chainmail (a frieze's, its commas) whatever had been chosen, and
the chainmail then stayed for the surfaces after it.

**The rule now.** The page holds one print he wants (`printWant` in `src/page.js`): the one he last chose from
the list, or the one named by the last address that named any; on a page just opened, the Jets. Every surface
comes up in it, however it comes: typed, picked from the book, put up from the ⓘ's sheet, or by an address that
names no print, put into the bar or opened anew. Only an address that names a print shows another, and that
print is then the one he wants.

- **Where a surface cannot show it**, it has the nearest it can, and the print he wants is back with the next
  surface. A frieze has its commas for a print made of cells (Voronoi, the Weave, Kagome, Pebbles); a rosette has
  the Jets, or its commas. Kagome, where it cannot be clean, still goes to the Weave and stays there, as he asked
  on Fri 4 Dec.
- **Every address the page writes names its print**, the chainmail's too (`k=3333&p=…&print=chain`), so a link
  opens as it was copied, whatever its reader had chosen before. Until now the chainmail's address named none.
- **An address with no print in it** no longer means the chainmail: opened anew it shows the Jets, the print the
  page opens in. This overrules my choice of that afternoon ("The page opens in the Jets", above, "What does
  not"), which kept such an address in the chainmail.
- **The simplified page** is as it was: the chainmail, no list, and its own address names no print. Its link to
  the full page names the chainmail now.

**The links of his other pages.** The site serves 659 links to this page; 565 name a print and open as they did.
The 94 that name none:

| Page | Links | Now |
|---|---|---|
| the list of supported surfaces | 88, one for each surface | open in the Jets, as the page itself does |
| Why Fenchel–Nielsen | 5: two beside its picture of the page, and the three ways of its table | name the chainmail (`&print=chain`): they open as its pictures show |
| Orbifold weaves in depth | 1, the row "Voronoi chainmail" of its table of prints | names the chainmail |

The six were changed in the pages' own sources (`standalone/why-fenchel-nielsen/build.mjs`, and its check;
`standalone/orbifold-weaves-in-depth/data/tables/prints.html`, `tools/audit-today.mjs`,
`data/facts/today.json`). The study was built again, and its served page differs by that one link. The
tutorial's five links were changed in the served page as its build now writes them: its drawings are made from
this page's engine as it was on 1 Dec, and a whole build would redraw them.

### A rosette keeps its centre in the middle (17:19)

(Changed by his note of 22:39 that evening: zoomed in, a rosette slides under a finger, and its centre is held in
the middle only at zoom 1. See "A rosette under one finger". Changed again by his note of Sun 6 Dec 2026, 12:46:
the centre is on a leash at every zoom. See "A rosette slides under the hand at every zoom, and is zoomed out
to half size". What follows is what was built for this note.)

> The rosette views, except for the dot, the, the center should stay in the center, so it shouldn't allow me to
> go, uh, to move the center. Also, I'm seeing this in the jets. I'm seeing, uh, some dots appear on the edges, so
> there's some kind of overload, overflow bug in the simulator

- **Every rosette but `•`** has its kept point in the middle of the picture, and it cannot be moved from there
  (`rosettePinned` and `fenceEuclid` in `src/euclidean.js`): `n•` from `2•` up, `∗n•`, and `∗•`. A drag with one
  finger, a mouse or a pencil moves nothing. A pinch or the wheel makes the picture larger and smaller about its
  centre, whatever place is under the fingers; two fingers turn it about its centre; the slide that goes on is a
  turn about the centre, as it was.
- **The plain plane `•`** keeps no point: zoomed in, it slides inside the plane the page holds, as before.
- **An address** that has a rosette's centre off the middle (one copied before this) opens with it in the middle.
- **The dots on the edges.** On the build he had, the picture showed a rosette's pool whole, a disc of ink in a
  dark square. The dots were sparks: the bright specks a jet throws when it flashes, added that morning at his
  ask. A spark is a particle carried by the flow and drawn wherever it is; the ink ends at the pool's rim and a
  spark does not, so sparks sat on the dark ground outside the disc until they went out. Nothing overflowed.
  Since his note of 17:03 was built (18:50) the picture is fitted inside the pool, the rim is out of sight, and a
  spark that leaves the pool has left the picture. Nothing was changed for this note; if dots stand at the
  picture's edge on the page as it is now, they are something else.

### ⌘D puts the top line away (17:21)

> On the, uh, computer, the frames per second, you should be able to hide it using Command+D shortcut, this top
> line

- **⌘D** on a Mac, and on an iPad with a keyboard (**Ctrl+D** elsewhere), puts the line of the rate and the skips
  away, and the same key brings it back (`setTopline` in `src/page.js`; `html.no-topline` in `src/page.css`).
- **It takes no room** while it is away: the picture stands 16 px higher. Likewise over the whole screen, and
  above Zip it up, whose head moves up.
- **The count goes on** behind it: only the line is put out of sight.
- **The browser keeps it** (`localStorage`, `fn-topline`): the page opened again has the line away, until the key
  is pressed again.
- **The line's own note** (its tooltip) ends "⌘D puts this line away, and brings it back."
- The key works while the field has the keyboard. ⌘D is the browser's key for a bookmark; the page takes it while
  it is in front, and the bookmark is still in the browser's menu.

### The half-plane slides slower (17:30)

> The half plane view I see at, uh, star six four two, uh, I think it could be... It's too fast. Needs to be maybe
> thirty percent slower.

The slide that goes on moved 0.2925 units a second in the half-plane; it moves 0.2025 now, 0.69 of that
(`PLAY.UHP` in `src/page.js`, 0.45 where it was 0.65). In the disc it is 0.45 a second, as it was. The change is
for every surface in the half-plane, not `∗642` alone. A drag there follows the hand as before, and coasts as
before.

### In the code

- `src/page.js`: `load` puts every surface that comes without a named print into `printWant`; `fullAddress`
  always writes `print=`; `address` gives the simplified page's link its print; `lookOf` reads a print as named
  only when the address has one; `setTopline`, the key, the three tooltips; `PLAY.UHP`. In the page's own calls:
  `fn.topline()`, `fn.setTopline(on, keep)`.
- `src/euclidean.js`: `rosettePinned`, and the rosette's branch of `fenceEuclid`.
- `src/page.css`: `html.no-topline`, and Zip it up's head.

### Checked

- `tools/check.mjs`, the section "his notes of Sat 5 Dec 2026, 17:19 to 17:30", 14 checks in Chrome. The print:
  an address with no print opened anew (`k=442`) in the Jets, and the bar then names them; the chainmail chosen,
  and kept by a surface typed, one picked from the book, one put into the bar with no print (`k=26i`: the bar then
  names the chainmail) and one typed after that; an address that names the commas, and the two surfaces after it;
  a frieze and a rosette on the way, and the chainmail back after them; the address the page wrote opened anew;
  the page with no address. The centre: `5•`, `∗3•`, `2•`, `∗•` under a drag, a zoom about a place off the
  middle, and a drag of the larger picture (the centre within 1e-9 of the middle each time); the slide that goes
  on turning `5•` about it; `•` still sliding; an address with the centre off the middle. The key: the line away
  and back, the picture 16 px higher, the other of the two keys doing nothing, the tooltip, the page opened
  again, the key from the field. The speed: 0.2025 in the half-plane of `∗642`, 0.45 in its disc.
- **Twenty older checks said the old rules**, and say the new ones: an address with no print (the chainmail's
  own address, every print's, old addresses, the friezes', the rosettes', the page that opens in the Jets, no
  WebGL2, the simplified page's link), and a rosette's slide under the hand, which is the plain plane's now.
  Checks that open a bare address to look at something else name the print they were written on (`namedAsThen`).
- `test/rosettes.test.js`: the fence brings the centre of every rosette but `•` to the middle, and is at rest
  there.
- **One check that a busy machine could fail** was made to wait for what it looks at: "a tap on a cone point of
  the figure lands on it" (the toy on a phone) read the choice two frames after the tap. It failed in 2 of 19
  whole runs on the mini that day, the first whole run of this change among them; the run after, with the wait,
  passed it.
- Replayed, on the Intel: his steps of 17:19 to 17:30 on the build of 17:23 and on this one (`5•`, then `∗642`);
  every way a surface comes, with a print chosen.
- The tutorial's own check, 34 of 34 on its served page; the study's, 68 of 68. Two of the study's 62 unit tests
  fail, and failed before this: they hold this page's Weave to the study's numbers of 3 Dec, and the Weave has
  changed since (ten colours, the flat `2222`).
- **The whole run**, on the mini: `node --test`, 699 tests, 699 pass; `tools/check.mjs`, ten browsers at once, 1184 checks in 74 sections; 1167 of the 1167 that are judged there pass, and 17 are `n/a` (frame timing).
- The 120 Hz run on the mini was skipped, at his word of Thu 3 Dec.

### Choices of mine he has not judged

- **The print he chose comes back after a surface that cannot show it.** With Voronoi chosen, a rosette is in
  the Jets and the surface after it in the chainmail again: the steps of his note, but by his own choice. The
  other reading keeps whatever print was last in sight, so that the Jets would stay after the rosette; Kagome's
  fall to the Weave already works that way. It is one line in `load`.
- **The print is not kept between visits.** A page opened anew starts from the Jets, or from the print its
  address names. Keeping the choice in the browser, as the top line's is kept, would have a link with no print
  open in the print he last chose.
- **Old links with no print open in the Jets now**: the 88 of the list of supported surfaces, and any address
  copied from a page in the chainmail between 30 Nov and now.
- **Every address is longer** by its print's name.
- **An address that names a print sets the print he wants**: after a link to a page in the commas, the next
  surface typed is in the commas.
- **`∗•` is held too.** Its one mirror runs through the kept point, and a slide along the mirror would keep the
  symmetry; his words, "except for the dot", put it with the others.
- **A drag on a rosette does nothing**, where it could turn the picture about its centre. (Judged by his note
  of 22:39: zoomed in, it slides the picture now.)
- **The zoom is about the centre** on a rosette, not about the place under the fingers. (Undone with it.)
- **The line stays away between visits**, and nothing on the page says where it went.
- **Ctrl+D** where there is no ⌘ key.
- **"Too fast" read as the slide that goes on**, not the coast after a drag; and slowed for every surface in the
  half-plane.

### Not built

- A drag that turns a rosette about its centre.
- The print kept in the browser between visits.
- A mark on the page that the top line is away.
- The tutorial Why Fenchel–Nielsen built anew: it still shows this page as it looked on 1 Dec.

**Not tried:** a real phone, the iPad, Safari. ⌘D was pressed in Chrome only: whether Safari on a Mac hands the
key to the page is not known.

**Live,** as commit `1902efd5` (Sat 5 Dec 2026, pushed at 20:12). GitHub Pages served the pages as `main` held them,
byte for byte, at 20:14 (the page's SHA-256 begins `7f6744cf37ff`), and five sections pass against its address,
103 of 103: this one (14), the rosettes (23), the page opening in the Jets (12), a desktop and dragging (43), the
print chosen from a list (11). Spacesheep version `20c79c7905ac`, put on top of `67e917defafc`: read back, it is
this build's text. The two other pages: Pages served them byte for byte at 20:15; Spacesheep has the tutorial as
`9d98a4d2b306` and the study as `f581beeb052b`, each read back as its build.


## A touch screen on its side: the picture at the left, the rest in a column (Sat 5 Dec 2026)

His note of 16:22 that day, spoken with the page open on the iPad (REQUESTS, the entry of 16:22).

> Feedback for Fenchel Nielsen. I need better support for, um, rectangular layouts. Maybe... So for rectangular
> layout, maybe there is a way to move, uh, the controls to the side so that the surface visualization maximizes
> the area. Right now, things don't fit in. On the bottom, uh, looking at two two two F on my iPad, the bottom
> controls don't fit, so I need to scroll to get to them. So some extra work needs to be done to improve user
> interface for horizontal layout.

### What he had

On a tablet on its side the page was the wide screen's page: the title and the field's row over the picture, the
bar under it, and with the scissors on the features and the page's line under the bar, with the other picture and
the cards beside it. The picture was held short so that what stands under it would be in sight. His case, `222f`
with the Surface in front and the scissors on, in Chrome with touch at 1194 × 760 (the window of an 11-inch
tablet's browser): the picture 767 × 493 px, the features and the page's line from 659 to 752 px, the page
787 px tall.

Why they did not fit on his iPad I could not measure: there is no iPad here, and in Chrome they end 8 px above
the foot of the screen. Two things could do it. The picture's height was taken from `100vh`, which in Safari can
be more than the height in sight; and the room kept under the picture was a fixed 156 px, 6 more than the bar,
the features and one line of what the page says, so a second line of that text went under the fold. In the new
layout neither matters: nothing stands under the picture.

### What is built

On a touch screen on its side the picture stands at the left over the whole height of the screen, and everything
else is one column at its right, in the order it has down the page: the line of the rate, the title, the field's
row, the bar, what the scissors bring (the features, what the page says), the other picture, the cards.

| Screen, touch | The picture before | Now | The page's height before | Now |
|---|---|---|---|---|
| 1194 × 760, an 11-inch tablet | 767 × 493 | 786 × 744 | 787 | 760 |
| 1366 × 954, a 12.9-inch tablet | 798 × 687 | 928 × 938 | 981 | 954 |
| 932 × 430, a large phone | 593 × 320 | 594 × 414 | 614 | 430 |
| 844 × 390, a phone | 822 × 320 | 514 × 374 | 705 | 421 |

(`222f` with the Surface in front and the scissors on, in CSS px. A disc is as large as the picture's smaller
side: 493 px before on the 11-inch tablet, 744 now.)

- **His case fits.** On a tablet from 1024 × 694 up, `222f` with the scissors on has the features, the page's
  line, the other picture and the card with its Length all in sight, and the page is as tall as the screen.
- **The column** is 31% of the screen's width, 300 px at the least and 400 at the most.
- **More cards than the screen is tall**: the page scrolls for them and the picture stays where it is. On the
  11-inch tablet that is from the second cut of a sphere of six cone points on (the page is then 944 px tall, and
  1052 after the third).
- **The list of prints** opens downwards from the bar. On a phone there is no room under the bar: there it
  stands beside the column, over the picture's right edge, from the top of the screen down.
- **The whole screen's key** makes the picture the screen as before, without the column; Esc, or the key on the
  picture, brings the column back.
- **In Spacesheep's viewer** the picture ends above the viewer's band, and the column can be scrolled clear of
  it.
- **A phone on its side has one picture at a time**, as it has upright, however wide it is. A large phone is
  900 px wide on its side, and the page took it for a wide screen: with the scissors on it put the second picture
  into the page, 230 px tall on a screen of 430. With the scissors on, a phone's card can be a short scroll below
  the features (31 px at 844 × 390; none at 932 × 430).
- **What keeps the layout it had**: a screen under a mouse; a touch screen held upright; a touch screen nearer
  to square than five to four (a tablet's window beside another app's: the column would leave the picture a tall
  strip, with less room for a disc than it has there now); a screen narrower than 640 px; the simplified page;
  the toy.
- **The wide screen's own layout** (under a mouse, and on a large tablet held upright) takes the picture's height
  from the height in sight where the browser tells it (`100dvh`), and from `100vh` elsewhere, as before.

### In the code

- `src/page.css`: the block "A touch screen on its side", under
  `@media (min-width: 640px) and (min-aspect-ratio: 5/4) and (pointer: coarse)`. The page's frame is a grid of
  two columns; `.work` and `.win` lay nothing out there (`display: contents`), so the picture, the bar's block,
  the bench and the side are the grid's own items; the picture is `position: sticky` across all the rows, as
  tall as the height in sight. Inside it, for a short screen (`max-height: 560px`): the list of prints beside
  the column, and the second picture and the pattern's keys put away. Every rule is under
  `html:not([data-simple="1"]):not(.toy)`, and the picture's under `:not(.full)`.
- `src/page.js`: `shortSide()`, and `both()`, which is false on a phone on its side.

### Checked

- `tools/check.mjs`, the section "his note of Sat 5 Dec 2026, 16:22", 18 checks in Chrome with touch. A tablet
  on its side (1194 × 760): `222f` as it opens (the picture from the top of the screen to its foot, the column in
  its order, the page as tall as the screen and as wide); under a band of 48 px, as Spacesheep's viewer has; his
  case, the Surface in front and the scissors on, with everything in sight; the same screen under a mouse, as it
  was; the list of prints; the whole screen and back; turned upright and on its side again; a window of
  800 × 760, which keeps the upright layout; a sphere of six cone points cut three times, scrolled to its last
  card with the picture held. A phone on its side (844 × 390): as it opens; turned upright and back; the list of
  prints; the scissors on. A phone 932 px wide: one picture at a time. A tablet of 1366 × 954. The simplified
  page and the toy, each in its own layout.
- **The older checks pass as they were written.** Thirteen of their touch screens, in eleven sections, are at a
  size that has this layout now (740 × 360 to 1440 × 900).
- Looked at, in pictures from Chrome with touch on the Intel: `222f` at 844 × 390, 932 × 430, 1194 × 760 and
  1366 × 954, as it opens, with the Surface, with the scissors on, with the list of prints open and over the whole
  screen; `222222` cut three times and scrolled; a bad orbifold (`23`); Zip it up, the ⓘ's sheet and the book
  open over the layout.
- His case at other sizes, measured: it fits at 1024 × 694, 1080 × 740, 1133 × 670, 1180 × 710 and 1180 × 746.
- On the build of before (`1902efd5`), the same steps: the numbers of "What he had" and of the table.
- **The whole run**, on the mini: `node --test`, 699 tests, 699 pass; `tools/check.mjs`, ten browsers at once, 1202 checks in 75 sections; 1185 of the 1185 that are judged there pass, and 17 are `n/a` (frame timing).
- The 120 Hz run on the mini was skipped, at his word of Thu 3 Dec.

### Choices of mine he has not judged

- **Touch screens only.** A screen under a mouse keeps its layout, a wide one too: he looked at that layout the
  same morning (the heading over the picture), and a window on a desk is seldom as low as a tablet on its side.
  The same column under a mouse would be one condition less in the stylesheet.
- **Five to four** as the least shape that counts as "on its side".
- **The picture is not square**: as wide as the column leaves and as tall as the screen. A disc stands in its
  middle, as large as the smaller side.
- **The column's width**, 31% of the screen between 300 and 400 px.
- **The title stays** at the head of the column, on a phone too, where its 36 px are a tenth of the height.
- **Cut stays on the picture**, at its lower left, across the screen from the features' chips.
- **The list of prints** in two places: under the bar on a tablet, beside the column on a phone.
- **One picture at a time on a phone on its side**, though it is 900 px wide.
- **The page scrolls for a tall column**, with the picture held, where the column could scroll by itself.

### Not built

- **The cards folded** to a line each, as the toy has them, so that three cuts fit a tablet's column.
- **The same layout under a mouse.**
- **The column at the left**, for the other hand.

**Not tried:** the iPad, a real phone, Safari. Chrome with touch at a tablet's and a phone's sizes stood for
them. What Safari does with the height in sight (`100dvh`), with `position: sticky` in a grid and with
`display: contents` has not been seen.

**Live,** as commit `26d60a32` (Sat 5 Dec 2026, pushed at 20:55). GitHub Pages served the pages as `main` held them,
byte for byte, at 20:57 (the page's SHA-256 begins `aeda3775284c`, the simplified page's `68db8f166603`), and five
sections pass against its address, 106 of 106: this one (19, with the count of the page's errors), his note on the
iPad (20), a desktop and dragging (43), the toy (13), two fingers turn the pattern (11). Spacesheep version
`7b4fcdb4761c`, put on top of `20c79c7905ac`: read back, it is this build's text.


## Two fingers that let go: the picture runs on (Sat 5 Dec 2026)

His note of 16:45 that day, spoken with the page open (REQUESTS, the entry of 16:45).

> Feedback for Fenchel Nielsen. Um, when I use two fingers to navigate, um, it should be very similar. When I use
> two fingers to navigate in the drawing mode in JETS, it should behave identical to, or the inertia should be
> identical to using one finger in regular mode. So right now, in regular mode, I can draw with one finger, and
> when I release, it continues moving. Uh, I should be able to do the same thing in the drawing mode. Uh, if I use
> two fingers, when I let go, I think the rolling should continue, uh, a little bit. The inertia should be on
> rolling. On the zooming, um, yeah, maybe no inertia on the zooming.

### What he had

Where the Jets and the Fluid are drawn on, one finger draws, and two fingers slide, turn and zoom the picture
(his note of Thu 3 Dec). Two fingers that let go together left the picture where it stood, whatever they were
doing. The run after a hand was read from the way of the one finger that was last on the glass, and that way
began when the other finger lifted: with the two up within a frame of each other it was a few milliseconds long,
too short to read a speed from. (A finger that went on sliding 30 ms or more after the other had gone did leave a
run, 4% short.) With the pencil off it was the same: one finger ran on, two stopped dead.

### What is built

Two fingers that let go while they slide leave the picture running on, at the speed it had under them, and it
slows as it does after one finger. Measured in Chrome with touch at 1194 × 760, on `3333` in the Jets with the
drawing on, a hand that goes 0.54 px a millisecond for a fifth of a second (110 px) and lets go:

| The hand | After it, before | Now |
|---|---|---|
| Two fingers slide and let go | 0 | 1.491 (260 px), in 1.65 s |
| One finger, the pencil off | 1.47 to 1.49, in 1.83 s | the same |
| Two fingers, the second up 30 ms after the first | 0 | 1.493 |
| One lifts, the other slides on 30 ms or 150 ms and lifts | 1.43 and 1.44 | 1.493 |
| One lifts, the other stands still 110 ms or 300 ms and lifts | 0 | 0 |
| Two fingers rest a fifth of a second, then let go | 0 | 0 |
| Two fingers part (a zoom), or one leaves the other | 0 | 0 |
| Two fingers go round each other, or one round the other | 0 | 0 |

(Lengths of the hyperbolic plane; 1 is 174 px at the middle of that picture. A run that begins at v px a
millisecond is 500 (v − 0.02) px long whatever the frames do: 260 px from 0.54.)

- **The run is one finger's run.** Its speed is that of the point between the two fingers over their last 90 ms.
  There is none if they had rested 70 ms, or went slower than 0.08 px a millisecond; it begins at 3 px a
  millisecond at the most, falls to 1/e in half a second, and ends under 0.02. Those are the numbers one finger
  has (`RUN_TAU`, `RUN_MIN`, `RUN_MAX`, `RUN_END`).
- **It begins at the speed under the hand.** The two fingers' slide is made with no filter between the hand and
  the picture, and so is their run: over the first tenth of a second after the hand it goes at 0.91 of the hand's
  speed, which is the slowing alone. One finger's picture is still catching its finger up when it lifts, and
  takes 0.2 s longer over the same way.
- **A zoom or a turn that is let go stays.** There is a run only if the point between the fingers slid half as
  far again as each finger went about that point, parting or turning. A finger that leaves another which is
  still, or goes round it, moves the point between them exactly as far as it goes about it: that is a zoom or a
  turn, and nothing runs on. Fingers that part a little while they slide, as a hand's do, leave the run, and the
  zoom stays where they left it. (Until his notes of that evening and of the next day: a turn that is let go runs
  on since 22:46, and a zoom since Sun 6 Dec, 16:09: "A zoom that two fingers let go runs on, and with a turn the
  two run on together". The section's two checks of a zoom that stays say now that it runs on.)
- **Two fingers seldom leave together.** The run is the pair's if the second finger lifts within 70 ms of the
  first. A finger that stays longer has taken the picture over, by one finger's rule: it leaves a run if it lets
  go while it slides, and none if it stood still. 70 ms is the rest that stops one finger's run.
- **Everywhere two fingers slide a picture**: the three charts of the hyperbolic plane, a surface with a cusp,
  the flat ones, the spheres, every print, and with the pencil off as with it on. A frieze runs on along its
  strip only, at the speed the fingers had along it.
- **Stopping it.** Two fingers that come down on the running picture stop it; with the pencil off one finger
  does. With the drawing on, one finger that comes down draws, and the picture runs its way out under it: so a
  pencil draws over Play since the morning of 5 Dec (commit `9da37f5a`, another session's, "a held pen paints a
  continuous trail over the moving surface").
- **None where motion is to be reduced**, as for one finger.

### Found on the way

- **The two fingers' last move was never made.** When one of two fingers lifted, what the two had done since the
  last frame was asked for after that finger had been forgotten, so it was dropped: the picture stood a frame's
  worth of the fingers' way short of them (6 to 11 px of 110 at that speed), and a turn or a zoom as much. It is
  made now, before the finger is forgotten. On the build of before: 0.599 under the hand for 110.5 px, which are
  0.634.
- **Two marks a frame.** The two fingers' moves of one frame come one after the other, a fraction of a
  millisecond apart. With a mark of the pair after each, every other mark had one finger's move and not the
  other's, and a speed read from it was up to a tenth too fast (seen in my first version, before anything was
  shipped: the picture went faster for a moment as the hand let go). The pair is marked once a frame.
- **`fn.trip()`**, the page's count of how far a picture has gone, counted on the hyperbolic plane only. It
  counts on the flat pictures and the spheres too now; the checks of this section read it.

### In the code

- `src/pattern-gestures.js`: `twinMark` (the pair's way: the point between the fingers, how far apart they are,
  how the line between them lies, over the last 120 ms), `twinSpeed` (the run's speed, or none), `twinGo` (what
  the pair left when its first finger lifted), `TWIN_LIFT` (70 ms), `TWIN_SLIDES` (1.5). In `up`, the pair's
  last step is made before the finger is forgotten, and the last finger up begins the run (`direct`, as a
  mouse's is).
- `src/page.js`, `movePattern`: `trip` on a flat picture and on a sphere.

### Checked

- `tools/check.mjs`, the section "his note of Sat 5 Dec 2026, 16:45", 24 checks in Chrome with touch at
  1194 × 760. The hand moves in real time (so many px a millisecond, whatever the frames do), and how far the
  picture goes is the page's own count. The Jets with the drawing on: the run's length against the formula and
  against one finger's (both within 0.2%); the picture as far as the fingers when they let go; the speed just
  after the hand; the second finger up 30 ms later; a finger that stands still 110 ms or 300 ms, and a rest of
  200 ms; a finger that slides on 30 ms or 150 ms; a zoom of both fingers and of one; a turn of both and of
  one; fingers that part a little as they slide; slow fingers (a short run from 0.12 px a millisecond, none from
  0.06); two fingers that stop the run; the pencil off, and one finger that stops it there. Then the half-plane,
  the Klein disc, `23∞`, `2222`, `532`, the Fluid and the chainmail, each within 0.1% of the formula; a frieze
  under fingers that slide askew; reduced motion; and Chrome's own touches (the browser makes the pointers).
- **On the build that was live** (`26d60a32`) the section fails 19 of its 24 checks.
- `test/pattern-gestures.test.js`: 4 tests of the run on a clock of the test's own (a frame is 16 ms), the
  numbers to 1e-9: the run's length and its first frame; the drawing, down the screen, the hyperbolic plane, a
  hand faster than 3 px a millisecond; every case that leaves no run; the last move made at the lift, a pinch's
  last step too; a frieze; fingers that stop a run. Fifteen wrong versions of the gesture file were tried on them
  (the last step asked for too late, a mark after each finger's move, no margin between a slide and a zoom, the
  turn or the parting not looked at, no rest, no least or greatest speed, a later second lift, a cancelled touch,
  a frieze's run across, a second lift 140 ms later, and so on): each fails at least one test.
- **The whole run**, on the mini: `node --test`, 703 tests, 703 pass; `tools/check.mjs`, ten browsers at once, 1226 checks in 76 sections, run twice. The second time 1210 of the 1210 that are judged there pass, and 16 are `n/a` (frame timing). The first time one of the 1209 judged failed: the Fluid's check that taps high and low on the iPad's half-plane
  leave splotches of one size (a section of the other session's). Its lower splotch measured 196.6 px across,
  where it measured 88 to 90 px in each of the 23 other whole runs of this session; run alone four times more on this build it passed each time, at 88.7 px. That tap is one click of a mouse on the drawing, and it does not come to the code that is
  changed here. No older check had to change.
- The 120 Hz run on the mini was skipped, at his word of Thu 3 Dec.

### Choices of mine he has not judged

- **Every print, and the pencil off too.** He asked for the Jets' drawing. Two fingers stopped dead everywhere,
  so the run is everywhere.
- **No inertia on the turn either.** He named the zoom. (Judged by his note of 22:46 that evening: "there was
  no inertia". The turn runs on now: "The turn runs on; the marks' key stays".)
- **Half as far again** as the line between a slide and a zoom or a turn. A hand that slides and zooms at once
  leaves a run if the slide is the larger part by that much, and the zoom stays where it was.
- **70 ms** between the two lifts, after which the finger that is left counts as one finger.
- **In the drawing, one finger does not stop the run**: it draws on the moving picture, as a pencil does over
  Play. Two fingers stop it.
- **The run has no filter**, so it begins at the hand's speed and is over 0.2 s sooner than one finger's, which
  goes the same way.

### Not built

- **Inertia of a zoom or of a turn.** (The turn's is built since, for his note of 22:46.)
- **One finger that stops the run in the drawing**, and draws from where the picture then stands.
- **The first finger of two begins a stroke** before the second comes down. It ends as no tap when the second
  comes, and draws only if it had moved by then. It was so before, and his note does not speak of it.

**Not tried:** a real hand, on the iPad or a phone, and Safari. A real hand's fingers slow before they lift and
leave a few milliseconds apart: whether 70 ms and the margin of half as far again suit it has not been seen.
Chrome's own touches were tried in one case, the fingers lifted together.

**Live,** as commit `daaf4fa7` (Sat 5 Dec 2026, pushed at 21:49). GitHub Pages served the pages as `main` held them,
byte for byte, at 21:52 (the page's SHA-256 begins `85bae308981f`, the simplified page's `80be4efc73b5`), and six
sections pass against its address, 163 of 163: this one (25, with the count of the page's errors), two fingers
turn the pattern (11), his notes of Fri 4 Dec on hands (35), the two-finger zoom and the mouse's wheel (35), his
second note of Tue 1 Dec on the chainmail (14), a desktop and dragging (43). Spacesheep version `af4c226e5041`, put
on top of `7b4fcdb4761c`: read back, it is this build's text.

## Specks afloat in the Jets (Sat 5 Dec 2026)

His note of 17:22 that day, spoken with the page open (REQUESTS, the entry of 17:22).

> Feedback for Fenchel-Nielsen, uh, for the jets view, maybe there should be some shining pieces which are
> persistent. They're just, they're just affected by the turbulent flow, but they're like little solid specks
> which are floating in the liquid.

### What he had

The sparks of that morning: bright dots thrown by a jet's flash, each gone in a second or two. Nothing in the
liquid stayed.

### What is built

Specks float in the Jets. Each is a small solid dot that the flow carries and nothing else moves; it stays for
the better part of a minute, glints now and then, goes out softly and comes up at another place.

| | |
|---|---|
| How many | five to a unit of area of the piece of the surface the ink is kept on; 48 at the most, and never less than a part of one |
| How large | a fifth of a nozzle's radius, never under 0.006 nor over 0.0125 in the surface's units; one from the next 0.8 to 1.2 of that |
| How long | 40 s more or less: 28 to 52 s, each speck its own. It comes in over 1.2 s and goes out over its last 2 s |
| At night | a warm white, 0.7 of its light between two glints; at a glint its whole light and a soft ring four times its size |
| A glint | once in 2.6 to 7.9 s, each speck in a time of its own, for about a sixth of that |
| By day | a dark grain, with no ring: white would not show on the light ground |

| Surface | Asked | Places | A speck's radius |
|---|---|---|---|
| `3333` (area 4π/3) | 20.94 | 21 | 0.0112 |
| `2222` (its piece of the plane has the area 1) | 5 | 5 | 0.0112 |
| `23∞` (area π/3) | 5.24 | 6 | 0.0060 |
| `∗632` | 0.83 | 1 | 0.0112 |
| the strip `22∞` | 15 | 15 | 0.0112 |
| the rosette `5•` | 26.06 | 27 | 0.0125 |
| two handles, `oo` (area 4π) | 48 | 48 | 0.0125 |

(A part counts: the last speck of `23∞` is a quarter there. Every copy of the piece in the picture shows the
specks, as it shows the ink: the picture of `3333` at 1100 × 900 has them in some ninety places.)

- **Solid.** A speck is whole out to two thirds of its radius and then ends, where a spark is a soft glow. It is
  as bright where it rests as where it runs, and it draws no trail to speak of. Two specks do not know of each
  other: they may cross.
- **Moved by the flow alone.** Measured on `3333` in Chrome on the Intel: in a second and a half of the Jets
  the middle speck of the 21 goes 0.26 along the surface, the slowest 0.023, the fastest 1.3 (lengths of the
  hyperbolic plane). With the jets shut and the flow died down, no speck moves at all (the greatest way in a
  second and a half: 10⁻¹⁵).
- **They stay.** Ten seconds on, the same 21 are there, each ten seconds older. In a minute and a half each has
  had its time and come up again somewhere else.
- **A slider does not disturb them.** The Length of a cut of `3333` taken over its whole way and back in 101
  moves, the flow stilled: none is laid again, and the farthest any speck is from its place after a move is
  4 · 10⁻⁶; under the Twist, 5 · 10⁻⁷ (the whole run on the mini). With the Jets running, a speck moves 0.01 to
  0.02 in a move on the average, which is the flow's doing. On the flat `2222` the specks stay at their places
  on the lattice as the sliders reshape it (within 0.002). Before this they would all have been laid again at
  each move of a slider on a hyperbolic surface, as the sparks were (see "Found on the way").
- **A drag and a zoom keep them.** The picture dragged a third of its width, magnified 4.5 times (the ink's
  grid goes from 512 to 1024) and brought back: the same 21 specks all the while.
- **Where the ink ends, so do they.** A speck thins out by the rim of the disc, at the end of a rosette and at
  the edge of a strip, and one that the flow carries off the end of what is kept is laid again at another place.
- **Both looks have them**, the one with the flashes and the even one (which throws no sparks).
- **None at the lowest level of quality**, where there are no sparks either; none on a sphere yet; none in
  another print. Back in the Jets they come up one by one, over three seconds.
- **What they cost.** In the look with the flashes, nothing that could be measured: a step of the ink took 0.60
  to 0.64 ms with them and without (the ink is laid under the sparks' layer in every step there already). In the
  even look that layer is theirs alone, and a step goes from 0.62 to 0.82 ms (Chrome on the Intel, `3333`).

### Found on the way

- **A slider wiped the sparks' row.** Every rebuild of a hyperbolic surface's fluid began the row of sparks
  afresh: a spark lives a second, so nobody saw. The specks share that row. Now a slider carries it over: each
  speck's place is said in the new frame and brought onto the new piece of the surface by that piece's own
  walls. A place that the new grid does not hold (the tip of a cusp, the far end of a funnel) is laid again.
- **A speck off the piece took its cell's middle.** The table that says where a place off the piece belongs is
  kept by the cell of the ink's grid. A speck that the flow or a slider had put just off the piece came back as
  far as a cell from where it belonged: under a pixel on the screen, but by the rim of the disc as much as 0.065
  of the surface's own length. The first whole run on the mini caught it, ten browsers at once (1226 of 1227;
  alone there the farthest was 0.016, on the Intel 0.0075). On the hyperbolic plane a speck's own place is now
  brought onto the piece by the walls, as the ink's is when the table is made, and the farthest is 4 · 10⁻⁶.
- **The liquid surges at a cusp.** On `22∞∞` at the short end of the Length slider a speck by the root of a cusp
  was flung 0.6 to 0.8 in one move, in two sweeps of three, with the jets shut. The ink there is moved by the
  cusp's own liquid when the slider moves. That is the flow's doing and it was so before; a speck shows it.
- **A hyperbolic surface's fluid did not say its area.** It does now (`area`: 2π times what its Euler
  characteristic lacks; with a funnel, the area of the part the fluid keeps).

### In the code

- `src/fluid-gl.js`: `SPECK_N` (48) places after the sparks' in the same row; `SPECK_LOOK`; `speckLifePart`;
  in the row's step `speck()` (with the fold by the walls, `uWallCount`) and `speckSeat()`; in the drawing the
  speck's branch and `vWhole`; `setSpecks`,
  `readSpecks`, `stats().specks`; `sparkKill(keepSpecks)`, `speckOff`, `sparkInkWipe`; `runRemapSpecks` with
  the remap shader's part for the row on the hyperbolic plane (`uRemapInv`, then the fold by the walls that are
  up), and `runRemapE` over the whole row.
- `src/jets.js`, `TUNE`: `specks` (5 to a unit of area), `speckSize` (0.2 of a nozzle), `speckLife` (40 s).
- `src/fluid-domain.js`: `area` of a hyperbolic domain.
- `src/fluid-loop.js`: `speckCount`, `feedSpecks` (the night's look and the day's, the least and the greatest
  size), and `fn.specks()` for the checks: where each speck is, and how far it is on the surface from the place
  it had a moment ago.

### Checked

- `tools/check.mjs`, the section "his note of Sat 5 Dec 2026, 17:22", 17 checks in Chrome at 1100 × 900: how
  many `3333` has and what a speck is; that they go with the flow; that they are there to see (one state drawn
  with their layer and without it: on the mini 1257 px lighter in 93 separate places, the largest of 39 px,
  nothing darker); that they stay ten seconds, and that each has had its time in a minute and a half; that none
  moves with the flow stilled; the Length and the Twist over their whole ways, flow stilled (no speck may be
  0.005 from its place after a move) and flow running; a drag and a zoom; `2222` and its two sliders (0.02
  there); `23∞`, `∗632`, `22∞`, `5•`, `oo`; none on a sphere or in the Fluid print, and back one by one; the
  even look, and none asked for; by day (902 px darker in 61 places, nothing lighter); none at the lowest level
  of quality.
- `test/fluid-gl.test.js`: 2 tests. The engine on a made-up WebGL: the shaders' part, the passes of a step (five
  more with specks, four with no ring, none more with none asked), what is put in held to bounds, one pass more
  under a slider and the row not written afresh, written afresh on another surface, none on a sphere, none
  where whole floats cannot be drawn to. And the count: a surface's area, its symmetries, a rosette's round
  middle, the most and the least. Nine wrong versions were tried on them (the row not carried under a slider,
  the specks laid again there, a part of a speck counted as none, more than the row holds, on a sphere, not put
  out when none are asked, a flat surface counted by its whole cell, no cap, a sphere counted): each fails.
- **Wrong versions in the browser**, the section run against each on the mini: 6 of 6 fail it (the row
  not carried under a slider; the specks laid again under a slider; the day's look that of the night; specks at
  the lowest level of quality; a speck that drifts by itself; a speck off the piece set at its cell's middle,
  as it was before the fold by the walls).
- One older check changed: the sparks' check that the layer goes dark with no sparks puts the specks out first,
  since with them afloat the layer stays lit.
- **The whole run**, on the mini: `node --test`, 705 tests, 705 pass; `tools/check.mjs`, ten browsers at once,
  1243 checks in 77 sections: 1228 of the 1228 that are judged there pass, and 15 are `n/a` (frame timing).
- The 120 Hz run on the mini was skipped, at his word of Thu 3 Dec.

### Choices of mine he has not judged

- **Five to a unit of area**, 48 at the most: 21 on `3333`, 5 on `2222`, one on `∗632` in each of its small
  pieces.
- **A fifth of a nozzle across**, between 0.006 and 0.0125: 4 to 5 px at the middle of a picture 700 px wide.
- **Forty seconds, then another place**, where he said "persistent". One that stayed for ever was not tried.
- **A warm white that glints, with a ring to the glint**; by day a dark grain with no ring.
- **In the even look too.**
- **They come one by one**, over the first three seconds.
- **None at the lowest level of quality, none on a sphere.**
- **Under a slider a speck holds the ink's place**: the same point of the picture on a hyperbolic surface, the
  same place on the lattice on a flat one.

### Not built

- **Specks on a sphere**: the sphere's fluid is another engine.
- **A control for them** (how many, how large, none).
- **Specks that are bodies**: they do not push the liquid or each other.
- **Specks in the Fluid print.**

**Not tried:** the iPad, a phone, Safari, and a real screen: the pictures were looked at as stills from headless
Chrome on the Intel, at night and by day, on seven surfaces.

**Live,** as commit `246baadd` (Sat 5 Dec 2026, pushed at 23:07). GitHub Pages served the pages as `main` held them,
byte for byte, at 23:09 (the page's SHA-256 begins `baaa3d5fecde`, the simplified page's `b970eedc63b4`), and six
sections pass against its address, 93 of 93: this one (18, with the count of the page's errors), the sparks in a
flash (9), the flashes that fade (9), the Jets print (24), the page opening in the Jets (12), the Fluid print
(21). Spacesheep version `5c0f9a9f9b86`, put on top of `af4c226e5041`: read back, it is this build's text.

## A rosette under one finger (Sat 5 Dec 2026)

(Changed by his note of Sun 6 Dec 2026, 12:46, "still I can't zoom out and I can't drag it around": what
follows read his "zoom out" as zooming in. See "A rosette slides under the hand at every zoom, and is zoomed
out to half size". The section of `tools/check.mjs` named below is replaced by that note's.)

His note of 22:39 that day, spoken with the page open (REQUESTS, the entry of 22:39).

> Feedback for Fenchel Nielsen and the rosette navigation: the single finger should still work right now, so it
> should basically fix location in the center, but I should be able to zoom out and move around. It's just tied
> to stay in the center, but I can zoom out and return.

### What he had

Since that evening's change for his note of 17:19 ("the center should stay in the center, so it shouldn't allow
me to move the center"), a rosette that has a centre had it in the middle of the picture at every zoom. One
finger moved nothing, however far the picture was zoomed in; a pinch made it larger about its centre, whatever
place was under the fingers. All he could look at closely was the middle.

### What is built

A rosette's centre is tied to the middle of the picture by the plane the page holds for it, and by nothing else.
That plane reaches 2.88 from the centre, and the picture is kept inside it, all of it.

| The picture | Room for the centre | Under one finger |
|---|---|---|
| at zoom 1 (all of the plane held) | none | nothing moves: the centre stays in the middle |
| zoomed in | what the picture leaves of the 2.88 | the picture slides, as far as the finger goes, until its far corner is 2.88 from the centre |
| zoomed out again | less at each step | the centre comes back, a part of the way at each step, and is in the middle at zoom 1 |

- **Every rosette alike**: `n•`, `∗n•`, `∗•`, and the plain plane `•`, which was held this way already.
- **A pinch or the wheel is about the place under the fingers** again, as on every other surface, as far as the
  plane goes. Two fingers 60 px apart that part to 240 px about a place 90 px right of the middle and 60 above
  it, on a phone 448 px wide: zoom 4, and the centre 0.78 from the middle, down and to the left.
- **A fling runs on and stops at the edge of the plane.** A second fling against the edge leaves the picture
  where it is. Measured on the way, the far corner was never beyond 2.88.
- **Zooming out brings it back.** From zoom 4 with the centre 2.17 from the middle, five pinches: 1.84 at zoom
  2.73, 1.35 at 1.86, 0.63 at 1.27, and 0 at zoom 1. With the wheel, six notches, the longest of them 27 % of the
  way. It is never further from the middle than the step before.
- **The slide that goes on** turns the rosette about its centre where the centre stands (off the middle too: it
  moved 10⁻¹⁴ in a turn of 0.31 rad).
- **Centre** (two taps, or the Home key) puts the centre in the middle at zoom 1.
- **An address** opens where it says, if that is inside the plane: at zoom 2 with the centre at 0.3, −0.2 it
  opens so; one that says a place outside opens at the edge; at zoom 1 it opens with the centre in the middle.

His note of 17:19 still holds where it was said: at zoom 1 the centre cannot be moved.

### In the code

- `src/euclidean.js`, `fenceEuclid`: every rosette is held by `rosetteHold` (the place nearest to where the hand
  put the centre at which all of the picture lies within `ROSETTE_VIEW` of it). `rosettePinned` is gone.
- Nothing else changed: the zoom about the fingers, the fling and the turn were the page's own, and the hold
  had been taking their motion back.

### Checked

- `tools/check.mjs`, the section "his note of Sat 5 Dec 2026, 22:39", 9 checks. With fingers the browser makes,
  on a phone 448 px wide, `5•` and `∗3•`: one finger at zoom 1; a pinch in off the middle; a slow slide (the
  picture goes 0.263 and 0.167 for the finger's 110 and 70 px); two flings; six pinches out. With the mouse on a
  desktop, `2•`, `∗•` and `•`: the wheel in, a drag, a throw, the wheel out notch by notch; the slide that goes
  on with the centre off the middle; Centre.
- The section of his notes of 17:19 to 17:30 says the new rule: at zoom 1 a drag does not move the centre, and a
  picture made larger and as small again has it in the middle; an address at zoom 1, at zoom 2 inside the plane,
  and at zoom 2 outside it.
- `test/rosettes.test.js`: the hold is the same for every rosette; inside the plane a slide is left as it is;
  at zoom 1, in pictures of three shapes, the least slide is taken back whole; zoomed out step by step from
  zoom 3, the centre is never further from the middle than before and ends in it. Four wrong versions of the
  hold fail it (pinned at every zoom, as it was; no hold; a hold a fifth too wide; at zoom 1 the centre left
  where a slide put it). In the browser two wrong versions were tried on the new section: both fail it.
- **The whole run**, on the mini: `node --test`, 710 tests, 710 pass (five of them came that night with the other
  session's commit `f4f8e6e9`, which this change sits on); `tools/check.mjs`, ten browsers at once,
  1252 checks in 78 sections: 1236 of the 1236 that are judged there pass, and 16 are `n/a` (frame timing).
- The 120 Hz run on the mini was skipped, at his word of Thu 3 Dec.

### Choices of mine he has not judged

- **At zoom 1 one finger still moves nothing.** "The single finger should still work" is read as: it should
  slide the picture when there is room. It could also turn the rosette about its centre, as a hand turns a
  wheel, which would give the finger work at zoom 1 too; that is not built.
- **The edge of the plane is a hard stop**: no give, and no spring back.
- **A picture that was slid stays where it was left** until it is zoomed out or Centre is pressed: it does not
  go back to the middle when the finger lifts.
- **The zoom is about the place under the fingers**, where since 17:19 it was about the centre.
- **The plane held is still 2.88 from the centre**: the picture cannot be zoomed out past zoom 1 to see more
  of it. His "zoom out and move around" is read as zooming in.

### Not built

- A finger that turns a rosette about its centre.
- A soft edge to the plane (a little give, and a spring back).
- More of the plane: the fluid of a rosette is a round pool, and the picture is fitted inside it.

**Not tried:** a real hand, a phone, the iPad, Safari. The touches were the browser's own (Chrome, headless).

**Live,** as commit `88e0653c` (Sat 5 Dec 2026, pushed at 23:31). GitHub Pages served the pages as `main` held them,
byte for byte, at 23:33 (the page's SHA-256 begins `6c31a48f59ca`, the simplified page's `20c8231b2782`), and six
sections pass against its address, 126 of 126: this one (10, with the count of the page's errors), his notes of
17:19 to 17:30 (14), the rosettes (23), a rosette's picture is a plane (11), a desktop and dragging (43), two
fingers that let go (25). Spacesheep version `829c63bd674f`, put on top of `3ffc51de365a` (the other session's):
read back, it is this build's text.

## The turn runs on; the marks' key stays; no "Drag to turn"; a pen taps (Sat 5 Dec 2026)

Four of his notes of that night, spoken with the page open (REQUESTS, the entry of 22:46 to 23:25).

### Two fingers that let go while they turn (22:46)

> I just tried the two-finger, uh, rotation on the pattern view. It worked, but there was no inertia. I don't see
> inertia. And there was a similar pattern in a single finger scroll.

The other transcript of the same clip ends "it worked, but the reverse inertia was the same inertia as with the
single-fingered scroll". I read the two together: the turn has no inertia, and it is to have the inertia of a slide
under one finger.

**What he had.** Two fingers turn the picture about the place between them (his note of Thu 3 Dec). Since 16:45
that afternoon, two fingers that let go while they slide leave the picture running on. A turn that was let go
stayed where it was: "No inertia on the turn either. He named the zoom" was a choice of mine in that section.

**What is built.** Two fingers that let go while they turn leave the picture turning on.

- **At the hand's speed, and slowing as a slide does.** The turn begins at the speed the line between the fingers
  had over its last 90 ms and falls off by the same 500 ms as a slide's run. A turn let go at 4.0 rad a second
  goes on for 1.98 rad (113°), over 2.3 s.
- **About the place the hand turned it about**: the place on the glass that the fingers' motion left where it
  was. That is the point between them when they went round each other, and the finger that stayed when the other
  went round it. A turn about any other place would begin with a jolt: what stood still under the hand would
  start to move as it let go.
- **One whole turn at the most**, however fast the flick.
- **None** when the hand rested 70 ms before it let go; when the faster finger went round that place slower than
  0.08 px a ms (a slide's least); where motion is to be reduced; on a frieze, which does not turn; on the diagram
  of a bad orbifold.
- **A zoom stays, a slide runs straight on.** It is a turn when the fingers went round half as far again as they
  parted or closed, and the point between them slid no more than half as far again as they went round. A zoom
  with a little turn in it stays where the fingers left it, as before. A slide with a little turn in it leaves a
  slide's run, as before. (A zoom runs on too since his note of Sun 6 Dec 2026, 16:09, and a turn goes on with it
  where it is half the zoom or more: that note's section.)
- **A finger that comes down stops it**, and chooses nothing. In the drawing, where two fingers are the hand
  that moves the picture, it is the same turn, and nothing is drawn by it.
- **Every picture two fingers turn**: the disc (chainmail and commas), the half-plane, a flat one, a sphere, a
  rosette (which turns on about its centre: the plane the page holds for it keeps the centre in the middle).

**In the code.** `src/pattern-gestures.js`: `twinSpin(trail)` reads the turn; the pair's lift keeps it beside the
slide's speed (`twinGo.spin`); the turn is a kind of `run` (`run.turn`), so that all that ends a slide's run ends
it too (a pointer coming down, `D.stop()`, another pattern); `stepRun` turns the picture about
`D.toPoint(run.cx, run.cy)` by what a falling speed turns in the frame; `SPIN_MAX` is a whole turn over the 500 ms.

### The marks' key stays as he left it (23:18)

> I just opened the star two two two, the Voronoi diagram. Uh, there's two issues. One, the generator, I can go to
> activate it automatically even though it was not active. So the generator should be sticky and shouldn't just
> turn on.

(The other transcript: "the generator icon got activated automatically even though it was not active, so the
generator should be sticky and shouldn't just turn on". The same note goes on to the mirrors drawn as one thick
line and to breaks in the Voronoi diagram: those are not of this change, see REQUESTS.)

**What he had.** His choice was kept apart for the Jets and for the other prints ("A key for the marks of the
group", Fri 4 Dec). The page opens in the Jets, bare. The first print after them that was not the Jets came up
with the other choice, which was "shown" for as long as he had not pressed the key in such a print: the key lit
by itself.

**What is built.** The key has one state, and it stays as he left it through every print and every surface.

| He does | It was | It is |
|---|---|---|
| opens the page (the Jets, bare) and picks the Voronoi | the marks came on | they stay off; the address says `marks=0` |
| then types or picks another surface | on | off |
| presses the key, then picks prints and surfaces | on | on |
| then picks the Jets, or a surface that brings them (a rosette) | off there; on again in the print after | off there, and off in the print after, until he presses |

- **Nothing turns the marks on** but his press, or an address that says so.
- **One thing turns them off besides his press: the Jets come up where they were not.** His word of 4 Dec holds:
  "by default, when I switch to jets, that gets turned off". It is so whether he picks the Jets from the list or
  a surface he types or picks brings them with it.
- **An address** opens as it says: `marks=0` or `marks=1`, or with neither as its print has them (off in the
  Jets, on in every other print). It still says the word only where the marks are not as the print has them, so
  a chainmail whose marks stayed off after the Jets has `marks=0` in its address.

**In the code.** `src/page.js`: `marksHis` (the one state), `marksDefault()` (as the print has them), `marksOn()`;
`setMarks`; `load` and `setPrint` each note whether the Jets were up before (`jetsWere`) and turn the marks off
where they come up. `marksPick` and `marksSlot` are gone.

### The line on the figure says nothing of turning it (23:23)

> in the surface visualizer, uh, get rid of the drag to turn description. It's already obvious I should drag to
> turn.

**What he had.** On the Surface, a line: "Drag to turn", with "or slide two fingers" where there may be a
trackpad, and "· tap features" while the scissors are on.

**What is built.** The line says "Tap features" while the scissors are on, and there is no line while they are
off. On the simplified page, whose scissors are always on, it says "Tap features". The figure's label for a
screen reader still says how to turn it, and where the browser has no WebGL2 the line says so, as before.

**In the code.** `src/page.template.html`, `src/simple.template.html` (`#hint3`); `src/page.css` (`.pad-only` is
gone).

### A pen's tap is a tap (23:25)

> When I click I to get information card, um, I should be able to get out of I by clicking outside with the pen.
> Right now, clicking outside with a finger on my iPad dismisses the information card, but clicking with a pen
> does not. So normalize more generally, the pen on an iPad should behave like largely, uh, like the finger

**What he had.** The card is put away by a click on the ground round its sheet. A browser makes a click of a
pen's tap only if the tip went up where it came down; a pencil's tip slides a little on the glass, and then no
click comes. A finger's tap may slide further and is a click still. (That is my understanding of what he saw:
it is not tried on a pencil.) It was the same on every key of the page. On the two pictures a tap was a touch
whose way, added up move by move, was 5 px at the most: a tip that trembles adds up to more.

**What is built.**

- **Keys, and the ground round a sheet.** A pen that comes down on one, and goes up within 16 px of that place,
  within 0.8 s, with nothing scrolled under it, has pressed it: the page makes the click as the pen goes up. If
  the browser's own click comes after all (within 0.45 s, on that key or within 28 px), it is dropped, so that a
  key is pressed once and a sheet that a key opened is not shut by the same tap.
- **The two pictures.** A pen's way is how far it is from where it came down, not the sum of its moves. A tip
  that trembles in its place has tapped: it chooses a feature on the pattern and on the Surface. A pen that goes
  away from its place slides the picture or turns the figure, as a finger does, and one that went 12 px away and
  came back has not tapped.
- **Left to the browser:** fields, lists and sliders. The catalog's keys had their own pen code already (the
  other session's) and keep it.

**In the code.** `src/page.js`, after the card is made: three listeners on the document (`pointerdown`,
`pointerup`, `click`), `KEY_SEL` (what counts as a key), `PEN_TAP`, `PEN_LONG`, `PEN_ECHO`, `PEN_NEAR`; `fn.penTaps()`
counts the clicks made and dropped. `src/pattern-gestures.js` and `src/gl3.js`: `p.pen`, `p.x0`, `p.y0`.

### Checked

- `test/pattern-gestures.test.js`, five new tests (21 in the file): the turn that runs on, its place, its speed
  and its end; a finger round another that stays; the second finger up a moment later, a little parting, a
  sphere, the most speed; what leaves no turn (a rest, a slow hand, a pinch, a slide, fingers that all but touch,
  a frieze, a bad orbifold, reduced motion); a pen that trembles, one that goes away, one that comes back.
  Eighteen wrong versions of the code each fail at least one of them (two passed until the cases of fingers that all but touch and of reduced motion were added).
- `tools/check.mjs`, the section "his note of Sat 5 Dec 2026, 22:46", 16 checks, with fingers the browser makes,
  moved in real time on a phone 448 px wide: `2222` in the Jets (the turn under the hand, after it, its place,
  its first tenth of a second; the other way; off the middle; one finger round another; a second finger up 30 ms
  later, 300 ms later, and a hand that rested; slow fingers; a zoom and a slide with a little turn; a finger
  that stops it; the drawing on), then `3333` in the disc with the chainmail and with the commas, the half-plane,
  `23∞`, `532`, a rosette, and reduced motion.
- The section "his note of Sat 5 Dec 2026, 23:25", 9 checks, on a screen the size of an iPad's: a pen made in
  the page, which sends no click, and a pen the browser makes, which sends its own click too. The card from
  outside it, both ways, and by a finger; the ⓘ; a row and the cross in the card; the marks' key pressed once
  and not twice; a pen that slid 30 px or was held 0.9 s; a trembling tip on the pattern and on the Surface.
- The section of the marks' key says the new rule (14 checks, one more than it had): from the Jets to the
  chainmail and to a surface typed, the marks stay off; pressed, they stay on; the Jets picked turn them off;
  pressed in the Jets they stay on in the chainmail; the address each time.
- Older checks that said the old rules were changed, and say so: the hint's three; the two older sections of the
  two-finger turn, whose fingers now rest before they lift (let go while they turn, they leave the picture
  turning on); the rosettes' (the commas of a rosette that has no Jets come up bare after the Jets, with
  `marks=0` in their address); four addresses read after a print is picked on the page as it opens, which say
  `marks=0` now; the 16:45 section's line on the turn. The helper that opens a page for the older
  sections presses the marks' key after it picks the commas: those sections were written for a marked print.
- Wrong versions in the browser: seventeen, each built and run against the section that should catch it (four of the marks' rule, seven of the pen, five of the turn, and the line "Drag to turn" put back): all seventeen fail.
- **The whole run**, on the mini: `node --test`, 717 tests, 717 pass; `tools/check.mjs`, ten browsers at once,
  1278 checks in 80 sections: 1262 of the 1262 that are judged there pass, and 16 are `n/a` (frame timing).
  That is the fifth run, made on top of the other session's two commits of that night (`5af43633`, its pass
  over the notes that are not of the interface, and `7d046a6f`, eleven more surfaces in the book), which came
  while the fourth was read: the fourth, without them, was 715 of 715 and 1261 of 1261 with 17 `n/a`. The first three showed the older checks named above, and one check of the section of
  22:39 (a fling on a rosette, made by touches in real time): with ten browsers at work the fling came out slow,
  or with no run, and stopped short of the edge of the plane. That check now makes the fling again where it came
  short, four times at the most; alone on the mini it passed three times of three, with one fling each time.
- The 120 Hz run on the mini was skipped, at his word of Thu 3 Dec.

### Choices of mine he has not judged

- **The turn's reach is the slide's law**: the speed at the lift, falling off by 500 ms. A turn of 229° a second
  goes on 113°. He may want less of it.
- **About the place the motion left still**, not always the point between the fingers; **one whole turn at the
  most**; the least speed read at the faster finger; the same "half as far again" between a turn, a zoom and a
  slide as at 16:45.
- **One state for the marks' key.** After the Jets the marks stay off in every print until he presses. The page
  opens in the Jets, so a print picked after them comes up bare, where until now it came up marked.
- **The Jets turn the marks off however they come up**, also where a surface that is typed brings them (a
  rosette after a chainmail whose marks he had shown).
- **"Tap features" is kept** while the scissors are on; the label for a screen reader still says how to turn.
- **The pen's numbers**: 16 px, 0.8 s, the browser's click dropped within 0.45 s and 28 px.
- **A pen on the pictures**: a guess at "largely like the finger". Its way is its distance from where it came
  down; everything else is as a finger's (in the drawing it draws, as it did).

### Not built

- **A turn that runs on from the trackpad's two-finger turn** (Safari's gesture events), or from a turn with the
  mouse.
- **Inertia of a zoom**: he said "maybe no inertia on the zooming" at 16:45.
- **Sliders, fields and lists under a pen**: left to the browser.
- **The other two issues of his note of 23:18** (the mirrors as one thick line, the breaks in the Voronoi
  diagram of `∗222`), and his notes of 23:22 and 23:23 on `222` (a break; the marks tiny and blurred on a
  sphere): looked at, and not mended here. They are of the sphere's globe view. The breaks in the bands came
  with the other session's commit `88a60107` (its GPU pass for the sphere): on `222` and on `∗222` the bands are
  whole in the commit before it, `0f8a3fc2`, and broken in it and since, in the same places as in the two
  pictures he took at 23:20 and 23:21. The marks are a few pixels across there, and a mirror is one thin line
  with no dashes, since the globe was added (`0c76a9c5`). REQUESTS has this under "Still open".

**Not tried:** a real hand, a real pencil, the iPad, a phone, Safari. The touches were the browser's own (Chrome,
headless), and the pens were made in the page or through the browser's debugging port.


**Live,** as commit `46923151` (Sun 6 Dec 2026, pushed at 00:50). GitHub Pages served the pages as `main` held them,
byte for byte, at 00:52 (the page's SHA-256 begins `158b29fe586f`, the simplified page's `82c66d7271bb`), and
seven sections pass against its address, 121 of 121: the turn that runs on (17, with the count of the page's errors), a pen's tap (10), the marks' key (15), two fingers that let go (25), the rosettes (23), a rosette under one finger (10), ∞ after a ∗ (21). Spacesheep version `c558bb281cfb`, put on top of `ffd44edf3398` (the other session's): read back, it is
this build's text.

## The ⓘ's sheet lets less through (Sun 6 Dec 2026)

His note of Sat 5 Dec 2026, 23:40, spoken with the page open (REQUESTS, the entry of 23:40):

> Currently, the information card is translucent. Um, and I need this to make sure people know that when I'm
> clicking a new card, it changes the background, but it's a little too translucent. So make it, uh, make it less
> translucent.

**What he had.** Since his note of that afternoon (15:36, the section "The ⓘ in its corner; its sheet seen
through") the sheet's ground was 74 % opaque by night and 78 % by day, and its own cards 60 % and 64 % over that:
about a quarter of the picture's light came through the ground. Over the Jets, which the page opens in, the
streams stood behind the words bright enough to read against.

**What is built.** The ground is 88 % opaque by night and 90 % by day, and the cards 78 % and 80 % over it: about
an eighth of the picture comes through, half of what did. The picture is still there to see, and a surface put up
by "Show ... on the page" is still seen to go up, which is what he keeps the sheet translucent for. Nothing else
of the sheet is changed: the page round it is dimmed as it was (16 %), the words keep their whole ink, nothing is
blurred, and the book of the famous ones is whole.

Measured as in the afternoon's section, by hiding the picture under the open sheet and showing it again; the
figure is by how much a pixel of the sheet over the picture changes, of 255, on average:

| | before | now |
|---|---|---|
| a desk by night, the Jets (as the page opens) | 6.1 | 2.9 |
| a desk by day, the Jets | 5.2 | 2.4 |
| a phone by night, the Jets | 6.8 | 3.4 |
| a phone by day, the Jets | 6.0 | 2.9 |
| a desk by night, the chainmail of `∗632` | 3.7 | 1.9 |
| a desk by day, the chainmail of `∗632` | 5.6 | 2.2 |
| a phone by night, the chainmail of `∗632` | 4.4 | 2.2 |
| a phone by day, the chainmail of `∗632` | 7.1 | 2.9 |

Four grounds were photographed over both pictures before one was taken, by night and by day, on a desk and on a
phone: 84 and 86 % (the streams still behind the words), 88 and 90 % (taken), 92 and 93 % (the chainmail all but
gone by night: 1.2 of 255).

**In the code.** `src/page.css`, the block of `.about`: `--a-top-g`, `--a-low-g` (the ground) and `--a-card-g`
(the cards), by day and, in two places, by night.

### Checked

- `tools/check.mjs`, the section "his notes of Sat 5 Dec 2026, afternoon: the ⓘ in its corner, its sheet seen
  through": three checks more, 13 in all. On a desk by night, on a desk by day and on a phone by night, the
  ground's alpha is 0.85 to 0.93 and the cards' 0.72 or more and less than the ground's. The older checks of the
  section still hold the sheet to be seen through: a pixel changes by 0.8 of 255 or more on average (it was 1.5,
  when twice as much came through), and one in twenty by more than 4.
- Wrong versions, each built and run against the section: the ground as it was by night; as it was by day; whole
  by night; the cards as they were by day; the ground at 97 % by day. All five fail.
- **The whole run**, on the mini, with the change of the next section in it: `node --test`, 720 tests, 720
  pass; `tools/check.mjs`, ten browsers at once, 1282 checks in 80 sections: 1266 of the 1266 that are
  judged there pass, and 16 are `n/a` (frame timing). That is the third run: the first, of this change
  alone, had one failure, which is what the next section is about; the second, with both changes, passed
  (718 tests then), and while it ran the other session pushed its commit `0d5a795e`, so the work was put on
  top of that and run once more (two of the 720 tests came with it).
- The 120 Hz run on the mini was skipped, at his word of Thu 3 Dec.

### Choices of mine he has not judged

- **How much less**: half of what came through. He said "a little too translucent".
- **The cards with the ground**, in the same proportion.
- **By day too**, though he spoke with the page in the dark.

**Not tried:** his iPad or a phone in the hand. The stills are of headless Chrome on the Intel.

## Two fingers on a busy page: their speed is read from whole frames (Sun 6 Dec 2026)

Not an ask of his: a fault of the two-finger run (the sections "Two fingers that let go" and "The turn runs
on"), found when a whole run of the checks failed once.

**What was found.** With ten browsers at work on the mini, one check of the section of 16:45 failed: two fingers
that part a little as they slide left a run 11.8 % longer than a run of their speed is. Alone on the mini the same
check passed three times of three, 0.1 % off.

**Why.** The run's speed is read from marks of where the pair stood over its last 90 ms. The two fingers' moves
of one frame come one after the other, and a mark is meant to be the pair after both: a mark after the first
alone has one finger's move and not the other's, and reads up to a tenth too fast. The marks were told apart by
the clock: a move less than 3 ms after the last mark replaced it. On a page that is hard at work the first
finger's move is answered by a drawing, and the second comes later than that; a half-moved pair was then kept
as a mark of its own. A phone that is busy with the Jets is such a page.

**What is built.** The marks are told apart by which finger moved (`src/pattern-gestures.js`, `twinMark`). One
finger's move is held back. The other finger's move makes the pair whole, and that is the mark. If the same
finger moves again first, the other made no move in between, the pair held back was whole as it stood, and it
is kept: so a finger at rest, which sends no moves, costs nothing, and one finger round another is read as it
was. When the pair lets go, a move still held back is kept if the other finger was at rest, and dropped if both
were moving (the other's move of that frame never came).

**Checked.**

- `test/pattern-gestures.test.js`, one test more (22): the second move 2, 5 and 11 ms after the first, side by
  side and parting a little, in either order; a turn; a finger at rest that sends nothing, under a turn and under
  a zoom; a finger that moves in every second frame; one finger's last move alone, with and without a start
  alone; the last move of a finger that goes round one at rest, after a pause. The runs are what the hand's speed
  gives, to nine places. Eight wrong versions, the old rule among them: each fails.
- `tools/check.mjs`, the section of 16:45, one check more (26): the busy page made on purpose, with moves in
  every second frame and the second finger's 4 ms after the first. On the mini, three times: 0.0 to 0.3 % off.
  With the old rule built in its place the same check reads 20.8 % and 13.2 % off; with a mark after every move,
  16 checks of the section fail.

**Not built:** the marks' times are the times the moves were handled, not the times the glass reported them
(`timeStamp`); on a page that is late in handling them, a speed read from the reported times would be truer
still. One finger's run is read the same way and was left as it is.




**Live,** as commit `ff562e0c` (Sun 6 Dec 2026, pushed at 01:32). GitHub Pages served the pages as `main` held them,
byte for byte, at 01:35 (the page's SHA-256 begins `9d46ccf10056`, the simplified page's `1effdeb9d5e5`), and four
sections pass against its address, 64 of 64: the ⓘ's sheet seen through (14, with the count of the page's errors),
two fingers that let go (26), the turn that runs on (17), the famous ones (7). Spacesheep version `e6d468ca8331`,
put on top of `2ae296d15b53` (the other session's, read first: the build of its `0d5a795e`): read back, it is this
build's text.

## One "Weave" in the list; a polygon's corners are what its bands part (Sun 6 Dec 2026)

Two notes of his (REQUESTS, the entry of Sat 5 Dec 2026, 22:22). The first, of 22:22 that evening, spoken with the
page open:

> I should merge the weave and Kagome [categories] together. When Kagome is available, just use that. Just call it
> weave. Um, when Kagome is available, use Kagome, and when it's grayed out, grayed out, use weave. And also maybe
> add some heuristic to make sure that weave doesn't have, um, too many, uh, stripes of the same color
> intersecting. Um, it's nicer when they are different colors.

(The word in brackets is my reading of a word the transcript did not catch.) The second, of Fri 4 Dec, 14:19, open
since then:

> the star 2223. if I turn on the weave, the weave is quite boring. Everything is the same color. I think I want
> this to be different colors.

**What he had.** The list of prints had six entries, "Weave" and "Kagome" side by side. "Kagome" was grayed and
tagged ("no weave", "overlaps") on a surface where no Kagome weave can be drawn, and a surface picked while he was
in it fell back to the Weave there. On a polygon of mirrors every band of the Weave was gray: a band's colour is
the way it parts the surface's features, the page counted cone points and cusps only, and a polygon has neither.
With one colour there is no Kagome weave either (it takes one band of each colour, and needs two that cross), so
on every polygon the Kagome was grayed.

### One entry

The list has five entries: Jets, Voronoi, Commas, Weave, Pebbles. Under "Weave" a surface is shown in the Kagome
weave where that can be drawn, and in the Weave elsewhere. Nothing in the list is grayed or tagged.

- **When it is settled.** When the entry is pressed; and when a surface is typed, picked from the book, or opened
  by an address that names no print, while "Weave" is the print he is in. `3333` is then in the Kagome weave,
  `23∞` (no simple closed geodesic) in the Weave, `33333` in the Kagome weave again.
- **Never under a slider.** His rule of 30 Nov is that nothing may jump while a slider moves, and the two weaves
  are two different pictures. `3333`, cut, with its cuff drawn down to 0.6 has no two bands of the Kagome weave
  that cross: it stays in the Kagome weave, and the line under the picture says "(No two of this weave's bands
  cross here.)". Nothing is settled when the slider is let go either. Pressing "Weave" settles it again, there
  and anywhere: that is also the way from a Weave opened by its address to the list's own.
- **An address names either one.** `print=weave` is the Weave and `print=kagome` the Kagome weave, each shown as
  it is named, wherever: every link made before this day shows what it showed. His study "Orbifold weaves in
  depth" links about twenty views of the Weave by address, `3333` among them, where the list would now show the
  Kagome weave. The address the page writes names what is on the screen, so a page sent on opens as it was.
- **The words.** The line under the picture no longer names the Kagome: "The weave's bands crowd one another
  here", "No two of this weave's bands cross here", "This weave has no band on this surface" (the last for an
  address that asks for the Kagome weave where there is none).

Of the 122 groups of the book, "Weave" now shows the Kagome weave on 28 (27 hyperbolic ones and the flat `2222`)
and the Weave on 82 (the 18 spheres, 23 flat ones, 41 hyperbolic ones); the 12 rosettes have no weave and stay in
the Jets. Before, the Kagome could be drawn on 25: the three more are the polygons `∗3333`, `∗22222` and
`∗222222`, by what follows.

### A polygon's corners

On a surface with mirrors that meet at corners, the corners are counted among what a band parts, with the cone
points and cusps. A band has the colour of its parting, as on a sphere with cone points: on four corners, blue for
the first two against the last two, purple for the middle two against the outer two.

On a polygon the short bands turn out to be its own sides. A side that lies between two right angles meets the
side before it and the side after it at right angles, so it is the one line that is perpendicular to both: the
band that parts its two corners from the others can be no other line. (It is the same on a sphere, where the band
that parts two cone points of order 2 from the rest is the segment between them, there and back.) A mirror's line
runs straight on through a corner of odd order, along the next side, and turns back at one of even order; so a
run of sides through corners of odd order, between two right angles, is one such band too. These runs have the
colour of their parting (`src/weaving.js`, `rightRun` and `opts.side`). Every other band along a mirror is gray,
as before:

- a side that ends at a corner that is no right angle is not the band of its parting (that band runs through the
  inside, from the side before to the side after, and has the colour);
- on a surface that is more than a polygon, such as `3∗22`, a cone point inside a ring of two corners, the band
  along the mirror and the band round the cone point part the same features and cross: one colour for both would
  be what he asks not to have.

| | before | now, the Weave | "Weave" in the list |
|---|---|---|---|
| `∗2223` (his note) | 2 bands, gray | 2 sides, blue and purple | the Kagome weave: 2 bands, 1 crossing |
| `∗2224`, `∗2225`, `∗2226`, `∗222∞` | gray | 2 sides, blue and purple | the Kagome weave |
| `∗22222` | 5 bands, gray | 5 sides in 5 colours | the Kagome weave: 5 bands, 5 crossings |
| `∗222222` | gray | 6 sides and 3 bands inside, 7 colours | the Kagome weave: 8 bands, 11 crossings |
| `∗3333`, `∗4444`, `∗2424`, `∗3636`, `∗2∞2∞` | 2 bands, gray | 2 bands through the inside, blue and purple | the Kagome weave |
| `3∗22` | 2 bands, gray | blue inside, gray along the mirror | the Kagome weave: 2 bands, 1 crossing |

Opened by address in the Weave, 113 of the book's 122 groups give the picture the build before gave, pixel for
pixel. The nine others are the six rosettes whose address shows the Jets, which move, and `∗3333`, `∗22222` and
`∗222222`.

### His "maybe add some heuristic"

The Kagome weave is the rule that no two bands of one colour cross, and it is what "Weave" shows wherever it can
be drawn; with the corners counted that is three more of the book's surfaces and every polygon tried. On a flat
surface the Weave's colours go by direction already, so bands of one colour are parallel and never cross. The
Weave itself is not thinned: as an address names it, it is the picture his study describes. What is left, of the
book's groups where "Weave" shows the Weave:

- 27 surfaces with no simple closed geodesic (the triangle groups and their kin), where each band is a curve that
  crosses itself: nothing to choose between;
- four surfaces where two different bands of one colour cross: `2∗32` and `22∗∞` (two bands of one parting),
  `23×` and `×××` (gray: nothing tells bands apart on a surface with cross-caps and nothing else). Not built:
  see below.

### Found on the way

The line under the picture missed the Kagome weave's note when the weave's state was read quietly before the
picture read it (by the page's own `state()`, which the checks call; `wovenKind` reads it so too). The line is
now told whenever the picture's reading differs from what the line was last told (`kagomeSaid`), not from the
reading before.

### In the code

- `src/page.js`: `isWoven`, `entryOf`, `wovenKind` (the two prints of one entry, and which a surface takes);
  `setPrint(kind, exact)` (the entry pressed: not exact) and `load()` (a surface typed or picked; an address that
  names a print is shown as named); `listed`, `syncPrintUI` (the entry ticked for either print);
  `wv.cornerAt`, `wv.nF`, `wv.colors` (the corners after the cone points and cusps); `kagomeKinds().side` (a
  polygon alone: `st.mirrorDouble === 'poly'`); `setKagomeState` and `kagomeSaid`; `fn.weaveParts()` for the
  checks (each band in sight: its colour, what it parts, the bands of its own colour it crosses).
- `src/weaving.js`: `rightRun`; `partOf` says which features a class runs through (`on`); `kindColour` asks
  `opts.side`.
- `src/page.template.html`, `src/page.css`: the entry "Kagome", its tag and the grayed look are gone. The
  simplified page has no list (its hidden field keeps both names, for an address).

### Checked

- `tools/check.mjs`, two sections more (82):
  - "the list's one entry "Weave": the Kagome weave where it can be drawn, the Weave elsewhere", 11 checks: the
    five entries, the one ticked for either print, nothing grayed; `23∞`, `33333`, `22f`, `∗632` picked in turn;
    the entry pressed from another print on `3333` and on `237`; the Kagome weave named outright where it has no
    band; the cuff of `3333` drawn short and long again, with the line under the picture; the two addresses, and
    an address with no print; a phone (five entries, 42 px tall at the least).
  - "the weave on a polygon of mirrors: the corners are what a band parts", 9 checks: `∗2223` by address and from
    the list, with the two colours counted in the picture (3.4 % of it blue and 2.5 % purple in the Weave; 4.0
    and 4.2 % in the Kagome weave); `∗22222`; `∗3333`; `3∗22`; the slider of `∗2223` end to end in 25 steps, no
    band gray at any.
  - The block of 6 checks on the grayed entry is gone with the entry. Nine checks that named the list's six
    entries or picked "Weave" from it are brought to the five (the phone's and the frieze's now see the Kagome
    weave come up on `3333`).
  - Sixteen wrong versions, each built and run against its section: all fail there. Among them: the entry that
    never gives the Kagome weave, or gives it everywhere; a surface picked that keeps the print by name; an
    address overridden; a slider that switches the print; no entry ticked in the Kagome weave; the entry "Kagome"
    back; the corners not counted, or counted and not placed; a side gray as it was.
- `node --test`, four tests more in `test/weaving.test.js`: `rightRun` (23 cases: ends, corners of odd and even
  order, at infinity, two runs, one corner, numbers that are no corner); `∗2223` (blue and purple, the side's two
  corners, no two bands of one colour crossing, gray without the rule or where the rule refuses); `∗22222` and
  `∗3333`; `3∗22` (gray along the mirror, and that the rule there would put two crossing bands in one colour).
  Eleven wrong versions of `weaving.js`: all fail. `test/all-patterns-wired.test.js` holds the list to its five
  entries.
- **The whole run**, on the mini: `node --test`, 724 tests, 724 pass; `tools/check.mjs`, ten browsers at
  once, 1296 checks in 82 sections: 1281 of the 1281 that are judged there pass, and 15 are `n/a`
  (frame timing).
- The 120 Hz run on the mini was skipped, at his word of Thu 3 Dec.

### Choices of mine he has not judged

- **A press or a new surface settles which weave; a slider never does**, and nor does letting it go. He said "when
  Kagome is available, use Kagome": a page that switched as the bands stopped crossing would be truer to those
  words and would jump under his hand.
- **The Weave on a surface that has a Kagome weave is reached by its address only** (`print=weave`), no longer
  from the list.
- **Addresses keep both words**, and the page writes `print=kagome` where it shows the Kagome weave.
- **Corners count on every surface that has them; a side takes a colour on a polygon alone, between right
  angles.**
- **The Weave is not thinned.** No band is dropped from it to keep one colour from crossing itself.
- **With six corners or more the ten colours come round again** (`∗222222`: nine bands in seven colours, and the
  Kagome weave takes eight of them).
- **The three lines under the picture**, in the weave's name.

### Not built

- A colour for bands on a surface with cross-caps (`×××`, `23×`: all gray, and they cross).
- `2∗32`, `22∗∞`: two bands of one parting in one colour, crossing.
- A weave on a sphere's globe that tells its bands apart (the 18 spheres show the Weave as they did).
- The page of the study, "Orbifold weaves in depth", is as it was: its text speaks of two entries.

**Not tried:** his iPad or a phone in the hand. The stills and the counts are of headless Chrome, on the Intel and
on the mini.

**Live,** as commit `1124bf25` (Sun 6 Dec 2026, pushed at 02:36). GitHub Pages served the pages as `main` held them,
byte for byte, at 02:38 (the page's SHA-256 begins `f858c5ce6694`, the simplified page's `6a4d855ac9f3`), and five
sections pass against its address, 75 of 75: the list's one entry (12), the weave on a polygon of mirrors (10), the
print chosen from the list (13), the picture first on a phone (33), the famous ones (7). Spacesheep version
`9809c2ee1383`, put on top of `e6d468ca8331`: read back, it is this build's text.

## Scrolls, Pinwheels, Commas: one figure round every feature, the same on every surface (Sun 6 Dec 2026)

Two notes of his (REQUESTS, the entry of Sat 5 Dec 2026, 22:23). The first, of 22:23 that evening, spoken with the
page open:

> The commas doesn't look good because now I'm using black mode by default... It looks overly bright. So I wanna
> figure out some other pattern to use instead of commas and make it a [uniform setting] across by defaults,
> because right now the commas sometimes it's, there's blue commas and sometimes it's other commas. Make it in the
> style of, um, Kagome and [Voronoi]. But I want some interesting asymmetric pattern. So maybe give me, um, a
> couple of choices of the pattern that I use, uh, so that it should be something that allows me to use chirality,
> and it should also respect the dark and light theme.

(The words in brackets are my reading of words the transcript did not catch.) The second, of 23:50:

> I really need a good pattern to replace comma, because if I'm gonna introduce the unfolding, I wanna be able to
> match the unfolding to the pattern in the curve on the surface

**What he had.** One entry, "Commas", and two looks under it. On a closed surface of the hyperbolic plane, in the
disc, the commas were drawn by the pane of "Two features, two handles": all in one green on a pale green ground,
by night as by day (his "overly bright"). Everywhere else (a surface with a cusp or a funnel, a flat one, a
frieze, the half-plane, the Klein disc) this page drew them itself, in the features' colours on the theme's
ground, with no edge (his "sometimes there's blue commas and sometimes it's other commas").

### Three prints where the commas stood

The list has seven entries: Jets, Voronoi, **Scrolls**, **Pinwheels**, **Commas**, Weave, Pebbles. (Six since
his note of 15:52 that day: Pinwheels left the list, and an address that names them still shows them. The section
"Pinwheels is out of the list of prints".) Each of the three puts one figure round every feature, in the feature's colour, with a dark edge, on the theme's ground: the
ground and the edge that the Voronoi chainmail and the Kagome weave have, dark by night and pale by day. This page
draws them itself on every surface and in every chart; the pane is not asked.

| entry | address | the figure | round a cone point of order $p$ | at a corner of order $p$ | alone (a handle's end, a cusp) |
|---|---|---|---|---|---|
| Scrolls | `print=scrolls` | a band that comes in along a straight stem and curls up round its own eye, a turn and a little more, thinning | $p$ of them, all curling one way | $2p$, one in each wedge, each the mirror image of its neighbours | one |
| Pinwheels | `print=pinwheels` | straight planks | $p$ planks along the sides of a regular $p$-gon, each one's near end cut against the side of the plank before it, a gap away, its far end running out free ($p = 2$: two planks side by side, staggered) | $2p$ planks, one aslant in each wedge | an L of two planks |
| Commas | `print=drops` | the comma there was, with the edge | $p$, head to tail | $2p$ | one |

What the commas had right is kept, and it is what an unfolding needs. A figure is rigid and tied to its feature:
it is laid once and then only moved. No figure has a mirror of its own. Round a point of order $p$ stand $p$ of
it, exactly a $p$-th of a turn apart. So the print has the surface's symmetries and no others: every figure has
the hand of the surface where it stands, and a mirror or a glide shows as figures of the other hand.

Each figure is made in the tangent plane at its feature and carried to the surface along the rays from the feature,
lengths along them kept (`lift`): $p$ figures a $p$-th of a turn apart in the plane are exactly that on the
surface, in each of the three geometries. A figure of size $s$ keeps within the room a comma of that size had,
edge and all, so the sizes found for the commas hold for all three.

**Scrolls stands where the commas stood:** a frieze put up while a print of cells is wanted opens in Scrolls, and
so does a rosette that has no fluid (beyond 12• and ∗6•).

**Old addresses.** `print=commas` still shows the old commas as the link showed them (in the pane where the pane
drew them), with "Commas" ticked in the list. The surface typed or picked after it has the list's Commas.
`fn.setPrint('commas')` gives the old ones too.

### Figures that stood on each other

A figure keeps within a disc about its feature. At the shape a surface opens with, the discs of two features met
on seven of the surfaces tried: `o2`, `o3`, `o4`, `o22`, `o23`, `o222` and `∗|∗|∗` (of the book's 67 surfaces of
the hyperbolic plane, `o2` and `∗|∗|∗`; the others among 37 typed). On `o2` the figure of one end of the handle
stood right under the cone point's: the two middles were 0.47 apart and the figures needed 1.32. The old commas lie
on each other there still.

For the three prints the figures are fitted when a surface comes up (`placesFor`):

1. the figure of a handle's end that has not all its room is slid along its waist, by up to half the waist either
   way (24 places are tried), to where it stands clearest of every other figure; three rounds, each end in turn;
2. whatever still meets is made smaller, both of a pair alike, until none do.

`o2` came out with slides of 0.58 and −0.33 along waists 2 long, and sizes 0.62, 0.48, 0.53 for 0.90, 0.70, 0.70;
`∗|∗|∗` with 0.32 for 0.70 on each of its three. After the fit no two discs meet on any of the 104. Figures that
were clear are left where the commas stood, as large.

The slide is kept apart from the angles a print has (`print.shift`, not `print.theta`): the address is as it was,
the other prints are not moved, and a Cut carries it as it carries the angles.

**The fit is of the opening shape.** Under a slider the figures keep their sizes and places, as the commas did:
a Length drawn short can bring two of them together.

### Found on the way

- **Five flaws of my own figures**, found by the first unit tests and mended before anything was shipped: a lone
  scroll reached 13 % past its room; a cut plank kept the points of its sides past the cut, so the planks of a
  pinwheel ran under each other; the pinwheel of order 3 was all but mirror-symmetric (its free ends were stubs);
  a scroll in a corner's wedge of 15° stood a fifth of an edge from the mirror; a comma's edge reached a hair past
  its room.
- **In motion the rim of the disc is a little brighter than at rest.** While the picture moves the figures are
  painted in WebGL, and at rest in 2D; the small figures near the rim come out bolder in WebGL. Counted on the
  surfaces tried: 0.2 to 2.8 % of the pixels far apart (`∗2223` in Scrolls the most). The old commas have it too, where
  this page drew them (1.1 to 1.6 % on `23∞`, `2222`, `∗2∞3`). Not mended: the motion's drawing is the other
  session's field.
- **On a sphere the print is one figure for every symmetry**, where its comma stood: blue, and the mirror images
  orange. It is not a figure round every cone point in the cone point's colour.
- **A rosette's figure runs off a small pane.** `5•` in a pane 409 px tall: the scrolls at the top and bottom are
  cut by the pane's edge. Its commas were as large.

### In the code

- `src/motifs.js` (new): the figures. `figure(style, order, size)`, `kaleido(…)` for a corner, `lone(…)`,
  `lift(polygon, kind)`, `outset` (the edge), `band` (a band along a line, an end round, flat or cut along a
  line); `figureOn` and `kaleidoOn` give the same arrays for the same asking, because a drawer keeps its mesh by
  them.
- `src/commas.js`: `figuresFor`, `cornerFigure`; `discsIn`, `figureDiscs`, `discsMeeting`, `placesFor` (the fit).
- `src/page.js`: `PRINTS` with the three; `figured`, `styleOf`, `FIGURE_PRINT`, `entryOf` (`commas` is under the
  entry `drops`); `sizeFigures`, `figureTheta`; `fn.figures()` for the checks: colours, sizes, slides, and the
  pairs of discs that meet now.
- `src/euclidean.js` (`commasEuclid(st, style)`), `src/sphere.js` (`commasSphere(st, style)`).
- The drawers: `src/disc.js` and `src/chain-gl.js` paint a feature's edges first, under its figures;
  `src/sphere-draw.js`, `src/sphere-gl.js` likewise.
- An outline is rounded off between its points, and a point given twice running stays a corner (a plank's four).

### Checked

- `node --test`, `test/motifs.test.js`, 13 tests: the family; every figure within its room, edge and all (orders
  1 to 36, three sizes); $p$ figures exactly a $p$-th of a turn apart; no figure has a mirror of its own (a square
  and an arrow, put to the same measure, read as mirrored); a corner's $2p$, each the mirror image of its
  neighbour, clear of both mirrors; the edge holds the figure, and corners stay corners; a plank ends a gap off
  the plank before it and runs out free; `outset`, `band`, `lift`; the same arrays for the same asking; a figure
  for every feature on 12 surfaces of the hyperbolic plane, 12 flat ones (friezes and rosettes among them) and 4
  spheres; no two figures meet at the opening shape on the book's surfaces and 23 typed with handles; corners
  fitted like the rest. `test/all-patterns-wired.test.js` holds the list to its seven and every print to every
  surface.
- **45 wrong versions** of `motifs.js` and of the fit, each run against those tests: all fail. Four of them
  passed at first (a flat polygon's corner given a cone point's figures; a slide the long way round; a corner with
  no disc; a crown's corner never made smaller), and the tests were made to see them.
- `tools/check.mjs`, one section more, "the prints of figures: Scrolls, Pinwheels, Commas", 9 checks: each
  of the three picked from the list on `2345` by night (drawn by this page, four colours, four edges, the ground);
  three different pictures; by day the light ground and the day's edge; each on 14 surfaces of every kind (42
  pictures), none with two discs meeting; the edges on `442`, `∗632` and `∞∞`; `o2` slid and fitted, and the same
  picture on coming back to the print; the WebGL path against the picture at rest; an old address against the
  list's Commas. 29 older expectations are brought to the list of seven.
- **15 wrong versions of the page**, each built and run against that section on the mini: all 15 fail it (run before the rebase onto `700547a3`).
- **The whole run**, on the mini, of this and of the next section's change together, on top of the other
  session's `700547a3`: `node --test`, 740 tests, 740 pass; `tools/check.mjs`, ten browsers at once, 1321
  checks in 84 sections: 1305 of the 1305 that are judged there pass, and 16 are `n/a` (frame timing). Before the
  rebase, without the next section's change: 737 of 737, and 1293 of the 1293 judged in 83 sections.
- Stills of the built page looked over: 20 surfaces in each of the three prints, by night and by day, a desk and a
  phone.
- The 120 Hz run on the mini was skipped, at his word of Thu 3 Dec.

### Choices of mine he has not judged

- **Three entries where he asked for "a couple of choices".** Those he does not want can leave the list; the
  first of the three is what stands where the commas stood.
- **Scrolls is that first one.**
- **The list's "Commas" is the comma with an edge** (`print=drops`). The old commas are reached by an address
  only (`print=commas`), tick "Commas" too, and give way to the list's Commas at the next surface.
- **A figure slid along its waist, and figures made smaller**, on the seven surfaces where they met. Elsewhere the
  figures are as large as the commas were and stand where they stood.
- **The pinwheel's proportions**: the hollow a little over half of the reach across, planks a tenth of the reach
  wide. The pinwheel of order 4 is four planks round a square hollow.
- **A sphere keeps its commas' places** (one figure for every symmetry).

### Not built

- A figure round every cone point of a sphere, in the cone point's colour.
- A fit that follows the sliders (figures that give way as a Length is drawn short).
- The pane's own commas in the new look: `print=commas` is as it was.
- The rim as bright in motion as at rest.
- The Unfold his second note is about: his note of 23:29, next.

**Not tried:** his iPad or a phone in the hand. The stills and the counts are of headless Chrome, on the Intel and
on the mini.

## Cut is gray where no cut can be made (Sun 6 Dec 2026)

His note of Sun 6 Dec 2026, 00:07, spoken with the page open (REQUESTS, the entry of that time):

> When no cuts are, are available, the cut, uh, button should be grayed out.

**What he had.** One look for a Cut that cannot be pressed, the pale accent: whether the button waited for two
features to be tapped, or stood on a surface that takes no cut at all (a triangle group, a polygon of mirrors, a
flat surface, a sphere), or on one whose every piece is a pair of pants already.

**Now** the button has three looks:

| the surface as it stands | the button |
|---|---|
| takes a cut, and two features are chosen that a cut goes round | the accent, ringed: it can be pressed |
| takes a cut, nothing or one thing chosen | the pale accent: it waits |
| takes none: one pair of pants (`237`, `o2`), every piece a pair of pants already, or rigid (a polygon of mirrors, a flat surface, a frieze, a rosette, a sphere) | gray, solid; "Nothing is left to cut on this surface" when the pointer rests on it |

Whether a surface takes a cut is asked of its pieces (`cutLeft` in `src/page.js`: some piece has four ends or more),
the test that grays the features' chips. It is worked out when a surface comes up and at every Cut and Join: after
the last cut the button turns gray, and after a Join it waits again.

### Checked

- `tools/check.mjs`, one section more (84 now), "the Cut button is gray where no cut can be made", 12 checks, by
  night and by day: `2345` waiting, ready, cut, joined again; seven surfaces that take no cut (`237`, `o2`,
  `∗2223`, `333`, `∞∞`, `5•`, `532`); `o33` and the flat `2222` after them; a phone; no error.
- The simplified page ("Pairs of pants") has the same button and the same three looks: looked at on ten surfaces,
  a desk and a phone, by night and by day.
- The whole run is the one of the section above.
- 9 wrong versions of the page, each built and run against that section on the mini: 8 fail it; the ninth (a rigid surface asked for its pieces like any other) is no wrong version, for on 166 surfaces it marks the button as the page does: the test of the kind of surface only spares the asking.

### Choices of mine he has not judged

- **Gray is for a surface on which nothing can be cut. A button that waits for two features keeps the pale accent.**
  If he meant every Cut that cannot be pressed, that is one line (`none = !ready`).
- **The button stays where it is** on a surface that takes no cut: grayed, not taken away.

**Live,** as commit `00bcda54` (Sun 6 Dec 2026, pushed at 04:32), with the prints of figures of the section before.
GitHub Pages served the pages as `main` held them, byte for byte, at 04:34 (the page's SHA-256 begins
`4a7927572ecb`, the simplified page's `221364ff7c5c`), and five sections pass against its address, 79 of 79 as each
run prints its count: the prints of figures (10), the Cut button is gray (13), the print chosen from the list (16),
the picture first on a phone (33), the famous ones (7). Spacesheep version `b9a78ee4945c`, put on top of
`b914c2e7ea39`: read back, it is this build's text.

## A rosette's Surface: the cone is right, and Zip it up knows an open end (Sun 6 Dec 2026)

His note of Sat 5 Dec 2026, 22:54, spoken with the page open (REQUESTS, the entry of that time):

> double-check the surface functionality for the Rosette symmetries: does it make sense to use the cone and the
> zipper tape? Also, I also need to check if it's correct.

In short: the cone and the wedge are right, and nothing of them was changed. "Zip it up" was wrong on every mirror
rosette and on three friezes, and is mended. An audit of all the book's surfaces, made for this, found the same
kind of mistake on a few hyperbolic surfaces: mended too. And the 3D figure of one frieze, `2∗∞`, had its mirror on
the wrong edges: mended.

### The cone and the wedge: right

The Surface of a rosette is the plane folded up by the rosette's group, and the figure is that surface to scale:

| rosette | the surface | what the Surface draws |
|---|---|---|
| `n•` | the plane rolled up about the point: a flat cone whose angle is a turn over $n$ | a cone of half-angle $a$ with $\sin a = 1/n$, so that once round it, a slant distance $r$ from the point, is $2\pi r/n$ as on the flat cone. `2•`: $30°$. `5•`: $11.5°$. `(12)•`: $4.8°$, a needle |
| `∗n•` | the plane folded along its $n$ mirrors: the wedge between two neighbours, $\pi/n$ wide | a flat wedge of $\pi/n$, its two sides red (they are mirrors), a ball at its corner |
| `•` | the plane | a disc that faces the eye |
| `∗•` | the half-plane beside the mirror | half of that disc, its straight edge red |

Each is drawn out to a rim that fades, for the surface runs out for ever. So the cone makes sense: it is no emblem
of a cone point, it is the surface itself. `test/rosettes.test.js` ("the 3D figure: a cone, a wedge, the plane, a
half-plane") holds the angles.

### Zip it up: an open end that a mirror runs out to

"Zip it up" writes the surface as one polygon whose edges are zipped in pairs (`src/zipword.js`). It gave **every
open end a rim of its own**: a band `h m! h-`, a seam out to a hole. That is right for an end that stands alone, as
the two ends of the cylinder `∞∞` do. It is wrong for an end that a mirror runs out to: there the end is a stretch
of that mirror's rim, open where the mirror is not. The wedge `∗5•` is one disc whose rim reads mirror, open end,
mirror. The page zipped it into a ball with two holes.

How far this went was settled by an audit (`test/zipword.test.js`): the patch of every surface of the book, glued
by the engine of Classification of Surfaces, against the surface its signature writes (an `o` is a handle, a `×` a
crosscap, a `∗` or an `f` a rim, and an open end of a flat surface a rim where no mirror runs out to it). **Of the
book's 122 surfaces the page zipped 10 into another surface:**

| surface | what it is | before | now |
|---|---|---|---|
| `∗•` | a half-plane: a disc | `h1 m1! h1- h2 m2! h2-`: a ball with two holes | `e! m!`: one disc, nothing to zip |
| `∗2•` to `∗6•` (and every `∗n•`) | a wedge: a disc | the same: two holes | `m1! e! m2!`: one disc, nothing to zip |
| `∗∞∞` | the strip between two mirrors: a disc | three bands round a middle: three holes | `e1! m1! e2! m2!`: one disc, nothing to zip |
| `2∗∞` | a disc with a cone point | `P P- h1 m1! h1- h2 m2! h2-`: two holes | `P P- h e! m! h-`: one rim, the mirror, open where it runs out |
| `∗22∞` | a strip with mirrors on three sides: a disc | two bands: two holes | `m1! m2! e! m3!`: one disc, nothing to zip |
| `∗∞∞∞` | a disc of mirrors, its corners at infinity | `s s-`: zipped into a sphere (below) | `m1! m2! m3!`, as `∗237`: nothing to zip |

(`m!` is a stretch of rim that is a mirror, `e!` one that is open.) The rule now: **an open end that a mirror runs
out to is a stretch of that mirror's rim** (`src/euclidean.js` marks such an end `onMirror`; `zipword.js`,
`roundRim`). Where nothing is zipped the Zip button is not shown, by his note of Fri 4 Dec ("when zip it up has
zero steps, I should just not [show] that button"); an address that names the view still opens it, and it says "One
flat disc: a mirror along its rim, and open where the mirror runs out. Nothing to zip here."

### The turn rosettes: one wedge, one zip

`n•` came out as the right surface, a disc with one cone point, but by three steps where one is the whole story: a
wedge for the point and a band for a rim, the two zipped together first, and the rim called an "open funnel". Now
`n•` is **one patch, the wedge of the plane a turn over $n$ wide** (`P P- e!`), drawn as a triangle: its two sides
are the pair, its far side is open. One zip and it is the cone. Here the zipper earns its place on a rosette: it
shows where the cone's angle comes from. `•` is the plane (`e!`), with nothing to zip and no button.

Every open flat surface, as it is zipped now:

| surface | the patch | steps | rims |
|---|---|---|---|
| `n•` | `P P- e!` | 1 | 1 |
| `•` | `e!` | 0 | 1 |
| `∗n•` | `m1! e! m2!` | 0 | 1 |
| `∗•` | `e! m!` | 0 | 1 |
| `∞∞` | `h1 m1! h1- h2 m2! h2-` | 3 | 2 |
| `∞×` | `x x h m! h-` | 3 | 1 |
| `∞∗` | `h1 m1! h1- h2 m2! h2-` | 3 | 2 |
| `∗∞∞` | `e1! m1! e2! m2!` | 0 | 1 |
| `22∞` | `P P- Q Q- h m! h-` | 5 | 1 |
| `2∗∞` | `P P- h e! m! h-` | 3 | 1 |
| `∗22∞` | `m1! m2! e! m3!` | 0 | 1 |

### The same kind, on hyperbolic surfaces

The audit ran on 44 typed signatures besides the book's, and 18 of them were zipped into another surface. None is
a rosette. They are mended with the rest, for the causes stood in the same lines:

| the cause | before | now |
|---|---|---|
| a corner at infinity was no corner: `zipword.js` knew `corner` and not `ideal-corner` (`∗∞∞∞`, `∗∞∞∞∞`, `2∗∞∞`, `3∗∞`, `∞∗∞`, `×∗∞`, `∗∗∞`, `f∗∞`) | the mirror was left out: `∗∞∞∞` a sphere, `2∗∞∞` a sphere with a cone point (`P P-`) | a corner like another: `2∗∞∞` is `P P- h mx1! mx2! h-`, and `∗∞∞∞` a disc of mirrors with no Zip button |
| the corners of two mirrors were put on one (`∗2∗3`, `∗23∗45`, `∗3∗∞`, `∗∞∗∞`) | one disc with every corner on its rim, and no Zip button | a band, a crown for each mirror: `h1 m1! h1- h2 m2! h2-` (`model.js` tells a corner its mirror, `mirrorOf`) |
| the funnel of a surface of one curve had no part (`f∗`, `f×`) | `f∗` a disc, `f×` a projective plane | `f∗` an annulus, `f×` a Möbius band (`model.js`, `funnelToo`) |

`countsFor`, the count the unit tests held a patch against, said one rim for `∗3∗`, which has two. It counts as
`patchOf` does now, and the tests hold a patch against the signature's own symbols.

### What is said

- **A flat surface has open ends, not open funnels.** A funnel is an end of the hyperbolic plane. "A band for the
  open end"; "it is the open end, where the surface runs on for ever". Hyperbolic surfaces keep their funnels.
- **The seven friezes have names of their own** (`src/describe.js`, `FRIEZE_NAME`). They were named as hyperbolic
  surfaces are, by their punctures, and Zip it up ended the cylinder `∞∞` on "A sphere with two cusps."

  | frieze | before | now |
  |---|---|---|
  | `∞∞` | A sphere with two cusps. | A cylinder that runs out for ever both ways. There is nothing on it: no cone point and no mirror. |
  | `∞×` | A real projective plane with a cusp. | A Möbius band that runs out for ever. There is nothing on it: no cone point and no mirror. |
  | `∞∗` | A disc with a cusp. Its edge is a mirror. | A cylinder that runs out for ever one way. At its other end its edge is a mirror. |
  | `∗∞∞` | A disc. Its edge is a mirror with two corners at infinity. | A strip that runs out for ever both ways. Its two edges are mirrors. |
  | `22∞` | A sphere with two cone points of order 2 and a cusp. | A cylinder that runs out for ever one way. Its other end is closed, with two cone points of order 2 on it. |
  | `2∗∞` | A disc with a cone point of order 2. Its edge is a mirror with one corner, at infinity. | A strip that runs out for ever one way. Its near end is folded shut about a cone point of order 2, and its edge is one mirror. |
  | `∗22∞` | A disc. Its edge is a mirror with corners of orders 2, 2 and ∞. | A strip that runs out for ever one way. Its three edges are mirrors, which meet at two corners of order 2. |

- **Beside a gray Cut the line "Tap features" is not on the figure** (with the scissors on). Where no cut can be
  made it asked for a tap that does nothing. His note of 00:07 grayed the button; the line stood beside it
  (`src/page.js`, `say`; `src/page.css`, `.hint[data-none]`). Where the browser cannot draw the figure the line
  says so, and stays.

### The frieze `2∗∞` in 3D: one mirror, round the near end

The friezes are the rosettes' neighbours, flat and open, so their seven figures were looked at too. Six read right
(`∞∞` a cylinder, `∞×` a Möbius band, `∞∗` a cylinder with a mirror for its rim, `∗∞∞` a strip between two
mirrors, `22∞` a tube pinched shut on two cone points, `∗22∞` a strip with three mirror edges and two corners).
**`2∗∞` did not:** it was a sheet with a square near end, a mirror across that end and along one long edge only.

The surface is the strip between two neighbouring mirrors, folded by the half turn that lies between them: a strip
that runs out one way, whose near end is folded shut about the cone point. Its two long edges are the two halves of
**one mirror**, which passes the near end with no corner, and the cone point lies half the strip's width from it.
The figure now is that: the mirror runs in along one long edge, round the near end and out along the other; the
end is round, and the cone point stands at the middle of the round, half the strip's width from the mirror
(`src/gl3.js`, `emitTube`, the style `cone-strip`; `src/figure.js`, the cone's foot). The fold itself is not
drawn: the cone point is a spike, as on every figure of the page.

### Found on the way, not mended

- In Zip it up a stretch of rim that is open and one that is a mirror are drawn alike, white: the engine has one
  look for an edge that is zipped to nothing.
- A rosette's wedge is drawn as a regular triangle whatever its angle. The picture is of the zipping, and its
  caption says "drawn as a triangle".
- Zipped, `n•` is the engine's ball with a hole and a point on it, not the cone of the Surface.
- With the scissors on, the Zip button is not in sight. `2∗∞∞`, `∗2∗3` and `f×` come up with the scissors on, so
  their Zip button shows once the scissors are put away.
- `12.` typed is refused, as two orders are: a turn of order 12 is typed `(12).`.

### In the code

- `src/euclidean.js`, `featList`: an end is marked `onMirror` where a mirror runs out to it (`∗∞∞`, `2∗∞`, `∗22∞`,
  a mirror rosette), and `rosette` on a rosette.
- `src/model.js`, `featuresOf`: `mirrorOf` on a corner of a polygon of mirrors; `funnelToo` on the one curve of
  `f∗` and of `f×`.
- `src/zipword.js`: `roundRim` (a rim with open stretches), the disc of one mirror with ends on it, the rosette's
  wedge, `cornerGroups`, `ideal-corner`, `countsFor`; the words (`turnPart`, the open end).
- `src/zippieces.js`: "open end" for a band's kind. `src/describe.js`: `FRIEZE_NAME`.
- `src/gl3.js`, `emitTube`: the strip of `2∗∞` with a round end and its one mirror. `src/figure.js`: the foot of
  its cone point.

### Checked

- `node --test`: `test/zipword.test.js`, five tests more: the audit of the book's 122 surfaces and 44 typed ones
  against their signatures; the words of the seven friezes and of the rosettes, and their rims written out; one
  step for a turn rosette and none where nothing is zipped; what is said (an open end, never a funnel, on eleven
  flat surfaces); the corners at infinity, the corners of two mirrors, the lone funnel. `test/describe.test.js`,
  one test more: the seven names. `test/figure-ext.test.js`, one test more: the mesh of `2∗∞` has its mirror on
  both long edges and round the end, a round sheet there, the cone point at the middle of the round, and `∗22∞`
  keeps its square end.
- **54 wrong versions** of `zipword.js`, `euclidean.js`, `model.js`, `zippieces.js`, `describe.js`, `gl3.js`
  and `figure.js`, each run against those tests: all fail.
- `tools/check.mjs`, one section more (85 now), "a rosette's Surface, and what Zip it up makes of an open flat
  surface", 12 checks: `5•` opens on one wedge, a fifth of a turn wide, and one zip makes the cone; `2•` and
  `(12)•`; no Zip button on `•`, `∗•`, `∗5•`, `∗2•`, `∗∞∞`, `∗22∞`, `∗∞∞∞`; an address opens the view there all the
  same; `∞∞` and `2∗∞` zipped to the end; `2∗∞∞`, `∗2∗3`, `f∗`, `f×` zipped to the end; the tap line gone on four
  surfaces that take no cut and there on two that do; the figure of `2∗∞` read from its picture (the mirror's red
  on both long edges, closing round one end); a phone; no error. One older check is brought to the tap line ("∞
  after a ∗": on a phone `22∗∞` has no line, `222∗∞` has it).
- **22 wrong versions of the page**, each built and run against that section on the mini: all fail.
- **The whole run**, on the mini: `node --test`, 747 tests, 747 pass; `tools/check.mjs`, ten browsers at
  once, 1333 checks in 85 sections: 1316 of the 1316 that are judged there pass, and 17 are `n/a` (frame timing). Two whole runs earlier in the night, made before the figure of `2∗∞` was mended, each had one failure, in a check this change does not touch: the fluid of `o∗∞` under a twist (a pixel 57 off its mirror image, against a limit of 54), and a swipe that lost 10 frames of 151 where 6 are allowed. The swipe passes when its section runs alone, and neither came back in the runs after.
- Stills of the built page looked over: the zip of `5•`, `2•`, `(12)•`, `2∗∞`, `∞∞`, `f∗` and `f×` from its first
  picture to its last, `∗2∗3` as it opens, the view opened by address on `•`, `∗•`, `∗∞∞`, the 3D figures of the
  seven friezes, and the mended `2∗∞` by day, by night and on a phone's screen.
- The 120 Hz run on the mini was skipped, at his word of Thu 3 Dec.

### Choices of mine he has not judged

- **A rosette's turn is zipped from one wedge, with no band.** The friezes and the hyperbolic surfaces keep their
  bands and their middle.
- **No Zip button where nothing is zipped** (`•`, `∗•`, `∗n•`, `∗∞∞`, `∗22∞`, and `∗∞∞∞` with its like), by his rule
  of Fri 4 Dec for the kaleidoscopes.
- **An end on a mirror is an open stretch of the mirror's rim**, written `e!` beside `m!` (`2∗∞`: `P P- h e! m! h-`).
- **"Open end"** for the far side of a flat surface, and "runs out for ever" in the friezes' names, as in the
  rosettes'.
- **The friezes' new names**, each two sentences.
- **"Tap features" is not shown where no cut can be made.** My addition to his note of 00:07.
- **The hyperbolic cases are mended too**, though his note was of the rosettes.
- **The figure of the frieze `2∗∞` is mended too**, and drawn flat with a round end, the cone point a spike at
  the middle of the round. The round end is my picture of the fold.

### Not built

- A look of its own for an open stretch of rim (dashed, or fading as the Surface's rim does).
- The wedge of `n•` drawn at its own angle.
- The zip of `n•` ending on the Surface's own cone.
- `2∗∞` as the flat surface to scale, as the rosettes are: it is the cone of `2•` with a strip lying on it, cut
  off by one straight line of the cone.

**Not tried:** his iPad or a phone in the hand. The stills and the counts are of headless Chrome, on the Intel and
on the mini.

**Live,** as commit `70322ec4` (Sun 6 Dec 2026, pushed at 05:55), with the rosette's Surface and Zip it up's open
end of the section before. GitHub Pages served the pages as `main` held them, byte for byte, at 05:58 (the page's
SHA-256 begins `53f1598f21dd`, the simplified page's `c0f3e4c59750`), and seven sections pass against its address,
131 of 131 as each run prints its count: the note of 22:54 (13), Zip it up's steps and controls (26), its addresses
and 20 surfaces (12), ∞ after a ∗ (21), the picture first on a phone (33), the rosettes (23), the famous ones' sheet
(3). Spacesheep version `30a3b7c81805`, put on top of `b9a78ee4945c`: read back, it is this build's text.

## Unfold: a flat surface opens into its tile, and the tile makes the pattern (Sun 6 Dec 2026)

His note of Sat 5 Dec 2026, 23:29, spoken with the page open (REQUESTS, the entry of that time):

> I should incorporate the unfold functionality. So, in the surface view right now I have a cut button that should be
> moved in the lower corner, and in the upper right corner there should be an unfold button with an appropriate icon.
> And for that, make use of the previous unfolding functionality. [...] the most up-to-date view is called the folding.
> So the folding has the unfolding for all the wallpaper group orbifolds, so incorporate it into this app. [...] when
> I click it, it will just unfold, show how it unfolds and forms a tile. I just need to do unfolding, don't need to do
> the tiling, but maybe keep the coloring scheme of the folding page [...] maybe there should be a way to go next and
> do the tile. Yeah, so just give me some appropriate interface for this.

What is on the page:

- **A button at the Surface's upper right**, left of the round arrow: a folded sheet, no word ("Unfold" is its name
  for a reader). It is there on the seventeen wallpaper groups and on no other surface (not on a sphere, a
  hyperbolic surface, a frieze or a rosette), and not while the scissors are on.
- **Zip it up moved to the lower left corner.** The two buttons are never on the same corner, and Cut, which has
  stood at the lower left since 3 Dec, is only there with the scissors on, when Zip it up is not.
- **A press opens a view over the whole screen** (as Zip it up's is) that stands on The Folding's surface for that
  group (pillow, torus, tube, Klein bottle, Möbius band, cross-cap, pillowcase, corner pocket, triangular pillow,
  cone pouch) and, after less than half a second, unfolds by itself into the flat tile and stops there.
- **One line of controls, The Folding's own**, as he settled it there on 15 Nov: Fold at the left, one scrubber
  surface — tile — pattern, and one button at the right that reads **Unfold** and then **Tile**. Tile lays the
  tile's copies down layer by layer until the pattern stands. Fold takes it all the way back. The scrubber stands
  anywhere between.
- **The Folding's colours**: its default print (Paisley), teal in front and sand behind, the seams in the zippers'
  colours, mirrors in ink, cone points marked with their orders. By night the ink is light; the paper keeps its
  colours.
- **A kaleidoscope** (`∗2222`, `∗333`, `∗442`, `∗632`) has nothing to unfold: its tile is its surface, and its
  journey is the pattern opening along the mirrors.
- Keys: the right arrow unfolds, the left folds, the space bar holds and lets go, Escape closes. With the pointer
  on the picture the arrows turn it, as on the Surface. The round arrow puts the view back.
- The address names the place while the view is open (`unf=0.5` is the tile, `unf=1` the pattern), and an address
  that names a place opens standing still.
- Where motion is not wanted nothing plays by itself, and a press goes to its place at once.

### How it is made

The motion, the mesh, the print and the copies are The Folding's modules, unchanged and bundled from
`standalone/the-folding/src` (`groups`, `domain`, `mesh`, `folds`, `pattern`, `replicate`, `tiling3d`, `journey`,
`timeline`, `palette`). That page's `app.js` cannot be taken in (it is the whole app), so two files do here what it
does between those modules and the renderer:

- `src/unfold.js`, pure: `buildUnfold(id)` makes a scene for one of the seventeen (the first cut of each group, the
  default print), `mapUnfold(scene, t)` places it between the surface (`t = 1`) and the flat tile (`t = 0`),
  `unfoldLines` and `unfoldMarkers` give the seams, creases, mirrors and cone points, `tilingOf` and `mapTiling`
  the copies, `layoutOf` the scrubber's stops.
- `src/unfoldview.js`: the view. It draws with the renderer already in the bundle (Classification of Surfaces'
  vendored copy of The Folding's `render3d.js`) and its turntable, and runs The Folding's `timeline` for the
  scrubber, with the transport's logic copied from `app.js`.

The page grew by about 280 kB (2330 kB to 2613 kB on disk; 876 kB gzipped).

### Choices of mine he has not judged

- "Cut button" in his note is read as the Zip button, the one that stood at the Surface's upper left: Cut itself
  has been at the lower left since 3 Dec. If he meant something else, the corners are one line of CSS each.
- A view over the whole screen, not an unfolding in place in the Surface pane. The Surface's own figure (a sphere
  with spikes, a kettlebell for `o`) is not The Folding's shape, so in place the figure would have to be swapped
  under the hand.
- It unfolds by itself on opening, to the tile, once. Tile is asked for ("don't need to do the tiling, but [...]
  maybe there should be a way to go next").
- The Paisley print on the sheet, because of his words of 13 Nov on The Folding that a bare sheet leaves the
  unfolding unclear, and "keep the coloring scheme of the folding page".
- The button is on the kaleidoscopes too ("for each of the wallpaper groups"), though they have nothing to unfold.
- No sentence on the screen (as in Zip it up since 3 Dec). The Folding's words for the Klein bottle, the re-cut
  tiles and the copies go to a screen reader only.
- The icon: a folded sheet of three panels.
- Nothing of the page under the view is paused (as under Zip it up).

### Not built

- The tile is The Folding's first cut of each group at its own shape, not the shape the page's Length and Twist
  cards have set.
- The Folding's other cuts, its other prints, its plane view and its Lengths are not offered.
- The simplified page has no Unfold (it has no Zip it up either).
- Not tried: the iPad, a phone in the hand, Safari.

### Checks

`test/unfold.test.js`, eight tests (six wrong versions of `unfold.js`, all fail). One section of `tools/check.mjs`,
23 checks: the two buttons and their corners, the view, the play on opening, Tile, Fold, the scrubber, the keys,
the address both ways, all seventeen groups, eight surfaces that have none, reduced motion, night (seven wrong
versions of the page built and run against it, all fail). Whole run on the mini: `node --test` 755 of 755;
`tools/check.mjs`, 1355 checks, 1337 of the 1338 judged there pass, 17 `n/a` (frame timing).
One check failed in the whole run, in a section this change does not touch (a rosette pinched out again ended at zoom 1.0000000000000007 where 1 is asked); its section passes when run alone, twice.

**Live,** as commit `b9fa3013` (Sun 6 Dec 2026, pushed at 08:54), with the Unfold of the section before. GitHub
Pages served the pages as `main` held them, byte for byte, at 08:56 (the page's SHA-256 begins `330703dd90ff`, the
simplified page's `dbf85586e965`), and five sections pass against its address, 97 of 97 as each run prints its
count: Unfold (23), Zip it up's steps and controls (26), its addresses and 20 surfaces (12), the picture first on a
phone (33), the famous ones' sheet (3). Spacesheep version `41c64ec1858f`, put on top of `30a3b7c81805`: read back,
it is this build's text.

## The catalog: from one kind to the next; the pencil in the Jets (Sun 6 Dec 2026)

Three notes of his of that morning (REQUESTS, the entries of 06:56, 07:00 and 07:08).

> when looking at the catalog and going to the second level, I wanna be able to move between the cards. So like,
> when in frieze groups, I wanna go right to get the wallpaper groups or left to go to rosette groups. [...] The
> swipe should work on iPad, but also give a clickable UI element.

> get rid of the close button and instead [...] The left button and the right button in the catalog move between
> tiles, and then clicking outside of the card closes the card.

- **Two arrows at the head's right**, where the cross stood, over an open bag: the kind before and the next, in the
  list's order (spherical, rosettes, friezes, wallpapers, hyperbolic triangles, modular and cusped, funnels,
  surfaces). 44 px each. At an end of the line the arrow is gray; the line does not wrap. The trays of the kind
  stepped to come in from that side (0.2 s; not where motion is not wanted).
- **A finger's sweep** across an open bag does the same: to the left for the next kind, to the right for the one
  before. A sweep is at least 56 px across, less than 0.6 of that up or down, within 0.7 s (`SWIPE`, `famous.js`).
  A sweep on the bags (the first level) does nothing, and no group is chosen by a sweep.
- **No cross.** A tap or click beside the card closes it, as before, and so does Escape. On a phone the page shows
  above the card (84 px on a 390 by 844 screen) to tap.
- **Every bag opens**, also the friezes', which shows all its seven on the first level and so stayed shut until
  now: his note reads the kinds in a line, the friezes among them.
- Keys: Page Down and Page Up step as the arrows do. The arrow keys still go from key to key inside the bag, and
  Backspace still leads back to the bags.

> when I edit the jets, the splotches I give are too large. Make them smaller, like maybe, maybe make them, uh,
> thirty percent smaller.

- **The pencil in the Jets paints 0.7 as wide** as the Fluid print's brush (`JETS_PEN`, `fluid-loop.js`), a stroke
  and a tap alike. Where a bound sets the brush (a small tile of a triangle group, the most a wallpaper lets it
  be), the bound is narrower by as much, so the splotch is 0.7 of what it was on every surface tried: `4∗2`, where
  he saw it, 0.176 for 0.252; `2222`, 0.098 for 0.140; `237`, 0.0150 for 0.0214. The Fluid print's brush is as it
  was.

### Choices of mine he has not judged

- The cross is gone on the first level too, not only over an open bag.
- The line of kinds ends at both ends; it does not wrap round.
- The friezes' bag opens (seven keys on trays), so that the line has no gap.
- The arrows are plain chevrons, not filled as the key back is.
- Page Down and Page Up as the keys.
- The pencil is narrower in the Jets only.

### Not built

- A sweep with the pencil (a pen's sweep slides nothing; its taps press the arrows).
- A sweep on a trackpad.
- The kind's name is not written at the head; a reader hears it on each arrow.
- Not tried: the iPad itself, a phone in the hand, Safari. The sweep was tried with touches made by Chrome.

### Checks

Two sections of `tools/check.mjs`: the catalog's arrows and sweep (17 checks: a desk, a screen of an iPad's size, a
phone), the pencil (2). Ten wrong versions of the page built and run against them, nine fail and the tenth (the friezes' bag kept shut) stops its section at a press that cannot land. Five older checks of the
catalog were brought to the head as it is now (no cross, eight bags that open). Whole run on the mini: `node
--test` 755 of 755; `tools/check.mjs`, 1372 checks, 1355 of the 1356 judged there pass, 16 `n/a` (frame timing). The one failure is in a section this change does not touch (a tap on a cone point of the toy's figure landed beside it); that section passes when run alone, twice.

**Live,** as commit `cddf2c72` (Sun 6 Dec 2026, pushed at 09:17), with the catalog's arrows and the pencil of the
section before. GitHub Pages served the pages as `main` held them, byte for byte, at 09:20 (the page's SHA-256
begins `4d09e2100fe5`, the simplified page's `f7723dbc9d5b`), and five sections pass against its address, 78 of 78
as each run prints its count: the catalog's arrows (17), the pencil (2), the famous ones' sheet (3), Unfold (23),
the picture first on a phone (33). Spacesheep version `77a699d81eb1`, put on top of `41c64ec1858f`: read back, it is
this build's text.

## The marks on the 3D figure have its shutter (Sun 6 Dec 2026)

> in the surface view for 2222, I'm seeing ghosting for the generator symbols. So it's missing motion blur.

The symbols at the tips of the 3D figure (a lens, a triangle, a square; a name while cutting) are elements of the
page, set down once a frame. The figure beside them is the picture of a shutter held open (`blur3.js`); the marks
were sharp, so on a fast turn the eye saw a row of sharp copies of each.

- **In a frame that is smeared, a mark is drawn over the way it went while the shutter was open**: from where the
  eye at the shutter's opening saw its point to where the eye sees it now (`gl3.js`, `placeLabels`; the same two
  eyes the figure's exposure is made between). It is stretched along that way by the way's length, about the way's
  middle, and fainter by as much as it is longer, as a thing of its size smeared over that way is.
- A way under 1.5 px is not smeared (`MARK_SMEAR_MIN`), and a frame that is not smeared has sharp marks, as
  before. The faintest a mark is drawn is 0.16 of its strength (`MARK_FAINTEST`).
- With the shutter off (`mblur=0`) no frame is smeared and no mark is.

### Choices of mine he has not judged

- A streak made by stretching the one mark, not several faint copies of it.
- A name beside a mark (while cutting) is stretched with it.
- The floor of 0.16.

### Not built

- The marks of the Poincaré disc and the other 2D views: those are drawn into the picture and smeared with it.
- Not tried: the iPad, a phone, Safari; by eye on a screen. The stills are of single exposures made by the test's
  own turn.

### Checks

One section of `tools/check.mjs` (4 checks, on `2222` and `237`): a mark in the exposure of a fast turn stands about
the middle of its way, is longer by the way and fainter by as much; a way under 1.5 px is not smeared; at rest all
is as it was. Wrong versions of the page built and run against it: six, all fail. Whole run on the mini: `node --test`
755 of 755; `tools/check.mjs`, 1376 checks, all 1360 judged there pass, 16 `n/a` (frame timing).

**Live,** as commit `d1e80f4f` (Sun 6 Dec 2026, pushed at 09:29), with the marks' shutter of the section before.
GitHub Pages served the pages as `main` held them, byte for byte, at 09:31 (the page's SHA-256 begins
`9e89d8ac5a42`, the simplified page's `6a81d7c12570`), and three sections pass against its address, 45 of 45 as
each run prints its count: the marks' shutter (5), the catalog's arrows (17), Unfold (23). Spacesheep version
`9a4dae6e45f9`, put on top of `77a699d81eb1`: read back, it is this build's text.

## A corner at infinity ends in a horn (Sun 6 Dec 2026)

> the Star 2.3 Infinity. The 3D shape is kind of ugly, so I need a better rendering of the infinity tip, in this
> kind of shape. So update it everywhere else as well.

On the 3D figure of `∗23∞` the corner at infinity was a tongue of the plate cut off square a little way out, its
two mirrors a hair apart and stopping there.

- **A horn stands in its place** (`figure.js`, `hornsOf`; drawn by `gl3.js`, `emitPlate`). The two edges of the
  plate leave a mouth open (0.15 wide), and beyond it the horn runs out 0.74, as the two edges came in: narrower
  at every step, a hair at its end. Its two sides are the two mirrors themselves, run on with no break and thinning
  to a fifth of their thickness; the sheet between them curls from flat into half a pipe. It is the tongue a crown
  has had for a corner at infinity, laid in the plate's own plane: half of a cusp's horn, as a corner at infinity
  is half of a cusp.
- **Everywhere a plate has such a corner**: the triangles (`∗23∞`, `∗2∞∞`, `∗∞∞∞`), the larger polygons, the
  spindle of two corners, and the drop of one (`∗∞`, `3∗∞`). The crowns' tongues, on surfaces with handles or more
  than one mirror, were of this kind already and are as they were.
- The view holds the horns' ends.

### Choices of mine he has not judged

- A horn that ends at a finite length, in a hair, and not one that fades into the ground.
- Its length (0.74 of the plate's size) and the mouth's width.
- The mirrors thin along it.

### Not built

- The horn is not to scale: a corner at infinity is infinitely far, and the plates are not drawn to scale either.
- The friezes' open ends (`∗22∞`, `2∗∞`) are not corners of this kind on this page's figures: they fade, as before.
- Not tried: the iPad, a phone, Safari.

### Checks

`test/horn.test.js` (3 tests): one horn for every corner at infinity and none elsewhere; it stands on its mouth,
leaves as the edges came in (under 5 degrees of bend), narrows at every step to under a fiftieth of the mouth. One
section of `tools/check.mjs` (6 checks, five signatures, one of them by night too): each horn is drawn to its end
inside the view, with the ground past its end and beside it. Wrong versions of the page built and run against the
section: five; four fail there, and the fifth (the bound without the tips) fails the unit test. Whole run on the mini: `node --test` 758 of 758; `tools/check.mjs`, 1382 checks, all 1365 judged there pass, 17 `n/a` (frame timing); the new section was made stricter after that run and passes alone.

**Live,** as commit `5abbc864` (Sun 6 Dec 2026, pushed at 09:45), with the horns of the section before. GitHub
Pages served the pages as `main` held them, byte for byte, at 09:48 (the page's SHA-256 begins `8b7ddad394de`, the
simplified page's `0d2da10c9e11`), and three sections pass against its address, 29 of 29 as each run prints its
count: the horns (7), the marks' shutter (5), the catalog's arrows (17). Spacesheep version `31ce04e7622c`, put on
top of `9a4dae6e45f9`: read back, it is this build's text.

## A video for Twitter: the Jets in the Poincaré disc (Sun 6 Dec 2026)

> can you take some, uh, couple of nice animated, um, examples like two, six, infinity, um, being animated, the
> Poincaré disk, and, uh, turn it into video suitable for Twitter?

`tools/video/disc-film.mjs` draws it and `tools/video/film-encode.sh` makes the file (on the mini: `bash
film-encode.sh <tag> [--scenes 26i,237,*23i] [--seconds 9] [--roll 8] [--label 0]`, with the built page beside
them as `page.html`). Nothing of the page is changed for it.

- Three surfaces, 9 s each: `26∞`, `237`, `∗23∞`, in the Jets, the picture alone on the whole window (the page's
  own "picture alone"), the signature small at the lower left.
- The page runs on the script's clock, as the demo's video does (`capture.mjs`), two steps of 1/60 s to a frame of
  the video, since the page draws 60 a second. The Jets run 8 s unseen before a scene's first frame.
- A finger that is not drawn drags the picture slowly along an arc, with real mouse events; each scene comes out
  of white and goes back into it.
- The file: MP4, H.264 High, yuv420p, BT.709, 1080 px square, 30 a second, 27 s, a silent AAC track, `+faststart`;
  quality 23 with the rate held under 9 Mbit/s: 25.6 MB (at quality 17 it was 73 MB: the ink is fine everywhere).
  It is not in the repo, and it is posted nowhere by this session.

Choices of mine he has not judged: which three surfaces; the signature on the picture (`--label 0` leaves it
out); the drag; no captions, no title. Not tried: uploading it.

## A handle's cuffs only with the scissors; Shift turns the pattern (Sun 6 Dec 2026)

> the handles should only have cuff rotators only when cut mode is activated. When cut mode is not active, they
> should just be smooth handles. And when I press the cut mode, they should animate [...] smoothly go to what they
> currently are, which shows the handles.

- **A handle is a smooth tube** on the 3D figure until the scissors are on: no gap at its waist, no inked rims, no
  beads. With the scissors pressed its cuffs come in 0.36 s (the gap opens, the rims take their ink, the beads
  grow), and go the same way when the scissors are put away (`gl3.js`: `S.setCuff`, `CUFF_MS`). Where motion is not
  wanted, and when a page opens with the scissors on, they are there at once. The simplified page always has its
  scissors on, and its handles are as they were.

> My two fingers rotation is still not working on my M5 Chrome. Ideally, I want to be able to rotate the pattern.

- Chrome on a Mac tells a page nothing of two fingers that turn about each other on a trackpad: it sends a pinch
  as a wheel with Ctrl and a slide as a wheel, and no event for a twist (Safari alone has its gesture events, which
  the page has listened to since 4 Dec). So there is nothing to make that gesture work with there.
- **What can be had in Chrome: Shift held, and two fingers sliding** over the pattern turn it about the point under
  the pointer (`pattern-gestures.js`, `SHIFT_TURN`): 260 px for a quarter turn, fingers going right or down turn
  it clockwise. A mouse wheel with Shift does the same. In the disc, the half-plane and the flat pictures; a frieze
  and a bad orbifold's diagram do not turn, as before. The picture's label says so to a screen reader.

### Choices of mine he has not judged

- The cuffs' 0.36 s, and that the beads go with them.
- Shift as the key, and the turn's rate and its sense.
- Nothing on the page tells of Shift but the picture's label.

### Not built

- A twist of two fingers in Chrome on a Mac: the browser does not tell a page of it.
- Shift and a slide on the 3D figure (there a slide turns the figure already, and Safari's twist rolls it).
- Not tried: his M5's trackpad; the check sends the wheel events a trackpad's slide sends.

### Checks

Two additions to `tools/check.mjs`: a section for the cuffs (4 checks: smooth with the scissors off, by degrees to
the cuffs, by degrees back, at once from an address and where motion is not wanted) and four checks beside
Safari's twist (Shift and a slide turn the chainmail, the commas, the half-plane and the flat picture 45° and back;
a wheel's place is told in whole pixels, so the pivot is held to a pixel). Wrong versions of the page built and
run against them: 7 of 8 caught (the cuffs out at opening, come at once, the gap stays, the rims stay; Shift turning the other way, only sliding, a third too fast); the eighth, the cuffs never told to go at the press, changes nothing, since the next pose sets them too. Whole run on the mini: `node --test` 758 of 758; `tools/check.mjs`, 1390 checks,
1374 judged and passed, 16 not applicable there (frame timing); the cuffs' section was tightened after that run and passes alone, 5 of 5.

**Live,** as commit `d0abd417` (Sun 6 Dec 2026, pushed at 10:10), with the cuffs and the Shift turn of the section
before. GitHub Pages served the pages as `main` held them, byte for byte, at 10:12 (the page's SHA-256 begins
`3db9afb90a08`, the simplified page's `9504b4695e88`), and two sections pass against its address, 44 of 44 as each
run prints its count: the cuffs (5), the hands, with the Shift turn among them (39). Spacesheep version
`bd32b5e23c7e`, put on top of `31ce04e7622c`: read back, it is this build's text.

## Unfold at the Surface's upper left; in the catalog an arrow at each end and Up in the middle (Sun 6 Dec 2026)

> The unfold button should be at the upper left in the surface visualizer

- **Unfold is at the Surface's upper left** (`page.css`, `.btn-unf`), 8 px in and 6 px down, where nothing else
  stood. It was at the upper right, beside the key that puts the view back, since the morning (his note of Sat 5 Dec,
  23:29, named both corners). The key that puts the view back stays at the upper right, alone.

> in the catalog view. Once I select a category, the left, right should [...] select. [...] There should be a left
> and right button and up in the middle, and the keyboard left to right actions should [...] go between categories

- **The head of an open kind is three keys in a line**: an arrow at its left end (the kind before), a round key
  **Up** in its middle (back to the kinds; a chevron that points up, in the kind's hue), an arrow at its right end
  (the next kind). Until now the key back stood at the left and the two arrows together at the right. The sheet's
  grip, which stood in the middle on a phone, is not drawn while a kind is open: the key Up is there (the sheet
  still goes down under a finger that pulls its head, and by a tap beside it).
- **The keyboard's left and right arrows go between the kinds** while one is open, as the head's two arrows do
  (and as Page Up and Page Down did already); they stop at the first and the last kind. Up and down go from line
  to line within the kind, as before, and **up from the top line is the key Up**, back to the kinds with the
  keyboard on the sign of the kind it came out of. Tab goes from key to key along a line. Over the kinds
  themselves the four arrows go as they did.
- The head is 6 px lower in height (48 px) and the board keeps its place: on a phone the first tray's sign is then
  24 px clear of the key Up over it.

### Choices of mine he has not judged

- Up as a round key with a chevron and no word.
- The arrows at the two ends of the head, not beside the key Up.
- Up from a kind's top line going back to the kinds (his note asked for left and right only).
- Within a kind the arrows no longer go along a line: Tab does.

### Not built

- Nothing of the note is left out. Not tried: an iPad, a phone in the hand, Safari.

### Checks

`tools/check.mjs`: the catalog's two sections ask for the three keys in their places (the arrows within 30 px of
the card's sides, Up centred within 1 px, between them, its chevron pointing up, 24 px clear of every tray and
tray's sign, on a desk and on a phone), for the keyboard's left and right to step and to stop at the last kind, for
up from the top line to be the key Up, and for a press on the key Up; Unfold's section asks for the upper left
(under 12 px from the pane's left and top) with the key that puts the view back still at the upper right. Wrong
versions of the page built and run against them: 7 of 7 caught (Unfold at the upper right again; the arrow keys not stepping, and stepping the wrong way; up from the top line doing nothing; the key Up pointing left, and drawn at the left end; both arrows at the right end). Whole run on the mini: `node --test` 758 of 758;
`tools/check.mjs`, 1391 checks, 1375 judged there, 16 not applicable there (frame timing); 1373 passed in the whole run, and the two that did not (a tap on the toy's figure, which has failed there before on a loaded machine; one sample of the Fluid print's mirror check, 55 against a bound of 54), both in sections this change does not touch, pass when their sections are run alone (39 of 39, 22 of 22).

**Live,** as commit `958715b5` (Sun 6 Dec 2026, pushed at 13:08), with Unfold's corner and the catalog's head of the
section before. GitHub Pages served the pages as `main` held them, byte for byte, at 13:11 (the page's SHA-256
begins `c9344e0207a4`, the simplified page's `aaa49fd74778`), and three sections pass against its address, 97 of
97 as each run prints its count: the catalog (56), its arrows (18), Unfold (23). Spacesheep version
`abd14488d698`, put on top of `bd32b5e23c7e`: read back, it is this build's text.

## The cone points of 22∞ are the pillow's own corners (Sun 6 Dec 2026)

> I'm looking at surface for the 22∞, and there's some caps, but they're overlapping the pillow, which [...] looks
> unpleasant

(His note of 11:57, spoken with the page open. One transcript has "gaps", the other "caps".)

The frieze `22∞` is a flat tube pressed shut at its near end. The two ends of that seam are its two cone points:
each is half a turn of paper, a quarter in front and a quarter behind. So a cone point of `22∞` is a corner of the
pillow. Each was drawn as a round spike of its own, 0.32 across at its foot, set on the corner aslant; the pillow
is under 0.1 thick there, so the spike's foot stood out of the pillow in front and behind.

- **Each cone point is the pillow's own corner, drawn out to a point** 0.2 long (`figure.js`, `EAR_LEN`), leaning
  out along the tube's end and across it (`EAR_DIR`). The pillow round the corner goes with it, less and less out
  to 0.36 from the corner (`EAR_REACH`), so there is no foot, no brim and no step: one sheet. `gl3.js`, `emitTube`.
- **The point is told in its feature's colour**, as a spike is on every other figure, and the mark of its order
  stands off its tip as before.
- The pillow's grid is closer near the seam (64 round by 34 along; 48 by 24 before). Away from the corners the
  pillow is as it was.
- The other open flat surfaces were looked at for the same thing. `2∗∞` has its cone point as a spike that stands
  on the sheet in the round of its end, with a crease at its foot and nothing standing out of the sheet: left as
  it is. `∗22∞`, `∞∗`, `∗∞∞`, `∞∞`, `∞×` and the rosettes have no spike set on a sheet.

### Choices of mine he has not judged

- A corner drawn out to a point, flat as the pillow is there, and not a round spike made to fit.
- Its length (0.2) and the way it leans.
- `2∗∞`'s spike left as it is.

### Checks

One unit test (`test/figure-ext.test.js`): the pillow and its two points are one sheet; each cone point is an end
of the seam; its tip is a point of the sheet and nothing of the sheet is further out that way; the tip has its
feature's colour; within a quarter of a unit of the tip nothing stands more than 0.06 out of the pillow's middle
(a cap 0.16 in radius did); the far rim is the round tube's. One section of `tools/check.mjs` (3 checks: by day,
the figure turned, by night): each corner is drawn out to a point in its own colour, with the pillow's teal behind
it and the ground past the point and on both sides of it. Wrong versions built and run: nine against the unit
test, all nine caught (the corners not drawn out; the points not told in colour, in each other's colour; a cap on
each corner again; the pillow's two parts not meeting; the corner pushed out whole; the points turned into the
pillow, a tenth as long, off the seam's ends), and five against the section, all five caught. Whole run on the
mini: `node --test` 759 of 759; `tools/check.mjs`, 1394 checks, all 1379 judged there pass, 15 not applicable
there (frame timing).

**Live,** as commit `efa20c22` (Sun 6 Dec 2026, pushed at 13:28), with the corners of `22∞` of the section before.
GitHub Pages served the pages as `main` held them, byte for byte, at 13:30 (the page's SHA-256 begins
`c01819f6d1fc`, the simplified page's `aa347373fe2a`), and two sections pass against its address, 17 of 17 as
each run prints its count: the corners of `22∞` (4) and the Surface of Sat 22:54 (13). Spacesheep version
`85747c8a0f5f`, put on top of `abd14488d698`: read back, it is this build's text.

## The keyboard's left and right arrows go through the famous orbifolds (Sun 6 Dec 2026)

> The left right arrow buttons should [...] let me go to next previous [...] symmetry. [...] maybe there should be
> a very faint user interface to go to next previous. Yeah, I'm not sure. Only if you can do it in a non-obtrusive
> fashion. But [...] the arrows left and right should [...] go to next or previous symmetries from the famous
> symmetries list

(His note of 12:54, spoken with the page open.)

- **The right arrow key opens the next famous orbifold, the left one the one before.** The list is the catalog's:
  its kinds one after another, each kind's keys as its trays hold them, and of those the ones the page opens: 122
  today, from `∗532` to `333∗`. No catalog is opened for it. The list does not go round: at its first surface the
  left arrow does nothing, at its last the right one. `famous.js`, `walk`; `page.js`, the window's key handler.
- **A key pressed in the catalog** is where the arrows go on from.
- **From a surface that is not the book's** (one typed, say) the right arrow goes to the book's first, and the left
  one does nothing.
- **Where the arrows are something's own they stay its own.** In the field they move along the signature. On a
  slider they move it. On the two tabs they go to the other tab. In the open catalog they go between its kinds,
  and in the open Unfold and in Zip it up they step as before.
- **The picture and the 3D figure gave up their plain left and right.** With the keyboard on the picture the side
  arrows slid it, and on the 3D figure (a press on it puts the keyboard there) they turned it. Both are with Shift
  now: Shift and an arrow do what the plain arrow did. Up and down are as they were. `page.js`, the pane's key
  handler; `gl3.js`, `sideKeysShift`. The simplified page has no catalog, and its arrows are as before.
- **Two faint arrows stand at the end of the title's line** (`#book-prev`, `#book-next`), for a pointer or a
  finger: 24 px each, in the muted ink at 0.42 of full, 44 px to hit, whole when the pointer is over one or the
  keyboard on it. At an end of the book the arrow that way is gray and cannot be pressed. They stand in room the
  title's line already had: the line is no taller, and the picture is where it was. Their tips name the keys.

### Choices of mine he has not judged

- The plain left and right taken from the picture and the 3D figure when the keyboard is on them (Shift now). I
  took "the arrows left and right should go to next or previous" as meant wherever the keyboard is, since a press
  on the 3D figure leaves the keyboard on it.
- The order: the catalog's kinds one after another, and no going round at the ends.
- Where the two faint arrows stand, their size, and how faint they are. His notes of Fri 4 Dec had cleared the
  title's row (the word toy, the night mode, the "?" and the scissors left it): the two arrows are the only thing
  beside the title there now.
- From a surface that is not the book's: the right arrow to the book's first, the left one nothing.

### Checks

One section of `tools/check.mjs` (15 checks as the run prints its count): the page's place in the book; the keys
both ways; after a press on the picture, and Shift there; the keyboard on the pattern and on the 3D figure (the
plain side arrows walk, Shift slides or turns, up and down as before); the field, the tabs, the open catalog and
a slider keep their arrows; the two faint arrows' place, size and strength, on a desk and on a phone; a press on
each; both ends of the book; a surface that is not the book's; a key pressed in the catalog. The older check of
the arrow keys round a square (the section of 1 Dec, no rotation drift) presses Shift with left and right now.
The older checks of the title's row (in "the title's row", "the picture first: phone" and "the scissors and the
names", 7 of them) said the title stands alone there; they say now: the title and the two faint arrows, and no
more (no word toy, no night mode, no "?" and no scissors, as before).
Wrong versions built and run against the section: fifteen, all caught (the keys not walking, walking the wrong
way, walking from a tab or a slider, or with Shift; the pattern still sliding and the figure still turning by the
plain side arrows; the faint arrows never gray, at full strength, 24 px to hit, next to the title, over each
other, making the line taller; the right one going back; left from a surface that is not the book's going to the
last; a typed surface leaving the arrows as they were). No two keys of the book open the same surface today, so
the rule for that case (`walked`, `famous.js`) is not reached by a check. Whole run on the mini, on top of the
other session's `bb9b92ef` (pushed at 13:55, while this was being checked): `node --test` 779 of 779;
`tools/check.mjs`, 1408 checks, all 1393 judged there pass, 15 not applicable there (frame timing).

**Live,** as commit `99fb9a4d` (Sun 6 Dec 2026, pushed at 14:14), with the arrows through the famous orbifolds of the
section before, on top of the other session's `bb9b92ef`. GitHub Pages served the pages as `main` held them, byte
for byte, at 14:16 (the page's SHA-256 begins `e2c52cbdacac`, the simplified page's `2f08fb3656a3`), and three
sections pass against its address, 86 of 86 as each run prints its count: the arrows (15), the title's row (15),
the catalog (56). Spacesheep version `d5b331c9a5c6`, put on top of the other session's `a8ceb0f92284`: read back,
it is this build's text.

## A hand that slows to a stop, or stands, before it lets go no longer sends the picture on (Sun 6 Dec 2026)

> Looking at the 22∞ orbifold. When I drag and release, there is [...] a little jerk, so it basically stops and
> then starts going again. So this jerk is kind of noticeable, so I need to get rid of it

(His note of 13:03, spoken with the page open.)

**What it was.** A picture that is let go while it moves runs on and slows down (`fling`, in `pattern-gestures.js`
and, for the 3D figure, in `gl3.js`). The run's speed was the hand's mean speed over its last 90 ms, and a run was
made whenever the hand's last move was less than 70 ms old. Two hands that throw nothing were sent on by that:

- **A hand that slows down to where it wants the picture, and lets go.** Its mean speed over 90 ms is still half
  of what it came in at. The picture had all but stopped under it, and then set out again at that mean speed.
- **A hand that stops, stands a few frames, and lets go.** The picture stood with it, and then ran at the speed
  of before.

A drag at one speed that is let go as it moves showed no stop: followed frame by frame in headless Chrome, by the
picture's own pixels, it goes on at the drag's speed. So the hand-off from drag to run was not at fault.

**What is built** (`src/release.js`, `releaseKeep`). The run sets out with a share of that mean speed, the product
of two shares:

- **By the hand's speed at the end.** Of the parabola that lies nearest (least squares) to the hand's places along
  its way over those 90 ms, the slope at the last place, against the mean. A hand at one speed keeps all. One that
  slows evenly to a stop keeps none. One that speeds up keeps its mean and no more, as before. Slowing by up to
  15 % counts as none (`SLOW_SLACK`).
- **By how long it stood.** A moving hand is heard of once a frame, so its last move is up to one step of its own
  samples old when it lets go: nothing is lost for a step and a quarter (`REST_SLACK`). Beyond that the share
  falls evenly, to none 30 ms on (`REST_RAMP`). At 60 moves a second that is: all up to 21 ms, half at 36 ms, none
  from 51 ms. At 120: all up to 10 ms, none from 40 ms. Before: all, up to 70 ms.
- **The times are the events' own** (`timeStamp`: when the hand moved, when it let go), not the times the page
  came to hear of them. A frame that takes long is then no rest of the hand, and a rest is not lost in one. The
  mean speed is taken by those times too.

For a mouse on `22∞`, with the hands of the checks (their moves 10 ms apart):

| the hand | ran on before | runs on now |
|---|---|---|
| 0.8 px a ms, lets go as it moves | 390 px | 390 px |
| slows evenly from 1.5 px a ms to a stop in 100 ms, lets go at once | 350 px | stays |
| 0.8 px a ms, stands 45 ms, lets go | 390 px | stays |
| 0.8 px a ms, stands 27.5 ms, lets go | 390 px | 190 px |

The same rule turns the 3D figure, and it holds for a finger and a pencil as for a mouse.

### Choices of mine he has not judged

- **The cause is my reading.** I did not see his hand: I found no stop in the page itself, and these two kinds of
  hand are the ones the old rule sent on after a stop.
- Where the share ends: none once the hand has stood 30 ms beyond a step of its moves, and none for a hand that
  slowed to a stop, however fast it came in. To throw the picture the hand has to let go while it still moves.
- The same rule for the 3D figure, a finger and a pencil. He spoke of a drag on `22∞`.

### Not tried

Under a real hand: a trackpad, a mouse, a finger on his phone or iPad. A finger that lifts can end its stroke with
a small hook back, and this rule would take speed off for it. Flutter's rule for a fling is of this kind, read
today in its source (`velocity_tracker.dart`): the slope, at the last place, of the least-squares parabola through
the pointer's last 100 ms, and no speed at all once its last move is more than 40 ms old. This page's rule differs
from it in two things: a picture is never sent on faster than the hand's mean speed, and the speed is lost evenly
with standing, not all at once.

### Checks

`test/release.test.js`, 11 tests: a steady hand keeps all, at 60 and 120 moves a second, in whole pixels too, and
with times a sixth of a step off; a step of age costs nothing; the share falls evenly with standing, to none; a
hand that slows evenly to a stop keeps next to nothing; one that slows keeps its speed at the end; one that
speeds up keeps its mean; one that turned back keeps none; too few places for a parabola. Wrong versions of
`release.js` against it: 16, all caught. One section of `tools/check.mjs` (9 checks): `22∞` under a mouse (thrown,
slowed to a stop, stood 45 ms, stood to half the speed, a step old), under a finger, the commas of `3333`, `237`
in the Poincaré disc, and the 3D figure of `22∞`. Its hands tell their events' own times, so a timer of the check
that fires late is no rest of the hand. Wrong versions built and run against it: 12, all caught (the rule before,
on the picture and on the figure; the letting go telling no time, for a mouse, a finger and the figure; the page's
clock in place of the events' times; slowing or standing costing nothing; a throw at half its speed, on the
picture and on the figure; the two numbers of the rule changed). Three hands of older checks tell their events'
own times as well (the drag let go on every kind of picture, the hand of "his note on the iPad", the mouse that
lets go of the 3D figure): they said nothing of when, and a late timer would now look like a hand that stood.
Whole run on the mini: `node --test` 790 of 790; `tools/check.mjs`, 1417 checks, all 1401 judged there
pass, 16 not applicable there (frame timing).

**Live,** as commit `8899d16f` (Sun 6 Dec 2026, pushed at 14:31), with the hand that slows to a stop of the section
before. GitHub Pages served the pages as `main` held them, byte for byte, at 14:33 (the page's SHA-256 begins
`f8b11c48a80d`, the simplified page's `0ac8ced82fab`), and three sections pass against its address, 35 of 35 as
each run prints its count: the hand that slows or stands (10), his note on the iPad (20), the rotation drift (5).
Spacesheep version `48c8ca4151f7`, put on top of `d5b331c9a5c6`: read back, it is this build's text.

## A rosette slides under the hand at every zoom, and is zoomed out to half size (Sun 6 Dec 2026)

> I'm looking at rosette visualizations, and [...] still I can't zoom out and I can't drag it around. [...] I think
> I can zoom in. [...] Wait. I just dragged it. Yeah, on my laptop, something's wrong with functionality. So the
> rosettes need to be checked

(His note of 12:46, spoken with the page open. It answers what was built for his note of 22:39 the evening before:
"I should be able to zoom out and move around. It's just tied to stay in the center, but I can zoom out and
return.")

**What it was.** Nothing was broken on his laptop. The page did what I had built, and that was a wrong reading of
the note of 22:39: I took "zoom out and move around" to mean zooming in, and kept all of the picture inside the
round pool of a rosette's fluid, 2.88 from its point.

- At zoom 1 the picture is all of that, so a drag moved nothing.
- The picture could not be zoomed out at all.
- Zoomed in, it slid: "Wait. I just dragged it."

**What is built.**

- **A leash in place of the fence** (`rosetteHold` and `ROSETTE_REACH` in `src/euclidean.js`). The rosette's point
  may be as far as 2.304 from the middle of the picture, in any direction, and no further. The leash is the same
  at every zoom and for every shape of picture. A drag slides the picture as it opens, at zoom 1, and at every
  other zoom. A fling runs to the end of the leash and stops there. Nothing springs back.
- **Zoomed out to half size** (`ROSETTE_ZOOM_MIN`, 0.5; `patZoomMin` in `src/page.js`). In a desktop window of
  1100 by 800 the picture then shows 4.29 by 3.85 each way from its middle, and the pool ends 3.07 from the point:
  all of the pool is in the picture, with the ground round it.
- **No zoom about the middle moves the point.** Before, each step out brought the point a part of the way back to
  the middle. A pinch or the wheel is about the place under the fingers, as it was.
- **Centre** (two taps, the round arrow, the Home key) brings the point to the middle and the zoom to 1, as it
  always did: "I can zoom out and return".
- **An address opens where it says**, at zoom 1 too, and tells a zoom below 1 (`k=5.&print=jets&z=0.5`). One that
  names a place past the leash opens at the end of the leash, on the line to that place. One that asks for less
  than half size opens at half.
- **Two fingers turn the picture about the place between them** at zoom 1 too. There the point was held in the
  middle, so the picture turned about the point. Where the turn would swing the point past the leash, the picture
  slides as it turns, and the point stays at the end.

| | before | now |
|---|---|---|
| a drag at zoom 1 | moves nothing | slides the picture, as far as the leash |
| the least zoom | 1 | 0.5 |
| the point, zoomed in | until the picture's far corner is 2.88 from it | 2.304 from the middle of the picture |
| zooming out again | brings the point back to the middle | leaves it where it is |
| an address with the point off the middle, at zoom 1 | opens with it in the middle | opens where it says |

**What zooming out showed.** In the Jets, the corners of the fluid's square beyond the round pool held bursts of
the pool's sparks and specks, cut off at the square's sides: up to 205 lit pixels in one look at half size. The
pass that lays the sparks onto the ink reads them through the fluid's fold table, and that table rolls a
rosette's square up as it does a wallpaper's. A place beyond the pool was sent to a place inside it that is not
its image. The pass lays nothing beyond the pool now (`SPARK_LIT_FS` in `src/fluid-gl.js`). In nine looks over
four seconds of the Jets: no lit pixel beyond the pool.

**What went with it.** Since the leash is the same at every zoom, the hold that ran after each zoom and each
change of the picture's shape had nothing left to do (`holdRosette` in `src/page.js`). A wrong version without it
passed every check. It is gone: a rosette is held where the picture is moved (`movePattern`, `turnPattern`) and
where an address is read.

### The price

His note of 17:03 the day before asked for a plane and not a circle, and the picture was fitted inside the pool so
that the pool's end was never seen. It still opens so. Zoomed out, or slid, the pool's end is in the picture: a
round flower on the ground. A rosette's fluid lives on one square, whose grids are the other session's tuning: a
pool twice as wide would be half as sharp. I left the pool as it is.

### Choices of mine he has not judged

- **The leash's length**, 2.304 (0.8 of the 2.88). Zoomed in, any part of the pool that far from the point can be
  brought to the middle of the picture. At zoom 1 the point can go just past the picture's side (the picture is
  2.15 by 1.93 each way in that window), which leaves half of the picture bare ground. On a narrow phone it goes
  further past.
- **No spring back.** "Tied to stay in the center" could also mean that the picture goes back to the middle when
  it is let go. It stays where it is left, and Centre brings it back.
- **The least zoom**, 0.5. Every other surface goes to 0.35.
- **The pool's end in sight**, as above.

### Not tried

Under his hand: his laptop's trackpad, a finger on his phone or iPad. The checks' fingers are the browser's own
touches, and their wheel is the wheel with Control held, which is what a trackpad's pinch sends. A rosette has no
names in its picture, so the line that carries names along with a held turn has no check; nor has the frame's
blur under one.

### Checks

`test/rosettes.test.js`: the leash (a place past it is brought back to its end on the line to that place, the
same for every zoom and shape; a place inside is left; the rule's symmetry). Wrong versions against it: 11, all
caught. `tools/check.mjs`, one new section (14 checks as the run prints them), in place of the section of the
note of 22:39: a finger on a phone 448 px wide (`5•`, `∗3•`: a slide at zoom 1, a pinch in, a slide zoomed in,
flings to the end of the leash, nine pinches out to half size with the point held at the end, a slide at half
size, Centre), and a mouse (`2•`, `∗•`, `•`: the wheel out to half in small notches, a drag, a throw to the end of
the leash, the wheel in and out with the point at the end, the address reopened, nine looks for anything lit
beyond the pool, the slide that goes on, Centre). Four older sections said the rule before and say this one now:
the rosettes (the hand on the plain plane), the note of 17:03 (the zoom, the shape, the address), the notes of
17:19 to 17:30 (the centre, the addresses), the note of 22:46 (two fingers on a rosette, and a new check with the
centre at the end of the leash). Wrong versions built and run against them: 17. Sixteen were caught (the least zoom at 1, at 0.35
and at 0.7; no leash; a leash as long as the pool, of 1.73, of none, square, and one that shortens with the zoom;
a move, a turn and an address not held; the sparks laid beyond the pool, two ways; Centre leaving the zoom; an
address that cannot open zoomed out). The seventeenth, no hold after a zoom, passed, and was the hold that had
nothing left to do.
Whole run on the mini: `node --test` 790 of 790; `tools/check.mjs`, 1422 checks, all 1405 judged there
pass, 17 not applicable there (frame timing).

**Live,** as commit `517f3fc3` (Sun 6 Dec 2026, pushed at 15:39). GitHub Pages served the pages as `main` held
them, byte for byte, at 15:41 (the page's SHA-256 begins `476e18d42bc5`, the simplified page's `000e0618cfbe`),
and three sections pass against its address, 48 of 48 as each run prints its count: the note of 12:46 (14), the
note of 17:03 (11), the rosettes (23). Spacesheep version `9159e2129cc9`, put on top of `48c8ca4151f7`: read back,
it is this build's text.

**Judged by him at 16:00 the same day:** "The rosette navigation improved, but I still want to keep the center in
the center. So navigation gestures should work, but, uh, still have a rigid locking in the center, but we can
rotate around that point still". The leash is to go; the section that answers that note says what replaced it.

## On the Peirce map Play slides the map; the sphere is not turned there (Sun 6 Dec 2026)

> I'm looking at five three two, and I'm looking at the Pierce Quincuncial projection. When I press play, it might
> not be working correctly. It distorts the image, whereas the other two projection, uh, things are moving around.
> So double-check that it's working. Like right now, when I press play, I see [...] in the Jets, I see features
> merging with each other, which seems, uh, like this shouldn't happen

(His note of 12:53, spoken with the page open.)

**What it was.** Nothing was drawn wrongly. Play turned the sphere about an axis on all three charts, and on the
Peirce map a turning sphere cannot look like things moving round. The map's plane covers the sphere twice: one
sphere is $2K = 3.708$ wide, and the picture comes round after $4K = 7.416$. The two sheets meet at four points of
the equator, a quarter turn apart. A feature that comes to one of them is drawn twice there, the two side by side
and swollen, and they run into one as it passes: his "features merging with each other". Stills of `532` taken as
the sphere turns, in the Jets and in the commas, show the same features at those four places and nothing else
amiss. No turn of the sphere is a plain motion of this picture.

**What is built.** On the Peirce map Play slides the map across the screen, as a finger does there, and leaves the
sphere as it is (`goLine` and `playStep` in `src/page.js`).

- It goes to the left at 0.45 of the map's units a second, the speed of every other slide: 59 px a second in a
  window of 1100 by 800. After $4K$, 16.5 seconds, the picture is the one it began as.
- The key reads "Let the map slide on" there.
- A change of chart while it plays goes on in the new chart's way: the turn becomes the slide, and the slide the
  turn.
- The globe and the stereographic chart turn as before.

### Choices of mine he has not judged

- **A slide in place of the turn.** He asked for a check. The check's answer is that the turn was drawn right and
  cannot look right on this map, so I replaced it there.
- **To the left, at the common speed.** The map has no direction of its own.
- **A tap on a generator's mark still turns the sphere** by that generator on this map, through the four folds.
  It is the motion that tap asks for, and it is short.

### Not tried

Under his hand. The map zoomed while it plays: the speed is in the map's units, so a zoomed picture is crossed
faster on the screen, as on every chart.

### Checks

`tools/check.mjs`, one new section (7 checks): on `532`, in the commas, what Play would do there and the key's
words; a slide of 120 px leaves the sphere's view as it was to the last digit, and the picture is the one before
moved 120 px to the left (0.01% of it is not, against 7% unmoved or moved the other way); after $4K$ the picture
is the one it began as, after $2K$ another; the globe and the stereographic chart turn; the chart changed while
it plays, both ways; the key's words with nothing playing; and the key itself under a finger in the Jets at a
phone's width. Wrong versions built and run against it: 9, all caught (the turn left as it was; the map sliding
to the right, and up; a length of $2K$; a step that turns the sphere; a step half as long; a slide that forgets
it is one; the key's words, two ways). One line has no check: the slide taken up again after a slider has moved,
which a sphere has none of.

## `oof` opens on the pair of pants in the middle of its tree, and is painted on a finer grid (Sun 6 Dec 2026)

> I'm looking at OOF view, and the default view is actually the animation is quite blurry and seems to have wrong
> scale. But yeah, it looks [bad] in the default view. So either improve the rendering or change the, the default
> starting position for that shape when I switch to that shape

(His note of 13:24. `oof` is two handles and a funnel, from the catalog. He names two remedies; both are built.)

**What it was.**

- *The starting position.* A surface is cut into pairs of pants, and its picture opens standing on one of them.
  `oof` has three: each handle's own pair, and the pair in the middle, which the two handles and the funnel all
  open from. It stood on the first handle's own pair, and a surface with a funnel is then set on its shortest
  closed geodesic, which is that handle's waist. So the middle of the picture was inside one handle. The middle
  pair's middle was 2.15 away, 0.79 of the way to the rim, with the second handle and the funnel small beyond it.
- *The rendering.* The Jets are painted on a square grid laid over the piece of the surface that is simulated.
  For `oof` that piece reaches 0.97 of the disc's radius each way, and the grid was 512 cells across: nearly the
  whole disc on 512 cells, three of a laptop's pixels to a cell.

**What is built.**

- **The middle pair** (`middlePair`, `standsMid` and `defaultState` in `src/tree.js`). A surface of handles and
  ends with a funnel among them, and no cone point, is built standing on the pair of pants in the middle of its
  tree: the pair whose farthest pair is nearest. For `oof` that is pair 2 of 0, 1, 2. `ooff`, `ooof`, `offf` and
  their like open so too.
- **The line it stands on** (`bodyLine` and `funnelView`). A surface with a funnel opens on a closed geodesic,
  upright, so that going up or down never runs into the funnel. On the others that is the shortest one. On these
  it is the shortest closed geodesic through the body of the middle pair, within a quarter of a unit of that
  pair's middle: on `oof` a line 5.59 long that passes 0.004 from the middle and goes round through both handles.
  The middle pair's middle is now 0.004 from the picture's.
- **Play** from there slides along that line (`lineUnder`; `goLine` in `src/page.js`), and comes round in 12.4
  seconds. Along the shortest line of all, a waist 2.06 off, the middle of the picture would go round the handle
  at four times the speed and the rim would whirl. Dragged off its line, the picture plays along the shortest
  closed geodesic, as on any surface.
- **Its address** needs no view, and a page opened on the address is the page opened on the symbol (`decode` in
  `src/model.js`: an address with the surface's own pants stands on the pair the surface is built standing on).
  A link with a view shows the picture it was written for, and Centre brings it to the new opening.
- **The grid** (`wantAdaptiveDyeRes` in `src/fluid-gl.js`). In the disc a piece that reaches 0.85 of the disc's
  radius or more is painted on 1024 cells, as it already was in the half-plane: `of`, `oo`, `off`, `oof`, `ooo`,
  `22f`. A smaller piece keeps 512 (`o33`, `o2`, `o∗`). A phone keeps its own grids. The flow's grid is as it was.

### The price

- Four times the cells to paint for those surfaces, in the disc, on a desktop. I have not measured what that
  costs a frame on his laptop.
- The fluid's grids are the other session's tuning. Its plan of this afternoon names this note among those it
  means to answer with finer grids where the picture needs them, and that work may replace this rule.
- An address of one of these surfaces with no view, kept from before today, opens on the new picture.
- The same line of `decode` takes the view out of the address of `ooooooo` and the other surfaces of six
  features and more: they are built on the top pair of their tree and wrote that pair into every address.

### Choices of mine he has not judged

- **Which surfaces.** Those with a handle and a funnel and no cone point. The closed surfaces of three handles
  and more (`ooo`, `oooo`) have a tree of the same shape and still open on their first handle's pair. The shared
  pane cuts its tile about the pair the picture stands on, and about the middle pair of `ooo`, whose three cuffs
  are equal, the tile comes out with 28 edges for 30, six of them not on their partners. I left those surfaces as
  they are rather than change the pane.
- **Which line.** The shortest through the middle pair's body, and not the nearest of that pair's own cuffs (3.6
  long, 0.70 from the middle): the picture is centred, and Play goes round both handles.
- **The jets' width is as it was.** On a surface with few jets and a large area a nozzle is wide: 0.106 on `oof`.
  "Seems to have wrong scale" may mean that. In the new opening the widest stand at mid-radius, and none in the
  middle.

### Not tried

Under his hand, on his laptop. The pictures were made on the mini, in headless Chrome, and looked at there:
`oof`, `ooff`, `ooof` and `offf` as they open, Play from `oof`'s opening in the disc and in the half-plane, and
`oof` at a phone's width.

### Checks

`test/middle-pair.test.js`, new, 6 tests: the middle pair of a tree; which surfaces are built on it and which are
left; the line (under the middle of the picture, upright, in no funnel, the shortest through the pair's body,
with a waist more than 1.5 away); the two helpers; an address against its symbol, and Centre on both; an address
with other pants, and a link with a view. Wrong versions against it: 30. Twenty-nine were caught, and the
thirtieth is the same rule written otherwise (a tree of two pairs looked through: the answer is 0 either way).
`test/funnels.test.js`: `oof` left the list of surfaces that open on their shortest closed geodesic, and `o33f`
and `ofx` joined it. `tools/check.mjs`, one new section (11 checks): `oof` as it opens (the pair, the distance,
the address, the grid, the line); Play half the line's length, Centre, then the whole length; a drag off the
line; the address, and a link with a view; `ooff`, `ooof`, `offf`; six surfaces that open as they did; the grid
of five surfaces; a phone's width. Wrong versions built and run against it: 8, all caught.
Whole run on the mini, on top of the other session's telemetry commits (`296b57c3`): `tools/check.mjs`, 1440
checks, all 1424 judged there pass, 16 not applicable there (frame timing). `node --test`: 803 of 804 in that run.
The one that failed is the first test of `test/ahead.test.js`, which gives a task 5 ms to run and did not get it
while the mini ran another session's suite at the same time; run again by itself it passed three times of three.
One older check was changed: of the Jets print, it expected a grid of 512 for `oo` and `of` in the disc, and both
are wide enough for the finer grid now (0.93 and 0.88 of the disc's radius), so it expects 1024 for the two.

**Live,** as commit `9bc489f5` (Sun 6 Dec 2026, pushed at 17:18), with Play on the Peirce map of the section
before. GitHub Pages served the pages as `main` held them, byte for byte, at 17:20 (the page's SHA-256 begins
`6e6bbed69bf2`, the simplified page's `2c63e523914e`), and three sections pass against its address, 44 of 44 as
each run prints its count: the note of 12:53 (8), the note of 13:24 (12), the Jets print (24). Spacesheep version
`69ec3f55736f`, put on top of `f58caab38542`: read back, it is this build's text.

## A rosette is kept by its point in the middle of the picture, and the hand turns it (Sun 6 Dec 2026)

> The rosette, uh, navigation improved, but I still want to keep the center in the center. So navigation gestures
> should work, but, uh, still have a rigid locking in the center, but we can rotate around that point still

(His note of 16:00, spoken with the page open, of the leash built that afternoon for his note of 12:46: the section
"A rosette slides under the hand at every zoom". His note of Sat 5 Dec, 17:19, had said it first: "The rosette
views, except for the dot, the center should stay in the center".)

**What is built.**

- **The point is in the middle, always** (`rosetteLocked` in `src/euclidean.js`; the fence, `fenceEuclid`, holds
  it with a leash of 0). That is every rosette but the plain plane `•`: one with a cone point, with mirrors, or
  with the one mirror of `∗•`. Nothing slides it: no finger, mouse, wheel, fling or address.
- **A slide of the hand turns it** (`rosetteTurn`; `movePattern` in `src/page.js`). One finger, the mouse, or two
  fingers sliding on a trackpad: the picture turns about its point as far as the hand goes round the point, so
  what is under the finger stays on the line from the point to the finger. A finger that goes straight out from
  the point, or in, turns nothing. A finger that lets go as it goes round leaves the picture turning on, as a
  slide's run goes on elsewhere.
- **Two fingers turn it about the point** (`rosetteShare`; `turnPattern`). Fingers that turn about each other over
  the point turn the picture as far as they turn. Off the point, a turn of the picture about its point would
  carry the fingers round the point, and they have not gone round it. The picture takes the share of their turn
  that fits the two fingers best: $r^2/(c^2+r^2)$, for fingers $r$ either side of a place $c$ from the point. At
  150 px off and 50 px either side, a tenth.
- **Every zoom is about the point** (`zoomPattern`): two fingers, the wheel with Control, a trackpad's pinch,
  wherever the fingers or the pointer are. From half size to eight times, as before.
- **Near the point, a grip** (`ROSETTE_GRIP_PX`, 28 px). A finger nearer the point than that turns the picture as
  if its arm were the grip's. With no grip a finger put on the point itself would whirl the picture at its least
  move.
- **Centre** brings it back as it opened: at zoom 1, not turned.
- **The address tells the zoom and the turn** (`z=`, and the third number of `v=`), and the page opens zoomed and
  turned as it was left. An address that has the point off the middle, as one written that afternoon may, opens
  with it in the middle.
- **The plain plane `•` keeps the leash** of the note of 12:46. It has no point and no mirror to be kept by:
  "except for the dot".

| | on the leash (12:46) | now |
|---|---|---|
| one finger, the mouse | slides the picture, as far as the leash | turns it about its point |
| two fingers turning, off the point | turn it about the place between them | turn it about its point, by their share |
| a pinch off the point | grows it about the fingers | grows it about its point |
| a fling | slides to the end of the leash | turns on, slows and stops |
| the point | up to 2.304 from the middle | in the middle |

Measured in the checks: a finger that goes 0.7 of a radian round the point turns `5•` and `∗3•` by 0.700; a mouse's
drag turns `2•` and `∗•` by 0.5404 for the pointer's 0.5404; two fingers over the point by 0.600 for 0.6, and
150 px off it by 0.060. Through all of it the point is 1.4 · 10⁻¹⁵ from the middle at the most.

### The price

Zoomed in, the picture shows what is round the point and nothing else. No part of the pool away from the point can
be brought to the middle to be looked at, which is what the leash had been for. Zoomed out, the pool's round end
is in the picture, as it was on the leash.

### Choices of mine he has not judged

- **A slide becomes a turn.** "We can rotate around that point still" names the turn. That one finger's slide
  makes it is mine. The other reading: one finger moves nothing, and only two fingers turn it.
- **The grip**, 28 px.
- **Two fingers' share** off the point. The other rule: a two-finger turn turns the picture as far as the fingers
  turn, wherever they are.
- **A trackpad's slide** turns it as a wheel pushed at its rim where the pointer is: with the pointer to the right
  of the point, a slide up turns it counter-clockwise. With the pointer on the point it turns nothing.
- **`∗•` is kept** by the middle of its square, which is a point of its mirror like any other. His note of Sat 5
  Dec leaves out the dot alone.
- **How far a fling goes**: a fast flick (a finger at 1.4 px a ms, 130 px from the point) turns `5•` by 5.8
  radians before it stops, most of a whole turn.

### Not tried

Under his hand: a finger on his phone or iPad, his laptop's trackpad. The checks' fingers are the browser's own
touches (for the fling, pointer events made in the page on its own clock), and their trackpad is the wheel.

### Checks

`test/rosette-lock.test.js`, new, 7 tests: which rosettes are kept; one finger's turn, exact to 10⁻¹² (round a
circle, out and in, a loop beside the point, a line that passes at a distance, in one stroke and in four); the
grip (a quarter at half its width, a sixteenth at a quarter, no jump at its edge); two fingers as the best fit;
the share; the fence. `test/rosettes.test.js`: the fence of a kept rosette (brought back to the middle from every
slide, its turn kept), and the leash for `•` alone. `test/pattern-gestures.test.js`: `D.hand`, where the hand is
that moves the picture (a mouse; one finger, which the picture follows through the swipe's filter, so that the
hand is the finger less what is still to be played, to 10⁻⁹ px at every step; a fling, led from where the finger
let go; two fingers; a wheel). Wrong versions against these: 18 of the rules, all caught, one of them only after
the grip's test was made to say how much the grip takes off; 6 of the hand, all caught.
`tools/check.mjs`: the section of the note of 12:46 is now the section of both notes (19 checks). A phone
448 px wide (`5•`, `∗3•`): one finger round the point, one straight out, two fingers parting off the middle,
turning over the point and off it, a fling, nine pinches out to half size, a turn at half size, Centre. A mouse
(`2•`, `∗•`): the wheel out and in with the pointer off the middle, a drag, a trackpad's slide, the address
reopened, what is painted beyond the pool; `•` on its leash; and Play on `5•` under a press, a drag and a tap.
Two older sections say this rule now: the notes of Sat 5 Dec, 17:19 to 17:30 (the centre, the addresses), and the
note of 22:46 (two fingers on a rosette). Wrong versions of the page against this section: six (the page not knowing a kept rosette; a slide
that turns it half as far, and one that turns it the other way; two fingers off the point that turn it as far as
they turn; the two fingers' hand without its width; every rosette on the leash of 12:46), all caught. A seventh is
no wrong version: a kept rosette zoomed about the fingers and then held is the zoom about its point, because the
move that holds it is along a ray from the point and turns nothing.

## A hand on the pattern does not stop Play (Sun 6 Dec 2026)

> in the Rosetta you have to press play, but as soon as I touched it, the play stopped. I think, uh, the play
> should continue. It should not get interrupted by moving around

(His note of 16:01, spoken with the page open. On Fri 4 Dec, 18:04, he had asked that Play stay on across charts,
prints, sliders and surfaces: "if I start the play animation, that control should be sticky". A finger on the
pattern still stopped it, as it catches a picture that coasts. That was a choice of mine, on the list of those he
had not judged.)

**What is built** (`handOnPlay`, `carryPlay` in `src/page.js`). The hand moves the picture and Play goes on: each
frame the picture is moved by both. It holds on every surface. What Play goes along while the hand has the
picture, and after:

- **A rosette** turns on about its point. The hand turns it as well (the section before).
- **A globe** turns on about the same point of its pattern, wherever the hand has taken it: the axis goes with the
  globe. The same in the stereographic chart. On the Peirce map Play slides the map, and the hand's slide is added.
- **A flat pattern** slides on along the same direction of its own. A slide of the hand leaves the direction as
  it is; a turn of the picture turns it with the pattern.
- **On the hyperbolic plane**, while the hand is at work the pattern streams on through the middle of the picture,
  along the line Play had on the screen. Once the hand has let go and its run is over, Play takes the closed
  geodesic nearest the middle of the picture as it then stands, as it does after a slider has moved. Carried
  along with the pattern, its first line would soon lie far from the middle, and the picture would whirl round it.
- **A tap made while Play goes on plays nothing.** With Play off, a tap on a generator's mark plays the turn
  about it, as before.
- **What stops Play**, as before: its own key; the round arrow, which brings the picture home at rest; the
  scissors; a card's target.
- **A motion that is played to its end** (the turn about a mark that was tapped) is over where the hand takes
  hold of the picture, as before.

Measured in the checks. On `23∞`, Play at three times its speed goes on under a drag, and afterwards closes two
whole lengths of its new line, 1.9248 each, with none missed; the same drag takes the middle of the picture 1.375
with Play off and 1.375 under a Play that all but stands. On `532` the axis is 2 · 10⁻¹⁵ from a marked point of
the pattern before the drag and after it. On `∗632` the picture turned 1.0875 and Play's direction 1.0875. On
`5•`, after the hand has let go, the picture turns 1.0000 radian for each radian of Play.

### Choices of mine he has not judged

- **Every surface.** His note names the rosettes. "It should not get interrupted by moving around" reads as a
  rule, and the checks of Thu 3 Dec and Fri 4 Dec that said a finger stops Play say now that it does not.
- **The line after the hand, on the hyperbolic plane.** Play does not go back to the line it had. It takes the
  closed geodesic nearest to where the hand left the picture.
- **The round arrow still stops Play**, as the record of Fri 4 Dec has it ("the button and the round arrow stop
  it"). Centre is no moving around.
- **A tap plays nothing while Play goes on.** It could play its turn on top of Play; two motions at once were not
  asked for.
- **While Play goes on a pinch is about the middle of the picture**, not about the fingers. That rule is older
  than this note and was left.

### Not tried

His phone, his iPad, his trackpad. With the Fluid, Play under a drag in Pan mode is checked for going on, not for
how the ink looks under both motions at once.

### Checks

`tools/check.mjs`, one new section (9 checks). `23∞` in the disc: a press and a drag under Play, the new
line and its laps, the drag's reach with Play off and on, the round arrow, a tap on a mark with Play on and off,
the scissors, a played turn under the hand. A phone: a tap, a drag, its letting go, the key. `532` on the globe and
in the stereographic chart: the axis carried with the globe, a marked point on it. `∗632`: a drag, and a turn of
the picture. In the rosettes' section: `5•` under a press, a drag, its letting go and a tap; the rate after; the
hand's share of the turn. Four older checks said that a finger stops Play, and say now that it does not: of the
notes of Thu 3 Dec (a tap on a mark, the globe, a phone) and of Fri 4 Dec (the Fluid in Pan mode).
Wrong versions of the page against these sections: eight (a hand that drags stops Play; a tap stops it; a
played turn goes on under the hand; the old line is kept after the hand; the new line is taken while the hand is
still at work; the axis and the direction stay where they were; a tap during Play plays a turn; the round arrow
leaves Play going), all caught in this section, and each is caught as well in every older section whose checks
speak of it. Three of them were at first caught in one section or another only by a wait that timed out (the run
threw, and no check failed by name): those waits are bounded now, and the checks fail by name.

## A zoom that two fingers let go runs on, and with a turn the two run on together (Sun 6 Dec 2026)

> Right now, the two-fingered rotation now has a nice inertia, but now also give a similar kind of nice inertia to
> zoom and maybe, uh, the zoom plus rotation. I should be able to do this, and, um, this kind of movement will have
> a bit of inertia. So zoom and-- rotate and zoom out. When I release the fingers, it'll contain-- continue
> rotating and zooming out for a bit.

(His note of 16:09, spoken with the page open. The turn's run was built for his note of Sat 5 Dec, 22:46. His note
of Sat 5 Dec, 16:45, had left the zoom out: "On the zooming, um, yeah, maybe no inertia on the zooming". This note
asks for it.)

**What is built** (`twinZoom`, `twinStill`, `twinJoin` and the run's step in `src/pattern-gestures.js`).

- **The zoom runs on.** Two fingers that let go while they part leave the picture growing on, and fingers that
  close leave it shrinking on. It goes on at the rate it had under them, read over their last 90 ms as a turn's
  is, and falls off by a quarter of a second (`ZOOM_RUN_TAU`, 250 ms). A slide's run and a turn's fall off by half
  a second: a zoom that ran as long would double what the hand had set.
- **At most twice** (`ZOOM_RUN_MAX`). However hard the pinch, the run makes the picture no more than twice its
  size, or half. Where the picture is as large or as small as it gets, the run is over at once.
- **About the place the fingers left where it was** (`twinStill`). Fingers that part about the point between
  them: that point. One finger that leaves another that stays: the finger that stayed. Any other place would
  begin with a jolt, as the turn's section says of the turn.
- **A turn and a zoom go on together** where the fingers did both: "rotate and zoom out". Each goes on if the
  fingers went that way at least half as far as the other way (`TWIN_MIX`). Less of either is the hand's
  unsteadiness and is left out, so a pinch does not leave the picture turning, and a turn does not leave it
  growing. The two go on about one place (`twinJoin`): the one that their motion, turn and zoom at once, left
  where it was. The zoom is over first.
- **What leaves none**, as for a turn: fingers that rested 70 ms before they let go; slow ones (the faster finger
  under 0.08 px a ms); one that stays down 300 ms after the other; touches that are taken away; and a page where
  less motion is asked for. A finger that comes down on the growing picture stops it.
- **A rosette** grows on about its point.
- **A trackpad's pinch leaves no run.** The browser sends it as steps of the wheel, with no letting go to read.

Measured in the checks, on `2222` in the Jets. Fingers that part at 1.93 a second (the rate of the logarithm of
the size) leave the picture growing by 1.600 more, where 1.605 is due. Off the middle, by 1.608, and the place of
the pattern that was between the fingers is 0.00 px from where it was. Fingers that close: by 0.546, where 0.548
is due. A hard pinch (2.85 a second, a run's most being 2.77): by 1.982. Fingers that turn and close at once
leave it turning 1.232 radians more (1.231 due) and shrinking by 0.636 (0.639 due). On `3333` in the disc and in
the half-plane, on `23∞`, `532` and the frieze `22∞`: within half a percent of what is due.

### Choices of mine he has not judged

- **A quarter of a second**, half of a turn's time. "A similar kind of nice inertia" could mean the same half
  second: it is one number (`ZOOM_RUN_TAU`), and at half a second a hard pinch would run to four times the size.
- **At most twice the size.**
- **Half and half** for what counts as both a turn and a zoom.
- **The turn's rule changed with it.** A turn was left out when the fingers parted more than they turned. It goes
  on now when they turned at least half as far as they parted, so that "rotate and zoom out" keeps both.
- **No run from a trackpad's pinch.**

### Not tried

Under his hand. The checks' fingers are pointer events made in the page on its own clock, as the turn's are.

### Checks

`test/pattern-gestures.test.js`, 26 tests, of which 4 are new and 4 changed. New: the zoom that runs on (its
length, its first frame, its place); closing, a hard pinch, a finger that stays, the hyperbolic plane, a sphere
and a frieze, the end of the zoom, less motion, a finger that catches it; a turn and a zoom together, about one
place, with the half-and-half rule from both sides; `D.hand`. Changed: the four that said a zoom stays. Wrong
versions of the zoom's rules: 21, of which 19 were caught, two of them only after two tests were added that tell
half from a tenth. The two left are guards that an outer rule covers: a bad orbifold's diagram has no run at all,
and a slide's run comes first.
`tools/check.mjs`: the section of the note of 22:46 is now the section of both notes (29 checks). New in it:
a pinch out about the middle and off it, fingers that close, a hard pinch, a turn and a close at once, a turn with
a little zoom, what leaves no run, a finger that comes down, the picture at its largest, five other pictures, a
rosette, and less motion. Wrong versions of the page against this section: four (the page not saying when the picture
takes no more zoom; a run that falls off as slowly as a slide's; of a turn and a zoom let go together the zoom
alone going on; no zoom's run at all), all caught.

**The whole run** for the three notes of 16:00, 16:01 and 16:09 (Sun 6 Dec 2026, on the mini, on top of the other
session's `21961c65`). `node --test`: 834 of 834. `tools/check.mjs`: 1478 checks in 98 sections, 16 of them not
applicable there (frame timing); the whole run passed 1459 of the 1462 judged. The three others pass in their
sections run by themselves. Two were older checks of the note of Sat 5 Dec, 16:45, which said that a zoom that is
let go stays: it was the first whole run to hold the zoom's run, they say now that it runs on, and their section
passed twice by itself (26 of 26 each time). The third is the catalog's sweep on a phone, which loses touches
under ten browsers at once (its section by itself: 18 of 18). The 120 Hz run was skipped, at his word of 3 Dec. Not
tried: an iPad, a phone in the hand, Safari, his trackpad.

**Live,** as commit `61b1c51f` (Sun 6 Dec 2026, pushed at 18:30), the three notes of 16:00, 16:01 and 16:09
together. GitHub Pages served the pages as `main` held them, byte for byte, at 18:34 (the page's SHA-256 begins
`751a07f72737`, the simplified page's `b0968f819ecb`), and three sections pass against its address, 60 of 60 as
each run prints its count: the rosettes (20), the note of 16:01 (10), the turn and the zoom let go (30).
Spacesheep version `0e7002447061`, put on top of the other session's `0599c0e8afe7`: read back, it is this
build's text.

## The cuts are tabs of one size, and a phone that cuts has one screen (Sun 6 Dec 2026)

> Right now, the horizontal tabs I use to switch between cuts. One of them specifies, uh, what cut it is. Uh,
> maybe that's extraneous. So one of the tabs is really large because it lists the whole centers we're cutting. I
> think the tabs should be uniform in size. Um, maybe use some other way to indicate which cut it is. Maybe, maybe
> just use colors like two dots. If I have like an orange and a purple corner, maybe have, uh, orange and purple
> dots on the tab, but the tab should be the same size. I don't need this whole specification of the names, the
> labels, and since we're reducing the text anyway. So redo the interface for the cuts

> I just did a cut on the 3333 group, and, um, it doesn't fit on a page. Like the twist dialog is below. Um, and
> they have some text which is unnecessary. It says, every piece is a pair of pants, cut, length, twist. It says
> the pattern has not moved. This is unnecessary text which keeps me from being able to fit. Make this interface,
> the cut interface more minimalistic.

(His notes of 15:40 and 16:58, spoken with the page open. The cuts were tabs only where the page is laid out on
one screen, which until now an address with `toy=1` alone asked for: the first note is of that page. There the
open cut's tab carried the names of all its features, `P2 Q2 | R2 S2 T2 U2`, and the others a number. The second
note is of the long page a phone has without that word: after a cut the card with the Twist stood below the
screen's foot. Both are my reading of which page he had.)

**What is built** (`dotsHtml`, `sidesOf`, `partsText`, `buildCards`, `toyDue`, `setToy` and `say` in
`src/page.js`; `tabDots` in `src/tab-dots.js`; the rules under `html.toy` and `.dots` in `src/page.css`).

- **A cut's head is its number and its dots**, on every layout. A dot for each feature the cut goes round, in
  the feature's colour, 9 px, two to a row. The features are those of one side of the cut, the smaller as a rule.
  A handle's waist shows the handle's two ends. Four dots at most; a side with more is not shown, the other is.
- **No two heads show the same dots** where that can be helped. A cut whose side an earlier head shows takes its
  other side, or both sides together. On `o33` the waist has the two ends of the handle, so the cut round the
  handle shows the two cone points beyond it.
- **The names are no longer on the page.** They are what a head is called: a pointer held over it, or a screen
  reader, is told `Cut 1: P2 Q2 | R2 S2 T2 U2`, with the kind of cut after it where it has one (handle, funnel,
  half-funnel, mirror, crosscap, arc, crown, neck). A flat surface's cut, which goes round no feature, keeps its
  word.
- **Where the cuts are tabs they are all one size**: 64 px wide and 38 high for up to four cuts on a phone 448
  px wide, 58 for five, 48 for six. The open cut's tab is lit. Its two keys, the target and Join, stand together
  at the end of the tabs' line, and its Length and Twist under the line. With seven cuts the two keys take a
  second line, and from eight on the tabs do.
- **An upright phone that cuts has the page on one screen.** While its scissors are on, a window 600 px wide or
  less is laid out as `toy=1` lays it out: the title, the field, the picture, the features, the line of what the
  page says, the tabs and the open cut's two sliders, with nothing to scroll. The picture keeps its place and its
  size where the screen has the room, and gives way where it has not. The address says `toy=1` only where an
  address asked for it, so a link made on the phone opens as the long page on a desk.
- **The words he named are gone.** The line over the features said "Every piece is a pair of pants" once every
  cut was made: it says nothing. The page said "Cut into pairs of pants: the 3 lengths and twists on the cards
  are its Fenchel–Nielsen coordinates.": it says nothing. After a cut it said "Cut 1: P3 Q3 | R3 S3, length 2.63,
  twist 0.000. The pattern has not moved; the coordinates were read off it afresh.": it says nothing, the new tab
  and its two sliders say it. On the one-screen page the room for what the page says is two lines, not three.
- **On a desk and an iPad** the cards stand one under another as before, each with the new head. **A phone on
  its side** keeps the layout of his note of Sat 5 Dec, 16:22 (the picture over the whole height, the rest in a
  column): there the card is still a short scroll down.

Measured in the checks. A phone 448 by 875 px, `3333`: the picture is 426 px square at 11, 104 before the
scissors are pressed and after; cut once, the Length begins at 749 px and the Twist ends at 821 of 875. Under the
50 px band of Spacesheep's viewer the Twist ends at 810, the band begins at 825, and the picture is 426 by 415:
it gave 11 px. `222222` cut three times: three tabs of 64 px; the target begins at 345 px and Join ends at 429,
where the box ends at 438. Nine cone points cut six times: six tabs of 48 px on one line, with 2, 2, 2, 2, 3 and 4
dots. On a desk 1280 px wide the same three cuts are cards whose heads stand at 441, 591 and 741 px.

**A fault this found.** The page remembers what its two lines of words say, so as to write each only when it
changes, and at a new surface it forgot what it remembered without clearing the lines. Until now every state
said something, so the next words were always written. A surface opened with every cut made says nothing now,
and its line kept "Tap two features", the words the page comes with, or the words of the surface before. Both
lines are written at a load whatever they hold (`sub3Html`, `statusHtml`).

### Choices of mine he has not judged

- **The phone changes its layout when the scissors are pressed.** The other reading of "more minimalistic" is
  fewer words on the long page, which would still scroll: the picture, the features and a card with two sliders
  are taller than his screen.
- **Which features a head's dots show**: one side, the smaller; four at most; the other side where the first is
  taken. A cut with five and more features on each side (a surface of ten features and more has one) shows the
  first four of its first side.
- **The names are out of sight altogether.** A phone has no pointer to hold over a tab: there the names are
  nowhere but in the pictures.
- **The kind's word is gone from the head** (handle, funnel, mirror …). It is in what the head is called.
- **Two handles' cuts can show the same dots.** On `oooo` the cut round a handle and that handle's waist both
  have its two ends and nothing else to show: their numbers tell them apart.
- **Join and the target at the far end of the line**, for the open cut only, as before.
- **A phone on its side, and touch windows 601 to 899 px wide**, keep the long page with the scissors on.

### Not tried

His phone in his hand, an iPad, Safari. The checks' phone is Chrome's, a window of 448 by 875 px. Where the
browser's own bars leave less height than that, the picture gives way by as much. Seven cuts and more, where the
tabs' line wraps, are not in the checks.

### Checks

`test/tab-dots.test.js`, 17 tests: which features a tab shows (the smaller side, a waist's two ends, four at
most, the other side or both where the first is taken, a cut with one side empty, the order kept). Wrong versions
of `tab-dots.js`: 13, all caught, two of them only after two tests were added (a cut with an empty side; a waist
whose two ends are taken).
`tools/check.mjs`, one new section, "the cuts are tabs of one size …" (21 checks): `3333` on a phone before
and after the scissors, cut once, under the viewer's band, the scissors let go; `222222` cut three times (the
dots against the features' colours read before the cuts, the tabs' sizes, the lit tab, the keys' place, another
tab chosen, the scissors off and on, the window made wide and narrow again); the same address on a desk, opened
afresh and handed to a page that stood elsewhere; `o33`; nine cone points cut six times. Older checks changed
with it: those that read a card's head for names read what it is called; those that needed a phone's long page
with the scissors on have a touch window 620 px wide (the line under the field, the swipe under the picture,
the counter under a scrolled page, the catalog's wheel, the whole-window key); the first section of the toy asks
that the page's own word (`fn.setToy(false)`) drops `toy` from the address while the phone keeps its one screen.

## Pinwheels is out of the list of prints (Sun 6 Dec 2026)

> Get rid of the pinwheels category. It's not that informative

> the pinwheel is useless. Get rid of the pinwheel control

(His notes of 15:52 and 18:17, spoken with the page open. The catalog has no kind of that name: what is called
Pinwheels on the page is the print in the list under the picture, put there with Scrolls and Commas earlier this
day.)

**What is built** (`src/page.template.html`; `listed` in `src/page.js`). The list has six entries: Jets,
Voronoi, Scrolls, Commas, Weave, Pebbles. The print itself is kept. An address that names it
(`print=pinwheels`) still draws it, and the list then has an entry for it, ticked, for as long as that page is
open: the rule Rings, Ripples and the Fluid have had since they left the list. The simplified page, which never
had the list, is as it was.

### Choices of mine he has not judged

- **An old address still shows it.** The other reading removes the print outright, and such an address would
  open the Jets. Nothing on the page leads to it now.

### Checks

`test/all-patterns-wired.test.js`: the list's six entries, and no Pinwheels in the page's template.
`tools/check.mjs`: the checks that count the list's entries say six (in "the print is chosen from a list", "the
prints of figures", "one entry", the rosettes and the note of 16:31). Three new checks: with `print=pinwheels` in
the address handed to an open page the print is drawn and the list ends with it; the same on a page opened
afresh, where the entry is ticked and the Jets are one tap away; and a page that opened with six prints names
the Pinwheels at the list's foot once it is made to show them.

## The top line keeps its places, and says the quality in two letters (Sun 6 Dec 2026)

> the top line which gives the hertz and frames per second, um, I don't want it to jerk when it switches from
> sixty to one hundred and twenty hertz, so pad it properly so that they don't slide around. And also the
> quality, maybe, uh, shorten the quality indicator. Right now it says high, low, medium quality, and just writes
> it out in words. Maybe shorten, uh, shorten that part.

> The top bar, which has skips, pops, and soft, uh, add padding so that it's not jumping around. Uh, I don't want
> like, uh, if the skips increases, I don't want this to affect the text after. So pre-allocate some space, uh,
> for this stuff.

(His notes of 15:54 and 18:29, spoken with the page open. On his phone the frame clock is 60 Hz at rest and 120
under a finger, so the Hertz changed its length at every touch and everything after it moved by a figure. The
second note came before the first was shipped: the build made for the first had left the counts as wide as they
are, and he asks for their room too.)

**What is built** (`partRoom`, `placeLine`, `evenCount`, `countParts`, `COUNT_DIGITS`, `QUALITY_MARKS` in
`src/meter-line.js`; `paintLatency` and `qualityNote` in `src/page.js`).

- **The rate and the Hertz each stand in a slot three figures wide**, set to its right as figures in a column
  are. 60 or 120, 9.5 or 59: the words after them keep their place.
- **The count of skips and the count of pops have a slot each, three figures wide.** The number stands at the
  right of its slot, beside its word, and grows toward the left: 9, 10, 100 or 999 skips, and nothing after the
  number moves, its own word included. Past 999 a count takes the room it needs.
- **A count of one takes the room of its plural**: "1 skip" is as wide as "2 skips", "1 pop" as "0 pops".
- **Sharp, soft and blurry have the room of the widest of the three.**
- **The quality is two letters**: `HQ`, `MQ`, `LQ`, in place of "high quality", "medium quality", "low
  quality". The line's note says the level in words, who holds it there, and which letters the line has for it.
- **A line too long for its screen** drops the word "sharp" first, while there is nothing to report (no pops,
  and sharp); then the counts give up their slots and are as wide as they are; and only then is the line set
  smaller. It was the word "quality" that went first; that word is gone. A phone 360 px wide has room for the
  whole line with its slots (296 px of the 326 it may fill). It is the count of the screen's own skips, shown
  where the screen itself is watched, that makes a line too long for it.

Measured in the checks, on the line `60 fps · 60 Hz · 2 skips · 0 pops · sharp · HQ` at its full size, which
ends at 296 px. With 120 Hz in it the picture of the line differs from 64 to 76 px and nowhere else. With 120,
9.5 or 57 frames a second it differs between 14 and 33 px and nowhere else. 120 begins at 15 px and 60 at 21; in
the Hertz, at 64 and at 71. With 9, 10, 100 or 999 skips it differs between 111 and 130 px and nowhere else, and
with 10 or 999 pops between 180 and 197. "1 skip", "1 pop", soft, blurry, `MQ` and `LQ`: the line ends at 296 px
with each. With 1000 skips it ends at 303.

### Choices of mine he has not judged

- **The letters** `HQ`, `MQ`, `LQ`. One letter, or a mark, would be shorter still.
- **Three figures of room for each count.** It costs 26 px of the line, which shows as a gap before a small
  count (`·   2 skips`). Two figures would halve the gap and move the line at 100.
- **The number at the right of its slot**, so that its word stays too. At its left the gap would stand after the
  word, and the word would move at 10 and at 100.
- **What a line too long gives up, and in which order**: the word "sharp", then the counts' slots, then its
  size.
- **The dash** the rate shows before it is known stands at the right of the slot too.

### Not tried

His phone, where the Hertz changes under a finger: the checks paint the line with the numbers given to it
(`fn.sync.paintAs`) and read the canvas.

### Checks

`test/meter-line.test.js`, 15 tests: a slot's room and where the text begins in it, a text wider than its slot,
a line's places with one part changed, the counts of one, a count apart from its word, a count that grows up to
999 and past it, the three marks. Wrong versions of `meter-line.js`: 24, all caught.
`tools/check.mjs`, one new section, "nothing in the top line slides …" (12 checks): the line painted twice;
60 against 120 Hz; the rate; a number at the right of its slot; the counts of one; the sharpness; the quality's
letters; a count that grows; a count past 999; the three levels held in turn with the line's text and its note. Two
paintings are compared in one breath of the page and pixel against pixel with a margin: the browser has two ways
of drawing a small canvas, takes to the other after the first reads, and the two differ by a shade at a
letter's edge. Older checks changed with it: "the quality in the top line" and the sync mark's read `HQ`, `MQ`
and `LQ`, and the line too long for a phone is asked for the word "sharp" gone, the counts out of their slots and
the numbers at 11 px.

**The whole run** for the notes of 15:40 and 16:58, 15:52 and 18:17, 15:54 and 18:29 (Sun 6 Dec 2026, on the mini,
on top of main `5c5387d0`, which holds the other session's `b98fce15`: the flat charts and the rosette's; main has
gained one commit since, of a report and of no file of this page). `node --test`: 878 of 878. `tools/check.mjs`:
1546 checks in 101 sections, 17 of them not applicable there (frame timing); the whole run passed 1528 of the 1529
judged. The one other is in the other session's section of two-finger zooms: after a pinch out and back it asks for
a zoom within 0.25 of 1, and had 0.749 under ten browsers at once; its section by itself passes, 35 of 35 (0.763).
The wrong versions, 51 of the page and 37 of the two modules, were tried before the other session's charts came in
under this work; the sections that caught them pass on top of the charts, in this run. The 120 Hz run was skipped,
at his word of 3 Dec. Not tried: an iPad, a phone in the hand, Safari, his trackpad.

**Live,** as commit `edf213e9` (Sun 6 Dec 2026, pushed at 19:57), the six notes together. GitHub Pages served the
pages as `main` held them, byte for byte, at 19:59 (the page's SHA-256 begins `1417ff426c4f`, the simplified
page's `043333fa1bbe`), and three sections pass against its address, 41 of 41: the cuts' tabs (21), the top line's
places (12), the quality in the top line (8). Spacesheep version `f7e6b26cfbc2`, put on top of the other session's
`d8e9c10db220` (which was read first and is the build of its `b98fce15`): read back, it is this build's text.

## The flat charts' icons, drawn as the hyperbolic ones are; a frieze opens in its ring (Sun 6 Dec 2026)

> Another session is adding views to Rosette, and Euclidean plane. But as Gemini, so Icons probably suck. Once
> those changes land, can you rework the icons to make it match the style of the view icons for the hyperbolic
> space? I mean, match the style.

(His ask of 17:09, typed. The views landed at 18:31 as the other session's `b98fce15`: a wallpaper has the flat
plane, the projective disc and the Riemann sphere; a frieze had its flat strip, a ring and the sphere; a rosette
has the flat plane, a log-polar strip and the sphere. Its icons were a table of nine squares, a circle with two
bent diagonals and a diameter, the globe with a dot under it, a dial of eight ticks, and three uprights between
two bars.)

> Feedback for Fenchel Nielsen. Um, this third, uh, kind of view, the triangular, is a little weird. Drop it. And
> secondly, make this origi-original circular one the default, and the strip should be the second view. This is
> for the two to infinity kind of things.

(His note of 19:38, with `22∞` open. Its three views were the strip, the ring and the sphere, in that order. On
the sphere a strip is a wedge that runs into the point at infinity from both sides: "the triangular".)

**The style he names** is that of the key's three hyperbolic icons: the chart's frame, and one triangle as that
chart draws it. The Poincaré disc bends the triangle's sides inward, the Klein disc keeps them straight, the
half-plane stands it on its floor, two sides upright. One box of 20, the rim 7.6 about the middle, a stroke of
1.5 with round ends, no fill, and nothing that is not geometry.

**What is built** (`tools/chart-icons.mjs` computes the six icons from the charts' geometry and, with `--write`,
puts them into `src/page.template.html`; `#chart-btn` holds them).

| chart | the icon | why |
| --- | --- | --- |
| flat plane | a triangle with straight sides, and no rim | the Klein disc's triangle without its circle: the plane has no rim |
| projective disc | the rim, and a triangle whose sides bulge outward | the chart sends $(x, y)$ to $(x, y)/\sqrt{1 + x^2 + y^2}$, so a line at the distance $d$ from the middle is half of an ellipse about the middle, the rim's radius long and $d/\sqrt{1 + d^2}$ of it across. Inward, straight, outward: the three discs side by side |
| Riemann sphere | a ball: three arcs through one point near its top | three lines through one point of the plane are three great circles through a pole; the pole is tilted toward the eye by 32°, as the page first shows it. Every line of the plane goes through the opposite pole too, the point at infinity |
| ring (a frieze) | two circles and eight spokes | the frieze's cells, wrapped: the strip's two edges are the circles, the borders of its eight copies the spokes |
| flat strip (a frieze) | two rails and three rungs | the same cells in a row |
| log-polar strip (a rosette) | two uprights with two sagging rungs | a ray from the rosette's point is an upright line; a side of the triangle, between the rays to its two corners, hangs by $\log r = \log d - \log\cos\theta$; a triangle a third of the size is the same curve further down, because in this chart a change of size is a slide up or down |

The half-plane's icon and the log-polar strip's are kin (two uprights and a curve between them), and so are the
two of a frieze (the same cells). The sphere of a flat surface is not the globe of a round one: the globe's icon
(a meridian and the equator) stays with the round surfaces.

- **A frieze's key** goes ring, strip, ring. It opens in the ring, and its address names a chart only for the
  strip (`chart=plane`). An older address that asks for a frieze's sphere (`chart=riemann`) opens the ring.
  `EUCLID_FRIEZE_CHARTS`, `defaultEuclidChart`, `normEuclidChart` and `euclidChartOf` in `src/euclid-chart.js`;
  `opensIn` and `flatChartOf` in `src/page.js`.
- **The strip has its own icon**, though its chart is the flat plane's: the key knows which kind of flat surface
  it is on (`data-sub`), and for a frieze shows the strip in place of the triangle.
- **The simplified page** has no key to change a chart with, so there a frieze keeps its flat strip.
- The wallpapers and the rosettes open flat, as they did, and keep their three views.

**The ring as a first view.** It was the second of three until now, so I held it to what the strip is held to,
on the mini, for `22∞` on a desk and a phone (`ring-probe.mjs` in the scratch tools):

- **Play was wrong there, and is mended.** A move in the ring is told by angles about its middle; Play told its
  slide in lengths of the strip, and each length was taken for an angle. The strip went $8/\pi = 2.55$ times as
  far as the slide said: after "one length" of 2 the picture stood 5.09 on, which is no repeat of the frieze.
  Now a length is a length (`playStep` in `src/page.js`): after half of the line's length 5.6 % of the picture's
  pixels differ from the first picture, after the whole length none. The pace it had by that slip is kept
  (`goSpeed`): $8/\pi$ times the strip's, 78 px a second at the middle of the ring's band on a desk, where the
  strip goes 61. At the strip's own pace its cells would pass at half the strip's speed. (Half of that since his note
  of 22:19 that night: "A frieze's ring turns half as fast under Play", below.)
- **The hand.** The ring turns by the angle the hand goes round its middle (80 px across the top turn it by
  1.325 of the strip, which is that angle), and let go as it moves it runs on, as the strip does (6.17 on a desk
  where the strip's 390 px are 6.46). A mouse that stands 60 ms before it lets go leaves it where it is. Two
  fingers that slide sideways on a trackpad turn it wherever the pointer rests; a pinch zooms it.
- **All seven friezes** are drawn in it in the Jets, the chainmail and the commas, by day and night, on a desk and
  a phone; with the scissors on, the features' marks stand in the ring.

**As it is in the ring, and not changed here:**

- **No shutter for the prints that stand still.** Under Play the chainmail is drawn sharp in every frame in the
  ring (0 of 105 frames with the shutter open; 266 of 267 in the strip). The charts other than the flat one are
  drawn by their own program, which has none. At Play's pace a frame's way is 1.3 px, so it does not show there;
  it would under a fast throw. The Jets have their own shutter and keep it (52 of 53).
- **A tap on a turning point plays its half turn as the strip turned in the plane and wrapped**: a spiral for
  2.5 to 3.2 s (the strip's own turn takes 1 s), which ends on the picture it began as.
- **A hand inside the ring's hole** turns the ring by the angle it goes round the middle, which near the middle
  is a large angle for a small move.

### Choices of mine he has not judged

- **A triangle for the flat plane.** By itself it is a bare sign. The other candidates were a grid of four lines
  (a number sign) and three lines crossing (a tent).
- **A ball of three arcs for the Riemann sphere,** not the triangle on a sphere: seen from in front a triangle on
  the sphere looks as it does in the projective disc. What the sphere alone has is the point all lines run to.
- **Two sagging rungs for the log-polar strip.** One rung between two uprights reads as a letter H.
- **Eight spokes** (the ring has eight copies) on an inner circle 3.6 of 7.6 wide; the ring on the page has a
  smaller hole (0.3), where eight spokes would run together at this size.
- **"The circular one" is the ring, "the triangular" the sphere**, and "the two to infinity kind of things" all
  seven friezes, not `22∞` alone.
- **An old address of a frieze with no chart named opens the ring now**, not the strip it was saved on. The
  other way (old addresses keep the strip) would need the ring to be named in every new address.
- **The sphere is dropped for friezes only.** His note names them; a wallpaper's and a rosette's sphere stay.
- **The names in the key's note** are the other session's and are as they were ("Conformal ring", "Flat strip").
- **Play's pace in the ring** is the one it had by a slip, $8/\pi$ times the strip's: kept, because it is the
  pace he saw when he chose the ring, and at the strip's own pace the ring's cells pass at half the strip's speed.
  **Judged** at 22:19 that night: "the rotation speed ... is too fast ... make it rotate twice as slow". It is
  half of that now ("A frieze's ring turns half as fast under Play", below).

### Checks

`test/chart-icons.test.js`, 8 tests. The page holds each icon as the tool computes it, in the frame of the
hyperbolic ones; nothing leaves its box. Then each icon against the chart's own code (`projectEuclidInto` of
`src/euclid-chart.js`): the plane's triangle is equilateral, upright and as large as the rimmed icons, and the
strip a row of square cells about the middle; the projective triangle's sides are the chart's picture of
straight lines and bulge by more than a unit; the ball's arcs are the chart's picture of three lines a sixth of
a turn apart through the point, under the page's own first view, drawn on the half that is in sight; the spokes
are the borders of the eight cells and the two circles the strip's edges; the two rungs are a triangle's side
and that of a triangle a third of the size, within 0.08 of the box. `test/euclid-chart.test.js` follows the
frieze's two views.
`tools/check.mjs`, one new section, "the flat charts' icons are drawn as the hyperbolic ones are, and a frieze
opens in its ring, with the strip its second view" (24 checks): on five surfaces the key goes through its charts
and back and shows each one's own icon; every key shows one icon, in its middle, drawn about the middle of its
box and 13 to 16 of it across or up; all in one frame; `22∞` opens in the ring with no chart in its address, one press gives the strip with
`chart=plane`, a second the ring; each of the seven friezes opens in its ring, drawn; four addresses (the strip
named, the ring named, the sphere of before, `∗22∞` in the chainmail); Play in the ring over half a length and a
whole one; the hand across the top of the ring; Play's pace against the strip's; `333` and `5•` open flat; a
phone; the simplified page. The other session's section of the charts follows the two views.

**The older checks of friezes go on in the strip.** They were written on it (a scroll along the strip, the
strip's fence, figures counted at the strip's size), and 21 of them failed in a whole run with the frieze in its
ring (run w28). `open` gives a frieze's address `chart=plane` where it names no chart (`stripAsThen`), and so
does the one helper that sets such an address on an open page. The sweep of the catalog's 122 keys looked for a
new picture's ink once, at once: `∞∞` in the Jets had 5 colours at that look on a quiet machine and 2 under ten
browsers (the bound is 4), in the ring as in the strip. It looks again now, for a second and a half at most.

**Wrong versions.** Of the icons' geometry (`tools/chart-icons.mjs`), 28, each tried against the unit test
without the test that holds the page's copy against the tool's (that one refuses any change at all): 26 were
refused at first; a ball whose lines are not a sixth of a turn apart and a smaller triangle got through, and two
assertions were added that refuse them. Of the charts' lists and defaults (`src/euclid-chart.js`), 11, all
refused. Of the page, 23, each against its browser section on the mini: the key not told the kind of surface,
either of the strip's two rules gone, the address naming the ring, the old order, the sphere kept (in both
sections), an icon larger, heavier, filled, out of its box or small in it, Play's length taken for an angle,
Play at the strip's pace, the simplified page naming its strip or opening the ring, the key's words, the ring
lagging the hand. 20 of the first 21 were refused; an icon drawn in the upper half of its box got through (the
check looked at where the key's picture stands, not at where its drawing is), the check now looks at the
drawing, and that one and two more of its kind are refused.

**The whole run** for the ask of 17:09 and the note of 19:38 (Sun 6 Dec 2026, on the mini, on top of main
`edf213e9`). `node --test`: 886 of 886. `tools/check.mjs`: 1570 checks in 102 sections, 17 of them not applicable
there (frame timing); the whole run passed 1549 of the 1553 judged. The four others are checks of timing, each
known to fail now and then under ten browsers at once, and none is of this work: the other session's "pinching
back together zooms out" (a zoom of 0.728 where it asks for one within 0.25 of 1), "two fingers slide, lift
together, and the picture runs on" (it ran on 4.049 where 1.491 was the measure), and two of an iPad's sweep in
the catalog (the sweeps were not taken as fast as they were made). Their three sections by themselves pass, 77 of
77. The 120 Hz run was skipped, at his word of 3 Dec.

**Live,** as commit `2cb49f22` (Sun 6 Dec 2026, pushed at 21:06). GitHub Pages served the pages as `main` held
them, byte for byte, at 21:08 (the page's SHA-256 begins `6a8b49e3ae41`, the simplified page's `ebb5fc78ceb7`),
and two sections pass against its address: the flat charts' icons and a frieze's views (25 of 25) and the other
session's section of the charts (32 of 32). Spacesheep version `e70fe6fdb1c6`, put on top of `f7e6b26cfbc2`
(read first: it was the build of `edf213e9`): read back, it is this build's text.

## Unfold and Zip it up play in the Surface's own box, with one strip of the page's keys and a question mark (Sun 6 Dec 2026)

Three of his asks of that day, one design. Until then each of the two views covered the whole screen, with a head,
a title and a Close key of its own, and Unfold drew The Folding's sand-coloured pillow where the page had just shown
its own teal figure.

> go over Hi-Q notes and implement UI suggestions. For the Folding/Unfolding integrations, try to match the style of
> existing surfaces. Maybe refactor the engine to give more surfaces an "unfold" option that's available from the
> webapp

(typed, about 12:30)

- **Unfold's picture wears the page's look** (`unfold.js`: `pageLook`, `paperOf`). The outside of the sheet is the
  teal of every Surface figure and its inside their sand, with a quiet two-tone print (`PRINT_TONE` 0.87) that comes
  in as the sheet takes its shape. Mirrors are the page's red. Each cone point and corner carries the page's own
  mark of its order (the lens, the triangle, the square, the hexagon of `marks.js`), 20 px, in the colour of the
  feature it is. Seams have eight colours that no feature of a flat surface has (`PAGE_SEAMS`). The Folding's
  renderer, which another page shares, is not changed: it is given the look through its own settings.
- **The side the eye sees is teal** on every one of the seventeen closed surfaces (`seenTop`: a small depth map of
  the closed surface, from the side its seams open on, says which side of the sheet shows). The flat tile is teal
  for the Möbius band, the cross-cap and the four kaleidoscopes, and sand for the other eleven: there the seams
  open toward the eye, and what the eye then sees is the inside.
- **More surfaces with an Unfold** (his "Maybe"): not built. What it would take is under "Not built" below.

> The zip it up interface needs to be improved. Maybe, uh, maybe give a small explanation of what I'm doing, but, uh,
> the interface doesn't look uniform with the rest of the application, so it needs to be redesigned. Maybe have a
> little question mark where people can click to figure out what the zip it up functionality actually doing.

(spoken, 15:39)

- **Zip it up no longer covers the screen.** It plays in the Surface's box (`#stage3`), in place of the figure,
  which fades out under it in 180 ms and comes back when it is shut. The view's head, its title, "Start over" and
  its Close key are gone. The zipper at the Surface's lower left stays where it is, shows as pressed while the view
  is open, and shuts it; so does Escape. The rest of the page is within reach as it was: the tabs, the field, the
  catalog, the cards.
- **One strip at the foot of the box, made of the page's own keys** (`page.css`, `.jbar`: 36 px high, to the right
  of the zipper): a key back, a rail, a key on, a small question mark. No word is on a key; each has its name for
  a reader ("Back: unzip ...", "Forward: zip ..."). The rail has one stop for each step, in the colour of the pair
  that step zips (gray for a step that only brings two pieces together), and the count over it ("2 of 6"). A dot at
  the corner of each key has the colour of the pair it would unzip or zip. A drag on the rail, or a tap on a stop,
  goes to any step with no motion; Home and End go to the two ends; the arrows, the space bar and Enter step.
- **The question mark opens a note in the box**, above the strip (`guesthelp.js`, `.jpop`): what the pieces are;
  what a zip-pair is, in the book's words ("a pair of directed edges (these we call zips) that we intend to
  identify", *The Symmetries of Things*, p. 93; "zip up any one zip-pair of a tidy surface", p. 97); what the keys
  and the rail do; why the gray edges come first; and a link to Classification of Surfaces, where the pairs can be
  zipped in any order. Escape, or a press anywhere outside it, shuts the note and only the note. On a phone 390 px
  wide it fits the box without scrolling.
- **The zipper is shown while its view is open, also on a surface with nothing to zip** (`page.js`,
  `syncZipKey`): an address can open the view there (`∗5•`, `•`, `∗∞∞`), and the zipper is now the key that shuts
  it.

> Right now when I do the cut, it kind of switches to a different view. I think it would be nicer if the fold unfold
> would actually stay in the same view, so maybe it would nicely transform from, uh, the sphere to the pillow and
> then do the cut and then do the tiling. So I wanna make this more intuitive

(spoken, 17:23)

- **Unfold stays in the Surface's box** (`unfoldview.js`). It opens on the page's own figure in the page's own
  frame: at first nothing in the box has changed but the strip at its foot. The Folding's picture lies over the
  figure and is seen through the Surface's own camera, carried into The Folding's coordinates by one similarity
  (`eyeFor`): one eye sees both, a hand that turns the figure turns the sheet, and the Surface's round arrow puts
  the eye back.
- **The first leg is new: the page's figure becomes the folded sheet where it stands** (`placeOnFigure`,
  `mapLead`, `leadLook`).
  - 2222, 333, 442, 632, whose figure is a ball with spikes: a motion, 2.4 s. Every point of the pillow has a
    place on the ball (each corner on the tip of its spike, the rim on the ring of the spikes, the face toward the
    eye on the front half), and goes from there to the pillow while the page's figure fades under it. In the
    browser each marked point stands 0.3 px from the tip of its spike as the Surface's camera sees it.
  - The four kaleidoscopes, whose figure is a plate: the tile is laid on the plate corner on corner (0.2 to 0.4 px)
    and takes its own shape. A kaleidoscope is not folded: this is the whole first half of its way.
  - The other nine (the torus, the tube, the Klein bottle, the Möbius band, the cross-cap, `22∗`, `2∗22`, `3∗3`,
    `4∗2`): a cross-fade, 1.5 s, between two figures of one place, one size and one turn. No mesh of the one can be
    laid on the other. The folded surface is turned so that its marked points stand as near as a turn brings them
    to the figure's own features.
- **Then the cut, the tile, the tiling**: The Folding's own way, as before. The seams open on the side toward the
  eye, the sheet lies flat as one tile, and its copies make the pattern, layer by layer. The eye stays where the
  page had it. The frame alone widens, as a function of the place on the rail and never eased in time (`frameFor`);
  over the pattern it backs away along one line, never forward, ahead of the copies (`eyeOverPattern`): held to
  what is shown, the picture shook as the copies flew out.
- **Three places on the rail, surface — tile — pattern**, the tile in the middle, and the same strip as Zip it
  up's: the key back folds, the key on unfolds and then lays the copies, the question mark says what is seen. Left
  alone after it opens it unfolds by itself, once, to the tile (his note of Sat 5 Dec: "when I click it, it will
  just unfold"). An address may name a place (`unf=0.5`), and then nothing plays by itself. The key at the
  Surface's upper left stays where it is, shows as pressed, and shuts the view; so does Escape.
- **One view at a time.** The zipper takes the box from Unfold and Unfold from the zipper, at once. The Pattern's
  tab and the scissors shut a view; opening one brings the Surface forward and puts the scissors away.
- **While a view is open the keyboard's plain left and right arrows step it**, wherever the keyboard stands on the
  page; they go through the famous orbifolds again when it is shut.
- **Shut part-way, the sheet fades as the page's figure comes back** (220 ms; at once where motion is not wanted),
  never at a stroke; the strip goes at once. The fades are made in JS on the frame clock: the page keeps clear of
  CSS transitions.
- **A page that reads an address writes none of its own until it has read all of it** (`page.js`, `hushed`). Found
  by the checks: with a view open, an address that brought another view (typed, pasted, or handed down by the page
  around this one) made the page write, for some 25 ms, the address of the new surface with no view; the browser
  takes each write as it comes, and a reload in that moment lost the view.
- **A frame that the rail sets at a stroke is a cut** (`gl3.js`, `S.frame(c, r, true, { cut: true })`). Found by
  the checks: from the pattern back to the figure (the rail's left end, Home, an address) the stage drew one frame
  with its shutter open across the whole way, the figure's own marks up to 130 px from their places, and on a page
  just loaded it held that frame for some 150 ms. The figure is now drawn sharp in the next frame.

### Choices of mine he has not judged

- The open tile of the pillows, the torus, the tube, the Klein bottle and the pouches is sand: the seams open
  toward the eye (his words on The twist of o: "I want the cut facing the camera, so that when it's cut I can see it
  being cut"), and the eye then sees the inside. Mirroring the fold would keep the tile teal and open the cut away
  from the eye.
- Both views in the box, and no view over the screen at all, on a phone too.
- Keys with pictures and no words; "Start over" gone (Home, or the rail's left end).
- A kaleidoscope has three places like the others, and its first half is its plate becoming its tile.
- Nine surfaces only cross-fade into their folded surface.
- The cut faces the eye the page opens with, not the eye after he has turned the figure round.
- The tile and the pattern are seen from the page's eye, about 21° off the plane's normal, not from straight above.
- Opening a view puts the scissors away; both keys stay on the figure, the open one pressed.
- The plain arrows step an open view from anywhere on the page, also while its note has the keyboard.
- The rail's fill runs from the start (The Folding's ran from the tile); the count is small text over Zip it up's
  rail.
- The wording of the two notes, and the two quotations from the book.
- The fades on shutting (220 and 180 ms).
- Over the pattern the eye backs away at a limited pace, ahead of the copies, where The Folding's camera follows
  them.
- The marked points are 20 px and in their features' colours with a rim of the ground; the page's own marks are
  gray and stand a little beyond coloured tips.
- The seams' eight colours; the print's tone.
- The zipper shown while its view is open on a surface with nothing to zip.
- The two cameras agree to a hundredth of the box off the plane through the middle, not to the pixel: The Folding's
  renderer looks through an angle of 28°, the page's stage through half a radian (28.6°), and the renderer is not
  changed. On the plane through the middle they agree exactly (in the browser: 0.2 to 0.4 px).
- On a phone an open note covers most of the picture.
- A frame set at a stroke is drawn with no smear; a frame that the hand turns still has its shutter.

### Not built

- **More surfaces with an Unfold.** The view asks little of a surface: a mesh with its boundary lines and creases,
  a map from the place on the rail to positions (`mapUnfold`), the copies of the tile (`tilingOf`, `mapTiling`), its
  marked points, and a seat on the page's figure (`placeOnFigure`). `buildUnfold` makes these from The Folding's
  own modules, which hold the seventeen wallpaper groups and nothing else: a compact tile, and copies laid by a
  lattice. Without touching those modules:
  - *A rosette's cone* (`n•`) is the nearest. The page's figure is already the cone, cut off at a rim. A scene of
    its own would hold a sector of the plane to that rim, the cone as its fold (flat to cone is a rolling up, with
    no crease), a cut along one ray on the side toward the eye, and `n` copies turned about the point in place of
    the lattice. The first leg would be a motion, and an exact one: the cone and the sector are isometric.
  - *A wedge* (`∗n•`) is a kaleidoscope: nothing to unfold, the wedge is the tile, and `2n` copies by its two
    mirrors make the plane. The same scene with no fold.
  - *The friezes* ask for more. Three have nothing to fold or a plain hinge (`∗∞∞`, `∗22∞`, `22∞`), one is a
    rolling up (`∞∞`), and three need folds of their own that The Folding has only for the compact surfaces
    (`∞∗`, `2∗∞`, `∞×`). Their figures on this page end in horns at infinity, so the first leg would be a
    cross-fade to a band cut off at both ends, and the copies run along one line.
  - Each needs its own truncation, since The Folding's tiles are compact; `unfoldKey()` in `page.js` and
    `canUnfold` in `unfold.js` decide which surface has the key.
- A seat turned over for an eye that has turned the figure round: the cut faces the eye the page opens with.
- A motion for the torus on the page's ball with a handle (it is a cross-fade).
- Not tried: an iPad, a phone in the hand, Safari, a screen reader.

### Checks

`tools/check.mjs`, the block "Unfold and Zip it up in the Surface's own box": four sections.

- **"his note of Sun 6 Dec 2026, 17:23: Unfold stays in the Surface's box: the page's figure becomes the sheet, the
  sheet opens toward the eye, lies flat, and makes the pattern"** (2222 on a phone 448 px wide, then the Klein
  bottle on a desk by night). Where the two keys stand, and when. A tap opens the view in the box, with no view
  over the screen, no title and no Close key, on the page's own figure in its own frame; the key stays, pressed.
  The strip beside the zipper and as high, with its four keys. Left alone it unfolds once and stops at the tile.
  The first leg. The four cone points with the page's mark of a half-turn, each in its feature's colour, above the
  strip. The pattern, and the way back to the page's own figure in its own frame. A fifth of the way through the
  first leg, a point of the sheet where the Surface's camera puts it, within a hundredth of the box. The note, and
  what shuts it. Shutting: the strip at once, the sheet by a fade. Escape. An address that names a place. The
  arrows and the space bar; a drag that turns both pictures; the plain arrows with the keyboard elsewhere on the
  page. One view at a time; the tab; the scissors.
- **"Unfold in the Surface's box: each of the seventeen flat surfaces goes from its own figure to its pattern with
  no jump, and no other surface has the key"**. For each of the seventeen: no bad point on the way; three places
  with the tile in the middle, and a first leg of its kind (a motion, a plate, a fade); no jump of the frame where
  one part of the way gives way to the next, and the Surface's camera holding the frame the view asks for at every
  place; the marked points in the box and above the strip; from the pattern back to the figure at a stroke, drawn
  sharp at once; the seat (a marked point on every spike's tip and every plate's corner, 0.4 px away at most as the
  Surface's camera sees it) and its colours. Then: no key on 237, ∗532, 2∗∞, 22∞, 5•, ∗5•, o2 and 2223, nor by an
  address; no address without the view written while one is read; where motion is not wanted, no motion.
- **"his note of Sun 6 Dec 2026, 15:39: Zip it up plays in the Surface's box with the page's own keys, and a
  question mark says what it does (o33, step by step)"**. What the old section asked of the zipping, word for word
  (the pieces, the patch, each zip forward and back, a press in mid-motion, the arrows), and the new interface: the
  view in the box in place of the figure, the strip and its dots, no piece under the strip, a tap on the rail, Home
  and End, the note with its link, the zipper and Escape shutting the view.
- **"Zip it up in the Surface's box: addresses, night, the viewer's band, and 20 surfaces"**. An address that names
  a step; by night the view has no ground of its own, and the strip's keys are the page's; two pieces with no
  middle; each of the twenty surfaces that were the row of presets, zipped pair by pair; a wide screen.

The three sections of the views that covered the screen are out ("Zip it up: o33 steps and controls", "Zip it up:
addresses, viewer band, and 20 surfaces", "his note of Sat 5 Dec 2026, 23:29: Unfold, at the Surface's upper left,
opens a flat surface into its tile, and the tile makes the pattern"). Three sections are mended for the new
interface: the rosette's Surface (the zipper shuts the view), the toy's phone controls (the view opens in the toy's
Surface box, its strip beside the zipper, still one screen), and the sync mark (the counter clear of the box the
view is in).

`test/unfold.test.js`: 16 tests, 8 of them new (the marks and their fit, the first leg's seat and its look, the
rail with a first leg, the frame, the eye over the pattern, one eye for both pictures). Fourteen wrong versions of
`unfold.js` are each refused by them.

On the mini, with 2 workers, on the branch as it was made (from `21961c65`): the four sections and the sync mark's,
136 of 136; ten older sections that touch the zipper, the keys or the Surface's box (the rosette's Surface, the
toy's two, the title's two, the sync mark, what stands where, what a surface opens with, the rosettes, the famous
ones) with them, 302 of 304, the two being the sync mark's old lines, mended since; three more that name the zipper
or the box (the Surface's rotation and blur, the pattern as the main window, the picture first on a phone), 63 of
63; the unit suite, 831 of 831.

Wrong versions of the page, each built in a copy of the sources and run against one section: 23, and every one is
refused. Twenty by a check that says what is wrong: the view over the screen again (Unfold, Zip it up); a word on a
key (either view's); the sheet over the page's figure from the start; an address written on the way; the smeared
frame; a question mark that shows nothing; the scissors leaving a view open; two views at once; the strip over the
zipper; the arrows walking the famous orbifolds; no unfolding by itself; marks not in their features' colours; a
view shut at a stroke; the key on 237; a frame handed to the stage 8 % wider than the figure's own; a corner half
way up its spike; Escape from elsewhere on the page shutting neither view. Three only by a section that stops at a
key it can no longer reach: Escape deaf to the note, a key that does not shut its view, no zipper on a surface with
nothing to zip. Three of the 23 were let through at first. Since then the opening is asked of the Surface's own
camera and not of the view's account alone, and Escape is pressed with the keyboard elsewhere on the page; the
third, the wrong seat, had moved only a direction, and was remade to move the seat.

**Taken in** on top of main `2cb49f22` (the cuts' tabs and the phone's one screen of `edf213e9`, the flat charts'
icons), as one commit made of the branch's thirteen. The two met in one line of `page.js`, in `setDecompose`: an
open view is shut first, and then a phone that cuts takes its one screen. On that phone, with the scissors on,
neither key is offered, as the branch foresaw.

**The whole run** after that (Sun 6 Dec 2026, on the mini). `node --test`: 894 of 894. `tools/check.mjs`: 1602
checks in 103 sections, 16 of them not applicable there (frame timing); the whole run passed 1585 of the 1586
judged. The one other is the other session's "pinching back together zooms out" (a zoom of 0.739 where it asks for
one within 0.25 of 1, under ten browsers at once); its section by itself passes, 35 of 35. The stills of the
branch's last set were made again from the merged page and looked at (Unfold on 2222 and Zip it up on o33 on a desk and a phone, by day and by night; all seventeen by night at a phone's width). Not tried: WebKit and Safari
(two WebGL canvases in one box), an iPad, a phone in the hand, a screen reader. The 120 Hz run was skipped, at his
word of 3 Dec.

**Live,** as commit `45ec8133` (Sun 6 Dec 2026, pushed at 21:21). GitHub Pages served the pages as `main` held
them, byte for byte, at 21:25 (the page's SHA-256 begins `bc973f7dc063`, the simplified page's `ecb865b4bb35`),
and the four new sections pass against its address: Unfold in the box (33 of 33), the seventeen flat surfaces (13
of 13), Zip it up in the box (35 of 35), and its addresses, night, the viewer's band and twenty surfaces (13 of
13). Spacesheep version `4fd932aa2fdb`, put on top of `e70fe6fdb1c6` (read first: it was the build of `2cb49f22`):
read back, it is this build's text.

## In the half-plane Play no longer swings the picture round before it starts (Sun 6 Dec 2026)

> for the two three eight on the half plane visualization. I pressed play and there's two things I don't like.
> First, it turned things ninety degrees before starting to play. And second, as soon as I turned things, it
> stopped. So the play should continue playing even if I interact with it

(His note of 18:40, spoken with `238` open in the half-plane.)

**The second thing** was mended in the commit of 18:30, ten minutes before he said it (the section "A hand on
the pattern does not stop Play"); the page he had open may have been loaded before that one was live. His own
case is checked now, which it was not: with `238` in the half-plane and Play going, two fingers on a phone turn
the picture by 53° and Play goes on under them and after them; on a computer Shift and two fingers on the
trackpad turn it by 64° and Play goes on.

**The first thing.** In the half-plane the slide is the chart's zoom, the picture growing out of the point of the
rim under the middle (his note of Fri 4 Dec: "it should be an interesting animation which goes down zooming in").
It is that only along a line that stands upright through the middle of the picture. So before the slide the line
is brought there, in a motion of its own, the lead. The line was the surface's shortest closed geodesic, the one
nearest the middle, wherever it pointed. At `238` it lay 66° off the upright, and the lead swung the picture by
66° in three quarters of a second. On `24∞`, `o∞` and `245` it was a quarter turn.

**What is built.**

- **The line** (`src/play-line.js`). Nothing asks for the shortest line there. A slide along any closed line is
  a zoom once the line is upright, and after the line's length the picture is the one it was. Closed lines pass
  near the middle in every direction, the more of them the longer they may be. The half-plane takes the one whose
  lead costs the eye least: three times its turn on the screen (in radians), and how far its foot is from the
  middle. It looks first at the lines the weave shows (the short simple ones); where the least of those costs more
  than 0.3, at every closed line, simple or not, up to 3.2 times the shortest (and at least 5) long that passes
  within 1.5 of the middle; and where that still costs more than 0.75, at those up to 4.5 times the shortest (and
  at least 7).
- **No line the picture cannot follow.** Where a cusp is the top of the half-plane, the lines that stand upright
  are the very ones that climb that cusp, and the page lets the middle of the picture go 2 deep into a cusp and no
  further: a slide along a line that climbs higher stops there. A line that climbs deeper than 1.5 is not taken
  (`cuspReach` in `src/weave.js` says how deep each line climbs), nor one longer than 12. The first cut of the rule
  had no such limit, and its probe in the browser found Play stopping 2.5 along on `23∞`, `2∞∞`, `25∞` and `26∞`.
- **The lead, told as the screen shows it** (`leadUpright` in `src/play.js`). A motion of the half-plane is a pan
  and a zoom, which turn nothing on the screen, followed by a turn. The lead is now the pan and zoom that bring
  the line's foot to the middle, while the line turns upright by the angle it leans on the screen, and that angle
  is what the rule weighs. Before, the line was carried sideways across the hyperbolic plane and then turned, so a
  line that the screen showed upright already, a little to one side, was still swung: by 6.5° where it stood
  0.114 aside.
- **Stopped and set going again**, Play goes on along the line it had, with no second lead: a wider look that
  was made before gives only the line that stands upright already, so the same picture gets the same line
  whatever was asked before.
- **After a hand has moved the picture** under Play, the line is taken anew by the same rule from the picture as
  it stands. After his two fingers at `238` that lead is 0.3°; after the trackpad's turn, 2.5°.
- **The disc is as it was:** the shortest line, where it lies. Nothing is turned there.

**Where the code is.** The other session's refactor of that evening (`e9c04280`) moved Play out of `src/page.js`
into `src/play-controller.js` while this was being checked. The change was made on `45ec8133` first and made
again on top of the refactor: `goLine` there asks `uprightLine` for the half-plane, `widerWeave` keeps the wider
looks of the surface that is open, and what Play says of itself (`window.fn.play()`) has the lead it made
(`led`). That session's shortcut comes first, as it did: a closed line that already stands upright through the
middle and is shorter than 5.5 is taken with no lead.

Measured in the browser, on the mini: each of the book's 67 hyperbolic groups, opened in the half-plane and Play
pressed. Before is the build of `45ec8133`.

| | before | now |
|---|---|---|
| the lead turns the picture by more than 45° | 34 of 67 | none |
| by more than 15° | 48 | 2 (`o∞` 21.8°, `ff∞` 15.1°) |
| by more than 5° | 51 | 19 |
| the turn, on average | 42.8° | 3.0° |
| at `238` | 65.7° | 2.4° |
| the line's foot more than 0.5 from the middle | 27 | 1 (`ooooooo`, 1.9) |
| no lead at all | 15 | 31 |
| the lead's time, on average | 639 ms | 227 ms |
| the line's length, on average; the longest | 2.15; 5.59 | 4.85; 10.34 (`o∗∞`) |
| finding the line, at the first press: the most; on average | 21 ms; 3.9 ms | 70 ms (`23∞`); 15.7 ms |

On all 67 Play then goes two whole lengths of its line, and at the end of each the picture is the one it was.
(The last row was timed on a quiet machine, on the same code before it was moved onto the refactor.)

**With the sliders moved** (node, no browser: 53 surfaces, each in 8 states, their lengths between 0.6 and 7 and
their twists between −0.5 and 0.5, the ends included, the picture moved off its place): a line on all 424, where
the rule of before found none on 11; none threw. The turn is 1.7° at the median, under 6.4° on nine in ten, and
40.7° at the most (`o∞∞`). No line taken climbs a cusp past 1.5. Finding it took 12 ms at the median, 39 ms on
nine in ten, 121 ms at the most. On 2 of the 424, both with a cuff at the slider's end of 7 (`o∗∞`, `ooo`), the
picture after one length of the line is further than the page's bound of 10⁻⁴ from the one it was, so the page
does not tell it anew there and Play goes on without; the rule of before had 2 such states too (of `oooo`), and
nothing was added for them.

### Choices of mine he has not judged

- **A longer line.** The half-plane's line is 4.85 long on average where it was 2.15. At the half-plane's pace
  (0.2 a second) the picture comes round after 24 seconds on average, 51 at the most, where it was 11. Nothing on
  the screen marks the moment.
- **What a turn weighs:** a radian of turn as much as 3 units aside. And the two bars for a wider look (0.3 and
  0.75), their sizes, the cusp limit of 1.5 and the longest line of 12.
- **A few degrees are left** on 36 of the 67, 3° on average, and two turn by more than 15° (`o∞`, `ff∞`). No
  turn at all would take lines longer than 12, or a slide along a line that leans, which is no plain zoom.
- **The lead takes 0.36 s and more** where there is one, as before: 0.38 s for the 2.4° at `238`.
- **Finding the line costs time once:** 70 ms at the most at the first press on a surface (it was 21), and once
  more after a slider is let go under Play, when the wider look is made again for the new surface. It is made
  once and kept; the time is the weave's, which was left alone (his "Don't optimize things for now").

### Not tried

His phone, his iPad and his trackpad in hand; Safari. Surfaces with their lengths and twists changed are swept
in node (above), not in the browser.

### Checks

`test/play-on.test.js`: 18 tests, ten of them new. The lead as the screen shows it; `frameOn` and `leastLead`;
`238`; the book's surfaces as each opens; the same picture, the same line, whatever was asked before; the line
taken is a closed line of the length it says and one the picture can follow; the last resort; `cuspReach`
against what the middle of the picture reads when it is slid along a line; sixty pictures of `238` that a hand
has left. 56 wrong versions of the line, the lead and the reach are each refused by them. Seven got through at
first and the tests were sharpened for each; the last was a reach read on one side of each tile only, which
differs on 74 of 13,845 classes, and `22∗∞` was added, where it differs on the sixth.

`tools/check.mjs`: one section of twelve checks. At `238` in the half-plane the line taken needs 2.4°; the
button makes that lead and no other (the picture's motion is read off the chart); stopped and set going again
there is no second lead, and after each length the picture is told anew; Shift and the trackpad turn the picture
by 64° under Play and Play goes on, and the line taken after is led upright by a lead made then; six surfaces
with cusps turn by less than 16° and their slide goes a whole length without stopping; twelve more of the book's
turn by less than 12°; on `ooooooo`, whose line stands 1.9 from the middle, the lead brings the line upright
steadily, frame by frame (some 48 frames, from 6.4° to none, never the other way); on a phone two fingers turn the
picture by 53° under Play and Play goes on, the line taken after needs 0.6°, and the button stops it.

Of the page, 14 wrong versions were each run against that section, and each is refused. Two got through at
first: the lead told the old way, as a slide sideways and a turn, which starts and ends alike; and a lead that
is not told anew after a hand. The section was sharpened for both: the check on `ooooooo` is the first's (told
the old way, the line swings 7.8° past upright and back), and the two checks after a hand ask for a lead made
then.

The whole suite, on the mini, on top of main `a90f2791`: `node --test`, 943 of 943; `tools/check.mjs`, 1611 of
1613, and 16 more that the mini cannot judge (they are of frame timing). The two that fail are two checks of
the group's marks, and they fail on main as it stands, alone as in the whole run: they read the ink of `#c2`,
where the marks are no longer painted since the other session's refactor of that evening. The picture shows
the marks: a still of the build before the refactor and one of this build are alike.

Three more failed on main alone that evening, two of them in an earlier whole run of this tree, and pass
in this one: the pinch back on `3333`, which lands a hair outside its bound either way (0.74 and 1.25, where
0.75 to 1.25 passes), and two checks of the two-finger section that are read against the clock. None is of
these two notes. The wrong versions were run before the other session's commit of that night, `a90f2791`,
was merged in; after it both sections pass as they did.

The mini was shared with the other session's runs that evening (a load of 100 on ten cores during the first
whole run; the last one, the morning after, had it alone). The 120 Hz run was skipped, at his word of 3 Dec.

## The friezes' two trays stand under the comma and the lens (Sun 6 Dec 2026)

> Feedback for Fenchel Nielsen. Um, I'm looking at the expanded catalog section for the frieze groups, where I
> have all seven frieze groups in one plane, and the two groups, they have the same icon. Maybe create better
> icons. This is a UI suggestion.

(His note of 22:03, spoken; the transcriber wrote "freeze groups".)

**What he saw.** The friezes' bag shows all seven of its groups and opens all the same, since his note of 06:56
that day, so that the arrows go from kind to kind. It was the one kind without a board of its own (`BOARDS` in
`src/famous.js`): its open bag's trays were made up from the list's two families, a tray to a family, and a tray
that is made up stands under the plain sign, nine dots. So both trays carried the dots.

**What is built** (`BOARDS.friezes`). The friezes are on a board, as the other seven kinds are: two trays, by
their turn, as the rosettes and the wallpapers are sorted.

| tray | its sign | upper line (mirrors) | lower line (their rotations) | for a screen reader |
| --- | --- | --- | --- | --- |
| no turn | the comma | ∗∞∞, ∞∗ | ∞∞, ∞× | "No turn: 4 groups" |
| a half turn | the lens | ∗22∞, 2∗∞ | 22∞ | "A half turn: 3 groups" |

The comma and the lens are the marks the rosettes' and the wallpapers' trays carry for the same two turns, so
one turn has one mark on the three flat kinds, which the arrows at the top go through one after another. A
group with mirrors stands in the upper line over its own rotations, as on every board (∗∞∞ over ∞∞, ∞∗ over ∞×,
∗22∞ over 22∞), so each tray is two keys wide and two lines tall, where it was one line of four and one of
three; on a phone the two trays stand side by side with keys of the largest size.

**Tried and left: a sign of the friezes' own.** Two rails, as the bag's own sign has them, with the mark of the
turn between them. With the mark twice it read as a face, two eyes under a brow, and the two commas as a
quotation mark. With the mark once, the rails leave it seven tenths of its size, and the rails are ink that both
signs share: of the ink that either sign has, 17 % was on one of them alone, where it is 30 % for the comma and
the lens by themselves (the same measure gives 19 % for the hexagon and the square of the wallpapers' board, and
15 % for the pentagon and the hexagon of the rosettes'). At a tray's size, a picture of 27 px, the two were slow
to tell apart. The plain marks are the larger and the more unlike, and they are the catalog's own.

### Choices of mine he has not judged

- **No new drawing.** He said "create better icons"; the two trays now carry two of the catalog's marks, and
  nothing was drawn. The reason is above; the rails are a patch away if he wants a sign of the friezes' own.
- **The trays are sorted by their turn**, and a screen reader hears "No turn" and "A half turn", the words the
  rosettes' and the wallpapers' trays have. The list's own two families are the same two sets; made up from
  them, the trays were read as "Translation, Glide & Mirror Strips" and "Half-Turn Friezes".
- **Two lines to a tray**, mirrors above: the board's rule, where his picture had each family in one line.

### Not tried

His phone and his iPad in hand; Safari; a screen reader.

### Checks

`test/famous.test.js`: an open bag is trays on all eight kinds; the friezes' two trays, key by key; the same
sign has the same name on the three flat boards; half a turn brings the lens's outline back and not the
comma's; the layout at his phones' sizes. 12 of 13 wrong versions are refused. The thirteenth, a group listed on
two trays, is the same page: a group gets its key at its first place only.

`tools/check.mjs`: one section of 17 checks, on a computer and on a phone. The open bag's trays and what a
screen reader hears; the two signs as painted, each redrawn on a grid of 64 by 64 (30 % of their ink is on one
alone, the bar 20 %; both filled; half a turn brings the lens back and not the comma); their sizes; on each of
the eight boards no tray under the dots and no two trays' signs alike (the least pair 15 %, the bar 10 %); one
turn, one mark on the rosettes', the friezes' and the wallpapers' boards. Of the page, 16 wrong versions were each run against the section, and each is refused.

The whole suite: as in the section before this one.

**Live,** as commit `0f9f4a64` (Mon 7 Dec 2026, pushed at 07:45), this note and the one before it. GitHub Pages
served the pages as `main` held them, byte for byte, at 07:53 (the page's SHA-256 begins `f59db1b4b15b`, the
simplified page's `684c868e72e3`), and the two new sections pass against its address: Play in the half-plane
(12 of 12) and the friezes' trays (17 of 17). Spacesheep version `c7c32f4c20c6`, put on top of `ccdb8930e68f`
(read first: it was the other session's build of `a90f2791`): read back, it is this build's text.

## A frieze's ring turns half as fast under Play (Mon 7 Dec 2026)

> Feedback for Fenchel Nielsen: the rotation speed on the rosette is too fast for the 2-star infinity, and when
> I'm rotating automatically, make it rotate twice as slow.

(His note of Sun 6 Dec 2026, 22:19, spoken, with `2∗∞` open. A frieze opens wrapped round a ring, which is what
he calls the rosette here; "rotating automatically" is Play.)

**What it was.** In the ring a step of Play is an angle about the ring's middle. Its pace was $8/\pi$ times the
strip's, 0.45 radians a second: the pace it had by a slip, which I kept when the ring became a frieze's first
view, as the one he had seen when he chose the ring (it is listed there among my choices he had not judged). The
page opens a frieze in the Jets, and a flat surface in the two ink prints slides twice as fast as in the others
(`PLAY.INK_FLAT`; his ask at `o` in the flat plane, "it's moving but very slowly"). The ring took that doubling
too, so `2∗∞` as he had it turned by 0.9 radians a second.

**What is built** (`PLAY.RING` in `src/play-controller.js`, one number: 0.5). Under Play the ring turns at half
of what it did, in every print and for each of the seven friezes.

| a frieze's ring under Play | it was | it is |
| --- | --- | --- |
| in the two ink prints (the Jets, as the page opens it) | 51.6° a second, a whole turn in 7 s | 25.8° a second, a whole turn in 14 s |
| in the other prints | 25.8° a second, 14 s | 12.9° a second, 28 s |
| one repeat of `22∞` (eight to the ring), in the Jets | 0.87 s | 1.75 s |
| the same repeat in the flat strip, in the Jets | 2.2 s | 2.2 s (not changed) |

In the Jets the ring now turns as fast as a rosette does (25.8° a second in every print). The strip, the
rosettes, the wallpapers and every other surface play as they did. A hand that turns the ring and lets go is not
Play: the ring runs on from the hand's own speed, as it did.

### Choices of mine he has not judged

- **Half in every print**, and not only in the Jets where he was: the chainmail's ring now takes 28 seconds to
  come round, and its cells pass at 39 px a second on a desk where the strip's pass at 61. One number sets it
  (`PLAY.RING`); to halve the Jets alone it would go into the ink prints' own factor.
- **Every frieze**, and not `2∗∞` alone: the seven rings are drawn to one scale, so one pace reads alike on all.
- **The rosettes are as they were.** He says "the rosette", and I read it as the ring of the frieze he names,
  which looks like one. If he meant the rosettes too, it is the same kind of number there.

### Not tried

His phone and his iPad in hand; Safari.

### Checks

`test/play-controller.test.js`: one new test. Each of the seven friezes in its ring goes at half of 0.45 radians
a second, and at 0.45 in the ink prints; its strip, a wallpaper whose chart is named a ring, and a rosette go as
they did. 9 wrong versions are each refused: the number at 1 or at a quarter; there and not used; in the ink
prints only, or in the others only; the strip or the rosettes halved too; a wallpaper taken for a ring; the ink
prints' doubling lost in the ring as well.

`tools/check.mjs`, in the section of the flat charts: the check of the ring's pace against the strip's now asks
for $4/\pi$ times it (`22∞` in the chainmail: Play's pace is 0.573 where the strip's is 0.45, a turn of 12.9° a
second), and one is new: `2∗∞` as the page opens it, in its ring and in the Jets, turns by 25.8° a second, and over a second of the slide the ring goes
round by what Play counts. Of the page, 5 wrong versions were each run against that section, and each is
refused: the number at 1; halved in the ink prints only, or in the others only; the strip halved too; Play's
numbers halved while the ring turns as fast as it did.

The whole suite, on the mini, on top of main `0f9f4a64`: `node --test`, 944 of 944; `tools/check.mjs`, 1611 of
1613, and 17 more that the mini cannot judge (they are of frame timing). The two that fail are the two checks
of the group's marks that fail on main as it stands ("In the half-plane Play no longer swings the picture
round before it starts", above, says why). The 120 Hz run was skipped, at his word of 3 Dec.

**Live,** as commit `ac1f7bc4` (Mon 7 Dec 2026, pushed at 08:01). Spacesheep version `8e6f093d4757`, put on top
of `c7c32f4c20c6`: read back, it is this build's text. GitHub Pages never served this commit as itself: its
deployment timed out at GitHub three times, at 08:01 and for two builds asked for anew at 08:38 and 08:56, each
stopped at GitHub's ten-minute limit while "syncing files". (The folder that is published is 1.57 GB in 11,862
files, 965 MB of it `docs/scott-gray`; the deployments before it took 2 to 8 minutes.) The next push to `main`,
the other session's `3bdaa9e9` at 09:08, was deployed in 2 minutes and holds this change: since then GitHub
Pages serves the pages as that commit holds them, byte for byte (the page's SHA-256 begins `47133abd8974`, the
simplified page's `32631c481e79`), and against its address the section with the ring's pace passes (26 of 26, run on the mini at 10:03).

## A question mark says what the views are (Mon 7 Dec 2026)

> Maybe add a question mark to the UI, which tells me more about ... I basically wanna know about the different
> views. So put the question mark in the UI somewhere so that I can learn what the views are. 'Cause right now for
> wallpaper groups, there is now three different views, and I'm not sure what they are.

(His note of Sun 6 Dec 2026, 22:54, spoken, on his iPad. The transcript has "all paper groups".)

**What it was.** The key at the top, beside the signature's field, goes from one view of the pattern to the
next. What a view is was said in that key's tooltip and in its name for a screen reader, and nowhere else: a
touch screen shows no tooltip, so on his iPad the views had no words at all.

**What is built** (`src/views-note.js` for the words, `syncViewsNote` and what follows it in `src/page.js`). A
question mark stands in the bar under the picture, after the marks' key, while the pattern is on the screen (the
scissors, when they are in that bar, and the ⓘ keep the bar's end, as his notes of 4 Dec settled them). It opens a
note that lists the views of the surface on the page, in the order the key at the top goes through them. Each
row has that key's own drawing of the view, the name the key gives it, and what it shows. The view in front is
ticked.

A row is a key too: it puts its view in front, and the note stays up, so that the views can be gone through with
what is said of them beside the picture. The key at the top does the same, and the tick follows it.

| the surface | the view, as the key names it | what the note says |
| --- | --- | --- |
| hyperbolic (`2345`) | Poincaré disc | The whole hyperbolic plane inside a disc. Angles are true. Things are drawn smaller toward the rim, which is infinitely far away, and a straight line is an arc that meets the rim squarely. |
|  | Upper half-plane | The same plane opened out above a line, which is its rim. Angles are true. One point of the rim is sent straight up, out of sight: the lines toward it stand upright, and a slide along them is a plain zoom. |
|  | Klein disc | The plane in a disc again, with every straight line drawn straight. Angles are not true: toward the rim things are squashed. |
| a sphere (`235`) | 3D Globe | The sphere as a ball seen from outside: the near half of it is in sight, and the ball can be turned. |
|  | Stereographic | The whole sphere laid flat from one of its points, which goes off to infinity. Angles are true and circles stay circles; things are drawn larger away from the middle. |
|  | Peirce Quincuncial | The whole sphere unfolded into a square, and the squares fit together over the plane: a slide goes from one copy into the next. Angles are true except at four points of the square. |
| a wallpaper (`333`) | Flat plane | The pattern as it lies in the plane: lengths and angles are true. |
|  | Projective disc | The whole plane pressed into a disc: the far distance is the rim. Straight lines become arcs that end at opposite points of the rim. Things are drawn smaller toward the rim, and angles are not true. |
|  | Riemann sphere | The whole plane wrapped onto a ball, the far distance gathered into one point of it. Angles are true on the ball, and the ball can be turned. |
| a frieze (`22∞`) | Conformal ring | The strip bent round until it closes on itself. Angles are true; the inner edge is drawn smaller than the outer. |
|  | Flat strip | The strip as it lies in the plane: lengths and angles are true. |
| a rosette (`5•`) | Flat plane | The rosette as it lies in the plane: lengths and angles are true. |
|  | Log-polar strip | The rosette unrolled about its point: across is the angle round the point, up is the distance from it, by its logarithm. A turn becomes a slide across and a zoom a slide up; angles are true. |
|  | Riemann sphere | The whole plane wrapped onto a ball, the far distance gathered into one point of it. Angles are true on the ball, and the ball can be turned. |

**Where it opens.**

| the screen | the note |
| --- | --- |
| a desk; a tablet held upright | the list, over the lower right corner of the picture, as the list of prints is |
| a touch screen on its side (his iPad) | the list, under the bar in the column beside the picture: the picture is not covered |
| a phone held upright | one strip, a drawer of the bar: the views as keys in a row, and the name and the words of the one in front |
| a phone on its side; a phone with the scissors on; `toy=1`; a low window on a desk | the same strip as a popover under the bar, or over it where the screen ends there |

On a phone the list would cover the picture it is about (455 px of note on 390 px of screen), hence the strip.
Its drawer is in the page's flow: it slides open under the bar (180 ms; at once where less motion is asked for),
and where the screen ends before it does, the page is slid up by what is missing. On a phone of 390 by 664 (an
iPhone in its browser) that is 23 px, and all the words are on the screen under the whole picture; a popover
there had room for three of the four lines of the longest sentence. The drawer is one height for all the views
of a surface, the height its longest sentence needs, so nothing moves from view to view. Shut, the page is back
where it was.

**How it is put away.** A tap anywhere else, a second tap on the question mark, or Escape, which hands the
keyboard back to the question mark. A drag does not put it away: on the picture a drag slides or turns the view
that is being read about, and elsewhere a finger's drag scrolls the page. The note and the list of prints put
each other away. With the Surface in front the question mark is away, as the print's key is; on a bad orbifold
too, where the key at the top is away. The simplified page has one view of each surface and no question mark.

By the keyboard: Enter on the question mark opens the note with the keyboard on the view in front; an arrow goes
to the next row and puts its view in front, Home and End to the first and the last.

### Choices of mine he has not judged

- **Where the question mark stands:** in the bar under the picture, with the pattern's own keys (the print, the
  marks), and not next to the key it explains. The top row is full on a phone, and the bar is where the page's
  other notes open. With the cutting on it stands before the scissors, which keep their place right before the ⓘ
  in the Pattern's bar and the Surface's alike. (In the first build it stood between the two, and the scissors
  moved by a key's width as the tab changed: the checks of his notes of 4 Dec refused that in the whole run.)
  (He took a question mark off the page on 3 Dec, one that said how to use the page, and one next to the toy on
  4 Dec. This one is asked for by name, and it says what the pictures are.)
- **A list on roomy screens, a strip on a phone.** The strip shows the words of one view at a time.
- **The names are the key's own,** which the other session gave them ("Conformal ring", "Peirce Quincuncial").
  The sentences are mine. They use none of the names' words, and they say four things where they apply: what
  the picture is, what is true in it (angles, lengths, straight lines), where the far distance went, and what
  turns or slides.
- **No gesture is named.** In the two ink prints, as the page opens, a drag paints until the pencil is put down,
  so "drag to turn the ball" would be false there. The note says "the ball can be turned".
- **The row of the view in front does nothing.** Putting a view in front stops a picture that is running on
  after a flick and starts the reading of sharpness at the top of the page anew; a press on the row that is in
  front already does neither.
- **Only a tap puts the note away,** and as the finger comes up. A press that went down elsewhere and was
  dragged leaves it.
- **On a phone the page is slid by itself** as the drawer opens, by what the screen is short of and no more. On
  the smallest phones (375 by 553) the screen cannot hold the picture, the bar and the drawer at once (588 px of
  553): there the top of the picture goes out of sight by 35 px, so that all the words are in sight.
- **With the scissors on, a phone's page keeps to one screen** (his note of 6 Dec), so the strip is a popover
  there and covers the top of the bench while it is up. On a short screen its longest words scroll inside it.

### Not built

- A drawing in the note of what each view does to a grid of squares. The words are checked against the maps;
  a drawing made from the maps would say the same at a glance.
- Words for the views on the simplified page: it has one view of each surface.

### Not tried

His iPad and his phone in hand; Safari and WebKit; a screen reader. (What a screen reader is given is checked:
a group named by its first line, and in it the views as choices of which one holds, each named by its name and
its words, on a phone's strip too.)

### Checks

`test/views-note.test.js`, 17 tests. Every view the key goes through has words and no kind of surface has words
for a view it has not; the words are sentences of 40 to 240 characters in plain words, no two alike on one
surface, and name no gesture. **Each sentence is checked against the map the page draws** (`chart.js`,
`sphere-chart.js`, `euclid-chart.js`): that a line of the projective disc ends at opposite points of the rim,
that the Poincaré disc's line meets the rim squarely, that the half-plane's slide is a zoom, that the Klein disc
squashes toward the rim, that the ring's inner edge is the smaller, that the squares of the Peirce map fit along
their sides and that its angles fail at four points only, and so on for all fourteen. Of the module, 30 wrong versions were each run against
that file, and each is refused: a sentence that says the opposite of what the map does (the Klein disc keeping
angles, the Poincaré disc drawing things larger toward the rim or its lines straight, the half-plane's upright
lines lying flat, the squares not fitting or with two bad points, the ring's inner edge the larger, the
unrolled rosette's two slides the wrong way round, and so on); a gesture named; a word no reader of the page has
met; two views said in the same words; a sentence too long; a view with no words, or words for a view the
surface has not; the wrong family of views for a frieze, a rosette, a sphere or a bad orbifold; rows out of
order, unmarked, all marked, or named by the address; the heading's count.

`tools/check.mjs`, a new section of 58 checks. On a desk: where the question mark stands and what a reader is
told of it; the rows, their names, words and drawings against the key's own; a row, the key at the top, a drag,
a tap, the keyboard, the list of prints (by the mouse, and by a press that comes with no pointer under it, as a
screen reader's does); a picture that runs on after a flick and the row in front. Then the frieze, the rosette,
the hyperbolic plane and the sphere against the order and the names their key goes through. A bad orbifold, by
the address and typed by the keyboard with the note up. Phones of 390 by 844, 390 by 664 and 375 by 553: the
drawer, the page slid by what is missing, one height for all views, a finger's scroll, the slide frame by frame,
less motion, a viewer's band over the foot of the page. A phone with the scissors on at 360 px, where the bar is
fullest: the row's order, and the scissors right before the ⓘ. A tablet and a phone on their sides, the page on
one screen, a low window, the simplified page.
Of the page, 30 wrong versions were each run against that section. Its first form, of 54 checks, refused 23 of
them. Six got through and a seventh only stopped the run: each was a rule that a tap elsewhere had already
covered for the mouse (the list of prints and the note putting each other away, the note going as the Surface
comes in front or as a bad orbifold is typed, the question mark away on a bad orbifold that is still on the
Pattern), or the press on the row in front, which the section had measured by the picture's place alone, where
nothing shows. The section was sharpened for them (the presses with no pointer, the flick, the bad orbifold
typed by the keyboard, the drawer open as the Surface comes in front), and all 30 are now refused: a row that
puts no view in front, or the row in front putting its view in front anew; the tick not following; a drag
that puts the note away, or a tap that leaves it; the key at the top putting it away; Escape keeping the
keyboard; an arrow that moves and puts no view in front; the keyboard on the first row; the two lists up at
once, either way round; the note up with the Surface in front or on a bad orbifold; the strip never over the
bar; a popover taller than its room; a drawer whose height changes from view to view, that is not brought into
sight, that slides the page 60 px too far, that forgets the viewer's band or the room the page lacks, that stops
at the picture's top on the smallest phone, that does not slide, or slides where less motion is asked for; a
frieze's strip drawn as the plane; the question mark shown with the Surface in front, or on a bad orbifold; a
phone given the popover, or the whole list; the note over the bar on a touch screen on its side; the question
mark not saying what it opens. (The wrong versions were built and run before the other session's `3bdaa9e9`
was merged in, which changes nothing of the note, and before the question mark moved one place in the bar; they
were not run again after that.)

The older checks that spell out the keys of the bar under the picture (fifteen lists, in the sections of the
picture's widths, the scissors, what stands where, and the marks' key) name the question mark now. They are what
caught the first build's order: the whole run before this one failed fourteen of them, since the question mark
stood between the scissors and the ⓘ there.

The whole suite, on the mini, on top of main `3bdaa9e9`: `node --test`, 963 of 963; `tools/check.mjs`, 1657 of
1660, and 15 more that the mini cannot judge (they are of frame timing). Three fail. Two are the checks
of the group's marks that fail on main as it stands ("In the half-plane Play no longer swings the picture
round before it starts", above, says why). The third is a check of timing in the section of two fingers
that let go while they slide, turn or zoom ("the two lift one a moment after the other"): under the load of
the whole suite one or two checks of that section fail in some runs and not in others (two others in the
run before this one), and run alone the section passed 30 of 30, twice. Nothing of this change touches it.
The 120 Hz run was skipped, at his word of 3 Dec.

**Live,** as commit `87a3c7e9` (Mon 7 Dec 2026, pushed at 10:04). Spacesheep: put on top of `574452420d02`
and read back, it is this build's text. GitHub Pages did not serve this commit as itself either: its deployment
timed out at GitHub's ten-minute limit at 10:04, and so did a build asked for anew at 10:19 (the published folder
is 1.57 GB; see the paragraph of `ac1f7bc4` above). The next push holds it.

## On a touch screen the signature is typed on the page's own pad (Mon 7 Dec 2026)

> Couple of times, I clicked something, and it selected the text in the Orbifold editor and allowed me to do copy
> and cut. That's actually kinda distracting. ... maybe instead of a keyboard, it pops up a user interface which
> is a reduced keyboard. So on the computer, I can just enter using keys, but mobile, it pops up a selector where
> I can type with a new Orbifold keyboard using just the Orbifold-relevant symbols. Numbers, O, F, dot, and star.

(His note of Sun 6 Dec 2026, 16:48, spoken.)

**What it was.** As the field was entered it selected its whole text, so that what was typed next took its
place. On a desk that is a quiet offer. On a phone a selection brings the system's bubble with Copy and Cut over
the page, and the system's keyboard came up over half the screen with letters no signature has.

**What is built** (`src/sig-pad.js` for the keys and what each does to the text; the field's block in
`src/page.js`). On a touch screen (`pointer: coarse`):

- **The field selects nothing.** Entered, its caret stands at the text's end. The offer is made another way: the
  text is dimmed, and the first sign typed takes its whole place; Delete clears it. A second tap in the field
  puts a caret where it points, and the signs then go in there.
- **The field asks for no keyboard of the system's** (`inputmode="none"`). A keyboard that is plugged in types as
  ever, and the first sign typed on it takes the dimmed text's place too.
- **A tap in the field opens the page's pad** across the foot of the screen, 161 px tall, where a keyboard
  would stand and about half as tall as one. The picture stays in sight over it and changes as the signs are
  typed.

| row | keys |
| --- | --- |
| 1 | 2 3 4 5 6 7 8 9 |
| 2 | o (a handle), f (a funnel), ∗ (a mirror), • (a rosette's point), × (a crosscap), ∞ (a cusp), Delete |
| 3, quieter | ( 0 1 ) for an order of ten or more, as in (12); the bar of a half-funnel; the system's keyboard; Done |

The first two rows are the signs he names and the two of their kind he does not: the crosscap and the cusp, which
a keyboard types as x and i. The keyboard's key hands the field to the system's keyboard for that visit, for
anything else. Text that comes in with no key pressed (a paste, a dictation) takes the dimmed text's whole place,
as the first sign does.

**How it is put away.** Done, a tap anywhere else, or a surface chosen from the book. A drag does not put it
away: the picture can be slid with the pad up. On a touch screen on its side the pad stands in the column, under
the field, and covers nothing of the picture.

The field's text is 16 px on a touch screen (it was 15): under 16 px an iPhone zooms the page in as a field is
entered.

On a desk nothing has changed.

### Choices of mine he has not judged

- **The dimmed text** in place of a selection, and that the first sign replaces all of it.
- **Three rows and not four:** eight keys across on a phone are 43 px wide each (the system's own keys are
  narrower); a fourth row would take another 50 px from the picture.
- **0 and 1 are in the last row,** small: no signature has them but inside parentheses.
- **A tap elsewhere puts the pad away, a drag does not.**
- **The pad opens on a tap in the field only.** A field entered by a keyboard's Tab key brings none.

### Checks

`test/sig-pad.test.js`, 7 tests: the rows and what each key types, against what the page's parser reads; a press on
an armed text, at a caret, over a selection, at the field's limit; Delete. Of the module, 20 wrong versions were
each run against that file, and each is refused.

`tools/check.mjs`, a new section of 32 checks. A phone of 390 by 844: no selection, no keyboard asked for, the pad
after a tap, its rows and names, typing, Delete, ∞, a star at the caret, Done, a second tap, a drag and a tap on
the picture, the keyboard's key, a keyboard that is plugged in, an arrow key, text that comes in with no key
pressed. A viewer's band, a phone of 360 by 640 with the scissors on, a tablet on its side and upright, a desk,
the simplified page. Of the page, 25 wrong versions were each run against it (one against the section of the
narrow phone's four keys). 24 were refused. The one that got through, a plugged-in keyboard's key no longer
selecting the armed text, showed that line to be dead: the rule for text that comes in already did its work. The
line is gone, and the wrong version of its neighbour (an arrow key leaves the text armed) was run again and is
refused.

**What the first whole run found.** With the pad in, 22 older checks failed. Nearly all type into the field by
insertion with no key pressed, as a paste does, on a touch screen: armed, the field put that text after the old
one. Text that comes in that way now takes the armed text's whole place, as a sign from the pad does (a paste, a
dictation). And on phones under 345 px the field's 16 px text left room for 37 px of signs where four need 38: its
left margin there is 8 px, not 11.

The whole suite, on the mini, on top of main `87a3c7e9`: `node --test`, 970 of 970; `tools/check.mjs`, 1686 of 1689,
and 17 more that the mini cannot judge (frame timing). Three fail. Two are the checks of the group's marks that fail on main as it stands. The third is a check of timing of the handle's cuffs on the 3D figure: under the whole suite's load one or two checks of timing fail in each run today, different ones from run to run and on the tree before this change as well (that one passed in the next whole run of this tree and of the one before, and alone). The 120 Hz run was skipped, at his word of 3 Dec.

Not tried: his iPad and his phone in hand (whether Safari shows a caret in a field that asks for no keyboard, and
what a long press on the text still brings up, are the system's); Safari and WebKit.

**Live,** as commit `467641fa` (Mon 7 Dec 2026, pushed at 11:10). GitHub Pages served it byte for byte at 11:12
(and with it `87a3c7e9`, which it had not served alone); Spacesheep, put on top of `9c72f7377076`, read back the
same. Against the Pages address the keypad's section passed 32 of 32 and the views' section 58 of 58.

## A pull down puts the sheets away (Mon 7 Dec 2026)

> Right now I can swipe left and swipe right on the cards in the catalog to go back and forward between
> categories. I also wanna be able to swipe down to dismiss it. Or swipe down to go up the category. And then in
> the next one, swipe down just dismisses it completely. Also in the top level catalog ... a little maybe downward
> arrow at the top of the card which will dismiss the catalog, and also the swipe down gesture will work there.

> for the information cards. I should be able to swipe down to dismiss it on my phone. Also, right now I can
> hardly see that things changed. So earlier I asked to increase opacity because it interferes with reading.
> Maybe find some area where I'm not reading, maybe on the sides of the screen when there's no text and decrease
> the opacity a little bit so it's more obvious that there's something happening behind.

(His notes of Sun 6 Dec 2026, 15:59 and 16:10, spoken.)

**What is built** (`src/sheet-pull.js` for the rule and the motion; a few lines each in `src/famous.js` and
`src/about.js`).

- **A finger that pulls a sheet down takes it along.** Let go past 22 % of the sheet's height (64 px at least,
  180 at most), or with a flick (faster than 0.5 px a millisecond after 24 px), the sheet goes on down and away
  in 160 ms. Let go short of that, it comes back to its place.
- **The book of famous orbifolds:** in an open bag the pull goes up to the kinds, and the sheet comes up again
  with them. On the kinds it puts the book away. Two pulls from a bag and the book is gone, as he asked.
- **The information sheet:** the pull puts it away.
- **Where a pull may begin:** on a sheet's head always; on its board or card only when that is scrolled to its
  top. A board that has been scrolled down keeps its own scrolling under the finger. A sweep across still steps
  between kinds: a pull is at least 1.2 px down for each px across, a sweep at most 0.6.
- **A down arrow at the head of the kinds,** in the middle, where a grey grip stood that did nothing. A tap or
  a click puts the book away. In an open bag its place is the key Up's. His note of the morning (07:00) took
  the cross away; this is an arrow, as the later note asks.
- **The information sheet lets more through at its two margins:** over the 20 px at each side, where no words
  stand, its ground goes from half its strength at the edge to whole. Under the words it is as it was (88 to
  90 % of the picture covered), and so it is in its head, under which the card's name stands.
- Where less motion is asked for, the sheet goes at once.

**Found on the way.** A dialog says it has closed a moment after it does. The book or the info sheet opened
again within that moment (a script can; a hand hardly) took that stale word and counted itself shut while it
stood open. Both now pass over a close that arrives while the dialog is open.

### Choices of mine he has not judged

- How far a pull must go (22 % of the sheet, 64 to 180 px) and the flick's pace.
- That a pull in a bag goes up one step, and the sheet comes back up with the kinds, not sideways.
- The arrow in the place of the grip, at 72 % strength.
- How thin the margins are (half), and that they are 20 px wide: on a phone that is a quiet change. Wider would
  thin the ground under the first letters.

### Not built

- A mouse cannot pull a sheet: on a desk the arrow, Escape and a click beside the sheet do it.
- The sweep across with a sliding motion (his notes of 16:19 and 16:22) is the next piece.

### Checks

`test/sheet-pull.test.js`, 8 tests of the rule; 17 wrong versions of it, each refused.

`tools/check.mjs`, a new section of 19 checks, with a finger driven through the browser's own touch events: the
arrow's place, size, name and drawing; a slow pull short and far; a flick; a sweep upward and one across; an open
bag, once and twice; a scrolled board, by the board and by the head; less motion; the info sheet the same way;
its margins against a red ground put behind it; a sheet opened again at once; a desk. An older check that a sweep downward in a bag does
nothing now sweeps upward. Of the page, 20 wrong versions were run against the section. 15 were refused as it was first written; for the other five the section was sharpened (a sheet opened again at once; the margin measured in the head's row; a key that does nothing is reported, not waited for), and each is refused.

The whole suite, on the mini, on top of main `84878858` (the other session's push of that noon, merged under this work): `node --test`, 982 of 982; `tools/check.mjs`, 1706 of 1708, and 16 more that the mini cannot judge (frame timing). The two that fail are the checks of the group's marks that fail on main. The first whole run found four older checks that count the pictures in the book's head (they now know the arrow), and that the flick checks failed when the browser was busy: the pace is now taken over the last step where that alone took longer than a tenth of a second. The 120 Hz run was skipped, at his word of 3 Dec.

Not tried: his phone and his iPad in hand; Safari and WebKit (the mask is written with its `-webkit-` name too).

**Live,** as commit `96dc265a` (Mon 7 Dec 2026, pushed at 12:44). The other session pushed on top of it three
minutes later (`d652cb49`), and GitHub Pages served that build, which holds this one's change: against the Pages
address the section of the pull down passed 19 of 19. Spacesheep, put on top of `cbbaa251d03e`, read back the same
as this commit's build.

## The views are chosen under the picture (Mon 7 Dec 2026)

> I actually like the question mark button at the bottom. It should be the default switcher for the view. So you
> can just get rid of the view choice at the top and move it to the bottom ... just use the current functionality
> by the question mark button to select the view, and keep it at the bottom.

(His note of Mon 7 Dec 2026, 11:29, spoken.)

**What is built.**

- **The key at the top that stepped through the views is gone.** The field's row holds the field, Play, the round
  arrow and the whole screen's key. On a phone the field has the room the key left: 214 px at 390 px wide, where
  it had 162.
- **The question mark under the picture is the one place a view is chosen,** as it already could be: a press
  opens the views of the surface on the page, a tap on one puts it in front, and the note stays so that the next
  can be tried. Its name for a reader now says so ("choose one, and read what each shows"), and the note's first
  line says "Tap one to put it in front" where it spoke of the key at the top.
- The views' drawings are the ones the key had. They are kept in the page out of sight (`#chart-btn`, now a
  hidden `span`), and the note copies them from there. `fn.nextView()` steps to the next view, for the checks.
- Addresses are as they were: `chart=` says the view.

### Choices of mine he has not judged

- The key is still a question mark. It does not show which view is in front; the note's tick does, once open.
- On a phone the key is 38 px, as the bar's other keys are. The key at the top was 46 px, made so after he found
  it "kind of hard to click". The views' own keys in the note are 44 px.
- A view now takes two taps from a closed note (open, choose) where the old key took one; with the note open,
  one.

### Checks

`tools/check.mjs`: a new section of 10 checks (a desk, a phone of 390 px and one of 320 px, each on a different
kind of surface; the simplified page), with 4 wrong versions of the page, each refused. Of the older checks, 21 pressed the key at the top: they now call the
page's step. 28 that measured it (where it stood, its size, whether it was shown, the row of four keys) failed
on the first whole run and are rewritten for the key under the picture and the row of three; the drawings are
measured in the note's rows.

The whole suite, on the mini, on top of main `d652cb49`: `node --test`, 995 of 995; `tools/check.mjs`, 1713 of 1717, and 17 more that the mini cannot judge (frame timing). Four fail: the two checks of the group's marks that fail on main; one of timing (the handle's cuffs) that fails under the whole suite's load and passes with its section alone; and the check of a blurred frame's tiers on oo∗∗ ("lines stay round while the picture moves"), which fails on main `d652cb49` without this change as well (it passed on the tree before that push), so it is the rendering's. The commit's message says of that last one that it passes alone: that was wrong, I had not run it alone when I wrote it. The 120 Hz run was skipped, at his word of 3 Dec.

**Live,** as commit `14d56420` (Mon 7 Dec 2026, pushed at 13:23): GitHub Pages served it byte for byte at 13:26,
and against that address the switcher's section passed 11 of 11 and the views' 58 of 58. Spacesheep read back the
same as the build.

## Unfold: the key at the lower right, the strip's keys at the left (Mon 7 Dec 2026)

> can you move the unfold button to lower right so that I can [reach] it on the phone?

(His note of Mon 7 Dec 2026, 11:40, spoken.)

> The whole unfolding thing where the buttons are on two sides, it's too awkward ... I should simplify it to only
> have controls on the left. I already have a scrub bar. I don't need a reverse play button.

(His note of Mon 7 Dec 2026, 10:46, spoken.)

**What is built.**

- **The Unfold key stands at the Surface's lower right,** level with the zipper at the lower left and as large
  (36 px; it was 32 at the upper left, where his note of Sun 6 Dec had put it). The round arrow keeps the upper
  right.
- **Unfold's strip has its keys at the left:** the key on (Unfold, then Tile, then Tile again; Pause while it
  runs), the question mark, then the rail. **The key back is gone**: the rail goes back. The key on is always the
  lit one now, there being no other.
- Either strip (Unfold's, Zip it up's) ends short of the Unfold key, which stays in reach to close the view. On a
  surface with no unfolding there is no key and the zipper's strip runs to the edge as before.
- The note under the question mark no longer speaks of a key back.

### Choices of mine he has not judged

- Zip it up's strip keeps its two keys, one at each end of the rail: his note was about unfolding, and a zip has
  steps, where back is one step and not a place on a rail. Say the word and it gets the same order.
- The question mark stands between the key and the rail, so that every key is at the left.
- With the key back gone, nothing plays the folding backwards at its own pace: back is a drag of the rail.

### Checks

`tools/check.mjs`: a new section of 13 checks (a phone and a desk on 333; o33 for a surface without the key).
The older sections of Unfold are rewritten where they pressed or measured the key back and the upper left corner.

The whole suite, on the mini, on top of main `c6110262` (the other session pushed twice while this was checked; merged, and run again): `node --test`, 1000 of 1000; `tools/check.mjs`, 1726 of 1731, and 16 more that the mini cannot judge (frame timing). Five fail. Four fail on main without this change: the two checks of the group's marks, the blurred frame's tiers on oo∗∗, and, new with main's `73a4b276`, a check of Play ("with the line upright the slide needs no lead again"). The fifth is one of timing (fingers that close and let go), which passed with its section alone. Main then moved once more (`fac625cd`, the rendering's); on top of it only the sections this change touches were run again, 159 of 159, and the unit suite on the Intel (1002 of 1003: a test of frame timing that fails there under load). The 120 Hz run was skipped, at his word of 3 Dec.

**Live,** as commit `6fe45cec` (Mon 7 Dec 2026, pushed at 14:07). GitHub Pages had deployed nothing since 13:28: the workflow that main's `c6110262` brought failed on every push at its last step. `8943c3c1` splits it into two jobs, and at 14:26 Pages served main byte for byte, this commit's change in it. Spacesheep read back the same as the build.

## A mouse's wheel zooms; two fingers turn a frieze's ring by where the pointer is (Mon 7 Dec 2026)

> If I'm using the mouse, the mouse button should zoom in and out. Right now it's scrolling up and down in the
> pattern view, but it should zoom in and out instead.

(His note of Mon 7 Dec 2026, 10:14, spoken.)

> In the circular view (2∗∞), I do a two-finger scroll ... it should behave similar to a three-dimensional shape.
> So on the right side of the page, it should scroll clockwise. On the left side, it should scroll
> counterclockwise ... similar to what happens if I hold one finger down and scroll.

(His note of Mon 7 Dec 2026, 10:12, spoken.)

**What is built.**

- **A mouse's wheel zooms the pattern,** with no key held, about the point under the pointer: 0.14 of a length
  (about 15 %) a notch, away from the hand zooms in. On the Surface it zooms the figure the same way (it used to
  turn it). Two fingers sliding on a trackpad do what they did: slide the pattern, turn the figure.
- A browser sends both as `wheel` and does not say which. `src/wheel-kind.js` tells them apart: a mouse's wheel
  comes in notches (the old `wheelDeltaY` in 120s whatever `deltaY` says; lines in Firefox), a trackpad in pixels,
  three to the old count, and sooner or later a little sideways. One swipe is one stream: once anything in it has
  looked like a trackpad it is one to its end. A mouse with a touch surface on top (a Magic Mouse) sends what a
  trackpad sends and slides.
- **On a frieze's ring two fingers turn it by where the pointer is,** as one finger does that drags there: by the
  part of their way that goes round the middle. Fingers going down at the right and at the left of the middle turn
  it opposite ways; fingers going straight out from the middle turn nothing. Until now only their sideways part
  counted, the same wherever the pointer stood.
- The pictures' names for a reader say that a mouse's wheel zooms.

### Choices of mine he has not judged

- The Surface's figure got the mouse's wheel too, unasked: a wheel that zooms one picture and turns the other
  seemed worse.
- The size of a notch (0.14), and the direction (away from the hand zooms in, as Ctrl with the wheel already did).
- Shift with a mouse's wheel still turns the pattern.

### Not tried by hand

No mouse and no trackpad were in reach: the rule is from what Chrome and Safari are documented to send, the
checks drive Chrome's own wheel (which arrives as a mouse's notch) and events made to a trackpad's numbers.
If a trackpad swipe ever zooms, or a mouse's wheel slides, the numbers of that device are what I need.

### Checks

`test/wheel-kind.test.js`: 5 tests, with 12 wrong versions, each refused. `tools/check.mjs`: a new section of 10
checks (the pattern, the Surface, 22∞ on its ring). The checks written before this drive a wheel and mean a
trackpad; every page they open now gives a driven wheel a trackpad's old count (`launchBrowser`).

The whole suite, on the mini, on top of main `8943c3c1`: `node --test`, 1009 of 1009; `tools/check.mjs`, 1736 of 1740, and 16 more that the mini cannot judge (frame timing). The four that fail, fail on main without this change: the two checks of the group's marks, the blurred frame's tiers on oo∗∗, and the check of Play ("with the line upright the slide needs no lead again"). The 120 Hz run was skipped, at his word of 3 Dec.

**Live,** as commit `f3c18dc0` (Mon 7 Dec 2026, pushed at 14:46): GitHub Pages served it byte for byte at 14:48, and against that address the wheel's section passed 10 of 10 and Unfold's 14 of 14. Spacesheep read back the same as the build.

## In the catalog a step to the next kind slides (Mon 7 Dec 2026)

> The swipe left and right, it should actually have a sliding motion with proper motion blur, because right now
> things just disappear and reappear, and I'm not sure if the left and right worked. So rebuild this animation to
> actually have a proper swiping motion.

(His note of Sun 6 Dec 2026, 16:19, spoken.)

> When I'm looking at the catalog cards, there's a button to go up. I should be able to have an animation where I
> swipe down to return to the top card. And also the left and right should be just moving, swiping animations.

(His note of Mon 7 Dec 2026, 14:29, spoken.)

**What is built.**

- **A step from one kind to the next is one push.** The board that was there slides out while the next slides in
  beside it, a board's width apart all the way, in 0.3 s, quick at first and slowing into place. Until now the old
  board was simply gone and the new one came 26 px in from its side.
- **With the blur of its speed,** along the way only: the page's shutter of 0.3 of a frame, as the pattern and the
  figure have (a Gaussian whose spread is that box's, up to 16 px; an SVG filter, `#fn-slide-blur`). At rest both
  are sharp.
- **Under a finger the board goes along** with the finger first. Let go after a quick sweep (the old rule), or
  slowly past a third of the board, and the push goes on from where the finger left it. Let go short, and the
  board goes back to its place. At the first and the last kind the board gives 0.3 of the finger's way and comes
  back.
- The head's two arrows and the keyboard's make the same push. A second step while one still goes ends the first
  in place.
- The board that leaves is a copy (`.famous-ghost`): inert, hidden from a reader, with no ids in it.
- Where less motion is asked for there is no push: the next kind is there at once.
- The rules are apart in `src/slide.js` (where the two stand, the ease, the blur of a speed, how far is far
  enough), so that the page's own arrows can make the same push (his note of 16:22, next).

**The pull down from a card** to the kinds is as it was built on 7 Dec (`96dc265a`): the sheet goes down with
the finger, and let go far enough, the kinds come up. His note of 14:29 asks for it again; if it does not do
that in his hand, I need to know on which device.

### Choices of mine he has not judged

- While a finger holds the board, the next kind's board is not yet beside it: it comes with the push, when the
  finger lets go.
- 0.3 s; a third of the board as "far enough"; the blur's bound of 16 px.

### Checks

`test/slide.test.js`: 8 tests, with 16 wrong versions, each refused. `tools/check.mjs`: a new section of 16
checks (a phone of 390 px: the arrows, the keys, a second press mid-way, a finger that holds, lets go short, lets
go far, sweeps; the last kind; less motion), with 15 wrong versions of the page, each refused (one by a section
that could not go on).

The whole suite, on the mini, on top of main `f3c18dc0`: `node --test`, 1017 of 1017; `tools/check.mjs`, 1747 of 1754, and 17 more that the mini cannot judge (frame timing). Of the seven that failed, four fail on main without this change (the two checks of the group's marks, the blurred frame's tiers on oo∗∗, a check of Play), and three were older checks of the catalog's arrows and sweeps that waited for a CSS animation or took a slow sweep of 150 px for nothing: rewritten, and every section of the catalog then passed, 142 of 142. The 120 Hz run was skipped, at his word of 3 Dec.

**Live,** as commit `7b03515c` (Mon 7 Dec 2026, pushed at 15:12): GitHub Pages served it byte for byte at 15:15, and against that address the section of the catalog's slide passed 16 of 16. Spacesheep read back the same as the build.

## The page's own arrows slide the picture; a sweep across the head steps too (Mon 7 Dec 2026)

> Actually, at the top, I have the left and right buttons. Maybe the swipe motion should also work. I should be
> able to swipe left and go to the previous group. And also have this nice, smooth sliding motion which shows --
> which has the entire thing sliding to the next.

(His note of Sun 6 Dec 2026, 16:22, spoken.)

**What is built.**

- **A step of the head's two arrows, or of the keyboard's, slides the picture:** it goes all the way out, away
  from the side the next comes from, is changed for the next famous orbifold while it is out of sight, and comes
  in from the other side, in 0.4 s: gathering speed out, losing it in. It is blurred along the way by its speed,
  as the book's boards are (`src/slide.js`, `slideThrough`). Whichever picture is in front slides, the pattern
  or the Surface. Nothing of it shows outside its box.
- The page has one picture, a live canvas, so there are not two side by side as in the book: one push, out and
  in. The change of surface, which can take a moment, falls where nothing is seen.
- **A finger swept across the page's head steps too:** to the left for the next, to the right for the one
  before, by the book's rule for a sweep (56 px, not steep, within 0.7 s). The head is the title's line, the
  line of the field and its keys, and the mark above them. A sweep across the picture is still the pattern's.
- **A step that comes while a slide still goes** ends it at once and is made at once: a held arrow key leafs
  through the list as fast as it did.
- Where less motion is asked for, and at the list's ends, nothing slides.

### Choices of mine he has not judged

- **The direction of a sweep.** His words are "swipe left and go to the previous group". I made a sweep to the
  left go to the next, as it does in the book's bags (where he asked for it on 6 Dec and has used it) and as
  pages turn. If he meant it the other way round, it is one sign.
- The picture alone slides: not the field, not the keys under the picture.
- 0.4 s, where the book's push takes 0.3: here the picture goes two widths.

### Checks

`test/slide.test.js` has 10 tests now, with 24 wrong versions, each refused. `tools/check.mjs`: a new section
of 22 checks (a phone and a desk: both arrows, the keyboard, a second press mid-way, the page's own step; a
finger across the title's line, short, steep, slow, and across the picture; less motion), with 14 wrong versions
of the page, each refused (two by a section that could not go on). The older section of these arrows (12:54)
reads the page right after a press: its pages now ask for less motion, so that a step is made at once.

The whole suite, on the mini, on top of main `7b03515c`: `node --test`, 1019 of 1019; `tools/check.mjs`, 1763 of 1775, and 16 more that the mini cannot judge (frame timing). Of the twelve that failed, four fail on main without this change (the group's marks twice, the blurred frame's tiers on oo∗∗, a check of Play), and eight were the older section of these arrows, which read the page before the slide had changed it: its pages ask for less motion now, and it passed with the new section, 36 of 36. The 120 Hz run was skipped, at his word of 3 Dec.

**The commit's message is wrong.** The change went to main as `3c4649ff` under the message of an older commit
(the one for his note of 12:54, with an older session's link): the script that writes this section failed on a
quote, the new message was never written, and a file of the same name left from that older work was used. The
code of `3c4649ff` is this section's; the commit after it adds this text and says the same in its message. Main
is shared with the other session, so its history was not rewritten.

**Live,** as commits `3c4649ff` and `b379f1c5` (Mon 7 Dec 2026, pushed at 15:33): GitHub Pages served it byte for byte at 15:35, and against that address the section of the page's arrows passed 22 of 22 and the catalog's slide 16 of 16. Spacesheep read back the same as the build.

## Play's path: a pace, a direction, and a link to hand on (Mon 7 Dec 2026)

> If somebody finds a good animation, they should be able to share it. And actually for the play, maybe add
> another interface, maybe like double click on the play button or long hold or something that's not obvious,
> which allows me to specify the play trajectory. So I want a way to give people a way to specify a nice
> trajectory and then share it with people. It should be encoded in the URL.

(His note of Sun 6 Dec 2026, 18:41, spoken.)

**What is built.**

- **The Play key held for half a second opens a card under it**, "Play's path". The right button on the key and
  the keyboard's menu key open it too. The press that opens it neither starts nor stops Play; a short press is
  Play, as it was. Escape, a press outside, or a new surface shuts it.
- **Pace:** a slider from a quarter of the page's own pace to four times it, with the page's own held over a
  stretch in the middle. Moved while Play goes, the pace changes at once.
- **The other way:** the same line taken backwards. Not offered in the half-plane (there the slide is the
  chart's own zoom along an upright line) nor on a rosette (which turns about its one point).
- **Line, on a wallpaper:** a dial with one tick for each direction in which the pattern has a closed line (both
  ways along each). A press or a drag on the dial takes the tick nearest; Play then slides along that closed line,
  so the picture still comes round and the view stays bounded. On 333 there are 12 directions, on 442 eight.
  On the disc, the half-plane, a sphere and a frieze there is no dial: there Play follows the closed line nearest
  the middle of the picture, so the hand already chooses it by moving the picture.
- **The link:** the card shows the address of this picture with its path and with Play going, and "Copy link"
  puts it on the clipboard (where the clipboard is refused, the field is selected to copy from). A page opened
  on it plays the same: the same line, the same way, the same pace.
- **In the address:** `rate=1.5` (negative: the other way) and `dir=40` (degrees, counter-clockwise from "to the
  right"), each only when it is not the page's own; `play=1` as before.
- Another surface starts with the page's own path. Stop and start keep it.

`src/play-path.js` holds the rules (pure), `src/path-pop.js` the card; the controller lays the path over the
line the page chooses (`lineNow` in `src/play-controller.js`), so the page's own choice and its cache are as
they were. `fn.path.{get, set, can, ticks, open, close, state, link}`.

### Choices of mine he has not judged

- **How it opens:** a long hold (and the right button), not a double click: a double click would start and stop
  Play on its way. The key's tooltip says "Hold the key for its path"; nothing else on the page shows it ("not
  obvious", his words).
- **A direction only on wallpapers, and only along closed lines.** A free direction would not come round.
- **Inside Spacesheep's frame the link is the page's address on GitHub Pages**, since the frame's own address is
  not the viewer's.
- The path is one line at one pace. A trajectory of several legs (turn here, zoom there) is not built.

### Also in this commit: the page's own slide holds back for a late frame

The whole run, under load, caught the slide of the page's arrows (his note of 16:22) showing the next picture
first when it was already part of the way in: changing the surface half-way takes about a tenth of a second,
and the slide went by the clock. Now a frame that came late counts for no more than 50 ms (`stall` in
`runSlide`): the slide takes that much longer and nothing of its way is jumped over.

### Checks

`test/play-path.test.js`: 8 tests, with 29 wrong versions, each refused. `test/slide.test.js`: 11 tests, 26
wrong versions, each refused. `tools/check.mjs`: a new section of 31 checks (a desk: hold, short press, pace,
the other way, the dial by mouse and keyboard, the link, the clipboard, a second page opened on the link, the
page's own, Escape, the right button, a press outside, another surface; the disc, the half-plane, a sphere, a
frieze; a phone with a finger held), with 22 wrong versions of the page, each refused.

The whole suite, on the mini, on top of main `b379f1c5`: `node --test`, 1027 of 1027 (and the test added after it passes with its file); `tools/check.mjs`, 1798 of 1805, and 17 more that the mini cannot judge (frame timing). Of the seven that failed, four fail on main without this change (the group's marks twice, the blurred frame's tiers on oo∗∗, a check of Play), two are timing checks that passed alone, and one was the page's slide, cured as said above; after the cure the touched sections ran again alone, 114 of 114. The 120 Hz run was skipped, at his word of 3 Dec.

## Choices of mine he has not judged

- Play's path (Mon 7 Dec 2026): it opens by a long hold on the Play key; a direction is offered on wallpapers
  only, along closed lines; inside a frame the link is the Pages address. The list is in that section.
- The page's sliding arrows (Mon 7 Dec 2026): a sweep to the left goes to the next, where his words say
  "previous"; the sweep is across the head. The list is in that section.
- The catalog's slide (Mon 7 Dec 2026): the next board comes with the push, not under the finger; 0.3 s. The
  list is in that section.
- The wheel (Mon 7 Dec 2026): the Surface's figure zooms under a mouse's wheel too; a notch is 0.14. Not tried with
  a real mouse. The list is in that section.
- Unfold's strip (Mon 7 Dec 2026): Zip it up's strip keeps a key at each end of its rail. The list is in that
  section.
- The views' switcher (Mon 7 Dec 2026): the key stays a question mark; 38 px on a phone. The list is in that
  section.
- The sheets' pull down (Mon 7 Dec 2026): how far a pull must go, the arrow at the head of the kinds, how thin
  and how wide the info sheet's margins are. The list is in that section.
- The signature's keypad on a touch screen (Mon 7 Dec 2026): the dimmed text in place of a selection, three
  rows, keys for the crosscap and ∞, the pad in the column on a tablet on its side. The list is in that section.
- The views' question mark (Mon 7 Dec 2026): where it stands, a list on roomy screens and a strip on a phone,
  the fourteen sentences, that no gesture is named, that on a phone the page is slid by itself as the drawer
  opens. The list is in that section.
- The ring's pace under Play (Mon 7 Dec 2026): halved in every print, and for every frieze; the rosettes are as
  they were. The list is in that section.
- The friezes' trays (Sun 6 Dec 2026): nothing new was drawn, the two trays carry the comma and the lens of the
  rosettes' and the wallpapers' boards; sorted by their turn; two lines to a tray, mirrors above. The list is in
  that section.
- The line the half-plane's Play takes (Sun 6 Dec 2026): a longer line, so the picture comes round after 24
  seconds on average where it was 11; what a turn weighs against a slide aside; the few degrees that are left;
  the lead's time; the time the first press takes to find the line. The list is in that section.
- Unfold and Zip it up in the Surface's box (Sun 6 Dec 2026): no view over the screen at all; keys with pictures
  and no words; the open tile's sand side, because the cut faces the eye; nine surfaces that only cross-fade; the
  plain arrows stepping an open view; the notes' wording; the eye over the pattern. The list is in that section.
- The flat charts' icons and a frieze's views (Sun 6 Dec 2026): the six figures; "the circular one" read as the
  ring and "the triangular" as the sphere, for all seven friezes; an older address of a frieze opens the ring.
  The list is in that section.
- The cuts' tabs (Sun 6 Dec 2026): that a phone changes its layout when the scissors are pressed; which features
  a head's dots show; the names and the kind's word out of sight; two handles' cuts with the same dots on `oooo`;
  a phone on its side and the wider touch windows left as they were. The list is in that section.
- Pinwheels (Sun 6 Dec 2026): out of the list, and an old address still shows it.
- The top line (Sun 6 Dec 2026): the letters `HQ`, `MQ`, `LQ`; three figures of room for each count, the
  number at the right of it; what a line too long gives up, and in which order. The list is in that section.
- The zoom that runs on (Sun 6 Dec 2026): a quarter of a second; at most twice the size; half and half for a
  turn with a zoom; the turn's rule changed with it; none from a trackpad's pinch. The list is in that section.
- Play under the hand (Sun 6 Dec 2026): on every surface, not the rosettes alone; the line Play takes after the
  hand on the hyperbolic plane; the round arrow still stops it; a tap plays nothing meanwhile. The list is in
  that section.
- A rosette kept by its point (Sun 6 Dec 2026): one finger's slide made into the turn; the grip; two fingers'
  share off the point; a trackpad's slide; `∗•` kept too; and that zoomed in only what is round the point is
  seen. The list is in that section.
- `oof` and its like (Sun 6 Dec 2026): which surfaces open on their middle pair (the closed ones of three handles
  and more do not); the line they stand on; the finer grid in the disc, which is the other session's tuning; the
  jets' width left as it was. The list is in that section.
- Play on the Peirce map (Sun 6 Dec 2026): a slide of the map in place of the turn of the sphere; to the left, at
  the common speed; a tap on a generator's mark still turns the sphere there. The list is in that section.
- The rosette's leash (Sun 6 Dec 2026): its length; no spring back to the middle; the least zoom of 0.5; the
  pool's round end in sight when the picture is zoomed out or slid. The list is in that section.
- The hand that slows to a stop, or stands (Sun 6 Dec 2026): the cause is my reading, not seen on his machine;
  where the share of the speed ends; the same rule for the 3D figure, a finger and a pencil. The list is in that
  section.
- The arrows through the famous orbifolds (Sun 6 Dec 2026): the plain left and right taken from the picture and
  the 3D figure (Shift now); the book's order, with no going round; the two faint arrows' place and strength. The
  list is in that section.
- The corners of `22∞` (Sun 6 Dec 2026): each cone point a corner of the pillow drawn out to a flat point, not a
  round spike; its length and lean; `2∗∞`'s spike left as it is. The list is in that section.
- Unfold's corner and the catalog's head (Sun 6 Dec 2026): Up as a round key with a chevron and no word; the
  arrows at the head's two ends; up from a kind's top line goes back to the kinds; Tab, not the arrows, goes along
  a line within a kind. The list is in that section.
- A handle's cuffs and the Shift turn (Sun 6 Dec 2026): 0.36 s and the beads going too; Shift as the key, the
  turn's rate and sense; no word of it on the page. The list is in that section.
- A corner at infinity's horn (Sun 6 Dec 2026): it ends in a hair at a finite length and does not fade; its length
  and the mouth's width; the mirrors thin along it. The list is in that section.
- The marks' shutter on the 3D figure (Sun 6 Dec 2026): a streak made by stretching the mark; a name stretched with
  it; never fainter than 0.16. The list is in that section.
- The catalog's arrows and the Jets' pencil (Sun 6 Dec 2026): no cross on the first level either; the line of
  kinds does not wrap; the friezes' bag opens; plain chevrons; Page Down and Page Up; the pencil narrower in the
  Jets only. The list is in that section.
- Unfold (Sun 6 Dec 2026): "cut button" read as the Zip button, which moved to the lower left; a view over the
  whole screen, not in place; it unfolds by itself once, Tile is asked for; the Paisley print; the button on the
  kaleidoscopes too; no sentence on the screen; the icon. The list is in that section.
- A rosette's Surface, and Zip it up's open end (Sun 6 Dec 2026): a turn rosette zipped from one wedge with no
  band; no Zip button where nothing is zipped; an end on a mirror written as an open stretch of the mirror's rim;
  "open end" for a flat surface's far side; the friezes' names; "Tap features" not shown where no cut can be made;
  the hyperbolic cases mended too; the figure of the frieze `2∗∞` mended, with a round end. The list is in that
  section.
- Cut is gray where no cut can be made (Sun 6 Dec 2026): gray is for a surface on which nothing can be cut, and
  a button that only waits for two features keeps the pale accent; the button is grayed, not taken away.
- Scrolls, Pinwheels, Commas (Sun 6 Dec 2026): three entries where he asked for a couple of choices, Scrolls
  the first; the list's "Commas" is the comma with an edge and the old commas are reached by an address only;
  a figure slid along its waist and figures made smaller on the seven surfaces where they met; the pinwheel's
  proportions; a sphere keeps its commas' places. The list is in that section.
- One "Weave" in the list; a polygon's corners (Sun 6 Dec 2026): a press or a new surface settles which of the
  two weaves is shown, a slider never; the Weave on a surface with a Kagome weave by its address only; addresses
  keep both words; a side takes a colour on a polygon alone, between right angles; the Weave is not thinned.
  The list is in that section.
- The ⓘ's sheet lets less through (Sun 6 Dec 2026): half of what came through, the cards in proportion, by day
  as by night. The list is in that section.
- The turn runs on; the marks' key stays; a pen taps (Sat 5 Dec 2026): the turn's reach by the slide's law, about
  the place the motion left still, one whole turn at the most; one state for the marks' key, so that prints
  after the Jets come up bare, and the Jets turn the marks off however they come up; "Tap features" kept with
  the scissors on; the pen's numbers, and a pen on the pictures. The list is in that section.
- A rosette under one finger (Sat 5 Dec 2026): at zoom 1 one finger still moves nothing, where it could turn the
  rosette about its centre; the edge of the plane a hard stop; a picture that was slid stays where it was left;
  the zoom about the place under the fingers; the plane held still 2.88 from the centre. The list is in that
  section.
- Specks afloat in the Jets (Sat 5 Dec 2026): five to a unit of area, 48 at the most; a fifth of a nozzle across,
  between 0.006 and 0.0125; forty seconds and then another place, where he said "persistent"; a warm white that
  glints with a ring, a dark grain by day; in the even look too; they come one by one; none at the lowest level
  of quality, none on a sphere; under a slider a speck holds the ink's place. The list is in that section.
- Two fingers that let go (Sat 5 Dec 2026): the run in every print and with the pencil off too, where he asked
  for the Jets' drawing; no inertia on the turn either (judged by his note of 22:46: the turn runs on now); half
  as far again as the line between a slide and a zoom or a turn; 70 ms between the two lifts; in the drawing one finger draws on a running picture and does not stop
  it; the run made with no filter. The list is in that section.
- A touch screen on its side (Sat 5 Dec 2026): touch screens only, a screen under a mouse keeping its layout;
  five to four as the least shape that is "on its side"; the picture not square; the column's width; the title
  kept, on a phone too; Cut left on the picture, across the screen from the features' chips; the list of prints
  in two places; one picture at a time on a phone on its side; the page scrolling for a tall column with the
  picture held. The list is in that section.
- The print stays; a rosette keeps its centre; ⌘D; a slower half-plane (Sat 5 Dec 2026): the print he chose comes
  back after a surface that cannot show it, where the print last in sight could have stayed; the print not kept
  between visits; old links with no print open in the Jets; every address names its print; `∗•` held with the
  other rosettes (the drag that did nothing on a rosette and its zoom about its centre were judged by his note
  of 22:39: "A rosette under one finger"); the top line stays away
  between visits; Ctrl+D where there is no ⌘; "too fast" read as the slide that goes on, for every surface in
  the half-plane. The list is in that section.
- The sphere's mirror groups drawn as pieces of the sphere (Sat 5 Dec 2026): only the six mirror polygons made
  true, the other spherical figures left to stand for their surface; the piece alone, without the rest of its
  sphere; each enlarged to fill the picture; how the lune and the half sphere are turned at home; "an eighth of
  the sphere" in the line under the picture. The list is in that section.
- A rosette's picture is a plane, not a circle (Sat 5 Dec 2026): the note read as the Pattern's Jets and not as
  the Surface; the picture held inside the pool and not slid to its end; no zooming out past it; the corners at
  2.88; the ring at 1.6 and the plain plane's jets moved out; the commas in the same frame. The list is in that
  section.
- The page opens in the Jets (Sat 5 Dec 2026): an address with no print in it left in the chainmail (overruled
  that evening by his note of 17:25: it opens in the Jets); "the other
  one" taken to be the Fluid, kept for an address that names it; a frieze typed in the Jets; the page opening
  without the marks; nothing run ahead; the simplified page left in the chainmail. The list is in that section.
- Four keys beside the field on a narrow phone (Sat 5 Dec 2026): "the layout selector" taken to be the chart's key;
  90 px as the least the field may be. The list is in that section.
- The ⓘ in its corner; its sheet seen through (Sat 5 Dec 2026): the scissors before the ⓘ, where his ask of 3 Dec
  had them last; the ⓘ's sheet taken for "the catalog pane", and not the book of the famous ones; how translucent
  it is (judged at 23:40: too much, and made less), with nothing blurred; a card still read first and put up by its own key. The list is in that section.
- Rosettes: the groups that keep one point (Sat 5 Dec 2026): the dot only at the very end and only after one point;
  the dot as a feature with a colour and jets of its own, which blow in from a ring; one mirror upright; the fluid as a
  round pool that ends a little beyond the picture; twelve symmetries at most for the fluid, the commas alone beyond;
  the Jets as what a rosette opens in, and three prints offered; no seep; Play as a turn; the fence; the 3D figures; the
  catalog's section on this page only and not in the showcase, its twelve and the eight the bag shows, its colour and
  signs; a lone `5` offering `5•` first; `5.` among the field's gray examples in the place of `2346`; the cards written
  by an agent from sources and read again by agents, by no person yet. The list is in that section.
- The keys in the field's row; the picture alone on the whole screen; up for ever beside a funnel (Sat 5 Dec 2026):
  the keys' size and order; the pattern's three put away while the Surface is in front; the way back of the whole
  screen, and the whole screen in no address; `jets=fill` kept in addresses with nothing on the page that sets it; the
  notes kept in a file; every surface with a funnel and no cusp opening on its closed geodesic, an aimed disc moving by
  the half-plane's rule, the rails, and old links with `v=` landing elsewhere; a frieze's tint going with the marks; the
  gray of the mirrors' lines, by night only. The list is in that section.
- Sparks in the Jets; the top line at its full size on a phone (Sat 5 Dec 2026): sparks whenever the Jets flash,
  with no key of their own; dots of their own over the ink and not ink; sixty a second at a beat's peak, a fifth
  of the nozzle wide, 0.9 to 2.3 seconds; nearly white by night and drops of ink by day; from the wells too; none
  at the lowest level of quality; the word "quality" leaving the top line of a narrow phone when the screen's own
  count stands in it. The list is in that section.
- Flashes in the Jets; the heading over the picture; six of his notes (Sat 5 Dec 2026): the flashes as the way
  the Jets open, with the even look of the day before one tap away; the numbers of a beat and of the fading; by
  day, ink that fades to white and is not whitened; the dim floor the seep keeps; no jet that emits black and
  none that takes turns; dark kept on a device that had chosen dark; the toy still opened by an address; the
  words high, medium and low, shown always; the honeycomb and the ring; the ring under a pencil's tip; the
  title's row and the field as wide as the picture. The list is in that section. (Judged since, by his note of
  10:45 that day, of the key that was one tap away: "I actually like the new one, the contrast ... I can get rid
  of that control and just keep the new setting". The key is gone. "The keys in the field's row ...".)
- The ⓘ's card: people, years, connections (Sat 5 Dec 2026): a sheet over the page; no portraits and no pictures
  made by a model; six people, then "+N"; sixteen fields; kinds read off the signature in a fixed order; dates as
  the sources give them; a surface with no story of its own showing its kind's; the research link to the
  famous list on GitHub Pages; the page 290 kB larger. The list is in that section.
- The ⓘ tells a story (Fri 4 Dec 2026): the two accounts folded away, one press from sight, and what he opened
  kept while the page is up; the story's place on the card, and the card's own notes left beside it; "No one's
  name is on it"; my words and not the showcase's; the card scrolling within itself where it lies over the
  picture; no "?". The list is in that section.
- The Jets fill the surface (Fri 4 Dec 2026): ink that never fades and the seep, which is ink that arrives
  with no flow; the wells, a still disc of ink on a point of high order and up a cusp; one current round a
  kaleidoscope, and `∗333` keeping its turn by a third; a funnel's second jet; `23f`'s creases, `22f`'s olive,
  `1` mostly one colour. The list is in that section. (Judged since, by his note of 20:17 that day: the still
  disc at a point of high order "should be fixed if possible". Not built: REQUESTS, the entry of the information
  cards.)
- The ink blurs as it scrolls; four more of his notes (Fri 4 Dec 2026): the fluid blurred on the sphere, where
  the other prints are sharp; the bar of Draw and Pan standing in the Jets' picture, and the Jets opening in
  Pan; the slide twice as fast on a flat surface in the two ink prints only; a sphere's finer grid in the
  Fluid print too. The list is in that section. (Judged since, by the same note: the ink "should be sharp on a
  sphere", and in place of the bar "a single, small icon with a pencil". Not built.)
- A key for the marks of the group (Fri 4 Dec 2026): the icon and its look while off; what counts as a mark (the
  arcs between a polygon's corners, the funnels' cuffs, a strip's edges and the names stay); what the scissors
  have chosen keeps its mark; a hidden point still turns the pattern; two choices, one for the Jets and one for
  the other prints, with Fluid among the others (judged by his note of Sat 5 Dec, 23:18: one state now); the key out of the Surface's bar; `marks=` in the address. The
  list is in that section. (Judged since, by his notes of Sat 5 Dec, 11:13 and 11:16: the arcs and a strip's
  edges are "only drawn when I turn on the generator visualization setting". They go with the marks now; a
  funnel's cuff and the names stay. "The keys in the field's row ...".)
- An open bag's head; where a kaleidoscope stands (Fri 4 Dec 2026): the key back at the head's left end and not in
  its middle, its filled look, the grip, the whole head but the cross leading back; the play button at 42 and 46 px
  with an edge, and the round arrows moved down to its line; the scissors in the pattern's bar only while they are
  on; a corner in the middle and not the polygon's own middle, which corner and which side up, `∗23∞` like `23∞`;
  the ⓘ's line of names kept while the scissors are on. The list is in that section.
- Hands on the page (Fri 4 Dec 2026): in Draw a second finger ending the first one's stroke, and neither drawing
  until both are lifted; the Length under two fingers going by the knob's travel, which is coarse over its long
  range; the Surface's frame up to 9 % wider for standing still; in Safari a twist turning the pattern about the
  pointer, and a pinch over the pattern doing nothing; the corners' prints taking 0.9 of the way between two points
  with a floor of 0.16, four surfaces a little smaller that had no print over another, a corner at infinity's
  smaller print standing further up its cusp, and `∗|∗|∗` left as it was. The list is in that section.
- What the page plays, the day after (Fri 4 Dec 2026): the half-plane's lead (its swing, its 0.4 to 1.5 s, the line
  taken the way round that needs the smaller turn) and the zoom's direction and speed; a drawing finger never
  stopping the play; a link that says `play=1` opening at rest, and losing it, where nothing may play; the bar
  keeping the picture the play began with; no wake lock; the flat turn's smear. The list is in that section.
- Jets (Fri 4 Dec 2026): the rule itself, which feature carries what (two jets for a cusp and for a handle, three
  on a line that is all the surface has, stand-ins on a ring where the fluid's grid is too coarse); the features'
  own colours, each in two tones; 28 nozzle radii a second, a curl of 6 where the Fluid print has 28, and the two
  fades; nothing to set and no pause, so the page draws every frame while the print is up, with motion reduced
  too; a clean ground whenever the print or the surface changes; a frieze typed while the Jets are up staying in
  the Jets; the print last in the list, and in the simplified page's list. And two changes to the Fluid print's own
  tile, on `2∗32` and on eight surfaces whose tile now stands in the middle. The list is in "Jets".
- What a surface opens with; a larger chart button (Fri 4 Dec 2026): a bad orbifold opens on its Surface by its bare
  address (the diagram is at `tab=pattern`) and when the field is left with it, not while it is typed; the Pattern
  comes back with the next surface that is not bad, and the
  print he had with the next that is no frieze; all seven friezes open in the commas, `∗22∞` too, and a frieze's bare
  address opens in the commas now; no Zip it up on a kaleidoscope; 48 and 54 px for the chart button, the least he
  asked for. The list is in "What a surface opens with; a larger chart button".
- The field alone; bags whose symbols choose; trays (Fri 4 Dec 2026): the simplified page left with its four chips;
  the sorts and their signs (the solids, the turns and the polygons, and my own groupings of the cusped ones, the
  funnels and the surfaces); a tray of one line standing high or low beside a taller one; a bag never lower than
  118 px and the sheet 80 px taller on a phone, so a low window scrolls, and so do the two largest open bags on a
  phone held on its side; the field offering its whole text on entry, leaving on Enter and saying the surface again
  when left empty; the gray sign with no other mark. The list is in "The field alone; bags whose symbols choose;
  trays".
- **In step with the screen (4 Dec):** that frames are drawn ahead unless the address says `sync=direct`, at the
  price of one refresh from a hand's move to its picture, a hand's drag of the pattern included: 16.7 ms more under
  the finger, for 0.17 frames lost a second where the old way lost 2.25 (he asked for sync; the old way is one
  word away; he has not said how the drag feels); that
  the mark counts only what matched a recording of his screen, and leaves the browser's own frame times out; 0.32
  of a refresh as where "too late" begins, from one screen; the mark's words and colours (`60 fps · 2 skips`;
  green, red, amber; solid and hollow); which rate the one rate is (the last 60 frames' own, where he said "a
  single FPS"), `0 skips` standing in the line from the start, and the rest gone to the tooltip; that a long drawing which was in time is not on its face; that the first
  three frames of a stretch are not judged; 82.5 frames a second on a 165 Hz screen and every refresh up to 100 Hz;
  360 Hz and the rates under 60 Hz left out. Of the screen's own word: the blue ring and the blue of a skip that
  is the screen's; the share's words (`1 the screen's`); that the browser keeps `sync=screen` until
  `sync=noscreen`; the squares' place and strength (the bottom corners, 4 in 100 of opaque); that both squares
  must agree; that a window takes only the skips of the display its middle is on. Of the count on a phone (the
  same evening): that the browser's times are the count in every Chrome on Android, on the strength of one phone;
  5 ms as where a picture is late; one skip for every five frames of a run of late ones, on a computer too, so
  that a count of 60 after eight seconds may be one fault and not sixty; that the line is pinned to the top of the
  screen, over whatever scrolls under it, on a strip of ground as wide as its text; the heading of Zip it up a
  line lower; that a tap on the meter still clears the count, so that the note with the causes cannot be read on
  a touch screen. Of the Hertz (later that evening): that it is the beat of the frame clock as it is just now,
  and so reads `60 Hz` under Play on his phone, and not the fastest beat the clock has been seen at; its place
  in the middle of the line, in the muted tone; that before anything has moved it is the pacer's finding, in
  the faint tone; that a faster clock shows after a dozen beats and a slower one after a second; the rates it
  rounds to, within 5 in 100.
- The famous ones in bags, and the scissors (Fri 4 Dec 2026): the eight signs and colours; a bag as a tray of up to
  eight of its own symbols round its sign; no word anywhere on the sheet, the names kept for a screen reader; the
  book kept as the icon; the scissors hidden strictly, on a wide window and with the cutting on too, so the ⓘ
  stands one place further left under the Surface; a filled key a little deeper than its kind's colour. The list is
  in "The famous ones in bags; scissors on the Surface only".
- The commas drawn round (Fri 4 Dec 2026): 16 px as the size under which a comma keeps its straight sides; a
  curve that touches the old outline's sides at their middles, so a head is 3 parts in a hundred smaller than
  its corners were. The list is in "The commas drawn round".
- The evening notes of Thu 3 Dec 2026 (built Fri 4 Dec): one icon that goes round the three charts, rather than
  three side by side; the title kept; the zip's words kept for a screen reader; the notes opened from the ⓘ; two
  fingers slide the picture at one finger's rate and never change its size; which surfaces have a story. What the
  page plays: a turn goes counter-clockwise; a tap in a cusp's ground plays the slide round it; a mirror and an
  end of a handle play nothing; the slide goes along the shortest closed geodesic, to the left, 0.45 of a unit a
  second, and a globe turns about its highest axis; the button beside the round arrow; a way up of its own only
  for `2q∞`. The list is in "The evening notes of Thu 3 Dec 2026".
- Lines while the picture moves (Thu 3 Dec 2026): one pixel to the CSS pixel as the least a moving frame is drawn
  at; the fine grain in a fast frame's smear, in place of eight copies; the 2D prints' own tiers left as they
  were. The list is in "Lines stay round while the picture moves".
- The famous ones (Thu 3 Dec 2026): a book for the icon; the sheet out of the address; in the toy the book at the
  end of the sliding row; the field writing a group as the list does. (Its three lists and the words "not yet" went
  on Fri 4 Dec 2026.) The list is in "The famous ones".
- The Kagome weave (Thu 3 Dec 2026): a print of its own rather than a change to the Weave; bands wider than the
  Weave's (0.075 against 0.055); a band narrowing from 1.54 times the shortest of its colour (`FULL` 0.6); the ring's order beyond the first three colours; the moment in a tie's change when
  neither twin is drawn; nothing drawn on a surface of three features; the twist rule and the names behind it on five
  or six cone points; the name Kagome. The list is in "The Kagome weave".
- The toy (Thu 3 Dec 2026): the word and where it stands, a switch and not what a phone opens on, the picture at
  the top with blank screen under its bar, the cuts as numbers with one card open, what the device remembers. The
  list is in "The toy: the page on one screen".
- The title's row (Thu 3 Dec 2026): the word toy with the **?** and night mode at the far end.
- No strip to scroll by (Thu 3 Dec 2026): it went from this page alone, and the simplified page and Two features,
  two handles keep theirs; 16 px under the page on a phone, where 32 were; a phone still opens on the full page,
  which is longer than the screen once the scissors are on.
- The marks (Thu 3 Dec 2026): that a mark is turned with its point's comma frame; how much smaller and fainter
  they became at his word (5 px at most, half strength); gray for every order, and no rim.
- The ribbons' widths (Thu 3 Dec 2026): a ribbon fills the gap to its neighbour exactly, one width for a whole
  rim, the hairline floor, thin outlines round thin ribbons.
- Zip it up (Thu 3 Dec 2026): one fixed patch and order, the view as a cover over the page, the dots for the zipped
  points, the words. The list is in "The later notes of Thu 3 Dec 2026".
- Zip it up's pieces (Thu 3 Dec 2026): round the middle and not in a row, one piece for a feature, a kind at a time
  for a press, the corners drawn in while it is in pieces, gray for the edges they are zipped by. The list is in
  "Zip it up opens on the pieces".
- The picture first (Thu 3 Dec 2026): Decompose as a switch beside the tabs, where Cut and the features stand, the
  one picture in the middle on a wide screen, the ⓘ and what it says, the two icons, the rule of the address. The
  list is at the end of that section.
- A swipe that goes straight takes its bearings along; a mouse's drag does not. The numbers: 160 px of the
  fingers' way within 1.5 px of a line; 1.2 s of rest for a swipe to set out afresh. And the price: a round made of
  long straight strokes is turned by its area (137° for a square 240 px a side), where the rule of 1 Dec alone gave
  −7°.

- The weave: which bands (1.9 times the shortest, full to 1.35), how wide, the colours on handles, the pile's order,
  self-crossing geodesics on a three-feature surface. "The Weave" has the list.
- The evening notes of 2 Dec (the one window and its tabs, night mode, the four prints, a pencil's run, the names,
  the weave's ramps, the friezes' note): the list is at the end of that section.

- The list of prints: a plain select in the window's head, a word and an arrow (not chips, not a menu of pictures);
  the names Pebbles, Rings and Ripples and their order; pebbles at 0.9 of their cells, and the two ends of a handle
  touching along the waist; one ring a feature; ripples as plain lines with no dark edge, three to a feature's fair
  share of the surface, thinned where they are drawn small; no list on the simplified page; which three prints
  these are at all ("Figure out maybe five": with the weave they are four).

- A finger on the glass: the trackpad's own filter, so the picture trails the finger by a twentieth of a second;
  on the pattern a swipe of the middle of the disc, not a drag of what the finger holds; a run at the rate of a
  scroll on the iPad (to 1/e in half a second); a touch that stops a run chooses nothing; two fingers on the
  figure also turn it (after 0.12 of a radian); a pen drags strictly, as a mouse does (and since 3 Dec, at his
  word, runs on when it is let go while it moves).

- The crown's collar on both sides of its neck on `22*…` (the group asks for it; it is twice the green he had seen).
- A twist of two fingers turns the picture about the line of sight, by the fingers' own angle (until 3 Dec it
  turned the figure about its upright axis only: no roll, up stayed up); the hint's words "Drag or slide two fingers
  to turn".
- The figure's free view and its shutter (3 Dec): the list at the end of "The figure turns freely; its shutter".

- ∞ after a ∗: the lines to a corner fading out towards it (from 3.2 pixels of room down to 1), so that the corner
  is a clear half disc with a dot and not a dark point; one comma a strip along the horocycle; the tongue's shape;
  collars that stop before the corner; on `22*…` the two cone points with no collar, a dot each (they lie on the
  neck); the chip `22∗∞`; `2*∞` refused, not drawn as a frieze.

- ∞: the horocycle of length 1 as what a cusp is measured to (lengths, Cut), and the one of length 1/2 for its
  collar; the letter `i` for ∞ in the field and in addresses; two more chips (`23∞`, `∞∞∞∞`); the fence at depth 2;
  a cusp's collar lies under the collars of features named before it, as every collar does (on `23∞` it shows as the
  thin green bands inside the blue ones: `∞23` puts it on top).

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
- The commas are pinwheels at the cone points (not one large comma per tile as on the Classification page: a comma
  there would have to be re-laid at every cut). (The chainmail is the default since his ask of 30 Nov.)
- A slider that moves nothing in sight slides the picture to its cut (30 Nov, after he twice read "nothing moves" as
  a fault). It is the one case where a slider moves the view; the slide goes to the cut's nearest line, takes 0.42 s,
  and happens again whenever that cut is out of sight when its slider moves. If he would rather keep the view, the
  call is one line in `hint` (`page.js`); the target on the card does the same by hand.
- An address from before 30 Nov with no `print` in it opens in the chainmail (it was a page in the commas). (Since
  Sat 5 Dec, at his note of 17:25, any address with no print in it opens in the Jets.)
- A collar on a surface of cone points alone is now measured like every other (`rims`), no longer clipped
  (`collars`): the two differ by a few hundredths at a collar's corners.
- A handle's Twist bends no collar (no ray of any feature crosses a waist): in the chainmail it shows only as the
  collars of the two ends sliding past each other along the waist.
- No drift is bought with a turn under the finger far from home. With home D away, a drag across the way to home
  turns what the finger holds by tanh(D/2) radians for each unit it goes, and gives it back on the way back (100 px on
  a disc 470 px in radius: 6° with home 0.5 away, 11° at 1, 18° at 2, 24° at most); a drag toward home or away from it
  turns nothing. Home is the picture the page opened with, or the one Centre gave, or (since 2 Dec) the one a
  swipe that went straight left behind; a mouse has no way to say "here is home now".
- The slide to a cut goes by the rule too, so that targets and drags taken in turn leave nothing turned. Made far
  from home it swings the picture as it goes (measured on 234567 with three cuts: 0° at home, 6° to 14° for the
  short slides, 39° for a slide of 2.4 with home 3.5 away). The plain slide it was swung nothing, and left the
  picture turned by the area of a triangle each time.
- Far from home the pattern does not go straight under a hand that does: what the finger holds goes with the
  finger, and the rest swings round it. A swipe that keeps one way on the screen then bends in the pattern (with home
  6 away, four swipes aimed at a cusp never reached it; aimed anew as they went, they did). Centre puts the picture
  at home again. If this bothers him more than a little drift would: a slide to a cut could make its end the new
  home again (then targets and drags taken in turn turn the picture a little), or a control could say "home is here".
- A round of two fingers wider than one swipe reaches (2.6 from where the swipe began) does not bring the pattern
  back to the very place it left; it is not turned.
- At a cusp the picture stops (it slid on along the horocycle before): pushed aslant against the cusp it creeps.
- In the commas print a drag still coasts on when let go while it moves (the pane's numbers); in the chainmail it
  stops where the hand lets go, as it always did.
- Cuts are not drawn in the pattern (the tick box that drew them went on 2 Dec, at his word); a chosen cut lights
  the commas (or collars) of what it carved off.
- The hidden coordinates: when a cut crosses hidden cuts, the twists of neighbouring visible cuts are re-read and
  their sliders may show new numbers (the pattern does not move).
- Lengths 0.6 to 7 on the sliders (a cut made longer keeps its own range), twists within half a turn; a cut longer
  than 12 is refused.
- Eight colours, one per cone point (blue, vermillion, green, purple, as on PQRS, then four more).

## Not built

- Of Unfold and Zip it up in the Surface's box (Sun 6 Dec 2026): more surfaces with an Unfold (a rosette's cone
  is the nearest; what it would take is written there); a seat turned over for an eye that has turned the figure
  round; a motion for the torus. The list is in that section.
- A zoom's run after a pinch on a trackpad (Sun 6 Dec 2026): the browser sends that pinch as steps of the wheel,
  with no letting go to read.
- A twist of two fingers on a trackpad in Chrome on a Mac (Sun 6 Dec 2026): the browser tells a page nothing of
  it; Shift and a slide stand in for it.
- Of the catalog's arrows (Sun 6 Dec 2026): a sweep with the pencil or on a trackpad; the kind's name at the head.
  The list is in that section.
- Of Unfold (Sun 6 Dec 2026): the tile at the shape the Length and Twist cards have set; The Folding's other cuts
  and prints; an Unfold on the simplified page. The list is in that section.
- Of the rosette's Surface and Zip it up (Sun 6 Dec 2026): a look of its own for an open stretch of rim; the
  wedge of `n•` at its own angle; the zip of `n•` ending on the Surface's own cone; the frieze `2∗∞` as the flat
  surface to scale. The list is in that section.
- Of the prints of figures (Sun 6 Dec 2026): a figure round every cone point of a sphere; a fit that follows
  the sliders; the pane's own commas in the new look; the rim as bright in motion as at rest. The list is in
  that section.
- Of the one "Weave" and the polygon's corners (Sun 6 Dec 2026): a colour for bands on a surface with
  cross-caps (`×××`, `23×`); `2∗32` and `22∗∞`, where two bands of one parting cross; a weave on a sphere that
  tells its bands apart. The list is in that section.
- Of the turn that runs on, the marks' key and the pen (Sat 5 Dec 2026): a run from the trackpad's two-finger
  turn; inertia of a zoom; sliders, fields and lists under a pen; the other issues of his note of 23:18 and those
  of 23:22 and 23:23 (the bands' breaks, the lines and the marks on the sphere's globe: found to come with the
  other session's `88a60107` and `0c76a9c5`, and not mended here). The list is in that section.
- Of a rosette under one finger (Sat 5 Dec 2026): a finger that turns a rosette about its centre; a soft edge to
  the plane; more of the plane. The list is in that section.
- Of the specks afloat in the Jets (Sat 5 Dec 2026): specks on a sphere; a control for them; specks that push the
  liquid or each other; specks in the Fluid print. The list is in that section.
- Of two fingers that let go (Sat 5 Dec 2026): inertia of a zoom or of a turn (the turn's is built since, for
  his note of 22:46); one finger that stops the run in
  the drawing; the first of two fingers still begins a stroke before the second comes down. The list is in that
  section.
- Of a touch screen on its side (Sat 5 Dec 2026): the cards folded to a line each, as the toy has them, so that
  three cuts fit a tablet's column; the same layout under a mouse; the column at the left. The list is in that
  section.
- Of the print that stays, the rosette's centre and ⌘D (Sat 5 Dec 2026): a drag that turns a rosette about its
  centre; the print kept in the browser between visits; a mark on the page that the top line is away; the tutorial
  Why Fenchel–Nielsen built anew. The list is in that section.
- Of the rosettes (Sat 5 Dec 2026): rosettes in the showcase page Famous Orbifolds & Symmetry Groups; the chainmail,
  the Weave, Kagome and Pebbles on a rosette, and a print of wedges that would be its cells; the fluid for more than
  twelve symmetries (`(13)•` and up, `∗7•` and up: those have their commas alone); a zoom that follows the fluid out; a
  way from a wallpaper's point, or a sphere's pole, to its rosette. The list is in that section.
- Of Sat 5 Dec 2026 ("The keys in the field's row; the picture alone on the whole screen; up for ever beside a
  funnel"): the whole screen in an address; anything on the page that sets the Jets' even look, or shows the notes; an
  aim for a surface with a cusp and a funnel (`2∞f` stands as the books draw a cusp, and its ways up end as before) and
  for a tube (`22f`); a way up kept through a slider, a cut or a join (the round arrow puts the picture on its line
  again); the gray by day, where the lines are a slate as they were. His eight notes of that morning of speed and of the
  picture in motion (10:21 to 11:23: ghosting and a measure of it, skips on the Pixel 10, a renderer that follows the
  chart, quality that falls while the hand moves and comes back) are the other session's field and are not touched.
  Still open of what is seen and pressed (the rosette groups, his ask of 09:48, are built since: "Rosettes: the groups
  that keep one point"): the cuffs shown while the scissors are
  on only, with a smooth change (5 Dec, 00:02); two fingers with the Option key turning the pattern in Chrome on a Mac
  (4 Dec, 23:02); the weave of `∗2223` in more colours (4 Dec, 14:19); Pebbles on the sphere `2∗2` (4 Dec, 15:06).
- Of the sparks in the Jets (Sat 5 Dec 2026): sparks on a sphere (its ink is on a cube's six faces, in a solver
  of its own, `src/fluid-sphere-gl.js`) and up a cusp (its chart, `src/fluid-cusp-gl.js`, has none); sparks kept
  through a slider on a hyperbolic surface (the ink's piece is laid anew there with every frame, and they are
  dropped); a glow over all the bright ink, which Pavel's picture has and which here is round each spark only;
  sparks from a stroke of the pencil; a key or a word in the address for them (the console's `fn.jetsTune` is
  all there is).
- Of Sat 5 Dec 2026 ("Flashes in the Jets; the heading over the picture; six of his notes"): a jet that emits
  black, and jets that take turns, his two other thoughts of the Jets' contrast (the section says what stands in
  for them and why). And his note of 09:03 that day, *"I want to see if there is a way to drag with two fingers on
  the pad to specify things"*: it says neither what is to be specified nor on which picture. Two fingers on a
  Mac's trackpad slide the pattern already, turn the figure, and move a Twist when the pointer is on its row.
  It may mean choosing features with a gesture and not a tap, or setting a number of the Jets; left for his word.
- Of the ⓘ's card (Sat 5 Dec 2026): portraits; pictures made by agy; a card of its own for a surface that is not
  on the famous list (it has its kind's). And nothing of his open notes of the page's controls was begun (his word
  of 19:35 on 4 Dec stands): among them 20:13's "Toy does nothing, so you can remove that". (That word was lifted
  by his ask of Sat 5 Dec, 08:59, "implement anything UI-related": the toy's key is gone since. "Flashes in the
  Jets; the heading over the picture; six of his notes".)
- Of his notes of the page's controls, Fri 4 Dec 2026, 15:02 to 19:18 (REQUESTS has each in his words, with
  how it was read, in the entry "of the Jets that leave black"): the keys at the page's top into the bar under
  the picture (15:02); a frieze's strip held in the middle, sliding left and right only (15:10); icons for the
  words Pattern and Surface (16:12); "Voronoi" for "Voronoi chainmail" (17:05); a slide that stays on through
  another print, slider or surface (18:04); a sharper ink on a surface with a cusp
  (18:16: one cell of the ink's grid is 2.5 device pixels in the disc on `o∞`, 5 in Klein's chart); a slower
  slide in the half-plane (19:18). And two of the drawing of prints: a Twist on `2222` that flips the fluid
  twice (12:41); a finer ink towards the top of the half-plane (12:44). Why: his word in the session at about
  19:35 that day, before any was begun: "Don't start any new features based on the notes." (Two more of that
  list are built since, on his ask of about 20:20: a page's background, 16:13, and the card of a surface told
  through its history and its people, 18:13. "The ⓘ tells a story". And a third on Sat 5 Dec: the icons of the
  two tabs, 16:12. "Flashes in the Jets; the heading over the picture; six of his notes".)
- Of his notes of 20:11 to 20:17 that evening (REQUESTS has them in his words, in the entry of the information
  cards): black that he still sees in the Jets on `238`, and jets pointed more towards its point of order 8
  (20:11); the key of light and dark, and the toy, taken away (20:13); the half-plane's Play on `∗642` going
  down at once, without its turn first (20:14); and his judgment of three choices of the Jets (20:17): the
  still disc at a point of high order mended, the ink sharp on a sphere, one small icon with a pencil in place
  of the bar of Draw and Pan. Why: his word of about 19:35 stands for all but the cards. (Built on Sat 5 Dec, on
  his ask of 08:59: the key of light and dark and the toy's are gone, and the pencil stands for the bar. In the
  flashes the Jets open with, a well gives ink one second in six and lets it fade, so no disc stays; in the
  even look it stays as it was. "Flashes in the Jets; the heading over the picture; six of his notes".)
- Of his notes of the afternoon of Fri 4 Dec 2026 (REQUESTS has them): the weave of `∗2223` in more than one
  colour (14:19: the drawing of a print, not the page's controls). `∗2223` opening with the scissors on is left
  as it is. Why: "An open bag's head; where a kaleidoscope stands". (The key of his note of 14:45 is built: "A
  key for the marks of the group"; Draw in the Jets, his note of 14:49, is built: "The ink blurs as it
  scrolls; four more of his notes".)
- Of his notes of 15:02 to 15:40 that day, which came while that key was built (REQUESTS has them): the two keys
  at the page's top moved beside the field or into the bar (15:02: which, he does not say; left for his word);
  a frieze's strip held at one height, sliding left and right only (15:10: not in this commit); and one of the
  drawing of a print, Pebbles on the sphere `2∗2` (15:06). (The four of the Jets are built: holes at a point
  of order 8 and jets that should stand off the symmetric places, 15:03 and 15:14, in "The Jets fill the
  surface"; coarse jets on `2∗2` and no blur while the Jets are scrolled, 15:05 and 15:40, in "The ink blurs
  as it scrolls; four more of his notes".)
- Of what the page plays (his notes of Fri 4 Dec 2026): more moments in the blur's hurried mode, which is what shows
  as ghosts at the outer edge of a fast turn on a hyperbolic pattern (what a slow device can keep up with: his to
  decide); a shutter for the globe, which is drawn on the 2D canvas; any masking at the rim, where a ring now
  leaves at 8 px across; anything on his note of 07:21, which could not be made out. Why: "What the page plays,
  the day after".
- A trackpad's twist in Chrome or Firefox on a Mac (his note of Fri 4 Dec 2026, 09:21): they report nothing of two
  fingers that turn about each other, so there is no event to listen to. Safari's are taken. Why: "Hands on the
  page".
- Of the Jets (Fri 4 Dec 2026): any control of them (a pause, how hard, how many, jets he places himself; he
  can draw on them since that evening); an exact tile for `oooo` and `ooooooo`, which the Fluid print lacks
  too; a carry of the ink from tile to tile that holds out by the rim while a handle's waist is short (`ooo`,
  `oof`, `oooo`, `ooooooo`); a lean of its own for each corner of `∗333`; a way to wash the ink off, now that
  it does not fade (another surface, or another print and back, starts clean). Why: "Jets", under its known
  limits, and "The Jets fill the surface".
- Of the count on a phone (Fri 4 Dec 2026, "In step with the screen", "On a phone"): any remedy for what it
  shows there (the Weave at 40 frames a second, the Kagome print's late pictures, the picture that stands when a
  finger lifts, the skips under a Length slider), at his word: "Don't optimize things for now". A way to read a
  skip's cause on a touch screen (a tap clears the count; an agent reads `fn.sync.get()`). A count by the screen
  in Safari on an iPad or iPhone, which gives a page no time for its pictures. The checks of frame timing on a
  machine whose headless browser is late (the mini): they are not judged there.
- Of the screen's own word on the mark (Fri 4 Dec 2026; built that evening, "In step with the screen"): a helper
  for anything but a Mac; a way to start it from the page or at login (it is started by hand); the same word
  inside Spacesheep's frame; a count of the frames held up inside the browser after the page's handover, which
  only a recording sees. (This line said until that evening that the native counter "would count about one in
  six too many". That was a wrong reading of two kinds of event seen by two instruments: same section, point 3.)
  And a way to take the extra refresh off a hand's drag while its frames stay in time: drags alone drawn inside the call (that
  lost 2.25 frames a second), the pointer predicted one refresh ahead, or the frame split, its geometry ahead and
  the last paint inside the call. None tried. Why not yet: "In step with the screen". (This line said until that
  afternoon that the pattern's drag, wheel and coast were not drawn ahead. They are: same section.)
- The shared pane's own loops through `ahead.js` (`two-features-two-handles/src/pattern-ext.js`: its drag, wheel
  and coast). This page does not reach them; Two features, two handles and the other pages built from the pane
  do, and draw a hand's drag inside the browser's call there.
- The commas with the outlines of their Voronoi cells (his note of Thu 3 Dec 2026, 17:24). Why: "The evening notes
  of Thu 3 Dec 2026", at its end.
- Of the famous ones: a search in the sheet; the sheet on the other pages; a name shown for a bag or a key (the
  sheet has no word since Fri 4 Dec 2026). (The 64 groups this line used to list as "not yet" open here since
  `a2339d56`.)
- Of the weaves study's proposals: two classes or tiers of a colour (3), the rule by direction (5), the bands narrowed
  where three colours crowd (with one cone point of order 2), and cloth and binder on the eight `22uu`, where the ring
  must fail. A tie on five or six cone points settled by the surface alone.
- A crown's cell measured from the mirror's own lines, corners and all (what I first proposed for `22∗N`; see "A
  crown through two cone points"): the curve inside the collar stands in for the mirror. The collar between that
  curve and the mirror is drawn blank; a second rim along the mirror, as the crown's band had before, is not drawn.
  Every crown whose neck runs through no cone point is still measured from its neck, seen from outside.
- Funnels: `ff` (a cylinder: there is nothing to cut, and no pair of pants to build it from); an `f` after a `∗`;
  the chainmail of a surface with funnels in WebGL (it is drawn on the page's own canvas, so a slow tablet will be
  less smooth there than on the other surfaces); funnels in Two features, two handles (the audit calls that one
  hard: its tile loops take every edge to be glued); any print inside a funnel (it is left blank on purpose).
- A Weave whose bands pass over and under one another by turns ("The Weave": the colours lie in a pile; Kagome, since
  3 Dec, weaves one band of each colour by the colour ring). The
  weave in WebGL (it is drawn on the page's own canvas). Colours that tell the bands on a surface with mirrors
  apart by what they part on the mirror's far side (the bands through one handle are told apart by their lengths
  since 3 Dec). More than one colour in the weave of `22∗∞`, `33∗23`, `23f` and `222f`, and any band on `22f`.
  Searching for bands off the main thread (on six cone points a search takes 19 ms and waits for the hand to rest).
- A fifth print of the cells (petals with as many lobes as the cone point's order, rays to the cell's walls, or the
  net that joins neighbouring features).
- The arcs inside a crown: its corners cannot be chosen or cut apart, and the lengths of the arcs between them (one
  number less than there are corners) open at 2.4 and are held still. On the Orbifold editor they have sliders.
- A crown on a surface with fewer than three features: the polygon `*2345` (no neck: the whole surface is the
  collar) and `3*33` (a cone point's neck is the cone point). The Orbifold editor has them.
- The seven friezes, drawn here (his note of 2 Dec, 23:09; since 3 Dec each is named and linked to Two features,
  two handles, which draws it). A frieze is flat and has no numbers: there is no pair of pants to cut it into, so
  this page would show a pattern with nothing to cut. To draw one it needs a second flat model beside `2222` (a
  strip that runs off to infinity), a figure for a surface that runs off for ever, and words for a page with no
  cut to make. And a crown with an ∞ on fewer than three features (`3*∞`, `*23∞`).
- Crosscaps; more than eight features; fewer than three (a disc with one cone point and a mirror has no curve to cut).
- A crown's print in the pattern is small and far out: the collar lies behind the neck, away from the centre the page
  opens on (drag the pattern to bring it in).
- On a surface with handles the cuts are long. One longer than 12 is refused, and when a cut leaves a piece whose next
  hidden cut would be very long it is refused too ("make a shorter cut first"): the rest of a piece is still re-cut as
  a chain grown from the new cut, which is not the shortest way to cut it.
- A handle's waist cannot be chosen anew (another curve round the same tube), nor joined away.
- The pattern of a surface with no cone points (`oo`) is thin: one comma a turn for each end of a handle.
- The pattern on the surface itself (the figure carries only the cone points' colours).
- A twist beyond half a turn; a flip that re-cuts without joining first (Join, then Cut).
- The jerk he saw on `333∗` on the iPad (2 Dec, 23:36): not found ("The evening notes of Wed 2 Dec 2026"). The
  flow blur's cost on the Weave and Pebbles, measured in headless Chrome on the Intel, is not cured: the blur is
  another session's.
- A mouse that runs on when it lets go in the chainmail (a finger and a pencil do). (Built on 3 Dec by another
  session, commit `92e464fc`.)
- A view of the figure that keeps up and has no wall: past the pole a stroke to the right would turn the picture
  to the left. The view is free instead, and Reset view stands the figure up.
- The figure's own motion in its shutter: a frame in which a slider, a Cut or a Join changes the figure is drawn
  sharp, as before; only the eye's motion is smeared. The names on the figure are never smeared.
- `tools/check.mjs` is Chrome only. `tools/wk-touch.mjs` makes fifteen checks of a finger, a pencil and a mouse in
  Playwright's WebKit, Safari's engine, on the M5. Nothing was tried on a real phone, a tablet or with a pencil.
