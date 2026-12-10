# The twist of o

His ask, Sat 28 Nov 2026: *"Create a page called "the twist of o", which allows me to visualize the twist parameter of
o orbifold. On the left I want to see a pattern which changes from square lattice to oblique lattice, and on the
right, I want to have this pattern on a torus, as a three-dimensional surface. Reuse color palette or visualizer of
…classification-of-surfaces#sym&k=o, but make a better pattern to visualize twisting, make it a minimal page"*.

- **Live:** https://spacesheep.dev/@yaroslavvb/the-twist-of-o (made private on 28 Nov; on Tue 1 Dec 2026 it read
  anyone with the link, unlisted, and I do not know what changed it: `tools/ship.sh` prints what it is after every
  deploy) · https://yaroslavvb.github.io/animated-groups-fable/the-twist-of-o.html
- **Code:** `index.html`, one file, no build, no dependencies. `tools/ship.sh "<what changed>"` copies it to
  `docs/the-twist-of-o.html` and to `~/spacesheep/yaroslavvb/the-twist-of-o/index.html`, writes the film's page
  beside each, and deploys both spaces (`spacesheep deploy . -m "…"` in each folder); then commit and push.
- **The film** (the page playing itself, for a video; "The film, and the video for Twitter" below): add `#film=1` to
  the page's address, or open the film's own page: https://spacesheep.dev/@yaroslavvb/the-twist-of-o-film (anyone
  with the link; space `85484a11-928b-4f9a-a638-030aa453f283`, folder `~/spacesheep/yaroslavvb/the-twist-of-o-film/`) ·
  https://yaroslavvb.github.io/animated-groups-fable/the-twist-of-o-film.html (`docs/the-twist-of-o-film.html`). Both
  are made from `index.html` by `tools/film-page.sh <out.html>`: make them again whenever the page changes. The
  video is drawn from the page by `tools/video/`.

