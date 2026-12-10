#!/usr/bin/env node
// build-famous.mjs — the list the page's "famous" picker browses (src/famous.js), written as src/famous-data.js.
//   node tools/build-famous.mjs            write src/famous-data.js
//   node tools/build-famous.mjs --check    exit 1 if the file on disk is not what the list gives now
// Its source is the showcase's own data file, docs/data/famous-orbifolds.json (Famous Orbifolds & Symmetry Groups,
// https://yaroslavvb.github.io/animated-groups-fable/famous-orbifolds.html, built by tools/build_orbifold_showcase.mjs
// from tools/famous-orbifolds-data.mjs): his list (Thu 3 Dec 2026: "Here's the list of famous groups I want to
// include"). Thurston's non-geometric `bad-orbifolds` category is excluded from the orbifold selector (leaving
// 7 categories, 17 subfamilies, and 99 geometric orbifolds).
// Since Sat 5 Dec 2026 the list has this page's own groups too, ../famous-own.json: the rosettes and local classics
// which the showcase does not have. A category of that file stands after the one its `after` names, its entries after
// that one's, each marked `local` (no page of the showcase tells of it); entries for existing showcase categories are
// spliced after the last entry of their subfamily. listOf gives the two together: 8 categories, 19 subfamilies, 122 geometric groups.
// Only what the picker shows is kept: the two levels
// of headings, and of every entry its signature, how it is typed, its name and other names, where it stands in
// the tree, and
//   tf   the key Two features, two handles opens it with, where the showcase says that page draws it ('' otherwise);
//   why  why THIS page does not draw it, as a code (famous.js, WHY, has the words), '' where it does.
// `why` is worked out here from the entry's kind and its features; whether an entry opens is asked of the page's own
// reader when the picker is built (so an entry goes live the day the page learns to draw it), and
// test/famous.test.js holds the two together: an entry has a `why` exactly when the reader refuses it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSignature, MAX_ORDER, MAX_FEATURES, MAX_CORNERS } from '../src/signature.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const SOURCE = path.join(here, '..', '..', '..', 'docs', 'data', 'famous-orbifolds.json');
export const OWN = path.join(here, '..', 'famous-own.json');
export const TARGET = path.join(here, '..', 'src', 'famous-data.js');
export const EXCLUDED_CATEGORIES = new Set(['bad-orbifolds']);
export const SIGNIFICANT_EVENTS = 3;

/** Card IDs in `cardsDir` that have at least `SIGNIFICANT_EVENTS` dated events. */
export function storyIdsOf(cardsDir = path.join(here, '..', 'cards')) {
  const out = new Set();
  if (!cardsDir || !fs.existsSync(cardsDir)) return out;
  for (const f of fs.readdirSync(cardsDir).sort()) {
    if (!f.endsWith('.json') || f.startsWith('_') || f === 'links.json') continue;
    const doc = JSON.parse(fs.readFileSync(path.join(cardsDir, f), 'utf8'));
    for (const [id, c] of Object.entries(doc.cards || {})) {
      if (Array.isArray(c.events) && c.events.length >= SIGNIFICANT_EVENTS) out.add(id);
    }
  }
  return out;
}

/**
 * The list: the showcase's data with this page's own groups set in (famous-own.json). { ...showcase, categories,
 * entries }: a category of this page's stands after the one its `after` names (last where there is none such), its
 * entries after that one's, in their file's order, each with local: true; entries for existing categories are spliced
 * after the last entry matching both categoryId and subfamilyId (or categoryId if none matches subfamilyId).
 */
export function listOf(source = SOURCE, own = OWN) {
  const d = JSON.parse(fs.readFileSync(source, 'utf8'));
  const more = own && fs.existsSync(own) ? JSON.parse(fs.readFileSync(own, 'utf8')) : { categories: [], entries: [] };
  const drop = new Set(more.drop || []);
  const categories = d.categories.slice(), entries = d.entries.map((e) => (drop.has(e.id) ? { ...e, dropped: true } : e));
  const newCats = new Set((more.categories || []).map((c) => c.id));
  for (const c of more.categories || []) {
    const at = categories.findIndex((x) => x.id === c.after);
    categories.splice(at < 0 ? categories.length : at + 1, 0, { ...c, local: true });
    let last = -1;
    entries.forEach((e, i) => { if (e.categoryId === c.after) last = i; });
    entries.splice(last < 0 ? entries.length : last + 1, 0, ...(more.entries || []).filter((e) => e.categoryId === c.id).map((e) => ({ ...e, local: true, ...(drop.has(e.id) ? { dropped: true } : {}) })));
  }
  for (const e of more.entries || []) {
    if (newCats.has(e.categoryId)) continue;
    let last = -1;
    entries.forEach((x, i) => { if (x.categoryId === e.categoryId && x.subfamilyId === e.subfamilyId) last = i; });
    if (last < 0) entries.forEach((x, i) => { if (x.categoryId === e.categoryId) last = i; });
    entries.splice(last < 0 ? entries.length : last + 1, 0, { ...e, local: true, ...(drop.has(e.id) ? { dropped: true } : {}) });
  }
  return { ...d, categories, entries };
}

