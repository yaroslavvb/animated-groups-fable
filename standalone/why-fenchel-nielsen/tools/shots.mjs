#!/usr/bin/env node
// shots.mjs — the tutorial's pictures of the Fenchel–Nielsen page itself, taken from the built page
// (../fenchel-nielsen/site/index.html) in headless Chrome, and what the tutorial says about the page, read off it.
//
//   node tools/shots.mjs            -> img/page-o33.webp, tools/facts.json
//
// facts.json holds what the tutorial quotes: the cards' numbers under each of the three ways of cutting o33, the
// page's own count line, how much of the pattern a Cut changed (as the page's own check counts it: pixels whose
// colour differs by more than 24 of 765) and whether the pattern came back after a full turn of each Twist.
// Needs cwebp on the PATH (brew install webp) and Chrome; PLAYWRIGHT_MJS / CHROME_BIN as in the page's own tools.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..', '..', 'fenchel-nielsen', 'site'), img = path.join(here, '..', 'img');
const PLAYWRIGHT = process.env.PLAYWRIGHT_MJS || `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
fs.mkdirSync(img, { recursive: true });
const server = http.createServer((req, res) => {
  if (req.url.startsWith('/favicon')) { res.writeHead(204).end(); return; }
  fs.readFile(path.join(root, 'index.html'), (err, buf) => { if (err) { res.writeHead(404).end(); return; } res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(buf); });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const { chromium } = await import(pathToFileURL(PLAYWRIGHT).href);
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--hide-scrollbars'] });
const base = `http://127.0.0.1:${server.address().port}/index.html`;
let bad = 0;
const rest = async (page) => { for (let i = 0; i < 80; i++) { await page.waitForTimeout(150); if (!(await page.evaluate(() => window.fn.state().moving))) break; } await page.waitForTimeout(600); };
async function open(hash, { w = 1120, h = 900, dpr = 2 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, colorScheme: 'light' });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') { bad++; console.log('CONSOLE ERROR', m.text()); } });
  page.on('pageerror', (e) => { bad++; console.log('PAGE ERROR', e.message); });
  await page.goto(base + '#' + hash, { waitUntil: 'load' });
  await rest(page);
  return { ctx, page };
}
const cards = (page) => page.evaluate(() => Array.from(document.querySelectorAll('.card')).map((c) => ({ who: c.querySelector('.card-pick').innerText.replace(/\s+/g, ' ').trim(), len: Number(c.querySelector('input[id^=len]').value), tw: c.querySelector('input[id^=tw]') ? Number(c.querySelector('input[id^=tw]').value) : null })));
const discPng = (page) => page.locator('.stage-disc').screenshot();
// (the pattern as the page's own check reads it: fn.shot; Chrome moves a canvas from GPU to CPU after a few reads, so warm up first)
const snap = (page, name) => page.evaluate((name) => { const sh = window.fn.shot(); window['__' + name] = sh.data.slice(); return sh.w; }, name);
const changed = (page, a, b) => page.evaluate(([a, b]) => { const A = window['__' + a], B = window['__' + b]; if (!A || !B || A.length !== B.length) return 1; let n = 0; for (let i = 0; i < A.length; i += 4) if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 24) n++; return n / (A.length / 4); }, [a, b]);
const setSlider = (page, id, v) => page.evaluate(([id, v]) => { const el = document.getElementById(id); el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, [id, v]);
function webp(png, name, q = 82) {
  const tmp = path.join(img, name + '.png'), dst = path.join(img, name + '.webp');
  fs.writeFileSync(tmp, png);
  execFileSync('cwebp', ['-quiet', '-q', String(q), '-m', '6', tmp, '-o', dst]);
  fs.unlinkSync(tmp);
  return fs.statSync(dst).size;
}
/** One picture of several parts of the page: from the top of the first to the bottom of the last. */
async function clipOf(page, first, last, pad = 10) {
  const box = await page.evaluate(([a, b]) => { const A = document.querySelector(a).getBoundingClientRect(), B = document.querySelector(b).getBoundingClientRect(); return { x: Math.min(A.left, B.left), y: A.top + scrollY, r: Math.max(A.right, B.right), bt: B.bottom + scrollY }; }, [first, last]);
  return { x: Math.max(0, box.x - pad), y: Math.max(0, box.y - pad), width: box.r - box.x + 2 * pad, height: box.bt - box.y + 2 * pad };
}

const facts = { taken: new Date().toISOString(), ways: {} };
try {
  // ---- the three ways to make the second cut, each from the page as it opens on o33
  const WAYS = { A: ['{ f: 0 }', '{ f: 1 }'], B: ['{ c: 1, s: 0 }', '{ f: 0 }'], C: ['{ c: 1, s: 0 }', '{ f: 1 }'] };
  for (const [k, [x, y]] of Object.entries(WAYS)) {
    const { ctx, page } = await open('k=o33');
    if (k === 'A') facts.countLine = await page.evaluate(() => document.getElementById('status').innerText.trim());
    for (let i = 0; i < 4; i++) { await snap(page, 'warm'); await page.waitForTimeout(80); }
    await snap(page, 'before');
    await page.evaluate(`(window.fn.choose(${x}), window.fn.choose(${y}))`);
    await page.waitForTimeout(500);
    const head = await page.evaluate(() => document.getElementById('sub3').innerText.trim());
    await page.evaluate(() => window.fn.cut());
    await rest(page);
    await page.evaluate(() => window.fn.choose(null));
    await page.waitForTimeout(400);
    await snap(page, 'after');
    facts.ways[k] = { chosen: head, cards: await cards(page), status: await page.evaluate(() => document.getElementById('status').innerText.trim()), address: await page.evaluate(() => window.fn.state().address), patternChangedByCut: await changed(page, 'before', 'after') };
    if (k === 'A') {
      const clip = await clipOf(page, '.panes', '#cards');
      const size = webp(await page.screenshot({ clip, fullPage: true }), 'page-o33');
      facts.shot = { w: Math.round(clip.width * 2), h: Math.round(clip.height * 2), bytes: size };
      console.log('img/page-o33.webp', size, 'bytes', JSON.stringify(facts.shot));
    }
    // a full turn of each Twist, the view held: the pattern must come back
    const turns = {};
    for (const id of await page.evaluate(() => Array.from(document.querySelectorAll('.card input[id^=tw]')).map((e) => e.id))) {
      const was = await page.evaluate((id) => document.getElementById(id).value, id);
      await setSlider(page, id, -0.5); await rest(page);
      const a = await discPng(page);
      for (let s = 1; s <= 40; s++) { await setSlider(page, id, (-0.5 + s / 40).toFixed(3)); await page.waitForTimeout(30); }
      await rest(page);
      const b = await discPng(page);
      await setSlider(page, id, 0.2); await rest(page);
      const c = await discPng(page);
      turns[id] = { sameAfterFullTurn: Buffer.compare(a, b) === 0, differsPartWay: Buffer.compare(a, c) !== 0 };
      await setSlider(page, id, was); await rest(page);
    }
    facts.ways[k].twists = turns;
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
fs.writeFileSync(path.join(here, 'facts.json'), JSON.stringify(facts, null, 1) + '\n');
for (const [k, w] of Object.entries(facts.ways)) console.log(k, w.chosen, '|', w.cards.map((c) => `${c.who}: ${c.len} / ${c.tw}`).join('  ·  '), '| pixels a Cut changed:', (100 * w.patternChangedByCut).toFixed(2) + ' %', '| full turns:', JSON.stringify(w.twists));
console.log(facts.countLine);
process.exit(bad ? 1 : 0);
