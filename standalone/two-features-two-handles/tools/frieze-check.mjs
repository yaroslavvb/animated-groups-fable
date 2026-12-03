// frieze-check.mjs — the seven friezes in a real Chrome (src/frieze.js): 22∞, 2∗∞, ∗∞∞, ∗22∞, ∞∞, ∞∗, ∞×.
// His ask of Wed 2 Dec 2026: "implement features like Frieze groups in [Two features, two handles]". Until then the
// field turned them away as flat.
//
//   node tools/frieze-check.mjs [--root <this folder>] [--live <url>] [--url <url>] [--shots <dir>]
// --live takes the page's address on spacesheep; there the page runs in the viewer's frame. --url takes any other
// address the page is served at (GitHub Pages). Needs The Folding's
// browser door and its PLAYWRIGHT_MJS / FOLDING_BROWSER settings, as tools/custom-check.mjs does.
//
// What is read off the pattern's canvas: which pixels hold the print's ink (the second commonest colour of the pane;
// the commonest is the tile's tone). A frieze's print lies in a band along its axis and nowhere else, and comes
// back after one period along the axis. Prints one line a check (ok / FAIL); exits 1 if any failed or the page
// logged an error.

import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2), opt = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true;
const root = path.resolve(opt.root || path.join(path.dirname(new URL(import.meta.url).pathname), '..'));
const shots = opt.shots ? path.resolve(opt.shots) : null;
if (shots) fs.mkdirSync(shots, { recursive: true });
const { openBrowser } = await import(new URL('../../the-folding/tools/browser.mjs', import.meta.url));
const F = await import(path.join(root, 'src/frieze.js'));
const B = await openBrowser({ root });
const base = opt.live || opt.url || B.url('site/index.html');
let failed = 0, errors = 0, count = 0;
const ok = (c, what, extra = '') => { count++; if (!c) failed++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}${extra ? '  ' + extra : ''}`); };

/** [what is typed, its family, what the field shows] */
const SEVEN = [['22i', '22i', '22∞'], ['2*i', '2*i', '2∗∞'], ['*ii', '*ii', '∗∞∞'], ['*22i', '*22i', '∗22∞'], ['ii', 'ii', '∞∞'], ['i*', 'i*', '∞∗'], ['ix', 'ix', '∞×']];

try {
  // A browser session of its own for every page, as tools/custom-check.mjs has: in the spacesheep viewer a second
  // tab of one session opens on the page's plain address, the state in its link dropped.
  const open = async (hash = '', ctxOpts = { viewport: { width: 1280, height: 900 } }) => {
    const ctx = await B.browser.newContext(ctxOpts);
    const page = await ctx.newPage();
    const mine = (url) => !opt.live || /spacesheep\.app/.test(url || '');
    // (a site that has no favicon answers 404 for it, and the message does not name the file: its address does)
    page.on('console', (msg) => { if (msg.type() === 'error' && mine(msg.location().url) && !/favicon/.test(msg.text() + ' ' + (msg.location().url || ''))) { errors++; console.log('CONSOLE ERROR', msg.text().slice(0, 200), msg.location().url || ''); } });
    page.on('pageerror', (e) => { errors++; console.log('PAGE ERROR', e.message.slice(0, 200)); });
    await page.goto(base + (hash ? '#' + hash : ''), { waitUntil: 'load' });
    let T = page;
    if (opt.live) { for (let i = 0; i < 150 && T === page; i++) { const f = page.frames().find((fr) => /spacesheep\.app/.test(fr.url())); if (f) T = f; else await page.waitForTimeout(200); } }
    await T.waitForFunction(() => window.__handles && window.__handles.state().pattern);
    await page.waitForTimeout(900);
    return { page, T, close: () => ctx.close() };
  };
  const S = (T) => T.evaluate(() => {
    const s = window.__handles.state(), note = document.getElementById('still-note'), pop = document.getElementById('custom-pop'), f = document.getElementById('custom-in');
    return {
      k: s.k, mode: s.mode, feat: s.featLabels, kind: s.still ? s.still.kind : null, surface: !!s.surface, V: s.pattern.V, tiles: s.pattern.tiles, drawn: s.pattern.drawn, shapes: s.pattern.shapes, gl: s.pattern.gl, sel: s.pattern.sel,
      note: note.hidden ? '' : note.textContent, pat: document.getElementById('pat-sub').textContent, sub: document.getElementById('surf-sub').textContent,
      off: document.querySelector('.controls .sliders').hasAttribute('inert'), field: f.value, lit: f.dataset.on === '1', pop: pop.hidden ? '' : pop.textContent,
      pressed: [...document.querySelectorAll('[data-fam][aria-pressed="true"]')].map((b) => b.dataset.fam).join(), hash: s.locationHash,
      wide: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    };
  });
  /**
   * The print's ink on the pattern's canvas, by the tile's own measures: the period and the axis on the screen (css
   * px), what share of the pane's pixels hold ink, how far from the axis the ink reaches (in tile widths), and what
   * share of the ink's pixels hold ink again one period along the axis.
   */
  const ink = (T, key) => T.evaluate(([w, L]) => {
    const pat = window.__handles.pattern, c = document.getElementById('pattern'), s = c.width / c.clientWidth;
    const o = pat.projectTile([0, 0, 1]), e = pat.projectTile([L, 0, 1]), P = Math.hypot(e[0] - o[0], e[1] - o[1]), level = Math.abs(e[1] - o[1]) < 0.5;
    const W = c.width, H = c.height, d = c.getContext('2d').getImageData(0, 0, W, H).data, hist = new Map(), q = (i) => ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4);
    for (let i = 0; i < d.length; i += 4 * 7) hist.set(q(i), (hist.get(q(i)) || 0) + 1);
    const top = [...hist.entries()].sort((a, b) => b[1] - a[1]), inkQ = top[1] ? top[1][0] : -1;
    const is = (x, y) => x >= 0 && y >= 0 && x < W && y < H && q(4 * (y * W + x)) === inkQ;
    let n = 0, reach = 0, again = 0, tried = 0;
    const ay = Math.round(o[1] * s), step = Math.round(P * s);
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
      if (!is(x, y)) continue;
      n++;
      reach = Math.max(reach, Math.abs(y - ay) / (s * (P / L) * w));
      if (x + step < W - 2) { tried++; if (is(x + step, y)) again++; }
    }
    return { P, level, axisY: o[1], share: (4 * n) / (W * H), reach, again: tried ? again / tried : 0, colours: top.length, paneH: c.clientHeight, paneW: c.clientWidth };
  }, [F.FRIEZES[key].width, 1]);
  const wheel = (T, dx, dy, n) => T.evaluate(async ([dx, dy, n]) => {
    const c = document.getElementById('pattern'), r = c.getBoundingClientRect();
    for (let k = 0; k < n; k++) { c.dispatchEvent(new WheelEvent('wheel', { deltaX: dx, deltaY: dy, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true })); await new Promise((f) => requestAnimationFrame(f)); }
    await new Promise((f) => setTimeout(f, 700));
  }, [dx, dy, n]);
  const shot = async (page, name) => { if (shots) await page.screenshot({ path: path.join(shots, name + '.png') }); };

  // ---- each of the seven, typed key by key into the field
  for (const [typed, key, shown] of SEVEN) {
    const { page, T, close } = await open('');
    await T.click('#custom-in');
    await page.keyboard.type(typed, { delay: 40 });
    await page.waitForTimeout(900);
    const s = await S(T), Fz = F.FRIEZES[key];
    // (the field keeps the text as typed, an i shown as ∞)
    ok(s.k === key && s.mode === 'still' && s.kind === 'E' && s.field === typed.replace(/i/g, '∞') && s.lit && s.pop === '', `${shown} typed is shown: a frieze, on the plane, the field lit and no note of refusal`, `(${s.k}, ${s.mode}, ${s.kind}, "${s.field}", "${s.pop.slice(0, 60)}")`);
    ok(/Euclidean plane/.test(s.pat) && /frieze/.test(s.sub) && s.off && /frieze/.test(s.note) && s.note.includes(Fz.iuc) && s.note.includes(Fz.step) && s.surface, `${shown}: the pair controls are off, and the line under them says what it is (${Fz.iuc}, ${Fz.step})`);
    const a = await ink(T, key);
    ok(!s.gl && a.level && a.share > 0.02 && a.share < 0.4 && a.reach > 0.4 && a.reach < 1.02 && Math.abs(a.axisY - a.paneH / 2) < 2, `${shown}: a strip. Its print lies along the axis through the middle of the pane, and no farther off than a tile is wide`, `(ink on ${(100 * a.share).toFixed(1)} % of the pane, reaching ${a.reach.toFixed(2)} tile widths from the axis; a period is ${a.P.toFixed(0)} px)`);
    ok(a.again > 0.97, `${shown}: one period along the axis the print is there again`, `(${(100 * a.again).toFixed(1)} % of its pixels)`);
    await shot(page, 'frieze-' + key.replace(/\*/g, 's'));
    // slid far across the axis either way, and a long way along it: the strip stays in the pane
    const v0 = s.V.slice();
    await wheel(T, 0, 110, 40);
    const up = await S(T), au = await ink(T, key);
    await wheel(T, 0, -110, 90);
    const dn = await S(T), ad = await ink(T, key);
    ok(Math.abs(up.V[5]) > 0.2 && Math.abs(up.V[5] + dn.V[5]) < 1e-6 && au.share > 0.6 * a.share && ad.share > 0.6 * a.share && au.axisY > 0 && au.axisY < au.paneH && ad.axisY > 0 && ad.axisY < ad.paneH, `${shown}: slid across the axis as far as it goes, up and down, the strip is still in the pane`, `(the axis ${au.axisY.toFixed(0)} and ${ad.axisY.toFixed(0)} px down a pane of ${au.paneH}; ink ${(100 * au.share).toFixed(1)} and ${(100 * ad.share).toFixed(1)} %)`);
    await wheel(T, 160, 0, 80);
    const along = await S(T), al = await ink(T, key);
    ok(al.share > 0.6 * a.share && along.drawn >= 4 && along.drawn < 80 && Number.isFinite(along.V[2]), `${shown}: slid a long way along the axis, it is drawn there as here`, `(${along.drawn} tiles drawn of ${along.tiles} listed; ink ${(100 * al.share).toFixed(1)} %)`);
    await T.click('#reset3');
    await page.waitForTimeout(700);
    const back = await S(T);
    ok(back.V.every((x, i) => Math.abs(x - v0[i]) < 1e-9), `${shown}: Reset lays it as it opened, the axis through the middle`, `(the view ${back.V.slice(0, 6).map((x) => x.toFixed(3)).join(' ')})`);
    await close();
  }

  // ---- links, and the order typed
  {
    const { T, close } = await open('k=22i');
    const s = await S(T);
    ok(s.k === '22i' && s.field === '22∞' && s.lit, 'a link to 22∞ (#k=22i) opens it, the field holding it');
    await close();
    const b = await open('k=2i2');
    const s2 = await S(b.T);
    ok(s2.k === '22i' && s2.mode === 'still', 'typed in another order (2∞2), it is the same frieze');
    await b.close();
  }

  // ---- what stays as it was
  {
    const { page, T, close } = await open('');
    await T.click('#custom-in');
    await page.keyboard.type('2i', { delay: 40 });
    await page.waitForTimeout(700);
    let s = await S(T);
    ok(s.k !== '2i' && /No pattern has/.test(s.pop), '2∞, which no pattern has, is still turned away with a note', `("${s.pop.slice(0, 70)}")`);
    await page.keyboard.type('i', { delay: 40 });          // 2∞∞: hyperbolic, shown still
    await page.waitForTimeout(900);
    s = await S(T);
    ok(s.k === '2ii' && s.mode === 'still' && s.kind === 'H' && !/frieze/.test(s.note), '2∞∞, one ∞ more, is hyperbolic and shown as before');
    await T.click('[data-fam="22*i"]');
    await page.waitForTimeout(900);
    s = await S(T);
    ok(s.k === '22*i' && !s.off && s.pressed === '22*i' && !s.lit, 'the chip 22∗∞ takes over: a crown, its sliders on, the field gray');
    await T.click('[data-fam="2222"]');
    await page.waitForTimeout(900);
    s = await S(T);
    ok(s.k === '2222' && !s.off && /Euclidean/.test(s.pat), '2222, the flat one with four cone points, has its sliders as before');
    await close();
  }

  // ---- a phone, in the dark
  {
    const { page, T, close } = await open('k=*22i', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' });
    const s = await S(T), a = await ink(T, '*22i');
    ok(s.k === '*22i' && !s.wide && a.share > 0.02 && a.reach < 1.02 && a.again > 0.95, 'a phone in the dark: ∗22∞ is drawn as a strip and nothing is wider than the screen', `(ink ${(100 * a.share).toFixed(1)} %, a period ${a.P.toFixed(0)} px)`);
    await shot(page, 'frieze-phone-dark');
    await close();
  }
} finally { await B.close(); }
console.log(`${count - failed} of ${count} checks passed${errors ? ', ' + errors + ' page errors' : ''}`);
process.exit(failed || errors ? 1 : 0);
