#!/usr/bin/env python3
"""count_check.py — brute-force checks of the alternation theorem and of the count of interlacings.

A. EXACTLY TWO. On a period torus of the square grid and of the kagome arrangement, every one of the 2^n
   interlacings (n crossings in the period) is tested for alternation along every strand. Where every loop of the
   torus crosses the strands an even number of times there must be exactly 2 alternating ones; where some loop
   crosses them an odd number of times, none.
B. STRANDS THAT DO NOT SEPARATE. The torus R^2/Z^2 with three closed geodesics of directions (1,0), (1,2), (1,4):
   every strand carries an even number of crossings, yet no interlacing alternates, because the loop (0,1)
   crosses the three strands 3 times; on the double cover along (0,1) there are again exactly 2.
C. THE COUNT. For the plane group G of each of the six fabrics (as found by weaves.py), acting on its own shadow:
   every character eps: G -> {+1,-1} is listed (homomorphisms of the finite group G / 2T, T the translations of
   G), and every one of the 2^n interlacings of the torus plane / 2T is tested against the generators of G. The
   number that have symmetry (G, eps) must be 2^m if eps(g) = -1 exactly for those g that fix a crossing and swap
   its two strands, for every crossing (m = number of orbits of crossings), and 0 otherwise.

Run:  python3 count_check.py     (about 2 s; writes count_check.json)
"""
from fractions import Fraction as F
from itertools import product
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from planegroups import O, ONE, I2, mv, vadd, vsub, det2, compose, key, Lattice, lattice_from  # noqa: E402
from weaves import Shadow, SQ, square_grid, kagome, fabrics, symmetry_group, linear_candidates  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))


def bit_index(shadow):
    return {x: k for k, x in enumerate(sorted(shadow.cross))}


def alternating_count(shadow):
    """How many of the 2^n interlacings of the period alternate along every strand. Bit c of a mask is 1 when the
    strand of the lower family is on top at crossing c."""
    idx = bit_index(shadow)
    cons = set()
    impossible = False
    for i, pts in shadow.strands():
        for a in range(len(pts)):
            p, q = pts[a], pts[(a + 1) % len(pts)]
            lo_p, lo_q = shadow.cross[p][0] == i, shadow.cross[q][0] == i      # is this strand the lower family there
            want = 1 ^ (lo_p != lo_q)                                         # b_p xor b_q that makes the two states differ
            if p == q:
                impossible = True                                             # a strand with one crossing: over, then over
            cons.add((idx[p], idx[q], want))
    n = len(idx)
    if impossible:
        return 0, n
    cons = sorted(cons)
    count = 0
    for b in range(1 << n):
        if all(((b >> p) ^ (b >> q)) & 1 == w for p, q, w in cons):
            count += 1
    return count, n


def with_period(shadow, basis):
    return Shadow(shadow.name, shadow.Q, shadow.fam, basis)


def loop_parities(shadow):
    """For each basis vector of the period: how many strands a path from x to x + v crosses."""
    x = shadow.base_points()[0]
    return [shadow.parted(x, vadd(x, v)) for v in shadow.lat.basis]


# ----------------------------------------------------------------------------------------------------------- C
def group_mod(ops, T2, period):
    """The plane group (sides forgotten) modulo the lattice T2. ops: its elements modulo the period lattice."""
    gens = [(M, t, 1) for (M, t, s) in ops] + [(I2, v, 1) for v in period.basis]
    idn = (I2, (O, O), 1)
    seen = {key(idn, T2)}
    queue = [key(idn, T2)]
    gens = [key(g, T2) for g in gens]
    while queue:
        g = queue.pop()
        for h in gens:
            k = key(compose(g, h), T2)
            if k not in seen:
                seen.add(k)
                queue.append(k)
    return seen


def generators(G, T2):
    gens, H = [], {key((I2, (O, O), 1), T2)}
    for g in sorted(G, key=lambda o: (o[0] != I2, det2(o[0]), o)):
        if g in H:
            continue
        gens.append(g)
        H = {key((I2, (O, O), 1), T2)}
        queue = list(H)
        while queue:
            a = queue.pop()
            for h in gens:
                k = key(compose(a, h), T2)
                if k not in H:
                    H.add(k)
                    queue.append(k)
        if len(H) == len(G):
            break
    return gens


