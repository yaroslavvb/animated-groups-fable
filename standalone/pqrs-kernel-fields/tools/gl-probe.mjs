#!/usr/bin/env node
// gl-probe.mjs — what draws a page's canvas, and how fast: WebGL2 or the Canvas2D fallback, float textures,
// texelFetch, the GPU behind it, milliseconds per frame.
//
//   node tools/gl-probe.mjs [page] [--where auto|mini|local] [--uniform name=v1,v2 ...] [--frames 30] [--json out.json]
//       page: a path of the worktree with an optional #hash (default docs/pqrs-visualizations/poincare-series.html#k=3333),
//             or an http(s) URL
//       --uniform: uniforms to set on the page's program for the 1000x1000 replay (a float, vec2, vec3 or vec4;
//             the hub's kernel page needs uInvScale=1.0870,1.0870 so that the disc fills the 1000x1000 target as
//             it fills the canvas). Without it the replay uses the uniforms of the page's last frame.
//
// HOW. Before the page's scripts run, getContext, shaderSource, texImage2D, texStorage2D and drawArrays/drawElements
// are wrapped (counting only; the page behaves the same). After the page settled:
//   context    kinds of context each canvas asked for, and which canvas is the largest
//   float      internal formats of the textures created (RGBA32F = 0x8814), fragment shaders that use texelFetch
//   gpu        WEBGL_debug_renderer_info (hardware, or SwiftShader = software)
//   speed      the page's last draw call replayed N times (a) into the canvas at its own size and (b) into a
//              1000x1000 RGBA8 framebuffer, each replay followed by a 1-pixel readPixels, which waits for the GPU:
//              wall milliseconds per frame. Rough: it includes the readback round trip (about 0.1 to 0.3 ms).
import fs from 'node:fs';
import { openBrowser, gpuInfo } from './browser.mjs';

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const positional = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && argv[i - 1].startsWith('--')));
const target = positional[0] || 'docs/pqrs-visualizations/poincare-series.html#k=3333';
const frames = Number(flag('--frames', 30));
const uniforms = [];
argv.forEach((a, i) => { if (a === '--uniform') { const [n, v] = argv[i + 1].split('='); uniforms.push([n, v.split(',').map(Number)]); } });

