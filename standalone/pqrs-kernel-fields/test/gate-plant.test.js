// gate-plant.test.js — the planted-defect generator of the gate (tools/gate-plant.mjs): each defect is one script put
// before </body>, nothing else of the page changes, and every defect the notes speak of is there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFECTS, plant } from '../tools/gate-plant.mjs';

const page = '<!doctype html><html><head><title>x</title></head><body><p>page</p><script>window.__pqrs = {};</script></body></html>';

test('every defect the gate is shown to catch is there', () => {
  for (const d of ['press', 'jump0-hue', 'jump0-shift', 'jump0-surface', 'jump25-hue', 'reverse', 'nan', 'frozen']) assert.ok(DEFECTS[d], d);
});

test('a planted page is the page plus one script before </body>', () => {
  for (const d of Object.keys(DEFECTS)) {
    const out = plant(page, d);
    const at = out.indexOf('<script data-planted="' + d + '">');
    assert.ok(at > 0, d);
    assert.equal(out.slice(0, at) + out.slice(out.indexOf('</script>\n', at) + '</script>\n'.length), page, d);
    assert.equal((out.match(/<script/g) || []).length, 2, d);
  }
  assert.throws(() => plant('<html></html>', 'press'));
  assert.throws(() => plant(page, 'no-such-defect'));
});

test('the defects act through the page\'s hook and DOM only (the same copy works on pillows and on this page)', () => {
  for (const [d, body] of Object.entries(DEFECTS)) {
    assert.doesNotMatch(body, /import |fetch\(|XMLHttpRequest/, d);
    assert.match(body, /H\(\)|#cards|#pat-wrap|#surf-wrap/, d);
  }
});
