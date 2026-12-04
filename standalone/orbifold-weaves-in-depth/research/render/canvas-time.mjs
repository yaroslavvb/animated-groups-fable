// canvas-time.mjs — the same picture live on a canvas: is it the same picture, and what does a frame cost in Chrome?
//
//   node canvas-time.mjs          prints the numbers, writes out/canvas-time.json and out/canvas-<name>.png
//
// render-svg.mjs is loaded into a page of one headless Chrome as it is (a module with no import), and for two
// scenes of demos.mjs (2345 in a pane of 600 px, the three bands of 3333 in a pane of 1200 px; deviceScaleFactor 2,
// so canvases of 1200 and 2400 px a side) the page:
//   - lays out the pile and the alternating weave (layoutWeave), 40 times each: the mean time of one;
//   - paints each layout (paintWeave) on a canvas that Chrome keeps in memory (willReadFrequently: every fill is
//     worked out at once, on one core), 20 times, reading one pixel back after each: the mean time of one;
//   - paints the weave on a canvas as Chrome makes it by default, once a frame for 90 frames, laid out afresh
//     every frame: the mean time from frame to frame (16.7 ms: nothing was late) and the script's own share.
// Then the canvas with the weave is photographed, and so is the SVG of the same layout at the same place, and the
// SVG with every arc written as cubic curves (arcs: 'C'): how many pixels differ, and by how much at most.
// The interlacing (which band is on top) is worked out in node and handed over: its cost is in costs.mjs.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { figureScene, sceneOf, apart, alternating } from './demos.mjs';
import { renderWeave } from './render-svg.mjs';

// (copy in orbifold-weaves-in-depth/research: the PNGs and canvas-time.json go to $RENDER_OUT, default out/ beside this file)
const HERE = path.dirname(fileURLToPath(import.meta.url)), OUT = process.env.RENDER_OUT || path.join(HERE, 'out');
const MODS = `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules`;
// (copy in orbifold-weaves-in-depth/research: Playwright and pngjs wherever Node finds them from this folder up, else the Codex runtime's copy as before)
const { chromium } = await import('playwright').catch(() => import(process.env.PLAYWRIGHT_MODULE || MODS + '/playwright/index.mjs'));
const { PNG } = (await import('pngjs').catch(() => import(MODS + '/pngjs/lib/png.js'))).default;
const source = 'data:text/javascript;base64,' + fs.readFileSync(path.join(HERE, 'render-svg.mjs')).toString('base64');
const scale = 2;

/** In the page: lay out and paint; returns the times (ms) and leaves the weave on the canvas #shown. */
async function inPage({ source, scene, crossings, marks, size, scale }) {
  const { layoutWeave, paintWeave } = await import(source);
  const sc = { lines: scene.lines, colors: new Map(scene.colors), pile: scene.pile }, pileScene = { ...sc, pile: scene.pagePile };
  const mean = (f, runs) => { f(); const t0 = performance.now(); for (let j = 0; j < runs; j++) f(); return (performance.now() - t0) / runs; };
  const canvasOf = (options, id) => { const c = document.createElement('canvas'); c.width = c.height = size * scale; c.style.cssText = `position:absolute;left:0;top:0;width:${size}px;height:${size}px`; if (id) { c.id = id; document.body.appendChild(c); } const ctx = c.getContext('2d', options); ctx.scale(scale, scale); return ctx; };
  const out = { layoutPileMs: mean(() => layoutWeave(pileScene, [], marks, { size }), 40), layoutWeaveMs: mean(() => layoutWeave(sc, crossings, marks, { size }), 40) };
  const pile = layoutWeave(pileScene, [], marks, { size }), weave = layoutWeave(sc, crossings, marks, { size });
  // a canvas kept in memory: a fill is done when fill() returns
  const soft = canvasOf({ willReadFrequently: true });
  const paint = (ctx, layout) => { ctx.clearRect(0, 0, size, size); paintWeave(ctx, layout); return ctx.getImageData(size, size, 1, 1).data[0]; };
  out.paintPileMs = mean(() => paint(soft, pile), 20);
  out.paintWeaveMs = mean(() => paint(soft, weave), 20);
  // Chrome's own canvas, a frame at a time, the layout made afresh every frame
  const shown = canvasOf(undefined, 'shown');
  const frames = async (make) => { const stamps = []; let script = 0; for (let j = 0; j < 90; j++) { stamps.push(await new Promise(requestAnimationFrame)); const t0 = performance.now(); shown.clearRect(0, 0, size, size); paintWeave(shown, make()); script += performance.now() - t0; } return { frameMs: (stamps[89] - stamps[9]) / 80, scriptMs: script / 90 }; };
  out.framesPile = await frames(() => layoutWeave(pileScene, [], marks, { size }));
  out.framesWeave = await frames(() => layoutWeave(sc, crossings, marks, { size }));
  return out;
}

