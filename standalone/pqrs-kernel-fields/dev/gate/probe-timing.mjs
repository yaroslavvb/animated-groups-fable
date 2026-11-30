// probe-timing.mjs — how long element screenshots take through tools/browser.mjs (mini pool or local), on the pillows build.
import { openBrowser } from '../../tools/browser.mjs';
import { viewportOf, newPage, settle } from '../../tools/pagekit.mjs';
const B = await openBrowser();
console.log('browser:', B.where);
try {
  for (const name of ['desktop', 'phone']) {
    const { page, errors, ctx } = await newPage(B.browser, viewportOf(name));
    let t = Date.now();
    await page.goto(B.url('standalone/pqrs-pillows/site/index.html#k=3333'), { waitUntil: 'load' });
    await page.waitForFunction(() => document.querySelectorAll('#cards .pq-card').length >= 3, null, { timeout: 30000 });
    await settle(page, 1500);
    console.log(name, 'open', Date.now() - t, 'ms');
    for (const [sel, scale] of [['#pat-wrap', 'device'], ['#pat-wrap', 'css'], ['#surf-wrap', 'device'], ['#surf-wrap', 'css']]) {
      t = Date.now();
      let bytes = 0;
      for (let i = 0; i < 6; i++) { const b = await page.locator(sel).first().screenshot({ scale }); bytes += b.length; }
      console.log(name, sel, scale, ((Date.now() - t) / 6).toFixed(0), 'ms per shot,', (bytes / 6 / 1024).toFixed(0), 'kB');
    }
    t = Date.now();
    for (let i = 0; i < 20; i++) await page.evaluate(() => window.__pqrs.state().tw);
    console.log(name, 'evaluate round trip', ((Date.now() - t) / 20).toFixed(1), 'ms');
    t = Date.now();
    for (let i = 0; i < 20; i++) await settle(page);
    console.log(name, 'settle (2 rAF)', ((Date.now() - t) / 20).toFixed(1), 'ms');
    const box = await page.evaluate(() => { const r = (s) => { const e = document.querySelector(s).getBoundingClientRect(); return [Math.round(e.width), Math.round(e.height)]; }; return { pat: r('#pat-wrap'), surf: r('#surf-wrap'), dpr: devicePixelRatio, canv: [...document.querySelectorAll('#pat-wrap canvas, #surf-wrap canvas')].map((c) => `${c.parentElement.id || c.parentElement.className}:${c.width}x${c.height}:${c.getContext ? '' : ''}`) }; });
    console.log(name, JSON.stringify(box));
    console.log(name, 'errors', JSON.stringify(errors));
    await ctx.close();
  }
} finally { await B.close(); }
