// page.test.js — the shell's files read as text (src/page.js, page.template.html, page.css, cards.js,
// pattern-glue.js): the template has what page.js looks up and what the build needs; nothing a publish would refuse.
// (What the page DOES is checked in a browser: dev/shell/check.mjs and tools/check.mjs.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRESETS } from '../src/state.js';

const src = resolve(dirname(fileURLToPath(import.meta.url)), '../src');
const read = (f) => readFileSync(resolve(src, f), 'utf8');
const page = read('page.js'), template = read('page.template.html'), css = read('page.css');
const count = (text, part) => text.split(part).length - 1;

test('every element page.js looks up by id is in the template, once', () => {
  const ids = new Set();
  for (const m of page.matchAll(/\$\('([\w-]+)'\)/g)) ids.add(m[1]);
  for (const m of page.matchAll(/\['([\w-]+)', '([\w-]+)'\]/g)) { ids.add(m[1]); ids.add(m[2]); }
  assert.ok(ids.size >= 20, `ids found: ${ids.size}`);
  for (const id of ids) assert.equal(count(template, `id="${id}"`), 1, `id="${id}"`);
});

test('the template has the build\'s three slots once each, and the tutorial\'s two markers in order', () => {
  for (const slot of ['/*__INLINE_CSS__*/', '/*__INLINE_JS__*/', '<!--__MATH_CACHE__-->']) assert.equal(count(template, slot), 1, slot);
  assert.ok(template.startsWith('<!doctype html>'));
  const a = template.indexOf('<!-- TUTORIAL:BEGIN -->'), b = template.indexOf('<!-- TUTORIAL:END -->');
  assert.ok(a > 0 && b > a, 'TUTORIAL:BEGIN before TUTORIAL:END');
  assert.equal(count(template, '<!-- TUTORIAL:BEGIN -->'), 1);
  assert.equal(count(template, '<!-- TUTORIAL:END -->'), 1);
  const tut = template.indexOf('<section id="tutorial"');
  assert.ok(tut > 0 && tut < a && template.indexOf('</section>', b) > b, 'the markers lie inside the Tutorial tab');
});

test('the shell: title, the one sentence, the presets in order, the quiet field, two tabs, the journey\'s words', () => {
  assert.match(template, /<title>PQRS pillows<\/title>/);
  assert.match(template, /<h1>PQRS pillows<\/h1>/);
  assert.ok(template.includes('The orbifold PQRS is two pillows joined along a loop, in three ways: each way to pair its four cone points has its own colour, Length and Twist. Move any of them.'));
  const chips = [...template.matchAll(/class="chip"[^>]*data-sig="(\d{4})"/g)].map((m) => m[1]);
  assert.deepEqual(chips, PRESETS);
  assert.ok(template.includes('placeholder="or type four orders: 2346"'));
  assert.deepEqual([...template.matchAll(/data-tab="(\w+)"/g)].map((m) => m[1]), ['play', 'tutorial']);
  // the journey is one move: two ends, two buttons (Join, Part), no stop between
  assert.ok(template.includes('<span>surface</span><span>open crowns</span>'));
  assert.match(template, /id="j-left"[^>]*>Join</);
  assert.match(template, /id="j-right"[^>]*>Part</);
  for (const word of ['Zip', 'Unzip']) assert.ok(!page.includes(`'${word}'`), `no second stage: ${word}`);
  assert.ok(page.includes('journeyTo(2)') && page.includes('journeyTo(0)'), 'one press runs the whole way');
  // the journey's own choice of loop: three chips, in the cards' order
  assert.deepEqual([...template.matchAll(/class="pq-jchip"[^>]*data-part="(\d)"/g)].map((m) => m[1]), ['1', '2', '3']);
});

