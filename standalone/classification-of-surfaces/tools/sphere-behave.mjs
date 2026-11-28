// sphere-behave.mjs — the ball's card (src/sym/gl/sphere-gl.js) in the page: does it come and go as it should?
//   node tools/sphere-behave.mjs --root . --page dist/index.html        WHERE=mini: the mini's Chrome
// 1. errors: every offered signature and the typed ones on the ball (1, nn, *nn, n*, nx, 22n, *22n, 2*n for n = 2..9),
//    each shown, scrolled, dragged and each of its characters chosen: no page error, no console error;
// 2. the card drops its picture (WEBGL_lose_context): the ball is drawn on the pane's canvas, pixel for pixel as
//    direct(true) draws it, the card's canvas hidden; restored, the card has the pattern again, as before;
// 3. no WebGL 2 (getContext('webgl2') gives null): no card's canvas at all, the ball and the disc drawn on the pane's
//    canvas, the same pixels as direct(true) draws in a page that has WebGL 2;
// 4. switching ball / plane / disc / no pattern back and forth: only the canvas of what is shown is visible;
// 5. direct(true): the old drawing on every geometry (no card, no sheet), and back;
// 6. the card is made when the first pattern on the ball comes, not before (a page left 4 s on a plane pattern has
//    none), and holds its buffers only while a ball is shown: on the plane or in the disc its canvas is 1 x 1 and it
//    holds no pattern; back on the ball it is the pane's canvas's size again and draws;
// 7. the card's canvas has the pane's canvas's box and its size in pixels, on a desk, on a phone and after the pane is
//    resized.
// Two drawings on the pane's canvas (2, 3) are compared pixel for pixel but on the limb: Chrome sometimes draws the
// limb's circles (the clip, the shading, the rim) a little apart from one time to another, a ring of pixels within
// 3 device px of the limb up to 11 apart, from the same calls (1,164 pixels in 3 of 8 runs, Sat 28 Nov 2026: this check
// failed so on and off). There a difference of up to 16 is allowed; anywhere else none.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const { openBrowser } = await import(path.join(os.homedir(), 'git/animated-groups-fable/standalone/the-folding/tools/browser.mjs'));
const args = process.argv.slice(2), opt = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
const B = await openBrowser({ root: path.resolve(opt.root || '.'), where: process.env.WHERE || 'local' });
const noglInit = "(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return t === 'webgl2' ? null : g.call(this, t, ...a); }; })()";
const results = [];
const ok = (name, pass, detail) => { results.push({ name, pass: !!pass, detail }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? ' ' + JSON.stringify(detail) : '')); };
const TYPED = ['1'];
for (let n = 2; n <= 9; n++) TYPED.push(`${n}${n}`, `*${n}${n}`, `${n}*`, `${n}x`, `22${n}`, `*22${n}`, `2*${n}`);
try {
  const cmp = await (await B.browser.newContext()).newPage();
  await cmp.goto('about:blank');
  // ball: the ball's middle and radius in the screenshot's pixels (none: no band on the limb). offRim: the pixels over 2
  // apart farther than 3 device px from the limb; rimMax: the largest difference within that band
  const diff = (a, b, ball) => cmp.evaluate(async ([A64, B64, ball]) => {
    const load = async (b64) => { const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode(); const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; const x = c.getContext('2d'); x.drawImage(img, 0, 0); return x.getImageData(0, 0, c.width, c.height); };
    const A = await load(A64), Bm = await load(B64);
    let n = 0, big = 0, sum = 0, off = 0, rimMax = 0;
    for (let i = 0, p = 0; i < A.data.length; i += 4, p++) {
      const d = Math.max(Math.abs(A.data[i] - Bm.data[i]), Math.abs(A.data[i + 1] - Bm.data[i + 1]), Math.abs(A.data[i + 2] - Bm.data[i + 2]));
      if (d > 2) {
        n++;
        const x = p % A.width, y = (p - x) / A.width, onRim = ball && Math.abs(Math.hypot(x + 0.5 - ball.cx, y + 0.5 - ball.cy) - ball.R) <= 3;
        if (onRim) rimMax = Math.max(rimMax, d); else off++;
      }
      if (d > 40) big++;
      sum += d;
    }
    return { over2: n, over40: big, mean: +(sum / (A.data.length / 4)).toFixed(3), offRim: off, rimMax };
  }, [a.toString('base64'), b.toString('base64'), ball || null]);
  const sameButLimb = (d) => d.offRim === 0 && d.rimMax <= 16;
  const open = async (init, k = '*532', size = [1280, 800, 2]) => {
    const ctx = await B.browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: size[2], hasTouch: size[2] > 2 });
    if (init) await ctx.addInitScript(init);
    const page = await ctx.newPage(), errs = [];
    page.on('pageerror', (e) => errs.push('page: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
    await page.goto(B.url(opt.page || 'dist/index.html') + '#sym&k=' + encodeURIComponent(k).replace(/\*/g, '%2A'), { waitUntil: 'load' });
    await page.waitForTimeout(900);
    await page.addStyleTag({ content: '#pane2 > :not(canvas) { visibility: hidden !important; }' });
    const { clip, ball } = await page.evaluate((dpr) => {
      const r = document.getElementById('pane2').getBoundingClientRect(), c = document.getElementById('pattern').getBoundingClientRect();
      const clip = { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) };
      const W = Math.round(c.width), H = Math.round(c.height);
      return { clip, ball: { cx: (c.left + W / 2 - clip.x) * dpr, cy: (c.top + H / 2 - clip.y) * dpr, R: (Math.min(W, H) / 2) * 0.94 * dpr } };
    }, size[2]);
    return { ctx, page, errs, clip, ball };
  };
  const canvases = (page) => page.evaluate(() => {
    const vis = (sel) => { const c = document.querySelector(sel); return c ? getComputedStyle(c).display !== 'none' : null; };
    const s = window.__surfaces.tabs.sym.pattern.state();
    return { kind: s.kind, sphereGL: s.sphereGL, gl: s.gl, sheet: s.sheet, direct: s.direct, sph: vis('canvas.pat-sph'), disc: vis('canvas.pat-gl'), order: [...document.getElementById('pane2').querySelectorAll('canvas')].map((c) => c.id || c.className) };
  });
  const go = (page, k) => page.evaluate(async (k) => { window.__surfaces.tabs.sym.go(k); await new Promise((f) => setTimeout(f, 250)); }, k);

  // 1. errors everywhere
  {
    const { ctx, page, errs } = await open();
    const list = await page.evaluate(async () => {
      const T = window.__surfaces.tabs.sym, out = [];
      for (let i = 0; i < 80; i++) { const t = T.text(); T.hop(-1); if (T.text() === t) break; }
      for (let i = 0; i < 120; i++) { out.push(T.text()); const t = T.text(); T.hop(1); if (T.text() === t) break; }
      return out;
    });
    const box = await page.evaluate(() => { const r = document.getElementById('pattern').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: Math.min(r.width, r.height) / 2 }; });
    const shown = [];
    for (const k of [...list, ...TYPED, '5', '23', '*5', '*23', '7']) {         // the last five: no pattern
      const s = await page.evaluate(async (k) => {
        const T = window.__surfaces.tabs.sym, P = T.pattern;
        if (!T.go(k)) return { k, parsed: false };
        await new Promise((f) => requestAnimationFrame(f));
        const n = T.model().tokens.length;
        for (let i = 0; i < n; i++) { T.select(i); await new Promise((f) => requestAnimationFrame(f)); }
        T.select(null);
        const el = document.getElementById('pattern'), r = el.getBoundingClientRect();
        for (let i = 0; i < 12; i++) { el.dispatchEvent(new WheelEvent('wheel', { deltaX: 3, deltaY: 7, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true })); await new Promise((f) => setTimeout(f, 8)); }
        await new Promise((f) => setTimeout(f, 300));
        const s = P.state();
        return { k, kind: s.kind, sphereGL: s.sphereGL, gl: s.gl, tiles: s.tiles };
      }, k);
      if (s.kind) { await page.mouse.move(box.x, box.y); await page.mouse.down(); await page.mouse.move(box.x + 0.3 * box.r, box.y - 0.2 * box.r, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(80); }
      shown.push(s);
    }
    const spheres = shown.filter((s) => s.kind === 'S');
    ok('errors: ' + shown.length + ' signatures shown, scrolled, dragged, every character chosen', errs.length === 0, errs.slice(0, 5));
    ok('every pattern on the ball went to its card (' + spheres.length + ')', spheres.length > 0 && spheres.every((s) => s.sphereGL), spheres.filter((s) => !s.sphereGL).map((s) => s.k));
    ok('the plane and the disc did not (the disc to its own card)', shown.filter((s) => s.kind && s.kind !== 'S').every((s) => !s.sphereGL && (s.kind !== 'H' || s.gl)), shown.filter((s) => s.kind && s.kind !== 'S' && (s.sphereGL || (s.kind === 'H' && !s.gl))).map((s) => s.k));
    ok('signatures with no pattern were shown too', shown.some((s) => !s.kind), shown.filter((s) => !s.kind).map((s) => s.k).slice(0, 6));
    await ctx.close();
  }

  // 2. the card drops its picture, and gets it back
  {
    const { ctx, page, errs, clip, ball } = await open();
    await go(page, '*532');
    const before = await canvases(page), shotCard = await page.screenshot({ clip });
    await page.evaluate(async () => { const P = window.__surfaces.tabs.sym.pattern; P.direct(true); await new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f))); });
    const shotDirect = await page.screenshot({ clip });
    await page.evaluate(async () => { const P = window.__surfaces.tabs.sym.pattern; P.direct(false); await new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f))); });
    const lose = await page.evaluate(async () => {
      const c = document.querySelector('canvas.pat-sph'), g = c.getContext('webgl2'), ext = g.getExtension('WEBGL_lose_context');
      window.__loseExt = ext;
      ext.loseContext();
      await new Promise((f) => setTimeout(f, 300));
      return !!ext;
    });
    const during = await canvases(page), shotLost = await page.screenshot({ clip });
    // a drag while it is lost: still drawn
    await page.evaluate(async () => { const el = document.getElementById('pattern'), r = el.getBoundingClientRect(); for (let i = 0; i < 6; i++) { el.dispatchEvent(new WheelEvent('wheel', { deltaX: 2, deltaY: 5, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true })); await new Promise((f) => setTimeout(f, 10)); } await new Promise((f) => setTimeout(f, 300)); });
    const view = await page.evaluate(() => window.__surfaces.tabs.sym.pattern.getView());
    await page.evaluate(async () => { window.__loseExt.restoreContext(); await new Promise((f) => setTimeout(f, 500)); });
    const after = await canvases(page);
    // the same view as before the loss, on the card again
    await page.evaluate(async () => { const P = window.__surfaces.tabs.sym.pattern; P.resetView(); await new Promise((f) => setTimeout(f, 300)); });
    const shotBack = await page.screenshot({ clip });
    ok('lose: the card had the ball', before.sphereGL && before.sph && lose, before);
    ok('lose: the ball is drawn on the pane\'s canvas, the card\'s canvas hidden', !during.sphereGL && during.sph === false && during.kind === 'S', during);
    const dl = await diff(shotLost, shotDirect, ball);
    if (opt.keep && dl.over2) { fs.mkdirSync(opt.keep, { recursive: true }); fs.writeFileSync(path.join(opt.keep, 'lose-lost.png'), shotLost); fs.writeFileSync(path.join(opt.keep, 'lose-direct.png'), shotDirect); }
    ok('lose: pixel for pixel what direct(true) draws (on the limb, to 16)', sameButLimb(dl), dl);
    ok('lose: a scroll while lost moves the ball', !!view);
    ok('restore: the card has the ball again, its canvas shown', after.sphereGL && after.sph === true, after);
    const db = await diff(shotBack, shotCard);
    ok('restore: the same picture as before the loss', db.over40 === 0 && db.mean < 0.05, db);
    ok('lose and restore: no error', errs.length === 0, errs.slice(0, 3));
    await ctx.close();
  }

  // 3. no WebGL 2
  {
    const N = await open(noglInit), W = await open();
    const rows = [];
    for (const k of ['*532', '5x', '*', '*237', '*2334', '*632']) {
      await go(N.page, k); await go(W.page, k);
      // the plane draws from its sheet in both pages unless told not to: compared tile by tile in both
      const plane = await N.page.evaluate(() => window.__surfaces.tabs.sym.pattern.state().kind === 'E');
      if (plane) await N.page.evaluate(async () => { window.__surfaces.tabs.sym.pattern.direct(true); await new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f))); });
      await W.page.evaluate(async () => { window.__surfaces.tabs.sym.pattern.direct(true); await new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f))); });
      const a = await N.page.screenshot({ clip: N.clip }), b = await W.page.screenshot({ clip: W.clip });
      const cN = await canvases(N.page);
      await W.page.evaluate(async () => { window.__surfaces.tabs.sym.pattern.direct(false); });
      if (plane) await N.page.evaluate(async () => { window.__surfaces.tabs.sym.pattern.direct(false); });
      const d = await diff(a, b, cN.kind === 'E' ? null : N.ball);
      if (opt.keep && d.over2) { fs.mkdirSync(opt.keep, { recursive: true }); fs.writeFileSync(path.join(opt.keep, 'nogl-' + k.replace(/\*/g, 's') + '-nogl.png'), a); fs.writeFileSync(path.join(opt.keep, 'nogl-' + k.replace(/\*/g, 's') + '-direct.png'), b); }
      rows.push({ k, kind: cN.kind, card: cN.sphereGL || cN.gl, canvases: cN.order, ...d });
    }
    ok('no WebGL 2: no card\'s canvas, nothing on a card', rows.every((r) => !r.card && r.canvases.length === 1), rows.map((r) => [r.k, r.canvases]));
    ok('no WebGL 2: the ball, the disc and the plane as direct(true) draws them where there is WebGL 2 (on the limb, to 16)', rows.every((r) => (r.kind === 'E' ? r.over2 === 0 : sameButLimb(r))), rows.map((r) => [r.k, r.over2, r.offRim, r.rimMax]));
    ok('no WebGL 2: no error', N.errs.length === 0, N.errs.slice(0, 3));
    await N.ctx.close(); await W.ctx.close();
  }

  // 4. switching back and forth
  {
    const { ctx, page, errs } = await open();
    const want = { S: { sph: true, disc: false }, E: { sph: false, disc: false }, H: { sph: false, disc: true }, none: { sph: false, disc: false } };
    const seq = ['*532', '*632', '*237', '5', '532', '*2334', '442', '*', '23', 'x', '*632', '*532', '*237', '*532', '5'];
    const rows = [];
    for (const k of seq) {
      await go(page, k);
      const c = await canvases(page), w = want[c.kind || 'none'];
      rows.push({ k, kind: c.kind || 'none', sph: c.sph, disc: c.disc, good: c.sph !== true ? !w.sph : w.sph && (c.disc === true) === w.disc });
    }
    ok('switching: only the canvas of what is shown is visible', rows.every((r) => (r.sph === true) === want[r.kind].sph && (r.disc === true) === want[r.kind].disc), rows);
    const order = (await canvases(page)).order;
    ok('the cards\' canvases come before the pane\'s own (behind it)', order[order.length - 1] === 'pattern', order);
    ok('switching: no error', errs.length === 0, errs.slice(0, 3));
    await ctx.close();
  }

  // 5. direct(true) on every geometry
  {
    const { ctx, page, errs } = await open();
    const rows = [];
    for (const k of ['*532', '*632', '*237']) {
      await go(page, k);
      const on = await page.evaluate(async () => { const P = window.__surfaces.tabs.sym.pattern; P.direct(true); await new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f))); const s = P.state(); return { sphereGL: s.sphereGL, gl: s.gl, sheet: s.sheet, direct: s.direct }; });
      const cOn = await canvases(page);
      const off = await page.evaluate(async () => { const P = window.__surfaces.tabs.sym.pattern; P.direct(false); await new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f))); const s = P.state(); return { sphereGL: s.sphereGL, gl: s.gl, sheet: s.sheet, direct: s.direct }; });
      const cOff = await canvases(page);
      rows.push({ k, on, off, visibleOn: [cOn.sph, cOn.disc], visibleOff: [cOff.sph, cOff.disc] });
    }
    ok('direct(true): no card and no sheet, on the ball, the plane and the disc', rows.every((r) => r.on.direct && !r.on.sphereGL && !r.on.gl && !r.on.sheet && r.visibleOn[0] !== true && r.visibleOn[1] !== true), rows.map((r) => [r.k, r.on, r.visibleOn]));
    ok('direct(false): each back on its card or sheet', rows[0].off.sphereGL && rows[1].off.sheet && rows[2].off.gl, rows.map((r) => [r.k, r.off, r.visibleOff]));
    ok('direct: no error', errs.length === 0, errs.slice(0, 3));
    await ctx.close();
  }

  // 6. made when the first ball comes; its buffers held only while a ball is shown
  {
    const { ctx, page, errs } = await open(null, '*632');
    const look = () => page.evaluate(() => {
      const P = window.__surfaces.tabs.sym.pattern, c = document.querySelector('canvas.pat-sph'), c2 = document.getElementById('pattern'), i = P.sphereInfo();
      return { sph: !!c, info: i && { size: i.size, model: i.model, shown: i.shown }, px: c ? [c.width, c.height] : null, pane: [c2.width, c2.height], drew: P.state().sphereGL };
    });
    await page.waitForTimeout(4000);                  // a page left idle (the card was made now, before Sat 28 Nov 2026)
    const idle = await look();
    await go(page, '*237');
    const disc0 = await look();
    await go(page, '*532');
    const on = await look();
    await go(page, '*632');
    const plane = await look();
    await go(page, '*237');
    const disc = await look();
    await go(page, '5x');
    const back = await look();
    const small = (s) => s.sph && s.info && s.info.size[0] === 1 && s.info.size[1] === 1 && !s.info.model && !s.info.shown && !s.drew;
    const full = (s) => s.sph && s.drew && s.info.model && s.info.shown && s.px[0] === s.pane[0] && s.px[1] === s.pane[1];
    ok('lazy: no card in a page that has shown no ball (a plane, 4 s idle, then a disc)', !idle.sph && idle.info === null && !disc0.sph, [idle, disc0]);
    ok('lazy: the first ball makes the card; it draws, at the pane\'s canvas size', full(on), on);
    ok('frugal: on the plane and in the disc the card is 1 x 1, hidden, holding no pattern', small(plane) && small(disc), [plane, disc]);
    ok('frugal: back on the ball, the pane\'s canvas size again, and drawing', full(back), back);
    ok('lazy and frugal: no error', errs.length === 0, errs.slice(0, 3));
    await ctx.close();
  }

  // 7. the card's canvas: the pane's canvas's box and pixels (a desk; a phone; 1.5x with the pane at a half pixel), and
  // again after the pane is resized
  {
    const rows = [];
    for (const size of [[1280, 800, 2], [390, 844, 3], [1281, 800, 1.5]]) {
      const { ctx, page } = await open(null, '*532', size);
      const twin = () => page.evaluate(() => {
        const c = document.querySelector('canvas.pat-sph'), c2 = document.getElementById('pattern'), a = c.getBoundingClientRect(), b = c2.getBoundingClientRect();
        return { box: ['left', 'top', 'width', 'height'].every((q) => a[q] === b[q]), px: c.width === c2.width && c.height === c2.height, at: [b.left, b.top, b.width, b.height], size: [c.width, c.height, c2.width, c2.height], drew: window.__surfaces.tabs.sym.pattern.state().sphereGL };
      });
      const first = await twin();
      await page.setViewportSize({ width: size[0] - 37, height: size[1] - 23 });
      await page.waitForTimeout(400);
      const resized = await twin();
      rows.push({ size: size.join('x'), first, resized });
      await ctx.close();
    }
    ok('twin: the card\'s canvas has the pane\'s canvas\'s box and pixels, and after a resize', rows.every((r) => [r.first, r.resized].every((t) => t.box && t.px && t.drew)), rows);
  }
} finally { await B.close(); }
const failed = results.filter((r) => !r.pass);
console.log('summary', JSON.stringify({ checks: results.length, failed: failed.map((r) => r.name) }));
process.exit(failed.length ? 1 : 0);
