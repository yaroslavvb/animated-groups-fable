// exp-play.mjs — Play driven by Playwright's fake clock, one capture a frame (pillows build).
import fs from 'node:fs';
import { openBrowser } from '../../tools/browser.mjs';
import { viewportOf } from '../../tools/pagekit.mjs';
import { SEL, openPage, panesOf, capture, readCards, numbersOf, park } from '../../tools/gate-page.mjs';
import { dist, regionOf, jumpRule, twistSeries } from '../../tools/gate-measures.mjs';
const [sig = '3333', vpName = 'desktop', cardArg = '1', framesN = '200', every = '1'] = process.argv.slice(2);
const B = await openBrowser();
try {
  const P = await openPage(B, B.url(`standalone/pqrs-pillows/site/index.html#k=${sig}`), viewportOf(vpName), { clock: true });
  const now = await P.page.evaluate(() => Date.now());
  await P.page.clock.pauseAt(now + 100);
  P.clockOn = true;
  const k = Number(cardArg);
  const geo = await panesOf(P);
  const btn = P.F.locator(SEL.cards).nth(k).locator(SEL.playBtn).first();
  await btn.click(); await park(P);
  const t0 = Date.now();
  let prev = null; const rows = [];
  for (let i = 0; i < Number(framesN); i++) {
    await P.page.clock.runFor(16 * Number(every));
    const cards = await readCards(P);
    const cap = await capture(P, geo);
    const tw = numbersOf(cards[k])[1], L = cards.map((c) => numbersOf(c)[0]);
    if (prev) rows.push({ tw, L, dp: dist(prev.cap.pat, cap.pat), ds: dist(prev.cap.surf, cap.surf), playing: cards[k].playing });
    prev = { cap, tw };
    if (i === 0) rows.push({ tw, L, dp: 0, ds: 0, playing: cards[k].playing, first: true });
  }
  const ms = (Date.now() - t0) / Number(framesN);
  const s = twistSeries(rows.map((r) => r.tw));
  const jp = jumpRule(rows.slice(1).map((r) => r.dp)), js = jumpRule(rows.slice(1).map((r) => r.ds));
  console.log(`${framesN} frames (every ${every}), ${ms.toFixed(0)} ms each; twist ${rows[0].tw} .. ${rows[rows.length - 1].tw}: rises ${s.rises} falls ${s.falls} wraps ${s.wraps} stills ${s.stills} turns ${s.turns.toFixed(3)} biggest ${s.biggest.toFixed(4)}`);
  console.log(`pattern median ${jp.median.toFixed(3)} max ${jp.max.toFixed(3)} limit ${jp.limit.toFixed(3)} jumps ${jp.jumps.length}; surface median ${js.median.toFixed(3)} max ${js.max.toFixed(3)} limit ${js.limit.toFixed(3)} jumps ${js.jumps.map((j) => rows[j + 1].tw.toFixed(4)).join(',')}`);
  console.log('playing all frames:', rows.every((r) => r.playing), 'errors', JSON.stringify(P.errors));
  fs.writeFileSync('/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/gate/exp/play.tsv', 'tw\tdp\tds\n' + rows.map((r) => [r.tw, r.dp.toFixed(3), r.ds.toFixed(3)].join('\t')).join('\n') + '\n');
  await P.ctx.close();
} finally { await B.close(); }
