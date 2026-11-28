// VENDORED, Fri 27 Nov 2026 (week 48): animated-groups-fable 6fed9dea, standalone/two-features-two-handles/src/pattern-gl.js,
// unchanged but for the three import lines below (its helpers from handles.js are in ./psu.js here) and these, each
// marked "this page" where it is:
//   1. setModel: the two scales by which lines thin out and marks are sized can be given by the page (opts.hScale,
//      opts.markScale). There they come from the tile's area, held between 0.45 and 0.75: right for that page's large
//      tiles, but on *237 it drew every mirror at full width out to three quarters of the disc and the marks at a
//      third of their size here.
//   2. opts.markCap (px): a mark is no larger on the screen than this, as this pane has always drawn it (a mark's
//      radius was 0.24 of its tile's room, 6.5 px at most). Without it a mark is the same size on the hyperbolic
//      plane everywhere, so on 3333 the gyration points one tile from the middle came out a third of their old size.
//      The shader finds how large the plane is on the screen where the mark's middle is: it carries the middle of the
//      view through the same fold as the pixel (uMarkOpts.x).
//   3. opts.halo === false: no ring round the marks of a chosen character and no glow along its glide axes (this
//      pane makes the marks larger and the lines bolder, as before).
//   4. marks(): where the renderer's marks are, and which way each points, for the pane's own canvas (it leaves a
//      hole in the outlined tile's strokes over each mark at that tile's corners).
//   5. powerPreference 'default', not 'high-performance': on a MacBook with two graphics cards the other choice
//      keeps the large one running for as long as the page is open. The built-in one of the Intel MacBook (UHD 630)
//      takes 8 to 12 ms a frame here and still holds 60 frames a second (tools/gpu-check.mjs).
// Made cheaper, Fri 27 Nov 2026 evening (tools/gl-profile.mjs measures each part; tools/same-check.mjs --card 1
// compares the picture with the build before them). The picture is the same: 6 changes the rounding of the fold, by
// 1 to 3 levels of 255 inside the disc and up to 20 at a few pixels on the rim; 7, 9 and 10 change no pixel.
//   6. The start pass: the fold of the middle of each 8 x 8 block of pixels, drawn first into a small RGBA32UI texture
//      (START_FS); each pixel starts its fold there, not at the middle of the view. On *237 a pixel took 12 steps on
//      average (up to 42), now 0.4. The walk itself is foldInto(), shared by both passes: the test for "inside" is
//      made first, alone, and the Klein segment's start is worked out only for a point still outside.
//   7. The commas: a 16 x 16 grid over D (Klein model) lists for each cell the commas whose cull can reach it
//      (buildCommaGrid, an RGBA32UI texture), and a pixel tries only those.
//   8. The scale while the hand moves (gl-move-scale.js; made truthful Sat 28 Nov 2026). Where the card offers a
//      timer, every frame is timed, and while the hand moves the renderer counts the screen's frames with a
//      requestAnimationFrame loop of its own (so a hand that pauses is no late frame). A gesture starts at the old
//      rule's scale (3/4 on a 2x screen, less on a very large canvas: what the renderer did before Fri 27 Nov), or
//      higher, up to full resolution: the largest of 1, 7/8 at which the timer foresees a frame within 80% of the
//      budget (5 ms, or 30% of the frame interval if that is less), so a fast card never sharpens when the hand rests.
//      The timer alone never takes it below the old rule: on the Intel MacBook's UHD 630 it reads 1.35 to 2.8 times
//      the work of a frame drawn once per display frame (the card idles at a low clock between them), and by the rule
//      of Fri 27 Nov every pattern moved at 1/2 there, blurrier than before. Lower, a step at a time and to 1/2 at
//      most, only when frames come late: two of a gesture's last ten intervals over 1.5 display intervals. Inside a
//      gesture the scale only goes down. Without a timer (Safari, Firefox), the old rule. info().move tells the checks
//      what was chosen, the floor, the display interval, and the steps down by cause; setGpuTiming only hands the
//      times to them. Measured (1280 x 800 @2x): on the UHD 630 all 16 hyperbolic signatures checked move at 3/4, a
//      frame 2.2 to 3.7 ms of the card's work flat out (tools/gl-profile.mjs --sustain); on the Apple M4, in full.
//   9. A comma or a mark that cannot reach a pixel is skipped before its own frame is worked out (psuApply): its
//      distance comes from the cull's dot product, with all the smoothing it can spread (cReach; for a mark, its
//      shape's radius, stroke and smoothing, and a size too small to draw).
//  10. The main program is built without the halo and glow when the pane asks for none (NO_HALO), and for each pattern
//      also without the sections it has nothing for (no segments, no marks): code that never runs still cost the
//      card time. Built in the background (KHR_parallel_shader_compile); the full program draws until it is ready.
//      Sat 28 Nov 2026: a program's first frame into the small target of a moving frame makes the card's pipeline for
//      it there (on the UHD 630 with the shader caches cold, as on a first visit, about 400 ms; under 100 ms warm). The
//      pattern's own program has it drawn as it is switched in (takeSpec), at rest; now every other program that draws
//      moving frames does too, soon after a frame at rest (warmSmall): before, it fell in the first gesture (167 ms on
//      23x, cold). The switch costs the page under 1 ms of JavaScript and the card 200 to 450 ms with cold caches, at
//      rest; a gesture under way holds it off until the hand rests (tools/gl-switch.mjs).
//  11. setVisible(false) (Sat 28 Nov 2026, the review): the card hidden, its pattern is no longer this renderer's. The
//      gesture it was drawing ends, the frame loop of 8 stops, and the switch and the warming of 10 are dropped (takeSpec
//      and warmSmall also draw nothing while the card is hidden). Before, a disc left for a ball, a plane or no pattern
//      while it still moved (a scroll draining, a flick coasting) kept that loop running every frame until a disc was
//      drawn at rest again, and takeSpec polling; and a disc left before its own program was switched in had it switched
//      in afterwards, its pipelines built and two frames drawn into the hidden canvas while the next pattern was moved
//      (that work then fell on the next disc chosen: about 0.4 s of a blocked click on the UHD 630, cold). Checked by
//      tools/card-hidden-check.mjs. And a safety net in tick(): a gesture ends once no moving frame has come for 400 ms
//      (a tap that stops a draining scroll on a disc still shown had kept the loop running too; pattern.js now also
//      draws the frame at rest after such a tap).
//  12. The commas' edges (Sat 28 Nov 2026: the new layout's larger disc, 693 px, and "the handle looks a little angular").
//      A large comma's edge (the SDF branch: a texel of its atlas 4.4 device px at rest on o*632, 8 with the comma's
//      farthest vertex in the middle of the disc) went in and out by a pixel or two at every texel. Two causes, measured
//      (tools/gl-comma-field.mjs; the atlas read back and checked against the outline in double precision):
//      (a) the bake told inside from outside by counting where a ray from the texel crosses the outline, and on the Intel
//      MacBook's UHD 630 the count came out wrong for 15% of the texels within 1.7 texels of the edge (532 of 3650 on
//      o*632; none on the mini's Apple M4): their distances had the wrong sign, so the edge bulged in and out a texel at a
//      time and the tail's tip broke into pieces. Now the side comes from the nearest part of the outline: the side of
//      the edge, or for a vertex its convexity (worked out with the outline), each step of the loop reading its edge
//      whole (uPolyTex: POLY_W texels, an edge's two ends in one): a normal carried from step to step came out wrong on
//      the UHD 630 too, beyond the tip. No texel's sign is wrong now on either card (every layer of 6 signatures); on the
//      M4 the atlas is as it was (every sign as the count's, the distances the same), on the UHD 630 its R and G (the
//      mipmapped coverage of small and far commas) are now right where they were wrong.
//      (b) the distance was 8 bits over +-0.22 rBox, a level 0.22 of a texel (1 to 1.8 device px here). It now comes from
//      the fine field (fineTex), a second target of the same pass: RG16F where the card can draw into one
//      (EXT_color_buffer_float or EXT_color_buffer_half_float), else RG8 over +-4 texels; R the distance in uv, G 1 near
//      the tip. Read by the SDF branch and the mixed one; the mipmapped branch reads G of the atlas as before. Within
//      TIP_TEXELS of the tail's tip (a corner of 23 degrees no bilinear field holds: its last texel came out blunt, with a
//      smear past it), and only where the field puts the pixel near the edge, the distance is worked out from the outline
//      itself (tipSd, over the TIP_K edges either side; polyAllTex holds every comma's outline; commaTip()).
//      Against the outline worked out at each pixel (DEBUG_ERR), over the pixels within 3 px of a large comma's edge on
//      o*632 at 1512 x 900 @2x, the same on both cards: the old field (with (a)) rms 0.16 px, up to 2 to 3.3 px at the
//      tip; now rms 0.017 px, the largest error of a pixel's coverage 0.17 (at the head's inner join, the farthest vertex
//      in the middle). The card's time (tools/gl-field-time.mjs, the variants in turn in one page, frames back to back):
//      the fine field and (a) cost nothing measurable; the tip 0.1 to 0.25 ms a frame on the UHD 630 for the large
//      commas (1 to 2.8%), 0 to 0.1 for the rest, and under 0.012 ms on the M4 (under 1.1%). Memory: the fine field 256 kB
//      a layer (8 layers at least, 2 MB), the outlines 8 kB a layer.
//      For measurements: OLD_FIELD (the distance from the atlas's R, as before), NO_TIP, DEBUG_ERR, DEBUG_FIELD (the old
//      field as the card filters it against bilinear filtering in the shader); readLayer(), fineInfo(), info(true).layers.
//  Also: the loops run to their counts (not to 32 or 128 with a break); the halo and glow are in #ifndef NO_HALO;
//  for measurements, sections can be left out (#ifndef SKIP_FOLD, SKIP_COMMAS, SKIP_EDGES, SKIP_SEGS, SKIP_MARKS,
//  NO_PRETEST) through setDebug(), rerender() draws the last frame again, info() tells what the renderer holds, the
//  renderer is on its canvas as __pgl, and (Sat 28 Nov 2026) a check that sets window.__pglSalt before the page loads
//  gets programs no shader cache has seen (PGL_SALT, a branch never taken). The API pattern.js uses is as it was.
// It is the renderer of "Two features, two handles"; the pattern pane (../pattern.js) puts it behind its own canvas
// for every hyperbolic pattern. Why: reports/smooth-hyperbolic-animation on the animated-groups-fable site.
// pattern-gl.js — WebGL2 Poincaré disc fragment renderer for hyperbolic orbifolds (60 FPS, zero edge pop-in).
// Stacks an interactive tight disc-bound <canvas class="pat-gl"> behind the transparent 2D overlay canvas (#pattern),
// folding each pixel inside a 32-gon disc proxy into the fundamental domain D via spill-free Cyrus-Beck Klein
// geodesic ray-marching + PSU(1,1) x Z2 side-pairings. Reads geometry from std140 UBOs, culls commas/edges/segments/
// marks in 1 Minkowski dot product, renders rigid hyperbolic-arc dashes, and uses a reusable offscreen FBO during scroll.

import { apply } from '../geom.js';
import { PRINT_FRONT, hexToRgb } from '../../vendor/the-folding/palette.js';
import { psuI, psuInv, psuMul, psuApplyDisc, psuToSO21, so21ToPSU, discDist } from './psu.js';
import { createMoveScale } from './gl-move-scale.js';      // this page: the scale while the hand moves (change 8)

const FRONT = hexToRgb(PRINT_FRONT[0]);
const FRONT_INK = hexToRgb(PRINT_FRONT[1]);
const DARK = [0.08, 0.09, 0.12];
const RED = [0.835, 0.369, 0];
const BLUE = [0, 0.447, 0.698];

const COMMA_TEX_SIZE = 256;
const GRID_N = 16;           // this page: D's grid for the commas, GRID_N x GRID_N cells
const GRID_MAX = 15;          // commas a cell can list (more: the cell takes every comma)
const MAX_ITEMS = 128;
const MAX_EDGES = 32;
const MAX_POLY_VERTS = 256;

const FOLD_UBO_FLOATS = MAX_EDGES * 4 * 4;
const COMMA_UBO_FLOATS = MAX_ITEMS * 4 * 4;      // this page: a fourth array, cReach
const SEG_UBO_FLOATS = MAX_ITEMS * 5 * 4;
const MARK_UBO_FLOATS = MAX_ITEMS * 3 * 4;

const FULLSCREEN_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  float x = float((gl_VertexID & 1) << 2) - 1.0;
  float y = float((gl_VertexID & 2) << 1) - 1.0;
  vUv = 0.5 * vec2(x, y) + 0.5;
  gl_Position = vec4(x, y, 0.0, 1.0);
}`;

const DISC_VS = `#version 300 es
precision highp float;
uniform vec4 uDiscClip; // (cxNdc, cyNdc, rxNdc, ryNdc)
void main() {
  int tri = gl_VertexID / 3;
  int corner = gl_VertexID % 3;
  if (corner == 0) {
    gl_Position = vec4(uDiscClip.xy, 0.0, 1.0);
  } else {
    float ang = float(tri + corner - 1) * 0.19634954084936207; // 2*PI / 32
    gl_Position = vec4(uDiscClip.xy + vec2(cos(ang), sin(ang)) * uDiscClip.zw, 0.0, 1.0);
  }
}`;

// this page (change 12): the fine field, a second layer for each comma written by the same pass (a second target): in
// R the signed distance to the outline in units of the atlas's side (uv), in a float layer (RG16F) where the card can
// draw into one, else in an 8-bit layer over a narrow band (FINE_BAND either side, 4 texels: a level is 1/32 of a
// texel); in G, 1 within TIP_TEXELS of the comma's tip. uFineEnc: (scale, offset) from the distance to the value
// stored; fineDec(), the way back.
const FINE_BAND = 4 / COMMA_TEX_SIZE;
// this page (change 12): the tail's tip, a corner of 23 degrees that no bilinear field holds (its last texel came out
// blunt, with a smear past it): within TIP_TEXELS of it the shader works the distance out from the outline itself, over
// the TIP_K edges either side of the tip and one more (a fixed count, so that the card can unroll the loop and fetch the
// edges together; a comma whose outline needs more takes none: commaTip()).
const TIP_TEXELS = 6;
const TIP_K = 7;
// this page (change 12): an outline as the shaders read it, a row of 2 * MAX_POLY_VERTS RGBA32F texels: texel j is edge j,
// (both ends: vertex j - 1, vertex j); texel MAX_POLY_VERTS + j is vertex j's (+1 convex / -1, count * turn, 0, 0)
const POLY_W = 2 * MAX_POLY_VERTS;
const SDF_BAKE_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
uniform sampler2D uPolyTex;
uniform int uVertCount;
uniform float uRBox;
uniform vec2 uFineEnc;
uniform float uOrient;    // this page: +1 if the outline runs anticlockwise, -1 if clockwise
uniform vec3 uTip;        // this page: the tip (x, y; z = 1 if the comma takes one): the fine field's G is 1 within TIP_TEXELS of it
layout(location = 0) out vec4 fragColor;
layout(location = 1) out vec4 fineOut;

void main() {
  vec2 p = (vUv * 2.0 - 1.0) * uRBox;
  float d2 = 1e20;
  // this page (change 12): inside or out is told by the nearest part of the outline, not by counting where a ray from p
  // crosses it: the side of the edge where the nearest point is inside an edge; where it is a vertex (taken as the start
  // of the edge leaving it, an edge's end being the next one's start), outside if the vertex is convex (worked out with
  // the outline, read after the loop). Each step reads its edge whole (both ends in one texel, POLY_W): nothing is
  // carried from one step to the next but the nearest so far. On the Intel MacBook's UHD 630 the count came out wrong for
  // 15% of the texels within 1.7 texels of the edge, and a normal carried from step to step for the texels beyond the
  // tail's tip (0 of either on the mini's Apple M4): the edge went in and out by up to a texel, every texel
  // (tools/gl-comma-field.mjs).
  float dBest = 1e20, side = 1.0;
  int vBest = -1;
  for (int i = 0; i < 256; i++) {
    if (i >= uVertCount) break;
    vec4 s = texelFetch(uPolyTex, ivec2(i, 0), 0);
    vec2 prev = s.xy;
    vec2 cur = s.zw;
    vec2 e = cur - prev;
    vec2 w = p - prev;
    float ee = max(1e-18, dot(e, e));
    float t = clamp(dot(w, e) / ee, 0.0, 1.0);
    vec2 diff = w - e * t;
    float dd = dot(diff, diff);
    d2 = min(d2, dd);
    if (t < 1.0 && dd < dBest) {
      dBest = dd;
      side = uOrient * (w.x * e.y - w.y * e.x);
      vBest = t > 0.0 ? -1 : i;
    }
  }
  if (vBest >= 0) side = texelFetch(uPolyTex, ivec2(${MAX_POLY_VERTS} + (vBest + uVertCount - 1) % uVertCount, 0), 0).x;
  float sd = (side > 0.0 ? 1.0 : -1.0) * sqrt(d2);
  float band = 0.22 * uRBox;
  float texel = (2.0 * uRBox) / ${COMMA_TEX_SIZE}.0;
  float r = clamp(0.5 + sd / (2.0 * band), 0.0, 1.0);
  float g = smoothstep(0.65 * texel, -0.65 * texel, sd);
  fragColor = vec4(r, g, 0.0, 1.0);
  float nearTip = uTip.z > 0.5 && length(p - uTip.xy) < ${TIP_TEXELS}.0 * texel ? 1.0 : 0.0;
  fineOut = vec4(sd / (2.0 * uRBox) * uFineEnc.x + uFineEnc.y, nearTip, 0.0, 1.0);
}`;

