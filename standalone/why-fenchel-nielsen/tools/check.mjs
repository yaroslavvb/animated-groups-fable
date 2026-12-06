#!/usr/bin/env node
// check.mjs — the built tutorial in headless Chrome, on a desktop and on a phone.
//
//   node tools/check.mjs                      the build in ../../docs/why-fenchel-nielsen, served here
//   node tools/check.mjs --url <address>      a live copy (GitHub Pages, or the Spacesheep viewer: the page is then
//                                             looked for in the viewer's frame)
//   node tools/check.mjs --links              also opens the three links to a state of the Fenchel–Nielsen page and
//                                             holds what the page then shows to the numbers in the tutorial's table,
//                                             and the link to Pairs of pants
//   --shots <dir>                             keeps a picture of each width there
//
// Exit code 1 if a check fails. Needs Chrome and Playwright (PLAYWRIGHT_MJS, CHROME_BIN as in the page's own tools).
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PAGE, SIMPLE } from './states.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..', '..', '..', 'docs', 'why-fenchel-nielsen');
const PLAYWRIGHT = process.env.PLAYWRIGHT_MJS || `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const args = process.argv.slice(2), opt = { links: args.includes('--links') };
for (let i = 0; i < args.length; i++) if (args[i] === '--url' || args[i] === '--shots') opt[args[i].slice(2)] = args[++i];
const facts = JSON.parse(fs.readFileSync(path.join(here, 'facts.json'), 'utf8'));
const TYPES = { '.html': 'text/html; charset=utf-8', '.webp': 'image/webp' };
const server = http.createServer((req, res) => {
  if (req.url.startsWith('/favicon')) { res.writeHead(204).end(); return; }
  const f = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  fs.readFile(f, (err, buf) => { if (err) { res.writeHead(404).end(); return; } res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(buf); });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const address = opt.url || `http://127.0.0.1:${server.address().port}/`;
const { chromium } = await import(pathToFileURL(PLAYWRIGHT).href);
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--hide-scrollbars'] });
let failed = 0, passed = 0;
const ok = (cond, what, got = '') => { if (cond) passed++; else { failed++; console.log('FAIL ' + what + (got !== '' ? ' — ' + (typeof got === 'string' ? got : JSON.stringify(got)) : '')); } };
const num = (v, d) => v.toFixed(d).replace('-', '−');
// (a link to a state names the print its picture shows, the chainmail, as build.mjs writes it: an address with no print
// in it opens in the Jets since Sat 5 Dec 2026)
const linkOf = (a) => PAGE + '#' + a + (/(^|&)print=/.test(a) ? '' : '&print=chain');

