#!/usr/bin/env python3
"""weaves.py — eleven fabrics in the Euclidean plane: their full symmetry groups by brute force, in exact arithmetic.

The fabrics: plain weave, 2/2 twill, 3/1 twill, 5-end satin (5,2), basket weave, triaxial (kagome) weave; the plain
weave on a rectangular and on a rhombic grid; the 2/1, 3/2 and 3/3 twills (for the comparison with a published table).

A SHADOW here is a finite list of families of parallel straight lines (the strands), periodic under a lattice; an
INTERLACING says, at every crossing, which of the two strands is on top. For each fabric the script

  1. builds the shadow and the interlacing (from the weaver's design, or, for the two alternating fabrics, from the
     checkerboard colouring of the faces: rule R of the report);
  2. finds EVERY pair (g, s), g an isometry of the plane and s = +1 / -1, such that g carries the fabric to itself
     (s = +1) or to itself turned over (s = -1): all linear isometries of the strands' lattice (8 for the square
     grid, 12 for the triangular one) times all translations that carry one crossing to a crossing of the period,
     each tested on every crossing of the period;
  3. names the plane group G of the g's (a decision tree on its mirrors and centres, and independently the search
     of planegroups.identify against the 17 tabulated groups) and the layer group of the pairs (the search against
     the 80 tabulated layer groups: a hit is an explicit change of coordinates onto the General Positions of
     International Tables vol. E);
  4. lists eps = s on every class of centres, mirrors, glide axes and on the translations, with what the strands
     do there, and compares eps with det * kappa (kappa = -1 when an odd number of strands part a generic point
     from its image).

Coordinates: the square grid in its own unit coordinates; the kagome arrangement in the coordinates (u, v) of the
lattice basis a1 = (1, 0), a2 = (1/2, sqrt3/2), Gram matrix [[1, 1/2], [1/2, 1]], so that everything is rational.

The output also names the kernel of eps (the symmetries that keep the sides: the group of the flat picture), counts the
isometries of the shadow alone, and compares layer group and cell with Table 1 of Liu, O'Keeffe, Treacy, Yaghi (2018).

Run:  python3 weaves.py        (writes results.json and results.md beside this file; about 4 s)
"""
from fractions import Fraction as F
from math import floor, ceil
from itertools import product
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from planegroups import (O, ONE, I2, mm, mv, det2, minv, msub, transpose, vadd, vsub, vscale, cross, qdot, fgcd,  # noqa: E402
                         compose, act, order, Lattice, lattice_from, key, is_group, identify, projection,
                         load_layer_groups, load_plane_groups)

HERE = os.path.dirname(os.path.abspath(__file__))
SQ = I2                                             # Gram matrix of the square grid's coordinates
HEX = ((ONE, F(1, 2)), (F(1, 2), ONE))              # ... of the triangular lattice's


