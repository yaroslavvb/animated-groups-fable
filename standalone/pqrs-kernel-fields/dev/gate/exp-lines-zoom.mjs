// exp-lines-zoom.mjs — the partition lines near each cone point (crops of the Pattern pane, lines off / on).
import fs from 'node:fs';
import { openBrowser } from '../../tools/browser.mjs';
import { viewportOf } from '../../tools/pagekit.mjs';
import * as G from '../../tools/gate-page.mjs';
import * as M from '../../tools/gate-measures.mjs';
const OUT = '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/gate/exp/lines-zoom';
fs.mkdirSync(OUT, { recursive: true });
const B = await openBrowser();
try {
  const P = await G.openPage(B, B.url('standalone/pqrs-kernel-fields/site/index.html'), viewportOf('desktop'));
  const shot = async () => { const geo = await G.bringPanes(P); return G.capture(P, geo, { scale: 'device' }); };
  const off = await shot();
  await P.F.evaluate(() => window.__pqrs.lines(true)); await P.page.waitForTimeout(800);
  const on = await shot();
  const pr = await P.F.evaluate(() => window.__pqrs.probe());
  console.log(JSON.stringify(pr.map((q) => ({ f: q.f, n: q.n, x: q.x, y: q.y, css: q.css }))));
  const files = [];
  for (const q of pr) {
    for (const [name, c] of [['off', off], ['on', on]]) {
      const half = 60 * 2;
      const img = M.crop(c.pat, q.css[0] * c.f - half, q.css[1] * c.f - half, 2 * half, 2 * half);
      const f = `${OUT}/cone${q.f}-${name}.png`; fs.writeFileSync(f, M.encodePng(img)); files.push(f);
    }
  }
  console.log(files.join(' '));
  await P.ctx.close();
} finally { await B.close(); }
