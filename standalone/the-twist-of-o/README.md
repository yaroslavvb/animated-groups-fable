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

What it draws now. The print is a honeycomb of regular hexagons, one unit wide. A torus of revolution is conformally
a rectangle, so it can carry regular hexagons only if the tile is a rectangle of them: the tile is 3 hexagons along
the loop by 8 rows, the lattice (3, 0), (3t, 4√3). (A tile whose own lattice is hexagonal, (1, 0), (½, √3/2), was
tried first: on the donut its hexagons are sheared by 30° whatever the chart.) The honeycomb is fixed in the tile's
own coordinates (u, v), so it leans with the lattice, never breaks, and is regular again at t = 1/3, 2/3, 1. One
Classification-page comma to a tile, carried and never sheared, shows what the period is. The torus's chart is
conformal: v the long way, u spaced round the tube by tan(θ/2) = k tan(π u), k² = (R + r)/(R − r), with R/r chosen so
that the tile fits at twist 0; so the hexagons are regular on the donut too, larger outside, smaller inside. What
shows the twist in both panes: the plumb line from a lattice point, square to the loop (ink), and the piece of the
loop between where it lands and the next lattice point (purple, t of the loop). On the torus the honeycomb, the comma
and the amber edge stay put and the plumb line winds t of a turn round the tube; at t = 1 it has wound once: a Dehn
twist. A pattern with no breaks cannot itself wind by a part of a turn (it would miss itself at the cut), which is
why a line with a free end does.

Play runs the twist from 0 to 1 and back, 9 seconds each way; touching the slider stops it.

Choices he has not seen: the palette is reused, the renderer is not (a 60-line WebGL torus with a canvas texture, so
the page stays one small file); Twist only, 0 to 1, no Length; light theme only; a drag turns the torus, nothing zooms.
`window.__twist.set(t)`, `.play()`, `.stop()` drive it from a console or a check.
