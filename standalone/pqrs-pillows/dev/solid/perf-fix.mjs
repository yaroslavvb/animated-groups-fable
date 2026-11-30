// perf-fix.mjs — script time of a Twist frame with the chain held still ("fix"), against the same frame on the
// smooth sphere with the chainmail free. One headless Chrome, device scale 2.
//   node dev/solid/perf-fix.mjs [--linked]
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const PW = `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const { chromium } = await import(pathToFileURL(PW).href);
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--ignore-gpu-blocklist', '--enable-webgl'] });
const print = process.argv.includes('--linked') ? 'linked' : 'chain';
try {
  for (const sig of ['3333', '2345', '2223', '2222']) {
    for (const fix of [false, true]) {
      const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })).newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      await page.goto(pathToFileURL(resolve(here, '../../site/index.html')).href + `#k=${sig}&tw=0.05&print=${print}&surf=smooth`, { waitUntil: 'load' });
      await page.waitForTimeout(1500);
      const r = await page.evaluate(async (fixOn) => {
        const P = window.__pqrs;
        if (fixOn) { P.fix(true); await new Promise((f) => setTimeout(f, 600)); }
        const key = P.cards ? null : null;
        P.perfReset();
        const t0 = performance.now(), times = [];
        for (let i = 1; i <= 60; i++) {
          const a = performance.now();
          P.turn(0.006);
          await new Promise((f) => requestAnimationFrame(f));
          times.push(performance.now() - a);
        }
        const d = P.perf().drag || {};
        times.sort((x, y) => x - y);
        return { fixed: !!P.fix(), held: !!P.chainInfo().fixed, n: d.n, mean: d.n ? +(d.total / d.n).toFixed(1) : null, worst: d.worst ? +d.worst.toFixed(1) : null, pattern: d.n ? +(d.pattern / d.n).toFixed(1) : null, model: d.n ? +(d.model / d.n).toFixed(1) : null, wallMedian: +times[30].toFixed(1), wallWorst: +times[59].toFixed(1), total: +(performance.now() - t0).toFixed(0) };
      }, fix);
      console.log(sig, fix ? 'fix ' : 'free', JSON.stringify(r), errors.length ? errors.slice(0, 2) : '');
      await page.close();
    }
  }
} finally { await browser.close(); }
