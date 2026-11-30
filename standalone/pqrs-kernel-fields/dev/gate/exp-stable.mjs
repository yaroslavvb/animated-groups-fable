// exp-stable.mjs — is the Pattern pane the same picture over time with nothing done, and after lines on + off?
import { openBrowser } from '../../tools/browser.mjs';
import { viewportOf } from '../../tools/pagekit.mjs';
import * as G from '../../tools/gate-page.mjs';
import * as M from '../../tools/gate-measures.mjs';
const B = await openBrowser();
try {
  const P = await G.openPage(B, B.url('standalone/pqrs-kernel-fields/site/index.html'), viewportOf('desktop'));
  const shot = async () => { const geo = await G.bringPanes(P); const c = await G.capture(P, geo, { scale: 'device' }); return { c, reg: G.patRegion(geo, c) }; };
  const cmp = (a, b, what) => console.log(`${what}: whole pane > 1: ${(100 * M.changedShare(a.c.pat, b.c.pat, 1)).toFixed(3)} %, > 24: ${(100 * M.changedShare(a.c.pat, b.c.pat, 24)).toFixed(3)} %; inside 0.85 of the disc > 1: ${(100 * M.changedShare(a.c.pat, b.c.pat, 1, a.reg)).toFixed(3)} %, > 24: ${(100 * M.changedShare(a.c.pat, b.c.pat, 24, a.reg)).toFixed(3)} %, max ${M.maxDiff(a.c.pat, b.c.pat, a.reg)}; surface > 1: ${(100 * M.changedShare(a.c.surf, b.c.surf, 1)).toFixed(3)} %`);
  const a = await shot(); await P.page.waitForTimeout(2500); const b = await shot();
  cmp(a, b, 'nothing done, 2.5 s apart');
  await P.F.evaluate(() => window.__pqrs.lines(true)); await P.page.waitForTimeout(800);
  await P.F.evaluate(() => window.__pqrs.lines(false)); await P.page.waitForTimeout(800);
  const c = await shot();
  cmp(b, c, 'lines on and off through the hook');
  await P.F.evaluate(() => window.__pqrs.look({ omega: 0.6 })); await P.page.waitForTimeout(500);
  await P.F.evaluate(() => window.__pqrs.look({ omega: 0.5 })); await P.page.waitForTimeout(800);
  const d = await shot();
  cmp(c, d, 'omega 0.6 and back to 0.5 through the hook');
  await P.page.mouse.move(400, 400); await P.page.waitForTimeout(300); await G.park(P); await P.page.waitForTimeout(800);
  const e = await shot();
  cmp(d, e, 'the mouse over the pane and away');
  await P.ctx.close();
} finally { await B.close(); }
