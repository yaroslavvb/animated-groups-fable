#!/usr/bin/env python3
"""orbichar.py -- sidedness characters Hom(G, Z/2) of orbifold groups.

Pure Python, no dependencies.  Everything is exact (ints, Fractions, F_2 bitmasks).

An orbifold symbol is read in the grammar of the Fenchel-Nielsen page, plus crosscaps:

    o        a handle                      (before the first *)
    2..9     a cone point of that order    ((12) for an order of two digits)
    i  or ∞  a cusp (a cone point of infinite order)
    f        an open funnel
    *        a mirror boundary; the digits (or i) after it are its corners, in cyclic order
    x        a crosscap                    (at the end)

What is here
    parse(text) -> Orb
    presentation(orb) -> (gens, relators)          the standard presentation (Macbeath 1967, Wilkie 1966)
    rank_by_linear_algebra(orb)                    dim Hom(G, F_2) from the presentation, by elimination over F_2
    rank_by_formula(orb)                           the closed formula of the report
    characters(orb)                                all homomorphisms G -> F_2, as dicts generator -> 0/1
    kernel_by_gluing(orb, eps)                     the orbifold of ker(eps): two copies of the canonical polygon glued
    kernel_by_rule(orb, eps)                       the same by the closed rule of the report (coarse key)
    abelianisation / kernel_abelianisation         H_1 by Smith normal form; of the kernel by Reidemeister-Schreier
    types(orb)                                     orbits of the characters under the homeomorphisms of the orbifold
    alt_status(orb, eps)                           can eps be eps_alt of an alternating double-point weave?
"""

from fractions import Fraction as Fr
import itertools
import math

INF = math.inf


# --------------------------------------------------------------------------------------------------------------
# symbols

def otext(n):
    """An order as the page writes it."""
    if n == INF:
        return 'i'
    return str(n) if n < 10 else '(%d)' % n


class Orb:
    """handles, cones (orders, INF = cusp), funnels, mirrors (each a list of corner orders, cyclic), crosscaps."""

    def __init__(self, handles=0, cones=(), funnels=0, mirrors=(), crosscaps=0):
        self.handles = int(handles)
        self.cones = list(cones)
        self.funnels = int(funnels)
        self.mirrors = [list(c) for c in mirrors]
        self.crosscaps = int(crosscaps)

    def text(self):
        s = 'o' * self.handles + ''.join(otext(m) for m in self.cones) + 'f' * self.funnels
        s += ''.join('*' + ''.join(otext(n) for n in c) for c in self.mirrors) + 'x' * self.crosscaps
        return s or '1'

    __repr__ = text

    def chi_orb(self):
        """The orbifold Euler characteristic (a funnel counts as a removed disc: -1, like a cusp)."""
        chi = Fr(2) - 2 * self.handles - self.crosscaps - len(self.mirrors) - self.funnels
        for m in self.cones:
            chi -= 1 if m == INF else Fr(m - 1, m)
        for c in self.mirrors:
            for n in c:
                chi -= Fr(1, 2) if n == INF else Fr(n - 1, 2 * n)
        return chi

    def geometry(self):
        """'S', 'E' or 'H' by the sign of the Euler characteristic (a surface with a funnel is hyperbolic)."""
        if self.funnels:
            return 'H'
        x = self.chi_orb()
        return 'S' if x > 0 else 'E' if x == 0 else 'H'


def parse(text):
    t = str(text).replace(' ', '').replace('∗', '*').replace('×', 'x').replace('∞', 'i').replace('◦', 'o')
    handles = funnels = crosscaps = 0
    cones, mirrors = [], []
    cur = None
    k = 0
    while k < len(t):
        ch = t[k]
        if ch in 'oO':
            if cur is not None:
                raise ValueError('write the handles first: ' + text)
            handles += 1
        elif ch in 'fF':
            if cur is not None:
                raise ValueError('write a funnel before the first *: ' + text)
            funnels += 1
        elif ch == '*':
            cur = []
            mirrors.append(cur)
        elif ch in 'xX':
            crosscaps += 1
        elif ch in 'iI':
            (cones if cur is None else cur).append(INF)
        elif ch.isdigit():
            n = int(ch)
            if n < 2:
                raise ValueError('an order is 2 or more: ' + text)
            (cones if cur is None else cur).append(n)
        elif ch == '(':
            j = t.index(')', k)
            (cones if cur is None else cur).append(int(t[k + 1:j]))
            k = j
        else:
            raise ValueError('cannot read %r in %r' % (ch, text))
        k += 1
    return Orb(handles, cones, funnels, mirrors, crosscaps)


# --------------------------------------------------------------------------------------------------------------
# the standard presentation
#
#   generators   a_i, b_i (handles)   d_i (crosscaps)   x_j (cone points, cusps)   f_k (funnels)
#                e_i (the loop round mirror boundary i)   c_{i,0..s_i} (the reflections of boundary i)
#   relators     x_j^{m_j} (m_j finite)      c_{i,j}^2      (c_{i,j-1} c_{i,j})^{n_{i,j}} (n finite)
#                e_i^{-1} c_{i,0} e_i c_{i,s_i}
#                x_1 ... x_p  f_1 ... f_F  e_1 ... e_k  [a_1,b_1] ... [a_h,b_h]  d_1^2 ... d_c^2
# (Macbeath, Canad. J. Math. 19 (1967) 1192-1205; Wilkie, Math. Z. 91 (1966) 87-102.  A cusp is a cone point
#  whose generator has no power relation; a funnel is a boundary component with no reflections: one generator.)

