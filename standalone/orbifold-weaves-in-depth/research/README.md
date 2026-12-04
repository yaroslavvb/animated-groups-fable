# research/ — the scripts and data the study's tables and claims rest on

Copies of the small scripts, downloaded sources and outputs behind the study's generated tables
(`data/tables/{flat,local,characters,hidden,references}.html` and `data/facts/{flat,characters,hidden}.json`) and
behind the claims of the page's own sections (the table "What holds each main claim", and the tables of colour,
placement and interlacing). They were copied on Thu 3 Dec 2026 from the research staging folder outside the
repository (`~/drive.unsynced/artifacts/orbifold-weaves` on the machine where the research ran; **RES** below), in
two passes: the first, from RES `math/`, for the generated tables (sections 1 to 7); the second for the page's
claims (sections 8 to 11). Every script was then run once from its place here. The outputs in this folder are those
runs' outputs, not copies; sections 6 and 10 compare them with the originals.

The tables and facts are made from this folder alone. From the study folder (`standalone/orbifold-weaves-in-depth`):

```
node tools/research-digests.mjs      # about a second; prints its checks and exits 1 if any fails
```

## 1. Which table rests on which file

| table, facts | read from `research/` | made by |
|---|---|---|
| `flat.html`, `flat.json` | `sidedness-flat/dictionary.json` (the 91 characters, one by one) | `dictionary.py` |
| | `characters/table.json` (the 46 types; the trivial character of each group) | `make_tables.py` |
| | `sidedness-flat/results.json` (11 fabrics, symmetry computed from the crossings) | `weaves.py` |
| | `characters/flat_weaves.json` (exact search for straight alternating weaves) | `flat_weaves.py` |
| `local.html` | rows written in the tool from the research digests' local lemmas; the computed instances it names are in `sidedness-flat/results.json` and `sphere_check.json` | `weaves.py`, `sphere_check.py` |
| `characters.html`, `characters.json` | `characters/table.json` (list `brief`: the 23 surfaces) | `make_tables.py` |
| `hidden.html`, `hidden.json` | `hidden-symmetry/data/runs.json` | `digest.mjs`, from the runs of `tables.sh`, `wide.sh` |
| | `hidden-symmetry/data/sweep-{3333,o3}.summary.txt`, `.mirror.txt` | `sweep.mjs`, `sweep-summary.mjs`, `sweep-mirror.mjs` |
| `references.html` | `literature/references.bib` (81 entries; field `opened` says what was read) | the literature research, in RES |

`tools/research-digests.mjs` cross-checks the two plane-group sources against each other (`dictionary.json`
against `table.json`: counts, kernels, layer-group numbers and symbols, statuses) and fails on any disagreement.

## 2. The folders

**`sidedness-flat/`** (from RES `math/sidedness-flat/`): the 17 plane groups, every sidedness character
ε: G → ±1 and the layer group {(g, ε(g))} it is; eleven fabrics.

| file | what |
|---|---|
| `planegroups.py` | exact arithmetic for layer symmetries (M, t, s); identifies a group among the 80 layer groups by an explicit affine change of coordinates onto the general positions of International Tables vol. E |
| `dictionary.py` → `dictionary.json`, `.md` | every character of every plane group and its layer group; 17 + 46 different layer groups |
| `weaves.py` → `results.json`, `.md` | eleven fabrics (plain, 2/2, 3/1, 2/1, 3/2, 3/3 twills, 5-end satin, basket, kagome, plain on rectangular and rhombic grids): the full symmetry group by brute force |
| `count_check.py` → `count_check.json` | the "exactly two alternating interlacings" theorem by brute force on period tori; the count of interlacings |
| `sphere_check.py` → `sphere_check.json` | the alternation theorem on three arrangements of great circles (∗432 twice, ∗532) |
| `sources/pyxtal/layer.csv` | general positions of the 80 layer groups as PyXtal ships them (section 4) |

**`characters/`** (from RES `math/characters/`): Hom(G, Z/2) of orbifold groups, its types, kernels and, for the
plane groups, layer groups.

