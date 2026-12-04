# plainweave.py — the plain weave as (G, epsilon, H): G the symmetry group of its layout (strands along x = i + 1/2 and
# y = j + 1/2, the upright one on top where i + j is even), epsilon(g) = -1 where g turns the fabric over, H the
# subgroup that keeps warp as warp. Which wallpaper groups are G, ker(epsilon), H and their meet?
#   python3 plainweave.py > logs/plainweave.log
import itertools
from fractions import Fraction as F
D4 = [((a, 0), (0, d)) for a in (1, -1) for d in (1, -1)] + [((0, b), (c, 0)) for b in (1, -1) for c in (1, -1)]
def act(g, p): (A, t) = g; return (A[0][0] * p[0] + A[0][1] * p[1] + t[0], A[1][0] * p[0] + A[1][1] * p[1] + t[1])
cross = [(F(2 * i + 1, 2), F(2 * j + 1, 2)) for i in range(-3, 3) for j in range(-3, 3)]
par = lambda c: int(c[0] - F(1, 2) + c[1] - F(1, 2)) % 2          # 0: the upright strand on top
def eps(g):
    swap = g[0][0][0] == 0                                         # (the motion exchanges upright and level strands)
    vals = {(par(act(g, c)) == par(c)) != swap for c in cross}     # top goes to top at every crossing, or at none
    assert len(vals) == 1
    return 1 if vals.pop() else -1
G = [(A, t) for A in D4 for t in itertools.product((0, 1), repeat=2)]          # the layout's group, translations taken mod 2
def kind(g):
    A, t = g; det = A[0][0] * A[1][1] - A[0][1] * A[1][0]; tr = A[0][0] + A[1][1]
    if det == 1: return 'translation' if tr == 2 else 'half turn' if tr == -2 else 'quarter turn'
    # a reflection in a line if g^2 is the identity, else a glide
    return 'mirror' if act(g, act(g, (F(1, 3), F(1, 7)))) == (F(1, 3), F(1, 7)) else 'glide'
def centre(g):  # the fixed point of a rotation
    A, t = g; a, b, c, d = 1 - A[0][0], -A[0][1], -A[1][0], 1 - A[1][1]; D = a * d - b * c
    return (F(d * t[0] - b * t[1], D), F(a * t[1] - c * t[0], D))
def on_mirror(p, grp): return any(kind(g) == 'mirror' and act(g, p) == p for g in grp)
def describe(name, grp):
    ks = {}
    for g in grp: ks[kind(g)] = ks.get(kind(g), 0) + 1
    q = [centre(g) for g in grp if kind(g) == 'quarter turn']; h = [centre(g) for g in grp if kind(g) == 'half turn']
    # (translations are taken mod 2, so a mirror through a centre moved by (2a, 2b) is tried too)
    shifts = [(2 * a, 2 * b) for a in (-1, 0, 1) for b in (-1, 0, 1)]
    onm = lambda p: any(on_mirror((p[0] + s[0], p[1] + s[1]), grp) for s in shifts)
    print(f'   {name}: {len(grp)} motions mod the translations by (2,0),(0,2): {ks}; quarter-turn centres on a mirror {sum(onm(p) for p in q)} of {len(q)}; half-turn centres on a mirror {sum(onm(p) for p in h)} of {len(h)}')
