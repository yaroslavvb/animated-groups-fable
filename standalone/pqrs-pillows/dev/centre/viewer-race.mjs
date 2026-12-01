// viewer-race.mjs — a link to a state, opened in a viewer that frames the page: does the state arrive?
// A stand-in for the viewer (a page with a frame): it hands its own #fragment down to the framed page DELAY ms
// after the frame has loaded, and takes {type: "ss-hash", hash} from it; "#" clears its fragment, as spacesheep's
// viewer does. A page that says "#" before the fragment has come down loses the link.
//   node dev/centre/viewer-race.mjs [built file ...]      (default: site/index.html)
import fs from 'node:fs';
import os from 'node:os';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const PW = `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const { chromium } = await import(pathToFileURL(PW).href);
const files = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!files.length) files.push(resolve(here, '../../site/index.html'));
const dir = fs.mkdtempSync(join(os.tmpdir(), 'pqrs-viewer-'));
const viewer = (pageUrl, delay) => `<!doctype html><meta charset="utf-8"><title>viewer</title>
<body style="margin:0"><iframe id="f" src="${pageUrl}" style="border:0;width:100vw;height:100vh"></iframe>
<script>
  window.__said = [];
  addEventListener('message', (e) => {
    if (!e.data || e.data.type !== 'ss-hash') return;
    window.__said.push(e.data.hash);
    history.replaceState(null, '', e.data.hash === '#' ? location.pathname : e.data.hash);
  });
  const f = document.getElementById('f');
  f.addEventListener('load', () => setTimeout(() => { window.__handed = location.hash; if (location.hash) f.src = f.src.split('#')[0] + location.hash; }, ${delay}), { once: true });
</script>`;
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--ignore-gpu-blocklist', '--enable-webgl', '--allow-file-access-from-files'] });
let bad = 0;
try {
  for (const file of files) {
    for (const delay of [0, 300, 1200]) {
      const html = join(dir, `viewer-${delay}.html`);
      fs.writeFileSync(html, viewer(pathToFileURL(resolve(file)).href, delay));
      const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
      await page.goto(pathToFileURL(html).href + '#k=2345&tw=0.21&print=chain', { waitUntil: 'load' });
      await page.waitForTimeout(delay + 2500);
      const F = page.frames().find((f) => f !== page.mainFrame());
      const inside = F ? await F.evaluate(() => ({ k: window.__pqrs.state().k, tw: window.__pqrs.state().tw, chain: window.__pqrs.chain() })).catch((e) => ({ error: String(e) })) : null;
      const outside = await page.evaluate(() => ({ hash: location.hash, said: window.__said, handed: window.__handed }));
      const ok = inside && inside.k === '2345' && Math.abs(inside.tw - 0.21) < 1e-9 && inside.chain;
      if (!ok) bad++;
      console.log(`${ok ? 'ok  ' : 'LOST'} ${file.split('/').slice(-2).join('/')}, the fragment handed down after ${delay} ms: the page shows ${JSON.stringify(inside)}; the viewer handed down ${JSON.stringify(outside.handed)}, heard ${JSON.stringify(outside.said)}, and now reads ${JSON.stringify(outside.hash)}`);
      await page.close();
    }
  }
} finally { await browser.close(); fs.rmSync(dir, { recursive: true, force: true }); }
process.exit(bad ? 1 : 0);
