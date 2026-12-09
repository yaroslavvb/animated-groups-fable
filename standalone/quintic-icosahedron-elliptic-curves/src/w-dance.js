// w-dance.js — step 1: move the number B, watch the five roots of Brioschi's quintic (the article's Figure 1).

import { Dance, loopSigma, loopGamma } from './math/quintic.js';
import { cycleText } from './math/ico.js';
import { Plane } from './views.js';
import { PAINTS, theme, animate, ease, placesRow, draggable, discAt, words, crossAt, reducedMotion, nw } from './ui.js';

const sample = (path, n = 240) => Array.from({ length: n + 1 }, (_x, k) => path(k / n));

export function mount(root) {
  const cvB = root.querySelector('[data-cv="b"]'), cvX = root.querySelector('[data-cv="x"]'), handleEl = root.querySelector('[data-handle]');
  const say = root.querySelector('[data-say]'), places = placesRow(root.querySelector('[data-places]'), 5);
  const d = new Dance(), sigmaPts = sample(loopSigma), gammaPts = sample(loopGamma);
  let trails = d.roots.map(() => []), bTrail = [], stop = null, lit = null;

  const handle = draggable(handleEl, cvB.parentElement, {
    onGrab() { if (stop) { stop(); stop = null; root.classList.remove('is-busy'); } lit = null; },
    onMove(x, y) {
      const m = 12, w = planeB.fromPx(Math.max(m, Math.min(planeB.w - m, x)), Math.max(m, Math.min(planeB.h - m, y)));
      leaveIfNeeded();
      try { d.moveTo(w, onStep); } catch (_err) { /* a step too fine to follow: stay */ }
      tell(); redraw();
    },
    onDrop: settle,
  });

  const planeB = new Plane(cvB, { cx: -0.5, cy: 0, half: 1.78, onDraw: drawB });
  const planeX = new Plane(cvX, { cx: 0, cy: 0, half: 0.108, onDraw: drawX });

  function drawB(ctx, pl) {
    const t = theme();
    pl.axes(ctx);
    pl.path(ctx, sigmaPts, { color: t.accent, width: lit === 'sigma' ? 3 : 1.6, alpha: lit === 'sigma' ? 0.9 : 0.5 });
    pl.path(ctx, gammaPts, { color: t.violet, width: lit === 'gamma' ? 3 : 1.6, alpha: lit === 'gamma' ? 0.9 : 0.5 });
    const s = pl.toPx(loopSigma(0.36)), g = pl.toPx(loopGamma(0.27));
    words(ctx, 'σ', s[0] + 9, s[1] - 9, { color: t.accent, size: 17, weight: 700, italic: true });
    words(ctx, 'γ', g[0] - 2, g[1] - 13, { color: t.violet, size: 17, weight: 700, italic: true });
    if (bTrail.length > 1) pl.path(ctx, bTrail, { color: t.ink, width: 2, alpha: 0.55 });
    const p0 = pl.toPx([0, 0]), p1 = pl.toPx([-1, 0]), h = pl.toPx(d.home);
    crossAt(ctx, p0[0], p0[1], 5, t.ink); crossAt(ctx, p1[0], p1[1], 5, t.ink);
    // on a small pane the handle at home covers the place right of 0, and the loop gamma runs just under -1/1728
    const small = pl.w < 230;
    words(ctx, '0', small ? p0[0] - 8 : p0[0] + 11, p0[1] + 13, { size: 13 });
    words(ctx, '−1/1728', p1[0], small ? p1[1] - 15 : p1[1] + 17, { size: 12.5 });
    ctx.save(); ctx.strokeStyle = t.muted; ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(h[0], h[1], 15, 0, 2 * Math.PI); ctx.stroke(); ctx.restore();
    if (!d.atHome) words(ctx, 'home', h[0], h[1] + 26, { size: 12, color: t.muted });
    const w = pl.toPx(d.w);
    handle.place(w[0], w[1]);
  }

  function drawX(ctx, pl) {
    const t = theme(), r = pl.w < 200 ? 10 : 12;
    pl.axes(ctx);
    d.places.forEach((p, j) => {
      const [x, y] = pl.toPx(p);
      ctx.save(); ctx.strokeStyle = t.muted; ctx.globalAlpha = 0.7; ctx.lineWidth = 1.3; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(x, y, r + 4, 0, 2 * Math.PI); ctx.stroke(); ctx.restore();
      const out = Math.hypot(p[0], p[1]) || 1;
      words(ctx, String(j + 1), x + (p[0] / out) * (r + 13), y - (p[1] / out) * (r + 13), { size: 11.5, color: t.muted, weight: 600 });
    });
    trails.forEach((tr, i) => pl.path(ctx, tr, { color: PAINTS[i].fill, width: 2.2, alpha: 0.75 }));
    d.roots.forEach((x, i) => { const [px, py] = pl.toPx(x); discAt(ctx, px, py, i, r); });
  }

  const redraw = () => { planeB.draw(); planeX.draw(); };
  const far = (a, b, eps) => !b || Math.hypot(a[0] - b[0], a[1] - b[1]) > eps;
  const onStep = () => {
    d.roots.forEach((x, i) => { if (far(x, trails[i][trails[i].length - 1], 0.0007)) trails[i].push(x.slice()); });
    if (far(d.w, bTrail[bTrail.length - 1], 0.012)) bTrail.push(d.w.slice());
  };
  const leave = () => {
    if (!d.atHome) return;
    trails = d.roots.map((x) => [x.slice()]); bTrail = [d.w.slice()];
  };

  function tell() {
    places.show(d.shuffle, !d.atHome);
    if (!d.atHome) { say.textContent = 'B is away from home, and the roots are on the move.'; return; }
    const c = cycleText(d.shuffle);
    if (c === 'no change') { say.textContent = 'B is home, and every root is in its own place.'; return; }
    const line = document.createElement('span');                 // one child: the paragraph is a flex box
    line.append('B is home again, but the roots have traded places: ', nw(c), '.');
    say.replaceChildren(line);
  }

  function settle() {
    if (d.nearHome()) { leaveIfNeeded(); d.goHome(onStep); }
    tell(); redraw();
  }
  function leaveIfNeeded() { if (d.atHome) leave(); }

  function run(name) {
    if (stop) { stop(); stop = null; }
    if (!d.atHome) d.goHome(onStep);
    const path = name === 'sigma' ? loopSigma : loopGamma;
    leave();
    lit = name;
    root.classList.add('is-busy');
    const finish = () => {
      d.goHome(onStep);
      stop = null; lit = null;
      root.classList.remove('is-busy');
      tell(); redraw();
    };
    if (reducedMotion()) { for (let k = 1; k <= 300; k++) d.moveTo(path(k / 300), onStep); finish(); return; }
    d.atHome = false;
    tell();
    stop = animate(name === 'sigma' ? 3600 : 5200, (t) => { d.moveTo(path(ease(t)), onStep); redraw(); }, finish);
  }

  root.querySelectorAll('[data-loop]').forEach((b) => b.addEventListener('click', () => run(b.dataset.loop)));
  root.querySelector('[data-reset]').addEventListener('click', () => {
    if (stop) { stop(); stop = null; }
    root.classList.remove('is-busy');
    d.reset(); trails = d.roots.map(() => []); bTrail = []; lit = null;
    tell(); redraw();
  });
  tell(); redraw();
  return { dance: d, planeB, planeX };
}
