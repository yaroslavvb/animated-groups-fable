# Every sidedness character of every plane group, and its layer group (written by dictionary.py)

For each plane group G: its classes of centres, mirrors and glide axes (coordinates of International Tables vol. A; for the last five groups the cell has a, b at 120 degrees) and a basis of its translations. Each row is one character eps: G -> {+1, -1}: its sign on each class, and the layer group {(g, eps(g))} (number and symbol of International Tables vol. E). Rows with the same layer group are carried to one another by an affine map. "turns" = some translation turns the fabric over; "chiral" = eps is det, every symmetry is a proper motion of space.

## `o` = p1 (plane group 1): 4 characters, 1 black-white layer groups

- **t1**: translation (1, 0)
- **t2**: translation (0, 1)

| t1 | t2 | layer group | kernel of eps | | an alternating weave in general position |
|---|---|---|---|---|---|
| + | + | 1 p1 | `o` p1 | one-sided | not excluded |
| + | − | 5 p11a | `o` p1 | turns | not excluded |
| − | + | 5 p11a | `o` p1 | turns | not excluded |
| − | − | 5 p11a | `o` p1 | turns | not excluded |

## `2222` = p2 (plane group 2): 8 characters, 2 black-white layer groups

- **c1**: 2-fold centre at (0, 0) (1 per cell)
- **c2**: 2-fold centre at (0, 1/2) (1 per cell)
- **c3**: 2-fold centre at (1/2, 0) (1 per cell)
- **c4**: 2-fold centre at (1/2, 1/2) (1 per cell)
- **t5**: translation (1, 0)
- **t6**: translation (0, 1)

| c1 | c2 | c3 | c4 | t5 | t6 | layer group | kernel of eps | | an alternating weave in general position |
|---|---|---|---|---|---|---|---|---|---|
| + | + | + | + | + | + | 3 p112 | `2222` p2 | one-sided | not excluded |
| − | − | − | − | + | + | 2 p-1 | `o` p1 |  | not excluded |
| + | + | − | − | − | + | 7 p112/a | `2222` p2 | turns | not excluded |
| + | − | + | − | + | − | 7 p112/a | `2222` p2 | turns | not excluded |
| + | − | − | + | − | − | 7 p112/a | `2222` p2 | turns | not excluded |
| − | + | + | − | − | − | 7 p112/a | `2222` p2 | turns | not excluded |
| − | + | − | + | + | − | 7 p112/a | `2222` p2 | turns | not excluded |
| − | − | + | + | − | + | 7 p112/a | `2222` p2 | turns | not excluded |

## `**` = pm (plane group 3): 8 characters, 5 black-white layer groups

- **m1**: mirror along (0, 1) through (0, 0)
- **m2**: mirror along (0, 1) through (1/2, 0)
- **t3**: translation (1, 0)
- **t4**: translation (0, 1)

| m1 | m2 | t3 | t4 | layer group | kernel of eps | | an alternating weave in general position |
|---|---|---|---|---|---|---|---|
| + | + | + | + | 11 pm11 | `**` pm | one-sided | not excluded |
| − | − | + | + | 8 p211 | `o` p1 | chiral | not excluded |
| + | + | + | − | 28 pm2_1b | `**` pm | turns | not excluded |
| − | − | + | − | 30 pb2b | `xx` pg | turns | not excluded |
| + | − | − | + | 31 pm2a | `**` pm | turns | not excluded |
| − | + | − | + | 31 pm2a | `**` pm | turns | not excluded |
| + | − | − | − | 36 cm2e | `*x` cm | turns | not excluded |
| − | + | − | − | 36 cm2e | `*x` cm | turns | not excluded |

## `xx` = pg (plane group 4): 4 characters, 2 black-white layer groups

- **g1**: glide (0, -1/2), axis through (0, 0)
- **g2**: glide (0, -1/2), axis through (1/2, 0)
- **t3**: translation (1, 0)
- **t4**: translation (0, 1)

| g1 | g2 | t3 | t4 | layer group | kernel of eps | | an alternating weave in general position |
|---|---|---|---|---|---|---|---|
| + | + | + | + | 12 pb11 | `xx` pg | one-sided | not excluded |
| − | − | + | + | 9 p2_111 | `o` p1 | chiral | not excluded |
| + | − | − | + | 33 pb2_1a | `xx` pg | turns | not excluded |
| − | + | − | + | 33 pb2_1a | `xx` pg | turns | not excluded |