def gen_names(orb):
    g = []
    for i in range(orb.handles):
        g += ['a%d' % (i + 1), 'b%d' % (i + 1)]
    g += ['d%d' % (i + 1) for i in range(orb.crosscaps)]
    g += ['x%d' % (j + 1) for j in range(len(orb.cones))]
    g += ['f%d' % (k + 1) for k in range(orb.funnels)]
    for i, c in enumerate(orb.mirrors):
        g.append('e%d' % (i + 1))
        g += ['c%d.%d' % (i + 1, j) for j in range(len(c) + 1)]
    return g


def presentation(orb):
    """(gens, relators); a relator is a list of (generator, exponent)."""
    gens = gen_names(orb)
    rel = []
    for j, m in enumerate(orb.cones):
        if m != INF:
            rel.append([('x%d' % (j + 1), m)])
    for i, c in enumerate(orb.mirrors):
        s = len(c)
        cn = ['c%d.%d' % (i + 1, j) for j in range(s + 1)]
        for name in cn:
            rel.append([(name, 2)])
        for j in range(1, s + 1):
            if c[j - 1] != INF:
                rel.append([(cn[j - 1], 1), (cn[j], 1)] * c[j - 1])
        e = 'e%d' % (i + 1)
        rel.append([(e, -1), (cn[0], 1), (e, 1), (cn[s], 1)])
    long = [('x%d' % (j + 1), 1) for j in range(len(orb.cones))]
    long += [('f%d' % (k + 1), 1) for k in range(orb.funnels)]
    long += [('e%d' % (i + 1), 1) for i in range(len(orb.mirrors))]
    for i in range(orb.handles):
        a, b = 'a%d' % (i + 1), 'b%d' % (i + 1)
        long += [(a, 1), (b, 1), (a, -1), (b, -1)]
    for i in range(orb.crosscaps):
        long += [('d%d' % (i + 1), 2)]
    if long:
        rel.append(long)
    return gens, rel


# --------------------------------------------------------------------------------------------------------------
# linear algebra over F_2 (rows are bitmasks)

def f2_rank(rows):
    rows = [r for r in rows if r]
    rank = 0
    while rows:
        p = rows.pop()
        if not p:
            continue
        rank += 1
        low = p & -p
        rows = [(r ^ p) if (r & low) else r for r in rows]
        rows = [r for r in rows if r]
    return rank


def f2_nullspace(rows, n):
    """A basis of {v in F_2^n : <row, v> = 0 for every row}, as bitmasks."""
    # reduced row echelon form
    piv = {}                                   # pivot bit -> row
    for r in rows:
        for b, pr in piv.items():
            if r >> b & 1:
                r ^= pr
        if r:
            b = r.bit_length() - 1
            for b2 in list(piv):
                if piv[b2] >> b & 1:
                    piv[b2] ^= r
            piv[b] = r
    free = [b for b in range(n) if b not in piv]
    basis = []
    for fb in free:
        v = 1 << fb
        for b, pr in piv.items():
            if pr >> fb & 1:
                v |= 1 << b
        basis.append(v)
    return basis


def relation_rows(orb):
    """The relators abelianised mod 2: one bitmask per relator (bit = generator index)."""
    gens, rel = presentation(orb)
    idx = {g: k for k, g in enumerate(gens)}
    rows = []
    for w in rel:
        r = 0
        for g, e in w:
            if e % 2:
                r ^= 1 << idx[g]
        rows.append(r)
    return gens, rows


def rank_by_linear_algebra(orb):
    gens, rows = relation_rows(orb)
    return len(gens) - f2_rank(rows)


def even(n):
    return n == INF or n % 2 == 0


def rank_by_formula(orb):
    """r = 2h + c + max(E + k - 1, 0) + M:
         h handles, c crosscaps,
         E = cone points of even order + cusps + funnels,
         k = mirror boundaries,
         M = sum over the mirror boundaries of max(1, number of its corners of even or infinite order)."""
    E = sum(1 for m in orb.cones if even(m)) + orb.funnels
    k = len(orb.mirrors)
    M = sum(max(1, sum(1 for n in c if even(n))) for c in orb.mirrors)
    return 2 * orb.handles + orb.crosscaps + max(E + k - 1, 0) + M


def characters(orb):
    """Every homomorphism G -> F_2 as a dict generator -> 0/1 (0: keeps the top on top; 1: turns the fabric over)."""
    gens, rows = relation_rows(orb)
    basis = f2_nullspace(rows, len(gens))
    out = []
    for coeffs in itertools.product((0, 1), repeat=len(basis)):
        v = 0
        for c, b in zip(coeffs, basis):
            if c:
                v ^= b
        out.append({g: v >> k & 1 for k, g in enumerate(gens)})
    out.sort(key=lambda e: (sum(e.values()), tuple(e[g] for g in gens)))
    return out


def is_character(orb, eps):
    gens, rows = relation_rows(orb)
    v = sum(eps[g] << k for k, g in enumerate(gens))
    return all(bin(r & v).count('1') % 2 == 0 for r in rows)


def vec(orb, eps):
    return tuple(eps[g] for g in gen_names(orb))


# --------------------------------------------------------------------------------------------------------------
# the orbifold of the kernel, by gluing two copies of the canonical polygon
#
# The canonical fundamental polygon of the presentation has the sides, in order round its boundary,
#     xi_j xi_j'  (each cone point, cusp, funnel)      paired by x_j, the cone point the vertex between them
#     eps_i gamma_{i,0} ... gamma_{i,s_i} eps_i'       eps_i, eps_i' paired by e_i; gamma_{i,j} fixed by c_{i,j}
#     alpha_i beta_i alpha_i' beta_i'                  alpha's paired by one of a_i, b_i and beta's by the other
#     delta_i delta_i*                                 paired by d_i (a glide: the two sides run the same way)
# For K = ker(eps) of index 2 a fundamental polygon is P u gP (g not in K): two sheets.  Side s of sheet t is glued
# to its partner on sheet t + eps(pairing generator); a side gamma with eps(c) = 1 is glued to the same side of the
# other sheet (the mirror opens up), one with eps(c) = 0 stays a mirror of the kernel.

