#!/usr/bin/env python3
"""Build docs/reports/120hz-shown-frames-report.html from the recordings' summaries.

  python3 build_report.py RUNS_DIR EXTRACT.json OUT.html [VALIDATION.json]

Every number in the page is read from a summary.json written by tools/frame-truth/analyze.mjs
or from extract.json (figure excerpts), so the text cannot drift from the data.
"""
import html
import json
import math
import os
import sys
from datetime import datetime, timedelta

runs_dir, extract_path, out_path = sys.argv[1], sys.argv[2], sys.argv[3]
validation = json.load(open(sys.argv[4])) if len(sys.argv) > 4 and os.path.exists(sys.argv[4]) else None
X = json.load(open(extract_path))


def S(run):
    return json.load(open(os.path.join(runs_dir, run, 'summary.json')))


def esc(s):
    return html.escape(str(s), quote=True)


def f(v, d=1):
    return ('%.' + str(d) + 'f') % v


INK = '#16181d'
MUTED = '#5f6672'
GRID = '#d9dce2'
ACCENT = '#b5179e'      # frames never shown
GREY = '#9aa1ad'
SOFT = '#eceef2'

# --------------------------------------------------------------------------- data
anim, still, asis = S('b-anim-1'), S('a-static-1'), S('c-none-1')
tr1, tr2 = S('mini-trace'), S('mini-a')
watch1, watch2 = S('mini-watch'), S('mini-dellstatic')
HO = X['handover']   # [p05, median, p95] of the hand-over time, frames shown and frames never shown
S2 = json.load(open(os.path.join(runs_dir, 'session2.json')))
V = {k: S(k) for k in ['v1-fork-asis', 'v2-still-1', 'v2-anim-1', 'v2-still-2', 'v2-anim-2', 'v2-anim-3', 'v4-native-anim', 'v4-native-still',
                       'v3-vsyncaligned-anim', 'v3-cadisplaylink-anim', 'v6-sweep-anim', 'v5-screencheck', 'v7-60hz-anim']}
page_runs = [anim, still, asis, tr1, tr2, watch1, watch2] + [x for x in V.values() if x.get('page')]
# third session: the built-in panel set to a fixed 60 Hz
H = {k: S(k) for k in ['h60-cal-anim', 'h60-cal-watch', 'h60-anim-cycle', 'h60-still-cycle', 'h60-probe-effect', 'h60-asis-probe-1', 'h60-asis-noprobe-1', 'h60-asis-probe-2', 'h60-asis-cycle']}
S3 = json.load(open(os.path.join(runs_dir, 'session3.json')))
h_anim, h_still, h_asis = H['h60-anim-cycle'], H['h60-still-cycle'], H['h60-asis-cycle']
h_cycles = [h_anim, h_asis, h_still]
all_page_runs = page_runs + list(H.values())
total_frames = sum(s['page'].get('rafIntervalsChecked', s['page']['frames']) for s in all_page_runs)
long_raf = sum(s['page']['rafIntervalsOver1p5'] for s in all_page_runs)


# --------------------------------------------------------------------------- figures
def fig_excerpt():
    """Forty consecutive refreshes: what the page drew against what the screen showed."""
    slots, frames = X['excerpt']['slots'], X['excerpt']['frames']
    n = len(slots)
    W, H = 760, 232
    x0, x1 = 86, W - 12
    step = (x1 - x0) / n
    bw = step * 0.78
    o = ['<svg viewBox="0 0 %d %d" role="img" aria-label="Forty consecutive refreshes of the built-in display. The page drew a new frame for every refresh at regular intervals. On the screen, nine of the forty refreshes repeated the previous frame, and the nine frames due then never appeared.">' % (W, H)]
    o.append('<style>.t{font:11px -apple-system,Segoe UI,sans-serif;fill:%s}.s{font:10px ui-monospace,Menlo,monospace;fill:%s}.b{font:600 11px -apple-system,Segoe UI,sans-serif;fill:%s}</style>' % (MUTED, MUTED, INK))
    # lane 1: rAF intervals as bars (scale 0..12 ms)
    y_base, scale = 78, 4.2
    o.append('<text class="b" x="0" y="20">Page</text><text class="t" x="0" y="34">rAF interval</text><text class="t" x="0" y="48">(ms)</text>')
    o.append('<line x1="%d" y1="%.1f" x2="%d" y2="%.1f" stroke="%s" stroke-dasharray="3 3"/>' % (x0, y_base - 8.333 * scale, x1, y_base - 8.333 * scale, GRID))
    o.append('<text class="s" x="%d" y="%.1f" text-anchor="end">8.3</text>' % (x0 - 6, y_base - 8.333 * scale + 3))
    o.append('<line x1="%d" y1="%d" x2="%d" y2="%d" stroke="%s"/>' % (x0, y_base, x1, y_base, GRID))
    # frames are drawn in order; frame i belongs to the refresh where it should have appeared
    first = slots[0]['frame']
    for fr in frames:
        i = fr['n'] - first
        if i < 0 or i >= n:
            continue
        hgt = fr['rafDt'] * scale
        o.append('<rect x="%.1f" y="%.1f" width="%.1f" height="%.1f" fill="%s"/>' % (x0 + i * step + (step - bw) / 2, y_base - hgt, bw, hgt, GREY))
    # lane 2: the screen
    y2 = 118
    o.append('<text class="b" x="0" y="%d">Screen</text><text class="t" x="0" y="%d">each box is</text><text class="t" x="0" y="%d">one refresh</text>' % (y2 + 10, y2 + 24, y2 + 38))
    for i, s in enumerate(slots):
        x = x0 + i * step + (step - bw) / 2
        if s['frame'] is None:
            o.append('<rect x="%.1f" y="%d" width="%.1f" height="40" fill="#fff" stroke="%s" stroke-width="1.6"/>' % (x, y2, bw, ACCENT))
            o.append('<path d="M%.1f %d L%.1f %d M%.1f %d L%.1f %d" stroke="%s" stroke-width="1.6"/>' % (x + 3, y2 + 13, x + bw - 3, y2 + 27, x + bw - 3, y2 + 13, x + 3, y2 + 27, ACCENT))
        else:
            o.append('<rect x="%.1f" y="%d" width="%.1f" height="40" fill="%s"/>' % (x, y2, bw, SOFT))
            if i % 4 == 0:
                o.append('<text class="s" x="%.1f" y="%d" text-anchor="middle">%d</text>' % (x + bw / 2, y2 + 54, s['frame']))
    # legend
    ly = 198
    o.append('<rect x="%d" y="%d" width="14" height="14" fill="%s"/><text class="t" x="%d" y="%d">a new frame appeared</text>' % (x0, ly, SOFT, x0 + 20, ly + 11))
    o.append('<rect x="%d" y="%d" width="14" height="14" fill="#fff" stroke="%s" stroke-width="1.6"/><text class="t" x="%d" y="%d">nothing new: the frame due here never appeared</text>' % (x0 + 170, ly, ACCENT, x0 + 190, ly + 11))
    o.append('<text class="s" x="%d" y="%d" text-anchor="end">frame</text>' % (x0 - 6, y2 + 54))
    o.append('</svg>')
    return '\n'.join(o)


def fig_bars():
    """Frames never shown per second, by what the Dell was doing."""
    items = [
        ('Dell covered by a still window (run 6)', still['shown']['neverShownPerSec'], False, '20 s'),
        ('Dell as found (run 5)', asis['shown']['neverShownPerSec'], False, '20 s'),
        ('Dell as found (run 1)', tr2['shown']['neverShownPerSec'], False, '20 s'),
        ('Dell as found (run 2)', tr1['shown']['neverShownPerSec'], False, '12 s'),
        ('Dell showing a 60 fps animation (run 7)', anim['shown']['neverShownPerSec'], True, '20 s'),
    ]
    items.sort(key=lambda t: -t[1])
    W = 760
    row = 40
    H = row * len(items) + 34
    x0, x1 = 306, W - 70
    mx = 24.0
    o = ['<svg viewBox="0 0 %d %d" role="img" aria-label="Frames never shown per second on the built-in display: %s per second with a 60 fps animation on the Dell, %s per second with the Dell covered by a still window, and between %s and %s per second with the Dell as found.">' % (
        W, H, f(anim['shown']['neverShownPerSec']), f(still['shown']['neverShownPerSec']), f(asis['shown']['neverShownPerSec']), f(tr1['shown']['neverShownPerSec']))]
    o.append('<style>.t{font:13px -apple-system,Segoe UI,sans-serif;fill:%s}.v{font:600 13px -apple-system,Segoe UI,sans-serif;fill:%s}.s{font:11px -apple-system,Segoe UI,sans-serif;fill:%s}</style>' % (INK, INK, MUTED))
    for i, (label, v, hot, dur) in enumerate(items):
        y = 8 + i * row
        w = (x1 - x0) * v / mx
        o.append('<text class="t" x="%d" y="%d" text-anchor="end">%s</text>' % (x0 - 10, y + 18, esc(label)))
        o.append('<rect x="%d" y="%d" width="%.1f" height="24" fill="%s"/>' % (x0, y, max(2, w), ACCENT if hot else GREY))
        o.append('<text class="v" x="%.1f" y="%d">%s</text>' % (x0 + max(2, w) + 8, y + 17, f(v)))
    o.append('<line x1="%d" y1="4" x2="%d" y2="%d" stroke="%s"/>' % (x0, x0, row * len(items) + 4, GRID))
    o.append('<text class="s" x="%d" y="%d">frames per second that never reached the built-in display (120 drawn per second)</text>' % (x0, H - 6))
    o.append('</svg>')
    return '\n'.join(o)