# ----------------------------------------------------------------------------------------------------- shadows
class Shadow:
    """families: dicts {name, f, c0, h, d}: the lines { x : f.x = c0 + k h }, k an integer, of direction d."""

    def __init__(self, name, Q, families, period):
        self.name, self.Q, self.fam = name, Q, families
        self.lat = Lattice(*period)
        for fam in families:
            assert fam['f'][0] * fam['d'][0] + fam['f'][1] * fam['d'][1] == 0
            for P in self.lat.basis:                 # the period carries each family to itself
                assert (self.val(fam, P) / fam['h']).denominator == 1
        self.cross = self._crossings()

    @staticmethod
    def val(fam, x):
        return fam['f'][0] * x[0] + fam['f'][1] * x[1]

    def index(self, i, x):
        """Between which two lines of family i the point x lies (it must lie on none)."""
        q = (self.val(self.fam[i], x) - self.fam[i]['c0']) / self.fam[i]['h']
        assert q.denominator != 1, 'the point lies on a strand'
        return floor(q)

    def through(self, x):
        """The families that have a line through x."""
        return [i for i, fam in enumerate(self.fam) if ((self.val(fam, x) - fam['c0']) / fam['h']).denominator == 1]

    def parted(self, x, y):
        """How many strands part x from y."""
        return sum(abs(self.index(i, x) - self.index(i, y)) for i in range(len(self.fam)))

    def _crossings(self):
        out = {}
        P1, P2 = self.lat.basis
        for i in range(len(self.fam)):
            for j in range(i + 1, len(self.fam)):
                A = (self.fam[i]['f'], self.fam[j]['f'])
                if det2(A) == 0:
                    continue
                Ai = minv(A)
                rng = []
                for fam in (self.fam[i], self.fam[j]):
                    a, b = self.val(fam, P1), self.val(fam, P2)
                    lo, hi = min(0, a) + min(0, b), max(0, a) + max(0, b)
                    rng.append(range(floor((lo - fam['c0']) / fam['h']) - 1, ceil((hi - fam['c0']) / fam['h']) + 2))
                for ki in rng[0]:
                    for kj in rng[1]:
                        x = mv(Ai, (self.fam[i]['c0'] + ki * self.fam[i]['h'], self.fam[j]['c0'] + kj * self.fam[j]['h']))
                        out[self.lat.reduce(x)] = (i, j)
        for x in out:                                # general position: two strands through each crossing, no more
            assert len(self.through(x)) == 2, 'three strands through a point'
        return out

    def base_points(self):
        """Two points that lie on no strand, in general position (for the checkerboard and for kappa)."""
        out = []
        for x in [(F(13, 97), F(29, 101)), (F(37, 103), F(-17, 89)), (F(5, 107), F(41, 83)), (F(-23, 109), F(7, 79))]:
            if not self.through(x):
                out.append(x)
        return out[:2]

    # ---- the closed strands of the torus plane / period, each with its crossings in order
    def strands(self):
        """[(i, [crossing points, reduced, in order along one period of the line])] for every line modulo the period."""
        out = []
        P1, P2 = self.lat.basis
        for i, fam in enumerate(self.fam):
            g = fgcd(self.val(fam, P1), self.val(fam, P2))
            nlines = g / fam['h']
            assert nlines.denominator == 1
            c = self.lat.coords(fam['d'])
            per = 1 / fgcd(c[0], c[1])                # the line closes up after the parameter grows by per
            f = fam['f']
            lift = (1 / f[0], O) if f[0] != 0 else (O, 1 / f[1])
            for k in range(int(nlines)):
                p = vscale(fam['c0'] + k * fam['h'], lift)
                hits = []
                for j, other in enumerate(self.fam):
                    den = self.val(other, fam['d'])
                    if j == i or den == 0:
                        continue
                    a = (other['c0'] - self.val(other, p)) / den       # parameter of the line m = 0
                    step = other['h'] / den
                    m_lo, m_hi = sorted((floor((0 - a) / step), ceil((per - a) / step)))
                    for m in range(m_lo - 1, m_hi + 2):
                        tau = a + m * step
                        if 0 <= tau < per:
                            hits.append((tau, self.lat.reduce(vadd(p, vscale(tau, fam['d'])))))
                hits.sort()
                out.append((i, [h[1] for h in hits]))
        return out


def square_grid(n):
    """Warps x = i (family 0, vertical) and wefts y = j (family 1, horizontal); period n x n."""
    fams = [dict(name='warp', f=(ONE, O), c0=O, h=ONE, d=(O, ONE)), dict(name='weft', f=(O, ONE), c0=O, h=ONE, d=(ONE, O))]
    return Shadow('square grid', SQ, fams, ((F(n), O), (O, F(n))))


def kagome(n=1):
    """The kagome arrangement in the lattice coordinates (u, v): lines v = 1/2 + k (direction a1), u = 1/2 + k
    (direction a2), u + v = 1/2 + k (direction a2 - a1). Hexagons are centred at the lattice points."""
    h = F(1, 2)
    fams = [dict(name='0 deg', f=(O, ONE), c0=h, h=ONE, d=(ONE, O)), dict(name='60 deg', f=(ONE, O), c0=h, h=ONE, d=(O, ONE)),
            dict(name='120 deg', f=(ONE, ONE), c0=h, h=ONE, d=(-ONE, ONE))]
    return Shadow('kagome arrangement', HEX, fams, ((F(n), O), (O, F(n))))


# ------------------------------------------------------------------------------------------------ interlacings
def from_design(shadow, w):
    """Square grid: the warp is on top at (i, j) iff w(i, j) > 0."""
    return {x: (0 if w(int(x[0]), int(x[1])) > 0 else 1) for x in shadow.cross}


def alternating(shadow, x0, black=1):
    """Rule R. Colour a face by the parity of the number of strands that part it from x0. At a crossing the strand
    on top is the one whose counterclockwise turn onto the other (through less than a half turn) sweeps the faces
    of colour `black`."""
    out = {}
    eta = F(1, 1009)
    for x, (i, j) in shadow.cross.items():
        di, dj = shadow.fam[i]['d'], shadow.fam[j]['d']
        y = vadd(x, vscale(eta, vadd(di, dj)))              # a point of the corner between the rays +di and +dj
        assert shadow.parted(x0, y) == shadow.parted(x0, vadd(x, vscale(eta / 7, vadd(di, dj))))
        colour = shadow.parted(x0, y) % 2
        first = i if cross(di, dj) > 0 else j               # the strand that turns counterclockwise through this corner
        out[x] = first if colour == black else (j if first == i else i)
    return out


