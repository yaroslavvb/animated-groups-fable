// gate-page.mjs — driving the page for the browser gate (tools/check.mjs) and the films (tools/film.mjs).
// Browser side only through Playwright; the measures are in gate-measures.mjs.
//
//   SEL                            every selector the gate uses (the pillows page's ids and classes, and #kf-panel's)
//   openPage(B, address, vp, o)    a new context + page at a viewport ({ name, width, height, scale, phone }); o.clock:
//                                  install Playwright's fake clock before the page loads (PLAY: the page's own time
//                                  is then driven frame by frame). Returns { ctx, page, F, errors, cdp, vp }
//   panesOf(P)                     where the two panes are: { box (their union, page css px), pat, surf (rects relative
//                                  to the box), patDisc ({ cx, cy, r } of the pattern's canvas, relative to the box) }
//   capture(P, geo, { scale })     ONE screenshot of both panes (CDP Page.captureScreenshot of their union box, PNG) ->
//                                  { png, img, pat, surf, scale }; scale: 'css' (one pixel a css px) or 'device'
//   readCards(P)                   the cards as the DOM shows them: key, active, texts, precise values (data-value),
//                                  sliders { label, value, min, max }, playing
//   sliderLoc(P, card, which)      the range input of card i: which 'L' | 'tw'
//   holdDown(P, loc) / setHeld(P, loc, v) / letGo(P, loc)
//                                  a drag as a person makes it: the mouse button held on the thumb (the page sees the
//                                  grab), the value set step by step with input events, then mouse up and change
//   pressStill(P, loc)             mouse down on the thumb and up, without moving (a press of a slider)
//   dragBy(P, loc, frac)           a real mouse drag of the thumb by frac of the track (12 moves)
//   park(P)                        the mouse off the page's controls, at (2, 2)
//   frames(P)                      two animation frames (real clock); P.clockOn: the fake clock run on by one frame
import fs from 'node:fs';
import path from 'node:path';
import { decodePng, crop } from './gate-measures.mjs';

export const SEL = {
  tabPlay: '[data-tab="play"]', tabTutorial: '[data-tab="tutorial"]', play: '#play', tutorial: '#tutorial',
  chips: 'button.chip[data-sig]', chipAttr: 'data-sig', field: '#sig-in',
  patternBox: '#pane2', surfaceBox: '#pane', patternPane: '#pat-wrap', surfacePane: '#surf-wrap', surfaceWait: '#surf-wait',
  patternCanvas: '#pat-wrap canvas', surfaceLabels: '#surf-wrap .labels',
  cards: '#cards .pq-card', cardKeyAttr: 'data-key', cardActiveAttr: 'data-active', cardHead: '.pq-card-head',
  cardRange: 'input[type="range"]', cardValue: '.pq-sval', cardSwatch: '.pq-swatch', cardsBox: '#cards', playBtn: 'button.pq-play',
  kfPanel: '#kf-panel', kfSlider: '#kf-panel input[data-k]', kfStyle: '#kf-panel [data-style]', kfPalette: '#kf-panel [data-palette]',
  kfLook: '#kf-panel [data-look]', kfReset: '#kf-reset', kfLines: '#kf-lines',
  tapTargets: 'button.chip[data-sig], .tab2, .pq-play, #kf-panel button, #kf-panel [data-style], #kf-panel [data-palette], #kf-panel [data-look], #kf-reset',
};
export const KERNEL_KEYS = ['alpha', 'omega', 'beta', 'mu'];
export const PRESETS = ['2222', '3333', '2223', '2345', '4444'];
/** the cards' colours, PQ|RS PR|QS PS|QR (decision 4) */
export const CARD_RGB = [[0, 114, 178], [213, 94, 0], [136, 46, 114]];

export const num = (text) => parseFloat(String(text).replace(/−/g, '-').replace(/[^0-9.+\-eE]/g, ' ').trim());

