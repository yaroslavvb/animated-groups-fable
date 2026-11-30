// panel.test.js — the kernel panel (src/panel.js) on a small stand-in DOM: what it builds (the fixed interface's
// data attributes and ids), what it shows for a look, and what it tells the page when the reader moves something.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { existsSync } from 'node:fs';

// a part not written yet resolves to its stand-in (src/stubs/hooks.mjs); once every part is in src/ this does nothing
const hooks = new URL('../src/stubs/hooks.mjs', import.meta.url);
if (existsSync(hooks)) register(hooks.href);
const { createPanel, kernelText, sameLook, presetOf } = await import('../src/panel.js');
const { KERNEL_KEYS, KERNEL, STYLES, PALETTES, LOOK_PRESETS, DEFAULT_LOOK, normalizeLook } = await import('../src/kf/params.js');

// ---- a stand-in DOM: just what panel.js touches ----
function fakeDocument() {
  const make = (tag) => {
    const listeners = {};
    const e = {
      tagName: tag.toUpperCase(), children: [], parentNode: null, dataset: {}, style: {}, attrs: {}, className: '', textContent: '', hidden: false,
      value: '', checked: false, type: '', id: '',
      appendChild(c) { c.parentNode = e; e.children.push(c); return c; },
      append(...cs) { for (const c of cs) e.appendChild(c); },
      replaceChildren(...cs) { for (const c of e.children) c.parentNode = null; e.children = []; e.append(...cs); },
      setAttribute(k, v) { e.attrs[k] = String(v); },
      getAttribute(k) { return k in e.attrs ? e.attrs[k] : null; },
      removeAttribute(k) { delete e.attrs[k]; },
      addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
      fire(type, ev = {}) { const event = { type, preventDefault() {}, ...ev }; for (const fn of listeners[type] || []) fn(event); return event; },
    };
    return e;
  };
  const doc = { createElement: make };
  const host = make('section');
  host.ownerDocument = doc;
  return { doc, host };
}
const all = (node, pred, out = []) => { for (const c of node.children) { if (pred(c)) out.push(c); all(c, pred, out); } return out; };
const byData = (host, key) => all(host, (e) => e.dataset && key in e.dataset);
const byId = (host, id) => all(host, (e) => e.id === id)[0] || null;
const text = (node) => (node.children.length ? node.children.map(text).join('') : node.textContent);

function mount(opts = {}) {
  const { host } = fakeDocument(), calls = [];
  const panel = createPanel(host, { look: DEFAULT_LOOK, onLook: (look, meta) => calls.push(['look', look, meta]), onLines: (on) => calls.push(['lines', on]), ...opts });
  return { host, panel, calls };
}

test('it builds the fixed interface: four sliders, three styles, the palettes of the style, four looks, a reset, the lines box', () => {
  const { host } = mount();
  const sliders = byData(host, 'k');
  assert.deepEqual(sliders.map((s) => s.dataset.k), KERNEL_KEYS);
  for (const s of sliders) {
    const K = KERNEL[s.dataset.k];
    assert.equal(s.type, 'range');
    assert.equal(Number(s.min), K.min);
    assert.equal(Number(s.max), K.max);
    assert.equal(Number(s.step), K.step);
  }
  assert.deepEqual(byData(host, 'style').map((b) => b.dataset.style), STYLES.map((s) => s.key));
  assert.deepEqual(byData(host, 'palette').map((b) => b.dataset.palette), PALETTES.print.map((p) => p.key));
  assert.deepEqual(byData(host, 'look').map((b) => b.dataset.look), LOOK_PRESETS.map((p) => p.key));
  assert.deepEqual(byData(host, 'look').map((b) => b.textContent), ['Pinwheels', 'Beads', 'Rippling Wells', 'Chiral Glass']);
  assert.ok(byId(host, 'kf-reset'), '#kf-reset');
  const box = byId(host, 'kf-lines');
  assert.ok(box && box.type === 'checkbox' && box.checked === false, '#kf-lines, off');
  // every control is a button or an input (44 px targets: page.css)
  for (const b of [...byData(host, 'style'), ...byData(host, 'palette'), ...byData(host, 'look')]) assert.equal(b.tagName, 'BUTTON');
});

test('it shows the opening look: Pinwheels, Print, Mint, and the four numbers with two decimals', () => {
  const { host, panel } = mount();
  const pressed = (key) => byData(host, key).filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset[key]);
  assert.deepEqual(pressed('look'), ['pinwheels']);
  assert.deepEqual(pressed('style'), ['print']);
  assert.deepEqual(pressed('palette'), ['mint']);
  const outs = all(host, (e) => e.className === 'kf-sval').map((o) => o.textContent);
  assert.deepEqual(outs, ['2.10', '0.50', '1.00', '1.00']);
  assert.deepEqual(byData(host, 'k').map((s) => Number(s.value)), [2.1, 0.5, 1, 1]);
  assert.deepEqual(panel.get(), normalizeLook(DEFAULT_LOOK));
  assert.equal(byId(host, 'kf-reset').getAttribute('aria-disabled'), 'true');
  // the name of the palette shown, beside the swatches
  assert.equal(all(host, (e) => e.className === 'kf-pal-now')[0].textContent, 'Mint');
  // without typeset symbols an italic Greek letter stands in
  assert.deepEqual(all(host, (e) => e.className === 'kf-slabel').map(text), ['Decayα', 'Frequencyω', 'Swirlβ', 'Armsμ']);
});