try {
  for (const [name, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 390, height: 844 }]]) {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: name === 'phone' ? 2 : 1 });
    const page = await ctx.newPage(), errs = [];
    page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(address, { waitUntil: 'load', timeout: 60000 });
    // (inside the Spacesheep viewer the page is in a frame of its own origin)
    let doc = page.mainFrame();
    for (let i = 0; i < 40 && opt.url && /spacesheep\.dev/.test(opt.url); i++) { const f = page.frames().find((x) => /spacesheep\.app/.test(x.url())); if (f) { doc = f; break; } await page.waitForTimeout(250); }
    await doc.waitForSelector('h1', { timeout: 30000 });
    // (pictures below the fold load when they are scrolled to)
    await doc.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 700) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); } scrollTo(0, 0); for (const im of document.images) if (!im.complete) await new Promise((r) => { im.onload = im.onerror = r; }); });
    const r = await doc.evaluate(() => {
      const q = (s) => [...document.querySelectorAll(s)], de = document.documentElement, text = document.body.innerText;
      return {
        title: document.title, h1: (document.querySelector('h1') || {}).textContent, sideways: de.scrollWidth - de.clientWidth, width: de.clientWidth,
        body: parseFloat(getComputedStyle(document.body).fontSize),
        imgs: [...document.images].map((i) => ({ src: i.currentSrc.split('/').pop(), w: i.naturalWidth, shown: i.getBoundingClientRect().width, alt: i.alt.length })),
        figs: q('.fig > svg').map((s) => ({ label: (s.getAttribute('aria-label') || '').length, paths: s.querySelectorAll('path').length, w: s.getBoundingClientRect().width, texts: s.querySelectorAll('text').length })),
        names: q('.lb').length, namesShownInSliders: q('.discs.three:not(.stack) .lb').filter((e) => getComputedStyle(e).display !== 'none').length,
        math: q('.mjx-i, .mjx-d').map((m) => { const s = m.querySelector('svg'); return s ? s.getBoundingClientRect().width : 0; }),
        glyphs: !!document.getElementById('MJX-SVG-global-cache'), uses: q('.mjx-i use, .mjx-d use').slice(0, 400).every((u) => { const id = (u.getAttribute('xlink:href') || u.getAttribute('href') || '').slice(1); return !id || !!document.getElementById(id); }),
        raw: /\\\(|\\\[|\{\{|FIG:/.test(text),
        table: q('[data-ss-id="table-charts"] tbody tr').map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent.trim())),
        stateLinks: q('[data-ss-id="table-charts"] tbody th a').map((a) => a.href),
        links: q('a').map((a) => a.getAttribute('href') || ''), ids: q('[data-ss-id]').map((e) => e.getAttribute('data-ss-id')),
        widest: Math.max(...q('main *').filter((e) => !e.closest('.table-wrap, .mjx-d, svg')).map((e) => e.getBoundingClientRect().right)),
        columns: { stack: getComputedStyle(document.querySelector('.discs.stack')).gridTemplateColumns.split(' ').length, sliders: getComputedStyle(document.querySelector('.discs.three:not(.stack)')).gridTemplateColumns.split(' ').length },
        scripts: document.scripts.length, words: text.split(/\s+/).filter(Boolean).length,
      };
    });
    const at = `${name}: `;
    ok(r.title === 'Why Fenchel–Nielsen' && r.h1 === 'Why Fenchel–Nielsen', at + 'the title', [r.title, r.h1]);
    ok(errs.length === 0, at + 'nothing in the console', errs.slice(0, 3));
    ok(r.sideways <= 0, at + 'the page does not scroll sideways', r.sideways);
    ok(r.widest <= r.width + 0.5, at + 'nothing reaches past the right edge', r.widest);
    ok(r.body >= 16, at + 'reading text is 16 px or more', r.body);
    ok(r.imgs.length === 1 && r.imgs[0].w === facts.shot.w && r.imgs[0].alt > 100 && r.imgs[0].shown > 300, at + 'the picture of the page is there, with its words', r.imgs);
    ok(r.figs.length === 11 && r.figs.every((f) => f.label > 60 && f.paths >= 3 && f.w > 90 && f.texts === 0), at + 'eleven drawings, each described, none with text that shrinks', r.figs.map((f) => [f.label, f.paths, Math.round(f.w), f.texts]));
    ok(r.names >= 20, at + 'the names stand over the drawings', r.names);
    ok(name === 'phone' ? r.namesShownInSliders === 0 : r.namesShownInSliders >= 8, at + 'names in the six small pictures: shown on a desktop, left to the key on a phone', r.namesShownInSliders);
    ok(r.math.length >= 50 && r.math.every((w) => w > 0) && r.glyphs && r.uses, at + 'every formula is typeset', [r.math.length, r.math.filter((w) => !(w > 0)).length, r.glyphs, r.uses]);
    ok(!r.raw, at + 'no formula or placeholder left as typed');
    ok(r.scripts === 0 || !!opt.url, at + 'the page runs no script', r.scripts);
    const want = ['A', 'B', 'C'].map((k) => facts.ways[k].cards.flatMap((c) => [num(c.len, 2), num(c.tw, 3)]));
    ok(JSON.stringify(r.table) === JSON.stringify(want), at + 'the table holds the numbers read off the page', r.table);
    ok(r.stateLinks.length === 3 && r.stateLinks.every((h, i) => h === linkOf(facts.ways['ABC'[i]].address)), at + 'the three links are the three states, each in the chainmail', r.stateLinks.map((h) => h.length));
    ok(r.links.every((h) => /^https:\/\//.test(h)), at + 'every link leads somewhere', r.links.filter((h) => !/^https:\/\//.test(h)));
    ok(new Set(r.ids).size === r.ids.length && r.ids.length >= 40, at + 'every block has a name of its own for comments', r.ids.length);
    ok(name === 'phone' ? r.columns.stack === 1 && r.columns.sliders === 3 : r.columns.stack === 3 && r.columns.sliders === 3, at + 'the three ways stand side by side on a desktop and one under another on a phone', r.columns);
    if (name === 'desktop') console.log(`about ${r.words} words on the page`);
    if (opt.shots) { fs.mkdirSync(opt.shots, { recursive: true }); await page.screenshot({ path: path.join(opt.shots, `${name}.png`), fullPage: !opt.url || !/spacesheep\.dev/.test(opt.url) }); }
    await ctx.close();
  }
  // ---- the links to a state: what the Fenchel–Nielsen page shows when one is opened
  if (opt.links) {
    for (const k of ['A', 'B', 'C']) {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      const page = await ctx.newPage();
      await page.goto(linkOf(facts.ways[k].address), { waitUntil: 'load', timeout: 60000 });
      await page.waitForFunction(() => window.fn && !window.fn.state().moving, null, { timeout: 30000 });
      await page.waitForTimeout(800);
      const got = await page.evaluate(() => ({ sig: window.fn.state().sig, print: window.fn.state().print, cards: Array.from(document.querySelectorAll('.card')).map((c) => [Number(c.querySelector('input[id^=len]').value), Number(c.querySelector('input[id^=tw]').value)]) }));
      const want = facts.ways[k].cards.map((c) => [c.len, c.tw]);
      ok(got.sig === 'o33' && got.print === 'chain' && got.cards.length === 2 && got.cards.every((c, i) => Math.abs(c[0] - want[i][0]) < 0.006 && Math.abs(c[1] - want[i][1]) < 0.0006), `the link to the way ${k} opens o33 in the chainmail with the table's numbers`, got);
      await ctx.close();
    }
    // (and the page in three steps, opened on the donut)
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(SIMPLE, { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => window.fn && !window.fn.state().moving, null, { timeout: 30000 });
    const sig = await page.evaluate(() => window.fn.state().sig);
    ok(sig === 'o33', 'the link to Pairs of pants opens it on o33', sig);
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
console.log(`${passed} checks passed, ${failed} failed (${opt.url || 'the local build'})`);
process.exit(failed ? 1 : 0);
