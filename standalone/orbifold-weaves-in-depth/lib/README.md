# lib/ — scenes, rules and panels for the orbifold weaves study

Four plain ES modules (Node 20 or later; written and tested on Node 25.2.1) over the Fenchel–Nielsen page's own
modules, imported unchanged by relative path (`../../fenchel-nielsen/src/…`, as the page stands at 80d2ecee):

| module | what it holds |
|---|---|
| `engine.mjs` | the page's bands as a **scene**: classes, lines, types, colours, widths, P-sides, point features, the page's pile, the tiles the group's motions are read from |
| `geometry.mjs` | crossings, triples and their **clearance** (exact), the checkerboard (alternating) interlacing and its defects, the group's **motions** and how each acts on an interlacing |
| `rules.mjs` | the **rules** of SPEC section 4 (which band is on top), the answers at every crossing, consistency of three bands, the widest width a rule allows |
| `draw.mjs` | a scene woven by a rule as one static SVG **panel** in the look of SPEC section 5, with its facts |

`tools/shoot.mjs` turns SVG files into PNGs with one headless Chrome, for looking. `lib/flat.mjs` (the flat 2222) is
another work order's and is not described here.

## A woven panel from a signature, a state and a rule

Run from the study's folder (`node woven.mjs`, then `node tools/shoot.mjs woven.svg` to look at it):

```js
import fs from 'node:fs';
import { sceneOf } from './lib/engine.mjs';
import { cycle } from './lib/rules.mjs';
import { panel } from './lib/draw.mjs';

// a signature at a state: 3333 with the Length and Twist of its one cut, as the page's address gives them
const S = sceneOf('k=3333&p=01a.a23&c=2.31508_-0.22043_1', { classes: 'shortestPerType' });
for (const c of S.classes) console.log(`${c.typeName} ${c.colourName}: length ${c.len.toFixed(3)}, ${c.lines} lines`);

// a rule: blue over vermilion, vermilion over purple, purple over blue
const rule = cycle(+1);
console.log(rule.name, rule.applies(S));

// the panel: one half-width for every band (the widest the rule allows, up to 0.11), the gap, names of P, Q, R, S
const { svg, facts } = panel(S, rule, { gap: 1.3, names: true });
console.log(`half ${facts.half}: ${facts.woven} of ${facts.crossings} crossings woven, ${facts.unresolved} unresolved, ${facts.bytes} bytes`);
fs.writeFileSync('woven.svg', svg);
```

It prints

```
PQ|RS blue: length 2.315, 39 lines
PS|QR purple: length 3.184, 53 lines
PR|QS vermilion: length 3.299, 60 lines
cycle(+1) { ok: true, why: '' }
half 0.11: 113 of 395 crossings woven, 0 unresolved, 48751 bytes
```

That state is `sceneOf('3333', { seed: 1, … })`: a signature alone gives the page's default state (seed 0) or a
generic one (seed s > 0), cut into pairs of pants. (Seed 0 is the page's opening state with its cuts made: the same
lengths and classes as the address the page shows when it opens, `k=3333&p=01a.a23&c=2.63392_0_0`, but the cut's
last field is 1, `c=2.63392_0_1`.)

## Conventions

