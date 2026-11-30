// debug-film.mjs — the Play film of one address, frame by frame around a twist: the picture's change, the camera
// radius, the renderer's draw count and view, and the easing.  node dev/surface/debug-film.mjs '#k=3333&tw=0.3&card=2' -0.066
import { openBrowser } from '../../tools/browser.mjs';
import { viewportOf, newPage, settle } from '../../tools/pagekit.mjs';
const [hash = '#k=3333&tw=0.3&card=2', at = '-0.066'] = process.argv.slice(2);
const B = await openBrowser({ where: process.env.PQRS_BROWSER || 'auto' });
try {
  const errors = [];
  const { page } = await newPage(B.browser, viewportOf('1280x900@2'), { errors });
  await page.goto(B.url('standalone/pqrs-kernel-fields/dev/surface/index.html' + hash), { waitUntil: 'load' });
  await page.waitForFunction(() => window.__surf && window.__surf.ready, null, { timeout: 30000 });
  await settle(page, 400);
  const rows = await page.evaluate((at) => {
    const S = window.__surf, pane = S.pane(), sm = S.model(), out = [];
    const c = document.getElementById('view'), t = document.createElement('canvas'); t.width = c.width; t.height = c.height;
    const x = t.getContext('2d', { willReadFrequently: true });
    const grab = () => { x.clearRect(0, 0, t.width, t.height); x.drawImage(c, 0, 0); return x.getImageData(0, 0, t.width, t.height).data; };
    pane.render();
    let prev = grab();
    for (let i = 0; i < 560; i++) {
      S.turn(0.002);
      const cur = grab();
      let sum = 0; for (let k = 0; k < cur.length; k += 4) { const a = cur[k + 3] / 255, b = prev[k + 3] / 255; let d = 0; for (let ch = 0; ch < 3; ch++) d = Math.max(d, Math.abs(cur[k + ch] * a + 255 * (1 - a) - (prev[k + ch] * b + 255 * (1 - b)))); sum += d; }
      const st = S.state(), fr = sm.frame();
      if (Math.abs(st.tw - at) < 0.007) out.push({ tw: +st.tw.toFixed(4), mean: +(sum / (cur.length / 4)).toFixed(3), R: +fr.frame.radius.toFixed(4), frames: pane.R.stats.frames, view: pane.getView().zoom.toFixed(3), s: fr.ease ? +fr.ease.s.toFixed(3) : 1, field: pane.R.stats.field });
      prev = cur;
    }
    return out;
  }, Number(at));
  for (const r of rows) console.log(JSON.stringify(r));
  if (errors.length) console.log(errors);
} finally { await B.close(); }
