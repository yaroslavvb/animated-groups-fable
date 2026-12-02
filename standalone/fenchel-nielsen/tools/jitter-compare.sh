#!/bin/bash
# The 120 Hz check on the mini, several rounds for each of several builds in turn, with every case's numbers side by
# side. One round says little: the timers there make a long gap or two by chance, and the check allows one.
# usage: tools/jitter-compare.sh <rounds> <label>=<site-dir> [<label>=<site-dir> ...]
#   e.g.   tools/jitter-compare.sh 4 main=/path/to/main/site mine=site
set -u
here=$(cd "$(dirname "$0")" && pwd)
rounds=${1:?rounds}; shift
out=$(mktemp "${TMPDIR:-/tmp}/fn-jitter-compare.XXXXXX")
for r in $(seq 1 "$rounds"); do
  for pair in "$@"; do
    label=${pair%%=*}; site=${pair#*=}
    echo "=== $label round $r" >> "$out"
    bash "$here/jitter-on-mini.sh" "$label" "$site" >> "$out" 2>&1
  done
done
python3 - "$out" <<'PY'
import re, sys, collections
rows = collections.OrderedDict(); label = None; other = collections.OrderedDict()
for line in open(sys.argv[1]):
    m = re.match(r'=== (\S+) round', line)
    if m: label = m.group(1); continue
    m = re.match(r'(ok  |FAIL) (\d+)\. (.*?) \| fr=\d+ drops=(\d+) dt50/95/max=([\d.]+)/([\d.]+)/([\d.]+)ms js50/95=([\d.]+)/([\d.]+)ms gbr=(\d+)', line)
    if m:
        key = m.group(2) + '. ' + m.group(3)
        rows.setdefault(key, collections.OrderedDict()).setdefault(label, []).append((m.group(1).strip(), int(m.group(4)), float(m.group(7)), float(m.group(9)), int(m.group(10))))
        continue
    m = re.match(r'(ok  |FAIL) (.*?) \|', line)
    if m: other.setdefault(m.group(2), collections.OrderedDict()).setdefault(label, []).append(m.group(1).strip())
for key, by in rows.items():
    print(key)
    for label, runs in by.items():
        print('   %-8s drops %s | max gap %s | js95 %s | gbr %s | %s' % (label, ' '.join(str(x[1]) for x in runs), ' '.join('%.1f' % x[2] for x in runs), ' '.join('%.1f' % x[3] for x in runs), ' '.join(str(x[4]) for x in runs), ' '.join(x[0] for x in runs)))
for key, by in other.items():
    print(key)
    for label, runs in by.items():
        print('   %-8s %s' % (label, ' '.join(runs)))
PY
echo "(every line of every round: $out)"