export async function openPage(B, address, vp, { clock = false, waitReady = 15000 } = {}) {
  const ctx = await B.browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.scale, isMobile: !!vp.phone, hasTouch: !!vp.phone });
  const errors = [];
  if (clock) await ctx.clock.install({ time: Date.parse('2026-11-29T12:00:00Z') });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { errors.push('page error: ' + String(e && e.message ? e.message : e)); if (process.env.GATE_DEBUG && e && e.stack) console.error('[gate] page error stack: ' + String(e.stack).split('\n').slice(0, 6).join(' / ')); });
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon/i.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(address, { waitUntil: 'load', timeout: 45000 });
  let F = page.mainFrame();
  for (let tries = 0; tries < 20; tries++) {
    let hit = null;
    for (const f of page.frames()) if (await f.locator(`${SEL.tabPlay}, ${SEL.cards}`).count().catch(() => 0)) { hit = f; break; }
    if (hit) { F = hit; break; }
    await page.waitForTimeout(250);
  }
  const t0 = Date.now();
  while (Date.now() - t0 < waitReady) {
    const ready = await F.evaluate((S) => {
      const cards = document.querySelectorAll(S.cards).length, wait = document.querySelector(S.surfaceWait);
      return cards >= 3 && (!wait || wait.hidden || getComputedStyle(wait).display === 'none' || getComputedStyle(wait).visibility === 'hidden');
    }, SEL).catch(() => false);
    if (ready) break;
    await page.waitForTimeout(200);
  }
  await page.waitForTimeout(700);
  const cdp = await ctx.newCDPSession(page);
  // The viewport's metrics on THIS session too (integrator, Sun 29 Nov 2026). Page.captureScreenshot with a clip
  // restores, after the picture, the device metrics of the session that asked for it; this session had none (Playwright
  // sets them from its own), so the first capture dropped the page's devicePixelRatio to 1 for good: every redraw after
  // it came out at half (desktop) or a third (phone) of the resolution, and a 'device' capture compared a page drawn at
  // 2x with one drawn at 1x (the false FAILs of 'lines' and 'look address'; dev/integrate/probe-dpr.mjs, probe-dpr2.mjs).
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: vp.scale, mobile: !!vp.phone });
  const P = { ctx, page, F, errors, cdp, vp, clockOn: false };
  await installSig(P);
  return P;
}

/** Two animation frames and then ms more (real clock), or (fake clock paused) the clock run on by frames x 16 ms. */
export async function frames(P, ms = 0) {
  if (P.clockOn) { await P.page.clock.runFor(16 * Math.max(1, Math.round(ms / 16) || 2)); return; }
  await P.F.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  if (ms) await P.page.waitForTimeout(ms);
}

/** The panes' places: their union box in page css px (what one capture takes), each pane relative to it. */
export async function panesOf(P) {
  const g = await P.F.evaluate((S) => {
    const r = (e) => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; };
    const pat = document.querySelector(S.patternPane), surf = document.querySelector(S.surfacePane);
    if (!pat || !surf) return null;
    const canv = [...pat.querySelectorAll('canvas')].map(r).filter((b) => b.w > 8 && b.h > 8).sort((a, b) => b.w * b.h - a.w * a.h)[0] || r(pat);
    return { pat: r(pat), surf: r(surf), canv, sx: window.scrollX, sy: window.scrollY, vw: window.innerWidth, vh: window.innerHeight };
  }, SEL);
  if (!g) return null;
  let ox = 0, oy = 0;                                   // a page inside a frame: the frame's own place
  if (P.F !== P.page.mainFrame()) {
    const fe = await P.F.frameElement(); const fb = await fe.boundingBox(); ox = fb.x; oy = fb.y;
  }
  const x0 = Math.floor(Math.min(g.pat.x, g.surf.x) + ox), y0 = Math.floor(Math.min(g.pat.y, g.surf.y) + oy);
  const x1 = Math.ceil(Math.max(g.pat.x + g.pat.w, g.surf.x + g.surf.w) + ox), y1 = Math.ceil(Math.max(g.pat.y + g.pat.h, g.surf.y + g.surf.h) + oy);
  const rel = (b) => ({ x: b.x + ox - x0, y: b.y + oy - y0, w: b.w, h: b.h });
  const inView = y0 >= 0 && x0 >= 0 && y1 <= g.vh + 0.5 && x1 <= g.vw + 0.5;
  const c = rel(g.canv);
  return { box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, scroll: [g.sx, g.sy], inView, pat: rel(g.pat), surf: rel(g.surf),
    patDisc: { cx: c.x + c.w / 2, cy: c.y + c.h / 2, r: Math.min(c.w, c.h) / 2 } };
}

