# tools/palette.py — the page's colours measured: lightness, contrast on white, and how far apart they are (CIEDE2000),
# for ordinary colour vision and for the three dichromacies (Machado, Oliveira and Fernandes 2009, severity 1).
#
# A copy of RES/math/colour/palette.py (RES: ~/drive.unsynced/artifacts/orbifold-weaves), changed in three ways only:
#   - it reads weaving.js and model.js from this worktree's standalone/fenchel-nielsen/src (the page as the study
#     stands, 80d2ecee), not from a clone named by AGF_REPO;
#   - it writes its numbers to the JSON file named on the command line (not to RES's data/palette.json), with what
#     tools/fig-colour.mjs draws: each colour as seen under each vision (sRGB, clamped), the least distance among the
#     eight hues as well as among all nine, and one largest set 20 apart;
#   - the printed log is the same text as RES's logs/palette.log, so the two can be compared line by line.
#   python3 tools/palette.py OUT.json > OUT.log
import json, os, re, math, itertools, sys
HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.normpath(os.path.join(HERE, '..', '..', 'fenchel-nielsen', 'src'))
def grab(path, name):
    text = open(os.path.join(SRC, path)).read()
    m = re.search(r'export const ' + name + r" = (\[[^\]]*\]|'[^']*')", text)
    return json.loads(m.group(1).replace("'", '"'))
PARTS, PLAIN, THROUGH, ALONE = grab('weaving.js', 'PARTS'), grab('weaving.js', 'PLAIN'), grab('weaving.js', 'THROUGH'), grab('weaving.js', 'ALONE')
COLORS = grab('model.js', 'COLORS')
NAMES = {'#0072B2': 'blue', '#D55E00': 'vermilion', '#882E72': 'purple', '#009E73': 'green', '#E69F00': 'amber', '#56B4E9': 'sky', '#CC79A7': 'pink', '#8C6D1F': 'ochre', '#56646f': 'grey'}
OKABE_ITO = {'#E69F00': 'orange', '#56B4E9': 'sky blue', '#009E73': 'bluish green', '#F0E442': 'yellow', '#0072B2': 'blue', '#D55E00': 'vermilion', '#CC79A7': 'reddish purple', '#000000': 'black'}

def lin(hexc): return [((c / 255) / 12.92 if c / 255 <= 0.04045 else ((c / 255 + 0.055) / 1.055) ** 2.4) for c in (int(hexc[i:i + 2], 16) for i in (1, 3, 5))]
def lab(rgb):
    r, g, b = [min(1, max(0, c)) for c in rgb]
    X = 0.4124564 * r + 0.3575761 * g + 0.1804375 * b; Y = 0.2126729 * r + 0.7151522 * g + 0.0721750 * b; Z = 0.0193339 * r + 0.1191920 * g + 0.9503041 * b
    f = lambda t: t ** (1 / 3) if t > 216 / 24389 else (24389 / 27 * t + 16) / 116
    fx, fy, fz = f(X / 0.95047), f(Y), f(Z / 1.08883)
    return (116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz))
def de00(l1, l2):
    L1, a1, b1 = l1; L2, a2, b2 = l2
    C1, C2 = math.hypot(a1, b1), math.hypot(a2, b2); Cb = (C1 + C2) / 2
    G = 0.5 * (1 - math.sqrt(Cb ** 7 / (Cb ** 7 + 25 ** 7)))
    a1p, a2p = (1 + G) * a1, (1 + G) * a2
    C1p, C2p = math.hypot(a1p, b1), math.hypot(a2p, b2)
    h = lambda a, b: math.degrees(math.atan2(b, a)) % 360 if (a or b) else 0
    h1, h2 = h(a1p, b1), h(a2p, b2)
    dL, dC = L2 - L1, C2p - C1p
    dh = 0 if C1p * C2p == 0 else (h2 - h1 if abs(h2 - h1) <= 180 else (h2 - h1 - 360 if h2 - h1 > 180 else h2 - h1 + 360))
    dH = 2 * math.sqrt(C1p * C2p) * math.sin(math.radians(dh / 2))
    Lb, Cbp = (L1 + L2) / 2, (C1p + C2p) / 2
    hb = h1 + h2 if C1p * C2p == 0 else ((h1 + h2) / 2 if abs(h1 - h2) <= 180 else ((h1 + h2 + 360) / 2 if h1 + h2 < 360 else (h1 + h2 - 360) / 2))
    T = 1 - 0.17 * math.cos(math.radians(hb - 30)) + 0.24 * math.cos(math.radians(2 * hb)) + 0.32 * math.cos(math.radians(3 * hb + 6)) - 0.20 * math.cos(math.radians(4 * hb - 63))
    Sl = 1 + 0.015 * (Lb - 50) ** 2 / math.sqrt(20 + (Lb - 50) ** 2); Sc = 1 + 0.045 * Cbp; Sh = 1 + 0.015 * Cbp * T
    Rt = -2 * math.sqrt(Cbp ** 7 / (Cbp ** 7 + 25 ** 7)) * math.sin(math.radians(60 * math.exp(-((hb - 275) / 25) ** 2)))
    return math.sqrt((dL / Sl) ** 2 + (dC / Sc) ** 2 + (dH / Sh) ** 2 + Rt * (dC / Sc) * (dH / Sh))
