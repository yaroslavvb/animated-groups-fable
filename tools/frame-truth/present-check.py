#!/usr/bin/env python3
"""present-check: are refreshes passed over when nothing records the screen?

gtcap finds the frames that never reached the screen by recording it, and recording is itself work for the window
server at every refresh. present-times needs no recording: a small native Metal window that asks the system when
each of its frames was presented, so a step of two refreshes between two frames is a refresh at which its picture
did not change. This script runs that counter (and native-strip, a plain Core Animation window, below it) and does
one of two things:

  python3 present-check.py log   [--seconds 150]              is the counter right? The recorder runs with the whole
                                                              display's update log, which lists the regions that
                                                              changed at every refresh; the counter's presented times
                                                              are set beside what the log says of its window.
  python3 present-check.py turns [--seconds 100] [--pairs 3]  does a recorder add to them? Stretches with nothing
                                                              recording and stretches with the recorder (on the strip
                                                              only), in turn; the counter's steps are counted in each.
  python3 present-check.py twins [--seconds 300]              do two counters agree? Two see-through squares of 16
                                                              points in the bottom corners, as present-live.mjs
                                                              places them, nothing recording; their steps are set
                                                              beside each other. (They queue their frames, so they
                                                              see held refreshes only; present-kinds.py sets the
                                                              form the helper runs, --transaction, beside them.)
  python3 present-check.py read DIR                           read a run again

  --display ID   the display (default: the main one)          --out DIR   where the run is kept (default runs/<name>)
  --origin X,Y   the counter's window, in points from the display's top left (default 1700,150 or what fits);
                 the strip's window goes 180 points below it
  --bare         (log, turns) the counter in the form present-live.mjs runs: a see-through square of 16 points in the
                 bottom left corner, above everything; with --twins a second one in the bottom right corner

Two small gray windows are on the display while it runs; nothing else is touched. The screen must be unlocked and
awake (the script keeps it awake). Build the three binaries first: swiftc -O -o NAME NAME.swift for gtcap,
native-strip and present-times.

Reading it. The log and the counter can book one event a refresh apart: at some held refreshes the log has the
change in a row that reached it late and nothing at the next refresh, while the counter has its frame at that next
one (probably a frame the window server finished late: the row carries the refresh it was meant for, the counter the
one it was presented at). So a step of the counter and a held refresh of the log (or of the strip) count as one event
when they are at most one refresh apart."""
import sys, os, csv, json, math, time, bisect, subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
BIN = {b: os.path.join(HERE, b) for b in ('gtcap', 'native-strip', 'present-times')}


def arg(name, default=None):
    a = sys.argv
    return a[a.index(name) + 1] if name in a and a.index(name) + 1 < len(a) else default


def die(msg):
    print('present-check: ' + msg, file=sys.stderr)
    sys.exit(2)


def head(line):
    return dict(kv.split('=', 1) for kv in line.lstrip('# ').split() if '=' in kv)


# ---------------------------------------------------------------- reading a run

def read_counter(d, name='present.csv'):
    L = open(os.path.join(d, name)).read().split('\n')
    rows = sorted((int(r[0]), int(r[1]), int(r[2])) for r in csv.reader(L[2:]) if len(r) == 3)
    return rows, [r for r in rows if r[2] > 0]


def steps_of(shown, T):
    """On the counter's own clock: the refreshes at which no frame of its was presented."""
    pres = [r[2] for r in shown]
    out = []
    for i in range(1, len(pres)):
        for j in range(1, round((pres[i] - pres[i - 1]) / T)): out.append(pres[i - 1] + j * T)
    return out


def pair_times(A, B, T):
    """Two lists of times: pairs at most a refresh and a half apart, and the rest of each."""
    b = list(B); both = []; a_only = []
    for x in A:
        y = min(b, key=lambda v: abs(v - x), default=None)
        if y is not None and abs(y - x) <= 1.5 * T:
            both.append((x, y)); b.remove(y)
        else: a_only.append(x)
    return both, a_only, b