/** Scroll so that both panes are in view (and, if given, an element too: a selector, or { card, slider } for a card's
 *  range input); returns the panes' places after (geo.inView says whether both panes are wholly on the screen). */
export async function bringPanes(P, also = null) {
  await P.F.evaluate(([S, also]) => {
    const pat = document.querySelector(S.patternPane);
    const el = !also ? null : typeof also === 'string' ? document.querySelector(also)
      : (document.querySelectorAll(S.cards)[also.card] || document).querySelectorAll(S.cardRange)[also.slider] || null;
    if (!pat) return;
    const top = pat.getBoundingClientRect().top + window.scrollY;
    let want = top - 8;
    if (el) { const b = el.getBoundingClientRect(), bottom = b.bottom + window.scrollY; if (bottom - want > window.innerHeight - 4) want = bottom - window.innerHeight + 4; }
    window.scrollTo(0, Math.max(0, Math.min(top - 4, want)));
  }, [SEL, also]);
  await P.page.waitForTimeout(60);
  return panesOf(P);
}

/**
 * One picture of both panes: their union box, at one pixel a css px ('css') or the screen's own ('device').
 * CDP's clip.scale is not read the same by every Chrome: through this job's pool (chromium.connect) the picture is
 * the box times clip.scale, the device's scale left out (measured: dev/gate/exp-clipscale.mjs); a Chrome that
 * multiplies by the device's scale as well is seen at the first picture and asked again. The crops use the factor
 * the picture really has (f: its pixels per css px).
 */
export async function capture(P, geo, { scale = 'css' } = {}) {
  const want = scale === 'device' ? P.vp.scale : 1;
  const ask = async (clipScale) => {
    const r = await P.cdp.send('Page.captureScreenshot', {
      format: 'png', optimizeForSpeed: true, captureBeyondViewport: false, fromSurface: true,
      clip: { x: geo.box.x + geo.scroll[0], y: geo.box.y + geo.scroll[1], width: geo.box.w, height: geo.box.h, scale: clipScale },
    });
    const png = Buffer.from(r.data, 'base64');
    return { png, img: decodePng(png) };
  };
  if (P.dsfInClip === undefined) {                      // the first picture of this page: which way does this Chrome read it?
    const t = await ask(want);
    const f0 = t.img.width / geo.box.w;
    P.dsfInClip = Math.abs(f0 - want * P.vp.scale) < Math.abs(f0 - want) - 0.25;
    if (!P.dsfInClip) return finish(t, geo);
  }
  return finish(await ask(P.dsfInClip ? want / P.vp.scale : want), geo);
}
function finish({ png, img }, geo) {
  const f = img.width / geo.box.w;                     // picture pixels per css px
  const part = (b) => crop(img, b.x * f, b.y * f, b.w * f, b.h * f);
  return { png, img, pat: part(geo.pat), surf: part(geo.surf), f };
}
export function saveCapture(cap, file) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, cap.png); return file; }

export async function readCards(P) {
  return P.F.evaluate((S) => [...document.querySelectorAll(S.cards)].map((c) => ({
    key: c.getAttribute(S.cardKeyAttr), active: c.getAttribute(S.cardActiveAttr) === 'true',
    texts: [...c.querySelectorAll(S.cardValue)].map((o) => o.textContent.trim()),
    precise: [...c.querySelectorAll(S.cardValue)].map((o) => (o.dataset && o.dataset.value != null ? Number(o.dataset.value) : null)),
    sliders: [...c.querySelectorAll(S.cardRange)].map((r) => ({ label: r.getAttribute('aria-label') || '', value: Number(r.value), min: Number(r.min), max: Number(r.max), step: r.step })),
    playing: (() => { const b = c.querySelector(S.playBtn); return b ? b.getAttribute('aria-pressed') === 'true' : null; })(),
    swatch: (() => { const sw = c.querySelector(S.cardSwatch); return sw ? getComputedStyle(sw).backgroundColor : null; })(),
  })), SEL);
}
/** A card's numbers: [Length, Twist], precise where the DOM has them (data-value), else from the text. */
export const numbersOf = (card) => card.texts.map((t, i) => (card.precise && Number.isFinite(card.precise[i]) ? card.precise[i] : num(t)));
/** Which of a card's sliders is its Length (the first) or its Twist (the last), by the label when it has one. */
export function sliderIndex(card, which) {
  const word = which === 'tw' ? 'twist' : 'length';
  let k = which === 'tw' ? card.sliders.length - 1 : 0;
  card.sliders.forEach((sl, i) => { if (new RegExp(`^\\s*${word}`, 'i').test(sl.label)) k = i; });
  return k;
}
export function sliderLoc(P, cards, i, which) { return P.F.locator(SEL.cards).nth(i).locator(SEL.cardRange).nth(sliderIndex(cards[i], which)); }

