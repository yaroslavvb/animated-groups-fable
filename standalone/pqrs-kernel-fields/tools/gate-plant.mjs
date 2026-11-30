#!/usr/bin/env node
// gate-plant.mjs — pages with a PLANTED DEFECT, to show that each check of tools/check.mjs fails when it should.
//
//   node tools/gate-plant.mjs [--from <built page, from the current folder>] [--name <prefix>]
//       default --from: ../pqrs-pillows/site/index.html (the sibling page this one is forked from; it has the same
//       panes, cards, Play buttons and window.__pqrs hook); with the page's own build: --from site/index.html --name kf
//   writes dev/gate/planted/<prefix>-<defect>.html and dev/gate/planted/manifest.json
//
// Each copy is the built page as it is, plus ONE small script before </body> that makes the defect through the page's
// DOM and its hook window.__pqrs (set, turn, activate, state): nothing of the page's own code is changed, so the copy
// is made the same way from any build that has those. The defects:
//   press      a press on a card's slider (no move) redraws: the cut's Twist is nudged by 0.0004 turn (the cards'
//              three decimals do not show it). The SWITCH check must fail.
//   jump0-hue  the Pattern pane's picture jumps at Twist 0: while the cut's Twist is > 0 its canvases are drawn with
//              a hue turned by 20 degrees. The NO JUMP check must fail at Twist 0.
//   jump0-shift the same, but the jump is a shift of the Pattern pane's canvases by ONE css pixel (a subtle jump: of
//              the size of an ordinary step of a coarse sweep). The NO JUMP check must fail at Twist 0.
//   jump0-surface the Surface pane jumps at Twist 0: its canvas is drawn with a hue turned by 15 degrees while the
//              cut's Twist is > 0 (pillows' own Pattern pane redraws its lines at Twist 0, so on pillows the planted
//              jump is put where the page itself is continuous: the Surface pane, which is steep there but continuous).
//   jump25-hue the Pattern pane's hue turns by 20 degrees while the cut's Twist is > 1/4: a jump away from every
//              place the gate looks at finely; the coarse sweep must find it. The NO JUMP check must fail at +1/4.
//   reverse    Play goes forward for 1.2 s, back for 0.6 s, and so on (the complaint of Sun 29 Nov 2026, 20:37, on
//              PQRS weaves): the page's own Play is replaced by a loop that turns the cut's Twist (window.__pqrs.turn)
//              with the button shown pressed. The PLAY check must fail.
//   nan        after a Length is dragged past 3/4 of its slider the card shows "NaN". The REGION check must fail.
//   frozen     the Twist slider of the second card ignores every input (it is frozen: neither a drag nor the keys
//              move it). The REGION check must fail.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = (name, d) => { const i = argv.indexOf(name); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const FROM = opt('--from', null) ? path.resolve(opt('--from', null)) : path.resolve(HERE, '../../pqrs-pillows/site/index.html');
const PREFIX = opt('--name', 'pillows');
const OUT = path.resolve(HERE, '../dev/gate/planted');