| file | what |
|---|---|
| `orbichar.py` | the library: presentations, the rank r = 2h + c + max(E + k − 1, 0) + M, types under the moves, kernels by gluing and by rule, the local status of ε_alt |
| `planegroups.py` → `plane_groups.json` | the 17 groups in the repository's models: characters counted twice, the 46 classes, kernels, layer groups from two sources (PyXtal and spglib) |
| `flat_weaves.py` → `flat_weaves.json` | exact search over straight shadows: which classes are ε_alt of a weave in general position |
| `test_rank.py` → `test_rank.json` | the rank formula against the linear system of the presentation on 456,624 symbols |
| `test_kernel.py` → `test_kernel_full.json`, `test_kernel.json` | the kernel's orbifold four ways (gluing, rule, χ doubled, H₁); argument `0` = no time limit (kept as `test_kernel_full.json`), default = 45 s |
| `make_tables.py` → `table.json`, `table.md` | the tables of the study's groups, from the files above |
| `sources/pyxtal/{layer.csv,symbols.json}`, `sources/wikipedia/Layer_group.wiki` | layer-group positions and symbols (section 4) |
| `sources/spglib/spg_layers.c`, `trim_spglib.py` | the layer-group part of spglib's `spg_database.c` and the script that cut it out (section 4) |

**`hidden-symmetry/`** (from RES `math/hidden-symmetry/`): the whole symmetry group of the lines of the Fenchel–Nielsen
page's weave, against the surface's own group; hidden half-turn centres per fundamental domain.

| file | what |
|---|---|
| `hslib.mjs` | the page's own modules, imported unchanged; generic states; every isometry carrying the lines to themselves (found from flags) |
| `analyse.mjs`, `run.mjs`, `batch.mjs` | one surface at one state; several in one process |
| `slopes.mjs` | every simple class up to a length, read along one period; intersection counts against \|ps − qr\| |
| `flat.mjs` | flat 2222 (the pillow), lines through and between the cone points |
| `wide.mjs`, `wide.sh`, `wide-tally.py` | the whole search at states drawn over Lengths 1 to 4.2 and Twists −0.5 to 0.5 |
| `tables.sh` | every table run, parts `a` to `d`; text logs in `data/` |
| `digest.mjs` (new here) | condenses the JSON of the runs into `data/runs.json`, one record a run; prints nothing it did not read |
| `sweep.mjs`, `sweep-summary.mjs`, `sweep-mirror.mjs` | the Length × Twist sweeps of 3333 and o3 (33 Lengths 0.6 to 7, 41 Twists −0.5 to 0.5) |
| `data/` | the text logs of every run, `runs.json`, the sweep summaries |
| `markoff.py` (second pass) | the trace identity on 222t, read off the runs of `slopes.mjs` and the two sweeps (sections 8 to 10) |

