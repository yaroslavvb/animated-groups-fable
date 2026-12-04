#!/usr/bin/env python3
"""planegroups.py — exact arithmetic for the symmetries of a layer, and telling which of the 80 layer groups (or of
the 17 plane groups) a given group is.

A symmetry of a layer is a pair (g, s): g an affine map of the plane, x -> M x + t, and s = +1 (the layer's two
sides stay) or s = -1 (the layer is turned over). Here it is the triple (M, t, s), M a 2x2 matrix of Fractions in
the coordinates of some basis of the plane, t a pair of Fractions. Nothing in this file uses a metric except where
a Gram matrix Q is passed to pick short basis vectors.

A group is kept as the list of its elements modulo a lattice of translations that it contains and that it carries
to itself. `identify` tells its type by SEARCH: it looks for an affine change of coordinates (a basis a, b and an
origin o) that carries a tabulated group onto the given one. A hit is a proof that the two are the same type; that
no other entry of the table hits is what makes the answer unique.

The table of the 80 layer groups is read from sources/pyxtal/layer.csv (the General Positions of each group in the
coordinate triplets of International Tables vol. E, as the PyXtal package ships them). The 17 plane groups are
written out below (International Tables vol. A).
"""
from fractions import Fraction as F
from math import floor, gcd
from itertools import product
import ast
import csv
import os
import re

O, ONE = F(0), F(1)
I2 = ((ONE, O), (O, ONE))
HERE = os.path.dirname(os.path.abspath(__file__))


# ----------------------------------------------------------------------------------------------- 2x2 arithmetic
def mm(A, B):
    return ((A[0][0] * B[0][0] + A[0][1] * B[1][0], A[0][0] * B[0][1] + A[0][1] * B[1][1]),
            (A[1][0] * B[0][0] + A[1][1] * B[1][0], A[1][0] * B[0][1] + A[1][1] * B[1][1]))


def mv(A, v):
    return (A[0][0] * v[0] + A[0][1] * v[1], A[1][0] * v[0] + A[1][1] * v[1])


def det2(A):
    return A[0][0] * A[1][1] - A[0][1] * A[1][0]


def minv(A):
    d = det2(A)
    return ((A[1][1] / d, -A[0][1] / d), (-A[1][0] / d, A[0][0] / d))


def msub(A, B):
    return ((A[0][0] - B[0][0], A[0][1] - B[0][1]), (A[1][0] - B[1][0], A[1][1] - B[1][1]))


def transpose(A):
    return ((A[0][0], A[1][0]), (A[0][1], A[1][1]))


def vadd(u, v):
    return (u[0] + v[0], u[1] + v[1])


def vsub(u, v):
    return (u[0] - v[0], u[1] - v[1])


def vscale(c, v):
    return (c * v[0], c * v[1])


def cross(u, v):
    return u[0] * v[1] - u[1] * v[0]


def qdot(u, v, Q):
    return sum(u[i] * Q[i][j] * v[j] for i in range(2) for j in range(2))


def fgcd(a, b):
    """The positive generator of aZ + bZ for rationals a, b (0 if both are 0)."""
    a, b = F(a), F(b)
    return F(gcd(a.numerator * b.denominator, b.numerator * a.denominator), a.denominator * b.denominator)


# ------------------------------------------------------------------------------------------------- operations
def compose(a, b):
    """a after b."""
    (M1, t1, s1), (M2, t2, s2) = a, b
    return (mm(M1, M2), vadd(mv(M1, t2), t1), s1 * s2)


def inverse(a):
    M, t, s = a
    Mi = minv(M)
    return (Mi, vscale(-1, mv(Mi, t)), s)


def act(a, p):
    return vadd(mv(a[0], p), a[1])


def order(M):
    P, n = M, 1
    while P != I2:
        P, n = mm(P, M), n + 1
        if n > 12:
            raise ValueError('a linear part of infinite order')
    return n


