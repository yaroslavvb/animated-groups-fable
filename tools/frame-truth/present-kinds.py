#!/usr/bin/env python3
"""present-kinds: which of the display's events does each instrument see?

A display that does not show the frame that was due does one of two things (4 Dec 2026, the Dell at 60 Hz): it keeps
its old picture for a refresh, or one frame is left out on its way to the screen and nothing is held. This script
puts every instrument of this folder on the display at once and sets them beside each other, refresh by refresh:

  the log     the recorder's list of the regions that changed at every refresh (gtcap --watch): a refresh with no
              composite is a hole
  the strip   a Core Animation window that counts frames, read back by the recorder
  q1, q2      two present-times counters that queue their frames in Metal
  t1, t2      two that hand their frames over as Core Animation transactions, as a browser does (--transaction):
              the form present-live.mjs runs
  t3          one of those that draws 8 ms after the tick (--phase 8), to see what a late handover costs

  python3 present-kinds.py run OUT_DIR [SECONDS]     (default 300 s; then it reads the run)
  python3 present-kinds.py read OUT_DIR

Five see-through squares of 16 points along the bottom edge of the main display and the strip's small gray window
are on the screen while it runs; nothing else is touched. The screen must be unlocked and awake (the script keeps it
awake). Build the three binaries first: swiftc -O -o NAME NAME.swift for gtcap, native-strip and present-times.

What it found in 299 s (README, "With nothing recording"): 8 events. At 6 the display kept its picture: q1, q2, t1
and t2 all stepped at the same refresh. At 2 nothing was held: the log had a hole, t1 and t2 each had one frame that
was never presented, q1 and q2 saw nothing. The strip lost a frame at each of the 8. t1 and t2 were alike at each of
the 8 and at nothing else; t3 had 628 refreshes of its own without a new frame."""
import sys, os, csv, json, time, bisect, subprocess

HERE = os.path.dirname(os.path.abspath(__file__))


def run(out, secs):
    os.makedirs(out, exist_ok=True)
    info = json.loads(subprocess.run([os.path.join(HERE, 'gtcap'), 'displays'], capture_output=True, text=True).stdout)
    if info.get('screenLocked'): sys.exit('present-kinds: the screen is locked')
    disp = next(x for x in info['displays'] if x.get('main'))
    d = str(disp['id']); W, H = disp['width'], disp['height']; sz = 16
    y = H - sz - 4
    places = [('q1', 4, y, []), ('q2', W - sz - 4, y, []), ('t1', 28, y, ['--transaction']), ('t2', W - sz - 28, y, ['--transaction']), ('t3', 52, y, ['--transaction', '--phase', '8'])]
    total = 10 + secs + 12
    subprocess.Popen(['caffeinate', '-d', '-w', str(os.getpid())])
    sx, sy = max(40, min(1700, W - 420)), 330
    log = {'mode': 'kinds', 'secs': secs, 'display': disp, 'startNs': time.monotonic_ns(), 'strip': {'x': sx, 'y': sy, 'w': 360, 'h': 250},
           'counters': [{'name': n, 'file': n + '.csv', 'x': x, 'y': yy, 'w': sz, 'h': sz, 'transaction': '--transaction' in extra, 'phaseMs': 8 if '--phase' in extra else 0} for n, x, yy, extra in places]}
    ns = subprocess.Popen([os.path.join(HERE, 'native-strip'), '--display', d, '--seconds', str(total + 20), '--plain', '--soft', '--no-activate', '--origin', f'{sx},{sy}', '--size', '360,250'],
                          stdout=open(os.path.join(out, 'native.txt'), 'w'), stderr=subprocess.STDOUT)
    pts = [subprocess.Popen([os.path.join(HERE, 'present-times'), '--display', d, '--seconds', str(total), '--no-activate', '--bare', '--alpha', '0.04', '--size', f'{sz},{sz}', '--origin', f'{x},{yy}', *extra, '--out', os.path.join(out, n + '.csv')],
                            stdout=open(os.path.join(out, n + '.txt'), 'w'), stderr=subprocess.STDOUT) for n, x, yy, extra in places]
    try:
        time.sleep(10)
        a = time.monotonic_ns()
        r = subprocess.run([os.path.join(HERE, 'gtcap'), 'record', '--display', d, '--seconds', str(secs), '--out', os.path.join(out, 'w.csv'), '--watch', d, '--watch-width', '1504', '--watch-no-cursor'], capture_output=True, text=True)
        log.update({'aNs': a, 'bNs': time.monotonic_ns(), 'code': r.returncode, 'err': (r.stderr or '')[-400:]})
    finally:
        json.dump(log, open(os.path.join(out, 'log.json'), 'w'), indent=1)
        for q in pts:
            try: q.wait(timeout=total + 30)
            except Exception: q.kill()
        ns.kill()
    print(time.strftime('%H:%M:%S'), 'the squares and the strip are gone; recorder code', log.get('code'), log.get('err'), flush=True)


