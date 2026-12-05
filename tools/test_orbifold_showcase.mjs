import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { LENSES, CATEGORIES, ENTRIES } from './famous-orbifolds-data.mjs';
import {
  buildCatalog,
  escapeJsonForScript,
  extractSiteHeader,
  buildHtml,
} from './build_orbifold_showcase.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const catalog = buildCatalog();
const byId = new Map(catalog.entries.map((e) => [e.id, e]));
const bySig = new Map(catalog.entries.map((e) => [e.sig, e]));

test('catalog structure: 8 categories, 18 subfamilies, 103 entries, unique IDs', () => {
  assert.equal(CATEGORIES.length, 8);
  assert.equal(catalog.categories.length, 8);
  assert.equal(catalog.summary.categories, 8);
  assert.equal(catalog.summary.subfamilies, 18);
  assert.equal(ENTRIES.length, 103);
  assert.equal(catalog.entries.length, 103);
  assert.equal(catalog.summary.total, 103);

  const entryIds = new Set();
  const catIds = new Set();
  const subIds = new Set();
  let subEntryTotal = 0;

  for (const cat of catalog.categories) {
    assert.ok(!catIds.has(cat.id), `Duplicate category id: ${cat.id}`);
    catIds.add(cat.id);
    assert.ok(cat.title && cat.badge && cat.geometryGroup);
    for (const sub of cat.subfamilies) {
      assert.ok(!subIds.has(sub.id), `Duplicate subfamily id: ${sub.id}`);
      subIds.add(sub.id);
      assert.ok(sub.entryIds.length > 0, `Empty subfamily: ${sub.id}`);
      subEntryTotal += sub.entryIds.length;
      for (const eid of sub.entryIds) {
        const e = byId.get(eid);
        assert.ok(e, `Subfamily ${sub.id} references missing entry ${eid}`);
        assert.equal(e.categoryId, cat.id);
        assert.equal(e.subfamilyId, sub.id);
      }
    }
  }
  assert.equal(subEntryTotal, catalog.entries.length);

  for (const e of catalog.entries) {
    assert.ok(!entryIds.has(e.id), `Duplicate entry id: ${e.id}`);
    entryIds.add(e.id);
  }
});

test('schema completeness, JSON safety, and related references', () => {
  const validLenses = new Set(LENSES.map((l) => l.id));
  const validKinds = new Set(['S', 'E_frieze', 'E_wallpaper', 'H_compact', 'H_cusped', 'H_funnel', 'bad']);
  const validTokenTypes = new Set(['o', 'd', '*', 'x', 'f', '1', 'hf']);
  const validRoles = new Set(['cone', 'corner', 'handle', 'mirror', 'crosscap', 'funnel', 'trivial']);
  const validStatuses = new Set(['full', 'still', 'none']);

  for (const e of catalog.entries) {
    assert.ok(e.sig && e.ascii && e.name && e.summary);
    assert.ok(Array.isArray(e.aka) && e.aka.length > 0, `${e.id} missing aka`);
    assert.ok(Array.isArray(e.references) && e.references.length > 0, `${e.id} missing references`);
    assert.ok(validKinds.has(e.kind), `${e.id} invalid kind ${e.kind}`);
    assert.ok(Array.isArray(e.tokens) && e.tokens.length > 0, `${e.id} missing tokens`);
    for (const tok of e.tokens) {
      assert.ok(validTokenTypes.has(tok.t), `${e.id} bad token t=${tok.t}`);
      assert.ok(validRoles.has(tok.role), `${e.id} bad token role=${tok.role}`);
      if (tok.t === 'd') {
        assert.ok(
          tok.v === '∞' || (Number.isInteger(tok.v) && tok.v >= 2),
          `${e.id} bad token v=${tok.v}`,
        );
      }
    }
    assert.ok(Array.isArray(e.lenses) && e.lenses.length > 0, `${e.id} missing lenses`);
    for (const l of e.lenses) {
      assert.ok(validLenses.has(l), `${e.id} invalid lens ${l}`);
    }
    for (const rel of e.related) {
      assert.ok(byId.has(rel.id), `${e.id} references unknown related id ${rel.id}`);
      assert.ok(rel.rel && rel.label, `${e.id} incomplete related entry`);
    }
    for (const tool of ['fn', 'tf', 'fl', 'cs']) {
      assert.ok(validStatuses.has(e.support[tool].status), `${e.id} invalid support.${tool}.status`);
    }
  }

  const geomSum = Object.values(catalog.summary.byGeometry).reduce((a, b) => a + b, 0);
  assert.equal(geomSum, catalog.summary.total);

  // Verify JSON round-trip preserves tokens (no Infinity -> null)
  const roundTripped = JSON.parse(JSON.stringify(catalog));
  for (const e of roundTripped.entries) {
    for (const tok of e.tokens) {
      if (tok.t === 'd') assert.notEqual(tok.v, null, `${e.id} token serialized as null`);
    }
  }
});

