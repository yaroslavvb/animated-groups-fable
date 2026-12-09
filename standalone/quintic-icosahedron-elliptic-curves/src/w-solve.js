// w-solve.js — step 10: the article's algorithm, run live. Choose B; the page goes B -> j -> the curve -> its periods
// by Gauss's mean -> tau -> z by Ramanujan's fraction -> the five roots, and lays them over the roots found by an
// ordinary numerical solver.

import { solve, rootsDirect, UNIT } from './math/quintic.js';
import { add, sub, scale, dist } from './math/complex.js';
import { Plane } from './views.js';
import { theme, draggable, discAt, words, crossAt, cx, cxSig, sig, el, disc, withPowers } from './ui.js';

const KEEP = [[[0, 0], 0.06], [[-1, 0], 0.035]];
function clear(w) {
  for (const [pin, keep] of KEEP) {
    const d = dist(w, pin);
    if (d < keep) w = d < 1e-12 ? [pin[0] + keep, 0] : add(pin, scale(sub(w, pin), keep / d));
  }
  return w;
}

export function mount(root) {
  const cvB = root.querySelector('[data-cv="b"]'), cvX = root.querySelector('[data-cv="x"]'), handleEl = root.querySelector('[data-handle]');
  const vals = {}; root.querySelectorAll('[data-v]').forEach((b) => { vals[b.dataset.v] = b; });
  let w = [0.5, 0], out = null, direct = [];

  const handle = draggable(handleEl, cvB.parentElement, {
    onMove(x, y) {
      const m = 12;
      w = clear(planeB.fromPx(Math.max(m, Math.min(planeB.w - m, x)), Math.max(m, Math.min(planeB.h - m, y))));
      update();
    },
  });

  function drawB(ctx, pl) {
    const t = theme();
    pl.axes(ctx);
    // where the recipe changes its mind about the order: the negative real axis
    const a = pl.toPx([pl.cx - pl.half * 1.2, 0]), o = pl.toPx([0, 0]), p1 = pl.toPx([-1, 0]);
    ctx.save(); ctx.strokeStyle = t.violet; ctx.lineWidth = 2; ctx.setLineDash([5, 5]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(o[0], o[1]); ctx.stroke(); ctx.restore();
    crossAt(ctx, o[0], o[1], 5, t.ink); crossAt(ctx, p1[0], p1[1], 5, t.ink);
    words(ctx, '0', o[0] + 11, o[1] + 13, { size: 13 });
    words(ctx, '−1/1728', p1[0], p1[1] + 17, { size: 12.5 });
    const q = pl.toPx(w);
    handle.place(q[0], q[1]);
    words(ctx, 'B', q[0] + 17, q[1] - 14, { size: 15, italic: true, weight: 700 });
  }

  function drawX(ctx, pl) {
    const t = theme(), r = pl.w < 200 ? 10 : 12;
    if (!out) return;
    const size = Math.max(...out.x.map((x) => Math.hypot(x[0], x[1])), ...direct.map((x) => Math.hypot(x[0], x[1])));
    if (!Number.isFinite(size) || size === 0) { words(ctx, 'no roots to show here', pl.w / 2, pl.h / 2, { color: t.muted }); return; }
    pl.half = size * 1.42;
    pl.axes(ctx);
    for (const x of direct) {
      const [px, py] = pl.toPx(x);
      ctx.save(); ctx.strokeStyle = t.ink; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(px, py, r + 4.5, 0, 2 * Math.PI); ctx.stroke(); ctx.restore();
    }
    out.x.forEach((x, i) => { const [px, py] = pl.toPx(x); if (Number.isFinite(px) && Number.isFinite(py)) discAt(ctx, px, py, i, r); });
  }

  const v = (s) => el('span', { class: 'v' }, ...withPowers(s)), lab = (s) => el('span', { class: 'lab' }, ...withPowers(s));
  const put = (k, ...parts) => { vals[k].textContent = ''; vals[k].append(...parts); };
  // a name and its value: kept on one line wherever a line is long enough for both
  const pair = (name, value) => el('span', { class: 'pair' }, lab(name), v(value));
  function tell() {
    put('1', pair('B = ', `(${cx(w, 3)}) / 1728`));
    if (!out) return;
    put('2', pair('j = 1728 + 1/B = ', cxSig(out.j, 5)), el('br'), lab('y² = 4x³ − g₂x − g₃ with '), pair('g₂ = ', cxSig(out.g2, 4)), lab(', '), pair('g₃ = ', cxSig(out.g3, 4)));
    const n1 = out.steps[0].length - 1, n2 = out.steps[1].length - 1, moved = dist(out.tauRaw, out.tau) > 1e-9;
    put('3', pair('ω₁ = ', cxSig(out.w1, 4)), lab(', '), pair('ω₂ = ', cxSig(out.w2, 4)), lab(` (${n1} and ${n2} steps of the mean)`), el('br'), pair('τ = ω₂/ω₁ = ', cx(out.tauRaw, 4)), ...(moved ? [lab(', moved by T and S '), pair('to ', cx(out.tau, 4))] : []));
    put('4', pair('q = e^2πiτ^ = ', cxSig(out.q, 3)), el('br'), pair('z = r(τ) = ', cx(out.z, 5)));
    const parts = out.x.map((x, i) => el('span', { class: 'xr' }, disc(i), v(cxSig(x, 4))));
    put('5', ...parts, el('br'), lab(out.residual > 0 ? `Put back into the equation, each one balances to ${Math.max(1, Math.min(16, Math.floor(-Math.log10(out.residual))))} digits.` : 'Put back into the equation, each one balances exactly.'));
  }

  function update() {
    const B = scale(w, UNIT);
    try { out = solve(B); direct = rootsDirect(B); } catch (_err) { out = null; direct = []; }
    planeB.draw(); planeX.draw(); tell();
  }
  const planeB = new Plane(cvB, { cx: -0.5, cy: 0, half: 1.78, onDraw: drawB });
  const planeX = new Plane(cvX, { half: 0.1, onDraw: drawX });
  update();
  return { planeB, get w() { return w; }, set w(val) { w = clear(val); update(); }, get out() { return out; }, get direct() { return direct; } };
}