## `*x` = cm (plane group 5): 4 characters, 3 black-white layer groups

- **m1**: mirror along (0, 1) through (0, 0)
- **g2**: glide (0, -1/2), axis through (3/4, 0)
- **t3**: translation (1/2, 1/2)
- **t4**: translation (-1/2, 1/2)

| m1 | g2 | t3 | t4 | layer group | kernel of eps | | an alternating weave in general position |
|---|---|---|---|---|---|---|---|
| + | + | + | + | 13 cm11 | `*x` cm | one-sided | not excluded |
| − | − | + | + | 10 c211 | `o` p1 | chiral | not excluded |
| + | − | − | − | 32 pm2_1n | `**` pm | turns | not excluded |
| − | + | − | − | 34 pb2n | `xx` pg | turns | not excluded |

## `*2222` = p2mm (plane group 6): 16 characters, 5 black-white layer groups

- **c1**: 2-fold centre at (0, 0) (1 per cell)
- **c2**: 2-fold centre at (0, 1/2) (1 per cell)
- **c3**: 2-fold centre at (1/2, 0) (1 per cell)
- **c4**: 2-fold centre at (1/2, 1/2) (1 per cell)
- **m5**: mirror along (0, 1) through (0, 0)
- **m6**: mirror along (0, 1) through (1/2, 0)
- **m7**: mirror along (1, 0) through (0, 0)
- **m8**: mirror along (1, 0) through (0, 1/2)
- **t9**: translation (1, 0)
- **t10**: translation (0, 1)

| c1 | c2 | c3 | c4 | m5 | m6 | m7 | m8 | t9 | t10 | layer group | kernel of eps | | an alternating weave in general position |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| + | + | + | + | + | + | + | + | + | + | 23 pmm2 | `*2222` p2mm | one-sided | not excluded |
| − | − | − | − | + | + | − | − | + | + | 14 p2/m11 | `**` pm |  | not excluded |
| − | − | − | − | − | − | + | + | + | + | 14 p2/m11 | `**` pm |  | not excluded |
| + | + | + | + | − | − | − | − | + | + | 19 p222 | `2222` p2 | chiral | not excluded |
| + | + | − | − | − | + | − | − | − | + | 38 pmaa | `22*` p2mg | turns | not excluded |
| + | − | + | − | − | − | − | + | + | − | 38 pmaa | `22*` p2mg | turns | not excluded |
| − | + | − | + | − | − | + | − | + | − | 38 pmaa | `22*` p2mg | turns | not excluded |
| − | − | + | + | + | − | − | − | − | + | 38 pmaa | `22*` p2mg | turns | not excluded |
| + | + | − | − | + | − | + | + | − | + | 41 pmma | `*2222` p2mm | turns | not excluded |
| + | − | + | − | + | + | + | − | + | − | 41 pmma | `*2222` p2mm | turns | not excluded |
| − | + | − | + | + | + | − | + | + | − | 41 pmma | `*2222` p2mm | turns | not excluded |
| − | − | + | + | − | + | + | + | − | + | 41 pmma | `*2222` p2mm | turns | not excluded |
| + | − | − | + | + | − | + | − | − | − | 48 cmme | `2*22` c2mm | turns | not excluded |
| + | − | − | + | − | + | − | + | − | − | 48 cmme | `2*22` c2mm | turns | not excluded |
| − | + | + | − | + | − | − | + | − | − | 48 cmme | `2*22` c2mm | turns | not excluded |
| − | + | + | − | − | + | + | − | − | − | 48 cmme | `2*22` c2mm | turns | not excluded |

## `22*` = p2mg (plane group 7): 8 characters, 5 black-white layer groups

- **c1**: 2-fold centre at (0, 0) (2 per cell)
- **c2**: 2-fold centre at (0, 1/2) (2 per cell)
- **m3**: mirror along (0, 1) through (3/4, 0)
- **g4**: glide (-1/2, 0), axis through (0, 0)
- **g5**: glide (-1/2, 0), axis through (0, 1/2)
- **t6**: translation (1, 0)
- **t7**: translation (0, 1)

