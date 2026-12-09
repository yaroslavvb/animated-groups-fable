# The quintic, the icosahedron and elliptic curves

A walk through one article, with figures to move: Bruce Bartlett, *The Quintic, the Icosahedron, and Elliptic Curves*,
Notices of the AMS 71 (4), April 2024, 444–453 (https://doi.org/10.1090/noti2923). Ten steps in the article's order,
eight figures to play with, the detail under nine folds, then threads that lead on, a timeline and the sources.

- **GitHub Pages:** https://yaroslavvb.github.io/animated-groups-fable/quintic-icosahedron-elliptic-curves.html (linked
  in `docs/index.html`, Developer)
- **Spacesheep:** https://spacesheep.dev/@yaroslavvb/quintic-icosahedron-elliptic-curves (space
  `5ce9d4d2-8684-49aa-9fe7-b999e3a9d4a2`, anyone with the link: his default for a page he asks for)
- **Its hub:** the Animated Groups Fable Hub, https://spacesheep.dev/@yaroslavvb/animated-groups-fable-hub (the page's
  top line links it)
- **The earlier page:** `../the-quintic-and-the-icosahedron` tells why there is no formula (Arnold's proof by loops).
  This one tells what solves the equation instead. It links the earlier page three times; the earlier page does not
  link this one.

## The ask (Tue 8 Dec 2026, 15:48 PST, session `ffb1cb2c`)

> take this page, and turn it into a webpage (spacesheep) with some interactive diagrams
> https://www.ams.org/journals/notices/202404/rnoti-p444.pdf (This one was an earlier
> https://spacesheep.dev/@yaroslavvb/the-quintic-and-the-icosahedron), but I want to center around this presentation
> from AMS, follow their presentation, and maybe add extra connections, history, and interactive diagrams. Give it to
> me as a page on Spaceship.

## The line the page takes

The article's claim is that three sets of sixty are one set: the 60 even orders of the five roots of a Brioschi quintic
`x⁵ + 10Bx³ + 45B²x + B²`, the 60 points of an icosahedron over one value of `B`, and the 60 primitive bases of the
points of order five on a torus. The page opens on those three tiles and then follows the article section by section.
It keeps the article's letters (`B`, `V`, `F`, `E`, `O_i`, `j_5`, `r`, `p`, `q`) and plain words for the rest: shuffle
(permutation), corner / edge middle / face middle, doughnut, "evenly ordered", moves `T` and `S`.

| step | the article's section | the figure |
|---|---|---|
| 1 The roots dance | Introduction, Figure 1 | drag `B`, or run the loops σ and γ: the roots come back shuffled, (1 4 3 5 2) and (1 5 3) |
| 2 Enter the icosahedron | The icosahedron, Figure 2 | five octahedra in one icosahedron; turns of a fifth, a third and a half shuffle them |
| 3 Three polynomials on a sphere | Invariant polynomials, Figure 3 | the round icosahedron and the plane of `z`; drop the point on a mark to see which of `V`, `F`, `E` is zero |
| 4 A point is five roots in order | The icosahedron and the quintic, Theorem 1 | drag `z` on the sphere, coloured by `B(z)`; its five numbers `x_i(z)`; jump among the 60 points with one `B` |
| 5 One relation, three special values | `E² + F³ = 1728V⁵` | a table |
| 6 Enter the doughnut | Elliptic curves, 5-torsion | choose a basis `p`, `q` of the 25 points; a primitive one lights its point of the icosahedron |
| 7 The same sixty, again | `X(5)`, permutation wizardry, Theorem 2 | a table |
| 8 Enter Ramanujan | Ramanujan and the icosahedron, Theorem 3, Figures 5 and 6 | drag `τ` in the half-plane; `z = r(τ)` on the icosahedron; the moves `T` and `S` |
| 9 Gauss's mean | Gauss and the arithmetic-geometric mean, Figure 7 | the mean of any two numbers, step by step |
| 10 The algorithm | Algorithm 1 | drag `B`: the page runs `B → j → curve → periods → τ → z → five roots` and lays them over a numerical solver's |

Added to the article: the reason there is no formula in one paragraph (with the link to the earlier page), the
discriminant and the pentagon limit behind Figure 1, the count of which coefficients can occur in `∏(X − O_i)`, the
integral behind the mean, the credit to Cox for the complex mean's choice of root, what the solver's numbering does
when `B` crosses the negative real axis, six "threads that lead on" (tetrahedron and octahedron, Klein's quartic, the
orbifolds `23∞` and `235`, `E₈`, Doyle and McMullen, the author's worksheet) and a timeline from 1545 to 2024.

## What is on the page, and what holds each claim

| on the page | what holds it |
|---|---|
| Figure 1's numbering; the loops σ and γ and their shuffles; the two make all 60 even shuffles; any closed walk of `B` gives an even shuffle | `src/math/quintic.js` (`Dance` follows the roots by continuation); `test/quintic.test.js` |
| the discriminant `5⁵B⁸(1 + 1728B)²`; three roots meet at `B = −1/1728` | `test/quintic.test.js` (against the roots; `P`, `P′`, `P″` vanish together at `x = −1/24`) |
| the solid, its 60 rotations, the five octahedra; rotations shuffle them in 60 different ways, all even | `src/math/ico.js`; `test/icosahedron.test.js` |
| `V`, `F`, `E`: zeros, invariance, `E² + F³ = 1728V⁵`; the corners as numbers | `test/icosahedron.test.js` (numerically, with the two generators taken in SU(2)) |
| `∏(X − O_i) = X⁵ − 10VX³ + 45V²X − E`; `x_i = −(V²/E)O_i` are the roots of `P_B` with `B = −V⁵/E²`; turning the point shuffles the five numbers as it shuffles the octahedra | `test/icosahedron.test.js` |
| Theorem 1 where it is delicate: the twelve corners all give (0, 0, 0, 0, 0); the twenty face middles give twenty different lists, each with −1/24 three times; the sixty turns of a general point give sixty different lists | `test/icosahedron.test.js` ("Theorem 1 at the special points", "… at a general point") |
| `B` is 0, −1/1728, ∞ at corners, face middles, edge middles; `J = F³/V⁵ = 1728 + 1/B`; σ lifts to a fifth of a turn about a corner, γ to a third about a face | `test/icosahedron.test.js`, `test/quintic.test.js` |
| 480 bases, 120 primitive, 60 up to sign; a primitive basis and its negative give one rotation; the figure's rule `basis ↦ rotation(r(τ))` | `src/math/torsion.js`; `test/quintic.test.js` |
| 30, 20, 12 points over `j = 1728, 0, ∞`; `T` and `S` as the maps `z ↦ ζz` and `z ↦ (1 − φz)/(φ + z)`; `α` an edge middle, `β` a face middle | `test/quintic.test.js`, `test/icosahedron.test.js` |
| Ramanujan's value at `e^(−2π)`; fraction = product; Duke's two equations; `r` unchanged by `Γ(5)`; `j(τ) = J(r(τ))`; `r(0) = 1/φ`, `r((7 + i)/5) = i`; `E₄³ − E₆² = 1728Δ`; `j = 1/q + 744 + 196884q + …` | `src/math/modular.js`; `test/modular.test.js` |
| the truncated fraction gives `α` to 16 places at `q²` and 27 at `q³` | computed once to 60 digits (Python `decimal`), 8 Dec 2026: errors 1.2·10⁻¹⁷ and 1.5·10⁻²⁸ |
| `M(1, √2)`, the lemniscate integral, the periods against the integral, `τ` from `j` by the complex mean; the `τ` returned is the ratio of the two periods returned; for three real roots the two periods are step 9's formulas; only a positive `B` gives three real roots | `src/math/agm.js`; `test/modular.test.js` |
| the algorithm finds the five roots for `B` all over the plane, in an even order of Figure 1; at home its order is Figure 1's shuffled by (1 5 3); the order changes only across the negative real axis, by the shuffle of `T` between 0 and −1/1728 and of `S` beyond; the point depends on `B` alone (any other `τ` of the torus is moved to the same `τ`); the `τ` the last figure shows is `ω₂/ω₁` all over its window | `src/math/quintic.js` `solve`; `test/quintic.test.js` |
| the slips in the printed article (the last fold) | each read on the page image (the Wayback copy of the PDF, 8 Dec 2026) and checked by computation: `test/icosahedron.test.js` ("the form E as the article prints it … does not satisfy the relation"), `test/modular.test.js`; `r(e^(πi/3))` is the mirror image of `β`; `R_z` and `R_y` make 10 rotations, and the signs of formula (11) rename `O₂ ↔ O₅`, `O₃ ↔ O₄` (`test/icosahedron.test.js`) |
| dates, names, quotations, the sources | a second agent on the web, 8 Dec 2026, 22 claims; see "Checked on the web" below |
| every figure does what its caption says, on a desktop and a phone, light and dark | `tools/check.mjs`: 98 checks in headless Chrome |
| nothing is cut on a narrow screen | `tools/fit.mjs`: formulas and tables at 13 widths from 1280 to 320 px |

### Checked on the web (8 Dec 2026)

Used as found: Kepler's *Mysterium Cosmographicum* is 1596 (the article's introduction says 1597; its Figure 2 says
1596). Klein: the icosahedral solution in Math. Annalen 12 (1877), the link to modular functions in 14 (1878), the
book in 1884. Kiepert's work is of 1878 (Crelle 87 is dated 1879). Ramanujan's first letter, 16 January 1913, has the
value at `e^(−2π)`. Hardy's sentence is quoted exactly; he wrote it of three formulas, one of them from the second
letter. Rogers 1894. Gauss's diary entry is of 30 May 1799; the English first used was Cox's, and since the independent review it is
the article's own (its Figure 7). The "right choice" of square root in
the complex mean is Cox's (1984); Cremona and Thongjunthug (2013) give the periods of any curve by it, so the page
does not say they defined it. Doyle and McMullen: a tower of iterations, the icosahedral step a map of degree 11.
Bessels' thesis: Theorem 6.4 takes a general quintic to the principal form and 6.6 the principal form to Brioschi's,
one square root each. Not used: the article's footnote that Klein missed Brioschi's form.

## Second read (8 Dec 2026, after the first version was live)

A read of the whole page against the article and the code, by the agent that wrote it. What it changed:

- **The last step overstated.** It said no root beyond square roots is taken. The mean needs the three roots of the
  curve's cubic, so a cubic is solved on the way (Cardano's formula would do; the page uses its numerical solver, and
  the fold says so), and `q = e^(2πiτ)` is an exponential. The paragraph now says what stands in for the missing radical:
  the mean, the exponential and the fraction.
