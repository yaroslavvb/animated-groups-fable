#!/usr/bin/env node
// make-render3d.mjs — writes render3d-field.gen.js: The Folding's renderer (standalone/the-folding/src/render3d.js)
// with a FIELD printed on its surface, evaluated per fragment from a vec3 carried by every vertex.
//
//   node src/surface/make-render3d.mjs            (re)write src/surface/render3d-field.gen.js
//   node src/surface/make-render3d.mjs --check    exit 1 if the file on disk is not what this script makes now
//
// Every change is an anchored replacement: the text to find must occur EXACTLY ONCE in the source, or the script
// stops and writes nothing (so a change upstream is seen, not inherited or lost silently). test/surface-render3d.test.js
// runs the same make() and compares it with the committed file. Nothing of The Folding is edited.
//
// WHAT THE COPY ADDS (the renderer's public interface is otherwise The Folding's, unchanged):
//   createRenderer(canvas, { labelLayer, fast, reducedMotion, field, maxDpr })
//     field = { glsl, init(gl, program), apply(gl, program) -> boolean, dispose(gl) }   (all but glsl optional)
//       glsl    GLSL ES 3.00 text pasted into the surface fragment shader (after its declarations). It must define
//               vec3 fieldBase(vec3 y): the paper's colour at the fragment, from y = the vertex vectors interpolated
//               linearly (not normalised: the text normalises), and vec4 fieldRaw(vec3 y, int mode): what a check
//               reads back (R.setStyle({ fieldRaw: 1..4 }): every surface fragment is that colour, unlit, alpha 1).
//               It may declare uniforms and samplers of its own; texture unit 0 is the renderer's, the field takes another.
//       init    called each time the surface program is made (at start and after a lost context): fetch locations
//       apply   called every frame with the surface program in use, before the colour passes: bind and set the
//               field's uniforms; return true to print the field (false: the plain paper)
//     maxDpr  the most device pixels per css px (default 2, as The Folding's); antialias (default true): false for
//             the checks' exact read-back (one sample a pixel)
//   R.setSurface({ positions, indices, tint?, uv?, y? })   y: Float32Array(3n), the field's vector of every vertex
//   R.updatePositions(positions, y?)                       a new y with the positions (same topology)
//   R.setStyle({ fieldBack, fieldRaw })                    the back faces' flat tone while a field is printed; the read-back
//   R.stats.field                                          the last frame printed the field
//   The labels (two edits, Sun 29 Nov 2026): a pause of 250 ms no longer makes every spot be chosen afresh at once (a
//   label keeps its spot, its hysteresis and its glide across a pause), and nothing is placed in a pane of no size
//   (hidden by a tab), so that showing it again keeps every label's spot.
//   The front faces take fieldBase(vY) as their paper and are lit exactly as The Folding lights its paper; the back
//   faces (the far side, seen through 1 - opacity of the front) take fieldBack. A field never needs a bake, a
//   mip-map or a chart: the vector is linear under the group, so the two sides of a seam, carrying y and g y, name
//   the same point at every fragment.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SOURCE = path.resolve(HERE, '../../../the-folding/src/render3d.js');
export const TARGET = path.resolve(HERE, 'render3d-field.gen.js');

