// clocks-shutter-gl.js — the Clocks through a shutter on the sphere (clocks-view.js draws the picture).
//
// The pane blurs a picture drawn in two dimensions as the hyperbolic plane or the flat plane moves (disc.js,
// chain-gl.js), and the Clocks go through that with the marks. It has no such blur for the sphere, whose own prints
// are drawn another way. So here is one for the Clocks alone, for the three ways a sphere's picture moves:
//   the globe turning           a place of the picture is a point of the sphere; where that point's pattern stood
//   the stereographic chart     a little earlier and a little later is the same point turned back and on, and the
//      turning                  picture there is what the eye had at this place then
//   Peirce's square sliding     the whole picture slides: the same picture a little to either side
// The picture is taken at the frame's own moment and averaged over the time the shutter stands open, half of it
// before that moment and half after (so nothing depends on which way the turn is counted). A part of the turn
// during which a place's point was on the far side of the globe has no picture, and is left out of the average.
//
// (Peirce's square with the sphere turning has no shutter: where a point of the sphere goes in the square is an
// elliptic integral, which this pass does not have.)

const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() { vUv = vec2(0.5 * (aPos.x + 1.0), 0.5 * (1.0 - aPos.y)); gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FRAG = `
precision highp float;
uniform sampler2D uTex;
uniform vec2 uSize;      // the picture, css pixels
uniform vec3 uGeom;      // the chart's middle, and its scale (the globe's radius; the stereographic chart's unit)
uniform int uMode;       // 0 the globe, 1 the stereographic chart, 2 a slide
uniform vec3 uAxis;      // the turn's axis
uniform float uAngle;    // the turn over the whole time the shutter is open (radians)
uniform vec2 uSlide;     // the slide over that time (css pixels)
uniform float uTaps;
varying vec2 vUv;
vec3 turned(vec3 p, float a) { float c = cos(a), s = sin(a); return p * c + cross(uAxis, p) * s + uAxis * dot(uAxis, p) * (1.0 - c); }
void main() {
  vec2 s = vUv * uSize;
  vec4 acc = vec4(0.0);
  float n = 0.0;
  if (uMode == 2) {
    for (int j = 0; j < 64; j++) {
      if (float(j) >= uTaps) break;
      acc += texture2D(uTex, (s + ((float(j) + 0.5) / uTaps - 0.5) * uSlide) / uSize);
    }
    gl_FragColor = acc / uTaps;
    return;
  }
  vec2 q = (s - uGeom.xy) / uGeom.z;
  q.y = -q.y;
  float r2 = dot(q, q);
  vec3 p;
  if (uMode == 0) {
    if (r2 >= 1.0) { gl_FragColor = texture2D(uTex, vUv); return; }
    p = vec3(q, sqrt(1.0 - r2));
  } else p = vec3(2.0 * q, 1.0 - r2) / (1.0 + r2);
  // (as many moments as leave under a pixel between one and the next at this place: the picture moves the faster
  // the farther the place is from the turn's axis, and in the stereographic chart the farther out it lies)
  float here = uAngle * length(cross(uAxis, p)) * (uMode == 0 ? uGeom.z : uGeom.z / max(0.02, 1.0 + p.z));
  float taps = clamp(ceil(here / 0.75), 4.0, uTaps);
  for (int j = 0; j < 64; j++) {
    if (float(j) >= taps) break;
    vec3 w = turned(p, ((float(j) + 0.5) / taps - 0.5) * uAngle);
    vec2 o;
    if (uMode == 0) { if (w.z < 0.0) continue; o = uGeom.xy + uGeom.z * vec2(w.x, -w.y); }
    else { if (w.z < -0.98) continue; o = uGeom.xy + (uGeom.z / (1.0 + w.z)) * vec2(w.x, -w.y); }
    acc += texture2D(uTex, o / uSize);
    n += 1.0;
  }
  gl_FragColor = n > 0.0 ? acc / n : texture2D(uTex, vUv);
}`;

/**
 * `under`: the Clocks' own canvas; the shutter's canvas is laid right over it, and shown only while a blurred
 * picture is on it.
 *   blur({ src, W, H, mode, geom: [cx, cy, scale], axis, angle, slide, taps })   true if the picture was drawn
 *   hide()                                                                       the canvas put away
 *   isShown()
 */
export function createClocksShutter(under) {
  let cv = null, gl = null, prog = null, tex = null, loc = null, dead = false, shown = false;
  function init() {
    if (gl || dead) return !!gl;
    if (typeof document === 'undefined' || !under || !under.parentElement) { dead = true; return false; }
    cv = document.createElement('canvas');
    cv.className = 'clocks clocks-gl';
    cv.setAttribute('aria-hidden', 'true');
    cv.hidden = true;
    under.parentElement.insertBefore(cv, under.nextSibling);
    // (the picture is kept between frames: the page's own probe of what is shown looks at this canvas when it has time to)
    gl = cv.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true });
    if (!gl) { dead = true; cv.remove(); return false; }
    const make = (type, text) => { const sh = gl.createShader(type); gl.shaderSource(sh, text); gl.compileShader(sh); return gl.getShaderParameter(sh, gl.COMPILE_STATUS) ? sh : null; };
    const vs = make(gl.VERTEX_SHADER, VERT), fs = make(gl.FRAGMENT_SHADER, FRAG);
    prog = vs && fs ? gl.createProgram() : null;
    if (prog) { gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.bindAttribLocation(prog, 0, 'aPos'); gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) prog = null; }
    if (!prog) { dead = true; gl = null; cv.remove(); return false; }
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    loc = {};
    for (const name of ['uTex', 'uSize', 'uGeom', 'uMode', 'uAxis', 'uAngle', 'uSlide', 'uTaps']) loc[name] = gl.getUniformLocation(prog, name);
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); dead = true; gl = null; shown = false; cv.hidden = true; });
    return true;
  }
  const hide = () => { if (cv && shown) { cv.hidden = true; shown = false; } };
  function blur(o) {
    if (!init() || !o || !o.src || !(o.W > 2) || !(o.H > 2)) return false;
    const w = o.src.width, h = o.src.height;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    gl.viewport(0, 0, w, h);
    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, o.src); } catch { return false; }
    gl.uniform1i(loc.uTex, 0);
    gl.uniform2f(loc.uSize, o.W, o.H);
    gl.uniform3f(loc.uGeom, o.geom[0], o.geom[1], o.geom[2]);
    gl.uniform1i(loc.uMode, o.mode);
    const ax = o.axis || [0, 0, 1];
    gl.uniform3f(loc.uAxis, ax[0], ax[1], ax[2]);
    gl.uniform1f(loc.uAngle, o.angle || 0);
    gl.uniform2f(loc.uSlide, o.slide ? o.slide[0] : 0, o.slide ? o.slide[1] : 0);
    gl.uniform1f(loc.uTaps, Math.max(1, Math.min(64, Math.round(o.taps || 8))));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!shown) { cv.hidden = false; shown = true; }
    return true;
  }
  return { blur, hide, isShown: () => shown, canvas: () => cv };
}
