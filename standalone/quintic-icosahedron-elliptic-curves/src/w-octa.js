// w-octa.js — step 2: an icosahedron, the five octahedra whose corners are its thirty edge middles, and how a
// rotation of the solid shuffles the five (the article's Figure 2).

import { CORNERS, EDGES, FACES, FACE_MIDS, EDGE_MIDS, OCTA, OCTA_OF_EDGE, GROUP, PERMS, ID3, mul3, apply3, rotation, cycleText, indexOfRotation } from './math/ico.js';
import { Sphere } from './views.js';
import { PAINTS, theme, animate, ease, placesRow, discAt, reducedMotion, nw } from './ui.js';

// the true middles of the flat edges, and the two faces at each edge
const MIDS = EDGES.map(([i, j]) => [(CORNERS[i][0] + CORNERS[j][0]) / 2, (CORNERS[i][1] + CORNERS[j][1]) / 2, (CORNERS[i][2] + CORNERS[j][2]) / 2]);
const FACES_AT = EDGES.map(([i, j]) => FACES.map((f, k) => (f.includes(i) && f.includes(j) ? k : -1)).filter((k) => k >= 0));
const opposite = (P, Q) => Math.hypot(P[0] + Q[0], P[1] + Q[1], P[2] + Q[2]) < 1e-9;
// the eight faces of each octahedron: three of its corners, no two of them opposite; and the twelve edges
const OCTA_FACES = OCTA.map((set) => {
  const out = [];
  for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) for (let c = b + 1; c < 6; c++) {
    const A = MIDS[set[a]], B = MIDS[set[b]], C = MIDS[set[c]];
    if (opposite(A, B) || opposite(B, C) || opposite(A, C)) continue;
    const n = [A[0] + B[0] + C[0], A[1] + B[1] + C[1], A[2] + B[2] + C[2]], l = Math.hypot(n[0], n[1], n[2]);
    out.push({ at: [set[a], set[b], set[c]], n: [n[0] / l, n[1] / l, n[2] / l] });
  }
  return out;
});
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const rgba = (c, k = 1, a = 1) => `rgba(${Math.round(Math.min(255, c[0] * k))},${Math.round(Math.min(255, c[1] * k))},${Math.round(Math.min(255, c[2] * k))},${a})`;
const REACH = { 5: 1, 3: Math.hypot(...[0, 1, 2].map((k) => (CORNERS[FACES[0][0]][k] + CORNERS[FACES[0][1]][k] + CORNERS[FACES[0][2]][k]) / 3)), 2: Math.hypot(...MIDS[0]) };