| c1 | c2 | m3 | g4 | g5 | t6 | t7 | layer group | kernel of eps | | an alternating weave in general position |
|---|---|---|---|---|---|---|---|---|---|---|
| + | + | + | + | + | + | + | 24 pma2 | `22*` p2mg | one-sided | not excluded |
| − | − | + | − | − | + | + | 15 p2_1/m11 | `**` pm |  | not excluded |
| − | − | − | + | + | + | + | 16 p2/b11 | `xx` pg |  | not excluded |
| + | + | − | − | − | + | + | 20 p2_122 | `2222` p2 | chiral | not excluded |
| + | − | − | − | + | + | − | 43 pbaa | `22x` p2gg | turns | not excluded |
| − | + | − | + | − | + | − | 43 pbaa | `22x` p2gg | turns | not excluded |
| + | − | + | + | − | + | − | 45 pbma | `22*` p2mg | turns | not excluded |
| − | + | + | − | + | + | − | 45 pbma | `22*` p2mg | turns | not excluded |

## `22x` = p2gg (plane group 8): 4 characters, 2 black-white layer groups

- **c1**: 2-fold centre at (0, 0) (2 per cell)
- **c2**: 2-fold centre at (0, 1/2) (2 per cell)
- **g3**: glide (0, -1/2), axis through (3/4, 0)
- **g4**: glide (-1/2, 0), axis through (0, 1/4)
- **t5**: translation (1, 0)
- **t6**: translation (0, 1)

| c1 | c2 | g3 | g4 | t5 | t6 | layer group | kernel of eps | | an alternating weave in general position |
|---|---|---|---|---|---|---|---|---|---|
| + | + | + | + | + | + | 25 pba2 | `22x` p2gg | one-sided | not excluded |
| − | − | + | − | + | + | 17 p2_1/b11 | `xx` pg |  | not excluded |
| − | − | − | + | + | + | 17 p2_1/b11 | `xx` pg |  | not excluded |
| + | + | − | − | + | + | 21 p2_12_12 | `2222` p2 | chiral | not excluded |

## `2*22` = c2mm (plane group 9): 8 characters, 5 black-white layer groups

- **c1**: 2-fold centre at (0, 0) (1 per cell)
- **c2**: 2-fold centre at (0, 1/2) (1 per cell)
- **c3**: 2-fold centre at (1/4, 1/4) (2 per cell)
- **m4**: mirror along (0, 1) through (0, 0)
- **m5**: mirror along (1, 0) through (0, 0)
- **g6**: glide (0, -1/2), axis through (3/4, 0)
- **g7**: glide (-1/2, 0), axis through (0, 1/4)
- **t8**: translation (1/2, 1/2)
- **t9**: translation (-1/2, 1/2)

| c1 | c2 | c3 | m4 | m5 | g6 | g7 | t8 | t9 | layer group | kernel of eps | | an alternating weave in general position |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| + | + | + | + | + | + | + | + | + | 26 cmm2 | `2*22` c2mm | one-sided | not excluded |
| − | − | − | + | − | + | − | + | + | 18 c2/m11 | `*x` cm |  | not excluded |
| − | − | − | − | + | − | + | + | + | 18 c2/m11 | `*x` cm |  | not excluded |
| + | + | + | − | − | − | − | + | + | 22 c222 | `2222` p2 | chiral | not excluded |
| + | + | − | − | − | + | + | − | − | 39 pban | `22x` p2gg | turns | not excluded |
| − | − | + | + | − | − | + | − | − | 42 pman | `22*` p2mg | turns | not excluded |
| − | − | + | − | + | + | − | − | − | 42 pman | `22*` p2mg | turns | not excluded |
| + | + | − | + | + | − | − | − | − | 46 pmmn | `*2222` p2mm | turns | not excluded |

## `442` = p4 (plane group 10): 4 characters, 2 black-white layer groups

- **c1**: 4-fold centre at (0, 0) (1 per cell)
- **c2**: 4-fold centre at (1/2, 1/2) (1 per cell)
- **c3**: 2-fold centre at (0, 1/2) (2 per cell)
- **t4**: translation (1, 0)
- **t5**: translation (0, 1)