def polygon(orb):
    sides = []
    vkind = {}

    def add(gen, typ):
        sides.append({'gen': gen, 'typ': typ, 'pair': None})
        return len(sides) - 1

    def pair(u, v):
        sides[u]['pair'] = v
        sides[v]['pair'] = u

    for j, m in enumerate(orb.cones):
        u = add('x%d' % (j + 1), 'opp')
        v = add('x%d' % (j + 1), 'opp')
        pair(u, v)
        vkind[v] = ('cone', m)
    for k in range(orb.funnels):
        u = add('f%d' % (k + 1), 'opp')
        v = add('f%d' % (k + 1), 'opp')
        pair(u, v)
        vkind[v] = ('funnel', INF)
    for i, c in enumerate(orb.mirrors):
        s = len(c)
        u = add('e%d' % (i + 1), 'opp')
        gam = [add('c%d.%d' % (i + 1, j), 'mirror') for j in range(s + 1)]
        v = add('e%d' % (i + 1), 'opp')
        pair(u, v)
        vkind[gam[0]] = ('gend', None)
        for j in range(1, s + 1):
            vkind[gam[j]] = ('corner', c[j - 1])
        vkind[v] = ('gend', None)
    for i in range(orb.handles):
        a1 = add('a%d' % (i + 1), 'opp')
        b1 = add('b%d' % (i + 1), 'opp')
        a2 = add('a%d' % (i + 1), 'opp')
        b2 = add('b%d' % (i + 1), 'opp')
        pair(a1, a2)
        pair(b1, b2)
    for i in range(orb.crosscaps):
        u = add('d%d' % (i + 1), 'same')
        v = add('d%d' % (i + 1), 'same')
        pair(u, v)
    n = len(sides)
    nbase = sum(1 for v in range(n) if v not in vkind)
    for v in range(n):
        if v not in vkind:
            vkind[v] = ('base', nbase)
    return sides, vkind


def turn(kind, order):
    """A polygon corner's angle as a fraction of a full turn."""
    if kind == 'cone':
        return Fr(0) if order == INF else Fr(1, order)
    if kind == 'funnel':
        return Fr(0)
    if kind == 'corner':
        return Fr(0) if order == INF else Fr(1, 2 * order)
    if kind == 'gend':
        return Fr(1, 4)
    return Fr(1, order)                         # base: order = how many base vertices the polygon has


class Find:
    def __init__(self):
        self.p = {}

    def find(self, x):
        self.p.setdefault(x, x)
        r = x
        while self.p[r] != r:
            r = self.p[r]
        while self.p[x] != r:
            self.p[x], x = r, self.p[x]
        return r

    def union(self, x, y):
        self.p[self.find(x)] = self.find(y)


def canon_cycle(seq, reflect=True):
    """The least rotation (and, if reflect, reversal) of a cyclic sequence, INF sorted last."""
    seq = list(seq)
    if not seq:
        return ()
    cands = []
    for s in ([seq, seq[::-1]] if reflect else [seq]):
        for k in range(len(s)):
            cands.append(tuple(s[k:] + s[:k]))
    return min(cands)


