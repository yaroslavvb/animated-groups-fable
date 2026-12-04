#!/usr/bin/env python3
"""flat_weaves.py -- which sidedness characters of the 17 plane groups are eps_alt of a weave of straight strands?

A search with exact arithmetic, as a test of the local rules of the report (orbichar.alt_status) from both sides.

A shadow is the orbit, under a plane group G (the repo's models, lattice Z^2), of one or two lines n.x = c (three or
four from a small pool where a class is still missing) with n a primitive integer covector and c rational; it is a finite union of families {n.x in c + Z}.  It is kept if no three
of its lines pass through one point (double points only) and it has two directions.  Then the alternating weave
exists and is unique up to turning over, and g in G keeps the top on top exactly if  det(g) * kappa(g) = +1,
kappa(g) = -1 iff an odd number of lines part a generic point x from g x  (counted exactly, for two points x).
The character is read on the generators of the standard presentation (planegroups.concrete) and looked up among the
46 classes (plane_groups.json).

Printed and written to flat_weaves.json: for each class one shadow that has it, with strands off the cone points
if one was found; and the classes that no shadow of the search has.

Run:  python3 -I -B flat_weaves.py      (about 40 s; needs plane_groups.json, i.e. planegroups.py run first)
"""
import sys
sys.dont_write_bytecode = True
import os
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import itertools
import json
import math
import time
import planegroups as PG

EC, OC, F = PG.EC, PG.OC, PG.F
DEN = 840
DIRS = [(1, 0), (0, 1), (1, 1), (1, -1), (1, 2), (2, 1), (1, -2), (2, -1)]
OFFS = [F(0), F(1, 2), F(1, 4), F(1, 3), F(1, 6), F(1, 5), F(2, 5), F(1, 7), F(3, 8), F(1, 8)]
SEEDS = [(n, int(c * DEN)) for n in DIRS for c in OFFS]
SMALL = ([(n, int(c * DEN)) for n in ((1, 0), (0, 1)) for c in (F(0), F(1, 2), F(1, 4), F(1, 5), F(2, 5))] +
         [(n, int(c * DEN)) for n in ((1, 1), (1, -1)) for c in (F(0), F(1, 2), F(1, 5))])
X1 = (F(123, 1009), F(457, 1013))
X2 = (F(-311, 997), F(205, 991))


def families(g, seeds):
    fam = set()
    for n, C in seeds:
        for M, v in g.ops.items():
            Mi = EC.minv_uni(M)
            n2 = (n[0] * Mi[0][0] + n[1] * Mi[1][0], n[0] * Mi[0][1] + n[1] * Mi[1][1])
            c2 = C + (n2[0] * v[0] + n2[1] * v[1]) * DEN
            assert c2.denominator == 1
            c2 = int(c2)
            if n2 < (0, 0):
                n2, c2 = (-n2[0], -n2[1]), -c2
            fam.add((n2, c2 % DEN))
    return fam


def double_points_only(fl):
    """No three lines of the families through one point (and at least two directions)."""
    if len({n for n, _ in fl}) < 2:
        return False
    for i in range(len(fl)):
        n1, c1 = fl[i]
        for j in range(i + 1, len(fl)):
            n2, c2 = fl[j]
            D = n1[0] * n2[1] - n1[1] * n2[0]
            if D == 0:
                continue
            for k in range(j + 1, len(fl)):
                n3, c3 = fl[k]
                A = n3[0] * n2[1] - n3[1] * n2[0]
                B = n1[0] * n3[1] - n1[1] * n3[0]
                if A == 0 or B == 0:
                    continue
                if (A * c1 + B * c2 - D * c3) % (DEN * math.gcd(A, B, D)) == 0:
                    return False
    return True


def kappa(fl, el, x):
    M, v = el
    y = EC.vadd(EC.mvec(M, x), v)
    tot = 0
    for n, c in fl:
        a = math.floor(n[0] * x[0] + n[1] * x[1] - F(c, DEN))
        b = math.floor(n[0] * y[0] + n[1] * y[1] - F(c, DEN))
        tot += abs(a - b)
    return tot % 2


def cone_points(g):
    """The centres of rotation that lie on no mirror, mod Z^2, with their orders."""
    refl = [(M, v) for M, v in g.ops.items() if EC.mdet(M) == -1 and (M[0][0] + M[1][1]) == 0]
    pts = {}
    for M, v in g.ops.items():
        if EC.mdet(M) != 1 or M == EC.I2:
            continue
        a, b, c, d = 1 - M[0][0], -M[0][1], -M[1][0], 1 - M[1][1]            # I - M
        det = a * d - b * c
        for t in itertools.product(range(4), repeat=2):
            w = (v[0] + t[0], v[1] + t[1])
            p = (F(d * w[0] - b * w[1], det) % 1, F(-c * w[0] + a * w[1], det) % 1)
            pts.setdefault(p, set()).add(M)
    out = {}
    for p, Ms in pts.items():
        on_mirror = False
        for M, v in refl:
            q = EC.vsub(EC.vsub(p, EC.mvec(M, p)), v)
            if q[0].denominator == 1 and q[1].denominator == 1:
                on_mirror = True
        if not on_mirror:
            out[p] = len(Ms) + 1
    return out


