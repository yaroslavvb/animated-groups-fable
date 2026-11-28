// sphere-gl.js — the graphics card's drawing of a pattern on the ball, for the pattern pane (../pattern.js), on a canvas
// of its own behind the pane's 2D canvas (Fri 27 Nov 2026, week 48). Why: the ball was drawn tile by tile on the 2D
// canvas every frame, 3.4 to 4.3 ms of JavaScript a frame for *532, and on the Intel MacBook's built-in graphics a
// two-finger scroll ran at 46 to 52 frames a second with a frame over 25 ms every few frames.
//
// What it draws, as the pane's canvas did (pattern.js gather() and paintTiles()): the tiles' one tone, the print (the
// commas), the tile edges, the mirrors and the glide axes, in the same colours, widths and alphas and by the same rules
// for a chosen character (the pane works those out and hands them in: render({ edge, stars, glides })). The pane's
// canvas keeps the outlined tile, the marks, the limb's shading and the rim, over this one.
//
// How. Everything that turns with the ball is built once per pattern, in the pattern's own coordinates
// (sphere-mesh.js): the commas as triangles, the edges and mirrors as the very great-circle pieces the canvas strokes.
// A frame is one 3 x 3 matrix (the view), the glide dashes, and a few draw calls, on the canvas's own buffer with 4
// samples a pixel and depth:
//   1. the ball's disc in the tiles' tone;
//   2. the commas (their triangles, turned by the view; whatever is behind the ball, z < 0, is not drawn); the 4 samples
//      antialias their edges, as the pane's canvas does its own (it too fills with 4 samples a pixel: its edges come in
//      quarters);
//   3. each group of lines (the tile edges; each mirror's boundary; each glide's axis): every piece a quad as wide as
//      its stroke and a pixel and a quarter more, laid round the piece on the screen; its round caps and joins and its
//      antialiased rim are worked out per pixel from the distance to the piece, the way this browser's canvas
//      antialiases its own strokes (strokeAntialiasing(): with 4 samples a pixel, or by its share of it, which some
//      canvases add up where a path's pieces lie on each other). At the limb each does what the
//      canvas does (sphere-mesh.js limbPiece()): a tile's outline runs on to the rim, and the canvas strokes the rim
//      where the outline is cut by it (closed()): the inner half of that stroke, a ring just inside the rim, is drawn
//      with the edges; a mirror stops at its last point in front, a little short of the rim (line()). The glide
//      dashes are cut on the screen once a frame, in double precision, as the canvas cuts them (sphere-mesh.js
//      glideDashes()), and drawn as pieces of their own. A stroke the canvas makes once must not darken where its
//      pieces overlap (the tile edges are 12 to 20 percent dark): each group is drawn at a depth of its own, nearer
//      than the last, with the depth test, so that a sample takes one piece of a group and no more: first the pixels
//      some piece covers whole, then the rims, where they are not covered already. Tile edges on a mirror at full
//      strength are left out where the mirror's red, wider and on the same points, covers every pixel they touch;
//   4. the disc's rim cut out with its antialiasing (a ring, multiplying what is there by its coverage).
// The canvas has the pane's canvas's own box (the page's `.pane > canvas` rule: the pane's whole inside) and its own
// size in pixels, the same rounding (pattern.js size()), so that a pixel here is a pixel there at any pixel ratio and
// zoom. (It covered the ball's square on whole css pixels at first: at 1.5x the same ball came out 5,651 pixels apart
// from the canvas's when the square's left edge was on an odd css pixel, against 410 on an even one: the code judge,
// Sat 28 Nov 2026.) Always at full resolution: nothing sharpens when the hand stops; and a frame that would be the
// last one again is not drawn (the canvas keeps its picture).
// It holds its large buffers only while it is shown: hidden, its canvas is one pixel and its pattern is let go (some
// 30 to 40 MB on a desk, 4 samples and depth for every pixel of the pane); the pane makes it only when the first
// pattern on the ball comes.
// Where the canvas offers no samples, a frame of our own is drawn (with as many samples as the card gives, up to 4)
// and resolved onto it. A canvas with samples but no depth is not used (null: the pane draws the ball itself).
//
//   const S = createSphereGL(canvas2d)        null without WebGL 2 (the pane then draws the ball itself)
//   S.setModel({ D, A, tiles, des })         a pattern on the ball: true if it is taken
//   S.render({ W, H, dpr, cx, cy, R, V, px, b, edge: { w, a }, stars: [{ w, a }], glides: [{ w, a, dash: [on, off] }] })
//                                            true: drawn; false: it cannot (the pane draws the ball)
//   S.setVisible(on)   S.release()   S.isReady()   S.canvas   S.setGpuTiming(on)   S.gpuTimerSupported()   S.consumeGpuSamples()   S.info()
// GPU time (S.setGpuTiming, EXT_disjoint_timer_query_webgl2) covers the draw calls; the canvas resolves its 4 samples
// when the frame is shown, outside the timer (tools/gpu-check-ball.mjs; README, Smooth scrolling).

import { PRINT_FRONT, hexToRgb } from '../../vendor/the-folding/palette.js';
import { lineSet, commaSet, commaCount, glideDashes } from './sphere-mesh.js';