def characters(G, gens, T2):
    """Every homomorphism G -> {+1,-1}: {signs on gens: {element: sign}}."""
    out = {}
    idn = key((I2, (O, O), 1), T2)
    for signs in product((1, -1), repeat=len(gens)):
        val = {idn: 1}
        queue = [idn]
        ok = True
        while queue and ok:
            a = queue.pop()
            for h, sg in zip(gens, signs):
                k = key(compose(a, h), T2)
                v = val[a] * sg
                if k not in val:
                    val[k] = v
                    queue.append(k)
                elif val[k] != v:
                    ok = False
                    break
        if ok:
            out[signs] = val
    return out


def perm_table(perm_bits, n):
    """Tables to permute the bits of an n-bit mask: bit c goes to bit perm_bits[c]."""
    chunks = []
    for lo in range(0, n, 8):
        tab = []
        for byte in range(256):
            v = 0
            for k in range(8):
                if byte >> k & 1 and lo + k < n:
                    v |= 1 << perm_bits[lo + k]
            tab.append(v)
        chunks.append((lo, tab))
    return chunks


def count_for_group(title, shadow0, sym):
    """Brute force over all interlacings of the torus plane / 2T against the characters of G."""
    ops = list(sym)
    T = lattice_from(list(shadow0.lat.basis) + [t for (M, t, s) in ops if M == I2], shadow0.Q)
    T2 = Lattice(tuple(2 * c for c in T.basis[0]), tuple(2 * c for c in T.basis[1]))
    sh = with_period(shadow0, T2.basis)
    idx = bit_index(sh)
    n = len(idx)
    G = group_mod(ops, T2, shadow0.lat)
    assert len(G) == 4 * len(ops) * T.covol() / shadow0.lat.covol()      # |G / 2T| = 4 |G / T|
    perms = dict(linear_candidates(sh))
    gens = generators(G, T2)
    chars = characters(G, gens, T2)
    # the action on crossings
    def image(g, x):
        return T2.reduce(vadd(mv(g[0], x), g[1]))
    # orbits of crossings and the test at the stabilisers
    orbit = {}
    for x in idx:
        if x in orbit:
            continue
        stack, orbit[x] = [x], x
        while stack:
            y = stack.pop()
            for g in gens:
                z = image(g, y)
                if z not in orbit:
                    orbit[z] = x
                    stack.append(z)
    m = len(set(orbit.values()))
    swaps = []                                         # (g, does it swap the two strands) for g fixing a crossing
    for x, (i, j) in sh.cross.items():
        for g in G:
            if image(g, x) == x:
                swaps.append((g, perms[g[0]][i] == j))
    predicted = {}
    for signs, val in chars.items():
        admissible = all((val[g] == -1) == sw for g, sw in swaps)
        predicted[signs] = (1 << m) if admissible else 0
    # brute force
    ones = (1 << n) - 1
    tabs, K = [], []
    for g in gens:
        pb, kk = [0] * n, 0
        for x, (i, j) in sh.cross.items():
            y = image(g, x)
            pb[idx[x]] = idx[y]
            if perms[g[0]][i] > perms[g[0]][j]:
                kk |= 1 << idx[y]
        tabs.append(perm_table(pb, n))
        K.append(kk)
    tally = {}
    for b in range(1 << n):
        signs = []
        for tab, kk in zip(tabs, K):
            pb = 0
            for lo, t in tab:
                pb |= t[(b >> lo) & 255]
            d = b ^ pb ^ kk                             # zero: g keeps the sides; all ones: g turns the fabric over
            if d == 0:
                signs.append(1)
            elif d == ones:
                signs.append(-1)
            else:
                signs = None
                break
        if signs is not None:
            tally[tuple(signs)] = tally.get(tuple(signs), 0) + 1
    assert all(sg in chars for sg in tally), 'an interlacing with signs that are no character'
    rows = []
    ok = True
    for signs in sorted(chars, reverse=True):
        found = tally.get(signs, 0)
        ok &= found == predicted[signs]
        rows.append(dict(signs_on_generators=list(signs), predicted=predicted[signs], found=found))
    return dict(title=title, crossings_mod_2T=n, interlacings_tested=1 << n, group_order_mod_2T=len(G), generators=len(gens),
                characters=len(chars), admissible=sum(1 for v in predicted.values() if v), orbits_of_crossings=m,
                with_symmetry_G=sum(tally.values()), all_counts_as_predicted=ok, rows=rows)


