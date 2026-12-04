#!/usr/bin/env python3
"""planegroups.py -- the 17 plane groups: characters, types, kernels and layer groups, checked against the repo.

What is computed here, exactly (rational arithmetic):
  1. For each of the 17 groups, concrete isometries (in the repo's models, enumerate/enumerate_colored.py) for the
     generators of the standard presentation; the relators are checked, and that the generators generate the group.
  2. Every subgroup of index 2 (the repo's subgroups_index_k) is turned into a character on those generators; the
     map is checked to be a bijection onto the non-trivial solutions of the presentation's linear system over F_2
     (so 2^r - 1 is counted twice, independently).
  3. The classes of those subgroups under the affine normaliser (the repo's normaliser_moves / orbits: the 46
     black-white groups) are compared, as partitions, with the orbits of orbichar.types (the moves of the report).
  4. The plane group of each kernel (the repo's classify_concrete) is compared with orbichar.kernel (polygon gluing).
  5. The 80 layer groups, from two sources (pyxtal's layer.csv, spglib's spg_database.c), are projected to the
     plane: each is a plane group G with a character (the sign of z); the pair is classified into the repo's
     classes.  This gives, for each of the 46 types, its layer group number and symbol.

Run:  python3 -I -B planegroups.py     (writes plane_groups.json, prints a log; -I because it reads downloaded files)
"""
import sys
sys.dont_write_bytecode = True
import os
import re
import csv
import ast
import json
import itertools

HERE = os.path.dirname(os.path.abspath(__file__))
# (copy in orbifold-weaves-in-depth/research: the repo is the one this file sits in, four folders up)
REPO = os.environ.get('AGF_REPO', os.path.normpath(os.path.join(HERE, '..', '..', '..', '..')))
sys.path.insert(0, os.path.join(REPO, 'enumerate'))
sys.path.insert(0, HERE)                 # so that it also runs under python3 -I
import enumerate_colored as EC          # noqa: E402  (read only: nothing in it is run that writes)
import enumerate_patterns as EP         # noqa: E402
import orbichar as OC                   # noqa: E402

F = EC.F
I2, ZERO = EC.I2, EC.ZERO
IDENT = (I2, ZERO)
H2 = F(1, 2)
pt = EP.pt

CONWAY = {hm: orb.replace('◦', 'o').replace('×', 'x') for hm, orb, _, _ in EC.WALLPAPERS}
HM_OF_KEY = {OC.key_of(OC.parse(c)): hm for hm, c in CONWAY.items()}


def log(*a):
    print(*a)
    sys.stdout.flush()


# ---------------------------------------------------------------------------------------------------------------
# 1. concrete generators of the standard presentation

def gpow(el, n):
    if n < 0:
        el, n = EC.ginv(el), -n
    out = IDENT
    for _ in range(n):
        out = EC.gmul(out, el)
    return out


def word_value(gens, word):
    out = IDENT
    for g, e in word:
        out = EC.gmul(out, gpow(gens[g], e))
    return out


