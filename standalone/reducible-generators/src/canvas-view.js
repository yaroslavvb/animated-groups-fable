const BG_PAPER = '#faf8f4';
const TILE_PLUS = '#f8f5ec';
const TILE_MINUS = '#e7e2d5';
const TILE_EDGE = 'rgba(24, 24, 27, 0.24)';
const DOMAIN_FILL = 'rgba(217, 119, 6, 0.14)';
const DOMAIN_BORDER = '#b45309';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function norm3(v) {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function mulMat3(A, B) {
  const out = new Array(9);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] =
        A[r * 3] * B[c] +
        A[r * 3 + 1] * B[3 + c] +
        A[r * 3 + 2] * B[6 + c];
    }
  }
  return out;
}

function rotVec3(M, v) {
  return [
    M[0] * v[0] + M[1] * v[1] + M[2] * v[2],
    M[3] * v[0] + M[4] * v[1] + M[5] * v[2],
    M[6] * v[0] + M[7] * v[1] + M[8] * v[2],
  ];
}

function rotXMat(a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [1, 0, 0, 0, c, -s, 0, s, c];
}

function rotYMat(a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [c, 0, s, 0, 1, 0, -s, 0, c];
}

function orthonormalizeMat3(M) {
  const r0 = norm3([M[0], M[1], M[2]]);
  const r1raw = [M[3], M[4], M[5]];
  const d01 = dot3(r0, r1raw);
  const r1 = norm3([
    r1raw[0] - d01 * r0[0],
    r1raw[1] - d01 * r0[1],
    r1raw[2] - d01 * r0[2],
  ]);
  const r2 = cross3(r0, r1);
  return [...r0, ...r1, ...r2];
}

function slerp3(a, b, t) {
  const d = clamp(dot3(a, b), -1, 1);
  if (d > 0.99995) {
    return norm3([
      a[0] + t * (b[0] - a[0]),
      a[1] + t * (b[1] - a[1]),
      a[2] + t * (b[2] - a[2]),
    ]);
  }
  const theta = Math.acos(d);
  const sinT = Math.sin(theta);
  if (sinT < 1e-7) {
    return norm3([
      a[0] + t * (b[0] - a[0]),
      a[1] + t * (b[1] - a[1]),
      a[2] + t * (b[2] - a[2]),
    ]);
  }
  const w0 = Math.sin((1 - t) * theta) / sinT;
  const w1 = Math.sin(t * theta) / sinT;
  return [
    w0 * a[0] + w1 * b[0],
    w0 * a[1] + w1 * b[1],
    w0 * a[2] + w1 * b[2],
  ];
}

function sampleGreatCircleEdge(a, b, maxStepRad = 0.1) {
  const d = clamp(dot3(a, b), -1, 1);
  const ang = Math.acos(d);
  const steps = Math.max(2, Math.min(20, Math.ceil(ang / maxStepRad)));
  const pts = [];
  for (let i = 0; i < steps; i++) {
    pts.push(slerp3(a, b, i / steps));
  }
  return pts;
}

function clipFrontHemisphere3D(poly3) {
  if (!poly3 || poly3.length < 3) return [];
  const sampled = [];
  for (let i = 0; i < poly3.length; i++) {
    const seg = sampleGreatCircleEdge(poly3[i], poly3[(i + 1) % poly3.length], 0.11);
    for (const p of seg) sampled.push(p);
  }
  const clipped = [];
  for (let i = 0; i < sampled.length; i++) {
    const curr = sampled[i];
    const next = sampled[(i + 1) % sampled.length];
    const currIn = curr[2] >= 0;
    const nextIn = next[2] >= 0;
    if (currIn) clipped.push(curr);
    if (currIn !== nextIn) {
      const t = curr[2] / (curr[2] - next[2]);
      const ix = curr[0] + t * (next[0] - curr[0]);
      const iy = curr[1] + t * (next[1] - curr[1]);
      const len = Math.hypot(ix, iy) || 1;
      clipped.push([ix / len, iy / len, 0]);
    }
  }
  return clipped;
}

function poincareArcParams(p1, p2) {
  const x1 = p1[0];
  const y1 = p1[1];
  const x2 = p2[0];
  const y2 = p2[1];
  const dist = Math.hypot(x2 - x1, y2 - y1);
  if (dist < 1e-9) return { straight: true };
  const det = x1 * y2 - y1 * x2;
  const r1 = Math.hypot(x1, y1);
  const r2 = Math.hypot(x2, y2);
  if (Math.abs(det) <= 1e-7 * (r1 * r2 + 1e-6)) return { straight: true };
  const s1 = 0.5 * (x1 * x1 + y1 * y1 + 1);
  const s2 = 0.5 * (x2 * x2 + y2 * y2 + 1);
  const cx = (s1 * y2 - y1 * s2) / det;
  const cy = (x1 * s2 - s1 * x2) / det;
  const rSq = cx * cx + cy * cy - 1;
  if (!(rSq > 1e-12)) return { straight: true };
  const radius = Math.sqrt(rSq);
  if (radius > 250) return { straight: true };
  return { straight: false, center: [cx, cy], radius };
}

function tracePoincareSegment(ctx, p1, p2, mapPt, isFirstMove) {
  const mp1 = mapPt(p1);
  const mp2 = mapPt(p2);
  if (isFirstMove) ctx.moveTo(mp1[0], mp1[1]);
  const arc = poincareArcParams(p1, p2);
  if (arc.straight) {
    ctx.lineTo(mp2[0], mp2[1]);
    return;
  }
  // CRITICAL: compute arc angles and ccw sweep ONLY after transforming to canvas coords!
  const mc = mapPt(arc.center);
  const rPx = Math.hypot(mp1[0] - mc[0], mp1[1] - mc[1]);
  if (!Number.isFinite(rPx) || rPx > 60000) {
    ctx.lineTo(mp2[0], mp2[1]);
    return;
  }
  const a1 = Math.atan2(mp1[1] - mc[1], mp1[0] - mc[0]);
  const a2 = Math.atan2(mp2[1] - mc[1], mp2[0] - mc[0]);
  let diff = a2 - a1;
  while (diff <= -Math.PI) diff += Math.PI * 2;
  while (diff > Math.PI) diff -= Math.PI * 2;
  const ccw = diff < 0;
  ctx.arc(mc[0], mc[1], rPx, a1, a2, ccw);
}

function samplePoincarePoints(p1, p2, steps = 18) {
  const arc = poincareArcParams(p1, p2);
  const pts = [];
  if (arc.straight) {
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      pts.push([p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])]);
    }
    return pts;
  }
  const [cx, cy] = arc.center;
  const r = arc.radius;
  const a1 = Math.atan2(p1[1] - cy, p1[0] - cx);
  const a2 = Math.atan2(p2[1] - cy, p2[0] - cx);
  let diff = a2 - a1;
  while (diff <= -Math.PI) diff += Math.PI * 2;
  while (diff > Math.PI) diff -= Math.PI * 2;
  for (let i = 0; i <= steps; i++) {
    const a = a1 + (i / steps) * diff;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}

function extendPoincareGeodesic(p1, p2) {
  const arc = poincareArcParams(p1, p2);
  if (arc.straight) {
    const dx = p2[0] - p1[0];
    const dy = p2[1] - p1[1];
    const len = Math.hypot(dx, dy);
    let ux = 1;
    let uy = 0;
    if (len > 1e-9) {
      ux = dx / len;
      uy = dy / len;
    } else if (Math.hypot(p1[0], p1[1]) > 1e-9) {
      const l = Math.hypot(p1[0], p1[1]);
      ux = p1[0] / l;
      uy = p1[1] / l;
    }
    return [[-ux, -uy], [ux, uy]];
  }
  const [cx, cy] = arc.center;
  const d = Math.hypot(cx, cy);
  const R = arc.radius;
  const ux = cx / d;
  const uy = cy / d;
  const vx = -uy;
  const vy = ux;
  const b1 = [(ux + R * vx) / d, (uy + R * vy) / d];
  const b2 = [(ux - R * vx) / d, (uy - R * vy) / d];
  const dirX = p2[0] - p1[0];
  const dirY = p2[1] - p1[1];
  const dot12 = (b2[0] - b1[0]) * dirX + (b2[1] - b1[1]) * dirY;
  return dot12 >= 0 ? [b1, b2] : [b2, b1];
}

function clipInfiniteLine2D(p, d, minX, maxX, minY, maxY) {
  const len = Math.hypot(d[0], d[1]);
  if (len < 1e-9) return null;
  const ux = d[0] / len;
  const uy = d[1] / len;
  const ts = [];
  if (Math.abs(ux) > 1e-9) {
    for (const bx of [minX, maxX]) {
      const t = (bx - p[0]) / ux;
      const y = p[1] + t * uy;
      if (y >= minY - 1e-4 && y <= maxY + 1e-4) ts.push(t);
    }
  }
  if (Math.abs(uy) > 1e-9) {
    for (const by of [minY, maxY]) {
      const t = (by - p[1]) / uy;
      const x = p[0] + t * ux;
      if (x >= minX - 1e-4 && x <= maxX + 1e-4) ts.push(t);
    }
  }
  if (ts.length < 2) return null;
  const tMin = Math.min(...ts);
  const tMax = Math.max(...ts);
  return [
    [p[0] + tMin * ux, p[1] + tMin * uy],
    [p[0] + tMax * ux, p[1] + tMax * uy],
  ];
}