**`literature/`** (from RES `math/literature/`): `references.bib` (81 entries) and three exact checks the tables lean
on: `euler_check.py` (Riemann–Hurwitz for the quoted inclusions of signatures), `slopes_check.py` (intersection
numbers on the flat torus and pillowcase against |ps − qr| and 2|ps − qr|), `check_weaves.py` (the classical
fabrics' symmetry types by direct computation); each with its `.out.txt`.

## 3. What the copies read from the repository (read only)

- `hidden-symmetry/hslib.mjs` and `flat.mjs`: `standalone/fenchel-nielsen/src/{weave,model,tree,hyp,weaving,flat}.js`
  (and what they import). The research ran against commit `19c6a428`; the reruns here used commit `80d2ecee`,
  where `model.js` and `weaving.js` had changed (92 lines added, 11 removed). The outputs are the same, apart from
  rounding residuals in the two sweeps (section 6).
- `characters/planegroups.py`: `enumerate/enumerate_colored.py`, `enumerate/enumerate_patterns.py` (imported with
  bytecode writing off), `docs/data/colored.json`, `docs/data/colored-gs.json`.
- The repository is found four folders up from the script, or at `$AGF_REPO` if set.
- What the scripts of the second pass read: section 9.

## 4. Sources from outside

| file | from |
|---|---|
| `{sidedness-flat,characters}/sources/pyxtal/layer.csv` (one file, copied twice; 20,719 bytes) | PyXtal, `pyxtal/database/layer.csv`, branch `master`: recorded as raw.githubusercontent.com/MaterSim/PyXtal (sidedness-flat) and github.com/qzhu2017/PyXtal (characters); file times 3 Dec 2026 |
| `characters/sources/pyxtal/symbols.json` | PyXtal, `pyxtal/database/symbols.json`, the same branch and day |
| `characters/sources/wikipedia/Layer_group.wiki` | Wikipedia, "Layer group", raw wikitext (`action=raw`); the research's bibliography says fetched 2 Dec 2026, the file time is 3 Dec |
| `characters/sources/spglib/spg_layers.c` (96,691 bytes) | cut from spglib `src/spg_database.c` (github.com/spglib/spglib, branch `develop`, 3 Dec 2026; 680,684 bytes) |
| `colour/logs/sources/machado.html` (46,839 bytes; second pass) | the page of the matrices of Machado, Oliveira and Fernandes (2009), www.inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation/CVD_Simulation.html, fetched 3 Dec 2026 by RES `math/colour/check_sources.sh`; read by `colour/check_machado.py` |

No commit hash was recorded for spglib or PyXtal, nor a version of the Machado page; these SHA-256 sums identify
the files used:

```
379c549025f91ac05a611631114ff8202fa2d802bc29e15f79479c7985373346  colour/logs/sources/machado.html
fe0be84c051e1bbadcc57ddfad7c80dcf5a9682ef0b7ccf10d1ee1143eefb78e  sidedness-flat/sources/pyxtal/layer.csv
fe0be84c051e1bbadcc57ddfad7c80dcf5a9682ef0b7ccf10d1ee1143eefb78e  characters/sources/pyxtal/layer.csv
b65561be6925756698d2e1f9f65f48b7709158e5813525200cda683b15c78755  characters/sources/pyxtal/symbols.json
c593c4b0b184a2e78e233153c539c15cf1eba9c1e252df18508690c1e221eec4  characters/sources/wikipedia/Layer_group.wiki
511b2403fc8227f4ccb28d372b932f542ff785a55d8d6ec7ef46a42eac35e867  characters/sources/spglib/spg_layers.c
bf1ab8a74e1d275e20ee4145bd409b62b5295e680599d3a112a41d396bde56bd  spglib src/spg_database.c (the full file, not kept)
```

The trim (`trim_spglib.py`) keeps `symmetry_operations[]` entries 7389 to 8146 (the layer groups) and the two
layer-group arrays verbatim and writes the space-group entries 0 to 7388 as `0`, so every index stays valid; it
asserts that the layer groups' entries are copied exactly. Run: `python3 -I trim_spglib.py <the full spg_database.c>`
(it writes `spg_layers.c` beside itself). `characters/planegroups.py` reads the full `spg_database.c` when it is
put beside the trim, and the trim otherwise.

## 5. What was changed in the copies (first pass; the second pass: section 9)

Compared line by line with RES: 25 scripts and sources are the same byte for byte; 3 files are new
(`characters/sources/spglib/spg_layers.c`, `trim_spglib.py`, `hidden-symmetry/digest.mjs`); 7 were changed, in
paths only, each change marked by a comment starting "(copy in":

- `characters/planegroups.py`: the repository is found four folders up (was a fixed path); reads `spg_layers.c`
  when `spg_database.c` is absent.
- `hidden-symmetry/hslib.mjs`: the repository is found four folders up (was a fixed path).
- `hidden-symmetry/{batch.mjs,tables.sh,wide.mjs,wide.sh,wide-tally.py}`: the JSON of each run goes to
  `$HS_JSON_DIR` (default `data/json`) instead of `data/`, because those 99 files (about 0.5 MB) are not kept here.

## 6. Rerunning, and what the reruns here gave

One process at a time, from each folder. Times are those printed here (an Intel Mac, one core).
`python3 -B -E -s` (no bytecode, no `PYTHON*` variables, no user site folder) is used rather than `-I`, because
`test_rank.py` and `test_kernel.py` import `orbichar` from beside them, which `-I` does not allow.

```
cd research/sidedness-flat
python3 -B -E -s planegroups.py  > planegroups.out.txt     # 4.0 s
python3 -B -E -s weaves.py       > weaves.out.txt          # 3.6 s
python3 -B -E -s count_check.py  > count_check.out.txt     # 1.5 s
python3 -B -E -s sphere_check.py > sphere_check.out.txt    # (not printed; seconds)
python3 -B -E -s dictionary.py   > dictionary.out.txt      # 5.7 s

cd ../characters
python3 -B -E -s planegroups.py  > planegroups.out.txt     # (not printed; seconds)
python3 -B -E -s flat_weaves.py  > flat_weaves.out.txt     # 19.9 s
python3 -B -E -s test_rank.py    > test_rank.out.txt       # 11.5 s
python3 -B -E -s test_kernel.py 0 > test_kernel_full.out.txt && mv test_kernel.json test_kernel_full.json   # 143.3 s
python3 -B -E -s test_kernel.py  > test_kernel.out.txt     # 45.1 s: stops at its time limit
python3 -B -E -s make_tables.py  > make_tables.out.txt     # (not printed; seconds)

cd ../hidden-symmetry                                      # J = any folder outside research/
HS_JSON_DIR=J bash tables.sh a   # 4 s     then b 87 s, c 27 s, d 42 s
HS_JSON_DIR=J bash wide.sh a     # 37 s    then b 19 s
HS_JSON_DIR=J python3 -B -E -s wide-tally.py > data/wide-tally.txt
HS_JSON_DIR=J node digest.mjs    # -> data/runs.json
# the sweeps, from a folder S that has a data/ folder (sweep-summary.mjs prints the path it is given):
cd S && node <research>/hidden-symmetry/sweep.mjs 3333 --nl=33 --nt=41 --out=data/sweep-3333.jsonl --budget=560
        node <research>/hidden-symmetry/sweep.mjs o3   --nl=33 --nt=41 --out=data/sweep-o3.jsonl   --budget=560
        node <research>/hidden-symmetry/sweep-summary.mjs data/sweep-3333.jsonl        > <research>/hidden-symmetry/data/sweep-3333.summary.txt
        node <research>/hidden-symmetry/sweep-summary.mjs data/sweep-o3.jsonl --torus  > <research>/hidden-symmetry/data/sweep-o3.summary.txt
        node <research>/hidden-symmetry/sweep-mirror.mjs  data/sweep-3333.jsonl        > <research>/hidden-symmetry/data/sweep-3333.mirror.txt
        node <research>/hidden-symmetry/sweep-mirror.mjs  data/sweep-o3.jsonl          > <research>/hidden-symmetry/data/sweep-o3.mirror.txt
# 3333: 532 s, o3: 93 s here (one node process each; 165 s and 34 s on the machine the research used).
# A sweep that reaches --budget stops cleanly and goes on from where it stopped when run again.

cd ../literature
python3 -B -E -s euler_check.py  > euler_check.out.txt
python3 -B -E -s slopes_check.py > slopes_check.out.txt
python3 -B -E -s check_weaves.py > check_weaves.out.txt
```

Every run exited 0. Against the outputs in RES, with the run times taken out:

- `sidedness-flat` and `characters`: every output (the 13 JSON and Markdown files) is the same, or the same apart
  from run times, except `test_kernel.json`. That run stops at its 45 s limit, so how far it gets depends on the
  machine: here 2,034 symbols and 34,714 characters, in RES 2,087 and 35,508; no failure in either. It shows only
  in `table.json`'s `checks`. The run without a limit (`test_kernel_full.json`: 5,653 symbols, 117,946
  characters, no failure) is the same.
