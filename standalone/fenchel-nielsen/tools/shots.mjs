#!/usr/bin/env node
// shots.mjs — pictures of the built page in given states, in one headless Chrome.
//   node tools/shots.mjs <out dir> --steps steps.json [--w 1440] [--h 900] [--dpr 1] [--hash k=3333]
// steps: [{ "eval": "js", "wait": ms, "out": "name.png", "clip": "#pane3" | {x,y,width,height}, "w": .., "h": .., "full": true }]
// Exit code 1 if the page logged an error.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..', 'site');
const PLAYWRIGHT = process.env.PLAYWRIGHT_MJS || `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const args = process.argv.slice(2), outDir = path.resolve(args[0] || '.'), opt = {};
for (let i = 1; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
const steps = JSON.parse(fs.readFileSync(path.resolve(opt.steps), 'utf8'));
const server = http.createServer((req, res) => {
  if (req.url.startsWith('/favicon')) { res.writeHead(204).end(); return; }
  const f = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  fs.readFile(f, (err, buf) => { if (err) { res.writeHead(404).end(); return; } res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(buf); });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const { chromium } = await import(PLAYWRIGHT);
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--hide-scrollbars'] });
let bad = 0;
try {
  const ctx = await browser.newContext({ viewport: { width: Number(opt.w || 1440), height: Number(opt.h || 900) }, deviceScaleFactor: Number(opt.dpr || 1), colorScheme: opt.dark ? 'dark' : 'light' });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') { bad++; console.log('CONSOLE ERROR', m.text()); } });
  page.on('pageerror', (e) => { bad++; console.log('PAGE ERROR', e.message); });
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html${opt.hash ? '#' + opt.hash : ''}`, { waitUntil: 'load' });
  for (const s of steps) {
    if (s.w || s.h) await page.setViewportSize({ width: s.w || 1440, height: s.h || 900 });
    if (s.eval) { const r = await page.evaluate(`(async () => { return (${s.eval}); })()`).catch((e) => ({ evalError: String(e) })); if (s.print !== false) console.log('EVAL ' + JSON.stringify(r === undefined ? null : r)); }
    if (s.wait) await page.waitForTimeout(s.wait);
    if (s.out) {
      const file = path.join(outDir, s.out);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      if (typeof s.clip === 'string') await page.locator(s.clip).screenshot({ path: file }); else await page.screenshot({ path: file, clip: s.clip, fullPage: !!s.full });
      console.log('WROTE ' + file);
    }
  }
} finally { await browser.close(); server.close(); }
process.exit(bad ? 1 : 0);
