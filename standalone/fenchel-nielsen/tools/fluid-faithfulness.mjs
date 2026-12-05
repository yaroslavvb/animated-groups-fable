#!/usr/bin/env node
// fluid-faithfulness.mjs — Screen-Anchored Fluid Solver Faithfulness Test Suite & Evaluation Harness
//
// Evaluates incompressible orbifold Navier–Stokes faithfulness anchored around what the human sees
// on screen compared to an infinite-precision simulation of the visible viewport, paired with full
// internal PDE diagnostics (T1–T7) across all pre-coded famous orbifolds (S², E², H²), exact
// analytical conservation benchmarks, parameter regimes (dt, print, chart, Fenchel–Nielsen sliders,
// interactive Twist-drag remap blur), and zoomed singularity/handle views.
//
// Non-invasive: spies cleanly on WebGL2 FBOs without modifying src/fluid-gl.js or src/page.js, and
// works identically on both 2D octahedral and 6-face cubemap spherical solvers (and future cusp patches).
//
// Usage:
//   node tools/fluid-faithfulness.mjs [options]
//     --mode <all|live|bench|params|singularities>  Which suites to run (default: all)
//     --only <sigs>         Comma-separated signatures (use ; for commas inside sig, e.g. 2;3;13)
//     --quick               Fast representative sweep (19 orbifolds + full T5 + focused T6/T7)
//     --steps <N>           Warmup fluid steps for live sweep (default: 150)
//     --frames <K>          Consecutive single-step frames for T2 temporal analysis (default: 12)
//     --site <dir>          Built site directory (default: standalone/fenchel-nielsen/site)
//     --json <file>         Write full raw JSON results
//     --out <file>          Write Markdown faithfulness report
//     --fail-on-error       Exit 1 if any evaluated surface/benchmark fails thresholds

import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { FAMOUS } from '../src/famous-data.js';
import { precoded, ascii } from './jets-list.mjs';
import { THRESHOLDS } from './fluid-faithfulness-metrics.mjs';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);

const args = process.argv.slice(2);
const opt = {};
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--quick' || a === '--fail-on-error' || a === '--help' || a === '-h') {
    opt[a.replace(/^-+/, '')] = true;
  } else if (a.startsWith('--')) {
    opt[a.slice(2)] = args[++i];
  }
}

