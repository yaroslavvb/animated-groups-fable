# Eleven fabrics: symmetry groups by brute force (written by weaves.py)

### Plain weave (over one, under one)

- shadow: square grid; period (2, 0) x (0, 2), 4 crossings in it; alternating (0 of 8 neighbours along a strand agree)
- 32 candidates tested, of which 32 carry the shadow to itself; 32 symmetries of the fabric modulo the period: 16 keep the sides, 16 turn the fabric over
- plane group G: `*442` = p4mm (No. 11); translations of G: (1, 0), (0, 1) with eps = -1, -1
- layer group: **p4/nbm, No. 62**; its tabulated general positions become the fabric's symmetries with a = (-1, -1), b = (1, -1), origin (-1/2, -1)
- the symmetries that keep the sides (the kernel of eps, the group of the flat picture): `4*2` = p4gm
- eps = det * kappa on 128 of the 128 symmetries modulo twice the period; not chiral: some symmetry is improper in space

| feature of G | where | what the strands do there | per cell of G | eps | det·kappa | in space |
|---|---|---|---|---|---|---|
| centre of order 4 | (0, 0) | at a crossing | 1 | -1 | -1 | bar 4 (4-fold rotoinversion) |
| centre of order 4 | (1/2, 1/2) | inside a face | 1 | +1 | +1 | 4-fold axis across the layer |
| centre of order 2 | (0, 1/2) | on one strand, between two crossings | 2 | -1 | -1 | centre of inversion (bar 1) |
| mirror | through (2, 0) along (0, 1) | along a strand (warp) |  | +1 | +1 | mirror plane across the layer |
| mirror | through (3/2, 0) along (0, 1) | parallel to the warp strands, between two of them, through no crossing |  | -1 | -1 | 2-fold axis in the layer |
| mirror | through (2, 2) along (1, -1) | bisecting the strands, through crossings |  | -1 | -1 | 2-fold axis in the layer |
| glide axis (no mirror on it) | through (9/4, 9/4), glide (-1/2, 1/2) | bisecting the strands, through no crossing |  | +1 | +1 | glide plane across the layer |
| translation | (1, 0) |  |  | -1 | -1 | glide in the layer's own plane |
| translation | (0, 1) |  |  | -1 | -1 | glide in the layer's own plane |

### 2/2 twill

- shadow: square grid; period (4, 0) x (0, 4), 16 crossings in it; not alternating (16 of 32 neighbours along a strand are both over or both under)
- 128 candidates tested, of which 128 carry the shadow to itself; 32 symmetries of the fabric modulo the period: 16 keep the sides, 16 turn the fabric over
- plane group G: `22*` = p2mg (No. 7); translations of G: (1, 1), (-1, 1) with eps = +1, -1
- layer group: **pbaa, No. 43**; its tabulated general positions become the fabric's symmetries with a = (2, -2), b = (-1, -1), origin (0, -3/2)
- the symmetries that keep the sides (the kernel of eps, the group of the flat picture): `22x` = p2gg
- eps = det * kappa on 64 of the 128 symmetries modulo twice the period; not chiral: some symmetry is improper in space

| feature of G | where | what the strands do there | per cell of G | eps | det·kappa | in space |
|---|---|---|---|---|---|---|
| centre of order 2 | (0, 1/2) | on one strand, between two crossings | 2 | -1 | -1 | centre of inversion (bar 1) |
| centre of order 2 | (0, 3/2) | on one strand, between two crossings | 2 | +1 | -1 | 2-fold axis across the layer |
| mirror | through (4, 4) along (1, -1) | bisecting the strands, through crossings |  | -1 | -1 | 2-fold axis in the layer |
| glide axis (no mirror on it) | through (7/4, -7/4), glide (-1/2, -1/2) | bisecting the strands, through no crossing |  | +1 | +1 | glide plane across the layer |
| glide axis (no mirror on it) | through (5/4, -5/4), glide (-1/2, -1/2) | bisecting the strands, through no crossing |  | -1 | +1 | 2_1 screw axis in the layer |
| translation | (1, 1) |  |  | +1 | +1 | translation |
| translation | (-1, 1) |  |  | -1 | +1 | glide in the layer's own plane |