- `literature`: the three logs are the same byte for byte.
- `hidden-symmetry`: every text log in `data/` is the same, or the same apart from run times; of the 99 JSON
  files of the runs, 89 are the same and 10 differ in run times only.
- The two sweeps: the mirror lists are the same, and so is the o3 summary apart from its computing time. In the
  1,353 states of each, every index, hidden-centre count and class count is the same. What differs is rounding
  residuals, in 21 states of each sweep: how far a line's image misses its class under a tested half turn (differences
  up to 1.5e-7), how far a gap deviates from a quarter of the length (up to 3e-8), how far a triangle's third side
  is off (up to 1.2e-9); and, at one o3 state, the least number of lines a half turn was tested on (by 2). Two of
  those residuals are printed in the 3333 summary: the greatest deviation of a gap, 0.00000185 in RES and
  0.00000182 here, and the largest miss, 0.0000072 and 0.00000705. Why they differ was not established: the
  originals ran on another machine, and the page's `model.js` and `weaving.js` changed in between (section 3).

## 7. Not kept here (first pass; the second pass: section 11)

- The JSON of the runs of `tables.sh` and `wide.sh` (99 files, about 0.5 MB) and the JSON lines of the two
  sweeps (about 1.7 MB each) are not kept; `data/runs.json` and the sweep summaries hold what the tables read.
- Not copied: RES's figure scripts, debugging scripts, `sweep-odd.mjs` and the report builders, and the
  downloaded papers under RES `math/literature/raw/` and `math/sidedness-flat/sources/` (other than `layer.csv`):
  no table reads them. (`markoff.py` came in the second pass.)
- `references.bib` is the research's own record of what was opened; its `opened` levels were not checked again.

## 8. The page's claims: the folders of the second pass

The page's table "What holds each main claim" names each script by its path here (`research/...`) or in the
study's `tools/`. The second pass copied 89 files from RES and wrote one more; each folder keeps the layout of the
RES folder it came from, so the scripts' own relative imports work.

