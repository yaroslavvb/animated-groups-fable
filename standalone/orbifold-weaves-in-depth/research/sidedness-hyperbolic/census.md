# Census: the alternating weave on the hyperbolic surfaces of the brief

Made by `sweep.mjs` on Intel-mbp (2026-12-03T23:44:56.034Z, node v25.2.1), from the Fenchel–Nielsen page's own modules at commit `80d2ecee` of the repo (`standalone/fenchel-nielsen/src`, unchanged; the first 16 hex digits of each file's SHA-256 are in `census.json`). This file is written by `mkmd.mjs` from `census.json` (table K from `crown.json`, table M from `centres.json`) and holds nothing that is not in them. To make it again: `node sweep.mjs && node crown.mjs && node centres.mjs && node mkmd.mjs` (the sweep takes 25.5 s).

92 records: 23 surfaces at 4 states. 78 hold a family of bands; 6 are the default state again (a surface with three features and no cut has no Length or Twist to move); 4 are skipped (flat `2222`); 4 have nothing to weave (`22f`: the engine lists no class); 0 failed.

## How to read it

- **State.** `default`: the surface as the page opens on its bare signature. `g1`, `g2`, `g3` (generic-1, 2, 3): the surface cut into pairs of pants, every Length times a factor in 0.75 to 1.25 and every Twist in −0.35 to 0.35 turns, from the seeds 1, 2, 3 of the scouting recipe's generator; mirrors keep Twist 0, as the page holds them. The address of each state (`k=…&p=…&c=…`, the page's own) is in `census.json`.
- **Family.** `sight`: every class the page draws (in sight: shorter than 1.9 times the shortest; the simple ones, or by the page's fallback the non-simple ones where there is no simple one: marked *loose*). `two`: the two shortest classes that cross. `general`: where `sight` is not in general position, the largest set of its classes that is (ties: the shortest classes first). `descending`: the largest set in general position whose alternating weave is kept by the whole group.
- **(ε, det, κ)** of a motion g of the group acting on a family: ε = +1 if g carries the alternating weave to itself (at every crossing compared, the line on top goes to the line on top), −1 if it turns it over; det = −1 for a mirror or a glide; κ = −1 if an odd number of lines of the family part a point x from g x. The formula under test: ε = det · κ.
- **Descends**: ε = +1 on every generator of the group (a set that generates it: `report.md`, section 2.4): the checkerboard weave of the plane is carried to itself by every motion of the group. `–`: no verdict (the family is not in general position, so it has no alternating weave; or it has no crossing).
- **An alternating weave on the orbifold**: a second test, made crossing by crossing (`report.md`, section 5): is there *any* interlacing, alternating along every line, that every motion of the group carries to itself? Where the family descends, yes: the checkerboard weave. Where it does not, the answer can still be yes: the lines may make more than one connected piece in the plane, and the checkerboard weave turned over on some of the pieces is kept by the group (section L).
- Classes are numbered from the shortest (0, 1, 2, …) within each state; a class is listed with its length and what it is (`cut`, `waist`, `mirror`, `neck`, `arc`, `funnel cuff`, `glide`, the handles it runs through an odd number of times, and, where it parts the cone points into two sets, which from which).

## A. The formula ε = det · κ: every motion tested

Over the whole census: **13404 tests** of a motion on a family (193 families, 155 in general position, 184 with a crossing). ε was read crossing by crossing in **10179** of them; in all of those ε = det · κ: **0 violations**. Lines lost under a motion: 0; crossings lost (no listed crossing at the image, or not of the images of the two lines): 0; κ read at two points and found different: 0; ε mixed over the crossings of one motion: 0; κ not readable: 0. Alternation defects of the checkerboard rule: 0 in 38672 pairs of neighbouring crossings along a line.

Where ε was not read: 2613 tests are on the 38 families that are not in general position (no alternating weave: only det and κ are read there) and 312 on the 9 families with no crossing; on the 146 families in general position with a crossing, ε was read in 10179 of 10479 tests, and in the other 300 the motion carries no listed crossing onto a place inside the disc where crossings are listed (generators and named motions among these were then read on a conjugate or in a wider picture: next paragraph but one).

| pattern (ε, det, κ) | tests |
|---|---:|
| (+,+,+) | 7522 |
| (−,+,−) | 1680 |
| (+,−,−) | 679 |
| (−,−,+) | 298 |

Generators, in the families in general position that have a crossing: 2370; ε read on the generator itself 2292, on a conjugate 10, in a wider picture 68, taken from det · κ alone 0, unknown 0.

The list of lines, made again from one line of each class and the tiles (`report.md`, section 2.2): 405 of 405 classes checked; 7374 lines made, 7374 listed; missing from the engine's list 0; listed but not made 0; classes not checked (one period of the line leaves the picture) 0.

The area count (`report.md`, section 2.5: one tile of each kind, each over the order of its stabilizer, against −2χ of the signature): agrees in 82 of 82 records.

| surface | state | R | tiles | kinds of tile | area / π of one tile of each kind | −2χ of the signature | generators | families | tests | ε read | (+,+,+) | (−,+,−) | (+,−,−) | (−,−,+) | violations | defects |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `3333` | default | 3.8 | 418 | 4 | 1.3333 | 1.3333 | 10 | 3 | 192 | 128 | 128 | 0 | 0 | 0 | 0 | 0/322 |
| `3333` | g1 | 3.8 | 404 | 4 | 1.3333 | 1.3333 | 10 | 2 | 130 | 130 | 130 | 0 | 0 | 0 | 0 | 0/302 |
| `3333` | g2 | 3.8 | 416 | 4 | 1.3333 | 1.3333 | 10 | 2 | 134 | 134 | 134 | 0 | 0 | 0 | 0 | 0/299 |
| `3333` | g3 | 3.8 | 436 | 4 | 1.3333 | 1.3333 | 10 | 3 | 189 | 126 | 126 | 0 | 0 | 0 | 0 | 0/311 |
| `2233` | default | 3.8 | 698 | 4 | 0.6667 | 0.6667 | 10 | 4 | 416 | 312 | 204 | 108 | 0 | 0 | 0 | 0/275 |
| `2233` | g1 | 3.8 | 665 | 4 | 0.6667 | 0.6667 | 12 | 4 | 392 | 294 | 174 | 120 | 0 | 0 | 0 | 0/260 |
| `2233` | g2 | 3.8 | 681 | 4 | 0.6667 | 0.6667 | 12 | 4 | 392 | 294 | 176 | 118 | 0 | 0 | 0 | 0/261 |
| `2233` | g3 | 3.8 | 681 | 4 | 0.6667 | 0.6667 | 12 | 4 | 376 | 282 | 172 | 110 | 0 | 0 | 0 | 0/252 |
| `2223` | default | 3.8 | 1213 | 4 | 0.3333 | 0.3333 | 10 | 3 | 522 | 348 | 259 | 89 | 0 | 0 | 0 | 0/312 |
| `2223` | g1 | 3.8 | 1221 | 4 | 0.3333 | 0.3333 | 12 | 2 | 358 | 358 | 268 | 90 | 0 | 0 | 0 | 0/313 |
| `2223` | g2 | 3.8 | 1213 | 4 | 0.3333 | 0.3333 | 12 | 2 | 354 | 354 | 267 | 87 | 0 | 0 | 0 | 0/315 |
| `2223` | g3 | 3.8 | 1195 | 4 | 0.3333 | 0.3333 | 12 | 3 | 537 | 358 | 272 | 86 | 0 | 0 | 0 | 0/315 |
| `2345` | default | 3.8 | 404 | 4 | 1.4333 | 1.4333 | 10 | 2 | 124 | 124 | 124 | 0 | 0 | 0 | 0 | 0/675 |
| `2345` | g1 | 3.8 | 401 | 4 | 1.4333 | 1.4333 | 10 | 2 | 120 | 120 | 120 | 0 | 0 | 0 | 0 | 0/300 |
| `2345` | g2 | 3.8 | 406 | 4 | 1.4333 | 1.4333 | 10 | 2 | 120 | 120 | 120 | 0 | 0 | 0 | 0 | 0/301 |
| `2345` | g3 | 3.8 | 408 | 4 | 1.4333 | 1.4333 | 10 | 2 | 116 | 114 | 114 | 0 | 0 | 0 | 0 | 0/300 |
| `22222` | default | 3.8 | 725 | 6 | 1.0000 | 1.0000 | 16 | 3 | 282 | 188 | 140 | 48 | 0 | 0 | 0 | 0/134 |
| `22222` | g1 | 3.8 | 684 | 6 | 1.0000 | 1.0000 | 22 | 3 | 270 | 179 | 134 | 45 | 0 | 0 | 0 | 0/130 |
| `22222` | g2 | 3.8 | 699 | 6 | 1.0000 | 1.0000 | 22 | 3 | 273 | 181 | 133 | 48 | 0 | 0 | 0 | 0/126 |
| `22222` | g3 | 3.8 | 665 | 6 | 1.0000 | 1.0000 | 24 | 3 | 294 | 195 | 145 | 50 | 0 | 0 | 0 | 0/122 |
| `234567` | default | 4.7689 | 812 | 8 | 4.8143 | 4.8143 | 22 | 2 | 162 | 152 | 152 | 0 | 0 | 0 | 0 | 0/18234 |
| `234567` | g1 | 4.647 | 710 | 8 | 4.8143 | 4.8143 | 24 | 2 | 184 | 173 | 173 | 0 | 0 | 0 | 0 | 0/3445 |
| `234567` | g2 | 4.6262 | 693 | 8 | 4.8143 | 4.8143 | 24 | 2 | 160 | 143 | 143 | 0 | 0 | 0 | 0 | 0/3179 |
| `234567` | g3 | 4.0673 | 372 | 8 | 4.8143 | 4.8143 | 26 | 2 | 110 | 92 | 92 | 0 | 0 | 0 | 0 | 0/2974 |
| `237` | default | 3.8 | 3741 | 2 | 0.0476 | 0.0476 | 4 | 1 | 947 | 947 | 947 | 0 | 0 | 0 | 0 | 0/636 |
| `o33` | default | 3.8 | 256 | 4 | 2.6667 | 2.6667 | 14 | 3 | 120 | 80 | 62 | 18 | 0 | 0 | 0 | 0/80 |
| `o33` | g1 | 3.8 | 272 | 4 | 2.6667 | 2.6667 | 22 | 3 | 123 | 82 | 64 | 18 | 0 | 0 | 0 | 0/68 |
| `o33` | g2 | 3.8 | 266 | 4 | 2.6667 | 2.6667 | 22 | 3 | 117 | 78 | 60 | 18 | 0 | 0 | 0 | 0/64 |
| `o33` | g3 | 3.8 | 272 | 4 | 2.6667 | 2.6667 | 22 | 2 | 88 | 88 | 68 | 20 | 0 | 0 | 0 | 0/64 |
| `o3` | default | 3.8 | 246 | 2 | 1.3333 | 1.3333 | 8 | 3 | 126 | 84 | 57 | 27 | 0 | 0 | 0 | 0/126 |
| `o3` | g1 | 3.8 | 276 | 2 | 1.3333 | 1.3333 | 12 | 3 | 132 | 88 | 62 | 26 | 0 | 0 | 0 | 0/132 |
| `o3` | g2 | 3.8 | 234 | 2 | 1.3333 | 1.3333 | 12 | 3 | 132 | 88 | 62 | 26 | 0 | 0 | 0 | 0/132 |
| `o3` | g3 | 3.8 | 240 | 2 | 1.3333 | 1.3333 | 12 | 3 | 132 | 88 | 62 | 26 | 0 | 0 | 0 | 0/132 |
| `oo` | default | 4.014 | 271 | 4 | 4.0000 | 4.0000 | 18 | 3 | 102 | 54 | 42 | 12 | 0 | 0 | 0 | 0/94 |
| `oo` | g1 | 3.8 | 208 | 4 | 4.0000 | 4.0000 | 28 | 2 | 74 | 64 | 51 | 13 | 0 | 0 | 0 | 0/73 |
| `oo` | g2 | 3.8346 | 232 | 4 | 4.0000 | 4.0000 | 28 | 3 | 120 | 69 | 56 | 13 | 0 | 0 | 0 | 0/73 |
| `oo` | g3 | 3.8 | 219 | 4 | 4.0000 | 4.0000 | 28 | 2 | 76 | 66 | 53 | 13 | 0 | 0 | 0 | 0/74 |
| `o2222` | default | 4.32 | 524 | 8 | 4.0000 | 4.0000 | 24 | 4 | 252 | 143 | 115 | 28 | 0 | 0 | 0 | 0/104 |
| `o2222` | g1 | 4.0123 | 400 | 8 | 4.0000 | 4.0000 | 34 | 2 | 128 | 110 | 94 | 16 | 0 | 0 | 0 | 0/68 |
| `o2222` | g2 | 3.8535 | 322 | 8 | 4.0000 | 4.0000 | 40 | 3 | 180 | 147 | 106 | 41 | 0 | 0 | 0 | 0/62 |
| `o2222` | g3 | 4.1461 | 440 | 8 | 4.0000 | 4.0000 | 38 | 3 | 204 | 191 | 138 | 53 | 0 | 0 | 0 | 0/103 |
| `333*` | default | 3.8 | 325 | 4 | 2.0000 | 2.0000 | 12 | 2 | 96 | 94 | 60 | 0 | 17 | 17 | 0 | 0/68 |
| `333*` | g1 | 3.8 | 318 | 4 | 2.0000 | 2.0000 | 14 | 2 | 106 | 106 | 72 | 0 | 17 | 17 | 0 | 0/168 |
| `333*` | g2 | 3.8 | 315 | 4 | 2.0000 | 2.0000 | 14 | 2 | 106 | 106 | 72 | 0 | 17 | 17 | 0 | 0/174 |
| `333*` | g3 | 3.8 | 340 | 4 | 2.0000 | 2.0000 | 14 | 2 | 96 | 92 | 68 | 0 | 12 | 12 | 0 | 0/72 |
| `33*` | default | 3.8 | 420 | 2 | 0.6667 | 0.6667 | 6 | 2 | 146 | 146 | 72 | 0 | 74 | 0 | 0 | 0/126 |
| `33*` | g1 | 3.8 | 384 | 2 | 0.6667 | 0.6667 | 6 | 2 | 154 | 154 | 72 | 0 | 82 | 0 | 0 | 0/130 |
| `33*` | g2 | 3.8 | 380 | 2 | 0.6667 | 0.6667 | 6 | 2 | 154 | 154 | 72 | 0 | 82 | 0 | 0 | 0/130 |
| `33*` | g3 | 3.8 | 384 | 2 | 0.6667 | 0.6667 | 6 | 2 | 154 | 154 | 72 | 0 | 82 | 0 | 0 | 0/130 |
| `23**` | default | 3.8 | 296 | 4 | 2.3333 | 2.3333 | 14 | 3 | 123 | 73 | 35 | 11 | 23 | 4 | 0 | 0/209 |
| `23**` | g1 | 3.8 | 310 | 4 | 2.3333 | 2.3333 | 18 | 3 | 138 | 128 | 55 | 23 | 38 | 12 | 0 | 0/154 |
| `23**` | g2 | 3.8 | 303 | 4 | 2.3333 | 2.3333 | 18 | 3 | 135 | 68 | 26 | 24 | 10 | 8 | 0 | 0/10 |
| `23**` | g3 | 3.8 | 300 | 4 | 2.3333 | 2.3333 | 18 | 2 | 88 | 84 | 32 | 13 | 31 | 8 | 0 | 0/356 |
| `o*` | default | 3.8 | 201 | 2 | 2.0000 | 2.0000 | 10 | 3 | 108 | 66 | 29 | 9 | 22 | 6 | 0 | 0/88 |
| `o*` | g1 | 3.8 | 200 | 2 | 2.0000 | 2.0000 | 14 | 3 | 96 | 61 | 24 | 12 | 20 | 5 | 0 | 0/92 |
| `o*` | g2 | 3.8 | 197 | 2 | 2.0000 | 2.0000 | 14 | 3 | 96 | 61 | 24 | 12 | 20 | 5 | 0 | 0/89 |
| `o*` | g3 | 3.8 | 192 | 2 | 2.0000 | 2.0000 | 14 | 3 | 96 | 61 | 24 | 12 | 20 | 5 | 0 | 0/91 |
| `33*23` | default | 3.8 | 325 | 5 | 1.8333 | 1.8333 | 21 | 1 | 61 | 0 | 0 | 0 | 0 | 0 | 0 | 0/0 |
| `33*23` | g1 | 3.8 | 324 | 5 | 1.8333 | 1.8333 | 27 | 1 | 58 | 0 | 0 | 0 | 0 | 0 | 0 | 0/0 |
| `33*23` | g2 | 3.8 | 317 | 5 | 1.8333 | 1.8333 | 27 | 1 | 58 | 0 | 0 | 0 | 0 | 0 | 0 | 0/0 |
| `33*23` | g3 | 3.8 | 320 | 5 | 1.8333 | 1.8333 | 27 | 1 | 58 | 0 | 0 | 0 | 0 | 0 | 0 | 0/0 |
| `22*22` | default | 3.8 | 508 | 5 | 1.0000 | 1.0000 | 21 | 3 | 252 | 168 | 72 | 22 | 22 | 52 | 0 | 0/28 |
| `22*22` | g1 | 3.8 | 518 | 5 | 1.0000 | 1.0000 | 27 | 3 | 261 | 167 | 54 | 42 | 29 | 42 | 0 | 0/90 |
| `22*22` | g2 | 3.8 | 522 | 5 | 1.0000 | 1.0000 | 27 | 3 | 267 | 170 | 56 | 42 | 30 | 42 | 0 | 0/131 |
| `22*22` | g3 | 3.8 | 510 | 5 | 1.0000 | 1.0000 | 27 | 3 | 273 | 179 | 56 | 46 | 31 | 46 | 0 | 0/52 |
| `23i` | default | 3.8 | 619 | 2 | 0.3333 | 0.3333 | 4 | 3 | 483 | 161 | 161 | 0 | 0 | 0 | 0 | 0/82 |
| `iiii` | default | 3.8 | 202 | 4 | 4.0000 | 4.0000 | 10 | 3 | 48 | 32 | 32 | 0 | 0 | 0 | 0 | 0/110 |
| `iiii` | g1 | 3.8 | 216 | 4 | 4.0000 | 4.0000 | 10 | 2 | 62 | 62 | 62 | 0 | 0 | 0 | 0 | 0/104 |
| `iiii` | g2 | 3.8 | 202 | 4 | 4.0000 | 4.0000 | 10 | 2 | 58 | 58 | 58 | 0 | 0 | 0 | 0 | 0/101 |
| `iiii` | g3 | 3.8 | 204 | 4 | 4.0000 | 4.0000 | 10 | 2 | 62 | 62 | 62 | 0 | 0 | 0 | 0 | 0/91 |
| `of` | default | 3.8 | 106 | 2 | 2.0000 | 2.0000 | 8 | 3 | 57 | 38 | 29 | 9 | 0 | 0 | 0 | 0/68 |
| `of` | g1 | 3.8 | 99 | 2 | 2.0000 | 2.0000 | 12 | 3 | 54 | 36 | 24 | 12 | 0 | 0 | 0 | 0/62 |
| `of` | g2 | 3.8 | 98 | 2 | 2.0000 | 2.0000 | 12 | 3 | 54 | 36 | 24 | 12 | 0 | 0 | 0 | 0/61 |
| `of` | g3 | 3.8 | 97 | 2 | 2.0000 | 2.0000 | 12 | 3 | 54 | 36 | 24 | 12 | 0 | 0 | 0 | 0/63 |
| `fff` | default | 3.8 | 22 | 2 | 2.0000 | 2.0000 | 4 | 1 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0/0 |
| `fff` | g1 | 3.8 | 26 | 2 | 2.0000 | 2.0000 | 4 | 1 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0/0 |
| `fff` | g2 | 3.8 | 26 | 2 | 2.0000 | 2.0000 | 4 | 1 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0/0 |
| `fff` | g3 | 3.8 | 24 | 2 | 2.0000 | 2.0000 | 4 | 1 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0/0 |

## B. All classes in sight

Lines and crossings are those of the picture: lines that pass within R of the middle, crossings within R − 0.15. "On the orbifold": the crossing points up to the group, with how many lines pass through each (2: a double point).

| surface | state | classes in sight | lines | crossings | points on the orbifold | general position | descends | an alternating weave on the orbifold | turned over by (det · κ = −1) |
|---|---|---|---:|---:|---|---|---|---|---|
| `3333` | default | 0: 2.6339 QR\|PS; 1: 2.6339 hidden cut RS\|PQ; 2: 3.8497 QS\|PR; 3: 3.8497 QS\|PR | 150 | 385 | 2 with 2 lines, 4 with 3 lines | no | – | – |  |
| `3333` | g1 | 0: 2.3151 cut RS\|PQ; 1: 3.184 QR\|PS; 2: 3.2991 QS\|PR | 102 | 161 | 6 with 2 lines | yes | yes | yes |  |
| `3333` | g2 | 0: 2.3438 cut RS\|PQ; 1: 3.1447 QS\|PR; 2: 3.2883 QR\|PS | 100 | 165 | 6 with 2 lines | yes | yes | yes |  |
| `3333` | g3 | 0: 2.3726 cut RS\|PQ; 1: 3.0182 QS\|PR; 2: 3.4216 QR\|PS; 3: 4.4298 QR\|PS | 143 | 403 | 2 with 2 lines, 4 with 3 lines | no | – | – |  |
| `2233` | default | 0: 1.734 hidden cut RS\|PQ; 1: 1.9248 QR\|PS; 2: 2.7457 QS\|PR; 3: 2.7457 QS\|PR | 175 | 614 | 2 with 2 lines, 1 with 3 lines, 1 with 4 lines | no | – | – | half turn at P2; half turn at Q2 |
| `2233` | g1 | 0: 1.5241 cut RS\|PQ; 1: 2.272 QR\|PS; 2: 2.3519 QS\|PR | 117 | 219 | 1 with 2 lines, 1 with 3 lines | no | – | – | half turn at P2; half turn at Q2 |
| `2233` | g2 | 0: 1.5431 cut RS\|PQ; 1: 2.2479 QS\|PR; 2: 2.3473 QR\|PS | 118 | 218 | 1 with 2 lines, 1 with 3 lines | no | – | – | half turn at P2; half turn at Q2 |
| `2233` | g3 | 0: 1.562 cut RS\|PQ; 1: 2.1635 QS\|PR; 2: 2.4421 QR\|PS | 117 | 209 | 1 with 2 lines, 1 with 3 lines | no | – | – | half turn at P2; half turn at Q2 |
| `2223` | default | 0: 1.317 QR\|PS; 1: 1.317 hidden cut RS\|PQ; 2: 1.9248 QS\|PR; 3: 1.9248 QS\|PR | 137 | 397 | 1 with 2 lines, 2 with 3 lines | no | – | – | half turn at R2; half turn at P2; slide along cut 1 |
| `2223` | g1 | 0: 1.1575 cut RS\|PQ; 1: 1.592 QR\|PS; 2: 1.6496 QS\|PR | 89 | 164 | 3 with 2 lines | yes | yes | yes |  |
| `2223` | g2 | 0: 1.1719 cut RS\|PQ; 1: 1.5723 QS\|PR; 2: 1.6441 QR\|PS | 94 | 165 | 3 with 2 lines | yes | yes | yes |  |
| `2223` | g3 | 0: 1.1863 cut RS\|PQ; 1: 1.5091 QS\|PR; 2: 1.7108 QR\|PS; 3: 2.2149 QR\|PS | 142 | 373 | 1 with 2 lines, 2 with 3 lines | no | – | – | half turn at R2; half turn at Q2; slide along cut 1 |
| `2345` | default | 0: 2.5357 hidden cut RS\|PQ; 1: 2.6233 QR\|PS; 2: 3.7968 QS\|PR; 3: 3.7968 QS\|PR | 127 | 358 | 14 with 2 lines | yes | yes | yes |  |
| `2345` | g1 | 0: 2.2288 cut RS\|PQ; 1: 3.147 QR\|PS; 2: 3.2446 QS\|PR | 89 | 156 | 6 with 2 lines | yes | yes | yes |  |
| `2345` | g2 | 0: 2.2564 cut RS\|PQ; 1: 3.0933 QS\|PR; 2: 3.2511 QR\|PS | 92 | 155 | 6 with 2 lines | yes | yes | yes |  |
| `2345` | g3 | 0: 2.2841 cut RS\|PQ; 1: 2.9696 QS\|PR; 2: 3.3832 QR\|PS | 83 | 150 | 6 with 2 lines | yes | yes | yes |  |
| `22222` | default | 0: 2.1226 hidden cut ST\|PQR; 1: 2.1226 hidden cut RST\|PQ; 2: 2.1226 QR\|PST; 3: 2.1226 RS\|PQT; 4: 2.1226 QRS\|PT; 5: 3.2338 RT\|PQS; 6: 3.2338 RT\|PQS; 7: 3.2338 QST\|PR; 8: 3.2338 QST\|PR; 9: 3.2338 QRT\|PS; 10: 3.2338 QRT\|PS; 11: 3.2338 QS\|PRT; 12: 3.2338 QS\|PRT; 13: 3.2338 QT\|PRS; 14: 3.2338 QT\|PRS | 290 | 1715 | 10 with 2 lines, 5 with 6 lines | no | – | – |  |
| `22222` | g1 | 0: 1.8656 cut RST\|PQ; 1: 2.0409 RT\|PQS; 2: 2.3203 RS\|PQT; 3: 2.3618 QRT\|PS; 4: 2.4099 cut ST\|PQR; 5: 2.5508 QT\|PRS; 6: 2.7828 QR\|PST; 7: 2.8908 QST\|PR; 8: 3.0295 QS\|PRT; 9: 3.1866 QRS\|PT; 10: 3.4138 QS\|PRT | 213 | 768 | 2 with 2 lines, 3 with 4 lines, 2 with 5 lines | no | – | – | half turn at Q2; half turn at S2; slide along cut 1; slide along cut 2 |
| `22222` | g2 | 0: 1.7707 RS\|PQT; 1: 1.8888 cut RST\|PQ; 2: 2.3487 QT\|PRS; 3: 2.3581 cut ST\|PQR; 4: 2.5012 QRS\|PT; 5: 2.7147 QST\|PR; 6: 2.8494 QR\|PST; 7: 3.1387 QRT\|PS; 8: 3.1396 RT\|PQS; 9: 3.1685 RT\|PQS; 10: 3.1882 QS\|PRT | 199 | 752 | 2 with 2 lines, 3 with 4 lines, 2 with 5 lines | no | – | – | half turn at R2; half turn at T2; slide along cut 2 |
| `22222` | g3 | 0: 1.912 cut RST\|PQ; 1: 2.137 RT\|PQS; 2: 2.3064 cut ST\|PQR; 3: 2.3512 RS\|PQT; 4: 2.506 QT\|PRS; 5: 2.5233 QRT\|PS; 6: 2.5647 QST\|PR; 7: 2.7212 QS\|PRT; 8: 2.9428 QR\|PST; 9: 3.2706 QRS\|PT; 10: 3.5182 QRS\|PT | 211 | 758 | 2 with 2 lines, 3 with 4 lines, 2 with 5 lines | no | – | – | half turn at P2; half turn at T2; slide along cut 1; slide along cut 2 |
| `234567` | default | 0: 3.5332 hidden cut RSTU\|PQ; 1: 3.8165 QRST\|PU; 2: 4.0334 QR\|PSTU; 3: 4.189 RS\|PQTU; 4: 4.2586 ST\|PQRU; 5: 4.296 hidden cut TU\|PQRS; 6: 4.7315 hidden cut STU\|PQR; 7: 4.7492 RST\|PQU; 8: 4.7678 QRS\|PTU; 9: 5.7351 QSTU\|PR; 10: 5.7351 QSTU\|PR; 11: 5.9707 QU\|PRST; 12: 5.9707 QU\|PRST; 13: 5.9926 QRSU\|PT; 14: 5.9926 QRSU\|PT; 15: 6.2652 QS\|PRTU; 16: 6.2652 QS\|PRTU; 17: 6.4474 RT\|PQSU; 18: 6.4474 RT\|PQSU; 19: 6.48 QRTU\|PS; 20: 6.48 QRTU\|PS; 21: 6.5336 SU\|PQRT; 22: 6.5336 SU\|PQRT; 23: 6.704 QTU\|PRS; 24: 6.704 QTU\|PRS | 1081 | 9564 | 462 with 2 lines | yes | yes | yes |  |
| `234567` | g1 | 0: 3.1055 cut RSTU\|PQ; 1: 4.2 cut STU\|PQR; 2: 4.2 cut TU\|PQRS; 3: 4.3507 QSTU\|PR; 4: 4.3777 QR\|PSTU; 5: 4.5528 SU\|PQRT; 6: 4.6863 QRTU\|PS; 7: 4.8084 ST\|PQRU; 8: 4.99 RU\|PQST; 9: 5.2797 QT\|PRSU; 10: 5.3334 RTU\|PQS; 11: 5.3904 RS\|PQTU; 12: 5.447 RSU\|PQT; 13: 5.5401 QRSU\|PT | 472 | 1905 | 100 with 2 lines | yes | yes | yes |  |
| `234567` | g2 | 0: 3.1441 cut RSTU\|PQ; 1: 4.0477 ST\|PQRU; 2: 4.0883 QSTU\|PR; 3: 4.2 cut STU\|PQR; 4: 4.2 cut TU\|PQRS; 5: 4.5582 RS\|PQTU; 6: 4.5647 QR\|PSTU; 7: 4.8654 QRST\|PU; 8: 4.934 RST\|PQU; 9: 5.0379 QU\|PRST; 10: 5.5984 QTU\|PRS; 11: 5.8088 SU\|PQRT; 12: 5.8298 QRS\|PTU; 13: 5.8537 QRTU\|PS | 448 | 1760 | 102 with 2 lines | yes | yes | yes |  |
| `234567` | g3 | 0: 3.1827 cut RSTU\|PQ; 1: 3.8732 QSTU\|PR; 2: 4.2 cut STU\|PQR; 3: 4.2 cut TU\|PQRS; 4: 4.4474 SU\|PQRT; 5: 4.7924 QR\|PSTU; 6: 4.8445 RT\|PQSU; 7: 4.9326 QRTU\|PS; 8: 4.9414 ST\|PQRU; 9: 5.2615 QU\|PRST; 10: 5.3849 RS\|PQTU; 11: 5.399 RTU\|PQS; 12: 5.5454 QS\|PRTU; 13: 5.6904 RST\|PQU; 14: 5.7181 QTU\|PRS; 15: 5.7772 QSU\|PRT; 16: 5.9833 QT\|PRSU | 323 | 1615 | 162 with 2 lines | yes | yes | yes |  |
| `237` *loose* | default | 0: 0.984 not simple | 146 | 381 | 1 with 2 lines | yes | yes | yes |  |
| `o33` | default | 0: 2 waist; 1: 2.0567 through handle 1; 2: 3.0746 through handle 1; 3: 3.0746 through handle 1; 4: 3.3324 Q\|P; 5: 3.6 hidden cut | 95 | 198 | 3 with 2 lines, 1 with 3 lines, 1 with 4 lines | no | – | – | round the waist of handle 1 |
| `o33` | g1 | 0: 1.7579 waist; 1: 2.5148 through handle 1; 2: 2.9698 through handle 1; 3: 3.336 through handle 1 | 55 | 82 | 2 with 2 lines, 1 with 3 lines | no | – | – | round the waist of handle 1 |
| `o33` | g2 | 0: 1.7797 waist; 1: 2.4927 through handle 1; 2: 2.8549 through handle 1; 3: 2.8732 Q\|P | 53 | 76 | 2 with 2 lines, 1 with 3 lines | no | – | – | through handle 1 (slide by 2.493) |
| `o33` | g3 | 0: 1.8016 waist; 1: 2.4796 through handle 1; 2: 2.7449 through handle 1 | 42 | 46 | 3 with 2 lines | yes | yes | yes |  |
| `o3` | default | 0: 1.3653 through handle 1; 1: 2 waist; 2: 2.5351 through handle 1; 3: 2.5351 through handle 1 | 72 | 168 | 1 with 2 lines, 2 with 3 lines | no | – | – | round the waist of handle 1; through handle 1 (slide by 1.365) |
| `o3` | g1 | 0: 1.6275 through handle 1; 1: 1.7579 waist; 2: 2.1693 through handle 1; 3: 2.8127 through handle 1 | 90 | 168 | 1 with 2 lines, 2 with 3 lines | no | – | – | round the waist of handle 1; through handle 1 (slide by 1.627) |
| `o3` | g2 | 0: 1.6476 through handle 1; 1: 1.7797 waist; 2: 2.0794 through handle 1; 3: 2.9267 through handle 1 | 84 | 168 | 1 with 2 lines, 2 with 3 lines | no | – | – | round the waist of handle 1; through handle 1 (slide by 1.648) |
| `o3` | g3 | 0: 1.6774 through handle 1; 1: 1.8016 waist; 2: 1.9936 through handle 1; 3: 3.0419 through handle 1 | 78 | 168 | 1 with 2 lines, 2 with 3 lines | no | – | – | round the waist of handle 1; through handle 1 (slide by 1.677) |
| `oo` | default | 0: 2 waist; 1: 2 waist; 2: 2.0567 through handle 1; 3: 2.0567 through handle 2; 4: 3.0746 through handle 2; 5: 3.0746 through handle 1; 6: 3.0746 through handle 2; 7: 3.0746 through handle 1; 8: 3.6 hidden cut | 104 | 161 | 2 with 2 lines, 4 with 3 lines | no | – | – | round the waist of handle 1; round the waist of handle 2; through handle 1 (slide by 2.057); through handle 2 (slide by 2.057) |
| `oo` | g1 | 0: 1.7579 waist; 1: 1.9498 through handle 2; 2: 2.2708 waist; 3: 2.3664 through handle 1; 4: 2.5407 through handle 2; 5: 2.8306 through handle 1 | 43 | 51 | 6 with 2 lines | yes | yes | yes |  |
| `oo` | g2 | 0: 1.7797 waist; 1: 1.9025 through handle 2; 2: 2.222 waist; 3: 2.4367 through handle 1; 4: 2.8018 through handle 1; 5: 3.1305 through handle 2; 6: 3.1438 through handle 2 | 62 | 85 | 4 with 2 lines, 2 with 3 lines | no | – | – | round the waist of handle 2; through handle 2 (slide by 1.902) |
| `oo` | g3 | 0: 1.8016 waist; 1: 2.1314 through handle 2; 2: 2.1732 waist; 3: 2.5166 through handle 1; 4: 2.6771 through handle 2; 5: 2.7805 through handle 1 | 45 | 52 | 6 with 2 lines | yes | yes | yes |  |
| `o2222` | default | 0: 1.8411 QR\|PS; 1: 2 waist; 2: 2.0567 through handle 1; 3: 3.0746 through handle 1; 4: 3.0746 through handle 1 | 84 | 100 | 1 with 2 lines, 2 with 3 lines | no | – | – | half turn at Q2; half turn at R2; slide along cut 4; round the waist of handle 1; through handle 1 (slide by 2.057) |
| `o2222` | g1 | 0: 1.7579 waist; 1: 2.5148 through handle 1; 2: 2.7306 QS\|PR; 3: 2.9492 cut RS\|PQ; 4: 2.9698 through handle 1; 5: 3.2489 QR\|PS | 56 | 54 | 6 with 2 lines | yes | yes | yes |  |
| `o2222` | g2 | 0: 1.7797 waist; 1: 2.2023 QR\|PS; 2: 2.4927 through handle 1; 3: 2.8549 through handle 1; 4: 3.372 QS\|PR | 39 | 32 | 4 with 2 lines | yes | no | no | half turn at R2; half turn at S2 |
| `o2222` | g3 | 0: 1.8016 waist; 1: 1.8739 QR\|PS; 2: 2.4796 through handle 1; 3: 2.7449 through handle 1; 4: 3.2681 QR\|PS | 51 | 41 | 3 with 2 lines | yes | no | yes: the checkerboard weave of the classes that cross (1, 4 cross nothing) | half turn at Q2; half turn at P2; half turn at R2; half turn at S2; slide along cut 3 |
| `333*` | default | 0: 2.4 mirror; 1: 2.7925 QR\|P; 2: 3.6 hidden cut R\|PQ | 55 | 33 | 2 with 2 lines | yes | yes | yes |  |
| `333*` | g1 | 0: 2.1095 mirror; 1: 3.0332 cut R\|PQ; 2: 3.441 QR\|P; 3: 3.8141 Q\|PR | 80 | 99 | 6 with 2 lines | yes | yes | yes |  |
| `333*` | g2 | 0: 2.1357 mirror; 1: 2.865 cut R\|PQ; 2: 3.5333 QR\|P; 3: 4.0426 Q\|PR | 83 | 101 | 6 with 2 lines | yes | yes | yes |  |
| `333*` | g3 | 0: 2.1619 mirror; 1: 2.4954 QR\|P; 2: 4.0342 Q\|PR | 52 | 34 | 2 with 2 lines | yes | yes | yes |  |
| `33*` | default | 0: 2.4 mirror; 1: 2.8848 Q\|P | 47 | 54 | 2 with 2 lines | yes | yes | yes |  |
| `33*` | g1 | 0: 2.1095 mirror; 1: 3.2519 Q\|P | 53 | 56 | 2 with 2 lines | yes | yes | yes |  |
| `33*` | g2 | 0: 2.1357 mirror; 1: 3.2159 Q\|P | 53 | 56 | 2 with 2 lines | yes | yes | yes |  |
| `33*` | g3 | 0: 2.1619 mirror; 1: 3.1804 Q\|P | 49 | 56 | 2 with 2 lines | yes | yes | yes |  |
| `23**` | default | 0: 2.4 mirror; 1: 2.4 mirror; 2: 2.5474 glide Q\|P; 3: 3.1216 Q\|P; 4: 3.3806; 5: 3.6 hidden cut; 6: 4.4268 glide Q\|P; 7: 4.4268 glide Q\|P | 97 | 191 | 13 with 2 lines, 1 with 3 lines | no | – | – | half turn at P2; slide along cut 3; slide along mirror 0 |
| `23**` | g1 | 0: 2.0221 mirror; 1: 2.1095 mirror; 2: 2.9178 glide Q\|P; 3: 3.1905 Q\|P; 4: 3.4673 glide Q\|P; 5: 3.7073 Q\|P | 81 | 92 | 7 with 2 lines | yes | no | no | slide along mirror 0; slide along mirror 1 |
| `23**` | g2 | 0: 1.91 mirror; 1: 2.1357 mirror; 2: 2.5776 Q\|P; 3: 2.6651 glide Q\|P | 34 | 8 | 1 with 2 lines | yes | no | no | half turn at P2; slide along cut 3; slide along mirror 1 |
| `23**` | g3 | 0: 2.1619 mirror; 1: 2.7101 glide Q\|P; 2: 2.9978 mirror; 3: 3.2112 glide Q\|P; 4: 3.2945; 5: 3.6064 Q\|P; 6: 3.9118 cut; 7: 4.0469 Q\|P | 120 | 224 | 17 with 2 lines | yes | yes | yes |  |
| `o*` | default | 0: 1.7751 through handle 1; 1: 2 waist; 2: 2.4 mirror; 3: 2.8424 through handle 1; 4: 2.8424 through handle 1 | 70 | 122 | 1 with 2 lines, 2 with 3 lines | no | – | – | round the waist of handle 1; through handle 1 (slide by 1.775) |
| `o*` | g1 | 0: 1.7579 waist; 1: 2.137 through handle 1; 2: 2.6189 through handle 1; 3: 2.7249 mirror; 4: 3.2253 through handle 1 | 76 | 130 | 1 with 2 lines, 2 with 3 lines | no | – | – | round the waist of handle 1; through handle 1 (slide by 2.137) |
| `o*` | g2 | 0: 1.7797 waist; 1: 2.1342 through handle 1; 2: 2.5181 through handle 1; 3: 2.6664 mirror; 4: 3.3181 through handle 1 | 78 | 121 | 1 with 2 lines, 2 with 3 lines | no | – | – | round the waist of handle 1; through handle 1 (slide by 2.134) |
| `o*` | g3 | 0: 1.8016 waist; 1: 2.1406 through handle 1; 2: 2.4218 through handle 1; 3: 2.6079 mirror; 4: 3.4133 through handle 1 | 77 | 124 | 1 with 2 lines, 2 with 3 lines | no | – | – | round the waist of handle 1; through handle 1 (slide by 2.141) |
| `33*23` | default | 0: 2.4 neck; 1: 2.4 arc | 30 | 0 | none | yes | – (no crossing) | – | (no crossing) |
| `33*23` | g1 | 0: 2.1095 neck; 1: 2.4 arc | 27 | 0 | none | yes | – (no crossing) | – | (no crossing) |
| `33*23` | g2 | 0: 2.1357 neck; 1: 2.4 arc | 27 | 0 | none | yes | – (no crossing) | – | (no crossing) |
| `33*23` | g3 | 0: 2.1619 neck; 1: 2.4 arc | 28 | 0 | none | yes | – (no crossing) | – | (no crossing) |
| `22*22` | default | 0: 1.4424 glide Q\|P; 1: 2.3014 glide Q\|P; 2: 2.3014 glide Q\|P; 3: 2.4 neck; 4: 2.4 arc | 72 | 72 | 1 with 2 lines, 1 with 3 lines | no | – | – | half turn at P2; half turn at corner 0; half turn at corner 1; crown line a; slide along the neck |
| `22*22` | g1 | 0: 1.8232 glide Q\|P; 1: 1.9114 glide Q\|P; 2: 2.1095 neck; 3: 2.4 arc; 4: 3.1008 glide Q\|P; 5: 3.2132 glide Q\|P; 6: 3.3122 glide Q\|P; 7: 3.3249 glide Q\|P | 144 | 335 | 5 with 2 lines, 2 with 4 lines | no | – | – | half turn at corner 0; half turn at corner 1; crown line a |
| `22*22` | g2 | 0: 1.7945 glide Q\|P; 1: 1.9032 glide Q\|P; 2: 2.1357 neck; 3: 2.4 arc; 4: 3.0794 glide Q\|P; 5: 3.1929 glide Q\|P; 6: 3.3312 glide Q\|P; 7: 3.3397 glide Q\|P | 145 | 337 | 5 with 2 lines, 2 with 4 lines | no | – | – | half turn at corner 0; half turn at corner 1; crown line a |
| `22*22` | g3 | 0: 1.7028 glide Q\|P; 1: 2.006 glide Q\|P; 2: 2.1619 neck; 3: 2.4 arc; 4: 2.8595 glide Q\|P; 5: 3.0899 glide Q\|P | 98 | 139 | 2 with 2 lines, 1 with 4 lines | no | – | – | half turn at corner 0; half turn at corner 1; crown line a |
| `23i` *loose* | default | 0: 1.9248 not simple; 1: 2.6339 not simple | 156 | 618 | 5 with 2 lines, 1 with 3 lines | no | – | – |  |
| `iiii` | default | 0: 3.5255; 1: 3.5255 hidden cut; 2: 5.2678; 3: 5.2678 | 62 | 145 | 2 with 2 lines, 4 with 3 lines | no | – | – |  |
| `iiii` | g1 | 0: 3.0987 cut; 1: 4.2823; 2: 4.4519 | 38 | 59 | 6 with 2 lines | yes | yes | yes |  |
| `iiii` | g2 | 0: 3.1372 cut; 1: 4.23; 2: 4.4411 | 40 | 59 | 6 with 2 lines | yes | yes | yes |  |
| `iiii` | g3 | 0: 3.1757 cut; 1: 4.049; 2: 4.6402 | 42 | 53 | 6 with 2 lines | yes | yes | yes |  |
| `of` | default | 0: 1.7751 through handle 1; 1: 2 waist; 2: 2.4 funnel cuff; 3: 2.8424 through handle 1; 4: 2.8424 through handle 1 | 49 | 95 | 1 with 2 lines, 2 with 3 lines | no | – | – | round the waist of handle 1; through handle 1 (slide by 1.775) |
| `of` | g1 | 0: 1.7579 waist; 1: 2.137 through handle 1; 2: 2.6189 through handle 1; 3: 2.7249 funnel cuff; 4: 3.2253 through handle 1 | 47 | 82 | 1 with 2 lines, 2 with 3 lines | no | – | – | round the waist of handle 1; through handle 1 (slide by 2.137) |
| `of` | g2 | 0: 1.7797 waist; 1: 2.1342 through handle 1; 2: 2.5181 through handle 1; 3: 2.6664 funnel cuff; 4: 3.3181 through handle 1 | 49 | 79 | 1 with 2 lines, 2 with 3 lines | no | – | – | round the waist of handle 1; through handle 1 (slide by 2.134) |
| `of` | g3 | 0: 1.8016 waist; 1: 2.1406 through handle 1; 2: 2.4218 through handle 1; 3: 2.6079 funnel cuff; 4: 3.4133 through handle 1 | 49 | 82 | 1 with 2 lines, 2 with 3 lines | no | – | – | round the waist of handle 1; through handle 1 (slide by 2.141) |
| `fff` | default | 0: 2.4 funnel cuff; 1: 2.4 funnel cuff; 2: 2.4 funnel cuff | 6 | 0 | none | yes | – (no crossing) | – | (no crossing) |
| `fff` | g1 | 0: 2.0221 funnel cuff; 1: 2.1095 funnel cuff; 2: 2.7249 funnel cuff | 8 | 0 | none | yes | – (no crossing) | – | (no crossing) |
| `fff` | g2 | 0: 1.91 funnel cuff; 1: 2.1357 funnel cuff; 2: 2.6664 funnel cuff | 9 | 0 | none | yes | – (no crossing) | – | (no crossing) |
| `fff` | g3 | 0: 2.1619 funnel cuff; 1: 2.6079 funnel cuff; 2: 2.9978 funnel cuff | 7 | 0 | none | yes | – (no crossing) | – | (no crossing) |

Where the family is not in general position it has no alternating weave; the last column then names the motions with det · κ = −1 (the sign is defined all the same).

## C. Where the lines of the family in sight coincide

One row for each point of the orbifold through which three or more lines pass.

| surface | state | lines through the point | where | classes of those lines |
|---|---|---:|---|---|
| `3333` | default | 3 | the centre of a hidden half turn | 0, 2, 3 |
| `3333` | default | 3 | the centre of a hidden half turn | 0, 2, 3 |
| `3333` | default | 3 | the centre of a hidden half turn | 1, 2, 3 |
| `3333` | default | 3 | the centre of a hidden half turn | 1, 2, 3 |
| `3333` | g3 | 3 | the centre of a hidden half turn | 0, 2, 3 |
| `3333` | g3 | 3 | the centre of a hidden half turn | 1, 2, 3 |
| `3333` | g3 | 3 | the centre of a hidden half turn | 1, 2, 3 |
| `3333` | g3 | 3 | the centre of a hidden half turn | 0, 2, 3 |
| `2233` | default | 4 | the centre of a hidden half turn | 0, 1, 2, 3 |
| `2233` | default | 3 | the centre of a hidden half turn | 1, 2, 3 |
| `2233` | g1 | 3 | the centre of a hidden half turn | 0, 1, 2 |
| `2233` | g2 | 3 | the centre of a hidden half turn | 0, 1, 2 |
| `2233` | g3 | 3 | the centre of a hidden half turn | 0, 1, 2 |
| `2223` | default | 3 | cone point R2 | 0, 2, 3 |
| `2223` | default | 3 | cone point P2 | 1, 2, 3 |
| `2223` | g3 | 3 | cone point Q2 | 0, 2, 3 |
| `2223` | g3 | 3 | cone point R2 | 1, 2, 3 |
| `22222` | default | 6 | cone point S2 | 0, 3, 9, 10, 11, 12 |
| `22222` | default | 6 | cone point T2 | 0, 4, 5, 6, 13, 14 |
| `22222` | default | 6 | cone point Q2 | 1, 2, 11, 12, 13, 14 |
| `22222` | default | 6 | cone point P2 | 1, 4, 7, 8, 9, 10 |
| `22222` | default | 6 | cone point R2 | 2, 3, 5, 6, 7, 8 |
| `22222` | g1 | 4 | cone point P2 | 0, 3, 7, 9 |
| `22222` | g1 | 4 | cone point T2 | 1, 4, 5, 9 |
| `22222` | g1 | 4 | cone point R2 | 1, 2, 6, 7 |
| `22222` | g1 | 5 | cone point Q2 | 0, 5, 6, 8, 10 |
| `22222` | g1 | 5 | cone point S2 | 2, 3, 4, 8, 10 |
| `22222` | g2 | 4 | cone point P2 | 1, 4, 5, 7 |
| `22222` | g2 | 5 | cone point T2 | 2, 3, 4, 8, 9 |
| `22222` | g2 | 5 | cone point R2 | 0, 5, 6, 8, 9 |
| `22222` | g2 | 4 | cone point Q2 | 1, 2, 6, 10 |
| `22222` | g2 | 4 | cone point S2 | 0, 3, 7, 10 |
| `22222` | g3 | 5 | cone point P2 | 0, 5, 6, 9, 10 |
| `22222` | g3 | 4 | cone point S2 | 2, 3, 5, 7 |
| `22222` | g3 | 4 | cone point Q2 | 0, 4, 7, 8 |
| `22222` | g3 | 4 | cone point R2 | 1, 3, 6, 8 |
| `22222` | g3 | 5 | cone point T2 | 1, 2, 4, 9, 10 |
| `o33` | default | 4 | the centre of a hidden half turn | 1, 2, 3, 4 |
| `o33` | default | 3 | the centre of a hidden half turn | 0, 2, 3 |
| `o33` | g1 | 3 | the centre of a hidden half turn | 0, 2, 3 |
| `o33` | g2 | 3 | the centre of a hidden half turn | 1, 2, 3 |
| `o3` | default | 3 | the centre of a hidden half turn | 1, 2, 3 |
| `o3` | default | 3 | the centre of a hidden half turn | 0, 2, 3 |
| `o3` | g1 | 3 | the centre of a hidden half turn | 0, 2, 3 |
| `o3` | g1 | 3 | the centre of a hidden half turn | 1, 2, 3 |
| `o3` | g2 | 3 | the centre of a hidden half turn | 0, 2, 3 |
| `o3` | g2 | 3 | the centre of a hidden half turn | 1, 2, 3 |
| `o3` | g3 | 3 | the centre of a hidden half turn | 0, 2, 3 |
| `o3` | g3 | 3 | the centre of a hidden half turn | 1, 2, 3 |
| `oo` | default | 3 | the centre of a hidden half turn | 0, 5, 7 |
| `oo` | default | 3 | the centre of a hidden half turn | 1, 4, 6 |
| `oo` | default | 3 | the centre of a hidden half turn | 3, 4, 6 |
| `oo` | default | 3 | the centre of a hidden half turn | 2, 5, 7 |
| `oo` | g2 | 3 | the centre of a hidden half turn | 1, 5, 6 |
| `oo` | g2 | 3 | the centre of a hidden half turn | 2, 5, 6 |
| `o2222` | default | 3 | the centre of a half turn that keeps the lines near it and is not a symmetry of the surface | 2, 3, 4 |
| `o2222` | default | 3 | the centre of a half turn that keeps the lines near it and is not a symmetry of the surface | 1, 3, 4 |
| `23**` | default | 3 | cone point P2 | 2, 6, 7 |
| `o*` | default | 3 | the centre of a hidden half turn | 1, 3, 4 |
| `o*` | default | 3 | the centre of a hidden half turn | 0, 3, 4 |
| `o*` | g1 | 3 | the centre of a hidden half turn | 0, 2, 4 |
| `o*` | g1 | 3 | the centre of a hidden half turn | 1, 2, 4 |
| `o*` | g2 | 3 | the centre of a hidden half turn | 0, 2, 4 |
| `o*` | g2 | 3 | the centre of a hidden half turn | 1, 2, 4 |
| `o*` | g3 | 3 | the centre of a hidden half turn | 0, 2, 4 |
| `o*` | g3 | 3 | the centre of a hidden half turn | 1, 2, 4 |
| `22*22` | default | 3 | cone point P2 | 1, 2, 3 |
| `22*22` | g1 | 4 | cone point P2 | 1, 2, 4, 5 |
| `22*22` | g1 | 4 | cone point Q2 | 0, 2, 6, 7 |
| `22*22` | g2 | 4 | cone point Q2 | 1, 2, 4, 5 |
| `22*22` | g2 | 4 | cone point P2 | 0, 2, 6, 7 |
| `22*22` | g3 | 4 | cone point Q2 | 1, 2, 4, 5 |
| `23i` | default | 3 | cone point Q3 | 1, 1, 1 |
| `iiii` | default | 3 | the centre of a hidden half turn | 0, 2, 3 |
| `iiii` | default | 3 | the centre of a hidden half turn | 0, 2, 3 |
| `iiii` | default | 3 | the centre of a hidden half turn | 1, 2, 3 |
| `iiii` | default | 3 | the centre of a hidden half turn | 1, 2, 3 |
| `of` | default | 3 | the centre of a hidden half turn | 1, 3, 4 |
| `of` | default | 3 | the centre of a hidden half turn | 0, 3, 4 |
| `of` | g1 | 3 | the centre of a hidden half turn | 0, 2, 4 |
| `of` | g1 | 3 | the centre of a hidden half turn | 1, 2, 4 |
| `of` | g2 | 3 | the centre of a hidden half turn | 0, 2, 4 |
| `of` | g2 | 3 | the centre of a hidden half turn | 1, 2, 4 |
| `of` | g3 | 3 | the centre of a hidden half turn | 0, 2, 4 |
| `of` | g3 | 3 | the centre of a hidden half turn | 1, 2, 4 |

85 such points in all: 51 at the centre of a hidden half turn of the surface; 31 at a cone point of order 2; 2 at the centre of a half turn that is not a symmetry of the surface; 1 at a cone point of order 3.

## D. The two shortest classes that cross

| surface | state | the two classes | crossings on the orbifold | general position | descends | an alternating weave on the orbifold | turned over by |
|---|---|---|---:|---|---|---|---|
| `3333` | default | 0: 2.6339 QR\|PS; 1: 2.6339 hidden cut RS\|PQ | 2 | yes | yes | yes |  |
| `3333` | g1 | 0: 2.3151 cut RS\|PQ; 1: 3.184 QR\|PS | 2 | yes | yes | yes |  |
| `3333` | g2 | 0: 2.3438 cut RS\|PQ; 1: 3.1447 QS\|PR | 2 | yes | yes | yes |  |
| `3333` | g3 | 0: 2.3726 cut RS\|PQ; 1: 3.0182 QS\|PR | 2 | yes | yes | yes |  |
| `2233` | default | 0: 1.734 hidden cut RS\|PQ; 1: 1.9248 QR\|PS | 1 | yes | no | no | half turn at P2; half turn at Q2 |
| `2233` | g1 | 0: 1.5241 cut RS\|PQ; 1: 2.272 QR\|PS | 1 | yes | no | no | half turn at P2; half turn at Q2 |
| `2233` | g2 | 0: 1.5431 cut RS\|PQ; 1: 2.2479 QS\|PR | 1 | yes | no | no | half turn at P2; half turn at Q2 |
| `2233` | g3 | 0: 1.562 cut RS\|PQ; 1: 2.1635 QS\|PR | 1 | yes | no | no | half turn at P2; half turn at Q2 |
| `2223` | default | 0: 1.317 QR\|PS; 1: 1.317 hidden cut RS\|PQ | 1 | yes | no | no | half turn at R2; half turn at P2; slide along cut 1 |
| `2223` | g1 | 0: 1.1575 cut RS\|PQ; 1: 1.592 QR\|PS | 1 | yes | no | no | half turn at R2; half turn at P2; slide along cut 1 |
| `2223` | g2 | 0: 1.1719 cut RS\|PQ; 1: 1.5723 QS\|PR | 1 | yes | no | no | half turn at R2; half turn at Q2; slide along cut 1 |
| `2223` | g3 | 0: 1.1863 cut RS\|PQ; 1: 1.5091 QS\|PR | 1 | yes | no | no | half turn at R2; half turn at Q2; slide along cut 1 |
| `2345` | default | 0: 2.5357 hidden cut RS\|PQ; 1: 2.6233 QR\|PS | 2 | yes | yes | yes |  |
| `2345` | g1 | 0: 2.2288 cut RS\|PQ; 1: 3.147 QR\|PS | 2 | yes | yes | yes |  |
| `2345` | g2 | 0: 2.2564 cut RS\|PQ; 1: 3.0933 QS\|PR | 2 | yes | yes | yes |  |
| `2345` | g3 | 0: 2.2841 cut RS\|PQ; 1: 2.9696 QS\|PR | 2 | yes | yes | yes |  |
| `22222` | default | 1: 2.1226 hidden cut RST\|PQ; 2: 2.1226 QR\|PST | 1 | yes | no | no | half turn at R2; half turn at P2; slide along cut 1 |
| `22222` | g1 | 1: 2.0409 RT\|PQS; 2: 2.3203 RS\|PQT | 1 | yes | no | no | half turn at S2; half turn at T2 |
| `22222` | g2 | 1: 1.8888 cut RST\|PQ; 2: 2.3487 QT\|PRS | 1 | yes | no | no | half turn at P2; half turn at T2; slide along cut 1; slide along cut 2 |
| `22222` | g3 | 1: 2.137 RT\|PQS; 2: 2.3064 cut ST\|PQR | 1 | yes | no | no | half turn at R2; half turn at S2; slide along cut 2 |
| `234567` | default | 0: 3.5332 hidden cut RSTU\|PQ; 1: 3.8165 QRST\|PU | 2 | yes | yes | yes |  |
| `234567` | g1 | 0: 3.1055 cut RSTU\|PQ; 3: 4.3507 QSTU\|PR | 2 | yes | yes | yes |  |
| `234567` | g2 | 0: 3.1441 cut RSTU\|PQ; 2: 4.0883 QSTU\|PR | 2 | yes | yes | yes |  |
| `234567` | g3 | 0: 3.1827 cut RSTU\|PQ; 1: 3.8732 QSTU\|PR | 2 | yes | yes | yes |  |
| `237` | default | none: no two classes in sight cross | | | – | – | |
| `o33` | default | 0: 2 waist; 1: 2.0567 through handle 1 | 1 | yes | no | no | round the waist of handle 1; through handle 1 (slide by 2.057) |
| `o33` | g1 | 0: 1.7579 waist; 1: 2.5148 through handle 1 | 1 | yes | no | no | round the waist of handle 1; through handle 1 (slide by 2.515) |
| `o33` | g2 | 0: 1.7797 waist; 1: 2.4927 through handle 1 | 1 | yes | no | no | round the waist of handle 1; through handle 1 (slide by 2.493) |
| `o33` | g3 | 0: 1.8016 waist; 1: 2.4796 through handle 1 | 1 | yes | no | no | round the waist of handle 1; through handle 1 (slide by 2.480) |
| `o3` | default | 0: 1.3653 through handle 1; 1: 2 waist | 1 | yes | no | no | round the waist of handle 1; through handle 1 (slide by 1.365) |
| `o3` | g1 | 0: 1.6275 through handle 1; 1: 1.7579 waist | 1 | yes | no | no | round the waist of handle 1; through handle 1 (slide by 1.627) |
| `o3` | g2 | 0: 1.6476 through handle 1; 1: 1.7797 waist | 1 | yes | no | no | round the waist of handle 1; through handle 1 (slide by 1.648) |
| `o3` | g3 | 0: 1.6774 through handle 1; 1: 1.8016 waist | 1 | yes | no | no | round the waist of handle 1; through handle 1 (slide by 1.677) |
| `oo` | default | 0: 2 waist; 2: 2.0567 through handle 1 | 1 | yes | no | no | round the waist of handle 1; through handle 1 (slide by 2.057) |
| `oo` | g1 | 1: 1.9498 through handle 2; 2: 2.2708 waist | 1 | yes | no | no | round the waist of handle 2; through handle 2 (slide by 1.950) |
| `oo` | g2 | 1: 1.9025 through handle 2; 2: 2.222 waist | 1 | yes | no | no | round the waist of handle 2; through handle 2 (slide by 1.902) |
| `oo` | g3 | 1: 2.1314 through handle 2; 2: 2.1732 waist | 1 | yes | no | no | round the waist of handle 2; through handle 2 (slide by 2.131) |
| `o2222` | default | 1: 2 waist; 2: 2.0567 through handle 1 | 1 | yes | no | no | round the waist of handle 1; through handle 1 (slide by 2.057) |
| `o2222` | g1 | 0: 1.7579 waist; 1: 2.5148 through handle 1 | 1 | yes | no | no | round the waist of handle 1; through handle 1 (slide by 2.515) |
| `o2222` | g2 | 0: 1.7797 waist; 2: 2.4927 through handle 1 | 1 | yes | no | no | round the waist of handle 1; through handle 1 (slide by 2.493) |
| `o2222` | g3 | 0: 1.8016 waist; 2: 2.4796 through handle 1 | 1 | yes | no | no | round the waist of handle 1; through handle 1 (slide by 2.480) |
| `333*` | default | 1: 2.7925 QR\|P; 2: 3.6 hidden cut R\|PQ | 2 | yes | no | yes: not the plane's checkerboard weave | mirror 0 |
| `333*` | g1 | 1: 3.0332 cut R\|PQ; 2: 3.441 QR\|P | 2 | yes | no | yes: not the plane's checkerboard weave | mirror 0 |
| `333*` | g2 | 1: 2.865 cut R\|PQ; 2: 3.5333 QR\|P | 2 | yes | no | yes: not the plane's checkerboard weave | mirror 0 |
| `333*` | g3 | 1: 2.4954 QR\|P; 2: 4.0342 Q\|PR | 2 | yes | no | yes: not the plane's checkerboard weave | mirror 0 |
| `33*` | default | 0: 2.4 mirror; 1: 2.8848 Q\|P | 2 | yes | yes | yes |  |
| `33*` | g1 | 0: 2.1095 mirror; 1: 3.2519 Q\|P | 2 | yes | yes | yes |  |
| `33*` | g2 | 0: 2.1357 mirror; 1: 3.2159 Q\|P | 2 | yes | yes | yes |  |
| `33*` | g3 | 0: 2.1619 mirror; 1: 3.1804 Q\|P | 2 | yes | yes | yes |  |
| `23**` | default | 0: 2.4 mirror; 2: 2.5474 glide Q\|P | 1 | yes | no | no | half turn at P2; mirror 0; slide along cut 3; slide along mirror 1 |
| `23**` | g1 | 1: 2.1095 mirror; 2: 2.9178 glide Q\|P | 1 | yes | no | no | half turn at P2; mirror 1; slide along cut 3; slide along mirror 0 |
| `23**` | g2 | 0: 1.91 mirror; 3: 2.6651 glide Q\|P | 1 | yes | no | no | half turn at P2; mirror 0; slide along cut 3; slide along mirror 1 |
| `23**` | g3 | 1: 2.7101 glide Q\|P; 2: 2.9978 mirror | 1 | yes | no | no | half turn at P2; mirror 0; slide along cut 3; slide along mirror 1 |
| `o*` | default | 0: 1.7751 through handle 1; 1: 2 waist | 1 | yes | no | no | mirror 0; round the waist of handle 1; through handle 1 (slide by 1.775) |
| `o*` | g1 | 0: 1.7579 waist; 1: 2.137 through handle 1 | 1 | yes | no | no | mirror 0; round the waist of handle 1; through handle 1 (slide by 2.137) |
| `o*` | g2 | 0: 1.7797 waist; 1: 2.1342 through handle 1 | 1 | yes | no | no | mirror 0; round the waist of handle 1; through handle 1 (slide by 2.134) |
| `o*` | g3 | 0: 1.8016 waist; 1: 2.1406 through handle 1 | 1 | yes | no | no | mirror 0; round the waist of handle 1; through handle 1 (slide by 2.141) |
| `33*23` | default | none: no two classes in sight cross | | | – | – | |
| `33*23` | g1 | none: no two classes in sight cross | | | – | – | |
| `33*23` | g2 | none: no two classes in sight cross | | | – | – | |
| `33*23` | g3 | none: no two classes in sight cross | | | – | – | |
| `22*22` | default | 1: 2.3014 glide Q\|P; 2: 2.3014 glide Q\|P | 1 | yes | no | no | crown line a; crown line b |
| `22*22` | g1 | 0: 1.8232 glide Q\|P; 2: 2.1095 neck | 1 | yes | no | no | half turn at P2; crown line a; crown line b; slide along the neck |
| `22*22` | g2 | 0: 1.7945 glide Q\|P; 2: 2.1357 neck | 1 | yes | no | no | half turn at Q2; crown line a; crown line b; slide along the neck |
| `22*22` | g3 | 0: 1.7028 glide Q\|P; 2: 2.1619 neck | 1 | yes | no | no | half turn at Q2; crown line a; crown line b; slide along the neck |
| `23i` | default | 0: 1.9248 not simple; 1: 2.6339 not simple | 6 | no | – | – |  |
| `iiii` | default | 0: 3.5255; 1: 3.5255 hidden cut | 2 | yes | yes | yes |  |
| `iiii` | g1 | 0: 3.0987 cut; 1: 4.2823 | 2 | yes | yes | yes |  |
| `iiii` | g2 | 0: 3.1372 cut; 1: 4.23 | 2 | yes | yes | yes |  |
| `iiii` | g3 | 0: 3.1757 cut; 1: 4.049 | 2 | yes | yes | yes |  |
| `of` | default | 0: 1.7751 through handle 1; 1: 2 waist | 1 | yes | no | no | round the waist of handle 1; through handle 1 (slide by 1.775) |
| `of` | g1 | 0: 1.7579 waist; 1: 2.137 through handle 1 | 1 | yes | no | no | round the waist of handle 1; through handle 1 (slide by 2.137) |
| `of` | g2 | 0: 1.7797 waist; 1: 2.1342 through handle 1 | 1 | yes | no | no | round the waist of handle 1; through handle 1 (slide by 2.134) |
| `of` | g3 | 0: 1.8016 waist; 1: 2.1406 through handle 1 | 1 | yes | no | no | round the waist of handle 1; through handle 1 (slide by 2.141) |
| `fff` | default | none: no two classes in sight cross | | | – | – | |
| `fff` | g1 | none: no two classes in sight cross | | | – | – | |
| `fff` | g2 | none: no two classes in sight cross | | | – | – | |
| `fff` | g3 | none: no two classes in sight cross | | | – | – | |

## E. Where the family in sight is not in general position: the largest sub-family that is

| surface | state | kept | dropped, and why | sets as large | descends | an alternating weave on the orbifold | turned over by | largest set whose weave descends |
|---|---|---|---|---:|---|---|---|---|
| `3333` | default | {0,1,2} | 3: meets 0 and 2 at a point that is no feature, and meets 1 and 2 at a point that is no feature | 2 (2 of 2 have det · κ = +1 on every generator) | yes | yes |  | {0,1,2} (one of 2) |
| `3333` | g3 | {0,1,2} | 3: meets 0 and 2 at a point that is no feature, and meets 1 and 2 at a point that is no feature | 2 (2 of 2 have det · κ = +1 on every generator) | yes | yes |  | {0,1,2} (one of 2) |
| `2233` | default | {0,1} | 2: meets 0 and 1 at a point that is no feature; 3: meets 0 and 1 at a point that is no feature | 6 (3 of 6 have det · κ = +1 on every generator) | no | no | half turn at P2; half turn at Q2 | {1,2} (one of 3) |
| `2233` | g1 | {0,1} | 2: meets 0 and 1 at a point that is no feature | 3 (1 of 3 have det · κ = +1 on every generator) | no | no | half turn at P2; half turn at Q2 | {1,2} |
| `2233` | g2 | {0,1} | 2: meets 0 and 1 at a point that is no feature | 3 (1 of 3 have det · κ = +1 on every generator) | no | no | half turn at P2; half turn at Q2 | {1,2} |
| `2233` | g3 | {0,1} | 2: meets 0 and 1 at a point that is no feature | 3 (1 of 3 have det · κ = +1 on every generator) | no | no | half turn at P2; half turn at Q2 | {1,2} |
| `2223` | default | {0,1,2} | 3: meets 0 and 2 at cone point R2, and meets 1 and 2 at cone point P2 | 2 (2 of 2 have det · κ = +1 on every generator) | yes | yes |  | {0,1,2} (one of 2) |
| `2223` | g3 | {0,1,2} | 3: meets 0 and 2 at cone point Q2, and meets 1 and 2 at cone point R2 | 2 (2 of 2 have det · κ = +1 on every generator) | yes | yes |  | {0,1,2} (one of 2) |
| `22222` | default | {0,1,2,3,4} | 5: meets 0 and 4 at cone point T2, and meets 2 and 3 at cone point R2; 6: meets 0 and 4 at cone point T2, and meets 2 and 3 at cone point R2; 7: meets 1 and 4 at cone point P2, and meets 2 and 3 at cone point R2; 8: meets 1 and 4 at cone point P2, and meets 2 and 3 at cone point R2; 9: meets 0 and 3 at cone point S2, and meets 1 and 4 at cone point P2; 10: meets 0 and 3 at cone point S2, and meets 1 and 4 at cone point P2; 11: meets 0 and 3 at cone point S2, and meets 1 and 2 at cone point Q2; 12: meets 0 and 3 at cone point S2, and meets 1 and 2 at cone point Q2; 13: meets 0 and 4 at cone point T2, and meets 1 and 2 at cone point Q2; 14: meets 0 and 4 at cone point T2, and meets 1 and 2 at cone point Q2 | 113 (40 of 40 looked at have det · κ = +1 on every generator) | yes | yes |  | {0,1,2,3,4} (one of 113) |
| `22222` | g1 | {0,1,2,3,5} | 4: meets 1 and 5 at cone point T2, and meets 2 and 3 at cone point S2; 6: meets 0 and 5 at cone point Q2, and meets 1 and 2 at cone point R2; 7: meets 0 and 3 at cone point P2, and meets 1 and 2 at cone point R2; 8: meets 0 and 5 at cone point Q2, and meets 2 and 3 at cone point S2; 9: meets 0 and 3 at cone point P2, and meets 1 and 5 at cone point T2; 10: meets 0 and 5 at cone point Q2, and meets 2 and 3 at cone point S2 | 19 (19 of 19 have det · κ = +1 on every generator) | yes | yes |  | {0,1,2,3,5} (one of 19) |
| `22222` | g2 | {0,1,2,3,5} | 4: meets 1 and 5 at cone point P2, and meets 2 and 3 at cone point T2; 6: meets 1 and 2 at cone point Q2, and meets 0 and 5 at cone point R2; 7: meets 1 and 5 at cone point P2, and meets 0 and 3 at cone point S2; 8: meets 2 and 3 at cone point T2, and meets 0 and 5 at cone point R2; 9: meets 2 and 3 at cone point T2, and meets 0 and 5 at cone point R2; 10: meets 1 and 2 at cone point Q2, and meets 0 and 3 at cone point S2 | 19 (19 of 19 have det · κ = +1 on every generator) | yes | yes |  | {0,1,2,3,5} (one of 19) |
| `22222` | g3 | {0,1,2,5,8} | 3: meets 2 and 5 at cone point S2, and meets 1 and 8 at cone point R2; 4: meets 0 and 8 at cone point Q2, and meets 1 and 2 at cone point T2; 6: meets 0 and 5 at cone point P2, and meets 1 and 8 at cone point R2; 7: meets 0 and 8 at cone point Q2, and meets 2 and 5 at cone point S2; 9: meets 0 and 5 at cone point P2, and meets 1 and 2 at cone point T2; 10: meets 0 and 5 at cone point P2, and meets 1 and 2 at cone point T2 | 19 (19 of 19 have det · κ = +1 on every generator) | yes | yes |  | {0,1,2,5,8} (one of 19) |
| `o33` | default | {0,1,2,5} | 3: meets 1 and 2 at a point that is no feature, and meets 0 and 2 at a point that is no feature; 4: meets 1 and 2 at a point that is no feature | 5 (2 of 5 have det · κ = +1 on every generator) | yes | yes |  | {0,1,2,5} (one of 2) |
| `o33` | g1 | {0,1,2} | 3: meets 0 and 2 at a point that is no feature | 3 (1 of 3 have det · κ = +1 on every generator) | yes | yes |  | {0,1,2} |
| `o33` | g2 | {0,1,2} | 3: meets 1 and 2 at a point that is no feature | 3 (1 of 3 have det · κ = +1 on every generator) | yes | yes |  | {0,1,2} |
| `o3` | default | {0,1,2} | 3: meets 0 and 2 at a point that is no feature, and meets 1 and 2 at a point that is no feature | 2 (2 of 2 have det · κ = +1 on every generator) | yes | yes |  | {0,1,2} (one of 2) |
| `o3` | g1 | {0,1,2} | 3: meets 0 and 2 at a point that is no feature, and meets 1 and 2 at a point that is no feature | 2 (2 of 2 have det · κ = +1 on every generator) | yes | yes |  | {0,1,2} (one of 2) |
| `o3` | g2 | {0,1,2} | 3: meets 0 and 2 at a point that is no feature, and meets 1 and 2 at a point that is no feature | 2 (2 of 2 have det · κ = +1 on every generator) | yes | yes |  | {0,1,2} (one of 2) |
| `o3` | g3 | {0,1,2} | 3: meets 0 and 2 at a point that is no feature, and meets 1 and 2 at a point that is no feature | 2 (2 of 2 have det · κ = +1 on every generator) | yes | yes |  | {0,1,2} (one of 2) |
| `oo` | default | {0,1,2,3,4,5,8} | 6: meets 1 and 4 at a point that is no feature, and meets 3 and 4 at a point that is no feature; 7: meets 0 and 5 at a point that is no feature, and meets 2 and 5 at a point that is no feature | 4 (4 of 4 have det · κ = +1 on every generator) | yes | yes |  | {0,1,2,3,4,5,8} (one of 4) |
| `oo` | g2 | {0,1,2,3,4,5} | 6: meets 2 and 5 at a point that is no feature, and meets 1 and 5 at a point that is no feature | 2 (2 of 2 have det · κ = +1 on every generator) | yes | yes |  | {0,1,2,3,4,5} (one of 2) |
| `o2222` | default | {0,1,2,3} | 4: meets 1 and 3 at a point that is no feature, and meets 2 and 3 at a point that is no feature | 2 (0 of 2 have det · κ = +1 on every generator) | no | yes: the checkerboard weave of the classes that cross (0 crosses nothing) | half turn at Q2; half turn at R2; slide along cut 4 | {1,2,3} (one of 2) |
| `23**` | default | {0,1,2,3,4,5,6} | 7: meets 2 and 6 at cone point P2 | 3 (2 of 3 have det · κ = +1 on every generator) | yes | yes |  | {0,1,2,3,4,5,6} (one of 2) |
| `o*` | default | {0,1,2,3} | 4: meets 0 and 3 at a point that is no feature, and meets 1 and 3 at a point that is no feature | 2 (2 of 2 have det · κ = +1 on every generator) | yes | yes |  | {0,1,2,3} (one of 2) |
| `o*` | g1 | {0,1,2,3} | 4: meets 0 and 2 at a point that is no feature, and meets 1 and 2 at a point that is no feature | 2 (2 of 2 have det · κ = +1 on every generator) | yes | yes |  | {0,1,2,3} (one of 2) |
| `o*` | g2 | {0,1,2,3} | 4: meets 0 and 2 at a point that is no feature, and meets 1 and 2 at a point that is no feature | 2 (2 of 2 have det · κ = +1 on every generator) | yes | yes |  | {0,1,2,3} (one of 2) |
| `o*` | g3 | {0,1,2,3} | 4: meets 0 and 2 at a point that is no feature, and meets 1 and 2 at a point that is no feature | 2 (2 of 2 have det · κ = +1 on every generator) | yes | yes |  | {0,1,2,3} (one of 2) |
| `22*22` | default | {0,1,2,4} | 3: meets 1 and 2 at cone point P2 | 3 (0 of 3 have det · κ = +1 on every generator) | no | no | half turn at Q2; half turn at corner 0; half turn at corner 1; crown line a; slide along the neck | none |
| `22*22` | g1 | {0,1,3,4,6} | 2: meets 1 and 4 at cone point P2, and meets 0 and 6 at cone point Q2; 5: meets 1 and 4 at cone point P2; 7: meets 0 and 6 at cone point Q2 | 9 (0 of 9 have det · κ = +1 on every generator) | no | no | half turn at corner 0; half turn at corner 1; crown line a | none |
| `22*22` | g2 | {0,1,3,4,6} | 2: meets 1 and 4 at cone point Q2, and meets 0 and 6 at cone point P2; 5: meets 1 and 4 at cone point Q2; 7: meets 0 and 6 at cone point P2 | 9 (0 of 9 have det · κ = +1 on every generator) | no | no | half turn at corner 0; half turn at corner 1; crown line a | none |
| `22*22` | g3 | {0,1,2,3} | 4: meets 1 and 2 at cone point Q2; 5: meets 1 and 2 at cone point Q2 | 6 (0 of 6 have det · κ = +1 on every generator) | no | no | half turn at corner 0; half turn at corner 1; crown line a | none |
| `23i` | default | {0} | 1: 3 of its lines meet one another at cone point Q3 | 1 | yes | yes |  | {0} |
| `iiii` | default | {0,1,2} | 3: meets 0 and 2 at a point that is no feature, and meets 1 and 2 at a point that is no feature | 2 (2 of 2 have det · κ = +1 on every generator) | yes | yes |  | {0,1,2} (one of 2) |
| `of` | default | {0,1,2,3} | 4: meets 0 and 3 at a point that is no feature, and meets 1 and 3 at a point that is no feature | 2 (2 of 2 have det · κ = +1 on every generator) | yes | yes |  | {0,1,2,3} (one of 2) |
| `of` | g1 | {0,1,2,3} | 4: meets 0 and 2 at a point that is no feature, and meets 1 and 2 at a point that is no feature | 2 (2 of 2 have det · κ = +1 on every generator) | yes | yes |  | {0,1,2,3} (one of 2) |
| `of` | g2 | {0,1,2,3} | 4: meets 0 and 2 at a point that is no feature, and meets 1 and 2 at a point that is no feature | 2 (2 of 2 have det · κ = +1 on every generator) | yes | yes |  | {0,1,2,3} (one of 2) |
| `of` | g3 | {0,1,2,3} | 4: meets 0 and 2 at a point that is no feature, and meets 1 and 2 at a point that is no feature | 2 (2 of 2 have det · κ = +1 on every generator) | yes | yes |  | {0,1,2,3} (one of 2) |

States whose family in sight is in general position are not in this table; for them the largest set whose weave descends is:

| surface | state | sight descends | an alternating weave on the orbifold | largest set whose weave descends |
|---|---|---|---|---|
| `3333` | g1 | yes | yes | the family sight: {0,1,2} |
| `3333` | g2 | yes | yes | the family sight: {0,1,2} |
| `2223` | g1 | yes | yes | the family sight: {0,1,2} |
| `2223` | g2 | yes | yes | the family sight: {0,1,2} |
| `2345` | default | yes | yes | the family sight: {0,1,2,3} |
| `2345` | g1 | yes | yes | the family sight: {0,1,2} |
| `2345` | g2 | yes | yes | the family sight: {0,1,2} |
| `2345` | g3 | yes | yes | the family sight: {0,1,2} |
| `234567` | default | yes | yes | the family sight: {0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24} |
| `234567` | g1 | yes | yes | the family sight: {0,1,2,3,4,5,6,7,8,9,10,11,12,13} |
| `234567` | g2 | yes | yes | the family sight: {0,1,2,3,4,5,6,7,8,9,10,11,12,13} |
| `234567` | g3 | yes | yes | the family sight: {0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16} |
| `237` | default | yes | yes | the family sight: {0} |
| `o33` | g3 | yes | yes | the family sight: {0,1,2} |
| `oo` | g1 | yes | yes | the family sight: {0,1,2,3,4,5} |
| `oo` | g3 | yes | yes | the family sight: {0,1,2,3,4,5} |
| `o2222` | g1 | yes | yes | the family sight: {0,1,2,3,4,5} |
| `o2222` | g2 | no | no | {0,2,3} |
| `o2222` | g3 | no | yes: the checkerboard weave of the classes that cross (1, 4 cross nothing) | {0,2,3} |
| `333*` | default | yes | yes | the family sight: {0,1,2} |
| `333*` | g1 | yes | yes | the family sight: {0,1,2,3} |
| `333*` | g2 | yes | yes | the family sight: {0,1,2,3} |
| `333*` | g3 | yes | yes | the family sight: {0,1,2} |
| `33*` | default | yes | yes | the family sight: {0,1} |
| `33*` | g1 | yes | yes | the family sight: {0,1} |
| `33*` | g2 | yes | yes | the family sight: {0,1} |
| `33*` | g3 | yes | yes | the family sight: {0,1} |
| `23**` | g1 | no | no | {0,1,3,5} |
| `23**` | g2 | no | no | {0,1,2} (no crossing) |
| `23**` | g3 | yes | yes | the family sight: {0,1,2,3,4,5,6,7} |
| `33*23` | default | – (no crossing) | – | – (no two classes in sight cross) |
| `33*23` | g1 | – (no crossing) | – | – (no two classes in sight cross) |
| `33*23` | g2 | – (no crossing) | – | – (no two classes in sight cross) |
| `33*23` | g3 | – (no crossing) | – | – (no two classes in sight cross) |
| `iiii` | g1 | yes | yes | the family sight: {0,1,2} |
| `iiii` | g2 | yes | yes | the family sight: {0,1,2} |
| `iiii` | g3 | yes | yes | the family sight: {0,1,2} |
| `fff` | default | – (no crossing) | – | – (no two classes in sight cross) |
| `fff` | g1 | – (no crossing) | – | – (no two classes in sight cross) |
| `fff` | g2 | – (no crossing) | – | – (no two classes in sight cross) |
| `fff` | g3 | – (no crossing) | – | – (no two classes in sight cross) |

## F. One row a surface

For each state in turn (default · g1 · g2 · g3; a surface with one state has one entry). `yes` / `no`: the alternating weave descends or not (ε = +1 on every generator, or not); `no†`: it does not, and yet an alternating weave lies on the orbifold (section L); `–`: no verdict (not in general position, or no crossing).

| surface | classes in sight | general position | all in sight: descends | the two shortest that cross: descends | largest sub-family in general position: descends | hidden symmetries found (cosets + 1) |
|---|---|---|---|---|---|---|
| `2222` | flat: not in this census | | | | | |
| `3333` | 4 · 3 · 3 · 4 | no · yes · yes · no | – · yes · yes · – | yes · yes · yes · yes | yes · = · = · yes | 16 · 4 · 4 · 4 |
| `2233` | 4 · 3 · 3 · 3 | no · no · no · no | – · – · – · – | no · no · no · no | no · no · no · no | 4 · 2 · 2 · 2 |
| `2223` | 4 · 3 · 3 · 4 | no · yes · yes · no | – · yes · yes · – | no · no · no · no | yes · = · = · yes | 4 · 1 · 1 · 1 |
| `2345` | 4 · 3 · 3 · 3 | yes · yes · yes · yes | yes · yes · yes · yes | yes · yes · yes · yes | = · = · = · = | 2 · 1 · 1 · 1 |
| `22222` | 15 · 11 · 11 · 11 | no · no · no · no | – · – · – · – | no · no · no · no | yes · yes · yes · yes | 20 · 1 · 1 · 1 |
| `234567` | 25 · 14 · 14 · 17 | yes · yes · yes · yes | yes · yes · yes · yes | yes · yes · yes · yes | = · = · = · = | 2 · 1 · 1 · 1 |
| `237` *loose* (one state) | 1 | yes | yes | – | = | 2 |
| `o33` | 6 · 4 · 4 · 3 | no · no · no · yes | – · – · – · yes | no · no · no · no | yes · yes · yes · = | 4 · 2 · 2 · 2 |
| `o3` | 4 · 4 · 4 · 4 | no · no · no · no | – · – · – · – | no · no · no · no | yes · yes · yes · yes | 4 · 2 · 2 · 2 |
| `oo` | 9 · 6 · 7 · 6 | no · yes · no · yes | – · yes · – · yes | no · no · no · no | yes · = · yes · = | 8 · 2 · 2 · 2 |
| `o2222` | 5 · 6 · 5 · 5 | no · yes · yes · yes | – · yes · no · no† | no · no · no · no | no† · = · = · = | 2 · 1 · 1 · 1 |
| `333*` | 3 · 4 · 4 · 3 | yes · yes · yes · yes | yes · yes · yes · yes | no† · no† · no† · no† | = · = · = · = | 2 · 1 · 1 · 1 |
| `33*` | 2 · 2 · 2 · 2 | yes · yes · yes · yes | yes · yes · yes · yes | yes · yes · yes · yes | = · = · = · = | 4 · 4 · 4 · 4 |
| `23**` | 8 · 6 · 4 · 8 | no · yes · yes · yes | – · no · no · yes | no · no · no · no | yes · = · = · = | 2 · 1 · 1 · 1 |
| `o*` | 5 · 5 · 5 · 5 | no · no · no · no | – · – · – · – | no · no · no · no | yes · yes · yes · yes | 4 · 2 · 2 · 2 |
| `33*23` | 2 · 2 · 2 · 2 | yes · yes · yes · yes | – · – · – · – | – · – · – · – | = · = · = · = | – · – · – · – |
| `22*22` | 5 · 8 · 8 · 6 | no · no · no · no | – · – · – · – | no · no · no · no | no · no · no · no | 2 · 1 · 1 · 1 |
| `23i` *loose* (one state) | 2 | no | – | – | yes | 2 |
| `iiii` | 4 · 3 · 3 · 3 | no · yes · yes · yes | – · yes · yes · yes | yes · yes · yes · yes | yes · = · = · = | 16 · 4 · 4 · 4 |
| `22f` | no class: nothing to weave | | | | | |
| `of` | 5 · 5 · 5 · 5 | no · no · no · no | – · – · – · – | no · no · no · no | yes · yes · yes · yes | 4 · 2 · 2 · 2 |
| `fff` | 3 · 3 · 3 · 3 | yes · yes · yes · yes | – · – · – · – | – · – · – · – | = · = · = · = | – · – · – · – |

`=`: the family in sight is itself in general position.

## G. The named motions, family by family

The turn at each cone point and corner, the mirror in each sort of mirror line, the slide along each cut by its length, and through each handle the shortest slide found that crosses its waist an odd number of times. In brackets: for a turn, how many lines of the family pass through its centre; for a mirror or a slide, whether its line is a line of the family (a band). ε is `0` where no crossing and its image were both in the disc, `·` where the family is not in general position.

**`3333` default** `k=3333&p=01a.a23&c=2.63392_0_0`

- sight {0,1,2,3}: (·,+,+) turn of order 3 at P3 [0]; (·,+,+) turn of order 3 at Q3 [0]; (·,+,+) turn of order 3 at R3 [0]; (·,+,+) turn of order 3 at S3 [0]; (·,+,+) slide along cut 1 [band]
- two {0,1}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) turn of order 3 at R3 [0]; (+,+,+) turn of order 3 at S3 [0]; (+,+,+) slide along cut 1 [band]
- general {0,1,2}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) turn of order 3 at R3 [0]; (+,+,+) turn of order 3 at S3 [0]; (+,+,+) slide along cut 1 [band]

