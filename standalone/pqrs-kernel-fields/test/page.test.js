// page.test.js — the shell's files read as text (src/page.js, page.template.html, page.css, panel.js, address.js,
// tutorial.html): the template has what page.js looks up and what the build needs; the fixed interface is what
// page.js imports; the panel's TeX symbols; the layout's rules; nothing a build or a publish refuses.
// (What the page DOES is checked in a browser: dev/shell/check.mjs, and the gate's tools.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const hooks = new URL('../src/stubs/hooks.mjs', import.meta.url);
if (existsSync(hooks)) register(hooks.href);
const { PRESETS } = await import('../../pqrs-pillows/src/state.js');
const { KERNEL_KEYS, KERNEL } = await import('../src/kf/params.js');

const src = resolve(dirname(fileURLToPath(import.meta.url)), '../src');
const read = (f) => readFileSync(resolve(src, f), 'utf8');
const page = read('page.js'), template = read('page.template.html'), css = read('page.css'), tutorial = read('tutorial.html');
const panelJs = read('panel.js'), addressJs = read('address.js');
const count = (text, part) => text.split(part).length - 1;

test('every element page.js looks up by id is in the template, once', () => {
  const ids = new Set();
  for (const m of page.matchAll(/\$\('([\w-]+)'\)/g)) ids.add(m[1]);
  for (const m of page.matchAll(/\['([\w-]+)', '([\w-]+)'\]/g)) { ids.add(m[1]); ids.add(m[2]); }
  assert.ok(ids.size >= 18, `ids found: ${ids.size}`);
  for (const id of ids) assert.equal(count(template, `id="${id}"`), 1, `id="${id}"`);
  // the hidden bank of the panel's typeset symbols
  assert.equal(count(template, 'id="kf-syms"'), 1);
});

test('the template has the build\'s three slots once each, and the tutorial between its two markers, as src/tutorial.html has it', () => {
  for (const slot of ['/*__INLINE_CSS__*/', '/*__INLINE_JS__*/', '<!--__MATH_CACHE__-->']) assert.equal(count(template, slot), 1, slot);
  assert.ok(template.startsWith('<!doctype html>'));
  assert.match(template, /<html lang="en" data-page="pqrs-kernel-fields">/);
  const A = '<!-- TUTORIAL:BEGIN -->', B = '<!-- TUTORIAL:END -->', a = template.indexOf(A), b = template.indexOf(B);
  assert.ok(a > 0 && b > a, 'TUTORIAL:BEGIN before TUTORIAL:END');
  assert.equal(count(template, A), 1);
  assert.equal(count(template, B), 1);
  const tut = template.indexOf('<section id="tutorial"');
  assert.ok(tut > 0 && tut < a && template.indexOf('</section>', b) > b, 'the markers lie inside the Tutorial tab');
  assert.equal(template.slice(a + A.length, b).trim(), tutorial.trim(), 'the template holds src/tutorial.html as it is (node dev/shell/paste-tutorial.mjs)');
});

test('the shell: title, the one sentence, the presets in order, the quiet field, two tabs; nothing of the journey, the table or the chainmail', () => {
  assert.match(template, /<title>PQRS kernel fields<\/title>/);
  assert.match(template, /<h1>PQRS kernel fields<\/h1>/);
  assert.ok(template.includes('A pattern with exactly the symmetry PQRS: a radial kernel at every image of its four cone points, with \\(n\\) arms at a point of order \\(n\\). Move any card, or the kernel.'));
  const chips = [...template.matchAll(/class="chip"[^>]*data-sig="(\d{4})"/g)].map((m) => m[1]);
  assert.deepEqual(chips, PRESETS);
  assert.deepEqual(['2222', '3333', '2223', '2345', '4444'], PRESETS);
  assert.ok(template.includes('placeholder="or type four orders: 2346"'));
  assert.deepEqual([...template.matchAll(/data-tab="(\w+)"/g)].map((m) => m[1]), ['play', 'tutorial']);
  for (const gone of ['id="journey"', 'id="j-range"', 'id="pillows"', 'id="chain"', 'id="chain-key"', 'id="pat-key"', 'pq-jchip']) assert.ok(!template.includes(gone), gone);
  for (const gone of ['setJourney', 'journeyTo', 'createTimeline', 'bakePrint', 'createPrint3d', 'setChain', 'fillTable']) assert.ok(!page.includes(gone), `page.js: ${gone}`);
  // the panes, the panel and the cards in one grid; the cards keep pillows' host
  assert.match(template, /class="panes play-panes pq-panes kf-panes"/);
  assert.match(template, /<section class="pane kf-panel" id="kf-panel"/);
  assert.match(template, /class="pq-cards" id="cards"/);
  for (const id of ['pane2', 'pat-wrap', 'pattern', 'pane', 'surf-wrap', 'view', 'reset-view', 'tab-play', 'tab-tutorial']) assert.equal(count(template, `id="${id}"`), 1, id);
});

