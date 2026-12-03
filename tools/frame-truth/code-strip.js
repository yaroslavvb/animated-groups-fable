// code-strip.js: a frame counter any page can wear, so a screen recording can tell which
// frames reached the screen.
//
// Adds a 208 x 8 CSS px canvas in the top-left corner of the viewport and redraws it once per
// animation frame: 4 finder cells (magenta, green, magenta, green), the low 16 bits of the
// frame number (most significant first), 4 check bits, 2 tail cells (green, magenta).
// tools/frame-truth/gtcap reads it off the composited screen; measure.mjs --inject adds it to a
// page that does not draw one itself.
//
// The strip is drawn in the page's own requestAnimationFrame cycle, so it stands for frames the
// main thread produced. A canvas driven from a worker (OffscreenCanvas) has its own cadence.
//
// window.__frameTruth.trace() returns the rAF timestamps of the last 32768 frames.
(() => {
  'use strict';
  if (window.__frameTruth) return;
  const CELLS = 26, CELL_CSS = 8, CAP = 1 << 15, MASK = CAP - 1;
  const canvas = document.createElement('canvas');
  const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
  const cell = Math.round(CELL_CSS * dpr);
  canvas.width = CELLS * cell;
  canvas.height = cell;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;' +
    'width:' + (CELLS * cell) / dpr + 'px;height:' + cell / dpr + 'px;';
  const ctx = canvas.getContext('2d', { alpha: false });
  const tFrame = new Uint32Array(CAP), tRaf = new Float64Array(CAP), tNow = new Float64Array(CAP);
  let n = 0;

  function checkNibble(v) {
    return (~((v & 15) ^ ((v >> 4) & 15) ^ ((v >> 8) & 15) ^ ((v >> 12) & 15))) & 15;
  }

  function draw(v) {
    const bits = ((v & 0xffff) << 4) | checkNibble(v & 0xffff);
    ctx.fillStyle = '#141414';
    ctx.fillRect(4 * cell, 0, 20 * cell, cell);
    ctx.fillStyle = '#990099';
    ctx.fillRect(0, 0, cell, cell);
    ctx.fillRect(2 * cell, 0, cell, cell);
    ctx.fillRect(25 * cell, 0, cell, cell);
    ctx.fillStyle = '#009900';
    ctx.fillRect(cell, 0, cell, cell);
    ctx.fillRect(3 * cell, 0, cell, cell);
    ctx.fillRect(24 * cell, 0, cell, cell);
    ctx.fillStyle = '#999999';
    for (let i = 0; i < 20; i++) {
      if ((bits >> (19 - i)) & 1) ctx.fillRect((4 + i) * cell, 0, cell, cell);
    }
  }

  function tick(ts) {
    requestAnimationFrame(tick);
    n++;
    const i = n & MASK;
    tFrame[i] = n;
    tRaf[i] = ts;
    tNow[i] = performance.now();
    draw(n);
  }

  function attach() {
    (document.body || document.documentElement).appendChild(canvas);
    requestAnimationFrame(tick);
  }
  if (document.body) attach();
  else document.addEventListener('DOMContentLoaded', attach, { once: true });

  window.__frameTruth = {
    frame: () => n,
    trace: () => {
      const last = n, first = Math.max(1, last - CAP + 1), len = Math.max(0, last - first + 1);
      const raf = new Array(len), now = new Array(len);
      for (let f = first; f <= last; f++) {
        const i = f & MASK, ok = tFrame[i] === f;
        raf[f - first] = ok ? tRaf[i] : 0;
        now[f - first] = ok ? tNow[i] : 0;
      }
      return { base: first, n: last, raf, now, timeOrigin: performance.timeOrigin, coi: !!window.crossOriginIsolated, injected: true };
    },
  };
})();