**`3333` g1** `k=3333&p=01a.a23&c=2.31508_-0.22043_1`

- sight {0,1,2}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) turn of order 3 at R3 [0]; (+,+,+) turn of order 3 at S3 [0]; (+,+,+) slide along cut 1 [band]
- two {0,1}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) turn of order 3 at R3 [0]; (+,+,+) turn of order 3 at S3 [0]; (+,+,+) slide along cut 1 [band]

**`3333` g2** `k=3333&p=01a.a23&c=2.34383_-0.28585_1`

- sight {0,1,2}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) turn of order 3 at R3 [0]; (+,+,+) turn of order 3 at S3 [0]; (+,+,+) slide along cut 1 [band]
- two {0,1}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) turn of order 3 at R3 [0]; (+,+,+) turn of order 3 at S3 [0]; (+,+,+) slide along cut 1 [band]

**`3333` g3** `k=3333&p=01a.a23&c=2.37258_0.34873_1`

- sight {0,1,2,3}: (·,+,+) turn of order 3 at P3 [0]; (·,+,+) turn of order 3 at Q3 [0]; (·,+,+) turn of order 3 at R3 [0]; (·,+,+) turn of order 3 at S3 [0]; (·,+,+) slide along cut 1 [band]
- two {0,1}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) turn of order 3 at R3 [0]; (+,+,+) turn of order 3 at S3 [0]; (+,+,+) slide along cut 1 [band]
- general {0,1,2}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) turn of order 3 at R3 [0]; (+,+,+) turn of order 3 at S3 [0]; (+,+,+) slide along cut 1 [band]

