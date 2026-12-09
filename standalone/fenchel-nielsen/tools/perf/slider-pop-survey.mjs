#!/usr/bin/env node
/**
 * slider-pop-survey.mjs — Sweep Length and Twist sliders across orbifold presets and prints,
 * recording visual pops, maxScore, and skips from window.fn.
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '/Users/solid/git/spacesheep/spacesheep/node_modules/playwright/index.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const DEFAULT_HTML = path.resolve(ROOT, '../../docs/fenchel-nielsen-cut.html');
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const CASES = [
  { sig: '3333', hash: 'k=3333&p=01a.a23&c=2.63392_0_1&dec=1&print=jets', print: 'jets' },
  { sig: '3333', hash: 'k=3333&p=01a.a23&c=2.63392_0_1&dec=1&print=chain', print: 'chain' },
  { sig: 'o33', hash: 'k=o33&dec=1&print=jets', print: 'jets' },
  { sig: '2222', hash: 'k=2222&dec=1&print=jets', print: 'jets' },
  { sig: '22*∞', hash: 'k=22*∞&dec=1&print=chain', print: 'chain' },
  { sig: '222f', hash: 'k=222f&dec=1&print=weave', print: 'weave' },
];

async function runCase(page, htmlUrl, entry, sliderKind) {
  await page.goto(`${htmlUrl}#${entry.hash}`, { waitUntil: 'load' });
  await page.waitForTimeout(450);
  const sel = sliderKind === 'len' ? '#cards input[id^="len"]' : '#cards input[id^="tw"]';
  const info = await page.evaluate((selector) => {
    const el = document.querySelector(selector);
    if (!el) return null;
    return {
      id: el.id,
      min: Number(el.min),
      max: Number(el.max),
      val: Number(el.value),
    };
  }, sel);
  if (!info) return { ...entry, sliderKind, skipped: true };

  await page.evaluate(() => {
    if (window.fn && window.fn.fidelity && window.fn.fidelity.reset) window.fn.fidelity.reset();
    if (window.fn && window.fn.sync && window.fn.sync.reset) window.fn.sync.reset();
  });

  const steps = 36;
  for (let i = 0; i <= steps; i++) {
    const phase = Math.sin((i / steps) * Math.PI * 2);
    const span = 0.45 * (info.max - info.min);
    const mid = 0.5 * (info.min + info.max);
    const v = Math.max(info.min, Math.min(info.max, mid + phase * span));
    await page.evaluate(({ selector, value }) => {
      const el = document.querySelector(selector);
      if (!el) return;
      el.value = String(value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, { selector: sel, value: v });
    await page.waitForTimeout(24);
  }
  await page.evaluate((selector) => {
    const el = document.querySelector(selector);
    if (el) el.dispatchEvent(new Event('change', { bubbles: true }));
  }, sel);
  await page.waitForTimeout(250);

  const metrics = await page.evaluate(() => {
    const fid = window.fn && window.fn.fidelity ? window.fn.fidelity.get() : null;
    const sync = window.fn && window.fn.sync ? window.fn.sync.get() : null;
    return {
      pops: fid ? fid.pops : 0,
      maxScore: fid ? Number((fid.maxScore || 0).toFixed(4)) : 0,
      skips: sync ? sync.skips : 0,
    };
  });
  return { sig: entry.sig, print: entry.print, slider: sliderKind, skipped: false, ...metrics };
}

async function main() {
  const htmlPath = process.argv[2] ? path.resolve(process.cwd(), process.argv[2]) : DEFAULT_HTML;
  const htmlUrl = pathToFileURL(htmlPath).href;
  const browser = await chromium.launch({ executablePath: CHROME_PATH, headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
    const rows = [];
    for (const c of CASES) {
      for (const sk of ['len', 'tw']) {
        rows.push(await runCase(page, htmlUrl, c, sk));
      }
    }
    let totalPops = 0;
    for (const r of rows) {
      if (r.skipped) {
        console.log(`${r.sig.padEnd(6)} ${r.print.padEnd(6)} ${r.slider}: no-slider`);
      } else {
        totalPops += r.pops;
        console.log(`${r.sig.padEnd(6)} ${r.print.padEnd(6)} ${r.slider}: pops=${r.pops} maxScore=${r.maxScore} skips=${r.skips}`);
      }
    }
    console.log(`TOTAL pops=${totalPops} across ${rows.filter((r) => !r.skipped).length} slider sweeps`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
