#!/usr/bin/env node
// tools/shoot.mjs — SVG files to PNG with one headless Chrome (Playwright), for looking at what a tool drew.
//
//   node tools/shoot.mjs figures/a.svg figures/b.svg ... [--out DIR] [--size 360] [--scale 2]
//        each to DIR/<name>.png, the SVG shown SIZE css px wide (default 360: a phone's width) at SCALE device px per
//        css px (default 2, as a phone)
//   node tools/shoot.mjs --sheet NAME a.svg b.svg ...    all of them side by side in one PNG, DIR/NAME.png, each
//        with its file name under it
//   node tools/shoot.mjs --crop x,y,w,h a.svg            only that part of the drawing (in its own units), enlarged
//        to SIZE css px wide: DIR/<name>.crop.png, to look closely at a crossing
//
// DIR defaults to $TMPDIR/orbifold-weaves-shots (never into the study's folder: a PNG there would be shipped).
// Playwright: `import('playwright')` if it resolves, else PLAYWRIGHT_MODULE, else the Codex runtime's copy
// (~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs); the browser is
// this Mac's Chrome (channel 'chrome', else its executable path). One browser, closed at the end.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export async function playwright() {
  try { return await import('playwright'); } catch { /* not on the resolution path */ }
  const tries = [process.env.PLAYWRIGHT_MODULE, `${os.homedir()}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`, `${os.homedir()}/node_modules/playwright/index.mjs`].filter(Boolean);
  for (const t of tries) if (fs.existsSync(t)) return import(t);
  throw new Error('Playwright not found: set PLAYWRIGHT_MODULE to its index.mjs');
}
/** One headless Chrome: the installed Chrome by channel, else by its path. */
export async function launch() {
  const { chromium } = await playwright();
  try { return await chromium.launch({ channel: 'chrome', headless: true }); } catch (e) {
    const exe = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
    if (fs.existsSync(exe)) return chromium.launch({ executablePath: exe, headless: true });
    throw e;
  }
}
/** The <svg> with a width of its own (the study's drawings have none: CSS sizes them on the page). */
const sized = (svg, w) => svg.replace(/<svg\b([^>]*)>/, (m, a) => `<svg${a.replace(/\s(width|height)="[^"]*"/g, '')} width="${w}" style="display:block">`);

async function main() {
  const args = process.argv.slice(2), files = [];
  let out = path.join(os.tmpdir(), 'orbifold-weaves-shots'), size = 360, scale = 2, sheet = null, crop = null;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--out') out = args[++i];
    else if (a === '--size') size = Number(args[++i]);
    else if (a === '--scale') scale = Number(args[++i]);
    else if (a === '--sheet') sheet = args[++i];
    else if (a === '--crop') crop = args[++i].split(',').map(Number);
    else if (a === '-h' || a === '--help') { console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('\nimport ')[0]); return; }
    else files.push(a);
  }
  if (!files.length) { console.error('shoot: no SVG given (see --help)'); process.exit(1); }
  fs.mkdirSync(out, { recursive: true });
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: Math.max(400, sheet ? files.length * (size + 16) + 16 : size + 16), height: size + 80 }, deviceScaleFactor: scale });
    const shot = async (html, file) => {
      await page.setContent(`<!doctype html><html><body style="margin:0;background:#fff;font:13px system-ui,sans-serif">${html}</body></html>`);
      await (await page.$('#shot')).screenshot({ path: file });
      console.log(file, fs.statSync(file).size, 'bytes');
    };
    if (sheet) {
      const cells = files.map((f) => `<div style="width:${size}px"><div>${sized(fs.readFileSync(f, 'utf8'), size)}</div><div style="text-align:center;padding:4px 0">${path.basename(f, '.svg')}</div></div>`).join('');
      await shot(`<div id="shot" style="display:flex;gap:16px;padding:8px;background:#fff;width:max-content">${cells}</div>`, path.join(out, sheet + '.png'));
    } else for (const f of files) {
      let svg = fs.readFileSync(f, 'utf8');
      const name = path.basename(f, '.svg');
      if (crop) svg = svg.replace(/viewBox="[^"]*"/, `viewBox="${crop.join(' ')}"`);
      await shot(`<div id="shot" style="width:${size}px;background:#fff">${sized(svg, size)}</div>`, path.join(out, name + (crop ? '.crop' : '') + '.png'));
    }
  } finally { await browser.close(); }
}

if (import.meta.url === new URL(`file://${path.resolve(process.argv[1] || '')}`).href) await main();
