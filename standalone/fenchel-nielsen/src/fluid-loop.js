// fluid-loop.js — Fluid & Jets simulation orchestration, perf spans, and policy-free quality knobs.
//
// Extracts Fluid/Jets state and per-frame stepping out of `page.js` behind an explicit deps object.
// Registers granular `perf.js` spans (`fluid.domain`, `jets.feed`, `fluid.splat`, `fluid.pressure`,
// `fluid.advect`, `fluid.render`) + `fboPasses` counter and policy-free `knobs.js` hooks whose
// defaults preserve exact existing rendering and simulation behavior.

import { buildFluidDomain, domainShapeKey, foldPoint, picToDomMatrix, picToDomBefore, picToDomBeforeExact, strokeSplats, starterSplats } from './fluid-domain.js';
import { euclidSubtype } from './euclid-chart.js';
import { createFluidGL, SPARK_EMITTERS, SPECK_N } from './fluid-gl.js';
import { MULTISCALE_DEFAULT } from './fluid-quality.js';
import { buildJets, carryJets, easeJets, jetPackets, jetRadius, setJetLook, TUNE as JET_TUNE, JET_ENGINE } from './jets.js';
import { untwistRgb } from './color-sym.js';
import { buildRays, rayPackets, rayPlan, stepRays, travellersAt, RAY_TUNE, RAY_ENGINE } from './geodesics.js';
import { buildWaves, carryWaves, stepWaves, dropsAt, waveAt, groundPoint, WAVE_TUNE } from './waves.js';
import { createWavesGL } from './waves-gl.js';
import { fromDisc, mul, inv, apply, unitPt, dist } from './hyp.js';
import { perf as defaultPerf } from './perf.js';
import { defineFlag, flag } from './flags.js';
import { defineKnob, knob, knobDefs, onKnobsChange } from './knobs.js';
import { request as defaultRequest, later as defaultLater, cancelLater as defaultCancelLater } from './loop.js';
import { speedAfter, swipeGain } from './swipe-force.js';
import { PICK, canPick, pickBegin, pickRead, pickDrop, inkFor, isDim, sparkTint } from './paint-pick.js';

defineFlag('fluid.deferSliderDomain', true, { desc: 'Pace fluid domain and jets rebuilds during continuous slider drag, snapping immediately at rest' });
defineFlag('fluid.sliderDomainSlack', true, { desc: 'Run deferred slider domain, jets, and fold-LUT rebuilds in 2 post-frame slack slices via loop.later() after handover' });
defineFlag('fluid.coalescePaint', true, { desc: 'Coalesce high-rate pointermove paint events to one strokeSplats call per pointer per frame' });

const SLIDER_DOMAIN_STRIDE = 4;
const SLIDER_SLACK_STRIDE = 6;
const NOOP_GPU = () => {};
const DARK_FLUID_INK = [0.04, 0.05, 0.09];
const JET_HOT = JET_TUNE.hot;      // (how white the ink of a jet's flash is on a dark ground: jets.js, TUNE.hot)
// The specks afloat in the Jets (his note of Sat 5 Dec 2026, 17:22; fluid-gl.js, setSpecks). On a dark ground a speck
// is a warm white that glints; on a light one white would not show, and it is a dark grain, with no ring to its glint.
const SPECK_NIGHT = { tint: [1, 0.97, 0.86], rest: 0.7, halo: 0.3 };
const SPECK_DAY = { tint: [0.13, 0.11, 0.08], rest: 0.7, halo: 0 };
/** A speck's radius is held between these, in the surface's units (a pixel or so at the middle of the picture, and two): a rosette's nozzle is wide, a small triangle's is fine. */
const SPECK_LEAST = 0.006, SPECK_MOST = 0.0125;
/**
 * How many specks a surface has (a part counts: fluid-gl.js): TUNE.specks to a unit of the area of the piece the ink
 * is kept on, which is the whole of a hyperbolic surface and one of a flat pattern's equal pieces. Every copy of
 * that piece in the picture shows them, so the picture has as many to a unit of area on any surface.
 */
/**
 * The pencil in the Jets paints narrower than in the Fluid print: 0.7 of that brush (his note of Sun 6 Dec 2026,
 * 07:08, on 4∗2: "when I edit the jets, the splotches I give are too large. Make them smaller, like maybe, maybe
 * make them, uh, thirty percent smaller").
 */
export const JETS_PEN = 0.7;

export function speckCount(domain, perArea = JET_TUNE.specks) {
  if (!domain || domain.kind === 'S' || !(perArea > 0)) return 0;
  let area = Number.isFinite(domain.area) && domain.area > 0 ? domain.area : 2.5;
  if (domain.kind === 'E') {
    // (a rosette's fluid is the round middle of its square)
    if (domain.rosette) area = Math.PI * 0.25 * domain.rosette.fade * domain.rosette.fade * area;
    area /= Math.max(1, Array.isArray(domain.syms) ? domain.syms.length : 1);
  }
  return Math.max(0.35, Math.min(SPECK_N, perArea * area));
}

function readRealNow() {
  if (typeof globalThis !== 'undefined' && typeof globalThis.__perfRealNow === 'function') {
    return globalThis.__perfRealNow();
  }
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function domainTopologyKey(m, shapeKey) {
  if (!m || !shapeKey) return '';
  if (m.kind === 'H') {
    const p1 = shapeKey.indexOf('|');
    const p2 = p1 >= 0 ? shapeKey.indexOf('|', p1 + 1) : -1;
    const p3 = p2 >= 0 ? shapeKey.indexOf('|', p2 + 1) : -1;
    return p3 >= 0 ? shapeKey.slice(0, p3) : shapeKey;
  }
  if (m.kind === 'E') {
    if (m.euclid && m.st) return 'E|' + String(m.st.key || '');
    return 'E|' + (m.st && Array.isArray(m.st.pair) ? m.st.pair.join(',') : '');
  }
  return shapeKey;
}

function hsvToRgb(h, s, v) {
  const x = (((h % 1) + 1) % 1) * 6;
  const i = Math.floor(x), f = x - i;
  const p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
  if (i === 0) return [v, t, p];
  if (i === 1) return [q, v, p];
  if (i === 2) return [p, v, t];
  if (i === 3) return [p, q, v];
  if (i === 4) return [t, p, v];
  return [v, p, q];
}

/** Map a point from a prior frame's picture coordinates (`prevPt` under `prevPic`) into the current picture (`curPic`). */
function mapHeldPrevPt(m, domain, prevPt, prevPic, curPic) {
  if (!m || !domain || !prevPt || !prevPic || !curPic || prevPic.kind !== curPic.kind) return null;
  const before = picToDomBefore(curPic, prevPic, domain);
  if (!before) return null;
  if (curPic.kind === 'H') {
    const pPrev = prevPt.p || (prevPt.z ? fromDisc(prevPt.z[0], prevPt.z[1]) : null);
    if (!pPrev) return null;
    const q = apply(before.M, pPrev);
    const pNow = unitPt(apply(inv(curPic.M), q));
    if (!pNow || !pNow.every(Number.isFinite) || !(pNow[2] >= 1) || pNow[2] > 1e4) return null;
    const k = 1 / (1 + pNow[2]);
    return { p: pNow, z: [pNow[0] * k, pNow[1] * k] };
  }
  if (curPic.kind === 'E') {
    const pPrev = prevPt.p || (prevPt.z ? [prevPt.z[0], prevPt.z[1], 1] : null);
    if (!pPrev) return null;
    const w = apply(before.Vi, pPrev);
    const pNow = apply(m.st.view, w);
    if (!pNow || !Number.isFinite(pNow[0]) || !Number.isFinite(pNow[1])) return null;
    return { p: [pNow[0], pNow[1], 1], z: [pNow[0], pNow[1]] };
  }
  if (curPic.kind === 'S') {
    const pPrev = prevPt.p;
    if (!pPrev || pPrev.length < 3) return null;
    const A = curPic.view, B = before.view;
    if (!A || !B) return null;
    const q0 = B[0] * pPrev[0] + B[3] * pPrev[1] + B[6] * pPrev[2];
    const q1 = B[1] * pPrev[0] + B[4] * pPrev[1] + B[7] * pPrev[2];
    const q2 = B[2] * pPrev[0] + B[5] * pPrev[1] + B[8] * pPrev[2];
    const r0 = A[0] * q0 + A[1] * q1 + A[2] * q2;
    const r1 = A[3] * q0 + A[4] * q1 + A[5] * q2;
    const r2 = A[6] * q0 + A[7] * q1 + A[8] * q2;
    const len = Math.hypot(r0, r1, r2);
    if (!(len > 1e-9)) return null;
    const pNow = [r0 / len, r1 / len, r2 / len];
    return { p: pNow, z: [pNow[0], pNow[1]] };
  }
  return null;
}

function paintPtDist(kind, a, b) {
  if (!a || !b || !a.p || !b.p) return 0;
  if (kind === 'H') return dist(a.p, b.p);
  if (kind === 'S') return Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]);
  return Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]);
}

/**
 * Create the Fluid & Jets controller.
 *
 * `deps`:
 *   canvas, stage2, fluidBarEl, fluidBtns
 *   getModel(), getPrintKind(), getChartKind(), getUhpAngle(), isDark(), isShown2(), isDecomposing()
 *   getProgramme()?   what the Jets' engine is fed while getPrintKind() says `jets`: `jets` (where there is none),
 *                     or `rays`, the Geodesics print (geodesics.js); or `waves`, the Ripples print (waves.js), which
 *                     has the Jets' place on the page and a renderer of its own (waves-gl.js): the engine rests
 *   getDisc(), hush(), hitAt(p, unit), choose(item), promote(item)
 *   onSetPrint(kind), onPaneOff(), request(reason?), perf?
 */
