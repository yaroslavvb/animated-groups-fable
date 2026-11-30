#!/usr/bin/env node
// shots.mjs — the shell's pictures and layout numbers of a build (default dev/shell/index.html), through the job's
// browser door (tools/browser.mjs: a Chrome of the pool on the mini, else one on this Mac).
//   node dev/shell/shots.mjs [page path in the worktree] [--hash '#k=2345'] [--out <dir>] [--name <prefix>] [--tutorial]
//                            [--viewports desktop,phone,1024x768@2,834x1194@2] [--dark]
// Desktop 1280 x 900 and phone 390 x 844: a whole-page picture and the first screen of each, the layout numbers
// (panes, panel, cards, tap targets under 44 px, anything wider than the screen), page and console errors.
import { openBrowser } from '../../tools/browser.mjs';
import { viewportOf, newPage, settle } from '../../tools/pagekit.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const args = process.argv.slice(2);
const argOf = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const pagePath = args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--') && !['--tutorial'].includes(args[i - 1]))) || 'standalone/pqrs-kernel-fields/dev/shell/index.html';
const hash = argOf('--hash', ''), name = argOf('--name', 'shell'), tutorial = args.includes('--tutorial');
const out = resolve(argOf('--out', '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/shell/shots'));
mkdirSync(out, { recursive: true });

const B = await openBrowser();
const report = { where: B.where, page: pagePath, hash, views: {} };
try {
  for (const vpName of (argOf('--viewports', 'desktop,phone')).split(',')) {
    const vp = viewportOf(vpName), errors = [];
    const { page, ctx } = await newPage(B.browser, vp, { errors, dark: args.includes('--dark') });
    await page.goto(B.url(pagePath + (tutorial ? '#tutorial' : hash)));
    await settle(page, 1200);
    const lay = await page.evaluate(() => {
      const r = (sel) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
      const small = [];
      for (const e of document.querySelectorAll('button, input, .pq-card-head')) {
        if (e.closest('[hidden]') || e.hidden) continue;
        const b = e.getBoundingClientRect();
        if (b.width === 0 && b.height === 0) continue;
        if (b.height < 43.5 || b.width < 43.5) small.push(`${e.id || e.dataset.k || e.dataset.style || e.dataset.palette || e.dataset.look || e.className || e.tagName}:${Math.round(b.width)}x${Math.round(b.height)}`);
      }
      const wide = [];
      for (const e of document.querySelectorAll('body *')) { const b = e.getBoundingClientRect(); if (b.right > window.innerWidth + 0.5 && b.width > 0 && !e.closest('[hidden]') && !e.closest('.mjx-d')) wide.push(`${e.id || e.className || e.tagName}:${Math.round(b.right)}`); }
      const P = window.__pqrs;
      return {
        sw: document.documentElement.scrollWidth, iw: window.innerWidth, sh: document.documentElement.scrollHeight, ih: window.innerHeight,
        pane2: r('#pane2'), pane: r('#pane'), panel: r('#kf-panel'), cards: r('#cards'), patWrap: r('#pat-wrap'), surfWrap: r('#surf-wrap'),
        cardRects: Array.from(document.querySelectorAll('.pq-card')).map((e) => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; }),
        small, wide: wide.slice(0, 10), stubs: P ? P.stubs : null, state: P ? { k: P.state().k, hash: P.state().hash, look: P.state().look } : null,
        syms: Array.from(document.querySelectorAll('#kf-panel .kf-slabel')).map((e) => e.textContent + '|' + (e.querySelector('svg') ? 'svg' : 'text')),
      };
    });
    report.views[vpName] = { ...lay, errors };
    await page.screenshot({ path: resolve(out, `${name}-${vpName}.png`) });
    await page.screenshot({ path: resolve(out, `${name}-${vpName}-full.png`), fullPage: true });
    await ctx.close();
  }
} finally { await B.close(); }
writeFileSync(resolve(out, `${name}.json`), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1));