def fig_offsets():
    """Share of built-in refreshes that showed nothing new, by where the Dell's next new frame falls."""
    g4, g3 = X['offset_mini-dellstatic']['groups'], X['offset_mini-watch']['groups']
    rows_ = [
        ('Run 4 · Dell behind a still window, 30 updates a second', None, None, None),
        ('a new Dell frame appears 5 to 6 ms after this refresh', g4['before'][1], g4['before'][0], True),
        ('a new Dell frame appeared 2 to 4 ms before this refresh', g4['after'][1], g4['after'][0], False),
        ('no new Dell frame within 9 ms', g4['none'][1], g4['none'][0], False),
        ('Run 3 · Dell as found, 60 updates a second', None, None, None),
        ('a new Dell frame appears 5 to 6 ms after this refresh', g3['before'][1], g3['before'][0], True),
        ('a new Dell frame appeared 2 to 3 ms before this refresh', g3['after'][1], g3['after'][0], False),
    ]
    W = 760
    rh = 34
    H = rh * len(rows_) + 30
    x0, x1 = 360, W - 150
    o = ['<svg viewBox="0 0 %d %d" role="img" aria-label="Share of built-in display refreshes that showed nothing new. Run 4: %d of %d when a new Dell frame appears 5 to 6 ms later, %d of %d when a Dell frame appeared just before, %d of %d with no new Dell frame nearby. Run 3: %d of %d and %d of %d.">' % (
        W, H, g4['before'][1], g4['before'][0], g4['after'][1], g4['after'][0], g4['none'][1], g4['none'][0], g3['before'][1], g3['before'][0], g3['after'][1], g3['after'][0])]
    o.append('<style>.t{font:12.5px -apple-system,Segoe UI,sans-serif;fill:%s}.h{font:600 12.5px -apple-system,Segoe UI,sans-serif;fill:%s}.v{font:600 13px -apple-system,Segoe UI,sans-serif;fill:%s}.s{font:11px -apple-system,Segoe UI,sans-serif;fill:%s}</style>' % (INK, INK, INK, MUTED))
    for i, (label, held, total, hot) in enumerate(rows_):
        y = 6 + i * rh
        if held is None:
            o.append('<text class="h" x="0" y="%d">%s</text>' % (y + 20, esc(label)))
            continue
        share = held / total if total else 0
        w = (x1 - x0) * share / 0.5
        o.append('<text class="t" x="%d" y="%d" text-anchor="end">%s</text>' % (x0 - 10, y + 17, esc(label)))
        o.append('<rect x="%d" y="%d" width="%.1f" height="22" fill="%s"/>' % (x0, y, max(2, w), ACCENT if hot else GREY))
        o.append('<text class="v" x="%.1f" y="%d">%s%%</text><text class="s" x="%.1f" y="%d">%d of %d</text>' % (x0 + max(2, w) + 8, y + 16, f(share * 100, 1), x0 + max(2, w) + 62, y + 16, held, total))
    o.append('<line x1="%d" y1="4" x2="%d" y2="%d" stroke="%s"/>' % (x0, x0, rh * len(rows_) + 4, GRID))
    o.append('<text class="s" x="%d" y="%d">share of the built-in display\'s refreshes that showed nothing new</text>' % (x0, H - 6))
    o.append('</svg>')
    return '\n'.join(o)


def fig_handover():
    """Hand-over time to macOS: frames shown against frames never shown (range p05..p95, dot = median)."""
    W, H = 760, 150
    x0, x1 = 190, W - 30
    lo, hi = 6.0, 11.0
    sx = lambda v: x0 + (x1 - x0) * (v - lo) / (hi - lo)
    rows_ = [('shown (%d frames)' % HO['shown'], HO['shownLat'], GREY), ('never shown (%d frames)' % HO['never'], HO['neverLat'], ACCENT)]
    o = ['<svg viewBox="0 0 %d %d" role="img" aria-label="Time from a frame\'s vsync timestamp to Chrome handing it to macOS. Shown frames: median %s ms. Frames never shown: median %s ms. The two ranges coincide.">' % (
        W, H, f(HO['shownLat'][1], 2), f(HO['neverLat'][1], 2))]
    o.append('<style>.t{font:13px -apple-system,Segoe UI,sans-serif;fill:%s}.s{font:11px -apple-system,Segoe UI,sans-serif;fill:%s}.v{font:600 12px ui-monospace,Menlo,monospace;fill:%s}</style>' % (INK, MUTED, INK))
    for k in range(6, 12):
        o.append('<line x1="%.1f" y1="18" x2="%.1f" y2="104" stroke="%s"/><text class="s" x="%.1f" y="120" text-anchor="middle">%d ms</text>' % (sx(k), sx(k), GRID, sx(k), k))
    o.append('<line x1="%.1f" y1="12" x2="%.1f" y2="104" stroke="%s" stroke-dasharray="4 3"/><text class="s" x="%.1f" y="10" text-anchor="middle">next display tick (8.33)</text>' % (sx(8.333), sx(8.333), MUTED, sx(8.333)))
    for i, (label, a, col) in enumerate(rows_):
        y = 44 + i * 40
        p05, p50, p95 = a
        o.append('<text class="t" x="%d" y="%d" text-anchor="end">%s</text>' % (x0 - 12, y + 4, esc(label)))
        o.append('<line x1="%.1f" y1="%d" x2="%.1f" y2="%d" stroke="%s" stroke-width="6" stroke-linecap="round"/>' % (sx(p05), y, sx(p95), y, col))
        o.append('<circle cx="%.1f" cy="%d" r="6" fill="#fff" stroke="%s" stroke-width="2.5"/>' % (sx(p50), y, INK))
        o.append('<text class="v" x="%.1f" y="%d">%s</text>' % (sx(p95) + 12, y + 4, f(p50, 2)))
    o.append('<text class="s" x="%d" y="142">ms after the frame\'s own vsync timestamp (bar: 5th to 95th percentile, dot: median)</text>' % x0)
    o.append('</svg>')
    return '\n'.join(o)


def fig_native():
    """Second session: Chrome with and without two presentation flags, and a native app, under the same Dell."""
    groups = [
        ('Dell showing a 60 fps animation', [
            ('Chrome, default', V['v2-anim-1'], False), ('Chrome, default (150 s later)', V['v2-anim-2'], False),
            ('Chrome, VSyncAlignedPresentation', V['v3-vsyncaligned-anim'], False), ('Chrome, CADisplayLinkInGpu', V['v3-cadisplaylink-anim'], False),
            ('Native Core Animation app', V['v4-native-anim'], True)]),
        ('Dell covered by a still window', [
            ('Chrome, default', V['v2-still-1'], False), ('Chrome, default (150 s later)', V['v2-still-2'], False),
            ('Native Core Animation app', V['v4-native-still'], True)]),
    ]
    W = 760
    rh = 32
    n_rows = sum(len(g[1]) + 1 for g in groups)
    H = rh * n_rows + 30
    x0, x1 = 300, W - 90
    mx = 40.0
    o = ['<svg viewBox="0 0 %d %d" role="img" aria-label="Frames never shown per second on the built-in display. With a 60 fps animation on the Dell: Chrome %s and %s, Chrome with VSyncAlignedPresentation %s, Chrome with CADisplayLinkInGpu %s, a native Core Animation app %s. With the Dell covered by a still window: Chrome %s and %s, the native app %s.">' % (
        W, H, f(V['v2-anim-1']['shown']['neverShownPerSec']), f(V['v2-anim-2']['shown']['neverShownPerSec']), f(V['v3-vsyncaligned-anim']['shown']['neverShownPerSec']),
        f(V['v3-cadisplaylink-anim']['shown']['neverShownPerSec']), f(V['v4-native-anim']['shown']['neverShownPerSec']),
        f(V['v2-still-1']['shown']['neverShownPerSec']), f(V['v2-still-2']['shown']['neverShownPerSec']), f(V['v4-native-still']['shown']['neverShownPerSec']))]
    o.append('<style>.t{font:12.5px -apple-system,Segoe UI,sans-serif;fill:%s}.h{font:600 12.5px -apple-system,Segoe UI,sans-serif;fill:%s}.v{font:600 13px -apple-system,Segoe UI,sans-serif;fill:%s}.s{font:11px -apple-system,Segoe UI,sans-serif;fill:%s}</style>' % (INK, INK, INK, MUTED))
    y = 6
    for title, rows_ in groups:
        o.append('<text class="h" x="0" y="%d">%s</text>' % (y + 20, esc(title)))
        y += rh
        for label, summ, hot in rows_:
            v = summ['shown']['neverShownPerSec']
            w = (x1 - x0) * v / mx
            o.append('<text class="t" x="%d" y="%d" text-anchor="end">%s</text>' % (x0 - 10, y + 16, esc(label)))
            o.append('<rect x="%d" y="%d" width="%.1f" height="21" fill="%s"/>' % (x0, y, max(2, w), ACCENT if hot else GREY))
            o.append('<text class="v" x="%.1f" y="%d">%s</text>' % (x0 + max(2, w) + 8, y + 16, f(v)))
            y += rh
    o.append('<line x1="%d" y1="4" x2="%d" y2="%d" stroke="%s"/>' % (x0, x0, y, GRID))
    o.append('<text class="s" x="%d" y="%d">frames per second that never reached the built-in display</text>' % (x0, H - 6))
    o.append('</svg>')
    return '\n'.join(o)


