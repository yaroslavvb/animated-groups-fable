// wk-touch.mjs <site dir> [webkit|chrome] — a finger on the glass, and a pencil, in Safari's engine (Playwright's WebKit; run on the M5).
// The fingers are pointer events made in the page: this says what the page does with a touch, not what an iPad sends.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
const arg = process.argv[2], which = process.argv[3] || 'webkit';
const PLAYWRIGHT = `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const root = path.resolve(arg);
const server = http.createServer((req, res) => { if (req.url.startsWith('/favicon')) { res.writeHead(204).end(); return; } fs.readFile(path.join(root, 'index.html'), (err, buf) => { if (err) { res.writeHead(404).end(); return; } res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(buf); }); });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/index.html#k=2345`;
const pw = await import(PLAYWRIGHT);
const browser = which === 'webkit' ? await pw.webkit.launch({ headless: true }) : await pw.chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
let bad = 0;
const say = (ok, what, more = '') => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}  ${more}`); };
try {
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1, hasTouch: true });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') { bad++; console.log('CONSOLE ERROR', m.text()); } });
  page.on('pageerror', (e) => { bad++; console.log('PAGE ERROR', e.message); });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.fn && window.fn.stage && window.fn.state);
  // (the surface stands beside the pattern only while Decompose is pressed, since Thu 3 Dec 2026)
  await page.evaluate(() => { if (window.fn && window.fn.setDecompose) window.fn.setDecompose(true); });
  await page.waitForTimeout(1500);
  const rest = async () => { await page.waitForFunction(() => !window.fn.state().moving, null, { timeout: 15000 }); await page.waitForTimeout(250); };
  const dh = (a, b) => Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]));
  const line = (n, sx, sy, x0 = 0, y0 = 0) => Array.from({ length: n + 1 }, (_, i) => [x0 + sx * i, y0 + sy * i]);
  // (the hand goes by the clock, at a speed set in px a ms: a frame takes 90 ms in this engine without a screen, and
  // a hand that moved a step at each tick would be slow, and at rest before it let go)
  const hand = (sel, pathPts, o = {}) => page.evaluate(async ([sel, path, o]) => {
    const box = document.querySelector(sel).getBoundingClientRect(), cx = box.left + box.width / 2, cy = box.top + box.height / 2;
    const el = document.elementFromPoint(cx, cy), wait = (ms) => new Promise((f) => setTimeout(f, ms)), fr = () => new Promise((f) => requestAnimationFrame(f));
    const ev = (type, q) => el.dispatchEvent(new PointerEvent(type, { pointerId: o.id || 61, pointerType: o.type || 'touch', isPrimary: true, clientX: cx + q[0], clientY: cy + q[1], bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
    const mark = () => (sel === '#c3' ? [...window.fn.stage.q, window.fn.stage.view.zoom] : window.fn.place());
    const a = path[0], b = path[path.length - 1], T = (path.length - 1) * (o.every || 10), t0 = performance.now();
    ev('pointerdown', a);
    for (;;) {
      await wait(4);
      const u = Math.min(1, (performance.now() - t0) / T);
      ev('pointermove', [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
      if (u >= 1) break;
    }
    const atLast = mark();
    if (o.hold) await wait(o.hold);
    ev('pointerup', b);
    await fr();
    return { atLast, atUp: mark(), going: window.fn.state().moving, sel: window.fn.state().sel.length };
  }, [sel, pathPts, o]);
  const homeOf = () => page.evaluate(() => window.fn.place()), eyeOf = () => page.evaluate(() => [...window.fn.stage.q, window.fn.stage.view.zoom]);
  // (The figure's view is free since Thu 3 Dec 2026: the stage holds it as a unit quaternion [x, y, z, w] that takes the
  // world to the eye, read here with the zoom after it. How the figure has turned ON THE SCREEN from one view to
  // another: [about the screen's horizontal (the front goes down), about its upright (the front goes right), about the
  // line of sight (counter-clockwise)], radians.)
  const turnBy = (a, b) => {
    const c = [-a[0], -a[1], -a[2], a[3]];
    const d = [b[3] * c[0] + b[0] * c[3] + b[1] * c[2] - b[2] * c[1], b[3] * c[1] - b[0] * c[2] + b[1] * c[3] + b[2] * c[0], b[3] * c[2] + b[0] * c[1] - b[1] * c[0] + b[2] * c[3], b[3] * c[3] - b[0] * c[0] - b[1] * c[1] - b[2] * c[2]];
    const s = Math.hypot(d[0], d[1], d[2]);
    if (s < 1e-15) return [0, 0, 0];
    const g = (2 * Math.atan2(s, Math.abs(d[3])) * (d[3] < 0 ? -1 : 1)) / s;
    return [d[0] * g, d[1] * g, d[2] * g];
  };
  const size = (v) => Math.hypot(v[0], v[1], v[2]);
  console.log(which, '| the figure draws:', await page.evaluate(() => !!window.fn.stage.ok), '| PointerEvent:', await page.evaluate(() => typeof window.PointerEvent));
  const h0 = await homeOf();
  const t1 = await hand('#c2', line(40, 6, -1, -120, 20), { hold: 1500 });
  await rest();
  const h1 = await homeOf();
  say(dh(h0, h1) > 0.2 && dh(t1.atUp, h1) < 1e-6 && !t1.going, 'the pattern: a finger at rest when it lets go', `(moved ${dh(h0, h1).toFixed(3)}; ${dh(t1.atLast, h1).toFixed(3)} still to go at its last move)`);
  await page.click('#reset2'); await rest();
  const t2 = await hand('#c2', line(40, 6, -1, -120, 20));
  await page.waitForTimeout(250);
  const mid = await page.evaluate(() => ({ at: window.fn.place(), going: window.fn.state().moving }));
  const c1 = await page.evaluate(async () => {
    const box = document.querySelector('#c2').getBoundingClientRect(), cx = box.left + box.width / 2, cy = box.top + box.height / 2, el = document.elementFromPoint(cx, cy), fr = () => new Promise((f) => requestAnimationFrame(f));
    const ev = (type) => el.dispatchEvent(new PointerEvent(type, { pointerId: 64, pointerType: 'touch', isPrimary: true, clientX: cx, clientY: cy, bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
    const going = window.fn.state().moving;
    ev('pointerdown'); await fr(); await fr();
    const at1 = window.fn.place(), still = !window.fn.state().moving;
    ev('pointerup'); await fr();
    await new Promise((f) => setTimeout(f, 400));
    return { going, still, at1, at2: window.fn.place(), sel: window.fn.state().sel.length };
  });
  say(t2.going && mid.going && c1.going && c1.still && dh(c1.at1, c1.at2) < 1e-6 && c1.sel === 0, 'the pattern: let go while it moves it is still moving a quarter of a second on, and a touch stops it where it is and chooses nothing', `(${dh(h0, c1.at1).toFixed(2)} from where it began when it was stopped)`);
  await page.click('#reset2'); await rest();
  await hand('#c2', line(40, 6, -1, -120, 20));
  await rest();
  const hs = await homeOf(), far = dh(h0, hs);
  say(far > dh(h0, h1) + 1, 'the pattern: left alone, it runs on well beyond the stroke', `(${far.toFixed(2)} in all; the stroke alone ${dh(h0, h1).toFixed(2)})`);
  await page.click('#reset2'); await rest();
  const t3 = await hand('#c2', line(40, 6, -1, -120, 20), { type: 'mouse', id: 62, hold: 450 });
  await page.waitForTimeout(300);
  const h3 = await homeOf();
  say(dh(t3.atUp, h3) < 1e-6 && !t3.going, 'the pattern: a mouse that rests before it lets go stays where placed', `(${dh(t3.atUp, h3).toExponential(1)} on after it let go${t3.going ? ', moving' : ''}; moved ${dh(h0, h3).toFixed(3)})`);
  await page.click('#reset2'); await rest();
  const t3m = await hand('#c2', line(40, 6, -1, -120, 20), { type: 'mouse', id: 63 });
  await rest();
  const h3m = await homeOf();
  say(dh(t3m.atLast, h3m) > 0.2, 'the pattern: a mouse let go while it moves runs on with inertia', `(${dh(t3m.atLast, h3m).toFixed(2)} on from where its last move had it; ${dh(h0, h3m).toFixed(2)} in all)`);
  // a pencil reuses the exact finger drag & inertia path
  {
    await page.click('#reset2'); await rest();
    const t4 = await hand('#c2', line(40, 6, -1, -120, 20), { type: 'pen', id: 67 });
    await rest();
    const h4 = await homeOf();
    say(dh(t4.atLast, h4) > 0.2, 'the pattern: a pencil let go while it moves: the pattern runs on like a finger', `(${dh(t4.atLast, h4).toFixed(2)} on from where its last move had it; ${dh(h0, h4).toFixed(2)} in all)`);
    await page.click('#reset2'); await rest();
    const t5 = await hand('#c2', line(40, 6, -1, -120, 20), { type: 'pen', id: 68, hold: 1500 });
    await rest();
    const h5 = await homeOf();
    say(dh(t5.atUp, h5) < 1e-6 && !t5.going && dh(h5, h1) < 0.05, 'the pattern: a pencil that rests before it lets go matches a finger', `(${dh(t5.atUp, h5).toExponential(1)} on after it let go; ${dh(h5, h1).toExponential(1)} from the finger's)`);
  }
  await page.click('#reset3'); await rest();
  const e0 = await eyeOf();
  const f1 = await hand('#c3', line(40, 3, 1, -60, -20), { hold: 1500 });
  await rest();
  const e1 = await eyeOf();
  say(Math.abs(turnBy(e0, e1)[1] - 0.96) < 0.05 && Math.abs(turnBy(e0, e1)[0] - 0.32) < 0.02 && Math.abs(turnBy(e0, e1)[2]) < 1e-6, 'the figure: a finger at rest when it lets go', `(turned ${turnBy(e0, e1)[1].toFixed(3)} sideways and ${turnBy(e0, e1)[0].toFixed(3)} down; ${size(turnBy(f1.atLast, e1)).toFixed(3)} still to turn at its last move)`);
  await page.click('#reset3'); await rest();
  const f2 = await hand('#c3', line(40, 3, 0, -60, 0));
  await page.waitForTimeout(250);
  const emid = await page.evaluate(() => ({ going: window.fn.state().moving }));
  const c2 = await page.evaluate(async () => {
    const el = document.getElementById('c3'), box = el.getBoundingClientRect(), cx = box.left + 30, cy = box.top + 30, fr = () => new Promise((f) => requestAnimationFrame(f));
    const ev = (type) => el.dispatchEvent(new PointerEvent(type, { pointerId: 65, pointerType: 'touch', isPrimary: true, clientX: cx, clientY: cy, bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
    const going = window.fn.state().moving;
    ev('pointerdown'); await fr(); await fr();
    const az1 = [...window.fn.stage.q, 1], still = !window.fn.state().moving;
    ev('pointerup'); await fr();
    await new Promise((f) => setTimeout(f, 400));
    return { going, still, az1, az2: [...window.fn.stage.q, 1], sel: window.fn.state().sel.length };
  });
  say(f2.going && emid.going && c2.going && c2.still && size(turnBy(c2.az1, c2.az2)) === 0 && c2.sel === 0, 'the figure: let go while it moves it is still turning a quarter of a second on, and a touch stops it where it is and chooses nothing', `(turned ${turnBy(e0, c2.az1)[1].toFixed(2)} when it was stopped)`);
  await page.click('#reset3'); await rest();
  await hand('#c3', line(40, 3, 0, -60, 0));
  await rest();
  const es = await eyeOf();
  say(turnBy(e0, es)[1] > 0.96 + 0.5, 'the figure: left alone, it runs on well beyond the stroke', `(turned ${turnBy(e0, es)[1].toFixed(2)} in all; the stroke alone 0.96)`);
  {
    await page.click('#reset3'); await rest();
    const f5 = await hand('#c3', line(40, 3, 0, -60, 0), { type: 'pen', id: 69 });
    await rest();
    const e5 = await eyeOf();
    say(turnBy(e0, e5)[1] > 0.96 + 0.5, 'the figure: a pencil let go while it moves runs on like a finger', `(turned ${turnBy(e0, e5)[1].toFixed(2)} in all; the stroke alone 0.96)`);
    await page.click('#reset3'); await rest();
    const f6 = await hand('#c3', line(40, 3, 0, -60, 0), { type: 'pen', id: 70, hold: 1500 });
    await rest();
    const e6 = await eyeOf();
    say(Math.abs(turnBy(e0, e6)[1] - 0.96) < 0.05 && size(turnBy(e6, f6.atUp)) < 1e-6 && !f6.going, 'the figure: a pencil that rests before it lets go matches a finger', `(turned ${turnBy(e0, e6)[1].toFixed(3)})`);
    await page.click('#reset3'); await rest();
    const f7 = await hand('#c3', line(40, 3, 0, -60, 0), { type: 'mouse', id: 71 });
    await rest();
    const e7 = await eyeOf();
    say(Math.abs(turnBy(e0, f7.atLast)[1] - 0.96) < 0.05 && turnBy(e0, e7)[1] > 0.96 + 0.2, 'the figure: a mouse turns it at once, and let go while it moves runs on', `(turned ${turnBy(e0, f7.atLast)[1].toFixed(2)} under the mouse, ${turnBy(e0, e7)[1].toFixed(2)} in all)`);
    await page.click('#reset3'); await rest();
    const f8 = await hand('#c3', line(40, 3, 0, -60, 0), { type: 'mouse', id: 72, hold: 450 });
    await page.waitForTimeout(300);
    const e8 = await eyeOf();
    say(Math.abs(turnBy(e0, e8)[1] - 0.96) < 0.05 && size(turnBy(e8, f8.atLast)) < 1e-9 && !f8.going, 'the figure: a mouse that rests before it lets go leaves it there', `(turned ${turnBy(e0, e8)[1].toFixed(3)})`);
  }
  await page.click('#reset3'); await rest();
  const two = await page.evaluate(async () => {
    const c3 = document.getElementById('c3'), box = c3.getBoundingClientRect(), cx = box.left + box.width / 2, cy = box.top + box.height / 2, fr = () => new Promise((f) => requestAnimationFrame(f));
    const ev = (type, id, q) => c3.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 66, clientX: cx + q[0], clientY: cy + q[1], bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
    const eye = () => [...window.fn.stage.q, window.fn.stage.view.zoom], rest = async () => { for (let i = 0; i < 240 && window.fn.state().moving; i++) await fr(); };
    const e0 = eye();
    ev('pointerdown', 66, [-60, 0]); ev('pointerdown', 67, [60, 0]);
    for (let i = 1; i <= 6; i++) { ev('pointermove', 66, [-60 - 5 * i, 0]); ev('pointermove', 67, [60 + 5 * i, 0]); await fr(); }
    await rest();
    const e1 = eye();
    for (let i = 1; i <= 15; i++) { const t = (2 * i * Math.PI) / 180, q = [90 * Math.cos(t), 90 * Math.sin(t)]; ev('pointermove', 66, [-q[0], -q[1]]); ev('pointermove', 67, q); await fr(); }
    await rest();
    const e2 = eye(), t = Math.PI / 6;
    ev('pointerup', 66, [-90 * Math.cos(t), -90 * Math.sin(t)]); ev('pointerup', 67, [90 * Math.cos(t), 90 * Math.sin(t)]);
    await fr(); await fr();
    return { e0, e1, e2, going: window.fn.state().moving, sel: window.fn.state().sel.length };
  });
  say(Math.abs(two.e1[4] / two.e0[4] - 1.5) < 1e-3 && Math.abs(turnBy(two.e1, two.e2)[2] + (23 * Math.PI) / 180) < 1e-3 && size(turnBy(two.e1, two.e2).slice(0, 2).concat(0)) < 1e-6 && !two.going && two.sel === 0, 'the figure: two fingers pinch, and turned 30° clockwise the picture turns with them (after the first 7°)', `(zoom ${two.e0[4].toFixed(3)} to ${two.e1[4].toFixed(3)}; turned ${((-turnBy(two.e1, two.e2)[2] * 180) / Math.PI).toFixed(2)}° clockwise)`);
} finally { await browser.close(); server.close(); }
console.log(bad ? `${bad} wrong` : 'all as it should be');
process.exit(bad ? 1 : 0);
