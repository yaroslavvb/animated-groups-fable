# Spacetime Groups — the crystallography of looping animations

A catalog and tutorial for the **spacetime groups** of 2+1 dimensions: the
crystallographic symmetry groups of animations that loop in time and tile the
plane, after T. J. Fletcher's forgotten 1956 article *Film Groups* and the
classification of Xu–Wu (PRL 120, 096401, 2018;
arXiv:1703.03388), whose appendix C enumerates the 275.

**Site**: https://yaroslavvb.github.io/animated-groups-fable/

Every animation starts paused on a frozen frame: click it to play or pause
(space does the same once it has focus), or point at it and step through the
loop with ← → (shift for finer steps).

- **Tutorial** — animations as spacetime crystals; the 13 strip ("chronofrieze")
  groups live; the operation bestiary (time screw, time glide, time centring,
  glide time-reversal); the classification theorem.
- **Catalog** — all 275 groups of 2+1D, each with a live canvas animation,
  explicit generators, an orbifold symbol and Xu–Wu-style operation
  names; filterable by crystal system, spatial base, time structure,
  (non)symmorphic, product/non-product.
- **Gallery** — featured groups that are *not* products of a plane group with
  a time group, with downloadable looping GIFs.
- **Notation** — "clockwork orbifold" notation: Conway orbifold symbols with
  gyration subscripts (time screws), tilde-marked mirrors (time glides),
  stacking prefixes (time-centred lattices) and a prime clause (time
  reversal); equivalently, Seifert-fibration data of the quotient 3-orbifold.
- **Patterns** — all 609 perfect k-colour pattern types for k ≤ 6,
  recomputed from scratch: colour group + the based seat of the motif (a
  Chaim colour signature with one symbol marked), one plate each with
  presentation and colour permutations, crops of both books where they
  exist. Beyond the book: the exact enumeration gives 64 three-colour
  types where G&S's Figs 8.2.3/8.3.6 show 59, and the previously
  untabulated 186 + 37 + 182 for four, five and six colours. (The earlier
  **Two-Color Patterns** page remains as the detailed k = 2 study.)
- **History** — Fletcher 1956 (zero citations; his counts 7 and 194 vs the
  modern 13 and 275, explained), Shubnikov/Zamorzaev antisymmetry,
  Janssen–Janner–Ascher, choreographic crystals, the H/K theorem.
- **Reaction–diffusion** ([directory of the 17 wallpaper groups](docs/scott-gray-groups.html)) —
  numerically verified time-periodic solutions of the Gray–Scott, complex
  Ginzburg–Landau and Brusselator equations whose wallpaper-group operations
  advance the pattern by prescribed fractions of its period: one page per
  wallpaper group, one entry per forward action of the correspondence (68 in
  all, 51 with a nonzero time shift), one saved catalog per equation. Every
  record was re-admitted from its saved bytes (exact affine phase relations,
  per-channel visibility of every nonzero shift, and unprojected forward
  integration at two timesteps); browsing downloads only the selected animation.
  See the [17-group Gray–Scott search](docs/scott-gray/research/wallpaper/README.md),
  the [Ginzburg–Landau and Brusselator methods](docs/scott-gray/research/equations/README.md),
  and the original [442 solver notes](docs/scott-gray/SOLVER.md).

- **Shubnikov** ([docs/shubnikov/](docs/shubnikov/)) — the 990 cyclic
  colourings σ: G ↠ ℤₙ (n = 2, 3, 4, 6) of the 68 forward film groups under
  E_fwd, recomputed from the geometry and matched class by class against the
  week-38 census, each drawn live as a monochrome film: a sum of clock-locked
  travelling plane waves whose phase sector is the colour, so every symmetry
  g advances every colour by exactly σ(g). The builder
  (`docs/shubnikov/tools/build_census.py`) proves in exact rational arithmetic
  that each picture's full symmetry group is G and nothing more. The n = 2
  slice is Shubnikov's black-and-white groups; the 324 colourings the clock
  cannot see carry their plane colour-group names
  (`docs/shubnikov/tools/name_colourings.py`).

