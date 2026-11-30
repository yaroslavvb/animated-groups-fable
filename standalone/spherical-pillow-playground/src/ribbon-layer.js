// ribbon-layer.js — 2D canvas renderer for lifted spherical chainmail curves in the Poincaré disk (H) or plane (E).
// Styled in the parchment/dark braided-ribbon aesthetic of pqrs-pillows' chainmail-layer.js:
// soft shadow, dark edge, vivid ribbon color, center highlight line, plus embossed 3D cone studs.
// Caches canvas bounds across ResizeObserver so per-frame rAF draws perform zero layout reads (120 Hz clean).

import { CHAIN_PALETTE, ribbonPx, MARK_DISC, MARK_CORNERS } from '../../pqrs-pillows/src/chainmail-layer.js';

const TAU = 2 * Math.PI;
const W_MIN_BASE = 0.42;
const FINE_PX = 28;
const MARK = 0.76;
const MARK_STUD = 3;
const BEVEL = 0.27;
const LIGHT = [0.54, 0.84];
const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);

export const PLAY_PALETTE = {
  light: {
    ...CHAIN_PALETTE.light,
    colors: [...CHAIN_PALETTE.light.cones, '#C48B00', '#4D6478'],
  },
  dark: {
    ...CHAIN_PALETTE.dark,
    colors: [...CHAIN_PALETTE.dark.cones, '#e0ac34', '#7ea0bd'],
  },
};

export const COLOR_RGB = PLAY_PALETTE.light.colors.map((hex) => [
  parseInt(hex.slice(1, 3), 16) / 255,
  parseInt(hex.slice(3, 5), 16) / 255,
  parseInt(hex.slice(5, 7), 16) / 255,
]);

export const COLOR_RGB_DARK = PLAY_PALETTE.dark.colors.map((hex) => [
  parseInt(hex.slice(1, 3), 16) / 255,
  parseInt(hex.slice(3, 5), 16) / 255,
  parseInt(hex.slice(5, 7), 16) / 255,
]);