test('a slider sends dragging: true on input and false on change; the number follows', () => {
  const { host, calls } = mount();
  const decay = byData(host, 'k').find((s) => s.dataset.k === 'alpha');
  decay.value = '2.5';
  decay.fire('input');
  assert.equal(calls.length, 1);
  assert.equal(calls[0][1].alpha, 2.5);
  assert.deepEqual(calls[0][2], { dragging: true });
  decay.fire('change');
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1][2], { dragging: false });
  assert.equal(all(host, (e) => e.className === 'kf-sval')[0].textContent, '2.50');
  // Pinwheels is no longer the look; the reset is offered
  assert.deepEqual(byData(host, 'look').filter((b) => b.getAttribute('aria-pressed') === 'true').length, 0);
  assert.equal(byId(host, 'kf-reset').getAttribute('aria-disabled'), 'false');
  // a value out of range is clamped by the look's own rule; a value that is no number is ignored
  decay.value = '99'; decay.fire('input');
  assert.equal(calls.at(-1)[1].alpha, KERNEL.alpha.max);
  const n = calls.length;
  decay.value = 'x'; decay.fire('input');
  assert.equal(calls.length, n);
});

test('a style: its own palettes; a palette both styles have is kept, else the style\'s first', () => {
  const { host, calls } = mount();
  byData(host, 'style').find((b) => b.dataset.style === 'contours').fire('click');
  assert.equal(calls.length, 1);
  assert.equal(calls[0][1].style, 'contours');
  assert.equal(calls[0][1].palette, PALETTES.contours[0].key);
  assert.deepEqual(byData(host, 'palette').map((b) => b.dataset.palette), PALETTES.contours.map((p) => p.key));
  byData(host, 'palette').find((b) => b.dataset.palette === 'moss').fire('click');
  assert.equal(calls.at(-1)[1].palette, 'moss');
  byData(host, 'style').find((b) => b.dataset.style === 'glass').fire('click');
  assert.equal(calls.at(-1)[1].style, 'glass');
  assert.equal(calls.at(-1)[1].palette, 'moss', 'Glass has Moss too: kept');
  byData(host, 'style').find((b) => b.dataset.style === 'print').fire('click');
  assert.equal(calls.at(-1)[1].palette, 'mint', 'Print has no Moss: its first');
  // a press on the style shown sends nothing
  const n = calls.length;
  byData(host, 'style').find((b) => b.dataset.style === 'print').fire('click');
  assert.equal(calls.length, n);
});

test('a look chip sets the whole look; the same look again sends nothing; the reset goes back to the opening', () => {
  const { host, calls, panel } = mount();
  for (const p of LOOK_PRESETS) {
    const before = calls.length;
    byData(host, 'look').find((b) => b.dataset.look === p.key).fire('click');
    if (p.key === 'pinwheels') { assert.equal(calls.length, before, 'Pinwheels is the opening look: nothing to send'); continue; }
    assert.equal(calls.length, before + 1, p.key);
    assert.ok(sameLook(calls.at(-1)[1], normalizeLook(p.look)), p.key);
    assert.deepEqual(byData(host, 'look').filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.look), [p.key]);
    assert.equal(presetOf(panel.get()), p.key);
  }
  byId(host, 'kf-reset').fire('click');
  assert.ok(sameLook(calls.at(-1)[1], normalizeLook(DEFAULT_LOOK)));
  assert.deepEqual(calls.at(-1)[2], { dragging: false });
});

test('set(look) and setLines(on) show without sending; the box sends what it is', () => {
  const { host, calls, panel } = mount();
  panel.set({ style: 'glass', palette: 'moss', alpha: 3, omega: 1, beta: -1.5, mu: 1.2 });
  assert.equal(calls.length, 0);
  assert.deepEqual(byData(host, 'palette').map((b) => b.dataset.palette), PALETTES.glass.map((p) => p.key));
  assert.deepEqual(all(host, (e) => e.className === 'kf-sval').map((o) => o.textContent), ['3.00', '1.00', '−1.50', '1.20']);
  assert.deepEqual(byData(host, 'k').map((s) => Number(s.value)), [3, 1, -1.5, 1.2]);
  panel.setLines(true);
  assert.equal(byId(host, 'kf-lines').checked, true);
  assert.equal(calls.length, 0);
  const box = byId(host, 'kf-lines');
  box.checked = false; box.fire('change');
  assert.deepEqual(calls.at(-1), ['lines', false]);
  // an unreadable look is shown as the opening one
  panel.set({ style: 'neon', alpha: 'x' });
  assert.deepEqual(panel.get(), normalizeLook(DEFAULT_LOOK));
});

test('kernelText: two decimals, a true minus, never -0.00', () => {
  assert.equal(kernelText(2.1), '2.10');
  assert.equal(kernelText(-1.5), '−1.50');
  assert.equal(kernelText(-0.001), '0.00');
  assert.equal(kernelText(0), '0.00');
});

test('destroy empties the host', () => {
  const { host, panel } = mount();
  assert.ok(host.children.length >= 5);
  panel.destroy();
  assert.equal(host.children.length, 0);
});
