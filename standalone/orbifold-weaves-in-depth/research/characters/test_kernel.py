#!/usr/bin/env python3
"""test_kernel.py -- the orbifold of the kernel, four ways, and the count of types, on a sweep of symbols.

For every character eps != 0 of every symbol of the sweep:
  (a) the kernel's orbifold by gluing two copies of the canonical polygon (orbichar.kernel_by_gluing);
  (b) the same by the closed rule of the report (orbichar.kernel_by_rule), which never looks at the polygon;
  (c) the Euler characteristic must double: chi(O') = 2 chi(O);
  (d) H_1 of the kernel, computed from the presentation by Reidemeister-Schreier and Smith normal form, must be H_1
      of the group that the standard presentation of the predicted symbol defines.
For every symbol: the number of orbits of characters under the moves (an upper bound for the number of types, each
move being a homeomorphism of the orbifold) against the number of values of the invariant (a lower bound).

Run:  python3 -B test_kernel.py [seconds]     (default 45 s of the generated family after the named symbols;
                                               writes test_kernel.json; "python3 -B test_kernel.py 0" = no limit)
"""
import sys
sys.dont_write_bytecode = True
import itertools
import json
import os
import time
import orbichar as OC
from orbichar import Orb, INF

HERE = os.path.dirname(os.path.abspath(__file__))

NAMED = ['2222', '3333', '2233', '2223', '2345', '22222', '234567', '237', 'o33', 'o3', 'oo', 'o2222', '333*',
         '33*', '23**', 'o*', '33*23', '22*22', '23i', 'iiii', '22f', 'of', 'fff',
         '*442', '*632', '632', '442', '*2222', '22*', '2*22', '*432', '*532', '332',
         'o', '**', 'xx', '*x', '22x', '4*2', '333', '*333', '3*3',
         '*22', '*222', '*332', '432', '532', '3*2', '2*', '*', 'x', '22', '222', '2*2', '2*3', '*33', '*44',
         'ooo', 'o22', 'o222', 'o*2', 'o*22', 'ox', 'xxx', 'xxxx', '2xx', '22xx', '*xx', '**x', '***', '2**', '22**',
         '*2*2', '*22*22', '*2222*', '4*4', '2*44', '*2424', '*2i', '*iii', '2*i', 'i*', 'if', 'f*', 'f*2', 'fx',
         '*642', '*2223', '*3232', '6*2', '3*22', '(12)*', '4*', '44*', '*4444', '2*2222', '246', '2468',
         '22223', '2226', '222222']


def generated():
    seen = set()
    small = [[], [2], [3], [4], [INF], [2, 2], [2, 3], [2, 4], [3, 3], [4, 4], [2, INF], [2, 2, 2], [2, 2, 3], [2, 3, 4],
             [2, 4, 4], [2, 2, 2, 2], [2, 3, 2, 3], [2, 2, 3, 3], [2, 4, 2, 4], [2, 2, 4, 4], [2, 3, 2, 4]]
    tiny = [[], [2], [3], [2, 2]]
    mirrors = [[]] + [[c] for c in small] + [[a, b] for a, b in itertools.combinations_with_replacement(tiny, 2)]
    for h, c in ((0, 0), (1, 0), (0, 1), (0, 2), (2, 0), (0, 3), (1, 1)):
        for fun in (0, 1):
            for k in range(4):
                for cones in itertools.combinations_with_replacement([2, 3, 4, 6, INF], k):
                    for mir in mirrors:
                        orb = Orb(h, list(cones), fun, mir, c)
                        if OC.rank_by_formula(orb) > 5:
                            continue
                        t = orb.text()
                        if t not in seen:
                            seen.add(t)
                            yield orb


def check(orb, stats, fails):
    r = OC.rank_by_formula(orb)
    assert r == OC.rank_by_linear_algebra(orb)
    orb2, orbits = OC.types(orb)
    inv = set()
    nchar = 0
    for o in orbits:
        vals = set()
        for e in o:
            vals.add(OC.invariant(orb2, e))
            if not any(e.values()):
                continue
            nchar += 1
            ka = OC.kernel_by_gluing(orb2, e)
            ko = OC.kernel(orb2, e)
            if OC.coarse_key(ka['orientable'], ka['genus'], ka['cones'], ka['funnels'], ka['mirrors']) != OC.kernel_by_rule(orb2, e):
                fails.append((orb.text(), 'rule', e))
            if ko.chi_orb() != 2 * orb2.chi_orb():
                fails.append((orb.text(), 'chi', e))
            if OC.kernel_abelianisation(orb2, e) != OC.abelianisation(ko):
                fails.append((orb.text(), 'H1', e))
        if len(vals) != 1:
            fails.append((orb.text(), 'the invariant is not constant on an orbit', o[0]))
        inv |= vals
    stats['symbols'] += 1
    stats['characters'] += nchar
    ntypes, ninv = len(orbits) - 1, len(inv) - 1
    if ntypes != ninv:
        stats['types_not_certified'].append((orb.text(), ntypes, ninv))
    return r, ntypes, ninv


def main():
    budget = float(sys.argv[1]) if len(sys.argv) > 1 else 45.0
    stats = {'symbols': 0, 'characters': 0, 'types_not_certified': []}
    fails = []
    t0 = time.time()
    for name in NAMED:
        check(OC.parse(name), stats, fails)
    named = dict(stats, types_not_certified=list(stats['types_not_certified']))
    print('named symbols: %d, characters checked: %d, failures: %d  (%.1f s)' % (named['symbols'], named['characters'], len(fails), time.time() - t0))
    done_all = True
    total = 0
    for orb in generated():
        total += 1
        if budget and time.time() - t0 > budget:
            done_all = False
            continue
        check(orb, stats, fails)
    print('with the generated family (%d symbols of rank <= 5%s): %d symbols, %d characters, failures: %d  (%.1f s)'
          % (total, '' if done_all else ', cut off by the time limit', stats['symbols'], stats['characters'], len(fails), time.time() - t0))
    print('symbols where orbits under the moves and values of the invariant differ in number: %d' % len(stats['types_not_certified']))
    for row in stats['types_not_certified'][:40]:
        print('    %-12s orbits %d   invariants %d' % row)
    for f in fails[:20]:
        print('FAIL', f)
    with open(os.path.join(HERE, 'test_kernel.json'), 'w') as f:
        json.dump({'named': named['symbols'], 'symbols': stats['symbols'], 'characters': stats['characters'],
                   'generated_family_size': total, 'whole_family_done': done_all, 'failures': len(fails),
                   'types_not_certified': stats['types_not_certified']}, f, indent=1)
    assert not fails
    print('ok')


if __name__ == '__main__':
    main()
