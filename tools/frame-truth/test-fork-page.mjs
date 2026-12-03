// Headless checks of docs/120hz-sync-test-fable.html: no errors, the code strip decodes from a
// screenshot in both renderers, the presentation probe reports, the Screen check speaks live.mjs's
// protocol (against a stand-in recorder), the worker renderer keeps it, and the phone layout does
// not overflow. Needs Playwright and pngjs (the Codex runtime's by default; PLAYWRIGHT_MODULE and
// PNGJS_MODULE override) and Google Chrome.
//   node tools/frame-truth/test-fork-page.mjs http://127.0.0.1:8936/120hz-sync-test-fable.html [SHOTS_DIR]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const mods = process.env.HOME + '/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/';
const pw = require(process.env.PLAYWRIGHT_MODULE || mods + 'playwright');
const { PNG } = require(process.env.PNGJS_MODULE || mods + 'pngjs');

const url = process.argv[2];
const outDir = process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), 'fork-page-shots-'));
fs.mkdirSync(outDir, { recursive: true });
let failures = 0;
const check = (name, ok, detail = '') => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); if (!ok) failures++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const isM = (r, g, b) => r > 95 && b > 95 && g < 70;
const isG = (r, g, b) => g > 95 && r < 70 && b < 70;
const chk = (v) => (~((v & 15) ^ ((v >> 4) & 15) ^ ((v >> 8) & 15) ^ ((v >> 12) & 15))) & 15;
function decodePng(buf, rect, scale) {
  const png = PNG.sync.read(buf);
  const px = (x, y) => { const o = (Math.round(y) * png.width + Math.round(x)) * 4; return [png.data[o], png.data[o + 1], png.data[o + 2]]; };
  const y = (rect.y + rect.h / 2) * scale, cell = rect.cell * scale, x0 = rect.x * scale;
  const f = [0, 1, 2, 3].map((k) => px(x0 + cell * (k + 0.5), y));
  if (!(isM(...f[0]) && isG(...f[1]) && isM(...f[2]) && isG(...f[3]))) return { v: -1, f };
  const t = [px(x0 + cell * 24.5, y), px(x0 + cell * 25.5, y)];
  if (!(isG(...t[0]) && isM(...t[1]))) return { v: -3, t };
  let bits = 0;
  for (let i = 0; i < 20; i++) { const c = px(x0 + cell * (4 + i + 0.5), y); bits = (bits << 1) | ((c[0] + c[1] + c[2]) / 3 > 85 ? 1 : 0); }
  const v = bits >> 4;
  return { v: (bits & 15) === chk(v) ? v : -2 };
}

import http from 'node:http';
// A stand-in for tools/frame-truth/live.mjs: the same Server-Sent Events, scripted.
function startFakeRecorder() {
  return new Promise((resolve) => {
    const clients = new Set();
    let shown = 0;
    const send = (res, o) => res.write('data: ' + JSON.stringify(o) + '\n\n');
    const server = http.createServer((req, res) => {
      const cors = { 'Access-Control-Allow-Origin': req.headers.origin || '*', 'Access-Control-Allow-Private-Network': 'true' };
      if (req.method === 'OPTIONS') { res.writeHead(204, { ...cors, 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Allow-Headers': '*' }); res.end(); return; }
      res.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
      send(res, { t: 'hello', state: 'running' });
      send(res, { t: 'start', display: 1, refreshMs: 8.3333, rect: [0, 0, 10, 10], cell: 14 });
      clients.add(res);
      req.on('close', () => clients.delete(res));
    });
    const timer = setInterval(() => { shown += 30; for (const c of clients) send(c, { t: 'stats', shown, fps: 119.5, events: 0, lost: 0, conf: 0, same: 0, bad: 0, usual: 1, v: shown & 0xffff }); }, 250);
    server.listen(0, '127.0.0.1', () => resolve({
      port: server.address().port,
      event: (o) => { for (const c of clients) send(c, o); },
      close: () => { clearInterval(timer); for (const c of clients) c.end(); server.close(); },
    }));
  });
}

const browser = await pw.chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--auto-select-tab-capture-source-by-title=120 Hz Sync Test', '--autoplay-policy=no-user-gesture-required'],
});

async function open(viewport, query, deviceScaleFactor = 2) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(url + (query || ''));
  await sleep(1800);
  return { ctx, page, errors };
}

