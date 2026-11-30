// check-sync.mjs — the field and the overlay never disagree, frame by frame: on EVERY frame the pane draws while the
// view coasts after a slide, glides under the wheel, while Play turns a Twist and while a slider is dragged by the
// mouse, the mark's centre (the overlay's own pixels) against the field's rotation centre found in the DISPLAYED
// field canvas's colours, both read in the same task as the draw (afterFrame). Six consecutive frames of each are
// kept as pictures (a crop round one cone point, field and overlay composited).
//   node dev/pattern/checks/check-sync.mjs [--sigs 3333,2345,2222]
import fs from 'node:fs';
import path from 'node:path';
import { openBrowser } from '../../../tools/browser.mjs';
import { viewportOf, newPage, settle, thumbPoint } from '../../../tools/pagekit.mjs';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SIGS = arg('--sigs', '3333,2345,2222').split(','), S = '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/pattern';
const SHOTS = path.join(S, 'shots', 'sync');
fs.mkdirSync(SHOTS, { recursive: true });
const INPAGE = fs.readFileSync(new URL('./inpage.js', import.meta.url), 'utf8');
const B = await openBrowser();
const summary = [];
try {
  const { page, errors } = await newPage(B.browser, viewportOf('desktop'));
  for (const sig of SIGS) {
    await page.goto(B.url(`standalone/pqrs-kernel-fields/dev/pattern/index.html?sig=${sig}`));
    await page.waitForFunction(() => window.__pat && window.__pat.frames() > 0, null, { timeout: 30000 });
    await page.evaluate(INPAGE);
    await settle(page, 200);
    const box = await page.locator('#pattern').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    const scenes = {
      async coast() {
        await page.mouse.move(cx - 60, cy); await page.mouse.down();
        for (let i = 1; i <= 8; i++) { await page.mouse.move(cx - 60 + 14 * i, cy + 6 * i); await page.waitForTimeout(16); }
        await page.mouse.up();
        await page.waitForTimeout(1100);
      },
      async wheel() {
        for (let i = 0; i < 10; i++) { await page.mouse.move(cx, cy); await page.mouse.wheel(18, 30); await page.waitForTimeout(16); }
        await page.waitForTimeout(700);
      },
      async play() {
        const key = await page.evaluate(() => window.__pat.state().key);
        await page.click(`.card[data-key="${key}"] [data-play]`);
        await page.waitForTimeout(1200);
        await page.click(`.card[data-key="${key}"] [data-play]`);
        await settle(page, 100);
      },
      async drag() {
        const key = await page.evaluate(() => window.__pat.state().key), sel = `.card[data-key="${key}"] input[data-n="tw"]`;
        const p = await thumbPoint(page, sel), bb = await page.locator(sel).boundingBox();
        await page.mouse.move(p.x, p.y); await page.mouse.down();
        for (let i = 1; i <= 30; i++) { await page.mouse.move(Math.max(bb.x + 2, p.x - 3 * i), p.y); await page.waitForTimeout(16); }
        await page.mouse.up();
        await settle(page, 100);
      },
    };
    for (const [name, run] of Object.entries(scenes)) {
      await page.evaluate(() => window.__chk.startSync({ keep: 6, crop: 40, focus: 0 }));
      await run();
      const res = await page.evaluate(() => window.__chk.stopSync());
      const rows = res.rows.filter((r) => r.worst !== null), worst = rows.length ? Math.max(...rows.map((r) => r.worst)) : NaN;
      const mean = rows.length ? rows.reduce((s, r) => s + r.worst, 0) / rows.length : NaN;
      summary.push({ sig, scene: name, frames: res.rows.length, measured: rows.length, worst: +worst.toFixed(3), mean: +mean.toFixed(3) });
      console.log(`${sig} ${name.padEnd(6)} frames ${String(res.rows.length).padStart(3)}  measured ${String(rows.length).padStart(3)}  worst mark-rosette ${worst.toFixed(3)} px  mean ${mean.toFixed(3)}`);
      res.shots.forEach((sh, k) => fs.writeFileSync(path.join(SHOTS, `${sig}-${name}-${k}.png`), Buffer.from(sh.url.split(',')[1], 'base64')));
      fs.writeFileSync(path.join(S, `sync-${sig}-${name}.json`), JSON.stringify(res.rows, null, 0));
    }
  }
  console.log('errors', errors.length ? errors : 'none');
} finally { await B.close(); }
fs.writeFileSync(path.join(S, 'sync.json'), JSON.stringify(summary, null, 1));
const worst = Math.max(...summary.map((s) => s.worst));
console.log(`worst over all frames: ${worst} device px`);
process.exit(worst <= 1 ? 0 : 1);
