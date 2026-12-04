#!/usr/bin/env python3
"""dictionary.py — every sidedness character of every plane group, and the layer group it is.

For each of the 17 plane groups G (in the coordinates of International Tables vol. A) the script lists EVERY
homomorphism eps: G -> {+1,-1} (as homomorphisms of the finite group G / 2Z^2, on which every eps factors), forms
the layer group { (g, eps(g)) } and finds which of the 80 tabulated layer groups it is (planegroups.identify: an
explicit change of coordinates onto the General Positions of International Tables vol. E).

What it checks:
  - the trivial character of the 17 groups gives 17 different layer groups;
  - the nontrivial characters give 46 different layer groups: two characters of one G give the same layer group
    exactly when an affine map carries one to the other (the black-white plane groups);
  - with the 17 groups G x {+1,-1} (the grey groups: the layer's own mirror is a symmetry) that is all 80, each
    met exactly once.

It writes dictionary.json and dictionary.md: for each G its classes of centres, mirrors, glide axes and its
translations, and for each character its sign on each of them, the layer group, the plane group of the kernel of eps
(the symmetries that keep the sides), and whether the fabric would be chiral (eps = det).

It also applies to every character the three local rules that the character of an ALTERNATING weave with strands in
general position must obey (+1 on a centre of order 6; -1 on a mirror through a centre of order 3 or 6; not +1 on both
classes of mirrors through a centre of order 4) and lists the layer groups that no such weave can have.

Run:  python3 dictionary.py     (about 5 s)
"""
from fractions import Fraction as F
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from planegroups import (O, ONE, I2, det2, order, key, Lattice, closure, identify, load_layer_groups,  # noqa: E402
                         load_plane_groups, UNIT)
from weaves import Features, fmt  # noqa: E402
from count_check import generators, characters  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
HEX120 = ((ONE, F(-1, 2)), (F(-1, 2), ONE))          # Gram matrix of the hexagonal cell of the Tables (a, b at 120 degrees)


class NoStrands:
    """Stands where weaves.Features expects a shadow: a lattice and a metric, no strands."""

    def __init__(self, lat, Q):
        self.lat, self.Q, self.fam, self.cross = lat, Q, [], {}

    def through(self, x):
        return []