**The page now** (after 30 asks; the rest of this file is how it came to be, each ask in his words, in order).
Two panes and three sliders, no other text. Left: the wallpaper, one hexagon and one comma to a tile of the lattice
(1, 0), (t, √3/2), one tile outlined. Right: one torus, the same at every twist, carrying that print; on it the blue
loop, and the amber cut, which the Twist slider winds round the tube (straight round, along the torus's very top, at twist 0). The stretch of the
loop between where the amber cut leaves it and where it comes back is purple instead of blue. The Unfold slider cuts
the torus along the loop into a tube and the tube along the amber cut into the flat tile, which ends up drawn exactly
as the outlined tile on the left. Each slider has Play (once to the end, then back), a reset, three small pictures
for marks (rectangle, hexagon, rectangle; torus, tube, tile) that can be pressed, and answers to two fingers sliding
sideways on a trackpad. The twist shows no number and catches slightly at ½. The third slider, Wiggle, lets the amber cut stray from the
straight line in three waves: the same print, the same torus, a tile with two wavy edges. Every line, of the print and of the cuts, is drawn with one pen. The rows of the wallpaper
fit at twist ½ only. The page can also play itself, as a film of 25 seconds on a square stage (`#film=1`), and a video
for Twitter is drawn from that.

His second ask, the same day, on the first version (rigid striped rows that broke by t where rows met, and at the cut
on the torus): *"Change the twist pattern so that there are no breaks, and add a play button so that I can just play
it and see the twists evolve continuously."*

His third ask, the same day, from the page's board on Spacesheep: *"can you change the default pattern and starting
twist to be a hexagonal lattice, with proper hexagon pattern on both the 2d and the donut"*.

That was built as a honeycomb with a 3 x 8 hexagon rectangular tile (regular hexagons on a round donut need a
rectangular tile; commit `51abebdd`). He then asked whether a single hexagon on the torus could unfold to the
hexagonal lattice, and, fourth ask, same board: *"make it a hexagon, and add unfolding control like is done in
…the-folding#g=o&tile=0 to show how cutting, unfolding and stacking generates hexagonal lattice"*.

What it draws now. The lattice is (1, 0), (t, √3/2): hexagonal at twist ½, where the page opens. The print is fixed in
the tile's own coordinates (u, v): one hexagon about the tile's middle (three edges, two vertices on the torus), so it
leans with the lattice and never breaks; one Classification-page comma to a tile, rigid in the plane (so it leans on
the torus). The plumb line from a lattice point, square to the loop (ink), and the piece of the loop between where it
lands and the next lattice point (purple, t of the loop) show the twist.

The Unfold slider (0 to 2; `&j=` in the address) is one journey in the 3D pane, all of it closed formulas
(`buildSurface`). His fifth ask, same board, on its first version (the piece was re-centred, turned and warped on
the way, and the eye swung to straight above while it unrolled): *"simplify the unfold, right now there's quite a bit
of movement of the unfolded part, try to make it easier to visualize to reduce amount of movement while unfolding"*.
So now one point never moves, and the tile ends flat in the plane that touches the torus there.
That point is a quarter of the way round from the cut (`VA`), on the right, so the cut is the nearest part of the
torus (his seventh ask, same board: *"Change it so that the cut is on the side facing the camera … so that when it's
cut I can see it being cut"*; before, the fixed point was opposite the cut, which so opened at the back) and the
tile still lies as the plane pane has it. His eighth ask, same board: *"The cut still ends up on the other side when
it's unfolded, so when the donut is unrolled, the cut should be facing the camera"*: the rings rolled out about their
top points, so the amber cut ran along the underside. Now the fixed point is the LOWEST point of that ring, the
amber cut runs along the top of the tube, and the tube opens upward onto the plane the torus rests on. The tile so
shows the face that was inside the tube. The print goes through the paper, and the torus's chart is turned over so
that this inside face reads as the plane pane does; seen from outside, the torus carries the print in a mirror (the
comma's hand, the sense the plumb line winds). The comma sat under the torus until it was unrolled (since his twenty-sixth ask it sits on the outer side: see
"Where the print sits"). 0 to ½: cut along the blue loop, the tube straightens along its tangent at that point and
shrinks to its true length, and the twist is let go (each ring turns about the axis, the middle one not at all), so
the plumb line lies straight along the top. ½ to 1: cut along the amber helix, every ring rolls out flat about its own
lowest point. The eye keeps the reader's view through both, only gliding from the torus's middle to the tile's and
drawing back a little. 1 to 2: copies of the tile slide out from under it to their lattice places, ring by ring,
while the eye rises to straight above and draws back until the pane shows what the plane pane shows. The round torus
is not the flat one's shape, so lengths change in the first half; from the tube on, everything is to scale.

The checkbox "Keep the pattern fixed on the torus: the twist only moves the cut", ON by default (`&r=0` is off).
His tenth ask, same board: *"add a checkbox which allows me to remove distortion on the twist … the twist changes how
the cut is made, but the pattern is not affected. At the twist of 1/2, I should get regular hexagonal lattice, but at
other twists, there would be some mismatches … the pattern on the cylinder does not change with the twist, only the
cut changes, the pattern is unfolded as is"*; and his eleventh, on its first version (print fixed on the tube only,
the torus's print still leaning with the twist, and the twist let go while unfolding): *"the twisting is done
incorrectly as the cut remains level and the twist is applied while unfolding. Instead I should treat the cut as a
virtual cut along a physical torus, so "twist" should move the location of the cut on the torus, while the torus
pattern remains unchanged."*

With it on, there is one physical torus, the same at every twist: the one that carries the regular honeycomb (a tube
with the strip 0 ≤ y ≤ √3/2 of it, its ends glued half a turn apart, so the print is whole across the blue loop).
The twist does nothing to it. It only says where the amber cut runs: from the lattice point on the loop once round
the torus, t − ½ of a turn round the tube, back to the loop t along it. In the mesh's terms (`buildSurface`, `a0`)
the tile's own (u, v) is laid on that torus at the tube angle u + (t − ½) v. Unfolding lets go only of the torus's
own half turn, the same at every twist; the tube neither changes nor turns with the twist (the plane's line x = 5/8, x = 1/2 since his twenty-sixth ask,
is its lowest line). The tile is unrolled and stacked as cut: in the plane row k is the strip slid by k t, so the
rows fit at ½ and miss each other elsewhere. With it off, the print leans with the lattice and never breaks (the
second ask), the cut stays level on the torus, and the twist is let go while unfolding.

**Play and reset.** Each slider has its own Play (his sixth ask, same board: *"unfold should also have play
button"*) and, beside it, a small reset. How they behave now is his twenty-first ask: *"If I press Unfold, it should
play at the end and stop, and when it stops, the play button should change to the reverse play button. Clicking the
button plays it in reverse. Have the same behavior for the twist slider. I should also have a little reset button
for both, that scrolls the slider to the beginning and resets the direction."* So (`player()` in the page):

- Play runs the slider once to its end and stops (the twist in 4.5 seconds, the unfolding in 3.5; twice that until
  his twenty-fifth ask). The button then shows
  a triangle pointing back; pressed, it plays back to the start and stops, and shows the forward triangle again.
- A player has a direction, and its button shows it while it rests: at an end only the way back is left; anywhere
  between, it is the way it last went. So a pause, or a hand on the slider, in mid course leaves the direction alone,
  and a slider dragged to an end turns the button round.
- Reset (the round arrow): the slider back to the start and the direction forward, whether it was running or not. It
  is dimmed while there is nothing to reset.
- Touching a slider stops its Play; the two can run together.

**Bare controls** (his twenty-fifth ask: *"Have both of these animations play twice as fast, and also remove the
explanatory text at the bottom. Also, remove that checkbox about keeping the pattern fixed. This should now be the
default behavior. Also, simplify the labels on the scratch scrollbars. Maybe just use an icon, rectangular or
hexagonal, instead of words. Have little symbols for the corresponding lattices, and for the unfold, also have
symbols or shorter keywords."*). So:

- both Plays take half the time;
- the legend under the sliders is gone, both wordings of it, and nothing on the page says what the colours are;
- the checkbox is gone and the print is fixed on the torus. The print that leans with the lattice (the second ask) is
  still drawn if a link asks for it, `#r=0`, or a check does, `window.__twist.setRigid(false)`; nothing on the page
  leads there, so wherever this file says "the checkbox", read "that link";
- a slider's marks are small pictures in place of words: for the twist the cell of the lattice at that twist, a
  rectangle at 0 and at 1 and a regular hexagon at ½; for the unfolding a torus, a tube and a tile. Each has its
  words as a name for a screen reader and as what the pointer shows when it rests on it. The value's read-out beside
  each slider stayed (a number; torus, cutting, tube, unrolling, tile).

Not asked for, mine: a mark can be pressed, and puts its slider exactly there, and it is lit while the slider is
exactly there. The hexagonal lattice is twist ½ and nothing near it, and a trackpad does not land on ½.

**Wiggle: the cut off the geodesic** (his twenty-ninth ask: *"Add the third slider something like "Waviness" (maybe
come up with a better name), which allows the cut to deviate from the geodesic."*). The name is mine: Wiggle, one
word like Twist and Unfold, and it fits the column the names stand in; Waviness, Wave, Slack and Meander were the
others. It is one word to change (the label, and "the wiggle" in the buttons' names).

What it does. The amber cut is a geodesic: straight in the plane, from one lattice point to the next. With a wiggle
w it leaves that line: in the tile's row v it is w · 0.1 · sin(2π · 3 v) off it, measured along the loop (`wig`,
`WAVES`, `WIG`): three whole waves on its way round, a tenth of the loop to either side at the most, nothing at the
two ends. It is still one curve from the lattice point to the lattice point, and since it is a graph over v its copy
one tile on never meets it, so what lies between the two is still one tile of the same lattice. Nothing else changes:
not the print, not the torus, not the wallpaper. Only where the cut runs, and so the tile's outline: its two amber
edges are the same wavy line. On the torus the cut wanders to either side of where the straight one ran (at twist 0,
in and out of the crest); the tube is cut along it and unrolls into the tile with the wavy edges, which is the one
outlined in the plane pane.

How. The mesh was the tile with straight edges. Now each of its rows starts where the cut crosses that ring
(`lowest(v) - wig(v)` in `buildSurface`) and reads the texture from there (its u is the mesh's own plus `wig(v)`,
a buffer rewritten when the wiggle changes), so the texture wraps round u, which it could not before; along v it
still does not. The texture itself and the print are as they were. The cut's line is drawn along the wavy curve in
both panes from the one list (`tileLines`, which now gives each line as points), as one ribbon of the pen
(`strokeLine`): a stroke for every piece and a dot for every joint drew the same in five hundred fills and took a
frame of the twist's Play to 17 ms on the Intel's own graphics; the ribbon takes it to 10, and a frame of the
wiggle's own Play to 8. The plane pane cuts its marks off at the wavy tile.

The slider is like the other two: Play (3.5 seconds, once, then back), a reset, two marks to press (a straight
line, a wavy one), two fingers on the trackpad, `&w=` in the address. No number.

**No number, and a catch at ½** (his twenty-seventh ask: *"For the twist slider, I don't need the numeric indicator of
magnitude of twist. Also introduce slight snapping around the hexagonal grid."*). The read-out beside the Twist
slider is gone; its place in the row is kept, so the two sliders still line up, and the unfolding keeps its word. The
catch (`caught` in the page): within 10 px of the knob's travel from ½ the twist is ½ itself, and from there out to
30 px it eases back to what the hand asks, so nothing jumps on the way in or out. It acts on a hand on the slider, where the knob goes onto the mark as well, and on two fingers on the
trackpad, where what the fingers ask is kept apart from what the catch makes of it (`asked` in `scrub`): counted from
the caught value, a slow swipe could never leave. Play, the arrow keys and a link pass ½ without it (the keys step
onto ½ by themselves, and a catch would hold them there). The hexagon under the slider lights while the twist is
exactly ½.

The catch was first counted in twist, 0.008 held and 0.024 of reach: 6 px to each side on the desktop's 794 px slider,
and under 3 px on a 358 px one (a phone, or the page in a narrow frame). Within the hour he asked again (his
twenty-eighth ask: *"add slight snapping of the twist bar to the hexagonal grid"*), and I take it that he could not
feel it. So it is counted in pixels now, the same on any slider, and a little more of it. A real drag, the mouse
held down and moved 4 px at a time, holds at ½ for the mouse 8 px to either side of the middle on both sliders, in
Chrome and in WebKit.

**A trackpad over a slider** (his twenty-third ask: *"When I'm hovering over the unfold/fold and twist scroll bars, I
should be able to scroll forward and backward with two fingers on my trackpad"*; `scrub()` in the page). With the
pointer anywhere on a slider's row, two fingers sliding sideways move it:

- the knob goes the way the fingers go, and as far as the page would have scrolled, so a flick carries it on. The
  page assumes "natural" scrolling, a trackpad's default; Safari says when it is off, and the page then turns the
  reading round; Chrome does not say, so there, with natural scrolling off, the knob goes against the fingers;
- a swipe up or down is left to the page. The page is taller than most windows and has to scroll, and inside
  Spacesheep's viewer it cannot even tell whether it does, so it must not take those. Which of the two a swipe is, is
  settled as it starts and kept through its after-glide, unless it plainly turns;
- a sideways swipe is taken even with the knob at an end (left to the browser there, it would go back a page);
- it stops that slider's Play, as a hand on the slider does; a mouse's wheel with shift held does the same.

On a screen narrower than 720 px a control takes three lines (buttons, name and value; the slider at full width;
its marks), where the first versions squeezed a 130 px slider and overlapping marks into one.

What went before, for the record. His thirteenth ask: *"for the unfold, skip the stacking, just do a single unfold.
Also, for the twist animation, instead of back and forth, loop it by scrolling back to beginning"*: the Unfold slider
ends at the flat tile (0 to 1; `JMAX`; the stacking described above, 1 to 2, is still in the code and is drawn if
`JMAX` is 2), and the twist's Play looped from 1 back to 0 (it no longer does). His seventeenth: *"The unfolding
animation should just play once to the end and stop, no looping"*.

**The torus that is drawn is glued straight, and the page opens at twist 0.** His fifteenth ask, same board:
*"Change the pattern so that the starting point is rectangular, but also the pattern is changed so that the cut goes
in a straight line around the torus and ends in the same place (currently this happens for twist=1/2)"*. I first
changed the print itself to a rectangular cell (commit `58822eb2`); his answer: *"No, I want to keep the original
hexagonal pattern. The two-dimensional thing should remain unchanged. What should change is how it's drawn on the
torus."* So there are two constants now. `T0 = 0.5` is the twist the print is made for: the hexagon, rows that fit
at ½ in the plane, as before. `GLUE = 0` is the twist of the torus that is drawn: the tube carrying the strip of the
honeycomb is closed up straight, not half a turn round as before (`GLUE = 0.5`). On it the amber cut of twist 0 runs
straight round and closes, the cut of twist t winds t of a turn round the tube, and nothing is let go when the torus
is straightened. The price: the hexagon print is not whole on this torus; across the blue loop it is half a hexagon
out, at every twist (the same mismatch the plane shows between rows at twist 0).

The two panes mark the tile the same way (his sixteenth ask, same board, with a screenshot of the plane pane zoomed
in: *"don't show the big black dots on the leftmost panel, the look of the leftmost and the rightmost panels should
match each other as close as possible"*). No dots anywhere now (lattice points, tile corners, the plumb line's
landing point), no arrowheads; the plane pane draws its tile's amber, blue, purple and plumb lines with the widths the
texture has (`DU`, in the loop's length), clipped to the tile as the texture's are; the print's lines have one width
in both (`HEXW`).

The plumb line is no longer drawn, in either pane, and the purple mark of the twist is a band beside the blue line,
not over it, as wide as the blue line is on the torus (his eighteenth ask, same board, with three screenshots:
*"There are some mismatches on the torus with respect to the blue and the purple lane. Have the twist add the purple
line to the pattern without overlapping with the blue line, and also have this extra purple line, the same width as
the blue. Also, drop a visualization of the single black segment to the right of the comma."*). The purple band runs
along the loop from where a cut going straight round would come back to where the amber cut does: its length is the
twist. Wherever this file still speaks of the plumb line, read it as that straight-round line, not drawn. His nineteenth
ask: *"In the 2D wallpaper, the purple looks much thicker than blue, but on the donut, it looks the same thickness."*
The blue line has a half on each side of the loop, and a flat tile shows one half at each of its two blue edges, so a
one-sided purple band as wide as the whole blue line was twice the blue in the plane. Now the purple has two halves
too, one on each side of the loop beside the blue (along the tile's top edge, and where that is glued to along its
bottom edge): equal to the blue on the torus and in the plane alike. His twentieth, with a zoomed screenshot of the torus:
*"There appears to be a small gap between purple and blue in donut. They should match more tightly."* The two bands
met at an edge that fell between texture pixels, so a hair of the ground showed through. Now the purple is drawn
through to the loop and the blue line over it, in both panes.

**Purple in place of blue** (his twenty-second ask: *"Okay, instead of drawing both blue and purple, half the purple
gradually replaces blue as I'm twisting"*; I read "half the" as "have the"). The twist is no longer a band of its
own beside the loop's line. A stretch of the loop's own line, t of it, is purple where it was blue: none at twist 0,
the whole loop at 1. Which stretch depends on the torus that is drawn, because the two sides of the loop must show
the same one:

- the pattern fixed on the torus (the checkbox on): from where the amber cut leaves the loop to where it comes back.
  On the tile that is the first t of the bottom edge and the last t of the top edge, one stretch on that torus;
- the pattern leaning with the lattice (the checkbox off; there the amber cut closes up at every twist): the last t
  of the loop before the cut, how far the tile's top edge is slid past its bottom edge. On the tile, the last t of
  both edges. (With the first rule this torus showed purple on one side of the loop and blue on the other.)

Both panes now paint the tile's marks from one list in the tile's own (u, v) (then rectangles, `tileMarks`; since
his twenty-fourth ask lines for the pen, `tileLines`), so they cannot differ: the amber edges too, which the plane pane used to draw up to a third thicker at large twists. Where
purple meets blue the purple runs one pixel on under the blue, so the join is exact and shows no ground. Two things
that put a line down the middle of the loop's band are gone with it: the texture no longer wraps (across the loop
its neighbour is not the torus's neighbour, so a wrapped sample bled the wrong colour in), and the normals at the
mesh's edges are taken over three points (the one-sided two-point ones shaded the two sides of the loop apart). The
legend under the sliders has two wordings, one for each setting of the checkbox; until now it described only the
first.

**Where the print sits round the tube** (his twenty-sixth ask: *"Move the pattern location in three dimensions so
that the starting cut lies directly at the top of the donut. Right now, it's shifted off diagonally. The entire
pattern should be rotated inwards a little bit on the donut, but the 2D pattern should stay unchanged."*). The cut of
twist 0, which the page opens with, ran an eighth of a turn down the outside of the tube: the print's place round the
tube was still the one that had put the cut of twist ½ on top of the ring that never moves, from the days the page
opened at ½. Now `LOW = 0`: the plane's line x = ½ lies along the tube's lowest line and x = 0 along its top, so the
amber cut of twist 0 is the circle along the very top of the torus, and the point where it meets the loop is the top
of the tube at the front. The whole print is turned an eighth of a turn inward with it; the plane pane and the flat
tile are as they were. What follows from it: at twist 0 the tube is cut exactly along its top and the tile unrolls
evenly to both sides; the hexagon's inside now covers the top of the far half of the torus; and the comma, which was
underneath, sits on the outer side of the far half, where its upper end shows as a dark edge along the rim.

**One pen for every line** (his twenty-fourth ask: *"Can you double-check the widths on the donut? The blue seems
considerably wider than the green, whereas on the 2D, they look to be the same width. Check this for consistency."*).
He was right. Seen from straight above at twist 0, the loop's line measured 46 px across by the hole and 98 px on the
outside, against about 14 for a line of the print and 21 for the amber edge. Three things had piled up:

- the two halves: a cut's line lies half on each side of the cut, and each half was drawn as wide as a whole line of
  the print, so that a tile's edges matched the print in the plane; uncut, on the torus, the loop was so twice as
  wide;
- the stretch: the torus is two and a half times as long round its top as the flat tile is tall (3.7 times on the
  outside, 1.4 by the hole). The loop's line was a band of the texture across that direction and was stretched by all
  of it; a line running the other way, the amber edge or most of the print, was not;
- and the band was 15 % taller than wide in the texture to begin with (which made it right in the plane).

Now every line is drawn with one pen, `stroke`, which measures on the surface as it is shown at that stage of the
unfolding (`lie`: how long a step of the tile's (u, v) is round the tube and along it, at each place). So a line is
as wide on the torus as on the flat tile, by the hole as on the outside, round the tube as along it. That holds for
the print's own lines too, which used to be up to twice as wide round the tube as along it; the print's shapes
(the hexagon, the comma) are stretched with the torus as before, only the weight of its lines is not. A cut's line is
one pen-width while the cut is not made, and its halves grow to a pen-width each as it opens (the loop's during the
first half of the unfolding, the amber edge's during the second): so a tile's edges are still as wide as the print's
lines in the plane, and the amber edge is now the same thickness at every twist (it used to thin as it leaned). After
the change the same view gives 14 px for the loop's line everywhere along it, 14 for a line of the print and 14 for
the amber edge (those two read off a 45 degree slope and turned upright).

The texture is 1024 by 2048 now: its rows run the long way round the torus, where a line across them was only a few
rows wide and came out soft. It is drawn afresh while the torus opens (the pen follows the stretch), which with the
taller texture costs about 5 ms a frame on the Intel's own graphics; a frame of the twist's Play costs 7.

The flat tile is seen as the plane pane shows its outlined tile: from straight above, at the same scale and in the
same place, at every twist (his fourteenth ask, same board: *"For the rightmost panel, I want to change the pattern
so that in canonical view, the comma has the same size as the comma in the pattern on the left, for all values of
twist"*; I read "canonical view" as the unrolled tile, where the comma was 2.4 times the left one's and changed with
the twist, because the pane zoomed to fit the tile). So while the tube unrolls the eye rises to straight above and
draws back.

Choices he has not seen: the palette is reused, the renderer is not (a 60-line WebGL torus with a canvas texture, so
the page stays one small file); Twist 0 to 1, no Length; light theme only. A drag turns the torus; so do two fingers sliding on a trackpad (wheel events: his ninth ask, same
board, *"For the donut I want two fingered rotation of the donut, using my touchpad on macos"*), and a pinch zooms
(ctrl+wheel in Chrome and Firefox, gesture events in Safari). So over the 3D pane a swipe no longer scrolls the page,
and a mouse wheel turns too. Checked with synthetic wheel events in headless Chrome, not on a real trackpad. A round-arrow button in the pane's corner puts the view back as the page opens with it (turn
and zoom); it shows only while the view is not that one (his twelfth ask, same board: *"add a reset icon to reset
orientation of donut to the original"*).

**Turning, since Thu 10 Dec 2026, is the Fenchel–Nielsen page's** (his ask that day: *"port surface controls from
…fenchel-nielsen-cut.html … currently twist-of-o the 3d rotation feels weird, it should be the same as in the
fenchel-nielsen"*). The azimuth-and-elevation turntable above (a drag of 0.45° a pixel, a wall at ±89° of elevation)
is gone. The view is a quaternion, turned by a copy of that page's `turn.js` (`standalone/fenchel-nielsen/src`): a
drag turns the torus 1:1, 0.008 rad a pixel, about the screen's axis across the drag, over the poles with no wall,
and a loop of the hand brings it home with no drift; let go while moving, it runs on and slows down (500 ms, the
release share of `release.js`). Two fingers sliding on a trackpad turn it (0.0045 rad a pixel); a mouse's wheel now
zooms, as there (`wheel-kind.js` tells a mouse from a trackpad); a pinch zooms; two fingers turning (Safari's
trackpad, or on the glass) turn the picture about the line of sight. While the tiles stack, the turn is a lean on top
of the view from straight above, forgotten when the journey moves, as before. `view.az`, `.el`, `.daz`, `.del` are
still read and set in degrees for `check.mjs` and `tools/video`. Left out of the port: that page's wheel smoother and
its touch-swipe momentum filter (here a touch drag turns 1:1 and flings like a mouse), and the arrow keys.
`window.__twist.set(t)`, `.setJourney(j)`, `.twistPlay` and `.foldPlay` (`.play()`, `.stop()`, `.reset()`, `.dir`,
`.running`) drive it from a console or a check.

**The film, and the video for Twitter** (his thirtieth ask, typed on Tue 1 Dec 2026: *"create an animation suitable
for twitter of Create an animation page for Create an animation page for https://spacesheep.dev/@yaroslavvb/the-twist-of-o
suitable for twitter. Going to use this to motivate the Fenchel decomposition, ie, coordinate system on a torus has
a twist parameter, and we can generalize this to coordinate systems more generally"*). I read it as both: a video
file for the tweet, and a page that plays the same animation.

*The film is in the page.* With `#film=1` in its address (or saved with `data-film="1"` on its `<html>`, which is
what the film's own page is: `tools/film-page.sh <out.html>`) the page lays itself out on a square stage and plays
itself, in a loop of 24.8 seconds:

| seconds | what happens | the heading says |
|---|---|---|
| 0 – 1 | the torus at twist 0, at rest | The twist of o |
| 1 – 3.3 | Unfold to the tube | Cut a torus along a loop: a tube |
| 3.3 – 6.2 | Unfold to the tile, a rectangle, and a second's rest | Cut the tube along a line: a tile |
| 6.2 – 8.6 | folded back to the torus | (the same) |
| 8.6 – 11.7 | Twist 0 to ½: the cut winds half a turn, the rows slide until the hexagons fit | Twist: where the line meets the loop again |
| 11.7 – 19.4 | at ½ it is unrolled again, into the leaning tile, and folded back | Twist ½: the hexagonal lattice |
| 19.4 – 21.8 | Twist ½ to 1 | Twist: where the line meets the loop again |
| 21.8 – 22.8 | at rest at 1 | Twist 1: the rectangular lattice again |
| 22.8 – 24.8 | Twist back to 0, where it began | The twist of o |

In a caption each word is underlined in the colour of the thing it names: the loop blue, the line amber, Twist
purple (the stretch of the loop that is the twist). `#film=2` is the film without captions: the heading stays the
title. A press anywhere holds the film; the next lets it go on.

*How.* `SCRIPT` at the end of the page's script is the list of acts (what moves, where to, how many seconds, what
the heading says from then on); `filmAt(s)` puts the page where the film is s seconds in, whatever came before, so
the same function serves the page's own clock and a video drawn frame by frame. Every act begins on a whole frame
of a video at 30 a second, and the last frame is a step short of the first: the video loops without a seam. The
twist eases in and out of each move; the unfolding's two halves ease by themselves, as on the page. Everything on
the stage is measured in `--u`, a 720th of the stage's side, so the film is the same picture at every size.

*What the film changes, and only while it plays* (nothing of the page itself is touched; all of it hangs on `FILM`):
- the stage: a square, the two panes side by side and taller than wide, the Twist and Unfold rows under them with
  larger marks and a knob that can be seen on a phone; no Play, no reset, no Wiggle row, nothing answers a hand;
- the pen is bolder (`DU` 0.02 for 0.014) and the plane is seen closer (`VIEW.half` 1.45 for 1.95: three hexagons
  across), both for a phone's width; the flat tile still lands at the plane pane's own scale and place;
- while the torus opens into the tube the eye comes closer (`CLOSER`: the zoom goes to 1.7 at the tube and back to
  1 at the tile), so the tube stays about as thick as it was on the torus instead of shrinking to a fifth of the
  pane's width;
- the address is left alone (the page does not write its state over `#film=1`); an address without `film` gives
  the page back.

*The video* (`tools/video/`): `capture.mjs` opens `index.html#film=1` in headless Chrome at 720 px square, twice
the pixels, calls `window.__twist.film.at(i / 30)` for every frame and saves it (744 frames of 1440 px, a minute on
the mini); `encode.sh` runs it and makes the MP4 with ffmpeg: H.264 High, yuv420p, BT.709, 1080 px square, 30 a
second, a silent AAC track, the index at the front, 3 MB. It also makes sheets of stills and lists the frames that
differ most from the one before (a jump would stand out: none does). It is a long headless capture: run it on the
mini (`run_remote --host mini --cd <folder with index.html, capture.mjs, encode.sh> -- bash encode.sh <tag> [--film 2]`),
not on the Intel. The MP4s are not in the repo: `~/drive.unsynced/artifacts/the-twist-of-o/video/` on the Intel
(`run.sh <tag>` there copies the three files to the mini, runs it and brings the video and the sheets back;
`both.sh <tag>` makes both cuts).

*A link's card.* The page says what it is to a site that unfolds a link (a description, `og:title`,
`og:description`, `og:image`, `twitter:card` large image), as the Fenchel–Nielsen "Pairs of pants" page does. The
picture is `docs/the-twist-of-o.png`, 1200 × 630: the two panes alone, in the film's look, at twist ½
(`node tools/video/poster.mjs index.html ../../docs/the-twist-of-o.png [twist]`; make it again if the look changes).
It serves the GitHub Pages address; a Spacesheep link's card is Spacesheep's own.

*Mine, not judged by him:* that there are captions at all (the page has no words, at his word; the film without
them is `#film=2` and was rendered too), and their wording; the order (unfold first, at twist 0, then the twist)
and the pace; the second unrolling at ½; the rewind from 1 to 0 to close the loop; a square of 1080 px; the bolder
pen, the closer plane and the eye coming closer at the tube; that Wiggle is not in the film.
*Not done:* no Length (the page has none); no sound; no version taller than wide; the film's page is not linked
from the site's menu or from the page itself.
Rendered on Tue 1 Dec 2026 from the page of that afternoon (`the-twist-of-o-captions.mp4`, `the-twist-of-o-bare.mp4`,
3 MB each, given to him in the session, posted nowhere). When the page changes, the film changes with it (it is the
page), but the videos are stills of that day: render them again.

**Checks.** `node check.mjs` (133 checks, about two minutes; Playwright from the Codex runtime, not a dependency of
the repo): the two players (once to the end in the time it should take, the reverse button, back, a pause, the reset, a
slider moved by hand, a link that opens at an end, the keyboard); that the page has no checkbox and no text under
the sliders, and that the marks are pictures which put a slider exactly where they stand; the catch at ½ (a slow swipe holds
there and gets away, the mouse near the mark lands on it, a real drag holds for the same few pixels on a long
slider and a short one, the keys and Play pass through); the wiggle (its slider, Play, marks, swipe and link; the
tile's edge a tenth of the loop off the straight line, the same in both panes; on the torus the cut gone out on one
side and in on the other); a trackpad's swipe over a slider, as wheel events (both ways, up and down
left to the page, the ends, natural scrolling on and off); the colour of the loop's line read off the plane's tile and off the unrolled
tile at the same places, at four twists and both settings of the checkbox; the pen (a stroke is the width asked
wherever on the torus and whichever way it runs) and the widths on the donut itself, measured in pixels from above
(the loop's line the same by the hole as outside, and the same as the print's and the amber edge's), and that the
cut of twist 0 runs along the torus's very top; the legend following the checkbox; the film (it plays by itself,
a press holds it, the same second gives the same picture whatever came before, every act starts on a whole frame,
the tile twice and the twist to ½, 1 and 0 exactly with the marks lit, nothing jumps from one frame to the next,
the last frame runs into the first, the stage is the largest square in four windows, no captions with `#film=2`,
the page saved with `data-film`, and the page itself untouched); nothing
wider than the screen at 320 to 1200 px; WebGL; the link card's tags. On Sun 29 Nov 2026
it passed in headless Chrome on the Intel and in Playwright's WebKit 26.5, Safari's engine, on the M5: the Intel has
no WebKit, so copy `index.html` and `check.mjs` to the M5 and run `BROWSER=webkit node check.mjs` there with the
Codex runtime's node. Until then the page had only been looked at in Chrome. Not checked: a real trackpad (every swipe above is a made-up
wheel event), a real phone, Safari itself.