**`2233` default** `k=2233&p=01a.a23&c=1.73403_0_0`

- sight {0,1,2,3}: (·,+,+) turn of order 3 at R3 [0]; (·,+,+) turn of order 3 at S3 [0]; (·,+,−) half turn at P2 [1]; (·,+,−) half turn at Q2 [1]; (·,+,+) slide along cut 1 [band]
- two {0,1}: (+,+,+) turn of order 3 at R3 [0]; (+,+,+) turn of order 3 at S3 [0]; (−,+,−) half turn at P2 [1]; (−,+,−) half turn at Q2 [1]; (+,+,+) slide along cut 1 [band]
- general {0,1}: (+,+,+) turn of order 3 at R3 [0]; (+,+,+) turn of order 3 at S3 [0]; (−,+,−) half turn at P2 [1]; (−,+,−) half turn at Q2 [1]; (+,+,+) slide along cut 1 [band]
- descending {1,2}: (+,+,+) turn of order 3 at R3 [0]; (+,+,+) turn of order 3 at S3 [0]; (+,+,+) half turn at P2 [0]; (+,+,+) half turn at Q2 [0]; (+,+,+) slide along cut 1 [no band]

**`2233` g1** `k=2233&p=01a.a23&c=1.52412_-0.22043_1`

- sight {0,1,2}: (·,+,+) turn of order 3 at R3 [0]; (·,+,+) turn of order 3 at S3 [0]; (·,+,−) half turn at P2 [1]; (·,+,−) half turn at Q2 [1]; (·,+,+) slide along cut 1 [band]
- two {0,1}: (+,+,+) turn of order 3 at R3 [0]; (+,+,+) turn of order 3 at S3 [0]; (−,+,−) half turn at P2 [1]; (−,+,−) half turn at Q2 [1]; (+,+,+) slide along cut 1 [band]
- general {0,1}: (+,+,+) turn of order 3 at R3 [0]; (+,+,+) turn of order 3 at S3 [0]; (−,+,−) half turn at P2 [1]; (−,+,−) half turn at Q2 [1]; (+,+,+) slide along cut 1 [band]
- descending {1,2}: (+,+,+) turn of order 3 at R3 [0]; (+,+,+) turn of order 3 at S3 [0]; (+,+,+) half turn at P2 [0]; (+,+,+) half turn at Q2 [0]; (+,+,+) slide along cut 1 [no band]