def kernel_by_gluing(orb, eps):
    """The orbifold of ker(eps) (eps not trivial), from two glued copies of the canonical polygon.
    Returns a dict: orientable, genus (handles or crosscaps), cones, funnels, mirrors (cyclic corner lists, read in
    the direction of one orientation when there is one), chi (of the underlying closed-up surface), V, E."""
    assert any(eps.values()), 'trivial character: the kernel is the whole group'
    sides, vkind = polygon(orb)
    n = len(sides)
    nbr = {}
    for t in (0, 1):
        for k, s in enumerate(sides):
            if s['typ'] == 'mirror':
                if eps[s['gen']]:
                    nbr[(t, k)] = (1 - t, k, 'same')
            else:
                nbr[(t, k)] = (t ^ eps[s['gen']], s['pair'], s['typ'])
    # consistency: the gluing is an involution on sides
    for (t, k), (t2, k2, typ) in nbr.items():
        assert nbr[(t2, k2)] == (t, k, typ)
    uf = Find()
    for t in (0, 1):
        for v in range(n):
            uf.find((t, v))
    edges = 0
    seen = set()
    for (t, k), (t2, k2, typ) in nbr.items():
        if (t2, k2) in seen:
            continue
        seen.add((t, k))
        edges += 1
        if typ == 'opp':
            uf.union((t, k), (t2, (k2 + 1) % n))
            uf.union((t, (k + 1) % n), (t2, k2))
        else:
            uf.union((t, k), (t2, k2))
            uf.union((t, (k + 1) % n), (t2, (k2 + 1) % n))
    free = [(t, k) for t in (0, 1) for k in range(n) if (t, k) not in nbr]
    edges += len(free)
    # orientability: the two sheets carry orientations o_0, o_1
    orientable = True
    rel = None                                   # o_0 == o_1 (True) or o_0 != o_1 (False)
    for (t, k), (t2, k2, typ) in nbr.items():
        if t == t2:
            if typ == 'same':
                orientable = False
        else:
            want = (typ == 'opp')
            if rel is None:
                rel = want
            elif rel != want:
                orientable = False
    osign = {0: 1, 1: (1 if rel in (None, True) else -1)}
    # vertex classes
    classes = {}
    for t in (0, 1):
        for v in range(n):
            classes.setdefault(uf.find((t, v)), []).append((t, v))
    onb = set()
    for (t, k) in free:
        onb.add(uf.find((t, k)))
        onb.add(uf.find((t, (k + 1) % n)))
    cones, funnels, corner_of = [], 0, {}
    for root, mem in classes.items():
        total = sum(turn(*vkind[v]) for (_, v) in mem)
        kinds = {vkind[v][0] for (_, v) in mem}
        if root in onb:
            if total == 0:
                corner_of[root] = INF
            else:
                q = Fr(1, 2) / total
                assert q.denominator == 1 and q >= 1, (orb, eps, mem, total)
                corner_of[root] = int(q)
        else:
            if total == 0:
                if 'funnel' in kinds:
                    funnels += 1
                else:
                    cones.append(INF)
            else:
                q = 1 / total
                assert q.denominator == 1 and q >= 1, (orb, eps, mem, total)
                if q > 1:
                    cones.append(int(q))
    # boundary components: walk along the free sides
    mirrors, signs = [], []
    left = set(free)
    while left:
        t0, k0 = min(left)
        t, k, d = t0, k0, 1
        corners = []
        sign = osign[t0]
        while True:
            left.discard((t, k))
            v = (k + 1) % n if d == 1 else k                       # the vertex we arrive at
            q = corner_of[uf.find((t, v))]
            if q != 1:
                corners.append(q)
            # the other side at this vertex, and the direction that leaves the vertex
            ct, cs, cd = (t, (k + 1) % n, 1) if d == 1 else (t, (k - 1) % n, -1)
            while (ct, cs) in nbr:
                t2, s2, typ = nbr[(ct, cs)]
                at_start = (cd == 1)                                # we stand at the start of side cs
                if typ == 'opp':
                    w_is_start = not at_start
                else:
                    w_is_start = at_start
                if w_is_start:                                      # at the start of s2: the other side there is s2 - 1
                    ct, cs, cd = t2, (s2 - 1) % n, -1
                else:
                    ct, cs, cd = t2, (s2 + 1) % n, 1
            t, k, d = ct, cs, cd
            if (t, k, d) == (t0, k0, 1):
                break
            assert (t, k) in left or (t, k) == (t0, k0), 'a boundary side met twice'
            if (t, k) == (t0, k0):                                  # came back the other way: cannot happen
                raise AssertionError('boundary walk reversed')
        mirrors.append(corners)
        signs.append(sign)
    V = len(classes)
    chi = V - edges + 2
    b = len(mirrors)
    if orientable:
        g2 = 2 - b - chi
        assert g2 % 2 == 0 and g2 >= 0, (orb, eps, chi, b)
        genus = g2 // 2
        # read every boundary in the direction of one orientation
        mirrors = [m if s == 1 else m[::-1] for m, s in zip(mirrors, signs)]
    else:
        genus = 2 - b - chi
        assert genus >= 1, (orb, eps, chi, b)
    return {'orientable': orientable, 'genus': genus, 'cones': sorted(cones), 'funnels': funnels,
            'mirrors': mirrors, 'chi': chi, 'V': V, 'E': edges}


def orb_of(k):
    """An Orb from kernel_by_gluing's result (corner lists as read)."""
    return Orb(k['genus'] if k['orientable'] else 0, k['cones'], k['funnels'], k['mirrors'],
               0 if k['orientable'] else k['genus'])


def coarse_key(orientable, genus, cones, funnels, mirrors):
    return (bool(orientable), genus, tuple(sorted(cones)), funnels,
            tuple(sorted(canon_cycle(m) for m in mirrors)))


def key_of(orb):
    """A key that two symbols of one orbifold share.  Handles with crosscaps are written as crosscaps (o x = xxx).
    Without crosscaps the boundaries are read in one direction, and the whole may be mirrored; with crosscaps each
    boundary may be turned round by itself."""
    if orb.crosscaps:
        return (False, orb.crosscaps + 2 * orb.handles, tuple(sorted(orb.cones)), orb.funnels,
                tuple(sorted(canon_cycle(m) for m in orb.mirrors)))
    a = tuple(sorted(canon_cycle(m, reflect=False) for m in orb.mirrors))
    b = tuple(sorted(canon_cycle(m[::-1], reflect=False) for m in orb.mirrors))
    return (True, orb.handles, tuple(sorted(orb.cones)), orb.funnels, min(a, b))


def orb_from_key(key):
    orientable, genus, cones, funnels, mirrors = key
    return Orb(genus if orientable else 0, cones, funnels, mirrors, 0 if orientable else genus)


def kernel(orb, eps):
    """The orbifold of ker(eps), as an Orb in canonical form."""
    return orb_from_key(key_of(orb_of(kernel_by_gluing(orb, eps))))


# --------------------------------------------------------------------------------------------------------------
# the orbifold of the kernel by the closed rule of the report (an independent computation: no polygon)

def half(n):
    return INF if n == INF else n // 2


