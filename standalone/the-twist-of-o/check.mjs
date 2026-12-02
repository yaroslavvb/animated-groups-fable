// check.mjs — the page in a headless browser: the controls (Play once then back, pause, reset, the keyboard, a
// trackpad's swipe over a slider), the colour of the loop's line in both panes, and that nothing overflows a
// narrow screen.
//
//   node check.mjs [url]                 Chrome (default: the index.html beside this file)
//   BROWSER=webkit node check.mjs [url]  Safari's engine, where Playwright's WebKit is installed (the M5; README)
//
// Playwright is not a dependency of the repo: it is taken from the Codex runtime, or from PLAYWRIGHT_MJS.
const PW = process.env.PLAYWRIGHT_MJS || `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const { chromium, webkit } = await import(PW);
const url = process.argv[2] || new URL('./index.html', import.meta.url).href;
const WEBKIT = process.env.BROWSER === 'webkit';
const TAB = WEBKIT ? 'Alt+Tab' : 'Tab';   // Safari's Tab skips buttons unless Option is held
const b = WEBKIT ? await webkit.launch() : await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
console.log('browser:', b.browserType().name(), b.version());
const pg = await b.newPage({ viewport: { width: 1200, height: 960 } });
const errs = []; pg.on('pageerror', (e) => errs.push(String(e))); pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await pg.goto(url); await pg.waitForTimeout(300);
let fails = 0;
const ok = (name, cond, extra = '') => { if (!cond) fails++; console.log((cond ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const st = (id) => pg.evaluate((id) => { const e = document.getElementById(id); return { state: e.dataset.state, label: e.getAttribute('aria-label'), title: e.title, svg: !!e.querySelector('svg') }; }, id);
const dim = (id) => pg.getAttribute('#' + id, 'aria-disabled');
const T = () => pg.evaluate(() => window.__twist.t), J = () => pg.evaluate(() => window.__twist.j);
const until = async (fn, ms = 12000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await pg.waitForTimeout(50); } return false; };

// --- at rest
ok('twist button starts as play', (await st('play')).state === 'play' && (await st('play')).svg);
ok('unfold button starts as play', (await st('jplay')).state === 'play');
ok('both resets dimmed at the start', (await dim('reset')) === 'true' && (await dim('jreset')) === 'true');

// --- unfold: forward once, stop, reverse button, back once, stop
await pg.click('#jplay'); await pg.waitForTimeout(150);
ok('unfold shows pause while it runs', (await st('jplay')).state === 'pause', JSON.stringify(await st('jplay')));
ok('unfold reset is live while it runs', (await dim('jreset')) === 'false');
const t0 = Date.now();
ok('unfold reaches the end and stops', await until(async () => (await st('jplay')).state !== 'pause'), `after ${((Date.now() - t0) / 1000).toFixed(1)} s`);
ok('the unfolding takes about 3.5 seconds', (Date.now() - t0) / 1000 > 3.2 && (Date.now() - t0) / 1000 < 4.2, `${((Date.now() - t0) / 1000).toFixed(2)} s`);
ok('unfold is at the end', Math.abs((await J()) - 1) < 1e-9, String(await J()));
let s = await st('jplay');
ok('unfold button is now reverse play', s.state === 'back' && /backwards/.test(s.label), JSON.stringify(s));
await pg.waitForTimeout(500);
ok('unfold stays at the end (no loop)', Math.abs((await J()) - 1) < 1e-9 && (await st('jplay')).state === 'back');
await pg.click('#jplay'); await pg.waitForTimeout(600);
const mid = await J();
ok('reverse runs backwards', mid < 0.95 && mid > 0.5, String(mid));
ok('unfold returns to the start and stops', await until(async () => (await st('jplay')).state !== 'pause'));
s = await st('jplay');
ok('unfold back at 0, button is forward play again', Math.abs(await J()) < 1e-9 && s.state === 'play' && s.label === 'Play the unfolding', JSON.stringify(s));
ok('unfold reset dimmed again at the start', (await dim('jreset')) === 'true');

// --- pause in the middle keeps the direction
await pg.click('#jplay'); await pg.waitForTimeout(700); await pg.click('#jplay');
const p1 = await J(); await pg.waitForTimeout(300); const p2 = await J();
ok('pause holds the value', p1 === p2 && p1 > 0.03 && p1 < 0.5, String(p1));
ok('paused going forward: button shows forward', (await st('jplay')).state === 'play');
await pg.click('#jplay'); await pg.waitForTimeout(300); const p3 = await J(); await pg.click('#jplay');
ok('resumes forward from where it was', p3 > p2, `${p2} -> ${p3}`);

// --- reset: to the start, forward
await pg.evaluate(() => window.__twist.setJourney(1)); await pg.waitForTimeout(50);
ok('set to the end by hand: button shows reverse', (await st('jplay')).state === 'back');
await pg.evaluate(() => window.__twist.setJourney(0.6)); await pg.waitForTimeout(50);
ok('in between it keeps the direction (reverse)', (await st('jplay')).state === 'back');
await pg.click('#jreset'); await pg.waitForTimeout(50);
ok('reset: unfold at 0', Math.abs(await J()) < 1e-9, String(await J()));
ok('reset: direction forward', (await st('jplay')).state === 'play');
ok('reset: slider thumb at the beginning', (await pg.inputValue('#j')) === '0');
// reset while running
await pg.click('#jplay'); await pg.waitForTimeout(400); await pg.click('#jreset'); await pg.waitForTimeout(300);
ok('reset while running: stopped at 0, forward', Math.abs(await J()) < 1e-9 && (await st('jplay')).state === 'play');

// --- the slider moved by hand to the end
await pg.evaluate(() => { const e = document.getElementById('j'); e.value = '1'; e.dispatchEvent(new Event('input', { bubbles: true })); });
ok('slider dragged to the end: reverse', (await st('jplay')).state === 'back' && Math.abs((await J()) - 1) < 1e-9);
await pg.evaluate(() => { const e = document.getElementById('j'); e.value = '0'; e.dispatchEvent(new Event('input', { bubbles: true })); });
ok('slider dragged to the start: forward', (await st('jplay')).state === 'play');

// --- twist: the same behaviour
await pg.evaluate(() => window.__twist.set(0.9)); await pg.click('#play'); await pg.waitForTimeout(150);
ok('twist shows pause while it runs', (await st('play')).state === 'pause');
ok('twist reaches 1 and stops', await until(async () => (await st('play')).state !== 'pause', 4000));
s = await st('play');
ok('twist at 1, button is reverse play', Math.abs((await T()) - 1) < 1e-9 && s.state === 'back' && /backwards/.test(s.label), JSON.stringify(s));
await pg.waitForTimeout(600);
ok('twist stays at 1 (no loop)', Math.abs((await T()) - 1) < 1e-9);
await pg.click('#play'); await pg.waitForTimeout(500); const tm = await T(); await pg.click('#play');
ok('twist plays in reverse, 1 in 4.5 seconds', tm < 0.93 && tm > 0.84, String(tm));
await pg.evaluate(() => window.__twist.set(0.08)); await pg.click('#play');
ok('twist returns to 0 and stops', await until(async () => (await st('play')).state !== 'pause', 4000));
ok('twist at 0, button forward', Math.abs(await T()) < 1e-9 && (await st('play')).state === 'play');
await pg.evaluate(() => window.__twist.set(1)); await pg.waitForTimeout(50);
ok('twist reset live away from the start', (await dim('reset')) === 'false');
await pg.click('#reset'); await pg.waitForTimeout(50);
ok('twist reset: 0, forward, slider at the beginning', Math.abs(await T()) < 1e-9 && (await st('play')).state === 'play' && (await pg.inputValue('#t')) === '0' && (await dim('reset')) === 'true');

// --- both at once
await pg.click('#play'); await pg.click('#jplay'); await pg.waitForTimeout(500);
const both = [await T(), await J()];
ok('the two run together', both[0] > 0.02 && both[1] > 0.02, JSON.stringify(both));
await pg.click('#reset'); await pg.click('#jreset'); await pg.waitForTimeout(100);
ok('both reset', Math.abs(await T()) < 1e-9 && Math.abs(await J()) < 1e-9);

// --- a link that opens at an end
await pg.goto(url + '#t=1&j=1'); await pg.reload(); await pg.waitForTimeout(300);
ok('opened at the ends: both buttons reverse', (await st('play')).state === 'back' && (await st('jplay')).state === 'back');
// --- keyboard
await pg.goto(url); await pg.reload(); await pg.waitForTimeout(200);
await pg.focus('#jplay'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(300); await pg.keyboard.press('Space'); const kj = await J();
ok('keyboard: Enter plays, Space pauses', kj > 0.01 && (await st('jplay')).state === 'play', String(kj));
await pg.keyboard.press(TAB); const foc = await pg.evaluate(() => document.activeElement.id);
ok('Tab goes from play to its reset', foc === 'jreset', foc);
await pg.keyboard.press('Enter'); await pg.waitForTimeout(50);
ok('keyboard reset keeps the focus and resets', Math.abs(await J()) < 1e-9 && (await pg.evaluate(() => document.activeElement.id)) === 'jreset');

// --- two fingers sliding sideways on a trackpad move a slider under the pointer; up and down is the page's.
// Wheel events stand in for the trackpad. With natural scrolling, a Mac's default, fingers going right are a wheel
// going left. Safari's engine says of a made-up event that it is NOT natural, and the page then rightly reads it the
// other way round: so right() below asks the engine which way it has to send.
{
  const p4 = await b.newPage({ viewport: { width: 1200, height: 640 } });   // a short window, so that the page has to scroll
  p4.on('pageerror', (e) => errs.push(String(e)));
  await p4.goto(url); await p4.waitForTimeout(300);
  const T4 = () => p4.evaluate(() => window.__twist.t), J4 = () => p4.evaluate(() => window.__twist.j), Y4 = () => p4.evaluate(() => scrollY);
  const over = async (sel) => { await p4.evaluate((q) => document.querySelector(q).scrollIntoView({ block: 'center' }), sel); const q = await (await p4.$(sel)).boundingBox(); await p4.mouse.move(q.x + q.width / 2, q.y + q.height / 2); return q; };
  const rest = () => p4.waitForTimeout(260);   // longer than a swipe is remembered
  const R = await p4.evaluate(() => (new WheelEvent('wheel').webkitDirectionInvertedFromDevice === false ? 1 : -1));
  const right = (px, dy = 0) => p4.mouse.wheel(R * px, dy);   // the fingers go px to the right
  const q = await over('#t'); await rest();
  await right(200); await p4.waitForTimeout(80);
  const t1 = await T4();
  ok('swipe: fingers to the right over the twist move it forward, as far as the page would have scrolled', Math.abs(t1 - 200 / (q.width - 16)) < 0.01, t1.toFixed(3));
  await right(-80); await p4.waitForTimeout(80);
  const t2 = await T4();
  ok('swipe: fingers to the left move it back', Math.abs(t1 - t2 - 80 / (q.width - 16)) < 0.01, t2.toFixed(3));
  ok('swipe: the knob follows', Math.abs(+(await p4.inputValue('#t')) - t2) < 0.003);
  await rest();
  const y0 = await Y4(); await p4.mouse.wheel(0, -120); await p4.waitForTimeout(150);   // up: the sliders are at the page's foot
  ok('swipe: up or down over the slider leaves it alone and scrolls the page', (await T4()) === t2 && (await Y4()) !== y0, `${y0} -> ${await Y4()}`);
  await over('#t'); await rest();
  await p4.mouse.wheel(4, -30); await p4.waitForTimeout(40); await p4.mouse.wheel(-12, -10); await p4.waitForTimeout(60);
  ok('swipe: a wobble in a scroll does not move the slider', (await T4()) === t2);
  await rest(); await over('#t'); await rest();
  await right(60, 14); await p4.waitForTimeout(80);
  ok('swipe: mostly sideways, with a little drift, moves it', (await T4()) > t2);
  await rest(); await right(-4000); await p4.waitForTimeout(80);
  ok('swipe: it stops at the start', (await T4()) === 0);
  const sent = (init) => p4.evaluate((i) => { const e = new WheelEvent('wheel', { ...i, bubbles: true, cancelable: true }); document.getElementById('t').dispatchEvent(e); return e.defaultPrevented; }, init);
  ok('swipe: sideways at an end is still taken (the browser would go back a page)', (await sent({ deltaX: -R * 50, deltaY: 0 })) === true && (await T4()) === 0);
  await rest();
  ok('swipe: up and down is not taken', (await sent({ deltaX: 0, deltaY: 50 })) === false);
  await rest();
  ok('swipe: a pinch is not taken', (await sent({ deltaX: 30, deltaY: 0, ctrlKey: true })) === false && (await T4()) === 0);
  // Safari tells the page whether scrolling is "natural"; either way the knob has to go the way the fingers go
  const told = async (natural, deltaX) => { await rest(); await p4.evaluate(() => window.__twist.set(0.5)); await p4.evaluate(({ natural, deltaX }) => {
    const e = new WheelEvent('wheel', { deltaX, deltaY: 0, bubbles: true, cancelable: true }); Object.defineProperty(e, 'webkitDirectionInvertedFromDevice', { value: natural });
    document.getElementById('t').dispatchEvent(e); }, { natural, deltaX }); await p4.waitForTimeout(80); return (await T4()) - 0.5; };
  const nat = await told(true, -100), trad = await told(false, 100);
  ok('swipe: natural scrolling on or off, fingers to the right move the knob right', nat > 0.1 && Math.abs(nat - trad) < 1e-9, `${nat.toFixed(3)} ${trad.toFixed(3)}`);
  await p4.evaluate(() => window.__twist.set(0));
  await rest(); const lab = await (await p4.$('label[for=t]')).boundingBox(); await p4.mouse.move(lab.x + 5, lab.y + 5); await right(100); await p4.waitForTimeout(80);
  ok('swipe: the whole row takes it (here over the name)', (await T4()) > 0.1);
  await rest(); await p4.click('#play'); await p4.waitForTimeout(200); await over('#t'); await right(30); await p4.waitForTimeout(120);
  ok('swipe: it stops Play', (await p4.evaluate(() => window.__twist.twistPlay.running)) === false);
  await rest(); await right(5000); await p4.waitForTimeout(100);
  ok('swipe: to the end, and the button turns to reverse', (await T4()) === 1 && (await p4.evaluate(() => document.getElementById('play').dataset.state)) === 'back');
  await rest(); const qj = await over('#j'); await rest(); await right(300); await p4.waitForTimeout(100);
  const j1 = await J4();
  ok('swipe: the unfolding the same, the twist left alone', Math.abs(j1 - 300 / (qj.width - 16)) < 0.01 && (await T4()) === 1, j1.toFixed(3));
  await rest(); await p4.evaluate(() => scrollTo(0, 0)); const pl = await (await p4.$('#plane')).boundingBox(); await p4.mouse.move(pl.x + 100, pl.y + 100);
  const y2 = await Y4(); await p4.mouse.wheel(-150, 0); await p4.waitForTimeout(100); await p4.mouse.wheel(0, 100); await p4.waitForTimeout(150);
  ok('swipe: over the plane pane it is the page\'s', (await T4()) === 1 && (await J4()) === j1 && (await Y4()) !== y2);
  await p4.close();
}

// --- the loop's line: along the twist purple takes the blue's place, and the two panes mark the tile alike.
// Read a pixel in the middle of the line, on the plane's tile and on the unrolled tile, at places given in the
// tile's own (u, v); the unrolled tile lies where the plane's does, so the same place is the same pixel.
{
  const p3 = await b.newPage({ viewport: { width: 1200, height: 960 }, deviceScaleFactor: 2 });
  p3.on('pageerror', (e) => errs.push(String(e)));
  await p3.goto(url); await p3.waitForTimeout(300);
  const BLUE = [0, 114, 178], PURPLE = [122, 92, 199];
  const far = (c, k) => Math.hypot(c[0] - k[0], c[1] - k[1], c[2] - k[2]);
  const name = (c) => (far(c, PURPLE) < far(c, BLUE) ? 'purple' : 'blue') + (Math.min(far(c, PURPLE), far(c, BLUE)) > 110 ? '?' : '');
  const read = (fixed, t, places) => p3.evaluate(({ fixed, t, places }) => {
    const T = window.__twist, HT = Math.sqrt(3) / 2, DU = 0.014, dv = DU / HT;
    T.setRigid(fixed); T.set(t); T.setJourney(1); Object.assign(T.view, { az: 0, el: 56, daz: 0, del: 0, zoom: 1 }); T.draw();
    const px = (id) => {
      const c = document.getElementById(id), k = document.createElement('canvas'); k.width = c.width; k.height = c.height;
      const g = k.getContext('2d'); g.drawImage(c, 0, 0);   // the 3D pane too: read in the turn it was drawn in
      const sc = Math.min(c.width, c.height) / (2 * 1.95);
      return places.map(([u, edge]) => { const v = edge === 'top' ? 1 - dv / 2 : dv / 2, x = u + t * v, y = HT * v;
        return Array.from(g.getImageData(Math.round(c.width / 2 + (x - 0.75) * sc), Math.round(c.height / 2 - (y - HT / 2) * sc), 1, 1).data.slice(0, 3)); });
    };
    return { plane: px('plane'), tile: px('torus') };
  }, { fixed, t, places });
  // [the checkbox, the twist, [u, edge, what is there]...]
  const cases = [
    [true, 0.3, [[0.15, 'bottom', 'purple'], [0.65, 'bottom', 'blue'], [0.85, 'top', 'purple'], [0.35, 'top', 'blue']]],
    [true, 0.7, [[0.35, 'bottom', 'purple'], [0.85, 'bottom', 'blue'], [0.65, 'top', 'purple'], [0.15, 'top', 'blue']]],
    [true, 0, [[0.5, 'bottom', 'blue'], [0.5, 'top', 'blue']]],
    [true, 1, [[0.5, 'bottom', 'purple'], [0.5, 'top', 'purple']]],
    [false, 0.3, [[0.85, 'bottom', 'purple'], [0.35, 'bottom', 'blue'], [0.85, 'top', 'purple'], [0.35, 'top', 'blue']]],
  ];
  for (const [fixed, t, places] of cases) {
    const got = await read(fixed, t, places.map(([u, e]) => [u, e]));
    const want = places.map((q) => q[2]).join(' '), plane = got.plane.map(name).join(' '), tile = got.tile.map(name).join(' ');
    ok(`${fixed ? 'pattern fixed' : 'pattern leaning'}, twist ${t}: the plane's tile is ${want}`, plane === want, plane);
    ok(`${fixed ? 'pattern fixed' : 'pattern leaning'}, twist ${t}: the unrolled tile is the same`, tile === want, tile);
  }
  await p3.evaluate(() => window.__twist.setRigid(true));

  // --- one pen for every line: as wide on the torus as on the tile, round the tube as along it, and the cuts'
  // lines as wide as the print's.
  // (1) the pen itself, on a blank sheet with the torus's lengths: a stroke round the tube is the same width at
  // three places where the tube is 3.7, 4.2 and 7.6 long, and a stroke along the tube the same again
  const pen = await p3.evaluate(() => {
    const T = window.__twist, { lie, stroke, S } = T.pen, W = 600, H = 1200, h = 0.06;
    const sheet = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); return g; };
    const px = (u, v) => [u * W, v * H];
    const dark = (g) => { const d = g.getImageData(0, 0, W, H).data; return (x, y) => d[4 * (y * W + x)] < 128; };
    const out = {};
    for (const t of [0, 0.5]) {
      T.setRigid(true); T.set(t); T.setJourney(0);
      const L = lie(0);
      let g = sheet(); stroke(g, px, L, [0.2, 0.5], [0.8, 0.5], h, '#000'); let at = dark(g);
      out['round' + t] = [0.3, 0.5, 0.7].map((u) => { const x = Math.round(u * W); let n = 0; for (let y = 0; y < H; y++) if (at(x, y)) n++; return n / H * L.Lv(u, 0.5) / (2 * h); });
      g = sheet(); stroke(g, px, L, [0.5, 0.2], [0.5, 0.8], h, '#000'); at = dark(g);
      out['along' + t] = [0.3, 0.5, 0.7].map((v) => { const y = Math.round(v * H), lv = L.Lv(0.5, v); let n = 0; for (let x = 0; x < W; x++) if (at(x, y)) n++; return n / W * S * lv / Math.hypot(S * L.tau, lv) / (2 * h); });
    }
    // (2) the widths the lines are given: on the torus the loop's two halves together, and the amber edge's, against a line of the print; on the tile one edge's line against it
    const { tileLines, DU, HEXW } = T.pen, print = HEXW * S;
    const of = (lines, colour) => lines.find((l) => l[2] === colour)[1];   // a line: [points, half-width, colour]
    const torus = tileLines(0.001, 0, 0), tile = tileLines(0.001, 1, 1);
    out.given = { loopOnTorus: 2 * of(torus, '#0072B2') / print, amberOnTorus: 2 * of(torus, '#E69F00') / print, loopOnTile: of(tile, '#0072B2') / print, amberOnTile: of(tile, '#E69F00') / print };
    return out;
  });
  const near1 = (list, tol) => list.every((x) => Math.abs(x - 1) < tol), show = (list) => list.map((x) => x.toFixed(2)).join(' ');
  ok('pen: a stroke round the tube is as wide wherever the tube is longer or shorter', near1(pen.round0, 0.1) && near1(pen['round0.5'], 0.1), `${show(pen.round0)} | ${show(pen['round0.5'])} of the width asked`);
  ok('pen: and a stroke along the tube as wide as that', near1(pen.along0, 0.1) && near1(pen['along0.5'], 0.1), `${show(pen.along0)} | ${show(pen['along0.5'])}`);
  ok('widths: on the torus the loop\'s line and the amber edge\'s are as wide as the print\'s', near1(Object.values(pen.given), 0.15), JSON.stringify(Object.fromEntries(Object.entries(pen.given).map(([k, v]) => [k, +v.toFixed(2)]))));
  // (3) the picture itself: the torus at twist 0, seen from 45 degrees up. Down the middle runs the loop's line,
  // blue, seen at its true width. Up the middle is the far side: first the wall of the hole, where a line of the
  // print (green) runs along the tube, then the top, where the amber cut does; the eye sees both at 45 degrees,
  // which shows them 0.71 as wide. Measured in pixels and compared with each other, not with a scale.
  const seen = await p3.evaluate(() => {
    const T = window.__twist; T.setRigid(true); T.set(0); T.setJourney(0); Object.assign(T.view, { az: 0, el: 45, daz: 0, del: 0, zoom: 1.2 }); T.draw();
    const c = document.getElementById('torus'), k = document.createElement('canvas'); k.width = c.width; k.height = c.height;
    const g = k.getContext('2d'); g.drawImage(c, 0, 0);
    const W = c.width, H = c.height, d = g.getImageData(0, 0, W, H).data;
    const REF = { ground: [240, 249, 247], fill: [155, 208, 200], green: [47, 131, 119], blue: [0, 114, 178], purple: [122, 92, 199], amber: [230, 159, 0] };
    const hue = (r, gg, b) => { const s = r + gg + b || 1; return [r / s, gg / s, b / s]; }, REFH = Object.entries(REF).map(([n, q]) => [n, hue(...q)]);
    const what = (x, y) => { const i = 4 * (y * W + x), q = hue(d[i], d[i + 1], d[i + 2]); let best = '', far = 9; for (const [n, r] of REFH) { const e = Math.hypot(q[0] - r[0], q[1] - r[1], q[2] - r[2]); if (e < far) { far = e; best = n; } } return best; };
    const x0 = W >> 1, y0 = H >> 1;
    // the loop's line down the middle: its two ends, then its width a quarter and three quarters of the way along
    let top = -1, end = -1; for (let y = y0; y < H; y++) if (what(x0, y) === 'blue') { if (top < 0) top = y; end = y; }
    const across = (y) => { let a = x0, b = x0; while (a > 0 && what(a - 1, y) === 'blue') a--; while (b < W - 1 && what(b + 1, y) === 'blue') b++; return b - a + 1; };
    const blue = [across(Math.round(top + 0.25 * (end - top))), across(Math.round(top + 0.75 * (end - top)))];
    // up the middle: the first run of green and the first of amber
    const run = (name) => { let n = 0; for (let y = y0; y >= 0; y--) { if (what(x0, y) === name) n++; else if (n) break; } return n; };
    Object.assign(T.view, { az: 0, el: 56, daz: 0, del: 0, zoom: 1 }); T.draw();
    return { blue, green: run('green'), amber: run('amber'), long: end - top };
  });
  const bl = (seen.blue[0] + seen.blue[1]) / 2;
  ok('donut: the loop\'s line is as wide near the hole as on the outside', seen.long > 100 && Math.abs(seen.blue[0] - seen.blue[1]) <= Math.max(2, 0.15 * bl), `${seen.blue.join(' and ')} px, over ${seen.long} px of it`);
  ok('donut: a line of the print is as wide as the loop\'s line', seen.green > 3 && Math.abs(seen.green / 0.707 / bl - 1) < 0.3, `green ${seen.green} px seen at 45 degrees, so ${(seen.green / 0.707).toFixed(1)}; blue ${bl}`);
  ok('donut: and so is the amber edge\'s', seen.amber > 3 && Math.abs(seen.amber / 0.707 / bl - 1) < 0.3, `amber ${seen.amber} px seen at 45 degrees, so ${(seen.amber / 0.707).toFixed(1)}; blue ${bl}`);

  // (4) where the print sits: at twist 0 the amber cut runs along the very top of the torus. From straight above,
  // up the middle and down the middle, the amber line is then half way between the hole's edge and the outer edge
  // (it used to run an eighth of a turn down the outside, at 0.85 of the way).
  const top = await p3.evaluate(() => {
    const T = window.__twist; T.setRigid(true); T.set(0); T.setJourney(0); Object.assign(T.view, { az: 0, el: 90, daz: 0, del: 0, zoom: 1 }); T.draw();
    const c = document.getElementById('torus'), k = document.createElement('canvas'); k.width = c.width; k.height = c.height;
    const g = k.getContext('2d'); g.drawImage(c, 0, 0);
    const W = c.width, H = c.height, d = g.getImageData(0, 0, W, H).data, x0 = W >> 1;
    const px = (y) => { const i = 4 * (y * W + x0); return [d[i], d[i + 1], d[i + 2]]; };
    const white = (q) => q[0] > 250 && q[1] > 250 && q[2] > 250, amber = (q) => q[0] > 150 && q[2] < 90 && q[0] - q[2] > 110;
    // up the middle from the page's centre: the hole (white), the far side of the torus, white again
    let y = H >> 1; while (y > 0 && white(px(y))) y--; const inner = y; let a0 = -1, a1 = -1;
    while (y > 0 && !white(px(y))) { if (amber(px(y))) { if (a0 < 0) a0 = y; a1 = y; } y--; }
    const outer = y + 1;
    Object.assign(T.view, { az: 0, el: 56, daz: 0, del: 0, zoom: 1 }); T.draw();
    return { inner, outer, amber: (a0 + a1) / 2, at: (inner - (a0 + a1) / 2) / (inner - outer) };
  });
  ok('donut: at twist 0 the amber cut runs along the very top', Math.abs(top.at - 0.5) < 0.03, `${top.at.toFixed(3)} of the way from the hole to the outside`);
  await p3.close();
}

