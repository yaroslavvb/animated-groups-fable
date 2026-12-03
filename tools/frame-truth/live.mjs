#!/usr/bin/env node
// live.mjs: the recorder, live, for a page to listen to.
//
// Runs `gtcap stream` (it follows the code strip on screen and reports every refresh where the
// cadence broke) and serves its events as Server-Sent Events on 127.0.0.1, so
// docs/120hz-sync-test-fable.html can show what the screen really did while you watch it:
// press "Screen check" on the page once this is running. It also serves that page itself at
// http://127.0.0.1:8947/ : opened from there, the browser has no permission to ask for (from the
// Pages copy, Chrome asks once whether the page may access other apps and services on this device).
//
//   node tools/frame-truth/live.mjs [--display builtin|main|ID] [--port 8947] [--allow-origin ORIGIN]
//
// A browser cannot do this by itself: Chrome's own screen capture delivers about 95 to 107 of
// the 120 frames a second, and a frame the capture missed looks exactly like a frame the
// display skipped.
//
// Only loopback is listened on, and only pages from the listed origins may read the stream.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const here = path.dirname(new URL(import.meta.url).pathname);
const args = process.argv.slice(2);
const arg = (name, dflt) => { const i = args.indexOf(name); return i >= 0 && i + 1 < args.length ? args[i + 1] : dflt; };
const port = Number(arg('--port', '8947'));
const allowed = ['https://yaroslavvb.github.io', ...args.flatMap((a, i) => (a === '--allow-origin' && args[i + 1] ? [args[i + 1]] : []))];
const originOk = (o) => !o || o === 'null' || allowed.includes(o) || /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(o) || /^https?:\/\/[a-z0-9.-]+\.ts\.net(:\d+)?$/.test(o);

const gtcap = path.join(here, 'gtcap');
if (!fs.existsSync(gtcap) || fs.statSync(gtcap).mtimeMs < fs.statSync(path.join(here, 'gtcap.swift')).mtimeMs) {
  console.error('building gtcap…');
  execFileSync('swiftc', ['-O', '-o', gtcap, path.join(here, 'gtcap.swift')], { stdio: 'inherit' });
}
const info = JSON.parse(execFileSync(gtcap, ['displays'], { encoding: 'utf8' }));
if (!info.canRecord) { console.error('no Screen Recording permission for this process (System Settings → Privacy & Security → Screen & System Audio Recording)'); process.exit(2); }
const want = arg('--display', '');
const disp = want === 'builtin' ? info.displays.find((d) => d.builtin) : want === 'main' ? info.displays.find((d) => d.main) : want ? info.displays.find((d) => String(d.id) === want) : null;
if (want && !disp) { console.error('no such display: ' + want); process.exit(2); }

const clients = new Set();
let last = { start: null, stats: null, state: 'starting' };
let totals = { events: 0, lost: 0, conf: 0 };
const send = (res, obj) => res.write('data: ' + JSON.stringify(obj) + '\n\n');
const broadcast = (obj) => { for (const res of clients) send(res, obj); };

const rec = spawn(gtcap, ['stream', ...(disp ? ['--display', String(disp.id)] : [])], { stdio: ['ignore', 'pipe', 'inherit'] });
let buf = '';
rec.stdout.on('data', (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line) continue;
    let m;
    try { m = JSON.parse(line); } catch { continue; }
    if (m.t === 'start') { last.start = m; last.state = 'running'; console.log(`following the strip on display ${m.display} (${(1000 / m.refreshMs).toFixed(0)} Hz)`); }
    else if (m.t === 'stats') { last.stats = m; totals = { events: m.events, lost: m.lost, conf: m.conf }; }
    else if (m.t === 'lost' || m.t === 'notfound' || m.t === 'nodisplay') {
      if (last.state !== m.t) console.log(m.t === 'nodisplay' ? 'no display to record (screen locked or asleep)' : m.t === 'notfound' ? 'code strip not on screen: open the page and keep the strip uncovered' : 'strip lost; looking again');
      last.state = m.t;
    }
    broadcast(m);
  }
});
rec.on('close', (code) => { console.error('gtcap stopped (' + code + ')'); process.exit(code || 0); });

http.createServer((req, res) => {
  const origin = req.headers.origin;
  const cors = originOk(origin) ? { 'Access-Control-Allow-Origin': origin || '*', 'Vary': 'Origin', 'Access-Control-Allow-Private-Network': 'true' } : {};
  if (req.method === 'OPTIONS') {
    res.writeHead(originOk(origin) ? 204 : 403, { ...cors, 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Allow-Headers': '*', 'Access-Control-Max-Age': '600' });
    res.end();
    return;
  }
  if (!originOk(origin)) { res.writeHead(403); res.end('origin not allowed'); return; }
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/events') {
    res.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'Connection': 'keep-alive' });
    res.write('retry: 1000\n\n');
    send(res, { t: 'hello', state: last.state });
    if (last.start && last.state === 'running') send(res, last.start);
    if (last.stats) send(res, last.stats);
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }
  if (u.pathname === '/status') {
    res.writeHead(200, { ...cors, 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ state: last.state, start: last.start, stats: last.stats, clients: clients.size }));
    return;
  }
  // The fork page and the pages it links to, straight from the repository's docs folder.
  const served = {
    '/': '120hz-sync-test-fable.html',
    '/120hz-sync-test-fable.html': '120hz-sync-test-fable.html',
    '/120hz-sync-fable-coi-sw.js': '120hz-sync-fable-coi-sw.js',
    '/120hz-sync-test.html': '120hz-sync-test.html',
    '/120hz-sync-guide.html': '120hz-sync-guide.html',
    '/reports/120hz-shown-frames-report.html': 'reports/120hz-shown-frames-report.html',
    '/reports/120hz-microjerks-report.html': 'reports/120hz-microjerks-report.html',
  };
  const file = served[u.pathname];
  if (file && req.method === 'GET') {
    const full = path.join(here, '..', '..', 'docs', file);
    if (fs.existsSync(full)) {
      res.writeHead(200, { 'Content-Type': file.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      fs.createReadStream(full).pipe(res);
      return;
    }
  }
  res.writeHead(404, cors);
  res.end('frame-truth live: / (the sync test page), /events (Server-Sent Events), /status');
}).listen(port, '127.0.0.1', () => {
  console.log(`frame-truth live: open http://127.0.0.1:${port}/ and press "Screen check" (the Pages copy of the page works too; Chrome then asks once for permission)`);
});

let shownLast = 0;
setInterval(() => {
  if (last.state !== 'running' || !last.stats) return;
  const s = last.stats;
  console.log(`${new Date().toTimeString().slice(0, 8)}  shown ${((s.shown - shownLast) / 5).toFixed(1)}/s  off-cadence refreshes ${totals.events} (${totals.conf} with idle notice)  frames never shown ${totals.lost}  pages listening ${clients.size}`);
  shownLast = s.shown;
}, 5000);

const stop = () => { try { rec.kill(); } catch { /* gone */ } process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