K = [g for g in G if eps(g) == 1]; H = [g for g in G if g[0][0][0] != 0]; HK = [g for g in H if g in K]
print('The plain weave: G = the layout\'s group (*442, quarter turns at the crossings and at the holes, all on mirrors)')
describe('G', G); describe('ker epsilon (the top view\'s group)', K); describe('H (warp stays warp)', H); describe('H and ker epsilon', HK)
print('   epsilon at a crossing\'s quarter turn:', eps((((0, -1), (1, 0)), (1, 0))), ' at a hole\'s:', eps((((0, -1), (1, 0)), (0, 0))), ' mirror along a strand\'s middle (x -> 1 - x):', eps((((-1, 0), (0, 1)), (1, 0))), ' mirror through the holes (x -> -x):', eps((((-1, 0), (0, 1)), (0, 0))), ' the half turn at a crossing:', eps((((-1, 0), (0, -1)), (1, 1))), ' at a hole:', eps((((-1, 0), (0, -1)), (0, 0))), ' translation by one thread:', eps((((1, 0), (0, 1)), (1, 0))))
print('   reading: ker epsilon has quarter turns, none on a mirror: 4*2 (p4g). H has no quarter turn, every half turn on mirrors: *2222 (pmm).')
print('   H and ker epsilon: half turns on mirrors and half turns off them: 2*22 (cmm). Indices in G: 2, 2 and 4.')

# "1 and 1": warp thread i and weft thread j dark where i, j are even. Which motions of the layout permute the two inks?
def strand(g, s):
    # s = ('V', i): the line x = i + 1/2; ('H', j): the line y = j + 1/2. Its image under g.
    p = (F(2 * s[1] + 1, 2), F(0)) if s[0] == 'V' else (F(0), F(2 * s[1] + 1, 2)); q = act(g, p)
    swap = g[0][0][0] == 0
    kindS = ('H' if s[0] == 'V' else 'V') if swap else s[0]
    return (kindS, int((q[0] if kindS == 'V' else q[1]) - F(1, 2)))
def inks(g, shift=0):
    col = lambda s: (s[1] + (shift if s[0] == 'H' else 0)) % 2
    seen = {}
    for s in [(k, i) for k in 'VH' for i in range(-4, 4)]:
        a, b = col(s), col(strand(g, s))
        if seen.setdefault(a, b) != b: return None
    return 'kept' if seen.get(0) == 0 else 'exchanged'
Gc = [g for g in G if inks(g)]
print('"1 and 1" in warp and weft:')
describe('the motions that permute the two inks', Gc)
print('   of them with epsilon = +1 (the symmetries of the coloured top view):', sum(1 for g in Gc if eps(g) == 1), ' with a quarter turn among those:', any(kind(g) == 'quarter turn' and eps(g) == 1 for g in Gc))
print('   the translation by one thread permutes the inks:', inks((((1, 0), (0, 1)), (1, 0))), '; the quarter turn at a crossing:', inks((((0, -1), (1, 0)), (1, 0))), '; at a hole:', inks((((0, -1), (1, 0)), (0, 0))))
print('   reading: 16 of the 32: quarter turns (at the crossings only), all on mirrors: again *442, of index 2 in the layout\'s group;')
print('   the coloured cloth as seen from above keeps the 8 of them with epsilon = +1, none a quarter turn: the hairlines.')

# The brief's rule for an alternating weave: epsilon = det * kappa, kappa(g) = -1 iff an odd number of strands part a
# generic point from its image. Tried on all 32 motions, with the cases (epsilon, det, kappa) counted.
import math
p0 = (F(1, 3), F(1, 7))
def kappa(g):
    q = act(g, p0)
    n = abs(math.floor(q[0] + F(1, 2)) - math.floor(p0[0] + F(1, 2))) + abs(math.floor(q[1] + F(1, 2)) - math.floor(p0[1] + F(1, 2)))
    return -1 if n % 2 else 1
det = lambda g: g[0][0][0] * g[0][1][1] - g[0][0][1] * g[0][1][0]
sign = lambda v: '+' if v > 0 else '-'
cases = {}
for g in G:
    key = (sign(eps(g)), sign(det(g)), sign(kappa(g)))
    cases.setdefault(key, []).append(kind(g))
print('epsilon = det * kappa on the plain weave:', all(eps(g) == det(g) * kappa(g) for g in G), 'for all', len(G), 'motions')
for key in sorted(cases):
    ks = {}
    for k in cases[key]: ks[k] = ks.get(k, 0) + 1
    print(f'   (epsilon, det, kappa) = ({key[0]}, {key[1]}, {key[2]}): {len(cases[key])} motions {ks}')
