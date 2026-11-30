#!/usr/bin/env node
// shot.mjs — pictures of a page (a file of the worktree, or a URL) in ONE headless Chrome (the mini's pool first).
//
//   node tools/shot.mjs <target> [--hash '#k=3333'] [--viewport desktop,phone] [--scale 1] [--out <dir>] [--name <base>]
//                       [--select '<css>'] [--canvas '<css>'] [--full] [--steps steps.json] [--wait 900] [--pause 120]
//                       [--preserve] [--dark] [--where auto|mini|local] [--lenient] [--no-suffix]
//
//   target      docs/pqrs-kernel-fields.html, an absolute path inside the worktree, or https://...  (may carry a #hash)
//   --viewport  desktop = 1280x900 at scale 2, phone = 390x844 at scale 3 (touch, mobile), or WxH@scale; several: a,b
//   --out       folder for the pictures (default: S/shots/scratch); files are <name>-<viewport>.png
//   --select    photograph that element only          --canvas  save that canvas's OWN pixels (toDataURL; no overlay)
//   --wait      ms after the page loaded (default 900) --pause   ms after every step (default 120), after two frames
//   --preserve  force preserveDrawingBuffer on WebGL canvases (needed by --canvas on pages that do not set it)
//   --steps     a JSON file (or inline JSON): an array of steps run in order in one page per viewport. A step has ONE
//               action and may have "wait" (ms after it). Selectors are Playwright's (CSS, text=..., :has-text("...")).
//     { "goto": "#k=2345" | "docs/x.html#h" | "https://..." }   a bare #hash reloads the same page with that hash
//     { "click": "<sel>" }            { "hover": "<sel>" }       { "key": "ArrowRight", "on": "<sel>" }
//     { "set": "<sel>", "value": 0.25, "change": true }          range / select / text input: value, then input (+change) events
//     { "down": "<sel>" } ... { "up": true }                     real mouse button down on a slider's thumb, and up
//     { "press": "<sel>" }                                       mouse down and up on the thumb WITHOUT moving; prints before/after
//     { "sweep": "<sel>", "from": -0.5, "to": 0.5, "steps": 40, "shot": "tw-%02d", "select"|"canvas": "<sel>", "hold": true }
//                                     steps+1 values from..to, a picture at each ("%02d" = index); hold: the mouse
//                                     button stays down on the thumb during the sweep, as in a real drag; with both
//                                     "select" and "canvas": two pictures a step, <name> and <name>-field; an "eval"
//                                     here is evaluated at every step and printed on the SWEEP line
//     { "drag": "<sel>", "from": [0.2, 0.5], "to": [0.8, 0.5], "steps": 12 }   mouse drag, in fractions of the element's box
//     { "wait": 500 }                 { "waitFor": "<sel>" }
//     { "eval": "<js expression>" }   its value is printed on a line "EVAL <json>"
//     { "shot": "name", "select": "<sel>" | "canvas": "<sel>" | "full": true }
//     An action step may also carry "shot" (+ "select" / "canvas" / "full"): the picture is taken after the action.
//   Without --steps: one picture, <name>-<viewport>.png (name defaults to the page's file name).
// Prints "WROTE <file>" per picture; page errors and console errors at the end; exit 1 if there was any (0 with --lenient).
import fs from 'node:fs';
import path from 'node:path';
import { openBrowser, ROOT } from './browser.mjs';
import { viewportOf, newPage, settle, setRange, downOn, pressRange, shotOf, numbered } from './pagekit.mjs';

const S = process.env.PQRS_S || '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields';
const argv = process.argv.slice(2);
const BOOL = new Set(['--full', '--preserve', '--dark', '--lenient', '--no-suffix']);
const opt = {}, pos = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (BOOL.has(a)) opt[a.slice(2)] = true;
  else if (a.startsWith('--')) opt[a.slice(2)] = argv[++i];
  else pos.push(a);
}
if (!pos[0]) { console.error('usage: node tools/shot.mjs <page path | url> [options]   (see the head of this file)'); process.exit(2); }

