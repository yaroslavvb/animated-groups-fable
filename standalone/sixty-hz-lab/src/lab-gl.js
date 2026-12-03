// lab-gl.js — every pane of the lab, drawn by Two features, two handles' own compiled shader in one WebGL2 canvas.
//
// The page's renderer (two-features-two-handles/src/pattern-gl.js) is used as it is: not a line of it is copied or
// changed. It makes its own canvas and context and draws one disc; the lab needs many discs, at times of its own
// choosing, into textures. So the lab
//   1. lets the page's createHyperbolicGL build its context, and for that one call listens on shaderSource /
//      attachShader to learn the two shader texts (they are module-private there);
//   2. hands the model to the page's setModel (its tile lists, its uniform blocks, its baked print), and has the
//      page draw one small frame, which leaves every uniform of the model set in its program;
//   3. from then on draws with that same program itself: only the six uniforms that say where the disc is and how
//      it is looked at are set anew for each draw.
// One more program is made from the page's fragment shader with ONE statement changed: the screen point is first
// carried along the motion by a time that may differ from pixel to pixel (labWarp). That is the "dither" technique.
// The other techniques need no knowledge of the pattern at all: they work on the finished picture.
//
// A second picture, the Weave of the Fenchel–Nielsen page on 2222 (weave-scene.js), lies in the Euclidean plane and
// is drawn by a shader of the lab's own (PLANE_FS): a short list of families of parallel bands. There every
// technique is one draw, because that shader can show any moment of a frame at any pixel.

import { createHyperbolicGL } from '../../two-features-two-handles/src/pattern-gl.js';
import { psuInv, psuMul } from '../../two-features-two-handles/src/handles.js';
import { genExp, genDelta } from './lie.js';
import { eInv } from './plane.js';

const FULL_VS = `#version 300 es
precision highp float;
void main() {
  float x = float((gl_VertexID & 1) << 2) - 1.0;
  float y = float((gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(x, y, 0.0, 1.0);
}`;

// exp(tau X) of a steady motion X (lie.js), and its action on a point of the disc
const LAB_GLSL = `
uniform vec4 uLabGen;   // (k, Re b, Im b, |b|^2 - k^2), per second
vec4 labExp(float tau) {
  float d = uLabGen.w * tau * tau;
  float c, s;
  if (d > 1e-7) { float th = sqrt(d); c = cosh(th); s = sinh(th) / th; }
  else if (d < -1e-7) { float th = sqrt(-d); c = cos(th); s = sin(th) / th; }
  else { c = 1.0 + 0.5 * d; s = 1.0 + d / 6.0; }
  s *= tau;
  return vec4(c, s * uLabGen.x, s * uLabGen.y, s * uLabGen.z);
}
vec2 labApply(vec4 g, vec2 w) {
  float nr = g.x * w.x - g.y * w.y + g.z;
  float ni = g.x * w.y + g.y * w.x + g.w;
  float dr = g.z * w.x + g.w * w.y + g.x;
  float di = g.z * w.y - g.w * w.x - g.y;
  return vec2(nr * dr + ni * di, ni * dr - nr * di) / max(1e-20, dr * dr + di * di);
}
// interleaved gradient noise (Jimenez 2014): a different value at every pixel, even over small neighbourhoods
float labIGN(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
uniform vec4 uLabGate;  // (d0, d1, frame time, CSS px per unit of the disc): blur only where a frame moves the picture more than d0..d1 CSS px
float labGate(vec2 w) {
  if (uLabGate.y <= 0.0) return 1.0;
  float d = length(labApply(labExp(uLabGate.z), w) - w) * uLabGate.w;
  return smoothstep(uLabGate.x, uLabGate.y, d);
}
`;

// the one statement of the page's fragment shader that the dither program changes
const VIEW_STATEMENT = 'vec2 qD = clampDisc(psuApply(uInvView, uInvViewFlip, wClamped));';
const VIEW_PATCHED = 'vec2 qD = clampDisc(psuApply(uInvView, uInvViewFlip, labWarp(wClamped)));';
const WARP_GLSL = `${LAB_GLSL}
uniform vec4 uLabTime;  // (u0, u1, noise seed, shape): this pixel's moment is drawn from the share u0..u1 of the shutter (shape 1: a tent)
uniform vec2 uLabSpan;  // the shutter: open from tau0 to tau1 ago
float labShape(float u) { return uLabTime.w > 0.5 ? (u < 0.5 ? sqrt(0.5 * u) : 1.0 - sqrt(0.5 * (1.0 - u))) : u; }
vec2 labWarp(vec2 w) {
  float u = mix(uLabTime.x, uLabTime.y, labIGN(gl_FragCoord.xy + uLabTime.z));
  float tau = mix(uLabSpan.x, uLabSpan.y, labShape(u)) * labGate(w);
  return labApply(labExp(tau), w);
}
`;

