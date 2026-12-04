#!/usr/bin/env python3
"""Check by direct computation what report.md says about classical fabrics,
so that no symmetry type in it rests on a hand calculation.

usage:  python3 check_weaves.py > check_weaves.out.txt      (about one second)

Part A  Square-grid fabrics: strands x = i and y = j, crossings at Z^2, exact
        integer arithmetic.  For each fabric it finds, among all isometries
        x -> A x + t of the grid (A in D4, t in Z^2),
          G1 = those that carry the fabric to itself (eps = +1) or to itself
               turned over (eps = -1),
          H1 = ker eps, the side-preserving ones,
        and names G1 and H1 among the 17 plane groups (the pair G1/H1 is
        Coxeter's symbol, used by Roth, Thomas and Farris).  For plain weave it
        also compares eps with det * kappa, kappa read off the checkerboard.
Part B  Alternating weaves on real line arrangements (floating point): the
        square grid again and the kagome arrangement.  The interlacing is made
        by the rule "the face on the right just before a crossing is black:
        this strand goes over"; eps, det and kappa are then measured for every
        element of the arrangement's symmetry group in a window.

Nothing is read from disk; the script has no input.
"""
import math

# ----------------------------------------------------------------- part A
I2 = (1, 0, 0, 1)
D4 = [(1, 0, 0, 1), (0, -1, 1, 0), (-1, 0, 0, -1), (0, 1, -1, 0),      # rotations
      (1, 0, 0, -1), (-1, 0, 0, 1), (0, 1, 1, 0), (0, -1, -1, 0)]      # reflections
ORBI = {"p1": "o", "p2": "2222", "pm": "**", "pg": "xx", "cm": "*x",
        "pmm": "*2222", "pmg": "22*", "pgg": "22x", "cmm": "2*22",
        "p4": "442", "p4m": "*442", "p4g": "4*2"}


def det(A):
    return A[0] * A[3] - A[1] * A[2]


def act(A, t, p):
    return (A[0] * p[0] + A[1] * p[1] + t[0], A[2] * p[0] + A[3] * p[1] + t[1])


def swaps(A):            # does A exchange the two strand directions?
    return A[0] == 0


