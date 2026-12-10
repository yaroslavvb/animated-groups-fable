import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  parseCosets,
  applyWord,
  placementClasses,
  classifyColorGroup,
  analyzeGenerators,
  isSubgroupContained,
  buildLattice,
  catalogEntryUrl,
} from '../src/math.js';
import { buildGroupGeometry, evalRelatorWord } from '../src/tiling.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'catalog-data.json'), 'utf8'));

test('catalog loaded 61 groups and 809 subgroups', () => {
  assert.equal(catalog.groups.length, 61);
  const totalSubs = catalog.groups.reduce((s, g) => s + g.subs.length, 0);
  assert.equal(totalSubs, 809);
});

test('all 809 subgroups have valid bijections, satisfy 100% of relators, and match placement count', () => {
  for (const g of catalog.groups) {
    const rels = g.rels.split(',').map((s) => s.trim()).filter(Boolean);
    for (const s of g.subs) {
      const genPerms = parseCosets(s.cosets, g.gens);
      // Bijective permutations of 0..n-1
      for (const ch of g.gens) {
        const p = genPerms[ch];
        assert.equal(p.length, s.n, `${s.name} gen ${ch} length`);
        assert.equal(new Set(p).size, s.n, `${s.name} gen ${ch} bijection`);
      }

      // Check every relator under left-to-right action
      const invPerms = {};
      for (const ch of g.gens) {
        const p = genPerms[ch];
        const inv = new Array(s.n);
        for (let i = 0; i < s.n; i++) inv[p[i]] = i;
        invPerms[ch.toUpperCase()] = inv;
      }
      const expand = (expr) => {
        let clean = expr.replace(/\s+/g, '');
        let m;
        if ((m = /^\(([^)]+)\)\^(\d+)$/.exec(clean))) {
          const inner = expand(m[1]);
          let out = [];
          for (let i = 0; i < Number(m[2]); i++) out = out.concat(inner);
          return out;
        }
        if (clean.startsWith('(') && clean.endsWith(')')) clean = clean.slice(1, -1);
        if ((m = /^([a-zA-Z])\^(\d+)$/.exec(clean))) {
          return new Array(Number(m[2])).fill(m[1]);
        }
        return clean.split('*').filter(Boolean);
      };
      for (const r of rels) {
        const letters = expand(r);
        for (let b = 0; b < s.n; b++) {
          let cur = b;
          for (const ch of letters) {
            const p = ch === ch.toLowerCase() ? genPerms[ch] : invPerms[ch];
            cur = p[cur];
          }
          assert.equal(cur, b, `${s.name} failed relator ${r} on bead ${b}`);
        }
      }

      // Exact placement classes count
      const cls = placementClasses(s.cosets, s.n);
      assert.equal(cls.length, s.k, `${s.name} placementClasses length vs k`);
    }
  }
});

test('classifyColorGroup reproduces exact wp affine totals (269 = 84 + 39 + 15 + 131)', () => {
  const buckets = { cyclic: 0, abelian: 0, 'normal-nonabelian': 0, 'non-normal': 0 };
  for (const g of catalog.groups.filter((x) => x.fam === 'wp')) {
    const seen = new Set();
    for (const s of g.subs) {
      const aff = s.aff || s.name;
      if (seen.has(aff)) continue;
      seen.add(aff);
      const genPerms = parseCosets(s.cosets, g.gens);
      const info = classifyColorGroup(genPerms, s.n);
      buckets[info.bucket]++;
      assert.equal(info.normal, s.normal, `${s.name} normality`);
    }
  }
  assert.deepEqual(buckets, {
    cyclic: 84,
    abelian: 39,
    'normal-nonabelian': 15,
    'non-normal': 131,
  });
});