if (opt.help || opt.h) {
  console.log(`Usage: node tools/fluid-faithfulness.mjs [options]
  --mode <all|live|bench|params|singularities>  Default: all
  --only <sigs>          Comma-separated signatures (; for comma inside sig)
  --quick                Representative 19-orbifold sweep + T5 + focused T6/T7
  --steps <N>            Warmup steps per live surface (default: 150)
  --frames <K>           Consecutive temporal frames for T2 (default: 12, captures 30 Hz + 15 Hz)
  --site <dir>           Built site directory (default: site/)
  --json <file>          Output raw JSON results
  --out <file>           Output Markdown report
  --fail-on-error        Exit with code 1 if any FAIL occurs`);
  process.exit(0);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const fnRoot = path.resolve(here, '..');
const standaloneRoot = path.resolve(fnRoot, '..');
const siteRoot = path.resolve(opt.site || path.join(fnRoot, 'site'));
const mode = opt.mode || 'all';
const warmupSteps = Math.max(10, Number(opt.steps || 150));
const capFrames = Math.max(8, Number(opt.frames || 12));
const quick = !!opt.quick;

const PLAYWRIGHT = process.env.PLAYWRIGHT_MJS
  || `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

// Map signature -> metadata from FAMOUS
const FAMOUS_BY_ASCII = new Map();
for (const e of FAMOUS.entries) FAMOUS_BY_ASCII.set(ascii(e.ascii), e);

function metaOf(sig) {
  const e = FAMOUS_BY_ASCII.get(sig);
  if (e) return { sig, display: e.sig, name: e.name, cat: e.cat, sub: e.sub, famous: true };
  return { sig, display: sig, name: `Chip ${sig}`, cat: 'chips-extra', sub: 'chips-extra', famous: false };
}

const QUICK_LIST = [
  '1', '*', 'x', '2*2', '222', '*532',
  'o', '*632', '333', '22x', 'ii', '*22i',
  '3333', '*237', '23i', '25i', 'iif', '23f', 'oooo',
];

const liveList = opt.only
  ? opt.only.split(',').map((s) => ascii(s.replace(/;/g, ',')))
  : quick
    ? QUICK_LIST
    : precoded();

// =================================================================================================
// Local HTTP server exposing /site/* (built app), /standalone/* (ES modules), and /bench.html
// =================================================================================================

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

const BENCH_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>Fluid Faithfulness Bench</title></head>
<body style="margin:0;background:#111"><div id="wrap" style="position:relative;width:512px;height:512px">
<canvas id="ov" width="512" height="512" style="width:512px;height:512px"></canvas></div></body></html>`;

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const p = decodeURIComponent(u.pathname);
  if (p.startsWith('/favicon')) { res.writeHead(204).end(); return; }
  if (p === '/bench.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(BENCH_HTML);
    return;
  }
  let filePath = null;
  if (p.startsWith('/site/')) filePath = path.join(siteRoot, p.slice('/site/'.length) || 'index.html');
  else if (p.startsWith('/standalone/')) filePath = path.join(standaloneRoot, p.slice('/standalone/'.length));
  else filePath = path.join(siteRoot, p.replace(/^\//, '') || 'index.html');
  if (!filePath) { res.writeHead(404).end(); return; }
  fs.readFile(filePath, (err, buf) => {
    if (err) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(buf);
  });
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}`;

// =================================================================================================
// Browser WebGL2 FBO Spy + Deterministic rAF Gate (injected via addInitScript, zero production edits)
// Supports 2D fluid-gl.js, 6-face cubemap fluid-sphere-gl.js, and conformal cusp fluid-cusp-gl.js!
// =================================================================================================

function installWebGLSpy() {
  if (window.__faithSpy) return;
  const spy = {
    gl: null,
    canvas: null,
    shaders: new WeakMap(),
    programs: new Map(),
    fboTex: new WeakMap(),
    texInfo: new WeakMap(),
    lastWrite: {},
    currentProg: null,
    currentFbo: null,
    readFbo: null,
    displayProg: null,
    displayUniforms: {},
    displayCalls: 0,
    remapCalls: 0,
    captureDisplay: false,
    lastDisplay: null,
    lastDt: null,
    glErrors: [],
    rafPaused: false,
    rafQueue: [],
    rafTime: 2000,
    origRAF: window.requestAnimationFrame.bind(window),
    origCAF: window.cancelAnimationFrame.bind(window),
  };

  let nextFakeId = 100000;
  const fakeMap = new Map();
  window.requestAnimationFrame = (cb) => {
    if (!spy.rafPaused) return spy.origRAF(cb);
    const id = nextFakeId++;
    fakeMap.set(id, cb);
    spy.rafQueue.push({ id, cb });
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    if (fakeMap.has(id)) { fakeMap.delete(id); return; }
    return spy.origCAF(id);
  };
  spy.stepRAF = (dtMs) => {
    spy.rafTime += dtMs;
    const q = spy.rafQueue.splice(0, spy.rafQueue.length);
    for (const item of q) {
      if (!fakeMap.has(item.id)) continue;
      fakeMap.delete(item.id);
      item.cb(spy.rafTime);
    }
  };

  function classifyFS(src) {
    if (!src) return 'unknown';
    // IMPORTANT: check bakeDisplayUv and display FIRST (DISPLAY_FS also contains uSymM and uDye!)
    if (src.includes('computeHypUvDom') && !src.includes('shadeFluid')) return 'bakeDisplayUv';
    if (src.includes('uDark') || src.includes('globeShade') || src.includes('uInvPxScale')) return 'display';
    if (src.includes('uRemapM')) return 'remap';
    if (src.includes('uSplatColor')) return 'splatDye';
    if (src.includes('uSplatVelE') || src.includes('uSplatV3') || (src.includes('uSplatQ') && src.includes('uSplatV'))) return 'splatVel';
    if (src.includes('uDyeHat')) return 'macCormackDye';
    if (src.includes('uReach') && src.includes('uCap')) return 'seepDye';
    if ((src.includes('uPressure') || src.includes('uPressCube')) && (src.includes('uDivergence') || src.includes('uDivCube'))) return 'pressure';
    if ((src.includes('uPressure') || src.includes('uPressCube')) && (src.includes('uVelocity') || src.includes('uVelCube'))) return 'gradSub';
    if ((src.includes('uPressure') || src.includes('uPressCube')) && src.includes('uValue')) return 'clearPressure';
    if (src.includes('uCurlStrength')) return 'vorticity';
    if ((src.includes('uFoldSim') || src.includes('uFoldCube') || src.includes('uSymM') || src.includes('uGroupTex')) && (src.includes('uVelocity') || src.includes('uVelCube'))) return 'syncVel';
    if ((src.includes('uFoldDye') || src.includes('uFoldCube') || src.includes('uSymM') || src.includes('uGroupTex')) && (src.includes('uDye') || src.includes('uDyeCube'))) return 'syncDye';
    if (src.includes('uWallCount') && src.includes('uIsVel') && !src.includes('uSrc')) return 'bakeFold';
    if (src.includes('uGroupTex') && !src.includes('uVelocity') && !src.includes('uVelCube') && !src.includes('uDye') && !src.includes('uDyeCube')) return 'bakeFold';
    if ((src.includes('uDye') || src.includes('uDyeCube')) && (src.includes('uVelocity') || src.includes('uVelCube')) && src.includes('uDissip')) return 'advectDye';
    if ((src.includes('uVelocity') || src.includes('uVelCube')) && src.includes('uDissip') && !src.includes('uDye') && !src.includes('uDyeCube')) return 'advectVel';
    if (src.includes('float curl') || src.includes('curl =')) return 'curl';
    if (src.includes('float div') || src.includes('div =')) return 'div';
    return 'other';
  }

  const origGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, attrs) {
    const ctx = origGetContext.call(this, type, attrs);
    if (type === 'webgl2' && ctx && this.classList && this.classList.contains('fluid-gl')) {
      spy.gl = ctx;
      spy.canvas = this;
      const gl = ctx;
      const wrap = (name, fn) => {
        const orig = gl[name].bind(gl);
        gl[name] = function (...a) { return fn.call(this, orig, ...a); };
      };
      wrap('shaderSource', (orig, sh, src) => { spy.shaders.set(sh, src); return orig(sh, src); });
      wrap('attachShader', (orig, prog, sh) => {
        let info = spy.programs.get(prog);
        if (!info) { info = { name: 'unknown', fs: '', vs: '', uniforms: {}, locName: new WeakMap() }; spy.programs.set(prog, info); }
        const src = spy.shaders.get(sh) || '';
        if (src.includes('gl_Position')) info.vs = src;
        else { info.fs = src; info.name = classifyFS(src); }
        return orig(prog, sh);
      });
      wrap('getUniformLocation', (orig, prog, uname) => {
        const loc = orig(prog, uname);
        const info = spy.programs.get(prog);
        if (info && loc) info.locName.set(loc, uname);
        return loc;
      });
      for (const fn of ['uniform1i', 'uniform1f', 'uniform2f', 'uniform3f', 'uniform4f', 'uniformMatrix3fv', 'uniform4fv', 'uniform2fv']) {
        wrap(fn, (orig, loc, ...rest) => {
          const info = spy.programs.get(spy.currentProg);
          if (info && loc) {
            const uname = info.locName.get(loc);
            if (uname) info.uniforms[uname] = rest.length === 1 ? rest[0] : (fn.endsWith('fv') ? Array.from(rest[rest.length - 1]) : rest);
          }
          return orig(loc, ...rest);
        });
      }
      wrap('texImage2D', (orig, target, level, internalFormat, w, h, border, format, type, data) => {
        const isCube = target >= gl.TEXTURE_CUBE_MAP_POSITIVE_X && target <= gl.TEXTURE_CUBE_MAP_NEGATIVE_Z;
        const bound = gl.getParameter(isCube ? gl.TEXTURE_BINDING_CUBE_MAP : gl.TEXTURE_BINDING_2D);
        if (bound) spy.texInfo.set(bound, { target: isCube ? gl.TEXTURE_CUBE_MAP : gl.TEXTURE_2D, isCubemap: isCube, w, h, internalFormat, format, type });
        return orig(target, level, internalFormat, w, h, border, format, type, data);
      });
      wrap('framebufferTexture2D', (orig, target, attach, textarget, tex, level) => {
        const fbo = spy.currentFbo;
        if (fbo && attach === gl.COLOR_ATTACHMENT0) spy.fboTex.set(fbo, { tex, textarget, level });
        return orig(target, attach, textarget, tex, level);
      });
      wrap('useProgram', (orig, prog) => { spy.currentProg = prog; return orig(prog); });
      wrap('bindFramebuffer', (orig, target, fbo) => { spy.currentFbo = fbo; return orig(target, fbo); });
      wrap('drawArrays', (orig, drawMode, first, count) => {
        const res = orig(drawMode, first, count);
        const pInfo = spy.programs.get(spy.currentProg);
        const pName = pInfo ? pInfo.name : 'unknown';
        if (spy.currentFbo) {
          const att = spy.fboTex.get(spy.currentFbo);
          const ti = att && att.tex ? spy.texInfo.get(att.tex) : null;
          if (att && att.tex && ti) {
            // Skip auxiliary non-square cusp patch writes when recording primary domain FBOs (square N×N),
            // while separately tagging them as cusp writes if present!
            const isCubemap = !!ti.isCubemap || (att.textarget >= gl.TEXTURE_CUBE_MAP_POSITIVE_X && att.textarget <= gl.TEXTURE_CUBE_MAP_NEGATIVE_Z);
            const isPrimary = isCubemap || ti.w === ti.h;
            const rec = {
              tex: att.tex,
              fbo: spy.currentFbo,
              isCubemap,
              w: ti.w,
              h: ti.h,
              internalFormat: ti.internalFormat,
              progName: pName,
              uniforms: pInfo ? { ...pInfo.uniforms } : {},
            };
            if (pName === 'remap') spy.remapCalls++;
            if (pName === 'bakeDisplayUv' && pInfo) {
              spy.displayUniforms = { ...spy.displayUniforms, ...pInfo.uniforms };
            } else if (isPrimary) {
              if (pName === 'div') spy.lastWrite.div = rec;
              else if (pName === 'curl') spy.lastWrite.curl = rec;
              else if (pName === 'pressure') spy.lastWrite.pressure = rec;
              else if (pName === 'gradSub') spy.lastWrite.velPostProj = rec;
              else if (pName === 'advectVel') {
                spy.lastWrite.vel = rec;
                if (rec.uniforms.uDt !== undefined) spy.lastDt = rec.uniforms.uDt;
              } else if (pName === 'syncVel' || pName === 'splatVel') spy.lastWrite.vel = rec;
              else if (pName === 'syncDye' || pName === 'macCormackDye' || pName === 'seepDye' || pName === 'advectDye' || pName === 'splatDye') spy.lastWrite.dye = rec;
              else if (pName === 'bakeFold') {
                if (rec.uniforms.uIsVel === 1 || rec.w <= 256) spy.lastWrite.foldSim = rec;
                else spy.lastWrite.foldDye = rec;
              }
            } else {
              spy.lastWrite.cuspPatch = rec;
            }
          }
        } else if (pName === 'display') {
          spy.displayCalls++;
          spy.displayProg = spy.currentProg;
          if (pInfo) {
            if (pInfo.uniforms.uDisplayUv !== undefined) {
              spy.displayUniforms = { ...spy.displayUniforms, ...pInfo.uniforms };
            } else {
              spy.displayUniforms = { ...pInfo.uniforms };
            }
          }
          if (spy.captureDisplay) {
            const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
            const px = new Uint8Array(w * h * 4);
            gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
            spy.lastDisplay = { w, h, data: px };
          }
        }
        return res;
      });

      spy.readKind = (kind) => {
        const rec = spy.lastWrite[kind];
        if (!rec || !rec.tex || !rec.w) return null;
        if (!spy.readFbo) spy.readFbo = gl.createFramebuffer();
        const prevFbo = spy.currentFbo;
        gl.bindFramebuffer(gl.FRAMEBUFFER, spy.readFbo);
        let out;
        if (rec.isCubemap) {
          const faces = new Array(6);
          for (let f = 0; f < 6; f++) {
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, rec.tex, 0);
            const buf = new Float32Array(rec.w * rec.h * 4);
            gl.readPixels(0, 0, rec.w, rec.h, gl.RGBA, gl.FLOAT, buf);
            faces[f] = buf;
          }
          out = { isCubemap: true, w: rec.w, h: rec.h, faces, uniforms: rec.uniforms, progName: rec.progName };
        } else {
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, rec.tex, 0);
          const buf = new Float32Array(rec.w * rec.h * 4);
          gl.readPixels(0, 0, rec.w, rec.h, gl.RGBA, gl.FLOAT, buf);
          out = { isCubemap: false, w: rec.w, h: rec.h, data: buf, uniforms: rec.uniforms, progName: rec.progName };
        }
        const err = gl.getError();
        if (err) spy.glErrors.push(`${kind}:${err}`);
        gl.bindFramebuffer(gl.FRAMEBUFFER, prevFbo);
        return out;
      };

      spy.renderDisplayAndCapture = () => {
        const dyeRec = spy.lastWrite.dye;
        if (!spy.displayProg || !dyeRec) return null;
        const prevFbo = spy.currentFbo;
        const prevProg = spy.currentProg;
        const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, w, h);
        gl.useProgram(spy.displayProg);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(dyeRec.isCubemap ? gl.TEXTURE_CUBE_MAP : gl.TEXTURE_2D, dyeRec.tex);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        const px = new Uint8Array(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
        gl.bindFramebuffer(gl.FRAMEBUFFER, prevFbo);
        if (prevProg) gl.useProgram(prevProg);
        return { w, h, data: px };
      };
    }
    return ctx;
  };
  window.__faithSpy = spy;
}

// =================================================================================================
// Launch Chrome + run suites
// =================================================================================================

const { chromium } = await import(PLAYWRIGHT);
const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=metal', '--enable-gpu', '--hide-scrollbars'],
});

const results = {
  meta: {
    timestamp: new Date().toISOString(),
    mode,
    quick,
    warmupSteps,
    capFrames,
    siteRoot,
    thresholds: THRESHOLDS,
  },
  live: [],
  benchmarks: [],
  refinement: [],
  chartInvariance: [],
  params: { dt: [], print: [], sliders: [], twistBlur: [] },
  singularities: [],
};

let totalRuntimeMs = 0;
const tStart = Date.now();

try {
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 }, deviceScaleFactor: 1, colorScheme: 'dark' });
  await ctx.addInitScript(installWebGLSpy);

  // -----------------------------------------------------------------------------------------------
  // Helper: evaluate a loaded live page (internal PDE + screen-space faithfulness & blurriness!)
  // -----------------------------------------------------------------------------------------------
  async function evaluateCurrentLivePage(page, { steps = warmupSteps, frames = capFrames, dt = 1 / 60, printMode = 'jets', label = '' } = {}) {
    const t0 = Date.now();
    const res = await page.evaluate(async ({ steps, frames, dt, printMode, baseUrl }) => {
      const M = await import(`${baseUrl}/standalone/fenchel-nielsen/tools/fluid-faithfulness-metrics.mjs`);
      const FD = await import(`${baseUrl}/standalone/fenchel-nielsen/src/fluid-domain.js`);
      const HYP = await import(`${baseUrl}/standalone/fenchel-nielsen/src/hyp.js`);
      const spy = window.__faithSpy;
      spy.rafPaused = true;
      spy.glErrors = [];

      const st = window.fn.state();
      if (st.kind === 'B') return { skipped: true, kind: 'B', sig: st.sig };

      // Ensure fluid & jets are initialized and rendered once so displayProg & uniforms are primed.
      if (printMode === 'fluid') {
        if (st.print !== 'fluid') window.fn.setPrint('fluid');
        window.fn.fluidBurst(4);
        window.fn.shot();
      } else {
        if (st.print !== 'jets') window.fn.setPrint('jets');
        window.fn.jetsStep(0);
        window.fn.shot();
      }

      // Warmup steps at exact requested dt
      if (printMode === 'jets') {
        let rem = steps;
        while (rem > 0) {
          const batch = Math.min(150, rem);
          window.fn.jetsStep(batch, dt);
          rem -= batch;
        }
      } else {
        for (let i = 0; i < steps; i++) spy.stepRAF(dt * 1000);
      }

      const model = window.fn.model();
      const domain = FD.buildFluidDomain(model);
      const sc = window.fn.scene();

      // Extract ONLY finite cone/corner points (order >= 2 and finite!) folded into F for H² T4 checks
      const coneDiscPts = [];
      if (domain && domain.kind === 'H' && sc) {
        const { M: picM } = FD.picToDomMatrix(model, domain);
        const orders = (model.st && model.st.orders) || [];
        const rawPts = [];
        for (const c of (sc.cones || [])) {
          const ord = orders[c.f];
          if (Number.isFinite(ord) && ord >= 2 && c.p) rawPts.push(c.p);
        }
        for (const c of (sc.corners || [])) {
          const ord = c.order !== undefined ? c.order : c.ord;
          if (!c.ideal && Number.isFinite(ord) && ord >= 2 && c.p) rawPts.push(c.p);
        }
        for (const p of rawPts) {
          const qRaw = HYP.apply(picM, p);
          const folded = FD.foldPoint(domain, qRaw);
          const z = HYP.toDisc(folded.q);
          if (z[0] * z[0] + z[1] * z[1] < 0.90) {
            if (!coneDiscPts.some((e) => Math.hypot(e[0] - z[0], e[1] - z[1]) < 0.02)) coneDiscPts.push(z);
          }
        }
      }

      const sampleScreen = (disp, kind, chart) => {
        if (!disp || !disp.data) return { arr: new Uint8Array(0), mask: new Uint8Array(0), w: 0, h: 0 };
        const { w, h, data } = disp;
        const q = 3;
        const gw = Math.floor(w / q), gh = Math.floor(h / q);
        const arr = new Uint8Array(gw * gh * 4);
        const mask = new Uint8Array(gw * gh);
        const cx = w * 0.5, cy = h * 0.5, R = 0.45 * Math.min(w, h);
        const y0 = Math.max(12, Math.round(h * 0.03)); // readPixels is bottom-up
        for (let gy = 0; gy < gh; gy++) {
          const py = gy * q + 1;
          for (let gx = 0; gx < gw; gx++) {
            const px = gx * q + 1;
            const src = (py * w + px) * 4;
            const dst = (gy * gw + gx) * 4;
            arr[dst] = data[src]; arr[dst + 1] = data[src + 1]; arr[dst + 2] = data[src + 2]; arr[dst + 3] = data[src + 3];
            const inside = kind === 'E'
              ? data[src + 3] > 200
              : (chart === 'uhp' && kind === 'H')
                ? (py > y0 + 2 && data[src + 3] > 200)
                : ((px - cx) ** 2 + (py - cy) ** 2 < R * R && data[src + 3] > 200);
            if (inside) mask[gy * gw + gx] = 1;
          }
        }
        return { arr, mask, w: gw, h: gh };
      };

      const velFrames = [];
      const divFrames = [];
      const scrFrames = [];
      let scrMask = null;
      let lastVel = null, lastVelPostProj = null, lastDiv = null, lastPress = null, lastDye = null, lastFoldSim = null;
      let lastScreenFull = null;

      for (let k = 0; k < frames; k++) {
        if (printMode === 'jets') {
          if (Math.abs(dt - 1 / 60) < 1e-5) {
            spy.captureDisplay = true;
            window.fn.jetsStep(0);
            window.fn.shot();
            spy.captureDisplay = false;
            lastScreenFull = spy.lastDisplay || spy.renderDisplayAndCapture();
          } else {
            window.fn.jetsStep(1, dt);
            lastScreenFull = spy.renderDisplayAndCapture();
          }
        } else {
          spy.captureDisplay = true;
          spy.stepRAF(dt * 1000);
          spy.captureDisplay = false;
          lastScreenFull = spy.lastDisplay || spy.renderDisplayAndCapture();
        }

        lastVel = spy.readKind('vel');
        lastDiv = spy.readKind('div');
        if (k === frames - 1) {
          lastVelPostProj = spy.readKind('velPostProj');
          lastPress = spy.readKind('pressure');
          lastDye = spy.readKind('dye');
          lastFoldSim = spy.readKind('foldSim');
        }

        if (lastVel) {
          if (lastVel.isCubemap) {
            const faceLen = lastVel.faces[0].length;
            const flat = new Float32Array(faceLen * 6);
            for (let f = 0; f < 6; f++) flat.set(lastVel.faces[f], f * faceLen);
            velFrames.push(flat);
          } else {
            velFrames.push(lastVel.data);
          }
        }
        if (lastDiv) {
          if (lastDiv.isCubemap) {
            const faceLen = lastDiv.faces[0].length;
            const flat = new Float32Array(faceLen * 6);
            for (let f = 0; f < 6; f++) flat.set(lastDiv.faces[f], f * faceLen);
            divFrames.push(flat);
          } else {
            divFrames.push(lastDiv.data);
          }
        }
        const ss = sampleScreen(lastScreenFull, st.kind, st.chart);
        scrFrames.push(ss.arr);
        scrMask = ss.mask;
      }

      const kind = st.kind;
      const N = lastVel ? lastVel.w : 160;
      const masks = kind === 'H' ? M.buildHypMasks(lastFoldSim ? lastFoldSim.data : null, N) : null;
      const velActiveMask = kind === 'H'
        ? masks.interior
        : (kind === 'E' && domain && domain.frieze)
          ? (() => {
            const mk = new Uint8Array(N * N);
            const yLo = Math.ceil(0.10 * N), yHi = Math.floor(0.90 * N);
            for (let j = yLo; j < yHi; j++) for (let i = 0; i < N; i++) mk[j * N + i] = 1;
            return mk;
          })()
          : null;

      const geom = kind === 'S'
        ? { group: domain ? domain.group : [] }
        : kind === 'E'
          ? { inv: domain.inv, e1: domain.e1, e2: domain.e2, syms: domain.syms, frieze: !!domain.frieze }
          : {
            domCenter: domain.domCenter || [0, 0],
            domHalf: domain.domHalf || [domain.rBox || 0.96, domain.rBox || 0.96],
            walls: domain.walls || [],
            foldSim: lastFoldSim ? lastFoldSim.data : null,
            masks,
            coneDiscPts,
          };

      const t1 = M.computeDivergenceMetrics({ kind, vel: lastVel, divFbo: lastDiv, geom });
      const t1PostProj = lastVelPostProj ? M.computeDivergenceMetrics({ kind, vel: lastVelPostProj, geom }) : null;
      const velCh = lastVel && lastVel.isCubemap ? 3 : 2;
      const t2VelFull = M.computeTemporalMetrics(velFrames, { stride: 4, channels: velCh, mask: velActiveMask, returnPerCell: true });
      const perCellVelNyq = t2VelFull.perCellNyq;
      delete t2VelFull.perCellNyq;
      const t2Div = M.computeTemporalMetrics(divFrames, { stride: 4, channels: 1, mask: velActiveMask });
      const t2Screen = M.computeTemporalMetrics(scrFrames, { stride: 4, channels: 3, mask: scrMask, noiseFloor: 1.5, p4AmpFloor: 3.0 });
      const t3 = M.computeSpatialMetrics({ kind, vel: lastVel, pressure: lastPress, dye: lastDye, geom });
      const t4 = M.computeSymmetryMetrics({ kind, vel: lastVel, dye: lastDye, geom });
      const t7 = M.computeSingularityMetrics({ kind, vel: lastVel, geom, t3 });

      // Screen-Space Faithfulness: exact screen-to-UV Jacobian (pxPerDyeTexel & pxPerSimTexel),
      // screen-weighted velocity Nyquist, visible dead zone, and rendered canvas spatial sharpness!
      const fStats = window.fn.fluid();
      const du = spy.displayUniforms || {};
      const dyeRes = lastDye ? lastDye.w : (fStats.dyeRes || 512);
      const simRes = lastVel ? lastVel.w : (fStats.simRes || 160);
      const isCubemap = !!(lastVel && lastVel.isCubemap);

      const sharpness = lastScreenFull
        ? M.computeScreenSharpness(lastScreenFull.data, lastScreenFull.w, lastScreenFull.h, kind, st.chart)
        : { sharpnessFull: 0, sharpnessCenter: 0, sharpnessRim: 0, centerToRimSharpness: 1, stdFull: 0 };

      const screenSpace = (() => {
        const W = (du.uSize && du.uSize[0]) || (spy.canvas ? spy.canvas.clientWidth : 600);
        const H = (du.uSize && du.uSize[1]) || (spy.canvas ? spy.canvas.clientHeight : 540);
        const dpr = (du.uDpr && du.uDpr[0]) || 1;
        const cx = (du.uCenter && du.uCenter[0]) ?? W * 0.5;
        const cy = (du.uCenter && du.uCenter[1]) ?? H * 0.5;
        const Rpx = (du.uRpx && du.uRpx[0]) ?? 0.45 * Math.min(W, H);
        const dyePxs = [], centerDyePxs = [], simPxs = [], centerSimPxs = [];
        let total = 0, dead = 0, centerTotal = 0, centerDead = 0, blurryCount = 0;
        let swNyqSum = 0, swNyqCnt = 0;

        // Decode column-major mat3 from GPU uniform
        const colToRow3 = (m) => m && m.length === 9 ? [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]] : [1, 0, 0, 0, 1, 0, 0, 0, 1];
        const Mgpu = colToRow3(du.uPicToDom);

        // Map CSS screen coord (px, py) -> { u, v, face?, dead, inCenter }
        let mapPx = null;
        if (kind === 'H') {
          const chartId = du.uChart !== undefined ? du.uChart : (st.chart === 'uhp' ? 1 : st.chart === 'klein' ? 2 : 0);
          const [y0, S, cosA, sinA] = du.uUhp || [H - 14, H * 0.36, 1, 0];
          const [dcx, dcy] = du.uDomCenter || domain.domCenter || [0, 0];
          const [dhx, dhy] = du.uDomHalf || domain.domHalf || [0.96, 0.96];
          const cuspList = (fStats.cuspCount > 0 && Array.isArray(domain.cusps) && domain.cusps.length > 0) ? domain.cusps : null;
          const cuspDyeW = (du.uCuspDyeSize && du.uCuspDyeSize[0]) || (fStats.isPhone ? 128 : 256);
          const cuspDyeH = (du.uCuspDyeSize && du.uCuspDyeSize[1]) || (fStats.isPhone ? 256 : 512);
          const cuspSMin = (du.uCuspSRange && du.uCuspSRange[0]) ?? Math.log(0.80);
          const cuspSMax = (du.uCuspSRange && du.uCuspSRange[1]) ?? 6.60;
          const cuspSimW = fStats.isPhone ? 32 : 64;
          const cuspSimH = fStats.isPhone ? 128 : 256;
          const cuspYMin = Math.exp(cuspSMin);
          const cuspYMax = cuspYMin + 4.0;
          mapPx = (px, py) => {
            let qPic;
            if (chartId === 1) {
              if (py >= y0 - 2) return null;
              const ux = (px - cx) / S, uy = Math.max(0.002, (y0 - py) / S);
              const r2 = ux * ux + uy * uy;
              const rx = ux / uy, ry = (r2 - 1) / (2 * uy), pz = (r2 + 1) / (2 * uy);
              qPic = [cosA * rx + sinA * ry, -sinA * rx + cosA * ry, pz];
            } else if (chartId === 2) {
              const kx = (px - cx) / Rpx, ky = -(py - cy) / Rpx;
              const r2 = kx * kx + ky * ky;
              if (r2 >= 0.985) return null;
              const pz = 1 / Math.sqrt(1 - r2);
              qPic = [kx * pz, ky * pz, pz];
            } else {
              const zx = (px - cx) / Rpx, zy = -(py - cy) / Rpx;
              if (zx * zx + zy * zy >= 0.985) return null;
              qPic = HYP.fromDisc(zx, zy);
            }
            const q0 = HYP.apply(Mgpu, qPic);
            q0[2] = Math.hypot(1, q0[0], q0[1]);
            const f = FD.foldPoint(domain, q0);
            const z = HYP.toDisc(f.q);
            const r2 = z[0] * z[0] + z[1] * z[1];
            const u = (z[0] - dcx) / (2 * dhx) + 0.5;
            const v = (z[1] - dcy) / (2 * dhy) + 0.5;
            const rn = chartId === 1 ? Math.hypot((px - cx) / (0.5 * W), (py - cy) / (0.5 * H)) : Math.hypot(px - cx, py - cy) / Rpx;
            if (cuspList) {
              let bestC = -1, bestS = -1e9, bestX = 0, bestY = 0;
              for (let ci = 0; ci < cuspList.length; ci++) {
                const pl = HYP.apply(cuspList[ci].Finv, f.q);
                const den = pl[1] + pl[2];
                if (den > 1e-6) {
                  const y = 1 / den;
                  const s = Math.log(y);
                  if (s > bestS) { bestS = s; bestC = ci; bestX = pl[0] * y; bestY = y; }
                }
              }
              if (bestC >= 0 && bestS > 0.60) {
                const vc = (bestS - cuspSMin) / Math.max(1e-5, cuspSMax - cuspSMin);
                const vs = (bestY - cuspYMin) / Math.max(1e-5, cuspYMax - cuspYMin);
                return {
                  u, v, face: 100 + bestC, dead: false, inCenter: rn < 0.5,
                  rawU: bestX, rawV: vc, dyeW: cuspDyeW, dyeH: cuspDyeH,
                  simU: bestX, simV: vs, simW: cuspSimW, simH: cuspSimH,
                  stillTip: bestY >= cuspYMax,
                };
              }
            }
            return {
              u, v, face: 0, dead: r2 >= 0.94, inCenter: rn < 0.5,
              rawU: u, rawV: v, dyeW: dyeRes, dyeH: dyeRes,
              simU: u, simV: v, simW: simRes, simH: simRes,
            };
          };
        } else if (kind === 'S') {
          mapPx = (px, py) => {
            const dx = (px - cx) / Rpx, dy = -(py - cy) / Rpx;
            const r2 = dx * dx + dy * dy;
            if (r2 >= 0.97) return null;
            const pScr = [dx, dy, Math.sqrt(Math.max(0, 1 - r2))];
            const pW = M.applyMat3(Mgpu, pScr);
            const l = Math.hypot(pW[0], pW[1], pW[2]) || 1;
            const p = [pW[0] / l, pW[1] / l, pW[2] / l];
            const rn = Math.sqrt(r2);
            if (isCubemap) {
              const c = M.dirToCube(p);
              return { u: c.u, v: c.v, face: c.face, dead: false, inCenter: rn < 0.5 };
            }
            const [u, v] = M.octEncode(p);
            return { u, v, face: 0, dead: false, inCenter: rn < 0.5 };
          };
        } else {
          const scaleE = (du.uScaleE && du.uScaleE[0]) || (Rpx / 2.35);
          const vi0 = du.uVi0 || [1, 0, 0, 0], vi1 = du.uVi1 || [0, 1, 0, 0];
          const [a, b, c, d] = domain.inv || [1, 0, 0, 1];
          const frieze = !!domain.frieze;
          const stripHalf = domain.stripHalf || 1;
          mapPx = (px, py) => {
            const wpx = (px - cx) / scaleE, wpy = -(py - cy) / scaleE;
            const xm = vi0[0] * wpx + vi0[1] * wpy + vi0[2];
            const ym = vi1[0] * wpx + vi1[1] * wpy + vi1[2];
            if (frieze && Math.abs(ym) > stripHalf * 0.95) return null;
            const u = a * xm + b * ym;
            const v = c * xm + d * ym + (frieze ? 0.5 : 0);
            const rn = Math.hypot((px - cx) / (0.5 * W), (py - cy) / (0.5 * H));
            return { u: u - Math.floor(u), v: frieze ? Math.max(0, Math.min(1, v)) : (v - Math.floor(v)), face: 0, dead: false, inCenter: rn < 0.5, rawU: u, rawV: v };
          };
        }

        const grid = 28;
        for (let gy = 1; gy < grid; gy++) {
          const py = (gy / grid) * H;
          for (let gx = 1; gx < grid; gx++) {
            const px = (gx / grid) * W;
            const a = mapPx(px, py);
            if (!a) continue;
            total++;
            if (a.dead) dead++;
            if (a.inCenter) { centerTotal++; if (a.dead) centerDead++; }

            // Pull back per-cell velocity period-2 Nyquist onto this visible screen pixel
            if (perCellVelNyq) {
              const ti = Math.max(0, Math.min(simRes - 1, Math.floor(a.u * simRes)));
              const tj = Math.max(0, Math.min(simRes - 1, Math.floor(a.v * simRes)));
              const cellIdx = (isCubemap ? a.face * simRes * simRes : 0) + tj * simRes + ti;
              if (cellIdx >= 0 && cellIdx < perCellVelNyq.length) {
                swNyqSum += perCellVelNyq[cellIdx];
                swNyqCnt++;
              }
            }

            const b = mapPx(px + 1, py), c = mapPx(px, py + 1);
            if (!b || !c || b.face !== a.face || c.face !== a.face) continue;
            if (a.face >= 100) {
              const dux = Math.hypot((b.rawU - a.rawU) * a.dyeW, (b.rawV - a.rawV) * a.dyeH);
              const duy = Math.hypot((c.rawU - a.rawU) * a.dyeW, (c.rawV - a.rawV) * a.dyeH);
              const dTx = Math.max(dux, duy);
              if (dTx > 1e-5 && dTx < 40) {
                const dp = (1 / dTx) * dpr;
                dyePxs.push(dp);
                if (dp > 3.0) blurryCount++;
                if (a.inCenter) centerDyePxs.push(dp);
              }
              if (!a.stillTip) {
                const sux = Math.hypot((b.simU - a.simU) * a.simW, (b.simV - a.simV) * a.simH);
                const suy = Math.hypot((c.simU - a.simU) * a.simW, (c.simV - a.simV) * a.simH);
                const sTx = Math.max(sux, suy);
                if (sTx > 1e-5 && sTx < 40) {
                  const sp = (1 / sTx) * dpr;
                  simPxs.push(sp);
                  if (a.inCenter) centerSimPxs.push(sp);
                }
              }
            } else {
              const duX = kind === 'E' ? Math.hypot(b.rawU - a.rawU, b.rawV - a.rawV) : Math.hypot(b.u - a.u, b.v - a.v);
              const duY = kind === 'E' ? Math.hypot(c.rawU - a.rawU, c.rawV - a.rawV) : Math.hypot(c.u - a.u, c.v - a.v);
              const dUv = Math.max(duX, duY);
              if (dUv > 1e-7 && dUv < 0.08) {
                const dp = (1 / (dyeRes * dUv)) * dpr;
                const sp = (1 / (simRes * dUv)) * dpr;
                dyePxs.push(dp);
                simPxs.push(sp);
                if (dp > 3.0) blurryCount++;
                if (a.inCenter) { centerDyePxs.push(dp); centerSimPxs.push(sp); }
              }
            }
          }
        }
        dyePxs.sort((x, y) => x - y);
        simPxs.sort((x, y) => x - y);
        centerDyePxs.sort((x, y) => x - y);
        centerSimPxs.sort((x, y) => x - y);
        const pctAt = (arr, q) => arr.length ? arr[Math.min(arr.length - 1, Math.floor(q * arr.length))] : 0;

        return {
          samples: total,
          dyePxP50: pctAt(dyePxs, 0.50),
          dyePxP90: pctAt(dyePxs, 0.90),
          dyePxP98: pctAt(dyePxs, 0.98),
          simPxP50: pctAt(simPxs, 0.50),
          simPxP90: pctAt(simPxs, 0.90),
          centerDyePxP50: pctAt(centerDyePxs, 0.50),
          centerDyePxP90: pctAt(centerDyePxs, 0.90),
          centerSimPxP90: pctAt(centerSimPxs, 0.90),
          blurryAreaFrac: dyePxs.length ? blurryCount / dyePxs.length : 0,
          visibleDeadFrac: total > 0 ? dead / total : 0,
          centerDeadFrac: centerTotal > 0 ? centerDead / centerTotal : 0,
          screenVelNyq: swNyqCnt > 0 ? swNyqSum / swNyqCnt : t2VelFull.nyquistPower,
          ...sharpness,
        };
      })();

      const verdict = M.evaluateLiveRun({ t1, t2Vel: t2VelFull, t2Div, t2Screen, t3, t4, t7, screen: screenSpace });

      return {
        sig: st.sig,
        kind,
        chart: st.chart,
        print: st.print,
        solver: fStats.sphereSolver || (kind === 'S' ? 'octahedral' : kind === 'E' ? 'flat-2d' : 'poincare-2d'),
        hasCuspPatch: !!spy.lastWrite.cuspPatch,
        simRes,
        dyeRes,
        isCubemap,
        actualDt: spy.lastDt,
        glErrors: spy.glErrors.slice(),
        t1: { ...t1, postProjDivNormRms: t1PostProj ? t1PostProj.divNormRms : null },
        t2: { vel: t2VelFull, div: t2Div, screen: t2Screen },
        t3,
        t4,
        t7,
        screen: screenSpace,
        verdict,
      };
    }, { steps, frames, dt, printMode, baseUrl });

    return { label, elapsedMs: Date.now() - t0, ...res };
  }

  // ===============================================================================================
  // SUITE 1: Live Orbifold Sweep (all 105 pre-coded famous + chips, or --only / --quick)
  // ===============================================================================================
  if (mode === 'all' || mode === 'live') {
    console.log(`\n=== SUITE 1: LIVE ORBIFOLD FAITHFULNESS SWEEP (${liveList.length} surfaces, warmup=${warmupSteps}, frames=${capFrames}) ===`);
    const page = await ctx.newPage();
    await page.goto(`${baseUrl}/site/index.html#k=${encodeURIComponent(liveList[0])}&print=jets&sync=direct`, { waitUntil: 'load' });
    await page.waitForTimeout(280);

    for (let idx = 0; idx < liveList.length; idx++) {
      const sig = liveList[idx];
      const meta = metaOf(sig);
      if (idx > 0) {
        await page.evaluate((s) => {
          const spy = window.__faithSpy;
          spy.rafPaused = false;
          spy.lastWrite = {};
          location.hash = `#k=${encodeURIComponent(s)}&print=jets&sync=direct`;
        }, sig);
        await page.waitForTimeout(120);
      }
      const row = await evaluateCurrentLivePage(page, { steps: warmupSteps, frames: capFrames, dt: 1 / 60, printMode: 'jets', label: sig });
      row.meta = meta;
      row.ascii = sig;
      results.live.push(row);

      if (row.skipped) {
        console.log(`[${String(idx + 1).padStart(3)}/${liveList.length}] ${sig.padEnd(9)} SKIP (${row.kind})`);
        continue;
      }
      const v = row.verdict;
      const scr = row.screen;
      const tag = `ALL:${v.overall.status[0]} SCR:${v.screenVerdict.status[0]} (T1:${v.byTest.T1.status[0]} T2:${v.byTest.T2.status[0]} T3:${v.byTest.T3.status[0]} T4:${v.byTest.T4.status[0]} T7:${v.byTest.T7.status[0]})`;
      console.log(
        `[${String(idx + 1).padStart(3)}/${liveList.length}] ${sig.padEnd(8)} ${row.kind} ${tag} | `
        + `div=${row.t1.divNormRms.toFixed(2)} | p2(vNyq=${row.t2.vel.nyquistPower.toFixed(2)} sNyq=${row.t2.screen.nyquistPower.toFixed(2)}) `
        + `p4(sA4=${row.t2.screen.p4MaxAmp.toFixed(1)} sFrac=${(row.t2.screen.p4Frac * 100).toFixed(1)}%) | `
        + `blur(cDyePx=${scr.centerDyePxP90.toFixed(1)} cSimPx=${scr.centerSimPxP90.toFixed(1)}) | `
        + `worst=${v.overall.worstKey || '-'}(${v.overall.maxRatio.toFixed(2)}x) ${row.elapsedMs}ms`
      );
    }
    await page.close();
  }

  // ===============================================================================================
  // SUITE 2 (T5): Exact Analytical & Physical Conservation + Infinite-Precision Benchmarks
  // ===============================================================================================
  if (mode === 'all' || mode === 'bench') {
    console.log('\n=== SUITE 2 (T5): EXACT ANALYTICAL, CONSERVATION & REFINEMENT BENCHMARKS ===');
    const benchPage = await ctx.newPage();
    await benchPage.goto(`${baseUrl}/bench.html`, { waitUntil: 'load' });

    const benchOut = await benchPage.evaluate(async ({ baseUrl }) => {
      const M = await import(`${baseUrl}/standalone/fenchel-nielsen/tools/fluid-faithfulness-metrics.mjs`);
      const FGL = await import(`${baseUrl}/standalone/fenchel-nielsen/src/fluid-gl.js`);
      const FD = await import(`${baseUrl}/standalone/fenchel-nielsen/src/fluid-domain.js`);
      const MOD = await import(`${baseUrl}/standalone/fenchel-nielsen/src/model.js`);

      const ov = document.getElementById('ov');
      const fluidGL = FGL.createFluidGL(ov);
      fluidGL.setVisible(true);
      const spy = window.__faithSpy;
      const gl = spy.gl;

      // Format-agnostic GPU injector
      const vs = gl.createShader(gl.VERTEX_SHADER);
      gl.shaderSource(vs, `#version 300 es
        void main() {
          float x = float((gl_VertexID & 1) << 2) - 1.0;
          float y = float((gl_VertexID & 2) << 1) - 1.0;
          gl_Position = vec4(x, y, 0.0, 1.0);
        }`);
      gl.compileShader(vs);
      const fs = gl.createShader(gl.FRAGMENT_SHADER);
      gl.shaderSource(fs, `#version 300 es
        precision highp float;
        uniform sampler2D uSrc;
        out vec4 o;
        void main() { o = texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0); }`);
      gl.compileShader(fs);
      const copyProg = gl.createProgram();
      gl.attachShader(copyProg, vs); gl.attachShader(copyProg, fs); gl.linkProgram(copyProg);
      const uSrcLoc = gl.getUniformLocation(copyProg, 'uSrc');
      const srcTex = gl.createTexture();
      const dstFbo = gl.createFramebuffer();
      const vao = gl.createVertexArray();

      function inject2D(targetTex, textarget, w, h, floatData) {
        const prevFbo = spy.currentFbo;
        const prevProg = spy.currentProg;
        gl.bindTexture(gl.TEXTURE_2D, srcTex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, floatData);
        gl.bindFramebuffer(gl.FRAMEBUFFER, dstFbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, textarget, targetTex, 0);
        gl.viewport(0, 0, w, h);
        gl.disable(gl.BLEND);
        gl.useProgram(copyProg);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, srcTex);
        gl.uniform1i(uSrcLoc, 0);
        gl.bindVertexArray(vao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindVertexArray(null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, prevFbo);
        if (prevProg) gl.useProgram(prevProg);
      }

      const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const rotRodrigues = (p, axis, theta) => {
        const c = Math.cos(theta), s = Math.sin(theta);
        const kxp = cross3(axis, p);
        const kdp = axis[0] * p[0] + axis[1] * p[1] + axis[2] * p[2];
        return [
          p[0] * c + kxp[0] * s + axis[0] * kdp * (1 - c),
          p[1] * c + kxp[1] * s + axis[1] * kdp * (1 - c),
          p[2] * c + kxp[2] * s + axis[2] * kdp * (1 - c),
        ];
      };

      async function runBenchmark({ id, name, sig, steps = 60, dt = 1 / 60, fillVel, fillDye, velExact, dyeExactAtT = null }) {
        const model = MOD.makeModel(MOD.parseSignature(sig));
        const domain = FD.buildFluidDomain(model);
        spy.lastWrite = {};
        spy.glErrors = [];
        fluidGL.setDomain(domain, { preserve: false, burst: false });
        fluidGL.setTuning({ velFade: 1.0, dyeFade: 1.0, curl: 0.0, seep: 0.0 });
        fluidGL.step(dt);

        const velRec = spy.lastWrite.vel;
        const dyeRec = spy.lastWrite.dye;
        const foldSimRec = spy.readKind('foldSim');

        if (velRec.isCubemap) {
          for (let f = 0; f < 6; f++) {
            const buf = new Float32Array(velRec.w * velRec.h * 4);
            fillVel(buf, velRec.w, velRec.h, domain, true, f);
            inject2D(velRec.tex, gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, velRec.w, velRec.h, buf);
          }
        } else {
          const buf = new Float32Array(velRec.w * velRec.h * 4);
          fillVel(buf, velRec.w, velRec.h, domain, false, 0);
          inject2D(velRec.tex, gl.TEXTURE_2D, velRec.w, velRec.h, buf);
        }

        if (dyeRec.isCubemap) {
          for (let f = 0; f < 6; f++) {
            const buf = new Float32Array(dyeRec.w * dyeRec.h * 4);
            fillDye(buf, dyeRec.w, dyeRec.h, domain, true, f);
            inject2D(dyeRec.tex, gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, dyeRec.w, dyeRec.h, buf);
          }
        } else {
          const buf = new Float32Array(dyeRec.w * dyeRec.h * 4);
          fillDye(buf, dyeRec.w, dyeRec.h, domain, false, 0);
          inject2D(dyeRec.tex, gl.TEXTURE_2D, dyeRec.w, dyeRec.h, buf);
        }

        const kind = domain.kind;
        const masks = kind === 'H' ? M.buildHypMasks(foldSimRec ? foldSimRec.data : null, velRec.w) : null;
        const geom = kind === 'S'
          ? { group: domain.group || [] }
          : kind === 'E'
            ? { inv: domain.inv, e1: domain.e1, e2: domain.e2, syms: domain.syms, frieze: !!domain.frieze }
            : { domCenter: domain.domCenter || [0, 0], domHalf: domain.domHalf || [domain.rBox, domain.rBox], walls: domain.walls || [], foldSim: foldSimRec ? foldSimRec.data : null, masks };

        const vel0 = spy.readKind('vel');
        const dye0 = spy.readKind('dye');
        const int0 = M.computeConservationIntegrals({ kind, vel: vel0, dye: dye0, geom, velExact });
        const div0 = M.computeDivergenceMetrics({ kind, vel: vel0, geom });

        const velFrames = [];
        let div1 = null;
        for (let s = 0; s < steps; s++) {
          fluidGL.step(dt);
          if (s === 0) {
            const v1 = spy.readKind('vel');
            div1 = M.computeDivergenceMetrics({ kind, vel: v1, divFbo: spy.readKind('div'), geom });
          }
          if (s >= steps - 8) {
            const vk = spy.readKind('vel');
            if (vk.isCubemap) {
              const fl = vk.faces[0].length;
              const flat = new Float32Array(fl * 6);
              for (let f = 0; f < 6; f++) flat.set(vk.faces[f], f * fl);
              velFrames.push(flat);
            } else {
              velFrames.push(vk.data);
            }
          }
        }

        const velT = spy.readKind('vel');
        const dyeT = spy.readKind('dye');
        const divT = M.computeDivergenceMetrics({ kind, vel: velT, divFbo: spy.readKind('div'), geom });
        const intT = M.computeConservationIntegrals({ kind, vel: velT, dye: dyeT, geom, velExact });
        const t2 = M.computeTemporalMetrics(velFrames, { stride: 4, channels: velT.isCubemap ? 3 : 2, mask: kind === 'H' ? masks.interior : null });
        const t3 = M.computeSpatialMetrics({ kind, vel: velT, pressure: spy.readKind('pressure'), dye: dyeT, geom });
        const t4 = M.computeSymmetryMetrics({ kind, vel: velT, dye: dyeT, geom });

        const keDrift = int0.ke > 1e-8 ? Math.abs(intT.ke - int0.ke) / int0.ke : 0;
        const dyeDrift = int0.dyeMass > 1e-8 ? Math.abs(intT.dyeMass - int0.dyeMass) / int0.dyeMass : 0;

        let poleVelErr = null;
        if (kind === 'S' && velExact) {
          let e2 = 0, r2 = 0;
          for (const p of M.fibonacciSphere(1024)) {
            if (p[2] > -0.96) continue;
            const vp = M.sampleSphereVel3(velT, p);
            const ex = velExact(p);
            e2 += (vp[0] - ex[0]) ** 2 + (vp[1] - ex[1]) ** 2 + (vp[2] - ex[2]) ** 2;
            r2 += ex[0] ** 2 + ex[1] ** 2 + ex[2] ** 2;
          }
          if (r2 > 1e-8) poleVelErr = Math.sqrt(e2 / r2);
        }

        // Exact infinite-precision advected dye L2 error on S² (comparing advected blob vs analytical rotation!)
        let dyeL2Err = null;
        if (kind === 'S' && dyeExactAtT) {
          let de2 = 0, dr2 = 0;
          for (const p of M.fibonacciSphere(2048)) {
            const simA = M.sampleSphereDye(dyeT, p)[3];
            const exA = dyeExactAtT(p, steps * dt);
            de2 += (simA - exA) ** 2;
            dr2 += exA * exA;
          }
          if (dr2 > 1e-8) dyeL2Err = Math.sqrt(de2 / dr2);
        }

        const grades = {
          benchDivRms: M.gradeMetric('benchDivRms', divT.divNormRms),
          ...(intT.velL2Err !== null ? { benchVelL2Err: M.gradeMetric('benchVelL2Err', intT.velL2Err) } : {}),
          benchKeDrift: M.gradeMetric('benchKeDrift', keDrift),
          benchDyeDrift: M.gradeMetric('benchDyeDrift', dyeDrift),
          benchNyquist: M.gradeMetric('benchNyquist', t2.nyquistPower),
          ...(t4.symVelErr !== null ? { symVelErr: M.gradeMetric('symVelErr', t4.symVelErr) } : {}),
        };
        const overall = M.combineGrades(grades);

        return {
          id, name, sig, kind,
          solver: fluidGL.stats().sphereSolver || (kind === 'S' ? 'octahedral' : kind === 'E' ? 'flat-2d' : 'poincare-2d'),
          steps, dt,
          area: int0.area,
          div0: div0.divNormRms,
          div1: div1.divNormRms,
          div1FboMax: div1.fboDivMax,
          divT: divT.divNormRms,
          divTMax: divT.divNormMax,
          divTFboMax: divT.fboDivMax,
          ke0: int0.ke, keT: intT.ke, keRatio: int0.ke > 1e-8 ? intT.ke / int0.ke : 1, keDrift,
          dye0: int0.dyeMass, dyeT: intT.dyeMass, dyeRatio: int0.dyeMass > 1e-8 ? intT.dyeMass / int0.dyeMass : 1, dyeDrift,
          velL2Err: intT.velL2Err,
          dyeL2Err,
          poleVelErr,
          d1OverD2: t2.d1OverD2,
          nyquistPower: t2.nyquistPower,
          seamRatioVel: t3.seamRatioVel,
          symVelErr: t4.symVelErr,
          mirrorFluxErr: t4.mirrorFluxErr,
          verdict: overall,
          grades,
        };
      }

      const out = [];

      // T5a-1: Solid-Body Rotation on Bare Sphere S² (`1`), tilted axis sweeping ink blob right across South Pole!
      const omegaRaw = [0.31, 0.52, 0.80];
      const oL = Math.hypot(...omegaRaw);
      const axis = omegaRaw.map((x) => x / oL);
      const omegaMag = 2.0;
      const omega = axis.map((x) => omegaMag * x);
      const blobCenterS = [0.0, 0.30, -Math.sqrt(1 - 0.09)];
      const blobSig2S = 0.25 * 0.25;
      out.push(await runBenchmark({
        id: 'T5a-S2-solid-body',
        name: 'S² Solid-Body Rotation (bare sphere 1, ink crossing South Pole)',
        sig: '1',
        steps: 60,
        velExact: (p) => cross3(omega, p),
        dyeExactAtT: (p, T) => {
          const cT = rotRodrigues(blobCenterS, axis, omegaMag * T);
          const d2 = (p[0] - cT[0]) ** 2 + (p[1] - cT[1]) ** 2 + (p[2] - cT[2]) ** 2;
          return Math.exp(-d2 / (2 * blobSig2S));
        },
        fillVel: (buf, w, h, _dom, isCube, face) => {
          for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
            const u = (i + 0.5) / w, v = (j + 0.5) / h;
            const p = isCube ? M.cubeDir(face, u, v) : M.octDecode(u, v);
            const v3 = cross3(omega, p);
            const k = (j * w + i) * 4;
            if (isCube) { buf[k] = v3[0]; buf[k + 1] = v3[1]; buf[k + 2] = v3[2]; buf[k + 3] = 1; }
            else {
              const [e1, e2] = M.octBasisGLSL(p);
              const l1 = Math.hypot(...e1) || 1, l2 = Math.hypot(...e2) || 1;
              buf[k] = (v3[0] * e1[0] + v3[1] * e1[1] + v3[2] * e1[2]) / (l1 * l1);
              buf[k + 1] = (v3[0] * e2[0] + v3[1] * e2[1] + v3[2] * e2[2]) / (l2 * l2);
              buf[k + 3] = 1;
            }
          }
        },
        fillDye: (buf, w, h, _dom, isCube, face) => {
          for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
            const u = (i + 0.5) / w, v = (j + 0.5) / h;
            const p = isCube ? M.cubeDir(face, u, v) : M.octDecode(u, v);
            const d2 = (p[0] - blobCenterS[0]) ** 2 + (p[1] - blobCenterS[1]) ** 2 + (p[2] - blobCenterS[2]) ** 2;
            const a = Math.exp(-d2 / (2 * blobSig2S));
            const k = (j * w + i) * 4;
            buf[k] = 0.1 * a; buf[k + 1] = 0.85 * a; buf[k + 2] = 0.95 * a; buf[k + 3] = a;
          }
        },
      }));

      // T5a-2: 222-Equivariant Divergence-Free Harmonic Vortex on S² (ψ = xyz)
      const v222Exact = (p) => {
        const g = [2 * p[1] * p[2], 2 * p[0] * p[2], 2 * p[0] * p[1]];
        return cross3(p, g).map((x) => 2.5 * x);
      };
      out.push(await runBenchmark({
        id: 'T5a-S2-222-harmonic',
        name: 'S² Divergence-Free 222-Equivariant Harmonic Vortex (ψ = xyz)',
        sig: '222',
        steps: 60,
        velExact: null,
        fillVel: (buf, w, h, _dom, isCube, face) => {
          for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
            const u = (i + 0.5) / w, v = (j + 0.5) / h;
            const p = isCube ? M.cubeDir(face, u, v) : M.octDecode(u, v);
            const v3 = v222Exact(p);
            const k = (j * w + i) * 4;
            if (isCube) { buf[k] = v3[0]; buf[k + 1] = v3[1]; buf[k + 2] = v3[2]; buf[k + 3] = 1; }
            else {
              const [e1, e2] = M.octBasisGLSL(p);
              const l1 = Math.hypot(...e1) || 1, l2 = Math.hypot(...e2) || 1;
              buf[k] = (v3[0] * e1[0] + v3[1] * e1[1] + v3[2] * e1[2]) / (l1 * l1);
              buf[k + 1] = (v3[0] * e2[0] + v3[1] * e2[1] + v3[2] * e2[2]) / (l2 * l2);
              buf[k + 3] = 1;
            }
          }
        },
        fillDye: (buf, w, h, _dom, isCube, face) => {
          for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
            const u = (i + 0.5) / w, v = (j + 0.5) / h;
            const p = isCube ? M.cubeDir(face, u, v) : M.octDecode(u, v);
            const a = Math.max(0.05, 0.5 + 0.45 * (p[0] * p[0] - p[1] * p[1]));
            const k = (j * w + i) * 4;
            buf[k] = 0.9 * a; buf[k + 1] = 0.4 * a; buf[k + 2] = 0.2 * a; buf[k + 3] = a;
          }
        },
      }));

      // T5b-1: Taylor–Green Exact Steady Vortex on Flat Square Torus (`o`)
      const tgVel = ([u, v]) => [2.0 * Math.sin(2 * Math.PI * u) * Math.cos(2 * Math.PI * v), -2.0 * Math.cos(2 * Math.PI * u) * Math.sin(2 * Math.PI * v)];
      out.push(await runBenchmark({
        id: 'T5b-E2-taylor-green-o',
        name: 'E² Exact Taylor–Green Steady Vortex (flat torus o)',
        sig: 'o',
        steps: 60,
        velExact: tgVel,
        fillVel: (buf, w, h) => {
          for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
            const [vx, vy] = tgVel([(i + 0.5) / w, (j + 0.5) / h]);
            const k = (j * w + i) * 4;
            buf[k] = vx; buf[k + 1] = vy; buf[k + 3] = 1;
          }
        },
        fillDye: (buf, w, h) => {
          for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
            const du = (i + 0.5) / w - 0.35, dv = (j + 0.5) / h - 0.35;
            const a = Math.exp(-(du * du + dv * dv) / (2 * 0.14 * 0.14));
            const k = (j * w + i) * 4;
            buf[k] = 0.2 * a; buf[k + 1] = 0.9 * a; buf[k + 2] = 0.5 * a; buf[k + 3] = a;
          }
        },
      }));

      // T5b-2: Skewed Hexagonal C3-Symmetric Streamfunction Vortex on `333` (tests non-orthogonal g^{12} != 0!)
      out.push(await runBenchmark({
        id: 'T5b-E2-hex-333',
        name: 'E² Skewed Hexagonal C₃ Vortex (333, tests metric cross-term g¹²)',
        sig: '333',
        steps: 60,
        velExact: null,
        fillVel: (buf, w, h, dom) => {
          const [a, b, c, d] = dom.inv;
          for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
            const u = (i + 0.5) / w, v = (j + 0.5) / h;
            const dpu = -2 * Math.PI * 0.35 * (Math.sin(2 * Math.PI * u) + Math.sin(2 * Math.PI * (u + v)));
            const dpv = -2 * Math.PI * 0.35 * (Math.sin(2 * Math.PI * v) + Math.sin(2 * Math.PI * (u + v)));
            const k = (j * w + i) * 4;
            buf[k] = b * dpu + d * dpv;
            buf[k + 1] = -(a * dpu + c * dpv);
            buf[k + 3] = 1;
          }
        },
        fillDye: (buf, w, h) => {
          for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
            const u = (i + 0.5) / w, v = (j + 0.5) / h;
            const a = 0.5 + 0.45 * (Math.cos(2 * Math.PI * u) + Math.cos(2 * Math.PI * v) + Math.cos(2 * Math.PI * (u + v))) / 3;
            const k = (j * w + i) * 4;
            buf[k] = 0.8 * a; buf[k + 1] = 0.5 * a; buf[k + 2] = 0.9 * a; buf[k + 3] = a;
          }
        },
      }));

      // T5b-3: Exact D4-Pseudoscalar Streamfunction Vortex on `*442`:
      // ψ(u,v) = A sin(2πu) sin(2πv) (cos(2πu) - cos(2πv)) -> odd under all 4 mirrors, even under 90° rotations!
      out.push(await runBenchmark({
        id: 'T5b-E2-mirror-star442',
        name: 'E² Mirrored Kaleidoscope D₄ Vortex (*442, exact pseudoscalar ψ)',
        sig: '*442',
        steps: 60,
        velExact: null,
        fillVel: (buf, w, h, dom) => {
          const [a, b, c, d] = dom.inv;
          const A = 0.45, tau = 2 * Math.PI;
          for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
            const u = (i + 0.5) / w, v = (j + 0.5) / h;
            const su = Math.sin(tau * u), cu = Math.cos(tau * u);
            const sv = Math.sin(tau * v), cv = Math.cos(tau * v);
            const dpu = A * tau * sv * (cu * (cu - cv) - su * su);
            const dpv = A * tau * su * (cv * (cu - cv) + sv * sv);
            const k = (j * w + i) * 4;
            buf[k] = b * dpu + d * dpv;
            buf[k + 1] = -(a * dpu + c * dpv);
            buf[k + 3] = 1;
          }
        },
        fillDye: (buf, w, h) => {
          for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
            const u = (i + 0.5) / w, v = (j + 0.5) / h;
            const a = 0.5 + 0.45 * Math.cos(2 * Math.PI * u) * Math.cos(2 * Math.PI * v);
            const k = (j * w + i) * 4;
            buf[k] = 0.1 * a; buf[k + 1] = 0.7 * a; buf[k + 2] = 0.9 * a; buf[k + 3] = a;
          }
        },
      }));

      // T5c: Exact Divergence-Free Hyperbolic ψ-Vortex on H² (`3333`, `237`, `23i`, `iif`)
      for (const cfg of [
        { id: 'T5c-H2-vortex-3333', name: 'H² Divergence-Free ψ-Vortex & Ink Conservation (3333 pillow)', sig: '3333', sigmaScale: 0.24 },
        { id: 'T5c-H2-vortex-237',  name: 'H² Divergence-Free ψ-Vortex (237 minimal compact triangle)', sig: '237',  sigmaScale: 0.24 },
        { id: 'T5c-H2-vortex-23i',  name: 'H² Divergence-Free ψ-Vortex (23∞ modular cusp)', sig: '23i', sigmaScale: 0.22 },
        { id: 'T5c-H2-vortex-iif',  name: 'H² Divergence-Free ψ-Vortex (∞∞f two-cusp funnel)', sig: 'iif', sigmaScale: 0.20 },
      ]) {
        out.push(await runBenchmark({
          id: cfg.id,
          name: cfg.name,
          sig: cfg.sig,
          steps: 60,
          velExact: null,
          fillVel: (buf, w, h, dom) => {
            const [cx, cy] = dom.domCenter || [0, 0];
            const [hx, hy] = dom.domHalf || [dom.rBox, dom.rBox];
            const sigma = cfg.sigmaScale * Math.min(hx, hy, dom.rMaxP || 0.7);
            const sig2 = sigma * sigma;
            const amp = 1.6 * sigma;
            for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
              const x = cx + (((i + 0.5) / w) * 2 - 1) * hx;
              const y = cy + (((j + 0.5) / h) * 2 - 1) * hy;
              const r2 = x * x + y * y;
              if (r2 >= 0.93) continue;
              const psi = amp * Math.exp(-r2 / (2 * sig2));
              const dpx = -(x / sig2) * psi;
              const dpy = -(y / sig2) * psi;
              const lam = 2 / (1 - r2);
              const k = (j * w + i) * 4;
              buf[k] = dpy / lam;
              buf[k + 1] = -dpx / lam;
              buf[k + 3] = 1;
            }
          },
          fillDye: (buf, w, h, dom) => {
            const [cx, cy] = dom.domCenter || [0, 0];
            const [hx, hy] = dom.domHalf || [dom.rBox, dom.rBox];
            const sigma = cfg.sigmaScale * Math.min(hx, hy, dom.rMaxP || 0.7);
            const offX = 0.45 * sigma, bSig2 = (0.55 * sigma) ** 2;
            for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
              const x = cx + (((i + 0.5) / w) * 2 - 1) * hx;
              const y = cy + (((j + 0.5) / h) * 2 - 1) * hy;
              if (x * x + y * y >= 0.93) continue;
              const d2 = (x - offX) ** 2 + y * y;
              const a = Math.exp(-d2 / (2 * bSig2));
              const k = (j * w + i) * 4;
              buf[k] = 0.95 * a; buf[k + 1] = 0.65 * a; buf[k + 2] = 0.1 * a; buf[k + 3] = a;
            }
          },
        }));
      }

      return out;
    }, { baseUrl });

    results.benchmarks = benchOut;
    for (const b of benchOut) {
      console.log(
        `  [${b.verdict.status.padEnd(4)}] ${b.id.padEnd(22)} (${b.solver}) | `
        + `div0=${b.div0.toFixed(4)} -> divT=${b.divT.toFixed(4)} (fboMax=${b.divTFboMax.toFixed(1)}) | `
        + `KE=${(b.keRatio * 100).toFixed(1)}% Dye=${(b.dyeRatio * 100).toFixed(1)}% | `
        + `velL2=${b.velL2Err === null ? '-' : b.velL2Err.toFixed(3)} dyeL2=${b.dyeL2Err === null ? '-' : b.dyeL2Err.toFixed(3)} poleErr=${b.poleVelErr === null ? '-' : b.poleVelErr.toFixed(3)} | `
        + `nyq=${b.nyquistPower.toFixed(3)}`
      );
    }
    await benchPage.close();

    // T5e: Resolution-Refinement Discrepancy Probe (Phone 128/256 vs Desktop 160/512 rendered screen error!)
    // Measures how much the rendered pixels change when grid resolution increases (direct infinite-precision convergence check).
    console.log('  -- T5e Grid-Refinement Screen Discrepancy (128/256 coarse vs 160/512 fine, identical Jets run) --');
    const refSigs = quick ? ['1', '2*2', 'o', '3333', '25i', 'oooo'] : ['1', '2*2', 'o', '*632', '3333', '23i', '25i', 'iif', 'oooo'];
    const ctxPhone = await browser.newContext({ viewport: { width: 420, height: 420 }, deviceScaleFactor: 1, colorScheme: 'dark' });
    await ctxPhone.addInitScript(installWebGLSpy);
    const pCoarse = await ctxPhone.newPage();
    const pFine = await ctx.newPage();
    await pFine.setViewportSize({ width: 640, height: 640 });
    for (const sig of refSigs) {
      const url = `${baseUrl}/site/index.html#k=${encodeURIComponent(sig)}&print=jets&toy=1&sync=direct`;
      await pCoarse.goto(url, { waitUntil: 'load' });
      await pFine.goto(url, { waitUntil: 'load' });
      await pCoarse.waitForTimeout(180);
      await pFine.waitForTimeout(180);

      const capNorm = async (pg) => pg.evaluate(() => {
        const spy = window.__faithSpy;
        spy.rafPaused = true;
        window.fn.jetsStep(90, 1 / 60);
        spy.captureDisplay = true;
        window.fn.jetsStep(0);
        window.fn.shot();
        spy.captureDisplay = false;
        const d = spy.lastDisplay;
        const st = window.fn.fluid();
        if (!d) return null;
        // Resample to a canonical 64x64 normalized picture grid for scale-invariant comparison
        const G = 64, out = new Float32Array(G * G * 3);
        for (let gy = 0; gy < G; gy++) {
          const py = Math.min(d.h - 1, Math.floor(((gy + 0.5) / G) * d.h));
          for (let gx = 0; gx < G; gx++) {
            const px = Math.min(d.w - 1, Math.floor(((gx + 0.5) / G) * d.w));
            const s = (py * d.w + px) * 4, o = (gy * G + gx) * 3;
            out[o] = d.data[s] / 255; out[o + 1] = d.data[s + 1] / 255; out[o + 2] = d.data[s + 2] / 255;
          }
        }
        return { simRes: st.simRes, dyeRes: st.dyeRes, rgb: Array.from(out) };
      });
      const [cRes, fRes] = await Promise.all([capNorm(pCoarse), capNorm(pFine)]);
      if (cRes && fRes) {
        let e2 = 0, r2 = 0;
        for (let i = 0; i < cRes.rgb.length; i++) {
          const df = cRes.rgb[i] - fRes.rgb[i];
          e2 += df * df;
          r2 += fRes.rgb[i] * fRes.rgb[i];
        }
        const rmsErr = Math.sqrt(e2 / cRes.rgb.length);
        const relErr = r2 > 1e-6 ? Math.sqrt(e2 / r2) : 0;
        results.refinement.push({ sig, coarse: `${cRes.simRes}/${cRes.dyeRes}`, fine: `${fRes.simRes}/${fRes.dyeRes}`, rmsRgbErr: rmsErr, relRgbErr: relErr });
        console.log(`    ${sig.padEnd(6)} ${cRes.simRes}/${cRes.dyeRes} vs ${fRes.simRes}/${fRes.dyeRes} | screenRMS=${rmsErr.toFixed(4)} relErr=${(relErr * 100).toFixed(1)}%`);
      }
    }
    await pCoarse.close();
    await pFine.close();
    await ctxPhone.close();
  }

  // ===============================================================================================
  // SUITE 3 (T5d + T6): Chart Invariance, Parameter Sweeps, & Interactive Twist-Drag Remap Blur
  // ===============================================================================================
  if (mode === 'all' || mode === 'params') {
    console.log('\n=== SUITE 3 (T5d + T6): CHART INVARIANCE, PARAMETER SWEEPS & TWIST-DRAG BLUR ===');
    const pPage = await ctx.newPage();
    await pPage.goto(`${baseUrl}/site/index.html#k=3333&print=jets&sync=direct`, { waitUntil: 'load' });
    await pPage.waitForTimeout(250);

    // T5d: Chart invariance (disc vs uhp vs klein)
    const chartSigs = quick ? ['3333', '23i', 'iif'] : ['3333', '237', '23i', '25i', 'iif', '23f', 'oo'];
    console.log(`  -- T5d Chart invariance (${chartSigs.join(', ')}) across disc / uhp / klein --`);
    for (const sig of chartSigs) {
      const perChart = {};
      for (const ch of ['disc', 'uhp', 'klein']) {
        await pPage.evaluate(({ sig, ch }) => {
          const spy = window.__faithSpy;
          spy.rafPaused = false;
          spy.lastWrite = {};
          location.hash = `#k=${encodeURIComponent(sig)}&chart=${ch}&print=jets&sync=direct`;
        }, { sig, ch });
        await pPage.waitForTimeout(130);
        perChart[ch] = await evaluateCurrentLivePage(pPage, { steps: 120, frames: capFrames, dt: 1 / 60, printMode: 'jets', label: `${sig}:${ch}` });
      }
      const divSpread = Math.max(
        Math.abs(perChart.disc.t1.divNormRms - perChart.uhp.t1.divNormRms),
        Math.abs(perChart.disc.t1.divNormRms - perChart.klein.t1.divNormRms)
      );
      const pick = (r) => ({
        divRms: r.t1.divNormRms,
        velNyq: r.t2.vel.nyquistPower,
        scrD1D2: r.t2.screen.d1OverD2,
        scrNyq: r.t2.screen.nyquistPower,
        scrP4Frac: r.t2.screen.p4Frac,
        scrP4Amp: r.t2.screen.p4MaxAmp,
        cDyePx: r.screen.centerDyePxP90,
        status: r.verdict.screenVerdict.status,
      });
      const entry = { sig, pdeDivSpread: divSpread, charts: { disc: pick(perChart.disc), uhp: pick(perChart.uhp), klein: pick(perChart.klein) } };
      results.chartInvariance.push(entry);
      const fc = (x) => `sNyq=${x.scrNyq.toFixed(2)} p4A=${x.scrP4Amp.toFixed(1)} cDyePx=${x.cDyePx.toFixed(1)}(${x.status[0]})`;
      console.log(`    ${sig.padEnd(6)} pdeDivΔ=${divSpread.toFixed(4)} | disc[${fc(entry.charts.disc)}] | uhp[${fc(entry.charts.uhp)}] | klein[${fc(entry.charts.klein)}]`);
    }

    // T6a: Timestep dt sweep (1/60, 1/30, 1/20)
    const dtSigs = quick ? ['1', '2*2', 'o', '*632', '3333', '23i', 'iif'] : ['1', '2*2', '*532', 'o', '*632', '*22i', '3333', '237', '23i', 'iif', '23f', 'oo'];
    console.log(`  -- T6a Timestep dt sweep (1/60, 1/30, 1/20) across ${dtSigs.length} orbifolds --`);
    for (const sig of dtSigs) {
      const byDt = {};
      for (const dtSpec of [{ label: '1/60', dt: 1 / 60 }, { label: '1/30', dt: 1 / 30 }, { label: '1/20', dt: 1 / 20 }]) {
        await pPage.evaluate((s) => {
          const spy = window.__faithSpy;
          spy.rafPaused = false;
          spy.lastWrite = {};
          location.hash = `#k=${encodeURIComponent(s)}&print=jets&sync=direct&r=${Math.random().toString(36).slice(2, 6)}`;
        }, sig);
        await pPage.waitForTimeout(100);
        const nSteps = Math.round(2.0 / dtSpec.dt);
        const r = await evaluateCurrentLivePage(pPage, { steps: nSteps, frames: capFrames, dt: dtSpec.dt, printMode: 'jets', label: `${sig}:dt=${dtSpec.label}` });
        byDt[dtSpec.label] = {
          actualDt: r.actualDt,
          divNormRms: r.t1.divNormRms,
          divNormMax: r.t1.divNormMax,
          maxSpeed: r.t1.maxSpeed,
          clampFrac: r.t1.speedClampFrac,
          velD1D2: r.t2.vel.d1OverD2,
          velNyq: r.t2.vel.nyquistPower,
          scrNyq: r.t2.screen.nyquistPower,
          scrP4Amp: r.t2.screen.p4MaxAmp,
          status: r.verdict.overall.status,
          scrStatus: r.verdict.screenVerdict.status,
          worstKey: r.verdict.overall.worstKey,
          maxRatio: r.verdict.overall.maxRatio,
        };
      }
      results.params.dt.push({ sig, byDt });
      console.log(`    ${sig.padEnd(6)} ` + ['1/60', '1/30', '1/20'].map((k) => `${k}:[${byDt[k].status[0]}/${byDt[k].scrStatus[0]} div=${byDt[k].divNormRms.toFixed(2)} vNyq=${byDt[k].velNyq.toFixed(2)} sNyq=${byDt[k].scrNyq.toFixed(2)}]`).join(' | '));
    }

    // T6b: Print mode sweep (fluid vs jets)
    const printSigs = quick ? ['1', '2*2', 'o', '*632', '3333', '23i', 'iif'] : ['1', '2*2', '*532', 'o', '*632', '*22i', '3333', '237', '23i', 'iif', '23f', 'oo'];
    console.log(`  -- T6b Print mode sweep (fluid vs jets) across ${printSigs.length} orbifolds --`);
    for (const sig of printSigs) {
      await pPage.evaluate((s) => {
        const spy = window.__faithSpy;
        spy.rafPaused = false;
        spy.lastWrite = {};
        location.hash = `#k=${encodeURIComponent(s)}&print=fluid&sync=direct&r=${Math.random().toString(36).slice(2, 6)}`;
      }, sig);
      await pPage.waitForTimeout(120);
      const rFluid = await evaluateCurrentLivePage(pPage, { steps: 60, frames: capFrames, dt: 1 / 60, printMode: 'fluid', label: `${sig}:fluid` });
      let rJets = results.live.find((x) => x.ascii === sig);
      if (!rJets) {
        await pPage.evaluate((s) => {
          const spy = window.__faithSpy;
          spy.rafPaused = false;
          spy.lastWrite = {};
          location.hash = `#k=${encodeURIComponent(s)}&print=jets&sync=direct&r=${Math.random().toString(36).slice(2, 6)}`;
        }, sig);
        await pPage.waitForTimeout(120);
        rJets = await evaluateCurrentLivePage(pPage, { steps: 120, frames: capFrames, dt: 1 / 60, printMode: 'jets', label: `${sig}:jets` });
      }
      const pRow = (r) => ({ divRms: r.t1.divNormRms, velNyq: r.t2.vel.nyquistPower, scrNyq: r.t2.screen.nyquistPower, scrP4Amp: r.t2.screen.p4MaxAmp, seam: r.t3.seamRatioVel, sym: r.t4.symVelErr, status: r.verdict.overall.status, scrStatus: r.verdict.screenVerdict.status });
      const row = { sig, kind: rFluid.kind, fluid: pRow(rFluid), jets: pRow(rJets) };
      results.params.print.push(row);
      console.log(`    ${sig.padEnd(6)} fluid:[${row.fluid.status[0]}/${row.fluid.scrStatus[0]} div=${row.fluid.divRms.toFixed(2)} vNyq=${row.fluid.velNyq.toFixed(2)} p4A=${row.fluid.scrP4Amp.toFixed(1)}] | jets:[${row.jets.status[0]}/${row.jets.scrStatus[0]} div=${row.jets.divRms.toFixed(2)} vNyq=${row.jets.velNyq.toFixed(2)} p4A=${row.jets.scrP4Amp.toFixed(1)}]`);
    }

    // T6c: Extreme Fenchel–Nielsen lengths & twists (with VALID active cuts `&p=...&c=...`!)
    const sliderConfigs = quick
      ? [
        { sig: '3333', tag: 'short(0.7)',   hash: '#k=3333&p=01a.a23&c=0.7_0_1&print=jets&sync=direct' },
        { sig: '3333', tag: 'long(5.0)+tw', hash: '#k=3333&p=01a.a23&c=5.0_0.35_1&print=jets&sync=direct' },
        { sig: 'ff',   tag: 'short(0.6)',   hash: '#k=ff&c=0.6_0_1&print=jets&sync=direct' },
        { sig: 'iif',  tag: 'short(0.7)',   hash: '#k=iif&p=01a&c=0.7_0_1_m0&print=jets&sync=direct' },
        { sig: 'iif',  tag: 'long(5.0)',    hash: '#k=iif&p=01a&c=5.0_0_1_m0&print=jets&sync=direct' },
        { sig: 'oo',   tag: 'short(0.8)',   hash: '#k=oo&p=aAc.cbB&c=0.8_0_1_o0/0.8_0_2_o1/1.8_0_0&print=jets&sync=direct' },
      ]
      : [
        { sig: '3333', tag: 'short(0.7)',   hash: '#k=3333&p=01a.a23&c=0.7_0_1&print=jets&sync=direct' },
        { sig: '3333', tag: 'default',      hash: '#k=3333&p=01a.a23&c=2.63392_0_1&print=jets&sync=direct' },
        { sig: '3333', tag: 'long(5.0)+tw', hash: '#k=3333&p=01a.a23&c=5.0_0.35_1&print=jets&sync=direct' },
        { sig: 'ff',   tag: 'short(0.6)',   hash: '#k=ff&c=0.6_0_1&print=jets&sync=direct' },
        { sig: 'ff',   tag: 'long(5.0)',    hash: '#k=ff&c=5.0_0_1&print=jets&sync=direct' },
        { sig: 'iif',  tag: 'short(0.7)',   hash: '#k=iif&p=01a&c=0.7_0_1_m0&print=jets&sync=direct' },
        { sig: 'iif',  tag: 'user(2.4)',    hash: '#k=iif&p=01a&c=2.4_0_1_m0&print=jets&sync=direct' },
        { sig: 'iif',  tag: 'long(5.0)',    hash: '#k=iif&p=01a&c=5.0_0_1_m0&print=jets&sync=direct' },
        { sig: '23f',  tag: 'short(0.7)',   hash: '#k=23f&p=01a&c=0.7_0_1_m0&print=jets&sync=direct' },
        { sig: '23f',  tag: 'long(5.0)',    hash: '#k=23f&p=01a&c=5.0_0_1_m0&print=jets&sync=direct' },
        { sig: 'fff',  tag: 'short(0.8)',   hash: '#k=fff&p=abc&c=0.8_0_1_m0/0.8_0_2_m1/0.8_0_3_m2&print=jets&sync=direct' },
        { sig: 'fff',  tag: 'long(4.5)',    hash: '#k=fff&p=abc&c=4.5_0_1_m0/4.5_0_2_m1/4.5_0_3_m2&print=jets&sync=direct' },
        { sig: 'oo',   tag: 'short(0.8)',   hash: '#k=oo&p=aAc.cbB&c=0.8_0_1_o0/0.8_0_2_o1/1.8_0_0&print=jets&sync=direct' },
        { sig: 'oo',   tag: 'long(4.5)+tw', hash: '#k=oo&p=aAc.cbB&c=4.5_0.35_1_o0/4.5_0.35_2_o1/3.6_0_0&print=jets&sync=direct' },
      ];
    console.log(`  -- T6c Extreme Fenchel–Nielsen lengths & twists (${sliderConfigs.length} active-cut configs) --`);
    for (const sc of sliderConfigs) {
      await pPage.evaluate((h) => {
        const spy = window.__faithSpy;
        spy.rafPaused = false;
        spy.lastWrite = {};
        location.hash = h;
      }, sc.hash);
      await pPage.waitForTimeout(130);
      const r = await evaluateCurrentLivePage(pPage, { steps: 120, frames: capFrames, dt: 1 / 60, printMode: 'jets', label: `${sc.sig}:${sc.tag}` });
      const row = {
        sig: sc.sig, tag: sc.tag, hash: sc.hash,
        divRms: r.t1.divNormRms, velNyq: r.t2.vel.nyquistPower, scrNyq: r.t2.screen.nyquistPower, scrP4Amp: r.t2.screen.p4MaxAmp,
        seam: r.t3.seamRatioVel, sym: r.t4.symVelErr,
        cDyePx: r.screen.centerDyePxP90, texelStretch: r.t7.texelStretch, deadFrac: r.t7.deadDomainFrac, boxAspect: r.t7.boxAspect,
        status: r.verdict.overall.status, scrStatus: r.verdict.screenVerdict.status, worstKey: r.verdict.overall.worstKey, maxRatio: r.verdict.overall.maxRatio,
      };
      results.params.sliders.push(row);
      console.log(`    ${(sc.sig + ' ' + sc.tag).padEnd(18)} [${row.status[0]}/${row.scrStatus[0]}] div=${row.divRms.toFixed(3)} vNyq=${row.velNyq.toFixed(2)} cDyePx=${row.cDyePx.toFixed(1)} stretch=${row.texelStretch.toFixed(1)}x aspect=${(row.boxAspect || 1).toFixed(2)}`);
    }

    // T6d: Interactive Twist-Drag REMAP_FS Blur Degradation Test (directly reproducing user screenshot #5!)
    // Uses print=fluid (starter burst -> sharp swirls, zero fresh jets repainting over blur) to isolate
    // pure REMAP_FS bilinear diffusion across 30 incremental Twist drag steps!
    console.log('  -- T6d Interactive Twist-Drag Blur Degradation (30 incremental Twist steps -> REMAP_FS) --');
    const twistCases = [
      { sig: '3333', cutId: 1, hash: '#k=3333&p=01a.a23&c=2.63392_0_1&print=fluid&sync=direct', showCut: 1 },
      { sig: 'oo',   cutId: 1, hash: '#k=oo&p=aAc.cbB&c=2_0_1_o0/2_0_2_o1/3.6_0_0&print=fluid&sync=direct', showCut: 1 },
      { sig: 'oooo', cutId: 4, hash: '#k=oooo&print=fluid&sync=direct', showCut: 4 },
      { sig: 'ooooo', cutId: 5, hash: '#k=ooooo&print=fluid&sync=direct', showCut: 5 },
    ];
    for (const tc of twistCases) {
      await pPage.goto(`${baseUrl}/site/index.html${tc.hash}`, { waitUntil: 'load' });
      await pPage.waitForTimeout(250);
      const tb = await pPage.evaluate(async ({ cutId, showCut, baseUrl }) => {
        const M = await import(`${baseUrl}/standalone/fenchel-nielsen/tools/fluid-faithfulness-metrics.mjs`);
        const spy = window.__faithSpy;
        if (window.fn && window.fn.flags && typeof window.fn.flags.set === 'function') {
          window.fn.flags.set({ 'fluid.deferSliderDomain': false });
        }
        spy.rafPaused = true;
        window.fn.fluidBurst(6);
        for (let i = 0; i < 45; i++) spy.stepRAF(16.67);
        if (showCut && typeof window.fn.show === 'function') {
          window.fn.show(showCut);
          for (let i = 0; i < 45; i++) spy.stepRAF(16.67);
        }
        spy.captureDisplay = true;
        spy.stepRAF(16.67);
        spy.captureDisplay = false;
        const dBefore = spy.lastDisplay || spy.renderDisplayAndCapture();
        const sBefore = M.computeScreenSharpness(dBefore.data, dBefore.w, dBefore.h, 'H', 'disc');

        // Measure pure REMAP_FS diffusion across 30 incremental Twist drag frames (0 -> 0.45)!
        const remaps0 = spy.remapCalls;
        const twEl = document.getElementById(`tw${cutId}`) || document.querySelector('#cards input[id^="tw"]');
        let stepsApplied = 0;
        if (twEl) {
          for (let s = 1; s <= 30; s++) {
            twEl.value = String((s / 30) * 0.45);
            twEl.dispatchEvent(new Event('input', { bubbles: true }));
            spy.stepRAF(16.67);
            stepsApplied++;
          }
          twEl.dispatchEvent(new Event('change', { bubbles: true }));
          spy.stepRAF(16.67);
        }
        const remapPasses = spy.remapCalls - remaps0;
        spy.captureDisplay = true;
        spy.stepRAF(16.67);
        spy.captureDisplay = false;
        const dAfter = spy.lastDisplay || spy.renderDisplayAndCapture();
        const sAfter = M.computeScreenSharpness(dAfter.data, dAfter.w, dAfter.h, 'H', 'disc');
        const centerLoss = sBefore.sharpnessCenter > 1e-4 ? Math.max(0, 1 - sAfter.sharpnessCenter / sBefore.sharpnessCenter) : 0;
        const fullLoss = sBefore.sharpnessFull > 1e-4 ? Math.max(0, 1 - sAfter.sharpnessFull / sBefore.sharpnessFull) : 0;
        return {
          stepsApplied,
          remapPasses,
          sharpCenterBefore: sBefore.sharpnessCenter,
          sharpCenterAfter: sAfter.sharpnessCenter,
          sharpFullBefore: sBefore.sharpnessFull,
          sharpFullAfter: sAfter.sharpnessFull,
          centerToRimBefore: sBefore.centerToRimSharpness,
          centerToRimAfter: sAfter.centerToRimSharpness,
          centerBlurLoss: centerLoss,
          fullBlurLoss: fullLoss,
          grade: M.gradeMetric('twistBlurLoss', fullLoss),
        };
      }, { cutId: tc.cutId, showCut: tc.showCut, baseUrl });
      const liveHandle = await evaluateCurrentLivePage(pPage, { steps: 5, frames: 8, dt: 1 / 60, printMode: 'fluid', label: `${tc.sig}:handle${tc.cutId}` });
      const row = { sig: tc.sig, cutId: tc.cutId, ...tb, centerDyePxP90: liveHandle.screen.centerDyePxP90, centerSimPxP90: liveHandle.screen.centerSimPxP90 };
      results.params.twistBlur.push(row);
      console.log(
        `    ${(tc.sig + ' tw' + tc.cutId).padEnd(11)} [${tb.grade.status.padEnd(4)}] steps=${tb.stepsApplied} remaps=${tb.remapPasses} | `
        + `fullSharp: ${tb.sharpFullBefore.toFixed(3)} -> ${tb.sharpFullAfter.toFixed(3)} (loss ${(tb.fullBlurLoss * 100).toFixed(1)}%) | `
        + `centerSharp: ${tb.sharpCenterBefore.toFixed(3)} -> ${tb.sharpCenterAfter.toFixed(3)} | `
        + `cDyePx=${row.centerDyePxP90.toFixed(1)} cSimPx=${row.centerSimPxP90.toFixed(1)}`
      );
    }
    await pPage.close();
  }

  // ===============================================================================================
  // SUITE 4 (T7): Zoomed Singularity, Cusp, Funnel & Far-Handle Views (All 5 Exact User Reports!)
  // ===============================================================================================
  if (mode === 'all' || mode === 'singularities') {
    console.log('\n=== SUITE 4 (T7): ZOOMED SINGULARITY, CUSP, FUNNEL & HIGH-GENUS HANDLE VIEWS ===');
    const sPage = await ctx.newPage();
    const cases = [
      { id: 'user-1-south-pole',  desc: 'User report #1: Bare sphere 1 looking at South Pole (0,0,-1)',   hash: '#k=1&print=jets&v=0.4648859_-0.8791454_0.0868484_0.0586661&toy=1&sync=direct' },
      { id: 'user-2star2-sphere', desc: 'User report #1: Sphere 2*2 (octahedral period-2 oscillation)',   hash: '#k=2*2&print=jets&sync=direct' },
      { id: 'user-iif-osc-uhp',   desc: 'User report #2: ∞∞f UHP cusp oscillation (oscillate.mov)',       hash: '#k=iif&p=01a&c=2.4_0_1_m0&chart=uhp&print=jets&v=0_-0.096733129_1.2310518325_-0.2525904631&toy=1&sync=direct' },
      { id: 'user-25i-cusp-uhp',  desc: 'User report #4: 25∞ zoomed UHP cusp (blocky horoballs + 15Hz)',  hash: '#k=25i&p=012&c=&chart=uhp&print=jets&v=0_1.6209946127_2.6315124494_1.0365760769&toy=1&sync=direct' },
      { id: 'user-oooo-handle4',  desc: 'User report #5: Genus-4 oooo centered on far handle o4+/o4-',    hash: '#k=oooo&print=jets&sync=direct', showCut: 4 },
      { id: 'user-ooooo-handle5', desc: 'User report #5: Genus-5 ooooo centered on far handle o5+/o5-',   hash: '#k=ooooo&print=jets&sync=direct', showCut: 5 },
      { id: 'cusp-23i-uhp',       desc: 'Modular cusp 23∞ in UHP',                                        hash: '#k=23i&chart=uhp&print=jets&sync=direct' },
      { id: 'cusp-iiii-uhp',      desc: 'Four-cusp sphere ∞∞∞∞ in UHP',                                   hash: '#k=iiii&chart=uhp&print=jets&sync=direct' },
      { id: 'cusp-22stari-uhp',   desc: 'Ideal crown 22*∞ in UHP',                                        hash: '#k=22*i&chart=uhp&print=jets&sync=direct' },
      { id: 'funnel-23f-uhp',     desc: 'Super-critical modular funnel 23f in UHP',                       hash: '#k=23f&chart=uhp&print=jets&sync=direct' },
      { id: 'funnel-ff-uhp',      desc: 'Hyperbolic cylinder ff in UHP',                                  hash: '#k=ff&chart=uhp&print=jets&sync=direct' },
      { id: 'funnel-of-uhp',      desc: 'One-holed torus funnel of in UHP',                               hash: '#k=of&chart=uhp&print=jets&sync=direct' },
    ];

    for (const c of cases) {
      await sPage.goto(`${baseUrl}/site/index.html${c.hash}`, { waitUntil: 'load' });
      await sPage.waitForTimeout(220);
      if (c.showCut) {
        await sPage.evaluate((cutId) => {
          const spy = window.__faithSpy;
          spy.rafPaused = true;
          if (typeof window.fn.show === 'function') {
            window.fn.show(cutId);
            for (let i = 0; i < 45; i++) spy.stepRAF(16.67);
          }
        }, c.showCut);
      }
      const r = await evaluateCurrentLivePage(sPage, { steps: 180, frames: 12, dt: 1 / 60, printMode: 'jets', label: c.id });
      const scr = r.screen;
      const entry = {
        id: c.id,
        desc: c.desc,
        hash: c.hash,
        sig: r.sig,
        kind: r.kind,
        chart: r.chart,
        solver: r.solver,
        hasCuspPatch: r.hasCuspPatch,
        divNormRms: r.t1.divNormRms,
        divNormMax: r.t1.divNormMax,
        fboDivMax: r.t1.fboDivMax,
        velD1D2: r.t2.vel.d1OverD2,
        velNyq: r.t2.vel.nyquistPower,
        scrD1D2: r.t2.screen.d1OverD2,
        scrNyq: r.t2.screen.nyquistPower,
        scrP2Frac: r.t2.screen.p2Frac,
        scrP4Frac: r.t2.screen.p4Frac,
        scrP4MaxAmp: r.t2.screen.p4MaxAmp,
        seamVel: r.t3.seamRatioVel,
        seamDye: r.t3.seamRatioDye,
        texelStretch: r.t7.texelStretch,
        deadDomainFrac: r.t7.deadDomainFrac,
        screen: scr,
        status: r.verdict.overall.status,
        screenStatus: r.verdict.screenVerdict.status,
        worstKey: r.verdict.overall.worstKey,
        screenWorstKey: r.verdict.screenVerdict.worstKey,
        screenMaxRatio: r.verdict.screenVerdict.maxRatio,
      };
      results.singularities.push(entry);
      console.log(
        `  [ALL:${entry.status[0]} SCR:${entry.screenStatus[0]}] ${entry.id.padEnd(19)} | `
        + `scr: p2Nyq=${entry.scrNyq.toFixed(2)} p4Frac=${(entry.scrP4Frac * 100).toFixed(1)}% p4Amp=${entry.scrP4MaxAmp.toFixed(1)} | `
        + `blur: cDyePx=${scr.centerDyePxP90.toFixed(1)} fullDyePx=${scr.dyePxP90.toFixed(1)} cSimPx=${scr.centerSimPxP90.toFixed(1)} c/rSharp=${scr.centerToRimSharpness.toFixed(2)} | `
        + `visDead=${(scr.visibleDeadFrac * 100).toFixed(1)}% worstScr=${entry.screenWorstKey || '-'}`
      );
    }
    await sPage.close();
  }
} finally {
  totalRuntimeMs = Date.now() - tStart;
  results.meta.runtimeMs = totalRuntimeMs;
  await browser.close();
  server.close();
}