// the colours as the pane's canvas paints them: its rgba() strings carry whole 8-bit channels (pattern.js css())
const css8 = (c) => c.map((x) => Math.round(x * 255) / 255);
const FRONT = css8(hexToRgb(PRINT_FRONT[0])), FRONT_INK = css8(hexToRgb(PRINT_FRONT[1]));
const DARK = css8([0.08, 0.09, 0.12]), RED = css8([0.835, 0.369, 0]);
const f6 = (c) => c.map((x) => x.toFixed(6)).join(', ');

// where things go: a point p of the ball, turned by the view (uV), is at uC.xy + uC.z * p.xy on the canvas, in device
// pixels with y up (gl_FragCoord's own), and the canvas is uSize device pixels
const HEAD = `#version 300 es
precision highp float;
uniform vec4 uC;
uniform vec2 uSize;
vec4 clipOf(vec2 f, float z) { return vec4(f / uSize * 2.0 - 1.0, z, 1.0); }
`;
// the disc, a little larger than the ball (the rim is cut out at the end)
const DISC_VS = HEAD + `
void main() {
  vec2 c = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)) * 2.0 - 1.0;
  gl_Position = clipOf(uC.xy + c * (uC.z + 2.0), 0.0);
}`;
const DISC_FS = `#version 300 es
precision highp float;
uniform vec4 uC;
out vec4 o;
void main() {
  if (length(gl_FragCoord.xy - uC.xy) > uC.z + 1.0) discard;
  o = vec4(${f6(FRONT)}, 1.0);
}`;
// the commas
const COMMA_VS = HEAD + `
uniform mat3 uV;
layout(location = 0) in vec3 aP;
out float vZ;
void main() {
  vec3 p = uV * aP;
  vZ = p.z;
  gl_Position = clipOf(uC.xy + uC.z * p.xy, 0.0);
}`;
const COMMA_FS = `#version 300 es
precision highp float;
in float vZ;
out vec4 o;
void main() {
  if (vZ < 0.0) discard;
  o = vec4(${f6(FRONT_INK)}, 1.0);
}`;
// one quad round a piece A -> B on the canvas, wide enough to hold, whole (all 4 samples), every pixel the stroke
// reaches: half a pixel past its edge, and the half diagonal of a pixel more
const QUAD = `
uniform vec4 uLine;        // half the stroke's width (device px), the group's depth, the pass (0: the pixels it covers whole; 1: its rim), the limb's rule
flat out vec4 vSeg;
void quad(vec2 A, vec2 B) {
  vec2 d = B - A;
  float L = length(d);
  vec2 u = L > 1e-4 ? d / L : vec2(1.0, 0.0), nv = vec2(-u.y, u.x);
  float e = uLine.x + 1.25;
  vec2 P = (gl_VertexID < 2 ? A - u * e : B + u * e) + nv * ((gl_VertexID & 1) == 0 ? -e : e);
  vSeg = vec4(A, B);
  gl_Position = clipOf(P, uLine.y);
}`;
// the tile edges and the mirrors: a piece of the ball, a -> b, at the limb as the pane's canvas strokes it
// (sphere-mesh.js limbPiece(), the same rule): uLine.w 0, a tile's outline: a piece going behind the ball runs from its
// end in front to where its chord crosses the limb, put onto the rim; 1, a mirror: only a piece with both ends in front;
// 2: only an outline's pieces across the limb
const LINE_VS = HEAD + QUAD + `
uniform mat3 uV;
layout(location = 0) in vec3 aA;
layout(location = 1) in vec3 aB;
void main() {
  vec3 pa = uV * aA, pb = uV * aB;
  bool fa = pa.z >= 0.0, fb = pb.z >= 0.0, both = fa && fb;
  float mode = uLine.w;
  if ((!fa && !fb) || (mode > 0.5 && mode < 1.5 && !both) || (mode > 1.5 && both)) { vSeg = vec4(0.0); gl_Position = vec4(0.0, 0.0, -2.0, 1.0); return; }
  vec2 a = pa.xy, b = pb.xy;
  if (!both) {
    vec2 r = mix(pa.xy, pb.xy, pa.z / (pa.z - pb.z));
    float l = length(r);
    if (l > 0.0) r /= l;
    if (fa) b = r; else a = r;
  }
  quad(uC.xy + uC.z * a, uC.xy + uC.z * b);
}`;
// a glide's dashes: pieces already on the canvas (device px, y up), cut on the screen once a frame
const DASH_VS = HEAD + QUAD + `
layout(location = 0) in vec4 aS;
void main() { quad(aS.xy, aS.zw); }`;
// a stroke's share of a pixel, as the pane's canvas antialiases its strokes (uSamp, uDup: strokeAntialiasing()): uSamp
// 0, the box of the pixel across the stroke against its width, from the pixel's middle, times uDup (2 where the canvas
// adds up the shares of a path's pieces that lie on each other, as Safari's does, and strokes this line twice: the pane
// strokes every tile edge and mirror once for each tile beside it); 1, how many of 4 points of the pixel the stroke
// covers, at the positions the canvas samples (Chrome on Apple's graphics draws the pane's paths of many pieces with 4
// samples a pixel at the standard positions, (3/8, 1/8), (7/8, 3/8), (1/8, 5/8), (5/8, 7/8) with y down: here y is up).
// dist(p) is the distance from a point of the canvas to the stroke's middle line.
const COVER = `
uniform float uSamp;
uniform float uDup;
float cover(vec2 f, float hw) {
  if (uSamp < 0.5) { float r = dist(f); return min(1.0, uDup * clamp(min(r + hw, 0.5) - max(r - hw, -0.5), 0.0, 1.0)); }
  vec2 b = floor(f);
  return 0.25 * (step(dist(b + vec2(0.375, 0.875)), hw) + step(dist(b + vec2(0.875, 0.625)), hw) + step(dist(b + vec2(0.125, 0.375)), hw) + step(dist(b + vec2(0.625, 0.125)), hw));
}`;
// a piece's share of a pixel: by the distance from the pixel to the piece (its round caps and joins are the distance to
// its ends)
const LINE_FS = `#version 300 es
precision highp float;
uniform vec4 uC;
uniform vec4 uLine;
uniform vec4 uCol;         // premultiplied
flat in vec4 vSeg;
out vec4 o;
float dist(vec2 p) {
  vec2 A = vSeg.xy, d = vSeg.zw - A;
  float L2 = dot(d, d), t = L2 > 1e-8 ? clamp(dot(p - A, d) / L2, 0.0, 1.0) : 0.0;
  return length(p - A - t * d);
}` + COVER + `
void main() {
  vec2 f = gl_FragCoord.xy;
  if (length(f - uC.xy) > uC.z + 1.0) discard;
  float cov = cover(f, uLine.x);
  if (uLine.z < 0.5) { if (cov < 0.999) discard; }
  else if (cov >= 0.999 || cov < 0.002) discard;
  o = uCol * cov;
}`;
// the tile outlines' stroke along the rim (closed() strokes the rim between where an outline goes behind the ball and
// where it comes back; every point of the rim is in some tile cut by it, so it is all of the rim): a ring about the
// limb as wide as the stroke, of which the rim's cut keeps the inner half
const RING_VS = HEAD + `
uniform vec4 uLine;
void main() {
  float a = float(gl_VertexID >> 1) * (6.283185307179586 / 256.0);
  float r = uC.z + ((gl_VertexID & 1) == 1 ? 1.5 : -uLine.x - 1.5);
  gl_Position = clipOf(uC.xy + r * vec2(cos(a), sin(a)), uLine.y);
}`;
const RING_FS = `#version 300 es
precision highp float;
uniform vec4 uC;
uniform vec4 uLine;
uniform vec4 uCol;
out vec4 o;
float dist(vec2 p) { return abs(length(p - uC.xy) - uC.z); }` + COVER + `
void main() {
  if (length(gl_FragCoord.xy - uC.xy) > uC.z + 1.0) discard;
  float cov = cover(gl_FragCoord.xy, uLine.x);
  if (uLine.z < 0.5) { if (cov < 0.999) discard; }
  else if (cov >= 0.999 || cov < 0.002) discard;
  o = uCol * cov;
}`;
// the rim: a ring about the limb multiplies what is there by the disc's coverage of the pixel
const RIM_VS = HEAD + `
void main() {
  float a = float(gl_VertexID >> 1) * (6.283185307179586 / 256.0);
  float r = uC.z + ((gl_VertexID & 1) == 1 ? 2.5 : -1.5);
  gl_Position = clipOf(uC.xy + r * vec2(cos(a), sin(a)), 0.0);
}`;
const RIM_FS = `#version 300 es
precision highp float;
uniform vec4 uC;
out vec4 o;
void main() {
  o = vec4(0.0, 0.0, 0.0, clamp(uC.z - length(gl_FragCoord.xy - uC.xy) + 0.5, 0.0, 1.0));
}`;