### 3/1 twill

- shadow: square grid; period (4, 0) x (0, 4), 16 crossings in it; not alternating (16 of 32 neighbours along a strand are both over or both under)
- 128 candidates tested, of which 128 carry the shadow to itself; 16 symmetries of the fabric modulo the period: 8 keep the sides, 8 turn the fabric over
- plane group G: `*2222` = p2mm (No. 6); translations of G: (1, 1), (-2, 2) with eps = +1, +1
- layer group: **p222, No. 19**; its tabulated general positions become the fabric's symmetries with a = (-1, -1), b = (2, -2), origin (1/2, -5/2)
- the symmetries that keep the sides (the kernel of eps, the group of the flat picture): `2222` = p2
- eps = det * kappa on 64 of the 64 symmetries modulo twice the period; chiral: eps = det, every symmetry is a proper motion of space

| feature of G | where | what the strands do there | per cell of G | eps | det·kappa | in space |
|---|---|---|---|---|---|---|
| centre of order 2 | (0, 1) | at a crossing | 1 | +1 | +1 | 2-fold axis across the layer |
| centre of order 2 | (0, 3) | at a crossing | 1 | +1 | +1 | 2-fold axis across the layer |
| centre of order 2 | (1/2, 3/2) | inside a face | 1 | +1 | +1 | 2-fold axis across the layer |
| centre of order 2 | (1/2, 7/2) | inside a face | 1 | +1 | +1 | 2-fold axis across the layer |
| mirror | through (4, 4) along (1, -1) | bisecting the strands, through crossings |  | -1 | -1 | 2-fold axis in the layer |
| mirror | through (9/2, 9/2) along (1, -1) | bisecting the strands, through crossings |  | -1 | -1 | 2-fold axis in the layer |
| mirror | through (3/2, -3/2) along (1, 1) | bisecting the strands, through crossings |  | -1 | -1 | 2-fold axis in the layer |
| mirror | through (1/2, -1/2) along (1, 1) | bisecting the strands, through crossings |  | -1 | -1 | 2-fold axis in the layer |
| translation | (1, 1) |  |  | +1 | +1 | translation |
| translation | (-2, 2) |  |  | +1 | +1 | translation |

### 5-end satin (5, 2)

- shadow: square grid; period (5, 0) x (0, 5), 25 crossings in it; not alternating (30 of 50 neighbours along a strand are both over or both under)
- 200 candidates tested, of which 200 carry the shadow to itself; 20 symmetries of the fabric modulo the period: 10 keep the sides, 10 turn the fabric over
- plane group G: `442` = p4 (No. 10); translations of G: (1, 2), (-2, 1) with eps = +1, +1
- layer group: **p-4, No. 50**; its tabulated general positions become the fabric's symmetries with a = (-1, -2), b = (2, -1), origin (1, -3)
- the symmetries that keep the sides (the kernel of eps, the group of the flat picture): `2222` = p2
- eps = det * kappa on 40 of the 80 symmetries modulo twice the period; not chiral: some symmetry is improper in space

| feature of G | where | what the strands do there | per cell of G | eps | det·kappa | in space |
|---|---|---|---|---|---|---|
| centre of order 4 | (0, 0) | at a crossing | 1 | -1 | -1 | bar 4 (4-fold rotoinversion) |
| centre of order 4 | (1/2, 7/2) | inside a face | 1 | -1 | +1 | bar 4 (4-fold rotoinversion) |
| centre of order 2 | (0, 5/2) | on one strand, between two crossings | 2 | +1 | -1 | 2-fold axis across the layer |
| translation | (1, 2) |  |  | +1 | -1 | translation |
| translation | (-2, 1) |  |  | +1 | -1 | translation |

### Basket weave (2 over 2 in pairs)

