// address.test.js — the address (src/address.js): PQRS pillows' keys for the orbifold and the view, then the look
// (st, pal, a, w, b, mu) and the partition lines (ln); only what differs from the defaults; round trips; bad input.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { existsSync } from 'node:fs';

const hooks = new URL('../src/stubs/hooks.mjs', import.meta.url);
if (existsSync(hooks)) register(hooks.href);
const { toHash, fromHash, LOOK_KEYS } = await import('../src/address.js');
const { KERNEL_KEYS, KERNEL, PALETTES, LOOK_PRESETS, DEFAULT_LOOK, normalizeLook } = await import('../src/kf/params.js');
const pillows = await import('../../pqrs-pillows/src/state.js');

const SAFE = /^#[A-Za-z0-9_.=%&/-]*$/;
const same = (a, b) => a.style === b.style && a.palette === b.palette && KERNEL_KEYS.every((k) => Math.abs(a[k] - b[k]) <= 5e-4);

test('"#" alone is 3333 at its opening, the opening look, no lines; and that state writes "#"', () => {
  for (const text of ['#', '', 'https://example.invalid/page.html#']) {
    const got = fromHash(text);
    assert.equal(got.state.k, '3333');
    assert.deepEqual(got.look, normalizeLook(DEFAULT_LOOK));
    assert.equal(got.ui.lines, false);
    assert.equal(got.bad, false);
    assert.equal(toHash(got.state, {}, got.look), '#');
  }
});

test('the orbifold\'s keys are pillows\' own: on the sliders\' grid the address is pillows\' address; off it, exact', () => {
  // (verification round, Sun 29 Nov 2026: a reload of the page's own address must give back the same picture, so a
  // number off the sliders' grid, a press's or Play's, is written exactly; pillows still reads it)
  for (const sig of pillows.PRESETS.concat(['2346', '9999', '2229'])) {
    const open = pillows.stateFor(sig);
    // on the grid (a Length of three decimals, a Twist of four, as a slider leaves them): pillows' address itself
    const grid = pillows.withNumbers(open, { L: Number(open.L.toFixed(3)), tw: 0.123 });
    assert.equal(toHash(grid, {}, DEFAULT_LOOK), pillows.toHash(grid, {}), `${sig} on the grid`);
    // anywhere: the numbers read back exactly, pillows reads them to its rounding, and the address is stable
    for (const [what, st] of [['the opening', open], ['with a Twist', pillows.withNumbers(open, { tw: 0.123 })], ['flipped', pillows.activate(pillows.withNumbers(open, { tw: 0.123 }), '02|13').state]]) {
      const h = toHash(st, { az: 30, el: -12 }, DEFAULT_LOOK), back = fromHash(h).state, theirs = pillows.fromHash(h).state;
      assert.equal(back.L, st.L, `${sig} ${what}: the Length read back exactly (${h})`);
      assert.equal(back.tw, st.tw, `${sig} ${what}: the Twist read back exactly (${h})`);
      assert.deepEqual(back.perm, st.perm);
      assert.ok(Math.abs(theirs.L - st.L) <= 5e-4 && Math.abs(theirs.tw - st.tw) <= 5e-5 && theirs.perm.join('') === st.perm.join(''), `pillows reads ${h}`);
      assert.equal(toHash(back, { az: 30, el: -12 }, DEFAULT_LOOK), h, 'the address of what is read is the address');
    }
  }
});