- **Studio** ([docs/shubnikov/studio/](docs/shubnikov/studio/)) — an editor
  for two-colour films with the symmetry of a census class, opening in
  `g95-n2-3`, the class of Plume Monochrome. A design is a list of shapes
  with motions (orbit, path, spin, rock, pulse, blink) and of waves; the
  group makes the copies, so the film has the class's symmetry whatever is
  drawn. Shapes flood the ground (a soft Voronoi diagram of their copies),
  stamp it, or invert it. All 307 two-colour classes are offered; the whole
  design travels in the link. See its
  [README](docs/shubnikov/studio/README.md).

- **Two features, two handles** ([docs/two-features-two-handles.html](docs/two-features-two-handles.html),
  source in [standalone/two-features-two-handles/](standalone/two-features-two-handles/)) —
  interactive Fenchel–Nielsen Poincaré disc & 3D orbifold explorer across all
  five Conway–Thurston feature kinds (`n`, `22`, `∗`/`∗n`, `×`, `½ o`) with
  custom orbifold typing, multi-pair chains, WebGL2 rendering, and smooth
  60 FPS interactive panning.

- **PQRS pillows** ([docs/pqrs-pillows.html](docs/pqrs-pillows.html),
  source in [standalone/pqrs-pillows/](standalone/pqrs-pillows/), live at
  https://spacesheep.dev/@yaroslavvb/pqrs-pillows) — the sphere with four cone
  points as two pillows joined along a loop, in 3D beside its pattern: three
  coupled partition cards (Length and Twist of each way to pair the cone
  points; activating another leaves the pattern in place), the journey
  surface → two pillows → open crowns, the pattern's commas on the surface.

- **Orbifold through local flips** ([docs/orbifold-through-local-flips.html](docs/orbifold-through-local-flips.html),
  source in [standalone/orbifold-through-local-flips/](standalone/orbifold-through-local-flips/)) —
  type any orbifold; cuts part its special points into groups, each cut with
  a Length and a Twist that move one group against the other, and a click on
  a cut (edge flip, handle swap, mirror pop and merge, arc flip, slide)
  groups them another way while the pattern stays exactly where it is. The
  print's commas are only ever moved, never changed. Hyperbolic, plane and
  sphere; Undo; the state travels in the link. See its
  [README](standalone/orbifold-through-local-flips/README.md).

- **Famous orbifolds** ([docs/famous-orbifolds.html](docs/famous-orbifolds.html),
  dataset in [docs/data/famous-orbifolds.json](docs/data/famous-orbifolds.json),
  mirror at https://spacesheep.dev/@yaroslavvb/famous-orbifolds) —
  curated hierarchical showcase of 103 famous 2D orbifolds, symmetry groups,
  and surfaces from the literature across 8 categories and 18 sub-families
  (spherical, friezes, wallpapers, hyperbolic triangles &amp; Escher prints,
  modular &amp; cusped orbifolds, open funnels &amp; Schottky groups, higher-genus
  moduli spaces, and Thurston's 4 bad orbifolds), cross-linked to the
  visualizers and *Orbifolds in the world*.

- **Orbifolds in the world** ([docs/orbifolds-in-the-world/](docs/orbifolds-in-the-world/index.html),
  a copy of https://spacesheep.dev/@yaroslavvb/orbifolds-in-the-world as deployed Thu 19 Nov 2026,
  version `b89dc2ffaac7`, less its closing note to Yaroslav; its source lives with that space) —
  real-world examples for each of the 17 wallpaper symmetries, 257 photos from museum collections
  and Wikimedia Commons, each credited with its licence, and six examples on the sphere.
  Mirrored here at Yaroslav's ask, Sat 5 Dec 2026.

- **Turbulence Multi-Scale** ([docs/turbulence-multi-scale.html](docs/turbulence-multi-scale.html),
  source in [standalone/turbulence-multi-scale/](standalone/turbulence-multi-scale/), mirror at
  https://spacesheep.dev/@yaroslavvb/turbulence-multi-scale) —
  reproduction of Pavel Dobryakov's WebGL Fluid Simulation with continuous
  multi-colored jets, simultaneous two-finger pinch-to-zoom &amp; pan
  (touch, Mac trackpad, mouse wheel), and a 14-level telescoping
  Navier–Stokes cascade with Kolmogorov time dilation so filaments stay
  razor-sharp from 1× up to 16,000× zoom. See its
  [README](standalone/turbulence-multi-scale/README.md).

- **238 Voronoi — Fast-Scroll Playground** ([docs/voronoi-238.html](docs/voronoi-238.html),
  source in [standalone/voronoi-238/](standalone/voronoi-238/), mirror at
  https://spacesheep.dev/@yaroslavvb/voronoi-238) —
  standalone WebGL2 **(2,3,8)** hyperbolic Voronoi chainmail factored out
  for high-speed scrolling and ghosting inspection: analytic reflection
  folding into $\Delta(\pi/2,\pi/3,\pi/8)$ + a pre-baked `192×192`
  `RGBA16F` SDF texture (zero CPU tiling, `< 0.2 ms` JS/frame at 120 Hz,
  infinite rim detail, exact $\Delta^+(2,3,8)$ camera re-anchoring),
  bright high-contrast colors, Native/60/30 Hz rate pacing, and
  Sharp / 2-pass Flow / single-pass Exact analytic motion blur across
  Poincaré disc, upper half-plane, and Klein disc. See its
  [README](standalone/voronoi-238/README.md).

- **∗532 Voronoi — Spherical Fast-Scroll Playground** ([docs/voronoi-star532.html](docs/voronoi-star532.html),
  source in [standalone/voronoi-star532/](standalone/voronoi-star532/), mirror at
  https://spacesheep.dev/@yaroslavvb/voronoi-star532) —
  standalone WebGL2 **∗532** icosahedral spherical Voronoi chainmail optimized
  for zero-skip mobile/120 Hz scrolling and multi-imprint ghosting elimination:
  opaque (`alpha: false`) branchless 5-step GPU reflection folding into
  $\Delta(\pi/2,\pi/3,\pi/5)$ with hardware `fwidth()` limb AA, compact blur FBOs,
  zero-commit WebGL fast-path (`0` SurfaceFlinger drops on Pixel 9 Pro XL,
  `0.4 ms` Sharp / `1.1 ms` Tent Flow GPU on Metal), bright high-contrast colors,
  Native/60/30 Hz rate pacing, coprime 2-pass $\text{sinc}^2$ `Tent` shutter
  (`10 → 1` white-line retinal imprints at `60 Hz` fast flick, measured via
  `npm run bench:ghosting`), plus `1f`/`2f`/`Off` and `Flow`/`Exact` modes across
  Globe and Stereographic projections. See its
  [README](standalone/voronoi-star532/README.md).

## The computation (`enumerate/`)

The classification is recomputed from scratch in exact rational arithmetic
(pure Python, no dependencies):

- `exact.py` — Smith normal form with transforms; linear congruence solvers.
- `stcore.py` — Zassenhaus cocycle formalism for Galilean spacetime
  crystallography: arithmetic classes (magnetic point group + spacetime
  lattice), H¹(P, ℝⁿ/L) with coboundary quotient, and the normaliser action
  (lattice re-basings, Galilean boosts, combined orientation flips) as a
  pruned integer conjugation search.
- `validate_2d.py` — anchor: reproduces the 17 wallpaper groups.
- `enumerate_1p1.py` — anchor: reproduces the 13 spacetime groups of 1+1D
  with Xu–Wu's names.
- `enumerate_2p1.py` — the 2+1D enumeration (275 groups; per-system totals
  match Xu–Wu Table II).
- `enumerate_colored.py` — the coloured 2D crystals (269 colour groups,
  k ≤ 6; Table 8.2.1 of Grünbaum & Shephard).
- `enumerate_patterns.py` — the 88 two-colour pattern types as orbits of
  (orbifold stratum, index-2 subgroup) pairs under the affine normaliser;
  Chaim's generators and presentations verified exactly; emits
  `docs/data/two-color-patterns.json`.
- `enumerate_patterns_k.py` — the 609 k-colour pattern types (k ≤ 6) as
  orbits of *based* chains S(M) ≤ H ≤ Γ: for non-normal H the admissibility
  of a seat depends on the point of the stratum, so seats are enumerated
  modulo the translations normalising H and orbits taken under Schreier
  generators of the stabiliser of H in the affine normaliser; anchored to
  the 52/88 counts and G&S's three-colour figures (which the computation
  exceeds by five types); emits `docs/data/patterns.json`.
- `correspondence_symbols.py` — the crystallographic generator symbols on
  the correspondence pages (International Tables projection symbols: lens,
  triangle, diamond, hexagon and edge-prolonging screw tails, each one
  filled outline); rewrites the snapshot `correspondence-source.html` in
  place, `--check` verifies it is current.
- `split_correspondence.py` — cuts that snapshot into the served pages:
  `docs/correspondence.html` (the index with one card per wallpaper group)
  and `docs/correspondence-<hm>.html`, one page per wallpaper group (17);
  old `correspondence.html#g244` links are redirected by the index.
- `correspondence_symbol_guide.py` — the symbol guide
  `docs/correspondence-symbols.html`, which `split_correspondence.py` writes
  with the other pages: one card for each of the 21 diagram symbols, with the
  operation written out, the plates that draw it, and a figure of what it does
  to a polar crystal and to its colour plate (drawn and animated by
  `docs/js/correspondence-symbols.js`). The "Diagram symbols" card of every
  correspondence page links to it. `node tools/check_symbol_guide.mjs` checks
  the figures' geometry and `tools/check_symbol_guide.browser.mjs` the page in
  Chrome or WebKit.
- `correspondence_visualizations.py` — the "Visualizations" section
  `split_correspondence.py` puts under each entry's Extra links: up to four
  Showcase clips of that group, chosen from `docs/showcase/data/showcase.json`
  (featured first, the kinds taking turns, no picture twice), and a card for
  every explorer, full-screen viewer and tool that draws the group, each with
  a true count read from the shipped atlases or a short true description;
  `--json` prints the per-group data.
- `designer_links.mjs` — the `designer.html#…` deep link of each group in the
  designer's menu (one ring, one seed), encoded with the designer's own
  `docs/js/designer/urlstate.js`; writes `docs/data/designer-links.json`,
  `--check` verifies it is current. Needs a modern node.
- `sync_crops.py` — copies the MathWorld thumbnails and the book crops for
  the three-colour types from the sibling repo, matching crops by the
  audited labels printed in their highlight boxes (several source files are
  misnamed); emits `docs/data/crops.json`.
- `export.py` — feature extraction (rotation centres with phases, mirror/glide
  line classes, reversal cosets), clockwork symbols, catalog JSON.
- `optimize_bases.py` — picks each spec's motif base point to maximise the
  minimum distance between orbit points (the renderer sizes motifs by it).
- `optimize_aspect.py` — picks each cell's aspect ratio, a free modulus of an
  oblique or rectangular lattice, so the orbit is isotropic on screen; only
  where every operation provably stays an isometry.
- `gifs.py` — renders the featured groups to looping GIFs (PIL), mirroring
  `docs/js/renderer.js` motif for motif.
- `verify_animations.py` — group axioms, layout and pixel-level invariance for
  every spec; run before every deploy.

Run order:

```bash
python3 exact.py && python3 validate_2d.py && python3 enumerate_1p1.py
python3 enumerate_2p1.py -v
python3 export.py && python3 optimize_bases.py && python3 optimize_aspect.py
python3 verify_animations.py
```

## Mathematica port (`wolfram/`)

The full catalog as a Wolfram Language package: `FilmGroupAnimation[95]`
gives an interactive `Manipulate` of any of the 275 groups,
`FilmGroupBrowser[]` steps through the whole catalog, and the group data is
stored exactly and re-verified against the group axioms in exact arithmetic.
See [wolfram/README.md](wolfram/README.md) and the guide notebook
`wolfram/FilmGroupsGuide.nb`.

## References

- T. J. Fletcher, "Film Groups", *Math. Gazette* **40** (1956) 15–19.
  [doi:10.2307/3610262](https://doi.org/10.2307/3610262)
- S. Xu, C. Wu, "Space-Time Crystal and Space-Time Group", *PRL* **120**,
  096401 (2018). [arXiv:1703.03388](https://arxiv.org/abs/1703.03388)
- C. Ke, C. Wu, "Two-Dimensional Space-Time Groups: Classification and
  Applications" (2026). [arXiv:2604.05619](https://arxiv.org/abs/2604.05619)
- Conway, Delgado Friedrichs, Huson, Thurston, "On Three-dimensional Space
  Groups". [arXiv:math/9911185](https://arxiv.org/abs/math/9911185)
- Conway, Burgiel, Goodman-Strauss, *The Symmetries of Things* (2008).
- Grünbaum, Shephard, *Tilings and Patterns* (1987), Chapters 5 and 8.

Built with Claude Code (Fable 5).
