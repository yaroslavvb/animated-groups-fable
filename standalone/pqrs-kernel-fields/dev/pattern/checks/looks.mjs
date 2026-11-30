// looks.mjs — pictures of the Pattern pane in each look preset, and with the partition lines, for the summary.
import fs from 'node:fs';
import { openBrowser } from '../../../tools/browser.mjs';
import { viewportOf, newPage, settle } from '../../../tools/pagekit.mjs';
const OUT = '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/pattern/shots/looks';
fs.mkdirSync(OUT, { recursive: true });
const B = await openBrowser();
try {
  const { page, errors } = await newPage(B.browser, viewportOf('desktop'));
  for (const sig of ['3333', '2345', '2222']) {
    await page.goto(B.url(`standalone/pqrs-kernel-fields/dev/pattern/index.html?sig=${sig}`));
    await page.waitForFunction(() => window.__pat && window.__pat.frames() > 0, null, { timeout: 30000 });
    await page.evaluate(() => window.__pat.set({ tw: 0.137 }));
    for (const key of ['pinwheels', 'beads', 'wells', 'glass']) {
      await page.selectOption('#look', key);
      await settle(page, 150);
      await page.locator('#pat-wrap').screenshot({ path: `${OUT}/${sig}-${key}.png` });
    }
    await page.selectOption('#look', 'pinwheels');
    await page.check('#kf-lines');
    await settle(page, 150);
    await page.locator('#pat-wrap').screenshot({ path: `${OUT}/${sig}-lines.png` });
    await page.uncheck('#kf-lines');
  }
  console.log('errors', errors.length ? errors : 'none');
} finally { await B.close(); }
