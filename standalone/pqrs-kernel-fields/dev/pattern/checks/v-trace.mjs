import { openBrowser } from '../../../tools/browser.mjs';
import { viewportOf, newPage } from '../../../tools/pagekit.mjs';
const B = await openBrowser();
try {
  const { page } = await newPage(B.browser, viewportOf('desktop'));
  await page.goto(B.url('standalone/pqrs-kernel-fields/dev/pattern/index.html?sig=2345'));
  await page.waitForFunction(() => window.__pat && window.__pat.frames() > 0, null, { timeout: 30000 });
  const V = () => page.evaluate(() => window.__pat.glue.pattern.getView().V.map((x) => +x.toFixed(5)).join(','));
  console.log('opening V', await V());
  await page.evaluate(() => window.__pat.set({ tw: -0.01 }));
  console.log('tw -0.01 V', await V());
  await page.evaluate(() => { for (let k = 1; k <= 8; k++) window.__pat.set({ tw: -0.01 + 0.0025 * k }); });
  console.log('after cut steps V', await V());
} finally { await B.close(); }
