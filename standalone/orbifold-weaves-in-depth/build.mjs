#!/usr/bin/env node
// build.mjs — "Orbifold weaves in depth" as one static page (the slots of SPEC section 3).
//
//   node build.mjs              src/index.html + src/page.css + figures/ + data/  ->  ../../docs/orbifold-weaves-in-depth/
//   node build.mjs --strict     the same, and every warning stops the build
//   node build.mjs --report F   also writes the weight report to F as JSON
//   node build.mjs --src F --root D --out D --css F --max-bytes N      build something else (a test page)
//   node build.mjs --site URL   the site's address for step 6 (default https://yaroslavvb.github.io/animated-groups-fable/)
//
// Inputs, under --root (default: this folder): src/index.html, figures/<name>.svg | .webp | .png with its facts
// figures/<name>.json, data/facts/<file>.json, data/tables/<name>.html. The stylesheet is this folder's src/page.css.
// Output: index.html, and figures/<name>.webp|png for each picture the page shows (nothing else; a picture an
// earlier build copied and the page no longer shows is removed from there).
//
// In order:
//  1. Notes to the editor (HTML comments that are not slots) are dropped.
//  2. {{file.key.path}} is replaced by a value from data/facts/file.json, {{fig.name.key}} by one from
//     figures/name.json. A slot always has a dot after the file's name, so TeX braces such as x^{{2}} are left alone.
//     The value must be a string or a finite number, written ready by the tool (SPEC: "numbers are formatted by the
//     tool that writes the JSON"). It is HTML-escaped: it may hold TeX (typeset in step 7), not markup.
//  3. <!--TABLE name--> is replaced by data/tables/name.html, as written but for its HTML comments, which are dropped
//     (a table's provenance notes stay in its file; on the page they would be weight). Then, in the text and the
//     tables alike: a status tag (<span class="tag ...">) and the punctuation right after it (. , ; : ) ]), or an
//     opening bracket right before it, are held together in <span class="nb">, which does not wrap (a tag is an
//     inline-block, after which a line may break: a "." would start a line alone), and so are a colour's swatch
//     (<span class="sw">, an inline-block too) and the colour's name after it; the space before a tag (or before the
//     span holding it) becomes a no-break space, and a tag after text is always in a <span class="nb">, in which
//     page.css makes it inline (a line may break before an inline-block even after a no-break space), so that a tag
//     never starts a line apart from the claim it marks; a
//     bold symbol with a run of two ∞
//     or more (<b>∗∞∞</b>), or a table cell holding only such a symbol, gets the class "inf" (a little letter-spacing
//     in page.css, so that the loops read one by one and not as one chain).
//  4. <!--FIG name--> is replaced by <div class="fig" data-fig="name"> holding figures/name.svg inline, or, when no
//     svg of that name exists, an <img> of figures/name.webp (else .png), copied beside the page, described by the
//     "alt" of figures/name.json. The ids inside a drawing get the drawing's name as a suffix (every drawing may say
//     id="disc"), and a <style> inside a drawing is scoped to it: inline, both would otherwise act on the whole page.
//  5. Every <table> that is not already in a box gets one: <div class="table-wrap" role="region" tabindex="0">,
//     labelled by the table's caption, which scrolls sideways while the page does not. The cells of the first column
//     get the class "stick" (they stay in sight while the rest scrolls; a cell pushed right by a rowspan does not; a
//     first cell spanning several columns, a family's name, keeps its words in sight in a span of class "keep-left"),
//     a cell of more than 40 characters gets the class "long" (a least width), and the table gets its number of
//     columns as --cols, from which the stylesheet sets its least width. A link that is all its cell holds gets the
//     class "cell-link", a cell holding only links (and marks, separators) the class "links" (tap targets on a
//     phone). The tables of CARDS (rows of paragraphs) get the class "cards" on their box and, in each body cell
//     after the first, the column's name in <span class="ch" aria-hidden="true">: on a phone each row is a card.
//  6. A link that leaves the page's folder (href="../x.html") is made absolute on the site's address, so it also
//     works on a copy of the page hosted elsewhere (Spacesheep).
//  7. Formulas \( \) and \[ \] are typeset by MathJax into static SVG (the repo's shared tool, as Why Fenchel–Nielsen
//     does); the built page runs no script.
//  8. The stylesheet is inlined, without its comments: in place of /*__INLINE_CSS__*/ if the page has it, else in
//     place of a <link rel="stylesheet" href="page.css"> (which lets src/index.html be opened as it is), else before
//     </head>. The formulas' shared glyph table goes after <body>; an icon is added if the page has none.
//
// Stops on: a missing figure, table, facts file or key; a slot whose value is not a string or a finite number; a
// malformed slot; a \( or \[ in the <title>, in an attribute or in a drawing; a script or an event handler in a
// drawing; the page (its HTML and its pictures) over --max-bytes, 4,000,000 by default. With --strict also on every
// warning (a drawing over 110 KB, the wrong viewBox, no description, text under 13 units, coordinates with three
// decimals, facts that give another weight than the file has, ...). The same inputs give the same bytes.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SLUG = 'orbifold-weaves-in-depth';
const fail = (msg) => { console.error('build: STOP: ' + msg); process.exit(1); };
const warnings = [];
const warn = (msg) => warnings.push(msg);