def kernel_by_rule(orb, eps):
    """coarse_key of the kernel's orbifold from the local rules, the Euler characteristic and the orientability rule."""
    cones, funnels, mirrors = [], 0, []
    for j, m in enumerate(orb.cones):
        if eps['x%d' % (j + 1)]:
            if half(m) != 1:
                cones.append(half(m))
        else:
            cones += [m, m]
    for k in range(orb.funnels):
        funnels += 1 if eps['f%d' % (k + 1)] else 2
    for i, c in enumerate(orb.mirrors):
        s = len(c)
        e = eps['e%d' % (i + 1)]
        if s == 0:
            if not eps['c%d.0' % (i + 1)]:
                mirrors += [[]] if e else [[], []]
            continue
        arc = [eps['c%d.%d' % (i + 1, j)] for j in range(s)]         # arc j lies between corner j and corner j+1
        corner = lambda j: c[(j - 1) % s]                            # corner j (1..s) lies between arc j-1 and arc j
        if not any(arc):
            mirrors += [c + c] if e else [list(c), list(c)]
        elif all(arc):
            cones += list(c)
        else:
            for j in range(s):
                # a corner between two opened arcs becomes a cone point
                if arc[(j - 1) % s] and arc[j]:
                    cones.append(corner(j) if j else corner(s))
            for p in range(s):
                if arc[p] == 0 and arc[(p - 1) % s] == 1:           # a run of kept arcs starts at arc p
                    q = p
                    inner = []
                    while arc[(q + 1) % s] == 0:
                        q = (q + 1) % s
                        inner.append(c[(q - 1) % s] if q else c[s - 1])   # the corner between arc q-1 and arc q
                    first = c[(p - 1) % s] if p else c[s - 1]             # the corner before arc p
                    last = c[q % s]                                       # the corner after arc q: corner q+1 = c[q]
                    seq = [half(first)] + inner + [half(last)] + inner[::-1]
                    mirrors.append([x for x in seq if x != 1])
    pres = any(eps[g] for g in eps if g[0] in 'abxfe')
    rev = any(eps[g] for g in eps if g[0] in 'dc')
    keptd = any(not eps[g] for g in eps if g[0] == 'd')
    orientable = not keptd and not (pres and rev)
    chi = 2 * orb.chi_orb()
    for m in cones:
        chi += 1 if m == INF else Fr(m - 1, m)
    chi += funnels
    for c in mirrors:
        for nn in c:
            chi += Fr(1, 2) if nn == INF else Fr(nn - 1, 2 * nn)
    assert chi.denominator == 1, (orb, eps, chi)
    chi = int(chi)                                                    # of the underlying surface, boundaries removed discs
    b = len(mirrors)
    genus = (2 - b - chi) // 2 if orientable else 2 - b - chi
    if orientable:
        assert (2 - b - chi) % 2 == 0 and genus >= 0, (orb, eps, chi, b)
    return coarse_key(orientable, genus, cones, funnels, mirrors)


# --------------------------------------------------------------------------------------------------------------
# integer Smith normal form, abelianisations, Reidemeister-Schreier for index 2

def smith_invariants(rows, ncols):
    """The invariant factors of an integer matrix (list of rows): returns (rank, [d_1 | d_2 | ...])."""
    A = [list(r) + [0] * (ncols - len(r)) for r in rows]
    m, n = len(A), ncols
    inv = []
    r0 = 0
    while r0 < m and r0 < n:
        best = None
        for i in range(r0, m):
            for j in range(r0, n):
                if A[i][j] and (best is None or abs(A[i][j]) < abs(A[best[0]][best[1]])):
                    best = (i, j)
        if best is None:
            break
        i, j = best
        A[r0], A[i] = A[i], A[r0]
        for row in A:
            row[r0], row[j] = row[j], row[r0]
        while True:
            p = A[r0][r0]
            again = False
            for i in range(r0 + 1, m):
                if A[i][r0]:
                    q = A[i][r0] // p
                    for k in range(r0, n):
                        A[i][k] -= q * A[r0][k]
                    if A[i][r0]:                                  # a smaller remainder: it is the new pivot
                        A[r0], A[i] = A[i], A[r0]
                        again = True
                        break
            if again:
                continue
            for j in range(r0 + 1, n):
                if A[r0][j]:
                    q = A[r0][j] // p
                    for row in A:
                        row[j] -= q * row[r0]
                    if A[r0][j]:
                        for row in A:
                            row[r0], row[j] = row[j], row[r0]
                        again = True
                        break
            if again:
                continue
            for i in range(r0 + 1, m):                            # the pivot must divide all that is left
                if any(A[i][k] % p for k in range(r0 + 1, n)):
                    for k in range(r0, n):
                        A[r0][k] += A[i][k]
                    again = True
                    break
            if not again:
                break
        inv.append(abs(A[r0][r0]))
        r0 += 1
    for a, b in zip(inv, inv[1:]):
        assert b % a == 0, inv
    return len(inv), inv


def abel_invariants(ngens, rows):
    """H_1 of a presentation with ngens generators and the exponent-sum rows: (free rank, torsion > 1)."""
    rank, inv = smith_invariants(rows, ngens)
    return ngens - rank, tuple(d for d in inv if d > 1)


def abelianisation(orb):
    gens, rel = presentation(orb)
    idx = {g: k for k, g in enumerate(gens)}
    rows = []
    for w in rel:
        r = [0] * len(gens)
        for g, e in w:
            r[idx[g]] += e
        rows.append(r)
    return abel_invariants(len(gens), rows)


def kernel_abelianisation(orb, eps):
    """H_1(ker eps; Z) by Reidemeister-Schreier (transversal {1, t}), independent of the polygon."""
    gens, rel = presentation(orb)
    t = next(g for g in gens if eps[g])
    # Schreier generators y[(u, s)] = u s rep(u s)^-1 for u in {0: 1, 1: t}; y[(0, t)] is trivial
    names = [(u, s) for u in (0, 1) for s in gens if (u, s) != (0, t)]
    idx = {nm: k for k, nm in enumerate(names)}
    rows = []
    for w in rel:
        for u0 in (0, 1):
            row = [0] * len(names)
            u = u0
            for g, e in w:
                for _ in range(abs(e)):
                    if e > 0:
                        if (u, g) in idx:
                            row[idx[(u, g)]] += 1
                        u ^= eps[g]
                    else:
                        u ^= eps[g]
                        if (u, g) in idx:
                            row[idx[(u, g)]] -= 1
            assert u == u0
            rows.append(row)
    return abel_invariants(len(names), rows)