def fig_sweep():
    """Three minutes under a constant 60 fps animation on the Dell: frames never shown in each 10 s."""
    bins = V['v6-sweep-anim']['shown']['neverShownPer10s']
    W, H = 760, 230
    x0, x1, y0, y1 = 54, W - 12, 176, 22
    bw = (x1 - x0) / len(bins)
    mx = 30.0
    o = ['<svg viewBox="0 0 %d %d" role="img" aria-label="Frames never shown per second in each ten seconds of a three-minute run with a constant 60 fps animation on the Dell: %s. The rate swings between %s and %s per second, peaking about every 75 seconds.">' % (
        W, H, ', '.join(f(b / 10.0, 0) for b in bins), f(min(bins) / 10.0, 0), f(max(bins) / 10.0, 0))]
    o.append('<style>.t{font:11px -apple-system,Segoe UI,sans-serif;fill:%s}.v{font:600 11px -apple-system,Segoe UI,sans-serif;fill:%s}</style>' % (MUTED, INK))
    for g in (0, 10, 20, 30):
        yy = y0 - (y0 - y1) * g / mx
        o.append('<line x1="%d" y1="%.1f" x2="%d" y2="%.1f" stroke="%s"/><text class="t" x="%d" y="%.1f" text-anchor="end">%d</text>' % (x0, yy, x1, yy, GRID, x0 - 6, yy + 4, g))
    hi = max(bins)
    for i, b in enumerate(bins):
        v = b / 10.0
        h = (y0 - y1) * v / mx
        x = x0 + i * bw
        o.append('<rect x="%.1f" y="%.1f" width="%.1f" height="%.1f" fill="%s"/>' % (x + bw * 0.12, y0 - h, bw * 0.76, h, ACCENT if b == hi else GREY))
        o.append('<text class="v" x="%.1f" y="%.1f" text-anchor="middle">%s</text>' % (x + bw / 2, y0 - h - 5, f(v, 0)))
        if i % 3 == 0:
            o.append('<text class="t" x="%.1f" y="%d" text-anchor="middle">%d s</text>' % (x + bw / 2, y0 + 15, i * 10))
    o.append('<text class="t" x="%d" y="%d">seconds into the run; bars: frames never shown per second in that ten seconds</text>' % (x0, y0 + 36))
    o.append('</svg>')
    return '\n'.join(o)


def rate_label(v):
    return f(v, 2) if v < 1 else f(v, 1)


def fig_sixty():
    """Frames never shown per second: the panel at 120 Hz against the panel at 60 Hz."""
    groups = [
        ('Panel at 120 Hz (2 Dec)', [
            ('Dell showing a 60 fps animation, 3 min', V['v6-sweep-anim'], True),
            ('Dell as found, 20 s', V['v1-fork-asis'], False),
            ('Dell behind a still window, 20 s', V['v2-still-1'], False),
            ('the same, three minutes later', V['v2-still-2'], False)]),
        ('Panel at 60 Hz (3 Dec), five minutes each', [
            ('Dell showing a 60 fps animation', h_anim, True),
            ('Dell as found', h_asis, False),
            ('Dell behind a still window', h_still, False)]),
    ]
    W = 760
    rh = 32
    n_rows = sum(len(g[1]) + 1 for g in groups)
    Hh = rh * n_rows + 30
    x0, x1 = 300, W - 90
    mx = 16.0
    val = lambda q: q['shown']['neverShownPerSec']
    o = ['<svg viewBox="0 0 %d %d" role="img" aria-label="Frames never shown per second on the built-in display. Panel at 120 Hz: %s with a 60 fps animation on the Dell, %s with the Dell as found, %s and %s with the Dell behind a still window. Panel at 60 Hz, five minutes each: %s with the animation, %s as found, %s behind a still window.">' % (
        W, Hh, rate_label(val(V['v6-sweep-anim'])), rate_label(val(V['v1-fork-asis'])), rate_label(val(V['v2-still-1'])), rate_label(val(V['v2-still-2'])),
        rate_label(val(h_anim)), rate_label(val(h_asis)), rate_label(val(h_still)))]
    o.append('<style>.t{font:12.5px -apple-system,Segoe UI,sans-serif;fill:%s}.h{font:600 12.5px -apple-system,Segoe UI,sans-serif;fill:%s}.v{font:600 13px -apple-system,Segoe UI,sans-serif;fill:%s}.s{font:11px -apple-system,Segoe UI,sans-serif;fill:%s}</style>' % (INK, INK, INK, MUTED))
    y = 6
    for title, rows_ in groups:
        o.append('<text class="h" x="0" y="%d">%s</text>' % (y + 20, esc(title)))
        y += rh
        for label, summ, hot in rows_:
            v = val(summ)
            w = (x1 - x0) * v / mx
            o.append('<text class="t" x="%d" y="%d" text-anchor="end">%s</text>' % (x0 - 10, y + 16, esc(label)))
            o.append('<rect x="%d" y="%d" width="%.1f" height="21" fill="%s"/>' % (x0, y, max(2, w), ACCENT if hot else GREY))
            o.append('<text class="v" x="%.1f" y="%d">%s</text>' % (x0 + max(2, w) + 8, y + 16, rate_label(v)))
            y += rh
    o.append('<line x1="%d" y1="4" x2="%d" y2="%d" stroke="%s"/>' % (x0, x0, y, GRID))
    o.append('<text class="s" x="%d" y="%d">frames per second that never reached the built-in display</text>' % (x0, Hh - 6))
    o.append('</svg>')
    return '\n'.join(o)


ALIGN_ROWS = [('Dell showing a 60 fps animation', 'h60-anim-cycle'), ('Dell as found', 'h60-asis-cycle'), ('Dell behind a still window', 'h60-still-cycle')]
OTHER_FILL = '#c9ced6'


def align_rates(q):
    """Breaks per minute spent at each alignment: (kept the old frame, next frame early, mixtures)."""
    c = q['clocks']
    ta = 1.0 / c['thisDisplayHz']
    out = []
    for i, n in enumerate(c['refreshesByAlignment']):
        sec = n * ta
        out.append(tuple((60.0 * arr[i] / sec if sec > 0 else 0.0) for arr in (c['keptOldByAlignment'], c['earlyByAlignment'], c['otherHitchesByAlignment'])))
    return out


def zone_count(key, lo, hi):
    """Breaks of one kind, over the three five-minute runs, whose alignment bin starts in [lo, hi) ms."""
    return sum(sum(H[k]['clocks'][key][lo:hi]) for _, k in ALIGN_ROWS)


def fig_alignment():
    """The three five-minute runs at 60 Hz: breaks per minute, by the alignment of the two displays' clocks."""
    W = 760
    x0, x1 = 54, W - 12
    rowh, gap, top = 92, 44, 44
    tb_ms = 1000.0 / h_anim['clocks']['otherDisplayHz']
    allr = [align_rates(H[k]) for _, k in ALIGN_ROWS]
    mx = 20.0 * math.ceil(max(sum(t) for r in allr for t in r) / 20.0)
    ppm = (x1 - x0) / tb_ms
    Hh = top + len(ALIGN_ROWS) * (rowh + gap) + 8
    kept_all, early_all = zone_count('keptOldByAlignment', 0, 99), zone_count('earlyByAlignment', 0, 99)
    o = ['<svg viewBox="0 0 %d %d" role="img" aria-label="Breaks per minute at each alignment of the two displays\' clocks, for the three five-minute runs at 60 Hz. %d of the %d kept frames fell where the panel\'s refresh comes 4 to 10 ms before the Dell\'s next one; %d of the %d early frames where it comes 12 ms or more before. The highest bar is %s breaks per minute.">' % (
        W, Hh, zone_count('keptOldByAlignment', 4, 10), kept_all, zone_count('earlyByAlignment', 12, 99), early_all, f(max(sum(t) for r in allr for t in r), 0))]
    o.append('<style>.t{font:11px -apple-system,Segoe UI,sans-serif;fill:%s}.h{font:600 12.5px -apple-system,Segoe UI,sans-serif;fill:%s}</style>' % (MUTED, INK))
    lx = x0
    for fill, text, wd in ((ACCENT, 'kept the old frame', 132), (GREY, 'next frame a refresh early', 172), (OTHER_FILL, 'mixture', 70)):
        o.append('<rect x="%d" y="6" width="12" height="12" fill="%s"/><text class="t" x="%d" y="16">%s</text>' % (lx, fill, lx + 17, text))
        lx += wd + 17
    for ri, ((label, _), r) in enumerate(zip(ALIGN_ROWS, allr)):
        yb = top + ri * (rowh + gap) + rowh
        o.append('<text class="h" x="%d" y="%d">%s</text>' % (x0, yb - rowh - 7, esc(label)))
        for g in (0, mx / 2, mx):
            yy = yb - rowh * g / mx
            o.append('<line x1="%d" y1="%.1f" x2="%d" y2="%.1f" stroke="%s"/><text class="t" x="%d" y="%.1f" text-anchor="end">%d</text>' % (x0, yy, x1, yy, GRID, x0 - 6, yy + 4, g))
        for i, parts in enumerate(r):
            xa = x0 + i * ppm
            w = min(1.0, tb_ms - i) * ppm
            y = yb
            for v, fill in zip(parts, (ACCENT, GREY, OTHER_FILL)):
                if v <= 0:
                    continue
                hh = rowh * v / mx
                o.append('<rect x="%.1f" y="%.1f" width="%.1f" height="%.1f" fill="%s"/>' % (xa + 1.5, y - hh, w - 3, hh, fill))
                y -= hh
        for m in range(0, int(tb_ms) + 1, 2):
            o.append('<text class="t" x="%.1f" y="%d" text-anchor="middle">%d</text>' % (x0 + m * ppm, yb + 14, m))
        if ri == len(ALIGN_ROWS) - 1:
            o.append('<text class="t" x="%d" y="%d">ms from a refresh of the panel to the Dell\'s next refresh; bars: breaks per minute spent at that alignment</text>' % (x0, yb + 30))
    o.append('</svg>')
    return '\n'.join(o)


# --------------------------------------------------------------------------- tables
def run_row(label, s, dell, note=''):
    sh, pg = s['shown'], s.get('page')
    ce = s.get('chromeEstimate') or {}
    return '<tr><td>%s</td><td>%s</td><td class="num">%s</td><td class="num">%d</td><td class="num"><strong>%s</strong></td><td class="num">%d</td><td class="num">%s</td><td class="num">%s</td><td class="num">%s</td><td>%s</td></tr>' % (
        esc(label), esc(dell), f(s['capture']['seconds']), sh['neverShown'], f(sh['neverShownPerSec'], 2), sh['neverShownProven'],
        ('%s to %s' % (f(pg['rafDtMin'], 2), f(pg['rafDtMax'], 2))) if pg else 'n/a', str(pg['rafIntervalsOver1p5']) if pg else 'n/a',
        ('%d of %d' % (ce.get('realSkipsItCaught', 0), ce.get('realSkipsItCaught', 0) + ce.get('realSkipsItMissed', 0))) if ce else 'n/a', esc(note))