- shadow: square grid; period (4, 0) x (0, 4), 16 crossings in it; not alternating (16 of 32 neighbours along a strand are both over or both under)
- 128 candidates tested, of which 128 carry the shadow to itself; 32 symmetries of the fabric modulo the period: 16 keep the sides, 16 turn the fabric over
- plane group G: `*442` = p4mm (No. 11); translations of G: (2, 0), (0, 2) with eps = -1, -1
- layer group: **p4/nbm, No. 62**; its tabulated general positions become the fabric's symmetries with a = (-2, -2), b = (2, -2), origin (-1/2, -3/2)
- the symmetries that keep the sides (the kernel of eps, the group of the flat picture): `4*2` = p4gm
- eps = det * kappa on 64 of the 128 symmetries modulo twice the period; not chiral: some symmetry is improper in space

| feature of G | where | what the strands do there | per cell of G | eps | det·kappa | in space |
|---|---|---|---|---|---|---|
| centre of order 4 | (1/2, 1/2) | inside a face | 1 | -1 | +1 | bar 4 (4-fold rotoinversion) |
| centre of order 4 | (3/2, 3/2) | inside a face | 1 | +1 | +1 | 4-fold axis across the layer |
| centre of order 2 | (1/2, 3/2) | inside a face | 2 | -1 | +1 | centre of inversion (bar 1) |
| mirror | through (7/2, 0) along (0, 1) | parallel to the warp strands, between two of them, through no crossing |  | -1 | -1 | 2-fold axis in the layer |
| mirror | through (5/2, 0) along (0, 1) | parallel to the warp strands, between two of them, through no crossing |  | +1 | -1 | mirror plane across the layer |
| mirror | through (9/2, 9/2) along (1, -1) | bisecting the strands, through crossings |  | -1 | -1 | 2-fold axis in the layer |
| glide axis (no mirror on it) | through (4, 4), glide (-1, 1) | bisecting the strands, through crossings |  | +1 | -1 | glide plane across the layer |
| translation | (2, 0) |  |  | -1 | +1 | glide in the layer's own plane |
| translation | (0, 2) |  |  | -1 | +1 | glide in the layer's own plane |

### Triaxial (kagome) weave

- shadow: kagome arrangement; period (1, 0) x (0, 1), 3 crossings in it; alternating (0 of 6 neighbours along a strand agree)
- 36 candidates tested, of which 12 carry the shadow to itself; 12 symmetries of the fabric modulo the period: 6 keep the sides, 6 turn the fabric over
- plane group G: `*632` = p6mm (No. 17); translations of G: (1, 0), (0, 1) with eps = +1, +1
- layer group: **p622, No. 76**; its tabulated general positions become the fabric's symmetries with a = (-1, 0), b = (0, 1), origin (-2, 0)
- the symmetries that keep the sides (the kernel of eps, the group of the flat picture): `632` = p6
- eps = det * kappa on 48 of the 48 symmetries modulo twice the period; chiral: eps = det, every symmetry is a proper motion of space

| feature of G | where | what the strands do there | per cell of G | eps | det·kappa | in space |
|---|---|---|---|---|---|---|
| centre of order 6 | (0, 0) | inside a face | 1 | +1 | +1 | 6-fold axis across the layer |
| centre of order 3 | (1/3, 1/3) | inside a face | 2 | +1 | +1 | 3-fold axis across the layer |
| centre of order 2 | (0, 1/2) | at a crossing | 3 | +1 | +1 | 2-fold axis across the layer |
| mirror | through (1, -1/2) along (0, 1) | parallel to the 60 deg strands, between two of them, through crossings |  | -1 | -1 | 2-fold axis in the layer |
| mirror | through (3/2, 0) along (1, -2) | at right angles to the 0 deg strands, through crossings |  | -1 | -1 | 2-fold axis in the layer |
| glide axis (no mirror on it) | through (1/2, -1/4), glide (0, -1/2) | along a strand (60 deg) |  | -1 | -1 | 2_1 screw axis in the layer |
| glide axis (no mirror on it) | through (5/4, 0), glide (-1/2, 1) | at right angles to the 0 deg strands, through crossings |  | -1 | -1 | 2_1 screw axis in the layer |
| translation | (1, 0) |  |  | +1 | +1 | translation |
| translation | (0, 1) |  |  | +1 | +1 | translation |

### Plain weave on a rectangular grid