def concrete(hm):
    g = EC.GROUPS[hm]
    refl, rot = EP.refl_through, EP.rot_about
    if hm == 'p1':
        return {'a1': EP.transl(1, 0), 'b1': EP.transl(0, 1)}
    if hm == 'p2':
        cs = [pt(0, 0), pt(H2, 0), pt(H2, H2), pt(0, H2)]
        return {'x%d' % (j + 1): rot(g, c, 2) for j, c in enumerate(cs)}
    if hm == 'pm':
        return {'e1': EP.transl(1, 0), 'c1.0': refl(g, pt(0, 0), pt(1, 0)),
                'e2': EP.transl(-1, 0), 'c2.0': refl(g, pt(0, H2), pt(1, H2))}
    if hm == 'pg':
        return {'d1': (EC.MX, pt(H2, 0)), 'd2': (EC.MX, pt(-H2, 1))}
    if hm == 'cm':
        d = (EC.SW, pt(1, 0))
        return {'e1': EC.ginv(EC.gmul(d, d)), 'c1.0': refl(g, pt(0, 0), pt(1, 1)), 'd1': d}
    if hm == 'pmm':
        c0 = refl(g, pt(0, 0), pt(1, 0))
        return {'e1': IDENT, 'c1.0': c0, 'c1.1': refl(g, pt(H2, 0), pt(H2, 1)),
                'c1.2': refl(g, pt(0, H2), pt(1, H2)), 'c1.3': refl(g, pt(0, 0), pt(0, 1)), 'c1.4': c0}
    if hm == 'pmg':
        x1, x2 = rot(g, pt(0, 0), 2), rot(g, pt(0, H2), 2)
        return {'x1': x1, 'x2': x2, 'e1': EC.ginv(EC.gmul(x1, x2)), 'c1.0': refl(g, pt(F(1, 4), 0), pt(F(1, 4), 1))}
    if hm == 'pgg':
        return {'x1': rot(g, pt(0, 0), 2), 'x2': rot(g, pt(H2, 0), 2), 'd1': (EC.MX, pt(H2, H2))}
    if hm == 'cmm':
        x1 = rot(g, pt(H2, 0), 2)
        e1 = EC.ginv(x1)
        c0 = refl(g, pt(0, 0), pt(1, 1))
        c1 = refl(g, pt(1, 0), pt(0, 1))
        c2 = EC.gmul(EC.gmul(EC.ginv(e1), c0), e1)
        return {'x1': x1, 'e1': e1, 'c1.0': c0, 'c1.1': c1, 'c1.2': c2}
    if hm == 'p4':
        x1, x2 = rot(g, pt(0, 0), 4), rot(g, pt(H2, H2), 4)
        return {'x1': x1, 'x2': x2, 'x3': EC.ginv(EC.gmul(x1, x2))}
    if hm == 'p4m':
        c0 = refl(g, pt(0, 0), pt(1, 0))
        return {'e1': IDENT, 'c1.0': c0, 'c1.1': refl(g, pt(0, 0), pt(1, 1)),
                'c1.2': refl(g, pt(H2, 0), pt(H2, 1)), 'c1.3': c0}
    if hm == 'p4g':
        x1 = rot(g, pt(0, 0), 4)
        e1 = EC.ginv(x1)
        c0 = refl(g, pt(0, H2), pt(H2, 1))
        return {'x1': x1, 'e1': e1, 'c1.0': c0, 'c1.1': EC.gmul(EC.gmul(EC.ginv(e1), c0), e1)}
    if hm == 'p3':
        x1, x2 = rot(g, pt(0, 0), 3), rot(g, pt(F(2, 3), F(1, 3)), 3)
        return {'x1': x1, 'x2': x2, 'x3': EC.ginv(EC.gmul(x1, x2))}
    if hm == 'p3m1':
        A, B, C = pt(0, 0), pt(F(2, 3), F(1, 3)), pt(F(1, 3), F(2, 3))
        c0 = refl(g, C, A)
        return {'e1': IDENT, 'c1.0': c0, 'c1.1': refl(g, A, B), 'c1.2': refl(g, B, C), 'c1.3': c0}
    if hm == 'p31m':
        x1 = rot(g, pt(F(2, 3), F(1, 3)), 3)
        e1 = EC.ginv(x1)
        c0 = refl(g, pt(0, 0), pt(1, 1))
        return {'x1': x1, 'e1': e1, 'c1.0': c0, 'c1.1': EC.gmul(EC.gmul(EC.ginv(e1), c0), e1)}
    if hm == 'p6':
        x1, x2 = rot(g, pt(0, 0), 6), rot(g, pt(F(2, 3), F(1, 3)), 3)
        return {'x1': x1, 'x2': x2, 'x3': EC.ginv(EC.gmul(x1, x2))}
    if hm == 'p6m':
        six, three, two = pt(0, 0), pt(F(2, 3), F(1, 3)), pt(H2, 0)
        c0 = refl(g, two, six)                       # corners in the order 6, 3, 2: c0|c1 at 6, c1|c2 at 3, c2|c0 at 2
        return {'e1': IDENT, 'c1.0': c0, 'c1.1': refl(g, six, three), 'c1.2': refl(g, three, two), 'c1.3': c0}
    raise KeyError(hm)


