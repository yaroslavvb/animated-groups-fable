#!/usr/bin/env python3
"""make_tables.py -- table.json and table.md: the sidedness characters of the study's groups.

Reads plane_groups.json (planegroups.py), flat_weaves.json (flat_weaves.py) and the test summaries, computes the
rest with orbichar.py.

Run:  python3 -I -B make_tables.py
"""
import sys
sys.dont_write_bytecode = True
import os
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import json
import re
import orbichar as OC
from orbichar import INF, otext

BRIEF = ['2222', '3333', '2233', '2223', '2345', '22222', '234567', '237', 'o33', 'o3', 'oo', 'o2222', '333*', '33*',
         '23**', 'o*', '33*23', '22*22', '23i', 'iiii', '22f', 'of', 'fff']
CLASSICAL = ['*442', '*632', '632', '442', '*2222', '22*', '2*22']
SPHERICAL = ['*432', '*532', '332']
HIDDEN = ['22223', '2226', '222222']       # the brief's quotients of o33, o3, oo by their hidden half turn (2223 is in BRIEF)
PLANE = ['o', '2222', '**', 'xx', '*x', '*2222', '22*', '22x', '2*22', '442', '*442', '4*2', '333', '*333', '3*3',
         '632', '*632']
NICE = PLANE + ['*532', '532', '*432', '432', '*332', '332', '3*2'] + BRIEF
NICE_OF = {}
for _n in NICE:
    NICE_OF.setdefault(OC.key_of(OC.parse(_n)), _n)

STATUS_WORDS = {
    'A': 'strands off the cone points',
    'B2': 'needs a strand through each order-2 cone point that turns over',
    'B4': 'needs two strands crossing at each order-4 cone point that turns over',
    'O': 'needs open strands (into a cusp, out of a funnel): not with closed geodesics',
    'N': 'never, for a weave with double points',
}


def nice(orb):
    return NICE_OF.get(OC.key_of(orb), orb.text())


def arc_label(c, j):
    s = len(c)
    if s == 0:
        return 'the mirror'
    return 'side %s–%s' % (otext(c[(j - 1) % s]), otext(c[j]))


def mirror_name(orb, i):
    c = orb.mirrors[i]
    base = '*' + ''.join(otext(n) for n in c)
    if len(orb.mirrors) > 1:
        return 'mirror %d (%s)' % (i + 1, base)
    return 'mirror %s' % base if c else 'the mirror'


def humanise(orb, text):
    """'mirror 1 arc 2' of orbichar's notes as 'side 4–2 of mirror *442'."""
    text = re.sub(r'mirror (\d+) arc (\d+)', lambda m: '%s of %s' % (arc_label(orb.mirrors[int(m.group(1)) - 1], int(m.group(2))),
                                                               mirror_name(orb, int(m.group(1)) - 1)), text)
    return re.sub(r'mirror (\d+):', lambda m: mirror_name(orb, int(m.group(1)) - 1) + ':', text)


def solid(m):
    if m == 2:
        return 'a centre of inversion'
    if m == 4:
        return 'a -4 axis'
    if m == 6:
        return 'a -3 axis'
    if m == INF:
        return 'a cusp'
    return 'a rotoreflection of order %d' % m