// ---- shared by the main pass and the start pass (this page: the start pass, change 6)
const GLSL_VIEW = `
uniform vec4 uGeom;       // (cxLocalCss, cyLocalCss, RCss, effDpr)
uniform vec2 uInvPxScale; // (gW / fboW, gH / fboH)
uniform float uViewportH; // gH in CSS px
uniform vec4 uInvView;    // psuInv(vPsu) = (ar, ai, br, bi)
uniform float uInvViewFlip;
uniform vec2 uAtD;        // D.at in Poincare disc
uniform ivec4 uCounts;    // (nEdges, nCommas, nSegs, nMarks)

layout(std140) uniform FoldBlock {
  vec4 eNorm[32];  // Euclidean-unit (Nx, Ny, Pz) + starPlus1
  vec4 eInvM[32];  // (ar, ai, br, bi)
  vec4 eMeta[32];  // (invFlip, nextLast, lenH, eucToMink)
  vec4 eS[32];     // (ar, ai, br, bi)
};
`;

const GLSL_PSU = `
vec2 clampDisc(vec2 w) {
  float r2 = dot(w, w);
  if (r2 >= 0.999999) return w * (0.999999 * inversesqrt(r2));
  return w;
}

vec2 discToKlein(vec2 w) {
  return (2.0 * w) / (1.0 + dot(w, w));
}

vec2 kleinToDisc(vec2 k) {
  float r2 = dot(k, k);
  return k / (1.0 + sqrt(max(1e-12, 1.0 - r2)));
}

vec2 psuApply(vec4 g, float flip, vec2 w) {
  float u = w.x;
  float v = flip > 0.5 ? -w.y : w.y;
  float nr = g.x * u - g.y * v + g.z;
  float ni = g.x * v + g.y * u + g.w;
  float dr = g.z * u + g.w * v + g.x;
  float di = g.z * v - g.w * u - g.y;
  float d2 = max(1e-20, dr * dr + di * di);
  return vec2(nr * dr + ni * di, ni * dr - nr * di) / d2;
}

vec4 psuInv(vec4 g, float flip) {
  return flip > 0.5 ? vec4(g.x, g.y, -g.z, g.w) : vec4(g.x, -g.y, -g.z, -g.w);
}

vec4 psuMul(vec4 g1, float f1, vec4 g2, float f2, out float fout) {
  float s = f1 > 0.5 ? -1.0 : 1.0;
  float ar2 = g2.x, ai2 = s * g2.y, br2 = g2.z, bi2 = s * g2.w;
  vec4 r = vec4(
    (g1.x * ar2 - g1.y * ai2) + (g1.z * br2 + g1.w * bi2),
    (g1.x * ai2 + g1.y * ar2) + (g1.w * br2 - g1.z * bi2),
    (g1.x * br2 - g1.y * bi2) + (g1.z * ar2 + g1.w * ai2),
    (g1.x * bi2 + g1.y * br2) + (g1.w * ar2 - g1.z * ai2)
  );
  float n2 = max(1e-12, dot(r.xy, r.xy) - dot(r.zw, r.zw));
  fout = abs(f1 - f2);
  return r * inversesqrt(n2);
}

// The fold: a point outside D crosses the side of D by which the Klein segment from a point inside D (at first D's
// middle) to it leaves D first, and so on, until it is in D. qD, T, Tflip: the point and the map that took it there
// (in: where it starts). Returns whether it got into D within the steps.
// (this page: the same walk as it was inline in the main pass; the test for "inside" is made first, alone, and the
// segment's start in the Klein model is worked out only for a point that is still outside: the same numbers.)
bool foldInto(inout vec2 qD, inout vec4 T, inout float Tflip, int nEdges) {
  vec2 pD = uAtD;
  int lastEdge = -1;
  int zeroRun = 0;
  for (int step = 0; step < 56; step++) {
    vec2 qK = discToKlein(qD);
    float minSq = 1e9;
    for (int i = 0; i < nEdges; i++) {
      vec3 N = eNorm[i].xyz;
      minSq = min(minSq, N.x * qK.x + N.y * qK.y + N.z);
    }
    if (minSq >= -1e-6) return true;
    vec2 pK = discToKlein(pD);
    int bestEdge = -1;
    float bestT = 1e9;
    int fbEdge = -1;
    float fbT = 1e9;
    for (int i = 0; i < nEdges; i++) {
      vec3 N = eNorm[i].xyz;
      float sq = N.x * qK.x + N.y * qK.y + N.z;
      if (sq < -1e-7) {
        float sp = max(0.0, N.x * pK.x + N.y * pK.y + N.z);
        float t = sp / (sp - sq);
        if (i == lastEdge) {
          if (t < fbT) { fbT = t; fbEdge = i; }
        } else {
          if (t < bestT) { bestT = t; bestEdge = i; }
        }
      }
    }
    if (bestEdge < 0) {
      if (fbEdge < 0) return false;
      bestEdge = fbEdge;
      bestT = fbT;
    }
    if (bestT < 1e-6) {
      zeroRun++;
      if (zeroRun > 10) {
        pD = mix(pD, uAtD, 1e-4);
        zeroRun = 0;
        lastEdge = -1;
        continue;
      }
    } else {
      zeroRun = 0;
    }
    vec4 invM = eInvM[bestEdge];
    vec4 meta = eMeta[bestEdge];
    float invFlip = meta.x;
    qD = clampDisc(psuApply(invM, invFlip, qD));
    float nextFlip;
    T = psuMul(invM, invFlip, T, Tflip, nextFlip);
    Tflip = nextFlip;
    vec2 wK = mix(pK, qK, bestT);
    pD = clampDisc(psuApply(invM, invFlip, kleinToDisc(wK)));
    lastEdge = int(meta.y + 0.5);
  }
  return false;
}
`;

// this page (change 6): the start pass. One texel for each block of START_CELL x START_CELL pixels of the main pass:
// the fold of the block's middle (pulled in to 0.99 of the disc's radius), as T with Tflip in its sign (T and -T are
// the same map: T is stored with x > 0, or x = 0 and y > 0, and negated when it turns the plane over). Each pixel of
// the main pass starts its fold there instead of at the middle of the view, and so takes a step or none where it took
// up to 42. It ends in the same tile, by a map that is the same but for rounding.
const START_CELL = 8;
const START_FS = `#version 300 es
precision highp float;
precision highp int;
${GLSL_VIEW}
${GLSL_PSU}
uniform float uCell;      // the side of a block, in px of the main pass's target
layout(location = 0) out uvec4 outStart;

void main() {
  vec2 fc = (floor(gl_FragCoord.xy) + 0.5) * uCell;
  float xCss = fc.x * uInvPxScale.x;
  float yCss = uViewportH - fc.y * uInvPxScale.y;
  vec2 ws = vec2(xCss - uGeom.x, -(yCss - uGeom.y)) / uGeom.z;
  float rs = length(ws);
  if (rs > 0.99) ws *= 0.99 / rs;
#ifdef PGL_SALT
  if (uCounts.w == -PGL_SALT) { outStart = uvec4(0u); return; }      // never: measurements only (pglSalt)
#endif
  vec4 T = uInvView;
  float Tflip = uInvViewFlip;
  vec2 qD = clampDisc(psuApply(T, Tflip, ws));
  if (!foldInto(qD, T, Tflip, uCounts.x)) {
    T = uInvView;
    Tflip = uInvViewFlip;
  }
  if (T.x < 0.0 || (T.x == 0.0 && T.y < 0.0)) T = -T;
  if (Tflip > 0.5) T = -T;
  outStart = floatBitsToUint(T);
}`;

const MAIN_FS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;
precision highp usampler2D;
${GLSL_VIEW}
uniform vec4 uParams;     // (hScale, showEdges, dimMarksFlag, maxSegHalfW)
uniform vec4 uPick;       // (pickType, pickId, pickExtra, dimAlpha)
uniform vec3 uRimColor;   // fallback rim color when folding reaches max steps
uniform vec4 uMarkOpts;   // this page: (a plain mark's largest radius on the screen in px, 0 = no limit; 1 = no halo, no glow; -, -)
uniform vec2 uStart;      // this page: (1 = start the fold from uStartTex, 1 / its block's side in px)
uniform usampler2D uStartTex;
uniform vec4 uGrid;       // this page: D's grid in the Klein model (x0, y0, cells per unit in x, in y; z = 0: no grid)
uniform usampler2D uCommaGrid;

layout(std140) uniform CommaBlock {
  vec4 cM[128];     // (ar, ai, br, bi)
  vec4 cMeta[128];  // (flip, layer, rBox, inv2rBox)
  vec4 cBound[128]; // (-Cx, -Cy, +Cz, coshBoundRad)
  vec4 cReach[128]; // this page: (the comma's largest radius in its own disc + 1.5 texels, its tip x, y (for the checks), the tip's vertex or -1)
};

layout(std140) uniform SegBlock {
  vec4 sNorm[128]; // (Nx, Ny, Pz, grpId)
  vec4 sS[128];    // (ar, ai, br, bi)
  vec4 sCol[128];  // (r, g, b, alpha)
  vec4 sWd[128];   // (width, lenH, dashOn, dashOff)
  vec4 sMeta[128]; // (kind, grpIdx, scaleMode, tanhHalfLen)
};

layout(std140) uniform MarkBlock {
  vec4 mFrame[128]; // (ar, ai, br, bi) local PSU(1,1) frame: pg -> 0, ug -> +x
  vec4 mMeta[128];  // (order, isCone, clsId, isAlso)
  vec4 mBound[128]; // (-Mx, -My, +Mz, markScale)
};

uniform sampler2DArray uCommaTex; // 256 x 256 x N RGBA8
uniform sampler2DArray uFineTex;  // this page (change 12): the fine field, 256 x 256 x N, RG16F (or RG8: R over a narrow band); G: near the tip
uniform vec2 uFineDec;            // this page: from the value stored there to the distance in uv, (scale, offset)
uniform highp sampler2D uPolyAll; // this page: each comma's outline, a row each (POLY_W: its edges, then its vertices)

out vec4 fragColor;

const vec3 C_FRONT = vec3(${FRONT[0].toFixed(5)}, ${FRONT[1].toFixed(5)}, ${FRONT[2].toFixed(5)});
const vec3 C_INK   = vec3(${FRONT_INK[0].toFixed(5)}, ${FRONT_INK[1].toFixed(5)}, ${FRONT_INK[2].toFixed(5)});
const vec3 C_DARK  = vec3(${DARK[0].toFixed(5)}, ${DARK[1].toFixed(5)}, ${DARK[2].toFixed(5)});
const vec3 C_RED   = vec3(${RED[0].toFixed(5)}, ${RED[1].toFixed(5)}, ${RED[2].toFixed(5)});
const vec3 C_BLUE  = vec3(${BLUE[0].toFixed(5)}, ${BLUE[1].toFixed(5)}, ${BLUE[2].toFixed(5)});
const float PI = 3.141592653589793;
${GLSL_PSU}
float segDistHyp(vec2 q, vec4 S, float lenH) {
  vec2 u = psuApply(S, 0.0, q);
  float r2 = dot(u, u);
  float oneMinusR2 = max(1e-6, 1.0 - r2);
  float uxK = 2.0 * u.x / (1.0 + r2);
  if (uxK <= 0.0) {
    return 2.0 * atanh(min(0.99999, length(u)));
  }
  float tb = tanh(0.5 * lenH);
  if ((1.0 + tb * tb) * u.x >= tb * (1.0 + r2)) {
    vec2 db = u - vec2(tb, 0.0);
    vec2 den = vec2(1.0 - tb * u.x, -tb * u.y);
    float arg = min(0.99999, sqrt(dot(db, db) / max(1e-12, dot(den, den))));
    return 2.0 * atanh(arg);
  }
  return asinh(2.0 * abs(u.y) / oneMinusR2);
}

float segDistAndSymH(vec2 q, vec4 S, float lenH, float tb, out float sSym) {
  vec2 u = psuApply(S, 0.0, q);
  float r2 = dot(u, u);
  if (u.x <= 0.0) {
    sSym = 0.5 * lenH;
    return 2.0 * atanh(min(0.99999, length(u)));
  }
  if ((1.0 + tb * tb) * u.x >= tb * (1.0 + r2)) {
    sSym = 0.5 * lenH;
    vec2 db = u - vec2(tb, 0.0);
    vec2 den = vec2(1.0 - tb * u.x, -tb * u.y);
    float arg = min(0.99999, sqrt(dot(db, db) / max(1e-12, dot(den, den))));
    return 2.0 * atanh(arg);
  }
  float yy = u.y * u.y;
  float num = (1.0 + u.x) * (1.0 + u.x) + yy;
  float den = max(1e-12, (1.0 - u.x) * (1.0 - u.x) + yy);
  float sH = 0.5 * log(num / den);
  sSym = abs(sH - 0.5 * lenH);
  return asinh(2.0 * abs(u.y) / max(1e-6, 1.0 - r2));
}

float lineCov(float distCss, float halfW, float dpr) {
  float hp = 0.5 / dpr;
  return clamp((min(halfW, distCss + hp) - max(-halfW, distCss - hp)) * dpr, 0.0, 1.0);
}

float bucket3(float sPx, float v0, float v1, float v2) {
  float t1 = smoothstep(5.5, 8.5, sPx);
  float t2 = smoothstep(18.0, 22.0, sPx);
  return mix(v2, mix(v1, v0, t2), t1);
}

float vesicaSDF(vec2 p, float r) {
  float a = 1.25 * r;
  float h = 0.475 * r;
  vec2 q = abs(p);
  float yc = (a * a - h * h) / (2.0 * h);
  float rc = h + yc;
  if (q.x * yc > a * (q.y + yc)) {
    return length(q - vec2(a, 0.0));
  }
  return length(q + vec2(0.0, yc)) - rc;
}

// this page (change 12): the signed distance from p to comma L's outline near its tip (vertex tip), worked out over the
// edges from tip - TIP_K to tip + TIP_K + 1, inside or out told as the bake tells it (the nearest part: the side of an
// edge, or a vertex's convexity, read after the loop). Each step reads its edge whole (one texel).
float tipSd(int L, int tip, vec2 p) {
  float nw = texelFetch(uPolyAll, ivec2(${MAX_POLY_VERTS}, L), 0).y;      // the vertex count, negative if the outline runs clockwise
  int n = int(abs(nw) + 0.5);
  float orient = nw < 0.0 ? -1.0 : 1.0;
  float dBest = 1e20, side = 1.0;
  int vBest = -1;
  int j0 = tip - ${TIP_K};
  if (j0 < 0) j0 += n;
  for (int k = 0; k < ${2 * TIP_K + 2}; k++) {
    int j = j0 + k;
    if (j >= n) j -= n;
    vec4 s = texelFetch(uPolyAll, ivec2(j, L), 0);
    vec2 e = s.zw - s.xy, w = p - s.xy;
    float ee = max(1e-18, dot(e, e));
    float t = clamp(dot(w, e) / ee, 0.0, 1.0);
    vec2 df = w - e * t;
    float dd = dot(df, df);
    if (t < 1.0 && dd < dBest) {
      dBest = dd;
      side = orient * (w.x * e.y - w.y * e.x);
      vBest = t > 0.0 ? -1 : j;
    }
  }
  if (vBest >= 0) side = texelFetch(uPolyAll, ivec2(${MAX_POLY_VERTS} + (vBest + n - 1) % n, L), 0).x;
  return (side > 0.0 ? 1.0 : -1.0) * sqrt(dBest);
}

#ifdef DEBUG_ERR
// for measurements only: the signed distance from p to comma L's outline, worked out at p itself from all its vertices,
// inside or out told as the bake tells it (the nearest part: an edge's side, a vertex's convexity; the turn from the area)
float exactSd(int L, vec2 p) {
  int n = int(abs(texelFetch(uPolyAll, ivec2(${MAX_POLY_VERTS}, L), 0).y) + 0.5);
  float a2 = 0.0;
  for (int i = 0; i < ${MAX_POLY_VERTS}; i++) {
    if (i >= n) break;
    vec4 s = texelFetch(uPolyAll, ivec2(i, L), 0);
    a2 += s.x * s.w - s.z * s.y;
  }
  float orient = a2 >= 0.0 ? 1.0 : -1.0;
  float d2 = 1e20, dBest = 1e20, side = 1.0;
  for (int i = 0; i < ${MAX_POLY_VERTS}; i++) {
    if (i >= n) break;
    vec4 s = texelFetch(uPolyAll, ivec2(i, L), 0);
    vec2 pp = texelFetch(uPolyAll, ivec2((i + n - 1) % n, L), 0).xy;
    vec2 pr = s.xy, cur = s.zw;
    vec2 e = cur - pr, w = p - pr, ei = pr - pp;
    float ee = max(1e-18, dot(e, e));
    float t = clamp(dot(w, e) / ee, 0.0, 1.0);
    vec2 df = w - e * t;
    float dd = dot(df, df);
    d2 = min(d2, dd);
    if (t < 1.0 && dd < dBest) {
      dBest = dd;
      side = t > 0.0 ? orient * (w.x * e.y - w.y * e.x) : ((ei.x * e.y - ei.y * e.x) * orient >= 0.0 ? 1.0 : -1.0);
    }
  }
  return (side > 0.0 ? 1.0 : -1.0) * sqrt(d2);
}
#endif