/** The anchored replacements: [name, find, replace]. Each find must occur exactly once in the text it is applied to. */
export const EDITS = [
  ['palette import', `from './palette.js';`, `from '../../../the-folding/src/palette.js';`],
  ['vs: attribute', `layout(location=3) in vec2 aUV;\nuniform mat4 uProj, uView;`, `layout(location=3) in vec2 aUV;\nlayout(location=4) in vec3 aY;\nuniform mat4 uProj, uView;`],
  ['vs: varying', `out vec2 vUV;\nvoid main() {\n  vec4 mv = uView * vec4(aPos, 1.0);\n  float l = length(aNrm);`, `out vec2 vUV;\nout vec3 vY;\nvoid main() {\n  vec4 mv = uView * vec4(aPos, 1.0);\n  float l = length(aNrm);`],
  ['vs: copy', `  vUV = aUV;\n  gl_Position = uProj * mv;`, `  vUV = aUV;\n  vY = aY;\n  gl_Position = uProj * mv;`],
  ['fs: inputs', `in vec2 vUV;\nuniform vec3 uFront, uBack, uGhost, uFill;`, `in vec2 vUV;\nin vec3 vY;\nuniform int uField;\nuniform int uFieldRaw;\nuniform vec3 uFieldBack;\nuniform vec3 uFront, uBack, uGhost, uFill;`],
  ['fs: raw', `void main() {\n  vec3 v = normalize(vV);`, `void main() {\n  if (uFieldRaw > 0) { o = fieldRaw(vY, uFieldRaw); return; }   // the checks' read-back: unlit, alpha 1\n  vec3 v = normalize(vV);`],
  ['fs: the field text', `uniform vec3 uPalB[16];\nout vec4 o;\n`, `uniform vec3 uPalB[16];\nout vec4 o;\n//__FIELD_GLSL__\n`],
  ['fs: the paper', `  if (uPat > 0) { float pt = printTone(); base = gl_FrontFacing ? mix(uPatF0, uPatF1, pt) : mix(uPatB0, uPatB1, pt); }\n`,
    `  if (uPat > 0) { float pt = printTone(); base = gl_FrontFacing ? mix(uPatF0, uPatF1, pt) : mix(uPatB0, uPatB1, pt); }\n` +
    `  if (uField > 0) base = gl_FrontFacing ? fieldBase(vY) : uFieldBack;   // (uniform: the branch keeps the field's derivatives defined)\n`],
  ['options', `export function createRenderer(canvas, { labelLayer = null, fast = false, reducedMotion = 'auto' } = {}) {`,
    `export function createRenderer(canvas, { labelLayer = null, fast = false, reducedMotion = 'auto', field = null, maxDpr = MAX_DPR, antialias = true } = {}) {\n` +
    `  const surfFS = SURF_FS.replace('//__FIELD_GLSL__', field && typeof field.glsl === 'string' ? field.glsl : FIELD_NONE);`],
  ['antialias', `premultipliedAlpha: true, antialias: true, depth: true`, `premultipliedAlpha: true, antialias: antialias !== false, depth: true`],
  ['program', `const surfP = makeProgram(gl, SURF_VS, SURF_FS), depthP`, `const surfP = makeProgram(gl, SURF_VS, surfFS), depthP`],
  ['surface state', `tint: null, uv: null, scratch: null,`, `tint: null, uv: null, y: null, yDirty: false, scratch: null,`],
  ['buffers', `g.uvBuf = gl.createBuffer(); g.idxBuf = gl.createBuffer();`, `g.uvBuf = gl.createBuffer(); g.yBuf = gl.createBuffer(); g.idxBuf = gl.createBuffer();`],
  ['attribute 4', `gl.bindBuffer(gl.ARRAY_BUFFER, g.uvBuf); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 0, 0);`,
    `gl.bindBuffer(gl.ARRAY_BUFFER, g.uvBuf); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 0, 0);\n` +
    `    gl.bindBuffer(gl.ARRAY_BUFFER, g.yBuf); gl.vertexAttribPointer(4, 3, gl.FLOAT, false, 0, 0);`],
  ['field init', `    G = g;\n    // everything has to be uploaded again`, `    G = g;\n    if (field && typeof field.init === 'function') field.init(gl, surfP.prog);\n    // everything has to be uploaded again`],
  ['upload y', `          else { gl.disableVertexAttribArray(3); gl.vertexAttrib2f(3, 0, 0); }\n`,
    `          else { gl.disableVertexAttribArray(3); gl.vertexAttrib2f(3, 0, 0); }\n` +
    `          gl.bindBuffer(gl.ARRAY_BUFFER, G.yBuf);\n` +
    `          if (surf.y) { gl.bufferData(gl.ARRAY_BUFFER, surf.y, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(4); }\n` +
    `          else { gl.disableVertexAttribArray(4); gl.vertexAttrib3f(4, 0, 0, 1); }\n` +
    `          surf.yDirty = false;\n`],
  ['upload y again', `        if (surf.posDirty) {\n          const a = performance.now();`,
    `        if (surf.yDirty) { if (surf.y) upload(gl.ARRAY_BUFFER, G.yBuf, surf.y, 3 * n); surf.yDirty = false; }\n` +
    `        if (surf.posDirty) {\n          const a = performance.now();`],
  ['field apply', `gl.bindTexture(gl.TEXTURE_2D, sdfTex || G.blankTex); gl.uniform1i(u.uPatT, 0);\n`,
    `gl.bindTexture(gl.TEXTURE_2D, sdfTex || G.blankTex); gl.uniform1i(u.uPatT, 0);\n` +
    `        // the field (createRenderer's field.apply binds its data and sets its uniforms; the program is in use)\n` +
    `        let fieldOn = false;\n` +
    `        if (field && surf.y && typeof field.apply === 'function') {\n` +
    `          try { fieldOn = !!field.apply(gl, G.surfP.prog); } catch (e) { warnOnce('render3d: the field could not be bound: ' + (e && e.message ? e.message : e)); fieldOn = false; }\n` +
    `        }\n` +
    `        gl.uniform1i(u.uField, fieldOn ? 1 : 0);\n` +
    `        if (u.uFieldBack) gl.uniform3fv(u.uFieldBack, style.fieldBack || style.back);\n` +
    `        if (u.uFieldRaw) gl.uniform1i(u.uFieldRaw, fieldOn ? style.fieldRaw | 0 : 0);\n` +
    `        stats.field = fieldOn;\n`],
  ['empty surface', `if (!n || !m) { surf.n = surf.m = 0; surf.tint = null; surf.uv = null; invalidate(); return; }`,
    `if (!n || !m) { surf.n = surf.m = 0; surf.tint = null; surf.uv = null; surf.y = null; invalidate(); return; }`],
  ['set y', `    surf.n = n; surf.m = m;\n    surf.topoDirty = surf.posDirty = surf.sortDirty = true;`,
    `    // the field's vector of every vertex (see createRenderer's field); non-finite ones: no field\n` +
    `    surf.y = null;\n` +
    `    if (s.y && s.y.length >= 3 * n) {\n` +
    `      const y = Float32Array.from(s.y.length === 3 * n ? s.y : s.y.subarray(0, 3 * n));\n` +
    `      let ok = true;\n` +
    `      for (let i = 0; i < 3 * n; i++) if (!Number.isFinite(y[i])) { ok = false; break; }\n` +
    `      if (ok) surf.y = y;\n` +
    `    }\n` +
    `    surf.n = n; surf.m = m;\n    surf.topoDirty = surf.posDirty = surf.sortDirty = true;`],
  ['update y', `  function updatePositions(positions) {`, `  function updatePositions(positions, y = null) {`],
  ['update y body', `    surf.pos.set(positions.length === 3 * surf.n ? positions : positions.subarray(0, 3 * surf.n));\n    surf.posDirty = true;\n    invalidate();`,
    `    surf.pos.set(positions.length === 3 * surf.n ? positions : positions.subarray(0, 3 * surf.n));\n    surf.posDirty = true;\n` +
    `    if (y && surf.y && y.length >= 3 * surf.n) {\n` +
    `      let ok = true;\n` +
    `      for (let i = 0; i < 3 * surf.n; i++) if (!Number.isFinite(y[i])) { ok = false; break; }\n` +
    `      if (ok) { surf.y.set(y.length === 3 * surf.n ? y : y.subarray(0, 3 * surf.n)); surf.yDirty = true; }\n` +
    `    }\n` +
    `    invalidate();`],
  ['style', `    if (s.background !== undefined) style.background =`,
    `    if (s.fieldBack !== undefined) style.fieldBack = s.fieldBack ? toRgb(s.fieldBack, style.back) : null;\n` +
    `    if (s.fieldRaw !== undefined) style.fieldRaw = [1, 2, 3, 4].includes(s.fieldRaw) ? s.fieldRaw : 0;\n    if (s.background !== undefined) style.background =`],
  ['dpr', `let ratio = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, MAX_DPR);`,
    `let ratio = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, maxDpr > 0 ? maxDpr : MAX_DPR);`],
  ['dispose', `for (const k of ['posBuf', 'nrmBuf', 'tintBuf', 'uvBuf', 'idxBuf', 'cornerBuf', 'lineBuf', 'quadBuf', 'markBuf']) gl.deleteBuffer(G[k]);`,
    `for (const k of ['posBuf', 'nrmBuf', 'tintBuf', 'uvBuf', 'yBuf', 'idxBuf', 'cornerBuf', 'lineBuf', 'quadBuf', 'markBuf']) gl.deleteBuffer(G[k]);\n` +
    `      if (field && typeof field.dispose === 'function') { try { field.dispose(gl); } catch (e) { /* the context goes anyway */ } }`],
  ['stats', `printUploads: 0 };\n  let lost = false`, `printUploads: 0, field: false };\n  let lost = false`],
  ['test hook', `export const __test = { qMul,`, `export const __test = { FIELD_NONE, qMul,`],
  ['no field', `// One triangle that covers the canvas (to rewrite the stencil buffer in one go).`,
    `// The field text when createRenderer is given none: the surface shader still compiles, uField stays 0.\n` +
    `const FIELD_NONE = 'vec3 fieldBase(vec3 y) { return vec3(0.0); }\\nvec4 fieldRaw(vec3 y, int mode) { return vec4(0.0, 0.0, 0.0, 1.0); }';\n` +
    `// One triangle that covers the canvas (to rewrite the stencil buffer in one go).`],
  // (verification round, Sun 29 Nov 2026: verify/jumps label-hop-after-rest) A label keeps its spot across a pause: the
  // renderer chose every spot afresh, AT ONCE, at the first frame after 250 ms without one (a resumed drag, a new drag,
  // Play resumed, a let-go), dropping the hysteresis, so a label that it held elsewhere popped 11 to 40 css px to its
  // best spot in one frame. Now a pause changes nothing: the hysteresis and the wait hold, and a move is a glide.
  // (Fresh at once still: a new label, one back into view, a marker that jumped by 12 % of the canvas, a turn of the
  // view by more than 20 degrees at once.)
  ['labels: no fresh choice after a pause', `const afresh = t0 - lab.lastTime > 250 || 2 * Math.acos(dot) > 20 * DEG, jump = 0.12 * Math.min(cssW, cssH);`,
    `const afresh = 2 * Math.acos(dot) > 20 * DEG, jump = 0.12 * Math.min(cssW, cssH);`],
  // ... and while the pane has no size (hidden by a tab) nothing is placed: a label was hidden there as out of view and
  // its spot forgotten, so the pane shown again placed it afresh (R3, S3 14 css px at the Tutorial tab and back)
  ['labels: none placed in a pane of no size', `  function placeLabels() {\n    if (!labelLayer) return;`,
    `  function placeLabels() {\n    if (!labelLayer || !(cssW > 0 && cssH > 0)) return;`],
];

