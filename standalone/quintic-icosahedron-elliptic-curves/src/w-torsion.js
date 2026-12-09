// w-torsion.js — step 6: the 25 points of order five on one torus, a basis (p, q) of them, and the point of the
// icosahedron that belongs to a primitive basis.

import { GROUP, CORNERS, EDGES, apply3, fromZ, indexOfRotation } from './math/ico.js';
import { rr } from './math/modular.js';
import { SL25, det5, mod5, rotationOfBasis } from './math/torsion.js';
import { Plane, Sphere, facing, bring } from './views.js';
import { theme, words } from './ui.js';

// one torus, of no special shape: its point r(tau) is well inside a triangle of the icosahedron
export const TAU = [0.27, 1.29];
const P0 = fromZ(rr(TAU));
// for each of the 60 rotations, one of the two primitive bases (rows p, q) that give it
const BASIS_OF = new Array(60).fill(null);
for (const e of SL25.values()) { const k = indexOfRotation(e.rot); if (k >= 0 && !BASIS_OF[k]) BASIS_OF[k] = e.m; }
const same = (a, b) => a && b && mod5(a[0] - b[0]) === 0 && mod5(a[1] - b[1]) === 0;
const pos = (a, b) => [(a * TAU[0] + b) / 5, (a * TAU[1]) / 5];

