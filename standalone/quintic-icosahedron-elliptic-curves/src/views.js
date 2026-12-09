// views.js — two kinds of picture: a window on the complex plane, and the unit sphere seen from outside.

import { sharp, begin, theme, onTheme, animate, ease, reducedMotion } from './ui.js';
import { mul3, apply3, transpose3, rotation } from './math/ico.js';

// ---------- the plane ----------
// A window centred at (cx, cy) with half-width `half` (plane units); the canvas may be any shape.
export class Plane {
  constructor(canvas, { cx = 0, cy = 0, half = 1, onDraw }) {
    this.canvas = canvas; this.cx = cx; this.cy = cy; this.half = half; this.onDraw = onDraw;
    this.redraw = sharp(canvas, () => this.draw());
    onTheme(() => this.draw());
  }
  get w() { return this.canvas.clientWidth; }
  get h() { return this.canvas.clientHeight; }
  get scale() { return this.w / (2 * this.half); }                       // pixels per unit
  toPx(z) { const s = this.scale; return [this.w / 2 + (z[0] - this.cx) * s, this.h / 2 - (z[1] - this.cy) * s]; }
  fromPx(x, y) { const s = this.scale; return [this.cx + (x - this.w / 2) / s, this.cy - (y - this.h / 2) / s]; }
  draw() {
    if (!this.canvas.width) return;
    const ctx = begin(this.canvas);
    if (this.onDraw) this.onDraw(ctx, this);
  }
  // the two axes, thin
  axes(ctx) {
    const t = theme(), [x0, y0] = this.toPx([0, 0]);
    ctx.save();
    ctx.strokeStyle = t.line; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, Math.round(y0) + 0.5); ctx.lineTo(this.w, Math.round(y0) + 0.5); ctx.moveTo(Math.round(x0) + 0.5, 0); ctx.lineTo(Math.round(x0) + 0.5, this.h); ctx.stroke();
    ctx.restore();
  }
  path(ctx, pts, { color, width = 2, dash = null, alpha = 1, close = false } = {}) {
    if (pts.length < 2) return;
    ctx.save();
    ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath();
    pts.forEach((z, i) => { const [x, y] = this.toPx(z); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    if (close) ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }
}

// ---------- the sphere ----------
// World: (a, b, c) with the north pole (0, 0, 1) up. The eye is far away (parallel projection); the picture can be
// turned about the upright axis (yaw) and tilted (pitch).
//   shade(p, px, i): optional, the colour of the point p of the sphere, written into px[i..i+2] (0..255)
//   onDraw(ctx, sphere): marks on top
const BASE = [[1, 0, 0], [0, 0, 1], [0, -1, 0]];
export class Sphere {
  constructor(canvas, { yaw = 0.6, pitch = 0.35, shade = null, onDraw = null, onTurn = null, turnable = true, cap = 420, plain = true, rim = true }) {
    this.rim = rim;
    this.canvas = canvas; this.yaw = yaw; this.pitch = pitch; this.shade = shade; this.onDraw = onDraw; this.onTurn = onTurn;
    this.cap = cap; this.plain = plain; this.quick = false; this.buf = null; this.timer = 0;
    this.redraw = sharp(canvas, () => this.draw());
    onTheme(() => this.draw());
    if (turnable) this.listen();
  }
  get w() { return this.canvas.clientWidth; }
  get R() { return this.w * 0.46; }
  get VM() { return mul3(rotation([1, 0, 0], this.pitch), mul3(rotation([0, 1, 0], this.yaw), BASE)); }
  // a point of the sphere on the picture: x, y in CSS pixels, and front = is it on the near side
  project(p, VM = this.VM) { const q = apply3(VM, p), c = this.w / 2; return { x: c + this.R * q[0], y: c - this.R * q[1], front: q[2] >= 0, depth: q[2] }; }
  // the point of the near side under (x, y); outside the disc, the nearest point of the rim
  unproject(x, y, rim = 0.985) {
    const c = this.w / 2;
    let qx = (x - c) / this.R, qy = (c - y) / this.R;
    const r = Math.hypot(qx, qy);
    if (r > rim) { qx *= rim / r; qy *= rim / r; }
    const qz = Math.sqrt(Math.max(0, 1 - qx * qx - qy * qy));
    return apply3(transpose3(this.VM), [qx, qy, qz]);
  }
  inside(x, y) { const c = this.w / 2; return Math.hypot(x - c, y - c) <= this.R; }

  listen() {
    const cv = this.canvas;
    let held = false, x0 = 0, y0 = 0, moved = 0;
    cv.addEventListener('pointerdown', (e) => {
      if (e.button != null && e.button > 0) return;
      held = true; x0 = e.clientX; y0 = e.clientY; moved = 0;
      try { cv.setPointerCapture(e.pointerId); } catch (_err) { /* an old browser */ }
    });
    cv.addEventListener('pointermove', (e) => {
      if (!held) return;
      const dx = e.clientX - x0, dy = e.clientY - y0;
      x0 = e.clientX; y0 = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
      this.yaw += dx * 0.0105;
      this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch + dy * 0.0105));
      this.turned();
    });
    const up = (e) => {
      if (!held) return;
      held = false;
      if (moved < 6 && this.onTap && e.type === 'pointerup') { const r = cv.getBoundingClientRect(); this.onTap(e.clientX - r.left, e.clientY - r.top); }
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.12], ArrowDown: [0, 0.12] }[e.key];
      if (!d) return;
      e.preventDefault();
      this.yaw += d[0]; this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch + d[1]));
      this.turned();
    });
  }
  // the picture was turned: draw it quickly now and finely a moment later
  turned() {
    this.quick = true;
    this.draw();
    if (this.onTurn) this.onTurn();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.quick = false; this.draw(); }, 140);
  }
  // draw now, quickly (for a motion); the fine picture follows when the motion stops
  drawQuick() { this.turned(); }

  draw() {
    if (!this.canvas.width) return;
    const ctx = begin(this.canvas), t = theme(), c = this.w / 2, R = this.R, VM = this.VM;
    if (this.shade) this.paint(ctx, VM);
    else if (this.plain) {
      const g = ctx.createRadialGradient(c - R * 0.35, c - R * 0.4, R * 0.05, c, c, R);
      g.addColorStop(0, t.dark ? '#34343d' : '#ffffff'); g.addColorStop(1, t.dark ? '#1f1f25' : '#e4e4ea');
      ctx.beginPath(); ctx.arc(c, c, R, 0, 2 * Math.PI); ctx.fillStyle = g; ctx.fill();
    }
    if (this.rim) { ctx.beginPath(); ctx.arc(c, c, R, 0, 2 * Math.PI); ctx.lineWidth = 1; ctx.strokeStyle = t.dark ? '#55555f' : '#b9b9c2'; ctx.stroke(); }
    if (this.onDraw) this.onDraw(ctx, this, VM);
  }

  // colour the ball point by point
  paint(ctx, VM) {
    const dpr = this.canvas.width / this.w, full = Math.round(2 * this.R * dpr), n = Math.max(48, Math.min(full, this.quick ? Math.min(150, this.cap) : this.cap));
    if (!this.buf) this.buf = document.createElement('canvas');
    const buf = this.buf;
    if (buf.width !== n) { buf.width = n; buf.height = n; }
    const bctx = buf.getContext('2d'), img = bctx.createImageData(n, n), px = img.data, inv = transpose3(VM), p = [0, 0, 0];
    for (let j = 0; j < n; j++) {
      const y = 1 - (j + 0.5) * 2 / n;
      for (let i = 0; i < n; i++) {
        const x = (i + 0.5) * 2 / n - 1, r2 = x * x + y * y, o = 4 * (j * n + i);
        if (r2 > 1.0001) { px[o + 3] = 0; continue; }
        const z = Math.sqrt(Math.max(0, 1 - r2));
        p[0] = inv[0][0] * x + inv[0][1] * y + inv[0][2] * z; p[1] = inv[1][0] * x + inv[1][1] * y + inv[1][2] * z; p[2] = inv[2][0] * x + inv[2][1] * y + inv[2][2] * z;
        this.shade(p, px, o);
        const lit = 0.8 + 0.2 * z;                                     // a little darker towards the rim
        px[o] *= lit; px[o + 1] *= lit; px[o + 2] *= lit;
        px[o + 3] = 255 * Math.max(0, Math.min(1, (1 - Math.sqrt(r2)) * n / 2 + 0.5));
      }
    }
    bctx.putImageData(img, 0, 0);
    const c = this.w / 2;
    ctx.save();
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(buf, c - this.R, c - this.R, 2 * this.R, 2 * this.R);
    ctx.restore();
  }

  // the part of the great arc from p to q (less than half a turn apart) that is on the near side
  arc(ctx, p, q, { color, width = 1.5, alpha = 1, back = 0, VM = this.VM } = {}) {
    const dot = Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])), ang = Math.acos(dot), n = Math.max(2, Math.ceil(ang / 0.07));
    const pts = [];
    for (let k = 0; k <= n; k++) {
      const s = k / n, a = Math.sin((1 - s) * ang) / Math.sin(ang), b = Math.sin(s * ang) / Math.sin(ang);
      pts.push(this.project([a * p[0] + b * q[0], a * p[1] + b * q[1], a * p[2] + b * q[2]], VM));
    }
    const stroke = (front, al) => {
      ctx.save();
      ctx.globalAlpha = al; ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      let pen = false;
      for (const s of pts) { if (s.front === front) { if (pen) ctx.lineTo(s.x, s.y); else { ctx.moveTo(s.x, s.y); pen = true; } } else pen = false; }
      ctx.stroke();
      ctx.restore();
    };
    if (back > 0) stroke(false, alpha * back);
    stroke(true, alpha);
  }
  // a chain of points of the sphere (already close together) as a line, near side only
  line(ctx, pts3, { color, width = 2, alpha = 1, VM = this.VM } = {}) {
    ctx.save();
    ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    let pen = false;
    for (const p of pts3) { const s = this.project(p, VM); if (s.front) { if (pen) ctx.lineTo(s.x, s.y); else { ctx.moveTo(s.x, s.y); pen = true; } } else pen = false; }
    ctx.stroke();
    ctx.restore();
  }
}