| folder | from RES | what it holds | the page's sections |
|---|---|---|---|
| `placement/` | `math/placement/` | flat 2222 with its lines between the cone points; seals and two-ply; mirror bands; the 18 triangle groups; circles round the features (`orb.mjs`, `weavelab.mjs`: the page's modules, read only) | Placement |
| `dynamics/` | `math/dynamics/` | the 64 interlacings of three bands; what a slider does to a rule: triple points, classes coming into sight, ties of rank, cyclic triangles narrower than the bands (`dyn.mjs`: the library) | Interlacing, What we would add |
| `sidedness-hyperbolic/` | `math/sidedness-hyperbolic/` | the census of ε = det · κ, every motion of 92 states tested (`lab.mjs`, `census1.mjs`) | A weave has two sides |
| `hidden-symmetry/markoff.py` | `math/hidden-symmetry/` | the trace identity on 222t, over the runs of `slopes.mjs` and the two sweeps | Placement (hidden symmetry) |
| `scout/`, `recipe/` | `scout/`, `recipe/` | the cyclic colour rule on four-point spheres (`rps*.mjs`, `three-always.mjs`) and with five features (`iris5.mjs`); `recipe/weavelab.mjs` is their library | Interlacing, Placement |
| `colour/` | `math/colour/` | the count of types; what a full Twist keeps, on four-point spheres, with handles and with mirrors; splits in two; the palette under colour-vision deficiency (`colourlab.mjs`: the library) | Colour |
| `render/` | `design/render/` | what over and under costs a frame on a canvas in headless Chrome (`render-svg.mjs`, `demos.mjs`, `page-scene.mjs`, `weavelab.mjs`) | What we would add |
| `pqrs-weaves/` | `audit/pqrs-weaves/` | the PQRS weaves page's rules under its sliders (cloth and binder) | What we would add |
| `fn-rings/` | `audit/fn-rings/` | the page's Rings and chainmail under its sliders, and the widths of their lenses (`lib.mjs`, `static.mjs`) | Placement, Interlacing |
| `checks/` | `build/prose-scratch/<folder>/` (section 10) | short checks of the page's statements, made at commit 80d2ecee while the page was written | The weave today, Colour, Placement, What we would add |

## 9. What the copies of the second pass read, and what changed in them

- The page's modules, `standalone/fenchel-nielsen/src/` (read only), found four folders up from each script
  (`path.resolve(import.meta.dirname, '../../../..')`: Node 20.11 or later) or at `$AGF_REPO`. `pqrs-weaves/` reads
  the PQRS weaves page's modules from the repository's `docs/pqrs-weaves/` (the audit had copied them beside itself;
  the files it imports are the same byte for byte at 80d2ecee).
- `checks/` reads the study's `tools/audit-today.mjs`, `lib/` and `data/facts/today.json`, and
  `colour/colourlab.mjs` here.
- `render/canvas-time.mjs` needs Playwright and pngjs (wherever Node finds them from this folder up, else the copy
  under `~/.cache/codex-runtimes/`, as before) and Google Chrome at its usual place on a Mac.
- Of the 89 files (723,677 bytes), 46 are the same byte for byte and 43 were changed in paths only, each change
  marked by a comment starting "(copy in". The kinds of change: a fixed path of the repository replaced by "four
  folders up" (or a relative path to the study's `tools/`, `lib/`, `data/`, or to `colour/colourlab.mjs`); the
  mini's default `AGF_REPO` taken out of `dynamics/mini_*.sh` and `scout/census-on-mini.sh`; the PQRS engine's
  folder; and outputs too big to keep sent to a folder named by a variable, by default the script's own folder as
  before: `CENSUS_OUT` (`sidedness-hyperbolic/sweep.mjs` writes `census.json`, `motions.json` and `records/` there,
  1.7 MB, and `numbers.mjs`, `mkmd.mjs` read them there), `HS_JSON_DIR` and `HS_SWEEP_DIR`
  (`hidden-symmetry/markoff.py` reads the runs' JSON and the sweeps' JSON lines of section 6 from them),
  `RENDER_OUT` (`render/canvas-time.mjs`'s PNGs and JSON).
- New: `placement/run-eps-extra.sh`. RES kept `eps-extra.log` but not how it was made; its four commands are read
  off the log's four headers, and they give the log again byte for byte.

## 10. Rerunning the second pass, and what the reruns gave

At commit 80d2ecee, on an Intel Mac, one process at a time (Node v25.2.1); each command from the folder named. The
research ran at 19c6a428, where the page's `model.js` and `weaving.js` were older (section 3). "Same" means the same
byte for byte; "same but for run times" means the same once the printed times are taken out.

**`placement/`** (each a few seconds)

| run | output | against RES `math/placement/` |
|---|---|---|
| `node flat.mjs > flat.log` | `flat.log` | same |
| `node rightangled.mjs > rightangled.log` | `rightangled.log` | same |
| `node quasi.mjs 3333 > quasi-3333.log` (and `4444`, `iiii`) | `quasi-*.log` | same |
| `bash run-eps.sh`, `bash run-eps-triangles.sh`, `bash run-eps-extra.sh` (`eps.mjs`) | `eps.log`, `eps-triangles.log`, `eps-extra.log` | same |
| `bash run-twoply-eps.sh` (`twoply-eps.mjs`) | `twoply-eps.log` | same but for run times |
| `bash run-circles.sh` (`circles.mjs`) | `circles.log` | same |
| `mkdir -p data; bash run-triangles.sh` (`survey.mjs`) | `triangles.log` (and `data/tri-*.out`, 152 KB, not kept) | same |

**`dynamics/`**: the two short batches in full; of each batch meant for the mini, its first sweep.

| run | output | against RES `math/dynamics/data/` |
|---|---|---|
| `node octahedral.mjs > data/octahedral.txt` | `data/octahedral.txt` | same |
| `node event_flip.mjs 2345 0 1 len 2.6104472 > data/event_flip.txt`, then `>>` with `2345 1 1 len 2.8440896 --d 0.0001` and `234567 1 1 len 3.663933 --d 0.00002` | `data/event_flip.txt` | same |
| `bash run_tiers.sh > data/tiers_check.txt` (`tiers_check.mjs`, 5 s) | `data/tiers_check.txt` | same |
| `bash run_share.sh > data/share.txt` (`share.mjs`, 6 s) | `data/share.txt` | same |
| `node appear.mjs 2345 0 1 len --steps 800 --show 1` | `data/appear-2345-0-1-len.txt` | the first 9 lines of `appear.txt`, the same ("15 of 56") |
| `node ranks.mjs 2345 0 all --steps 400` | `data/ranks-2345-0.jsonl` | its 2 lines of `ranks.jsonl`, the same |
| `node small.mjs 2379 0 all --steps 800` | `data/small-2379-0.txt` | its 10 lines of `small.txt`, the same |
| `node census.mjs 2345 0 1 len --len 3200 --out data/census_2345_0_1_len.jsonl` (39 s) | `data/census_2345_0_1_len.jsonl` | the first line of `census_s0.jsonl`: the same to 8 significant digits (the 7 triangles, their places and kinds; their sizes agree to 1 part in 10^11); the copy adds the field `CUT`, which `census.mjs` gained after that run |
| `node event_ranks.mjs census_2345_0_1_len` | `data/event_ranks_2345_0_1_len.txt` | its event, the first 3 lines of `event_ranks.txt`, the same |

**`sidedness-hyperbolic/`** (C = a folder outside `research/`)

| run | output | against RES `math/sidedness-hyperbolic/` |
|---|---|---|
| `CENSUS_OUT=C node sweep.mjs` (26 s) | `sweep.log` (and in C: `census.json`, `motions.json`, `records/`) | 92 records, failed 0, as in RES; the first two lines differ (machine, commit, the hashes of `model.js` and `weaving.js`) and the run times |
| `CENSUS_OUT=C node numbers.mjs > numbers.txt` | `numbers.txt` | same but for the line naming the run and the line of times |
| `CENSUS_OUT=C node mkmd.mjs` | `census.md`, `checks.json` | `census.md`: sections A to J and L the same, the line naming the run aside; sections K and M are missing, as they read `crown.json` and `centres.json` of RES's `crown.mjs` and `centres.mjs`, not copied (no claim rests on them). `checks.json`: same but for date, machine and commit |

**`hidden-symmetry/markoff.py`**: `HS_JSON_DIR=J HS_SWEEP_DIR=S/data python3 -B -E -s markoff.py > data/markoff.txt`,
J and S as in section 6 (the reruns of section 6 were read) → `data/markoff.txt`, `markoff.json`,
`markoff-sweeps.json`: same.

**`scout/`**

| run | output | against RES |
|---|---|---|
| `node iris5.mjs 33333 300 1 > iris5-33333.txt`, `node iris5.mjs 34567 300 2 > iris5-34567.txt` | `iris5-*.txt` | same as RES `build/prose-scratch/interlacing/iris5-*.txt` (already a rerun at 80d2ecee) but for run times: 388 of 875, 64 of 217 |
| `node rps.mjs 3333 0` and `3333 1`, `2223 0`, `2345 0`, `2345 1`, `3344 0`, `>> rps.txt` | `rps.txt` | 0 defects in all six, as the scouting record in RES `results/` (its section 1) has it; the number of neighbouring pairs differs in four (3333 seed 1: 48 here, 45 recorded; 2223: 42 and 45; 2345: 42 and 46, against 36 and 42). RES kept no output of these runs, so the cause was not found |
| `node three-always.mjs 3333 16 4`, `node three-always.mjs 2345 16 4`, `>> three-always.txt` | `three-always.txt` | as recorded: 82 of 85 states, longest 7.71, least ρ 2.53 (3333); 82, 7.24, 0.15 (2345) |
| `node rps-census.mjs worker 60 50 2345` (1 s) | not kept | the 2345 line of RES `scout/rps-census.jsonl`, the same |

**`colour/`** (`python3 -B -E -s`, except `check_machado.py`, run with `-I` as its header says)

| run | output | against RES `math/colour/` |
|---|---|---|
| `python3 -B -E -s counts.py > logs/counts.log` | `logs/counts.log`, `data/counts.json` | same |
| `python3 -B -E -s splits_twist.py > logs/splits_twist.log` (3 s) | `logs/splits_twist.log` | same |
| `python3 -B -E -s palette.py > logs/palette.log` | `logs/palette.log`, `data/palette.json` | same (the study's `tools/palette.py` is this script changed to write the figure's JSON) |
| `python3 -I check_machado.py > logs/machado_check.log` | `logs/machado_check.log` | same |
| `bash run_fourcone.sh > logs/fourcone.log` (`fourcone.mjs`, 5 s) | `logs/fourcone.log`, `data/fourcone.jsonl` | same but for run times: 14 states, the formula on 497 of 497 pairs, the colour the slope mod 2 in 14 of 14 |
| `bash run_fulltwist.sh > logs/fulltwist.log`, `bash run_fulltwist_mirrors.sh > logs/fulltwist_mirrors.log` (`fulltwist.mjs`, `fulltwist_mirrors.mjs`, 9 s) | the two logs, `data/fulltwist.jsonl`, `data/fulltwist_mirrors.jsonl` | same but for run times: 18 + 6 Twists, 184 + 39 classes followed, 167 + 32 found again, the colour kept by all (RES ran them at 19c6a428, before bands through handles were shaded by length) |
| `node handles.mjs > logs/handles.log` | `logs/handles.log`, `data/handles.json` | same |
| `python3 -B -E -s plainweave.py > logs/plainweave.log` | `logs/plainweave.log` | same |

**`render/`**: `RENDER_OUT=R node canvas-time.mjs` (35 s, one headless Chrome; R a folder outside `research/`),
run twice → `canvas-time.json` (the second run's; its PNGs not kept). The counts (bands, patches, paths, arcs) and
the pixels where the canvas differs from the SVG are the same as in RES `design/render/out/canvas-time.json`; the
pixels where curves differ from arcs on 3333 were 88,364 in the first run and 87,344, as in RES, in the second. The
times differ: a frame
at a time on 3333, pile then weave, 53.3 and 69.0 ms in the first run, 57.5 and 76.0 ms in the second, against 49.8
and 74.0 ms in RES, so the weave cost 15.6 and 18.5 ms a frame more here against 24.2 in RES; on 2345, 16.7 and
18.8 ms, then 17.1 and 18.8 ms, against 16.7 and 17.5 ms.

**`pqrs-weaves/`**: `SIG=2233 NTW=120 NEXT=200 NL=48 node sweep.mjs > sweep-2233.out.txt` (65 s; `run-sweeps.sh`
runs six surfaces so) → `sweep-2233.out.txt`, `sweep-2233.json`. Against RES `audit/pqrs-weaves/`: every count of the
stratified, plain-cloth and kagome rows is the same (the plain cloth: FLIPS 0; cyclic/acyclic triangles 0/1303,
0/1804, 0/588); in two modular-fan rows and one chainmail row `alt same/diff` differs by 1 or 2 (7023/2999 here,
7025/2997 in RES); where a spacing of 0 is first met differs in four rows; and the run times.

**`fn-rings/`**

| run | output | against RES `audit/fn-rings/` |
|---|---|---|
| `node sweep.mjs <s> 120` for `2222`, `22222`, `2345`, `'23**'`, `3333`, `o33` (5 to 20 s each; `run-sweeps.sh` takes the surfaces as arguments) | `data/sweep-<s>.json` | the six the same |
| `node check-sweeps.mjs > check-sweeps.out.txt` | `check-sweeps.out.txt` | as in RES `results/fn-rings.md`: ringLensEvents 45, ringRunsWithDefects 0, chainLensEvents 77, chainTripleEvents 86 |
| `node lens-width.mjs > lens-width.log` | `lens-width.log` | same |

**`checks/`**: `node <name>.mjs > <name>.out.txt` for each, a second or less. RES kept the output of four of them;
the others are set against the numbers the page's sources record.

| script | from RES `build/prose-scratch/` | what the run gave |
|---|---|---|
| `f22.mjs` | `referee-today/` | 22f: no class kept, in each of the three windows tried (1.9, 1.4 and 2.2 times the shortest) |
| `flat-width.mjs` | `referee-today/` | flat 2222 at Length 1: one class in sight, half-width 0.055 |
| `canvas.mjs` | `referee-today/` | at the built page's canvas, 798 × 541 css px: on 3333, 252 points of three lines, 126 purple + vermilion + vermilion and 126 blue + vermilion + vermilion; on o33 the bands 2.9111 and 3.2448 through the handle |
| `recheck.mjs` | `review-today/` | the same 252 points (126 + 126) at 798 × 541, and the two o33 bands of 3.0746 at Twist 0 |
| `sweep.mjs` | `revise-today/` | the sums of `data/facts/today.json`'s sweep: one colour 359, no band 8, 160 at the two shortest Lengths |
| `o33-swap.mjs` | `revise-today/` | o33: 2.9111 (z 4.6) and 3.2448 (z 4.8625) trade places between Twist −0.1 and 0.1; one group at Twist 0 |
| `ramp-at-zero.mjs`, `ramp-order-drawn-80d2ecee.mjs` | `today/` | `ramp-order-drawn-80d2ecee.json` the same as RES's |
| `lost3.mjs` | `referee-recommendations/` | the same as RES `edit-unify/lost3.out` (7.000, 0.713, 7.067) |
| `check80.mjs` | `colour/` | the same as RES `colour/check80.out` |
| `ref80.mjs` | `referee-colour/` | the same as RES `revise-colour/ref80.out` |
| `check-2345-overlap.mjs` | `table-claims/` | 2345 at Length 2.76642, Twist 0.24: ρ 0.70167 |
| `which-class.mjs` | `revise-placement/` | 23∞: the class of 2.63392 three lines through each of 87 cone points of order 3, the class of 1.92485 two through each point of order 2; 237: each class two through each point of order 2 |
| `ramp-o2222.mjs` | `review-colour/` | o2222: bands through the handle painted from the ramp beside bands of the types whose hues it ends in |

## 11. Not rerun, and not kept (second pass)

- Not rerun here in full: the batches meant for the mini (through `run_remote`): `dynamics/mini_census.sh` (235
  sweeps, 464,335 steps; about 95 minutes on one core here, at the 12 ms a step of the sweep above),
  `mini_ranks.sh`, `mini_small.sh` and `mini_appear.sh`, and `tables.mjs`, `ranks_digest.mjs`, `small_digest.mjs`,
  which read those batches' output; `scout/rps-census.mjs all` (494 surfaces in eight processes;
  `census-on-mini.sh`). Section 10 reruns one sweep of each. Their digests stay in RES
  (`math/dynamics/data/tables.md`, `ranks.md`, `small.md`, `appear.txt`, `event_ranks.txt`,
  `event_ranks_longer.txt`; `scout/rps-census.jsonl`).
- Not kept: the census's `census.json`, `motions.json` and `records/` (1.7 MB), the dynamics batches' JSON lines
  (6.3 MB in RES), the placement survey's `data/tri-*.out`, the render PNGs.
- Not copied: RES `math/colour/verify_report.py` (its sums are those of the colour logs above, and it reads files of
  scripts not copied), the colour folder's other scripts (`run_all.sh`, `run_surface.mjs`, `summarise.mjs`,
  `collisions.mjs`, `flat2222.mjs`, `halftwist.mjs`, `waistswap.mjs`), RES `math/sidedness-hyperbolic/crown.mjs` and
  `centres.mjs`, and the other scratch scripts of `build/prose-scratch/`.
