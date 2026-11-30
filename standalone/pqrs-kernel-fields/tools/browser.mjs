// browser.mjs — one door to a headless Chrome for every tool and script of the "PQRS kernel fields" job.
// (Adapted from standalone/the-folding/tools/browser.mjs.)
//
//   import { openBrowser } from '/Users/yaroslavvb/git/agf-pqrs-kernel/standalone/pqrs-kernel-fields/tools/browser.mjs';
//   const B = await openBrowser();                 // { browser, where: 'mini'|'local', url(relPath), close() }
//   try {
//     const page = await B.browser.newPage({ viewport: { width: 1280, height: 900 } });
//     await page.goto(B.url('docs/pqrs-visualizations/poincare-series.html#k=3333'));   // a path of the WORKTREE
//     ...
//   } finally { await B.close(); }
//
// Where it runs: this page's pool of Chromes on the mini (tools/remote/start-pool.sh; hardware WebGL2, Apple M4)
// when one of its slots is free, else a Chrome on this Mac (2 slots machine-wide, shared with The Folding's tools).
// Pages are served from THIS Mac's files by a small static server whose root is the worktree root, so any page of
// the worktree opens and is always current; the mini's Chrome reaches that server through an ssh reverse tunnel, and
// this script reaches the mini's Chrome through a forward tunnel (the two machines' firewalls block direct
// connections; nothing listens on the network). A page on the internet opens by its own https URL.
//   PQRS_BROWSER=local   force a Chrome on this Mac          PQRS_BROWSER=mini   never fall back (wait for a mini slot)
// If the pool on the mini is dead (it stops by itself after 60 idle minutes or 6 hours) the first caller restarts
// it, under a lock; a pool that is alive is never restarted from here.
//
// ONE browser per agent: call openBrowser once, make as many pages / contexts as you need, close it.

import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { acquireSlot } from './chrome-slot.mjs';

export const PLAYWRIGHT = process.env.PLAYWRIGHT_MJS ||
  '/Users/yaroslavvb/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
export const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export const CHROME_ARGS = ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--hide-scrollbars'];

const here = path.dirname(fileURLToPath(import.meta.url));
/** The worktree root: the static server's root. */
export const ROOT = path.resolve(here, '../../..');
const POOL_FILE = path.join(here, '.mini-pool.json');
const START_POOL = path.join(here, 'remote/start-pool.sh');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
  '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.mp4': 'video/mp4',
};

