// ui.js — small things every picture on the page uses: the five paints, the colours of the theme, a clock for
// motions, numbered discs, a canvas kept sharp, a handle that can be dragged.

// Five paints for the five roots (and the five octahedra). Colour is never alone: every disc carries its number.
// (Okabe and Ito's set, three of them darkened until a white digit reads on them.)
export const PAINTS = [
  { fill: '#0072b2', ink: '#ffffff', name: 'blue' },
  { fill: '#e69f00', ink: '#1a1a1f', name: 'orange' },
  { fill: '#00875f', ink: '#ffffff', name: 'green' },
  { fill: '#cc79a7', ink: '#1a1a1f', name: 'pink' },
  { fill: '#c4490a', ink: '#ffffff', name: 'red' },
];

// the colours of the page as they are now (light or dark), read from the style sheet
let cached = null;
export function theme() {
  if (cached) return cached;
  const s = getComputedStyle(document.documentElement), g = (n) => s.getPropertyValue(n).trim();
  cached = {
    ink: g('--ink'), muted: g('--muted'), hair: g('--hairline'), card: g('--card'), ground: g('--ground'),
    accent: g('--accent'), soft: g('--accent-soft'), warn: g('--warn'), line: g('--line'), violet: g('--violet'),
    dark: g('--is-dark') === '1',
  };
  return cached;
}
const themeListeners = [];
export function onTheme(fn) { themeListeners.push(fn); }
if (typeof window !== 'undefined' && window.matchMedia) {
  const mq = window.matchMedia('(prefers-color-scheme: dark)'), fire = () => { cached = null; themeListeners.forEach((fn) => fn()); };
  if (mq.addEventListener) mq.addEventListener('change', fire); else if (mq.addListener) mq.addListener(fire);
}

export const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// run onFrame(t) with t from 0 to 1 over ms milliseconds, then onDone; returns a function that stops it
export function animate(ms, onFrame, onDone) {
  let raf = 0, t0 = 0, stopped = false;
  const tick = (now) => {
    if (stopped) return;
    if (!t0) t0 = now;
    const t = ms <= 0 ? 1 : Math.min(1, (now - t0) / ms);
    onFrame(t);
    if (t < 1) raf = requestAnimationFrame(tick);
    else if (onDone) onDone();
  };
  raf = requestAnimationFrame(tick);
  return () => { stopped = true; cancelAnimationFrame(raf); };
}

export function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const k of kids) e.append(k);
  return e;
}

// a numbered disc in paint i, as an element
export function disc(i) {
  const d = el('span', { class: 'disc', text: String(i + 1) });
  d.style.background = PAINTS[i].fill;
  d.style.color = PAINTS[i].ink;
  return d;
}

// a row of n places; show(shuffle) puts in each place the disc of the thing that sits there now
export function placesRow(box, n) {
  box.textContent = '';
  const cells = Array.from({ length: n }, (_x, j) => {
    const c = el('span', { class: 'place' }, el('span', { class: 'place-n', text: String(j + 1) }));
    box.append(c);
    return c;
  });
  return {
    show(shuffle, dim = false) {
      box.classList.toggle('is-dim', dim);
      shuffle.forEach((place, item) => {
        const c = cells[place], old = c.querySelector('.disc');
        if (old && old.textContent === String(item + 1)) return;
        if (old) old.remove();
        c.prepend(disc(item));
      });
    },
  };
}

// a canvas kept as sharp as the screen; calls draw() when its size changes
export function sharp(canvas, draw) {
  const fit = () => {
    const dpr = Math.min(3, window.devicePixelRatio || 1), w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    draw();
  };
  if (typeof ResizeObserver === 'function') new ResizeObserver(fit).observe(canvas);
  else window.addEventListener('resize', fit);
  fit();
  return fit;
}

// the 2D context of a canvas, scaled so that one unit is one CSS pixel, and wiped
export function begin(canvas) {
  const ctx = canvas.getContext('2d'), k = canvas.width / (canvas.clientWidth || 1);
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
  return ctx;
}

// ---------- marks on a canvas (units: CSS pixels) ----------
export function discAt(ctx, x, y, i, r = 11, alpha = 1) {
  const t = theme();
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.fillStyle = PAINTS[i].fill; ctx.fill();
  ctx.lineWidth = 1.5; ctx.strokeStyle = t.ground; ctx.stroke();
  ctx.fillStyle = PAINTS[i].ink;
  ctx.font = `700 ${Math.round(r * 1.25)}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(i + 1), x, y + r * 0.06);
  ctx.restore();
}
// words on a picture: no box, a halo in the colour of the ground keeps them readable
export function words(ctx, s, x, y, { color, size = 13, weight = 600, align = 'center', base = 'middle', italic = false, halo = true } = {}) {
  const t = theme();
  ctx.save();
  ctx.font = `${italic ? 'italic ' : ''}${weight} ${size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = base;
  if (halo) { ctx.lineWidth = 3.5; ctx.lineJoin = 'round'; ctx.strokeStyle = typeof halo === 'string' ? halo : t.ground; ctx.strokeText(s, x, y); }
  ctx.fillStyle = color || t.ink;
  ctx.fillText(s, x, y);
  ctx.restore();
}
export function crossAt(ctx, x, y, s, color, width = 2.2) {
  ctx.save();
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x - s, y - s); ctx.lineTo(x + s, y + s); ctx.moveTo(x - s, y + s); ctx.lineTo(x + s, y - s); ctx.stroke();
  ctx.restore();
}

