// disc-paint-sphere.js — Bad ('B') orbifold holonomy obstruction diagram and Spherical ('S')
// globe / stereographic / Peirce 2D canvas painting extracted from disc.js.

import { projectSphereInto, s2ToPeirce, peirceVisibleTiles, peirceConformalScale, markAngleSphere, PEIRCE_K, PEIRCE_TILE } from './sphere-chart.js';
import { createSphereDrawer } from './sphere-draw.js';
import { markShape, markRadius, marked, isRingOrder, markBadge, MARK_UNIT, MARK_FADE, MARK_BADGE_R, mirrorInk } from './marks.js';
import { roundOutline, mixHex, EDGE_MIN } from './disc-paint-2d.js';

const TAU = 2 * Math.PI;

function xform3(M, q) {
  return [
    M[0] * q[0] + M[1] * q[1] + M[2] * q[2],
    M[3] * q[0] + M[4] * q[1] + M[5] * q[2],
    M[6] * q[0] + M[7] * q[1] + M[8] * q[2],
  ];
}

/**
 * Draw a Thurston bad orbifold ('B') lifted-cover holonomy obstruction diagram onto `ctx`.
 */
export function paintBadOrbifold(ctx, { o, W, H, cx, cy, Rpx, dark, ground, ink }) {
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, W, H);
  const bd = o.bad;
  if (!bd) return;
  const rG = Math.max(24, Rpx * 0.72);
  const gx = (u) => cx + rG * u, gy = (v) => cy - rG * v;
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // Soft backdrop sphere
  const bgGrad = ctx.createRadialGradient(cx - 0.25 * rG, cy - 0.25 * rG, 0.08 * rG, cx, cy, rG * 1.06);
  bgGrad.addColorStop(0, dark ? '#22322f' : '#ffffff');
  bgGrad.addColorStop(1, dark ? '#131d1b' : '#dfeae7');
  ctx.beginPath(); ctx.arc(cx, cy, rG * 1.02, 0, TAU); ctx.fillStyle = bgGrad; ctx.fill();
  ctx.lineWidth = 1.2; ctx.strokeStyle = dark ? '#4d5d5a' : '#8aa09c'; ctx.stroke();
  // Wedges of the lifted cover
  const wedgeCols = dark
    ? ['rgba(86,180,233,0.22)', 'rgba(213,94,0,0.20)', 'rgba(0,158,115,0.22)', 'rgba(204,121,167,0.22)']
    : ['rgba(0,114,178,0.16)', 'rgba(213,94,0,0.14)', 'rgba(0,158,115,0.16)', 'rgba(136,46,114,0.14)'];
  const strokeW = dark ? 'rgba(210,224,220,0.42)' : 'rgba(40,56,64,0.34)';
  for (let i = 0; i < (bd.wedges || []).length; i++) {
    const w = bd.wedges[i], pts = w.pts || w;
    if (!pts || pts.length < 3) continue;
    ctx.beginPath();
    for (let j = 0; j < pts.length; j++) {
      const px = gx(pts[j][0]), py = gy(pts[j][1]);
      if (j === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = w.color || wedgeCols[i % wedgeCols.length];
    ctx.fill();
    ctx.lineWidth = 1.0; ctx.strokeStyle = strokeW; ctx.stroke();
  }
  // Mirror walls (for *p, *pq)
  if (bd.mirrorWalls && bd.mirrorWalls.length) {
    ctx.strokeStyle = dark ? '#f26d6d' : '#c62828';
    ctx.lineWidth = 2.4;
    for (const seg of bd.mirrorWalls) {
      const pts = seg.pts || seg;
      if (!pts || pts.length < 2) continue;
      ctx.beginPath();
      for (let j = 0; j < pts.length; j++) {
        const px = gx(pts[j][0]), py = gy(pts[j][1]);
        if (j === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
  }
  // Holonomy collision arc
  if (bd.collisionArc && bd.collisionArc.length >= 2) {
    ctx.save();
    ctx.strokeStyle = dark ? '#ffab40' : '#d84315';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    for (let j = 0; j < bd.collisionArc.length; j++) {
      const px = gx(bd.collisionArc[j][0]), py = gy(bd.collisionArc[j][1]);
      if (j === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();
  }
  // Poles
  const drawPole = (pole, col) => {
    if (!pole) return;
    const px = gx(pole.x ?? pole[0] ?? 0), py = gy(pole.y ?? pole[1] ?? 0);
    ctx.beginPath(); ctx.arc(px, py, 6.2, 0, TAU);
    ctx.fillStyle = col; ctx.fill();
    ctx.lineWidth = 1.6; ctx.strokeStyle = ground; ctx.stroke();
    if (pole.label) {
      ctx.font = '600 12px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const ly = py < cy ? py - 15 : py + 15;
      ctx.fillStyle = ink; ctx.fillText(pole.label, px, ly);
    }
  };
  drawPole(bd.topPole, o.colors[0] || '#0072B2');
  drawPole(bd.botPole, o.colors[1] || '#D55E00');
  // Title & caption
  ctx.textAlign = 'center';
  ctx.fillStyle = ink;
  ctx.font = '600 14px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  if (bd.title) ctx.fillText(bd.title, cx, Math.max(20, cy - rG - 22));
  ctx.fillStyle = dark ? 'rgba(232,232,238,0.78)' : 'rgba(34,34,42,0.75)';
  ctx.font = '500 12px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const cap = bd.caption || bd.subtitle || '';
  if (cap) {
    const maxW = Math.max(180, W - 28);
    const words = cap.split(/\s+/), linesT = [];
    let cur = '';
    for (const wd of words) {
      const nxt = cur ? cur + ' ' + wd : wd;
      if (ctx.measureText(nxt).width > maxW && cur) { linesT.push(cur); cur = wd; } else cur = nxt;
    }
    if (cur) linesT.push(cur);
    const baseY = Math.min(H - 12 - (linesT.length - 1) * 15, cy + rG + 24);
    linesT.slice(0, 3).forEach((ln, idx) => ctx.fillText(ln, cx, baseY + idx * 15));
  }
  ctx.restore();
}

/**
 * Create a stateful spherical/bad 2D canvas painter holding per-disc scratch buffers
 * and the stereographic/Peirce drawer instance.
 */
export function createSpherePainter() {
  const drawSphereProjected = createSphereDrawer();
  let s2x = new Float64Array(64), s2y = new Float64Array(64);
  const _outP = [0, 0, 0], _pq = [0, 0];

  /**
   * Populate `markStats` after WebGL2 renders a spherical chart (globe / stereo / peirce).
   */
  function computeSphereGLMarkStats({ o, refSc, useViewOnRef, viewS, sphereChart, G, W, H, cx, cy, Rpx, marksOff, markStats }) {
    if (marksOff || o.motion || !refSc.cones) return;
    const ordsS = o.orders || null;
    if (sphereChart === 'globe') {
      for (let i = 0; i < refSc.cones.length; i++) {
        const c = refSc.cones[i];
        if (!c.p) continue;
        const p = useViewOnRef ? xform3(viewS, c.p) : c.p;
        if (p[2] < 0.02) continue;
        const ord = ordsS ? ordsS[c.f] : (c.order || 0);
        const px = cx + Rpx * p[0], py = cy - Rpx * p[1];
        const r = Math.max(3.0, Math.min(7.5, markRadius(Rpx * 0.72, MARK_UNIT) * (0.82 + 0.18 * p[2])));
        if (isRingOrder(ord) && r >= MARK_BADGE_R) {
          markStats.n[ord] = (markStats.n[ord] || 0) + 1;
          if (!markStats.big[ord] || r > markStats.big[ord].r + 1e-9) markStats.big[ord] = { x: px, y: py, r, ang: 0, corner: !!c.corner };
        } else if (marked(ord) && r >= 1.6) {
          const t0 = c.T ? (useViewOnRef ? xform3(viewS, [c.T[0], c.T[3], c.T[6]]) : [c.T[0], c.T[3], c.T[6]]) : [1, 0, 0];
          const ang = Math.atan2(-t0[1], t0[0]);
          markStats.n[ord] = (markStats.n[ord] || 0) + 1;
          if (!markStats.big[ord] || r > markStats.big[ord].r + 1e-9) markStats.big[ord] = { x: px, y: py, r, ang, corner: !!c.corner };
        } else {
          markStats.dots++;
        }
      }
    } else if (sphereChart === 'stereo') {
      for (let i = 0; i < refSc.cones.length; i++) {
        const c = refSc.cones[i];
        if (!c.p) continue;
        const p = useViewOnRef ? xform3(viewS, c.p) : c.p;
        if (p[2] < G.zCut) continue;
        projectSphereInto(G, p, _outP);
        const px = _outP[0], py = _outP[1], k = _outP[2];
        if (px < -20 || px > W + 20 || py < -20 || py > H + 20) continue;
        const ord = ordsS ? ordsS[c.f] : (c.order || 0);
        const r = Math.max(1.8, Math.min(9.5, markRadius(k * 0.72, MARK_UNIT)));
        if (isRingOrder(ord) && r >= MARK_BADGE_R) {
          markStats.n[ord] = (markStats.n[ord] || 0) + 1;
          if (!markStats.big[ord] || r > markStats.big[ord].r + 1e-9) markStats.big[ord] = { x: px, y: py, r, ang: 0, corner: !!c.corner };
        } else if (marked(ord) && r >= 1.6) {
          const T = c.T && useViewOnRef ? [
            viewS[0] * c.T[0] + viewS[1] * c.T[3] + viewS[2] * c.T[6], 0, 0,
            viewS[3] * c.T[0] + viewS[4] * c.T[3] + viewS[5] * c.T[6], 0, 0,
            viewS[6] * c.T[0] + viewS[7] * c.T[3] + viewS[8] * c.T[6], 0, 0,
          ] : c.T;
          const ang = markAngleSphere(G, T, p);
          markStats.n[ord] = (markStats.n[ord] || 0) + 1;
          if (!markStats.big[ord] || r > markStats.big[ord].r + 1e-9) markStats.big[ord] = { x: px, y: py, r, ang, corner: !!c.corner };
        } else {
          markStats.dots++;
        }
      }
    } else {
      const markTiles = peirceVisibleTiles(G, 1.2 * PEIRCE_K);
      for (let i = 0; i < refSc.cones.length; i++) {
        const c = refSc.cones[i];
        if (!c.p) continue;
        const p = useViewOnRef ? xform3(viewS, c.p) : c.p;
        s2ToPeirce(p, _pq);
        const u0 = _pq[0], v0 = _pq[1];
        const k = G.S * peirceConformalScale(p);
        const r = Math.max(1.8, Math.min(9.5, markRadius(k * 0.72, MARK_UNIT)));
        const ord = ordsS ? ordsS[c.f] : (c.order || 0);
        const onBranch = Math.abs(p[2]) < 1e-4 && (Math.abs(Math.abs(p[0]) - 1) < 1e-4 || Math.abs(Math.abs(p[1]) - 1) < 1e-4);
        for (let ti = 0; ti < markTiles.length; ti++) {
          const tile = markTiles[ti];
          if (onBranch && !tile.even) continue;
          const u = tile.even ? tile.m * PEIRCE_TILE + u0 : tile.m * PEIRCE_TILE - u0;
          const v = tile.even ? tile.n * PEIRCE_TILE + v0 : tile.n * PEIRCE_TILE - v0;
          const px = G.cx + G.S * (u + G.ox), py = G.cy - G.S * (v + G.oy);
          if (px < -20 || px > W + 20 || py < -20 || py > H + 20) continue;
          if (isRingOrder(ord) && r >= MARK_BADGE_R) {
            markStats.n[ord] = (markStats.n[ord] || 0) + 1;
            if (!markStats.big[ord] || r > markStats.big[ord].r + 1e-9) markStats.big[ord] = { x: px, y: py, r, ang: 0, corner: !!c.corner };
          } else if (marked(ord) && r >= 1.6) {
            markStats.n[ord] = (markStats.n[ord] || 0) + 1;
            if (!markStats.big[ord] || r > markStats.big[ord].r + 1e-9) markStats.big[ord] = { x: px, y: py, r, ang: 0, corner: !!c.corner };
          } else {
            markStats.dots++;
          }
        }
      }
    }
  }

  /**
   * Paint native-DPR 2D overlays (dashed mirrors, glides, cone marks, and feature name pills)
   * on top of the WebGL2 spherical canvas.
   */
  function paintSphereGLOverlay(ctx, { o, refSc, useViewOnRef, viewS, nS, sphereChart, G, W, H, cx, cy, Rpx, dark, ground, edge, ink, skipMarksDraw, hasNamesS, commaStats, markStats }) {
    if (!skipMarksDraw) {
      if (sphereChart === 'globe') {
        ctx.save();
        ctx.beginPath(); ctx.arc(cx, cy, Rpx, 0, TAU); ctx.clip();
        ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        const traceGlobeArc = (path, pts, closed = false) => {
          if (!pts || pts.length < 2) return false;
          const m = pts.length;
          const sub = [];
          const nSeg = closed ? m : m - 1;
          for (let i = 0; i < nSeg; i++) {
            const a0 = useViewOnRef ? xform3(viewS, pts[i]) : pts[i];
            const b0 = useViewOnRef ? xform3(viewS, pts[(i + 1) % m]) : pts[(i + 1) % m];
            const ch = Math.hypot(b0[0] - a0[0], b0[1] - a0[1], b0[2] - a0[2]);
            const steps = ch > 0.16 ? Math.min(8, Math.ceil(ch / 0.16)) : 1;
            for (let s = 0; s < steps; s++) {
              if (s === 0) sub.push(a0);
              else {
                const t = s / steps;
                const sx = a0[0] + t * (b0[0] - a0[0]), sy = a0[1] + t * (b0[1] - a0[1]), sz = a0[2] + t * (b0[2] - a0[2]);
                const sl = Math.hypot(sx, sy, sz) || 1;
                sub.push([sx / sl, sy / sl, sz / sl]);
              }
            }
          }
          if (!closed) {
            const last = pts[m - 1];
            sub.push(useViewOnRef ? xform3(viewS, last) : last);
          }
          const sm = sub.length, tot = closed ? sm : sm - 1;
          let penDown = false, drew = false;
          for (let i = 0; i < tot; i++) {
            const a = sub[i], b = sub[(i + 1) % sm];
            if (a[2] < 0 && b[2] < 0) { penDown = false; continue; }
            let p0 = a, p1 = b, broke = false;
            if (a[2] < 0 && b[2] >= 0) {
              const t = a[2] / (a[2] - b[2]);
              p0 = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), 0];
              penDown = false;
            } else if (a[2] >= 0 && b[2] < 0) {
              const t = a[2] / (a[2] - b[2]);
              p1 = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), 0];
              broke = true;
            }
            const x0 = cx + Rpx * p0[0], y0 = cy - Rpx * p0[1];
            const x1 = cx + Rpx * p1[0], y1 = cy - Rpx * p1[1];
            if (!penDown) { path.moveTo(x0, y0); penDown = true; }
            path.lineTo(x1, y1);
            drew = true;
            if (broke) penDown = false;
          }
          return drew;
        };
        const mInkS = o.mirrorInk || mirrorInk(dark, false);
        if (refSc.segs && refSc.segs.length) {
          const mp = new Path2D();
          let hasM = false;
          for (let i = 0; i < refSc.segs.length; i++) {
            const seg = refSc.segs[i];
            if (Array.isArray(seg) && seg.length >= 2 && traceGlobeArc(mp, seg, false)) hasM = true;
          }
          if (hasM) {
            ctx.save(); ctx.setLineDash([6, 4]); ctx.lineWidth = 1.25; ctx.strokeStyle = mInkS; ctx.stroke(mp); ctx.restore();
          }
        }
        if (refSc.glides && refSc.glides.length) {
          const gp = new Path2D();
          let hasG = false;
          for (let i = 0; i < refSc.glides.length; i++) {
            const g = refSc.glides[i], pts = g.pts || g;
            if (Array.isArray(pts) && pts.length >= 2 && traceGlobeArc(gp, pts, true)) hasG = true;
          }
          if (hasG) {
            ctx.save(); ctx.setLineDash([3, 4]); ctx.lineWidth = 1.25;
            ctx.strokeStyle = dark ? 'rgba(232,200,140,0.68)' : 'rgba(120,76,40,0.62)';
            ctx.stroke(gp); ctx.restore();
          }
        }
        if (refSc.cones && refSc.cones.length) {
          const ordsS = o.orders || null, ringBadgesS = [];
          ctx.beginPath();
          let hasDotsS = false;
          for (let i = 0; i < refSc.cones.length; i++) {
            const c = refSc.cones[i];
            if (!c.p) continue;
            const p = useViewOnRef ? xform3(viewS, c.p) : c.p;
            if (p[2] < 0.02) continue;
            const ord = ordsS ? ordsS[c.f] : (c.order || 0);
            const px = cx + Rpx * p[0], py = cy - Rpx * p[1];
            const r = Math.max(3.0, Math.min(7.5, markRadius(Rpx * 0.72, MARK_UNIT) * (0.82 + 0.18 * p[2])));
            if (isRingOrder(ord) && r >= MARK_BADGE_R) {
              ringBadgesS.push({ n: ord, x: px, y: py, r, f: c.f });
              continue;
            }
            if (marked(ord) && r >= 1.6) {
              const t0 = c.T ? (useViewOnRef ? xform3(viewS, [c.T[0], c.T[3], c.T[6]]) : [c.T[0], c.T[3], c.T[6]]) : [1, 0, 0];
              const ang = Math.atan2(-t0[1], t0[0]);
              markShape(ctx, ord, px, py, r, ang);
            } else {
              ctx.moveTo(px + r, py); ctx.arc(px, py, r, 0, TAU);
            }
            hasDotsS = true;
          }
          if (hasDotsS) { ctx.fillStyle = ink; ctx.globalAlpha = MARK_FADE; ctx.fill(); ctx.globalAlpha = 1; }
          for (const b of ringBadgesS) markBadge(ctx, b.n, b.x, b.y, b.r, ink, ground);
        }
        ctx.restore();
      } else {
        // Stereographic & Peirce: crisp native-DPR dashed mirrors, glides, marks, and name pills via drawSphereProjected overlay mode.
        let projSc = refSc;
        if (useViewOnRef) {
          const xformMat = (T) => [
            viewS[0] * T[0] + viewS[1] * T[3] + viewS[2] * T[6], viewS[0] * T[1] + viewS[1] * T[4] + viewS[2] * T[7], viewS[0] * T[2] + viewS[1] * T[5] + viewS[2] * T[8],
            viewS[3] * T[0] + viewS[4] * T[3] + viewS[5] * T[6], viewS[3] * T[1] + viewS[4] * T[4] + viewS[5] * T[7], viewS[3] * T[2] + viewS[4] * T[5] + viewS[5] * T[8],
            viewS[6] * T[0] + viewS[7] * T[3] + viewS[8] * T[6], viewS[6] * T[1] + viewS[7] * T[4] + viewS[8] * T[7], viewS[6] * T[2] + viewS[7] * T[5] + viewS[8] * T[8],
          ];
          projSc = {
            ...refSc,
            view: viewS,
            cones: (refSc.cones || []).map((c) => ({ ...c, p: xform3(viewS, c.p), T: c.T ? xformMat(c.T) : null })),
            segs: (refSc.segs || []).map((seg) => (Array.isArray(seg) ? seg.map((pt) => xform3(viewS, pt)) : seg)),
            mirrors: refSc.mirrors ? refSc.mirrors.map((mObj) => (mObj && mObj.pts ? { ...mObj, pts: mObj.pts.map((pt) => xform3(viewS, pt)) } : mObj)) : undefined,
            glides: (refSc.glides || []).map((g) => (g && g.pts ? { ...g, pts: g.pts.map((pt) => xform3(viewS, pt)) } : (Array.isArray(g) ? g.map((pt) => xform3(viewS, pt)) : g))),
          };
        }
        drawSphereProjected(ctx, G, { ...o, scene: projSc, sphereView: viewS, fluid: true, fluidOverlaySkip: false }, { ground, edge, ink, dark, isFluid: true, marksOff: false, roundOutline, commaStats, markStats });
        return;
      }
    }
    if (!hasNamesS) return;
    const selCS = (o.sel && o.sel.cones) || new Set();
    const plateS = dark ? 'rgba(23,34,32,0.86)' : 'rgba(255,255,255,0.88)';
    ctx.font = '600 12px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (sphereChart === 'globe') {
      for (let f = 0; f < nS; f++) {
        const text = o.names[f];
        if (!text) continue;
        let bestP = null;
        for (const c of refSc.cones || []) {
          if (c.f !== f || !c.p) continue;
          const p = useViewOnRef ? xform3(viewS, c.p) : c.p;
          if (p[2] > 0.15 && (!bestP || p[2] > bestP[2])) bestP = p;
        }
        if (!bestP) continue;
        const px = cx + Rpx * bestP[0], py = cy - Rpx * bestP[1] - 14;
        const w = ctx.measureText(text).width + 8;
        ctx.fillStyle = plateS; ctx.beginPath(); ctx.roundRect(px - w / 2, py - 9, w, 18, 5); ctx.fill();
        ctx.fillStyle = selCS.has(f) ? ink : (o.colors[f] || ink); ctx.fillText(text, px, py + 0.5);
      }
    } else if (sphereChart === 'stereo') {
      for (let f = 0; f < nS; f++) {
        const text = o.names[f];
        if (!text) continue;
        let best = null, bestD2 = Infinity;
        for (const c of refSc.cones || []) {
          if (c.f !== f || !c.p) continue;
          const p = useViewOnRef ? xform3(viewS, c.p) : c.p;
          if (p[2] < G.zCut) continue;
          projectSphereInto(G, p, _outP);
          const px = _outP[0], py = _outP[1];
          if (px < 24 || px > W - 24 || py < 28 || py > H - 20) continue;
          const d2 = (px - cx) * (px - cx) + (py - cy) * (py - cy);
          if (d2 < bestD2) { bestD2 = d2; best = [px, py]; }
        }
        if (!best) continue;
        const px = best[0], py = best[1] - 14;
        const w = ctx.measureText(text).width + 8;
        ctx.fillStyle = plateS; ctx.beginPath(); ctx.roundRect(px - w / 2, py - 9, w, 18, 5); ctx.fill();
        ctx.fillStyle = selCS.has(f) ? ink : (o.colors[f] || ink); ctx.fillText(text, px, py + 0.5);
      }
    } else {
      const markTiles = peirceVisibleTiles(G, 1.2 * PEIRCE_K);
      const bestPerF = new Array(nS).fill(null);
      const bestD2 = new Float64Array(nS).fill(Infinity);
      for (const c of refSc.cones || []) {
        if (c.f < 0 || c.f >= nS || !o.names[c.f] || !c.p) continue;
        const p = useViewOnRef ? xform3(viewS, c.p) : c.p;
        s2ToPeirce(p, _pq);
        const u0 = _pq[0], v0 = _pq[1];
        for (let ti = 0; ti < markTiles.length; ti++) {
          const tile = markTiles[ti];
          const u = tile.even ? tile.m * PEIRCE_TILE + u0 : tile.m * PEIRCE_TILE - u0;
          const v = tile.even ? tile.n * PEIRCE_TILE + v0 : tile.n * PEIRCE_TILE - v0;
          const px = G.cx + G.S * (u + G.ox), py = G.cy - G.S * (v + G.oy);
          if (px < 24 || px > W - 24 || py < 28 || py > H - 20) continue;
          const d2 = (px - cx) * (px - cx) + (py - cy) * (py - cy);
          if (d2 < bestD2[c.f]) { bestD2[c.f] = d2; bestPerF[c.f] = [px, py]; }
        }
      }
      for (let f = 0; f < nS; f++) {
        const best = bestPerF[f];
        if (!best) continue;
        const text = o.names[f];
        const px = best[0], py = best[1] - 14;
        const w = ctx.measureText(text).width + 8;
        ctx.fillStyle = plateS; ctx.beginPath(); ctx.roundRect(px - w / 2, py - 9, w, 18, 5); ctx.fill();
        ctx.fillStyle = selCS.has(f) ? ink : (o.colors[f] || ink); ctx.fillText(text, px, py + 0.5);
      }
    }
  }

  /**
   * Paint projected 2D spherical charts (Stereographic or Peirce Quincuncial) via sphere-draw.js.
   */
  function paintSphereProjected(ctx, G, o, opts) {
    drawSphereProjected(ctx, G, o, { ...opts, roundOutline });
  }

  /**
   * Paint the 2D canvas 3D orthographic globe (weave, commas, collars, mirrors, glides, marks, name pills, shading, rim).
   */
  function paintSphereGlobe(ctx, { o, scS, viewS, nS, W = 0, H = 0, cx, cy, Rpx, collarWmax, dark, ground, edge, ink, isFluid, marksOff, commaStats, markStats }) {
    const minDim = Math.max(1, Math.min(W > 0 ? W : 2 * cx, H > 0 ? H : 2 * cy));
    const byFS = Array.from({ length: nS }, () => []);
    for (const c of (scS && scS.cones) || []) if (c.f >= 0 && c.f < nS) byFS[c.f].push(c);
    const selCS = (o.sel && o.sel.cones) || new Set();
    const RIB_S = o.ribbon || 0.075;
    // Trace a 3D unit-sphere polyline onto path, clipping segments accurately at the limb z = 0
    const traceS2 = (path, pts, M, closed, fillMode = false, trackCommaSpan = false) => {
      if (!pts || pts.length < 2) return false;
      const m = pts.length;
      const w = new Array(m);
      let anyFront = false;
      for (let i = 0; i < m; i++) {
        const p = M ? xform3(M, pts[i]) : pts[i];
        w[i] = p;
        if (p[2] >= 0) anyFront = true;
      }
      if (!anyFront) return false;
      if (fillMode) {
        // Sutherland-Hodgman clip against z >= 0, preserving exact circular limb arcs when crossing z = 0
        const clipped = [];
        for (let i = 0; i < m; i++) {
          const a = w[i], b = w[(i + 1) % m];
          const inA = a[2] >= 0, inB = b[2] >= 0;
          if (inA) clipped.push({ p: a, idx: i, limbEnter: false });
          if (inA !== inB) {
            const t = a[2] / (a[2] - b[2]);
            const ix = a[0] + t * (b[0] - a[0]), iy = a[1] + t * (b[1] - a[1]);
            const l = Math.hypot(ix, iy) || 1;
            clipped.push({ p: [ix / l, iy / l, 0], idx: i, limbEnter: !inA && inB });
          }
        }
        if (clipped.length < 3) return false;
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (let i = 0; i < clipped.length; i++) {
          const cur = clipped[i], prev = clipped[(i + clipped.length - 1) % clipped.length];
          const px = cx + Rpx * cur.p[0], py = cy - Rpx * cur.p[1];
          if (trackCommaSpan && Number.isFinite(px) && Number.isFinite(py)) {
            if (px < minX) minX = px;
            if (px > maxX) maxX = px;
            if (py < minY) minY = py;
            if (py > maxY) maxY = py;
          }
          if (i === 0) {
            path.moveTo(px, py);
          } else if (cur.limbEnter && Math.abs(prev.p[2]) < 1e-6 && Math.abs(cur.p[2]) < 1e-6) {
            const angA = Math.atan2(-prev.p[1], prev.p[0]);
            const angB = Math.atan2(-cur.p[1], cur.p[0]);
            let d = angB - angA;
            while (d > Math.PI) d -= TAU;
            while (d <= -Math.PI) d += TAU;
            let ccw = d < 0;
            // Verify arc orientation using the midpoint of skipped behind-limb vertices when available
            let mx = 0, my = 0;
            for (let k = (prev.idx + 1) % m; k !== (cur.idx + 1) % m; k = (k + 1) % m) {
              mx += w[k][0]; my += w[k][1];
            }
            if (mx * mx + my * my > 1e-10) {
              const angM = Math.atan2(-my, mx);
              const ccwSpan = ((angA - angB) % TAU + TAU) % TAU;
              const midFromA = ((angA - angM) % TAU + TAU) % TAU;
              ccw = midFromA <= ccwSpan + 1e-4;
            }
            path.arc(cx, cy, Rpx, angA, angB, ccw);
          } else {
            path.lineTo(px, py);
          }
        }
        const first = clipped[0], last = clipped[clipped.length - 1];
        if (first.limbEnter && Math.abs(last.p[2]) < 1e-6 && Math.abs(first.p[2]) < 1e-6) {
          const angA = Math.atan2(-last.p[1], last.p[0]);
          const angB = Math.atan2(-first.p[1], first.p[0]);
          let d = angB - angA;
          while (d > Math.PI) d -= TAU;
          while (d <= -Math.PI) d += TAU;
          let ccw = d < 0;
          let mx = 0, my = 0;
          for (let k = (last.idx + 1) % m; k !== (first.idx + 1) % m; k = (k + 1) % m) {
            mx += w[k][0]; my += w[k][1];
          }
          if (mx * mx + my * my > 1e-10) {
            const angM = Math.atan2(-my, mx);
            const ccwSpan = ((angA - angB) % TAU + TAU) % TAU;
            const midFromA = ((angA - angM) % TAU + TAU) % TAU;
            ccw = midFromA <= ccwSpan + 1e-4;
          }
          path.arc(cx, cy, Rpx, angA, angB, ccw);
        }
        if (trackCommaSpan && commaStats && maxX >= minX && maxY >= minY) {
          const spanFrac = Math.max(maxX - minX, maxY - minY) / minDim;
          if (spanFrac > (commaStats.maxSpanFrac || 0)) commaStats.maxSpanFrac = spanFrac;
        }
        path.closePath();
        return true;
      }
      const total = closed ? m : m - 1;
      let penDown = false;
      for (let i = 0; i < total; i++) {
        const a = w[i], b = w[(i + 1) % m];
        if (a[2] < 0 && b[2] < 0) { penDown = false; continue; }
        let p0 = a, p1 = b, broke = false;
        if (a[2] < 0 && b[2] >= 0) {
          const t = a[2] / (a[2] - b[2]);
          p0 = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), 0];
          penDown = false;
        } else if (a[2] >= 0 && b[2] < 0) {
          const t = a[2] / (a[2] - b[2]);
          p1 = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), 0];
          broke = true;
        }
        const x0 = cx + Rpx * p0[0], y0 = cy - Rpx * p0[1];
        const x1 = cx + Rpx * p1[0], y1 = cy - Rpx * p1[1];
        if (!penDown) { path.moveTo(x0, y0); penDown = true; }
        path.lineTo(x1, y1);
        if (broke) penDown = false;
      }
      return true;
    };

    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, Rpx, 0, TAU);
    const globeGrad = isFluid ? null : ctx.createRadialGradient(cx - 0.30 * Rpx, cy - 0.30 * Rpx, 0.06 * Rpx, cx, cy, Rpx * 1.04);
    if (globeGrad) {
      globeGrad.addColorStop(0, dark ? '#20302d' : '#fbfefd');
      globeGrad.addColorStop(0.76, ground);
      globeGrad.addColorStop(1, dark ? '#101817' : '#d8e7e3');
      ctx.fillStyle = globeGrad; ctx.fill();
    }
    ctx.clip();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';

    // 1. Spherical weave (great-circle bands) — plain or Kagome interlaced over/under
    if (!isFluid && o.sphereWeave && o.sphereWeave.bands && o.sphereWeave.bands.length) {
      const bands = o.sphereWeave.bands;
      if (o.woven) {
        const bandWidth = (b) => Math.max(2.0, Math.min(13, (b.half || 0.03) * 2.35 * Rpx));
        const viewNormals = bands.map((b) => {
          const v = xform3(viewS, b.n);
          const l = Math.hypot(v[0], v[1], v[2]) || 1;
          return [v[0] / l, v[1] / l, v[2] / l];
        });
        // Pass 1: paint every band with halo (over earlier bands), dark edge, and body
        for (let bi = 0; bi < bands.length; bi++) {
          const b = bands[bi];
          const path = new Path2D();
          if (!traceS2(path, b.pts, viewS, true, false)) continue;
          const w = bandWidth(b);
          const edgeW = w + Math.max(1.4, w * 0.36);
          const haloW = edgeW + Math.max(2.2, w * 0.65);
          if (bi > 0 && globeGrad) {
            ctx.strokeStyle = globeGrad;
            ctx.lineWidth = haloW;
            ctx.stroke(path);
          }
          ctx.strokeStyle = mixHex(b.color, edge, 0.62);
          ctx.lineWidth = edgeW;
          ctx.stroke(path);
          ctx.strokeStyle = b.color;
          ctx.lineWidth = w;
          ctx.stroke(path);
        }
        // Pass 2: repaint interlaced over-crossing arcs on the front hemisphere
        const crossings = o.sphereWeave.crossings || [];
        const vertexDone = [];
        const sampleArc = (q, tVec, angHalf) => {
          const N = 8, pts = new Array(N + 1);
          for (let i = 0; i <= N; i++) {
            const a = -angHalf + (2 * angHalf * i) / N;
            const ca = Math.cos(a), sa = Math.sin(a);
            pts[i] = [ca * q[0] + sa * tVec[0], ca * q[1] + sa * tVec[1], ca * q[2] + sa * tVec[2]];
          }
          return pts;
        };
        const paintPatch = (band, q, angHalf) => {
          const nv = viewNormals[band.index];
          const tx0 = nv[1] * q[2] - nv[2] * q[1];
          const ty0 = nv[2] * q[0] - nv[0] * q[2];
          const tz0 = nv[0] * q[1] - nv[1] * q[0];
          const tl = Math.hypot(tx0, ty0, tz0);
          if (!(tl > 1e-6)) return;
          const tVec = [tx0 / tl, ty0 / tl, tz0 / tl];
          const w = bandWidth(band);
          const edgeW = w + Math.max(1.4, w * 0.36);
          const haloW = edgeW + Math.max(2.2, w * 0.65);
          const haloP = new Path2D(), rimP = new Path2D(), bodyP = new Path2D();
          const hasH = traceS2(haloP, sampleArc(q, tVec, angHalf), null, false, false);
          traceS2(rimP, sampleArc(q, tVec, angHalf * 1.04), null, false, false);
          traceS2(bodyP, sampleArc(q, tVec, angHalf * 1.08), null, false, false);
          if (!hasH) return;
          ctx.save();
          ctx.lineCap = 'butt';
          if (globeGrad) { ctx.strokeStyle = globeGrad; ctx.lineWidth = haloW; ctx.stroke(haloP); }
          ctx.strokeStyle = mixHex(band.color, edge, 0.62); ctx.lineWidth = edgeW; ctx.stroke(rimP);
          ctx.strokeStyle = band.color; ctx.lineWidth = w; ctx.stroke(bodyP);
          ctx.restore();
        };
        for (const cr of crossings) {
          let q = xform3(viewS, cr.p);
          if (q[2] < 0) q = [-q[0], -q[1], -q[2]];
          if (q[2] < 0.02) continue;
          // Detect multi-way vertices where >= 3 bands meet so we paint one clean winning band there
          const near = [];
          for (let bi = 0; bi < bands.length; bi++) {
            const nv = viewNormals[bi];
            if (Math.abs(q[0] * nv[0] + q[1] * nv[1] + q[2] * nv[2]) < 0.045) near.push(bi);
          }
          if (near.length >= 3) {
            if (vertexDone.some((u) => Math.hypot(u[0] - q[0], u[1] - q[1], u[2] - q[2]) < 0.08)) continue;
            vertexDone.push(q);
            const winIdx = near[0];
            const wMax = Math.max(...near.map((bi) => bandWidth(bands[bi])));
            const angHalf = Math.min(0.32, Math.max(0.075, (wMax * 1.6 + 6) / Rpx));
            paintPatch(bands[winIdx], q, angHalf);
            continue;
          }
          if (cr.over > cr.under) continue;
          const bOver = bands[cr.over], bUnder = bands[cr.under];
          const na = viewNormals[cr.over], nb = viewNormals[cr.under];
          const cxv = na[1] * nb[2] - na[2] * nb[1], cyv = na[2] * nb[0] - na[0] * nb[2], czv = na[0] * nb[1] - na[1] * nb[0];
          const sinCross = Math.max(0.22, Math.hypot(cxv, cyv, czv));
          const underW = bandWidth(bUnder);
          const angHalf = Math.min(0.34, Math.max(0.065, ((underW * 1.55 + 6) / sinCross) / Rpx));
          paintPatch(bOver, q, angHalf);
        }
      } else {
        for (const b of bands) {
          const path = new Path2D();
          if (!traceS2(path, b.pts, viewS, true, false)) continue;
          const w = Math.max(1.6, Math.min(11, (b.half || 0.03) * 2 * Rpx));
          ctx.strokeStyle = mixHex(b.color, edge, 0.62);
          ctx.lineWidth = w + Math.max(1.2, w * 0.34);
          ctx.stroke(path);
          ctx.strokeStyle = b.color;
          ctx.lineWidth = w;
          ctx.stroke(path);
        }
      }
    }

    // 2 & 3. Spherical commas and collars (outline-only collars paint underneath commas)
    const paintSphereCommas2D = () => {
    if (!isFluid && o.sphereCommas && o.sphereCommas.polys && o.sphereCommas.polys.length) {
      const byCol = new Map();
      const roundS2 = (path, pts, M) => {
        const m = pts.length;
        if (m < 3) return false;
        if (s2x.length < m) { s2x = new Float64Array(m + 32); s2y = new Float64Array(m + 32); }
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (let i = 0; i < m; i++) {
          const q = xform3(M, pts[i]);
          if (!(q[2] >= 0)) return false;
          const px = cx + Rpx * q[0], py = cy - Rpx * q[1];
          s2x[i] = px; s2y[i] = py;
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
        }
        if (commaStats && maxX >= minX && maxY >= minY) {
          const spanFrac = Math.max(maxX - minX, maxY - minY) / minDim;
          if (spanFrac > (commaStats.maxSpanFrac || 0)) commaStats.maxSpanFrac = spanFrac;
        }
        roundOutline(path, s2x, s2y, m);
        return true;
      };
      for (const p of o.sphereCommas.polys) {
        const c3 = xform3(viewS, p.center);
        if (c3[2] < -0.25) continue;
        const col = o.colors[p.colorIdx % Math.max(1, o.colors.length)] || '#0072B2';
        let path = byCol.get(col);
        if (!path) byCol.set(col, (path = new Path2D()));
        // (one that faces the eye whole: the curve through its points; one the limb cuts: its straight sides, cut)
        if (roundS2(path, p.pts, viewS)) commaStats.round++; else { traceS2(path, p.pts, viewS, true, true, true); commaStats.plain++; }
      }
      for (const [col, path] of byCol) { ctx.fillStyle = col; ctx.fill(path); }
    }
    };

    // 3. Spherical collars / pebbles / rings / ripples
    const paintSphereCollars2D = () => {
    if (!isFluid && o.collar && o.collar.length) {
      for (let f = nS - 1; f >= 0; f--) {
        const got = o.collar[f];
        if (!got) continue;
        const strands = got.strands ? got : [got];
        const at = scS && scS.rims && scS.rims.length ? byFS[f].concat(scS.rims.filter((r) => r.f === f)) : byFS[f];
        if (!at.length) continue;
        const col = o.colors[f] || '#0072B2';
        const flipCol = got.flipColor || null;
        const detFlip = flipCol ? at.map((c) => !!(c.T && (
          c.T[0] * (c.T[4] * c.T[8] - c.T[5] * c.T[7])
          - c.T[1] * (c.T[3] * c.T[8] - c.T[5] * c.T[6])
          + c.T[2] * (c.T[3] * c.T[7] - c.T[4] * c.T[6])
        ) < 0)) : null;
        const mailP = new Path2D(), edgeP = new Path2D(), plainP = new Path2D(), fillP = new Path2D();
        const edgeFlipP = flipCol ? new Path2D() : null, fillFlipP = flipCol ? new Path2D() : null;
        let hasMail = false, hasEdge = false, hasPlain = false, hasFill = false, hasEdgeFlip = false, hasFillFlip = false;
        let mailW = 3, edgeW = 1.1, plainW = 1.6;
        for (const poly of strands) {
          if (!poly || poly.length < 2) continue;
          const open = !!poly.open, look = poly.look || 'mail';
          const rib = poly.rib || RIB_S, wmax = collarWmax(poly);
          const wPx = Math.max(0.9, Math.min(wmax, rib * 2 * Rpx));
          for (let ci = 0; ci < at.length; ci++) {
            const c = at[ci];
            const flipped = !!(detFlip && detFlip[ci]);
            if (look === 'fill') {
              if (traceS2(flipped ? fillFlipP : fillP, poly, c.T, !open, true)) {
                if (flipped) hasFillFlip = true; else hasFill = true;
              }
            } else if (look === 'edge') {
              edgeW = Math.max(EDGE_MIN, Math.min(wmax, wPx));
              if (traceS2(flipped ? edgeFlipP : edgeP, poly, c.T, !open, false)) {
                if (flipped) hasEdgeFlip = true; else hasEdge = true;
              }
            } else if (look === 'plain') {
              plainW = Math.max(0.8, Math.min(wmax, wPx));
              if (traceS2(plainP, poly, c.T, !open, false)) hasPlain = true;
            } else {
              mailW = Math.max(1.0, Math.min(wmax, wPx));
              if (traceS2(mailP, poly, c.T, !open, false)) hasMail = true;
            }
          }
        }
        if (selCS.has(f)) {
          ctx.strokeStyle = dark ? 'rgba(255,214,64,0.9)' : 'rgba(255,196,0,0.95)';
          if (hasMail) { ctx.lineWidth = mailW + Math.max(4, mailW * 0.9); ctx.stroke(mailP); }
          if (hasPlain) { ctx.lineWidth = plainW + 4; ctx.stroke(plainP); }
        }
        if (hasFill) { ctx.fillStyle = col; ctx.fill(fillP); }
        if (hasFillFlip) { ctx.fillStyle = flipCol; ctx.fill(fillFlipP); }
        if (hasMail) {
          ctx.strokeStyle = mixHex(col, edge, 0.62);
          ctx.lineWidth = mailW + Math.max(1.1, mailW * 0.34);
          ctx.stroke(mailP);
          ctx.strokeStyle = col;
          ctx.lineWidth = mailW;
          ctx.stroke(mailP);
        }
        if (hasEdge) { ctx.strokeStyle = mixHex(col, edge, 0.62); ctx.lineWidth = edgeW; ctx.stroke(edgeP); }
        if (hasEdgeFlip) { ctx.strokeStyle = mixHex(flipCol, edge, 0.62); ctx.lineWidth = edgeW; ctx.stroke(edgeFlipP); }
        if (hasPlain) { ctx.strokeStyle = col; ctx.lineWidth = plainW; ctx.stroke(plainP); }
      }
    }
    };
    const outlineFirstS = !!(o.collar && (o.collar.outlineOnly || (Array.isArray(o.collar) && o.collar.some((c) => c && c.outlineOnly))));
    if (outlineFirstS) { paintSphereCollars2D(); paintSphereCommas2D(); }
    else { paintSphereCommas2D(); paintSphereCollars2D(); }

    // 4. Spherical mirror arcs & antipodal glides
    const mInkS = o.mirrorInk || mirrorInk(dark, isFluid);
    if (!marksOff && scS && scS.segs && scS.segs.length) {
      const mp = new Path2D();
      for (const seg of scS.segs) {
        if (Array.isArray(seg) && seg.length >= 2) traceS2(mp, seg, null, false, false);
      }
      ctx.save(); ctx.setLineDash([6, 4]); ctx.lineWidth = isFluid ? 1.1 : 1.25; ctx.strokeStyle = mInkS; ctx.stroke(mp); ctx.restore();
    }
    if (!marksOff && scS && scS.glides && scS.glides.length) {
      const gp = new Path2D();
      for (const g of scS.glides) {
        const pts = g.pts || g;
        if (Array.isArray(pts) && pts.length >= 2) traceS2(gp, pts, null, false, false);
      }
      ctx.save(); ctx.setLineDash([3, 4]); ctx.lineWidth = isFluid ? 1.1 : 1.25;
      ctx.strokeStyle = isFluid ? (dark ? 'rgba(232,200,140,0.46)' : 'rgba(120,76,40,0.42)') : (dark ? 'rgba(232,200,140,0.68)' : 'rgba(120,76,40,0.62)');
      ctx.stroke(gp); ctx.restore();
    }

    // 5. Spherical cone & corner marks (front hemisphere)
    const ordsS = o.orders || null, ringBadgesS = [];
    ctx.beginPath();
    let hasDotsS = false;
    for (const c of (!marksOff && scS && scS.cones) || []) {
      if (!c.p || c.p[2] < 0.02) continue;
      const ord = ordsS ? ordsS[c.f] : (c.order || 0);
      const px = cx + Rpx * c.p[0], py = cy - Rpx * c.p[1];
      const foreshort = 0.82 + 0.18 * c.p[2];
      const r = Math.max(3.0, Math.min(7.5, markRadius(Rpx * 0.72, MARK_UNIT) * foreshort));
      if (isRingOrder(ord) && r >= MARK_BADGE_R) {
        ringBadgesS.push({ n: ord, x: px, y: py, r, f: c.f });
        markStats.n[ord] = (markStats.n[ord] || 0) + 1;
        if (!markStats.big[ord] || r > markStats.big[ord].r + 1e-9) markStats.big[ord] = { x: px, y: py, r, ang: 0, corner: !!c.corner };
        continue;
      }
      if (marked(ord) && r >= 1.6) {
        const tx0 = c.T ? c.T[0] : 1, ty0 = c.T ? -c.T[3] : 0;
        const ang = Math.atan2(ty0, tx0);
        markStats.n[ord] = (markStats.n[ord] || 0) + 1;
        if (!markStats.big[ord] || r > markStats.big[ord].r + 1e-9) markStats.big[ord] = { x: px, y: py, r, ang, corner: !!c.corner };
        markShape(ctx, ord, px, py, r, ang);
      } else {
        markStats.dots++;
        ctx.moveTo(px + r, py); ctx.arc(px, py, r, 0, TAU);
      }
      hasDotsS = true;
    }
    if (hasDotsS) { ctx.fillStyle = ink; ctx.globalAlpha = isFluid ? 0.78 : MARK_FADE; ctx.fill(); ctx.globalAlpha = 1; }
    for (const b of ringBadgesS) markBadge(ctx, b.n, b.x, b.y, b.r, isFluid ? o.colors[b.f] || ink : ink, ground);

    // Selected cones & feature name pills on front hemisphere when decomposing
    if (o.names && o.names.some(Boolean)) {
      const plateS = dark ? 'rgba(23,34,32,0.86)' : 'rgba(255,255,255,0.88)';
      ctx.font = '600 12px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (let f = 0; f < nS; f++) {
        const text = o.names[f];
        if (!text) continue;
        let best = null;
        for (const c of byFS[f]) if (c.p && c.p[2] > 0.15 && (!best || c.p[2] > best.p[2])) best = c;
        if (!best) continue;
        const px = cx + Rpx * best.p[0], py = cy - Rpx * best.p[1] - 14;
        const w = ctx.measureText(text).width + 8;
        ctx.fillStyle = plateS; ctx.beginPath(); ctx.roundRect(px - w / 2, py - 9, w, 18, 5); ctx.fill();
        ctx.fillStyle = selCS.has(f) ? ink : (o.colors[f] || ink); ctx.fillText(text, px, py + 0.5);
      }
    }

    // 6. Subtle 3D rim shading overlay (skipped in fluid mode so WebGL2 shows through cleanly)
    if (!isFluid) {
      const shadeGrad = ctx.createRadialGradient(cx - 0.18 * Rpx, cy - 0.18 * Rpx, 0.55 * Rpx, cx, cy, Rpx);
      shadeGrad.addColorStop(0, 'rgba(0,0,0,0)');
      shadeGrad.addColorStop(1, dark ? 'rgba(0,0,0,0.34)' : 'rgba(20,40,38,0.14)');
      ctx.fillStyle = shadeGrad; ctx.fillRect(cx - Rpx, cy - Rpx, 2 * Rpx, 2 * Rpx);
    }
    ctx.restore();
    ctx.beginPath(); ctx.arc(cx, cy, Rpx, 0, TAU);
    ctx.lineWidth = 1.3; ctx.strokeStyle = dark ? '#5d6b68' : '#7d8a87'; ctx.stroke();
  }

  return {
    paintBad: paintBadOrbifold,
    computeSphereGLMarkStats,
    paintSphereGLOverlay,
    paintSphereProjected,
    paintSphereGlobe,
  };
}
