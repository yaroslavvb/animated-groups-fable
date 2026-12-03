# Pull the excerpts and histograms the report's figures are drawn from, out of the recordings.
#   python3 extract.py RUNS_DIR OUT.json
# RUNS_DIR holds one folder per run (gt.csv, page.json, and for the traced run trace-detail.json from trace-align.mjs).
import csv, json, statistics, bisect, collections, sys
R = sys.argv[1].rstrip('/') + '/'
OUT = sys.argv[2]
T = 8.333333

def rows(run):
    out = []
    with open(R + run + '/gt.csv') as f:
        head = f.readline()
        for x in csv.DictReader(f):
            out.append({'status': int(x['status']), 'd': int(x['displayNs']), 'v': int(x['value']), 'ok': x['checkOk'] == '1'})
    hd = dict(kv.split('=') for kv in head.replace('# gtcap ', '').split())
    return hd, out

res = {}

# ---- Fig 1: an excerpt of refreshes from the 60 fps-Dell run, with the page's own rAF intervals
hd, rr = rows('b-anim-1')
page = json.load(open(R + 'b-anim-1/page.json'))
tr = page['trace']
# find a 40-refresh window with 8-10 held refreshes, away from the start
best = None
for i in range(400, len(rr) - 45):
    w = rr[i:i + 40]
    if w[0]['status'] != 0 or not w[0]['ok']:
        continue
    if all((x['status'] == 0 and x['ok']) or x['status'] == 1 for x in w):
        idle = sum(1 for x in w if x['status'] == 1)
        span = round((w[-1]['d'] - w[0]['d']) / 1e6 / T)
        if span == 39 and 8 <= idle <= 10:
            best = i
            break
w = rr[best:best + 40]
slots = []
for x in w:
    slots.append({'t': round((x['d'] - w[0]['d']) / 1e6, 3), 'frame': x['v'] if x['status'] == 0 else None})
first = w[0]['v']
last = [x['v'] for x in w if x['status'] == 0][-1]
shown = set(x['v'] for x in w if x['status'] == 0)
frames = []
for n in range(first, last + 1):
    frames.append({'n': n, 'rafDt': round(tr['raf'][n] - tr['raf'][n - 1], 2), 'shown': n in shown})
res['excerpt'] = {'run': 'b-anim-1', 'slots': slots, 'frames': frames}

# ---- Fig 3: where held refreshes sit relative to the Dell's refreshes (run with the Dell also recorded)
for run in ('mini-watch', 'mini-dellstatic'):
    hd, rr = rows(run)
    good = [x for x in rr[60:] if x['status'] == 0 and x['ok']]
    wt = []
    with open(R + run + '/gt.csv.watch.csv') as f:
        for x in csv.DictReader(f):
            if x['status'] == '0':
                wt.append(int(x['displayNs']) / 1e6)
    wt.sort()
    held = []
    for a, b in zip(good, good[1:]):
        dv = (b['v'] - a['v']) % 65536
        k = round((b['d'] - a['d']) / 1e6 / T)
        if dv >= 2 and k >= 2:
            held.append(a['d'] / 1e6 + T)
    diffs = []
    for h in held:
        i = bisect.bisect_left(wt, h)
        c = [wt[j] - h for j in (i - 1, i) if 0 <= j < len(wt)]
        if c:
            diffs.append(min(c, key=abs))
    hist = collections.Counter(round(d) for d in diffs if abs(d) < 9)
    # every refresh of the built-in display in the recording: those that showed a new frame plus those held
    def nearest(t):
        i = bisect.bisect_left(wt, t)
        c = [wt[j] - t for j in (i - 1, i) if 0 <= j < len(wt)]
        return min(c, key=abs) if c else 1e9
    base = collections.Counter()
    groups = {'before': [0, 0], 'after': [0, 0], 'none': [0, 0]}   # [all refreshes, held]
    def group(d):
        if 3.5 <= d <= 8.4: return 'before'      # the Dell's new frame comes 3.5 to 8.4 ms after this refresh
        if -5.0 <= d < 3.5: return 'after'       # the Dell's new frame came just before (or with) this refresh
        return 'none'
    for g in good:
        d = nearest(g['d'] / 1e6)
        if abs(d) < 9: base[round(d)] += 1
        groups[group(d)][0] += 1
    for h in held:
        d = nearest(h)
        if abs(d) < 9: base[round(d)] += 1
        groups[group(d)][0] += 1
        groups[group(d)][1] += 1
    gaps = [b - a for a, b in zip(wt, wt[1:]) if 15 < b - a < 18.5]
    res['offset_' + run] = {'held': len(held), 'hist': dict(sorted(hist.items())), 'allSlots': dict(sorted(base.items())), 'dellPeriodMs': round(statistics.mean(gaps), 4) if gaps else None, 'dellUpdates': len(wt), 'groups': groups}

# ---- gaps between skips in refresh units (the 60 Hz grid)
for run in ('mini-trace', 'a-static-1', 'b-anim-1', 'c-none-1'):
    hd, rr = rows(run)
    good = [x for x in rr[60:] if x['status'] == 0 and x['ok']]
    ts = []
    for a, b in zip(good, good[1:]):
        if (b['v'] - a['v']) % 65536 >= 2:
            ts.append(round((a['d'] - good[0]['d']) / 1e6 / T))
    gaps = [b - a for a, b in zip(ts, ts[1:])]
    res['grid_' + run] = {'skips': len(ts), 'evenGaps': sum(1 for g in gaps if g % 2 == 0), 'gaps': len(gaps)}
# ---- hand-over timing in the traced run (from trace-analyze: one row per frame matched between page, trace and recording)
det = json.load(open(R + 'mini-trace/trace-detail.json'))['detail']
def pc(a, p):
    a = sorted(a)
    return round(a[int(p * (len(a) - 1))], 3)
sh = [d for d in det if d['shownLat'] is not None]
nv = [d for d in det if d['shownLat'] is None]
res['handover'] = {
    'frames': len(det), 'shown': len(sh), 'never': len(nv),
    'shownLat': [pc([d['lat'] for d in sh], q) for q in (0.05, 0.5, 0.95)],
    'neverLat': [pc([d['lat'] for d in nv], q) for q in (0.05, 0.5, 0.95)],
    'shownN2d': [pc([d['n2d'] for d in sh], q) for q in (0.05, 0.5, 0.95)],
    'neverN2d': [pc([d['n2d'] for d in nv], q) for q in (0.05, 0.5, 0.95)],
    'screenLatency': [pc([d['shownLat'] for d in sh], q) for q in (0.05, 0.5, 0.95)],
}
json.dump(res, open(OUT, 'w'), indent=1)
print(json.dumps({k: (v if k != 'excerpt' else {'slots': len(v['slots']), 'frames': len(v['frames']), 'never': sum(1 for f in v['frames'] if not f['shown'])}) for k, v in res.items()}, indent=1))
print([s['frame'] for s in res['excerpt']['slots']])
print([f['rafDt'] for f in res['excerpt']['frames']])