export function createRibbonLayer(canvas) {
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, dpr = 1;
  let cachedW = 0, cachedH = 0;
  const stats = { tiles: 0, chunks: 0, ms: 0 };

  function measure() {
    const r = canvas.getBoundingClientRect();
    cachedW = Math.max(1, Math.round(r.width));
    cachedH = Math.max(1, Math.round(r.height));
  }
  measure();
  let ro = null;
  if (typeof ResizeObserver === 'function') {
    ro = new ResizeObserver(() => measure());
    ro.observe(canvas);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', measure, { passive: true });
  }

  function size() {
    if (!cachedW || !cachedH) measure();
    const d = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    if (cachedW !== W || cachedH !== H || d !== dpr || canvas.width !== Math.round(cachedW * d) || canvas.height !== Math.round(cachedH * d)) {
      W = cachedW; H = cachedH; dpr = d;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
  }

  function clear() {
    size();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
  }

  function strokeRibbons(list, colorHex, pal) {
    if (!list.length) return;
    // 1. Soft shadow
    ctx.save();
    ctx.translate(0.9, 1.4);
    ctx.strokeStyle = pal.shadow;
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (b.w >= 2) {
        ctx.lineWidth = b.w + 2.2 * clamp(b.w * 0.16, 0.9, 2.2);
        ctx.stroke(b.path);
      }
    }
    ctx.restore();
    // 2. Dark edge
    ctx.strokeStyle = pal.edge;
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (b.w >= 0.9) {
        ctx.lineWidth = b.w + 2 * clamp(b.w * 0.16, 0.3, 2.2);
        ctx.stroke(b.path);
      }
    }
    // 3. Vivid fill
    ctx.strokeStyle = colorHex;
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      ctx.lineWidth = b.w;
      ctx.stroke(b.path);
    }
    // 4. Center highlight
    ctx.strokeStyle = pal.light;
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (b.w >= 3.2) {
        ctx.lineWidth = Math.max(0.7, b.w * 0.25);
        ctx.stroke(b.path);
      }
    }
  }

  function drawEmbossedMarks(byF, pal) {
    const markPath = (path, f, x, y, r) => {
      if (f === 0) { path.moveTo(x + MARK_DISC * r, y); path.arc(x, y, MARK_DISC * r, 0, TAU); return; }
      const corners = MARK_CORNERS[f];
      path.moveTo(x + corners[0][0] * r, y - corners[0][1] * r);
      for (let i = 1; i < corners.length; i++) path.lineTo(x + corners[i][0] * r, y - corners[i][1] * r);
      path.closePath();
    };

    for (let f = 0; f < 4; f++) {
      const items = byF[f];
      if (!items || !items.length) continue;
      const small = new Path2D();
      const studs = new Map();
      let anySmall = false;
      for (let i = 0; i < items.length; i++) {
        const it = items[i], r = MARK * it.w;
        if (r < 1.2) continue;
        if (r < MARK_STUD) { markPath(small, f, it.sx, it.sy, r); anySmall = true; continue; }
        const b = Math.round(Math.log2(r) * 4);
        let stud = studs.get(b);
        if (!stud) {
          stud = { r: Math.pow(2, b / 4), path: new Path2D(), around: new Path2D() };
          stud.around.rect(-1e4, -1e4, 2e4, 2e4);
          studs.set(b, stud);
        }
        markPath(stud.path, f, it.sx, it.sy, r);
        markPath(stud.around, f, it.sx, it.sy, r);
      }
      if (anySmall) {
        ctx.fillStyle = pal.cones[f]; ctx.fill(small);
        ctx.strokeStyle = pal.ink; ctx.lineWidth = 0.6; ctx.stroke(small);
      }
      for (const stud of studs.values()) {
        const edge = clamp(0.22 * stud.r, 0.7, 1.5), d = clamp(BEVEL * stud.r, 0.8, 2);
        ctx.save();
        ctx.translate(0.9, 1.4);
        ctx.fillStyle = pal.shadow; ctx.strokeStyle = pal.shadow; ctx.lineWidth = 2 * edge;
        ctx.fill(stud.path); ctx.stroke(stud.path);
        ctx.restore();
        ctx.strokeStyle = pal.edge; ctx.lineWidth = 2 * edge; ctx.stroke(stud.path);
        ctx.fillStyle = pal.cones[f]; ctx.fill(stud.path);
        ctx.save();
        ctx.clip(stud.path);
        ctx.translate(LIGHT[0] * d, LIGHT[1] * d); ctx.fillStyle = pal.lit; ctx.fill(stud.around, 'evenodd');
        ctx.translate(-2 * LIGHT[0] * d, -2 * LIGHT[1] * d); ctx.fillStyle = pal.shade; ctx.fill(stud.around, 'evenodd');
        ctx.restore();
      }
    }
  }

  function bucketOf(buckets, w) {
    const b = Math.round(Math.log2(w) * 6);
    let bucket = buckets.get(b);
    if (!bucket) { bucket = { w: Math.pow(2, b / 6), path: new Path2D() }; buckets.set(b, bucket); }
    return bucket;
  }

  function draw({ kind, pattern, V, cx, cy, R, dark = false, widthMul = 1, showMarks = true }) {
    const t0 = performance.now();
    size();
    const pal = dark ? PLAY_PALETTE.dark : PLAY_PALETTE.light;
    const isH = kind === 'H';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath();
    if (isH) ctx.arc(cx, cy, R + 0.75, 0, TAU); else ctx.rect(0, 0, W, H);
    ctx.fillStyle = pal.floor;
    ctx.fill();
    ctx.clip();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const baseW = ribbonPx(R, kind);
    const wMax = baseW * clamp(widthMul, 0.4, 2.0);
    const nCurves = pattern.curves ? pattern.curves.length : 0;
    const wMin = nCurves >= 10 ? 0.62 : nCurves >= 6 ? 0.52 : W_MIN_BASE;

    // ---- Fast path for native intrinsic Voronoi (reuses chainmail.js cones + copies) ----
    if (pattern.nativeChain) {
      const chain = pattern.nativeChain;
      let focus, radius;
      if (isH) {
        focus = [-V[6], -V[7], V[8]];
        radius = Math.min(6.4, Math.acosh(Math.max(1.5, (2 * wMax) / wMin - 1)));
      } else {
        focus = [-(V[0] * V[2] + V[3] * V[5]), -(V[1] * V[2] + V[4] * V[5]), 1];
        let far = 0;
        for (const c of chain.cones) if (c) far = Math.max(far, c.reach);
        radius = Math.hypot(W, H) / (2 * R) + far + 0.05;
      }
      const copies = chain.copies(focus, radius);
      const byF = [[], [], [], []];
      for (let i = 0; i < copies.length; i++) {
        const cp = copies[i], M = cp.M;
        const T = [
          V[0] * M[0] + V[1] * M[3] + V[2] * M[6], V[0] * M[1] + V[1] * M[4] + V[2] * M[7], V[0] * M[2] + V[1] * M[5] + V[2] * M[8],
          V[3] * M[0] + V[4] * M[3] + V[5] * M[6], V[3] * M[1] + V[4] * M[4] + V[5] * M[7], V[3] * M[2] + V[4] * M[5] + V[5] * M[8],
          V[6] * M[0] + V[7] * M[3] + V[8] * M[6], V[6] * M[1] + V[7] * M[4] + V[8] * M[7], V[6] * M[2] + V[7] * M[5] + V[8] * M[8],
        ];
        const c = chain.cones[cp.f].centre;
        const x = T[0] * c[0] + T[1] * c[1] + T[2] * c[2];
        const y = T[3] * c[0] + T[4] * c[1] + T[5] * c[2];
        const z = isH ? T[6] * c[0] + T[7] * c[1] + T[8] * c[2] : 1;
        const k = isH ? R / (1 + z) : R;
        const sx = isH ? cx + x * k : cx + R * x;
        const sy = isH ? cy - y * k : cy - R * y;
        const w = isH ? (wMax * 2) / (1 + z) : wMax * 0.85;
        const mw = isH ? (baseW * 2) / (1 + z) : baseW * 0.85;
        if (isH && w < wMin) continue;
        byF[cp.f].push({ T, k, sx, sy, w, mw });
      }
      const X = (T, p) => {
        const x = T[0] * p[0] + T[1] * p[1] + T[2] * p[2];
        return isH ? cx + (R * x) / (1 + T[6] * p[0] + T[7] * p[1] + T[8] * p[2]) : cx + R * x;
      };
      const Y = (T, p) => {
        const y = T[3] * p[0] + T[4] * p[1] + T[5] * p[2];
        return isH ? cy - (R * y) / (1 + T[6] * p[0] + T[7] * p[1] + T[8] * p[2]) : cy - R * y;
      };
      const traceClosed = (path, T, pts, step) => {
        path.moveTo(X(T, pts[0]), Y(T, pts[0]));
        for (let i = step; i < pts.length; i += step) path.lineTo(X(T, pts[i]), Y(T, pts[i]));
        path.closePath();
      };

      if (pattern.showCells) {
        const rims = new Path2D();
        for (let f = 0; f < 4; f++) {
          const cone = chain.cones[f];
          if (!cone || cone.cell.length < 3) continue;
          for (const it of byF[f]) if (it.mw >= 1.6) traceClosed(rims, it.T, cone.cell, 1);
        }
        ctx.globalAlpha = 0.55; ctx.strokeStyle = pal.cell; ctx.lineWidth = 1.4; ctx.stroke(rims); ctx.globalAlpha = 1;
      }

      for (let f = 3; f >= 0; f--) {
        const cone = chain.cones[f];
        if (!cone || cone.ring.length < 3) continue;
        const buckets = new Map(), N = cone.ring.length;
        for (const it of byF[f]) {
          const bucket = bucketOf(buckets, it.w), px = cone.reach * it.k;
          if (px >= FINE_PX && cone.fine && cone.fine.length > N) { traceClosed(bucket.path, it.T, cone.fine, 1); continue; }
          const step = px < 5 ? Math.max(1, Math.floor(N / 6)) : px < 12 ? Math.max(1, Math.floor(N / 12)) : px < 20 ? 2 : 1;
          traceClosed(bucket.path, it.T, cone.ring, N % step === 0 ? step : 1);
        }
        strokeRibbons([...buckets.values()], pal.cones[f], pal);
      }

      if (showMarks) {
        const markByF = byF.map((arr) => arr.map((it) => ({ sx: it.sx, sy: it.sy, w: it.mw })));
        drawEmbossedMarks(markByF, pal);
      }
      ctx.restore();
      if (isH) { ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.lineWidth = 1.2; ctx.strokeStyle = pal.rim; ctx.stroke(); }
      stats.tiles = copies.length; stats.chunks = copies.length; stats.ms = performance.now() - t0;
      return;
    }

    // ---- General lifted spherical-surface path (tiler + chunked curves) ----
    const tiler = pattern.tiler;
    if (!tiler) {
      ctx.restore();
      if (isH) { ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.lineWidth = 1.2; ctx.strokeStyle = pal.rim; ctx.stroke(); }
      return;
    }

    let focus, radius;
    if (isH) {
      focus = [-V[6], -V[7], V[8]];
      radius = Math.min(6.2, Math.acosh(Math.max(1.5, (2 * wMax) / wMin - 1)));
    } else {
      focus = [-(V[0] * V[2] + V[3] * V[5]), -(V[1] * V[2] + V[4] * V[5]), 1];
      radius = Math.hypot(W, H) / (2 * R) + 0.25;
    }

    const rawTiles = tiler.tiles(focus, radius);
    const mats = new Array(rawTiles.length);
    for (let i = 0; i < rawTiles.length; i++) {
      const M = rawTiles[i].M;
      mats[i] = [
        V[0] * M[0] + V[1] * M[3] + V[2] * M[6], V[0] * M[1] + V[1] * M[4] + V[2] * M[7], V[0] * M[2] + V[1] * M[5] + V[2] * M[8],
        V[3] * M[0] + V[4] * M[3] + V[5] * M[6], V[3] * M[1] + V[4] * M[4] + V[5] * M[7], V[3] * M[2] + V[4] * M[5] + V[5] * M[8],
        V[6] * M[0] + V[7] * M[3] + V[8] * M[6], V[6] * M[1] + V[7] * M[4] + V[8] * M[7], V[6] * M[2] + V[7] * M[5] + V[8] * M[8],
      ];
    }

    const traceChunk = (path, T, pts, step) => {
      const n = pts.length;
      const p0 = pts[0];
      if (isH) {
        const z0 = T[6] * p0[0] + T[7] * p0[1] + T[8] * p0[2];
        const k0 = R / (1 + z0);
        path.moveTo(cx + (T[0] * p0[0] + T[1] * p0[1] + T[2] * p0[2]) * k0, cy - (T[3] * p0[0] + T[4] * p0[1] + T[5] * p0[2]) * k0);
        for (let i = step; i < n; i += step) {
          const p = pts[i], z = T[6] * p[0] + T[7] * p[1] + T[8] * p[2], k = R / (1 + z);
          path.lineTo(cx + (T[0] * p[0] + T[1] * p[1] + T[2] * p[2]) * k, cy - (T[3] * p[0] + T[4] * p[1] + T[5] * p[2]) * k);
        }
        if ((n - 1) % step !== 0) {
          const p = pts[n - 1], z = T[6] * p[0] + T[7] * p[1] + T[8] * p[2], k = R / (1 + z);
          path.lineTo(cx + (T[0] * p[0] + T[1] * p[1] + T[2] * p[2]) * k, cy - (T[3] * p[0] + T[4] * p[1] + T[5] * p[2]) * k);
        }
      } else {
        path.moveTo(cx + R * (T[0] * p0[0] + T[1] * p0[1] + T[2]), cy - R * (T[3] * p0[0] + T[4] * p0[1] + T[5]));
        for (let i = step; i < n; i += step) {
          const p = pts[i];
          path.lineTo(cx + R * (T[0] * p[0] + T[1] * p[1] + T[2]), cy - R * (T[3] * p[0] + T[4] * p[1] + T[5]));
        }
        if ((n - 1) % step !== 0) {
          const p = pts[n - 1];
          path.lineTo(cx + R * (T[0] * p[0] + T[1] * p[1] + T[2]), cy - R * (T[3] * p[0] + T[4] * p[1] + T[5]));
        }
      }
    };

    // Optional spherical Voronoi cell rims underneath everything
    if (pattern.showCells && pattern.cellChunks && pattern.cellChunks.length) {
      const rims = new Path2D();
      const pad = 120;
      for (let ci = 0; ci < pattern.cellChunks.length; ci++) {
        const ch = pattern.cellChunks[ci], m = ch.mid;
        for (let ti = 0; ti < mats.length; ti++) {
          const T = mats[ti];
          if (isH) {
            const z = T[6] * m[0] + T[7] * m[1] + T[8] * m[2];
            if ((baseW * 2) / (1 + z) < 1.5) continue;
          } else {
            const sx = cx + R * (T[0] * m[0] + T[1] * m[1] + T[2]);
            const sy = cy - R * (T[3] * m[0] + T[4] * m[1] + T[5]);
            if (sx < -pad || sx > W + pad || sy < -pad || sy > H + pad) continue;
          }
          traceChunk(rims, T, ch.pts, 2);
        }
      }
      ctx.globalAlpha = 0.55; ctx.strokeStyle = pal.cell; ctx.lineWidth = 1.4; ctx.stroke(rims); ctx.globalAlpha = 1;
    }

    // Draw curves back-to-front so curve 0 sits cleanly on top
    let chunkCount = 0;
    const padE = R * 1.1 + 80;
    for (let k = pattern.curves.length - 1; k >= 0; k--) {
      const curve = pattern.curves[k];
      if (!curve.chunks || !curve.chunks.length) continue;
      const cScale = curve.widthScale ?? 1;
      const buckets = new Map();

      for (let ci = 0; ci < curve.chunks.length; ci++) {
        const ch = curve.chunks[ci], m = ch.mid, pts = ch.pts;
        for (let ti = 0; ti < mats.length; ti++) {
          const T = mats[ti];
          let w, step = 1;
          if (isH) {
            const z = T[6] * m[0] + T[7] * m[1] + T[8] * m[2];
            w = (wMax * cScale * 2) / (1 + z);
            if (w < wMin) continue;
            // Adaptive decimation for tiny distant chunks near the Poincaré rim
            step = w < 1.4 ? 4 : w < 3.0 ? 2 : 1;
          } else {
            const sx = cx + R * (T[0] * m[0] + T[1] * m[1] + T[2]);
            const sy = cy - R * (T[3] * m[0] + T[4] * m[1] + T[5]);
            if (sx < -padE || sx > W + padE || sy < -padE || sy > H + padE) continue;
            w = wMax * cScale * 0.85;
          }
          const bucket = bucketOf(buckets, w);
          traceChunk(bucket.path, T, pts, step);
          chunkCount++;
        }
      }
      strokeRibbons([...buckets.values()], pal.colors[curve.color % pal.colors.length], pal);
    }

    // Embossed 3D cone point studs on top
    if (showMarks) {
      const cones = tiler.coneCopies(focus, radius);
      const byF = [[], [], [], []];
      for (let i = 0; i < cones.length; i++) {
        const cp = cones[i], p = cp.p;
        const x = V[0] * p[0] + V[1] * p[1] + V[2] * p[2];
        const y = V[3] * p[0] + V[4] * p[1] + V[5] * p[2];
        const z = isH ? V[6] * p[0] + V[7] * p[1] + V[8] * p[2] : 1;
        const k = isH ? R / (1 + z) : R;
        const sx = isH ? cx + x * k : cx + R * x;
        const sy = isH ? cy - y * k : cy - R * y;
        const w = isH ? (baseW * 2) / (1 + z) : baseW * 0.85;
        if (isH && w < 0.7) continue;
        byF[cp.f].push({ sx, sy, w });
      }
      drawEmbossedMarks(byF, pal);
    }

    ctx.restore();
    if (isH) {
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, TAU);
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = pal.rim;
      ctx.stroke();
    }
    stats.tiles = mats.length;
    stats.chunks = chunkCount;
    stats.ms = performance.now() - t0;
  }

  function destroy() {
    if (ro) ro.disconnect();
    if (typeof window !== 'undefined') window.removeEventListener('resize', measure);
  }

  return {
    draw,
    clear,
    measure,
    destroy,
    stats,
    get size() { return [W, H]; },
  };
}
