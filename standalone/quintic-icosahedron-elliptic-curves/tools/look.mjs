#!/usr/bin/env node
// look.mjs — pictures of the built page for a person to look at: every figure and the whole page, on a desktop and
// on a phone-sized screen, light and dark.
//
//   node tools/look.mjs [--out DIR] [--only desktop|phone] [--dark]
//
// One headless Chrome for the whole run. Playwright comes from the Codex runtime on this machine (PLAYWRIGHT_MJS to
// point elsewhere); the browser is the installed Google Chrome (CHROME to point elsewhere).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const argOf = (name, dflt) => { const i = process.argv.indexOf(name); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt; };
const OUT = path.resolve(argOf('--out', path.join(os.tmpdir(), 'quintic-elliptic-look')));
const ONLY = argOf('--only', '');
const DARK = process.argv.includes('--dark');
const URL_ = argOf('--url', pathToFileURL(path.join(here, '..', 'site', 'index.html')).href);
const PLAYWRIGHT = process.env.PLAYWRIGHT_MJS || `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const { chromium } = await import(PLAYWRIGHT);
fs.mkdirSync(OUT, { recursive: true });

const SCREENS = [
  { name: 'desktop', viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, hasTouch: false, isMobile: false },
  { name: 'phone', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
].filter((s) => !ONLY || s.name === ONLY);

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
let bad = 0;
for (const screen of SCREENS) {
  const context = await browser.newContext({ viewport: screen.viewport, deviceScaleFactor: screen.deviceScaleFactor, hasTouch: screen.hasTouch, isMobile: screen.isMobile, colorScheme: DARK ? 'dark' : 'light' });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(URL_, { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 15000 });
  await page.waitForTimeout(500);
  const tag = `${screen.name}${DARK ? '-dark' : ''}`;
  const live = await page.evaluate(() => [...document.querySelectorAll('[data-widget]')].map((b) => `${b.dataset.widget}:${b.dataset.live}`));
  const wide = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  console.log(`[${tag}] figures ${live.join(' ')}; width ${wide.scroll}/${wide.client}; errors ${errors.length}`);
  for (const e of errors) console.log('   ', e.slice(0, 300));
  if (errors.length || live.some((l) => !l.endsWith(':1')) || wide.scroll > wide.client + 1) bad++;
  for (const name of await page.evaluate(() => [...document.querySelectorAll('[data-widget]')].map((b) => b.dataset.widget))) {
    const box = page.locator(`[data-widget="${name}"]`);
    await box.scrollIntoViewIfNeeded();
    await page.waitForTimeout(350);
    await box.screenshot({ path: path.join(OUT, `${tag}-${name}.png`) });
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(OUT, `${tag}-top.png`) });
  await page.screenshot({ path: path.join(OUT, `${tag}-full.png`), fullPage: true });
  await context.close();
}
await browser.close();
console.log(`pictures in ${OUT}`);
process.exit(bad ? 1 : 0);
