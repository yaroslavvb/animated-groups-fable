// probe-address.mjs — how long an address takes to reach the page inside a viewer: each address opened in a browser
// of its own, a few times, and the page asked every 250 ms whether it shows what the address names.
//   node dev/centre/probe-address.mjs <the page's url> [times]
import { pathToFileURL } from 'node:url';
const PW = `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const { chromium } = await import(pathToFileURL(PW).href);
const top = process.argv[2], times = Number(process.argv[3] || 3);
const only = process.argv[4] ? Number(process.argv[4]) : null;
const cases0 = [
  ['#k=2222&l=1.5&tw=-0.0625&print=linked', () => { const P = window.__pqrs; return !!(P && P.chainInfo && P.chainInfo().on && P.chainInfo().link && P.state().L === 1.5); }],
  ['#k=3333&m=0123&l=2.634&tw=0.283&surf=smooth', () => { const P = window.__pqrs; return !!(P && P.surface().info && P.surface().info.smooth && Math.abs(P.state().tw - 0.283) < 1e-9); }],
  ['#k=3333&tw=0.03&print=chain', () => { const P = window.__pqrs; return !!(P && P.chain() && Math.abs(P.state().tw - 0.03) < 1e-9); }],
];
const cases = only === null ? cases0 : [cases0[only]];
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--ignore-gpu-blocklist', '--enable-webgl'] });
try {
  for (const [hash, there] of cases) {
    const took = [];
    for (let n = 0; n < times; n++) {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }), page = await ctx.newPage(), t0 = Date.now();
      await page.goto(top + hash, { waitUntil: 'load', timeout: 45000 });
      let ok = false, F = null;
      for (let i = 0; i < 80 && !ok; i++) {
        for (const f of page.frames()) { if (await f.locator('#cards').count().catch(() => 0)) { F = f; break; } }
        if (F) ok = await F.evaluate(there).catch(() => false);
        if (!ok) await page.waitForTimeout(250);
      }
      let why = '';
      if (!ok) {
        // every frame of the window, and what each shows
        const all = [];
        for (const f of page.frames()) all.push(`${f === page.mainFrame() ? 'viewer' : 'frame'} ${f.url().replace(/^https:\/\/[0-9a-f-]+\.spacesheep\.app/, '<content>').slice(0, 90)} -> ${JSON.stringify(await f.evaluate(() => ({ hash: window.location.hash, state: window.__pqrs ? window.__pqrs.state().hash : undefined })).catch(() => 'no answer'))}`);
        console.log('   LOST, opening ' + (n + 1) + ':\n     ' + all.join('\n     '));
        if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${n + 1}.png` });
      }
      if (!ok) { const inside = F ? await F.evaluate(() => ({ hash: window.location.hash, state: window.__pqrs ? window.__pqrs.state().hash : null })).catch(() => null) : null; why = ` [the viewer's address now: ${page.url().split('/').pop()} | the page's: ${JSON.stringify(inside)}]`; }
      took.push(ok ? `${((Date.now() - t0) / 1000).toFixed(1)} s` : 'never (20 s)' + why);
      await ctx.close();
    }
    console.log(hash, '->', took.join(', '));
  }
} finally { await browser.close(); }