# ---------------------------------------------------------------------------------------------------- lattices
class Lattice:
    def __init__(self, a, b):
        self.basis = (tuple(a), tuple(b))
        self.B = ((a[0], b[0]), (a[1], b[1]))
        if det2(self.B) == 0:
            raise ValueError('a lattice of rank < 2')
        self.Bi = minv(self.B)

    def coords(self, v):
        return mv(self.Bi, v)

    def reduce(self, v):
        c = self.coords(v)
        return mv(self.B, (c[0] - floor(c[0]), c[1] - floor(c[1])))

    def contains(self, v):
        c = self.coords(v)
        return c[0].denominator == 1 and c[1].denominator == 1

    def covol(self):
        return abs(det2(self.B))

    def window(self, lo, hi):
        """The lattice vectors i a + j b with lo <= i, j <= hi."""
        a, b = self.basis
        return [vadd(vscale(i, a), vscale(j, b)) for i in range(lo, hi + 1) for j in range(lo, hi + 1)]


def gauss_reduce(a, b, Q):
    while True:
        if qdot(b, b, Q) < qdot(a, a, Q):
            a, b = b, a
        k = round(qdot(a, b, Q) / qdot(a, a, Q))
        if k == 0:
            return a, b
        b = vsub(b, vscale(k, a))


def lattice_from(vectors, Q=None):
    """The lattice that rational vectors span over Z (they must span the plane), with a reduced basis."""
    vs = [(F(v[0]), F(v[1])) for v in vectors if (v[0], v[1]) != (0, 0)]
    D = 1
    for v in vs:
        for c in v:
            D = D * c.denominator // gcd(D, c.denominator)
    rows = [(int(v[0] * D), int(v[1] * D)) for v in vs]
    while True:
        nz = [i for i, r in enumerate(rows) if r[0] != 0]
        if len(nz) <= 1:
            break
        p = min(nz, key=lambda i: abs(rows[i][0]))
        for i in nz:
            if i != p:
                q = rows[i][0] // rows[p][0]
                rows[i] = (rows[i][0] - q * rows[p][0], rows[i][1] - q * rows[p][1])
        rows = [r for r in rows if r != (0, 0)]
    first = [r for r in rows if r[0] != 0]
    g = 0
    for r in rows:
        if r[0] == 0:
            g = gcd(g, abs(r[1]))
    if not first or g == 0:
        raise ValueError('the vectors do not span the plane')
    a, b = (F(first[0][0], D), F(first[0][1], D)), (O, F(g, D))
    a, b = gauss_reduce(a, b, Q or I2)
    if cross(a, b) < 0:
        b = vscale(-1, b)
    return Lattice(a, b)


# ------------------------------------------------------------------------------------------------------ groups
def key(op, lat):
    return (op[0], lat.reduce(op[1]), op[2])


def closure(gens, lat, limit=100000):
    """The group that gens generate, modulo lat: a dict from reduced elements to themselves."""
    idn = (I2, (O, O), 1)
    seen = {key(idn, lat)}
    queue = [idn]
    gens = [key(g, lat) for g in gens]
    while queue:
        g = queue.pop()
        for h in gens:
            k = key(compose(g, h), lat)
            if k not in seen:
                seen.add(k)
                queue.append(k)
                if len(seen) > limit:
                    raise ValueError('closure too large')
    return seen


def is_group(ops, lat):
    S = set(key(o, lat) for o in ops)
    return all(key(compose(a, b), lat) in S for a in S for b in S)


def summary(ops, lat, Q=None):
    """T: the lattice of the translations that keep the sides (s = +1); reps: (M, s) -> t modulo T."""
    T = lattice_from(list(lat.basis) + [t for (M, t, s) in ops if M == I2 and s == 1], Q)
    reps = {}
    for (M, t, s) in ops:
        tr = T.reduce(t)
        if reps.setdefault((M, s), tr) != tr:
            raise ValueError('not a group modulo its translations')
    return T, reps


