// exp-look-drag.mjs — does a kernel slider drag leave the picture the page draws for the same look when opened fresh?
import { openBrowser } from '../../tools/browser.mjs';
import { viewportOf } from '../../tools/pagekit.mjs';
import * as G from '../../tools/gate-page.mjs';
import * as M from '../../tools/gate-measures.mjs';
const B = await openBrowser();
try {
  const vp = viewportOf('desktop');
  const P = await G.openPage(B, B.url('standalone/pqrs-kernel-fields/site/index.html#st=glass&a=2.43'), vp);
  const shot = async (Q) => { const geo = await G.bringPanes(Q); const c = await G.capture(Q, geo, { scale: 'device' }); return { c, reg: G.patRegion(geo, c) }; };
  const cmp = (a, b, what) => console.log(`${what}: Pattern mean ${M.dist(a.c.pat, b.c.pat).toFixed(3)}, > 1 ${(100 * M.changedShare(a.c.pat, b.c.pat, 1)).toFixed(3)} %, inside the disc > 8 ${(100 * M.changedShare(a.c.pat, b.c.pat, 8, a.reg)).toFixed(3)} %, max ${M.maxDiff(a.c.pat, b.c.pat)}; Surface mean ${M.dist(a.c.surf, b.c.surf).toFixed(3)}`);
  const A = await shot(P);
  console.log('look', JSON.stringify(await P.F.evaluate(() => window.__pqrs.look())));
  await P.F.evaluate(() => window.__pqrs.look({ alpha: 2.42 })); await P.page.waitForTimeout(300);
  await P.F.evaluate(() => window.__pqrs.look({ alpha: 2.43 })); await P.page.waitForTimeout(600);
  const Bp = await shot(P); cmp(A, Bp, 'hook 2.42 then 2.43');
  const loc = P.F.locator('#kf-panel input[data-k="alpha"]').first();
  await G.bringPanes(P, '#kf-panel input[data-k="alpha"]');
  await G.holdDown(P, loc);
  await G.setHeld(P, loc, 2.40); await P.page.waitForTimeout(200);
  await G.setHeld(P, loc, 2.43); await P.page.waitForTimeout(200);
  const Cheld = await shot(P); cmp(A, Cheld, 'slider held at 2.43 (from 2.40)');
  await G.letGo(P, loc); await G.park(P); await P.page.waitForTimeout(800);
  const C = await shot(P); cmp(A, C, 'slider let go at 2.43');
  console.log('look after', JSON.stringify(await P.F.evaluate(() => window.__pqrs.look())));
  await P.ctx.close();
} finally { await B.close(); }
