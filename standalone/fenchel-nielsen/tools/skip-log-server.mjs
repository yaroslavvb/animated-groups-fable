#!/usr/bin/env node
// skip-log-server.mjs — lightweight zero-dependency collector & leaderboard server for Fenchel-Nielsen skip telemetry.
//
// Usage:
//   node tools/skip-log-server.mjs --port 31089 --host 0.0.0.0 --file ~/.cache/fn-skip-log.jsonl
//
// Point any device (Mac, iPad, Android) to the collector by opening Fenchel-Nielsen once with:
//   ...?skiplog=http://<tailscale-host>:31089/log
// (The endpoint persists in localStorage until cleared with `?skiplog=off`.)
//
// Endpoints:
//   POST /log        — accepts JSON skip episode (application/json or text/plain for zero-preflight sendBeacon)
//   GET  /reports    — JSON `{ totalSkips, episodes, byView, recent }` (optional `?sig=*432&limit=100`)
//   GET  /           — live dark HTML leaderboard grouped by orbifold / print / chart / device
//   POST /clear      — clears stored skip log (requires `?confirm=1`)

import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { summarizeSkipReports } from '../src/skip-log.js';

const MAX_BODY_BYTES = 32 * 1024;
const MAX_MEM_ENTRIES = 5000;

function defaultLogPath() {
  return path.join(os.homedir(), '.cache', 'fn-skip-log.jsonl');
}

function loadJsonl(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return [];
  const raw = fs.readFileSync(filePath, 'utf8');
  const out = [];
  for (const line of raw.split('\n')) {
    const s = line.trim();
    if (!s) continue;
    try {
      const obj = JSON.parse(s);
      if (obj && typeof obj === 'object') out.push(obj);
    } catch {
      // skip malformed line
    }
  }
  return out.slice(-MAX_MEM_ENTRIES);
}

function escHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}

