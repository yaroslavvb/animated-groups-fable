// handle-profile.mjs — what the 3D pane costs while it is turned, for two builds side by side in ONE browser: the
// surface's vertices and triangles, and per frame (the view turned by 2 degrees, drawn, and waited for with gl.finish)
// the wall-clock ms, the renderer's own CPU ms (R.stats.cpuMs: normals, sort, probe, labels) and its sort ms. A second
// measure plays an animation that moves vertices (Zippers scrubbed, a handle zipped on): Scene.update + the normals.
// The builds take turns case by case, several rounds, so a change of the card's clock falls on both alike.
//
//   bash ../gpulock.sh intel node tools/handle-profile.mjs --root DIR --pages a/index.html,b/index.html --tags before,after
//        [--frames 120] [--rounds 3] [--json out.json]
// Measure this Mac's GPU only under the lock (gpulock.sh intel); WHERE=mini for the mini's.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const { openBrowser } = await import(path.join(os.homedir(), 'git/animated-groups-fable/standalone/the-folding/tools/browser.mjs'));
const args = process.argv.slice(2), opt = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
const pages = opt.pages.split(','), tags = (opt.tags || 'a,b').split(',');
const frames = Number(opt.frames || 120), rounds = Number(opt.rounds || 3);
const T = 'window.__surfaces.tabs';
// a handle being zipped on in the Tidy surfaces tab: its animation's step is caught (stage.animate replaced) and played by hand
const CATCH = `(() => { const S = window.__surfaces.stage; window.__anim = []; S.animate = (seconds, step, done) => { window.__anim.push({ step, done }); return () => {}; }; })()`;
const PLAY = `(u) => { const a = window.__anim[window.__anim.length - 1]; a.step(u); window.__surfaces.stage.refresh(); }`;
// [name, hash, setup, animate: JS of a function (u) => void that moves the scene, or null]
const CASES = [
  ['sym-o632', '#sym&k=o%2A632', [], null],
  ['sym-ooo', '#sym&k=ooo', [], null],
  ['tidy-book', '#tidy&k=ooo%2A%2Ax', [], null],
  ['tidy-grow-o', '#tidy&k=oX', [CATCH, `${T}.tidy.add('o')`], PLAY],
  ['zip-crosshandle', '#zip', [`${T}.zip.setKind('crosshandle')`, `${T}.zip.setT(1)`], `(u) => ${T}.zip.setT(u)`],
  ['zip-handle', '#zip', [`${T}.zip.setKind('handle')`, `${T}.zip.setT(1)`], `(u) => ${T}.zip.setT(u)`],
];
const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const B = await openBrowser({ root: path.resolve(opt.root), where: process.env.WHERE || 'local' });
const rows = {};
let errors = 0;
try {
  const ctx = await B.browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { errors++; console.log('PAGE ERROR', e.message); });
  for (let r = 0; r < rounds; r++) for (const [name, hash, setup, anim] of CASES) for (let p = 0; p < pages.length; p++) {
    await page.goto('about:blank');
    await page.goto(B.url(pages[p]) + hash, { waitUntil: 'load' });
    await page.waitForTimeout(600);
    for (const s of setup) await page.evaluate(`(async () => (${s}))()`);
    await page.waitForTimeout(900);
    const m = await page.evaluate(async ({ frames, anim }) => {
      const S = window.__surfaces.stage, R = S.R, gl = R.gl, v0 = R.getView();
      const turn = [], cpu = [], sort = [], move = [], moveCpu = [], normals = [];
      const raf = () => new Promise((res) => requestAnimationFrame(res));
      await raf();
      for (let i = 0; i < frames; i++) {
        await raf();
        const t0 = performance.now();
        R.setView({ az: -14 + 2 * i, el: 30, zoom: v0.zoom });
        R.render(); gl.finish();
        turn.push(performance.now() - t0); cpu.push(R.stats.cpuMs); sort.push(R.stats.sortMs);
      }
      if (anim) {
        const f = (0, eval)(anim);
        for (let i = 0; i < frames; i++) {
          await raf();
          const t0 = performance.now();
          f((i % 60) / 59);
          gl.finish();
          move.push(performance.now() - t0); moveCpu.push(R.stats.cpuMs); normals.push(R.stats.normalsMs);
        }
      }
      return { vertices: R.stats.vertices, triangles: R.stats.triangles, turn, cpu, sort, move, moveCpu, normals };
    }, { frames, anim });
    const key = `${name}|${tags[p]}`;
    rows[key] = rows[key] || { name, tag: tags[p], vertices: m.vertices, triangles: m.triangles, turn: [], cpu: [], sort: [], move: [], moveCpu: [], normals: [] };
    for (const k of ['turn', 'cpu', 'sort', 'move', 'moveCpu', 'normals']) rows[key][k].push(...m[k].slice(5));
  }
  await ctx.close();
} finally { await B.close(); }
const out = [];
for (const r of Object.values(rows)) {
  const line = { name: r.name, tag: r.tag, vertices: r.vertices, triangles: r.triangles,
    turnP50: +pct(r.turn, 0.5).toFixed(2), turnP95: +pct(r.turn, 0.95).toFixed(2), cpuP50: +pct(r.cpu, 0.5).toFixed(2), sortP50: +pct(r.sort, 0.5).toFixed(2) };
  if (r.move.length) Object.assign(line, { moveP50: +pct(r.move, 0.5).toFixed(2), moveP95: +pct(r.move, 0.95).toFixed(2), moveCpuP50: +pct(r.moveCpu, 0.5).toFixed(2), normalsP50: +pct(r.normals, 0.5).toFixed(2) });
  out.push(line);
  console.log(`${r.name.padEnd(16)} ${r.tag.padEnd(7)} v ${String(r.vertices).padStart(6)} t ${String(r.triangles).padStart(6)} | turning: frame p50 ${line.turnP50} ms p95 ${line.turnP95} ms, renderer cpu ${line.cpuP50} ms (sort ${line.sortP50})` +
    (r.move.length ? ` | moving: frame p50 ${line.moveP50} ms p95 ${line.moveP95} ms, renderer cpu ${line.moveCpuP50} ms (normals ${line.normalsP50})` : ''));
}
if (opt.json) fs.writeFileSync(opt.json, JSON.stringify(out, null, 1));
console.log('ERRORS', errors);
process.exit(errors ? 1 : 0);
