# The quintic and the icosahedron

A visual tutorial: why the equation of degree five has no formula in radicals, and why the sixty turns of the
icosahedron, **532**, are the reason. One page, eight steps, six figures to play with, and the technical detail under
thirteen folds.

- **GitHub Pages:** https://yaroslavvb.github.io/animated-groups-fable/the-quintic-and-the-icosahedron.html (linked in
  `docs/index.html`, Developer)
- **Spacesheep:** https://spacesheep.dev/@yaroslavvb/the-quintic-and-the-icosahedron (space
  `1bc50093-3180-4516-8081-b03050d6ab5e`, anyone with the link, unlisted: his default for a page he asks for)

## The ask (Sun 6 Dec 2026, 17:31 PST, session `39eb483b`)

> Okay, I just learned of a nice connection from my Costa Hydral symmetry to showing that Quintic is no solution in
> terms of radicals, uh, create a compelling tutorial helping illustrate this kind of solutions. So I want to be able
> to highlight the link between group theory and algebra, and why—why this Costa Hydral group, uh, appears in this
> proof. Or why it's relevant here. So make a compelling visual, uh, tutorial, maybe hide excessive technical details
> below a dropdowns, and add interactive diagrams or mini games as necessary to help illustrate the concepts. Deploy
> this on pages and, uh, SpaceSheep