test('what page.js imports is there, and it is the fixed interface', () => {
  const froms = [...page.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
  assert.ok(froms.length >= 12, `${froms.length} imports`);
  for (const f of froms) assert.ok(existsSync(resolve(src, f)) || existsSync(resolve(src, 'stubs', f)), f);
  const wants = {
    './kf/params.js': ['DEFAULT_LOOK', 'normalizeLook'],
    './kf/data.js': ['fieldData'],
    './pattern/glue.js': ['createPatternGlue'],
    './surface/pane.js': ['createSurfacePane'],
    './surface/show.js': ['showSurface', 'resetSurface'],
    './surface/model.js': ['createSurfaceModel'],
    './region.js': ['tracksOf', 'allowed', 'limit', 'playStep', 'rangesOf'],
    './panel.js': ['createPanel'],
    './address.js': ['toHash', 'fromHash'],
  };
  for (const [file, names] of Object.entries(wants)) {
    const m = page.match(new RegExp(`import \\{([^}]+)\\} from '${file.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}'`));
    assert.ok(m, `page.js imports ${file}`);
    for (const n of names) assert.ok(m[1].split(',').map((x) => x.trim()).includes(n), `${file}: ${n}`);
  }
  assert.match(page, /const SURFACE = (true|false);/, 'the Surface has ONE switch');
  // the stand-ins are never imported by name: the dev build and the tests put them in place
  assert.ok(!/from '\.\/stubs\//.test(page) && !/stubs\//.test(panelJs) && !/stubs\//.test(addressJs));
});

test('one theme, the light one: the template says so, and page.css puts the shared sheets\' dark values back', () => {
  assert.match(template, /<meta name="color-scheme" content="light">/);
  const dark = css.slice(css.indexOf('@media (prefers-color-scheme: dark)'));
  for (const v of ['--ink: #1a1a1f', '--ground: #ffffff', '--hairline: #e5e5ea', '--muted: #52514a', '--accent: #0f766e']) assert.ok(dark.includes(v), v);
  const shared = readFileSync(resolve(src, '../../classification-of-surfaces/src/styles.css'), 'utf8');
  const names = [...shared.slice(shared.indexOf('@media (prefers-color-scheme: dark)')).split('}')[0].matchAll(/(--[\w-]+):/g)].map((m) => m[1]);
  assert.ok(names.length >= 8, 'the shared dark values');
  for (const n of names) assert.ok(dark.includes(`${n}:`), `${n} put back`);
});

test('the panel\'s four symbols are typeset at build time: the template\'s bank holds KERNEL[k].tex for each slider', () => {
  const bank = template.slice(template.indexOf('id="kf-syms"'), template.indexOf('</div>', template.indexOf('id="kf-syms"')));
  assert.match(template, /<div id="kf-syms" hidden>/);
  for (const k of KERNEL_KEYS) assert.ok(bank.includes(`<span data-sym="${k}">\\(${KERNEL[k].tex}\\)</span>`), k);
});

test('the layout: three columns from 1100 px, the panel under the cards below; phones as pillows; 44 px targets', () => {
  assert.match(css, /\.handles-app\.kf-app \{[^}]*max-width: 1320px/);
  assert.match(css, /\.play-panes\.pq-panes\.kf-panes \{[^}]*grid-template-areas: "pat surf" "cards cards" "kern kern"/);
  const wide = css.slice(css.indexOf('@media (min-width: 1100px)'));
  assert.match(wide, /grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\) 300px;[^}]*grid-template-areas: "pat surf kern" "cards cards cards"/);
  const phone = css.slice(css.indexOf('@media (max-width: 640px)'));
  assert.ok(phone.includes('"pat surf" "cards cards" "kern kern"'), 'phones: the panes side by side, then the cards, then the panel');
  for (const sel of ['.kf-segbtn', '.kf-pal']) assert.match(css, new RegExp(`\\${sel} \\{[^}]*min-height: 44px`), sel);
  assert.match(css, /\.kf-srow \{[^}]*min-height: 44px/);
  assert.match(css, /\.kf-swrap input\[type="range"\] \{[^}]*height: 44px[^}]*font-size: 16px/);
  // a card off its track: its rail and its number, from data-off (set by page.js)
  assert.ok(css.includes('.pq-card[data-off="1"] label.pq-srow input[type="range"]::-webkit-slider-runnable-track'));
  assert.ok(page.includes("root.dataset.off = off") && page.includes("'--t0'") && page.includes("'--t1'"));
});