**`2233` g2** `k=2233&p=01a.a23&c=1.54305_-0.28585_1`

- sight {0,1,2}: (·,+,+) turn of order 3 at R3 [0]; (·,+,+) turn of order 3 at S3 [0]; (·,+,−) half turn at P2 [1]; (·,+,−) half turn at Q2 [1]; (·,+,+) slide along cut 1 [band]
- two {0,1}: (+,+,+) turn of order 3 at R3 [0]; (+,+,+) turn of order 3 at S3 [0]; (−,+,−) half turn at P2 [1]; (−,+,−) half turn at Q2 [1]; (+,+,+) slide along cut 1 [band]
- general {0,1}: (+,+,+) turn of order 3 at R3 [0]; (+,+,+) turn of order 3 at S3 [0]; (−,+,−) half turn at P2 [1]; (−,+,−) half turn at Q2 [1]; (+,+,+) slide along cut 1 [band]
- descending {1,2}: (+,+,+) turn of order 3 at R3 [0]; (+,+,+) turn of order 3 at S3 [0]; (+,+,+) half turn at P2 [0]; (+,+,+) half turn at Q2 [0]; (+,+,+) slide along cut 1 [no band]

**`2233` g3** `k=2233&p=01a.a23&c=1.56198_0.34873_1`

- sight {0,1,2}: (·,+,+) turn of order 3 at R3 [0]; (·,+,+) turn of order 3 at S3 [0]; (·,+,−) half turn at P2 [1]; (·,+,−) half turn at Q2 [1]; (·,+,+) slide along cut 1 [band]
- two {0,1}: (+,+,+) turn of order 3 at R3 [0]; (+,+,+) turn of order 3 at S3 [0]; (−,+,−) half turn at P2 [1]; (−,+,−) half turn at Q2 [1]; (+,+,+) slide along cut 1 [band]
- general {0,1}: (+,+,+) turn of order 3 at R3 [0]; (+,+,+) turn of order 3 at S3 [0]; (−,+,−) half turn at P2 [1]; (−,+,−) half turn at Q2 [1]; (+,+,+) slide along cut 1 [band]
- descending {1,2}: (+,+,+) turn of order 3 at R3 [0]; (+,+,+) turn of order 3 at S3 [0]; (+,+,+) half turn at P2 [0]; (+,+,+) half turn at Q2 [0]; (+,+,+) slide along cut 1 [no band]

**`2223` default** `k=2223&p=01a.a23&c=1.31696_0_0`

- sight {0,1,2,3}: (·,+,−) half turn at R2 [3]; (·,+,+) turn of order 3 at S3 [0]; (·,+,−) half turn at P2 [3]; (·,+,+) half turn at Q2 [2]; (·,+,−) slide along cut 1 [band]
- two {0,1}: (−,+,−) half turn at R2 [1]; (+,+,+) turn of order 3 at S3 [0]; (−,+,−) half turn at P2 [1]; (+,+,+) half turn at Q2 [2]; (−,+,−) slide along cut 1 [band]
- general {0,1,2}: (+,+,+) half turn at R2 [2]; (+,+,+) turn of order 3 at S3 [0]; (+,+,+) half turn at P2 [2]; (+,+,+) half turn at Q2 [2]; (+,+,+) slide along cut 1 [band]

**`2223` g1** `k=2223&p=01a.a23&c=1.15754_-0.22043_1`

- sight {0,1,2}: (+,+,+) half turn at R2 [2]; (+,+,+) turn of order 3 at S3 [0]; (+,+,+) half turn at P2 [2]; (+,+,+) half turn at Q2 [2]; (+,+,+) slide along cut 1 [band]
- two {0,1}: (−,+,−) half turn at R2 [1]; (+,+,+) turn of order 3 at S3 [0]; (−,+,−) half turn at P2 [1]; (+,+,+) half turn at Q2 [2]; (−,+,−) slide along cut 1 [band]

**`2223` g2** `k=2223&p=01a.a23&c=1.17191_-0.28585_1`

- sight {0,1,2}: (+,+,+) half turn at R2 [2]; (+,+,+) turn of order 3 at S3 [0]; (+,+,+) half turn at P2 [2]; (+,+,+) half turn at Q2 [2]; (+,+,+) slide along cut 1 [band]
- two {0,1}: (−,+,−) half turn at R2 [1]; (+,+,+) turn of order 3 at S3 [0]; (+,+,+) half turn at P2 [2]; (−,+,−) half turn at Q2 [1]; (−,+,−) slide along cut 1 [band]

**`2223` g3** `k=2223&p=01a.a23&c=1.18629_0.34873_1`

- sight {0,1,2,3}: (·,+,−) half turn at R2 [3]; (·,+,+) turn of order 3 at S3 [0]; (·,+,+) half turn at P2 [2]; (·,+,−) half turn at Q2 [3]; (·,+,−) slide along cut 1 [band]
- two {0,1}: (−,+,−) half turn at R2 [1]; (+,+,+) turn of order 3 at S3 [0]; (+,+,+) half turn at P2 [2]; (−,+,−) half turn at Q2 [1]; (−,+,−) slide along cut 1 [band]
- general {0,1,2}: (+,+,+) half turn at R2 [2]; (+,+,+) turn of order 3 at S3 [0]; (+,+,+) half turn at P2 [2]; (+,+,+) half turn at Q2 [2]; (+,+,+) slide along cut 1 [band]

**`2345` default** `k=2345&p=01a.a23&c=2.53571_0_0`

- sight {0,1,2,3}: (+,+,+) turn of order 4 at R4 [0]; (+,+,+) turn of order 5 at S5 [0]; (+,+,+) half turn at P2 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) slide along cut 1 [band]
- two {0,1}: (+,+,+) turn of order 4 at R4 [0]; (+,+,+) turn of order 5 at S5 [0]; (+,+,+) half turn at P2 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) slide along cut 1 [band]

**`2345` g1** `k=2345&p=01a.a23&c=2.22876_-0.22043_1`

- sight {0,1,2}: (+,+,+) turn of order 4 at R4 [0]; (+,+,+) turn of order 5 at S5 [0]; (+,+,+) half turn at P2 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) slide along cut 1 [band]
- two {0,1}: (+,+,+) turn of order 4 at R4 [0]; (+,+,+) turn of order 5 at S5 [0]; (+,+,+) half turn at P2 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) slide along cut 1 [band]

**`2345` g2** `k=2345&p=01a.a23&c=2.25644_-0.28585_1`

- sight {0,1,2}: (+,+,+) turn of order 4 at R4 [0]; (+,+,+) turn of order 5 at S5 [0]; (+,+,+) half turn at P2 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) slide along cut 1 [band]
- two {0,1}: (+,+,+) turn of order 4 at R4 [0]; (+,+,+) turn of order 5 at S5 [0]; (+,+,+) half turn at P2 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) slide along cut 1 [band]

**`2345` g3** `k=2345&p=01a.a23&c=2.28411_0.34873_1`

- sight {0,1,2}: (+,+,+) turn of order 4 at R4 [0]; (+,+,+) turn of order 5 at S5 [0]; (+,+,+) half turn at P2 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) slide along cut 1 [band]
- two {0,1}: (+,+,+) turn of order 4 at R4 [0]; (+,+,+) turn of order 5 at S5 [0]; (+,+,+) half turn at P2 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) slide along cut 1 [band]

**`22222` default** `k=22222&p=01a.a2b.b34&c=2.12255_0_0/2.12255_0_0`

- sight {0,1,2,3,4,5,6,7,8,9,10,11,12,13,14}: (·,+,+) half turn at R2 [6]; (·,+,+) half turn at P2 [6]; (·,+,+) half turn at Q2 [6]; (·,+,+) half turn at S2 [6]; (·,+,+) half turn at T2 [6]; (·,+,+) slide along cut 1 [band]; (·,+,+) slide along cut 2 [band]
- two {1,2}: (−,+,−) half turn at R2 [1]; (−,+,−) half turn at P2 [1]; (+,+,+) half turn at Q2 [2]; (+,+,+) half turn at S2 [0]; (+,+,+) half turn at T2 [0]; (−,+,−) slide along cut 1 [band]; (+,+,+) slide along cut 2 [no band]
- general {0,1,2,3,4}: (+,+,+) half turn at R2 [2]; (+,+,+) half turn at P2 [2]; (+,+,+) half turn at Q2 [2]; (+,+,+) half turn at S2 [2]; (+,+,+) half turn at T2 [2]; (+,+,+) slide along cut 1 [band]; (+,+,+) slide along cut 2 [band]

**`22222` g1** `k=22222&p=01a.a2b.b34&c=1.86561_-0.22043_1/2.4099_-0.29295_2`

- sight {0,1,2,3,4,5,6,7,8,9,10}: (·,+,+) half turn at R2 [4]; (·,+,+) half turn at P2 [4]; (·,+,−) half turn at Q2 [5]; (·,+,−) half turn at S2 [5]; (·,+,+) half turn at T2 [4]; (·,+,−) slide along cut 1 [band]; (·,+,−) slide along cut 2 [band]
- two {1,2}: (+,+,+) half turn at R2 [2]; (+,+,+) half turn at P2 [0]; (+,+,+) half turn at Q2 [0]; (−,+,−) half turn at S2 [1]; (−,+,−) half turn at T2 [1]; (+,+,+) slide along cut 1 [no band]; (+,+,+) slide along cut 2 [no band]
- general {0,1,2,3,5}: (+,+,+) half turn at R2 [2]; (+,+,+) half turn at P2 [2]; (+,+,+) half turn at Q2 [2]; (+,+,+) half turn at S2 [2]; (+,+,+) half turn at T2 [2]; (+,+,+) slide along cut 1 [band]; (+,+,+) slide along cut 2 [no band]

**`22222` g2** `k=22222&p=01a.a2b.b34&c=1.88878_-0.28585_1/2.35814_-0.00341_2`

