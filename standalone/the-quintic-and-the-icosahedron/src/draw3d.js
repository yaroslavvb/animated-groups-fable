// draw3d.js — a solid on a canvas: painted faces with their digits, marks at the poles, a view that is turned by
// dragging and a tap that says which pole was meant.
//
// The view is a turntable (a turn about the upright axis and a tilt), so dragging in circles leaves the solid as it
// was: the view depends on where the drag ends, not on the way there. On a touch screen an up-and-down swipe scrolls
// the page (the canvas is touch-action: pan-y) and a sideways one turns the solid.

import { mul3, apply3, I3 } from './group.js';
import { scale } from './solids.js';
import { viewMatrix, project, faces as turnedToEye, layout, brightness, shade } from './scene.js';
import { INK, sharp } from './ui.js';

const SHAPES = { on: { fill: INK, edge: '#ffffff' }, off: { fill: 'rgba(255,255,255,0.92)', edge: '#8e8e98' } };

export class SolidView {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.yaw = opts.yaw ?? -0.42;
    this.pitch = opts.pitch ?? 0.38;
    this.model = I3;               // the solid's own turning: its pose, and a turn under way
    this.solid = null;
    this.fill = () => '#eceef1';   // (face) -> colour
    this.digit = null;             // (face) -> { text, ink } or null
    this.seam = { colour: '#ffffff', width: 1.6 };
    this.marks = [];               // { pole, order, style: 'on' | 'off' | a colour, letters: [[text, colour], ...] }
    this.dots = [];                // { at: a point of the surface, face, colour, r, ring }
    this.stick = null;             // { d, colour }: an axis drawn through the solid
    this.hover = null;             // a pole shown under the pointer
    this.onTap = null;             // (pole or null, event)
    this.onPoint = null;           // (point of the surface or null, face): the pointer over the solid, for dragging a dot
    this.locked = false;           // true: a drag does not turn the view
    this.showHover = true;         // a mouse over a pole shows its mark and a pointing hand
    this._bind();
    this.fit = sharp(canvas, () => this.draw());
  }

  // how far from the middle the solid's surface is, in a direction of its own frame
  reach(d) {
    let t = Infinity;
    for (const c of this.solid.centres) { const h = Math.hypot(c[0], c[1], c[2]), k = (d[0] * c[0] + d[1] * c[1] + d[2] * c[2]) / h; if (k > 1e-9) t = Math.min(t, h / k); }
    return t;
  }

  setSolid(solid) { this.solid = solid; this.model = I3; this.marks = []; this.dots = []; this.stick = null; this.hover = null; this.draw(); }

  get size() { return Math.min(this.canvas.width, this.canvas.height); }
  // picture units (corners at distance 1 from the middle) to canvas pixels
  get unit() { return this.size * 0.42; }
  px(p) { return [this.canvas.width / 2 + this.unit * p[0], this.canvas.height / 2 - this.unit * p[1]]; }
  view() { return viewMatrix(this.yaw, this.pitch); }

  // the poles turned to the eye, with where they fall on the canvas (in CSS pixels)
  polesInSight() {
    if (!this.solid) return [];
    const V = this.view(), dpr = this.canvas.width / Math.max(1, this.canvas.clientWidth), out = [];
    for (const p of this.solid.poles) {
      const q = apply3(V, p.pos), n = apply3(V, p.d);
      if (!turnedToEye(q, n) || n[2] < 0.12) continue;
      const s = this.px(project(q));
      out.push({ pole: p, x: s[0] / dpr, y: s[1] / dpr });
    }
    return out;
  }
  poleAt(x, y, reach = 30) {
    let best = null, bd = reach;
    for (const s of this.polesInSight()) { const d = Math.hypot(s.x - x, s.y - y); if (d < bd) { bd = d; best = s.pole; } }
    return best;
  }
  // the point of the solid's surface under a canvas position (CSS pixels), in the solid's own coordinates, or null
  surfaceAt(x, y) {
    if (!this.solid) return null;
    const dpr = this.canvas.width / Math.max(1, this.canvas.clientWidth), VM = mul3(this.view(), this.model), s = this.solid;
    const X = (x * dpr - this.canvas.width / 2) / this.unit, Y = -(y * dpr - this.canvas.height / 2) / this.unit;
    const CAM = 5.2, inv = [VM[0], VM[3], VM[6], VM[1], VM[4], VM[7], VM[2], VM[5], VM[8]];
    // the ray from the eye through the picture point, in the solid's coordinates
    const eye = apply3(inv, [0, 0, CAM]), dir = apply3(inv, [X, Y, -CAM]);
    let hit = null;
    s.faces.forEach((f, i) => {
      const c = s.centres[i], n = scale(c, 1 / Math.hypot(c[0], c[1], c[2])), dn = dir[0] * n[0] + dir[1] * n[1] + dir[2] * n[2];
      if (dn >= -1e-9) return;
      const t = ((c[0] - eye[0]) * n[0] + (c[1] - eye[1]) * n[1] + (c[2] - eye[2]) * n[2]) / dn;
      const p = [eye[0] + t * dir[0], eye[1] + t * dir[1], eye[2] + t * dir[2]];
      // inside the face: on the inner side of every edge
      const inside = f.every((k, j) => {
        const a = s.verts[k], b = s.verts[f[(j + 1) % f.length]], e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
        const cr = [e[1] * w[2] - e[2] * w[1], e[2] * w[0] - e[0] * w[2], e[0] * w[1] - e[1] * w[0]];
        return cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] >= -1e-9;
      });
      if (inside) hit = { p, face: i };
    });
    return hit;
  }

  _bind() {
    const cv = this.canvas;
    let start = null;
    const at = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      const [x, y] = at(e);
      start = { x, y, yaw: this.yaw, pitch: this.pitch, moved: false, t: e.timeStamp };
      try { cv.setPointerCapture(e.pointerId); } catch (_err) { /* a pointer that cannot be captured still taps */ }
    });
    cv.addEventListener('pointermove', (e) => {
      const [x, y] = at(e);
      if (!start) {
        if (e.pointerType === 'mouse' && this.onTap && this.showHover) { const p = this.poleAt(x, y); if (p !== this.hover) { this.hover = p; cv.style.cursor = p ? 'pointer' : 'grab'; this.draw(); } }
        return;
      }
      const dx = x - start.x, dy = y - start.y;
      if (!start.moved && Math.hypot(dx, dy) > 6) start.moved = true;
      if (start.moved && !this.locked) {
        this.yaw = start.yaw + dx * 0.011;
        this.pitch = Math.max(-1.25, Math.min(1.25, start.pitch + dy * 0.011));
        this.hover = null;
        this.draw();
      }
    });
    const end = (e, tap) => {
      if (!start) return;
      const s = start;
      start = null;
      if (tap && !s.moved && e.timeStamp - s.t < 700 && this.onTap) this.onTap(this.poleAt(s.x, s.y), e);
    };
    cv.addEventListener('pointerup', (e) => end(e, true));
    cv.addEventListener('pointercancel', (e) => end(e, false));
    cv.addEventListener('pointerleave', () => { if (this.hover) { this.hover = null; this.draw(); } });
  }

  draw() {
    const { ctx, canvas: cv, solid } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    if (!solid) return;
    const dpr = cv.width / Math.max(1, cv.clientWidth), V = this.view(), VM = mul3(V, this.model), U = this.unit;
    // an axis: only what sticks out of the solid is drawn, from where it leaves the surface
    const stick = this.stick && { d: apply3(V, this.stick.d), colour: this.stick.colour || INK, out: { 1: this.reach(this.stick.d), [-1]: this.reach(scale(this.stick.d, -1)) } };
    const stub = (sgn) => {
      const a = this.px(project(scale(stick.d, sgn * stick.out[sgn]))), b = this.px(project(scale(stick.d, sgn * 1.18)));
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
      ctx.strokeStyle = stick.colour; ctx.lineWidth = 2.2 * dpr; ctx.lineCap = 'round'; ctx.stroke();
    };
    if (stick) stub(stick.d[2] > 0 ? -1 : 1);                 // the far end of the axis, behind the solid

    const lay = layout(solid, VM).filter((f) => f.seen).sort((a, b) => a.depth - b.depth);
    ctx.lineJoin = 'round';
    for (const f of lay) {
      ctx.beginPath();
      f.path.forEach((p, k) => { const s = this.px(p); if (k) ctx.lineTo(s[0], s[1]); else ctx.moveTo(s[0], s[1]); });
      ctx.closePath();
      ctx.fillStyle = shade(this.fill(f.i), brightness(f.n));
      ctx.fill();
      ctx.strokeStyle = this.seam.colour;
      ctx.lineWidth = this.seam.width * dpr;
      ctx.stroke();
    }
    if (this.digit) for (const f of lay) {
      const d = this.digit(f.i);
      if (!d) continue;
      const h = solid.rooms[f.i] * 0.95 * U / 100, o = this.px(f.frame.o);
      ctx.setTransform(f.frame.right[0] * h, -f.frame.right[1] * h, -f.frame.up[0] * h, f.frame.up[1] * h, o[0], o[1]);
      ctx.font = '700 100px system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = d.ink;
      ctx.fillText(d.text, 0, 6);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    for (const d of this.dots) {
      const q = apply3(VM, d.at), n = apply3(VM, solid.centres[d.face]);
      if (!turnedToEye(q, n)) continue;
      const s = this.px(project(q)), r = (d.r || 4.2) * dpr;
      ctx.beginPath(); ctx.arc(s[0], s[1], r, 0, 2 * Math.PI);
      ctx.fillStyle = d.colour; ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.3 * dpr; ctx.stroke();
      if (d.ring) { ctx.beginPath(); ctx.arc(s[0], s[1], r + 3.5 * dpr, 0, 2 * Math.PI); ctx.strokeStyle = INK; ctx.lineWidth = 1.6 * dpr; ctx.stroke(); }
    }
    if (stick) stub(stick.d[2] > 0 ? 1 : -1);                 // the near end, in front

    // marks at the poles
    const sight = new Map(this.polesInSight().map((s) => [s.pole, s]));
    const drawMark = (m) => {
      const s = sight.get(m.pole);
      if (!s) return;
      const big = m.style !== 'on' && m.style !== 'off', look = SHAPES[m.style] || { fill: m.style, edge: '#ffffff' };
      const r = Math.max(5.2, Math.min(8.5, U / dpr * 0.05)) * (big ? 1.3 : 1) * dpr, x = s.x * dpr, y = s.y * dpr;
      // turned the way the surface runs there
      const q = apply3(V, m.pole.pos), q2 = apply3(V, [m.pole.pos[0] + 0.05 * m.pole.along[0], m.pole.pos[1] + 0.05 * m.pole.along[1], m.pole.pos[2] + 0.05 * m.pole.along[2]]);
      const p1 = this.px(project(q)), p2 = this.px(project(q2)), turn = Math.atan2(p2[1] - p1[1], p2[0] - p1[0]);
      ctx.beginPath();
      if (m.order === 2) ctx.ellipse(x, y, r * 1.28, r * 0.6, turn, 0, 2 * Math.PI);
      else for (let k = 0; k < m.order; k++) { const t = turn + 2 * Math.PI * k / m.order, X = x + r * 1.12 * Math.cos(t), Y = y + r * 1.12 * Math.sin(t); if (k) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); }
      ctx.closePath();
      ctx.fillStyle = look.fill; ctx.fill();
      ctx.strokeStyle = look.edge; ctx.lineWidth = (m.style === 'off' ? 1.1 : 1.5) * dpr; ctx.stroke();
      // its letters, each in its own colour, side by side on the outer side of the mark
      if (m.letters && m.letters.length) {
        ctx.font = `700 ${15 * dpr}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const step = 12 * dpr, side = x - cv.width / 2 >= 0 ? 1 : -1, ly = y - r * 1.9;
        const first = x + side * r * 2.3 - (side < 0 ? (m.letters.length - 1) * step : 0);
        m.letters.forEach(([text, colour], k) => {
          const lx = first + k * step;
          ctx.lineWidth = 4 * dpr; ctx.strokeStyle = '#ffffff'; ctx.strokeText(text, lx, ly);
          ctx.fillStyle = colour; ctx.fillText(text, lx, ly);
        });
      }
    };
    for (const m of this.marks) if (m.style === 'off') drawMark(m);
    for (const m of this.marks) if (m.style === 'on') drawMark(m);
    for (const m of this.marks) if (m.style !== 'on' && m.style !== 'off') drawMark(m);
    if (this.hover && !this.marks.length) drawMark({ pole: this.hover, order: this.hover.order, style: 'on' });
  }
}
