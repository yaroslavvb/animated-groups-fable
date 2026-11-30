// press-jump.mjs — pictures either side of the first slider step after a press (the film's 2345 case), and the diff.
import fs from 'node:fs';
import { openBrowser } from '../../../tools/browser.mjs';
import { viewportOf, newPage } from '../../../tools/pagekit.mjs';
const OUT = '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/pattern/shots/pressjump';
fs.mkdirSync(OUT, { recursive: true });
const INPAGE = fs.readFileSync(new URL('./inpage.js', import.meta.url), 'utf8');
const B = await openBrowser();
try {
  const { page } = await newPage(B.browser, viewportOf('desktop'));
  await page.goto(B.url('standalone/pqrs-kernel-fields/dev/pattern/index.html?sig=2345'));
  await page.waitForFunction(() => window.__pat && window.__pat.frames() > 0, null, { timeout: 30000 });
  await page.evaluate(INPAGE);
  const snap = async (name) => { const url = await page.evaluate(() => window.__chk.composite().canvas.toDataURL('image/png')); fs.writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(',')[1], 'base64')); };
  const info = () => page.evaluate(() => ({ st: window.__pat.state(), waiting: window.__pat.glue.waiting, V: window.__pat.glue.pattern.getView().V.map((x) => +x.toFixed(5)).join(','), probe: (window.__pat.probe() || []).map((p) => [p.f, +p.x.toFixed(2), +p.y.toFixed(2)]) }));
  await page.evaluate(() => { window.__pat.set({ tw: -0.01 }); for (let k = 1; k <= 8; k++) window.__pat.set({ tw: -0.01 + 0.0025 * k }); });
  console.log('cut steps done', JSON.stringify(await info()));
  await page.evaluate(() => window.__pat.press('02|13'));
  const tw2 = await page.evaluate(() => Number(document.querySelector('.card[data-key="02|13"] input[data-n="tw"]').value));
  for (let k = 1; k <= 6; k++) await page.evaluate((t) => window.__pat.set({ tw: t }, '02|13'), tw2 + 0.0025 * k);
  console.log('02|13 steps done', JSON.stringify(await info()));
  await snap('a-before-press');
  await page.evaluate(() => window.__pat.press('03|12'));
  console.log('pressed 03|12', JSON.stringify(await info()));
  await snap('b-after-press');
  const tw3 = await page.evaluate(() => Number(document.querySelector('.card[data-key="03|12"] input[data-n="tw"]').value));
  const st3 = await page.evaluate(() => window.__pat.state());
  console.log('03|12 slider value', tw3, 'state tw', st3.tw);
  await page.evaluate((t) => window.__pat.set({ tw: t }, '03|12'), tw3 + 0.0025);
  console.log('first step', JSON.stringify(await info()));
  await snap('c-first-step');
  await page.evaluate((t) => window.__pat.set({ tw: t }, '03|12'), tw3 + 0.005);
  await snap('d-second-step');
  // the same first step taken from the state itself (not the slider's rounded value)
} finally { await B.close(); }
