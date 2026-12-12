# Asks for this page that arrived while it was being built

- **Sun 29 Nov 2026, via the spacesheep board** (his words): *"actually maybe voronoi chainmail is an overkill, also
  give an option (checkbox) to use a much simpler rendering (ie, commas) that is fast"*.
  To build in the Pattern pane (not built yet when this arrived; only the engine in `src/` existed):
  - a checkbox that switches the print between the Voronoi chainmail and a plain, fast one: one comma per copy of each
    cone point (or per tile), drawn rigid, no Voronoi cells and no tiers;
  - given "maybe overkill", make the simple print the default and the chainmail the option (my reading; he did not
    say which should be the default);
  - keep the choice in the address (`#...&print=commas|chain`), and let clicking a feature in the disc work in both.

  **Built** the same day (session `b28002b1`): `src/commas.js`, the `chainmail` tick in the Pattern pane's head, the
  plain print as the default, `&print=chain` and the commas' angles `&a=` in the address; a tap chooses in both.
  One comma per copy of a cone point would break the cone point's own symmetry, so each copy carries as many commas
  as its order (a pinwheel). The README has the rest.

## Sun 29 Nov 2026, in the session (after the page was live)

Where he said it: session `b28002b1`, https://spacesheep.dev/sessions/claude-code/b28002b1-724b-561c-88f5-e85518377d71

*"There are a bit of excessive rotations there when I select the cut. Can you find a way to rotate the corners less?"*

Read as: the cone points ("corners") of the 3D figure swing round more than they need to when Cut is pressed.

**Built** the same day (session `b28002b1`), all in `src/figure.js`: the ends of a piece are points of its ball, no
longer re-spread on a ring; a Cut pinches where they stand (two side by side: no cone point turns; two opposite: they
lean about 22 degrees and the rest about 16 away); nothing is spread out again after the split or after a Join; no
piece is turned to show the twist a cut is born with (the beads on the rims show it instead; the Twist slider still
turns the far piece, a full turn for 1). Measured on 188 random cuts: the cone point that travels most went from 146
degrees a cut to 22, and 102 cuts move nothing. One thing added that he did not ask for: when the piece that comes off
would land in front of the other and hide a cone point, it swings up to 40 degrees aside (`aside`). The README has the
rest under "Choices of mine he has not judged".

## Sun 29 Nov 2026, about 11:10, from the page's board (sessionpipe message 1J7T91T7VPYE)

*"move the button "Cut" to be right below the row with P3, Q3 etc, and when the cut becomes available maybe flash or
highlight it somehow. The reset view button should just be a little icon."*

**Built** the same hour (session `b28002b1`): `src/page.template.html`, `src/page.css`, `src/page.js` (`say`).
- Cut is in a row of its own right below the feature chips, under the first chip; the line that says how long the cut
  would be stays in the pane's head (he asked for the button only).
- When two features that can be cut are chosen, Cut pulses twice and stays ringed in the yellow of the chosen chips
  until it is pressed or the choice is let go (`prefers-reduced-motion`: the ring without the pulse).
- Reset view is a 32 px counter-clockwise arrow at the right of the head (title and aria-label keep the words).
  "Centre" in the Pattern pane is still a word: he named only Reset view.

## Sun 29 Nov 2026, about 11:30, from the page's board (sessionpipe message 6W0GT5MAZBN1)

*"If the cut point has been used up and is no longer a valid feature, it should be grayed out like the other used
features."*

Read as: in the row of feature chips, the chip of a cut that can take part in no further cut should look like the
chips of the cone points already carved off (those are at 55 % opacity).

**Built** the same hour (session `b28002b1`), `buildFeats` in `src/page.js`: a cut is used up when neither of the two
pieces it lies between has four ends or more; its chip then gets the same `data-inside` mark as a carved cone point
(same gray), and its tooltip says so. A tap on it already chose the cut round it (`promote`), as for carved cone
points. Unchanged, and the same for cone points and cuts: when every piece is a pair of pants nothing is grayed
(changed by his ask of 15:15 below: then every chip is gray).

## Sun 29 Nov 2026, about 12:45, in the session

*"Extend this visualizer to support handles (o), simulat functionality was initially implemented in this session
https://spacesheep.dev/sessions/claude-code/e8fa2e26-ad93-5b95-88ff-41a0c219345e . I want this pants decomposition to
also support handles and mirrors (mirror with corner points is a crown)"*

That session built the Orbifold editor (gyroscope `reports/2026-11/2026-11-26-orbifold-editor/`, live at
https://spacesheep.dev/@yaroslavvb/orbifold-editor). What he settled there and what is taken from it: a feature is a
cone point, a mirror, or one END of a handle (*"labeling features like o-, o+ for the handle points"*); a handle is cut
open along the curve round its tube, which has a length and a twist; a mirror with no corners is its own curve (a
length); a mirror with corners is a neck (length, twist) with a collar behind it, cut by arcs square to the mirror.

**Handles: built** the same day (session `b28002b1`). The README has what and how; `test/handles.test.js`.

**Mirrors: built** the same day (a mirror with no corners: `333*`, `o*`, `23**`); `test/mirrors.test.js`.

**Crowns: built** the same day (`33*23`, `333*4`, `o*22`: a crown hangs by a neck with a Length and a Twist and is one
feature). Not built: the arcs that part a crown's corners (held still), and crowns on surfaces with fewer than three
features (`*2345`, `3*33`). The README has the rest.

## Sun 29 Nov 2026, about 15:15, in the session

*"gray out the ones that aren't eligible for another cut"*

Read as: in the row of chips, every feature that can take part in no further cut is gray, not only those carved off
while something else can still be cut. Until now, once every piece was a pair of pants no chip was grayed (a choice of
mine he had not judged: see the ask of 11:30 above), and on a surface of three features none ever was.

**Built** the same hour (session `b28002b1`), `buildFeats` in `src/page.js`: a chip is live only while its feature is an
end of a piece with four ends or more. When nothing is left to cut every chip is gray, the cuts' too; on `33*23` or
`o*` from the start. A tap on a gray chip still works: it chooses the cut that carved the feature off while another
piece can be cut, and otherwise only points the feature out (the head then says "nothing is left to cut", no longer
"tap another"). The pictures are as they were: nothing is grayed on the surface or in the pattern.


## Sun 29 Nov 2026, about 16:00, in the session, with a picture of his screen

*"Can you make sure that the URL encoded whatever I'm doing on the screen. Also I found a suspected bug, I'm modifying
the twist on control 7 in screenshot above, and nothing is happening on the poincare disk"*

His screen: `oooo`, three cuts made (5: handle 1, 6: handle 2, 7: handles 1 and 2 from 3 and 4), cut 7 chosen, twists
moved on six cards.

**The twist of cut 7: not a miscount.** Reproduced from his numbers (scratch `t7.mjs`): the Twist of 7 moves 83 of the
163 commas the picture lists, and the nearest of them stands 3.76 from the centre, at 95 % of the disc's radius. A
Twist moves what lies across the cut from the pair of pants the picture stands on (the handle-1 pants there), and the
pair of pants between cuts 5, 6 and 7 carries no print. **Built:** when a slider moves nothing within 2.4 of the
centre the status line says where the change is, and the target on that cut's card flashes; the target (a control of
its own on every card) slides the pattern until the cut runs through the middle. Not done on purpose: the view does
not follow the slider (his rule, 27 Nov: no change when he goes from one slider to another).

**The address: built.** Added to it: `v` (the pattern's place), `eye` (az, el, zoom of the figure), `g` (the figure
at rest: every end's home and front, nine characters each), `s` (what is chosen), `cuts=1`. Written on every change
(slider input, the end of a pan, a turn, a tap, a tick). In Spacesheep's viewer it is posted to the page around it,
which shows it in the address bar and hands it back to the frame when the link is opened. Lists are parted by `/`
now (the viewer takes no comma); an address with commas is still read.

## Sun 29 Nov 2026, in the evening, in the session (while the address was being built)

*"For the Poincaré disk, reuse the poincare visualizer developed in
https://spacesheep.dev/@yaroslavvb/two-features-two-handles page"*

That visualizer is `createPattern` in `standalone/two-features-two-handles/src/pattern-ext.js` (a 2D canvas with a
WebGL2 canvas behind it, `pattern-gl.js`): the teal print of Classification of Surfaces, sharp to the rim. It takes
ONE convex tile with its edges glued in pairs (`sym/domains.js`) and folds every pixel into it; this page's engine has
pairs of pants cut into hexagons instead.

**Built** the same night (session `b28002b1`):
- The Pattern pane is that visualizer: `createPattern` on the canvas `#p2`, imported from the sibling folder. This
  page's own canvas lies over it (names, what is chosen, the cuts as lines, what Cut would do) and lets every touch
  through; a tap is read by this page (`hitAt`), a drag by the pane.
- `src/pane.js`: the tile the pane needs, the Dirichlet tile of a point of the standing hexagon (README, "How it
  works"). Found for every surface the page takes, in 1 to 10 ms (`oooo`: 40 to 70).
- The print: this page's commas, once per orbit, in the pane's one ink; larger than before.
- The two views kept as one: `st.view = V B`.
- Not converted: 2222 (flat) and the chainmail are drawn by this page as before. `oooo` (42 edges) is over the 32
  edges of the pane's WebGL path and is drawn on the pane's 2D path. The features' own colours are no longer in the
  print (the pane has one ink): they are in the names and on the surface.

## Sun 29 Nov 2026, about 21:25, in the session

*"for the twist controls, allow two fingered drag on trackpad to adjust them"*

**Built** the same hour (`wheelTwist` in `src/page.js`): two fingers dragged sideways anywhere on a Twist's row move
it, the knob following the fingers (the slider's width for its whole range); up and down scrolls the page as before;
the address is written when the fingers rest. Only the Twist rows, as asked.

## Mon 30 Nov 2026, in the session, with a link to the state

*"Also, this cut is freezing up. It's extremely slow."* on
`#k=oo&p=BAc.bca&c=2_0.4127_1_o0/2_0.4127_2_o1/6.41665_0.114_3&…` (`oo` with a cut 6.4 long across both handles).

**Found:** measured on the live page, every slider step there took 1.45 s (any of the three cards). The pane of Two
features, two handles walks from copy to copy of the tile by its gluings, with a time limit of 1.5 s; this page handed
it the tile in the picture's coordinates, where in that state it lay 2.4 off the origin, and the walk no longer knew
the copies it had met. **Fixed:** the tile is handed over in its own frame, its point at the origin
(`pane.js` returns `C`, `Ci`; `page.js` gives the pane `firstV` or `carry`). The same step now takes 6 ms. A check opens
that state and times it.

## Mon 30 Nov 2026, from the page's board (sessionpipe message 8W60B69VMDQ2), on `oo2` with the chainmail

*"chainmail view is kind of broken … I only have a single color of the chainmail, and I have the commas also. For the
chainmail, I don't need the commas."*

**Built:** a collar for every feature (`rims` in `src/pattern.js`; before, cone points only), and no commas while the
chainmail is ticked. An end of a handle has a rim that runs beside its waist on its own side. `test/rims.test.js`.

## Mon 30 Nov 2026, in the session, a second slow state

*"I just went to adjust the mirror, and things became extremely slow. … Either restrict the controls or optimize the
thing to be more efficient."* on `#k=oo*&p=aBd.dce.eAb&c=2_0.387_1_o0/2_-0.314_2_o1/3.3_0_3_m0/8.67409_0.25_4/6.77904_0.25_0…`

The same cause as the first (above): measured 1.5 to 8 s a step on the live page, 5 to 6 ms with the tile handed
over in its own frame. No control was restricted.

## Mon 30 Nov 2026, in the session

*"You should use different colors for the dashed line connecting the two points I selected and the cut that separates
them. Use the same color for the dashed line of the cut and the button which says "Cut"."* **Built:** the arc in ink,
the cut in the Cut button's colour, in the pattern and on the figure.

*"Also, make the twist of the handle more prominent in the three-dimensional visualization. Right now, it's hardly
visible."* **Built:** a band along each half of the tube in its end's colour; they meet at the waist at Twist 0.

## Mon 30 Nov 2026, in the session, with a picture of a blank pattern

*"I just went to the page and scrolled diagonally, a couple of swipes, and everything disappeared. … I just get a blank
Poincaré pattern."* The address he pasted had `v=0_0_NaN_NaN` (`oo*` with long cuts, chainmail ticked).

Reproduced on the live page with six long two-finger swipes. Two faults, both older than the pane:
- The page stood anew on the tile under the middle only at the end of a gesture; the walks that list what is drawn set
  out from the pair of pants it stands on and give up on tiles whose middles are far. A long swipe left it 8 away:
  nothing was found, and a few more moves overflowed the view. **Fixed:** it re-stands as it goes; the scene's walk
  sets out from the tile under the middle; a move after which no tile lies under the middle is not made.
- Beyond a mirror's line everything is a mirror image, as far as one goes, and the page stood on plain tiles only.
  **Fixed:** it stands on the image; `st.view` then turns the plane over, and `v` in the address ends in `_f`.
`test/beyond-mirror.test.js`; two checks swipe six times on his surface, in the chainmail and in the pane.

## Mon 30 Nov 2026, in the session, with a picture of `23**` in the chainmail

*"Chainmail widths are non-uniform. It switches between tube and thin line"*

**Fixed** (`src/disc.js`): one width per copy of a collar, taken at the copy's own point, was wrong for the rims that
run beside a line (one turn of a rim is 3 or more long). Every stretch of a collar is now stroked at the width the
disc's scale gives there.


## Mon 30 Nov 2026, in the session, with four pictures of `oo33` in the chainmail and its address

*"This decomposition: something seems broken. … moving the 2 controls doesn't seem to do anything. Meanwhile, small
changes in handle 3: the orange things just pop out of nowhere. Improve the rendering so that we don't have this
visual artifact. More generally, when moving handles, I need to make sure there are no abrupt changes. Maybe this
requires restricting the range of twist or something."*

And, while that was being worked on, a second state of `oo33` (three cuts 7.1 to 7.4 long): *"Here's another example
which looks weird … the disk golden ribbons in the center appear and disappear randomly"*; and *"also make the
chainmail setting the default visualizer"*.

Measured first (the first state, Twist of cut 3 from 0.24 to 0.29): the collar of `o2-` stood 4.51 off its waist at
every step, the others 1.7 to 2.5. Its nearest copy stood 3.6 from the middle of the picture; the neighbours of every
collar were taken from one list made round the middle, and on that copy's far side there were none.

**Built:**
- A collar is measured from its own feature outward (`rims`, `around` in `src/pattern.js`): no collar on either state
  stands more than 2.1 off its feature, and the picture changes by an even small amount at every slider step (checked
  in the browser on both addresses, a thousandth of a turn at a time).
- Three smaller jumps found on the way and removed: the factor a collar took from its nearest neighbour; the points
  of a band dealt out anew every sixteenth of a unit of its waist's Length; and tiles left out of the list of what is
  drawn because their centre lay outside it (a fifth of those in sight on the second state).
- No Twist range is restricted: nothing jumps in it. A Length slider now takes every value it shows (a cut made 7.38
  long snapped to 7.00 at the first touch).
- "Moving the 2 controls": card 2 is the waist of a handle that stood at the rim of the picture. A slider that moves
  nothing in sight now slides the picture to its cut while it moves.
- The chainmail is the print a page opens with; the address says `print=commas` for the other.

- Found by sweeping every slider of his second state from end to end: with the Length of its card 5 near 1 (three
  cuts 7 long round a short one) the walk of a feature's neighbours did not end, which in the page would have been a
  freeze. Tiles are now carried by a frame at their own centre (`geometry`: `Mc`, `hc`); README, How it works.

`test/chain-steady.test.js` (11 tests), checks on both of his addresses in `tools/check.mjs` (among them every slider
of the second dragged from end to end), and `node tools/steady.mjs '<address>'` for any state: no collar jumps
anywhere along any slider of either state, nor on nine other surfaces tried.

## Tue 1 Dec 2026, from the page's board, with a picture of `33*23`

*"currently it cuts off the top bit because of "Cut" button, the Cut button should be on canvas, so there's extra
vertical space for the diagram"* (in the picture the figure is turned crown up and drawn larger than it opens; the
crown is cut off at the canvas's top edge, right under the Cut row).

**Built:** Cut stands on the surface's canvas, at its top left, where it stood before: right under the first chip.
The canvas begins under the chips and is 51 px taller (the row Cut had to itself since 29 Nov); the figure passes
behind the button. On a wide window the figure was not cut off at the size it opens with: the room is for turning it
and drawing it larger. On a narrow one it was: what keeps the figure in view counted balls and spikes, not a crown's
cup. **Fixed** (`pose()` in `figure.js`): all the figure is made of is framed, about the middle of all of it.

## Tue 1 Dec 2026, from the page's board

*"the twist on the handle should be a slight diagonal line, similar to how the twist of o is done
(https://spacesheep.dev/@yaroslavvb/the-twist-of-o), it should only appear when I'm adjusting the twist"*

**Built:** the broad bands along a handle's tube (30 Nov) are gone. While that handle's Twist is being moved, one thin
line runs along the tube from end to end, going round it by the twist: straight at Twist 0, a little aslant
otherwise. It goes 0.9 s after the slider is let go.

## Tue 1 Dec 2026, from the page's board

*"the centre button should also centre the orientation"*

**Built** (`recentre` in `src/model.js`): Centre shows the pattern as a page opened on the shape's bare address
does, turned as it is there. It used to centre on the pair of pants the page happened to stand on, turned as that
pair lay.

## Tue 1 Dec 2026, in the session

*"There is some rotation drift in the visualizer where, if I draw circles and drag it in circles, the image is rotated.
Is it possible to change it so that it doesn't get rotated?"*

Yes. The turn is the holonomy of the hyperbolic plane: every step of a drag was a slide along its own line, and slides
round a loop add up to a turn by the area of the loop. Measured: a circle of 50 px in radius near the middle of a disc
470 px in radius, 8.5 degrees; of 100 px, 34.

**Built:** a drag is one slide from where the finger went down to where it is, however the finger got there (each step
is the slide plus a turn about the finger by the area of the triangle anchor, last place, new place). A two-finger
swipe is the same; over the commas' pane this page takes the swipe itself. A finger back where it set out leaves the
pattern where it was (to 1e-7 in the checks, no pixel changed), in either print. Loops made of several separate
gestures still turn it, by the area of the polygon of the gestures' ends: README, choices.

## Tue 1 Dec 2026, in the session

*"create a simplified page and an animation video suitable for twitter illustrating how to use this"*

**Built:** "Pairs of pants" (`docs/fenchel-nielsen-simple.html`): the surface, the pattern and the cards of this page
under three steps, the next one lit; four shapes to choose from; a link to this page in the same state. And a video of
it being used, 30 s, 1080 px square (README, "The simplified page and the video"): drawn frame by frame from the page
itself, so it can be drawn again when the page changes. The video was given to him as a file; nothing was posted.
Also corrected: a two-finger swipe over the pattern had lost the shared pane's easing and half its speed that morning.

## Tue 1 Dec 2026, in the session (after a call that morning with Chaim Goodman-Strauss and Vladimir)

*"move this session to yv3 account, and ask it to implement the "infinity" symbol (maybe with an easier way to enter
it), with transcript of the discussion attached"*, and then: *"make sure this is done using Fable Max thinking mode"*.

In the call he showed this page, and Chaim suggested allowing ∞ as a symbol. They typed it (Option-5) and the page
did not know it.

**Built:** an order may be ∞: a cusp, a cone point whose angle is 0 and whose tip is infinitely far (README, "∞: a
cusp"). `23∞`, `∞∞∞∞`, `o∞`, `3∞4∞2`, `∞3*` all open, are cut, and have their Lengths and Twists. To enter it: the
letter `i` turns into ∞ in the field, and a small ∞ at the field's end types one. Two chips, `23∞` and `∞∞∞∞`.
Not built: ∞ after a `*`.

## Tue 1 Dec 2026, in the session (his second note on the drift)

*"there's drift when I do drag in circles on poincare plane, make sure there's no drift"*, with the address of the
state it happened on (`k=3333&p=01a.a23&c=2.63392_0_0`, slid and turned), and then: *"meaning the angle gets rotated
over time"*.

The first cure (above) held one stroke to one slide. On his state that still left the picture turned: after a stroke
across most of the disc (a circle of 0.65 of its radius: −177°, 36°, −112° after each round), after a round made of
several strokes (26° a round), and after a round of two fingers too wide for one swipe (171°).

**Built:** the picture is always the home picture (the one the page opened with, or Centre gave) slid through the
middle of the disc, with no turn in it, so how it is turned depends on where it stands and on nothing else. Every
drag, swipe, coast, arrow key and slide to a cut goes by that rule, in either print. Measured on his state: 0.00°
after every one of those rounds. The price (README, Choices): far from home a drag across the way to home turns what
is under the finger and turns it back on the way back; a slide to a cut made far from home swings the picture a
little. Also mended on the way: in the commas the pane drew noise once the page had slid the pattern 15 or more away;
a second finger landing and the first lifting made the picture jump.

## Wed 2 Dec 2026, 22:25 to 23:36, his notes with the page open on the iPad and the Pixel 10

Seven notes on this page, as he said them (a name that was heard wrong is set right in brackets). The first came
with the page on `o∗` in the weave.

1. **22:25.** *"the weave pattern in my [Fenchel–Nielsen] decomposition. Right now it's using single color. It should
   use multiple colors just like the other choices, like rings and … chain mail."*
2. **23:01.** *"right now there's two separate windows. I think maybe the Poincaré disk should be the main window, and
   I should have a tab to see the surface, maybe on the right somewhere. Also, drop the text which says "Pattern
   Poincaré disk." That's already known. And then for the patterns, I like the Voronoi, chain, I like the weave, and I
   like the rings. Actually, maybe rings are redundant. yeah, maybe ripples also. But yeah, I need the night mode. And
   also on my phone … On my Pixel 10, it was too hard to scroll, so the area on the right, the strip for scrolling,
   should be wider, maybe another 50% wider."*
3. **23:03.** *"right now there is inertia when I use my finger on the iPad, but when I use the pencil, there is no
   inertia. That should be fixed. … the pencil should also give some inertia"*
4. **23:04.** *"two features, two handles have nice inertia, but that's not there for the other one"*
5. **23:09.** *"the [Fenchel–Nielsen] is rejecting my [frieze] groups, and it should probably add them"*
6. **23:12.** *"Right now, when I scroll, my corner point indicators are rapidly moving, which is distracting. Instead,
   they should … fade in … when I stop moving. So the original ones should just scroll off, and the new ones fade in
   after the movement stops."*
7. **23:36.** *"the [333∗] group. Scrolling is a little jerky on … my iPad"*

(An eighth that evening, at 23:11, is about Two features, two handles, whose "Try" links did nothing on the iPad,
and one of 18:15 asks that page for a count of dropped frames. Both are in that page's README.)

Read as: 3 and 4 are one ask. A finger already ran on here (his note on the iPad that morning); a pencil did not, and
in Two features, two handles it does. "Corner point indicators" in 6 are the names in the pattern (P3, Q3, o⁺).

**Built** Thu 3 Dec 2026 (README, "The evening notes of Wed 2 Dec 2026"):

- **1, the weave.** Bands through a handle run along a ramp of colours as they grow longer (amber to purple through
  the first handle), a mirror's band has the mirror's own colour, and a surface of three features shows its two
  shortest closed geodesics in two colours. `o∗` went from two colours (amber and gray) to four. Still of one colour: `22∗∞`,
  `33∗23`, `23f`, `222f`; `22f` has no band at all (it had none before).
- **2, the main window.** One window with two tabs, Pattern and Surface: the pattern is the main picture as the page
  opens. On a wide screen the other picture stands small to its right, over the cuts' cards; on a narrow one only the
  main picture is shown. The titles over the two panes are gone. The tab is in the address (`&tab=surface`).
- **2, the prints.** The list holds Voronoi chainmail, Commas, Weave, Pebbles. Rings and Ripples have left it; an
  address that names one still shows it.
- **2, night mode.** A button at the head, kept from one visit to the next.
- **2, the strip to scroll by.** 60 px, from 40.
- **3 and 4, the pencil.** Let go while it moves, the pattern runs on and so does the figure. A mouse is as it was.
- **6, the names.** A name stays on its copy and rides with it while the pattern moves; when the pattern has rested a
  moment the names are chosen anew and the new ones fade in.

**Not built:**

- **5, the friezes.** This page does not draw them. Each of the seven is now called a frieze, and linked to Two
  features, two handles, which draws it, opened on that very frieze. To draw them here the page needs a second flat
  model beside `2222` (a strip with an end at infinity), a figure for a surface that runs off for ever, and something
  to show where there is nothing to cut.
- **7, the jerk on `333∗`.** Not found here. In headless Chrome on the Intel, at an iPad's size, a frame of a
  finger's stroke on `333∗` in the chainmail costs the page's script 2 to 3 ms, as on `3333`; in five strokes with a
  run after each no frame took more than 5.5 ms and none came late, on the build he had open, on main's and on this
  one. What an iPad's own screen does with those frames is not measured here. The names that jumped from copy to
  copy while the pattern moved (note 6) are cured, and may be what he saw. Found on the way: since another session's
  change to how both pages pace their frames (commit `19c6a428`, made 14 minutes after this note, so the note was
  said on the build before it) the Weave and Pebbles show a new frame only every 33 to 50 ms under the same strokes
  in that browser, where they showed one every 16.7 ms before, and do again with that change's blur switched off
  (`?blur=0` in the address). The README has the numbers; that change was left as it is.

## Thu 3 Dec 2026, in the session, of the strip to scroll by

*"For scrolling on android, maybe there should be a faint, some kind of thing hinting to people that they can scroll.
maybe slight vertical "scroll" text or something"*

And while it was being built: *"this should also be in "two features two handles" as well"*.

Read as: the strip at the right of the picture, made wider at his word the evening before (note 2 above), gives no
sign of what it is for, and a reader who does not know it drags the picture when they mean to scroll. "On android"
is where he met it, on his phone; the strip is on every phone and narrow touch screen, so the sign is too.

**Built** the same day (README, "The strip says what it is for"): a faint word, `scroll`, set sideways in the strip
beside the picture, an arrowhead over it and one under it. It is there where the strip is and a finger is the
pointer, beside the pattern and beside the surface under its tab; it takes no touch, so a finger on it scrolls the
page. On the simplified page each of the two pictures has it. Two features, two handles had no strip: it has one
now, 60 px, and the same word (that page's README).

**Not tried:** a real phone.

## Thu 3 Dec 2026, in the session, from the Pixel 10 XL

*"I want you to do a major simplification of the user interface in https://spacesheep.dev/@yaroslavvb/fenchel-nielsen .
Looking on my mobile (pixel 10 xl), I'm observing the following: Focus should be on the orbifold visualization first,
Voronoi chainmail, explanations, surface visualization, fencehl nielsen cuts should be hidden away a bit. So 1) hide
the top paragraph (maybe link or expandible explanation). Keep orbifold selectors. The "Pattern", and "Surface"
selectors should be at the bottom. "Voronoi chainmail", hide that selector behind some appropirate icon, also at the
bottom. The "center" button should maybe just be a reload icon. The selection of features can be activated under
third tab. So we could have so we could have pattern, surface, and decompose tabs (selection below orbifold), and
clicking "Decompose" allows me to select the features and then activates the extra controls. Add an extra way for
user to be able to get extra information about that orbifold, some short human readable description. After this is
done, apply these suggestions to the desktop version."*

Read as: on his phone the picture came after a paragraph, a row of features, a line of words and a list, and the
page was about cutting before it had shown anything. He wants the picture first, with the surfaces to choose from
over it; everything else behind something small under the picture; the cutting behind one switch, Decompose, that
brings the features to tap (under the picture, "selection below orbifold") and the rest of what cuts; a few plain
words about the surface on demand; and then the same on a wide screen. "Third tab" I read as a third thing in the
row of tabs, not as a third picture: the cutting needs a picture to tap on.

**Built** the same day (README, "The picture first"):

- the paragraph behind a **?** beside the title;
- the surfaces to choose from where they were;
- one bar under the picture: the tabs Pattern and Surface, **Decompose**, the **ⓘ**, and the list of prints behind
  an icon;
- Centre as the round arrow, on the picture;
- Decompose: until it is pressed nothing of the cutting is on the page and a tap chooses nothing; pressed, the
  features and the page's line come up under the bar, Cut on the picture, the cards after the window. The picture
  does not move for it. An address with a cut made opens with it pressed, as before;
- the ⓘ: what the surface is, how large, how it comes apart, a note for some, and whose names are in the pictures;
- on a wide screen: the same bar; one picture in the middle until Decompose is pressed, then the other picture and
  the cards beside it.

**Not tried:** a real phone; Safari's engine.

## Thu 3 Dec 2026, in the session, later that day

Eight notes, each sent while the one before was being built. In the order they came:

1. *"under "Surface", add an option launch interactive visualization to see how this surface is constructed using
   patches. IE, this visualization -- https://spacesheep.dev/@yaroslavvb/classification-of-surfaces#prove&k=strange,
   have a simple forward/backward navigation that lets me go forward or backward in the zipping/unzipping process.
   As a high level comment, I should avoid needing to scroll on phone, the layout should be compact. Maybe add
   version "?toy" or something that simplifies the interface for no-scroll operation and a way to get to it from the
   main screen"*
2. *"The labels of features like T3, P3, they should appear only when I'm in the decompose tab. Also, use
   crystallographic symbols like in https://spacesheep.dev/@yaroslavvb/classification-of-surfaces to mark the
   location of those features"*
3. *"also don't worry about 120 hz, I will test everything for 60 Hz now."*
4. *"Also note that we're on a chain mail for 23 \infty, essentially, the blue one is very thick and overlaps
   everything else. Everything else is essentially not visible, redo the logic for ribbon widths to make colors more
   equally represented"*
5. *"Actually, instead of decompose, add a little "cut" icon in bottom left corner which turns on the cutting
   functionality. Also, add the little cut button to the end of Fenchel-Nielsen title"*
6. (after the marks went out) *"crystallographic generator symbols right now are too prominent, maybe make them a
   little smaller or faded."*
7. *"the "Zip it up" functionality shoudl start with pieces laid out like in
   https://spacesheep.dev/@yaroslavvb/classification-of-surfaces#prove&k=strange (maybe grouped by types, bands
   together, rings together, the middle separate)"*
8. (while the toy was being finished) *"By the way, maybe the two icons, the question mark and the changing of—
   changing of night mode versus dark mode, I think it should be on the right. Where is the cut icon? Uh, stay on
   the left. So I want to make sure the cut is— is especially kind of like separate, not mixed in with the other
   icons."*

Read as:

- (1) three things. The surface's own patch zipped up a pair at a time, forward and back, opened from the Surface
  tab; a phone's page that needs no scrolling; and a simpler version of the page, reached from the main one.
- (2) names belong to the cutting; without it the pictures carry none. And the cone points are to be marked as the
  pattern of Classification of Surfaces marks them: a lens for order 2, a triangle, a square, and so on.
- (3) the 120 Hz comparison on the mini is no longer run before a change goes out.
- (4) on a small surface the collars lie closer together than a ribbon is wide, so the one on top hides the rest;
  a ribbon's width has to follow the room it has.
- (5) the switch that turns the cutting on is a pair of scissors, at the bar's left end and after the title; the
  word Decompose goes.
- (6) the marks are to step back: smaller, fainter, or both.
- (7) the zip view is to open on the surface's pieces laid apart, as the proof on Classification of Surfaces lays
  them: the bands in one group, the rings in another, the middle by itself; and zip from there.
- (8) the title's row: the **?** and night mode go to its right end, the scissors stay right after the title,
  and they are not to stand among the other buttons. (On a desk the three stood side by side; on his phone 65 px
  apart, the row ending 60 px short of the screen's edge.)

**Built** (README, "The later notes of Thu 3 Dec 2026"):

- Zip it up, under Surface: the patch, Zip and Unzip, the address, the link to Classification of Surfaces;
- the scissors, in both places;
- names in the pictures only while the scissors are on;
- the crystallographers' marks, at every cone point and mirror's corner of the pattern and at the figure's tips,
  then smaller and at half strength (6);
- the ribbons' widths: no wider than the gap a rim has to its neighbours' (4);
- the zip view opening on the pieces (7): the middle, and round it a wedge for each cone point, a five-sided piece
  for each handle and a band for each mirror, like pieces side by side; Zip brings a kind at a time to the middle,
  and then the whole is the one patch (README, "Zip it up opens on the pieces"). My reading of "laid out like"
  that page: its pieces apart and named before the first zip, not its row; he may want the row.

- the toy (the second half of note 1): the word **toy** in the title's row lays the page out on one screen with
  nothing to scroll, the address says `toy=1`, and the device remembers the choice (README, "The toy: the page
  on one screen"). My reading of "Maybe add version "?toy" … and a way to get to it from the main screen": a
  version beside the main page, which he switches to; he may want a phone to open on it.
- the title's row (8): the scissors alone after the title, the word, the **?** and night mode at the row's far
  end, which on a phone is the screen's edge (README, "The title's row").

**Not tried:** a real phone; Safari's engine.

## Thu 3 Dec 2026, in the session, that evening (after the eight were live)

9. *"You can get rid of the scroll thing on the right since everything fits on a single window. I don't need to
   scroll in. No phone anymore."*

Read as: the strip to scroll by at the page's right on a phone, with the sideways word `scroll` that he asked for
that morning, is to go, because the page now fits his phone's window. The last two sentences read as one, "I don't
need to scroll on the phone any more" (dictated).

**Built** the same evening (README, "No strip to scroll by"): on a phone this page has no strip and no word, and
the picture has the page's whole width (426 px on his phone, where it had 376). The page as it opens is 856 px
with the viewer's band, where it was 864.

My choices in it, which he may want otherwise:

- the simplified page keeps its strip and its word (two pictures one under the other, which never fit a screen);
- Two features, two handles keeps its strip and its word: his note names neither page, and that one has a picture
  as tall as the screen;
- a phone still opens on the full page, which is longer than the screen once the scissors are on (1017 px on his
  phone) and is then scrolled from anywhere but the picture; the toy is the page that always fits.

**Not tried:** a real phone; Safari's engine.

## Thu 3 Dec 2026, in the session, of the surface that would not turn freely

(Session `fb431f16`, on the Intel: https://spacesheep.dev/sessions/claude-code/fb431f16-128b-5066-8f52-87a061ba8453 .)

*"fix the surface visualizer in fenchel-nielsen page. RIght now I can't rotate the shape freely, when I scroll
vertically it rotates until hitting some kind of wall at which point rotation stops"*

And while it was being built: *"also the blurring lessons from the poincare disk animations should be applied to
surface visualizer as well"*.

Read as: the figure on the Surface tab was on a turntable, whose elevation stopped at 1.45 radians either way, and
two fingers sliding up or down ("scroll vertically") ran into that stop. "Freely" I read as: any view can be reached
and no stroke ends at a wall. That gives up the one thing a turntable keeps, that up stays up; and it must not bring
back what he reported on this figure on 15 Nov 2026 (*"If I do it in a circle, there is a drift"*), which is what the
usual free turning does. The second note I read as: the figure should move as the pattern does since the 60 Hz work
on the disc, each frame the picture of a shutter held open, on the 60 Hz grid, sharp at rest, and at no cost in
frames; not as: blur the figure the same way the disc is blurred, which is wrong for a thing with depth.

**Built** the same day (README, "The figure turns freely; its shutter"):

- the view is a turn of the whole figure with no wall: a drag, two fingers sliding, a finger on the glass, a run
  after any of them and the arrow keys turn it about the line across the stroke for as far as the hand goes, over
  the top and round;
- a stroke that comes back to where it began brings the figure back: a circle of up to 100 px under a mouse leaves
  it as it stood (a rolled ball comes back turned by 7° to 101°), and a straight stroke is a plain turn;
- a twist of two fingers turns the picture about the line of sight;
- the address: `eye` as before for a level view, and a fourth number when the picture is not level; every older
  address opens as it did;
- the shutter: a frame in which only the eye has moved is drawn as a shutter open for two frames saw it, the figure
  at up to six moments added up and joined along each point's own way; a slow turn as fine as the canvas, a fast
  one drawn small; sharp at rest and whenever the figure itself changes; the names never smeared;
- frames before moments: where frames come late the page draws fewer moments, and tries more again later.

The price, and what he has not judged, are in that section: up is not kept; a loop wider than 125 px under a mouse
drifts; a mouse's drag is on the 60 Hz grid now.

**Not tried:** a real trackpad, a real iPad or phone, his own eyes on a 120 Hz screen.

## Thu 3 Dec 2026, in the session, of the famous groups

(Session `b28002b1`, on the Intel: https://spacesheep.dev/sessions/claude-code/b28002b1-724b-561c-88f5-e85518377d71 .)

*"Create user interface for the fenchel Nielsen page. Um, in the box where I enter the Orbifold notation, the last
icon should be instead of infinity symbol. I can get rid of it; it should be something that gives me a pops-up widget
where I can browse to select the famous groups,  This should be something that should be easy to use on the phone. So
maybe it can— the user can select a category and then drill down into finer categories. Here's the list of famous
groups I want to include. If it's not implemented, leave it there and tree still have the entry for the
not-implemented ones. https://spacesheep.dev/@yaroslavvb/famous-orbifolds"*

Read as: the small ∞ key at the end of the signature field goes, and an icon in its place opens a picker of the
famous orbifolds of his showcase (103 of them, 8 categories, 18 finer ones); on a phone it must be easy, so a
category is chosen first, then a finer one, then the group; a group this page cannot draw is listed all the same,
and marked as not drawn. (When that list was made, earlier the same day in another session, he said of it: *"I'll
later integrate this into my toy visualizer of groups, but for now I just need a comprehensive set of examples."*)

**Built** the same evening (README, "The famous ones"):

- a book at the field's end in place of the ∞ key (the letter `i` still types ∞);
- a sheet that shows one list at a time: the categories, the finer categories of one, the groups of one of those;
  a tap a step in, an arrow a step out; from the foot of the screen on a phone, rows 60 px tall;
- 39 of the 103 open here, at a tap; the other 64 keep their places, marked "not yet", and a tap says why and
  links where the group can be seen;
- the group on the page is marked, and the sheet opens again where it was left;
- the list is made from the showcase's own data file at build time, and whether a group opens is asked of the
  page's reader: a surface the page learns to draw goes live in the list by itself.

His to judge (README has the list): the book as the icon; three lists rather than an unfolding tree; that a group
not drawn can be tapped for its reason; the words "not yet"; the sheet out of the address; the book at the end of
the toy's sliding row.

**Not tried:** a real phone; Safari's engine.

## Thu 3 Dec 2026, about 23:05, in the session, of lines broken while the picture scrolls

(Session `b22b271c`, on the Intel: https://spacesheep.dev/sessions/claude-code/b22b271c-270e-565e-b3cf-941704594d93 .)

> One of the latest optimizations, when scrolling, my lines are kind of broken, ie,
> `https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-cut.html#k=oo**&p=ecd.ABf.feg.gab&c=2_0.005_1_o0/2_-0.008_2_o1/2.4_0_3_m0/2.52_0_4_m1/3.6_0.428_6/8.59193_-0.189_5/8.59193_0.19713_0&a=-0.571_0.1591_0.1591_-0.571_0_0&v=3_-3.0267821167_1.2312738523_1.3835432262_f&eye=0.129_0.128_1_-1.8&g=abfe-x-q3lauer5b978fx8rbvoi9otxqhcdym0tjr00.fAB-0-zzzi00r008asfehvqm8as3wen26.ecd-0-zzzi00r007cz1gsr8q78rjgqqke_asl3bsl3c000d000eunpf73h`
> Find a way to keep lines looking smooth and round without sacrificing speed performance.

(His words as sent; the address is set as code here only so that its `**` is not read as bold.)

Read as: "one of the latest optimizations" is the level of detail for a moving picture, on main since 21:12 that
evening (`564be657`): while the pattern moves it is drawn coarser, and what he sees of that is lines that break.
The address is `oo∗∗` in the chainmail, whose lines are the ribbons' dark outlines and the two mirrors. "Smooth and
round" I read as three things: an outline stays whole, an arc stays the arc it is, and a moving edge is one smear
and not a row of copies. "Without sacrificing speed performance" I read as: a moving frame may cost no more than it
did, and that is to be measured.

Three of that evening's savings broke them (README, "Lines stay round while the picture moves"):

1. a fast frame was drawn too small: 0.55 pixels to the CSS pixel on the iPad and on a plain screen, where a
   ribbon's outline, 1 to 2 CSS px wide, falls between the pixels and comes out as dashes or not at all;
2. a mirror was laid as 6 straight pieces while the picture moved (40 at rest), a crown's stretch in pieces 16 px
   long (8 at rest): an arc with corners in it;
3. a fast frame's blur, one pass of eight moments at the same eight places for every pixel, showed every edge
   eight times.

**Built** that night:

- a moving picture is never drawn under one pixel to the CSS pixel: on the iPad a blurred frame is one pixel to the
  CSS pixel at every speed (it was 0.75 and 0.55 at the two faster ones), and a plain screen is never drawn smaller;
- a mirror, a crown's stretch and the dashed line of a cut are laid as the arcs they are, in one piece, the same at
  every speed: of the lines' layer 0 pixels differ between rest and the fastest level (1,449 to 12,468 did);
- the one-pass blur takes each pixel's eight moments at places of its own, shifted from frame to frame: the copies
  are gone, and averaged over three pixels square it is three times as near the slow frame's blur as it was;
- the cost, measured on the mini's card with his address at the iPad's size, a frame drawn and waited for: a fast
  frame 1.90 ms where it was 1.88, a moving one 2.00 where it was 1.91, inside what the measurement can tell apart
  (two frames that did not change differ by 0.1 and 0.3 ms between the builds); a slow frame is 2.4 to 2.5 ms.
  A scripted scroll of his address at 900 px a second held sixty frames a second on both builds: 182 frames in
  three seconds, none later than 16.8 ms, five rounds each.

His to judge:

- the smear of a fast frame has a fine grain where it had copies, single pixels that move every frame;
- a blurred frame on a screen of two pixels to the CSS pixel is drawn at one, as it was before the tiers, so an
  outline is softer in a moving frame than at rest; a moving frame without blur keeps its tiers there (1.5, 1.1);
- the prints of the 2D canvas (the pebbles, the weave, the commas outside the disc) keep their own tiers while they
  move, 0.78 and 0.6 pixels to the CSS pixel: their lines are whole and round there too, and softer. A floor of one
  would switch those tiers off, and what they save in Safari I could not measure;
- small dots of cone points are still left out while the picture moves.

**Not tried:** a real iPad or phone (the cost is the mini's card, an M4's, under Chrome: Safari on an iPad, or a
phone's card, may show the larger picture where this one did not); his eyes on the grain.

## Thu 3 Dec 2026, in the session, of the Kagome weave

(Session `86eadd1b`, begun on the Intel and moved to the spacesheep account that evening:
https://spacesheep.dev/sessions/claude-code/86eadd1b-e54c-5d96-8839-ec7de374ff36 .)

*"Implement the weave suggestions for the fenchel Nielsen visualizer, Um, I basically lay there and do patterns where
I don't have colors of the strands of the same color intersecting at one place. And I like this Kagome-style
layering where things go over and under."*

The suggestions are the five that end the study he had asked for the day before, [Orbifold weaves in depth,
"What we would add to the Fenchel–Nielsen page"](https://yaroslavvb.github.io/animated-groups-fable/orbifold-weaves-in-depth/#recommendations)
(private Spacesheep copy: https://spacesheep.dev/@yaroslavvb/orbifold-weaves-in-depth). The trouble they answer is the
study's: the Weave lays its bands in a pile by colour, so nothing passes over and under by turns, and two bands of one
colour that cross run into one fill.

Read as: a print in which no two bands of one colour ever cross, woven over and under by the colour cycle the study
found on four-point spheres (blue over vermilion over purple over blue), as a kagome basket is; built from the study's
proposals that make such a print, and leaving the Weave as it is.

**Built** that night and the next day (README, "The Kagome weave"):

- **Kagome**, a print of its own after the Weave in the list (`print=kagome`);
- of each colour the shortest band, and no other of that colour that crosses it (proposal 2);
- over and under by colour alone, a ring of the nine colours (proposal 1), painted as a pile with a gap cut round each
  band where it lies over another, and the band painted again round each crossing where the ring turns back, with no
  clipping (on the Intel Mac a clip cost more GPU time than the rest of a frame: 3333 had drawn 36 frames a second
  under a Twist, now 58, the Weave's 59);
- where two of a colour tie, as on every four-point sphere as it opens, the one that a twist along the other colours'
  bands shortens (Wolpert's formula), so that a Cut does not change the picture; the one narrows to nothing before the
  other widens, so nothing jumps and the two are never drawn at once;
- the flat `2222`'s bands half way between the rows of cone points (proposal 4);
- nothing on a surface of three features, which has no simple closed geodesic.

His to judge (README has the list): a print of its own rather than a change to the Weave; bands wider than the Weave's,
which narrow from 1.54 times the shortest of their colour;
the moment in a tie's change when neither twin is drawn; nothing on three features; the name.

**Not built:** two classes or tiers (proposal 3: a second band of a colour that crosses the first is what he asked not
to see), the rule by direction (proposal 5), bands narrowed where three colours crowd, cloth and binder on the `22uu`.
Where three colours that stand in a ring pass close to one point, one crossing is drawn the wrong way: on four cone
points only with ones of order 2 (`2345`, `2333`, `2233`, `2244`), and on `44444` 3 of the 81 crossings in sight. On spheres of five or six cone points as they open, a Cut can
still trade a band for its mirror image.

**Not tried:** a real phone or tablet; Safari's engine; his own eyes at 60 Hz.

## Thu 3 Dec 2026, 17:24 to 22:23, his notes with the page open on the iPad

(Gone over in session `b22b271c`, on the Intel: https://spacesheep.dev/sessions/claude-code/b22b271c-270e-565e-b3cf-941704594d93 .
His ask there, at 22:34: to go over his notes of the evening on this page *"and implement things that are related to
User Interface"*.)

Fifteen notes on what the page shows and how it is handled, as he said them (a name that was heard wrong is set right
in brackets):

1. **17:24.** *"Maybe if I choose the comma visualization, I should also have, outlines of the [Voronoi] regions as
   well"*
2. **17:34.** *"I think maybe the infinity symbol can be omitted in the text box instead. One of the examples
   highlighted in gray should be something using letter I. So people try it and they see that I, when you type I, it
   turns, it becomes infinity. But instead of the infinity symbol, there should be some other symbol linking me to a
   catalog. …"*
3. **18:04.** *"if I'm in the surface visualizer view, maybe I don't need the pattern. The pattern button maybe should
   disappear. It should only appear when I'm in the, in the pattern visualizer. The pattern selector should appear
   then."*
4. **18:12.** *"I should be able to use S instead of a star. So if I type S, it automatically, convert it into
   asterisk, just like I converts to infinity"*
5. **18:22.** *"… [animate] generator on tap. So when I tap generator, it, does a visually compelling animation of, the
   motion. So, yeah, I think this should be implemented. So it's obvious for the, turning, it should be a smooth
   turn, but, it would be nice to have for the other, for other kinds of, things I can tap, other generators."*
6. **18:45.** *"I think when I'm cutting things, you can remove the zip it up, button. it should only be available in
   the original surface browser"*
7. **19:23.** *"If I look at the 2-3 infinity map and click reload, it, it's not really centered, so I need a nicer
   canonical orientation. … Maybe there's like four infinity points, so maybe make them in the center."*
8. **20:06.** *"I think for each of the, [orbifolds] I should have, an interesting direction. And if I click it, it will
   animate in that direction. So ideally, it's something where it could just keep animating in that direction
   forever."*
9. **20:20.** *"clicking, tapping the generators to rotate would be quite nice"*; and again a minute later, *"The
   tapping would be nice to do rotation."*
10. **20:22.** *"I probably don't need the question mark next to the toy. People can figure out by clicking. And also,
    in the descriptions, I don't need the area. Maybe instead of the area, mention some interesting facts about it,
    where it came up"*
11. **20:27.** *"I just tried using two fingers to rotate on my iPad and it didn't work. So I kind of want the rotation
    to work on the pattern. Actually, rotation should work in all, in all of them"*
12. **21:28.** *"instead of a drop-down selecting [Klein], one of three things, so maybe I should have some icons which,
    I click, it alternates between the different types of visualizers. So there's three of them. So instead of a
    drop-down, it should be icons, and as I click through them, it, cycles through the different visualization
    types."*
13. **21:40.** *"The cut icon can move, to the end in the bottom controls, and the [Fenchel] Nielsen at the top, it can
    be removed. So have just one instance of the icon. I think we're gradually refactoring this to a general or
    default atlas, so cutting is a secondary functionality."*
14. **21:46.** *"When I do zip it up, there is some text description, but the text is unnecessary. You can just drop
    it"*
15. **22:23.** *"Make sure I'm getting 59 frames per second often. I want this measurement to reflect the amount of
    skips. So for instance, if there's no skips at 60 frames per second, it should show at 60 frames per second"*

(Thirteen more notes of that evening are about speed and about how a moving picture is drawn: a pause under a Twist,
17:03; `22∗∞` sluggish on the phone, 17:13, and slow in the Klein chart, 22:22; cusps that take no motion blur, 17:23;
after-images under a Twist on the Surface, 17:49, and of a mirror on `333∗`, 18:38; a funnel's Length on the Surface,
17:50; the meter's 1 % in place of its 5 %, 17:51; the worst frames under a Twist, 18:46, and on `23∞` in the Klein
chart, 19:44; the names on the Surface while it turns, 20:17; `2222` dropping frames in a scroll, 20:20; the commas'
corners on `o∗` in the half-plane, 21:58. They are for the sessions at work on speed, and nothing of them was built
here.)

Read as: 2's catalog is the book of famous orbifolds, which he asked a session for that evening and which was built
then ("of the famous groups", above); what is left of 2 is the gray example. "The gray examples" are the field's
placeholder. In 3, "the pattern button" is the icon that opens the list of prints. In 12 the "drop-down" is the bar
of three words, Disc, Half-plane and Klein, at the top left of the pattern. In 13, "the Fenchel Nielsen at the top"
is the pair of scissors beside the title, since he goes on "so have just one instance of the icon"; the title
stays. 5 and 9 are one ask.

**Built** Fri 4 Dec 2026 (README, "The evening notes of Thu 3 Dec 2026"):

- **2, the gray examples.** `23i, 33s, o33, 2346`: the first shows the letter i, the second the letter s, and each
  opens what it names.
- **3, the print's icon.** In the bar only while the pattern is the main picture.
- **4, s for ∗.** An `s` typed in the field becomes ∗ as an `i` becomes ∞.
- **6, Zip it up.** Its button is on the Surface only while the scissors are off.
- **10, the "?" and the area.** The "?" beside Toy is gone, and the notes open from the ⓘ's last line. The ⓘ gives no
  area; for eighteen surfaces and for every `2q∞` it says where the surface has come up, and for a surface among
  the famous ones it links that card.
- **11, two fingers.** They turn the pattern about the point between them and slide it as that point goes: in the
  three charts, on the flat `2222`, in every print. The Surface already turned so.
- **12, the chart.** One icon at the top left of the pattern, the chart that is up; a tap goes on to the next of
  the three, round and round.
- **13, the scissors.** One pair, the last icon in the bar under the picture; none beside the title.
- **14, the zip's text.** Out of sight; the picture has its room. A screen reader still gets the words.
- **5 and 9, a tap on a generator.** While the scissors are off, a tap on a mark plays that point's own motion: the
  picture turns about it by a full n-th of a turn, eased in and out, and is then the picture it began as. A corner
  of a mirror turns so too. A cusp has no mark: a tap in its ground plays the slide once round it. A globe turns
  about the point tapped. With the scissors on a tap chooses, as before.
- **7, a way up for `23∞`.** It opens with its half-turn point in the middle and that point's cusp straight up:
  four cusps at the compass points, and in the half-plane the picture of the books, the half-turn point at i. So
  does every `2q∞`, and `2∞∞`. The round arrow comes back to it.
- **8, a direction to go on in.** A triangle beside the round arrow sets the pattern sliding along the surface's
  shortest closed geodesic, to the left, 0.45 of a unit of length a second; every length of that geodesic the
  picture is the one it was. A flat pattern slides by its shortest step, and a globe turns about the axis of its
  highest turn. It goes until the button is pressed again or a finger touches the pattern.

**Built by another session** the same night: **15**, the frame meter reads 60 when no frame was skipped
(`acbeded3`, 23:43).

**Not built: 1**, the commas with the outlines of their cells. The commas and the cells are drawn by two
renderers; outlines stroked over the commas each frame would cost the speed his other notes of the evening ask
for, and the look wants his eye. The chainmail and Pebbles show those regions now. (README, the same section, at
its end.)

His to judge (README has the list): one icon that goes round the three charts, rather than three side by side;
the title kept; the zip's words kept for a screen reader; the notes opened from the ⓘ; the print's icon kept on a
wide screen while the scissors put the pattern beside the Surface; that two fingers slide the picture at one
finger's rate and never change its size; which surfaces have a story. Of what the page plays: that a turn goes
counter-clockwise; that a tap in a cusp's ground plays the slide round it (on `23∞` that is most of the picture);
that a mirror and an end of a handle play nothing; the direction (the shortest closed geodesic, to the left, 0.45
of a unit a second); the button's place beside the round arrow; a way up of its own only for `2q∞`.

**Not tried:** a real iPad or phone; Safari's engine.

## Fri 4 Dec 2026, about 08:50, in the session, with a picture of commas on a flat pattern

> The commas look slightly unpleasant, I can see angles, find a way to make it smoother

(The picture: twelve pinwheels of two commas on a dark ground, in four colours; the round of every head is drawn
with six straight sides.)

**Built** (README, "The commas drawn round"). A comma 16 px large or more is drawn as a curve: from the middle of
each side of its outline to the middle of the next, bent towards the corner between them. The head is a circle to
one part in a thousand; the tail's tip stays a point. That holds wherever the page draws the commas itself: flat
patterns, a globe, surfaces with a cusp or a funnel, the half-plane and Klein's disc. (The pane that draws `3333`
and its like was round already.) Smaller copies keep their straight sides, where no corner can be seen.

It costs no speed: two other curves were tried and measured first, and cost up to half as much again; the one
built leads the curve by 19 of a comma's 31 points, and the picture paints as fast as it did (flat `2222`: 1.8 ms
a frame against 1.4 to 1.6; `237` in Klein's disc: 6.8 against 6.6 to 6.7, on the mini).

His to judge: the look on his own screens; 16 px as the size under which a comma keeps its straight sides.
**Not tried:** a real iPad or phone; Safari's engine.

## Fri 4 Dec 2026, about 08:40, in the session, of the sheet of famous groups and the scissors

> redo the catalog  buttonto get rid of words. The "categories" should be larger (need 2 tier rather than 3 tier
> depth). Top level category should look like a bag/collection of icons. And the choice interface should be more
> futuristic/toy-like not the current flat list. And after after picking the category the list should just be just
> orbifold symbols, arranged in a pleasing manner. Both choices should be two-dimensional. The first choice chooses
> the category (custom label, non-words), and the second choice chooses the item within the category (orbifold
> symbols). Also the "cut" button should be hidden and only appear when the "Surface" tab is active

**Built** (README, "The famous ones in bags; scissors on the Surface only").

- **No words.** The sheet the book opens has nothing written on it but orbifold symbols. The names are kept for a
  screen reader, and nothing has a tooltip.
- **Two tiers.** The eight kinds, then the groups of one. The finer categories are no step any more: they are the
  rows a bag's keys stand in.
- **A bag of icons.** Each kind is a tray of three cells by three: in its middle a sign of its own (a globe, a
  strip, bricks, a bent triangle in a disc, the modular piece of the half-plane, a flaring tube, a handle, a
  teardrop) in a colour of its own, and round it up to eight of its groups' symbols.
- **Toy-like.** Glossy bags and keys in the kind's colour pop into place one after another and sink under a finger.
  Nothing pops for a visitor who has asked for less motion.
- **Only symbols, arranged.** A bag's groups are square keys of one size, in rows as even as they can be, each row
  in the middle of the sheet, one family after another, each family a shade further round the colour wheel.
- **Two directions, both.** Bags two a row on a phone and four where it is wide; keys five to seven a row. The
  arrow keys go in both directions too.
- **The group on the page** is said by colour: its key is filled, its bag is the stronger one.
- **The scissors** are in the bar only while the Surface tab is up. The cutting they turn on stays on when the
  pattern is looked at again; a link that carries a cut still opens cutting.

His to judge (README has the list): the eight signs and colours; a bag showing eight of its groups at most; no
word at all, so no name for a bag or a key is ever seen; the book kept as the icon; the scissors hidden strictly,
also on a wide window and while the cutting is on.

**Not tried:** a real phone or iPad; Safari's engine; a screen reader.

## Fri 4 Dec 2026, about 09:30, in the session; six more notes while it was being built

> add a vsync functionality + monitoring indicator to fenchel-nielsen visualizer. next to fps, it should also
> indicate somehow if vsync has been lost. Aiming for 60 hz sync on all devices

> As an example, on the Dell screen here, if I hit Play on
> https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-cut.html#k=22222&p=01a.a2b.b34&c=2.12255_0_0/2.12255_0_0&print=weave&eye=-0.185_0.614_1_3.006&toy=1,
> I can see micro jerks once every couple of seconds. But the FPS is showing 60

> Also, make sure the instrumentation is fixed. Next time, when something like this is happening (like the page
> style is thrown away), my indicator at the top is confirming that there is a skip. Currently, the only way to see
> the skips visually makes it hard to tell agents to fix when they notice it.

Watching the first version in the test windows on the Dell, beside recordings of that screen:

> I was watching this scroll, and I was seeing jerks even when the counter was not going up. Also, I've just tried
> Vising Tester and Test UFO, and they look good. There is something that's being missed by this instrumentation.

> Yes, I think the "just ran" just now is jerking, even though it's not measuring jerks. It measured a couple of
> "slow", but there's a jerk at least once per second

> Make the tests a bit shorter. You don't need to run it for a couple of minutes. I think just a 10-second test can
> already detect the jerks.

> Okay, if the jerks are real and detected, they should also be shown as counted in the meter, this is my sanity
> check that you are counting the right thing.

And of the second version:

> This is much better, almost all skips get counted, although I've seen at least one instance where there was one
> visible skip, but the counter didn't show on the screen

**Built** (README, "In step with the screen").

- **The jerks** were frames the page drew inside the browser's call, for 3 to 5 ms, when the picture has to be
  handed over about 5 ms into the refresh: one that ran a millisecond long was shown late and the next took its
  place. In one session, in stretches taken in turn, the Dell never showed 1.9 frames a second drawn that way. The
  page now **draws each frame ahead**, straight after the last was handed over: 0.14 a second in that session, and
  about 0.1 a second since, which is what a page with nothing on it loses in Chrome on that screen. The tiles'
  walk, once in 357 frames, is made ahead too. Price: one refresh more from a hand's move to its picture.
- **The sync mark** after the frame rates: a dot, `60 Hz`, and the count of skips (red, then amber), each with its
  cause in the tooltip and in `fn.sync.get()`. A skip is a frame the page was late for: the frame clock came late,
  or the picture was handed over more than 5.3 ms after the frame's time (found by holding frames up on purpose
  beside a recording). With a frame held up for 12 ms every second and a half, the mark counted 13 and the screen
  showed those 13.
- **His two corrections.** The first version counted by the time Chrome gives for each frame on the screen. That
  time is wrong on a Mac: it missed the real jerks and reported others (60 counted where the screen had 30), so it
  is out of the count. And tests are 20 s now: `tools/sync-vs-screen.mjs` makes one and prints the mark's count
  beside the screen's.
- **The skip he saw uncounted** is a refresh the Dell passes over for every window: from one in 90 s to seven in
  a minute, on a page with nothing on it as well, and for a native app with no browser open. Nothing a page can
  read shows them. (Until the afternoon this said "Chrome's own ... a native app loses none": that was one calm
  minute. See his next note, below.)
- The pacer now finds 72 to 200 Hz screens, where motion ran too fast.

His to judge (README has the list): frames drawn ahead as the default, for one refresh more from a hand's move to
its picture; the mark's words and colours; 5.3 ms as "too late", from one screen.

**Not tried:** a real iPad or phone; a screen at one of the new rates; a screen other than the Dell for the 5.3 ms.
The 120 Hz run on the mini was skipped, at his word of 3 Dec.
(This entry ended, until that afternoon: "Not built: the pattern's own drag, wheel and coast drawn ahead ... under
a hand's drag the mark stands on the frame clock alone, and its dot is hollow." That was wrong: next note.)

To my "Should I measure the pattern's hand drags beside the screen next?":

> Yes, drags next

**Found** (README, "In step with the screen"; nothing in the page changed).

- **A hand's drag, its coast and the wheel were already drawn ahead and counted**, since `f1e1cce5`: this page
  takes the hand itself and moves the view in its own tick. I had said otherwise from the shared pane's code
  without tracing the hand. A check holds it now.
- **Measured on the Dell**, a hand sent through the browser, the two ways in turn inside one recording: a drag
  drawn the old way never showed 2.25 frames a second (1 in 27); drawn ahead, 0.17 (1 in 360). The wheel: 0.35 a
  second against none. With frames held up on purpose under a drag the mark counted 7 and the screen showed those
  7; nothing was counted that the screen had not shown.
- **The price is under the finger**: 16.7 ms more from a move of the hand to its picture. `&sync=direct` is the
  old way.
- **The skips the mark does not count** are refreshes at which nothing on the Dell changes at all: a native app
  beside the page lost the same ones (7 of 7, in three minutes), and lost 7 and 2 a minute with no browser window
  open. A window moved, resized or repainted beside the page did not set one off (0 of 45), nor the laptop
  screen's redraws, nor the menu bar's. Over five minutes, a whole cycle of the two displays' clocks, the native
  app alone had 25: one in 12 s, at every alignment of the clocks. What sets them off is not known. And every
  one was seen while the screen was being recorded, which is work for the window server too: whether they come
  with nothing recording is not established. The control for that (`tools/frame-truth/present-times.swift`) ran
  for three seconds before the Mac's screen locked: no result.

His to judge: the drag drawn ahead at 16.7 ms more under the finger.
**Not tried:** a real hand; a real iPad or phone; the Dell's skips with nothing recording. **Not built:** the mark
fed by a recording of the screen; a way to take the extra refresh off a drag. The 120 Hz run on the mini was
skipped, at his word of 3 Dec.

To my "Should I run the no-recording check once you have unlocked the M5?":

> Unlocked, run it

**Found** (README, "In step with the screen", "With nothing recording"; nothing in the page changed).

- **The Dell's held refreshes are there with nothing recording.** A small native window that asks the system when
  each of its frames was presented (`tools/frame-truth/present-times`) was held at 15 refreshes in 288 s with
  nothing recording, one in 19 s, and at 7 in 298 s with the recorder on (100 s each, three times in turn).
  Recording does not make them.
- **That counter was checked** beside the display's own log of changed regions: the two agreed at 8,958 of 8,962
  refreshes, and its 5 steps were the log's 5 refreshes without a change in its window. One command each now:
  `python3 tools/frame-truth/present-check.py turns` and `... log`.
- **A correction to the note above.** Not every one is "for every window": of the held refreshes seen under a
  recorder, 2 of the counter's 12 and 3 of the strip's 13 were that window's alone, while the window beside it
  changed. So the counts for the native app alone (7 and 2 a minute, 25 in 299 s) hold some of the app's own, and
  of the "16 of 16" in the README nine were recordings that could not tell the two apart. The seven that could
  (a native box beside the page) stand.
- The first minute's trial had the counter and the strip agree on 2 of 2, and I told him the counter worked on
  that. The eleven minutes after it had 5 events of 10 on one window alone; the check against the display's log
  came after.

**Not tried:** the Dell as the only display (the laptop's lid closed); the Dell at a resolution that is not
scaled; a real hand; a real iPad or phone. **Not built:** the mark fed by the native counter, which could put the
display's own skips on it with no recording, on a Mac where the helper runs. What sets the held refreshes off is
still not known. The 120 Hz run on the mini was skipped, at his word of 3 Dec.

To my "Feed the mark from the native counter, so the Dell's own skips show on it?":

> Yes, build it

**Built** (README, "In step with the screen", "The screen's own word on the mark").

- **A helper on the Mac tells the page what the display itself did**, with nothing recorded:
  `node tools/frame-truth/present-live.mjs`, then `http://127.0.0.1:8949/`, or the page with `#sync=screen`. Two
  see-through squares in the bottom corners of each display ask the system when each of their frames was
  presented. A refresh at which both were passed over, on the display the page's window is on and while the page
  moves, is a skip in the same count. A blue ring round the dot says the screen is watched; a skip that is the
  screen's alone is blue for a second and a half, and the line gives the share: `3 skips, 1 the screen's`.
- **Beside the screen** (the Dell, 169 s of Play): 3 skips on the recording and all 3 counted: two the display's
  own, a second apart, told by both squares; one the page's. Nothing was counted that the screen had not shown.
- **A correction.** I had told him the native counter "would count about one in six too many", and that some held
  refreshes were "one window's alone". Both were a wrong reading. There are two kinds of event (the display keeps
  its picture; a frame is left out with nothing held), the counter's first form saw only the first kind, and the
  recorder's strip saw each as a lost frame. The helper's counters hand their frames over as a browser does: two
  of them saw each of 8 events in 299 s, alike, and nothing else.
- **Still not seen:** a frame held up inside the browser after the page handed it over. On the laptop's own
  screen, with an animation on the Dell: two in 169 s, both squares shown on time. None on the Dell in 258 s.

His to judge: the ring and the blue; the squares in the corners; that the browser keeps `sync=screen`.
**Not checked:** Chrome's question when the Pages copy asks for the helper (his to answer); Safari and Firefox;
the glass itself. **Not built:** a helper for anything but a Mac; starting it from the page or at login. One
change outside this page: the shared build's list of addresses a page may name gained `http://127.0.0.1:`
(`classification-of-surfaces/build.mjs`). The 120 Hz run on the mini was skipped, at his word of 3 Dec.

While that was being built:

> After this is done, make sure that the app is instrumented so that all skips are counted. I want to see the
> counter on mobile, on Android. Also, maybe simplify the top screen. Right now, it shows three different FPS
> settings. Maybe just keep a single FPS and then the skips. I want it to be reported while I'm browsing things.

For the trying: *"you can use pixel 9 attached via wireless debugging for rtesting"* (and by USB). And while the
phone was being measured, of the Jets of `3333` with Play on, on the laptop's own screen
(`#k=3333&p=01a.a23&c=2.63392_0_0&print=jets&v=0_3.1042305061_0.5305203042_2.2941988959&toy=1`):

> And it was showing no skips, even though I was observing skips. Make sure there is instrumentation that never
> skips. Don't optimize things for now. The goal is just to add instrumentation.

A little later: *"actually this looks quite good, I think I was running an older version."*

**Built** (README, "In step with the screen": "One rate"; "On a phone, the browser's own times are the count"; "The
count beside Android's record").

- **One rate and the count.** The line reads `60 fps · 0 skips`; the worst, the 1% and the 5% are in the tooltip.
- **On Android the count is the screen's.** In Chrome on Android the mark asks the browser when each picture
  reached the screen, and counts the ones that came late or were never on it alone. On his Pixel 9 Pro XL those
  times are Android's own record of the screen, read 0 to 4 ms after it. Until then the phone's count was the
  page's lateness, as on a computer: the Weave at 40 frames a second read `2 skips`, and of 41 pictures that came
  late in ten seconds of the Kagome print 5 were counted.
- **Beside Android's record** (`tools/sync-android.mjs`), in fifteen kinds of run of some ten seconds: Play in
  four prints, his Jets address, frames held up on purpose, adb's finger on the pattern, on a Length slider and
  on the Surface, and six kinds of touch put in through the debugger. Every picture that Android's record has as
  late was inside a skip (from 3 of 3 in a run to 271 of 271), and no skip was without one (3 of 3 to 64 of 64).
- **In every kind of motion.** A run of late frames goes on counting, one skip for every five frames of it. A
  frame with nothing to draw is no late frame: a slider moved in steps read as a skip at each step. The steps of
  Zip it up and a hand's turn of its patch are counted; nothing counted them.
- **In sight while he browses.** The line sticks to the top of the screen while the page scrolls under it, and
  stays above Zip it up.
- **Nothing mended**, at his word. What the count shows on the phone is in the README ("Nothing was mended").

**Still not counted:** on a Mac, a frame lost after the page handed it over. His Jets address on the laptop's own
screen, recorded for 22.6 s: 7 frames never shown, the mark at `0 skips`, each handed over 0.3 to 0.7 ms after its
frame's time. With the helper (`sync=screen`) the ones both of its squares miss are counted. **Not checked:** a
hand on the phone; an iPad or iPhone; another Android phone. **A correction:** I told him that evening that the
page "takes the 120 Hz screen for a 60 Hz one". It is Chrome on Android that asks the page for frames at 60 Hz at
rest, and at 120 under a finger. The 120 Hz run on the mini was skipped, at his word of 3 Dec; the sync mark's
checks of frame timing are not judged on the mini, whose headless browser starts its frames 4 ms late.

Later that evening, with the one rate live:

> So maybe the indicator— I used to have a Hertz indicator, 60 Hz, 120 Hz, so maybe in addition to frames per
> second, that indicator should also have a Hertz representing the underlying screen. Which would be 120 in some
> situations. But I still aim to keep frames per second at 60.

**Built** (README, "In step with the screen": "The screen's Hertz"; "The Hertz beside the frame clock").

- **The line reads `60 fps · 120 Hz · 2 skips`**: the frames a second the page showed, the screen's refreshes a
  second, the skips. The page still aims at 60 frames a second: on a 120 Hz screen it draws every second
  refresh, and the tooltip says so.
- **The Hertz is the beat of the browser's frame clock**, measured by the mark itself while the page moves, from
  the short intervals between frames. Before anything has moved it is what the pacer found when the page opened,
  in a fainter tone. (The `60 Hz` of the line before that evening was the rate the page drew at.)
- **On the Pixel 9** it reads `60 Hz` under Play and `120 Hz` under adb's finger, as Chrome's frame clock itself
  does: in 348 of 350 looks at which the page was moving, the line showed a beat the clock had kept within the
  second before. The skips agree with Android's record in every one of those runs, as before.
- **Nothing in how the page draws was changed**, at his word of that evening.

**What the Hertz showed.** At the first touch after the page opens it draws at every beat of the faster clock, 80
to 120 frames a second, for the first three quarter seconds, until its pacer has followed the clock (0.8 to 1.1 s).
The line reads `120 fps · 120 Hz` then, and `60 fps · 120 Hz` from 1.9 s. That is against his aim of 60, and it was
left alone: he had said *"Don't optimize things for now."*

**What it cannot say:** the panel's own rate where the browser's clock runs slower. Under Play on the phone the
line reads `60 Hz` while Android gives the panel's period as 8.3 ms. **Not checked:** a computer's screen at 120 Hz
(the M5's panel is set to 60 Hertz: a frame clock of timers stood in the checks); a hand on the phone; an iPad or
iPhone. The 120 Hz run on the mini was skipped, at his word of 3 Dec.

## Fri 4 Dec 2026, about noon, in the session, of the row of surfaces and the sheet of famous groups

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

**Built** (README, "The field alone; bags whose symbols choose; trays").

- **Only the field and the book.** The row of twenty preset surfaces is gone. The field says the surface that is up,
  whichever way it came; a tap in it offers its whole text, so what is typed takes its place.
- **A symbol in a bag chooses**, and the sheet shuts: one tap after the book for 55 of the book's 99 groups.
- **The sign in a bag's middle opens it**, in the six bags that hold more than the eight they show. The friezes'
  bag shows all its seven: there the sign is gray and flat and does nothing. (The bad orbifolds' bag, which had
  the other gray sign, was taken out of the book by another session while this was built, `0a6bfb34`: seven bags
  now, in rows that stand in the middle.)
- **An open bag is trays, not rows**: its groups sorted by what they are, each sort on a tray under a small drawn
  sign. The spherical ones under their solids (icosahedron, cube, tetrahedron, prism, a plain ball); the wallpapers
  by their smallest turn, under the crystallographers' marks (hexagon, square, triangle, lens, and a comma for no
  turn); the hyperbolic triangle groups by the polygons of the tiling (7, 8, 9, 13 and 30 sides, three at a corner;
  pentagons and hexagons, four at a corner); the cusped ones, the funnels and the surfaces by what they have (cusps,
  funnels, cone points, handles, mirrors and crosscaps). On a tray the groups with a mirror stand in the upper line,
  and a group stands straight over its own rotations (`∗532` over `532`).
- 26 new signs. On his phone every bag opens with keys of 68 px and nothing to scroll.

His to judge (README has the list): the simplified page left with its four chips; the sorts and their signs, of
which those of the cusped ones, the funnels and the surfaces are my own; a bag never lower than 118 px, so a low
window scrolls; the field offering its whole text on entry and leaving on Enter; the gray sign with no other mark.

**Not tried:** a real phone or iPad; Safari's engine; a screen reader; a phone's own keyboard over the field.

## Fri 4 Dec 2026, 09:13 to 12:38, four of his notes with the page open

(Gone over in session `b22b271c`. His ask there, about 12:35: to go through his recent notes *"and fix the UI issues
I've surfaced there"*. His other notes of the day, on what the page plays and on what hands do, have entries of
their own.)

1. **09:13.** *"There are some groups like freeze groups which only have one nice visualization, commas. So [...]
   those special case visualizations should default to the working one because the rest aren't working."*
2. **09:16.** *"when zip it up has zero steps, I should just not [show] that button"*
3. **10:50.** *"The button which [switches] between [Klein] disk, the half plane, and, Poincare disk should be at
   least 50% larger. Right now, it's kind of hard to click."*
4. **12:38.** *"for the bad orb-folds, when I click them, maybe the default view should be surface rather than
   pattern."*

**Built** (README, "What a surface opens with; a larger chart button").

1. **A frieze opens in the commas**, picked, typed or by its bare address. The print he had comes back with the next
   surface that is no frieze; a print he chooses on a frieze stays; an address that names a print is in that print.
2. **No Zip it up where it has no step**: on a kaleidoscope, whose patch is its one tile (20 of the book's 99
   groups: `∗237`, `∗532`, `∗632` ...).
3. **The chart button** is 48 px for a mouse where it was 32, and 54 px for a finger where it was 36; its drawing
   30 and 33 px where it was 20.
4. **A bad orbifold opens on its Surface**: by its bare address (the showcase's list links the four that way),
   and typed, once the field is left with it. The book's bag of bad ones, where he had clicked them, was taken out
   by another session an hour after this note (`0a6bfb34`). The Pattern is in front again with the next surface
   that is not bad, unless he turned a tab himself meanwhile.

His to judge (README has the list): a bad orbifold typed goes to its Surface only when the field is left, by Enter
or a tap elsewhere (typing `237` passes `23`, which is bad), and its diagram is at `tab=pattern` in an address now;
all seven friezes in the commas, `∗22∞` too, which the chainmail draws true; 48 and 54 px, the least he asked for.

**Not tried:** a real phone or iPad; Safari's engine.

## Fri 4 Dec 2026, about 12:06, in the session, of the Jets

> Implement a new pattern type called "Jets" for the fenchel-nielsen-cut.html page. The idea is that I have a few
> strategically placed Jets which are constantly producing stuff, it's a variation on "Fluid" pattern, except I
> don't have a way of drawing, except there are some predetermined Jets which are always streaming, and I can use my
> finger to navigate on the orbifold. Find some way to make this visually appealing. Use nice colors and come up
> with a way to place them on all of the pre-coded orbifolds: everything in the famous orbifold list and also the
> ones which are listed at the top in the orbifold selector

(Session `d0ef3968`.)

**Built** (README, "Jets").

- **A print, Jets**, last in the list, after Fluid; `print=jets` in an address; on the simplified page too. It is
  the Fluid print's simulation with no bar of Draw and Pan: a finger slides the picture, and the jets stream all
  the time, from a clean ground.
- **The rule:** every feature carries a jet in its own colour, blowing from the feature into the surface; a cusp
  and a handle carry two. A cone point's is beside it and the group makes it a pinwheel; a corner's is in a wedge;
  a mirror's, a crosscap's and a funnel's beside the line; `o` has two and the bare sphere four. A jet is as wide
  as its share of the surface allows and pushes at 28 of its radii a second, so a small surface and a large one
  look alike. The ink alternates between two tones of the feature's colour.
- **All of the pre-coded ones:** the book's 99 and the twenty chips of that noon are 105 surfaces, and each has
  its jets (2 to 8). Each was run for 15 s and looked at.
- **The sliders:** every slider of every one of them run end to end, 265 sliders and 93,121 steps: no jet jumps.
  The first run found ten jumps of two causes, on `234567` and `33∗23`; both are mended and pinned by tests.

**Found on the way, and mended:** the Fluid print's tile of `2∗32` was not a tile of that surface; and the tile
now stands on the middle pair of pants, which moves it on eight surfaces. Both change the Fluid print there too.

His to judge (README has the list): the rule and its two jets for a cusp and a handle; the colours; how hard and
how curled; that there is nothing to set and no pause; that a frieze stays in the Jets.

Known limits: `oooo` and `ooooooo`, whose tile is not exact (in the Fluid print either); the ink's carry by the rim
while a handle's waist is short; a cusp's core stays bare.

**Not tried:** a real iPad or phone; Safari's engine. The 120 Hz run on the mini was skipped, at his word of 3 Dec.

## Fri 4 Dec 2026, 07:21 to 11:58, his notes with the page open: what the page plays

(Gone over in session `b22b271c`, on the Intel: https://spacesheep.dev/sessions/claude-code/b22b271c-270e-565e-b3cf-941704594d93 .
His ask there, about 12:35: to go through his recent notes *"and fix the UI issues I've surfaced there"*. These are
the notes of that morning on the triangle beside the round arrow and on the turns a tap plays.)

Eight notes, as he said them (where a word was heard more than one way, the ways are in brackets):

1. **07:21.** *"I think I want, the motion. [Were they... / for / Where they...] Do they have [play in / to / played]
   the motion? [Now they're not / down / Now they're more pleasing,] playing because I'm zooming in all the time."*
2. **07:55.** *"So there's some orbifolds where, I draw the circles and they disappear, as they scroll off. So, like,
   the whole circle drops instead. It should be some kind of masking."*
3. **07:56.** *"the [orbifold 433333] When I press play, the circles kind of just disappear when they get to the edge.
   it's a little jarring."*
4. **07:56.** *"if I press play, rotation should not stop once I start drawing. It should continue rotating"*
5. **07:57.** *"When I press play in the half plane, there, it should be an interesting animation which goes down
   zooming in"*
6. **08:48.** *"I think I need the motion dependent blurring, like the speed of motion when I'm doing the turning of
   generators. The outer edges, I can still see, ghost images"*
7. **09:07.** *"Right now, when I press the play button, it stops after like a minute. it should be able to go for
   longer, like five minutes"*
8. **11:58.** *"When I press the play button, I should be able to share the corresponding link, and it'll open the
   playing animation. So the state... of animation being playing, that should be part of the state that's recorded
   in the URL"*

**Built** (README, "What the page plays, the day after").

- **7, it goes on.** Nothing stopped it on purpose. A slide is made a step at a time, and what a step is off by
  grows e-fold with every unit that follows: after some 35 units, a minute and a quarter, the pattern had left its
  line, and on a surface with cusps it ran into one and the play ended. Now, after each length of its line, the
  picture is told again by the numbers it set out with. Eight surfaces were still going after 305 s; the way five
  minutes take, on 16 surfaces, ends with the picture it began as to 2 · 10⁻⁸ or better; on `3333` no pixel of the
  screen after five minutes differs from the screen before by more than 1 part in 255.
- **5, the half-plane zooms.** The button first brings the line it slides along upright through the middle (0.4 to
  1.5 s), and the slide along it is then the chart's zoom: the picture grows out of the rim under the middle, 1.57
  times a second, and after each length it is the picture it was.
- **4, a finger that draws stops nothing.** In the Fluid print's Draw mode a stroke or a tap on the pattern leaves
  the play going; the button and the round arrow stop it. In Pan mode and on every other print a finger stops it as
  before.
- **8, the link says that it plays.** The address ends in `play=1` while the slide goes, and a page opened on it
  sets the slide going. Where nothing may play (less motion asked for, the scissors on, the Surface in front on a
  narrow screen) such a link opens at rest and the address drops `play=1`.
- **6, the blur of a played turn, on a flat pattern.** On a hyperbolic pattern a played turn already fed the motion
  blur (67 of 68 frames). On a flat one it did not (`632`: 0 of 78 frames), and now does (77 of 78).

**Found answered: 2 and 3**, the rings that dropped whole at the edge. Both notes were made on the build of 03:08.
The commit of 09:51 that morning (`b4a61053`, another session) took out the culling by load that dropped them.
On `433333`, playing: the largest ring dropped whole was 46 px across, 48 px in from the rim of a disc 255 px in
radius; it is 8.3 px across now, 9 px in, and 12 px with the processor made 20 times slower. Nothing was changed
for these two; a check now keeps it so. No masking was built.

**Not built.**

- **1**, which could not be made out. The likeliest reading: a first try at note 5, cut off (the play pleases him
  where it zooms in all the time, and 36 minutes later he asks for that in the half-plane). Another: that the play
  stops because he keeps zooming. Nothing is built on either.
- **6, the rest of it.** The ghosts at the outer edge of a fast turn on a hyperbolic pattern are the blur's hurried
  mode (one pass of 8 moments, about 13 px apart at the far rim of `433333`), which a played turn about a mark off
  the middle reaches by its own speed. That is the blur's tuning, and what a slow device can keep up with: his to
  decide. A globe has no shutter (it is drawn on the 2D canvas), and a frieze has none for any motion.

His to judge (README has the list): the lead's swing and time, and which way round the line is taken; that "goes
down zooming in" is the picture growing, the eye going down to the rim, at the slide's own speed; that a drawing
finger never stops the play; what a link that says `play=1` does where less motion is asked for; that the bar
keeps the picture the play began with; no wake lock; the flat turn's smear.

**Not tried:** a real phone or iPad; Safari's engine; his eye at 60 Hz; a tab that is truly hidden; five minutes on
a real device.

## Thu 3 Dec 2026, 23:38, and Fri 4 Dec 2026, 08:52 to 09:36, his notes about hands on the page

(Gone over in session `b22b271c`, on the Intel: https://spacesheep.dev/sessions/claude-code/b22b271c-270e-565e-b3cf-941704594d93 .)

Six notes on what a hand does to the page, as he said them (a word that was heard wrong is set right in brackets):

1. **Thu 3 Dec, 23:38.** *"Actually, in the [Poincaré] disk, I'm drawing with one finger. I can use two fingers to,
   to, to pan"*
2. **Fri 4 Dec, 08:52.** *"Right now, the twist parameter, I can, adjust it using trackpad, but the length parameter,
   dragging doesn't do anything. I have to click. So the con- the control should be uniform."*
3. **09:06.** *"when I'm twisting the handles in Safari, the surface, visualizer, changes scale, so it looks like the
   shape is moving back and forward when I'm twisting the handles. Make sure the position is normalized where I can
   twist the handles without, readjusting. So the viewport has to be fixed before I twist the handles, and it should
   be adjusted so that the handles fit for all values of the twist."*
4. **09:21.** *"The two-finger thing on my macOS still does nothing, so I need to add that"*
5. **09:26.** *"When I look at one of the [frieze] groups and I scroll quickly, I still see ghosting, so we need motion
   dependent blur"*
6. **09:36.** *"I'm looking at star 238, and when I chose the comma visualizer, commas seem to be overlapping. Like, I
   don't actually see the comma, so there's something is wrong with the, with the choice of location or scale."*

**Built** (README, "Hands on the page"). All six.

- **23:38, two fingers in Draw.** In the Fluid print's Draw every finger drew. Now one finger draws and two hold the
  picture, slide it and turn it, as with every other print. The first finger's stroke ends where the second found
  it, and neither draws again until both are lifted. Measured with touches on a screen the size of an iPad's: two
  fingers dragged 89 px slid the picture 0.595 and drew nothing; turned by 30° they turned it 30.00°.
- **08:52, the sliders alike.** Only the Twist's row listened to two fingers dragged sideways. The Length's does
  now, on a cut's card and in the toy: 48 px of the fingers are 48.0 px of either knob.
- **09:06, the Surface's frame.** The frame was the box round the figure as it stood, and a Twist swings the far
  piece and a handle's tube: it went in and out by 7.6 % on `o33` with a cone point cut off the handle's end, by
  12.8 % on `o2222`. It now holds the figure at every value of every Twist, so it is the same at all of them
  (0.0000 % measured), and nothing drawn comes nearer than 0.34 to its edge. Price: it is up to 9 % wider there
  than the old one at its widest.
- **09:21, a Mac's trackpad.** Safari sends events of its own for two fingers that turn about each other; the page
  did not listen. The pattern now turns by their angle about the point under the pointer; a pinch there changes
  nothing and no longer zooms the page. **Chrome and Firefox on a Mac cannot report a twist**: they send nothing for
  it, so there a trackpad cannot turn the pattern. The Surface took Safari's events already.
- **09:26, friezes.** The blur was there and not reached: a frieze repeats along one line, and its lattice of one
  vector was taken for no motion. Wired; no new blur. At 1500 px a second 70 to 72 of 72 or 73 frames are blurred on
  `∞∞`, `22∞` and `∗22∞` (none before), and the picture is sharp at rest.
- **09:36, `∗238`'s commas.** The places were right; every corner's print had one size, 0.62, and on `∗238` the
  corners of order 2 and 3 are 0.36 apart. A corner's print is now as large as the corners and cone points round it
  leave room for: `∗238` 0.21, 0.21, 0.62; `∗237` 0.17, 0.17, 0.54. A corner at infinity's smaller print stands
  further up its cusp (`∗23∞`). Swept: of the 22 famous surfaces of the hyperbolic plane with a mirror, 8 had prints
  over each other and 1 has (`∗|∗|∗`, whose open ends' tails cross: another kind of print, left); of 24 others
  tried, 14 had and none has.

Checked in Chromium on the mini, put on the two commits before it: unit tests 458 of 458 (8 new,
`test/hands.test.js`); `tools/check.mjs`, the new section "his notes of Fri 4 Dec 2026: hands", 31 of 31; the whole
check, 836 of 843 (the seven that fail are not of this work and fail without it: README, "Hands on the page", under
"Put together", which also has the counts after the three were moved onto the commit of the Jets print). One older
check said the opposite of the 08:52 note and is changed (*a Length is not moved this way*, in the section of Sun
29 Nov's note on the address). With the commit of the notes on what the page plays, a frieze's played turn and
slide are drawn with the shutter open too, which neither did by itself: two checks more.

His to judge (README has the list): a second finger ending the first one's stroke in Draw; the Length going by the
knob's travel under two fingers, which is coarse for a long range; the Surface's frame up to 9 % wider for standing
still; the corners' prints, 0.9 of the way between two points with a floor of 0.16, and four surfaces a little
smaller that had no print over another (`∗552`, `∗22222`, `2∗32`, `3∗22`); a corner at infinity's print further up
its cusp; `∗|∗|∗` left as it was.

**Not tried:** Safari itself and a real trackpad (its gesture events are made up in Chromium: that tries the page's
arithmetic, not what Safari sends); a real iPad, and a pencil beside a finger; the trackpad's twist on a sphere.
**Not built:** anything for a trackpad's twist in Chrome or Firefox on a Mac, which report none. The spherical and the flat kaleidoscopes' prints are sized by code of their own and were only looked
at (22 in pictures, every comma apart).

## Fri 4 Dec 2026, about 14:30, in the session, of an open bag's head; eleven of his notes of 13:51 to 14:49

(Gone over in session `b22b271c`, on the Intel: https://spacesheep.dev/sessions/claude-code/b22b271c-270e-565e-b3cf-941704594d93 .)

His ask in the session, about 14:30:

> I have feedback about the catalog. Right now, when they click a group, there's an icon of the group category at
> the top, but the icon is sort of crowding the rest of the group. Maybe get rid of the icon and just have something
> that indicates that clicking there takes you back.

Eleven notes of that afternoon, made with the page open while his ask of about 12:35 (to go through his recent
notes *"and fix the UI issues I've surfaced there"*) was still being worked on, as he said them (a word that was
heard wrong is set right in brackets):

1. **13:51.** *"the play button should be a little bigger as well. I'm missing it."*
2. **14:02.** *"the star 2223, when I click reload, it's not really centered. So I want to make sure that reload
   chooses the canonical, locations in the [Poincaré] disk at least"*
3. **14:07.** *"I'm looking at the closed surface of [genus] 7; It's O, O, O, O, O, O, O. there's a section about
   with the scissors on. the scissors is advanced functionality. I don't really need to bring that up in the
   description. I'm talking about the information I get when I click I."*
4. **14:08.** *"in the catalog view, when I'm looking at the tile with all the examples, there's an icon at the top
   signifying the class. clicking on the icon should take me back to the higher level of the catalog."*
5. **14:17.** *"I'm looking at star 2223, and I want the length control to be controllable using two fingers. Right
   now, this only applies to twist."*
6. **14:18.** *"Right now, the cut icon only appears in the surface view, but, if I activate cutting and switch back
   to pattern, there is no way to turn it off from that view. So I think when I'm in the cutting view, it should
   appear in both the pattern and the surface views. Whereas, when the cutting is not activated, the pattern should
   not have it normally."*
7. **14:19.** *"the star 2223. if I turn on the weave, the weave is quite boring. Everything is the same color. I
   think I want this to be different colors."*
8. **14:31.** *"Looking at star 246 and clicking reload doesn't place it in a nice way, so need some kind of
   canonical centering view"*
9. **14:33.** *"Oh, never mind. I was going to say I can't rotate with the two fingers, but maybe I shouldn't. But,
   Yeah, unclear. Should I allow rotation with two fingers on my, on the [Poincaré disc]?"*
10. **14:45.** *"I think I should have an icon next to the patterns icon that allow me to turn, generators and
    mirrors on and off. And by default, when I switch to, jets, that gets turned off."*
11. **14:49.** *"when I have the jets view, I should also have a way to turn on the drawing mode where I can draw on
    the jets"*

**Built** (README, "An open bag's head; where a kaleidoscope stands"). His ask, and notes 1 to 4, 6 and 8; note 5
was met already and is checked on the surface he named.

- **The ask, and 14:08: an open bag's head.** The bag's sign, a disc of 40 px in the middle of the head, is gone:
  on the build before it came within 10 px of the groups under it on a desk, in four of the six bags that open,
  and a press on it did nothing. At the head's left end is one round key, 38 px, filled in the bag's colour, with
  a chevron back; the whole head but the cross is its place to press, so a press where the sign stood leads back.
  The key's face is 36 px at least from the nearest group, 47 on his phone.
- **13:51, the play button.** 32 px with no edge; now 42 px with a hairline edge, 46 under a finger. The round
  arrows beside it and on the Surface stand 5 px lower (7), on its line.
- **14:02 and 14:31, where a kaleidoscope stands.** A polygon with its edge a mirror (`∗2223`, `∗246`) stood with
  the middle of a pair of pants in the middle of the picture, a point with no symmetry; and the round arrow stood
  a polygon of four corners or more on another triangle than it had opened on (`∗2223` came back 0.97 from where it
  opened). Now a corner stands in the middle with a side straight up: the corner of the highest order, and the side
  to its neighbour of the higher order; `∗2 q ∞` stands as `2 q ∞` does. The picture then turns onto itself about
  its middle and is its own mirror image left to right. And the round arrow brings every surface back as its page
  opened it: `ooooooo`, which opened standing on the middle pair of its tree and came back on its first, and
  `2222222222`, which came back turned, as well.
- **14:07, the ⓘ.** Its last line, *"With the scissors on, the pictures name them: …"*, is gone while the scissors
  are off. While they are on it reads *"The pictures name them: …"*.
- **14:18, the scissors.** While they are on they stand at the end of the pattern's bar too, pressed, and a press
  there turns them off; with them off the pattern's bar is as it was. `∗2223`, the surface he had up, opens with
  them on (its arc counts as a cut that was made), which is why they were on with no key for them in sight.
- **14:17, the Length under two fingers.** The change that made a Length's row listen went live at 14:54, 37
  minutes after he said this. Nothing more was built; it is tried on `∗2223`, whose card has a Length and no
  Twist: 48 px of the fingers are 48 px of the knob.

Checked in headless Chrome on the mini: unit tests 493 of 493 (10 new,
`test/kaleidoscope-view.test.js`); `tools/check.mjs`, the new section "his notes of Fri 4 Dec 2026: where a
kaleidoscope stands", 14 of 14 (run against the build before, 9 of its first 12 fail there), and four more checks
in the sections of the sheet, the bar, the play button and the ⓘ; the whole check, 882 of 894 (the twelve that fail
are not of this work and fail without it: README, "An open bag's head; where a kaleidoscope stands", under "How it
is checked"). The pictures were looked at: nine polygons as they open and after a drag and the round arrow, the
head of every open bag at three widths, the bar with the scissors in it.

**His to judge:** the key back at the head's left end and not in its middle, its filled look, the grip kept in the
middle, the whole head leading back; the play button at 42 and 46 px with an edge, and the round arrows moved down
to its line; the scissors in the pattern's bar only while they are on; a corner in the middle and not the
polygon's own middle, which corner, which side up, and `∗23∞` like `23∞`; the ⓘ's line of names kept while the
scissors are on.

**Not tried:** a real phone or tablet; Safari.

**Not built.**

- **14:19, the weave of `∗2223` in one colour.** It is the drawing of a print, not the page's controls.
- **14:33, two fingers that turn the pattern.** His own question, left to him. As the page is: two fingers on
  glass turn the pattern (since the evening of Thu 3 Dec); on a Mac's trackpad a twist turns it in Safari only,
  since Chrome and Firefox there report none (README, "Hands on the page").
- **14:45, a key for the generators and the mirrors.** Not in this commit. Built in the next one: the entry after
  this.
- **14:49, Draw in the Jets.** A feature of the Jets print, which another session built that day; left to it.

## Fri 4 Dec 2026, his note of 14:45: a key for the marks of the group; seven notes of 15:02 to 15:40

(Gone over in session `b22b271c`, on the Intel: https://spacesheep.dev/sessions/claude-code/b22b271c-270e-565e-b3cf-941704594d93 .)

His note of 14:45, the tenth of the entry before this one, which that entry's commit left unbuilt:

> I think I should have an icon next to the patterns icon that allow me to turn, generators and mirrors on and off.
> And by default, when I switch to, jets, that gets turned off.

**Built** (README, "A key for the marks of the group").

- **The key.** In the bar under the picture, right after the prints' key: a mirror's line with a lens and a
  triangle, no word, 38 px. Off, it is faint and struck through. It stands wherever the prints' key stands.
- **What it hides.** The marks of the group: the lens, triangle, square, ring or dot at a point; a mirror's line
  and a crown's stretches of mirror; the dashed line of a glide or a crosscap; the dot at a point at infinity.
  The print stays, and so do the arcs between a polygon's corners, the funnels' cuffs, a strip's edges and all
  that the scissors show. What the scissors have chosen keeps its mark. A point whose mark is hidden still turns
  the pattern when pressed. (Until his notes of Mon 7 Dec 2026, 16:59 and 17:00: it turns nothing now.)
- **The Jets.** Their marks are hidden unless asked for. His choice there and his choice in the other prints are
  kept apart: the Jets come up bare whatever the key said elsewhere, and the print after them is as he left it.
- **The address.** `marks=0` or `marks=1`, only where the marks are not as the print has them.
- **The shared pane.** The commas of a closed hyperbolic surface are laid by the pane of Two features, two
  handles, which marked its own points and mirrors and could not leave them out. It has a new option,
  `model.bare`, off unless asked for; this page asks for it while the key is off. That page is built anew from
  the same files and is as it was.
- **Besides.** A key of the bar that is of no use (the prints' and the marks' on a bad orbifold) is greyed. The
  page's own "What is drawn" says what the key does.

Checked in headless Chrome on the mini: unit tests 493 of 493 (none new); `tools/check.mjs`, the new
section "his note of Fri 4 Dec 2026: the marks' key", 14 of 14 alone (its 13 checks and that no error was logged);
the checks that spell the bar's order say it with the key in it; the whole check, 893 of 907 (the 14 that fail
are not of this work and fail without it: thirteen of "sync mark", which fails as often on the commit before, and
one stale check of Fluid; README, "A key for the marks of the group", under "How it is checked"). Two features,
two handles: its 113 unit tests pass, and 34 pictures of its page before and after are the same but for 132 px at
the corners of two of its chips in one of them. The pictures were looked at: `3333`, `∗2223` with the scissors,
`∗632` and `∗532` with the key off; the commas of `3333` and `3∗4` in the pane, off and on; the Jets of `3333` as
they open and with the marks shown; the bar on a phone; the key enlarged, light and dark.

**His to judge:** the icon and its look while off; what counts as a mark (the arcs, the cuffs, a strip's edges
and the names stay); that what the scissors have chosen keeps its mark; that a hidden point still turns the
pattern; two choices, one for the Jets and one for the other prints, with Fluid among the others; the key out of
the Surface's bar, as the prints' key is; the word in the address.

**Not tried:** a real phone or tablet; Safari. How much faster a picture with no marks is drawn was not measured.

Seven notes that came while this was built, as he said them (a word that was heard wrong is set right in
brackets). **Nothing was built on them** in that session. (Built since, in session `af60e3f5`: 2, 3, 6 and 7,
in the entry "of the Jets that leave black" below.)

1. **15:02.** *"Now that the top, top bar is shorter, maybe I can move the icons from the top icons inside the
   visualizing view. I can move them, move them next to the selection bar"* Read as: the two keys at the page's
   top right (toy, and light or dark) moved down beside the field or into the bar under the picture. Which of the
   two he means is not said, and he says "maybe": left for his word.
2. **15:03.** *"the [238] Jets view, there's big black holes around generators. maybe they could be pointed so that
   there isn't a hole. So for instance, the generators three and two are fine, but the generator eight, [there's]
   a kind of a hole there"* The drawing of the Jets print, which another session built that day.
3. **15:05.** *"The two star two is a circle, so the jets are kind of low resolution. I think it can be improved"*
   The Jets print.
4. **15:06.** *"The two star two pebble layer looks a little weird. Isn't this supposed to be a surface of the
   bowl? when I'm scrolling, it seems like the pattern can't decide if it's a bowl or not"* The drawing of a
   print (Pebbles on the sphere), not the page's controls.
5. **15:10.** *"for the [frieze] patterns. right now this strip moves up and down, but maybe it should be fixed
   in one place and just left and right should be, enforced, and it should be fixed symmetrically in one place"*
   How a frieze is dragged, which is of the page's controls. Not in this commit.
6. **15:14.** *"The star [333] looks suspiciously symmetric. Yeah, maybe it's fine, but need to make sure that for
   the jets visualization that, things are offset when possible"* The Jets print.
7. **15:40.** *"I'm looking at [3333] group using jets, and, it seems like there is no blurring on scroll. So the
   motion blur needs to be present there."* The Jets print.

## Fri 4 Dec 2026, about 15:45, in the session, of the Jets that leave black; five of his notes of 14:49 to 17:03

> Redo the jets placement in Jets pattern of the Fenchel-Nielsen visualizer to ideally avoid any black space. So
> they should be aimed so that fluid eventually fills everything, if possible. Check this for all the famous
> orbifolds. Following this, go through suggestions in [my] notes like feedback for Fenchel nielsen (watch out for
> the ASR errors), and implement anything to do with the user interface.

(Session `af60e3f5`, on the Intel: https://spacesheep.dev/sessions/claude-code/af60e3f5-c3c5-5669-b4d3-cad8a60bb5f6 .
This entry is the first half of the ask, and five of his notes: four of the two ink prints and one of a first
frame. The second half, his notes of the page's controls, **was not built**: he stopped it before any was begun.
They are listed at the end, open.)

**Built** (README, "The Jets fill the surface"). It answers his notes of 15:03 (`238`: "big black holes around
generators ... the generator eight, [there's] a kind of a hole there") and of 15:14 (`∗333` "looks suspiciously
symmetric ... things are offset when possible"), which the entry before this one lists as not built.

- **No black is left.** Twenty seconds after a surface opens, 103 of the 105 pre-coded surfaces have no bare
  ground, and a minute after none has more than 0.4 % (`23f`). The first build had a tenth of the picture bare
  at the median after 20 s, and over a third on `ff`, `23f` and `∗632`.
- **Aim alone could not do it**: the ink faded; no stream comes onto a cone point or a corner of high order,
  however it is aimed (the hole at his order 8); a cusp and a flare run on for ever. So besides the new aim,
  **the ink no longer fades**, a **well** of ink stands on every cone point and corner and four up every cusp, and
  bare ground takes thin ink by a **seep**.
- **The aim:** the streams round a point of order *n* share their width, so the eight of an order 8 are thin; a
  nozzle stands off the lines a mirror could lie on; a corner's stands a quarter across its wedge, on the same
  hand at every corner, so a kaleidoscope has one current round it and no wedge is its own mirror image; a funnel
  has a second jet, out along its flare.
- **All 105 checked**, before and after, by one tool: after 20 s, a minute and (twelve of them) five minutes, by
  night; fifteen by day. Every slider of every one swept again with the wells: no jump.

**Built on five of his notes** (README, "The ink blurs as it scrolls; four more of his notes"), as he said them:

1. **15:40.** *"I'm looking at [3333] group using jets, and, it seems like there is no blurring on scroll. So the
   motion blur needs to be present there."* The fluid's picture has a shutter now: three to eight exposures of
   the ink between this frame's place and the last one's, in the Jets and in Fluid, on every geometry.
2. **15:05.** *"The two star two is a circle, so the jets are kind of low resolution. I think it can be
   improved"* A sphere's ink has twice the grid each way.
3. **14:49.** *"when I have the jets view, I should also have a way to turn on the drawing mode where I can draw
   on the jets"* The bar of Draw and Pan stands in the Jets, with Pan pressed as they open.
4. **17:03.** *"I just, pressed the play button on the [o] using the jets visualizer, and it's moving but very
   slowly. So it should maybe move twice as fast there"* Twice as fast on a flat surface in the Jets and in Fluid.
5. **16:58.** *"I just opened the star [732] and there are some uncomfortably bright white lines on the corners,
   on the sides of the disc ... And the rest is gray. But when I move once, everything becomes white. So there's
   a bug in the original placement coloring of those geodesics, which goes away once, once I start scrolling."*
   A fault of the first frame: the buffer the lines are put into lost what it held when it grew. Mended; a check
   fails on the page as it was and passes now.

Checked in headless Chrome on the mini: unit tests 516 of 516 (12 new: 8 of the jets and wells, 3 of the frame
before, 1 of the engine's two new passes); `tools/check.mjs`, 937 checks across 57 sections, 21 of them in
"Jets print" (15 before) and one new section for the kaleidoscope's first frame. Of the 937, 16 of frame
timing are not judged on the mini, and 919 of the other 921 pass. The two that fail are not of this work:

- one of "sync mark", "the note gives one count of skips": the check reads the count twice, and it had moved
  on between the two. Run alone on this same build it passed once and failed once; main's build passed it in
  its one run alone;
- the stale check of Fluid that the entry before this one names ("Fluid print falls back gracefully"), which
  fails the same way on main's build.

The sweep of the sliders: 265 sliders, 93,121 steps, no jump of a jet or a well. The sheets of pictures were
looked at: all 105 after a minute by night, fifteen by day, twelve after five minutes; the Jets with the bar on
a desk and on a phone; a drag with the shutter and without; `∗732` as it opens, before and now.

**His to judge** (README has the lists): the ink that never fades and the seep, which are not aim; the wells'
still discs up a cusp and on a point of high order; `∗333` keeping its turn by a third; `23f`'s creases and
`22f`'s olive; the fluid blurred on the sphere; the bar in the Jets' picture and the Jets opening in Pan; twice
as fast on a flat surface in ink only.

**Not tried:** a real iPad or phone; Safari's engine; a Windows card; what the shutter costs a phone's card. The
120 Hz run on the mini was skipped, at his word of 3 Dec.

**Not built: his notes of the page's controls.** At about 19:35, in the session, while the first half was being
checked:

> Don't finish implementing the things, yeah, just [leave] things in a nice state and wrap up. Don't start any
> new features based on the notes.

So none of these was begun, and they are open. As he said them (a word that was heard wrong is set right in
brackets), each with how it was read:

1. **15:02** (the first of the seven in the entry before this one). The keys at the page's top "inside the
   visualizing view ... next to the selection bar". Read as: the toy's key and the key of light and dark into the
   bar under the picture, after the ⓘ. He says "maybe".
2. **15:10** (the fifth of those seven). A frieze's strip "fixed symmetrically in one place", sliding left and
   right only. Read as: the strip's axis held through the middle of the picture.
3. **16:12.** *"I think I should use less, words and more icons. So for instance, the pattern and surface should
   also get some icons, representing the pattern and surface functionality."* Read as: the two tabs as icons,
   their words kept for a screen reader.
4. **16:13.** *"pages should have a question mark which, gives some background about what this represents"* A
   "?" that said how the page is used stood on 3 Dec, and he took it away; this one is asked for background, not
   for use. **Built that evening,** on his ask of about 20:20: the entry after this one.
5. **17:05.** *"The Voronoi chain mail, could just be called Voronoi"* The print's name in the list; `print=chain`
   would stay in an address.
6. **18:04.** *"if I start the play animation, that control should be sticky, so switching the visualization and
   other parameters should not turn it off. actually, maybe even, switching to different [orbifolds], should not
   turn it off. So it should be, yeah, it should be sticky in this way."* As the page is: another chart, print,
   slider or surface stops the slide, and so do a finger on the pattern, the round arrow and the scissors. Which
   of the last three should still stop it is his to say.
7. **18:13.** *"The about page should give maybe a personal touch. So it should give historical information why
   the [orbifold] was proposed, what's special about it, when somebody was first talking about it. So yeah, focus
   more on this human element rather than technical stuff, unless this technical stuff is a connection, a
   surprising connection between fields."* The ⓘ card ("About this surface") is technical now. The famous list
   (`docs/data/famous-orbifolds.json`) holds a history and a note of connections with its surfaces, which the
   page does not carry. **Built that evening,** on his ask of about 20:20: the entry after this one.
8. **18:16.** *"Looking at jets for the group [a torus] with a cusp, so it's O infinity. the default view, I think
   it's the [Klein] disk. It's a bit blurry. So rendering quality may need to be improved there"* Measured, not
   mended: on `o∞` one cell of the ink's grid is 2.5 pixels of a screen of two pixels to the point in the disc,
   and 5 in Klein's chart. A sphere's ink has the finer grid since this entry (note 2 above); a surface with a
   cusp has not.
9. **19:18.** *"I'm trying the half plane visualization for the [238], and the play button, it's a bit too fast.
   I could go, slower, at least 30% slower"* The slide's speed is one number, 0.45 of the surface's unit a
   second, whatever the chart (`page.js`, `PLAY.V`, `goSpeed`).

And two of the drawing of prints, of 12:41 and 12:44 that day, which no entry had, not built either:

- **12:41.** *"When I do the twist on the [2222] surface, there's kind of, the pattern flips around ... Is this
  necessary? Like, is there a way to avoid doing the flips? I'm trying it with, the fluid visualization, and I'm
  twisting it, and I'm seeing the fluid, flip ... Twist does the full turn. so, so right now there's two flips. Is
  it necessary to have two flips? Maybe I can do with one"*
- **12:44.** *"Maybe I can have some kind of adaptive rendering if I do it in half plane. right now, the
  simulations at the top of the plane are actually kind of, blurry. Maybe when I'm in that view, it can
  adaptively switch to better modeling of that, area of the plane somehow."* The same grid as note 8: one grid
  over the whole tile, and the half-plane draws a tile the larger the higher it stands.

Still open from the entries before: the weave of `∗2223` in one colour (14:19), Pebbles on the sphere `2∗2`
(15:06), the commas with their Voronoi outlines (Thu 3 Dec, 17:24). His question of 14:33 (two fingers that turn
the disc) is his own, left to him.

## Fri 4 Dec 2026, about 20:20, in the session, of the information cards

> Actually, you can continue updating the information cards. The information cards should say stuff about the
> Orbifold , the whole thing about cutting into parts, just basic information, and some historical information
> about who looked at it, when it appeared, how, why it's significant.

(Session `af60e3f5`, on the Intel: https://spacesheep.dev/sessions/claude-code/af60e3f5-c3c5-5669-b4d3-cad8a60bb5f6 .
It came three quarters of an hour after his word to stop, "Don't start any new features based on the notes", and
lifts that word for the cards alone. Nothing else of his notes was begun.)

**Built** (README, "The ⓘ tells a story"); **replaced** the next day by the entry after this one. It also answers two of his notes that the entry before this one lists
as not built: 16:13 (*"some background about what this represents"*) and 18:13 (*"historical information why the
[orbifold] was proposed, what's special about it, when somebody was first talking about it ... focus more on
this human element rather than technical stuff"*).

- **About the orbifold.** After what the surface is, the ⓘ's card tells **its story**: who looked at it, when,
  how, and why it matters. There are 99 stories, one for each surface of the famous list that the page
  opens. A surface that is not on the list has the story of its kind (six kinds). The same surface written
  another way has the same story.
- **About cutting into parts.** A line on the card, "Cutting into pairs of pants", opens three paragraphs: what
  the cut is and why its numbers are a Length and a Twist; Riemann, Fenchel and Nielsen, and the manuscript
  printed in 2003; Thurston, Wolpert and Mirzakhani.
- **About the word.** A second line, "Orbifolds, and who named them", opens two: what an orbifold is and how
  the signature lists it; Poincaré and Klein, Satake, and the vote in Thurston's course.
- **Kept:** his two rules of the card's words, nothing of the area and nothing of the scissors.

**Run on the mini** (headless Chrome, ten workers, other sessions' work running beside), on the build of the
commit: `node --test`, 522 of 522; the whole of `tools/check.mjs`, 953 checks in 58 sections, of which 934
pass, 17 are `n/a` there (checks of frame timing) and two fail, neither of this work ("Fluid print falls
back gracefully …", stale since `6a13ef20`; and a tap in the toy's first section, which passes three times of
three when its section is run alone). The new section, "the ⓘ tells a story": 16 of 16. README has the rest,
and a Fluid check that failed twice under the mini's load and is not mended.

**His to judge** (README has the list): the two accounts folded away, one press from sight; what he opened
staying open from surface to surface; the card's own notes, the technical part, left beside the stories;
fifteen stories that say "No one's name is on it"; my words and not the showcase's; the card scrolling within
itself where it lies over the picture, which in the toy on a phone hides its two lines until it is scrolled; no
"?" for his note of 16:13.

**Not tried:** a real phone or iPad; Safari's engine; a screen reader on the two lines. The 120 Hz run on the
mini was skipped, at his word of 3 Dec.

**Found on the way, not mended:** the famous list names `∗3333` "Escher Circle Limit IV (True Periodic)".
Dunham's paper of 2009, which it cites, says the outlines of that print have `4∗3`, the print itself only three
mirrors through its centre, and that he had "erroneously thought" it was `∗3333`. The two stories follow the
paper. The list is the showcase's.

**Not built, and not begun:** the rest of his notes of the page's controls, as the entry before this one lists
them (its first, second, third, fifth, sixth, eighth and ninth, and the two of 12:41 and 12:44).

**Five more of his notes, of 20:11 to 20:17 that evening.** They came after his word to stop and before his ask
of the cards. None was begun. As he said them (a word that was heard wrong is set right in brackets):

1. **20:11.** *"I'm looking at [238] [orbifold] and the jets visualization. There's still, big black holes. I'm
   wondering if it's possible to fill, that up, like pointing jets more towards the eight ... generator"* As
   built that evening, the picture of `238` had no bare ground twenty seconds after it opens, at a desk's size
   by night (README, "The Jets fill the surface"). What he looked at, on which device and how soon after it
   opened, is not known here; nothing was measured again.
2. **20:13, twice.** *"I think maybe I don't need the light-dark visualizer. I've been going on dark, so it can
   go away. Eventually toy will also go away"*, and then: *"Actually, Toy does nothing, so you can remove
   that"*. The two keys at the page's top right.
3. **20:14.** *"I started at, [star 642] and when I pressed play, it first did a, rotation, and then it started
   going down ... this is in the half plane visualization ... my canonical trajectory ideally should be synced
   with canonical view so that it starts going down right away. It doesn't have this first step of getting in
   there."* The half-plane's lead of the slide (README, "What the page plays, the day after").
4. **20:17.** His judgment of three choices that the entry before this one left to him:
   - the wells' still discs at a point of high order: *"what's the issue with the high order? Shouldn't it be
     possible to fix? I think it should be fixed if possible."*
   - the fluid blurred on the sphere: *"that's a very obvious optimization target. It should be sharp on a
     sphere."*
   - the bar of Draw and Pan: *"instead of the draw [pan] bar, I think maybe I should just have a single, small
     icon with a pencil. And when I select it, it lets me draw."*

## Fri 4 Dec 2026, 22:27 to 22:40, in the session, of the ⓘ's card: people, years, connections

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

Two more while it was being built, and one the next morning:

- **22:35.** *"By the way, I have another session writing "even more" sections
  (https://spacesheep.dev/sessions/antigravity/5f9cf025-ebe9-40ee-9ced-c23e56b8d86d), I think I should be done in
  an hour, so also check those sections for relevant information."*
- **22:40.** *"By the way, current information cards have information based on the earlier Fenchel-Nielsen about
  cutting into pairs of pants, but the focus has shifted. The Fenchel-Nielsen functionality is advanced, so it's
  hidden away, and instead they should have more generally available information there."*
- **Sat 5 Dec, morning**, after the agents that wrote and read the cards had stopped at a limit of use: *"I
  switched to opus, finish this task"*.

(Session `0509b394`, on the Intel.)

**Built** (README, "The ⓘ's card: people, years, connections"). It takes the place of the card of the entry before
this one, "The ⓘ tells a story", and of its 99 stories.

- **The ⓘ opens a sheet** over the page: from the foot of the screen on a phone, in the middle of the window on
  a wide screen. It is read by pressing: the people of a surface (each a page of everything they did on every
  card), its years (each opens a sentence or two), its connections to other fields (each field a page), its
  relatives (each their own card), its kind. Going about changes nothing on the page; only "Show … on the page"
  does.
- **116 cards**: every surface of the famous list (103), the eleven kinds a surface can be of (any other
  surface has its kind's card under its own head), and two accounts, of orbifolds and of pairs of pants. In all: 295 events, 265 connections in sixteen fields, 463 relatives, 274 people, 362 sources.
- **His word of 22:40**: nothing of the cutting while the scissors are off. With them on, the card of the
  surface on the page has a last part on how it comes apart, and the account of pairs of pants.
- **His word of 22:35**: the "Even more" sections, as they stood at 00:09 on 5 Dec (the other session's commit
  `961a0ab4`), were read for every card; 30 lines of the cards came from them, and 40 of their claims were found wrong.
- **Pictures**: drawn by the page, not by a model: the trays' signs of the famous list, the seven friezes'
  footprints, a sign for each field. No portraits: a person is a disc with two letters.
- **Kept:** his two rules of the card's words, nothing of the area and nothing of the scissors.

**Checked**: on the mini, `node --test` 620 of 620; the whole browser check, 965 checks in 60 sections: 948 pass, 16 are `n/a` there (frame timing), and one fails that main's own build fails there too (the sync mark's "what it kept of skips and slow frames is well formed"). The card's section: 25 of 25.

**Found wrong in the research** (`cards/ERRATA.md`): 66 claims of the list's texts and 40 of its Even more sections, each with the page that says
otherwise. The list itself was not changed: it is the showcase's.

**His to judge** (README has the list): a sheet over the page; no portraits and no pictures made by a model; six people, then
"+N"; sixteen fields; kinds read off the signature in a fixed order; dates as the sources give them; a surface with
no story of its own showing its kind's.

**Not tried:** a real phone or iPad; Safari's engine; a screen reader. The 120 Hz run on the mini was skipped, at
his word of 3 Dec.

**Not built, and not begun:** his notes of the page's controls that the entries before this one list as open
(among them 20:13's "Toy does nothing, so you can remove that"), at his word "Don't start any new features based on
the notes".

## Sat 5 Dec 2026, 08:59 to 09:23, in the session: his notes kept for Fable, the Jets' contrast, the heading

> I had another session do a lot of improvements, in particular, address some of the hi-q notes
> (https://spacesheep.dev/sessions/antigravity/a5729778-43f4-46d0-9f10-1c3d46044ff4), some were reserved
> specifically for Fable. Go over hi-q notes for improvements marked as feedback for Fenchel–Nielsen (under
> gyroscope, also mirrored in http://intel/gyroscope/recent-checkins.html), and implement anything UI-related.

(Session `cca6d512`, on the Intel: https://spacesheep.dev/sessions/claude-code/cca6d512-2c66-5f58-82ed-918c40e3b6f9 .
08:59. Two more asks came while it was being built, at 09:14 with a picture of the page's top left corner, and at
09:23.)

> Also, for the jet visualization, I found it more artistically pleasing when I had some black spots. The thing I
> asked Fable to refactor to cover no black spots because some of the black spots were static. There were some
> constant circles around some of the high-order generators, so Fable did that. But the downside is that when I'm
> using the jets pattern setting, there's less contrast, so find a way to improve contrast and keep it
> aesthetically pleasing. Maybe I need to add a control, like maybe I either need to alternate jets, or I need to
> have some jets emit black color. Another note: currently, the heading is offset, which is a little displeasing
> on the browser (picture attached)

> For jets, I like, in particular, the default style/intensity/contrast in
> https://paveldogreat.github.io/WebGL-Fluid-Simulation/, when I click, there are bright flashes of light, and then
> it fades out, so I want this kind of contrast. Current jets: things are kind of just static brightness. I need
> more contrast happening.

**Built** (README, "Flashes in the Jets; the heading over the picture; six of his notes").

- **The Jets come in flashes that fade.** The ink fades again (half of it is gone in two and a half seconds), so
  the ground goes dark where no stream has just been; every jet beats, each in its own time: as a beat begins it
  pushes more than twice as hard, its thread of ink is wider and the ink is nearly white, and it falls off until
  the next; the well on a cone point or a corner gives ink for a second in six and lets it fade, so there is no
  circle that stays. Measured on nine surfaces by night, from fifteen seconds in: 8 to 41 % of the picture dark and
  12 to 28 % bright, where the even look has none dark and 68 to 94 % bright. **The control** he thought of is a
  key beside the pencil, a disc half lit: pressed (as the Jets open) the flashes, not pressed the even ink of
  Fri 4 Dec that stays and fills the picture. An address says `jets=fill` for that one.
- **The heading stands over the picture.** With the scissors off the one picture is in the middle of a wide
  window, two thirds of it wide; the line of the rate, the title and the field stood at the page's left edge, 206
  px to the left of it on a window 1280 wide. They have the picture's width and place now, on every width.

**Built on six of his notes** (kept in gyroscope; the times are theirs):

1. **Fri 4 Dec, 20:13.** *"I think maybe I don't need the light dark visualizer. I've been going on dark, so it can
   go away. Eventually toy will also go away"* The sun and the moon left the title's row. The page is dark or
   light as the device is; a device on which the key had made it dark keeps it dark.
2. **Fri 4 Dec, 20:13.** *"Actually, Toy does nothing, so you can remove that"* The word left the title's row,
   and its paragraph left the notes. An address with `toy=1` (or `?toy`) still opens the page on one screen, as
   the links made before do; no device remembers it.
3. **Fri 4 Dec, 20:17 and 22:37.** *"instead of the [draw-pan] bar, I think maybe I should just have a single,
   small icon with a pencil. And when I select it, it lets me draw"*; *"it should just be a little draw icon which
   can be active or inactive. When it's active, I can draw with a pen, and if it's inactive ... it'll just
   [pan]"* One pencil at the bottom right of the picture, in Fluid and in the Jets, lit while it draws.
4. **Fri 4 Dec, 16:12.** *"I think I should use less ... words and more icons. So for instance, the pattern and
   surface should also get some icons"* The two tabs are a honeycomb and a ring.
5. **Sat 5 Dec, 08:56.** *"the top bar should also indicate which quality level ... I'm running currently"* The
   line ends `· high quality`, `· medium quality` or `· low quality`; its note says who chose the level.
6. **Sat 5 Dec, 09:05.** *"I have a pencil with hover, so if possible, it should detect the hover and ...
   incorporate it into the UI. So for instance, in the catalog browser, hovering over a button"* Under a pencil
   that hovers, the keys and the catalog's tiles look as they do under a mouse, and over the pictures a small ring
   stands under its tip.

**His to judge** (README has the reasons): the flashes as the way the Jets open, and their numbers; no jet emits
black and none alternates, his two other thoughts; by day the ink fades to white and no white is mixed in; the
page dark on a device that had chosen dark, where "it can go away" might mean follow the device everywhere; the
toy still reachable by an address; the words high, medium and low; the two icons of the tabs; the ring's sizes.

**Read and left**: his note of Sat 5 Dec, 09:03, *"I want to see if there is a way to drag with two fingers on the
pad to specify things"*, says neither what is to be specified nor on which picture. Two fingers on a Mac's
trackpad slide the pattern already, turn the figure, and move a Twist when the pointer is on its row. Listed in
the README under "Not built", with what it might mean.

**Checked**: on the mini, `node --test` 623 tests, 622 pass and the one that did not (a timer of 20 ms in
`test/vsync.test.js`, run while the browser check loaded the machine) passes when its file is run alone, 22 of 22;
the whole browser check, 989 checks in 63 sections: 971 pass, 17 are `n/a` there (frame timing), and one fails that main's own build fails there too (the sync mark's "what it kept of skips and slow frames is well formed"; it passes when its section is run by itself, as it did here in a run of the changed sections, 141 of 141).

**Not tried:** an Apple Pencil over a real iPad (the pen of the checks is Chrome's own); a real phone. The 120 Hz
run on the mini was skipped, at his word of 3 Dec.

**Open when this was pushed, and next in this session:** the rosette groups, his ask of 09:48 (*"add the rosette
groups ... support. Maybe it could just use the dot "." notation and also add the section in the catalog"*); his
note of 09:41 on the catalog (*"O ... should be one of the eight groups that I can choose from ... the star six
three two, uh, replace that with O"*); and his notes of the page that the entries before this one list as open,
where they are of what is seen and pressed: the cuffs shown while the scissors are on only (5 Dec, 00:02), two
fingers with the Option key to turn the pattern in Chrome (4 Dec, 23:02), the weave of `∗2223` in more colours
(4 Dec, 14:19), Pebbles on `2∗2` (4 Dec, 15:06).

## Sat 5 Dec 2026, about 10:45, in the session, with a picture of Pavel's fluid: bright dots besides the streams

> For inspiration, here's what it looks like if I use Pavel's app. So there's also some bright dots that are going
> in addition to just the regular streams.

(Session `cca6d512`, on the Intel: https://spacesheep.dev/sessions/claude-code/cca6d512-2c66-5f58-82ed-918c40e3b6f9 .
The picture: a navy ground, thin bright blue ink in whirls, small white dots scattered round the head of the
plume, a soft glow. It follows his two asks of 09:14 and 09:23 of the Jets' contrast, in the entry before this
one.)

**Built** (README, "Sparks in the Jets; the top line at its full size on a phone").

- **Sparks.** In a flash a jet throws off small bright dots: sixty a second at the peak of its beat, 34 to 43 in
  a beat, thrown along the stream and to its sides; after a quarter of a second each rides the flow as the ink
  does, twinkles, and is out in one to two seconds. A well throws a few, outwards. By night they are nearly
  white with a soft glow; by day they are drops of the jet's own ink. They are seen in every tile. They are dots
  drawn over the ink, not ink: nothing of them stays.
- **Where not:** in the even look; on a sphere; at the lowest level of quality (a step of the ink is a fifth
  dearer with them: 0.2 ms on the mini).

**Mended with it, from the build before** (the complaint: the other session's commit `dd11337c`, "lone failure
is pre-existing 360px top-line width check from 299f55d0"). On a phone 360 px wide, with a count of the screen's
own skips in the top line, the words "· high quality" made the line too long and all of it was set smaller; the
sync mark's check of the line's size failed for it on the M5, the one machine that judges it. The word "quality"
goes first now and the numbers keep their size; three checks that need no frame timing say so (the line painted
as it would stand, `fn.sync.paintAs`). The sync mark's own check stayed `n/a` in this session's two runs on the
M5, which went over ssh.

**His to judge** (README has the reasons): sparks whenever the Jets flash, with no key of their own; dots of their
own and not ink; their number, size and life; nearly white by night and ink by day; from the wells too; none at
the lowest level; the word "quality" leaving a narrow phone's line.

**Checked**: `node --test` 638 of 638, on the mini. `tools/check.mjs` on the mini, 1038 checks in 65 sections: 1021 pass, 16 `n/a` (frame timing), and one failed that main's build fails there too, the sync mark's "what it kept of skips and slow frames is well formed": the check did not know the monitor's second rule for a slow frame, and does now (its section: 45 of 45). On the M5 over ssh: four sections, 72 of 72, the checks of frame timing `n/a`.

**Not built:** sparks on a sphere and up a cusp; sparks kept through a slider on a hyperbolic surface; a glow
over all bright ink, as Pavel's has; sparks from the pencil; a key for them. **Not tried:** a real phone or the
iPad; the 120 Hz run on the mini, skipped at his word of 3 Dec.

**Still open in this session:** the rosette groups (09:48), his note of 09:41 on the catalog, and the notes of the
page listed at the end of the entry before this one.

## Sat 5 Dec 2026, 09:41 to 12:12, his notes of that morning: the keys' row, the whole screen, a funnel, gray lines

(Session `cca6d512`, on the Intel: https://spacesheep.dev/sessions/claude-code/cca6d512-2c66-5f58-82ed-918c40e3b6f9 .
Built on his ask of 08:59, two entries above: "Go over hi-q notes ... and implement anything UI-related". The
notes are kept in gyroscope. The times are theirs and the words are the transcript's, with a word in brackets
where it misheard one.)

**Built on nine of them** (README, "The keys in the field's row; the picture alone on the whole screen; up for
ever beside a funnel; nine of his notes").

1. **09:41.** *"in the catalog, uh, top-level selector, O ... should be one of the eight groups that I can choose
   from. So pick one of the groups and ... hide it ... away. ... actually, the star six three two, uh, replace
   that with O."* In the sheet of famous groups ○ stands in the wallpapers' bag where ∗632 stood. ∗632 is in the
   open bag as before.
2. **10:45.** *"For the jets, there is now a new control called contrast. I actually like the new one, the
   contrast. The new version should be on by default. Uh, actually, I can get rid of that control and just keep
   the new setting"* The key beside the pencil is gone, and the Jets flash. An address with `jets=fill` still
   opens the even look.
3. **10:46.** *"I can get rid of zip it up wording. Just the zipper icon is sufficient"* The key is its icon.
4. **10:52.** *"The play button looks larger than reload. They need to be the same size. Actually, both buttons
   need to be moved, uh, in line with the box, with the [orbifold] selector box. So all three buttons can be
   moved there. So that the top row in the half plane, the top, uh, row is unobstructed."* The chart's key, Play
   and the round arrow stand after the field, in its row, each a square as tall as the field (42 px under a
   pointer, 46 under a finger). Nothing lies on the top of the picture.
5. **10:53.** *"for the OF, Orbifold. If I keep scrolling up, I hit the funnel and make it so that the default
   orientation is made so that I keep scrolling up forever without hitting this funnel edge."* A surface with a
   funnel and no cusp opens standing on its shortest closed geodesic, upright, and the picture is kept on it: up
   goes on for ever, and so does down.
6. **11:09.** *"Get rid of the what is drawn text at the bottom. We don't have the toy button, but the main
   functionality... Yeah, the what is drawn isn't needed anymore"* The notes left the page, and with them the
   line of the ⓘ's card that opened them. Their words are kept in `WHAT-WAS-DRAWN.md`.
7. **11:10.** *"I should have a full screen button which just maximizes the current view to occupy the whole
   screen with, um, yeah, with no visible control, just the pattern. So keep whatever, well, and a way to get out
   of the full screen."* The last key of the field's row lays the picture over the whole screen. The way back:
   Esc, or the key that comes up at the top right on a tap or when a pointer moves.
8. **11:13 and 11:16.** *"The two star three two in half [plane] mode and jets pattern draws dashed line
   indicating light reflections, I guess, even when the generators are turned off. So make sure marks like this
   are only drawn when I turn on the generator visualization setting. It's a little button at the bottom."*;
   *"The dashed lines on jets view also appear for [frieze] groups. They should-- I'm not sure why they're there.
   They should only appear, uh, when the generators are turned on. When they're turned off, there's no point"* No
   line of the group is drawn while the marks are off: the arcs between a mirror's corners and a frieze's open
   edges go with them, and a frieze's tint with its edges.
9. **12:12.** *"for the Star 642 visualizer in half plane on our Pixel 10. The white lines that are drawn in the
   Voronoi visualization, they're a little too bright. I think both the regular and the motion blurred one should
   be more subdued gray type."* By night the mirrors' lines are a gray, `rgba(150, 160, 168, 0.62)` where they
   were `rgba(210, 222, 232, 0.8)`, at rest and in motion alike. The band they make at the foot of the half-plane
   reads 150 of 255 on the screen where it read 210.

**His to judge** (README has the reasons): the keys' size and order; the pattern's three keys put away while the
Surface is in front; the whole screen's way back (in sight for two and a half seconds, then on a tap or a
pointer's move, not on a drag), and the whole screen in no address; `jets=fill` kept in addresses; the notes kept
in a file and nowhere on the page; every surface with a funnel and no cusp opening on its closed geodesic, the
mirror ones with half-funnels too; an aimed disc moving by the half-plane's rule, and the rails; links with
`v=` made before this day landing elsewhere on a surface with a funnel; a frieze's tint going with the marks;
the gray, and that it is by night only.

**Read and left: eight notes of speed and of the picture in motion.** They are the field of the session that
works on the page's speed (its commit `4b9a5f2f` of that day names a ghosting metric, adaptive rest recovery
and the Jets' fidelity on a phone). None is touched here.

- **10:21.** *"I'm looking at very fast dragging of the spherical groups star four three two, and at sixty hertz
  I'm seeing ghosting. So the bright white lines, I'm seeing multiple copies of them. So I think the motion blur
  needs to be improved to account for that."*
- **10:42, 10:43.** *"I just opened, uh, the Two Star Two on my Pixel Ten and scrolling it, I'm seeing lots of
  skips, like fifty skips, even though it's rendering at low quality"*; *"This was ... scrolling using my finger
  ... scrolling by using play, there's also skips. So this is, uh, the default Voronoi, uh, pattern."*
- **11:03.** *"Maybe when I switch to half plane view, uh, it should, uh, have an adaptive viewer. Right now ...
  the top feels blurry ... I need to keep, um, end user pixel fidelity, so when, um, viewing in half plane, the
  top pixels maybe need to be rendered more accurately and the bottom less accurately."*
- **11:07.** *"I have a session doing the multiscale implementation of [Pavel's fluid]. Once it's done, maybe the
  multiscale lessons can be incorporated into the zoomed-in version. So I feel like I should be able to zoom in
  infinitely, and ... the turbulence structure remains fine when I zoom in."*
- **11:08.** *"I just started with, uh, star five five two in the half plane visualization on my phone, and it
  started in high quality, but then when I started scrolling diagonal, there were skips, and it went down to low.
  Uh, maybe it should be adaptive ... drop to low quality while moving. But then when I stop moving, it goes up
  to high quality again."*
- **11:17.** *"Looking at, uh, 632 jets on my phone, it looks kind of low quality. I think the rendering quality
  could be improved a lot there"*
- **11:20.** *"on my Pixel 10 for the star five three two group. Uh, in the pebbles visualization, when I scroll,
  there are both skips and, uh, ghosting. So maybe performance or motion blur can be improved for the pebbles.
  Actually, the same thing for Voronoi. ... rotating is actually quite low quality."*
- **11:23.** *"I want to develop a, uh, scrolling fidelity metric where you measure the ghosting ... right now I'm
  seeing when I have bright white lines, when I scroll fast, I see ghosting. Uh, and I think I need to first
  measure and then find a way to mitigate this."* (The gray of note 9 makes those lines less bright by night; it
  measures nothing and mends no ghosting.)

**Checked**: on the mini, `node --test` 652 of 652; the whole browser check, 1062 checks in 66 sections: 1045 pass, 16 are `n/a`
there (frame timing), and one failed, the toy's "a tap on a cone point of the figure lands on it", which nothing here
touches and which passed four times of four when its section was run by itself. The new section, 28 checks, passes
there and on the Intel.

**Not tried:** a real phone, the iPad, Safari; the browser's full screen on a real Android phone; the 120 Hz run
on the mini, skipped at his word of 3 Dec.

**Still open in this session:** the rosette groups, his ask of 09:48 (*"add the rosette groups ... support. Maybe
it could just use the dot "." notation and also add the section in the catalog"*; built since: the next entry); and
his older notes of what is seen and pressed: the cuffs shown while the scissors are on only (5 Dec, 00:02), two fingers with the Option
key to turn the pattern in Chrome (4 Dec, 23:02), the weave of `∗2223` in more colours (4 Dec, 14:19), Pebbles
on `2∗2` (4 Dec, 15:06).

## Sat 5 Dec 2026, 09:48, in the session: the rosette groups

(Session `cca6d512`, on the Intel: https://spacesheep.dev/sessions/claude-code/cca6d512-2c66-5f58-82ed-918c40e3b6f9 .)

His words, typed into the session while the morning's notes were being built:

> Also, add the rosette groups (https://en.wikipedia.org/wiki/List_of_planar_symmetry_groups) support. Maybe it
> could just use the dot "." notation and also add the section in the catalog. For the visualizations, feel free
> to omit the ones that don't make sense, but . (infinite eucledian) and the jets pattern is the most important
> visualizations

What was made of each part (README, "Rosettes: the groups that keep one point", has the reasons):

1. **"add the rosette groups ... support".** The groups of the plane that keep one point: `n•` (n turns), `∗n•`
   (n turns and n mirrors), `•` (the plane with no symmetry) and `∗•` (one mirror), for every order to 99. Each is
   flat and rigid: the plane about its point, a drag that slides it and keeps the point in sight, Play that turns
   it about the point, a 3D figure (a cone, a wedge, the plane, a half-plane), words under the picture and on
   the ⓘ's card. Nothing to cut and nothing to zip.
2. **"Maybe it could just use the dot "." notation".** It does: a signature that ends in a dot (or a bullet) is
   a rosette. `5.` `*5.` `.` `*.` `(12).`; the page writes `5•` `∗5•` `•` `∗•` `(12)•`; an address reads `#k=5.`.
   A lone `5` is still Thurston's teardrop, and now offers `5•` first. The gray examples of the empty field show
   one, so that the dot can be found: `23i, 33s, 5., o33` (the `5.` in the place of `2346`).
3. **"and also add the section in the catalog".** An eighth bag in the book, after the spheres: twelve rosettes,
   `n•` and `∗n•` for n from 1 to 6, on six trays by their turn. Each has a card of its own behind the ⓘ, and the
   kind has one: thirteen new cards. An AI agent wrote them from pages it opened (`cards/rosettes.checks.md` is
   its record, claim by claim); I read them again, and a second agent opened some twenty of the claims afresh
   (`cards/rosettes.review.md`). No person has read them.
4. **"feel free to omit the ones that don't make sense".** A rosette has three prints: the Jets, the Fluid and
   the Commas. The chainmail, the Weave, Kagome and Pebbles are left out: they are made of cells about many
   copies of a feature, or of bands along closed geodesics, and a rosette has one point and no closed geodesic.
5. **". (infinite eucledian)".** `.` alone opens the whole plane, with nothing on it: three jets in three
   colours, each blowing past the middle; in the Fluid, a plane to draw on.
6. **"the jets pattern is the most important".** A rosette opens in the Jets. The point's stream blows out and
   round; the dot, which is where the plane runs off to, has jets of its own that stand on a ring at the edge of
   sight and blow in, turned the other way, so that two colours meet and roll up between them. The picture has
   the rosette's symmetry and no more (measured). Where the fluid cannot carry the symmetries, beyond `(12)•` and
   `∗6•`, a rosette has its commas alone.

**His to judge** (README has the list with reasons): the dot only at the very end and only after one point; the
dot as a feature with its own colour and jets that blow in; one mirror standing upright; the fluid ending in a
soft edge a little beyond the picture; the limit of twelve symmetries; the Jets as the opening print and three
prints in all; no seep; Play as a turn; the fence at four fifths; the 3D figures; the catalog's section kept on
this page and not put into the showcase; the twelve chosen and the eight the bag shows; the rose colour and the
signs; a lone `5` offering `5•`; `5.` among the field's gray examples in the place of `2346`; the cards written by
an agent from sources and read again by agents, by no person yet.

**Checked.** On the mini: `node --test`, 675 of 675; the whole of `tools/check.mjs`, 1115 checks in 68 sections, 1098 of
the 1098 judged there pass and 17 are `n/a` (frame timing, which the mini's headless Chrome cannot be held to). The
section "the rosettes" has 22 checks, `test/rosettes.test.js` 15 tests. On the Intel: that section and the one on
the field's gray examples again, and the pictures and cards looked at on a desk and at a phone's width.

**Not tried:** a real phone, the iPad, Safari; the 120 Hz run on the mini, skipped at his word of 3 Dec.

**Still open in this session**, of what is seen and pressed. At about 16:27, while the rosettes were being
finished, he typed: *"Once. That's finished. Continue. Look at the hiq notes for the user interface suggestions,
and continue implementing them."* So these are next, each to have its own entry here when it is built.

- His notes of that afternoon (Sat 5 Dec; the transcripts are imperfect): the ⓘ's key jumping when the Surface
  takes the Pattern's place, where he wants it to stay in the bottom right corner (15:57); the catalog's sheet a
  little translucent, so that the surface a key opens can be seen behind it (15:36, correcting 15:32); sparks
  from the pencil's strokes in the Jets and the Fluid (15:35); the jets taking turns, there and not there or in
  black ink, out of step with one another (15:49); two fingers on a frieze sliding it along only, the strip kept
  in the middle (15:37); a layout for a screen lying on its side, the controls beside the picture, after `222f`
  on his iPad needed a scroll to reach the lower controls (16:22); the 3D Surface of `∗222`, which he thinks
  should be read again against the mathematics (16:25).
- Older: the cuffs shown while the scissors are on only, with a smooth change (5 Dec, 00:02); two fingers with
  the Option key turning the pattern in Chrome on a Mac (4 Dec, 23:02); the weave of `∗2223` in more colours
  (4 Dec, 14:19); Pebbles on the sphere `2∗2` (4 Dec, 15:06).
- Read and left to the other session, whose field they are (sharpness, measurement, a log): the Jets' pixels in
  the Klein view (15:15 and 15:45), `∗532`'s Jets beside the wallpapers' (15:38), the zoom of `3∗3` (15:39), a
  log of skips with the device's name (16:05).

## Sat 5 Dec 2026, 15:32 to 15:57, his notes with the page open: the ⓘ's corner, the catalog's pane seen through

(Session `cca6d512`, on the Intel: https://spacesheep.dev/sessions/claude-code/cca6d512-2c66-5f58-82ed-918c40e3b6f9 .
Spoken notes; there are two transcripts of each, which differ in small words. README, "The ⓘ in its corner; its
sheet seen through", has the reasons and the measures.)

1. **15:57.** *"When I switch between the surface and the orbit fold view, the pattern and the surface view, the
   information button jumps. Uh, I think the I button should remain in the bottom right corner"*
   → The ⓘ is the last key of the bar under the picture, and the scissors, which come with the Surface and go with
   it, stand before it. It had gone 44 px to the left on a desk, 43 px on a phone, at every tap on the Surface tab;
   it moves by 0.00 px now. The scissors were last since his note of Thu 3 Dec (*"The cut icon can move to the end
   in the bottom controls"*): they are last but one.
2. **15:32, and 15:36, which takes it back.** *"Looking at the catalog, I also need a way, um, as I'm browsing
   around to go back and enter, update that orbit fold in the original page"*; then *"I misunderstood, uh, when I
   navigate in the catalog, it already updates the one, but currently I don't see it. Can you make the catalog pane
   slightly translucent so I can see, uh, it being rendered underneath?"*
   → The ⓘ's sheet is a little translucent: its ground 78 % opaque by day and 74 % by night, the page round it
   dimmed by 16 % (it was 46 %), its words in their whole ink, nothing blurred. That sheet is where a surface is
   browsed to and then put up, by "Show ... on the page", with the sheet still open over the picture. The book of
   the famous ones goes away at a key and is as it was.

**His to judge** (README has the list): the scissors before the ⓘ; the ⓘ's sheet taken for "the catalog pane", and
not the book; how translucent; no blur; a card still read first and put up by its key, where his note has the
catalog updating the page as he navigates.

**Checked.** On the mini: `node --test`, 686 of 686; the whole of `tools/check.mjs`, 1125 checks in 69 sections, 1108 of the 1108 judged there pass and 17 are `n/a` (frame timing). The new section has 10
checks. On the Intel: that section, and the pictures looked at on a desk and a phone, by night and by day.

**Not tried:** a real phone, the iPad, Safari; the 120 Hz run on the mini, skipped at his word of 3 Dec.

**Built meanwhile by the other session** (its commit `e4b529c4`, pushed at 16:54, "Hi-Q Dec 5 non-UI pass"), which
took three notes this file had listed as still open here: sparks from the pencil's strokes in the Jets and the
Fluid (15:35), two fingers on a frieze (15:37), and jets that take turns with dark ink, out of step (15:49). They
are its work and are not described here; it took the notes of 15:15, 15:38, 15:39, 15:45 and 16:05 as well.

**Still open in this session**, of what is seen and pressed (the transcripts are imperfect):

- **15:14.** *"After the latest refactor, the, the, the layout selector is showing on iPad, but it's not fitting
  in on the phone. So there's only space for three buttons to make this, make the text box smaller"* (missed when
  the afternoon's notes were first read: it names no part of the page that the search knew).
- **16:22.** A layout for a screen lying on its side, the controls beside the picture: *"On the bottom, uh, looking
  at two two two F on my iPad, the bottom controls don't fit, so I need to scroll to get to them."*
- **16:25.** The 3D Surface of `∗222`: *"I think it's in a sphere, but the surface shows a triangular sheath, so
  maybe the surfaces need to be updated for the, for the spherical groups. Uh, double-check the math there."*
- **16:31.** *"Make the jets the default view, so when I open the app, it opens in jets right away. And also make
  it, uh, rearrange it so jets is at the top, and I can get rid of the, the other one because the, the flow. So
  just have the jet, the jets, uh, and get rid of flow link"*
- **16:45.** Two fingers in the drawing mode of the Jets: *"if I use two fingers, when I let go, I think the
  rolling should continue, uh, a little bit. The inertia should be on rolling. On the zooming, um, yeah, maybe no
  inertia on the zooming."*
- **16:59.** *"can you take some, uh, couple of nice animated, um, examples like two, six, infinity, um, being
  animated, the Poincaré disk, and, uh, turn it into video suitable for Twitter?"*
- **17:03.** *"For the rosette view, the dot should just be an infinite Euclidean plane, not a circle. Actually,
  maybe the other rosettes also don't need to be circles. They could be extended to be infinite planes"*
- Older: the cuffs shown while the scissors are on only, with a smooth change (5 Dec, 00:02); two fingers with the
  Option key turning the pattern in Chrome on a Mac (4 Dec, 23:02); the weave of `∗2223` in more colours (4 Dec,
  14:19); Pebbles on the sphere `2∗2` (4 Dec, 15:06).
- Read and left to the other session, whose field they are (sharpness, speed, the fluid itself): the turbulence
  at many scales still not seen when a wallpaper is zoomed (16:33); a stroke of the pencil too thick on `∗237`,
  filling its whole region (16:42); skips while `∗642` is scrolled on the iPad (16:49); the last stop of a spin
  of `532` too abrupt (16:55, 16:56); a black ball with a green one inside at the singular points of `26∞`
  (17:02).

## Sat 5 Dec 2026, 15:14, his note with the page open: the chart's key not fitting on the phone

(Session `cca6d512`, on the Intel. A spoken note; its transcripts agree but for small words. README, "Four keys
beside the field on a narrow phone".)

> After the latest refactor, the, the, the layout selector is showing on iPad, but it's not fitting in on the phone.
> So there's only space for three buttons to make this, make the text box smaller

→ The text box, the field of the signature, gives way to the keys beside it: it may be as narrow as 90 px (four
signs and the book) where it was held at 110 px. The chart's key, Play, the round arrow and the whole screen's key
stand beside it in one line on any screen from 314 px wide; the fourth had gone to a second line under 334 px.
From 360 px up nothing has changed.

**His to judge:** "the layout selector" taken to be the chart's key; 90 px as the least. **Not known here:** which
phone showed three keys and how wide its page is. At 360 to 448 px the row had room for four already; a display
size or a page zoom set larger makes a narrower page, and that is the case this answers.

**Checked.** On the mini: `node --test`, 686 of 686; the whole of `tools/check.mjs`, 1129 checks in 70 sections, 1114 of the 1114 judged there pass and 15 are `n/a` (frame timing). The new section has 4
checks. On the Intel: that section, and the row looked at, at 320 px.

**Not tried:** a real phone, the iPad, Safari; the 120 Hz run on the mini, skipped at his word of 3 Dec.

**Still open in this session:** the list of the entry before this one, less this note.

## Sat 5 Dec 2026, 16:31, his note with the page open: the Jets as the default view

(Session `cca6d512`, on the Intel. A spoken note; its two transcripts agree but for small words. README, "The page
opens in the Jets".)

> Make the jets the default view, so when I open the app, it opens in jets right away. And also make it, uh,
> rearrange it so jets is at the top, and I can get rid of the, the other one because the, the flow. So just have
> the jet, the jets, uh, and get rid of flow link

→ The page with no address opens in the Jets, and a surface typed or picked comes up in them until he chooses
another print. The list reads Jets, Voronoi, Commas, Weave, Kagome, Pebbles: the Jets at its head, and the Fluid
(as I take "the other one", "flow link") gone from it; an address that names the Fluid still shows it. An address
with no print in it still opens in the chainmail, as it did when it was written.

**His to judge:** an address with no print in it left in the chainmail (94 links of his own pages are such; a tab
left in the chainmail and reloaded stays in it), where the change of 30 Nov moved every such address to the new
print; "the other one" taken to be the Fluid, and the Fluid kept for an address that names it; a frieze typed or
picked in the Jets; the page opening without the marks, as the Jets have them; nothing run ahead, so the picture
fills in its first seconds; the simplified page left in the chainmail.

**Found on the way:** in a browser with no WebGL2 the page did not come up at all, since its first day: the
stand-in for a 3D stage that cannot draw had no `setTheme`. It has one, and the page opens there in the chainmail.

**Checked.** On the mini: `node --test`, 686 of 686; the whole of `tools/check.mjs`, 1141 checks in 71 sections, 1125 of the 1125 judged there pass and 16 are `n/a` (frame timing). The new section has 11
checks; fourteen older ones were brought to it, and two that a busy machine could fail were made to wait. On the
Intel: the new section, and the opening looked at by day and by night, on a desk and at a phone's width.

**Not tried:** a real phone, the iPad, Safari; the 120 Hz run on the mini, skipped at his word of 3 Dec.

**Still open in this session:** the rosettes as whole planes (17:03); room for a wide screen, the controls at the
side (16:22); the surface drawn for `∗222` (16:25); two fingers in the Jets' drawing coasting like one (16:45);
a video for Twitter (16:59); and the older four (the cuffs shown only with the scissors, 5 Dec 00:02; a two-finger
turn in Chrome on a Mac, 4 Dec 23:02; the weave of `∗2223` in more colours, 4 Dec 14:19; Pebbles on `2∗2`, 4 Dec
15:06). Left to the other session, as before: 16:33, 16:42, 16:49, 16:55 and 16:56, 17:02.

## Sat 5 Dec 2026, 17:03, his note with the page open: a rosette as a plane, not a circle

(Session `cca6d512`, on the Intel. A spoken note; its two transcripts agree but for small words. README, "A
rosette's picture is a plane, not a circle".)

> For the rosette view, the dot should just be an infinite Euclidean plane, not a circle. Actually, maybe the other
> rosettes also don't need to be circles. They could be extended to be infinite planes

→ In the Jets every rosette was a disc of ink in a dark square: its fluid is a round pool, and the picture showed
the pool whole. The picture is now fitted inside the pool by its corners (2.88 from the point, whatever its
shape), held inside it, and not zoomed out past it: ink runs to its edges and corners, on `•` and on the others,
on a desk, on a phone and on the whole of a screen. The plain plane's three jets were moved out so that their ink
goes across.

**The price:** the picture is magnified (1.23 times on a square picture, 1.5 on the whole of a tablet on its
side, 2.1 on the whole of a tall phone) and its ink is softer by as much; a drag at zoom 1 moves nothing (zoomed
in, it slides as far as the plane held goes); the pool's end cannot be seen by any zoom or slide.

**His to judge:** the note read as the Pattern's Jets and not as the Surface, whose figures (the disc of `•`, a
cone, a wedge) are as they were; the picture held, where a drag could have slid it and shown the pool's end; no
zooming out; the dot's jets on a ring at 1.6, the plain plane's moved out; the commas in the same frame.

**Checked.** On the mini: `node --test`, 687 of 687; the whole of `tools/check.mjs`, 1152 checks in 72 sections, 1135 of the 1135 judged there pass and 17 are `n/a` (frame timing). The new section has 10
checks, and the two checks of the hand on a rosette are three. On the Intel: the new section, and the pictures of
six rosettes looked at on a desk, at a phone's width and on the whole of a wide screen.

**Not tried:** a real phone, the iPad, Safari; the 120 Hz run on the mini, skipped at his word of 3 Dec.

**Still open in this session:** room for a wide screen, the controls at the side (16:22); the surface drawn for
`∗222` (16:25); two fingers in the Jets' drawing coasting like one (16:45); a video for Twitter (16:59); and the
older four (the cuffs shown only with the scissors, 5 Dec 00:02; a two-finger turn in Chrome on a Mac, 4 Dec
23:02; the weave of `∗2223` in more colours, 4 Dec 14:19; Pebbles on `2∗2`, 4 Dec 15:06). Left to the other
session, as before: 16:33, 16:42, 16:49, 16:55 and 16:56, 17:02.

## Sat 5 Dec 2026, 16:25, his note with the page open: `∗222` is in a sphere, and its surface shows a flat sheet

(Session `cca6d512`, on the Intel. A spoken note; its two transcripts agree but for small words. README, "The
sphere's mirror groups are drawn as pieces of the sphere".)

> the star two two two, I think it's in a sphere, but the surface shows a triangular sheath, so maybe the surfaces
> need to be updated for the spherical groups. Uh, double-check the math there.

→ The math: the page had the surface of every spherical group right as a surface (`∗222` is a disc whose edge is
a mirror with three corners of order 2). The figure was wrong in shape: that disc is a triangle with three right
angles, an eighth of the sphere, and it was drawn as a flat sheet. The Surface now draws the piece of the sphere
itself for the six kinds whose surface is a mirror polygon and nothing else: `∗` (half the sphere), `∗nn` (a
lune), `∗22n`, `∗332`, `∗432`, `∗532` (triangles). The line under the picture says what part of the sphere it
is: "A disc: an eighth of the sphere."

The other eight kinds are as they were, and stand for their surface: a ball with spikes for a sphere with cone
points (`nn`, `22n`, `332`, `432`, `532`), a plate with a spike (`n∗`, `2∗n`, `3∗2`), a crosscap (`×`, `n×`).
The README's section has the table, and what each would take.

**His to judge:** only the six made true; the piece alone, without the rest of its sphere; each enlarged to fill
the picture (so `∗532`, a hundred-and-twentieth of the sphere, is nearly flat); the lune turned so that both its
corners show, and the half sphere seen from a little under its edge so that its mirror shows whole; "an eighth of
the sphere" in the line under the picture, after his word of 3 Dec against areas there.

**Checked.** On the mini: `node --test`, 699 of 699; the whole of `tools/check.mjs`, 1171 checks in 73 sections, 1155 of the 1155 judged there pass and 16 are `n/a` (frame timing). The new test file has 12
tests and the new section 19 checks. On the Intel: the new section, and the pictures of ten of the groups looked
at on a desk and of `∗222` at a phone's width.

**Not tried:** a real phone, the iPad, Safari; the 120 Hz run on the mini, skipped at his word of 3 Dec.

**Still open in this session:** room for a wide screen, the controls at the side (16:22); two fingers in the
Jets' drawing coasting like one (16:45); a video for Twitter (16:59); and the older four (the cuffs shown only
with the scissors, 5 Dec 00:02; a two-finger turn in Chrome on a Mac, 4 Dec 23:02; the weave of `∗2223` in more
colours, 4 Dec 14:19; Pebbles on `2∗2`, 4 Dec 15:06). Left to the other session, as before: 16:33, 16:42, 16:49,
16:55 and 16:56, 17:02.

## Sat 5 Dec 2026, 17:19 to 17:30, four of his notes with the page open: the print that stays, a rosette's centre, the top line, the half-plane's speed

(Session `cca6d512`, on the Intel. Spoken notes; each has two transcripts, which agree but for small words. README,
"The print stays; a rosette keeps its centre; ⌘D puts the top line away; a slower half-plane".)

> (17:19) The rosette views, except for the dot, the, the center should stay in the center, so it shouldn't allow
> me to go, uh, to move the center. Also, I'm seeing this in the jets. I'm seeing, uh, some dots appear on the
> edges, so there's some kind of overload, overflow bug in the simulator

→ Every rosette but `•` keeps its point in the middle of the picture: a drag moves nothing, a pinch or the wheel
makes the picture larger about its centre, the slide that goes on turns it about its centre. `•` slides as it
did. The dots were sparks, the bright specks of that morning's ask, sitting on the dark ground outside the round
pool that the picture then showed whole; a spark is drawn wherever the flow takes it, and nothing overflowed.
Since his note of 17:03 was built (18:50) the pool's rim is out of the picture, and nothing was changed for this.

> (17:21) On the, uh, computer, the frames per second, you should be able to hide it using Command+D shortcut,
> this top line

→ ⌘D (Ctrl+D where there is no ⌘) puts the line away and brings it back. It takes no room while away, the count
goes on behind it, and the browser keeps it away for the next visit. The line's tooltip names the key.

> (17:25) I just switched to a different, uh, orbifold, and it used to have jet selected, but then it switched to
> Voronoi. There should be some persistence. So when I choose the pattern type, when I switch the orbifold, it
> reuses the same pattern type for the next one.

→ What he met, replayed on the build of 17:23: the page then opened in the chainmail; a rosette typed came up in
the Jets, having no chainmail, and the next surface typed (`∗642`) went back to the chainmail. The Jets became the
page's own print at 18:10 (his note of 16:31), and those steps keep them since. What was still wrong: a print
chosen from the list was lost by an address with no print in it, in the bar or by a link. Now every surface comes
up in the print he wants, however it comes; only an address that names a print shows another; and every address
the page writes names its print. An address with no print in it opens in the Jets, where my choice of that
afternoon had kept it in the chainmail. Six links of two other pages that stand by pictures of the chainmail
(Why Fenchel–Nielsen, Orbifold weaves in depth) name the chainmail now.

> (17:30) The half plane view I see at, uh, star six four two, uh, I think it could be... It's too fast. Needs to
> be maybe thirty percent slower.

→ The slide that goes on is 0.69 as fast in the half-plane as it was: 0.2025 units a second for 0.2925. The disc
is as it was.

**His to judge:** the print he chose coming back after a surface that cannot show it (Voronoi chosen, a rosette in
the Jets, the next surface in the chainmail again: his steps, but by his own choice), where the print last in
sight could stay instead; the print not kept between visits; the 88 links of the list of supported surfaces, which
name no print, opening in the Jets; every address longer by its print; `∗•` held with the others, though a slide
along its mirror would keep its symmetry; a drag on a rosette doing nothing, where it could turn it; the zoom
about the centre; the line staying away between visits with nothing on the page to say so; "too fast" read as the
slide that goes on and not the coast after a drag, and slowed for every surface in the half-plane.

**Found on the way:** the check "a tap on a cone point of the figure lands on it" failed in 2 of 19 whole runs
that day on the mini, reading the choice two frames after the tap; it waits for the choice now. Two of the 62
unit tests of Orbifold weaves in depth fail, and failed before this: they hold this page's Weave to the study's
numbers of 3 Dec, and the Weave has changed since.

**Checked.** On the mini: `node --test`, 699 of 699; the whole of `tools/check.mjs`, 1184 checks in 74 sections, 1167 of the 1167 judged there pass and 17 are `n/a` (frame timing). The new section has 14
checks, and twenty older ones that said the old rules say the new. On the Intel: the new section; his steps
replayed on the build of 17:23 and on this one; the tutorial's own check (34 of 34) and the study's (68 of 68).

**Not tried:** a real phone, the iPad, Safari (⌘D was pressed in Chrome only); the 120 Hz run on the mini, skipped
at his word of 3 Dec.

**Still open in this session:** room for a wide screen, the controls at the side (16:22; built, not yet shipped);
two fingers in the Jets' drawing coasting like one (16:45); specks that stay in the Jets (17:22); a video for
Twitter (16:59); and the older four (the cuffs shown only with the scissors, 5 Dec 00:02; a two-finger turn in
Chrome on a Mac, 4 Dec 23:02; the weave of `∗2223` in more colours, 4 Dec 14:19; Pebbles on `2∗2`, 4 Dec 15:06).
Not this session's: 17:17, a request to gyroscope's sessions (Orbifolds in the wild mirrored on GitHub Pages);
17:28, the half-plane's smoothness wanted everywhere, which is speed, the other session's work, as are 16:33,
16:42, 16:49, 16:55 and 16:56, 17:02.

## Sat 5 Dec 2026, 16:22, his note with the page open on the iPad: room for a screen on its side, the controls at the side

(Session `cca6d512`, on the Intel. A spoken note; its two transcripts agree but for small words. README, "A touch
screen on its side: the picture at the left, the rest in a column".)

> Feedback for Fenchel Nielsen. I need better support for, um, rectangular layouts. Maybe... So for rectangular
> layout, maybe there is a way to move, uh, the controls to the side so that the surface visualization maximizes
> the area. Right now, things don't fit in. On the bottom, uh, looking at two two two F on my iPad, the bottom
> controls don't fit, so I need to scroll to get to them. So some extra work needs to be done to improve user
> interface for horizontal layout.

→ On a touch screen on its side (at least five wide to four tall, and 640 px wide) the picture stands at the left
over the whole height of the screen, and everything else is one column at its right: the line of the rate, the
title, the field's row, the bar, the features and what the page says, the other picture, the cards. Nothing is
under the picture. His case, `222f` with the Surface in front and the scissors on, at an 11-inch tablet's size
(1194 × 760): the picture is 786 × 744 px where it was 767 × 493, everything is in sight, and the page is as tall
as the screen (it was 787 px). With more cards than the screen is tall the page scrolls for them and the picture
stays. A phone on its side has the same layout, with one picture at a time however wide the phone is.

**His to judge:** touch screens only (a screen under a mouse keeps the layout he looked at that morning); five to
four as the least shape that is "on its side"; the picture not square; the column 31% of the width, between 300
and 400 px; the title kept at the head of the column, on a phone too; Cut left on the picture at its lower left,
across the screen from the features' chips; the list of prints under the bar on a tablet and beside the column on
a phone; one picture at a time on a phone on its side though it is 900 px wide; the page scrolling for a tall
column, with the picture held.

**Found on the way:** a phone 900 px wide on its side was taken for a wide screen, and with the scissors on had
the second picture put into the page, 230 px tall on a screen of 430; it has one picture at a time now. Why the
controls did not fit on his iPad could not be measured here: in Chrome at 1194 × 760 they ended 8 px above the
foot of the screen. The picture's height was taken from `100vh`, which in Safari can be more than is in sight,
and the room kept under the picture allowed for one line of what the page says; the wide screen's own layout
takes the height in sight (`100dvh`) now where the browser tells it.

**Checked.** On the mini: `node --test`, 699 of 699; the whole of `tools/check.mjs`, 1202 checks in 75 sections, 1185 of the 1185 judged there pass and 17 are `n/a` (frame timing). The new section has 18
checks; no older check had to change, though thirteen of their touch screens are at a size that has this layout
now. On the Intel: the new section; pictures at four sizes; his case measured at five more tablet sizes, and on
the build of before.

**Not built:** the cards folded to a line each, as the toy has them, so that three cuts fit a tablet's column;
the same layout under a mouse; the column at the left.

**Not tried:** the iPad, a real phone, Safari: Chrome with touch at their sizes stood for them. The 120 Hz run on
the mini, skipped at his word of 3 Dec.

**Still open in this session:** two fingers in the Jets' drawing coasting like one (16:45); specks that stay in
the Jets (17:22); a video for Twitter (16:59); and the older four (the cuffs shown only with the scissors, 5 Dec
00:02; a two-finger turn in Chrome on a Mac, 4 Dec 23:02; the weave of `∗2223` in more colours, 4 Dec 14:19;
Pebbles on `2∗2`, 4 Dec 15:06).

## Sat 5 Dec 2026, 16:45, his note with the page open: two fingers in the Jets' drawing should coast as one finger does

(Session `cca6d512`, on the Intel. A spoken note; its two transcripts agree but for small words. README, "Two
fingers that let go: the picture runs on".)

> Feedback for Fenchel Nielsen. Um, when I use two fingers to navigate, um, it should be very similar. When I use
> two fingers to navigate in the drawing mode in JETS, it should behave identical to, or the inertia should be
> identical to using one finger in regular mode. So right now, in regular mode, I can draw with one finger, and
> when I release, it continues moving. Uh, I should be able to do the same thing in the drawing mode. Uh, if I use
> two fingers, when I let go, I think the rolling should continue, uh, a little bit. The inertia should be on
> rolling. On the zooming, um, yeah, maybe no inertia on the zooming.

→ Two fingers that let go while they slide leave the picture running on, at the speed it had under them, and it
slows as it does after one finger: the same least and greatest speed, the same half second to 1/e, none after a
rest of 70 ms, none where motion is to be reduced. Measured in Chrome with touch at 1194 × 760, on `3333` in the
Jets with the drawing on, from a hand at 0.54 px a millisecond: the picture goes on 1.491 after two fingers (260
px, in 1.65 s) where it went 0; after one finger with the pencil off it goes 1.47 to 1.49, in 1.83 s. A zoom or a
turn that is let go stays where it is: there is a run only if the point between the fingers slid half as far
again as the fingers parted or turned about it. It holds wherever two fingers slide a picture: every chart, the
flat pictures, the spheres, every print, and with the pencil off too; a frieze runs on along its strip only.

**His to judge:** the run in every print and with the pencil off, where he asked for the Jets' drawing; no
inertia on the turn either, where he named the zoom; half as far again as the line between a slide and a zoom or
a turn; 70 ms between the two lifts, after which the finger that is left counts as one finger (it leaves a run if
it lets go while it slides, none if it stood still); in the drawing one finger that comes down on the running
picture draws on it and does not stop it, as a pencil does over Play since that morning (two fingers stop it);
the run made with no filter, so it begins at the hand's speed and is over 0.2 s sooner than one finger's.

**Found on the way:** the two fingers' last move before a lift was never made (it was asked for after the lifted
finger had been forgotten): the picture stood a frame's worth of the fingers' way short of them, 6 to 11 px of
110 at that speed, and a turn or a zoom as much. It is made now. The page's count of how far a picture has gone
(`fn.trip()`) counted on the hyperbolic plane only; it counts on the flat pictures and the spheres too.

**Checked.** On the mini: `node --test`, 703 of 703; the whole of `tools/check.mjs`, 1226 checks in 76 sections, twice: the second time 1210 of the 1210 judged there pass and 16 are `n/a` (frame timing); the first time one check of the Fluid's taps failed (the other session's; its splotch 196.6 px where it is 88 to 90 in every other run; run alone four times more on this build it passed each time, at 88.7 px). The new section has 24
checks, with a hand that moves in real time and the page's own count of how far the picture went; on the build
that was live it fails 19 of them. No older check had to change. Four unit tests of the run on a clock of the
test's own; fifteen wrong versions of the gesture file each fail at least one of them.

**Not built:** inertia of a zoom or of a turn; one finger that stops the run in the drawing. The first finger of
two still begins a stroke before the second comes down (it ends as no tap, and draws only if it had moved by
then): it was so before, and the note does not speak of it.

**Not tried:** a real hand on the iPad or a phone, and Safari. A real hand's fingers slow before they lift and
leave a few milliseconds apart: whether 70 ms and the margin of half as far again suit it has not been seen. The
120 Hz run on the mini, skipped at his word of 3 Dec.

**Still open in this session:** specks that stay in the Jets (17:22); a video for Twitter (16:59); and the
older four (the cuffs shown only with the scissors, 5 Dec 00:02; a two-finger turn in Chrome on a Mac, 4 Dec
23:02; the weave of `∗2223` in more colours, 4 Dec 14:19; Pebbles on `2∗2`, 4 Dec 15:06).

## Sat 5 Dec 2026, 17:22, his note with the page open: shining specks that stay in the Jets

(Session `cca6d512`, on the Intel. A spoken note; its two transcripts agree but for small words. README, "Specks
afloat in the Jets". At about 22:12, while this was being built, he wrote in the session: *"Go through hi-q
suggestions and implement anything related to UI"*: the standing ask of 08:59 and of about 16:27, said again.)

> Feedback for Fenchel-Nielsen, uh, for the jets view, maybe there should be some shining pieces which are
> persistent. They're just, they're just affected by the turbulent flow, but they're like little solid specks
> which are floating in the liquid.

→ Specks float in the Jets: small solid dots, a warm white at night that glints now and then, which the flow
carries and nothing else moves. Five to a unit of the surface's area (21 on `3333`, 5 on `2222`, 48 at the most),
each a fifth of a nozzle across. One stays 28 to 52 s, goes out softly and comes up at another place. By day a
speck is a dark grain. Measured on `3333` in Chrome on the Intel: in a second and a half the middle speck goes
0.26 along the surface; with the jets shut and the flow died down none moves at all. A slider leaves each at its
place on the surface (the Length over its whole way and back in 101 moves, flow stilled: none laid again, the
farthest 4 · 10⁻⁶ from its place), and so do a drag and a zoom of the picture.

**His to judge:** five to a unit of area; a fifth of a nozzle across; forty seconds and then another place, where
he said "persistent" (one that stayed for ever was not tried); a warm white with a glint and a ring, a dark grain
by day; in the even look too; none at the lowest level of quality and none on a sphere.

**Found on the way:** every move of a slider on a hyperbolic surface began the sparks' row afresh (a spark lives
a second, so it did not show); the row is carried over now, each place brought onto the new piece of the surface.
On `22∞∞` at the short end of the Length slider the liquid by the root of a cusp surges when the slider moves,
and flung a speck there 0.6 to 0.8 in one move, in two sweeps of three: the flow's doing, as before. And the
first whole run on the mini failed one check of the new section (1226 of 1227): a speck just off the piece of
the surface came back at its grid cell's middle, as much as 0.065 from its place by the rim. A speck's own place
is brought onto the piece by the walls now.

**Checked.** On the mini: `node --test`, 705 of 705; the whole of `tools/check.mjs`, 1243 checks in 77
sections: 1228 of the 1228 judged there pass and 15 are `n/a` (frame timing). The new section has 17 checks; 6
of 6 wrong versions of the engine and the loop fail it in the browser, and nine of nine fail the two new unit
tests. One older check changed: the sparks' check that the layer goes dark puts the specks out first.

**Not built:** specks on a sphere; a control for them; specks that push the liquid or each other; specks in the
Fluid print.

**Not tried:** the iPad, a phone, Safari, a real screen: the pictures were looked at as stills from headless
Chrome on the Intel. The 120 Hz run on the mini, skipped at his word of 3 Dec.

**Still open in this session:** his note of 17:02 (the flat balls of black and green at the cusps of `26∞` in
the Jets); a video for Twitter (16:59); his note of 22:03 that evening (*"I'm looking at six four two ... and I'm
scrolling it and I'm seeing skips. So troubleshoot and fix it"*); and the older four (the cuffs
shown only with the scissors, 5 Dec 00:02; a two-finger turn in Chrome on a Mac, 4 Dec 23:02; the weave of
`∗2223` in more colours, 4 Dec 14:19; Pebbles on `2∗2`, 4 Dec 15:06).

## Sat 5 Dec 2026, 22:39, his note with the page open: a rosette under one finger

(Session `cca6d512`, on the Intel. A spoken note; its two transcripts agree but for "tight" and "tied". README, "A
rosette under one finger".)

> Feedback for Fenchel Nielsen and the rosette navigation: the single finger should still work right now, so it
> should basically fix location in the center, but I should be able to zoom out and move around. It's just tied
> to stay in the center, but I can zoom out and return.

→ A rosette zoomed in slides under one finger. Its centre is tied to the middle of the picture by the plane the
page holds for a rosette, 2.88 from the centre, and by nothing else: at zoom 1 the picture is all of that plane
and the centre stays in the middle, as his note of 17:19 asked; zoomed in there is room, and the picture goes as
far as the finger does until its far corner is at the edge of the plane; a fling stops there; zoomed out again
the centre comes back a part of the way at each step and is in the middle at zoom 1. A pinch is about the place
under the fingers again. From 17:19 until this note a rosette with a centre was held in the middle at every
zoom, and a finger moved nothing.

**His to judge:** at zoom 1 one finger still moves nothing ("the single finger should still work" is read as
sliding the picture where there is room; a finger that turns the rosette about its centre, as a hand turns a
wheel, is not built); the edge of the plane is a hard stop, with no give; a picture that was slid stays where it
was left; "zoom out and move around" is read as zooming in, and the plane held is still 2.88 from the centre.

→ **He judged it** (Sun 6 Dec 2026, 12:46: "still I can't zoom out and I can't drag it around"). The reading
was wrong on both counts. The entry of that note has what replaced it.

**Checked.** On the mini: `node --test`, 710 of 710 (five came with the other session's `f4f8e6e9`, which this
sits on); the whole of `tools/check.mjs`, 1252 checks in 78 sections:
1236 of the 1236 judged there pass and 16 are `n/a` (frame timing). The new section has 9 checks, with fingers
the browser makes on a phone and with the mouse on a desktop; four wrong versions of the hold fail the unit
test, and in the browser both fail it.

**Not built:** a finger that turns a rosette about its centre; a soft edge to the plane; more of the plane.

**Not tried:** a real hand, a phone, the iPad, Safari. The 120 Hz run on the mini, skipped at his word of 3 Dec.

**Still open in this session,** of his notes that are of the interface: 22:46 (the two-finger turn should run
on when the fingers let go); 22:22 (the Weave and the Kagome as one entry, called Weave, and fewer crossings of
one colour); 22:23 (a print in place of the commas: asymmetric, in the manner of the Kagome and the chainmail,
right in the dark and the light; "a couple of choices"); 22:54 (look over the Surface of a rosette: the cone,
the zip); a video for Twitter (16:59); and the older four (the cuffs shown only with the scissors, 5 Dec 00:02;
a two-finger turn in Chrome on a Mac, 4 Dec 23:02; the weave of `∗2223` in more colours, 4 Dec 14:19; Pebbles on
`2∗2`, 4 Dec 15:06). **The other session's,** by his word to it of 22:14 ("Go through hi-q notes and implement
anything not related to UI. especially performance based problems I reported"): 17:02 (the cusps of `26∞`, which
it has built: I had begun on it, and stopped when I read that) and 22:03 (the skips on `642`, which it is
measuring). Of his later notes, those of speed and of fidelity are its field too: 22:27 (skips on the iPad), 22:37
(the blur at the edges of a fast slide), 22:47 and 22:59 (a rosette's Jets too blurry), and 22:25 (the chainmail
that comes and goes at the corners under the Twist), which he called a performance task. Whether it has read the
notes he spoke after 22:14 is not known. The entry of 17:22 above lists 17:02 and 22:03 as open here: they are
not.

## Sat 5 Dec 2026, 22:46 to 23:25, four notes with the page open: the turn runs on, the marks' key stays, no "Drag to turn", a pen taps

(Session `cca6d512`, on the Intel. Spoken notes, each with two transcripts; where they differ both are given.
README, "The turn runs on; the marks' key stays; no "Drag to turn"; a pen taps".)

His note of 22:46:

> I just tried the two-finger, uh, rotation on the pattern view. It worked, but there was no inertia. I don't see
> inertia. And there was a similar pattern in a single finger scroll.

(The other transcript ends: "it worked, but the reverse inertia was the same inertia as with the single-fingered
scroll".)

→ Two fingers that let go while they turn leave the picture turning on, at the speed the hand had, slowing as a
slide's run does: a turn let go at 4.0 rad a second goes on 113° over 2.3 s. It turns about the place the hand
turned it about (the point between the fingers, or the finger that stayed while the other went round it), one
whole turn at the most. None after a hand that rested or went slowly, none where motion is to be reduced, none on
a frieze. A zoom that is let go stays, and a slide runs straight on, as since 16:45.

His note of 23:18 (its first issue):

> I just opened the star two two two, the Voronoi diagram. Uh, there's two issues. One, the generator, I can go to
> activate it automatically even though it was not active. So the generator should be sticky and shouldn't just
> turn on. The second one, uh, is, uh, looking at this, um, the mirrors should be drawn with a dashed line, but
> instead it looks like a, a single thick line going across the whole surface, maybe because the surface is
> considered to be very small. So maybe there's some kind of a scale issue. And the third one, uh, looking at the
> Voronoi choice for the star two two two two, there is obvious breaks in the Voronoi diagram. So that, uh, needs
> to be fixed.

→ The marks' key has one state, and it stays as he left it through every print and every surface. Nothing turns
the marks on but his press, or an address that says so. The Jets still turn them off where they come up (his word
of 4 Dec: "by default, when I switch to jets, that gets turned off"), picked from the list or brought by a
surface. Until now his choice was kept apart for the Jets and for the other prints, and the first print after
the Jets came up marked. **The second and third issues are not built:** see "Still open".

His note of 23:23:

> in the surface visualizer, uh, get rid of the drag to turn description. It's already obvious I should drag to
> turn.

→ The line on the Surface says "Tap features" while the scissors are on, and there is no line while they are
off.

His note of 23:25:

> When I click I to get information card, um, I should be able to get out of I by clicking outside with the pen.
> Right now, clicking outside with a finger on my iPad dismisses the information card, but clicking with a pen
> does not. So normalize more generally, the pen on an iPad should behave like largely, uh, like the finger

→ A pen's tap is a tap. On every key of the page, and on the ground round a sheet, a pen that goes up within 16
px of where it came down, within 0.8 s, has pressed it: the page makes the click itself, and drops the browser's
own if that comes too. On the pattern and on the Surface a pen's way is how far it is from where it came down, so
a tip that trembles has tapped and chooses a feature.

**His to judge:** the turn's reach (the slide's law: 229° a second goes on 113°), and that it is about the place
the motion left still; one state for the marks' key, so that a print picked after the Jets comes up bare, where
it came up marked, and the Jets turn the marks off also where a surface that is typed brings them; "Tap
features" kept while the scissors are on; the pen's numbers (16 px, 0.8 s; the browser's click dropped within
0.45 s and 28 px); the pen on the pictures, which is a guess at "largely like the finger".

**Checked.** On the mini, on top of the other session's commits `5af43633` and `7d046a6f`: `node --test`, 717 of
717; the whole of `tools/check.mjs`, 1278 checks in 80 sections: 1262 of the 1262 judged there pass and 16 are
`n/a` (frame timing). Two new sections (16 checks on the turn, with
fingers the browser makes; 9 on the pen, with a pen made in the page and one the browser makes), the marks' key
section rewritten for the new rule, and older checks that said the old rules changed with it (README lists them).
Wrong versions: Eighteen wrong versions of the code each fail at least one of them (two passed until the cases of fingers that all but touch and of reduced motion were added). In the browser: seventeen, each built and run against the section that should catch it (four of the marks' rule, seven of the pen, five of the turn, and the line "Drag to turn" put back): all seventeen fail.

**Not built:** a run from the trackpad's two-finger turn; inertia of a zoom; sliders, fields and lists under a
pen.

**Not tried:** a real hand, a real pencil, the iPad, a phone, Safari. The 120 Hz run on the mini, skipped at his
word of 3 Dec.

**Still open in this session,** of his notes that are of the interface: 22:22 (the Weave and the Kagome as one
entry, called Weave, and fewer crossings of one colour); 22:23 (a print in place of the commas: asymmetric, in
the manner of the Kagome and the chainmail, right in the dark and the light; "a couple of choices"); 22:54 (look
over the Surface of a rosette: the cone, the zip); 23:29 (Unfold in the Surface view, from The twist of o and The
Folding, with Cut moved to a lower corner); a video for Twitter (16:59); and the older three (the cuffs shown
only with the scissors, 5 Dec 00:02; a two-finger turn in Chrome on a Mac, 4 Dec 23:02; the weave of `∗2223` in
more colours, 4 Dec 14:19); and three of his notes of after 23:25: the ⓘ's card less translucent (23:40), a
better tip for a point at infinity on the 3D figure, `∗23∞` and everywhere (23:40), and, said again at 23:50,
the print in place of the commas, which the unfolding needs ("I really need a good pattern to replace comma,
because if I'm gonna introduce the unfolding, I wanna be able to match the unfolding to the pattern").
**Looked at, not mended, and claimed by neither session when this was written:** the second and third issues of
23:18 above (the mirrors as one thick line; breaks in the Voronoi diagram of `∗222`), his note of 23:22 ("I just
did 222 for the Voronoi, and there's an obvious break. I, uh, took a picture of it"), and of 23:23 on `222`
("the generator icons looks super tiny and blurry ... There's something wrong with the scale for the spherical
things"). All three are of the sphere's globe view, which is the other session's work, and they are not of the
interface. What was found, in headless Chrome on the Intel, with `k=222&print=chain` and `k=*222&print=chain`
opened at five commits and turned by a drag: the bands are whole at `0f8a3fc2` and broken at `88a60107` (the
other session's GPU pass for the sphere, Sat 5 Dec, 18:22) and at every commit since, in the same places as in
his two pictures of 23:20 and 23:21; the marks are a few pixels across, and a mirror is one thin solid line,
at every one of the five, back to the globe's first commit `0c76a9c5`. Stills: `~/drive.unsynced/artifacts/fn-hiq/sphere-breaks/`.
**The other session's,** by his words to it of 22:14 and after ("go through hi-q notes again
and implement anything not UI related and not fixed already"), as it listed them at 23:30: the Jets too fast on
a sphere (23:15, 23:18), a rosette's Jets too blurry (22:47, 22:59), the blur at the edges of a fast slide
(22:37), skips on `3333` (22:27), the corners under the Twist (22:25), Pebbles on `2∗2` (15:06, which the entry
above lists as open here: it is not), `∗∞∞∞` in the Klein disc (15:45). Its commit `5af43633` (Sun 6 Dec, 00:26)
answers the Jets' speed, the rosettes' and the Klein disc's blur, the blur of a fast slide, the skips and the
corners under the Twist; this entry's commit lies on top of it. Its field too, of his notes of after
23:25, which it had not listed when this was written: the Jets sharp on `2222` and blurred on `∗632`, `222∞` and
`o2`, with the specks too large there ("check the sizes, the scales, across all groups", 23:35, 23:44, 23:48,
23:53; the specks are this session's work of 17:22, and their size follows the fluid's scale, which is what he
asks to be made even), and a skip on each fast swipe of `∗642` in the half-plane (23:38).


## Sat 5 Dec 2026, 23:40: the ⓘ's sheet is a little too translucent

His note, spoken with the page open:

> Currently, the information card is translucent. Um, and I need this to make sure people know that when I'm
> clicking a new card, it changes the background, but it's a little too translucent. So make it, uh, make it less
> translucent.

→ The sheet's ground is 88 % opaque by night and 90 % by day (it was 74 % and 78 %, since his note of 15:36 that
afternoon), and its own cards 78 % and 80 % over that (60 % and 64 %). About an eighth of the picture comes
through where a quarter did: a surface put up from a card is still seen to go up behind the sheet, and the Jets'
streams no longer stand behind the words. README, "The ⓘ's sheet lets less through", has the measures.

**His to judge:** how much less (half); the cards in the same proportion; by day as by night.

**Found on the way, and mended in the same commit.** The first whole run of this change had one failure, in a
check of the two-finger run (16:45): a run 11.8 % too long, with ten browsers at work on the mini. The pair's
speed was read from marks told apart by the clock, and on a busy page a half-moved pair was read. The marks are
told apart by which finger moved now (README, "Two fingers on a busy page"). Not an ask of his.

**Checked.** The section of the ⓘ's sheet in `tools/check.mjs`, three checks more (13); five wrong versions, each
built and run against it, all fail. The pair's marks: one unit test more and one browser check more, with eight
and two wrong versions that all fail. On the mini, on top of the other session's commit `0d5a795e`:
`node --test`, 720 of 720; the whole of `tools/check.mjs`, 1282 checks in 80 sections: 1266 of the 1266
judged there pass and 16 are `n/a` (frame timing).

**Not tried:** his iPad, a phone in the hand. The 120 Hz run on the mini, skipped at his word of 3 Dec.

**Still open:** as the entry above lists it, less this note.

## Sat 5 Dec 2026, 22:22, his note with the page open: the Weave and the Kagome as one entry; and the weave of `∗2223` (Fri 4 Dec, 14:19)

His note of 22:22:

> I should merge the weave and Kagome [categories] together. When Kagome is available, just use that. Just call it
> weave. Um, when Kagome is available, use Kagome, and when it's grayed out, grayed out, use weave. And also maybe
> add some heuristic to make sure that weave doesn't have, um, too many, uh, stripes of the same color
> intersecting. Um, it's nicer when they are different colors.

(The word in brackets is my reading of a word the transcript did not catch.) And his note of Fri 4 Dec, 14:19
(the seventh of that afternoon's list above), open until now:

> the star 2223. if I turn on the weave, the weave is quite boring. Everything is the same color. I think I want
> this to be different colors.

→ The list has one entry for the two, "Weave", and five in all; nothing in it is grayed. Under it a surface is in
the Kagome weave where that can be drawn and in the Weave elsewhere, settled when the entry is pressed and when a
surface is typed or picked, never under a slider. An address still names either one and is shown as named.

→ The corners of a polygon of mirrors count among what a band parts: `∗2223` has a blue band and a purple band,
and so can be drawn as a Kagome weave, which is what "Weave" shows on it now. On a polygon a side between two
right angles is the band that parts its two corners from the rest, and has that colour. README, "One "Weave" in
the list; a polygon's corners are what its bands part", has the table and the reasons.

→ Of "maybe add some heuristic": the Kagome weave is that rule, and it is on three more of the book's surfaces
(`∗3333`, `∗22222`, `∗222222`) and every polygon tried. The Weave itself is not thinned.

**His to judge:** that a slider never switches the weave (a press does); that the Weave on a surface with a Kagome
weave is reached by its address only; that addresses keep both words; a side coloured on a polygon alone, between
right angles; the Weave not thinned; the three lines under the picture.

**Not built:** a colour for bands on a surface with cross-caps (`×××`, `23×`: gray, crossing); `2∗32` and
`22∗∞`, where two bands of one parting cross; a weave on a sphere that tells its bands apart. The page of his
study of the weaves is as it was.

**Checked.** Two sections more in `tools/check.mjs` (11 and 9 checks), sixteen wrong versions built and run, all
fail; four unit tests more, eleven wrong versions, all fail. The Weave by address on the book's 122 groups,
against the build before: 113 the same pixel for pixel, the others six rosettes in the Jets and the three
polygons. On the mini: `node --test`, 724 of 724; the whole of `tools/check.mjs`, 1296 checks in 82
sections: 1281 of the 1281 judged there pass and 15 are `n/a` (frame timing).

**Not tried:** his iPad, a phone in the hand. The 120 Hz run on the mini, skipped at his word of 3 Dec.

**Still open:** as the entry of 23:40 lists it, less these two notes.

## Sat 5 Dec 2026 (23:18–23:53) & Sun 6 Dec 2026 (00:09): sphere Voronoi breaks, dashed mirrors & icons, wallpaper/Klein scale & specks, and `*642` UHP swipe/click skips

Fixed all remaining non-UI issues from the late-evening Hi-Q notes:
- **Sphere Voronoi breaks (`222`, `*222`, `*432` — 23:18 #3, 23:22):** isolated `traceFacePoly` scratch buffers (`_fpPx/_fpPy/_fpPz/_fpD`) in `src/sphere-gl.js` so straddling segments (`emitClippedSeg` / `traceFaceSphereDisc`) no longer clobber `_wPx/_wPy/_wPz/_wNx` mid-ribbon; fixed improper-reflection (`det < 0`) vertex winding in `loadRibbonWorld` and non-interior segment skipping in `traceLoadedRibbon`.
- **Spherical mirrors & generator icons (`222`, `*222`, `*432` — 23:18 #2, 23:23):** moved spherical mirrors, glides, and crystallographic marks off the `512×512` cubemap onto native-DPR `#c2` vector overlay (`src/disc.js`, `src/sphere-draw.js`) with `[6, 4]` dashed mirrors (great-circle chord refinement on Globe, Stereographic, Peirce) and properly scaled Retina generator icons (keeping `0.0 ms` skip when `marks=0`).
- **Starting scale, Klein crispness & speck sizes (`*632` vs `2222`, `222∞`/`o2` Klein, low-order spheres — 23:35, 23:44, 23:48, 23:53):** added `disc.setCellScale(2 / sqrt(det))` for Euclidean wallpapers with torus area `> 4` (`*632` `det=24` matches `2222` `det=4`); lowered Klein adaptive `1024` dye / `224` sim threshold in `src/fluid-gl.js` (`maxH >= 0.36`, covering `222∞`, `o2`, `3333`, `23∞`); halved Klein hyperbolic speck radius in `src/fluid-loop.js` to offset Klein's `2×` center magnification; lifted spherical fluid sim resolution for `|G| >= 4` (`222`, `*222`, `2*2`, `332`) from `96/64` to `128/80` (`src/fluid-sphere-gl.js`).
- **`*642` UHP fast downward swipes & generator-click skips (23:38, Sun 6 Dec 00:09):** added read-only `tilesAroundPoint` (`src/tree.js`) + `playableNearH` (`src/pattern.js`) so hovering/clicking generators on stale/`onlyLines` scenes walks `< 180` local tiles (`< 0.1 ms`) instead of full UHP `ensureScene()`; added `uhpCull.marksOnly` (`src/pattern.js`, `src/page.js`) to prune sub-pixel UHP dust (`*642` `marks=1` `scene` max `18.2 -> 3.5 ms`, `1,098 -> 216` cones); pre-warmed `flowFluidHP` on the default framebuffer and pre-allocated full-size `shutSharpFbo`/`shutTmpFbo` at rest (`src/fluid-gl.js`, `fluid.render` max `5.7 -> 0.2 ms`).

**Checked:** `node --test` (727/727 pass, +3 new tests in `sphere-gl.test.js` and `uhp-cull.test.js`); `tools/check.mjs` (1282/1282 pass before rebase onto `1124bf25`); headless Chrome visual inspection (desktop + mobile 390×844) and `*642` UHP swipe + order-2 click measurements (`0` skips on both `marks=0` and `marks=1`).

## Sat 5 Dec 2026, 22:23, his note with the page open: a pattern to stand where the commas stood; and "a good pattern to replace comma" for the unfolding (23:50)

His note of 22:23:

> The commas doesn't look good because now I'm using black mode by default... It looks overly bright. So I wanna
> figure out some other pattern to use instead of commas and make it a [uniform setting] across by defaults,
> because right now the commas sometimes it's, there's blue commas and sometimes it's other commas. Make it in the
> style of, um, Kagome and [Voronoi]. But I want some interesting asymmetric pattern. So maybe give me, um, a
> couple of choices of the pattern that I use, uh, so that it should be something that allows me to use chirality,
> and it should also respect the dark and light theme.

(The words in brackets are my reading of words the transcript did not catch.) And his note of 23:50:

> I really need a good pattern to replace comma, because if I'm gonna introduce the unfolding, I wanna be able to
> match the unfolding to the pattern in the curve on the surface

→ Three prints stand in the list where "Commas" stood: **Scrolls**, **Pinwheels** and **Commas** (seven entries in
all). Each puts one figure round every feature, in the feature's colour with a dark edge, on the theme's ground,
dark by night and pale by day, as the Voronoi chainmail and the Kagome weave are painted. This page draws them
itself on every surface and in every chart, so the look is one everywhere. README, "Scrolls, Pinwheels, Commas:
one figure round every feature, the same on every surface", has the table and the reasons.

→ No figure has a mirror of its own, and round a point of order p stand p of it, exactly a p-th of a turn apart:
the print has the surface's symmetries and no others, so a mirror or a glide shows as figures of the other hand.
A figure is rigid and tied to its feature, which is what matching an unfolding to it needs.

→ Scrolls is the one that stands where the commas stood (a frieze from a print of cells, a rosette with no fluid).
An old address (`print=commas`) still shows the old commas, with "Commas" ticked; the surface after it has the
list's Commas.

→ Where two figures stood on each other as a surface opens (`o2` and six more), the figure of a handle's end is
slid along its waist to where it has room, and what still meets is made smaller.

**His to judge:** three entries for "a couple of choices" (those he does not want can leave the list); Scrolls as
the first; the list's "Commas" being the comma with an edge, the old commas by address only; the slide and the
smaller figures on seven surfaces; the pinwheel's proportions; a sphere keeping its commas' places (one figure
for every symmetry, blue, the mirror images orange).

**Not built:** a figure round every cone point of a sphere; a fit that follows the sliders; the pane's own commas
in the new look; the rim as bright in motion as at rest (in motion the small figures near the rim are bolder: the
old commas' too).

**Checked.** 13 unit tests and 45 wrong versions, all fail; one section more in `tools/check.mjs` (9 checks),
15 wrong versions of the page built and run against it: all 15 fail it (run before the rebase onto `700547a3`). Stills of 20 surfaces in each print, by night
and by day, a desk and a phone, looked over. On the mini, with the change of the next entry in the tree:
`node --test`, 740 of 740; the whole of `tools/check.mjs`, 1321 checks in 84 sections: 1305 of the 1305 judged
there pass and 16 are `n/a` (frame timing).

**Not tried:** his iPad, a phone in the hand. The 120 Hz run on the mini, skipped at his word of 3 Dec.

**Still open, of the interface:** his notes of 22:54 (the Surface of a rosette: the cone and the zip), 23:29 (an
Unfold in the Surface view), 23:40:55 (the tip of a point at infinity on the 3D figure), 16:59 (videos for
Twitter), and the older two (cuffs only while the scissors are on; a two-finger turn in Chrome on a Mac). **The
other session's, in its `700547a3`:** the sphere's globe (23:18, issues 2 and 3; 23:22; 23:23), the Jets' scale
and specks from group to group (23:35 to 23:53), the skips (23:38; Sun 6 Dec, 00:09).

## Sun 6 Dec 2026, 00:07, his note with the page open: the Cut button grayed out when no cuts are available

> When no cuts are, are available, the cut, uh, button should be grayed out.

→ On a surface where nothing can be cut as it stands, the Cut button is gray: one pair of pants (`237`, `o2`),
every piece a pair of pants already, a polygon of mirrors, a flat surface, a frieze, a rosette, a sphere. Where a
cut can be made it waits in the pale accent, as before, and is the accent itself once two features are chosen.
After the last cut it turns gray, and after a Join it waits again. README, "Cut is gray where no cut can be made".

**His to judge:** gray is for a surface on which nothing can be cut, and a button that only waits for two
features keeps the pale accent (if he meant every Cut that cannot be pressed: one line); the button is grayed, not
taken away.

**Checked.** One section more in `tools/check.mjs` (12 checks, by night and by day, a phone); 9 wrong versions
of the page built and run against it: 8 fail it; the ninth (a rigid surface asked for its pieces like any other) is no wrong version, for on 166 surfaces it marks the button as the page does: the test of the kind of surface only spares the asking. The whole run is the one of the entry above.

**Not tried:** his iPad, a phone in the hand.

## Sat 5 Dec 2026, 22:54, his note with the page open: the Surface of a rosette, the cone and the zip; "check if it's correct"

> Okay, I'm back for a functional new one. Uh, double-check the surface functionality for the Rosette symmetries:
> does it make sense to use the cone and the zipper tape? Also, I also need to check if it's correct.

→ **The cone and the wedge are right**, and nothing of them was changed: `n•` is drawn as the cone it is (half-angle
$a$ with $\sin a = 1/n$, the flat cone of angle a turn over $n$), `∗n•` as the flat wedge of $\pi/n$ between two
mirrors, `•` as the plane, `∗•` as the half-plane beside its mirror.

→ **"Zip it up" was not right, and is mended.** It gave every open end a rim of its own, also where a mirror runs
out to it. So a mirror rosette, which is one disc (a wedge, a half-plane), was zipped into a ball with two holes,
and the friezes `∗∞∞`, `2∗∞` and `∗22∞` likewise (three holes, two, two). Now such an end is a stretch of its
mirror's rim. A turn rosette `n•` is one wedge of the plane, a turn over $n$ wide, and one zip makes the cone (it
was a wedge, a band and three steps). Where nothing is zipped (`•`, `∗•`, `∗n•`, `∗∞∞`, `∗22∞`) there is no Zip
button. A flat surface's end is called an open end, no longer an open funnel.

→ **An audit of every surface**, made to answer "is it correct": the patch of each of the book's 122 surfaces,
glued, against the surface its signature writes. Ten were zipped into another surface (the six mirror rosettes of
the book, the three friezes, and `∗∞∞∞`, which was zipped into a sphere). All 122 agree now. Of 44 more that were
typed, 18 were wrong, all hyperbolic: a corner at infinity was no corner, the corners of two mirrors were put on
one, and the funnel of `f∗` and `f×` had no part. Mended too.

→ **The 3D figure of one frieze was wrong, and is mended.** The friezes are the rosettes' neighbours, so their
seven figures were looked at too. `2∗∞` was drawn with a square near end, a mirror across it and along one long
edge only. Its two long edges are one mirror, which runs round the near end, and that is drawn now: a round end,
the mirror all the way round it, the cone point at the middle of the round. The other six read right.

→ **Beside it:** the seven friezes have names of their own (the cylinder `∞∞` was "A sphere with two cusps."), and
with the scissors on the line "Tap features" is not on the figure where no cut can be made.

README, "A rosette's Surface: the cone is right, and Zip it up knows an open end".

**His to judge:** a turn rosette zipped from one wedge with no band; no Zip button where nothing is zipped; an end
on a mirror written as an open stretch of the mirror's rim; "open end"; the friezes' names; the tap line hidden
where no cut can be made (my addition to his note of 00:07); the hyperbolic cases and the figure of `2∗∞` mended
though his note was of the rosettes; that figure's round end.

**Found, not mended:** in the zip's picture an open stretch of rim and a mirror stretch are drawn alike, and the
wedge is a regular triangle whatever its angle.

**Checked.** Seven unit tests more and 54 wrong versions: all fail. One section more in `tools/check.mjs`
(12 checks) and 22 wrong versions of the page built and run against it: all fail. On the mini: `node --test`,
747 of 747; the whole of `tools/check.mjs`, 1333 checks in 85 sections: 1316 of the 1316 that are judged there pass, and 17 are `n/a`
(frame timing). Two whole runs earlier in the night, made before the figure of `2∗∞` was mended, each had one failure, in a check this change does not touch: the fluid of `o∗∞` under a twist (a pixel 57 off its mirror image, against a limit of 54), and a swipe that lost 10 frames of 151 where 6 are allowed. The swipe passes when its section runs alone, and neither came back in the runs after.

**Not tried:** his iPad, a phone in the hand. The 120 Hz run on the mini, skipped at his word of 3 Dec.

**Still open, of the interface:** his notes of 23:29 (an Unfold in the Surface view), 23:40:55 (the tip of a point
at infinity on the 3D figure), 16:59 (videos for Twitter), and the older two (cuffs only while the scissors are on;
a two-finger turn in Chrome on a Mac).

## Sat 5 Dec 2026, 23:29, his note with the page open: Unfold in the Surface view

> Feedback for Fenchel-Nielsen: I should incorporate the unfold functionality. So, in the surface view right now I
> have a— I have a cut button that should be moved in the lower corner, and in the upper right corner there should
> be an unfold button with an appropriate icon. And for that, make use of the previous unfolding functionality. So,
> for instance, the twist of O has a really nice unfolding, and generally there is the most up-to-date view is called
> the folding. So the folding has the unfolding for all the wallpaper group orb folds, so incorporate it into this
> app. So the upper left view, I should have an icon for unfold, and when I click it, it will just unfold, show how
> it unfolds and forms a tile. I just need to do unfolding, don't need to do the tiling, but maybe keep the coloring
> scheme of the folding page on spaceship. So for each of the wallpaper groups, I should be able to go in and ask to
> unfold to see how the surface turns into the tile. Yeah, maybe there should be a way to go next and do the tile.
> Yeah, so just give me some appropriate interface for this.

→ **Built** (Sun 6 Dec 2026). An Unfold button (a folded sheet) at the Surface's upper right on each of the
seventeen wallpaper groups; Zip it up moved to the lower left. A press opens a view over the whole screen on The
Folding's surface for that group, which unfolds by itself into its flat tile; a button then reads Tile and lays the
copies down into the pattern; Fold goes back. One scrubber surface — tile — pattern, The Folding's. The Folding's
colours and its Paisley print. The motion and the mesh are The Folding's own modules, bundled unchanged.

→ **His to judge:** "cut button" read as the Zip button (Cut is at the lower left since 3 Dec); a view over the
whole screen rather than an unfolding in place; it plays by itself once on opening; the Paisley print; the button on
the four kaleidoscopes, which have nothing to unfold; no sentence on the screen; the icon.

→ **Not built:** the tile at the shape the Length and Twist cards have set (it is The Folding's first cut at its
own shape); The Folding's other cuts and prints. README, "Unfold: a flat surface opens into its tile".

## Sun 6 Dec 2026, 06:56 and 07:00, his notes: the catalog's second level, from one kind to the next; no close button

> Feedback for Fenchel Nielsen. When looking at the catalog and going to the second level, I wanna be able to move
> between the cards. So like, when in frieze groups, I wanna go right to get the wallpaper groups or left to go to
> rosette groups. So yeah. I read through the groups in linear order and provide a navigation to go between them.
> The swipe should work on iPad, but also give a clickable UI element.

> Feedback for Fenchel Nielsen. Actually, I think I can have the, get rid of the close button and instead the
> interface. The left button and the right button in the catalog move between tiles, and then clicking outside of
> the card closes the card. This is for the catalog of groups thing.

→ **Built** (Sun 6 Dec 2026). Over an open bag two arrows stand where the cross stood: the kind before and the
next, in the list's order, gray at an end. A finger's sweep to the left or the right does the same. There is no
cross: a tap beside the card, or Escape, closes it. The friezes' bag opens now (it showed all its seven on the
first level and stayed shut), so the line has no gap. Page Down and Page Up step too.

→ **His to judge:** no cross on the first level either; the line does not wrap; the friezes' bag opens; the arrows
are plain chevrons. **Not built:** a sweep with the pencil or on a trackpad. README, "The catalog: from one kind to
the next; the pencil in the Jets".

## Sun 6 Dec 2026, 07:08, his note: the pencil's splotches in the Jets are too large

> Feedback for Fenchel Nielsen. I'm looking at four star two visualization. And when I edit the jets, the splotches
> I give are too large. Make them smaller, like maybe, maybe make them thirty percent smaller.

→ **Built** (Sun 6 Dec 2026). In the Jets the pencil paints 0.7 as wide as the Fluid print's brush, a stroke and a
tap alike, also where a bound sets the brush's width. On `4∗2`: 0.176 for 0.252. The Fluid print's brush is as it
was. README, the same section.

## Sun 6 Dec 2026, 06:55 and 06:58, his notes of skipped frames: left to the session that works on the frames

> I'm looking at Poincaré disc for star two three infinity on my iPad, and the scrolling is jerky. [...] need to do
> something about rendering to improve the finger scrolling. (06:55)

> I opened four star two using Pebbles visualization, and when I scroll, every time I scroll, there is a skip.
> (06:58)

→ **Not taken up here.** Both are of skipped frames, which the other session works on. Recorded so that they are
not lost. His note of 07:03 (ghost copies of the generator symbols on the Surface of `2222`) is open, next.

## Sun 6 Dec 2026, 07:03, his note: ghost copies of the generator symbols on the Surface

> Feedback for Fenchel Nielsen. In the surface view for 2222, I'm seeing ghosting for the generator symbols. So
> it's missing motion blur.

→ **Built** (Sun 6 Dec 2026). In a frame of the 3D figure that is smeared, each mark is drawn over the way it went
while the shutter was open: stretched along it and fainter by as much. A sharp frame has sharp marks. README, "The
marks on the 3D figure have its shutter".

→ **His to judge:** a streak, not several copies; a name is stretched with its mark.

## Sat 5 Dec 2026, 23:40, his note: the tip at infinity of `∗23∞` on the 3D figure

> Feedback for Fenchel Nielsen: the Star 2.3 Infinity. The 3D shape is kind of ugly, so I need a better rendering of
> the infinity tip, in this kind of shape. So update it everywhere else as well.

→ **Built** (Sun 6 Dec 2026). A corner at infinity of a plate ends in a horn: the two mirrors run on side by side
from an open mouth, ever nearer and thinner, to a hair, with the sheet between them curled into half a pipe. On
every plate with such a corner. README, "A corner at infinity ends in a horn".

→ **His to judge:** a horn that ends in a hair, not one that fades; its length.

## Sat 5 Dec 2026, 16:59, his note: a video for Twitter of animated examples in the Poincaré disc

> Feedback for Fenchel Nielsen: can you take some, couple of nice animated examples like two, six, infinity, being
> animated, the Poincaré disk, and turn it into video suitable for Twitter?

→ **Made** (Sun 6 Dec 2026): 27 s, 1080 px square, the Jets on `26∞`, `237` and `∗23∞`, each dragged slowly;
handed to him in the session, posted nowhere. The scripts are `tools/video/disc-film.mjs` and `film-encode.sh`.
README, "A video for Twitter: the Jets in the Poincaré disc".

→ **His to judge:** the three surfaces, the signature on the picture, the drag.

## Fri 4 Dec 2026, 23:02, and Sat 5 Dec 2026, 00:02, his notes: a turn in Chrome on a Mac; a handle's cuffs

> Request for Fenchel Nielsen. My two fingers rotation is still not working on my M5 Chrome. Ideally, I want to be
> able to rotate the pattern.

→ **What can be had, built** (Sun 6 Dec 2026). Chrome on a Mac tells a page nothing of a two-finger twist on a
trackpad, so that gesture cannot be made to work there. With Shift held, two fingers sliding over the pattern turn
it about the point under the pointer. README, "A handle's cuffs only with the scissors; Shift turns the pattern".

> Feedback for Fenchel Nielsen. I think the handles should only have cuff rotators only when cut mode is activated.
> When cut mode is not active, they should just be smooth handles. And when I press the cut mode, they should
> animate. They should smoothly go to what they currently are, which shows the handles.

→ **Built** (Sun 6 Dec 2026). A handle is a smooth tube until the scissors are on; then its cuffs come in 0.36 s,
and go again with the scissors. README, the same section.

## Sun 6 Dec 2026, 11:59 and 12:14, his notes: Unfold at the upper left; the catalog's left, Up, right

> Feedback for Fenchel Nielsen. The unfold button should be at the upper left in the surface visualizer

→ **Built** (Sun 6 Dec 2026). README, "Unfold at the Surface's upper left; in the catalog an arrow at each end and
Up in the middle".

> Feedback for Fenchel Nielsen in the catalog view. Once I select a category, the left, right should select. Yeah,
> I think it should be... There should be a left and right button and up in the middle, and the keyboard left to
> right actions should go between categories

→ **Built** (Sun 6 Dec 2026). The head of an open kind: an arrow at the left end, a round key Up in the middle, an
arrow at the right end. The keyboard's left and right arrows go between the kinds; up from the top line is the key
Up. README, the same section.

→ **His to judge:** Up as a chevron with no word; up from the top line going back to the kinds; Tab along a line.

## Sun 6 Dec 2026, 11:57, his note with the page open: the caps on the Surface of 22∞

> Feedback for Fenchel Nielsen testing. I'm looking at surface for the 22∞, and there's some caps, but they're
> overlapping the pillow, which looks unpleasant

→ **Built** (Sun 6 Dec 2026). The two cone points of `22∞` are the two ends of the seam its tube is pressed shut
along: the pillow's own corners. Each is that corner drawn out to a point in its feature's colour, one sheet with
the pillow. Each was a round spike of its own set on the corner, wider than the pillow is thick there. README, "The
cone points of 22∞ are the pillow's own corners".

→ **His to judge:** a flat point, not a round spike; its length; `2∗∞`'s spike, which stands on its sheet and was
left.

## Sun 6 Dec 2026, 12:54, his note with the page open: left and right through the famous orbifolds

> Feedback for Fenchel Nielsen. The left right arrow buttons should, uh, let me go to next previous, um, symmetry.
> Uh, yeah, maybe there should be a, a very faint user interface to go to next previous. Yeah, I'm not sure. Only
> if you can do it in a non-obtrusive fashion. But, um, the arrows left and right should, um, go to next or
> previous symmetries from the famous symmetries list

→ **Built** (Sun 6 Dec 2026). The keyboard's right arrow opens the next famous orbifold and the left one the one
before, in the catalog's order (122 surfaces, no going round), with no catalog opened. Two faint arrows at the end
of the title's line do the same for a pointer or a finger; the line is no taller for them. README, "The
keyboard's left and right arrows go through the famous orbifolds".

→ **His to judge:** with the keyboard on the picture or on the 3D figure the plain left and right no longer slide
or turn it (Shift and the arrow do); the book's order; where the two faint arrows stand (the title's row, which
his notes of 4 Dec had cleared) and how faint they are.

## Sun 6 Dec 2026, 13:03, his note with the page open: a jerk when a drag is let go on 22∞

> Feedback for Fenchel Nielsen. Looking at the 22∞ orbifold. When I drag and release, there is, uh, a little jerk,
> so it basically stops and then starts going again. So this jerk is kind of noticeable, so I need to get rid of it

→ **Built** (Sun 6 Dec 2026), on my reading of the cause. A picture let go ran on at the hand's mean speed over
its last 90 ms whenever the hand's last move was under 70 ms old: so it set out again under a hand that had slowed
to a stop, and under one that had stood a few frames. The run sets out now at the hand's speed at the end, less
the longer the hand had stood: none for a hand that slowed to a stop, none after 30 ms of standing beyond a step
of its moves. A hand that lets go as it moves throws the picture as before. The 3D figure, a finger and a pencil
go by the same rule. README, "A hand that slows to a stop, or stands, before it lets go no longer sends the
picture on".

→ **His to judge:** whether this is the jerk he saw (not tried under his hand); where the share ends.

## Sun 6 Dec 2026, 12:46, his note with the page open: the rosettes still cannot be zoomed out or dragged

> I'm looking at rosette visualizations, and, um, still I can't zoom out and I can't drag it around. Uh, I think I
> can zoom in. Uh, wait. I just dragged it. Yeah, on my laptop, something's wrong with functionality. So the
> rosettes need to be checked

→ **Built** (Sun 6 Dec 2026). Nothing was wrong with his laptop: what I built for his note of 22:39 the evening
before read "zoom out and move around" as zooming in. A rosette's picture was kept inside the round pool of its
fluid, so at zoom 1 a drag moved nothing, and it could not be zoomed out. Now the rosette's point is tied to the
middle of the picture by a leash of 2.304, the same at every zoom: a drag slides the picture at zoom 1 and at
every other zoom, a fling stops at the end of the leash, and Centre brings it back. The picture is zoomed out as
far as half size, where the whole pool is in it. Zoomed out, the Jets showed sparks laid beyond the pool, in the
corners of the fluid's square: they are gone. README, "A rosette slides under the hand at every zoom, and is
zoomed out to half size".

→ **His to judge:** the leash's length (at zoom 1 the point can go just past the picture's side); that nothing
springs back to the middle; the least zoom; and the price: zoomed out or slid, the pool's round end is seen,
which his note of 17:03 the day before did not want.

## Sun 6 Dec 2026, 12:53, his note with the page open: Play on the Peirce map of 532 distorts the picture

> I'm looking at five three two, and I'm looking at the Pierce Quincuncial projection. When I press play, it might
> not be working correctly. It distorts the image, whereas the other two projection, uh, things are moving around.
> So double-check that it's working. Like right now, when I press play, I see ... in the Jets, I see features
> merging with each other, which seems, uh, like this shouldn't happen

→ **Built** (Sun 6 Dec 2026). Nothing was drawn wrongly. Play turned the sphere, and this map covers the sphere
twice, with four points on the equator where the two sheets meet: a feature that comes to one is drawn twice
there, and the two run together as it passes. No turn of the sphere is a plain motion of that picture. On the
Peirce map Play now slides the map, to the left, as a finger does, and the sphere is not turned; the picture
comes round after 16.5 seconds. The globe and the stereographic chart turn as before. README, "On the Peirce map
Play slides the map; the sphere is not turned there".

→ **His to judge:** a slide in place of the turn; its direction and speed; that a tap on a generator's mark
still turns the sphere on this map.

## Sun 6 Dec 2026, 13:24, his note: `oof` is blurry in its default view and seems to have the wrong scale

> I'm looking at OOF view, and the default view is actually the animation is quite blurry and seems to have wrong
> scale. But yeah, it looks back in the default view. So either improve the rendering or change the, the default
> starting position for that shape when I switch to that shape

→ **Built** (Sun 6 Dec 2026), both remedies. *The starting position:* `oof` opened inside its first handle, with
the pair of pants its two handles and its funnel open from 2.15 away. It now opens on that middle pair (0.004
from the picture's middle), on the closed geodesic through it, and Play slides along that line. `ooff`, `ooof`
and `offf` open so too. *The rendering:* in the disc a piece that fills the disc is painted on 1024 cells and
not 512, as it already was in the half-plane. README, "`oof` opens on the pair of pants in the middle of its
tree, and is painted on a finer grid".

→ **His to judge:** the closed surfaces of three handles and more (`ooo`) still open as before, because the
shared pane's tile fails about their middle pair; the finer grid costs four times the cells on those surfaces
and is the other session's tuning; the jets' width is as it was.

## Sun 6 Dec 2026, 16:00, his note with the page open: keep the rosette's centre in the centre

> The rosette, uh, navigation improved, but I still want to keep the center in the center. So navigation gestures
> should work, but, uh, still have a rigid locking in the center, but we can rotate around that point still

→ **Built** (Sun 6 Dec 2026). The leash of the note of 12:46 is gone for every rosette but the plain plane `•`. A
rosette's point is in the middle of the picture, always. A slide of one finger, of the mouse, or of two fingers on
a trackpad turns the picture about the point, as far as the hand goes round it; two fingers turn it about the
point; every zoom is about the point; a finger that lets go as it goes round leaves it turning. Centre brings it
back at zoom 1, not turned. README, "A rosette is kept by its point in the middle of the picture, and the hand
turns it".

→ **His to judge:** that one finger's slide is made into the turn (the other reading: only two fingers turn it);
the grip near the point, 28 px; the share of a two-finger turn made off the point; and the price: zoomed in,
nothing but what is round the point can be seen.

## Sun 6 Dec 2026, 16:01, his note with the page open: Play should not stop when the picture is touched

> in the Rosetta you have to press play, but as soon as I touched it, the play stopped. I think, uh, the play
> should continue. It should not get interrupted by moving around

→ **Built** (Sun 6 Dec 2026), on every surface and not the rosettes alone. A finger, a mouse, a wheel or an arrow
key moves the picture and Play goes on; a tap made while it plays plays nothing. Play is stopped by its own key,
the round arrow, the scissors and a card's target, as before. README, "A hand on the pattern does not stop Play".

→ **His to judge:** that it holds on every surface (his note names the rosettes); what Play goes along after the
hand on the hyperbolic plane (the closed geodesic nearest the middle of the picture as the hand left it); that
the round arrow still stops it; that a tap on a generator's mark plays nothing while Play goes on. (The first he
judged on Mon 7 Dec 2026, 19:46: "I just zoomed in, zoomed out, and then changed directions. That was
unexpected." It goes on along the line it was on now.)

## Sun 6 Dec 2026, 16:09, his note with the page open: inertia for the zoom, and for the zoom with a turn

> Right now, the two-fingered rotation now has a nice inertia, but now also give a similar kind of nice inertia to
> zoom and maybe, uh, the zoom plus rotation. I should be able to do this, and, um, this kind of movement will have
> a bit of inertia. So zoom and-- rotate and zoom out. When I release the fingers, it'll contain-- continue
> rotating and zooming out for a bit.

→ **Built** (Sun 6 Dec 2026). Two fingers that let go while they part or close leave the picture growing or
shrinking on, at the rate it had, falling off by a quarter of a second; where they turned as well, the turn goes
on with it, about one place. His note of Sat 5 Dec, 16:45, had said "maybe no inertia on the zooming", and there
was none until now. README, "A zoom that two fingers let go runs on, and with a turn the two run on together".

→ **His to judge:** how long it runs (a quarter of a second, half of a turn's time); how far (at most twice the
size, or half); what counts as both a turn and a zoom (each at least half the other); and that a pinch on a
trackpad leaves no run.

## Sun 6 Dec 2026, 15:40 and 16:58, his notes with the page open: the cuts' tabs of one size; a cut that fits on the page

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

→ **Built** (Sun 6 Dec 2026). A cut's head is its number and a dot for each feature it goes round, in the
feature's colour; the names are what the head is called (a pointer held over it, a screen reader) and are on the
page nowhere else. Where the cuts are tabs they are all one size (64 px for up to four on a phone 448 px wide, 48
for six), the open one lit, its target and Join at the end of the tabs' line. An upright phone has the page on
one screen while its scissors are on: on 448 by 875 px the picture stays where it is and as large, and the open
cut's Length and Twist stand under the tabs with nothing to scroll. The sentences he named are gone: "Every piece
is a pair of pants", "Cut into pairs of pants: the lengths and twists on the cards are its Fenchel–Nielsen
coordinates", and the sentence after a cut that ended "The pattern has not moved". README, "The cuts are tabs of
one size, and a phone that cuts has one screen".

→ **His to judge:** that the phone changes its layout when the scissors are pressed (the other reading: fewer
words on the long page, which would still scroll); which features a head's dots show (one side, the smaller; a
waist's two ends; the other side where an earlier head has those dots; four at most); that the names are out of
sight altogether, and the kind's word (handle, mirror, funnel) with them; that a desk and an iPad keep the cards
one under another; that a phone on its side keeps its layout of Sat 5 Dec, the card a short scroll down.

## Sun 6 Dec 2026, 15:52 and 18:17, his notes with the page open: no Pinwheels

> Get rid of the pinwheels category. It's not that informative

> the pinwheel is useless. Get rid of the pinwheel control

→ **Built** (Sun 6 Dec 2026). Pinwheels is out of the list of prints, which has six entries: Jets, Voronoi,
Scrolls, Commas, Weave, Pebbles. The print is kept: an address that names it (`print=pinwheels`) still draws it,
and the list of that page then names it, as it does for Rings, Ripples and the Fluid. README, "Pinwheels is out
of the list of prints".

→ **His to judge:** that an old address still shows it (the other reading: the print removed outright, such an
address opening the Jets); and that "category" meant the print in the list: the catalog has no kind of that name.

## Sun 6 Dec 2026, 15:54 and 18:29, his notes with the page open: the top line must not jerk; a shorter quality

> the top line which gives the hertz and frames per second, um, I don't want it to jerk when it switches from
> sixty to one hundred and twenty hertz, so pad it properly so that they don't slide around. And also the
> quality, maybe, uh, shorten the quality indicator. Right now it says high, low, medium quality, and just writes
> it out in words. Maybe shorten, uh, shorten that part.

> The top bar, which has skips, pops, and soft, uh, add padding so that it's not jumping around. Uh, I don't want
> like, uh, if the skips increases, I don't want this to affect the text after. So pre-allocate some space, uh,
> for this stuff.

→ **Built** (Sun 6 Dec 2026). The rate, the Hertz, the count of skips and the count of pops each stand in a slot
three figures wide, the number at its right; "1 skip" and "1 pop" take the room of their plurals; sharp, soft and
blurry have the room of the widest. With 60 or 120 Hz, 9.5 or 120 frames a second, 9 or 999 skips, every other
part of the line is where it was to the pixel. The quality is two letters, `HQ`, `MQ`, `LQ`; the words are in the
line's note. README, "The top line keeps its places, and says the quality in two letters".

→ **His to judge:** the letters; three figures of room for each count, which shows as a gap before a small one
(`·   2 skips`); that a line too long for its screen gives up the word "sharp", then the counts' room, and only
then its size.

## Sun 6 Dec 2026, 17:09, typed: the new views' icons in the style of the hyperbolic ones

> Another session is adding views to Rosette, and Euclidean plane. But as Gemini, so Icons probably suck. Once
> those changes land, can you rework the icons to make it match the style of the view icons for the hyperbolic
> space? I mean, match the style.

→ **Built** (Sun 6 Dec 2026, after the views landed as the other session's `b98fce15`). Each flat chart's icon is
the chart's frame and one figure as that chart draws it, computed from the chart's geometry
(`tools/chart-icons.mjs`): a triangle for the flat plane; the rim and a triangle with sides that bulge outward
for the projective disc; a ball of three arcs through one point for the Riemann sphere; two circles and eight
spokes for a frieze's ring, two rails and three rungs for its strip; two uprights with two sagging rungs for a
rosette's log-polar strip. README, "The flat charts' icons, drawn as the hyperbolic ones are; a frieze opens in
its ring".

→ **His to judge:** the six figures (above all the bare triangle and the log-polar strip's rungs), and that a
frieze's flat strip has an icon of its own.

## Sun 6 Dec 2026, 19:38, his note with `22∞` open: no third view; the circular one first

> Feedback for Fenchel Nielsen. Um, this third, uh, kind of view, the triangular, is a little weird. Drop it. And
> secondly, make this origi-original circular one the default, and the strip should be the second view. This is
> for the two to infinity kind of things.

→ **Built** (Sun 6 Dec 2026). A frieze opens in its ring; one press of the key gives its flat strip, a second the
ring again; it has no sphere. Its address names a chart only for the strip (`chart=plane`), and an older address
of its sphere opens the ring. All seven friezes. README, the same section.

→ **Found on the way** (the ring had been the second view, and is the first now): Play slid the ring $8/\pi$
times as far as its slide said, so that one length of its line did not bring the picture back. Mended; the pace
is as it was.

→ **His to judge:** that "the circular one" is the ring and "the triangular" the sphere; that it holds for all
seven friezes; that an older address of a frieze with no chart named now opens the ring; that the simplified
page, which has no key for the chart, keeps the strip; Play's pace in the ring. **As it is, and not changed:**
in the ring the prints that stand still are drawn with no shutter, and a tap on a turning point plays its half
turn as a spiral.

## Sun 6 Dec 2026, about 12:30, typed: the Folding and Unfolding integrations in the style of the existing surfaces

> go over Hi-Q notes and implement UI suggestions. For the Folding/Unfolding integrations, try to match the style of
> existing surfaces. Maybe refactor the engine to give more surfaces an "unfold" option that's available from the
> webapp

→ **Built** (Sun 6 Dec 2026), the second sentence. Unfold's picture wears the look of the page's own Surface
figures: teal outside and sand inside with a quiet print, mirrors in the page's red, the page's own marks at the
cone points and corners in their features' colours, seams in colours no feature has. The Folding's renderer, which
another page shares, is not changed. (The first sentence: each Hi-Q note has an entry of its own.) README, "Unfold and
Zip it up play in the Surface's own box, with one strip of the page's keys and a question mark".

→ **Not built:** the third sentence, his "Maybe": more surfaces with an Unfold. What it would take, without
touching The Folding's modules, is written under "Not built" in that README section: a rosette's cone is the
nearest (its figure is already the cone, and a sector rolls up into it with no crease), a wedge is a kaleidoscope
with nothing to fold, and the friezes ask for folds of their own.

→ **His to judge:** the open tile of eleven of the seventeen is sand, the inside, because the seams open toward
the eye; the seams' eight colours; the marks, 20 px and in their features' colours, where the page's own marks are
gray; the print's tone.

## Sun 6 Dec 2026, 15:39, his note, spoken: Zip it up's interface, and a question mark that says what it does

> The zip it up interface needs to be improved. Maybe, uh, maybe give a small explanation of what I'm doing, but, uh,
> the interface doesn't look uniform with the rest of the application, so it needs to be redesigned. Maybe have a
> little question mark where people can click to figure out what the zip it up functionality actually doing.

→ **Built** (Sun 6 Dec 2026). Zip it up no longer covers the screen: it plays in the Surface's box, in place of
the figure, with one strip at the foot of the box made of the page's own keys (a key back, a rail with a stop for
each step in the colour of its pair, a key on, a small question mark). Its head, its title, "Start over" and its
Close key are gone; the zipper stays where it is, shows as pressed, and shuts the view. The question mark opens a
note in the box that says what the pieces are, what a zip-pair is in the book's own words (*The Symmetries of
Things*, pp. 93 and 97), what the keys and the rail do, and links to Classification of Surfaces. Unfold has the same
strip and a note of its own. README, "Unfold and Zip it up play in the Surface's own box, with one strip of the
page's keys and a question mark".

→ **His to judge:** no view over the screen at all, on a phone too; keys with pictures and no words ("Start
over" is Home, or the rail's left end); the note's wording and the two quotations; the count as small text over
the rail; on a phone an open note covers most of the picture; the zipper shown while its view is open on a surface
with nothing to zip.

## Sun 6 Dec 2026, 17:23, his note, spoken: fold and unfold in the same view, from the figure to the pillow, then the cut, then the tiling

> Right now when I do the cut, it kind of switches to a different view. I think it would be nicer if the fold unfold
> would actually stay in the same view, so maybe it would nicely transform from, uh, the sphere to the pillow and
> then do the cut and then do the tiling. So I wanna make this more intuitive

→ **Built** (Sun 6 Dec 2026). Unfold stays in the Surface's box and opens on the page's own figure, seen through
the Surface's own camera. The first leg is new: the figure becomes the folded sheet where it stands (2222, 333,
442 and 632 by a motion, each corner of the pillow from the tip of its spike; the four kaleidoscopes' plates
become their tiles corner on corner; the other nine by a cross-fade between two figures of one place, size and
turn). Then the seams open toward the eye, the sheet lies flat as the tile, and the copies make the pattern, the
frame widening with the place on the rail. Three places, surface — tile — pattern, on the same strip as Zip it
up's. One view at a time; the Pattern's tab and the scissors shut a view. Two faults of the page that the checks
found on the way are mended: an address read with a view open wrote, for a moment, an address without the view;
and a frame set at a stroke was drawn once with the shutter open across the whole way. README, "Unfold and Zip it
up play in the Surface's own box, with one strip of the page's keys and a question mark".

→ **His to judge:** nine surfaces only cross-fade; a kaleidoscope's first half is its plate becoming its tile;
the cut faces the eye the page opens with, not an eye that has turned the figure round; the tile and the pattern
are seen from the page's eye, about 21° off straight above; opening a view puts the scissors away; the plain
arrows step an open view and do not walk the famous orbifolds meanwhile; over the pattern the eye backs away at a
limited pace, ahead of the copies; the fades on shutting.

## Sun 6 Dec 2026, 18:40, his note with `238` open in the half-plane: Play turns the picture before it starts; it stops when the picture is turned

> for the two three eight on the half plane visualization. I pressed play and there's two things I don't like.
> First, it turned things ninety degrees before starting to play. And second, as soon as I turned things, it
> stopped. So the play should continue playing even if I interact with it

→ **Built** (Sun 6 Dec 2026). The first: in the half-plane Play takes the closed line that needs the least to
stand upright through the middle of the picture, where it took the shortest one, wherever that pointed. At `238`
the picture turns by 2.4° before the slide, where it turned by 66°; over the book's 67 hyperbolic groups by 3.0°
on average, where it was 42.8°, and by more than 45° on none, where it was 34. The second was mended in the
commit of 18:30, ten minutes before the note (his note of 16:01); his case, `238` in the half-plane turned under
Play, is checked now, by two fingers on a phone and by Shift and the trackpad on a computer. README, "In the
half-plane Play no longer swings the picture round before it starts".

→ **His to judge:** the line is longer (4.85 on average, where it was 2.15), so the picture comes round after 24
seconds on average, 51 at the most; a turn of a few degrees is left on 36 of the 67, and `o∞` and `ff∞` still
turn by more than 15°; what a turn weighs against a slide aside (a radian as much as 3 units); the disc is as it
was.

## Sun 6 Dec 2026, 22:03, his note with the friezes' bag open in the catalog: the two trays have the same icon

> Feedback for Fenchel Nielsen. Um, I'm looking at the expanded catalog section for the frieze groups, where I
> have all seven frieze groups in one plane, and the two groups, they have the same icon. Maybe create better
> icons. This is a UI suggestion.

→ **Built** (Sun 6 Dec 2026). The friezes had no board of their own, so their two trays were made up and both
stood under the nine dots. They are on a board now, sorted by their turn as the rosettes and the wallpapers are:
the four with no turn under the comma, the three with a half turn under the lens, the marks those two kinds have
for the same turns. README, "The friezes' two trays stand under the comma and the lens".

→ **His to judge:** nothing new was drawn (two rails with the mark between them were tried: the mark is smaller
there and the two signs harder to tell apart); each tray is two lines now, mirrors above, where it was one.

## Sun 6 Dec 2026, 22:19, his note with `2∗∞` open in its ring: under Play the ring turns too fast

> Feedback for Fenchel Nielsen: the rotation speed on the rosette is too fast for the 2-star infinity, and when
> I'm rotating automatically, make it rotate twice as slow.

→ **Built** (Mon 7 Dec 2026). Under Play a frieze's ring turns at half the pace it had: `2∗∞` as the page opens
it, in the Jets, by 25.8° a second where it was 51.6°, a whole turn in 14 seconds where it took 7. One number,
`PLAY.RING` in `src/play-controller.js`. README, "A frieze's ring turns half as fast under Play".

→ **His to judge:** halved in every print (the chainmail's ring now comes round in 28 seconds) and for all seven
friezes; the rosettes, which he may have meant too, are as they were.

## Sun 6 Dec 2026, 22:54, his note on his iPad: a question mark that says what the views are

> Maybe add a question mark to the UI, which tells me more about ... I basically wanna know about the different
> views. So put the question mark in the UI somewhere so that I can learn what the views are. 'Cause right now for
> wallpaper groups, there is now three different views, and I'm not sure what they are.

→ **Built** (Mon 7 Dec 2026). A question mark in the bar under the picture, after the marks' key. Its note lists the
views of the surface on the page in the order the key at the top goes through them, each with that key's
drawing, its name and what it shows; a row puts its view in front and the note stays. On his iPad on its side
the list stands beside the picture; on a phone it is a strip under the bar, and the page makes room for it.
What a view is was said only in the key's tooltip, which a touch screen never shows. README, "A question mark
says what the views are".

→ **His to judge:** where the question mark stands (the bar under the picture, not the top row); the fourteen
sentences, which are mine (the views' names are the key's); that a phone shows the words of one view at a time.

## Sun 6 Dec 2026, 16:48, his note: the field selects its text on a phone; a keypad of the orbifold's signs

> Couple of times, I clicked something, and it selected the text in the Orbifold editor and allowed me to do copy
> and cut. That's actually kinda distracting. ... maybe instead of a keyboard, it pops up a user interface which
> is a reduced keyboard. So on the computer, I can just enter using keys, but mobile, it pops up a selector where
> I can type with a new Orbifold keyboard using just the Orbifold-relevant symbols. Numbers, O, F, dot, and star.

→ **Built** (Mon 7 Dec 2026). On a touch screen the field selects nothing and brings no keyboard of the
system's. A tap in it opens the page's own pad across the foot of the screen: 2 to 9; o, f, ∗, •, ×, ∞ and
Delete; and a quieter row with the parentheses, 0 and 1, the bar, the system's keyboard and Done. The text is
dimmed as the field is entered and the first sign typed takes its place. On a desk nothing has changed. README,
"On a touch screen the signature is typed on the page's own pad".

→ **His to judge:** the dimmed text in place of the selection; three rows of keys; that the crosscap and ∞ have
keys though he did not name them; the pad in the column on his iPad on its side.

→ **Not tried:** his iPad and his phone in hand (whether Safari shows a caret in a field that asks for no
keyboard, and what a long press on the text still brings up, are the system's).

## Sun 6 Dec 2026, 15:59 and 16:10, his notes: swipe down to dismiss the catalog and the info cards

> Right now I can swipe left and swipe right on the cards in the catalog to go back and forward between
> categories. I also wanna be able to swipe down to dismiss it. Or swipe down to go up the category. And then in
> the next one, swipe down just dismisses it completely. Also in the top level catalog ... a little maybe downward
> arrow at the top of the card which will dismiss the catalog, and also the swipe down gesture will work there.

> for the information cards. I should be able to swipe down to dismiss it on my phone. ... Maybe find some area
> where I'm not reading, maybe on the sides of the screen when there's no text and decrease the opacity a little
> bit so it's more obvious that there's something happening behind.

→ **Built** (Mon 7 Dec 2026). A finger that pulls either sheet down takes it along; let go far enough, or with
a flick, an open bag goes up to the kinds, and the kinds' sheet and the info sheet are put away. A down arrow
stands at the head of the kinds. The info sheet's ground is half as strong at its two margins. README, "A pull
down puts the sheets away".

→ **His to judge:** how far a pull must go; the arrow's look; whether the margins are thin and wide enough to
show what moves behind (20 px a side on a phone).

→ **Not tried:** his phone and iPad in hand; Safari.

## Mon 7 Dec 2026, 11:29, his note: the question mark is the views' switcher; no view choice at the top

> I actually like the question mark button at the bottom. It should be the default switcher for the view. So you
> can just get rid of the view choice at the top and move it to the bottom ... just use the current functionality
> by the question mark button to select the view, and keep it at the bottom.

→ **Built** (Mon 7 Dec 2026). The key at the top that stepped through the views is gone; the question mark under
the picture, with its note, is where a view is chosen. README, "The views are chosen under the picture".

→ **His to judge:** that the key stays a question mark and does not show the view in front; its 38 px on a phone
(the old key was 46). (Judged by his note of 16:54 the same day: the key shows the view in front now.)

## Mon 7 Dec 2026, 10:46 and 11:40, his notes: Unfold's controls on the left, no reverse play; the key at the lower right

> The whole unfolding thing where the buttons are on two sides, it's too awkward ... I should simplify it to only
> have controls on the left. I already have a scrub bar. I don't need a reverse play button.

> can you move the unfold button to lower right so that I can [reach] it on the phone?

→ **Built** (Mon 7 Dec 2026). README, "Unfold: the key at the lower right, the strip's keys at the left".

→ **His to judge:** Zip it up's strip still has a key at each end of its rail.

## Mon 7 Dec 2026, 10:14 and 10:12, his notes: a mouse's wheel zooms; two fingers on the ring turn it like a drag

> If I'm using the mouse, the mouse button should zoom in and out. Right now it's scrolling up and down in the
> pattern view, but it should zoom in and out instead.

> In the circular view (2∗∞), I do a two-finger scroll ... it should behave similar to a three-dimensional shape.
> So on the right side of the page, it should scroll clockwise. On the left side, it should scroll
> counterclockwise ... similar to what happens if I hold one finger down and scroll.

→ **Built** (Mon 7 Dec 2026). README, "A mouse's wheel zooms; two fingers turn a frieze's ring by where the
pointer is".

→ **His to judge:** the Surface's figure zooms under a mouse's wheel too; the size of a notch. **Not tried with a
real mouse or trackpad.**

## Sun 6 Dec 2026, 16:19, and Mon 7 Dec, 14:29, his notes: the catalog's left and right are a sliding motion, with motion blur

> The swipe left and right, it should actually have a sliding motion with proper motion blur, because right now
> things just disappear and reappear, and I'm not sure if the left and right worked. So rebuild this animation to
> actually have a proper swiping motion.

> ... And also the left and right should be just moving, swiping animations.

→ **Built** (Mon 7 Dec 2026). README, "In the catalog a step to the next kind slides".

→ **Open:** his note of 16:22 (the page's own left and right arrows, and a sweep across the page's head, with the
same push).

## Sun 6 Dec 2026, 16:22, his note: the left and right at the top slide the whole picture; a swipe does the same

> Actually, at the top, I have the left and right buttons. Maybe the swipe motion should also work. I should be
> able to swipe left and go to the previous group. And also have this nice, smooth sliding motion which shows --
> which has the entire thing sliding to the next.

→ **Built** (Mon 7 Dec 2026). README, "The page's own arrows slide the picture; a sweep across the head steps
too".

→ **His to judge:** a sweep to the left goes to the next (his words say "previous"); the sweep is taken across
the head, not across the picture.

## Sun 6 Dec 2026, 18:41, his note: a way to set Play's trajectory and share it, encoded in the URL

> If somebody finds a good animation, they should be able to share it. And actually for the play, maybe add
> another interface, maybe like double click on the play button or long hold or something that's not obvious,
> which allows me to specify the play trajectory. So I want a way to give people a way to specify a nice
> trajectory and then share it with people. It should be encoded in the URL.

→ **Built** (Mon 7 Dec 2026). README, "Play's path: a pace, a direction, and a link to hand on".

→ **His to judge:** it opens by a long hold; a direction is offered on wallpapers only, along closed lines.

→ **Not built:** a trajectory of several legs; a dial on the disc or the sphere.

## Mon 7 Dec 2026, 14:15, his note: a fast swipe should count for more than a slow one

> When I do fast swipes on, um, uh, in the chats view, it should, um, use-- incorporate the speed of my swipe,
> not just the amount. Right now, swiping slowly and swiping quickly gets the same reaction, so I need something
> if, if I do a, a s-- a fast swipe, it actually respects the force with which I swipe things.

→ **Built** (Mon 7 Dec 2026). README, "The pencil: a stroke pushes by the hand's speed, and is a ribbon inside
each tile". He was on `∗×` in the Jets with the pencil on; "the chats view" is read as the Jets' view, the swipe
as a stroke of the pencil. The other session read it as a swipe that slides the picture and raised the top
speed of its coast (main, `3cc3f3b0`).

→ **His to judge:** the push runs from 0.4 to 4 times what it was, 1 at a width of the picture a second; the ink
does not change with the speed.

→ **Not tried:** his phone in hand.

## Mon 7 Dec 2026, 16:04, his note: painting 632 with a finger is way too thick

> I am, uh, modifying 632 by painting with a finger, and it's, it's way too thick. Something happened. Yeah,
> something changed, uh, where on my pixel it's now painting too thickly

→ **Built**, by two sessions (Mon 7 Dec 2026). `632` and the other wallpapers of high order have the other
session's bound (main, `9fc55716`); every other flat pattern, where one stroke flooded the tiles as well, has an
eighth of the tile's inradius. The same README section.

→ **Not found:** what changed. The builds of Sunday morning, this morning and this afternoon lay the same width
on `632`.

→ **His to judge:** how thin (1.5 px of radius on a phone as `632` opens, 3 to 4 px on `442`, `2222`, `∗×`);
two rules where one would do.

## Mon 7 Dec 2026, 16:54, his note: the views' key should show the view's own icon, not a question mark

> the question mark now is in charge of surfaces, but the icon is wrong. You should use the same icon you used
> for the surface selection before. Uh, so just reuse the icon. I think it, it reflects the current, the
> current, uh, thing. So it should be, uh, it should be used down there.

→ **Built** (Mon 7 Dec 2026). The key under the picture shows the drawing of the view in front, the one the key
at the top had. README, "The views' key, hidden marks, a frieze's dashes, and the torus that came up black".

→ **His to judge:** no question mark is left on the key; the drawing is 21 px.

## Mon 7 Dec 2026, 16:59 and 17:00, his notes: with the generators hidden, a click should not rotate the image

> When the generators are not showing, maybe I shouldn't have this rotational, uh, part

> When the generators are off the overlay, uh, I don't need to have the image rotate when I click on the
> generators

→ **Built** (Mon 7 Dec 2026). While the marks are hidden a tap on a point's place plays nothing. The same README
section. It reverses my choice of Fri 4 Dec, "a hidden point still turns the pattern".

→ **His to judge:** a cusp's slide round is off too; in the Jets, which open with the marks hidden, no turn can
be played until the marks are turned on.

## Mon 7 Dec 2026, 17:02, his note: what is the dashed line on a frieze's strip? It is not a generator

> in the film strip view for the [frieze] symmetries, I don't understand what this dashed line means. Does it
> need to be there? It's not a generator

→ **Built** (Mon 7 Dec 2026). The dashes were the band's two open edges. They are not drawn any more, on the
strip or on the ring. The same README section.

→ **His to judge:** the faint tint beyond the band stays with the marks.

## Mon 7 Dec 2026, 09:39 and 09:40, his notes: the torus came up black; a new surface should open at a default place

> I just opened the O animation, and the screen is rendered as black. Um, I don't know why that's the case. Uh,
> oh. Um, when I pressed reload, then it returned to a good location. So maybe when selecting surfaces, it, uh,
> should either... Yeah, it should remember. Yeah, it should just reset to, uh, when changing surface, it should
> just reload to a default location.

> I just selected O, um, and, uh, when I pressed play, everything disappeared. I was, uh, using, uh, Voronoi
> visualization

→ **Mended** (Mon 7 Dec 2026). A new surface did open at its first place; the picture was empty because a flat
pattern in motion was handed the half-plane the surface before it had stood in (`ff`), and was not drawn until
it rested. The same README section.

→ **His to judge:** Play still goes on over a change of surface.

## Mon 7 Dec 2026, 09:57, his note: "the three infinity surface ... just looks like three caps"

> The three infinity surface. Maybe I need a better, better indicator for infinity. It just looks like three caps

→ **Not built: asked.** His phone showed `∗∗∗` on the Surface tab as he spoke (three mirrors' rims, no point at
infinity), after `∗∞∞∞` on the Pattern tab. The figures of `∞∞∞` and `∗∞∞∞` end in three horns. Which surface he
meant, and what should tell a point at infinity, is his to say.

## Mon 7 Dec 2026, 14:29, his note: an animation to swipe down to the top card; left and right just moving

> When I'm looking at the catalog cards, there's a button to go up. Um, I should be able to have an animation
> where I swipe, swipe, swipe down to return to the top card. And also the left and right should be just moving,
> swiping animations.

→ **Built** (Mon 7 Dec 2026, evening). The step up to the kinds is one push: the bag's board goes down and out as
the kinds come in from above, by the key Up, the keyboard, and a pull down, where the board follows the finger and
the sheet stays. In a push nothing pops any more, across or up. README, "In the catalog the step up to the kinds
slides, and a push no longer pops".

→ **Found on the way.** His phone ran the build of 10:04 as he spoke, older than the pull down (12:44) and the
slide across (15:12): a reload shows both. And the slide across as shipped at 15:12 still made things disappear
and reappear (both boards popped while they slid), jumped by the finger's offset as the finger let go, and jumped
to its top where it was scrolled. All three are mended.

→ **His to judge:** while a finger holds the bag's board the kinds are not yet over it; the head changes at once;
going into a bag still pops; no pop at all in a push.

→ **Not built:** the kinds following the finger from above; a push down into a bag; a trackpad's swipe.

## Mon 7 Dec 2026, 19:46, his note: I just zoomed in, zoomed out, and then it changed directions

> The thing was rotating, but I just zoomed in, zoomed out, and then changed directions. That was unexpected.

(At `∗237` in the disc, the Jets, Play on.)

→ **Built** (Mon 7 Dec 2026, evening). In the disc and in Klein's disc the slide's line rides along with the
picture under a hand, and when the hand lets go the slide is on that line still, going the way it went: the
pattern's own closed line, found again. README, "Under a hand a slide that goes on stays on its line".

→ **Found on the way.** It was not the zoom. By the page's record two fingers slid 17 px before the pinch began,
and any slide by a hand made Play choose its line anew: at `∗237` another line, 52° off. A line chosen anew after
a slider went leftward whatever the picture was doing, and could turn the slide about; it keeps the sense now.

→ **His to judge:** how far a line may be carried before another is taken (1 from the middle, or 0.25 further
than it was); that a far carry brings the nearest line and does not bring the old one back; that the half-plane
is as it was.

→ **Not built:** the half-plane; a far line brought back.

## Mon 7 Dec 2026, 19:43 and 19:45, his notes: skips that are not counted, a blur that is called sharp

> There is obvious skips, but there is no skips being registered. (19:43, `∗642` in the disc, the Jets, Play.)

> Things are super blurry, but the diagnostics are saying things are sharp. (19:45, `2∗2` on the globe, the Jets,
> Play.)

→ **Not mine.** Both are about what the page measures of itself (the count of skipped frames, the measure of
sharpness), not about its interface: left to the other session, at his word of that afternoon ("Scan voice notes
for any suggestions to user interface and implement. Just follow the user interface.").

## Mon 7 Dec 2026, 20:54, in the session: take another pass over the app and apply UI polish

> take another pass over the app and apply UI polish

(Where he said it: this session, `cca6d512`, on the evening the slide that stays on its line shipped.)

Read as: look over the whole Fenchel–Nielsen page as it stands and mend what is rough in its interface; no new
feature.

→ **Built** (Mon 7 Dec 2026, night). 120 stills of the page were looked over, and six things mended, all in
`src/page.css`: on a phone on its side with the scissors on the ⓘ was cut off at the screen's edge; the line
that says why a text is refused pushed the picture down, and comes up over the page now; a slider's ring under
the keyboard is round and within its box; the sheet's grip, its facts' pills in the light look, and the ⓘ that
stayed lit under it; the line "Tap features" lay over a name on the small figure; a sliver of the pencil showed
beside the list of prints. README, "A pass over the page for polish".

→ **His to judge:** the line under the field lies over the top of the picture while it is up; the ⓘ is not lit
under its sheet; the line on the small figure stands in the corner; on a phone on its side the tabs and the keys
narrow while the scissors are on.

→ **Looked at and left:** the whole-window key steps left on the Surface tab; the keys do not fade.

## Mon 7 Dec 2026, 21:16, his note with the page open: the Spacesheep copy should be dark

(Session `cca6d512`, on the Intel. A spoken note. README, "In a viewer's frame the page starts dark".)

> the spaceship version is deployed in light mode, but it should be dark mode. Make this in dark mode by default
> to match the groups. Well, to match the GitHub deployed pages

("Spaceship" is Spacesheep.) Read as: the copy of the page on Spacesheep is to be dark from the start, as the copy
on GitHub Pages is on his devices.

→ **Built** (Mon 7 Dec 2026, night). Measured first: the Spacesheep copy followed the device, as the GitHub copy
does; on a device set to light the GitHub copy is dark only where the old sun-and-moon key's choice is kept, and
the frame, at another site, has none. Inside a frame of another site's page the page is now dark from the start,
at every start, with nothing kept. By itself, and in a frame of its own site, it follows the device as before.

→ **His to judge:** by itself the page still follows the device (on a device set to light with nothing kept, the
GitHub copy is light: dark everywhere would be one line, and would leave the light look with no way in); in a
light viewer on such a device it is a dark page in a light frame; the light ground shows for a moment before the
script has run.

→ **Found on the way:** the page did not start at all where a browser refuses a framed page its store (two reads
of `localStorage` behind `typeof`, in the skip log and in the 120 Hz switch, the other session's modules). Both
reads are guarded; nothing else in them is changed.

## Mon 7 Dec 2026, 21:18, his note with the page open: the views in one or two lines

(Session `cca6d512`, on the Intel. A spoken note; its two transcripts agree. README, "The views' note says each
view in one or two lines".)

> the view selector, there's too much detail. It should tell me what I'm doing with just one or two lines. You
> don't need a paragraph about it.

Read as: of the note that the question mark opens (his note of Sun 6 Dec, 22:54), which said each view in up to
four sentences.

→ **Built** (Mon 7 Dec 2026, night). Each view is said in one or two short sentences, 80 characters at the most:
what the picture is and one thing to know of it. On a phone the drawer is 64 px shorter, and the smallest phone
holds it with the whole picture.

→ **His to judge:** which one thing each view keeps (README lists what is no longer said).

## Mon 7 Dec 2026, 21:28, his note with the page open: the wheel sometimes zooms, sometimes turns

(Session `cca6d512`, on the Intel. A spoken note; one transcript has "the blind", the other "the planet". README,
"A mouse's wheel spun fast zooms all the way".)

> the scroll wheel on two star two is sometimes zooming in out, and other times it's scrolling, it's rotating the
> [planet] instead

→ **Built** (Mon 7 Dec 2026, night). A notch that the system speeds up tenfold arrives as 40 px with the old
count of 120, which is also what a trackpad's fast swipe gives; the morning's reader took it for a trackpad, and
the rest of the spin with it. Such an event now goes by what told last, a mouse or a trackpad, and is a mouse's
where nothing has told. The page's record of his spin at 21:28 (4 px, then 40 px) gave the numbers.

→ **His to judge:** what could be either goes by what told last (the first event after changing between a mouse
and a trackpad may go the other's way); where nothing has told, a mouse.

→ **Not tried by hand:** no mouse was in reach.

## Mon 7 Dec 2026, 21:30, his note with the page open: the whole rosette by default

(Session `cca6d512`, on the Intel. A spoken note; its two transcripts agree. README, "A rosette with a point opens
whole".)

> for the star six dot, the default view is too zoomed in. It should really show the whole rosette by default.

Said of `∗6•` in the Jets, which he had just zoomed out to 0.65 (the page's record of that minute).

→ **Built** (Mon 7 Dec 2026, night). A rosette kept by its point that has a fluid opens with the picture's nearer
side 3.2 from the point: all of its pool is in the picture, on every shape of picture. The plain plane `•` and a
rosette beyond the fluid (its commas only) open as before, a plane to the picture's corners.

→ **This takes back, for those rosettes, what his note of Sat 5 Dec asked** ("maybe the other rosettes also don't
need to be circles"): as it opens, the rosette is a round flower on the page's ground again. Zoomed in by 1.6 it is
the plane it was.

→ **His to judge:** the measure (the fluid's square: the pool ends 0.96 of the way to the nearer side); one fit
whatever the print (its commas are 0.62 as large); an address kept with a zoom in it opens smaller than it did; the
least zoom is still half size.

## Mon 7 Dec 2026, 21:48, his note with the page open: the bottom third of the half-plane is black

(Session `cca6d512`, on the Intel. A spoken note; its two transcripts agree. README, "The half-plane is not zoomed
out".)

> There's something weird with navigation of two three F. [...] it's now scrolled off, so it's only showing the
> second half of the screen. So the bottom, the bottom one third of the visualization window is just black, which
> is weird.

→ **Found.** Not scrolled off: zoomed out. The page's record has `23f` in the half-plane at zoom 0.35 at that
minute. A zoom of the half-plane held the place one unit above its rim, so the rim had risen 194 px from the foot
of his picture (752 px high), and under the rim the plane has nothing to draw.

→ **The other session** (`c51121a3`, 00:02 that night) keeps the rim at the foot for a zoom under 1: no ground
under the rim. With that alone a pinch out moved nothing in the picture while the zoom's number ran from 1 down to
0.35 (measured: 0.00 px at each notch), and a pinch in had as far to run back before anything was seen.

→ **Built here** (Mon 7 Dec 2026, night). The half-plane is not zoomed out: its least zoom is 1, with the rim at
the foot of the picture. A pinch out there does nothing and changes no number; the half-plane taken from a disc
that is zoomed out stands at 1; his address of that evening opens at 1. The two discs go out to 0.35 as before.

→ **His to judge:** no zoom out at all (rather than a pinch out that slides the picture down its upright line, the
chart's own zoom); one zoom for the three views (a disc at 0.35, through the half-plane and back, is at 1); an
address with a smaller zoom opens as the same address without one.

## Mon 7 Dec 2026, 21:24, his note with the page open: a viscosity parameter for the Jets

(Session `cca6d512`, on the Intel. A spoken note. README, "The Viscosity line leaves the picture in sight".)

> UI request for Fenchel Nielsen. For the jets view, maybe I need some kind of a viscosity parameter or something.
> So [add] the user interface to specify some extra parameter for the jets because right now, um, I feel like
> there's like too much details, uh, so they're not artistically pleasing at some scales anymore.

→ **Built by the other session** (`c51121a3`, Tue 8 Dec 2026, 00:02): a Viscosity slider as the last line of the
list of prints while the print is the Jets, 0 to 1, 0.50 where the Jets were; `visc=` in the address.

→ **Built here** (Tue 8 Dec 2026, night), on its interface only. The list lay over the picture the slider changes
(66 in a hundred of it on a phone): where it does, the slider taken hold of leaves the Viscosity line alone, where
it stood, until the list is closed. The keyboard reaches the slider (it could not). Under a finger it is 44 px
high.

→ **His to judge:** the line stays alone after the finger lifts (another print right after is two taps on the
key); the control stays in the list of prints, not on the page.

## Mon 7 Dec 2026, 22:16, his note with the page open: the catalog's cards are jerky under a swipe

(Session `cca6d512`, on the Intel. A spoken note. README, "The catalog's boards glide".)

> If I'm in the catalog card view and I swipe left and right, uh, the cards are a little bit jerky. It should be
> made more smooth, maybe with motion blur

→ **Measured first** (the build of `84051f3d`): as a finger let go the two boards stood for two frames, then set
off at the push's top speed whatever the finger's pace (10.2, 68.3, 75.7 px a frame after a finger at 20); the
page moved them itself and redrew the blur in every frame, which in Safari's engine cost a third of the frames
(12 or 13 in 320 ms, 19 without the blur).

→ **Built** (Tue 8 Dec 2026, night). The two boards go by one spring, which begins at the finger's pace, and the
browser plays it at the screen's own rate, whatever the page does meanwhile. Under a finger the next kind's board
stands beside the board from the first move, so nothing waits as the finger lets go; let go short of the way the
two go back together. The blur is redrawn at three strengths, five times in a push (once where a browser is slow
at it), not in every frame. The pull down hands its pace over too.

→ **His to judge:** the spring's stiffness (a key's push takes 350 ms where it took 300); a finger that comes
back as it lets go, faster than 300 px a second, sends the board back even after a sweep; the blur at three
strengths; no press reaches the board under a finger.

→ **Not built:** the page's own slide (the head's arrows) is as it was; the kinds are not shown above a board
that is pulled down; a moving board cannot be caught.

→ **Not tried:** a finger in hand; Safari on an iPad in hand.

## Mon 7 Dec 2026, 22:11, his note with the page open: in the Jets the paint takes the colour it hits

(Session `cca6d512`, on the Intel. A spoken note. README, "A stroke takes its colour from the picture".)

> When I'm in the Jets view and I paint, the paint should take the color, uh, and intensity of the thing I
> initially hit. So if I hit black, it should keep painting black, and if I hit, um, bright, uh, blue, it should
> keep painting bright blue.

→ **Built** (Tue 8 Dec 2026, night). In the Jets a stroke reads the picture where the pencil comes down (a
square of 7 px, its middle colour, as the picture is before its glow), paints with the ink that shows as that
colour, and keeps it to its end. Black paints black, with no sparks; a dim stroke's sparks are flecks of its own
ink; a bright one's are near white as before. The read holds no frame up: the colour comes two or three frames
after the press, and what the stroke drew meanwhile is laid then.

→ **Found on the way:** read off the screen, an azure was painted pale ([0.62, 1, 1] behind the pencil). The
glow was in the colour taken and then lay on the stroke once more, and a string of white sparks ran along it. So
the frame is read before its glow, and the sparks follow the ink.

→ **His to judge:** Jets only (in the Fluid print the pencil is the only source of colour, so it keeps its
wheel); under a glare the colour taken is the ink's, not the glare's; a stroke's first ink is a frame or a few
late; black is laid as ink, which covers; the wheel's ink where no colour can be taken.

→ **Not built:** a mark that shows the colour under the pencil; the wheel's colours on demand in the Jets.

→ **Not tried:** a finger or a pen in hand; an iPad in hand.

## Tue 8 Dec 2026, about 12:55, his note typed in the session: the Jets at one scale, by a box next to the viscosity

(Session `11c0ea7a`, on the Intel. Typed. README, "One scale: the Multiscale box".)

> I want to redo how turbulence is simulated to make it more visually pleasing. Currently it's multiscale, I want
> to move, get a checkbox next "viscosity setting" that's enabled by default. But also figure out a nice setting for
> a single scale, which is visually pleasing. Basically, when I uncheck the checkbox it uses a single scale, and when
> I zoom in, instead of adding more turbulence, I just get nice flowing lines. Try some approaches and find the
> setting which looks nice by default on the default groups.

And a minute later: "this is for https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-cut.html app".

→ **Built** (the same afternoon). A box named Multiscale in the list of prints of the Jets, above the Viscosity
line, ticked as the page opens: ticked, a zoom is as it was. Unticked, the window that follows a zoom makes no
eddies of its own: its flow is the parent's, read at every step, and only its ink is its own, as fine as its grid.
Zoomed in, the picture is the same flow larger, in smooth bands with thin outlines. An address says `multi=0`
while the box is unticked. At 1 times nothing differs.

→ **Tried, and why this one:** four ways, photographed on eleven surfaces at 3 to 32 times (README, the table).
No window at all is soft from 4 times; a window with a flow of its own and no eddy sharpening is softer and still
finds finer structure; a window with the parent's flow and its own ink is sharp and adds nothing. Within that: the
pull to the parent's ink at 0.3 a second, the parent's ink read smooth, its flow read as the mean over one of its
cells.

→ **Found on the way:** on hyperbolic surfaces the eddies' window shows bands of fine ripple at 4 to 8 times (the
sharpened reading of the parent's ink beats against the window's own coarse grid). One scale has none. The
eddies' window is left as it was, ripple included.

→ **His to judge:** ticked by default, though the unticked picture is the cleaner one zoomed in, most of all on a
phone; the box above the slider, not under it; the word; a window is still made at one scale; nothing changes at
1 times; a jet's dark ink between flashes stays a clean thread.

→ **Not built:** sharp ink deep in a quiet place (at 16 to 32 times away from any nozzle both modes are soft);
the ripple of the eddies' window is not mended; the specks are not drawn while a window is in use, in either mode.

→ **Not tried:** his phone, his iPad, his eyes on a screen in hand: every picture is the mini's headless Chrome.

## Tue 8 Dec 2026, 15:43, his note typed in the session with a still: flat discs up the cusp of 24∞

(Session `11c0ea7a`, on the Intel. Typed, with a still of the page: `24∞` in the Jets, Multiscale unticked,
viscosity 0.50, the picture slid far up the cusp. README, "Up a cusp the zoom window stands aside".)

> something weird is happening with jets in this orbifold, maybe needs to be fixed

→ **What it was:** up the cusp, large flat discs of the cusp's green, one inside another, with a straight seam
beside them. They were the zoom window's. The window is a finer copy of the disc's grid and knows nothing of a
cusp; the display laid it over the cusp's own picture (the cusp has a solver of its own), and what it held there
was the cusp's wells as they are laid, which nothing in the window stirs. It was so with the box ticked too (a
dark bare cusp with one pale disc), and at first sight of `∞∞∞`, `o∞` and `∗∞∞∞` on a screen where the window
is in use at no zoom.

→ **Built** (the same afternoon). The display lays the window on by one less the share of a pixel that is the
cusp's own ink: up a cusp the picture is the cusp's solver's, with the window in use as without it, in the disc,
the half-plane and the Klein disc, at rest and in motion, in both modes. And the window leaves out the wells far
up a cusp that the disc's grid leaves out. Up the cusp there are now fine streaming lines that draw together
toward its point.

→ **His to judge:** both modes are changed, though the still was of one scale; up a cusp a zoom shows the cusp's
own grid, soft at 3 times beside the window's sharp ink.

→ **Not built:** the window still runs while all it could show lies under a cusp, and a cusp in sight still brings
it in at no zoom (a matter of speed; his word of 4 Dec, "Don't optimize things for now").

→ **Not tried:** his screen: every picture is the mini's headless Chrome.

## Tue 8 Dec 2026, 13:54, his note typed in the session: Unfold for hyperbolic surfaces

(Session `11c0ea7a`, on the Intel. Typed, while the Jets at one scale were being made. README, "Unfold on a
hyperbolic surface".)

> After the turbulence part is done, can you follow along with a kind suggestion we had a meeting today and get
> unfolding animations? Get the unfolding for the hyperbolic surfaces, so follow what I've done with folding and
> also get some of the hyperbolic surfaces in the mix and get the— get the similar unfolding functionality
> implemented for them.

(The suggestion, at that day's symmetry meeting, was Chaim's: the unfolding the page shows for a flat surface makes
sense for a hyperbolic one too, as an envelope of two hyperbolic pieces.)

→ **Built** (the same evening). The Unfold key of the Surface's box stands on a hyperbolic surface that is a
kaleidoscope's cell doubled: a sphere with cone points (`237`, `2223`, `3333`, `22222`: a pillow of two hyperbolic
polygons), a kaleidoscope (`∗237`, `∗2223`), cone points inside one mirror (`3∗4`, `23∗`, `2∗23`). The journey is
the flat one's, in the same box with the same keys: the page's figure becomes the sheet, the flaps open by rigid
motions of hyperbolic space, the tile lies flat in the Poincaré disc, and its copies make the pattern out to the
disc's rim. 23 of the book's hyperbolic surfaces have the key.

→ **How:** The Folding: hyperbolic's own modules, which had four orbifolds and now make any such surface (a
polygon with given angles whose sides touch one circle; a mesh for five corners and more; the definitions by
signature). `src/unfold-hyp.js` makes a scene in the shape of the flat Unfold's, and `src/unfold.js` plays it.

→ **His to judge:** the shape is the roundest the angles allow, not the one the Length and Twist cards have set;
one tile for each surface (the envelope); the four orbifolds of The Folding: hyperbolic keep their grown prints
and every other surface has one comma in its cell; a pouch's first leg is a fade; the eye backs away fast as the
first copies are made; the note's words.

→ **Not built:** a surface with a cusp, a handle, a cross-cap, a funnel or two mirrors, and a mirror whose corners
lie evenly about no line (`2∗234`); a cell that reaches more than 2.6 from its middle (`2 3 m` from 51, `2 2 2 m`
from 21); the new surfaces on The Folding: hyperbolic's own page; a grown print for each.

→ **Not tried:** his screen, his iPad, his phone: every picture is the mini's headless Chrome.

## Tue 8 Dec 2026, 22:39, his note typed in the session: one scale is the default

(Session `11c0ea7a`, on the Intel. Typed, after the Multiscale box, the cusp and the hyperbolic Unfold had gone
out. README, "One scale: the Multiscale box".)

> make "not multiscale" the default

→ **Built** (the same night). The Multiscale box opens not ticked: a zoom into the Jets shows the same flow
larger, with no eddies of the zoom's own. An address says `multi=1` while the box is ticked and nothing while it
is not. An address of that afternoon that says `multi=0` is still read as one scale; an older one, which says
nothing, now opens at one scale.

→ This settles the first of the choices left to him in the afternoon's entry ("ticked by default, though the
unticked picture is the cleaner one zoomed in").

## Tue 8 Dec 2026, 22:40, his note typed in the session: another pattern, with things that travel in the surface's own grid

(Session `11c0ea7a`, on the Intel. Typed a minute after the note on the default, while that was being built.
README, "Geodesics: travellers that go straight".)

> After that, come up with an idea for another interesting parameterized pattern. Like Voronoi. Maybe it's
> animated, like things traveling in a surface appropriate grid or something, add it to the list of patterns. The
> idea is to have something that lets me understand how the surface behaves.

→ **Built** (that night; out on Wed 9 Dec 2026). A print named **Geodesics**, at the foot of the list of prints
(`print=geodesics`). From every feature of the surface travellers set out along straight lines, all at one
speed, and more after them at a steady beat; each lays a thread of ink in its feature's colour that fades in
about a second. From a cone point or a corner they go evenly round it; from a line (a mirror, a crosscap, a
cuff, a handle's waist) square to it and evenly along it, and along the line itself; from a cusp down from its
point at infinity. So those of one start stand on circles about the points, on the curves beside the lines and
on horocycles under the cusps, and two neighbouring points' circles meet on the Voronoi wall between them.

→ **How:** `src/geodesics.js` works out where every traveller is; the Jets' fluid, standing still, draws them
(to the fluid the print is the Jets with another programme). Every slider of every pre-coded surface is swept
for leaps (`tools/geodesics-sweep.mjs`): 78 of 83 have none, and the five that have are surfaces of several
handles.

→ **His to judge:** the idea (straight lines from the features, not traffic between neighbours, not travellers
that never end); the name and its place; a traveller's length by its feature's share of the pattern, and twice
that radius; six round a point, five along a line, four across a cusp; a line travelled along as well; where a
cusp's travellers begin; the marks on by default; threads that are ribbons under a zoom; the speed, the fade and
the tones; the fans on the bare torus, the bare sphere and a rosette's dot.

→ **Not built:** a setting of its own in the list; a handle's two combs read from each side's own seam (which
would show a Twist as one sliding along the other); rays of their own for the bare torus and sphere; a frieze's
mirror across its band; what goes out beyond the fluid's box on a surface of many features; the print on the 3D
figure and in Unfold; threads that stay hairlines under a zoom.

→ **Not tried:** his screen, his iPad, his phone: every picture is the mini's headless Chrome. The run at 120
Hertz was left out, at his word of 3 Dec.

## Wed 9 Dec 2026, 09:14, his note typed in the session: a pattern called Ripples, pebbles dropped in water

(Session `11c0ea7a`, on the Intel. README, "Ripples: pebbles dropped in still water".)

> Add a new pattern called "Ripples" which lets me visualize the surfaces better. Basically, have a simulation of
> water, where I can, the water on the surface and pebbles are periodically dropped, and the lines spread. Also,
> they should drop predictably in a schedule, in a properly offset way. Instead of all the pebbles starting at
> once, have some locations, then other locations. Find some artistically pleasing arrangement of pebble drop
> centers and timings, and it should go in a loop, and then the pebbles should spread. Maybe use multiple colors.
> Maybe the color should indicate what kind of generator it is. Use some way to select th ecolors

→ **Built** (that morning). A print named **Ripples**, the last of the list of prints (`print=waves` in an
address: `ripples` there is an older print of rings drawn still, which the list now names "Still ripples" where
an address opens it). A pebble falls on each feature of the surface in turn, in the page's own order of them,
a second and a half apart, and round again in a loop (4.5 s on `237`, 6 s on `3333`); from where it fell three
rings spread at one speed and thin away in about four seconds, so two or three features' rings are in the water
at once. A cone point's or a corner's pebble falls on the point; a mirror, a crosscap, a cuff and a handle's
waist have two in a row on the line; a cusp has one in its mouth.

→ **The colours:** by the kind of the symmetry that keeps the place still (a cone point of order 3, a corner of
order 4, a mirror, a handle, a cusp ...), and a kind has the colour of its first feature, which is that
feature's colour everywhere on the page. `237` has three, `3333` one. Every feature in its own colour is
`inks=own` in an address; it has no key on the page. (I read "use some way to select the colors" as a rule to
choose them by, not as a control. If he meant a control, it is a small step from here.)

→ **How:** nothing is simulated step by step. A ring is drawn where the distance to its pebble is its radius,
and every copy of the pebble under the surface's group has its ring (`src/waves.js`, `src/waves-gl.js`: a canvas
of its own, every pixel worked out, in every chart). So the loop closes exactly, a slider moves the rings with
the features, and a zoom finds the lines as fine as before. The browser check compares the canvas with the
print's own sum at places the page itself puts, in 19 charts and surfaces.

→ **His to judge:** rings worked out and not water simulated; the address word; pebbles on the features alone;
the schedule and its beat; the colour by kind, with `3333` in one colour; three rings, their spacing, reach and
life; the wake (the water a ring has passed over, lit faintly); lines that stay fine under a zoom; the marks on
by default; no pencil.

→ **Not built:** a tap that drops a pebble; waves from a whole line or from a cusp's point at infinity; water
with a height; the shutter while the picture slides; a key for the colours or the pace; the print on the 3D
figure and in Unfold; and far from the middle on a surface of several funnels or handles a pebble's rings can
move at a stroke under a slider (the fluid's ground is loose out there: `ffff`, `oof`, `off` and seven handles, of the 83 pre-coded surfaces).

→ **Not tried:** his screen, his iPad, his phone, Safari: every picture is the mini's headless Chrome. The run
at 120 Hertz was left out, at his word of 3 Dec.

## Tue 8 Dec 2026, 14:29, his note with the page open: the zipper's key can hide while Unfold is open

(Session `cca6d512`, on the Intel. A spoken note; taken up at his ask of Wed 9 Dec 2026, typed: "Address the UI
issues brought up in the recent voice notes." README, "The letter G, the zipper's key, the views as a list".)

> Feedback for Finchel Nielsen, uh, for UI. When I click the unfold button and it opens the scroll, maybe this, uh,
> the zip it up, uh, button can hide

→ **Built** (Wed 9 Dec 2026). While Unfold is open the zipper's key is not on the figure, and Unfold's strip starts
at the box's left edge, where the key stood (its rail is 44 px longer). Shut, the key is back.

→ **His to judge:** the other way round is as it was: with the zipper open, Unfold's key stays.

→ **Not tried:** by hand on any device.

## Tue 8 Dec 2026, 14:36, his note with the page open: no key for the generators, the letter G instead

(Session `cca6d512`, on the Intel. A spoken note, taken up at the same ask. Same README section.)

> Feedback for Finchel Nielsen. Uh, get rid of the generator icon and instead, um, have it work on the computer. I
> can press G to, uh, turn it on and G to turn it off again, but I don't need a button for it

→ **Built** (Wed 9 Dec 2026). The marks' key is gone from the bar on every screen. On a keyboard G shows and hides
the marks, while the pattern is in sight and no field has the keyboard; a key held down says it once. The Jets
still open without marks, and the marks stay as he left them. The page's question mark says the letter.

→ **His to judge:** a touch screen has no way to change the marks now but an address (`marks=0`, `marks=1`); G does
nothing under the Surface's tab of a phone, where the pattern is out of sight.

→ **Not tried:** a keyboard in hand; an iPad with a keyboard.

## Tue 8 Dec 2026, 14:53, his note with the page open: the views can stand one under another on a phone

(Session `cca6d512`, on the Intel. A spoken note from his phone, 443 by 864, taken up at the same ask. Same README
section.)

> Feedback for Fenchel Nielsen when selecting the view type. Um, I think they can all fit vertically. Uh, yeah,
> there's enough space to do a vertical selection. Right now, they're arranged horizontally

→ **Built** (Wed 9 Dec 2026). A phone held upright has the list under the bar, as a desk has: a row a view, with
its drawing, its name and what it shows, the one in front tinted. It is 259 px high for three views where the
strip was 111, so it is had where the screen can hold the picture, the bar and the list at once (his phone, 390
by 844, 390 by 700, 360 by 740, and so on); a shorter screen keeps the strip, under the whole picture as before
(390 by 664, 375 by 553). The table is in the README.

→ **His to judge:** the strip kept on short screens, rather than a list that pushes the top of the picture out;
the tick and the first line left out of the list; the form chosen as the drawer opens and kept while it is open.

→ **Not built:** a phone on its side and the page on one screen (the scissors on) keep the strip.

→ **Not tried:** his phone in hand (it was not driven); Safari on an iPhone.

## Tue 8 Dec 2026, 14:28, his note with the page open: in Safari a pinch and a twist do not act together

(Session `cca6d512`, on the Intel. A spoken note; Safari on the Mac, the Surface in front. Taken up at his ask of
Wed 9 Dec, "Address the UI issues brought up in the recent voice notes." README: "A pinch and a twist at once, in
Safari".)

> Feedback for Finchel Nielsen. Um, right now on a Safari, I can rotate with fingers and I can zoom out, but there
> is no simultaneous zoom and rotation, so it should handle the same way as, uh, is done on the iPad

→ **Built** (Wed 9 Dec 2026). Since Fri 4 Dec the page had held each of the two back while the other was on, until
it had gone 7° or 8 % by itself, on top of the trackpad's own slack. That is gone, on the Surface's figure and on
the pattern: each moves the picture from its first event. Where a second run of events begins or ends with the
fingers still down, the page reads Safari's numbers both ways and takes the nearer, so nothing leaps whichever way
Safari counts.

→ **His to judge:** fingers that part a little while they turn now zoom a little too (the slack is taken out, not
narrowed). The glass, which he says is right, is not touched.

→ **Not mended here:** WebKit drops waiting gesture events while a page is busy, so a slow figure loses part of a
pinch and of a twist (its public source; README). The figure's speed is the other session's.

→ **Not tried:** Safari itself. The events are made up, in Chrome and in the unit tests.

## Wed 9 Dec 2026, 10:31, his note with the page open: Control pressed after I let go of the trackpad zooms in rapidly

(Session `cca6d512`, on the Intel. A spoken note; Chrome on the laptop, the Surface of `2222` in front. Taken up at
his ask of that morning, "Address the UI issues brought up in the recent voice notes." README: "A key on a slide's
coast; the scissors and the rail under Unfold; eighteen cone points".)

> Feedback to Finchel Nielsen. When I'm s-- Uh, I can spin it, and, uh, when I release, um, the trackpad on my
> laptop and I press down Control, it, uh, zooms in rapidly, even though I'm not holding, I'm not touching the
> trackpad anymore. So the... It needs to be changed not to register. The, the zoom must only happen when I'm
> holding, when I'm touching the trackpad. If I'm not touching, the Control should not zoom it in.

→ **Built** (Wed 9 Dec 2026). After the fingers leave, the trackpad's slide goes on coming for a moment, and the
page read each of those events by the keys down as it came. Now a slide stays a slide to the end of its coast,
whatever key comes down, on the Surface's figure and on the pattern (Control, Alt, Cmd, Z, and Shift, which
turns the pattern). A key held as the fingers come down zooms as before, and a pinch zooms as before.

→ **His to judge:** a key pressed while the fingers are still sliding does not count until they have rested for a
fifth of a second and begun again; a key let go in the middle of a zoom ends it, and what is left of that slide
moves nothing.

→ **Not tried:** a real trackpad. The streams are made up as Chrome's source says it tells a page of them.

## Wed 9 Dec 2026, 11:54, his note with the page open: with the tiling and folding, the cutting thing should be off

(Session `cca6d512`. A spoken note, on the phone. Same README section.)

> Feedback for Finchel Nielsen. When I'm doing the tiling and folding, the cutting thing should be turned off

→ **Built** (Wed 9 Dec 2026). The scissors were put away by Unfold already; their key stayed in the bar under the
picture, right under the rail, and a press on it shut Unfold and began a cut. The key is now away while Unfold is
open, and back when it is shut.

→ **His to judge:** I took "the cutting thing" for the scissors' key. It stays in the bar under Zip it up.

## Wed 9 Dec 2026, 12:00, his note with the page open: the unfolding's slider is too narrow, I rotate the shape instead

(Session `cca6d512`. A spoken note, on the phone, 443 by 755. Same README section.)

> Feedback from Vincent Nielsen. Uh, in the unfolding view, when I try to, uh, go from surface to pattern, the
> slider is too narrow. Sometimes I start rotating the shape instead. It should be made wider

→ **Built** (Wed 9 Dec 2026). On a touch screen the rail takes a finger from 20 px above its box, down to the
picture's edge and across its ends, and its thumb is 20 px across (16 with a mouse). The zipper's rail has the
same reach. What is drawn has not moved.

→ **His to judge:** the reach is 20 px of the figure, for fingers only; the rail is not drawn taller.

→ **Not tried:** his phone in hand (a touch screen made up at its size, in Chrome on the mini).

## Wed 9 Dec 2026, 12:02, his note with the page open: on the large orbifold the sphere disappeared, I just see the cones

(Session `cca6d512`. A spoken note, on the phone, `666666666666666666` on the Surface. Same README section.)

> Feedback from Hencho Nielsen. I just tried the large orbifold and in the surface view, uh, the sphere
> disappeared. I just see the cones

→ **Built** (Wed 9 Dec 2026). The page has sixteen colours for features; the seventeenth had none, and the
figure's body stopped being built on it, at every frame, on any surface of more than sixteen features, since
Fri 4 Dec (`d57441e1`). The colours now go round again, and a feature with no colour would be drawn in ink.

→ **His to judge:** past sixteen features two features share a colour.

## Wed 9 Dec 2026, 10:28, his two notes with the page open: the generators' button gone; Unfold does nothing on 2222

(Session `cca6d512`. Spoken notes. Both were answered by changes already on their way when he spoke.)

> Feedback to Fenchill Nielsen. I want the generator button gone. Um, it's just the, it's just the G button
> shortcut on, um, computer, but I don't want it in the UI. Also, that question mark... Never mind. Can keep the
> question mark for now

→ **Built** (Wed 9 Dec 2026, live from 11:22, `6376aab6`). README, "The letter G, the zipper's key, the views as a list".
The question mark is kept.

> Feedback to Fenchil Nielsen. I just clicked on an unfold button, and it, uh, it doesn't do anything for the two,
> two, two, two. Um, I want to instrument it so that clicks that fail to go anywhere is reported in the telemetry,
> but also fix it.

→ **Mended** (Wed 9 Dec 2026, `df5e44a5`): Unfold did nothing on any surface from 02:16 that night, when the
refactor left a name unimported, until 10:23 on Spacesheep and 10:33 on GitHub Pages. His note came at 10:28.

→ **Not built here:** the report of a press that goes nowhere. It is the page's telemetry, the other session's.

## Wed 9 Dec 2026, 11:32, his note with the page open: the mouse is simultaneously zoom and turn

(Session `cca6d512`, on the Intel. A spoken note; Chrome on the laptop, a mouse, the disc of `3333` in the Jets.
Taken up at his ask of that morning, "Address the UI issues brought up in the recent voice notes." README: "A
mouse's wheel that zoomed and turned at once".)

> Feedback from Finchel Nielsen on my laptop using with the mouse. The mouse is simultaneously zoom and turn. It
> should only-- the mouse wheel, the mouse wheel should only do the turn

→ **Built** (Wed 9 Dec 2026). The wheel zoomed about the point under the pointer, and to keep that point there the
page slid the pattern: on a disc that shows as the whole pattern rolling while it zooms (by 3.6 across one zoom
out, with the pointer where his was). A mouse's wheel now zooms the discs of the hyperbolic plane and the sphere
about the middle, and slides nothing.

→ **His to judge, and a question for him:** his last words are "the mouse wheel should only do the turn". I took
the note to mean that the wheel should do one thing, and kept the zoom he asked for on Mon 7 Dec. If he wants the
wheel to slide or to turn the picture instead, that is the other reading. A pinch on a trackpad still keeps the
point under the pointer; a flat pattern still zooms about the pointer.

→ **Not tried:** a real mouse.

## Wed 9 Dec 2026, 12:34, his note: the Geodesics still have the pen button

(Session `cca6d512`, on the Intel. A spoken note. Taken up at his ask of that morning, "Address the UI issues
brought up in the recent voice notes." README: "The pencil is the Jets' alone".)

> Feedback to Finchel Nielsen. The new, uh, geodesics visualization still has the pen button. The pen button should
> only work for, um, should only activate with jets. Uh, otherwise, uh, remove it

→ **Built** (Wed 9 Dec 2026). The pencil's key is on the picture in the Jets alone. In the Geodesics it is away,
nothing can press it, and a drag slides the picture; the Ripples never had it.

→ **His to judge:** the plain Fluid print, which only an address opens (`print=fluid`), keeps its pencil.

→ **Not mine, from the same hour, left to the sessions that have the engine:** 12:05, "I'm playing around with O
unfolding, and I'm seeing quite a few skips" (performance); 12:43, "I just spam the star three dot rapidly, and
there's some bug which shows, uh, the background just becomes, uh, all, uh, all white" (drawing).

## Wed 9 Dec 2026, 10:56, his note with the page open: the catalog's swipes are inconsistent

(Session `cca6d512`, on the Intel. README: "In the catalog a second swipe of two fingers answers".)

> Feedback for Finchel Nielsen. The swipes for the catalog cards. The swipes only work if I'm, uh, on empty space
> and if I'm hovering. Uh, well, now it's working. Now it's not working. So the swipes are inconsistent. I just
> swiped right on my iPad, and then when I swiped l- left, it didn't respond, so that needs to be fixed

→ **Found, and built** (Wed 9 Dec 2026). On a trackpad a swipe that is taken has a tail (the momentum), and the
catalog heard no other swipe until the tail had stopped for 120 ms, nor before 380 ms had gone. A swipe begun in
the tail, or just after a gentle swipe was taken, did nothing. Now the tail is read: a swipe the other way, a new
push, or the first event after a stop is a new swipe, and it is taken as soon as the last push is at rest. One
flick is still one step. On the page as it was 13 of 28 courses of swipes went as meant; now 28 of 28.

→ **Not found:** "only … on empty space". From a card and from the room between the cards a mouse's drag and a
trackpad's swipe answer alike in Chrome. **The iPad was not tried**: fingers as Chrome makes them go back and
forth at every wait; the iPad's own Safari, its Pencil and a trackpad on it could not be driven from here.

→ **His to judge:** a swipe made while the last push is on its way waits for it (a third of a second at most)
rather than take the boards out of it; the numbers that tell a new swipe from a tail.

→ **Not tried:** a real trackpad; Safari; the iPad; a mouse whose wheel tilts.

→ **The two notes before it on the catalog's swipes were the other session's:** Tue 8 Dec, 09:43 (swipes on a
computer: `9b91455b`) and 13:57 (a flick's second half: `909702a4`).

→ **Not mine, from the hours after, left to the sessions that have the engine:** 13:25, "something weird
happening with rendering for the two star two ... as if there's some kind of singularity point" (drawing); 13:38,
"I just started scrolling on iPad and it was sluggish" (performance); 13:39, "the three star four in the half
plane, there is some moire in the bottom row ... It's like shimmering" (drawing).

## Wed 9 Dec 2026, 13:41, his note: Play's pace, maximum times sixteen

(Session `cca6d512`, on the Intel. README: "Play's pace goes to sixteen times".)

> Feedback to Finchel Nielsen. Uh, when I do the long press on play, it lets me control the speed. Um, make it
> possible to do it. Right now, it's maximum times four. Make it maximum times sixteen.

→ **Built** (Wed 9 Dec 2026). The Pace slider of the card under the Play key held runs from a quarter of the
page's own pace to sixteen times it; an address says `rate=16`. The slider's scale is as it was (four times is
where it was), and its track goes on to the right.

→ **His to judge:** the page's own pace is now a third of the way along the slider, not in the middle (a mark
shows it); the slow end stays a quarter; nothing is slowed at ×16 on any surface.

→ **Not tried:** in hand; his phone and his iPad.

## Tue 8 Dec 2026, 13:55, his note: the surface under a pencil should have inertia

(Built by the other session, `909702a4`, Tue 8 Dec; its bound by session `cca6d512`, on the Intel, Wed 9 Dec.
README: "A pencil that stood before it let go no longer throws the figure".)

> Um, the surface, I'm controlling the surface with my pencil right now. There should be some inertia similar to
> how inertia is implemented for the spherical turbulence

→ **Built** by the other session (Tue 8 Dec 2026): under a pencil the figure turns at once and runs on when the
pencil lets go while it moves, also where its lift is heard of late.

→ **Repaired** (Wed 9 Dec 2026): a pencil that had stood before it let go threw the figure as well, at the speed
of before it stopped. One that stood a tenth of a second or more now leaves the figure where it is.

→ **His to judge:** the tenth of a second.

→ **Not tried:** in hand, with an Apple Pencil.

## Tue 8 Dec 2026, 15:53, his note: zoomed out, the pencil draws a tiny thing

(The other session built it, `ace76304`; session `cca6d512`, on the Intel, measured it and wrote its checks.
README: "Zoomed out, the pencil of the Jets is no tiny thing: one bound, 0.24 of the tile".)

> Feedback for Fenchel Nielsen. Uh, I think the pencil drawing multiscale thing got broken. Like, when I zoom in,
> um, it looks good, but, uh, on a zoomed-out scale, it's not proportional to the pencil size, so it still gives
> a tiny, tiny thing.

→ **Built** (Wed 9 Dec 2026, the other session). One bound for every flat pattern, 0.24 of the tile's inradius;
the narrower bound of the high orders is gone. On `4*2` on a screen the size of his iPad the Jets' pencil is
4.7 px of radius zoomed out to 0.56 (it was 1.3), 8.4 px as it opens (2.3), and the pencil's own 14 px from a
little over one and a half times (it was past five times).

→ **His to judge:** zoomed out it is still narrower than the pencil's own size, since every tile carries a copy
of the stroke: the ink is under a quarter of a tile's breadth (Monday's "way too thick" was two fifths). The
same bound was doubled for small hyperbolic tiles, which no note asked for.

→ **Not tried:** in hand, with the Apple Pencil.

## Wed 9 Dec 2026, 15:05 and 16:35, his notes: `∗238c`, and its colours

(The other session's: the catalog's key and the colouring are in `ace76304`. Nothing of them was built here.)

> (15:05) Feedback for Finchel Nielsen for the start two three eight. Implement, um, implement one of the three
> color symmetries. Maybe pick a non-normal one if it's possible. [...] add a, in the selector, add a start two
> three eight C, um, when I choose the catalog [...] So basically pick a subgroup of start two three eight, which
> is not normal, and, um, the, the generators of the group also permute the colors. Um, yeah, it, it should be a
> perfect transitive coloring in a way.

> (16:35) I think the color symmetry in star238C was implemented incorrectly. Um, I need to think of it at the
> level of jets. So each jet has a color, and then when I look at a copy of it, it has a color determined by
> applying the generators of the spatial group and looking at the corresponding color permutation that you get
> by stacking the corresponding color permutation generators. Right now, uh, I see like obvious fundamental
> domain, and the color is switched between fundamental domains, which isn't correct. Like I have a jet that's
> split between, uh, pink and yellow.

→ **Left to the session that has the engine.** Here only the catalog's checks were told of the new key (twenty
keys for the triangle groups, 123 famous ones), and the bag was looked at on a phone: it fits.

A remark for whoever builds it (mine, Wed 9 Dec, not built): a jet can have one colour only where the turns and
mirrors that keep its point in place keep a colour in place. `∗238` has one transitive action on three colours
up to renaming: the mirror between the corners of orders 2 and 8 keeps every colour, and the other two mirrors
swap two colours each, one colour shared. So the corner of order 8 keeps one colour (its jet can be that
colour, and its copies take all three), the corner of order 2 keeps one colour too, and the corner
of order 3 moves all three: its jet cannot be of one colour under any rule, only split in three or left white.
One way to get what the note of 16:35 asks without colours that switch at the walls: run the fluid on the
subgroup's own tile (the page draws `∗248` already; its tile is three of `∗238`'s), and set `∗238`'s features
in it as emitters, each in the colour its place gives it.

→ **Built** (Wed 9 Dec 2026, session `11c0ea7a`, on the Intel, at his word there: "implement the color symmetry
note (from voice notes), there's one at *238c but I think it's incorrect, so do *238c properly". README: "The
colour symmetry of ∗238c"). The three inks are slots that the mirrors permute, and a permutation acts on the ink
as a map of the inks, not as a turn of the colour's channels. A jet takes a slot the mirror it runs beside keeps,
so the jet and its image are one plume of one colour; a copy of a jet is in the ink the word that carries it there
gives. The fluid lives in one triangle as before, and its ink is one field on the whole plane: beyond a wall it is
the ink at home with its slots permuted. A stroke of the pencil, the Geodesics' rays and the chainmail's collars
follow the same rule. The card and the chip are written anew.

→ **His to judge:** the three inks (the green is not the page's emerald); which jet has which slot (an octagon's
eight plumes are in its neighbours' two colours by turns); the 3-corner's well in three colours; the Geodesics'
and the chainmail's slots; the card's words. The list is in the README's section.

→ **Not built:** the commas, the Ripples and the 3D figure have no colours at `∗238c`; one colouring of one group,
in three colours; the selector of his note of 17:18.

→ **Not tried:** in hand; his phone, his iPad, Safari. Chrome on the mini, by night and by day.

## Tue 8 Dec 2026, 13:57 and 14:30, his notes: the transition into Unfold on `2*22` and `4*2` is kind of bad

(Session `cca6d512`, on the Intel, Wed 9 Dec. README: "`4*2` and `3*3` become their sheet by a motion, and
`2*22`'s begins on its own plate".)

> the two star tutu [`2*22`]. The unfolding animation, the transition is kind of bad. Can you make a better
> transition to the unfolding animation?

> Also, the morphing from that surface to when I start folding, the morphing is kind of bad

(The second is the end of his note of 14:30 on `4*2`. Its beginning, ghosting and a low frame rate while that
surface is turned, is the other session's.)

→ **`2*22`:** the other session gave it a motion on Tue 8 Dec. It began on a disc wider than the plate (428 by
419 px over a figure of 428 by 186): the plate's rim was worked out wrong. **Repaired** (Wed 9 Dec 2026): it
begins on the lens itself.

→ **`4*2`, and `3*3` beside it:** the two figures cross-faded, the cone 211 and 238 px from where the sheet has
it. **Built** (Wed 9 Dec 2026): a motion, each leaf of the folded triangle from its own half of the plate.

→ **His to judge:** the leaf that ends underneath passes flat through itself, it is not lifted over; the leg
takes 2.4 s where the fade took 1.5 s; the other six surfaces that fade (`o`, `**`, `xx`, `*x`, `22x`, `22*`)
still fade. (Thu 10 Dec 2026: four of them have a motion now, see the entry of that day; `xx` and `22x` still
fade.)

→ **Not tried:** in hand; seen as stills along the rail, not as it plays.

## Wed 9 Dec 2026, 17:18, his note: a subgroup selector for colourings

(Session `cca6d512`, on the Intel, Wed 9 Dec. Recorded, not built.)

> I think for coloring, maybe I can do a subgroup selector where I select a group, and then I select a subgroup,
> and then I can select one of the, one of the subgroup colorings

→ **Open, not started.** The page has one colouring, `∗238c`, written for that group alone (three mirrors, each
a swap of two colours or none), and his note of 16:35 says its colours are wrong. A selector needs what is not
there: for a group typed or picked, its subgroups of small index, each with its own signature, and for each the
permutation of colours that every side of the tile carries; and the prints must colour by it. That is the
engine's, and the other session has it. The selector itself is this session's.

→ **What I would build on it** (mine, not judged):

- no new control until a group has colourings; then one quiet row under the signature, `∗238 ▸ ∗248 · 3 colours
  ▸ 1 of 1`: the group is the signature itself, so in effect two lists, the subgroup and its colouring;
- the subgroups by index, then by signature; one that is normal says so; a colouring is named by its subgroup,
  so the address stays one line (`k=*238&col=*248`, and a number where there is more than one);
- the catalog's key `∗238c` becomes `∗238` with that row set.

What a colouring can and cannot do for the Jets is in the entry of 15:05 and 16:35 above.

(Wed 9 Dec 2026, session `11c0ea7a`: the colouring of `∗238c` is redone, see the entry of 15:05 and 16:35. Its rule
is in `src/color-sym.js`: three colours, and for each wall of the tile a swap of two of them or none. A selector
needs the same for any subgroup and any number of colours. Not started.)

## Tue 8 Dec 2026, 13:35, his note: Play starts in a different direction every time on `433`

(Session `cca6d512`, on the Intel, Wed 9 Dec. README: "Play pressed again goes the way it went".)

> looking at four three three. Every time I press play and stop, it starts scrolling in a different direction

→ The other session answered it on Tue 8 Dec: a stop kept Play's line. **It did not hold.** Five presses on the
page as it was went −91.6, −147.3, 156.6, 100.4 and 100.4 degrees: the line was kept with the picture's numbers
of before the stop settled them, and was let go at the next press.

→ **Repaired** (Wed 9 Dec 2026): the line is kept by the page's record of the picture's motion, and at every
pace of the card, not only the page's own. Five presses: −91.6, −91.6, −91.6, −91.6, −91.6.

→ **Built with it:** the pace's slider moved under a slide that goes on changes the pace and keeps the line;
"The other way" turns the slide round on its line. Both made the slide look for a line anew.

→ **His to judge:** after a hand has moved the picture, or Centre, Play still looks anew and may set out
another way.

→ **Not tried:** in hand.

## Wed 9 Dec 2026, 12:13, his note typed in the session: Unfold for the groups with handles

(Session `11c0ea7a`, on the Intel. README: "Unfold on a surface with handles".)

> Inspired by the unfolding example of "The Twist of O," can you also add more unfolding visualizations to groups
> with O symmetry? Groups with handles, uh, I want to have ability to click unfold and visualize the unfolding
> for them.

→ **Built** (Wed 9 Dec 2026). The Unfold key stands on every closed surface with handles and cone points (`o2`,
`o33`, `o2222`, `oo`, `ooo`, `oooo`, `ooooooo`, and what is typed, to eight handles). The page's figure gives way
to a ball with its handles and spikes, the cuts drawn on it. Every handle is cut round its middle and its halves
are drawn back into the rim; then the ball opens like a book into its tile in the Poincaré disc; then the tile's
copies fill the disc. The flat torus `o` keeps the journey it had.

→ **His to judge:** the surface that is cut is a ball with handles, the page's own kind of figure, not a ring; a
cut handle is drawn back (it shortens tenfold) rather than unrolled at its length; the cut along the rim opens at
the ball's edge, in sight but not facing the eye; the tile is the ball's two sheets side by side; the sizes, the
times, the two commas, the colours of the cuts, the note's words. The list is in the README's section.

→ **Not built:** a handle beside a cusp, a mirror, a funnel or a cross-cap (`o∞`, `o∗`, `o` with a funnel) has no
key; the first leg is a fade, not a motion; the cards' lengths and twists do not shape it.

→ **Not tried:** his phone, his iPad, Safari. Chrome on the mini, at a desktop's size and a phone's, by day and by
night.

## Thu 10 Dec 2026, about 12:45, his note typed in the session: Unfold for more of the catalog; the transition on some wallpaper groups

(Session `f8b2e7e6`, on the Intel. README: "Unfold on a surface of the sphere" and "The tube, the band, the
handle and the pouch become their sheet by a motion".)

> 1. Try to implement unfolding functionality for some other shapes in the catalog.  2. Some of the wallpaper
> groups: the transition is a little clunky. Make the transition better.

→ **The first half, built** (Thu 10 Dec 2026): the surfaces of the sphere. A surface that is a kaleidoscope's
cell doubled unfolds on a globe: `532 432 332 22N NN`, the kaleidoscopes `∗532 ∗432 ∗332 ∗22N ∗NN ∗`, and `3∗2`,
`2∗N`, `N∗`. That is twelve of the catalog's fourteen spherical entries, and the catalog stands at 58 of 103
(it was 46).

→ **His to judge (the first half):** which shapes he meant (he named none; I took the sphere's); the globe has
no outline and no back, and a pattern of few copies forms partly on its far side; a flap swells, goes flat
half way and closes over the globe, and large flaps swing far out; a kaleidoscope's first leg is no motion; the
comma's size, and the dome's comma on its flank; the seconds.

→ **Not built (the first half):** `×`, `N×` and `1`; a motion for `NN` and `N∗`; the four bad ones, the
friezes, the rosettes; the 32 hyperbolic entries with a cusp, a funnel, a cross-cap or several mirrors.

→ **Not tried (the first half):** in hand, his iPad, Safari; seen as stills along the rail, not as it plays.

→ **The second half, built** (Thu 10 Dec 2026). Six flat surfaces only cross-faded from the page's figure to the
surface that is cut. Four now go there by a motion, each point from its place on the figure: the tube `**`, the
Möbius band `*x`, the torus `o` (the ball with a handle becomes the ring) and the pouch `22*`.

→ **His to judge:** which surfaces he meant (he named none; I took the ones that faded); The Folding's band has
the other twist on this page, since the page's band and The Folding's were mirror images; the band and the ring
are turned a quarter in the picture's plane, and their tiles with them; the leg takes 2.4 s where the fade took
1.5 s; the shapes on the way are straight blends of the two figures.

→ **Not built:** the Klein bottle `xx` and the cross-cap `22x` still fade.

→ **Not tried:** in hand, his iPad, Safari; seen as stills along the rail, not as it plays.

## Thu 10 Dec 2026, his notes typed in the session: Time + Color

(Session `e838d1af`, on the Intel, Thu 10 Dec.)

> I want a new selector for Jets called Time added to https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-cut.html .
> add a new controlled to select colors for the colorings for their color groups. I want you to replace multiscale
> checkbox (shoudl be fixed to off by default) by new control which allows me to specify coloring of the group. I want
> to implement a subset of colorings in https://github.com/vbulatov2011/colorsym-catalog with a simplified notation
> which only allows cyclic colorings. Two aspects of the control:
> 1. I want to see the list of generators, and then for each generator, I specify an offset.
> 2. The colorings are cyclic, so I can do an offset. For each generator, it can give me a choice of what offset to
> do under action of that generator. And then maybe I need a way to select.  When I click Time + Color, I have a
> dialog with two tabs: Type, Time, and another one called Color. I'll just have a list of generators there, and for
> each, I can specify an offset. Meanwhile, for colorings I can select an offset, but there is a checkbox which
> unlocks generic color permutations and the dialog there lets me select a permutation for each generator. Give a
> nice interface for selecting a permutation. Additionally, "Out of the 146 entries (145 distinct groups plus ∗238c)
> in your Fenchel–Nielsen catalog (famous-data.js), 20 distinct groups (21 / 146 entries counting ∗238c) can be
> generated with strictly fewer generators than their standard orbifold / Coxeter presentation (d(G) < s(G)), just
> like ∗632 dropping from 3 mirrors to 2 generators.". So in that case, I should have a selector which lets me select
> the minimal generator set.  For instance *632 has a regular set of three mirrors, but there is also another
> generator set. Hovering over the generator should help me visualize what the generator is doing geometrically.

> Note that it's both time and color. The time should specify an offset, like I've had in animations in
> https://yaroslavvb.github.io/animated-groups-fable/correspondence-p4g.html and find a periodic solution . So this
> may need a solver, we talked about the time-symmetric solver in https://spacesheep.dev/@yaroslavvb/clockwork-orbits

> feel free to use modal GPUs (check gyroscope for isntructions) to test out finding some intermediate solutions

→ **Built**: the key "Time + Color" in the list of prints of the Jets, where the Multiscale box stood (the page is
at one scale); a card with two tabs, Time and Color; each generator of the surface's group given an offset in
time and an offset of the colours, or with "Any permutation" a permutation; a row to choose a smaller set of
generators where there is one (`∗632`: "3 mirrors" or "mirror + 6-fold rotation"); the generator under the
pointer drawn over the picture; the address's `tc=`; and under a slider the assignment stays the same map of
the group. On the plane, the sphere and the hyperbolic plane. README, "Time + Color".

→ **"Find a periodic solution"**: measured first (README, "Does the film come round?": with mirrors the Jets'
film is periodic by itself, without mirrors not; the symmetry in time is off by a quarter on `∗632`). Then, on
Modal, a model fluid pushed by the page's own jets: Newton's method finds the film of the law at every viscosity
tried but one, stable or not, and a hand on the fluid (delayed feedback with the symmetry in it) finds it by
simulating ("A solver, tried off the page"; `tools/tc-solver`; $2.4). Then that hand **in the page**, on the flow
of a flat surface (`src/fluid-hold-gl.js`): with it every flat surface tried has a film that comes round and has
its law to within 3 to 10 hundredths of what it changes in half a period, `2222` to within 15 ("The hand on the
flow, in the page").

→ **The same hand on the hyperbolic plane and on the sphere**, that evening, after measuring that the fluid
alone has no periodic film there either (README, "The hand on the hyperbolic plane and on the sphere"): a table
baked for each generator on the hyperbolic plane; the sphere's own engine given its own pull, and its eddies of
noise left out under an assignment. With mirrors a hyperbolic film has its law to the measure's floor, without
them to within twice it; a sphere's film to within 12 to 24 hundredths of its half-period change (it was a third
to a half).

→ **Open, his to say**: whether the hand should have a key (it is on by itself: 1.2 a second on a flat surface,
3 elsewhere); a sphere's Jets without their eddies under an assignment; a readout of how well the film comes
round; a film found by Newton's method played in the page; a control for the period; cusps and funnels; the
finer fluid of a zoom's window, which is not held.

(His note of Wed 9 Dec, 17:18, a subgroup selector for colourings: a colouring is given here by its generators'
values, not picked from a list of subgroups. That note stays open.)

## Fri 11 Dec 2026, by voice in the session: check colour and time, offsets in more animations, a simpler animated print

(Session `e838d1af`, on the Intel, Fri 11 Dec.)

> Double-check that the color and time were correctly, and see if that— if the offsets can be added to more so I
> won't extend the coverage of animations which have offsets. Additionally, can you add another pattern in addition
> to jets which has an animation component? And it should be much simpler animation, maybe like spinning spirals
> something that I can see something that's much more obvious. So maybe I think earlier I had an animation of
> something filling up, like the bucket slowly filling up, and then emptying from the other side, so I can— well,
> like a continuous thing. So add another layer that's there specifically to illustrate animation symmetry. I'll
> look at the animations I've used for the animated groups fable.

→ **A new print, "Clocks"** (README, "Clocks: a print that has an assignment's law exactly"): one comma in every
copy of the surface's piece, filling and emptying once a period, after the Animated Groups site's own "comma,
one-way wipe" (`docs/js/motif.js`), which is the bucket he remembered. It takes the assignment of Time + Color and
has it exactly. Not a spinning spiral: that site's own note on why a turning marker cannot be read inside a
pattern that has turns.

→ **The double-check**: the law for every generator as typed into the card, in the model (18 cases, three
geometries) and on the screen (0 or 1 place in 185 to 301 differs); and the Jets' own test now asks for the
colour as well as the time. Nothing was found wrong.

→ **Offsets in more**: the Clocks take them, also on a surface with a cusp or a funnel, where the Jets cannot
yet. The Geodesics could take them as the Jets do; the Ripples not without another schedule (their pebbles fall
on points that the group's turns keep in place). Neither is built.

## Fri 11 Dec 2026, typed in the session: the UI suggestions of his voice notes, and polish

(Session `11c0ea7a`, on the Intel, Fri 11 Dec.)

> go through UI suggestions in my voice notes for fenchel nielsen and apply UI suggestions + necessary polish

His spoken notes of Thu 10 Dec (from 11:13) and of Fri 11 Dec (to 11:04) were read from the check-ins page. The
ones that suggest something about the interface follow, each with what became of it. README, "Notes on the
interface: one press of Unfold, gray scissors, no dots, the catalog's swipes, a generator drawn alone".

### Thu 10 Dec 2026, 17:28: no adjustable parameter, a gray cut button

> I'm back to Fenchel Nielsen. I think if an orbifold has no adjustable parameter, the cut button should look
> grayed out. And when I click it, maybe it'll give a message, something like no adjustable parameters.

(Spoken; "a Norbifold" and "look great out" in the first transcription, "greyed out" in the second.)

→ **Built.** Where nothing is left to cut and there is no card, the scissors are gray, and a press brings the
words "No adjustable parameters" over the key for a moment.

→ **His to judge:** which surfaces count (nothing to cut and no card); the gray; how long the words stay; and
that the key no longer puts the names of such a surface's features on its pattern (an address with `dec=1` does).

### Thu 10 Dec 2026, 17:29: unfold and tile at one press

> Right now, to unfold and tile it requires two presses of a button. Make it so that it's just a single press.
> Maybe there is, like, a pause in the middle before the tiling, but it should happen autonomously. I don't need to
> hunt for the button to press things twice. This is feedback for Fenchel Nielsen.

→ **Built.** One press plays the surface to its tile, rests there 0.9 s, and goes on by itself to the pattern. A
press on the way stops it.

→ **His to judge:** the length of the rest. **Not built:** a setting for it; with reduced motion it is still two
presses.

### Thu 10 Dec 2026, 17:31: dots on the famous orbifolds

> Right now I have dots around the famous orbifolds. Instead of using a dot, maybe make it a little bit highlighted
> or make the other ones a little bit less prominent. So use a more subtle way of marking the ones with extra
> information. This was feedback for Fenchel Nielsen.

→ **Built.** No dots. A group with a history has its sign in a lifted ink (nearer to white by night, darker by
day); the others keep the ink every sign had, in a thinner hand.

→ **His to judge:** the first of his two ways was taken. The second, fading the others, was built first and
measured: at 0.66 of their ink every one of their signs read at under 4.5 to 1 against its key by night.

### Fri 11 Dec 2026, 10:15 and 10:18: the catalog's swipe down, and the swipe up

> Feedback to Fenchel Nielsen. On my computer, the right and the left swipes work on my trackpad, but the swipe
> down doesn't go up. So the swipe down should go up to... Go up a level of catalog and swipe up again should
> dismiss it.

> Feedback to Fenchel Nielsen on my iPad. Swiping down brings up the catalog, but swiping up should bring me back
> to the original orbifold tag I was looking at.

→ **Built.** On a trackpad two fingers down in an open bag go up to the kinds, and two fingers up bring the bag
back. Under a finger the pull down was there; the swipe up that brings the bag back is new.

→ **My reading, his to judge:** "swipe up again should dismiss it" as: the swipe up undoes the step up. It does
not close the sheet. On the kinds a swipe down on a trackpad closes the sheet, as a finger's pull does there.

### Fri 11 Dec 2026, 10:20: Time + Color's drawing is too noisy

> Feedback to Fenchel Nielsen. Right now when I use time and color there is a specification of what the operation
> does. I think it's too noisy so I should I should just highlight the mirror or the rotation generator. Don't draw
> the extra arrows showing what is showing the delay that's happening.

→ **Built.** With the pointer on a generator's row its own line is drawn, or its own centre, and no more: no
piece, no copy, no arrow, no travelling dot. In the Time + Color session's file (`src/tc-over.js`), its drawing
only.

→ **His to judge:** a slide of the plane, which has neither line nor centre, is drawn as its step, two dots and
the segment between.

### Thu 10 Dec 2026, 14:49: the pencil on `4∗3` is extremely thin

> Feedback to Fenchel Nielsen. I'm looking at the 4 star 3 in the JETS visualization. There's something wrong with
> the scale I'm drawing. When I draw with my pen, it seems like the stream is extremely thin. So I guess if I zoom
> in, yeah, I think the drawing scale is not off. The drawing scale should be proportional to the pixel size of my
> screen.

→ **On main when I read it** (the other session, `df6d3b60`, that evening). Measured: on his iPad's picture the
stroke was 1.8 px of the pencil's 14 at the middle on the build he had, and is 11.2 px now. Away from the middle
it still narrows with the tiles (7.2 px at 0.6 of the disc's radius). Nothing changed here.

→ **His to say:** whether it still reads thin away from the middle. The bound is one number, and raising it makes
the ribbon thicker in every tile.

### Thu 10 Dec 2026, 16:06: the name

> So to do for the Fenchel Nielsen I should really rename the Zorbi Flow and polish it up a bit.

(The other transcriptions: "re-rename the Zorbi flow", "rename the Zorbiflow".)

→ **Not done; asked of him.** Read as a note to himself that the page should be called "Orbiflow". The name is
uncertain in all three transcriptions, and it is the title of a public page.

### Thu 10 Dec 2026, 12:44 to 15:48: seven notes that main had when I read them

Built by the other sessions before this one read the notes. They are here for the record of his words.

> (12:44) I don't need explanation for the view selector like Poincaré disc, upper half plane. I just need the
> labels like Poincaré disc. Drop the description.

> (14:14) I just selected a whole bunch of 22222's on my iPad and geodesics is not one of the options there. I
> should try to make parity between different devices.

> (14:20) The selectors... I want to get rid of the words right now. There's like... words in stereographic, 3D
> globe, Peirce quincuncial. But basically I just need the name, I don't need the description.

> (14:23) I'm trying to do the cut on the 642 and I'm noticing that Q4, the angle, it's hard to click if it's a
> little bit in the back. I should extend the range... I should also be able to click on the name, not just the
> cone point.

> (14:38) (the line of the meter near the top: a development setting, a parameter of the page, on by default for
> his devices and off for everybody else, with a control to remove it)

> (14:43) I can go back and forward with right and left buttons on my iPad, but it's a little jittery, like the
> whole transition spread over three or four frames. It should be more frames.

> (15:48) FFF, the zip it up visualization and 3D viewer. There's no inertia, like I flick with my finger on my
> phone, it doesn't continue spinning. This needs to be uniform with other views.

(14:38 is given in short; the others as spoken, with the names of the views set right.)

### Fri 11 Dec 2026, 10:27: the Jets in the stereographic view look broken

> Feedback to Fenchel Nielsen. I'm looking at the star 223 on my iPad. The stereographic view of the jets seem
> broken. I have a circular thing in the middle and the thing outside. Yeah there's like a sharp transition but
> let's see the Peirce quincuncial works fine. The 3d globe works fine. The stereographic there's something wrong
> with the rendering of jets there. It's like a circular rotation inside and outside.

(No suggestion about the interface. It was looked at because it was there, and the cause was two lines.)

→ **Mended.** Play was on. The moving picture's second pass turned the far part of the sphere by a matrix that
the first pass had overwritten (`src/fluid-sphere-gl.js`), since the refactor of Thu 10 Dec, 10:34 (`c45070b4`).
README, "The sphere's Jets in the stereographic view under Play: one picture again".

### Fri 11 Dec 2026, 11:04: does the telemetry record the unfolding view

> Feedback to Fenchel Nielsen. The telemetry should also record where I was if I'm in the unfolding view, so the
> other views should also be recorded. Maybe it's already recorded, so double check.

→ **Checked: it is recorded.** An episode in the Unfold view says `mode: unfold`, `ui.unfoldOpen`, `ui.mainTab`,
has `unfold` among its actions, and its address ends in `unf=` with the place on the journey. Zip it up likewise
(`mode: zip`, `zip=`). Read from his own episodes of Thu 10 Dec, 14:47 and 14:48.

### Read and left

- To the sessions that have the engine (speed, sharpness, the fluid): Thu 11:13 (`2∗2` blurry when zoomed), 12:11
  (`3∗3` dragged at 45 frames), 14:07, 14:09, 14:17, 14:24, 14:32, 14:42, 14:45, 14:59, 15:04, 15:18, 17:25; Fri
  10:14 (jerks while Pebbles scroll on `632`), 10:23 (skips on `632` in the Jets with a time offset; cache
  something to scroll quickly).
- To the Time + Color session, which is building these now: Fri 10:29 (the rosette `4•` "has no generators to
  give offsets to", and it has one, the quarter turn), 10:30 and 10:32 (adding a time offset stretches what is
  shown, on `∞∞`, also under Play: "find a way to make it so that visually there is no change"), 11:01 (the Clocks:
  "the commas look kind of ugly ... use the sprite from the scrolls pattern").

## Fri 11 Dec 2026, typed in a session: design principles from the requests that kept coming back

*"Look at my voice notes when developing fenchel-nielsen-cut/orbiflow, specifically, look at the request which
kept coming back. Several times, I requested something which could have been done more automatically. Distill the
repeated requests into a smaller set of design principles, each one linking or each one giving an example of what
the design principle would have prevented. Basically, I want to give a set of design principles along with the
reasons why they exist. Which are specific to this project. For instance, often I found that when there was new
functionality being added, it wasn't tested in a particular thing. I need a better set of design principles so
that when I add features, I don't have to go back and fix it. Each design principle must come with the reason why
it exists there."*

**Written:** `DESIGN_PRINCIPLES.md`, beside this file. His 459 spoken notes of 2 to 11 Dec were read and tagged
one at a time: 413 of them point at something that was already on the page. One rule stands above the rest (a note
names a case; the work is the class) and eleven under it, each with its count, the dated requests that came back,
what it would have prevented, and what holds it in this code today. A table says what a new print, chart, surface,
pane, control, gesture, piece of state or meter must have before it ships. Root `AGENTS.md` now sends every
session that changes this page to that file, and the README's first lines link it. The same words as a page to
read on a phone, in tabs, with the counts drawn:
[on spacesheep](https://spacesheep.dev/@yaroslavvb/fenchel-nielsen-design-principles) (private).

**His to judge:** the eleven rules and their names; the four questions under "His to decide" there (the wheel,
Play across surfaces, quality in motion, a print over its frame budget); the point in `AGENTS.md`, which he had
not read when it went in.

**Not built:** anything the file lists as "Not built". No code of the page was changed.

**Found that afternoon, and said here because the paragraph above claims more:** root `AGENTS.md` reaches the
agents that read that name. Claude Code reads `CLAUDE.md`, and this repository has none, so a Claude Code session
here is given nothing of `AGENTS.md` unless it opens the file. **And the move:** his words the same afternoon,
*"We're moving the Fenchel–Nielsen to Orbiflow. … port these high-level lessons into that repo so that agents
working on orbiflow repo know how to work with things (especially the design principles)"*. The principles, a
`LESSONS.md`, a `REQUESTS.md` that goes on from this one, and a `CLAUDE.md` that links to its `AGENTS.md` are
in [`yaroslavvb/orbiflow`](https://github.com/yaroslavvb/orbiflow) since then; `DESIGN_PRINCIPLES.md` here says
so in its last lines.

## Fri 11 Dec 2026, typed in the session: the Unfold on a surface with a cusp

(Session `e838d1af`, on the Intel, Fri 11 Dec, while the Clocks print was being shipped.)

> add the Unfolding animation to surfaces with infinities like 23i

→ **A surface with a point at infinity unfolds** (README, "Unfold on a surface with a cusp"): the spheres with
cusps (`23∞`, `∞∞∞`, `2∞∞`, `222∞` and the rest), the kaleidoscopes with a corner at infinity (`∗23∞`, `∗∞∞∞`),
and cone points or a cusp inside one mirror (`22∗∞`, `333∗∞`). Thirteen of the catalog's entries; it stands at 71
of 103. The figure's horn becomes the pillow's needle, the needle runs to the disc's rim, and the copies round a
cusp are made by the motion round it.

→ **Not built**: a handle beside a cusp (`o∞`, `o∗∞`), funnels, the friezes.

## Fri 11 Dec 2026, 11:36 to 12:09: five more notes on the interface, spoken while the last were being built

(Session `11c0ea7a`; the ask of that morning covers them. README, "Five more notes on the interface: gray periods,
a frieze in its flat strip, drawings for two words, a thicker default, no Geodesics in the list".)

### 11:36: a period with no possible settings

> Feedback for Fenchel Nielsen in the Time and Color selector. If a period has no possible settings, gray it out.

→ **Built.** In the card's row "Period ÷" a count at which no generator can take an offset is gray and sets
nothing. A press on it is told why in the card's line ("No offsets in thirds of the period on this surface."), as
the gray scissors of his note of Thu 17:28 are. On `∗632`: 3 and 5.

→ **Narrowed, on purpose:** the counts of colours are not grayed. "Any permutation" can still set a count that no
offset can.

### 11:41: the friezes' default view

> Feedback to Fenchel Nielsen for the frieze patterns, make the flat strip the default view.

→ **Built.** The seven friezes open in the flat strip; the ring is the second view, and the address names it.
This turns back his note of Sun 6 Dec, 19:38, at his word.

### 11:42: icons for two words

> User interface feedback to Fenchel Nielsen. Replace the time plus color and viscosity words with appropriate
> icons in the jets selector.

→ **Built.** A clock, a plus and three circles for Time + Color; a drop for Viscosity. The words stay for a reader
of the screen and in the titles.

→ **His to judge:** the drawings.

### 11:47: the default viscosity

> Feedback to Fenchel Nielsen makes the default viscosity 50% higher.

→ **Built.** 0.75 where it was 0.5. An address that names no viscosity opens at 0.75 now.

### 12:07: two fingers on the trackpad zoom instead of rotating

> Feedback to Fenchel Nielsen. Yeah, something broke with my two-fingered navigation with the trackpad. It's now
> zooming in instead of rotating.

→ **Not mended: it could not be made to happen.** The page's own record of 12:07 to 12:08 has it on his Mac, the
globe of `532` in the Jets, on main's build of 10:10: slides read as a trackpad's, with neither Control nor ⌘ on
them, zoomed by the amount a slide zooms while a zoom key is held. A plain two-finger slide turns the globe on
that build and on the present one, in Chrome on the mini. The keys the page takes for it are Control, ⌘, Option
and Z, so one of them was taken as held.

→ **Mended in another session**, 14:46 (`691cf009`, "sync stuck-modifier trackpad fix"): the page takes Control,
Option or ⌘ on a wheel event only after it has seen that key go down, so a flag left stuck by the system or the
browser no longer turns a two-finger slide into a zoom. Not tried on his Mac.

### 12:09: the Geodesics

> Feedback to Fenchel Nielsen. I can get rid of the geodesics. Geodesics looks kind of weird.

→ **Built.** The Geodesics are out of the list of prints, which holds eight now. The page keeps the print, as it
kept the Pinwheels on 6 Dec: an address that says `print=geodesics` still opens it, and the list names it then.
This takes back the entry his ask of Tue 8 Dec, 22:40 brought, at his word.

→ **His to judge:** whether the print should go from the page altogether. He judged it that afternoon: "remove
geodesics" (the next entry).

### Read and left, spoken after 11:00

- To the sessions that have the engine: 11:24 (`∗532` jitters when first turned), 11:25 ("the dot animation"
  jerks when spun), 11:35 (ghosting on `23∞` near the cusp), 12:16 (ghosting on `4∗2` scrolled fast on the phone).
- To the session that has the Clocks: 11:01 and 11:27 and 11:43 (the commas "look kind of ugly": the Scrolls'
  sprite; then the paisley of the `∗×` unfolding, "still call it comma"; "I want to avoid this kind of sharp
  angles"), 11:48 (jerks on `3333` on the phone), 11:54 (things appear and disappear on `2∗`), 12:04 (ghosting on
  `24∞`; the rim of `23∞` blinks; "this kind of thing should be caught automatically").
- To the session that has Unfold: 11:40 (the tiling of a surface with many handles is noisy: "only do first the
  purple edge tiles then the orange then the pink").
- To the sessions that have the engine: 14:39 ("I just clicked the generator to rotate it and I was seeing a lot
  of ghosting around the edges").
- Withdrawn by him: 14:32 (one click on the views' key to open the list and step to the next view): "Actually,
  never mind. Ignore that. ... Don't implement it."

## Fri 11 Dec 2026, typed in the session: port to Orbiflow, and his answers

(Session `11c0ea7a`. README, "His answers of Fri 11 Dec 2026, and the move to Orbiflow".)

> port these changes into the orbiflow app, another session just moved it to orbiflow on github. For me to decide: 1. I like the icons 2. yes 3. remove geodesics. 4. The rename has been done by another session, so just merge the changes into there.

→ **The port.** Already done by the other session's sync of 14:46 (`0fd3d57` in https://github.com/yaroslavvb/orbiflow):
every line of the two shipments is there, renamed where Orbiflow renamed. `tools/pen-width.mjs` was missing; the
session that brought the principles over added it at 15:13 (`24d9063`).

→ **1, 2: approved,** and pinned as tests the same day (`test/tc-ui.test.js`, in both repositories).

→ **3: the Geodesics are removed,** from Orbiflow and from this page, with their module, programme, tools, tests and
checks. An old address that names them opens the surface's own print.

→ **4: the rename** was done by the other session (Orbiflow).

## Fri 11 Dec 2026, by voice, 10:23 to 12:04: the Clocks and Time + Color after he had tried them

(Session `e838d1af`, on the Intel. The notes of 10:29, 10:30, 10:32 and 11:01 were left to this session by the one
that reads his notes, and those of 11:43, 11:48, 11:54 and 12:04 by the entry above. What he had before him at
each was read off the page's own record of where he was.)

> (10:29) for the rosette 4-dot. it says this surface has no generators to give offsets to. ... There is a
> generator. It's a quarter turn, so it makes sense to give the time, it makes sense to give the time offsets to
> that surface as well.

> (10:30) When I'm adding time offsets, my scale jumps. It shouldn't jump. Right now I'm looking at infinite,
> infinity, and when I add plus one, it just stretches things. maybe make it-- find a way to make it so that
> visually there is no change. I don't want these jumps when I click plus one on the translation.

> (10:32) Also, something is wrong with the scale. I'm on the infinity, infinity, and I pressed play, so the film
> tab is just scrolling to the left. When I modify the time signature, it feels like, yeah, things stretch. The
> time stretches. So find a way to make sure that I can press play and, modifying the time and color controls,
> there is no apparent change in what is being shown.

> (11:01) The commas look kind of ugly. Use the scrolls under clocks, the animated clocks. Use the, the use the
> sprite from the scrolls pattern rather commas

> (11:43) The two-star comma view. The commas are quite blocky. I think I'm removing them, replacing them with
> swirls. But generally I want to avoid this kind of sharp angles in my visualization.

> (11:48) the animated clocks for the 3333 are actually, you can see on my phone, visible jerkiness. It's 58 frames
> per second, so I... this shouldn't happen.

> (11:54) I'm looking at the two star in the comma animation and when I'm scrolling things are appearing and
> disappearing.

> (12:04) I'm doing the 2-4 Infinity with animated commas and I'm seeing a lot of ghosting. ... This kind of thing
> should be caught automatically.

> (12:04) there is a weird 2-3 infinity in the animated commas when I hit the infinity point. The rim is blinking
> weirdly, but this is not showing up in [the] Ghosts.

("Animated commas", "the comma view": the Clocks print, which drew commas that morning. "Two star" was `2∗`, on the
globe, by the page's record.)

→ **The Clocks** (README, "Clocks", from "His notes on the first version"):

- 11:01, 11:43: the figure is the Scrolls' coil, drawn as a smooth curve through its points; the colour runs in
  along the band. No straight-sided figure is left above 14 px of reach.
- 11:54: every scroll is drawn as far as its chart shows it. On the globe a scroll with a point behind the limb was
  left out whole (of `2∗`'s four, none or one was drawn); it is cut off at the limb now. The class: every chart the
  Clocks have. The stereographic chart, Peirce's square (every tile, and round its branch points), Riemann's
  sphere, the unrolled rosette; the sphere with no symmetry and the sphere of one cross-cap, which had no scrolls.
- 11:48: 1.2 ms a frame under a drag of `3333` on the mini, where it was 2 to 8; `∗237` 1.3 where it was 11 to 17.
  Most of the cost was one call, `closePath`, on a path of thousands of figures.
- 12:04, the ghosting: the scrolls go through the picture's shutter. The pane's own on the hyperbolic charts, the
  flat plane and a frieze's ring; one of the Clocks' own on the globe and in the stereographic chart, and for
  Peirce's sliding square.
- 12:04, the rim: the same copies are drawn moving and still; the walk takes the largest first; a dot fades out
  by its size. The view counts every copy that comes or goes at once and tells the page's meter of pops.
- "caught automatically": `tools/clocks-sweep.mjs` drags one case of each chart, fast and slow, and fails on ghosts,
  on a shutter that is off, on a copy that comes or goes, on a sharp picture that does not come back; a section
  of the browser check holds his four cases.

→ **Time + Color** (README, "Time + Color", "His notes of Fri 11 Dec 2026 on the card and the key"):

- 10:29: a rosette has its turn, or its two mirrors, for generators; `4•` takes offsets in halves and quarters of
  the period. The class: every rosette, and the sphere of one cross-cap.
- 10:30, 10:32: with an offset put on, the fluid's fields are laid over the new torus as they lie on the surface;
  nothing is stretched. Measured on `∞∞`; under Play I looked at the stills, and my measure is too coarse there.
- 11:36, 11:42 (the gray periods, the two drawings): built by the session of the entry above, and kept as it
  built them.

**Narrowed, and why.** The shutter: not on the plane's projective disc, Riemann's sphere, the unrolled rosette, nor
in Peirce's square while the sphere itself turns; the pane has no blur there for a picture drawn in two dimensions,
and the Clocks' own covers the sphere's two charts whose maps have a formula. The meter counts the ghosts there.

**Not tried:** his phone, his iPad, Safari. All figures are from headless Chrome on the mini.

**His to judge:** the scroll's look and the fill along its band; where a scroll becomes a dot; the
two things the meter of pops is told not to count for the Clocks (README, "What the meters are told").

### Read and left

- To the sessions that have the engine: 10:23 (skips while `632`'s Jets scroll with a time offset: "I should figure
  out maybe how to cache something"). The entry above has the rest.
- 11:38 (the dot on the orbifolds with a history is still there): to the session that has the catalog.

## Fri 11 Dec 2026, by voice, 15:13 to 15:38: the Clocks at their first version; the Commas' figure

(Session `e838d1af`. Spoken while the second version of the Clocks was being checked. By the page's own record he
was on Orbiflow's copy, on his iPad, at its build of 14:46 (`0fd3d57`), which had the first version.)

> (15:13) Yeah, my clock animations are kind of low quality. The design principle isn't being followed.

> (15:15) I'm right now doing the half plane animation and at 4x speed things are rapidly appearing in the bottom.
> Yeah, actually I think it's reported as ghosts.

> (15:15) The clocks animation for OOO, it's obviously broken. Yeah, this clocks animation isn't that great.

> (15:38, for Orbiflow) I just zoomed in on the commas visualization and it looks a little blocky. So I'm going to
> make sure I reuse the Paisley one for the commas. Look at the Paisley visualizations [in] the unfolding.

What he had before him: at 15:13 `∗642` in the disc under a drag (and `3333` before it), in the Clocks; at 15:15
`433` in the half plane under Play at ×5.28, three colours and three times, then `ooo` in the half plane; at 15:38
`23∞` in the half plane in the **Commas** print, zoomed to ×5.

**The class.** Of 15:15: Play in every kind of chart, and every surface whose piece is as wide as the picture
(handles, funnels, several cusps: eighteen of the catalogue's hyperbolic entries). Of 15:13: what the principles ask
of a new print, each for the Clocks: the shutter (3), the sliders (7, and his rule of 30 Nov), the cost (8), the
meters (10), every chart (1).

→ **The Clocks** (README, "Clocks", "His notes of that afternoon"). The second version is on both pages now. On his
views: `433` under Play at his pace, 150 of 150 frames through the shutter, no ghost, no copy that comes or goes at
once; `∗642` and `3333` under a drag, no ghost. And what going through the principles found that the second version
did not have either:

- `ooo`: a scroll made to fill a piece as wide as the picture filled the picture. A scroll reaches 1 at most on the
  hyperbolic plane now.
- A third of a second at every step of a slider on `ooo` (the group's generators, which the Clocks do not read):
  found when asked for.
- Two copies of `ooo` came in at once under a fast drag: the walk goes on a tile's width beyond the picture.
- Under a slider every scroll turned over at once, sixteen times on a Length of `3333`: the scroll is not turned to
  find more room. `tools/clocks-slide.mjs` takes every slider of the pre-coded hyperbolic surfaces end to end.
- On the globe under Play the meter counted twelve pops in six seconds that the eye could not see: it is told the
  Clocks move by themselves, as the fluid does.
- `tools/clocks-sweep.mjs` has Play: his view, `ooo`, and one of each kind of chart.

**Narrowed, and why.** A surface of handles shows **one scroll to a tile**: `ooo` is one scroll in the middle of the
picture and specks round its rim. Several to a tile, where the Scrolls print stands its figures, is not built: the
places have to be tied to the surface's features so that a slider carries them. The slider sweep has the hyperbolic
surfaces and no browser; a Length of seven handles still has three leaps, where the fluid's ground itself comes and
goes. A rosette of more than twelve symmetries (`∗7•`) has no Clocks: they stand on the fluid's piece, which it has
not, and its list does not offer them.

**Not tried:** his iPad, his phone, Safari.

**His to judge:** the scroll's most (1); that it is not turned to lie along a long piece (`3333`: 0.86 where a
turned one reached 1.15); what the meter is told not to count for the Clocks, four things now.

→ **The Commas' figure** (this note and 11:27, "still call it comma, but use this Paisley pattern instead"): **not
built** in this shipment.