// ---- options ----------------------------------------------------------------------------------------------------
const argv = process.argv.slice(2), opt = { strict: false };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--strict') opt.strict = true;
  else if (['--src', '--css', '--root', '--out', '--max-bytes', '--report', '--site'].includes(a) && i + 1 < argv.length) opt[a.slice(2)] = argv[++i];
  else if (a === '-h' || a === '--help') { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\nimport ')[0]); process.exit(0); }
  else fail(`unknown argument ${a} (see node build.mjs --help)`);
}
const ROOT = path.resolve(opt.root || here);
const SRC = path.resolve(opt.src || path.join(ROOT, 'src', 'index.html'));
const CSS = path.resolve(opt.css || path.join(here, 'src', 'page.css'));
const OUT = path.resolve(opt.out || path.join(here, '..', '..', 'docs', SLUG));
const MAX = Number(opt['max-bytes'] || 4000000);
// the site's address on GitHub Pages: links that leave the page's folder are made absolute on it
const SITE = (opt.site || 'https://yaroslavvb.github.io/animated-groups-fable/').replace(/\/?$/, '/');
const rel = (f) => path.relative(process.cwd(), f) || f;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const kb = (b) => (b / 1024).toFixed(1) + ' KB';
const n0 = (v) => Number(v).toLocaleString('en-US');

// ---- MathJax (the variable must be set before the shared tool is imported: its own default is a dead path) ---------
process.env.MATHJAX_HOME = process.env.MATHJAX_HOME || path.join(os.homedir(), '.cache', 'mathjax-full-3.2.2');
if (!fs.existsSync(path.join(process.env.MATHJAX_HOME, 'node_modules', 'mathjax-full'))) fail(`no mathjax-full under ${process.env.MATHJAX_HOME} (npm i mathjax-full@3.2.2 there, or set MATHJAX_HOME)`);
const TOOL = path.join(here, '..', 'classification-of-surfaces', 'tools', 'mathjax_render.mjs');
if (!fs.existsSync(TOOL)) fail(`no MathJax tool at ${rel(TOOL)}`);
const { renderHtml, fontCacheHtml, MATH_CSS } = await import(pathToFileURL(TOOL).href);