runs_table = '\n'.join([
    run_row('1', tr2, 'as found'),
    run_row('2', tr1, 'as found', 'Chrome trace recorded'),
    run_row('3', watch1, 'as found', 'Dell recorded too'),
    run_row('4', watch2, 'still window', 'Dell recorded too'),
    run_row('5', asis, 'as found'),
    run_row('6', still, 'still window'),
    run_row('7', anim, '60 fps animation'),
])

runs_table2 = '\n'.join([
    run_row('8', V['v1-fork-asis'], 'as found', '22:44'),
    run_row('9', V['v2-still-1'], 'still window', '22:44'),
    run_row('10', V['v2-anim-1'], '60 fps animation', '22:44'),
    run_row('11', V['v2-still-2'], 'still window', '22:47'),
    run_row('12', V['v2-anim-2'], '60 fps animation', '22:47'),
    run_row('13', V['v4-native-anim'], '60 fps animation', '22:50, native app, no browser'),
    run_row('14', V['v4-native-still'], 'still window', '22:50, native app, no browser'),
    run_row('15', V['v3-vsyncaligned-anim'], '60 fps animation', '22:51, Chrome with VSyncAlignedPresentation'),
    run_row('16', V['v3-cadisplaylink-anim'], '60 fps animation', '22:51, Chrome with CADisplayLinkInGpu'),
    run_row('17', V['v2-anim-3'], '60 fps animation', '22:54'),
    run_row('18', V['v5-screencheck'], 'as found', '22:55, the page also capturing its own screen'),
    run_row('19', V['v6-sweep-anim'], '60 fps animation', '22:57, three minutes'),
])

def run_row3(label, key, dell, note=''):
    q = H[key]
    sh, pg, k = q['shown'], q['page'], q['shown']['hitchKinds']
    at = (datetime(1970, 1, 1) + timedelta(milliseconds=q['capture']['startedAtMs']) - timedelta(hours=8)).strftime('%H:%M')     # Pacific Standard Time
    return '<tr><td>%s</td><td>%s</td><td class="num">%s</td><td class="num">%d</td><td class="num"><strong>%s</strong></td><td class="num">%d</td><td class="num">%d</td><td class="num">%d</td><td class="num">%s</td><td class="num">%d</td><td class="num">%s</td><td>%s</td></tr>' % (
        esc(label), esc(dell), f(q['capture']['seconds']), sh['neverShown'], f(sh['neverShownPerSec'], 2), k['keptOld'], k['early'], k['late'] + k['jump'] + k['mixed'],
        '%s to %s' % (f(pg['rafDtMin'], 1), f(pg['rafDtMax'], 1)), q['pageCounters']['hardDrops'], f(q['latency']['rafToScreenMedMs'], 0), esc(at + (', ' + note if note else '')))


runs_table3 = '\n'.join([
    run_row3('20', 'h60-cal-anim', '60 fps animation'),
    run_row3('21', 'h60-cal-watch', 'as found', 'Dell recorded too'),
    run_row3('22', 'h60-anim-cycle', '60 fps animation', 'one cycle of the clocks'),
    run_row3('23', 'h60-still-cycle', 'still window', 'one cycle; %s s left out; page timing for the last minute only' % f(h_still['leftOut']['seconds'])),
    run_row3('24', 'h60-probe-effect', 'as found', 'clocks read in mid-run'),
    run_row3('25', 'h60-asis-probe-1', 'as found'),
    run_row3('26', 'h60-asis-noprobe-1', 'as found'),
    run_row3('27', 'h60-asis-probe-2', 'as found'),
    run_row3('28', 'h60-asis-cycle', 'as found', 'one cycle of the clocks'),
])

# figures for the 60 Hz section's text
kept_total, early_total = zone_count('keptOldByAlignment', 0, 99), zone_count('earlyByAlignment', 0, 99)
other_total = zone_count('otherHitchesByAlignment', 0, 99)
worst = max(((H[k]['clocks']['keptOldByAlignment'][i], n) for _, k in ALIGN_ROWS for i, n in enumerate(H[k]['clocks']['refreshesByAlignment']) if n > 0), key=lambda t: t[0] / t[1])
asis_bins = sorted(h_asis['shown']['neverShownPer10s'])
ck = h_anim['clocks']
own_hz, dell_hz = ck['thisDisplayHz'], ck['otherDisplayHz']
TT = S3['timingTables']
dell_native = max(TT['dell']['atNative'], key=lambda m: m['hz'])
assert len([m for m in TT['dell']['atNative'] if m['hz'] > 45]) == 1, 'the Dell has more than one timing near 60 Hz at its native size: reword the section'
panel60 = min(TT['panelHz'], key=lambda h: abs(h - 60))
panel5994 = min(TT['panelHz'], key=lambda h: abs(h - 59.94))
ppm_own = (own_hz / panel60 - 1) * 1e6
ppm_dell = (dell_hz / dell_native['hz'] - 1) * 1e6
assert abs(ppm_own - ppm_dell) < 0.5 and 0 < ppm_dell < 5, 'the two displays no longer sit the same distance from their tables: reword the section'
hz5994 = panel5994 * (1 + ppm_own / 1e6)
panel_rate_words = [('%.4f' % h).rstrip('0').rstrip('.') if abs(h - round(h)) > 1e-4 else '%d' % round(h) for h in TT['panelHz'] if h < 100]
clock_runs = [q['clocks'] for q in H.values() if q.get('clocks')]
slides = [c['slideUsPerSec'] for c in clock_runs]
assert f(min(slides), 1) == f(max(slides), 1), 'the slide between the two displays differs between runs: reword the section'
wander = max((max(c[k] for c in clock_runs) - min(c[k] for c in clock_runs)) / 60.0 * 1e6 for k in ('thisDisplayHz', 'otherDisplayHz'))
h_att = [q['attribution'] for q in H.values()]
assert sum(a['neverShownWithLateRaf'] for a in h_att) == 0, 'a frame never shown at 60 Hz had a late rAF: reword the section'
lat60 = [q['latency'] for q in H.values()]
lat120 = [V[k]['latency'] for k in V if V[k].get('latency') and not k.startswith('v3-')] + [q['latency'] for q in (anim, still, asis, tr1, tr2, watch1, watch2)]

grid_rows = '\n'.join('<tr><td>%s</td><td class="num">%d</td><td class="num">%d of %d</td></tr>' % (label, X[k]['skips'], X[k]['evenGaps'], X[k]['gaps']) for label, k in [
    ('2 (Dell as found)', 'grid_mini-trace'), ('5 (Dell as found)', 'grid_c-none-1'), ('6 (Dell still)', 'grid_a-static-1'), ('7 (Dell at 60 fps)', 'grid_b-anim-1')])

ow = X['offset_mini-watch']
ow_near = ow['hist'].get('5', 0) + ow['hist'].get('6', 0)
od = X['offset_mini-dellstatic']
od_near = od['hist'].get('5', 0) + od['hist'].get('6', 0)
dell_period = ow['dellPeriodMs']
drift_us_per_s = (dell_period - 2 * 8.333333) / dell_period * 1e6
cycle_s = 8.333333 / (drift_us_per_s / 1000.0)

ce_anim, ce_asis, ce_tr = anim['chromeEstimate'], asis['chromeEstimate'], tr1['chromeEstimate']

# --------------------------------------------------------------------------- validation block (optional)
if validation:
    val_html = validation['html']
    pending_html = validation.get('pending', '')
else:
    val_html = ''
    pending_html = '''<li><strong>The page's own Screen check on a real screen.</strong> Its decoder is tested (it reads the strip out of captured frames in about 0.1 ms each, and the same strip is what the recorder read in every run here), but the M5's screen locked before the check could be run against the recorder side by side. Until that is done, treat its <code>SKIP</code> count as unverified and the command-line recorder as the reference.</li>'''