test('the views and the pose: v to 1e-4 degree (and the zoom), pv, q, cr read back as written', () => {
  const st = pillows.withNumbers(pillows.stateFor('2345'), { tw: 0.2 });
  const ui = { az: 37.123456, el: -12.987654, zoom: 1.37, lines: true, pv: [1.2345678901234, -0.0123456789, 0.5432109876, 0.0000123], q: [0.9, 0.1, -0.3, 0.2], cr: 3.14159265358 };
  const h = toHash(st, ui, DEFAULT_LOOK), got = fromHash(h);
  assert.match(h, SAFE, h);
  assert.ok(Math.abs(got.ui.az - ui.az) <= 5e-5 && Math.abs(got.ui.el - ui.el) <= 5e-5, h);
  assert.equal(got.ui.zoom, 1.37);
  for (let i = 0; i < 4; i++) assert.ok(Math.abs(got.ui.pv[i] - ui.pv[i]) <= 1e-11 * Math.max(1, Math.abs(ui.pv[i])), `pv ${i}`);
  for (let i = 0; i < 4; i++) assert.ok(Math.abs(got.ui.q[i] - ui.q[i]) <= 1e-11, `q ${i}`);
  assert.ok(Math.abs(got.ui.cr - ui.cr) <= 1e-11);
  assert.equal(toHash(got.state, got.ui, got.look), h, 'the address of what is read is the address');
  // 2222's view: three numbers; a pillows reader ignores what it does not know
  const flat = toHash(pillows.stateFor('2222'), { pv: [0.25, -1.5, 2.75] }, DEFAULT_LOOK);
  assert.deepEqual(fromHash(flat).ui.pv, [0.25, -1.5, 2.75]);
  assert.equal(pillows.fromHash(flat).state.k, '2222');
  // the opening writes none of them
  assert.equal(toHash(pillows.stateFor('3333'), { lines: false }, DEFAULT_LOOK), '#');
});

test('only what differs from the defaults is written; a palette only when it is not its style\'s first', () => {
  const st = pillows.stateFor('3333');
  const look = (key) => LOOK_PRESETS.find((p) => p.key === key).look;
  assert.equal(toHash(st, {}, look('pinwheels')), '#');
  assert.equal(toHash(st, {}, look('beads')), '#a=3.2&w=0.3&mu=0.9');
  assert.equal(toHash(st, {}, look('wells')), '#st=contours&a=1.8&w=1.2&mu=0.6');
  assert.equal(toHash(st, {}, look('glass')), '#st=glass');
  assert.equal(toHash(st, {}, { ...DEFAULT_LOOK, palette: 'paper' }), '#pal=paper');
  assert.equal(toHash(st, {}, { ...DEFAULT_LOOK, style: 'glass', palette: 'moss' }), '#st=glass&pal=moss');
  assert.equal(toHash(st, {}, { ...DEFAULT_LOOK, beta: -1.5 }), '#b=-1.5');
  assert.equal(toHash(st, {}, { ...DEFAULT_LOOK, alpha: 2.123456 }), '#a=2.123');
  assert.equal(toHash(st, { lines: true }, DEFAULT_LOOK), '#ln=1');
  // the view (only when the reader turned the solid: the page passes az, el then) is pillows' v=
  assert.equal(toHash(st, { az: 10, el: 20 }, DEFAULT_LOOK), '#v=10%2C20');
  assert.equal(toHash(st, { az: 10, el: 20 }, { ...DEFAULT_LOOK, mu: 1.5 }), '#v=10%2C20&mu=1.5');
  // after the orbifold's keys come the look's, then the lines
  const h = toHash(pillows.stateFor('2345'), { lines: true }, look('wells'));
  assert.ok(h.startsWith('#k=2345&'), h);
  assert.ok(h.endsWith('&st=contours&a=1.8&w=1.2&mu=0.6&ln=1'), h);
});