// ---- small readers ----------------------------------------------------------------------------------------------
const jsonCache = new Map();
function readJson(file, why) {
  if (!jsonCache.has(file)) {
    if (!fs.existsSync(file)) fail(`${why}: there is no ${rel(file)}`);
    try { jsonCache.set(file, JSON.parse(fs.readFileSync(file, 'utf8'))); } catch (e) { fail(`${rel(file)} is not JSON: ${e.message}`); }
  }
  return jsonCache.get(file);
}
const readJsonIf = (file) => (fs.existsSync(file) ? readJson(file, '') : null);
// the size of a picture, from its header
function pngSize(b) { return b.length > 24 && b.readUInt32BE(0) === 0x89504e47 && b.toString('ascii', 12, 16) === 'IHDR' ? { w: b.readUInt32BE(16), h: b.readUInt32BE(20) } : null; }
function webpSize(b) {
  if (b.length < 30 || b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WEBP') return null;
  const kind = b.toString('ascii', 12, 16);
  if (kind === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
  if (kind === 'VP8L') { const v = b.readUInt32LE(21); return { w: (v & 0x3fff) + 1, h: ((v >>> 14) & 0x3fff) + 1 }; }
  if (kind === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
  return null;
}
// every start tag of a text, found by a scan that knows quotes (a regular expression with nested repeats can take
// exponential time on a malformed tag)
function* tagsOf(text) {
  for (let i = text.indexOf('<'); i !== -1; i = text.indexOf('<', i + 1)) {
    if (!/[A-Za-z]/.test(text[i + 1] || '')) continue;
    let j = i + 1, q = '';
    for (; j < text.length; j++) { const c = text[j]; if (q) { if (c === q) q = ''; } else if (c === '"' || c === "'") q = c; else if (c === '>') break; }
    yield text.slice(i, j + 1);
    i = j;
  }
}
// the parts of a page MathJax does not look into (its tool's PROTECT): their text is left as typed
const PROTECTED = /<(script|style|pre|code|textarea)\b[\s\S]*?<\/\1>/gi;
const unprotected = (h) => h.replace(PROTECTED, '');
const TEX = /\\[([]/;
// is the place `at` of a text inside a <p> (where a <div>, a table or a display formula would break the paragraph)?
function insideP(text, at) {
  const before = text.slice(0, at);
  let open = -1;
  for (const m of before.matchAll(/<p[\s>]/g)) open = m.index; // (not <pre>)
  return open !== -1 && open > before.lastIndexOf('</p>');
}
function addClass(attrs, cls) {
  return /\sclass\s*=\s*"/.test(attrs) ? attrs.replace(/(\sclass\s*=\s*")([^"]*)"/, (_m, a, v) => `${a}${v ? v + ' ' : ''}${cls}"`) : `${attrs} class="${cls}"`;
}

// ---- the source -------------------------------------------------------------------------------------------------
if (!fs.existsSync(SRC)) fail(`no source ${rel(SRC)}`);
if (!fs.existsSync(CSS)) fail(`no stylesheet ${rel(CSS)}`);
let html = fs.readFileSync(SRC, 'utf8').replace(/^﻿/, '').replace(/\r\n?/g, '\n');
const SLOT_FIG = /<!--\s*FIG[\s:]+([a-z0-9][a-z0-9-]*)\s*-->/g;
const SLOT_TABLE = /<!--\s*TABLE[\s:]+([a-z0-9][a-z0-9-]*)\s*-->/g;
const SLOT = /\{\{\s*([A-Za-z][\w-]*(?:\.[^{}\s.]+)+)\s*\}\}/g;

// 1. notes to the editor go; a slot stays, and a comment that looks like a slot but is not one stops the build
html = html.replace(/<!--([\s\S]*?)-->([ \t]*\n)?/g, (m, body) => {
  if (/^\s*(?:FIG|TABLE)[\s:]+[a-z0-9][a-z0-9-]*\s*$/.test(body)) return m;
  if (/^\s*(?:FIG|TABLE)\b/i.test(body)) fail(`a slot must read <!--FIG name--> or <!--TABLE name--> (a lowercase name of letters, digits and hyphens): <!--${body.slice(0, 60)}-->`);
  return '';
});
// what a page needs to read right on a phone and with its ∗ and ∞
if (!/<meta\s[^>]*name\s*=\s*["']?viewport/i.test(html)) warn('the page has no <meta name="viewport">: a phone lays it out 980 px wide');
if (!/<meta\s[^>]*charset\s*=\s*["']?utf-8/i.test(html)) warn('the page has no <meta charset="utf-8">: ∗ and ∞ may show wrong where the server does not say utf-8');
if (!/<html\b[^>]*\slang\s*=/i.test(html)) warn('the page has no <html lang="...">');
for (const [re, what] of [[SLOT_FIG, 'a figure (<!--FIG-->)'], [SLOT_TABLE, 'a table (<!--TABLE-->)'], [/\\\[/g, 'a display formula (\\[)']]) {
  for (const m of html.matchAll(re)) if (insideP(html, m.index)) warn(`${what} stands inside a <p> near "${html.slice(Math.max(0, m.index - 50), m.index).replace(/\s+/g, ' ')}": a block inside a paragraph breaks it in two`);
}

// 2. numbers and words from the facts
const slotsUsed = new Map(); // file -> number of slots filled from it
function valueOf(key) {
  const parts = key.split('.');
  const file = parts[0] === 'fig' ? path.join(ROOT, 'figures', parts[1] + '.json') : path.join(ROOT, 'data', 'facts', parts[0] + '.json');
  const rest = parts.slice(parts[0] === 'fig' ? 2 : 1);
  if (!rest.length) fail(`{{${key}}} names ${rel(file)} but no key in it`);
  if (parts[0] === 'fig' && fs.existsSync(path.join(ROOT, 'data', 'facts', 'fig.json'))) fail('data/facts/fig.json cannot be reached: {{fig.…}} reads figures/<name>.json. Rename the file');
  let v = readJson(file, `{{${key}}}`);
  for (let i = 0; i < rest.length; i++) {
    if (v === null || typeof v !== 'object' || !Object.prototype.hasOwnProperty.call(v, rest[i])) {
      const has = v && typeof v === 'object' ? Object.keys(v).slice(0, 16).join(', ') + (Object.keys(v).length > 16 ? ', …' : '') : `a ${typeof v}`;
      fail(`{{${key}}}: ${rel(file)} has no "${rest[i]}" under ${rest.slice(0, i).join('.') || 'its top'} (there: ${has})`);
    }
    v = v[rest[i]];
  }
  slotsUsed.set(rel(file), (slotsUsed.get(rel(file)) || 0) + 1);
  if (typeof v === 'string') return v;
  if (typeof v === 'number' && Number.isFinite(v)) {
    if (/\.\d{5,}/.test(String(v))) warn(`{{${key}}} puts the raw number ${v} on the page: let its tool write a ready string beside it`);
    return String(v);
  }
  fail(`{{${key}}} in ${rel(file)} is ${v === null ? 'null (nothing measured)' : Array.isArray(v) ? 'a list' : typeof v === 'number' ? String(v) : typeof v === 'object' ? 'an object' : `a ${typeof v}`}: a slot takes a string or a finite number`);
}
html = html.replace(SLOT, (_m, key) => esc(valueOf(key)));

// 3. tables, as their tools wrote them, less their comments (the provenance of a row stays in the table's file)
const tables = [];
html = html.replace(SLOT_TABLE, (_m, name) => {
  const f = path.join(ROOT, 'data', 'tables', name + '.html');
  if (!fs.existsSync(f)) fail(`no table data/tables/${name}.html for <!--TABLE ${name}-->: run the tool that writes it`);
  let t = fs.readFileSync(f, 'utf8').replace(/^﻿/, '').replace(/\r\n?/g, '\n').trim();
  if (/<script\b/i.test(t)) fail(`data/tables/${name}.html holds a script`);
  if (/<!--\s*(?:FIG|TABLE)/.test(t) || new RegExp(SLOT.source).test(t)) fail(`data/tables/${name}.html holds a slot: a table goes into the page as it is written`);
  const written = Buffer.byteLength(t);
  t = t.replace(/<!--[\s\S]*?-->/g, '');
  tables.push({ name, bytes: Buffer.byteLength(t), notes: written - Buffer.byteLength(t) });
  return t.replace(/<table\b/g, `<table data-table="${name}"`);
});
// (then, in the text and the tables alike) a status tag is an inline-block, after which a line may break even before a
// "." or ")": the tag and that punctuation (or an opening bracket right before the tag) are held in one span that
// does not wrap
const TAG_RE = /([([]?)(<span\b[^>]*?\sclass\s*=\s*"(?:[^"]*\s)?tag(?:\s[^"]*)?"[^>]*>[^<]*<\/span>)([.,;:)\]]*)/g;
let glued = 0;
html = html.replace(TAG_RE, (m, open, tag, close) => (open || close ? (glued++, `<span class="nb">${open}${tag}${close}</span>`) : m));
// and the word before a tag goes with it: the space between them becomes a no-break space (after a word, or after the
// end of an inline element such as a link, a bold symbol, a formula's TeX or another tag), and a tag after text is
// always in a <span class="nb"> (one is opened for a tag with no punctuation round it), inside which page.css makes
// the tag inline: a line may break before an inline-block even after a no-break space (CSS Text 3, 5.1), and Chrome
// does, so only an inline tag stays with the claim it marks. (A tag alone in a cell, not after text, stays an
// inline-block: a status cell's tags stack one under the other.)
const BEFORE_TAG_RE = /([^\s>]|<\/(?:a|b|i|em|strong|code|span|sub|sup)>)[ \t\r\n]+((?:<span class="nb">[([]?)?)(<span\b[^>]*?\sclass\s*=\s*"(?:[^"]*\s)?tag(?:\s[^"]*)?"[^>]*>[^<]*<\/span>)/g;
let held = 0;
const AFTER_TAG = /\sclass\s*=\s*"(?:[^"]*\s)?tag(?:\s[^"]*)?"[^>]*>[^<]*<\/span>[.,;:)\]]*(?:<\/span>)?$/;
html = html.replace(BEFORE_TAG_RE, (m, prev, nb, tag, at, all) => {
  held++;
  // (a tag right after another tag is not text: it keeps the no-break space but no span, so that tags may stack)
  if (nb || (prev === '</span>' && AFTER_TAG.test(all.slice(Math.max(0, at - 300), at + prev.length)))) return `${prev}&nbsp;${nb}${tag}`;
  return `${prev}&nbsp;<span class="nb">${tag}</span>`;
});
// a colour's swatch (<span class="sw">, also an inline-block) and the colour's name after it, likewise (a name of more
// than 24 characters keeps only its first word with the swatch)
const SW_RE = /(<span\b[^>]*?\sclass\s*=\s*"(?:[^"]*\s)?sw(?:\s[^"]*)?"[^>]*>\s*<\/span>)([^<]+)/g;
let swatches = 0;
html = html.replace(SW_RE, (m, sw, text) => {
  const [, name, rest] = text.trim().length > 24 ? text.match(/^(\s*\S+)([\s\S]*)$/) : text.match(/^([\s\S]*?)(\s*)$/);
  if (!name.trim()) return m;
  swatches++;
  return `<span class="nb">${sw}${name}</span>${rest}`;
});
// a run of ∞ in a bold symbol (∞∞, ∗∞∞, 2∞∞∞) reads as one chain of loops: such a <b>, and a table cell holding only
// such a symbol (a row's name: bold as a head), get the class "inf", which spaces the letters a little (page.css)
const INF_SYMBOL = /^\s*[0-9o×∗*∞]*∞∞[0-9o×∗*∞]*\s*$/;
let spaced = 0;
html = html.replace(/<b\b([^>]*)>([^<]*)<\/b>/g, (m, attrs, text) => (/∞∞/.test(text) && !/\s/.test(text.trim()) ? (spaced++, `<b${addClass(attrs, 'inf')}>${text}</b>`) : m));
html = html.replace(/<(th|td)\b([^>]*)>([^<]*)<\/\1>/g, (m, tag, attrs, text) => (INF_SYMBOL.test(text) ? (spaced++, `<${tag}${addClass(attrs, 'inf')}>${text}</${tag}>`) : m));

// 4. drawings and pictures
const figs = [], copies = new Map(), uses = new Map();
function lintPanel(name, svg, fileBytes) {
  const root = tagsOf(svg).next().value, attr = (a) => (root.match(new RegExp(`\\s${a}\\s*=\\s*"([^"]*)"`)) || [])[1];
  const at = `figures/${name}.svg`;
  if (attr('viewBox') !== '0 0 360 360') warn(`${at}: viewBox is "${attr('viewBox')}", not "0 0 360 360"`);
  if (attr('width') || attr('height')) warn(`${at}: the <svg> has a width or height of its own (the stylesheet sizes a drawing)`);
  if (attr('role') !== 'img') warn(`${at}: no role="img" on the <svg>`);
  const label = attr('aria-label') || (svg.match(/<title\b[^>]*>([^<]*)<\/title>/) || [])[1] || '';
  if (label.trim().length < 20) warn(`${at}: no description (aria-label), or one under 20 characters`);
  else if (label.length > 320) warn(`${at}: its aria-label runs to ${label.length} characters: one sentence is asked`);
  const small = [...svg.matchAll(/font-size\s*[=:]\s*"?\s*([\d.]+)/g)].map((m) => Number(m[1])).filter((v) => v < 13);
  if (small.length) warn(`${at}: text at ${[...new Set(small)].join(', ')} units, under the 13 asked`);
  let fine = 0;
  for (const m of svg.matchAll(/\s(?:d|points|x|y|x1|y1|x2|y2|cx|cy|r|rx|ry|transform)\s*=\s*"([^"]*)"/g)) fine += (m[1].match(/\d\.\d{3,}/g) || []).length;
  if (fine) warn(`${at}: ${fine} coordinates written with three decimals or more (two are asked)`);
  if (fileBytes > 110 * 1024) warn(`${at} weighs ${kb(fileBytes)}, over the 110 KB a panel may weigh`);
  const facts = readJsonIf(path.join(ROOT, 'figures', name + '.json'));
  if (!facts) warn(`figures/${name}.json is missing (a panel's facts)`);
  else if (typeof facts.bytes === 'number' && facts.bytes !== fileBytes) warn(`figures/${name}.json says ${facts.bytes} bytes, the drawing has ${fileBytes}: the facts are older than the drawing?`);
}
function scopeIds(svg, suffix) {
  const ids = new Set([...svg.matchAll(/\sid\s*=\s*(["'])([^"']+)\1/g)].map((m) => m[2]));
  if (!ids.size) return svg;
  const to = (id) => `${id}--${suffix}`;
  return svg
    .replace(/(\sid\s*=\s*)(["'])([^"']+)\2/g, (_m, a, q, id) => `${a}${q}${to(id)}${q}`)
    .replace(/url\(\s*(["']?)#([^"')\s]+)\1\s*\)/g, (m, _q, id) => (ids.has(id) ? `url(#${to(id)})` : m))
    .replace(/(\s(?:xlink:)?href\s*=\s*)(["'])#([^"']+)\2/g, (m, a, q, id) => (ids.has(id) ? `${a}${q}#${to(id)}${q}` : m))
    .replace(/(\saria-(?:labelledby|describedby)\s*=\s*)(["'])([^"']+)\2/g, (_m, a, q, list) => `${a}${q}${list.trim().split(/\s+/).map((id) => (ids.has(id) ? to(id) : id)).join(' ')}${q}`);
}
function scopeStyle(svg, name) {
  return svg.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (_m, open, css, close) => {
    css = css.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
    if (css.includes('@')) fail(`figures/${name}.svg: an @-rule in its <style> cannot be kept to the drawing; draw it without one`);
    return open + css.replace(/([^{}]+)\{([^{}]*)\}/g, (_r, sel, decl) => sel.split(',').map((s) => `.fig[data-fig="${name}"] ${s.trim()}`).join(', ') + ' {' + decl + '}') + close;
  });
}
function figSvg(name, file, n) {
  const raw = fs.readFileSync(file, 'utf8'), fileBytes = Buffer.byteLength(raw);
  let svg = raw.replace(/^﻿/, '').replace(/<\?xml[\s\S]*?\?>\s*/, '').replace(/<!DOCTYPE[^>]*>\s*/i, '').trim();
  if (!/^<svg\b/.test(svg)) fail(`figures/${name}.svg does not begin with <svg>`);
  if (/<script\b/i.test(svg)) fail(`figures/${name}.svg holds a script: a drawing on this page is static`);
  for (const t of tagsOf(svg)) if (/\son[a-z]+\s*=/i.test(t)) fail(`figures/${name}.svg has an event handler (${t.slice(0, 60)}): a drawing on this page is static`);
  if (TEX.test(svg)) fail(`figures/${name}.svg holds \\( or \\[: MathJax would typeset it into the drawing and break it; write plain text there`);
  if (/<(?:image|use|feImage)\b[^>]*\shref\s*=\s*"(?:https?:)?\/\//i.test(svg)) warn(`figures/${name}.svg loads something from another address`);
  if (n === 1) lintPanel(name, svg, fileBytes);
  svg = scopeStyle(scopeIds(svg, n === 1 ? name : `${name}-${n}`), name);
  figs.push({ name, kind: 'svg', bytes: Buffer.byteLength(svg), fileBytes });
  return `<div class="fig" data-fig="${name}">${svg}</div>`;
}
function figPicture(name, file, ext) {
  const buf = fs.readFileSync(file), size = ext === 'png' ? pngSize(buf) : webpSize(buf);
  if (!size) fail(`figures/${name}.${ext}: cannot read its size (is it a ${ext}?)`);
  const meta = readJsonIf(path.join(ROOT, 'figures', name + '.json')) || {};
  const alt = meta.alt || meta.ariaLabel || meta['aria-label'] || meta.label || '';
  if (!alt) warn(`figures/${name}.json gives no "alt" for the picture figures/${name}.${ext}: the <img> is described only by its name`);
  if (TEX.test(alt)) fail(`figures/${name}.json: its alt holds \\( or \\[, which would be typeset inside the attribute`);
  copies.set(`${name}.${ext}`, file);
  figs.push({ name, kind: ext, bytes: 0, fileBytes: buf.length });
  return `<div class="fig" data-fig="${name}"><img src="figures/${name}.${ext}" width="${size.w}" height="${size.h}" alt="${esc(alt || `Picture: ${name}`)}" loading="lazy" decoding="async"></div>`;
}
html = html.replace(SLOT_FIG, (_m, name) => {
  const n = (uses.get(name) || 0) + 1;
  uses.set(name, n);
  const svg = path.join(ROOT, 'figures', name + '.svg');
  if (fs.existsSync(svg)) return figSvg(name, svg, n);
  for (const ext of ['webp', 'png']) { const f = path.join(ROOT, 'figures', `${name}.${ext}`); if (fs.existsSync(f)) return figPicture(name, f, ext); }
  fail(`no figures/${name}.svg (nor .webp, .png) for <!--FIG ${name}-->: run the tool that draws it`);
});

// 5. every table in a box of its own
const WIDE_COLS = 9; // 9 columns at the least width (5.6em of 15 px each) fill the 756 px text column
const LONG = 40;     // a cell of more words than this (characters) is "long": it keeps a least width (page.css)
// tables whose rows hold paragraphs: on a phone each row is a card (page.css, "cards"), each cell headed by its
// column's name, which the build writes into the cell as <span class="ch" aria-hidden="true"> (not an attribute: a
// head may hold a formula, which MathJax typesets only in the text); elsewhere the span is not shown
const CARDS = new Set(['placement', 'interlacing', 'colour', 'characters', 'prints']);
// a link that is the whole of what its cell holds gets the class "cell-link": on a phone page.css makes the whole cell,
// 44 px high or more, its tap target; a cell that holds only links, with marks (a <span> of a few characters, such
// as a chip's ◆) and separators between them, gets the class "links": its links get a taller target there
// (a cell's text here runs on to the next cell, so it ends in its </td> or </th>)
const CELL_LINK_RE = /^(\s*<a\b)([^>]*)(>[\s\S]*?<\/a>\s*(?:<\/t[hd]>\s*)?)$/;
function cellLink(inner) {
  const bare = inner.replace(/<!--[\s\S]*?-->/g, '');
  const m = CELL_LINK_RE.exec(bare);
  if (!m || /<a\b/.test(m[3])) return inner;
  return m[1] + addClass(m[2], 'cell-link') + m[3];
}
const onlyLinks = (inner) => /<a\b/.test(inner) && !inner.replace(/<!--[\s\S]*?-->/g, '').replace(/<a\b[\s\S]*?<\/a>/g, '')
  .replace(/<span\b[^>]*>[^<]{0,40}<\/span>/g, '').replace(/<\/t[hd]>/g, '').replace(/[\s,;·|\/–-]|&nbsp;|&middot;/g, '');
function heads(body) {
  const row = (/<thead\b[^>]*>\s*(<tr\b[^>]*>[\s\S]*?<\/tr>)/.exec(body) || [])[1];
  if (!row || /\s(?:col|row)span\s*=/.test(row)) return null; // (one row of heads, one a column, or no cards)
  return [...row.matchAll(/<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => m[2].replace(/<!--[\s\S]*?-->/g, '').replace(/<br\s*\/?>/g, ' ').trim());
}
function markColumns(body, cardHeads) {
  // the first column's cells, with rowspans followed: the first cell of a row is in column 1 unless a rowspan from
  // above holds that column. A cell runs to the next cell or the end of its row.
  let carry = [], cols = 0, inHead = false;
  const out = body.replace(/<(?:thead|tbody|tfoot)\b[^>]*>|<tr\b[^>]*>[\s\S]*?<\/tr>/g, (row) => {
    if (!row.startsWith('<tr')) { carry = []; inHead = row.startsWith('<thead'); return row; } // (a rowspan ends with its row group)
    const next = carry.map((k) => Math.max(0, (k || 0) - 1));
    let col = 0;
    row = row.replace(/<(th|td)\b([^>]*)>([\s\S]*?)(?=<(?:th|td)\b|<\/tr>)/g, (_cell, tag, attrs, inner) => {
      while ((carry[col] || 0) > 0) col++;
      const span = Number((attrs.match(/\scolspan\s*=\s*["']?(\d+)/) || [])[1] || 1), down = Number((attrs.match(/\srowspan\s*=\s*["']?(\d+)/) || [])[1] || 1);
      const at = col;
      if (down > 1) for (let k = 0; k < span; k++) next[at + k] = down - 1;
      col += span;
      // (a long text in a column that a phone squeezes to its longest word would stand as a tall thin column)
      // (a comment goes first: a '>' inside one would end the tag-stripping there and count the rest of it as words)
      const words = inner.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]*>/g, '').replace(/&#?\w+;/g, 'x').replace(/\s+/g, ' ').trim().length;
      const cls = [at === 0 ? (span === 1 ? 'stick' : 'spans') : '', span === 1 && words > LONG ? 'long' : ''].filter(Boolean).join(' ');
      let cell = cellLink(inner);
      if (cell === inner && onlyLinks(inner)) attrs = addClass(attrs, 'links');
      if (cardHeads && at > 0 && span === 1 && cardHeads[at] && !inHead) cell = `<span class="ch" aria-hidden="true">${cardHeads[at]}</span>` + cell;
      return `<${tag}${cls ? addClass(attrs, cls) : attrs}>${cell}`;
    });
    // a cell that starts the row and spans columns (a row naming a family) cannot stay in sight itself, being as wide
    // as the table: its words can, in a span of their own
    row = row.replace(/(<(th|td)\b[^>]*\sclass\s*=\s*"(?:[^"]*\s)?spans(?:\s[^"]*)?"[^>]*>)([\s\S]*?)(<\/\2>)/, (_m, open, _t, inner, close) => `${open}<span class="keep-left">${inner}</span>${close}`);
    while ((carry[col] || 0) > 0) col++;
    cols = Math.max(cols, col);
    carry = next;
    return row;
  });
  return { body: out, cols };
}
let tableNo = 0, boxed = 0;
html = html.replace(/(<div\b[^>]*\bclass\s*=\s*"[^"]*\btable-wrap\b[^"]*"[^>]*>\s*)?(<table\b[^>]*>)([\s\S]*?<\/table>)/g, (_m, box, open, rest) => {
  tableNo++;
  if (/<table\b/i.test(rest)) warn(`table ${tableNo} holds another table: the box and the first column are set for the outer one only`);
  const name = (open.match(/data-table="([^"]+)"/) || [])[1] || `table ${tableNo}`;
  const cardHeads = CARDS.has(name) ? heads(rest) : null;
  if (CARDS.has(name) && !cardHeads) warn(`${name}: no single row of heads, so no cards on a phone`);
  let { body, cols } = markColumns(rest, cardHeads);
  const tag = /\sstyle\s*=\s*"/.test(open) ? open.replace(/(\sstyle\s*=\s*")/, `$1--cols:${cols};`) : open.replace(/^<table\b/, `<table style="--cols:${cols}"`);
  let label;
  const cap = /<caption\b([^>]*)>/.exec(body);
  if (cap) {
    let id = (cap[1].match(/\sid\s*=\s*"([^"]+)"/) || [])[1];
    if (!id) { id = `table-caption-${tableNo}`; body = body.replace(/<caption\b/, `<caption id="${id}"`); }
    label = `aria-labelledby="${id}"`;
  } else { label = `aria-label="${esc('Table: ' + name)}"`; warn(`${name} has no <caption>: its box is named "Table: ${name}"`); }
  if (box) return (cardHeads ? box.replace(/(\bclass\s*=\s*"[^"]*\btable-wrap\b)/, '$1 cards') : box) + tag + body;
  boxed++;
  return `<div class="table-wrap${cols >= WIDE_COLS ? ' wide' : ''}${cardHeads ? ' cards' : ''}" role="region" tabindex="0" ${label}>${tag}${body}</div>`;
});

// 6. links that leave the page's folder: absolute on the site's address
let madeAbsolute = 0;
html = html.replace(/(<a\b[^>]*?\shref\s*=\s*)(["'])(\.\.\/[^"']*)\2/g, (_m, a, q, href) => { madeAbsolute++; return `${a}${q}${new URL(href, SITE + SLUG + '/').href}${q}`; });

// leftovers, and formulas where MathJax would break the markup
{
  const left = html.match(/<!--\s*(?:FIG|TABLE)[\s:][^>]*-->/) || html.match(new RegExp(SLOT.source));
  if (left) fail(`a slot is left in the page: ${left[0]}`);
  const head = (html.match(/<head\b[\s\S]*?<\/head>/i) || [''])[0], title = (head.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i) || [])[1];
  if (title === undefined) warn('the page has no <title>');
  else if (TEX.test(title)) fail(`a formula stands in the <title>: ${title.trim()}`);
  for (const t of tagsOf(unprotected(html))) if (TEX.test(t)) fail(`a formula stands in an attribute, where MathJax would typeset it into the markup: ${t.slice(0, 140)}`);
}

// 7. formulas
const texBytes = [...unprotected(html).matchAll(/\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)/g)].reduce((s, m) => s + Buffer.byteLength(m[0]), 0);
const before = Buffer.byteLength(html);
html = renderHtml(html);
const formulas = renderHtml.lastCount, formulaBytes = Buffer.byteLength(html) - before + texBytes;
if (/\\[()[\]]/.test(unprotected(html).replace(/<[^>]*>/g, ''))) fail('a formula was not typeset (a \\( or \\[ without its other half?)');

// 8. the stylesheet, a glyph table for the formulas, an icon
// (its comments stay in src/page.css: they document the markup, which on the page would be weight, and text that
// looks like a slot)
const css = (fs.readFileSync(CSS, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/[ \t]+$/gm, '').replace(/\n{2,}/g, '\n').trim() + '\n' + MATH_CSS.trim() + '\n').replace(/<\/style/gi, '<\\/style');
if (html.includes('/*__INLINE_CSS__*/')) html = html.replace('/*__INLINE_CSS__*/', () => css);
else {
  let linked = false;
  html = html.replace(/<link\b[^>]*>\s*/gi, (t) => (/\srel\s*=\s*["']?stylesheet/i.test(t) && /\shref\s*=\s*["'][^"']*page\.css["']/i.test(t) ? ((linked = true), '') : t));
  if (!/<\/head>/i.test(html)) fail('the page has no </head> to put the stylesheet before');
  html = html.replace(/<\/head>/i, () => `<style>\n${css}</style>\n</head>`);
  if (!linked) warn('the page has neither /*__INLINE_CSS__*/ nor <link rel="stylesheet" href="page.css">: the stylesheet went before </head>');
}
if (!/<link\b[^>]*\srel\s*=\s*["']?(?:shortcut )?icon/i.test(html)) {
  // (without an icon of its own a browser asks the host for /favicon.ico, which is not there)
  html = html.replace(/<\/head>/i, () => `<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Cpath d='M2 12h28v8H2z' fill='%230072B2'/%3E%3Cpath d='M12 2h8v28h-8z' fill='%23D55E00'/%3E%3C/svg%3E">\n</head>`);
}
if (formulas) {
  if (!/<body\b[^>]*>/i.test(html)) fail('the page has no <body> to put the glyph table in');
  html = html.replace(/<body\b[^>]*>/i, (b) => b + '\n' + fontCacheHtml());
}

// ---- weight, and out ---------------------------------------------------------------------------------------------
const bytes = Buffer.byteLength(html), gz = zlib.gzipSync(Buffer.from(html), { level: 9 }).length;
const pictureBytes = [...copies.values()].reduce((s, f) => s + fs.statSync(f).size, 0), total = bytes + pictureBytes;
const svgBytes = figs.filter((f) => f.kind === 'svg').reduce((s, f) => s + f.bytes, 0), tableBytes = tables.reduce((s, t) => s + t.bytes, 0);
const noteBytes = tables.reduce((s, t) => s + t.notes, 0);
const cssBytes = Buffer.byteLength(css), glyphBytes = formulas ? Buffer.byteLength(fontCacheHtml()) : 0;
const heaviest = [...new Map(figs.filter((f) => f.kind === 'svg').map((f) => [f.name, f])).values()].sort((a, b) => b.fileBytes - a.fileBytes);
const report = {
  page: rel(path.join(OUT, 'index.html')), bytes, gzip: gz, pictureBytes, total, max: MAX,
  drawings: { inline: figs.filter((f) => f.kind === 'svg').length, distinct: heaviest.length, bytes: svgBytes, each: heaviest.map((f) => ({ name: f.name, bytes: f.fileBytes, uses: uses.get(f.name) })) },
  pictures: [...copies.keys()].sort().map((f) => ({ file: f, bytes: fs.statSync(copies.get(f)).size })),
  tables: { count: tableNo, boxedByBuild: boxed, fromSlots: tables.length, bytes: tableBytes, notesLeftOut: noteBytes, each: tables.map((t) => ({ name: t.name, bytes: t.bytes, notesLeftOut: t.notes })) },
  marks: { tagsHeldToPunctuation: glued, tagsHeldToTheWordBefore: held, swatchesHeldToNames: swatches, symbolsSpaced: spaced },
  formulas: { count: formulas, bytes: formulaBytes, glyphTable: glyphBytes },
  css: cssBytes, rest: bytes - svgBytes - tableBytes - formulaBytes - glyphBytes - cssBytes,
  slots: Object.fromEntries([...slotsUsed].sort()), linksMadeAbsolute: madeAbsolute, warnings,
};
if (warnings.length) { console.error(`build: ${warnings.length} warning${warnings.length > 1 ? 's' : ''}:`); for (const w of warnings) console.error('  - ' + w); }
if (opt.strict && warnings.length) fail('--strict: a warning stops the build');
if (total > MAX) fail(`the page weighs ${n0(total)} bytes (HTML ${n0(bytes)}, pictures ${n0(pictureBytes)}), over ${n0(MAX)}. Heaviest drawings: ${heaviest.slice(0, 5).map((f) => `${f.name} ${kb(f.fileBytes)}`).join(', ')}`);

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'index.html'), html);
const figOut = path.join(OUT, 'figures'), removed = [];
if (copies.size) fs.mkdirSync(figOut, { recursive: true });
for (const name of [...copies.keys()].sort()) fs.copyFileSync(copies.get(name), path.join(figOut, name));
if (fs.existsSync(figOut)) for (const f of fs.readdirSync(figOut).sort()) if (/\.(webp|png)$/.test(f) && !copies.has(f)) { fs.unlinkSync(path.join(figOut, f)); removed.push(f); }
if (opt.report) fs.writeFileSync(path.resolve(opt.report), JSON.stringify({ ...report, removed }, null, 2) + '\n');

const pct = (b) => (100 * b / bytes).toFixed(0).padStart(3) + ' %';
console.log(`built ${report.page}
  page        ${n0(bytes)} bytes (gzip ${n0(gz)}), pictures ${n0(pictureBytes)}: ${n0(total)} of ${n0(MAX)} allowed (${(100 * total / MAX).toFixed(1)} %)
  drawings    ${pct(svgBytes)}  ${n0(svgBytes)} bytes: ${report.drawings.inline} inline (${heaviest.length} distinct); ${copies.size} picture${copies.size === 1 ? '' : 's'} beside the page
  tables      ${pct(tableBytes)}  ${n0(tableBytes)} bytes: ${tableNo} table${tableNo === 1 ? '' : 's'}, ${boxed} boxed by the build${noteBytes ? `; ${n0(noteBytes)} bytes of notes (comments) left in their files` : ''}
  formulas    ${pct(formulaBytes + glyphBytes)}  ${n0(formulaBytes)} bytes for ${formulas}, glyph table ${n0(glyphBytes)}
  stylesheet  ${pct(cssBytes)}  ${n0(cssBytes)} bytes
  the rest    ${pct(report.rest)}  ${n0(report.rest)} bytes (text and markup)${heaviest.length ? `
  heaviest    ${heaviest.slice(0, 6).map((f) => `${f.name} ${kb(f.fileBytes)}${uses.get(f.name) > 1 ? ` ×${uses.get(f.name)}` : ''}`).join(', ')}` : ''}${report.pictures.length ? `
  pictures    ${report.pictures.map((p) => `${p.file} ${kb(p.bytes)}`).join(', ')}` : ''}
  marks       ${glued} status tag${glued === 1 ? '' : 's'} held to the punctuation beside ${glued === 1 ? 'it' : 'them'}, ${held} to the word before, ${swatches} swatch${swatches === 1 ? '' : 'es'} to ${swatches === 1 ? 'its name' : 'their names'}; ${spaced} symbol${spaced === 1 ? '' : 's'} with ∞∞ spaced
  slots       ${[...slotsUsed.values()].reduce((s, v) => s + v, 0)} filled from ${slotsUsed.size} file${slotsUsed.size === 1 ? '' : 's'}${madeAbsolute ? `; ${madeAbsolute} link${madeAbsolute === 1 ? '' : 's'} leaving the folder made absolute on ${SITE}` : ''}${removed.length ? `
  removed     ${removed.join(', ')} (copied by an earlier build, no longer shown)` : ''}
  warnings    ${warnings.length}`);
