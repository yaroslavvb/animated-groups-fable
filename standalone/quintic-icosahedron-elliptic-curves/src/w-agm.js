// w-agm.js — step 9: Gauss's arithmetic–geometric mean, step by step (the article's Figure 7 is his diary entry
// about the mean of 1 and sqrt 2).

import { agmReal } from './math/agm.js';
import { el } from './ui.js';

function parse(text) {
  const s = String(text).trim().replace(/,/g, '.').replace(/−/g, '-');
  const root = /^(?:sqrt|√)\s*\(?\s*(\d+\.?\d*|\.\d+)\s*\)?$/i.exec(s);
  if (root) return Math.sqrt(parseFloat(root[1]));
  if (!/^\+?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return NaN;
  return parseFloat(s);
}
const digits = (x) => x.toPrecision(16);

export function mount(root) {
  const inA = root.querySelector('[data-a]'), inB = root.querySelector('[data-b]'), table = root.querySelector('[data-table]'), say = root.querySelector('[data-say]');

  function run() {
    const a = parse(inA.value), b = parse(inB.value);
    table.textContent = '';
    if (!(a >= 1e-6 && a <= 1e6 && b >= 1e-6 && b <= 1e6)) { say.textContent = 'Give two positive numbers (between a millionth and a million).'; return null; }
    const { value, steps } = agmReal(a, b);
    table.append(el('thead', {}, el('tr', {}, el('th', { class: 'n', text: 'step' }), el('th', { text: 'half the sum' }), el('th', { text: 'root of the product' }))));
    const body = el('tbody');
    steps.forEach(([x, y], n) => {
      const sx = digits(x), sy = digits(y);
      let k = 0;
      while (k < sx.length && k < sy.length && sx[k] === sy[k]) k++;
      if (sx.length !== sy.length) k = 0;
      const cell = (s) => el('td', {}, el('span', { class: 'same', text: s.slice(0, k) }), el('span', { class: 'rest', text: s.slice(k) }));
      body.append(el('tr', {}, el('td', { class: 'n', text: String(n) }), cell(sx), cell(sy)));
    });
    table.append(body);
    const n = steps.length - 1, gauss = Math.abs(a - 1) < 1e-12 && Math.abs(b - Math.SQRT2) < 1e-12 || Math.abs(b - 1) < 1e-12 && Math.abs(a - Math.SQRT2) < 1e-12;
    say.textContent = '';
    const fine = el('span', { class: 'fine', text: gauss ? `π / M = ${(Math.PI / value).toPrecision(13)}: the number Gauss already had, to eleven places, from an integral.` : `π / M = ${(Math.PI / value).toPrecision(13)}` });
    say.append(a === b ? 'Two equal numbers are their own mean.' : `After ${n} step${n === 1 ? '' : 's'} the two agree in every digit a computer keeps: M(a, b) = ${value.toPrecision(15)}.`, document.createElement('br'), fine);
    return { value, steps: n };
  }
  inA.addEventListener('input', run);
  inB.addEventListener('input', run);
  root.querySelector('[data-preset]').addEventListener('click', () => { inA.value = '1'; inB.value = '√2'; run(); });
  const first = run();
  return { run, first };
}