// the three marks of the icosahedron: a corner is a dot, a face middle a triangle, an edge middle a diamond
export function markAt(ctx, kind, x, y, s = 3.4, alpha = 1) {
  const t = theme();
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  if (kind === 'corner') { ctx.arc(x, y, s, 0, 2 * Math.PI); ctx.fillStyle = t.ink; }
  else if (kind === 'face') { const k = s * 1.3; ctx.moveTo(x, y - k); ctx.lineTo(x + k * 0.92, y + k * 0.6); ctx.lineTo(x - k * 0.92, y + k * 0.6); ctx.closePath(); ctx.fillStyle = t.accent; }
  else { const k = s * 1.3; ctx.moveTo(x, y - k); ctx.lineTo(x + k, y); ctx.lineTo(x, y + k); ctx.lineTo(x - k, y); ctx.closePath(); ctx.fillStyle = t.warn; }
  ctx.fill();
  ctx.lineWidth = 1; ctx.strokeStyle = t.ground; ctx.stroke();
  ctx.restore();
}

// ---------- a handle (a round button laid over a picture) that can be dragged ----------
// place(x, y): put the handle at a point of the pane, in CSS pixels
// onMove(x, y, how): the finger is at (x, y) of the pane; how = 'drag' or 'key'
export function draggable(handle, pane, { onGrab, onMove, onDrop }) {
  let held = false, grabDx = 0, grabDy = 0;
  const at = (e) => { const r = pane.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  handle.addEventListener('pointerdown', (e) => {
    if (e.button != null && e.button > 0) return;
    e.preventDefault();
    held = true;
    const [x, y] = at(e), hx = parseFloat(handle.style.left) || 0, hy = parseFloat(handle.style.top) || 0;
    grabDx = hx - x; grabDy = hy - y;
    try { handle.setPointerCapture(e.pointerId); } catch (_err) { /* an old browser */ }
    handle.classList.add('is-held');
    if (onGrab) onGrab();
  });
  handle.addEventListener('pointermove', (e) => {
    if (!held) return;
    e.preventDefault();
    const [x, y] = at(e);
    onMove(x + grabDx, y + grabDy, 'drag');
  });
  const drop = () => { if (!held) return; held = false; handle.classList.remove('is-held'); if (onDrop) onDrop(); };
  handle.addEventListener('pointerup', drop);
  handle.addEventListener('pointercancel', drop);
  handle.addEventListener('lostpointercapture', drop);
  handle.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 12 : 4, d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    if (onGrab) onGrab();
    onMove((parseFloat(handle.style.left) || 0) + d[0], (parseFloat(handle.style.top) || 0) + d[1], 'key');
    if (onDrop) onDrop();
  });
  return { place(x, y) { handle.style.left = x + 'px'; handle.style.top = y + 'px'; }, get held() { return held; } };
}

// a piece of text that stays on one line: a cycle such as (1 4 3 5 2), a complex number, a name with its value
export function nw(...parts) { const s = document.createElement('span'); s.className = 'nw'; s.append(...parts); return s; }
// the same, with a gap after it: for two values side by side that may also sit one under the other
export function nwGap(...parts) { const s = nw(...parts); s.classList.add('gap'); return s; }

// a complex number as text
export function cx(z, digits = 3) {
  const f = (v) => Math.abs(v).toFixed(digits), tiny = 0.5 * Math.pow(10, -digits);
  if (!Number.isFinite(z[0]) || !Number.isFinite(z[1])) return '∞';
  const re = (z[0] < 0 && Math.abs(z[0]) >= tiny ? '−' : '') + f(z[0]);
  return `${re} ${z[1] < 0 && Math.abs(z[1]) >= tiny ? '−' : '+'} ${f(z[1])}i`;
}
// a number with a given count of significant digits, in plain or power-of-ten form
export function sig(v, n = 4) {
  if (!Number.isFinite(v)) return '∞';
  if (v === 0) return '0';
  const a = Math.abs(v), sgn = v < 0 ? '−' : '';
  if (a >= 1e-3 && a < 1e5) return sgn + Number(a.toPrecision(n)).toString();
  const e = Math.floor(Math.log10(a)), m = a / Math.pow(10, e);
  return `${sgn}${m.toFixed(Math.max(0, n - 1))}·10^${String(e).replace('-', '−')}^`;
}
// text in which 10^−4^ stands for a power: as nodes, the exponent raised
export function withPowers(text) {
  const out = [];
  String(text).split('^').forEach((part, k) => { if (!part) return; if (k % 2) { const s = document.createElement('sup'); s.textContent = part; out.push(s); } else out.push(part); });
  return out;
}
// a complex number to n significant digits; a part smaller than 10^-12 of the whole is rounding noise and is left out
export function cxSig(z, n = 4) {
  if (!Number.isFinite(z[0]) || !Number.isFinite(z[1])) return '∞';
  const size = Math.hypot(z[0], z[1]), re = Math.abs(z[0]) > 1e-12 * size, im = Math.abs(z[1]) > 1e-12 * size;
  if (!re && !im) return '0';
  if (!im) return sig(z[0], n);
  if (!re) return `${sig(z[1], n)}i`;
  return `${sig(z[0], n)} ${z[1] < 0 ? '−' : '+'} ${sig(Math.abs(z[1]), n)}i`;
}
