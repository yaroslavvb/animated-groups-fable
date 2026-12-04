#!/usr/bin/env python3
"""sphere_check.py — the alternation theorem on the sphere, for three arrangements of great circles, exactly.

  octahedral        the 3 coordinate great circles (the faces: 8 triangles); symmetry group *432, order 48
  cuboctahedral     the 4 great circles across the cube's diagonals (3.4.3.4);  symmetry group *432, order 48
  icosidodecahedral the 6 great circles across the icosahedron's 5-fold axes (3.5.3.5); *532, order 120

For each: the alternating interlacing by rule R (checkerboard colouring of the faces), a check that it alternates
along every circle, then for EVERY element g of the full symmetry group of the arrangement the sign eps(g) (does g
carry the strand on top to the strand on top, at every crossing, or to the strand underneath, at every crossing)
and the comparison with det(g) * kappa(g).

In the shell r in (1 - d, 1 + d) of space the pairs (g, +1) are the isometries of space that keep the woven link;
(g, -1) would swap inside and outside. So the symmetry group of the link is ker(eps).

Numbers are a + b sqrt5 with rational a, b (pairs of Fractions).  Run:  python3 sphere_check.py   (a few seconds)
"""
from fractions import Fraction as F
from functools import cmp_to_key
from itertools import permutations, product
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
Z, ONE = (F(0), F(0)), (F(1), F(0))


def num(a, b=0):
    return (F(a), F(b))


def add(x, y):
    return (x[0] + y[0], x[1] + y[1])


def sub(x, y):
    return (x[0] - y[0], x[1] - y[1])


def mul(x, y):
    return (x[0] * y[0] + 5 * x[1] * y[1], x[0] * y[1] + x[1] * y[0])


def sign(x):
    a, b = x
    if a >= 0 and b >= 0:
        return 1 if (a > 0 or b > 0) else 0
    if a <= 0 and b <= 0:
        return -1
    d = a * a - 5 * b * b                       # a and b of opposite signs
    return (1 if d > 0 else -1) * (1 if a > 0 else -1)


def dot(u, v):
    r = Z
    for a, b in zip(u, v):
        r = add(r, mul(a, b))
    return r


def crossp(u, v):
    return (sub(mul(u[1], v[2]), mul(u[2], v[1])), sub(mul(u[2], v[0]), mul(u[0], v[2])), sub(mul(u[0], v[1]), mul(u[1], v[0])))


def vadd3(u, v):
    return tuple(add(a, b) for a, b in zip(u, v))


def scale(c, u):
    return tuple(mul(c, a) for a in u)


def mat_mul(A, B):
    return tuple(tuple(dot(A[i], [B[k][j] for k in range(3)]) for j in range(3)) for i in range(3))


def mat_vec(A, v):
    return tuple(dot(A[i], v) for i in range(3))


def det3(A):
    return dot(A[0], crossp(A[1], A[2]))


I3 = tuple(tuple(ONE if i == j else Z for j in range(3)) for i in range(3))


def generate(gens, limit=200):
    seen = {I3}
    queue = [I3]
    while queue:
        g = queue.pop()
        for h in gens:
            k = mat_mul(g, h)
            if k not in seen:
                seen.add(k)
                queue.append(k)
                assert len(seen) <= limit, 'the generators do not give a finite group of the expected size'
    return seen


def same_ray(p, q):
    return all(sign(c) == 0 for c in crossp(p, q)) and sign(dot(p, q)) > 0


