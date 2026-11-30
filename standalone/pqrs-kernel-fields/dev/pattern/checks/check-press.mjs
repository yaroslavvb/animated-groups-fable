// check-press.mjs — a press without a move changes nothing: a real mouse press (down and up on the thumb, no move) on
// another card's Length or Twist slider makes that card the cut (a flip) and must not change one pixel of the pane:
// the field's canvas, the overlay, the legend. Compared in the page (every device pixel of the composited canvases)
// and as screenshots of the whole wrap (the legend included), at once and again 400 ms later (no late redraw).
// Then the next slider move from the pressed card: the picture changes by about what one such step changes.
//   node dev/pattern/checks/check-press.mjs [--sigs 3333,2345,2222,2223]
import fs from 'node:fs';
import { openBrowser } from '../../../tools/browser.mjs';
import { viewportOf, newPage, settle, pressRange, setRange } from '../../../tools/pagekit.mjs';
import { diffStats, readRGBA } from '../../../tools/pixdiff.mjs';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SIGS = arg('--sigs', '3333,2345,2222,2223').split(','), S = '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/pattern';
const INPAGE = fs.readFileSync(new URL('./inpage.js', import.meta.url), 'utf8');
const B = await openBrowser();
let bad = 0;
const out = [];
try {
  const { page, errors } = await newPage(B.browser, viewportOf('desktop'));
  for (const sig of SIGS) {
    await page.goto(B.url(`standalone/pqrs-kernel-fields/dev/pattern/index.html?sig=${sig}`));
    await page.waitForFunction(() => window.__pat && window.__pat.frames() > 0, null, { timeout: 30000 });
    await page.evaluate(INPAGE);
    await page.evaluate(() => window.__pat.set({ tw: 0.137 }));          // off any mirror-symmetric number
    await settle(page, 300);
    for (const [key, which] of [['02|13', 'L'], ['03|12', 'tw'], ['01|23', 'L'], ['02|13', 'tw'], ['03|12', 'L'], ['01|23', 'tw']]) {
      {
        const now = await page.evaluate(() => window.__pat.state().key);
        if (key === now) continue;
        const sel = `.card[data-key="${key}"] input[data-n="${which}"]`;
        const before = await page.evaluate(() => { window.__chk.keep('a'); return { frames: window.__pat.frames(), legend: window.__chk.legendText(), key: window.__pat.state().key }; });
        await page.locator('#pat-wrap').screenshot({ path: `${S}/shots/press-a.png` });
        await pressRange(page, sel);
        await settle(page, 30);
        const b = await page.evaluate(() => ({ d: window.__chk.compare('a'), frames: window.__pat.frames(), key: window.__pat.state().key, waiting: window.__pat.glue.waiting }));
        await page.locator('#pat-wrap').screenshot({ path: `${S}/shots/press-b.png` });
        await page.waitForTimeout(400);
        const c = await page.evaluate(() => ({ d: window.__chk.compare('a'), legend: window.__chk.legendText(), frames: window.__pat.frames() }));
        await page.locator('#pat-wrap').screenshot({ path: `${S}/shots/press-c.png` });
        const sB = diffStats(await readRGBA(`${S}/shots/press-a.png`), await readRGBA(`${S}/shots/press-b.png`));
        const sC = diffStats(await readRGBA(`${S}/shots/press-a.png`), await readRGBA(`${S}/shots/press-c.png`));
        const flipped = b.key === key && before.key !== key;
        const ok = flipped && b.d.changed === 0 && c.d.changed === 0 && sB.max === 0 && sC.max === 0 && before.legend === c.legend && b.frames === before.frames && c.frames === before.frames;
        if (!ok) bad++;
        const row = { sig, press: `${key} ${which}`, flipped, waiting: b.waiting, framesDrawn: c.frames - before.frames, canvasPixelsChanged: [b.d.changed, c.d.changed], screenshotMax: [sB.max, sC.max], legendSame: before.legend === c.legend, ok };
        console.log(`${sig} press ${key} ${which.padEnd(2)} flipped ${flipped} (waiting ${b.waiting}) frames drawn ${c.frames - before.frames}  canvas px changed ${b.d.changed}/${c.d.changed}  screenshot max ${sB.max}/${sC.max}  legend same ${row.legendSame}  ${ok ? 'ok' : 'FAIL'}`);
        // the next slider move, from the pressed card
        const v = Number(await page.locator(sel).inputValue()), step = which === 'tw' ? 0.002 : 0.004;
        await setRange(page, sel, v + step);
        await settle(page, 50);
        const d = await page.evaluate(() => window.__chk.compare('a'));
        row.nextStep = d;
        console.log(`      then ${which} +${step}: mean change ${d.mean.toFixed(3)} of 255, ${(100 * d.over8).toFixed(2)} % of pixels by more than 8`);
        out.push(row);
      }
    }
  }
  console.log('errors', errors.length ? errors : 'none');
  if (errors.length) bad++;
} finally { await B.close(); }
fs.writeFileSync(`${S}/press.json`, JSON.stringify(out, null, 1));
console.log(bad ? `FAIL: ${bad}` : 'every press changed nothing');
process.exit(bad ? 1 : 0);