// The finished picture, averaged along the motion: out(w) = sum_j wt_j * src(exp(tau_j X) w). With one tap and a
// negative time it is a re-posing (the picture of a moment ago, carried to where it is now).
const FLOW_FS = `#version 300 es
precision highp float;
uniform sampler2D uSrc;
uniform vec4 uDisc;      // (centre x, centre y, radius, 0) in the target's pixels
uniform vec2 uTexel;
uniform vec4 uLabTime;   // (tau0, tau1, noise seed, jitter)
uniform int uTaps;
uniform float uWts[16];
${LAB_GLSL}
out vec4 o;
void main() {
  vec2 p = gl_FragCoord.xy;
  vec2 w = (p - uDisc.xy) / uDisc.z;
  if (dot(w, w) >= 1.0) { o = texture(uSrc, p * uTexel); return; }
  float g = labGate(w);
  float xi = uLabTime.w > 0.5 ? labIGN(p + uLabTime.z) : 0.5;
  vec4 acc = vec4(0.0);
  for (int j = 0; j < 16; j++) {
    if (j >= uTaps) break;
    float tau = mix(uLabTime.x, uLabTime.y, (float(j) + xi) / float(uTaps)) * g;
    vec2 wj = labApply(labExp(tau), w);
    acc += uWts[j] * texture(uSrc, (wj * uDisc.z + uDisc.xy) * uTexel);
  }
  o = acc;
}`;

const MIX_FS = `#version 300 es
precision highp float;
uniform sampler2D uSrc;
uniform sampler2D uPrev;
uniform vec2 uTexel;
uniform float uAlpha;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy * uTexel;
  o = mix(texture(uPrev, uv), texture(uSrc, uv), uAlpha);
}`;

// The Weave in the plane. A family of bands: the lines n . q = j step (all j), each a band of half-width h. How much
// of a stretch [a, b] across the family its bands cover has a closed form (bandInt is its integral), so an edge is
// as soft as the pixel is wide, wherever the print lies; and, with "edges by rule", as soft as the family moves
// across the pixel while the shutter is open: the shutter's blur with no sampling at all, exact for one family
// under a steady slide. A band and the dark edge under it are one thing (where the band is, the edge is), so a
// group of families (weaving.js: one colour) is laid down at once: the share of the time some edge of the group is
// over the pixel, and of that the share some band is. Only where bands of two families cross is something assumed:
// that the two come and go independently.
const PLANE_FS = `#version 300 es
precision highp float;
uniform vec4 uP;          // (centre x, centre y, target px to one unit of the pane, model units to one unit of the pane)
uniform vec4 uPView;      // the view's inverse (c, s, x, y): pane -> pattern, in units of the pane
uniform vec4 uPGen;       // the steady motion (k, br, bi, 0), per second (plane.js)
uniform vec4 uPTime;      // (tau0, tau1, noise seed, jitter): the shutter is open from tau0 to tau1 ago
uniform ivec4 uPCount;    // (moments, or pieces of the shutter by rule; shape: 1 a tent; mode: 1 edges by rule; families)
uniform vec4 uPGate;      // (d0, d1, frame time, css px to one unit of the pane): blur only where a frame moves the picture more than d0..d1 css px
uniform vec4 uPFam[16];   // a family: (nx, ny, step, half-width), model units
uniform vec4 uPFamCol[16];// (r, g, b, 1 where its group ends: the group is laid down then)
uniform vec4 uPRim;       // the dark edge under a band: (times its half-width, plus this much, 0, 0)
uniform vec4 uPEdge;      // (r, g, b, share): what a band's colour is mixed with for its edge
uniform vec4 uPLat;       // the cone points' lattice (e1, e2)
uniform vec4 uPDot;       // (r, g, b, radius)
uniform vec4 uPGround;    // (r, g, b, one target pixel in model units)
out vec4 o;
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float shapeOf(float u) { return uPCount.y == 1 ? (u < 0.5 ? sqrt(0.5 * u) : 1.0 - sqrt(0.5 * (1.0 - u))) : u; }
vec2 moveP(float tau, vec2 w) {
  float th = 2.0 * uPGen.x * tau, c = cos(th), s = sin(th), A, B;
  if (abs(th) > 1e-4) { A = s / th; B = (1.0 - c) / th; } else { A = 1.0 - th * th / 6.0; B = 0.5 * th; }
  return vec2(c * w.x - s * w.y, s * w.x + c * w.y) + tau * vec2(uPGen.y * A - uPGen.z * B, uPGen.y * B + uPGen.z * A);
}
vec2 modelAt(float tau, vec2 w) {
  vec2 m = moveP(tau, w);
  return vec2(uPView.x * m.x - uPView.y * m.y + uPView.z, uPView.y * m.x + uPView.x * m.y + uPView.w) * uP.w;
}
float bandInt(float x, float st, float h) { float j = floor(x / st + 0.5); return j * 2.0 * h + clamp(x - j * st, -h, h); }
float cover(float a, float b, float st, float h) { return clamp((bandInt(b, st, h) - bandInt(a, st, h)) / (b - a), 0.0, 1.0); }
float dotCover(vec2 q, float px) {
  float det = uPLat.x * uPLat.w - uPLat.y * uPLat.z;
  vec2 f = floor(vec2(uPLat.w * q.x - uPLat.z * q.y, uPLat.x * q.y - uPLat.y * q.x) / det);
  float best = 1e9;
  for (int i = 0; i < 4; i++) {
    vec2 c = f + vec2(float(i & 1), float(i >> 1));
    best = min(best, length(q - vec2(uPLat.x * c.x + uPLat.z * c.y, uPLat.y * c.x + uPLat.w * c.y)));
  }
  return clamp((uPDot.w - best) / px + 0.5, 0.0, 1.0);
}
// the print between two moments (q0, q1: the model's points under this pixel then); q0 == q1: at one moment
vec3 printOver(vec2 q0, vec2 q1, float px) {
  vec3 col = uPGround.rgb;
  float noEdge = 1.0, noBand = 1.0;
  for (int i = 0; i < 16; i++) {
    if (i >= uPCount.w) break;
    // the stretch the family travels across this pixel, and never less than the pixel itself (so pieces of a
    // shutter that follow one another abut, and a still edge is one pixel soft)
    float d0 = dot(uPFam[i].xy, q0), d1 = dot(uPFam[i].xy, q1), lo = min(d0, d1), hi = max(d0, d1), e = 0.5 * max(0.0, px - (hi - lo));
    lo -= e; hi += e;
    noBand *= 1.0 - cover(lo, hi, uPFam[i].z, uPFam[i].w);
    noEdge *= 1.0 - cover(lo, hi, uPFam[i].z, uPFam[i].w * uPRim.x + uPRim.y);
    if (uPFamCol[i].w > 0.5) {
      float ce = 1.0 - noEdge, cb = min(ce, 1.0 - noBand);
      col = col * (1.0 - ce) + mix(uPFamCol[i].rgb, uPEdge.rgb, uPEdge.w) * (ce - cb) + uPFamCol[i].rgb * cb;
      noEdge = 1.0; noBand = 1.0;
    }
  }
  float dc = 0.0;
  if (q0 == q1) dc = dotCover(q0, px);
  else { for (int j = 0; j < 6; j++) dc += dotCover(mix(q0, q1, (float(j) + 0.5) / 6.0), px); dc /= 6.0; }
  return mix(col, uPDot.rgb, dc);
}
void main() {
  vec2 p = gl_FragCoord.xy, w = (p - uP.xy) / uP.z;
  float px = uPGround.w, g = 1.0;
  if (uPGate.y > 0.0) g = smoothstep(uPGate.x, uPGate.y, length(moveP(uPGate.z, w) - w) * uPGate.w);
  float t0 = uPTime.x * g, t1 = uPTime.y * g;
  vec3 acc = vec3(0.0);
  if (uPCount.z == 1) {
    // by rule, in uPCount.x pieces of the shutter. In one piece every band is one soft-edged strip, which is what a
    // 2D canvas can draw; where two bands cross, their strips are then mixed as if the two came and went apart.
    // In more pieces that is assumed only within a piece. A tent: each piece weighs the tent's share of it.
    int N = uPCount.x;
    vec2 qa = modelAt(t0, w);
    float Fa = 0.0;
    for (int j = 0; j < 16; j++) {
      if (j >= N) break;
      float u = float(j + 1) / float(N);
      float Fb = uPCount.y == 1 ? (u < 0.5 ? 2.0 * u * u : 1.0 - 2.0 * (1.0 - u) * (1.0 - u)) : u;
      vec2 qb = modelAt(mix(t0, t1, u), w);
      acc += (Fb - Fa) * printOver(qa, qb, px);
      qa = qb; Fa = Fb;
    }
  } else {
    int N = uPCount.x;
    float xi = uPTime.w > 0.5 ? ign(p + uPTime.z) : 0.5;
    for (int i = 0; i < 64; i++) {
      if (i >= N) break;
      vec2 q = modelAt(mix(t0, t1, shapeOf((float(i) + xi) / float(N))), w);
      acc += printOver(q, q, px);
    }
    acc /= float(N);
  }
  o = vec4(acc, 1.0);
}`;

