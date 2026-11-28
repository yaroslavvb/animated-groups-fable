// handle-shots.mjs — the 3D pane of two builds, case by case, in ONE browser: every tab that draws a tube (a handle or a
// cross-handle) and a few that draw none (those must come out identical). For each case and each build it saves the pane
// (and, for the cases marked full, the whole window), then a side-by-side picture: build A | build B | where they differ
// (red), and a summary of the differing pixels.
//
//   WHERE=mini node tools/handle-shots.mjs --root DIR --pages a/index.html,b/index.html --tags before,after --out DIR
//        [--only sym-o,zip-handle-50] [--sizes desk,phone] [--schemes light,dark] [--settle 1300]
//
// Sizes: desk = 1280 x 800 at dpr 2, phone = 390 x 844 at dpr 3 (touch). A case is a deep link plus steps run in the page;
// animations are frozen where a case needs a moment of one: stage.animate is replaced by a queue (window.__anim) whose
// phases are stepped by hand (window.__step(u), window.__next()). Compare builds only within one run (one machine).
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const { openBrowser } = await import(path.join(os.homedir(), 'git/animated-groups-fable/standalone/the-folding/tools/browser.mjs'));
const args = process.argv.slice(2), opt = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
const pages = opt.pages.split(','), tags = (opt.tags || 'a,b').split(','), out = path.resolve(opt.out);
const SIZES = { desk: { w: 1280, h: 800, dpr: 2 }, phone: { w: 390, h: 844, dpr: 3, touch: true } };
const sizes = (opt.sizes || 'desk,phone').split(','), schemes = (opt.schemes || 'light,dark').split(',');
const settle = Number(opt.settle || 1300);

