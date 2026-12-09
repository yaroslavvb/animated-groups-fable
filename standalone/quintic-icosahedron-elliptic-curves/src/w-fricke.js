// w-fricke.js — step 8: Ramanujan's fraction r carries the upper half-plane, cut into triangles by the moves
// T: tau -> tau + 1 and S: tau -> -1/tau, onto the icosahedron cut into its 120 triangles (the article's Figures 5, 6).
// Both pictures are shaded by one rule, the sign of the imaginary part of j (left) and of J (right); j = J(r).

import { CORNERS, EDGE_MIDS, FACE_MIDS, ALPHA, fromZ } from './math/ico.js';
import { rr } from './math/modular.js';
import { vfe, OUT } from './math/fast.js';
import { Sphere, bring, facing } from './views.js';
import { theme, onTheme, sharp, begin, animate, ease, draggable, words, markAt, cx, reducedMotion, nw, nwGap } from './ui.js';

const SPAN = 5;                                          // the picture shows -2.5 < Re tau < 2.5: one full period of r
const tonesOf = (t) => (t.dark ? [[52, 52, 62], [26, 26, 31], [38, 38, 45]] : [[214, 214, 223], [251, 251, 253], [232, 232, 238]]);
let TONES = null;
function shadeJ(p, px, o) {
  vfe(p[0], p[1], p[2]);
  const a = 3 * Math.atan2(OUT.fi, OUT.fr) - 5 * Math.atan2(OUT.vi, OUT.vr), c = Math.sin(a) > 0 ? TONES[0] : TONES[1];
  px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2];
}
const nearest = (list, p) => { let best = list[0], bd = -Infinity; for (const m of list) { const d = m[0] * p[0] + m[1] * p[1] + m[2] * p[2]; if (d > bd) { bd = d; best = m; } } return best; };
const wrap = (x) => x - SPAN * Math.floor((x + SPAN / 2) / SPAN);

// the triangle of the half-plane that holds tau, as a closed chain of points
function triangleOf(tau) {
  let a = 1, b = 0, c = 0, d = 1, x = tau[0], y = tau[1];
  for (let it = 0; it < 80; it++) {
    const n = Math.round(x);
    if (n !== 0) { x -= n; a -= n * c; b -= n * d; }
    const r2 = x * x + y * y;
    if (r2 >= 1) break;
    x = -x / r2; y /= r2; [a, b, c, d] = [-c, -d, a, b];
  }
  const sgn = x >= 0 ? 1 : -1, pts = [];
  for (let k = 0; k <= 26; k++) pts.push([0, Math.exp(Math.log(400) * (1 - k / 26))]);                       // down the middle line to i
  for (let k = 1; k <= 8; k++) { const ang = Math.PI / 2 - (Math.PI / 6) * k / 8; pts.push([sgn * Math.cos(ang), Math.sin(ang)]); }   // along the unit circle
  for (let k = 1; k <= 26; k++) pts.push([sgn * 0.5, Math.sqrt(0.75) * Math.exp(Math.log(400 / Math.sqrt(0.75)) * k / 26)]);          // up the side line
  // back by the inverse of the matrix: u -> (d u - b) / (-c u + a)
  return pts.map(([u, v]) => { const nr = d * u - b, ni = d * v, dr = -c * u + a, di = -c * v, m = dr * dr + di * di; return [(nr * dr + ni * di) / m, (ni * dr - nr * di) / m]; });
}

