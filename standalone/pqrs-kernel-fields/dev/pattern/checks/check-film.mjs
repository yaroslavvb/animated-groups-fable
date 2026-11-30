// check-film.mjs — no jump in the Pattern pane while sliders move, also through the engine's bookkeeping events and
// right after a press: films of consecutive slider steps (drawn through the dev page's one door, as the page draws),
// each frame compared with the one before INSIDE the page (field + overlay composited, every device pixel, the rim
// ring r > 0.95 of the disc left out). A step is a jump when its mean change is over 3 x the median + 0.5 (jumpscan's
// rule). Films: the cut's Twist from -0.5 through 0 to 0.5 and on round the wrap (Play's turnTwist); a Length sweep;
// steps on one card, a press on another, steps there.
//   node dev/pattern/checks/check-film.mjs [--sigs 3333,2345,2222,2223] [--lines 0|1]
import fs from 'node:fs';
import { openBrowser } from '../../../tools/browser.mjs';
import { viewportOf, newPage, settle } from '../../../tools/pagekit.mjs';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SIGS = arg('--sigs', '3333,2345,2222,2223').split(','), LINES = arg('--lines', '0'), PTW = Number(arg('--press-tw', '0.11')), ONLY = arg('--films', 'twist,length,press').split(','), S = '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/pattern';
const INPAGE = fs.readFileSync(new URL('./inpage.js', import.meta.url), 'utf8');
const FILM = () => {
  // in the page: run a list of actions, each followed by a comparison of the pane with the frame before
  window.__film = (actions) => {
    const P = window.__pat, glue = P.glue, fc = glue.fieldCanvas, rows = [];
    const cam = () => glue.camera;
    const inDisc = (() => {
      const c = cam(), W = fc.width, H = fc.height, m = new Uint8Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) m[y * W + x] = c.kind === 'E' || Math.hypot(x + 0.5 - c.cx, y + 0.5 - c.cy) < 0.95 * c.R ? 1 : 0;
      return m;
    })();
    let prev = window.__chk.composite().data.data.slice();
    for (const a of actions) {
      if (a.set) P.set(a.set, a.key || null);
      else if (a.turn) P.turn(a.turn);
      else if (a.press) P.press(a.press);
      const cur = window.__chk.composite().data.data;
      let sum = 0, n = 0, over = 0, max = 0;
      for (let i = 0, p = 0; i < cur.length; i += 4, p++) {
        if (!inDisc[p]) continue;
        const d = Math.max(Math.abs(cur[i] - prev[i]), Math.abs(cur[i + 1] - prev[i + 1]), Math.abs(cur[i + 2] - prev[i + 2]));
        sum += d; n++; if (d > 8) over++; if (d > max) max = d;
      }
      rows.push({ what: a.label || JSON.stringify(a), state: P.state(), mean: sum / n, over8: over / n, max });
      prev = cur.slice();
    }
    return rows;
  };
};
const B = await openBrowser();
const report = [];
let jumps = 0;
try {
  const { page, errors } = await newPage(B.browser, viewportOf('desktop'));
  for (const sig of SIGS) {
    await page.goto(B.url(`standalone/pqrs-kernel-fields/dev/pattern/index.html?sig=${sig}&lines=${LINES}`));
    await page.waitForFunction(() => window.__pat && window.__pat.frames() > 0, null, { timeout: 30000 });
    await page.evaluate(INPAGE); await page.evaluate(FILM);
    await settle(page, 200);
    const st = await page.evaluate(() => window.__pat.state());
    const films = {
      // the cut's Twist from -0.5 to 0.5 in steps of 0.0025 (through 0), then round the wrap and on
      twist: [{ set: { tw: -0.5 }, label: 'start' }, ...Array.from({ length: 400 }, (_, k) => ({ set: { tw: -0.5 + 0.0025 * (k + 1) }, label: `tw ${(-0.5 + 0.0025 * (k + 1)).toFixed(4)}` })), ...Array.from({ length: 80 }, (_, k) => ({ turn: 0.0025, label: `turn ${k + 1}` }))],
      // the cut's Length, 0.4 % a step, up and down
      length: [{ set: { L: st.L * 0.8 }, label: 'start' }, ...Array.from({ length: 120 }, (_, k) => ({ set: { L: st.L * 0.8 * (1.004 ** (k + 1)) }, label: `L x${(0.8 * 1.004 ** (k + 1)).toFixed(4)}` }))],
      // steps on the cut, a press on each other card, steps there
      press: (() => {
        const out = [{ set: { tw: PTW }, label: 'start' }];
        for (let k = 1; k <= 8; k++) out.push({ set: { tw: PTW + 0.0025 * k }, label: `cut tw step ${k}` });
        for (const key of ['02|13', '03|12', '01|23']) {
          out.push({ press: key, label: `press ${key}` });
          out.push({ set: { tw: null }, key, label: `${key}: first step`, rel: 0.0025 });
          for (let k = 2; k <= 6; k++) out.push({ set: { tw: null }, key, label: `${key}: step ${k}`, rel: 0.0025 });
        }
        return out;
      })(),
    };
    for (const [name, actions] of Object.entries(films).filter(([n]) => ONLY.includes(n))) {
      if (name === 'press') {
        // relative Twist steps need the card's current number: run them one by one
        const rows = [];
        await page.evaluate((a) => window.__film([a]), actions[0]);
        for (const a of actions.slice(1)) {
          let act = a;
          if (a.rel) {
            const tw = await page.evaluate((key) => { const c = document.querySelector(`.card[data-key="${key}"] input[data-n="tw"]`); return Number(c.value); }, a.key);
            act = { set: { tw: Math.max(-0.5, Math.min(0.5, tw + a.rel)) }, key: a.key, label: a.label };
          }
          rows.push(...await page.evaluate((x) => window.__film([x]), act));
        }
        report.push({ sig, film: name, rows });
      } else {
        const rows = await page.evaluate((a) => window.__film(a), actions);
        report.push({ sig, film: name, rows: rows.slice(1) });
      }
      const rows = report[report.length - 1].rows.filter((r) => !/^press/.test(r.what));
      const means = rows.map((r) => r.mean).sort((a, b) => a - b), med = means[Math.floor(means.length / 2)], line = 3 * med + 0.5;
      const big = rows.filter((r) => r.mean > line);
      const presses = report[report.length - 1].rows.filter((r) => /^press/.test(r.what));
      jumps += big.length + presses.filter((r) => r.max > 0).length;
      console.log(`${sig} ${name.padEnd(6)} steps ${String(rows.length).padStart(3)}  median ${med.toFixed(3)}  largest ${means[means.length - 1].toFixed(3)} (${rows.find((r) => r.mean === means[means.length - 1]).what})  line ${line.toFixed(2)}  jumps ${big.length}${presses.length ? `  presses changed max ${Math.max(...presses.map((r) => r.max))}` : ''}`);
      for (const r of big) console.log(`      JUMP at ${r.what}: mean ${r.mean.toFixed(3)}`);
    }
  }
  console.log('errors', errors.length ? errors : 'none');
} finally { await B.close(); }
fs.writeFileSync(`${S}/film${LINES === '1' ? '-lines' : ''}.json`, JSON.stringify(report, null, 0));
console.log(jumps ? `JUMPS: ${jumps}` : 'no jump');
process.exit(jumps ? 1 : 0);
