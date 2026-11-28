// sphere-check.mjs — is the ball's card (src/sym/gl/sphere-gl.js) the pane's own drawing? Inside one build: for each
// pattern on the ball, the pane as the card draws it, then the very same view drawn tile by tile on the pane's canvas
// (pattern.direct(true)), compared pixel by pixel.
//   node tools/sphere-check.mjs --root . --page dist/index.html [--sigs '*532,5x'] [--sizes desk,phone,1280x800@1.5]
//                               [--sels n,0,1] [--views first,drag,scroll] [--keep DIR] [--json FILE]      WHERE=mini: the mini's Chrome
// Sizes: desk (1280 x 800 at 2x), phone (390 x 844 at 3x, touch), or any WIDTHxHEIGHT@RATIO. Views: the first view; after
// a real mouse drag held still before letting go; in mid-scroll (a trackpad-like wheel stream, the page's animation
// frames held while it still runs, so that the card's last frame is a frame of a moving pattern).
// Printed per case: the mean difference (0..255, the largest of the three channels, over the pane), the pixels that
// differ by more than 2, 16 and 40, those over 40 within 3 css px of the rim, and the clusters of red the card adds or
// lacks (8 px or more, joined within 2 px, as the picture judge counted them on Sat 28 Nov 2026: a red pixel has
// r - g > 45 and r - b > 70, and differs by more than 40), at the limb (within 3 css px of the rim) and inside; whether
// the card drew the first picture and the canvas the second; the pane's box (to see its left edge on whole, odd, or
// fractional pixels). --keep DIR saves both pictures and a map of where they differ (red: more than 40, orange: more
// than 2; the first picture greyed under it). --register 1: also the mean difference with the canvas's picture moved
// half a pixel each way; a card on the canvas's own pixels is nearest unmoved (reg.best '0,0').
// (Fri 27 Nov 2026; sizes by ratio, mid-scroll, the rim and red-cluster counts added Sat 28 Nov 2026.)
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const { openBrowser } = await import(path.join(os.homedir(), 'git/animated-groups-fable/standalone/the-folding/tools/browser.mjs'));
const args = process.argv.slice(2), opt = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
const SPHERE = ['*532', '532', '*432', '432', '*332', '332', '3*2', '*225', '225', '2*5', '*55', '55', '5*', '5x', '*', 'x'];
const sigs = opt.sigs ? opt.sigs.split(',') : SPHERE;
const NAMED = { desk: [1280, 800, 2, false], phone: [390, 844, 3, true] };
const sizeOf = (s) => { if (NAMED[s]) return NAMED[s]; const m = /^(\d+)x(\d+)@([\d.]+)$/.exec(s); if (!m) throw new Error('size? ' + s); return [+m[1], +m[2], +m[3], false]; };
const sizes = (opt.sizes || 'desk,phone').split(',');
const sels = (opt.sels || 'n,0,1').split(',').map((s) => (s === 'n' ? null : Number(s)));
const views = (opt.views || 'first,drag').split(',');
if (opt.keep) fs.mkdirSync(opt.keep, { recursive: true });
const B = await openBrowser({ root: path.resolve(opt.root || '.'), where: process.env.WHERE || 'local' });
const rows = [], errors = [];
try {
  const cmp = await (await B.browser.newContext()).newPage();
  await cmp.goto('about:blank');
  // two screenshots compared in the browser; ball: its middle and radius in the screenshot's pixels, and the pixel ratio
  const diff = (a, b, ball, map) => cmp.evaluate(async ([A64, B64, ball, map]) => {
    const load = async (b64) => { const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode(); const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; const x = c.getContext('2d'); x.drawImage(img, 0, 0); return [c, x, x.getImageData(0, 0, c.width, c.height)]; };
    const [c, x, A] = await load(A64), [, , Bm] = await load(B64);
    if (A.width !== Bm.width || A.height !== Bm.height) return { size: [A.width, A.height, Bm.width, Bm.height] };
    const W = A.width, H = A.height, rim = 3 * ball.dpr;
    let n = 0, n16 = 0, big = 0, rim40 = 0, sum = 0;
    const O = map ? x.createImageData(W, H) : null;
    const kind = new Int8Array(W * H);
    const red = (d, i) => d[i] - d[i + 1] > 45 && d[i] - d[i + 2] > 70;
    for (let p = 0, i = 0; p < W * H; p++, i += 4) {
      const d = Math.max(Math.abs(A.data[i] - Bm.data[i]), Math.abs(A.data[i + 1] - Bm.data[i + 1]), Math.abs(A.data[i + 2] - Bm.data[i + 2]));
      if (d > 2) n++;
      if (d > 16) n16++;
      if (d > 40) {
        big++;
        const px = p % W, py = (p - px) / W, r = Math.hypot(px + 0.5 - ball.cx, py + 0.5 - ball.cy);
        if (Math.abs(ball.R - r) <= rim) rim40++;
        const ra = red(A.data, i), rb = red(Bm.data, i);
        if (ra && !rb) kind[p] = 1; else if (rb && !ra) kind[p] = 2;
      }
      sum += d;
      if (O) {
        const g = 200 + 0.2 * (0.3 * A.data[i] + 0.6 * A.data[i + 1] + 0.1 * A.data[i + 2]);
        if (d > 40) { O.data[i] = 255; O.data[i + 1] = 0; O.data[i + 2] = 0; } else if (d > 2) { O.data[i] = 255; O.data[i + 1] = 150; O.data[i + 2] = 0; } else { O.data[i] = O.data[i + 1] = O.data[i + 2] = g; }
        O.data[i + 3] = 255;
      }
    }
    // the red the card adds (1) or lacks (2): clusters of 8 px or more, joined within 2 px; at the limb if within 3 css px of the rim
    const seen = new Uint8Array(W * H), cl = { addLimb: 0, addIn: 0, lackLimb: 0, lackIn: 0, addPx: 0 };
    for (let p = 0; p < W * H; p++) {
      if (!kind[p] || seen[p]) continue;
      const k = kind[p], st = [p]; seen[p] = 1;
      let cnt = 0, rmin = 1e9;
      while (st.length) {
        const q = st.pop(), qx = q % W, qy = (q - qx) / W;
        cnt++; rmin = Math.min(rmin, ball.R - Math.hypot(qx + 0.5 - ball.cx, qy + 0.5 - ball.cy));
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const xx = qx + dx, yy = qy + dy;
          if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
          const r = yy * W + xx;
          if (kind[r] === k && !seen[r]) { seen[r] = 1; st.push(r); }
        }
      }
      if (cnt < 8) continue;
      const limb = rmin <= rim;
      if (k === 1) { cl[limb ? 'addLimb' : 'addIn']++; cl.addPx += cnt; } else cl[limb ? 'lackLimb' : 'lackIn']++;
    }
    let url = null;
    if (O) { x.putImageData(O, 0, 0); url = c.toDataURL('image/png'); }
    // registration: the mean difference with the canvas's picture moved half a pixel each way (the mean of two
    // neighbours); a card on the canvas's own pixels is nearest unmoved
    let reg = null;
    if (ball.register) {
      const at = (x0, y0, ch) => Bm.data[(y0 * W + x0) * 4 + ch];
      const meanAt = (dx, dy) => {
        let s = 0, m = 0;
        for (let y = 2; y < H - 2; y += 1) for (let x = 2; x < W - 2; x += 1) {
          let d = 0;
          for (let ch = 0; ch < 3; ch++) { const v = (at(x, y, ch) + at(x + dx, y + dy, ch)) / 2; d = Math.max(d, Math.abs(A.data[(y * W + x) * 4 + ch] - (dx || dy ? v : at(x, y, ch)))); }
          s += d; m++;
        }
        return s / m;
      };
      const m0 = meanAt(0, 0), half = [[-1, 0], [1, 0], [0, -1], [0, 1]].map(([dx, dy]) => meanAt(dx, dy));
      reg = { m0: +m0.toFixed(3), halfMin: +Math.min(...half).toFixed(3), best: m0 <= Math.min(...half) ? '0,0' : ['-0.5,0', '0.5,0', '0,-0.5', '0,0.5'][half.indexOf(Math.min(...half))] };
    }
    return { mean: +(sum / (W * H)).toFixed(3), over2: n, over16: n16, over40: big, rim40, ...cl, reg, url };
  }, [a.toString('base64'), b.toString('base64'), ball, !!map]);
  for (const sz of sizes) {
    const [w, h, dpr, touch] = sizeOf(sz);
    const ctx = await B.browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: touch });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(sz + ': ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(sz + ' console: ' + m.text()); });
    await page.goto(B.url(opt.page || 'dist/index.html') + '#sym&k=%2A532', { waitUntil: 'load' });
    await page.waitForTimeout(900);
    await page.addStyleTag({ content: '#pane2 > :not(canvas) { visibility: hidden !important; }' });      // the hint and the reset button fade by the clock
    for (const k of sigs) {
      for (const view of views) {
        for (const sel of sels) {
          const box = await page.evaluate(async ([k, sel]) => {
            const T = window.__surfaces.tabs.sym;
            if (window.__rafHeld) { window.requestAnimationFrame = window.__rafHeld; window.__rafHeld = null; }
            T.go(k);
            if (sel !== null) T.select(Math.min(sel, T.model().tokens.length - 1));
            document.getElementById('pane2').scrollIntoView({ block: 'center' });          // the whole pane on the screen (on a phone it is taller than what is left below the signature)
            await new Promise((f) => setTimeout(f, 120));
            const el = document.getElementById('pane2').getBoundingClientRect(), c = document.getElementById('pattern').getBoundingClientRect();
            const Wc = Math.max(1, Math.round(c.width)), Hc = Math.max(1, Math.round(c.height));
            return { clip: { x: Math.round(el.left), y: Math.round(el.top), width: Math.round(el.width), height: Math.round(el.height) }, pane: [+el.left.toFixed(3), +el.width.toFixed(3)], cx: c.left + c.width / 2, cy: c.top + c.height / 2, r: Math.min(c.width, c.height) / 2, R: (Math.min(Wc, Hc) / 2) * 0.94, left: c.left, top: c.top, Wc, Hc };
          }, [k, sel]);
          if (view === 'drag') {
            // a real drag, held still before letting go (no coast): the ball turns by about a third of its radius each way
            const x0 = box.cx - 0.15 * box.r, y0 = box.cy + 0.1 * box.r;
            await page.mouse.move(x0, y0);
            await page.mouse.down();
            await page.mouse.move(x0 + 0.38 * box.r, y0 - 0.27 * box.r, { steps: 12 });
            await page.waitForTimeout(150);
            await page.mouse.up();
          }
          if (view === 'scroll') {
            // a wheel stream as a trackpad sends it; after 350 ms the page's animation frames are held while it still
            // runs, so the pattern stops in mid-slide with the card's last frame on the screen. First a real pointer
            // moves over the pane, as a hand would: a wheel just after the page scrolled (scrollIntoView above) is the
            // page's until the pointer moves (pattern.js, the page-scroll latch)
            await page.waitForTimeout(500);
            await page.mouse.move(box.cx + 20, box.cy - 10);
            await page.mouse.move(box.cx + 40, box.cy - 25, { steps: 3 });
            const moved0 = await page.evaluate(() => window.__surfaces.tabs.sym.pattern.state().V);
            await page.evaluate(() => new Promise((resolve) => {
              const el = document.getElementById('pattern'), r = el.getBoundingClientRect(), t0 = performance.now();
              const x = r.left + r.width / 2 + 30, y = r.top + r.height / 2 - 20;
              let n = 0, held = false;
              const send = () => {
                const t = performance.now() - t0;
                if (!held && t > 350) { held = true; window.__rafHeld = window.requestAnimationFrame; window.requestAnimationFrame = () => 0; }
                if (t > 500) { resolve(); return; }
                el.dispatchEvent(new WheelEvent('wheel', { deltaX: n % 3 === 0 ? 3 : 2, deltaY: 6, deltaMode: 0, clientX: x, clientY: y, bubbles: true, cancelable: true }));
                n++;
                setTimeout(send, 7);
              };
              send();
            }));
            await page.waitForTimeout(150);
            box.slid = await page.evaluate((V0) => { const V = window.__surfaces.tabs.sym.pattern.state().V; return +Math.acos(Math.max(-1, Math.min(1, (V[0] * V0[0] + V[1] * V0[1] + V[2] * V0[2] + V[3] * V0[3] + V[4] * V0[4] + V[5] * V0[5] + V[6] * V0[6] + V[7] * V0[7] + V[8] * V0[8] - 1) / 2))).toFixed(4); }, moved0);
          } else if (view === 'resize') {
            // the pane resized while the ball is shown (the window made narrower and lower): the card must follow the
            // pane's canvas, box and pixels
            await page.setViewportSize({ width: w - 37, height: h - 23 });
            await page.waitForTimeout(450);
            Object.assign(box, await page.evaluate(() => {
              const el = document.getElementById('pane2').getBoundingClientRect(), c = document.getElementById('pattern').getBoundingClientRect();
              const Wc = Math.max(1, Math.round(c.width)), Hc = Math.max(1, Math.round(c.height));
              return { clip: { x: Math.round(el.left), y: Math.round(el.top), width: Math.round(el.width), height: Math.round(el.height) }, pane: [+el.left.toFixed(3), +el.width.toFixed(3)], R: (Math.min(Wc, Hc) / 2) * 0.94, left: c.left, top: c.top, Wc, Hc };
            }));
          } else await page.waitForTimeout(450);
          const sa = await page.evaluate(() => {
            const P = window.__surfaces.tabs.sym.pattern, s = P.state(), c2 = document.getElementById('pattern'), cs = document.querySelector('canvas.pat-sph');
            const r2 = c2.getBoundingClientRect(), rs = cs ? cs.getBoundingClientRect() : null;
            // the card's canvas against the pane's: the same box, the same pixels
            const twin = cs ? { px: cs.width === c2.width && cs.height === c2.height, box: ['left', 'top', 'width', 'height'].every((q) => rs[q] === r2[q]), size: [cs.width, cs.height, c2.width, c2.height] } : null;
            return { sphereGL: s.sphereGL, kind: s.kind, drawn: s.drawn, tiles: s.tiles, V: s.V, twin };
          });
          const a = await page.screenshot({ clip: box.clip });
          const sb = await page.evaluate(async (held) => { const P = window.__surfaces.tabs.sym.pattern; P.direct(true); if (!held) await new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f))); else await new Promise((f) => setTimeout(f, 80)); const s = P.state(); return { sphereGL: s.sphereGL, direct: s.direct, V: s.V }; }, view === 'scroll');
          const b = await page.screenshot({ clip: box.clip });
          await page.evaluate(async () => { if (window.__rafHeld) { window.requestAnimationFrame = window.__rafHeld; window.__rafHeld = null; } const P = window.__surfaces.tabs.sym.pattern; P.direct(false); await new Promise((f) => requestAnimationFrame(f)); });
          if (view === 'resize') { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(300); }
          const ball = { cx: (box.left + box.Wc / 2 - box.clip.x) * dpr, cy: (box.top + box.Hc / 2 - box.clip.y) * dpr, R: box.R * dpr, dpr, register: opt.register === '1' };
          const d = await diff(a, b, ball, !!opt.keep);
          const tag = `${sz.replace('@', 'at')}-${k.replace(/\*/g, 's')}-${view}-${sel === null ? 'n' : sel}`;
          if (opt.keep) {
            fs.writeFileSync(path.join(opt.keep, tag + '-card.png'), a);
            fs.writeFileSync(path.join(opt.keep, tag + '-canvas.png'), b);
            if (d.url) fs.writeFileSync(path.join(opt.keep, tag + '-diff.png'), Buffer.from(d.url.split(',')[1], 'base64'));
          }
          const sameView = sa.V.every((x, i) => x === sb.V[i]);
          const row = { size: sz, k, view, sel, card: sa.sphereGL, canvas: !sb.sphereGL && sb.direct, sameView, twin: sa.twin && sa.twin.px && sa.twin.box, ...(view === 'scroll' ? { slid: box.slid } : {}), mean: d.mean, over2: d.over2, over16: d.over16, over40: d.over40, rim40: d.rim40, addLimb: d.addLimb, addIn: d.addIn, lackLimb: d.lackLimb, lackIn: d.lackIn, ...(d.reg ? { reg: d.reg } : {}), pane: box.pane, drawn: sa.drawn, tiles: sa.tiles };
          rows.push(row);
          console.log(JSON.stringify(row));
        }
      }
    }
    await ctx.close();
  }
} finally { await B.close(); }
if (opt.json) fs.writeFileSync(opt.json, JSON.stringify(rows));
const worst = rows.reduce((m, r) => (r.mean > m.mean ? r : m), { mean: -1 });
const sum = (f) => rows.reduce((s, r) => s + (r[f] || 0), 0);
console.log('summary', JSON.stringify({ cases: rows.length, allCard: rows.every((r) => r.card), allCanvas: rows.every((r) => r.canvas), allSameView: rows.every((r) => r.sameView), allTwin: rows.every((r) => r.twin), registered: rows.filter((r) => r.reg).length ? rows.filter((r) => r.reg && r.reg.best === '0,0').length + '/' + rows.filter((r) => r.reg).length : undefined, meanMax: worst.mean, worst: worst.k + ' ' + worst.size + ' ' + worst.view + ' ' + worst.sel, over40Max: Math.max(...rows.map((r) => r.over40)), over40Sum: sum('over40'), over16Sum: sum('over16'), rim40Sum: sum('rim40'), redAddLimb: sum('addLimb'), redAddIn: sum('addIn'), redLackLimb: sum('lackLimb'), redLackIn: sum('lackIn'), errors: errors.slice(0, 5) }));