const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const report = {};
for (const [name, sig, Rpx, size] of [['a-2345', '2345', 282, 600], ['e-3333', '3333', 564, 1200]]) {
  const P = figureScene(sig, 1, Rpx), A = alternating(P), scene = sceneOf(P, apart(P)), marks = { cones: P.cones.map((c) => c.p) };
  const X = A.X.map(({ i, j, over }) => ({ i, j, over }));
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: scale });
  await page.setContent('<!doctype html><html><body style="margin:0;background:#fff"></body></html>');
  const times = await page.evaluate(inPage, { source, scene: { lines: scene.lines, colors: [...scene.colors], pile: scene.pile, pagePile: P.pile }, crossings: X, marks, size, scale });
  const whole = { x: 0, y: 0, width: size, height: size }, shot = async () => PNG.sync.read(await page.screenshot({ clip: whole }));
  const canvas = await shot();
  fs.writeFileSync(path.join(OUT, `canvas-${name}.png`), PNG.sync.write(canvas));
  const svgOf = (opts) => renderWeave(scene, X, marks, { size, ...opts }), asArcs = svgOf({}), asCurves = svgOf({ arcs: 'C' });
  const shotOf = async (svg) => { await page.setContent(`<!doctype html><html><body style="margin:0;background:#fff">${svg}</body></html>`); return shot(); };
  const A1 = await shotOf(asArcs.svg), C1 = await shotOf(asCurves.svg);
  await page.close();
  const differ = (a, b) => { let over8 = 0, over32 = 0, worst = 0; for (let i = 0; i < a.data.length; i += 4) { const d = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2])); if (d > 8) over8++; if (d > 32) over32++; if (d > worst) worst = d; } return { pixels: a.data.length / 4, over8, over32, worst }; };
  const round = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(2) : round(v)]));
  const s = asArcs.stats;
  report[name] = { size, canvasPx: size * scale, bands: s.bands, patched: s.patched, fills: asArcs.layout.fills.length, paths: s.paths, arcs: s.arcs, ...round(times), canvasAgainstSvg: differ(canvas, A1), curvesAgainstArcs: differ(C1, A1), bytes: { arcs: asArcs.stats.bytes, curves: asCurves.stats.bytes } };
  const r = report[name];
  console.log(`${name}: pane ${size} px (canvas ${r.canvasPx} px a side), ${r.bands} bands, ${r.patched} patches, ${r.fills} fills, ${r.paths} paths, ${r.arcs} arcs`);
  console.log(`   lay out: pile ${r.layoutPileMs} ms, weave ${r.layoutWeaveMs} ms; paint in memory: pile ${r.paintPileMs} ms, weave ${r.paintWeaveMs} ms`);
  console.log(`   a frame at a time (laid out afresh): pile ${JSON.stringify(r.framesPile)}, weave ${JSON.stringify(r.framesWeave)}`);
  console.log(`   canvas against SVG ${JSON.stringify(r.canvasAgainstSvg)}; curves against arcs ${JSON.stringify(r.curvesAgainstArcs)}; bytes ${JSON.stringify(r.bytes)}`);
}
await browser.close();
fs.writeFileSync(path.join(OUT, 'canvas-time.json'), JSON.stringify(report, null, 1) + '\n');