if __name__ == '__main__':
    t0 = time.time()
    out = dict(A=[], B=[], C=[])
    print('A. alternating interlacings among all interlacings of a period torus')
    cases = [('square grid', square_grid(2), ((F(1), O), (O, F(1)))), ('square grid', square_grid(2), ((F(2), O), (O, F(1)))),
             ('square grid', square_grid(2), ((F(1), F(1)), (F(1), F(-1)))), ('square grid', square_grid(2), ((F(2), O), (O, F(2)))),
             ('square grid', square_grid(4), ((F(4), O), (O, F(4)))), ('square grid', square_grid(4), ((F(3), O), (O, F(4)))),
             ('kagome', kagome(1), ((F(1), O), (O, F(1)))), ('kagome', kagome(2), ((F(2), O), (O, F(2)))),
             ('kagome', kagome(2), ((F(2), O), (F(1), F(2))))]
    for name, sh, basis in cases:
        sh = with_period(sh, basis)
        par = loop_parities(sh)
        cnt, n = alternating_count(sh)
        want = 2 if all(p % 2 == 0 for p in par) else 0
        print('  %-12s period %-22s %2d crossings, %6d interlacings: %d alternate (strands crossed by the two loops: %s; expected %d)' % (
            name, '%s, %s' % tuple('(%s,%s)' % v for v in basis), n, 1 << n, cnt, par, want))
        assert cnt == want
        out['A'].append(dict(shadow=name, period=[[str(c) for c in v] for v in basis], crossings=n, interlacings=1 << n,
                             alternating=cnt, loops_cross=par, expected=want))
    print('B. three closed geodesics (1,0), (1,2), (1,4) on the torus R^2/Z^2')
    fams = [dict(name='(1,0)', f=(O, ONE), c0=F(1, 7), h=ONE, d=(ONE, O)),
            dict(name='(1,2)', f=(F(-2), ONE), c0=F(3, 11), h=ONE, d=(ONE, F(2))),
            dict(name='(1,4)', f=(F(-4), ONE), c0=F(5, 13), h=ONE, d=(ONE, F(4)))]
    for basis in [((F(1), O), (O, F(1))), ((F(1), O), (O, F(2))), ((F(2), O), (O, F(1)))]:
        sh = Shadow('three geodesics', SQ, fams, basis)
        per_strand = [len(p) for i, p in sh.strands()]
        par = loop_parities(sh)
        cnt, n = alternating_count(sh)
        want = 2 if all(p % 2 == 0 for p in par) else 0
        print('  period %-16s %2d crossings; crossings on each strand %s; strands crossed by the two loops %s; %d of %d interlacings alternate (expected %d)' % (
            '%s, %s' % tuple('(%s,%s)' % v for v in basis), n, per_strand, par, cnt, 1 << n, want))
        assert cnt == want
        out['B'].append(dict(period=[[str(c) for c in v] for v in basis], crossings=n, per_strand=per_strand, loops_cross=par,
                             alternating=cnt, expected=want))
    print('C. interlacings with symmetry (G, eps): brute force against 2^m / 0')
    for title, shadow, inter, how in fabrics():
        sym, tested = symmetry_group(shadow, inter)
        r = count_for_group(title, shadow, sym)
        out['C'].append(r)
        print('  G of %-34s %2d crossings mod 2T, %7d interlacings, |G/2T| = %3d, %2d characters, %d admissible, m = %d orbits: %d interlacings have G among their symmetries; every count as predicted: %s' % (
            r['title'], r['crossings_mod_2T'], r['interlacings_tested'], r['group_order_mod_2T'], r['characters'], r['admissible'],
            r['orbits_of_crossings'], r['with_symmetry_G'], 'yes' if r['all_counts_as_predicted'] else 'NO'))
        assert r['all_counts_as_predicted']
    with open(os.path.join(HERE, 'count_check.json'), 'w') as fh:
        json.dump(out, fh, indent=1)
    print('wrote count_check.json in %.1f s' % (time.time() - t0))