- **"The same wherever B is"** was wrong about the order of the roots: the last figure's own fine print says the order
  changes across the dashed line. Now: "always one of the 60 even orders of step 4".
- **Theorem 1 at the corners.** The article's theorem leaves out the edge middles only. At the twelve corners `B = 0`
  and all five roots are 0, so twelve points share one answer; the page says so under the theorem and in the last fold.
  Three unit tests hold it (corners, face middles, a general point).
- **"Every equation of degree five"** in step 1 became "almost every", as the fold below it and the article say (the
  change to Brioschi's form works outside a set of measure zero).
- **The first sentence** said an equation of degree five has no formula; it is the formula for all of them that does
  not exist.
- **Words said at first use:** "points of order n" (step 6), and a lattice "scaled and turned" where it said "a
  scaling" (step 7).
- **`r(0)`** in a fold could be read as `q = 0`; it now says "at τ = 0, where q = 1". "The oldest continued fraction"
  became "the simplest".
- **`B = ∞`** is no longer called a place where roots coincide: there the equation is no quintic.
- **The timeline's heading** said four centuries; 1545 to 2024 is nearly five.

## Independent review (8 Dec 2026, by a second agent that had not seen the page being made)

It read the page against the print of the article (250-dpi crops), Duke's survey, Cox's paper and Bessels' thesis,
worked steps 1–5 again in exact arithmetic, and ran the page's own modules. Twelve findings, all worked in:

- **1 (wrong). The last figure showed a `τ` that was not `ω₂/ω₁`.** `tauOfJ` turned the sign of `τ` when it fell below
  the real line and still returned the unturned `ω₂`: 2,880 of 4,970 points of the figure's window, and on the positive
  axis the sign of the `ω₂` shown was rounding noise. Now `−ω₂` is returned with the turned `τ`, and the three roots are
  taken in a fixed order (rightmost, leftmost, middle), so for a positive `B` the two periods shown are step 9's own
  formulas. Three unit tests hold it; with the defect put back, all three fail.
- **2 (misleading). "Which of the 60 points comes out depends on which basis of periods the mean happens to give."**
  It does not: `τ` is moved into the usual region first, so the point depends on `B` alone. The fold says so now, and
  says what jumps on the dashed line: the moved `τ`, from one upright side of the region to the other, or from one half
  of its lower arc to the other. A unit test: any other `τ` of the same torus is moved to the same `τ`.
- **3 (misleading). Step 8's fine print** said the left picture repeats after 5 sideways. The pattern repeats at every
  step; it is `z` that comes back after five. "Left" and "right" are gone: on a phone the panes are stacked.
- **4 (misleading). "Theorem 3 (W. Duke, 2005)".** The article only cites the survey. Now "Theorem 3 of the article
  (proved in W. Duke's survey, 2005)", and the paragraph after the figure gives the older credits, taken from the
  survey: the second rule is in Ramanujan's second letter to Hardy, Watson published the first proof in 1929, and the
  icosahedron behind such rules is Klein's theory of 1877–78. The timeline's lines for 1913 and 2005 follow.
- **5–9 (unclear).** Said now in the visible text: what a number `τ` names (a torus with the basis `τ/5`, `1/5`) and
  what `T` and `S` do to that basis (step 7); how `q^(1/5)` is read, and `j₅(τ) = r(τ)`, not `r(q)` (step 8 and the
  last figure); which sense of turning counts as plus for a primitive basis (step 6); which curve has a given `j`,
  what "moved by T and S" means, and why the two crosses (steps 10 and 1; each was only in a fold); and the torus's
  symmetry as "each point P to −P", not `x ↦ −x`, since `x` is the curve's coordinate there.
- **10 (nit). The fold of differences from the print** gained four lines: the cubic printed as `4x²` with a last factor
  `(x₃)`; "generated by `R_z` and `R_y`" (those two make 10 rotations; a unit test); the signs of formula (11) against
  the page's (a choice, which renames `O₂ ↔ O₅` and `O₃ ↔ O₄`; a unit test); and two in passages the page does not use
  (`Z/4` for the square torus, the cusps as orbits of `Γ(5)`). "None touches its argument" became "none changes its
  results".
- **11 (nit). Phone layout.** A cycle such as (1 5)(3 4) no longer breaks across lines, nor does a number; in the last
  figure a name stays on the line of its value; labels that were cut by a pane's edge or hidden under a handle moved
  (steps 1, 3 and 4); the button "at e^(2πi/3)" says "Put τ at" itself.
- **12 (nit). Wording.** The Sources line no longer says everything is from the article. Gauss's diary is quoted in the
  article's translation (it was Cox's). The tile and the title of step 6's figure say "primitive". Only a positive `B`
  gives a curve with three real roots (a unit test). Two of the three special tori have extra symmetry; the third is
  the pinched one. `V`, `F`, `E` are named before the figure that uses them. The commutator is "round one loop, round
  a second, back round the first, back round the second".

What it checked and found right: steps 1–5 by exact computation (the relation with the page's `E`, the product
formula, the discriminant, the pentagon limit and its numbering, the table of special values, the two loops and the 60
shuffles); the counts 480, 120, 60 and 30, 20, 12; `α`, `β` and the values of `r`; both rules of Theorem 3 to 1e-16;
"sixteen" and "twenty-seven" places; the mean, the integral and the period formulas; the roots against an ordinary
solver at 6,060 values of `B`; the seven lines the fold of slips had, against the print; the seven sources.

What it did not check: anything that needs a browser (the checks of `tools/check.mjs` cover that), and a few dates it
took from the article or from memory (Cardano 1545, Ruffini 1799, Abel 1824, Arnold 1963).

## Layout

- `src/index.html` is the page's text. Formulas are TeX, `\( \)` and `\[ \]`, typeset at build time by MathJax to SVG
  (`../classification-of-surfaces/tools/mathjax_render.mjs`). `<!--FIG:name-->` is replaced by a drawing from
  `tools/figures.mjs` (the three tiles at the top). Every heading, paragraph, figure and fold has a `data-ss-id`: keep
  them when rewording, they anchor Spacesheep comments.
- A formula on its own line is a `div.eq`. One too wide for a phone comes twice, `eq-wide` and `eq-narrow` (the same
  formula broken into lines); CSS shows one of them, switching at 780 px. Whatever is still wider than its column is
  drawn smaller, never cut. Never write `\\[4pt]` inside a formula: the scanner reads the `\[` as a new formula.
- `src/main.js` mounts the eight figures: `w-dance.js`, `w-octa.js`, `w-forms.js`, `w-point.js`, `w-torsion.js`,
  `w-fricke.js`, `w-agm.js`, `w-solve.js`. `src/math/` is the mathematics (`complex`, `ico`, `fast`, `quintic`,
  `torsion`, `modular`, `agm`); `views.js` has the two views (`Plane`, `Sphere`) and `ui.js` the shared pieces
  (draggable handles, numbered discs, number formats). Each mount returns its state, which `tools/check.mjs` reads
  from `window.__figures`.
- `build.mjs` writes one self-contained file, `site/index.html`, and copies it to
  `../../docs/quintic-icosahedron-elliptic-curves.html`. It refuses a page that loads anything from outside, a link not
  on its list, a formula left untypeset, or a repeated `data-ss-id`.

## Build, check, ship

```sh
npm run build                                   # site/index.html and docs/quintic-icosahedron-elliptic-curves.html
npm test                                        # 54 unit tests
node tools/check.mjs --out /tmp/quintic-elliptic-shots   # 98 browser checks; section and figure screenshots in --out
node tools/fit.mjs                              # does every formula and table fit, at 13 widths
node tools/look.mjs --out /tmp/quintic-elliptic-look     # pictures only, for a person to look at (--dark, --only phone)
node tools/check.mjs --url <live address>       # the same checks on GitHub Pages, or inside the Spacesheep viewer
```

The browser tools take Playwright from
`~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright` and run the installed Google
Chrome, one browser for a whole run. MathJax is read from `~/.cache/mathjax-full-3.2.2` (or `MATHJAX_HOME`).

To ship: commit `standalone/quintic-icosahedron-elliptic-curves/` and `docs/quintic-icosahedron-elliptic-curves.html`,
push to `main`, then publish the built file onto the same space from a copy under a folder the artifact server serves
(on the Intel):

```sh
mkdir -p ~/drive.unsynced/artifacts/quintic-icosahedron-elliptic-curves
cp site/index.html ~/drive.unsynced/artifacts/quintic-icosahedron-elliptic-curves/quintic-icosahedron-elliptic-curves.html
cd ~/git0/gyroscope && ~/git0/flush-util/sheep publish \
  ~/drive.unsynced/artifacts/quintic-icosahedron-elliptic-curves/quintic-icosahedron-elliptic-curves.html \
  --space 5ce9d4d2-8684-49aa-9fe7-b999e3a9d4a2 --as-rendered --link --name '<what changed>'
```

That copy is also the tailnet link:
`http://intel/scratch/quintic-icosahedron-elliptic-curves/quintic-icosahedron-elliptic-curves.html`.

## Choices he has not judged

- The title, the 🔷 icon, and the three tiles of "60" at the top.
- The length: ten steps, nine folds, six threads, a timeline of twelve lines.
- The article's letters kept, the plain words for the rest. `q` means a basis point in step 6 and Ramanujan's variable
  from step 8 on, as in the article; step 8 says so.
- The pictures count `B` in units of 1/1728, with home at `B = ½ · 1/1728`.
- "Primitive basis" told by counting small cells of the grid (one more than a multiple of five), not by the Weil
  pairing.
- The last figure shows the recipe's own order of the roots, which at home is step 1's shuffled by (1 5 3), and marks
  the line where the order changes. It is not bent to agree with step 1.
- The last fold lists the slips of the pen in the printed article.
- No picture is taken from the article: Kepler's drawing, Ramanujan's letter and Gauss's diary are told, not shown.

## Not built

- Step 1 of the algorithm, from a general quintic to Brioschi's form (Bessels' two changes of variable). The last
  figure starts from `B`.
- The torus as a surface in space; it is shown cut open, as a parallelogram.
- The argument that `PSL(2, ℤ/5)` is `A₅` as a figure (six axes, five ways to pair them); it is a paragraph in a fold.
- A link from the earlier page to this one.
