#!/usr/bin/env node
// check.mjs — the shell's own browser check of a build of PQRS kernel fields (default dev/shell/index.html), through
// the job's browser door (tools/browser.mjs). What the shell owns, and nothing of the gate's jump films:
//   layout    desktop 1280 x 900 (everything in the first screen; Pattern | Surface | Kernel, cards under them) and
//             phone 390 x 844 (panes side by side, cards, then the panel); nothing wider than the screen; 44 px targets
//   shell     the presets and the typed field (each opens inside the region, its cut on its track), a refusal moves nothing
//   press     a press without a move on another card's slider changes no pixel of either pane and no card text
//   look      a look chip and a panel slider: both panes are redrawn (pixels, or the stand-ins' counters), the cards
//             not at all; the look and the lines go into the address, and a reload of that address shows them
//   play      Play turns the Twist; a press on another card's slider stops it; off its track, Play first glides on
//   tutorial  six sections, the formulas typeset, no error
//   node dev/shell/check.mjs [page path in the worktree] [--out dir]
import { openBrowser } from '../../tools/browser.mjs';
import { viewportOf, newPage, settle, setRange, pressRange } from '../../tools/pagekit.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const args = process.argv.slice(2);
const argOf = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const pagePath = args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1] === '--out')) || 'standalone/pqrs-kernel-fields/dev/shell/index.html';
const out = resolve(argOf('--out', '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/shell/check'));
mkdirSync(out, { recursive: true });
let fails = 0;
const lines = [];
const say = (s) => { console.log(s); lines.push(s); };
const ok = (cond, what, extra = '') => { say(`${cond ? 'ok  ' : 'FAIL'} ${what}${extra ? '  ' + extra : ''}`); if (!cond) fails++; };

// in the page: a fingerprint of both panes' pixels and of the cards' DOM, kept to compare with the next one
const SNAP = () => {
  const P = window.__pqrs, a = P.patternPixels(), b = P.surfacePixels();
  const sum = (img) => { let h = 2166136261 >>> 0; const d = img.data; for (let i = 0; i < d.length; i += 4) { h = Math.imul(h ^ d[i] ^ (d[i + 1] << 8) ^ (d[i + 2] << 16), 16777619) >>> 0; } return h; };
  const prev = window.__snap || null, diff = (x, y) => { if (!x || x.width !== y.width || x.height !== y.height) return -1; let n = 0; for (let i = 0; i < x.data.length; i += 4) if (x.data[i] !== y.data[i] || x.data[i + 1] !== y.data[i + 1] || x.data[i + 2] !== y.data[i + 2]) n++; return n / (x.width * x.height); };
  // the cards as they are SEEN: their text, every slider's value and range and track (data-active, data-value and
  // other bookkeeping attributes that nothing styles are left out, as pillows' check does)
  const seen = (root) => Array.from(root.querySelectorAll('.pq-card')).map((c) => [c.textContent, c.dataset.off || '', ...Array.from(c.querySelectorAll('input')).map((i) => [i.value, i.min, i.max, i.style.getPropertyValue('--t0'), i.style.getPropertyValue('--t1'), i.getAttribute('aria-valuetext')].join(','))].join('|')).join('||');
  const snap = { pat: a, surf: b, cards: seen(document.getElementById('cards')), panel: document.getElementById('kf-panel').innerHTML };
  window.__snap = snap;
  return { patSum: sum(a), surfSum: sum(b), patDiff: prev ? diff(prev.pat, a) : null, surfDiff: prev ? diff(prev.surf, b) : null, cardsSame: prev ? prev.cards === snap.cards : null, panelSame: prev ? prev.panel === snap.panel : null, W: a.width, H: a.height };
};
const card = (key, which) => `#cards .pq-card[data-key="${key}"] input[type="range"] >> nth=${which === 'tw' ? 1 : 0}`;