const rel = (t) => (/^https?:\/\//.test(t) ? t : path.isAbsolute(t.split('#')[0]) ? path.relative(ROOT, t.split('#')[0]) + (t.includes('#') ? t.slice(t.indexOf('#')) : '') : t);
let target = rel(pos[0]);
if (opt.hash) target = target.split('#')[0] + (opt.hash.startsWith('#') ? opt.hash : '#' + opt.hash);
if (!/^https?:/.test(target) && target.startsWith('..')) { console.error('the page must lie inside the worktree ' + ROOT); process.exit(2); }
const outDir = path.resolve(opt.out || path.join(S, 'shots/scratch'));
const baseName = opt.name || path.basename(target.split('#')[0].replace(/\/$/, '') || 'page').replace(/\.html?$/, '') || 'page';
const vps = String(opt.viewport || 'desktop').split(',').map((v) => viewportOf(v.trim(), opt.scale ? Number(opt.scale) : null));
const rawSteps = opt.steps ? (fs.existsSync(opt.steps) ? fs.readFileSync(opt.steps, 'utf8') : opt.steps) : null;
const steps = rawSteps ? JSON.parse(rawSteps) : [{ shot: baseName, select: opt.select, canvas: opt.canvas, full: !!opt.full }];
const pause = Number(opt.pause ?? 120);

const B = await openBrowser({ where: opt.where || process.env.PQRS_BROWSER || 'auto' });
const errors = [];
try {
  for (const vp of vps) {
    const { ctx, page } = await newPage(B.browser, vp, { dark: !!opt.dark, preserve: !!opt.preserve, errors });
    const file = (name) => path.join(outDir, opt['no-suffix'] ? `${name}.png` : `${name}-${vp.name}.png`);
    const snap = async (name, s) => {
      // "select" and "canvas" together: two pictures, <name> (the element as seen) and <name>-field (the canvas's own pixels)
      if (s.select && s.canvas) { console.log('WROTE ' + await shotOf(page, file(name), { select: s.select })); console.log('WROTE ' + await shotOf(page, file(name + '-field'), { canvas: s.canvas })); return; }
      console.log('WROTE ' + await shotOf(page, file(name), { select: s.select, canvas: s.canvas, full: s.full }));
    };
    let current = target;
    await page.goto(B.url(current), { waitUntil: 'load' });
    await settle(page, Number(opt.wait ?? 900));
    for (const s of steps) {
      if (s.goto !== undefined) {
        current = s.goto.startsWith('#') ? current.split('#')[0] + s.goto : rel(s.goto);
        await page.goto('about:blank');
        await page.goto(B.url(current), { waitUntil: 'load' });
        await settle(page, Number(opt.wait ?? 900));
      } else if (s.click) await page.locator(s.click).first().click();
      else if (s.hover) await page.locator(s.hover).first().hover();
      else if (s.key) { if (s.on) await page.locator(s.on).first().press(s.key); else await page.keyboard.press(s.key); }
      else if (s.set) await setRange(page, s.set, s.value, { change: s.change !== false });
      else if (s.down) await downOn(page, s.down);
      else if (s.up) await page.mouse.up();
      else if (s.press) console.log('PRESS ' + JSON.stringify({ selector: s.press, ...(await pressRange(page, s.press)) }));
      else if (s.sweep) {
        const n = Number(s.steps || 10);
        if (s.hold) { await setRange(page, s.sweep, s.from, { change: false }); await settle(page, pause); await downOn(page, s.sweep); }
        for (let i = 0; i <= n; i++) {
          const v = s.from + ((s.to - s.from) * i) / n;
          const got = await setRange(page, s.sweep, Number(v.toFixed(6)), { change: !s.hold });
          await settle(page, Number(s.wait ?? pause));
          if (s.shot) await snap(numbered(s.shot, i), s);
          console.log(`SWEEP ${i} value ${got}` + (s.eval ? ' ' + JSON.stringify(await page.evaluate(`(async () => (${s.eval}))()`).catch((e) => ({ evalError: String(e) })) ?? null) : ''));
        }
        if (s.hold) { await page.mouse.up(); await page.locator(s.sweep).first().dispatchEvent('change'); }
      } else if (s.drag) {
        const box = await page.locator(s.drag).first().boundingBox();
        const at = ([fx, fy]) => [box.x + fx * box.width, box.y + fy * box.height];
        const a = at(s.from || [0.3, 0.5]), b = at(s.to || [0.7, 0.5]);
        await page.mouse.move(a[0], a[1]); await page.mouse.down();
        await page.mouse.move(b[0], b[1], { steps: s.steps || 12 }); await page.mouse.up();
      } else if (s.waitFor) await page.locator(s.waitFor).first().waitFor({ state: 'visible', timeout: 15000 });
      else if (s.eval) console.log('EVAL ' + JSON.stringify(await page.evaluate(`(async () => (${s.eval}))()`).catch((e) => ({ evalError: String(e) })) ?? null));
      const acted = ['goto', 'click', 'hover', 'key', 'set', 'down', 'up', 'press', 'drag', 'eval'].some((k) => s[k] !== undefined);
      if (!s.sweep) await settle(page, Number(s.wait ?? (acted ? pause : 0)));
      if (s.shot && !s.sweep) await snap(s.shot, s);
    }
    await ctx.close();
  }
} finally { await B.close(); }
const uniq = [...new Set(errors)];
if (uniq.length) console.log('PAGE ERRORS (' + uniq.length + '):\n  ' + uniq.slice(0, 12).join('\n  '));
console.log(`browser: ${B.where}`);
process.exit(uniq.length && !opt.lenient ? 1 : 0);