// =================================================================================================
// Write JSON and/or Markdown report
// =================================================================================================

if (opt.json) {
  fs.mkdirSync(path.dirname(path.resolve(opt.json)), { recursive: true });
  fs.writeFileSync(path.resolve(opt.json), JSON.stringify(results, null, 2));
  console.log(`\nWrote JSON results to ${path.resolve(opt.json)}`);
}

if (opt.out) {
  const md = formatMarkdownReport(results);
  fs.mkdirSync(path.dirname(path.resolve(opt.out)), { recursive: true });
  fs.writeFileSync(path.resolve(opt.out), md);
  console.log(`Wrote Markdown report to ${path.resolve(opt.out)}`);
}

const liveGeom = results.live.filter((r) => !r.skipped);
const nPass = liveGeom.filter((r) => r.verdict.overall.status === 'PASS').length;
const nWarn = liveGeom.filter((r) => r.verdict.overall.status === 'WARN').length;
const nFail = liveGeom.filter((r) => r.verdict.overall.status === 'FAIL').length;
const sPass = liveGeom.filter((r) => r.verdict.screenVerdict.status === 'PASS').length;
const sWarn = liveGeom.filter((r) => r.verdict.screenVerdict.status === 'WARN').length;
const sFail = liveGeom.filter((r) => r.verdict.screenVerdict.status === 'FAIL').length;
const bPass = results.benchmarks.filter((b) => b.verdict.status === 'PASS').length;
const bFail = results.benchmarks.filter((b) => b.verdict.status === 'FAIL').length;
console.log(`\nDone in ${(totalRuntimeMs / 1000).toFixed(1)}s | Live (${liveGeom.length}): Full [${nPass}P/${nWarn}W/${nFail}F], Screen-Space [${sPass}P/${sWarn}W/${sFail}F] | Benchmarks: ${results.benchmarks.length} (${bPass}P/${bFail}F)`);