// the freezer: stage.animate keeps its phases in a queue instead of running them on the clock
const FREEZE = `(() => {
  const S = window.__surfaces.stage; window.__anim = [];
  S.animate = (seconds, step, done) => { const a = { seconds, step, done }; window.__anim.push(a); return () => { a.cancelled = true; }; };
  window.__step = (u) => { const a = window.__anim[window.__anim.length - 1]; if (a && a.step) a.step(u); S.refresh(); return window.__anim.length; };
  window.__next = () => { const a = window.__anim[window.__anim.length - 1]; if (a) { if (a.step) a.step(1); S.refresh(); if (a.done) a.done(); } return window.__anim.length; };
})()`;
const T = 'window.__surfaces.tabs';
// Zip it up: step through the phases of a zip until the one that grows the tube (moves.js twoRims: 1.9 s)
const TUBE_PHASE = `(() => { for (let g = 0; g < 12 && window.__anim.length && window.__anim[window.__anim.length - 1].seconds !== 1.9; g++) window.__next(); return window.__anim.length; })()`;
// [name, hash, steps (page JS, run in order, each awaited), full screenshot too?]
const CASES = [
  // Symmetries: the orbifold's surface, small beside the large pattern
  ['sym-o', '#sym&k=o', [], false],
  ['sym-oo', '#sym&k=oo', [], false],
  ['sym-ooo', '#sym&k=ooo', [], false],
  ['sym-o2', '#sym&k=o2', [], false],
  ['sym-o632', '#sym&k=o%2A632', [], true],
  ['sym-ostar', '#sym&k=o%2A', [], false],
  ['sym-ox', '#sym&k=ox', [], false],
  ['sym-oo2x', '#sym&k=oo%2A2', [], false],                      // typed: two handles and a star with a corner
  ['sym-632', '#sym&k=632', [], false],                          // no tube: must not change
  ['sym-s632', '#sym&k=%2A632', [], false],                      // no tube: must not change
  ['sym-xx', '#sym&k=xx', [], false],                            // no tube: must not change
  // Zippers: one patch, scrubbed from open to shut
  ...[0, 0.25, 0.5, 0.75, 1].map((t) => [`zip-handle-${t * 100}`, '#zip', [`${T}.zip.setKind('handle')`, `${T}.zip.setT(${t})`], false]),
  ...[0, 0.25, 0.5, 0.75, 1].map((t) => [`zip-crosshandle-${t * 100}`, '#zip', [`${T}.zip.setKind('crosshandle')`, `${T}.zip.setT(${t})`], false]),
  ['zip-cap-100', '#zip', [`${T}.zip.setKind('cap')`, `${T}.zip.setT(1)`], false],               // no tube
  ['zip-crosscap-60', '#zip', [`${T}.zip.setKind('crosscap')`, `${T}.zip.setT(0.6)`], false],    // no tube
  // Tidy surfaces
  ['tidy-o', '#tidy&k=o', [], false],
  ['tidy-oo', '#tidy&k=oo', [], false],
  ['tidy-X', '#tidy&k=X', [], false],
  ['tidy-oX', '#tidy&k=oX', [], false],
  ['tidy-book', '#tidy&k=ooo%2A%2Ax', [], true],
  ['tidy-xx', '#tidy&k=xx', [], false],                          // no tube
  // a handle being zipped on, frozen half-way and three quarters of the way
  ['tidy-grow-o-40', '#tidy', [FREEZE, `${T}.tidy.add('o')`, '__step(0.4)'], false],
  ['tidy-grow-o-75', '#tidy', [FREEZE, `${T}.tidy.add('o')`, '__step(0.75)'], false],
  ['tidy-grow-X-60', '#tidy', [FREEZE, `${T}.tidy.add('X')`, '__step(0.6)'], false],
  // the trade of a handle beside a crosscap: unzip, the walk, the cross-handle zipped
  ['tidy-trade-unzip', '#tidy&k=ox', [FREEZE, `${T}.tidy.trade('o')`, '__step(0.6)'], false],
  ['tidy-trade-walk', '#tidy&k=ox', [FREEZE, `${T}.tidy.trade('o')`, '__next()', '__step(0.5)'], false],
  ['tidy-trade-rezip', '#tidy&k=ox', [FREEZE, `${T}.tidy.trade('o')`, '__next()', '__next()', '__step(0.6)'], false],
  ['tidy-trade-done', '#tidy&k=ox', [FREEZE, `${T}.tidy.trade('o')`, '__next()', '__next()', '__next()'], false],
  // Zip it up: the square (a torus): a, then b grows the tube; Figure 8.10, blue first: a cross-handle
  ['prove-square-b-50', '#prove&k=square', [FREEZE, `${T}.prove.doZip('a', true)`, `${T}.prove.doZip('b')`, TUBE_PHASE, '__step(0.5)'], false],
  ['prove-fig810-b-50', '#prove&k=fig810', [FREEZE, `${T}.prove.doZip('a', true)`, `${T}.prove.doZip('b')`, TUBE_PHASE, '__step(0.5)'], false],
  ['prove-square-done', '#prove&k=square', [`${T}.prove.doZip('a', true)`, `${T}.prove.doZip('b', true)`], false],
  ['prove-fig810-done', '#prove&k=fig810', [`${T}.prove.doZip('a', true)`, `${T}.prove.doZip('b', true)`], false],
  // Examples: their own meshes, no tube: must not change
  ['name-torus', '#name&k=torus', [], false],
  ['name-klein', '#name&k=klein', [], false],
  // the Orbifold showcase (built from the same source, its own address): run these with --only on showcase builds
  ['showcase-o632', '#k=o%2A632', [], true],
  ['showcase-ooo', '#k=ooo', [], false],
  ['showcase-s632', '#k=%2A632', [], false],                    // no tube: must not change
];
const SHOWCASE = (c) => c[0].startsWith('showcase-');
const only = opt.only ? new Set(opt.only.split(',')) : null;
const cases = CASES.filter((c) => (only ? only.has(c[0]) : !SHOWCASE(c)));

