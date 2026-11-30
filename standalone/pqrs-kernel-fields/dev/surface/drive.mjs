// drive.mjs — the browser checks of the Surface pane, on dev/surface/index.html (one headless Chrome, tools/browser.mjs).
//   node dev/surface/drive.mjs smoke [hash]           open, report errors and the pane's stats, one picture
//   node dev/surface/drive.mjs shots <name> <hash> [js] pictures of #surf-wrap (js: evaluated in the page first)
//   node dev/surface/drive.mjs readback [hash ...]    the GPU's field on the solid against float64 (aa=0)
//   node dev/surface/drive.mjs time [hash ...]        ms a frame
// Results: S/build/surface/drive-<what>.json, pictures in S/build/surface/shots/.   PQRS_BROWSER=local|mini
import fs from 'node:fs';
import path from 'node:path';
import { openBrowser } from '../../tools/browser.mjs';
import { viewportOf, newPage, settle } from '../../tools/pagekit.mjs';

const S = '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/surface';
const SHOTS = path.join(S, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const PAGE = 'standalone/pqrs-kernel-fields/dev/surface/index.html';
const [what = 'smoke', ...rest] = process.argv.slice(2);
const vp = viewportOf(process.env.VP || '1280x900@2');

const B = await openBrowser({ where: process.env.PQRS_BROWSER || 'auto' });
const out = { what, where: B.where, at: new Date().toISOString(), runs: [] };
async function open(hash) {
  const errors = [];
  const { page, ctx } = await newPage(B.browser, vp, { errors, preserve: what === 'shots' });
  await page.goto(B.url(PAGE + (hash || '')), { waitUntil: 'load' });
  await page.waitForFunction(() => window.__surf && window.__surf.ready, null, { timeout: 30000 }).catch(() => {});
  await settle(page, 400);
  return { page, ctx, errors };
}
try {
  if (what === 'smoke') {
    const { page, errors } = await open(rest[0] || '#k=3333&tw=0.17');
    const r = await page.evaluate(() => ({ state: window.__surf.state(), stats: window.__surf.stats(), proto: window.__surf.proto, note: document.getElementById('note').textContent, view: window.__surf.pane().getView() }));
    await page.locator('#surf-wrap').screenshot({ path: path.join(SHOTS, 'smoke.png') });
    out.runs.push({ ...r, errors });
    console.log(JSON.stringify({ ...r, errors }, null, 1));
  } else if (what === 'shots') {
    const [name, hash, js] = rest;
    const { page, errors } = await open(hash);
    if (js) { await page.evaluate(js); await settle(page, 300); }
    await page.locator('#surf-wrap').screenshot({ path: path.join(SHOTS, `${name}.png`) });
    const r = await page.evaluate(() => ({ state: window.__surf.state(), stats: window.__surf.stats(), note: document.getElementById('note').textContent }));
    out.runs.push({ name, hash, ...r, errors });
    console.log(name, JSON.stringify(r.note), errors.length ? errors : '');
  } else if (what === 'readback') {
    for (const hash of rest.length ? rest : ['#k=3333&tw=0.17&aa=0', '#k=2345&tw=0.31&L=2.6&aa=0', '#k=2223&aa=0', '#k=2222&tw=0.21&aa=0', '#k=4444&L=2.4&tw=0.4&card=2&aa=0']) {
      const { page, errors, ctx } = await open(hash);
      const r = await page.evaluate(() => window.__surf.readback({ every: 3 }));
      out.runs.push({ hash, ...r, errors });
      console.log(`${hash.padEnd(34)} ${r.kind} ${r.pixels} px: worst ${r.worst.toExponential(2)}, p99 ${r.p99.toExponential(2)}, rms ${r.rms.toExponential(2)} (field rms ${r.fieldRms.toFixed(3)}); off-disc ${r.offDisc} ${errors.length ? errors : ''}`);
      await ctx.close();
    }
  } else if (what === 'seamshots') {
    // zoomed pictures with the lines and marks hidden: the print across the seals and at the four cone points
    for (const hash of rest.length ? rest : ['#k=3333&tw=0.17', '#k=2345&tw=0.31&L=2.6', '#k=2222&tw=0.21', '#k=4444&L=2.4&tw=0.4&card=2']) {
      const { page, errors, ctx } = await open(hash);
      const tag = hash.replace(/[#&=.]/g, '_').replace(/^_+/, '');
      const shoot = async (name) => { await settle(page, 250); await page.locator('#surf-wrap').screenshot({ path: path.join(SHOTS, `seam-${tag}-${name}.png`) }); };
      await shoot('whole');
      await page.evaluate(() => window.__surf.marks(false)); await shoot('bare');
      await page.evaluate(() => window.__surf.view({ zoom: 3.2 })); await shoot('bare-zoom');
      for (const f of [0, 1, 2, 3]) {
        await page.evaluate((f) => { const sm = window.__surf.model(), fr = sm.frame(), p = fr.marks[f].p; window.__surf.view({ zoom: 1 }); window.__surf.pane().setFrame({ center: p, radius: fr.frame.radius / 5 }, true); window.__surf.pane().render(); }, f);
        await shoot(`cone-${'PQRS'[f]}`);
      }
      out.runs.push({ hash, errors });
      console.log(hash, errors.length ? errors : 'ok');
      await ctx.close();
    }
  } else if (what === 'cone') {
    for (const hash of rest.length ? rest : ['#k=3333&tw=0.17&aa=0', '#k=2345&tw=0.31&L=2.6&aa=0', '#k=2223&aa=0', '#k=2222&tw=0.21&aa=0', '#k=4444&L=2.4&tw=0.4&card=2&aa=0']) {
      const { page, errors, ctx } = await open(hash);
      const r = await page.evaluate(() => window.__surf.coneCheck());
      out.runs.push({ hash, ...r, errors });
      console.log(`${hash.padEnd(34)} ${r.kind} solid: ${r.solid.map((c) => `${c.cone} ${c.pixels}px ${c.worst.toExponential(1)}${c.front ? '' : ' (behind)'}`).join(', ')}`);
      console.log(`${''.padEnd(34)}   pattern: ${r.pattern.map((c) => `${c.cone} ${c.pixels}px ${c.worst.toExponential(1)} (reach ${c.reach.toFixed(2)})`).join(', ')} ${errors.length ? errors : ''}`);
      await ctx.close();
    }
  } else if (what === 'film') {
    // Play: the cut's Twist turned round and round with the steady pose, frame differences measured in the page
    for (const hash of rest.length ? rest : ['#k=3333&tw=0.3', '#k=2345&tw=0.3', '#k=2222&tw=0.3']) {
      const { page, errors, ctx } = await open(hash);
      const r = await page.evaluate(() => window.__surf.film(560, 0.002));
      out.runs.push({ hash, ...r, errors });
      if (process.env.DETAIL) { const idx = r.means.map((m, i) => [m, i]).sort((a, b) => b[0] - a[0]).slice(0, 8); console.log('  top: ' + idx.map(([m, i]) => `${r.tws[i].toFixed(3)}:${m.toFixed(2)}`).join(' ')); }
      console.log(`${hash.padEnd(28)} ${r.frames} frames of 0.002 turn: median ${r.median.toFixed(3)}, largest ${r.largest.toFixed(3)} at tw ${r.at.toFixed(3)} (${(r.largest / r.median).toFixed(2)}x); jumps ${r.jumps.length}; wraps ${r.wraps} ${errors.length ? errors : ''}`);
      await ctx.close();
    }
  } else if (what === 'time') {
    for (const hash of rest.length ? rest : ['#k=3333&tw=0.17', '#k=2345&tw=0.31&L=2.6', '#k=2223', '#k=2222&tw=0.21', '#k=4444&L=2.4&tw=0.4']) {
      const { page, errors, ctx } = await open(hash);
      const r = await page.evaluate(() => window.__surf.time(Number(new URLSearchParams(location.hash.slice(1)).get('n') || 40)));
      const c = await page.evaluate(() => window.__surf.sweepCost(30, 0.003));
      out.runs.push({ hash, ...r, sweep: c, errors });
      console.log(`${hash.padEnd(36)} camera frame ${r.ms.toFixed(2)} ms at ${r.W}x${r.H}; slider frame: script ${c.script.toFixed(2)} (most ${c.scriptMost.toFixed(1)}), whole ${c.frame.toFixed(2)} (most ${c.frameMost.toFixed(1)}) ms; field data ${c.fieldData == null ? '-' : c.fieldData.toFixed(2)} ms (${r.renderer}) ${errors.length ? errors : ''}`);
      await ctx.close();
    }
  }
} finally { await B.close(); }
fs.writeFileSync(path.join(S, `drive-${what}${process.env.TAG ? '-' + process.env.TAG : ''}.json`), JSON.stringify(out, null, 1));
