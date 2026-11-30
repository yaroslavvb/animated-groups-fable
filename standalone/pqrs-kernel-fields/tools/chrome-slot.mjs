// chrome-slot.mjs — machine-wide caps on the heavy processes (slots are counted on THIS Mac). Adapted from
// standalone/the-folding/tools/chrome-slot.mjs; the `chrome` pool is THE SAME folder as The Folding's, so the two
// pages together never run more than 2 local Chromes.
//   chrome       2 slots  a headless Chrome running on this Mac (CHROME_SLOTS overrides) — shared with The Folding
//   pqrs-mini    N slots  one Chrome of THIS page's pool on the mini (N = number of pool endpoints; slot i <-> endpoint i)
//
//   import { acquireSlot } from './chrome-slot.mjs';
//   const release = await acquireSlot('chrome');   try { ... } finally { release(); }      release.index = slot number
// Prefer tools/browser.mjs (openBrowser), which uses the mini pool first and falls back to a local slot.
//
// Slots are directories under the OS temp dir. A slot whose owner process is gone, or whose folder was not touched
// for 15 min, is reclaimed; a live owner touches its slot every minute, so a long session keeps it.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const POOLS = { chrome: Number(process.env.CHROME_SLOTS || 2), 'pqrs-mini': 5 };
const STALE_MS = 15 * 60 * 1000;

function tryTake(DIR, i) {
  const p = path.join(DIR, 'slot-' + i);
  try {
    fs.mkdirSync(p);
    fs.writeFileSync(path.join(p, 'pid'), String(process.pid));
    let released = false;
    const beat = setInterval(() => { try { const now = new Date(); fs.utimesSync(p, now, now); } catch { /* gone */ } }, 60e3);
    beat.unref();
    const release = () => {
      if (released) return;
      released = true;
      clearInterval(beat);
      try { fs.rmSync(p, { recursive: true, force: true }); } catch { /* ignore */ }
    };
    release.index = i;
    process.on('exit', release);
    process.on('SIGINT', () => { release(); process.exit(130); });
    process.on('SIGTERM', () => { release(); process.exit(143); });
    return release;
  } catch {
    try {
      const st = fs.statSync(p);
      let pid = 0;
      try { pid = Number(fs.readFileSync(path.join(p, 'pid'), 'utf8')); } catch { /* being written */ }
      let alive = false;
      if (pid) { try { process.kill(pid, 0); alive = true; } catch { alive = false; } }
      if ((pid && !alive) || Date.now() - st.mtimeMs > STALE_MS) fs.rmSync(p, { recursive: true, force: true });
    } catch { /* slot vanished meanwhile */ }
    return null;
  }
}

/** Wait for a free slot of `pool` (n overrides the pool size). With { wait: false } returns null at once if none is free. */
export async function acquireSlot(pool = 'chrome', n = undefined, { wait = true } = {}) {
  const N = n || POOLS[pool] || 1;
  const DIR = path.join(os.tmpdir(), 'the-folding-slots-' + pool);   // the prefix is The Folding's on purpose (shared `chrome`)
  fs.mkdirSync(DIR, { recursive: true });
  let waitedLog = 0;
  const t0 = Date.now();
  for (;;) {
    for (let i = 0; i < N; i++) {
      const r = tryTake(DIR, i);
      if (r) return r;
    }
    if (!wait) return null;
    if (Date.now() - t0 > (waitedLog + 1) * 30000) { waitedLog++; console.error(`[slots] waiting for a free ${pool} slot (${waitedLog * 30} s)`); }
    await new Promise((r) => setTimeout(r, 300 + Math.random() * 500));
  }
}

export function acquireChromeSlot() { return acquireSlot('chrome'); }