test('exact mathematical invariants and visualizer probing', () => {
  const star532 = bySig.get('∗532');
  assert.equal(star532.groupOrder, 120);
  assert.equal(star532.kind, 'S');

  const rot532 = bySig.get('532');
  assert.equal(rot532.groupOrder, 60);

  const star237 = bySig.get('∗237');
  assert.equal(star237.chi.text, '-1/84');
  assert.equal(star237.areaPi, 'π/42');

  const rot237 = bySig.get('237');
  assert.equal(rot237.chi.text, '-1/42');
  assert.equal(rot237.areaPi, 'π/21');

  const rot238 = bySig.get('238');
  assert.equal(rot238.chi.text, '-1/24');

  const rot245 = bySig.get('245');
  assert.equal(rot245.chi.text, '-1/20');

  const mod23i = bySig.get('23∞');
  assert.equal(mod23i.chi.text, '-1/6');
  assert.equal(mod23i.areaPi, 'π/3');

  const pgl23i = bySig.get('∗23∞');
  assert.equal(pgl23i.chi.text, '-1/12');
  assert.equal(pgl23i.areaPi, 'π/6');

  const gamma2 = bySig.get('∞∞∞');
  assert.equal(gamma2.chi.text, '-1');
  assert.equal(gamma2.areaPi, '2π');

  const oi = bySig.get('o∞');
  assert.equal(oi.dimT, 2);

  const fff = bySig.get('fff');
  assert.equal(fff.dimT, 3);
  assert.equal(fff.areaPi, '∞');
  assert.equal(fff.support.fn.status, 'full');
  assert.equal(fff.support.tf.status, 'none');

  const starStarStar = bySig.get('∗∗∗');
  assert.equal(starStarStar.kind, 'H_compact');
  assert.equal(starStarStar.hasFunnels, false);
  assert.equal(starStarStar.dimT, 3);
  assert.equal(starStarStar.areaPi, '2π');

  const f22 = bySig.get('22f');
  assert.equal(f22.dimT, 1);
  assert.equal(f22.support.fn.status, 'full');

  const fz22i = bySig.get('22∞');
  assert.equal(fz22i.support.fn.status, 'still');
  assert.equal(fz22i.support.tf.status, 'still');

  const ofEntry = bySig.get('of');
  assert.equal(ofEntry.dimT, 3);
  assert.equal(ofEntry.support.fn.status, 'full');

  const oo = bySig.get('oo');
  assert.equal(oo.chi.text, '-2');
  assert.equal(oo.dimT, 6);

  const oooo = bySig.get('oooo');
  assert.equal(oooo.dimT, 18);

  const ooooooo = bySig.get('ooooooo');
  assert.equal(ooooooo.dimT, 36);
  assert.equal(ooooooo.support.fn.status, 'full');
  assert.equal(ooooooo.support.tf.status, 'none');

  for (const sig of ['2,3,13', '2,3,30']) {
    const e = bySig.get(sig);
    assert.equal(e.support.fn.status, 'none', `${sig} fn`);
    assert.equal(e.support.tf.status, 'none', `${sig} tf`);
  }

  for (const sig of ['3', '23', '∗3', '∗23']) {
    const e = bySig.get(sig);
    assert.equal(e.kind, 'bad');
    assert.equal(e.areaPi, 'N/A');
    assert.equal(e.support.fn.status, 'still', `${sig} fn should be still`);
    for (const tool of ['tf', 'fl', 'cs']) {
      assert.equal(e.support[tool].status, 'none', `${sig} ${tool} should be none`);
    }
  }
});