# --------------------------------------------------------------------------------------------------------------
# types: orbits of the characters under the homeomorphisms of the orbifold
#
# Moves (each induced by a homeomorphism of the orbifold onto itself, so by an automorphism of G):
#   P   exchange two cone points of one order (two cusps, two funnels)
#   B   carry a mirror boundary onto one with the same corners, turned or (see below) turned over
#   T   a Dehn twist about a curve that runs through handles:          eps += eps(v) <., v>
#   Q   push a cone point / funnel / boundary p once round such a curve: eps += eps(p) <., v>
#   R   mirror the whole orbifold (no crosscaps): every boundary read backwards
#   with crosscaps:  twist about a two-sided curve through an even set I of crosscaps: d_k += sum_I d_i (k in I);
#                    slide p through crosscap k: d_k += eps(p) (a boundary comes back turned over);
#                    exchange two crosscaps.

def boundary_syms(c):
    """The symmetries of a boundary's corner cycle: maps arc j -> arc' and whether it turns the boundary over.
    Corner j (1..s) lies between arc j-1 and arc j (arcs 0..s-1, cyclically)."""
    s = len(c)
    if s == 0:
        return [({0: 0}, False), ({0: 0}, True)]
    out = []
    cor = lambda j: c[(j - 1) % s]
    for tt in range(s):
        if all(cor(j + tt) == cor(j) for j in range(1, s + 1)):
            out.append(({j: (j + tt) % s for j in range(s)}, False))
    for u in range(s):
        # arc j -> arc u - j; the corner between arcs j-1, j goes to the corner between arcs u-j, u-j+1: corner u-j+1
        if all(cor(u - j + 1) == cor(j) for j in range(1, s + 1)):
            out.append(({j: (u - j) % s for j in range(s)}, True))
    return out


def boundary_maps(c1, c2):
    """All ways to carry boundary with corners c1 onto one with corners c2: (arc map, turned over?)."""
    s = len(c1)
    if s != len(c2):
        return []
    if s == 0:
        return [({0: 0}, False), ({0: 0}, True)]
    out = []
    k1 = lambda j: c1[(j - 1) % s]
    k2 = lambda j: c2[(j - 1) % s]
    for tt in range(s):
        if all(k2(j + tt) == k1(j) for j in range(1, s + 1)):
            out.append(({j: (j + tt) % s for j in range(s)}, False))
    for u in range(s):
        if all(k2(u - j + 1) == k1(j) for j in range(1, s + 1)):
            out.append(({j: (u - j) % s for j in range(s)}, True))
    return out


def arcs_of(orb, i):
    """The names of the arcs 0..s-1 of boundary i (0-based), and the alias c_{i,s} of arc 0."""
    s = len(orb.mirrors[i])
    return ['c%d.%d' % (i + 1, j) for j in range(max(s, 1))], ('c%d.%d' % (i + 1, s) if s else None)


def carry_boundary(orb, eps, i1, i2, amap):
    """eps with boundary i1's values written onto boundary i2 by amap, and i2's onto i1 by its inverse (i1 != i2),
    or boundary i1 mapped onto itself."""
    new = dict(eps)
    a1, alias1 = arcs_of(orb, i1)
    a2, alias2 = arcs_of(orb, i2)
    for j, name in enumerate(a1):
        new[a2[amap[j]]] = eps[name]
    if alias2:
        new[alias2] = new[a2[0]]
    new['e%d' % (i2 + 1)] = eps['e%d' % (i1 + 1)]
    if i1 != i2:
        inv = {v: k for k, v in amap.items()}
        for j, name in enumerate(a2):
            new[a1[inv[j]]] = eps[name]
        if alias1:
            new[alias1] = new[a1[0]]
        new['e%d' % (i1 + 1)] = eps['e%d' % (i2 + 1)]
    return new


def as_crosscaps(orb):
    """With a crosscap present every handle is two crosscaps (o x = xxx)."""
    if orb.crosscaps and orb.handles:
        return Orb(0, orb.cones, orb.funnels, orb.mirrors, orb.crosscaps + 2 * orb.handles)
    return orb


