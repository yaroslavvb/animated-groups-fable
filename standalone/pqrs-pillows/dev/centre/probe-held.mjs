// probe-held.mjs — one slide, one card's Twist: what the page says it left still at each step, and how far each cone
// point's copy nearest the middle went.   node dev/centre/probe-held.mjs [3333] [fx] [fy] [card key | -] [--file f]
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2), flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const PW = `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const { chromium } = await import(pathToFileURL(PW).href);
const sig = argv[0] || '3333', fx = Number(argv[1] ?? 0.04), fy = Number(argv[2] ?? 0.3), key = argv[3] && argv[3] !== '-' ? argv[3] : null;
const base = pathToFileURL(resolve(flag('--file', resolve(here, '../../site/index.html')))).href;
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--ignore-gpu-blocklist', '--enable-webgl'] });
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${base}#k=${sig}&tw=0.03&print=chain`, { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  const box = await page.locator('#pattern').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy); await page.mouse.down();
  for (let i = 1; i <= 10; i++) { await page.mouse.move(cx + (fx * box.width * i) / 10, cy + (fy * box.height * i) / 10); await page.waitForTimeout(20); }
  await page.waitForTimeout(300); await page.mouse.up(); await page.mouse.move(2, 2); await page.waitForTimeout(900);
  const r = await page.evaluate(async (key) => {
    const P = window.__pqrs, wait = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const canvas = document.querySelector('#pattern'), W = canvas.clientWidth, H = canvas.clientHeight;
    const read = () => (P.chainProbe() || []).map((c) => (c ? [+c.x.toFixed(2), +c.y.toFixed(2), Math.round(Math.hypot(c.x - W / 2, c.y - H / 2))] : null));
    const rows = [];
    const note = (what) => { const h = P.held(); rows.push({ what, held: h, perm: P.state().perm, cut: P.state().key, tw: +P.state().tw.toFixed(4), at: read(), seal: h && h.ends ? h.names.map((n, k) => { const c = P.coneAt(n, h.ends[k][0], h.ends[k][1]); return `${'PQRS'[n]} said (${h.ends[k].map((x) => x.toFixed(2))}) chain (${c ? c.map((x) => x.toFixed(2)) : '-'})`; }).join(' ; ') : null }); };
    note('slid');
    if (key) { P.set({ tw: P.cards().find((c) => c.key === key).tw + 0.004 }, { key }); await wait(); note('first move of ' + key); }
    for (let i = 0; i < 5; i++) { P.turn(0.004); await wait(); note('turn'); }
    return rows;
  }, key);
  let before = null;
  for (const row of r) {
    const moved = before ? row.at.map((p, n) => (p && before[n] ? Math.hypot(p[0] - before[n][0], p[1] - before[n][1]).toFixed(2) : '-')) : [];
    console.log(row.what.padEnd(22), 'cut', row.cut, 'tw', row.tw, 'held', JSON.stringify(row.held && { part: row.held.part, tile: row.held.tile, ms: +row.held.by.toFixed(2) }), '| seal:', row.seal, moved.length ? '| nearest copies moved ' + moved.join(' ') : '');
    before = row.at;
  }
  if (errors.length) console.log('errors', errors.slice(0, 3));
} finally { await browser.close(); }