// the angles (yaw, pitch) that bring the point p of the sphere to face the eye
export function facing(p) {
  // BASE p = (p0, p2, -p1); a yaw about the upright axis brings it over the middle line, a pitch then brings it up
  const yaw = Math.atan2(-p[0], -p[1]), pitch = Math.asin(Math.max(-1, Math.min(1, p[2])));
  return { yaw, pitch: Math.max(-1.45, Math.min(1.45, pitch)) };
}

// turn the picture, smoothly, until the point p of the sphere faces the eye (a little off the middle)
export function bring(sphere, p, { ms = 520, dyaw = -0.3, dpitch = 0.2 } = {}) {
  const f = facing(p), y0 = sphere.yaw, p0 = sphere.pitch, p1 = Math.max(-1.45, Math.min(1.45, f.pitch + dpitch));
  let y1 = f.yaw + dyaw;
  while (y1 - y0 > Math.PI) y1 -= 2 * Math.PI;
  while (y1 - y0 < -Math.PI) y1 += 2 * Math.PI;
  if (sphere.bringStop) { sphere.bringStop(); sphere.bringStop = null; }
  if (reducedMotion() || ms <= 0) { sphere.yaw = y1; sphere.pitch = p1; sphere.turned(); return; }
  sphere.bringStop = animate(ms, (t) => { const e = ease(t); sphere.yaw = y0 + (y1 - y0) * e; sphere.pitch = p0 + (p1 - p0) * e; sphere.turned(); }, () => { sphere.bringStop = null; });
}
