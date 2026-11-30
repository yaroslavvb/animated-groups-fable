// exp-sweep.mjs — first look: the step measure of both panes along a Twist sweep and a Length sweep on the pillows build.
//   node dev/gate/exp-sweep.mjs [sig] [viewport] [card] [labels:hide|show]
import fs from 'node:fs';
import { openBrowser } from '../../tools/browser.mjs';
import { viewportOf } from '../../tools/pagekit.mjs';
import { openPage, panesOf, capture, readCards, sliderLoc, holdDown, setHeld, letGo, park, frames, pressChip, numbersOf, hideLabels, bringPanes } from '../../tools/gate-page.mjs';
import { dist, regionOf, jumpRule } from '../../tools/gate-measures.mjs';
const [sig = '3333', vpName = 'desktop', cardArg = 'cut', labels = 'show'] = process.argv.slice(2);
const OUT = '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/gate/exp';
fs.mkdirSync(OUT, { recursive: true });
const B = await openBrowser();
const t0 = Date.now();
try {
  const P = await openPage(B, B.url(`standalone/pqrs-pillows/site/index.html#k=${sig}`), viewportOf(vpName));
  if (labels === 'hide') await hideLabels(P);
  let cards = await readCards(P);
  const k = cardArg === 'cut' ? cards.findIndex((c) => c.active) : Number(cardArg);
  console.log('cards', cards.map((c) => `${c.key}${c.active ? '*' : ''} ${c.texts.join(' / ')}`).join(' | '));
  for (const [which, from, to, n] of [['tw', -0.5, 0.5, 200], ['L', null, null, 120]]) {
    cards = await readCards(P);
    const loc = sliderLoc(P, cards, k, which);
    await loc.scrollIntoViewIfNeeded();
    const t = await holdDown(P, loc);
    const lo = from ?? t.range.min, hi = to ?? t.range.max;
    await setHeld(P, loc, lo); await frames(P, 250);
    const geo = await panesOf(P);
    const regP = regionOf(Math.round(geo.pat.w), Math.round(geo.pat.h), null);
    let prev = await capture(P, geo);
    const discP = regionOf(prev.pat.width, prev.pat.height, 0.85 * 2 * geo.patDisc.r / Math.min(prev.pat.width, prev.pat.height), [geo.patDisc.cx - geo.pat.x, geo.patDisc.cy - geo.pat.y]);
    const rows = [];
    const ts = Date.now();
    for (let i = 1; i <= n; i++) {
      const v = Number((lo + ((hi - lo) * i) / n).toFixed(6));
      const got = await setHeld(P, loc, v);
      await frames(P, 30);
      const cap = await capture(P, geo);
      rows.push({ i, v, got, dp: dist(prev.pat, cap.pat, discP), ds: dist(prev.surf, cap.surf) });
      prev = cap;
    }
    await letGo(P, loc); await park(P);
    const ms = (Date.now() - ts) / n;
    const rp = jumpRule(rows.map((r) => r.dp)), rs = jumpRule(rows.map((r) => r.ds));
    console.log(`${which} ${lo}..${hi} in ${n}: ${ms.toFixed(0)} ms a step; pattern median ${rp.median.toFixed(3)} max ${rp.max.toFixed(3)} at ${rows[rp.worst].v} limit ${rp.limit.toFixed(3)} jumps ${rp.jumps.map((j) => rows[j].v).join(',')}; surface median ${rs.median.toFixed(3)} max ${rs.max.toFixed(3)} at ${rows[rs.worst].v} limit ${rs.limit.toFixed(3)} jumps ${rs.jumps.map((j) => rows[j].v).join(',')}`);
    fs.writeFileSync(`${OUT}/sweep-${sig}-${vpName}-${which}-${labels}.tsv`, 'i\tv\tgot\tdp\tds\n' + rows.map((r) => [r.i, r.v, r.got, r.dp.toFixed(4), r.ds.toFixed(4)].join('\t')).join('\n') + '\n');
    cards = await readCards(P);
    console.log('cards', cards.map((c) => `${c.key}${c.active ? '*' : ''} ${c.texts.join(' / ')}`).join(' | '));
  }
  console.log('errors', JSON.stringify(P.errors));
  await P.ctx.close();
} finally { await B.close(); }
console.log('total', ((Date.now() - t0) / 1000).toFixed(1), 's');