fs.mkdirSync(out, { recursive: true });
const B = await openBrowser({ root: path.resolve(opt.root), where: process.env.WHERE || 'local' });
const summary = [];
let errors = 0;
try {
  for (const size of sizes) for (const scheme of schemes) {
    const S = SIZES[size], dir = path.join(out, `${size}-${scheme}`);
    fs.mkdirSync(dir, { recursive: true });
    for (let p = 0; p < pages.length; p++) {
      const ctx = await B.browser.newContext({ viewport: { width: S.w, height: S.h }, deviceScaleFactor: S.dpr, colorScheme: scheme, hasTouch: !!S.touch, isMobile: !!S.touch });
      const page = await ctx.newPage();
      page.on('pageerror', (e) => { errors++; console.log(`[${tags[p]} ${size} ${scheme}] PAGE ERROR`, e.message); });
      page.on('console', (m) => { if (m.type() === 'error') { errors++; console.log(`[${tags[p]} ${size} ${scheme}] CONSOLE ERROR`, m.text()); } });
      for (const [name, hash, steps, full] of cases) {
        await page.goto('about:blank');
        await page.goto(B.url(pages[p]) + hash, { waitUntil: 'load' });
        await page.waitForTimeout(700);
        for (const s of steps) {
          const r = await page.evaluate(`(async () => { return (${s}); })()`).catch((e) => ({ evalError: String(e) }));
          if (r && r.evalError) { errors++; console.log(`[${tags[p]} ${name}] EVAL ERROR in ${s}: ${r.evalError}`); }
        }
        await page.waitForTimeout(settle);
        await page.locator('#pane').screenshot({ path: path.join(dir, `${name}-${tags[p]}.png`) });
        if (full) await page.screenshot({ path: path.join(dir, `${name}-${tags[p]}-full.png`) });
        const st = await page.evaluate(() => { const R = window.__surfaces.stage.R; return { vertices: R.stats.vertices, triangles: R.stats.triangles }; });
        summary.push({ size, scheme, name, tag: tags[p], ...st });
      }
      await ctx.close();
    }
  }
  // the side-by-side pictures and the pixel differences, in a blank page of the same browser
  const page = await (await B.browser.newContext()).newPage();
  await page.goto('about:blank');
  const diffs = [];
  for (const size of sizes) for (const scheme of schemes) for (const [name, , , full] of cases) for (const suffix of full ? ['', '-full'] : ['']) {
    const dir = path.join(out, `${size}-${scheme}`);
    const files = tags.map((t) => path.join(dir, `${name}-${t}${suffix}.png`));
    if (!files.every((f) => fs.existsSync(f))) continue;
    const [A64, B64] = files.map((f) => fs.readFileSync(f).toString('base64'));
    const r = await page.evaluate(async ([A64, B64]) => {
      const load = async (b64) => { const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode(); const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; const x = c.getContext('2d'); x.drawImage(img, 0, 0); return { img, data: x.getImageData(0, 0, c.width, c.height) }; };
      const a = await load(A64), b = await load(B64), w = Math.max(a.data.width, b.data.width), h = Math.max(a.data.height, b.data.height);
      const gap = 12, c = document.createElement('canvas'); c.width = 3 * w + 2 * gap; c.height = h;
      const x = c.getContext('2d'); x.fillStyle = '#888'; x.fillRect(0, 0, c.width, c.height);
      x.drawImage(a.img, 0, 0); x.drawImage(b.img, w + gap, 0);
      const D = x.createImageData(w, h);
      let n = 0;
      const same = a.data.width === b.data.width && a.data.height === b.data.height;
      for (let i = 0; i < D.data.length; i += 4) {
        const A = a.data.data, Bd = b.data.data;
        const d = same ? Math.max(Math.abs(A[i] - Bd[i]), Math.abs(A[i + 1] - Bd[i + 1]), Math.abs(A[i + 2] - Bd[i + 2])) : 255;
        const g = 200 + 0.2 * (0.3 * A[i] + 0.6 * A[i + 1] + 0.1 * A[i + 2]);
        if (d > 2) { n++; D.data[i] = 230; D.data[i + 1] = 20; D.data[i + 2] = 20; } else { D.data[i] = D.data[i + 1] = D.data[i + 2] = g; }
        D.data[i + 3] = 255;
      }
      x.putImageData(D, 2 * (w + gap), 0);
      return { url: c.toDataURL('image/png'), differing: n, pixels: w * h, same };
    }, [A64, B64]);
    const f = path.join(out, 'compare', `${size}-${scheme}-${name}${suffix}.png`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, Buffer.from(r.url.split(',')[1], 'base64'));
    diffs.push({ size, scheme, name: name + suffix, differing: r.differing, share: +(r.differing / r.pixels).toFixed(5), sameSize: r.same });
  }
  fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify({ summary, diffs }, null, 1));
  for (const d of diffs) console.log(`${d.size} ${d.scheme} ${d.name.padEnd(22)} differing ${String(d.differing).padStart(7)} (${(100 * d.share).toFixed(2)}%)${d.sameSize ? '' : ' SIZE DIFFERS'}`);
} finally { await B.close(); }
console.log('ERRORS', errors);
process.exit(errors ? 1 : 0);
