// zoom-cones.mjs — the four home cone points magnified (field + overlay, 64x64 device px each, x4), per signature.
import fs from 'node:fs';
import { openBrowser } from '../../../tools/browser.mjs';
import { viewportOf, newPage, settle } from '../../../tools/pagekit.mjs';
const OUT = '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/pattern/shots/zoom';
fs.mkdirSync(OUT, { recursive: true });
const INPAGE = fs.readFileSync(new URL('./inpage.js', import.meta.url), 'utf8');
const B = await openBrowser();
try {
  const { page } = await newPage(B.browser, viewportOf('desktop'));
  for (const sig of ['2222', '3333', '2345']) {
    await page.goto(B.url(`standalone/pqrs-kernel-fields/dev/pattern/index.html?sig=${sig}`));
    await page.waitForFunction(() => window.__pat && window.__pat.frames() > 0, null, { timeout: 30000 });
    await page.evaluate(INPAGE); await settle(page, 200);
    const urls = await page.evaluate(() => {
      const comp = window.__chk.composite(), out = [];
      for (const p of window.__pat.probe()) {
        const c = document.createElement('canvas'), k = 4, h = 32;
        c.width = 2 * h * k; c.height = 2 * h * k;
        const x = c.getContext('2d');
        x.imageSmoothingEnabled = false;
        x.drawImage(comp.canvas, Math.round(p.x) - h, Math.round(p.y) - h, 2 * h, 2 * h, 0, 0, 2 * h * k, 2 * h * k);
        // the pane's own projection of the cone point (float64), as a thin cross
        x.strokeStyle = 'rgba(255,0,80,0.9)'; x.lineWidth = 1;
        const cx = (p.x - (Math.round(p.x) - h)) * k, cy = (p.y - (Math.round(p.y) - h)) * k;
        x.beginPath(); x.moveTo(cx - 10, cy); x.lineTo(cx + 10, cy); x.moveTo(cx, cy - 10); x.lineTo(cx, cy + 10); x.stroke();
        out.push({ f: p.f, url: c.toDataURL('image/png') });
      }
      return out;
    });
    for (const u of urls) fs.writeFileSync(`${OUT}/${sig}-${'PQRS'[u.f]}.png`, Buffer.from(u.url.split(',')[1], 'base64'));
  }
} finally { await B.close(); }