def moves(orb):
    """A list of functions eps -> eps generating the action of the orbifold's homeomorphisms on the characters."""
    assert not (orb.crosscaps and orb.handles), 'write the handles as crosscaps first (as_crosscaps)'
    out = []
    h, c = orb.handles, orb.crosscaps
    nm = len(orb.mirrors)
    periph = ['x%d' % (j + 1) for j in range(len(orb.cones))] + ['f%d' % (k + 1) for k in range(orb.funnels)]
    bloops = ['e%d' % (i + 1) for i in range(nm)]

    def swap(g1, g2):
        def f(eps):
            new = dict(eps)
            new[g1], new[g2] = eps[g2], eps[g1]
            return new
        return f

    # P
    for j1 in range(len(orb.cones)):
        for j2 in range(j1 + 1, len(orb.cones)):
            if orb.cones[j1] == orb.cones[j2]:
                out.append(swap('x%d' % (j1 + 1), 'x%d' % (j2 + 1)))
    for k in range(orb.funnels - 1):
        out.append(swap('f%d' % (k + 1), 'f%d' % (k + 2)))
    # B: boundary onto boundary, keeping its direction
    for i1 in range(nm):
        for i2 in range(i1, nm):
            for amap, flip in boundary_maps(orb.mirrors[i1], orb.mirrors[i2]):
                if not flip:
                    out.append(lambda eps, i1=i1, i2=i2, amap=amap: carry_boundary(orb, eps, i1, i2, amap))
    if c == 0:
        # R: a mirror image of the whole: every boundary onto some boundary, turned over
        match = reflect_matching(orb)
        if match is not None:
            def refl(eps, match=match):
                new = dict(eps)
                for i1, (i2, amap) in match.items():
                    a1, _ = arcs_of(orb, i1)
                    a2, alias2 = arcs_of(orb, i2)
                    for j, name in enumerate(a1):
                        new[a2[amap[j]]] = eps[name]
                    if alias2:
                        new[alias2] = new[a2[0]]
                    new['e%d' % (i2 + 1)] = eps['e%d' % (i1 + 1)]
                return new
            out.append(refl)
        # T, Q
        hv = [v for v in itertools.product((0, 1), repeat=2 * h) if any(v)]

        def shift(eps, v, bit):
            if not bit:
                return eps
            new = dict(eps)
            for i in range(h):
                p, q = v[2 * i], v[2 * i + 1]                      # v = sum p_i a_i + q_i b_i
                new['a%d' % (i + 1)] ^= q                          # <a_i, v> = q_i
                new['b%d' % (i + 1)] ^= p                          # <b_i, v> = p_i
            return new

        for v in hv:
            out.append(lambda eps, v=v: shift(eps, v, sum(v[2 * i] * eps['a%d' % (i + 1)] + v[2 * i + 1] * eps['b%d' % (i + 1)] for i in range(h)) % 2))
            for p in periph + bloops:
                out.append(lambda eps, v=v, p=p: shift(eps, v, eps[p]))
    else:
        ds = ['d%d' % (i + 1) for i in range(c)]
        for i1 in range(c):
            for i2 in range(i1 + 1, c):
                out.append(swap(ds[i1], ds[i2]))
        for size in range(2, c + 1, 2):
            for I in itertools.combinations(range(c), size):
                def tw(eps, I=I):
                    bit = sum(eps[ds[i]] for i in I) % 2
                    if not bit:
                        return eps
                    new = dict(eps)
                    for i in I:
                        new[ds[i]] ^= 1
                    return new
                out.append(tw)
        for k in range(c):
            for p in periph:
                def sl(eps, k=k, p=p):
                    if not eps[p]:
                        return eps
                    new = dict(eps)
                    new[ds[k]] ^= 1
                    return new
                out.append(sl)
        # a boundary carried onto a boundary turned over: it went once through crosscap 0 on the way
        for i1 in range(nm):
            for i2 in range(i1, nm):
                for amap, flip in boundary_maps(orb.mirrors[i1], orb.mirrors[i2]):
                    if flip:
                        def bs(eps, i1=i1, i2=i2, amap=amap):
                            new = carry_boundary(orb, eps, i1, i2, amap)
                            if i1 == i2:
                                new[ds[0]] ^= eps['e%d' % (i1 + 1)]
                            else:
                                new[ds[0]] ^= (eps['e%d' % (i1 + 1)] + eps['e%d' % (i2 + 1)]) % 2
                            return new
                        out.append(bs)
        # a boundary pushed round a two-sided loop through crosscaps k1, k2
        for i in range(nm):
            for k1 in range(c):
                for k2 in range(k1 + 1, c):
                    def bp(eps, i=i, k1=k1, k2=k2):
                        if not eps['e%d' % (i + 1)]:
                            return eps
                        new = dict(eps)
                        new[ds[k1]] ^= 1
                        new[ds[k2]] ^= 1
                        return new
                    out.append(bp)
    return out


def reflect_matching(orb):
    """A way to carry every boundary onto a boundary turned over (the mirror image of the orbifold), or None."""
    nm = len(orb.mirrors)
    used = [False] * nm
    match = {}

    def go(i):
        if i == nm:
            return True
        for i2 in range(nm):
            if used[i2]:
                continue
            for amap, flip in boundary_maps(orb.mirrors[i], orb.mirrors[i2]):
                if flip:
                    used[i2] = True
                    match[i] = (i2, amap)
                    if go(i + 1):
                        return True
                    used[i2] = False
                    del match[i]
                    break
        return False

    return match if go(0) else None


def types(orb):
    """The characters in orbits: list of lists of characters (dicts), the trivial character's orbit first."""
    orb2 = as_crosscaps(orb)
    chars = characters(orb2)
    gens = gen_names(orb2)
    key = lambda e: tuple(e[g] for g in gens)
    index = {key(e): e for e in chars}
    mv = moves(orb2)
    left = set(index)
    orbits = []
    for e in chars:
        k0 = key(e)
        if k0 not in left:
            continue
        orbit = {k0}
        frontier = [e]
        while frontier:
            nxt = []
            for x in frontier:
                for f in mv:
                    y = f(x)
                    ky = key(y)
                    assert ky in index, ('a move left the characters', orb, x, y)
                    if ky not in orbit:
                        orbit.add(ky)
                        nxt.append(y)
            frontier = nxt
        left -= orbit
        orbits.append([index[k] for k in sorted(orbit, key=lambda k: (sum(k), k))])
    return orb2, orbits


