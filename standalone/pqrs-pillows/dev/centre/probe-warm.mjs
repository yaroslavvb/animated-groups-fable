// probe-warm.mjs — a link to a state opened again and again in ONE browser (its cache warm, as a returning reader's
// is): how often does the state arrive inside the viewer?   node dev/centre/probe-warm.mjs <the page's url> [times] [hash]
import { pathToFileURL } from 'node:url';
const PW = `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const { chromium } = await import(pathToFileURL(PW).href);
const top = process.argv[2], times = Number(process.argv[3] || 10), hash = process.argv[4] || '#k=3333&tw=0.03&print=chain';
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--ignore-gpu-blocklist', '--enable-webgl'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }), got = [];
  for (let n = 0; n < times; n++) {
    const page = await ctx.newPage(), t0 = Date.now(), log = [];
    page.on('request', (r) => { if (r.isNavigationRequest() && r.frame() !== page.mainFrame()) log.push(`${Date.now() - t0} request`); });
    page.on('requestfailed', (r) => { if (r.isNavigationRequest()) log.push(`${Date.now() - t0} aborted`); });
    page.on('framenavigated', (f) => { if (f !== page.mainFrame()) log.push(`${Date.now() - t0} at ${f.url().includes('#') ? 'the address' : 'no fragment'}`); });
    await page.goto(top + hash, { waitUntil: 'load', timeout: 45000 });
    let state = null;
    for (let i = 0; i < 24; i++) {
      const F = page.frames().find((f) => /spacesheep\.app/.test(f.url()));
      state = F ? await F.evaluate(() => (window.__pqrs ? window.__pqrs.state().hash : null)).catch(() => null) : null;
      if (state && state !== '#') break;
      await page.waitForTimeout(250);
    }
    got.push(state && state !== '#');
    console.log(`opening ${n + 1}: ${state && state !== '#' ? 'arrived' : 'LOST   '} | the frame: ${log.join(', ')}`);
    await page.close();
  }
  console.log(`${got.filter(Boolean).length} of ${times} arrived (one browser, the first opening with a cold cache)`);
} finally { await browser.close(); }