if (opt['fail-on-error'] && (nFail > 0 || bFail > 0)) process.exit(1);

// =================================================================================================
// Markdown Report Formatter
// =================================================================================================

function fmt(x, d = 3) { return x === null || x === undefined || !Number.isFinite(x) ? '—' : x.toFixed(d); }
function pct(x, d = 1) { return x === null || x === undefined || !Number.isFinite(x) ? '—' : `${(x * 100).toFixed(d)}%`; }

function formatMarkdownReport(R) {
  const lines = [];
  const live = R.live.filter((r) => !r.skipped);
  const byKind = { S: live.filter((r) => r.kind === 'S'), E: live.filter((r) => r.kind === 'E'), H: live.filter((r) => r.kind === 'H') };
  const counts = (arr, sel = (r) => r.verdict.overall.status) => ({
    n: arr.length,
    pass: arr.filter((r) => sel(r) === 'PASS').length,
    warn: arr.filter((r) => sel(r) === 'WARN').length,
    fail: arr.filter((r) => sel(r) === 'FAIL').length,
  });
  const allC = counts(live);
  const scrC = counts(live, (r) => r.verdict.screenVerdict.status);

  lines.push('# Fluid Solver Faithfulness Evaluation Report');
  lines.push('');
  lines.push('> **Guiding Definition (Screen-Space Infinite-Precision Faithfulness):** Faithfulness is measured by how closely the rendered pixels on screen match an infinite-precision incompressible Navier–Stokes simulation of the visible part of the orbifold — covering visual temporal stability (30 Hz period-2 flicker & 15 Hz period-4 strobe), screen-space resolution/blurriness (`pxPerDyeTexel`, `pxPerSimTexel`, Twist-drag sharpness retention), visible dead zones, and screen-weighted PDE invariants (covariant divergence, seams/poles, group symmetry, conservation).');
  lines.push('');
  lines.push(`- **Generated:** ${R.meta.timestamp}`);
  lines.push(`- **Harness:** \`standalone/fenchel-nielsen/tools/fluid-faithfulness.mjs\` (mode=\`${R.meta.mode}\`, warmup=${R.meta.warmupSteps} steps, T2 window=${R.meta.capFrames} frames, runtime=${(R.meta.runtimeMs / 1000).toFixed(1)}s)`);
  lines.push(`- **Screen-Space Faithfulness (${scrC.n} orbifolds):** **${scrC.pass} PASS**, **${scrC.warn} WARN**, **${scrC.fail} FAIL**`);
  lines.push(`- **Full PDE + Screen Faithfulness (${allC.n} orbifolds):** **${allC.pass} PASS**, **${allC.warn} WARN**, **${allC.fail} FAIL**`);
  lines.push('');

  lines.push('## 1. Faithfulness Criteria & Mathematically Justified Thresholds');
  lines.push('');
  lines.push('Each metric is normalized to violation ratio `r = max(0, value - ideal) / (fail - ideal)`, giving **margin-to-violation** `m = 1 - r` (`m > 0` passes/warns; `m <= 0` violates the condition by factor `r`).');
  lines.push('');
  lines.push('| Test | Metric | Ideal | PASS | FAIL | Mathematical & Perceptual Rationale |');
  lines.push('|---|---|---:|---:|---:|---|');
  const testMap = {
    divNormRms: 'T1', divNormMax: 'T1', tangencyErr: 'T1',
    velD1OverD2: 'T2', velNyquist: 'T2', velP2Frac: 'T2', divNyquist: 'T2', screenD1OverD2: 'T2', screenNyquist: 'T2', screenP2Frac: 'T2', screenP4Frac: 'T2', screenP4MaxAmp: 'T2',
    checkerVel: 'T3', checkerPress: 'T3', seamRatioVel: 'T3', seamRatioDye: 'T3', centerDyePxP90: 'T3-Blur', dyePxP90: 'T3-Blur', centerSimPxP90: 'T3-Blur', visibleDeadFrac: 'T3-Blur',
    symVelErr: 'T4', symDyeErr: 'T4', mirrorFluxErr: 'T4', coneVelErr: 'T4',
    benchDivRms: 'T5', benchVelL2Err: 'T5', benchKeDrift: 'T5', benchDyeDrift: 'T5', benchNyquist: 'T5',
    speedClampFrac: 'T6', chartColorErr: 'T6', twistBlurLoss: 'T6-Blur',
    texelStretch: 'T7', deadDomainFrac: 'T7', rimWallJump: 'T7',
  };
  for (const [k, th] of Object.entries(R.meta.thresholds)) {
    lines.push(`| ${testMap[k] || '—'} | \`${k}\` | ${th.ideal || 0} | < ${th.pass} | >= ${th.fail} | ${th.rationale} |`);
  }
  lines.push('');

  if (live.length) {
    lines.push('## 2. Executive Summary by Geometry (`S²`, `E²`, `H²`)');
    lines.push('');
    lines.push('| Geometry | Solver | Count | Screen P/W/F | Full P/W/F | Med `divRms` | Max `divMax` | Med `velNyq` | Med `scrNyq` | Max `scrP4Amp` | Med `cDyePx` | Max `cDyePx` | Med `seamV` | Med `symV` |');
    lines.push('|---|---|---:|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
    const med = (arr) => { const s = arr.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
    const mx = (arr) => { const s = arr.filter(Number.isFinite); return s.length ? Math.max(...s) : null; };
    for (const [k, arr] of Object.entries(byKind)) {
      if (!arr.length) continue;
      const cf = counts(arr), cs = counts(arr, (r) => r.verdict.screenVerdict.status);
      const solvers = [...new Set(arr.map((r) => r.solver))].join(',');
      lines.push(`| **${k}²** | \`${solvers}\` | ${cf.n} | ${cs.pass}/${cs.warn}/${cs.fail} | ${cf.pass}/${cf.warn}/${cf.fail} | ${fmt(med(arr.map((r) => r.t1.divNormRms)))} | ${fmt(mx(arr.map((r) => r.t1.divNormMax)), 1)} | ${fmt(med(arr.map((r) => r.t2.vel.nyquistPower)), 2)} | ${fmt(med(arr.map((r) => r.t2.screen.nyquistPower)), 2)} | ${fmt(mx(arr.map((r) => r.t2.screen.p4MaxAmp)), 1)} | ${fmt(med(arr.map((r) => r.screen.centerDyePxP90)), 2)} | ${fmt(mx(arr.map((r) => r.screen.centerDyePxP90)), 2)} | ${fmt(med(arr.map((r) => r.t3.seamRatioVel)), 2)}x | ${fmt(med(arr.map((r) => r.t4.symVelErr)))} |`);
    }
    lines.push('');

    lines.push('## 3. Breakdown by Orbifold Family');
    lines.push('');
    lines.push('| Category / Subfamily | Count | Screen P/W/F | Full P/W/F | T1 Fail | T2 Fail | T3 Fail | T4 Fail | T7 Fail | Worst Screen Violation |');
    lines.push('|---|---:|---|---|---:|---:|---:|---:|---:|---|');
    const groups = new Map();
    for (const r of live) {
      const key = `${r.meta.cat} / ${r.meta.sub}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(r);
    }
    for (const [key, arr] of groups.entries()) {
      const cf = counts(arr), cs = counts(arr, (r) => r.verdict.screenVerdict.status);
      const fT = (t) => arr.filter((r) => r.verdict.byTest[t].status === 'FAIL').length;
      const worst = [...arr].sort((a, b) => b.verdict.screenVerdict.maxRatio - a.verdict.screenVerdict.maxRatio)[0];
      lines.push(`| ${key} | ${cf.n} | ${cs.pass}/${cs.warn}/${cs.fail} | ${cf.pass}/${cf.warn}/${cf.fail} | ${fT('T1')} | ${fT('T2')} | ${fT('T3')} | ${fT('T4')} | ${fT('T7')} | \`${worst.ascii}\` (${worst.verdict.screenVerdict.worstKey} ${fmt(worst.verdict.screenVerdict.maxRatio, 2)}x) |`);
    }
    lines.push('');

    lines.push('## 4. Worst-Offending Famous Orbifolds (Ranked by Screen-Space Discrepancy)');
    lines.push('');
    const rankedScr = [...live].sort((a, b) => b.verdict.screenVerdict.maxRatio - a.verdict.screenVerdict.maxRatio);
    lines.push('| Rank | Orbifold | Kind | Screen / Full | Worst Screen Violation (Ratio / Margin) | `scrNyq` | `scrP4Amp` (`p4%`) | `cDyePx` | `cSimPx` | `divRms` | `velNyq` | `seamVel` | `symVel` |');
    lines.push('|---:|---|---|---|---|---:|---|---:|---:|---:|---:|---:|---:|');
    for (let i = 0; i < Math.min(35, rankedScr.length); i++) {
      const r = rankedScr[i];
      const sv = r.verdict.screenVerdict, ov = r.verdict.overall;
      lines.push(`| ${i + 1} | \`${r.ascii}\` (${r.meta.name}) | ${r.kind} | **${sv.status}** / ${ov.status} | \`${sv.worstKey || '—'}\` (${fmt(sv.maxRatio, 2)}x / ${fmt(sv.margin, 2)}) | ${fmt(r.t2.screen.nyquistPower, 2)} | ${fmt(r.t2.screen.p4MaxAmp, 1)} (${pct(r.t2.screen.p4Frac)}) | ${fmt(r.screen.centerDyePxP90, 2)} | ${fmt(r.screen.centerSimPxP90, 1)} | ${fmt(r.t1.divNormRms)} | ${fmt(r.t2.vel.nyquistPower, 2)} | ${fmt(r.t3.seamRatioVel, 2)}x | ${fmt(r.t4.symVelErr)} |`);
    }
    lines.push('');

    lines.push('## 5. Margin-to-Violation on Passing & Warning Orbifolds (Closest to Failing on Screen)');
    lines.push('');
    const nonFail = rankedScr.filter((r) => r.verdict.screenVerdict.status !== 'FAIL').slice(0, 25);
    lines.push('| Orbifold | Kind | Screen Verdict | Tightest Screen Constraint | Value | Fail Limit | Margin (`1 - r`) |');
    lines.push('|---|---|---|---|---:|---:|---:|');
    for (const r of nonFail) {
      const sv = r.verdict.screenVerdict;
      const g = sv.worstKey ? (r.verdict.grades[sv.worstKey] || { value: r.screen[sv.worstKey], fail: R.meta.thresholds[sv.worstKey]?.fail }) : null;
      lines.push(`| \`${r.ascii}\` | ${r.kind} | ${sv.status} | \`${sv.worstKey || '—'}\` | ${g ? fmt(g.value, 3) : '—'} | ${g ? g.fail : '—'} | ${pct(sv.margin)} |`);
    }
    lines.push('');
  }

  if (R.benchmarks.length) {
    lines.push('## 6. T5 Exact Analytical & Physical Conservation Benchmarks (vs Infinite Precision)');
    lines.push('');
    lines.push('Controlled unforced runs (`velFade=1`, `dyeFade=1`, `curl=0`, `seep=0`, 60 steps at `dt=1/60`, independent of Jets):');
    lines.push('');
    lines.push('| Benchmark | Solver | Verdict | `div₀` | `div_T` | `fboMax` | KE Kept (Drift) | Dye Mass Kept (Drift) | Vel L2 Err | Exact Dye L2 Err | Pole Err | `velNyq` | `seamVel` |');
    lines.push('|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
    for (const b of R.benchmarks) {
      lines.push(`| ${b.name} | \`${b.solver}\` | **${b.verdict.status}** | ${fmt(b.div0, 4)} | ${fmt(b.divT, 4)} | ${fmt(b.divTFboMax, 1)} | ${pct(b.keRatio)} (${pct(b.keDrift)}) | ${pct(b.dyeRatio)} (${pct(b.dyeDrift)}) | ${fmt(b.velL2Err)} | ${fmt(b.dyeL2Err)} | ${fmt(b.poleVelErr)} | ${fmt(b.nyquistPower)} | ${fmt(b.seamRatioVel, 2)}x |`);
    }
    lines.push('');
  }

  if (R.refinement.length) {
    lines.push('### 6b. T5e Grid-Refinement Screen Convergence (`128/256` coarse vs `160/512` fine)');
    lines.push('');
    lines.push('| Orbifold | Coarse Grid | Fine Grid | Screen RGB RMS Discrepancy | Relative L2 Discrepancy |');
    lines.push('|---|---|---|---:|---:|');
    for (const rf of R.refinement) {
      lines.push(`| \`${rf.sig}\` | ${rf.coarse} | ${rf.fine} | ${fmt(rf.rmsRgbErr, 4)} | ${pct(rf.relRgbErr)} |`);
    }
    lines.push('');
  }

  if (R.chartInvariance.length) {
    lines.push('## 7. T5d Chart Invariance (`disc` vs `uhp` vs `klein`)');
    lines.push('');
    lines.push('| Orbifold | PDE `div` Spread | `disc` (`scrNyq`, `p4Amp`, `cDyePx`) | `uhp` (`scrNyq`, `p4Amp`, `cDyePx`) | `klein` (`scrNyq`, `p4Amp`, `cDyePx`) |');
    lines.push('|---|---:|---|---|---|');
    for (const c of R.chartInvariance) {
      const fC = (x) => `${fmt(x.scrNyq, 2)}, ${fmt(x.scrP4Amp, 1)}, ${fmt(x.cDyePx, 2)} (**${x.status}**)`;
      lines.push(`| \`${c.sig}\` | ${fmt(c.pdeDivSpread, 4)} | ${fC(c.charts.disc)} | ${fC(c.charts.uhp)} | ${fC(c.charts.klein)} |`);
    }
    lines.push('');
  }

  if (R.params.dt.length || R.params.print.length || R.params.sliders.length || R.params.twistBlur.length) {
    lines.push('## 8. T6 Parameter Stability & Interactive Twist-Drag Blur');
    lines.push('');
    if (R.params.dt.length) {
      lines.push('### 8a. Timestep Sweep (`dt = 1/60, 1/30, 1/20`)');
      lines.push('');
      lines.push('| Orbifold | `dt = 1/60` (`div`, `vNyq`, `sNyq`, `p4Amp`, scr) | `dt = 1/30` | `dt = 1/20` |');
      lines.push('|---|---|---|---|');
      for (const r of R.params.dt) {
        const fD = (d) => `${fmt(d.divNormRms, 2)}, ${fmt(d.velNyq, 2)}, ${fmt(d.scrNyq, 2)}, ${fmt(d.scrP4Amp, 1)} (**${d.scrStatus}**)`;
        lines.push(`| \`${r.sig}\` | ${fD(r.byDt['1/60'])} | ${fD(r.byDt['1/30'])} | ${fD(r.byDt['1/20'])} |`);
      }
      lines.push('');
    }
    if (R.params.print.length) {
      lines.push('### 8b. Print Mode (`fluid` vs `jets`)');
      lines.push('');
      lines.push('| Orbifold | Kind | `fluid` (`div`, `vNyq`, `sNyq`, `p4Amp`, scr) | `jets` (`div`, `vNyq`, `sNyq`, `p4Amp`, scr) |');
      lines.push('|---|---|---|---|');
      for (const r of R.params.print) {
        const fP = (p) => `${fmt(p.divRms, 2)}, ${fmt(p.velNyq, 2)}, ${fmt(p.scrNyq, 2)}, ${fmt(p.scrP4Amp, 1)} (**${p.scrStatus}**)`;
        lines.push(`| \`${r.sig}\` | ${r.kind} | ${fP(r.fluid)} | ${fP(r.jets)} |`);
      }
      lines.push('');
    }
    if (R.params.sliders.length) {
      lines.push('### 8c. Extreme Fenchel–Nielsen Cut Lengths & Twists');
      lines.push('');
      lines.push('| Orbifold | Regime | Screen / Full | `divRms` | `velNyq` | `p4Amp` | `cDyePx` | `stretch` | `dead%` | Aspect |');
      lines.push('|---|---|---|---:|---:|---:|---:|---:|---:|---:|');
      for (const r of R.params.sliders) {
        lines.push(`| \`${r.sig}\` | ${r.tag} | **${r.scrStatus}** / ${r.status} | ${fmt(r.divRms, 3)} | ${fmt(r.velNyq, 2)} | ${fmt(r.scrP4Amp, 1)} | ${fmt(r.cDyePx, 2)} | ${fmt(r.texelStretch, 1)}x | ${pct(r.deadFrac)} | ${fmt(r.boxAspect, 2)} |`);
      }
      lines.push('');
    }
    if (R.params.twistBlur.length) {
      lines.push('### 8d. Interactive Twist-Drag Blur Degradation (30-Step `REMAP_FS` Resampling, User Report #5)');
      lines.push('');
      lines.push('| Orbifold (Cut) | Verdict | `REMAP_FS` Passes | Full Sharpness Before → After | Full Blur Loss | Center Sharpness Before → After | Handle `cDyePx` | Handle `cSimPx` |');
      lines.push('|---|---|---:|---|---:|---|---:|---:|');
      for (const tb of R.params.twistBlur) {
        lines.push(`| \`${tb.sig}\` (cut ${tb.cutId}) | **${tb.grade.status}** | ${tb.remapPasses ?? '—'} | ${fmt(tb.sharpFullBefore, 3)} → ${fmt(tb.sharpFullAfter, 3)} | ${pct(tb.fullBlurLoss)} | ${fmt(tb.sharpCenterBefore, 3)} → ${fmt(tb.sharpCenterAfter, 3)} | ${fmt(tb.centerDyePxP90, 2)} | ${fmt(tb.centerSimPxP90, 1)} |`);
      }
      lines.push('');
    }
  }

  if (R.singularities.length) {
    lines.push('## 9. T7 Zoomed Singularity, Cusp, Funnel & Far-Handle Views (All User-Reported Cases)');
    lines.push('');
    lines.push('| Case | Orbifold (`chart`) | Screen / Full | `scrNyq` | `scrP4Amp` (`p4%`) | `cDyePx` (p90) | `fullDyePx` (p90) | `cSimPx` (p90) | `c/rSharp` | `visDead%` | `stretch` | Worst Screen Violation |');
    lines.push('|---|---|---|---:|---|---:|---:|---:|---:|---:|---:|---|');
    for (const s of R.singularities) {
      const sc = s.screen || {};
      lines.push(`| **${s.id}** | \`${s.sig}\` (\`${s.chart}\`) | **${s.screenStatus}** / ${s.status} | ${fmt(s.scrNyq, 2)} | ${fmt(s.scrP4MaxAmp, 1)} (${pct(s.scrP4Frac)}) | ${fmt(sc.centerDyePxP90, 2)} | ${fmt(sc.dyePxP90, 2)} | ${fmt(sc.centerSimPxP90, 1)} | ${fmt(sc.centerToRimSharpness, 2)} | ${pct(sc.visibleDeadFrac)} | ${fmt(s.texelStretch, 1)}x | \`${s.screenWorstKey || '—'}\` (${fmt(s.screenMaxRatio, 2)}x) |`);
    }
    lines.push('');
  }

  return lines.join('\n') + '\n';
}