def study(name, normals, group):
    n = len(normals)
    # the group carries the circles to themselves
    perm = {}
    for g in group:
        sg = []
        for v in normals:
            w = mat_vec(g, v)
            js = [j for j, u in enumerate(normals) if all(sign(c) == 0 for c in crossp(w, u))]
            assert len(js) == 1, 'the group does not keep the arrangement'
            sg.append(js[0])
        perm[g] = sg
    # crossings: two for each pair of circles; no third circle through one
    X = []
    for i in range(n):
        for j in range(i + 1, n):
            p = crossp(normals[i], normals[j])
            for q in (p, scale(num(-1), p)):
                assert sum(1 for v in normals if sign(dot(v, q)) == 0) == 2, 'three circles through a point'
                X.append((q, i, j))
    x0 = (num(F(1, 7)), num(F(2, 11)), num(F(5, 13)))
    assert all(sign(dot(v, mat_vec(g, x0))) != 0 for v in normals for g in group)
    side = lambda x: [sign(dot(v, x)) for v in normals]
    s0 = side(x0)
    parted = lambda x: sum(1 for a, b in zip(side(x), s0) if a != b)
    eta = num(F(1, 1000))
    over = []
    for (p, i, j) in X:
        ti, tj = crossp(normals[i], p), crossp(normals[j], p)
        y = vadd3(p, scale(eta, vadd3(ti, tj)))
        y2 = vadd3(p, scale(num(F(1, 7000)), vadd3(ti, tj)))
        assert all(c != 0 for c in side(y)) and side(y) == side(y2)
        black = parted(y) % 2 == 1
        first = i if sign(dot(crossp(ti, tj), p)) > 0 else j          # the circle that turns counterclockwise (seen from outside) through this corner
        over.append(first if black else (j if first == i else i))
    # alternation along each circle
    bad = pairs = 0
    for i in range(n):
        on = [k for k, (p, a, b) in enumerate(X) if i in (a, b)]
        e = X[on[0]][0]
        u = crossp(normals[i], e)

        def cmp(a, b):
            xa, ya, xb, yb = dot(X[a][0], e), dot(X[a][0], u), dot(X[b][0], e), dot(X[b][0], u)
            ha = 0 if (sign(ya) > 0 or (sign(ya) == 0 and sign(xa) > 0)) else 1
            hb = 0 if (sign(yb) > 0 or (sign(yb) == 0 and sign(xb) > 0)) else 1
            if ha != hb:
                return ha - hb
            return -sign(sub(mul(xa, yb), mul(xb, ya)))
        on.sort(key=cmp_to_key(cmp))
        st = [over[k] == i for k in on]
        for a in range(len(st)):
            pairs += 1
            bad += st[a] == st[(a + 1) % len(st)]
    # eps for every element of the group
    eps, kap, dets = {}, {}, {}
    for g in group:
        votes = set()
        for k, (p, i, j) in enumerate(X):
            q = mat_vec(g, p)
            m = next(l for l, (r, a, b) in enumerate(X) if same_ray(q, r))
            votes.add(1 if over[m] == perm[g][over[k]] else -1)
        assert len(votes) == 1, 'an element that is neither a symmetry nor a symmetry with a turn'
        eps[g] = votes.pop()
        kap[g] = -1 if sum(1 for a, b in zip(side(mat_vec(g, x0)), s0) if a != b) % 2 else 1
        dets[g] = sign(det3(g))
    agree = sum(1 for g in group if eps[g] == dets[g] * kap[g])
    ker = [g for g in group if eps[g] == 1]
    minus = tuple(tuple(num(-1) if i == j else Z for j in range(3)) for i in range(3))
    res = dict(name=name, circles=n, crossings=len(X), faces=len(X) + 2, alternation=dict(defects=bad, pairs=pairs),
               group_order=len(group), eps_equals_det_kappa=dict(agree=agree, of=len(group)),
               kernel_order=len(ker), kernel_proper=sum(1 for g in ker if dets[g] == 1), kernel_improper=sum(1 for g in ker if dets[g] == -1),
               eps_of_antipodal_map=eps.get(minus), antipodal_in_kernel=minus in ker,
               reflections_keeping=sum(1 for g in group if dets[g] == -1 and mat_mul(g, g) == I3 and g != minus and eps[g] == 1),
               reflections_turning=sum(1 for g in group if dets[g] == -1 and mat_mul(g, g) == I3 and g != minus and eps[g] == -1),
               chiral=all(eps[g] == dets[g] for g in group))
    return res


if __name__ == '__main__':
    # *432: the 48 signed permutation matrices
    oh = set()
    for pm in permutations(range(3)):
        for sg in product((1, -1), repeat=3):
            oh.add(tuple(tuple(num(sg[i]) if pm[i] == j else Z for j in range(3)) for i in range(3)))
    # *532: generated by a turn of 72 degrees about (0, 1, phi), the cyclic permutation of the coordinates, and -1
    phi = num(F(1, 2), F(1, 2))
    h = num(F(1, 2))
    S = tuple(tuple(mul(h, c) for c in row) for row in ((sub(phi, ONE), sub(Z, phi), ONE), (phi, ONE, sub(phi, ONE)), (num(-1), sub(phi, ONE), phi)))
    P = ((Z, ONE, Z), (Z, Z, ONE), (ONE, Z, Z))
    M1 = tuple(tuple(num(-1) if i == j else Z for j in range(3)) for i in range(3))
    assert mat_mul(S, tuple(zip(*S))) == I3 and sign(det3(S)) == 1
    S5 = S
    for _ in range(4):
        S5 = mat_mul(S5, S)
    assert S5 == I3 and S != I3
    ih = generate([S, P, M1])
    assert len(ih) == 120 and len(oh) == 48
    one, zero, m1 = ONE, Z, num(-1)
    cases = [
        ('octahedral: 3 great circles', [(one, zero, zero), (zero, one, zero), (zero, zero, one)], oh),
        ('cuboctahedral: 4 great circles', [(one, one, one), (m1, one, one), (one, m1, one), (one, one, m1)], oh),
        ('icosidodecahedral: 6 great circles', [(zero, one, phi), (zero, one, sub(Z, phi)), (phi, zero, one), (sub(Z, phi), zero, one),
                                                (one, phi, zero), (one, sub(Z, phi), zero)], ih),
    ]
    out = []
    for name, normals, group in cases:
        r = study(name, normals, group)
        out.append(r)
        print('%-36s %2d crossings, %2d faces; alternates: %s; group of order %3d: eps = det·kappa on %d of %d; ker eps: order %d (%d proper, %d improper); eps(antipodal map) = %+d; mirrors that keep / turn: %d / %d; chiral: %s' % (
            name, r['crossings'], r['faces'], 'yes' if r['alternation']['defects'] == 0 else 'NO', r['group_order'],
            r['eps_equals_det_kappa']['agree'], r['eps_equals_det_kappa']['of'], r['kernel_order'], r['kernel_proper'], r['kernel_improper'],
            r['eps_of_antipodal_map'], r['reflections_keeping'], r['reflections_turning'], r['chiral']))
        assert r['alternation']['defects'] == 0 and r['eps_equals_det_kappa']['agree'] == r['group_order']
    with open(os.path.join(HERE, 'sphere_check.json'), 'w') as fh:
        json.dump(out, fh, indent=1)
    print('wrote sphere_check.json')
