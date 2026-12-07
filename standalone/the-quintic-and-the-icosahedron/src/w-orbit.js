// w-orbit.js — the values of a "root" as the copies of one point under a group of turns.
//
// A fifth root has five values: one point and its copies under the five turns about an axis. Klein's function has
// sixty: one point and its copies under the sixty turns of the icosahedron. The point is moved by a tap on the solid
// (or dragged with a mouse); the buttons slide it to where copies fall together.

import { getSolid, dot, unit, add, scale, len } from './solids.js';
import { apply3, closure, everything } from './group.js';
import { SolidView } from './draw3d.js';
import { project } from './scene.js';
import { ACCENT, INK, animate, ease, tabs } from './ui.js';

export function mountOrbit(root) {
  const canvas = root.querySelector('.cv-solid'), say = root.querySelector('.say');
  const S = getSolid('icosahedron'), G = S.G;
  const normals = S.centres.map(unit), inradius = len(S.centres[0]);
  // the point of the surface in a direction of space, and the face it lies on
  const onSurface = (u) => {
    let face = 0, most = -Infinity;
    normals.forEach((n, i) => { const d = dot(u, n); if (d > most) { most = d; face = i; } });
    return { p: scale(u, inradius / most), face };
  };
  // the axis of the fifth root: through the corner (0, 1, phi)
  const top = S.poles.find((p) => p.kind === 'corner' && Math.abs(p.d[0]) < 1e-9 && p.d[1] > 0 && p.d[2] > 0);
  const groups = { five: closure(G, [top.turn]), sixty: everything(G) };
  const view = new SolidView(canvas, { yaw: -0.5, pitch: 0.2 });
  view.showHover = false;
  view.setSolid(S);
  view.fill = () => '#f2f3f5';
  view.seam = { colour: '#b9bcc4', width: 1.1 };
  let mode = 'sixty', u = unit(add(top.d, [0.21, -0.02, -0.3])), stop = null;

  function show() {
    const { p, face } = onSurface(u), seen = new Set(), dots = [];
    for (const g of groups[mode]) {
      const at = apply3(G.elems[g], p);
      seen.add(at.map((x) => Math.round(x * 1e5)).join(','));
      if (g) dots.push({ at, face: S.faceMap[g][face], colour: INK, r: 3.6 });
    }
    dots.push({ at: p, face, colour: ACCENT, r: 5, ring: true });
    view.dots = dots;
    view.stick = mode === 'five' ? { d: top.d, colour: '#8e8e98' } : null;
    const k = seen.size;
    say.textContent = mode === 'five'
      ? (k === 5 ? 'Five points: the five values of a fifth root. A click of the dial carries each to the next.' : 'On the axis the five are one. This is the pin, where the values of the root meet.')
      : k === 60 ? 'Sixty points, one for each turn of the icosahedron: the sixty values of its "root".'
        : k === 12 ? 'At a corner they meet in fives: 12 points.'
          : k === 20 ? 'At the middle of a face they meet in threes: 20 points.'
            : k === 30 ? 'At the middle of an edge they meet in pairs: 30 points.' : `${k} points.`;
    root.dataset.points = String(k);
    view.draw();
  }

  function slideTo(target, ms = 520) {
    if (stop) stop();
    const from = u;
    stop = animate(ms, (t) => { const e = ease(t); u = unit(add(scale(from, 1 - e), scale(target, e))); show(); }, () => { u = unit(target); stop = null; show(); });
  }

  const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  view.onTap = (_pole, e) => { const hit = view.surfaceAt(...at(e)); if (hit) slideTo(unit(hit.p), 300); };
  // with a mouse the point can be dragged
  let drag = false;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button) return;
    const { p, face } = onSurface(u), V = view.view();
    if (apply3(V, normals[face])[2] < 0.1) return;
    const dpr = canvas.width / Math.max(1, canvas.clientWidth), s = view.px(project(apply3(V, p))), [x, y] = at(e);
    if (Math.hypot(x - s[0] / dpr, y - s[1] / dpr) < 16) { drag = true; view.locked = true; if (stop) { stop(); stop = null; } }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const hit = view.surfaceAt(...at(e));
    if (hit) { u = unit(hit.p); show(); }
  });
  const drop = () => { drag = false; view.locked = false; };
  canvas.addEventListener('pointerup', drop);
  canvas.addEventListener('pointercancel', drop);

  // slide to the nearest corner, middle of a face or middle of an edge; in the mode of five, onto the axis
  for (const b of root.querySelectorAll('button[data-go]')) b.addEventListener('click', () => {
    const kind = b.dataset.go;
    if (kind === 'axis') return slideTo(dot(u, top.d) >= 0 ? top.d : scale(top.d, -1));
    if (kind === 'free') { const o = onSurface(u), c = unit(S.centres[o.face]), v = unit(S.verts[S.faces[o.face][0]]), w = unit(S.verts[S.faces[o.face][1]]); return slideTo(unit(add(add(scale(c, 0.55), scale(v, 0.32)), scale(w, 0.13)))); }
    let best = null, most = -Infinity;
    for (const p of S.poles) if (p.kind === kind) { const d = dot(p.d, u); if (d > most) { most = d; best = p; } }
    return slideTo(best.d);
  });

  const pick = tabs(root.querySelector('.tabs'), (name) => {
    mode = name;
    root.dataset.mode = name;
    for (const x of root.querySelectorAll('[data-for]')) x.hidden = !x.dataset.for.split(',').includes(name);
    show();
  });
  pick(root.dataset.mode || 'five');
  root.__orbit = { view, slideTo, get points() { return Number(root.dataset.points); }, get mode() { return mode; } };
}
