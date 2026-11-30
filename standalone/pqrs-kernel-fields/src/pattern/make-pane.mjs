// make-pane.mjs — the Pattern pane of PQRS kernel fields, GENERATED from Two features, two handles' own pane, which
// is read and never edited. Every change below is an exact text that must be found the stated number of times in
// the sibling file, or nothing is written and this stops: when the sibling moves on, the generator says where.
//
//   node src/pattern/make-pane.mjs            (re)write the generated files
//   node src/pattern/make-pane.mjs --check    exit 1 if a generated file on disk is not what the sources make now
//   import { generate } from './make-pane.mjs'  -> { 'src/pattern/pane.gen.js': text, ... } (test/pattern-gen.test.js)
//
// WHAT IS MADE (paths from the page's folder standalone/pqrs-kernel-fields/)
//   src/pattern/pane.gen.js        from two-features-two-handles/src/pattern-ext.js. Everything of the pane is kept
//                                  (the slide, the coast, the eased wheel at 120 Hz, the page-scroll latch, the trace,
//                                  stepAuto, recentring); added, all off unless asked for:
//     opts.onFrame(frame)          at the head of EVERY draw(), before anything is drawn, with that draw's camera:
//                                  { kind, W, H, dpr, cx, cy, R (css px), V (model -> view, the live array), vPsu,
//                                    moving, source, model }   (a layer under the overlay draws in the same task)
//     opts.afterFrame()            at every exit of draw(): the overlay is on its canvases
//     opts.onRight(g, kind)        wherever the pane multiplies its view on the RIGHT by a group element (recentring,
//                                  folding the outlined tile into the view on set(keepView), stepAuto's track):
//                                  V <- V . g, so a point m of the model that is to keep its place becomes g^-1 m.
//                                  kind 'H': g a spinor [ar, ai, br, bi, flip]; 'E': g a 3x3 motion
//     opts.onReset()               firstView(): the view starts over
//     set(m, { keepView, exact })  exact (with keepView): m is the pattern shown with other furniture (the partition
//                                  lines), the same geometry: the view, its base and any motion stay bit for bit (no
//                                  fold of the base into the view, no recentring, no onRight), so a box ticked and
//                                  unticked gives back the very same pixels
//     set(m, { keepView, keepMotion })  keepMotion (with keepView): a coast or the eased wheel under way goes on
//     set(m, { carryMotion }), setView(v, { keepMotion })  (round 2) the flip's carry (glue.show after a press: a new
//                                  model, then the view carried to it, the same picture): the motion goes on through
//                                  both (it moves the view on the left: the frame's change, on the right, composes)
//     model.markScaleE             the flat pattern's (2222) marks at this share of their size (default 1)
//     opts.webgl === false         no WebGL overlay: every kind on canvas 2D;  opts.gl: options of the overlay below
//     model.paper === false        canvas 2D: no paper (the disc's ground, the tiles' fill): marks, lines, rim alone
//   src/pattern/overlay-gl.gen.js  from two-features-two-handles/src/pattern-gl.js: the same per-pixel shader with
//                                  NO PAPER: the colour starts transparent and every layer is laid over it
//                                  premultiplied, so marks, lines and the rim come out alone and the field under
//                                  them shows (a fold that fails, or the rim's last ring, is transparent too).
//     glOpts.fixedScale            never a lower resolution and never another fold depth while the view moves: the
//                                  marks do not sharpen when the hand stops (the field under them never changes
//                                  resolution either: the render design's rule "no pop")
//     glOpts.preserve              preserveDrawingBuffer (for the checks' pixel reads)
//   test/pattern-sibling-*.test.js the sibling's own tests of its pane (scroll-stability, gl-tiles, mark-scale), with
//                                  their imports pointed at the generated files: the 120 Hz machinery is the sibling's
//                                  and is tested by the sibling's own assertions, run on the fork.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PAGE = path.resolve(HERE, '..', '..');                                        // standalone/pqrs-kernel-fields
const TF = path.resolve(PAGE, '..', 'two-features-two-handles');
const read = (rel) => fs.readFileSync(path.join(TF, rel), 'utf8');

/** Replace `from` by `to`, which must occur exactly `times` times in `text`. */
function edit(text, from, to, times = 1, where = '') {
  const n = text.split(from).length - 1;
  if (n !== times) throw new Error(`make-pane: ${where}: found ${n} times, wanted ${times}: ${JSON.stringify(from)}`);
  return text.split(from).join(to);
}

const HEAD = (src, what) => `// GENERATED by src/pattern/make-pane.mjs from ${src} — do not edit; run the generator.\n// ${what}\n`;