test('what page.js imports is there', () => {
  const froms = [...page.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
  assert.ok(froms.length >= 8);
  for (const f of froms) assert.ok(existsSync(resolve(src, f)), f);
  for (const name of ['createSurfaceModel', 'createSurfacePane', 'createPrint3d', 'createPatternGlue', 'createCards', 'shareHash']) assert.ok(page.includes(name), name);
  assert.match(page, /const SURFACE = (true|false);/, 'the Surface has ONE switch');
});

test('nothing a build or a publish refuses', () => {
  for (const tag of ['<img', '<link', '<iframe', '<video', '<audio', '<object', '<embed', '<script src']) assert.ok(!template.includes(tag), tag);
  assert.equal(count(template, '<script'), 1);
  assert.equal(count(template, '<style'), 1);
  assert.ok(!/url\(/.test(css) && !/@import/.test(css), 'no url() and no @import in page.css');
  const allowed = ['https://spacesheep.dev/@yaroslavvb/', 'https://yaroslavvb.github.io/animated-groups-fable/'];
  for (const [name, text] of [['page.template.html', template], ['page.js', page], ['page.css', css], ['cards.js', read('cards.js')], ['pattern-glue.js', read('pattern-glue.js')]]) {
    for (const m of text.matchAll(/\b(?:https?|wss?|ftp):\/\/[^\s"'<>)]+/g)) assert.ok(allowed.some((a) => m[0].startsWith(a)), `${name}: ${m[0]}`);
    for (const word of ['recorder', 'recording', 'transcript']) assert.ok(!text.toLowerCase().includes(word), `${name}: the word "${word}"`);
  }
});

test('phones: the panes stay side by side, fields are 16 px, sliders 44 px tall', () => {
  assert.match(css, /\.play-panes\.pq-panes \{[^}]*grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\)/);
  const phone = css.slice(css.indexOf('@media (max-width: 640px)'));
  assert.ok(phone.includes('"pat surf"'), 'two columns on a phone too');
  assert.ok(!/grid-template-columns: minmax\(0, 1fr\);[^}]*\}[^}]*\.pq-panes/.test(phone));
  assert.match(css, /\.pq-swrap input\[type="range"\] \{[^}]*height: 44px/);
  assert.match(css, /\.pq-card-head \{[^}]*min-height: 44px/);
  assert.match(css, /\.pq-swrap input\[type="range"\] \{[^}]*font-size: 16px/);
});

test('the "Voronoi chainmail" box: in the Pattern pane\'s head, named so, TICKED (as "smooth" is); its key; the hooks the gate uses', () => {
  // (his ask, Tue 1 Dec 2026: '"voronoi" and "smooth" should be the default settings of on'; till then both were
  // unticked. The shell stands as the page will: nothing flashes before the script has opened the address.)
  const head = template.slice(template.indexOf('id="pane2"'), template.indexOf('id="pat-wrap"'));
  assert.match(head, /<label class="pq-check" for="chain"><input type="checkbox" id="chain" checked><span>Voronoi chainmail<\/span><\/label>/);
  assert.match(template, /<label class="pq-check" for="smooth"><input type="checkbox" id="smooth" checked><span>smooth<\/span><\/label>/);
  assert.ok(!/id="(fix|link)"[^>]*checked/.test(template), 'nothing is held and nothing linked when the page opens');
  assert.match(template, /<div class="pq-key" id="pat-key"[^>]*hidden>/);
  assert.ok(!/<div class="pq-key" id="chain-key"[^>]*hidden/.test(template), 'the chainmail\'s key is the one shown');
  assert.match(template, /id="surf-sub">smooth: a sphere/);
  assert.equal(read('state.js').includes('chain: true, link: false, smooth: true'), true, 'DEFAULT_UI says so');
  // (the four cone points' own key moved out of it: it is the legend now, shown with either print)
  const chainKey = template.slice(template.indexOf('id="chain-key"'), template.indexOf('id="journey"'));
  assert.ok(chainKey.includes('id="link"') && chainKey.includes('id="chain-how"') && !chainKey.includes('pq-sym'));
  for (const name of ['applyChain', 'setChain', 'chainInfo', 'chainProbe']) assert.ok(page.includes(name), name);
  assert.ok(read('pattern-glue.js').includes("chainCanvas.className = 'pq-chain'") && css.includes('canvas.pq-chain'));
  assert.ok(css.includes('.pq-key[hidden]'), 'a hidden key is not shown (the class sets display)');
});

test('a Twist that plays: the cards tell the page, the page runs it through its one door and stops it for anything else', () => {
  for (const name of ['onPlay: (key) => togglePlay(key)', 'onGrab: () => stopPlay()', 'turnTwist(state, step)', 'function haltPlay()', 'function stopPlay()', 'play: true', 'steady: !!playing', 'if (play && !opts.play) haltPlay();', "if (tab !== 'play') stopPlay();"]) assert.ok(page.includes(name), name);
  assert.ok(existsSync(resolve(src, 'play.js')));
  const cards = read('cards.js');
  assert.ok(cards.includes("el('button', 'pq-slabel pq-play')") && cards.includes('setPlaying'));
  for (const rule of ['.pq-play {', '.pq-play-ico {', '.pq-play[aria-pressed="true"] .pq-play-ico']) assert.ok(css.includes(rule), rule);
  // the play is not in the address: only the Twist it stops at is
  assert.ok(!/play=/.test(read('state.js')));
});

test('the symbols: a legend under the Pattern pane, and the template\'s own cone points drawn as symbols', () => {
  // his ask (Sun 29 Nov 2026): "Use the symbols as much as possible instead of P3, Q3, R3, S3, I want to have a legend"
  const legend = template.slice(template.indexOf('id="sym-key"'), template.indexOf('id="pat-key"'));
  assert.deepEqual([...legend.matchAll(/<i class="pq-sym" data-cone="(\d)" data-name=""><\/i><span id="key-cone-(\d)">/g)].map((m) => m[1] + m[2]), ['00', '11', '22', '33']);
  assert.ok(!/id="sym-key"[^>]*hidden/.test(template), 'the legend is always shown');
  // the journey's three chips: PQ|RS, PR|QS, PS|QR, in symbols
  const chips = [...template.matchAll(/class="pq-jname">(.*?)<\/span><\/button>/g)].map((m) => [...m[1].matchAll(/data-cone="(\d)"/g)].map((x) => x[1]).join(''));
  assert.deepEqual(chips, ['0123', '0213', '0312']);
  // page.js dresses them, hands the cards and the Surface pane the way to draw one, and writes the table and the keys with it
  for (const part of ["document.querySelectorAll('i.pq-sym[data-cone]')", 'symbolOf: (f, name) => symbolHtml(f, name)', 'symbol: (f, name) => symbolHtml(f, name)', 'map(sym)']) assert.ok(page.includes(part), part);
  assert.ok(css.includes('.pq-sym') && css.includes('.pq-vh') && css.includes('--pq-cone-0: #0072B2'));
});
