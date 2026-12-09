#!/usr/bin/env node
// fit.mjs — does everything fit its column at every width? For a list of screen widths it opens the built page (all
// folds open) and reports each display formula that is drawn smaller than its natural size, each table that scrolls
// sideways, and any sideways overflow of the page itself.
//
//   node tools/fit.mjs [--widths 1280,760,700,430,390,360,320] [--min 0.8]
//
// Exit code 1 if the page overflows, a table scrolls on a screen of 360 px or more, or a formula is scaled below --min
// of its natural size.

import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const argOf = (name, dflt) => { const i = process.argv.indexOf(name); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt; };
const WIDTHS = argOf('--widths', '1280,1024,820,760,701,700,640,560,480,430,390,360,320').split(',').map(Number);
const MIN = Number(argOf('--min', '0.8'));
const URL_ = argOf('--url', pathToFileURL(path.join(here, '..', 'site', 'index.html')).href);
const PLAYWRIGHT = process.env.PLAYWRIGHT_MJS || `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const { chromium } = await import(PLAYWRIGHT);

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();
await page.goto(URL_, { waitUntil: 'load' });
await page.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 15000 });
await page.evaluate(() => { document.querySelectorAll('details').forEach((d) => { d.open = true; }); });

let bad = 0;
for (const width of WIDTHS) {
  await page.setViewportSize({ width, height: 900 });
  await page.waitForTimeout(120);
  const r = await page.evaluate(() => {
    const out = { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, formulas: [], tables: [], shown: 0 };
    for (const eq of document.querySelectorAll('.eq')) {
      if (getComputedStyle(eq).display === 'none') continue;
      const svg = eq.querySelector('svg');
      if (!svg) continue;
      out.shown++;
      const drawn = svg.getBoundingClientRect().width;
      const keep = svg.style.maxWidth;
      svg.style.maxWidth = 'none';
      const natural = svg.getBoundingClientRect().width;
      svg.style.maxWidth = keep;
      const scale = drawn / natural;
      if (scale < 0.995) out.formulas.push({ id: eq.dataset.ssId || eq.className, scale: Math.round(scale * 100) / 100, natural: Math.round(natural), room: Math.round(eq.getBoundingClientRect().width) });
    }
    for (const w of document.querySelectorAll('.table-wrap')) if (w.scrollWidth > w.clientWidth + 1) out.tables.push({ id: w.dataset.ssId || w.querySelector('table').className, over: w.scrollWidth - w.clientWidth });
    return out;
  });
  const worst = r.formulas.reduce((m, f) => Math.min(m, f.scale), 1);
  const fail = r.overflow > 0 || (width >= 360 && r.tables.length > 0) || worst < MIN;      // below 360 px a table may scroll in its own box
  if (fail) bad++;
  console.log(`${String(width).padStart(5)} px  ${fail ? 'FAIL' : 'ok  '}  formulas shown ${r.shown}, page overflow ${r.overflow}` +
    (r.formulas.length ? `\n         drawn smaller: ${r.formulas.map((f) => `${f.id} ×${f.scale} (${f.natural} in ${f.room})`).join('; ')}` : '') +
    (r.tables.length ? `\n         tables that scroll: ${r.tables.map((t) => `${t.id} +${t.over}`).join('; ')}` : ''));
}
await browser.close();
console.log(bad ? `${bad} width(s) with something that does not fit` : 'everything fits at every width');
process.exit(bad ? 1 : 0);