# top(i, j) is True when the strand x = i lies over the strand y = j.
FABRICS = [
    ("plain weave (1,1)", 2, lambda i, j: (i + j) % 2 == 0),
    ("basket (2,2), rows in pairs", 4, lambda i, j: ((i // 2) + (j // 2)) % 2 == 0),
    ("twill (2,1)", 3, lambda i, j: (i - j) % 3 == 0),
    ("twill (3,1)", 4, lambda i, j: (i - j) % 4 == 0),
    ("twill (2,2)", 4, lambda i, j: (i - j) % 4 in (0, 1)),
    ("twill (3,2)", 5, lambda i, j: (i - j) % 5 in (0, 1)),
    ("twill (3,3)", 6, lambda i, j: (i - j) % 6 in (0, 1, 2)),
    ("square satin (5,2)", 5, lambda i, j: (j - 2 * i) % 5 == 0),
]
# What the opened sources give.  Layer group: Liu, O'Keeffe, Treacy, Yaghi 2018,
# Table 1 (wva, wvc, wvb, wve, wvd, wvf, wvg); projection of that layer group:
# Mahmoudi, Dresselhaus, Dimitriyev, arXiv:2512.05149v2, table of the 80 groups.
# Satin: Thomas 2010 ("no axes"), species 36, type pair p4/p2 (no layer symbol).
SOURCED = {
    "plain weave (1,1)": ("p4/nbm", "p4m"),
    "basket (2,2), rows in pairs": ("p4/nbm", "p4m"),
    "twill (2,1)": ("c222", "cmm"),
    "twill (3,1)": ("p222", "pmm"),
    "twill (2,2)": ("pbaa", "pmg"),
    "twill (3,2)": ("c222", "cmm"),
    "twill (3,3)": ("pban", "cmm"),
    "square satin (5,2)": ("(none given)", "p4"),
}


def eps_grid(A, t, top, N):
    """+1 / -1 if x -> A x + t keeps / exchanges 'who is on top' at every
    crossing of one period cell, 0 if it does neither."""
    seen = set()
    for i in range(N):
        for j in range(N):
            v = top(i, j)
            i2, j2 = act(A, t, (i, j))
            v_img = (not v) if swaps(A) else v   # image of the upper strand: is it an x = const strand?
            seen.add(1 if top(i2, j2) == v_img else -1)
            if len(seen) == 2:
                return 0
    return seen.pop()


def plane_group(S):
    """Name of a subgroup of D4 x| Z^2 from the list S of its elements (A, t)
    with t in a box [-2N, 2N]^2 (N Z^2 inside the group)."""
    T = {t for (A, t) in S if A == I2}
    P = {A for (A, t) in S}
    refl = [A for A in P if det(A) == -1]
    mirror = {A: False for A in refl}
    essential = {A: False for A in refl}       # a glide whose axis is not a mirror
    for (A, t) in S:
        if det(A) != -1:
            continue
        s = (A[0] * t[0] + A[1] * t[1] + t[0], A[2] * t[0] + A[3] * t[1] + t[1])  # g^2 = translation by s
        if s == (0, 0):
            mirror[A] = True
        elif s[0] % 2 or s[1] % 2 or (s[0] // 2, s[1] // 2) not in T:
            essential[A] = True
    nm = sum(mirror.values())
    ne = sum(essential.values())
    if len(P) == 1:
        return "p1"
    if not refl:
        return {2: "p2", 4: "p4"}[len(P)]
    if len(P) == 2:
        return "pg" if nm == 0 else ("cm" if ne else "pm")
    if len(P) == 4:
        return "pgg" if nm == 0 else ("pmg" if nm == 1 else ("cmm" if ne else "pmm"))
    return "p4m" if nm == 4 else "p4g"


def part_a():
    print("PART A  square-grid fabrics: G1 (projection), H1 (side-preserving), Coxeter pair G1/H1")
    print("%-30s %-3s %-12s %-12s %-22s %s" % ("fabric", "N", "G1", "H1", "source: layer group", "source: projection"))
    ok = True
    for name, N, top in FABRICS:
        box = range(-2 * N, 2 * N + 1)
        G1, H1 = [], []
        for A in D4:
            for tx in box:
                for ty in box:
                    e = eps_grid(A, (tx, ty), top, N)
                    if e:
                        G1.append((A, (tx, ty)))
                        if e == 1:
                            H1.append((A, (tx, ty)))
        g, h = plane_group(G1), plane_group(H1)
        pair = g + "/" + (h if len(H1) < len(G1) else "-")
        layer, proj = SOURCED[name]
        agree = (g == proj)
        ok = ok and agree
        print("%-30s %-3d %-12s %-12s %-22s %-6s %s" % (
            name, N, "%s (%s)" % (g, ORBI[g]), "%s (%s)" % (h, ORBI[h]), layer, proj,
            "agrees" if agree else "DISAGREES"))
        print("%-30s     Coxeter pair %s" % ("", pair))
    print("all computed G1 equal the sourced projections:", ok)
    print()

    # plain weave: named elements, and eps against det * kappa for the whole window
    name, N, top = FABRICS[0]
    p0 = (0.25, 0.4)

    def kappa(A, t):
        q = act(A, t, p0)
        c0 = (math.floor(p0[0]) + math.floor(p0[1])) % 2
        c1 = (math.floor(q[0]) + math.floor(q[1])) % 2
        return 1 if c0 == c1 else -1

    named = [
        ("quarter turn about a crossing (0,0)", (0, -1, 1, 0), (0, 0)),
        ("quarter turn about a hole centre (1/2,1/2)", (0, -1, 1, 0), (1, 0)),
        ("half turn about a crossing (0,0)", (-1, 0, 0, -1), (0, 0)),
        ("half turn about a hole centre (1/2,1/2)", (-1, 0, 0, -1), (1, 1)),
        ("half turn about a strand midpoint (1/2,0)", (-1, 0, 0, -1), (1, 0)),
        ("mirror along a strand, y = 0", (1, 0, 0, -1), (0, 0)),
        ("mirror between strands, y = 1/2", (1, 0, 0, -1), (0, 1)),
        ("diagonal mirror, y = x", (0, 1, 1, 0), (0, 0)),
        ("diagonal glide, (x,y) -> (y+1, x)", (0, 1, 1, 0), (1, 0)),
        ("translation by one strand, (1,0)", (1, 0, 0, 1), (1, 0)),
        ("translation (1,1)", (1, 0, 0, 1), (1, 1)),
    ]
    print("plain weave, named elements:            eps  det  kappa  det*kappa")
    for label, A, t in named:
        e, d, k = eps_grid(A, t, top, N), det(A), kappa(A, t)
        print("  %-44s %+d   %+d   %+d     %+d" % (label, e, d, k, d * k))
    cases, bad = {}, 0
    for A in D4:
        for tx in range(-4, 5):
            for ty in range(-4, 5):
                e, d, k = eps_grid(A, (tx, ty), top, N), det(A), kappa(A, (tx, ty))
                cases[(e, d, k)] = cases.get((e, d, k), 0) + 1
                bad += (e != d * k)
    print("plain weave, all %d elements with |t| <= 4: eps != det*kappa in %d cases" % (sum(cases.values()), bad))
    print("  cases (eps, det, kappa): count ->", ", ".join("(%+d,%+d,%+d): %d" % (c + (n,)) for c, n in sorted(cases.items())))
    print()


# ----------------------------------------------------------------- part B
def dot(a, b):
    return a[0] * b[0] + a[1] * b[1]


def mat(A, v):
    return (A[0] * v[0] + A[1] * v[1], A[2] * v[0] + A[3] * v[1])


class Arrangement:
    """Lines n_f . x = k + shift for the unit normals n_f and |k| <= M."""

    def __init__(self, normals, shift, M):
        self.normals, self.shift, self.M = normals, shift, M
        self.lines = [(f, n, k + shift) for f, n in enumerate(normals) for k in range(-M, M + 1)]

    def colour(self, p):
        return sum(1 for (f, n, d) in self.lines if dot(n, p) > d) % 2

    def crossings(self, R):
        out = []
        L = self.lines
        for a in range(len(L)):
            for b in range(a + 1, len(L)):
                (f1, n1, d1), (f2, n2, d2) = L[a], L[b]
                if f1 == f2:
                    continue
                D = n1[0] * n2[1] - n1[1] * n2[0]
                c = ((d1 * n2[1] - d2 * n1[1]) / D, (n1[0] * d2 - n2[0] * d1) / D)
                if math.hypot(*c) < R:
                    out.append((c, n1, n2))
        return out

    def first_is_over(self, c, n1):
        """Rule: go along the first strand towards c; the face on the right
        just before c is black (colour 1): the first strand goes over."""
        u = (-n1[1], n1[0])
        r = (u[1], -u[0])
        q = (c[0] - 1e-3 * u[0] + 1e-5 * r[0], c[1] - 1e-3 * u[1] + 1e-5 * r[1])
        return self.colour(q) == 1

    def is_symmetry(self, A, t):
        for (f, n, d) in self.lines:
            if abs(d) > 3:
                continue
            n2 = mat(A, n)
            d2 = d + dot(n2, t)
            hit = False
            for m in self.normals:
                for s in (1, -1):
                    if abs(n2[0] - s * m[0]) < 1e-9 and abs(n2[1] - s * m[1]) < 1e-9:
                        x = s * d2 - self.shift
                        hit = hit or abs(x - round(x)) < 1e-9
            if not hit:
                return False
        return True

    def eps(self, A, t, cross):
        seen = set()
        for (c, n1, n2) in cross:
            over = self.first_is_over(c, n1)
            c2 = (mat(A, c)[0] + t[0], mat(A, c)[1] + t[1])
            over2 = self.first_is_over(c2, mat(A, n1))      # image of the first strand at the image crossing
            seen.add(1 if over == over2 else -1)
        return seen.pop() if len(seen) == 1 else 0

    def alternation_defects(self, cross):
        """Along every strand, consecutive crossings must be over, under, over ..."""
        per = {}
        for (c, n1, n2) in cross:
            o = self.first_is_over(c, n1)
            for n, over in ((n1, o), (n2, not o)):
                key = (round(n[0], 6), round(n[1], 6), round(dot(n, c), 6))
                per.setdefault(key, []).append((dot((-n[1], n[0]), c), over))
        bad = 0
        for lst in per.values():
            lst.sort()
            bad += sum(1 for a, b in zip(lst, lst[1:]) if a[1] == b[1])
        return bad


def rot(deg):
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    return (c, -s, s, c)


def mul(A, B):
    return (A[0] * B[0] + A[1] * B[2], A[0] * B[1] + A[1] * B[3],
            A[2] * B[0] + A[3] * B[2], A[2] * B[1] + A[3] * B[3])


def detf(A):
    return int(round(A[0] * A[3] - A[1] * A[2]))


def about(A, c):         # the isometry with linear part A fixing the point c
    Ac = mat(A, c)
    return (A, (c[0] - Ac[0], c[1] - Ac[1]))


def run_b(title, arr, point_group, lattice, named, R=3.0):
    cross = arr.crossings(R)
    p0 = (0.123, 0.071)
    print("%s: %d crossings within %.1f, alternation defects along strands: %d"
          % (title, len(cross), R, arr.alternation_defects(cross)))

    def measure(A, t):
        q = (mat(A, p0)[0] + t[0], mat(A, p0)[1] + t[1])
        k = 1 if arr.colour(q) == arr.colour(p0) else -1
        return arr.eps(A, t, cross), detf(A), k

    print("  named elements:                                   eps  det  kappa  det*kappa")
    for label, (A, t) in named:
        assert arr.is_symmetry(A, t), label
        e, d, k = measure(A, t)
        print("  %-48s %+d   %+d   %+d     %+d" % (label, e, d, k, d * k))
    cases, bad, notsym = {}, 0, 0
    for A in point_group:
        for t in lattice:
            if not arr.is_symmetry(A, t):
                notsym += 1
                continue
            e, d, k = measure(A, t)
            cases[(e, d, k)] = cases.get((e, d, k), 0) + 1
            bad += (e != d * k)
    print("  %d group elements tested (%d rejected as not symmetries): eps != det*kappa in %d cases"
          % (sum(cases.values()), notsym, bad))
    print("  cases (eps, det, kappa): count ->", ", ".join("(%+d,%+d,%+d): %d" % (c + (n,)) for c, n in sorted(cases.items())))
    print()


def part_b():
    print("PART B  alternating weaves made by the checkerboard rule on line arrangements")
    flipx = (1.0, 0.0, 0.0, -1.0)
    # square grid
    sq = Arrangement([(1.0, 0.0), (0.0, 1.0)], 0.0, 14)
    d4 = [rot(90 * k) for k in range(4)] + [mul(rot(90 * k), flipx) for k in range(4)]
    z2 = [(float(a), float(b)) for a in range(-2, 3) for b in range(-2, 3)]
    named = [
        ("quarter turn about a crossing", about(rot(90), (0.0, 0.0))),
        ("quarter turn about a hole centre", about(rot(90), (0.5, 0.5))),
        ("half turn about a strand midpoint", about(rot(180), (0.5, 0.0))),
        ("mirror along a strand (y = 0)", (flipx, (0.0, 0.0))),
        ("mirror between strands (y = 1/2)", (flipx, (0.0, 1.0))),
        ("diagonal mirror (y = x)", (mul(rot(90), flipx), (0.0, 0.0))),
        ("translation by one strand", (rot(0), (1.0, 0.0))),
    ]
    run_b("square grid (plain weave)", sq, d4, z2, named)
    # kagome: three families of lines, normals 120 degrees apart, offsets k + 1/2
    normals = [(math.cos(math.radians(90 + 120 * a)), math.sin(math.radians(90 + 120 * a))) for a in range(3)]
    kg = Arrangement(normals, 0.5, 14)
    d6 = [rot(60 * k) for k in range(6)] + [mul(rot(60 * k), flipx) for k in range(6)]
    v1, v2 = (2 / math.sqrt(3), 0.0), (1 / math.sqrt(3), 1.0)
    lat = [(a * v1[0] + b * v2[0], a * v1[1] + b * v2[1]) for a in range(-2, 3) for b in range(-2, 3)]
    tri = ((v1[0] + v2[0]) / 3, (v1[1] + v2[1]) / 3)
    named = [
        ("rotation by 60 deg about a hexagon centre", about(rot(60), (0.0, 0.0))),
        ("rotation by 120 deg about a triangle centre", about(rot(120), tri)),
        ("half turn about a crossing", about(rot(180), (v1[0] / 2, v1[1] / 2))),
        ("mirror parallel to a strand (through hexagons)", (flipx, (0.0, 0.0))),
        ("mirror across a strand (through crossings)", ((-1.0, 0.0, 0.0, 1.0), (0.0, 0.0))),
        ("translation by a lattice vector", (rot(0), v1)),
        ("glide: mirror y = 0 then a lattice vector", (flipx, v2)),
    ]
    run_b("kagome arrangement (triaxial weave)", kg, d6, lat, named)


if __name__ == "__main__":
    part_a()
    part_b()