function makePane() {
  const W = 'pattern-ext.js';
  let t = read('src/pattern-ext.js');
  // imports: the sibling's own modules by path; the overlay is the generated one
  t = edit(t, "from './handles.js';", "from '../../../two-features-two-handles/src/handles.js';", 1, W);
  t = edit(t, "from './pattern-gl.js';", "from './overlay-gl.gen.js';", 1, W);
  t = edit(t, "'../../classification-of-surfaces/", "'../../../classification-of-surfaces/", 5, W);
  // the WebGL seam
  t = edit(t, 'const gl = createHyperbolicGL(canvas);',
    'const gl = opts.webgl === false ? null : createHyperbolicGL(canvas, opts.gl || {});', 1, W);
  // the frame hook: every draw, before anything is drawn, with exactly the numbers that draw uses
  t = edit(t, 'const { D, A, binding } = model, kind = G.kind, L = lay(), { cx, cy, R } = L;',
    'const { D, A, binding } = model, kind = G.kind, L = lay(), { cx, cy, R } = L;\n'
    + "    if (opts.onFrame) opts.onFrame({ kind, W, H, dpr, cx, cy, R, V, vPsu: kind === 'H' ? vPsu : null, moving: !!(quick || glInteractive || drag || coast || wheelRaf), source: drawSource, model });", 1, W);
  // every exit of draw()
  t = edit(t, 'recordTrace(t0, frameTs);', 'if (opts.afterFrame) opts.afterFrame(); recordTrace(t0, frameTs);', 3, W);
  // the right-multiplications of the view by group elements
  t = edit(t, 'vPsu = psuMul(vPsu, g);', "vPsu = psuMul(vPsu, g); if (opts.onRight) opts.onRight(g, 'H');", 1, W + ' recentre H');
  t = edit(t, 'V = mul(V, h); base = mul(hi, base);', "V = mul(V, h); base = mul(hi, base); if (opts.onRight) opts.onRight(h, 'E');", 1, W + ' recentre E');
  t = edit(t, 'vPsu = vWorld; V = psuToSO21(vPsu); vRev = !!vPsu[4];', "if (opts.onRight) opts.onRight(step, 'H'); vPsu = vWorld; V = psuToSO21(vPsu); vRev = !!vPsu[4];", 1, W + ' set(keepView) H');
  t = edit(t, 'V = G.fix(mul(V, base), vHand() * bHand());', "if (opts.onRight) opts.onRight(base.slice(), 'E'); V = G.fix(mul(V, base), vHand() * bHand());", 1, W + ' set(keepView) E');
  t = edit(t, 'const invDelta = psuMul(psuInv(vPsu), psuMul(psuBoostX(stepDist), vOld));',
    "const invDelta = psuMul(psuInv(vPsu), psuMul(psuBoostX(stepDist), vOld)); if (opts.onRight) opts.onRight(psuInv(invDelta), 'H');", 1, W + ' stepAuto');
  t = edit(t, 'function firstView() {', 'function firstView() {\n    if (opts.onReset) opts.onReset();', 1, W);
  // set(m, { keepView, exact }): the same geometry with other furniture; the view is left exactly as it is.
  // set(m, { keepView, keepMotion }): a slider's frame (Play's, a drag's): the pane's own motion, a coast or the eased
  // wheel, goes on (it multiplies the view on the left, the fold of the base on the right: they compose). Without it
  // every Play frame applied the wheel's whole remaining glide at once and stopped a coast dead (verify/code F2).
  t = edit(t, '      stopMotion(!!o.keepView);', '      if (!((o.keepView && (o.exact || o.keepMotion)) || o.carryMotion)) stopMotion(!!o.keepView);', 1, W + ' set(exact, keepMotion, carryMotion)');
  // setView(v, { keepMotion }) (round 2, Sun 29 Nov 2026): the first slider step after a press lays the new cut by
  // set(carryMotion) + setView(keepMotion): a coast or the eased wheel under way went dead there (verify/rejumps-1 E)
  t = edit(t, '      stopMotion(false);\n      vRev = det(v.V) < 0;', '      if (!o.keepMotion) stopMotion(false);\n      vRev = det(v.V) < 0;', 1, W + ' setView(keepMotion)');
  t = edit(t, '      if (!keep) { emaMs = 8; budget = H_FULL_MAX; firstView(); }\n      else {',
    '      if (!keep) { emaMs = 8; budget = H_FULL_MAX; firstView(); }\n'
    + '      else if (o.exact) {\n        // (PQRS kernel fields) the same pattern, other furniture: V, base, vPsu, bPsu and any motion stay bit for bit\n      } else {', 1, W + ' set(exact)');
  // model.markScaleE (PQRS kernel fields, verification round Sun 29 Nov 2026): the marks of a flat pattern (2222) drawn
  // at this share of their size; the order-2 lenses sat over every rosette's eye, 16 css px long (verify/visual)
  t = edit(t, 'r = Math.min(picked ? 10 : on ? 9.5 : 6.5, (picked ? 0.36 : on ? 0.34 : 0.24) * px);',
    'r = (model.markScaleE > 0 ? model.markScaleE : 1) * Math.min(picked ? 10 : on ? 9.5 : 6.5, (picked ? 0.36 : on ? 0.34 : 0.24) * px);', 1, W + ' markScaleE');
  // no paper on canvas 2D
  t = edit(t, 'ctx.fillStyle = css(bg); ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);',
    'if (model.paper !== false) { ctx.fillStyle = css(bg); ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R); }', 1, W);
  t = edit(t, 'if (needFill) { ctx.fillStyle = css(FRONT); ctx.fill(fill); }',
    'if (needFill && model.paper !== false) { ctx.fillStyle = css(FRONT); ctx.fill(fill); }', 1, W);
  return HEAD('two-features-two-handles/src/pattern-ext.js', 'Hooks onFrame, afterFrame, onRight, onReset; set(m, { keepView, exact }); model.paper; the overlay seam (see make-pane.mjs).') + t;
}

