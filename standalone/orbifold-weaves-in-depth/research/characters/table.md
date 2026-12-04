# Sidedness characters of orbifold groups: the tables

Made by `make_tables.py` from `orbichar.py`, `plane_groups.json` and `flat_weaves.json`; the same data, with every representative character written out generator by generator, is in `table.json`. The statements and their proofs are in `report.md`.

**Rank.** \(r=\dim\operatorname{Hom}(G,\mathbb Z/2)=2h+c+\max(E+k-1,0)+M\): \(h\) handles, \(c\) crosscaps, \(E\) = cone points of even order + cusps + funnels, \(k\) mirror boundaries, \(M=\sum_i\max(1,\#\{\text{corners of even or infinite order on boundary }i\})\).

**Types.** Characters up to the homeomorphisms of the orbifold (cone and corner orders, cusps and funnels kept); for the plane groups: up to conjugacy in the affine group. The count leaves out the trivial character.

**Weave column** (can the character be \(\varepsilon_{\rm alt}\) of an alternating weave whose strands meet in double points only?):
- `A` strands off the cone points
- `B2` needs a strand through each order-2 cone point that turns over
- `B4` needs two strands crossing at each order-4 cone point that turns over
- `O` needs open strands (into a cusp, out of a funnel): not with closed geodesics
- `N` never, for a weave with double points

**Mirrors.** A mirror that keeps the top on top is *vertical* (in 3D a vertical mirror plane; on an alternating weave it is a strand); one that turns the fabric over is an *in-plane axis* (a half-turn axis lying in the fabric). `side 4–2` is the side of a mirror boundary between its corners 4 and 2.

## 1. The 17 plane groups

| group | HM | r | 2^r − 1 | types | G&S Table 8.2.1 | one-sided layer group (ε trivial) | ε trivial on an alternating weave? | with the mirror z → −z (no weave) |
|---|---|---|---|---|---|---|---|---|
| `o` | p1 | 2 | 3 | 1 | 1 | 1 p1 | yes | 4 p11m |
| `2222` | p2 | 3 | 7 | 2 | 2 | 3 p112 | yes | 6 p112/m |
| `**` | pm | 3 | 7 | 5 | 5 | 11 pm11 | yes | 27 pm2m |
| `xx` | pg | 2 | 3 | 2 | 2 | 12 pb11 | yes | 29 pb2_1m |
| `*x` | cm | 2 | 3 | 3 | 3 | 13 cm11 | yes | 35 cm2m |
| `*2222` | pmm | 4 | 15 | 5 | 5 | 23 pmm2 | yes | 37 pmmm |
| `22*` | pmg | 3 | 7 | 5 | 5 | 24 pma2 | yes | 40 pmam |
| `22x` | pgg | 2 | 3 | 2 | 2 | 25 pba2 | yes | 44 pbam |
| `2*22` | cmm | 3 | 7 | 5 | 5 | 26 cmm2 | yes | 47 cmmm |
| `442` | p4 | 2 | 3 | 2 | 2 | 49 p4 | yes | 51 p4/m |
| `*442` | p4m | 3 | 7 | 5 | 5 | 55 p4mm | no | 61 p4/mmm |
| `4*2` | p4g | 2 | 3 | 3 | 3 | 56 p4bm | yes | 63 p4/mbm |
| `333` | p3 | 0 | 0 | 0 | 0 | 65 p3 | yes | 74 p-6 |
| `*333` | p3m1 | 1 | 1 | 1 | 1 | 69 p3m1 | no | 78 p-6m2 |
| `3*3` | p31m | 1 | 1 | 1 | 1 | 70 p31m | no | 79 p-62m |
| `632` | p6 | 1 | 1 | 1 | 1 | 73 p6 | yes | 75 p6/m |
| `*632` | p6m | 2 | 3 | 3 | 3 | 77 p6mm | no | 80 p6/mmm |
| **total** |  |  | 74 | 46 | 46 | 17 groups | 13 yes | 17 groups |

The 46 types by weave column: A 28 B2 10 B4 4 N 4.

## 2. The 46 two-sided types and their layer groups

`id` is the repo's (`docs/data/colored.json`); the black-white symbol and the Grünbaum–Shephard symbol are the repo's (`docs/data/colored-gs.json`); the layer group number and symbol are those of the two open encodings of International Tables E (spglib, PyXtal), matched to the type by computation. `-4` is the rotoinversion, `2_1` a screw axis. The last column is a set of lines whose orbit under the group (the repo's model of it, lattice coordinates) is a shadow whose alternating weave has this character.

| G | id | black-white | G&S | characters | what the character does | kernel | layer group | weave | a straight shadow |
|---|---|---|---|---|---|---|---|---|---|
| `o` | c2-p1-1 | p′b1 | p1[2] | 3 | handle 1: b | `o` | 5 p11a | A | x = 0; y = 0 |
| `2222` | c2-p2-1 | p2′ | p2[2]1 | 1 | cone points 2, 2, 2, 2 turn over | `o` | 2 p-1 | B2 | x = 0; x + 2y = 1/2 |
| `2222` | c2-p2-2 | p′b2 | p2[2]2 | 6 | cone points 2, 2 turn over | `2222` | 7 p112/a | B2 | x = 0; y = 0 |
| `**` | c2-pm-1 | pm′ | pm[2]4 | 1 | mirror 1 (*): an in-plane axis; mirror 2 (*): an in-plane axis | `o` | 8 p211 | A | x + y = 0 |
| `**` | c2-pm-2 | p′b1m | pm[2]5 | 2 | mirror 1 (*): vertical; mirror 2 (*): an in-plane axis | `**` | 31 pm2a | A | x = 0; x = 1/2; y = 0 |
| `**` | c2-pm-3 | p′bm | pm[2]3 | 1 | mirror 1 (*): vertical; its loop turns over; mirror 2 (*): vertical; its loop turns over | `**` | 28 pm2_1b | A | x = 0; y = 0; y = 1/2 |
| `**` | c2-pm-4 | p′bg | pm[2]1 | 1 | mirror 1 (*): an in-plane axis; its loop turns over; mirror 2 (*): an in-plane axis; its loop turns over | `xx` | 30 pb2b | A | x = 0; y = 1/4 |
| `**` | c2-pm-5 | c′m | pm[2]2 | 2 | mirror 1 (*): vertical; its loop turns over; mirror 2 (*): an in-plane axis; its loop turns over | `*x` | 36 cm2e | A | x = 0; y = 0 |
| `xx` | c2-pg-1 | pg′ | pg[2]1 | 1 | crosscaps: in-plane screw, in-plane screw | `o` | 9 p2_111 | A | 2x + y = 0 |
| `xx` | c2-pg-2 | p′b1g | pg[2]2 | 2 | crosscaps: vertical glide, in-plane screw | `xx` | 33 pb2_1a | A | x = 0; y = 0 |
| `*x` | c2-cm-1 | cm′ | cm[2]1 | 1 | crosscaps: in-plane screw; the mirror: an in-plane axis | `o` | 10 c211 | A | x + y = 0; x - y = 1/2 |
| `*x` | c2-cm-2 | p′cm | cm[2]3 | 1 | crosscaps: in-plane screw; the mirror: vertical | `**` | 32 pm2_1n | A | x + y = 0; x + y = 1/2; x - y = 0 |
| `*x` | c2-cm-3 | p′cg | cm[2]2 | 1 | crosscaps: vertical glide; the mirror: an in-plane axis | `xx` | 34 pb2n | A | x = 0 |
| `*2222` | c2-pmm-1 | pm′m′ | pmm[2]5 | 1 | mirror *2222: in-plane axes side 2–2, side 2–2, side 2–2, side 2–2 | `2222` | 19 p222 | A | x + y = 0 |
| `*2222` | c2-pmm-2 | pmm′ | pmm[2]2 | 2 | mirror *2222: vertical side 2–2, side 2–2; in-plane axes side 2–2, side 2–2 | `**` | 14 p2/m11 | A | x = 0; x = 1/2; y = 1/4 |
| `*2222` | c2-pmm-3 | p′bmm | pmm[2]1 | 4 | mirror *2222: vertical side 2–2, side 2–2, side 2–2; in-plane axes side 2–2 | `*2222` | 41 pmma | A | x = 0; x = 1/2; y = 0 |
| `*2222` | c2-pmm-4 | p′bgm | pmm[2]4 | 4 | mirror *2222: vertical side 2–2; in-plane axes side 2–2, side 2–2, side 2–2 | `22*` | 38 pmaa | A | x = 0; y = 1/4 |
| `*2222` | c2-pmm-5 | c′mm | pmm[2]3 | 4 | mirror *2222: vertical side 2–2, side 2–2; in-plane axes side 2–2, side 2–2 | `2*22` | 48 cmme | A | x = 0; y = 0 |
| `22*` | c2-pmg-1 | pm′g′ | pmg[2]5 | 1 | the mirror: an in-plane axis | `2222` | 20 p2_122 | A | x + y = 1/4 |
| `22*` | c2-pmg-2 | pmg′ | pmg[2]4 | 1 | cone points 2, 2 turn over; the mirror: vertical | `**` | 15 p2_1/m11 | B2 | x = 1/4; y = 0; y = 1/2 |
| `22*` | c2-pmg-3 | pm′g | pmg[2]2 | 1 | cone points 2, 2 turn over; the mirror: an in-plane axis | `xx` | 16 p2/b11 | B2 | x + y = 0 |
| `22*` | c2-pmg-4 | p′bmg | pmg[2]1 | 2 | cone point 2 turns over; the mirror: vertical; its loop turns over | `22*` | 45 pbma | B2 | x = 1/4; y = 0 |
| `22*` | c2-pmg-5 | p′bgg | pmg[2]3 | 2 | cone point 2 turns over; the mirror: an in-plane axis; its loop turns over | `22x` | 43 pbaa | B2 | x = 0; y = 0 |
| `22x` | c2-pgg-1 | pg′g′ | pgg[2]2 | 1 | crosscaps: in-plane screw | `2222` | 21 p2_12_12 | A | x + y = 1/4 |
| `22x` | c2-pgg-2 | pgg′ | pgg[2]1 | 2 | cone points 2, 2 turn over; crosscaps: vertical glide | `xx` | 17 p2_1/b11 | B2 | x + 2y = 0 |
| `2*22` | c2-cmm-1 | cm′m′ | cmm[2]4 | 1 | mirror *22: in-plane axes side 2–2, side 2–2 | `2222` | 22 c222 | A | x = 1/4 |
| `2*22` | c2-cmm-2 | cmm′ | cmm[2]2 | 2 | cone point 2 turns over; mirror *22: vertical side 2–2; in-plane axes side 2–2; its loop turns over | `*x` | 18 c2/m11 | B2 | x + y = 0; x - y = 1/2 |
| `2*22` | c2-cmm-3 | p′cmm | cmm[2]5 | 1 | cone point 2 turns over; mirror *22: vertical side 2–2, side 2–2; its loop turns over | `*2222` | 46 pmmn | B2 | x + y = 0; x + y = 1/2; x - y = 0 |
| `2*22` | c2-cmm-4 | p′cmg | cmm[2]3 | 2 | mirror *22: vertical side 2–2; in-plane axes side 2–2 | `22*` | 42 pman | A | x + y = 0; x - y = 1/4 |
| `2*22` | c2-cmm-5 | p′cgg | cmm[2]1 | 1 | cone point 2 turns over; mirror *22: in-plane axes side 2–2, side 2–2; its loop turns over | `22x` | 39 pban | B2 | x = 0 |
| `442` | c2-p4-1 | p4′ | p4[2]2 | 1 | cone points 4, 4 turn over | `2222` | 50 p-4 | B4 | x + y = 0 |
| `442` | c2-p4-2 | p′c4 | p4[2]1 | 2 | cone points 4, 2 turn over | `442` | 52 p4/n | B4 | x = 0 |
| `*442` | c2-p4m-1 | p4′mm′ | p4m[2]4 | 1 | mirror *442: vertical side 2–4, side 4–2; in-plane axes side 4–4 | `*2222` | 59 p-4m2 | A | x = 0; x = 1/2 |
| `*442` | c2-p4m-2 | p4′m′m | p4m[2]3 | 1 | mirror *442: vertical side 4–4; in-plane axes side 2–4, side 4–2 | `2*22` | 57 p-42m | A | x + y = 0 |
| `*442` | c2-p4m-3 | p4m′m′ | p4m[2]2 | 1 | mirror *442: in-plane axes side 2–4, side 4–4, side 4–2 | `442` | 53 p422 | A | x + y = 1/2 |
| `*442` | c2-p4m-4 | p′c4mm | p4m[2]5 | 2 | mirror *442: vertical side 2–4, side 4–4; in-plane axes side 4–2 | `*442` | 64 p4/nmm | N | — |
| `*442` | c2-p4m-5 | p′c4gm | p4m[2]1 | 2 | mirror *442: vertical side 2–4; in-plane axes side 4–4, side 4–2 | `4*2` | 62 p4/nbm | A | x = 0 |
| `4*2` | c2-p4g-1 | p4′gm′ | p4g[2]3 | 1 | cone point 4 turns over; mirror *2: in-plane axes side 2–2; its loop turns over | `22x` | 60 p-4b2 | B4 | x + y = 0 |
| `4*2` | c2-p4g-2 | p4′g′m | p4g[2]2 | 1 | cone point 4 turns over; mirror *2: vertical side 2–2; its loop turns over | `2*22` | 58 p-42_1m | B4 | x + y = 0; x + y = 1/2 |
| `4*2` | c2-p4g-3 | p4g′m′ | p4g[2]1 | 1 | mirror *2: in-plane axes side 2–2 | `442` | 54 p42_12 | A | x = 1/4 |
| `*333` | c2-p3m1-1 | p3m′ | p3m1[2] | 1 | mirror *333: in-plane axes side 3–3, side 3–3, side 3–3 | `333` | 67 p312 | A | x = 1/2 |
| `3*3` | c2-p31m-1 | p31m′ | p31m[2] | 1 | mirror *3: in-plane axes side 3–3 | `333` | 68 p321 | A | x = 1/2 |
| `632` | c2-p6-1 | p6′ | p6[2] | 1 | cone points 6, 2 turn over | `333` | 66 p-3 | N | — |
| `*632` | c2-p6m-1 | p6′mm′ | p6m[2]2 | 1 | mirror *632: vertical side 6–3, side 3–2; in-plane axes side 2–6 | `*333` | 72 p-3m1 | N | — |
| `*632` | c2-p6m-2 | p6′m′m | p6m[2]1 | 1 | mirror *632: vertical side 2–6; in-plane axes side 6–3, side 3–2 | `3*3` | 71 p-31m | N | — |
| `*632` | c2-p6m-3 | p6m′m′ | p6m[2]3 | 1 | mirror *632: in-plane axes side 2–6, side 6–3, side 3–2 | `632` | 76 p622 | A | x = 1/2 |

## 3. The study's surfaces

`brief`: the brief's list; `classical`, `spherical`: its reference groups; `hidden`: the quotients `22223`, `2226`, `222222` of `o33`, `o3`, `oo` by the half turn that the brief expects every shape of them to have (for `3333` the corresponding groups are `2233` and `2223`, for `2233` it is `2223`, all in the brief's list). χ of a surface with a funnel is that of its compact core.

| surface | list | χ | r | 2^r | types (ε ≠ 1) | types by weave column | characters by weave column | ε trivial on an alternating weave? |
|---|---|---|---|---|---|---|---|---|
| `2222` | brief | 0 | 3 | 8 | 2 | B2 2 | B2 7 | yes |
| `3333` | brief | -2/3 | 0 | 1 | 0 | — | — | yes |
| `2233` | brief | -1/3 | 1 | 2 | 1 | B2 1 | B2 1 | yes |
| `2223` | brief | -1/6 | 2 | 4 | 1 | B2 1 | B2 3 | yes |
| `2345` | brief | -43/60 | 1 | 2 | 1 | B4 1 | B4 1 | yes |
| `22222` | brief | -1/2 | 4 | 16 | 2 | B2 2 | B2 15 | yes |
| `234567` | brief | -337/140 | 2 | 4 | 3 | B4 1 N 2 | B4 1 N 2 | yes |
| `237` | brief | -1/42 | 0 | 1 | 0 | — | — | yes |
| `o33` | brief | -4/3 | 2 | 4 | 1 | A 1 | A 3 | yes |
| `o3` | brief | -2/3 | 2 | 4 | 1 | A 1 | A 3 | yes |
| `oo` | brief | -2 | 4 | 16 | 1 | A 1 | A 15 | yes |
| `o2222` | brief | -2 | 5 | 32 | 3 | A 1 B2 2 | A 3 B2 28 | yes |
| `333*` | brief | -1 | 1 | 2 | 1 | A 1 | A 1 | yes |
| `33*` | brief | -1/3 | 1 | 2 | 1 | A 1 | A 1 | yes |
| `23**` | brief | -7/6 | 4 | 16 | 9 | A 5 B2 4 | A 7 B2 8 | yes |
| `o*` | brief | -1 | 3 | 8 | 3 | A 3 | A 7 | yes |
| `33*23` | brief | -11/12 | 1 | 2 | 1 | A 1 | A 1 | no |
| `22*22` | brief | -1/2 | 4 | 16 | 8 | A 2 B2 6 | A 3 B2 12 | yes |
| `23i` | brief | -1/6 | 1 | 2 | 1 | O 1 | O 1 | yes |
| `iiii` | brief | -2 | 3 | 8 | 2 | O 2 | O 7 | yes |
| `22f` | brief | 0 | 2 | 4 | 2 | B2 1 O 1 | B2 1 O 2 | yes |
| `of` | brief | -1 | 2 | 4 | 1 | A 1 | A 3 | yes |
| `fff` | brief | -1 | 2 | 4 | 1 | O 1 | O 3 | yes |
| `*442` | classical | 0 | 3 | 8 | 5 | A 4 N 1 | A 5 N 2 | no |
| `*632` | classical | 0 | 2 | 4 | 3 | A 1 N 2 | A 1 N 2 | no |
| `632` | classical | 0 | 1 | 2 | 1 | N 1 | N 1 | yes |
| `442` | classical | 0 | 2 | 4 | 2 | B4 2 | B4 3 | yes |
| `*2222` | classical | 0 | 4 | 16 | 5 | A 5 | A 15 | yes |
| `22*` | classical | 0 | 3 | 8 | 5 | A 1 B2 4 | A 1 B2 6 | yes |
| `2*22` | classical | 0 | 3 | 8 | 5 | A 2 B2 3 | A 3 B2 4 | yes |
| `*432` | spherical | 1/24 | 2 | 4 | 3 | A 2 N 1 | A 2 N 1 | no |
| `*532` | spherical | 1/60 | 1 | 2 | 1 | A 1 | A 1 | no |
| `332` | spherical | 1/6 | 0 | 1 | 0 | — | — | yes |
| `22223` | hidden | -2/3 | 3 | 8 | 2 | B2 2 | B2 7 | yes |
| `2226` | hidden | -1/3 | 3 | 8 | 3 | B2 1 N 2 | B2 3 N 4 | yes |
| `222222` | hidden | -1 | 5 | 32 | 3 | B2 3 | B2 31 | yes |

## 4. Every type of every surface

### `2222`   (r = 3, 8 characters, 2 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 6 | x3 x4 | cone points 2, 2 turn over | `2222` | B2 | one strand through cone point 3 (order 2); one strand through cone point 4 (order 2) |
| 1 | x1 x2 x3 x4 | cone points 2, 2, 2, 2 turn over | `o` | B2 | one strand through cone point 1 (order 2); one strand through cone point 2 (order 2); one strand through cone point 3 (order 2); one strand through cone point 4 (order 2) |

### `3333`   (r = 0, 1 characters, 0 types)

Only the trivial character: no symmetry can turn the fabric over.

### `2233`   (r = 1, 2 characters, 1 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 1 | x1 x2 | cone points 2, 2 turn over | `3333` | B2 | one strand through cone point 1 (order 2); one strand through cone point 2 (order 2) |

### `2223`   (r = 2, 4 characters, 1 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 3 | x2 x3 | cone points 2, 2 turn over | `2233` | B2 | one strand through cone point 2 (order 2); one strand through cone point 3 (order 2) |

### `2345`   (r = 1, 2 characters, 1 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 1 | x1 x3 | cone points 2, 4 turn over | `23355` | B4 | one strand through cone point 1 (order 2); two strands crossing at cone point 3 (order 4) |

### `22222`   (r = 4, 16 characters, 2 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 10 | x4 x5 | cone points 2, 2 turn over | `222222` | B2 | one strand through cone point 4 (order 2); one strand through cone point 5 (order 2) |
| 5 | x2 x3 x4 x5 | cone points 2, 2, 2, 2 turn over | `o22` | B2 | one strand through cone point 2 (order 2); one strand through cone point 3 (order 2); one strand through cone point 4 (order 2); one strand through cone point 5 (order 2) |

### `234567`   (r = 2, 4 characters, 3 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 1 | x3 x5 | cone points 4, 6 turn over | `2223335577` | N | cone point 5 of order 6 turns the fabric over: 3 strands would pass through it |
| 1 | x1 x5 | cone points 2, 6 turn over | `333445577` | N | cone point 5 of order 6 turns the fabric over: 3 strands would pass through it |
| 1 | x1 x3 | cone points 2, 4 turn over | `233556677` | B4 | one strand through cone point 1 (order 2); two strands crossing at cone point 3 (order 4) |

### `237`   (r = 0, 1 characters, 0 types)

Only the trivial character: no symmetry can turn the fabric over.

### `o33`   (r = 2, 4 characters, 1 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 3 | b1 | handle 1: b | `o3333` | A |  |

### `o3`   (r = 2, 4 characters, 1 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 3 | b1 | handle 1: b | `o33` | A |  |

### `oo`   (r = 4, 16 characters, 1 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 15 | b2 | handle 2: b | `ooo` | A |  |

### `o2222`   (r = 5, 32 characters, 3 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 3 | b1 | handle 1: b | `o22222222` | A |  |
| 24 | x3 x4 | cone points 2, 2 turn over | `oo2222` | B2 | one strand through cone point 3 (order 2); one strand through cone point 4 (order 2) |
| 4 | x1 x2 x3 x4 | cone points 2, 2, 2, 2 turn over | `ooo` | B2 | one strand through cone point 1 (order 2); one strand through cone point 2 (order 2); one strand through cone point 3 (order 2); one strand through cone point 4 (order 2) |

### `333*`   (r = 1, 2 characters, 1 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 1 | c1.0 | the mirror: an in-plane axis | `333333` | A |  |

### `33*`   (r = 1, 2 characters, 1 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 1 | c1.0 | the mirror: an in-plane axis | `3333` | A |  |

### `23**`   (r = 4, 16 characters, 9 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 2 | c2.0 | mirror 1 (*): vertical; mirror 2 (*): an in-plane axis | `2233**` | A |  |
| 1 | c1.0 c2.0 | mirror 1 (*): an in-plane axis; mirror 2 (*): an in-plane axis | `o2233` | A |  |
| 1 | e1 e2 | mirror 1 (*): vertical; its loop turns over; mirror 2 (*): vertical; its loop turns over | `2233**` | A |  |
| 2 | x1 e2 | cone point 2 turns over; mirror 1 (*): vertical; mirror 2 (*): vertical; its loop turns over | `33***` | B2 | one strand through cone point 1 (order 2) |
| 2 | e1 e2 c2.0 | mirror 1 (*): vertical; its loop turns over; mirror 2 (*): an in-plane axis; its loop turns over | `2233*x` | A |  |
| 2 | x1 e2 c2.0 | cone point 2 turns over; mirror 1 (*): vertical; mirror 2 (*): an in-plane axis; its loop turns over | `33**x` | B2 | one strand through cone point 1 (order 2) |
| 2 | x1 c1.0 e2 | cone point 2 turns over; mirror 1 (*): an in-plane axis; mirror 2 (*): vertical; its loop turns over | `33*xx` | B2 | one strand through cone point 1 (order 2) |
| 1 | e1 c1.0 e2 c2.0 | mirror 1 (*): an in-plane axis; its loop turns over; mirror 2 (*): an in-plane axis; its loop turns over | `2233xx` | A |  |
| 2 | x1 c1.0 e2 c2.0 | cone point 2 turns over; mirror 1 (*): an in-plane axis; mirror 2 (*): an in-plane axis; its loop turns over | `33xxx` | B2 | one strand through cone point 1 (order 2) |

### `o*`   (r = 3, 8 characters, 3 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 1 | c1.0 | the mirror: an in-plane axis | `oo` | A |  |
| 3 | b1 | handle 1: b; the mirror: vertical | `o**` | A |  |
| 3 | b1 c1.0 | handle 1: b; the mirror: an in-plane axis | `xxxx` | A |  |

### `33*23`   (r = 1, 2 characters, 1 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 1 | c1.0 c1.1 c1.2 | mirror *23: in-plane axes side 3–2, side 2–3 | `233333` | A |  |

### `22*22`   (r = 4, 16 characters, 8 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 2 | c1.1 | mirror *22: vertical side 2–2; in-plane axes side 2–2 | `2222*` | A |  |
| 2 | x2 e1 | cone point 2 turns over; mirror *22: vertical side 2–2, side 2–2; its loop turns over | `22*2222` | B2 | one strand through cone point 2 (order 2) |
| 1 | x1 x2 | cone points 2, 2 turn over; mirror *22: vertical side 2–2, side 2–2 | `*22*22` | B2 | one strand through cone point 1 (order 2); one strand through cone point 2 (order 2) |
| 1 | c1.0 c1.1 c1.2 | mirror *22: in-plane axes side 2–2, side 2–2 | `222222` | A |  |
| 4 | x2 e1 c1.1 | cone point 2 turns over; mirror *22: vertical side 2–2; in-plane axes side 2–2; its loop turns over | `22*x` | B2 | one strand through cone point 2 (order 2) |
| 2 | x1 x2 c1.1 | cone points 2, 2 turn over; mirror *22: vertical side 2–2; in-plane axes side 2–2 | `*xx` | B2 | one strand through cone point 1 (order 2); one strand through cone point 2 (order 2) |
| 2 | x2 e1 c1.0 c1.1 c1.2 | cone point 2 turns over; mirror *22: in-plane axes side 2–2, side 2–2; its loop turns over | `2222x` | B2 | one strand through cone point 2 (order 2) |
| 1 | x1 x2 c1.0 c1.1 c1.2 | cone points 2, 2 turn over; mirror *22: in-plane axes side 2–2, side 2–2 | `22xx` | B2 | one strand through cone point 1 (order 2); one strand through cone point 2 (order 2) |

### `23i`   (r = 1, 2 characters, 1 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 1 | x1 x3 | cone point 2 turns over; 1 cusp | `33i` | O | one strand through cone point 1 (order 2); a strand that runs into cusp 3 |

### `iiii`   (r = 3, 8 characters, 2 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 6 | x3 x4 | 2 cusps | `iiiiii` | O | a strand that runs into cusp 3; a strand that runs into cusp 4 |
| 1 | x1 x2 x3 x4 | 4 cusps | `oiiii` | O | a strand that runs into cusp 1; a strand that runs into cusp 2; a strand that runs into cusp 3; a strand that runs into cusp 4 |

### `22f`   (r = 2, 4 characters, 2 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 2 | x2 f1 | cone point 2 turns over; 1 funnel | `22f` | O | one strand through cone point 2 (order 2); a strand that runs out through funnel 1 |
| 1 | x1 x2 | cone points 2, 2 turn over | `ff` | B2 | one strand through cone point 1 (order 2); one strand through cone point 2 (order 2) |

### `of`   (r = 2, 4 characters, 1 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 3 | b1 | handle 1: b | `off` | A |  |

### `fff`   (r = 2, 4 characters, 1 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 3 | f2 f3 | 2 funnels | `ffff` | O | a strand that runs out through funnel 2; a strand that runs out through funnel 3 |

### `*442`   (r = 3, 8 characters, 5 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 2 | c1.2 | mirror *442: vertical side 2–4, side 4–4; in-plane axes side 4–2 | `*442` | N | mirror *442: both mirrors at a corner of order 4 keep the top on top: four strands through it |
| 1 | c1.1 | mirror *442: vertical side 2–4, side 4–2; in-plane axes side 4–4 | `*2222` | A |  |
| 2 | c1.1 c1.2 | mirror *442: vertical side 2–4; in-plane axes side 4–4, side 4–2 | `4*2` | A |  |
| 1 | c1.0 c1.2 c1.3 | mirror *442: vertical side 4–4; in-plane axes side 2–4, side 4–2 | `2*22` | A |  |
| 1 | c1.0 c1.1 c1.2 c1.3 | mirror *442: in-plane axes side 2–4, side 4–4, side 4–2 | `442` | A |  |

### `*632`   (r = 2, 4 characters, 3 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 1 | c1.1 c1.2 | mirror *632: vertical side 2–6; in-plane axes side 6–3, side 3–2 | `3*3` | N | side 2–6 of mirror *632 keeps the top on top, so it is a strand, and 3 strands would pass through its corner of order 6 |
| 1 | c1.0 c1.3 | mirror *632: vertical side 6–3, side 3–2; in-plane axes side 2–6 | `*333` | N | side 6–3 of mirror *632 keeps the top on top, so it is a strand, and 3 strands would pass through its corner of order 3; side 6–3 of mirror *632 keeps the top on top, so it is a strand, and 3 strands would pass through its corner of order 6; side 3–2 of mirror *632 keeps the top on top, so it is a strand, and 3 strands would pass through its corner of order 3 |
| 1 | c1.0 c1.1 c1.2 c1.3 | mirror *632: in-plane axes side 2–6, side 6–3, side 3–2 | `632` | A |  |

### `632`   (r = 1, 2 characters, 1 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 1 | x1 x3 | cone points 6, 2 turn over | `333` | N | cone point 1 of order 6 turns the fabric over: 3 strands would pass through it |

### `442`   (r = 2, 4 characters, 2 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 2 | x2 x3 | cone points 4, 2 turn over | `442` | B4 | two strands crossing at cone point 2 (order 4); one strand through cone point 3 (order 2) |
| 1 | x1 x2 | cone points 4, 4 turn over | `2222` | B4 | two strands crossing at cone point 1 (order 4); two strands crossing at cone point 2 (order 4) |

### `*2222`   (r = 4, 16 characters, 5 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 4 | c1.3 | mirror *2222: vertical side 2–2, side 2–2, side 2–2; in-plane axes side 2–2 | `*2222` | A |  |
| 4 | c1.2 c1.3 | mirror *2222: vertical side 2–2, side 2–2; in-plane axes side 2–2, side 2–2 | `2*22` | A |  |
| 2 | c1.1 c1.3 | mirror *2222: vertical side 2–2, side 2–2; in-plane axes side 2–2, side 2–2 | `**` | A |  |
| 4 | c1.1 c1.2 c1.3 | mirror *2222: vertical side 2–2; in-plane axes side 2–2, side 2–2, side 2–2 | `22*` | A |  |
| 1 | c1.0 c1.1 c1.2 c1.3 c1.4 | mirror *2222: in-plane axes side 2–2, side 2–2, side 2–2, side 2–2 | `2222` | A |  |

### `22*`   (r = 3, 8 characters, 5 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 1 | c1.0 | the mirror: an in-plane axis | `2222` | A |  |
| 2 | x2 e1 | cone point 2 turns over; the mirror: vertical; its loop turns over | `22*` | B2 | one strand through cone point 2 (order 2) |
| 1 | x1 x2 | cone points 2, 2 turn over; the mirror: vertical | `**` | B2 | one strand through cone point 1 (order 2); one strand through cone point 2 (order 2) |
| 2 | x2 e1 c1.0 | cone point 2 turns over; the mirror: an in-plane axis; its loop turns over | `22x` | B2 | one strand through cone point 2 (order 2) |
| 1 | x1 x2 c1.0 | cone points 2, 2 turn over; the mirror: an in-plane axis | `xx` | B2 | one strand through cone point 1 (order 2); one strand through cone point 2 (order 2) |

### `2*22`   (r = 3, 8 characters, 5 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 2 | c1.1 | mirror *22: vertical side 2–2; in-plane axes side 2–2 | `22*` | A |  |
| 1 | x1 e1 | cone point 2 turns over; mirror *22: vertical side 2–2, side 2–2; its loop turns over | `*2222` | B2 | one strand through cone point 1 (order 2) |
| 1 | c1.0 c1.1 c1.2 | mirror *22: in-plane axes side 2–2, side 2–2 | `2222` | A |  |
| 2 | x1 e1 c1.1 | cone point 2 turns over; mirror *22: vertical side 2–2; in-plane axes side 2–2; its loop turns over | `*x` | B2 | one strand through cone point 1 (order 2) |
| 1 | x1 e1 c1.0 c1.1 c1.2 | cone point 2 turns over; mirror *22: in-plane axes side 2–2, side 2–2; its loop turns over | `22x` | B2 | one strand through cone point 1 (order 2) |

### `*432`   (r = 2, 4 characters, 3 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 1 | c1.1 c1.2 | mirror *432: vertical side 2–4; in-plane axes side 4–3, side 3–2 | `3*2` | A |  |
| 1 | c1.0 c1.3 | mirror *432: vertical side 4–3, side 3–2; in-plane axes side 2–4 | `*332` | N | side 4–3 of mirror *432 keeps the top on top, so it is a strand, and 3 strands would pass through its corner of order 3; side 3–2 of mirror *432 keeps the top on top, so it is a strand, and 3 strands would pass through its corner of order 3 |
| 1 | c1.0 c1.1 c1.2 c1.3 | mirror *432: in-plane axes side 2–4, side 4–3, side 3–2 | `432` | A |  |

### `*532`   (r = 1, 2 characters, 1 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 1 | c1.0 c1.1 c1.2 c1.3 | mirror *532: in-plane axes side 2–5, side 5–3, side 3–2 | `532` | A |  |

### `332`   (r = 0, 1 characters, 0 types)

Only the trivial character: no symmetry can turn the fabric over.

### `22223`   (r = 3, 8 characters, 2 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 6 | x3 x4 | cone points 2, 2 turn over | `222233` | B2 | one strand through cone point 3 (order 2); one strand through cone point 4 (order 2) |
| 1 | x1 x2 x3 x4 | cone points 2, 2, 2, 2 turn over | `o33` | B2 | one strand through cone point 1 (order 2); one strand through cone point 2 (order 2); one strand through cone point 3 (order 2); one strand through cone point 4 (order 2) |

### `2226`   (r = 3, 8 characters, 3 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 3 | x3 x4 | cone points 2, 6 turn over | `22223` | N | cone point 4 of order 6 turns the fabric over: 3 strands would pass through it |
| 3 | x2 x3 | cone points 2, 2 turn over | `2266` | B2 | one strand through cone point 2 (order 2); one strand through cone point 3 (order 2) |
| 1 | x1 x2 x3 x4 | cone points 2, 2, 2, 6 turn over | `o3` | N | cone point 4 of order 6 turns the fabric over: 3 strands would pass through it |

### `222222`   (r = 5, 32 characters, 3 types)

| characters | generators with ε = −1 | what it does | kernel | weave | why / what it needs |
|---|---|---|---|---|---|
| 15 | x5 x6 | cone points 2, 2 turn over | `22222222` | B2 | one strand through cone point 5 (order 2); one strand through cone point 6 (order 2) |
| 15 | x3 x4 x5 x6 | cone points 2, 2, 2, 2 turn over | `o2222` | B2 | one strand through cone point 3 (order 2); one strand through cone point 4 (order 2); one strand through cone point 5 (order 2); one strand through cone point 6 (order 2) |
| 1 | x1 x2 x3 x4 x5 x6 | cone points 2, 2, 2, 2, 2, 2 turn over | `oo` | B2 | one strand through cone point 1 (order 2); one strand through cone point 2 (order 2); one strand through cone point 3 (order 2); one strand through cone point 4 (order 2); one strand through cone point 5 (order 2); one strand through cone point 6 (order 2) |

## 5. The 80 layer groups as (plane group, character)

| No. | symbol | plane group of the projection | character |
|---|---|---|---|
| 1 | p1 | p1 | ε trivial |
| 2 | p-1 | p2 | c2-p2-1 |
| 3 | p112 | p2 | ε trivial |
| 4 | p11m | p1 | has the mirror z → −z |
| 5 | p11a | p1 | c2-p1-1 |
| 6 | p112/m | p2 | has the mirror z → −z |
| 7 | p112/a | p2 | c2-p2-2 |
| 8 | p211 | pm | c2-pm-1 |
| 9 | p2_111 | pg | c2-pg-1 |
| 10 | c211 | cm | c2-cm-1 |
| 11 | pm11 | pm | ε trivial |
| 12 | pb11 | pg | ε trivial |
| 13 | cm11 | cm | ε trivial |
| 14 | p2/m11 | pmm | c2-pmm-2 |
| 15 | p2_1/m11 | pmg | c2-pmg-2 |
| 16 | p2/b11 | pmg | c2-pmg-3 |
| 17 | p2_1/b11 | pgg | c2-pgg-2 |
| 18 | c2/m11 | cmm | c2-cmm-2 |
| 19 | p222 | pmm | c2-pmm-1 |
| 20 | p2_122 | pmg | c2-pmg-1 |
| 21 | p2_12_12 | pgg | c2-pgg-1 |
| 22 | c222 | cmm | c2-cmm-1 |
| 23 | pmm2 | pmm | ε trivial |
| 24 | pma2 | pmg | ε trivial |
| 25 | pba2 | pgg | ε trivial |
| 26 | cmm2 | cmm | ε trivial |
| 27 | pm2m | pm | has the mirror z → −z |
| 28 | pm2_1b | pm | c2-pm-3 |
| 29 | pb2_1m | pg | has the mirror z → −z |
| 30 | pb2b | pm | c2-pm-4 |
| 31 | pm2a | pm | c2-pm-2 |
| 32 | pm2_1n | cm | c2-cm-2 |
| 33 | pb2_1a | pg | c2-pg-2 |
| 34 | pb2n | cm | c2-cm-3 |
| 35 | cm2m | cm | has the mirror z → −z |
| 36 | cm2e | pm | c2-pm-5 |
| 37 | pmmm | pmm | has the mirror z → −z |
| 38 | pmaa | pmm | c2-pmm-4 |
| 39 | pban | cmm | c2-cmm-5 |
| 40 | pmam | pmg | has the mirror z → −z |
| 41 | pmma | pmm | c2-pmm-3 |
| 42 | pman | cmm | c2-cmm-4 |
| 43 | pbaa | pmg | c2-pmg-5 |
| 44 | pbam | pgg | has the mirror z → −z |
| 45 | pbma | pmg | c2-pmg-4 |
| 46 | pmmn | cmm | c2-cmm-3 |
| 47 | cmmm | cmm | has the mirror z → −z |
| 48 | cmme | pmm | c2-pmm-5 |
| 49 | p4 | p4 | ε trivial |
| 50 | p-4 | p4 | c2-p4-1 |
| 51 | p4/m | p4 | has the mirror z → −z |
| 52 | p4/n | p4 | c2-p4-2 |
| 53 | p422 | p4m | c2-p4m-3 |
| 54 | p42_12 | p4g | c2-p4g-3 |
| 55 | p4mm | p4m | ε trivial |
| 56 | p4bm | p4g | ε trivial |
| 57 | p-42m | p4m | c2-p4m-2 |
| 58 | p-42_1m | p4g | c2-p4g-2 |
| 59 | p-4m2 | p4m | c2-p4m-1 |
| 60 | p-4b2 | p4g | c2-p4g-1 |
| 61 | p4/mmm | p4m | has the mirror z → −z |
| 62 | p4/nbm | p4m | c2-p4m-5 |
| 63 | p4/mbm | p4g | has the mirror z → −z |
| 64 | p4/nmm | p4m | c2-p4m-4 |
| 65 | p3 | p3 | ε trivial |
| 66 | p-3 | p6 | c2-p6-1 |
| 67 | p312 | p3m1 | c2-p3m1-1 |
| 68 | p321 | p31m | c2-p31m-1 |
| 69 | p3m1 | p3m1 | ε trivial |
| 70 | p31m | p31m | ε trivial |
| 71 | p-31m | p6m | c2-p6m-2 |
| 72 | p-3m1 | p6m | c2-p6m-1 |
| 73 | p6 | p6 | ε trivial |
| 74 | p-6 | p3 | has the mirror z → −z |
| 75 | p6/m | p6 | has the mirror z → −z |
| 76 | p622 | p6m | c2-p6m-3 |
| 77 | p6mm | p6m | ε trivial |
| 78 | p-6m2 | p3m1 | has the mirror z → −z |
| 79 | p-62m | p31m | has the mirror z → −z |
| 80 | p6/mmm | p6m | has the mirror z → −z |
