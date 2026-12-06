# Orbifold weaves in depth

A study of the Weave print of the [Fenchel–Nielsen page](../fenchel-nielsen/README.md): where its bands lie, which is on top at each crossing, what their colours say, and what each orbifold group allows. Every claim on the page is marked proved, computed, observed or open, with what holds it; its last section before the sources makes five proposals for the Weave, none built.

- **GitHub Pages:** https://yaroslavvb.github.io/animated-groups-fable/orbifold-weaves-in-depth/ (linked in `docs/index.html`, under Developer)
- **Spacesheep:** https://spacesheep.dev/@yaroslavvb/orbifold-weaves-in-depth (private space `06cd1e62-3e59-4abf-8b8a-8de144ca98fd`)

## The ask (Wed 2 Dec 2026, 23:22 PST, session `86eadd1b`)

> I am looking at Fenchill Nielsen, surfaces, and I like the weave. Visualization. Um, do an audit of the current usage of weave and, um, do a more in-depth study of the kind of patterns that are allowed. I'm thinking of maybe adding weaves which the, the strands go over and under, and I'm interested in choices of colors. So do a study of what kind of interlacing placement and color structures are possible for various groups. Um, maybe—maybe create a table about find the nice categorizations of coloring, placement, and interlacing strategies. And show what is available for which groups, and also generate some visualizations—uh, call it something like Orbifold weaves in depth.

The audit is `#today`: the Weave on 23 surfaces, its code comments, and the site's 14 weave-like prints. `#sides` says when a woven picture lies on the orbifold. The categorisation is three tables of codes: placement (`#placement`, P1–P9), interlacing, the over and under (`#interlacing-rules`, I0–I7), and colour (`#colour`, C0–C7). `#available` reads the codes for 27 groups, with a gallery; the visualisations are 86 panels; `#recommendations` makes proposals for the page; `#sources` names what holds each claim.

## What the page found

- **The Weave today** (`#today`) piles its bands. At each surface's default state, three or more drawn lines meet at one point on **237**, **23∞** and 12 of the 20 surfaces with a simple class in sight; hues repeat on **22222** (10 types in 8 hues) and **234567** (14 types in sight in 7), as the 8 hues wrap from five point features (computed; `#colour-eight`). Two code comments are wrong: on **o33** 56 crossings flip at once, against weaving.js (computed), and the chainmail's collars do not "link like mail", against pattern.js (proved).
- **Two sides** (`#sides`): the checkerboard theorem, ε_alt = det·κ (`#sides-checker`, proved; part (d) not found in print). Hom(G, Z/2) has rank 2h+c+M+max(E+k−1, 0), 0 only on **3333** and **237** of the 23 surfaces; where the two shortest crossing classes cross once on the orbifold (44 of the 68 states tried, computed), no alternating weave of them lies on it (`#sides-orbifold`, proved).
- **Hidden symmetry pins the crossings** (`#placement-hidden`): on **tttt** a Farey triple crosses only at the six hidden centres (proved; checked at all 1353 states of **3333**); on **2233** a seal and two classes share a point at every shape (proved). Flat **2222** laid half way between the cone points puts no three types through one point (`#placement-flat`, proved).
- **Interlacing** (`#interlacing`): rules that read only types and P-sides never jump, and under rule R every triple point is a jump (proved). Exactly 18 of the 64 interlacings of a Farey triple are acyclic (`#interlacing-sixtyfour`, proved). Under the sliders, on ten surfaces, the pile, one woven pair and tiers never fail; alternating fails at 88 of the 775 states of **2345**, 113 of **3344**, 225 of **234567** and 34 of **23∗∗** (`#interlacing-sliders`, computed).
- **The colour cycle** never jumps and fails only by width (`#recommendations`, proved); in the census (`#interlacing-census`), at the page's widths, it fails at some state on 0 of 330 four-point spheres with no cone point of order 2, 79 of 120 with one, 34 of 36 with two and 0 of 8 with three (computed, 1,536,834 states), and on the eight **22uu** wherever three colours are in sight (proved).
- **What a colour can say** (`#colour-parts`): every full Twist keeps what a band parts, and on a four-point sphere nothing finer (proved). For bands through handles, the comment in weaving.js (lines 22–28, "the waists and nothing finer") allows only which waists a band crosses an odd number of times, but a full Twist keeps how often, and how often has no bound: on **o3** the class of slope p/q crosses the waist |q| times (proved).
- **Five proposals** (`#recommendations`), each with its price: the colour cycle; the shortest band of each colour; two classes, or tiers; flat **2222** with lines half way between; the rule by direction. Weaving took 16 to 24 ms a frame more than the pile on **3333** in a canvas prototype (observed).

