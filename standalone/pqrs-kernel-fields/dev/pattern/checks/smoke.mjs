// smoke.mjs — the dev page opens without errors for a few signatures; pictures of the pane.
//   node dev/pattern/checks/smoke.mjs [--kf stub|real] [--out dir]
import { openBrowser } from '../../../tools/browser.mjs';
import { viewportOf, newPage, settle, shotOf } from '../../../tools/pagekit.mjs';
import fs from 'node:fs';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const kf = arg('--kf', 'stub'), out = arg('--out', '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/pattern/shots/smoke');
fs.mkdirSync(out, { recursive: true });
const B = await openBrowser();
try {
  const { page, errors } = await newPage(B.browser, viewportOf('desktop'));
  for (const sig of (arg('--sigs', '3333,2222,2345,2223')).split(',')) {
    await page.goto(B.url(`standalone/pqrs-kernel-fields/dev/pattern/index.html?kf=${kf}&sig=${sig}`));
    await page.waitForFunction(() => window.__pat && window.__pat.frames() > 0, null, { timeout: 20000 });
    await settle(page, 300);
    const info = await page.evaluate(() => ({ frames: __pat.frames(), pane: __pat.paneState(), cam: __pat.camera(), probe: __pat.probe(), pills: __pat.pills(), err: __pat.glue.fieldError, layer: !!(__pat.glue.layer && __pat.glue.layer.ok) }));
    console.log(sig, JSON.stringify({ frames: info.frames, pane: info.pane, layer: info.layer, err: info.err, cam: info.cam && { kind: info.cam.kind, cx: info.cam.cx, cy: info.cam.cy, R: info.cam.R, W: info.cam.W, H: info.cam.H } }));
    console.log('  probe', JSON.stringify(info.probe && info.probe.map((p) => ({ f: p.f, n: p.n, x: +p.x.toFixed(2), y: +p.y.toFixed(2), rgb: p.rgb, pixel: p.pixel }))));
    console.log('  pills', JSON.stringify(info.pills && info.pills.map((p) => ({ l: p.label, x: +p.x.toFixed(1), y: +p.y.toFixed(1), a: +p.alpha.toFixed(2) }))));
    await shotOf(page, `${out}/${sig}-${kf}.png`, { select: '#pat-wrap' });
  }
  console.log('errors', errors.length ? errors : 'none');
} finally { await B.close(); }