// --- the page is bare: no checkbox, no words under the sliders; the sliders' marks are pictures that can be pressed
{
  const p5 = await b.newPage({ viewport: { width: 1200, height: 960 } });
  p5.on('pageerror', (e) => errs.push(String(e)));
  await p5.goto(url); await p5.waitForTimeout(300);
  const bare = await p5.evaluate(() => ({
    checkbox: document.querySelectorAll('input[type=checkbox]').length, legend: document.querySelectorAll('p').length,
    after: [...document.querySelector('main').children].pop().className,
    ticks: [...document.querySelectorAll('.tick')].map((e) => [e.dataset.for, e.dataset.at, !!e.querySelector('svg'), e.textContent.trim(), e.getAttribute('aria-label')]),
    fixed: window.__twist.rigid,
  }));
  ok('no checkbox and no text under the sliders', bare.checkbox === 0 && bare.legend === 0 && /^ctl( nofilm)?$/.test(bare.after), JSON.stringify([bare.checkbox, bare.legend, bare.after]));
  const outs = await p5.evaluate(() => [...document.querySelectorAll('.ctl')].map((c) => c.querySelectorAll('output').length));
  ok('no number beside the twist or the wiggle (the unfolding keeps its word)', outs.join() === '0,1,0', outs.join());
  ok('the pattern is fixed on the torus', bare.fixed === true);
  ok('eight marks, each a picture with no words on it and a name for a screen reader', bare.ticks.length === 8 && bare.ticks.every((q) => q[2] && q[3] === '' && q[4]), bare.ticks.map((q) => q[0] + '=' + q[1]).join(' '));
  const lit = () => p5.evaluate(() => [...document.querySelectorAll('.tick.on')].map((e) => e.dataset.for + '=' + e.dataset.at).join(' '));
  ok('at the start the marks at 0 are lit', (await lit()) === 't=0 j=0 w=0', await lit());
  await p5.click('.tick[data-for=t][data-at="0.5"]'); await p5.waitForTimeout(60);
  ok('pressing the hexagon puts the twist at exactly 1/2', (await p5.evaluate(() => window.__twist.t)) === 0.5 && (await p5.inputValue('#t')) === '0.5' && (await lit()) === 't=0.5 j=0 w=0', await lit());
  await p5.click('.tick[data-for=j][data-at="1"]'); await p5.waitForTimeout(60);
  ok('pressing the tile unrolls it, and the button turns to reverse', (await p5.evaluate(() => window.__twist.j)) === 1 && (await p5.evaluate(() => document.getElementById('jplay').dataset.state)) === 'back');
  await p5.click('#play'); await p5.waitForTimeout(150); await p5.click('.tick[data-for=t][data-at="0"]'); await p5.waitForTimeout(250);
  ok('pressing a mark stops Play', (await p5.evaluate(() => window.__twist.twistPlay.running)) === false && (await p5.evaluate(() => window.__twist.t)) === 0);
  await p5.evaluate(() => window.__twist.set(0.3)); await p5.waitForTimeout(40);
  ok('between marks none of the twist\'s is lit', (await lit()) === 'j=1 w=0', await lit());
  // --- a slight catch at twist 1/2, the hexagonal lattice
  const tw = () => p5.evaluate(() => window.__twist.t);
  // (a) two fingers on the trackpad, slowly through it: it holds at exactly 1/2 for a moment, and lets go
  {
    await p5.evaluate(() => { window.__twist.setJourney(0); window.__twist.set(0.45); });
    const q = await (await p5.$('#t')).boundingBox(); await p5.mouse.move(q.x + q.width / 2, q.y + q.height / 2); await p5.waitForTimeout(260);
    const R = await p5.evaluate(() => (new WheelEvent('wheel').webkitDirectionInvertedFromDevice === false ? 1 : -1));
    const path = [];
    for (let i = 0; i < 17; i++) { await p5.mouse.wheel(R * 5, 0); await p5.waitForTimeout(45); path.push(await tw()); }
    const asked = 0.45 + 17 * 5 / (q.width - 16), held = path.filter((x) => x === 0.5).length;
    const rising = path.every((x, i) => i === 0 || x >= path[i - 1]);
    ok('catch: a slow swipe through 1/2 holds at exactly 1/2', held >= 2 && rising, path.map((x) => x.toFixed(3)).join(' '));
    ok('catch: and lets go, back to what the fingers ask', Math.abs(path[16] - asked) < 0.002 && path[16] > 0.54, `${path[16].toFixed(4)} for ${asked.toFixed(4)}`);
    await p5.waitForTimeout(260);
    // a swipe that ends inside it rests on 1/2
    await p5.evaluate(() => window.__twist.set(0.47)); await p5.waitForTimeout(260);
    await p5.mouse.wheel(R * 20, 0); await p5.waitForTimeout(80);
    ok('catch: a swipe that ends near 1/2 rests on it, and the hexagon lights', (await tw()) === 0.5 && (await lit()).includes('t=0.5'), String(await tw()));
    // (b) the mouse on the slider: 4 px past the middle is 1/2, knob and all; 40 px past is where the mouse is
    await p5.waitForTimeout(260); await p5.evaluate(() => window.__twist.set(0.2));
    await p5.mouse.click(q.x + q.width / 2 + 4, q.y + q.height / 2); await p5.waitForTimeout(60);
    ok('catch: the mouse 4 px from the middle of the slider gives exactly 1/2, the knob on the mark', (await tw()) === 0.5 && (await p5.inputValue('#t')) === '0.5', `${await tw()} ${await p5.inputValue('#t')}`);
    await p5.mouse.click(q.x + q.width / 2 + 40, q.y + q.height / 2); await p5.waitForTimeout(60);
    const far = await tw();
    ok('catch: 40 px from the middle is not caught', Math.abs(far - (0.5 + 40 / (q.width - 16))) < 0.012, far.toFixed(4));
    // (b2) a real drag, the mouse held down and moved 4 px at a time across the middle: the twist holds at exactly
    // 1/2 for about 10 px to each side, the knob with it, and is where the mouse is again 40 px on. The same on a
    // slider less than half as long, where a catch counted in twist instead of pixels would be under 3 px.
    for (const wide of [1200, 390]) {
      const p6 = await b.newPage({ viewport: { width: wide, height: 900 } });
      await p6.goto(url); await p6.waitForTimeout(300);
      await p6.evaluate(() => document.getElementById('t').scrollIntoView({ block: 'center' }));
      const s6 = await (await p6.$('#t')).boundingBox(), cx = s6.x + s6.width / 2, cy = s6.y + s6.height / 2;
      await p6.mouse.move(cx - 60, cy); await p6.mouse.down();
      const drag = [];
      for (let dx = -40; dx <= 40; dx += 4) { await p6.mouse.move(cx + dx, cy); await p6.waitForTimeout(20); drag.push([dx, ...(await p6.evaluate(() => [window.__twist.t, document.getElementById('t').value]))]); }
      await p6.mouse.up();
      const at = drag.filter((d) => d[1] === 0.5), last = drag[drag.length - 1][1];
      ok(`catch: dragged across the middle of a ${Math.round(s6.width)} px slider, it holds at exactly 1/2 and lets go`,
        at.length >= 4 && at.length <= 7 && at.every((d) => d[2] === '0.5' && Math.abs(d[0]) <= 12) && drag.every((d, i) => i === 0 || d[1] >= drag[i - 1][1]) && last > 0.5 + 30 / s6.width,
        `held for the mouse at ${at.map((d) => d[0]).join(', ')} px; then ${last.toFixed(3)}`);
      await p6.close();
    }
    // (c) the arrow keys step through 1/2 and are not held there
    await p5.evaluate(() => window.__twist.set(0.49)); await p5.focus('#t');
    const keys = []; for (let i = 0; i < 4; i++) { await p5.keyboard.press('ArrowRight'); await p5.waitForTimeout(40); keys.push(await tw()); }
    ok('catch: the arrow keys step onto 1/2 and past it', Math.abs(keys[1] - 0.5) < 1e-9 && Math.abs(keys[3] - 0.51) < 1e-9, keys.map((x) => x.toFixed(3)).join(' '));
    // (d) Play runs through 1/2 without stopping on it
    await p5.evaluate(() => window.__twist.set(0.47)); await p5.click('#play');
    const seenAt = []; for (let i = 0; i < 12; i++) { await p5.waitForTimeout(35); seenAt.push(await tw()); }
    await p5.click('#play');
    ok('catch: Play passes 1/2 without a halt', seenAt[11] > 0.53 && seenAt.filter((x) => x === 0.5).length === 0, seenAt.map((x) => x.toFixed(3)).join(' '));
  }
  // --- the wiggle: the amber cut strays from the straight line; the print and the surface stay as they are
  {
    const wv = () => p5.evaluate(() => window.__twist.w);
    await p5.evaluate(() => { const T = window.__twist; T.set(0.3); T.setJourney(0); T.setWiggle(0); });
    ok('wiggle: a third slider, named, with its Play and reset', (await p5.textContent('label[for=w]')) === 'Wiggle' && (await p5.$('#wplay')) !== null && (await p5.$('#wreset')) !== null);
    // its marks: the wavy one puts it at the end, the straight one at none
    await p5.click('.tick[data-for=w][data-at="1"]'); await p5.waitForTimeout(60);
    ok('wiggle: the wavy mark puts it at full, and the button turns to reverse', (await wv()) === 1 && (await p5.evaluate(() => document.getElementById('wplay').dataset.state)) === 'back');
    await p5.click('.tick[data-for=w][data-at="0"]'); await p5.waitForTimeout(60);
    ok('wiggle: the straight mark puts it at none', (await wv()) === 0);
    // Play: once to the end, then the button plays it back
    await p5.evaluate(() => window.__twist.setWiggle(0.8)); await p5.click('#wplay');
    const done = async () => (await p5.evaluate(() => document.getElementById('wplay').dataset.state)) !== 'pause';
    let waited = 0; while (!(await done()) && waited < 3000) { await p5.waitForTimeout(50); waited += 50; }
    ok('wiggle: Play runs to the end and stops, the button turned to reverse', (await wv()) === 1 && (await p5.evaluate(() => document.getElementById('wplay').dataset.state)) === 'back', `${await wv()} after ${waited} ms`);
    await p5.click('#wreset'); await p5.waitForTimeout(60);
    ok('wiggle: reset puts it back to none, playing forward', (await wv()) === 0 && (await p5.evaluate(() => document.getElementById('wplay').dataset.state)) === 'play');
    // two fingers on the trackpad over its row
    const qw = await (await p5.$('#w')).boundingBox(); await p5.mouse.move(qw.x + qw.width / 2, qw.y + qw.height / 2); await p5.waitForTimeout(260);
    const Rw = await p5.evaluate(() => (new WheelEvent('wheel').webkitDirectionInvertedFromDevice === false ? 1 : -1));
    await p5.mouse.wheel(Rw * 200, 0); await p5.waitForTimeout(80);
    ok('wiggle: two fingers sliding sideways over its row move it', Math.abs((await wv()) - 200 / (qw.width - 16)) < 0.01 && (await p5.evaluate(() => window.__twist.t)) === 0.3, String(await wv()));
    // the address carries it
    await p5.evaluate(() => window.__twist.setWiggle(0.5)); await p5.waitForTimeout(450);
    ok('wiggle: the address carries it', /[#&]w=0\.5(&|$)/.test(await p5.evaluate(() => location.hash)), await p5.evaluate(() => location.hash));
    // The tile: at full wiggle its amber edge has left the straight line, by a tenth of the loop a quarter of the way
    // up, and the plane's tile and the unrolled tile have it in the same place. Read just inside the edge.
    const p7 = await b.newPage({ viewport: { width: 1200, height: 1040 }, deviceScaleFactor: 2 });
    p7.on('pageerror', (e) => errs.push(String(e)));
    await p7.goto(url); await p7.waitForTimeout(300);
    const edge = (w, at) => p7.evaluate(({ w, at }) => {
      const T = window.__twist, HT = Math.sqrt(3) / 2, DU = 0.014, t = 0.3;
      T.setRigid(true); T.set(t); T.setWiggle(w); T.setJourney(1); Object.assign(T.view, { az: 0, el: 56, daz: 0, del: 0, zoom: 1 }); T.draw();
      const px = (id) => {
        const c = document.getElementById(id), k = document.createElement('canvas'); k.width = c.width; k.height = c.height;
        const g = k.getContext('2d'); g.drawImage(c, 0, 0);
        const sc = Math.min(c.width, c.height) / (2 * 1.95);
        return at.map(([u, v]) => { const x = u + DU / 2 + t * v, y = HT * v, q = g.getImageData(Math.round(c.width / 2 + (x - 0.75) * sc), Math.round(c.height / 2 - (y - HT / 2) * sc), 1, 1).data; return q[0] > 150 && q[0] - q[2] > 70 ? 'amber' : 'other'; });
      };
      return { plane: px('plane'), tile: px('torus'), wig: [0.25, 0.75].map((v) => T.wig(v)) };
    }, { w, at });
    const straight = await edge(0, [[0, 0.25], [-0.1, 0.25], [0, 0.75], [0.1, 0.75]]);
    const wavy = await edge(1, [[0, 0.25], [-0.1, 0.25], [0, 0.75], [0.1, 0.75]]);
    ok('wiggle: none, and the edge is on the straight line in both panes', straight.plane.join() === 'amber,other,amber,other' && straight.tile.join() === straight.plane.join(), `${straight.plane.join(' ')} | ${straight.tile.join(' ')}`);
    ok('wiggle: full, and the edge is a tenth of the loop off it, one way and then the other, the same in both panes',
      wavy.plane.join() === 'other,amber,other,amber' && wavy.tile.join() === wavy.plane.join() && Math.abs(wavy.wig[0] + 0.1) < 1e-9 && Math.abs(wavy.wig[1] - 0.1) < 1e-9, `${wavy.plane.join(' ')} | ${wavy.tile.join(' ')}`);
    // The torus itself, from straight above at twist 0: on its right side the cut has gone out from the top, on its
    // left side in, by the same amount (0.5 is the top; with no wiggle it is 0.5 on every side).
    const where = (w) => p7.evaluate((w) => {
      const T = window.__twist; T.setRigid(true); T.set(0); T.setJourney(0); T.setWiggle(w); Object.assign(T.view, { az: 0, el: 90, daz: 0, del: 0, zoom: 1 }); T.draw();
      const c = document.getElementById('torus'), k = document.createElement('canvas'); k.width = c.width; k.height = c.height;
      const g = k.getContext('2d'); g.drawImage(c, 0, 0);
      const W = c.width, H = c.height, d = g.getImageData(0, 0, W, H).data;
      const at = (x, y) => { const i = 4 * (y * W + x); return [d[i], d[i + 1], d[i + 2]]; };
      const white = (q) => q[0] > 250 && q[1] > 250 && q[2] > 250, amber = (q) => q[0] > 150 && q[2] < 90 && q[0] - q[2] > 110;
      // the torus's middle on the screen: half way between the hole's two edges along the middle row and column
      const span = (dx, dy) => { let x = W >> 1, y = H >> 1; while (x > 0 && x < W - 1 && y > 0 && y < H - 1 && white(at(x, y))) { x += dx; y += dy; } return [x, y]; };
      const cx = Math.round((span(1, 0)[0] + span(-1, 0)[0]) / 2), cy = Math.round((span(0, 1)[1] + span(0, -1)[1]) / 2);
      const along = (dx, dy) => {   // from the middle outward: the hole's edge, the amber line, the outer edge
        let x = cx, y = cy, n = 0; while (white(at(x, y))) { x += dx; y += dy; n++; }
        const inner = n; let a0 = -1, a1 = -1;
        while (x > 0 && x < W - 1 && y > 0 && y < H - 1 && !white(at(x, y))) { if (amber(at(x, y))) { if (a0 < 0) a0 = n; a1 = n; } x += dx; y += dy; n++; }
        return ((a0 + a1) / 2 - inner) / (n - inner);
      };
      const out = { right: along(1, 0), left: along(-1, 0) };
      Object.assign(T.view, { az: 0, el: 56, daz: 0, del: 0, zoom: 1 }); T.setWiggle(0); T.draw();
      return out;
    }, w);
    const flat0 = await where(0), flat1 = await where(1);
    ok('wiggle: none, and the cut is on top of the torus on both sides', Math.abs(flat0.right - 0.5) < 0.03 && Math.abs(flat0.left - 0.5) < 0.03, `${flat0.right.toFixed(3)} ${flat0.left.toFixed(3)}`);
    ok('wiggle: full, and on the torus the cut has gone out on one side and in on the other', Math.abs(flat1.right - 0.79) < 0.04 && Math.abs(flat1.left - 0.21) < 0.04, `${flat1.right.toFixed(3)} ${flat1.left.toFixed(3)}`);
    await p7.close();
    await p5.evaluate(() => { const T = window.__twist; T.setWiggle(0); T.setJourney(0); T.set(0); });
  }
  // a link that opens wavy
  await p5.goto(url + '#t=0.3&w=0.5'); await p5.reload(); await p5.waitForTimeout(300);
  ok('wiggle: a link with w=0.5 opens with the cut half as wavy', (await p5.evaluate(() => window.__twist.w)) === 0.5 && (await p5.inputValue('#w')) === '0.5');
  // the print that leans with the lattice is no longer offered, but a link can still ask for it
  await p5.goto(url + '#r=0&t=0.3'); await p5.reload(); await p5.waitForTimeout(300);
  ok('a link with r=0 still gives the leaning print', (await p5.evaluate(() => window.__twist.rigid)) === false);
  await p5.close();
}

// --- the film (#film=1): the page playing itself on a square stage, for a video
{
  const f = await b.newPage({ viewport: { width: 720, height: 720 } });
  f.on('pageerror', (e) => errs.push(String(e))); f.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await f.goto(url + '#film=1'); await f.waitForTimeout(1800);   // (its first second is still)
  const info = await f.evaluate(() => ({ film: document.documentElement.classList.contains('film'), length: window.__twist.film.length, playing: window.__twist.film.playing, acts: window.__twist.film.acts, hash: location.hash, moved: window.__twist.t !== 0 || window.__twist.j !== 0 }));
  ok('film: the page is in film mode and plays by itself', info.film && info.playing && info.moved, JSON.stringify([info.film, info.playing, info.moved]));
  ok('film: the address still asks for the film', info.hash === '#film=1', info.hash);
  // a press anywhere holds it, the next lets it go on
  await f.mouse.click(300, 300);
  const held = await f.evaluate(() => { const T = window.__twist; return [T.film.playing, T.t, T.j]; });
  await f.waitForTimeout(250);
  const still = await f.evaluate(() => { const T = window.__twist; return [T.film.playing, T.t, T.j]; });
  ok('film: a press holds it where it is', held[0] === false && JSON.stringify(held) === JSON.stringify(still), JSON.stringify([held, still]));
  await f.mouse.click(300, 300);
  ok('film: the next press lets it go on', await f.evaluate(() => window.__twist.film.playing));
  const F = (sec) => f.evaluate((sec) => {
    const T = window.__twist; T.film.at(sec);
    return { t: T.t, j: T.j, zoom: T.view.zoom, h1: document.querySelector('h1').textContent, on: [...document.querySelectorAll('.tick.on')].map((x) => x.dataset.for + x.dataset.at).join(' '), tv: +document.getElementById('t').value, jv: +document.getElementById('j').value };
  }, sec);
  ok('film: its length is a whole number of frames at 30 a second', Math.abs(info.length * 30 - Math.round(info.length * 30)) < 1e-6 && info.length > 12 && info.length < 40, String(info.length));
  ok('film: every act begins on a whole frame', info.acts.every((a) => Math.abs(a[0] * 30 - Math.round(a[0] * 30)) < 1e-6));
  const a0 = await F(0);
  ok('film: it begins at twist 0 on the closed torus, under the title', a0.t === 0 && a0.j === 0 && a0.h1 === 'The twist of o' && a0.zoom === 1 && ['t0', 'j0'].every((x) => a0.on.split(' ').includes(x)), JSON.stringify(a0));
  // the picture depends on the second alone
  const toHalf = info.acts.find((a) => a[1] === 't' && a[2] === 0.5), s1 = toHalf[0] + 1.1;
  const x1 = await F(s1); await F(3.7); await F(info.length - 0.4); const x2 = await F(s1);
  ok('film: the same second gives the same picture, whatever came before', JSON.stringify(x1) === JSON.stringify(x2) && x1.t > 0 && x1.t < 0.5 && x1.j === 0, JSON.stringify(x1));
  // what it shows: the tile at twist 0, the twist to 1/2, the tile again, the twist to 1, and home
  const after = (i) => info.acts[i + 1] ? info.acts[i + 1][0] : info.length;   // when act i has ended
  const tiles = []; let seenT = [];
  for (let i = 0; i < info.acts.length; i++) {
    const [, what, to] = info.acts[i];
    if (what === 'j' && to === 1) { const x = await F(after(i)); tiles.push(x); }
    if (what === 't') { const x = await F(after(i)); seenT.push([to, x]); }
  }
  ok('film: the torus is unrolled into the tile twice: at twist 0 and at twist 1/2', tiles.length === 2 && tiles[0].t === 0 && tiles[1].t === 0.5 && tiles.every((x) => x.j === 1 && x.zoom === 1 && /j1/.test(x.on)), JSON.stringify(tiles.map((x) => [x.t, x.j, x.zoom, x.on])));
  ok('film: the twist goes to 1/2, to 1 and back to 0, exactly, and the marks light up', seenT.map((x) => x[0]).join() === '0.5,1,0' && seenT.every(([to, x]) => x.t === to && x.j === 0 && x.on.includes('t' + to) && x.tv === to), JSON.stringify(seenT.map(([to, x]) => [to, x.t, x.on])));
  const tube = await F(info.acts.find((a) => a[1] === 'j' && a[2] === 0.5)[0] + 2.0);
  ok('film: at the tube the eye has come closer', tube.j === 0.5 && tube.zoom > 1.4 && tube.zoom < 2 && /j0.5/.test(tube.on), JSON.stringify(tube));
  ok('film: the captions name the loop, the line and the twist', /loop/.test((await F(info.acts[1][0] + 0.1)).h1) && /line/.test((await F(info.acts[3][0] + 0.1)).h1) && /^Twist: /.test(x1.h1) && /hexagonal/.test(tiles[1].h1), tiles[1].h1);
  // frame by frame, all of it: nothing jumps, and the end runs into the beginning
  const steps = await f.evaluate(() => {
    const T = window.__twist, n = Math.round(T.film.length * 30); let dt = 0, dj = 0, dz = 0, p = null, first = null, last = null;
    for (let i = 0; i <= n; i++) { T.film.at(i / 30); const c = [T.t, T.j, T.view.zoom]; if (i === 0) first = c; if (i === n - 1) last = c; if (p) { dt = Math.max(dt, Math.abs(c[0] - p[0])); dj = Math.max(dj, Math.abs(c[1] - p[1])); dz = Math.max(dz, Math.abs(c[2] - p[2])); } p = c; }
    return { n, dt, dj, dz, first, last, wrap: p };
  });
  ok('film: from one frame to the next the twist, the unfolding and the eye move a little at most', steps.dt < 0.03 && steps.dj < 0.02 && steps.dz < 0.08, JSON.stringify([steps.dt, steps.dj, steps.dz]));
  ok('film: its last frame is a step short of its first, so it loops', JSON.stringify(steps.wrap) === JSON.stringify(steps.first) && steps.last[0] < 0.01 && steps.last[1] === 0, JSON.stringify([steps.first, steps.last, steps.wrap]));
  // the stage: a square that fits the window, with two equal panes and only the two sliders' rows
  const stage = async (page) => page.evaluate(() => {
    const r = (e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map((x) => Math.round(x * 10) / 10); };
    const shown = (q) => [...document.querySelectorAll(q)].filter((e) => getComputedStyle(e).display !== 'none' && e.getClientRects().length).length;
    const rows = [...document.querySelectorAll('.ctl')].filter((e) => getComputedStyle(e).display !== 'none');
    return { main: r(document.querySelector('main')), plane: r(document.getElementById('plane')), torus: r(document.getElementById('torus')), rows: rows.length, lowest: Math.max(...rows.map((e) => e.getBoundingClientRect().bottom)), buttons: shown('.play, .reset, .home, .ctl output'), over: [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight], w: innerWidth, h: innerHeight };
  });
  let st0 = await stage(f);
  ok('film: the stage is the whole 720 px window, a square', st0.main.join() === '0,0,720,720' && st0.over[0] <= 0 && st0.over[1] <= 0, JSON.stringify(st0.main) + ' ' + st0.over);
  ok('film: two panes of one size, the two sliders within the stage, no buttons', st0.plane[2] === st0.torus[2] && st0.plane[3] === st0.torus[3] && st0.plane[3] > st0.plane[2] && st0.rows === 2 && st0.lowest <= 720 && st0.buttons === 0, JSON.stringify(st0));
  for (const [w, h] of [[390, 844], [1280, 720], [1080, 1080]]) {
    await f.setViewportSize({ width: w, height: h }); await f.waitForTimeout(150);
    const z = await stage(f), side = Math.min(w, h);
    ok(`film: in a ${w} by ${h} window the stage is the largest square, in the middle`, Math.abs(z.main[2] - side) < 0.6 && Math.abs(z.main[3] - side) < 0.6 && Math.abs(z.main[0] - (w - side) / 2) < 1 && Math.abs(z.main[1] - (h - side) / 2) < 1 && z.over[0] <= 0 && z.over[1] <= 0 && z.lowest <= z.main[1] + side + 0.5, JSON.stringify(z.main) + ' ' + z.over);
  }
  // an address without the film gives the page back
  await f.setViewportSize({ width: 1200, height: 960 });
  await f.evaluate(() => { location.hash = '#t=0.3'; }); await f.waitForTimeout(700);
  ok('film: an address without it gives the page back', await f.evaluate(() => !document.documentElement.classList.contains('film') && !window.__twist.film && window.__twist.t === 0.3 && window.__twist.pen.DU === 0.014));
  // the film without its captions; and the page saved as the film (data-film on its html), no address needed
  await f.goto('about:blank'); await f.goto(url + '#film=2'); await f.waitForTimeout(400);
  const bare = [await F(0), await F(s1), await F(tiles.length ? after(info.acts.findIndex((a) => a[1] === 'j' && a[2] === 1)) : 5)];
  ok('film 2: no captions, the title stays', bare.every((x) => x.h1 === 'The twist of o') && bare[1].t === x1.t, JSON.stringify(bare.map((x) => x.h1)));
  await f.close();
  const cx = await b.newContext({ viewport: { width: 720, height: 720 } });
  await cx.addInitScript(() => { new MutationObserver((_, o) => { if (document.documentElement) { document.documentElement.dataset.film = '1'; o.disconnect(); } }).observe(document, { childList: true }); });
  const g = await cx.newPage(); g.on('pageerror', (e) => errs.push(String(e)));
  await g.goto(url); await g.waitForTimeout(500);
  ok('film: the page saved with data-film plays the film at its plain address', await g.evaluate(() => document.documentElement.classList.contains('film') && window.__twist.film.playing && location.hash === ''));
  await cx.close();
  ok('the page itself has no film in it', await pg.evaluate(() => !document.documentElement.classList.contains('film') && !window.__twist.film && window.__twist.pen.DU === 0.014));
}

// --- nothing wider than the screen, at four widths
for (const w of [320, 390, 768, 1200]) {
  const p2 = await b.newPage({ viewport: { width: w, height: 800 } });
  await p2.goto(url + '#t=0.3&j=0.6'); await p2.waitForTimeout(200);
  const over = await p2.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  ok(`no sideways overflow at ${w} px`, over === 0, String(over));
  await p2.close();
}
ok('WebGL is there', await pg.evaluate(() => !!document.getElementById('torus').getContext('webgl')));
// a link to the page unfolds into a card with a picture (the poster is docs/the-twist-of-o.png, from tools/video/poster.mjs)
{
  const card = await pg.evaluate(() => { const m = (q) => (document.querySelector(q) || {}).content || ''; return { d: m('meta[name="description"]'), t: m('meta[property="og:title"]'), i: m('meta[property="og:image"]'), c: m('meta[name="twitter:card"]') }; });
  ok('link card: a description, a title, a picture and its kind are declared', card.d.length > 60 && card.t === 'The twist of o' && /^https:\/\/.+\/the-twist-of-o\.png$/.test(card.i) && card.c === 'summary_large_image', JSON.stringify(card));
}

console.log(fails ? `${fails} FAILED` : 'all passed', errs);
await b.close();
process.exit(fails || errs.length ? 1 : 0);
