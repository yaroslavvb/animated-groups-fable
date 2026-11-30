// perf.mjs — script time per frame of a Twist drag and of Play, part by part (window.__pqrs.perf), on the mini's Chrome
import { openBrowser } from '../../../tools/browser.mjs';
import { viewportOf, newPage, settle } from '../../../tools/pagekit.mjs';
const page0 = process.argv[2] || 'standalone/pqrs-kernel-fields/dev/shell/index-real.html';
const B = await openBrowser();
try {
  for (const sig of ['3333', '2345', '2222']) {
    const { page } = await newPage(B.browser, viewportOf('desktop'), {});
    await page.goto(B.url(page0 + `#k=${sig}`));
    await settle(page, 1200);
    const drag = await page.evaluate(async () => {
      const P = window.__pqrs, frames = [];
      P.perfReset();
      let setMs = 0, drawMs = 0;
      for (let i = 0; i < 90; i++) {
        const s0 = performance.now();
        P.set({ tw: -0.45 + i * 0.01 }, { dragging: true });
        setMs += performance.now() - s0; drawMs += P.perf().last.total;
        const t0 = performance.now();
        await new Promise((r) => requestAnimationFrame(() => r()));
        frames.push(performance.now() - t0);
      }
      const p = P.perf(), d = p.drag, n = d.n || 1;
      return { n: d.n, pattern: d.pattern / n, cards: d.cards / n, surface: d.surface / n, rest: d.rest / n, total: d.total / n, worst: d.worst, limitAndInput: (setMs - drawMs) / 90 };
    });
    const look = await page.evaluate(async () => {
      const P = window.__pqrs, t = [];
      for (const a of [2.2, 2.4, 2.6, 2.8, 3.0]) { P.look({ alpha: a }); t.push(P.perf().look.total); await new Promise((r) => requestAnimationFrame(() => r())); }
      return t.map((x) => x.toFixed(2)).join(' ');
    });
    console.log(sig, 'Twist drag, ms a frame (mean):', Object.entries(drag).map(([k, v]) => `${k} ${typeof v === 'number' ? v.toFixed(2) : v}`).join(', '), '| a look change, ms:', look);
    await page.context().close();
  }
} finally { await B.close(); }