def defects(shadow, inter):
    """Along every strand: (neighbours that are both over or both under, neighbours in all), cyclically."""
    bad = pairs = 0
    for i, pts in shadow.strands():
        st = [inter[p] == i for p in pts]
        for a in range(len(st)):
            pairs += 1
            bad += st[a] == st[(a + 1) % len(st)]
    return bad, pairs


# -------------------------------------------------------------------------------------------- the symmetry group
def linear_candidates(shadow):
    """Every linear isometry that carries the strands' directions to themselves: integer matrices with entries
    -1, 0, 1 in these coordinates (the image of a shortest lattice vector is one), with M^T Q M = Q."""
    out = []
    for e in product((-1, 0, 1), repeat=4):
        M = ((F(e[0]), F(e[1])), (F(e[2]), F(e[3])))
        if det2(M) not in (1, -1) or mm(mm(transpose(M), shadow.Q), M) != shadow.Q:
            continue
        perm = []
        for fam in shadow.fam:
            js = [j for j, g in enumerate(shadow.fam) if cross(mv(M, fam['d']), g['d']) == 0]
            perm.append(js[0] if len(js) == 1 else None)
        if None not in perm:
            out.append((M, tuple(perm)))
    return out


def symmetry_group(shadow, inter):
    """{(M, t, s): perm}: every (isometry, side) that carries the fabric to itself, modulo the period."""
    pts = list(shadow.cross)
    p0 = pts[0]
    found = {}
    tested = 0
    for M, perm in linear_candidates(shadow):
        for q in pts:
            t = shadow.lat.reduce(vsub(q, mv(M, p0)))
            tested += 1
            s = None
            for p in pts:
                pi = shadow.lat.reduce(vadd(mv(M, p), t))
                if pi not in shadow.cross:
                    s = None
                    break
                i, j = shadow.cross[p]
                if {perm[i], perm[j]} != set(shadow.cross[pi]):
                    s = None
                    break
                sp = 1 if perm[inter[p]] == inter[pi] else -1
                if s is None:
                    s = sp
                elif s != sp:
                    s = None
                    break
            if s is not None:
                found[(M, t, s)] = perm
    return found, tested


def shadow_symmetries(shadow):
    """How many of the same candidates carry the shadow alone to itself (crossings to crossings, families matching),
    modulo the period: the order of Sym(shadow) / period."""
    pts = list(shadow.cross)
    p0 = pts[0]
    n = 0
    for M, perm in linear_candidates(shadow):
        for q in pts:
            t = shadow.lat.reduce(vsub(q, mv(M, p0)))
            ok = True
            for p in pts:
                pi = shadow.lat.reduce(vadd(mv(M, p), t))
                if pi not in shadow.cross or {perm[shadow.cross[p][0]], perm[shadow.cross[p][1]]} != set(shadow.cross[pi]):
                    ok = False
                    break
            n += ok
    return n


def kappa(shadow, op, x0):
    return -1 if shadow.parted(x0, act(op, x0)) % 2 else 1