CVD = {'ordinary': [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
       'protan': [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
       'deutan': [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
       'tritan': [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]]}
def see(rgb, M): return [sum(M[i][j] * rgb[j] for j in range(3)) for i in range(3)]
def contrast_white(hexc): r, g, b = lin(hexc); return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05)
def to_hex(rgb):
    enc = lambda c: 12.92 * c if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055
    return '#' + ''.join('%02X' % round(255 * enc(min(1, max(0, c)))) for c in rgb)
assert abs(de00((50, 2.6772, -79.7751), (50, 0, -82.7485)) - 2.0425) < 1e-3      # (Sharma, Wu and Dalal's first test pair)

out = {'source': os.path.relpath(SRC, os.path.join(HERE, '..')), 'parts': PARTS, 'plain': PLAIN}
print('The colours (weaving.js PARTS and PLAIN): lightness L*, chroma, hue angle, contrast on white, and whether it is one of Okabe and Ito\'s eight')
allc = PARTS + [PLAIN]
for c in allc:
    L, a, b = lab(lin(c))
    print(f'   {c} {NAMES.get(c, ""):9s} L* {L:5.1f}  C* {math.hypot(a, b):5.1f}  h {math.degrees(math.atan2(b, a)) % 360:5.1f}  contrast on white {contrast_white(c):4.2f}  {"Okabe-Ito " + OKABE_ITO[c] if c in OKABE_ITO else "not in Okabe-Ito"}')
out['colours'] = [{'hex': c, 'name': NAMES.get(c), 'L': round(lab(lin(c))[0], 1), 'contrastOnWhite': round(contrast_white(c), 2), 'okabeIto': c in OKABE_ITO} for c in allc]
print('   the same eight in other orders: COLORS (model.js) = PARTS with entries 2 and 3 exchanged: %s; THROUGH is seven of PARTS: %s (missing %s); ALONE = PARTS[%d]' % (COLORS == PARTS[:2] + [PARTS[3], PARTS[2]] + PARTS[4:], set(THROUGH) <= set(PARTS), ', '.join(NAMES[c] for c in PARTS if c not in THROUGH), PARTS.index(ALONE)))
print('How far apart (CIEDE2000; 1 is a just noticeable step between large patches)')
out['distance'] = {}
for kind, M in CVD.items():
    labs = {c: lab(see(lin(c), M)) for c in allc}
    d = sorted((de00(labs[a], labs[b]), a, b) for a, b in itertools.combinations(allc, 2))
    d8 = [x for x in d if PLAIN not in (x[1], x[2])]
    out['distance'][kind] = {'least': round(d[0][0], 1), 'pair': [NAMES[d[0][1]], NAMES[d[0][2]]], 'leastOfEight': round(d8[0][0], 1), 'pairOfEight': [NAMES[d8[0][1]], NAMES[d8[0][2]]],
                             'under20': [[NAMES[a], NAMES[b], round(x, 1)] for x, a, b in d if x < 20], 'seen': {NAMES[c]: to_hex(see(lin(c), M)) for c in allc}}
    print(f'   {kind:9s} nearest pairs: ' + '; '.join(f'{NAMES[a]}-{NAMES[b]} {x:.1f}' for x, a, b in d[:5]) + f'   | pairs under 20: {sum(1 for x in d if x[0] < 20)} of {len(d)}; largest set with every pair 20 apart or more: ', end='')
    best, which = 0, []
    for k in range(len(allc), 0, -1):
        sub = next((sub for sub in itertools.combinations(allc, k) if all(de00(labs[a], labs[b]) >= 20 for a, b in itertools.combinations(sub, 2))), None)
        if sub: best, which = k, [NAMES[c] for c in sub]; break
    out['distance'][kind]['setAt20'] = best
    out['distance'][kind]['oneSetAt20'] = which
    print(best)
print('Hue for the kind and lightness for the length: each of the eight in three steps (mixed 45% with white; as it is; mixed 35% with black, in sRGB)')
def mix(c, w, t): return '#' + ''.join('%02X' % round(int(c[i:i + 2], 16) * (1 - t) + w * t) for i in (1, 3, 5))
steps = {c: [mix(c, 255, 0.45), c, mix(c, 0, 0.35)] for c in PARTS}
out['steps'] = {}
for kind, M in CVD.items():
    L = {c: [lab(see(lin(x), M)) for x in steps[c]] for c in PARTS}
    within = min(de00(L[c][i], L[c][j]) for c in PARTS for i, j in ((0, 1), (1, 2)))
    cross = sorted((de00(L[a][i], L[b][j]), NAMES[a], i, NAMES[b], j) for a, b in itertools.combinations(PARTS, 2) for i in range(3) for j in range(3))
    for nh in range(8, 2, -1):
        ok = next((sub for sub in itertools.combinations(PARTS, nh) if all(de00(L[a][i], L[b][j]) >= 12 for a, b in itertools.combinations(sub, 2) for i in range(3) for j in range(3))), None)
        if ok: break
    out['steps'][kind] = {'leastWithinAHue': round(within, 1), 'leastBetweenHues': round(cross[0][0], 1), 'which': list(cross[0][1:]), 'huesKeptApartAt12': nh, 'set': [NAMES[c] for c in ok] if ok else []}
    print(f'   {kind:9s} least step within a hue {within:5.1f}; least distance between two hues at any steps {cross[0][0]:4.1f} ({cross[0][1]} step {cross[0][2]} against {cross[0][3]} step {cross[0][4]}); hues that stay 12 apart at every pair of steps: {nh} ({", ".join(NAMES[c] for c in ok) if ok else ""})')
if len(sys.argv) > 1:
    with open(sys.argv[1], 'w') as fh: json.dump(out, fh, indent=1)
