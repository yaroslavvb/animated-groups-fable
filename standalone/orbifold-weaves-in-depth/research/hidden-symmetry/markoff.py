#!/usr/bin/env python3
"""markoff.py -- the trace relations behind "the three shortest classes are always neighbours".

On the quotient by the hidden group a class of slope p/q is a segment between two of the three cone points of
order 2: a quarter of the class's length on tttt (222t), half of it on o t (222(2t)).  With X = 2 cosh(segment)
the products of two half turns give, for neighbours u, v (|det| = 1):
      X(u+v) + X(u-v) = X(u) X(v)                                  (edge relation)
      X(u)^2 + X(v)^2 + X(w)^2 - X(u) X(v) X(w) = mu               (w = u+v or u-v; vertex relation)
with mu = 2 - 2 cos(theta/2), theta the cone angle of the torus that covers the quotient twice:
4 pi / t on tttt, 2 pi / t on o t, 0 for cusps.

This script reads the classes and slopes that slopes.mjs found (data/slopes-*.json) and reports how well both
relations hold, and whether the three shortest classes are three neighbours.

   python3 -I markoff.py            (reads data/slopes-{3333-1,3333-2,3333-3,iiii-1,o3-1}-*.json; prints a table)
"""
import glob, json, math, os, sys

here = os.path.dirname(os.path.abspath(__file__))
ORDER = {'3333': 3, 'iiii': math.inf, 'o3': 3}


def norm(p, q):
    if p < 0 or (p == 0 and q < 0):
        p, q = -p, -q
    return (p, q)


def study(path):
    j = json.load(open(path))
    sig, unit = j['sig'], j['slopes']['unit']
    t = ORDER[sig]
    theta = 0.0 if t == math.inf else unit * 2 * math.pi / t
    mu = 2 - 2 * math.cos(theta / 2)
    X = {}
    L = {}
    for row in j['table']:
        s = norm(*row['slope'])
        L[s] = row['len']
        X[s] = 2 * math.cosh(row['len'] / (2 * unit))
    keys = sorted(X, key=lambda s: L[s])
    nv = ne = 0
    worst_v = worst_e = 0.0
    for i, u in enumerate(keys):
        for v in keys[i + 1:]:
            if abs(u[0] * v[1] - u[1] * v[0]) != 1:
                continue
            a, b = norm(u[0] + v[0], u[1] + v[1]), norm(u[0] - v[0], u[1] - v[1])
            for w in (a, b):
                if w in X:
                    nv += 1
                    r = (X[u] ** 2 + X[v] ** 2 + X[w] ** 2 - X[u] * X[v] * X[w] - mu) / (X[u] * X[v] * X[w])
                    worst_v = max(worst_v, abs(r))
            if a in X and b in X:
                ne += 1
                r = (X[a] + X[b] - X[u] * X[v]) / (X[u] * X[v])
                worst_e = max(worst_e, abs(r))
    s3 = keys[:3]
    dets = [abs(s3[i][0] * s3[k][1] - s3[i][1] * s3[k][0]) for i in range(3) for k in range(i + 1, 3)]
    x, y, z = (X[s] for s in s3)
    sink = (z <= x * y - z + 1e-9) and (y <= x * z - y + 1e-9) and (x <= y * z - x + 1e-9)
    return dict(file=os.path.basename(path), sig=sig, state=j['state'], classes=len(keys), unit=unit, mu=mu, vertices=nv, worst_vertex=worst_v,
                edges=ne, worst_edge=worst_e, shortest=[L[s] for s in s3], slopes=['%d/%d' % s for s in s3], dets=dets, sink=sink,
                X=[round(v, 5) for v in (x, y, z)], fourth=L[keys[3]] if len(keys) > 3 else None)


rows = []
for pat in ('slopes-3333-1-*.json', 'slopes-3333-2-*.json', 'slopes-3333-3-*.json', 'slopes-iiii-1-*.json', 'slopes-o3-1-*.json'):
    # (copy in orbifold-weaves-in-depth/research: the JSON of slopes.mjs is read from $HS_JSON_DIR, default data/json, where tables.sh puts it)
    for f in sorted(glob.glob(os.path.join(os.environ.get('HS_JSON_DIR', os.path.join(here, 'data', 'json')), pat))):
        rows.append(study(f))