/**
 * Why this page does not draw an entry: a code, or '' when the strict-superset parser accepts it.
 * All 99 geometric selector entries (and all 103 showcase entries) are accepted by src/signature.js (returning '');
 * the fallback codes stay for graceful reporting if a future showcase entry ever exceeds page limits or is rejected by `read`.
 */
export function whyOf(e) {
  const parsed = parseSignature(e.ascii);
  if (parsed && parsed.error === undefined) return '';
  if (!e.spec) return 'other';
  const s = e.spec, feats = s.cones.length + 2 * s.o + s.x + s.stars.length + s.funnels;
  if ([...s.cones, ...s.stars.flat()].some((n) => typeof n === 'number' && n > MAX_ORDER)) return 'big';
  if (feats > MAX_FEATURES || s.stars.some((c) => c.length > MAX_CORNERS)) return 'many';
  return 'other';
}

const q = (t) => "'" + String(t).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";

/** The text of src/famous-data.js for the showcase's data `d`. */
export function render(d, stories = storyIdsOf()) {
  const lines = [];
  lines.push('// famous-data.js — GENERATED by tools/build-famous.mjs from docs/data/famous-orbifolds.json, the data of the');
  lines.push('// showcase Famous Orbifolds & Symmetry Groups (https://spacesheep.dev/@yaroslavvb/famous-orbifolds), and from');
  lines.push('// famous-own.json, the groups this page lists by itself (the rosettes: `local`). Do not edit: change the list');
  lines.push('// there, then run `node tools/build-famous.mjs` here (`npm run build` does). What each field is:');
  lines.push('// tools/build-famous.mjs.');
  lines.push('export const FAMOUS = {');
  lines.push('  categories: [');
  for (const c of d.categories) {
    if (EXCLUDED_CATEGORIES.has(c.id)) continue;
    lines.push(`    { id: ${q(c.id)}, title: ${q(c.title)}, badge: ${q(c.badge)}, subs: [`);
    for (const s of c.subfamilies) lines.push(`      { id: ${q(s.id)}, title: ${q(s.title)}, about: ${q(s.description)} },`);
    lines.push('    ] },');
  }
  lines.push('  ],');
  lines.push('  entries: [');
  for (const e of d.entries) {
    if (EXCLUDED_CATEGORIES.has(e.categoryId) || e.dropped) continue;
    const tf = e.support && e.support.tf && e.support.tf.status !== 'none' && e.support.tf.urlKey ? e.support.tf.urlKey : '';
    lines.push(`    { id: ${q(e.id)}, sig: ${q(e.sig)}, ascii: ${q(e.ascii)}, name: ${q(e.name)}, aka: [${(e.aka || []).map(q).join(', ')}], cat: ${q(e.categoryId)}, sub: ${q(e.subfamilyId)}, tf: ${q(tf)}, why: ${q(whyOf(e))}${e.local ? ', local: true' : ''}${stories.has(e.id) ? ', story: true' : ''} },`);
  }
  lines.push('  ],');
  lines.push('};');
  return lines.join('\n') + '\n';
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url) && !process.env.NODE_TEST_CONTEXT) {
  const text = render(listOf());
  if (process.argv.includes('--check')) {
    const now = fs.existsSync(TARGET) ? fs.readFileSync(TARGET, 'utf8') : '';
    if (now !== text) { console.error('src/famous-data.js is not what docs/data/famous-orbifolds.json and famous-own.json give now: run node tools/build-famous.mjs'); process.exit(1); }
    console.log('src/famous-data.js is in step with the list');
  } else {
    fs.writeFileSync(TARGET, text);
    console.log(`wrote ${path.relative(process.cwd(), TARGET)}: ${(text.match(/\{ id: /g) || []).length} lines of ids, ${Buffer.byteLength(text)} bytes`);
  }
}