/**
 * How this browser's 2D canvas antialiases a stroke: 'samples' (4 samples a pixel at the standard positions: Chrome on
 * Apple's graphics, as the mini's showed on Sat 28 Nov 2026, to 0.001 of a pixel's coverage), 'analytic' (near enough
 * the exact share of the pixel: Chrome drawing on the processor, as on the Intel MacBook, where the samples were 3
 * times as far off), or 'summed' (the exact share, and where a path's pieces lie on each other their shares add up:
 * Safari, as WebKit on the M5 showed the same day, to 0.0004 for a piece stroked once and for one stroked twice; there
 * the pane's tile edges and mirrors, each stroked once for each of the two tiles beside it, came out bolder at their
 * edges than the card drew them, 13,000 pixels of a *532 pane 40 apart). Found once a page: a short stroke, and another
 * stroked twice in one path, on a canvas of its own large enough to be drawn as the pane's canvas is, read back and set
 * against each. (The card drawn by the wrong one leaves 3 times the pixels 16 apart from the canvas's along red lines.)
 */
let strokeAA = null;
export function strokeAntialiasing() {
  if (strokeAA) return strokeAA;
  strokeAA = 'analytic';
  try {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const x = c.getContext('2d');
    if (!x) return strokeAA;
    x.fillStyle = '#000'; x.fillRect(0, 0, 256, 256);
    x.lineWidth = 3.1; x.lineCap = 'round'; x.strokeStyle = '#fff';
    // a piece stroked once (rows 0 to 31), and one stroked twice in the same path (rows 40 to 71)
    const s1 = [4.3, 6.7, 60.1, 25.9], s2 = [4.3, 46.7, 60.1, 65.9], p = new Path2D();
    p.moveTo(s1[0], s1[1]); p.lineTo(s1[2], s1[3]);
    p.moveTo(s2[0], s2[1]); p.lineTo(s2[2], s2[3]); p.moveTo(s2[2], s2[3]); p.lineTo(s2[0], s2[1]);
    p.moveTo(200.2, 200.6); p.lineTo(230.7, 241.3);
    x.stroke(p);
    const d = x.getImageData(0, 0, 64, 72).data, hw = 1.55;
    const dist = (s, px, py) => { const ex = s[2] - s[0], ey = s[3] - s[1], t = Math.max(0, Math.min(1, ((px - s[0]) * ex + (py - s[1]) * ey) / (ex * ex + ey * ey))); return Math.hypot(px - s[0] - t * ex, py - s[1] - t * ey); };
    const e = { a: 0, s: 0, once: 0, twice: 0 };
    let n = 0, m = 0;
    for (let py = 0; py < 72; py++) for (let px = 0; px < 64; px++) {
      const s = py < 36 ? s1 : s2, r = dist(s, px + 0.5, py + 0.5);
      if (r < hw - 1.5 || r > hw + 1.5) continue;            // its edges
      const v = d[4 * (py * 64 + px)] / 255;
      const a = Math.max(0, Math.min(1, Math.min(r + hw, 0.5) - Math.max(r - hw, -0.5)));
      if (s === s1) {
        let sm = 0;
        for (const [qx, qy] of [[0.375, 0.125], [0.875, 0.375], [0.125, 0.625], [0.625, 0.875]]) if (dist(s, px + qx, py + qy) <= hw) sm += 0.25;
        e.a += Math.abs(v - a); e.s += Math.abs(v - sm); n++;
      } else { e.once += Math.abs(v - a); e.twice += Math.abs(v - Math.min(1, 2 * a)); m++; }
    }
    if (n > 50 && e.s < 0.5 * e.a) strokeAA = 'samples';
    else if (m > 50 && e.twice < 0.5 * e.once) strokeAA = 'summed';
  } catch (err) { strokeAA = 'analytic'; }
  return strokeAA;
}

