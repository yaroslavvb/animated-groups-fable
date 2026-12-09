// w-point.js — step 4: a point of the round icosahedron gives five numbers in order, the roots of a Brioschi quintic
// (the article's Theorem 1 and Figure 4). The ball is coloured by B: hue is its direction, brightness its size.

import { atPoint, toZ, CORNERS, EDGES, GROUP, PERMS, apply3, rotation, axisAngle, cycleText } from './math/ico.js';
import { homePoint, UNIT } from './math/quintic.js';
import { vfe, OUT, hsl, RGB } from './math/fast.js';
import { Plane, Sphere, facing } from './views.js';
import { theme, animate, ease, draggable, discAt, words, cx, reducedMotion, nw, nwGap } from './ui.js';

const LOG1728 = Math.log(1728);
function shadeB(p, px, o) {
  vfe(p[0], p[1], p[2]);
  const arg = Math.PI + 5 * Math.atan2(OUT.vi, OUT.vr) - 2 * Math.atan2(OUT.ei, OUT.er);
  const logw = 2.5 * Math.log(OUT.vr * OUT.vr + OUT.vi * OUT.vi + 1e-300) - Math.log(OUT.er * OUT.er + OUT.ei * OUT.ei + 1e-300) + LOG1728;
  const f = logw / Math.LN2;
  const l = 0.5 + 0.19 * Math.atan(0.3 * logw) + 0.03 * (f - Math.floor(f) - 0.5);
  hsl(arg / (2 * Math.PI), 0.8, l);
  px[o] = RGB[0]; px[o + 1] = RGB[1]; px[o + 2] = RGB[2];
}

