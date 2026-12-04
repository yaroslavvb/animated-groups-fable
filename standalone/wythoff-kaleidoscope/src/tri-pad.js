// tri-pad.js — Interactive SVG Fundamental Triangle pad for dragging G and clicking canonical Wythoff spots.

import { canonicalPresets, clampWeights, detectPreset, orderLabel } from './geom.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, attrs = {}, parent = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (parent) parent.appendChild(node);
  return node;
}

function projectTriangle2D(tri) {
  const raw = tri.V.map((v, i) => {
    if (tri.geom === 'E') return [v[0], v[1]];
    if (tri.geom === 'S') {
      const d = Math.max(0.15, 1 + v[2]);
      return [v[0] / d, v[1] / d];
    }
    // H^2 Poincare disc (V is unit hyperboloid, or [x, y, 1] at infinity)
    if (tri.orders[i] === Infinity) return [v[0] * 0.52, v[1] * 0.52];
    const d = 1 + v[2];
    return [v[0] / d, v[1] / d];
  });

  // Fit inside SVG viewBox 260 x 192 with margins (flip y for SVG y-down)
  const ptsY = raw.map(([x, y]) => [x, -y]);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of ptsY) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const W = 260, H = 192, padX = 30, padY = 26;
  const spanX = Math.max(1e-4, maxX - minX);
  const spanY = Math.max(1e-4, maxY - minY);
  const sc = Math.min((W - 2 * padX) / spanX, (H - 2 * padY) / spanY);
  const cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5;
  const P = ptsY.map(([x, y]) => [W * 0.5 + (x - cx) * sc, H * 0.52 + (y - cy) * sc]);

  const L = [
    Math.hypot(P[1][0] - P[2][0], P[1][1] - P[2][1]),
    Math.hypot(P[2][0] - P[0][0], P[2][1] - P[0][1]),
    Math.hypot(P[0][0] - P[1][0], P[0][1] - P[1][1]),
  ];
  return { P, L, W, H };
}

function weightsToSVG(proj, w) {
  const { P, L } = proj;
  const lw0 = L[0] * w[0], lw1 = L[1] * w[1], lw2 = L[2] * w[2];
  const s = lw0 + lw1 + lw2 || 1;
  return [
    (lw0 * P[0][0] + lw1 * P[1][0] + lw2 * P[2][0]) / s,
    (lw0 * P[0][1] + lw1 * P[1][1] + lw2 * P[2][1]) / s,
  ];
}

function svgToWeights(proj, tri, x, y) {
  const { P, L } = proj;
  const area2 = Math.abs((P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[2][0] - P[0][0]) * (P[1][1] - P[0][1]));
  // Signed barycentric areas
  const edgeCross = (a, b) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
  // Determine triangle orientation in SVG (usually negative because y flipped)
  const triOrient = (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[2][0] - P[0][0]) * (P[1][1] - P[0][1]);
  const sign = triOrient >= 0 ? 1 : -1;
  const d0 = Math.max(0, sign * edgeCross(P[1], P[2]) / (L[0] || 1));
  const d1 = Math.max(0, sign * edgeCross(P[2], P[0]) / (L[1] || 1));
  const d2 = Math.max(0, sign * edgeCross(P[0], P[1]) / (L[2] || 1));
  const sum = d0 + d1 + d2;
  if (!(sum > 1e-9) || area2 < 1e-9) return [1 / 3, 1 / 3, 1 / 3];
  return clampWeights(tri, [d0 / sum, d1 / sum, d2 / sum]);
}