test('the tutorial: six sections in order, in TeX between \\( \\) and \\[ \\], balanced', () => {
  const ids = [...tutorial.matchAll(/<section class="tut-sec" id="([\w-]+)">/g)].map((m) => m[1]);
  assert.deepEqual(ids, ['tut-field', 'tut-jumps', 'tut-reference', 'tut-radii', 'tut-region', 'tut-play']);
  const heads = [...tutorial.matchAll(/<h2>([^<]+)<\/h2>/g)].map((m) => m[1]);
  // (verification round, Sun 29 Nov 2026: §2 "Why the field cannot jump", the referee's n4, since the cards' numbers do
  // change at a twin exchange; §5 now first says what a card's Length and Twist are, m6)
  assert.deepEqual(heads, ['1. The field', '2. Why the field cannot jump', '3. The arms’ reference, and the turn it owes'.replace('’', "'"), '4. Own radii', '5. The cards, the region, and the tracks', '6. Play']);
  // (a TeX line break with its space, \\[6pt], is not a delimiter)
  const delims = (re) => (tutorial.match(re) || []).length;
  assert.equal(delims(/(?<!\\)\\\(/g), delims(/(?<!\\)\\\)/g));
  assert.equal(delims(/(?<!\\)\\\[/g), delims(/(?<!\\)\\\]/g));
  assert.ok(delims(/(?<!\\)\\\[/g) >= 3, 'display formulas');
  // no math in Unicode where TeX is meant: no bare Greek letters in the text
  assert.ok(!/[α-ω]/.test(tutorial.replace(/\\\(.*?\\\)|\\\[[\s\S]*?\\\]/g, '')), 'Greek letters only inside TeX');
  // a '<' inside TeX would be read as a tag: written \lt
  for (const m of tutorial.matchAll(/\\\((.*?)\\\)/g)) assert.ok(!m[1].includes('<'), m[1]);
});

/** Every text file of the page that ships: the template, the CSS, and every module page.js bundles from src/. */
function shipped() {
  const out = [['page.template.html', template], ['page.css', css], ['tutorial.html', tutorial]];
  const walk = (dir) => { for (const n of readdirSync(dir)) { const p = join(dir, n); if (statSync(p).isDirectory()) walk(p); else if (/\.m?js$/.test(n)) out.push([p.slice(src.length + 1), readFileSync(p, 'utf8')]); } };
  walk(src);
  return out;
}

test('nothing a build or a publish refuses, in any file of src/ (the stand-ins too)', () => {
  for (const tag of ['<img', '<link', '<iframe', '<video', '<audio', '<object', '<embed', '<script src']) assert.ok(!template.includes(tag), tag);
  assert.equal(count(template, '<script'), 1);
  assert.equal(count(template, '<style'), 1);
  assert.ok(!/url\(/.test(css) && !/@import/.test(css), 'no url() and no @import in page.css');
  const allowed = ['https://spacesheep.dev/@yaroslavvb/', 'https://yaroslavvb.github.io/animated-groups-fable/', 'http://www.w3.org/2000/svg'];
  for (const [name, text] of shipped()) {
    // (generated copies of sibling files are their owners' to keep on the build's allow-list; the words are checked everywhere)
    if (!/\.gen\.js$|make-.*\.mjs$/.test(name)) for (const m of text.matchAll(/\b(?:https?|wss?|ftp):\/\/[^\s"'`<>)\\]+/g)) assert.ok(allowed.some((a) => m[0].startsWith(a)), `${name}: ${m[0]}`);
    for (const word of ['recorder', 'recording', 'transcript']) assert.ok(!text.toLowerCase().includes(word), `${name}: the word "${word}"`);
  }
  // the shell's own script text: no '<' directly before a tag name the build refuses (e.g. "i<source")
  for (const [name, text] of [['page.js', page], ['panel.js', panelJs], ['address.js', addressJs]]) {
    assert.ok(!/<(?:img|iframe|video|audio|source|object|embed|link|script)\b/i.test(text), `${name}: a '<' before a tag name`);
  }
});