export function mount(root) {
  const cvS = root.querySelector('[data-cv="s"]'), cvX = root.querySelector('[data-cv="x"]'), handleEl = root.querySelector('[data-handle]');
  const say = root.querySelector('[data-say]'), orbitBtn = root.querySelector('[data-orbit]');
  const HOME = homePoint();
  let p = HOME.slice(), here = atPoint(p), places = here.x.map((x) => x.slice()), jumped = null, showOrbit = true, stop = null;

  const handle = draggable(handleEl, cvS.parentElement, {
    onGrab() { if (stop) { stop(); stop = null; } jumped = null; },
    onMove(x, y) { p = sphere.unproject(x, y, 0.97); jumped = null; here = atPoint(p); places = here.x.map((v) => v.slice()); update(true); },
  });
  const start = facing(p);
  const sphere = new Sphere(cvS, { yaw: start.yaw - 0.35, pitch: start.pitch + 0.25, shade: shadeB, onDraw: drawS, cap: 440 });
  const plane = new Plane(cvX, { half: 0.1, onDraw: drawX });
  cvS.parentElement.classList.add('is-ball');

  function drawS(ctx, sp, VM) {
    for (const [i, j] of EDGES) sp.arc(ctx, CORNERS[i], CORNERS[j], { color: '#ffffff', width: 1.1, alpha: 0.5, VM });
    if (showOrbit) {
      for (const g of GROUP.elems) {
        const s = sp.project(apply3(g, p), VM);
        if (!s.front) continue;
        ctx.beginPath(); ctx.arc(s.x, s.y, 3.6, 0, 2 * Math.PI);
        ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = '#1a1a1f'; ctx.stroke();
      }
    }
    const s = sp.project(p, VM);
    handle.place(s.x, s.y);
    handleEl.classList.toggle('is-back', !s.front);
  }

  function drawX(ctx, pl) {
    const t = theme(), r = pl.w < 200 ? 10 : 12, ok = here.x.every((x) => Number.isFinite(x[0]) && Number.isFinite(x[1]));
    if (!ok) { words(ctx, 'the numbers have run off to infinity', pl.w / 2, pl.h / 2, { color: t.muted, size: 13 }); return; }
    const size = Math.max(...here.x.map((x) => Math.hypot(x[0], x[1])), ...places.map((x) => Math.hypot(x[0], x[1])));
    pl.half = size * 1.42;
    pl.axes(ctx);
    // rings at the powers of ten, so that the scale can be read
    const [x0, y0] = pl.toPx([0, 0]);
    for (let k = Math.floor(Math.log10(size * 1.3)); k >= Math.floor(Math.log10(size * 1.3)) - 1; k--) {
      const rad = Math.pow(10, k) * pl.scale;
      if (rad < 14) continue;
      ctx.save(); ctx.strokeStyle = t.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x0, y0, rad, 0, 2 * Math.PI); ctx.stroke(); ctx.restore();
      words(ctx, k >= 0 ? String(Math.pow(10, k)) : (Math.pow(10, k)).toFixed(-k), x0 + rad * 0.7071 + 4, y0 + rad * 0.7071 + 9, { size: 11, color: t.muted, weight: 500, align: 'left' });
    }
    if (jumped) places.forEach((q, j) => {
      const [x, y] = pl.toPx(q);
      ctx.save(); ctx.strokeStyle = t.muted; ctx.globalAlpha = 0.8; ctx.lineWidth = 1.3; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(x, y, r + 4, 0, 2 * Math.PI); ctx.stroke(); ctx.restore();
      const out = Math.hypot(q[0], q[1]) || 1;
      let lx = x + (q[0] / out) * (r + 13), ly = y - (q[1] / out) * (r + 13);
      if (lx < 7 || ly < 8 || lx > pl.w - 7 || ly > pl.h - 8) { lx = x - (q[0] / out) * (r + 13); ly = y + (q[1] / out) * (r + 13); }   // no room outward: inward
      words(ctx, String(j + 1), lx, ly, { size: 11.5, color: t.muted, weight: 600 });
    });
    here.x.forEach((x, i) => { const [px, py] = pl.toPx(x); discAt(ctx, px, py, i, r); });
  }

  function tell() {
    const w = [here.B[0] / UNIT, here.B[1] / UNIT], z = toZ(p);
    const head = jumped ? ['Same B, the same five roots, in a new order: ', nw(jumped), '.'] : ['Each point gives five numbers in order: the roots of the quintic with this B.'];
    say.innerHTML = '';
    say.append(...head, document.createElement('br'));
    const fine = document.createElement('span');
    fine.className = 'fine';
    fine.append(nwGap(`z = ${cx(z, 3)}`), ' ', nw(`B = (${cx(w, 3)}) / 1728`));
    say.append(fine);
  }
  const update = (quick) => { here = atPoint(p); if (quick) sphere.drawQuick(); else sphere.draw(); plane.draw(); tell(); };

  sphere.onTurn = () => { plane.draw(); };

  // a tap on one of the 60 dots: the point goes there by the rotation that carries it
  sphere.onTap = (x, y) => {
    if (!showOrbit || stop) return;
    let best = -1, bd = 18;
    GROUP.elems.forEach((g, k) => {
      if (k === 0) return;
      const s = sphere.project(apply3(g, p));
      if (!s.front) return;
      const dd = Math.hypot(s.x - x, s.y - y);
      if (dd < bd) { bd = dd; best = k; }
    });
    if (best < 0) return;
    const g = GROUP.elems[best], { axis, angle } = axisAngle(g), from = p.slice();
    places = atPoint(from).x.map((v) => v.slice());
    // x_{g(i)}(g p) = x_i(p): the number i ends where the number g^-1(i) was
    const inv = PERMS[best].slice(); PERMS[best].forEach((to, i) => { inv[to] = i; });
    jumped = cycleText(inv);
    const finish = () => { p = apply3(g, from); stop = null; root.classList.remove('is-busy'); update(false); };
    if (reducedMotion()) { finish(); return; }
    root.classList.add('is-busy');
    const label = jumped; jumped = null;
    stop = animate(1500, (t) => { p = apply3(rotation(axis, angle * ease(t)), from); jumped = t >= 1 ? label : null; here = atPoint(p); sphere.drawQuick(); plane.draw(); }, () => { jumped = label; finish(); });
  };

  orbitBtn.addEventListener('click', () => { showOrbit = !showOrbit; orbitBtn.setAttribute('aria-pressed', String(showOrbit)); sphere.draw(); });
  root.querySelector('[data-reset]').addEventListener('click', () => {
    if (stop) { stop(); stop = null; }
    root.classList.remove('is-busy');
    p = HOME.slice(); jumped = null; here = atPoint(p); places = here.x.map((v) => v.slice());
    const f = facing(p); sphere.yaw = f.yaw - 0.35; sphere.pitch = f.pitch + 0.25;
    update(false);
  });
  update(false);
  // for the check script: where the 60 dots are on the picture (the near ones), and the B of the point
  const orbitPx = () => GROUP.elems.map((g, k) => { const s = sphere.project(apply3(g, p)); return s.front && k ? [s.x, s.y, k] : null; }).filter(Boolean);
  return { sphere, orbitPx, get point() { return p; }, get B() { return here.B; }, get x() { return here.x; } };
}