export function createFluidLoop(deps) {
  const perf = deps.perf || defaultPerf;
  const reqFrame = deps.request || defaultRequest;
  const scheduleLater = typeof deps.later === 'function'
    ? deps.later
    : (typeof window !== 'undefined' ? defaultLater : null);
  const unscheduleLater = typeof deps.cancelLater === 'function'
    ? deps.cancelLater
    : (typeof window !== 'undefined' ? defaultCancelLater : null);
  const stage2 = deps.stage2 || null;
  const fluidBarEl = deps.fluidBarEl || null;
  const fluidBtns = deps.fluidBtns || [];

  // Shared Fluid & Jets state
  let fluidMode = 'draw';
  // The Jets can be drawn on too (his note of Fri 4 Dec 2026, 14:49: "when I have the jets view, I should also have a
  // way to turn on the drawing mode where I can draw on the jets"). They open as they did, a finger sliding the picture
  // (his ask for them: "I can use my finger to navigate on the orbifold"), and the Fluid print's pencil stands in
  // their picture, not pressed. Each print keeps its own choice.
  // The pencil is one small key, on or off (his notes of that evening, 20:17 and 22:37: "a single, small icon with a
  // pencil. And when I select it, it lets me draw"; "a little draw icon which can be active or inactive"): `fluidBtns`
  // is that one key (data-fluid-toggle), which says `draw` while it is pressed. A bar of two, Draw and Pan, stood
  // there until then, and a list of keys that each name a mode (data-fluid-mode) is still understood.
  let jetsMode = 'pan';
  const inkMode = () => (deps.getPrintKind() === 'jets' ? jetsMode : fluidMode);
  /** How wide the pencil paints, of the Fluid print's own brush: in the Jets, JETS_PEN of it. */
  const penScale = () => (deps.getPrintKind() === 'jets' ? JETS_PEN : 1);
  // The look of the Jets (jets.js, JET_LOOKS): `glow`, flashes of ink that fade, or `fill`, even ink that stays (his
  // notes of Sat 5 Dec 2026: "find a way to improve contrast and keep it aesthetically pleasing. Maybe I need to add a
  // control"; "when I click, there are bright flashes of light, and then it fades out, so I want this kind of
  // contrast"). The page opens with `glow`. A key in the Jets' picture, a disc half lit, went to `fill` and back for
  // an hour of that day, until his note of 10:45: "I actually like the new one, the contrast ... I can get rid of
  // that control and just keep the new setting". An address that says jets=fill still opens the even look, and
  // fn.setJetsLook sets either. The look is the page's, not one surface's: it stays while surfaces and prints change.
  let jetsLook = setJetLook('glow');
  let jetsViscosity = 0.5;
  // Whether a zoom adds eddies of its own (his note of Tue 8 Dec 2026: "Currently it's multiscale ... get a checkbox
  // next [to the] viscosity setting that's enabled by default ... when I uncheck the checkbox it uses a single scale,
  // and when I zoom in, instead of adding more turbulence, I just get nice flowing lines"). Like the viscosity it is
  // the page's, not one surface's: it stays while surfaces and prints change. What one scale is: fluid-quality.js,
  // ONE_SCALE. How the page opens, since his word of that evening ("make "not multiscale" the default"): at one
  // scale (MULTISCALE_DEFAULT).
  let jetsMultiscale = MULTISCALE_DEFAULT;
  let fluidDomain = null;
  let fluidDomainKey = '';
  let fluidDomainTopo = '';
  let fluidOverlayDirty = true;
  let fluidNeedsRender = true;
  let jetSet = null;
  let jetClock = 0;
  const paintShines = new Map();
  let shineListDirty = false;
  const syncPaintShine = (now) => {
    if (typeof fluidGL.setPaintShine !== 'function') return;
    if (paintShines.size === 0 && !shineListDirty) return;
    const out = [];
    const disc = deps.getDisc ? deps.getDisc() : null;
    const r = disc ? disc.rect() : null;
    const W = r && r.width > 0 ? r.width : 1;
    const H = r && r.height > 0 ? r.height : 1;
    for (const [pid, s] of paintShines) {
      const age = (now - s.t) * 0.001;
      if (!(age >= 0 && age <= 0.45) || !(s.lx >= 0 && s.lx <= W && s.ly >= 0 && s.ly <= H)) {
        paintShines.delete(pid);
        shineListDirty = true;
        continue;
      }
      const strength = s.strength * Math.exp(-age / 0.16);
      if (strength < 0.04) { paintShines.delete(pid); shineListDirty = true; continue; }
      out.push({ u: s.lx / W, v: 1 - s.ly / H, radUv: s.radUv, strength, r: s.rgb[0], g: s.rgb[1], b: s.rgb[2] });
      shineListDirty = true;
    }
    if (out.length === 0) shineListDirty = false;
    fluidGL.setPaintShine(out);
  };
  const notePaintShine = (pid, lx, ly, rgb, isTap = false) => {
    if (!Array.isArray(rgb) || !Number.isFinite(lx) || !Number.isFinite(ly)) return;
    const disc = deps.getDisc ? deps.getDisc() : null;
    const r = disc ? disc.rect() : null;
    const side = Math.min((r && r.width) || 600, (r && r.height) || 600);
    const radUv = Math.max(0.025, Math.min(0.085, 22 / Math.max(120, side)));
    paintShines.set(pid, { lx, ly, rgb, radUv, strength: isTap ? 1.25 : 1.05, t: readRealNow() });
    shineListDirty = true;
  };
  // The Geodesics print (geodesics.js; his note of Tue 8 Dec 2026, 22:40) is drawn by the Jets' engine and has what
  // goes with it: the ground, the windows of a zoom, the shutter (not the pencil: pencilHere). To this file it IS the Jets
  // (deps.getPrintKind() says `jets` for it), with another programme: what is laid in the fluid in a frame, and
  // the fluid's own numbers. `jetSet` is then a set of rays (buildRays), which has no jets and no wells.
  const isRays = () => typeof deps.getProgramme === 'function' && deps.getProgramme() === 'rays';
  // The Ripples print (waves.js; his note of Wed 9 Dec 2026, 09:14: "Add a new pattern called "Ripples" ... have a
  // simulation of water ... pebbles are periodically dropped, and the lines spread") has the Jets' place on the page
  // too: the fluid's ground (its walls, its lattice, its group), the picture's own motion, the marks over it. It is
  // not drawn by the fluid: a ring is worked out, not simulated, and waves-gl.js draws it on a canvas of its own.
  // Under this programme the fluid's engine is neither shown nor handed a ground, and `jetSet` is a set of pebbles
  // (buildWaves).
  const isWaves = () => typeof deps.getProgramme === 'function' && deps.getProgramme() === 'waves';
  // His note of Wed 9 Dec 2026, 12:34: "The new, uh, geodesics visualization still has the pen button. The pen button
  // should only work for, um, should only activate with jets. Uh, otherwise, uh, remove it". The Geodesics came with
  // the Jets' pencil, as with the rest of the engine. The pencil is the Jets' own now, as the Ripples never had one:
  // under another programme its key is away (syncFluidUI) and nothing can press it (setFluidMode). A pick of a print
  // and a load both put the pencil down (applyOnPrintChange, applyOnLoad), so the mode is `pan` on arrival and stays
  // so. (The plain Fluid print, which an address still opens, is a picture to draw on: its programme reads as the
  // Jets' and it keeps its pencil.)
  const pencilHere = () => !isRays() && !isWaves();
  /** For the checks and for stills: the Ripples' clock stands at a moment that was asked for (fn.waves().seek). */
  let wavesHeld = false;
  const buildSet = (m, domain) => (isWaves()
    ? buildWaves(m, domain, null, jetSet && jetSet.waves ? jetSet : null)
    : isRays() ? buildRays(m, domain, null, jetSet && jetSet.rays ? jetSet : null) : buildJets(m, domain));
  /** A new set takes the old one's place: the jets keep their strength (jets.js), the travellers and the pebbles their time. */
  const carrySet = (prev, next) => {
    if (next && next.waves) return carryWaves(prev, next);
    const out = carryJets(prev, next);
    if (out && out.rays && prev && prev.rays && prev.kind === out.kind) out.phase = prev.phase || 0;
    return out;
  };

  // Fluid shutter state (his note of Fri 4 Dec 2026: motion blur on scroll in Fluid & Jets)
  let fluidWas = null;
  let lastShutHold = null;
  let lastRenderedShut = false;
  const fluidShutLog = { shut: 0, apart: 0, most: 8 };
  const SHUT_MOST = { top: 8, least: 3, late: 0, fine: 0, wait: 240 };

  // Active zoom gesture tracking: hold SIM/DYE grid resizes and zoomGL FBO reseeds steady during
  // continuous pinch/wheel zoom, then settle crisply 160 ms after zoom stops.
  const ZOOM_SETTLE_MS = 160;
  let lastSeenZoom = null;
  let lastZoomAt = -1e9;
  let zoomSettleTimer = 0;

  // Slider domain pacing state (eliminates per-frame heavy rebuild storms during continuous scrub)
  let stepFrame = 0;
  let lastDomainRebuildFrame = -999;
  let lastDomainKeyChangeFrame = -999;
  let lastSeenDomainKey = '';
  let deferredDomainPending = false;
  let pendingOldPicToDom = null;
  let stagedRebuild = null;
  let slackQueued = false;
  let pendingSlackMs = 0;
  let slackSlices = 0;
  let slackTotalMs = 0;
  let slackMaxMs = 0;
  let lastUiKey = '';

  // Step-rate cadence state (for fluid.stepRate === 2; default 1 steps every frame identically)
  let stepTick = 0;
  let accumDt = 0;

  // Continuous C2 motion-surrogate envelope in [0, 1]: instant ramp on fast scroll/drag/wheel/zoom,
  // smooth C2 quintic settle back to 0 over ~220 ms at rest so PDE quality restores with zero pop.
  const MOTION_SETTLE_MS = 220;
  let motionEnv = 0;
  let motionPeak = 0;
  let motionRestMs = 0;
  let lastFramePx = 0;

  // Paint stroke state
  const paintHue = new Map();
  const pendingPaintMoves = new Map();
  // Active held pointers in Draw mode: project screen coordinates through the moving view each frame
  // so holding a pen/finger stationary during Play or coast paints a continuous trail on the surface.
  const heldPaint = new Map();
  let nextPaintHue = 0.08;
  let paintStrokeCount = 0;
  let paintSplatCount = 0;
  let paintRadius = 0;            // (the radius of the splats the pencil laid last, for the checks)
  let paintForce = 1;             // (how hard the pencil pushed last, of a stroke at the reference speed: swipe-force.js)
  let paintSpeed = null;          // (and the hand's speed it was taken from, pixels a second)
  // In the Jets a stroke takes its colour from the picture where it begins (his note of Mon 7 Dec 2026, 22:11;
  // paint-pick.js). A stroke's record in paintHue has `pick` while its colour is on its way, and `ink` once it has
  // one: the whole stroke is of that ink then.
  let pickCount = 0;              // (how many strokes took their colour from the picture, for the checks)
  let pickSeen = null;            // (the colour the last of them found there, and the ink it painted with)
  let pickInk = null;
  let pickLate = 0;               // (how many found none: beyond the picture, or no answer in time. They were drawn as strokes were)
  let paintLast = null;           // (the ink of the last piece the pencil laid)
  let paintSpark = null;          // (the colour of the sparks that piece threw: none where it threw none)

  function fluidStrokeRgb(entry, advance = false) {
    if (entry && entry.ink) return entry.ink;
    if (entry && entry.dark) return DARK_FLUID_INK;
    let hue = entry ? entry.hue : nextPaintHue;
    if (advance) {
      hue = (hue + 0.008) % 1;
      if (entry) entry.hue = hue;
    }
    return hsvToRgb(hue, 0.88, 0.95);
  }

  // Register perf stages upfront so column-major Float64Arrays are preallocated once
  const spanDomain = perf.registerStage('fluid.domain');
  const spanDomainSlack = perf.registerStage('fluid.domain.slack');
  const spanJetsFeed = perf.registerStage('jets.feed');

  // Policy-free drsScale override cache (zero per-frame allocations)
  let drsOverride = null;
  const refreshDrsOverride = () => {
    const d = knobDefs()['fluid.drsScale'];
    drsOverride = d && (d.isForced || d.value !== d.def) ? d.value : null;
  };

  const getKnobForGl = (name) => {
    if (name === 'fluid.drsScaleOverride') return drsOverride;
    return knob(name);
  };

  const fluidGL = createFluidGL(deps.canvas, {
    perf,
    getKnob: getKnobForGl,
  });
  const wavesGL = createWavesGL(deps.canvas);
  /** Whether what draws this print is up: the fluid's engine, or under the Ripples their own renderer. */
  const engineLive = () => (isWaves() ? wavesGL.isActive() : fluidGL.isActive());
  /** One of the two is shown, or neither. */
  const showEngine = (on) => {
    const waves = !!on && isWaves();
    wavesGL.setVisible(waves);
    fluidGL.setVisible(!!on && !waves);
  };

  // Register policy-free Fluid quality knobs (defaulting to exact current device values)
  const glInitStats = fluidGL.stats();
  const baseIters = glInitStats.pressureIters;
  const isPhoneGl = !!glInitStats.isPhone;
  defineKnob('fluid.pressureIters', [14, 10, 8, 6, 5, 4], baseIters);
  defineKnob('fluid.dyeAdvect', ['maccormack', 'semilag'], 'maccormack');
  defineKnob('fluid.displayFilter', ['catmull', 'bilinear'], 'catmull');
  defineKnob('fluid.shutterTaps', [8, 6, 4, 2, 0], 8);
  defineKnob('fluid.stepRate', [1, 2], 1);
  defineKnob('fluid.drsScale', [1, 0.85, 0.75, 0.62, 0.5], 1);
  refreshDrsOverride();
  onKnobsChange((changed) => {
    if ('fluid.drsScale' in changed) refreshDrsOverride();
  });

  const isFluidPrint = () => {
    const k = deps.getPrintKind();
    return k === 'fluid' || k === 'jets';
  };

  const isJetsOn = () => deps.getPrintKind() === 'jets' && !!fluidDomain && !!jetSet && (jetSet.jets.length > 0 || (jetSet.wells && jetSet.wells.length > 0) || (!!jetSet.rays && jetSet.rays.length > 0) || (!!jetSet.waves && jetSet.sites.length > 0));

  function syncFluidUI() {
    const printKind = deps.getPrintKind();
    const isFluid = isFluidPrint() && !!fluidDomain;
    const isJets = isFluid && printKind === 'jets';
    const curMode = inkMode();
    lastUiKey = `${printKind}|${isFluid ? 1 : 0}|${curMode}`;
    if (stage2) {
      stage2.dataset.print = printKind;
      stage2.dataset.fluidMode = curMode;
      // (which of the two canvases shows: page.css)
      stage2.dataset.programme = isJets && typeof deps.getProgramme === 'function' ? deps.getProgramme() : '';
    }
    if (fluidBarEl) fluidBarEl.hidden = !isFluid || !pencilHere();          // (the Jets have the pencil too, not pressed until it is; the Geodesics and the Ripples have none)
    for (const b of fluidBtns) {
      b.setAttribute('aria-pressed', String(b.dataset.fluidMode === curMode));
      if (b.dataset.fluidToggle === undefined) continue;
      const says = curMode === 'draw' ? 'Drawing: a drag paints.' : 'Draw: a drag slides the picture now.';
      b.title = `${says} Tap to ${curMode === 'draw' ? 'slide the picture instead' : 'paint with it instead'}.`;
      b.setAttribute('aria-label', `${says} Press to ${curMode === 'draw' ? 'slide the picture instead' : 'paint with it instead'}.`);
    }
    const c2 = deps.canvas;
    if (c2) {
      c2.setAttribute(
        'aria-label',
        isJets && isWaves()
          ? 'The pattern, ripples: a pebble falls on each special place of the surface in turn, and its rings spread over the water at one speed, in the colour of that kind of place. Drag to slide it. With the scissors on, tap a feature to choose it.'
          : isJets && isRays()
          ? 'The pattern, geodesics: from every special point of the surface travellers set out along straight lines, each laying a thread of ink that fades. Drag to slide it. With the scissors on, tap a feature to choose it.'
          : isJets
          ? (jetsMode === 'draw'
            ? 'The pattern, jets: every feature of the surface streams ink into a fluid simulation. Drag to paint more of it. With the scissors on, tap a feature to choose it.'
            : 'The pattern, jets: every feature of the surface streams ink into a fluid simulation. Drag to slide it. With the scissors on, tap a feature to choose it.')
          : isFluid
          ? (fluidMode === 'draw'
            ? 'The pattern, fluid simulation. Drag to paint symmetric fluid on the surface. With the scissors on, tap a feature to choose it.'
            : 'The pattern, fluid simulation. Drag to slide it. With the scissors on, tap a feature to choose it.')
          : 'The pattern. Drag to slide it. With the scissors on, tap a collar or a belt to choose that feature.',
      );
    }
  }

  /**
   * The engine's numbers under the Jets, on this domain. A rosette's plane has no ground to fill: it is dark where no
   * ink has come, and its ink thins out towards the edge of its fluid. A seep would lay a dim floor all the way to
   * that edge and draw it as a line.
   */
  const jetEngineFor = (domain) => (isRays()
    // (the Geodesics: a fluid that stands still, and one scale. Neither the Viscosity nor the Multiscale box is its.)
    ? { ...RAY_ENGINE, multiscale: false }
    : domain && (domain.rosette || domain.hasFunnel)
    ? { ...JET_ENGINE, viscosity: jetsViscosity, multiscale: jetsMultiscale, seep: 0, dyeOnly: false }
    : { ...JET_ENGINE, viscosity: jetsViscosity, multiscale: jetsMultiscale, dyeOnly: false });
  /** What the Fluid print is told beyond its own numbers: the two things the list of prints sets for every ink. */
  const fluidTuning = () => ({ viscosity: jetsViscosity, multiscale: jetsMultiscale, dyeOnly: false });

  /** Set normalized fluid/jets viscosity in [0, 1] (default 0.5). */
  function setViscosity(v) {
    const next = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.5;
    jetsViscosity = next;
    JET_ENGINE.viscosity = next;
    if (isFluidPrint()) {
      fluidGL.setTuning(deps.getPrintKind() === 'jets' ? jetEngineFor(fluidDomain) : fluidTuning());
      fluidNeedsRender = true;
      reqFrame('jets-viscosity');
    }
    return jetsViscosity;
  }

  function getViscosity() {
    return jetsViscosity;
  }

  /**
   * Whether the windows that follow a zoom make eddies of their own (true, as they did before there was a choice),
   * or the picture has one scale. The ink that is in the picture stays, and goes on under the new rule.
   */
  function setMultiscale(on) {
    jetsMultiscale = typeof on === 'boolean' ? on : MULTISCALE_DEFAULT;
    if (isFluidPrint()) {
      fluidGL.setTuning(deps.getPrintKind() === 'jets' ? jetEngineFor(fluidDomain) : fluidTuning());
      fluidNeedsRender = true;
      reqFrame('jets-multiscale');
    }
    return jetsMultiscale;
  }

  function getMultiscale() {
    return jetsMultiscale;
  }

  /**
   * The Ripples' colours: `kind`, one for each kind of feature (how the page opens), or `own`, every feature its
   * own (waves.js, WAVE_TUNE.inks). The page's, like the viscosity: it stays while surfaces and prints change. The
   * rings that are in the water take the new colours at once.
   */
  function setWaveInks(mode, quiet = false) {
    const next = mode === 'own' ? 'own' : 'kind';
    if (next !== WAVE_TUNE.inks) {
      WAVE_TUNE.inks = next;
      const m = deps.getModel();
      if (isWaves() && fluidDomain && m) { jetSet = carrySet(jetSet, buildSet(m, fluidDomain)); fluidNeedsRender = true; if (!quiet) reqFrame('wave-inks'); }
    }
    return WAVE_TUNE.inks;
  }
  const getWaveInks = () => (WAVE_TUNE.inks === 'own' ? 'own' : 'kind');

  /** Put a look of the Jets on (`glow` or `fill`). The ink that is in the picture stays, and goes on under the new rule. */
  function setJetsLook(name, quiet = false) {
    const next = name === 'fill' ? 'fill' : 'glow';
    if (next !== jetsLook || JET_TUNE.flash !== (next === 'glow' ? 1 : 0)) {
      jetsLook = setJetLook(next);
      if (deps.getPrintKind() === 'jets') { fluidGL.setTuning(jetEngineFor(fluidDomain)); fluidNeedsRender = true; reqFrame('jets-look'); }
    }
    syncFluidUI();
    if (!quiet && deps.onJetsLook) deps.onJetsLook(jetsLook);
    return jetsLook;
  }

  function setFluidMode(mode) {
    if (mode !== 'draw' && mode !== 'pan') return;
    if (!pencilHere() && mode === 'draw') return;                           // (water takes no ink, and the Geodesics have no pencil)
    if (mode === inkMode()) { syncFluidUI(); return; }
    if (deps.getPrintKind() === 'jets') jetsMode = mode; else fluidMode = mode;
    const disc = deps.getDisc ? deps.getDisc() : null;
    if (mode === 'draw') { if (disc) disc.stop(); }
    else { forgetPicks(); paintHue.clear(); pendingPaintMoves.clear(); heldPaint.clear(); }
    syncFluidUI();
    reqFrame('fluid-mode');
  }

  for (const b of fluidBtns) b.addEventListener('click', () => setFluidMode(b.dataset.fluidToggle !== undefined ? (inkMode() === 'draw' ? 'pan' : 'draw') : b.dataset.fluidMode));

  function captureOldPicToDom() {
    const m = deps.getModel();
    if (!isFluidPrint() || !m || m.kind !== 'H' || !fluidDomain || fluidDomain.kind !== 'H') return null;
    return picToDomMatrix(m, fluidDomain);
  }

  function cancelSliderSlack() {
    if (slackQueued && unscheduleLater) unscheduleLater('fluid.domain');
    slackQueued = false;
    stagedRebuild = null;
  }

  function clearDeferredDomain() {
    cancelSliderSlack();
    deferredDomainPending = false;
    pendingOldPicToDom = null;
  }

  function runSliderSlackSlice() {
    slackQueued = false;
    const m = deps.getModel();
    if (!isFluidPrint() || !engineLive() || !m || !fluidDomain || fluidDomain.kind !== m.kind) {
      clearDeferredDomain();
      return false;
    }

    const tSlack0 = readRealNow();
    perf.startSpan(spanDomainSlack);
    try {
      // Slice 1 (after Frame N handover): pure CPU domain + picToDom build, then yield so
      // Slice 1b (buildJets when in Jets mode) and Slice 2 (WebGL remap + LUT bake + commit)
      // each stay well inside a single 120 Hz touch slack window on mobile CPUs.
      if (!stagedRebuild) {
        const nextKey = domainShapeKey(m);
        if (nextKey === fluidDomainKey) {
          clearDeferredDomain();
          return false;
        }
        const nextTopo = domainTopologyKey(m, nextKey);
        if (nextTopo !== fluidDomainTopo) {
          stagedRebuild = null;
          return false;
        }
        const next = buildFluidDomain(m);
        if (!next) {
          fluidDomain = null;
          fluidDomainKey = nextKey;
          fluidDomainTopo = '';
          jetSet = null;
          clearDeferredDomain();
          showEngine(false);
          syncFluidUI();
          return false;
        }
        const printKind = deps.getPrintKind();
        let newPicToDom = null;
        if (fluidDomain.kind === 'H' && next.kind === 'H') {
          newPicToDom = picToDomMatrix(m, next);
        }
        stagedRebuild = {
          domain: next,
          key: nextKey,
          topo: nextTopo,
          newPicToDom,
          jets: null,
          needsJets: printKind === 'jets',
        };
        slackQueued = true;
        return true;
      }

      // Slice 1b (Jets only): build new jet packets on its own slack turn so buildFluidDomain + buildJets never stack.
      if (stagedRebuild.needsJets) {
        stagedRebuild.needsJets = false;
        if (deps.getPrintKind() === 'jets') {
          stagedRebuild.jets = buildSet(m, stagedRebuild.domain);
        }
        slackQueued = true;
        return true;
      }

      // Slice 2 (after Frame N+1 handover): upload & remap GL domain and atomically commit state.
      const staged = stagedRebuild;
      stagedRebuild = null;
      if (!fluidDomain || fluidDomain.kind !== staged.domain.kind || fluidDomainTopo !== staged.topo) {
        return false;
      }
      const prevHadDomain = !!fluidDomain;
      const effectiveOldPicToDom = pendingOldPicToDom;
      let remapM = null;
      if (
        fluidDomain.kind === 'H' &&
        staged.domain.kind === 'H' &&
        effectiveOldPicToDom &&
        effectiveOldPicToDom.M &&
        staged.newPicToDom &&
        staged.newPicToDom.M
      ) {
        remapM = mul(effectiveOldPicToDom.M, inv(staged.newPicToDom.M));
      }
      fluidDomain = staged.domain;
      fluidDomainKey = staged.key;
      fluidDomainTopo = staged.topo;
      lastDomainRebuildFrame = stepFrame;
      const printKind = deps.getPrintKind();
      if (!isWaves()) {
        fluidGL.setTuning(printKind === 'jets' ? jetEngineFor(staged.domain) : fluidTuning());
        fluidGL.setDomain(staged.domain, { preserve: true, remapM, burst: printKind === 'fluid' });
      }
      jetSet = printKind === 'jets' ? carrySet(jetSet, staged.jets || buildSet(m, staged.domain)) : null;
      fluidNeedsRender = true;
      const nextUiKey = `${printKind}|${isFluidPrint() && !!fluidDomain ? 1 : 0}|${inkMode()}`;
      if (!prevHadDomain || nextUiKey !== lastUiKey) syncFluidUI();

      const curKey = domainShapeKey(m);
      if (curKey !== staged.key) {
        deferredDomainPending = true;
        pendingOldPicToDom = staged.newPicToDom || captureOldPicToDom();
      } else {
        deferredDomainPending = false;
        pendingOldPicToDom = null;
      }
      reqFrame('fluid-domain-slack');
      return false;
    } finally {
      perf.endSpan(spanDomainSlack, NOOP_GPU);
      const dtSlack = Math.max(0, readRealNow() - tSlack0);
      pendingSlackMs += dtSlack;
      slackSlices++;
      slackTotalMs += dtSlack;
      if (dtSlack > slackMaxMs) slackMaxMs = dtSlack;
    }
  }

  function scheduleSliderSlack() {
    if (slackQueued || !scheduleLater) return;
    slackQueued = true;
    scheduleLater('fluid.domain', runSliderSlackSlice, 0.01);
  }

  function ensureFluidDomain(preserve = false, oldPicToDom = null, opts = null) {
    const m = deps.getModel();
    if (!isFluidPrint() || !m) return null;
    const nextKey = domainShapeKey(m);
    if (fluidDomainKey === nextKey && (fluidDomain || !buildFluidDomain(m))) {
      clearDeferredDomain();
      lastSeenDomainKey = nextKey;
      return fluidDomain;
    }

    const force = !!(opts && opts.force);
    const nextTopo = domainTopologyKey(m, nextKey);
    if (nextKey !== lastSeenDomainKey) {
      lastSeenDomainKey = nextKey;
      lastDomainKeyChangeFrame = stepFrame;
    }

    if (
      !force &&
      preserve &&
      flag('fluid.deferSliderDomain') &&
      fluidDomain &&
      fluidDomain.kind === m.kind &&
      fluidDomainTopo === nextTopo
    ) {
      const sinceRebuild = stepFrame - lastDomainRebuildFrame;
      const sinceChange = stepFrame - lastDomainKeyChangeFrame;
      if (flag('fluid.sliderDomainSlack') && scheduleLater) {
        if (!deferredDomainPending) {
          pendingOldPicToDom = oldPicToDom || captureOldPicToDom();
          deferredDomainPending = true;
        }
        if (!slackQueued && (sinceRebuild >= SLIDER_SLACK_STRIDE || sinceChange >= 1)) {
          scheduleSliderSlack();
        }
        return fluidDomain;
      }
      if (sinceRebuild < SLIDER_DOMAIN_STRIDE && sinceChange < 1) {
        if (!deferredDomainPending) {
          pendingOldPicToDom = oldPicToDom || captureOldPicToDom();
          deferredDomainPending = true;
        }
        return fluidDomain;
      }
    }

    const effectiveOldPicToDom = pendingOldPicToDom || oldPicToDom;
    clearDeferredDomain();

    perf.startSpan(spanDomain);
    try {
      const prev = fluidDomain;
      const next = buildFluidDomain(m);
      if (!next) {
        fluidDomain = null;
        fluidDomainKey = nextKey;
        fluidDomainTopo = '';
        jetSet = null;
        showEngine(false);
        syncFluidUI();
        return null;
      }
      let remapM = null;
      if (preserve && prev && prev.kind === 'H' && next.kind === 'H' && effectiveOldPicToDom && effectiveOldPicToDom.M) {
        const newPicToDom = picToDomMatrix(m, next);
        if (newPicToDom && newPicToDom.M) remapM = mul(effectiveOldPicToDom.M, inv(newPicToDom.M));
      }
      fluidDomain = next;
      fluidDomainKey = nextKey;
      fluidDomainTopo = nextTopo;
      lastDomainRebuildFrame = stepFrame;
      if (!engineLive()) showEngine(true);
      const printKind = deps.getPrintKind();
      if (!isWaves()) {
        fluidGL.setTuning(printKind === 'jets' ? jetEngineFor(next) : fluidTuning());
        fluidGL.setDomain(next, { preserve, remapM, burst: printKind === 'fluid' });
      }
      jetSet = printKind === 'jets' ? carrySet(jetSet, buildSet(m, next)) : null;
      fluidNeedsRender = true;
      syncFluidUI();
      return next;
    } finally {
      perf.endSpan(spanDomain, fluidGL.finishGl);
    }
  }

  /** The specks of the surface that is up: asked of the engine before each of its steps. None off the Jets, none at the lowest level of quality. */
  function feedSpecks() {
    if (typeof fluidGL.setSpecks !== 'function') return;
    const on = isJetsOn() && !isRays() && JET_TUNE.specks > 0 && !(deps.getTier && deps.getTier() >= 2);   // (the Geodesics' fluid stands still: no specks afloat)
    const n = on ? speckCount(fluidDomain) : 0;
    if (!(n > 0)) { fluidGL.setSpecks({ n: 0 }); return; }
    const look = deps.isDark && !deps.isDark() ? SPECK_DAY : SPECK_NIGHT;
    const nozzle = jetSet && jetSet.radius > 0 ? jetSet.radius : jetRadius(fluidDomain);
    const isKleinH = !!(fluidDomain && fluidDomain.kind === 'H' && deps.getChartKind && deps.getChartKind() === 'klein');
    // Klein disc magnifies the centre by 2x relative to Poincare disc: halve the hyperbolic speck radius
    // in Klein so specks on 222i, o2, 3333 match the crisp Poincare disc & *237 visual size.
    const size = isKleinH
      ? Math.max(0.0038, Math.min(0.00625, 0.5 * JET_TUNE.speckSize * nozzle))
      : Math.max(SPECK_LEAST, Math.min(SPECK_MOST, JET_TUNE.speckSize * nozzle));
    fluidGL.setSpecks({ n, life: JET_TUNE.speckLife, size, tint: look.tint, rest: look.rest, halo: look.halo });
  }

  /**
   * The specks, for the checks: `look`, what is asked of the engine; `at`, each one on the ink's grid ([u, v, its age
   * in seconds, how many times it was laid again]); `pic`, where each stands in the picture: a point of the disc in
   * the picture's own frame on a hyperbolic surface (in the copy of the fluid's piece that holds the middle of the
   * picture), a point of the plane in the lattice's frame on a flat one. Given what this said a moment ago, `off` is
   * how far each speck is now, on the surface, from the place the ink that was under it has now: the same point of
   * the picture on a hyperbolic surface, the same two numbers in the lattice's basis on a flat one (`seat`), which
   * is where the page keeps the ink when a slider reshapes the surface.
   */
  function specksState(prev = null) {
    const look = typeof fluidGL.setSpecks === 'function' ? fluidGL.setSpecks() : null;
    const at = typeof fluidGL.readSpecks === 'function' ? fluidGL.readSpecks() : [];
    const d = fluidDomain, m = deps.getModel();
    let pic = null, off = null, seat = null;
    if (d && m && at.length) {
      if (d.kind === 'H') {
        const P = picToDomMatrix(m, d);
        if (P && P.M) {
          const Pi = inv(P.M), c = d.domCenter || [0, 0], r = d.rBox || 0.96, h = d.domHalf || [r, r];
          const qs = at.map((a) => fromDisc(c[0] + (2 * a[0] - 1) * h[0], c[1] + (2 * a[1] - 1) * h[1]));
          pic = qs.map((q0) => { const q = apply(Pi, q0), k = 1 / (1 + q[2]); return [q[0] * k, q[1] * k]; });
          // (how far each one is, on the surface, from the place it had in the picture a moment ago: that place is
          // brought onto the piece as it is now, and its copies across each wall are tried too, since the same
          // place may be another copy's now)
          if (prev && Array.isArray(prev.pic)) {
            off = qs.map((q0, k) => {
              const was = prev.pic[k];
              if (!was || !(was[0] * was[0] + was[1] * was[1] < 1)) return null;
              const f = foldPoint(d, apply(P.M, fromDisc(was[0], was[1]))).q;
              const across = (g, q) => { const n0 = g[0] * q[0] + g[1] * q[1] + g[2] * q[2], n1 = g[3] * q[0] + g[4] * q[1] + g[5] * q[2]; return [n0, n1, Math.hypot(1, n0, n1)]; };
              let best = dist(q0, f);
              // (two walls deep: at a corner of the piece the same place may be the copy after next)
              for (const wall of d.walls || []) {
                const f1 = across(wall.gInv, f), d1 = dist(q0, f1);
                if (d1 < best) best = d1;
                for (const wall2 of d.walls) { const d2 = dist(q0, across(wall2.gInv, f1)); if (d2 < best) best = d2; }
              }
              return best;
            });
          }
        }
      } else if (d.kind === 'E') {
        pic = at.map((a) => [a[0] * d.e1[0] + a[1] * d.e2[0], a[0] * d.e1[1] + a[1] * d.e2[1]]);
        // (the grid may be on another basis of the same lattice from one moment to the next: a place is told in the
        // basis the surface itself gives, [e1, e2] = [v1, v2] G)
        const G = Array.isArray(d.gaussU) ? d.gaussU : [1, 0, 0, 1];
        seat = at.map((a) => [G[0] * a[0] + G[1] * a[1], G[2] * a[0] + G[3] * a[1]]);
        if (prev && Array.isArray(prev.seat)) {
          const det = G[0] * G[3] - G[1] * G[2] || 1;
          const syms = Array.isArray(d.syms) && d.syms.length ? d.syms : [{ M: [1, 0, 0, 1], t: [0, 0] }];
          off = at.map((a, k) => {
            const was = prev.seat[k];
            if (!was) return null;
            const u = (G[3] * was[0] - G[1] * was[1]) / det, v = (-G[2] * was[0] + G[0] * was[1]) / det;
            let best = Infinity;
            for (const sy of syms) {
              let du = sy.M[0] * u + sy.M[1] * v + sy.t[0] - a[0], dv = sy.M[2] * u + sy.M[3] * v + sy.t[1] - a[1];
              du -= Math.round(du);
              if (!d.frieze) dv -= Math.round(dv);
              const len = Math.hypot(du * d.e1[0] + dv * d.e2[0], du * d.e1[1] + dv * d.e2[1]);
              if (len < best) best = len;
            }
            return best;
          });
        }
      }
    }
    return { look, at, pic, seat, off, kind: d ? d.kind : null, grid: d && d.kind === 'H' ? { walls: (d.walls || []).length, c: d.domCenter || [0, 0], h: d.domHalf || [d.rBox || 0.96, d.rBox || 0.96] } : null };
  }

  function feedJets(dt) {
    // (the Ripples: the loop's clock goes on, and that is all. Nothing is laid in the fluid.)
    if (isWaves()) { if (isJetsOn()) { jetClock += dt; if (!wavesHeld) stepWaves(jetSet, dt); } return; }
    feedSpecks();
    if (!isJetsOn()) return;
    perf.startSpan(spanJetsFeed);
    try {
      jetClock += dt;
      if (isRays()) {
        // (the Geodesics: where every traveller is now, as ink alone. Nothing is carried from frame to frame.)
        stepRays(jetSet, dt, fluidDomain);
        for (const pk of rayPackets(jetSet, fluidDomain)) fluidGL.queueSplat(pk);
        return;
      }
      easeJets(jetSet, dt);
      const onLight = !!(deps.isDark && !deps.isDark());
      JET_TUNE.hot = onLight ? 0 : JET_HOT;            // (white ink would be the colour of a light ground)
      JET_TUNE.sparkDay = onLight ? 1 : 0;             // (and so would a white spark: there it is its jet's colour, deep)
      JET_TUNE.sparkOff = deps.getTier && deps.getTier() >= 2 ? 1 : 0;   // (none at the lowest level of quality: there every pass counts)
      for (const pk of jetPackets(jetSet, jetClock, dt)) fluidGL.queueSplat(pk);
    } finally {
      perf.endSpan(spanJetsFeed, NOOP_GPU);
    }
  }

  function seedFluidBurst(count = 4) {
    if (!fluidDomain) return;
    const disc = deps.getDisc();
    const pv = disc.paintView();
    const domR = fluidDomain.kind === 'H' && fluidDomain.rMaxP > 0.05 && fluidDomain.rMaxP < 0.45
      ? Math.max(0.036, Math.min(fluidDomain.splatRadius, 0.165 * fluidDomain.rMaxP))
      : fluidDomain.splatRadius;
    const splats = starterSplats(fluidDomain, count, {
      radius: Math.min(domR, (1.15 * pv.targetPx) / Math.max(1, pv.originScale)),
    });
    if (typeof fluidGL.burst === 'function') fluidGL.burst(splats);
    else for (const s of splats) fluidGL.queueSplat(s);
  }

  function fluidBurst(count = 4) {
    const m = deps.getModel();
    if (!m) return;
    if (deps.getPrintKind() !== 'fluid' && deps.onSetPrint) deps.onSetPrint('fluid');
    ensureFluidDomain(true);
    seedFluidBurst(count);
    reqFrame('fluid-burst');
  }

  function isIdentityMat3(m) {
    return !!m && m.length === 9
      && Math.abs(m[0] - 1) <= 1e-12 && Math.abs(m[4] - 1) <= 1e-12 && Math.abs(m[8] - 1) <= 1e-12
      && Math.abs(m[1]) <= 1e-12 && Math.abs(m[2]) <= 1e-12 && Math.abs(m[3]) <= 1e-12
      && Math.abs(m[5]) <= 1e-12 && Math.abs(m[6]) <= 1e-12 && Math.abs(m[7]) <= 1e-12;
  }

  function isIdentityStep(s, absFirst = true) {
    if (!s) return true;
    if (s.length === 4) {
      return Math.abs((absFirst ? Math.abs(s[0]) : s[0]) - 1) <= 1e-12
        && Math.abs(s[1]) <= 1e-12 && Math.abs(s[2]) <= 1e-12 && Math.abs(s[3]) <= 1e-12;
    }
    return s.length === 9 && isIdentityMat3(s);
  }
  const isIdentityH = (s) => isIdentityStep(s, true);
  const isIdentityE = (s) => isIdentityStep(s, false);
  const isIdentityS = (s) => isIdentityStep(s, true);

  function exactStepForPic(pic, frameMotion) {
    if (!frameMotion || !pic) return null;
    if (pic.kind === 'H') {
      if (!isIdentityH(frameMotion.deltaH)) return frameMotion.deltaH;
      if (!isIdentityH(frameMotion.S)) return frameMotion.S;
      if (!isIdentityH(frameMotion.frameAccH)) return frameMotion.frameAccH;
      return null;
    }
    if (pic.kind === 'E') {
      if (!isIdentityE(frameMotion.deltaE)) return frameMotion.deltaE;
      if (!isIdentityE(frameMotion.frameAccE)) return frameMotion.frameAccE;
      return null;
    }
    if (pic.kind === 'S') {
      const deltaS = !isIdentityS(frameMotion.deltaS) ? frameMotion.deltaS
        : (!isIdentityS(frameMotion.R) ? frameMotion.R : null);
      const hasView = frameMotion.prevView != null || deltaS != null;
      const hasPan = frameMotion.prevPeircePan != null;
      if (!hasView && !hasPan) return null;
      return {
        prevView: frameMotion.prevView || null,
        deltaS,
        prevPeircePan: frameMotion.prevPeircePan || null,
      };
    }
    return null;
  }

  function fluidShutter(pic, p, W, H, frameMotion = null) {
    lastFramePx = 0;
    const was = fluidWas, at = typeof performance !== 'undefined' ? performance.now() : 0;
    const chartKind = deps.getChartKind(), uhpAngle = deps.getUhpAngle();
    const disc = deps.getDisc ? deps.getDisc() : null;
    const zoom = disc && Number.isFinite(disc.zoom) ? disc.zoom : 1;
    const riemannView = deps.getRiemannView ? deps.getRiemannView() : null;
    const lpPanY = deps.getLpPanY ? deps.getLpPanY() : 0;
    const rvCopy = Array.isArray(riemannView) && riemannView.length === 9 ? riemannView.slice() : null;
    fluidWas = { pic, key: fluidDomainKey, chart: chartKind, uhp: uhpAngle, zoom, W, H, at, shut: false, riemannView: rvCopy, lpPanY };
    if (was && was.shut && p && !p.fresh && p.div > 0) {
      if (p.gap > p.div) {
        SHUT_MOST.fine = 0;
        if (++SHUT_MOST.late >= 2) {
          SHUT_MOST.late = 0;
          if (fluidShutLog.most > SHUT_MOST.least) {
            fluidShutLog.most = Math.max(SHUT_MOST.least, fluidShutLog.most - 2);
            SHUT_MOST.wait = Math.min(14400, 2 * SHUT_MOST.wait);
          }
        }
      } else if (++SHUT_MOST.fine >= SHUT_MOST.wait) {
        SHUT_MOST.fine = 0;
        SHUT_MOST.late = 0;
        if (fluidShutLog.most < SHUT_MOST.top) fluidShutLog.most++;
      }
    }
    const shutterCfg = typeof deps.getMotionShutter === 'function' ? deps.getMotionShutter() : 0;
    const knobCap = knob('fluid.shutterTaps');
    if (Number.isFinite(knobCap) && knobCap < 2) { lastShutHold = null; return null; }
    if (!pic || !p || !(p.openSec > 0) || !(p.stepSec > 1e-6) || shutterCfg <= 0) { lastShutHold = null; return null; }
    const exactStep = exactStepForPic(pic, frameMotion);
    if (!was && exactStep === null) { lastShutHold = null; return null; }
    const zoomDrift = was ? Math.abs(Math.log(zoom / Math.max(1e-6, was.zoom))) : 0;
    // Keep discrete un-interpolated zoom steps unblurred, while letting continuous pinch+pan run pan/rotation blur.
    const allowSimulZoomPan = exactStep !== null && zoomDrift < 0.12;
    if (was && (was.key !== fluidDomainKey || was.chart !== chartKind || was.uhp !== uhpAngle || (was.zoom !== zoom && !allowSimulZoomPan) || was.W !== W || was.H !== H)) { lastShutHold = null; return null; }
    const gapMs = was ? (at - was.at) : 0;
    // Allow single late frames up to 200 ms with clamped exposure instead of flashing an unblurred mid-scroll frame.
    // When exactStep is provided, before comes from this frame's exact step delta so startup/shader-warmup gaps stay blurred.
    if (was && exactStep === null && gapMs > 400) return null;
    let before = exactStep !== null
      ? picToDomBeforeExact(pic, was ? was.pic : null, exactStep, fluidDomain)
      : picToDomBefore(pic, was.pic, fluidDomain);
    let camPx = 0;
    if (was && pic.kind === 'E') {
      if (chartKind === 'riemann' && rvCopy && was.riemannView) {
        const A = rvCopy, B = was.riemannView;
        const tr = A[0] * B[0] + A[1] * B[1] + A[2] * B[2]
          + A[3] * B[3] + A[4] * B[4] + A[5] * B[5]
          + A[6] * B[6] + A[7] * B[7] + A[8] * B[8];
        const ang = Math.acos(Math.max(-1, Math.min(1, 0.5 * (tr - 1))));
        const rpx = (disc && typeof disc.Rpx === 'function' && disc.Rpx()) || 0.47 * Math.min(W, H);
        camPx = ang * rpx;
      } else if (chartKind === 'logpolar' && Number.isFinite(was.lpPanY)) {
        const dLp = Math.abs(lpPanY - was.lpPanY);
        const lpScaleBase = Math.max(W / (2 * Math.PI), H / 4.4);
        camPx = dLp * lpScaleBase * zoom;
      }
      if (!before && camPx > 0 && (!was.pic || !was.pic.Vi || (pic.Vi && Math.hypot(pic.Vi[2] - was.pic.Vi[2], pic.Vi[5] - was.pic.Vi[5]) < 1e-6))) {
        before = { kind: 'E', Vi: pic.Vi, travel: 0 };
      }
    }
    if (!before) { fluidShutLog.apart++; lastShutHold = null; return null; }
    if (pic.kind === 'E') {
      before = { ...before, riemannView: was ? was.riemannView : null, lpPanY: was ? was.lpPanY : lpPanY };
    }
    const gapLimitMs = Math.max(70, 3000 * p.stepSec);
    const gapScale = (exactStep === null && gapMs > gapLimitMs) ? gapLimitMs / Math.max(1, gapMs) : 1;
    const open = Math.min(2.5, (p.openSec / p.stepSec) * gapScale);
    const chartScale = (pic.kind === 'H' && chartKind === 'klein') ? 2.0 : 1.0;
    let px = 0;
    if (pic.kind === 'E' && chartKind === 'ring') {
      const Ge = disc && typeof disc.euclidGeom === 'function' ? disc.euclidGeom() : null;
      const rk = Ge && Ge.ringKappa > 0 ? Ge.ringKappa : (8 / Math.PI);
      const rMid = Ge && Ge.ringMid > 0 ? Ge.ringMid : (0.54 * ((disc && typeof disc.Rpx === 'function' && disc.Rpx()) || 0.47 * Math.min(W, H)));
      const r1 = rMid * Math.exp(((fluidDomain && fluidDomain.stripHalf) || 1.5) / rk);
      px = ((before.travel || 0) / rk) * r1 * open;
    } else {
      px = (before.travel * chartScale * (pic.kind === 'E' ? (disc && Number.isFinite(disc.scaleE) ? disc.scaleE : 1) : ((disc && typeof disc.Rpx === 'function' && disc.Rpx()) || 0.47 * Math.min(W, H))) + camPx) * open;
    }
    lastFramePx = open > 0 ? px / open : 0;
    const fastShut = !!flag('fluid.fastShutter');
    const holding = !!(frameMotion && frameMotion.holding);
    if (!(px >= (fastShut ? 1.0 : 0.75))) {
      if (
        holding
        && lastShutHold
        && lastShutHold.key === fluidDomainKey
        && lastShutHold.chart === chartKind
        && lastShutHold.uhp === uhpAngle
        && lastShutHold.zoom === zoom
        && lastShutHold.W === W
        && lastShutHold.H === H
        && lastShutHold.picKind === pic.kind
        && lastShutHold.px >= 4.0
        && (at - lastShutHold.at) <= 65
        && lastShutHold.beats < 2
      ) {
        lastShutHold.beats++;
        const decay = lastShutHold.beats === 1 ? 0.85 : 0.60;
        const holdOpen = lastShutHold.open * decay;
        const holdPx = lastShutHold.px * decay;
        lastFramePx = holdOpen > 0 ? holdPx / holdOpen : 0;
        fluidShutLog.shut++;
        fluidWas.shut = true;
        return { before: lastShutHold.before, open: holdOpen, taps: lastShutHold.taps };
      }
      lastShutHold = null;
      return null;
    }
    const cap = Number.isFinite(knobCap) ? Math.min(fluidShutLog.most, knobCap) : fluidShutLog.most;
    const taps = fastShut
      ? Math.max(2, Math.min(isPhoneGl ? Math.min(cap, 6) : cap, Math.ceil(px / 2.2)))
      : Math.max(2, Math.min(cap, Math.max(3, Math.ceil(px / 3))));
    fluidShutLog.shut++;
    fluidWas.shut = true;
    if (holding) {
      lastShutHold = { key: fluidDomainKey, chart: chartKind, uhp: uhpAngle, zoom, W, H, picKind: pic.kind, at, before, open, taps, px, beats: 0 };
    } else {
      lastShutHold = null;
    }
    return { before, open, taps };
  }

  function buildRenderOpts(W, H, dpr, picToDom, zoomVal, m, disc, extra = null) {
    return {
      W,
      H,
      dpr,
      chart: deps.getChartKind(),
      uhpAngle: deps.getUhpAngle(),
      zoom: zoomVal,
      Rpx: disc && typeof disc.Rpx === 'function' ? disc.Rpx() : undefined,
      scaleE: disc ? disc.scaleE : undefined,
      picToDom,
      dark: deps.isDark(),
      kind: m.kind,
      riemannView: deps.getRiemannView ? deps.getRiemannView() : null,
      lpPanY: deps.getLpPanY ? deps.getLpPanY() : 0,
      cellScale: deps.getCellScale ? deps.getCellScale() : 1,
      subtype: euclidSubtype(m),
      ...(extra || {}),
    };
  }

  /** What the Ripples' renderer is handed for one frame of the picture as it stands (W, H: the picture's size). */
  function wavesFrame(W, H, dpr, shut = null, pic = null) {
    const m = deps.getModel(), disc = deps.getDisc();
    return { W, H, dpr, dark: deps.isDark(), set: jetSet, domain: fluidDomain, picToDom: pic || picToDomMatrix(m, fluidDomain), view: disc.paintView(), tier: typeof deps.getTier === 'function' ? deps.getTier() : 0, shut };
  }

  /** Advance one frame of Fluid/Jets simulation & render to the WebGL2 fluid canvas. */
  function stepAndRender(stepSec, pace = null, frameMotion = null) {
    lastRenderedShut = false;
    if (!isFluidPrint() || !fluidDomain || !engineLive()) return false;
    if (!deps.isShown2()) return false;
    if (pendingSlackMs > 0 && typeof perf.addCount === 'function') {
      perf.addCount('fluidDomainSlackMs', pendingSlackMs);
      pendingSlackMs = 0;
    }
    ensureFluidDomain(true);
    if (!fluidDomain) return false;
    if (isWaves()) {
      // (the Ripples: the clock goes on by the frame's own step, and the frame is worked out whole)
      if (!jetSet || !jetSet.waves) return false;
      const m = deps.getModel(), disc = deps.getDisc(), r = disc.rect();
      const pic = picToDomMatrix(m, fluidDomain);
      const shut = fluidShutter(pic, pace, r.width, r.height, frameMotion);
      lastRenderedShut = !!shut;
      feedJets(stepSec);
      wavesGL.render(wavesFrame(r.width, r.height, Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1), shut, pic));
      fluidNeedsRender = false;
      stepFrame++;
      return true;
    }
    const m = deps.getModel();
    const disc = deps.getDisc();
    const pic = picToDomMatrix(m, fluidDomain);
    pickStep(false);
    stepHeldPaint(pic);
    flushPaintMoves();

    const r2 = disc.rect();
    const dpr2 = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    const prevZoom = lastSeenZoom;
    const curZoom = disc && Number.isFinite(disc.zoom) ? disc.zoom : 1;
    const nowZoom = readRealNow();
    if (lastSeenZoom !== null && Math.abs(curZoom - lastSeenZoom) > 1e-4) {
      lastZoomAt = nowZoom;
      clearTimeout(zoomSettleTimer);
      zoomSettleTimer = setTimeout(() => {
        zoomSettleTimer = 0;
        fluidNeedsRender = true;
        reqFrame('zoom-settle');
      }, ZOOM_SETTLE_MS + 8);
    }
    lastSeenZoom = curZoom;
    const zooming = (nowZoom - lastZoomAt) < ZOOM_SETTLE_MS;
    const shut = fluidShutter(pic, pace, r2.width, r2.height, frameMotion);
    lastRenderedShut = !!shut;

    const playing = !!(frameMotion && frameMotion.playing);
    const painting = !!(frameMotion && frameMotion.painting) || heldPaint.size > 0 || pendingPaintMoves.size > 0;
    const movingTouch = !playing && !painting && !!(frameMotion && frameMotion.movingTouch);
    const px60 = lastFramePx / Math.max(0.5, stepSec * 60);
    const zoomRate = prevZoom !== null ? Math.abs(Math.log(curZoom / Math.max(1e-6, prevZoom))) / Math.max(1e-3, stepSec) : 0;
    const velAlpha = Math.max(0, Math.min(1, (px60 - 1.5) / 8.5));
    const zoomAlpha = Math.max(0, Math.min(1, (zoomRate - 0.35) / 1.8));
    const targetAlpha = Math.max(velAlpha, zoomAlpha, movingTouch ? 0.45 : 0);
    const dtMs = Math.max(0, Math.min(100, stepSec * 1000));
    if (targetAlpha >= motionEnv) {
      motionEnv = targetAlpha;
      motionPeak = targetAlpha;
      motionRestMs = 0;
    } else if (motionPeak > 1e-4) {
      motionRestMs = Math.min(MOTION_SETTLE_MS, motionRestMs + dtMs);
      const u = Math.max(0, 1 - motionRestMs / MOTION_SETTLE_MS);
      const c2 = u * u * u * (u * (u * 6 - 15) + 10);
      motionEnv = Math.max(targetAlpha, motionPeak * c2);
      if (motionEnv < 1e-4) { motionEnv = 0; motionPeak = 0; }
    } else {
      motionEnv = 0;
    }
    const motionAlpha = flag('fluid.motionSurrogate') === false ? 0 : motionEnv;
    const tierNow = typeof deps.getTier === 'function' ? deps.getTier() : 0;
    const swipeFast = !zooming && !playing && !painting && !!(frameMotion && (frameMotion.movingTouch || frameMotion.swiping));

    const sliderActive = !!(deferredDomainPending || stagedRebuild || (stepFrame - lastDomainKeyChangeFrame) <= 8);
    const raysOn = isRays();
    const stepOpts = {
      movingTouch,
      playing,
      painting,
      motionAlpha,
      swipeFast,
      zooming,
      sliderActive,
      px60,
      tier: tierNow,
      forceStep: knob('fluid.stepRate') === 2,
      dyeOnly: raysOn,
    };
    const rate = knob('fluid.stepRate') === 2 ? 2 : 1;
    if (rate <= 1) {
      accumDt = 0;
      stepTick = 0;
      feedJets(stepSec);
      fluidGL.step(stepSec, stepOpts);
    } else {
      accumDt += stepSec;
      const runStep = (stepTick & 1) === 0;
      stepTick++;
      if (runStep) {
        const dt = accumDt;
        accumDt = 0;
        feedJets(dt);
        fluidGL.step(dt, stepOpts);
      }
    }

    syncPaintShine(readRealNow());
    fluidGL.render(buildRenderOpts(r2.width, r2.height, dpr2, pic, curZoom, m, disc, {
      zooming,
      movingTouch,
      playing,
      painting,
      motionAlpha,
      tier: tierNow,
      dyeOnly: raysOn,
      ...(shut || {}),
    }));
    pickStep(true, r2.width, r2.height);
    fluidNeedsRender = false;
    stepFrame++;
    return true;
  }

  /** Step & redraw for `shot()` snapshot capture. */
  function stepForShot(box, dpr) {
    if (!isFluidPrint() || !engineLive()) return;
    ensureFluidDomain(true, null, { force: true });
    if (isWaves()) {
      // (a snapshot reads the canvas in the turn it was drawn in: the moment as it stands, drawn again)
      if (fluidDomain && jetSet && jetSet.waves) wavesGL.render(wavesFrame(box.width, box.height, dpr));
      fluidNeedsRender = false;
      return;
    }
    flushPaintMoves();
    if (fluidNeedsRender && fluidDomain) {
      const m = deps.getModel();
      const disc = deps.getDisc ? deps.getDisc() : null;
      const raysOn = isRays();
      feedJets(1 / 60);
      fluidGL.step(1 / 60, { dyeOnly: raysOn });
      syncPaintShine(readRealNow());
      fluidGL.render(buildRenderOpts(box.width, box.height, dpr, picToDomMatrix(m, fluidDomain), disc && Number.isFinite(disc.zoom) ? disc.zoom : 1, m, disc, { dyeOnly: raysOn }));
      fluidNeedsRender = false;
    }
    fluidGL.redraw();
  }

  function resetFluidState({ resetRebuildFrames = false, resetStepClock = false } = {}) {
    forgetPicks();
    paintHue.clear();
    pendingPaintMoves.clear();
    heldPaint.clear();
    fluidDomain = null;
    fluidDomainKey = '';
    fluidDomainTopo = '';
    lastSeenDomainKey = '';
    if (resetRebuildFrames) {
      lastDomainRebuildFrame = -999;
      lastDomainKeyChangeFrame = -999;
    }
    clearDeferredDomain();
    fluidWas = null;
    lastShutHold = null;
    lastRenderedShut = false;
    clearTimeout(zoomSettleTimer);
    zoomSettleTimer = 0;
    lastSeenZoom = null;
    lastZoomAt = -1e9;
    jetSet = null;
    wavesHeld = false;
    if (resetStepClock) {
      jetClock = 0;
      stepTick = 0;
      accumDt = 0;
    }
  }

  function resetOnLoad() {
    resetFluidState({ resetRebuildFrames: true, resetStepClock: true });
    fluidOverlayDirty = true;
    fluidNeedsRender = true;
  }

  function applyOnLoad() {
    if (isFluidPrint()) {
      if (deps.onPaneOff) deps.onPaneOff();
      fluidMode = 'draw';
      jetsMode = 'pan';
      const dom = ensureFluidDomain(false);
      if (dom) {
        showEngine(true);
        if (deps.getPrintKind() === 'fluid') seedFluidBurst(4);
      } else {
        showEngine(false);
      }
      syncFluidUI();
    } else {
      showEngine(false);
      syncFluidUI();
    }
  }

  function applyOnPrintChange(kind, wasFluid) {
    if (kind === 'fluid' || kind === 'jets') {
      if (deps.onPaneOff) deps.onPaneOff();
      const disc = deps.getDisc ? deps.getDisc() : null;
      if (kind === 'fluid' && disc) disc.stop();
      fluidMode = 'draw';
      jetsMode = 'pan';
      resetFluidState({ resetRebuildFrames: true, resetStepClock: true });
      const dom = ensureFluidDomain(false);
      if (dom) {
        showEngine(true);
        if (kind === 'fluid') seedFluidBurst(4);
      } else {
        showEngine(false);
      }
      syncFluidUI();
      fluidOverlayDirty = true;
      fluidNeedsRender = true;
      return true;
    }
    if (wasFluid) {
      showEngine(false);
      resetFluidState();
      fluidOverlayDirty = true;
    }
    syncFluidUI();
    return false;
  }

  // ---- Paint callbacks wired to disc.js
  const isPainting = () => isFluidPrint() && !isWaves() && !!fluidDomain && inkMode() === 'draw';

  // Attach directional/radial sparkles to interactive user brush strokes in both Fluid and Jets Draw modes
  // (Hi-Q 2026-12-05 15:35). Respects Tier-2 sparkOff and uses the last 4 emitter slots reserved from Jets.
  function attachBrushSparks(splats, rgb, entry, pointerId, isTap = false) {
    paintSpark = null;
    if (!splats || !splats.length || (entry && entry.dark)) return;
    if (deps.getTier && deps.getTier() >= 2) return;
    const onLight = !!(deps.isDark && !deps.isDark());
    const w = 0.72;
    // (a stroke whose ink was taken from the picture throws sparks as bright as that ink: paint-pick.js, sparkTint)
    const tint = entry && entry.ink ? sparkTint(entry.ink, !onLight) : onLight
      ? [rgb[0] * 0.75, rgb[1] * 0.75, rgb[2] * 0.75]
      : [rgb[0] + (1 - rgb[0]) * w, rgb[1] + (1 - rgb[1]) * w, rgb[2] + (1 - rgb[2]) * w];
    const slot = Math.max(0, SPARK_EMITTERS - 4 + (Math.abs(pointerId | 0) & 3));
    const idx = splats.length - 1;
    const pk = splats[idx];
    if (!pk || pk.kind === 'S') return;
    // (a colour symmetry: the sparks are kept as the fluid's home triangle shows them, as the stroke's ink is)
    const laid = pk.symPerm && fluidDomain && fluidDomain.colorSym && fluidDomain.colorSym.basis ? untwistRgb(tint, pk.symPerm, fluidDomain.colorSym.basis) : tint;
    let spd = 0;
    if (pk.kind === 'E' && pk.v) spd = Math.hypot(pk.v[0], pk.v[1]);
    else if (pk.kind === 'H' && pk.copies && pk.copies[0] && pk.copies[0].v) {
      spd = Math.hypot(pk.copies[0].v[0], pk.copies[0].v[1]);
    }
    const r = pk.radius || (fluidDomain && fluidDomain.splatRadius) || 0.12;
    const count = isTap ? 5 : Math.max(2, Math.min(6, Math.round(1.1 + splats.length * 0.65 + spd * 0.3)));
    pk.sparks = count;
    pk.sparkFrom = slot;
    pk.sparkTint = laid;
    paintSpark = tint;
    pk.sparkSize = Math.max(0.006, Math.min(0.024, 0.20 * r));
    if (isTap) {
      pk.sparkRadial = 1;
      pk.sparkRho = 0.38 * r;
      pk.sparkKick = Math.min(1.1, 4.5 * r);
      pk.sparkSpread = Math.PI;
    } else {
      pk.sparkRho = 0.55 * r;
      pk.sparkKick = Math.min(3.4, 0.38 * spd + 3.0 * r);
      pk.sparkSpread = 0.65;
    }
  }

  /**
   * How hard a moving finger's stroke pushes the fluid, by its speed (his note of Mon 7 Dec 2026, 14:15:
   * swipe-force.js). A finger whose speed is not known pushes as a stroke always did.
   */
  function pushOf(pointerId) {
    const h = heldPaint.get(pointerId);
    if (!h) return 1;
    const pv = deps.getDisc().paintView();
    paintSpeed = h.v;
    return swipeGain(h.v, Math.min(pv.W, pv.H));
  }

  // ---- The colour under a stroke's first point (his note of Mon 7 Dec 2026, 22:11) ----------------------------------
  // "When I'm in the Jets view and I paint, the paint should take the color, uh, and intensity of the thing I
  // initially hit. So if I hit black, it should keep painting black, and if I hit, um, bright, uh, blue, it should
  // keep painting bright blue."
  // The press is remembered. The next frame that is drawn has the square under the press asked out of it, and a
  // frame after that the answer is there (paint-pick.js: no frame waits for the graphics card). What the stroke
  // draws meanwhile is kept, as one piece from where it began to where the hand is, and laid when its colour is
  // known: a frame or two after the press. A stroke whose colour has not come in PICK.wait is drawn as strokes were.
  function pickAsk(pointerId, entry, localXY) {
    if (deps.getPrintKind() !== 'jets' || !entry || !canPick(fluidGL.gl)) return;
    if (!Array.isArray(localXY) || !Number.isFinite(localXY[0]) || !Number.isFinite(localXY[1])) return;
    const pick = { x: localXY[0], y: localXY[1], t: readRealNow(), ticket: null, held: null, end: null, timer: 0 };
    entry.pick = pick;
    // (should no frame be drawn in that time, the stroke is not left waiting)
    if (typeof setTimeout === 'function') pick.timer = setTimeout(() => { if (entry.pick === pick) pickDone(pointerId, entry, null); }, PICK.wait + 40);
    reqFrame('fluid-pick');
  }

  /** A stroke's colour has come (rgb, what the picture shows there), or will not (null). What the stroke kept is laid, and an end that waited is carried out. */
  function pickDone(pointerId, entry, rgb) {
    const p = entry.pick;
    if (!p) return;
    entry.pick = null;
    if (p.timer) clearTimeout(p.timer);
    if (p.ticket) { pickDrop(fluidGL.gl, p.ticket); p.ticket = null; }
    if (rgb) {
      entry.ink = inkFor(rgb, deps.isDark());
      entry.dark = isDim(entry.ink);          // (a dark ink throws no sparks)
      pickCount++; pickSeen = rgb; pickInk = entry.ink;
    } else pickLate++;
    if (p.held) applyPaintSegment(p.held.fromPt, p.held.toPt, pointerId, p.held.push);
    if (p.end) {
      if (paintHue.get(pointerId) === entry) paintHue.delete(pointerId);
      if (p.end.pt) splashAt(entry, pointerId, p.end.pt, p.end.screenXY);
    }
    reqFrame('fluid-paint');
  }

  /** A stroke that is put away before its colour came: nothing of it is laid. */
  function pickForget(entry) {
    const p = entry && entry.pick;
    if (!p) return;
    entry.pick = null;
    if (p.timer) clearTimeout(p.timer);
    if (p.ticket) pickDrop(fluidGL.gl, p.ticket);
  }
  function forgetPicks() { for (const e of paintHue.values()) pickForget(e); }

  /**
   * Once a frame before its strokes are laid (after = false): the answers that have come. Once after it is drawn
   * (after = true; W, H the picture's size): the squares not asked for yet are asked out of that frame.
   */
  function pickStep(after, W = 0, H = 0) {
    if (paintHue.size === 0) return;
    const gl = fluidGL.gl, now = readRealNow();
    let waiting = false;
    for (const [pid, entry] of paintHue) {
      const p = entry.pick;
      if (!p) continue;
      let rgb;                                  // (undefined: not known yet)
      if (!gl) rgb = null;
      else if (p.ticket) { rgb = pickRead(gl, p.ticket); if (rgb !== undefined) p.ticket = null; }
      else if (after) { p.ticket = pickBegin(gl, p.x, p.y, W, H, PICK, typeof fluidGL.getSceneTex === 'function' ? fluidGL.getSceneTex() : null); if (!p.ticket) rgb = null; }
      if (rgb === undefined && now - p.t > PICK.wait) rgb = null;
      if (rgb === undefined) waiting = true; else pickDone(pid, entry, rgb);
    }
    if (waiting) reqFrame('fluid-pick');
  }

  function applyPaintSegment(fromPt, toPt, pointerId, push = 1) {
    const m = deps.getModel();
    if (!isFluidPrint() || inkMode() !== 'draw' || !m || !fluidGL.isActive()) return;
    ensureFluidDomain(true);
    if (!fluidDomain) return;
    let entry = paintHue.get(pointerId);
    if (!entry) { entry = { dark: false, hue: nextPaintHue }; paintHue.set(pointerId, entry); }
    if (entry.pick) {                           // (its colour is on its way: what it draws meanwhile is kept, as one piece)
      const h = entry.pick.held;
      if (h) { h.toPt = toPt; h.push = push; } else entry.pick.held = { fromPt, toPt, push };
      return;
    }
    const rgb = fluidStrokeRgb(entry, true);
    paintLast = rgb;
    const brush = { ...deps.getDisc().paintView(), radiusScale: penScale(), forceScale: push };
    const splats = strokeSplats(m, fluidDomain, fromPt, toPt, rgb, brush);
    if (splats.length) { paintRadius = splats[splats.length - 1].radius; paintForce = brush.forceScale; }
    attachBrushSparks(splats, rgb, entry, pointerId, false);
    for (const s of splats) fluidGL.queueSplat(s);
    paintSplatCount += splats.length;
  }

  function flushPaintMoves(onlyPointerId = undefined) {
    if (pendingPaintMoves.size === 0) return;
    if (onlyPointerId !== undefined) {
      const seg = pendingPaintMoves.get(onlyPointerId);
      if (!seg) return;
      pendingPaintMoves.delete(onlyPointerId);
      applyPaintSegment(seg.fromPt, seg.toPt, onlyPointerId, pushOf(onlyPointerId));
      return;
    }
    for (const [pid, seg] of pendingPaintMoves) {
      applyPaintSegment(seg.fromPt, seg.toPt, pid, pushOf(pid));
    }
    pendingPaintMoves.clear();
  }

  function stepHeldPaint(curPic) {
    if (heldPaint.size === 0 || !isFluidPrint() || inkMode() !== 'draw' || !fluidDomain || !fluidGL.isActive()) return;
    const m = deps.getModel();
    const disc = deps.getDisc ? deps.getDisc() : null;
    if (!m || !disc) return;
    const chart = deps.getChartKind();
    for (const [pid, h] of heldPaint) {
      const toPt = disc.toPoint(h.lx, h.ly);
      if (!toPt) {
        h.picPt = null;
        h.pic = curPic;
        h.domKey = fluidDomainKey;
        h.chart = chart;
        continue;
      }
      if (!h.picPt || !h.pic || h.domKey !== fluidDomainKey || h.chart !== chart) {
        h.picPt = toPt;
        h.pic = curPic;
        h.domKey = fluidDomainKey;
        h.chart = chart;
        continue;
      }
      const pend = pendingPaintMoves.get(pid);
      const fromPt = mapHeldPrevPt(m, fluidDomain, h.picPt, h.pic, curPic);
      if (pend) {
        if (fromPt) pend.fromPt = fromPt;
        pend.toPt = toPt;
        h.picPt = toPt;
        h.pic = curPic;
        h.trailed = true;
        continue;
      }
      if (!fromPt) {
        h.picPt = toPt;
        h.pic = curPic;
        continue;
      }
      if (paintPtDist(m.kind, fromPt, toPt) > 1e-4) {
        applyPaintSegment(fromPt, toPt, pid);
        h.picPt = toPt;
        h.pic = curPic;
        h.trailed = true;
      }
    }
  }

  function onPaintStart(at, pointerId, localXY, t) {
    if (deps.hush) deps.hush();
    // (a stroke of this pointer whose colour has not come yet will not wait for it behind a new one)
    const before = paintHue.get(pointerId);
    if (before && before.pick) pickDone(pointerId, before, null);
    pendingPaintMoves.delete(pointerId);
    paintStrokeCount++;
    if (paintStrokeCount % 5 === 0) {
      paintHue.set(pointerId, { dark: true, hue: nextPaintHue });
    } else {
      nextPaintHue = (nextPaintHue + 0.19) % 1;
      paintHue.set(pointerId, { dark: false, hue: nextPaintHue });
    }
    // (in the Jets the stroke's colour is the picture's, where it begins; the wheel's is kept for where none can be taken)
    pickAsk(pointerId, paintHue.get(pointerId), localXY);
    if (Array.isArray(localXY) && Number.isFinite(localXY[0]) && Number.isFinite(localXY[1])) {
      const m = deps.getModel();
      if (isFluidPrint() && m) ensureFluidDomain(true);
      const pic = fluidDomain && m ? picToDomMatrix(m, fluidDomain) : null;
      heldPaint.set(pointerId, {
        lx: localXY[0],
        ly: localXY[1],
        picPt: at || null,
        pic,
        domKey: fluidDomainKey,
        chart: deps.getChartKind(),
        trailed: false,
        // (when the finger was last heard of, and its speed since: none is known until it moves)
        t: Number.isFinite(t) ? t : readRealNow(),
        v: null,
      });
    } else {
      heldPaint.delete(pointerId);
    }
  }

  function onPaintMove(fromPt, toPt, pointerId, localXY, t) {
    const m = deps.getModel();
    if (!isFluidPrint() || inkMode() !== 'draw' || !m || !fluidGL.isActive()) return;
    const h = heldPaint.get(pointerId);
    if (h && Array.isArray(localXY) && Number.isFinite(localXY[0]) && Number.isFinite(localXY[1])) {
      const tNow = Number.isFinite(t) ? t : readRealNow();
      h.v = speedAfter(h.v, Math.hypot(localXY[0] - h.lx, localXY[1] - h.ly), tNow - h.t);
      h.t = tNow;
      h.lx = localXY[0];
      h.ly = localXY[1];
      const entryNow = paintHue.get(pointerId);
      if (entryNow && !(entryNow.dark && !entryNow.ink)) notePaintShine(pointerId, h.lx, h.ly, fluidStrokeRgb(entryNow, false), false);
    }
    if (flag('fluid.coalescePaint')) {
      const prev = pendingPaintMoves.get(pointerId);
      if (prev) prev.toPt = toPt;
      else pendingPaintMoves.set(pointerId, { fromPt, toPt });
      reqFrame('fluid-paint');
      return;
    }
    applyPaintSegment(fromPt, toPt, pointerId, pushOf(pointerId));
    if (h) {
      h.picPt = toPt;
      h.pic = fluidDomain ? picToDomMatrix(m, fluidDomain) : null;
      h.trailed = true;
    }
    reqFrame('fluid-paint');
  }

  function onPaintEnd(pointerId, wasTap, pt, unit, screenXY) {
    flushPaintMoves(pointerId);
    const held = heldPaint.get(pointerId);
    heldPaint.delete(pointerId);
    const entry = paintHue.get(pointerId);
    const m = deps.getModel();
    const tap = !!(wasTap && !(held && held.trailed) && pt && isFluidPrint() && inkMode() === 'draw' && m);
    if (tap && deps.isDecomposing()) {
      const hit = deps.hitAt(pt.p, unit);
      if (hit) { pickForget(entry); paintHue.delete(pointerId); deps.choose(deps.promote(hit)); return; }
    }
    // (a stroke whose colour is still on its way ends when it comes: what it kept is laid then, and a tap splashes then)
    if (entry && entry.pick) { entry.pick.end = tap ? { pt, screenXY } : {}; return; }
    paintHue.delete(pointerId);
    if (tap) splashAt(entry, pointerId, pt, screenXY);
  }

  /** A tap's splash: a burst of the stroke's ink where the pencil came down. */
  function splashAt(entry, pointerId, pt, screenXY) {
    const m = deps.getModel();
    if (!m || !isFluidPrint() || inkMode() !== 'draw' || !fluidGL.isActive()) return;
    ensureFluidDomain(true);
    if (!fluidDomain) return;
    const rgb = fluidStrokeRgb(entry, false);
    paintLast = rgb;
    if (Array.isArray(screenXY) && Number.isFinite(screenXY[0]) && Number.isFinite(screenXY[1]) && !(entry && entry.dark && !entry.ink)) {
      notePaintShine(pointerId, screenXY[0], screenXY[1], rgb, true);
    }
    const disc = deps.getDisc();
    const pv = disc.paintView();
    let toPt = null;
    if (Array.isArray(screenXY) && Number.isFinite(screenXY[0]) && Number.isFinite(screenXY[1])) {
      const dxPx = screenXY[0] >= pv.W / 2 ? -10 : 10;
      const dyPx = screenXY[1] >= pv.H / 2 ? -10 : 10;
      toPt = disc.toPoint(screenXY[0] + dxPx, screenXY[1] + dyPx) || disc.toPoint(screenXY[0] - dxPx, screenXY[1] - dyPx);
    }
    if (!toPt) {
      if (m.kind === 'H') {
        const r2 = pt.z[0] * pt.z[0] + pt.z[1] * pt.z[1];
        const step = 0.045 * Math.max(0.15, 1 - r2);
        const dx = pt.z[0] >= 0 ? -step : step, dy = pt.z[1] >= 0 ? -step : step;
        const z2 = [pt.z[0] + dx, pt.z[1] + dy];
        toPt = { z: z2, p: fromDisc(z2[0], z2[1]) };
      } else if (m.kind === 'S') {
        const u = pt.z[0], v = pt.z[1], step = 0.06;
        const u2 = u + (u >= 0 ? -step : step), v2 = v + (v >= 0 ? -step : step);
        const r2 = u2 * u2 + v2 * v2, k = r2 > 1 ? 1 / Math.sqrt(r2) : 1;
        const nu = u2 * k, nv = v2 * k;
        toPt = { z: [nu, nv], p: [nu, nv, Math.sqrt(Math.max(0, 1 - nu * nu - nv * nv))] };
      } else {
        toPt = { z: [pt.z[0] + 0.08, pt.z[1] + 0.06], p: [pt.p[0] + 0.08, pt.p[1] + 0.06, 1] };
      }
    }
    const splats = strokeSplats(m, fluidDomain, pt, toPt, rgb, { ...pv, radiusScale: 1.15 * penScale(), forceScale: 1.25, maxSteps: 1 });
    if (splats.length) paintRadius = splats[splats.length - 1].radius;
    attachBrushSparks(splats, rgb, entry, pointerId, true);
    for (const s of splats) fluidGL.queueSplat(s);
    paintSplatCount += splats.length;
    reqFrame('fluid-tap');
  }

  // ---- window.fn API helpers
  function jetsState() {
    if (!jetSet) return null;
    return {
      on: isJetsOn(),
      clock: jetClock,
      kind: jetSet.kind,
      radius: jetSet.radius,
      programme: jetSet.waves ? 'waves' : jetSet.rays ? 'rays' : 'jets',
      // (the Geodesics: its rays, and who is on the way now, each in the model's own coordinates)
      step: jetSet.step || 0,
      unit: jetSet.unit || 0,
      rays: (jetSet.rays || []).map((r) => ({ f: r.fi, kind: r.kind, from: r.from, ink: r.ink, ...(r.hue ? { slot: r.cslot, hue: r.hue.name } : null), at: r.P.slice(), way: r.T.slice(), reach: r.reach, loop: r.loop || 0 })),
      phase: jetSet.rays ? jetSet.phase || 0 : 0,
      travellers: jetSet.rays ? travellersAt(jetSet, jetSet.phase || 0, rayPlan(jetSet, fluidDomain).gap).map((tr) => ({ ray: tr.ray.index, s: tr.s, u: tr.u, k: tr.k })) : [],
      jets: jetSet.jets.map((j) => ({
        name: j.name,
        kind: j.kind,
        order: j.order === Infinity ? 'inf' : j.order || 0,
        f: j.fi,
        ink: j.ink,
        // (under a colour symmetry, color-sym.js: the jet's slot, the name of the ink it is drawn in, the wall it runs beside)
        ...(j.hue ? { slot: j.cslot, hue: j.hue.name, beside: j.beside } : null),
        radius: j.radius,
        wide: j.wide === undefined ? j.radius : j.wide,
        live: j.live === undefined ? 1 : j.live,
        moved: !!j.moved,
        copies: j.copies ? j.copies.length : 0,
      })),
      wells: (jetSet.wells || []).map((w) => ({
        name: w.name,
        f: w.fi,
        ink: w.ink,
        ...(w.hue ? { slot: w.cslot, hue: w.hue.name } : null),
        radius: w.radius,
        deep: !!w.deep,
        live: w.live === undefined ? 1 : w.live,
        copies: w.copies ? w.copies.length : 0,
      })),
    };
  }

  function jetsTune(o = {}) {
    Object.assign(JET_TUNE, o.jets || {});
    Object.assign(JET_ENGINE, o.engine || {});
    // (the Geodesics' numbers: `rays`, geodesics.js's RAY_TUNE, and `rayEngine`, its RAY_ENGINE)
    Object.assign(RAY_TUNE, o.rays || {});
    Object.assign(RAY_ENGINE, o.rayEngine || {});
    // (the Ripples' numbers: `waves`, waves.js's WAVE_TUNE)
    Object.assign(WAVE_TUNE, o.waves || {});
    if (o.sparks && typeof fluidGL.setSparkLook === 'function') fluidGL.setSparkLook(o.sparks);
    if (o.engine && Number.isFinite(o.engine.viscosity)) {
      jetsViscosity = Math.max(0, Math.min(1, o.engine.viscosity));
      JET_ENGINE.viscosity = jetsViscosity;
    }
    if (o.engine && typeof o.engine.multiscale === 'boolean') {
      jetsMultiscale = o.engine.multiscale;
      delete JET_ENGINE.multiscale;                                        // (the page's, like the viscosity: no look of the Jets holds it)
    }
    if (deps.getPrintKind() === 'jets') {
      if (!isWaves()) fluidGL.setTuning(jetEngineFor(fluidDomain));
      const m = deps.getModel();
      if (fluidDomain && m) jetSet = carrySet(jetSet, buildSet(m, fluidDomain));
      // (the Ripples are drawn anew at once; the Jets' fluid is not stepped for a number's sake)
      if (isWaves()) { fluidNeedsRender = true; reqFrame('waves-tune'); }
    } else if (o.engine && (Number.isFinite(o.engine.viscosity) || typeof o.engine.multiscale === 'boolean')) {
      fluidGL.setTuning(fluidTuning());
    }
    return { jets: { ...JET_TUNE }, engine: { ...JET_ENGINE }, rays: { ...RAY_TUNE }, rayEngine: { ...RAY_ENGINE }, waves: { ...WAVE_TUNE }, sparks: typeof fluidGL.setSparkLook === 'function' ? fluidGL.setSparkLook() : null };
  }

  function jetsStep(n = 60, dt = 1 / 60) {
    ensureFluidDomain(true, null, { force: true });
    let k = 0;
    const stepOpts = isRays() ? { dyeOnly: true } : undefined;
    for (; k < n && isJetsOn() && engineLive(); k++) {
      feedJets(dt);
      if (!isWaves()) fluidGL.step(dt, stepOpts);
    }
    fluidNeedsRender = true;
    reqFrame('jets-step');
    return k;
  }

  /**
   * The Ripples, for the checks: the loop and where it is in it, the pebbles (each in the fluid's own coordinates,
   * with when it falls, how far its rings go and how many copies they are drawn from), whose rings are in the water
   * now, and what the renderer last drew. `at(x, y)`: what the rings add up to under a pixel of the picture, as
   * waves.js works it out from the page's own place for that pixel (disc.js, toPoint): { a, rgb }, or null where the
   * pixel is no point of the surface. `seek(t)`: the clock is put at t seconds of the loop and stands there, until
   * `hold(false)` lets it go on.
   */
  function wavesState() {
    const set = jetSet && jetSet.waves ? jetSet : null;
    if (!set) return { on: false, gl: wavesGL.stats() };
    const seek = (t) => { set.t = (((Number(t) || 0) % set.loop) + set.loop) % set.loop; wavesHeld = true; fluidNeedsRender = true; reqFrame('waves-seek'); return set.t; };
    const hold = (on) => { wavesHeld = !!on; reqFrame('waves-hold'); return wavesHeld; };
    const m = deps.getModel(), d = fluidDomain;
    const at = (x, y, t = null) => {
      const disc = deps.getDisc ? deps.getDisc() : null, pt = disc ? disc.toPoint(x, y) : null;
      if (!pt || !pt.p || !m || !d) return null;
      const pic = picToDomMatrix(m, d);
      let q = null;
      if (d.kind === 'H') q = apply(pic.M, pt.p);
      else if (d.kind === 'E') q = apply(pic.Vi, [pt.p[0], pt.p[1], 1]);
      else { const V = pic.view, p = pt.p; q = [V[0] * p[0] + V[3] * p[1] + V[6] * p[2], V[1] * p[0] + V[4] * p[1] + V[7] * p[2], V[2] * p[0] + V[5] * p[1] + V[8] * p[2]]; }
      if (!q.every(Number.isFinite)) return null;
      // (a frieze's band has two edges, and its picture ends there)
      if (d.kind === 'E' && d.frieze && Math.abs(d.inv[2] * q[0] + d.inv[3] * q[1]) > 0.47) return null;
      const g = groundPoint(d, q);
      return { ...waveAt(set, t === null ? set.t : t, g), ground: g };
    };
    return {
      on: isJetsOn() && isWaves(),
      kind: set.kind, loop: set.loop, beat: set.beat, t: set.t, unit: set.unit, gap: set.gap, width: set.width, speed: set.speed, part: set.part, count: set.count,
      sites: set.sites.map((s) => ({ f: s.fi, kind: s.kind, from: s.from, cls: s.cls, ink: s.ink, slot: s.slot, t0: s.t0, at: s.P.slice(), reach: s.reach, life: s.life, copies: s.copies.length })),
      drops: dropsAt(set).map((dr) => ({ site: dr.site.index, f: dr.site.fi, age: dr.age, r: dr.r, amp: dr.amp })),
      gl: wavesGL.stats(),
      held: wavesHeld,
      at,
      seek,
      hold,
    };
  }

  function fluidState() {
    const glStats = fluidGL.stats();
    return {
      ...glStats,
      shutter: { ...fluidShutLog },
      apart: fluidShutLog.apart,
      shutCount: fluidShutLog.shut,
      wasShut: lastRenderedShut,
      shutScale: glStats.shutScale,
      cuspCadence: glStats.cuspCadence,
      movingTouch: glStats.movingTouch,
      swipeSurrogateActive: !!glStats.swipeSurrogateActive,
      motionAlpha: motionEnv,
      flowTaps: glStats.flowTaps,
      viscosity: jetsViscosity,
      multiscale: jetsMultiscale,
    };
  }

  /**
   * For the checks: what the pencil has done. took, seen, ink, late, waiting: the colours strokes took from the
   * picture (paint-pick.js): how many did, what the last of them found there and the ink it painted with, how many
   * found none, how many are waiting now. last: the ink of the last piece laid, whatever gave it. spark: the colour
   * of the sparks that piece threw (none where it threw none).
   */
  const paintedState = () => ({
    strokes: paintStrokeCount, splats: paintSplatCount, radius: paintRadius, force: paintForce, speed: paintSpeed,
    took: pickCount, seen: pickSeen ? pickSeen.slice() : null, ink: pickInk ? pickInk.slice() : null, late: pickLate,
    waiting: [...paintHue.values()].filter((e) => e.pick).length, last: paintLast ? Array.from(paintLast) : null,
    spark: paintSpark ? Array.from(paintSpark) : null,
  });

  return {
    gl: fluidGL,
    isFluidPrint,
    isActive: () => engineLive(),
    isWaves,
    isRunning: () => isFluidPrint() && deps.isShown2() && engineLive() && (isJetsOn() || fluidGL.isAwake() || pendingPaintMoves.size > 0 || deferredDomainPending || slackQueued || !!stagedRebuild),
    isJetsOn,
    isPainting,
    hasDomain: () => !!fluidDomain,
    getDomain: () => fluidDomain,
    getMode: () => inkMode(),
    setMode: setFluidMode,
    getJetsLook: () => jetsLook,
    setJetsLook,
    getViscosity,
    setViscosity,
    getMultiscale,
    setMultiscale,
    getWaveInks,
    setWaveInks,
    wasShut: () => lastRenderedShut,
    getOverlayDirty: () => fluidOverlayDirty,
    setOverlayDirty: (v) => { fluidOverlayDirty = !!v; },
    getNeedsRender: () => fluidNeedsRender,
    setNeedsRender: (v) => { fluidNeedsRender = !!v; },
    markDirty() { fluidOverlayDirty = true; fluidNeedsRender = true; },
    invalidateSize: () => fluidGL.invalidateSize(),
    captureOldPicToDom,
    ensureDomain: ensureFluidDomain,
    feedJets,
    stepAndRender,
    stepForShot,
    seedBurst: seedFluidBurst,
    burst: fluidBurst,
    resetOnLoad,
    applyOnLoad,
    applyOnPrintChange,
    syncUI: syncFluidUI,
    onPaintStart,
    onPaintMove,
    onPaintEnd,
    stats: () => ({ ...fluidGL.stats(), slackSlices, slackTotalMs, slackMaxMs }),
    state: fluidState,
    getFidelityMetrics: () => (typeof fluidGL.getFidelityMetrics === 'function' ? fluidGL.getFidelityMetrics() : null),
    getGpuMetrics: () => (typeof fluidGL.getGpuMetrics === 'function' ? fluidGL.getGpuMetrics() : null),
    resetGpuMonitor: () => { if (typeof fluidGL.resetGpuMonitor === 'function') fluidGL.resetGpuMonitor(); },
    getSceneTex: () => (typeof fluidGL.getSceneTex === 'function' ? fluidGL.getSceneTex() : null),
    getGlContext: () => (typeof fluidGL.getGlContext === 'function' ? fluidGL.getGlContext() : null),
    consumeTransitions: () => (typeof fluidGL.consumeTransitions === 'function' ? fluidGL.consumeTransitions() : []),
    jetsState,
    jetsTune,
    jetsStep,
    fluidShutter: () => ({ ...fluidShutLog }),
    painted: paintedState,
    apiSlice: () => ({
      setFluidMode,
      fluid: () => ({ ...fluidGL.stats(), slackSlices, slackTotalMs, slackMaxMs }),
      fluidBurst,
      jets: jetsState,
      jetsTune,
      jetsStep,
      waves: wavesState,
      specks: specksState,
      fluidShutter: () => ({ ...fluidShutLog }),
      painted: paintedState,
    }),
  };
}