test('all 7 friezes and all 17 wallpapers', () => {
  const friezes = catalog.entries.filter((e) => e.categoryId === 'friezes');
  assert.equal(friezes.length, 7);
  for (const f of friezes) {
    assert.equal(f.kind, 'E_frieze');
    assert.equal(f.cost.num, 2);
    assert.equal(f.cost.den, 1);
    assert.equal(f.chi.num, 0);
    assert.equal(f.chi.den, 1);
  }

  const wallpapers = catalog.entries.filter((e) => e.categoryId === 'wallpapers');
  assert.equal(wallpapers.length, 17);
  const iucNames = new Set();
  for (const w of wallpapers) {
    assert.equal(w.kind, 'E_wallpaper');
    assert.equal(w.cost.num, 2);
    assert.equal(w.cost.den, 1);
    assert.equal(w.chi.num, 0);
    assert.equal(w.chi.den, 1);
    assert.equal(w.links.orbifoldsInWorld, true, `${w.sig} missing orbifoldsInWorld`);
    assert.ok(w.links.fableCorrespondence, `${w.sig} missing fableCorrespondence`);
    assert.ok(!iucNames.has(w.links.fableCorrespondence), `Duplicate IUC: ${w.links.fableCorrespondence}`);
    iucNames.add(w.links.fableCorrespondence);
  }
  assert.equal(iucNames.size, 17);
  assert.equal(bySig.get('○').links.companionPage, 'the-twist-of-o.html');
});

test('escaping, site header extraction, and optional template build', () => {
  assert.equal(escapeJsonForScript({ s: '</script>' }), '{"s":"<\\/script>"}');

  const header = extractSiteHeader();
  assert.ok(header.includes('<a href="famous-orbifolds.html" class="here">Famous orbifolds</a>'));
  assert.ok(!header.includes('<a href="index.html" class="here">'));

  const jsonPath = path.join(ROOT, 'docs', 'data', 'famous-orbifolds.json');
  assert.ok(fs.existsSync(jsonPath), 'docs/data/famous-orbifolds.json must exist');

  const tplPath = path.join(ROOT, 'tools', 'orbifold-showcase-template.html');
  const cssPath = path.join(ROOT, 'tools', 'orbifold-showcase.css');
  const jsPath = path.join(ROOT, 'tools', 'orbifold-showcase-app.js');
  if (fs.existsSync(tplPath) && fs.existsSync(cssPath) && fs.existsSync(jsPath)) {
    for (const mode of ['site', 'spacesheep']) {
      const html = buildHtml(catalog, mode);
      for (const ph of [
        '__SITE_HEAD_ASSETS__',
        '__SHOWCASE_CSS__',
        '__HEADER_HTML__',
        '__CONFIG_JSON__',
        '__CATALOG_JSON__',
        '__SHOWCASE_JS__',
      ]) {
        assert.ok(!html.includes(ph), `Unreplaced placeholder ${ph} in ${mode} HTML`);
      }
      assert.ok(html.includes('Even more'), `Missing "Even more" UI label in ${mode} HTML`);
      assert.ok(html.includes('"evenMore":'), `Missing embedded evenMore catalog data in ${mode} HTML`);
      assert.ok(
        html.includes('People, Discovery &amp; Surprises'),
        `Missing "People, Discovery &amp; Surprises" heading in ${mode} HTML`,
      );
      assert.ok(
        html.includes('Open Questions Posed &amp; Answered'),
        `Missing "Open Questions Posed &amp; Answered" heading in ${mode} HTML`,
      );
    }
  }
});

test('all 103 entries include complete expandable more metadata', () => {
  assert.equal(catalog.entries.length, 103);
  for (const e of catalog.entries) {
    assert.ok(e.more && typeof e.more === 'object' && !Array.isArray(e.more), `${e.id} missing entry.more object`);
    assert.equal(typeof e.more.history, 'string', `${e.id} more.history must be a string`);
    assert.ok(e.more.history.trim().length > 0, `${e.id} more.history must be non-empty`);

    assert.ok(Array.isArray(e.more.examples), `${e.id} more.examples must be an array`);
    assert.ok(e.more.examples.length >= 2, `${e.id} more.examples must have at least 2 items`);
    for (const [idx, item] of e.more.examples.entries()) {
      assert.equal(typeof item, 'string', `${e.id} more.examples[${idx}] must be a string`);
      assert.ok(item.trim().length > 0, `${e.id} more.examples[${idx}] must be non-empty`);
    }

    assert.ok(Array.isArray(e.more.applications), `${e.id} more.applications must be an array`);
    assert.ok(e.more.applications.length >= 2, `${e.id} more.applications must have at least 2 items`);
    for (const [idx, item] of e.more.applications.entries()) {
      assert.equal(typeof item, 'string', `${e.id} more.applications[${idx}] must be a string`);
      assert.ok(item.trim().length > 0, `${e.id} more.applications[${idx}] must be non-empty`);
    }

    assert.equal(typeof e.more.personalConnections, 'string', `${e.id} more.personalConnections must be a string`);
    assert.ok(e.more.personalConnections.trim().length > 0, `${e.id} more.personalConnections must be non-empty`);
  }
});

