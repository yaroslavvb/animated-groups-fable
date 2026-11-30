// lines-pop.mjs — pictures of the Pattern pane with the partition lines on, either side of the cut's Twist 0 (where an
// inactive card's loop gives way to its twin) and of the whole-turn wrap: field + overlay, and the difference.
import fs from 'node:fs';
import { openBrowser } from '../../../tools/browser.mjs';
import { viewportOf, newPage, settle } from '../../../tools/pagekit.mjs';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SIG = arg('--sig', '2345'), OUT = '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/pattern/shots/lines';
fs.mkdirSync(OUT, { recursive: true });
const INPAGE = fs.readFileSync(new URL('./inpage.js', import.meta.url), 'utf8');
const B = await openBrowser();
try {
  const { page } = await newPage(B.browser, viewportOf('desktop'));
  await page.goto(B.url(`standalone/pqrs-kernel-fields/dev/pattern/index.html?sig=${SIG}&lines=1`));
  await page.waitForFunction(() => window.__pat && window.__pat.frames() > 0, null, { timeout: 30000 });
  await page.evaluate(INPAGE);
  for (const tw of (arg('--tws', '-0.0025,0,0.0025,0.005')).split(',').map(Number)) {
    const url = await page.evaluate((t) => { window.__pat.set({ tw: t }); const c = window.__chk.composite(); return c.canvas.toDataURL('image/png'); }, tw);
    fs.writeFileSync(`${OUT}/${SIG}-tw${tw}.png`, Buffer.from(url.split(',')[1], 'base64'));
    console.log('wrote', `${OUT}/${SIG}-tw${tw}.png`);
  }
} finally { await B.close(); }