export function mount(root) {
  const cv = root.querySelector('[data-cv]'), say = root.querySelector('[data-say]'), met = root.querySelector('[data-met]');
  const places = placesRow(root.querySelector('[data-places]'), 5);
  let gi = 0, extra = ID3, chosen = 0, stop = null, pin = null;
  const seen = new Set([0]);

  function draw(ctx, sp, VM) {
    const t = theme(), W = mul3(VM, mul3(extra, GROUP.elems[gi])), c = sp.w / 2, R = sp.R, r = sp.w < 300 ? 7.5 : 9.5;
    const P = (p) => { const q = apply3(W, p); return [c + R * q[0], c - R * q[1], q[2]]; };
    const pc = CORNERS.map(P), pm = MIDS.map(P), nz = FACE_MIDS.map((n) => apply3(W, n)[2]);
    const tri = (a, b, d) => { ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(d[0], d[1]); ctx.closePath(); };
    const near = EDGES.map((_e, k) => FACES_AT[k].some((f) => nz[f] > 0));
    const edge = (k, alpha, width) => { const [i, j] = EDGES[k]; ctx.beginPath(); ctx.moveTo(pc[i][0], pc[i][1]); ctx.lineTo(pc[j][0], pc[j][1]); ctx.globalAlpha = alpha; ctx.lineWidth = width; ctx.strokeStyle = t.ink; ctx.stroke(); ctx.globalAlpha = 1; };
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';

    // the far side of the solid
    FACES.forEach((f, k) => {
      if (nz[k] > 0) return;
      const v = t.dark ? 34 + 12 * -nz[k] : 224 + 16 * -nz[k];
      tri(pc[f[0]], pc[f[1]], pc[f[2]]); ctx.fillStyle = `rgb(${v},${v},${v + 5})`; ctx.fill();
    });
    EDGES.forEach((_e, k) => { if (!near[k]) edge(k, 0.22, 1); });
    EDGES.forEach((_e, k) => { if (!near[k]) discAt(ctx, pm[k][0], pm[k][1], OCTA_OF_EDGE[k], r * 0.78, 0.55); });

    // the chosen octahedron, inside
    const paint = hex(PAINTS[chosen].fill);
    for (const f of OCTA_FACES[chosen]) {
      const z = apply3(W, f.n)[2];
      if (z <= 0) continue;
      tri(pm[f.at[0]], pm[f.at[1]], pm[f.at[2]]);
      ctx.fillStyle = rgba(paint, 0.6 + 0.5 * z); ctx.fill();
      ctx.lineWidth = 1.2; ctx.strokeStyle = rgba(paint, 0.45); ctx.stroke();
    }

    // the near side: a veil, then the edges, then the numbered dots
    FACES.forEach((f, k) => {
      if (nz[k] <= 0) return;
      const v = t.dark ? 46 + 26 * nz[k] : 232 + 23 * nz[k];
      tri(pc[f[0]], pc[f[1]], pc[f[2]]); ctx.fillStyle = `rgba(${v},${v},${v + (t.dark ? 6 : 0)},${t.dark ? 0.42 : 0.4})`; ctx.fill();
    });
    EDGES.forEach((_e, k) => { if (near[k]) edge(k, 0.8, 1.4); });
    if (pin) {
      const q = apply3(VM, pin), x = c + R * q[0], y = c - R * q[1];
      ctx.beginPath(); ctx.arc(x, y, 5, 0, 2 * Math.PI); ctx.fillStyle = t.accent; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = t.ground; ctx.stroke();
    }
    EDGES.forEach((_e, k) => { if (near[k]) discAt(ctx, pm[k][0], pm[k][1], OCTA_OF_EDGE[k], r); });
    hits = EDGES.map((_e, k) => (near[k] ? [pm[k][0], pm[k][1], OCTA_OF_EDGE[k]] : null)).filter(Boolean);
  }
  let hits = [];

  const view = new Sphere(cv, { yaw: 0.45, pitch: 0.4, plain: false, rim: false, onDraw: draw });
  view.onTap = (x, y) => {
    let best = -1, bd = 20;
    hits.forEach(([hx, hy, o]) => { const d = Math.hypot(hx - x, hy - y); if (d < bd) { bd = d; best = o; } });
    if (best >= 0 && best !== chosen) { chosen = best; view.draw(); }
  };
  cv.addEventListener('keydown', (e) => { if (/^[1-5]$/.test(e.key)) { chosen = Number(e.key) - 1; view.draw(); } });

  function tell(moving = false) {
    const perm = PERMS[gi];
    places.show(perm, moving);
    const c = cycleText(perm);
    if (moving || c === 'no change') { say.textContent = moving ? 'The solid turns onto itself…' : 'Every octahedron is where it started.'; return; }
    const line = document.createElement('span');                 // one child: the paragraph is a flex box
    line.append('The octahedra have traded places: ', nw(c), '.');
    say.replaceChildren(line);
    met.textContent = `${seen.size} of 60`;
  }

  // a turn about the corner, face middle or edge middle that faces the eye most squarely
  function turn(kind) {
    if (stop) return;
    const VM = view.VM, list = kind === 5 ? CORNERS : kind === 3 ? FACE_MIDS : EDGE_MIDS;
    let axis = list[0], best = -Infinity;
    for (const a of list) { const d = apply3(VM, a)[2]; if (d > best) { best = d; axis = a; } }
    const angle = 2 * Math.PI / kind, from = GROUP.elems[gi];
    pin = axis.map((x) => x * REACH[kind]);
    const finish = () => {
      const next = indexOfRotation(mul3(rotation(axis, angle), from));
      if (next < 0) throw new Error('a turn that is not one of the 60');
      gi = next; extra = ID3; stop = null; seen.add(gi);
      root.classList.remove('is-busy');
      tell(); view.draw();
      setTimeout(() => { if (!stop) { pin = null; view.draw(); } }, 700);
    };
    if (reducedMotion()) { finish(); return; }
    root.classList.add('is-busy');
    tell(true);
    stop = animate(1300, (t) => { extra = rotation(axis, angle * ease(t)); view.draw(); }, finish);
  }
  root.querySelectorAll('[data-turn]').forEach((b) => b.addEventListener('click', () => turn(Number(b.dataset.turn))));
  const reset = root.querySelector('[data-reset]');
  if (reset) reset.addEventListener('click', () => {
    if (stop) { stop(); stop = null; }
    root.classList.remove('is-busy');
    gi = 0; extra = ID3; chosen = 0; pin = null; seen.clear(); seen.add(0);
    tell(); view.draw();
  });
  tell();
  return { view, get shuffle() { return PERMS[gi]; }, get met() { return seen.size; } };
}