test('round trips: every preset orbifold x every look x lines x a view; the address of what is read is the address', () => {
  const looks = LOOK_PRESETS.map((p) => p.look).concat([
    { style: 'glass', palette: 'moss', alpha: 1.4, omega: 1.6, beta: -2, mu: 1.6 },
    { style: 'print', palette: 'two-tone', alpha: 3.6, omega: 0, beta: 0, mu: 0.5 },
    { style: 'contours', palette: 'moss', alpha: 2.718, omega: 0.333, beta: 0.05, mu: 1.234 },
  ]);
  let n = 0;
  for (const sig of pillows.PRESETS.concat(['2346'])) {
    const base = pillows.stateFor(sig), states = [base, pillows.withNumbers(base, { tw: -0.2 }), pillows.activate(pillows.withNumbers(base, { tw: 0.3 }), '03|12').state];
    for (const st of states) for (const look of looks) for (const ui of [{}, { lines: true }, { az: -40, el: 25, lines: true }]) {
      const h = toHash(st, ui, look);
      assert.match(h, SAFE, h);
      const got = fromHash(h);
      assert.equal(got.bad, false);
      assert.ok(same(got.look, normalizeLook(look)), `${h}: ${JSON.stringify(got.look)}`);
      assert.equal(got.ui.lines, !!ui.lines, h);
      if (Number.isFinite(ui.az)) { assert.equal(got.ui.az, ui.az); assert.equal(got.ui.el, ui.el); }
      assert.equal(got.state.k, st.k);
      assert.equal(toHash(got.state, ui, got.look), h, 'the address of what is read is the address');
      n += 1;
    }
  }
  assert.equal(n, 6 * 3 * 7 * 3, `${n} round trips`);
});

test('bad input: an orbifold that cannot be read is 3333 (bad), and its look is still read; numbers clamped, names checked', () => {
  let got = fromHash('#k=1234&st=glass&a=3');
  assert.equal(got.bad, true);
  assert.equal(got.state.k, '3333');
  assert.equal(got.look.style, 'glass');
  assert.equal(got.look.alpha, 3);
  got = fromHash('#st=neon&pal=gold&a=99&w=-5&b=x&mu=');
  assert.equal(got.look.style, 'print');
  assert.equal(got.look.palette, 'mint');
  assert.equal(got.look.alpha, KERNEL.alpha.max);
  assert.equal(got.look.omega, KERNEL.omega.min);
  assert.equal(got.look.beta, KERNEL.beta.def);
  assert.equal(got.look.mu, KERNEL.mu.def);
  // a palette of another style is the style's first
  got = fromHash('#st=contours&pal=mint');
  assert.equal(got.look.palette, PALETTES.contours[0].key);
  // ln is on only as ln=1
  assert.equal(fromHash('#ln=0').ui.lines, false);
  assert.equal(fromHash('#ln=yes').ui.lines, false);
  assert.equal(fromHash('#ln=1').ui.lines, true);
  // a number that prints as the default IS the default
  assert.equal(fromHash('#a=2.1000001').look.alpha, DEFAULT_LOOK.alpha);
});

test('a pillows link opens here: its orbifold and view are read, its journey and print are not this page\'s', () => {
  const st = pillows.withNumbers(pillows.stateFor('2345'), { tw: 0.111 });
  const link = pillows.toHash(st, { j: 1.5, jp: 2, chain: true, link: true, az: 12, el: 34 });
  const got = fromHash(link);
  assert.equal(got.bad, false);
  assert.equal(got.state.k, '2345');
  assert.ok(Math.abs(got.state.tw - st.tw) <= 5e-5, `Twist ${got.state.tw}`);
  assert.equal(got.ui.az, 12);
  assert.equal(got.ui.el, 34);
  assert.deepEqual(Object.keys(got.ui).sort(), ['az', 'el', 'lines']);
  assert.deepEqual(got.look, normalizeLook(DEFAULT_LOOK));
  assert.ok(!toHash(got.state, got.ui, got.look).includes('print='));
  assert.ok(!/[&#]j=/.test(toHash(got.state, got.ui, got.look)));
});

test('the look\'s keys do not collide with pillows\' keys', () => {
  const pillowsKeys = ['k', 'm', 'l', 'tw', 'tri', 'j', 'jp', 'print', 'v'];
  for (const k of [...Object.values(LOOK_KEYS), 'st', 'pal', 'ln']) assert.ok(!pillowsKeys.includes(k), k);
  assert.deepEqual(Object.keys(LOOK_KEYS), KERNEL_KEYS);
});