const COPY_FS = `#version 300 es
precision highp float;
uniform sampler2D uSrc;
uniform vec4 uRect;      // (x, y, 1 / w, 1 / h) of the pane on the canvas, in canvas pixels
out vec4 o;
void main() {
  o = texture(uSrc, (gl_FragCoord.xy - uRect.xy) * uRect.zw);
}`;

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh) || 'compile error';
    gl.deleteShader(sh);
    throw new Error(log);
  }
  return sh;
}
function link(gl, vsSrc, fsSrc) {
  const vs = compile(gl, gl.VERTEX_SHADER, vsSrc), fs = compile(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs); gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs); gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog) || 'link error';
    gl.deleteProgram(prog);
    throw new Error(log);
  }
  return prog;
}
const locsOf = (gl, prog, names) => Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(prog, n)]));

const VIEW_UNIFORMS = ['uDiscClip', 'uGeom', 'uInvPxScale', 'uViewportH', 'uInvView', 'uInvViewFlip', 'uFoldCtrl'];

/** Copy every plain uniform's value from one program to another that declares the same names (the model's state). */
function copyUniforms(gl, from, to) {
  const n = gl.getProgramParameter(from, gl.ACTIVE_UNIFORMS);
  const blockIdx = gl.getActiveUniforms(from, [...Array(n).keys()], gl.UNIFORM_BLOCK_INDEX);
  gl.useProgram(to);
  for (let i = 0; i < n; i++) {
    if (blockIdx[i] !== -1) continue;                      // lives in a uniform block: shared through the buffer
    const info = gl.getActiveUniform(from, i);
    const base = info.name.replace(/\[0\]$/, '');
    for (let e = 0; e < info.size; e++) {
      const name = info.size > 1 ? `${base}[${e}]` : base;
      const src = gl.getUniformLocation(from, name), dst = gl.getUniformLocation(to, name);
      if (!src || !dst) continue;
      const v = gl.getUniform(from, src);
      switch (info.type) {
        case gl.FLOAT: gl.uniform1f(dst, v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(dst, v); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(dst, v); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(dst, v); break;
        case gl.INT: case gl.BOOL: case gl.SAMPLER_2D: case gl.SAMPLER_2D_ARRAY: gl.uniform1i(dst, v); break;
        case gl.INT_VEC2: gl.uniform2iv(dst, v); break;
        case gl.INT_VEC3: gl.uniform3iv(dst, v); break;
        case gl.INT_VEC4: gl.uniform4iv(dst, v); break;
        default: break;
      }
    }
  }
}
/** Point the second program's uniform blocks at the binding points the first one uses. */
function copyBlockBindings(gl, from, to) {
  const n = gl.getProgramParameter(from, gl.ACTIVE_UNIFORM_BLOCKS);
  for (let i = 0; i < n; i++) {
    const name = gl.getActiveUniformBlockName(from, i);
    const slot = gl.getActiveUniformBlockParameter(from, i, gl.UNIFORM_BLOCK_BINDING);
    const j = gl.getUniformBlockIndex(to, name);
    if (j !== gl.INVALID_INDEX) gl.uniformBlockBinding(to, j, slot);
  }
}

/**
 * The lab's renderer. `host` is the element the canvas goes into (it fills it).
 * Returns null where WebGL2 is missing (the page then says so).
 */
export function createLabGL(host) {
  // ---- 1. the page's renderer builds the context; its shader texts are caught on the way
  const proto = WebGL2RenderingContext.prototype;
  const origSource = proto.shaderSource, origAttach = proto.attachShader;
  const srcOf = new Map(), shadersOf = new Map();
  proto.shaderSource = function (sh, src) { srcOf.set(sh, { type: this.getShaderParameter(sh, this.SHADER_TYPE), src }); return origSource.call(this, sh, src); };
  proto.attachShader = function (prog, sh) { if (!shadersOf.has(prog)) shadersOf.set(prog, []); shadersOf.get(prog).push(sh); return origAttach.call(this, prog, sh); };
  const wrap = document.createElement('div'), stub = document.createElement('canvas');
  wrap.appendChild(stub);
  let page = null;
  try { page = createHyperbolicGL(stub); } finally { proto.shaderSource = origSource; proto.attachShader = origAttach; }
  if (!page) return null;
  const canvas = wrap.querySelector('canvas.pat-gl');
  const gl = canvas.getContext('webgl2');
  const CANVAS_CSS = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block;pointer-events:none;';
  canvas.style.cssText = CANVAS_CSS;
  host.appendChild(canvas);

  const floatTargets = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
  const flowProg = link(gl, FULL_VS, FLOW_FS), mixProg = link(gl, FULL_VS, MIX_FS), copyProg = link(gl, FULL_VS, COPY_FS);
  let planeProg = null, planeLocs = null, planeWhy = '';
  try {
    planeProg = link(gl, FULL_VS, PLANE_FS);
    planeLocs = locsOf(gl, planeProg, ['uP', 'uPView', 'uPGen', 'uPTime', 'uPCount', 'uPGate', 'uPFam[0]', 'uPFamCol[0]', 'uPRim', 'uPEdge', 'uPLat', 'uPDot', 'uPGround']);
  } catch (err) { planeProg = null; planeWhy = String((err && err.message) || err); }
  const flowLocs = locsOf(gl, flowProg, ['uSrc', 'uDisc', 'uTexel', 'uLabTime', 'uTaps', 'uWts[0]', 'uLabGen', 'uLabGate']);
  const mixLocs = locsOf(gl, mixProg, ['uSrc', 'uPrev', 'uTexel', 'uAlpha']);
  const copyLocs = locsOf(gl, copyProg, ['uSrc', 'uRect']);
  const fullVao = gl.createVertexArray();

  let mainProg = null, mainLocs = null, mainVao = null, commaTex = null;
  let warpProg = null, warpLocs = null, warpWhy = '';
  let ready = false;
  let plane = null;                                          // the plane's print (weave-scene.js), when that is the picture
  let cw = 0, ch = 0;                                        // the canvas's size, as the lab last set it
  const wts = new Float32Array(16);

  // ---- 2. a model: the page uploads it and draws one small frame; the lab then finds the program it left bound
  function setModel(model, opts) {
    ready = false; plane = null;
    if (!page.setModel(model, opts)) return false;
    page.render({ W: 64, H: 64, dpr: 1, cx: 32, cy: 32, R: 26, vPsu: [1, 0, 0, 0, 0], pick: null, also: model.marks ? new Set(model.marks) : null, interactive: false, scaleOverride: 0 });
    canvas.style.cssText = CANVAS_CSS;                       // the page's render() sized and placed its canvas: undo
    cw = canvas.width; ch = canvas.height;                   // (64 x 64 now: resizeCanvas, at the next layout, puts the lab's size back)
    const prog = gl.getParameter(gl.CURRENT_PROGRAM);
    if (!prog) return false;
    if (prog !== mainProg) {
      mainProg = prog;
      mainLocs = locsOf(gl, mainProg, VIEW_UNIFORMS);
      if (VIEW_UNIFORMS.some((n) => !mainLocs[n])) return false;        // the page's shader no longer has the uniforms the lab sets
      // the dither program: the page's own two shaders, one statement changed
      warpProg = null; warpWhy = '';
      try {
        const texts = (shadersOf.get(mainProg) || []).map((sh) => srcOf.get(sh)).filter(Boolean);
        const vs = texts.find((t) => t.type === gl.VERTEX_SHADER), fs = texts.find((t) => t.type === gl.FRAGMENT_SHADER);
        if (!vs || !fs) throw new Error('the page\'s shader texts were not seen');
        if (fs.src.split(VIEW_STATEMENT).length !== 2) throw new Error('the page\'s shader no longer has the statement the lab changes');
        const at = fs.src.indexOf('void main()');
        const patched = fs.src.slice(0, at) + WARP_GLSL + fs.src.slice(at).replace(VIEW_STATEMENT, VIEW_PATCHED);
        warpProg = link(gl, vs.src, patched);
        copyBlockBindings(gl, mainProg, warpProg);
        warpLocs = locsOf(gl, warpProg, [...VIEW_UNIFORMS, 'uLabGen', 'uLabTime', 'uLabSpan', 'uLabGate']);
      } catch (err) { warpProg = null; warpWhy = String((err && err.message) || err); }
    }
    mainVao = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
    gl.activeTexture(gl.TEXTURE0);
    commaTex = gl.getParameter(gl.TEXTURE_BINDING_2D_ARRAY);
    if (warpProg) copyUniforms(gl, mainProg, warpProg);
    ready = true;
    return true;
  }

  /** The plane's print instead of the page's pattern. */
  function setPlane(scene) {
    if (!planeProg) { ready = false; return false; }
    plane = scene;
    ready = true;
    return true;
  }

  // ---- 3. targets
  function makeTarget(w, h, float = false) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (float) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok) { gl.deleteFramebuffer(fbo); gl.deleteTexture(tex); return null; }
    return { tex, fbo, w, h, float };
  }
  const freeTarget = (t) => { if (t) { gl.deleteFramebuffer(t.fbo); gl.deleteTexture(t.tex); } };
  let floatWorks = floatTargets;

  /** One pane's textures. S: the pane's side in CSS px; the disc sits in its middle. */
  function createPane() {
    // result: the frame the page last handed over. screen: the frame that stands on the screen, where the lab lets
    // the screen pass refreshes over. eye: what a still eye adds up of the screen's last refreshes.
    const pane = { S: 0, dpr: 1, scale: 1, w: 0, h: 0, sharp: null, out: null, tmp: null, prev: null, accF: null, screen: null, eye: null, eyeFresh: true, result: null, shadeAge: 0, since: null };
    pane.resize = (S, dpr, scale) => {
      const w = Math.max(16, Math.round(S * dpr * scale));
      if (pane.w === w && pane.S === S && pane.dpr === dpr) return false;
      for (const k of ['sharp', 'out', 'tmp', 'prev', 'accF', 'screen', 'eye']) { freeTarget(pane[k]); pane[k] = null; }
      Object.assign(pane, { S, dpr, scale, w, h: w, result: null, shadeAge: 0, since: null, eyeFresh: true });
      pane.sharp = makeTarget(w, w); pane.out = makeTarget(w, w); pane.tmp = makeTarget(w, w); pane.prev = makeTarget(w, w);
      if (floatWorks) { pane.accF = makeTarget(w, w, true); if (!pane.accF) floatWorks = false; }
      for (const k of ['sharp', 'out', 'tmp', 'prev']) clearTarget(pane[k]);
      return true;
    };
    pane.dispose = () => { for (const k of ['sharp', 'out', 'tmp', 'prev', 'accF', 'screen', 'eye']) { freeTarget(pane[k]); pane[k] = null; } };
    return pane;
  }
  function clearTarget(t) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.viewport(0, 0, t.w, t.h);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  // ---- 4. the passes
  const R_OF = (S) => S / 2 - 6;                               // the disc's radius in CSS px

  /** The pattern, by the page's program (or the dither program), into the bound target. */
  function drawPattern(pane, prog, locs, invView, moving) {
    const S = pane.S, R = R_OF(S), rad = ((R + 3.5) * 1.006 * 2) / S;
    gl.useProgram(prog);
    gl.bindVertexArray(mainVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, commaTex);
    gl.uniform4f(locs.uDiscClip, 0, 0, rad, rad);
    gl.uniform4f(locs.uGeom, S / 2, S / 2, R, pane.dpr * pane.scale);
    gl.uniform2f(locs.uInvPxScale, S / pane.w, S / pane.h);
    gl.uniform1f(locs.uViewportH, S);
    gl.uniform4f(locs.uInvView, invView[0], invView[1], invView[2], invView[3]);
    gl.uniform1f(locs.uInvViewFlip, invView[4] ? 1 : 0);
    gl.uniform3f(locs.uFoldCtrl, moving ? 36 : 56, moving ? 0.992 : 0.996, moving ? 0.986 : 0.992);   // as the page: fewer folds while it moves
    gl.drawArrays(gl.TRIANGLES, 0, 96);
  }
  const setGen = (loc, X) => gl.uniform4f(loc, X.k, X.br, X.bi, genDelta(X));
  const setGate = (loc, pane, gate, frameT) => gl.uniform4f(loc, gate > 0 ? gate : 0, gate > 0 ? 2 * gate : 0, frameT, R_OF(pane.S));

  function sharpInto(target, pane, invView, moving) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.viewport(0, 0, target.w, target.h);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    drawPattern(pane, mainProg, mainLocs, invView, moving);
  }

  /**
   * The mean of n draws into one target. draw(i) issues draw number i; weight[i] is its share.
   * With a half-float target the draws are added; with an 8-bit one each is blended into the running mean.
   */
  function meanOf(pane, n, weight, draw) {
    const target = pane.accF && floatWorks ? pane.accF : pane.out;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.viewport(0, 0, target.w, target.h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    let sum = 0;
    for (let i = 0; i < n; i++) {
      sum += weight[i];
      if (target.float) { gl.blendColor(0, 0, 0, weight[i]); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE); }
      else { gl.blendColor(0, 0, 0, weight[i] / sum); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); }
      draw(i);
    }
    gl.disable(gl.BLEND);
    return target;
  }

  /** The plane's print into a target: the shutter open from tau0 to tau1 ago, `n` moments of it (mode 1: edges by rule). */
  const famBuf = new Float32Array(16 * 4), colBuf = new Float32Array(16 * 4);
  function drawPlane(pane, target, invView, X, { tau0 = 0, tau1 = 0, n = 1, jitter = false, seed = 0, shape = 'box', mode = 0, gate = 0, frameT = 0 }) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.viewport(0, 0, target.w, target.h);
    gl.disable(gl.BLEND);
    gl.useProgram(planeProg);
    gl.bindVertexArray(fullVao);
    const S = pane.S, R = R_OF(S), k = pane.w / S, unitPx = plane.unit(S), L = planeLocs;
    const fams = plane.families.slice(0, 16);
    gl.uniform4f(L.uP, pane.w / 2, pane.h / 2, R * k, R / unitPx);
    gl.uniform4f(L.uPView, invView[0], invView[1], invView[2], invView[3]);
    gl.uniform4f(L.uPGen, X.k, X.br, X.bi, 0);
    gl.uniform4f(L.uPTime, tau0, tau1, seed, jitter ? 1 : 0);
    gl.uniform4i(L.uPCount, Math.max(1, Math.min(64, n)), shape === 'tent' ? 1 : 0, mode, fams.length);
    gl.uniform4f(L.uPGate, gate > 0 ? gate : 0, gate > 0 ? 2 * gate : 0, frameT, R);
    famBuf.fill(0); colBuf.fill(0);
    fams.forEach((f, i) => {
      famBuf.set([f.n[0], f.n[1], f.step, f.half], 4 * i);
      colBuf.set([f.rgb[0], f.rgb[1], f.rgb[2], f.last || i === fams.length - 1 ? 1 : 0], 4 * i);
    });
    gl.uniform4fv(L['uPFam[0]'], famBuf);
    gl.uniform4fv(L['uPFamCol[0]'], colBuf);
    gl.uniform4f(L.uPRim, plane.rim.times, plane.rim.px / unitPx, 0, 0);
    gl.uniform4f(L.uPEdge, plane.rim.rgb[0], plane.rim.rgb[1], plane.rim.rgb[2], plane.rim.share);
    gl.uniform4f(L.uPLat, plane.lattice[0], plane.lattice[1], plane.lattice[2], plane.lattice[3]);
    gl.uniform4f(L.uPDot, plane.dots.color[0], plane.dots.color[1], plane.dots.color[2], plane.dots.r(unitPx) / unitPx);
    gl.uniform4f(L.uPGround, plane.ground[0], plane.ground[1], plane.ground[2], 1 / (unitPx * k));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Half of the last shown picture left under the new sharp one (pane.sharp): the trail. */
  function trailPass(pane, alpha) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, pane.out.fbo);
    gl.viewport(0, 0, pane.w, pane.h);
    gl.disable(gl.BLEND);
    gl.useProgram(mixProg);
    gl.bindVertexArray(fullVao);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, pane.prev.tex);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, pane.sharp.tex);
    gl.uniform1i(mixLocs.uSrc, 0); gl.uniform1i(mixLocs.uPrev, 1);
    gl.uniform2f(mixLocs.uTexel, 1 / pane.w, 1 / pane.h);
    gl.uniform1f(mixLocs.uAlpha, alpha);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const t = pane.prev; pane.prev = pane.out; pane.out = t;
    pane.result = pane.prev;
  }

  function flowPass(src, target, pane, X, tau0, tau1, taps, weights, { jitter = false, seed = 0, gate = 0, frameT = 0 } = {}) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.viewport(0, 0, target.w, target.h);
    gl.disable(gl.BLEND);
    gl.useProgram(flowProg);
    gl.bindVertexArray(fullVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, src.tex);
    gl.uniform1i(flowLocs.uSrc, 0);
    const k = pane.w / pane.S;
    gl.uniform4f(flowLocs.uDisc, pane.w / 2, pane.h / 2, R_OF(pane.S) * k, 0);
    gl.uniform2f(flowLocs.uTexel, 1 / src.w, 1 / src.h);
    gl.uniform4f(flowLocs.uLabTime, tau0, tau1, seed, jitter ? 1 : 0);
    gl.uniform1i(flowLocs.uTaps, taps);
    wts.fill(0);
    for (let j = 0; j < taps; j++) wts[j] = weights ? weights[j] : 1 / taps;
    gl.uniform1fv(flowLocs['uWts[0]'], wts);
    setGen(flowLocs.uLabGen, X);
    setGate(flowLocs.uLabGate, pane, gate, frameT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /**
   * Draw one frame of a pane.
   *   vPsu      how the pattern is looked at now (spinor)
   *   X         the screen's steady motion over the last frame of this pane (lie.js)
   *   frameT    that frame's length in seconds
   *   since     for 'warp': the screen's motion since the picture was last shaded, as a spinor (or null)
   *   tech      { kind, n, passes, taps }
   *   shutter   the share of the frame the shutter is open (1: all of it; 2: two frames)
   *   shape     'box': open and shut at once; 'tent': opening and closing evenly over its whole time
   */
  const shapeInv = (u) => (u < 0.5 ? Math.sqrt(0.5 * u) : 1 - Math.sqrt(0.5 * (1 - u)));
  function renderPane(pane, { vPsu, X, frameT, tech, shutter = 1, shape = 'box', moving = true, seed = 0, gate = 0, jitter = false, pieces = 1 }) {
    if (!ready) return;
    // (the page's own render() leaves its state behind when a pattern is loaded)
    gl.disable(gl.SCISSOR_TEST); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.colorMask(true, true, true, true);
    const open = shutter * frameT;
    const still = !moving || open <= 0;
    const kind = tech.kind;
    if (plane) {
      // the plane: every technique is one draw of the print (a re-posed frame is a sharp one: a slid picture is exact)
      const inv = eInv(vPsu), o = { seed, gate, frameT, shape };
      pane.shadeAge = 0; pane.since = null;
      if (kind === 'trail') { drawPlane(pane, pane.sharp, inv, X, {}); trailPass(pane, still ? 1 : (tech.alpha || 0.5)); return; }
      if (still || kind === 'sharp' || kind === 'warp') { drawPlane(pane, pane.sharp, inv, X, {}); pane.result = pane.sharp; return; }
      // by rule: one piece (a tent: eight, the least that draws one), or as many as asked for (the checks: 16)
      if (kind === 'edge') drawPlane(pane, pane.out, inv, X, { ...o, tau0: 0, tau1: open, mode: 1, n: Math.min(16, Math.max(pieces || 1, shape === 'tent' ? 8 : 1)) });
      else if (kind === 'dither') drawPlane(pane, pane.out, inv, X, { ...o, tau0: 0, tau1: open, n: tech.n, jitter: true });
      else if (kind === 'acc') drawPlane(pane, pane.out, inv, X, { ...o, tau0: 0, tau1: open, n: tech.n });
      else drawPlane(pane, pane.out, inv, X, { ...o, tau0: 0, tau1: open, n: 64, jitter: true });      // the smear: many moments, no two pixels' the same
      pane.result = pane.out;
      return;
    }
    const invView = psuInv(vPsu);
    if (kind === 'warp') {
      // shade every other frame; in between, carry the last picture to where it is now
      if (pane.shadeAge === 0 || !pane.since) {
        sharpInto(pane.sharp, pane, invView, moving);
        pane.result = pane.sharp;
        pane.since = [1, 0, 0, 0, 0];
        pane.shadeAge = 1;
      } else {
        // the picture is `since` old: what is at w now was at since^-1 w then. As a steady motion over unit time: log(since).
        const L = logOf(pane.since);
        flowPass(pane.sharp, pane.out, pane, L, -1, -1, 1, null);
        pane.result = pane.out;
        pane.shadeAge = 0;
      }
      return;
    }
    pane.shadeAge = 0; pane.since = null;
    if (kind === 'sharp' || (still && kind !== 'trail')) {
      sharpInto(pane.sharp, pane, invView, moving);
      pane.result = pane.sharp;
      return;
    }
    if (kind === 'acc') {
      // n whole pictures at n moments of the open shutter, averaged
      const n = tech.n, w = new Array(n).fill(1 / n);
      pane.result = meanOf(pane, n, w, (i) => {
        const u = (i + 0.5) / n, tau = open * (shape === 'tent' ? shapeInv(u) : u);
        drawPattern(pane, mainProg, mainLocs, psuMul(invView, genExp(X, tau)), moving);
      });
      return;
    }
    if (kind === 'dither') {
      if (!warpProg) { sharpInto(pane.sharp, pane, invView, moving); pane.result = pane.sharp; return; }
      // every pixel at a moment of its own; with n > 1, n such pictures (each pixel's moments spread over the shutter) averaged
      const n = tech.n, w = new Array(n).fill(1 / n);
      gl.useProgram(warpProg);
      setGen(warpLocs.uLabGen, X);
      setGate(warpLocs.uLabGate, pane, gate, frameT);
      const draw = (i) => {
        gl.useProgram(warpProg);
        gl.uniform4f(warpLocs.uLabTime, i / n, (i + 1) / n, seed + 17.0 * i, shape === 'tent' ? 1 : 0);
        gl.uniform2f(warpLocs.uLabSpan, 0, open);
        drawPattern(pane, warpProg, warpLocs, invView, moving);
      };
      if (n === 1) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, pane.out.fbo);
        gl.viewport(0, 0, pane.w, pane.h);
        gl.disable(gl.BLEND);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        draw(0);
        pane.result = pane.out;
      } else pane.result = meanOf(pane, n, w, draw);
      return;
    }
    if (kind === 'flow' || kind === 'edge') {
      // one sharp picture, then averaged along the motion: taps x taps places with two passes
      // ('edge', the bands' edges softened by rule, is for the plane's print: here it is the same smear)
      sharpInto(pane.sharp, pane, invView, moving);
      const taps = shutter > 1.5 && shape !== 'tent' ? 12 : tech.taps || 8, o = { jitter, seed, gate, frameT };
      if (shape === 'tent') {
        // a tent is a box of half its length, twice over: the picture smeared over the first half (two passes), then that over the second
        const h = open / 2, fill = h / (2 * taps);
        flowPass(pane.sharp, pane.tmp, pane, X, 0, h, taps, null, o);
        flowPass(pane.tmp, pane.out, pane, X, -fill, fill, taps, null, { ...o, jitter: false });
        flowPass(pane.out, pane.tmp, pane, X, 0, h, taps, null, { ...o, jitter: false });
        pane.result = pane.tmp;
        return;
      }
      if ((tech.passes || 2) === 2) {
        flowPass(pane.sharp, pane.tmp, pane, X, 0, open, taps, null, o);
        const half = open / (2 * taps);
        flowPass(pane.tmp, pane.out, pane, X, -half, half, taps, null, { ...o, jitter: false });
      } else {
        flowPass(pane.sharp, pane.out, pane, X, 0, open, taps, null, o);
      }
      pane.result = pane.out;
      return;
    }
    if (kind === 'trail') {
      // the last shown picture, faded, under the new one: no knowledge of the motion at all
      sharpInto(pane.sharp, pane, invView, moving);
      trailPass(pane, still ? 1 : (tech.alpha || 0.5));
    }
  }
  /** The steady motion over unit time that makes the step g (as lie.js genLog with T = 1; inlined to keep imports one way). */
  function logOf(g) {
    const sign = g[0] < 0 ? -1 : 1, c = sign * g[0];
    let f = 1;
    if (c > 1 + 1e-12) { const th = Math.acosh(c); f = th / Math.sinh(th); }
    else if (c < 1 - 1e-12) { const th = Math.acos(Math.max(-1, c)); f = th / Math.sin(th); }
    return { k: sign * g[1] * f, br: sign * g[2] * f, bi: sign * g[3] * f };
  }

  // ---- 5. the screen and the eye
  /** One picture into a target; with alpha under 1 it is mixed into what the target holds. */
  function copyInto(target, src, alpha = 1) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.viewport(0, 0, target.w, target.h);
    gl.disable(gl.SCISSOR_TEST);
    if (alpha < 1) { gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, alpha); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); }
    else gl.disable(gl.BLEND);
    gl.useProgram(copyProg);
    gl.bindVertexArray(fullVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, src.tex);
    gl.uniform1i(copyLocs.uSrc, 0);
    gl.uniform4f(copyLocs.uRect, 0, 0, 1 / target.w, 1 / target.h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
  }
  /** The screen takes the pane's newest frame (lab.js calls this at the refreshes the screen does not pass over). */
  function latch(pane) {
    if (!pane.result) return;
    if (!pane.screen) pane.screen = makeTarget(pane.w, pane.h);
    if (pane.screen) copyInto(pane.screen, pane.result);
  }
  /**
   * One more refresh for the eye: what stands on the screen is mixed into the sum by `alpha`, so that a refresh's
   * share fades evenly with its age. A picture that stands for two refreshes is mixed in twice.
   */
  function eyeStep(pane, alpha, fromScreen) {
    const src = fromScreen && pane.screen ? pane.screen : pane.result;
    if (!src) return;
    if (!pane.eye) { pane.eye = (floatWorks && makeTarget(pane.w, pane.h, true)) || makeTarget(pane.w, pane.h); pane.eyeFresh = true; }
    if (!pane.eye) return;
    copyInto(pane.eye, src, pane.eyeFresh ? 1 : alpha);
    pane.eyeFresh = false;
  }

  // ---- 6. the canvas: every pane's picture, each in its place
  function resizeCanvas(wCss, hCss, dpr) {
    const w = Math.max(1, Math.round(wCss * dpr)), h = Math.max(1, Math.round(hCss * dpr));
    if (w !== cw || h !== ch) { canvas.width = cw = w; canvas.height = ch = h; return true; }
    return false;
  }
  /** rects: [{ pane, x, y, side }] in canvas pixels from the canvas's top left. what: 'result' | 'screen' | 'eye'. */
  function composite(rects, what = 'result') {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.viewport(0, 0, cw, ch);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(copyProg);
    gl.bindVertexArray(fullVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(copyLocs.uSrc, 0);
    for (const r of rects) {
      const pane = r.pane, src = what === 'eye' && pane.eye ? pane.eye : what !== 'result' && pane.screen ? pane.screen : pane.result;
      if (!src) continue;
      const y = ch - r.y - r.side;
      gl.viewport(r.x, y, r.side, r.side);
      gl.bindTexture(gl.TEXTURE_2D, src.tex);
      gl.uniform4f(copyLocs.uRect, r.x, y, 1 / r.side, 1 / r.side);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }
  /** For the checks: a pane's picture as it lies on the canvas (top row first), straight after composite(). */
  function readRect(r) {
    const buf = new Uint8Array(r.side * r.side * 4), out = new Uint8Array(buf.length);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(r.x, ch - r.y - r.side, r.side, r.side, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    const row = r.side * 4;
    for (let y = 0; y < r.side; y++) out.set(buf.subarray((r.side - 1 - y) * row, (r.side - y) * row), y * row);
    return out;
  }

  let lost = false;
  canvas.addEventListener('webglcontextlost', () => { lost = true; ready = false; });

  return {
    canvas, gl,
    setModel, setPlane, createPane, renderPane, latch, eyeStep, resizeCanvas, composite, readRect, radiusOf: R_OF,
    isPlane: () => !!plane,
    planeWhy: () => planeWhy,
    isReady: () => ready && !lost,
    isLost: () => lost,
    hasDither: () => !!warpProg,
    ditherWhy: () => warpWhy,
    floatMean: () => floatWorks,
    finish: () => gl.finish(),
  };
}