export function mount(root) {
  const cvT = root.querySelector('[data-cv="t"]'), cvS = root.querySelector('[data-cv="s"]'), say = root.querySelector('[data-say]');
  let p = [1, 0], q = [0, 1], cursor = null;

  const lit = () => (p && q && det5(p, q) === 1 ? indexOfRotation(rotationOfBasis(p, q)) : -1);

  function drawT(ctx, pl) {
    const t = theme(), r = pl.w < 200 ? 3 : 4;
    const px = (a, b) => pl.toPx(pos(a, b));
    // the cell and its grid of 25 small cells
    ctx.save(); ctx.lineCap = 'round';
    for (let k = 0; k <= 5; k++) {
      const rim = k === 0 || k === 5;
      ctx.strokeStyle = rim ? t.line : t.hair; ctx.lineWidth = rim ? 1.4 : 1;
      let a = px(k, 0), b = px(k, 5);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      a = px(0, k); b = px(5, k);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    }
    ctx.restore();
    const o = px(0, 0), one = px(0, 5), tau = px(5, 0);
    words(ctx, '0', o[0] - 9, o[1] + 11, { size: 12.5 });
    words(ctx, '1', one[0] + 9, one[1] + 11, { size: 12.5 });
    words(ctx, 'τ', tau[0] - 10, tau[1] - 8, { size: 14, italic: true });
    // the two arrows
    const arrow = (v, color) => {
      const e = px(v[0], v[1]), dx = e[0] - o[0], dy = e[1] - o[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, back = r + 5;
      ctx.save(); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(o[0], o[1]); ctx.lineTo(e[0] - ux * (back + 5), e[1] - uy * (back + 5)); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(e[0] - ux * back, e[1] - uy * back); ctx.lineTo(e[0] - ux * (back + 9) - uy * 4.5, e[1] - uy * (back + 9) + ux * 4.5); ctx.lineTo(e[0] - ux * (back + 9) + uy * 4.5, e[1] - uy * (back + 9) - ux * 4.5); ctx.closePath(); ctx.fill();
      ctx.restore();
    };
    if (p) arrow(p, t.accent);
    if (q) arrow(q, t.violet);
    // the 25 points
    for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) {
      const [x, y] = px(a, b), pt = [a, b], isP = same(p, pt), isQ = same(q, pt), zero = a === 0 && b === 0;
      const cand = p && !isP && det5(p, pt) === 1;
      ctx.beginPath(); ctx.arc(x, y, isP || isQ ? r + 3.5 : cand ? r + 1.5 : zero ? r + 0.5 : r, 0, 2 * Math.PI);
      ctx.fillStyle = isP ? t.accent : isQ || cand ? t.violet : zero ? t.ink : t.muted;
      ctx.globalAlpha = isP || isQ || zero ? 1 : cand ? 0.85 : 0.5; ctx.fill(); ctx.globalAlpha = 1;
      if (isP || isQ) { ctx.lineWidth = 2; ctx.strokeStyle = t.ground; ctx.stroke(); }
      if (isP) words(ctx, 'p', x + 13, y - 11, { size: 15, italic: true, color: t.accent, weight: 700 });
      if (isQ) words(ctx, 'q', x + 13, y - 11, { size: 15, italic: true, color: t.violet, weight: 700 });
    }
    if (cursor) { const [x, y] = px(cursor[0], cursor[1]); ctx.beginPath(); ctx.arc(x, y, r + 8, 0, 2 * Math.PI); ctx.lineWidth = 2; ctx.strokeStyle = t.ink; ctx.stroke(); }
  }

  function drawS(ctx, sp, VM) {
    const t = theme(), k = lit();
    for (const [i, j] of EDGES) sp.arc(ctx, CORNERS[i], CORNERS[j], { color: t.ink, width: 1.1, alpha: 0.4, VM });
    GROUP.elems.forEach((g, n) => {
      if (n === k) return;
      const s = sp.project(apply3(g, P0), VM);
      if (!s.front) return;
      ctx.beginPath(); ctx.arc(s.x, s.y, sp.w < 200 ? 2.6 : 3.3, 0, 2 * Math.PI); ctx.fillStyle = t.muted; ctx.fill();
    });
    if (k >= 0) {
      const s = sp.project(apply3(GROUP.elems[k], P0), VM);
      ctx.beginPath(); ctx.arc(s.x, s.y, 7.5, 0, 2 * Math.PI);
      ctx.fillStyle = s.front ? t.accent : t.ground; ctx.fill(); ctx.lineWidth = 2.2; ctx.strokeStyle = s.front ? t.ground : t.accent; ctx.stroke();
    }
  }

  function tell() {
    say.textContent = '';
    const line = (head, fine) => { say.append(head); if (fine) { const f = document.createElement('span'); f.className = 'fine'; f.textContent = fine; say.append(document.createElement('br'), f); } };
    if (!p) { line('Tap any point but 0: it will be p.'); return; }
    if (!q) { line('Now tap a second point, q.', 'The five larger points are the ones that make a primitive basis with this p.'); return; }
    const D = p[0] * q[1] - p[1] * q[0], d = det5(p, q), count = `From p round to q: ${String(D).replace('-', '−')} small cell${Math.abs(D) === 1 ? '' : 's'}`;
    if (d === 0) line('Not a basis: q is a multiple of p, and the two reach only five of the 25 points.');
    else if (d !== 1) line(`A basis, but not a primitive one. ${count}, which is ${d} more than a multiple of five, not 1.`);
    else line(`A primitive basis. ${count}${D === 1 ? '' : ', one more than a multiple of five'}.`, 'Its point of the icosahedron is the large dot on the right; −p, −q give the same point.');
  }

  const plane = new Plane(cvT, { cx: (1 + TAU[0]) / 2, cy: TAU[1] / 2, half: 0.79, onDraw: drawT });
  const f0 = facing(P0);
  const sphere = new Sphere(cvS, { yaw: f0.yaw - 0.3, pitch: f0.pitch + 0.2, onDraw: drawS });
  function redraw(follow = true) {
    plane.draw(); sphere.draw(); tell();
    const k = lit();
    if (follow && k >= 0) { const pt = apply3(GROUP.elems[k], P0); if (sphere.project(pt).depth < 0.25) bring(sphere, pt); }
  }

  function pick(pt) {
    if (pt[0] === 0 && pt[1] === 0) return;
    if (!p || q) { p = pt; q = null; } else if (!same(p, pt)) q = pt;
    redraw();
  }
  cvT.addEventListener('click', (e) => {
    const rect = cvT.getBoundingClientRect(), x = e.clientX - rect.left, y = e.clientY - rect.top;
    let best = null, bd = 26;
    for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) { const s = plane.toPx(pos(a, b)), d = Math.hypot(s[0] - x, s[1] - y); if (d < bd) { bd = d; best = [a, b]; } }
    cursor = null;
    if (best) pick(best); else plane.draw();
  });
  cvT.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [1, 0], ArrowDown: [-1, 0] }[e.key];
    if (step) { e.preventDefault(); const c = cursor || [0, 0]; cursor = [mod5(c[0] + step[0]), mod5(c[1] + step[1])]; plane.draw(); return; }
    if ((e.key === 'Enter' || e.key === ' ') && cursor) { e.preventDefault(); pick(cursor.slice()); }
  });
  cvT.addEventListener('blur', () => { if (cursor) { cursor = null; plane.draw(); } });

  // a tap on one of the 60 dots shows a basis that gives it
  sphere.onTap = (x, y) => {
    let best = -1, bd = 18;
    GROUP.elems.forEach((g, n) => { const s = sphere.project(apply3(g, P0)); if (!s.front) return; const d = Math.hypot(s.x - x, s.y - y); if (d < bd) { bd = d; best = n; } });
    if (best < 0 || !BASIS_OF[best]) return;
    const m = BASIS_OF[best];
    p = [m[0], m[1]]; q = [m[2], m[3]];
    redraw(false);
  };
  root.querySelector('[data-reset]').addEventListener('click', () => { p = [1, 0]; q = [0, 1]; cursor = null; redraw(); });
  tell();
  return { sphere, plane, pxOf: (a, b) => plane.toPx(pos(a, b)), get basis() { return [p, q]; }, get lit() { return lit(); } };
}
