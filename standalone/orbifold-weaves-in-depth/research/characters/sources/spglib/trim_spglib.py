"""trim_spglib.py -- the layer-group part of spglib's src/spg_database.c, small enough to keep beside the study.

    python3 -I trim_spglib.py <path to the full spg_database.c>      writes spg_layers.c next to this script

spglib keeps the operations of the 230 space groups and of the 80 layer groups in one array, symmetry_operations[],
and the layer groups' operations come after those of the space groups (entries 7389 to 8146 of the copy used).
../../planegroups.py reads three arrays: symmetry_operations[], layer_group_types[] and
layer_symmetry_operation_index[][2]. This script copies the last two verbatim and writes symmetry_operations[] with
every entry that no layer group uses replaced by 0, so that every index into it is unchanged. The licence header is
kept. Nothing else is altered; the script asserts that the layer groups' entries are copied exactly.

The full file used (680,684 bytes) came from github.com/spglib/spglib, branch develop, on Thu 3 Dec 2026 (the
characters research step; no commit hash was recorded). Its SHA-256 is printed and written into the output.
"""
import hashlib
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))


def array_body(src, pattern):
    m = re.search(pattern, src, re.S)
    if not m:
        raise SystemExit('not found: ' + pattern)
    return m


def main():
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    path = sys.argv[1]
    raw = open(path, 'rb').read()
    src = raw.decode('utf-8')
    sha = hashlib.sha256(raw).hexdigest()
    header = src[:src.index('#include')].rstrip() + '\n'

    ops = array_body(src, r'static\s+int\s+const\s+symmetry_operations\[\]\s*=\s*\{(.*?)\n\};')
    types = array_body(src, r'static\s+SpacegroupType\s+const\s+layer_group_types\[\]\s*=\s*\{(.*?)\n\};')
    index = array_body(src, r'static\s+int\s+const\s+layer_symmetry_operation_index\[\]\[2\]\s*=\s*\{(.*?)\n\};')

    # the entries of symmetry_operations[]: one per line, "value, /* comment */"
    lines = ops.group(1).strip('\n').split('\n')
    values, comments_before = [], {}           # comments_before[k]: comment-only lines just before entry k
    for ln in lines:
        body = re.sub(r'/\*.*?\*/', '', ln).strip()
        nums = re.findall(r'-?\d+', body)
        if not nums and not body:
            comments_before.setdefault(len(values), []).append(ln)
            continue
        if len(nums) != 1:
            raise SystemExit('unexpected line in symmetry_operations: ' + ln)
        values.append((int(nums[0]), ln))
    pairs = [(int(a), int(b)) for a, b in re.findall(r'\{\s*(\d+)\s*,\s*(\d+)\s*\}', re.sub(r'/\*.*?\*/', '', index.group(1), flags=re.S))]
    used = set()
    for n, start in pairs[1:]:
        used.update(range(start, start + n))
    first, last = min(used), max(used)
    if last != len(values) - 1:
        raise SystemExit('the layer groups are not at the end of symmetry_operations[]')

    out = [header, '/* Trimmed copy written by trim_spglib.py (orbifold-weaves-in-depth/research/characters).',
           f'   Source: spglib src/spg_database.c, {len(raw)} bytes, SHA-256 {sha}.',
           f'   symmetry_operations[]: entries 0..{first - 1} (space groups, unused by the layer groups) are written as 0;',
           f'   entries {first}..{last} (the layer groups) and the two layer-group arrays below are verbatim. */', '',
           'static int const symmetry_operations[] = {']
    zeros = ['0'] * first
    for k in range(0, len(zeros), 32):
        out.append('    ' + ', '.join(zeros[k:k + 32]) + ',')
    for k in range(first, last + 1):
        out.extend(comments_before.get(k, []))
        out.append(values[k][1])
    out.append('};')
    out.append('')
    out.append(types.group(0))
    out.append('')
    out.append(index.group(0))
    out.append('')
    text = '\n'.join(out)

    # check: the trimmed array reads back to the same integers wherever a layer group looks
    m = re.search(r'static\s+int\s+const\s+symmetry_operations\[\]\s*=\s*\{(.*?)\};', text, re.S)
    enc = [int(x) for x in re.findall(r'-?\d+', re.sub(r'/\*.*?\*/', '', m.group(1), flags=re.S))]
    assert len(enc) == len(values), (len(enc), len(values))
    assert all(enc[k] == values[k][0] for k in used), 'a layer-group entry changed'
    dst = os.path.join(HERE, 'spg_layers.c')
    with open(dst, 'w', encoding='utf-8') as fh:
        fh.write(text)
    print(f'source {path}: {len(raw)} bytes, sha256 {sha}')
    print(f'layer groups use entries {first}..{last} ({len(used)} operations, {len(pairs) - 1} settings)')
    print(f'wrote {dst}: {len(text.encode())} bytes')


if __name__ == '__main__':
    main()
