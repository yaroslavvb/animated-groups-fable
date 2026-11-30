// probe-chain.mjs — integrator's probe of the gate's chain FAIL ("grabbing card 2 (no move) changed 0.006 % of the
// panes' pixels"): the chain's steps done as the gate does them (a held drag of card 1's Twist, let go, then a grab of
// card 2), the panes captured as the gate does (CDP, one pixel a css px) at let-go + 450 ms and later, and after the
// grab; for each pane the changed pixels' box, and the Surface's labels (their transforms) at each picture.
//   node dev/integrate/probe-chain.mjs [sig]
import fs from 'node:fs';
import { openBrowser } from '../../tools/browser.mjs';
import { viewportOf } from '../../tools/pagekit.mjs';
import * as G from '../../tools/gate-page.mjs';
import * as M from '../../tools/gate-measures.mjs';
const sig = process.argv[2] || '3333';
const OUT = '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/integrate/probe-chain';
fs.mkdirSync(OUT, { recursive: true });
const B = await openBrowser();
try {
  const P = await G.openPage(B, B.url(`standalone/pqrs-kernel-fields/site/index.html#k=${sig}`), viewportOf('desktop'));
  const labels = () => P.F.evaluate(() => [...document.querySelectorAll('#labels .r3d-label')].map((e) => `${e.textContent}@${e.style.transform}`).join(' '));
  const boxOf = (a, b) => { let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, n = 0; for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) { const i = 3 * (y * a.width + x); const d = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2])); if (d > 1) { n++; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } } return n ? `${n} px in [${x0}..${x1}] x [${y0}..${y1}]` : 'none'; };
  const cmp = (what, a, b) => console.log(`${what}: Pattern ${boxOf(a.pat, b.pat)}; Surface ${boxOf(a.surf, b.surf)}`);
  // as the chain: a drag of the cut's Twist by 0.17 of its track first
  let cards = await G.readCards(P);
  await G.dragBy(P, G.sliderLoc(P, cards, 0, 'tw'), 0.17); await G.park(P); await P.page.waitForTimeout(700);
  // a held stretch on card 1: ten steps of 0.002
  cards = await G.readCards(P);
  const tw = G.numbersOf(cards[0])[1], j = G.sliderIndex(cards[0], 'tw');
  await G.bringPanes(P, { card: 0, slider: j });
  const loc = G.sliderLoc(P, cards, 0, 'tw');
  await G.holdDown(P, loc);
  for (let s = 1; s <= 10; s++) { await G.stepTo(P, 0, j, Number((tw + 0.002 * s).toFixed(3))); }
  const geo = await G.panesOf(P);
  const last = await G.capture(P, geo); console.log('labels at the last step', await labels());
  await G.letGo(P, loc); await G.park(P);
  await P.page.waitForTimeout(450);
  const rel = await G.capture(P, geo); console.log('labels at let-go + 450 ms', await labels());
  cmp('last step -> let-go + 450 ms', last, rel);
  await P.page.waitForTimeout(1500);
  const rel2 = await G.capture(P, geo); console.log('labels at let-go + 1950 ms', await labels());
  cmp('let-go + 450 ms -> + 1950 ms', rel, rel2);
  // the grab of card 2 (no move), as the chain does it
  cards = await G.readCards(P);
  const j2 = G.sliderIndex(cards[1], 'tw');
  const geo2 = await G.bringPanes(P, { card: 1, slider: j2 });
  const loc2 = G.sliderLoc(P, cards, 1, 'tw');
  const before = await G.capture(P, geo2);
  console.log('geo before the grab', JSON.stringify(geo.box), JSON.stringify(geo2.box), 'scroll', JSON.stringify(geo.scroll), JSON.stringify(geo2.scroll));
  await G.holdDown(P, loc2); await P.page.waitForTimeout(150);
  await G.stepTo(P, 1, j2, null);
  const geo3 = await G.panesOf(P);
  const after = await G.capture(P, geo3); console.log('labels after the grab', await labels());
  cmp('before the grab -> after it', before, after);
  if (geo3.box.y !== geo2.box.y) console.log('the panes moved on the screen by the grab:', JSON.stringify(geo2.box), '->', JSON.stringify(geo3.box));
  fs.writeFileSync(`${OUT}/${sig}-before-grab.png`, before.png); fs.writeFileSync(`${OUT}/${sig}-after-grab.png`, after.png);
  await G.letGo(P, loc2); await G.park(P);
  console.log('errors', P.errors);
  await P.ctx.close();
} finally { await B.close(); }