function makeOverlay() {
  const W = 'pattern-gl.js';
  let t = read('src/pattern-gl.js');
  t = edit(t, "'../../classification-of-surfaces/", "'../../../classification-of-surfaces/", 2, W);
  t = edit(t, "from './handles.js';", "from '../../../two-features-two-handles/src/handles.js';", 1, W);
  // ---- the shader: no paper. col is a premultiplied (rgb, alpha) laid over from nothing
  t = edit(t, 'const float PI = 3.141592653589793;',
    'const float PI = 3.141592653589793;\nvec4 ovMix(vec4 acc, vec3 c, float a) { return acc * (1.0 - a) + vec4(c * a, a); }', 1, W);
  t = edit(t, 'vec3 col = C_FRONT;', 'vec4 col = vec4(0.0);', 1, W);
  t = edit(t, '    col = uRimColor;\n', '    col = vec4(0.0);\n', 1, W);
  t = edit(t, 'col = mix(col, uRimColor, smoothstep(uFoldCtrl.z, uFoldCtrl.y, rs));',
    'col *= 1.0 - smoothstep(uFoldCtrl.z, uFoldCtrl.y, rs);', 1, W);
  t = edit(t, 'mix(col, ', 'ovMix(col, ', 13, W);
  t = edit(t, 'vec3 outRgb = C_DARK * rimStroke + col * (discAlpha * (1.0 - rimStroke));',
    'vec3 outRgb = C_DARK * rimStroke + col.rgb * (discAlpha * (1.0 - rimStroke));', 1, W);
  t = edit(t, 'float outA = rimStroke + discAlpha * (1.0 - rimStroke);',
    'float outA = rimStroke + col.a * discAlpha * (1.0 - rimStroke);', 1, W);
  // ---- options
  t = edit(t, 'export function createHyperbolicGL(canvas2d) {',
    'export function createHyperbolicGL(canvas2d, glOpts = {}) {\n  const fixedScale = !!glOpts.fixedScale;', 1, W);
  t = edit(t, 'premultipliedAlpha: true,', 'premultipliedAlpha: true,\n      preserveDrawingBuffer: !!glOpts.preserve,', 1, W);
  t = edit(t, 'if (scaleOverride > 0 && scaleOverride < 0.99) {',
    'if (fixedScale) {\n        scale = 1.0;\n      } else if (scaleOverride > 0 && scaleOverride < 0.99) {', 1, W);
  t = edit(t, 'const isMotion = interactive || scaled;', 'const isMotion = !fixedScale && (interactive || scaled);', 1, W);
  return HEAD('two-features-two-handles/src/pattern-gl.js', 'No paper (premultiplied overlay over a field); glOpts.fixedScale, glOpts.preserve (see make-pane.mjs).') + t;
}

/** A sibling test, pointed at the generated pane. */
function makeTest(file) {
  let t = read('test/' + file);
  const W = 'test/' + file;
  const swaps = [
    ["'../src/pattern-ext.js'", "'../src/pattern/pane.gen.js'"],
    ["'../src/pattern-gl.js'", "'../src/pattern/overlay-gl.gen.js'"],
    ["'../src/handles.js'", "'../../two-features-two-handles/src/handles.js'"],
  ];
  let any = 0;
  for (const [a, b] of swaps) { const n = t.split(a).length - 1; any += n; t = t.split(a).join(b); }
  if (!any) throw new Error(`make-pane: ${W}: imports nothing of the pane`);
  if (/'\.\.\/src\/(?!pattern\/)/.test(t)) throw new Error(`make-pane: ${W}: imports a sibling module this generator does not point anywhere`);
  return HEAD('two-features-two-handles/' + W, 'The sibling\'s own test of its pane, run on the generated fork.') + t;
}

export const SIBLING_TESTS = { 'scroll-stability.test.js': 'scroll', 'gl-tiles.test.js': 'gltiles', 'mark-scale.test.js': 'markscale' };

/** Every generated file: { pathFromPageFolder: text }. Throws when a sibling text has moved. */
export function generate() {
  const out = {
    'src/pattern/pane.gen.js': makePane(),
    'src/pattern/overlay-gl.gen.js': makeOverlay(),
  };
  for (const [file, name] of Object.entries(SIBLING_TESTS)) out[`test/pattern-sibling-${name}.test.js`] = makeTest(file);
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check');
  const files = generate();
  let stale = 0;
  for (const [rel, text] of Object.entries(files)) {
    const abs = path.join(PAGE, rel), now = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null;
    if (now === text) { console.log(`same   ${rel}`); continue; }
    if (check) { stale++; console.log(`STALE  ${rel}`); continue; }
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, text);
    console.log(`wrote  ${rel} (${text.split('\n').length} lines)`);
  }
  if (check && stale) process.exit(1);
}