print('X = 2 cosh(L / 4) on four equal cone points or cusps, 2 cosh(L / 2) on one handle with one cone point; lengths as slopes.mjs printed them (5 decimals)')
for r in rows:
    print('%s  %s' % (r['sig'], r['state']))
    print('   classes %d; mu expected %.6f' % (r['classes'], r['mu']))
    print('   vertex relation X(u)^2 + X(v)^2 + X(w)^2 - X(u)X(v)X(w) = mu at %d triples of neighbours: worst miss %.2e of the product' % (r['vertices'], r['worst_vertex']))
    print('   edge relation X(u+v) + X(u-v) = X(u)X(v) at %d pairs of neighbours with both further neighbours listed: worst relative miss %.2e' % (r['edges'], r['worst_edge']))
    print('   the three shortest classes: lengths %s, slopes %s, |det| of the three pairs %s; X = %s' % (', '.join('%.5f' % v for v in r['shortest']), ', '.join(r['slopes']), r['dets'], r['X']))
    print('   they are a sink (each X at most the X across the opposite edge: z <= xy - z, y <= xz - y, x <= yz - x): %s; the fourth class is %s long' % (r['sink'], '%.5f' % r['fourth'] if r['fourth'] else '-'))
json.dump(rows, open(os.path.join(here, 'data', 'markoff.json'), 'w'), indent=1)


# ---- the two sweeps: the vertex relation, the sink test and the triangle's smallest angle at every state ----------------
def angle_min(sides):
    a, b, c = sides
    out = []
    for (p, q, r) in ((a, b, c), (b, c, a), (c, a, b)):          # the angle opposite p
        cs = (math.cosh(q) * math.cosh(r) - math.cosh(p)) / (math.sinh(q) * math.sinh(r))
        out.append(math.acos(max(-1.0, min(1.0, cs))))
    return min(out)


def sweep(path, div, mu):
    res = {}
    n = 0
    for line in open(path):
        line = line.strip()
        if not line:
            continue
        rec = json.loads(line)
        n += 1
        for which in ('fixed', 'short'):
            t = rec.get(which) or {}
            lens = t.get('lens')
            o = res.setdefault(which, dict(read=0, worst=0.0, worst_at=None, sink=0, notsink=[], angle=0.0, angles=0))
            if not lens or len(lens) != 3:
                continue
            o['read'] += 1
            x, y, z = sorted(2 * math.cosh(v / div) for v in lens)
            miss = abs(x * x + y * y + z * z - x * y * z - mu) / (x * y * z)
            if miss > o['worst']:
                o['worst'], o['worst_at'] = miss, (rec['len'], rec['tw'])
            # a sink: each X is at most the X across the opposite edge; the lengths are stored to 6 decimals, so a tie
            # (z = xy - z, two classes of one type equally long) is allowed a miss of 2e-5 of xy
            viol = max(z - (x * y - z), y - (x * z - y), x - (y * z - x))
            if abs(z - (x * y - z)) <= 2e-5 * x * y:
                o['ties'] = o.get('ties', 0) + 1
            if viol <= 2e-5 * x * y:
                o['sink'] += 1
            else:
                o['notsink'].append((rec['len'], rec['tw']))
            if 'minAngle' in t:
                o['angles'] += 1
                o['angle'] = max(o['angle'], abs(angle_min([v / div for v in lens]) - t['minAngle']))
    return n, res


print()
print('THE SWEEPS (the three lengths of each triple as sweep.mjs stored them, 6 decimals)')
out = {}
for name, div, mu in (('3333', 4.0, 3.0), ('o3', 2.0, 1.0)):
    # (copy in orbifold-weaves-in-depth/research: the sweeps' JSON lines (about 1.7 MB each, not kept here) are read from $HS_SWEEP_DIR, default data)
    path = os.path.join(os.environ.get('HS_SWEEP_DIR', os.path.join(here, 'data')), 'sweep-%s.jsonl' % name)
    if not os.path.exists(path):
        print('  ', name, ': no sweep file')
        continue
    n, res = sweep(path, div, mu)
    out[name] = {k: {kk: vv for kk, vv in v.items() if kk != 'notsink'} | {'notsink': len(v['notsink'])} for k, v in res.items()}
    print('%s: %d states, mu = %g' % (name, n, mu))
    for which, label in (('fixed', 'the triple followed by its words'), ('short', 'the three shortest')):
        o = res[which]
        print('   %s: read at %d states; vertex relation missed by at most %.2e of the product (Length %s, Twist %s);' % (label, o['read'], o['worst'], *(o['worst_at'] or ('-', '-'))))
        print('      a sink at %d states (of them a tie between the third class and the class across the edge: %d), not a sink at %d%s; smallest angle of the triangle with sides L/%g against the angle measured in the picture: differs by at most %.2e (%d states)'
              % (o['sink'], o.get('ties', 0), len(o['notsink']), (' (first: Length %s, Twist %s)' % o['notsink'][0]) if o['notsink'] else '', div, o['angle'], o['angles']))
json.dump(out, open(os.path.join(here, 'data', 'markoff-sweeps.json'), 'w'), indent=1)