def table():
    layers, planes = load_layer_groups(), load_plane_groups()
    lat2 = Lattice((F(2), O), (O, F(2)))
    out, met = [], {}
    for n, R in planes.items():
        Q = HEX120 if n >= 13 else I2
        G = closure(R['ops'] + [(I2, (ONE, O), 1), (I2, (O, ONE), 1)], lat2)
        gens = generators(G, lat2)
        chars = characters(G, gens, lat2)
        ft = Features(NoStrands(lat2, Q), {g: None for g in G})
        feats = []                                     # (label, a group element modulo 2Z^2 to read eps on)
        for cls in sorted(ft.centre_classes(), key=lambda c: (-ft.centres[c[0]][0], c[0])):
            m, s, op = ft.centres[cls[0]]
            cells = F(len(cls)) / ft.index
            feats.append(('%d-fold centre at %s (%s per cell)' % (m, fmt(UNIT.reduce(cls[0])), cells), key(op, lat2), ('centre', m)))
        for cls in sorted(ft.mirror_classes()):
            s, op = ft.mirrors[cls[0]]
            d, p = ft.linept[cls[0]]
            feats.append(('mirror along %s through %s' % (fmt(cls[0][0]), fmt(UNIT.reduce(p))), key(op, lat2), ('mirror',)))
        for cls in sorted(ft.glide_classes()):
            g, s, op = ft.glides[cls[0]]
            d, p = ft.linept[cls[0]]
            feats.append(('glide %s, axis through %s' % (fmt(g), fmt(UNIT.reduce(p))), key(op, lat2), ('glide',)))
        for v in ft.TG.basis:
            feats.append(('translation %s' % fmt(v), key((I2, v, 1), lat2), ('translation',)))
        # what the local rules ask of the character of an ALTERNATING weave whose strands are in general position:
        #   (A1) +1 on a centre of order 6 (no strand can pass through it);
        #   (A2) -1 on a mirror through a centre of order 3 or 6 (such a mirror cannot be a strand);
        #   (A3) at a centre of order 4 that lies on mirrors, not +1 on both classes of mirrors through it.
        mclasses = sorted(ft.mirror_classes())
        mkey = [key(ft.mirrors[cls[0]][1], lat2) for cls in mclasses]
        orders_on = [set(m for lk in cls for c, (m, s, op) in ft.centres.items() if ft.on_line(lk, c)) for cls in mclasses]
        six = [key(ft.centres[cls[0]][2], lat2) for cls in ft.centre_classes() if ft.centres[cls[0]][0] == 6]
        fours = [[k for k, cls in enumerate(mclasses) if any(ft.on_line(lk, c) for lk in cls)]
                 for c, (m, s, op) in ft.centres.items() if m == 4]

        def alternating_can(val):
            why = []
            if any(val[k] == -1 for k in six):
                why.append('a 6-fold centre would turn the fabric over')
            if any(val[mkey[k]] == 1 and (3 in orders_on[k] or 6 in orders_on[k]) for k in range(len(mclasses))):
                why.append('a mirror through a 3- or 6-fold centre would be a strand')
            if any(sum(1 for k in ks if val[mkey[k]] == 1) >= 2 for ks in fours):
                why.append('both classes of mirrors through a 4-fold centre would be strands')
            return why
        rows = []
        for signs in sorted(chars, reverse=True):
            val = chars[signs]
            L = [(M, t, val[(M, t, s)]) for (M, t, s) in G]
            hits = identify(L, lat2, layers, Q)
            assert len(hits) == 1, (R['symbol'], signs, hits)
            num = hits[0][0]
            trivial = all(v == 1 for v in val.values())
            chiral = all(val[g] == int(det2(g[0])) for g in G)
            lattice_bw = any(val[g] == -1 for g in G if g[0] == I2)
            kh = identify([g for g in G if val[g] == 1], lat2, planes, Q)      # the kernel of eps: the side-keeping symmetries
            assert len(kh) == 1, (R['symbol'], signs, kh)
            rows.append(dict(eps=[val[f[1]] for f in feats], layer=num, symbol=layers[num]['symbol'], trivial=trivial,
                             chiral=chiral, turning_translation=lattice_bw, not_alternating_because=alternating_can(val),
                             kernel=dict(number=kh[0][0], hm=planes[kh[0][0]]['symbol'], orbifold=planes[kh[0][0]]['orbifold'])))
            met.setdefault(num, []).append((n, signs))
        out.append(dict(number=n, hm=R['symbol'], orbifold=R['orbifold'], order_mod=len(G), features=[f[0] for f in feats],
                        kinds=[list(f[2]) for f in feats], characters=rows))
    return out, met, layers, planes


