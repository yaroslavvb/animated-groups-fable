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

What it draws now. The lattice is (1, 0), (t, 1). The stripes (six, in a ramp of the paper's teal) run along the
tile's second edge, so they lean with the lattice and never break; one Classification-page comma sits in the middle
of each tile, carried and never sheared. On the torus the blue loop goes round the tube and the plane's (x, y) sits at
u = x − t y round the tube, v = y the long way, so the stripes, the comma and the amber edge stay put. What shows the
twist in both panes: the plumb line from a lattice point, square to the loop (ink), and the piece of the loop between
where it lands and the next lattice point (purple, length t). On the torus the plumb line winds t of a turn round the
tube; at t = 1 the lattice is square again and it has wound once: a Dehn twist. A pattern with no breaks cannot itself
wind on the torus by a part of a turn (it would miss itself at the cut), which is why a line with a free end does.

Play runs the twist from 0 to 1 and back, 9 seconds each way; touching the slider stops it.

Choices he has not seen: the palette is reused, the renderer is not (a 60-line WebGL torus with a canvas texture, so
the page stays one small file); Twist only, 0 to 1, no Length; light theme only; a drag turns the torus, nothing zooms.
`window.__twist.set(t)`, `.play()`, `.stop()` drive it from a console or a check.