/** A program handed to the card to compile and link (nothing here waits for it; finishProgram does). */
function startProgram(gl, vs, fs, names) {
  const sh = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    return s;
  };
  const p = gl.createProgram(), a = sh(gl.VERTEX_SHADER, vs), b = sh(gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p);
  return { prog: p, a, b, names };
}
/** The program linked (asking waits for it): its uniforms' places; throws if it did not link. */
function finishProgram(gl, s) {
  if (!gl.getProgramParameter(s.prog, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error('sphere-gl: ' + (gl.getShaderInfoLog(s.a) || '') + (gl.getShaderInfoLog(s.b) || '') + gl.getProgramInfoLog(s.prog));
  gl.deleteShader(s.a); gl.deleteShader(s.b);
  const loc = { prog: s.prog };
  for (const n of s.names) loc[n] = gl.getUniformLocation(s.prog, n);
  return loc;
}

export function createSphereGL(canvas2d) {
  if (typeof document === 'undefined' || !canvas2d || !canvas2d.parentElement) return null;
  const tMake = performance.now();
  const cv = document.createElement('canvas');
  cv.className = 'pat-sph';
  // the pane's canvas's own box (the page's `.pane > canvas` rule says the same: the pane's whole inside); no z-index:
  // it comes before the pane's canvas, so it is behind it, and the pane's button and notes, which come after both,
  // stay over both
  cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;display:none;';
  cv.width = 1; cv.height = 1;                // nothing held until there is a pattern to draw
  let gl = null;
  try {
    // the canvas's own 4 samples a pixel and depth: resolved as the frame is shown. (A frame of our own with 4 samples
    // has to be written out whole and read back to be resolved: on the Intel MacBook's built-in graphics that made
    // 4.3 ms of a frame that takes 3.3 this way.)
    gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true, depth: true, stencil: false, preserveDrawingBuffer: false, powerPreference: 'default' });
  } catch (err) { gl = null; }
  if (!gl) return null;

  // P: the programs, once linked (pend: while they are being linked); aa: how the pane's canvas antialiases its strokes
  // (strokeAntialiasing(), once a page: found before the programs are handed to the card, whose compiling its read-back
  // would wait for: 7 ms on the Intel MacBook before them, 37 to 41 after); broken: a program did not link
  let lost = false, P = null, pend = null, broken = false, emptyVao = null, dashVbo = null, dashVao = null;
  const tContext = performance.now();
  let aa = strokeAntialiasing();
  const tProbe = performance.now();
  let own = false, samples = 0;     // own: a frame of our own (the canvas offers no samples), with this many samples
  let fbo = null, colorRb = null, depthRb = null, fbW = 0, fbH = 0;
  let model = null;                 // { lines: { vbo, edges, edgesOn, stars }, glides, hasEdges, des, tiles, commas: [per bucket] }
  let timing = false, tq = null;
  const queries = [], gpuSamples = [];
  // what the last frame drew (nothing new to draw: the canvas keeps it); kept in place, so that a frame makes no garbage
  const last = new Float64Array(64), key = new Float64Array(64);
  let lastN = -1, kn = 0;
  const kput = (x) => { if (kn < 64) key[kn] = x; kn++; };
  const C = new Float32Array(4), Vm = new Float32Array(9);
  const DEPTH_ONLY = [0x1801];      // gl.DEPTH, for invalidateFramebuffer
  // the glide dashes of this frame, on the canvas (device px, y up), 4 numbers a piece; and the glides' runs in it
  let dashF = new Float32Array(1024), nDash = 0;
  const runs = [];
  let dX = 0, dY = 0, dK = 1;       // the ball's middle on the canvas and the pixel ratio, for putDash
  const putDash = (x0, y0, x1, y1) => {
    if (4 * nDash + 4 > dashF.length) { const g = new Float32Array(2 * dashF.length); g.set(dashF); dashF = g; }
    const o = 4 * nDash++;
    dashF[o] = dX + x0 * dK; dashF[o + 1] = dY - y0 * dK; dashF[o + 2] = dX + x1 * dK; dashF[o + 3] = dY - y1 * dK;
  };
  // for the checks: the frames drawn, the dashes' cost in JavaScript, the meshes built (and the last's ms), when the card
  // was made and what making it took (ms: the context, the strokes' probe, the programs; the first frame's first draw)
  const stat = { frames: 0, dashMs: 0, dashMax: 0, dashes: 0, models: 0, modelMs: 0, commas: 0, commaMs: 0, made: tMake, contextMs: tContext - tMake, probeMs: tProbe - tContext, programsMs: 0, firstRenderMs: 0 };
  // a group of lines as it is drawn: its depth, colour (premultiplied) and half width, and the program in use
  let depth = 0.9, prog = null, hw = 0;
  const col = new Float32Array(4);
  const use = (p) => { if (prog !== p) { gl.useProgram(p.prog); prog = p; } };
  const colour = (c, a) => { col[0] = c[0] * a; col[1] = c[1] * a; col[2] = c[2] * a; col[3] = a; };
  /** One pass of a group: a set of pieces of the ball (mode: the limb's rule, LINE_VS). */
  const pieces = (g, pass, mode) => {
    if (!g || !g.count) return;
    use(P.line);
    gl.uniform4f(P.line.uLine, hw, depth, pass, mode); gl.uniform4fv(P.line.uCol, col);
    gl.bindVertexArray(g.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, g.count);
  };

  function init() {
    // Linked now. (Tried in the background, KHR_parallel_shader_compile, with the pane drawing the ball itself until the
    // card was ready: in Chrome on the Intel MacBook the link happened anyway at the first question asked of a program,
    // 68 ms waited in a frame, and every frame the pane drew the ball cost the graphics process 22 to 25 ms of
    // rasterizing: the first second after the first ball had gaps of 83 to 117 ms. Traced, Sat 28 Nov 2026.)
    P = null; broken = false;
    pend = {
      disc: startProgram(gl, DISC_VS, DISC_FS, ['uC', 'uSize']),
      comma: startProgram(gl, COMMA_VS, COMMA_FS, ['uC', 'uSize', 'uV']),
      line: startProgram(gl, LINE_VS, LINE_FS, ['uC', 'uSize', 'uV', 'uLine', 'uCol', 'uSamp', 'uDup']),
      dash: startProgram(gl, DASH_VS, LINE_FS, ['uC', 'uSize', 'uLine', 'uCol', 'uSamp', 'uDup']),
      ring: startProgram(gl, RING_VS, RING_FS, ['uC', 'uSize', 'uLine', 'uCol', 'uSamp', 'uDup']),
      rim: startProgram(gl, RIM_VS, RIM_FS, ['uC', 'uSize']),
    };
    if (!programsReady()) throw new Error('sphere-gl: the programs did not link');
    emptyVao = gl.createVertexArray();
    dashVbo = gl.createBuffer(); dashVao = gl.createVertexArray();
    gl.bindVertexArray(dashVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, dashVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
    gl.vertexAttribDivisor(0, 1);
    gl.bindVertexArray(null);
    const attrs = gl.getContextAttributes() || {}, canvasSamples = gl.getParameter(gl.SAMPLES) || 0, depthBits = gl.getParameter(gl.DEPTH_BITS) || 0;
    if (canvasSamples >= 2 && depthBits < 16) throw new Error('sphere-gl: samples but no depth');      // no frame of our own can be resolved onto such a canvas
    own = !(attrs.antialias && canvasSamples >= 2);
    if (own) {
      // as many samples as the card offers for both the colour and the depth, up to 4
      const counts = (fmt) => { try { return Array.from(gl.getInternalformatParameter(gl.RENDERBUFFER, fmt, gl.SAMPLES) || []); } catch (err) { return []; } };
      const both = counts(gl.RGBA8).filter((n) => n <= 4 && counts(gl.DEPTH_COMPONENT16).includes(n));
      samples = both.length ? Math.max(...both) : 0;
      fbo = gl.createFramebuffer(); colorRb = gl.createRenderbuffer(); depthRb = gl.createRenderbuffer();
    } else samples = canvasSamples;
    fbW = fbH = 0; model = null; lastN = -1; queries.length = 0;
  }
  /** Are the programs linked? (Asking waits for the card to link them.) */
  function programsReady() {
    if (P) return true;
    if (!pend || broken || lost || gl.isContextLost()) return false;
    try {
      const Q = {};
      for (const [k, s] of Object.entries(pend)) Q[k] = finishProgram(gl, s);
      P = Q;
    } catch (err) { broken = true; return false; }
    pend = null;
    setSamp();
    return true;
  }
  /** The strokes antialiased as the pane's canvas antialiases its own (once both the programs and the probe are in). */
  function setSamp() {
    if (!P || !aa) return;
    // (the line program draws the tile edges and the mirrors, which the pane strokes twice; the ring and the dashes it
    // strokes once)
    for (const p of [P.line, P.dash, P.ring]) { gl.useProgram(p.prog); gl.uniform1f(p.uSamp, aa === 'samples' ? 1 : 0); gl.uniform1f(p.uDup, aa === 'summed' && p === P.line ? 2 : 1); }
    gl.useProgram(null); prog = null;
  }
  // a pattern's meshes, kept by its print (pattern.js makes one for each pattern it is given): the same pattern handed
  // back (after direct(true), or a lost context) does not build them again
  const kept = new WeakMap();
  const meshesOf = (des) => { let m = kept.get(des); if (!m) { m = { lines: null, commas: [null, null, null] }; kept.set(des, m); } return m; };
  try { const t = performance.now(); init(); stat.programsMs = performance.now() - t; } catch (err) { return null; }
  canvas2d.parentElement.insertBefore(cv, canvas2d);

  cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; queries.length = 0; gpuSamples.length = 0; model = null; lastN = -1; });
  cv.addEventListener('webglcontextrestored', () => { lost = false; tq = null; try { init(); } catch (err) { lost = true; } });

  /** Our own frame, if the canvas offers no samples: as large as the canvas, with depth. */
  function target(w, h) {
    if (fbW === w && fbH === h) return true;
    const make = (n) => {
      gl.bindRenderbuffer(gl.RENDERBUFFER, colorRb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.RGBA8, w, h);
      gl.bindRenderbuffer(gl.RENDERBUFFER, depthRb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT16, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, colorRb);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRb);
      return gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    };
    if (!make(samples)) { samples = 0; if (!make(0)) return false; }
    fbW = w; fbH = h;
    return true;
  }
  /** Let our own frame go (hidden). */
  function dropTarget() {
    if (!own || !fbW || lost || gl.isContextLost()) { fbW = fbH = 0; return; }
    for (const rb of [colorRb, depthRb]) { gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, 1, 1); }
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    fbW = fbH = 0;
  }

  /** One group of lines' pieces in the line buffer: a vertex array that reads them a piece at a time (6 numbers a piece). */
  function groupVao(vbo, first, count) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    for (const [loc, off] of [[0, 0], [1, 12]]) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 24, first * 24 + off);
      gl.vertexAttribDivisor(loc, 1);
    }
    gl.bindVertexArray(null);
    return { vao, count };
  }
  function dropModel() {
    if (!model) return;
    if (!lost && !gl.isContextLost()) {
      const { lines, commas } = model;
      gl.deleteBuffer(lines.vbo);
      for (const g of [lines.edges, ...lines.edgesOn, ...lines.stars]) gl.deleteVertexArray(g.vao);
      for (const c of commas) if (c) { gl.deleteBuffer(c.vbo); gl.deleteBuffer(c.ibo); gl.deleteVertexArray(c.vao); }
    }
    model = null;
  }
  /** The commas for bucket b, built (or found built: meshesOf) and handed to the card the first time they are wanted. */
  function commasFor(b) {
    if (model.commas[b]) return model.commas[b];
    const mine = meshesOf(model.des);
    let S = mine.commas[b];
    if (!S) {
      const t0 = performance.now();
      S = mine.commas[b] = commaSet({ des: model.des, tiles: model.tiles, b });
      stat.commas++; stat.commaMs = performance.now() - t0;
    }
    const vao = gl.createVertexArray(), vbo = gl.createBuffer(), ibo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, S.pos, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, S.idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    model.commas[b] = { vao, vbo, ibo, ends: S.ends };
    return model.commas[b];
  }

  const api = {
    canvas: cv,
    /** The card can take patterns: its context is there and its programs linked. */
    isReady: () => !lost && !broken && !gl.isContextLost(),
    /** A pattern on the ball ({ D, A, tiles: every tile of its group, des: its print }): true if the card takes it. */
    setModel({ D, A, tiles, des }) {
      if (!api.isReady()) return false;
      dropModel();
      lastN = -1;
      if (!D || D.G.kind !== 'S' || !tiles || !tiles.length) return false;
      const tm = performance.now();
      const keep = meshesOf(des), L = keep.lines || (keep.lines = lineSet({ D, A, tiles })), ns = L.stars.length;
      const all = [L.edges, ...L.edgesOn, ...L.stars], total = all.reduce((s, a) => s + a.length, 0);
      const data = new Float32Array(Math.max(6, total));
      const vbo = gl.createBuffer();
      let at = 0;
      const groups = all.map((a) => { data.set(a, at); const g = groupVao(vbo, at / 6, a.length / 6); at += a.length; return g; });
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      model = { lines: { vbo, edges: groups[0], edgesOn: groups.slice(1, 1 + ns), stars: groups.slice(1 + ns) }, glides: L.glides, hasEdges: D.n > 0, des, tiles, commas: [null, null, null] };
      stat.models++; stat.modelMs = performance.now() - tm;
      return true;
    },
    /** Shown or hidden (shown again, it draws its next frame afresh). */
    setVisible(on) {
      const shown = cv.style.display !== 'none';
      if (!!on === shown) return;
      cv.style.display = on ? 'block' : 'none';
      lastN = -1;
    },
    /** No pattern on the ball to draw: hidden, the canvas shrunk to a pixel and the pattern let go (setModel again to draw). */
    release() {
      api.setVisible(false);
      dropModel();
      dropTarget();
      if (cv.width !== 1 || cv.height !== 1) { cv.width = 1; cv.height = 1; }
    },
    /**
     * Draw the pattern as the view V (3 x 3, rows) shows it: the ball of radius R (CSS px) about (cx, cy) in a pane of
     * W x H CSS px (the pane's canvas's size, as pattern.js size() rounds it), dpr device pixels to one. px: a tile's
     * room on the screen; b: its bucket (0, 1, 2) as gather() has them; edge, stars, glides: each group's width (CSS px)
     * and alpha, and a glide's dashes (CSS px). False: it could not.
     */
    render(f) {
      if (!api.isReady() || !model || !programsReady()) return false;
      const { W, H, dpr, cx, cy, R, V, px, b } = f;
      // the pane's canvas's own size in pixels (pattern.js size())
      const wPx = Math.max(1, Math.round(W * dpr)), hPx = Math.max(1, Math.round(H * dpr));
      kn = 0;
      kput(wPx); kput(hPx); kput(dpr); kput(cx); kput(cy); kput(R); kput(px); kput(b);
      for (let i = 0; i < 9; i++) kput(V[i]);
      kput(f.edge.w); kput(f.edge.a);
      for (const s of f.stars) { kput(s.w); kput(s.a); }
      for (const g of f.glides) { kput(g.w); kput(g.a); kput(g.dash[0]); kput(g.dash[1]); }
      const n = kn;
      if (n <= 64 && n === lastN) { let same = true; for (let i = 0; i < n && same; i++) same = key[i] === last[i]; if (same) return true; }      // the same picture: the canvas keeps it
      const tr0 = performance.now();
      if (cv.width !== wPx || cv.height !== hPx) { cv.width = wPx; cv.height = hPx; }
      if (own && !target(wPx, hPx)) return false;
      C[0] = cx * dpr; C[1] = hPx - cy * dpr; C[2] = R * dpr; C[3] = 0;
      for (let i = 0; i < 9; i++) Vm[i] = V[i];

      // the glide dashes, cut on the screen as the canvas cuts them
      const t0 = performance.now();
      nDash = 0; dX = C[0]; dY = C[1]; dK = dpr;
      for (let g = 0; g < model.glides.length; g++) {
        const st = f.glides[g], seg = model.glides[g], first = nDash;
        if (st && st.a > 0 && st.w > 0 && seg.length) for (let i = 0; i < seg.length / 7; i++) glideDashes(seg, i, V, R, st.dash[0], st.dash[1], putDash);
        runs[g] = first; runs[g + model.glides.length] = nDash - first;
      }
      const dashMs = performance.now() - t0;
      stat.frames++; stat.dashMs += dashMs; stat.dashMax = Math.max(stat.dashMax, dashMs); stat.dashes = nDash;

      let q = null;
      if (timing && tq) { q = gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, q); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, own ? fbo : null);
      gl.viewport(0, 0, wPx, hPx);
      gl.disable(gl.SCISSOR_TEST); gl.disable(gl.CULL_FACE);
      gl.colorMask(true, true, true, true); gl.depthMask(true);
      gl.clearColor(0, 0, 0, 0); gl.clearDepth(1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
      // 1. the tiles' tone
      gl.useProgram(P.disc.prog);
      gl.uniform4fv(P.disc.uC, C); gl.uniform2f(P.disc.uSize, wPx, hPx);
      gl.bindVertexArray(emptyVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      // 2. the print
      const cm = commasFor(b), nIdx = commaCount(cm.ends, px);      // (built at the first frame of a pattern, or kept from before)
      if (nIdx) {
        gl.useProgram(P.comma.prog);
        gl.uniform4fv(P.comma.uC, C); gl.uniform2f(P.comma.uSize, wPx, hPx); gl.uniformMatrix3fv(P.comma.uV, true, Vm);
        gl.bindVertexArray(cm.vao);
        gl.drawElements(gl.TRIANGLES, nIdx, gl.UNSIGNED_INT, 0);
      }
      // 3. the lines, a group at a time, each at a nearer depth than the last. A stroke's edges go by the pixel's share
      // of it. (Drawn as its own shape on the 4 samples instead, in one pass, it cost the same here, and its edges came
      // out in quarters where the pane's canvas has them in halves: 5 times as many pixels 40 apart.)
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS);
      gl.useProgram(P.dash.prog); gl.uniform4fv(P.dash.uC, C); gl.uniform2f(P.dash.uSize, wPx, hPx);
      gl.useProgram(P.ring.prog); gl.uniform4fv(P.ring.uC, C); gl.uniform2f(P.ring.uSize, wPx, hPx);
      gl.useProgram(P.line.prog); gl.uniform4fv(P.line.uC, C); gl.uniform2f(P.line.uSize, wPx, hPx); gl.uniformMatrix3fv(P.line.uV, true, Vm);
      prog = P.line; depth = 0.9;
      const lines = model.lines, e = f.edge;
      // the tile edges, one stroke: the outlines (on to the rim), their stroke along the rim, and those on a mirror
      // where its red does not cover every pixel they touch (its red is opaque, wider by a pixel each side or more:
      // there only their pieces across the limb, which run on past where the mirror stops)
      if (model.hasEdges && e.a > 0 && e.w > 0) {
        hw = 0.5 * e.w * dpr; colour(DARK, e.a);
        for (let pass = 0; pass < 2; pass++) {
          pieces(lines.edges, pass, 0);
          for (let j = 0; j < lines.edgesOn.length; j++) { const s = f.stars[j], hid = !!s && s.a >= 1 && (s.w - e.w) * dpr >= 2; pieces(lines.edgesOn[j], pass, hid ? 2 : 0); }
          use(P.ring);
          gl.uniform4f(P.ring.uLine, hw, depth, pass, 0); gl.uniform4fv(P.ring.uCol, col);
          gl.bindVertexArray(emptyVao);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 2 * 257);
        }
        depth -= 0.05;
      }
      // the mirrors, each boundary's a stroke of its own
      for (let j = 0; j < lines.stars.length; j++) {
        const s = f.stars[j], g = lines.stars[j];
        if (!s || !(s.a > 0) || !(s.w > 0) || !g.count) continue;
        hw = 0.5 * s.w * dpr; colour(RED, s.a);
        for (let pass = 0; pass < 2; pass++) pieces(g, pass, 1);
        depth -= 0.05;
      }
      // the glide axes' dashes, each glide's a stroke of its own
      if (nDash) {
        gl.bindBuffer(gl.ARRAY_BUFFER, dashVbo);
        gl.bufferData(gl.ARRAY_BUFFER, dashF, gl.DYNAMIC_DRAW, 0, 4 * nDash);
        const ng = model.glides.length;
        use(P.dash);
        gl.bindVertexArray(dashVao);
        for (let g = 0; g < ng; g++) {
          const s = f.glides[g], count = runs[g + ng];
          if (!s || !count) continue;
          hw = 0.5 * s.w * dpr; colour(RED, s.a);
          gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 16 * runs[g]);
          for (let pass = 0; pass < 2; pass++) {
            gl.uniform4f(P.dash.uLine, hw, depth, pass, 0); gl.uniform4fv(P.dash.uCol, col);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
          }
          depth -= 0.05;
        }
      }
      gl.disable(gl.DEPTH_TEST);
      // 4. the rim
      gl.useProgram(P.rim.prog);
      gl.uniform4fv(P.rim.uC, C); gl.uniform2f(P.rim.uSize, wPx, hPx);
      gl.blendFunc(gl.ZERO, gl.SRC_ALPHA);
      gl.bindVertexArray(emptyVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 2 * 257);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(null);
      // 5. our own frame, if that is what was drawn, onto the canvas (the canvas's own samples are resolved as it is shown)
      if (own) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbo);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
        gl.blitFramebuffer(0, 0, wPx, hPx, 0, 0, wPx, hPx, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        if (gl.invalidateFramebuffer) gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      } else if (gl.invalidateFramebuffer) gl.invalidateFramebuffer(gl.FRAMEBUFFER, DEPTH_ONLY);      // the depth is not wanted once drawn
      if (q) { gl.endQuery(tq.TIME_ELAPSED_EXT); queries.push(q); }
      while (queries.length && gl.getQueryParameter(queries[0], gl.QUERY_RESULT_AVAILABLE)) {
        const q0 = queries.shift();
        if (!gl.getParameter(tq.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(q0, gl.QUERY_RESULT) / 1e6; if (Number.isFinite(ms) && ms > 0) { gpuSamples.push(ms); if (gpuSamples.length > 256) gpuSamples.shift(); } }
        gl.deleteQuery(q0);
      }
      if (n <= 64) { last.set(key.subarray(0, n)); lastN = n; } else lastN = -1;
      if (stat.frames === 1) stat.firstRenderMs = performance.now() - tr0;
      return true;
    },
    setGpuTiming(on) {
      timing = !!on;
      if (timing && !tq && api.isReady()) tq = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      if (!timing) { if (api.isReady()) for (const q of queries) gl.deleteQuery(q); queries.length = 0; gpuSamples.length = 0; }
      lastN = -1;
    },
    gpuTimerSupported: () => { if (!api.isReady()) return false; if (!tq) tq = gl.getExtension('EXT_disjoint_timer_query_webgl2'); return !!tq; },
    consumeGpuSamples: () => gpuSamples.splice(0),
    /** For the checks: the samples a pixel, whether a frame of our own is drawn, the card, the canvas's size, lost, whether it holds a pattern, and what the glide dashes cost (ms of JavaScript a frame: mean and most). */
    info() {
      let card = null;
      try { const x = gl.getExtension('WEBGL_debug_renderer_info'); card = x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : null; } catch (err) { card = null; }
      return { samples, own, card, strokes: aa, size: [cv.width, cv.height], lost, model: !!model, shown: cv.style.display !== 'none', dashes: stat.dashes, dashMs: stat.frames ? +(stat.dashMs / stat.frames).toFixed(4) : 0, dashMax: +stat.dashMax.toFixed(3), frames: stat.frames, models: stat.models, modelMs: +stat.modelMs.toFixed(2), commas: stat.commas, commaMs: +stat.commaMs.toFixed(2), made: +stat.made.toFixed(1), makeMs: { context: +stat.contextMs.toFixed(2), probe: +stat.probeMs.toFixed(2), programs: +stat.programsMs.toFixed(2), firstRender: +stat.firstRenderMs.toFixed(2) } };
    },
    /** For the checks: draw the next frame afresh even if nothing changed. */
    invalidate() { lastN = -1; },
  };
  return api;
}