function extractMotifPolylines(motif, tile) {
  if (motif && typeof motif === 'object' && !Array.isArray(motif)) {
    const lines = [];
    if (Array.isArray(motif.stem) && motif.stem.length >= 2) lines.push(motif.stem);
    if (Array.isArray(motif.arm) && motif.arm.length >= 2) lines.push(motif.arm);
    for (const [k, v] of Object.entries(motif)) {
      if (k === 'stem' || k === 'arm') continue;
      if (Array.isArray(v) && v.length >= 2 && Array.isArray(v[0])) lines.push(v);
    }
    if (lines.length > 0) return lines;
  }
  if (Array.isArray(motif) && motif.length >= 2) {
    if (typeof motif[0]?.[0] === 'number') {
      return [motif];
    }
    if (Array.isArray(motif[0]) && Array.isArray(motif[0][0])) {
      return motif.filter((line) => Array.isArray(line) && line.length >= 2);
    }
  }
  // Fallback asymmetric F-flag around tile.center
  const c = tile?.center;
  const pts = tile?.pts;
  if (!c || !pts || pts.length < 2) return [];
  if (c.length === 3) {
    const p0 = pts[0];
    const p1 = pts[1];
    const u = norm3([p0[0] - c[0], p0[1] - c[1], p0[2] - c[2]]);
    let v = cross3(c, u);
    v = norm3(v);
    if ((tile.parity ?? 1) < 0) v = [-v[0], -v[1], -v[2]];
    const d0 = Math.acos(clamp(dot3(c, p0), -1, 1));
    const s = clamp(d0 * 0.38, 0.04, 0.16);
    const bot = norm3([c[0] - s * u[0] * 0.8, c[1] - s * u[1] * 0.8, c[2] - s * u[2] * 0.8]);
    const top = norm3([c[0] + s * u[0] * 0.9, c[1] + s * u[1] * 0.9, c[2] + s * u[2] * 0.9]);
    const tip = norm3([top[0] + s * v[0] * 0.9, top[1] + s * v[1] * 0.9, top[2] + s * v[2] * 0.9]);
    const mid = norm3([c[0] + s * u[0] * 0.15, c[1] + s * u[1] * 0.15, c[2] + s * u[2] * 0.15]);
    const midTip = norm3([mid[0] + s * v[0] * 0.6, mid[1] + s * v[1] * 0.6, mid[2] + s * v[2] * 0.6]);
    return [[bot, top, tip], [mid, midTip]];
  }
  const dx = pts[0][0] - c[0];
  const dy = pts[0][1] - c[1];
  const len = Math.hypot(dx, dy) || 0.2;
  const ux = dx / len;
  const uy = dy / len;
  const sign = (tile.parity ?? 1) >= 0 ? 1 : -1;
  const vx = -uy * sign;
  const vy = ux * sign;
  const s = len * 0.34;
  const bot = [c[0] - ux * s * 0.85, c[1] - uy * s * 0.85];
  const top = [c[0] + ux * s * 0.9, c[1] + uy * s * 0.9];
  const tip = [top[0] + vx * s * 0.9, top[1] + vy * s * 0.9];
  const mid = [c[0] + ux * s * 0.1, c[1] + uy * s * 0.1];
  const midTip = [mid[0] + vx * s * 0.58, mid[1] + vy * s * 0.58];
  return [[bot, top, tip], [mid, midTip]];
}

function drawArrowHead(ctx, tip, angle, size, color) {
  ctx.save();
  ctx.translate(tip[0], tip[1]);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-size, -size * 0.48);
  ctx.lineTo(-size * 0.72, 0);
  ctx.lineTo(-size, size * 0.48);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function drawOrderMarker(ctx, x, y, order, color, radius, isRotorefl = false, isFocused = false) {
  ctx.save();
  ctx.translate(x, y);
  const r = isFocused ? radius * 1.22 : radius;

  if (isRotorefl) {
    // Rotoreflection: crisp diamond + outer ring
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.18, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = isFocused ? 2.4 : 1.7;
    ctx.strokeStyle = color;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, -r * 0.85);
    ctx.lineTo(r * 0.85, 0);
    ctx.lineTo(0, r * 0.85);
    ctx.lineTo(-r * 0.85, 0);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  } else if (order >= 2 && order <= 6) {
    const sides = order === 2 ? 4 : order;
    const rotOffset = order === 2 ? 0 : -Math.PI / 2;
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = rotOffset + (i * Math.PI * 2) / sides;
      const sx = Math.cos(a) * r * (order === 2 ? 1.05 : 1.12);
      const sy = Math.sin(a) * r * (order === 2 ? 0.72 : 1.12);
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = isFocused ? 2.6 : 1.9;
    ctx.strokeStyle = color;
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.font = `700 ${Math.round(r * 1.05)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(order), 0, 0.5);
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = isFocused ? 2.5 : 1.8;
    ctx.strokeStyle = color;
    ctx.stroke();
    if (order) {
      ctx.fillStyle = color;
      ctx.font = `700 ${Math.round(r * 1.0)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(order), 0, 0.5);
    }
  }

  ctx.restore();
}

function drawPillBadge(ctx, text, x, y, bg, border, fg, placedRects, padW = 7, h = 19, fontSize = 11.5) {
  ctx.save();
  ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  const w = Math.max(19, ctx.measureText(text).width + padW * 2);
  let bx = x - w / 2;
  let by = y - h / 2;

  if (placedRects) {
    const offsets = [
      [0, 0],
      [0, -22],
      [22, 0],
      [-22, 0],
      [0, 22],
      [20, -20],
      [-20, -20],
      [20, 20],
      [-20, 20],
    ];
    for (const [ox, oy] of offsets) {
      const tx = x + ox - w / 2;
      const ty = y + oy - h / 2;
      const collides = placedRects.some(
        (r) => tx < r.x + r.w + 3 && tx + w + 3 > r.x && ty < r.y + r.h + 3 && ty + h + 3 > r.y,
      );
      if (!collides) {
        bx = tx;
        by = ty;
        break;
      }
    }
    placedRects.push({ x: bx, y: by, w, h });
  }

  const rad = h / 2;
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(bx, by, w, h, rad);
  } else {
    ctx.rect(bx, by, w, h);
  }
  ctx.fillStyle = bg;
  ctx.fill();
  if (border) {
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = border;
    ctx.stroke();
  }
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, bx + w / 2, by + h / 2 + 0.5);
  ctx.restore();
  return { cx: bx + w / 2, cy: by + h / 2, r: Math.max(w, h) * 0.65 };
}

export function computeInitialView(realization) {
  if (!realization) {
    return {
      kind: 'euclidean',
      panX: 0,
      panY: 0,
      zoom: 1,
      baseCenter: [0, 0],
      baseHalfSpan: 3,
      rot: [1, 0, 0, 0, 1, 0, 0, 0, 1],
    };
  }
  if (realization.kind === 'spherical') {
    const c = realization.domain?.center || [0, 0, 1];
    const f = norm3(c);
    const upRef = Math.abs(f[1]) < 0.92 ? [0, 1, 0] : [1, 0, 0];
    const right = norm3(cross3(upRef, f));
    const up = cross3(f, right);
    const r0 = [...right, ...up, ...f];
    const tilt = mulMat3(rotXMat(-0.16), rotYMat(0.14));
    return {
      kind: 'spherical',
      panX: 0,
      panY: 0,
      zoom: 1,
      baseCenter: [0, 0],
      baseHalfSpan: 1,
      rot: orthonormalizeMat3(mulMat3(tilt, r0)),
    };
  }
  if (realization.kind === 'hyperbolic') {
    return {
      kind: 'hyperbolic',
      panX: 0,
      panY: 0,
      zoom: 1,
      baseCenter: [0, 0],
      baseHalfSpan: 1,
      rot: [1, 0, 0, 0, 1, 0, 0, 0, 1],
    };
  }
  // Euclidean: center cleanly around domain.center with sensible span
  const domPts = realization.domain?.pts || [];
  const domCenter = realization.domain?.center || [0, 0];
  let domR = 0;
  for (const p of domPts) {
    domR = Math.max(domR, Math.hypot(p[0] - domCenter[0], p[1] - domCenter[1]));
  }
  if (domR < 1e-4) domR = 1;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const t of realization.tiles || []) {
    for (const p of t.pts || []) {
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[1] > maxY) maxY = p[1];
    }
  }
  const halfSpan = Number.isFinite(minX)
    ? Math.max(domR * 2, Math.max(maxX - minX, maxY - minY) * 0.5)
    : domR * 5;
  const baseHalfSpan = clamp(domR * 4.4, domR * 2.4, Math.max(domR * 4.4, halfSpan * 0.85));

  return {
    kind: 'euclidean',
    panX: 0,
    panY: 0,
    zoom: 1,
    baseCenter: [domCenter[0], domCenter[1]],
    baseHalfSpan,
    rot: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  };
}

