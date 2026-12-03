#!/usr/bin/env node
// selftest.mjs: checks that need no screen. The CDP client attaches to a headless Chrome, the
// injected code strip draws what the decoders expect, and its trace comes back.
//   node selftest.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CDP, sleep } from './cdp.mjs';

const here = path.dirname(new URL(import.meta.url).pathname);
const chromeBin = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const port = 9300 + Math.floor(Math.random() * 600);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'frame-truth-selftest-'));
const chrome = spawn(chromeBin, ['--headless=new', '--user-data-dir=' + profile, '--remote-debugging-port=' + port, '--no-first-run', '--window-size=900,600',
  'data:text/html,' + encodeURIComponent('<!doctype html><title>selftest</title><body style="background:#223">hello')], { stdio: 'ignore' });
let failures = 0;
const check = (name, ok, detail = '') => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); if (!ok) failures++; };
try {
  const cdp = await CDP.connect(port);
  check('attached to Chrome', !!cdp.version.Browser, cdp.version.Browser);
  const t = await cdp.attachToPage('data:');
  await cdp.evaluate(t.sessionId, fs.readFileSync(path.join(here, 'code-strip.js'), 'utf8') + '\n;true');
  await sleep(700);
  // Read the strip's own pixels back and decode them with the recorder's rules.
  const r = await cdp.evaluate(t.sessionId, `(() => {
    const c = document.querySelector('canvas[aria-hidden]');
    const g = c.getContext('2d');
    const cell = c.height;
    const d = g.getImageData(0, 0, c.width, c.height).data;
    const px = (k) => { const o = ((cell >> 1) * c.width + Math.round(cell * (k + 0.5))) * 4; return [d[o], d[o + 1], d[o + 2]]; };
    const isM = (p) => p[0] > 95 && p[2] > 95 && p[1] < 70, isG = (p) => p[1] > 95 && p[0] < 70 && p[2] < 70;
    const finder = isM(px(0)) && isG(px(1)) && isM(px(2)) && isG(px(3)) && isG(px(24)) && isM(px(25));
    let bits = 0;
    for (let i = 0; i < 20; i++) { const p = px(4 + i); bits = (bits << 1) | ((p[0] + p[1] + p[2]) / 3 > 85 ? 1 : 0); }
    const v = bits >> 4;
    const chk = (~((v & 15) ^ ((v >> 4) & 15) ^ ((v >> 8) & 15) ^ ((v >> 12) & 15))) & 15;
    const n = window.__frameTruth.frame();
    return { finder, v, checkOk: (bits & 15) === chk, n, cssWidth: c.getBoundingClientRect().width };
  })()`);
  check('code strip: finder and tail cells', r.finder);
  check('code strip: check bits', r.checkOk);
  check('code strip: value is the current frame', r.v === (r.n & 0xffff) || r.v === ((r.n - 1) & 0xffff), 'decoded ' + r.v + ' frame ' + r.n);
  check('code strip: 208 CSS px wide', Math.abs(r.cssWidth - 208) < 1, String(r.cssWidth));
  const tr = await cdp.evaluate(t.sessionId, 'window.__frameTruth.trace()');
  check('trace', tr.raf.length === tr.n - tr.base + 1 && tr.raf.length > 20 && tr.raf[tr.raf.length - 1] > 0, tr.raf.length + ' frames');
  await cdp.send('Browser.close').catch(() => {});
  cdp.close();
} catch (e) {
  check('self test ran', false, e.message);
}
try { chrome.kill(); } catch { /* gone */ }
try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* leave it */ }
console.log(failures ? failures + ' FAILED' : 'ALL OK');
process.exit(failures ? 1 : 0);