function renderHtml(summary, recent, hostHint) {
  const rows = summary.byView.map((g) => {
    const acts = Object.entries(g.actions || {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}(${v})`).join(', ');
    const causes = Object.entries(g.causes || {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join(', ');
    const ago = g.lastTs ? new Date(g.lastTs).toISOString().replace('T', ' ').slice(0, 19) : '';
    return `<tr>
      <td><code>${escHtml(g.sig)}</code></td>
      <td>${escHtml(g.print)}</td>
      <td>${escHtml(g.chart)}</td>
      <td>${escHtml(g.deviceClass)}</td>
      <td class="num hot">${g.skips}</td>
      <td class="num">${g.episodes}</td>
      <td class="num">${g.maxHandoverMs ? g.maxHandoverMs.toFixed(1) + ' ms' : '-'}</td>
      <td>${escHtml(acts || '-')}</td>
      <td>${escHtml(causes || '-')}</td>
      <td class="dim">${escHtml(ago)}</td>
    </tr>`;
  }).join('\n');

  const recentRows = recent.slice(-40).reverse().map((r) => {
    const ts = r.ts ? new Date(r.ts).toISOString().replace('T', ' ').slice(0, 19) : '';
    const dev = r.device ? `${r.device.deviceClass || '?'} ${r.device.vp || ''} @${r.device.dpr || 1}x` : '?';
    return `<tr>
      <td class="dim">${escHtml(ts)}</td>
      <td><code>${escHtml(r.sig)}</code></td>
      <td>${escHtml(r.print)}/${escHtml(r.chart)}</td>
      <td class="num hot">${r.skips}</td>
      <td class="num">${r.fps || 0}/${r.hz || 0}</td>
      <td class="num">${r.maxHandoverMs ? r.maxHandoverMs.toFixed(1) : '-'}</td>
      <td>${escHtml((r.actions || []).join(', ') || '-')}</td>
      <td class="dim">${escHtml(dev)}${r.device && r.device.gpu ? ' · ' + escHtml(r.device.gpu) : ''}</td>
    </tr>`;
  }).join('\n');

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Fenchel-Nielsen Skip Log</title>
<style>
  body { background:#0b1214; color:#dceae8; font:14px/1.45 -apple-system,BlinkMacSystemFont,Segoe UI,sans-serif; margin:0; padding:24px; }
  h1,h2 { font-weight:600; margin:0 0 12px; color:#f2fbfa; }
  h2 { margin-top:28px; font-size:16px; color:#9ec5c0; }
  .meta { color:#88aba6; margin-bottom:18px; }
  code { background:#132125; padding:2px 6px; border-radius:4px; color:#7de2d1; font-family:ui-monospace,SFMono-Regular,Menlo,monospace; }
  table { width:100%; border-collapse:collapse; background:#0f191c; border-radius:8px; overflow:hidden; margin-top:8px; }
  th,td { padding:8px 10px; border-bottom:1px solid #1b2c31; text-align:left; font-size:13px; }
  th { background:#132226; color:#9ec5c0; font-weight:600; }
  .num { text-align:right; font-variant-numeric:tabular-nums; }
  .hot { color:#ff9f5a; font-weight:600; }
  .dim { color:#7a9995; }
</style></head><body>
  <h1>Fenchel–Nielsen Skip Telemetry</h1>
  <div class="meta">Total skips logged: <strong>${summary.totalSkips}</strong> across <strong>${summary.episodes}</strong> episodes · JSON API: <a style="color:#7de2d1" href="/reports">/reports</a></div>
  <div class="meta">Connect any browser once: append <code>?skiplog=http://${escHtml(hostHint)}/log</code> (disconnect with <code>?skiplog=off</code>).</div>
  <h2>Leaderboard by Orbifold / Print / Chart / Device</h2>
  <table><thead><tr><th>Orbifold</th><th>Print</th><th>Chart</th><th>Device</th><th class="num">Skips</th><th class="num">Episodes</th><th class="num">Max HO</th><th>Actions</th><th>Causes</th><th>Last Seen (UTC)</th></tr></thead>
  <tbody>${rows || '<tr><td colspan="10" class="dim">No skips logged yet.</td></tr>'}</tbody></table>
  <h2>Recent Episodes (newest first)</h2>
  <table><thead><tr><th>Time (UTC)</th><th>Orbifold</th><th>View</th><th class="num">Skips</th><th class="num">fps/Hz</th><th class="num">Max HO</th><th>Actions</th><th>Device / GPU</th></tr></thead>
  <tbody>${recentRows || '<tr><td colspan="8" class="dim">No episodes yet.</td></tr>'}</tbody></table>
</body></html>`;
}

export function createSkipLogServer({ filePath = defaultLogPath() } = {}) {
  const entries = loadJsonl(filePath);
  if (filePath) fs.mkdirSync(path.dirname(filePath), { recursive: true });

  const server = http.createServer((req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method === 'POST' && url.pathname === '/log') {
      let body = '';
      let tooBig = false;
      req.setEncoding('utf8');
      req.on('data', (chunk) => {
        body += chunk;
        if (body.length > MAX_BODY_BYTES) { tooBig = true; req.destroy(); }
      });
      req.on('end', () => {
        if (tooBig) return;
        try {
          const parsed = JSON.parse(body);
          if (!parsed || typeof parsed !== 'object' || !(Number(parsed.skips) > 0)) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: 'skips must be > 0' }));
            return;
          }
          const rec = {
            ...parsed,
            receivedAt: Date.now(),
            remoteAddr: req.socket.remoteAddress || '',
          };
          entries.push(rec);
          if (entries.length > MAX_MEM_ENTRIES) entries.splice(0, entries.length - MAX_MEM_ENTRIES);
          if (filePath) fs.appendFileSync(filePath, JSON.stringify(rec) + '\n', 'utf8');
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, count: entries.length }));
        } catch {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'invalid json' }));
        }
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/clear' && url.searchParams.get('confirm') === '1') {
      entries.length = 0;
      if (filePath && fs.existsSync(filePath)) fs.writeFileSync(filePath, '', 'utf8');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    if (req.method === 'GET' && url.pathname === '/reports') {
      const sigFilter = url.searchParams.get('sig');
      const limit = Math.max(1, Math.min(2000, Number(url.searchParams.get('limit')) || 200));
      const filtered = sigFilter ? entries.filter((e) => e.sig === sigFilter) : entries;
      const summary = summarizeSkipReports(filtered);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ...summary, recent: filtered.slice(-limit) }));
      return;
    }

    if (req.method === 'GET' && url.pathname === '/') {
      const summary = summarizeSkipReports(entries);
      const hostHint = req.headers.host || 'm5:31089';
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(renderHtml(summary, entries, hostHint));
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'not found' }));
  });

  return { server, entries };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const args = process.argv.slice(2);
  let port = 31089;
  let host = '0.0.0.0';
  let filePath = defaultLogPath();
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--port' && args[i + 1]) port = Number(args[++i]);
    else if (args[i] === '--host' && args[i + 1]) host = args[++i];
    else if (args[i] === '--file' && args[i + 1]) filePath = args[++i];
  }
  const { server } = createSkipLogServer({ filePath });
  server.listen(port, host, () => {
    console.log(`Fenchel-Nielsen skip-log collector listening on http://${host}:${port}/ (file: ${filePath})`);
  });
}
