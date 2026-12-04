#!/usr/bin/env python3
"""wide-tally.py -- the wide-range runs (data/wide-<sig>.jsonl, written by wide.mjs) counted by what is in sight.

   python3 -I wide-tally.py > data/wide-tally.txt

For each surface: the states with a whole search, grouped by the number of classes in sight, the crossing places per
fundamental domain by the number of lines through, and where those places are (hidden centre, cone point, neither);
then the states where nothing was tested, by the number of classes in the first picture.
"""
import collections, json, os

# (copy in research/: the states written by wide.mjs are read from $HS_JSON_DIR, default data/json)
D = os.environ.get('HS_JSON_DIR') or os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data', 'json')
for sig in ('3333', '2233', '3344', 'o3', 'o33', 'oo', '2345', '22222', '2223', 'o2222'):
    rows = [json.loads(l) for l in open(os.path.join(D, 'wide-%s.jsonl' % sig)) if l.strip()]
    done = [r for r in rows if 'index' in r]
    whole = [r for r in done if not r['capped']]
    capped = [r for r in done if r['capped']]
    print('%s: %d states drawn; whole search at %d; capped at %d; nothing tested at %d; errors %d'
          % (sig, len(rows), len(whole), len(capped), len([r for r in rows if r.get('note')]), len([r for r in rows if r.get('error')])))
    c = collections.Counter()
    for r in whole:
        c[(r['classes'], json.dumps(r['perFD'], sort_keys=True), json.dumps(r['at'], sort_keys=True), json.dumps(r['multipleAt'], sort_keys=True))] += 1
    for k, v in sorted(c.items()):
        print('   classes %d  places by lines through %s  at %s  with 3 lines or more at %s : %d states' % (k + (v,)))
    if whole:
        print('   index %s; hidden half-turn centres %s; every class to itself %s; cone points kept %s; other hidden turns %s'
              % (dict(collections.Counter(r['index'] for r in whole)), dict(collections.Counter(r['hidden'] for r in whole)),
                 dict(collections.Counter(r['sameClass'] for r in whole)), dict(collections.Counter(r['cones'] for r in whole)),
                 dict(collections.Counter(json.dumps(r['otherTurns']) for r in whole))))
    if capped:
        print('   capped: index at least %s; centres listed %s; classes in sight %s'
              % (dict(collections.Counter(r['index'] for r in capped)), dict(collections.Counter(r['hidden'] for r in capped)),
                 dict(sorted(collections.Counter(r['classes'] for r in capped).items()))))
    notes = collections.Counter()
    for r in rows:
        if r.get('note'):
            n = r.get('classes')
            notes[(r['note'], len(n) if isinstance(n, list) else n)] += 1
    for (note, n), v in sorted(notes.items(), key=lambda kv: (kv[0][0], kv[0][1] if kv[0][1] is not None else -1)):
        print('   %s, %s classes in the first picture: %d states' % (note, n, v))