export function createTriPad(container, { onWeights, onSelectPreset }) {
  const svg = el('svg', { viewBox: '0 0 260 192', class: 'tri-svg', role: 'img', 'aria-label': 'Fundamental triangle generator pad' }, container);

  const poly = el('polygon', { class: 'tri-fill' }, svg);
  const bisectors = [0, 1, 2].map(() => el('line', { class: 'tri-bisect' }, svg));
  const walls = [0, 1, 2].map((i) => el('line', { class: `tri-wall tri-wall-${i}` }, svg));
  const cornerMarks = [0, 1, 2].map((i) => el('circle', { class: `tri-corner tri-corner-${i}`, r: 4.5 }, svg));
  const cornerLabels = [0, 1, 2].map((i) => el('text', { class: `tri-label tri-label-${i}` }, svg));

  const spotGroup = el('g', { class: 'tri-spots' }, svg);
  const snubDot = el('circle', { class: 'tri-spot tri-snub-spot', r: 5.5, hidden: 'true' }, svg);
  const handleHalo = el('circle', { class: 'tri-handle-halo', r: 12 }, svg);
  const handle = el('circle', { class: 'tri-handle', r: 7.5 }, svg);

  let curTri = null;
  let curProj = null;
  let curSnap = true;
  let curSnub = false;
  let curSnubW = [1 / 3, 1 / 3, 1 / 3];
  let spotNodes = [];

  function buildSpots(tri, proj) {
    spotGroup.textContent = '';
    spotNodes = [];
    const presets = canonicalPresets(tri.orders);
    for (const pr of presets) {
      const [sx, sy] = weightsToSVG(proj, pr.w);
      const g = el('g', { class: 'tri-spot-wrap' + (pr.valid ? '' : ' disabled') }, spotGroup);
      const hit = el('circle', { cx: sx, cy: sy, r: 14, class: 'tri-spot-hit' }, g);
      const dot = el('circle', { cx: sx, cy: sy, r: pr.id.startsWith('V') ? 4.5 : 4, class: 'tri-spot' }, g);
      hit.addEventListener('pointerdown', (e) => {
        if (!pr.valid) return;
        e.stopPropagation();
        onSelectPreset(pr);
      });
      spotNodes.push({ pr, g, dot, sx, sy });
    }
  }

  function update(tri, w, snub, snubW, snap) {
    curSnap = snap;
    curSnub = snub;
    curSnubW = snubW;
    if (!curTri || curTri.orders.join(',') !== tri.orders.join(',')) {
      curTri = tri;
      curProj = projectTriangle2D(tri);
      const { P } = curProj;
      poly.setAttribute('points', P.map((pt) => pt.join(',')).join(' '));
      for (let i = 0; i < 3; i++) {
        const j = (i + 1) % 3, k = (i + 2) % 3;
        walls[i].setAttribute('x1', P[j][0]);
        walls[i].setAttribute('y1', P[j][1]);
        walls[i].setAttribute('x2', P[k][0]);
        walls[i].setAttribute('y2', P[k][1]);

        const mid = weightsToSVG(curProj, i === 0 ? [0, 0.5, 0.5] : i === 1 ? [0.5, 0, 0.5] : [0.5, 0.5, 0]);
        bisectors[i].setAttribute('x1', P[i][0]);
        bisectors[i].setAttribute('y1', P[i][1]);
        bisectors[i].setAttribute('x2', mid[0]);
        bisectors[i].setAttribute('y2', mid[1]);

        cornerMarks[i].setAttribute('cx', P[i][0]);
        cornerMarks[i].setAttribute('cy', P[i][1]);

        // Place corner label slightly outward from centroid
        const cx = (P[0][0] + P[1][0] + P[2][0]) / 3;
        const cy = (P[0][1] + P[1][1] + P[2][1]) / 3;
        const dx = P[i][0] - cx, dy = P[i][1] - cy;
        const l = Math.hypot(dx, dy) || 1;
        cornerLabels[i].setAttribute('x', P[i][0] + (dx / l) * 16);
        cornerLabels[i].setAttribute('y', P[i][1] + (dy / l) * 16 + 4);
        cornerLabels[i].textContent = orderLabel(tri.orders[i]);
      }
      buildSpots(tri, curProj);
    }

    const activePreset = detectPreset(tri.orders, w, snub);
    for (const s of spotNodes) {
      s.g.classList.toggle('active', s.pr.id === activePreset);
    }

    if (snub) {
      const [sx, sy] = weightsToSVG(curProj, snubW);
      snubDot.removeAttribute('hidden');
      snubDot.setAttribute('cx', sx);
      snubDot.setAttribute('cy', sy);
    } else {
      snubDot.setAttribute('hidden', 'true');
    }

    const [hx, hy] = weightsToSVG(curProj, w);
    handle.setAttribute('cx', hx);
    handle.setAttribute('cy', hy);
    handleHalo.setAttribute('cx', hx);
    handleHalo.setAttribute('cy', hy);
  }

  function pointerToSVG(e) {
    const r = svg.getBoundingClientRect();
    return [
      ((e.clientX - r.left) / Math.max(1, r.width)) * 260,
      ((e.clientY - r.top) / Math.max(1, r.height)) * 192,
    ];
  }

  function applyPointer(e) {
    if (!curTri || !curProj) return;
    const [sx, sy] = pointerToSVG(e);
    let w = svgToWeights(curProj, curTri, sx, sy);

    if (curSnap && !curSnub) {
      let best = null, bestDist = 11;
      for (const s of spotNodes) {
        if (!s.pr.valid) continue;
        const d = Math.hypot(sx - s.sx, sy - s.sy);
        if (d < bestDist) { bestDist = d; best = s.pr.w; }
      }
      if (best) w = best;
    }
    onWeights(w);
  }

  let dragging = false;
  svg.addEventListener('pointerdown', (e) => {
    dragging = true;
    svg.setPointerCapture(e.pointerId);
    applyPointer(e);
  });
  svg.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    applyPointer(e);
  });
  const stop = (e) => {
    if (!dragging) return;
    dragging = false;
    try { svg.releasePointerCapture(e.pointerId); } catch {}
  };
  svg.addEventListener('pointerup', stop);
  svg.addEventListener('pointercancel', stop);

  return { update };
}
