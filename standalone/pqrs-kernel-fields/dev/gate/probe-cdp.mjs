// probe-cdp.mjs — one CDP capture of both panes (their union box) vs Playwright element shots, on the pillows build.
import { openBrowser } from '../../tools/browser.mjs';
import { viewportOf, newPage, settle } from '../../tools/pagekit.mjs';
const B = await openBrowser();
console.log('browser:', B.where);
try {
  for (const name of ['desktop', 'phone']) {
    const vp = viewportOf(name);
    const { page, ctx } = await newPage(B.browser, vp);
    await page.goto(B.url('standalone/pqrs-pillows/site/index.html#k=3333'), { waitUntil: 'load' });
    await page.waitForFunction(() => document.querySelectorAll('#cards .pq-card').length >= 3, null, { timeout: 30000 });
    await settle(page, 1500);
    const cdp = await ctx.newCDPSession(page);
    const box = await page.evaluate(() => { const u = (s) => document.querySelector(s).getBoundingClientRect(); const a = u('#pat-wrap'), b = u('#surf-wrap'); const x0 = Math.min(a.left, b.left), y0 = Math.min(a.top, b.top), x1 = Math.max(a.right, b.right), y1 = Math.max(a.bottom, b.bottom); return { x: x0 + scrollX, y: y0 + scrollY, width: x1 - x0, height: y1 - y0 }; });
    console.log(name, 'union box', JSON.stringify(box));
    for (const [fmt, sc, fast] of [['png', 1, true], ['png', 1, false], ['png', vp.scale, true], ['jpeg', 1, true]]) {
      const t = Date.now(); let bytes = 0;
      for (let i = 0; i < 6; i++) {
        const r = await cdp.send('Page.captureScreenshot', { format: fmt, quality: fmt === 'jpeg' ? 92 : undefined, clip: { ...box, scale: sc / vp.scale }, optimizeForSpeed: fast, captureBeyondViewport: false, fromSurface: true });
        bytes += r.data.length * 0.75;
      }
      console.log(name, `cdp ${fmt} clip-scale ${sc}/${vp.scale} fast=${fast}:`, ((Date.now() - t) / 6).toFixed(0), 'ms,', (bytes / 6 / 1024).toFixed(0), 'kB');
    }
    await ctx.close();
  }
} finally { await B.close(); }