def invariant(orb, eps):
    """What every homeomorphism of the orbifold keeps: which kinds of features turn the fabric over, each boundary's
    pattern up to its turns and reversal, and the orbifold of the kernel.  A lower bound for the number of types."""
    cones = tuple(sorted(((m if m != INF else 10 ** 9), eps['x%d' % (j + 1)]) for j, m in enumerate(orb.cones)))
    fun = tuple(sorted(eps['f%d' % (k + 1)] for k in range(orb.funnels)))
    bds = []
    for i, c in enumerate(orb.mirrors):
        s = len(c)
        if s == 0:
            pat = (('a', eps['c%d.0' % (i + 1)]),)
        else:
            seq = []
            for j in range(s):                                       # arc j, then corner j+1
                seq.append(('a', eps['c%d.%d' % (i + 1, j)]))
                seq.append(('n', c[j] if c[j] != INF else 10 ** 9))
            cands = []
            for sq in (seq, seq[::-1]):
                for k in range(len(sq)):
                    cands.append(tuple(sq[k:] + sq[:k]))
            pat = min(cands)
        bds.append((pat, eps['e%d' % (i + 1)]))
    ker = key_of(orb_of(kernel_by_gluing(orb, eps))) if any(eps.values()) else None
    # the cup square.  If eps is 0 on every loop round a cone point, cusp, funnel and mirror boundary, it is a class
    # of H^1(S; F_2) of the closed surface S got by capping, and <eps u eps, [S]> = the number of crosscap generators
    # with eps = 1, mod 2 (a handle adds nothing); a homeomorphism of the orbifold extends to S and keeps it.
    square = None
    if orb.crosscaps and not any(eps[g] for g in gen_names(orb) if g[0] in 'xfe'):
        square = sum(eps['d%d' % (i + 1)] for i in range(orb.crosscaps)) % 2
    # eps on the loops.  The generators other than the reflections generate the image L of the fundamental group of
    # the surface with its cone points and its boundary taken out; a homeomorphism carries L to a conjugate of L.
    # So "eps = 0 on L" is kept, and so is "eps = the orientation character on L".
    loops = [g for g in gen_names(orb) if g[0] in 'abdxfe']
    zero_on_loops = not any(eps[g] for g in loops)
    w1_on_loops = all(eps[g] == (1 if g[0] == 'd' else 0) for g in loops)
    return (cones, fun, tuple(sorted(bds)), ker, square, zero_on_loops, w1_on_loops)


# --------------------------------------------------------------------------------------------------------------
# which characters can be eps_alt of an alternating weave whose strands meet in double points only

def alt_status(orb, eps):
    """(code, notes, needs): can eps be eps_alt of an alternating weave whose strands meet in double points only?

       A    yes, with every strand off the cone points (closed geodesics and the mirrors that keep the top on top)
       B2   only with a strand through each cone point of order 2 that turns the fabric over
       B4   only with two strands crossing at each cone point of order 4 that turns the fabric over (and one through
            each such point of order 2)
       O    only with open strands: one that runs into each cusp, or out through each funnel, that turns the fabric
            over (no weave of closed geodesics has it)
       N    never (notes say why)

    The local rules behind it, for eps_alt = det * kappa, kappa(g) = parity of the strands that part x from g x:
    a rotation of order m about a cone point has kappa = 1 only if m = 2 (one strand through the point) or m = 4 (two);
    a reflection has kappa = 1 exactly if its mirror is a strand, so eps = 0 (top stays on top) exactly on the strand
    mirrors; n mirrors pass through a corner of order n, of one conjugacy class if n is odd and of two classes of n/2
    if n is even, so a strand mirror may only end at corners of order 2 or 4 (or at infinity), and at a corner of
    order 4 only one of the two mirrors is a strand; a loop round a cusp or a funnel crosses no closed geodesic."""
    reasons, needs, open_needs = [], [], []
    order4 = False
    for j, m in enumerate(orb.cones):
        if eps['x%d' % (j + 1)]:
            if m == 2:
                needs.append('one strand through cone point %d (order 2)' % (j + 1))
            elif m == 4:
                order4 = True
                needs.append('two strands crossing at cone point %d (order 4)' % (j + 1))
            elif m == INF:
                open_needs.append('a strand that runs into cusp %d' % (j + 1))
            else:
                reasons.append('cone point %d of order %d turns the fabric over: %d strands would pass through it' % (j + 1, m, m // 2))
    for k in range(orb.funnels):
        if eps['f%d' % (k + 1)]:
            open_needs.append('a strand that runs out through funnel %d' % (k + 1))
    strands = []
    for i, c in enumerate(orb.mirrors):
        s = len(c)
        if s == 0:
            if not eps['c%d.0' % (i + 1)]:
                strands.append('mirror %d' % (i + 1))
            continue
        arc = [eps['c%d.%d' % (i + 1, j)] for j in range(s)]
        for j in range(s):
            if arc[j]:
                continue
            strands.append('mirror %d arc %d' % (i + 1, j))
            before, after = c[(j - 1) % s], c[j]                    # corner j and corner j+1
            for n in (before, after):
                if n != INF and n not in (2, 4):
                    reasons.append('mirror %d arc %d keeps the top on top, so it is a strand, and %d strands would pass through its corner of order %d' % (i + 1, j, n if n % 2 else n // 2, n))
        for j in range(s):
            n = c[j]                                                # corner j+1, between arc j and arc j+1
            if n == 4 and not arc[j] and not arc[(j + 1) % s]:
                reasons.append('mirror %d: both mirrors at a corner of order 4 keep the top on top: four strands through it' % (i + 1))
    reasons = sorted(set(reasons))
    if reasons:
        return 'N', reasons, needs + open_needs
    if open_needs:
        return 'O', strands, needs + open_needs
    if needs:
        return ('B4' if order4 else 'B2'), strands, needs
    return 'A', strands, needs