test('*238/*248[3] placements .1, .2, .3 produce exact corner color rings', () => {
  const g = catalog.groups.find((x) => x.name === '*238');
  const s = g.subs.find((x) => x.name === '*238/*248[3]');
  const gp = parseCosets(s.cosets, g.gens);

  const ring = (bead, g1, g2, m) => {
    let w = '';
    const out = [applyWord(w, bead, gp)];
    for (let k = 0; k < 2 * m - 1; k++) {
      w = (k % 2 === 0 ? g1 : g2) + w;
      out.push(applyWord(w, bead, gp));
    }
    return out;
  };

  // .1 (bead 0): monochromatic 2-corner (4 tiles), alternating 8-corner
  assert.deepEqual(ring(0, 'a', 'b', 2), [0, 0, 0, 0]);
  // .2 (bead 1): 3-corner splits into all 3 colors
  assert.deepEqual(ring(1, 'c', 'a', 3), [1, 0, 2, 1, 0, 2]);
  // .3 (bead 2): monochromatic 8-corner (16 tiles)
  assert.deepEqual(ring(2, 'b', 'c', 8), new Array(16).fill(2));
});

test('all 61 group geometric realizations satisfy 100% of relators to < 1e-5', () => {
  for (const g of catalog.groups) {
    const geom = buildGroupGeometry(g);
    if (geom.kind === 'euclidean') {
      assert.ok(geom.domain.length >= 3, `${g.name} domain polygon`);
    } else {
      assert.ok(geom.verts3D.length >= 3, `${g.name} verts3D`);
    }
    for (const r of geom.rels) {
      const M = evalRelatorWord(r, geom.genMats, geom.mul, geom.idMat, geom.invFn);
      assert.ok(M, `${g.name} evaluated relator ${r}`);
      const err = geom.errFn(M);
      assert.ok(err < 1e-5, `${g.name} relator ${r} error ${err}`);
    }
  }
});

test('buildLattice produces valid Hasse covering edges without transitive redundancies', () => {
  for (const name of ['*238', '*632']) {
    const g = catalog.groups.find((x) => x.name === name);
    const lat = buildLattice(g.subs);
    for (let i = 0; i < g.subs.length; i++) {
      for (const j of lat.parentsOf[i]) {
        assert.ok(isSubgroupContained(g.subs[i].cosets, g.subs[j].cosets), `${g.subs[i].name} <= ${g.subs[j].name}`);
      }
    }
    assert.ok(lat.topChildren.length >= 3);
  }
});

test('analyzeGenerators and catalogEntryUrl match catalog conventions', () => {
  const g = catalog.groups.find((x) => x.name === '*238');
  const s = g.subs.find((x) => x.name === '*238/*248[3]');
  const edges = analyzeGenerators(g.gens, g.rels, parseCosets(s.cosets, g.gens));
  assert.equal(edges.length, 3);
  assert.equal(edges.every((e) => !e.directed), true);
  assert.equal(
    catalogEntryUrl(g, '*238/*248[3]'),
    'https://colorsym-catalog.mathornament.workers.dev/hyperbolic/s238/3/s238-s248-3/'
  );
  const gWp = catalog.groups.find((x) => x.name === '*632');
  assert.equal(
    catalogEntryUrl(gWp, '*632/3*3[6]#2'),
    'https://colorsym-catalog.mathornament.workers.dev/wp/s632/6/s632-3s3-6-2/'
  );
});

test('polyhedral geometries generate exact finite spherical group orders', () => {
  const expected = { '332': 12, '3*2': 24, '*332': 24, '432': 24, '*432': 48, '532': 60, '*532': 120 };
  for (const g of catalog.groups.filter((x) => x.fam === 'polyhedral')) {
    const geom = buildGroupGeometry(g);
    const id = geom.idMat();
    const key = (M) => M.map((v) => Math.round(v * 1000)).join(',');
    const seen = new Set([key(id)]);
    const q = [id];
    while (q.length) {
      const cur = q.pop();
      for (const ch of g.gens) {
        const nxt = geom.mul(cur, geom.genMats[ch]);
        const k = key(nxt);
        if (!seen.has(k)) {
          seen.add(k);
          q.push(nxt);
        }
      }
    }
    assert.equal(seen.size, expected[g.name], `${g.name} group order`);
  }
});
