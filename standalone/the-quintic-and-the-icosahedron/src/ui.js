// ui.js — small things every picture on the page uses: the five paints, a clock for motions, numbered discs.

// Five paints, also the five roots. Colour is never alone: every disc and every face carries its number.
// (Okabe and Ito's set, three of them darkened until a white digit reads on them.)
export const PAINTS = [
  { fill: '#0072b2', ink: '#ffffff', name: 'blue' },
  { fill: '#e69f00', ink: '#1a1a1f', name: 'orange' },
  { fill: '#00875f', ink: '#ffffff', name: 'green' },
  { fill: '#cc79a7', ink: '#1a1a1f', name: 'pink' },
  { fill: '#c4490a', ink: '#ffffff', name: 'red' },
];
export const INK = '#1a1a1f', MUTED = '#6b6b73', HAIR = '#d9d9df', ACCENT = '#0f766e', CARD = '#f7f7f8';
// the three marks of a witness: this turn, then that one, make this third
export const WITNESS = { a: '#0f766e', b: '#b45309', c: '#7c3aed' };

export const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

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

// a numbered disc in paint i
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

// a set of buttons of which one is pressed
export function tabs(box, onPick) {
  const buttons = [...box.querySelectorAll('button[data-tab]')];
  const pick = (name, tell = true) => {
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.tab === name));
    if (tell) onPick(name);
  };
  for (const b of buttons) b.addEventListener('click', () => pick(b.dataset.tab));
  return pick;
}