def coset_invariant(M, t, s, T):
    """(order of the linear part, its determinant, s, pure): pure says that the coset holds an element with no
    translation in it: a reflection among glide reflections, the layer's own mirror among its glides."""
    d = det2(M)
    if M == I2:
        pure = T.contains(t)
    elif d == 1:
        pure = True
    else:
        tr = T.reduce(t)
        pure = any(vadd(vadd(tr, w), mv(M, vadd(tr, w))) == (O, O) for w in T.window(-3, 3))
    return (order(M), int(d), s, pure)


def invariants(T, reps):
    return sorted(coset_invariant(M, t, s, T) for (M, s), t in reps.items())


# ---------------------------------------------------------------------------------------------- the tabulated groups
def parse_triplet(text):
    """'-x+1/2,y,-z' -> (W, w, s). The third coordinate may be z or -z only (a layer has no translation off it);
    a pair 'x,y' is read as a plane operation with s = +1."""
    parts = [p.strip().replace(' ', '') for p in text.split(',')]
    rows, w = [], []
    for e in parts[:2]:
        cx = cy = c = O
        for term in re.findall(r'[+-]?[^+-]+', e):
            if term[-1] in 'xy':
                coef = term[:-1]
                val = F(coef + '1') if coef in ('', '+', '-') else F(coef)
                if term[-1] == 'x':
                    cx += val
                else:
                    cy += val
            else:
                c += F(term)
        rows.append((cx, cy))
        w.append(c - floor(c))
    s = 1
    if len(parts) == 3:
        if parts[2] not in ('z', '-z'):
            raise ValueError('third coordinate ' + parts[2])
        s = 1 if parts[2] == 'z' else -1
    return (tuple(rows), tuple(w), s)


UNIT = Lattice((ONE, O), (O, ONE))


def reference(triplets, **more):
    ops = [parse_triplet(t) for t in triplets]
    if not is_group(ops, UNIT):
        raise ValueError('the tabulated operations do not form a group modulo the cell')
    T, reps = summary(ops, UNIT)
    R = dict(ops=ops, c=sum(1 for (M, t, s) in ops if M == I2 and s == 1), T=T, reps=reps, inv=invariants(T, reps))
    R.update(more)
    return R


LAYER_SYMBOLS = {  # Hermann–Mauguin symbols by number, as in sources/wikipedia/Layer_group.wikitext (it cites vol. E)
    1: 'p1', 2: 'p-1', 3: 'p112', 4: 'p11m', 5: 'p11a', 6: 'p112/m', 7: 'p112/a', 8: 'p211', 9: 'p2_111', 10: 'c211',
    11: 'pm11', 12: 'pb11', 13: 'cm11', 14: 'p2/m11', 15: 'p2_1/m11', 16: 'p2/b11', 17: 'p2_1/b11', 18: 'c2/m11',
    19: 'p222', 20: 'p2_122', 21: 'p2_12_12', 22: 'c222', 23: 'pmm2', 24: 'pma2', 25: 'pba2', 26: 'cmm2', 27: 'pm2m',
    28: 'pm2_1b', 29: 'pb2_1m', 30: 'pb2b', 31: 'pm2a', 32: 'pm2_1n', 33: 'pb2_1a', 34: 'pb2n', 35: 'cm2m',
    36: 'cm2e', 37: 'pmmm', 38: 'pmaa', 39: 'pban', 40: 'pmam', 41: 'pmma', 42: 'pman', 43: 'pbaa', 44: 'pbam',
    45: 'pbma', 46: 'pmmn', 47: 'cmmm', 48: 'cmme', 49: 'p4', 50: 'p-4', 51: 'p4/m', 52: 'p4/n', 53: 'p422',
    54: 'p42_12', 55: 'p4mm', 56: 'p4bm', 57: 'p-42m', 58: 'p-42_1m', 59: 'p-4m2', 60: 'p-4b2', 61: 'p4/mmm',
    62: 'p4/nbm', 63: 'p4/mbm', 64: 'p4/nmm', 65: 'p3', 66: 'p-3', 67: 'p312', 68: 'p321', 69: 'p3m1', 70: 'p31m',
    71: 'p-31m', 72: 'p-3m1', 73: 'p6', 74: 'p-6', 75: 'p6/m', 76: 'p622', 77: 'p6mm', 78: 'p-6m2', 79: 'p-62m',
    80: 'p6/mmm'}


