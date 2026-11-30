// exp-look0.mjs — pictures of both panes at Twist -0.001, 0, 0.001, 0.002 (the cut, held), and their differences.
import fs from 'node:fs';
import { openBrowser } from '../../tools/browser.mjs';
import { viewportOf } from '../../tools/pagekit.mjs';
import { openPage, panesOf, capture, readCards, sliderLoc, holdDown, setHeld, letGo, park, frames } from '../../tools/gate-page.mjs';
import { dist, diffMask, encodePng } from '../../tools/gate-measures.mjs';
const [sig = '3333', vpName = 'desktop', list = '-0.002,-0.001,0,0.001,0.002,0.003'] = process.argv.slice(2);
const OUT = '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/gate/exp/look0';
fs.mkdirSync(OUT, { recursive: true });
const B = await openBrowser();
try {
  const P = await openPage(B, B.url(`standalone/pqrs-pillows/site/index.html#k=${sig}`), viewportOf(vpName));
  const cards = await readCards(P), k = cards.findIndex((c) => c.active);
  const loc = sliderLoc(P, cards, k, 'tw');
  await holdDown(P, loc);
  const geo = await panesOf(P);
  let prev = null, pv = null;
  for (const v of list.split(',').map(Number)) {
    await setHeld(P, loc, v); await frames(P, 200);
    const c = await capture(P, geo, { scale: 'device' });
    fs.writeFileSync(`${OUT}/tw${v}.png`, c.png);
    const st = await P.F.evaluate(() => { const s = window.__pqrs.state(); return { tw: s.tw, key: s.key, perm: (s.perm || []).join(''), tri: JSON.stringify(s.tri || null) }; });
    if (prev) {
      const m = diffMask(prev.img, c.img, 24);
      const W = c.img.width, H = c.img.height, out = new Uint8Array(W * H * 3);
      for (let i = 0; i < W * H; i++) { const g = 255 - 0.35 * (255 - (c.img.data[3 * i] + c.img.data[3 * i + 1] + c.img.data[3 * i + 2]) / 3); out[3 * i] = m[i] ? 213 : g; out[3 * i + 1] = m[i] ? 94 : g; out[3 * i + 2] = m[i] ? 0 : g; }
      fs.writeFileSync(`${OUT}/diff${pv}_${v}.png`, encodePng({ width: W, height: H, data: out }));
      console.log(`${pv} -> ${v}: pattern ${dist(prev.pat, c.pat).toFixed(2)}, surface ${dist(prev.surf, c.surf).toFixed(2)}; state ${JSON.stringify(st)}`);
    } else console.log(`${v}: state ${JSON.stringify(st)}`);
    prev = c; pv = v;
  }
  await letGo(P, loc); await park(P);
  await P.ctx.close();
} finally { await B.close(); }
