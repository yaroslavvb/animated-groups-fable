// pagekit.mjs — small helpers for driving a page with Playwright (used by shot.mjs; import them in your own scripts).
//
//   import { openBrowser } from './browser.mjs';
//   import { VIEWPORTS, newPage, settle, setRange, pressRange, canvasPNG, shotOf } from './pagekit.mjs';
import fs from 'node:fs';
import path from 'node:path';

/** The two named viewports of this job. */
export const VIEWPORTS = {
  desktop: { width: 1280, height: 900, scale: 2, phone: false },
  phone: { width: 390, height: 844, scale: 3, phone: true },
};

/** 'desktop' | 'phone' | '1280x900@2' -> { name, width, height, scale, phone } */
export function viewportOf(text, scale = null) {
  const named = VIEWPORTS[text];
  if (named) return { name: text, ...named, scale: scale || named.scale };
  const m = /^(\d+)x(\d+)(?:@([\d.]+))?$/.exec(String(text));
  if (!m) throw new Error(`viewport "${text}": desktop, phone or WxH@scale`);
  return { name: `${m[1]}x${m[2]}`, width: +m[1], height: +m[2], scale: scale || +(m[3] || 1), phone: false };
}

/** Wraps getContext so that every WebGL canvas keeps its drawing buffer (then canvasPNG can read it at any time). */
export const PRESERVE_INIT = () => {
  const gc = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, attrs, ...rest) {
    if (/^webgl/.test(String(kind))) attrs = { ...(attrs || {}), preserveDrawingBuffer: true };
    return gc.call(this, kind, attrs, ...rest);
  };
};

/** A context and a page at a viewport; page errors and console errors are pushed into `errors`. */
export async function newPage(browser, vp, { dark = false, preserve = false, errors = [] } = {}) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.scale,
    isMobile: !!vp.phone, hasTouch: !!vp.phone, colorScheme: dark ? 'dark' : 'light' });
  if (preserve) await ctx.addInitScript(PRESERVE_INIT);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + String(e.message || e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  return { ctx, page, errors };
}

/** Two animation frames (the page has drawn what it scheduled), then `ms` more. */
export async function settle(page, ms = 0) {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  if (ms) await page.waitForTimeout(ms);
}

/** Set a range (or any) input to a value the way a script can: native setter, then `input` (and `change`) events. */
export async function setRange(page, selector, value, { change = true } = {}) {
  return page.locator(selector).first().evaluate((el, [v, ch]) => {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, String(v));
    el.dispatchEvent(new Event('input', { bubbles: true }));
    if (ch) el.dispatchEvent(new Event('change', { bubbles: true }));
    return el.value;
  }, [value, change]);
}

/** Where a range input's thumb is on the screen (CSS px), from its value; other elements: their middle. */
export async function thumbPoint(page, selector) {
  const loc = page.locator(selector).first();
  await loc.scrollIntoViewIfNeeded();
  return loc.evaluate((el) => {
    const r = el.getBoundingClientRect();
    if (el.type !== 'range') return { x: r.left + r.width / 2, y: r.top + r.height / 2, value: el.value ?? null };
    const min = Number(el.min || 0), max = Number(el.max || 100), v = Number(el.value);
    const t = max > min ? (v - min) / (max - min) : 0.5, thumb = Math.min(20, r.height || 16);
    return { x: r.left + thumb / 2 + t * (r.width - thumb), y: r.top + r.height / 2, value: el.value };
  });
}

/** Real mouse button down on the thumb (the page sees pointerdown / mousedown as from a person). */
export async function downOn(page, selector) {
  const p = await thumbPoint(page, selector);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  return p;
}

/** Press a slider WITHOUT moving it: mouse down on its thumb, mouse up. Returns the value before and after. */
export async function pressRange(page, selector, { holdMs = 80 } = {}) {
  const p = await downOn(page, selector);
  await page.waitForTimeout(holdMs);
  await page.mouse.up();
  const after = await page.locator(selector).first().evaluate((el) => el.value ?? null);
  return { before: p.value, after, moved: p.value !== after };
}

/** The pixels of a canvas itself (no overlay, no CSS): PNG bytes. A WebGL canvas needs preserveDrawingBuffer
 *  (the hub's kernel page has it; for others open the page with { preserve: true }). */
export async function canvasPNG(page, selector) {
  const url = await page.locator(selector).first().evaluate((c) => c.toDataURL('image/png'));
  return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
}

/** Save a picture: of an element (`select`), of a canvas's own pixels (`canvas`), or of the viewport / full page. */
export async function shotOf(page, file, { select = null, canvas = null, full = false } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (canvas) fs.writeFileSync(file, await canvasPNG(page, canvas));
  else if (select) await page.locator(select).first().screenshot({ path: file });
  else await page.screenshot({ path: file, fullPage: !!full });
  return file;
}

/** printf-style %d / %02d in a name. */
export const numbered = (name, i) => String(name).replace(/%0?(\d*)d/, (_, w) => String(i).padStart(Number(w || 0), '0'));