export function createCanvasView(canvas, options = {}) {
  const { mode = 'orig', onViewChange, onHoverGen } = options;
  let state = null;
  let hitTargets = [];
  let hoveredCanvasSym = null;
  let rafPending = false;

  const drag = {
    active: false,
    pointerId: null,
    lastX: 0,
    lastY: 0,
  };

  function getSize() {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(240, Math.round(rect.width || canvas.clientWidth || 420));
    const h = Math.max(220, Math.round(rect.height || canvas.clientHeight || 360));
    return { w, h };
  }

  function scheduleDraw() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      draw();
    });
  }

  function setState(nextState) {
    state = nextState;
    draw();
  }

  function getScaleInfo(w, h, view) {
    const minDim = Math.min(w, h);
    if (view.kind === 'hyperbolic') {
      const R = minDim * 0.44 * view.zoom;
      const cx = w * 0.5 + view.panX * R;
      const cy = h * 0.5 - view.panY * R;
      return { minDim, R, cx, cy };
    }
    if (view.kind === 'spherical') {
      const R = minDim * 0.43 * view.zoom;
      return { minDim, R, cx: w * 0.5, cy: h * 0.5 };
    }
    const scale = (minDim * 0.44 * view.zoom) / (view.baseHalfSpan || 3);
    const cx = w * 0.5;
    const cy = h * 0.5;
    return { minDim, scale, cx, cy };
  }

  function draw() {
    if (!state || !state.realization || !state.group || !state.view) return;
    const { group, realization, view, activeRecovery, stepIndex = 0, steps = [], highlightedSym, pinnedSym } = state;

    const { w, h } = getSize();
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = BG_PAPER;
    ctx.fillRect(0, 0, w, h);

    hitTargets = [];
    const placedRects = [];

    const specs = mode === 'orig' ? group.origSpecs : group.redSpecs;
    const overlaysMap = mode === 'orig' ? realization.origOverlays : realization.redOverlays;
    const domainKey = realization.domain?.key || (realization.tiles?.[0]?.key ?? null);

    let targetTileKey = null;
    let targetFallbackTile = null;
    if (activeRecovery) {
      const origM = realization.origMats?.[activeRecovery.origSym];
      if (origM && typeof realization.keyOf === 'function') {
        targetTileKey = realization.keyOf(origM);
      } else if (steps.length > 0) {
        targetTileKey = steps[steps.length - 1].key;
      }
      if (steps.length > 0) {
        targetFallbackTile = steps[steps.length - 1];
      }
    }

    // Highlighted step tiles for right pane
    const activeSteps = mode === 'red' ? steps.slice(0, clamp(stepIndex, 0, Math.max(0, steps.length - 1)) + 1) : [];
    const visitedKeys = new Set();
    for (let i = 1; i < activeSteps.length - 1; i++) {
      if (activeSteps[i]?.key) visitedKeys.add(activeSteps[i].key);
    }
    const currentStepTile = activeSteps.length > 0 ? activeSteps[activeSteps.length - 1] : null;
    const isFinalTargetReached = mode === 'red' && steps.length > 0 && activeSteps.length === steps.length;

    const activeSpecColor = (() => {
      if (!activeRecovery) return DOMAIN_BORDER;
      const match = (group.origSpecs || []).find((s) => s.sym === activeRecovery.origSym);
      return match?.color || '#d9482b';
    })();

    const currentStepColor = (() => {
      if (!currentStepTile || !currentStepTile.stepSym || currentStepTile.stepSym === 'e') return DOMAIN_BORDER;
      const baseSym = currentStepTile.stepSym.toLowerCase();
      const match = (group.redSpecs || []).find((s) => s.sym === baseSym);
      return match?.color || '#2563eb';
    })();

    const focusSym = highlightedSym || pinnedSym || hoveredCanvasSym || null;
    const specsHaveFocus = focusSym && specs.some((s) => s.sym === focusSym);

    if (realization.kind === 'euclidean') {
      drawEuclidean(ctx, w, h, view, {
        group, realization, specs, overlaysMap, domainKey,
        targetTileKey, targetFallbackTile, visitedKeys, currentStepTile,
        isFinalTargetReached, activeRecovery, activeSpecColor, currentStepColor,
        activeSteps, focusSym, specsHaveFocus, placedRects,
      });
    } else if (realization.kind === 'hyperbolic') {
      drawHyperbolic(ctx, w, h, view, {
        group, realization, specs, overlaysMap, domainKey,
        targetTileKey, targetFallbackTile, visitedKeys, currentStepTile,
        isFinalTargetReached, activeRecovery, activeSpecColor, currentStepColor,
        activeSteps, focusSym, specsHaveFocus, placedRects,
      });
    } else {
      drawSpherical(ctx, w, h, view, {
        group, realization, specs, overlaysMap, domainKey,
        targetTileKey, targetFallbackTile, visitedKeys, currentStepTile,
        isFinalTargetReached, activeRecovery, activeSpecColor, currentStepColor,
        activeSteps, focusSym, specsHaveFocus, placedRects,
      });
    }
  }

  function drawEuclidean(ctx, w, h, view, info) {
    const {
      group, realization, specs, overlaysMap,
      targetTileKey, visitedKeys, currentStepTile,
      isFinalTargetReached, activeRecovery, activeSpecColor, currentStepColor,
      activeSteps, focusSym, specsHaveFocus, placedRects,
    } = info;
    const { scale, cx, cy } = getScaleInfo(w, h, view);
    const originX = (view.baseCenter?.[0] || 0) - view.panX;
    const originY = (view.baseCenter?.[1] || 0) - view.panY;

    const mapPt = (p) => [cx + (p[0] - originX) * scale, cy - (p[1] - originY) * scale];
    const invPt = (sx, sy) => [originX + (sx - cx) / scale, originY - (sy - cy) / scale];
    const [worldMinX, worldMaxY] = invPt(-20, -20);
    const [worldMaxX, worldMinY] = invPt(w + 20, h + 20);

    const domPts = realization.domain?.pts || [];
    const domCenter = realization.domain?.center;
    const domKey = realization.domain && realization.domain.M
      ? realization.keyOf?.(realization.domain.M)
      : (realization.tiles?.[0]?.key ?? null);

    // 1. Tiles
    for (const tile of realization.tiles || []) {
      const pts = tile.pts;
      if (!pts || pts.length < 3) continue;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const mp = mapPt(pts[i]);
        if (i === 0) ctx.moveTo(mp[0], mp[1]);
        else ctx.lineTo(mp[0], mp[1]);
      }
      ctx.closePath();

      const isDomain = tile.word === '' || (domCenter && tile.center && Math.hypot(tile.center[0] - domCenter[0], tile.center[1] - domCenter[1]) < 1e-5);
      const isLeftTarget = mode === 'orig' && targetTileKey && tile.key === targetTileKey;
      const isRightCurrent = mode === 'red' && currentStepTile && tile.key === currentStepTile.key;
      const isVisited = mode === 'red' && visitedKeys.has(tile.key);

      ctx.fillStyle = (tile.parity ?? 1) >= 0 ? TILE_PLUS : TILE_MINUS;
      ctx.fill();

      if (isDomain) {
        ctx.fillStyle = DOMAIN_FILL;
        ctx.fill();
      }
      if (isVisited) {
        ctx.fillStyle = 'rgba(37, 99, 235, 0.11)';
        ctx.fill();
      }
      if (isLeftTarget) {
        ctx.fillStyle = hexToRgba(activeSpecColor, 0.15);
        ctx.fill();
      }
      if (isRightCurrent && activeSteps.length > 1) {
        ctx.fillStyle = hexToRgba(isFinalTargetReached ? activeSpecColor : currentStepColor, 0.18);
        ctx.fill();
      }

      ctx.lineWidth = 1;
      ctx.strokeStyle = TILE_EDGE;
      ctx.stroke();

      // Chiral motif
      const lines = extractMotifPolylines(tile.motif, tile);
      draw2DMotifLines(ctx, lines, mapPt, (tile.parity ?? 1) >= 0 ? 'rgba(24,24,27,0.46)' : 'rgba(87,71,54,0.52)');
    }

    // Highlight Fundamental Domain D border
    if (domPts.length >= 3) {
      ctx.save();
      ctx.beginPath();
      domPts.forEach((p, idx) => {
        const mp = mapPt(p);
        if (idx === 0) ctx.moveTo(mp[0], mp[1]);
        else ctx.lineTo(mp[0], mp[1]);
      });
      ctx.closePath();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = DOMAIN_BORDER;
      ctx.stroke();
      ctx.restore();
    }

    // Highlight target tile border on Left pane
    if (mode === 'orig' && targetTileKey) {
      const targetTile = (realization.tiles || []).find((t) => t.key === targetTileKey) || info.targetFallbackTile;
      if (targetTile?.pts?.length >= 3) {
        ctx.save();
        ctx.beginPath();
        targetTile.pts.forEach((p, idx) => {
          const mp = mapPt(p);
          if (idx === 0) ctx.moveTo(mp[0], mp[1]);
          else ctx.lineTo(mp[0], mp[1]);
        });
        ctx.closePath();
        ctx.setLineDash([5, 3]);
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = activeSpecColor;
        ctx.stroke();
        ctx.restore();
      }
    }

    // Highlight current step tile border on Right pane
    if (mode === 'red' && currentStepTile?.pts?.length >= 3 && activeSteps.length > 0) {
      const col = isFinalTargetReached ? activeSpecColor : currentStepColor;
      ctx.save();
      ctx.beginPath();
      currentStepTile.pts.forEach((p, idx) => {
        const mp = mapPt(p);
        if (idx === 0) ctx.moveTo(mp[0], mp[1]);
        else ctx.lineTo(mp[0], mp[1]);
      });
      ctx.closePath();
      ctx.shadowColor = hexToRgba(col, 0.45);
      ctx.shadowBlur = 10;
      ctx.lineWidth = 2.8;
      ctx.strokeStyle = col;
      ctx.stroke();
      ctx.restore();
    }

    // 2. Generator Overlays
    for (const spec of specs) {
      const rawOv = overlaysMap?.[spec.sym];
      const ovList = Array.isArray(rawOv) ? rawOv : (rawOv ? [rawOv] : []);
      const isFocused = specsHaveFocus
        ? focusSym === spec.sym
        : (mode === 'orig' && activeRecovery?.origSym === spec.sym) ||
          (mode === 'red' && currentStepTile && currentStepTile.stepSym?.toLowerCase() === spec.sym);
      const alpha = specsHaveFocus ? (isFocused ? 1 : 0.24) : 0.92;

      for (const ov of ovList) {
        draw2DOverlay(ctx, ov, spec, mapPt, w, h, worldMinX, worldMaxX, worldMinY, worldMaxY, alpha, isFocused, placedRects, hitTargets);
      }
    }

    // 3. Domain & Target labels + Stepper Trace Path
    if (domCenter) {
      const md = mapPt(domCenter);
      drawPillBadge(ctx, 'D', md[0], md[1] - 14, '#fffbeb', DOMAIN_BORDER, '#92400e', placedRects, 6, 17, 11);
    }

    if (mode === 'orig' && activeRecovery) {
      const targetTile = (realization.tiles || []).find((t) => t.key === targetTileKey) || info.targetFallbackTile;
      if (targetTile?.center) {
        const mt = mapPt(targetTile.center);
        drawPillBadge(ctx, `${activeRecovery.origSym}(D)`, mt[0], mt[1] + 15, '#ffffff', activeSpecColor, activeSpecColor, placedRects, 6, 18, 11);
      }
    }

    if (mode === 'red' && activeSteps.length > 0) {
      drawTrace2D(ctx, activeSteps, group, mapPt, activeRecovery, activeSpecColor, isFinalTargetReached, placedRects, false);
    }
  }

  function drawHyperbolic(ctx, w, h, view, info) {
    const {
      group, realization, specs, overlaysMap,
      targetTileKey, visitedKeys, currentStepTile,
      isFinalTargetReached, activeRecovery, activeSpecColor, currentStepColor,
      activeSteps, focusSym, specsHaveFocus, placedRects,
    } = info;
    const { R, cx, cy } = getScaleInfo(w, h, view);
    const mapPt = (p) => [cx + p[0] * R, cy - p[1] * R];

    // Disc interior backdrop
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    const grad = ctx.createRadialGradient(cx, cy, R * 0.08, cx, cy, R);
    grad.addColorStop(0, '#fffefb');
    grad.addColorStop(1, '#f4efe5');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.clip();

    const domPts = realization.domain?.pts || [];
    const domCenter = realization.domain?.center;

    // 1. Tiles
    for (const tile of realization.tiles || []) {
      const pts = tile.pts;
      if (!pts || pts.length < 3) continue;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        tracePoincareSegment(ctx, pts[i], pts[(i + 1) % pts.length], mapPt, i === 0);
      }
      ctx.closePath();

      const isDomain = tile.word === '' || (domCenter && tile.center && Math.hypot(tile.center[0] - domCenter[0], tile.center[1] - domCenter[1]) < 1e-5);
      const isLeftTarget = mode === 'orig' && targetTileKey && tile.key === targetTileKey;
      const isRightCurrent = mode === 'red' && currentStepTile && tile.key === currentStepTile.key;
      const isVisited = mode === 'red' && visitedKeys.has(tile.key);

      ctx.fillStyle = (tile.parity ?? 1) >= 0 ? TILE_PLUS : TILE_MINUS;
      ctx.fill();

      if (isDomain) {
        ctx.fillStyle = DOMAIN_FILL;
        ctx.fill();
      }
      if (isVisited) {
        ctx.fillStyle = 'rgba(37, 99, 235, 0.12)';
        ctx.fill();
      }
      if (isLeftTarget) {
        ctx.fillStyle = hexToRgba(activeSpecColor, 0.16);
        ctx.fill();
      }
      if (isRightCurrent && activeSteps.length > 1) {
        ctx.fillStyle = hexToRgba(isFinalTargetReached ? activeSpecColor : currentStepColor, 0.2);
        ctx.fill();
      }

      ctx.lineWidth = 0.9;
      ctx.strokeStyle = TILE_EDGE;
      ctx.stroke();

      // Motif
      const lines = extractMotifPolylines(tile.motif, tile);
      drawHyperbolicMotifLines(ctx, lines, mapPt, (tile.parity ?? 1) >= 0 ? 'rgba(24,24,27,0.46)' : 'rgba(87,71,54,0.52)');
    }

    // Fundamental domain D outline
    if (domPts.length >= 3) {
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < domPts.length; i++) {
        tracePoincareSegment(ctx, domPts[i], domPts[(i + 1) % domPts.length], mapPt, i === 0);
      }
      ctx.closePath();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = DOMAIN_BORDER;
      ctx.stroke();
      ctx.restore();
    }

    // Target outline on Left
    if (mode === 'orig' && targetTileKey) {
      const targetTile = (realization.tiles || []).find((t) => t.key === targetTileKey) || info.targetFallbackTile;
      if (targetTile?.pts?.length >= 3) {
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i < targetTile.pts.length; i++) {
          tracePoincareSegment(ctx, targetTile.pts[i], targetTile.pts[(i + 1) % targetTile.pts.length], mapPt, i === 0);
        }
        ctx.closePath();
        ctx.setLineDash([5, 3]);
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = activeSpecColor;
        ctx.stroke();
        ctx.restore();
      }
    }

    // Current step outline on Right
    if (mode === 'red' && currentStepTile?.pts?.length >= 3 && activeSteps.length > 0) {
      const col = isFinalTargetReached ? activeSpecColor : currentStepColor;
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < currentStepTile.pts.length; i++) {
        tracePoincareSegment(ctx, currentStepTile.pts[i], currentStepTile.pts[(i + 1) % currentStepTile.pts.length], mapPt, i === 0);
      }
      ctx.closePath();
      ctx.shadowColor = hexToRgba(col, 0.45);
      ctx.shadowBlur = 10;
      ctx.lineWidth = 2.8;
      ctx.strokeStyle = col;
      ctx.stroke();
      ctx.restore();
    }

    // 2. Hyperbolic Overlays inside clip
    const pendingBadges = [];
    for (const spec of specs) {
      const rawOv = overlaysMap?.[spec.sym];
      const ovList = Array.isArray(rawOv) ? rawOv : (rawOv ? [rawOv] : []);
      const isFocused = specsHaveFocus
        ? focusSym === spec.sym
        : (mode === 'orig' && activeRecovery?.origSym === spec.sym) ||
          (mode === 'red' && currentStepTile && currentStepTile.stepSym?.toLowerCase() === spec.sym);
      const alpha = specsHaveFocus ? (isFocused ? 1 : 0.24) : 0.92;

      for (const ov of ovList) {
        drawHyperbolicOverlay(ctx, ov, spec, mapPt, R, alpha, isFocused, pendingBadges);
      }
    }

    // Trace arrows inside clip
    if (mode === 'red' && activeSteps.length > 0) {
      drawTrace2D(ctx, activeSteps, group, mapPt, activeRecovery, activeSpecColor, isFinalTargetReached, placedRects, true);
    }

    ctx.restore(); // End disc clip

    // Crisp outer unit boundary circle
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#a8a090';
    ctx.stroke();
    ctx.restore();

    // Draw overlay badges unclipped so boundary cusps/labels stay razor sharp
    for (const b of pendingBadges) {
      ctx.save();
      ctx.globalAlpha = b.alpha;
      const ht = drawPillBadge(ctx, b.text, b.x, b.y, b.bg, b.border, b.fg, placedRects, 6, 18, 11);
      hitTargets.push({ sym: b.sym, x: ht.cx, y: ht.cy, r: ht.r });
      ctx.restore();
    }

    if (domCenter) {
      const md = mapPt(domCenter);
      drawPillBadge(ctx, 'D', md[0], md[1] - 14, '#fffbeb', DOMAIN_BORDER, '#92400e', placedRects, 6, 17, 11);
    }

    if (mode === 'orig' && activeRecovery) {
      const targetTile = (realization.tiles || []).find((t) => t.key === targetTileKey) || info.targetFallbackTile;
      if (targetTile?.center) {
        const mt = mapPt(targetTile.center);
        drawPillBadge(ctx, `${activeRecovery.origSym}(D)`, mt[0], mt[1] + 15, '#ffffff', activeSpecColor, activeSpecColor, placedRects, 6, 18, 11);
      }
    }
  }

  function drawSpherical(ctx, w, h, view, info) {
    const {
      group, realization, specs, overlaysMap,
      targetTileKey, visitedKeys, currentStepTile,
      isFinalTargetReached, activeRecovery, activeSpecColor, currentStepColor,
      activeSteps, focusSym, specsHaveFocus, placedRects,
    } = info;
    const { R, cx, cy } = getScaleInfo(w, h, view);
    const rot = view.rot;
    const project = (v3) => [cx + v3[0] * R, cy - v3[1] * R];

    // Globe sphere backdrop
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    const sphereGrad = ctx.createRadialGradient(cx - R * 0.25, cy - R * 0.25, R * 0.08, cx, cy, R);
    sphereGrad.addColorStop(0, '#ffffff');
    sphereGrad.addColorStop(0.7, '#f5f2eb');
    sphereGrad.addColorStop(1, '#e8e2d4');
    ctx.fillStyle = sphereGrad;
    ctx.fill();
    ctx.clip();

    const tiles = realization.tiles || [];
    const domPts = realization.domain?.pts || [];
    const domCenter = realization.domain?.center;

    // Pre-transform tiles
    const projTiles = tiles.map((tile) => {
      const c3 = tile.center ? rotVec3(rot, tile.center) : norm3(rotVec3(rot, tile.pts[0]));
      const pts3 = (tile.pts || []).map((p) => rotVec3(rot, p));
      return { tile, c3, pts3 };
    });

    // Pass 1: Back hemisphere ghost outlines + back mirror arcs
    ctx.save();
    for (const item of projTiles) {
      if (item.c3[2] >= 0) continue;
      if (item.pts3.length < 3) continue;
      ctx.beginPath();
      item.pts3.forEach((p, idx) => {
        const sp = project(p);
        if (idx === 0) ctx.moveTo(sp[0], sp[1]);
        else ctx.lineTo(sp[0], sp[1]);
      });
      ctx.closePath();
      ctx.lineWidth = 0.7;
      ctx.strokeStyle = 'rgba(24, 24, 27, 0.08)';
      ctx.stroke();
    }

    // Faint back-side mirror great circles
    for (const spec of specs) {
      const rawOv = overlaysMap?.[spec.sym];
      const ovList = Array.isArray(rawOv) ? rawOv : (rawOv ? [rawOv] : []);
      for (const ov of ovList) {
        if (ov.type === 'mirror-sph') {
          drawSphericalGreatCircle(ctx, ov.normal, rot, project, spec.color, false, 0.2, 1.3, true);
        }
      }
    }

    // Translucent veil over back hemisphere
    ctx.fillStyle = 'rgba(250, 248, 244, 0.54)';
    ctx.fillRect(cx - R - 2, cy - R - 2, R * 2 + 4, R * 2 + 4);
    ctx.restore();

    // Pass 2: Front hemisphere tiles sorted back-to-front by z
    const frontTiles = projTiles
      .filter((item) => item.c3[2] >= -0.22 || item.pts3.some((p) => p[2] > 0.01))
      .sort((a, b) => a.c3[2] - b.c3[2]);

    for (const { tile, c3, pts3 } of frontTiles) {
      const clipped = clipFrontHemisphere3D(pts3);
      if (clipped.length < 3) continue;

      ctx.beginPath();
      for (let i = 0; i < clipped.length; i++) {
        const sp = project(clipped[i]);
        if (i === 0) ctx.moveTo(sp[0], sp[1]);
        else ctx.lineTo(sp[0], sp[1]);
      }
      ctx.closePath();

      const isDomain = tile.word === '' || (domCenter && tile.center && dot3(tile.center, domCenter) > 0.9999);
      const isLeftTarget = mode === 'orig' && targetTileKey && tile.key === targetTileKey;
      const isRightCurrent = mode === 'red' && currentStepTile && tile.key === currentStepTile.key;
      const isVisited = mode === 'red' && visitedKeys.has(tile.key);

      const shade = 0.86 + 0.14 * clamp(c3[2], 0, 1);
      ctx.fillStyle = (tile.parity ?? 1) >= 0
        ? shadeHex(TILE_PLUS, shade)
        : shadeHex(TILE_MINUS, shade);
      ctx.fill();

      if (isDomain) {
        ctx.fillStyle = DOMAIN_FILL;
        ctx.fill();
      }
      if (isVisited) {
        ctx.fillStyle = 'rgba(37, 99, 235, 0.13)';
        ctx.fill();
      }
      if (isLeftTarget) {
        ctx.fillStyle = hexToRgba(activeSpecColor, 0.18);
        ctx.fill();
      }
      if (isRightCurrent && activeSteps.length > 1) {
        ctx.fillStyle = hexToRgba(isFinalTargetReached ? activeSpecColor : currentStepColor, 0.22);
        ctx.fill();
      }

      ctx.lineWidth = 0.95;
      ctx.strokeStyle = 'rgba(24, 24, 27, 0.24)';
      ctx.stroke();

      // Motif if front-facing
      if (c3[2] > 0.03) {
        const lines = extractMotifPolylines(tile.motif, tile);
        drawSphericalMotifLines(ctx, lines, rot, project, (tile.parity ?? 1) >= 0 ? 'rgba(24,24,27,0.48)' : 'rgba(87,71,54,0.54)');
      }
    }

    // Highlight Domain D front border
    if (domPts.length >= 3) {
      const domClipped = clipFrontHemisphere3D(domPts.map((p) => rotVec3(rot, p)));
      if (domClipped.length >= 3) {
        ctx.save();
        ctx.beginPath();
        domClipped.forEach((p, idx) => {
          const sp = project(p);
          if (idx === 0) ctx.moveTo(sp[0], sp[1]);
          else ctx.lineTo(sp[0], sp[1]);
        });
        ctx.closePath();
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = DOMAIN_BORDER;
        ctx.stroke();
        ctx.restore();
      }
    }

    // Highlight Left Target tile border
    if (mode === 'orig' && targetTileKey) {
      const targetTile = tiles.find((t) => t.key === targetTileKey) || info.targetFallbackTile;
      if (targetTile?.pts?.length >= 3) {
        const tClipped = clipFrontHemisphere3D(targetTile.pts.map((p) => rotVec3(rot, p)));
        if (tClipped.length >= 3) {
          ctx.save();
          ctx.beginPath();
          tClipped.forEach((p, idx) => {
            const sp = project(p);
            if (idx === 0) ctx.moveTo(sp[0], sp[1]);
            else ctx.lineTo(sp[0], sp[1]);
          });
          ctx.closePath();
          ctx.setLineDash([5, 3]);
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = activeSpecColor;
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // Highlight Right Current step tile border
    if (mode === 'red' && currentStepTile?.pts?.length >= 3 && activeSteps.length > 0) {
      const sClipped = clipFrontHemisphere3D(currentStepTile.pts.map((p) => rotVec3(rot, p)));
      if (sClipped.length >= 3) {
        const col = isFinalTargetReached ? activeSpecColor : currentStepColor;
        ctx.save();
        ctx.beginPath();
        sClipped.forEach((p, idx) => {
          const sp = project(p);
          if (idx === 0) ctx.moveTo(sp[0], sp[1]);
          else ctx.lineTo(sp[0], sp[1]);
        });
        ctx.closePath();
        ctx.shadowColor = hexToRgba(col, 0.45);
        ctx.shadowBlur = 10;
        ctx.lineWidth = 2.8;
        ctx.strokeStyle = col;
        ctx.stroke();
        ctx.restore();
      }
    }

    // Pass 3: Front generator overlays
    const pendingBadges = [];
    for (const spec of specs) {
      const rawOv = overlaysMap?.[spec.sym];
      const ovList = Array.isArray(rawOv) ? rawOv : (rawOv ? [rawOv] : []);
      const isFocused = specsHaveFocus
        ? focusSym === spec.sym
        : (mode === 'orig' && activeRecovery?.origSym === spec.sym) ||
          (mode === 'red' && currentStepTile && currentStepTile.stepSym?.toLowerCase() === spec.sym);
      const alpha = specsHaveFocus ? (isFocused ? 1 : 0.25) : 0.94;

      for (const ov of ovList) {
        if (ov.type === 'mirror-sph') {
          const bestPt = drawSphericalGreatCircle(
            ctx,
            ov.normal,
            rot,
            project,
            spec.color,
            true,
            alpha,
            isFocused ? 3.2 : 2.1,
            false,
            isFocused,
          );
          if (bestPt) {
            const sp = project(bestPt);
            pendingBadges.push({
              sym: spec.sym,
              text: spec.sym,
              x: sp[0],
              y: sp[1],
              bg: '#ffffff',
              border: spec.color,
              fg: spec.color,
              alpha,
            });
          }
        } else if (ov.type === 'rot-sph') {
          const a3 = rotVec3(rot, norm3(ov.axis));
          const sp = project(a3);
          ctx.save();
          if (a3[2] >= -0.04) {
            ctx.globalAlpha = alpha;
            drawOrderMarker(ctx, sp[0], sp[1], ov.order, spec.color, 9.5, Boolean(ov.rotorefl), isFocused);
            hitTargets.push({ sym: spec.sym, x: sp[0], y: sp[1], r: 15 });
            pendingBadges.push({
              sym: spec.sym,
              text: ov.rotorefl ? `${spec.sym} (${ov.order}×)` : spec.sym,
              x: sp[0] + 15,
              y: sp[1] - 12,
              bg: '#ffffff',
              border: spec.color,
              fg: spec.color,
              alpha,
            });
          } else {
            ctx.globalAlpha = alpha * 0.24;
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.arc(sp[0], sp[1], 7, 0, Math.PI * 2);
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = spec.color;
            ctx.stroke();
          }
          ctx.restore();
        }
      }
    }

    // Pass 4: Spherical trace arrows
    if (mode === 'red' && activeSteps.length > 0) {
      drawTraceSpherical(ctx, activeSteps, group, rot, project, activeRecovery, activeSpecColor, isFinalTargetReached, placedRects);
    }

    ctx.restore(); // End sphere clip

    // Crisp outer rim
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#a8a090';
    ctx.stroke();
    ctx.restore();

    // Front badges
    for (const b of pendingBadges) {
      ctx.save();
      ctx.globalAlpha = b.alpha;
      const ht = drawPillBadge(ctx, b.text, b.x, b.y, b.bg, b.border, b.fg, placedRects, 6, 18, 11);
      hitTargets.push({ sym: b.sym, x: ht.cx, y: ht.cy, r: ht.r });
      ctx.restore();
    }

    if (domCenter) {
      const dc3 = rotVec3(rot, domCenter);
      if (dc3[2] > 0.02) {
        const md = project(dc3);
        drawPillBadge(ctx, 'D', md[0], md[1] - 14, '#fffbeb', DOMAIN_BORDER, '#92400e', placedRects, 6, 17, 11);
      }
    }

    if (mode === 'orig' && activeRecovery) {
      const targetTile = tiles.find((t) => t.key === targetTileKey) || info.targetFallbackTile;
      if (targetTile?.center) {
        const tc3 = rotVec3(rot, targetTile.center);
        if (tc3[2] > 0.02) {
          const mt = project(tc3);
          drawPillBadge(ctx, `${activeRecovery.origSym}(D)`, mt[0], mt[1] + 15, '#ffffff', activeSpecColor, activeSpecColor, placedRects, 6, 18, 11);
        }
      }
    }
  }

  // Pointer & wheel interaction
  canvas.addEventListener('pointerdown', (e) => {
    if (!state || !state.view) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    drag.active = true;
    drag.pointerId = e.pointerId;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!state || !state.view) return;
    const view = state.view;
    if (drag.active && drag.pointerId === e.pointerId) {
      const dx = e.clientX - drag.lastX;
      const dy = e.clientY - drag.lastY;
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;
      const { w, h } = getSize();
      if (view.kind === 'spherical') {
        const sens = 2.6 / Math.min(w, h);
        const rx = rotXMat(dy * sens);
        const ry = rotYMat(dx * sens);
        view.rot = orthonormalizeMat3(mulMat3(mulMat3(rx, ry), view.rot));
      } else if (view.kind === 'hyperbolic') {
        const { R } = getScaleInfo(w, h, view);
        view.panX = clamp(view.panX + dx / R, -1.2, 1.2);
        view.panY = clamp(view.panY - dy / R, -1.2, 1.2);
      } else {
        const { scale } = getScaleInfo(w, h, view);
        view.panX += dx / scale;
        view.panY -= dy / scale;
      }
      onViewChange?.();
      return;
    }

    // Hover hit test on overlay badges/markers
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    let found = null;
    for (let i = hitTargets.length - 1; i >= 0; i--) {
      const t = hitTargets[i];
      if (Math.hypot(mx - t.x, my - t.y) <= t.r + 3) {
        found = t.sym;
        break;
      }
    }
    if (found !== hoveredCanvasSym) {
      hoveredCanvasSym = found;
      onHoverGen?.(found);
      scheduleDraw();
    }
  });

  const endDrag = (e) => {
    if (drag.active && drag.pointerId === e.pointerId) {
      drag.active = false;
      drag.pointerId = null;
    }
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('pointerleave', () => {
    if (hoveredCanvasSym !== null) {
      hoveredCanvasSym = null;
      onHoverGen?.(null);
      scheduleDraw();
    }
  });

  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!state || !state.view) return;
      e.preventDefault();
      const view = state.view;
      const factor = Math.exp(-e.deltaY * 0.0014);
      const minZ = view.kind === 'spherical' ? 0.72 : 0.4;
      const maxZ = view.kind === 'spherical' ? 2.4 : 7.5;
      const nextZoom = clamp(view.zoom * factor, minZ, maxZ);
      if (Math.abs(nextZoom - view.zoom) < 1e-5) return;

      if (view.kind !== 'spherical') {
        const rect = canvas.getBoundingClientRect();
        const { w, h } = getSize();
        const oldInfo = getScaleInfo(w, h, view);
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;

        if (view.kind === 'hyperbolic') {
          const wx = (mx - oldInfo.cx) / oldInfo.R;
          const wy = (oldInfo.cy - my) / oldInfo.R;
          view.zoom = nextZoom;
          const newInfo = getScaleInfo(w, h, view);
          view.panX = clamp((mx - w * 0.5 - wx * newInfo.R) / newInfo.R, -1.2, 1.2);
          view.panY = clamp(-(my - h * 0.5 + wy * newInfo.R) / newInfo.R, -1.2, 1.2);
        } else {
          const originX = (view.baseCenter?.[0] || 0) - view.panX;
          const originY = (view.baseCenter?.[1] || 0) - view.panY;
          const wx = originX + (mx - oldInfo.cx) / oldInfo.scale;
          const wy = originY - (my - oldInfo.cy) / oldInfo.scale;
          view.zoom = nextZoom;
          const newInfo = getScaleInfo(w, h, view);
          const nextOriginX = wx - (mx - newInfo.cx) / newInfo.scale;
          const nextOriginY = wy + (my - newInfo.cy) / newInfo.scale;
          view.panX = (view.baseCenter?.[0] || 0) - nextOriginX;
          view.panY = (view.baseCenter?.[1] || 0) - nextOriginY;
        }
      } else {
        view.zoom = nextZoom;
      }
      onViewChange?.();
    },
    { passive: false },
  );

  const ro = new ResizeObserver(() => scheduleDraw());
  ro.observe(canvas);

  return {
    setState,
    draw,
    destroy() {
      ro.disconnect();
    },
  };
}