## What holds each claim

- **The table of claims** (`#sources`): each main claim, its mark, and what holds it, with files and lines.
- **`lib/`** ([lib/README.md](lib/README.md)): the scene, the geometry, the rules and a woven SVG panel, over the Fenchel–Nielsen page's own modules at 80d2ecee; and `lib/flat.mjs`, self-contained and not described there: flat fabrics of straight strands in the plane and their symmetry groups, computed exactly (the fabrics of `#sides`; used by `fig-flat.mjs` and `test/flat.test.mjs`).
- **`tools/`**:
  - `audit-today.mjs`: the audit of the 23 surfaces and the six `today-*` pictures.
  - `availability.mjs`: what each of the 27 groups allows.
  - `avail-overview.mjs`: the overview table of `#available`.
  - `avail-marks.mjs`: the marks both use, one rule a column (a module).
  - `census.mjs`: the colour cycle's census and its chart.
  - `rules-sweep.mjs`: every rule under the sliders, on ten surfaces.
  - `three-always.mjs`: the shortest band of each colour at every shape.
  - `research-digests.mjs`: tables and facts digested from `research/`.
  - `fig-flat.mjs`: the fabrics, the checkerboard, local rules.
  - `fig-schematic.mjs`: flat **2222**, the octahedral pile, Borromean rings, binder, chain, direction.
  - `fig-hidden-anatomy.mjs`: hidden symmetry and anatomy.
  - `fig-other-placements.mjs`: seals, two-ply, rings, horocycles, equidistant curves.
  - `fig-handles-mirrors-triangles.mjs`: handles, mirrors, triangle groups.
  - `fig-dynamics.mjs`: events, entries, five features, crowding.
  - `fig-colour.mjs`: the colour panels and the palette.
  - `fig-gallery.mjs`: the gallery of `#available`.
  - `palette.py`: the hues' CIEDE2000 distances under the dichromacies.
  - `curves.mjs`, `colour-stripes.mjs`: modules of the figure tools.
  - `shoot.mjs`: SVG to PNG in headless Chrome.
  - `check.mjs`: the check of the built page.
- **`figures/`**: the page's 86 panels, 80 SVG drawings and six WebP pictures, and one drawing the page does not show (`rings-alternating.svg`, whose facts the rings caption cites), each with a JSON of its facts.
- **`data/facts/`, `data/tables/`**: from `audit-today.mjs` (`today`, `audit-notes`, `prints`), `avail-overview.mjs` (`avail-overview`), `availability.mjs` (the other `avail*`), `census.mjs summary` (`census`), `rules-sweep.mjs merge` (`rules`), `three-always.mjs` (`three`), `research-digests.mjs` (`flat`, `local`, `characters`, `hidden`, `references`) and `fig-schematic.mjs` (`flat2222`, `oct`). The four section tables (`placement`, `interlacing`, `colour`, `claims`) were written by hand: edit them in place.
- **`research/`** ([research/README.md](research/README.md)): the research's scripts and outputs, made at 19c6a428 and rerun at 80d2ecee, but for the batch runs (one sweep each rerun). The originals and the batch output stay in RES, the research's staging folder outside the repository: `$ORBIFOLD_WEAVES_RES`, else `~/drive.unsynced/artifacts/orbifold-weaves`.
- **Two research results the page does not use:** `data/facts/census.json` replaces the scout census (RES `scout/rps-census.jsonl`: the cycle failing on 9 of 120 and 31 of 36, not 79 and 34), which carried one walk of classes per Twist row, missing classes coming into sight, and used a first-order clearance. `data/facts/rules.json` (`dynamics`: lines 33, 37 and 53, its second claim) disagrees with RES `results/dynamics.md` that on **ttuu** a Farey triple never collapses, that on a four-point sphere three colours never meet at one point, and that the three shortest never overlap: on **2233**, at all 313 states with three classes in sight, all three colours meet at a centre of the hidden half turn (PQ)(RS), and the cycle has ρ = 0. The page marks a Farey triple's layout proved only on **tttt** and on **ttuu** with t, u ≥ 3 (`#interlacing-sixtyfour`).
- **`src/index.html`**: the page's text, with slots for numbers, panels and tables. From now on it is the source; the parts it was assembled from are outside the repository.
- **`build.mjs`**: the build; its steps and stops are in its header.
- **`test/`**: 62 tests in six files.

