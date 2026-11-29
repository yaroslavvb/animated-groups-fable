// check.mjs — the page's controls, in a headless browser: Play once then back, pause, reset, the keyboard, and
// that nothing overflows a narrow screen.
//
//   node check.mjs [url]                 Chrome (default: the index.html beside this file)
//   BROWSER=webkit node check.mjs [url]  Safari's engine, where Playwright's WebKit is installed (the M5; README)
//
// Playwright is not a dependency of the repo: it is taken from the Codex runtime, or from PLAYWRIGHT_MJS.
const PW = process.env.PLAYWRIGHT_MJS || `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const { chromium, webkit } = await import(PW);
const url = process.argv[2] || new URL('./index.html', import.meta.url).href;
const WEBKIT = process.env.BROWSER === 'webkit';
const TAB = WEBKIT ? 'Alt+Tab' : 'Tab';   // Safari's Tab skips buttons unless Option is held
const b = WEBKIT ? await webkit.launch() : await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
console.log('browser:', b.browserType().name(), b.version());
const pg = await b.newPage({ viewport: { width: 1200, height: 960 } });
const errs = []; pg.on('pageerror', (e) => errs.push(String(e))); pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await pg.goto(url); await pg.waitForTimeout(300);
let fails = 0;
const ok = (name, cond, extra = '') => { if (!cond) fails++; console.log((cond ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const st = (id) => pg.evaluate((id) => { const e = document.getElementById(id); return { state: e.dataset.state, label: e.getAttribute('aria-label'), title: e.title, svg: !!e.querySelector('svg') }; }, id);
const dim = (id) => pg.getAttribute('#' + id, 'aria-disabled');
const T = () => pg.evaluate(() => window.__twist.t), J = () => pg.evaluate(() => window.__twist.j);
const until = async (fn, ms = 12000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await pg.waitForTimeout(50); } return false; };

// --- at rest
ok('twist button starts as play', (await st('play')).state === 'play' && (await st('play')).svg);
ok('unfold button starts as play', (await st('jplay')).state === 'play');
ok('both resets dimmed at the start', (await dim('reset')) === 'true' && (await dim('jreset')) === 'true');

// --- unfold: forward once, stop, reverse button, back once, stop
await pg.click('#jplay'); await pg.waitForTimeout(150);
ok('unfold shows pause while it runs', (await st('jplay')).state === 'pause', JSON.stringify(await st('jplay')));
ok('unfold reset is live while it runs', (await dim('jreset')) === 'false');
const t0 = Date.now();
ok('unfold reaches the end and stops', await until(async () => (await st('jplay')).state !== 'pause'), `after ${((Date.now() - t0) / 1000).toFixed(1)} s`);
ok('unfold is at the end', Math.abs((await J()) - 1) < 1e-9, String(await J()));
let s = await st('jplay');
ok('unfold button is now reverse play', s.state === 'back' && /backwards/.test(s.label), JSON.stringify(s));
await pg.waitForTimeout(500);
ok('unfold stays at the end (no loop)', Math.abs((await J()) - 1) < 1e-9 && (await st('jplay')).state === 'back');
await pg.click('#jplay'); await pg.waitForTimeout(600);
const mid = await J();
ok('reverse runs backwards', mid < 0.95 && mid > 0.5, String(mid));
ok('unfold returns to the start and stops', await until(async () => (await st('jplay')).state !== 'pause'));
s = await st('jplay');
ok('unfold back at 0, button is forward play again', Math.abs(await J()) < 1e-9 && s.state === 'play' && s.label === 'Play the unfolding', JSON.stringify(s));
ok('unfold reset dimmed again at the start', (await dim('jreset')) === 'true');

// --- pause in the middle keeps the direction
await pg.click('#jplay'); await pg.waitForTimeout(700); await pg.click('#jplay');
const p1 = await J(); await pg.waitForTimeout(300); const p2 = await J();
ok('pause holds the value', p1 === p2 && p1 > 0.03 && p1 < 0.5, String(p1));
ok('paused going forward: button shows forward', (await st('jplay')).state === 'play');
await pg.click('#jplay'); await pg.waitForTimeout(300); const p3 = await J(); await pg.click('#jplay');
ok('resumes forward from where it was', p3 > p2, `${p2} -> ${p3}`);

// --- reset: to the start, forward
await pg.evaluate(() => window.__twist.setJourney(1)); await pg.waitForTimeout(50);
ok('set to the end by hand: button shows reverse', (await st('jplay')).state === 'back');
await pg.evaluate(() => window.__twist.setJourney(0.6)); await pg.waitForTimeout(50);
ok('in between it keeps the direction (reverse)', (await st('jplay')).state === 'back');
await pg.click('#jreset'); await pg.waitForTimeout(50);
ok('reset: unfold at 0', Math.abs(await J()) < 1e-9, String(await J()));
ok('reset: direction forward', (await st('jplay')).state === 'play');
ok('reset: slider thumb at the beginning', (await pg.inputValue('#j')) === '0');
// reset while running
await pg.click('#jplay'); await pg.waitForTimeout(400); await pg.click('#jreset'); await pg.waitForTimeout(300);
ok('reset while running: stopped at 0, forward', Math.abs(await J()) < 1e-9 && (await st('jplay')).state === 'play');

// --- the slider moved by hand to the end
await pg.evaluate(() => { const e = document.getElementById('j'); e.value = '1'; e.dispatchEvent(new Event('input', { bubbles: true })); });
ok('slider dragged to the end: reverse', (await st('jplay')).state === 'back' && Math.abs((await J()) - 1) < 1e-9);
await pg.evaluate(() => { const e = document.getElementById('j'); e.value = '0'; e.dispatchEvent(new Event('input', { bubbles: true })); });
ok('slider dragged to the start: forward', (await st('jplay')).state === 'play');

// --- twist: the same behaviour
await pg.evaluate(() => window.__twist.set(0.9)); await pg.click('#play'); await pg.waitForTimeout(150);
ok('twist shows pause while it runs', (await st('play')).state === 'pause');
ok('twist reaches 1 and stops', await until(async () => (await st('play')).state !== 'pause', 4000));
s = await st('play');
ok('twist at 1, button is reverse play', Math.abs((await T()) - 1) < 1e-9 && s.state === 'back' && /backwards/.test(s.label), JSON.stringify(s));
await pg.waitForTimeout(600);
ok('twist stays at 1 (no loop)', Math.abs((await T()) - 1) < 1e-9);
await pg.click('#play'); await pg.waitForTimeout(500); const tm = await T(); await pg.click('#play');
ok('twist plays in reverse', tm < 0.99 && tm > 0.9, String(tm));
await pg.evaluate(() => window.__twist.set(0.08)); await pg.click('#play');
ok('twist returns to 0 and stops', await until(async () => (await st('play')).state !== 'pause', 4000));
ok('twist at 0, button forward', Math.abs(await T()) < 1e-9 && (await st('play')).state === 'play');
await pg.evaluate(() => window.__twist.set(1)); await pg.waitForTimeout(50);
ok('twist reset live away from the start', (await dim('reset')) === 'false');
await pg.click('#reset'); await pg.waitForTimeout(50);
ok('twist reset: 0, forward, slider at the beginning', Math.abs(await T()) < 1e-9 && (await st('play')).state === 'play' && (await pg.inputValue('#t')) === '0' && (await dim('reset')) === 'true');

// --- both at once
await pg.click('#play'); await pg.click('#jplay'); await pg.waitForTimeout(500);
const both = [await T(), await J()];
ok('the two run together', both[0] > 0.02 && both[1] > 0.02, JSON.stringify(both));
await pg.click('#reset'); await pg.click('#jreset'); await pg.waitForTimeout(100);
ok('both reset', Math.abs(await T()) < 1e-9 && Math.abs(await J()) < 1e-9);

// --- a link that opens at an end
await pg.goto(url + '#t=1&j=1'); await pg.reload(); await pg.waitForTimeout(300);
ok('opened at the ends: both buttons reverse', (await st('play')).state === 'back' && (await st('jplay')).state === 'back');
// --- keyboard
await pg.goto(url); await pg.reload(); await pg.waitForTimeout(200);
await pg.focus('#jplay'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(300); await pg.keyboard.press('Space'); const kj = await J();
ok('keyboard: Enter plays, Space pauses', kj > 0.01 && (await st('jplay')).state === 'play', String(kj));
await pg.keyboard.press(TAB); const foc = await pg.evaluate(() => document.activeElement.id);
ok('Tab goes from play to its reset', foc === 'jreset', foc);
await pg.keyboard.press('Enter'); await pg.waitForTimeout(50);
ok('keyboard reset keeps the focus and resets', Math.abs(await J()) < 1e-9 && (await pg.evaluate(() => document.activeElement.id)) === 'jreset');

// --- nothing wider than the screen, at four widths
for (const w of [320, 390, 768, 1200]) {
  const p2 = await b.newPage({ viewport: { width: w, height: 800 } });
  await p2.goto(url + '#t=0.3&j=0.6'); await p2.waitForTimeout(200);
  const over = await p2.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  ok(`no sideways overflow at ${w} px`, over === 0, String(over));
  await p2.close();
}
ok('WebGL is there', await pg.evaluate(() => !!document.getElementById('torus').getContext('webgl')));

console.log(fails ? `${fails} FAILED` : 'all passed', errs);
await b.close();
process.exit(fails || errs.length ? 1 : 0);