// ---- desktop, WebGL2
{
  const { ctx, page, errors } = await open({ width: 1280, height: 900 }, '');
  const rep = await page.evaluate(() => window.__sync120.report());
  check('app id', rep.app === '120hz-sync-test-fable', rep.app);
  check('running frames', rep.totalFrames > 60, 'frames ' + rep.totalFrames + ' status ' + rep.status);
  check('code rect reported', rep.codeRectCss && rep.codeRectCss.cell >= 6, JSON.stringify(rep.codeRectCss));
  check('screen state off', rep.screen && rep.screen.state === 'off', rep.screen && rep.screen.state);
  const box = await page.locator('#stage').boundingBox();
  // freeze, then screenshot the canvas and decode the strip from the pixels
  await page.evaluate(() => window.__sync120.setPaused(true));
  await sleep(200);
  const meta = await page.evaluate(() => window.__sync120.report());
  const shot = await page.locator('#stage').screenshot({ path: path.join(outDir, 'desktop-webgl2.png') });
  const d = decodePng(shot, meta.codeRectCss, 2);
  check('code strip decodes (WebGL2)', d.v === (meta.totalFrames & 0xffff), 'decoded ' + d.v + ' frame ' + meta.totalFrames);
  await page.evaluate(() => window.__sync120.setPaused(false));

  // Canvas 2D
  await page.evaluate(() => window.__sync120.setRenderer('canvas2d'));
  await sleep(900);
  await page.evaluate(() => window.__sync120.setPaused(true));
  await sleep(200);
  const meta2 = await page.evaluate(() => window.__sync120.report());
  const shot2 = await page.locator('#stage').screenshot({ path: path.join(outDir, 'desktop-canvas2d.png') });
  const d2 = decodePng(shot2, meta2.codeRectCss, 2);
  check('code strip decodes (Canvas 2D)', d2.v === (meta2.totalFrames & 0xffff), 'decoded ' + d2.v + ' frame ' + meta2.totalFrames + ' renderer ' + meta2.renderer);
  await page.evaluate(() => { window.__sync120.setPaused(false); window.__sync120.setRenderer('webgl2'); });
  await sleep(600);

  // presentation probe
  await page.click('#btn-pres');
  await sleep(1500);
  const rp = await page.evaluate(() => window.__sync120.report());
  check('pres probe reports frames', rp.pres.on && rp.pres.frames > 30, JSON.stringify(rp.pres));
  const tr = await page.evaluate(() => window.__sync120.trace());
  const withPres = tr.pres.filter((x) => x > 0).length;
  check('trace carries presentation times', withPres > 30 && tr.raf.length === tr.n - tr.base + 1, `frames ${tr.raf.length} with pres ${withPres}`);
  await page.click('#btn-pres');

  // screen check: with no recorder answering, the page must say so
  await page.click('#btn-screen');
  let st0 = null;
  for (let i = 0; i < 20; i++) { await sleep(200); st0 = await page.evaluate(() => window.__sync120.report().screen.state); if (st0 === 'recorder-not-running') break; }
  check('screen check without a recorder says so', st0 === 'recorder-not-running', st0);

  // An HTTPS page needs the browser's permission to reach a recorder on 127.0.0.1 (Chrome's Local
  // Network Access), and headless Chrome has nobody to ask: these checks need a loopback page URL.
  if (url.startsWith('https://')) {
    console.log('skip the stand-in recorder checks: an HTTPS page cannot reach 127.0.0.1 in headless Chrome (serve docs/ locally to run them)');
  } else {
    // screen check against a stand-in recorder speaking live.mjs's protocol
    const fake = await startFakeRecorder();
    await page.goto(url + '?recorder=' + encodeURIComponent('http://127.0.0.1:' + fake.port));
    await sleep(1500);
    await page.click('#btn-screen');
    let st = null;
    for (let i = 0; i < 30; i++) { await sleep(200); st = await page.evaluate(() => window.__sync120.report()); if (st.screen.state === 'running') break; }
    check('screen check reaches running', st.screen.state === 'running', st.screen.state);
    fake.event({ t: 'ev', dv: 2, k: 2, idle: 1, lost: 1, conf: true, usual: 1, v: 100 });
    fake.event({ t: 'ev', dv: 2, k: 2, idle: 0, lost: 1, conf: false, usual: 1, v: 150 });
    fake.event({ t: 'ev', dv: 1, k: 2, idle: 1, lost: 0, conf: true, usual: 1, v: 190 });
    await sleep(700);
    const s2 = await page.evaluate(() => window.__sync120.report());
    console.log('     screen:', JSON.stringify(s2.screen));
    check('screen check counts the recorder\'s events', s2.screen.offCadenceRefreshes === 3 && s2.screen.framesNeverShown === 2 && s2.screen.withIdleNotice === 2, `${s2.screen.offCadenceRefreshes} events, ${s2.screen.framesNeverShown} lost, ${s2.screen.withIdleNotice} with notice`);
    check('screen check shows the recorder\'s rate', Math.abs(s2.screen.shownPerSec - 119.5) < 0.01, String(s2.screen.shownPerSec));
    check('the streak restarted', s2.screen.shownStreakSec < 1.0, String(s2.screen.shownStreakSec));
    const log = await page.evaluate(() => window.__sync120.screenSkips());
    check('skip log', log.length === 3 && log[0][0] === 100, JSON.stringify(log));
    await page.screenshot({ path: path.join(outDir, 'desktop-screen-check.png') });
    // strip lost and found again keeps the counts; worker renderer keeps listening
    fake.event({ t: 'lost' });
    await sleep(400);
    const s2b = await page.evaluate(() => window.__sync120.report());
    check('strip lost: page says locating', s2b.screen.state === 'locating', s2b.screen.state);
    fake.event({ t: 'start', display: 1, refreshMs: 8.3333, rect: [0, 0, 10, 10], cell: 14 });
    await page.evaluate(() => window.__sync120.setRenderer('worker'));
    // The worker takes a moment to start (seconds on a busy machine) and the counts restart with it:
    // wait for its frames before sending the event, then for the count, instead of sleeping.
    let s3 = null;
    for (let i = 0; i < 60; i++) { await sleep(250); s3 = await page.evaluate(() => window.__sync120.report()); if (s3.renderer === 'worker' && s3.totalFrames > 30 && s3.screen && s3.screen.state === 'running') break; }
    await sleep(500);
    fake.event({ t: 'ev', dv: 3, k: 3, idle: 2, lost: 2, conf: true, usual: 1, v: 400 });
    for (let i = 0; i < 20; i++) { await sleep(200); s3 = await page.evaluate(() => window.__sync120.report()); if (s3.screen && s3.screen.framesNeverShown >= 2) break; }
    check('worker renderer runs and keeps the screen check', s3.renderer === 'worker' && s3.totalFrames > 30 && s3.screen && s3.screen.state === 'running' && s3.screen.framesNeverShown >= 2, 'renderer ' + s3.renderer + ' frames ' + s3.totalFrames + ' screen ' + JSON.stringify(s3.screen && { st: s3.screen.state, lost: s3.screen.framesNeverShown, ev: s3.screen.offCadenceRefreshes }));
    await page.locator('#stage').screenshot({ path: path.join(outDir, 'desktop-worker.png') });
    await page.click('#btn-screen');
    await sleep(400);
    const s4 = await page.evaluate(() => window.__sync120.screenState());
    check('screen check stops', s4 === 0, 'state ' + s4);
    fake.close();
  }
  const benign = (e) => /ERR_CONNECTION_REFUSED|Failed to load resource|ERR_FAILED|blocked by CORS policy/.test(e);
  errors.splice(0, errors.length, ...errors.filter((e) => !benign(e)));
  check('no page errors (desktop)', errors.length === 0, errors.slice(0, 4).join(' | '));
  await ctx.close();
}

// ---- phone width
{
  const { ctx, page, errors } = await open({ width: 390, height: 844 }, '', 3);
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, rep: window.__sync120.report() }));
  check('phone: no horizontal overflow', m.sw === m.cw, `scrollWidth ${m.sw} clientWidth ${m.cw}`);
  check('phone: running', m.rep.totalFrames > 30, 'frames ' + m.rep.totalFrames);
  await page.screenshot({ path: path.join(outDir, 'phone.png'), fullPage: false });
  await page.locator('#stage').screenshot({ path: path.join(outDir, 'phone-stage.png') });
  check('no page errors (phone)', errors.length === 0, errors.slice(0, 4).join(' | '));
  await ctx.close();
}

await browser.close();
console.log(failures === 0 ? 'ALL OK' : failures + ' FAILED');
process.exit(failures === 0 ? 0 : 1);