export function mount(root) {
  const cvH = root.querySelector('[data-cv="h"]'), cvS = root.querySelector('[data-cv="s"]'), handleEl = root.querySelector('[data-handle]'), say = root.querySelector('[data-say]');
  let tau = [-0.36, 1.52], note = '', stop = null, buf = null, bufKey = '';
  TONES = tonesOf(theme());
  onTheme(() => { TONES = tonesOf(theme()); bufKey = ''; drawH(); });

  const W = () => cvH.clientWidth, H = () => cvH.clientHeight, S = () => W() / SPAN, top = () => H() / S();
  const toPx = (t) => [(t[0] + SPAN / 2) * S(), H() - t[1] * S()];
  const P = () => fromZ(rr(tau));

  function tessellate() {
    const w = cvH.width, h = cvH.height, key = `${w}x${h}`;
    if (buf && bufKey === key) return;
    if (!buf) buf = document.createElement('canvas');
    buf.width = w; buf.height = h; bufKey = key;
    const bctx = buf.getContext('2d'), img = bctx.createImageData(w, h), px = img.data, s = w / SPAN, [A, B, M] = TONES;
    for (let j = 0; j < h; j++) {
      const im = (h - j - 0.5) / s;
      for (let i = 0; i < w; i++) {
        let x = (i + 0.5) / s - SPAN / 2, y = im, it = 0;
        for (; it < 30; it++) { x -= Math.round(x); const r2 = x * x + y * y; if (r2 >= 1) break; x = -x / r2; y /= r2; }
        const c = it >= 30 ? M : x < 0 ? A : B, o = 4 * (j * w + i);
        px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = 255;
      }
    }
    bctx.putImageData(img, 0, 0);
  }

  function drawH() {
    if (!cvH.width) return;
    tessellate();
    const ctx = begin(cvH), t = theme(), w = W(), h = H();
    ctx.drawImage(buf, 0, 0, w, h);
    // the triangle of tau, and its copies a whole period away
    const tri = triangleOf(tau);
    ctx.save(); ctx.fillStyle = t.accent; ctx.globalAlpha = 0.5;
    for (const shift of [-SPAN, 0, SPAN]) {
      ctx.beginPath();
      tri.forEach((u, k) => { const [x, y] = toPx([u[0] + shift, u[1]]); if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    for (let n = -2; n <= 2; n++) words(ctx, String(n).replace('-', '−'), toPx([n, 0])[0], h - 4, { size: 11.5, color: t.muted, weight: 600, base: 'bottom' });
    const shown = [wrap(tau[0]), Math.min(tau[1], top() - 0.09)], [x, y] = toPx(shown);
    handle.place(x, y);
    words(ctx, 'τ', x + 17, y - 14, { size: 16, italic: true, weight: 700 });
  }

  function drawS(ctx, sp, VM) {
    const t = theme(), p = P(), s = sp.project(p, VM);
    // the triangle of the point: its nearest corner, edge middle and face middle
    const tri = [nearest(CORNERS, p), nearest(EDGE_MIDS, p), nearest(FACE_MIDS, p)], chain = [];
    for (let e = 0; e < 3; e++) for (let k = 0; k < 8; k++) {
      const a = tri[e], b = tri[(e + 1) % 3], u = k / 8, m = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u], l = Math.hypot(m[0], m[1], m[2]);
      chain.push(sp.project([m[0] / l, m[1] / l, m[2] / l], VM));
    }
    if (chain.every((c) => c.front)) {
      ctx.save(); ctx.fillStyle = t.accent; ctx.globalAlpha = 0.55; ctx.beginPath();
      chain.forEach((c, k) => { if (k) ctx.lineTo(c.x, c.y); else ctx.moveTo(c.x, c.y); });
      ctx.closePath(); ctx.fill(); ctx.restore();
    }
    const al = sp.project(ALPHA, VM);
    if (al.front) { markAt(ctx, 'edge', al.x, al.y, 3.2); words(ctx, 'α', al.x + 11, al.y + 10, { size: 14, italic: true, halo: false }); }
    ctx.beginPath(); ctx.arc(s.x, s.y, 6.5, 0, 2 * Math.PI);
    ctx.fillStyle = s.front ? t.ink : 'transparent'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = s.front ? t.ground : t.ink; ctx.stroke();
    if (s.front) {
      // the letter sits up and to the right of its dot, unless that is where the letter α is
      let lx = s.x + 13, ly = s.y - 11;
      if (al.front && (Math.hypot(lx - (al.x + 11), ly - (al.y + 10)) < 20 || Math.hypot(lx - al.x, ly - al.y) < 12)) { lx = s.x - 13; ly = s.y + 13; }
      words(ctx, 'z', lx, ly, { size: 15, italic: true, weight: 700, halo: false });
    }
  }

  function tell() {
    say.textContent = '';
    const fine = document.createElement('span');
    fine.className = 'fine';
    fine.append(nwGap(`τ = ${cx(tau, 3)}`), ' ', nw(`z = r(τ) = ${cx(rr(tau), 4)}`));
    say.append(note || 'Every triangle of the half-plane is carried onto one triangle of the icosahedron.', document.createElement('br'), fine);
  }

  const handle = draggable(handleEl, cvH.parentElement, {
    onGrab() { if (stop) { stop(); stop = null; root.classList.remove('is-busy'); } note = ''; },
    onMove(x, y) {
      const s = S();
      tau = [Math.max(-SPAN / 2 + 0.04, Math.min(SPAN / 2 - 0.04, x / s - SPAN / 2)), Math.max(0.1, Math.min(top() - 0.09, (H() - y) / s))];
      update(true);
    },
    onDrop() { update(false); },
  });
  sharp(cvH, drawH);
  const look = facing(fromZ(rr(tau)));
  const sphere = new Sphere(cvS, { yaw: look.yaw - 0.25, pitch: look.pitch + 0.45, shade: shadeJ, onDraw: drawS, cap: 440 });
  onTheme(() => sphere.draw());

  function update(quick) {
    drawH();
    if (quick) sphere.drawQuick(); else sphere.draw();
    tell();
    const p = P();
    if (!sphere.bringStop && sphere.project(p).depth < 0.12) bring(sphere, p, { dyaw: -0.25, dpitch: 0.3 });
  }

  // a move: tau glides along `path` (t from 0 to 1) and ends at `end`
  function glide(path, end, ms, text) {
    if (stop) { stop(); stop = null; }
    const finish = () => { tau = [wrap(end[0]), end[1]]; note = text; stop = null; root.classList.remove('is-busy'); update(false); };
    if (reducedMotion()) { finish(); return; }
    root.classList.add('is-busy');
    note = '';
    stop = animate(ms, (t) => { tau = path(ease(t)); update(true); }, finish);
  }
  root.querySelector('[data-move="T"]').addEventListener('click', () => {
    const from = tau.slice();
    glide((t) => [from[0] + t, from[1]], [from[0] + 1, from[1]], 900, 'τ went one step to the right, and z a fifth of a turn about the upright axis.');
  });
  root.querySelector('[data-move="S"]').addEventListener('click', () => {
    // a half-turn of the half-plane about i: in w = (tau - i) / (tau + i) it is w -> -w
    const from = tau.slice(), den = from[0] * from[0] + (from[1] + 1) * (from[1] + 1);
    const w = [(from[0] * from[0] + from[1] * from[1] - 1) / den, (-2 * from[0]) / den];
    const at = (t) => {
      const c = Math.cos(Math.PI * t), s = Math.sin(Math.PI * t), u = [w[0] * c - w[1] * s, w[0] * s + w[1] * c];
      const dr = 1 - u[0], di = -u[1], nr = -u[1], ni = 1 + u[0], m = dr * dr + di * di;      // i (1 + u) / (1 - u)
      return [(nr * dr + ni * di) / m, (ni * dr - nr * di) / m];
    };
    const r2 = from[0] * from[0] + from[1] * from[1];
    glide(at, [-from[0] / r2, from[1] / r2], 1100, 'τ went to −1/τ, and z a half-turn about the edge middle α.');
  });
  root.querySelector('[data-at="i"]').addEventListener('click', () => {
    if (stop) { stop(); stop = null; root.classList.remove('is-busy'); }
    tau = [0, 1]; note = 'τ = i, the square torus. Its point is the edge middle α = 0.2841, Ramanujan’s value.'; update(false);
  });
  root.querySelector('[data-at="rho"]').addEventListener('click', () => {
    if (stop) { stop(); stop = null; root.classList.remove('is-busy'); }
    tau = [-0.5, Math.sqrt(0.75)]; note = 'τ = e^(2πi/3), the torus of triangles. Its point is the middle of a face, β.'; update(false);
  });
  tell();
  return { sphere, toPx, get tau() { return tau; }, get z() { return rr(tau); } };
}