- sight {0,1,2,3,4,5,6,7,8,9,10}: (·,+,−) half turn at R2 [5]; (·,+,+) half turn at P2 [4]; (·,+,+) half turn at Q2 [4]; (·,+,+) half turn at S2 [4]; (·,+,−) half turn at T2 [5]; (·,+,+) slide along cut 1 [band]; (·,+,−) slide along cut 2 [band]
- two {1,2}: (+,+,+) half turn at R2 [0]; (−,+,−) half turn at P2 [1]; (+,+,+) half turn at Q2 [2]; (+,+,+) half turn at S2 [0]; (−,+,−) half turn at T2 [1]; (−,+,−) slide along cut 1 [band]; (−,+,−) slide along cut 2 [no band]
- general {0,1,2,3,5}: (+,+,+) half turn at R2 [2]; (+,+,+) half turn at P2 [2]; (+,+,+) half turn at Q2 [2]; (+,+,+) half turn at S2 [2]; (+,+,+) half turn at T2 [2]; (+,+,+) slide along cut 1 [band]; (+,+,+) slide along cut 2 [band]

**`22222` g3** `k=22222&p=01a.a2b.b34&c=1.91195_0.34873_1/2.30638_0.28613_2`

- sight {0,1,2,3,4,5,6,7,8,9,10}: (·,+,+) half turn at R2 [4]; (·,+,−) half turn at P2 [5]; (·,+,+) half turn at Q2 [4]; (·,+,+) half turn at S2 [4]; (·,+,−) half turn at T2 [5]; (·,+,−) slide along cut 1 [band]; (·,+,−) slide along cut 2 [band]
- two {1,2}: (−,+,−) half turn at R2 [1]; (+,+,+) half turn at P2 [0]; (+,+,+) half turn at Q2 [0]; (−,+,−) half turn at S2 [1]; (+,+,+) half turn at T2 [2]; (+,+,+) slide along cut 1 [no band]; (−,+,−) slide along cut 2 [band]
- general {0,1,2,5,8}: (+,+,+) half turn at R2 [2]; (+,+,+) half turn at P2 [2]; (+,+,+) half turn at Q2 [2]; (+,+,+) half turn at S2 [2]; (+,+,+) half turn at T2 [2]; (+,+,+) slide along cut 1 [band]; (+,+,+) slide along cut 2 [band]

**`234567` default** `k=234567&p=01a.a2b.b3c.c45&c=3.53323_0_0/4.73155_0_0/4.29601_0_0`

- sight {0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24}: (+,+,+) turn of order 5 at S5 [0]; (+,+,+) turn of order 4 at R4 [0]; (+,+,+) turn of order 6 at T6 [0]; (+,+,+) turn of order 7 at U7 [0]; (+,+,+) half turn at P2 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) slide along cut 2 [band]; (+,+,+) slide along cut 3 [band]; (+,+,+) slide along cut 1 [band]
- two {0,1}: (+,+,+) turn of order 5 at S5 [0]; (+,+,+) turn of order 4 at R4 [0]; (+,+,+) turn of order 6 at T6 [0]; (+,+,+) turn of order 7 at U7 [0]; (+,+,+) half turn at P2 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) slide along cut 2 [no band]; (+,+,+) slide along cut 3 [no band]; (+,+,+) slide along cut 1 [band]

**`234567` g1** `k=234567&p=01a.a2b.b3c.c45&c=3.10553_-0.22043_1/4.2_-0.29295_2/4.2_-0.27697_3`

- sight {0,1,2,3,4,5,6,7,8,9,10,11,12,13}: (+,+,+) turn of order 5 at S5 [0]; (+,+,+) turn of order 4 at R4 [0]; (+,+,+) turn of order 6 at T6 [0]; (+,+,+) turn of order 7 at U7 [0]; (+,+,+) half turn at P2 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) slide along cut 2 [band]; (+,+,+) slide along cut 3 [band]; (+,+,+) slide along cut 1 [band]
- two {0,3}: (+,+,+) turn of order 5 at S5 [0]; (+,+,+) turn of order 4 at R4 [0]; (+,+,+) turn of order 6 at T6 [0]; (+,+,+) turn of order 7 at U7 [0]; (+,+,+) half turn at P2 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) slide along cut 2 [no band]; (+,+,+) slide along cut 3 [no band]; (+,+,+) slide along cut 1 [band]

**`234567` g2** `k=234567&p=01a.a2b.b3c.c45&c=3.14409_-0.28585_1/4.2_-0.00341_2/4.2_0.0608_3`

- sight {0,1,2,3,4,5,6,7,8,9,10,11,12,13}: (+,+,+) turn of order 5 at S5 [0]; (+,+,+) turn of order 4 at R4 [0]; (+,+,+) turn of order 6 at T6 [0]; (+,+,+) turn of order 7 at U7 [0]; (+,+,+) half turn at P2 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) slide along cut 2 [band]; (+,+,+) slide along cut 3 [band]; (+,+,+) slide along cut 1 [band]
- two {0,2}: (+,+,+) turn of order 5 at S5 [0]; (+,+,+) turn of order 4 at R4 [0]; (+,+,+) turn of order 6 at T6 [0]; (+,+,+) turn of order 7 at U7 [0]; (+,+,+) half turn at P2 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) slide along cut 2 [no band]; (+,+,+) slide along cut 3 [no band]; (+,+,+) slide along cut 1 [band]

**`234567` g3** `k=234567&p=01a.a2b.b3c.c45&c=3.18266_0.34873_1/4.2_0.28613_2/4.2_-0.30143_3`

- sight {0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16}: (+,+,+) turn of order 5 at S5 [0]; (+,+,+) turn of order 4 at R4 [0]; (+,+,+) turn of order 6 at T6 [0]; (+,+,+) turn of order 7 at U7 [0]; (+,+,+) half turn at P2 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) slide along cut 2 [band]; (+,+,+) slide along cut 3 [band]; (+,+,+) slide along cut 1 [band]
- two {0,1}: (+,+,+) turn of order 5 at S5 [0]; (+,+,+) turn of order 4 at R4 [0]; (+,+,+) turn of order 6 at T6 [0]; (+,+,+) turn of order 7 at U7 [0]; (+,+,+) half turn at P2 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) slide along cut 2 [no band]; (+,+,+) slide along cut 3 [no band]; (+,+,+) slide along cut 1 [band]

**`237` default** `k=237&p=012&c=`

- sight {0}: (+,+,+) half turn at P2 [2]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) turn of order 7 at R7 [0]

**`o33` default** `k=o33&p=aAb.b01&c=2_0_1_o0/3.6_0_0`

- sight {0,1,2,3,4,5}: (·,+,+) turn of order 3 at P3 [0]; (·,+,+) turn of order 3 at Q3 [0]; (·,+,+) slide along cut 2 [band]; (·,+,−) round the waist of handle 1 [band]; (·,+,+) through handle 1 (slide by 2.057)
- two {0,1}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) slide along cut 2 [no band]; (−,+,−) round the waist of handle 1 [band]; (−,+,−) through handle 1 (slide by 2.057)
- general {0,1,2,5}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) slide along cut 2 [band]; (+,+,+) round the waist of handle 1 [band]; (+,+,+) through handle 1 (slide by 2.057)

**`o33` g1** `k=o33&p=aAb.b01&c=1.7579_-0.22043_1_o0/4.08737_-0.29295_2`

- sight {0,1,2,3}: (·,+,+) turn of order 3 at P3 [0]; (·,+,+) turn of order 3 at Q3 [0]; (·,+,+) slide along cut 2 [no band]; (·,+,−) round the waist of handle 1 [band]; (·,+,+) through handle 1 (slide by 2.515)
- two {0,1}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) slide along cut 2 [no band]; (−,+,−) round the waist of handle 1 [band]; (−,+,−) through handle 1 (slide by 2.515)
- general {0,1,2}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) slide along cut 2 [no band]; (+,+,+) round the waist of handle 1 [band]; (+,+,+) through handle 1 (slide by 2.515)

**`o33` g2** `k=o33&p=aAb.b01&c=1.77973_-0.28585_1_o0/3.99959_-0.00341_2`

- sight {0,1,2,3}: (·,+,+) turn of order 3 at P3 [0]; (·,+,+) turn of order 3 at Q3 [0]; (·,+,+) slide along cut 2 [no band]; (·,+,+) round the waist of handle 1 [band]; (·,+,−) through handle 1 (slide by 2.493)
- two {0,1}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) slide along cut 2 [no band]; (−,+,−) round the waist of handle 1 [band]; (−,+,−) through handle 1 (slide by 2.493)
- general {0,1,2}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) slide along cut 2 [no band]; (+,+,+) round the waist of handle 1 [band]; (+,+,+) through handle 1 (slide by 2.493)

**`o33` g3** `k=o33&p=aAb.b01&c=1.80156_0.34873_1_o0/3.9118_0.28613_2`

- sight {0,1,2}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) slide along cut 2 [no band]; (+,+,+) round the waist of handle 1 [band]; (+,+,+) through handle 1 (slide by 2.480)
- two {0,1}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) slide along cut 2 [no band]; (−,+,−) round the waist of handle 1 [band]; (−,+,−) through handle 1 (slide by 2.480)

**`o3` default** `k=o3&p=aA0&c=2_0_1_o0`

- sight {0,1,2,3}: (·,+,+) turn of order 3 at P3 [0]; (·,+,−) round the waist of handle 1 [band]; (·,+,−) through handle 1 (slide by 1.365)
- two {0,1}: (+,+,+) turn of order 3 at P3 [0]; (−,+,−) round the waist of handle 1 [band]; (−,+,−) through handle 1 (slide by 1.365)
- general {0,1,2}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) round the waist of handle 1 [band]; (+,+,+) through handle 1 (slide by 1.365)

**`o3` g1** `k=o3&p=aA0&c=1.7579_-0.22043_1_o0`

- sight {0,1,2,3}: (·,+,+) turn of order 3 at P3 [0]; (·,+,−) round the waist of handle 1 [band]; (·,+,−) through handle 1 (slide by 1.627)
- two {0,1}: (+,+,+) turn of order 3 at P3 [0]; (−,+,−) round the waist of handle 1 [band]; (−,+,−) through handle 1 (slide by 1.627)
- general {0,1,2}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) round the waist of handle 1 [band]; (+,+,+) through handle 1 (slide by 1.627)

**`o3` g2** `k=o3&p=aA0&c=1.77973_-0.28585_1_o0`

- sight {0,1,2,3}: (·,+,+) turn of order 3 at P3 [0]; (·,+,−) round the waist of handle 1 [band]; (·,+,−) through handle 1 (slide by 1.648)
- two {0,1}: (+,+,+) turn of order 3 at P3 [0]; (−,+,−) round the waist of handle 1 [band]; (−,+,−) through handle 1 (slide by 1.648)
- general {0,1,2}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) round the waist of handle 1 [band]; (+,+,+) through handle 1 (slide by 1.648)

**`o3` g3** `k=o3&p=aA0&c=1.80156_0.34873_1_o0`

- sight {0,1,2,3}: (·,+,+) turn of order 3 at P3 [0]; (·,+,−) round the waist of handle 1 [band]; (·,+,−) through handle 1 (slide by 1.677)
- two {0,1}: (+,+,+) turn of order 3 at P3 [0]; (−,+,−) round the waist of handle 1 [band]; (−,+,−) through handle 1 (slide by 1.677)
- general {0,1,2}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) round the waist of handle 1 [band]; (+,+,+) through handle 1 (slide by 1.677)

**`oo` default** `k=oo&p=aAc.cbB&c=2_0_1_o0/2_0_2_o1/3.6_0_0`

- sight {0,1,2,3,4,5,6,7,8}: (·,+,−) round the waist of handle 1 [band]; (·,+,+) slide along cut 3 [band]; (·,+,−) round the waist of handle 2 [band]; (·,+,−) through handle 1 (slide by 2.057); (·,+,−) through handle 2 (slide by 2.057)
- two {0,2}: (−,+,−) round the waist of handle 1 [band]; (+,+,+) slide along cut 3 [no band]; (+,+,+) round the waist of handle 2 [no band]; (−,+,−) through handle 1 (slide by 2.057); (+,+,+) through handle 2 (slide by 2.057)
- general {0,1,2,3,4,5,8}: (+,+,+) round the waist of handle 1 [band]; (+,+,+) slide along cut 3 [band]; (+,+,+) round the waist of handle 2 [band]; (+,+,+) through handle 1 (slide by 2.057); (+,+,+) through handle 2 (slide by 2.057)

**`oo` g1** `k=oo&p=aAc.cbB&c=1.7579_-0.22043_1_o0/2.27076_-0.29295_2_o1/3.60476_-0.27697_3`

- sight {0,1,2,3,4,5}: (+,+,+) round the waist of handle 1 [band]; (+,+,+) slide along cut 3 [no band]; (+,+,+) round the waist of handle 2 [band]; (+,+,+) through handle 1 (slide by 2.366); (+,+,+) through handle 2 (slide by 1.950)
- two {1,2}: (+,+,+) round the waist of handle 1 [no band]; (+,+,+) slide along cut 3 [no band]; (−,+,−) round the waist of handle 2 [band]; (+,+,+) through handle 1 (slide by 2.366); (−,+,−) through handle 2 (slide by 1.950)

**`oo` g2** `k=oo&p=aAc.cbB&c=1.77973_-0.28585_1_o0/2.22199_-0.00341_2_o1/3.81817_0.0608_3`

- sight {0,1,2,3,4,5,6}: (·,+,+) round the waist of handle 1 [band]; (·,+,+) slide along cut 3 [no band]; (·,+,−) round the waist of handle 2 [band]; (·,+,+) through handle 1 (slide by 2.437); (·,+,−) through handle 2 (slide by 1.902)
- two {1,2}: (+,+,+) round the waist of handle 1 [no band]; (+,+,+) slide along cut 3 [no band]; (−,+,−) round the waist of handle 2 [band]; (+,+,+) through handle 1 (slide by 2.437); (−,+,−) through handle 2 (slide by 1.902)
- general {0,1,2,3,4,5}: (+,+,+) round the waist of handle 1 [band]; (+,+,+) slide along cut 3 [no band]; (+,+,+) round the waist of handle 2 [band]; (+,+,+) through handle 1 (slide by 2.437); (+,+,+) through handle 2 (slide by 1.902)

**`oo` g3** `k=oo&p=aAc.cbB&c=1.80156_0.34873_1_o0/2.17322_0.28613_2_o1/4.03159_-0.30143_3`

- sight {0,1,2,3,4,5}: (+,+,+) round the waist of handle 1 [band]; (+,+,+) slide along cut 3 [no band]; (+,+,+) round the waist of handle 2 [band]; (+,+,+) through handle 1 (slide by 2.517); (+,+,+) through handle 2 (slide by 2.131)
- two {1,2}: (+,+,+) round the waist of handle 1 [no band]; (+,+,+) slide along cut 3 [no band]; (−,+,−) round the waist of handle 2 [band]; (+,+,+) through handle 1 (slide by 2.517); (−,+,−) through handle 2 (slide by 2.131)

**`o2222` default** `k=o2222&p=aAb.b0c.c1d.d23&c=2_0_1_o0/3.6_0_0/3.6_0_0/3.6_0_0`

- sight {0,1,2,3,4}: (·,+,−) half turn at Q2 [1]; (·,+,+) half turn at P2 [0]; (·,+,−) half turn at R2 [1]; (·,+,+) half turn at S2 [0]; (·,+,+) slide along cut 3 [no band]; (·,+,−) slide along cut 4 [no band]; (·,+,+) slide along cut 2 [no band]; (·,+,−) round the waist of handle 1 [band]; (·,+,−) through handle 1 (slide by 2.057)
- two {1,2}: (+,+,+) half turn at Q2 [0]; (+,+,+) half turn at P2 [0]; (+,+,+) half turn at R2 [0]; (+,+,+) half turn at S2 [0]; (+,+,+) slide along cut 3 [no band]; (+,+,+) slide along cut 4 [no band]; (+,+,+) slide along cut 2 [no band]; (−,+,−) round the waist of handle 1 [band]; (−,+,−) through handle 1 (slide by 2.057)
- general {0,1,2,3}: (−,+,−) half turn at Q2 [1]; (+,+,+) half turn at P2 [0]; (−,+,−) half turn at R2 [1]; (+,+,+) half turn at S2 [0]; (+,+,+) slide along cut 3 [no band]; (−,+,−) slide along cut 4 [no band]; (+,+,+) slide along cut 2 [no band]; (+,+,+) round the waist of handle 1 [band]; (+,+,+) through handle 1 (slide by 2.057)
- descending {1,2,3}: (+,+,+) half turn at Q2 [0]; (+,+,+) half turn at P2 [0]; (+,+,+) half turn at R2 [0]; (+,+,+) half turn at S2 [0]; (+,+,+) slide along cut 3 [no band]; (+,+,+) slide along cut 4 [no band]; (+,+,+) slide along cut 2 [no band]; (+,+,+) round the waist of handle 1 [band]; (+,+,+) through handle 1 (slide by 2.057)

**`o2222` g1** `k=o2222&p=aAb.b0c.c1d.d23&c=1.7579_-0.22043_1_o0/4.08737_-0.29295_2/3.60476_-0.27697_3/2.94919_0.3137_4`

- sight {0,1,2,3,4,5}: (+,+,+) half turn at Q2 [2]; (+,+,+) half turn at P2 [0]; (+,+,+) half turn at R2 [2]; (+,+,+) half turn at S2 [2]; (+,+,+) slide along cut 3 [no band]; (+,+,+) slide along cut 4 [band]; (+,+,+) slide along cut 2 [no band]; (+,+,+) round the waist of handle 1 [band]; (+,+,+) through handle 1 (slide by 2.515)
- two {0,1}: (+,+,+) half turn at Q2 [0]; (+,+,+) half turn at P2 [0]; (+,+,+) half turn at R2 [0]; (+,+,+) half turn at S2 [0]; (+,+,+) slide along cut 3 [no band]; (+,+,+) slide along cut 4 [no band]; (+,+,+) slide along cut 2 [no band]; (−,+,−) round the waist of handle 1 [band]; (−,+,−) through handle 1 (slide by 2.515)

**`o2222` g2** `k=o2222&p=aAb.b0c.c1d.d23&c=1.77973_-0.28585_1_o0/3.99959_-0.00341_2/3.81817_0.0608_3/4.2_-0.17063_4`

- sight {0,1,2,3,4}: (+,+,+) half turn at Q2 [2]; (+,+,+) half turn at P2 [0]; (−,+,−) half turn at R2 [1]; (−,+,−) half turn at S2 [1]; (+,+,+) slide along cut 3 [no band]; (+,+,+) slide along cut 4 [no band]; (+,+,+) slide along cut 2 [no band]; (+,+,+) round the waist of handle 1 [band]; (+,+,+) through handle 1 (slide by 2.493)
- two {0,2}: (+,+,+) half turn at Q2 [0]; (+,+,+) half turn at P2 [0]; (+,+,+) half turn at R2 [0]; (+,+,+) half turn at S2 [0]; (+,+,+) slide along cut 3 [no band]; (+,+,+) slide along cut 4 [no band]; (+,+,+) slide along cut 2 [no band]; (−,+,−) round the waist of handle 1 [band]; (−,+,−) through handle 1 (slide by 2.493)
- descending {0,2,3}: (+,+,+) half turn at Q2 [0]; (+,+,+) half turn at P2 [0]; (+,+,+) half turn at R2 [0]; (+,+,+) half turn at S2 [0]; (+,+,+) slide along cut 3 [no band]; (+,+,+) slide along cut 4 [no band]; (+,+,+) slide along cut 2 [no band]; (+,+,+) round the waist of handle 1 [band]; (+,+,+) through handle 1 (slide by 2.493)

**`o2222` g3** `k=o2222&p=aAb.b0c.c1d.d23&c=1.80156_0.34873_1_o0/3.9118_0.28613_2/4.03159_-0.30143_3/4.01014_0.04504_4`

- sight {0,1,2,3,4}: (−,+,−) half turn at Q2 [1]; (−,+,−) half turn at P2 [1]; (−,+,−) half turn at R2 [1]; (−,+,−) half turn at S2 [1]; (−,+,−) slide along cut 3 [no band]; (+,+,+) slide along cut 4 [no band]; (+,+,+) slide along cut 2 [no band]; (+,+,+) round the waist of handle 1 [band]; (+,+,+) through handle 1 (slide by 2.480)
- two {0,2}: (+,+,+) half turn at Q2 [0]; (+,+,+) half turn at P2 [0]; (+,+,+) half turn at R2 [0]; (+,+,+) half turn at S2 [0]; (+,+,+) slide along cut 3 [no band]; (+,+,+) slide along cut 4 [no band]; (+,+,+) slide along cut 2 [no band]; (−,+,−) round the waist of handle 1 [band]; (−,+,−) through handle 1 (slide by 2.480)
- descending {0,2,3}: (+,+,+) half turn at Q2 [0]; (+,+,+) half turn at P2 [0]; (+,+,+) half turn at R2 [0]; (+,+,+) half turn at S2 [0]; (+,+,+) slide along cut 3 [no band]; (+,+,+) slide along cut 4 [no band]; (+,+,+) slide along cut 2 [no band]; (+,+,+) round the waist of handle 1 [band]; (+,+,+) through handle 1 (slide by 2.480)

**`333*` default** `k=333*&p=01b.b2a&c=2.4_0_1_m0/3.6_0_0`

- sight {0,1,2}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) turn of order 3 at R3 [0]; (+,−,−) mirror 0 [band]; (+,+,+) slide along cut 2 [band]; (+,+,+) slide along mirror 0 [band]
- two {1,2}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) turn of order 3 at R3 [0]; (−,−,+) mirror 0 [no band]; (+,+,+) slide along cut 2 [band]; (+,+,+) slide along mirror 0 [no band]

**`333*` g1** `k=333*&p=01b.b2a&c=2.10948_0_1_m0/3.03319_0.18953_2`

- sight {0,1,2,3}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) turn of order 3 at R3 [0]; (+,−,−) mirror 0 [band]; (+,+,+) slide along cut 2 [band]; (+,+,+) slide along mirror 0 [band]
- two {1,2}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) turn of order 3 at R3 [0]; (−,−,+) mirror 0 [no band]; (+,+,+) slide along cut 2 [band]; (+,+,+) slide along mirror 0 [no band]

**`333*` g2** `k=333*&p=01b.b2a&c=2.13568_0_1_m0/2.86496_0.15539_2`

- sight {0,1,2,3}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) turn of order 3 at R3 [0]; (+,−,−) mirror 0 [band]; (+,+,+) slide along cut 2 [band]; (+,+,+) slide along mirror 0 [band]
- two {1,2}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) turn of order 3 at R3 [0]; (−,−,+) mirror 0 [no band]; (+,+,+) slide along cut 2 [band]; (+,+,+) slide along mirror 0 [no band]

**`333*` g3** `k=333*&p=01b.b2a&c=2.16187_0_1_m0/4.2_0.12125_2`

- sight {0,1,2}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) turn of order 3 at R3 [0]; (+,−,−) mirror 0 [band]; (+,+,+) slide along cut 2 [no band]; (+,+,+) slide along mirror 0 [band]
- two {1,2}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,+,+) turn of order 3 at R3 [0]; (−,−,+) mirror 0 [no band]; (+,+,+) slide along cut 2 [no band]; (+,+,+) slide along mirror 0 [no band]

**`33*` default** `k=33*&p=01a&c=2.4_0_1_m0`

- sight {0,1}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,−,−) mirror 0 [band]; (+,+,+) slide along mirror 0 [band]
- two {0,1}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,−,−) mirror 0 [band]; (+,+,+) slide along mirror 0 [band]

**`33*` g1** `k=33*&p=01a&c=2.10948_0_1_m0`

- sight {0,1}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,−,−) mirror 0 [band]; (+,+,+) slide along mirror 0 [band]
- two {0,1}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,−,−) mirror 0 [band]; (+,+,+) slide along mirror 0 [band]

**`33*` g2** `k=33*&p=01a&c=2.13568_0_1_m0`

- sight {0,1}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,−,−) mirror 0 [band]; (+,+,+) slide along mirror 0 [band]
- two {0,1}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,−,−) mirror 0 [band]; (+,+,+) slide along mirror 0 [band]

**`33*` g3** `k=33*&p=01a&c=2.16187_0_1_m0`

- sight {0,1}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,−,−) mirror 0 [band]; (+,+,+) slide along mirror 0 [band]
- two {0,1}: (+,+,+) turn of order 3 at P3 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,−,−) mirror 0 [band]; (+,+,+) slide along mirror 0 [band]

**`23**` default** `k=23**&p=01c.cab&c=2.4_0_1_m0/2.4_0_2_m1/3.6_0_0`

- sight {0,1,2,3,4,5,6,7}: (·,+,−) half turn at P2 [3]; (·,+,+) turn of order 3 at Q3 [0]; (·,−,−) mirror 0 [band]; (·,−,−) mirror 1 [band]; (·,+,−) slide along cut 3 [band]; (·,+,−) slide along mirror 0 [band]; (·,+,+) slide along mirror 1 [band]
- two {0,2}: (−,+,−) half turn at P2 [1]; (+,+,+) turn of order 3 at Q3 [0]; (−,−,+) mirror 0 [no band]; (+,−,−) mirror 1 [band]; (−,+,−) slide along cut 3 [no band]; (+,+,+) slide along mirror 0 [no band]; (−,+,−) slide along mirror 1 [band]
- general {0,1,2,3,4,5,6}: (+,+,+) half turn at P2 [2]; (+,+,+) turn of order 3 at Q3 [0]; (+,−,−) mirror 0 [band]; (+,−,−) mirror 1 [band]; (+,+,+) slide along cut 3 [band]; (+,+,+) slide along mirror 0 [band]; (+,+,+) slide along mirror 1 [band]

