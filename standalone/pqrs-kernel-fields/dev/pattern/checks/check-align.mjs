// check-align.mjs — the marks sit on the field's rotation centres: for each of the four cone points' copies nearest the
// view's middle, the drawn mark's centre (the overlay's own pixels) against the field's rotation centre (the field's
// raw values, layer.readField, symmetric under the turn by 2 pi / n), in device px. At the opening view, after slides
// of the view by a mouse drag (and its coast), after a press on another card and a following slider move, at device
// scale 1 and 2 and at two pane sizes. Pass: mark-to-rosette <= 1 device px for every mark with some mass.
//   node dev/pattern/checks/check-align.mjs [--sigs 2222,3333,2345] [--out file.json]
import fs from 'node:fs';
import { openBrowser } from '../../../tools/browser.mjs';
import { viewportOf, newPage, settle, pressRange, setRange } from '../../../tools/pagekit.mjs';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SIGS = arg('--sigs', '2222,3333,2345').split(','), OUT = arg('--out', '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/pattern/align.json');
const INPAGE = fs.readFileSync(new URL('./inpage.js', import.meta.url), 'utf8');
const B = await openBrowser();
const rows = [], errorsAll = [];
async function measure(page, sig, scene, vp) {
  const r = await page.evaluate(() => window.__chk.align());
  for (const m of r) rows.push({ sig, scene, vp, ...m });
  const worst = Math.max(...r.filter((m) => m.markMass > 2).map((m) => m.markToRosette));
  console.log(`${sig} ${vp} ${scene.padEnd(22)} mark-rosette ${r.map((m) => (m.markToRosette === null ? '  -  ' : m.markToRosette.toFixed(3))).join(' ')}  probe-rosette ${r.map((m) => m.probeToRosette.toFixed(3)).join(' ')}  worst ${worst.toFixed(3)}`);
}
try {
  for (const [vpName, pane] of [['desktop', 444], ['1280x900@1', 444], ['desktop', 300]]) {
    const vp = viewportOf(vpName), tag = `${vpName}/${pane}`;
    const { page, errors } = await newPage(B.browser, vp);
    for (const sig of SIGS) {
      await page.goto(B.url(`standalone/pqrs-kernel-fields/dev/pattern/index.html?sig=${sig}&pane=${pane}`));
      await page.waitForFunction(() => window.__pat && window.__pat.frames() > 0, null, { timeout: 30000 });
      await page.evaluate(INPAGE);
      await settle(page, 200);
      await measure(page, sig, 'opening', tag);
      // a slide by the mouse, released while moving (it coasts), then at rest
      const box = await page.locator('#pattern').boundingBox();
      const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
      await page.mouse.move(cx, cy); await page.mouse.down();
      for (let i = 1; i <= 12; i++) { await page.mouse.move(cx + 9 * i, cy + 5 * i); await page.waitForTimeout(16); }
      await page.mouse.up();
      await page.waitForTimeout(900); await settle(page, 100);
      await measure(page, sig, 'after a slide + coast', tag);
      await page.mouse.move(cx, cy); await page.mouse.down();
      for (let i = 1; i <= 10; i++) { await page.mouse.move(cx - 13 * i, cy + 2 * i); await page.waitForTimeout(16); }
      await page.waitForTimeout(120); await page.mouse.up();
      await settle(page, 300);
      await measure(page, sig, 'after a second slide', tag);
      // a press on another card's Twist (a flip: nothing drawn), then that slider moved a little
      const key = await page.evaluate(() => (window.__pat.state().key === '02|13' ? '03|12' : '02|13'));
      const tw = `.card[data-key="${key}"] input[data-n="tw"]`;
      await pressRange(page, tw);
      await settle(page, 100);
      const v = await page.locator(tw).inputValue();
      await setRange(page, tw, Math.max(-0.5, Math.min(0.5, Number(v) + 0.013)));
      await settle(page, 200);
      await measure(page, sig, 'press + slider move', tag);
    }
    errorsAll.push(...errors);
    await page.context().close();
  }
} finally { await B.close(); }
const marked = rows.filter((m) => m.markMass > 2), worst = Math.max(...marked.map((m) => m.markToRosette));
fs.writeFileSync(OUT, JSON.stringify({ when: new Date().toISOString(), worstMarkToRosette: worst, rows }, null, 1));
console.log(`\n${marked.length} marks measured; worst mark-to-rosette ${worst.toFixed(3)} device px; errors: ${errorsAll.length ? errorsAll.join(' | ') : 'none'}`);
process.exit(worst <= 1 && !errorsAll.length ? 0 : 1);