# --------------------------------------------------------------------------------------- centres, mirrors, glides
def canon_dir(d):
    den = 1
    for c in d:
        den = den * c.denominator // __import__('math').gcd(den, c.denominator)
    v = (int(d[0] * den), int(d[1] * den))
    g = __import__('math').gcd(abs(v[0]), abs(v[1]))
    v = (v[0] // g, v[1] // g)
    if v[0] < 0 or (v[0] == 0 and v[1] < 0):
        v = (-v[0], -v[1])
    return (F(v[0]), F(v[1]))


class Features:
    def __init__(self, shadow, sym):
        self.sh, self.lat, self.sym = shadow, shadow.lat, sym
        self.ops = list(sym)
        Q = shadow.Q
        self.TG = lattice_from(list(self.lat.basis) + [t for (M, t, s) in self.ops if M == I2], Q)
        self.TL = lattice_from(list(self.lat.basis) + [t for (M, t, s) in self.ops if M == I2 and s == 1], Q)
        self.index = self.lat.covol() / self.TG.covol()
        self.centres = self._centres()
        self.mirrors, self.glides, self.linept = self._axes()

    def eps_translation(self, v):
        r = self.lat.reduce(v)
        return next(s for (M, t, s) in self.ops if M == I2 and t == r)

    def _centres(self):
        out = {}
        for (M, t, s) in self.ops:
            if M == I2 or det2(M) != 1:
                continue
            n = order(M)
            A = minv(msub(I2, M))
            for w in self.lat.window(0, 2):
                c = self.lat.reduce(mv(A, vadd(t, w)))
                if c not in out or n > out[c][0]:
                    out[c] = (n, s, (M, vadd(t, w), s))      # a turn of the full order about (a copy of) c, as it is
        return out

    def line_key(self, d, p):
        dc = canon_dir(d)
        P1, P2 = self.lat.basis
        g = fgcd(cross(dc, P1), cross(dc, P2))
        v = cross(dc, p)
        return (dc, v - floor(v / g) * g)

    def on_line(self, lk, x):
        dc, v = lk
        P1, P2 = self.lat.basis
        g = fgcd(cross(dc, P1), cross(dc, P2))
        return ((cross(dc, x) - v) / g).denominator == 1

    def _axes(self):
        axes, pt = {}, {}
        for (M, t, s) in self.ops:
            if det2(M) != -1:
                continue
            d = (M[0][1], 1 - M[0][0]) if (M[0][1], 1 - M[0][0]) != (O, O) else (1 - M[1][1], M[1][0])
            assert mv(M, d) == d
            for w in self.lat.window(-2, 2):
                v = vadd(t, w)
                g = vscale(F(1, 2), vadd(v, mv(M, v)))
                p = vscale(F(1, 2), vsub(v, g))
                lk = self.line_key(d, p)
                axes.setdefault(lk, set()).add((g, s, (M, v, s)))
                pt[lk] = (d, p)
        mirrors, glides = {}, {}                             # line -> (eps, the reflection) / (glide, eps, the glide reflection)
        for lk, gs in axes.items():
            pure = [(s, op) for (g, s, op) in gs if g == (O, O)]
            if pure:
                mirrors[lk] = pure[0]
            else:
                glides[lk] = min(gs, key=lambda e: (qdot(e[0], e[0], self.sh.Q), e[0]))
        return mirrors, glides, pt

    # classes under the group
    def classes(self, items, image):
        parent = {x: x for x in items}

        def find(x):
            while parent[x] != x:
                parent[x] = parent[parent[x]]
                x = parent[x]
            return x
        for op in self.ops:
            for x in items:
                y = image(op, x)
                if y in parent:
                    parent[find(x)] = find(y)
        out = {}
        for x in items:
            out.setdefault(find(x), []).append(x)
        return [sorted(v) for v in out.values()]

    def centre_classes(self):
        return self.classes(list(self.centres), lambda op, c: self.lat.reduce(act(op, c)))

    def line_image(self, op, lk):
        d, p = self.linept[lk]
        return self.line_key(mv(op[0], d), act(op, p))

    def mirror_classes(self):
        return self.classes(list(self.mirrors), self.line_image)

    def glide_classes(self):
        return self.classes(list(self.glides), self.line_image)

    # where a feature sits among the strands
    def where_point(self, c):
        k = len(self.sh.through(c))
        return ['inside a face', 'on one strand, between two crossings', 'at a crossing'][k]

    def where_line(self, lk):
        d, p = self.linept[lk]
        for i, fam in enumerate(self.sh.fam):
            if cross(fam['d'], d) == 0 and i in self.sh.through(p):
                return 'along a strand (%s)' % fam['name']
        hits = any(self.on_line(lk, x) for x in self.sh.cross)
        tail = ', through crossings' if hits else ', through no crossing'
        par = [fam['name'] for fam in self.sh.fam if cross(fam['d'], d) == 0]
        if par:
            return 'parallel to the %s strands, between two of them' % par[0] + tail
        perp = [fam['name'] for fam in self.sh.fam if qdot(fam['d'], d, self.sh.Q) == 0]
        if perp:
            return 'at right angles to the %s strands' % perp[0] + tail
        return 'bisecting the strands' + tail


def plane_group_by_tree(ft):
    """The plane group of the g's from its centres and mirrors."""
    n = max([c[0] for c in ft.centres.values()] or [1])
    has_refl = any(det2(M) == -1 for (M, t, s) in ft.ops)
    if not has_refl:
        return {1: ('p1', 'o'), 2: ('p2', '2222'), 3: ('p3', '333'), 4: ('p4', '442'), 6: ('p6', '632')}[n]
    dirs = set(lk[0] for lk in ft.mirrors)
    on_mirror = lambda c: any(ft.on_line(lk, c) for lk in ft.mirrors)
    if n == 1:
        if ft.mirrors and ft.glides:
            return ('cm', '*x')
        return ('pm', '**') if ft.mirrors else ('pg', 'xx')
    if n == 2:
        if len(dirs) == 2:
            return ('p2mm', '*2222') if all(on_mirror(c) for c in ft.centres) else ('c2mm', '2*22')
        return ('p2mg', '22*') if len(dirs) == 1 else ('p2gg', '22x')
    if n == 3:
        return ('p3m1', '*333') if all(on_mirror(c) for c in ft.centres) else ('p31m', '3*3')
    if n == 4:
        return ('p4mm', '*442') if all(on_mirror(c) for c, v in ft.centres.items() if v[0] == 4) else ('p4gm', '4*2')
    return ('p6mm', '*632')


ROTO = {(2, 1): '2-fold axis across the layer', (3, 1): '3-fold axis across the layer', (4, 1): '4-fold axis across the layer',
        (6, 1): '6-fold axis across the layer', (2, -1): 'centre of inversion (bar 1)', (4, -1): 'bar 4 (4-fold rotoinversion)',
        (3, -1): 'bar 6 (3-fold axis with the layer\'s mirror)', (6, -1): 'bar 3 (6-fold rotoinversion)'}


def fmt(x):
    if isinstance(x, tuple):
        return '(' + ', '.join(fmt(c) for c in x) + ')'
    return str(x)


# ------------------------------------------------------------------------------------------------------- one fabric
def study(title, shadow, inter, layers, planes, note=''):
    t0 = time.time()
    x0, x1 = shadow.base_points()
    bad, pairs = defects(shadow, inter)
    sym, tested = symmetry_group(shadow, inter)
    assert is_group(list(sym), shadow.lat), 'the symmetries found do not form a group'
    ft = Features(shadow, sym)

    def alt(op):                                                         # det * kappa of the element as it is
        k = kappa(shadow, op, x0)
        assert k == kappa(shadow, op, x1)
        return int(det2(op[0])) * k
    # kappa is a character of the whole group but need not be +1 on the period (5 strands cross a period of the
    # satin), so eps is compared with det * kappa on the group modulo TWICE the period: 4 elements for each one found
    P1, P2 = shadow.lat.basis
    lifts = [(M, vadd(t, w), s) for (M, t, s) in sym for w in ((O, O), P1, P2, vadd(P1, P2))]
    agree = sum(1 for op in lifts if op[2] == alt(op))
    chi = lambda op: op[2] * alt(op)
    ops0 = list(sym)
    assert all(chi(compose(a, b)) == chi(a) * chi(b) for a in ops0 for b in ops0), 'eps * det * kappa is not a character'
    tree = plane_group_by_tree(ft)
    pg = identify(projection(list(sym), shadow.lat), shadow.lat, planes, shadow.Q)
    lg = identify(list(sym), shadow.lat, layers, shadow.Q)
    assert len(pg) == 1 and planes[pg[0][0]]['symbol'] == tree[0], (pg, tree)
    assert len(lg) == 1, lg
    n_lg, B, o = lg[0]
    # the flat picture's own group: the symmetries that keep the sides (the kernel of eps)
    ker = identify(projection([op for op in sym if op[2] == 1], shadow.lat), shadow.lat, planes, shadow.Q)
    assert len(ker) == 1, ker
    qlen2 = lambda v: sum(shadow.Q[i][j] * v[i] * v[j] for i in (0, 1) for j in (0, 1))
    cell2 = [qlen2((B[0][0], B[1][0])), qlen2((B[0][1], B[1][1]))]        # squared lengths of the conventional cell's a and b
    res = dict(title=title, shadow=shadow.name, note=note, cell_squared=[str(c) for c in cell2],
               cell=[round(float(c) ** 0.5, 3) for c in cell2],
               period=[fmt(v) for v in shadow.lat.basis], crossings_in_period=len(shadow.cross),
               alternation=dict(defects=bad, pairs=pairs, alternating=(bad == 0)),
               candidates_tested=tested, symmetries_mod_period=len(sym), shadow_symmetries_mod_period=shadow_symmetries(shadow),
               side_keeping=sum(1 for op in sym if op[2] == 1), side_turning=sum(1 for op in sym if op[2] == -1),
               translation_lattice_G=[fmt(v) for v in ft.TG.basis],
               eps_on_translations=[ft.eps_translation(v) for v in ft.TG.basis],
               translation_lattice_layer=[fmt(v) for v in ft.TL.basis],
               point_group_order=len(set(M for (M, t, s) in sym)),
               plane_group=dict(hm=tree[0], orbifold=tree[1], number=pg[0][0]),
               kernel=dict(hm=planes[ker[0][0]]['symbol'], orbifold=planes[ker[0][0]]['orbifold'], number=ker[0][0]),
               layer_group=dict(number=n_lg, symbol=layers[n_lg]['symbol'],
                                change_of_coordinates=dict(a=fmt((B[0][0], B[1][0])), b=fmt((B[0][1], B[1][1])), origin=fmt(o))),
               eps_equals_det_kappa=dict(agree=agree, of=len(lifts)),
               chiral=all(op[2] == int(det2(op[0])) for op in sym),
               features=[])
    cell = ft.index
    for cls in sorted(ft.centre_classes(), key=lambda c: (-ft.centres[c[0]][0], c[0])):
        c = cls[0]
        n, s, op = ft.centres[c]
        res['features'].append(dict(kind='centre of order %d' % n, at=fmt(c), per_cell=str(F(len(cls)) / cell),
                                    where=ft.where_point(c), eps=s, det_kappa=alt(op), in3d=ROTO[(n, s)]))
    for cls in sorted(ft.mirror_classes()):
        lk = cls[0]
        s, op = ft.mirrors[lk]
        d, p = ft.linept[lk]
        res['features'].append(dict(kind='mirror', at='through %s along %s' % (fmt(p), fmt(lk[0])), per_cell='',
                                    where=ft.where_line(lk), eps=s, det_kappa=alt(op),
                                    in3d='mirror plane across the layer' if s == 1 else '2-fold axis in the layer'))
    for cls in sorted(ft.glide_classes()):
        lk = cls[0]
        g, s, op = ft.glides[lk]
        d, p = ft.linept[lk]
        res['features'].append(dict(kind='glide axis (no mirror on it)', at='through %s, glide %s' % (fmt(p), fmt(g)), per_cell='',
                                    where=ft.where_line(lk), eps=s, det_kappa=alt(op),
                                    in3d='glide plane across the layer' if s == 1 else '2_1 screw axis in the layer'))
    for v in ft.TG.basis:
        s = ft.eps_translation(v)
        res['features'].append(dict(kind='translation', at=fmt(v), per_cell='', where='', eps=s, det_kappa=alt((I2, v, s)),
                                    in3d='translation' if s == 1 else 'glide in the layer\'s own plane'))
    res['seconds'] = round(time.time() - t0, 2)
    return res, sym, ft


def to_md(res):
    L = []
    pg, lg = res['plane_group'], res['layer_group']
    L.append('### %s' % res['title'])
    L.append('')
    L.append('- shadow: %s; period %s x %s, %d crossings in it; %s' % (
        res['shadow'], res['period'][0], res['period'][1], res['crossings_in_period'],
        'alternating (0 of %d neighbours along a strand agree)' % res['alternation']['pairs'] if res['alternation']['alternating']
        else 'not alternating (%d of %d neighbours along a strand are both over or both under)' % (res['alternation']['defects'], res['alternation']['pairs'])))
    L.append('- %d candidates tested, of which %d carry the shadow to itself; %d symmetries of the fabric modulo the period: %d keep the sides, %d turn the fabric over' % (
        res['candidates_tested'], res['shadow_symmetries_mod_period'], res['symmetries_mod_period'], res['side_keeping'], res['side_turning']))
    L.append('- plane group G: `%s` = %s (No. %d); translations of G: %s, %s with eps = %s' % (
        pg['orbifold'], pg['hm'], pg['number'], res['translation_lattice_G'][0], res['translation_lattice_G'][1],
        ', '.join('%+d' % e for e in res['eps_on_translations'])))
    L.append('- layer group: **%s, No. %d**; its tabulated general positions become the fabric\'s symmetries with a = %s, b = %s, origin %s' % (
        lg['symbol'], lg['number'], lg['change_of_coordinates']['a'], lg['change_of_coordinates']['b'], lg['change_of_coordinates']['origin']))
    L.append('- the symmetries that keep the sides (the kernel of eps, the group of the flat picture): `%s` = %s' % (
        res['kernel']['orbifold'], res['kernel']['hm']))
    L.append('- eps = det * kappa on %d of the %d symmetries modulo twice the period; %s' % (
        res['eps_equals_det_kappa']['agree'], res['eps_equals_det_kappa']['of'],
        'chiral: eps = det, every symmetry is a proper motion of space' if res['chiral'] else 'not chiral: some symmetry is improper in space'))
    L.append('')
    L.append('| feature of G | where | what the strands do there | per cell of G | eps | det·kappa | in space |')
    L.append('|---|---|---|---|---|---|---|')
    for r in res['features']:
        L.append('| %s | %s | %s | %s | %+d | %s | %s |' % (r['kind'], r['at'], r['where'], r['per_cell'], r['eps'],
                                                         '%+d' % r['det_kappa'] if r['det_kappa'] is not None else '', r['in3d']))
    L.append('')
    return '\n'.join(L)


def rectangular_grid():
    """Warps x = i, wefts y = 2j: the square grid stretched along the warps. Period 2 x 4."""
    fams = [dict(name='warp', f=(ONE, O), c0=O, h=ONE, d=(O, ONE)), dict(name='weft', f=(O, ONE), c0=O, h=F(2), d=(ONE, O))]
    return Shadow('rectangular grid (spacings 1 and 2)', SQ, fams, ((F(2), O), (O, F(4))))


def rhombic_grid():
    """Two families of lines at 60 degrees: v = k (direction a1) and u = k (direction a2) in the triangular lattice's
    coordinates. Period 2 x 2."""
    fams = [dict(name='0 deg', f=(O, ONE), c0=O, h=ONE, d=(ONE, O)), dict(name='60 deg', f=(ONE, O), c0=O, h=ONE, d=(O, ONE))]
    return Shadow('rhombic grid (strands at 60 degrees)', HEX, fams, ((F(2), O), (O, F(2))))


def more_fabrics():
    """The plain weave on a grid that is not square: two more alternating fabrics (for the corners of order 2)."""
    out = []
    for title, sh in (('Plain weave on a rectangular grid', rectangular_grid()), ('Plain weave on a rhombic grid', rhombic_grid())):
        out.append((title, sh, alternating(sh, sh.base_points()[0]), 'rule R on the checkerboard'))
    return out


def table_twills():
    """The three further twills of the published table (see PUBLISHED): 2/1, 3/2 and 3/3."""
    out = []
    for p, q in ((2, 1), (3, 2), (3, 3)):
        sq = square_grid(p + q)
        out.append(('%d/%d twill' % (p, q), sq, from_design(sq, lambda i, j, p=p, q=q: 1 if (i - j) % (p + q) < p else -1), 'design'))
    return out


# Table 1 of Liu, O'Keeffe, Treacy, Yaghi, Chem. Soc. Rev. 47 (2018) 4642-4664 ("Geometric data for 2-periodic
# weavings"), read from sources/chemsocrev-2018/2018chemsocrevfull.txt: symbol of the weaving, its layer group, its
# cell a, b (strand spacing 1), as printed there. The (2,2) that is no twill is the basket weave.
PUBLISHED = {
    'Plain weave (over one, under one)': ('wva (1,1)', 'p4/nbm', (1.414, 1.414)),
    '2/1 twill': ('wvb (2,1)', 'c222', (1.714, 4.247)),
    'Basket weave (2 over 2 in pairs)': ('wvc (2,2)', 'p4/nbm', (2.828, 2.828)),
    '2/2 twill': ('wvd (2,2)', 'pbaa', (2.818, 1.414)),
    '3/1 twill': ('wve (3,1)', 'p222', (1.414, 2.828)),
    '3/2 twill': ('wvf (3,2)', 'c222', (1.414, 7.070)),
    '3/3 twill': ('wvg (3,3)', 'pban', (4.247, 1.414)),
    'Triaxial (kagome) weave': ('kgm-w (1,1)', 'p622', (1.0, 1.0)),
}


def fabrics():
    sq2, sq4, sq5 = square_grid(2), square_grid(4), square_grid(5)
    kg = kagome(1)
    out = []
    out.append(('Plain weave (over one, under one)', sq2, from_design(sq2, lambda i, j: 1 if (i + j) % 2 == 0 else -1), 'design'))
    out.append(('2/2 twill', sq4, from_design(sq4, lambda i, j: 1 if (i - j) % 4 in (0, 1) else -1), 'design'))
    out.append(('3/1 twill', sq4, from_design(sq4, lambda i, j: 1 if (i - j) % 4 in (0, 1, 2) else -1), 'design'))
    out.append(('5-end satin (5, 2)', sq5, from_design(sq5, lambda i, j: 1 if (j - 2 * i) % 5 == 0 else -1), 'design'))
    out.append(('Basket weave (2 over 2 in pairs)', sq4, from_design(sq4, lambda i, j: 1 if (i // 2 + j // 2) % 2 == 0 else -1), 'design'))
    out.append(('Triaxial (kagome) weave', kg, alternating(kg, kg.base_points()[0]), 'rule R on the checkerboard'))
    return out


if __name__ == '__main__':
    t0 = time.time()
    layers, planes = load_layer_groups(), load_plane_groups()
    results, md = [], []
    # rule R on the square grid gives the plain weave or its reverse
    sq2 = square_grid(2)
    plain = from_design(sq2, lambda i, j: 1 if (i + j) % 2 == 0 else -1)
    r = alternating(sq2, sq2.base_points()[0])
    same = all(r[x] == plain[x] for x in plain)
    oppo = all(r[x] != plain[x] for x in plain)
    assert same or oppo
    print('rule R on the square grid:', 'the plain weave' if same else 'the plain weave turned over')
    kg = kagome(1)
    r = alternating(kg, kg.base_points()[0])
    over_by_pair = {}
    for x, (i, j) in kg.cross.items():
        over_by_pair[(i, j)] = r[x]
    print('rule R on the kagome arrangement: of each two families the one on top:',
          ', '.join('%s over %s' % (kg.fam[o]['name'], kg.fam[i + j - o]['name']) for (i, j), o in sorted(over_by_pair.items())))
    for title, shadow, inter, how in fabrics() + more_fabrics() + table_twills():
        res, sym, ft = study(title, shadow, inter, layers, planes, note=how)
        results.append(res)
        md.append(to_md(res))
        print('%-34s G = %-6s %-5s ker eps = %-6s %-5s layer group %-7s No. %2d   symmetries %3d of the shadow\'s %3d (%d keep, %d turn)   eps = det·kappa on %d/%d   %s   %.1fs' % (
            title, res['plane_group']['orbifold'], res['plane_group']['hm'], res['kernel']['orbifold'], res['kernel']['hm'],
            res['layer_group']['symbol'], res['layer_group']['number'],
            res['symmetries_mod_period'], res['shadow_symmetries_mod_period'], res['side_keeping'], res['side_turning'], res['eps_equals_det_kappa']['agree'],
            res['eps_equals_det_kappa']['of'], 'alternating' if res['alternation']['alternating'] else 'not alternating', res['seconds']))
    # the published table against the computation: the layer group, and the cell as an unordered pair of lengths
    print('against Table 1 of Liu, O\'Keeffe, Treacy, Yaghi (2018):')
    cmp_md = ['## Against the published table', '',
              'Table 1 of Liu, O\'Keeffe, Treacy, Yaghi, Chem. Soc. Rev. 47 (2018) 4642-4664, as printed (strand spacing 1).', '',
              '| fabric | its symbol there | layer group there | computed | cell there | computed cell (squared lengths) | symbol agrees | cell agrees to 0.01 |',
              '|---|---|---|---|---|---|---|---|']
    n_sym = n_cell = 0
    for res in results:
        if res['title'] not in PUBLISHED:
            continue
        name, symbol, cell = PUBLISHED[res['title']]
        ok_s = symbol == res['layer_group']['symbol']
        ok_c = all(abs(a - b) <= 0.0101 for a, b in zip(sorted(cell), sorted(res['cell'])))
        n_sym += ok_s
        n_cell += ok_c
        res['published'] = dict(source='Liu, O\'Keeffe, Treacy, Yaghi 2018, Table 1', name=name, symbol=symbol, cell=list(cell),
                                symbol_agrees=ok_s, cell_agrees=ok_c)
        print('  %-34s %-12s there %-7s %-14s computed %-7s %-14s (squared %s)   symbol %s   cell %s' % (
            res['title'], name, symbol, '%.3f, %.3f' % cell, res['layer_group']['symbol'], '%.3f, %.3f' % tuple(res['cell']),
            ', '.join(res['cell_squared']), 'agrees' if ok_s else 'DIFFERS', 'agrees' if ok_c else 'differs'))
        cmp_md.append('| %s | %s | %s | %s | %.3f, %.3f | %.3f, %.3f (%s) | %s | %s |' % (
            res['title'], name, symbol, res['layer_group']['symbol'], cell[0], cell[1], res['cell'][0], res['cell'][1],
            ', '.join(res['cell_squared']), 'yes' if ok_s else 'NO', 'yes' if ok_c else 'no'))
    print('  layer group agrees on %d of %d rows; cell agrees to 0.01 on %d of %d' % (n_sym, len(PUBLISHED), n_cell, len(PUBLISHED)))
    with open(os.path.join(HERE, 'results.json'), 'w') as fh:
        json.dump(results, fh, indent=1)
    with open(os.path.join(HERE, 'results.md'), 'w') as fh:
        fh.write('# Eleven fabrics: symmetry groups by brute force (written by weaves.py)\n\n' + '\n'.join(md) + '\n' + '\n'.join(cmp_md) + '\n')
    print('wrote results.json and results.md in %.1f s' % (time.time() - t0))