("Costa Hydral" is the dictation's spelling of *icosahedral*.)

## The line the page takes

The proof is Arnold's, by loops, on the family x⁵ − x + a = 0. The page keeps to plain words and gives the usual ones
in the folds: shuffle (permutation), pin (branch point), dial (a radical, counted by its clicks), blind to order
(abelian), family (subgroup), the same from every side (normal), layer (a proper normal subgroup with cyclic
quotient), peel, kinds of turn (conjugacy classes).

1. **The roots trade places.** Carry `a` round a loop and the five roots come back shuffled. Four pins; a loop round
   one swaps the middle root with an outer one; loops make all 120 shuffles.
2. **A radical is a dial.** Its n values turn together; clicks add, so a dial cannot tell `αβ` from `βα`.
3. **A formula is a tower of dials.** Cardano's formula for x³ − x + a, carried along with the roots. Four loops
   (east, west, and both back) return the square root and click the cube root: 6 → 3 → 1.
4. **One dial peels one layer.** The loops that leave a new dial still make a closed family, the same from every
   side, and the dial counts the rest. The octahedron **432** peels by marks, 24 → 12 → 4 → 2 → 1, with dials 2, 3,
   2, 2: the radicals of the quartic's formula.
5. **Five roots: sixty turns of an icosahedron.** √D brings 120 down to 60, and the 60 even shuffles are the 60
   turns of the icosahedron acting on five paints (the five tetrahedra in its faces).
6. **The icosahedron cannot be peeled.** A layer is made of whole kinds of turn; the kinds have 1, 15, 20, 12 and 12
   turns, and no closed family lies between 1 and 60. The game tries all 14 families.
7. **So there is no formula.** Ruffini 1799, Abel 1824; the fine print says what is claimed and what is not.
8. **What does solve it.** Klein, 1884: a root that undoes **532** as an nth root undoes **nn**, with two square
   roots.

## What is on the page, and what holds each claim

| on the page | what holds it |
|---|---|
| the roots as `a` moves; a loop round the pin in direction k swaps roots 1 and k+1 | `src/roots.js` follows the roots by Newton steps along the path; `test/roots.test.js` (pins, each loop's swap, all 120 from the four loops) |
| a radical's values as a dial; n loops return an nth root | `test/roots.test.js`; `tools/check.mjs` ("dial: …") |
| Cardano's s, u, x for x³ − x + a; the ring stays on the formula's root; the Four loops | `test/roots.test.js` (the formula gives a root along a path; after the four loops s is back, u has clicked, the roots have turned); `tools/check.mjs` ("tower: …") |
| the turns of the prism, octahedron and icosahedron; kinds of turn and their counts | `src/solids.js`, `src/group.js`; `test/groups.test.js` (6, 24, 60 turns; classes 1+15+20+12+12; the paints are shuffled in exactly 6, 24 and 60 ways, all even for the icosahedron) |
| the octahedron's chain 24 → 12 → 4 → 2 → 1 | `test/groups.test.js` (`primeChain`); the drawing is `tools/figures.mjs` `chain(k)` |
| the game's verdicts: which families are closed, the peelings, the witnesses a, b, c | `src/w-layers.js` `judge`; `test/klein.test.js` (2 / 14 / 14 families; closed: prism {3}, octahedron {4, 12}, icosahedron none; every witness checked) |
| x⁵ − x − 1 modulo 2 and 3; x⁵ − 5x + 12 has only 10 shuffles | `test/klein.test.js` (factor degrees mod p; the discriminant 8000²; only the cycle types of the dihedral group over 60 primes) |
| Klein's f, H, T, the relation T² + H³ = 1728 f⁵, the map's values at corners, faces, edges, its sixty copies | `test/klein.test.js` (numerically, on all 60 Möbius maps) |
| the dates and names | checked on the web on 6 Dec 2026: Wikipedia (Abel–Ruffini theorem), Nash arXiv:1308.0955, Bartlett, Notices AMS 71 (2024) 444–455; Bring's year did not check out (1786 or 1796) and is not on the page |
| every figure does what its caption says, at a desktop and a phone size | `tools/check.mjs`: 88 checks in headless Chrome (44 at each size) |

## Independent review (6 Dec 2026)

A second agent read the page cold, with its own code for the roots, the groups and Klein's forms. It found the
mathematics sound and asked for these changes, all made:

- "The dial counts the rest" claimed one copy of N for each position of the dial; a loop can click a dial without
  shuffling the roots (the sixth root of the cubic's discriminant: six positions, two copies). Now: a click steps
  from each copy to the next.
- "A dial is blind to order" holds for a dial that stands directly on `a`. A dial built on dials is a dial only for
  the loops in play: step 3 itself shows the cube root off its three positions after one loop. Steps 2, 3 and 4 now
  say so.
- That the 120 have no layer but the 60 was proved only in a fold. Step 5 and the theorem's third item now point to
  it.
- The fold on Arnold said he "never speaks of layers". His preface to Alekseev's book says he used Kepler's five
  cubes in the dodecahedron "to obtain the natural isomorphism between the dodecahedron rotations group and the
  group of the 60 even permutations of 5 elements" (checked on the web), and, as the reviewer read it there, that
  normal subgroups appeared in the lectures as the subgroups that do not depend on the choice of the coordinate
  frame. The fold now tells of the dodecahedron and its five cubes.
- The heading of step 8 called Klein's root "a dial with sixty positions", against step 6. Now "a root with sixty
  values".
- The game called the octahedron's 4 turns "a layer" of the 24; they are a layer of the 12. Its verdict now says
  that no single dial reaches them.
- The lede named the sixty as the symmetry of five roots; it is what is left once one square root is taken.

Not confirmed by the reviewer: the last page (455) of Bartlett's article.

## Layout

- `src/index.html` is the page's text. Formulas are TeX, `\( \)` and `\[ \]`, typeset at build time by MathJax to
  SVG (`../classification-of-surfaces/tools/mathjax_render.mjs`). `<!--FIG:name-->` is replaced by a drawing from
  `tools/figures.mjs`. Every heading, paragraph, figure and fold has a `data-ss-id`: keep them when rewording, they
  anchor Spacesheep comments.
- `src/main.js` mounts the figures: `w-dance.js` (steps 1 to 3, one module for the three root figures), `w-paint.js`,
  `w-layers.js`, `w-orbit.js`. `roots.js`, `perm.js`, `group.js`, `solids.js` are the mathematics; `scene.js` and
  `draw3d.js` draw the solids on a 2D canvas (turntable view); `ui.js` holds the small shared pieces.
- `build.mjs` writes one self-contained file, `site/index.html`, and copies it to
  `../../docs/the-quintic-and-the-icosahedron.html`. It refuses a page that loads anything from outside, a link not on
  its list, or a repeated `data-ss-id`.

## Build, check, ship

```sh
npm run build                                  # site/index.html and docs/the-quintic-and-the-icosahedron.html
npm test                                       # 26 unit tests
node tools/check.mjs --out /tmp/quintic-shots  # 88 browser checks; element screenshots and results.json in --out
node tools/check.mjs --url <live address>      # the same checks on GitHub Pages, or inside the Spacesheep viewer
```

The check needs Playwright and Chrome: it takes Playwright from
`~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright` and runs the installed
Google Chrome. MathJax is read from `~/.cache/mathjax-full-3.2.2` (or `MATHJAX_HOME`).

To ship: commit `standalone/the-quintic-and-the-icosahedron/` and `docs/the-quintic-and-the-icosahedron.html`, push
to `main`, wait for Pages, then run the check with `--url`. For Spacesheep, publish the built file onto the same
space, from a copy under a folder the artifact server serves:

```sh
mkdir -p ~/drive.unsynced/artifacts/the-quintic-and-the-icosahedron
cp site/index.html ~/drive.unsynced/artifacts/the-quintic-and-the-icosahedron/the-quintic-and-the-icosahedron.html
~/git0/flush-util/sheep publish ~/drive.unsynced/artifacts/the-quintic-and-the-icosahedron/the-quintic-and-the-icosahedron.html \
  --space 1bc50093-3180-4516-8081-b03050d6ab5e --as-rendered --name '<what changed>'
```

That copy is also the tailnet link, from the machine it was staged on (the mini):
`http://mini/scratch/the-quintic-and-the-icosahedron/the-quintic-and-the-icosahedron.html`. `sheep publish` reports
the link by the Intel's name and says 404 when the copy is on the mini; the mini's own name answers.

## Choices he has not judged

- The title, the ⚽ icon, and the light theme only.
- The plain vocabulary (dial, click, pin, layer, peel, "blind to order", "the same from every side") in place of the
  usual terms, which appear only in the folds.
- The family x⁵ − x + a (four pins, each a plain swap), and Arnold's proof by loops rather than Galois's by fields.
- The five paints as the five tetrahedra in the icosahedron's faces (the compound of five tetrahedra is not drawn).
- The octahedron's marks (shade every other face, choose an axis, point it, point a second axis) as the picture of
  peeling.
- The length: eight steps, and a coda on Klein with its own figure.

## Not built

- A dark theme.
- A figure of Klein's map itself (the sphere wrapped sixty times), or a quintic solved through it.
- The compound of five tetrahedra as a solid, and the dodecahedron's five cubes.
- A link to a state of a figure (nothing is written to the address bar).