function draw2DMotifLines(ctx, lines, mapPt, strokeColor) {
  if (!lines.length) return;
  ctx.save();
  ctx.lineWidth = 1.3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = strokeColor;
  for (const line of lines) {
    ctx.beginPath();
    line.forEach((p, idx) => {
      const mp = mapPt(p);
      if (idx === 0) ctx.moveTo(mp[0], mp[1]);
      else ctx.lineTo(mp[0], mp[1]);
    });
    ctx.stroke();
  }
  const base = mapPt(lines[0][0]);
  ctx.beginPath();
  ctx.arc(base[0], base[1], 1.7, 0, Math.PI * 2);
  ctx.fillStyle = strokeColor;
  ctx.fill();
  ctx.restore();
}

function drawHyperbolicMotifLines(ctx, lines, mapPt, strokeColor) {
  if (!lines.length) return;
  ctx.save();
  ctx.lineWidth = 1.25;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = strokeColor;
  for (const line of lines) {
    ctx.beginPath();
    for (let i = 0; i < line.length - 1; i++) {
      tracePoincareSegment(ctx, line[i], line[i + 1], mapPt, i === 0);
    }
    ctx.stroke();
  }
  const base = mapPt(lines[0][0]);
  ctx.beginPath();
  ctx.arc(base[0], base[1], 1.6, 0, Math.PI * 2);
  ctx.fillStyle = strokeColor;
  ctx.fill();
  ctx.restore();
}