def load_layer_groups(path=None):
    """{number: reference} for the 80 layer groups, from the first (general) position of each row of layer.csv."""
    path = path or os.path.join(HERE, 'sources', 'pyxtal', 'layer.csv')
    refs = {}
    with open(path, newline='') as fh:
        for row in csv.reader(fh):
            if len(row) < 2 or not row[0].strip().isdigit() or not row[1].strip():
                continue
            n = int(row[0])
            if n < 1:
                continue
            general = ast.literal_eval(row[1])[0]
            refs[n] = reference(general, number=n, symbol=LAYER_SYMBOLS[n])
    if sorted(refs) != list(range(1, 81)):
        raise ValueError('layer.csv does not hold the 80 groups')
    return refs


_P3 = ['x,y', '-y,x-y', '-x+y,-x']
_P6 = _P3 + ['-x,-y', 'y,-x+y', 'x-y,x']
_P4 = ['x,y', '-x,-y', '-y,x', 'y,-x']
_C = lambda ops: ops + [parse_shift(o) for o in ops]


def parse_shift(t):
    """The same plane operation followed by the centring translation (1/2, 1/2)."""
    x, y = t.split(',')
    return x + '+1/2,' + y + '+1/2'


PLANE_GROUPS = {  # number: (Hermann–Mauguin, orbifold, general positions as in International Tables vol. A)
    1: ('p1', 'o', ['x,y']),
    2: ('p2', '2222', ['x,y', '-x,-y']),
    3: ('pm', '**', ['x,y', '-x,y']),
    4: ('pg', 'xx', ['x,y', '-x,y+1/2']),
    5: ('cm', '*x', _C(['x,y', '-x,y'])),
    6: ('p2mm', '*2222', ['x,y', '-x,-y', '-x,y', 'x,-y']),
    7: ('p2mg', '22*', ['x,y', '-x,-y', '-x+1/2,y', 'x+1/2,-y']),
    8: ('p2gg', '22x', ['x,y', '-x,-y', '-x+1/2,y+1/2', 'x+1/2,-y+1/2']),
    9: ('c2mm', '2*22', _C(['x,y', '-x,-y', '-x,y', 'x,-y'])),
    10: ('p4', '442', _P4),
    11: ('p4mm', '*442', _P4 + ['-x,y', 'x,-y', 'y,x', '-y,-x']),
    12: ('p4gm', '4*2', _P4 + ['-x+1/2,y+1/2', 'x+1/2,-y+1/2', 'y+1/2,x+1/2', '-y+1/2,-x+1/2']),
    13: ('p3', '333', _P3),
    14: ('p3m1', '*333', _P3 + ['-y,-x', '-x+y,y', 'x,x-y']),
    15: ('p31m', '3*3', _P3 + ['y,x', 'x-y,-y', '-x,-x+y']),
    16: ('p6', '632', _P6),
    17: ('p6mm', '*632', _P6 + ['-y,-x', '-x+y,y', 'x,x-y', 'y,x', 'x-y,-y', '-x,-x+y']),
}


def load_plane_groups():
    return {n: reference(tr, number=n, symbol=hm, orbifold=orb) for n, (hm, orb, tr) in PLANE_GROUPS.items()}


