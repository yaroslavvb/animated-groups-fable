# The twist of o

His ask, Sat 28 Nov 2026: *"Create a page called "the twist of o", which allows me to visualize the twist parameter of
o orbifold. On the left I want to see a pattern which changes from square lattice to oblique lattice, and on the
right, I want to have this pattern on a torus, as a three-dimensional surface. Reuse color palette or visualizer of
…classification-of-surfaces#sym&k=o, but make a better pattern to visualize twisting, make it a minimal page"*.

- **Live:** https://spacesheep.dev/@yaroslavvb/the-twist-of-o (private) ·
  https://yaroslavvb.github.io/animated-groups-fable/the-twist-of-o.html
- **Code:** `index.html`, one file, no build, no dependencies. Copy it to `docs/the-twist-of-o.html` and to
  `~/spacesheep/yaroslavvb/the-twist-of-o/index.html`, then `spacesheep deploy . -m "…"` there.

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
comma's hand, the sense the plumb line winds). The comma sits under the torus until it is unrolled. 0 to ½: cut along the blue loop, the tube straightens along its tangent at that point and
shrinks to its true length, and the twist is let go (each ring turns about the axis, the middle one not at all), so
the plumb line lies straight along the top. ½ to 1: cut along the amber helix, every ring rolls out flat about its own
lowest point. The eye keeps the reader's view through both, only gliding from the torus's middle to the tile's and
drawing back a little. 1 to 2: copies of the tile slide out from under it to their lattice places, ring by ring,
while the eye rises to straight above and draws back until the pane shows what the plane pane shows. The round torus
is not the flat one's shape, so lengths change in the first half; from the tube on, everything is to scale.

The checkbox "Keep the pattern as it is on the tube" (`&r=1`; his tenth ask, same board: *"add a checkbox which
allows me to remove distortion on the twist … the twist changes how the cut is made, but the pattern is not affected.
At the twist of 1/2, I should get regular hexagonal lattice, but at other twists, there would be some mismatches …
the pattern on the cylinder does not change with the twist, only the cut changes, the pattern is unfolded as is"*).
With it on, the print is the tube's own: the strip 0 ≤ y ≤ √3/2 of the regular honeycomb, the same at every twist.
In the plane row k is that strip slid by k t, so the rows fit at ½ and miss each other elsewhere. The tube neither
changes nor turns with the twist (the plane's line x = 5/8 is its lowest line, always); only the amber cut moves
over it, and the tile is unrolled and stacked as cut. The closed torus cannot stay the same: its ends are glued with
the twist, so the print leans there and misses itself at the loop. With it off, the print leans with the lattice
and never breaks (the second ask).

Each slider has its own Play: the twist runs from 0 to 1 and back, 9 seconds each way; the unfolding from torus to lattice and back, 12 seconds each way (his sixth ask, same board: *"unfold should also have play button"*). Touching a slider stops its Play; the two can run together.

Choices he has not seen: the palette is reused, the renderer is not (a 60-line WebGL torus with a canvas texture, so
the page stays one small file); Twist 0 to 1, no Length; light theme only. A drag turns the torus; so do two fingers sliding on a trackpad (wheel events: his ninth ask, same
board, *"For the donut I want two fingered rotation of the donut, using my touchpad on macos"*), and a pinch zooms
(ctrl+wheel in Chrome and Firefox, gesture events in Safari). So over the 3D pane a swipe no longer scrolls the page,
and a mouse wheel turns too. Checked with synthetic wheel events in headless Chrome, not on a real trackpad.
`window.__twist.set(t)`, `.setJourney(j)`, `.play()`, `.stop()` drive it from a console or a check.
