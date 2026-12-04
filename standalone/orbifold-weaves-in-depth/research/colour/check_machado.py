# check_machado.py — are palette.py's three colour-vision matrices those of Machado, Oliveira and Fernandes (2009) at
# severity 1.0, entry for entry, in order and sign? Reads the authors' page as fetched by check_sources.sh
# (logs/sources/machado.html) and palette.py's own CVD table.
#   python3 -I check_machado.py > logs/machado_check.log
import re, html, os, ast
HERE = os.path.dirname(os.path.abspath(__file__))
page = open(os.path.join(HERE, 'logs', 'sources', 'machado.html'), encoding='latin-1').read()
vals = [float(x) for x in re.findall(r'-?\d+\.\d{6}', html.unescape(re.sub(r'<[^>]+>', ' ', page)))]
print(len(vals), 'six-decimal numbers on the page (11 severities x 3 kinds x 9 entries = 297)')
src = open(os.path.join(HERE, 'palette.py')).read()
table = ast.literal_eval(re.search(r'CVD = (\{.*?\]\]\})', src, re.S).group(1))
ok = True
for kind in ('protan', 'deutan', 'tritan'):
    w = [x for row in table[kind] for x in row]
    hit = [i for i in range(len(vals) - 8) if all(abs(vals[i + j] - w[j]) < 5e-7 for j in range(9))]
    ok = ok and bool(hit)
    print(f'{kind}: palette.py\'s nine entries stand on the page as one run, in this order and with these signs: {bool(hit)} (at number {hit[0] if hit else None} of {len(vals)}; the last 27 are severity 1.0)')
print('all three match:', ok)