# -------------------------------------------------------------------------------------------------- identification
def identify(ops, lat, refs, Q=None, coef=3):
    """Every tabulated group that some affine change of coordinates carries onto the given group.
    ops: the group's elements modulo lat. Returns [(number, B, o)]: the tabulated operation X -> W X + w is the
    given group's x -> M x + t with M = B W B^-1, t = B w + o - M o (x = B X + o)."""
    T, reps = summary(ops, lat, Q)
    invL = invariants(T, reps)
    a0, b0 = T.basis
    short = [v for v in T.window(-coef, coef) if v != (O, O)]
    cov = T.covol()
    hits = []
    for n, R in refs.items():
        if R['inv'] != invL:
            continue
        found = None
        for a in short:
            if found:
                break
            for b in short:
                if abs(cross(a, b)) != R['c'] * cov:
                    continue
                B = ((a[0], b[0]), (a[1], b[1]))
                Bi = minv(B)
                conj = []
                for (W, w, s) in R['ops']:
                    M = mm(mm(B, W), Bi)
                    if (M, s) not in reps:
                        conj = None
                        break
                    conj.append((M, mv(B, w), s))
                if conj is None:
                    continue
                piv = next((c for c in conj if c[0] != I2 and det2(c[0]) == 1), None) \
                    or next((c for c in conj if c[0] != I2), None)
                if piv is None:
                    cands = [(O, O)]
                else:
                    M, Bw, s = piv
                    r = vsub(reps[(M, s)], Bw)
                    cands = []
                    for w in T.window(-2, 2):
                        rt = vadd(r, w)
                        if det2(M) == 1:
                            cands.append(mv(minv(msub(I2, M)), rt))
                        elif vadd(rt, mv(M, rt)) == (O, O):
                            cands.append(vscale(F(1, 2), rt))
                for o in cands:
                    if all(T.contains(vsub(vadd(Bw, vsub(o, mv(M, o))), reps[(M, s)])) for (M, Bw, s) in conj):
                        found = (B, o)
                        break
                if found:
                    break
        if found:
            hits.append((n, found[0], found[1]))
    return hits


def kind(ops):
    """one-sided (every s = +1), grey (the layer's own mirror is in it) or black-white."""
    if all(s == 1 for (M, t, s) in ops):
        return 'one-sided'
    return 'black-white'


def projection(ops, lat):
    """The plane group under a layer group: the same elements with the sides forgotten (modulo lat)."""
    return set(key((M, t, 1), lat) for (M, t, s) in ops)


# ------------------------------------------------------------------------------------------------------ self-test
if __name__ == '__main__':
    import time
    t0 = time.time()
    layers = load_layer_groups()
    planes = load_plane_groups()
    print('80 layer groups read from sources/pyxtal/layer.csv: each list of general positions is a group modulo its cell')
    # every tabulated group is found as itself and as no other
    bad = 0
    for n, R in layers.items():
        hits = [h[0] for h in identify(R['ops'], UNIT, layers)]
        if hits != [n]:
            bad += 1
            print('  layer group', n, R['symbol'], 'is identified as', hits)
    print('self-test, layer groups: each of the 80 is carried onto itself and onto no other:', 'yes' if not bad else 'NO (%d fail)' % bad)
    bad = 0
    for n, R in planes.items():
        hits = [h[0] for h in identify(R['ops'], UNIT, planes)]
        if hits != [n]:
            bad += 1
            print('  plane group', n, R['symbol'], 'is identified as', hits)
    print('self-test, plane groups: each of the 17 is carried onto itself and onto no other:', 'yes' if not bad else 'NO (%d fail)' % bad)
    # one-sided / grey / black-white among the 80, and the plane group under each
    tally = {'one-sided': [], 'grey': [], 'black-white': []}
    under = {}
    for n, R in layers.items():
        grey = any(M == I2 and s == -1 and UNIT.contains(t) for (M, t, s) in R['ops'])
        k = 'grey' if grey else kind(R['ops'])
        tally[k].append(n)
        hits = identify(projection(R['ops'], UNIT), UNIT, planes)
        under[n] = [h[0] for h in hits]
    for k, v in tally.items():
        print('%-11s %2d: %s' % (k, len(v), ' '.join(str(n) for n in v)))
    amb = [n for n, h in under.items() if len(h) != 1]
    print('plane group under each layer group found uniquely:', 'yes' if not amb else 'NO: %s' % amb)
    by = {}
    for n, h in under.items():
        by.setdefault(h[0], []).append(n)
    for p in sorted(by):
        print('  under %-5s %-6s: %s' % (planes[p]['symbol'], planes[p]['orbifold'], ' '.join('%d %s' % (n, layers[n]['symbol']) for n in by[p])))
    print('%.1f s' % (time.time() - t0))
