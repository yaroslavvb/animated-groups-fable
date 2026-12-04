#!/usr/bin/env python3
"""Riemann-Hurwitz check of the inclusions of Fuchsian signatures quoted in the report.

usage:  python3 -I euler_check.py > euler_check.out.txt        (well under a second)

For a signature (g; m1, ..., mr) the orbifold Euler characteristic is

    chi = 2 - 2g - sum over i of (1 - 1/mi)            (a cusp is the case 1/mi = 0),

a subgroup of index N has chi(subgroup) = N * chi(group), and the Teichmueller space has
complex dimension 3g - 3 + r.  Every group of the smaller signature lies in a group of the
larger one (a pair of Singerman's list) only if the two dimensions are equal; when the
larger one is smaller, the inclusion holds for special shapes only.

This checks the arithmetic of the indices, nothing more: it does not prove that an inclusion
exists.  The pairs and indices are those read in [AQR17, Table 1] and [BCI26]; the last row is
the brief's sentence, not a source's.
"""
from fractions import Fraction as F

CUSP = "cusp"
TOP = 60  # orders are tried up to this, and then the cusp


def chi(g, ms):
    s = F(2 - 2 * g)
    for m in ms:
        s -= F(1) if m == CUSP else 1 - F(1, m)
    return s


def dim(g, ms):
    return 3 * g - 3 + len(ms)


def times(k, m):
    return CUSP if m == CUSP else k * m


def show(sig):
    g, ms = sig
    return "(%d; %s)" % (g, ", ".join("inf" if m == CUSP else str(m) for m in ms) or "-")


def orders(lowest):
    return list(range(lowest, TOP + 1)) + [CUSP]


# name, source, index, parameters as (name, lowest value) pairs, extra condition,
# the smaller signature and the larger one as functions of the parameters
ROWS = [
    ("oo in 222222", "[AQR17] Table 1", 2, [], None,
     lambda: (2, []), lambda: (0, [2, 2, 2, 2, 2, 2])),
    ("o tt in 2222t", "[AQR17] Table 1", 2, [("t", 2)], None,
     lambda t: (1, [t, t]), lambda t: (0, [2, 2, 2, 2, t])),
    ("o t in 222(2t)", "[BCI26] line N3", 2, [("t", 2)], None,
     lambda t: (1, [t]), lambda t: (0, [2, 2, 2, times(2, t)])),
    ("tttt in 222t", "[AQR17] Table 1", 4, [("t", 3)], None,
     lambda t: (0, [t, t, t, t]), lambda t: (0, [2, 2, 2, t])),
    ("ttuu in 22tu", "[AQR17] Table 1", 2, [("t", 2), ("u", 2)],
     lambda t, u: t == CUSP or u == CUSP or t + u >= 5,
     lambda t, u: (0, [t, t, u, u]), lambda t, u: (0, [2, 2, t, u])),
    ("ttt in 33t", "[BCI26] line N6", 3, [("t", 4)], None,
     lambda t: (0, [t, t, t]), lambda t: (0, [3, 3, t])),
    ("ttt in 23(2t)", "[BCI26] line N7", 6, [("t", 4)], None,
     lambda t: (0, [t, t, t]), lambda t: (0, [2, 3, times(2, t)])),
    ("nnnn in 23(3n)", "the brief (A4)", 12, [("n", 3)], None,
     lambda n: (0, [n, n, n, n]), lambda n: (0, [2, 3, times(3, n)])),
]


def cases(params, cond):
    if not params:
        return [()]
    if len(params) == 1:
        out = [(a,) for a in orders(params[0][1])]
    else:
        out = [(a, b) for a in orders(params[0][1]) for b in orders(params[1][1])]
    return [c for c in out if cond is None or cond(*c)]


def main():
    print("index N against the orbifold Euler characteristic: chi(smaller) = N * chi(larger)?")
    print("orders up to %d, and cusps; dim = complex dimension of the Teichmueller space" % TOP)
    print()
    head = "%-16s %-17s %3s  %-36s %-12s %-9s %-12s %s"
    print(head % ("pair", "read in", "N", "first case: smaller in larger", "chi smaller",
                  "N * chi", "cases", "dim smaller, larger"))
    bad_total = 0
    case_total = 0
    for name, src, n, params, cond, small, big in ROWS:
        cs = cases(params, cond)
        bad = [c for c in cs if chi(*small(*c)) != n * chi(*big(*c))]
        hyper = [c for c in cs if chi(*small(*c)) < 0]
        bad_total += len(bad)
        case_total += len(cs)
        c0 = cs[0]
        s0, b0 = small(*c0), big(*c0)
        print(head % (name, src, n, "%s in %s" % (show(s0), show(b0)), chi(*s0), n * chi(*b0),
                      "%d, %d bad" % (len(cs), len(bad)),
                      "%d, %d%s" % (dim(*s0), dim(*b0), "" if dim(*s0) == dim(*b0) else "   NOT EQUAL")))
        if len(hyper) != len(cs):
            print("%-16s (%d of the cases are not hyperbolic: chi >= 0)" % ("", len(cs) - len(hyper)))
    print()
    print("cases in all: %d   cases in which the index disagrees with the Euler characteristics: %d"
          % (case_total, bad_total))
    print("pairs with equal dimensions: the first seven.  In the last the larger group is a triangle")
    print("group (dimension 0) and the smaller has dimension 1: the inclusion holds for special")
    print("shapes of nnnn only, so it is not a pair of the kind Singerman's list holds.")


main()