## Build, check, ship

```sh
npm run build            # into ../../docs/orbifold-weaves-in-depth/
node build.mjs --strict  # warnings stop it; see --help
npm test                 # 62 tests, about 20 s
npm run check            # headless Chrome, 1280×800 and 390×844
node tools/check.mjs --url https://yaroslavvb.github.io/animated-groups-fable/orbifold-weaves-in-depth/
```

- `npm test` runs `node --test 'test/*.test.mjs'`; on Node 25, `node --test test/` fails.
- **MathJax:** `../classification-of-surfaces/tools/mathjax_render.mjs`, with `MATHJAX_HOME` (default `~/.cache/mathjax-full-3.2.2`). The built page runs no script.
- **Weight:** the build stops above 4,000,000 bytes for the page and its pictures (about 700 KB gzipped); the check holds a local build to the same 4 MB.
- **Check:** the console, scrolling, slots, panels, text, contrast and links, at both widths; exit code 1 on a failure. `--url` checks a live copy (on Spacesheep, in the viewer's frame).
- **Data:** `audit-today.mjs` needs Chrome, Playwright, `cwebp` and `dwebp`. Three are batch work, best run on a separate machine: `census.mjs all` ran in 3.4 min with 8 workers (`census.json` `run.ready`); `rules-sweep.mjs` ran five jobs at a time under Node 26 and was then merged (`rules.json` `provenance`); `three-always.mjs` makes about 2,000 walks. For words alone, rerun `node tools/census.mjs summary --log RES/build/census/run-census.log` (it reads the run's output in RES; without `--log` it writes `run: null`) or `node tools/rules-sweep.mjs merge --in RES/build/rules-sweep/out2` (the full rerun it was merged from; the default `out/` holds an earlier run).
- **Ship:** commit and push `main` (Pages serves `docs/`). The Spacesheep copy is private: copy `docs/orbifold-weaves-in-depth/` to `~/drive.unsynced/artifacts/orbifold-weaves/site/` and run `~/git0/flush-util/sheep publish site --name '…'` from its parent (the ledger knows the space; `--dry-run` first). Being private, the viewer's address shows a sign-in page to `check.mjs --url` unless signed in.

**Sat 5 Dec 2026:** the row "Voronoi chainmail (the default print)" of the table of prints links
`…#k=3333&print=chain`, where it linked `…#k=3333`. An address with no print in it opens the Fenchel–Nielsen page
in the Jets since that day (its README, "The print stays"). Changed in `data/tables/prints.html`,
`tools/audit-today.mjs` and `data/facts/today.json`; the served page differs by that one link. The row's words
are as they were: the study describes the page at commit `80d2ecee`, where the chainmail was the print it opened
in. Found then: `npm test` passes 60 of 62. The two that fail (`sceneOf says why it cannot`, and `'window'
against data/facts/today.json`) hold the page's Weave to the study's numbers of 3 Dec, and the Weave has changed
since (ten colours for eight; lines on the flat **2222**). Not fixed here.

## Choices he has not judged

- A private Spacesheep space.
- Evidence tables folded (the 23 surfaces, prints, layer groups, characters, hidden symmetry, the sweep, availability); the codes and claims open.
- The order of the sections.
- The codes P1–P9, I0–I7, C0–C7.
- The colour names: vermilion for the page's orange, ochre for #8C6D1F, grey for #56646F.
- The audit's 23 surfaces (16 of the page's 20 chips and 7 more), and the other 4 chips (**33333**, **222222**, **22∗∞**, **222f**) added to the availability tables.
- 39 panels drawn wider than the page's bands (half-width 0.085 to 0.11 against 0.055), 13 others at 0.03 to 0.079.
- Light only.

## Not built

- No proposal is built into the Fenchel–Nielsen page.
- Open: three colours at one point (seen only on the eight **22uu**, ruled out only in a few cases) and, with five or more features, whether full Twists of the page's cuts generate the pure mapping class group (`#recommendations-open`); whether each of the 55 layer groups is the full group of an alternating weave (`#sides-layer`); why the pile jumps on **23∗∗**, which has no handle (interlacing table, I1); which ink is which after a Twist (colour table, C6). Narrowing bands where they crowd is a design not tried.
- The `#today` pictures show the feature names at about 8.5 px.
- No dark theme.