const B = await openBrowser();
say(`browser: ${B.where}; page: ${pagePath}`);
try {
  // ---------------------------------------------------------------- layout, desktop and phone
  for (const vpName of ['desktop', 'phone']) {
    const vp = viewportOf(vpName), errors = [];
    const { page, ctx } = await newPage(B.browser, vp, { errors, preserve: true });
    await page.goto(B.url(pagePath));
    await settle(page, 1200);
    const lay = await page.evaluate(() => {
      const r = (sel) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }; };
      const small = [];
      for (const e of document.querySelectorAll('button, input, .pq-card-head')) {
        if (e.closest('[hidden]') || e.hidden) continue;
        const b = e.getBoundingClientRect();
        if (b.width === 0 && b.height === 0) continue;
        // a checkbox inside its label: the label is the target
        const target = e.type === 'checkbox' && e.closest('label') ? e.closest('label').getBoundingClientRect() : b;
        if (target.height < 43.5 || target.width < 43.5) small.push(`${e.id || e.dataset.k || e.dataset.style || e.dataset.palette || e.dataset.look || e.className || e.tagName}:${Math.round(target.width)}x${Math.round(target.height)}`);
      }
      const wide = [];
      for (const e of document.querySelectorAll('body *')) { const b = e.getBoundingClientRect(); if (b.right > window.innerWidth + 0.5 && b.width > 0 && !e.closest('[hidden]')) wide.push(`${e.id || e.className || e.tagName}:${Math.round(b.right)}`); }
      return { sw: document.documentElement.scrollWidth, iw: window.innerWidth, sh: document.documentElement.scrollHeight, ih: window.innerHeight,
        pat: r('#pane2'), surf: r('#pane'), panel: r('#kf-panel'), cards: r('#cards'), foot: r('.foot'), small, wide: wide.slice(0, 8),
        fieldFont: getComputedStyle(document.getElementById('sig-in')).fontSize, stubs: window.__pqrs.stubs, notes: window.__pqrs.notes() };
    });
    say(`--- ${vpName}: ${JSON.stringify(lay)}`);
    ok(errors.length === 0, `${vpName}: no page or console error`, errors.slice(0, 3).join(' | '));
    ok(lay.sw <= lay.iw, `${vpName}: nothing wider than the screen`, lay.wide.join(' '));
    ok(lay.pat.y === lay.surf.y && lay.surf.x > lay.pat.x + lay.pat.w - 1 && Math.abs(lay.pat.w - lay.surf.w) <= 1, `${vpName}: the two panes side by side, equally wide`);
    ok(lay.small.length === 0, `${vpName}: every control at least 44 x 44 px`, lay.small.join(' '));
    ok(lay.fieldFont === '16px', `${vpName}: the typed field's text is 16 px (no zoom on iOS)`);
    if (vpName === 'desktop') {
      ok(lay.panel.x >= lay.surf.x + lay.surf.w && lay.panel.y === lay.pat.y && lay.panel.h === lay.pat.h, 'desktop: the panel right of the panes, as tall as they are', JSON.stringify(lay.panel));
      ok(lay.cards.y > lay.pat.y + lay.pat.h && lay.cards.y + lay.cards.h <= lay.ih, 'desktop: the cards under the panes, all in the first screen', `${lay.cards.y + lay.cards.h} of ${lay.ih}`);
      ok(lay.sh <= lay.ih + 1, 'desktop: the whole Play tab in one screen', `${lay.sh}`);
    } else {
      ok(lay.cards.y > lay.pat.y + lay.pat.h && lay.panel.y > lay.cards.y + lay.cards.h - 1, 'phone: the cards under the panes, the panel under the cards');
    }
    await page.screenshot({ path: resolve(out, `${vpName}.png`) });
    if (vpName === 'phone') { await ctx.close(); continue; }

    // ---------------------------------------------------------------- the shell: presets, the typed field
    for (const sig of ['2222', '2223', '2345', '4444', '3333']) {
      await page.click(`.chip[data-sig="${sig}"]`);
      await settle(page, 150);
      const s = await page.evaluate(() => { const P = window.__pqrs, st = P.state(), r = P.ranges(), i = ['01|23', '02|13', '03|12'].indexOf(st.key); return { k: st.k, allowed: st.allowed, off: r[i] && r[i].off, pressed: document.querySelector('.chip[aria-pressed="true"]').dataset.sig, notes: P.notes().length }; });
      ok(s.k === sig && s.pressed === sig && s.allowed && !s.off, `preset ${sig} opens inside the region, its cut on its track`, JSON.stringify(s));
    }
    await page.fill('#sig-in', '2346');
    await settle(page, 150);
    let s = await page.evaluate(() => window.__pqrs.state().k);
    ok(s === '2346', 'the typed field opens 2346');
    await page.fill('#sig-in', '23x');
    await settle(page, 100);
    const pop = await page.evaluate(() => ({ k: window.__pqrs.state().k, pop: !document.getElementById('sig-pop').hidden }));
    ok(pop.k === '2346' && pop.pop, 'a refusal says why and moves nothing');
    await page.fill('#sig-in', '');
    await page.click('.chip[data-sig="3333"]');
    await settle(page, 300);

    // ---------------------------------------------------------------- a press without a move changes nothing
    await setRange(page, card('01|23', 'tw'), 0.07);                        // a first move (the hints go, as a reader's would)
    await settle(page, 1500);                                               // (the Surface pane eases its camera after a move)
    await page.evaluate(SNAP);
    for (const key of ['02|13', '03|12', '01|23']) {
      const pr = await pressRange(page, card(key, 'tw'));
      await settle(page, 300);
      const d = await page.evaluate(SNAP), st = await page.evaluate(() => window.__pqrs.state().key);
      ok(!pr.moved && d.patDiff === 0 && d.surfDiff === 0 && d.cardsSame, `a press on ${key}'s Twist: not one pixel of either pane, no card text changes (the cut is now ${st})`, JSON.stringify({ moved: pr.moved, patDiff: d.patDiff, surfDiff: d.surfDiff, cardsSame: d.cardsSame }));
    }

    // ---------------------------------------------------------------- the look: both panes, nothing else; the address
    await page.evaluate(SNAP);
    const before = await page.evaluate(() => ({ looks: window.__pqrs.glue.looks, fields: window.__pqrs.pane().fields, hash: location.hash }));
    await page.click('#kf-panel button[data-look="wells"]');
    await settle(page, 300);
    let d = await page.evaluate(SNAP);
    const after = await page.evaluate(() => ({ looks: window.__pqrs.glue.looks, fields: window.__pqrs.pane().fields, hash: location.hash, look: window.__pqrs.look(), pressed: document.querySelector('#kf-panel button[data-look][aria-pressed="true"]')?.dataset.look }));
    const stub = lay.stubs.includes('pattern/glue.js');
    const redrawn = stub ? after.looks > before.looks && after.fields > before.fields : d.patDiff > 0.05 && d.surfDiff > 0.005;
    ok(redrawn && d.cardsSame, 'a look chip (Rippling Wells) redraws both panes and no card', JSON.stringify({ patDiff: d.patDiff, surfDiff: d.surfDiff, cardsSame: d.cardsSame, ...(stub ? { looks: [before.looks, after.looks], fields: [before.fields, after.fields] } : {}) }));
    ok(after.look.style === 'contours' && after.pressed === 'wells' && /st=contours/.test(after.hash) && /w=1\.2/.test(after.hash), 'the look is in the address', after.hash);
    await setRange(page, '#kf-panel input[data-k="alpha"]', 2.75);
    await settle(page, 300);
    d = await page.evaluate(SNAP);
    const a2 = await page.evaluate(() => ({ alpha: window.__pqrs.look().alpha, hash: location.hash, out: document.querySelector('#kf-panel input[data-k="alpha"]').closest('.kf-srow').querySelector('output').textContent }));
    ok(a2.alpha === 2.75 && a2.out === '2.75' && /a=2\.75/.test(a2.hash) && d.cardsSame, 'Decay to 2.75: the number, the address; no card changes', JSON.stringify(a2));
    await page.click('label[for="kf-lines"]');
    await settle(page, 200);
    const ln = await page.evaluate(() => ({ lines: window.__pqrs.lines(), glue: window.__pqrs.glue.lines, hash: location.hash }));
    ok(ln.lines && ln.glue && /ln=1/.test(ln.hash), 'the Partition lines box: on, told to the Pattern pane, in the address', ln.hash);
    // a reload of the address shows the same look, lines and orbifold
    const hash = ln.hash;
    await page.goto(B.url(pagePath + hash));
    await settle(page, 900);
    const re = await page.evaluate(() => ({ look: window.__pqrs.look(), lines: window.__pqrs.lines(), boxed: document.getElementById('kf-lines').checked, hash: location.hash, slider: Number(document.querySelector('#kf-panel input[data-k="alpha"]').value), style: document.querySelector('#kf-panel [data-style][aria-pressed="true"]')?.dataset.style }));
    ok(re.hash === hash && re.look.alpha === 2.75 && re.look.style === 'contours' && re.lines && re.boxed && re.slider === 2.75 && re.style === 'contours', 'a reload of that address shows the same look and lines', JSON.stringify(re));
    await page.click('#kf-reset');
    await settle(page, 200);
    const rs = await page.evaluate(() => ({ look: window.__pqrs.look(), hash: location.hash }));
    ok(rs.look.style === 'print' && rs.look.alpha === 2.1 && !/[#&](st|pal|a|w|b|mu)=/.test(rs.hash), 'the reset: the opening look, gone from the address', rs.hash);

    // ---------------------------------------------------------------- Play
    await page.goto(B.url(pagePath + '#'));
    await settle(page, 900);
    const tw0 = await page.evaluate(() => window.__pqrs.state().tw);
    await page.click('#cards .pq-card[data-key="01|23"] .pq-play');
    await page.waitForTimeout(1200);
    const p1 = await page.evaluate(() => ({ key: window.__pqrs.play(), tw: window.__pqrs.state().tw, pressed: document.querySelector('#cards .pq-card[data-key="01|23"] .pq-play').getAttribute('aria-pressed') }));
    ok(p1.key === '01|23' && p1.pressed === 'true' && Math.abs(p1.tw - tw0) > 0.05, 'Play turns the Twist', JSON.stringify({ tw0, ...p1 }));
    await pressRange(page, card('02|13', 'L'));
    await settle(page, 200);
    const p2 = await page.evaluate(() => window.__pqrs.play());
    ok(p2 === null, 'a press on another card\'s slider stops Play');
    // off its track: find a card that another card's Twist carries off its track, then Play it
    const off = await page.evaluate(async () => {
      const P = window.__pqrs, keys = ['01|23', '02|13', '03|12'];
      for (const key of keys) for (const Lf of [0.0, 1.0, 0.5]) for (let t = -0.5; t <= 0.5; t += 0.05) {
        P.open('3333');
        const r = P.ranges()[keys.indexOf(key)];
        P.set({ L: r.track[0] + Lf * (r.track[1] - r.track[0]) }, { key });
        P.set({ tw: t }, { key });
        const offs = P.ranges().map((x, i) => (x.off ? keys[i] : null)).filter(Boolean);
        if (offs.length) return { key, t, off: offs[0], dom: document.querySelector(`#cards .pq-card[data-key="${offs[0]}"]`).dataset.off };
      }
      return null;
    });
    if (!off) say('note: no card was found off its track on 3333 (the region may make that impossible there)');
    else {
      ok(off.dom === '1', `a card carried off its track says so (data-off) (${off.off}, moved by ${off.key}'s Twist ${off.t.toFixed(2)})`);
      await page.click(`#cards .pq-card[data-key="${off.off}"] .pq-play`);
      await page.waitForTimeout(700);
      const g = await page.evaluate((k) => ({ play: window.__pqrs.play(), off: window.__pqrs.ranges()[['01|23', '02|13', '03|12'].indexOf(k)].off, dom: document.querySelector(`#cards .pq-card[data-key="${k}"]`).dataset.off }), off.off);
      ok(g.play === off.off && !g.off && g.dom === '0', 'Play on that card first glides its Length onto its track, then plays', JSON.stringify(g));
      await page.click(`#cards .pq-card[data-key="${off.off}"] .pq-play`);
    }

    // ---------------------------------------------------------------- the Tutorial tab
    await page.click('#tab-tutorial');
    await settle(page, 300);
    const tut = await page.evaluate(() => ({ secs: document.querySelectorAll('#tutorial .tut-sec').length, svgs: document.querySelectorAll('#tutorial svg').length, play: document.getElementById('play').hidden, tex: /\\\(|\\\[/.test(document.getElementById('tutorial').textContent) }));
    ok(tut.secs === 6 && tut.svgs > 40 && tut.play && !tut.tex, 'the Tutorial: six sections, every formula typeset', JSON.stringify(tut));
    await page.screenshot({ path: resolve(out, 'tutorial.png'), fullPage: true });
    ok(errors.length === 0, 'desktop: still no page or console error at the end', errors.slice(0, 3).join(' | '));
    await ctx.close();
  }
} finally { await B.close(); }
say(fails ? `${fails} check(s) FAILED` : 'all checks passed');
writeFileSync(resolve(out, 'check.txt'), lines.join('\n') + '\n');
process.exit(fails ? 1 : 0);
