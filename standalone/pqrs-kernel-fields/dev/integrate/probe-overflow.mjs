// probe-overflow.mjs — integrator's probe: which elements of the Tutorial reach past a phone's screen?
//   node dev/integrate/probe-overflow.mjs [width]
import { openBrowser } from '../../tools/browser.mjs';
import * as G from '../../tools/gate-page.mjs';
const width = Number(process.argv[2]) || 390;
const B = await openBrowser();
try {
  const vp = { name: 'phone', width, height: 844, scale: 3, phone: true };
  const P = await G.openPage(B, B.url('standalone/pqrs-kernel-fields/site/index.html#tutorial'), vp);
  await P.page.waitForTimeout(800);
  const out = await P.F.evaluate(() => {
    const vw = document.documentElement.clientWidth, list = [];
    for (const e of document.querySelectorAll('#tutorial *')) {
      const b = e.getBoundingClientRect();
      if (b.width === 0) continue;
      if (b.right > vw + 0.5) {
        // the nearest formula container and its source
        const c = e.closest('mjx-container') || e;
        list.push({ tag: e.tagName.toLowerCase(), cls: e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className, right: Math.round(b.right), w: Math.round(b.width), container: c.tagName.toLowerCase(), display: c.getAttribute && c.getAttribute('display'), text: (c.getAttribute && (c.getAttribute('aria-label') || c.getAttribute('data-tex'))) || (c.textContent || '').slice(0, 80), para: (e.closest('p, .tut-sec') || {}).id || ((e.closest('p') || {}).textContent || '').slice(0, 60) });
      }
    }
    // keep the outermost of each
    const seen = new Set(), top = [];
    for (const x of list) { const k = x.text + '|' + x.para; if (seen.has(k)) continue; seen.add(k); top.push(x); }
    return { vw, scrollW: document.documentElement.scrollWidth, items: top.slice(0, 20) };
  });
  console.log(JSON.stringify(out, null, 1));
  await P.ctx.close();
} finally { await B.close(); }