test('all 103 entries include complete expandable evenMore metadata', () => {
  assert.equal(catalog.entries.length, 103);
  for (const e of catalog.entries) {
    assert.ok(
      e.evenMore && typeof e.evenMore === 'object' && !Array.isArray(e.evenMore),
      `${e.id} missing entry.evenMore object`,
    );

    assert.ok(Array.isArray(e.evenMore.peopleAndStory), `${e.id} evenMore.peopleAndStory must be an array`);
    assert.ok(
      e.evenMore.peopleAndStory.length >= 3,
      `${e.id} evenMore.peopleAndStory must have at least 3 items`,
    );
    for (const [idx, item] of e.evenMore.peopleAndStory.entries()) {
      assert.equal(typeof item, 'string', `${e.id} evenMore.peopleAndStory[${idx}] must be a string`);
      assert.ok(item.trim().length > 0, `${e.id} evenMore.peopleAndStory[${idx}] must be non-empty`);
    }

    assert.ok(Array.isArray(e.evenMore.openQuestions), `${e.id} evenMore.openQuestions must be an array`);
    assert.ok(
      e.evenMore.openQuestions.length >= 2,
      `${e.id} evenMore.openQuestions must have at least 2 items`,
    );
    for (const [idx, item] of e.evenMore.openQuestions.entries()) {
      assert.equal(typeof item, 'string', `${e.id} evenMore.openQuestions[${idx}] must be a string`);
      assert.ok(item.trim().length > 0, `${e.id} evenMore.openQuestions[${idx}] must be non-empty`);
    }

    assert.equal(typeof e.evenMore.structure, 'string', `${e.id} evenMore.structure must be a string`);
    assert.ok(e.evenMore.structure.trim().length > 0, `${e.id} evenMore.structure must be non-empty`);

    assert.ok(Array.isArray(e.evenMore.deepConnections), `${e.id} evenMore.deepConnections must be an array`);
    assert.ok(
      e.evenMore.deepConnections.length >= 3,
      `${e.id} evenMore.deepConnections must have at least 3 items`,
    );
    for (const [idx, item] of e.evenMore.deepConnections.entries()) {
      assert.equal(typeof item, 'string', `${e.id} evenMore.deepConnections[${idx}] must be a string`);
      assert.ok(item.trim().length > 0, `${e.id} evenMore.deepConnections[${idx}] must be non-empty`);
    }

    assert.ok(Array.isArray(e.evenMore.subgroupWeb), `${e.id} evenMore.subgroupWeb must be an array`);
    assert.ok(
      e.evenMore.subgroupWeb.length >= 2,
      `${e.id} evenMore.subgroupWeb must have at least 2 items`,
    );
    for (const [idx, item] of e.evenMore.subgroupWeb.entries()) {
      assert.equal(typeof item, 'string', `${e.id} evenMore.subgroupWeb[${idx}] must be a string`);
      assert.ok(item.trim().length > 0, `${e.id} evenMore.subgroupWeb[${idx}] must be non-empty`);
    }

    assert.ok(
      Array.isArray(e.evenMore.subtletiesAndSources),
      `${e.id} evenMore.subtletiesAndSources must be an array`,
    );
    assert.ok(
      e.evenMore.subtletiesAndSources.length >= 2,
      `${e.id} evenMore.subtletiesAndSources must have at least 2 items`,
    );
    for (const [idx, item] of e.evenMore.subtletiesAndSources.entries()) {
      assert.equal(typeof item, 'string', `${e.id} evenMore.subtletiesAndSources[${idx}] must be a string`);
      assert.ok(item.trim().length > 0, `${e.id} evenMore.subtletiesAndSources[${idx}] must be non-empty`);
    }
  }
});