if __name__ == '__main__':
    t0 = time.time()
    out, met, layers, planes = table()
    triv = sorted(r['layer'] for G in out for r in G['characters'] if r['trivial'])
    bw = sorted(set(r['layer'] for G in out for r in G['characters'] if not r['trivial']))
    grey = sorted(n for n, R in layers.items() if any(M == I2 and s == -1 and UNIT.contains(t) for (M, t, s) in R['ops']))
    n_chars = sum(len(G['characters']) for G in out)
    print('characters in all: %d over the 17 groups (%d nontrivial)' % (n_chars, n_chars - 17))
    print('trivial character: %d layer groups: %s' % (len(set(triv)), ' '.join(map(str, triv))))
    print('nontrivial characters: %d layer groups: %s' % (len(bw), ' '.join(map(str, bw))))
    print('grey (the layer\'s mirror in the group): %d layer groups: %s' % (len(grey), ' '.join(map(str, grey))))
    allmet = sorted(set(triv) | set(bw) | set(grey))
    print('together: %d different layer groups; disjoint: %s; all 80: %s' % (
        len(allmet), len(set(triv)) + len(bw) + len(grey) == len(allmet), allmet == list(range(1, 81))))
    # a layer group is met from one plane group only
    assert all(len(set(g for g, s in v)) == 1 for v in met.values())
    chir = sorted(set(r['layer'] for G in out for r in G['characters'] if r['chiral']))
    print('chiral (eps = det): %d layer groups: %s' % (len(chir), ' '.join('%d %s' % (n, layers[n]['symbol']) for n in chir)))
    # the local rules for an alternating weave: a layer group is excluded when every character that gives it is
    by_layer = {}
    for G in out:
        for r in G['characters']:
            by_layer.setdefault(r['layer'], []).append(not r['not_alternating_because'])
    assert all(len(set(v)) == 1 for v in by_layer.values()), 'the test is not the same on equivalent characters'
    excl = sorted(n for n, v in by_layer.items() if not v[0])
    print('excluded for an alternating weave in general position (local rules): %d of the 63: %s' % (
        len(excl), ' '.join('%d %s' % (n, layers[n]['symbol']) for n in excl)))
    print('not excluded: %d' % (63 - len(excl)))
    md = ['# Every sidedness character of every plane group, and its layer group (written by dictionary.py)', '',
          'For each plane group G: its classes of centres, mirrors and glide axes (coordinates of International Tables vol. A; '
          'for the last five groups the cell has a, b at 120 degrees) and a basis of its translations. Each row is one character '
          'eps: G -> {+1, -1}: its sign on each class, and the layer group {(g, eps(g))} (number and symbol of International Tables vol. E). '
          'Rows with the same layer group are carried to one another by an affine map. "turns" = some translation turns the fabric over; '
          '"chiral" = eps is det, every symmetry is a proper motion of space.', '']
    for G in out:
        classes = sorted(set(r['layer'] for r in G['characters'] if not r['trivial']))
        md.append('## `%s` = %s (plane group %d): %d characters, %d black-white layer groups' % (
            G['orbifold'], G['hm'], G['number'], len(G['characters']), len(classes)))
        md.append('')
        for k, f in enumerate(G['features']):
            md.append('- **%s%d**: %s' % ('ctmg'[['centre', 'translation', 'mirror', 'glide'].index(G['kinds'][k][0])], k + 1, f))
        md.append('')
        head = ['%s%d' % ('ctmg'[['centre', 'translation', 'mirror', 'glide'].index(G['kinds'][k][0])], k + 1) for k in range(len(G['features']))]
        md.append('| ' + ' | '.join(head) + ' | layer group | kernel of eps | | an alternating weave in general position |')
        md.append('|' + '---|' * (len(head) + 4))
        for r in sorted(G['characters'], key=lambda r: (not r['trivial'], r['layer'], [-e for e in r['eps']])):
            tags = [t for t, on in (('one-sided', r['trivial']), ('chiral', r['chiral'] and not r['trivial']), ('turns', r['turning_translation'])) if on]
            md.append('| ' + ' | '.join('+' if e == 1 else '−' for e in r['eps']) + ' | %d %s | `%s` %s | %s | %s |' % (
                r['layer'], r['symbol'], r['kernel']['orbifold'], r['kernel']['hm'], ', '.join(tags),
                'not excluded' if not r['not_alternating_because'] else 'excluded: ' + '; '.join(r['not_alternating_because'])))
        md.append('')
    with open(os.path.join(HERE, 'dictionary.md'), 'w') as fh:
        fh.write('\n'.join(md))
    with open(os.path.join(HERE, 'dictionary.json'), 'w') as fh:
        json.dump(dict(groups=out, trivial=triv, black_white=bw, grey=grey), fh, indent=1)
    pairs = {}
    for G in out:
        classes = {}
        for r in G['characters']:
            if not r['trivial']:
                classes.setdefault(r['layer'], set()).add(r['kernel']['orbifold'])
        assert all(len(v) == 1 for v in classes.values()), 'one layer group, two kernels'
        for n, v in classes.items():
            pairs.setdefault((G['orbifold'], min(v)), []).append(n)
        print('  %-6s %-5s %2d characters -> black-white layer groups (with the kernel of eps): %s' % (
            G['orbifold'], G['hm'], len(G['characters']),
            ' '.join('%d %s [%s]' % (n, layers[n]['symbol'], min(classes[n])) for n in sorted(classes)) or '(none)'))
    twice = {k: sorted(v) for k, v in pairs.items() if len(v) > 1}
    print('pairs (G, kernel) of types among the 46: %d different; the pairs that two or more layer groups share: %s' % (
        len(pairs), '; '.join('%s/%s: %s' % (g, h, ' '.join(map(str, v))) for (g, h), v in sorted(twice.items())) or 'none'))
    print('wrote dictionary.md and dictionary.json in %.1f s' % (time.time() - t0))