def counter_lines(rows, shown, say):
    """What the counter saw over its whole run, and whether its own frames were handed over on time at each step."""
    pres = [r[2] for r in shown]
    dts = sorted(pres[i] - pres[i - 1] for i in range(1, len(pres)))
    T = dts[len(dts) // 2]
    lat = sorted((r[2] - r[1]) / 1e6 for r in shown)
    steps = on_time = 0
    for i in range(1, len(shown)):
        k = round((pres[i] - pres[i - 1]) / T)
        if k >= 2:
            steps += k - 1
            if 0.75 <= (shown[i][1] - shown[i - 1][1]) / T <= 1.25: on_time += k - 1
    say(f'the counter: {len(rows)} frames handed over, {len(shown)} presented over {(pres[-1] - pres[0]) / 1e9:.0f} s '
        f'({len(rows) - len(shown)} never presented); refresh {T / 1e6:.4f} ms; handed over to presented '
        f'{lat[len(lat) // 2]:.1f} ms (1% {lat[len(lat) // 100]:.1f}, 99% {lat[-1 - len(lat) // 100]:.1f})')
    say(f'   refreshes at which its picture did not change: {steps} in the whole run; at {on_time} of them the frame '
        f'that came late had been handed over on time, one refresh after the frame before it')
    return T


def grid_of(times, t_hint):
    """The recorder's rows sit on the display's refreshes: the first row's time and the refresh length."""
    n = round((times[-1] - times[0]) / t_hint)
    return times[0], ((times[-1] - times[0]) / n if n else t_hint)


def clock_offset(pres, grid):
    """The counter's clock against a recorder's: how far its presented times fall from the recorder's nearest row."""
    offs = []
    lo, hi = bisect.bisect_left(pres, grid[0]), bisect.bisect_right(pres, grid[-1])
    for t in pres[lo:hi:max(1, (hi - lo) // 2000)]:
        i = bisect.bisect_left(grid, t)
        c = [grid[j] for j in (i - 1, i) if 0 <= j < len(grid)]
        if c: offs.append(min((t - x for x in c), key=abs))
    offs.sort()
    return (offs[len(offs) // 2], offs[len(offs) // 100], offs[-1 - len(offs) // 100]) if offs else (0, 0, 0)


def pair_up(A, B):
    """Two lists of refresh numbers: those in both, pairs one refresh apart, and the rest of each."""
    same = sorted(set(A) & set(B))
    a = [x for x in A if x not in same]
    b = [x for x in B if x not in same]
    near = []
    for x in list(a):
        y = next((y for y in b if abs(y - x) == 1), None)
        if y is not None:
            near.append((x, y)); a.remove(x); b.remove(y)
    return same, near, a, b


def one_in(n, secs):
    return f'one in {secs / n:.0f} s' if n else 'none'


def read_log(d, say):
    log = json.load(open(os.path.join(d, 'log.json')))
    counters = log.get('counters') or [{'file': 'present.csv'}]
    W = open(os.path.join(d, 'w.csv.watch.csv')).read().split('\n')
    if len(counters) == 1 and not counters[0].get('bare'): return read_log_one(d, log, counters[0], W, say)
    held = []
    for c in counters:
        say(f'--- the counter at {c["x"]},{c["y"]} ({c["w"]} points, see-through {c.get("alpha")}), {c["file"]}')
        held.append(read_log_one(d, log, c, W, say))
    if len(held) == 2 and held[0] is not None and held[1] is not None:
        (C0, T), (C1, _) = held
        same, near, a, b = pair_up(C0, C1)
        say(f'--- THE TWO COUNTERS BESIDE EACH OTHER: {len(C0)} and {len(C1)} steps; {len(same)} at the same refresh, '
            f'{len(near)} one refresh apart, {len(a)} the first one\'s alone, {len(b)} the second one\'s alone')


def read_log_one(d, log, c, W, say):
    rows, shown = read_counter(d, c['file'])
    counter_lines(rows, shown, say)
    pres = [r[2] for r in shown]
    wh = head(W[0])
    sc = float(wh['widthPx']) / float(wh['pointsW'])
    gh = head(open(os.path.join(d, 'w.csv')).readline())
    wr = []
    for r in csv.reader(W[2:]):
        if len(r) < 8 or r[2] in ('', '0'): continue
        rects = [tuple(float(v) for v in q.split()) for q in r[7].split(';') if len(q.split()) == 4]
        wr.append({'status': int(r[1]), 't': int(r[2]), 'recv': int(r[3]), 'n': int(r[4]), 'rects': rects})
    if len(wr) < 100: return say(f'the display\'s log has only {len(wr)} rows: no check')
    grid = [x['t'] for x in wr]
    t0, T = grid_of(grid, float(gh['refreshMs']) * 1e6)
    by = {round((x['t'] - t0) / T): x for x in wr}
    off, lo, hi = clock_offset(pres, grid)
    P = set(round((p - off - t0) / T) for p in pres)
    wins = {w['app']: w for w in log.get('windows') or []}
    dx, dy = (log.get('display') or {}).get('x', 0), (log.get('display') or {}).get('y', 0)

    def px(w, bar=32):   # a window's content in the log's pixels (its title bar never changes)
        return ((w['x'] - dx) * sc, (w['y'] - dy + bar) * sc, (w['x'] - dx + w['w']) * sc, (w['y'] - dy + w['h']) * sc)

    if c.get('bare'):    # (a bare counter is where it was put: no title bar, and the display's own corner as origin)
        near_it = [w for w in log.get('windows') or [] if w.get('app') == 'present-times' and abs(w['x'] - dx - c['x']) < 3 and abs(w['y'] - dy - c['y']) < 3]
        if not near_it: say('   (the list of windows on the screen has no window of the counter at that place)')
        M = (c['x'] * sc, c['y'] * sc, (c['x'] + c['w']) * sc, (c['y'] + c['h']) * sc)
    elif 'present-times' not in wins: return say('the counter\'s window was not found on the screen: no check')
    else: M = px(wins['present-times'])

    def hits(r, B, pad=0.6):
        return min(r[2], B[2] - pad) - max(r[0], B[0] + pad) > 0 and min(r[3], B[3] - pad) - max(r[1], B[1] + pad) > 0

    def changed(n, B):   # True, False, or None where the log's list of regions was cut short before it could say
        x = by.get(n)
        if x is None or x['status'] != 0: return False
        if any(hits(r, B) for r in x['rects']): return True
        return None if x['n'] > len(x['rects']) else False

    S = px(wins['native-strip']) if 'native-strip' in wins else None
    n0, n1 = 30, max(by) - 10
    secs = (n1 - n0) * T / 1e9
    rl = sorted((x['recv'] - x['t']) / 1e6 for x in wr)
    usual = rl[len(rl) // 2]
    say(f'the display\'s log: {len(wr)} rows over {(grid[-1] - t0) / 1e9:.0f} s; a row is received {usual:+.1f} ms from '
        f'its display time (1% {rl[len(rl) // 100]:+.1f}, 99% {rl[-1 - len(rl) // 100]:+.1f}); the counter\'s clock '
        f'runs {off / 1e6:+.2f} ms from the log\'s ({lo / 1e6:+.2f} to {hi / 1e6:+.2f})')
    tab = {(m, p): 0 for m in (True, False, None) for p in (True, False)}
    for n in range(n0, n1): tab[(changed(n, M), n in P)] += 1
    C = [n for n in range(n0, n1) if n not in P]
    H = [n for n in range(n0, n1) if changed(n, M) is False]
    same, near, c_only, h_only = pair_up(C, H)
    say(f'THE COUNTER BESIDE THE LOG, {n1 - n0} refreshes ({secs:.0f} s):')
    say(f'   the log says its window changed and the counter that a frame was presented: {tab[(True, True)]}')
    say(f'   the log says it did not change and the counter that none was presented:   {tab[(False, False)]}')
    say(f'   one says yes and the other no: {tab[(True, False)] + tab[(False, True)]}; the log cannot say (its list of '
        f'regions was cut short): {tab[(None, True)] + tab[(None, False)]}')
    say(f'   the counter\'s {len(C)} steps and the log\'s {len(H)} refreshes without a change in its window: '
        f'{len(same)} at the same refresh, {len(near)} one refresh apart, {len(c_only)} the counter\'s alone, '
        f'{len(h_only)} the log\'s alone')

    def what(h):   # what the log says of the refresh at which the counter's window did not change
        x = by.get(h)
        whole = 'nothing on the whole display changed' if (x is None or x['status'] != 0) else 'other things on the display changed'
        strip = '' if S is None else ('; the strip\'s window did not change either' if changed(h, S) is False else '; the strip\'s window changed')
        prev = next((by[m] for m in range(h, h - 4, -1) if m in by), None)
        late = '' if prev is None or (prev['recv'] - prev['t']) / 1e6 - usual < 5 else f'; the row before was received {(prev["recv"] - prev["t"]) / 1e6 - usual:.1f} ms later than usual'
        return whole + strip + late

    for n in same: say(f'      {(n - n0) * T / 1e9:7.2f} s: both at refresh {n}: {what(n)}')
    for c, h in near: say(f'      {(c - n0) * T / 1e9:7.2f} s: the counter at refresh {c}, the log at {h}: {what(h)}')
    def alone(c):   # what the log says of a refresh that the counter alone calls a step
        x = by.get(c)
        late = '' if x is None or (x['recv'] - x['t']) / 1e6 - usual < 5 else f', in a row received {(x["recv"] - x["t"]) / 1e6 - usual:.1f} ms later than usual'
        return ('its window changed' if changed(c, M) else 'it cannot say, its list of regions was cut short') + late

    for c in c_only: say(f'      {(c - n0) * T / 1e9:7.2f} s: the counter alone, at refresh {c} (the log: {alone(c)})')
    for h in h_only: say(f'      {(h - n0) * T / 1e9:7.2f} s: the log alone, at refresh {h}: {what(h)}')
    if S is not None:
        hs = [n for n in range(n0, n1) if changed(n, S) is False]
        s2, n2, a2, b2 = pair_up(H, hs)
        say(f'   the strip\'s window, by the log: no change at {len(hs)} refreshes; {len(s2) + len(n2)} of them with the '
            f'counter\'s window, {len(b2)} alone')
    whole = sum(1 for n in range(n0, n1) if n not in by or by[n]['status'] != 0)
    say(f'   nothing on the whole display changed at {whole} refreshes ({one_in(whole, secs)}); the counter\'s steps: '
        f'{len(C)} ({one_in(len(C), secs)})')
    return C, T


def read_twins(d, say):
    log = json.load(open(os.path.join(d, 'log.json')))
    S = []
    for c in log['counters']:
        say(f'--- the counter at {c["x"]},{c["y"]} ({c["w"]} points, see-through {c.get("alpha")}), {c["file"]}')
        rows, shown = read_counter(d, c['file'])
        T = counter_lines(rows, shown, say)
        a, b = shown[0][2] + int(2e9), shown[-1][2] - int(0.5e9)
        S.append(([t for t in steps_of(shown, T) if a <= t <= b], T, a, b))
    (A, T, a0, b0), (B, _, a1, b1) = S
    a, b = max(a0, a1), min(b0, b1)
    A = [t for t in A if a <= t <= b]; B = [t for t in B if a <= t <= b]
    both, a_only, b_only = pair_times(A, B, T)
    secs = (b - a) / 1e9
    at = lambda L: ' '.join(f'{(t - a) / 1e9:.1f}' for t in L) or '-'
    apart = [abs(y - x) / T for x, y in both]
    say(f'THE TWO COUNTERS, nothing recording, {secs:.0f} s: held at {len(A)} and {len(B)} refreshes; {len(both)} of them '
        f'together ({one_in(len(both), secs)}; {sum(1 for v in apart if v < 0.5)} at the same refresh, '
        f'{sum(1 for v in apart if v >= 0.5)} one apart), {len(a_only)} the first one\'s alone, {len(b_only)} the second one\'s alone')
    say(f'   together at {at([x for x, _ in both])} s; the first alone at {at(a_only)} s; the second alone at {at(b_only)} s')


def read_turns(d, say):
    log = json.load(open(os.path.join(d, 'log.json')))
    rows, shown = read_counter(d)
    Tc = counter_lines(rows, shown, say)
    pres = [r[2] for r in shown]
    steps = []            # on the counter's own clock: the refreshes at which no frame of its was presented
    for i in range(1, len(pres)):
        for j in range(1, round((pres[i] - pres[i - 1]) / Tc)): steps.append(pres[i - 1] + j * Tc)
    tot = {'off': [0, 0.0], 'on': [0, 0.0]}
    kinds = {'shared': 0, 'counter': 0, 'strip': 0, 'strip_all': 0}
    for g in log['segments']:
        if g['kind'] == 'off':
            a, b = g['aNs'] + int(3e9), g['bNs'] - int(1e9)
            n = bisect.bisect_right(steps, b) - bisect.bisect_left(steps, a)
            tot['off'][0] += n; tot['off'][1] += (b - a) / 1e9
            say(f'   nothing recording, stretch {g["i"]}: {(b - a) / 1e9:5.0f} s, the counter\'s window held at {n} refreshes')
            continue
        p = os.path.join(d, g['csv'])
        if not os.path.exists(p):
            say(f'   recorder on, stretch {g["i"]}: no recording ({(g.get("err") or "")[-120:]})'); continue
        G = open(p).read().split('\n')
        R = [r for r in csv.reader(G[2:]) if len(r) >= 7 and r[2] not in ('', '0')]
        if len(R) < 100:
            say(f'   recorder on, stretch {g["i"]}: only {len(R)} rows'); continue
        t0, T = grid_of([int(r[2]) for r in R], float(head(G[0])['refreshMs']) * 1e6)
        ok = [(round((int(r[2]) - t0) / T), int(r[5])) for r in R if r[1] == '0' and r[6] == '1']
        if len(ok) < 100:
            say(f'   recorder on, stretch {g["i"]}: the strip was read in only {len(ok)} rows'); continue
        n0, n1 = ok[30][0], ok[-10][0]
        held = []; lost = 0
        for i in range(31, len(ok) - 9):
            k = ok[i][0] - ok[i - 1][0]
            for j in range(1, k): held.append(ok[i - 1][0] + j)            # (a refresh with no new picture of the strip)
            if k == 1 and ok[i][1] == ok[i - 1][1]: held.append(ok[i][0])  # (or the same picture recorded again)
            dv = (ok[i][1] - ok[i - 1][1]) % 65536
            if 2 <= dv <= 6: lost += dv - 1
        off, _, _ = clock_offset(pres, [int(r[2]) for r in R])
        P = set(round((q - off - t0) / T) for q in pres)
        C = [n for n in range(n0, n1) if n not in P]
        same, near, c_only, h_only = pair_up(C, held)
        secs = (n1 - n0) * T / 1e9
        tot['on'][0] += len(C); tot['on'][1] += secs
        kinds['shared'] += len(same) + len(near); kinds['counter'] += len(c_only); kinds['strip'] += len(h_only); kinds['strip_all'] += len(held)
        at = lambda L: ' '.join(f'{(n - n0) * T / 1e9:.1f}' for n in L) or '-'
        say(f'   recorder on,       stretch {g["i"]}: {secs:5.0f} s, the counter\'s window held at {len(C)} refreshes, the '
            f'strip\'s at {len(held)} ({lost} of its frames never shown); both at once {len(same) + len(near)} '
            f'({len(same)} at the same refresh, {len(near)} one apart: {at(same + [c for c, _ in near])} s); the '
            f'counter\'s alone at {at(c_only)} s; the strip\'s alone at {at(h_only)} s')
    (no, eo), (nn, en) = tot['off'], tot['on']
    say(f'WITH NOTHING RECORDING: the counter\'s window held at {no} refreshes in {eo:.0f} s ({one_in(no, eo)})')
    say(f'WITH THE RECORDER ON:   at {nn} in {en:.0f} s ({one_in(nn, en)}); {kinds["shared"]} of them together with the '
        f'strip\'s window beside it, {kinds["counter"]} alone; the strip\'s window held at {kinds["strip_all"]}, '
        f'{kinds["strip"]} of them alone')
    n = no + nn
    if n and eo > 0 and en > 0:   # were the two rates equal, how likely is a split at least this uneven? (binomial, two-sided)
        p = eo / (eo + en)
        pm = lambda k: math.comb(n, k) * p ** k * (1 - p) ** (n - k)
        pv = sum(pm(k) for k in range(n + 1) if pm(k) <= pm(no) * (1 + 1e-9))
        say(f'   were the two rates equal, a split this uneven or more would come with probability {pv:.2f}')


def read(d):
    lines = []

    def say(s=''):
        print(s); lines.append(s)

    log = json.load(open(os.path.join(d, 'log.json')))
    (read_twins if log.get('mode') == 'twins' else read_turns if 'segments' in log else read_log)(d, say)
    open(os.path.join(d, 'report.txt'), 'w').write('\n'.join(lines) + '\n')


# ---------------------------------------------------------------- making a run

def run(mode):
    missing = [b for b, p in BIN.items() if not os.path.exists(p)]
    if missing: die('build first, in tools/frame-truth: ' + '; '.join(f'swiftc -O -o {b} {b}.swift' for b in missing))
    info = json.loads(subprocess.run([BIN['gtcap'], 'displays'], capture_output=True, text=True).stdout)
    if info.get('screenLocked'): die('the screen is locked: unlock it and run again (a locked screen presents no frame)')
    if not info.get('canRecord'): die('no permission to record the screen (System Settings, Privacy & Security, Screen & System Audio Recording)')
    want = arg('--display')
    disp = next((x for x in info['displays'] if (str(x['id']) == want if want else x.get('main'))), None)
    if disp is None: die('no such display: ' + json.dumps([{k: x[k] for k in ('id', 'name')} for x in info['displays']]))
    secs = int(float(arg('--seconds', '150' if mode == 'log' else '300' if mode == 'twins' else '100')))
    pairs = int(arg('--pairs', '3'))
    x, y = (int(v) for v in arg('--origin', f'{max(40, min(1700, disp["width"] - 420))},150').split(','))
    out = os.path.abspath(arg('--out', os.path.join(HERE, 'runs', f'present-check-{mode}-{time.strftime("%m%d-%H%M%S")}')))
    os.makedirs(out, exist_ok=True)
    bare = mode == 'twins' or '--bare' in sys.argv
    twins = mode == 'twins' or (bare and '--twins' in sys.argv)
    alpha, sz = arg('--alpha', '0.04'), 16
    total = 10 + secs + 12 if mode == 'log' else secs + 4 if mode == 'twins' else 12 + pairs * (2 * secs + 16) + 8
    what = ('two see-through squares of 16 points in the bottom corners' if twins else 'a see-through square of 16 points in the bottom left corner') if bare else 'a small gray window'
    print(f'present-check: {what}{"" if mode == "twins" else " and the strip\'s gray window"} on {disp["name"]} for about {total} s; the run is kept in {out}', flush=True)
    subprocess.Popen(['caffeinate', '-d', '-w', str(os.getpid())])       # (the display stays awake while this script lives)
    log = {'mode': mode, 'secs': secs, 'display': disp, 'startNs': time.monotonic_ns()}   # (monotonic_ns is the host clock gtcap and present-times write)
    d = str(disp['id'])
    ns = None
    if mode != 'twins':
        ns = subprocess.Popen([BIN['native-strip'], '--display', d, '--seconds', str(total + 20), '--plain', '--soft', '--no-activate', '--origin', f'{x},{y + 180}', '--size', '360,250'],
                              stdout=open(os.path.join(out, 'native.txt'), 'w'), stderr=subprocess.STDOUT)
    if bare:   # (the form present-live.mjs runs: bottom left, and bottom right)
        places = [(4, disp['height'] - sz - 4)] + ([(disp['width'] - sz - 4, disp['height'] - sz - 4)] if twins else [])
        log['counters'] = [{'file': 'present.csv' if k == 0 else f'present{k + 1}.csv', 'x': px_, 'y': py_, 'w': sz, 'h': sz, 'bare': True, 'alpha': float(alpha)} for k, (px_, py_) in enumerate(places)]
        form = lambda c: ['--bare', '--alpha', alpha, '--size', f'{sz},{sz}', '--origin', f'{c["x"]},{c["y"]}']
    else:
        log['counters'] = [{'file': 'present.csv', 'x': x, 'y': y, 'w': 160, 'h': 90}]
        form = lambda c: ['--origin', f'{x},{y}', '--size', '160,90']
    pts = [subprocess.Popen([BIN['present-times'], '--display', d, '--seconds', str(total), '--no-activate', *form(c), '--out', os.path.join(out, c['file'])],
                            stdout=open(os.path.join(out, c['file'].replace('.csv', '.txt')), 'w'), stderr=subprocess.STDOUT) for c in log['counters']]
    pt = pts[0]
    try:
        if mode == 'twins':
            time.sleep(secs)
        elif mode == 'log':
            time.sleep(6)
            try:
                ws = json.loads(subprocess.run([BIN['gtcap'], 'windows'], capture_output=True, text=True).stdout)
                log['windows'] = [w for w in ws if w.get('app') in ('present-times', 'native-strip')]
            except Exception as e:
                log['windows'] = []; log['windowsErr'] = str(e)
            time.sleep(4)
            a = time.monotonic_ns()
            # (a square of 16 points is 4 pixels of a log 752 wide: a bare counter gets a log twice as fine)
            r = subprocess.run([BIN['gtcap'], 'record', '--display', d, '--seconds', str(secs), '--out', os.path.join(out, 'w.csv'), '--watch', d, '--watch-width', arg('--watch-width', '1504' if bare else '752'), '--watch-no-cursor'], capture_output=True, text=True)
            log.update({'aNs': a, 'bNs': time.monotonic_ns(), 'code': r.returncode, 'err': (r.stderr or '')[-400:]})
            if r.returncode: print('present-check: the recorder failed: ' + (r.stderr or '').strip()[-300:], flush=True)
        else:
            log.update({'segments': [], 'pairs': pairs})
            time.sleep(10)
            for i in range(1, pairs + 1):
                a = time.monotonic_ns(); time.sleep(secs)
                log['segments'].append({'kind': 'off', 'i': i, 'aNs': a, 'bNs': time.monotonic_ns()})
                time.sleep(2)
                a = time.monotonic_ns()
                r = subprocess.run([BIN['gtcap'], 'record', '--display', d, '--seconds', str(secs), '--out', os.path.join(out, f'on{i}.csv')], capture_output=True, text=True)
                log['segments'].append({'kind': 'on', 'i': i, 'aNs': a, 'bNs': time.monotonic_ns(), 'csv': f'on{i}.csv', 'code': r.returncode, 'err': (r.stderr or '')[-300:]})
                print(f'present-check: pair {i} of {pairs} done' + (': the recorder failed: ' + (r.stderr or '').strip()[-200:] if r.returncode else ''), flush=True)
                time.sleep(4)
    finally:
        json.dump(log, open(os.path.join(out, 'log.json'), 'w'), indent=1)
        for q in pts:
            try: q.wait(timeout=total + 30)
            except Exception: q.kill()
        if ns: ns.kill()
    print('present-check: the windows are closed', flush=True)
    if not os.path.exists(os.path.join(out, 'present.csv')):
        die('the counter wrote nothing: ' + open(os.path.join(out, 'present.txt')).read().strip()[-300:])
    read(out)


if __name__ == '__main__':
    m = sys.argv[1] if len(sys.argv) > 1 else ''
    if m in ('log', 'turns', 'twins'): run(m)
    elif m == 'read' and len(sys.argv) > 2: read(sys.argv[2])
    else: print(__doc__)
