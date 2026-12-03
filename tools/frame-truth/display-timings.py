#!/usr/bin/env python3
"""display-timings.py: the refresh rate each display mode is specified to run at.

System Settings shows "60 Hertz" for modes that differ by parts in ten thousand, and two displays
whose rates differ slide past each other all the time (see the report). This prints each attached
display's timing table as the system holds it in the I/O registry: raster, pixel clock and the
refresh rate to five decimals. Read-only; it changes nothing.

  python3 tools/frame-truth/display-timings.py            # modes of 45 Hz and above
  python3 tools/frame-truth/display-timings.py --all      # every timing
  python3 tools/frame-truth/display-timings.py --json

Compare with the rates measured on the running displays: tools/frame-truth/gtcap clocks
"""
import json
import re
import subprocess
import sys


def to_json(s):
    """One ioreg property value ({"k"=v,...}, (a,b), Yes/No, <hex>) as JSON text."""
    s = re.sub(r'<([0-9a-fA-F]*)>', lambda m: '"hex:%s"' % m.group(1), s)
    out, i, n = [], 0, len(s)
    while i < n:
        c = s[i]
        if c == '"':
            j = i + 1
            while s[j] != '"':
                j += 2 if s[j] == '\\' else 1
            out.append(s[i:j + 1])
            i = j + 1
            continue
        out.append({'(': '[', ')': ']', '=': ':'}.get(c, c))
        i += 1
    return re.sub(r'\bNo\b', 'false', re.sub(r'\bYes\b', 'true', ''.join(out)))


def displays():
    lines = subprocess.run(['ioreg', '-lw0'], capture_output=True, text=True).stdout.split('\n')
    found = []
    for k, line in enumerate(lines):
        if '"TimingElements" = ' not in line:
            continue
        els = json.loads(to_json(line.split('"TimingElements" = ', 1)[1]))
        # the other properties of the same registry entry: the lines between its braces
        bare = lambda l: l.replace('|', ' ').strip()
        a = k
        while a > 0 and bare(lines[a]) != '{':
            a -= 1
        b = k
        while b < len(lines) - 1 and bare(lines[b]) != '}':
            b += 1
        block = '\n'.join(lines[a:b + 1])
        m = re.search(r'"ProductName"="([^"]*)"', block)
        name = m.group(1) if m else None
        m = re.search(r'"Transport" = \{[^}]*"Downstream"="([^"]*)"', block)
        transport = m.group(1) if m else None
        external = '"external" = Yes' in block
        modes, seen = [], set()
        for e in els:
            h, v = e['HorizontalAttributes'], e['VerticalAttributes']
            hz = v['PreciseSyncRate'] / 65536.0                    # 16.16 fixed point
            line_khz = h['PreciseSyncRate'] / 65536.0
            key = (h['Active'], v['Active'], h['Total'], v['Total'], round(hz, 5))
            if key in seen or e.get('IsVirtual'):
                continue
            seen.add(key)
            modes.append({'id': e['ID'], 'width': h['Active'], 'height': v['Active'], 'totalWidth': h['Total'], 'totalHeight': v['Total'],
                          'hz': round(hz, 5), 'pixelClockMHz': round(line_khz * h['Total'] / 1000.0, 3) if line_khz else None,
                          'preferred': bool(e.get('IsPreferred'))})
        modes.sort(key=lambda m: (-m['width'] * m['height'], -m['hz']))
        found.append({'name': name or ('display' if external else 'built-in panel'), 'builtin': not external, 'transport': transport, 'modes': modes})
    return found


if __name__ == '__main__':
    d = displays()
    if '--json' in sys.argv:
        print(json.dumps(d))
        sys.exit(0)
    if not d:
        print('no timing tables found in the I/O registry')
    for disp in d:
        print('%s%s' % (disp['name'], ' (%s)' % disp['transport'] if disp['transport'] else ''))
        for m in disp['modes']:
            if m['hz'] < 45 and '--all' not in sys.argv:
                continue
            print('  %4d x %-4d  %9.5f Hz   raster %d x %d%s%s' % (
                m['width'], m['height'], m['hz'], m['totalWidth'], m['totalHeight'],
                ', pixel clock %.3f MHz' % m['pixelClockMHz'] if m['pixelClockMHz'] else '', '   preferred' if m['preferred'] else ''))