def read(d):
    def head(line): return dict(kv.split('=', 1) for kv in line.lstrip('# ').split() if '=' in kv)
    W = open(os.path.join(d, 'w.csv.watch.csv')).read().split('\n')
    G = open(os.path.join(d, 'w.csv')).read().split('\n')
    gh = head(G[0])
    wr = []
    for r in csv.reader(W[2:]):
        if len(r) < 8 or r[2] in ('', '0'): continue
        wr.append({'status': int(r[1]), 't': int(r[2]), 'recv': int(r[3]), 'n': int(r[4])})
    grid = [x['t'] for x in wr]
    t0 = grid[0]; T = (grid[-1] - t0) / round((grid[-1] - t0) / (float(gh['refreshMs']) * 1e6))
    by = {round((x['t'] - t0) / T): x for x in wr}
    n0, n1 = 60, max(by) - 20
    usual = sorted((x['recv'] - x['t']) / 1e6 for x in wr)[len(wr) // 2]
    holes = [n for n in range(n0, n1) if n not in by or by[n]['status'] != 0]
    log = json.load(open(os.path.join(d, 'log.json')))
    print(f'the log: {len(wr)} rows, {(n1 - n0) * T / 1e9:.0f} s judged, T {T / 1e6:.5f} ms; refreshes with no composite: {len(holes)}')
    # the strip, from the recording of its code
    R = [r for r in csv.reader(G[2:]) if len(r) >= 7 and r[2] not in ('', '0')]
    ok = [(round((int(r[2]) - t0) / T), int(r[5])) for r in R if r[1] == '0' and r[6] == '1']
    sheld = []; slost = []
    for i in range(1, len(ok)):
        k = ok[i][0] - ok[i - 1][0]
        for j in range(1, k): sheld.append(ok[i - 1][0] + j)
        if k == 1 and ok[i][1] == ok[i - 1][1]: sheld.append(ok[i][0])
        dv = (ok[i][1] - ok[i - 1][1]) % 65536
        if 2 <= dv <= 6: slost += [ok[i][0]] * (dv - 1)
    sheld = [n for n in sheld if n0 <= n < n1]; slost = [n for n in slost if n0 <= n < n1]
    print(f'the strip: read in {len(ok)} rows; refreshes with no new picture {len(sheld)}; frames never shown {len(slost)}')
    C = {}
    for c in log['counters']:
        L = open(os.path.join(d, c['file'])).read().split('\n')
        rows = sorted((int(r[0]), int(r[1]), int(r[2])) for r in csv.reader(L[2:]) if len(r) == 3)
        shown = [r for r in rows if r[2] > 0]
        pres = [r[2] for r in shown]
        offs = []
        lo, hi = bisect.bisect_left(pres, grid[0]), bisect.bisect_right(pres, grid[-1])
        for t in pres[lo:hi:max(1, (hi - lo) // 2000)]:
            i = bisect.bisect_left(grid, t)
            cc = [grid[j] for j in (i - 1, i) if 0 <= j < len(grid)]
            if cc: offs.append(min((t - x for x in cc), key=abs))
        offs.sort(); off = offs[len(offs) // 2]
        num = lambda t, off=off: round((t - off - t0) / T)
        P = set(num(p) for p in pres)
        steps = [n for n in range(n0, n1) if n not in P]
        nevers = []; nidx = []
        last = None
        hand = {i: h for i, h, p in rows}
        for idx, h, p in rows:
            if p > 0: last = p; continue
            if last is not None:
                n = num(last + T)
                if n0 <= n < n1: nevers.append(n); nidx.append(idx)
        inj = [(num(p), (p - h) / T) for _, h, p in shown if n0 <= num(p) < n1]
        lat = sorted(v for _, v in inj)
        gaps = sorted((hand[i] - hand[i - 1]) / T for i in hand if i - 1 in hand)
        C[c['name']] = {'steps': steps, 'nevers': nevers, 'nidx': nidx, 'hand': hand, 'lat': dict(inj), 'tx': c.get('transaction')}
        print(f'{c["name"]} ({"transaction" if c.get("transaction") else "queue"}{", 8 ms after the tick" if c.get("phaseMs") else ""}): {len(rows)} frames; judged: steps {len(steps)}; never presented {len(nevers)}; handover to screen {lat[len(lat) // 2]:.2f} refreshes (1% {lat[len(lat) // 100]:.2f}, 99% {lat[-1 - len(lat) // 100]:.2f}); handover gaps 1% {gaps[len(gaps) // 100]:.2f}, 99% {gaps[-1 - len(gaps) // 100]:.2f}, over 1.5: {sum(1 for g in gaps if g > 1.5)}; clock {off / 1e6:+.2f} ms')
    marks = [(n, 'hole') for n in holes] + [(n, 'strip:held') for n in sheld] + [(n, 'strip:lost') for n in slost]
    for k, v in C.items():
        marks += [(n, k + ':step') for n in v['steps']] + [(n, k + ':never') for n in v['nevers']]
    marks.sort()
    clusters = []
    for n, what in marks:
        if clusters and n - clusters[-1][-1][0] <= 2: clusters[-1].append((n, what))
        else: clusters.append([(n, what)])
    names = list(C)
    print(f'\n{len(clusters)} events (things within 2 refreshes of each other are one); S = no new picture at a refresh, N = a frame never shown; the number is the refresh, counted from the event\'s first')
    print('   time s  refresh  log:hole   strip        ' + '  '.join(f'{k:<12}' for k in names) + '  row before')
    tot = {}
    def cell(st, nv):
        return ((('S' + ','.join(str(m) for m in st)) if st else '') + ' ' + (('N' + ','.join(str(m) for m in nv)) if nv else '')).strip() or '.'
    for cl in clusters:
        n = cl[0][0]
        hs = [m - n for m, w in cl if w == 'hole']
        sh = [m - n for m, w in cl if w == 'strip:held']; sl = sorted(set(m - n for m, w in cl if w == 'strip:lost'))
        key = ['H' if hs else '-', ('S' if sh else '-') + ('N' if sl else '-')]
        cells = []
        for k in names:
            st = [m - n for m, w in cl if w == k + ':step']; nv = [m - n for m, w in cl if w == k + ':never']
            cells.append(f'{cell(st, nv):<12}')
            key.append(('S' if st else '-') + ('N' if nv else '-'))
        prev = next((by[m] for m in range(n, n - 4, -1) if m in by), None)
        late = '' if prev is None else f'{(prev["recv"] - prev["t"]) / 1e6 - usual:+.1f} ms'
        print(f'  {(n - n0) * T / 1e9:7.2f}  {n:7d}  {(",".join(str(m) for m in hs)) or ".":<9}  {cell(sh, sl):<11}  ' + '  '.join(cells) + f'  {late}')
        tot[' '.join(key)] = tot.get(' '.join(key), 0) + 1
    print('\nkinds of event: log hole | strip | ' + ' '.join(names))
    for k, v in sorted(tot.items(), key=lambda kv: -kv[1]): print(f'   {v:3d} x  {k}')
    for k, v in C.items():
        if not v['tx']: continue
        out = []
        for i, n in zip(v['nidx'], v['nevers']):
            h = v['hand']
            b = (h[i] - h[i - 1]) / T if i - 1 in h else float('nan')
            a = (h[i + 1] - h[i]) / T if i + 1 in h else float('nan')
            out.append(f'{n}:{b:.2f}/{a:.2f}')
        print(f'\n{k}: frames never presented, refresh:gap before/gap after (handover, refreshes):\n   ' + '  '.join(out))


if __name__ == '__main__':
    m = sys.argv[1] if len(sys.argv) > 1 else ''
    if m == 'run' and len(sys.argv) > 2:
        run(sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 300)
        read(sys.argv[2])
    elif m == 'read' and len(sys.argv) > 2:
        read(sys.argv[2])
    else:
        print(__doc__)