// the defects, as script text (run in the page after its own script; window.__pqrs is there by then)
const COMMON = `
const H = () => window.__pqrs;
const cutKey = () => { const s = H().state(); return s.key; };
const patCanvases = () => [...document.querySelectorAll('#pat-wrap canvas')];
`;
export const DEFECTS = {
  press: `
document.addEventListener('pointerdown', (e) => {
  const input = e.target && e.target.closest && e.target.closest('#cards input[type="range"]');
  if (!input) return;
  requestAnimationFrame(() => { const s = H().state(); H().set({ tw: s.tw + 0.0001 }, { key: s.key }); });
});`,
  'jump0-hue': `
(function loop() {
  const s = H().state(), on = s.tw > 0;
  for (const c of patCanvases()) c.style.filter = on ? 'hue-rotate(20deg)' : '';
  requestAnimationFrame(loop);
})();`,
  'jump0-shift': `
(function loop() {
  const s = H().state(), on = s.tw > 0;
  for (const c of patCanvases()) c.style.transform = on ? 'translateX(1px)' : '';
  requestAnimationFrame(loop);
})();`,
  'jump0-surface': `
(function loop() {
  const s = H().state(), on = s.tw > 0;
  for (const c of document.querySelectorAll('#surf-wrap canvas')) c.style.filter = on ? 'hue-rotate(15deg)' : '';
  requestAnimationFrame(loop);
})();`,
  'jump25-hue': `
(function loop() {
  const s = H().state(), on = s.tw > 0.25;
  for (const c of patCanvases()) c.style.filter = on ? 'hue-rotate(20deg)' : '';
  requestAnimationFrame(loop);
})();`,
  reverse: `
let fake = null;   // { key, button, last, t }
const stopFake = () => { if (!fake) return; fake.button.setAttribute('aria-pressed', 'false'); fake = null; };
document.addEventListener('click', (e) => {
  const b = e.target && e.target.closest && e.target.closest('#cards button.pq-play');
  if (!b) return;
  e.stopImmediatePropagation(); e.preventDefault();
  const key = b.closest('.pq-card').dataset.key;
  if (fake && fake.key === key) { stopFake(); return; }
  stopFake();
  H().activate(key);
  fake = { key, button: b, last: 0, t: 0 };
  b.setAttribute('aria-pressed', 'true');
  requestAnimationFrame(function tick(ts) {
    if (!fake || fake.button !== b) return;
    const dt = fake.last ? Math.min(0.05, (ts - fake.last) / 1000) : 1 / 60;
    fake.last = ts; fake.t += dt;
    const forward = (fake.t % 1.8) < 1.2;
    H().turn((forward ? 1 : -1) * 0.16 * dt);
    b.setAttribute('aria-pressed', 'true');
    requestAnimationFrame(tick);
  });
}, true);
document.addEventListener('pointerdown', (e) => { if (e.target && e.target.closest && e.target.closest('#cards input[type="range"]')) stopFake(); }, true);`,
  nan: `
(function loop() {
  for (const c of document.querySelectorAll('#cards .pq-card')) {
    const r = c.querySelector('input[type="range"]'), out = c.querySelector('.pq-sval span');
    if (r && out && (Number(r.value) - Number(r.min)) > 0.75 * (Number(r.max) - Number(r.min))) out.textContent = 'NaN';
  }
  requestAnimationFrame(loop);
})();`,
  frozen: `
for (const ev of ['input', 'change', 'keydown', 'pointerdown']) document.addEventListener(ev, (e) => {
  const card = e.target && e.target.closest && e.target.closest('#cards .pq-card');
  if (!card || card !== document.querySelectorAll('#cards .pq-card')[1]) return;
  const ranges = card.querySelectorAll('input[type="range"]'), tw = ranges[ranges.length - 1];
  if (e.target !== tw) return;
  const held = Number(card.querySelectorAll('.pq-sval')[1].dataset.value);
  e.stopImmediatePropagation(); e.preventDefault(); if (ev !== 'keydown' && ev !== 'pointerdown') tw.value = String(Math.round(held * 1000) / 1000);
}, true);`,
};

export function plant(html, defect) {
  const body = DEFECTS[defect];
  if (!body) throw new Error(`no defect "${defect}"`);
  const at = html.lastIndexOf('</body>');
  if (at < 0) throw new Error('the page has no </body>');
  const script = `<script data-planted="${defect}">\n// PLANTED DEFECT "${defect}" (tools/gate-plant.mjs): not part of the page\n(() => {${COMMON}${body}\n})();\n</script>\n`;
  return html.slice(0, at) + script + html.slice(at);
}

const isMain = process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
if (isMain) {
  if (!fs.existsSync(FROM)) { console.error(`plant.mjs: no page at ${FROM}`); process.exit(2); }
  const html = fs.readFileSync(FROM, 'utf8');
  fs.mkdirSync(OUT, { recursive: true });
  const manifest = { from: path.relative(path.resolve(HERE, '../../..'), FROM), made: new Date().toISOString(), pages: {} };
  for (const d of Object.keys(DEFECTS)) {
    const file = path.join(OUT, `${PREFIX}-${d}.html`);
    fs.writeFileSync(file, plant(html, d));
    manifest.pages[d] = path.basename(file);
    console.log(`WROTE ${file}`);
  }
  // the page itself, unchanged, beside them (the control: every check passes on it, or fails for its own reasons)
  fs.writeFileSync(path.join(OUT, `${PREFIX}-none.html`), html);
  manifest.pages.none = `${PREFIX}-none.html`;
  fs.writeFileSync(path.join(OUT, `manifest-${PREFIX}.json`), JSON.stringify(manifest, null, 1));
}