The hyperboloid `x0² + x1² − x2² = −1`, `x2 > 0`, with `<u, v> = u0 v0 + u1 v1 − u2 v2` (the page's `hyp.js`). A line
is its unit spacelike normal `n` (`<n, n> = 1`); `side(n, x) = <n, x>`, and `asinh |<n, x>|` is the distance of `x` from
the line. A point is drawn in the disc at `(p0, p1) / (1 + p2)`; the middle is `(0, 0, 1)`; at `p` a distance of 1 is
`Rpx / (1 + p2)` px (`Rpx` = 169.2 in a 360-unit panel). Tangent vectors `(u, v)` at `p` are positively oriented when
`det[u, v, p] > 0`, counterclockwise as drawn (y up). Point features (cone points and cusps) are lettered P, Q, R, S, …
in the page's order. Types on four point features: 0 = PQ|RS (blue `#0072B2`), 1 = PR|QS (vermilion `#D55E00`), 2 =
PS|QR (purple `#882E72`).

## engine.mjs

**`sceneOf(sigOrState, opts)`** — `sigOrState` is a signature (`'3333'`, `'2345'`, `'2222*'`), a page address
(`'k=…&p=…&c=…'`, with or without the view `&v=…`) or a model.

| option | default | meaning |
|---|---|---|
| `seed` | 0 | for a signature: 0 the page's default state, s > 0 the generic state s (every Length times a factor in [0.75, 1.25], clamped to [1, 4.2]; every Twist in ±0.35) |
| `classes` | `'window'` | `'window'`: the classes the page's Weave shows (up to 1.9 times the shortest, fading from 1.35; a class drawn narrower than 0.6 px everywhere in the pane is not shown, as on the page), in the page's colours: at their opening states 3333, 2345, 22222, o33, 23** and o* the classes, types and colours the live page shows (test/draw.test.mjs), and on 21 surfaces and 720 sweep states those audit-today recorded (test/review.test.mjs); `'shortestPerType'`: the shortest class of each type that parts the point features two and two (a wide search, CUT 30); a number n: the n shortest classes in sight |
| `widths` | `'page'` | `'page'`: the page's half-widths (W0 0.055, fading from 1.35 to 1.9 times the shortest, times min(1, 0.032 lmin / W0)); `'full'`: 0.055; a number; `(cls) => half` |
| `R` | 4.3 | lines are listed within R of the middle (enough for a 360-unit panel with half-widths up to 0.11); types and P-sides are read out to max(R, 4.6); with `'window'` the colours where the page reads them (`pageR`), with the other modes out to max(R, 4.6) too |
| `pane` | 541 | the page's pattern pane in css px (the shorter side of its canvas: 541 at a 1440 × 900 window, where audit-today and the live check read the page). Two things depend on it: which faint classes `'window'` shows (at 600 px 234567 shows two more, of half-widths 0.0028 and 0.0022), and how far out the page reads its colours, `pageRadius` (4.513 at 541 px, 4.619 at 600): the one class of 3333 and of 2345 at Length 7 is gray at 541 px, vermilion if read at 4.6 |
| `keep` | — | `(cls) => false` leaves a class out |
| `centre` | — | a point, or `'crossing'` (the crossing nearest the middle among those whose narrower band is widest): the picture is slid to put it in the middle, as a drag on the page does (the address then carries `&v=`) |

It returns `{ sig, kind, state, address, m, W, loose, wide, R, mode, nF, features, classes, lines, points, cones,
mirrors, pile, groups, tiles, steps, pageR, tileR }`:

- `classes` (by length): `{ k, key, len, simple, mirror, glide, cut, part, type, typeName ('PQ|RS'), through (handle
  bits), colour (the page's, as drawn), colourName, pageHalf, half, separating, on (bits of the point features on its
  lines), twoSided (separating with no point feature on its lines), pSides ('read' or why not), lines (how many) }`.
  `type` is weaving.js `rankOf`: 0, 1, 2, … a way of parting the point features with two or more on each side; −1
  divides nothing; −2 leaves one or none on a side; `null` for a loose class.
- `lines`: `{ n, k, half, pSide }` for every line of a kept class within R. The P-side of a line is where
  `pSide · <n, x> > 0`: the side whose region next to it holds copies of P. `pSide` is 0 where the class is not
  two-sided: a mirror, a band through a handle, a **seal** (a line through point features: every class of 2223 is one,
  since each type has two cone points of order 2 on a side), or no copy of P in sight.
- `points`: copies of the point features within R, `{ f, letter, order, p, cusp }`; `cones`: the cone points among them;
  `mirrors`: normals of the mirror lines; `pile`: the page's pile, bottom first, `[[k, …], …]` (one group a colour);
  `tiles` and `steps`: what `geometry.mjs motionsOf` and `orbitsOf` read the group's motions from (every tile whose
  reference point lies within `tileR` = max(R, 4.6, pageR) + 0.3); `pageR`: how far out the page lists its lines and reads
  their colours at the pane.