def hits(fl, cones):
    return sorted({order for p, order in cones.items() for n, c in fl
                   if (n[0] * p[0] + n[1] * p[1] - F(c, DEN)).denominator == 1})


def seed_text(seeds):
    out = []
    for n, C in seeds:
        lhs = ' + '.join(('%sx' % ('' if n[0] == 1 else n[0])) if k == 0 else ('%sy' % ('' if abs(n[1]) == 1 else abs(n[1])))
                         for k in (0, 1) if n[k]).replace('+ y', '+ y')
        if n[1] < 0:
            lhs = lhs.replace(' + ', ' - ')
        out.append('%s = %s' % (lhs, F(C, DEN)))
    return '; '.join(out)


def main():
    data = json.load(open(os.path.join(HERE, 'plane_groups.json'), encoding='utf-8'))
    t0 = time.time()
    report = {'groups': {}, 'classes': {}}
    never, missing = [], []
    total = kept = 0
    for gd in data['groups']:
        hm = gd['hm']
        g = EC.GROUPS[hm]
        orb = OC.parse(gd['conway'])
        names = OC.gen_names(orb)
        gens = PG.concrete(hm)
        cones = cone_points(g)
        cls = {}
        status = {'trivial': gd['trivial_alt']}
        for c in data['classes']:
            if c['hm'] == hm:
                status[c['id']] = c['alt']
                for e in c['members']:
                    cls[tuple(e[n] for n in names)] = c['id']
        cls[tuple(0 for _ in names)] = 'trivial'
        allowed = {k for k, s in status.items() if s != 'N'}
        best = {}                                   # class -> (rank, seeds, families, cone orders hit)
        full = any(s == 'N' for s in status.values())

        def consider(seeds):
            nonlocal total, kept
            total += 1
            fl = sorted(families(g, seeds))
            if not double_points_only(fl):
                return
            kept += 1
            eps = {}
            for nm, el in gens.items():
                if el == PG.IDENT:
                    eps[nm] = 0
                    continue
                k1, k2 = kappa(fl, el, X1), kappa(fl, el, X2)
                assert k1 == k2, 'kappa depends on the point'
                eps[nm] = k1 ^ (1 if EC.mdet(el[0]) == -1 else 0)
            assert OC.is_character(orb, eps), 'not a character'
            cid = cls[tuple(eps[n] for n in names)]
            h = hits(fl, cones)
            rank = (len(h) > 0, len(seeds), len(fl))
            if cid not in best or rank < best[cid][0]:
                best[cid] = (rank, seeds, len(fl), h)

        for s in SEEDS:
            consider((s,))
        for s1, s2 in itertools.combinations(SEEDS, 2):
            if not full and allowed <= set(best) and all(not best[k][3] for k in best if status[k] == 'A'):
                break
            consider((s1, s2))
        # a class may need more orbits of lines (in ** the two mirrors are two orbits, and a strand across a strand
        # mirror is perpendicular to it): sets of three and four lines from a small pool, while something is missing
        def incomplete():
            return not (allowed <= set(best) and all(not best[k][3] for k in best if status[k] == 'A'))
        for size in (3, 4):
            if incomplete():
                for combo in itertools.combinations(SMALL, size):
                    consider(combo)
        got = set(best)
        report['groups'][hm] = {'conway': gd['conway'], 'cone_points': sorted((str(p[0]), str(p[1]), o) for p, o in cones.items()),
                                'searched_all_pairs': full}
        for k in sorted(status):
            b = best.get(k)
            report['classes']['%s/%s' % (hm, k)] = {
                'status': status[k], 'found': b is not None,
                'seeds': seed_text(b[1]) if b else None, 'families': b[2] if b else None,
                'cone_orders_on_strands': b[3] if b else None}
            if status[k] == 'N' and b is not None:
                never.append((hm, k, seed_text(b[1])))
            if status[k] != 'N' and b is None:
                missing.append((hm, k, status[k]))
            if status[k] == 'A' and b is not None and b[3]:
                missing.append((hm, k, 'A, but found only with strands through cone points'))
            if status[k] in ('B2', 'B4') and b is not None and not b[3]:
                never.append((hm, k, 'B, but found with strands off the cone points: ' + seed_text(b[1])))
        print('%-5s %-6s classes found: %s' % (hm, gd['conway'], ' '.join('%s[%s]' % (k.replace('c2-' + hm + '-', '#'), status[k]) for k in sorted(got))))
    print('shadows tried: %d, with double points only: %d  (%.1f s)' % (total, kept, time.time() - t0))
    print('classes of status N that a shadow has (must be none): %s' % never)
    print('classes of status A, B2, B4 that no shadow of the search has: %s' % missing)
    report['shadows_tried'] = total
    report['shadows_kept'] = kept
    report['contradictions'] = never
    report['not_found'] = missing
    with open(os.path.join(HERE, 'flat_weaves.json'), 'w', encoding='utf-8') as f:
        json.dump(report, f, indent=1, ensure_ascii=False)
    assert not never
    print('wrote flat_weaves.json')


if __name__ == '__main__':
    main()
