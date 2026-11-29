#!/usr/bin/env node
// node dev/solid/probe-tips.mjs '#k=…' ['#k=…' …] : interlinked: at the two crossings of each linked pair (on the copy
// nearest the middle of the Pattern pane) which collar is on top? `over`: the second name's (off: how far the picture
// is from its colour, of 255), `under`: its mate's.
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const PW = process.env.PLAYWRIGHT_MJS || `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const file = resolve(here, '../../site/index.html');
const { chromium } = await import(pathToFileURL(PW).href);
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--ignore-gpu-blocklist', '--enable-webgl'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
try {
  for (const hash of process.argv.slice(2)) {
    const page = await ctx.newPage();
    await page.goto(pathToFileURL(file).href + hash, { waitUntil: 'load' });
    await page.waitForTimeout(900);
    const got = await page.evaluate(() => { const p = window.__pqrs.chainProbe(); return { links: p && p.links, info: window.__pqrs.chainInfo() }; });
    console.log(hash, JSON.stringify(got.info.linked));
    for (const l of got.links || []) console.log(`   ${'PQRS'[l.y]} over ${'PQRS'[l.x]}: off ${l.over.off} at (${l.over.x.toFixed(0)}, ${l.over.y.toFixed(0)}); ${'PQRS'[l.x]} over ${'PQRS'[l.y]}: off ${l.under.off} at (${l.under.x.toFixed(0)}, ${l.under.y.toFixed(0)}); clean ${JSON.stringify(l.clean)}`);
    await page.close();
  }
} finally { await browser.close(); }