const INIT = () => {
  const P = (window.__glprobe = { contexts: [], texFormats: {}, shaders: [], draws: 0, last: null });
  const gc = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
    const ctx = gc.call(this, kind, ...rest);
    P.contexts.push({ kind, ok: !!ctx, cls: this.className || this.id || '' });
    if (ctx && !this.__glkind) this.__glkind = kind;
    return ctx;
  };
  const G = window.WebGL2RenderingContext && WebGL2RenderingContext.prototype;
  if (!G) return;
  const note = (f) => { P.texFormats[f] = (P.texFormats[f] || 0) + 1; };
  const ti = G.texImage2D; G.texImage2D = function (t, l, internal, ...r) { note(internal); return ti.call(this, t, l, internal, ...r); };
  const ts = G.texStorage2D; G.texStorage2D = function (t, l, internal, ...r) { note(internal); return ts.call(this, t, l, internal, ...r); };
  const ss = G.shaderSource; G.shaderSource = function (sh, src) {
    P.shaders.push({ type: this.getShaderParameter(sh, this.SHADER_TYPE), length: src.length, texelFetch: /texelFetch/.test(src), es300: /^\s*#version 300 es/.test(src) });
    return ss.call(this, sh, src);
  };
  const keep = (gl, kind, args) => {
    P.draws++;
    P.last = { gl, kind, args, prog: gl.getParameter(gl.CURRENT_PROGRAM), vao: gl.getParameter(gl.VERTEX_ARRAY_BINDING),
      tex0: (gl.activeTexture(gl.TEXTURE0), gl.getParameter(gl.TEXTURE_BINDING_2D)) };
  };
  const da = (P.da = G.drawArrays); G.drawArrays = function (...a) { keep(this, 'arrays', a); return da.apply(this, a); };
  const de = (P.de = G.drawElements); G.drawElements = function (...a) { keep(this, 'elements', a); return de.apply(this, a); };
  P.replay = (n, size, unis) => {
    const L = P.last; if (!L) return null;
    const gl = L.gl, w0 = gl.drawingBufferWidth, h0 = gl.drawingBufferHeight;
    let fbo = null, tex = null, w = w0, h = h0;
    const saved = [];
    gl.useProgram(L.prog); gl.bindVertexArray(L.vao); gl.activeTexture(gl.TEXTURE0);
    if (size) {
      w = h = size; tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
      fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      for (const [name, v] of unis || []) {
        const loc = gl.getUniformLocation(L.prog, name); if (!loc) continue;
        saved.push([loc, gl.getUniform(L.prog, loc)]);
        gl['uniform' + v.length + 'fv'](loc, new Float32Array(v));
      }
    }
    gl.bindTexture(gl.TEXTURE_2D, L.tex0);
    gl.viewport(0, 0, w, h);
    const px = new Uint8Array(4);
    const one = () => { if (L.kind === 'arrays') P.da.apply(gl, L.args); else P.de.apply(gl, L.args); gl.readPixels(w >> 1, h >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    one(); one();                                   // warm up
    const t0 = performance.now();
    for (let i = 0; i < n; i++) one();
    const ms = (performance.now() - t0) / n;
    for (const [loc, v] of saved) { if (typeof v === 'number') gl.uniform1f(loc, v); else gl['uniform' + v.length + 'fv'](loc, v); }
    if (fbo) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fbo); gl.deleteTexture(tex); }
    gl.bindVertexArray(null); gl.viewport(0, 0, w0, h0);
    return { w, h, ms, centre: Array.from(px) };
  };
};

const B = await openBrowser({ where: flag('--where', process.env.PQRS_BROWSER || 'auto') });
let report;
try {
  const ctx = await B.browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  await ctx.addInitScript(INIT);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(B.url(target), { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  const gpu = await gpuInfo(page);
  const seen = await page.evaluate(() => {
    const P = window.__glprobe;
    const canvases = [...document.querySelectorAll('canvas')].map((c) => ({ cls: c.className || c.id || '', w: c.width, h: c.height, kind: c.__glkind || null }))
      .sort((a, b) => b.w * b.h - a.w * a.h);
    return { canvases, contexts: P.contexts, texFormats: P.texFormats, shaders: P.shaders, draws: P.draws,
      uNumPts: P.last ? (() => { const l = P.last.gl.getUniformLocation(P.last.prog, 'uNumPts'); return l ? P.last.gl.getUniform(P.last.prog, l) : null; })() : null };
  });
  const own = await page.evaluate((n) => window.__glprobe.replay(n, 0, null), frames);
  const k = await page.evaluate(([n, u]) => window.__glprobe.replay(n, 1000, u), [frames, uniforms]);
  const HEX = (f) => '0x' + Number(f).toString(16).toUpperCase();
  const fmt = Object.fromEntries(Object.entries(seen.texFormats).map(([f, c]) => [HEX(f) + (Number(f) === 0x8814 ? ' RGBA32F' : Number(f) === 0x8058 ? ' RGBA8' : ''), c]));
  const main = seen.canvases.find((c) => c.kind) || seen.canvases[0] || null;
  report = {
    page: target, where: B.where, gpu,
    software: /swiftshader|llvmpipe|software/i.test(gpu.renderer || ''),
    mainCanvas: main, canvases: seen.canvases, contextsAsked: seen.contexts,
    drawnByWebGL2: !!(main && main.kind === 'webgl2' && seen.draws > 0),
    textureInternalFormats: fmt, rgba32f: !!seen.texFormats[0x8814],
    fragmentShadersWithTexelFetch: seen.shaders.filter((s) => s.type === 0x8B30 && s.texelFetch).length,
    shaders: seen.shaders, drawCallsSeen: seen.draws, uNumPts: seen.uNumPts,
    msPerFrameAtCanvasSize: own && { w: own.w, h: own.h, ms: +own.ms.toFixed(2), msPerMegapixel: +(own.ms / (own.w * own.h / 1e6)).toFixed(2) },
    msPerFrameAt1000x1000: k && { ms: +k.ms.toFixed(2), centrePixel: k.centre, uniformsSet: uniforms },
    pageErrors: errors,
  };
} finally { await B.close(); }
console.log(JSON.stringify(report, null, 1));
if (flag('--json')) fs.writeFileSync(flag('--json'), JSON.stringify(report, null, 1));
