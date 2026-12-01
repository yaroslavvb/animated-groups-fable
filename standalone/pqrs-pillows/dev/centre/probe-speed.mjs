// probe-speed.mjs — how fast the middle of the Pattern pane moves under a Twist, after the pattern was slid.
// The page is opened, the pattern dragged by (dx, dy) px with the mouse, and the cut's Twist turned by small steps:
// for each cone point, how far its copy nearest the middle of the pane moves on the screen at a step (css px).
//   node dev/centre/probe-speed.mjs [3333] [--file site/index.html | --url <address>] [--card 1|2|3]
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2), flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const PW = `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const { chromium } = await import(pathToFileURL(PW).href);
const sig = argv[0] && /^\d{4}$/.test(argv[0]) ? argv[0] : '3333', card = Number(flag('--card', 1));
const base = flag('--url', null) || pathToFileURL(resolve(flag('--file', resolve(here, '../../site/index.html')))).href;
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--ignore-gpu-blocklist', '--enable-webgl'] });
const slides = [[0, 0], [60, 0], [-60, 0], [0, 60], [0, -60], [110, 60], [-110, -60], [150, 0], [0, 150], [-150, 90], [60, -150]];
try {
  const rows = [];
  for (const [dx, dy] of slides) {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 })).newPage();
    await page.goto(`${base}#k=${sig}&tw=0.03&print=chain`, { waitUntil: 'load' });
    await page.waitForTimeout(1200);
    // (a frame of a viewer holds the page: look for it there)
    const F = page.frames().find((f) => f !== page.mainFrame() && /pqrs|usercontent|sandbox/.test(f.url())) || page.mainFrame();
    const box = await F.locator('#pattern').boundingBox();
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    if (dx || dy) {
      await page.mouse.move(cx, cy); await page.mouse.down();
      for (let i = 1; i <= 12; i++) { await page.mouse.move(cx + (dx * i) / 12, cy + (dy * i) / 12); await page.waitForTimeout(16); }
      await page.waitForTimeout(250);          // (no fling: the mouse rests before it lets go)
      await page.mouse.up();
      await page.waitForTimeout(700);
    }
    const r = await F.evaluate(async (which) => {
      const P = window.__pqrs, key = ['01|23', '02|13', '03|12'][which - 1];
      const wait = () => new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f)));
      const canvas = document.querySelector('#pattern'), W = canvas.clientWidth, H = canvas.clientHeight;
      const read = () => (P.chainProbe() || []).map((c) => (c ? { f: c.f, x: c.x, y: c.y, r: Math.hypot(c.x - W / 2, c.y - H / 2) } : null));
      if (which > 1) { P.set({ tw: P.cards()[which - 1].tw + 0.004 }, { key }); await wait(); }
      await wait();
      // eight small steps of the Twist: how far each cone point's copy nearest the middle goes at a step
      const STEP = 0.004, moves = [0, 0, 0, 0];
      let a = read();
      for (let i = 0; i < 8; i++) {
        P.turn(STEP); await wait();
        const b = read();
        for (let f = 0; f < 4; f++) if (a[f] && b[f]) moves[f] = Math.max(moves[f], Math.hypot(b[f].x - a[f].x, b[f].y - a[f].y));
        a = b;
      }
      const nearest = a.filter(Boolean).sort((p, q) => p.r - q.r)[0];
      return { W, H, perStep: moves.map((m) => +m.toFixed(2)), nearest: nearest ? { f: nearest.f, r: +nearest.r.toFixed(0), move: +moves[nearest.f].toFixed(2) } : null, least: +Math.min(...moves).toFixed(2), most: +Math.max(...moves).toFixed(2), cut: P.state().key };
    }, card);
    rows.push([dx, dy, r]);
    await page.close();
  }
  console.log(`${sig}, card ${card}: px a step of 0.004 turn, for the copy of P, Q, R, S nearest the middle (pane ${rows[0][2].W} x ${rows[0][2].H})`);
  for (const [dx, dy, r] of rows) console.log(`  slid (${String(dx).padStart(4)}, ${String(dy).padStart(4)}) px: P Q R S ${r.perStep.map((m) => String(m).padStart(6)).join(' ')} | the one nearest the middle (${'PQRS'[r.nearest.f]}, ${r.nearest.r} px off): ${r.nearest.move} | least ${r.least}, most ${r.most}`);
} finally { await browser.close(); }