def describe(orb, eps):
    """What the character does, in words and as data."""
    parts = []
    data = {'cones_over': [], 'cusps_over': 0, 'funnels_over': 0, 'handles': [], 'crosscaps': [], 'mirrors': []}
    over = [(j, m) for j, m in enumerate(orb.cones) if eps['x%d' % (j + 1)]]
    fin = [m for j, m in over if m != INF]
    if fin:
        data['cones_over'] = fin
        parts.append('cone point%s %s turn%s over' % ('s' if len(fin) > 1 else '', ', '.join(otext(m) for m in fin), '' if len(fin) > 1 else 's'))
    ncusp = sum(1 for j, m in over if m == INF)
    if ncusp:
        data['cusps_over'] = ncusp
        parts.append('%d cusp%s' % (ncusp, 's' if ncusp > 1 else ''))
    nf = sum(eps['f%d' % (k + 1)] for k in range(orb.funnels))
    if nf:
        data['funnels_over'] = nf
        parts.append('%d funnel%s' % (nf, 's' if nf > 1 else ''))
    for i in range(orb.handles):
        a, b = eps['a%d' % (i + 1)], eps['b%d' % (i + 1)]
        data['handles'].append([a, b])
        if a or b:
            parts.append('handle %d: %s' % (i + 1, ' and '.join(n for n, v in (('a', a), ('b', b)) if v)))
    for i in range(orb.crosscaps):
        d = eps['d%d' % (i + 1)]
        data['crosscaps'].append(d)
    if orb.crosscaps:
        ds = [eps['d%d' % (i + 1)] for i in range(orb.crosscaps)]
        parts.append('crosscaps: ' + ', '.join('in-plane screw' if d else 'vertical glide' for d in ds))
    for i, c in enumerate(orb.mirrors):
        s = len(c)
        arcs = [{'arc': j, 'label': arc_label(c, j), 'eps': eps['c%d.%d' % (i + 1, j)]} for j in range(max(s, 1))]
        loop = eps['e%d' % (i + 1)]
        data['mirrors'].append({'corners': [otext(n) for n in c], 'loop_over': loop, 'arcs': arcs})
        vert = [a['label'] for a in arcs if not a['eps']]
        axes = [a['label'] for a in arcs if a['eps']]
        bits = []
        if s == 0:
            bits.append('an in-plane axis' if axes else 'vertical')
        else:
            if vert:
                bits.append('vertical ' + ', '.join(vert))
            if axes:
                bits.append('in-plane axes ' + ', '.join(axes))
        if loop:
            bits.append('its loop turns over')
        parts.append('%s: %s' % (mirror_name(orb, i), '; '.join(bits)))
    return '; '.join(parts) if parts else 'nothing turns over', data


def surface(name):
    orb = OC.parse(name)
    r = OC.rank_by_formula(orb)
    assert r == OC.rank_by_linear_algebra(orb)
    orb2, orbits = OC.types(orb)
    assert orb2.text() == orb.text(), name
    gens = OC.gen_names(orb2)
    rows = []
    by_types = {}
    by_chars = {}
    for o in orbits:
        e = o[0]
        triv = not any(e.values())
        st = OC.alt_status(orb2, e)
        text, data = describe(orb2, e)
        row = {'trivial': triv, 'orbit': len(o), 'rep': e, 'flips': [g for g in gens if e[g]], 'description': text,
               'what': data, 'alt': st[0], 'alt_notes': [humanise(orb2, t) for t in st[1]], 'alt_needs': st[2]}
        if not triv:
            ker = OC.kernel(orb2, e)
            assert ker.chi_orb() == 2 * orb2.chi_orb()
            row['kernel'] = nice(ker)
            by_types[st[0]] = by_types.get(st[0], 0) + 1
            by_chars[st[0]] = by_chars.get(st[0], 0) + len(o)
        else:
            row['kernel'] = nice(orb2)
        rows.append(row)
    E = sum(1 for m in orb.cones if OC.even(m)) + orb.funnels
    return {'symbol': name, 'geometry': orb.geometry(), 'chi': str(orb.chi_orb()),
            'handles': orb.handles, 'crosscaps': orb.crosscaps, 'cones': [otext(m) for m in orb.cones],
            'funnels': orb.funnels, 'mirrors': [[otext(n) for n in c] for c in orb.mirrors],
            'generators': gens,
            'formula_terms': {'2h': 2 * orb.handles, 'c': orb.crosscaps, 'E': E, 'k': len(orb.mirrors),
                              'max(E+k-1,0)': max(E + len(orb.mirrors) - 1, 0),
                              'M': sum(max(1, sum(1 for n in c if OC.even(n))) for c in orb.mirrors)},
            'r': r, 'characters': 2 ** r, 'nontrivial': 2 ** r - 1, 'types_nontrivial': len(orbits) - 1,
            'types_by_status': by_types, 'characters_by_status': by_chars,
            'trivial_alt': rows[0]['alt'], 'types': rows}


def md_table(head, rows):
    out = ['| ' + ' | '.join(head) + ' |', '|' + '|'.join('---' for _ in head) + '|']
    for r in rows:
        out.append('| ' + ' | '.join(str(x) for x in r) + ' |')
    return '\n'.join(out)


