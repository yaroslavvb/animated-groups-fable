// panel.js — the kernel panel of PQRS kernel fields (#kf-panel): the look of the field, and the partition lines.
// DOM only: it knows nothing of the field. The page hands it a look and is told what the reader chose.
//
//   const panel = createPanel(host, { look, onLook(look, { dragging }), lines, onLines(on), symbols });
//   panel.set(look)       show a look (an address, a preset, the reset): nothing is sent back
//   panel.get()           the look shown, whole (params.js normalizeLook)
//   panel.setLines(on)    show the box "Partition lines" ticked or not: nothing is sent back
//   panel.destroy()       empties the host
//
// What it builds in `host` (ids and data attributes are the page's fixed interface):
//   a head: "Kernel" and a small reset #kf-reset (back to DEFAULT_LOOK: the opening look, Pinwheels)
//   the four looks of LOOK_PRESETS as chips button[data-look], pressed while the look is exactly that one
//   Style: three segmented buttons button[data-style] (STYLES)
//   Palette: small swatch buttons button[data-palette] of the current style (PALETTES[style]: its paper and its inks),
//            and the name of the palette shown
//   four sliders input[data-k="alpha|omega|beta|mu"] (KERNEL: range, step, name), each with its TeX symbol and number
//   the box "Partition lines" input#kf-lines (OFF by default; the page draws the seals when it is ticked)
// `symbols` = { alpha: Node, … }: the four symbols typeset at build time (the template's hidden #kf-syms); they are
// moved into the sliders' names. Without them an italic Greek letter stands in.
//
// A slider sends { dragging: true } on every input and { dragging: false } on its change (the end of a drag, a key);
// every other control sends { dragging: false }. Two additions to the fixed interface createPanel(host, { look,
// onLook }) -> { set, get, destroy }: the options lines, onLines, symbols and the method setLines.

import { KERNEL_KEYS, KERNEL, STYLES, PALETTES, LOOK_PRESETS, DEFAULT_LOOK, normalizeLook } from './kf/params.js';

const GREEK = { alpha: 'α', omega: 'ω', beta: 'β', mu: 'μ' };

/** A kernel number as the panel writes it: two decimals, a true minus, never "-0.00". */
export function kernelText(v) {
  const t = Number(Number(v).toFixed(2));
  return (t < 0 ? '−' : '') + Math.abs(t).toFixed(2);
}

/** Two looks are the same look: style, palette, and the four numbers to 1e-9. */
export function sameLook(a, b) {
  if (!a || !b || a.style !== b.style || a.palette !== b.palette) return false;
  return KERNEL_KEYS.every((k) => Math.abs(Number(a[k]) - Number(b[k])) <= 1e-9);
}

/** The key of the preset whose look this is, or null. */
export function presetOf(look) {
  const L = normalizeLook(look);
  const p = LOOK_PRESETS.find((q) => sameLook(L, normalizeLook(q.look)));
  return p ? p.key : null;
}