const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const count = (text, s) => { let n = 0, i = -1; while ((i = text.indexOf(s, i + 1)) >= 0) n++; return n; };

/** The generated text, from the source text. Throws, naming the edit, when an anchor is missing or not unique. */
export function make(src = fs.readFileSync(SOURCE, 'utf8')) {
  let out = src;
  for (const [name, find, repl] of EDITS) {
    const n = count(out, find);
    if (n !== 1) throw new Error(`make-render3d: the anchor of "${name}" occurs ${n} times in render3d.js (wanted once): The Folding's renderer changed; review the edit`);
    out = out.replace(find, () => repl);
  }
  const head = [
    '// render3d-field.gen.js — GENERATED. Do not edit: change src/surface/make-render3d.mjs and run it.',
    `// Made from standalone/the-folding/src/render3d.js (sha256 ${sha(src)}) by ${EDITS.length} anchored edits;`,
    '// make-render3d.mjs says what they add (a field printed per fragment from a vec3 per vertex). The rest is The',
    "// Folding's renderer as it is; its own head comment follows.",
    '',
  ].join('\n');
  return head + out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const text = make();
  if (process.argv.includes('--check')) {
    const now = fs.existsSync(TARGET) ? fs.readFileSync(TARGET, 'utf8') : '';
    if (now !== text) { console.error(`make-render3d: ${path.relative(process.cwd(), TARGET)} is stale: run node src/surface/make-render3d.mjs`); process.exit(1); }
    console.log('make-render3d: up to date');
  } else {
    fs.writeFileSync(TARGET, text);
    console.log(`make-render3d: wrote ${path.relative(process.cwd(), TARGET)} (${text.length} bytes, ${EDITS.length} edits)`);
  }
}
