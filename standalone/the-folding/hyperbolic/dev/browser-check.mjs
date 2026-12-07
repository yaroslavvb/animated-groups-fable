#!/usr/bin/env node
// browser-check.mjs — The Folding, hyperbolic in a real Chrome, on the built page, with real clicks and drags:
// the page opens on the pattern; Fold goes all the way to the surface, Unfold stops at the flat tile, Tile goes on to
// the pattern and makes the copies again; a button pauses its own play and the other one turns it round; Space pauses
// and goes on; the scrubber, the orbifolds, the cuts, a turn of the view and its reset all reach the address; a pasted
// link is read back; a viewer that frames the page is told the address; every orbifold and cut plays its whole
// journey with no error and no frame that is not finite; the kaleidoscope has no fold half.
//
//   cd standalone/the-folding && node hyperbolic/dev/browser-check.mjs [--page hyperbolic/dist/index.html] [--shots <dir>]
//
// (On the mini: export PLAYWRIGHT_MJS=$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs FOLDING_BROWSER=local)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openBrowser } from '../../tools/browser.mjs';

const args = process.argv.slice(2), opt = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../..');
const PAGE = opt.page || 'hyperbolic/dist/index.html';
let failed = 0, passed = 0;
const check = (ok, what, detail = '') => { if (ok) passed++; else failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${!ok && detail ? '  — ' + detail : ''}`); };
const near = (a, b, eps = 2e-3) => Math.abs(a - b) <= eps;

const B = await openBrowser({ root });
try {
  const context = await B.browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  let errors = 0;
  page.on('console', (m) => { if (m.type() === 'error') { errors++; console.log('CONSOLE ERROR', m.text()); } });
  page.on('pageerror', (e) => { errors++; console.log('PAGE ERROR', e.message); });
  await page.goto(B.url(PAGE), { waitUntil: 'load' });
  await page.waitForFunction(() => window.__folding && window.__folding.ready, null, { timeout: 15000 });
  await page.evaluate(() => window.__folding.ready);
  const st = (p = page) => p.evaluate(() => {
    const F = window.__folding, s = F.flushHash(), fold = document.getElementById('fold-btn'), next = document.getElementById('next-btn');
    return {
      g: s.g, cut: s.cut, cutName: s.cutName, j: +s.j.toFixed(4), t: +s.t.toFixed(4), tile: +s.tile.toFixed(4), stop: s.stop, playing: s.playing, going: s.going,
      hash: s.hash, shown: s.shown, copies: s.copies, webgl: s.webgl, errors: s.errors.length, view: s.view, caption: s.caption,
      fold: fold.textContent.trim(), next: next.textContent.trim(), foldDisabled: fold.disabled, quietFold: fold.hasAttribute('data-quiet'), quietNext: next.hasAttribute('data-quiet'),
      presets: [...document.getElementById('presets').children].map((c) => c.textContent.trim()), pressed: [...document.getElementById('presets').children].findIndex((c) => c.getAttribute('aria-pressed') === 'true'),
      orb: [...document.getElementById('orbifolds').children].filter((c) => c.getAttribute('aria-checked') === 'true').map((c) => c.dataset.id).join(','),
      words: document.getElementById('caption').textContent.trim(), title: document.title,
    };
  });
  const idle = async (p = page) => { await p.waitForFunction(() => { const s = window.__folding.getState(); return !s.playing && !s.going; }, null, { timeout: 40000 }); await p.waitForTimeout(80); return st(p); };
  const timed = async (f) => { const t0 = Date.now(); await f(); const s = await idle(); return [s, (Date.now() - t0) / 1000]; };
  const shot = async (name) => { if (opt.shots) { fs.mkdirSync(opt.shots, { recursive: true }); await page.screenshot({ path: path.join(opt.shots, name + '.png') }); } };

  // ---- the transport ------------------------------------------------------------------------------------------------
  let s = await st(), sec;
  check(s.g === '237' && s.orb === '237' && s.stop === 'pattern' && s.j === 1 && s.fold === 'Fold' && s.next === 'Tile' && !s.quietFold && s.quietNext && s.hash === '#g=237' && s.webgl && s.shown === s.copies && s.copies > 1000,
    'the page opens on the pattern of 237: every copy shown, Fold solid, Tile outlined, the address names the orbifold alone', JSON.stringify(s));
  check(/^a sphere with cone points of order 2, 3, 7\./.test(s.words) && /237/.test(s.title) && s.presets.join() === 'Envelope,Kite,Wedge' && s.pressed === 0, 'its words, its title and its three cuts', JSON.stringify(s));
  await shot('01-pattern');
  [s, sec] = await timed(() => page.click('#fold-btn'));
  check(s.stop === 'surface' && s.j === 0 && s.t === 1 && s.tile === 0 && s.foldDisabled && s.next === 'Unfold' && !s.quietNext && s.hash === '#g=237&j=0', `Fold from the pattern gathers the copies and zips the tile up into the surface (${sec.toFixed(1)} s)`, JSON.stringify(s));
  await shot('02-surface');
  [s, sec] = await timed(() => page.click('#next-btn'));
  check(s.stop === 'tile' && s.j === 0.5 && s.t === 0 && s.tile === 0 && s.next === 'Tile' && !s.quietNext && s.quietFold && s.hash === '#g=237&j=0.5', `Unfold stops at the flat tile; the button now reads Tile, solid (${sec.toFixed(1)} s)`, JSON.stringify(s));
  await shot('03-tile');
  [s, sec] = await timed(() => page.click('#next-btn'));
  check(s.stop === 'pattern' && s.j === 1 && s.tile === 1 && !s.quietFold && s.hash === '#g=237' && s.shown === s.copies, `Tile goes on to the pattern; Fold is solid again (${sec.toFixed(1)} s)`, JSON.stringify(s));
  await page.click('#next-btn');
  await page.waitForTimeout(600);
  let m = await st();
  check(m.playing && m.going === 'pattern' && m.next === 'Pause' && m.shown < m.copies, 'Tile at the pattern takes the copies away to make them again', JSON.stringify(m));
  s = await idle();
  check(s.stop === 'pattern' && s.tile === 1 && s.shown === s.copies, 'and ends on the pattern', JSON.stringify(s));

  // pause and turn round
  await page.click('#fold-btn');
  await page.waitForTimeout(700);
  m = await st();
  check(m.playing && m.going === 'surface' && m.fold === 'Pause', 'while folding, the Fold button reads Pause', JSON.stringify(m));
  await page.click('#fold-btn');
  await page.waitForTimeout(250);
  m = await st();
  check(!m.playing && m.j > 0 && m.j < 1 && m.fold === 'Fold', 'Pause stops it part-way', JSON.stringify(m));
  const paused = m.j;
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  m = await st();
  check(m.playing && m.going === 'surface' && m.j < paused, 'Space goes on the way it was going', JSON.stringify(m));
  await page.click('#next-btn');
  await page.waitForTimeout(200);
  m = await st();
  check(m.playing && m.going === 'pattern' && m.next === 'Pause', 'the other button turns the play round', JSON.stringify(m));
  s = await idle();
  check(s.stop === 'tile' || s.stop === 'pattern', 'and it ends at a stop', JSON.stringify(s));

  // the address follows a play, and no faster than a browser takes it
  await page.evaluate(() => window.__folding.setJourney(1));
  const w0 = await page.evaluate(() => window.__folding.counters.hashWrites);
  await page.click('#fold-btn');
  await page.waitForTimeout(1500);
  m = await page.evaluate(() => ({ hash: location.hash, writes: window.__folding.counters.hashWrites, j: window.__folding.getState().j }));
  // (how often depends on what was written in the last half minute: the throttle slows down as its budget fills)
  check(/&j=0\.\d+/.test(m.hash) && m.writes - w0 >= 1 && m.writes - w0 <= 7, 'while it plays the address follows, at most four times a second', JSON.stringify(m) + ' from ' + w0);
  await idle();

  // ---- the scrubber ---------------------------------------------------------------------------------------------------
  const box = await page.locator('#scrubber').boundingBox();
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 0.02 * box.width, y);
  await page.mouse.down();
  await page.mouse.move(box.x + 0.2 * box.width, y, { steps: 6 });
  await page.mouse.move(box.x + 0.3 * box.width, y, { steps: 6 });
  m = await page.evaluate(() => { const s = window.__folding.getState(); return { j: s.j, t: s.t, tile: s.tile, playing: s.playing }; });
  await page.mouse.up();
  await page.waitForTimeout(150);
  s = await st();
  check(m.j > 0.2 && m.j < 0.4 && m.t > 0 && m.tile === 0 && !m.playing && near(s.j, m.j, 0.03) && new RegExp('&j=0\\.[23]').test(s.hash), 'a drag of the scrubber folds the tile part-way, and the address says where', JSON.stringify([m, s.j, s.hash]));
  await shot('04-part-way');
  await page.mouse.move(box.x + 0.3 * box.width, y);
  await page.mouse.down();
  await page.mouse.move(box.x + 0.75 * box.width, y, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(150);
  s = await st();
  check(s.j > 0.65 && s.j < 0.85 && s.t === 0 && s.tile > 0.3 && s.tile < 0.7 && s.shown > 1 && s.shown < s.copies && /layer \d+ of \d+|turn|slide|mirror/.test(s.caption), 'a drag past the tile makes some of the copies, with the words for what acts', JSON.stringify(s));
  await shot('05-some-copies');

  // ---- the orbifolds and the cuts ---------------------------------------------------------------------------------------
  const want = {
    2223: { words: /^a sphere with cone points of order 2, 2, 2, 3\./, presets: 'Envelope,Book,Hexagon', hash: '#g=2223' },
    '3*4': { words: /^a punched sphere with a cone point of order 3; its rim is a mirror with a corner of order 4\./, presets: 'Pouch,Kite,Fan', hash: '#g=3%2A4' },
    '*237': { words: /^a punched sphere; its rim is a mirror with corners of order 2, 3, 7\./, presets: 'Triangle', hash: '#g=%2A237' },
    237: { words: /^a sphere with cone points of order 2, 3, 7\./, presets: 'Envelope,Kite,Wedge', hash: '#g=237' },
  };
  for (const id of ['2223', '3*4', '*237', '237']) {
    await page.click(`#orbifolds > .chip[data-id="${id}"]`);
    await page.waitForTimeout(250);
    s = await st();
    const w = want[id];
    check(s.g === id && s.orb === id && s.stop === 'pattern' && s.hash === w.hash && w.words.test(s.words) && s.presets.join() === w.presets && s.pressed === 0 && s.shown === s.copies && s.errors === 0,
      `the chip ${id}: its pattern, its words, its cuts, its address`, JSON.stringify(s));
    await shot('06-' + id.replace('*', 's'));
  }
  const kal = await page.evaluate(() => { window.__folding.setOrbifold('*237'); const a = document.getElementById('app'), n = document.getElementById('cut-note'), p = document.getElementById('presets'); return { fold: a.getAttribute('data-fold'), note: getComputedStyle(n).display, noteW: n.getBoundingClientRect().right, win: innerWidth, presets: getComputedStyle(p).display }; });
  check(kal.fold === 'disc' && kal.note !== 'none' && kal.noteW <= kal.win, 'the kaleidoscope shows its line in place of the cuts', JSON.stringify(kal));
  await page.click('#orbifolds > .chip[data-id="237"]');
  for (const [i, name] of [[1, 'Kite'], [2, 'Wedge'], [0, 'Envelope']]) {
    await page.click(`#presets > .chip:nth-child(${i + 1})`);
    await page.waitForTimeout(200);
    s = await st();
    check(s.cut === i && s.cutName === name && s.pressed === i && s.hash === (i ? `#g=237&cut=${i}` : '#g=237') && s.stop === 'pattern' && s.shown === s.copies, `the cut ${name} re-tiles the pattern at once`, JSON.stringify(s));
  }

  // ---- the view --------------------------------------------------------------------------------------------------------
  const cv = await page.locator('#fold-canvas').boundingBox();
  const hint0 = await page.evaluate(() => !document.getElementById('turn-hint').hidden);
  await page.mouse.move(cv.x + cv.width / 2, cv.y + cv.height / 2);
  await page.mouse.down();
  await page.mouse.move(cv.x + cv.width / 2 + 140, cv.y + cv.height / 2 + 30, { steps: 12 });
  await page.waitForTimeout(120);                                 // (the hand stands before it lets go: no throw)
  await page.mouse.up();
  await page.waitForTimeout(900);
  s = await st();
  const hint1 = await page.evaluate(() => !document.getElementById('turn-hint').hidden);
  check(hint0 && !hint1 && Math.abs(s.view.az) > 5 && /&view=-?\d/.test(s.hash), 'a drag turns the table; "drag to turn" goes; the address holds the view', JSON.stringify([s.view, s.hash]));
  const turnedHash = s.hash;
  await page.mouse.move(cv.x + cv.width / 2, cv.y + cv.height / 2);
  await page.mouse.wheel(0, -240);
  await page.waitForTimeout(900);
  s = await st();
  check(s.view.zoom !== 1 && s.hash !== turnedHash, 'the wheel zooms, and the address follows', JSON.stringify([s.view, s.hash]));
  await page.click('#reset-view');
  await page.waitForTimeout(1500);
  s = await st();
  check(near(s.view.az, 0, 0.5) && near(s.view.el, 55, 0.5) && near(s.view.zoom, 1, 0.01) && s.hash === '#g=237', 'Reset view brings the view the page opens with, and takes it out of the address', JSON.stringify([s.view, s.hash]));

  // ---- a pasted link ---------------------------------------------------------------------------------------------------
  await page.evaluate(() => { location.hash = '#g=3%2A4&cut=2&j=0.25&view=30/20/1.5'; });
  await page.waitForTimeout(500);
  s = await st();
  check(s.g === '3*4' && s.cut === 2 && s.cutName === 'Fan' && near(s.j, 0.25) && near(s.t, 0.5) && s.tile === 0 && near(s.view.az, 30, 0.2) && near(s.view.el, 20, 0.2) && near(s.view.zoom, 1.5, 0.01) && s.hash === '#g=3%2A4&cut=2&j=0.25&view=30/20/1.5',
    'a pasted link is read: orbifold, cut, place on the journey, view', JSON.stringify(s));
  await shot('07-link');
  await page.evaluate(() => { location.hash = '#g=∗237&j=0.3'; });
  await page.waitForTimeout(500);
  s = await st();
  check(s.g === '*237' && near(s.j, 0.3) && s.t === 0 && near(s.tile, 0.3) && s.hash === '#g=%2A237&j=0.3' && near(s.view.az, 0, 0.2) && near(s.view.el, 55, 0.2) && near(s.view.zoom, 1, 0.01),
    'a link typed with the star is read and rewritten for a viewer; with no view in it, the view is the one the page opens with', JSON.stringify(s));
  await page.evaluate(() => { location.hash = '#g=nothing'; });
  await page.waitForTimeout(300);
  s = await st();
  check(s.g === '*237' && near(s.j, 0.3) && s.hash === '#g=%2A237&j=0.3', 'a link that names no orbifold of the page leaves the picture alone', JSON.stringify(s));

  // ---- the kaleidoscope: the tile is the surface ---------------------------------------------------------------------------
  await page.evaluate(() => window.__folding.setOrbifold('*237'));
  s = await st();
  check(s.stop === 'pattern' && s.fold === 'Fold' && s.next === 'Tile', '∗237 opens on the pattern', JSON.stringify(s));
  [s, sec] = await timed(() => page.click('#fold-btn'));
  check(s.j === 0 && s.t === 0 && s.tile === 0 && s.foldDisabled && s.next === 'Tile' && s.shown === 1, `∗237: Fold folds the pattern along its mirrors onto the tile, which is the surface (${sec.toFixed(1)} s)`, JSON.stringify(s));
  [s, sec] = await timed(() => page.click('#next-btn'));
  check(s.stop === 'pattern' && s.tile === 1 && s.shown === s.copies, `∗237: Tile unfolds it again (${sec.toFixed(1)} s)`, JSON.stringify(s));

  // ---- every orbifold and cut: the whole journey, each frame finite ----------------------------------------------------------
  const all = await page.evaluate(() => {
    const F = window.__folding, out = [];
    for (const [id, cuts] of [['237', 3], ['2223', 3], ['3*4', 3], ['*237', 1]]) for (let c = 0; c < cuts; c++) {
      F.setOrbifold(id, c, 1);
      let bad = 0, frames = 0, worst = 0;
      for (let i = 0; i <= 120; i++) {
        const s = F.setJourney(i / 120), sc = F.scene();
        frames++;
        if (sc.nonFinite) bad++;
        const P = s.t === 0 && s.tile > 0 ? sc.T.pos : sc.pos;
        for (let k = 0; k < P.length; k += 97) if (!Number.isFinite(P[k])) { bad++; break; }
        worst = Math.max(worst, s.counters.drawMs);
      }
      out.push({ id, c, name: F.getState().cutName, frames, bad, worst: +worst.toFixed(1), errors: F.errors.length, tris: F.getState().stats ? F.getState().stats.triangles : 0 });
    }
    return out;
  });
  check(all.length === 10 && all.every((a) => a.bad === 0 && a.errors === 0 && a.frames === 121), 'every orbifold and cut: 121 places on the journey, all finite, no error', JSON.stringify(all));
  console.log('     slowest draw per orbifold and cut (ms): ' + all.map((a) => `${a.id} ${a.name} ${a.worst}`).join(', '));

  // ---- a viewer that frames the page is told the address ------------------------------------------------------------------------
  const host = await context.newPage();
  host.on('pageerror', (e) => { errors++; console.log('PAGE ERROR (host)', e.message); });
  // (the host is served from the page's own origin: Chrome refuses a frame from this computer inside a page from elsewhere)
  const hostHtml = `<!doctype html><title>host</title><script>window.__msgs = []; addEventListener('message', (e) => { if (e.data && e.data.type === 'ss-hash') window.__msgs.push(e.data.hash); });</script><iframe id="f" src="${B.url(PAGE)}#g=2223&cut=1" style="width:900px;height:640px;border:0"></iframe>`;
  await host.route('**/__host.html', (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: hostHtml }));
  await host.goto(B.url('__host.html'), { waitUntil: 'load' });
  const frame = await (await host.waitForSelector('#f')).contentFrame();
  await frame.waitForFunction(() => window.__folding && window.__folding.ready, null, { timeout: 15000 });
  await frame.evaluate(() => window.__folding.ready);
  await host.waitForTimeout(200);
  let msgs = await host.evaluate(() => window.__msgs.slice());
  check(msgs.length >= 1 && msgs[msgs.length - 1] === '#g=2223&cut=1', 'framed: the page tells its viewer the address it opened with', JSON.stringify(msgs));
  await frame.click('#orbifolds > .chip[data-id="3*4"]');
  await host.waitForTimeout(300);
  msgs = await host.evaluate(() => window.__msgs.slice());
  check(msgs[msgs.length - 1] === '#g=3%2A4' && msgs.every((h) => /^#[A-Za-z0-9_.=%&/-]*$/.test(h)), 'framed: a change is told, in the characters the viewer takes', JSON.stringify(msgs));
  await host.close();

  s = await st();
  check(errors === 0 && s.errors === 0, 'no console error, no page error', String(errors) + ' / ' + s.errors);
} finally { await B.close(); }
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