**`23**` g1** `k=23**&p=01c.cab&c=2.10948_0_1_m0/2.02213_0_2_m1/4.08737_-0.29295_3`

- sight {0,1,2,3,4,5}: (+,+,+) half turn at P2 [2]; (+,+,+) turn of order 3 at Q3 [0]; (+,−,−) mirror 0 [band]; (+,−,−) mirror 1 [band]; (+,+,+) slide along cut 3 [no band]; (−,+,−) slide along mirror 0 [band]; (−,+,−) slide along mirror 1 [band]
- two {1,2}: (−,+,−) half turn at P2 [1]; (+,+,+) turn of order 3 at Q3 [0]; (+,−,−) mirror 0 [band]; (−,−,+) mirror 1 [no band]; (−,+,−) slide along cut 3 [no band]; (−,+,−) slide along mirror 0 [band]; (+,+,+) slide along mirror 1 [no band]
- descending {0,1,3,5}: (+,+,+) half turn at P2 [0]; (+,+,+) turn of order 3 at Q3 [0]; (+,−,−) mirror 0 [band]; (+,−,−) mirror 1 [band]; (+,+,+) slide along cut 3 [no band]; (+,+,+) slide along mirror 0 [band]; (+,+,+) slide along mirror 1 [band]

**`23**` g2** `k=23**&p=01c.cab&c=2.13568_0_1_m0/1.90997_0_2_m1/3.99959_-0.00341_3`

- sight {0,1,2,3}: (−,+,−) half turn at P2 [1]; (+,+,+) turn of order 3 at Q3 [0]; (+,−,−) mirror 0 [band]; (+,−,−) mirror 1 [band]; (−,+,−) slide along cut 3 [no band]; (+,+,+) slide along mirror 0 [band]; (−,+,−) slide along mirror 1 [band]
- two {0,3}: (−,+,−) half turn at P2 [1]; (+,+,+) turn of order 3 at Q3 [0]; (−,−,+) mirror 0 [no band]; (+,−,−) mirror 1 [band]; (−,+,−) slide along cut 3 [no band]; (+,+,+) slide along mirror 0 [no band]; (−,+,−) slide along mirror 1 [band]
- descending {0,1,2}: (0,+,+) half turn at P2 [0]; (0,+,+) turn of order 3 at Q3 [0]; (0,−,−) mirror 0 [band]; (0,−,−) mirror 1 [band]; (0,+,+) slide along cut 3 [no band]; (0,+,+) slide along mirror 0 [band]; (0,+,+) slide along mirror 1 [band]

**`23**` g3** `k=23**&p=01c.cab&c=2.16187_0_1_m0/2.99782_0_2_m1/3.9118_0.28613_3`

- sight {0,1,2,3,4,5,6,7}: (+,+,+) half turn at P2 [2]; (+,+,+) turn of order 3 at Q3 [0]; (+,−,−) mirror 0 [band]; (+,−,−) mirror 1 [band]; (+,+,+) slide along cut 3 [band]; (+,+,+) slide along mirror 0 [band]; (+,+,+) slide along mirror 1 [band]
- two {1,2}: (−,+,−) half turn at P2 [1]; (+,+,+) turn of order 3 at Q3 [0]; (−,−,+) mirror 0 [no band]; (+,−,−) mirror 1 [band]; (−,+,−) slide along cut 3 [no band]; (+,+,+) slide along mirror 0 [no band]; (−,+,−) slide along mirror 1 [band]

**`o*` default** `k=o*&p=aAb&c=2_0_1_o0/2.4_0_2_m0`

- sight {0,1,2,3,4}: (·,−,−) mirror 0 [band]; (·,+,−) round the waist of handle 1 [band]; (·,+,+) slide along mirror 0 [band]; (·,+,−) through handle 1 (slide by 1.775)
- two {0,1}: (−,−,+) mirror 0 [no band]; (−,+,−) round the waist of handle 1 [band]; (+,+,+) slide along mirror 0 [no band]; (−,+,−) through handle 1 (slide by 1.775)
- general {0,1,2,3}: (+,−,−) mirror 0 [band]; (+,+,+) round the waist of handle 1 [band]; (+,+,+) slide along mirror 0 [band]; (+,+,+) through handle 1 (slide by 1.775)

**`o*` g1** `k=o*&p=aAb&c=1.7579_-0.22043_1_o0/2.72492_0_2_m0`

- sight {0,1,2,3,4}: (·,−,−) mirror 0 [band]; (·,+,−) round the waist of handle 1 [band]; (·,+,+) slide along mirror 0 [band]; (·,+,−) through handle 1 (slide by 2.137)
- two {0,1}: (−,−,+) mirror 0 [no band]; (−,+,−) round the waist of handle 1 [band]; (+,+,+) slide along mirror 0 [no band]; (−,+,−) through handle 1 (slide by 2.137)
- general {0,1,2,3}: (+,−,−) mirror 0 [band]; (+,+,+) round the waist of handle 1 [band]; (+,+,+) slide along mirror 0 [band]; (+,+,+) through handle 1 (slide by 2.137)

**`o*` g2** `k=o*&p=aAb&c=1.77973_-0.28585_1_o0/2.66639_0_2_m0`

- sight {0,1,2,3,4}: (·,−,−) mirror 0 [band]; (·,+,−) round the waist of handle 1 [band]; (·,+,+) slide along mirror 0 [band]; (·,+,−) through handle 1 (slide by 2.134)
- two {0,1}: (−,−,+) mirror 0 [no band]; (−,+,−) round the waist of handle 1 [band]; (+,+,+) slide along mirror 0 [no band]; (−,+,−) through handle 1 (slide by 2.134)
- general {0,1,2,3}: (+,−,−) mirror 0 [band]; (+,+,+) round the waist of handle 1 [band]; (+,+,+) slide along mirror 0 [band]; (+,+,+) through handle 1 (slide by 2.134)

**`o*` g3** `k=o*&p=aAb&c=1.80156_0.34873_1_o0/2.60786_0_2_m0`

- sight {0,1,2,3,4}: (·,−,−) mirror 0 [band]; (·,+,−) round the waist of handle 1 [band]; (·,+,+) slide along mirror 0 [band]; (·,+,−) through handle 1 (slide by 2.141)
- two {0,1}: (−,−,+) mirror 0 [no band]; (−,+,−) round the waist of handle 1 [band]; (+,+,+) slide along mirror 0 [no band]; (−,+,−) through handle 1 (slide by 2.141)
- general {0,1,2,3}: (+,−,−) mirror 0 [band]; (+,+,+) round the waist of handle 1 [band]; (+,+,+) slide along mirror 0 [band]; (+,+,+) through handle 1 (slide by 2.141)

**`33*23` default** `k=33*23&p=01a.zyb.aAb&c=2.4_0_1_c0/2.4_0.25_0_a0`

- sight {0,1}: (0,+,+) turn of order 3 at P3 [0]; (0,+,+) turn of order 3 at Q3 [0]; (0,+,+) half turn at corner 0 [0]; (0,+,+) turn of order 3 at corner 1 [0]; (0,−,+) crown line a [no band]; (0,+,+) slide along the neck [band]

**`33*23` g1** `k=33*23&p=01a.zyb.aAb&c=2.10948_-0.22043_1_c0/2.4_0.25_0_a0`

- sight {0,1}: (0,+,+) turn of order 3 at P3 [0]; (0,+,+) turn of order 3 at Q3 [0]; (0,+,+) half turn at corner 0 [0]; (0,+,+) turn of order 3 at corner 1 [0]; (0,−,+) crown line a [no band]; (0,+,+) slide along the neck [band]

**`33*23` g2** `k=33*23&p=01a.zyb.aAb&c=2.13568_-0.28585_1_c0/2.4_0.25_0_a0`

- sight {0,1}: (0,+,+) turn of order 3 at P3 [0]; (0,+,+) turn of order 3 at Q3 [0]; (0,+,+) half turn at corner 0 [0]; (0,+,+) turn of order 3 at corner 1 [0]; (0,−,+) crown line a [no band]; (0,+,+) slide along the neck [band]

**`33*23` g3** `k=33*23&p=01a.zyb.aAb&c=2.16187_0.34873_1_c0/2.4_0.25_0_a0`

- sight {0,1}: (0,+,+) turn of order 3 at P3 [0]; (0,+,+) turn of order 3 at Q3 [0]; (0,+,+) half turn at corner 0 [0]; (0,+,+) turn of order 3 at corner 1 [0]; (0,−,+) crown line a [no band]; (0,+,+) slide along the neck [band]

**`22*22` default** `k=22*22&p=01a.zyb.aAb&c=2.4_0_1_c0/2.4_0.25_0_a0`

- sight {0,1,2,3,4}: (·,+,−) half turn at P2 [3]; (·,+,+) half turn at Q2 [2]; (·,+,−) half turn at corner 0 [1]; (·,+,−) half turn at corner 1 [1]; (·,−,+) crown line a [no band]; (·,−,−) crown line b [band]; (·,+,−) slide along the neck [band]
- two {1,2}: (+,+,+) half turn at P2 [2]; (+,+,+) half turn at Q2 [0]; (+,+,+) half turn at corner 0 [0]; (+,+,+) half turn at corner 1 [0]; (−,−,+) crown line a [no band]; (−,−,+) crown line b [no band]; (+,+,+) slide along the neck [no band]
- general {0,1,2,4}: (+,+,+) half turn at P2 [2]; (−,+,−) half turn at Q2 [1]; (−,+,−) half turn at corner 0 [1]; (−,+,−) half turn at corner 1 [1]; (−,−,+) crown line a [no band]; (+,−,−) crown line b [band]; (−,+,−) slide along the neck [no band]

**`22*22` g1** `k=22*22&p=01a.zyb.aAb&c=2.10948_-0.22043_1_c0/2.4_0.25_0_a0`

- sight {0,1,2,3,4,5,6,7}: (·,+,+) half turn at P2 [4]; (·,+,+) half turn at Q2 [4]; (·,+,−) half turn at corner 0 [1]; (·,+,−) half turn at corner 1 [1]; (·,−,+) crown line a [no band]; (·,−,−) crown line b [band]; (·,+,+) slide along the neck [band]
- two {0,2}: (−,+,−) half turn at P2 [1]; (+,+,+) half turn at Q2 [2]; (+,+,+) half turn at corner 0 [0]; (+,+,+) half turn at corner 1 [0]; (−,−,+) crown line a [no band]; (−,−,+) crown line b [no band]; (−,+,−) slide along the neck [band]
- general {0,1,3,4,6}: (+,+,+) half turn at P2 [2]; (+,+,+) half turn at Q2 [2]; (−,+,−) half turn at corner 0 [1]; (−,+,−) half turn at corner 1 [1]; (−,−,+) crown line a [no band]; (+,−,−) crown line b [band]; (+,+,+) slide along the neck [no band]

**`22*22` g2** `k=22*22&p=01a.zyb.aAb&c=2.13568_-0.28585_1_c0/2.4_0.25_0_a0`

- sight {0,1,2,3,4,5,6,7}: (·,+,+) half turn at P2 [4]; (·,+,+) half turn at Q2 [4]; (·,+,−) half turn at corner 0 [1]; (·,+,−) half turn at corner 1 [1]; (·,−,+) crown line a [no band]; (·,−,−) crown line b [band]; (·,+,+) slide along the neck [band]
- two {0,2}: (+,+,+) half turn at P2 [2]; (−,+,−) half turn at Q2 [1]; (+,+,+) half turn at corner 0 [0]; (+,+,+) half turn at corner 1 [0]; (−,−,+) crown line a [no band]; (−,−,+) crown line b [no band]; (−,+,−) slide along the neck [band]
- general {0,1,3,4,6}: (+,+,+) half turn at P2 [2]; (+,+,+) half turn at Q2 [2]; (−,+,−) half turn at corner 0 [1]; (−,+,−) half turn at corner 1 [1]; (−,−,+) crown line a [no band]; (+,−,−) crown line b [band]; (+,+,+) slide along the neck [no band]

**`22*22` g3** `k=22*22&p=01a.zyb.aAb&c=2.16187_0.34873_1_c0/2.4_0.25_0_a0`

- sight {0,1,2,3,4,5}: (·,+,+) half turn at P2 [2]; (·,+,+) half turn at Q2 [4]; (·,+,−) half turn at corner 0 [1]; (·,+,−) half turn at corner 1 [1]; (·,−,+) crown line a [no band]; (·,−,−) crown line b [band]; (·,+,+) slide along the neck [band]
- two {0,2}: (+,+,+) half turn at P2 [2]; (−,+,−) half turn at Q2 [1]; (+,+,+) half turn at corner 0 [0]; (+,+,+) half turn at corner 1 [0]; (−,−,+) crown line a [no band]; (−,−,+) crown line b [no band]; (−,+,−) slide along the neck [band]
- general {0,1,2,3}: (+,+,+) half turn at P2 [2]; (+,+,+) half turn at Q2 [2]; (−,+,−) half turn at corner 0 [1]; (−,+,−) half turn at corner 1 [1]; (−,−,+) crown line a [no band]; (+,−,−) crown line b [band]; (+,+,+) slide along the neck [band]

**`23i` default** `k=23i&p=012&c=`

- sight {0,1}: (·,+,+) half turn at P2 [2]; (·,+,+) turn of order 3 at Q3 [3]
- two {0,1}: (·,+,+) half turn at P2 [2]; (·,+,+) turn of order 3 at Q3 [3]
- general {0}: (+,+,+) half turn at P2 [2]; (+,+,+) turn of order 3 at Q3 [0]

**`iiii` default** `k=iiii&p=01a.a23&c=3.52549_0_0`

- sight {0,1,2,3}: (·,+,+) slide along cut 1 [band]
- two {0,1}: (+,+,+) slide along cut 1 [band]
- general {0,1,2}: (+,+,+) slide along cut 1 [band]

**`iiii` g1** `k=iiii&p=01a.a23&c=3.09873_-0.22043_1`

- sight {0,1,2}: (+,+,+) slide along cut 1 [band]
- two {0,1}: (+,+,+) slide along cut 1 [band]

**`iiii` g2** `k=iiii&p=01a.a23&c=3.13721_-0.28585_1`

- sight {0,1,2}: (+,+,+) slide along cut 1 [band]
- two {0,1}: (+,+,+) slide along cut 1 [band]

**`iiii` g3** `k=iiii&p=01a.a23&c=3.1757_0.34873_1`

- sight {0,1,2}: (+,+,+) slide along cut 1 [band]
- two {0,1}: (+,+,+) slide along cut 1 [band]

**`of` default** `k=of&p=aAb&c=2_0_1_o0/2.4_0_2_m0`

- sight {0,1,2,3,4}: (·,+,−) round the waist of handle 1 [band]; (·,+,+) slide along the cuff of funnel 0 [band]; (·,+,−) through handle 1 (slide by 1.775)
- two {0,1}: (−,+,−) round the waist of handle 1 [band]; (+,+,+) slide along the cuff of funnel 0 [no band]; (−,+,−) through handle 1 (slide by 1.775)
- general {0,1,2,3}: (+,+,+) round the waist of handle 1 [band]; (+,+,+) slide along the cuff of funnel 0 [band]; (+,+,+) through handle 1 (slide by 1.775)

**`of` g1** `k=of&p=aAb&c=1.7579_-0.22043_1_o0/2.72492_0_2_m0`

- sight {0,1,2,3,4}: (·,+,−) round the waist of handle 1 [band]; (·,+,+) slide along the cuff of funnel 0 [band]; (·,+,−) through handle 1 (slide by 2.137)
- two {0,1}: (−,+,−) round the waist of handle 1 [band]; (+,+,+) slide along the cuff of funnel 0 [no band]; (−,+,−) through handle 1 (slide by 2.137)
- general {0,1,2,3}: (+,+,+) round the waist of handle 1 [band]; (+,+,+) slide along the cuff of funnel 0 [band]; (+,+,+) through handle 1 (slide by 2.137)

**`of` g2** `k=of&p=aAb&c=1.77973_-0.28585_1_o0/2.66639_0_2_m0`

- sight {0,1,2,3,4}: (·,+,−) round the waist of handle 1 [band]; (·,+,+) slide along the cuff of funnel 0 [band]; (·,+,−) through handle 1 (slide by 2.134)
- two {0,1}: (−,+,−) round the waist of handle 1 [band]; (+,+,+) slide along the cuff of funnel 0 [no band]; (−,+,−) through handle 1 (slide by 2.134)
- general {0,1,2,3}: (+,+,+) round the waist of handle 1 [band]; (+,+,+) slide along the cuff of funnel 0 [band]; (+,+,+) through handle 1 (slide by 2.134)

**`of` g3** `k=of&p=aAb&c=1.80156_0.34873_1_o0/2.60786_0_2_m0`

- sight {0,1,2,3,4}: (·,+,−) round the waist of handle 1 [band]; (·,+,+) slide along the cuff of funnel 0 [band]; (·,+,−) through handle 1 (slide by 2.141)
- two {0,1}: (−,+,−) round the waist of handle 1 [band]; (+,+,+) slide along the cuff of funnel 0 [no band]; (−,+,−) through handle 1 (slide by 2.141)
- general {0,1,2,3}: (+,+,+) round the waist of handle 1 [band]; (+,+,+) slide along the cuff of funnel 0 [band]; (+,+,+) through handle 1 (slide by 2.141)

**`fff` default** `k=fff&p=abc&c=2.4_0_1_m0/2.4_0_2_m1/2.4_0_3_m2`

- sight {0,1,2}: (0,+,+) slide along the cuff of funnel 0 [band]; (0,+,+) slide along the cuff of funnel 1 [band]; (0,+,+) slide along the cuff of funnel 2 [band]

**`fff` g1** `k=fff&p=abc&c=2.10948_0_1_m0/2.02213_0_2_m1/2.72492_0_3_m2`

- sight {0,1,2}: (0,+,+) slide along the cuff of funnel 0 [band]; (0,+,+) slide along the cuff of funnel 1 [band]; (0,+,+) slide along the cuff of funnel 2 [band]

**`fff` g2** `k=fff&p=abc&c=2.13568_0_1_m0/1.90997_0_2_m1/2.66639_0_3_m2`

- sight {0,1,2}: (0,+,+) slide along the cuff of funnel 0 [band]; (0,+,+) slide along the cuff of funnel 1 [band]; (0,+,+) slide along the cuff of funnel 2 [band]

**`fff` g3** `k=fff&p=abc&c=2.16187_0_1_m0/2.99782_0_2_m1/2.60786_0_3_m2`

- sight {0,1,2}: (0,+,+) slide along the cuff of funnel 0 [band]; (0,+,+) slide along the cuff of funnel 1 [band]; (0,+,+) slide along the cuff of funnel 2 [band]

## H. Instances of each sign pattern among the named motions

ε read on the motion itself, family in general position. The four patterns with ε ≠ det · κ never occur.

**(+,+,+)**: 569 named instances.

- turn of order 3 with 0 lines through its centre: 155; for instance `234567` default, family sight {0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24}, turn of order 3 at Q3 (2028 crossings compared), at `k=234567&p=01a.a2b.b3c.c45&c=3.53323_0_0/4.73155_0_0/4.29601_0_0`
- slide along a cut: 127; for instance `234567` default, family sight {0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24}, slide along cut 3 (1160 crossings compared), at `k=234567&p=01a.a2b.b3c.c45&c=3.53323_0_0/4.73155_0_0/4.29601_0_0`
- half turn with 0 lines through its centre: 68; for instance `234567` default, family sight {0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24}, half turn at P2 (2058 crossings compared), at `k=234567&p=01a.a2b.b3c.c45&c=3.53323_0_0/4.73155_0_0/4.29601_0_0`
- half turn with 2 lines through its centre: 60; for instance `237` default, family sight {0}, half turn at P2 (325 crossings compared), at `k=237&p=012&c=`
- slide along a mirror: 35; for instance `23**` generic-3, family sight {0,1,2,3,4,5,6,7}, slide along mirror 0 (39 crossings compared), at `k=23**&p=01c.cab&c=2.16187_0_1_m0/2.99782_0_2_m1/3.9118_0.28613_3`
- slide round a handle's waist: 34; for instance `oo` default, family general {0,1,2,3,4,5,8}, round the waist of handle 1 (17 crossings compared), at `k=oo&p=aAc.cbB&c=2_0_1_o0/2_0_2_o1/3.6_0_0`
- slide through a handle: 31; for instance `o*` default, family general {0,1,2,3}, through handle 1 (slide by 1.775) (20 crossings compared), at `k=o*&p=aAb&c=2_0_1_o0/2.4_0_2_m0`
- turn of order 4 with 0 lines through its centre: 16; for instance `234567` default, family sight {0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24}, turn of order 4 at R4 (1883 crossings compared), at `k=234567&p=01a.a2b.b3c.c45&c=3.53323_0_0/4.73155_0_0/4.29601_0_0`
- turn of order 5 with 0 lines through its centre: 16; for instance `234567` default, family sight {0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24}, turn of order 5 at S5 (1910 crossings compared), at `k=234567&p=01a.a2b.b3c.c45&c=3.53323_0_0/4.73155_0_0/4.29601_0_0`
- turn of order 7 with 0 lines through its centre: 8; for instance `234567` default, family sight {0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24}, turn of order 7 at U7 (2003 crossings compared), at `k=234567&p=01a.a2b.b3c.c45&c=3.53323_0_0/4.73155_0_0/4.29601_0_0`
- slide along a funnel cuff: 8; for instance `of` default, family general {0,1,2,3}, slide along the cuff of funnel 0 (11 crossings compared), at `k=of&p=aAb&c=2_0_1_o0/2.4_0_2_m0`
- turn of order 6 with 0 lines through its centre: 7; for instance `234567` default, family sight {0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24}, turn of order 6 at T6 (2125 crossings compared), at `k=234567&p=01a.a2b.b3c.c45&c=3.53323_0_0/4.73155_0_0/4.29601_0_0`
- slide along a crown's neck: 4; for instance `22*22` generic-2, family general {0,1,3,4,6}, slide along the neck (36 crossings compared), at `k=22*22&p=01a.zyb.aAb&c=2.13568_-0.28585_1_c0/2.4_0.25_0_a0`

**(−,+,−)**: 131 named instances.

- half turn with 1 line through its centre: 57; for instance `2223` generic-3, family two {0,1}, half turn at R2 (44 crossings compared), at `k=2223&p=01a.a23&c=1.18629_0.34873_1`
- slide round a handle's waist: 24; for instance `o*` generic-1, family two {0,1}, round the waist of handle 1 (6 crossings compared), at `k=o*&p=aAb&c=1.7579_-0.22043_1_o0/2.72492_0_2_m0`
- slide through a handle: 24; for instance `o*` default, family two {0,1}, through handle 1 (slide by 1.775) (7 crossings compared), at `k=o*&p=aAb&c=2_0_1_o0/2.4_0_2_m0`
- slide along a cut: 15; for instance `2223` generic-3, family two {0,1}, slide along cut 1 (35 crossings compared), at `k=2223&p=01a.a23&c=1.18629_0.34873_1`
- slide along a mirror: 7; for instance `23**` generic-1, family sight {0,1,2,3,4,5}, slide along mirror 1 (20 crossings compared), at `k=23**&p=01c.cab&c=2.10948_0_1_m0/2.02213_0_2_m1/4.08737_-0.29295_3`
- slide along a crown's neck: 4; for instance `22*22` default, family general {0,1,2,4}, slide along the neck (6 crossings compared), at `k=22*22&p=01a.zyb.aAb&c=2.4_0_1_c0/2.4_0.25_0_a0`

**(+,−,−)**: 33 named instances.

- mirror that is a band: 33; for instance `23**` generic-3, family sight {0,1,2,3,4,5,6,7}, mirror 1 (78 crossings compared), at `k=23**&p=01c.cab&c=2.16187_0_1_m0/2.99782_0_2_m1/3.9118_0.28613_3`

**(−,−,+)**: 21 named instances.

- mirror that is not a band: 21; for instance `22*22` generic-2, family general {0,1,3,4,6}, crown line a (44 crossings compared), at `k=22*22&p=01a.zyb.aAb&c=2.13568_-0.28585_1_c0/2.4_0.25_0_a0`

## I. Symmetries of the surface that the group does not have

Searched near the middle on the family in sight (`report.md`, section 2.6): motions that keep the listed lines, are not in the group, and carry the group to itself. "Cosets + 1" is a lower bound for the index of the group in the full symmetry group of the surface. A motion that keeps the lines near the middle but does not carry the group to itself is counted under "of the picture only".

