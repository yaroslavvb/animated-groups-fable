// shutter-cost.mjs — what the 3D figure's shutter costs the graphics card: a frame drawn sharp, and the same frame
// as the shutter shows it in 1 to 6 moments (src/blur3.js), each waited for until the card has finished it.
//
//   node tools/shutter-cost.mjs [--dpr 2] [--w 1280] [--h 960] [--n 80] [--gl metal|swiftshader] [--site <dir>]
//   tools/jitter-on-mini.sh cost site shutter-cost.mjs          (the same on the mini, from the Intel)
//
// A frame of the page's own loop has 16.7 ms (the 60 Hz grid). What is printed is the whole of a frame as the
// stage's render() makes it (the names placed and the address told included), so the price of the shutter is the
// difference to the first row.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2), opt = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true;
const here = path.dirname(new URL(import.meta.url).pathname);
const siteDir = path.resolve(opt.site || path.join(here, '..', 'site'));
const playwright = [process.env.PLAYWRIGHT_MJS, path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs')].filter(Boolean).find((c) => fs.existsSync(c));
const { chromium } = await import(playwright ? pathToFileURL(playwright).href : 'playwright');
const chromeBin = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const server = http.createServer((req, res) => { fs.readFile(path.join(siteDir, 'index.html'), (err, buf) => { if (err) { res.writeHead(404).end(); return; } res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(buf); }); });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const soft = opt.gl === 'swiftshader';
const browser = await chromium.launch({
  headless: true, executablePath: fs.existsSync(chromeBin) ? chromeBin : undefined,
  args: soft ? ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] : ['--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist', '--disable-frame-rate-limit', '--disable-gpu-vsync'],
});
// (six cone points; a handle and two cone points; two handles: the figures with the most to draw)
const FIGURES = [['234567', 'k=234567&p=01a.a2b.b3c.c45&c=3.53323_-0.258_1/4.73155_0_0/4.29601_0_0&tab=surface'], ['o33', 'k=o33&tab=surface'], ['oo', 'k=oo&tab=surface']];
let bad = 0;
try {
  const ctx = await browser.newContext({ viewport: { width: Number(opt.w || 1280), height: Number(opt.h || 960) }, deviceScaleFactor: Number(opt.dpr || 2) });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { bad++; console.log('PAGE ERROR', e.message); });
  for (const [name, hash] of FIGURES) {
    await page.goto(`http://127.0.0.1:${server.address().port}/index.html#${hash}`, { waitUntil: 'load' });
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.fn && window.fn.state && window.fn.stage && window.fn.stage.ok);
    await page.waitForTimeout(900);
    const r = await page.evaluate(async (N) => {
      const S = window.fn.stage, gl = S.canvas.getContext('webgl2'), px = new Uint8Array(4);
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const done = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);   // (waits for the card)
      const A = { az: -0.32, el: 0.2, zoom: 1, roll: 0 }, B = { az: -0.02, el: 0.42, zoom: 1, roll: 0.1 };
      const rows = [];
      const run = (label, from, cap) => {
        if (cap) S.setMotion({ moments: cap });
        for (let i = 0; i < 12; i++) { S.expose(i & 1 ? A : B, from ? (i & 1 ? B : A) : null); done(); }
        const t0 = performance.now(); let most = 0, far = 0;
        for (let i = 0; i < N; i++) { S.expose(i & 1 ? A : B, from ? (i & 1 ? B : A) : null); done(); const b = S.blurInfo(); most = Math.max(most, b.moments); far = b.travel; }
        rows.push({ label, ms: (performance.now() - t0) / N, moments: most, far });
      };
      run('sharp', false, 0);
      for (let k = 1; k <= 6; k++) run(`smeared, ${k} moment${k > 1 ? 's' : ''}`, true, k);
      S.setMotion({ moments: 6 }); S.expose(A);
      const b = S.blurInfo();
      return { rows, w: S.canvas.width, h: S.canvas.height, card: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), ok: b.ok, many: b.many };
    }, Number(opt.n || 80));
    console.log(`${name}: canvas ${r.w} x ${r.h} px, shutter ${r.ok ? 'made' : 'NOT made'}, ${r.many ? 'moments added up' : 'one moment only'}; ${r.card}`);
    for (const row of r.rows) console.log(`   ${row.label.padEnd(22)} ${row.ms.toFixed(2).padStart(6)} ms a frame${row.moments ? `   (${row.moments} drawn, ${row.far.toFixed(0)} px gone)` : ''}`);
  }
} finally { await browser.close(); server.close(); }
process.exit(bad ? 1 : 0);
