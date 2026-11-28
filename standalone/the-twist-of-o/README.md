# The twist of o

His ask, Sat 28 Nov 2026: *"Create a page called "the twist of o", which allows me to visualize the twist parameter of
o orbifold. On the left I want to see a pattern which changes from square lattice to oblique lattice, and on the
right, I want to have this pattern on a torus, as a three-dimensional surface. Reuse color palette or visualizer of
…classification-of-surfaces#sym&k=o, but make a better pattern to visualize twisting, make it a minimal page"*.

- **Live:** https://spacesheep.dev/@yaroslavvb/the-twist-of-o (private) ·
  https://yaroslavvb.github.io/animated-groups-fable/the-twist-of-o.html
- **Code:** `index.html`, one file, no build, no dependencies. Copy it to `docs/the-twist-of-o.html` and to
  `~/spacesheep/yaroslavvb/the-twist-of-o/index.html`, then `spacesheep deploy . -m "…"` there.

What it draws. The lattice is (1, 0), (t, 1). A row of the plane is the torus cut along the blue loop; its print is
rigid (six stripes in a ramp of the paper's teal, one Classification-page comma) and row k is row 0 slid by k t, so
the stripes break by t where rows meet. On the torus the blue loop goes round the tube and the twist is spread evenly
along the tube: the plane's (x, y) sits at u = x − t y round the tube, v = y the long way. The stripes wind t of a
turn and miss themselves by t at the cut; the comma is carried, not sheared; the amber edge stays a circle. At t = 1
the lattice is square again and every stripe has wound once: a Dehn twist.

Choices he has not seen: the palette is reused, the renderer is not (a 60-line WebGL torus with a canvas texture, so
the page stays one small file); Twist only, 0 to 1, no Length; light theme only; a drag turns the torus, nothing zooms.
`window.__twist.set(t)` drives it from a console or a check.