def generated(gens, targets, depth=7, box=3):
    """Do the elements gens generate every target?  Words up to the given length, translation parts in a box."""
    els = [e for e in gens if e != IDENT]
    els += [EC.ginv(e) for e in els]
    seen = {IDENT}
    frontier = [IDENT]
    want = set(targets)
    for _ in range(depth):
        nxt = []
        for a in frontier:
            for b in els:
                c = EC.gmul(a, b)
                if c in seen or abs(c[1][0]) > box or abs(c[1][1]) > box:
                    continue
                seen.add(c)
                nxt.append(c)
        frontier = nxt
        if want <= seen:
            return True
    return want <= seen


# ---------------------------------------------------------------------------------------------------------------
# 5. layer groups from two open sources

def parse_xyz(s):
    """'x+1/2,-y,-z' -> (R, t): R a 3x3 integer matrix (rows), t a vector of Fractions."""
    R, t = [], []
    for comp in s.replace(' ', '').split(','):
        row = [0, 0, 0]
        const = F(0)
        for tok in re.findall(r'[+-]?[^+-]+', comp):
            sign = -1 if tok[0] == '-' else 1
            body = tok.lstrip('+-')
            if body[-1] in 'xyz':
                num = body[:-1].rstrip('*')
                row['xyz'.index(body[-1])] += sign * (int(num) if num else 1)
            else:
                const += sign * F(body)
        R.append(tuple(row))
        t.append(const)
    return tuple(R), tuple(t)


def layers_pyxtal():
    path = os.path.join(HERE, 'sources', 'pyxtal', 'layer.csv')
    out = {}
    with open(path, newline='') as f:
        for row in csv.reader(f):
            if len(row) != 2 or not row[0].isdigit() or int(row[0]) == 0:
                continue
            wyck = ast.literal_eval(row[1])
            out[int(row[0])] = [parse_xyz(s) for s in wyck[0]]
    sym = json.load(open(os.path.join(HERE, 'sources', 'pyxtal', 'symbols.json')))['layer_group']
    return out, {k + 1: s for k, s in enumerate(sym)}


