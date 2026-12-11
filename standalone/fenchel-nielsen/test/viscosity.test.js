// The viscosity the Jets open with (his note of Fri 11 Dec 2026, 11:47: "make the default viscosity 50% higher"): one
// number, and everything that knows a default has it from there.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JETS_VISCOSITY } from '../src/viscosity.js';
import { JET_LOOKS, JET_ENGINE } from '../src/jets.js';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('the viscosity opens at 0.75, half as much again as the 0.5 it was, on a step of the slider', () => {
  assert.equal(JETS_VISCOSITY, 0.75);
  assert.equal(JETS_VISCOSITY, 1.5 * 0.5);
  assert.ok(Math.abs(JETS_VISCOSITY / 0.05 - Math.round(JETS_VISCOSITY / 0.05)) < 1e-9, 'a place the slider can stand at');
});

test('both looks of the Jets, the engine as it starts, the slider and the address have it from the one number', () => {
  assert.equal(JET_LOOKS.fill.viscosity, JETS_VISCOSITY);
  assert.equal(JET_LOOKS.glow.viscosity, JETS_VISCOSITY);
  assert.equal(JET_ENGINE.viscosity, JETS_VISCOSITY);
  const html = read('src/page.template.html');
  assert.match(html, /<input type="range" id="visc-range" min="0" max="1" step="0\.05" value="0\.75" aria-label="Jets viscosity">/);
  assert.match(html, /<output class="print-visc-out" id="visc-out" for="visc-range">0\.75<\/output>/);
  // an address says visc= only where the slider stands elsewhere
  assert.match(read('src/page-address.js'), /Math\.abs\(jetsViscosity - JETS_VISCOSITY\) > 5e-4\) parts\.push\('visc=' \+ r3\(jetsViscosity\)\)/);
  for (const f of ['src/fluid-loop.js', 'src/page-ui-input.js', 'src/page.js']) {
    const src = read(f);
    assert.match(src, /import \{ JETS_VISCOSITY \} from '\.\/viscosity\.js';/, f);
    assert.doesNotMatch(src, /[Vv]iscosity = 0\.5;|: 0\.5, \{ syncAddr/, f + ' holds no 0.5 of its own');
  }
});