- `key` names a class within one search only: the same class can carry another key in another scene (11 of the 110
  classes of today.json's 22 surfaces do). Match classes by length (and colour), not by key.

It throws, saying why, on the flat 2222 (`lib/flat.mjs` draws the plane), where the page shows no weave (22f), with
`'shortestPerType'` where no class parts the point features two and two (o33, 23**) or there is no simple closed
geodesic (237, 23i), and where the page's line listing is capped.

Also: `generic(sig, seed)`, `modelOf`, `centredOn(m, p)`, `stateOf`, `addressOf`, `pageWeave(m)` (page.js weaveOf at a
first look), `pageRadius(half, pane)` (how far out the page reads its colours), `throughOf`, `pSides(allLines, k, P)`,
`bestCrossing(S)`, `classOf(S, i)`, `nearestCopies(S)`, `hiddenCentres(S, X, { r, match, cones })` → `[{ x, p, tested,
cones, own }]` (crossings that are centres of half turns carrying every line within r to a listed line of its class:
every crossing of 3333 is one, since a sphere with four equal cone points has a Klein four-group of symmetries; none
of 2345. `own: true` where the half turn is a motion of the group itself, at a copy of a cone point of even order:
all 46 centres within 2.5 of 2223 at seed 1, one class per type, and none of 3333 (53), 3344 (12) or 2233 (59); only
the others, `own: false`, are **hidden**, and only they are ringed by `draw.mjs centres: 'hidden'`), `isMotion(S, g, at)` (whether g carries
the tile nearest `at` onto a listed tile of its kind), `PAGE` (the page's numbers, `PANE` 541), `COLOUR_NAMES`,
`colourName` (`'blue'`, or a handle's ramp blend as audit-today names it, `'amber→vermilion 25%'`), `R_DEFAULT`,
`R_COLOUR`, `encode`, `decode`.

## rules.mjs

A rule is a function `(S, x) => answer` at a crossing `x = { i, j, p }` of `crossingsOf(S.lines)` (i, j index
`S.lines`). The answer is `{ over: i }` (that band is on top), `FUSED` (the two bands are one fill), or
`{ undefined: true, why }`. Each rule carries `name` (`'cycle(+1)'`), `needs` (in words), `applies(S) -> { ok, why }`
and `words` (a phrase for a picture's description).

| rule | what it says |
|---|---|
| `pile(order?)` | groups of classes bottom first (default: the page's, `S.pile`); one group fused |
| `cycle(sign = 1)` | four point features: type s over type t iff (s − t + 3) % 3 = 2 for +1 (blue over vermilion over purple over blue); one type fused |
| `direction(sign = 1, fuseSameType = false)` | each band run with its P-side on its left (tangents t_i, t_j at p): i over j iff det[t_i, t_j, p] > 0 for +1. Equivalently, for +1 **the band on top is the one leaving the other's P-side** (`leaves(S, i, j, p)`; test/rules.test.mjs checks it at every crossing of 3333 and 2345) |
| `alternating(base?, sign = 1)` | the checkerboard rule on all the lines (undefined where three lines pass through a point) |
| `clothAndBinder(binderType = 0, top = true, sign = 1)` | the binder's type over (or under) all; the other two by direction |
| `tiers(size = 2)` | tiers by rising length, alternating within a tier, the shorter tier over |
| `wovenPair()` | the two shortest crossing classes alternate; the rest the page's pile, under them |

- `answersOf(S, rule, X, { fallback = pile() })` → `{ top (Int32Array, −1 where fused), asked, fused, fellBack, why }`:
  the pile answers where the rule says nothing, and is counted.
- `consistent(a, b, c, tab, tac, tbc)`: can three pairwise crossing bands with these answers be laid in space? All
  three fused yes; **two fused no** (SPEC section 4 does not list this case: two pairs at one height put the third
  pair at one height too); one fused iff the third band is over both or under both; none iff not a cycle.
- `contradictionsOf(S, top, X, { rhoMax = 2, widths })` → the inconsistent triples by clearance, `least`, `within`
  (rho ≤ 1), `near` (rho ≤ 1.15).
- `widthFor(S, rule, { lo = 0.085, hi = 0.11, margin = 1.15, edge = 1, plus = 0, X })` → `{ half, least, by, belowLo,
  answers }`: with one half-width w for every band rho = D / w (D the clearance at width 1), so the widest width with no
  inconsistent triple within `margin` is min(hi, (D / margin − plus) / edge). `edge = 1, plus = 0` is SPEC's rule as
  written; `draw.mjs panel` passes `edge = 1.34` (a band's dark edge) and the gap's halo as `plus` (see below).
- `leaves(S, i, j, p)`, `defectsOf(S, X, top)`, `pairOf(S)`, `classesByK(S)`, `RULES`, `FUSED`.

## geometry.mjs

- `crossingsOf(lines, Rx = ∞)` → `[{ i, j, p, cos, angle }]`, every pair once; `verticesOf(X)` groups crossings at one
  point (at seed 1, 2233 has 79 points where three lines meet, and 22222 points where five do).
- `clearance(ns, ws)` → `{ rho, q, kind, guarded }`, **exact**: the least over points q of max_i d(q, l_i) / w_i, from
  the three kinds of place the least value can be (all three equal, solved to machine precision; the weighted point of
  the common perpendicular of two lines that do not cross; a crossing on the third line), with a compass search as a
  guard. With equal widths it is the inradius over the width.
- `clearanceFirstOrder(ns, ws)`: RES/scout/rps-census.mjs's 2A / Σ w s (Heron). On fat triangles (every angle 30° or
  more) its relative error is under 0.1 L² (L the longest side): 5e-5 at L 0.02, 1.2e-3 at 0.1, 1.1e-2 at 0.3, 0.12
  at 1.
- `triplesOf(lines, X, { widths, rhoMax, only })`: the triples within rhoMax, pruned exactly.
- `alternate(lines, X, { base, sign })`, `alternateAt`, `basePoint`, `alternationDefects(lines, X, top)` →
  `{ bad, pairs, same }`.
- `motionsOf(S, { far, most, steps })` → `[{ g, det, type, d, src }]`: motions that carry a tile onto a tile of its
  kind (nothing made up); `classify(g)`.
- `orbitsOf(S, pts, { far = S.tileR, tol })` → `{ orbit, count, sizes, fixed, reach, motions }`: the points' orbits
  under the motions read from the tiles (union-find; `fixed[i]`: how many motions other than the identity keep point
  i). Sound only within `reach` = (far − the nearest tile's distance) / 2, about 2.0 to 2.2 at the default R (2.3 to
  2.8 at R 5.5): a point beyond it throws. "n per fundamental domain" needs every point of a kind within a disc that holds a
  fundamental domain; at stretched states (3333 at Length 5 to 6, Twist 0.45) the reach is too short, and the count
  per period of a class (crossings along one line in one translation length) is the sounder measure.
- `actionOf({ lines, R }, X, top, g, { delta, Rx })` → `{ eps, plus, minus, lost, tested, det, kappa, sym }`: eps = +1
  if every tested crossing's top goes to the top at its image, −1 to the band underneath. For direction eps = det(g)
  (checked with the reflections of 2222*); the cyclic rule has eps = +1.
- `halfTurnKeeps`, `tangentAt(n, s, p)`, `footOf`, `toDisc`, `pointAt`, `meet`, `sameLine`, `side`, `det3`,
  `PointIndex`, `LineIndex`, and hyp.js's `mdot mcross mul inv apply det unitPt unitLn dist halfTurn reflect turnAbout`.

## draw.mjs

**`panel(S, rule, opts)`** → `{ svg, facts, layout, X, answers, lines }`. The svg is one `<svg>` with
`viewBox="0 0 360 360"`, no width or height (the page's stylesheet sizes it), `role="img"`, a one-sentence
`aria-label`, a clip path, coordinates in hundredths (written relative, so a patch's sides end exactly on its band's
arcs). Bands are exact SVG arcs; at a crossing where the base order has the wrong band on top, a patch of the upper
band. Where patches would have to lie in a loop (each over the next) the renderer leaves one crossing of the loop as
the base order has it and counts it `unresolved` (`why: 'cycle'`, with the loop in `layout.stats.unresolved[].loop`):
three bands in a cycle whose drawn bands share a point, and also **a small face whose over-and-under runs round it**
with every triple consistent (2345 under direction at 0.11: 5 to 9 crossings at seeds 1 to 5; at seed 1 loops of six
patches round hexagons of sides 0.34, 0.40 and 0.47, made by two lines of each class, crossing at 48 to 75 degrees:
a band's drawn reach, 1.34 h plus the halo, is 0.163 on either side).

| option | default | meaning |
|---|---|---|
| `half` | `'auto'` (`'scene'` for a pile) | `'auto'`: one half-width for every band, `widthFor` with the margin on the drawn reach, but never under `HALF_MIN` 0.03 (where no width resolves a triple, as at three lines through one point, or a cycle of clearance 0.0019 on 2345's default state under alternating, the bands are drawn at 0.03 and those crossings counted unresolved, instead of a blank panel); and where the renderer leaves a loop of patches, narrowed by steps of 0.9 down to 0.45 of that width to the first that leaves none (2345 s1 direction: 0.0722 with the gap); `'scene'`: the scene's own; a number; `(cls) => half` |
| `gap` | 1.3 | px at the middle (a distance, so it narrows toward the rim as the bands do); 0: none. Every band over another is drawn on a halo of the ground's colour, so the band under it is cut on either side |
| `colours` | the page's | a Map or object k → `'#rrggbb'`, or `(cls) => colour` |
| `cones` | true | dots as the page draws them (by place only); `'order'` also sizes them by order; false |
| `names` | false | true: every point feature's name at its copy nearest the middle; or `['P', 'R']` |
| `centres` | false | `'hidden'` (hiddenCentres within 2.5 that are not the group's own half turns) or a list of points: small open rings |
| `tints` | [] | `[{ lines: [i, j, k], fill, opacity, above }]`: the triangle of three lines, under the bands or over them |
| `mirrors` | true | the scene's mirrors as thin lines |
| `label`, `id`, `size`, `weaveMin` (2.5), `bandMin` (1), `margin` | | the aria-label; the clip path's id; layout options (`weaveMin`: a crossing where a band is narrower than this many px is left as the base order has it) |

`facts`: `{ sig, state, address, rule, ruleWords, half, halfAuto { least, belowLo, floored, narrowed { from,
unresolved } | null }, gap, classes, base (the base order, bottom first), bands, leftOut, crossings, woven, fused,
leftAsPile, nearRim, unresolved, unresolvedWhy, patched, forced, agree, defects { bad, pairs }, contradictions { least,
within, near }, elements, bytes, note }` (`note` says in words when the width was floored or narrowed, and why).

**`panelPile(S, opts)`** is the page's own picture: its pile, its widths, no gap. Also `layoutWeave(scene, crossings,
marks, opts)` (the picture as fills), `svgOf(layout, { id, label })`, `pathText`, `baseOrder(S, X, top, weigh)` (the
classes the rule fuses anywhere are one group; the groups in the order needing the fewest patches), `orderSize`,
`edgeOf`, `mixHex`, `bytesOf`, the page's constants `GROUND INK EDGE EDGE_MIX RIM (1.34) BAND_MIN DISC_SHARE (0.94)
RIM_INK SIZE (360) GAP (1.3)`, and the widths' `HALF_MIN (0.03) NARROW_STEP (0.9) NARROW_MOST (0.45)`.

Choices made by looking at `figures/sample-*` (PNGs in the build's scratch folder, not shipped):

- **Gap 1.3 px** at the middle: 1.0 reads as a faint seam, 1.6 is no clearer.
- **The width margin is on the drawn reach**, 1.34 h plus the gap's halo, not on the colour's half-width alone: a
  cycle whose dark edges share a point cannot be painted. On 2345 (cycle) SPEC's rule as written gives 0.083 at seed 1
  and 0.090 at seed 3, and panels at those widths leave 13 and 15 crossings unresolved (23 and 15 with the gap); with
  the margin on the drawn reach (0.062 and 0.067; 0.050 and 0.0555 with the gap), none.
- **weaveMin 2.5 px**: a crossing where a band is narrower is left to the base order, and halos are drawn only for
  bands at least that wide somewhere. The 3333 direction panel with the gap weighs 77,249 bytes at 2 px (153 crossings
  woven), 63,979 at 2.5 (113) and 57,579 at 3 (95).

## tools/shoot.mjs

`node tools/shoot.mjs a.svg b.svg … [--out DIR] [--size 360] [--scale 2] [--sheet NAME] [--crop x,y,w,h]`: each SVG
to `DIR/<name>.png` (default DIR `$TMPDIR/orbifold-weaves-shots`, never the study's folder), or all side by side in
one sheet, or a part enlarged. Playwright from `import('playwright')`, else `PLAYWRIGHT_MODULE`, else the Codex
runtime's copy; the browser is this Mac's Chrome. It also exports `playwright()` and `launch()` (the tests use them).

## Tests

`node --test 'test/*.test.mjs'` (package.json's `npm test`). This library's are `geometry` (6 tests), `rules` (16),
`engine` (6), `draw` (4) and `review` (18, lib-review's independent checks); with `flat.test.mjs` (12) the suite ran
62 tests in 20.6 s, files side by side. On its own `draw` takes 21.7 s (one Chrome for the file: the six panels and
the live page) and `review` 12.3 s. The browser tests skip where there is no Chrome; `review` reads
`data/facts/today.json` and RES's `math/sidedness-hyperbolic/lab.mjs` (RES: `ORBIFOLD_WEAVES_RES`, default
`~/drive.unsynced/artifacts/orbifold-weaves`) and skips those parts where they are missing.
`LIB_REVIEW_SHOTS=<dir>` makes `draw` write each panel's SVG and PNG and the live page's pictures into `<dir>`.

- **geometry**: clearance with equal widths is the hyperbolic inradius over the width (72 fat triangles, sides 0.02 to
  2, to 1e-9); a brute-force search reaches the exact clearance and finds nothing lower; three concurrent lines have
  clearance 0; the first-order formula's relative error is under 0.15 L² on fat triangles; crossings and triples;
  the checkerboard rule has no defect on 60 random lines.
- **rules**: on 3333, 2345 and 2223 (seeds 0 and 1, one class per type) alternating and cycle(+1) have no alternation
  defect and agree up to one sign at every crossing (the same on 2223, opposite on 3333 and 2345); 2223's classes
  are seals; direction is antisymmetric and its top band leaves the other's P-side; under the group's motions
  direction has eps = det (2222* includes reflections), the cyclic rule eps = +1, and P-sides go to P-sides; the
  alternating interlacing has eps = det · kappa (on 2222*, o33 and 22*33, reflections and kappa = −1 among them);
  `consistent`; `widthFor`.
- **engine**: colours and types of one class per type; every copy of P on the P-side of the nearest line of each class;
  an address read back gives the same scene; `centre: 'crossing'`; hidden centres; `'window'` against what the live
  page draws (3333, 23**, o33); what sceneOf refuses.
- **draw**: six woven panels (3333 seed 1 cycle and direction with the gap; 2345 seed 3 cycle without; 2345 seed 1
  direction(−1), narrowed to 0.0722; 3344 seed 1 alternating; o33 seed 5, the page's window, alternating): one
  `<svg>`, every number of the drawing with two decimals at most, 110 KB at most (18,695 to 63,979 bytes; o33's and
  2345 cycle's under SPEC's 25 KB), unresolved 0; the `'auto'` width's narrowing and floor. A **read-back in headless
  Chrome**: each panel drawn to PNG at 4 device px a unit and read at **every crossing drawn woven** (478 of 478, none
  covered), at a point of the region both bands' bodies cover, 0.5 units inside both and clear of every other band,
  dot and line: the upper band's colour; on the lower band's line half way across the upper band's dark edge, that
  dark (231 points); half way across the gap beyond it, the ground (40 points; without the gap the lower band's colour
  there, 97). And the **live page** (`standalone/fenchel-nielsen/site/index.html` served for the test, 1440 × 900 at
  2 device px, `print=weave`) on 3333, 2345, 22222, o33, 23** and o*: every class `sceneOf(address, { pane })` shows
  is one of the page's (`fn.weave()`), of its length (within 4e-6: the address rounds lengths) and colour, each class
  of a type in its type's colour, the page's own colour radius (`disc.radius`, `sightOf`) equal to `pageR`, and the
  colours on its screen (40 px or more within 3 a channel) exactly those predicted.
- **review** (lib-review): (1) `alternate` against the parity of the lines a path from the base point crosses (1382
  crossings) and against RES's `lab.mjs` (2072) on 3333, 2345, o33 and 23**; (2) `'window'` against
  `data/facts/today.json`: 22 surfaces, 110 classes, 720 sweep states (classes, colours, names of blends); (3) P-sides
  carried to P-sides by 25 to 54 motions on 3333, 2345, 22222 (every class a seal: no P-side) and 234567, 1323 to 1660
  P-sides compared; on 3333 under direction over, over, under, under along every band and the triangular faces in four
  orbits, all empty, one cyclic, on no line's P-side (seeds 0 to 2, both signs); (4) `cycle` = `alternating` up to
  the sign on 3333, 3344, 2345, 2223, iiii (seeds 0 to 2); (5) `clearance` on 200 random triples against a 161 × 161
  grid walked down, with the optimality certificate (0 in the hull of the active gradients, at most 3.1e-16); (7) 3333,
  `shortestPerType`, 20 states (Length 0.8 to 6, Twist −0.4 to 0.45): three classes, one of each type, each pair
  crossing twice in a period of either (120 periods); `orbitsOf`; `hiddenCentres`' own flag at the cone points of
  even order.

## Samples

`figures/sample-<sig>-<rule>[-gap].svg`, with their facts in `.json`, one class per type: 3333 at seed 1; 2345 at
seed 3, slid so that a crossing is in the middle. Where two values are given, the first is without the gap.

| panel | half-width | crossings drawn | woven | patched | alternation defects | bytes |
|---|---|---|---|---|---|---|
| 3333 pile (the page's) | the page's | 183 | 53 | 0 | 254 of 370 | 12,583 / 13,799 |
| 3333 cycle(+1) | 0.11 | 395 | 113 | 33 | 0 of 370 | 41,295 / 48,314 |
| 3333 direction(+1) | 0.11 | 395 | 113 | 56 | 187 of 370 | 54,500 / 63,979 |
| 2345 cycle(+1) | 0.067 / 0.0555 | 209 / 170 | 65 / 45 | 20 / 14 | 0 of 340 | 23,874 / 22,042 |

None has an unresolved crossing. **2345 cannot be woven by the cyclic rule at SPEC's widths**: over seeds 0 to 24 the
nearest inconsistent triple has clearance D from 0.066 to 0.103 at width 1 (seed 3 the best), so the widest width
with the margin on the drawn reach is 0.067 (0.0555 with the gap), under SPEC's 0.085; SPEC's rule as written would
give 0.090 at seed 3 and 0.083 at seed 1. 3333 has D from 0.180 to 0.196 and gets 0.11.

## Where this departs from SPEC, or SPEC is silent

- **Widths** (section 5): the 1.15 margin is kept, but on the drawn reach (1.34 h plus the gap's halo), since a cycle
  of dark edges that share a point cannot be painted; so 2345 by the cyclic rule gets 0.067 at best, not 0.085.
- **Cone dots** (section 5 says "order shown by size as on the page"): at 80d2ecee the page sizes a dot by its place
  only (disc.js: radius max(0.7, min(4.2, 0.045 × the scale there))). `cones: true` does as the page does;
  `cones: 'order'` also sizes by order.
- **Consistency** (section 4) gives the cases of three fused pairs, one and none, but not two: two fused pairs are
  taken as inconsistent (two pairs at one height put the third pair at one height too).
- **Playwright** (section 6) does not resolve from `~/node_modules` on this Mac; `tools/shoot.mjs` finds the Codex
  runtime's copy.
- **direction(+1)** (section 4 asks which): the band on top is the one leaving the other's P-side.
- **Widths under 0.085 for the renderer's sake**: `'auto'` narrows the bands (down to 0.45 of `widthFor`'s width)
  where the renderer leaves a loop of patches round a small face, which no triple's clearance shows (2345 under
  direction: 0.058 to 0.099 instead of 0.11), and draws at 0.03 rather than at 0 where no width resolves a triple.
- **The pane** (section 6 is silent on the window): colours and faint classes depend on the pane's size; the library
  and the checks use 541 px, the pane at a 1440 × 900 window.
- **"Twice per fundamental domain"** (lib-review (7)) is checked as twice per period: along a line of either class,
  the crossings with the other in one translation length of its class. Counting orbits (`orbitsOf`) needs every
  crossing of a fundamental domain within the motions' reach, which the tiles at R 4.3 to 5.5 do not give at
  stretched states.