def layers_spglib():
    # (copy in research/: the full spg_database.c is 680 KB; sources/spglib/spg_layers.c is its layer-group part with
    # every index kept, written by sources/spglib/trim_spglib.py. The full file is read when it is there.)
    full = os.path.join(HERE, 'sources', 'spglib', 'spg_database.c')
    path = full if os.path.exists(full) else os.path.join(HERE, 'sources', 'spglib', 'spg_layers.c')
    src = open(path, encoding='utf-8').read()
    m = re.search(r'static\s+(?:const\s+)?int\s+(?:const\s+)?symmetry_operations\[\]\s*=\s*\{(.*?)\};', src, re.S)
    body = re.sub(r'/\*.*?\*/', '', m.group(1), flags=re.S)
    enc = [int(x) for x in re.findall(r'-?\d+', body)]
    m = re.search(r'layer_symmetry_operation_index\[\]\[2\]\s*=\s*\{(.*?)\};', src, re.S)
    body = re.sub(r'/\*.*?\*/', '', m.group(1), flags=re.S)
    idx = [(int(a), int(b)) for a, b in re.findall(r'\{\s*(\d+)\s*,\s*(\d+)\s*\}', body)]
    m = re.search(r'layer_group_types\[\]\s*=\s*\{(.*?)\n\};', src, re.S)
    body = re.sub(r'/\*.*?\*/', '', m.group(1), flags=re.S)
    types = re.findall(r'\{\s*(\d+)\s*,\s*"([^"]*)"\s*,\s*"([^"]*)"\s*,\s*"([^"]*)"\s*,\s*"([^"]*)"\s*,\s*"([^"]*)"\s*,\s*"([^"]*)"', body)
    out, sym = {}, {}
    for hall, tp in enumerate(types):
        num = int(tp[0])
        if num == 0 or num in out:
            continue                                   # the first setting of each layer group
        n, start = idx[hall]
        ops = []
        for e in enc[start:start + n]:
            r, tt = e % 19683, e // 19683
            rot, deg = [], 6561
            for i in range(3):
                row = []
                for j in range(3):
                    row.append((r % (deg * 3)) // deg - 1)
                    deg //= 3
                rot.append(tuple(row))
            tr, deg = [], 144
            for i in range(3):
                tr.append(F((tt % (deg * 12)) // deg, 12))
                deg //= 12
            ops.append((tuple(rot), tuple(tr)))
        out[num] = ops
        sym[num] = tp[5].strip()
    return out, sym


def layers_wikipedia():
    """number -> symbol from the raw wikitext of Wikipedia's "Layer group" table (rows "!62" then "| p4/nbm")."""
    lines = open(os.path.join(HERE, 'sources', 'wikipedia', 'Layer_group.wiki'), encoding='utf-8').read().split('\n')
    out = {}
    for k, line in enumerate(lines[:-1]):
        m = re.match(r'^!\s*(\d+)\s*$', line)
        if m and lines[k + 1].startswith('|'):
            t = lines[k + 1][1:].strip()
            t = re.sub(r'\{\{overline\|(\d)\}\}', r'-\1', t)
            t = re.sub(r'<sub>(\d)</sub>', r'_\1', t)
            out[int(m.group(1))] = t.replace(' ', '')
    return out


def frac_inv2(B):
    d = B[0][0] * B[1][1] - B[0][1] * B[1][0]
    return ((B[1][1] / d, -B[0][1] / d), (-B[1][0] / d, B[0][0] / d))


def fmul(A, B):
    return tuple(tuple(sum(A[i][k] * B[k][j] for k in range(2)) for j in range(2)) for i in range(2))


def fvec(A, v):
    return tuple(A[i][0] * v[0] + A[i][1] * v[1] for i in range(2))


def project_layer(ops):
    """A layer group (operations (R, t), z the direction without translations) as a plane group with a character.
    Returns (kind, Gops, sub): kind 'one-sided' (no operation turns z over), 'grey' (it holds the mirror z -> -z) or
    'two-sided'; Gops the plane group in a primitive basis (M -> v mod 1); sub the repo's Sub of the operations that
    keep z (None unless two-sided)."""
    plane = []
    for R, t in ops:
        assert R[0][2] == 0 and R[1][2] == 0 and R[2][0] == 0 and R[2][1] == 0 and abs(R[2][2]) == 1 and t[2] == 0, (R, t)
        plane.append((((R[0][0], R[0][1]), (R[1][0], R[1][1])), (F(t[0]) % 1, F(t[1]) % 1), R[2][2]))
    # is the list closed under composition (mod the unit cell)?  a check of the source
    S = {(M, v, s) for M, v, s in plane}
    for (M1, v1, s1) in plane:
        for (M2, v2, s2) in plane:
            M = EC.mmul(M1, M2)
            v = EC.vadd(v1, EC.mvec(M1, v2))
            assert (M, (v[0] % 1, v[1] % 1), s1 * s2) in S, 'the operations are not closed'
    lat3 = [(F(1), F(0)), (F(0), F(1))] + [v for M, v, s in plane if M == I2 and s == 1 and v != ZERO]
    anti = [v for M, v, s in plane if M == I2 and s == -1]
    if not any(s == -1 for _, _, s in plane):
        kind = 'one-sided'
    elif any(v == ZERO for v in anti):
        kind = 'grey'
    else:
        kind = 'two-sided'
    lat2 = lat3 + [v for v in anti if v != ZERO]
    hnf = EC.hnf_of([(int(12 * v[0]), int(12 * v[1])) for v in lat2])
    B = ((F(hnf[0][0], 12), F(hnf[0][1], 12)), (F(0), F(hnf[1][1], 12)))        # columns: a primitive basis of lat2
    Bi = frac_inv2(B)
    Gops, w, Q = {}, {}, set()
    for M, v, s in plane:
        Mp = fmul(Bi, fmul(M, B))
        assert all(x.denominator == 1 for row in Mp for x in row)
        Mp = tuple(tuple(int(x) for x in row) for row in Mp)
        vp = fvec(Bi, v)
        vm = (vp[0] % 1, vp[1] % 1)
        if Mp in Gops:
            assert Gops[Mp] == vm, 'two operations with one matrix differ by more than a translation'
        Gops[Mp] = vm
        if s == 1:
            Q.add(Mp)
            w.setdefault(Mp, vp)
    sub = None
    if kind == 'two-sided':
        L = EC.hnf_of([tuple(int(x) for x in fvec(Bi, v)) for v in lat3])
        sub = EC.Sub(L, Q, {M: w[M] for M in Q})
    return kind, Gops, sub


# ---------------------------------------------------------------------------------------------------------------

def main():
    out = {'groups': [], 'classes': [], 'layers': {}}
    # the repo's 46 classes with its own ids
    results = EC.enumerate_all(kmax=2, verbose=False)
    for r in results:
        r['subType'] = EC.classify_concrete(EC.as_concrete_group(r['sub']))
    results.sort(key=lambda r: (r['k'], EC.ORDER17.index(r['hm']), EC.ORDER17.index(r['subType']),
                                EC.lat_index(r['sub'].L), str(r['sub'].key)))
    counters = {}
    for r in results:
        counters[r['hm']] = counters.get(r['hm'], 0) + 1
        r['id'] = 'c2-%s-%d' % (r['hm'], counters[r['hm']])
    assert len(results) == 46
    colored = {g['id']: g for g in json.load(open(os.path.join(REPO, 'docs', 'data', 'colored.json')))['groups']}
    gsmap = json.load(open(os.path.join(REPO, 'docs', 'data', 'colored-gs.json')))['groups']
    for r in results:
        c = colored[r['id']]
        assert c['base']['hm'] == r['hm'] and c['sub']['hm'] == r['subType'], r['id']
        assert c['latticeIndex'] == EC.lat_index(r['sub'].L), r['id']
    log('the repo: 46 classes of index-2 subgroups, ids and kernel types agree with docs/data/colored.json')
    table = {hm: EC.TABLE_8_2_1[hm][0] for hm in EC.ORDER17}
    assert sum(table.values()) == 46

    key2id, index_of = {}, {}
    total_chars = 0
    for hm in EC.ORDER17:
        g = EC.GROUPS[hm]
        orb = OC.parse(CONWAY[hm])
        names = OC.gen_names(orb)
        gens = concrete(hm)
        assert set(gens) == set(names), (hm, sorted(gens), names)
        # 1. relators and generation
        _, rels = OC.presentation(orb)
        for w in rels:
            assert word_value(gens, w) == IDENT, (hm, w)
        for nm, el in gens.items():
            assert el == IDENT or EP.in_group(g, el), (hm, nm)
        assert generated(list(gens.values()), g.full_gens), (hm, 'the generators do not generate')
        # 2. subgroups of index 2 <-> characters
        subs = EC.subgroups_index_k(g, 2)
        index = {s.key: s for s in subs}
        index_of[hm] = index
        eps_of = {}
        for s in subs:
            eps = {nm: (0 if (el == IDENT or s.contains(el)) else 1) for nm, el in gens.items()}
            assert OC.is_character(orb, eps) and any(eps.values()), (hm, eps)
            eps_of[s.key] = eps
        vecs = {OC.vec(orb, e) for e in eps_of.values()}
        r = OC.rank_by_linear_algebra(orb)
        assert r == OC.rank_by_formula(orb)
        assert len(vecs) == len(subs) == 2 ** r - 1, (hm, len(vecs), len(subs), r)
        total_chars += len(subs)
        # 3. classes under the affine normaliser against the orbits of the moves
        cls = EC.orbits(subs, EC.normaliser_moves(g))
        part_repo = {frozenset(OC.vec(orb, eps_of[k]) for k in o) for o in cls}
        orb2, mine = OC.types(orb)
        part_mine = {frozenset(OC.vec(orb, e) for e in o) for o in mine[1:]}
        assert part_repo == part_mine, (hm, 'the two partitions differ')
        assert len(cls) == table[hm], (hm, len(cls))
        # 4. kernels
        for s in subs:
            ker = OC.kernel(orb, eps_of[s.key])
            assert HM_OF_KEY[OC.key_of(ker)] == EC.classify_concrete(EC.as_concrete_group(s)), (hm, s.key)
        rows = [x for x in results if x['hm'] == hm]
        for x in rows:
            for k in x['orbit']:
                key2id[(hm, k)] = x['id']
        triv = {nm: 0 for nm in names}
        out['groups'].append({'hm': hm, 'conway': CONWAY[hm], 'r': r, 'characters': 2 ** r - 1, 'types': len(cls),
                              'gs_table_8_2_1': table[hm], 'trivial_alt': OC.alt_status(orb, triv)[0]})
        for x in rows:
            orbit_eps = sorted((eps_of[k] for k in x['orbit']), key=lambda e: (sum(e.values()), OC.vec(orb, e)))
            rep = orbit_eps[0]
            ker = OC.kernel(orb, rep)
            st = OC.alt_status(orb, rep)
            out['classes'].append({'id': x['id'], 'hm': hm, 'conway': CONWAY[hm], 'orbit': len(x['orbit']),
                                   'rep': rep, 'members': orbit_eps, 'kernel_hm': x['subType'],
                                   'kernel_conway': CONWAY[x['subType']], 'kernel_key_text': ker.text(),
                                   'gs': gsmap[x['id']]['gs'], 'shubnikov': gsmap[x['id']]['shubnikov'],
                                   'alt': st[0], 'alt_notes': st[1], 'alt_needs': st[2]})
        log('%-5s %-6s r=%d  characters %2d  types %d (G&S %d)  relators ok, generators generate, partition = normaliser classes, kernels = repo'
            % (hm, CONWAY[hm], r, 2 ** r - 1, len(cls), table[hm]))
    assert total_chars == sum(g['characters'] for g in out['groups']) == 74
    out['total_characters'] = total_chars
    log('in all: %d subgroups of index 2 in the 17 groups, in 46 classes' % total_chars)

    # 5. layer groups
    sources = {'pyxtal': layers_pyxtal(), 'spglib': layers_spglib()}
    found = {}
    for src, (ops_of, sym) in sources.items():
        assert sorted(ops_of) == list(range(1, 81)), (src, len(ops_of))
        res = {}
        for num in range(1, 81):
            kind, Gops, sub = project_layer(ops_of[num])
            hm, A, t = EC.classify_with_map(Gops)
            cid = None
            if kind == 'two-sided':
                sub2 = EC.apply_move(sub, (A, t))
                assert sub2.key in index_of[hm], (src, num, 'the kernel is not among the subgroups of index 2')
                cid = key2id[(hm, sub2.key)]
            res[num] = {'kind': kind, 'hm': hm, 'class': cid, 'symbol': sym[num]}
        found[src] = res
        kinds = [res[n]['kind'] for n in res]
        log('%s: 80 layer groups read, closed under composition: %d one-sided, %d two-sided, %d with the mirror z -> -z'
            % (src, kinds.count('one-sided'), kinds.count('two-sided'), kinds.count('grey')))
        ids = [res[n]['class'] for n in res if res[n]['kind'] == 'two-sided']
        assert len(ids) == 46 and len(set(ids)) == 46, (src, 'not a bijection onto the 46 classes')
        assert sorted(res[n]['hm'] for n in res if res[n]['kind'] == 'one-sided') == sorted(EC.ORDER17)
        assert sorted(res[n]['hm'] for n in res if res[n]['kind'] == 'grey') == sorted(EC.ORDER17)
    same = all(found['pyxtal'][n]['kind'] == found['spglib'][n]['kind'] and found['pyxtal'][n]['hm'] == found['spglib'][n]['hm']
               and found['pyxtal'][n]['class'] == found['spglib'][n]['class'] for n in range(1, 81))
    log('pyxtal and spglib give the same plane group and the same class for each of the 80 numbers: %s' % same)
    assert same
    symdiff = [(n, found['pyxtal'][n]['symbol'], found['spglib'][n]['symbol']) for n in range(1, 81)
               if found['pyxtal'][n]['symbol'].replace('_', '') != found['spglib'][n]['symbol'].replace('_', '')]
    log('symbols that the two sources write differently: %s' % symdiff)
    wiki = layers_wikipedia()
    wdiff = [(n, wiki.get(n), found['spglib'][n]['symbol']) for n in range(1, 81) if wiki.get(n) != found['spglib'][n]['symbol']]
    log('Wikipedia\'s table of the 80 layer groups (it cites International Tables E): %d numbers read, symbols that differ from spglib\'s: %s'
        % (len(wiki), wdiff))
    out['symbol_sources'] = {'pyxtal_vs_spglib_differences': symdiff, 'wikipedia_numbers_read': len(wiki),
                             'wikipedia_vs_spglib_differences': wdiff}
    layer_of = {found['pyxtal'][n]['class']: n for n in range(1, 81) if found['pyxtal'][n]['kind'] == 'two-sided'}
    for c in out['classes']:
        n = layer_of[c['id']]
        c['layer'] = n
        c['layer_symbol'] = found['spglib'][n]['symbol']
    for n in range(1, 81):
        out['layers'][str(n)] = {'kind': found['pyxtal'][n]['kind'], 'hm': found['pyxtal'][n]['hm'],
                                 'class': found['pyxtal'][n]['class'], 'symbol_spglib': found['spglib'][n]['symbol'],
                                 'symbol_pyxtal': found['pyxtal'][n]['symbol']}
    for gdat in out['groups']:
        gdat['layer_one_sided'] = next(n for n in range(1, 81) if found['pyxtal'][n]['kind'] == 'one-sided' and found['pyxtal'][n]['hm'] == gdat['hm'])
        gdat['layer_grey'] = next(n for n in range(1, 81) if found['pyxtal'][n]['kind'] == 'grey' and found['pyxtal'][n]['hm'] == gdat['hm'])
    with open(os.path.join(HERE, 'plane_groups.json'), 'w', encoding='utf-8') as f:
        json.dump(out, f, indent=1, ensure_ascii=False)
    log('')
    log('%-10s %-6s %-9s %-7s %-5s %-28s %-4s %s' % ('id', 'G', 'Belov', 'kernel', 'orbit', 'turns the fabric over', 'alt', 'layer group'))
    for c in out['classes']:
        flips = ' '.join(k for k in OC.gen_names(OC.parse(c['conway'])) if c['rep'][k])
        log('%-10s %-6s %-9s %-7s %-5d %-28s %-4s %d %s' % (c['id'], c['conway'], c['shubnikov'], c['kernel_conway'], c['orbit'], flips, c['alt'], c['layer'], c['layer_symbol']))
    log('wrote plane_groups.json')


if __name__ == '__main__':
    main()
