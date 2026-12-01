// probe-warm-any.mjs — any spacesheep space: is a fragment handed down to the content frame? Opened `times` times in
// one browser (a warm cache after the first), then in browsers of their own.
//   node dev/centre/probe-warm-any.mjs <a space's url> [times]
import { pathToFileURL } from 'node:url';
const PW = `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const { chromium } = await import(pathToFileURL(PW).href);
const top = process.argv[2], times = Number(process.argv[3] || 8), hash = '#x=1';
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
async function once(ctx) {
  const page = await ctx.newPage();
  await page.goto(top + hash, { waitUntil: 'load', timeout: 45000 });
  let down = false;
  for (let i = 0; i < 16 && !down; i++) {
    const F = page.frames().find((f) => /spacesheep\.app/.test(f.url()));
    down = !!F && F.url().includes('#x=1');
    if (!down) await page.waitForTimeout(250);
  }
  await page.close();
  return down;
}
try {
  const warm = await browser.newContext(), a = [];
  for (let n = 0; n < times; n++) a.push(await once(warm));
  await warm.close();
  const b = [];
  for (let n = 0; n < times; n++) { const c = await browser.newContext(); b.push(await once(c)); await c.close(); }
  const show = (list) => list.map((x) => (x ? 'down' : 'LOST')).join(' ');
  console.log(top, '\n  one browser:        ', show(a), `(${a.filter(Boolean).length} of ${times})`, '\n  browsers of their own:', show(b), `(${b.filter(Boolean).length} of ${times})`);
} finally { await browser.close(); }
