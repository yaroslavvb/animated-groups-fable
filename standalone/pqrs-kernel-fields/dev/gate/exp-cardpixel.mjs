// exp-cardpixel.mjs — which pixel of the cards changes on a press (the 1-pixel flake of the switch check)?
import fs from 'node:fs';
import { openBrowser } from '../../tools/browser.mjs';
import { viewportOf } from '../../tools/pagekit.mjs';
import * as G from '../../tools/gate-page.mjs';
import * as M from '../../tools/gate-measures.mjs';
const page = process.argv[2] || 'standalone/pqrs-pillows/site/index.html';
const OUT = '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/gate/exp/cardpixel';
fs.mkdirSync(OUT, { recursive: true });
const B = await openBrowser();
try {
  const P = await G.openPage(B, B.url(page), viewportOf('desktop'));
  const shot = async () => M.decodePng(await P.F.locator('#cards').first().screenshot());
  let cards = await G.readCards(P);
  await G.dragBy(P, G.sliderLoc(P, cards, 0, 'tw'), 0.17); await G.park(P); await P.page.waitForTimeout(800);
  let prev = await shot();
  const box = await P.F.locator('#cards').first().boundingBox();
  for (let round = 0; round < 12; round++) {
    const i = [1, 2, 0][round % 3], which = round % 2 ? 'L' : 'tw';
    cards = await G.readCards(P);
    const pr = await G.pressStill(P, G.sliderLoc(P, cards, i, which));
    await P.page.waitForTimeout(500);
    const img = await shot();
    const m = M.diffMask(prev, img, 1), hits = [];
    for (let k = 0; k < m.length; k++) if (m[k]) { const x = k % img.width, y = Math.floor(k / img.width), o = 3 * k; hits.push(`(${x},${y}) css (${(box.x + x / 2).toFixed(1)},${(box.y + y / 2).toFixed(1)}) ${prev.data.slice(o, o + 3).join('/')} -> ${img.data.slice(o, o + 3).join('/')}`); }
    const active = await P.F.evaluate(() => document.activeElement && (document.activeElement.getAttribute('aria-label') || document.activeElement.tagName));
    console.log(`press ${round}: card ${i + 1} ${which} moved ${pr.moved}; ${hits.length} pixel(s) > 1: ${hits.slice(0, 4).join('; ')}; focused: ${active}`);
    if (hits.length) { fs.writeFileSync(`${OUT}/press${round}-a.png`, M.encodePng(prev)); fs.writeFileSync(`${OUT}/press${round}-b.png`, M.encodePng(img)); }
    prev = img;
  }
  await P.ctx.close();
} finally { await B.close(); }