function drawSphericalMotifLines(ctx, lines, rot, project, strokeColor) {
  if (!lines.length) return;
  ctx.save();
  ctx.lineWidth = 1.3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = strokeColor;
  for (const line of lines) {
    const rPts = line.map((p) => rotVec3(rot, norm3(p)));
    if (rPts.every((p) => p[2] < 0)) continue;
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < rPts.length - 1; i++) {
      const seg = sampleGreatCircleEdge(rPts[i], rPts[i + 1], 0.08);
      seg.push(rPts[i + 1]);
      for (const p of seg) {
        if (p[2] < -0.01) {
          started = false;
          continue;
        }
        const sp = project(p);
        if (!started) {
          ctx.moveTo(sp[0], sp[1]);
          started = true;
        } else {
          ctx.lineTo(sp[0], sp[1]);
        }
      }
    }
    ctx.stroke();
  }
  const b0 = rotVec3(rot, norm3(lines[0][0]));
  if (b0[2] > 0.01) {
    const bp = project(b0);
    ctx.beginPath();
    ctx.arc(bp[0], bp[1], 1.7, 0, Math.PI * 2);
    ctx.fillStyle = strokeColor;
    ctx.fill();
  }
  ctx.restore();
}

function draw2DOverlay(ctx, ov, spec, mapPt, viewW, viewH, minX, maxX, minY, maxY, alpha, isFocused, placedRects, hitTargets) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const color = spec.color || '#2563eb';

  if (ov.type === 'mirror-2d') {
    const seg = clipInfiniteLine2D(ov.p, ov.d, minX, maxX, minY, maxY);
    if (seg) {
      const m1 = mapPt(seg[0]);
      const m2 = mapPt(seg[1]);
      if (isFocused) {
        ctx.beginPath();
        ctx.moveTo(m1[0], m1[1]);
        ctx.lineTo(m2[0], m2[1]);
        ctx.lineWidth = 6;
        ctx.strokeStyle = hexToRgba(color, 0.2);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(m1[0], m1[1]);
      ctx.lineTo(m2[0], m2[1]);
      ctx.lineWidth = isFocused ? 2.8 : 2.0;
      ctx.strokeStyle = color;
      ctx.stroke();

      const anchor = mapPt(ov.p);
      const inView = anchor[0] >= 20 && anchor[0] <= viewW - 20 && anchor[1] >= 20 && anchor[1] <= viewH - 20;
      const bx = inView ? anchor[0] : (m1[0] + m2[0]) * 0.5;
      const by = inView ? anchor[1] : (m1[1] + m2[1]) * 0.5;
      const ht = drawPillBadge(
        ctx,
        spec.sym,
        clamp(bx, 22, viewW - 22),
        clamp(by, 22, viewH - 22),
        '#ffffff',
        color,
        color,
        placedRects,
        6,
        18,
        11,
      );
      hitTargets.push({ sym: spec.sym, x: ht.cx, y: ht.cy, r: ht.r });
    }
  } else if (ov.type === 'rot-2d') {
    const mc = mapPt(ov.center);
    const arcR = 16;
    const sweep = clamp(ov.angle || (Math.PI * 2) / (ov.order || 2), -Math.PI * 1.75, Math.PI * 1.75);
    ctx.beginPath();
    // Note: in canvas Y-down, positive math angle rotates CCW on screen (negative screen angle)
    const startA = -Math.PI * 0.25;
    const endA = startA - sweep;
    ctx.arc(mc[0], mc[1], arcR, startA, endA, sweep > 0);
    ctx.lineWidth = isFocused ? 2.4 : 1.7;
    ctx.strokeStyle = color;
    ctx.stroke();
    const tip = [mc[0] + arcR * Math.cos(endA), mc[1] + arcR * Math.sin(endA)];
    const tang = endA + (sweep > 0 ? -Math.PI * 0.5 : Math.PI * 0.5);
    drawArrowHead(ctx, tip, tang, 7, color);

    drawOrderMarker(ctx, mc[0], mc[1], ov.order, color, 9.5, false, isFocused);
    hitTargets.push({ sym: spec.sym, x: mc[0], y: mc[1], r: 15 });
    const ht = drawPillBadge(ctx, spec.sym, mc[0] + 15, mc[1] - 13, '#ffffff', color, color, placedRects, 6, 18, 11);
    hitTargets.push({ sym: spec.sym, x: ht.cx, y: ht.cy, r: ht.r });
  } else if (ov.type === 'shift-2d') {
    const mf = mapPt(ov.from);
    const mt = mapPt(ov.to);
    const dx = mt[0] - mf[0];
    const dy = mt[1] - mf[1];
    const ang = Math.atan2(dy, dx);
    if (isFocused) {
      ctx.beginPath();
      ctx.moveTo(mf[0], mf[1]);
      ctx.lineTo(mt[0], mt[1]);
      ctx.lineWidth = 6.5;
      ctx.strokeStyle = hexToRgba(color, 0.2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(mf[0], mf[1]);
    ctx.lineTo(mt[0], mt[1]);
    ctx.lineWidth = isFocused ? 2.8 : 2.2;
    ctx.strokeStyle = color;
    ctx.stroke();
    drawArrowHead(ctx, mt, ang, 9, color);

    const midX = (mf[0] + mt[0]) * 0.5;
    const midY = (mf[1] + mt[1]) * 0.5;
    const ht = drawPillBadge(ctx, spec.sym, midX, midY - 12, '#ffffff', color, color, placedRects, 6, 18, 11);
    hitTargets.push({ sym: spec.sym, x: ht.cx, y: ht.cy, r: ht.r });
  } else if (ov.type === 'glide-2d') {
    const seg = clipInfiniteLine2D(ov.p, ov.d, minX, maxX, minY, maxY);
    if (seg) {
      const s1 = mapPt(seg[0]);
      const s2 = mapPt(seg[1]);
      ctx.save();
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(s1[0], s1[1]);
      ctx.lineTo(s2[0], s2[1]);
      ctx.lineWidth = isFocused ? 2.4 : 1.7;
      ctx.strokeStyle = color;
      ctx.stroke();
      ctx.restore();

      // Perpendicular glide ticks along visible segment
      const lenPx = Math.hypot(s2[0] - s1[0], s2[1] - s1[1]);
      const ux = (s2[0] - s1[0]) / (lenPx || 1);
      const uy = (s2[1] - s1[1]) / (lenPx || 1);
      const nx = -uy;
      const ny = ux;
      const count = Math.min(18, Math.max(4, Math.floor(lenPx / 34)));
      ctx.beginPath();
      for (let i = 1; i < count; i++) {
        const px = s1[0] + ((s2[0] - s1[0]) * i) / count;
        const py = s1[1] + ((s2[1] - s1[1]) * i) / count;
        const side = i % 2 === 0 ? 1 : -1;
        ctx.moveTo(px, py);
        ctx.lineTo(px + nx * 6 * side, py + ny * 6 * side);
      }
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = color;
      ctx.stroke();
    }

    const mf = mapPt(ov.from);
    const mt = mapPt(ov.to);
    const ang = Math.atan2(mt[1] - mf[1], mt[0] - mf[0]);
    ctx.beginPath();
    ctx.moveTo(mf[0], mf[1]);
    ctx.lineTo(mt[0], mt[1]);
    ctx.lineWidth = isFocused ? 3.2 : 2.4;
    ctx.strokeStyle = color;
    ctx.stroke();
    drawArrowHead(ctx, mt, ang, 9, color);

    const ht = drawPillBadge(ctx, spec.sym, (mf[0] + mt[0]) * 0.5, (mf[1] + mt[1]) * 0.5 - 12, '#ffffff', color, color, placedRects, 6, 18, 11);
    hitTargets.push({ sym: spec.sym, x: ht.cx, y: ht.cy, r: ht.r });
  }

  ctx.restore();
}

function drawHyperbolicOverlay(ctx, ov, spec, mapPt, R, alpha, isFocused, pendingBadges) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const color = spec.color || '#2563eb';

  if (ov.type === 'mirror-hyp') {
    const [b1, b2] = extendPoincareGeodesic(ov.p1, ov.p2);
    if (isFocused) {
      ctx.beginPath();
      tracePoincareSegment(ctx, b1, b2, mapPt, true);
      ctx.lineWidth = 6;
      ctx.strokeStyle = hexToRgba(color, 0.2);
      ctx.stroke();
    }
    ctx.beginPath();
    tracePoincareSegment(ctx, b1, b2, mapPt, true);
    ctx.lineWidth = isFocused ? 2.8 : 2.0;
    ctx.strokeStyle = color;
    ctx.stroke();

    const samples = samplePoincarePoints(b1, b2, 20);
    const mid = samples[Math.floor(samples.length / 2)];
    const mm = mapPt(mid);
    pendingBadges.push({ sym: spec.sym, text: spec.sym, x: mm[0], y: mm[1], bg: '#ffffff', border: color, fg: color, alpha });
  } else if (ov.type === 'rot-hyp') {
    const mc = mapPt(ov.center);
    const arcR = 15;
    const sweep = clamp(ov.angle || (Math.PI * 2) / (ov.order || 2), -Math.PI * 1.75, Math.PI * 1.75);
    const startA = -Math.PI * 0.25;
    const endA = startA - sweep;
    ctx.beginPath();
    ctx.arc(mc[0], mc[1], arcR, startA, endA, sweep > 0);
    ctx.lineWidth = isFocused ? 2.4 : 1.7;
    ctx.strokeStyle = color;
    ctx.stroke();
    const tip = [mc[0] + arcR * Math.cos(endA), mc[1] + arcR * Math.sin(endA)];
    drawArrowHead(ctx, tip, endA + (sweep > 0 ? -Math.PI * 0.5 : Math.PI * 0.5), 7, color);

    drawOrderMarker(ctx, mc[0], mc[1], ov.order, color, 9, false, isFocused);
    pendingBadges.push({ sym: spec.sym, text: spec.sym, x: mc[0] + 15, y: mc[1] - 13, bg: '#ffffff', border: color, fg: color, alpha });
  } else if (ov.type === 'parabolic-hyp') {
    const mc = mapPt(ov.cusp);
    // Cusp ring on disc boundary
    ctx.beginPath();
    ctx.arc(mc[0], mc[1], isFocused ? 7.5 : 6, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = color;
    ctx.stroke();

    // Horocycle tangent to cusp passing through `from`
    const cuspNorm = Math.hypot(ov.cusp[0], ov.cusp[1]) || 1;
    const uCusp = [ov.cusp[0] / cuspNorm, ov.cusp[1] / cuspNorm];
    const f = ov.from;
    const denom = 2 * (1 - (f[0] * uCusp[0] + f[1] * uCusp[1]));
    if (denom > 1e-4) {
      const diffSq = (uCusp[0] - f[0]) ** 2 + (uCusp[1] - f[1]) ** 2;
      const hr = clamp(diffSq / denom, 0.04, 0.96);
      const hc = mapPt([(1 - hr) * uCusp[0], (1 - hr) * uCusp[1]]);
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(hc[0], hc[1], hr * R, 0, Math.PI * 2);
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = hexToRgba(color, 0.65);
      ctx.stroke();
      ctx.restore();
    }

    // Arrow from -> to
    const samples = samplePoincarePoints(ov.from, ov.to, 16);
    ctx.beginPath();
    tracePoincareSegment(ctx, ov.from, ov.to, mapPt, true);
    ctx.lineWidth = isFocused ? 3.0 : 2.3;
    ctx.strokeStyle = color;
    ctx.stroke();
    const pLast = mapPt(samples[samples.length - 1]);
    const pPrev = mapPt(samples[samples.length - 2]);
    drawArrowHead(ctx, pLast, Math.atan2(pLast[1] - pPrev[1], pLast[0] - pPrev[0]), 8.5, color);

    const mid = mapPt(samples[Math.floor(samples.length / 2)]);
    pendingBadges.push({ sym: spec.sym, text: spec.sym, x: mid[0], y: mid[1] - 12, bg: '#ffffff', border: color, fg: color, alpha });
  } else if (ov.type === 'axis-hyp') {
    const [b1, b2] = extendPoincareGeodesic(ov.p1, ov.p2);
    ctx.save();
    if (ov.glide) ctx.setLineDash([6, 4]);
    ctx.beginPath();
    tracePoincareSegment(ctx, b1, b2, mapPt, true);
    ctx.lineWidth = isFocused ? 2.3 : 1.6;
    ctx.strokeStyle = hexToRgba(color, 0.78);
    ctx.stroke();
    ctx.restore();

    if (ov.glide) {
      const axisPts = samplePoincarePoints(b1, b2, 20).map(mapPt);
      ctx.beginPath();
      for (let i = 2; i < axisPts.length - 2; i += 2) {
        const a = axisPts[i - 1];
        const b = axisPts[i + 1];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const side = i % 4 === 0 ? 1 : -1;
        ctx.moveTo(axisPts[i][0], axisPts[i][1]);
        ctx.lineTo(axisPts[i][0] + nx * 5.5 * side, axisPts[i][1] + ny * 5.5 * side);
      }
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = color;
      ctx.stroke();
    }

    const samples = samplePoincarePoints(ov.from, ov.to, 16);
    ctx.beginPath();
    tracePoincareSegment(ctx, ov.from, ov.to, mapPt, true);
    ctx.lineWidth = isFocused ? 3.2 : 2.5;
    ctx.strokeStyle = color;
    ctx.stroke();
    const pLast = mapPt(samples[samples.length - 1]);
    const pPrev = mapPt(samples[samples.length - 2]);
    drawArrowHead(ctx, pLast, Math.atan2(pLast[1] - pPrev[1], pLast[0] - pPrev[0]), 8.5, color);

    const mid = mapPt(samples[Math.floor(samples.length / 2)]);
    pendingBadges.push({ sym: spec.sym, text: spec.sym, x: mid[0], y: mid[1] - 12, bg: '#ffffff', border: color, fg: color, alpha });
  }

  ctx.restore();
}

function drawSphericalGreatCircle(ctx, normal, rot, project, color, frontSide, alpha, lineWidth, dashed, isFocused = false) {
  const n = norm3(normal);
  const ref = Math.abs(n[0]) < 0.85 ? [1, 0, 0] : [0, 1, 0];
  const u = norm3(cross3(n, ref));
  const v = cross3(n, u);
  const N = 96;

  ctx.save();
  ctx.globalAlpha = alpha;
  if (dashed) ctx.setLineDash([4, 4]);
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = color;

  let bestFront = null;
  let bestZ = -1;

  const drawPass = () => {
    ctx.beginPath();
    let started = false;
    for (let i = 0; i <= N; i++) {
      const theta = (i * Math.PI * 2) / N;
      const c = Math.cos(theta);
      const s = Math.sin(theta);
      const p3 = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s];
      const rp = rotVec3(rot, p3);
      const visible = frontSide ? rp[2] >= -0.01 : rp[2] <= 0.01;
      if (!visible) {
        started = false;
        continue;
      }
      if (frontSide && rp[2] > bestZ) {
        bestZ = rp[2];
        bestFront = rp;
      }
      const sp = project(rp);
      if (!started) {
        ctx.moveTo(sp[0], sp[1]);
        started = true;
      } else {
        ctx.lineTo(sp[0], sp[1]);
      }
    }
    ctx.stroke();
  };

  if (isFocused && frontSide) {
    ctx.lineWidth = lineWidth + 4;
    ctx.strokeStyle = hexToRgba(color, 0.22);
    drawPass();
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = color;
  }
  drawPass();
  ctx.restore();
  return bestFront;
}

function drawTrace2D(ctx, activeSteps, group, mapPt, activeRecovery, activeSpecColor, isFinalTargetReached, placedRects, isHyperbolic) {
  const redSpecMap = new Map((group.redSpecs || []).map((s) => [s.sym, s]));
  const seenCenters = [];

  for (let i = 0; i < activeSteps.length - 1; i++) {
    const s0 = activeSteps[i];
    const s1 = activeSteps[i + 1];
    if (!s0?.center || !s1?.center) continue;
    const baseSym = (s1.stepSym || '').toLowerCase();
    const stepColor = redSpecMap.get(baseSym)?.color || '#1d4ed8';

    const p0 = mapPt(s0.center);
    const p1 = mapPt(s1.center);
    const dist = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);

    ctx.save();
    if (dist < 4) {
      // Self-loop around center
      ctx.beginPath();
      ctx.arc(p0[0] + 10, p0[1] - 10, 10, 0, Math.PI * 1.75);
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(255,255,255,0.82)';
      ctx.stroke();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = stepColor;
      ctx.stroke();
      drawArrowHead(ctx, [p0[0] + 10, p0[1]], Math.PI * 0.75, 7, stepColor);
    } else if (isHyperbolic && dist > 18) {
      const samples = samplePoincarePoints(s0.center, s1.center, 16);
      const pts = samples.map(mapPt);
      // Slight lateral offset if path reverses or repeats
      const midIdx = Math.floor(pts.length / 2);
      const dx = p1[0] - p0[0];
      const dy = p1[1] - p0[1];
      const nx = -dy / dist;
      const ny = dx / dist;
      const bend = (i % 2 === 0 ? 1 : -1) * Math.min(12, dist * 0.12);
      const ctrl = [pts[midIdx][0] + nx * bend, pts[midIdx][1] + ny * bend];

      ctx.beginPath();
      ctx.moveTo(p0[0], p0[1]);
      ctx.quadraticCurveTo(ctrl[0], ctrl[1], p1[0], p1[1]);
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.stroke();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = stepColor;
      ctx.stroke();
      const ang = Math.atan2(p1[1] - ctrl[1], p1[0] - ctrl[0]);
      drawArrowHead(ctx, p1, ang, 8.5, stepColor);
    } else {
      const dx = p1[0] - p0[0];
      const dy = p1[1] - p0[1];
      const nx = -dy / dist;
      const ny = dx / dist;
      const bend = (i % 2 === 0 ? 1 : -1) * Math.min(14, dist * 0.14);
      const ctrl = [(p0[0] + p1[0]) * 0.5 + nx * bend, (p0[1] + p1[1]) * 0.5 + ny * bend];

      ctx.beginPath();
      ctx.moveTo(p0[0], p0[1]);
      ctx.quadraticCurveTo(ctrl[0], ctrl[1], p1[0], p1[1]);
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.stroke();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = stepColor;
      ctx.stroke();
      const ang = Math.atan2(p1[1] - ctrl[1], p1[0] - ctrl[0]);
      drawArrowHead(ctx, p1, ang, 8.5, stepColor);
    }
    ctx.restore();
  }

  // Step number badges
  for (let i = 0; i < activeSteps.length; i++) {
    const s = activeSteps[i];
    if (!s?.center) continue;
    const mp = mapPt(s.center);
    let overlapCount = 0;
    for (const sc of seenCenters) {
      if (Math.hypot(sc[0] - mp[0], sc[1] - mp[1]) < 12) overlapCount++;
    }
    seenCenters.push(mp);
    const ox = overlapCount * 15;
    const oy = overlapCount > 0 ? -10 : 0;

    const isLast = i === activeSteps.length - 1;
    const baseSym = (s.stepSym || '').toLowerCase();
    const stepColor = i === 0 ? DOMAIN_BORDER : (redSpecMap.get(baseSym)?.color || '#1d4ed8');
    const bg = isLast ? (isFinalTargetReached ? activeSpecColor : stepColor) : '#ffffff';
    const fg = isLast ? '#ffffff' : '#18181b';
    const border = isLast ? bg : stepColor;
    const label = isLast && isFinalTargetReached && activeRecovery
      ? `${i} · ${activeRecovery.origSym}(D)`
      : String(i);
    drawPillBadge(ctx, label, mp[0] + ox, mp[1] + oy, bg, border, fg, placedRects, 5, 17, 10.5);
  }
}