- shadow: rectangular grid (spacings 1 and 2); period (2, 0) x (0, 4), 4 crossings in it; alternating (0 of 8 neighbours along a strand agree)
- 32 candidates tested, of which 16 carry the shadow to itself; 16 symmetries of the fabric modulo the period: 8 keep the sides, 8 turn the fabric over
- plane group G: `*2222` = p2mm (No. 6); translations of G: (1, 0), (0, 2) with eps = -1, -1
- layer group: **cmme, No. 48**; its tabulated general positions become the fabric's symmetries with a = (2, 0), b = (0, -4), origin (3, 3)
- the symmetries that keep the sides (the kernel of eps, the group of the flat picture): `2*22` = c2mm
- eps = det * kappa on 64 of the 64 symmetries modulo twice the period; not chiral: some symmetry is improper in space

| feature of G | where | what the strands do there | per cell of G | eps | det·kappa | in space |
|---|---|---|---|---|---|---|
| centre of order 2 | (0, 0) | at a crossing | 1 | +1 | +1 | 2-fold axis across the layer |
| centre of order 2 | (0, 1) | on one strand, between two crossings | 1 | -1 | -1 | centre of inversion (bar 1) |
| centre of order 2 | (1/2, 0) | on one strand, between two crossings | 1 | -1 | -1 | centre of inversion (bar 1) |
| centre of order 2 | (1/2, 1) | inside a face | 1 | +1 | +1 | 2-fold axis across the layer |
| mirror | through (2, 0) along (0, 1) | along a strand (warp) |  | +1 | +1 | mirror plane across the layer |
| mirror | through (3/2, 0) along (0, 1) | parallel to the warp strands, between two of them, through no crossing |  | -1 | -1 | 2-fold axis in the layer |
| mirror | through (0, 4) along (1, 0) | along a strand (weft) |  | +1 | +1 | mirror plane across the layer |
| mirror | through (0, 5) along (1, 0) | parallel to the weft strands, between two of them, through no crossing |  | -1 | -1 | 2-fold axis in the layer |
| translation | (1, 0) |  |  | -1 | -1 | glide in the layer's own plane |
| translation | (0, 2) |  |  | -1 | -1 | glide in the layer's own plane |

### Plain weave on a rhombic grid

- shadow: rhombic grid (strands at 60 degrees); period (2, 0) x (0, 2), 4 crossings in it; alternating (0 of 8 neighbours along a strand agree)
- 16 candidates tested, of which 16 carry the shadow to itself; 16 symmetries of the fabric modulo the period: 8 keep the sides, 8 turn the fabric over
- plane group G: `2*22` = c2mm (No. 9); translations of G: (1, 0), (0, 1) with eps = -1, -1
- layer group: **pban, No. 39**; its tabulated general positions become the fabric's symmetries with a = (1, -1), b = (1, 1), origin (3/2, 0)
- the symmetries that keep the sides (the kernel of eps, the group of the flat picture): `22x` = p2gg
- eps = det * kappa on 64 of the 64 symmetries modulo twice the period; not chiral: some symmetry is improper in space

| feature of G | where | what the strands do there | per cell of G | eps | det·kappa | in space |
|---|---|---|---|---|---|---|
| centre of order 2 | (0, 0) | at a crossing | 1 | +1 | +1 | 2-fold axis across the layer |
| centre of order 2 | (0, 1/2) | on one strand, between two crossings | 2 | -1 | -1 | centre of inversion (bar 1) |
| centre of order 2 | (1/2, 1/2) | inside a face | 1 | +1 | +1 | 2-fold axis across the layer |
| mirror | through (2, 2) along (1, -1) | bisecting the strands, through crossings |  | -1 | -1 | 2-fold axis in the layer |
| mirror | through (0, 0) along (1, 1) | bisecting the strands, through crossings |  | -1 | -1 | 2-fold axis in the layer |
| glide axis (no mirror on it) | through (9/4, 9/4), glide (-1/2, 1/2) | bisecting the strands, through no crossing |  | +1 | +1 | glide plane across the layer |
| glide axis (no mirror on it) | through (-1/4, 1/4), glide (-1/2, -1/2) | bisecting the strands, through no crossing |  | +1 | +1 | glide plane across the layer |
| translation | (1, 0) |  |  | -1 | -1 | glide in the layer's own plane |
| translation | (0, 1) |  |  | -1 | -1 | glide in the layer's own plane |