/** The thumb's place on the screen (css px of the top page), from the input's value. */
export async function thumbAt(P, loc, value = null) {
  await loc.scrollIntoViewIfNeeded();
  const box = await loc.boundingBox();
  const r = await loc.evaluate((e) => ({ value: Number(e.value), min: Number(e.min), max: Number(e.max) }));
  const v = value === null ? r.value : value, at = (v - r.min) / ((r.max - r.min) || 1);
  const thumb = Math.min(22, box.height), run = box.width - thumb;
  return { x: box.x + thumb / 2 + Math.max(0, Math.min(1, at)) * run, y: box.y + box.height / 2, box, range: r, run, thumb };
}
export async function holdDown(P, loc) {
  const t = await thumbAt(P, loc);
  await P.page.mouse.move(t.x, t.y);
  await P.page.mouse.down();
  return t;
}
/** While the button is held: the value set the way the browser sets it under a moving thumb (native setter, input). */
export async function setHeld(P, loc, v) {
  return loc.evaluate((el, val) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(val));
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return Number(el.value);
  }, v);
}
export async function letGo(P, loc) {
  await P.page.mouse.up();
  await loc.dispatchEvent('change');
}
export async function park(P) { await P.page.mouse.move(2, 2); }
/** A press of a slider without moving it: mouse down on the thumb, 70 ms, mouse up, the mouse away. */
export async function pressStill(P, loc) {
  const t = await thumbAt(P, loc);
  const before = t.range.value;
  await P.page.mouse.move(t.x, t.y);
  await P.page.mouse.down();
  await P.page.waitForTimeout(70);
  await P.page.mouse.up();
  await park(P);
  const after = await loc.evaluate((e) => Number(e.value));
  return { before, after, moved: before !== after };
}
/** A real drag of the thumb with the mouse by frac of the track (towards the roomier side when frac is 0). */
export async function dragBy(P, loc, frac = 0, moves = 12) {
  const t = await thumbAt(P, loc);
  const at = (t.range.value - t.range.min) / ((t.range.max - t.range.min) || 1);
  const by = frac || (at < 0.5 ? 0.22 : -0.22), x0 = t.x, x1 = x0 + by * t.run;
  await P.page.mouse.move(x0, t.y);
  await P.page.mouse.down();
  for (let i = 1; i <= moves; i++) { await P.page.mouse.move(x0 + ((x1 - x0) * i) / moves, t.y); await P.page.waitForTimeout(25); }
  await P.page.mouse.up();
  return { from: t.range.value, to: await loc.evaluate((e) => Number(e.value)) };
}
export async function pressChip(P, sig) {
  const chip = P.F.locator(`${SEL.chips}[${SEL.chipAttr}="${sig}"]`).first();
  await chip.scrollIntoViewIfNeeded();
  await chip.click();
  await park(P);
  await P.page.waitForTimeout(900);
}
export async function hashNow(P) {
  const own = await P.F.evaluate(() => window.location.hash);
  return own && own.length > 1 ? own : P.page.evaluate(() => window.location.hash);
}
export async function hideLabels(P, hide = true) {
  await P.F.evaluate(([sel, h]) => { for (const l of document.querySelectorAll(sel)) l.style.visibility = h ? 'hidden' : ''; }, [SEL.surfaceLabels, hide]);
}

// ---- stepping ------------------------------------------------------------------------------------------------------
/** The page's bookkeeping, as a text that changes when it does (from window.__pqrs.state() and .surface().info:
 *  the strings, booleans, whole numbers and arrays of whole numbers in them; never L, tw or the look). '' if no hook. */
