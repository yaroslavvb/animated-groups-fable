// w-forms.js — step 3: the icosahedron blown up to a sphere, and the same picture in the plane of z (the article's
// Figure 3). The corners, face middles and edge middles are the zeros of V, F and E.

import { CORNERS, EDGES, EDGE_MIDS, FACE_MIDS, toZ, fromZ } from './math/ico.js';
import { Plane, Sphere, facing } from './views.js';
import { theme, draggable, words, markAt, cx, nw } from './ui.js';

const KINDS = [['corner', CORNERS, 'A corner: V = 0 here.'], ['face', FACE_MIDS, 'The middle of a face: F = 0 here.'], ['edge', EDGE_MIDS, 'The middle of an edge: E = 0 here.']];
const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
// an edge as points of the sphere, close together
const ARCS = EDGES.map(([i, j]) => {
  const p = CORNERS[i], q = CORNERS[j], ang = Math.acos(p[0] * q[0] + p[1] * q[1] + p[2] * q[2]), out = [];
  for (let k = 0; k <= 28; k++) { const s = k / 28, a = Math.sin((1 - s) * ang) / Math.sin(ang), b = Math.sin(s * ang) / Math.sin(ang); out.push([a * p[0] + b * q[0], a * p[1] + b * q[1], a * p[2] + b * q[2]]); }
  return out;
});
const EQUATOR = Array.from({ length: 97 }, (_x, k) => [Math.cos(2 * Math.PI * k / 96), Math.sin(2 * Math.PI * k / 96), 0]);

export function mount(root) {
  const cvS = root.querySelector('[data-cv="s"]'), cvZ = root.querySelector('[data-cv="z"]');
  const hS = root.querySelector('[data-handle="s"]'), hZ = root.querySelector('[data-handle="z"]'), say = root.querySelector('[data-say]');
  let p = fromZ([0.82, 0.34]);

  const special = () => { for (const [kind, list, text] of KINDS) if (list.some((m) => d3(m, p) < 1e-9)) return { kind, text }; return null; };
  function tell() {
    const z = toZ(p), where = p[2] > 1 - 1e-12 ? 'z = ∞' : `z = ${cx(z, 3)}`, s = special();
    say.textContent = '';
    say.append(s ? s.text : 'Drop the point on a mark to see which polynomial is zero there.', document.createElement('br'));
    const fine = document.createElement('span'); fine.className = 'fine'; fine.append(nw(where));
    say.append(fine);
  }
  // on letting go near a mark, the point goes onto it
  function snap(toPx) {
    const here = toPx(p);
    if (!here) return;
    let best = null, bd = 11;
    for (const [, list] of KINDS) for (const m of list) { const s = toPx(m); if (!s) continue; const d = Math.hypot(s[0] - here[0], s[1] - here[1]); if (d < bd) { bd = d; best = m; } }
    if (best) p = best.slice();
  }

  const handleS = draggable(hS, cvS.parentElement, {
    onMove(x, y) { p = sphere.unproject(x, y, 0.97); redraw(); },
    onDrop() { snap((m) => { const s = sphere.project(m); return s.front ? [s.x, s.y] : null; }); redraw(); },
  });
  const handleZ = draggable(hZ, cvZ.parentElement, {
    onMove(x, y) { const m = 6; p = fromZ(plane.fromPx(Math.max(m, Math.min(plane.w - m, x)), Math.max(m, Math.min(plane.h - m, y)))); redraw(); },
    onDrop() { snap((m) => (m[2] > 0.999 ? null : plane.toPx(toZ(m)))); redraw(); },
  });

  function drawS(ctx, sp, VM) {
    const t = theme(), s = sp.w < 200 ? 2.6 : 3.4;
    sp.line(ctx, EQUATOR, { color: t.line, width: 1, VM });
    for (const [i, j] of EDGES) sp.arc(ctx, CORNERS[i], CORNERS[j], { color: t.ink, width: 1.2, alpha: 0.55, VM });
    for (const [kind, list] of KINDS) for (const m of list) { const q = sp.project(m, VM); if (q.front) markAt(ctx, kind, q.x, q.y, s); }
    const n = sp.project([0, 0, 1], VM), so = sp.project([0, 0, -1], VM);
    if (n.front) words(ctx, '∞', n.x + 12, n.y - 9, { size: 15, halo: false });
    if (so.front) words(ctx, '0', so.x + 11, so.y + 11 > sp.w - 8 ? so.y - 12 : so.y + 11, { size: 13, halo: false });      // above the pole when there is no room under it
    const q = sp.project(p, VM);
    handleS.place(q.x, q.y); hS.classList.toggle('is-back', !q.front);
  }
  function drawZ(ctx, pl) {
    const t = theme(), s = pl.w < 200 ? 2.6 : 3.4;
    pl.axes(ctx);
    const [x0, y0] = pl.toPx([0, 0]);
    ctx.save(); ctx.strokeStyle = t.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x0, y0, pl.scale, 0, 2 * Math.PI); ctx.stroke(); ctx.restore();
    for (const arc of ARCS) {
      ctx.save(); ctx.strokeStyle = t.ink; ctx.globalAlpha = 0.55; ctx.lineWidth = 1.2; ctx.lineJoin = 'round'; ctx.beginPath();
      let pen = false;
      for (const m of arc) {
        if (m[2] > 0.985) { pen = false; continue; }
        const [x, y] = pl.toPx(toZ(m));
        if (pen) ctx.lineTo(x, y); else { ctx.moveTo(x, y); pen = true; }
      }
      ctx.stroke(); ctx.restore();
    }
    for (const [kind, list] of KINDS) for (const m of list) { if (m[2] > 0.999) continue; const [x, y] = pl.toPx(toZ(m)); if (x > -9 && y > -9 && x < pl.w + 9 && y < pl.h + 9) markAt(ctx, kind, x, y, s); }
    // the point; when it is off the picture, the handle waits at the rim, hollow
    const z = p[2] > 1 - 1e-9 ? [1e6, 0] : toZ(p), raw = pl.toPx(z), m = 8;
    let hx = raw[0], hy = raw[1], off = false;
    if (hx < m || hy < m || hx > pl.w - m || hy > pl.h - m) {
      off = true;
      const dx = hx - x0, dy = hy - y0, k = Math.min((dx > 0 ? pl.w - m - x0 : x0 - m) / Math.abs(dx || 1e-9), (dy > 0 ? pl.h - m - y0 : y0 - m) / Math.abs(dy || 1e-9));
      hx = x0 + dx * k; hy = y0 + dy * k;
    }
    handleZ.place(hx, hy); hZ.classList.toggle('is-back', off);
    // the 0 of the plane, on the side of the origin away from the handle
    const near = (x, y) => Math.hypot(hx - x, hy - y) < 26;
    const spot = [[x0 + 10, y0 + 12], [x0 - 10, y0 + 12], [x0 - 10, y0 - 12], [x0 + 10, y0 - 12]].find(([x, y]) => !near(x, y)) || [x0 + 10, y0 + 12];
    words(ctx, '0', spot[0], spot[1], { size: 13 });
  }

  const start = facing(p);
  const sphere = new Sphere(cvS, { yaw: start.yaw + 0.5, pitch: -0.42, onDraw: drawS });
  const plane = new Plane(cvZ, { half: 2.3, onDraw: drawZ });
  function redraw() { sphere.draw(); plane.draw(); tell(); }
  tell();
  return { sphere, plane, get point() { return p; } };
}
