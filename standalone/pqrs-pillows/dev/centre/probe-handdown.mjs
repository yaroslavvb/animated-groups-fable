// probe-handdown.mjs — when a link to a state does not arrive inside the viewer: what the content frame was
// navigated to, and when. Opens the link until it fails once (or `tries` times), in a browser of its own each time.
//   node dev/centre/probe-handdown.mjs <the page's url> [tries] [hash]
import { pathToFileURL } from 'node:url';
const PW = `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const { chromium } = await import(pathToFileURL(PW).href);
const top = process.argv[2], tries = Number(process.argv[3] || 30), hash = process.argv[4] || '#k=3333&tw=0.03&print=chain';
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--ignore-gpu-blocklist', '--enable-webgl'] });
let lost = 0, kept = 0;
const short = (u) => u.replace(/^https:\/\/[0-9a-f-]+\.spacesheep\.app/, '<content>').replace('https://spacesheep.dev', '<viewer>');
try {
  for (let n = 0; n < tries; n++) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }), page = await ctx.newPage(), t0 = Date.now(), log = [];
    const at = () => `${String(Date.now() - t0).padStart(5)} ms`;
    page.on('framenavigated', (f) => { if (f !== page.mainFrame()) log.push(`${at()} frame navigated: ${short(f.url())}`); else log.push(`${at()} viewer navigated: ${short(f.url())}`); });
    page.on('request', (r) => { if (r.isNavigationRequest() && r.frame() !== page.mainFrame()) log.push(`${at()} frame request: ${short(r.url())}`); });
    page.on('requestfailed', (r) => { if (r.isNavigationRequest()) log.push(`${at()} request FAILED (${r.failure() && r.failure().errorText}): ${short(r.url())}`); });
    await page.goto(top + hash, { waitUntil: 'load', timeout: 45000 });
    log.push(`${at()} viewer loaded`);
    // (asked every 250 ms, for 8 s at most, and the browser closed as soon as the state is there: openings follow
    // one another every second or two, as in the gate)
    let inside = null;
    for (let i = 0; i < 32; i++) {
      const F = page.frames().find((f) => /spacesheep\.app/.test(f.url()));
      inside = F ? await F.evaluate(() => ({ href: location.href.replace(/^https:\/\/[0-9a-f-]+\.spacesheep\.app/, '<content>'), state: window.__pqrs ? window.__pqrs.state().hash : null })).catch((e) => ({ error: String(e).slice(0, 80) })) : null;
      if (inside && inside.state && inside.state !== '#') break;
      await page.waitForTimeout(250);
    }
    const ok = inside && inside.state && inside.state !== '#';
    if (ok) kept++; else lost++;
    if (!ok || n === 0) { console.log(ok ? `--- opening ${n + 1}: arrived` : `--- opening ${n + 1}: LOST`); for (const l of log) console.log('   ' + l); console.log('   at the end: the viewer', short(page.url()), '| the frame', JSON.stringify(inside)); }
    await ctx.close();
    if (lost >= 2) break;
  }
  console.log(`${kept} arrived, ${lost} lost`);
} finally { await browser.close(); }