float regularPolySDF(vec2 p, int m, float rr) {
  float an = PI / float(m);
  float ang = atan(p.y, p.x);
  float bn = mod(ang, 2.0 * an) - an;
  vec2 q = length(p) * vec2(cos(bn), abs(sin(bn)));
  vec2 d = vec2(q.x - rr * cos(an), max(0.0, q.y - rr * sin(an)));
  return d.x < 0.0 ? d.x : length(d);
}

void main() {
  float cx = uGeom.x, cy = uGeom.y, R = uGeom.z, dpr = uGeom.w;
  float xCss = gl_FragCoord.x * uInvPxScale.x;
  float yCss = uViewportH - gl_FragCoord.y * uInvPxScale.y;
  vec2 ws = vec2(xCss - cx, -(yCss - cy)) / R;
  float r2s = dot(ws, ws);
  float rs = sqrt(r2s);
  float rimDist = (rs - 1.0) * R;
  if (rimDist > 2.5) {
    fragColor = vec4(0.0);
    return;
  }
#ifdef PGL_SALT
  if (uCounts.w == -PGL_SALT) { fragColor = vec4(1.0, 0.0, 1.0, 1.0); return; }      // never: measurements only (pglSalt)
#endif

  vec2 wClamped = r2s >= 0.9990 ? ws * (0.999499 / rs) : ws;
  float oneMinusWs2 = max(1e-5, 1.0 - dot(wClamped, wClamped));
  float pxPerHyp = 0.5 * R * oneMinusWs2;
  float hScale = uParams.x;
  float sPx = hScale * pxPerHyp;

  vec4 T = uInvView;
  float Tflip = uInvViewFlip;
  vec2 qD = vec2(0.0);
  int nEdges = uCounts.x;
  bool converged = false;

#ifdef SKIP_FOLD
  converged = true;
  qD = clampDisc(psuApply(T, Tflip, wClamped));
#else
  if (rs < 0.996) {
    if (uStart.x > 0.5) {
      // this page: start from the fold of the middle of this pixel's block (the start pass)
      vec4 s = uintBitsToFloat(texelFetch(uStartTex, ivec2(gl_FragCoord.xy * uStart.y), 0));
      bool sf = s.x < 0.0 || (s.x == 0.0 && s.y < 0.0);
      T = sf ? -s : s;
      Tflip = sf ? 1.0 : 0.0;
    }
    qD = clampDisc(psuApply(T, Tflip, wClamped));
    converged = foldInto(qD, T, Tflip, nEdges);
  }
#endif
  // this page: where the middle of the view went (for the marks), taken here so that T need not be kept to the end
  vec2 oD = clampDisc(psuApply(T, Tflip, vec2(0.0)));

  vec3 col = C_FRONT;
  if (!converged) {
    col = uRimColor;
  } else {
    float q2 = dot(qD, qD);
    float inv1m = 1.0 / max(1e-6, 1.0 - q2);
    vec3 Q = vec3(2.0 * qD.x * inv1m, 2.0 * qD.y * inv1m, (1.0 + q2) * inv1m);

    float pickType = uPick.x;
    float pickId = uPick.y;
    float pickExtra = uPick.z;
    float dimA = uPick.w;

#ifndef SKIP_COMMAS
    // ---- 1. Smooth Commas (1-dot Minkowski cull + coherent SDF/mip branch)
    // this page (change 7): only the commas whose cull reaches this pixel's cell of D, from the grid (uCommaGrid: a
    // count in the low byte, then up to ${GRID_MAX} indices a byte each; 255: every comma). The coverage is the largest of
    // the commas', so leaving out the ones the cull would have refused changes nothing.
    int nCommas = uCounts.y;
    float commaCov = 0.0;
    uvec4 cl = uvec4(255u, 0u, 0u, 0u);
    if (uGrid.z > 0.0) {
      vec2 qK = discToKlein(qD);
      ivec2 gc = clamp(ivec2(floor((qK - uGrid.xy) * uGrid.zw)), ivec2(0), ivec2(${GRID_N - 1}));
      cl = texelFetch(uCommaGrid, gc, 0);
    }
    int cn = int(cl.x & 255u);
    bool every = cn == 255;
    int nIter = every ? nCommas : cn;
    // this page (change 9): a comma lights a pixel only within its polygon (radius r in its own disc) widened by what
    // the SDF's and the mipmaps' filtering can spread: under 4.3 device px (1 px is (1 - |qc|^2) cpx1 of the comma's
    // disc) and 1.5 texels; with 5 px, a comma for which |qc| >= r + 1.5 texels + 5 px is skipped before its frame is
    // worked out (|qc|^2 = (c - 1) / (c + 1), c the cull's dot). It would have added nothing.
    float cpx5 = 5.0 / (oneMinusWs2 * R * dpr);
#if defined(DEBUG_FIELD) || defined(DEBUG_ERR)
    vec4 dbgOut = vec4(0.0);
    bool dbgHit = false;
    float dbgBest = 1e9;
#endif
    for (int k = 0; k < nIter; k++) {
      int i = k;
      if (!every) {
        int b = k + 1;
        uint w = b < 4 ? cl.x : (b < 8 ? cl.y : (b < 12 ? cl.z : cl.w));
        i = int((w >> (8u * uint(b & 3))) & 255u);
      }
      vec4 bnd = cBound[i];
      float cc = dot(Q, bnd.xyz);
      if (cc > bnd.w) continue;
      vec4 rch = cReach[i];      // this page (change 12): read whole, once (its tip's vertex is in w)
#ifndef NO_PRETEST
      float s2 = (cc - 1.0) / (cc + 1.0);
      float reach = rch.x + cpx5 * (1.0 - s2);
      if (s2 >= reach * reach) continue;
#endif
      vec4 cMetaV = cMeta[i];
      vec2 qc = psuApply(cM[i], cMetaV.x, qD);
      float rBox = cMetaV.z;
      if (abs(qc.x) > rBox || abs(qc.y) > rBox) continue;
      float inv2rBox = cMetaV.w;
      vec2 uv = 0.5 + qc * inv2rBox;
      float duv = ((1.0 - dot(qc, qc)) / oneMinusWs2) * inv2rBox / (R * dpr);
      float layer = cMetaV.y;
      float tpp = duv * ${COMMA_TEX_SIZE}.0;
      float cov;
      // this page (change 12): the distance comes from the fine field; it came from the atlas's R, 8 bits over
      // +-0.22 rBox (a level was 0.22 of a texel, 1 to 1.8 device px on a large comma of this page's disc)
      if (tpp <= 0.75) {
#ifdef OLD_FIELD
        float sdPx = (textureLod(uCommaTex, vec3(uv, layer), 0.0).r - 0.5) * 0.22 / max(duv, 1e-6);      // measurements: as before
#else
        vec2 fv = textureLod(uFineTex, vec3(uv, layer), 0.0).rg;
        float sdPx = (fv.x * uFineDec.x + uFineDec.y) / max(duv, 1e-6);
#ifndef NO_TIP
        // near the tail's tip (the field's G, baked: 1 within TIP_TEXELS of it), from the outline itself (NO_TIP, for
        // measurements: not), where the field puts the pixel within 0.6 of a texel and the smoothing of the edge (the
        // field's error there is under half a texel: 2 px at the tip, 1.1 two texels from it, 0.46 at five, 0.15 at
        // seven, 0.07 at eight, on o*632 at rest, 4.4 px a texel). Here, in the loop: worked out after it, once, it cost
        // the UHD 630 6 to 9% of a frame (tools/gl-field-time.mjs).
        if (fv.y > 0.0 && abs(sdPx) * tpp < 0.6 + 0.65 * tpp) sdPx = tipSd(int(layer + 0.5), int(rch.w + 0.5), qc) * inv2rBox / max(duv, 1e-6);
#endif
#endif
        cov = smoothstep(0.65, -0.65, sdPx);
#ifdef DEBUG_FIELD
        // the old field at this pixel, as the card's filter gives it and as bilinear filtering gives it
        // (R: hw's part of a level, +0.5; G: hw; B: the exact bilinear's part of a level, +0.5; A: the exact bilinear)
        if (!dbgHit) {
          float hw = textureLod(uCommaTex, vec3(uv, layer), 0.0).r;
          vec2 tq = uv * ${COMMA_TEX_SIZE}.0 - 0.5;
          vec2 f0 = floor(tq), fr = tq - f0;
          ivec2 a0 = clamp(ivec2(f0), ivec2(0), ivec2(${COMMA_TEX_SIZE - 1})), a1 = clamp(ivec2(f0) + 1, ivec2(0), ivec2(${COMMA_TEX_SIZE - 1}));
          int Li = int(layer + 0.5);
          float v00 = texelFetch(uCommaTex, ivec3(a0.x, a0.y, Li), 0).r, v10 = texelFetch(uCommaTex, ivec3(a1.x, a0.y, Li), 0).r;
          float v01 = texelFetch(uCommaTex, ivec3(a0.x, a1.y, Li), 0).r, v11 = texelFetch(uCommaTex, ivec3(a1.x, a1.y, Li), 0).r;
          float man = mix(mix(v00, v10, fr.x), mix(v01, v11, fr.x), fr.y);
          dbgOut = vec4(fract(hw * 255.0 + 0.5), hw, fract(man * 255.0 + 0.5), man);
          dbgHit = true;
        }
#endif
#ifdef DEBUG_ERR
        // the distance in device px from the old field (as the card filters it), from the fine field, and exactly from
        // the outline (each 0.5 + d / 8: 1/32 px a level, +-4 px)
        float sdEx = exactSd(int(layer + 0.5), qc) * inv2rBox / max(duv, 1e-6);
        if (abs(sdEx) < dbgBest) {
          float sdOld = (textureLod(uCommaTex, vec3(uv, layer), 0.0).r - 0.5) * 0.22 / max(duv, 1e-6);
          dbgOut = vec4(0.5 + sdOld / 8.0, 0.5 + sdPx / 8.0, 0.5 + sdEx / 8.0, 1.0);      // (alpha 1: the canvas is premultiplied)
          dbgBest = abs(sdEx);
          dbgHit = true;
        }
#endif
      } else if (tpp >= 2.2) {
        cov = textureGrad(uCommaTex, vec3(uv, layer), vec2(duv, 0.0), vec2(0.0, duv)).g;
      } else {
        float covMip = textureGrad(uCommaTex, vec3(uv, layer), vec2(duv, 0.0), vec2(0.0, duv)).g;
#ifdef OLD_FIELD
        float sdPx = (textureLod(uCommaTex, vec3(uv, layer), 0.0).r - 0.5) * 0.22 / max(duv, 1e-6);
#else
        float sdPx = (textureLod(uFineTex, vec3(uv, layer), 0.0).r * uFineDec.x + uFineDec.y) / max(duv, 1e-6);
#endif
        float covSdf = smoothstep(0.65, -0.65, sdPx);
        cov = mix(covSdf, covMip, smoothstep(0.75, 2.2, tpp));
      }
      commaCov = max(commaCov, cov);
    }
    col = mix(col, C_INK, commaCov);
#if defined(DEBUG_FIELD) || defined(DEBUG_ERR)
    fragColor = dbgHit ? dbgOut : vec4(0.0);      // for measurements only: nothing else is drawn
    return;
#endif
#endif

#ifndef SKIP_EDGES
    // ---- 2. Tile Edges & Mirrors (1-dot Minkowski cull)
    bool showEdges = uParams.y > 0.5;
    float edgeFade = showEdges ? smoothstep(1.5, 2.5, sPx) : 0.0;
    float edgeW = bucket3(sPx, 0.9, 0.7, 0.5);
    float edgeA = bucket3(sPx, 0.20, 0.16, 0.12) * edgeFade;
    float mirWBase = bucket3(sPx, 2.1, 1.4, 0.8);

    float minEdgeD = 1e9;
    float minMirNormD = 1e9;
    float minMirDimD = 1e9;
    float minMirPickD = 1e9;

    float maxEdgeW = (pickType > 0.5 && pickType < 1.5) ? 1.8 * mirWBase : 0.5 * mirWBase;
    float maxEdgeSinh = sinh(min(4.0, (max(0.5 * edgeW, maxEdgeW) + 1.5) / pxPerHyp)) * 1.05 + 2e-3;

    for (int i = 0; i < nEdges; i++) {
      vec4 en = eNorm[i];
      float starIdx = en.w - 1.0;
      if (edgeFade <= 0.0 && starIdx < -0.5) continue;
      if (abs(dot(Q, en.xyz)) * eMeta[i].w > maxEdgeSinh) continue;
      float dCss = segDistHyp(qD, eS[i], eMeta[i].z) * pxPerHyp;
      if (edgeFade > 0.0) minEdgeD = min(minEdgeD, dCss);
      if (starIdx >= -0.5) {
        bool isOn = (pickType > 0.5 && pickType < 1.5 && abs(starIdx - pickId) < 0.25);
        bool isNear = (pickType > 3.5 && pickExtra > -0.5 && abs(starIdx - pickExtra) < 0.25);
        if (isOn) minMirPickD = min(minMirPickD, dCss);
        else if (isNear || pickType < 0.5) minMirNormD = min(minMirNormD, dCss);
        else minMirDimD = min(minMirDimD, dCss);
      }
    }
    if (edgeFade > 0.0 && minEdgeD < 0.5 * edgeW + 1.0) {
      col = mix(col, C_DARK, lineCov(minEdgeD, 0.5 * edgeW, dpr) * edgeA);
    }
    if (pickType > 0.5 && pickType < 1.5 && minMirPickD < 1.8 * mirWBase + 1.5) {
      col = mix(col, C_RED, lineCov(minMirPickD, 1.8 * mirWBase, dpr) * 0.25);
    }
    if (minMirDimD < 0.5 * mirWBase + 1.0) {
      col = mix(col, C_RED, lineCov(minMirDimD, 0.5 * mirWBase, dpr) * dimA);
    }
    if (minMirNormD < 0.5 * mirWBase + 1.0) {
      col = mix(col, C_RED, lineCov(minMirNormD, 0.5 * mirWBase, dpr));
    }
    if (pickType > 0.5 && pickType < 1.5 && minMirPickD < 0.925 * mirWBase + 1.0) {
      col = mix(col, C_RED, lineCov(minMirPickD, 0.925 * mirWBase, dpr));
    }
#endif

#ifndef SKIP_SEGS
    // ---- 3. Repeating Segments (1-dot Minkowski cull + rigid intrinsic hyperbolic dashing)
    int nSegs = uCounts.z;
    float maxSegHalfW = uParams.w;
    float maxSegSinh = sinh(min(4.0, (maxSegHalfW + 1.5) / pxPerHyp)) * 1.05 + 2e-3;
    float scaleM0 = bucket3(sPx, 2.1, 1.4, 0.8) / 2.1;
    float scaleM1 = bucket3(sPx, 1.0, 0.7, 0.4);
    float invRef = 2.0 / R;

#ifndef NO_HALO
    if (uMarkOpts.y < 0.5 && pickType > 1.5 && pickType < 3.5 && nSegs > 0) {      // this page: no glow either
      float glowMaxSinh = sinh(min(4.0, (maxSegHalfW * 3.8 + 1.5) / pxPerHyp)) * 1.05 + 2e-3;
      float glowCov = 0.0;
      vec3 glowCol = vec3(0.0);
      float glowAlpha = 0.0;
      for (int i = 0; i < nSegs; i++) {
        vec4 sn = sNorm[i];
        if (abs(dot(Q, sn.xyz)) > glowMaxSinh) continue;
        vec4 sMetaV = sMeta[i];
        float kind = sMetaV.x;
        float grpIdx = sMetaV.y;
        bool isOn = (pickType < 2.5 && kind < 0.5 && abs(grpIdx - pickId) < 0.25) ||
                    (pickType > 2.5 && kind > 1.5);
        if (!isOn) continue;
        vec4 wd = sWd[i];
        float dCss = segDistHyp(qD, sS[i], wd.y) * pxPerHyp;
        float scaleF = sMetaV.z < 0.5 ? scaleM0 : scaleM1;
        float halfGW = kind < 0.5 ? 1.8 * 2.1 * scaleF : 1.6 * wd.x * scaleF;
        if (dCss < halfGW + 1.5) {
          float cov = lineCov(dCss, halfGW, dpr);
          vec3 gCol = kind < 0.5 ? C_RED : sCol[i].rgb;
          float gA = kind < 0.5 ? 0.24 : 0.26;
          if (cov > glowCov) { glowCov = cov; glowCol = gCol; glowAlpha = gA; }
        }
      }
      if (glowCov > 0.0) col = mix(col, glowCol, glowCov * glowAlpha);
    }
#endif

    float curGroup = -1.0;
    float grpCov = 0.0;
    vec3 grpCol = vec3(0.0);
    float grpAlpha = 0.0;

    for (int i = 0; i < nSegs; i++) {
      vec4 sn = sNorm[i];
      if (abs(dot(Q, sn.xyz)) > maxSegSinh) continue;

      vec4 wd = sWd[i];
      vec4 sMetaV = sMeta[i];
      float grpId = sn.w;
      float kind = sMetaV.x;
      float grpIdx = sMetaV.y;
      float scaleF = sMetaV.z < 0.5 ? scaleM0 : scaleM1;
      bool isOn = (pickType > 1.5 && pickType < 2.5 && kind < 0.5 && abs(grpIdx - pickId) < 0.25) ||
                  (pickType > 2.5 && pickType < 3.5 && kind > 1.5);
      float halfW = 0.5 * wd.x * (isOn ? (kind < 0.5 ? 1.85 : 1.8) : 1.0) * scaleF;

      float sSym;
      float dCss = segDistAndSymH(qD, sS[i], wd.y, sMetaV.w, sSym) * pxPerHyp;
      if (dCss >= halfW + 1.5) continue;

      if (curGroup > -0.5 && abs(grpId - curGroup) > 0.25) {
        if (grpCov > 0.0) col = mix(col, grpCol, grpCov * grpAlpha);
        grpCov = 0.0;
      }

      vec4 ca = sCol[i];
      float alpha = isOn ? 1.0 : ca.a * (kind < 0.5 ? (pickType > 0.5 ? dimA : 1.0) : (pickType > 0.5 ? 0.38 : 1.0));
      float cov = lineCov(dCss, halfW, dpr);
      if (wd.z > 0.0 && wd.w > 0.0) {
        float dOnH = wd.z * invRef;
        float dOffH = wd.w * invRef;
        float perH = dOnH + dOffH;
        float perPx = perH * pxPerHyp;
        float dBlend = smoothstep(2.2, 4.8, perPx);
        alpha *= mix(0.78, 1.0, dBlend);
        if (dBlend > 0.01) {
          float phH = mod(sSym + 0.5 * dOnH, perH);
          float sdAlongH = phH <= dOnH ? -min(phH, dOnH - phH) : min(phH - dOnH, perH - phH);
          float aa = 0.6 / dpr;
          float dashCov = 1.0 - smoothstep(-aa, aa, sdAlongH * pxPerHyp);
          cov *= mix(1.0, dashCov, dBlend);
        }
      }
      if (cov > grpCov) {
        grpCov = cov;
        grpCol = ca.rgb;
        grpAlpha = alpha;
      }
      curGroup = grpId;
    }
    if (curGroup > -0.5 && grpCov > 0.0) {
      col = mix(col, grpCol, grpCov * grpAlpha);
    }
#endif

#ifndef SKIP_MARKS
    // ---- 4. Marked Vertices (1-dot Minkowski cull + exact intrinsic conformal frame)
    int nMarks = uCounts.w;
    bool dimMarks = uParams.z > 0.5;
    if (nMarks > 0) {
      float msTop = mBound[0].w;
      float rHypMax = 1.25 * 0.125 * msTop;
      // this page: T has gathered the whole fold, so T(0) is where the middle of the view went. In a mark's own frame
      // it is as far from that mark as the mark is from the middle of the screen: that gives the px to a unit of
      // length at the mark's middle, exactly, and with it a limit on the mark's size in px.
      float markCap = uMarkOpts.x;

#ifndef NO_HALO
      if (uMarkOpts.y < 0.5 && pickType > 3.5 && 1.85 * 0.125 * msTop * pxPerHyp >= 0.65) {
        float haloMaxCosh = cosh(min(5.0, (1.85 * 0.125 * msTop + 3.0 / pxPerHyp) * 1.12 + 0.01));
        float haloFillCov = 0.0;
        float haloRingCov = 0.0;
        vec3 haloCol = C_BLUE;
        for (int i = 0; i < nMarks; i++) {
          vec4 mb = mBound[i];
          if (dot(Q, mb.xyz) > haloMaxCosh) continue;
          vec4 mMetaV = mMeta[i];
          if (abs(mMetaV.z - pickId) > 0.25) continue;
          float rHyp = 0.125 * mb.w;
          if (markCap > 0.0) {
            vec2 om = psuApply(mFrame[i], 0.0, oD);
            rHyp = min(rHyp, 1.5625 * markCap / (0.5 * R * max(1e-6, 1.0 - dot(om, om))));
          }
          vec2 qm = psuApply(mFrame[i], 0.0, qD);
          float pxPerLocal = R * oneMinusWs2 / max(1e-6, 1.0 - dot(qm, qm));
          float rPx = tanh(0.5 * rHyp) * pxPerLocal;
          if (rPx < 0.7) continue;
          float hrDisc = tanh(0.5 * 1.85 * rHyp);
          float dPx = (length(qm) - hrDisc) * pxPerLocal;
          if (dPx > 2.5) continue;
          float vis = smoothstep(0.7, 2.6, rPx);
          haloCol = mMetaV.y > 0.5 ? C_BLUE : C_RED;
          float fCov = clamp((0.5 / dpr - dPx) * dpr, 0.0, 1.0) * vis;
          float rCov = lineCov(abs(dPx), 0.8, dpr) * vis;
          haloFillCov = max(haloFillCov, fCov);
          haloRingCov = max(haloRingCov, rCov);
        }
        if (haloFillCov > 0.0) col = mix(col, haloCol, haloFillCov * 0.22);
        if (haloRingCov > 0.0) col = mix(col, haloCol, haloRingCov * 0.78);
      }
#endif

      if (rHypMax * pxPerHyp >= 0.35) {
        float markMaxCosh = cosh(min(5.0, (rHypMax + 3.0 / pxPerHyp) * 1.12 + 0.01));
        // this page (change 9): a mark too small to draw (rPx < 0.40 below) is known before its frame is worked out:
        // 1 - |qm|^2 = 2 / (1 + cosh d) for a point at distance d from the mark's middle (cosh d is the cull's dot), and
        // the same for oD (oH, on the hyperboloid). Left out a little early (by 1%), the rest as it was.
        float oDen = max(1e-6, 1.0 - dot(oD, oD));
        vec3 oH = vec3(2.0 * oD, 1.0 + dot(oD, oD)) / oDen;
        for (int i = 0; i < nMarks; i++) {
          vec4 mb = mBound[i];
          float cq = dot(Q, mb.xyz);
          if (cq > markMaxCosh) continue;
          vec4 mMetaV = mMeta[i];
          int order = int(mMetaV.x + 0.5);
          bool isCone = mMetaV.y > 0.5;
          bool picked = (pickType > 3.5 && abs(mMetaV.z - pickId) < 0.25);
          bool on = picked || (pickType < 0.5 && mMetaV.w > 0.5);
          float rK = picked ? 0.125 : (on ? 0.115 : 0.080);
          float rHyp = rK * mb.w;
#ifndef NO_PRETEST
          float rEst = markCap > 0.0 ? min(rHyp, (rK / 0.080) * markCap * (1.0 + dot(oH, mb.xyz)) / R) : rHyp;
          float pxLoc = R * oneMinusWs2 * (1.0 + cq) * 0.5;      // px to a unit of the mark's disc, here
          if (tanh(0.5 * rEst) * pxLoc < 0.396) continue;
          // nor does a mark add anything to a pixel farther from its shape (inside 1.25 x its radius, in its disc)
          // than half its widest stroke (1 px) and the smoothing (0.5 / dpr), with 0.25 px to spare (|qm| = tanh(d/2))
          float qmLen = sqrt(max(0.0, (cq - 1.0) / (cq + 1.0)));
          if ((qmLen - 1.25 * tanh(0.5005 * rEst)) * pxLoc >= 1.25 + 0.5 / dpr) continue;
#endif
          if (markCap > 0.0) {
            vec2 om = psuApply(mFrame[i], 0.0, oD);
            rHyp = min(rHyp, (rK / 0.080) * markCap / (0.5 * R * max(1e-6, 1.0 - dot(om, om))));
          }
          vec2 qm = psuApply(mFrame[i], 0.0, qD);
          float qm2 = dot(qm, qm);
          float rhoD = tanh(0.5 * rHyp);
          float mult = (order == 2 || order == 3) ? 1.25 : 1.08;
          float pxPerLocal = R * oneMinusWs2 / max(1e-6, 1.0 - qm2);
          float rPx = rhoD * pxPerLocal;
          if (rPx < 0.40) continue;
          float sdDisc = order == 2
            ? vesicaSDF(qm, rhoD)
            : regularPolySDF(qm, order, rhoD * mult);
          float sdPx = sdDisc * pxPerLocal;

          bool hasAnySel = (pickType > 0.5) || (uPick.w < 0.99);
          bool full = on || !hasAnySel || (pickType < 0.5 && !dimMarks);
          float fillVis = smoothstep(0.40, 2.8, rPx);
          float strokeVis = smoothstep(1.2, 3.0, rPx);
          float fAlpha = (full ? 1.0 : dimA) * fillVis;
          float baseSw = picked ? 2.0 : (on ? 1.6 : 1.0);
          float sWidth = min(baseSw, max(0.25, 0.24 * rPx));
          float sAlpha = (full ? 0.95 : 0.5) * strokeVis;
          float hp = 0.5 / dpr;
          float fillCov = clamp((hp - sdPx) * dpr, 0.0, 1.0);
          float strokeCov = lineCov(abs(sdPx), 0.5 * sWidth, dpr);
          vec3 mCol = isCone ? C_BLUE : C_RED;
          col = mix(col, mCol, fillCov * fAlpha);
          if (sAlpha > 0.005) col = mix(col, vec3(1.0), strokeCov * sAlpha);
        }
      }
    }
#endif

    if (rs > 0.992) {
      col = mix(col, uRimColor, smoothstep(0.992, 0.996, rs));
    }
  }

#if defined(DEBUG_FIELD) || defined(DEBUG_ERR)
  fragColor = vec4(0.0);      // for measurements only: a pixel that got here (the rim, not folded) has nothing to say
  return;
#endif
  // ---- 5. Crisp disc clip & 1.2 px rim border
  float hp = 0.5 / dpr;
  float discAlpha = clamp((hp - rimDist) * dpr, 0.0, 1.0);
  float rimStroke = lineCov(abs(rimDist), 0.6, dpr) * 0.55;
  float outA = rimStroke + discAlpha * (1.0 - rimStroke);
  vec3 outRgb = C_DARK * rimStroke + col * (discAlpha * (1.0 - rimStroke));
  fragColor = vec4(outRgb, outA);
}`;

const toDisc = (p) => [p[0] / (1 + p[2]), p[1] / (1 + p[2])];
const discToH = (w) => {
  const r2 = w[0] * w[0] + w[1] * w[1];
  const inv = 1 / Math.max(1e-12, 1 - r2);
  return [2 * w[0] * inv, 2 * w[1] * inv, (1 + r2) * inv];
};
const discToKlein = (w) => {
  const s = 2 / (1 + w[0] * w[0] + w[1] * w[1]);
  return [w[0] * s, w[1] * s];
};

function pushDirDisc(g, p0, dir0) {
  const u = p0[0], v = g[4] ? -p0[1] : p0[1];
  const dr = g[2] * u + g[3] * v + g[0];
  const di = g[2] * v - g[3] * u - g[1];
  const sx = dir0[0], sy = g[4] ? -dir0[1] : dir0[1];
  const d2r = dr * dr - di * di, d2i = 2 * dr * di;
  const wx = sx * d2r + sy * d2i, wy = sy * d2r - sx * d2i;
  const l = Math.hypot(wx, wy) || 1;
  return [wx / l, wy / l];
}

/** Local PSU(1,1) frame sending disc point pg to 0 and tangent direction ug to (+1, 0). */
export function markLocalFrame(pg, ug) {
  const px = pg[0], py = pg[1];
  const l = Math.hypot(ug[0], ug[1]) || 1;
  const th = -0.5 * Math.atan2(ug[1] / l, ug[0] / l);
  const ca = Math.cos(th), sa = Math.sin(th);
  const g = 1 / Math.sqrt(Math.max(1e-12, 1 - (px * px + py * py)));
  return [
    g * ca,
    g * sa,
    -g * (ca * px - sa * py),
    -g * (sa * px + ca * py),
    false,
  ];
}

function buildKleinNorms(D) {
  if (D._minkNorms) return D._minkNorms;
  const norms = [];
  for (let i = 0; i < D.n; i++) {
    const a = D.verts[i], b = D.verts[(i + 1) % D.n];
    // Store Euclidean-unit inward normal (Nx, Ny, Pz) for zero-sqrt folding + eucToMink factor for exact sinh distance
    const N = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const el = Math.hypot(N[0], N[1], N[2]) || 1;
    const ml = Math.sqrt(Math.max(1e-18, N[0] * N[0] + N[1] * N[1] - N[2] * N[2]));
    const u = [N[0] / el, N[1] / el, N[2] / el, el / ml];
    if (u[0] * D.at[0] + u[1] * D.at[1] + u[2] * D.at[2] < 0) {
      u[0] = -u[0]; u[1] = -u[1]; u[2] = -u[2];
    }
    norms.push(u);
  }
  D._minkNorms = norms;
  return norms;
}

function segMinkNorm(aH, bH) {
  const N = [aH[1] * bH[2] - aH[2] * bH[1], aH[2] * bH[0] - aH[0] * bH[2], aH[0] * bH[1] - aH[1] * bH[0]];
  const ml = Math.sqrt(Math.max(1e-18, N[0] * N[0] + N[1] * N[1] - N[2] * N[2]));
  return [N[0] / ml, N[1] / ml, N[2] / ml];
}

// ---- this page (change 7): D's grid for the commas
const kleinToH = (k) => { const s = 1 / Math.sqrt(Math.max(1e-15, 1 - k[0] * k[0] - k[1] * k[1])); return [k[0] * s, k[1] * s, s]; };
const hDist = (a, b) => Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]));

/** A convex polygon (Klein model) cut down to where a x + b y + c >= 0. */
function clipConvex(poly, a, b, c) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const fp = a * p[0] + b * p[1] + c, fq = a * q[0] + b * q[1] + c;
    if (fp >= 0) out.push(p);
    if ((fp >= 0) !== (fq >= 0)) { const t = fp / (fp - fq); out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]); }
  }
  return out;
}

/**
 * For each cell of a GRID_N x GRID_N grid over D's box in the Klein model, the commas whose cull (a ball about the
 * comma's middle, cosh of its radius in coshBound) can reach a point of D in that cell: the cell is cut down to D, and a
 * comma is listed unless it is farther from the middle of what is left than the ball's radius plus the farthest corner
 * of what is left, plus 1e-3 for the card's rounding. As texels of an RGBA32UI texture: a count, then the indices,
 * a byte each; 255 for every comma (a cell outside D, or one that would list more than GRID_MAX).
 */
export function buildCommaGrid(norms, vKleins, commaInst) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const v of vKleins) { x0 = Math.min(x0, v[0]); y0 = Math.min(y0, v[1]); x1 = Math.max(x1, v[0]); y1 = Math.max(y1, v[1]); }
  const pad = 1e-3;
  x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
  const dx = (x1 - x0) / GRID_N, dy = (y1 - y0) / GRID_N;
  const data = new Uint32Array(GRID_N * GRID_N * 4);
  const balls = commaInst.map((c) => ({ C: c.cH, r: c.coshBound >= 1e8 ? Infinity : Math.acosh(Math.max(1, c.coshBound)) + 1e-3 }));
  let sum = 0, used = 0, over = 0, maxLen = 0;
  for (let j = 0; j < GRID_N; j++) {
    for (let i = 0; i < GRID_N; i++) {
      const base = (j * GRID_N + i) * 4;
      let poly = [[x0 + i * dx, y0 + j * dy], [x0 + (i + 1) * dx, y0 + j * dy], [x0 + (i + 1) * dx, y0 + (j + 1) * dy], [x0 + i * dx, y0 + (j + 1) * dy]];
      for (const N of norms) { poly = clipConvex(poly, N[0], N[1], N[2] + 1e-4); if (!poly.length) break; }
      if (!poly.length) { data[base] = 255; continue; }
      let cx = 0, cy = 0;
      for (const p of poly) { cx += p[0]; cy += p[1]; }
      const cH = kleinToH([cx / poly.length, cy / poly.length]);
      let rho = 0;
      for (const p of poly) rho = Math.max(rho, hDist(cH, kleinToH(p)));
      const list = [];
      for (let k = 0; k < balls.length; k++) if (!(hDist(cH, balls[k].C) - rho > balls[k].r)) list.push(k);
      if (list.length > GRID_MAX) { data[base] = 255; over++; continue; }
      data[base] = list.length;
      for (let k = 0; k < list.length; k++) { const b = k + 1; data[base + (b >> 2)] |= list[k] << (8 * (b & 3)); }
      sum += list.length; used++; maxLen = Math.max(maxLen, list.length);
    }
  }
  return { data, grid: [x0, y0, GRID_N / (x1 - x0), GRID_N / (y1 - y0)], stats: { cells: used, mean: used ? +(sum / used).toFixed(2) : 0, max: maxLen, over } };
}

function segDistHypCPU(wD, S, lenH) {
  const u = psuApplyDisc(S, wD);
  const r2 = u[0] * u[0] + u[1] * u[1];
  const uxK = (2 * u[0]) / (1 + r2);
  if (uxK <= 0) return 2 * Math.atanh(Math.min(1 - 1e-12, Math.hypot(u[0], u[1])));
  const tb = Math.tanh(0.5 * lenH);
  if ((1 + tb * tb) * u[0] >= tb * (1 + r2)) return discDist(u, [tb, 0]);
  return Math.asinh((2 * Math.abs(u[1])) / Math.max(1e-12, 1 - r2));
}

function pointDistToD(wD, D, norms, S_edges, edgeLens) {
  const k = discToKlein(wD);
  let inside = true;
  for (let i = 0; i < D.n; i++) {
    const N = norms[i];
    if (N[0] * k[0] + N[1] * k[1] + N[2] < -1e-9) { inside = false; break; }
  }
  if (inside) return 0;
  let best = Infinity;
  for (let i = 0; i < D.n; i++) {
    const d = segDistHypCPU(wD, S_edges[i], edgeLens[i]);
    if (d < best) best = d;
  }
  return best;
}

function kleinSegsCross(a0, b0, a1, b1) {
  const cross = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = cross(a1, b1, a0), d2 = cross(a1, b1, b0);
  const d3 = cross(a0, b0, a1), d4 = cross(a0, b0, b1);
  return ((d1 > 1e-10 && d2 < -1e-10) || (d1 < -1e-10 && d2 > 1e-10)) &&
         ((d3 > 1e-10 && d4 < -1e-10) || (d3 < -1e-10 && d4 > 1e-10));
}

function segDistToD(aD, bD, S_ab, len_ab, D, norms, S_edges, edgeLens, vDiscs, vKleins) {
  if (pointDistToD(aD, D, norms, S_edges, edgeLens) === 0) return 0;
  if (pointDistToD(bD, D, norms, S_edges, edgeLens) === 0) return 0;
  const aK = discToKlein(aD), bK = discToKlein(bD);
  for (let i = 0; i < D.n; i++) {
    if (kleinSegsCross(aK, bK, vKleins[i], vKleins[(i + 1) % D.n])) return 0;
  }
  let best = Infinity;
  for (let i = 0; i < D.n; i++) {
    best = Math.min(best, segDistHypCPU(aD, S_edges[i], edgeLens[i]), segDistHypCPU(bD, S_edges[i], edgeLens[i]), segDistHypCPU(vDiscs[i], S_ab, len_ab));
  }
  return best;
}

/** Enumerate face-adjacent covering tiles intersecting a convex feature neighborhood via BFS. */
export function bfsFeatureTiles(seeds, maps2, atD, acceptAndExpand, maxVisited = 1024) {
  const queue = [];
  const visited = [];
  let truncated = false;
  const enqueue = (h) => {
    if (!h) return;
    const flip = h[4] ? 1 : 0;
    const w = psuApplyDisc(h, atD);
    for (let i = 0; i < visited.length; i++) {
      if (visited[i].flip === flip && discDist(visited[i].w, w) < 1e-4) return;
    }
    if (visited.length >= maxVisited) { truncated = true; return; }
    visited.push({ flip, w });
    queue.push(h);
  };
  for (const s of seeds) enqueue(s);
  let qi = 0;
  while (qi < queue.length) {
    const h = queue[qi++];
    const g = psuInv(h);
    if (!acceptAndExpand(g, h)) continue;
    for (let e = 0; e < maps2.length; e++) enqueue(psuMul(h, maps2[e]));
  }
  return { visited: visited.length, truncated };
}

/** Collect exact tiles intersecting each comma, segment, and vertex mark near fundamental domain D. */
export function collectFeatureTiles(D, A, {
  commaSamples = [], repSegs = [], marked = [], area = 1, locateTile,
  norms: normsIn, S_edges: sEdgesIn, edgeLens: edgeLensIn, vDiscs: vDiscsIn, vKleins: vKleinsIn,
} = {}) {
  const G = D.G;
  const n = D.n;
  const maps2 = A.maps2 || A.maps.map((M, i) => so21ToPSU(M, !!(D.edges[i].mirror || D.edges[i].rev)));
  const atD = toDisc(D.at);
  const norms = normsIn || buildKleinNorms(D);
  const vDiscs = vDiscsIn || D.verts.map(toDisc);
  const vKleins = vKleinsIn || vDiscs.map(discToKlein);
  let S_edges = sEdgesIn;
  let edgeLens = edgeLensIn;
  if (!S_edges || !edgeLens) {
    S_edges = [];
    edgeLens = [];
    for (let i = 0; i < n; i++) {
      const a = D.verts[i], b = D.verts[(i + 1) % n];
      S_edges.push(psuInv(so21ToPSU(G.frame(a, b), false)));
      edgeLens.push(G.dist(a, b));
    }
  }

  let truncated = false;
  const gI = psuI();

  const commaTiles = commaSamples.map((cs) => {
    const out = [];
    if (!cs || !cs.pts || cs.pts.length < 3) return out;
    const rLim = cs.rad + 0.08;
    const res = locateTile(D, A, cs.atD);
    const seeds = [res && res.g ? res.g : gI];
    if (!res || !res.inside) {
      seeds.push(gI);
      const r0 = locateTile(D, A, toDisc(cs.pts[0]));
      if (r0 && r0.g) seeds.push(r0.g);
    }
    const bfs = bfsFeatureTiles(seeds, maps2, atD, (g, h) => {
      const centerG = psuApplyDisc(g, cs.atD);
      if (pointDistToD(centerG, D, norms, S_edges, edgeLens) > rLim) return false;
      out.push({ g, h, centerG });
      return true;
    });
    if (bfs.truncated) truncated = true;
    return out;
  });

  const segTiles = repSegs.map((seg) => {
    const out = [];
    const a0 = toDisc(seg.a), b0 = toDisc(seg.b);
    const lenH = G.dist(seg.a, seg.b);
    if (lenH < 1e-7) return out;
    const segMargin = (seg.kind === 0 || seg.kind === 2) ? 0.14 : 0.09;
    const tb = Math.tanh(0.5 * lenH);
    const rA = locateTile(D, A, a0);
    const rM = locateTile(D, A, toDisc(G.mix(seg.a, seg.b, 0.5)));
    const rB = locateTile(D, A, b0);
    const seeds = [rA && rA.g, rM && rM.g, rB && rB.g].filter(Boolean);
    if (!seeds.length || !rA?.inside || !rM?.inside || !rB?.inside) seeds.push(gI);
    const sSeen = [];
    const bfs = bfsFeatureTiles(seeds, maps2, atD, (g) => {
      const M = psuToSO21(g);
      const gaH = apply(M, seg.a), gbH = apply(M, seg.b);
      const ga = psuApplyDisc(g, a0), gb = psuApplyDisc(g, b0);
      const S_ab = psuInv(so21ToPSU(G.frame(gaH, gbH), false));
      if (segDistToD(ga, gb, S_ab, lenH, D, norms, S_edges, edgeLens, vDiscs, vKleins) > segMargin) return false;
      let dup = false;
      for (const p of sSeen) {
        if ((discDist(p.a, ga) < 1e-3 && discDist(p.b, gb) < 1e-3) ||
            (discDist(p.a, gb) < 1e-3 && discDist(p.b, ga) < 1e-3)) { dup = true; break; }
      }
      if (!dup) {
        sSeen.push({ a: ga, b: gb });
        out.push({ g, gaH, gbH, S_ab, lenH, tb });
      }
      return true;
    });
    if (bfs.truncated) truncated = true;
    return out;
  });

  const hScale = Math.min(0.75, Math.max(0.45, 0.30 * Math.sqrt(area)));
  const markMargin = Math.max(0.45, 0.72 * hScale);
  const markTiles = marked.map((mk) => {
    const out = [];
    const p0 = toDisc(D.verts[mk.v]);
    const mSeen = [];
    const bfs = bfsFeatureTiles([gI], maps2, atD, (g) => {
      const pg = psuApplyDisc(g, p0);
      if (pointDistToD(pg, D, norms, S_edges, edgeLens) > markMargin) return false;
      let dup = false;
      for (const prev of mSeen) { if (discDist(prev, pg) < 1e-3) { dup = true; break; } }
      if (!dup) {
        mSeen.push(pg);
        out.push({ g, pg, p0 });
      }
      return true;
    });
    if (bfs.truncated) truncated = true;
    return out;
  });

  return { commaTiles, segTiles, markTiles, truncated };
}

function sampleSmoothCommaDisc(pts0, L_si, smoothClosedPath) {
  const n = pts0.length;
  const rawX = new Float64Array(n), rawY = new Float64Array(n);
  let rc = 0;
  for (let i = 0; i < n; i++) {
    const q = psuApplyDisc(L_si, toDisc(pts0[i]));
    if (!rc || Math.hypot(q[0] - rawX[rc - 1], q[1] - rawY[rc - 1]) > 1e-5) {
      rawX[rc] = q[0]; rawY[rc] = q[1]; rc++;
    }
  }
  while (rc > 1 && Math.hypot(rawX[0] - rawX[rc - 1], rawY[0] - rawY[rc - 1]) <= 1e-5) rc--;
  if (rc < 3) return null;

  for (const sub of [4, 3, 2, 1]) {
    const vx = [], vy = [];
    let cx = 0, cy = 0;
    const rec = {
      moveTo(x, y) { cx = x; cy = y; vx.push(x); vy.push(y); },
      lineTo(x, y) {
        if (Math.hypot(x - cx, y - cy) > 1e-5) { vx.push(x); vy.push(y); cx = x; cy = y; }
      },
      bezierCurveTo(c1x, c1y, c2x, c2y, x, y) {
        const x0 = cx, y0 = cy;
        for (let k = 1; k <= sub; k++) {
          const t = k / sub, u = 1 - t;
          const px = u * u * u * x0 + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * x;
          const py = u * u * u * y0 + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * y;
          if (!vx.length || Math.hypot(px - vx[vx.length - 1], py - vy[vy.length - 1]) > 1e-5) {
            vx.push(px); vy.push(py);
          }
        }
        cx = x; cy = y;
      },
      closePath() {},
    };
    smoothClosedPath(rec, rawX, rawY, rc);
    while (vx.length > 1 && Math.hypot(vx[0] - vx[vx.length - 1], vy[0] - vy[vy.length - 1]) <= 1e-5) {
      vx.pop(); vy.pop();
    }
    if (vx.length <= MAX_POLY_VERTS || sub === 1) {
      const count = Math.min(MAX_POLY_VERTS, vx.length);
      if (count < 3) return null;
      const verts = new Float32Array(count * 2);
      let rMax = 0, area2 = 0, rPoly = 0;
      for (let i = 0; i < count; i++) {
        const x = vx[i], y = vy[i], j = (i + 1) % count;
        verts[2 * i] = x; verts[2 * i + 1] = y;
        rMax = Math.max(rMax, Math.abs(x), Math.abs(y));
        rPoly = Math.max(rPoly, Math.hypot(verts[2 * i], verts[2 * i + 1]));      // this page: the radius the comma reaches
        area2 += x * vy[j] - vx[j] * y;
      }
      const rBox = Math.max(0.05, rMax * 1.25);
      const hypArea = 2 * Math.abs(area2);
      const hashParts = [count, Math.round(rBox * 1e4)];
      for (let i = 0; i < count; i++) hashParts.push(Math.round(verts[2 * i] * 1e4), Math.round(verts[2 * i + 1] * 1e4));
      // this page (change 12): which way the outline runs, for the bake's inside test (+1: anticlockwise)
      return { verts, count, rBox, rPoly, hypArea, orient: area2 >= 0 ? 1 : -1, sig: hashParts.join(',') };
    }
  }
  return null;
}

/** this page (change 12): a comma's tip, the outline's sharpest corner (smoothClosedPath keeps the turns over 60 degrees
 *  as corners), and how many edges either side of it hold everything within 2 * (TIP_TEXELS + 1.5) texels of it: the
 *  fine field's G, filtered, is above 0 up to 1.5 texels past TIP_TEXELS, and what is nearest to a point that far from
 *  the tip is no farther from it than twice that. null: no corner, or more than TIP_K edges either side are needed
 *  (another part of the outline comes that near): the field draws it. */
export function commaTip(info) {
  const V = info.verts, n = info.count;
  if (n < 2 * TIP_K + 3) return null;      // the shader's window of edges would go round the outline
  let best = -1, bestTurn = 0;
  for (let k = 0; k < n; k++) {
    const a = (k + n - 1) % n, b = (k + 1) % n;
    const ux = V[2 * k] - V[2 * a], uy = V[2 * k + 1] - V[2 * a + 1], vx = V[2 * b] - V[2 * k], vy = V[2 * b + 1] - V[2 * k + 1];
    const turn = Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy));
    if (turn > bestTurn) { bestTurn = turn; best = k; }
  }
  if (best < 0 || bestTurn < Math.PI / 3) return null;
  const tx = V[2 * best], ty = V[2 * best + 1], rC = 2 * (TIP_TEXELS + 1.5) * ((2 * info.rBox) / COMMA_TEX_SIZE);
  let K = 0;
  for (let k = 0; k < n; k++) {
    if (Math.hypot(V[2 * k] - tx, V[2 * k + 1] - ty) >= rC) continue;
    K = Math.max(K, Math.min((k - best + n) % n, (best - k + n) % n));
  }
  K += 1;      // an edge with one end just outside
  return K <= TIP_K ? { idx: best, x: tx, y: ty, K, turn: bestTurn } : null;
}

function compileShader(gl, type, src) {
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

/** this page: a program's compile and link begun, nothing asked of it yet (the card may build it while the page runs). */
function startProgram(gl, vsSrc, fsSrc) {
  const vs = gl.createShader(gl.VERTEX_SHADER), fs = gl.createShader(gl.FRAGMENT_SHADER);
  gl.shaderSource(vs, vsSrc); gl.compileShader(vs);
  gl.shaderSource(fs, fsSrc); gl.compileShader(fs);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs); gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  return { prog, vs, fs };
}

/** this page: the program begun by startProgram, or an error with the log (waits for it if it is not built yet). */
function finishProgram(gl, p) {
  const ok = gl.getProgramParameter(p.prog, gl.LINK_STATUS);
  const log = ok ? '' : (gl.getShaderInfoLog(p.fs) || gl.getShaderInfoLog(p.vs) || gl.getProgramInfoLog(p.prog) || 'link error');
  gl.deleteShader(p.vs); gl.deleteShader(p.fs);
  if (!ok) { gl.deleteProgram(p.prog); throw new Error(log); }
  return p.prog;
}

function createProgram(gl, vsSrc, fsSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog) || 'link error';
    gl.deleteProgram(prog);
    throw new Error(log);
  }
  return prog;
}

/**
 * Create a WebGL2 Poincaré disc renderer paired behind `canvas2d`.
 * Returns `null` cleanly in Node/headless or non-WebGL2 environments so the caller keeps Canvas2D active.
 */
export function createHyperbolicGL(canvas2d) {
  if (typeof document === 'undefined' || !canvas2d || !canvas2d.parentElement) return null;
  const wrap = canvas2d.parentElement;
  const glCanvas = document.createElement('canvas');
  glCanvas.className = 'pat-gl';
  glCanvas.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;z-index:0;display:none;';
  wrap.insertBefore(glCanvas, canvas2d);
  canvas2d.style.position = 'relative';
  canvas2d.style.zIndex = '1';
  canvas2d.style.background = 'transparent';

  let gl = null;
  try {
    gl = glCanvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      powerPreference: 'default',      // this page (there: 'high-performance')
    });
  } catch (e) { gl = null; }
  if (!gl) { glCanvas.remove(); return null; }

  let lost = false;
  let gpuTiming = false;               // the checks gather the card's times (consumeGpuSamples)
  const gpuQueries = [];               // this page: { q, scale, interactive, px } for each frame timed, oldest first
  const gpuSamples = [];
  // this page (change 8): every frame is timed where the card offers a timer, and the scale while the hand moves is
  // chosen by gl-move-scale.js from those times and from the screen's own frames (ticks below); without one, as before
  let tqExt = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const mover = createMoveScale(!!tqExt);
  const ctl = { collectSoon: 0, gen: 0 };

  const clearGpuQueries = () => {
    while (gpuQueries.length) {
      const e = gpuQueries.pop();
      if (gl && !lost && e) try { gl.deleteQuery(e.q); } catch {}
    }
    gpuSamples.length = 0;
  };

  glCanvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; clearGpuQueries(); });
  glCanvas.addEventListener('webglcontextrestored', () => { lost = false; tqExt = gl.getExtension('EXT_disjoint_timer_query_webgl2'); mover.setTimer(!!tqExt); initResources(); });

  /** this page: every finished timer query, oldest first: to the checks (while gpuTiming) and to the choice of scale. */
  function collectTimes() {
    if (!tqExt || lost || !gpuQueries.length) return;
    if (gl.getParameter(tqExt.GPU_DISJOINT_EXT)) {      // the card's clock was disturbed: the times in flight mean nothing
      for (const e of gpuQueries) gl.deleteQuery(e.q);
      gpuQueries.length = 0;
      return;
    }
    while (gpuQueries.length && gl.getQueryParameter(gpuQueries[0].q, gl.QUERY_RESULT_AVAILABLE)) {
      const e = gpuQueries.shift();
      const ms = gl.getQueryParameter(e.q, gl.QUERY_RESULT) / 1e6;
      gl.deleteQuery(e.q);
      if (!(Number.isFinite(ms) && ms > 0)) continue;
      if (gpuTiming) { gpuSamples.push(ms); if (gpuSamples.length > 64) gpuSamples.shift(); }
      if (e.gen !== ctl.gen || e.debug) continue;      // another pattern's frame, or one drawn for a measurement
      mover.time(ms, e.px, e.interactive, e.scale);
    }
    while (gpuQueries.length > 24) gl.deleteQuery(gpuQueries.shift().q);      // results that never came
  }

  /** this page (change 10): hand the pattern to its own program once it is built and the hand rests. Its first two
   *  frames, one into the small target of a moving frame and one at rest (the picture as it was), are drawn then, in
   *  one go: the card's first use of a program (where ANGLE makes its Metal pipeline, for each kind of target) costs
   *  tens of ms, and must not fall inside a gesture. */
  let specTimer = 0;
  function takeSpec() {
    specTimer = 0;
    if (!modelInfo || !modelInfo.spec || modelInfo.specOn || lost || glCanvas.style.display === 'none') return;      // hidden: not this renderer's (change 11)
    const sp = mainVariant(modelInfo.spec, false);
    if (sp.failed) return;
    if (!sp.prog || !lastFrame || lastFrame.interactive) { specTimer = setTimeout(takeSpec, sp.prog ? 150 : 60); return; }
    const t0 = performance.now();
    warmedSmall.add(sp.prog);
    api.render({ ...lastFrame, interactive: true, warm: sp });      // into the small target, at the size the next gesture takes
    modelInfo.specOn = true;
    api.render(lastFrame);
    modelInfo.specSwitch = { at: t0, js: performance.now() - t0 };      // for the checks (tools/gl-switch.mjs)
  }

  // this page (Sat 28 Nov 2026): the same for every other program that draws moving frames: its first frame into the
  // small target makes the card's pipeline for it there (on this Mac's UHD 630 with the shader caches cold, as on a first
  // visit, the first moving frame of 23x took 167 ms, inside the gesture: tools/gl-switch.mjs --salt 1). So soon after a
  // frame at rest whose moving frames' program has not drawn there yet, a frame is drawn there and the frame at rest
  // again, in one task. A gesture that begins first makes it itself.
  const warmedSmall = new WeakSet();      // programs that have drawn into the small target (or are about to)
  let warmTimer = 0;
  /** The program the next moving frame draws with: { prog, locs }. */
  const movingVariant = () => {
    if (modelInfo.spec && modelInfo.specOn) { const sp = mainVariant(modelInfo.spec, false); if (sp.prog) return sp; }
    return modelInfo.noHalo ? { prog: mainProg, locs: mainLocs } : mainVariant([]);
  };
  function warmSmall() {
    warmTimer = 0;
    if (!modelInfo || lost || !lastFrame || lastFrame.interactive || glCanvas.style.display === 'none') return;      // (change 11)
    const v = movingVariant();
    if (!v.prog || warmedSmall.has(v.prog)) return;
    warmedSmall.add(v.prog);      // once, whatever this frame does (a measurement's fixed scale may keep it off the small target)
    api.render({ ...lastFrame, interactive: true, warm: v });
    api.render(lastFrame);
  }

  // this page (change 8): the screen's frames, by requestAnimationFrame's own clock, while the hand moves and for a few
  // frames after it rests (gl-move-scale.js: those at rest give the display's interval, the moving ones say whether
  // frames come late). Its own loop, not the gaps between the pane's frames: a hand that pauses is not a late frame.
  let tickRaf = 0, tickPrev = 0, tickAfter = 0, tickMoved = 0;
  const frameNow = () => {
    const t = typeof document !== 'undefined' && document.timeline ? document.timeline.currentTime : null;
    return Number.isFinite(t) ? t : performance.now();      // the current frame's time, on requestAnimationFrame's clock
  };
  function tick(ts) {
    tickRaf = 0;
    if (lost) { tickPrev = 0; return; }
    if (tickPrev && ts > tickPrev) mover.gap(ts - tickPrev);
    tickPrev = ts;
    // (change 11) a safety net: a gesture whose frame at rest never comes (its caller stopped drawing) ends once no moving
    // frame has come for 400 ms, and the loop with it
    if (mover.inGesture() && ts - tickMoved > 400) mover.rest();
    if (mover.inGesture() || tickAfter-- > 0) tickRaf = requestAnimationFrame(tick);
    else tickPrev = 0;
  }
  function ticks() {
    tickAfter = 12;
    tickMoved = frameNow();
    if (tickRaf || typeof requestAnimationFrame !== 'function') return;
    if (!tickPrev) tickPrev = frameNow();
    tickRaf = requestAnimationFrame(tick);
  }

  let bakeProg = null, mainProg = null, emptyVao = null;
  let polyTex = null, commaTex = null, bakeFbo = null;
  // this page (change 12): the fine field's layers (RG16F where the card draws into a float target, else RG8), and
  // whether the card can (EXT_color_buffer_float or EXT_color_buffer_half_float, asked for in initResources)
  let fineTex = null, fineHalf = false, floatTargets = false;
  let polyAllTex = null;      // every comma's outline, a row each (POLY_W): for the tips
  let foldUbo = null, commaUbo = null, segUbo = null, markUbo = null;
  let interactFbo = null, interactTex = null, interactW = 0, interactH = 0;
  let commaLayers = 0, cachedSigs = [];
  let bakeLocs = null, mainLocs = null;
  let dbg = { prog: null, locs: null, scale: 0, noStart: false };      // for measurements only (setDebug)
  let lastFrame = null, lastUniforms = null;
  let startProg = null, startLocs = null, startFbo = null, startTex = null, startW = 0, startH = 0, startOk = false;
  let gridTex = null;

  function makeStartTex(w, h) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32UI, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  /** The start pass's target, at least cw x ch texels; false where the card cannot draw into it. */
  function ensureStartTarget(cw, ch) {
    if (!startOk) return false;
    if (startW >= cw && startH >= ch) return true;
    const w = Math.max(cw, startW), h = Math.max(ch, startH);
    if (startTex) gl.deleteTexture(startTex);
    startTex = makeStartTex(w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, startFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, startTex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok) { startOk = false; return false; }
    startW = w; startH = h;
    return true;
  }

  const foldData = new Float32Array(FOLD_UBO_FLOATS);
  const commaData = new Float32Array(COMMA_UBO_FLOATS);
  const segData = new Float32Array(SEG_UBO_FLOATS);
  const markData = new Float32Array(MARK_UBO_FLOATS);
  const polyData = new Float32Array(POLY_W * 4);      // this page (change 12): an outline's row (POLY_W)

  let modelInfo = null;
  let lastBox = { left: 0, top: 0, w: 0, h: 0 };
  let lastRenderScale = 1;

  function makeUbo(floatLen) {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.UNIFORM_BUFFER, buf);
    gl.bufferData(gl.UNIFORM_BUFFER, floatLen * 4, gl.DYNAMIC_DRAW);
    return buf;
  }

  // The main program, and variants of it built only for measurements (setDebug: sections left out by #define).
  const MAIN_UNIFORMS = ['uDiscClip', 'uGeom', 'uInvPxScale', 'uViewportH', 'uInvView', 'uInvViewFlip', 'uAtD', 'uParams',
    'uCounts', 'uPick', 'uRimColor', 'uMarkOpts', 'uCommaTex', 'uStart', 'uStartTex', 'uGrid', 'uCommaGrid',
    'uFineTex', 'uFineDec', 'uPolyAll'];
  const START_UNIFORMS = ['uGeom', 'uInvPxScale', 'uViewportH', 'uInvView', 'uInvViewFlip', 'uAtD', 'uCounts', 'uCell'];
  const BLOCKS = [['FoldBlock', 0], ['CommaBlock', 1], ['SegBlock', 2], ['MarkBlock', 3]];
  let variants = new Map();
  // this page: programs built while the page runs (asked for again in initResources: a context lost and restored
  // drops every extension, and asking a program about one not enabled is an INVALID_ENUM)
  let parallel = null;
  // for measurements only (tools/gl-switch.mjs): a whole number a check sets as window.__pglSalt before the page loads
  // goes into every program's source (a branch never taken), so that neither Chrome's nor the system's shader caches
  // have seen it: a program's first use as on a first visit. Without it the sources are as they are.
  const pglSalt = typeof window !== 'undefined' && Number.isInteger(window.__pglSalt) && window.__pglSalt > 0 ? window.__pglSalt : 0;
  const salted = (src) => (pglSalt ? src.replace('#version 300 es\n', `#version 300 es\n#define PGL_SALT ${pglSalt}\n`) : src);
  /** The main program with these #defines: { prog, locs } once built. wait = false: begun, and handed back unbuilt
   *  (prog null) until the card says it is done, where it can say so (KHR_parallel_shader_compile); failed: true if
   *  it did not build. */
  function mainVariant(defs, wait = true) {
    const key = defs.join(',');
    let v = variants.get(key);
    if (!v) {
      const src = defs.length ? MAIN_FS.replace('#version 300 es\n', '#version 300 es\n' + defs.map((d) => `#define ${d}\n`).join('')) : MAIN_FS;
      v = { pending: startProgram(gl, DISC_VS, salted(src)), prog: null, locs: null, failed: false };
      variants.set(key, v);
    }
    if (v.prog || v.failed) return v;
    if (!wait && !(parallel && gl.getProgramParameter(v.pending.prog, parallel.COMPLETION_STATUS_KHR))) return v;
    try {
      const prog = finishProgram(gl, v.pending);
      const locs = {};
      for (const name of MAIN_UNIFORMS) locs[name] = gl.getUniformLocation(prog, name);
      for (const [name, slot] of BLOCKS) {
        const idx = gl.getUniformBlockIndex(prog, name);
        if (idx !== gl.INVALID_INDEX) gl.uniformBlockBinding(prog, idx, slot);
      }
      v.prog = prog; v.locs = locs;
    } catch (err) {
      v.failed = true;
      if (wait) throw err;
    }
    return v;
  }

  function initResources() {
    bakeProg = createProgram(gl, FULLSCREEN_VS, SDF_BAKE_FS);
    variants = new Map();
    parallel = gl.getExtension('KHR_parallel_shader_compile');
    // this page: the main program without the halo and the glow, as this pane always asks (halo: false); the one with
    // them is built when a model asks for it
    const mv = mainVariant(['NO_HALO']);
    mainProg = mv.prog;
    mainLocs = mv.locs;
    dbg = { prog: null, locs: null, scale: 0, noStart: false };
    emptyVao = gl.createVertexArray();

    // this page: the start pass, where the card takes it (an RGBA32UI target is core WebGL 2; without it every pixel
    // folds from the middle of the view, as before)
    startProg = null; startLocs = null; startOk = false; startW = 0; startH = 0;
    try {
      startProg = createProgram(gl, FULLSCREEN_VS, salted(START_FS));
      startLocs = {};
      for (const name of START_UNIFORMS) startLocs[name] = gl.getUniformLocation(startProg, name);
      const idx = gl.getUniformBlockIndex(startProg, 'FoldBlock');
      if (idx !== gl.INVALID_INDEX) gl.uniformBlockBinding(startProg, idx, 0);
      startOk = true;
    } catch (e) { startProg = null; startOk = false; }
    startFbo = gl.createFramebuffer();
    startTex = makeStartTex(1, 1);
    gridTex = makeStartTex(GRID_N, GRID_N);      // this page: D's grid for the commas (an RGBA32UI texture as well)

    bakeLocs = {
      uPolyTex: gl.getUniformLocation(bakeProg, 'uPolyTex'),
      uVertCount: gl.getUniformLocation(bakeProg, 'uVertCount'),
      uRBox: gl.getUniformLocation(bakeProg, 'uRBox'),
      uFineEnc: gl.getUniformLocation(bakeProg, 'uFineEnc'),
      uOrient: gl.getUniformLocation(bakeProg, 'uOrient'),
      uTip: gl.getUniformLocation(bakeProg, 'uTip'),
    };
    // this page (change 12): a float target for the fine field, where the card offers one (asked for again after a
    // context lost and restored, which drops every extension). A check that sets window.__pglNoFloat before the page
    // loads gets the 8-bit field every card can draw into (measurements only).
    const noFloat = typeof window !== 'undefined' && window.__pglNoFloat === true;
    floatTargets = !noFloat && !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    fineTex = null; fineHalf = false; polyAllTex = null;

    foldUbo = makeUbo(FOLD_UBO_FLOATS);
    commaUbo = makeUbo(COMMA_UBO_FLOATS);
    segUbo = makeUbo(SEG_UBO_FLOATS);
    markUbo = makeUbo(MARK_UBO_FLOATS);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, foldUbo);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 1, commaUbo);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 2, segUbo);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 3, markUbo);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);

    polyTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, polyTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, POLY_W, 1, 0, gl.RGBA, gl.FLOAT, null);

    bakeFbo = gl.createFramebuffer();
    interactFbo = gl.createFramebuffer();
    interactTex = null;
    interactW = 0;
    interactH = 0;
    commaLayers = 0;
    commaTex = null;
    cachedSigs = [];
  }

  try {
    initResources();
  } catch (err) {
    glCanvas.remove();
    return null;
  }

  function ensureCommaArray(layers) {
    const need = Math.max(1, layers);
    if (commaTex && commaLayers >= need) return;
    if (commaTex) gl.deleteTexture(commaTex);
    if (fineTex) gl.deleteTexture(fineTex);
    if (polyAllTex) gl.deleteTexture(polyAllTex);
    commaLayers = Math.max(need, 8);
    polyAllTex = gl.createTexture();      // this page (change 12): the outlines, for the tips (RGBA32F, a row a layer)
    gl.bindTexture(gl.TEXTURE_2D, polyAllTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, POLY_W, commaLayers);
    commaTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, commaTex);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 9, gl.RGBA8, COMMA_TEX_SIZE, COMMA_TEX_SIZE, commaLayers);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    fineTex = makeFineTex(commaLayers);
    cachedSigs = [];
  }

  /** this page (change 12): the fine field's layers, one level each, filtered linearly: RG16F where the card can draw
   *  into it (the framebuffer says so with a layer attached), else RG8 (a target in every WebGL 2). */
  function makeFineTex(n) {
    const make = (fmt) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, fmt, COMMA_TEX_SIZE, COMMA_TEX_SIZE, n);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    if (floatTargets) {
      const t = make(gl.RG16F);
      gl.bindFramebuffer(gl.FRAMEBUFFER, bakeFbo);      // as the bake has it: the atlas's layer, and this one beside it
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, commaTex, 0, 0);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, t, 0, 0);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, null, 0, 0);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, null, 0, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (ok) { fineHalf = true; return t; }
      gl.deleteTexture(t);
    }
    fineHalf = false;
    return make(gl.RG8);
  }
  // the fine field's encoding: from the distance in uv to the value stored, and back (R8: +-FINE_BAND onto 0..1)
  const fineEnc = () => (fineHalf ? [1, 0] : [1 / (2 * FINE_BAND), 0.5]);
  const fineDec = () => (fineHalf ? [1, 0] : [2 * FINE_BAND, -FINE_BAND]);

  function ensureInteractTarget(w, h) {
    if (interactTex && interactW === w && interactH === h) return;
    if (interactTex) gl.deleteTexture(interactTex);
    interactW = w;
    interactH = h;
    interactTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, interactTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, interactFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, interactTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function bakeCommas(shapes) {
    ensureCommaArray(shapes.length);
    let anyBaked = false;
    gl.useProgram(bakeProg);
    gl.bindVertexArray(emptyVao);
    gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, polyTex);
    gl.uniform1i(bakeLocs.uPolyTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, bakeFbo);
    gl.viewport(0, 0, COMMA_TEX_SIZE, COMMA_TEX_SIZE);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);      // this page (change 12): and the fine field
    const enc = fineEnc();
    gl.uniform2f(bakeLocs.uFineEnc, enc[0], enc[1]);

    for (let si = 0; si < shapes.length; si++) {
      const sh = shapes[si];
      if (!sh || cachedSigs[si] === sh.sig) continue;
      anyBaked = true;
      polyData.fill(0);
      // (change 12) the outline's row (POLY_W): edge k whole (vertex k - 1, vertex k); and vertex k, +1 where the outline
      // turns toward its inside there (convex: what is nearest to it lies outside) else -1, with the count signed by the turn
      const V = sh.verts, n = sh.count, o = 4 * MAX_POLY_VERTS;
      for (let k = 0; k < n; k++) {
        const a = (k + n - 1) % n, b = (k + 1) % n;
        const cr = (V[2 * k] - V[2 * a]) * (V[2 * b + 1] - V[2 * k + 1]) - (V[2 * k + 1] - V[2 * a + 1]) * (V[2 * b] - V[2 * k]);
        polyData[4 * k] = V[2 * a]; polyData[4 * k + 1] = V[2 * a + 1]; polyData[4 * k + 2] = V[2 * k]; polyData[4 * k + 3] = V[2 * k + 1];
        polyData[o + 4 * k] = cr * sh.orient >= 0 ? 1 : -1; polyData[o + 4 * k + 1] = n * sh.orient;
      }
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, POLY_W, 1, gl.RGBA, gl.FLOAT, polyData);
      gl.bindTexture(gl.TEXTURE_2D, polyAllTex);      // and its row of the outlines (for the tips)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, si, POLY_W, 1, gl.RGBA, gl.FLOAT, polyData);
      gl.bindTexture(gl.TEXTURE_2D, polyTex);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, commaTex, 0, si);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, fineTex, 0, si);
      gl.uniform1i(bakeLocs.uVertCount, sh.count);
      gl.uniform1f(bakeLocs.uRBox, sh.rBox);
      gl.uniform1f(bakeLocs.uOrient, sh.orient);
      const tip = commaTip(sh);
      gl.uniform3f(bakeLocs.uTip, tip ? tip.x : 0, tip ? tip.y : 0, tip ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      cachedSigs[si] = sh.sig;
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (anyBaked) {
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, commaTex);
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    }
  }

  function putVec4(arr, blockBase, index, x, y, z, w) {
    const off = (blockBase + index) * 4;
    arr[off] = x; arr[off + 1] = y; arr[off + 2] = z; arr[off + 3] = w;
  }

  const api = {
    isReady: () => !lost && !!mainProg,

    /** For measurements: leave sections of the shader out (skip: any of 'fold', 'commas', 'edges', 'segs', 'marks'; or
     *  other #defines), draw at a fixed scale (0: as chosen), fold every pixel from the middle of the view as before the
     *  start pass (noStart), take every comma (noGrid), leave the blit out (noBlit: a wrong picture, for its cost).
     *  setDebug() puts it all back. */
    setDebug({ skip = [], defines = [], scale = 0, noStart = false, noGrid = false, noBlit = false } = {}) {
      if (!gl || lost) return false;
      const defs = [...skip.map((s) => 'SKIP_' + String(s).toUpperCase()), ...defines];
      if (defs.length && modelInfo && modelInfo.noHalo && !defs.includes('NO_HALO')) defs.push('NO_HALO');
      const v = defs.length ? mainVariant(defs.sort()) : null;
      dbg = { prog: v ? v.prog : null, locs: v ? v.locs : null, scale: scale > 0 ? scale : 0, noStart: !!noStart, noGrid: !!noGrid, noBlit: !!noBlit };
      return true;
    },

    /** For measurements: the fine field's format ('RG16F' or 'RG8'; null before the first pattern) and the encoding the
     *  main pass reads its R by. */
    fineInfo: () => ({ format: fineTex ? (fineHalf ? 'RG16F' : 'RG8') : null, floatTargets, dec: fineDec() }),

    /** For measurements: one layer of the atlas as stored, read back: { size, atlas: RGBA bytes, fine: the fine field's
     *  R decoded to the distance in uv (Float32Array), nearTip: its G (0 or 1), rows from the bottom }. */
    readLayer(layer) {
      if (!gl || lost || !commaTex || !fineTex) return null;
      const S = COMMA_TEX_SIZE, fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, commaTex, 0, layer);
      const atlas = new Uint8Array(S * S * 4);
      gl.readPixels(0, 0, S, S, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, fineTex, 0, layer);
      const dec = fineDec(), fine = new Float32Array(S * S), nearTip = new Uint8Array(S * S);
      if (fineHalf) {
        const f = new Float32Array(S * S * 4);
        gl.readPixels(0, 0, S, S, gl.RGBA, gl.FLOAT, f);
        for (let i = 0; i < S * S; i++) { fine[i] = f[4 * i]; nearTip[i] = f[4 * i + 1] > 0.5 ? 1 : 0; }
      } else {
        const u = new Uint8Array(S * S * 4);
        gl.readPixels(0, 0, S, S, gl.RGBA, gl.UNSIGNED_BYTE, u);
        for (let i = 0; i < S * S; i++) { fine[i] = (u[4 * i] / 255) * dec[0] + dec[1]; nearTip[i] = u[4 * i + 1] > 127 ? 1 : 0; }
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(fb);
      return { size: S, atlas, fine, nearTip };
    },

    /** For measurements: draw the last frame again, as it was asked for. */
    rerender() { if (lastFrame) api.render(lastFrame); },

    /** For the checks: start the counts of moving frames by scale, of steps down and of late frames again. */
    resetHist() { mover.resetHist(); },

    /** For the checks: what the renderer holds, and how it last drew. */
    info: (full) => ({
      counts: modelInfo ? [modelInfo.nEdges, modelInfo.nCommas, modelInfo.nSegs, modelInfo.nMarks] : null,
      px: [glCanvas.width, glCanvas.height], scale: lastRenderScale,
      grid: modelInfo ? modelInfo.gridStats : null,
      // the pattern's own program: its #defines, whether it is built, whether it draws now (on: the hand rested), and
      // when it was switched in (switched: the page's clock, and the ms the switch's two frames took in JavaScript)
      spec: modelInfo && modelInfo.spec ? { defs: modelInfo.spec, ready: !!mainVariant(modelInfo.spec, false).prog, on: !!modelInfo.specOn, switched: modelInfo.specSwitch || null } : null,
      // the choice of scale while the hand moves (gl-move-scale.js): by the timer or not, the step chosen last, the old
      // rule's scale (the floor the timer alone never goes below), the budget, the display's interval, a full frame's ms
      // as foreseen, moving frames per step, steps down by cause, late intervals (resetHist() starts the counts again)
      move: mover.info(),
      ...(full ? {
        uniforms: lastUniforms, fold: Array.from(foldData), atD: modelInfo && modelInfo.atD,
        // this page: each comma's outline in its own disc (verts: x, y, ...) and each copy of it round D
        layers: modelInfo ? modelInfo.layers.map((l) => l && { ...l, verts: Array.from(l.verts) }) : null,
        commaInst: modelInfo && modelInfo.commaInst, fine: api.fineInfo(),
      } : {}),
    }),

    lastScale: () => lastRenderScale,

    setGpuTiming(on) {
      gpuTiming = !!on;
      gpuSamples.length = 0;      // this page: the frames are timed anyway (for the scale); this only hands the times to the checks
    },

    gpuTimerSupported: () => !!(gl && !lost && tqExt),

    /** this page: the scale frames are drawn at while the hand moves, as chosen last. */
    moveScale: () => mover.scale(),

    consumeGpuSamples: () => gpuSamples.splice(0),

    setVisible(vis) {
      glCanvas.style.display = vis ? 'block' : 'none';
      // this page (change 11): hidden, the pattern is no longer this renderer's (pattern.js shows the card again only
      // after setModel, which arms the switch afresh). A gesture it was drawing ends here, with the frame loop that
      // measured it, and nothing is switched in or warmed for a picture nobody sees
      if (vis) return;
      mover.rest();
      if (tickRaf) cancelAnimationFrame(tickRaf);
      tickRaf = 0; tickPrev = 0; tickAfter = 0;
      clearTimeout(specTimer); specTimer = 0;
      clearTimeout(warmTimer); warmTimer = 0;
    },

    resize() {
      // Sizing is driven directly from disc layout inside render() to avoid blank/oversized allocations.
    },

    setModel(model, opts) {
      if (!gl || lost || !model || !model.D || model.D.n <= 0 || model.D.n > MAX_EDGES) return false;
      const { D, A } = model;
      const { des, desAt, desRad, area, smoothClosedPath, locateTile } = opts;
      const G = D.G;
      const n = D.n;
      const norms = buildKleinNorms(D);
      const maps2 = A.maps2 || A.maps.map((M, i) => so21ToPSU(M, !!(D.edges[i].mirror || D.edges[i].rev)));
      const invMaps2 = maps2.map((m) => psuInv(m));
      const vDiscs = D.verts.map(toDisc);
      const vKleins = vDiscs.map(discToKlein);

      const starOf = new Array(n).fill(-1);
      A.stars.forEach((s, k) => s.edges.forEach((e) => { starOf[e] = k; }));
      const S_edges = [], edgeLens = [];
      for (let i = 0; i < n; i++) {
        const a = D.verts[i], b = D.verts[(i + 1) % n];
        S_edges.push(psuInv(so21ToPSU(G.frame(a, b), false)));
        edgeLens.push(G.dist(a, b));
      }

      const localFrames = [];
      const bakedInfos = [];
      const commaSamples = [];
      let totalCommaArea = 0;
      for (let si = 0; si < des.length; si++) {
        const pts = des[si] && des[si].pts;
        if (!pts || pts.length < 3) {
          localFrames.push(null);
          bakedInfos.push(null);
          commaSamples.push({ atH: desAt[si] || D.at, atD: toDisc(desAt[si] || D.at), rad: 0, pts: [] });
          continue;
        }
        const atH = desAt[si] || D.at;
        let farPt = pts[0], farD = -1;
        for (const p of pts) {
          const d = G.dist(atH, p);
          if (d > farD) { farD = d; farPt = p; }
        }
        const L_si = farD > 1e-6
          ? psuInv(so21ToPSU(G.frame(atH, farPt), false))
          : psuInv(so21ToPSU(G.translate(G.origin, atH), false));
        const info = sampleSmoothCommaDisc(pts, L_si, smoothClosedPath);
        if (info) totalCommaArea += info.hypArea;
        localFrames.push(L_si);
        bakedInfos.push(info);
        commaSamples.push({ atH, atD: toDisc(atH), rad: desRad[si] || 0, pts });
      }

      const repSegs = [];
      A.glides.forEach((g, k) => {
        if (g.seg) repSegs.push({
          a: g.seg[0], b: g.seg[1], color: RED, alpha: 1, width: 2.1, dash: [2.1 * 3.2, 2.1 * 3],
          kind: 0, grpIdx: k, scaleMode: 0, groupId: k,
        });
      });
      (model.lines || []).forEach((ln, k) => {
        if (ln.once) return;
        repSegs.push({
          a: ln.a, b: ln.b,
          color: ln.color || DARK,
          alpha: ln.alpha === undefined ? 1 : ln.alpha,
          width: ln.width || 2,
          dash: ln.dash || null,
          kind: ln.role === 'o' ? 2 : 1,
          grpIdx: k,
          scaleMode: 1,
          groupId: A.glides.length + k,
        });
      });

      const alsoSet = model.marks ? new Set(model.marks) : null;
      const marked = A.classes.filter((c) => c.n > 1).map((c) => {
        const ref = model.markRefs && model.markRefs[c.id];
        const v = ref ? ref.v : c.verts[0];
        let toward = null;
        if (!ref && c.kind === 'corner') {
          const en = c.ends[0];
          toward = en.side === 'start' ? (en.e + 1) % n : en.e;
        }
        return { c, v, toward, dir: ref ? ref.dir : null };
      });

      const { commaTiles, segTiles, markTiles, truncated } = collectFeatureTiles(D, A, {
        commaSamples, repSegs, marked, area, locateTile, norms, S_edges, edgeLens, vDiscs, vKleins,
      });
      if (truncated) return false;

      const commaInst = [];
      for (let si = 0; si < des.length; si++) {
        const info = bakedInfos[si], L_si = localFrames[si];
        if (!info || !L_si) continue;
        const tip = commaTip(info);      // this page (change 12)
        const rCorner = Math.SQRT2 * info.rBox;
        const coshBound = rCorner < 0.995
          ? ((1 + rCorner * rCorner) / (1 - rCorner * rCorner)) * 1.005 + 1e-3
          : 1e9;
        for (const hit of commaTiles[si]) {
          if (commaInst.length >= MAX_ITEMS) return false;
          const M_c = psuMul(L_si, hit.h);
          const cH = discToH(hit.centerG);
          commaInst.push({ M: M_c, flip: M_c[4] ? 1 : 0, layer: si, rBox: info.rBox, cH, coshBound, reach: info.rPoly + 1.5 * (2 * info.rBox / COMMA_TEX_SIZE), tip });
        }
      }

      const segInst = [];
      let maxSegHalfW = 2.0;
      for (let ri = 0; ri < repSegs.length; ri++) {
        const seg = repSegs[ri];
        for (const hit of segTiles[ri]) {
          if (segInst.length >= MAX_ITEMS) return false;
          const sN = segMinkNorm(hit.gaH, hit.gbH);
          const peakHalfW = 0.5 * seg.width * (seg.kind === 1 ? 1.0 : 1.85);
          if (peakHalfW > maxSegHalfW) maxSegHalfW = peakHalfW;
          segInst.push({
            N: sN, S: hit.S_ab, lenH: hit.lenH, tb: hit.tb,
            color: seg.color, alpha: seg.alpha, width: seg.width,
            dashOn: seg.dash ? seg.dash[0] : 0, dashOff: seg.dash ? seg.dash[1] : 0,
            kind: seg.kind, grpIdx: seg.grpIdx, scaleMode: seg.scaleMode, groupId: seg.groupId,
          });
        }
      }

      const markInst = [];
      // (this page: it may give the two scales itself, opts.hScale and opts.markScale)
      const hScale = opts.hScale > 0 ? opts.hScale : Math.min(0.75, Math.max(0.45, 0.30 * Math.sqrt(area)));
      const markScale = opts.markScale > 0 ? opts.markScale : Math.min(0.75, Math.max(0.20, 0.30 * Math.sqrt(area)));
      for (let mi = 0; mi < marked.length; mi++) {
        const mk = marked[mi];
        const pH = D.verts[mk.v], p0 = toDisc(pH);
        let dir0;
        if (mk.dir) {
          const u = mk.dir;
          const dx = u[0] * (1 + pH[2]) - pH[0] * u[2];
          const dy = u[1] * (1 + pH[2]) - pH[1] * u[2];
          const l = Math.hypot(dx, dy) || 1;
          dir0 = [dx / l, dy / l];
        } else {
          const tgt = mk.toward === null ? D.at : D.verts[mk.toward];
          const d = G.dist(pH, tgt);
          const u = d > 1e-6 ? 0.06 : 0;
          const q = G.norm([pH[0] + (tgt[0] - pH[0]) * u, pH[1] + (tgt[1] - pH[1]) * u, pH[2] + (tgt[2] - pH[2]) * u]);
          const qD = toDisc(q);
          const dx = qD[0] - p0[0], dy = qD[1] - p0[1], l = Math.hypot(dx, dy) || 1;
          dir0 = [dx / l, dy / l];
        }
        for (const hit of markTiles[mi]) {
          if (markInst.length >= MAX_ITEMS) return false;
          const ug = pushDirDisc(hit.g, hit.p0, dir0);
          const F = markLocalFrame(hit.pg, ug);
          const mH = discToH(hit.pg);
          markInst.push({
            F, mH, pg: hit.pg, ug, order: mk.c.n,
            isCone: mk.c.kind === 'cone' ? 1 : 0,
            clsId: mk.c.id,
            isAlso: alsoSet && alsoSet.has(mk.c.id) ? 1 : 0,
          });
        }
      }

      // this page: a new pattern costs what it costs: the scale is chosen afresh from its own frames
      mover.reset();
      ctl.gen++;

      // Pack and upload 4 std140 UBOs once per model change
      foldData.fill(0);
      for (let i = 0; i < n; i++) {
        const N = norms[i], im = invMaps2[i], Se = S_edges[i];
        const e = D.edges[i], nextLast = e.mirror ? i : e.to;
        putVec4(foldData, 0 * MAX_EDGES, i, N[0], N[1], N[2], starOf[i] + 1);
        putVec4(foldData, 1 * MAX_EDGES, i, im[0], im[1], im[2], im[3]);
        putVec4(foldData, 2 * MAX_EDGES, i, im[4] ? 1 : 0, nextLast, edgeLens[i], N[3]);
        putVec4(foldData, 3 * MAX_EDGES, i, Se[0], Se[1], Se[2], Se[3]);
      }
      gl.bindBuffer(gl.UNIFORM_BUFFER, foldUbo);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, foldData);

      commaData.fill(0);
      for (let i = 0; i < commaInst.length; i++) {
        const c = commaInst[i];
        putVec4(commaData, 0 * MAX_ITEMS, i, c.M[0], c.M[1], c.M[2], c.M[3]);
        putVec4(commaData, 1 * MAX_ITEMS, i, c.flip, c.layer, c.rBox, 1 / (2 * c.rBox));
        putVec4(commaData, 2 * MAX_ITEMS, i, -c.cH[0], -c.cH[1], c.cH[2], c.coshBound);
        putVec4(commaData, 3 * MAX_ITEMS, i, c.reach, c.tip ? c.tip.x : 0, c.tip ? c.tip.y : 0, c.tip ? c.tip.idx : -1);
      }
      gl.bindBuffer(gl.UNIFORM_BUFFER, commaUbo);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, commaData);

      // this page: D's grid for the commas
      const cg = commaInst.length ? buildCommaGrid(norms, vKleins, commaInst) : null;
      if (cg) {
        gl.bindTexture(gl.TEXTURE_2D, gridTex);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, GRID_N, GRID_N, gl.RGBA_INTEGER, gl.UNSIGNED_INT, cg.data);
      }

      segData.fill(0);
      for (let i = 0; i < segInst.length; i++) {
        const s = segInst[i];
        putVec4(segData, 0 * MAX_ITEMS, i, s.N[0], s.N[1], s.N[2], s.groupId);
        putVec4(segData, 1 * MAX_ITEMS, i, s.S[0], s.S[1], s.S[2], s.S[3]);
        putVec4(segData, 2 * MAX_ITEMS, i, s.color[0], s.color[1], s.color[2], s.alpha);
        putVec4(segData, 3 * MAX_ITEMS, i, s.width, s.lenH, s.dashOn, s.dashOff);
        putVec4(segData, 4 * MAX_ITEMS, i, s.kind, s.grpIdx, s.scaleMode, s.tb);
      }
      gl.bindBuffer(gl.UNIFORM_BUFFER, segUbo);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, segData);

      markData.fill(0);
      for (let i = 0; i < markInst.length; i++) {
        const mk = markInst[i];
        putVec4(markData, 0 * MAX_ITEMS, i, mk.F[0], mk.F[1], mk.F[2], mk.F[3]);
        putVec4(markData, 1 * MAX_ITEMS, i, mk.order, mk.isCone, mk.clsId, mk.isAlso);
        putVec4(markData, 2 * MAX_ITEMS, i, -mk.mH[0], -mk.mH[1], mk.mH[2], markScale);
      }
      gl.bindBuffer(gl.UNIFORM_BUFFER, markUbo);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, markData);
      gl.bindBuffer(gl.UNIFORM_BUFFER, null);

      bakeCommas(bakedInfos);

      const inkFrac = Math.min(0.42, Math.max(0.10, totalCommaArea / Math.max(0.05, area)));
      const baseMix = A.stars.length ? 0.35 : 0;
      const baseC = [
        FRONT[0] + (RED[0] - FRONT[0]) * baseMix,
        FRONT[1] + (RED[1] - FRONT[1]) * baseMix,
        FRONT[2] + (RED[2] - FRONT[2]) * baseMix,
      ];
      const rimColor = [
        baseC[0] + (FRONT_INK[0] - baseC[0]) * inkFrac * 0.45,
        baseC[1] + (FRONT_INK[1] - baseC[1]) * inkFrac * 0.45,
        baseC[2] + (FRONT_INK[2] - baseC[2]) * inkFrac * 0.45,
      ];

      modelInfo = {
        atD: toDisc(D.at),
        hScale,
        showEdges: model.tileEdges !== false ? 1 : 0,
        dimMarks: model.dimMarks === false ? 0 : 1,
        maxSegHalfW,
        nEdges: n,
        nCommas: commaInst.length,
        nSegs: segInst.length,
        nMarks: markInst.length,
        nGlides: A.glides.length,
        rimColor,
        // this page
        markCap: opts.markCap > 0 ? opts.markCap : 0,
        noHalo: opts.halo === false ? 1 : 0,
        grid: cg ? cg.grid : null,
        gridStats: cg ? cg.stats : null,
        marks: markInst.map((mk) => ({ p: [mk.pg[0], mk.pg[1]], u: [mk.ug[0], mk.ug[1]], order: mk.order, cone: !!mk.isCone, cls: mk.clsId })),
        // for the checks (info(true)): each comma's outline in its own disc, and each copy of it round D
        layers: bakedInfos.map((b) => (b ? { count: b.count, rBox: b.rBox, rPoly: b.rPoly, verts: b.verts, tip: commaTip(b) } : null)),
        commaInst: commaInst.map((c) => ({ M: c.M.slice(0, 4), flip: c.flip, layer: c.layer })),
      };
      // this page (change 10): a program for this pattern without the sections it has nothing for (no glide axes or
      // lines: no segments; no corner with a mark: no marks), which cost the card time even unrun. Built while the page
      // runs where the card can say when it is done; until then, and where it cannot, the program with every section.
      const spec = [...(modelInfo.noHalo ? ['NO_HALO'] : []), ...(segInst.length ? [] : ['SKIP_SEGS']), ...(markInst.length ? [] : ['SKIP_MARKS'])].sort();
      modelInfo.spec = parallel && spec.some((d) => d.startsWith('SKIP_')) ? spec : null;
      modelInfo.specOn = false;
      if (modelInfo.spec) { mainVariant(modelInfo.spec, false); clearTimeout(specTimer); specTimer = setTimeout(takeSpec, 60); }
      return true;
    },

    /** this page: the marks of the model in hand, in the tile's own frame: [{ p: [x, y] in the disc, u: the unit direction its shape points along there, order, cone, cls }]. */
    marks: () => (modelInfo ? modelInfo.marks : []),

    render(frame) {
      const { W, H, dpr, cx, cy, R, vPsu, pick, also, interactive = false } = frame;
      if (!gl || lost || !modelInfo || !W || !H) return;
      const warm = !!frame.warm;      // this page: a program's first frame into the small target of a moving frame (takeSpec)
      if (!warm) lastFrame = frame;
      const pad = 4;
      const gLeft = Math.max(0, Math.floor(cx - R - pad));
      const gTop = Math.max(0, Math.floor(cy - R - pad));
      const gRight = Math.min(W, Math.ceil(cx + R + pad));
      const gBot = Math.min(H, Math.ceil(cy + R + pad));
      const gW = Math.max(1, gRight - gLeft);
      const gH = Math.max(1, gBot - gTop);
      if (lastBox.left !== gLeft || lastBox.top !== gTop || lastBox.w !== gW || lastBox.h !== gH) {
        glCanvas.style.left = `${gLeft}px`;
        glCanvas.style.top = `${gTop}px`;
        glCanvas.style.width = `${gW}px`;
        glCanvas.style.height = `${gH}px`;
        lastBox = { left: gLeft, top: gTop, w: gW, h: gH };
      }
      const wPx = Math.max(1, Math.round(gW * dpr));
      const hPx = Math.max(1, Math.round(gH * dpr));
      if (glCanvas.width !== wPx || glCanvas.height !== hPx) {
        glCanvas.width = wPx;
        glCanvas.height = hPx;
      }

      // the scale: 1 at rest; while the hand moves, the old rule's (3/4 on a 2x screen, less on a very large canvas), or
      // where the card has a timer as gl-move-scale.js chooses: higher on the timer's word, lower only for late frames
      collectTimes();
      const legacy = interactive && (dpr > 1.25 || wPx * hPx > 1_600_000)
        ? Math.min(0.75, Math.max(0.40, Math.sqrt(1_250_000 / Math.max(1, wPx * hPx))))
        : 1.0;
      let scale;
      if (warm) {
        // the size the next gesture starts at, or 3/4 if it starts in full (a step down later then finds the target's
        // pipeline made)
        const s0 = tqExt ? mover.preview(legacy) : legacy;
        scale = s0 < 0.95 ? s0 : 0.75;
      } else if (!interactive) {
        scale = 1.0;
        mover.rest();
      } else if (tqExt) {
        scale = mover.frame(legacy);
        ticks();
      } else scale = legacy;
      if (dbg.scale > 0) scale = dbg.scale;
      lastRenderScale = scale;

      const scaled = scale < 0.95;
      const targetW = scaled ? Math.max(64, Math.round(wPx * scale)) : wPx;
      const targetH = scaled ? Math.max(64, Math.round(hPx * scale)) : hPx;
      const effDpr = dpr * scale;

      const cxL = cx - gLeft, cyL = cy - gTop;
      const cxNdc = (2 * cxL) / gW - 1;
      const cyNdc = 1 - (2 * cyL) / gH;
      const radCss = (R + 3.5) * 1.006;
      const rxNdc = (2 * radCss) / gW;
      const ryNdc = (2 * radCss) / gH;

      const invV = psuInv(vPsu);
      let pickType = 0, pickId = 0, pickExtra = -1;
      if (pick) {
        if (pick.t === '*') { pickType = 1; pickId = pick.star; }
        else if (pick.t === 'x') { pickType = 2; pickId = modelInfo.nGlides ? (pick.k % modelInfo.nGlides) : 0; }
        else if (pick.t === 'o') { pickType = 3; }
        else if (pick.t === 'd') {
          pickType = 4; pickId = pick.cls;
          pickExtra = pick.role === 'corner' && pick.star !== undefined ? pick.star : -1;
        }
      }
      const dimAlpha = pick ? 0.32 : also ? 0.38 : 1.0;

      let timingQ = null;
      if (tqExt) {
        timingQ = gl.createQuery();
        gl.beginQuery(tqExt.TIME_ELAPSED_EXT, timingQ);
      }

      // this page: the start pass, one texel for each START_CELL x START_CELL block of the target
      let useStart = 0;
      if (!dbg.noStart && startOk) {
        const cw = Math.ceil(targetW / START_CELL), ch = Math.ceil(targetH / START_CELL);
        if (ensureStartTarget(cw, ch)) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, startFbo);
          gl.disable(gl.SCISSOR_TEST);
          gl.disable(gl.BLEND);
          gl.viewport(0, 0, cw, ch);
          gl.useProgram(startProg);
          gl.bindVertexArray(emptyVao);
          gl.uniform4f(startLocs.uGeom, cxL, cyL, R, effDpr);
          gl.uniform2f(startLocs.uInvPxScale, gW / targetW, gH / targetH);
          gl.uniform1f(startLocs.uViewportH, gH);
          gl.uniform4f(startLocs.uInvView, invV[0], invV[1], invV[2], invV[3]);
          gl.uniform1f(startLocs.uInvViewFlip, invV[4] ? 1 : 0);
          gl.uniform2f(startLocs.uAtD, modelInfo.atD[0], modelInfo.atD[1]);
          gl.uniform4i(startLocs.uCounts, modelInfo.nEdges, modelInfo.nCommas, modelInfo.nSegs, modelInfo.nMarks);
          gl.uniform1f(startLocs.uCell, START_CELL);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          useStart = 1;
        }
      }

      if (scaled) {
        ensureInteractTarget(targetW, targetH);
        gl.bindFramebuffer(gl.FRAMEBUFFER, interactFbo);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(0, 0, targetW, targetH);
      } else {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.disable(gl.SCISSOR_TEST);
      }
      gl.viewport(0, 0, targetW, targetH);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (scaled) gl.disable(gl.SCISSOR_TEST);

      let mv = dbg.prog ? dbg : modelInfo.noHalo ? { prog: mainProg, locs: mainLocs } : mainVariant([]);
      if (!dbg.prog && warm && frame.warm.prog) mv = frame.warm;      // this page: the program being warmed (takeSpec, warmSmall)
      else if (!dbg.prog && modelInfo.spec && modelInfo.specOn) { const sp = mainVariant(modelInfo.spec, false); if (sp.prog) mv = sp; }
      if (scaled && !dbg.prog) warmedSmall.add(mv.prog);
      const locs = mv.locs;
      gl.useProgram(mv.prog);
      gl.bindVertexArray(emptyVao);
      gl.activeTexture(gl.TEXTURE4);      // this page (change 12): the outlines, for the tips
      gl.bindTexture(gl.TEXTURE_2D, polyAllTex);
      gl.uniform1i(locs.uPolyAll, 4);
      gl.activeTexture(gl.TEXTURE3);      // and the fine field
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, fineTex);
      gl.uniform1i(locs.uFineTex, 3);
      const dec = fineDec();
      gl.uniform2f(locs.uFineDec, dec[0], dec[1]);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, gridTex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, startTex);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, commaTex);
      gl.uniform1i(locs.uCommaTex, 0);
      gl.uniform1i(locs.uStartTex, 1);
      gl.uniform1i(locs.uCommaGrid, 2);
      gl.uniform2f(locs.uStart, useStart, 1 / START_CELL);
      const grid = !dbg.noGrid && modelInfo.grid;
      gl.uniform4f(locs.uGrid, grid ? grid[0] : 0, grid ? grid[1] : 0, grid ? grid[2] : 0, grid ? grid[3] : 0);

      gl.uniform4f(locs.uDiscClip, cxNdc, cyNdc, rxNdc, ryNdc);
      gl.uniform4f(locs.uGeom, cxL, cyL, R, effDpr);
      gl.uniform2f(locs.uInvPxScale, gW / targetW, gH / targetH);
      gl.uniform1f(locs.uViewportH, gH);
      gl.uniform4f(locs.uInvView, invV[0], invV[1], invV[2], invV[3]);
      gl.uniform1f(locs.uInvViewFlip, invV[4] ? 1 : 0);
      gl.uniform2f(locs.uAtD, modelInfo.atD[0], modelInfo.atD[1]);
      gl.uniform4f(locs.uParams, modelInfo.hScale, modelInfo.showEdges, modelInfo.dimMarks, modelInfo.maxSegHalfW);
      gl.uniform4i(locs.uCounts, modelInfo.nEdges, modelInfo.nCommas, modelInfo.nSegs, modelInfo.nMarks);
      gl.uniform4f(locs.uPick, pickType, pickId, pickExtra, dimAlpha);
      gl.uniform3f(locs.uRimColor, modelInfo.rimColor[0], modelInfo.rimColor[1], modelInfo.rimColor[2]);
      gl.uniform4f(locs.uMarkOpts, modelInfo.markCap, modelInfo.noHalo, 0, 0);
      lastUniforms = { geom: [cxL, cyL, R, effDpr], invPxScale: [gW / targetW, gH / targetH], viewportH: gH, invV: invV.slice(0, 4), invFlip: invV[4] ? 1 : 0, target: [targetW, targetH], start: useStart };

      gl.drawArrays(gl.TRIANGLES, 0, 96);

      if (scaled && !dbg.noBlit) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, interactFbo);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
        gl.blitFramebuffer(0, 0, targetW, targetH, 0, 0, wPx, hPx, gl.COLOR_BUFFER_BIT, gl.LINEAR);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      }

      if (timingQ) {
        gl.endQuery(tqExt.TIME_ELAPSED_EXT);
        gpuQueries.push({ q: timingQ, scale, interactive, px: (targetW * targetH) / (wPx * hPx), gen: ctl.gen, debug: !!(warm || dbg.prog || dbg.scale || dbg.noStart || dbg.noGrid || dbg.noBlit) });
        // a frame at rest is the last for a while: its time is gathered a little later, ready for the next gesture
        if (!interactive && !ctl.collectSoon) ctl.collectSoon = setTimeout(() => { ctl.collectSoon = 0; collectTimes(); }, 120);
      }
      // this page: at rest, the moving frames' program not yet drawn into the small target: it is, in a task of its own
      if (!interactive && !warmTimer && !dbg.prog && !dbg.scale) { const v = movingVariant(); if (v.prog && !warmedSmall.has(v.prog)) warmTimer = setTimeout(warmSmall, 0); }
    },

    /** Render current native-resolution frame and return top-down RGBA Uint8ClampedArray patch (composited over white + 2D overlay). */
    readPatch(xCss, yCss, rPx, overlayCanvas, frame) {
      api.render({ ...frame, interactive: false });
      const dpr = frame.dpr;
      const wPx = glCanvas.width, hPx = glCanvas.height;
      const glCxPx = Math.round((xCss - lastBox.left) * dpr);
      const glCyCssPx = Math.round((yCss - lastBox.top) * dpr);
      const ovCxPx = Math.round(xCss * dpr);
      const ovCyCssPx = Math.round(yCss * dpr);
      const side = 2 * rPx + 1;
      const out = new Uint8ClampedArray(side * side * 4);
      out.fill(255);

      const x0 = Math.max(0, glCxPx - rPx), x1 = Math.min(wPx, glCxPx + rPx + 1);
      const yTop0 = Math.max(0, glCyCssPx - rPx), yTop1 = Math.min(hPx, glCyCssPx + rPx + 1);
      const rw = x1 - x0, rh = yTop1 - yTop0;
      if (rw > 0 && rh > 0) {
        const yBot0 = hPx - yTop1;
        const buf = new Uint8Array(rw * rh * 4);
        gl.readPixels(x0, yBot0, rw, rh, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        for (let row = 0; row < rh; row++) {
          const glRow = rh - 1 - row;
          const outY = yTop0 + row - (glCyCssPx - rPx);
          for (let col = 0; col < rw; col++) {
            const gi = (glRow * rw + col) * 4;
            const outX = x0 + col - (glCxPx - rPx);
            const oi = (outY * side + outX) * 4;
            const a = buf[gi + 3] / 255;
            out[oi] = Math.round(buf[gi] + 255 * (1 - a));
            out[oi + 1] = Math.round(buf[gi + 1] + 255 * (1 - a));
            out[oi + 2] = Math.round(buf[gi + 2] + 255 * (1 - a));
            out[oi + 3] = 255;
          }
        }
      }
      if (overlayCanvas) {
        const owPx = overlayCanvas.width, ohPx = overlayCanvas.height;
        const ox0 = Math.max(0, ovCxPx - rPx), ox1 = Math.min(owPx, ovCxPx + rPx + 1);
        const oy0 = Math.max(0, ovCyCssPx - rPx), oy1 = Math.min(ohPx, ovCyCssPx + rPx + 1);
        const orw = ox1 - ox0, orh = oy1 - oy0;
        if (orw > 0 && orh > 0) {
          const octx = overlayCanvas.getContext('2d');
          const ov = octx.getImageData(ox0, oy0, orw, orh).data;
          for (let row = 0; row < orh; row++) {
            const outY = oy0 + row - (ovCyCssPx - rPx);
            for (let col = 0; col < orw; col++) {
              const vi = (row * orw + col) * 4;
              const va = ov[vi + 3] / 255;
              if (va > 0) {
                const outX = ox0 + col - (ovCxPx - rPx);
                const oi = (outY * side + outX) * 4;
                out[oi] = Math.round(ov[vi] * va + out[oi] * (1 - va));
                out[oi + 1] = Math.round(ov[vi + 1] * va + out[oi + 1] * (1 - va));
                out[oi + 2] = Math.round(ov[vi + 2] * va + out[oi + 2] * (1 - va));
              }
            }
          }
        }
      }
      return out;
    },
  };
  // for the checks: the renderer behind a pane, from its canvas (document.querySelector('canvas.pat-gl').__pgl)
  Object.defineProperty(glCanvas, '__pgl', { value: api, configurable: true });
  return api;
}
