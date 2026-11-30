// perf-fix2.mjs — where a held chain's Twist frame goes in the browser: the layer's own draw time and counts, and a
// CPU profile by function. Names are read off a page built plain, if there is one (from ../classification-of-surfaces:
//   node build.mjs --no-minify --template ../pqrs-pillows/src/page.template.html --entry ../pqrs-pillows/src/page.js \
//     --css src/styles.css,../two-features-two-handles/src/page.css,../pqrs-pillows/src/page.css --out ../pqrs-pillows/dev/solid/page-plain.html
// the file is not kept in the repository); else the built page is used, with its short names.
//   node dev/solid/perf-fix2.mjs [3333] [--linked]
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import fs from 'node:fs';
const here = dirname(fileURLToPath(import.meta.url));
const PW = `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const { chromium } = await import(pathToFileURL(PW).href);
const sig = process.argv[2] && /^\d{4}$/.test(process.argv[2]) ? process.argv[2] : '3333';
const print = process.argv.includes('--linked') ? 'linked' : 'chain';
const plain = resolve(here, 'page-plain.html'), file = fs.existsSync(plain) ? plain : resolve(here, '../../site/index.html');
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--ignore-gpu-blocklist', '--enable-webgl'] });
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })).newPage();
  await page.goto(pathToFileURL(file).href + `#k=${sig}&tw=0.05&print=${print}&surf=smooth`, { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { window.__pqrs.fix(true); });
  await page.waitForTimeout(800);
  const client = await page.context().newCDPSession(page);
  await client.send('Profiler.enable');
  await client.send('Profiler.setSamplingInterval', { interval: 200 });
  await client.send('Profiler.start');
  const r = await page.evaluate(async () => {
    const P = window.__pqrs, ms = [], st = [];
    for (let i = 1; i <= 60; i++) { P.turn(0.006); await new Promise((f) => requestAnimationFrame(f)); const s = P.chainInfo().stats || {}; ms.push(s.ms); if (i === 60) st.push(s); }
    ms.sort((a, b) => a - b);
    return { layerMedian: ms[30], layerWorst: ms[59], stats: st[0] };
  });
  const { profile } = await client.send('Profiler.stop');
  console.log(sig, print, JSON.stringify(r));
  // self time by function
  const self = new Map(), byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const dt = profile.timeDeltas, total = dt.reduce((a, b) => a + b, 0);
  profile.samples.forEach((id, i) => { const n = byId.get(id), key = `${n.callFrame.functionName || '(anon)'}:${n.callFrame.lineNumber}`; self.set(key, (self.get(key) || 0) + dt[i]); });
  const rows = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 28);
  for (const [k, v] of rows) console.log('  ', (v / 1000 / 60).toFixed(2).padStart(6), 'ms a frame ', k);
  console.log('   total', (total / 1000 / 60).toFixed(1), 'ms a frame sampled');
} finally { await browser.close(); }