function staticServer(root) {
  const server = http.createServer((req, res) => {
    let p;
    try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
    if (p === '/__ping') { res.writeHead(200, { 'Content-Type': 'text/plain' }).end('pong'); return; }
    if (p === '/favicon.ico') { res.writeHead(204).end(); return; }
    if (p.endsWith('/')) p += 'index.html';
    const f = path.join(root, p);
    if (!f.startsWith(root)) { res.writeHead(403).end(); return; }
    fs.readFile(f, (err, buf) => {
      if (err) { res.writeHead(404).end('not found'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(buf);
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port })));
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

function canConnect(port) {
  return new Promise((resolve) => {
    const c = net.connect(port, '127.0.0.1');
    c.once('connect', () => { c.destroy(); resolve(true); });
    c.once('error', () => resolve(false));
  });
}

function readPool() {
  try {
    const p = JSON.parse(fs.readFileSync(POOL_FILE, 'utf8'));
    return p && Array.isArray(p.endpoints) && p.endpoints.length ? p : null;
  } catch { return null; }
}

/** Is the pool process of `pool` alive on the mini? null if the mini cannot be asked. */
function poolAlive(pool) {
  const r = spawnSync('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', 'mini', `kill -0 ${Number(pool.pid)} 2>/dev/null && echo alive || echo dead`], { encoding: 'utf8', timeout: 15000 });
  if (r.status !== 0) return null;
  return /alive/.test(r.stdout);
}

/** Restart the pool if (and only if) it is missing or dead. One caller at a time; returns the pool to use, or null. */
async function revivePool(tried, say) {
  const lock = path.join(os.tmpdir(), 'pqrs-kernel-pool-restart.lock');
  const t0 = Date.now();
  for (;;) {
    try { fs.mkdirSync(lock); break; } catch {
      try { if (Date.now() - fs.statSync(lock).mtimeMs > 120e3) fs.rmdirSync(lock); } catch { /* gone */ }
      if (Date.now() - t0 > 150e3) return null;
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  try {
    const now = readPool();
    if (now && (!tried || now.started !== tried.started)) return now;       // someone else restarted it meanwhile
    if (now) { const alive = poolAlive(now); if (alive !== false) return null; }  // alive (or unknown): not ours to restart
    say('the pool on the mini is not running: starting it (5 browsers, 6 h, idle 60 min)');
    const r = spawnSync('bash', [START_POOL, '5', '6', '60'], { encoding: 'utf8', timeout: 110e3 });
    if (r.status !== 0) { say('start-pool failed: ' + String(r.stderr || r.stdout || '').trim().slice(0, 200)); return null; }
    return readPool();
  } finally { try { fs.rmdirSync(lock); } catch { /* gone */ } }
}

async function tunnel(remoteWsPort, localServerPort) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const L = await freePort();
    const R = 20000 + Math.floor(Math.random() * 30000);
    const ssh = spawn('ssh', ['-N', '-o', 'BatchMode=yes', '-o', 'ExitOnForwardFailure=yes', '-o', 'ConnectTimeout=8',
      '-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=3',
      '-L', `${L}:127.0.0.1:${remoteWsPort}`, '-R', `${R}:127.0.0.1:${localServerPort}`, 'mini'],
      { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '', exited = false;
    ssh.stderr.on('data', (d) => { err += d; });
    ssh.on('exit', () => { exited = true; });
    const t0 = Date.now();
    while (!exited && Date.now() - t0 < 10000) {
      if (await canConnect(L)) return { ssh, L, R };
      await new Promise((r) => setTimeout(r, 100));
    }
    try { ssh.kill(); } catch { /* gone */ }
    if (!/remote port forwarding failed|Address already in use/i.test(err)) throw new Error('ssh tunnel failed: ' + err.trim().slice(0, 200));
  }
  throw new Error('ssh tunnel: no free remote port');
}

async function connectMini(pool, port, wait) {
  const release = await acquireSlot('pqrs-mini', pool.endpoints.length, { wait });
  if (!release) return null;
  let tun = null;
  try {
    const ep = new URL(pool.endpoints[release.index]);
    tun = await tunnel(ep.port, port);
    const { chromium } = await import(PLAYWRIGHT);
    const browser = await chromium.connect(`ws://127.0.0.1:${tun.L}${ep.pathname}`, { timeout: 15000 });
    // the forward tunnel is up; make sure the reverse one serves pages before handing the browser out
    const base = `http://127.0.0.1:${tun.R}/`;
    const ctx = await browser.newContext();
    let ok = false;
    for (let i = 0; i < 40 && !ok; i++) {
      try { ok = (await ctx.request.get(base + '__ping', { timeout: 2000 })).ok(); } catch { /* not yet */ }
      if (!ok) await new Promise((r) => setTimeout(r, 150));
    }
    await ctx.close();
    if (!ok) { try { await browser.close(); } catch { /* gone */ } throw new Error('reverse tunnel did not serve'); }
    return { browser, base, tun, release };
  } catch (e) {
    if (tun) { try { tun.ssh.kill(); } catch { /* gone */ } }
    release();
    throw e;
  }
}

/**
 * Open the one browser of this run.
 *   root   folder served over http (default: the worktree root)
 *   where  'auto' (mini pool, else local) | 'mini' | 'local'   (default: PQRS_BROWSER or 'auto')
 * Returns { browser, where, url(rel), close() }; url('docs/x.html#h') is the address of a file under root, and an
 * address that already starts with http(s):// is returned as it is.
 */
export async function openBrowser({ root = ROOT, where = process.env.PQRS_BROWSER || 'auto', quiet = false } = {}) {
  const say = (m) => { if (!quiet) console.error('[browser] ' + m); };
  root = path.resolve(root);
  const { server, port } = await staticServer(root);
  const mk = (base) => (rel = '') => (/^https?:\/\//.test(rel) ? rel : base + String(rel).replace(/^\//, ''));

  if (where !== 'local') {
    let pool = readPool(), lastErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!pool) { pool = await revivePool(null, say); if (!pool) break; }
      try {
        const m = await connectMini(pool, port, where === 'mini');
        if (!m) { lastErr = new Error('all ' + pool.endpoints.length + ' mini browsers are in use'); break; }
        let closed = false;
        return {
          browser: m.browser, where: 'mini', url: mk(m.base),
          close: async () => {
            if (closed) return; closed = true;
            try { await m.browser.close(); } catch { /* gone */ }
            try { m.tun.ssh.kill(); } catch { /* gone */ }
            server.close(); m.release();
          },
        };
      } catch (e) {
        lastErr = e;
        if (attempt === 0) { const p2 = await revivePool(pool, say); if (p2) { pool = p2; continue; } }
        break;
      }
    }
    if (where === 'mini') { server.close(); throw lastErr || new Error('no mini pool: run bash tools/remote/start-pool.sh'); }
    say('mini pool unavailable (' + String((lastErr && lastErr.message) || 'no pool').slice(0, 160) + '); using a Chrome on this Mac');
  }

  const release = await acquireSlot('chrome');
  let browser;
  try {
    const { chromium } = await import(PLAYWRIGHT);
    browser = await chromium.launch({ executablePath: CHROME, headless: true, args: CHROME_ARGS });
  } catch (e) { release(); server.close(); throw e; }
  let closed = false;
  return {
    browser, where: 'local', url: mk(`http://127.0.0.1:${port}/`),
    close: async () => {
      if (closed) return; closed = true;
      try { await browser.close(); } catch { /* gone */ }
      server.close(); release();
    },
  };
}

/** What draws WebGL2 in this browser: { webgl2, renderer, vendor, float (EXT_color_buffer_float), maxTex }. */
export async function gpuInfo(page) {
  return page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return { webgl2: false };
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      webgl2: true,
      renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
      float: !!gl.getExtension('EXT_color_buffer_float'), maxTex: gl.getParameter(gl.MAX_TEXTURE_SIZE),
      version: gl.getParameter(gl.VERSION), glsl: gl.getParameter(gl.SHADING_LANGUAGE_VERSION),
    };
  });
}