function drawTraceSpherical(ctx, activeSteps, group, rot, project, activeRecovery, activeSpecColor, isFinalTargetReached, placedRects) {
  const redSpecMap = new Map((group.redSpecs || []).map((s) => [s.sym, s]));
  const seenCenters = [];

  for (let i = 0; i < activeSteps.length - 1; i++) {
    const s0 = activeSteps[i];
    const s1 = activeSteps[i + 1];
    if (!s0?.center || !s1?.center) continue;
    const baseSym = (s1.stepSym || '').toLowerCase();
    const stepColor = redSpecMap.get(baseSym)?.color || '#1d4ed8';

    const c0 = rotVec3(rot, norm3(s0.center));
    const c1 = rotVec3(rot, norm3(s1.center));
    const arcPts = sampleGreatCircleEdge(c0, c1, 0.08);
    arcPts.push(c1);

    // Draw front segments brightly
    ctx.save();
    ctx.beginPath();
    let started = false;
    let lastFront = null;
    let prevFront = null;
    for (const p of arcPts) {
      if (p[2] < -0.01) {
        started = false;
        continue;
      }
      const sp = project(p);
      if (!started) {
        ctx.moveTo(sp[0], sp[1]);
        started = true;
      } else {
        ctx.lineTo(sp[0], sp[1]);
      }
      prevFront = lastFront;
      lastFront = sp;
    }
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(255,255,255,0.82)';
    ctx.stroke();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = stepColor;
    ctx.stroke();
    if (c1[2] >= -0.01 && lastFront && prevFront) {
      const ang = Math.atan2(lastFront[1] - prevFront[1], lastFront[0] - prevFront[0]);
      drawArrowHead(ctx, lastFront, ang, 8.5, stepColor);
    }
    ctx.restore();
  }

  for (let i = 0; i < activeSteps.length; i++) {
    const s = activeSteps[i];
    if (!s?.center) continue;
    const rc = rotVec3(rot, norm3(s.center));
    if (rc[2] < -0.01) continue;
    const mp = project(rc);
    let overlapCount = 0;
    for (const sc of seenCenters) {
      if (Math.hypot(sc[0] - mp[0], sc[1] - mp[1]) < 12) overlapCount++;
    }
    seenCenters.push(mp);
    const ox = overlapCount * 15;
    const oy = overlapCount > 0 ? -10 : 0;

    const isLast = i === activeSteps.length - 1;
    const baseSym = (s.stepSym || '').toLowerCase();
    const stepColor = i === 0 ? DOMAIN_BORDER : (redSpecMap.get(baseSym)?.color || '#1d4ed8');
    const bg = isLast ? (isFinalTargetReached ? activeSpecColor : stepColor) : '#ffffff';
    const fg = isLast ? '#ffffff' : '#18181b';
    const border = isLast ? bg : stepColor;
    const label = isLast && isFinalTargetReached && activeRecovery
      ? `${i} · ${activeRecovery.origSym}(D)`
      : String(i);
    drawPillBadge(ctx, label, mp[0] + ox, mp[1] + oy, bg, border, fg, placedRects, 5, 17, 10.5);
  }
}

function hexToRgba(hex, alpha) {
  if (!hex || hex[0] !== '#') return `rgba(37, 99, 235, ${alpha})`;
  const clean = hex.slice(1);
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean;
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return `rgba(37, 99, 235, ${alpha})`;
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function shadeHex(hex, factor) {
  const clean = hex.slice(1);
  const n = parseInt(clean, 16);
  const r = Math.round(((n >> 16) & 255) * factor);
  const g = Math.round(((n >> 8) & 255) * factor);
  const b = Math.round((n & 255) * factor);
  return `rgb(${r}, ${g}, ${b})`;
}