export const SIG_FN = () => {
  const h = window.__pqrs;
  if (!h || typeof h.state !== 'function') return '';
  const out = {}, skip = new Set(['hash', 'ui', 'tab', 'look', 'L', 'tw', 'thetas', 'b', 'tau', 'print', 'stop', 'allowed']);
  const walk = (o, p, depth) => {
    if (!o || depth > 2) return;
    for (const [k, v] of Object.entries(o)) {
      if (skip.has(k)) continue;
      const q = p ? p + '.' + k : k;
      if (typeof v === 'string' || typeof v === 'boolean') out[q] = v;
      else if (typeof v === 'number' && Number.isInteger(v)) out[q] = v;
      else if (Array.isArray(v) && v.length && v.every((x) => Number.isInteger(x))) out[q] = v.join(',');
      else if (v && typeof v === 'object' && !Array.isArray(v)) walk(v, q, depth + 1);
    }
  };
  try { walk(h.state(), '', 0); } catch (e) { return 'error'; }
  try { const u = typeof h.surface === 'function' ? h.surface() : null; if (u && u.info) walk({ swaps: u.info.swaps, flat: u.info.flat }, 'surf', 1); } catch (e) { /* none */ }
  return JSON.stringify(out);
};

/** Put SIG_FN into the page as window.__gateSig (a CDP evaluation: the page's own rules on scripts do not apply). */
export async function installSig(P) { await P.F.evaluate(`window.__gateSig = ${SIG_FN.toString()}; true`).catch(() => false); }

/** In ONE round trip: the held slider (card i, its slider j) set to v with an input event, two frames, then what the
 *  page shows: the slider's value, every card's numbers (precise), the bookkeeping text. (v null: no change, just read.) */
export async function stepTo(P, i, j, v) {
  return P.F.evaluate(async ([S, i, j, v]) => {
    const card = document.querySelectorAll(S.cards)[i], el = card.querySelectorAll(S.cardRange)[j];
    if (v !== null) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v));
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const nums = [...document.querySelectorAll(S.cards)].map((c) => [...c.querySelectorAll(S.cardValue)].map((o) => (o.dataset && o.dataset.value != null ? Number(o.dataset.value) : parseFloat(o.textContent.replace(/−/g, '-')))));
    const sig = typeof window.__gateSig === 'function' ? window.__gateSig() : '';
    return { value: Number(el.value), nums, sig, active: [...document.querySelectorAll(S.cards)].map((c) => c.getAttribute(S.cardActiveAttr) === 'true') };
  }, [SEL, i, j, v]);
}

/** A number of the cut set through the page's hook (window.__pqrs.set), as a drag sets it; then two frames. */
export async function hookSet(P, key, which, v) {
  return P.F.evaluate(async ([key, which, v]) => {
    window.__pqrs.set({ [which]: v }, { key, dragging: true });
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const s = window.__pqrs.state();
    return { L: s.L, tw: s.tw, key: s.key };
  }, [key, which, v]);
}
export async function hasHook(P, name) { return P.F.evaluate((n) => !!(window.__pqrs && typeof window.__pqrs[n] === 'function'), name); }

/** The pattern's disc (0.85 of the canvas's half side) as a mask of a capture's Pattern crop. */
export function patRegion(geo, cap, reach = 0.85) {
  const W = cap.pat.width, H = cap.pat.height, f = cap.f, m = new Uint8Array(W * H);
  const cx = (geo.patDisc.cx - geo.pat.x) * f, cy = (geo.patDisc.cy - geo.pat.y) * f, r = reach * geo.patDisc.r * f, r2 = r * r;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r2) m[y * W + x] = 1;
  return m;
}

/** What the page shows now, without waiting for a frame (for a page whose clock is paused): every card's numbers
 *  (precise), which card is the cut, which Twist plays, the bookkeeping text. */
export async function readNow(P) {
  return P.F.evaluate((S) => {
    const cards = [...document.querySelectorAll(S.cards)];
    return {
      nums: cards.map((c) => [...c.querySelectorAll(S.cardValue)].map((o) => (o.dataset && o.dataset.value != null ? Number(o.dataset.value) : parseFloat(o.textContent.replace(/−/g, '-'))))),
      active: cards.map((c) => c.getAttribute(S.cardActiveAttr) === 'true'),
      playing: cards.map((c) => { const b = c.querySelector(S.playBtn); return b ? b.getAttribute('aria-pressed') === 'true' : null; }),
      sig: typeof window.__gateSig === 'function' ? window.__gateSig() : '',
    };
  }, SEL);
}