| c1 | c2 | c3 | t4 | t5 | layer group | kernel of eps | | an alternating weave in general position |
|---|---|---|---|---|---|---|---|---|
| + | + | + | + | + | 49 p4 | `442` p4 | one-sided | not excluded |
| − | − | + | + | + | 50 p-4 | `2222` p2 |  | not excluded |
| + | − | − | − | − | 52 p4/n | `442` p4 | turns | not excluded |
| − | + | − | − | − | 52 p4/n | `442` p4 | turns | not excluded |

## `*442` = p4mm (plane group 11): 8 characters, 5 black-white layer groups

- **c1**: 4-fold centre at (0, 0) (1 per cell)
- **c2**: 4-fold centre at (1/2, 1/2) (1 per cell)
- **c3**: 2-fold centre at (0, 1/2) (2 per cell)
- **m4**: mirror along (0, 1) through (0, 0)
- **m5**: mirror along (0, 1) through (1/2, 0)
- **m6**: mirror along (1, -1) through (0, 0)
- **g7**: glide (-1/2, 1/2), axis through (1/4, 1/4)
- **t8**: translation (0, 1)
- **t9**: translation (-1, 0)

| c1 | c2 | c3 | m4 | m5 | m6 | g7 | t8 | t9 | layer group | kernel of eps | | an alternating weave in general position |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| + | + | + | + | + | + | + | + | + | 55 p4mm | `*442` p4mm | one-sided | excluded: both classes of mirrors through a 4-fold centre would be strands |
| + | + | + | − | − | − | − | + | + | 53 p422 | `442` p4 | chiral | not excluded |
| − | − | + | − | − | + | + | + | + | 57 p-42m | `2*22` c2mm |  | not excluded |
| − | − | + | + | + | − | − | + | + | 59 p-4m2 | `*2222` p2mm |  | not excluded |
| + | − | − | − | + | − | + | − | − | 62 p4/nbm | `4*2` p4gm | turns | not excluded |
| − | + | − | + | − | − | + | − | − | 62 p4/nbm | `4*2` p4gm | turns | not excluded |
| + | − | − | + | − | + | − | − | − | 64 p4/nmm | `*442` p4mm | turns | excluded: both classes of mirrors through a 4-fold centre would be strands |
| − | + | − | − | + | + | − | − | − | 64 p4/nmm | `*442` p4mm | turns | excluded: both classes of mirrors through a 4-fold centre would be strands |

## `4*2` = p4gm (plane group 12): 4 characters, 3 black-white layer groups

- **c1**: 4-fold centre at (0, 0) (2 per cell)
- **c2**: 2-fold centre at (0, 1/2) (2 per cell)
- **m3**: mirror along (1, -1) through (1/4, 1/4)
- **g4**: glide (0, -1/2), axis through (3/4, 0)
- **g5**: glide (-1/2, 1/2), axis through (0, 0)
- **t6**: translation (0, 1)
- **t7**: translation (-1, 0)

| c1 | c2 | m3 | g4 | g5 | t6 | t7 | layer group | kernel of eps | | an alternating weave in general position |
|---|---|---|---|---|---|---|---|---|---|---|
| + | + | + | + | + | + | + | 56 p4bm | `4*2` p4gm | one-sided | not excluded |
| + | + | − | − | − | + | + | 54 p42_12 | `442` p4 | chiral | not excluded |
| − | + | + | − | + | + | + | 58 p-42_1m | `2*22` c2mm |  | not excluded |
| − | + | − | + | − | + | + | 60 p-4b2 | `22x` p2gg |  | not excluded |

## `333` = p3 (plane group 13): 1 characters, 0 black-white layer groups

- **c1**: 3-fold centre at (0, 0) (1 per cell)
- **c2**: 3-fold centre at (1/3, 2/3) (1 per cell)
- **c3**: 3-fold centre at (2/3, 1/3) (1 per cell)
- **t4**: translation (1, 0)
- **t5**: translation (0, 1)

| c1 | c2 | c3 | t4 | t5 | layer group | kernel of eps | | an alternating weave in general position |
|---|---|---|---|---|---|---|---|---|
| + | + | + | + | + | 65 p3 | `333` p3 | one-sided | not excluded |