export function createPanel(host, opts = {}) {
  const onLook = typeof opts.onLook === 'function' ? opts.onLook : () => {};
  const onLines = typeof opts.onLines === 'function' ? opts.onLines : () => {};
  const symbols = opts.symbols || {};
  const doc = host.ownerDocument;
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  let look = normalizeLook(opts.look || DEFAULT_LOOK);
  let lines = !!opts.lines;

  // ---- the head: the title and the reset ----
  const head = el('div', 'pane-head kf-head');
  const title = el('span', 'pane-title', 'Kernel');
  const sub = el('span', 'pane-sub', 'the field’s look');
  const reset = el('button', 'btn-quiet pane-reset kf-reset');
  reset.type = 'button';
  reset.id = 'kf-reset';
  reset.setAttribute('aria-label', 'Reset the look to the opening one, Pinwheels');
  reset.setAttribute('title', 'Reset the look');
  // the same mark as the Surface pane's reset (an arrow round), drawn by the page's CSS-free SVG
  if (typeof doc.createElementNS === 'function') {
    const NS = 'http://www.w3.org/2000/svg', svg = doc.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of ['M4 12a8 8 0 1 0 2.3-5.6L4 8.7', 'M4 4v4.7h4.7']) { const p = doc.createElementNS(NS, 'path'); p.setAttribute('d', d); svg.appendChild(p); }
    reset.appendChild(svg);
  } else reset.textContent = '↺';
  head.append(title, sub, reset);

  // ---- the four looks ----
  const looks = el('div', 'kf-looks');
  looks.setAttribute('role', 'group');
  looks.setAttribute('aria-label', 'Looks');
  const lookBtns = LOOK_PRESETS.map((p) => {
    const b = el('button', 'chip kf-look', p.label);
    b.type = 'button';
    b.dataset.look = p.key;
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => choose(normalizeLook(p.look)));
    looks.appendChild(b);
    return b;
  });

  // ---- Style: three segmented buttons ----
  const styleRow = el('div', 'kf-row');
  const styleName = el('span', 'kf-rlabel', 'Style');
  const seg = el('div', 'kf-seg');
  seg.setAttribute('role', 'group');
  seg.setAttribute('aria-label', 'Style');
  const styleBtns = STYLES.map((s) => {
    const b = el('button', 'kf-segbtn', s.label);
    b.type = 'button';
    b.dataset.style = s.key;
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => { if (look.style !== s.key) choose(normalizeLook({ ...look, style: s.key })); });
    seg.appendChild(b);
    return b;
  });
  styleRow.append(styleName, seg);

  // ---- Palette: the current style's swatches (rebuilt when the style changes) ----
  const palRow = el('div', 'kf-row');
  const palName = el('span', 'kf-rlabel', 'Palette');
  const palBox = el('div', 'kf-palbox');
  const pals = el('div', 'kf-pals');
  pals.setAttribute('role', 'group');
  pals.setAttribute('aria-label', 'Palette');
  const palNow = el('span', 'kf-pal-now', '');
  palNow.setAttribute('aria-hidden', 'true');
  palBox.append(pals, palNow);
  palRow.append(palName, palBox);
  let palBtns = [], palStyle = null;
  function buildPalettes() {
    palStyle = look.style;
    palBtns = (PALETTES[look.style] || []).map((p) => {
      const b = el('button', 'kf-pal');
      b.type = 'button';
      b.dataset.palette = p.key;
      b.setAttribute('aria-pressed', 'false');
      b.setAttribute('aria-label', `Palette ${p.label}`);
      b.setAttribute('title', p.help ? `${p.label}: ${p.help}` : p.label);
      const sw = el('i', 'kf-sw');
      sw.setAttribute('aria-hidden', 'true');
      sw.style.background = p.paper;
      for (const ink of p.inks) { const dot = el('b'); dot.style.background = ink; sw.appendChild(dot); }
      b.appendChild(sw);
      b.addEventListener('click', () => { if (look.palette !== p.key) choose(normalizeLook({ ...look, palette: p.key })); });
      return b;
    });
    pals.replaceChildren(...palBtns);
  }

  // ---- the four sliders ----
  const sliders = {};
  const sliderBox = el('div', 'kf-sliders');
  for (const k of KERNEL_KEYS) {
    const K = KERNEL[k];
    const row = el('label', 'kf-srow');
    row.setAttribute('title', K.help || '');
    const name = el('span', 'kf-slabel');
    const sym = symbols[k] || el('i', 'kf-greek', GREEK[k] || k);
    if (sym.classList && typeof sym.classList.add === 'function') sym.classList.add('kf-sym');
    name.append(el('span', 'kf-sname', K.label), sym);
    const wrap = el('span', 'kf-swrap');
    const input = el('input');
    input.type = 'range';
    input.min = String(K.min);
    input.max = String(K.max);
    input.step = String(K.step);
    input.dataset.k = k;
    input.setAttribute('aria-label', `${K.label} ${k}`);
    wrap.appendChild(input);
    const out = el('output', 'kf-sval');
    row.append(name, wrap, out);
    sliderBox.appendChild(row);
    sliders[k] = { input, out };
    input.addEventListener('input', () => slide(k, input.value, true));
    input.addEventListener('change', () => slide(k, input.value, false));
  }

  // ---- the partition lines ----
  const linesRow = el('label', 'pq-check kf-check');
  linesRow.setAttribute('for', 'kf-lines');
  linesRow.title = 'The three partitions: their seals in the Pattern pane, their loops on the solid';
  const linesBox = el('input');
  linesBox.type = 'checkbox';
  linesBox.id = 'kf-lines';
  linesRow.append(linesBox, el('span', '', 'Partition lines'));
  linesBox.addEventListener('change', () => { lines = !!linesBox.checked; onLines(lines); });

  host.append(head, looks, styleRow, palRow, sliderBox, linesRow);

  // ---- what the reader did ----
  function choose(next) {
    if (sameLook(next, look)) { show(); return; }          // nothing changes: nothing is sent (the page redraws nothing)
    look = next;
    show();
    onLook({ ...look }, { dragging: false });
  }
  function slide(k, raw, dragging) {
    const v = parseFloat(raw);
    if (!Number.isFinite(v)) return;
    const next = normalizeLook({ ...look, [k]: v });
    const moved = !sameLook(next, look);
    look = next;
    show({ skip: k });
    if (moved || !dragging) onLook({ ...look }, { dragging });
  }
  reset.addEventListener('click', () => choose(normalizeLook(DEFAULT_LOOK)));

  // ---- what is shown: every control written only where it differs ----
  function setAttr(e, name, value) { if (e.getAttribute(name) !== value) e.setAttribute(name, value); }
  function show({ skip = null } = {}) {
    if (palStyle !== look.style) buildPalettes();
    const pre = presetOf(look);
    lookBtns.forEach((b, i) => setAttr(b, 'aria-pressed', String(LOOK_PRESETS[i].key === pre)));
    styleBtns.forEach((b, i) => setAttr(b, 'aria-pressed', String(STYLES[i].key === look.style)));
    palBtns.forEach((b) => setAttr(b, 'aria-pressed', String(b.dataset.palette === look.palette)));
    const pal = (PALETTES[look.style] || []).find((p) => p.key === look.palette);
    if (palNow.textContent !== (pal ? pal.label : '')) palNow.textContent = pal ? pal.label : '';
    for (const k of KERNEL_KEYS) {
      const { input, out } = sliders[k], text = kernelText(look[k]);
      // the slider being dragged keeps its own value (it may lie between two of the numbers the text shows)
      if (k !== skip && !(Math.abs(parseFloat(input.value) - look[k]) <= 1e-12)) input.value = String(look[k]);
      if (out.textContent !== text) out.textContent = text;
      setAttr(input, 'aria-valuetext', text);
    }
    setAttr(reset, 'aria-disabled', String(sameLook(look, normalizeLook(DEFAULT_LOOK))));
    if (linesBox.checked !== lines) linesBox.checked = lines;
  }
  show();

  return {
    set(next) { look = normalizeLook(next); show(); },
    get: () => ({ ...look }),
    setLines(on) { lines = !!on; show(); },
    get lines() { return lines; },
    destroy() { host.replaceChildren(); },
    /** For the checks and the tests: the controls. */
    controls: { reset, lines: linesBox, looks: lookBtns, styles: styleBtns, get palettes() { return palBtns.slice(); }, sliders },
  };
}