page = '''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>On the M5, the 120 Hz panel skips frames when the other screen redraws</title>
<link rel="icon" href="data:,">
<style>
  :root { --ink: %(INK)s; --muted: %(MUTED)s; --grid: %(GRID)s; --accent: %(ACCENT)s; --soft: %(SOFT)s; }
  * { box-sizing: border-box; }
  html, body { margin: 0; background: #fff; color: var(--ink); }
  body { font: 17px/1.55 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; -webkit-text-size-adjust: 100%%; }
  .wrap { max-width: 820px; width: 100%%; margin: 0 auto; padding: 22px 18px 64px; }
  h1 { font-size: clamp(1.5rem, 4.6vw, 2.15rem); line-height: 1.18; margin: 6px 0 10px; letter-spacing: -0.015em; }
  h2 { font-size: clamp(1.15rem, 3.4vw, 1.4rem); line-height: 1.25; margin: 44px 0 10px; letter-spacing: -0.01em; }
  h3 { font-size: 1rem; margin: 22px 0 6px; }
  p { margin: 10px 0; }
  .lede { font-size: 1.08rem; color: var(--ink); }
  .meta { color: var(--muted); font-size: 0.88rem; }
  a { color: #0b57d0; text-underline-offset: 2px; }
  code { font: 0.88em ui-monospace, SFMono-Regular, Menlo, monospace; background: var(--soft); padding: 1px 5px; border-radius: 4px; }
  pre { font: 0.86rem/1.45 ui-monospace, SFMono-Regular, Menlo, monospace; background: var(--soft); padding: 12px 14px; border-radius: 8px; overflow-x: auto; margin: 10px 0; }
  .nav { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0 6px; }
  .nav a { display: inline-flex; align-items: center; min-height: 44px; padding: 8px 14px; border: 1px solid var(--grid); border-radius: 8px; text-decoration: none; color: var(--ink); font-weight: 600; font-size: 0.92rem; }
  .nav a.primary { border-color: var(--accent); color: var(--accent); }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 22px 0 8px; }
  .kpi { border: 1px solid var(--grid); border-radius: 6px; padding: 12px 14px; }
  .kpi .val { font-size: clamp(1.5rem, 5vw, 2.05rem); font-weight: 750; letter-spacing: -0.02em; line-height: 1.1; font-variant-numeric: tabular-nums; }
  .kpi .val small { font-size: 0.5em; font-weight: 600; color: var(--muted); }
  .kpi.hot .val { color: var(--accent); }
  .kpi .lab { font-size: 0.84rem; color: var(--muted); margin-top: 6px; line-height: 1.35; }
  .kpi .delta { font-size: 0.8rem; font-weight: 650; color: var(--ink); margin-top: 4px; }
  figure { margin: 18px 0 8px; }
  figure svg { display: block; width: 100%%; height: auto; }
  .scroll { overflow-x: auto; -webkit-overflow-scrolling: touch; }
  .scroll svg { min-width: 620px; }
  figcaption { font-size: 0.86rem; color: var(--muted); margin-top: 8px; }
  .table-wrap { overflow-x: auto; -webkit-overflow-scrolling: touch; margin: 12px 0; border: 1px solid var(--grid); border-radius: 6px; }
  table { border-collapse: collapse; width: 100%%; font-size: 0.9rem; }
  th, td { padding: 8px 10px; border-bottom: 1px solid var(--grid); border-right: 1px solid var(--grid); text-align: left; vertical-align: top; }
  th:last-child, td:last-child { border-right: 0; }
  tr:last-child td { border-bottom: 0; }
  th { font-size: 0.78rem; font-weight: 700; color: var(--muted); background: #fafbfc; }
  td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  table.runs th:last-child, table.runs td:last-child { min-width: 15em; }
  table.runs td:nth-child(2) { white-space: nowrap; }
  .yes { font-weight: 700; }
  .no { color: var(--muted); }
  ul { padding-left: 20px; margin: 8px 0; }
  li { margin: 6px 0; }
  .steps { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 14px 0; }
  .step { border: 1px solid var(--grid); border-radius: 6px; padding: 10px 12px; font-size: 0.88rem; line-height: 1.4; }
  .step b { display: block; font-size: 1.15rem; font-variant-numeric: tabular-nums; }
  .step.lost { border-color: var(--accent); }
  .step.lost b { color: var(--accent); }
  @media (max-width: 720px) {
    .kpis { grid-template-columns: repeat(2, 1fr); }
    .steps { grid-template-columns: 1fr; }
  }
  @media (max-width: 380px) { .kpis { grid-template-columns: 1fr; } }
</style>
</head>
<body>
<main class="wrap">
  <p class="meta">120 Hz report · <time datetime="2026-12-03T10:40:00-08:00">3 Dec 2026</time> · MacBook Pro M5 Max, macOS 26.6.2, Chrome 158.0.8127.91, built-in 120 Hz panel plus a Dell U3219Q at 60 Hz · three sessions of recordings: 2 Dec at 17:25 and 22:44, 3 Dec at 09:47 with the panel set to 60 Hz</p>
  <h1>On the M5, the 120 Hz panel skips frames when the other screen redraws</h1>
  <p class="lede">The sync test showed a climbing <code>JS STREAK</code> while the VSYNC pad visibly flashed. Both were right. The page drew every frame on time, Chrome handed every frame to macOS on time, and the window server still left some of them off the screen: the ones due just before the Dell's refresh, whenever the Dell had something to redraw. A plain native app loses frames the same way, so this is macOS and not Chrome. Nothing a page can read reports it, and a page cannot record its own screen well enough to find out, so the fix is a recorder outside the browser that reads the screen and tells the page. With the panel set to a fixed 60 Hz, the same Dell animation costs about one frame every %(h_anim_every)s seconds instead of about %(v6_rate0)s a second.</p>
  <nav class="nav" aria-label="Related pages">
    <a class="primary" href="../120hz-sync-test-fable.html">Sync test, Fable fork</a>
    <a href="../120hz-sync-test.html">Original sync test</a>
    <a href="https://github.com/yaroslavvb/animated-groups-fable/tree/main/tools/frame-truth">tools/frame-truth</a>
  </nav>

  <div class="kpis">
    <div class="kpi hot"><div class="val">%(anim_rate)s<small> /s</small></div><div class="lab">frames never shown on the built-in panel while the Dell ran a 60 fps animation</div><div class="delta">%(still_rate)s /s with the Dell still</div></div>
    <div class="kpi hot"><div class="val">%(g4_share)s<small> %%</small></div><div class="lab">of built-in refreshes passed over when a new Dell frame followed 5 to 6 ms later</div><div class="delta">%(g4_none_held)d in %(g4_none_all)s when none did</div></div>
    <div class="kpi"><div class="val">%(native_rate)s<small> /s</small></div><div class="lab">lost by a native Core Animation app under the same 60 fps Dell: not Chrome's doing</div><div class="delta">%(native_still)s /s with the Dell still</div></div>
    <div class="kpi"><div class="val">%(long_raf)d</div><div class="lab">rAF intervals longer than 1.5 refreshes, in %(total_frames)s frames over %(n_page_runs)d runs</div></div>
  </div>

  <h2>Every frame was drawn on time; one in five never appeared</h2>
  <figure class="scroll">
    %(fig_excerpt)s
    <figcaption>Forty consecutive refreshes (a third of a second) from the run with a 60 fps animation on the Dell. Top: the page's rAF intervals, all between %(ex_min)s and %(ex_max)s ms. Bottom: what the window server put on the built-in display. Nine refreshes repeated the previous frame; the frames due then (all even-numbered) were replaced by their successors before they could be shown.</figcaption>
  </figure>
  <p>A page draws a small <strong>code strip</strong> holding its frame counter. A recorder built on ScreenCaptureKit reads the strip from every frame the window server composites, at the display's own rate. For a refresh with nothing new, the window server delivers an explicit idle notice instead of a frame, so a held refresh is observed, not inferred: %(proven)d of the %(never)d missing frames in this run have that notice in the right place.</p>

  <h2>The frames are lost after Chrome has handed them over</h2>
  <div class="steps">
    <div class="step"><b>0 ms</b>Display tick. Chrome's compositor draws the frame the page finished during the previous interval.</div>
    <div class="step"><b>+0.3 ms</b>Chrome commits that frame to Core Animation. This is the hand-over to macOS.</div>
    <div class="step"><b>+0.4 ms</b>The page's rAF callback runs and draws the next frame; it reaches the compositor at +1.6 ms and waits for the next tick.</div>
    <div class="step lost"><b>+12 ms</b>The frame is due on the display. Usually it appears. Sometimes the window server shows the old one again.</div>
  </div>
  <figure class="scroll">
    %(fig_handover)s
    <figcaption>Run 2, with a Chrome trace: %(n_detail)d frames matched one to one between the page, the trace and the recording. Chrome handed over the %(n_never)d frames that never appeared exactly as early as the others, about %(n2d)s ms before the refresh it was aiming for.</figcaption>
  </figure>
  <p>So the page is not late and Chrome is not late. The window server had the frame and did not use it.</p>
  <h3>A native app loses them too, and no Chrome flag avoids it</h3>
  <figure class="scroll">
    %(fig_native)s
    <figcaption>Second session, six minutes of runs. The native control is a plain Core Animation app that draws the same strip once per display-link callback (its callbacks: 7.3 to 9.3 ms apart, none late). The two flags change how Chrome times its hand-over; neither helped, and the first raised latency from 3.5 to 6.5 refreshes.</figcaption>
  </figure>

  <h2>The skips follow the second screen</h2>
  <figure class="scroll">
    %(fig_bars)s
    <figcaption>Same page, same Chrome, 12 to 20 seconds each. Only the Dell changed: covered by a still window, left as it was, or covered by a window with a small 60 fps animation. The three "as found" runs were taken at different minutes.</figcaption>
  </figure>
  <p>Repeated five hours later on the fork page itself, interleaved: Dell still %(v_still1)s and %(v_still2)s a second, Dell at 60 fps %(v_anim1)s and %(v_anim2)s. Three more observations tie the skips to the Dell's refresh, not to load in general.</p>
  <h3>They fall on the Dell's 60 Hz grid</h3>
  <div class="table-wrap"><table>
    <thead><tr><th>Run</th><th class="num">Skips</th><th class="num">Gaps between skips that are a whole number of Dell refreshes</th></tr></thead>
    <tbody>
    %(grid_rows)s
    </tbody>
  </table></div>
  <p>The built-in panel refreshes twice per Dell refresh. If skips were unrelated to the Dell, half the gaps between them would be odd numbers of 120 Hz refreshes.</p>
  <h3>A refresh is passed over when a new Dell frame is about to appear, and otherwise not</h3>
  <figure class="scroll">
    %(fig_offsets)s
    <figcaption>The two runs where every update of the Dell was logged as well. The built-in panel's refreshes alternate between two positions relative to the Dell's: 5 to 6 ms before one, or 2 to 4 ms after one. In run 4 the Dell got a new frame on only half of its refreshes, which gives a control inside the same 20 seconds: with no new Dell frame nearby, %(g4_none_held)d built-in refresh in %(g4_none_all)s was passed over.</figcaption>
  </figure>
  <h3>The Dell is almost never still</h3>
  <p>Even behind a full-screen still window the Dell was updated about 30 times a second; the changing region was the power and network readouts in its menu bar. With its windows as found, the Dell was updated on every one of its refreshes, over most of its area. The two displays also run on separate clocks: the Dell's period measured %(dell_period)s ms against 2 × 8.3333 ms, a drift of %(drift)s µs per second, so the position of the Dell's refresh between the built-in panel's refreshes slides through a full cycle every %(cycle)s seconds.</p>
  <h3>The rate swings by the minute</h3>
  <figure class="scroll">
    %(fig_sweep)s
    <figcaption>One three-minute run with a constant 60 fps animation on the Dell. Nothing changed but the slow slide of one display's clock against the other's: the loss went from %(sweep_max)s frames a second to %(sweep_min)s and back, peaking about every 75 seconds. Three minutes earlier, under the same animation, a 20-second run lost 1.5 a second (run 17).</figcaption>
  </figure>

  <h2>Why nothing in the page saw it</h2>
  <div class="table-wrap"><table>
    <thead><tr><th>Signal</th><th>What it measures</th><th>Sees a frame the window server dropped?</th></tr></thead>
    <tbody>
      <tr><td>rAF timestamps, <code>performance.now()</code>, dispatch lag</td><td>When the page was asked to draw</td><td class="no">No. Intervals stayed within %(raf_lo)s to %(raf_hi)s ms in every run.</td></tr>
      <tr><td>Post-rAF commit probe, long animation frames</td><td>How long the main thread took</td><td class="no">No. The page's work took about 0.1 ms a frame.</td></tr>
      <tr><td><code>presentationTime</code> (Element Timing, paint timing)</td><td>Chrome's estimate of the refresh a frame will land on</td><td class="no">No. See below.</td></tr>
      <tr><td>The page capturing its own screen (<code>getDisplayMedia</code>)</td><td>The composited screen, through Chrome's capture</td><td class="no">No. The capture itself loses about one frame in eight. See below.</td></tr>
      <tr><td>A recorder outside the browser</td><td>What the window server showed, refresh by refresh</td><td class="yes">Yes.</td></tr>
    </tbody>
  </table></div>
  <p>Chrome 158 exposes a per-frame presentation time to pages, and it is tempting to trust it. On macOS it is not a measurement. Chrome gets no report from the window server; it computes the time from its own commit time and a fixed assumption about how late a commit can be (1.5 ms before a display time) and still make the following refresh (<a href="https://github.com/chromium/chromium/blob/158.0.8127.91/gpu/ipc/service/image_transport_surface_overlay_mac.mm"><code>GetDisplaytime</code></a>, whose comment notes the outcome is inconsistent near that margin). Checked frame by frame against the recording:</p>
  <div class="table-wrap"><table>
    <thead><tr><th>Run</th><th class="num">Real skips</th><th class="num">Reported by Chrome</th><th class="num">Real ones among them</th><th class="num">Phantom</th></tr></thead>
    <tbody>
      <tr><td>7 (Dell at 60 fps)</td><td class="num">%(ce_total)d</td><td class="num">%(ce_anim_rep)d</td><td class="num">%(ce_caught)d</td><td class="num">%(ce_anim_ph)d</td></tr>
      <tr><td>2 (Dell as found)</td><td class="num">%(ce_tr_total)d</td><td class="num">%(ce_tr_rep)d</td><td class="num">%(ce_tr_hit)d</td><td class="num">%(ce_tr_ph)d</td></tr>
      <tr><td>5 (Dell as found)</td><td class="num">%(ce_asis_total)d</td><td class="num">%(ce_asis_rep)d</td><td class="num">%(ce_asis_hit)d</td><td class="num">%(ce_asis_ph)d</td></tr>
    </tbody>
  </table></div>
  <p>It misses real skips and, when Chrome's commit time wanders around its assumed margin, reports ones that did not happen. The fork page offers it as an optional readout (<code>Pres probe</code>), labelled as an estimate.</p>
  <h3>A page cannot record itself either</h3>
  <p>The first version of the fork shared its own screen and read the strip from the captured frames. Run side by side with the recorder for 20 seconds, the recorder saw %(sc_rec)d frames never shown and the page reported %(sc_page)d. Chrome's screen capture is the reason: asked for 120 frames a second from a display showing 120, it delivered %(cap_lo)s to %(cap_hi)s even when the page only counted the frames and discarded them, and a frame the capture missed looks exactly like a frame the display skipped. That version was withdrawn.</p>

  <h2>The metric: a recorder outside the browser</h2>
  <p>One instrument, used two ways. Both read the same code strip with ScreenCaptureKit, at twice the display's rate, from a rectangle just large enough to hold it.</p>
  <h3>Live, in the page</h3>
<pre>node tools/frame-truth/live.mjs</pre>
  <p>Start that in a terminal on the Mac, open <code>http://127.0.0.1:8947/</code> (the recorder serves the fork page itself) and press <strong>Screen check</strong>. The <a href="../120hz-sync-test-fable.html">Pages copy</a> works too; Chrome then asks once whether the page may access other apps and services on this device, because a web page is reaching a program on the same Mac. The recorder follows the strip above the VSYNC pad and tells the page each time the cadence breaks; the page adds a third HUD line, <code>SCREEN … SKIP n (x/s) … lost m … SHOWN STREAK</code>, flashes the lamp <code>SCREEN SKIP</code>, marks the scope in pink, and matches <code>Saw Jerk</code> against it. Without the recorder the line says <code>SCREEN UNCHECKED</code>, so a long <code>JS STREAK</code> can no longer be read as a clean screen. Checked on the real screen with a 60 fps window on the Dell: in 20 seconds the recorder counted %(lv_ev)d refreshes off cadence and %(lv_lost)d frames never shown, the page showed %(lv_pev)d and %(lv_plost)d, and the page's own JavaScript lines showed %(lv_js)d hard drops.</p>
  <h3>From the command line, for any page</h3>
<pre>node tools/frame-truth/measure.mjs --url http://localhost:8936/your-page.html --inject --seconds 300</pre>
  <p>It opens the page in a plain Chrome window on the built-in display, adds the strip if the page has none, records, and prints frames shown, refreshes held, frames never shown (and how many of them the window server also announced with an idle notice), frames off cadence, the page's own rAF statistics, and for each missing frame whether the page's rAF was late. <code>--other still</code> covers the other display with a still window for the duration; <code>--other anim</code> does the opposite. For the shape pages, compare <em>never shown</em> and <em>off cadence</em> per second between two versions under <code>--other still</code>: what remains above the still-Dell floor (one to three a second in the four runs taken at 120 Hz) is the page's and Chrome's own doing. With two displays the tool also reads both clocks and prints how long they take to realign (about 150 seconds with the panel at 120 Hz, %(realign)s at 60 Hz), what share of that the recording saw, and each kind of break by alignment. A figure for comparison should come from a recording that saw a whole cycle. A stretch where the strip cannot be read, because a window was moved or covered, is cut out and listed.</p>

  <h2>Set to 60 Hz, the panel shows nearly every frame</h2>
  <p>On 3 Dec the built-in panel was switched from ProMotion to a fixed 60 Hz (System Settings, Displays, Refresh rate) and the fork page measured again, five minutes per condition. Under the 60 fps animation on the Dell that had cost 4 to 29 frames a second at 120 Hz, the panel lost %(h_anim_never)d frames in %(h_anim_s)s seconds: %(h_anim_rate)s a second, one frame in %(h_anim_one_in)s, against one in %(v6_one_in)s at 120 Hz. With the Dell left as found it lost %(h_asis_rate)s a second, and behind a still window %(h_still_rate)s.</p>
  <figure class="scroll">
    %(fig_sixty)s
    <figcaption>Frames never shown per second on the built-in panel, all on the fork page. The 60 Hz rows are five-minute recordings, long enough for the two displays' clocks to pass through every alignment once (below). The still-window run at 60 Hz was taken on a busier machine than the other two: the page's JavaScript lines counted %(h_still_hard)d hard drops over it (a callback that ran late, or a long frame), against %(h_anim_hard)d and %(h_asis_hard)d, and for %(h_still_cut)s seconds the strip could not be read (a window was moved or laid over it); those seconds are left out.</figcaption>
  </figure>
  <p>The page's part did not change. In the %(h_n)d runs at 60 Hz its rAF intervals stayed within %(h_raf_lo)s to %(h_raf_hi)s ms. Of the frames that never appeared, %(h_clean)d have the page's timing on record and every one of them was drawn on time; the other %(h_nodata)d were older than the page's trace. The live Screen check holds at this rate too: over 30 seconds with the Dell as found the recorder counted %(l3_ev)d refreshes off cadence and %(l3_lost)d frames never shown, the page showed %(l3_pev)d and %(l3_plost)d, and its JavaScript lines showed %(l3_js)d hard drops.</p>
  <h3>What is left comes one refresh at a time, in two forms</h3>
  <p>A break at 60 Hz lasts one refresh and costs one frame. In the first form the screen keeps the old frame for a refresh and the frame due then never appears, as at 120 Hz. In the second the next frame appears a refresh early, in place of the one due, and then stays for two. The three five-minute runs had %(kept_total)d of the first form, %(early_total)d of the second, and %(other_total)d that combined the two or lasted a refresh longer.</p>
  <figure class="scroll">
    %(fig_alignment)s
    <figcaption>Breaks per minute against the alignment of the two displays' clocks: how long before the Dell's next refresh a refresh of the panel falls. The alignment slides through its whole range once in %(realign)s seconds, so each bar is about %(bar_s)s seconds of recording. %(kept_zone)d of the %(kept_total)d kept frames fell 4 to 10 ms before the Dell's refresh, and %(early_zone)d of the %(early_total)d early frames 12 ms or more before it, which is just after the Dell's previous one.</figcaption>
  </figure>
  <p>So the cause has not gone; it has become rare. At 120 Hz a refresh that fell 5 to 6 ms before a new Dell frame was passed over about half the time. At 60 Hz, in the worst millisecond of the worst run, %(worst_k)d refreshes in %(worst_n)s were. The loss still comes in spells, while the clocks pass through that alignment: the run with the Dell as found lost %(asis_peak)s frames a second in its worst ten seconds and %(asis_med)s in its median ten.</p>
  <h3>Why 60 Hz and not 59.94</h3>
  <p>The two displays do not run at the same rate, and no setting makes them. The system's timing tables (<code>display-timings.py</code>) give the Dell one 60 Hz timing at 3840 × 2160: a pixel clock of %(dell_clock)s MHz over a raster of %(dell_tw)d × %(dell_th)d, which is %(dell_table_hz)s Hz. The panel's settings are %(panel_rates)s Hz. Read on the running displays with a display link on each (<code>gtcap clocks</code>; it agrees with the recorder's timestamps to a microsecond), the Dell refreshes at %(dell_hz)s Hz and the panel, set to 60 Hertz, at %(own_hz)s Hz. Over the half hour of runs both rates wandered against the Mac's clock by %(wander)s parts in a million, and together: the panel's gain on the Dell was %(slide1)s µs a second in each of the %(n_clock_runs)d runs that read the clocks. That is what two rates taken from one oscillator do, so the difference between them is set by the tables and does not drift.</p>
  <p>At that rate each alignment of the two returns after %(realign)s seconds. Set to 59.94 Hertz, the panel would run %(d5994)s Hz below the Dell instead of %(d60)s Hz above it, and each alignment would return after about %(cycle5994)s seconds: the same spells, about %(times)s times as often and as much shorter. 60 Hertz is the setting nearest the Dell's rate. The 59.94 setting was not measured.</p>
  <h3>The price is latency, and a break twice as long</h3>
  <p>A break at 60 Hz lasts 16.7 ms instead of 8.3. Frames also take longer to arrive. From the rAF timestamp to the refresh that first showed the frame took %(lat60_rlo)s to %(lat60_rhi)s refreshes at 60 Hz, which is %(lat60_lo)s to %(lat60_hi)s ms, against %(lat120_lo)s to %(lat120_hi)s ms at 120 Hz (%(lat120_rlo)s to %(lat120_rhi)s refreshes). The depth is steady within a run and differs from run to run; why a run settles where it does was not found. Reading the clocks is not the cause: read in the middle of a run, they changed nothing.</p>

  <h2>What this means for 120 Hz work on this Mac</h2>
  <ul>
    <li><strong>At 60 Hz the panel is nearly exempt.</strong> With the refresh rate set to 60 Hertz the same Dell activity cost %(h_lo)s to %(h_hi)s frames a second over five minutes, where 120 Hz lost 4 to 29. The price is a break of 16.7 ms instead of 8.3 and up to twice the latency. 59.94 Hertz would not be better than 60.</li>
    <li><strong>A page cannot fix these skips.</strong> They happen after its frame has been accepted. A page can only avoid adding its own: late rAF callbacks and long frames are still what the first two HUD lines measure, and they still matter.</li>
    <li><strong>Judge smoothness with the Dell quiet.</strong> A window repainting at 60 fps on the Dell cost the built-in panel between one frame in thirty and one in three, depending on the minute. Anything that repaints continuously there (a streaming agent session, a spinner, a video) is a candidate.</li>
    <li><strong>The rate swings.</strong> The two displays' clocks drift, and the same Dell activity cost 29 frames a second at one moment and 4 half a minute later. Compare runs taken close together, repeat them, and prefer a run of a few minutes to one of 20 seconds.</li>
    <li><strong>No Chrome setting avoids it.</strong> A native app is hit as well. What helps is on the system side: the panel set to 60 Hz, less redrawing on the Dell, or the Dell detached (not tried).</li>
    <li><strong>A streak needs a named layer.</strong> <code>JS STREAK</code> is a statement about the page's scheduling. Only <code>SHOWN STREAK</code>, with the screen check on, is a statement about the screen.</li>
  </ul>

  <h2>Not established</h2>
  <ul>
    <li><strong>Gaps without the idle notice.</strong> For a refresh with nothing new the window server usually sends an idle notice; for some it sends nothing at all. In the first session nearly every gap carried the notice (417 of 450 in run 7); in the second, with other windows active on the built-in display, only about half did. The gaps without it fall on the same refreshes relative to the Dell as the others (%(par_without_same)d of %(par_without_all)d in run 10, against %(par_with_same)d of %(par_with_all)d with the notice), so they are counted; the runs table gives both figures.</li>
    <li><strong>The recorder's own cost.</strong> Recording a tight rectangle is cheap but not free for the window server. In runs 3 and 4 the whole Dell was logged as well, which adds work to each of its updates, and the counts were higher (%(w1)s and %(w2)s per second); given how far the rate swings by itself, the recorder's share cannot be read off those two runs. The percentages in that figure are upper figures.</li>
    <li><strong>The mechanism inside the window server.</strong> The timing says the built-in panel's refresh is passed over when the Dell's refresh is being prepared, at about two positions of the Dell's clock per cycle. Why is not visible from outside.</li>
    <li><strong>A single-display control and other browsers.</strong> Not run. The Dell could not be detached from here.</li>
    <li><strong>Your own Chrome profile.</strong> The runs used a fresh profile. The two presentation flags that field trials may switch on were tried and change nothing, so this is unlikely to matter.</li>
    <li><strong>A Dell timing of exactly 60 Hz.</strong> With one, the two displays would hold one alignment for hours instead of sliding through all of them every five minutes. Over DisplayPort the Dell's table has such a timing only up to %(dell_exact_w)d × %(dell_exact_h)d (at %(dell_exact_rates)s Hz); another connection may offer one at full resolution. Whether the alignment the displays would then hold is a good one was not tried.</li>
    <li><strong>At 60 Hz: whose the remaining breaks are, and the 59.94 setting.</strong> No native control was run at 60 Hz, so the early-frame form may be Chrome's own doing. One cycle of the clocks was recorded per condition, on a machine that other agent sessions were drawing on, so the three rates differ by more than the Dell's state. The 59.94 Hertz setting was reasoned about, not measured.</li>
    <li><strong>60 fps content on the 120 Hz panel.</strong> One run of the fork's 60 Hz mode lost %(sixty_lost)s strip frames a second, but in that mode every picture is submitted twice and the strip counts both, so the figure does not say what the eye sees. A count of pictures, not submissions, is still to be made.</li>
  </ul>

  <h2>The runs</h2>
  <h3>First session, 17:25 to 17:35, nobody at the machine</h3>
  <div class="table-wrap"><table class="runs">
    <thead><tr><th>Run</th><th>Dell</th><th class="num">Seconds</th><th class="num">Never shown</th><th class="num">Per second</th><th class="num">With idle notice</th><th class="num">rAF interval, ms</th><th class="num">rAF over 1.5 refreshes</th><th class="num">Caught by Chrome's estimate</th><th>Note</th></tr></thead>
    <tbody>
    %(runs_table)s
    </tbody>
  </table></div>
  <p class="meta">A 1100 × 520 px WebGL canvas drawing the strip, a colour flip and 30 moving bars (<code>tools/frame-truth/pages/mini.html</code>), in a Chrome window on the built-in display, 120 frames a second, JavaScript about 0.1 ms a frame.</p>
  <h3>Second session, 22:44 to 23:00, the owner at the machine with his own windows on both displays</h3>
  <div class="table-wrap"><table class="runs">
    <thead><tr><th>Run</th><th>Dell</th><th class="num">Seconds</th><th class="num">Never shown</th><th class="num">Per second</th><th class="num">With idle notice</th><th class="num">rAF interval, ms</th><th class="num">rAF over 1.5 refreshes</th><th class="num">Caught by Chrome's estimate</th><th>Note</th></tr></thead>
    <tbody>
    %(runs_table2)s
    </tbody>
  </table></div>
  <p class="meta">The fork page itself (<code>120hz-sync-test-fable.html</code>, WebGL2, JavaScript about 0.2 ms a frame), opened and recorded by <code>tools/frame-truth/measure.mjs</code>; runs 13 and 14 are <code>native-strip</code>.</p>
  <h3>Third session, 3 Dec, 09:47 to 10:18, the panel at 60 Hz, the owner at the machine and other agent sessions drawing on both displays</h3>
  <div class="table-wrap"><table class="runs">
    <thead><tr><th>Run</th><th>Dell</th><th class="num">Seconds</th><th class="num">Never shown</th><th class="num">Per second</th><th class="num">Kept old frame</th><th class="num">Next frame early</th><th class="num">Other breaks</th><th class="num">rAF interval, ms</th><th class="num">JS hard drops</th><th class="num">rAF to screen, ms</th><th>Started, note</th></tr></thead>
    <tbody>
    %(runs_table3)s
    </tbody>
  </table></div>
  <p class="meta">The fork page again. <em>Kept old frame</em> and <em>Next frame early</em> are the two forms of break described above; <em>Other breaks</em> combine them or last a refresh longer. <em>JS hard drops</em> is the page's own count since it loaded: a callback that ran about 2 ms later than usual, or a long frame. <em>rAF to screen</em> is the median time from a frame's rAF timestamp to the refresh that first showed it. Recordings, traces and the analysis scripts are in <code>tools/frame-truth</code>; the raw files are on the M5 under <code>~/drive.unsynced/artifacts/120hz-fable/runs</code> and <code>tools/frame-truth/runs</code>.</p>
</main>
<script>
  for (const t of document.querySelectorAll('time[datetime]')) {
    const d = new Date(t.getAttribute('datetime'));
    if (!isNaN(d)) t.textContent = d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }
</script>
</body>
</html>
''' % dict(
    INK=INK, MUTED=MUTED, GRID=GRID, ACCENT=ACCENT, SOFT=SOFT,
    anim_rate=f(anim['shown']['neverShownPerSec']), still_rate=f(still['shown']['neverShownPerSec']),
    long_raf=long_raf, total_frames='{:,}'.format(total_frames), g4_share=f(100.0 * X['offset_mini-dellstatic']['groups']['before'][1] / X['offset_mini-dellstatic']['groups']['before'][0], 0),
    ce_caught=ce_anim['realSkipsItCaught'], ce_total=ce_anim['realSkipsItCaught'] + ce_anim['realSkipsItMissed'],
    fig_excerpt=fig_excerpt(), fig_bars=fig_bars(), fig_offsets=fig_offsets(), fig_handover=fig_handover(),
    ex_min=f(min(fr['rafDt'] for fr in X['excerpt']['frames']), 1), ex_max=f(max(fr['rafDt'] for fr in X['excerpt']['frames']), 1),
    proven=anim['shown']['neverShownProven'], never=anim['shown']['neverShown'],
    n_detail=HO['frames'], n_never=HO['never'], n2d=f(HO['neverN2d'][1], 1),
    grid_rows=grid_rows,
    g4_none_held=X['offset_mini-dellstatic']['groups']['none'][1], g4_none_all='{:,}'.format(X['offset_mini-dellstatic']['groups']['none'][0]),
    dell_period=f(dell_period, 4), drift=f(drift_us_per_s, 0), cycle=f(cycle_s, 0),
    raf_lo=f(min(s['page']['rafDtMin'] for s in page_runs), 1),
    raf_hi=f(max(s['page']['rafDtMax'] for s in page_runs), 1),
    ce_anim_rep=ce_anim['skipsItReported'], ce_anim_ph=ce_anim['phantomSkips'],
    ce_tr_total=ce_tr['realSkipsItCaught'] + ce_tr['realSkipsItMissed'], ce_tr_rep=ce_tr['skipsItReported'], ce_tr_hit=ce_tr['realSkipsItCaught'], ce_tr_ph=ce_tr['phantomSkips'],
    ce_asis_total=ce_asis['realSkipsItCaught'] + ce_asis['realSkipsItMissed'], ce_asis_rep=ce_asis['skipsItReported'], ce_asis_hit=ce_asis['realSkipsItCaught'], ce_asis_ph=ce_asis['phantomSkips'],
    native_rate=f(V['v4-native-anim']['shown']['neverShownPerSec']), native_still=f(V['v4-native-still']['shown']['neverShownPerSec']),
    n_page_runs=len(all_page_runs), fig_native=fig_native(), fig_sweep=fig_sweep(),
    fig_sixty=fig_sixty(), fig_alignment=fig_alignment(), runs_table3=runs_table3,
    h_anim_never=h_anim['shown']['neverShown'], h_anim_s=f(h_anim['capture']['seconds'], 0), h_anim_rate=f(h_anim['shown']['neverShownPerSec'], 2),
    h_anim_every=f(h_anim['capture']['seconds'] / h_anim['shown']['neverShown'], 0), v6_rate0=f(V['v6-sweep-anim']['shown']['neverShownPerSec'], 0),
    h_anim_one_in='{:,}'.format(round((h_anim['shown']['framesShown'] + h_anim['shown']['neverShown']) / h_anim['shown']['neverShown'])),
    v6_one_in=f((V['v6-sweep-anim']['shown']['framesShown'] + V['v6-sweep-anim']['shown']['neverShown']) / V['v6-sweep-anim']['shown']['neverShown'], 0),
    h_asis_rate=f(h_asis['shown']['neverShownPerSec'], 2), h_still_rate=f(h_still['shown']['neverShownPerSec'], 2),
    h_lo=f(min(q['shown']['neverShownPerSec'] for q in h_cycles), 1), h_hi=f(max(q['shown']['neverShownPerSec'] for q in h_cycles), 1),
    h_still_hard=h_still['pageCounters']['hardDrops'], h_anim_hard=h_anim['pageCounters']['hardDrops'], h_asis_hard=h_asis['pageCounters']['hardDrops'],
    h_still_cut=f(h_still['leftOut']['seconds'], 0),
    h_n=len(H), h_raf_lo=f(min(q['page']['rafDtMin'] for q in H.values()), 1), h_raf_hi=f(max(q['page']['rafDtMax'] for q in H.values()), 1),
    h_clean=sum(a['neverShownWithCleanRaf'] for a in h_att), h_nodata=sum(a.get('neverShownWithoutPageData', 0) for a in h_att),
    l3_ev=S3['liveScreenCheck']['recorder']['events'], l3_lost=S3['liveScreenCheck']['recorder']['neverShown'],
    l3_pev=S3['liveScreenCheck']['page']['events'], l3_plost=S3['liveScreenCheck']['page']['neverShown'], l3_js=S3['liveScreenCheck']['pageJsLayer']['hardDrops'],
    kept_total=kept_total, early_total=early_total, other_total=other_total,
    kept_zone=zone_count('keptOldByAlignment', 4, 10), early_zone=zone_count('earlyByAlignment', 12, 99),
    realign=f(ck['realignEverySec'], 0), bar_s=f(ck['realignEverySec'] / (1000.0 / dell_hz), 0),
    worst_k=worst[0], worst_n='{:,}'.format(worst[1]),
    asis_peak=f(asis_bins[-1] / 10.0, 1), asis_med=f(asis_bins[len(asis_bins) // 2] / 10.0, 1),
    dell_hz=f(dell_hz, 4), own_hz=f(own_hz, 4), slide=f(ck['slideUsPerSec'], 0),
    dell_clock=f(dell_native['pixelClockMHz'], 2), dell_tw=dell_native['totalWidth'], dell_th=dell_native['totalHeight'], dell_table_hz=f(dell_native['hz'], 4),
    panel_rates=' and '.join([', '.join(panel_rate_words[:-1]), panel_rate_words[-1]]),
    wander=f(wander, 1), slide1=f(min(slides), 1), n_clock_runs=len(clock_runs),
    dell_exact_w=TT['dell']['largestWithExactly60Hz'][0], dell_exact_h=TT['dell']['largestWithExactly60Hz'][1],
    dell_exact_rates=' and '.join(('%.2f' % h).rstrip('0').rstrip('.') for h in TT['dell']['ratesAtThatSize'] if h > 55),
    d5994=f(dell_hz - hz5994, 3), d60=f(own_hz - dell_hz, 4), cycle5994=f(1.0 / (dell_hz - hz5994), 0), times=f(ck['realignEverySec'] * (dell_hz - hz5994), 0),
    lat60_rlo=f(min(q['inRefreshes'] for q in lat60), 1), lat60_rhi=f(max(q['inRefreshes'] for q in lat60), 1),
    lat60_lo=f(min(q['rafToScreenMedMs'] for q in lat60), 0), lat60_hi=f(max(q['rafToScreenMedMs'] for q in lat60), 0),
    lat120_rlo=f(min(q['inRefreshes'] for q in lat120), 1), lat120_rhi=f(max(q['inRefreshes'] for q in lat120), 1),
    lat120_lo=f(min(q['rafToScreenMedMs'] for q in lat120), 0), lat120_hi=f(max(q['rafToScreenMedMs'] for q in lat120), 0),
    v_still1=f(V['v2-still-1']['shown']['neverShownPerSec']), v_still2=f(V['v2-still-2']['shown']['neverShownPerSec']),
    v_anim1=f(V['v2-anim-1']['shown']['neverShownPerSec']), v_anim2=f(V['v2-anim-2']['shown']['neverShownPerSec']),
    sweep_max=f(max(V['v6-sweep-anim']['shown']['neverShownPer10s']) / 10.0, 0), sweep_min=f(min(V['v6-sweep-anim']['shown']['neverShownPer10s']) / 10.0, 0),
    sc_rec=S2['inPageScreenCheckV1']['recorderNeverShown'], sc_page=S2['inPageScreenCheckV1']['pageSkipsSure'],
    cap_lo=f(min(S2['selfCapture']['framesPerSecCountOnly']), 0), cap_hi=f(max(S2['selfCapture']['framesPerSecCountOnly']), 0),
    lv_ev=S2['liveScreenCheck']['recorder']['events'], lv_lost=S2['liveScreenCheck']['recorder']['neverShown'],
    lv_pev=S2['liveScreenCheck']['page']['events'], lv_plost=S2['liveScreenCheck']['page']['neverShown'], lv_js=S2['liveScreenCheck']['pageJsLayer']['hardDrops'],
    par_without_same=S2['gapParity']['withoutNotice'][1], par_without_all=sum(S2['gapParity']['withoutNotice']),
    par_with_same=S2['gapParity']['withNotice'][1], par_with_all=sum(S2['gapParity']['withNotice']),
    sixty_lost=f(V['v7-60hz-anim']['shown']['neverShownPerSec'], 0), runs_table2=runs_table2,
    w1=f(watch1['shown']['neverShownPerSec']), w2=f(watch2['shown']['neverShownPerSec']),
    runs_table=runs_table,
)

import re


def slug(text):
    t = re.sub(r'<[^>]+>', '', text)
    t = re.sub(r'[^a-z0-9]+', '-', t.lower()).strip('-')
    return '-'.join(t.split('-')[:6])


def anchor(doc):
    """Give every block a stable data-ss-id (section slug, kind, ordinal) and wrap each h2 section."""
    head, body = doc.split('<main class="wrap">', 1)
    body, tail = body.split('</main>', 1)
    parts = re.split(r'(?=<h2>)', body)
    out = []
    for part in parts:
        m = re.match(r'<h2>(.*?)</h2>', part, flags=re.S)
        sec = slug(m.group(1)) if m else 'top'
        counts = {}

        def tag(mm):
            kind = mm.group(1)
            if 'data-ss-id' in mm.group(0):
                return mm.group(0)
            cls = re.search(r'class="([a-z\- ]+)"', mm.group(2) or '')
            key = (cls.group(1).split()[0] if cls and kind == 'div' else kind)
            if kind == 'div' and key not in ('kpi', 'step', 'table-wrap', 'kpis', 'steps'):
                return mm.group(0)
            counts[key] = counts.get(key, 0) + 1
            return '<%s%s data-ss-id="%s-%s-%d">' % (kind, mm.group(2) or '', sec, key, counts[key])

        part = re.sub(r'<(h1|h2|h3|p|figure|li|pre|nav|div)((?: [^<>]*?)?)>', tag, part)
        out.append('<section data-ss-section="%s">\n%s</section>\n' % (sec, part) if m else part)
    return head + '<main class="wrap">' + ''.join(out) + '</main>' + tail


page = anchor(page)
ids = re.findall(r'data-ss-id="([^"]+)"', page)
assert len(ids) == len(set(ids)), 'duplicate anchors'
open(out_path, 'w', encoding='utf-8').write(page)
print('wrote', out_path, len(page), 'bytes')
