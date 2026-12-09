import { evaluateBallMotion, sampleOffsets } from './motion.js';

const canvas = document.getElementById('lab-canvas');
const ctx = canvas.getContext('2d');
const readout = document.getElementById('readout');

const ui = {
  speed: document.getElementById('c-speed'),
  rate: document.getElementById('c-rate'),
  shutter: document.getElementById('c-shutter'),
  filter: document.getElementById('c-filter'),
  taps: document.getElementById('c-taps'),
  contrast: document.getElementById('c-contrast'),
  vSpeed: document.getElementById('v-speed'),
  vRate: document.getElementById('v-rate'),
  vShutter: document.getElementById('v-shutter'),
  vFilter: document.getElementById('v-filter'),
  vTaps: document.getElementById('v-taps'),
  vContrast: document.getElementById('v-contrast'),
};

function readState() {
  return {
    speedPxPerSec: Number(ui.speed.value),
    drawHz: Number(ui.rate.value),
    shutterFrames: Number(ui.shutter.value),
    filterMode: ui.filter.value,
    tapsPerPass: Number(ui.taps.value),
    edgeContrast: Number(ui.contrast.value),
  };
}

function updateLabels(s, metrics) {
  ui.vSpeed.textContent = `${s.speedPxPerSec} px/s (${metrics.velDegPerSec.toFixed(1)}°/s)`;
  ui.vRate.textContent = `${s.drawHz} Hz`;
  ui.vShutter.textContent = `${s.shutterFrames.toFixed(1)}f (${Math.round(s.shutterFrames * 360)}°)`;
  ui.vFilter.textContent = ui.filter.options[ui.filter.selectedIndex].text.split(' ')[0];
  ui.vTaps.textContent = `${s.tapsPerPass} (${metrics.effectiveTaps} eff)`;
  ui.vContrast.textContent = s.edgeContrast.toFixed(2);
  readout.innerHTML = [
    ['Step / Frame', `${metrics.stepPx.toFixed(1)} px`, ''],
    ['Shutter Span', `${metrics.openSpan.toFixed(1)} px`, ''],
    ['Effective Taps', `${metrics.effectiveTaps} (${metrics.passes}p)`, ''],
    ['Ghost Score', `${metrics.score.toFixed(2)}`, `grade-${metrics.grade}`],
    ['Grade', metrics.grade.toUpperCase(), `grade-${metrics.grade}`],
  ].map(([lbl, val, cls]) => `<div class="stat"><div class="lbl">${lbl}</div><div class="val ${cls}">${val}</div></div>`).join('');
}

function drawProbeScene(posX, s, metrics, cssW, cssH, dpr) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const bg = 22;
  const fg = Math.round(bg + (245 - bg) * s.edgeContrast);
  ctx.fillStyle = `rgb(${bg}, ${bg + 8}, ${bg + 7})`;
  ctx.fillRect(0, 0, cssW, cssH);

  // Subtle spatial ruler ticks so eye tracks true motion
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = 40; gx < cssW; gx += 40) {
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, cssH);
  }
  ctx.stroke();

  const offsets = sampleOffsets({ filterMode: s.filterMode, tapsPerPass: s.tapsPerPass, pixelHash: 0.37 });
  const spanPx = metrics.openSpan;
  const weight = 1 / Math.max(1, offsets.length);
  const ballY = Math.round(cssH * 0.40);
  const barY = Math.round(cssH * 0.72);
  const wrap = cssW + 140;

  for (let i = 0; i < offsets.length; i++) {
    const u = offsets[i];
    const xRaw = posX - u * spanPx;
    const x = ((xRaw % wrap) + wrap) % wrap - 70;
    const alpha = Math.min(1, weight * 1.45);

    // Upper lane: textured moving sphere (meridian + specular core)
    ctx.save();
    ctx.globalAlpha = offsets.length === 1 ? 1 : alpha;
    const g = ctx.createRadialGradient(x - 10, ballY - 12, 4, x, ballY, 34);
    g.addColorStop(0, `rgb(${fg},${fg},${fg})`);
    g.addColorStop(0.55, `rgb(${Math.round(fg * 0.45)}, ${Math.round(fg * 0.85)}, ${Math.round(fg * 0.78)})`);
    g.addColorStop(1, `rgb(20, 74, 68)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, ballY, 32, 0, Math.PI * 2);
    ctx.fill();

    // High-contrast vertical stripe inside sphere to reveal comb ghosting
    ctx.fillStyle = `rgba(255, 255, 255, ${0.9 * s.edgeContrast})`;
    ctx.fillRect(x - 2, ballY - 28, 4, 56);

    // Lower lane: sharp test bars (Watson Window of Visibility comb detector)
    ctx.fillStyle = `rgb(${fg}, ${fg}, ${fg})`;
    for (let k = -2; k <= 2; k++) {
      ctx.fillRect(x + k * 14 - 1.5, barY - 22, 3, 44);
    }
    ctx.restore();
  }
}

let simX = 120;
let lastFrameT = 0;
let lastDrawAt = 0;

function syncCanvasSize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(300, Math.round(canvas.clientWidth || 900));
  const h = 300;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  return { cssW: w, cssH: h, dpr };
}

function tick(now) {
  requestAnimationFrame(tick);
  const s = readState();
  const minInterval = 1000 / s.drawHz - 1.2;
  if (lastDrawAt && (now - lastDrawAt) < minInterval) return;
  const dt = lastFrameT ? Math.min(0.1, (now - lastFrameT) / 1000) : (1 / s.drawHz);
  lastFrameT = now;
  lastDrawAt = now;

  simX += s.speedPxPerSec * dt;
  const metrics = evaluateBallMotion(s);
  const { cssW, cssH, dpr } = syncCanvasSize();
  drawProbeScene(simX, s, metrics, cssW, cssH, dpr);
  updateLabels(s, metrics);
}

for (const el of [ui.speed, ui.rate, ui.shutter, ui.filter, ui.taps, ui.contrast]) {
  el.addEventListener('input', () => {
    const s = readState();
    updateLabels(s, evaluateBallMotion(s));
  });
}

{
  const s = readState();
  updateLabels(s, evaluateBallMotion(s));
  requestAnimationFrame(tick);
}
