#!/usr/bin/env python3
"""Intersection numbers of simple closed geodesics on the flat torus and on the
flat pillowcase, counted directly, against |ps - qr| and 2|ps - qr|.

usage:  python3 slopes_check.py > slopes_check.out.txt        (a few seconds)

Torus  T = R^2 / (2Z)^2.  The closed geodesic of slope p/q through a point a is
the image of t -> a + t (q, p), 0 <= t < 2  (gcd(p, q) = 1, so it closes up at
t = 2 and not before).
Pillowcase  P = T / (x -> -x): a sphere with four cone points of angle pi, the
classes of (0,0), (1,0), (0,1), (1,1).  If the line through a misses Z^2, the
two closed lines through a and -a are disjoint and together are the full
preimage of ONE simple closed geodesic of P, of slope p/q.
Crossings on T are found exactly, in rational arithmetic, by solving
a + t v = b + u w + (2m, 2n) for every (m, n) that can occur.
Crossings on P are the crossings on T of the two preimages, counted up to
x -> -x.

Part 1: all pairs of distinct slopes with |p|, |q| <= 4, generic positions.
Part 2: the three curves of slopes 0, 1, infinity placed half way between the
        cone points: where they cross.  On the flat pillowcase this position is
        a choice (each class has a band of parallel geodesics); on a hyperbolic
        four-holed sphere with equal ends Hu and Tan (2014) prove it is forced.
"""
from fractions import Fraction as F
from math import gcd


def closed_line_crossings(a, v, b, w):
    """points of T where the closed lines a + t v and b + u w meet (0 <= t, u < 2)"""
    det = -v[0] * w[1] + w[0] * v[1]
    assert det != 0
    pts = set()
    M = abs(v[0]) + abs(w[0]) + 2
    N = abs(v[1]) + abs(w[1]) + 2
    for m in range(-M, M + 1):
        for n in range(-N, N + 1):
            c0 = b[0] - a[0] + 2 * m
            c1 = b[1] - a[1] + 2 * n
            t = F(-c0 * w[1] + w[0] * c1, det)
            u = F(v[0] * c1 - v[1] * c0, det)
            if 0 <= t < 2 and 0 <= u < 2:
                pts.add(((a[0] + t * v[0]) % 2, (a[1] + t * v[1]) % 2))
    return pts


def misses_cone_points(a, v):
    """the line a + t v passes through no point of Z^2"""
    return (v[0] * a[1] - v[1] * a[0]).denominator != 1


def pillow_class(x):
    """a point of P as the smaller of x and -x in T"""
    y = ((-x[0]) % 2, (-x[1]) % 2)
    return min(x, y)


def pillow_crossings(a, v, b, w):
    assert misses_cone_points(a, v) and misses_cone_points(b, w)
    na = (-a[0], -a[1])
    nb = (-b[0], -b[1])
    up = set()
    total = 0
    for p in (a, na):
        for q in (b, nb):
            s = closed_line_crossings(p, v, q, w)
            total += len(s)
            up |= s
    assert total == len(up), "the four sets of crossings on T overlap"
    assert all(x[0].denominator != 1 or x[1].denominator != 1 for x in up), "a crossing at a cone point"
    return {pillow_class(x) for x in up}, len(up)


def slopes(bound):
    out = []
    for q in range(0, bound + 1):
        for p in range(-bound, bound + 1):
            if (q, p) == (0, 0) or gcd(q, abs(p)) != 1:
                continue
            if q == 0 and p != 1:
                continue
            out.append((q, p))            # direction (q, p): slope p/q; (0, 1) is infinity
    return out


def name(v):
    return "inf" if v[0] == 0 else ("%d" % v[1] if v[0] == 1 else "%d/%d" % (v[1], v[0]))


def part1():
    a = (F(1, 7), F(2, 11))
    b = (F(3, 13), F(5, 17))
    S = slopes(4)
    pairs = [(v, w) for i, v in enumerate(S) for w in S[i + 1:]]
    bad_T = bad_P = 0
    shown = 0
    print("PART 1  generic positions a = (1/7, 2/11), b = (3/13, 5/17)")
    print("slope  slope   |ps-qr|   crossings on T   crossings on P   2|ps-qr|")
    for v, w in pairs:
        d = abs(v[1] * w[0] - v[0] * w[1])
        nT = len(closed_line_crossings(a, v, b, w))
        on_P, lifted = pillow_crossings(a, v, b, w)
        bad_T += nT != d
        bad_P += len(on_P) != 2 * d or lifted != 4 * d
        if shown < 12 and (v, w) in (((1, 0), (0, 1)), ((1, 0), (1, 1)), ((0, 1), (1, 1)), ((1, 0), (1, 2)),
                                     ((1, 0), (2, 1)), ((1, 1), (1, -1)), ((1, 2), (2, 1)), ((2, 1), (3, 4)),
                                     ((1, -3), (4, 3)), ((3, 2), (4, -1)), ((1, 0), (1, 4)), ((2, 3), (3, -4))):
            print("%-6s %-6s  %-8d  %-15d  %-15d  %d" % (name(v), name(w), d, nT, len(on_P), 2 * d))
            shown += 1
    print("slopes with |p|, |q| <= 4: %d   pairs tested: %d" % (len(S), len(pairs)))
    print("torus:      crossings != |ps-qr|   in %d pairs" % bad_T)
    print("pillowcase: crossings != 2|ps-qr|  in %d pairs" % bad_P)


def part2():
    h = F(1, 2)
    curves = {"0": ((0, h), (1, 0)), "inf": ((h, 0), (0, 1)), "1": ((h, 0), (1, 1))}
    centres = {"translation (1,0)": {pillow_class((h, F(0))), pillow_class((h, F(1)))},
               "translation (0,1)": {pillow_class((F(0), h)), pillow_class((F(1), h))},
               "translation (1,1)": {pillow_class((h, h)), pillow_class((h, 3 * h))}}
    print()
    print("PART 2  slopes 0, 1, infinity half way between the cone points of the pillowcase")
    print("the extra symmetries of the flat pillowcase are the translations by (1,0), (0,1), (1,1);")
    print("each acts on P as a half turn with two fixed points:")
    for k in centres:
        print("  %s: %s" % (k, sorted("(%s, %s)" % p for p in centres[k])))
    allpts = []
    names = list(curves)
    for i, x in enumerate(names):
        for y in names[i + 1:]:
            (a, v), (b, w) = curves[x], curves[y]
            pts, _ = pillow_crossings(a, v, b, w)
            where = [k for k in centres if pts == centres[k]]
            allpts += list(pts)
            print("  slope %-3s x slope %-3s: %d crossings %s = the fixed points of the %s"
                  % (x, y, len(pts), sorted("(%s, %s)" % p for p in pts), where[0] if where else "NONE"))
    print("crossings in all: %d, distinct points: %d (so no point lies on all three curves)"
          % (len(allpts), len(set(allpts))))
    print("vertices 6, edges 12 (four ends at each vertex), so faces = 2 - 6 + 12 = 8: the octahedral arrangement")


if __name__ == "__main__":
    part1()
    part2()