def status_counts(d):
    return ' '.join('%s %d' % (k, d[k]) for k in ('A', 'B2', 'B4', 'O', 'N') if d.get(k)) or '—'


def main():
    pg = json.load(open(os.path.join(HERE, 'plane_groups.json'), encoding='utf-8'))
    fw = json.load(open(os.path.join(HERE, 'flat_weaves.json'), encoding='utf-8'))
    checks = {}
    for nm in ('test_rank.json', 'test_kernel.json', 'test_kernel_full.json'):
        p = os.path.join(HERE, nm)
        if os.path.exists(p):
            checks[nm] = json.load(open(p))
    layers = pg['layers']
    surfaces = []
    for tag, names in (('brief', BRIEF), ('classical', CLASSICAL), ('spherical', SPHERICAL), ('hidden', HIDDEN)):
        for n in names:
            d = surface(n)
            d['list'] = tag
            surfaces.append(d)
    plane = []
    for gd in pg['groups']:
        s = surface(gd['conway'])
        assert s['r'] == gd['r'] and s['types_nontrivial'] == gd['types']
        classes = []
        for c in pg['classes']:
            if c['hm'] != gd['hm']:
                continue
            orb = OC.parse(c['conway'])
            text, data = describe(orb, c['rep'])
            ex = fw['classes']['%s/%s' % (c['hm'], c['id'])]
            classes.append({'id': c['id'], 'shubnikov': c['shubnikov'], 'gs': c['gs'], 'orbit': c['orbit'], 'rep': c['rep'],
                            'flips': [g for g in OC.gen_names(orb) if c['rep'][g]], 'description': text, 'what': data,
                            'kernel': c['kernel_conway'], 'kernel_hm': c['kernel_hm'], 'layer': c['layer'],
                            'layer_symbol': c['layer_symbol'], 'alt': c['alt'], 'alt_notes': c['alt_notes'],
                            'alt_needs': c['alt_needs'], 'straight_shadow': ex['seeds'],
                            'straight_shadow_found': ex['found']})
        tr = fw['classes']['%s/trivial' % gd['hm']]
        plane.append({'hm': gd['hm'], 'symbol': gd['conway'], 'r': gd['r'], 'characters': 2 ** gd['r'],
                      'nontrivial': gd['characters'], 'types_nontrivial': gd['types'], 'gs_table_8_2_1': gd['gs_table_8_2_1'],
                      'layer_one_sided': gd['layer_one_sided'], 'layer_one_sided_symbol': layers[str(gd['layer_one_sided'])]['symbol_spglib'],
                      'layer_with_horizontal_mirror': gd['layer_grey'],
                      'layer_with_horizontal_mirror_symbol': layers[str(gd['layer_grey'])]['symbol_spglib'],
                      'trivial_alt': gd['trivial_alt'], 'trivial_straight_shadow': tr['seeds'],
                      'formula_terms': s['formula_terms'], 'generators': s['generators'], 'classes': classes})
    all_classes = [c for g in plane for c in g['classes']]
    tally = {}
    for c in all_classes:
        tally[c['alt']] = tally.get(c['alt'], 0) + 1
    out = {
        'what': 'sidedness characters Hom(G, Z/2) of orbifold groups: rank, types, kernels, layer groups, alternating weaves',
        'formula': 'r = 2h + c + max(E + k - 1, 0) + M;  h handles, c crosscaps, E = cone points of even order + cusps + funnels, '
                   'k mirror boundaries, M = sum over the mirror boundaries of max(1, number of corners of even or infinite order)',
        'equivalence': 'two characters are of one type if a homeomorphism of the orbifold (one that keeps cone orders, '
                       'corner orders, cusps and funnels) carries one to the other; for the plane groups this is conjugacy in '
                       'the affine group, checked against the repo',
        'generators': 'a_i, b_i: the two loops of handle i; d_i: crosscap i; x_j: cone point (or cusp) j in the order written; '
                      'f_k: funnel k; e_i: the loop round mirror boundary i; c_i.j: the reflection in side j of boundary i '
                      '(side j runs from corner j to corner j+1, corners numbered from 1 in the order written; side 0 runs '
                      'from the last corner to the first; c_i.s is a second name of side 0)',
        'value': '0: keeps the top on top (eps = +1); 1: turns the fabric over (eps = -1)',
        'alt_codes': STATUS_WORDS,
        'plane_groups': plane,
        'plane_totals': {'characters_nontrivial': sum(g['nontrivial'] for g in plane), 'types': len(all_classes),
                         'types_by_status': tally,
                         'trivial_by_status': {k: sum(1 for g in plane if g['trivial_alt'] == k) for k in ('A', 'N')}},
        'layer_groups': layers,
        'surfaces': surfaces,
        'flat_search': {'shadows_tried': fw['shadows_tried'], 'double_point_shadows': fw['shadows_kept'],
                        'contradictions': fw['contradictions'], 'not_found': fw['not_found']},
        'checks': checks,
    }
    with open(os.path.join(HERE, 'table.json'), 'w', encoding='utf-8') as f:
        json.dump(out, f, indent=1, ensure_ascii=False)

    # ----------------------------------------------------------------------------------------------- table.md
    L = []
    L.append('# Sidedness characters of orbifold groups: the tables')
    L.append('')
    L.append('Made by `make_tables.py` from `orbichar.py`, `plane_groups.json` and `flat_weaves.json`; the same data, with every '
             'representative character written out generator by generator, is in `table.json`. The statements and their proofs are in `report.md`.')
    L.append('')
    L.append('**Rank.** \\(r=\\dim\\operatorname{Hom}(G,\\mathbb Z/2)=2h+c+\\max(E+k-1,0)+M\\): \\(h\\) handles, \\(c\\) crosscaps, '
             '\\(E\\) = cone points of even order + cusps + funnels, \\(k\\) mirror boundaries, \\(M=\\sum_i\\max(1,\\#\\{\\text{corners of even or infinite order on boundary }i\\})\\).')
    L.append('')
    L.append('**Types.** Characters up to the homeomorphisms of the orbifold (cone and corner orders, cusps and funnels kept); '
             'for the plane groups: up to conjugacy in the affine group. The count leaves out the trivial character.')
    L.append('')
    L.append('**Weave column** (can the character be \\(\\varepsilon_{\\rm alt}\\) of an alternating weave whose strands meet in double points only?):')
    for k in ('A', 'B2', 'B4', 'O', 'N'):
        L.append('- `%s` %s' % (k, STATUS_WORDS[k]))
    L.append('')
    L.append('**Mirrors.** A mirror that keeps the top on top is *vertical* (in 3D a vertical mirror plane; on an alternating weave it is a strand); '
             'one that turns the fabric over is an *in-plane axis* (a half-turn axis lying in the fabric). `side 4–2` is the side of a mirror boundary between its corners 4 and 2.')
    L.append('')
    L.append('## 1. The 17 plane groups')
    L.append('')
    rows = []
    for g in plane:
        rows.append(['`%s`' % g['symbol'], g['hm'], g['r'], g['nontrivial'], g['types_nontrivial'], g['gs_table_8_2_1'],
                     '%d %s' % (g['layer_one_sided'], g['layer_one_sided_symbol']),
                     'yes' if g['trivial_alt'] == 'A' else 'no',
                     '%d %s' % (g['layer_with_horizontal_mirror'], g['layer_with_horizontal_mirror_symbol'])])
    rows.append(['**total**', '', '', out['plane_totals']['characters_nontrivial'], out['plane_totals']['types'], 46, '17 groups',
                 '%d yes' % out['plane_totals']['trivial_by_status']['A'], '17 groups'])
    L.append(md_table(['group', 'HM', 'r', '2^r − 1', 'types', 'G&S Table 8.2.1', 'one-sided layer group (ε trivial)',
                       'ε trivial on an alternating weave?', 'with the mirror z → −z (no weave)'], rows))
    L.append('')
    L.append('The 46 types by weave column: %s.' % status_counts(tally))
    L.append('')
    L.append('## 2. The 46 two-sided types and their layer groups')
    L.append('')
    L.append('`id` is the repo\'s (`docs/data/colored.json`); the black-white symbol and the Grünbaum–Shephard symbol are the repo\'s (`docs/data/colored-gs.json`); '
             'the layer group number and symbol are those of the two open encodings of International Tables E (spglib, PyXtal), matched to the type by computation. '
             '`-4` is the rotoinversion, `2_1` a screw axis. The last column is a set of lines whose orbit under the group (the repo\'s model of it, lattice coordinates) is a shadow whose alternating weave has this character.')
    L.append('')
    rows = []
    for g in plane:
        for c in g['classes']:
            rows.append(['`%s`' % g['symbol'], c['id'], c['shubnikov'], c['gs'], c['orbit'], c['description'], '`%s`' % c['kernel'],
                         '%d %s' % (c['layer'], c['layer_symbol']), c['alt'], c['straight_shadow'] or '—'])
    L.append(md_table(['G', 'id', 'black-white', 'G&S', 'characters', 'what the character does', 'kernel', 'layer group', 'weave', 'a straight shadow'], rows))
    L.append('')
    L.append('## 3. The study\'s surfaces')
    L.append('')
    L.append('`brief`: the brief\'s list; `classical`, `spherical`: its reference groups; `hidden`: the quotients `22223`, `2226`, `222222` of `o33`, `o3`, `oo` by the half turn that the brief expects every shape of them to have (for `3333` the corresponding groups are `2233` and `2223`, for `2233` it is `2223`, all in the brief\'s list). χ of a surface with a funnel is that of its compact core.')
    L.append('')
    rows = []
    for s in surfaces:
        rows.append(['`%s`' % s['symbol'], s['list'], s['chi'], s['r'], s['characters'], s['types_nontrivial'],
                     status_counts(s['types_by_status']), status_counts(s['characters_by_status']),
                     'yes' if s['trivial_alt'] == 'A' else 'no'])
    L.append(md_table(['surface', 'list', 'χ', 'r', '2^r', 'types (ε ≠ 1)', 'types by weave column', 'characters by weave column', 'ε trivial on an alternating weave?'], rows))
    L.append('')
    L.append('## 4. Every type of every surface')
    L.append('')
    for s in surfaces:
        L.append('### `%s`   (r = %d, %d characters, %d types)' % (s['symbol'], s['r'], s['characters'], s['types_nontrivial']))
        L.append('')
        if s['r'] == 0:
            L.append('Only the trivial character: no symmetry can turn the fabric over.')
            L.append('')
            continue
        rows = []
        for t in s['types']:
            if t['trivial']:
                continue
            rows.append([t['orbit'], ' '.join(t['flips']), t['description'], '`%s`' % t['kernel'], t['alt'],
                         '; '.join(t['alt_notes']) if t['alt'] == 'N' else '; '.join(t['alt_needs'])])
        L.append(md_table(['characters', 'generators with ε = −1', 'what it does', 'kernel', 'weave', 'why / what it needs'], rows))
        L.append('')
    L.append('## 5. The 80 layer groups as (plane group, character)')
    L.append('')
    rows = []
    for n in range(1, 81):
        d = layers[str(n)]
        kind = {'one-sided': 'ε trivial', 'grey': 'has the mirror z → −z', 'two-sided': d['class']}[d['kind']]
        rows.append([n, d['symbol_spglib'], d['hm'], kind])
    L.append(md_table(['No.', 'symbol', 'plane group of the projection', 'character'], rows))
    L.append('')
    with open(os.path.join(HERE, 'table.md'), 'w', encoding='utf-8') as f:
        f.write('\n'.join(L))
    print('plane groups: %d characters, %d types; by weave column: %s' % (out['plane_totals']['characters_nontrivial'], len(all_classes), status_counts(tally)))
    print('trivial character on an alternating weave: %s' % out['plane_totals']['trivial_by_status'])
    for s in surfaces:
        print('%-8s chi %-7s r %d  2^r %-3d types %-2d  %-22s trivial %s' % (s['symbol'], s['chi'], s['r'], s['characters'], s['types_nontrivial'], status_counts(s['types_by_status']), s['trivial_alt']))
    print('wrote table.json, table.md')


if __name__ == '__main__':
    main()