| surface | state | found | in the group | hidden, of the surface | of the picture only | cosets + 1 | what they are |
|---|---|---:|---:|---:|---:|---:|---|
| `3333` | default | 40 | 1 | 39 | 0 | 16 | mirror along a line of the family ×2; half turn about a point that is no feature of the surface with 2 lines of the family through it ×1; turn of order 4 about a point that is no feature of the surface with 2 lines of the family through it ×2; mirror along no line of the family ×6; translation ×4; glide ×12; half turn about a point that is no feature of the surface with 3 lines of the family through it ×4; turn of order 6 about the cone point P3 with 0 lines of the family through it ×2; turn of order 6 about the cone point Q3 with 0 lines of the family through it ×2; turn of order 6 about the cone point R3 with 0 lines of the family through it ×2; turn of order 6 about the cone point S3 with 0 lines of the family through it ×2 |
| `3333` | g1 | 18 | 5 | 13 | 0 | 4 | half turn about a point that is no feature of the surface with 2 lines of the family through it ×5; translation ×8 |
| `3333` | g2 | 18 | 5 | 13 | 0 | 4 | half turn about a point that is no feature of the surface with 2 lines of the family through it ×5; translation ×8 |
| `3333` | g3 | 18 | 5 | 13 | 0 | 4 | half turn about a point that is no feature of the surface with 3 lines of the family through it ×3; translation ×8; half turn about a point that is no feature of the surface with 2 lines of the family through it ×2 |
| `2233` | default | 32 | 8 | 24 | 0 | 4 | mirror along a line of the family ×2; half turn about a point that is no feature of the surface with 3 lines of the family through it ×1; mirror along no line of the family ×5; glide ×9; half turn about a point that is no feature of the surface with 4 lines of the family through it ×1; translation ×6 |
| `2233` | g1 | 18 | 9 | 9 | 0 | 2 | half turn about a point that is no feature of the surface with 2 lines of the family through it ×1; half turn about a point that is no feature of the surface with 3 lines of the family through it ×2; translation ×6 |
| `2233` | g2 | 18 | 9 | 9 | 0 | 2 | half turn about a point that is no feature of the surface with 2 lines of the family through it ×1; half turn about a point that is no feature of the surface with 3 lines of the family through it ×2; translation ×6 |
| `2233` | g3 | 18 | 9 | 9 | 0 | 2 | half turn about a point that is no feature of the surface with 2 lines of the family through it ×1; half turn about a point that is no feature of the surface with 3 lines of the family through it ×2; translation ×6 |
| `2223` | default | 72 | 18 | 54 | 0 | 4 | mirror along a line of the family ×3; mirror along no line of the family ×10; glide ×23; turn of order 4 about the cone point Q2 with 2 lines of the family through it ×5; turn of order 6 about the cone point S3 with 0 lines of the family through it ×7; translation ×5; half turn about the cone point S3 with 0 lines of the family through it ×1 |
| `2223` | g1 | 16 | 16 | 0 | 0 | 1 |  |
| `2223` | g2 | 16 | 16 | 0 | 0 | 1 |  |
| `2223` | g3 | 20 | 20 | 0 | 0 | 1 |  |
| `2345` | default | 9 | 5 | 4 | 0 | 2 | mirror along no line of the family ×4 |
| `2345` | g1 | 6 | 6 | 0 | 0 | 1 |  |
| `2345` | g2 | 6 | 6 | 0 | 0 | 1 |  |
| `2345` | g3 | 4 | 4 | 0 | 0 | 1 |  |
| `22222` | default | 110 | 6 | 104 | 0 | 20 | mirror along no line of the family ×10; turn of order 5 about a point that is no feature of the surface with 0 lines of the family through it ×12; glide ×40; turn of order 5 (by 2/5 of a full turn) about a point that is no feature of the surface with 0 lines of the family through it ×2; translation ×20; mirror along a line of the family ×5; half turn about a point that is no feature of the surface with 1 line of the family through it ×5; turn of order 4 about the cone point S2 with 6 lines of the family through it ×2; turn of order 4 about the cone point R2 with 6 lines of the family through it ×2; turn of order 4 about the cone point Q2 with 6 lines of the family through it ×2; turn of order 4 about the cone point P2 with 6 lines of the family through it ×2; turn of order 4 about the cone point T2 with 6 lines of the family through it ×2 |
| `22222` | g1 | 4 | 4 | 0 | 0 | 1 |  |
| `22222` | g2 | 5 | 5 | 0 | 0 | 1 |  |
| `22222` | g3 | 5 | 5 | 0 | 0 | 1 |  |
| `234567` | default | 5 | 1 | 4 | 0 | 2 | mirror along no line of the family ×4 |
| `234567` | g1 | 3 | 3 | 0 | 0 | 1 |  |
| `234567` | g2 | 1 | 1 | 0 | 0 | 1 |  |
| `234567` | g3 | 1 | 1 | 0 | 0 | 1 |  |
| `237` | default | 248 | 124 | 124 | 0 | 2 | mirror along no line of the family ×24; glide ×100 |
| `o33` | default | 12 | 3 | 9 | 0 | 4 | half turn about a point that is no feature of the surface with 1 line of the family through it ×1; mirror along no line of the family ×3; mirror along a line of the family ×1; glide ×2; translation ×2 |
| `o33` | g1 | 20 | 10 | 10 | 0 | 2 | half turn about a point that is no feature of the surface with 1 line of the family through it ×1; half turn about a point that is no feature of the surface with 3 lines of the family through it ×1; translation ×6; half turn about a point that is no feature of the surface with 2 lines of the family through it ×2 |
| `o33` | g2 | 12 | 6 | 6 | 0 | 2 | half turn about a point that is no feature of the surface with 3 lines of the family through it ×1; half turn about a point that is no feature of the surface with 1 line of the family through it ×1; translation ×4 |
| `o33` | g3 | 18 | 9 | 9 | 0 | 2 | translation ×5; half turn about a point that is no feature of the surface with 0 lines of the family through it ×1; half turn about a point that is no feature of the surface with 2 lines of the family through it ×3 |
| `o3` | default | 72 | 18 | 54 | 0 | 4 | glide ×27; half turn about a point that is no feature of the surface with 2 lines of the family through it ×2; mirror along a line of the family ×3; half turn about a point that is no feature of the surface with 3 lines of the family through it ×3; mirror along no line of the family ×6; turn of order 6 about the cone point P3 with 0 lines of the family through it ×2; translation ×10; half turn about the cone point P3 with 0 lines of the family through it ×1 |
| `o3` | g1 | 36 | 18 | 18 | 0 | 2 | translation ×10; turn of order 6 about the cone point P3 with 0 lines of the family through it ×2; half turn about a point that is no feature of the surface with 3 lines of the family through it ×3; half turn about the cone point P3 with 0 lines of the family through it ×1; half turn about a point that is no feature of the surface with 2 lines of the family through it ×2 |
| `o3` | g2 | 36 | 18 | 18 | 0 | 2 | turn of order 6 about the cone point P3 with 0 lines of the family through it ×2; translation ×10; half turn about a point that is no feature of the surface with 3 lines of the family through it ×3; half turn about a point that is no feature of the surface with 2 lines of the family through it ×2; half turn about the cone point P3 with 0 lines of the family through it ×1 |
| `o3` | g3 | 36 | 18 | 18 | 0 | 2 | half turn about a point that is no feature of the surface with 3 lines of the family through it ×3; turn of order 6 about the cone point P3 with 0 lines of the family through it ×2; translation ×10; half turn about a point that is no feature of the surface with 2 lines of the family through it ×2; half turn about the cone point P3 with 0 lines of the family through it ×1 |
| `oo` | default | 8 | 1 | 7 | 0 | 8 | mirror along a line of the family ×2; half turn about a point that is no feature of the surface with 3 lines of the family through it ×1; mirror along no line of the family ×1; half turn about a point that is no feature of the surface with 1 line of the family through it ×1; glide ×1; translation ×1 |
| `oo` | g1 | 2 | 1 | 1 | 0 | 2 | half turn about a point that is no feature of the surface with 2 lines of the family through it ×1 |
| `oo` | g2 | 2 | 1 | 1 | 0 | 2 | half turn about a point that is no feature of the surface with 2 lines of the family through it ×1 |
| `oo` | g3 | 2 | 1 | 1 | 0 | 2 | half turn about a point that is no feature of the surface with 2 lines of the family through it ×1 |
| `o2222` | default | 29 | 9 | 8 | 12 | 2 | mirror along a line of the family ×1; glide ×3; mirror along no line of the family ×4 |
| `o2222` | g1 | 2 | 2 | 0 | 0 | 1 |  |
| `o2222` | g2 | 2 | 2 | 0 | 0 | 1 |  |
| `o2222` | g3 | 9 | 7 | 0 | 2 | 1 |  |
| `333*` | default | 7 | 3 | 4 | 0 | 2 | mirror along no line of the family ×4 |
| `333*` | g1 | 3 | 3 | 0 | 0 | 1 |  |
| `333*` | g2 | 3 | 3 | 0 | 0 | 1 |  |
| `333*` | g3 | 3 | 3 | 0 | 0 | 1 |  |
| `33*` | default | 48 | 12 | 36 | 0 | 4 | translation ×12; glide ×11; half turn about a point that is no feature of the surface with 1 line of the family through it ×2; mirror along no line of the family ×6; mirror along a line of the family ×1; half turn about a point on a mirror line with 2 lines of the family through it ×2; half turn about a point on a mirror line with 1 line of the family through it ×2 |
| `33*` | g1 | 40 | 10 | 30 | 0 | 4 | translation ×11; glide ×9; half turn about a point that is no feature of the surface with 1 line of the family through it ×1; mirror along no line of the family ×5; mirror along a line of the family ×1; half turn about a point on a mirror line with 2 lines of the family through it ×1; half turn about a point on a mirror line with 1 line of the family through it ×2 |
| `33*` | g2 | 40 | 10 | 30 | 0 | 4 | translation ×11; glide ×9; half turn about a point that is no feature of the surface with 1 line of the family through it ×1; mirror along no line of the family ×5; mirror along a line of the family ×1; half turn about a point on a mirror line with 2 lines of the family through it ×1; half turn about a point on a mirror line with 1 line of the family through it ×2 |
| `33*` | g3 | 40 | 10 | 30 | 0 | 4 | half turn about a point on a mirror line with 2 lines of the family through it ×1; mirror along a line of the family ×1; translation ×11; glide ×9; half turn about a point on a mirror line with 1 line of the family through it ×2; mirror along no line of the family ×5; half turn about a point that is no feature of the surface with 1 line of the family through it ×1 |
| `23**` | default | 6 | 3 | 3 | 0 | 2 | mirror along no line of the family ×2; mirror along a line of the family ×1 |
| `23**` | g1 | 2 | 2 | 0 | 0 | 1 |  |
| `23**` | g2 | 12 | 8 | 0 | 4 | 1 |  |
| `23**` | g3 | 4 | 4 | 0 | 0 | 1 |  |
| `o*` | default | 20 | 5 | 15 | 0 | 4 | mirror along a line of the family ×3; half turn about a point that is no feature of the surface with 3 lines of the family through it ×1; mirror along no line of the family ×3; glide ×4; half turn about a point that is no feature of the surface with 2 lines of the family through it ×2; translation ×2 |
| `o*` | g1 | 2 | 1 | 1 | 0 | 2 | half turn about a point that is no feature of the surface with 3 lines of the family through it ×1 |
| `o*` | g2 | 2 | 1 | 1 | 0 | 2 | half turn about a point that is no feature of the surface with 3 lines of the family through it ×1 |
| `o*` | g3 | 2 | 1 | 1 | 0 | 2 | half turn about a point that is no feature of the surface with 3 lines of the family through it ×1 |
| `33*23` | default | | | | | | not searched: the family has no crossing to stand on |
| `33*23` | g1 | | | | | | not searched: the family has no crossing to stand on |
| `33*23` | g2 | | | | | | not searched: the family has no crossing to stand on |
| `33*23` | g3 | | | | | | not searched: the family has no crossing to stand on |
| `22*22` | default | 16 | 8 | 8 | 0 | 2 | translation ×2; half turn about a point on a mirror line with 1 line of the family through it ×2; mirror along a line of the family ×2; mirror along no line of the family ×1; glide ×1 |
| `22*22` | g1 | 6 | 6 | 0 | 0 | 1 |  |
| `22*22` | g2 | 6 | 6 | 0 | 0 | 1 |  |
| `22*22` | g3 | 6 | 6 | 0 | 0 | 1 |  |
| `23i` | default | 46 | 23 | 23 | 0 | 2 | mirror along no line of the family ×9; glide ×14 |
| `iiii` | default | 40 | 1 | 39 | 0 | 16 | mirror along a line of the family ×2; half turn about a point that is no feature of the surface with 2 lines of the family through it ×1; turn of order 4 about a point that is no feature of the surface with 2 lines of the family through it ×2; mirror along no line of the family ×6; translation ×4; glide ×12; half turn about a point that is no feature of the surface with 3 lines of the family through it ×4; parabolic ×8 |
| `iiii` | g1 | 6 | 1 | 5 | 0 | 4 | half turn about a point that is no feature of the surface with 2 lines of the family through it ×3; translation ×2 |
| `iiii` | g2 | 6 | 1 | 5 | 0 | 4 | half turn about a point that is no feature of the surface with 2 lines of the family through it ×3; translation ×2 |
| `iiii` | g3 | 6 | 1 | 5 | 0 | 4 | half turn about a point that is no feature of the surface with 2 lines of the family through it ×3; translation ×2 |
| `of` | default | 20 | 5 | 15 | 0 | 4 | mirror along a line of the family ×3; half turn about a point that is no feature of the surface with 3 lines of the family through it ×1; mirror along no line of the family ×3; glide ×4; half turn about a point that is no feature of the surface with 2 lines of the family through it ×2; translation ×2 |
| `of` | g1 | 2 | 1 | 1 | 0 | 2 | half turn about a point that is no feature of the surface with 3 lines of the family through it ×1 |
| `of` | g2 | 2 | 1 | 1 | 0 | 2 | half turn about a point that is no feature of the surface with 3 lines of the family through it ×1 |
| `of` | g3 | 2 | 1 | 1 | 0 | 2 | half turn about a point that is no feature of the surface with 3 lines of the family through it ×1 |
| `fff` | default | | | | | | not searched: the family has no crossing to stand on |
| `fff` | g1 | | | | | | not searched: the family has no crossing to stand on |
| `fff` | g2 | | | | | | not searched: the family has no crossing to stand on |
| `fff` | g3 | | | | | | not searched: the family has no crossing to stand on |

How the hidden turns and mirrors act on each family (ε, det, κ), in brackets the lines of the family through the centre, or whether the mirror is a band:

- `3333` default: sight {0,1,2,3}: (·,−,−) hidden mirror [band] ×2; (·,+,+) hidden half turn about a point that is no feature [2] ×1; (·,+,−) hidden turn of order 4 about a point that is no feature [2] ×2; (·,−,+) hidden mirror [no band] ×6; (·,+,+) hidden turn of order 6 about the cone point R3 [0] ×2; (·,+,+) hidden turn of order 6 about the cone point S3 [0] ×2; (·,+,−) hidden half turn about a point that is no feature [3] ×4; (·,+,+) hidden turn of order 6 about the cone point P3 [0] ×2; (·,+,+) hidden turn of order 6 about the cone point Q3 [0] ×2 / two {0,1}: (+,−,−) hidden mirror [band] ×2; (+,+,+) hidden half turn about a point that is no feature [2] ×1; (−,+,−) hidden turn of order 4 about a point that is no feature [2] ×2; (−,−,+) hidden mirror [no band] ×6; (+,+,+) hidden turn of order 6 about the cone point R3 [0] ×2; (+,+,+) hidden turn of order 6 about the cone point S3 [0] ×2; (−,+,−) hidden half turn about a point that is no feature [1] ×4; (+,+,+) hidden turn of order 6 about the cone point P3 [0] ×2; (+,+,+) hidden turn of order 6 about the cone point Q3 [0] ×2 / general {0,1,2}: (+,+,+) hidden half turn about a point that is no feature [2] ×5; (−,−,+) hidden mirror [no band] ×2
- `3333` g1: sight {0,1,2}: (+,+,+) hidden half turn about a point that is no feature [2] ×5 / two {0,1}: (+,+,+) hidden half turn about a point that is no feature [2] ×1; (−,+,−) hidden half turn about a point that is no feature [1] ×4
- `3333` g2: sight {0,1,2}: (+,+,+) hidden half turn about a point that is no feature [2] ×5 / two {0,1}: (−,+,−) hidden half turn about a point that is no feature [1] ×3; (+,+,+) hidden half turn about a point that is no feature [2] ×2
- `3333` g3: sight {0,1,2,3}: (·,+,−) hidden half turn about a point that is no feature [3] ×3; (·,+,+) hidden half turn about a point that is no feature [2] ×2 / two {0,1}: (−,+,−) hidden half turn about a point that is no feature [1] ×3; (+,+,+) hidden half turn about a point that is no feature [2] ×2 / general {0,1,2}: (+,+,+) hidden half turn about a point that is no feature [2] ×5
- `2233` default: sight {0,1,2,3}: (·,−,−) hidden mirror [band] ×2; (·,+,−) hidden half turn about a point that is no feature [3] ×1; (·,−,+) hidden mirror [no band] ×5; (·,+,+) hidden half turn about a point that is no feature [4] ×1 / two {0,1}: (+,−,−) hidden mirror [band] ×2; (−,+,−) hidden half turn about a point that is no feature [1] ×1; (−,−,+) hidden mirror [no band] ×5; (+,+,+) hidden half turn about a point that is no feature [2] ×1 / general {0,1}: (+,−,−) hidden mirror [band] ×2; (−,+,−) hidden half turn about a point that is no feature [1] ×1; (−,−,+) hidden mirror [no band] ×5; (+,+,+) hidden half turn about a point that is no feature [2] ×1 / descending {1,2}: (+,+,+) hidden half turn about a point that is no feature [2] ×2
- `2233` g1: sight {0,1,2}: (·,+,+) hidden half turn about a point that is no feature [2] ×1; (·,+,−) hidden half turn about a point that is no feature [3] ×2 / two {0,1}: (−,+,−) hidden half turn about a point that is no feature [1] ×1; (+,+,+) hidden half turn about a point that is no feature [2] ×2 / general {0,1}: (−,+,−) hidden half turn about a point that is no feature [1] ×1; (+,+,+) hidden half turn about a point that is no feature [2] ×2 / descending {1,2}: (+,+,+) hidden half turn about a point that is no feature [2] ×3
- `2233` g2: sight {0,1,2}: (·,+,+) hidden half turn about a point that is no feature [2] ×1; (·,+,−) hidden half turn about a point that is no feature [3] ×2 / two {0,1}: (−,+,−) hidden half turn about a point that is no feature [1] ×1; (+,+,+) hidden half turn about a point that is no feature [2] ×2 / general {0,1}: (−,+,−) hidden half turn about a point that is no feature [1] ×1; (+,+,+) hidden half turn about a point that is no feature [2] ×2 / descending {1,2}: (+,+,+) hidden half turn about a point that is no feature [2] ×3
- `2233` g3: sight {0,1,2}: (·,+,+) hidden half turn about a point that is no feature [2] ×1; (·,+,−) hidden half turn about a point that is no feature [3] ×2 / two {0,1}: (−,+,−) hidden half turn about a point that is no feature [1] ×1; (+,+,+) hidden half turn about a point that is no feature [2] ×2 / general {0,1}: (−,+,−) hidden half turn about a point that is no feature [1] ×1; (+,+,+) hidden half turn about a point that is no feature [2] ×2 / descending {1,2}: (+,+,+) hidden half turn about a point that is no feature [2] ×3
- `2223` default: sight {0,1,2,3}: (·,−,+) hidden mirror [no band] ×10; (·,+,+) hidden turn of order 6 about the cone point S3 [0] ×7; (·,−,−) hidden mirror [band] ×3; (·,+,−) hidden turn of order 4 about the cone point Q2 [2] ×5; (·,+,+) hidden half turn about the cone point S3 [0] ×1 / two {0,1}: (−,−,+) hidden mirror [no band] ×10; (+,+,+) hidden turn of order 6 about the cone point S3 [0] ×7; (+,−,−) hidden mirror [band] ×3; (−,+,−) hidden turn of order 4 about the cone point Q2 [2] ×5; (+,+,+) hidden half turn about the cone point S3 [0] ×1 / general {0,1,2}: (−,−,+) hidden mirror [no band] ×5
- `2345` default: sight {0,1,2,3}: (−,−,+) hidden mirror [no band] ×4 / two {0,1}: (−,−,+) hidden mirror [no band] ×4
- `22222` default: sight {0,1,2,3,4,5,6,7,8,9,10,11,12,13,14}: (·,−,+) hidden mirror [no band] ×10; (·,+,+) hidden turn of order 5 about a point that is no feature [0] ×12; (·,+,+) hidden turn of order 5 (by 2/5 of a full turn) about a point that is no feature [0] ×2; (·,+,−) hidden turn of order 4 about the cone point S2 [6] ×2; (·,+,−) hidden turn of order 4 about the cone point R2 [6] ×2; (·,−,−) hidden mirror [band] ×5; (·,+,−) hidden half turn about a point that is no feature [1] ×5; (·,+,−) hidden turn of order 4 about the cone point T2 [6] ×2; (·,+,−) hidden turn of order 4 about the cone point Q2 [6] ×2; (·,+,−) hidden turn of order 4 about the cone point P2 [6] ×2 / two {1,2}: (−,−,+) hidden mirror [no band] ×5; (+,−,−) hidden mirror [band] ×2; (−,+,−) hidden turn of order 4 about the cone point Q2 [2] ×2; (+,+,+) hidden half turn about a point that is no feature [0] ×1 / general {0,1,2,3,4}: (−,−,+) hidden mirror [no band] ×10; (+,+,+) hidden turn of order 5 about a point that is no feature [0] ×12; (+,+,+) hidden turn of order 5 (by 2/5 of a full turn) about a point that is no feature [0] ×2; (−,+,−) hidden turn of order 4 about the cone point S2 [2] ×2; (−,+,−) hidden turn of order 4 about the cone point R2 [2] ×2; (+,−,−) hidden mirror [band] ×5; (−,+,−) hidden half turn about a point that is no feature [1] ×5; (−,+,−) hidden turn of order 4 about the cone point T2 [2] ×2; (−,+,−) hidden turn of order 4 about the cone point Q2 [2] ×2; (−,+,−) hidden turn of order 4 about the cone point P2 [2] ×2
- `234567` default: sight {0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24}: (−,−,+) hidden mirror [no band] ×4 / two {0,1}: (−,−,+) hidden mirror [no band] ×4
- `237` default: sight {0}: (−,−,+) hidden mirror [no band] ×24
- `o33` default: sight {0,1,2,3,4,5}: (·,+,−) hidden half turn about a point that is no feature [1] ×1; (·,−,+) hidden mirror [no band] ×3; (·,−,−) hidden mirror [band] ×1 / two {0,1}: (+,+,+) hidden half turn about a point that is no feature [0] ×1; (−,−,+) hidden mirror [no band] ×4 / general {0,1,2,5}: (+,+,+) hidden half turn about a point that is no feature [0] ×1
- `o33` g1: sight {0,1,2,3}: (·,+,−) hidden half turn about a point that is no feature [1] ×1; (·,+,−) hidden half turn about a point that is no feature [3] ×1; (·,+,+) hidden half turn about a point that is no feature [2] ×2 / two {0,1}: (+,+,+) hidden half turn about a point that is no feature [0] ×1; (−,+,−) hidden half turn about a point that is no feature [1] ×1; (+,+,+) hidden half turn about a point that is no feature [2] ×2 / general {0,1,2}: (+,+,+) hidden half turn about a point that is no feature [0] ×1; (+,+,+) hidden half turn about a point that is no feature [2] ×3
- `o33` g2: sight {0,1,2,3}: (·,+,−) hidden half turn about a point that is no feature [1] ×1; (·,+,−) hidden half turn about a point that is no feature [3] ×1 / two {0,1}: (+,+,+) hidden half turn about a point that is no feature [0] ×1; (−,+,−) hidden half turn about a point that is no feature [1] ×1 / general {0,1,2}: (+,+,+) hidden half turn about a point that is no feature [0] ×1; (+,+,+) hidden half turn about a point that is no feature [2] ×1
- `o33` g3: sight {0,1,2}: (+,+,+) hidden half turn about a point that is no feature [0] ×1; (+,+,+) hidden half turn about a point that is no feature [2] ×3 / two {0,1}: (+,+,+) hidden half turn about a point that is no feature [0] ×1; (−,+,−) hidden half turn about a point that is no feature [1] ×2; (+,+,+) hidden half turn about a point that is no feature [2] ×1
- `o3` default: sight {0,1,2,3}: (·,−,+) hidden mirror [no band] ×6; (·,+,+) hidden turn of order 6 about the cone point P3 [0] ×2; (·,+,+) hidden half turn about the cone point P3 [0] ×1; (·,−,−) hidden mirror [band] ×3; (·,+,−) hidden half turn about a point that is no feature [3] ×3; (·,+,+) hidden half turn about a point that is no feature [2] ×2 / two {0,1}: (−,−,+) hidden mirror [no band] ×6; (+,+,+) hidden turn of order 6 about the cone point P3 [0] ×2; (+,+,+) hidden half turn about the cone point P3 [0] ×1; (+,−,−) hidden mirror [band] ×3; (−,+,−) hidden half turn about a point that is no feature [1] ×3; (+,+,+) hidden half turn about a point that is no feature [2] ×2 / general {0,1,2}: (+,+,+) hidden turn of order 6 about the cone point P3 [0] ×2; (+,+,+) hidden half turn about the cone point P3 [0] ×1; (+,+,+) hidden half turn about a point that is no feature [2] ×5
- `o3` g1: sight {0,1,2,3}: (·,+,+) hidden turn of order 6 about the cone point P3 [0] ×2; (·,+,+) hidden half turn about the cone point P3 [0] ×1; (·,+,−) hidden half turn about a point that is no feature [3] ×3; (·,+,+) hidden half turn about a point that is no feature [2] ×2 / two {0,1}: (+,+,+) hidden turn of order 6 about the cone point P3 [0] ×2; (+,+,+) hidden half turn about the cone point P3 [0] ×1; (−,+,−) hidden half turn about a point that is no feature [1] ×3; (+,+,+) hidden half turn about a point that is no feature [2] ×2 / general {0,1,2}: (+,+,+) hidden turn of order 6 about the cone point P3 [0] ×2; (+,+,+) hidden half turn about the cone point P3 [0] ×1; (+,+,+) hidden half turn about a point that is no feature [2] ×5
- `o3` g2: sight {0,1,2,3}: (·,+,+) hidden half turn about the cone point P3 [0] ×1; (·,+,+) hidden turn of order 6 about the cone point P3 [0] ×2; (·,+,−) hidden half turn about a point that is no feature [3] ×3; (·,+,+) hidden half turn about a point that is no feature [2] ×2 / two {0,1}: (+,+,+) hidden half turn about the cone point P3 [0] ×1; (+,+,+) hidden turn of order 6 about the cone point P3 [0] ×2; (−,+,−) hidden half turn about a point that is no feature [1] ×3; (+,+,+) hidden half turn about a point that is no feature [2] ×2 / general {0,1,2}: (+,+,+) hidden half turn about the cone point P3 [0] ×1; (+,+,+) hidden turn of order 6 about the cone point P3 [0] ×2; (+,+,+) hidden half turn about a point that is no feature [2] ×5
- `o3` g3: sight {0,1,2,3}: (·,+,+) hidden half turn about the cone point P3 [0] ×1; (·,+,+) hidden turn of order 6 about the cone point P3 [0] ×2; (·,+,−) hidden half turn about a point that is no feature [3] ×3; (·,+,+) hidden half turn about a point that is no feature [2] ×2 / two {0,1}: (+,+,+) hidden half turn about the cone point P3 [0] ×1; (+,+,+) hidden turn of order 6 about the cone point P3 [0] ×2; (−,+,−) hidden half turn about a point that is no feature [1] ×3; (+,+,+) hidden half turn about a point that is no feature [2] ×2 / general {0,1,2}: (+,+,+) hidden half turn about the cone point P3 [0] ×1; (+,+,+) hidden turn of order 6 about the cone point P3 [0] ×2; (+,+,+) hidden half turn about a point that is no feature [2] ×5
- `oo` default: sight {0,1,2,3,4,5,6,7,8}: (·,−,+) hidden mirror [no band] ×1; (·,−,−) hidden mirror [band] ×2; (·,+,−) hidden half turn about a point that is no feature [3] ×1; (·,+,−) hidden half turn about a point that is no feature [1] ×1 / two {0,2}: (−,−,+) hidden mirror [no band] ×1; (+,−,−) hidden mirror [band] ×1; (−,+,−) hidden half turn about a point that is no feature [1] ×1 / general {0,1,2,3,4,5,8}: (+,+,+) hidden half turn about a point that is no feature [2] ×1; (+,−,−) hidden mirror [band] ×1
- `oo` g1: sight {0,1,2,3,4,5}: (+,+,+) hidden half turn about a point that is no feature [2] ×1 / two {1,2}: (+,+,+) hidden half turn about a point that is no feature [0] ×1
- `oo` g2: sight {0,1,2,3,4,5,6}: (·,+,+) hidden half turn about a point that is no feature [2] ×1 / two {1,2}: (+,+,+) hidden half turn about a point that is no feature [0] ×1 / general {0,1,2,3,4,5}: (+,+,+) hidden half turn about a point that is no feature [2] ×1
- `oo` g3: sight {0,1,2,3,4,5}: (+,+,+) hidden half turn about a point that is no feature [2] ×1 / two {1,2}: (+,+,+) hidden half turn about a point that is no feature [0] ×1
- `o2222` default: sight {0,1,2,3,4}: (·,−,+) hidden mirror [no band] ×4; (·,−,−) hidden mirror [band] ×1 / two {1,2}: (−,−,+) hidden mirror [no band] ×4; (+,−,−) hidden mirror [band] ×1
- `333*` default: sight {0,1,2}: (−,−,+) hidden mirror [no band] ×4 / two {1,2}: (−,−,+) hidden mirror [no band] ×4
- `33*` default: sight {0,1}: (−,+,−) hidden half turn about a point that is no feature [1] ×2; (−,−,+) hidden mirror [no band] ×6; (+,−,−) hidden mirror [band] ×1; (+,+,+) hidden half turn about a point on a mirror line [2] ×2; (−,+,−) hidden half turn about a point on a mirror line [1] ×2 / two {0,1}: (−,+,−) hidden half turn about a point that is no feature [1] ×2; (−,−,+) hidden mirror [no band] ×6; (+,−,−) hidden mirror [band] ×1; (+,+,+) hidden half turn about a point on a mirror line [2] ×2; (−,+,−) hidden half turn about a point on a mirror line [1] ×2
- `33*` g1: sight {0,1}: (−,+,−) hidden half turn about a point that is no feature [1] ×1; (−,−,+) hidden mirror [no band] ×5; (+,−,−) hidden mirror [band] ×1; (+,+,+) hidden half turn about a point on a mirror line [2] ×1; (−,+,−) hidden half turn about a point on a mirror line [1] ×2 / two {0,1}: (−,+,−) hidden half turn about a point that is no feature [1] ×1; (−,−,+) hidden mirror [no band] ×5; (+,−,−) hidden mirror [band] ×1; (+,+,+) hidden half turn about a point on a mirror line [2] ×1; (−,+,−) hidden half turn about a point on a mirror line [1] ×2
- `33*` g2: sight {0,1}: (−,+,−) hidden half turn about a point that is no feature [1] ×1; (−,−,+) hidden mirror [no band] ×5; (+,−,−) hidden mirror [band] ×1; (+,+,+) hidden half turn about a point on a mirror line [2] ×1; (−,+,−) hidden half turn about a point on a mirror line [1] ×2 / two {0,1}: (−,+,−) hidden half turn about a point that is no feature [1] ×1; (−,−,+) hidden mirror [no band] ×5; (+,−,−) hidden mirror [band] ×1; (+,+,+) hidden half turn about a point on a mirror line [2] ×1; (−,+,−) hidden half turn about a point on a mirror line [1] ×2
- `33*` g3: sight {0,1}: (+,−,−) hidden mirror [band] ×1; (−,+,−) hidden half turn about a point that is no feature [1] ×1; (−,−,+) hidden mirror [no band] ×5; (+,+,+) hidden half turn about a point on a mirror line [2] ×1; (−,+,−) hidden half turn about a point on a mirror line [1] ×2 / two {0,1}: (+,−,−) hidden mirror [band] ×1; (−,+,−) hidden half turn about a point that is no feature [1] ×1; (−,−,+) hidden mirror [no band] ×5; (+,+,+) hidden half turn about a point on a mirror line [2] ×1; (−,+,−) hidden half turn about a point on a mirror line [1] ×2
- `23**` default: sight {0,1,2,3,4,5,6,7}: (·,−,+) hidden mirror [no band] ×2; (·,−,−) hidden mirror [band] ×1 / two {0,2}: (−,−,+) hidden mirror [no band] ×2; (+,−,−) hidden mirror [band] ×1
- `o*` default: sight {0,1,2,3,4}: (·,−,+) hidden mirror [no band] ×3; (·,−,−) hidden mirror [band] ×3; (·,+,−) hidden half turn about a point that is no feature [3] ×1; (·,+,+) hidden half turn about a point that is no feature [2] ×2 / two {0,1}: (−,−,+) hidden mirror [no band] ×3; (+,−,−) hidden mirror [band] ×3; (−,+,−) hidden half turn about a point that is no feature [1] ×1; (+,+,+) hidden half turn about a point that is no feature [2] ×2 / general {0,1,2,3}: (+,+,+) hidden half turn about a point that is no feature [2] ×3
- `o*` g1: sight {0,1,2,3,4}: (·,+,−) hidden half turn about a point that is no feature [3] ×1 / two {0,1}: (−,+,−) hidden half turn about a point that is no feature [1] ×1 / general {0,1,2,3}: (+,+,+) hidden half turn about a point that is no feature [2] ×1
- `o*` g2: sight {0,1,2,3,4}: (·,+,−) hidden half turn about a point that is no feature [3] ×1 / two {0,1}: (−,+,−) hidden half turn about a point that is no feature [1] ×1 / general {0,1,2,3}: (+,+,+) hidden half turn about a point that is no feature [2] ×1
- `o*` g3: sight {0,1,2,3,4}: (·,+,−) hidden half turn about a point that is no feature [3] ×1 / two {0,1}: (−,+,−) hidden half turn about a point that is no feature [1] ×1 / general {0,1,2,3}: (+,+,+) hidden half turn about a point that is no feature [2] ×1
- `22*22` default: sight {0,1,2,3,4}: (·,−,−) hidden mirror [band] ×2; (·,−,+) hidden mirror [no band] ×1; (·,+,−) hidden half turn about a point on a mirror line [1] ×2 / two {1,2}: (−,−,+) hidden mirror [no band] ×3; (+,+,+) hidden half turn about a point on a mirror line [0] ×2 / general {0,1,2,4}: (−,−,+) hidden mirror [no band] ×2; (+,−,−) hidden mirror [band] ×1; (−,+,−) hidden half turn about a point on a mirror line [1] ×2
- `23i` default: sight {0,1}: (·,−,+) hidden mirror [no band] ×9 / two {0,1}: (·,−,+) hidden mirror [no band] ×9 / general {0}: (−,−,+) hidden mirror [no band] ×9
- `iiii` default: sight {0,1,2,3}: (·,−,−) hidden mirror [band] ×2; (·,+,+) hidden half turn about a point that is no feature [2] ×1; (·,+,−) hidden turn of order 4 about a point that is no feature [2] ×2; (·,−,+) hidden mirror [no band] ×6; (·,+,−) hidden half turn about a point that is no feature [3] ×4 / two {0,1}: (+,−,−) hidden mirror [band] ×2; (+,+,+) hidden half turn about a point that is no feature [2] ×1; (−,+,−) hidden turn of order 4 about a point that is no feature [2] ×2; (−,−,+) hidden mirror [no band] ×6; (−,+,−) hidden half turn about a point that is no feature [1] ×4 / general {0,1,2}: (+,+,+) hidden half turn about a point that is no feature [2] ×5; (−,−,+) hidden mirror [no band] ×2
- `iiii` g1: sight {0,1,2}: (+,+,+) hidden half turn about a point that is no feature [2] ×3 / two {0,1}: (+,+,+) hidden half turn about a point that is no feature [2] ×1; (−,+,−) hidden half turn about a point that is no feature [1] ×2
- `iiii` g2: sight {0,1,2}: (+,+,+) hidden half turn about a point that is no feature [2] ×3 / two {0,1}: (−,+,−) hidden half turn about a point that is no feature [1] ×1; (+,+,+) hidden half turn about a point that is no feature [2] ×2
- `iiii` g3: sight {0,1,2}: (+,+,+) hidden half turn about a point that is no feature [2] ×3 / two {0,1}: (−,+,−) hidden half turn about a point that is no feature [1] ×1; (+,+,+) hidden half turn about a point that is no feature [2] ×2
- `of` default: sight {0,1,2,3,4}: (·,−,+) hidden mirror [no band] ×3; (·,−,−) hidden mirror [band] ×3; (·,+,−) hidden half turn about a point that is no feature [3] ×1; (·,+,+) hidden half turn about a point that is no feature [2] ×2 / two {0,1}: (−,−,+) hidden mirror [no band] ×3; (+,−,−) hidden mirror [band] ×3; (−,+,−) hidden half turn about a point that is no feature [1] ×1; (+,+,+) hidden half turn about a point that is no feature [2] ×2 / general {0,1,2,3}: (+,+,+) hidden half turn about a point that is no feature [2] ×3
- `of` g1: sight {0,1,2,3,4}: (·,+,−) hidden half turn about a point that is no feature [3] ×1 / two {0,1}: (−,+,−) hidden half turn about a point that is no feature [1] ×1 / general {0,1,2,3}: (+,+,+) hidden half turn about a point that is no feature [2] ×1
- `of` g2: sight {0,1,2,3,4}: (·,+,−) hidden half turn about a point that is no feature [3] ×1 / two {0,1}: (−,+,−) hidden half turn about a point that is no feature [1] ×1 / general {0,1,2,3}: (+,+,+) hidden half turn about a point that is no feature [2] ×1
- `of` g3: sight {0,1,2,3,4}: (·,+,−) hidden half turn about a point that is no feature [3] ×1 / two {0,1}: (−,+,−) hidden half turn about a point that is no feature [1] ×1 / general {0,1,2,3}: (+,+,+) hidden half turn about a point that is no feature [2] ×1

## J. The local rules, checked on every named motion of every family

| rule | cases | exceptions |
|---|---:|---:|
| half turn at a cone point or corner of order 2: kappa = -1 exactly when an odd number of lines of the family pass through it | 253 (87 odd, 166 even) | 0 |
| turn of odd order at a cone point or corner: kappa = +1 | 224 | 0 |
| turn of even order 4 or more at a cone point or corner (kappa as read) | 24 | κ = −1 in 0 |
| mirror: kappa = -1 exactly when its line is a line of the family | 78 (46 a band, 32 not) | 0 |
| slide along the cuff of a funnel: kappa = +1 in the family in sight and its sub-families | 24 | 0 |
| hidden half turn: kappa = -1 exactly when an odd number of lines of the family pass through its centre | 330 | 0 |
| hidden mirror: kappa = -1 exactly when its line is a line of the family | 331 | 0 |
| named motions with eps read (itself, a conjugate or a wider picture): eps = det * kappa | 779 | 0 |
| crossings of a mirror line of the group with another line, in families in general position: at a right angle | 589 crossings in 17 families | farthest from a right angle: 5.0e-13 |

Hidden symmetries tested on families they keep: 783; with a crossing lost, mixed signs or ε ≠ det · κ: 0.

## L. An alternating weave on the orbifold: the second test

The first test (ε = +1 on every generator) asks whether the group keeps the checkerboard weave of the plane. The second asks whether it keeps *some* interlacing that alternates along every line. Any such interlacing is the checkerboard one turned over on some of the connected pieces that the lines make in the plane; so the two tests can differ only where the lines make more than one piece (`report.md`, section 5). The second test writes one relation for each pair of crossings that a motion of the group carries to one another, with the sign read at that crossing, and one for each pair of neighbouring crossings along a line, and looks for a contradiction (`census1.mjs`, `invariantWeave`).

Families in general position with a crossing: 146. Verdicts: 85 the checkerboard weave of the plane; 55 none; 2 the checkerboard weave of the classes that cross (the family holds a class that crosses nothing, whose lines count in κ); 4 an alternating weave that is not the plane's checkerboard weave. Relations written: 75676 (1957 with the sign −1); relations lost (the image of the line on top is neither line of the crossing) 0; crossings on the orbifold 1213, of which not seen with all four neighbours in the disc 25; disagreements between the two tests 0.

The two tests against each other: in the 85 families where ε = +1 on every generator, the second test finds 0 contradictions and 0 relations with the sign −1 (both must be 0: the checkerboard weave is kept). In the 61 families where some generator has ε = −1: no alternating weave on the orbifold in 55, one all the same in 6, not settled in 0.

A check of the second test that does not use the tiles: the solution found is written out as an interlacing and every motion tested on the family (generators, named motions, and the others) is applied to it, crossing by crossing. In the 91 families where a weave exists: 6633 motions, 340492 crossings compared, **0 turned over**, 0 lost. In the 55 families where none exists: 1327 contradictions, of which 0 among the copies of one crossing (in 0 families): so in every one of them the group does keep an interlacing (the partial solution: 34201 crossings compared over 3846 motions, 0 turned over), but none that alternates along every line.

The families where the first test says no and the second yes:

| surface | state | family | the weave | crossings on the orbifold | pieces on the orbifold | relations (with the sign −1) | turned over (ε = −1) by |
|---|---|---|---|---:|---:|---|---|
| `o2222` | default | general {0,1,2,3} | the checkerboard weave of the classes that cross (0 crosses nothing) | 3 | 1 | 175 (14) | half turn at Q2; half turn at R2; slide along cut 4 |
| `o2222` | g3 | sight {0,1,2,3,4} | the checkerboard weave of the classes that cross (1, 4 cross nothing) | 3 | 1 | 123 (48) | half turn at Q2; half turn at P2; half turn at R2; half turn at S2; slide along cut 3 |
| `333*` | default | two {1,2} | not the plane's checkerboard weave | 2 | 1 | 96 (10) | mirror 0 |
| `333*` | g1 | two {1,2} | not the plane's checkerboard weave | 2 | 1 | 90 (10) | mirror 0 |
| `333*` | g2 | two {1,2} | not the plane's checkerboard weave | 2 | 1 | 98 (10) | mirror 0 |
| `333*` | g3 | two {1,2} | not the plane's checkerboard weave | 2 | 1 | 68 (6) | mirror 0 |

"Pieces on the orbifold": the connected pieces of the family's lines on the orbifold (crossings joined along lines and by the group). Each piece can be turned over by itself, so where a weave exists there are 2 to the power of that number. Families with more than one piece: 6; families holding a class that crosses nothing: 21.

More than one piece: `oo` default general {0,1,2,3,4,5,8}: 2 pieces, yes; `oo` g1 sight {0,1,2,3,4,5}: 2 pieces, yes; `oo` g2 general {0,1,2,3,4,5}: 2 pieces, yes; `oo` g3 sight {0,1,2,3,4,5}: 2 pieces, yes; `o2222` g1 sight {0,1,2,3,4,5}: 2 pieces, yes; `o2222` g2 sight {0,1,2,3,4}: 2 pieces, no.

## Fields of census.json

Top level: `what`, `made`, `host`, `node`, `repo` (`path`, `commit`, `engineFiles`: the first 16 hex digits of the SHA-256 of each module read), `scripts` (the same for `lab.mjs`, `census1.mjs`, `sweep.mjs`), `surfaces`, `states`, `boundPerRecordSeconds`, `seconds`, `records`.

A record (one surface at one state):

| field | meaning |
|---|---|
| `sig, state, seed` | the signature; `default` (seed 0) or `generic-1`, `-2`, `-3` (seeds 1, 2, 3) |
| `skipped / failed / sameAs, note` | instead of the fields below: flat `2222`; a record that failed or timed out; a state that is the default state again |
| `address, signature` | the page's own address of the state (`k=…&p=…&c=…`: the pants, then each cut's Length_Twist_id_kind) and the signature as the page prints it |
| `R, Rx` | lines are listed that pass within R of the middle of the picture; crossings within Rx = R − 0.15 |
| `coreRadius, coreInside` | the farthest corner of the tiles taken as one of each kind nearest the middle; whether it is within Rx |
| `loose` | true where the page falls back to non-simple classes (no simple class: three features) |
| `lmin, cutInForce, capped` | the shortest class; the page's cut (a class is in sight below cutInForce times lmin); whether the engine's search was capped |
| `tiles, kindsOfTile, generators` | tiles of the picture (halves of pairs of pants); kinds of tile under the group; size of the generating set used |
| `areaCount` | `kinds`, `kindsWithAStabilizer` (tiles of a collar's top pants: kept by that pants' mirror), `flatKinds`, `areaOverPi` (one tile of each kind, each over its stabilizer's order), `minusTwoChi` (from the signature's text), `agrees` |
| `membershipOutTo, tilesForMembership` | the tiles alone are listed farther out, for the question "is this motion in the group?" |
| `features, cuts` | the surface's features, and its cuts with Length, Twist and what each is |
| `classes[]` | `k` (0: the shortest), `len`, `simple`, `glide` (its holonomy is a glide), `onMirror`, `cut` (the cut it is, if any) and `cutIs` (waist, cut, hidden cut, mirror, neck, arc, funnel cuff), `through` (bits: handles whose waist it crosses an odd number of times), `part` (which cone points it parts from which: the page's `partOf` on the copies of the cone points in sight; it is given no witness on a handle's waist here, so for a class near a handle "\|PQ" may stand for "divides nothing", and the tables print a part only where it has cone points on both sides), `inSight` |
| `lineListCheck` | the engine's list of lines against the lines made again from one line of each class: `classes`, `checked`, `orbitLines`, `listedLines`, `missingFromList`, `notInOrbit`, `periodNotCovered` |
| `namedNotInGroup, namedSkipped` | named motions that failed the membership test (none); mirrors too far out to be tested |
| `kappaOfClasses` | for each named motion (`motions`) and each class in sight (`byClass`: a string of signs): whether an odd number of that class's own lines part x from g x |
| `symmetries` | `searchedWithin`, `found`, `inGroup`, `notInGroup`, `ofTheSurface` (carry the group to itself), `ofThePictureOnly`, `notDecided`, `index` (cosets found + 1), `cosetsNotTold`, `sorts[]` (`what`, `found`); or `note` |
| `families` | `sight`, `two`, `general`, `descending`: each a family as below, or null; `descending` may be `{ sameAs, classes, setsAsLarge }` |
| `widerPicture` | present if a wider picture was made to read ε on a motion that the first picture could not show: its `R`, `tiles`, `lines` |
| `subFamiliesSearched` | true if every set of classes was tried (22 classes at most) |
| `ms` | time taken |

A family:

| field | meaning |
|---|---|
| `classes, lengths` | the classes of the family (their numbers `k`) and their lengths |
| `lines, crossings, vertices` | in the picture: lines within R; crossings (pairs of lines) within Rx; distinct crossing points |
| `generalPosition` | no three lines through one point, and no line listed twice |
| `leastGapBetweenVertices, linesListedTwice` | the least distance between two different crossing points nearer than 0.001 (null: none); lines that appear under two classes |
| `coincidences[]` | one entry for each point of the orbifold with three or more lines: `lines`, `where` (cone point, corner, on a mirror line, elsewhere), `classes` (of the lines), `points` (copies in the picture), `centreOf` (a hidden turn about it, if one is found) |
| `crossingsUndefined` | crossings through which a third line passes (no interlacing is read there) |
| `crossingsOnMirrorBands` | `n`: crossings of a mirror line of the group with another line; `mostOffARightAngle` |
| `alternationDefects` | `bad` of `pairs`: neighbouring crossings along a line that are both over or both under (null where not in general position) |
| `onOrbifold` | `vertices`: crossing points up to the group; `verticesSeenInAnInnerDisc`; `byLinesThrough`; `crossingsOfClassPairs` ("0x2": 2 means classes 0 and 2 cross twice on the orbifold) |
| `motions` | `tested`; `epsRead` (ε read on the motion itself, κ known); `epsReadOnConjugates`, `epsReadInAWiderPicture` (generators and named motions only); `tally` by pattern; `examples`; `failures` (`linesLost`, `crossingsLost`, `kappaDisagrees`, `mixed`, `kappaUnknown`, `violations`: all must be 0) |
| `generators` | `n`; how ε was got on each (`epsRead`, `epsReadOnAConjugate`, `epsReadInAWiderPicture`, `byKappaOnly`, `unknown`); `turned`: how many turn the weave over |
| `named[]` | `name`, `role`, `inGroup`, `eps` (0: not read; null: not in general position), `epsReadOn`, `det`, `kappa`, `detKappa`, `crossingsCompared`, `linesThroughIt` (turns), `isABand` (mirrors, slides) |
| `noCrossing, descends` | `descends`: true if no generator turns the weave over; null if the family has no crossing, is not in general position, or a generator is unknown |
| `classesThatCrossNothing, descendsWithoutThem` | the classes of the family none of whose lines has a crossing; whether ε = +1 on every generator for the family without them (null where there is no such class) |
| `weaveOnTheOrbifold` | the second test (null where the family is not in general position or has no crossing): `exists` (true, false, or null: not settled), `verdict` (`checkerboard`: the plane's; `checkerboard of the classes that cross`; `another`; `none`; `not settled`), `contradictions`, `relations`, `turnedRelations` (relations between two copies of a crossing with the sign −1), `relationsLost` (must be 0), `crossingsOnTheOrbifold`, `crossingsNotSeenWhole` (no copy in the disc has its four neighbours there), `pieces` (connected pieces of the lines on the orbifold), `contradictionsAmongCopies` and `contradictionsAlongLines` (the first kind forbids every interlacing the group keeps; the second says those it keeps do not alternate), `triedOnTheMotions` (the solution written out and every motion tested applied to it: `motions`, `motionsThatTurnACrossing`, `crossingsCompared`, `crossingsTurned`, `crossingsLost`), `FAULT` (the two tests, or the solution and the motions, disagree: none) |
| `characterTrivialOnGenerators, characterTrivialByClasses` | det · κ = +1 on every generator (defined also where not in general position); the same computed from the classes' own signs |
| `turnedOverBy, signTurnedBy` | the named motions that turn the weave over; the named motions with det · κ = −1 (the same list, kept also where there is no crossing) |
| `hidden[]` | the hidden turns and mirrors, sorted by what they do to this family: `what`, `keepsThisFamily`, `eps`, `det`, `kappa`, `detKappa`, `at`, `linesThroughIt`, `isABand`, `found`, `FAULT` |
| `rules (sight only)` | the points where three or more lines pass, as rules for sub-families: `where`, `lines`, `classes` (class: lines of it there), `points` |
| `dropped, setsAsLarge, allAsLarge (general)` | the classes left out and at which points they would make a third line; how many sets are as large; each with whether det · κ = +1 on every generator |

`motions.json` holds every motion tested, record by record: source (`named`, `gen`: a generator, `bulk`: a motion that carries the tile nearest the middle of some kind onto another tile of that kind), type, what it is, how far it moves the middle, the handles it runs through, and its code of three signs on each family.