## `*333` = p3m1 (plane group 14): 2 characters, 1 black-white layer groups

- **c1**: 3-fold centre at (0, 0) (1 per cell)
- **c2**: 3-fold centre at (1/3, 2/3) (1 per cell)
- **c3**: 3-fold centre at (2/3, 1/3) (1 per cell)
- **m4**: mirror along (1, -1) through (0, 0)
- **g5**: glide (-1/2, 1/2), axis through (1/4, 1/4)
- **t6**: translation (1, 1)
- **t7**: translation (0, 1)

| c1 | c2 | c3 | m4 | g5 | t6 | t7 | layer group | kernel of eps | | an alternating weave in general position |
|---|---|---|---|---|---|---|---|---|---|---|
| + | + | + | + | + | + | + | 69 p3m1 | `*333` p3m1 | one-sided | excluded: a mirror through a 3- or 6-fold centre would be a strand |
| + | + | + | − | − | + | + | 67 p312 | `333` p3 | chiral | not excluded |

## `3*3` = p31m (plane group 15): 2 characters, 1 black-white layer groups

- **c1**: 3-fold centre at (0, 0) (1 per cell)
- **c2**: 3-fold centre at (1/3, 2/3) (2 per cell)
- **m3**: mirror along (0, 1) through (0, 0)
- **g4**: glide (0, -1/2), axis through (1/2, 3/4)
- **t5**: translation (1, 1)
- **t6**: translation (0, 1)

| c1 | c2 | m3 | g4 | t5 | t6 | layer group | kernel of eps | | an alternating weave in general position |
|---|---|---|---|---|---|---|---|---|---|
| + | + | + | + | + | + | 70 p31m | `3*3` p31m | one-sided | excluded: a mirror through a 3- or 6-fold centre would be a strand |
| + | + | − | − | + | + | 68 p321 | `333` p3 | chiral | not excluded |

## `632` = p6 (plane group 16): 2 characters, 1 black-white layer groups

- **c1**: 6-fold centre at (0, 0) (1 per cell)
- **c2**: 3-fold centre at (1/3, 2/3) (2 per cell)
- **c3**: 2-fold centre at (0, 1/2) (3 per cell)
- **t4**: translation (1, 1)
- **t5**: translation (0, 1)

| c1 | c2 | c3 | t4 | t5 | layer group | kernel of eps | | an alternating weave in general position |
|---|---|---|---|---|---|---|---|---|
| + | + | + | + | + | 73 p6 | `632` p6 | one-sided | not excluded |
| − | + | − | + | + | 66 p-3 | `333` p3 |  | excluded: a 6-fold centre would turn the fabric over |

## `*632` = p6mm (plane group 17): 4 characters, 3 black-white layer groups

- **c1**: 6-fold centre at (0, 0) (1 per cell)
- **c2**: 3-fold centre at (1/3, 2/3) (2 per cell)
- **c3**: 2-fold centre at (0, 1/2) (3 per cell)
- **m4**: mirror along (0, 1) through (0, 0)
- **m5**: mirror along (1, -1) through (0, 0)
- **g6**: glide (0, -1/2), axis through (1/2, 3/4)
- **g7**: glide (-1/2, 1/2), axis through (1/4, 1/4)
- **t8**: translation (1, 1)
- **t9**: translation (0, 1)

| c1 | c2 | c3 | m4 | m5 | g6 | g7 | t8 | t9 | layer group | kernel of eps | | an alternating weave in general position |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| + | + | + | + | + | + | + | + | + | 77 p6mm | `*632` p6mm | one-sided | excluded: a mirror through a 3- or 6-fold centre would be a strand |
| − | + | − | + | − | + | − | + | + | 71 p-31m | `3*3` p31m |  | excluded: a 6-fold centre would turn the fabric over; a mirror through a 3- or 6-fold centre would be a strand |
| − | + | − | − | + | − | + | + | + | 72 p-3m1 | `*333` p3m1 |  | excluded: a 6-fold centre would turn the fabric over; a mirror through a 3- or 6-fold centre would be a strand |
| + | + | + | − | − | − | − | + | + | 76 p622 | `632` p6 | chiral | not excluded |
