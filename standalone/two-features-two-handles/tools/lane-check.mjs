// lane-check.mjs — the strip to scroll by, and the faint word in it, in a real Chrome.
// His asks of Thu 3 Dec 2026: "For scrolling on android, maybe there should be a faint, some kind of thing hinting to
// people that they can scroll. maybe slight vertical "scroll" text or something", and of that word in
// Fenchel–Nielsen's strip: "this should also be in "two features two handles" as well". This page had no strip: a
// finger had 25 px beside the pictures on a phone.
//
//   node tools/lane-check.mjs [--root <this folder>] [--live <url>] [--url <url>] [--shots <dir>]
// --live takes the page's address on spacesheep; there the page runs in the viewer's frame. --url takes any other
// address the page is served at (GitHub Pages). Needs The Folding's browser door and its PLAYWRIGHT_MJS /
// FOLDING_BROWSER settings, as tools/custom-check.mjs does.
//
// Prints one line a check (ok / FAIL); exits 1 if any failed or the page logged an error.

import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2), opt = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true;
const root = path.resolve(opt.root || path.join(path.dirname(new URL(import.meta.url).pathname), '..'));
const shots = opt.shots ? path.resolve(opt.shots) : null;
if (shots) fs.mkdirSync(shots, { recursive: true });
const { openBrowser } = await import(new URL('../../the-folding/tools/browser.mjs', import.meta.url));
const B = await openBrowser({ root });
const base = opt.live || opt.url || B.url('site/index.html');
let failed = 0, errors = 0, count = 0;
const ok = (c, what, extra = '') => { count++; if (!c) failed++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}${extra ? '  ' + extra : ''}`); };
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

try {
  // A browser session of its own for every page, as tools/custom-check.mjs has.
  const open = async (ctxOpts) => {
    const ctx = await B.browser.newContext(ctxOpts);
    const page = await ctx.newPage();
    const mine = (url) => !opt.live || /spacesheep\.app/.test(url || '');
    page.on('console', (msg) => { if (msg.type() === 'error' && mine(msg.location().url) && !/favicon/.test(msg.text() + ' ' + (msg.location().url || ''))) { errors++; console.log('CONSOLE ERROR', msg.text().slice(0, 200), msg.location().url || ''); } });
    page.on('pageerror', (e) => { errors++; console.log('PAGE ERROR', e.message.slice(0, 200)); });
    await page.goto(base, { waitUntil: 'load' });
    let T = page;
    if (opt.live) { for (let i = 0; i < 150 && T === page; i++) { const f = page.frames().find((fr) => /spacesheep\.app/.test(fr.url())); if (f) T = f; else await page.waitForTimeout(200); } }
    await T.waitForFunction(() => window.__handles && window.__handles.state().pattern);
    await page.waitForTimeout(900);
    return { ctx, page, T, close: () => ctx.close() };
  };
  const shot = async (page, name) => { if (shots) await page.screenshot({ path: path.join(shots, name + '.png') }); };
  /** Both pictures, their cards, and the word beside each, in the page's own coordinates. */
  const lane = (T) => T.evaluate(() => {
    const lum = (s) => { const v = s.match(/[\d.]+/g).slice(0, 3).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
    const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const ground = getComputedStyle(document.body).backgroundColor, vw = window.innerWidth;
    const box = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.right, r.top, r.bottom]; };
    const one = (cardId, picId) => {
      const card = document.getElementById(cardId), pic = document.getElementById(picId), h = card.querySelector('.lane-hint'), p = box(pic);
      const midY = Math.max(2, Math.min(window.innerHeight - 2, (p[2] + p[3]) / 2));
      const at = document.elementFromPoint(vw - 20, midY);
      const out = { card: box(card), pic: p, stripTakes: !!(at && at.tagName === 'CANVAS'), word: null };
      if (h) {
        const cs = getComputedStyle(h), w = box(h.firstElementChild);
        const shown = cs.display !== 'none' && cs.visibility !== 'hidden' && w[1] - w[0] > 0;
        const el = shown ? document.elementFromPoint(Math.min(vw - 1, (w[0] + w[1]) / 2), Math.max(1, Math.min(window.innerHeight - 1, (w[2] + w[3]) / 2))) : null;
        out.word = { shown, text: h.textContent.trim(), hidden: h.getAttribute('aria-hidden'), w, takes: !!(el && (h.contains(el) || el.tagName === 'CANVAS')), faint: contrast(cs.color, ground) };
      }
      return out;
    };
    const sub = document.getElementById('pat-sub'), ctrl = document.querySelector('.controls'), bar = document.querySelector('.ctrl-bar');
    return {
      vw, wide: document.documentElement.scrollWidth - vw, pattern: one('pane2', 'pattern'), surface: one('pane', 'view'),
      muted: contrast(getComputedStyle(sub).color, ground), controls: box(ctrl), bar: box(bar), fs: document.getElementById('fs2').getAttribute('aria-pressed'),
    };
  });
  /** The word stands in the strip beside its picture: midway across the strip, level with the picture's middle, set sideways, taking no touch. */
  const stands = (q, v) => {
    const h = v.word;
    if (!h || !h.shown) return false;
    const cx = (h.w[0] + h.w[1]) / 2, cy = (h.w[2] + h.w[3]) / 2;
    return h.text === 'scroll' && h.hidden === 'true' && h.w[0] >= v.pic[1] + 8 && h.w[1] <= q.vw - 8 && Math.abs(cx - (v.pic[1] + q.vw) / 2) <= 3 && Math.abs(cy - (v.pic[2] + v.pic[3]) / 2) <= 6
      && h.w[3] - h.w[2] > 2.5 * (h.w[1] - h.w[0]) && !h.takes;
  };
  const strip = (q, v) => Math.round(q.vw - v.pic[1]);
  const where = (q, v) => (v.word && v.word.shown ? `(the word x ${v.word.w[0].toFixed(0)} to ${v.word.w[1].toFixed(0)}, y ${v.word.w[2].toFixed(0)} to ${v.word.w[3].toFixed(0)}; the picture ends at x ${v.pic[1].toFixed(0)} of ${q.vw}, y ${v.pic[2].toFixed(0)} to ${v.pic[3].toFixed(0)})` : '(no word shown)');

  // ---- a phone
  {
    const { page, T, close } = await open(phone);
    await T.locator('#pattern').scrollIntoViewIfNeeded(); await page.waitForTimeout(250);
    let q = await lane(T);
    ok(strip(q, q.pattern) >= 58 && strip(q, q.pattern) <= 70 && !q.pattern.stripTakes, 'a phone: the strip to scroll by, right of the pattern, is 60 px wide, and no canvas takes a touch there', `(${strip(q, q.pattern)} px)`);
    ok(stands(q, q.pattern), 'a phone: a word, "scroll", stands sideways in the strip beside the pattern, midway across the strip and level with the picture\'s middle; it takes no touch', where(q, q.pattern));
    ok(q.pattern.word && q.pattern.word.faint >= 3 && q.pattern.word.faint <= 0.75 * q.muted, 'a phone: the word is faint, and can be read: fainter than the line at the card\'s head, and 3 to 1 against the ground or better', q.pattern.word ? `(${q.pattern.word.faint.toFixed(2)} to 1; the card\'s head ${q.muted.toFixed(2)} to 1)` : '');
    // (the cards, the controls and the row of symbols keep the page's width: only the pictures give way)
    ok(Math.abs(q.pattern.card[1] - q.controls[1]) <= 1 && Math.abs(q.surface.card[1] - q.controls[1]) <= 1 && Math.abs(q.bar[1] - q.controls[1]) <= 1 && q.vw - q.controls[1] <= 20 && q.wide <= 0, 'a phone: the two cards, the controls and the row of symbols end at one edge, the page\'s own, and nothing sticks out sideways', `(cards ${q.pattern.card[1].toFixed(0)} and ${q.surface.card[1].toFixed(0)}, controls ${q.controls[1].toFixed(0)}, symbols ${q.bar[1].toFixed(0)}, of ${q.vw})`);
    ok(Math.abs((q.pattern.pic[1] - q.pattern.pic[0]) - (q.vw - 60 - q.pattern.pic[0])) <= 1 && q.pattern.pic[1] - q.pattern.pic[0] >= 0.75 * q.vw, 'a phone: the pattern is as wide as the strip leaves it, three quarters of the screen or more', `(${(q.pattern.pic[1] - q.pattern.pic[0]).toFixed(0)} px of ${q.vw})`);
    await shot(page, 'lane-phone-pattern');
    await T.locator('#view').scrollIntoViewIfNeeded(); await page.waitForTimeout(250);
    q = await lane(T);
    ok(strip(q, q.surface) >= 58 && strip(q, q.surface) <= 70 && !q.surface.stripTakes && stands(q, q.surface), 'a phone: the surface has the same strip, and the word beside it', `(${strip(q, q.surface)} px) ${where(q, q.surface)}`);
    await shot(page, 'lane-phone-surface');
    // A finger drawn up the strip, on the word itself, scrolls the page; drawn up the picture it does not. What is
    // measured is where the picture stands on the screen, whichever document it is that scrolls (in a viewer's frame).
    {
      const cdp = await page.context().newCDPSession(page);
      const top = async () => (await T.locator('#pattern').boundingBox()).y;
      // (the pattern a little under the screen's top: the page has all its length below to go)
      await T.evaluate(() => { const r = document.getElementById('pane2').getBoundingClientRect(); window.scrollBy(0, r.top - 40); }); await page.waitForTimeout(300);
      const w = await T.locator('#pane2 .lane-hint > span').boundingBox(), p = await T.locator('#pattern').boundingBox();
      const y0 = await top();
      await cdp.send('Input.synthesizeScrollGesture', { x: w.x + w.width / 2, y: w.y + w.height / 2, yDistance: -150, gestureSourceType: 'touch', speed: 700 });
      await page.waitForTimeout(400);
      const y1 = await top();
      const p1 = await T.locator('#pattern').boundingBox();
      await cdp.send('Input.synthesizeScrollGesture', { x: p1.x + p1.width / 2, y: Math.max(170, p1.y + p1.height / 2), yDistance: -150, gestureSourceType: 'touch', speed: 700 });
      await page.waitForTimeout(400);
      const y2 = await top();
      ok(y0 - y1 >= 90 && Math.abs(y2 - y1) <= 2, 'a phone: a finger drawn up the strip, on the word itself, scrolls the page; drawn up the picture it does not', `(${(y0 - y1).toFixed(0)} px and ${Math.abs(y2 - y1).toFixed(0)} px, of 150; the picture ${p.width.toFixed(0)} px wide)`);
      await cdp.detach();
    }
    // the pattern at full screen has no strip and no word: there is nothing to scroll
    await T.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(200);
    await T.locator('#fs2').scrollIntoViewIfNeeded(); await T.locator('#fs2').tap(); await page.waitForTimeout(700);
    q = await lane(T);
    const full = q.fs === 'true';
    ok(full && !(q.pattern.word && q.pattern.word.shown) && strip(q, q.pattern) <= 24, 'a phone, the pattern at full screen: no strip and no word', `(${full ? 'full' : 'NOT full'}; ${strip(q, q.pattern)} px beside the picture)`);
    await shot(page, 'lane-phone-full');
    if (full) { await T.locator('#fs2').tap(); await page.waitForTimeout(700); }
    await T.locator('#pattern').scrollIntoViewIfNeeded(); await page.waitForTimeout(250);
    q = await lane(T);
    ok(q.fs !== 'true' && stands(q, q.pattern) && strip(q, q.pattern) >= 58, 'a phone: back from full screen the strip and its word are there again', `(${strip(q, q.pattern)} px)`);
    await close();
  }
  // ---- a phone, in the dark
  {
    const { page, T, close } = await open({ ...phone, colorScheme: 'dark' });
    await T.locator('#pattern').scrollIntoViewIfNeeded(); await page.waitForTimeout(250);
    const q = await lane(T);
    ok(stands(q, q.pattern) && q.pattern.word.faint >= 3 && q.pattern.word.faint <= 0.75 * q.muted, 'a phone in the dark: the word stands there, as faint against the dark ground', q.pattern.word ? `(${q.pattern.word.faint.toFixed(2)} to 1; the card\'s head ${q.muted.toFixed(2)} to 1)` : '');
    await shot(page, 'lane-phone-dark');
    await close();
  }
  // ---- a tablet held upright
  {
    const { page, T, close } = await open({ viewport: { width: 834, height: 1194 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await T.locator('#pattern').scrollIntoViewIfNeeded(); await page.waitForTimeout(250);
    const q = await lane(T);
    ok(strip(q, q.pattern) >= 58 && strip(q, q.pattern) <= 70 && !q.pattern.stripTakes && stands(q, q.pattern) && q.wide <= 0, 'a tablet held upright (834 px, a finger): the strip is there, and the word in it', `(${strip(q, q.pattern)} px) ${where(q, q.pattern)}`);
    await shot(page, 'lane-tablet');
    await close();
  }
  // ---- where a mouse is the pointer there is no strip and no word: the pictures are as wide as they were
  {
    const { page, T, close } = await open({ viewport: { width: 1280, height: 900 } });
    const q = await lane(T);
    const { T: N, close: closeN } = await open({ viewport: { width: 500, height: 800 } });
    const n = await lane(N);
    await closeN();
    const shown = (v) => !!(v.word && v.word.shown);
    ok(!shown(q.pattern) && !shown(q.surface) && Math.abs(q.pattern.card[1] - q.pattern.pic[1] - 13) <= 1 && !shown(n.pattern) && !shown(n.surface) && Math.abs(n.pattern.card[1] - n.pattern.pic[1] - 13) <= 1 && strip(n, n.pattern) <= 34,
      'under a mouse, on a wide screen and in a narrow window: no word, and each picture fills its card as before (a mouse has its wheel)', `(wide: ${(q.pattern.card[1] - q.pattern.pic[1]).toFixed(0)} px inside the card; narrow: ${(n.pattern.card[1] - n.pattern.pic[1]).toFixed(0)} px, ${strip(n, n.pattern)} px to the window\'s edge)`);
    await shot(page, 'lane-desktop');
    await close();
  }
} finally { await B.close(); }
console.log(`${count - failed} of ${count} checks passed${errors ? ', ' + errors + ' page errors' : ''}`);
process.exit(failed || errors ? 1 : 0);