### 2/1 twill

- shadow: square grid; period (3, 0) x (0, 3), 9 crossings in it; not alternating (6 of 18 neighbours along a strand are both over or both under)
- 72 candidates tested, of which 72 carry the shadow to itself; 12 symmetries of the fabric modulo the period: 6 keep the sides, 6 turn the fabric over
- plane group G: `2*22` = c2mm (No. 9); translations of G: (1, 1), (-2, 1) with eps = +1, +1
- layer group: **c222, No. 22**; its tabulated general positions become the fabric's symmetries with a = (3, -3), b = (-1, -1), origin (1/2, -3/2)
- the symmetries that keep the sides (the kernel of eps, the group of the flat picture): `2222` = p2
- eps = det * kappa on 24 of the 48 symmetries modulo twice the period; chiral: eps = det, every symmetry is a proper motion of space

| feature of G | where | what the strands do there | per cell of G | eps | det·kappa | in space |
|---|---|---|---|---|---|---|
| centre of order 2 | (0, 1) | at a crossing | 1 | +1 | +1 | 2-fold axis across the layer |
| centre of order 2 | (0, 5/2) | on one strand, between two crossings | 2 | +1 | -1 | 2-fold axis across the layer |
| centre of order 2 | (1/2, 3/2) | inside a face | 1 | +1 | +1 | 2-fold axis across the layer |
| mirror | through (3, 3) along (1, -1) | bisecting the strands, through crossings |  | -1 | -1 | 2-fold axis in the layer |
| mirror | through (1, -1) along (1, 1) | bisecting the strands, through crossings |  | -1 | -1 | 2-fold axis in the layer |
| glide axis (no mirror on it) | through (13/4, 13/4), glide (-3/2, 3/2) | bisecting the strands, through no crossing |  | -1 | +1 | 2_1 screw axis in the layer |
| glide axis (no mirror on it) | through (1/4, -1/4), glide (-1/2, -1/2) | bisecting the strands, through no crossing |  | -1 | +1 | 2_1 screw axis in the layer |
| translation | (1, 1) |  |  | +1 | +1 | translation |
| translation | (-2, 1) |  |  | +1 | -1 | translation |

### 3/2 twill

- shadow: square grid; period (5, 0) x (0, 5), 25 crossings in it; not alternating (30 of 50 neighbours along a strand are both over or both under)
- 200 candidates tested, of which 200 carry the shadow to itself; 20 symmetries of the fabric modulo the period: 10 keep the sides, 10 turn the fabric over
- plane group G: `2*22` = c2mm (No. 9); translations of G: (1, 1), (-2, 3) with eps = +1, +1
- layer group: **c222, No. 22**; its tabulated general positions become the fabric's symmetries with a = (-1, -1), b = (-5, 5), origin (-1/2, -3/2)
- the symmetries that keep the sides (the kernel of eps, the group of the flat picture): `2222` = p2
- eps = det * kappa on 40 of the 80 symmetries modulo twice the period; chiral: eps = det, every symmetry is a proper motion of space

| feature of G | where | what the strands do there | per cell of G | eps | det·kappa | in space |
|---|---|---|---|---|---|---|
| centre of order 2 | (0, 3/2) | on one strand, between two crossings | 2 | +1 | -1 | 2-fold axis across the layer |
| centre of order 2 | (0, 4) | at a crossing | 1 | +1 | +1 | 2-fold axis across the layer |
| centre of order 2 | (1/2, 9/2) | inside a face | 1 | +1 | +1 | 2-fold axis across the layer |
| mirror | through (5, 5) along (1, -1) | bisecting the strands, through crossings |  | -1 | -1 | 2-fold axis in the layer |
| mirror | through (1/2, -1/2) along (1, 1) | bisecting the strands, through crossings |  | -1 | -1 | 2-fold axis in the layer |
| glide axis (no mirror on it) | through (21/4, 21/4), glide (-5/2, 5/2) | bisecting the strands, through no crossing |  | -1 | +1 | 2_1 screw axis in the layer |
| glide axis (no mirror on it) | through (7/4, -7/4), glide (-1/2, -1/2) | bisecting the strands, through no crossing |  | -1 | +1 | 2_1 screw axis in the layer |
| translation | (1, 1) |  |  | +1 | +1 | translation |
| translation | (-2, 3) |  |  | +1 | -1 | translation |

