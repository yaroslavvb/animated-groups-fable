// inpage.js — measurements made INSIDE the dev page (evaluated there by the check scripts): no picture leaves the page.
// window.__chk = { align(), sync(frames...), composite() }
(() => {
  const W = window;
  /** The overlay's pixels (device px) in a window about (x, y) of the wrap: { get(i, j) -> [r, g, b, a] }. */
  function overlayWindow(x, y, rad) {
    const glue = W.__pat.glue, kind = glue.kind, x0 = Math.floor(x) - rad, y0 = Math.floor(y) - rad, side = 2 * rad + 1;
    let data = null;
    if (kind === 'H') {
      const cv = document.querySelector('#pat-wrap canvas.pat-gl'), gl = cv.getContext('webgl2');
      const dpr = glue.frame.dpr, gx = Math.round(parseFloat(cv.style.left) * dpr), gy = Math.round(parseFloat(cv.style.top) * dpr);
      const buf = new Uint8Array(side * side * 4);
      gl.readPixels(x0 - gx, cv.height - 1 - (y0 - gy) - (side - 1), side, side, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      data = { get: (i, j) => { const k = ((side - 1 - (j - y0)) * side + (i - x0)) * 4; return [buf[k], buf[k + 1], buf[k + 2], buf[k + 3]]; } };
    } else {
      const cv = document.getElementById('pattern'), img = cv.getContext('2d').getImageData(x0, y0, side, side).data;
      data = { get: (i, j) => { const k = ((j - y0) * side + (i - x0)) * 4; return [img[k], img[k + 1], img[k + 2], img[k + 3]]; } };
    }
    return { ...data, x0, y0, side };
  }
  /** The mark's centre: the alpha-weighted centroid of the overlay's pixels within rad of (x, y) (device px, pixel centres at i + 0.5). */
  function markCentre(x, y, rad) {
    const o = overlayWindow(x, y, rad);
    let s = 0, sx = 0, sy = 0;
    for (let j = o.y0; j < o.y0 + o.side; j++) for (let i = o.x0; i < o.x0 + o.side; i++) {
      if (Math.hypot(i + 0.5 - x, j + 0.5 - y) > rad) continue;
      const a = o.get(i, j)[3] / 255;
      s += a; sx += a * (i + 0.5); sy += a * (j + 0.5);
    }
    return s > 0 ? { x: sx / s, y: sy / s, mass: s } : null;
  }
  /** The field's rotation centre near (x, y) from its raw values: the c minimising |F(c + v) - F(c + rot(2 pi / n) v)|^2. */
  function rosetteCentre(F, Wd, Hd, x, y, n, r0 = 3, r1 = 10) {
    const at = (px, py) => {            // bilinear, px, py continuous device coordinates (pixel centres at i + 0.5)
      const u = px - 0.5, v = py - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
      const g = (ii, jj) => { const k = 4 * ((Hd - 1 - jj) * Wd + ii); return [F[k], F[k + 1]]; };
      const p00 = g(i, j), p10 = g(i + 1, j), p01 = g(i, j + 1), p11 = g(i + 1, j + 1);
      return [0, 1].map((c) => (1 - a) * (1 - b) * p00[c] + a * (1 - b) * p10[c] + (1 - a) * b * p01[c] + a * b * p11[c]);
    };
    const th = (2 * Math.PI) / n, ct = Math.cos(th), st = Math.sin(th), samples = [];
    for (let r = r0; r <= r1; r += 1) for (let k = 0; k < 24; k++) { const t = (2 * Math.PI * k) / 24; samples.push([r * Math.cos(t), r * Math.sin(t)]); }
    const cost = (cx, cy) => {
      let s = 0;
      for (const [vx, vy] of samples) {
        // screen y is down: a turn of the plane by th is a turn of the screen by -th; the symmetry holds either way
        const A = at(cx + vx, cy + vy), B = at(cx + ct * vx + st * vy, cy - st * vx + ct * vy);
        s += (A[0] - B[0]) ** 2 + (A[1] - B[1]) ** 2;
      }
      return s;
    };
    let best = { x, y, c: cost(x, y) };
    for (const [span, step] of [[3, 0.25], [0.3, 0.025], [0.03, 0.0025]]) {
      const cx0 = best.x, cy0 = best.y;
      for (let dx = -span; dx <= span + 1e-9; dx += step) for (let dy = -span; dy <= span + 1e-9; dy += step) {
        const c = cost(cx0 + dx, cy0 + dy);
        if (c < best.c) best = { x: cx0 + dx, y: cy0 + dy, c };
      }
    }
    return best;
  }

  /** The field's rotation centre near (x, y) from the DISPLAYED field canvas's colours (read back in this task). */
  function rosetteFromColours(x, y, n) {
    const glue = W.__pat.glue, fc = glue.fieldCanvas, gl = fc.getContext('webgl2'), rad = 14, side = 2 * rad + 1;
    const x0 = Math.floor(x) - rad, y0 = Math.floor(y) - rad, buf = new Uint8Array(side * side * 4);
    gl.readPixels(x0, fc.height - 1 - y0 - (side - 1), side, side, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    const px = (i, j) => { const k = ((side - 1 - (j - y0)) * side + (i - x0)) * 4; return [buf[k], buf[k + 1], buf[k + 2]]; };
    const at = (qx, qy) => {
      const u = qx - 0.5, v = qy - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
      const p00 = px(i, j), p10 = px(i + 1, j), p01 = px(i, j + 1), p11 = px(i + 1, j + 1);
      return [0, 1, 2].map((c) => (1 - a) * (1 - b) * p00[c] + a * (1 - b) * p10[c] + (1 - a) * b * p01[c] + a * b * p11[c]);
    };
    const th = (2 * Math.PI) / n, ct = Math.cos(th), st = Math.sin(th), samples = [];
    for (let r = 3; r <= 9; r += 2) for (let k = 0; k < 16; k++) { const t = (2 * Math.PI * k) / 16; samples.push([r * Math.cos(t), r * Math.sin(t)]); }
    const cost = (cx, cy) => { let s = 0; for (const [vx, vy] of samples) { const A = at(cx + vx, cy + vy), B = at(cx + ct * vx + st * vy, cy - st * vx + ct * vy); s += (A[0] - B[0]) ** 2 + (A[1] - B[1]) ** 2 + (A[2] - B[2]) ** 2; } return s; };
    let best = { x, y, c: cost(x, y) };
    for (const [span, step] of [[2, 0.5], [0.5, 0.05], [0.05, 0.005]]) {
      const cx0 = best.x, cy0 = best.y;
      for (let dx = -span; dx <= span + 1e-9; dx += step) for (let dy = -span; dy <= span + 1e-9; dy += step) { const c = cost(cx0 + dx, cy0 + dy); if (c < best.c) best = { x: cx0 + dx, y: cy0 + dy, c }; }
    }
    return best;
  }
  /** Per drawn frame (afterFrame: the field and the overlay are both on their canvases): mark vs rosette at each probe. */
  const sync = { on: false, rows: [], shots: [], keep: 0, crop: 40, f: 0 };
  function onFrame() {
    if (!sync.on) return;
    const glue = W.__pat.glue, probe = glue.probe(), fr = glue.frame;
    const row = { i: sync.f++, t: performance.now(), source: fr.source, moving: fr.moving, marks: [] };
    for (const p of probe) {
      if (!(p.x > 20 && p.y > 20 && p.x < glue.fieldCanvas.width - 20 && p.y < glue.fieldCanvas.height - 20)) continue;
      const mk = markCentre(p.x, p.y, 12);
      if (!mk || mk.mass < 3) continue;
      const ro = rosetteFromColours(p.x, p.y, p.n);
      row.marks.push({ f: p.f, n: p.n, probe: [p.x, p.y], mark: [mk.x, mk.y], rosette: [ro.x, ro.y], d: Math.hypot(mk.x - ro.x, mk.y - ro.y) });
    }
    row.worst = row.marks.length ? Math.max(...row.marks.map((m) => m.d)) : null;
    sync.rows.push(row);
    if (sync.shots.length < sync.keep && probe[0]) {
      const comp = W.__chk.composite(), c = sync.crop, p = probe.find((q) => q.f === sync.focus) || probe[0], out = document.createElement('canvas');
      out.width = 2 * c; out.height = 2 * c;
      out.getContext('2d').drawImage(comp.canvas, Math.round(p.x) - c, Math.round(p.y) - c, 2 * c, 2 * c, 0, 0, 2 * c, 2 * c);
      sync.shots.push({ i: row.i, url: out.toDataURL('image/png'), at: [p.x, p.y], f: p.f });
    }
  }

  W.__chk = Object.assign(W.__chk || {}, {
    /** For each cone point's copy nearest the middle: the probe (the pane's projection), the drawn mark's centre and the field's rotation centre, device px. */
    align({ rad = 12 } = {}) {
      const glue = W.__pat.glue, probe = glue.probe(), cam = glue.camera, fc = glue.fieldCanvas;
      const F = glue.layer.readField(glue.fd, glue.look, cam);
      return probe.map((p) => {
        const mk = markCentre(p.x, p.y, rad), ro = rosetteCentre(F, fc.width, fc.height, p.x, p.y, p.n);
        return { f: p.f, n: p.n, probe: [p.x, p.y], mark: mk && [mk.x, mk.y], markMass: mk && mk.mass, rosette: [ro.x, ro.y], rosetteCost: ro.c,
          markToRosette: mk ? Math.hypot(mk.x - ro.x, mk.y - ro.y) : null, probeToRosette: Math.hypot(p.x - ro.x, p.y - ro.y), probeToMark: mk ? Math.hypot(mk.x - p.x, mk.y - p.y) : null };
      });
    },
    markCentre, rosetteCentre, overlayWindow,
    /** Field canvas + overlay(s) composited into one 2D canvas now (this task): ImageData, device px. */
    composite() {
      const glue = W.__pat.glue, fc = glue.fieldCanvas, Wd = fc.width, Hd = fc.height, c = document.createElement('canvas');
      c.width = Wd; c.height = Hd;
      const x = c.getContext('2d', { willReadFrequently: true });
      x.fillStyle = '#fff'; x.fillRect(0, 0, Wd, Hd);
      x.drawImage(fc, 0, 0);
      const gl = document.querySelector('#pat-wrap canvas.pat-gl'), dpr = glue.frame.dpr;
      if (gl && gl.style.display !== 'none') x.drawImage(gl, Math.round(parseFloat(gl.style.left) * dpr), Math.round(parseFloat(gl.style.top) * dpr), gl.width, gl.height);
      const pat = document.getElementById('pattern');
      if (pat.style.opacity !== '0' && pat.width > 1) x.drawImage(pat, 0, 0, Wd, Hd);
      return { canvas: c, data: x.getImageData(0, 0, Wd, Hd) };
    },
  });
  W.__chk.rosetteFromColours = rosetteFromColours;
  W.__chk.startSync = ({ keep = 6, crop = 40, focus = 0 } = {}) => { Object.assign(sync, { on: true, rows: [], shots: [], keep, crop, f: 0, focus }); W.__pat.onAfterFrame(onFrame); return true; };
  W.__chk.stopSync = () => { sync.on = false; W.__pat.onAfterFrame(null); return { rows: sync.rows, shots: sync.shots }; };
  const kept = {};
  /** Keep the composited pane (field + overlay) under a name; compare the pane now with a kept one. */
  W.__chk.keep = (name) => { kept[name] = W.__chk.composite().data.data.slice(); return true; };
  W.__chk.compare = (name) => {
    const a = kept[name], b = W.__chk.composite().data.data;
    let changed = 0, max = 0, sum = 0, over8 = 0;
    for (let i = 0; i < a.length; i += 4) {
      const m = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]), Math.abs(a[i + 3] - b[i + 3]));
      if (m) changed++; if (m > max) max = m; if (m > 8) over8++; sum += m;
    }
    const n = a.length / 4;
    return { changed, max, mean: sum / n, over8: over8 / n, n };
  };
  W.__chk.legendText = () => Array.from(document.querySelectorAll('.kf-legend svg')).map((x) => x.outerHTML).join('|') + Array.from(document.querySelectorAll('.kf-legend span span')).map((x) => x.textContent).join(',');
})();