### 3/3 twill

- shadow: square grid; period (6, 0) x (0, 6), 36 crossings in it; not alternating (48 of 72 neighbours along a strand are both over or both under)
- 288 candidates tested, of which 288 carry the shadow to itself; 48 symmetries of the fabric modulo the period: 24 keep the sides, 24 turn the fabric over
- plane group G: `2*22` = c2mm (No. 9); translations of G: (1, 1), (-2, 1) with eps = +1, -1
- layer group: **pban, No. 39**; its tabulated general positions become the fabric's symmetries with a = (-1, -1), b = (3, -3), origin (1/2, -2)
- the symmetries that keep the sides (the kernel of eps, the group of the flat picture): `22x` = p2gg
- eps = det * kappa on 192 of the 192 symmetries modulo twice the period; not chiral: some symmetry is improper in space

| feature of G | where | what the strands do there | per cell of G | eps | det·kappa | in space |
|---|---|---|---|---|---|---|
| centre of order 2 | (0, 1/2) | on one strand, between two crossings | 2 | -1 | -1 | centre of inversion (bar 1) |
| centre of order 2 | (0, 2) | at a crossing | 1 | +1 | +1 | 2-fold axis across the layer |
| centre of order 2 | (1/2, 5/2) | inside a face | 1 | +1 | +1 | 2-fold axis across the layer |
| mirror | through (6, 6) along (1, -1) | bisecting the strands, through crossings |  | -1 | -1 | 2-fold axis in the layer |
| mirror | through (2, -2) along (1, 1) | bisecting the strands, through crossings |  | -1 | -1 | 2-fold axis in the layer |
| glide axis (no mirror on it) | through (25/4, 25/4), glide (-3/2, 3/2) | bisecting the strands, through no crossing |  | +1 | +1 | glide plane across the layer |
| glide axis (no mirror on it) | through (11/4, -11/4), glide (-1/2, -1/2) | bisecting the strands, through no crossing |  | +1 | +1 | glide plane across the layer |
| translation | (1, 1) |  |  | +1 | +1 | translation |
| translation | (-2, 1) |  |  | -1 | -1 | glide in the layer's own plane |

## Against the published table

Table 1 of Liu, O'Keeffe, Treacy, Yaghi, Chem. Soc. Rev. 47 (2018) 4642-4664, as printed (strand spacing 1).

| fabric | its symbol there | layer group there | computed | cell there | computed cell (squared lengths) | symbol agrees | cell agrees to 0.01 |
|---|---|---|---|---|---|---|---|
| Plain weave (over one, under one) | wva (1,1) | p4/nbm | p4/nbm | 1.414, 1.414 | 1.414, 1.414 (2, 2) | yes | yes |
| 2/2 twill | wvd (2,2) | pbaa | pbaa | 2.818, 1.414 | 2.828, 1.414 (8, 2) | yes | yes |
| 3/1 twill | wve (3,1) | p222 | p222 | 1.414, 2.828 | 1.414, 2.828 (2, 8) | yes | yes |
| Basket weave (2 over 2 in pairs) | wvc (2,2) | p4/nbm | p4/nbm | 2.828, 2.828 | 2.828, 2.828 (8, 8) | yes | yes |
| Triaxial (kagome) weave | kgm-w (1,1) | p622 | p622 | 1.000, 1.000 | 1.000, 1.000 (1, 1) | yes | yes |
| 2/1 twill | wvb (2,1) | c222 | c222 | 1.714, 4.247 | 4.243, 1.414 (18, 2) | yes | no |
| 3/2 twill | wvf (3,2) | c222 | c222 | 1.414, 7.070 | 1.414, 7.071 (2, 50) | yes | yes |
| 3/3 twill | wvg (3,3) | pban | pban | 4.247, 1.414 | 1.414, 4.243 (2, 18) | yes | yes |
