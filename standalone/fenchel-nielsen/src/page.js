import './frame-clock.js'; // first: full-rate requestAnimationFrame inside spacesheep's frame on WebKit, before any tap
// page.js — Fenchel–Nielsen: choose two features, Cut, and move the Length and Twist of every cut made.
//
// The model (model.js) is the surface and its cuts; the figure (figure.js, gl3.js) shows how the pieces hang
// together and comes apart at a cut; the pattern (pattern.js, disc.js) is the surface's own chainmail, which no cut
// and no slider breaks. A feature is chosen by a tap in either picture; the last two chosen are what Cut carves off.

import { setFramesAhead, framesAhead, isFrameHandoverPending } from './ahead.js';
import { loop, request, later } from './loop.js';
import { perf, playTrace, createDomTraceDrivers } from './perf.js';
import { defineFlag, flag, setFlags, resetFlags, getFlags, flagDefs, onFlagsChange } from './flags.js';
import { defineKnob, knob, setKnob, setKnobs, forceKnobs, clearForcedKnobs, getKnobs, knobDefs, onKnobsChange } from './knobs.js';
import { createGovernor, parseTierConfig } from './governor.js';
import { registerApi, attachApi } from './api.js';
import { makeModel, parseSignature, cutsOf, piecesOf, preview, doCut, doJoin, setLen, setTw, rangeOf, pan, shift, fence, settle, recentre, forgetCam, refresh, refreshView, encode, decode, viewToken, endTokens, featuresOf, sigOf, sigText, orderText, cuspDepth, CUSP_DEPTH_MAX, funnelDepth, FUNNEL_DEPTH_MAX, placed, restand, badDiagram, COLORS } from './model.js';
import { collars, rims, scene, playableNearH, pick, ribOf, protoStats as sceneStats, setSceneDefer } from './pattern.js';
import { printOf, rippleStep, CELL_PRINTS } from './prints.js';
import { weave, linesOf, bandOf, crossingsOf, rateOf } from './weave.js';
import { groupsOf, kagomeOf, kagomeStaticStatus, kagomeStatus, partOf, crossOf, rightRun, KAGOME } from './weaving.js';
import { sizesFor, cornerSizes, placesFor, figureDiscs, discsMeeting, polysFor, figuresFor, cornerFigure, framesOf, retie, kaleidoPolys, CORNER_SIZE, commasEuclid, commasSphere, usesRimsFor } from './commas.js';
import { MOTIFS, isMotif } from './motifs.js';
import { build, planCut, planJoin, retarget, mix, pose, capOf, layoutToken, layoutFrom } from './figure.js';
import { createStage3, hex3 } from './gl3.js';
import { createDisc } from './disc.js';
import { createFluidLoop } from './fluid-loop.js';
import { geoWorker, serializeModel } from './geo-worker-client.js';
import { viewFamily, viewRows, viewsHead } from './views-note.js';
import { PATH, pathTokens, pathOf } from './play-path.js';
import { createPathPop } from './path-pop.js';
import { PAD_ROWS, padKey, padPress } from './sig-pad.js';
import { CHARTS, CHART_NAMES, chartOf, defaultUhpAngle, uhpBorelMotion, toUhp, chartGeom } from './chart.js';
import { SPHERE_CHARTS, SPHERE_CHART_NAMES, PEIRCE_TILE, PEIRCE_PERIOD, sphereChartOf } from './sphere-chart.js';
import { EUCLID_CHARTS, RING_KAPPA, euclidSubtype, euclidChartsFor, defaultEuclidChart, normEuclidChart, nextEuclidChart, euclidChartOf, euclidChartName, euclidChartSays, euclidChartNext, defaultRiemannView, stepRiemannView, spinRiemannView, clampLpPanY, euclidChartGeom } from './euclid-chart.js';
import { leadUpright, lapOf } from './play.js';
import { I3, apply, mul, inv, det, rot, frameToward, frameAt, mcross, tx, dist, fromDisc, footOn, pointOn, tidy, unitPt, straightStep, partStep, turnAbout, slideRound, horoDist, ORIGIN } from './hyp.js';
import { keyOf, tileHere, cusped, funnelled, tilesWithin, closedLines, alongFunnel } from './tree.js';
import { tileOf, spinorOf } from './pane.js';
import { createPattern } from '../../two-features-two-handles/src/pattern-ext.js';
import { isIosThirdPartyWebKit, createIos120HzController } from '../../two-features-two-handles/src/ios-120hz.js';
import { createMotionPacer, parseMotionConfig, genLog, genIsZero, so21StepToPSU, psuMaxTravel, buildPlaneLattice, eI, eMul, eLog, eIsId } from '../../two-features-two-handles/src/motion-60hz.js';
import { psuI, psuMul, psuInv } from '../../two-features-two-handles/src/handles.js';
import { modelOf } from './flat.js';
import { modelOfEuclid, rosetteStreams, rosetteOfKey, ROSETTE_CELL, ROSETTE_VIEW, ROSETTE_ZOOM_MIN, rosetteLocked, rosetteTurn, rosetteShare } from './euclidean.js';
import { stepSphere, sceneSphere, panPeirce } from './sphere.js';
import { sphereDeltaOmega } from './sphere-gl.js';
import { describe, legendOf } from './describe.js';
import { createAbout } from './about.js';
import { CARDS, sigOfCard } from './cards.js';
import { patchOf, linkOf } from './zipword.js';
import { createZipView, stepCountOf } from './zipview.js';
import { createUnfoldView } from './unfoldview.js';
import { canUnfold } from './unfold.js';
import { markUnits, marked } from './marks.js';
import { toyOf, withoutToy } from './toy.js';
import { tabDots } from './tab-dots.js';
import { QUALITY_MARKS, COUNT_DIGITS, countParts, partRoom } from './meter-line.js';
import { createFamous, sigTextOf } from './famous.js';
import { SLIDE, slideThrough, runSlide } from './slide.js';
import { SWIPE } from './famous.js';
import { createLatencyMeter, fmtFps, fmtMs } from './latency.js';
import { createSyncMonitor, createPresentationProbe, syncMark, syncTitle, screenRateNote, parseSyncConfig, STEADY_SLOW_SHARE } from './vsync.js';
import { createScreenLink } from './screen.js';
import { createSkipLogger, DEFAULT_TELEMETRY_ENDPOINT } from './skip-log.js';
import { createReproRunner } from './repro.js';
import { createFidelityTracker, fidelityMark, fidelityTitle, computeCameraFidelityMotion } from './fidelity.js';
import { PLAY, createPlayController } from './play-controller.js';

const $ = (id) => document.getElementById(id);
const INITIAL_SEARCH = typeof location !== 'undefined' ? (location.search || '') : '';
const INITIAL_HASH = typeof location !== 'undefined' ? (location.hash || '') : '';
const IS_IOS_WK_THIRD_PARTY = isIosThirdPartyWebKit();
if (IS_IOS_WK_THIRD_PARTY && typeof document !== 'undefined' && document.documentElement) {
  document.documentElement.classList.add('ios-wk-120');
}
// the page's own icon, set from here because the one-file build keeps the page free of <link>s; without one a
// browser asks the site for favicon.ico, which it does not have
try {
  const icon = document.createElement('link');
  icon.rel = 'icon';
  icon.href = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="27" r="24" fill="#80c9bf"/><circle cx="50" cy="75" r="22" fill="#80c9bf"/><rect x="34" y="47" width="32" height="7" rx="3" fill="#22222a"/></svg>');
  document.head.append(icon);
} catch { /* a page without a head to add to still works */ }
// The simplified page (simple.template.html) runs this same script: there are three steps over the pictures, the
// cards have no target, and a link leads to the full page as it stands.
const SIMPLE = document.documentElement.dataset.simple === '1';
const FULL = 'https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-cut.html';
const same = (a, b) => keyOf(a) === keyOf(b);
/** An end as the engine names it, from anything that carries one (a tap's hit, a piece's end). */
const endOf = (e) => (e.f !== undefined ? { f: e.f } : e.k !== undefined ? { k: e.k } : e.s !== undefined ? { c: e.c, s: e.s } : { c: e.c });
const RGB = COLORS.map(hex3);
const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
// Night or day (his ask, Wed 2 Dec 2026: "I need the night mode"). The page follows the device. A sun or a moon
// beside the title turned it from then until his note of Fri 4 Dec 2026, 20:13: "I don't need the light-dark [key].
// I've been going on dark, so it can go away". A device on which that key had made the page dark keeps it dark
// (<html data-theme>, kept in THEME_KEY): there is nothing left to press, and dark is what he goes by. One on which
// it had made the page light follows the device again, or it would be light for good.
// (where a frieze is drawn: the address keeps its #k on GitHub Pages, which a space's link may drop)
const FRIEZE_PAGE = 'https://yaroslavvb.github.io/animated-groups-fable/two-features-two-handles.html';
const THEME_KEY = 'fn_theme_v1', rootEl = document.documentElement;
// (the choice kept from last time is put on the page first of all, so that everything below is drawn in it. The build
// allows the page one script, this one, so it cannot be done any earlier)
try { const kept = localStorage.getItem(THEME_KEY); if (kept === 'dark') rootEl.dataset.theme = kept; else if (kept !== null) localStorage.removeItem(THEME_KEY); } catch { /* nothing kept */ }
const isDark = () => (rootEl.dataset.theme === 'dark' ? true : rootEl.dataset.theme === 'light' ? false : !!(mq && mq.matches));
function setTheme(want) {
  if (want !== 'dark' && want !== 'light') return;
  if (typeof fidelity !== 'undefined' && fidelity) fidelity.suppress(450);
  const own = mq && mq.matches ? 'dark' : 'light';
  if (want === own) delete rootEl.dataset.theme; else rootEl.dataset.theme = want;
  try { if (want === own) localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, want); } catch { /* a page that may keep nothing still turns */ }
  theme();
}
const still = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let m = null;                 // the model
let feats = [], featAt = new Map();   // its features (cone points, then the ends of handles), and each by its key
let L = null;                 // the figure at rest
let now3 = null;              // the figure as drawn (L, or between two layouts while it moves)
let phases = [], phaseAt = 0; // the moves still to play
let sel = [];                 // the features chosen: the last two count
let pv = null;                // what Cut would do with them
defineFlag('fluid.skipBareScene', true, { desc: 'Skip unused scene() and per-frame #c2 redraws during bare Fluid/Jets motion' });
defineFlag('motion.reproject', true, { desc: 'Reproject cached Disc/Klein sharp anchor texture across pure rotations and alternating fast drag/zoom frames' });

let collar = null, collarFor = '';
let sharpAnchor = null, lastFrameReproj = false;
let dirty2 = true, dirty3 = true, sc = null, scStale = true, scOnlyLines = false, scMoves = -1, scKey = '', bareFluidRimKey = '', tagsSeeded = false, layoutStale = false;
let fluid = null;
let pendingSlide = null;
let geoStale = false, slideUntil = 0, slideRestTimer = 0, paneBuildAt = 0, collarFast = false, inLodStill = false;
let cutInkCached = '#0f766e';
// (what the line over the features and the status say, so that each is written only when it changes. null: not
// known, write it whatever it is. A surface with every cut made says nothing in either, and a line that is not
// written keeps the words the page came with, or those of the surface before)
let sub2Text = '', sub3Html = null, statusHtml = null, statusTone = '', statusAuto = '', cutBtnFlash = false;
function ensureGeoFresh() {
  if (!geoStale) return;
  geoStale = false;
  if (m && m.kind === 'H') {
    const oldPicToDom = fluid ? fluid.captureOldPicToDom() : null;
    refresh(m);
    if (fluidy() && fluid) fluid.ensureDomain(true, oldPicToDom);
  }
}
function ensureLayoutFresh() {
  if (!layoutStale || !m || !L) return;
  layoutStale = false;
  L = retarget(L, viewOf());
  now3 = L;
}
const sub2El = $('sub2'), sub3El = $('sub3'), statusEl = $('status'), cutBtnEl = $('cut'), printEl = $('print'), printPickBtn = $('print-pick'), printMenuEl = $('print-menu'), marksBtn = $('marks-btn');
let twisting = null, twistOff = 0;   // the cut whose Twist is being moved just now (a handle's tube then shows its line)
let active = null;             // the cut whose card is pointed at or being moved
let glide = null;              // the pattern on its way to a cut (the target on a card): { id, auto, p, b, e, t0 }
let goCaught = false;          // the finger that is down came down while that slide goes on: its tap plays nothing
let probe = null;              // a slider has just moved: does anything in plain sight move with it? { id, before }
let probedSlideId = null;      // cut id already probed during the current slider drag (single-shot per gesture)
let slid = null;               // the cut the picture slid to because its slider showed nothing (the page's own line says so while that holds)
// How the picture stands to its HOME, the picture this pattern was last put up in (the page opened, or Centre): it is
// home slid through the middle of the disc, and this is the point half-way to where home's middle now is (hyp.js,
// straightStep: the rule that leaves the picture turned by nothing, however it was dragged, swiped, or slid to a cut).
let home = ORIGIN.slice();
// How the pattern has moved in all since it was put up or centred (a motion of the disc, hyperbolic plane), for the
// checks: where the picture stands and how it is turned. (`home` told them that until Wed 2 Dec 2026; a swipe that
// goes straight now takes home along.)
let gone = [1, 0, 0, 0, 1, 0, 0, 0, 1];
// How far the picture has been moved in all, step by step, for the checks: the lengths of the moves that were made,
// added up. `gone` tells how far the picture is from where it stood only while that is under about 18: beyond it
// cosh^2 passes 1e15, the norm tidy() divides by cancels to nothing, and the matrix overflows and is set back to
// the identity (seen on the mini, Sat 5 Dec 2026: a wheel run of 40 notches on `of` read 0.05 from its start after
// going 17.9). A sum of small lengths has no such end.
let trip = 0;
let moves = 0;                 // how many times the picture has been moved (a scene made before a move is not the picture after it)
// The names in the pattern ride with their copies while it moves and are picked anew once it has rested this long
// (disc.js, tags: his note of Wed 2 Dec 2026, "they should fade in when I stop moving").
const NAME_REST = 180;
let movedAt = 0, restTimer = 0;
const PAT_ZOOM_MIN = 0.35, PAT_ZOOM_MAX = 8.0, PAT_ZOOM_MAX_H = 32.0;
const patZoomMax = (kind = (m ? m.kind : 'H')) => (kind === 'H' ? PAT_ZOOM_MAX_H : PAT_ZOOM_MAX);
const clampPatZoom = (z, kind) => (Number.isFinite(z) && z > 0 ? Math.max(PAT_ZOOM_MIN, Math.min(patZoomMax(kind), z)) : 1);
let patZoom = 1, frameZoomChanged = false, zKeyHeld = false;
const isTypingTarget = (el) => !!(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable));
/** The picture is where he put it again (a drag, Centre, a Cut, another slider): the line about the slide goes. */
const unslide = () => { if (slid !== null) { slid = null; say(''); say(); } };
// the print: the chainmail (his ask of Mon 30 Nov 2026, "make the chainmail setting the default visualizer") or
// commas (plain: his ask of 29 Nov); the commas' angles, sizes and outlines. What the page opens in, and what an
// address that names no print shows, is the print he wants: HOME_PRINT and printWant, below.
const print = { kind: 'chain', theta: [], size: [], shift: [], polys: [], under: null, corner: [], cornerUnder: null, cornerSize: [] };
/**
 * The prints the pattern can be drawn in (his ask of Wed 2 Dec 2026: "instead of Voronoi, have a clickable thing ...
 * I should be able to click it and select other patterns"). 'chain' is the Voronoi chainmail, what a bare address
 * shows; 'commas' the plain print; the others are made of the same cells as the chainmail (prints.js).
 */
const PRINTS = ['chain', 'commas', ...MOTIFS, 'weave', 'kagome', ...CELL_PRINTS, 'fluid', 'jets'];
/**
 * The prints that put one figure round every feature (his note of Sat 5 Dec 2026, 22:23: "I wanna figure out some
 * other pattern to use instead of commas and make it a uniform setting across by defaults ... Make it in the style
 * of, um, Kagome and Voronoi. But I want some interesting asymmetric pattern. So maybe give me, um, a couple of
 * choices"): the prints of motifs.js, which stand in the list where the commas stood: Scrolls, and the comma itself
 * drawn their way ('drops': in the list it keeps the name Commas). The third of them, the Pinwheels, stood between
 * the two until his note of Sun 6 Dec 2026, 15:52 ("Get rid of the pinwheels category. It's not that informative"):
 * it is in no list now, and an address that names it (print=pinwheels) still shows it. This page draws them itself on every
 * surface, each figure in its feature's colour with a dark edge on the theme's ground. The commas as they were
 * (laid by the pane of "Two features, two handles" where it can lay them, pale green by day and by night) are
 * shown by an address that names them, as before, and by nothing else.
 */
const figured = (kind) => kind === 'commas' || isMotif(kind);
/** The figure the print lays: its own, and for every other print the comma. */
const styleOf = (kind = print.kind) => (isMotif(kind) ? kind : 'commas');
/** The print that stands where the commas stood: what a frieze or a rosette has when the print he wants cannot show it. */
const FIGURE_PRINT = MOTIFS[0];
/**
 * The Weave of the list is two prints, 'kagome' and 'weave' (his note of Sat 5 Dec 2026, 22:22: "I should merge the
 * weave and Kagome [categories] together. When Kagome is available, just use that. Just call it weave. Um, when
 * Kagome is available, use Kagome, and when it's grayed out, grayed out, use weave"). Until that note the list had
 * the two side by side, the Kagome grayed out where it cannot be drawn clean. It has the one entry now, Weave: picking
 * it, or coming to a surface with it as the print he wants, shows the Kagome weave where that can be drawn (one band
 * of each colour, over and under: weaving.js, kagomeOf and its status), and the Weave everywhere else.
 * Which of the two is settled when the print is picked or the surface comes up, and not again until then: a slider
 * that takes a surface to where the Kagome's bands crowd one another changes no print under his hand.
 * An address keeps both words, each for the print it always meant (print=kagome, print=weave), so that a link shows
 * what was on the screen when it was made, and the links he has still show what they showed.
 */
const isWoven = (kind) => kind === 'weave' || kind === 'kagome';
/** The list's entry for a print: the Kagome weave is under the Weave's. */
const entryOf = (kind) => (kind === 'kagome' ? 'weave' : kind === 'commas' ? 'drops' : kind);
/**
 * The print a surface has where the one he wants cannot show it (a rosette), and the one the simplified page's
 * addresses leave unsaid: the chainmail, and for a frieze the commas (his note, Fri 4 Dec
 * 2026: "There are some groups like freeze groups which only have one nice visualization, commas. So ... those special
 * case visualizations should default to the working one because the rest aren't working"). A strip has no room for the
 * prints made of cells or of bands: of ∞∞, ∞× and ∞∗ they draw the same plain stripes, and of ∗∞∞, 22∞ and 2∗∞ rings,
 * lenses or a grid with a mirror along the strip that the group has not (only ∗22∞, the largest of the seven, comes
 * out true). The commas show each as it is; so does what he draws in the Fluid, and so do the Jets, which stream
 * on the group's own strip (jets.js).
 */
const isFrieze = (model) => !!model && model.kind === 'E' && !!model.st && !!model.st.frieze;
/**
 * A rosette (n•, ∗n•: the groups that keep one point of the plane; his ask of Sat 5 Dec 2026, "add the rosette groups
 * ... For the visualizations, feel free to omit the ones that don't make sense, but . (infinite eucledian) and the jets
 * pattern is the most important visualizations"). It has one point and no cell to repeat, so the prints made of cells
 * or of bands have nothing to draw: it has the Jets (what it opens in), the Fluid and the commas; and where the fluid
 * cannot carry its symmetries (more than twelve of them: beyond 12• and ∗6•), the commas alone. Its list offers the
 * Jets and the commas: the Fluid left every list on Sat 5 Dec 2026, and an address that names it still shows it.
 */
const isRosette = (model) => !!model && model.kind === 'E' && !!model.st && !!model.st.rosette;
/**
 * How far out a picture may be zoomed. A rosette's: to half size, where all of its pool is in the picture (euclidean.js,
 * ROSETTE_ZOOM_MIN). Until his note of Sun 6 Dec 2026, 12:46 ("still I can't zoom out"), not at all.
 */
const patZoomMin = () => (isRosette(m) ? Math.max(PAT_ZOOM_MIN, ROSETTE_ZOOM_MIN) : PAT_ZOOM_MIN);
/**
 * A rosette kept by its point (euclidean.js, rosetteLocked: every rosette but the plain plane). His note of Sun 6 Dec
 * 2026, 16:00: "I still want to keep the center in the center. So navigation gestures should work, but, uh, still
 * have a rigid locking in the center, but we can rotate around that point still". Its point stands in the middle of
 * the picture, and the hand does what it does everywhere, made into the two motions that leave the point there:
 * - a slide (one finger, a mouse, two fingers on a trackpad, the place between two fingers on the glass, a run) is
 *   the turn about the point that fits it best: what is under one finger goes round the point as far as the finger
 *   does (movePattern, rosetteTurn);
 * - a turn of two fingers about each other is a turn about the point, all of it where they stand about the point
 *   (turnPattern, rosetteShare); a trackpad's twist and Shift with a slide, all of it;
 * - a zoom is about the point, wherever the fingers part or the pointer is (zoomPattern).
 * ROSETTE_GRIP_PX: nearer the point than this the hand turns the picture as if it were this far out (a fingertip).
 */
const lockedRosette = () => isRosette(m) && activeEuclidChart() === 'plane' && rosetteLocked(m.st.rosette);
const ROSETTE_GRIP_PX = 28;
/** Where a rosette's point stands in its picture: the plane's measure, the middle of the picture 0, 0. */
const rosettePoint = () => { const c = 0.5 * ROSETTE_CELL, V = m.st.view; return [V[0] * c + V[1] * c + V[2], V[3] * c + V[4] * c + V[5], 1]; };
/** Where the hand is that moves a flat picture, from the picture's middle and in the plane's measure: { x, y, r } (disc.hand); null with no hand yet. */
function handFlat() {
  const h = disc && disc.hand ? disc.hand() : null, at = h ? disc.toPoint(h.x, h.y) : null;
  return at && disc.scaleE > 0 ? { x: at.z[0], y: at.z[1], r: h.r / disc.scaleE } : null;
}
const rosetteFlows = (model) => isRosette(model) && rosetteStreams(model.st.rosette);
const defaultPrintOf = (model) => (isRosette(model) ? (rosetteFlows(model) ? 'jets' : FIGURE_PRINT) : isFrieze(model) ? FIGURE_PRINT : 'chain');
/** A print this surface cannot be drawn in at all (a rosette's: all but its three, and without a fluid all but the commas). */
const noPrintOn = (model, kind) => isRosette(model) && (!figured(kind) && (!(kind === 'fluid' || kind === 'jets') || !rosetteFlows(model)));
/**
 * The print the page opens in when no address names one, and the one a surface typed or picked comes up in
 * until he chooses another: the Jets (his note of Sat 5 Dec 2026, 16:31: "Make the jets the default view, so when I
 * open the app, it opens in jets right away"). It was the chainmail since Mon 30 Nov. The simplified page keeps the
 * chainmail; so does a browser with no WebGL2, where no fluid can run (the boot, at the foot of this file, sees to
 * that once the pictures' canvases are known).
 */
const HOME_PRINT = SIMPLE ? 'chain' : 'jets';
/**
 * The print he wants: the one he chose from the list, or the one an address named, or else the print the page opens
 * in. Every surface comes up in it, by whatever way it comes: typed, picked from the book, put up from the sheet, or
 * as an address that names no print (his note of Sat 5 Dec 2026, 17:25: "I just switched to a different orbifold,
 * and it used to have jets selected, but then it switched to Voronoi. There should be some persistence. So when I
 * choose the pattern type, when I switch the orbifold, it reuses the same pattern type for the next one"). Until
 * that day an address with no print in it showed the chainmail and made the chainmail the print he wants: the one
 * way a surface could come that lost his choice. So that an address still says all of what it shows, the page's
 * own addresses name their print always (fullAddress).
 * It is the print that is up (print.kind), but for a frieze it may not show: there the commas are up in place of a
 * print made of cells or bands, and the print he wants comes back with the next surface that is no frieze.
 */
let printWant = HOME_PRINT;
const poorOnFrieze = (kind) => !figured(kind) && kind !== 'fluid' && kind !== 'jets';
/** Is the print made of strands laid at every copy of every feature (the chainmail and its kin)? */
const strandy = () => !figured(print.kind) && print.kind !== 'weave' && print.kind !== 'kagome' && print.kind !== 'fluid' && print.kind !== 'jets';
/** The two prints the fluid simulation draws: Fluid (he paints) and Jets (the surface's own features stream, he only slides the picture). */
const fluidy = () => print.kind === 'fluid' || print.kind === 'jets';
// The marks of the group in the pattern: the points' marks (his "generators") and the mirrors' lines. A key beside the
// prints' key turns them off and on (his note of Fri 4 Dec 2026, 14:45: "I should have an icon next to the patterns
// icon that allow me to turn generators and mirrors on and off. And by default, when I switch to jets, that gets
// turned off"). The key stays as he left it, through every print and every surface (his note of Sat 5 Dec 2026,
// 23:18, on ∗222, where the Jets cannot be shown and the chainmail stood in for them: "the generator [icon] got
// activated automatically even though it was not active. So the generator should be sticky and shouldn't just turn
// on"). Nothing turns the marks on but his press, or an address that says so. One thing turns them off besides: the
// Jets come up where they were not (his word of 4 Dec, above), whether he picks them from the list or a surface he
// types or picks brings them with it. Until that note his choice was kept apart for the Jets and for the other
// prints, and each came up with its own: marked, wherever he had not pressed the key in a print that was not the Jets.
// As a print has them (marksDefault): off in the Jets, on in every other print, and where the Jets cannot be shown
// and the chainmail stands in. The page opens so, unless its address says; an address says marks=0 or marks=1 only
// where they are not so.
let marksHis = null;                                                       // (the marks as he left them: true or false; null until the page has opened)
const marksDefault = () => !(print.kind === 'jets' && !!(fluid && fluid.hasDomain()));
const marksOn = () => (marksHis === null ? marksDefault() : marksHis);
/** Is the print one of bands along the closed geodesics (the Weave, or the Kagome weave)? */
const woven = () => print.kind === 'weave' || print.kind === 'kagome';

const viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
const cutNo = (id) => { const i = cutsOf(m).findIndex((c) => c.id === id); return i < 0 ? '' : String(i + 1); };
const isFeat = (e) => featAt.has(keyOf(e));
const label = (e) => (isFeat(e) ? featAt.get(keyOf(e)).name : 'cut ' + cutNo(e.c));
/** The pieces on the two sides of an ordinary cut, and from a piece the one across a cut (a handle's waist leads nowhere: its ends are features). */
const across = (ps, i, e) => (e.s !== undefined ? -1 : ps.findIndex((q, k) => k !== i && (q.ends || []).some((x) => x.c === e.c && x.s === undefined)));
const isFixedCut = (c) => !!(c && (c.o !== undefined || c.mir !== undefined || c.crown !== undefined || c.cross !== undefined || c.arc !== undefined || c.halfFunnel !== undefined || c.elementary || c.twoCrown || c.fixed));

/**
 * The features on the carved side of a cut, as their numbers: the side away from the piece that can still be cut (if
 * both sides can, or neither, the smaller side). For a handle's waist: its two ends.
 */
function carvedSide(id) {
  const c = cutsOf(m).find((q) => q.id === id);
  if (c && isFixedCut(c)) return (c.sides || []).flat().map((k) => featAt.get(k)).filter(Boolean).map((x) => x.i);
  const ps = piecesOf(m), ab = ps.map((p, i) => i).filter((i) => (ps[i].ends || []).some((e) => e.c === id && e.s === undefined));
  if (ab.length !== 2) return [];
  // the features on a piece's side of the cut: over every piece reached from it without crossing the cut
  const side = (start) => {
    const seen = new Set([start]), todo = [start], fs = [];
    while (todo.length) {
      const i = todo.pop();
      for (const e of ps[i].ends || []) {
        if (isFeat(e)) { fs.push(featAt.get(keyOf(e)).i); continue; }
        if (e.c === id) continue;
        const j = across(ps, i, e);
        if (j >= 0 && !seen.has(j)) { seen.add(j); todo.push(j); }
      }
    }
    return fs;
  };
  const open = ab.filter((i) => (ps[i].ends || []).length >= 4), sa = side(ab[0]), sb = side(ab[1]);
  if (open.length === 1) return open[0] === ab[0] ? sb : sa;
  return sa.length <= sb.length ? sa : sb;
}
/**
 * What a tap on a feature chooses. A feature of a piece that can still be cut is chosen itself. One that cannot (its
 * piece is a pair of pants already) stands for what it was carved off with: the nearest cut that is an end of a piece
 * that can still be cut.
 */
function promote(item) {
  const ps = piecesOf(m), cuttable = (p) => (p.ends || []).length >= 4;
  const has = (p, e) => (p.ends || []).some((q) => keyOf(q) === keyOf(e));
  if (ps.some((p) => cuttable(p) && has(p, item))) return item;
  const seen = new Set(), todo = ps.map((p, i) => i).filter((i) => has(ps[i], item));
  todo.forEach((i) => seen.add(i));
  while (todo.length) {
    const i = todo.shift();
    for (const e of ps[i].ends || []) {
      if (e.c === undefined) continue;
      const j = across(ps, i, e);
      if (j < 0 || seen.has(j)) continue;
      if (cuttable(ps[j])) return { c: e.c };
      seen.add(j); todo.push(j);
    }
  }
  return item;
}

const latencyMeter = createLatencyMeter({ capacity: 300 });
// The top line, the rate and the skips, is put away with Command+D and brought back with it (his note of Sat 5 Dec
const TOPLINE_KEY = 'fn-topline';
const APPLE_KEYS = /Mac|iPhone|iPad|iPod/.test((typeof navigator !== 'undefined' && (navigator.platform || navigator.userAgent)) || '');
const TOPLINE_HINT = ` ${APPLE_KEYS ? '\u2318D' : 'Ctrl+D'} puts this line away, and brings it back.`;
let toplineOff = false;
const fpsBtn = $('fps-meter'), fpsCanvas = $('fps-c');
const fpsCtx = fpsCanvas && fpsCanvas.getContext ? fpsCanvas.getContext('2d') : null;
const FPS_W = 412, FPS_H = 16;
// (metaDirty from the start: the note is written at the first hover or focus, with what the mark counts and how the
// screen itself can be watched; until then it is the template's short one)
let fpsDpr = 1, fpsW = FPS_W, lastMeterPaint = 0, lastMeterKey = '', metaDirty = true, fpsTabW = 0;
let meterFit = { px: 11, showGrade: true, slots: true };      // (how the line was last set: its size, whether the word of the sharpness stands in it, and whether the counts have their slots)
let meterPal = { ink: '#1a1a1f', muted: '#62615a', faint: '#8a8a93', warn: '#c2500a', bad: '#c82333', ok: '#1f8a4c', screen: '#1d6fd8' };
// The line reads one rate, the screen's Hertz and the skips: `60 fps · 120 Hz · 2 skips` (his asks of Fri 4 Dec 2026:
// "Right now, it shows three different FPS settings. Maybe just keep a single FPS and then the skips", and that
// evening: "that indicator should also have a Hertz representing the underlying screen. Which would be 120 in some
// situations. But I still aim to keep frames per second at 60"). The rate is how many frames a second the last frames
// of motion came at (latency.js, recentFps); the worst, the 1% and the 5% that stood here are in the note. The Hertz
// is the beat of the browser's frame clock, which is all a page knows of the screen (vsync.js, clock(); screenHz()).
// Whether every frame is shown in step with the screen (vsync.js): the dot and the count. Each frame is
// drawn ahead, straight after the last was handed over, so that it is ready when the browser asks (ahead.js;
// `sync=direct` in the address draws inside the browser's call, as before), and every handover is timed: one that
// comes too late for its refresh is a skip. With `sync=probe` a mark of a few pixels also goes into every frame, by
// which Chrome says when it reached the screen: kept beside the count, not in it (vsync.js says why).
// In Chrome on Android the page asks for those times of itself, and there they ARE the count (his ask of Fri 4 Dec
// 2026: "make sure that the app is instrumented so that all skips are counted. I want to see the counter on mobile, on
// Android"; "Make sure there is instrumentation that never skips"): on his Pixel 9 they were what Android itself
// recorded of the frames it presented, picture for picture, while the handover times missed most of the pictures that
// came late (vsync.js). `sync=noprobe` leaves them out there, and `sync=shown` makes them the count anywhere.
// Last in the line is the level of detail the page draws at (his note, Sat 5 Dec 2026: "the top bar should also
// indicate which quality level ... I'm running currently"): `high quality`, `medium quality` or `low quality`, the
// three tiers of governor.js (0, 1, 2), which a phone's GPU can be put on from the start and which the page steps
// between by itself while frames come late. `qualityNow` is the governor's last word (it tells of every change); the
// note says whether the level is the page's own choice, this device's for good, or held by the address (tier=).
// The line says it in two letters, HQ, MQ or LQ, since his note of Sun 6 Dec 2026, 15:54 ("the quality, maybe, uh,
// shorten the quality indicator. Right now it says high, low, medium quality, and just writes it out in words"); the
// words are in the note (QUALITY_MARKS: meter-line.js).
const QUALITY_NAMES = ['high', 'medium', 'low'];
let qualityNow = null;
const qualityName = (q = qualityNow) => (q && QUALITY_NAMES[q.tier] ? QUALITY_NAMES[q.tier] : '');
const syncCfg = parseSyncConfig(typeof location !== 'undefined' ? location.search : '', typeof location !== 'undefined' ? location.hash : '');
const SYNC_ANDROID = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent || '');
let syncProbeOn = syncCfg.probe || (SYNC_ANDROID && !syncCfg.noprobe);      // (the browser is asked when each frame was shown)
let syncTrust = syncCfg.shown || SYNC_ANDROID;                              // (and what it says is the count, not a word beside it)
setFramesAhead(syncCfg.ahead);        // (each frame is drawn straight after the last was handed over: ahead.js)
const NOOP_GPU = () => {};
const spanCollars = perf.registerStage('collars');
const spanScene = perf.registerStage('scene');
const spanWeave = perf.registerStage('weave');
const spanDiscDraw = perf.registerStage('disc.draw');
const spanPanePush = perf.registerStage('pane.push');
const spanGl3Pose = perf.registerStage('gl3.pose');
let flagsSnap = getFlags(), knobsSnap = getKnobs();
onFlagsChange(() => {
  flagsSnap = getFlags();
  bareFluidRimKey = '';
  if (fluid && fluidy()) { fluid.setOverlayDirty(true); dirty2 = true; }
});
onKnobsChange(() => { knobsSnap = getKnobs(); });

const syncMon = createSyncMonitor({ absSlowShare: STEADY_SLOW_SHARE });
let skipLog = null;
const fidelity = createFidelityTracker({
  spatialStats: true,
  onPop: () => {
    metaDirty = true;
    schedulePaintLatency(true);
    if (skipLog) skipLog.onPopsChanged();
  },
  onAnomaly: () => {
    metaDirty = true;
    schedulePaintLatency(true);
    if (skipLog && typeof skipLog.onAnomalyChanged === 'function') skipLog.onAnomalyChanged();
  },
});
fidelity.suppress(1000);
let fidelityGlAttached = false;
let fidelityLastZoom = 1;
let fidelityReadbackTimer = 0;
let fidelityReadbackTimerDelay = 0;
let lastFidelityPollAt = 0;
let lastNonFluidProbeAt = 0;
let wantNonFluidProbe = false;
let lastGlErrCheckAt = 0;
let viewSwitchStartAt = typeof performance !== 'undefined' ? performance.now() : 0;
let viewSwitchPending = false;
let probe2dCanvas = null;
let probe2dCtx = null;
const FIDELITY_POLL_MIN_MS = 120;
const QUALITY_TRANSITION_KINDS = new Set(['tier-change', 'child-drop', 'child-init', 'dye-res', 'render-res', 'drs-snap', 'quality-switch', 'bloom-levels', 'octave']);
function markViewSwitch() {
  if (frameDrawCount > 0) {
    viewSwitchStartAt = performance.now();
    viewSwitchPending = true;
  }
  wantNonFluidProbe = true;
}
function runNonFluidProbe() {
  if (loop.isInTick() || inTick || isFrameHandoverPending()) return false;
  if (fluidy() && fluid.hasDomain() && fluid.isActive() && shown2()) return false;
  const now = performance.now();
  const isHypDisc = Boolean(m && m.kind === 'H' && activeChart() === 'disc');
  const glActive = !!(disc.isGlActive && disc.isGlActive());
  if (glActive) {
    const glProbe = disc.pollGlProbe ? disc.pollGlProbe() : null;
    if (glProbe && glProbe.buf) {
      lastNonFluidProbeAt = now;
      fidelity.sampleCanvasPixels(glProbe.buf, glProbe.w, glProbe.h, {
        source: print ? print.kind : '',
        isHyperbolicDisc: isHypDisc,
      });
      return true;
    }
    return false;
  }
  const c2El = $('c2');
  if (c2El && c2El.width >= 32 && c2El.height >= 32 && typeof document !== 'undefined') {
    if (!probe2dCanvas) {
      probe2dCanvas = document.createElement('canvas');
      probe2dCanvas.width = 32;
      probe2dCanvas.height = 32;
      probe2dCtx = probe2dCanvas.getContext('2d', { willReadFrequently: true });
    }
    if (probe2dCtx) {
      try {
        probe2dCtx.clearRect(0, 0, 32, 32);
        probe2dCtx.drawImage(c2El, 0, 0, 32, 32);
        const img = probe2dCtx.getImageData(0, 0, 32, 32);
        lastNonFluidProbeAt = now;
        fidelity.sampleCanvasPixels(img.data, 32, 32, {
          source: print ? print.kind : '',
          isHyperbolicDisc: isHypDisc,
        });
        return true;
      } catch { /* ignore tainted/empty canvas */ }
    }
  }
  return false;
}
function scheduleGlErrorCheck(now) {
  if (now - lastGlErrCheckAt < 2000) return;
  lastGlErrCheckAt = now;
  later('fidelity.glErr', () => {
    const g = (fluid && fluid.gl && fluid.gl.gl) || chainGl;
    if (!g || (typeof g.isContextLost === 'function' && g.isContextLost())) return;
    try {
      const err = g.getError();
      if (err && err !== g.NO_ERROR) {
        fidelity.recordAnomaly('gl-error', { code: err, source: print ? print.kind : '' });
      }
    } catch { /* ignore */ }
  }, 0.5);
}
function clearFidelityReadbackTimer() {
  if (fidelityReadbackTimer) {
    clearTimeout(fidelityReadbackTimer);
    fidelityReadbackTimer = 0;
    fidelityReadbackTimerDelay = 0;
  }
}
function runFidelityReadback(flushStale = false) {
  if (!fidelityGlAttached || !fidelity.hasPendingReadback()) return false;
  if (loop.isInTick() || inTick || isFrameHandoverPending()) return false;
  const now = performance.now();
  const res = fidelity.pollReadback(now, { flush: flushStale, flushStale });
  lastFidelityPollAt = now;
  if (res.popsDelta > 0) {
    metaDirty = true;
    schedulePaintLatency(true);
    if (skipLog) skipLog.onPopsChanged();
  }
  if (res.pending) scheduleFidelityReadback(false);
  return true;
}
function scheduleFidelityReadback(urgent = false) {
  if (!fidelityGlAttached || !fidelity.hasPendingReadback()) return;
  const now = performance.now();
  if (loop.isActive()) {
    if (urgent || now - lastFidelityPollAt >= FIDELITY_POLL_MIN_MS) {
      later('fidelity.readback', () => {
        if (!urgent && performance.now() - lastFidelityPollAt < FIDELITY_POLL_MIN_MS) return;
        runFidelityReadback(false);
      }, 2.0);
    }
  }
  const wantDelay = loop.isActive() ? 180 : 16;
  if (fidelityReadbackTimer) {
    if (wantDelay >= fidelityReadbackTimerDelay) return;
    clearTimeout(fidelityReadbackTimer);
    fidelityReadbackTimer = 0;
  }
  fidelityReadbackTimerDelay = wantDelay;
  fidelityReadbackTimer = setTimeout(() => {
    fidelityReadbackTimer = 0;
    fidelityReadbackTimerDelay = 0;
    if (!fidelityGlAttached || !fidelity.hasPendingReadback()) return;
    if (loop.isInTick() || inTick || isFrameHandoverPending()) {
      scheduleFidelityReadback(urgent);
      return;
    }
    if (loop.isActive()) {
      later('fidelity.readback', () => runFidelityReadback(false), 2.0);
      scheduleFidelityReadback(false);
      return;
    }
    runFidelityReadback(true);
  }, wantDelay);
}
let syncSerial = -1, syncSerialT = 0, syncDrew2 = -1, syncDrew3 = -1, syncRebuildsSeen = 0, syncFade = 0, syncSkipsSeen = 0, perfSkipsSeen = 0, syncLag = 0, syncLagT = 0;
let pendingLatencyForce = false;
function schedulePaintLatency(force = false) {
  if (force) pendingLatencyForce = true;
  later('meter.paint', () => {
    const f = pendingLatencyForce;
    pendingLatencyForce = false;
    paintLatency(f);
  });
}
function syncChanged() {
  const st = syncMon.stats();
  metaDirty = true;
  if (st.skips !== syncSkipsSeen) {
    syncSkipsSeen = st.skips;
    if (skipLog) skipLog.onSkipsChanged();
    schedulePaintLatency(true);
    clearTimeout(syncFade);
    syncFade = setTimeout(() => schedulePaintLatency(true), 1600);      // (the mark goes from red to amber)
  } else schedulePaintLatency(false);
}
const syncProbe = createPresentationProbe((n, at) => { if (syncProbeOn && syncMon.presented(n, at)) syncChanged(); });      // (a time that comes back after it was switched off is let go)
if (syncProbe) syncProbe.set(syncProbeOn);
/** Are the browser's times the count? Where it can be asked, is asked, and its times are trusted. */
const syncByShown = () => !!syncProbe && syncProbeOn && syncTrust;
syncMon.setTrust(syncByShown());
let hzPaint = 0;
const SCREEN_KEY = 'fn-sync-screen';
const screenLink = createScreenLink({
  onHeld: (t, n, how) => { const counted = syncMon.screen(t, n, how); if (counted) syncChanged(); return counted; },
  onChange: () => { metaDirty = true; paintLatency(true); syncLatencyMeta(); },
});
/** The monitor's numbers, with what the helper says of the screen beside them (what the mark and its note are made from). */
function syncStats() {
  const st = syncMon.stats();
  st.screen = screenLink.stats();
  return st;
}
/** Listen to the helper, or stop; `keep` writes it down for this browser's next visit (never for a helper at an address of its own: the checks'). */
function setScreenWatch(on, { keep = true, url = null } = {}) {
  const ok = screenLink.set(on, url);
  if (ok && keep && !url) { try { if (on) localStorage.setItem(SCREEN_KEY, '1'); else localStorage.removeItem(SCREEN_KEY); } catch { /* a page that may keep nothing still listens */ } }
  return ok;
}
/** What the page was doing in the frame just drawn, for a frame that took long (vsync.js keeps it with the frame). */
function frameNote() {
  const parts = [];
  if (syncLagT === syncSerialT && syncLag >= 1.5) parts.push(`its script began ${syncLag.toFixed(1)} ms late`);
  if (sceneStats.fullRebuilds > syncRebuildsSeen) parts.push(`the tiles were walked afresh${sceneStats.lastRebuildWhy ? ` (${sceneStats.lastRebuildWhy})` : ''}`);
  // Attribute top-2 perf.js stages for this frame (works for Fluid/Jets, sliders, both(), and steady crawls).
  const rec = perf.ring(1)[0];
  let addedPerf = 0;
  if (rec && rec.stages && rec.tRaf === syncSerialT) {
    let top1Name = '', top1Ms = 0, top2Name = '', top2Ms = 0;
    for (const [k, v] of Object.entries(rec.stages)) {
      if (!(v >= 0.5)) continue;
      if (v > top1Ms) { top2Name = top1Name; top2Ms = top1Ms; top1Name = k; top1Ms = v; }
      else if (v > top2Ms) { top2Name = k; top2Ms = v; }
    }
    if (top1Name) { parts.push(`${top1Name} ${top1Ms.toFixed(1)} ms`); addedPerf++; }
    if (top2Name) { parts.push(`${top2Name} ${top2Ms.toFixed(1)} ms`); addedPerf++; }
  }
  if (!addedPerf) {
    const add = (name, ms) => { if (ms >= 1) parts.push(`${name} ${ms.toFixed(1)} ms`); };
    if (syncDrew2 === syncSerial) { add('scene', times.scene); add('paint', times.paint); add('weave', times.weave); add('collars', times.collars); }
    if (syncDrew3 === syncSerial && times.gl3) for (const [k, v] of Object.entries(times.gl3)) if (typeof v === 'number') add(`surface ${k}`, v);
  }
  return parts.join(', ');
}
// (frames drawn ahead, frame clock, and post-frame end clock are owned by loop.js)
loop.configure({
  perf,
  onHandoverEvent: (t, late) => { if (syncMon.handed(t, late)) syncChanged(); },
  onClockEvent: (t) => { if (syncMon.clock(t)) { metaDirty = true; clearTimeout(hzPaint); hzPaint = setTimeout(() => schedulePaintLatency(true), 200); } },
  onFrameEnd: (n, at) => {
    if (syncMon.ended(n, at, frameNote)) syncChanged();
    syncRebuildsSeen = sceneStats.fullRebuilds;
  },
});
// (the tiler's walk ahead waits for post-frame slack, time-sliced to 1.4 ms so 120 Hz beats never skip: loop.js, later)
setSceneDefer((fn) => later('scene.ahead', fn, 1.4));
function sizeLatencyCanvas() {
  if (!fpsCanvas || !fpsCtx) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  fpsW = Math.max(120, Math.min(FPS_W, Math.round(fpsCanvas.clientWidth || FPS_W)));       // (as wide as the line it stands in lets it be)
  const pw = Math.round(fpsW * dpr), ph = Math.round(FPS_H * dpr);
  if (fpsCanvas.width !== pw || fpsCanvas.height !== ph) {
    fpsCanvas.width = pw;
    fpsCanvas.height = ph;
  }
  fpsDpr = dpr;
  paintLatency(true);
}
/**
 * The screen's refresh rate as the page has it: the beat of the browser's frame clock, measured while the page moves
 * (vsync.js, clock()). Before anything has moved (`sure` false) it is what the pattern's pacer made of the clock when
 * the page opened or came back into view (its probe of 14 frames). `paceHz` and `every`: the rate the pacer of the
 * last frame went by, and every how-manyth refresh it drew (the note says so where the two rates differ).
 */
function screenHz() {
  let pace = { hz: 60, div: 1 };
  try { pace = { hz: motionPacer.hz() || 60, div: motionPacer.div() || 1 }; } catch (e) { /* (the pacer is made further down: not yet) */ }
  const c = syncMon.clockHz(), drawn = syncSerial >= 0;
  if (c > 0) return { hz: c, sure: true, paceHz: drawn ? paceOpts.hz : pace.hz, every: drawn ? paceOpts.div : pace.div };
  return { hz: pace.hz, sure: false, paceHz: pace.hz, every: pace.div };
}
/**
 * What the meter's line says: the rate of the last frames, the screen's Hertz, then the sync mark's dot and count
 * (vsync.js). `text` is the line as it is read; a count of 0 stands there too, so that the counter is seen to be there.
 */
function meterFace(now = performance.now()) {
  const st = latencyMeter.stats();
  const targetHz = Math.max(30, Math.round((typeof motionPacer !== 'undefined' && motionPacer.drawHz ? motionPacer.drawHz() : 60) || 60));
  const fps = fmtFps(st.recentFps);
  const fpsTone = st.n === 0 ? 'faint' : st.recentFps < 0.45 * targetHz ? 'bad' : st.recentFps < 0.85 * targetHz ? 'warn' : 'ink';
  const sm = syncMark(syncStats(), now);
  const skips = sm.skips || '0 skips', skipTone = sm.skips ? sm.skipTone : st.n === 0 ? 'faint' : 'muted';
  const scr = screenHz(), hz = String(Math.round(scr.hz)), hzTone = scr.sure ? 'muted' : 'faint';
  const fidSt = fidelity.get();
  const fm = fidelityMark(fidSt, now);
  const pops = fm.popsText, popTone = st.n === 0 && fidSt.pops === 0 ? 'faint' : fm.popTone;
  const grade = fm.grade, gradeTone = st.n === 0 && fm.grade === 'sharp' ? 'faint' : fm.gradeTone;
  const quality = qualityName(), qualityTone = qualityNow && qualityNow.tier > 0 ? 'ink' : 'muted';
  return {
    fps, fpsTone, hz, hzTone, screenHz: scr.hz, skips, skipTone, screens: sm.skips ? sm.screens : '', sm,
    pops, popTone, grade, gradeTone,
    quality, qualityTone,
    text: `${fps} fps · ${hz} Hz · ${skips}${sm.skips && sm.screens ? `, ${sm.screens}` : ''} · ${pops} · ${grade}${quality ? ` · ${QUALITY_MARKS[quality] || quality}` : ''}`,
  };
}
function paintLatency(force = false, now = performance.now(), as = null) {
  if (!fpsCtx) return;
  if (!force && now - lastMeterPaint < 150) return;
  // (`as`: a check paints the line once as it would stand with other parts in it, fn.meterAs)
  let f = meterFace(performance.now());
  if (as) f = { ...f, ...as, sm: { ...f.sm, ...(as.sm || {}) } };
  const sm = f.sm;
  const key = `${f.fps}|${f.fpsTone}|${f.hz}|${f.hzTone}|${f.skips}|${f.skipTone}|${f.screens}|${f.pops}|${f.popTone}|${f.grade}|${f.gradeTone}|${f.quality}|${isDark() ? 1 : 0}|${fpsDpr}|${fpsW}|${sm.dot}|${sm.solid ? 1 : 0}|${sm.ring ? 1 : 0}`;
  lastMeterPaint = now;
  if (!force && key === lastMeterKey) return;
  lastMeterKey = key;

  const ctx = fpsCtx;
  ctx.setTransform(fpsDpr, 0, 0, fpsDpr, 0, 0);
  ctx.clearRect(0, 0, fpsW, FPS_H);
  ctx.textBaseline = 'middle';
  const y = FPS_H * 0.5 + 0.5;
  // what stands in the line: the sync mark's dot (in a ring while the screen itself is watched), the rate, the
  // screen's Hertz, the count of skips, how many of them were the screen's own, visual pops, sharpness grade, and quality; words (0) and numbers (1)
  const DOT = null, mu = meterPal.muted, LEAD = 3, AFTER = sm.ring ? 12.5 : 11;      // (the ring takes a little room of its own)
  // Nothing in the line slides when a number in it changes its length (his note of Sun 6 Dec 2026, 15:54: "the top
  // line which gives the hertz and frames per second, um, I don't want it to jerk when it switches from sixty to one
  // hundred and twenty hertz, so pad it properly so that they don't slide around"). The rate and the Hertz each
  // stand in a slot three digits wide, set to its right (a fourth member: so many digits), so 60 or 120, 9.5 or 59,
  // what stands after them keeps its place. A count of one takes the room of its plural ("1 skip", "2 skips"), and
  // the word of the sharpness the room of the widest of its three (a fourth member: the words). The counts of
  // skips and of pops have slots as well, three digits each, the number at the right of its slot and its word
  // after it, so a count that grows moves nothing that stands after it until it passes 999 (his note of that day,
  // 18:29: "if the skips increases, I don't want this to affect the text after. So pre-allocate some space").
  // (meter-line.js: partRoom, countParts)
  const [skipN, skipWord] = countParts(f.skips), [popN, popWord] = countParts(f.pops), popPaint = meterPal[f.popTone || 'muted'];
  /** The line's parts: with the word of the sharpness or without it, the counts in their slots or as wide as they are. */
  const partsOf = (withGrade, withSlots) => {
    const digits = withSlots ? COUNT_DIGITS : 0;
    const list = [DOT, [f.fps, 1, meterPal[f.fpsTone], 3], [' fps', 0, mu], [' · ', 0, mu], [f.hz, 1, meterPal[f.hzTone], 3], [' Hz', 0, mu], [' · ', 0, mu], [skipN, 1, meterPal[f.skipTone], digits], [skipWord, 1, meterPal[f.skipTone]]];
    if (f.screens) list.push([', ', 0, mu], [f.screens, 0, meterPal.screen]);
    list.push([' · ', 0, mu], [popN, 1, popPaint, digits], [popWord, 1, popPaint]);
    if (withGrade) list.push([' · ', 0, mu], [f.grade, 0, meterPal[f.gradeTone || 'muted'], ['sharp', 'soft', 'blurry']]);
    if (f.quality) list.push([' · ', 0, mu], [QUALITY_MARKS[f.quality] || f.quality, 1, meterPal[f.qualityTone]]);
    return list;
  };
  const fontOf = (kind, px) => (kind ? `650 ${px}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace` : `500 ${px}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`);
  // (the room a part takes, and how far into it its text begins; the font is left set for the part)
  const roomOf = (g, px) => partRoom(g, (t, kind) => { ctx.font = fontOf(kind, px); return ctx.measureText(t).width; });
  const widthAt = (list, px) => {
    let w = 0;
    for (const g of list) { if (g === DOT) { w += (LEAD + AFTER) * px / 11; continue; } w += roomOf(g, px).room; }
    return w;
  };
  // (on a screen narrower than the line: when healthy (0 pops & sharp), the default "sharp" is left out; then the
  // counts give up the room kept for them and are as wide as they are; and only then the line is set smaller,
  // never cut off. Until Sun 6 Dec 2026 the word "quality" stood in it, and went first. A phone 360 px wide has
  // room for the whole line with its slots; it is the count of the screen's own skips, where the screen itself is
  // watched, that makes a line too long for it.)
  const room = 0.96 * fpsW;
  let showGrade = true, slots = true;
  let segs = partsOf(true, true);
  if (f.grade === 'sharp' && f.pops === '0 pops' && widthAt(segs, 11) > room) {
    showGrade = false;
    segs = partsOf(false, true);
  }
  if (widthAt(segs, 11) > room) {
    slots = false;
    segs = partsOf(showGrade, false);
  }
  let px = 11;
  for (; px > 7; px -= 0.5) if (widthAt(segs, px) <= room) break;
  meterFit = { px, showGrade, slots };
  let x = 0;
  for (const g of segs) {
    if (g === DOT) {
      const k = px / 11;
      x += LEAD * k;
      ctx.beginPath();
      if (sm.solid) { ctx.fillStyle = meterPal[sm.dot]; ctx.arc(x + 3.5 * k, y - 0.5, 3.3 * k, 0, 2 * Math.PI); ctx.fill(); }
      else { ctx.strokeStyle = meterPal[sm.dot]; ctx.lineWidth = 1.4 * k; ctx.arc(x + 3.5 * k, y - 0.5, 2.7 * k, 0, 2 * Math.PI); ctx.stroke(); }      // (hollow: by the frame clock alone)
      if (sm.ring) { ctx.beginPath(); ctx.strokeStyle = meterPal.screen; ctx.lineWidth = 1.1 * k; ctx.arc(x + 3.5 * k, y - 0.5, 5.7 * k, 0, 2 * Math.PI); ctx.stroke(); }      // (a ring: the screen itself is watched)
      x += AFTER * k;
      continue;
    }
    const r = roomOf(g, px);
    ctx.fillStyle = g[2];
    ctx.fillText(g[0], x + r.at, y);                                         // (a number: at the right of its slot)
    x += r.room;
  }
  // (the line stays at the top of the screen over whatever the page scrolls under it: the ground behind it is only
  // as wide as what is written, page.css; avoid style invalidation mid-motion unless width grows > 4 px)
  const tab = Math.min(fpsW, Math.ceil(x) + 10);
  if (fpsBtn && (fpsTabW === 0 || tab > fpsTabW + 4 || (force && fpsTabW - tab > 16))) {
    fpsTabW = tab;
    fpsBtn.style.setProperty('--fps-tab', `${tab}px`);
  }
}
/** What the note says of the level of detail: which, and who chose it. */
function qualityNote() {
  let q = qualityNow;
  try { q = governor.snapshot(); } catch (e) { /* (the governor is made further down: not yet) */ }
  if (!q || !qualityName(q)) return '';
  const who = q.mode === 'manual' ? 'held there by the address (tier=)' : q.mode === 'locked' ? 'this device draws everything in full' : 'the page lowers the detail by itself while frames come late, and raises it again';
  return ` Quality: ${qualityName(q)} (level ${q.tier + 1} of 3; ${who}); the line says ${QUALITY_MARKS[qualityName(q)]}.`;
}
function syncLatencyMeta() {
  if (!fpsBtn) return;
  const st = latencyMeter.stats();
  const syncTxt = syncTitle(syncStats(), { ahead: framesAhead() }) + qualityNote() + ' ' + fidelityTitle(fidelity.get());
  // (the Hertz in the line: the screen's rate by the frame clock, and how the page's pacer stands to it)
  const scr = screenHz();
  const screenTxt = screenRateNote(scr.hz, { paceHz: scr.paceHz, every: scr.every, phone: SYNC_ANDROID });
  if (st.n === 0) {
    fpsBtn.title = `Frames a second while the pattern or the surface moves, then the screen's refresh rate, then the skips. ${screenTxt} ${syncTxt} Click to reset.${TOPLINE_HINT}`;
    fpsBtn.setAttribute('aria-label', `Frames a second: nothing has moved yet. ${screenTxt} ${syncTxt} Click to reset.${TOPLINE_HINT}`);
    return;
  }
  // ("came late", not "skips": the note has one count of skips, the sync mark's. This one is the frame clock's part of
  // it within the last frames timed, and stays 0 for a picture handed over late in a frame that came on time.)
  const msg = `${fmtFps(st.recentFps)} frames a second over the last ${st.recentN} frames of motion (pattern & surface). Of the last ${st.n} (${st.skips} of them came late): worst ${fmtFps(st.worstFps)} fps (${fmtMs(st.worstMs)}), 1% ${fmtFps(st.p99Fps)} fps (${fmtMs(st.p99Ms)}), 5% ${fmtFps(st.p95Fps)} fps (${fmtMs(st.p95Ms)}), median ${fmtFps(st.medianFps)} fps (${fmtMs(st.medianMs)}). ${screenTxt} ${syncTxt} Click to reset.${TOPLINE_HINT}`;
  fpsBtn.title = msg;
  fpsBtn.setAttribute('aria-label', msg);
}
const paceOpts = { hz: 60, div: 1 };
function recordFrame(stream, t, pace = null) {
  const src = pace || motionPacer.snapshot();
  paceOpts.hz = src.hz;
  paceOpts.div = src.div;
  const sn = syncMon.frame(stream, t, src.hz, src.div);
  if (syncMon.skips() !== syncSkipsSeen) syncChanged();      // (a skip that waited for the browser's word and got none is counted with this frame)
  if (sn !== syncSerial) {            // (the first of the page's streams to draw in this animation frame)
    syncSerial = sn;
    syncSerialT = t;
    if (syncProbe) syncProbe.mark(sn);
    loop.armFrameEnd(sn);
  }
  if (stream === 'surface') syncDrew3 = sn; else syncDrew2 = sn;
  const r = latencyMeter.frame(stream, t, paceOpts);
  if (r.dt > 0) {
    metaDirty = true;
    if (r.newWorst || t - lastMeterPaint >= 150) schedulePaintLatency(r.newWorst);
  }
}
function endStreak(stream) {
  if (!stream || stream === 'pattern') { lastActiveAt = 0; idleTicks = 0; }
  latencyMeter.breakStreak(stream);
  syncMon.rest(stream);
  if (skipLog) skipLog.onMotionEnd();
  if (metaDirty) {
    paintLatency(true);
    syncLatencyMeta();
    metaDirty = false;
  }
}
function setTopline(on, keep = true) {
  toplineOff = !on;
  rootEl.classList.toggle('no-topline', toplineOff);
  if (keep) { try { if (toplineOff) localStorage.setItem(TOPLINE_KEY, '0'); else localStorage.removeItem(TOPLINE_KEY); } catch { /* nothing kept */ } }
  if (!toplineOff) { sizeLatencyCanvas(); metaDirty = true; }
  // (the pictures stand a line higher or lower: the main one is fitted to the window anew)
  if (typeof fitMain === 'function') fitMain();
  return !toplineOff;
}
if (fpsBtn) {
  try { if (localStorage.getItem(TOPLINE_KEY) === '0') { toplineOff = true; rootEl.classList.add('no-topline'); } } catch { /* nothing kept */ }
  window.addEventListener('keydown', (ev) => {
    if (ev.code !== 'KeyD' && ev.key !== 'd' && ev.key !== 'D') return;
    if (ev.altKey || ev.shiftKey || !(APPLE_KEYS ? ev.metaKey && !ev.ctrlKey : ev.ctrlKey && !ev.metaKey)) return;
    ev.preventDefault();                                                   // (no bookmark)
    if (!ev.repeat) setTopline(toplineOff);
  });
  fpsBtn.addEventListener('click', () => {
    if (skipLog) skipLog.onSyncReset();
    latencyMeter.reset();
    syncMon.reset();
    fidelity.reset();
    screenLink.reset();
    syncSkipsSeen = 0;
    perfSkipsSeen = 0;
    metaDirty = false;
    paintLatency(true);
    syncLatencyMeta();
  });
  fpsBtn.addEventListener('pointerenter', () => { if (metaDirty) { syncLatencyMeta(); metaDirty = false; } });
  fpsBtn.addEventListener('focus', () => { if (metaDirty) { syncLatencyMeta(); metaDirty = false; } });
}

// ---------------------------------------------------------------------------------------------------------------
// the two pictures
const stage2 = $('p2').parentElement;
const motionPacer = createMotionPacer(parseMotionConfig(
  typeof location !== 'undefined' ? location.search : '',
  typeof location !== 'undefined' ? location.hash : '',
));
loop.setPacer(motionPacer);
motionPacer.probeDisplayHz(14);
// (the line's Hertz stands on that probe until something moves: written once it is done, and once more for a slow start)
const paintAfterProbe = () => { for (const ms of [450, 1500]) setTimeout(() => { metaDirty = true; paintLatency(true); }, ms); };
paintAfterProbe();

let eyeAt = null;             // where the eye was when the loop round the two chosen was last worked out
// (Unfold's picture lies over the figure and is seen through the stage's camera: unfoldview.js. After every frame of
// the stage it is told, and looks again from where the stage looks now. Set when the view is first made.)
let guestEye = null;
// (while Unfold is open, what the stage's camera holds is the view's to say: the frame of the figure, grown as the
// sheet opens and the copies are laid. null: the figure's own frame.)
let guestFrame = null;
const stage = createStage3($('c3'), $('labels3'), {
  // (the keyboard's left and right arrows are the book's on this page: the figure turns by them with Shift)
  sideKeysShift: () => bookWalks(),
  // (a tap chooses only while Decompose is pressed: until then the picture is only looked at)
  onTap: (end) => { hush(); if (!decomposing) return; choose(end ? promote(endOf(end)) : null); },
  // (which way two opposite ends will part depends on where he looks from: turned far enough, the arc is drawn again)
  onChange: () => {
    if (guestEye) guestEye();
    if (sel.length === 2 && eyeAt) { const e = stage.eye(); if (e[0] * eyeAt[0] + e[1] * eyeAt[1] + e[2] * eyeAt[2] < 0.9945) { dirty3 = true; request(); } }
    // (the address holds where he looks from: written a little after he stops turning)
    const v = stage.view, k = v ? v.az + '|' + v.el + '|' + v.zoom + '|' + v.roll : '';
    if (k !== eyeSeen) { const first = eyeSeen === null; eyeSeen = k; if (!first) { touch(); if (skipLog) skipLog.recordAction('surface-turn'); } }
  },
  onFrame: (at, pace) => recordFrame('surface', at, pace),
  onIdle: () => endStreak('surface'),
  onStill: (at) => syncMon.idle(at),
  pacer: motionPacer,
  loop,
  perf,
  isWheelZoomKey: () => zKeyHeld,
});
let eyeSeen = null;
$('c3').addEventListener('pointermove', (ev) => { if (ev.buttons || ev.pointerType === 'touch') return; if (!decomposing) { ev.currentTarget.style.cursor = ''; return; } const r = stage.rect(); ev.currentTarget.style.cursor = stage.pick(ev.clientX - r.left, ev.clientY - r.top) ? 'pointer' : ''; });
let disc = null;
fluid = createFluidLoop({
  canvas: $('c2'),
  stage2,
  fluidBarEl: $('draw-btn'),
  fluidBtns: [$('draw-btn')].filter(Boolean),
  onJetsLook: () => { if (m) address(); markViewSwitch(); if (skipLog) { skipLog.onViewChange('jets-look'); skipLog.recordAction('jets-look'); } },
  getModel: () => m,
  getPrintKind: () => print.kind,
  getChartKind: () => activeChart(),
  getUhpAngle: () => uhpAngle,
  getRiemannView: () => riemannView,
  getLpPanY: () => lpPanY,
  getCellScale: () => disc.cellScale,
  getMotionShutter: () => motionPacer.getConfig().shutter,
  isDark,
  getTier: () => (typeof governor !== 'undefined' && governor ? governor.tier : 0),
  isShown2: () => shown2(),
  isDecomposing: () => decomposing,
  getDisc: () => disc,
  hush: () => hush(),
  hitAt: (p, unit) => hitAt(p, unit),
  choose: (item) => choose(item),
  promote: (item) => promote(item),
  onSetPrint: (kind) => setPrint(kind),
  onSyncMarksUI: () => syncMarksUI(),
  onPaneOff: () => paneOff(),
  request,
  perf,
});
knobsSnap = getKnobs();

let lastPanAddrAt = -Infinity;
disc = createDisc($('c2'), {
  // (with the scissors on a tap chooses a feature; with them off it plays the generator under it: playAt)
  onTap: (p, unit) => { if (!decomposing) { if (!goCaught) playAt(p, unit); return; } const hit = hitAt(p, unit); choose(hit ? promote(hit) : null); },
  // (the hand moves the picture under a slide that goes on, and the slide goes on: handOnPlay)
  onPan: (from, to, batch = false, anew = false) => { if (skipLog) skipLog.recordAction('drag'); glide = null; handOnPlay(); unslide(); movePattern(from, to, batch, anew); },
  onTurn: (p, a) => { if (skipLog) skipLog.recordAction('turn'); glide = null; handOnPlay(); unslide(); turnPattern(p, a); },      // (two fingers turning about each other)
  onPanEnd: () => {
    settleAll();
    if (!inTick) panePush(false);
    probedSlideId = null;
    fluid.setOverlayDirty(true);
    dirty2 = true;
    request();
    later('pan.address', () => {
      const now = performance.now();
      if (disc.hasHand() || disc.moving() || now - lastPanAddrAt < 350) { touch(); return; }
      lastPanAddrAt = now;
      address();
    });
  },
  onMotion: () => request(),                                              // (a drag, a swipe, a fling: made in tick, a frame at a time)
  // Mouse, pencil, and finger all continue with two-finger-drag inertia when let go while moving (RUN_TAU = 500 ms),
  // while dragging strictly 1:1 under the pointer while held down and stopping strictly if rested before release.
  onReset: () => centre(),
  // (false: the picture is as large or as small as it gets, and has not changed: a zoom's run ends there)
  onZoom: (factor, x, y) => { if (skipLog) skipLog.recordAction('zoom'); glide = null; unslide(); return zoomPattern(factor, x, y); },
  isWheelZoomKey: () => zKeyHeld,
  isPainting: () => fluid.isPainting(),
  onPaintStart: (at, pointerId, localXY) => { if (skipLog) skipLog.recordAction('paint'); fluid.onPaintStart(at, pointerId, localXY); },
  onPaintMove: (fromPt, toPt, pointerId, localXY) => fluid.onPaintMove(fromPt, toPt, pointerId, localXY),
  onPaintEnd: (pointerId, wasTap, pt, unit, screenXY) => fluid.onPaintEnd(pointerId, wasTap, pt, unit, screenXY),
});
const chainGl = stage2 ? stage2.querySelector('canvas.chain-gl')?.getContext('webgl2') : null;
if (chainGl) perf.registerGl('chain', chainGl);
const _syncPx = new Uint8Array(4);
const finishGlSync = (gl) => {
  if (!gl || (gl.isContextLost && gl.isContextLost())) return;
  try {
    if (typeof gl.finish === 'function') gl.finish();
    if (typeof gl.readPixels === 'function') {
      const prevFb = typeof gl.getParameter === 'function' ? gl.getParameter(gl.FRAMEBUFFER_BINDING) : null;
      if (prevFb) gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, _syncPx);
      if (prevFb) gl.bindFramebuffer(gl.FRAMEBUFFER, prevFb);
    }
  } catch { /* context lost */ }
};
const finishChainGl = () => finishGlSync(chainGl);
let inTick = false;
let frameAccH = psuI();
// (the flat plane: what this frame's moves come to, slides and turns alike, as one motion [cos, sin, x, y] of the picture's own
// plane. Until Fri 4 Dec 2026 it was the slide alone, and a turn was drawn with no shutter: buildFrameMotion.)
let frameAccE = eI();
let fidFrameAccH = psuI();
let fidFrameAccE = eI();
let fidPrevSphereView = null;
let fidPrevPeircePan = null;
let fidPrevRiemannView = null;
let fidPrevLpPanY = 0;
let fidSlideDelta = 0;
let slideSettleFrames = 0;
let lastFrameBlurred = false;
let frameDrawCount = 0, blurredDrawCount = 0;
// ---------------------------------------------------------------------------------------------------------------
// The pattern is drawn by the Poincaré pane of "Two features, two handles" (his ask, Sun 29 Nov 2026: "For the
// Poincaré disk, reuse the poincare visualizer developed in https://spacesheep.dev/@yaroslavvb/two-features-two-handles
// page"): createPattern on the canvas #p2, with its WebGL canvas behind. It takes one convex tile with its edges
// glued (pane.js cuts it out of this page's tiling) and the print once, and lays the copies itself. This page's own
// canvas lies over it for what is said about the pattern: what is chosen, the names, the cuts, what Cut would do.
//
// The pane has its own view V (it slides under the finger, with a coast). This page's state has one too (st.view:
// how the standing pair of pants lies in the picture), which the address, the taps and the target go by. They are
// kept as one: st.view = V B, with B how the standing pair of pants lies in the pane's own frame.
let pane = null, paneOn = false, paneStale = false, paneB = null, paneV = null, paneReach = 0, paneSig = '', paneWant = true, paneBuilds = 0, paneMark = null;
const sameMat9 = (a, b) => !!(a && b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3] && a[4] === b[4] && a[5] === b[5] && a[6] === b[6] && a[7] === b[7] && a[8] === b[8]);
try { pane = createPattern($('p2'), { canWheel: () => true, externalPacer: true }); } catch { pane = null; }
let paneGl = stage2 ? stage2.querySelector('canvas.pat-gl')?.getContext('webgl2') : null;
if (paneGl) perf.registerGl('pane', paneGl);
const finishPaneGl = () => {
  if (!paneGl && stage2) {
    paneGl = stage2.querySelector('canvas.pat-gl')?.getContext('webgl2') || null;
    if (paneGl) perf.registerGl('pane', paneGl);
  }
  finishGlSync(paneGl);
};
const fluidInitStats = fluid ? fluid.stats() : null;
let prevGovTier = -1;
let prevNonFluidDrs = 1.0;
let prevNonFluidPrint = '';
const governor = createGovernor({
  getGl: () => (fluid && fluid.gl && fluid.gl.gl) || chainGl || paneGl || (stage && stage.ok && $('c3') && $('c3').getContext ? $('c3').getContext('webgl2') : null),
  isPhone: fluidInitStats ? !!fluidInitStats.isPhone : undefined,
  isTouch: fluidInitStats ? !!fluidInitStats.isMobile : undefined,
  baseIters: fluidInitStats && Number.isFinite(fluidInitStats.pressureIters) ? fluidInitStats.pressureIters : undefined,
  onTierChange: (snap) => {
    const prevTier = prevGovTier;
    qualityNow = snap || qualityNow;
    if (snap && Number.isFinite(snap.tier)) prevGovTier = snap.tier;
    if (prevTier >= 0 && snap && snap.tier !== prevTier) {
      fidelity.noteTransition('tier-change', {
        fromTier: prevTier,
        toTier: snap.tier,
        reason: snap.reason,
        mode: snap.mode,
        abrupt: false,
      });
      if (skipLog && typeof skipLog.recordTierChange === 'function') {
        skipLog.recordTierChange({
          kind: 'tier',
          fromTier: prevTier,
          toTier: snap.tier,
          reason: snap.reason,
          mode: snap.mode,
          gpuClass: snap.gpuClass,
          recentGpuSkipPct: snap.recentGpuSkipPct,
        });
      }
    }
    metaDirty = true;
    paintLatency(true);
    knobsSnap = getKnobs();
    if (m) {
      if (fluid && fluidy()) fluid.markDirty();
      dirty2 = true;
      request();
    }
  },
});
knobsSnap = getKnobs();
qualityNow = governor.snapshot();
prevGovTier = qualityNow && Number.isFinite(qualityNow.tier) ? qualityNow.tier : 0;
/**
 * The level is held where an address or a check says, or given back to the page. The governor tells of a change of
 * level only, and who holds it may change while the level stays: the line's note is written anew either way.
 */
function holdTier(next) {
  const snap = governor.setTier(next);
  try { qualityNow = governor.snapshot(); } catch (e) { /* as it was */ }
  metaDirty = true; paintLatency(true);
  return snap;
}
const initHref = typeof location !== 'undefined' ? location.href : '';
let chartKind = chartOf(initHref), uhpAngle = 0;
let sphereChart = sphereChartOf(initHref);
/**
 * The chart a flat surface opens in on this page, and the chart an address asks for. A frieze opens in its ring (his
 * note of Sun 6 Dec 2026, 19:38; euclid-chart.js). The simplified page has no key to change a chart with, so there a
 * frieze keeps its flat strip, unless its address names another chart.
 */
const opensIn = (sub) => (SIMPLE && sub === 'frieze' ? 'plane' : defaultEuclidChart(sub));
const flatChartOf = (text, sub) => (SIMPLE && sub === 'frieze' && !/(?:^|[?#&])chart=/.test(String(text || '')) ? 'plane' : euclidChartOf(text, sub));
let wpChart = flatChartOf(initHref, 'wallpaper');
let fzChart = flatChartOf(initHref, 'frieze');
let roChart = flatChartOf(initHref, 'rosette');
const activeEuclidChart = () => {
  const sub = euclidSubtype(m);
  return sub === 'rosette' ? roChart : sub === 'frieze' ? fzChart : wpChart;
};
const setActiveEuclidChart = (c) => {
  const sub = euclidSubtype(m) || 'wallpaper';
  const nc = normEuclidChart(c, sub);
  if (sub === 'rosette') roChart = nc;
  else if (sub === 'frieze') fzChart = nc;
  else wpChart = nc;
  return nc;
};
let riemannView = defaultRiemannView('wallpaper');
let lpPanY = 0;
let lastRiemannSubtype = 'wallpaper';
const activeChart = () => (m && m.kind === 'S' ? sphereChart : m && m.kind === 'E' ? activeEuclidChart() : chartKind);
const activeEuclidGeom = () => {
  const box = disc.rect();
  const W = box && box.width > 0 ? box.width : 400;
  const H = box && box.height > 0 ? box.height : 400;
  return euclidChartGeom(activeEuclidChart(), W, H, {
    subtype: euclidSubtype(m) || 'wallpaper',
    zoom: patZoom,
    scaleE: disc.scaleE,
    cellScale: disc.cellScale,
    riemannView,
    lpPanY,
  });
};
const syncLockY = () => {
  disc.lockY = isFrieze(m) && activeEuclidChart() === 'plane';
};
// (Till his note of Mon 7 Dec 2026, 11:29, the chart was one key at the top left of the pattern, and a tap went on
// to the next. The views are now chosen in the note under the picture alone; this element holds their drawings.)
// The chart is one icon at the top left of the pattern: it shows the chart that is up, and a tap goes on to the next
// (his note, Thu 3 Dec 2026: "instead of a drop-down ... it should be icons, and as I click through them, it cycles
// through the different visualization types"). Until then three words stood there in a bar.
const chartBtn = $('chart-btn');
// (the three keys of the pattern stand in the field's row since his note of Sat 5 Dec 2026, 10:52: the row is told what
// kind of surface is up, which picture is in front and whether the scissors are on, and page.css shows the keys by that)
const barEl = $('ctrl-bar');
const CHART_SAYS = {
  disc: 'Poincaré disc: angles are true, geodesics are circular arcs meeting the rim at right angles',
  uhp: 'Upper half-plane: angles are true, cusps sit upright with horizontal horocycles',
  klein: 'Beltrami–Klein disc: every geodesic is a straight chord',
};
const CHART_NEXT = { disc: 'Poincaré disc', uhp: 'upper half-plane', klein: 'Klein disc' };   // (as said in the middle of a sentence)
const SPHERE_CHART_SAYS = {
  globe: '3D Globe: orthographic hemisphere, drag to turn',
  stereo: 'Stereographic projection: conformal map of the whole sphere onto the plane',
  peirce: 'Peirce Quincuncial: conformal square-tiled whole-sphere map, pan infinitely',
};
const SPHERE_CHART_NEXT = { globe: '3D globe', stereo: 'stereographic projection', peirce: 'Peirce quincuncial map' };
const nextChart = (kind) => CHARTS[(CHARTS.indexOf(kind) + 1) % CHARTS.length];
const nextSphereChart = (kind) => SPHERE_CHARTS[(SPHERE_CHARTS.indexOf(kind) + 1) % SPHERE_CHARTS.length];
// The views' note (views-note.js). His note of Sun 6 Dec 2026, 22:54, on his iPad: "put the question mark in the UI
// somewhere so that I can learn what the views are. 'Cause right now for wallpaper groups, there is now three
// different views, and I'm not sure what they are." What a view is was said in the tooltip of the key that goes
// through them, and a touch screen shows no tooltip. The question mark stands under the picture, beside the ⓘ, while
// the pattern is on the screen. Its note lists the views this surface has, in that key's order, each with the key's
// own drawing of it. A row puts its view in front and the note stays, so that the views can be gone through with
// what is said of them beside the picture. (Till his note of Mon 7 Dec 2026, 11:29, a key at the top stepped
// through them as well; the note is now the one place the view is chosen.) A drag
// leaves the note up as well (on the picture it slides or turns the view that is being read about; elsewhere a
// finger's drag scrolls the page); a tap anywhere else puts it away.
const viewsKey = $('views-key'), viewsNote = $('views-note'), viewsHeadEl = $('views-head'), viewsRowsEl = $('views-rows');
const viewsNowName = $('views-now-name'), viewsNowSays = $('views-now-says');
let viewsOpen = false, viewsFor = '', viewsTap = null, viewsSlide = 0;
/** The note's form, as page.css says it: 'up' and 'down' are popovers over and under the bar, 'flow' is a drawer of
 *  the bar in the page's flow (a phone held upright), anything else is placed by its styles alone. */
const viewsFlip = () => (viewsNote ? getComputedStyle(viewsNote).getPropertyValue('--views-flip').trim() : '');
/** The views of the surface on the page, in the order the key goes through them, and the one in front. */
function viewsNow() {
  if (!m || m.kind === 'B') return { family: null, ids: [], now: '', nameOf: () => '' };
  if (m.kind === 'S') return { family: 'S', ids: SPHERE_CHARTS, now: sphereChart, nameOf: (id) => SPHERE_CHART_NAMES[id] };
  if (m.kind === 'E') { const sub = euclidSubtype(m) || 'wallpaper'; return { family: viewFamily('E', sub), ids: euclidChartsFor(sub), now: activeEuclidChart(), nameOf: (id) => euclidChartName(id, sub) }; }
  return { family: 'H', ids: CHARTS, now: chartKind, nameOf: (id) => CHART_NAMES[id] };
}
/** The key's own drawing of a view: a copy of it, for the note. (A frieze's flat view is drawn as a strip.) */
function viewPic(family, id) {
  const src = chartBtn ? chartBtn.querySelector('.ic-' + (family === 'frieze' && id === 'plane' ? 'strip' : id)) : null;
  if (!src) return null;
  const c = src.cloneNode(true);
  c.setAttribute('class', 'views-pic');
  return c;
}
/** The note as the page stands: its rows are made anew where the surface has other views, and the one in front is ticked. */
function syncViewsNote() {
  if (!viewsKey || !viewsNote) return;
  const v = viewsNow();
  viewsKey.disabled = !v.family;
  if (!v.family) { closeViewsNote(false); return; }
  if (!viewsOpen) return;
  const rows = viewRows(v.family, v.ids, v.nameOf, v.now), sig = v.family + ':' + rows.map((r) => r.id).join();
  const mk = (tag, cls, text = null) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== null) e.textContent = text; return e; };
  if (viewsFor !== sig) {
    viewsFor = sig;
    const had = viewsRowsEl.contains(document.activeElement);
    viewsRowsEl.textContent = '';
    for (const r of rows) {
      const b = mk('button', 'views-row');
      b.type = 'button'; b.dataset.view = r.id; b.setAttribute('role', 'radio');
      const ic = mk('span', 'views-ic'); ic.setAttribute('aria-hidden', 'true');
      const pic = viewPic(v.family, r.id); if (pic) ic.append(pic);
      const tx = mk('span', 'views-text'); tx.append(mk('span', 'views-name', r.name), mk('span', 'views-says', r.says));
      const chk = mk('span', 'views-chk'); chk.setAttribute('aria-hidden', 'true');
      b.append(ic, tx, chk);
      viewsRowsEl.append(b);
    }
    if (had) { const on = viewsRowsEl.querySelector('[data-view="' + v.now + '"]') || viewsRowsEl.firstElementChild; if (on) { try { on.focus({ preventScroll: true }); } catch { /* no matter */ } } }
  }
  // (the first line: how many, and what a tap does)
  viewsHeadEl.textContent = '';
  viewsHeadEl.append(mk('b', '', viewsHead(rows.length)), '. Tap one to put it in front.');
  for (const b of viewsRowsEl.children) { const on = b.dataset.view === v.now; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; }
  // (a phone's strip: the name of the view in front and what it shows, beside and under the row of keys)
  const cur = rows.find((r) => r.now);
  if (viewsNowName) viewsNowName.textContent = cur ? cur.name : '';
  if (viewsNowSays) viewsNowSays.textContent = cur ? cur.says : '';
  placeViewsNote();
}
/** On which side of the bar the note opens, and how tall it may be: all the room that side has, and no more. The
 *  list opens over the bar. A strip that is a popover opens under it, where the picture stays whole, unless the
 *  screen ends there (less than 100 px under the bar): then over it. A touch screen on its side places the note by
 *  its styles. A phone's drawer has no side to choose and no cap: its words get the room of the longest of them, so
 *  that it is one height for all the views and nothing under it moves when the view changes. */
function placeViewsNote() {
  if (!viewsOpen || !viewsNote) return;
  const flip = viewsFlip();
  viewsNote.removeAttribute('data-drop');
  if (flip === 'flow') {
    if (!viewsSlide) viewsNote.style.maxHeight = '';
    const keep = viewsNowSays.textContent;
    let h = 0;
    viewsNowSays.style.minHeight = '';
    for (const b of viewsRowsEl.children) { viewsNowSays.textContent = b.querySelector('.views-says').textContent; h = Math.max(h, viewsNowSays.getBoundingClientRect().height); }
    viewsNowSays.textContent = keep;
    viewsNowSays.style.minHeight = Math.ceil(h) + 'px';
    return;
  }
  viewsNowSays.style.minHeight = '';
  viewsNote.style.marginBottom = '';
  viewsNote.style.maxHeight = '';
  if (flip !== 'up' && flip !== 'down') return;
  const foot = viewsNote.parentElement.getBoundingClientRect();
  const band = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--host-foot')) || 0;
  const below = window.innerHeight - band - foot.bottom - 10, above = foot.top - 10;
  const up = flip === 'up' || (below < 100 && above > below);
  if (flip === 'down' && up) viewsNote.dataset.drop = 'up';
  viewsNote.style.maxHeight = Math.max(96, Math.round(up ? above : below)) + 'px';
}
/** A phone's drawer slides open and shut by its height, so that what is under it, and the page's own scroll where
 *  the page ends with it, follow it instead of jumping. (Where less motion is asked for it is there at once.) from:
 *  the height it has as the slide starts: none, all of it, or where a slide the other way had got to. Opened, it is
 *  brought into sight. */
function slideViews(open, from) {
  clearTimeout(viewsSlide); viewsSlide = 0;
  const n = viewsNote;
  const done = () => {
    viewsSlide = 0;
    n.style.transition = ''; n.style.maxHeight = '';
    if (open) viewsIntoSight(); else { n.hidden = true; n.style.marginBottom = ''; }
  };
  n.style.transition = 'none'; n.style.maxHeight = '';
  const to = open ? n.getBoundingClientRect().height : 0, ms = open ? 180 : 150;
  if (still || Math.abs(to - from) < 1) { done(); return; }
  n.style.maxHeight = from + 'px';
  void n.offsetHeight;                                     // (the start is laid out before the run is asked for)
  n.style.transition = `max-height ${ms}ms ${open ? 'cubic-bezier(0.2, 0.7, 0.2, 1)' : 'ease-in'}, margin-bottom ${ms}ms ease-in`;
  n.style.maxHeight = to + 'px';
  if (!open) n.style.marginBottom = '0px';
  viewsSlide = setTimeout(done, ms + 30);
}
/** Where the screen ends before the drawer does, the page is slid up by what is missing: the title's row makes way.
 *  On the smallest phones the screen cannot hold the picture, the bar and the drawer at once (588 px of 553 on a
 *  phone of 375 by 553): there the top of the picture makes way too, by what is missing and no more, so that the
 *  words are all in sight; the bar never leaves the screen. Once, as the drawer opens: afterwards the page is the
 *  reader's to scroll. (Where the page ends too soon for that, under a band that a viewer lays over its foot, the
 *  drawer is given the room under it.) */
function viewsIntoSight() {
  if (!viewsOpen || !viewsNote || viewsFlip() !== 'flow') return;
  const band = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--host-foot')) || 0;
  const over = viewsNote.getBoundingClientRect().bottom + 6 - (window.innerHeight - band);
  const by = Math.round(Math.min(over, viewsNote.parentElement.getBoundingClientRect().top - 4));
  if (!(by > 0)) return;
  const de = document.documentElement, room = de.scrollHeight - window.innerHeight - window.scrollY;
  if (by > room) viewsNote.style.marginBottom = Math.ceil(by - room) + 'px';
  window.scrollBy({ top: by, behavior: still ? 'auto' : 'smooth' });
}
function openViewsNote() {
  if (!viewsKey || !viewsNote || viewsOpen || viewsKey.disabled) return;
  closePrintMenu(false);
  hostFoot();
  const from = viewsSlide && !viewsNote.hidden ? viewsNote.getBoundingClientRect().height : 0;   // (shutting still: from there)
  viewsOpen = true;
  viewsNote.hidden = false;
  viewsKey.setAttribute('aria-expanded', 'true');
  syncViewsNote();
  if (viewsFlip() === 'flow') slideViews(true, from);
  else { clearTimeout(viewsSlide); viewsSlide = 0; viewsNote.style.transition = ''; }
  const on = viewsRowsEl.querySelector('[aria-checked="true"]') || viewsRowsEl.firstElementChild;
  if (on) { try { on.focus({ preventScroll: true }); } catch { /* an older browser: no matter */ } }
}
function closeViewsNote(restoreFocus = false) {
  if (!viewsOpen) return;
  viewsOpen = false;
  if (viewsKey) viewsKey.setAttribute('aria-expanded', 'false');
  if (viewsNote) {
    if (viewsFlip() === 'flow' && !viewsNote.hidden) slideViews(false, viewsNote.getBoundingClientRect().height);
    else { clearTimeout(viewsSlide); viewsSlide = 0; viewsNote.style.transition = ''; viewsNote.style.maxHeight = ''; viewsNote.style.marginBottom = ''; viewsNote.hidden = true; }
  }
  if (restoreFocus && viewsKey) { try { viewsKey.focus({ preventScroll: true }); } catch { /* an older browser: no matter */ } }
}
if (viewsKey && viewsNote) {
  viewsKey.addEventListener('click', (ev) => { ev.stopPropagation(); if (viewsOpen) closeViewsNote(false); else openViewsNote(); });
  viewsRowsEl.addEventListener('click', (ev) => {
    const b = ev.target instanceof Element ? ev.target.closest('.views-row') : null;
    // (the row of the view in front does nothing: putting a view in front anew would take the picture home)
    if (b && b.dataset.view && b.dataset.view !== viewsNow().now) setChart(b.dataset.view);   // (syncChartUI moves the tick)
  });
  // (the keys, as in any group of choices of which one holds: an arrow goes to the next row and puts its view in
  //  front, Home and End go to the first and the last; Escape puts the note away and hands the keyboard back to the
  //  question mark. Nothing of it reaches the page, whose own arrows slide the picture.)
  viewsNote.addEventListener('keydown', (ev) => {
    const rows = [...viewsRowsEl.children], i = rows.indexOf(document.activeElement), n = rows.length;
    const to = (j) => {
      ev.preventDefault(); ev.stopPropagation();
      if (!n) return;
      const b = rows[((j % n) + n) % n];
      b.focus();
      if (b.dataset.view && b.dataset.view !== viewsNow().now) setChart(b.dataset.view);
    };
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closeViewsNote(true); }
    else if (ev.key === 'ArrowDown' || ev.key === 'ArrowRight') to(i + 1);
    else if (ev.key === 'ArrowUp' || ev.key === 'ArrowLeft') to(i < 0 ? n - 1 : i - 1);
    else if (ev.key === 'Home') to(0);
    else if (ev.key === 'End') to(n - 1);
  });
  // (a tap anywhere else puts it away: a press that comes up within 8 px of where it went down. Not one on the key
  //  at the top, which goes through the views the note is about. A drag does not: on the picture it slides or turns
  //  the view that is being read about, and elsewhere a finger's drag scrolls the page, which a phone's drawer may
  //  need. It is put away as the press comes up, not as it goes down: a phone's drawer moves what is under it, and a
  //  key pressed there must still be under the finger when the finger leaves)
  document.addEventListener('pointerdown', (ev) => {
    viewsTap = null;
    if (!viewsOpen || !(ev.target instanceof Element)) return;
    if (ev.target.closest('#views-note') || ev.target.closest('#views-key') || ev.target.closest('#chart-btn')) return;
    viewsTap = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
  }, true);
  const viewsTapEnd = (ev) => {
    const t = viewsTap;
    if (!t || ev.pointerId !== t.id) return;
    viewsTap = null;
    if (viewsOpen && ev.type === 'pointerup' && Math.hypot(ev.clientX - t.x, ev.clientY - t.y) < 8) closeViewsNote(false);
  };
  document.addEventListener('pointerup', viewsTapEnd, true);
  document.addEventListener('pointercancel', viewsTapEnd, true);
  window.addEventListener('resize', placeViewsNote);
}
function syncChartUI() {
  const k = m ? m.kind : 'H';
  stage2.dataset.kind = k;
  if ($('work')) $('work').dataset.kind = k;
  if (barEl) barEl.dataset.kind = k;
  const cur = k === 'S' ? sphereChart : k === 'E' ? activeEuclidChart() : chartKind;
  stage2.dataset.chart = cur;
  if (chartBtn) {
    chartBtn.dataset.chart = cur;
    // (which kind of flat surface: a frieze's flat chart is a strip, and the key shows the strip's icon for it)
    chartBtn.dataset.sub = k === 'E' ? (euclidSubtype(m) || 'wallpaper') : '';
    if (k === 'S') {
      const next = SPHERE_CHART_NEXT[nextSphereChart(sphereChart)];
      chartBtn.title = `${SPHERE_CHART_SAYS[sphereChart]}. Tap for the ${next}.`;
      chartBtn.setAttribute('aria-label', `Chart: ${SPHERE_CHART_NAMES[sphereChart]}. Press for the ${next}.`);
    } else if (k === 'E') {
      const sub = euclidSubtype(m) || 'wallpaper';
      const curE = activeEuclidChart();
      const next = euclidChartNext(nextEuclidChart(curE, sub), sub);
      chartBtn.title = `${euclidChartSays(curE, sub)}. Tap for the ${next}.`;
      chartBtn.setAttribute('aria-label', `Chart: ${euclidChartName(curE, sub)}. Press for the ${next}.`);
    } else {
      const next = CHART_NEXT[nextChart(chartKind)];
      chartBtn.title = `${CHART_SAYS[chartKind]}. Tap for the ${next}.`;
      chartBtn.setAttribute('aria-label', `Chart: ${CHART_NAMES[chartKind]}. Press for the ${next}.`);
    }
  }
  const c2El = $('c2');
  if (c2El) {
    if (k === 'E') {
      const sub = euclidSubtype(m) || 'wallpaper';
      const curE = activeEuclidChart();
      const chartPhrase = euclidChartNext(curE, sub);
      c2El.setAttribute('aria-label', `The pattern, in the ${chartPhrase}. ${curE === 'riemann' ? 'Drag to turn the sphere; ' : 'Drag to slide it; '}two fingers on a touch screen pinch to zoom and turn it; a mouse wheel zooms it too, and so do Alt, Ctrl, or Z with two fingers sliding on a trackpad, and + and \u2212; Shift with two fingers sliding, or with a mouse wheel, turns it. Tap a mark to play its turn. With the scissors on, tap a collar or a belt to choose that feature.`);
    } else {
      c2El.setAttribute('aria-label', 'The pattern. Drag to slide it; two fingers on a touch screen pinch to zoom and turn it; a mouse wheel zooms it too, and so do Alt, Ctrl, or Z with two fingers sliding on a trackpad, and + and \u2212; Shift with two fingers sliding, or with a mouse wheel, turns it. Tap a mark to play its turn. With the scissors on, tap a collar or a belt to choose that feature.');
    }
  }
  syncViewsNote();
  const tabP = $('tab-pattern');
  if (tabP) {
    tabP.title = !m || m.kind === 'H'
      ? `The pattern, in the ${CHART_NAMES[chartKind].toLowerCase()}`
      : m.kind === 'S'
        ? (sphereChart === 'peirce' ? 'The pattern, on the Peirce quincuncial map' : sphereChart === 'stereo' ? 'The pattern, in stereographic projection' : 'The pattern, on the 3D globe')
        : m.kind === 'B' ? 'Holonomy obstruction diagram'
          : `The pattern, in the ${euclidChartNext(activeEuclidChart(), euclidSubtype(m) || 'wallpaper')}`;
  }
}
/** The marks' key says what it would do. It is no use on a bad orbifold, whose picture is a diagram and has no marks. */
function syncMarksUI() {
  if (!marksBtn) return;
  const on = marksOn(), isBad = !!m && m.kind === 'B';
  marksBtn.setAttribute('aria-pressed', String(on));
  marksBtn.disabled = isBad;
  marksBtn.title = isBad ? 'Bad orbifold: no marks to show' : on ? 'The points\u2019 marks and the mirrors\u2019 lines are shown: tap to hide them' : 'The points\u2019 marks and the mirrors\u2019 lines are hidden: tap to show them';
  marksBtn.setAttribute('aria-label', on ? 'Marks of the group: shown. Press to hide the points\u2019 marks and the mirrors\u2019 lines.' : 'Marks of the group: hidden. Press to show the points\u2019 marks and the mirrors\u2019 lines.');
}
/** The marks of the group, on or off: the pattern is drawn anew where it stands. */
function setMarks(on, quiet = false) {
  on = !!on;
  if (on === marksOn()) { marksHis = on; syncMarksUI(); return; }
  marksHis = on;
  syncMarksUI();
  endStreak();
  // (the shared pane draws the marks of the commas it lays: it is handed the pattern anew, bare or marked, and keeps
  // its view, so the picture stands where it stood)
  if (!fluidy()) paneBuild(false, false);
  fluid.markDirty();
  scStale = true;
  dirty2 = true; request();
  if (!quiet) address();
}
if (marksBtn) marksBtn.addEventListener('click', () => setMarks(!marksOn()));
// Up and down for ever, on a surface with an open funnel (his note of Sat 5 Dec 2026, 10:53, of the torus with a
// funnel: "If I keep scrolling up, I hit the funnel and make it so that the default orientation is made so that I
// keep scrolling up forever without hitting this funnel edge"). On such a surface nearly every point of the rim is
// in a funnel; the ends of the closed geodesics are not, and a way to one of them runs ever nearer to that geodesic
// and into no funnel. The surface opens standing ON its shortest closed geodesic, upright (tree.js, funnelView): an
// end of it is straight up and the other straight down, and in the half-plane the first is the point at infinity
// (uhpAngleFor). The picture is then AIMED both ways (aim.top, aim.bot), and stays so while three things are seen to.
//   The hand. A finger never goes quite straight, and under a disc's own rule (straightStep) the first swipe that
//   leans leaves other points of the rim straight up and down. So while a disc is aimed it moves as the half-plane
//   does: by the one motion that takes what the finger holds where the finger goes AND leaves an end where it is
//   (chart.js, uhpBorelMotion, about that point of the rim). Which end: the one that is aimed; with both, the end the
//   eye is going to (the bottom when the picture is pushed up more than aside, the top otherwise). Those motions
//   keep one end and not the other, unless they go along the line itself: so the first move that leans settles
//   which end the picture keeps, and whichever way he set out, that way goes on for ever, however the picture is
//   then dragged, swiped, coasted, moved by the arrow keys or slid to a cut. How the picture is turned depends on
//   where it stands alone (the motions that keep one point of the rim are a group with one motion for every place),
//   so no round of the hand can leave it turned.
//   What that costs: a move across swings the picture about the point that is kept, by one radian for every unit
//   the middle goes sideways: what is near that point hardly moves and what is across the disc from it swings wide,
//   as when the half-plane is slid sideways. A disc that is not aimed moves by its own rule, as every other surface.
//   The rail. While the picture is aimed both ways it stands on the line, and a step that sets out near the line and
//   leans from it by no more than AIM.RAIL (a quarter of its length: 15 degrees) goes along the line itself, by as
//   far as the hand went that way: the picture keeps both ends, and a wheel can go up, come back and go on down.
//   The half-plane has one rule of its own, about its point at infinity, so there only the way up can be kept by
//   following the hand; the way down (the picture grows out of the point under the middle: "goes down zooming in",
//   his words of Fri 4 Dec 2026) is kept by the rail alone, which is therefore wide that way (AIM.RAIL_IN: 35
//   degrees). A hand that goes more across than that takes the picture off the line, and that way down then ends
//   in a funnel like any other.
//   Arithmetic. A way to an end is a line the picture can only just keep to: what a step is off by grows e-fold with
//   every unit that follows, so after some 25 units the picture had left the line and was in a funnel (measured: 120
//   notches of a wheel in the half-plane). So every unit and a half the page looks where the ends of the closed
//   geodesics stand (aimNow): one within AIM.TOL of the place it is to keep, a hundred-thousandth of a turn's sixth,
//   and the picture is moved back by that much, which no screen shows, and nothing adds up. Far to the side of its
//   geodesic the page cannot see an end (closedLines looks 5.5 round the middle, and a line is listed while the
//   middle is within some 2.5 of it): the picture is then still aimed, since every step is looked at as it is made
//   (moveStep: did it leave the end where it was?), and going on brings the line back in sight long before the
//   arithmetic tells.
// What takes an aim away: any step that moves that end (two fingers turning the picture, a played motion, a drag in a
// disc that is aimed the other way only), and a slider, a cut, a join or another chart unless the page then finds an
// end there again (aim.loose). Centre puts the picture on the line anew.
const AIM = { TOL: 1e-5, EVERY: 1.5, SEEK: 4, FINE: 1e-12, LOOK: 5.5, WIDE: 7, RAIL: 0.27, RAIL_IN: 0.7, NEAR: 0.25, HELD: 1e-9 };
const aim = { top: false, bot: false, loose: false, travel: 0, turns: 0 };
const wrapTurn = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
/** Is this a surface that is aimed: hyperbolic, with an open funnel, no cusp, and more to it than a tube? */
const aims = (model = m) => !!model && model.kind === 'H' && !!model.geo && !model.st.elementary && funnelled(model.st) && !cusped(model.st);
/** By how much the point the chart aims at is off the disc's straight up: the half-plane's own angle; a disc's is none. */
const aimTilt = () => (chartKind === 'uhp' ? uhpAngle : 0);
/** By how much are the nearest ends of closed geodesics off straight up and off straight down (in the half-plane: off its point at infinity, and off the point under the middle)? Infinity where there is none. */
function aimOffs(wide = false) {
  const out = { top: Infinity, bot: Infinity };
  if (!aims()) return out;
  const up = Math.PI / 2 - aimTilt();
  for (const l of closedLines(m.geo, wide ? AIM.WIDE : AIM.LOOK)) for (const X of [l.to, l.from]) {
    const a = Math.atan2(X[1], X[0]), dT = wrapTurn(a - up), dB = wrapTurn(a - up - Math.PI);
    if (Math.abs(dT) < Math.abs(out.top)) out.top = dT;
    if (Math.abs(dB) < Math.abs(out.bot)) out.bot = dB;
  }
  return out;
}
/**
 * The same, looked for near, and wider where an end that is wanted is not found near: three funnels and nothing else,
 * fff, have their shortest closed geodesic that is no cuff 5.6 long, and the near look lists none of it; and a line
 * is listed from farther to the side by the wide look. (The near look costs 0.03 to 0.2 ms, the wide one 0.1 to 0.5.)
 */
function aimLook(wantTop = true, wantBot = true) {
  const off = aimOffs();
  if ((wantTop && !(Math.abs(off.top) < AIM.TOL)) || (wantBot && !(Math.abs(off.bot) < AIM.TOL))) {
    const far = aimOffs(true);
    if (Math.abs(far.top) < Math.abs(off.top)) off.top = far.top;
    if (Math.abs(far.bot) < Math.abs(off.bot)) off.bot = far.bot;
  }
  return off;
}
/** A point of the plane in the half-plane whose point at infinity is the disc's point straight up turned by -A (A = 0: straight up; pi: straight down): [u, v]; null at that point. */
const uvAt = (A, p) => { const c = Math.cos(A), sn = Math.sin(A), den = p[2] - (sn * p[0] + c * p[1]); return den > 1e-12 ? [(c * p[0] - sn * p[1]) / den, 1 / den] : null; };
/** The motion that keeps that point of the rim and takes a to b (points of the plane), as a step for moveStep; null if there is none. */
const aimedStep = (a, b, A) => uhpBorelMotion(A, uvAt(A, a), uvAt(A, b));
/**
 * Look where the ends stand. One within AIM.TOL of straight up, or of straight down: the picture is moved back onto
 * it, and is aimed there. None: the picture is still aimed there only if it was and the surface has not changed
 * under it since (aim.loose): the line is then too far to the side to be seen.
 * anew: the picture has just been put where it stands.
 */
function aimNow(anew = false) {
  aim.travel = 0;
  if (!aims()) { aim.top = aim.bot = aim.loose = false; return false; }
  const sure = !aim.loose, A = aimTilt();
  // (anew: the picture has been put somewhere, by Centre or by another chart: both ends are looked for, wide if need be.
  // As the picture goes: the ends it is aimed at)
  let off = aimLook(anew || !sure || aim.top, anew || !sure || aim.bot);
  const onT = Math.abs(off.top) < AIM.TOL;
  // (the end at the top: a turn about the middle. The end at the bottom, with the top held: a slide across, about the
  // top; alone: a turn)
  if (onT && Math.abs(off.top) > AIM.FINE) { aim.turns++; moveStep({ S: rot(-off.top) }, 0, true, true); off = { top: 0, bot: off.bot - off.top }; }
  const onB = Math.abs(off.bot) < AIM.TOL;
  if (onB && Math.abs(off.bot) > AIM.FINE) {
    aim.turns++;
    if (onT) { const step = uhpBorelMotion(A, [Math.tan(off.bot / 2), 1], [0, 1]); if (step) moveStep({ S: step.S }, 0, true, true); }
    else moveStep({ S: rot(-off.bot) }, 0, true, true);
  }
  aim.top = onT || (aim.top && sure);
  aim.bot = onB || (aim.bot && sure);
  aim.loose = false;
  return aim.top || aim.bot;
}
/** A step S has been made: is each end the picture is aimed at where it was? (moveStep) */
function aimKept(S) {
  const up = Math.PI / 2 - aimTilt(), c = Math.cos(up), sn = Math.sin(up);
  const held = (sg) => { const q = apply(S, [sg * c, sg * sn, 1]); return q[0] * sg * c + q[1] * sg * sn > 0 && Math.abs(q[0] * sn - q[1] * c) < AIM.HELD * Math.abs(q[2]); };
  if (aim.top && !held(1)) aim.top = false;
  if (aim.bot && !held(-1)) aim.bot = false;
}
/**
 * How is a disc to move now: about which point of the rim, as the angle for aimedStep (0: the top, pi: the bottom),
 * or null: by its own rule. eyeUp: the picture is being pulled down, the eye goes up.
 */
function aimedDisc(eyeUp) {
  if (chartKind === 'uhp' || !aims()) return null;
  if (aim.loose) aimNow();
  if (aim.top && aim.bot) return eyeUp ? 0 : Math.PI;
  return aim.top ? 0 : aim.bot ? Math.PI : null;
}
/**
 * The rail in a disc: how far along the line does this step go, if it is to go along the line (from, to: points of the
 * disc; a, b: the same on the plane)? null: it is no step for the rail (the picture is not aimed both ways, or the
 * step sets out far from the line, or leans).
 */
function railAlong(from, to, a, b) {
  if (!aim.top || !aim.bot) return null;
  const dx = to[0] - from[0], dy = to[1] - from[1];
  if (!(Math.abs(dy) > 0) || Math.abs(from[0]) > AIM.NEAR || Math.abs(dx) > AIM.RAIL * Math.abs(dy)) return null;
  const za = uvAt(0, a), zb = uvAt(0, b);
  if (!za || !zb) return null;
  const t = Math.log(Math.hypot(zb[0], zb[1]) / Math.hypot(za[0], za[1]));
  return Number.isFinite(t) ? t : null;
}
/** The rail in the half-plane: where the step from `from` is to end, if it is to go along the line (points of the half-plane, the middle at [0, 1]); `to` itself where it is no step for the rail. */
function railUhp(from, to) {
  if (!aims()) return to;
  if (aim.loose) aimNow();
  if (!aim.top || !aim.bot || !(from[1] > 0) || !(to[1] > 0)) return to;
  const dx = to[0] - from[0], dy = to[1] - from[1];
  if (!(Math.abs(dy) > 0) || dx === 0 || Math.abs(from[0]) > AIM.NEAR * from[1] || Math.abs(dx) > (dy > 0 ? AIM.RAIL_IN : AIM.RAIL) * Math.abs(dy)) return to;
  return [(from[0] * to[1]) / from[1], to[1]];
}
const uhpAngleCache = new Map();
/**
 * Orientation of the upper half-plane chart for a hyperbolic surface: cusped surfaces keep their canonical cusp at
 * infinity (defaultUhpAngle), while funnelled surfaces without cusps (such as `of`, `22f`, `ff`) align vertical scroll
 * along a closed geodesic's ideal endpoint so scrolling up and down travels deep into the surface instead of hitting
 * an open funnel cuff after a few hundred pixels.
 */
function uhpAngleFor(model, kind = chartKind) {
  if (!model || model.kind !== 'H') return 0;
  const base = defaultUhpAngle(model);
  if (kind !== 'uhp' || !model.geo || cusped(model.st) || !funnelled(model.st)) return base;
  // (the end of a closed geodesic that stands nearest to straight up in the disc is the half-plane's point at
  // infinity: every way up the half-plane then runs to that geodesic. As the surface opens that end IS straight up
  // (tree.js, funnelView), and the angle is 0. What follows is for a surface that has no such line: a tube, 22f.)
  if (aims(model)) {
    const ends = [];
    for (const reach of [AIM.LOOK, AIM.WIDE]) {
      ends.length = 0;
      for (const l of closedLines(model.geo, reach)) for (const X of [l.to, l.from]) ends.push({ l, d: wrapTurn(Math.atan2(X[1], X[0]) - Math.PI / 2) });
      ends.sort((a, b) => Math.abs(a.d) - Math.abs(b.d));
      // (an end that is straight up as the surface opens is found by the near look, or, fff, by the wide one alone)
      for (const e of ends.slice(0, 12)) if (!alongFunnel(model.geo, e.l) && (reach === AIM.WIDE || Math.abs(e.d) < AIM.TOL)) return Math.abs(e.d) < 1e-12 ? 0 : -e.d;
    }
  }
  const key = encode(model);
  if (uhpAngleCache.has(key)) return uhpAngleCache.get(key);
  const view0 = model.st.view.slice(), root0 = model.st.root;
  const cam0 = model.geo.cam ? model.geo.cam.slice() : null;
  const camPrev0 = model.geo.camPrev ? model.geo.camPrev.slice() : null;
  const camEpoch0 = model.geo.camEpoch || 0;
  const probe = (A, dirSign, maxSteps = 120) => {
    model.st.view = view0.slice();
    model.st.root = root0;
    refreshView(model);
    let total = 0;
    const step = 0.25;
    for (let i = 0; i < maxSteps; i++) {
      const mot = uhpBorelMotion(A, [0, 1], [0, Math.exp(dirSign * step)]);
      if (!mot || !mot.S) break;
      shift(model, mot.S);
      if (!model.st.elementary) {
        const c = apply(model.geo.M[model.st.root], model.geo.hex[model.st.root].centre);
        if (c[2] >= Math.cosh(2.2)) settle(model);
      }
      if (!model.st.view.every(Number.isFinite) || funnelDepth(model) > FUNNEL_DEPTH_MAX + 1e-9) break;
      total += step;
    }
    return total;
  };
  let bestA = base;
  try {
    const up0 = probe(base, 1), dn0 = probe(base, -1);
    let bestScore = Math.min(up0, dn0) + 0.01 * (up0 + dn0);
    if (Math.min(up0, dn0) < 25) {
      model.st.view = view0.slice();
      model.st.root = root0;
      refreshView(model);
      const cands = [Math.PI / 2];
      const W = weave(model, null, WEAVE);
      const lines = W.classes && W.classes.length ? linesOf(model, W, scene(model, 3.2, { cache: false }).tiles || [], 2.8) : [];
      for (const l of lines.slice(0, 16)) {
        const foot = footOn(ORIGIN, l.n), T = mcross(foot, l.n);
        for (const sgn of [1, -1]) {
          const X0 = foot[0] + sgn * T[0], X1 = foot[1] + sgn * T[1];
          cands.push(Math.PI / 2 - Math.atan2(X1, X0));
        }
      }
      const normA = (a) => ((a % Math.PI) + Math.PI) % Math.PI;
      const uniq = [normA(base)];
      for (const a of cands) {
        const w = normA(a);
        if (uniq.some((u) => Math.min(Math.abs(u - w), Math.PI - Math.abs(u - w)) < 1e-5)) continue;
        uniq.push(w);
        const up = probe(w, 1), dn = probe(w, -1);
        const sc = Math.min(up, dn) + 0.01 * (up + dn);
        if (sc > bestScore) { bestScore = sc; bestA = w; }
        if (Math.min(up, dn) >= 28) break;
      }
    }
  } finally {
    model.st.view = view0;
    model.st.root = root0;
    refreshView(model);
    if (model.geo) {
      model.geo.cam = cam0;
      model.geo.camPrev = camPrev0;
      model.geo.camEpoch = camEpoch0;
      model.geo._expectedView = view0.slice();
      model.geo._expectedRoot = root0;
    }
  }
  if (uhpAngleCache.size >= 64) uhpAngleCache.clear();
  uhpAngleCache.set(key, bestA);
  return bestA;
}

function setChart(kind, quiet = false) {
  const isSphere = SPHERE_CHARTS.includes(kind);
  const isHyp = CHARTS.includes(kind);
  const isEuclid = EUCLID_CHARTS.includes(kind);
  if (!isSphere && !isHyp && !isEuclid) return;
  fidelity.suppress(450);
  if (typeof fidelity.resetMetrics === 'function') fidelity.resetMetrics();
  fidelityLastZoom = patZoom || 1;
  const sub = isEuclid ? (euclidSubtype(m) || 'wallpaper') : null;
  const nc = isEuclid ? normEuclidChart(kind, sub) : kind;
  const changed = isSphere ? kind !== sphereChart : isEuclid ? nc !== activeEuclidChart() : kind !== chartKind;
  const keepGo = !quiet && !!playCtrl.getPlay() && playCtrl.getPlay().kind === 'go';
  const keepUntil = keepGo ? playCtrl.getPlay().until : Infinity;
  const keepSpeed = keepGo && playCtrl.getPlay().customV ? playCtrl.getPlay().v : 0;
  // (a picture that stands aimed keeps its end: what is straight up in a disc is the half-plane's point at infinity.
  // Where the two charts look at different points of the rim, the page looks for an end anew.)
  const upWas = aimTilt(), sure = !!m && aims() && aim.top && !aim.loose;
  if (isSphere) {
    sphereChart = kind;
    disc.setChart(sphereChart);
    if (m && m.kind === 'S') disc.setPeircePan(m.st.peircePan);
  } else if (isEuclid) {
    setActiveEuclidChart(nc);
    if (lastRiemannSubtype !== sub) {
      riemannView = defaultRiemannView(sub);
      lastRiemannSubtype = sub;
    }
    if (disc.setEuclidSubtype) disc.setEuclidSubtype(sub);
    disc.setChart(nc);
    if (disc.setRiemannView) disc.setRiemannView(riemannView);
    if (disc.setLpPanY) disc.setLpPanY(lpPanY);
    syncLockY();
  } else {
    chartKind = kind;
    uhpAngle = m && m.kind === 'H' ? (sure && kind === 'uhp' && upWas === 0 ? 0 : uhpAngleFor(m, chartKind)) : 0;
    disc.setChart(chartKind, uhpAngle);
  }
  syncChartUI();
  syncGo();                                                                // (on the Peirce map Play slides the map)
  if (m) { if (aimTilt() !== upWas) { aim.top = aim.bot = false; } aimNow(true); }
  if (!changed && quiet) return;
  endStreak();
  governor.resetWindow();
  governor.suppressMotionAdaptation(1500);
  bareFluidRimKey = '';
  glide = null;
  if (keepGo) { playCtrl.clearPlay(); } else { stopPlay(); }
  unslide(); probedSlideId = null; tagsSeeded = false; disc.stop(); disc.resetNames();
  home = ORIGIN.slice();
  if (!isSphere && !isEuclid && m && m.kind === 'H') paneBuild(false, true);
  if (isSphere && m && m.kind === 'S') say();
  fluid.markDirty();
  dirty2 = true;
  if (keepGo) {
    goOn(true, keepUntil, keepSpeed);
  } else {
    request();
    if (!quiet) address();
  }
  if (skipLog) skipLog.onViewChange('chart');
  markViewSwitch();
}
/** The view after the one in front, in the views' own order (round to the first after the last). */
const stepView = () => setChart(m && m.kind === 'S' ? nextSphereChart(sphereChart) : m && m.kind === 'E' ? nextEuclidChart(activeEuclidChart(), euclidSubtype(m)) : nextChart(chartKind));
// which picture is the main one (the tabs under the picture; the listeners are with theme(), below)
const workEl = $('work'), slotMain = $('slot-main'), slotSmall = $('slot-small'), stage3El = $('c3').parentElement;
const wideMq = workEl && typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 900px)') : null;
// (a phone on its side can be 900 px wide and is some 400 tall: there the pictures are one at a time, as on a phone held
// upright. page.css has the same words, in the layout of a touch screen on its side: his note of Sat 5 Dec 2026, 16:22)
const shortSideMq = workEl && typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 640px) and (min-aspect-ratio: 5/4) and (pointer: coarse) and (max-height: 560px)') : null;
const shortSide = () => !!shortSideMq && shortSideMq.matches && !document.documentElement.classList.contains('toy');
let mainTab = 'pattern';
// Cutting (his ask, Thu 3 Dec 2026: "clicking "Decompose" allows me to select the features and then activates the
// extra controls"; then, the same day: "instead of decompose, add a little "cut" icon in bottom left corner which
// turns on the cutting functionality. Also, add the little cut button to the end of Fenchel-Nielsen title", and
// "The labels of features like T3, P3, they should appear only when I'm in the decompose tab"; and that evening: "The
// cut icon can move to the end in the bottom controls, and the Fenchel Nielsen at the top, it can be removed. So have
// just one instance of the icon"; and Fri 4 Dec 2026: "the "cut" button should be hidden and only appear when the
// "Surface" tab is active": page.css takes the button out of the bar while the pattern is the main picture; the
// cutting it switches is not the tab's, and stays as it was left). Until the scissors are pressed the page is the
// picture: a tap chooses nothing, no feature is named in it, and the features, Cut, what the page says and the
// cards are put away. The simplified page is nothing but this, so there it always holds.
let decomposing = !workEl;
const decBtn = $('dec'), infoBtn = $('info-btn');
let about = null;                                                          // (the ⓘ's card: about.js, made below once the page can load a surface)
/** Is the ⓘ's card up? */
const infoUp = () => !!(about && about.isOpen());
/** Are both pictures on the screen? (On a wide screen while Decompose is pressed, unless it is a phone on its side; and on the simplified page.) */
const both = () => !workEl || !wideMq || (wideMq.matches && decomposing && !shortSide());
/** Is the pattern on the screen? Is the figure? */
const shown2 = () => both() || mainTab === 'pattern';
const shown3 = () => both() || mainTab === 'surface';
/**
 * The tab a surface opens with when nothing names one: the Pattern, and for a bad orbifold the Surface (his note,
 * Fri 4 Dec 2026: "for the bad orb-folds, when I click them, maybe the default view should be surface rather than
 * pattern": a bad orbifold has no pattern, and its Pattern tab holds the diagram of why).
 */
const defaultTabOf = (model) => (model && model.kind === 'B' ? 'surface' : 'pattern');
/**
 * The Surface is in front because the page put a bad orbifold there: its address named no tab (the links of the
 * showcase's list are such), or the field was left with it (surfaceForBad). The four bad ones have had no bag in the
 * book since that afternoon; a key of the book that held one would do the same. While this holds, the next surface
 * that is not bad has the Pattern in front again (load). Any turn of the tabs ends it: his own, or one an address
 * names.
 */
let tabForBad = false;
/** A bad orbifold that was asked for outright is put on its Surface, where the Pattern is in front. */
function surfaceForBad() {
  if (!m || m.kind !== 'B' || mainTab !== 'pattern') return;
  setMain('surface'); tabForBad = true;
}
// Zip it up and Unfold play in the Surface's own box (zipview.js, unfoldview.js; made when first opened, further
// down). They need the box: the Surface in front, and the scissors put away, whose key, taps and chosen features
// share the box with them. So the Pattern's tab shuts a view that is open, and so do the scissors; and opening one
// brings the Surface forward and puts the scissors away (guestStage).
let zipView = null, unfView = null;
// (a view that is shut on the way to something else writes no address of its own: whoever shuts it writes one, once,
// when all is as it will be. Seen Sun 6 Dec 2026: a page that read an address with a view in it, while a view was
// open, held for some 25 ms the address of the new surface with no view, and a reload in that moment lost the view.)
let addrQuiet = 0;
function hushed(fn) { addrQuiet++; try { fn(); } finally { addrQuiet--; } }
/** Shut whichever of the two is open. The keyboard stays where it is: he pressed something else. */
function closeGuests() {
  hushed(() => {
    if (zipView && zipView.isOpen()) zipView.close({ focus: false });
    if (unfView && unfView.isOpen()) unfView.close({ focus: false });
  });
}
/** The box as a view needs it. quiet: the address is being read, not written. */
function guestStage(quiet) {
  if (decomposing) { setDecompose(false, quiet); if (quiet && sel.length) { sel = []; pv = null; active = null; } }
  if (mainTab !== 'surface') setMain('surface', quiet);
}
/** Make the pattern or the surface the main picture. quiet: the address is being read, not written. */
function setMain(tab, quiet = false) {
  ensureGeoFresh();
  if (!workEl || (tab !== 'pattern' && tab !== 'surface')) return;
  tabForBad = false;
  if (tab !== 'surface') closeGuests();
  if (tab === 'surface') { closePrintMenu(false); if (!both()) closeViewsNote(false); }
  const big = tab === 'pattern' ? stage2 : stage3El, small = tab === 'pattern' ? stage3El : stage2;
  const changed = tab !== mainTab || big.parentElement !== slotMain;
  mainTab = tab;
  if (big.parentElement !== slotMain) { slotSmall.append(small); slotMain.append(big); }
  if (cutBtnEl.parentElement !== big) big.prepend(cutBtnEl);                // (Cut stands on the main picture)
  workEl.dataset.main = tab;
  if (barEl) barEl.dataset.main = tab;
  for (const b of document.querySelectorAll('.tab')) { const on = b.dataset.tab === tab; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; }
  slotMain.setAttribute('aria-labelledby', 'tab-' + tab);
  if (!changed) return;
  if (skipLog && !quiet) skipLog.recordAction('tab');
  endStreak();
  fidelity.suppress(450);
  governor.suppressMotionAdaptation(1200);
  governor.resetWindow();
  if (!shown3()) stage.stop();
  disc.invalidateSize(); disc.invalidateRect(); stage.invalidateRect(); fluid.invalidateSize();
  if (shown2() && paneStale) { paneStale = false; paneBuild(false, true); }
  fluid.markDirty();
  dirty2 = dirty3 = true; request();
  if (!quiet) address();
}
/**
 * Press Decompose, or let it go. quiet: the address is being read, not written (and load sets up the rest).
 * Let go, nothing stays chosen or pointed at; the cuts made stay as they are, with their numbers.
 */
let cuffSet = false;
function setDecompose(on, quiet = false) {
  ensureGeoFresh();
  on = !workEl || !!on;
  const changed = on !== decomposing;
  decomposing = on;
  if (workEl) workEl.dataset.dec = on ? '1' : '0';
  if (barEl) barEl.dataset.dec = on ? '1' : '0';
  if (decBtn) decBtn.setAttribute('aria-pressed', String(on));
  if (!changed) return;
  if (on && workEl) closeGuests();                                        // (Unfold or Zip it up, open in the Surface's box, gives the box back)
  setToy(toyDue(), { quiet: true });                                      // (a phone that cuts: the page on one screen)
  fidelity.suppress(450);
  if (skipLog && !quiet) skipLog.recordAction('decompose');
  if (!shown3()) stage.stop();
  if (on) stopPlay();                                                     // (what the page was playing stops: a tap now chooses)
  tagsSeeded = false;
  disc.resetNames();                                                      // (the names stand in the pictures only while cutting: they come or go at once)
  if (about) about.refresh();                                             // (and the card's part about the cutting with them)
  if (!on && !quiet && m) { flushSlide(false); sel = []; pv = null; active = null; say(); syncCards(); }
  // (on a wide screen the other picture comes or goes, and the main one moves aside)
  disc.invalidateSize(); disc.invalidateRect(); stage.invalidateRect(); fluid.invalidateSize();
  if (shown2() && paneStale) { paneStale = false; paneBuild(false, true); }
  fluid.markDirty();
  stage.setCuff(on, still || !cuffSet);
  dirty2 = dirty3 = true; request();
  if (!quiet) { address(); if (on) reveal($('bench')); }
}
// The toy (his note, Thu 3 Dec 2026: "As a high level comment, I should avoid needing to scroll on phone, the layout
// should be compact. Maybe add version "?toy" or something that simplifies the interface for no-scroll operation and
// a way to get to it from the main screen"). <html class="toy"> lays the page out on one screen (page.css), nothing
// of it scrolls, and the picture is what gives way. The word "toy" after the title switched it until his note of Fri
// 4 Dec 2026, 20:13: "Toy does nothing, so you can remove that". Nothing on the page leads to it now; an address
// that says toy=1 (or ?toy, or #toy alone) still opens the page so, as the links made before that do, and says
// toy=1 while it is on. What a device had kept of the word is forgotten. The simplified page is never a toy.
const TOY_KEY = 'fn_toy_v1';
try { localStorage.removeItem(TOY_KEY); } catch { /* nothing kept */ }
let toy = false;
/**
 * Where the page is laid out so. An address that asks for it (toyAsked); and, since his note of Sun 6 Dec 2026,
 * 16:58 ("I just did a cut on the 3333 group, and, um, it doesn't fit on a page. Like the twist dialog is below ...
 * Make this interface, the cut interface more minimalistic"), a phone while its scissors are on: the features, what
 * the page says and the cuts' tabs with their two sliders stand under the picture on the one screen, and the
 * picture gives way for them as far as it must (on his phone, 448 by 875 px, not at all; under the 50 px band of
 * Spacesheep's viewer, by 11 px). With the scissors off the phone has the page as before. The address says
 * toy=1 only where an address asked for it.
 */
let toyAsked = false;
// (an upright phone. On its side a phone has the picture over its whole height and the rest in a column beside it,
// his note of Sat 5 Dec 2026, 16:22: that layout stays as it is with the scissors on, the card a short scroll down)
const phoneMq = typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 600px)') : null;
const toyDue = () => toyAsked || (!SIMPLE && !!phoneMq && phoneMq.matches && decomposing);
let openCut = null;            // (the toy: the cut whose card is open; the last of them unless another was tapped)
/** The toy: which card is open. Every card is its tab there (its number and its dots), and a tap on a tab opens that card. */
function syncOpen() {
  const cards = [...$('cards').querySelectorAll('.card')];
  let at = cards.findIndex((c) => c.dataset.cut === String(openCut));
  if (at < 0) at = cards.length - 1;
  cards.forEach((c, i) => {
    const on = i === at, pick = c.querySelector('.card-pick');
    c.dataset.open = on ? '1' : '0';
    if (!pick.dataset.title) pick.dataset.title = pick.title;
    if (toy) { pick.setAttribute('aria-expanded', String(on)); pick.title = on ? pick.dataset.title : `${pick.getAttribute('aria-label') || 'Cut ' + (i + 1)}. Open it: its Length${c.querySelectorAll('.row').length > 1 ? ' and its Twist' : ''}`; }
    else { pick.removeAttribute('aria-expanded'); pick.title = pick.dataset.title; }
  });
}
/** Make the page a toy, or the full page again. quiet: the address is being read, not written. */
function setToy(on, { quiet = false } = {}) {
  on = !!workEl && !!on;
  if (on !== toy) {
    toy = on;
    fidelity.suppress(450);
    rootEl.classList.toggle('toy', on);
    syncOpen();
    try { window.scrollTo(0, 0); } catch { /* nothing to scroll */ }
    // (every picture changes its size and its place)
    disc.invalidateSize(); disc.invalidateRect(); stage.invalidateRect(); fluid.invalidateSize();
    fluid.markDirty();
    dirty2 = dirty3 = true; request();
    fitMain();
  }
  // (said by the page and not read from an address: a "?toy" the address came with is taken out of it, or the page
  // would open as a toy again whatever was said since. The address is written anew also where the layout stays as
  // it is: a phone that cuts keeps its one screen when the word is taken back, and its address drops toy=1)
  if (!quiet) { try { if (toyOf(location.search) !== null) history.replaceState(null, '', location.pathname + withoutToy(location.search) + location.hash); } catch { /* a sandboxed frame may refuse */ } }
  if (!quiet && m) address();
}
// The picture alone, on the whole screen (his note, Sat 5 Dec 2026, 11:10: "I should have a full screen button which
// just maximizes the current view to occupy the whole screen with ... no visible control, just the pattern. So keep
// whatever, well, and a way to get out of the full screen"). <html class="full"> lays the main picture, whichever is
// in front, over the whole window (page.css), and the browser is asked for the screen itself: where it gives it, the
// window is the screen; where it does not (an iPhone; a frame that may not ask), the picture has the whole window and
// no more. Nothing of the page changes under it: the surface, the print, where the pattern stands, the scissors.
// The way back: Esc; the key at the picture's top right; and whatever the browser itself offers for leaving its full
// screen. That key is in sight for a moment when the picture comes up, and again when the picture is tapped or a
// pointer moves over it with no button down. A drag does not bring it: while the pattern is moved it is the pattern
// alone. The line of the rate and the skips comes and goes with the key (page.css), so that he can read the count
// without leaving.
let full = false, fullOwnsScreen = false, fullSeenAt = 0, fullSeenTimer = 0, fullDown = null;
const fullBtn = $('full-btn'), fullExit = $('full-exit');
const FULL_SEEN_MS = 2600;
function fullSeen() {
  if (!full || !fullExit) return;
  fullSeenAt = performance.now();
  if (rootEl.dataset.fullSeen !== '1') rootEl.dataset.fullSeen = '1';
  if (fullSeenTimer) return;
  const later = () => {
    fullSeenTimer = 0;
    if (!full || !fullExit) return;
    const left = FULL_SEEN_MS - (performance.now() - fullSeenAt);
    if (left > 15) fullSeenTimer = setTimeout(later, left); else rootEl.dataset.fullSeen = '0';
  };
  fullSeenTimer = setTimeout(later, FULL_SEEN_MS);
}
const screenEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
/** Lay the main picture over the whole screen, or bring the page back. screen: ask the browser for the screen itself. */
function setFull(on, { screen = true } = {}) {
  on = !!slotMain && !!fullBtn && !!on;
  if (on === full) return;
  fidelity.suppress(450);
  governor.suppressMotionAdaptation(1200);
  if (skipLog) skipLog.recordAction('fullscreen');
  full = on;
  if (on) { closePrintMenu(false); closeViewsNote(false); hostFoot(); }
  // (the picture leaves the page's flow: what held it keeps its height meanwhile, so that the page under the picture is
  // as long as it was. It stays scrolled where it was, and what sticks to its foot, the band of Spacesheep's viewer,
  // stays at the foot of the screen and does not come up over the picture)
  const holder = slotMain.parentElement;
  if (holder) holder.style.minHeight = on ? `${holder.getBoundingClientRect().height}px` : '';
  rootEl.classList.toggle('full', on);
  fullBtn.setAttribute('aria-pressed', String(on));
  if (fullSeenTimer) { clearTimeout(fullSeenTimer); fullSeenTimer = 0; }
  if (fullExit) fullExit.hidden = !on;
  if (on) rootEl.dataset.fullSeen = '0'; else delete rootEl.dataset.fullSeen;
  fullDown = null;
  if (on) {
    fullSeen();
    if (fullExit) { try { fullExit.focus({ preventScroll: true }); } catch { /* no matter */ } }
    const el = document.documentElement, ask = el.requestFullscreen || el.webkitRequestFullscreen;
    if (screen && ask && (document.fullscreenEnabled || document.webkitFullscreenEnabled) && !screenEl()) {
      fullOwnsScreen = true;
      try { const p = ask.call(el, { navigationUI: 'hide' }); if (p && p.catch) p.catch(() => { fullOwnsScreen = false; }); } catch { fullOwnsScreen = false; }
    }
  } else {
    if (fullOwnsScreen && screenEl()) {
      const leave = document.exitFullscreen || document.webkitExitFullscreen;
      try { const p = leave.call(document); if (p && p.catch) p.catch(() => { /* already left */ }); } catch { /* already left */ }
    }
    fullOwnsScreen = false;
    try { fullBtn.focus({ preventScroll: true }); } catch { /* no matter */ }
  }
  // (the picture changes its size and its place)
  disc.invalidateSize(); disc.invalidateRect(); stage.invalidateRect(); fluid.invalidateSize();
  fluid.markDirty();
  dirty2 = dirty3 = true; request();
  if (!on) fitMain();
}
if (fullBtn && slotMain) {
  fullBtn.addEventListener('click', () => setFull(!full));
  if (fullExit) fullExit.addEventListener('click', () => setFull(false));
  // (the browser's own way out of its full screen brings the page back too)
  const left = () => { if (full && fullOwnsScreen && !screenEl()) setFull(false); };
  document.addEventListener('fullscreenchange', left);
  document.addEventListener('webkitfullscreenchange', left);
  slotMain.addEventListener('pointermove', (ev) => { if (full && ev.pointerType === 'mouse' && !ev.buttons) fullSeen(); }, { passive: true });
  slotMain.addEventListener('pointerdown', (ev) => { if (full) fullDown = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, t: ev.timeStamp }; }, { passive: true });
  slotMain.addEventListener('pointerup', (ev) => {
    const d = fullDown;
    fullDown = null;
    if (full && d && d.id === ev.pointerId && ev.timeStamp - d.t < 400 && Math.hypot(ev.clientX - d.x, ev.clientY - d.y) < 10) fullSeen();
  }, { passive: true });
}
const escHtml = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
// Zip it up (his ask, Thu 3 Dec 2026: "under "Surface", add an option launch interactive visualization to see how
// this surface is constructed using patches ... have a simple forward/backward navigation that lets me go forward or
// backward in the zipping/unzipping process"). The key stands on the surface. The view covered the screen until Sun
// 6 Dec 2026; since his notes of that day (zipview.js has them) it plays in the Surface's own box, and the key that
// opens it shuts it. It is made when it is first opened (the patch of this surface, zipped a pair at a time).
let zipSteps = 1;                                                           // (how many steps it has for the surface that is up)
const zipOpenBtn = $('zip-open');
/**
 * The zipper is on a surface that has something to zip, and it stays while its view is open: an address can open
 * the view on a disc with nothing to zip, and the zipper is the key that shuts it.
 */
function syncZipKey() { if (zipOpenBtn) zipOpenBtn.hidden = zipSteps === 0 && !(zipView && zipView.isOpen()); }
/**
 * Spacesheep's viewer adds a band at the foot of a framed page ("Made by asking an agent to ..."): a child of the
 * body that sticks to the foot of the screen, lies over whatever is there, and takes no touch. A view that covers
 * the screen keeps clear of it (seen on the live page, Thu 3 Dec 2026: the band lay over Zip and Unzip). --host-foot
 * is how much of the screen's foot it takes: from its head down, 0 where there is no band.
 */
let lastHostFoot = null;
function hostFoot() {
  let h = 0;
  try {
    for (const el of document.querySelectorAll('body > [data-ss-colophon], body > [data-ss-chrome]')) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || (cs.position !== 'sticky' && cs.position !== 'fixed')) continue;
      const r = el.getBoundingClientRect(), H = window.innerHeight;
      if (r.height > 0 && r.height <= 140 && r.top > H * 0.6 && r.top < H) h = Math.max(h, H - r.top);
    }
  } catch { /* no band, or a browser that cannot say: the view takes the whole screen */ }
  const next = Math.round(h);
  if (next !== lastHostFoot) {
    lastHostFoot = next;
    rootEl.style.setProperty('--host-foot', next + 'px');
  }
  return h;
}
window.addEventListener('resize', () => { if (full || (famous && famous.isOpen()) || infoUp()) hostFoot(); }, { passive: true });
/** Open Zip it up with `at` steps done. quiet: an address is being read. */
function zipUp(at = 0, quiet = false) {
  const root = $('zipview');
  if (!root || !m || !workEl) return;
  closePrintMenu(false); closeViewsNote(false);
  if (unfView && unfView.isOpen()) hushed(() => unfView.close({ focus: false, now: true }));
  guestStage(quiet);
  if (!zipView) zipView = createZipView({ root, host: stage3El, stageEl: $('zip-stage'), canvas: $('zipc'), labels: $('zip-labels'), cap: $('zip-cap'), back: $('zip-back'), next: $('zip-next'), backDot: $('zip-back-dot'), nextDot: $('zip-next-dot'), scrub: $('zip-scrub'), range: $('zip-range'), ticks: $('zip-ticks'), count: $('zip-count'), help: $('zip-help'), pop: $('zip-pop'), more: $('zip-more'), key: zipOpenBtn, under: [$('c3'), $('labels3')] }, { isDark, onChange: () => { syncZipKey(); if (m && !addrQuiet) address(); }, onFrame: (at2, pace) => recordFrame('surface', at2, pace), onStill: (at2) => syncMon.idle(at2), onIdle: () => endStreak('surface') });
  const patch = patchOf(feats);
  zipView.open(patch, { name: describe(sigOf(m)).name, at, link: linkOf(patch), from: zipOpenBtn });
  if (skipLog) skipLog.recordAction('zip');
}
if (zipOpenBtn) zipOpenBtn.addEventListener('click', () => { if (zipView && zipView.isOpen()) zipView.close(); else zipUp(0); });
// Unfold (his note, Sat 5 Dec 2026, 23:29: "in the upper right corner there should be an unfold button with an
// appropriate icon ... the folding has the unfolding for all the wallpaper group [orbifolds], so incorporate it into
// this app ... when I click it, it will just unfold, show how it unfolds and forms a tile"). The key stands on a
// flat surface with no end at infinity, the seventeen that The Folding folds. Since his note of Sun 6 Dec 2026,
// 17:23 ("it kind of switches to a different view. I think it would be nicer if the fold unfold would actually stay
// in the same view, so maybe it would nicely transform from, uh, the sphere to the pillow and then do the cut and
// then do the tiling") the view plays in the Surface's own box, on the figure that is there and through its camera
// (unfoldview.js): the stage lends it the figure, its camera and its colours, and holds the frame the view asks for.
const unfOpenBtn = $('unf-open');
/** The flat surface that is up, as The Folding writes it ('2222', 'o', '*632' ...); null for any other surface. */
function unfoldKey() {
  if (!m || m.kind !== 'E') return null;
  const key = !m.euclid ? '2222' : m.st && !m.st.frieze && !m.st.rosette ? m.st.key : null;
  return key && canUnfold(key) ? key : null;
}
/**
 * Open the view: at = null on the surface, which then unfolds by itself; a number 0 .. 1, standing still there.
 * quiet: an address is being read.
 */
function unfoldUp(at = null, quiet = false) {
  const root = $('unfview'), key = unfoldKey();
  if (!root || !key || !workEl) return false;
  closePrintMenu(false); closeViewsNote(false);
  if (zipView && zipView.isOpen()) hushed(() => zipView.close({ focus: false, now: true }));
  guestStage(quiet);
  finishMoves();                                                           // (the figure as it will stand: the sheet is laid on that)
  if (!unfView) {
    unfView = createUnfoldView({ root, host: stage3El, canvas: $('unfc'), labels: $('unf-labels'), cap: $('unf-cap'), nav: $('unf-nav'), fold: $('unf-fold'), next: $('unf-next'), scrub: $('unf-scrub'), range: $('unf-range'), help: $('unf-help'), pop: $('unf-pop'), key: unfOpenBtn, under: [$('c3'), $('labels3')] }, {
      isDark,
      host: {
        // (the figure as the stage draws it: draw3 makes the same pose of the same layout)
        figure: () => ({ pose: now3 ? pose(now3, viewOf()) : null, feats }),
        camera: () => (stage.camera ? stage.camera() : null),
        // (the frame is the scrubber's, so it is set at once and never eased; with the figure out of sight the stage
        // need not draw for it: the camera is asked, not the picture)
        frame: (f, shown) => { guestFrame = f; if (f) stage.frame(f.c, f.r, true, shown ? { cut: true } : { defer: true, cut: true }); else { dirty3 = true; request(); } },
        theme: () => stage.theme,
        zoomBy: (k) => { if (stage.zoomBy) stage.zoomBy(k); },
        resetView: () => stage.resetView(),
      },
      onChange: () => { if (m && !addrQuiet) address(); }, onFrame: (at2, pace) => recordFrame('surface', at2, pace), onStill: (at2) => syncMon.idle(at2), onIdle: () => endStreak('surface'),
    });
    guestEye = () => unfView.eye();
  }
  const opened = unfView.open(key, { at, from: unfOpenBtn });
  if (opened && skipLog) skipLog.recordAction('unfold');
  return opened;
}
if (unfOpenBtn) unfOpenBtn.addEventListener('click', () => { if (unfView && unfView.isOpen()) unfView.close(); else unfoldUp(null); });
function triesHtml(tries) {
  if (!tries || !tries.length) return '';
  return ' Try a valid neighbour: ' + tries.map((t) => `<button class="try-btn" type="button" data-try="${escHtml(t)}">${escHtml(t.replace(/\*/g, '∗'))}</button>`).join(' ');
}
function wireTryButtons(root) {
  if (!root) return;
  for (const b of root.querySelectorAll('.try-btn')) {
    b.addEventListener('click', () => {
      const r = parseSignature(b.dataset.try || '');
      if (r && r.orders) load(makeModel(r));
    });
  }
}
/**
 * The card the book, or the ⓘ's card itself, last put on the page (load is told): a surface the list has twice (∗245
 * and ∗452 are one triangle) then has the card of the entry that was pressed. Any other way of putting a surface up
 * forgets it.
 */
let chosenCard = null;
// The book walked from the page (set where the book is made; until then nothing walks).
let bookWalks = () => false, bookSync = () => {};
/**
 * The ⓘ: a card about the surface that is up (about.js is the card on the screen, cards.js what it is made of, the
 * files of cards/ its words). How it came to be:
 *   Thu 3 Dec 2026: "Add an extra way for user to be able to get extra information about that orbifold, some short
 * human readable description": a few lines under the bar. That evening: "in the descriptions, I don't need the area.
 * Maybe instead of the area, mention some interesting facts about it, where it came up".
 *   Fri 4 Dec 2026, of a line that named the features: "the scissors is advanced functionality. I don't really need to
 * bring that up in the description"; and that evening: "The information cards should say stuff about the Orbifold ...
 * and some historical information about who looked at it, when it appeared, how, why it's significant": a story in a
 * paragraph, and two accounts folded away under it.
 *   Late that night: "Do a deep pass on the information cards ... make it a larger card, which pops up on the screen
 * and has compelling lay out explaining why it's significant, personal connections, maybe connections with other
 * fields ... interactive, so it pops up, and then people can click to view more things ... viewable on mobile ... It
 * shouldn't be very heavy on text, but heavy on history, connection, and people"; and: "the focus has shifted. The
 * Fenchel-Nielsen functionality is advanced, so it's hidden away, and instead they should have more generally
 * available information there". So the ⓘ now brings a sheet up over the page, and nothing on it speaks of cutting
 * unless the scissors are on: then the card of the surface that is up ends with how it comes apart (describe.js)
 * and whose names stand in the pictures, as the lines under the bar did.
 * What the card is told of the surface that is up:
 */
function aboutNow() {
  if (!m) return null;
  const sig = sigOf(m);
  let parting = '';
  if (decomposing) { try { parting = describe(sig).parting; } catch { parting = ''; } }
  return {
    sig, text: sigText(m), want: chosenCard, cutting: decomposing, parting, legend: decomposing ? legendOf(feats) : [],
    tries: m.kind === 'B' && m.st.spec && m.st.spec.tries ? m.st.spec.tries : null,
  };
}
/** Bring the card up, or put it away. quiet: the address is being read, not written. token: where in it (an address said so). */
function setInfo(on, quiet = false, token = null) {
  if (!about) return;
  on = !!on;
  if (on !== about.isOpen()) { if (on) about.open(token, quiet); else about.close(quiet); }
  if (infoBtn) infoBtn.setAttribute('aria-expanded', String(about.isOpen()));
}
/**
 * What a press has just put up under the picture is brought into sight, if it lies below the foot of the screen: the
 * page moves up by what is missing, and never by more than leaves the head of the picture in sight. (On a wide screen
 * there is nothing to do: the picture is sized so that what stands under it is in sight, and the ⓘ opens over it.)
 */
function reveal(el) {
  if (!el || !slotMain || typeof window.scrollBy !== 'function') return;
  const over = el.getBoundingClientRect().bottom + 8 - window.innerHeight, room = slotMain.getBoundingClientRect().top - 8;
  if (over > 0 && room > 0) window.scrollBy(0, Math.min(over, room));
}
function paneOff() { if (paneOn) { paneOn = false; try { pane.set(null); } catch { /* it draws nothing either way */ } } paneStale = false; times.build = 0; stage2.dataset.pane = '0'; }
/** The print as the pane takes it: ONE outline for every kind of comma (it lays the copies), in the picture's coordinates. */
function designOf(raw) {
  ensureCommas();
  const frames = framesOf(m, print.theta), out = [];
  for (const x of feats) {
    const polys = print.polys[x.i];
    if (!polys || !polys.length) continue;
    let best = null;
    if (x.kind === 'cone') { for (const c of raw.cones) if (c.f === x.end.f && (!best || c.p[2] < best.p[2])) best = c; if (best) { const T = mul(best.T, frames[x.i]); out.push({ pts: polys[0].map((q) => apply(T, q)) }); } }
    else if (x.kind === 'port') { for (const r of raw.rows || []) if (keyOf(r) === x.key && (!best || r.p[2] < best.p[2])) best = r; if (best) { const T = mul(best.F, frames[x.i]); out.push({ pts: polys[0].map((q) => apply(T, q)) }); } }
    else if (x.kind === 'mirror' || x.kind === 'cross' || x.kind === 'funnel') {
      let bestZ = Infinity;
      for (const e of raw.edges || []) {
        if (e.c !== x.end.c) continue;
        const T = mul(e.F, frames[x.i]);
        if (T[8] < bestZ) { bestZ = T[8]; best = T; }
      }
      if (best) out.push({ pts: polys[0].map((q) => apply(best, q)) });
    }
  }
  const corners = m.st.corners || [];
  if (print.corner.length !== corners.length) print.corner = corners.map((p, k) => kaleidoPolys(p, print.cornerSize[k] ?? CORNER_SIZE));
  corners.forEach((_, k) => { let best = null; for (const c of raw.corners || []) if (c.k === k && (!best || c.p[2] < best.p[2])) best = c; if (best) out.push({ pts: print.corner[k][0].map((q) => apply(best.T, q)) }); });
  return out;
}
/**
 * Which way the pane's own marks point (a triangle at a cone point of order 3, ...): along the feature's own print,
 * so that a mark looks the same whichever tile the pane was handed (a Cut changes the tile, not the pattern).
 */
function markRefsOf(T, raw) {
  const refs = {}, frames = framesOf(m, print.theta);
  for (const c of T.A.classes) {
    if (!(c.n > 1) || !c.verts || !c.verts.length) continue;
    const P = apply(T.Ci, T.D.verts[c.verts[0]]);                         // (the corner, in the picture)
    let dir = null;
    if (c.kind === 'cone') { for (const q of raw.cones) if (dist(q.p, P) < 1e-6) { dir = apply(mul(q.T, frames[q.f]), [1, 0, 0]); break; } }
    else { for (const q of raw.corners || []) if (dist(q.p, P) < 1e-6) { dir = apply(q.T, [1, 0, 0]); break; } }
    if (dir) refs[c.id] = { v: c.verts[0], dir: apply(T.C, dir) };         // (and back in the tile's frame)
  }
  return refs;
}
/**
 * Hand the pane the pattern as it is now. moving: a slider is still held (the pane then draws coarser and fills in
 * when it rests). fresh: a new surface or a jump of the picture: the pane starts from this page's view. If no tile
 * can be had (pane.js says why), or the print is not the commas, or the surface is flat, the page draws the pattern
 * itself as before.
 */
function paneBuild(moving = false, fresh = false) {
  ensureGeoFresh();
  // (a surface with a cusp, open funnel, elementary tube, or non-H geometry is drawn by the page itself)
  if (!pane || !paneWant || !m || m.kind !== 'H' || m.st.elementary || chartKind !== 'disc' || print.kind !== 'commas' || cusped(m.st) || funnelled(m.st)) { paneOff(); return null; }
  const nowMs = performance.now();
  if (moving && !fresh && paneOn && nowMs - paneBuildAt < 32) return null;
  paneBuildAt = nowMs;
  const t0 = nowMs;
  let T = null;
  try { T = tileOf(m, null, paneSig === sigText(m) ? paneReach : 0); } catch { T = null; }
  if (!T) { paneOff(); return null; }
  paneSig = sigText(m); paneReach = T.reach;
  // (everything is handed over in the tile's own frame: picture = Ci frame)
  const paneR = moving ? Math.min(disc.radius(), 4.2) : disc.radius();
  const raw = scene(m, paneR), shapes = designOf(raw).map((sh) => ({ pts: sh.pts.map((q) => apply(T.C, q)) })), refs = markRefsOf(T, raw);
  // (bare: with the marks' key off the pane leaves its mirrors' lines and its points' marks out)
  const model = { D: T.D, A: T.A, design: () => shapes, lines: [], dots: [], markRefs: refs, outline: false, tileEdges: false, dimMarks: false, bare: !marksOn(), center: [0, 0, 1] };
  try {
    const v = paneOn && !fresh ? pane.getView() : null;
    if (!v) pane.set({ ...model, firstV: T.Ci.slice() }, {});
    // (the pane keeps its view, and is told by what motion this frame differs from the last one's: then nothing moves on the screen)
    else pane.set(model, { keepView: true, moving, carry: spinorOf(mul(inv(mul(v.V, v.base)), T.Ci)) });
  } catch { paneOff(); return null; }
  if (pane && pane.setZoom) pane.setZoom(patZoom, { sync: false });
  paneOn = true; stage2.dataset.pane = '1'; paneBuilds++;
  if (!paneGl && stage2) {
    paneGl = stage2.querySelector('canvas.pat-gl')?.getContext('webgl2') || null;
    if (paneGl) perf.registerGl('pane', paneGl);
  }
  paneSync();
  // (for the checks: one cone point of the pattern, in the frame of the tile the pane now has)
  paneMark = null;
  for (const c of raw.cones) if (!paneMark || c.p[2] < paneMark.z) paneMark = { f: c.f, p: apply(T.C, c.p), z: c.p[2] };
  times.build = performance.now() - t0; times.builds = paneBuilds;
  return raw;
}
/**
 * For the checks: how far apart (a length of the pattern) the pane and this page have the pattern. The pane lays the
 * print, this page draws the names and lines over it: the two must be one picture. One cone point of the tile the
 * pane was handed, where the pane now has it, against this page's copies of that cone point. null with no pane.
 */
function paneGap() {
  const v = paneOn && paneMark ? pane.getView() : null;
  if (!v) return null;
  const q = apply(mul(v.V, v.base), paneMark.p), far = Math.acosh(Math.max(1, q[2]));
  let gap = Infinity;
  for (const c of scene(m, Math.min(7.4, far + 1), { cache: false }).cones) if (c.f === paneMark.f) gap = Math.min(gap, dist(c.p, q));
  return { gap, far, builds: paneBuilds };
}
/** After the pane was handed a pattern: B anew (st.view = V B). */
function paneSync() { const v = paneOn ? pane.getView() : null; if (v) { paneB = mul(inv(v.V), m.st.view); paneV = v.V.slice(); } }
/**
 * How far the pane's own view may be from the middle. The pane's view is this page's in the frame of the tile the
 * pane was last handed, and the pane takes it to be near the middle: left to grow while this page slid the pattern on
 * and on, it drew noise from 15 or so away (found Tue 1 Dec 2026, in the commas after long swipes: the pane keeps its
 * view small itself only when the hand moves the pattern in the pane's own way). Beyond this the pane is handed its
 * tile anew, where the page now stands, which brings its view back.
 */
const PANE_FAR = Math.cosh(5);
/** The page moved the picture (a drag, a swipe, the target's slide): the pane follows. */
function panePush(moving = false, motion = null, frameTs = NaN) {
  const v = paneOn ? pane.getView() : null;
  if (!v || !paneB) return;
  const V = mul(m.st.view, inv(paneB));
  if (!(V[8] < PANE_FAR)) { paneBuild(moving); return; }
  // (while the page moves the picture the pane draws at once, in this very frame: a frame late, the names and marks
  // this page draws over it would run ahead of it)
  perf.startSpan(spanPanePush);
  try {
    pane.setView({ V, base: v.base, turned: v.turned }, { moving, sync: moving || !!motion || lastFrameBlurred, motion, frameTs });
    paneV = pane.getView().V.slice();
  } finally {
    perf.endSpan(spanPanePush, finishPaneGl);
  }
}
/**
 * Stand the page on the pair of pants under the middle again (the numbers stay small). The picture is the same, told
 * from another pair of pants: st.view is other numbers, and B (st.view = V B) changes with it, by what st.view itself
 * changed by. (B used to be read off the pane's view here. In the middle of a move the pane has not been shown that
 * move yet, and B then took the move into itself: the pane stood still for a frame, and its print stayed behind the
 * names and lines this page draws over it by that much, for good.)
 */
function settleAll() {
  if (!m || !m.st || !m.st.view) return;
  const before = m.st.view.slice();
  settle(m);
  if (paneOn && paneB && !sameMat9(m.st.view, before)) paneB = mul(paneB, mul(inv(before), m.st.view));
}
// A hand on the pane: this page takes every move of the pattern itself, before the pane does, and shows the pane
// where it has the pattern (as when the page slides to a cut). Left to itself the pane makes of a stroke one slide
// from where it began (a long stroke begins afresh on the way, and so does every new stroke), and of a wheel step or
// an arrow key a slide through the middle: round a loop each of those leaves the picture turned by what the loop
// encloses (his notes, Tue 1 Dec 2026: "if I draw circles and drag it in circles, the image is rotated", and then
// "there's drift when I do drag in circles on poincare plane, make sure there's no drift"). Here every move goes by
// the one rule that leaves nothing turned (movePattern). A tap chooses the feature under it, two taps centre, as on
// the page's own canvas; a drag let go while it moves coasts on, as the pane's did.
stage2.addEventListener('wheel', (ev) => { if (paneOn && disc.wheel(ev)) ev.stopPropagation(); }, { capture: true, passive: false });
// (and Safari's own events for two fingers that turn on a trackpad: disc.js, D.gesture)
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) stage2.addEventListener(type, (ev) => { if (paneOn && disc.gesture(ev)) ev.stopPropagation(); }, { capture: true, passive: false });
// (a move or a letting go of a finger the disc already holds is its own whatever has become of the pane meanwhile)
const p2El = $('p2');
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) stage2.addEventListener(type, (ev) => { if ((paneOn || type !== 'pointerdown') && ev.target === p2El && disc.pointer(ev)) ev.stopPropagation(); }, { capture: true });
p2El.addEventListener('dblclick', () => { if (paneOn) centre(); });
// Suppress iPadOS long-press Look Up / Copy callout on pattern canvases without blocking buttons inside stage2.
stage2.addEventListener('contextmenu', (ev) => { if (ev.target === $('c2') || ev.target === p2El || ev.target === stage2) ev.preventDefault(); });
stage2.addEventListener('selectstart', (ev) => { if (ev.target === $('c2') || ev.target === p2El || ev.target === stage2) ev.preventDefault(); });
p2El.addEventListener('touchstart', (ev) => { if (ev.target === p2El) ev.preventDefault(); }, { passive: false });
const activeTouchPtrs = new Set();
const activeAllPtrs = new Set();
let lastInputAt = 0;
let lastGestureTouch = false;
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', (ev) => {
    activeAllPtrs.add(ev.pointerId);
    lastInputAt = performance.now();
    if (ev.pointerType === 'touch') {
      activeTouchPtrs.add(ev.pointerId);
      lastGestureTouch = true;
      governor.noteTouchActive(true);
    } else if (ev.pointerType === 'mouse') {
      lastGestureTouch = false;
      governor.noteTouchActive(false);
    }
  }, { capture: true, passive: true });
  const endTouchPtr = (ev) => {
    activeAllPtrs.delete(ev.pointerId);
    lastInputAt = performance.now();
    if (activeTouchPtrs.delete(ev.pointerId) && !activeTouchPtrs.size) {
      governor.noteTouchActive(false);
    }
  };
  window.addEventListener('pointerup', endTouchPtr, { capture: true, passive: true });
  window.addEventListener('pointercancel', endTouchPtr, { capture: true, passive: true });
  window.addEventListener('wheel', () => {
    lastInputAt = performance.now();
    lastGestureTouch = false;
    if (!activeTouchPtrs.size) governor.noteTouchActive(false);
  }, { capture: true, passive: true });
}
// (the arrow keys: what is in the middle goes 0.35 that way, the pane's own step; 0 or Home centres)
stage2.addEventListener('keydown', (ev) => {
  if (!paneOn || ev.target !== p2El || ev.metaKey || ev.ctrlKey || ev.altKey) return;
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[ev.key];
  if (!d && ev.key !== '0' && ev.key !== 'Home') return;
  // (the plain left and right arrows are the book's: the famous orbifold before this one and the next. With Shift
  // they slide the picture, as they did; up and down slide it as before)
  if (d && d[0] && !ev.shiftKey && bookWalks()) return;
  ev.preventDefault(); ev.stopPropagation();
  if (!d) { centre(); return; }
  const r = Math.tanh(0.35 / 2);
  glide = null; handOnPlay(); unslide(); disc.stop();
  movePattern([0, 0], [d[0] * r, d[1] * r]);
  settleAll(); panePush(false);
  refreshPreview(); address();
}, { capture: true });
let lastP2Cursor = '';
p2El.addEventListener('pointermove', (ev) => {
  if (ev.buttons || ev.pointerType === 'touch' || !paneOn) return;
  let next = '';
  if (decomposing || !disc.moving()) {
    const r = disc.rect(), q = disc.toPoint(ev.clientX - r.left, ev.clientY - r.top);
    next = q && (decomposing ? hitAt(q.p, disc.unitAt(q.p)) : (playable(q.p, disc.unitAt(q.p)) || {}).kind === 'turn') ? 'pointer' : '';
  }
  if (next !== lastP2Cursor) { lastP2Cursor = next; ev.currentTarget.style.cursor = next; }
});
/**
 * For the checks: the Pattern pane as it is seen, all its canvases one over the other (the pane's WebGL canvas, its
 * 2D canvas, this page's own), as pixels: { w, data }. The pane is drawn at once, so that its WebGL canvas can be read.
 */
let lastDrawnDark = isDark();
function shot() {
  const preScene = flushSlide(false);
  ensureGeoFresh();
  if (paneStale) { paneStale = false; paneBuild(false, true); }
  const box = stage2.getBoundingClientRect(), k = Math.min(2, window.devicePixelRatio || 1), o = document.createElement('canvas');
  o.width = Math.max(2, Math.round(box.width * k)); o.height = Math.max(2, Math.round(box.height * k));
  const g = o.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, o.width, o.height);
  if (paneOn) { try { pane.draw(); } catch { /* as it stands */ } }
  // (a picture that is read shows the names as they stand at rest, not half-way in)
  if (!isFluidBare() && disc.namesPending()) { disc.settleNames(); dirty2 = true; }
  if (lodGov.drsTier > 0 || lodGov.lod > 0 || lodGov.jsEma > 0) {
    const needRedraw = lodGov.drsTier > 0 || lodGov.lod > 0;
    lodGov.drsTier = 0; lodGov.lod = 0; lodGov.velEma = 0; lodGov.jsEma = 0;
    clearTimeout(lodGov.timer); lodGov.timer = 0;
    if (needRedraw) dirty2 = true;
  }
  fluid.stepForShot(box, k);
  if (dirty2 || preScene || lastFrameBlurred || lastFrameReproj || lastDrawnDark !== isDark() || (fluidy() && fluid.getOverlayDirty())) {
    dirty2 = false; fluid.setOverlayDirty(false);
    if (isFluidBare()) draw2BareFluid(); else draw2(preScene, null);
    lastFrameBlurred = false;
    lastFrameReproj = false;
  }
  else if (!paneOn && !fluidy()) { disc.redrawGL(); }
  for (const c of stage2.querySelectorAll('canvas')) {
    if (getComputedStyle(c).visibility === 'hidden' || getComputedStyle(c).display === 'none' || !c.width || !c.height) continue;
    const r = c.getBoundingClientRect();
    try { g.drawImage(c, (r.left - box.left) * k, (r.top - box.top) * k, r.width * k, r.height * k); } catch { /* a canvas that cannot be read */ }
  }
  return { w: o.width, data: g.getImageData(0, 0, o.width, o.height).data };
}
function hush() { $('hint3').dataset.off = '1'; }
/** The feature under a point of the pattern, as the engine names it (the pattern's own list numbers every feature: cone points, then the ends of handles). */
const hitAt = (p, unit) => { ensureScene(); const h = sc ? pick(m, { ...sc, lines: sc.lines.filter((l) => l.mirror) }, p, Math.min(1.3, Math.max(0.42, 15 * unit)), Math.max(0.1, 7 * unit), m.kind === 'S' && sphereChart !== 'globe') : null; return h && h.f !== undefined ? (h.f < feats.length ? feats[h.f].end : (feats.find((x) => x.kind === 'crown' && x.corners.includes(h.f - feats.length)) || {}).end || null) : h; };
let lastC2Cursor = '';
$('c2').addEventListener('pointermove', (ev) => {
  if (ev.buttons || ev.pointerType === 'touch') return;
  let next = '';
  if (decomposing || !disc.moving()) {
    const r = disc.rect(), at = disc.toPoint(ev.clientX - r.left, ev.clientY - r.top);
    next = at && (decomposing ? hitAt(at.p, disc.unitAt(at.p)) : (playable(at.p, disc.unitAt(at.p)) || {}).kind === 'turn') ? 'pointer' : '';
  }
  if (next !== lastC2Cursor) { lastC2Cursor = next; ev.currentTarget.style.cursor = next; }
});

/**
 * The fence of a flat picture as it now stands (model.js, fence): a frieze's strip stays in sight, a rosette's point
 * on its leash. A rosette's leash is the same at every zoom and for every shape of picture (euclidean.js,
 * ROSETTE_REACH), so a zoom about the middle or a picture that changes shape has nothing to hold: only what moves the
 * picture does (movePattern, which a zoom about a place off the middle goes through; turnPattern; an address).
 */
function fenceFlat() {
  if (isRosette(m)) { const h = disc.halfE(); return fence(m, h[0], h[1]); }
  return fence(m, disc.Rpx() / disc.scaleE, disc.Rpx() / disc.scaleE);
}
/**
 * Move the pattern: what is at `from` comes to `to` (points of the disc, or of the plane), as under a finger (a drag,
 * a swipe, a coast, an arrow key). On the hyperbolic plane the picture moves by the rule that can leave it turned by
 * nothing (hyp.js, straightStep): it stays the home picture slid through the middle of the disc, so that how it is
 * turned depends on where it stands and not on the way it was brought there.
 * anew: a swipe is going straight, or sets out after a rest or after a drag (disc.js, wayGoes): the picture takes
 * its bearings afresh. This move is a plain slide along the line from `from` to `to` and turns nothing, and the
 * picture as it then stands is home: the rule goes on from there (home is where the move ends, not where it began:
 * what follows a straight stretch sets out from the very place the stretch came to).
 */
function movePattern(from, to, batch = false, anew = false) {
  if (m.kind === 'B') return;
  probedSlideId = null;
  if (m.kind === 'S') {
    if (sphereChart === 'peirce') {
      panPeirce(m.st, to[0] - from[0], to[1] - from[1]);
      disc.setPeircePan(m.st.peircePan);
    } else {
      pan(m, from, to);
    }
    moves++;
    trip += Math.hypot(to[0] - from[0], to[1] - from[1]);                 // (for the checks: how far the picture was asked to go, in the chart's lengths at its middle)
    movedAt = performance.now();
    if (isFluidBare()) { fluid.setNeedsRender(true); scStale = true; } else { fluid.markDirty(); dirty2 = true; }
    request();
    return;
  }
  if (m.kind === 'E') {
    const ec = activeEuclidChart();
    if (ec === 'riemann') {
      riemannView = stepRiemannView(riemannView, from, to);
      if (disc.setRiemannView) disc.setRiemannView(riemannView);
      moves++;
      trip += Math.hypot(to[0] - from[0], to[1] - from[1]);
      movedAt = performance.now();
      if (isFluidBare()) { fluid.setNeedsRender(true); scStale = true; } else { fluid.markDirty(); dirty2 = true; }
      request();
      return;
    }
    if (ec === 'ring') {
      const Ge = activeEuclidGeom();
      const dTh = Math.atan2(Math.sin(to[0] - from[0]), Math.cos(to[0] - from[0]));
      const dWx = Ge.ringKappa * dTh;
      if (pv && pv.a) { for (const k of ['a', 'b', 'p']) if (pv[k]) pv[k] = [pv[k][0] + dWx, pv[k][1], 1]; }
      pan(m, [0, 0], [dWx, 0]);
      m.st.view[5] = 0;
      if (m.euclid) fenceFlat();
      m.st.view[5] = 0;
      moves++;
      if (inTick) frameAccE = eMul([1, 0, dWx, 0], frameAccE);
      fidFrameAccE = eMul([1, 0, dWx, 0], fidFrameAccE);
      trip += Math.abs(dWx);
      disc.carryFlat(dWx, 0); movedAt = performance.now();
      if (isFluidBare()) { fluid.setNeedsRender(true); scStale = true; } else { fluid.markDirty(); dirty2 = true; }
      request();
      return;
    }
    if (ec === 'logpolar') {
      const dTh = to[0] - from[0];
      const dLogR = to[1] - from[1];
      const a = -dTh;
      const c = Math.cos(a), s = Math.sin(a), R = [c, -s, 0, s, c, 0, 0, 0, 1];
      const at = (q) => [R[0] * q[0] + R[1] * q[1], R[3] * q[0] + R[4] * q[1], 1];
      if (pv && pv.a) { for (const k of ['a', 'b', 'p']) if (pv[k]) pv[k] = at(pv[k]); }
      m.st.view = mul(R, m.st.view);
      if (inTick) frameAccE = eMul([c, s, 0, 0], frameAccE);
      fidFrameAccE = eMul([c, s, 0, 0], fidFrameAccE);
      lpPanY = clampLpPanY(lpPanY - dLogR);
      if (disc.setLpPanY) disc.setLpPanY(lpPanY);
      moves++;
      trip += Math.hypot(dTh, dLogR);
      disc.carryFlatBy(at); movedAt = performance.now();
      if (isFluidBare()) { fluid.setNeedsRender(true); scStale = true; } else { fluid.markDirty(); dirty2 = true; }
      request();
      return;
    }
    if (lockedRosette()) {
      // (a rosette kept by its point: the slide is made into the turn about the point that fits it best. `to` less
      // `from` is how far the hand went, in the plane's measure, whichever hand it is)
      const P = rosettePoint(), h = handFlat();
      if (h) turnPattern(P, rosetteTurn(h.x - P[0], h.y - P[1], to[0] - from[0], to[1] - from[1], h.r, ROSETTE_GRIP_PX / disc.scaleE), false, true);
      return;
    }
    const frieze = isFrieze(m);
    let dx = to[0] - from[0], dy = frieze ? 0 : to[1] - from[1];
    const toE = frieze ? [to[0], from[1]] : to;
    // the same motion for the preview, so that it rides along
    if (pv && pv.a) { for (const k of ['a', 'b', 'p']) if (pv[k]) pv[k] = [pv[k][0] + dx, pv[k][1] + dy, 1]; }
    const x0 = m.st.view[2], y0 = m.st.view[5];
    pan(m, from, toE);
    if (frieze) m.st.view[5] = 0;
    // (a frieze is fenced: its strip stays in sight, and a slide across it stops at the fence. What a frame's blur
    // goes by is how far the picture went in that frame, which there is not how far the hand did)
    const held = m.euclid && fenceFlat();
    if (frieze) m.st.view[5] = 0;
    // (a rosette's point is fenced both ways: the picture went as far as the fence let it)
    if (held && isRosette(m)) { dx = m.st.view[2] - x0; dy = m.st.view[5] - y0; }
    if (inTick) frameAccE = eMul([1, 0, dx, frieze ? 0 : held ? m.st.view[5] - y0 : dy], frameAccE);
    fidFrameAccE = eMul([1, 0, dx, frieze ? 0 : held ? m.st.view[5] - y0 : dy], fidFrameAccE);
    trip += Math.hypot(dx, dy);                                             // (for the checks, as on the hyperbolic plane)
    disc.carryFlat(dx, dy); movedAt = performance.now();   // (the names ride along)
    if (isFluidBare()) { fluid.setNeedsRender(true); scStale = true; } else { fluid.markDirty(); dirty2 = true; }
    request();
    return;
  }
  if (chartKind === 'uhp') {
    const step = uhpBorelMotion(uhpAngle, from, railUhp(from, to));
    if (step) moveStep(step, 0, batch);
    return;
  }
  const a = fromDisc(from[0], from[1]), b = fromDisc(to[0], to[1]);
  if (!(a[2] >= 1) || !(b[2] >= 1) || !Number.isFinite(a[2] + b[2])) return;   // (a point at or beyond the rim: no move)
  // (a surface with an open funnel, aimed: the end the picture keeps stays where it is, see AIM)
  const about = aimedDisc(!(to[1] - from[1] > Math.abs(to[0] - from[0])));
  if (about !== null) {
    const along = railAlong(from, to, a, b);
    const step = along !== null ? uhpBorelMotion(0, [0, 1], [0, Math.exp(along)]) : aimedStep(a, b, about);
    if (step) moveStep(step, 0, batch);
    home = ORIGIN.slice();
    return;
  }
  if (anew) home = a.slice();
  moveStep(straightStep(home, a, b), 0, batch);
  if (anew) home = ORIGIN.slice();
}
/**
 * Turn the pattern by the angle a, counter-clockwise on the screen, about the point p of the picture: two fingers on
 * the glass turning about each other (disc.js, stepTwin; his note, Thu 3 Dec 2026: "I just tried using two fingers
 * to rotate on my iPad and it didn't work. So I kind of want the rotation to work on the pattern. Actually, rotation
 * should work in all of them"). It is one motion of the plane in every chart, the turn about p, and each chart
 * shows it its own way: in the disc and in Klein's chart a turn about the middle is a turn of the whole picture, and
 * in the half-plane the picture goes round the point between the fingers.
 * The picture as it then stands is home: the rule of straightStep has no turn of the hand's in it, and goes on from
 * the picture it is given. Reset turns it back (centre); the address keeps the turn (viewToken's last number).
 * A turn that would take the middle too deep into a cusp is not made (moveStep). On the sphere p is the axis, in
 * the picture's own coordinates (towards the eye: counter-clockwise).
 */
function turnPattern(p, a, free = false, own = false) {
  if (!p || !Number.isFinite(a) || Math.abs(a) < 1e-9 || !p.every(Number.isFinite)) return;
  if (m.kind === 'B') return;
  probedSlideId = null;
  if (m.kind === 'S') {
    stepSphere(m.st, p[0] * a, p[1] * a, p[2] * a);
    moves++;
    movedAt = performance.now();
    if (isFluidBare()) { fluid.setNeedsRender(true); scStale = true; } else { fluid.markDirty(); dirty2 = true; }
    request();
    return;
  }
  if (m.kind === 'E') {
    const ec = activeEuclidChart();
    if (ec === 'riemann' && !free) {
      riemannView = spinRiemannView(riemannView, a);
      if (disc.setRiemannView) disc.setRiemannView(riemannView);
      moves++;
      movedAt = performance.now();
      if (isFluidBare()) { fluid.setNeedsRender(true); scStale = true; } else { fluid.markDirty(); dirty2 = true; }
      request();
      return;
    }
    if (ec === 'ring' && !free) {
      const Ge = activeEuclidGeom();
      const dWx = -Ge.ringKappa * a;
      if (pv && pv.a) { for (const k of ['a', 'b', 'p']) if (pv[k]) pv[k] = [pv[k][0] + dWx, pv[k][1], 1]; }
      pan(m, [0, 0], [dWx, 0]);
      m.st.view[5] = 0;
      if (m.euclid) fenceFlat();
      m.st.view[5] = 0;
      moves++;
      if (inTick) frameAccE = eMul([1, 0, dWx, 0], frameAccE);
      fidFrameAccE = eMul([1, 0, dWx, 0], fidFrameAccE);
      disc.carryFlat(dWx, 0); movedAt = performance.now();
      if (isFluidBare()) { fluid.setNeedsRender(true); scStale = true; } else { fluid.markDirty(); dirty2 = true; }
      request();
      return;
    }
    if (ec === 'logpolar' && !free) {
      const c = Math.cos(a), s = Math.sin(a), R = [c, -s, 0, s, c, 0, 0, 0, 1];
      const at = (q) => [R[0] * q[0] + R[1] * q[1], R[3] * q[0] + R[4] * q[1], 1];
      if (pv && pv.a) { for (const k of ['a', 'b', 'p']) if (pv[k]) pv[k] = at(pv[k]); }
      m.st.view = mul(R, m.st.view); moves++;
      if (inTick) frameAccE = eMul([c, s, 0, 0], frameAccE);
      fidFrameAccE = eMul([c, s, 0, 0], fidFrameAccE);
      disc.carryFlatBy(at); movedAt = performance.now();
      if (isFluidBare()) { fluid.setNeedsRender(true); scStale = true; } else { fluid.markDirty(); dirty2 = true; }
      request();
      return;
    }
    // Manual two-finger rotation must not tilt a horizontal frieze strip off-center (Play half-turns pass free=true).
    if (isFrieze(m) && !free) return;
    // (a rosette kept by its point turns about that point alone: of two fingers' turn about each other, the share
    // that is a turn about the point. own: the turn is the rosette's already, movePattern's)
    if (!free && !own && lockedRosette()) {
      const P = rosettePoint(), h = handFlat();
      a *= h ? rosetteShare(h.x - P[0], h.y - P[1], h.r) : 1;
      p = P;
      if (Math.abs(a) < 1e-12) return;
    }
    const c = Math.cos(a), s = Math.sin(a), R = [c, -s, p[0] - c * p[0] + s * p[1], s, c, p[1] - s * p[0] - c * p[1], 0, 0, 1];
    const at = (q) => [R[0] * q[0] + R[1] * q[1] + R[2], R[3] * q[0] + R[4] * q[1] + R[5], 1];
    if (pv && pv.a) { for (const k of ['a', 'b', 'p']) if (pv[k]) pv[k] = at(pv[k]); }   // (what Cut would do rides along)
    m.st.view = mul(R, m.st.view); moves++;
    if (inTick) frameAccE = eMul([c, s, R[2], R[5]], frameAccE);
    fidFrameAccE = eMul([c, s, R[2], R[5]], fidFrameAccE);
    // (free: a turn the page plays, stopPlay: half-way round, a frieze stands across its fence, and held there it would not come back onto itself)
    const x0 = m.st.view[2], y0 = m.st.view[5];
    const held = m.euclid && !free && fenceFlat();
    disc.carryFlatBy(at); movedAt = performance.now();                    // (and the names)
    // (a rosette turned about a place off its point, with the point at the end of its leash: the picture slides as
    // well, as far as the leash brings it back, and the names and the frame's blur go with it)
    if (held) {
      const hx = m.st.view[2] - x0, hy = m.st.view[5] - y0;
      disc.carryFlat(hx, hy);
      if (inTick) frameAccE = eMul([1, 0, hx, hy], frameAccE);
      fidFrameAccE = eMul([1, 0, hx, hy], fidFrameAccE);
    }
    if (isFluidBare()) { fluid.setNeedsRender(true); scStale = true; } else { fluid.markDirty(); dirty2 = true; }
    request();
    return;
  }
  if (!(p[2] >= 1)) return;
  moveStep({ S: turnAbout(p, a) }, 0, true);
  home = ORIGIN.slice();
}
/**
 * A step of that rule is made (hyperbolic plane): the picture moves by step.S, and home is then at step.mid.
 * Two kinds of step are not made: one after which the page could not stand on a pair of pants, and one that takes the
 * middle of the picture deeper into a cusp than it may go (model.js, CUSP_DEPTH_MAX: a cusp is infinitely far, and
 * there is nothing to see in its depths). Of the second kind the half is tried, and its half, and its half: the
 * picture comes up to that depth and stops. It used to be slid on along the cusp's horocycle instead; under the rule
 * of straightStep that turned the picture as it slid (far from home, as fast as the hand moved), and a swipe held
 * against the cusp sent the picture whirling.
 * batch: another step follows in this same frame (a fast swipe is made in several): the pane is shown the last only.
 */
function moveStep(step, halved = 0, batch = false, aiming = false) {
  const S = step && step.S;
  if (!S || !S.every(Number.isFinite) || (step.mid && !step.mid.every(Number.isFinite))) return;
  // (what Cut would do rides along, and so does the point a slide to a cut is bringing to the middle)
  const ride = (X) => { if (pv && pv.a) { pv.a = apply(X, pv.a); pv.b = apply(X, pv.b); if (pv.line) pv.line = apply(X, pv.line); } if (glide) glide.p = apply(X, glide.p); };
  const was = { view: m.st.view.slice(), root: m.st.root, home, gone, trip, p: glide ? glide.p : null, depth: cuspDepth(m), fdepth: funnelDepth(m), B: paneB, cam: m.geo && m.geo.cam ? m.geo.cam.slice() : null, camPrev: m.geo && m.geo.camPrev ? m.geo.camPrev.slice() : null, camEpoch: m.geo ? (m.geo.camEpoch || 0) : 0 };
  const back = () => { m.st.view = was.view; m.st.root = was.root; home = was.home; gone = was.gone; trip = was.trip; paneB = was.B; if (glide) glide.p = was.p; refreshView(m); if (m.geo) { m.geo.cam = was.cam; m.geo.camPrev = was.camPrev; m.geo.camEpoch = was.camEpoch; m.geo._expectedView = was.view.slice(); m.geo._expectedRoot = was.root; } refreshPreview(); disc.carry(inv(S)); };
  ride(S);
  disc.carry(S); movedAt = performance.now();                              // (the names in the picture ride along too)
  shift(m, S); if (step.mid) home = step.mid; gone = tidy(mul(S, gone)); if (!(Math.abs(gone[8]) < 1e12)) gone = [1, 0, 0, 0, 1, 0, 0, 0, 1]; trip += Math.acosh(Math.max(1, S[8])); moves++;
  // The page must go on standing on a pair of pants near the middle. A long swipe is many small moves with no rest
  // between them: left to the end of the gesture, the pair of pants it stood on was soon 8 away, could not be found
  // again, the picture went blank and the view overflowed (his report, Mon 30 Nov 2026: "scrolled diagonally, a
  // couple of swipes, and everything disappeared", v=0_0_NaN_NaN in the address). So it re-stands as it goes, and
  // a move after which it cannot stand is not made.
  // (an open funnel is held as a cusp is: beyond its cuff there is no pattern, and the middle goes FUNNEL_DEPTH_MAX deep)
  if (!standing()) back();
  else if (cuspDepth(m) > Math.max(CUSP_DEPTH_MAX, was.depth) + 1e-9 || funnelDepth(m) > Math.max(FUNNEL_DEPTH_MAX, was.fdepth) + 1e-9) {
    back();
    if (halved < 3) {
      if (step.part) {
        const rootPart = step.rootPart || step.part;
        const frac = (step.frac || 1) * 0.5;
        moveStep({ S: rootPart(frac), part: rootPart, rootPart, frac }, halved + 1, batch);
        return;
      }
      if (step.F) { moveStep(partStep(step, step.d / 2), halved + 1, batch); return; }
    }
  } else {
    const gS = so21StepToPSU(S);
    if (inTick) frameAccH = psuMul(gS, frameAccH);
    fidFrameAccH = psuMul(gS, fidFrameAccH);
    if (sharpAnchor) {
      sharpAnchor.accH = psuMul(gS, sharpAnchor.accH);
      sharpAnchor.moves = moves;
    }
    // (a surface with an open funnel keeps to the ends it is aimed at: has this step left them where they were?
    // And every so often the page looks where they stand, aimNow. How far the middle went: S[8] is cosh of it.)
    if (!aiming && aims()) { if (aim.top || aim.bot) aimKept(S); aim.travel += Math.acosh(Math.max(1, S[8])); if (aim.travel > (aim.top || aim.bot ? AIM.EVERY : AIM.SEEK)) aimNow(); }
  }
  // (the pane follows; when called inside tick(), tick pushes once with the full frame's motion payload)
  if (!batch && !inTick) panePush(true);
  if (isFluidBare()) { fluid.setNeedsRender(true); scStale = true; } else { fluid.markDirty(); dirty2 = true; }
  request();
}
/**
 * Is the picture still one the page can draw: its view a motion in numbers, and a tile of the pattern under its
 * middle? (It stands anew first if the pair of pants it stood on has moved off.)
 */
function standing() {
  if (m.kind !== 'H') return true;
  if (!m.st.view.every(Number.isFinite)) return false;
  if (m.st.elementary) return true;
  const c = apply(m.geo.M[m.st.root], m.geo.hex[m.st.root].centre);
  if (!c.every(Number.isFinite)) return false;
  if (c[2] < Math.cosh(2.2)) return true;
  settleAll();
  // (a tile under the middle; or, in an open funnel, none: the page then stands on the tile at the middle's foot on the cuff)
  return m.st.view.every(Number.isFinite) && placed(m);
}
function zoomPattern(factor, x = NaN, y = NaN) {
  if (!Number.isFinite(factor) || !(factor > 0)) return false;
  const nextZoom = Math.max(patZoomMin(), clampPatZoom(patZoom * factor));
  if (Math.abs(nextZoom - patZoom) < 1e-9) return false;
  const isPlaying = !!(playCtrl.getPlay() && playCtrl.getPlay().kind === 'go');
  const ec = m && m.kind === 'E' ? activeEuclidChart() : null;
  let beforePt = null, beforeUhp = null, box = null;
  // (a rosette kept by its point is zoomed about that point, which is the middle of the picture: no place to hold)
  if (!isPlaying && !lockedRosette() && Number.isFinite(x) && Number.isFinite(y) && m && m.kind !== 'B') {
    if (m.kind === 'H' && chartKind === 'uhp') {
      box = disc.rect();
      if (box && box.width > 0 && box.height > 0) {
        const G1 = chartGeom('uhp', box.width, box.height, uhpAngle, patZoom);
        beforeUhp = [(x - G1.cx) / G1.S, (G1.y0 - y) / G1.S];
      }
    } else if (m.kind === 'E' && isFrieze(m) && ec === 'plane') {
      box = disc.rect();
      beforePt = disc.toPoint(x, box && box.height > 0 ? box.height * 0.5 : y);
    } else if (!(m.kind === 'E' && (ec === 'riemann' || ec === 'ring'))) {
      beforePt = disc.toPoint(x, y);
    }
  }
  patZoom = nextZoom;
  governor.suppressMotionAdaptation(1500);
  if (disc.setZoom) disc.setZoom(patZoom);
  if (pane && pane.setZoom) pane.setZoom(patZoom, { sync: false });
  if (!isPlaying && m && m.kind !== 'B') {
    if (m.kind === 'E' && beforePt) {
      if (ec === 'logpolar') {
        const afterPt = disc.toPoint(x, y);
        if (afterPt && beforePt.lp && afterPt.lp) movePattern(beforePt.lp, afterPt.lp, true, true);
      } else if (ec !== 'riemann' && ec !== 'ring') {
        const afterPt = disc.toPoint(x, isFrieze(m) && ec === 'plane' && box ? box.height * 0.5 : y);
        if (afterPt && (ec !== 'proj' || Math.hypot(afterPt.z[0] - beforePt.z[0], afterPt.z[1] - beforePt.z[1]) < 10)) {
          movePattern(beforePt.z, afterPt.z, true, true);
        }
        if (isFrieze(m)) m.st.view[5] = 0;
      }
    } else if (m.kind === 'H' && chartKind === 'uhp' && beforeUhp && box && box.width > 0 && box.height > 0) {
      const G2 = chartGeom('uhp', box.width, box.height, uhpAngle, nextZoom);
      const u2 = (x - G2.cx) / G2.S, v2 = (G2.y0 - y) / G2.S;
      if (beforeUhp[1] > 0.004 && v2 > 0.01) movePattern(beforeUhp, [u2, v2], true, true);
    } else if (m.kind === 'H' && beforePt) {
      const afterPt = disc.toPoint(x, y);
      const r2 = (z) => z[0] * z[0] + z[1] * z[1];
      if (afterPt && r2(beforePt.z) < 0.96 && r2(afterPt.z) < 0.96) movePattern(beforePt.z, afterPt.z, true, true);
    } else if (m.kind === 'S' && beforePt) {
      const afterPt = disc.toPoint(x, y);
      if (sphereChart === 'peirce' && afterPt && beforePt.pq && afterPt.pq) movePattern(beforePt.pq, afterPt.pq, true, true);
      else if (afterPt && beforePt.p && afterPt.p) movePattern(beforePt.p, afterPt.p, true, true);
    }
  }
  if (inTick) frameZoomChanged = true;
  else { if (paneOn) panePush(false); touch(); }
  if (isFluidBare() && bareFluidRimKey === bareFluidRimKeyFor()) { fluid.setNeedsRender(true); scStale = true; } else { fluid.markDirty(); dirty2 = true; }
  movedAt = performance.now();
  request();
  return true;
}
function setZoom(z, quiet = false) {
  patZoom = Math.max(patZoomMin(), clampPatZoom(z));
  governor.suppressMotionAdaptation(1500);
  if (disc.setZoom) disc.setZoom(patZoom);
  if (pane && pane.setZoom) pane.setZoom(patZoom, { sync: false });
  if (paneOn) panePush(false);
  if (isFluidBare() && bareFluidRimKey === bareFluidRimKeyFor()) { fluid.setNeedsRender(true); scStale = true; } else { fluid.markDirty(); dirty2 = true; }
  movedAt = performance.now();
  request();
  if (!quiet) address();
  return patZoom;
}
function centre() { if (skipLog) skipLog.recordAction('centre'); fidelity.suppress(450); if (typeof fidelity.resetMetrics === 'function') fidelity.resetMetrics(); governor.suppressMotionAdaptation(1500); fidelityLastZoom = 1; fidFrameAccH = psuI(); fidFrameAccE = eI(); fidPrevSphereView = null; fidPrevPeircePan = null; fidPrevRiemannView = null; fidPrevLpPanY = 0; fidSlideDelta = 0; slideSettleFrames = 0; sharpAnchor = null; if (disc.invalidateSharpAnchor) disc.invalidateSharpAnchor(); glide = null; stopPlay(); unslide(); probedSlideId = null; tagsSeeded = false; patZoom = 1; if (disc.setZoom) disc.setZoom(1); if (pane && pane.setZoom) pane.setZoom(1, { sync: false }); disc.stop(); disc.resetNames(); home = ORIGIN.slice(); gone = [1, 0, 0, 0, 1, 0, 0, 0, 1]; trip = 0; recentre(m); if (m.kind === 'S') disc.setPeircePan(m.st.peircePan); if (m.kind === 'H') { uhpAngle = uhpAngleFor(m, chartKind); disc.setChart(chartKind, uhpAngle); } if (m.kind === 'E') { const sub = euclidSubtype(m) || 'wallpaper'; riemannView = defaultRiemannView(sub); lastRiemannSubtype = sub; lpPanY = 0; if (disc.setEuclidSubtype) disc.setEuclidSubtype(sub); if (disc.setRiemannView) disc.setRiemannView(riemannView); if (disc.setLpPanY) disc.setLpPanY(0); syncLockY(); } aim.top = aim.bot = false; { const turned = aim.turns; aimNow(true); if (aim.turns !== turned) forgetCam(m); } paneBuild(false, true); refreshPreview(); fluid.markDirty(); dirty2 = true; request(); address(); }

/** How a card's cut is called in a sentence. */
function cutName(id) {
  const c = cutsOf(m).find((q) => q.id === id), n = cutNo(id);
  return !c ? 'that cut' : c.o !== undefined ? `the handle's waist ${n}` : c.halfFunnel !== undefined ? `the half-funnel ${n}` : c.open ? `the funnel's cuff ${n}` : c.mir !== undefined ? `the mirror ${n}` : c.cross !== undefined ? `the crosscap ${n}` : c.arc !== undefined ? `the arc ${n}` : c.crown !== undefined || c.twoCrown ? `the crown's neck ${n}` : `cut ${n}`;
}
/**
 * Bring a cut to the middle of the pattern. His note, Sun 29 Nov 2026: "I'm modifying the twist on control 7 ... and
 * nothing is happening on the poincare disk": the twist moved what lies beyond cut 7, and from where the picture
 * stood that was at the rim. The picture slides, without turning, the shortest way that puts the cut's nearest line
 * through its centre (it stops a hair short, so that the side it came from is the one the picture stands on, and
 * stays still while the other moves).
 * The target on a card does it; and so does a slider that moves nothing in sight (auto), while it moves. At first
 * the page only said where the change was and flashed the target; he read that as a fault again the next day
 * (Mon 30 Nov 2026: "moving the 2 controls doesn't seem to do anything"). A slider that is not moved moves nothing.
 */
function showCut(id, auto = false) {
  if (m.kind !== 'H') return;
  if (auto && playCtrl.getPlay() && playCtrl.getPlay().kind === 'go') return;
  finishMoves(); glide = null; stopPlay();
  if (!auto) slid = null;
  // (its lines in the picture as drawn; if none is there, a wider look)
  ensureScene();
  const of = (list) => list.filter((l) => String(l.c) === String(id));
  let lines = sc ? of(sc.lines) : [];
  if (!lines.length) lines = of(scene(m, 7, { cache: false }).lines);
  if (!lines.length) { say(auto ? `What <b>${cutName(id)}</b> moves is out of sight, and too far off to bring here: drag the pattern towards it.` : `No line of ${cutName(id)} is within reach of the picture here: drag the pattern towards it.`, 'warn'); return; }
  let best = lines[0];
  for (const l of lines) if (Math.abs(l.n[2]) < Math.abs(best.n[2])) best = l;
  const foot = footOn(ORIGIN, best.n), d = dist(ORIGIN, foot) - 0.002;
  const name = cutName(id), Name = name[0].toUpperCase() + name.slice(1);
  if (!(d > 1e-3)) { if (!auto) say(`<b>${Name}</b> runs through the middle of the pattern already.`); return; }
  // (what is at the foot of the perpendicular is to come to the middle, all but: p is where it is, b where it is to be)
  glide = { id, auto, p: foot, b: pointOn(frameToward(foot, ORIGIN), d), e: 0, t0: 0 };
  // (the slide a slider set off is said by the page's own line, for as long as that slider goes on: see say)
  if (auto) { slid = id; say(''); say(); } else { slid = null; say(`<b>${Name}</b> runs through the middle of the pattern now: its sliders move the side across it.`); }
  if (still) stepGlide(Infinity);
  request();
}
/**
 * One step of the slide towards a cut; true while it goes on.
 * The slide is ONE slide along one line, a part of it each frame. It used to be the slide along the line from the
 * foot to the middle, and where it ended was the picture's new home: then drags and slides to cuts, taken in turn,
 * left the picture turned a little more each time, by the area of the triangle home, where the drag ended, where the
 * slide ended (his note, Tue 1 Dec 2026: "make sure there's no drift ... the angle gets rotated over time"). Now it
 * ends on the picture the rule has for that place (hyp.js, straightStep: home slid through the middle), and goes
 * there by the one slide that does: along the line home's point takes from where it is to where it will be. With the
 * picture at home that is the old line through the middle; far from home the picture swings a little as it goes.
 * Each frame asks the rule anew for the whole of what is left (it is the same line, unless a cusp held the picture
 * back on the way) and makes its share of it.
 */
function stepGlide(t, dtMs = NaN) {
  const g = glide;
  if (!g) return false;
  let u;
  if (!Number.isFinite(t)) {
    u = 1;
  } else if (Number.isFinite(dtMs) && dtMs > 0) {
    g.elapsed = (g.elapsed || 0) + dtMs;
    u = Math.min(1, g.elapsed / 420);
  } else {
    if (!g.t0) g.t0 = t;
    u = Math.min(1, (t - g.t0) / 420);
  }
  const e = u * u * (3 - 2 * u);
  if (e > g.e) {
    const share = u >= 1 ? 1 : (e - g.e) / (1 - g.e);
    g.e = e;
    if (chartKind === 'uhp') {
      const G = chartGeom('uhp', 2, 2, uhpAngle);
      const left = uhpBorelMotion(uhpAngle, toUhp(G, g.p), toUhp(G, g.b));
      if (left) moveStep(u >= 1 ? left : { S: left.part(share), part: left.part, rootPart: left.part, frac: share });
    } else {
      // (an aimed disc: the slide keeps the end the picture keeps, see AIM; one end for the whole of the slide)
      if (g.about === undefined) g.about = aimedDisc(true);
      if (g.about !== null && aimedDisc(g.about === 0) === g.about) {
        const left = aimedStep(g.p, g.b, g.about);
        if (left) moveStep(u >= 1 ? left : { S: left.part(share), part: left.part, rootPart: left.part, frac: share });
        home = ORIGIN.slice();
      } else {
        const left = straightStep(home, g.p, g.b);
        if (left.d > 0) moveStep(u >= 1 ? left : partStep(left, left.d * share));
      }
    }
  }
  if (u >= 1) { glide = null; probedSlideId = null; settleAll(); if (!inTick) panePush(false); refreshPreview(); fluid.markDirty(); dirty2 = true; address(); return false; }
  return true;
}

// ---------------------------------------------------------------------------------------------------------------
// motions the page plays by itself: a generator's, at a tap on it, and the slide that goes on for ever

/**
 * What a played motion is made with.
 *   REACH_PX     a tap this near a mark (px) is a tap on it: marks are 5 px across at most, a finger is not
 *   REACH_MIN    ... and never nearer than this on the surface, nor farther than REACH_MAX
 *   SWING_MAX    a generator is played only if the middle of the picture goes no farther than this on the way (a
 *                turn about a point far from the middle swings the middle round it: by the angle times sinh of how
 *                far). Beyond it the whole picture would whirl past in a blur: such a mark is left alone.
 *   MS           how long a played generator takes: MS[0] + MS[1] for a half-turn in place, and MS[2] more for each
 *                unit of length the middle goes; MS[3] at most
 *   V            the slide that goes on: units of length a second (on an iPad about 85 px a second in the middle)
 *   UHP          ... and this part of it in the half-plane, where the same slide passes more of the picture: 0.65
 *                since Sat 5 Dec 2026 in the small hours, and 0.45 since his note of that day, 17:30, at ∗642 in
 *                the half-plane: "It's too fast. Needs to be maybe thirty percent slower"
 *   INK_FLAT     ... and this many times as fast where a flat surface is shown in ink (goSpeed)
 */
/** The order of what the picture lists as f, as draw2 hands the orders to the disc: a cone point's, a corner's of a mirror; 0 for what has no mark. */
const orderAt = (f) => {
  const nF = feats.length;
  if (f < nF) { const x = feats[f]; return x && (x.kind === 'cone' || x.kind === 'corner') && Number.isFinite(x.order) ? x.order : 0; }
  const q = m.kind === 'H' && !m.st.mirrorDouble ? (m.st.corners || [])[f - nF] : NaN;
  return Number.isFinite(q) ? q : 0;
};
/**
 * The generator under a point of the pattern, as a motion to play, or null.
 * A marked point within reach (the nearest: a cone point of order n, or a corner where two lines of a mirror meet at
 * pi / n): the turn by a full n-th about it. Else a cusp whose horoball holds the point, or is within reach of it: the
 * slide once round the cusp. Each takes the pattern onto itself.
 * Not here: a mirror (its motion turns the plane over, and no slide of the picture makes it), an end of a handle and a
 * funnel (neither is a point), a corner at the rim; anything on a bad orbifold, which has no pattern.
 * On the sphere the point is on the near side of the globe, and the turn is the globe's about the axis through it.
 */
function playable(p, unit) {
  if (still || !p || !m || decomposing || m.kind === 'B') return null;
  const hyp = m.kind === 'H', sph = m.kind === 'S', reach = Math.min(PLAY.REACH_MAX, Math.max(PLAY.REACH_MIN, PLAY.REACH_PX * unit));
  let conesList = null, idealList = null;
  const sceneFresh = !scStale && !scOnlyLines && sc && scMoves === moves && scKey === encode(m);
  if (hyp && !m.st.elementary && !sceneFresh) {
    const loc = playableNearH(m, p, reach);
    if (loc) {
      const isMD = !!m.st.mirrorDouble, nF = feats.length;
      conesList = loc.cones;
      if (loc.corners.length) {
        conesList = loc.cones.slice();
        for (let i = 0; i < loc.corners.length; i++) {
          const c = loc.corners[i], cf = isMD ? featAt.get('k' + c.k) : null;
          conesList.push({ f: cf ? cf.i : nF + c.k, p: c.p, port: true, corner: true });
        }
      }
      idealList = loc.ideal;
    }
  }
  if (!conesList) {
    ensureScene();
    if (!sc || sc.kind === 'B') return null;
    conesList = sc.cones;
    idealList = sc.ideal || [];
  }
  let best = null;
  for (const c of conesList) {
    if (c.port && !c.corner) continue;
    const n = orderAt(c.f);
    if (!marked(n)) continue;
    if (sph && sphereChart === 'globe' && !(c.p[2] > -0.05)) continue;                                // (the far side of the globe)
    const d = hyp ? dist(c.p, p) : sph ? Math.acos(Math.max(-1, Math.min(1, c.p[0] * p[0] + c.p[1] * p[1] + c.p[2] * p[2]))) : Math.hypot(c.p[0] - p[0], c.p[1] - p[1]);
    if (!(d < reach) || (best && d >= best.d)) continue;
    const far = hyp ? Math.sinh(dist(ORIGIN, c.p)) : sph ? 0 : Math.hypot(c.p[0], c.p[1]), total = (2 * Math.PI) / n;
    if (total * far > PLAY.SWING_MAX) continue;
    best = { d, kind: 'turn', p: hyp ? unitPt(c.p) : sph ? [c.p[0], c.p[1], c.p[2]] : [c.p[0], c.p[1]], total, swing: total * far };
  }
  if (best || !hyp) return best;
  for (const c of idealList) {
    if (c.tip) continue;
    const d = Math.max(0, horoDist(p, c.X)), deep = horoDist(p, c.X);
    if (!(d < reach) || c.X[2] > PLAY.SWING_MAX || (best && (d > best.d || (d === best.d && deep >= best.deep)))) continue;
    best = { d, deep, kind: 'round', X: c.X.slice(), total: 1, swing: c.X[2] };
  }
  return best;
}
/**
 * A tap on a generator plays its motion (his notes of Thu 3 Dec 2026: "when I tap generator, it does a visually
 * compelling animation of the motion ... for the turning, it should be a smooth turn, but it would be nice to have
 * for other kinds of things I can tap, other generators"; "tapping the generators to rotate would be quite nice").
 * The picture turns about the tapped point by a full n-th of a turn, counter-clockwise, eased in and out; round a
 * cusp it slides once round, the same way. When the motion is over the pattern lies on itself, and the picture is
 * the one it began as. The motion is the picture's own (moveStep), so every print, the pane and the address follow.
 * A tap on another generator while one plays: that one stops where it is, and the new one plays from there.
 * Where a step may not be made (the middle would go too deep into a cusp: moveStep) the motion goes back the way
 * it came. With "reduce motion" asked for there is nothing to play: made at a stroke, it shows the picture as it was.
 */
const playCtrl = createPlayController({
  getModel: () => m,
  getChartKind: () => chartKind,
  getSphereChart: () => sphereChart,
  activeEuclidChart: () => activeEuclidChart(),
  getUhpAngle: () => uhpAngle,
  getWeave: () => wv,
  getWeaveOpts: () => WEAVE,
  isFluidy: () => fluidy(),
  isRosette: (mod) => isRosette(mod),
  isFrieze: (mod) => isFrieze(mod),
  isShown2: () => shown2(),
  isDecomposing: () => decomposing,
  isStill: () => still,
  isInTick: () => inTick,
  getDisc: () => disc,
  getPaneState: () => ({ paneOn, paneB, setPaneB: (v) => { paneB = v; } }),
  getSlideUntil: () => slideUntil,
  getGone: () => gone,
  resetGone: () => { gone = [1, 0, 0, 0, 1, 0, 0, 0, 1]; },
  resetHome: () => { home = ORIGIN.slice(); },
  getSkipLog: () => skipLog,
  getGoBtn: () => $('go2'),
  orderAt: (f) => orderAt(f),
  playable: (p, unit) => playable(p, unit),
  moveStep: (step, t, noSettle) => moveStep(step, t, noSettle),
  movePattern: (from, to, batch, anew) => movePattern(from, to, batch, anew),
  turnPattern: (p, a, free) => turnPattern(p, a, free),
  fenceFlat: () => fenceFlat(),
  settleAll: () => settleAll(),
  panePush: (fresh) => panePush(fresh),
  refreshPreview: () => refreshPreview(),
  fluidMarkDirty: () => fluid.markDirty(),
  markDirty2: () => { dirty2 = true; },
  request: () => request(),
  address: () => address(),
  clearGlide: () => { glide = null; },
  unslide: () => unslide(),
  finishMoves: () => finishMoves(),
  looseWeave: () => looseWeave(),
});
const playAt = (p, unit) => playCtrl.playAt(p, unit);
const goLine = () => playCtrl.goLine();
const goSpeed = () => playCtrl.goSpeed();
const goOn = (on, until, speed) => playCtrl.goOn(on, until, speed);
const handOnPlay = () => playCtrl.handOnPlay();
const stopPlay = () => playCtrl.stopPlay();
const stepPlay = (t, dtMs) => playCtrl.stepPlay(t, dtMs);
const syncGo = () => playCtrl.syncGo();
let playWarmTimer = 0;
function schedulePlayWarm(delayMs = 420) {
  if (playWarmTimer) { clearTimeout(playWarmTimer); playWarmTimer = 0; }
  if (!m || m.kind === 'B' || playCtrl.hasWarmLine()) return;
  playWarmTimer = setTimeout(() => {
    playWarmTimer = 0;
    if (!m || m.kind === 'B' || playCtrl.hasWarmLine()) return;
    if (disc.moving() || disc.holding() || glide || playCtrl.getPlay() || pendingSlide || activeAllPtrs.size > 0) {
      schedulePlayWarm(350);
      return;
    }
    later('play.prewarm', () => {
      if (!m || m.kind === 'B' || playCtrl.hasWarmLine()) return;
      if (disc.moving() || disc.holding() || glide || playCtrl.getPlay() || pendingSlide || activeAllPtrs.size > 0) {
        schedulePlayWarm(350);
        return;
      }
      playCtrl.prewarmPlay();
    }, 1.5);
  }, delayMs);
}

function draw3(now, pace = null) {
  ensureLayoutFresh();
  perf.startSpan(spanGl3Pose);
  try {
    const view = viewOf(), P = pose(now3, view), selected = new Set(sel.map(keyOf));
    if (active !== null) selected.add('c' + active);
    let loopCap = null;
    if (sel.length === 2) {
      // the arc between the two chosen ends, and the loop Cut will pinch if nothing has to move first
      eyeAt = stage.eye ? stage.eye() : null;
      const ka = keyOf(sel[0]), kb = keyOf(sel[1]), cap = capOf(now3, view, ka, kb, eyeAt), p = cap && P.byId[cap.piece];
      if (p) {
        const a = p.ends.find((e) => e.key === ka).dir, b = p.ends.find((e) => e.key === kb).dir;
        const cr = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        // (two that stand opposite each other: the arc over the loop's middle)
        let n = cr(a, b);
        if (Math.hypot(n[0], n[1], n[2]) < 0.06) n = cr(a, cap.u);
        const nl = Math.hypot(n[0], n[1], n[2]) || 1;
        loopCap = { piece: p.id, a, b, n: [n[0] / nl, n[1] / nl, n[2] / nl], total: Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))), cap: cap.still ? [cap.u[0], cap.u[1], cap.u[2], cap.alpha] : null };
      }
    }
    // (The pose keeps the features it was made with: a frame of the figure may still be drawn from it after the page
    // has gone on to another surface, whose list is shorter. Seen live, Thu 3 Dec 2026: 3333 to 23∞ with the figure
    // as the main picture threw "reading 'order'" of a fourth feature that 23∞ has not.)
    const F = feats, FA = featAt;
    stage.setCuff(decomposing, still || !cuffSet); cuffSet = true;         // (a handle's cuffs: only with the scissors; the first time, at once)
    stage.setPose(P, { color: (f) => RGB[f], name: (f) => (decomposing && F[f] ? F[f].name : ''), order: (f) => (F[f] ? F[f].order : 0), port: (key) => { const x = FA.get(key); return x ? { name: decomposing ? x.name : '', color: RGB[x.i % RGB.length] } : null; }, twisting, selected, loop: loopCap, cutNo: (id) => (decomposing ? cutNo(id) : ''), cutSide: (c) => (now3.cuts[c] ? now3.cuts[c].a : -1) }, { defer: true });
    // (an open Unfold says what the camera holds, and that is never eased: it is where the scrubber stands)
    if (guestFrame) stage.frame(guestFrame.c, guestFrame.r, true, { defer: true, cut: true });
    else stage.frame(P.centre, P.radius, draw3.first, { defer: true });
    draw3.first = false;
  } finally {
    perf.endSpan(spanGl3Pose, NOOP_GPU);
  }
  stage.render(now, pace);
}
const times = { collars: 0, scene: 0, paint: 0, cones: 0, build: 0, builds: 0, weave: 0, bands: 0, gl3: stage.times };
/**
 * The weave (his ask of Wed 2 Dec 2026: "I want the weave"): a band along every short simple closed geodesic of the
 * surface (weave.js), each in the colour of what it parts (weaving.js). While a slider moves, the classes at hand
 * are read anew for the new numbers (a tenth of a millisecond), and a search for classes that have come near is made
 * as soon as one may be in sight (W.stale reaches 1): a class then comes in with no width, and the picture is a
 * matter of the numbers alone. A search takes 1 to 4 ms on a surface of up to five features. Where it is dear (six
 * cone points: 20 ms) it waits until the hand rests, or until a band could be a tenth of its width (stale 3); a
 * class found already in sight grows to its width.
 */
const WEAVE = { W0: 0.055 }, GROW_MS = 320, SEARCH_CHEAP = 8;
// A surface of three features (a sphere with three cone points or cusps) is rigid and has no simple closed geodesic:
// there is no cut to make. Its shortest closed geodesics are shown instead, which cross themselves; they are many
// (109 on three cusps under the rule for simple ones), so only those up to 1.4 times the shortest, full to 1.15.
const WEAVE_LOOSE = { simple: false, CUT: 1.4, FADE0: 1.15 };
// Where that shows the classes of one length only (237 and 23∞: the next are 1.76 and 1.37 times as long), the
// weave is of one colour, which he called out (Wed 2 Dec 2026: "Right now it's using single color. It should use
// multiple colors"). There the cut is moved out to take the next length in too, at its full width: LOOSE_NEXT times
// that length. A length counts as shown if its band has LOOSE_SEEN of the full width; the next length is looked for
// as far as LOOSE_WIDE. Only on a surface with no cut, so no slider: nothing there can jump.
const LOOSE_WIDE = { simple: false, CUT: 2.2, FADE0: 2.1 }, LOOSE_NEXT = { CUT: 1.12, FADE0: 1.02 }, LOOSE_SEEN = 0.25;
function looseWeave() {
  const all = weave(m, null, { ...WEAVE, ...WEAVE_LOOSE });
  if (!(all.lmin > 0) || m.kind !== 'H' || Object.keys(m.st.cuts).length) return all;
  const longer = (c, W) => c.len / W.lmin > 1 + 1e-6;
  if (all.classes.some((c, k) => longer(c, all) && bandOf(all, k).half >= LOOSE_SEEN * (all.W0 || WEAVE.W0))) return all;
  const wide = weave(m, null, { ...WEAVE, ...LOOSE_WIDE });
  let x2 = Infinity;
  if (wide.lmin > 0) for (const c of wide.classes) if (longer(c, wide) && c.len / wide.lmin < x2) x2 = c.len / wide.lmin;
  if (!(x2 <= LOOSE_WIDE.FADE0)) return all;
  const next = weave(m, null, { ...WEAVE, simple: false, CUT: x2 * LOOSE_NEXT.CUT, FADE0: x2 * LOOSE_NEXT.FADE0 });
  return next.lmin > 0 ? next : all;
}
// A band is no wider than this share of the shortest class's length (half its width): on a small surface (237: 0.98)
// bands as wide as on a large one would leave little else to see.
const WEAVE_NARROW = 0.032;
const wv = { W: null, at: null, memo: new Map(), born: new Map(), loose: false, timer: 0, moved: 0, pointAt: new Map(), cornerAt: new Map(), nF: 0, colors: [], last: null };
const kgProbe = { W: null, at: '' };
let kagomeState = null, kagomeStateKey = '';
const hyp0 = (W) => W.kind === 'H' && W.lmin > 0;
/** Which handles a class of the weave runs through, as bits: it crosses that handle's waist an odd number of times. */
function throughOf(c) {
  if (m.kind !== 'H' || !c.word) return 0;
  let bits = 0, n = null;
  for (const [id, q] of Object.entries(m.st.cuts)) if (q.o !== undefined) { n = n || crossingsOf(m, c); if ((n[id] || 0) & 1) bits |= 1 << q.o; }
  return bits;
}
function kagomeKinds(wit, lit = null) {
  return {
    colors: wv.colors,
    // (a polygon of mirrors with no cone point inside it: a run of sides that ends at two right angles is the band that
    // parts its corners from the others, and has that colour: weaving.js, rightRun and opts.side)
    side: wv.cornerAt.size && m.kind === 'H' && m.st.mirrorDouble === 'poly' ? (on) => rightRun(on, m.st.corners || [], (k) => wv.cornerAt.get(k)) : null,
    loose: false,
    through: throughOf,
    plain: (c) => m.kind === 'H' && c.cut !== undefined && !!m.st.cuts[c.cut] && m.st.cuts[c.cut].o !== undefined,
    own: (c) => { const q = m.kind === 'H' && c.cut !== undefined ? m.st.cuts[c.cut] : null, x = q && (q.open || q.mir !== undefined) ? featAt.get('c' + c.cut) : null; return x ? x.color : null; },
    wit,
    lit: lit && lit.size ? (c) => c.cut !== undefined && lit.has(String(c.cut)) : null,
    hasHandles: !!(m.st && m.st.H > 0),
  };
}
/**
 * The Kagome weave's status, kept. The line under the picture is told when the picture's own reading (not quiet)
 * differs from what the line was last told (kagomeSaid), and not from the reading before it: a quiet reading in
 * between (wovenKind at a pick, the page's state for a check) used to swallow the change, and the line then went on
 * saying nothing of a weave whose bands had stopped crossing.
 */
let kagomeSaid = '';
function setKagomeState(st, key, quiet = true) {
  kagomeState = st;
  kagomeStateKey = key;
  if (quiet || print.kind !== 'kagome') return;
  const tag = st ? (st.ok ? 'ok' : String(st.reason)) : '';
  if (tag !== kagomeSaid) { kagomeSaid = tag; say(); }
}
function evalKagomeStatus(quiet = true) {
  if (!m) return { ok: false, staticInfeasible: true, reason: 'no-geometry', bands: 0, crossings: 0, wAdapt: 0 };
  ensureGeoFresh();
  const key = encode(m);
  if (kagomeState && kagomeStateKey === key) return kagomeState;
  const st0 = kagomeStaticStatus(m, null);
  if (st0) { setKagomeState(st0, key, quiet); return st0; }
  let W = null;
  if (wv.W && wv.at === key) {
    if (wv.loose) { const stL = kagomeStaticStatus(m, { ...wv.W, lmin: 0 }); setKagomeState(stL, key, quiet); return stL; }
    W = wv.W;
  } else {
    W = kgProbe.W && kgProbe.at === key ? kgProbe.W : weave(m, null, WEAVE);
    kgProbe.W = W; kgProbe.at = key;
    const stW = kagomeStaticStatus(m, W);
    if (stW) { setKagomeState(stW, key, quiet); return stW; }
  }
  const hyp = m.kind === 'H';
  const k0 = hyp0(W) ? Math.min(KAGOME.W0, KAGOME.NARROW * W.lmin) : KAGOME.W0;
  const R = 4.6;
  const raw = scene(m, R);
  const lines = hyp ? linesOf(m, W, raw.tiles || [], R) : linesOf(m, W, null, R);
  const lim = Math.cosh(R - 0.05), pts = [], wit = [];
  for (const c of raw.cones) { const j = wv.pointAt.get(c.f); if (j !== undefined && (!hyp || c.p[2] < lim)) pts.push({ f: j, p: c.p }); }
  for (const c of raw.cusps || []) { const j = wv.pointAt.get(c.f); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p }); }
  if (wv.cornerAt.size) for (const c of raw.corners || []) { const j = wv.cornerAt.get(c.k); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p }); }
  if (hyp) for (const r of raw.rows || []) if (r.p[2] < lim) wit.push({ g: r.c + ':' + r.s, p: r.p });
  const draw = m.kind === 'E' ? linesOf(m, { ...W, opt: { ...W.opt, between: true } }, null, R) : null;
  const groups = kagomeOf(W, lines, pts, wv.nF, new Map(), { ...kagomeKinds(wit), draw, width: () => k0, rate: rateOf(m, W) });
  const st = kagomeStatus(m, W, groups);
  setKagomeState(st, key, quiet);
  return st;
}
/** Which of the Weave's two prints this surface is shown in: the Kagome weave where it can be drawn clean, else the Weave. */
function wovenKind() { return evalKagomeStatus(true).ok ? 'kagome' : 'weave'; }
function weaveOf(raw, lit) {
  if (m.kind === 'B' || m.kind === 'S') {
    if (print.kind === 'kagome') setKagomeState(kagomeStaticStatus(m, null), encode(m), false);
    wv.picked = print.kind === 'kagome' ? [] : null; wv.pile = print.kind === 'kagome' ? [] : null; return null;
  }
  const now = performance.now(), key = encode(m);
  let W = wv.W;
  if (!W || wv.at !== key) {
    W = weave(m, W, WEAVE);
    if (W.fresh) {
      wv.memo = new Map(); wv.born = new Map(); wv.loose = false;
      // (a surface of three features has no simple closed geodesic: its shortest closed geodesics are shown instead)
      if (m.kind === 'H' && !m.st.elementary && !(W.lmin > 0)) { const all = looseWeave(); if (all.lmin > 0) { W = all; wv.loose = true; } }
    }
    wv.W = W; wv.at = key;
  }
  if (m.kind === 'E' && m.euclid) {
    const lines = linesOf(m, W, null, disc.radius());
    const byK = new Map();
    for (const l of lines) {
      let g = byK.get(l.k);
      if (!g) {
        const cls = W.classes[l.k] || {};
        g = { color: l.color || cls.color || COLORS[l.k % COLORS.length], lines: [], on: cls.cut !== undefined && lit.has(String(cls.cut)), over: [] };
        byK.set(l.k, g);
      }
      g.lines.push({ p: l.p, t: l.t, half: l.half, a: l.a, b: l.b });
    }
    if (print.kind === 'kagome') setKagomeState(kagomeStaticStatus(m, W), key, false);
    wv.picked = print.kind === 'kagome' ? [] : null; wv.pile = print.kind === 'kagome' ? [] : null;
    times.bands = lines.length;
    return [...byK.values()].reverse();
  }
  if (m.kind === 'H' && m.st.elementary) {
    const lines = linesOf(m, W, [], disc.radius());
    const half = bandOf(W, 0).half || WEAVE.W0;
    if (print.kind === 'kagome') setKagomeState(kagomeStaticStatus(m, W), key, false);
    wv.picked = print.kind === 'kagome' ? [] : null; wv.pile = print.kind === 'kagome' ? [] : null;
    times.bands = lines.length;
    return lines.length ? [{ color: feats[0] ? feats[0].color : COLORS[0], lines: lines.map((l) => ({ n: l.n, half })), on: lit.has('1'), over: [] }] : [];
  }
  if (W.stale >= 1) {
    if ((W.walk && W.walk.ms <= SEARCH_CHEAP) || now - wv.moved > 140 || W.stale >= 3) {
      const next = weave(m, null, { was: W });
      for (const c of next.classes) if (c.born) wv.born.set(c.key, now);
      wv.W = W = next;
    } else if (!wv.timer) wv.timer = setTimeout(() => { wv.timer = 0; if (woven()) { dirty2 = true; request(); } }, 170);
  }
  const wide = hyp0(W) ? Math.min(1, (WEAVE_NARROW * W.lmin) / (W.W0 || WEAVE.W0)) : 1;
  // (the Kagome's bands are wider than the Weave's: lines are listed as far out as a band of its width can be seen)
  const k0 = print.kind === 'kagome' ? (hyp0(W) ? Math.min(KAGOME.W0, KAGOME.NARROW * W.lmin) : KAGOME.W0) : 0;
  const hyp = m.kind === 'H', R = hyp ? Math.min(sceneRadius(), disc.sightOf(k0 || (W.W0 || WEAVE.W0) * wide)) : disc.radius();
  const lines = hyp ? linesOf(m, W, raw.tiles || [], R) : linesOf(m, W, null, R);
  // (the copies of the point features that every line between them and the middle is listed for)
  const lim = Math.cosh(R - 0.05), pts = [];
  for (const c of raw.cones) { const j = wv.pointAt.get(c.f); if (j !== undefined && (!hyp || c.p[2] < lim)) pts.push({ f: j, p: c.p }); }
  for (const c of raw.cusps || []) { const j = wv.pointAt.get(c.f); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p }); }
  // (and, of a polygon of mirrors, the copies of its corners: load, wv.cornerAt)
  if (wv.cornerAt.size) for (const c of raw.corners || []) { const j = wv.cornerAt.get(c.k); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p }); }
  // (and the places on the handles' waists, once a turn: what tells that a band runs round a handle)
  const wit = [];
  if (hyp) for (const r of raw.rows || []) if (r.p[2] < lim) wit.push({ g: r.c + ':' + r.s, p: r.p });
  let growing = false;
  const grow = (k) => { const t0 = wv.born.get(k); if (t0 === undefined) return wide; const u = (now - t0) / GROW_MS; if (u >= 1) { wv.born.delete(k); return wide; } growing = true; return wide * u * u * (3 - 2 * u); };
  const kinds = { ...kagomeKinds(wit.length ? wit : null, lit), loose: wv.loose };
  let groups;
  if (print.kind === 'kagome' && wv.loose) {
    // (a surface of three features has no simple closed geodesic, and its closed geodesics cross themselves: no band
    // of the kagome weave can be drawn there, which never lets a band of one colour cross one of its own)
    groups = []; wv.picked = []; wv.pile = [];
    setKagomeState(kagomeStaticStatus(m, { ...W, lmin: 0 }), key, false);
  } else if (print.kind === 'kagome') {
    // (the kagome weave: one band of each colour, woven over and under by colour; weaving.js kagomeOf. Its bands are
    // wider than the Weave's, as there are fewer; on the flat pillow they lie half way between the rows of cone
    // points, where no three meet, and take the colours of their lines through them: the study's proposal 4)
    const draw = m.kind === 'E' ? linesOf(m, { ...W, opt: { ...W.opt, between: true } }, null, R) : null;
    groups = kagomeOf(W, lines, pts, wv.nF, wv.memo, { ...kinds, draw, width: () => k0, born: wv.born.size ? (c) => grow(c.key) / (wide || 1) : null, rate: rateOf(m, W) });
    wv.picked = groups.picked;
    wv.pile = groups.filter((g) => !g.on).map((g) => ({ color: g.color, over: g.over.map((j) => groups[j].color) }));
    setKagomeState(kagomeStatus(m, W, groups), key, false);
  } else {
    groups = groupsOf(W, lines, bandOf, pts, wv.nF, wv.memo, { ...kinds, grow: wv.born.size || wide < 1 ? grow : null });
    wv.picked = null; wv.pile = null;
  }
  if (growing) { dirty2 = true; request(); }
  times.bands = lines.length;
  wv.last = { lines, pts, wit };                                           // (for the checks: fn.weaveParts)
  return groups;
}
/**
 * The chainmail: a rim for every feature, by its place in the list of features (pattern.js, rims): round a cone
 * point a ring, beside a handle's waist, a mirror or a crown's neck a band. Its points are counted from where the
 * feature's comma stands (which no slider jerks and no Cut moves), so that a Cut leaves it as it is.
 */
function rimsMapToCollar(got, targetFeats = feats) {
  return targetFeats.map((x) => {
    const r = got[x.key];
    if (!r) return null;
    const pts = r.pts;
    pts.open = r.open; pts.reach = r.reach; pts.h = r.h; pts.i0 = r.i0;
    pts.prev = r.prev; pts.next = r.next; pts.room = r.room; pts.fine = true;
    if (r.open || r.reach > 1e-6) pts.rib = ribOf(r.room);
    return pts;
  });
}
const workerCollarCache = { key: '', fast: false, collar: null };
let geoWorkerSeq = 0;
geoWorker.setOnResult((res) => {
  if (!res || !res.ok || !res.rims || !m || m.kind !== 'H') return;
  const curKey = (fluidy() && !fluid.hasDomain() ? 'chain' : print.kind) + '|' + encode(m);
  if (res.key !== curKey) return;
  const converted = rimsMapToCollar(res.rims, feats);
  workerCollarCache.key = res.key;
  workerCollarCache.fast = !!res.fast;
  workerCollarCache.collar = converted;
  if (collarFor === curKey && collarFast && !res.fast) {
    collar = converted;
    collarFor = curKey;
    collarFast = false;
    if (shown2()) { dirty2 = true; request(); }
  }
});
function chainOf(opts = {}) {
  if (m.kind === 'B') return [];
  const kind = fluidy() ? 'chain' : print.kind;
  if (m.kind === 'S') {
    if (kind !== 'chain') return printOf(m, print.theta, kind);
    return collars(m, undefined, null, opts);
  }
  if (m.kind === 'E') { if (kind !== 'chain') return printOf(m, print.theta, kind); const got = collars(m, undefined, print.theta, opts); for (const p of got) if (p && p.room) { p.rib = ribOf(p.room); p.fine = true; } return got; }
  const starts = {};
  for (const x of feats) starts[x.key] = print.theta[x.i] || 0;
  // (another print of the same cells: a list of strands for every feature)
  if (kind !== 'chain') { const made = printOf(m, starts, kind); return feats.map((x) => made[x.key] || null); }
  const got = rims(m, starts, undefined, opts);
  // (a ribbon is no wider than the gap its rim has to its neighbours': pattern.js, ribOf. A rim that is a point, a
  // cone point on another feature's line, is a dot as wide as a ribbon ever is)
  return rimsMapToCollar(got, feats);
}
/**
 * How far out the list of what is printed goes. A rim stands off its feature, so a feature out of sight still
 * reaches into the picture: with the chainmail the list goes that much farther (less one, where a ribbon is a pixel
 * wide), or pieces of rim near the edge would come and go as the picture moves.
 */
function sceneRadius() {
  if (m.kind === 'E') return Math.min(20 / (disc.cellScale || 1), disc.radius());
  let reach = 0;
  if (strandy() && collar && m.kind === 'H') for (const p of collar) if (p && p.reach > reach) reach = p.reach;
  // On Disc/Klein with WebGL2 chainGL, include a slight outer pad so the smooth boundary fade band sits
  // right at the rim and outer Voronoi collars never pop in or out under Twist/Length sliders.
  // Use static capability (hasChainGL) + print kind rather than transient isActive() so sceneRadius
  // never toggles ±0.35 between rest and motion on 2D-rest prints (Kagome/Weave/Pebbles/Commas).
  const glPad = print.kind === 'chain' && disc.hasChainGL() && chartKind !== 'uhp' ? 0.35 : 0;
  return Math.min(7.4, disc.radius() + Math.max(glPad, reach - 0.65));
}
const DRS_REST_MS = 120;
const protoStats = {
  name: 'incremental+motion-lod',
  minScale: 1,
  avgScale: 1,
  avgCones: 0,
  blurPasses: 0,
  _scaleSum: 0,
  _coneSum: 0,
  _frames: 0,
  get culledTrailing() { return sceneStats.culledTrailing || 0; },
  set culledTrailing(v) { sceneStats.culledTrailing = v; },
  get frames() { return sceneStats.frames; },
  get reusedTiles() { return sceneStats.reusedTiles; },
  get addedTiles() { return sceneStats.addedTiles; },
  get evictedTiles() { return sceneStats.evictedTiles; },
  get fullRebuilds() { return sceneStats.fullRebuilds; },
  get aheadSwaps() { return sceneStats.aheadSwaps; },
  get lastRebuildWhy() { return sceneStats.lastRebuildWhy; },
  get reuseRatio() { return sceneStats.reuseRatio; },
  reset() {
    this.minScale = 1;
    this.avgScale = 1;
    this.avgCones = 0;
    this.blurPasses = 0;
    this._scaleSum = 0;
    this._coneSum = 0;
    this._frames = 0;
    sceneStats.culledTrailing = 0;
    sceneStats.reset();
  },
};
const lodGov = {
  jsEma: 0,
  velEma: 0,
  ux: 1,
  uy: 0,
  hasDir: false,
  drsTier: 0,
  lod: 0,
  lastMotionAt: 0,
  timer: 0,
};
let markUnitsFor = '', markUnitsCached = null;
let govRestTimer = 0;
function scheduleGovRest() {
  clearTimeout(govRestTimer);
  govRestTimer = setTimeout(() => {
    govRestTimer = 0;
    if (!m || phases.length > 0 || !!glide || !!playCtrl.getPlay() || disc.moving() || disc.holding()) return;
    governor.noteRest(performance.now());
  }, 680);
}
function scheduleDrsSnap() {
  clearTimeout(lodGov.timer);
  lodGov.timer = setTimeout(() => {
    lodGov.timer = 0;
    const needRedraw = lodGov.drsTier > 0 || lodGov.lod > 0;
    if (needRedraw || lodGov.velEma > 0 || lodGov.jsEma > 0) {
      lodGov.drsTier = 0;
      lodGov.lod = 0;
      lodGov.velEma = 0;
      lodGov.jsEma = 0;
      if (needRedraw) {
        dirty2 = true;
        request();
      }
    }
  }, DRS_REST_MS);
}
function fluidHasStructuralOverlay() {
  if (!m || m.kind === 'B') return true;
  if (m.kind === 'H') {
    if (m.st.elementary || (m.st.F || 0) > 0 || (m.st.halfFunnels || 0) > 0) return true;
    if (cutsOf(m).some((c) => c.arc !== undefined)) return true;
    return false;
  }
  if (m.kind === 'E') return !!(m.euclid && m.st && (m.st.frieze || m.st.rosette));
  return false;
}
function isFluidBare() {
  return !!(
    flag('fluid.skipBareScene') &&
    fluidy() &&
    fluid &&
    fluid.hasDomain() &&
    fluid.isActive() &&
    m &&
    m.kind !== 'B' &&
    !marksOn() &&
    !decomposing &&
    sel.length === 0 &&
    active === null &&
    !pv &&
    !probe &&
    !disc.fading() &&
    !fluidHasStructuralOverlay()
  );
}
function buildSceneForCurrent(preRaw = null, sliding = false, moving = false, allowOnlyLines = false) {
  ensureGeoFresh();
  if (!m || m.kind === 'B') {
    sc = { kind: 'B', cones: [], lines: [] };
    scStale = false; scOnlyLines = false; scMoves = moves; scKey = m ? encode(m) : '';
    return { raw: sc, frames: [], euclidCommas: null, onlyLines: false };
  }
  if (m.kind === 'S') {
    sc = scene(m, 2);
    scStale = false; scOnlyLines = false; scMoves = moves; scKey = encode(m);
    return { raw: sc, frames: [], euclidCommas: null, onlyLines: false };
  }
  const nF = feats.length;
  const isMD = m.kind === 'H' && !!m.st.mirrorDouble;
  const extraCorners = m.kind === 'H' && !isMD ? m.st.corners || [] : [];
  const ID = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  let rBase = sceneRadius();
  if (both() && mainTab === 'surface') rBase = Math.min(rBase, 3.6);
  const fluidOn = fluidy() && fluid.hasDomain();
  const slimFluid = !!(
    !inLodStill &&
    flag('fluid.skipBareScene') &&
    fluidOn &&
    !marksOn() &&
    !sel.length &&
    active === null &&
    !pv &&
    !(m.kind === 'H' && (m.st.elementary || (m.st.F || 0) > 0 || (m.st.halfFunnels || 0) > 0)) &&
    !(m.kind === 'E' && m.euclid && m.st && (m.st.frieze || m.st.rosette))
  );
  const onlyLines = !!(allowOnlyLines && slimFluid && !preRaw);
  if (slimFluid) {
    const hasArcs = m.kind === 'H' && cutsOf(m).some((c) => c.arc !== undefined);
    rBase = Math.min(rBase, hasArcs ? 3.8 : 3.4);
  } else if (sliding && (!disc.chainGL() || lodGov.jsEma >= 6 || (governor && governor.tier >= 2))) {
    // Only trim scene radius during slider drag on slow/low-tier/2D paths so fast WebGL2 Voronoi/chainmail
    // never drops outer rings when grabbing a Twist or Length slider.
    rBase = Math.min(rBase, 5.0);
  }
  const useDirCull = m.kind === 'H' && !m.st.elementary && !preRaw && !paneOn && lodGov.jsEma > 4.5 && lodGov.lod >= 0.25 && lodGov.hasDir;
  let dirCull = null;
  if (useDirCull) {
    const jsLod = lodGov.jsEma > 3.5 ? Math.min(1, (lodGov.jsEma - 3.5) / 5.0) : 0;
    const rFront = rBase;
    const rBack = Math.max(Math.min(rBase, 4.4), rBase - 0.55 * jsLod);
    dirCull = { ux: lodGov.ux, uy: lodGov.uy, rFront, rBack, zFront: Math.cosh(rFront), zBack: Math.cosh(rBack), stats: protoStats };
  }
  let uhpCull = null;
  if (m.kind === 'H' && !preRaw && !paneOn && chartKind === 'uhp' && !inLodStill) {
    const box = disc.rect();
    if (box && box.width > 0 && box.height > 0) {
      const G = chartGeom('uhp', box.width, box.height, uhpAngle, patZoom);
      let maxReach = 0;
      if (strandy() && collar) for (let i = 0; i < collar.length; i++) if (collar[i] && collar[i].reach > maxReach) maxReach = collar[i].reach;
      const marksOnly = fluidy() && !strandy();
      const reach = maxReach > 0 ? maxReach : marksOnly ? 0.12 : 1.6;
      const er = Math.exp(reach + (marksOnly ? 0.15 : 0.6));
      uhpCull = {
        cosA: G.cosA,
        sinA: G.sinA,
        maxDen: Math.max(10, (G.S * er) / (marksOnly ? 8.0 : (moving ? 2.5 : 1.0))),
        uMax: G.W / (2 * G.S) + er * 0.65 + 1.5,
        ...(marksOnly ? { marksOnly: true } : null),
      };
    }
  }
  if (onlyLines && !fluidHasStructuralOverlay()) {
    const emptyRaw = { kind: m.kind, cones: [], lines: [], segs: [], glides: [], ideal: [], funnels: [], rims: [], rungs: [] };
    sc = emptyRaw;
    scOnlyLines = true;
    scStale = true;
    scMoves = moves;
    scKey = encode(m);
    return { raw: emptyRaw, frames: [], euclidCommas: null, onlyLines: true };
  }
  const skipSegs = !marksOn();
  const boxSc = !preRaw && !paneOn && !inLodStill && !uhpCull && m.kind === 'H' ? disc.rect() : null;
  const RpxSc = disc.Rpx ? disc.Rpx() : (boxSc ? 0.5 * Math.min(boxSc.width, boxSc.height) : 0);
  const scaleCull = (m.kind === 'H' && !uhpCull && !preRaw && !paneOn && !inLodStill && RpxSc > 0)
    ? { Rpx: RpxSc, kMin: moving ? 0.65 : 0.25, segKMin: moving ? 0.85 : 0.35 }
    : null;
  const sceneOpts = dirCull || uhpCull || scaleCull || onlyLines || skipSegs
    ? { ...(dirCull ? { dirCull } : null), ...(uhpCull ? { uhpCull } : null), ...(scaleCull ? { scaleCull } : null), ...(onlyLines ? { onlyLines: true } : null), ...(skipSegs ? { skipSegs: true } : null) }
    : null;
  if (m.kind === 'E') {
    const ec = activeEuclidChart();
    if (isFrieze(m) && ec === 'ring') rBase = Math.max(rBase, 9);
    else if (isRosette(m) && ec === 'logpolar') rBase = Math.max(rBase, 3.6);
  }
  const raw = preRaw || scene(m, rBase, sceneOpts);
  let frames = [], euclidCommas = null;
  if (onlyLines) {
    sc = {
      ...raw,
      cones: [],
      funnels: [],
      rims: [],
      ideal: [],
    };
    scOnlyLines = true;
    scStale = true;
    scMoves = moves;
    scKey = encode(m);
    return { raw, frames, euclidCommas, onlyLines: true };
  }
  if (m.kind === 'E' && m.euclid) {
    euclidCommas = commasEuclid(m.st, styleOf());
    frames = euclidCommas.frames;
    // Extended Euclidean scene ALREADY merges corners & o's center into raw.cones and keeps band rims in raw.rims!
    sc = raw;
  } else {
    frames = framesOf(m, figureTheta());
    const edgeFeat = (e) => (e.s !== undefined ? featAt.get('c' + e.c + (e.s ? '+' : '-')) : null) || featAt.get('c' + e.c);
    const funnelFeat = (l, idx) => (l.s !== undefined ? featAt.get('c' + l.c + (l.s ? '+' : '-')) : null)
      || (m.kind === 'H' && m.st.elementary === 'ff' ? featAt.get(idx === 0 ? 'c1-' : 'c1+') : featAt.get('c' + l.c));
    const rawFunnels = raw.funnels;
    const funnelsOut = [];
    if (rawFunnels && rawFunnels.length) {
      for (let idx = 0; idx < rawFunnels.length; idx++) {
        const l = rawFunnels[idx], x = funnelFeat(l, idx);
        if (x) funnelsOut.push({ c: l.c, n: l.n, f: x.i });
      }
    }
    const rawEdges = raw.edges;
    const rimsOut = [];
    if (rawEdges && rawEdges.length) {
      for (let i = 0; i < rawEdges.length; i++) {
        const e = rawEdges[i], x = edgeFeat(e);
        if (x) rimsOut.push({ f: x.i, T: e.F, p: e.p });
      }
    }
    const rawRows = raw.rows, rawCusps = raw.cusps, rawCorners = raw.corners;
    const hasExtraCones = (rawRows && rawRows.length) || (rawCusps && rawCusps.length) || (rawCorners && rawCorners.length);
    let conesOut = raw.cones;
    if (hasExtraCones) {
      conesOut = raw.cones.slice();
      if (rawRows && rawRows.length) {
        for (let i = 0; i < rawRows.length; i++) {
          const r = rawRows[i], x = featAt.get(keyOf(r)) || featAt.get('c' + r.c);
          if (!x) continue;
          const T = r.F, C = frames[x.i] || ID;
          const c2 = C[2], c5 = C[5], c8 = C[8];
          conesOut.push({
            f: x.i,
            T,
            p: [
              T[0] * c2 + T[1] * c5 + T[2] * c8,
              T[3] * c2 + T[4] * c5 + T[5] * c8,
              T[6] * c2 + T[7] * c5 + T[8] * c8,
            ],
            port: true,
          });
        }
      }
      if (rawCusps && rawCusps.length) {
        for (let i = 0; i < rawCusps.length; i++) {
          const r = rawCusps[i], T = r.F, C = frames[r.f] || ID;
          const c2 = C[2], c5 = C[5], c8 = C[8];
          conesOut.push({
            f: r.f,
            T,
            p: [
              T[0] * c2 + T[1] * c5 + T[2] * c8,
              T[3] * c2 + T[4] * c5 + T[5] * c8,
              T[6] * c2 + T[7] * c5 + T[8] * c8,
            ],
            port: true,
            cusp: true,
          });
        }
      }
      if (rawCorners && rawCorners.length) {
        for (let i = 0; i < rawCorners.length; i++) {
          const c = rawCorners[i], cf = isMD ? featAt.get('k' + c.k) : null;
          conesOut.push({ f: cf ? cf.i : nF + c.k, T: c.T, p: c.p, port: true, corner: !c.ideal });
        }
      }
    }
    const rawIdeal = raw.ideal || [];
    const rawTips = raw.tips;
    let idealOut = rawIdeal;
    if (rawTips && rawTips.length) {
      idealOut = rawIdeal.slice();
      for (let i = 0; i < rawTips.length; i++) {
        const c = rawTips[i], cf = isMD ? featAt.get('k' + c.k) : null;
        idealOut.push({ f: cf ? cf.i : nF + c.k, X: c.X, tip: true });
      }
    }
    sc = {
      ...raw,
      funnels: funnelsOut,
      rims: rimsOut,
      cones: conesOut,
      ideal: idealOut,
    };
  }
  if (figured(print.kind)) {
    ensureCommas();
    if (print.corner.length !== extraCorners.length) layCorners(extraCorners);
  }
  scOnlyLines = false;
  scStale = false;
  scMoves = moves;
  scKey = encode(m);
  return { raw, frames, euclidCommas, onlyLines: false, rBase };
}
function ensureScene() {
  if (!m) return null;
  if (!scStale && !scOnlyLines && sc && scMoves === moves && scKey === encode(m)) return sc;
  buildSceneForCurrent(null, false, false, false);
  return sc;
}
const EMPTY_SEL = { cones: new Set(), cuts: new Set() };
const EMPTY_COMMAS = { polys: [], frames: [], size: [], usesRims: [] };
function bareFluidRimKeyFor() {
  const box = disc.rect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const chartNow = activeChart();
  const noRim = !m || m.kind === 'B'
    || (m.kind === 'E' && chartNow !== 'proj' && chartNow !== 'riemann')
    || (m.kind === 'S' && chartNow !== 'globe');
  let zoomKey = patZoom.toFixed(4);
  if (noRim) {
    zoomKey = 'norim';
  } else if ((m.kind === 'H' && (chartNow === 'disc' || chartNow === 'klein')) || (m.kind === 'S' && chartNow === 'globe')) {
    const rpx = typeof disc.Rpx === 'function' ? disc.Rpx() : 0;
    const cornerR = Math.hypot(box.width * 0.5, box.height * 0.5) + 2;
    if (rpx > cornerR) zoomKey = 'offscreen';
  }
  return `${m.kind}|${chartNow}|${uhpAngle}|${zoomKey}|${isDark() ? 1 : 0}|${Math.round(box.width)}|${Math.round(box.height)}|${dpr}`;
}
function draw2BareFluid() {
  ensureGeoFresh();
  disc.kind = m.kind;
  const subE = m.kind === 'E' ? (euclidSubtype(m) || 'wallpaper') : null;
  if (subE && disc.setEuclidSubtype) disc.setEuclidSubtype(subE);
  disc.setChart(activeChart(), uhpAngle);
  lastDrawnDark = isDark();
  if (m.kind === 'S') disc.setPeircePan(m.st.peircePan);
  if (m.kind === 'E') {
    if (disc.setRiemannView) disc.setRiemannView(riemannView);
    if (disc.setLpPanY) disc.setLpPanY(lpPanY);
  }
  if (sub2El) {
    const nextSub2 = m.kind === 'S' ? SPHERE_CHART_NAMES[sphereChart] : m.kind === 'H' ? CHART_NAMES[chartKind] : euclidChartName(activeEuclidChart(), subE || 'wallpaper');
    if (sub2Text !== nextSub2) { sub2Text = nextSub2; sub2El.textContent = nextSub2; }
  }
  const rimKey = bareFluidRimKeyFor();
  times.collars = 0;
  times.scene = 0;
  times.weave = 0;
  scStale = true;
  if (bareFluidRimKey === rimKey) {
    times.paint = 0;
    return;
  }
  const t2 = performance.now();
  const emptySc = { kind: m.kind, cones: [], lines: [], segs: [], glides: [], ideal: [], funnels: [], rims: [], rungs: [] };
  perf.startSpan(spanDiscDraw);
  try {
    if (m.kind === 'S') {
      disc.draw({
        kind: 'S', sphereChart, peircePan: m.st.peircePan, scene: emptySc, sphereView: m.st.view, sphereCommas: null, sphereWeave: null,
        woven: false, collar: [], colors: feats.map((x) => x.color),
        orders: feats.map(() => 0), sel: EMPTY_SEL,
        names: feats.map(() => null), dark: isDark(), fluid: true, marks: false, zoom: patZoom,
      });
    } else {
      disc.draw({
        kind: m.kind, chart: activeChart(), uhpAngle,
        euclidSubtype: subE, riemannView, lpPanY, cellScale: disc.cellScale,
        scene: emptySc, weave: null, woven: false,
        collar: [], levelGap: 0, commas: EMPTY_COMMAS,
        colors: [], orders: [], markUnit: null, sel: EMPTY_SEL,
        mark: null, preview: null, names: [], rest: true, dark: isDark(), over: false,
        cutInk: cutInkCached, motion: null, lod: 0, drsTier: 0, fluid: true,
        fluidOverlaySkip: false, marks: false, zoom: patZoom,
      });
    }
  } finally {
    perf.endSpan(spanDiscDraw, finishChainGl);
  }
  bareFluidRimKey = rimKey;
  times.paint = performance.now() - t2;
}
function draw2(preRaw = null, motion = null, allowOnlyLines = false) {
  bareFluidRimKey = '';
  scStale = false;
  ensureGeoFresh();
  const fluidOn = fluidy() && fluid.hasDomain();
  const effectiveStrands = strandy() || (fluidy() && !fluidOn);
  const encKey = encode(m), key = (fluidy() && !fluidOn ? 'chain' : print.kind) + '|' + encKey, t0 = performance.now();
  const sliding = !inLodStill && t0 < slideUntil;
  const fastCollar = effectiveStrands && sliding;
  if (m.kind === 'B') {
    if (sub2El && sub2Text !== 'bad orbifold') { sub2Text = 'bad orbifold'; sub2El.textContent = sub2Text; }
    disc.kind = 'B';
    sc = { kind: 'B', cones: [], lines: [] };
    perf.startSpan(spanDiscDraw);
    try {
      disc.draw({ kind: 'B', bad: badDiagram(m.st), scene: sc, collar: [], colors: feats.map((x) => x.color), names: [], dark: isDark(), zoom: patZoom });
    } finally {
      perf.endSpan(spanDiscDraw, finishChainGl);
    }
    return;
  }
  const builtCollars = effectiveStrands && (key !== collarFor || collarFast !== fastCollar);
  if (builtCollars) {
    perf.startSpan(spanCollars);
    try {
      if (!fastCollar && workerCollarCache.key === key && !workerCollarCache.fast && workerCollarCache.collar) {
        collar = workerCollarCache.collar;
        collarFor = key;
        collarFast = false;
        times.collars = performance.now() - t0;
      } else {
        collar = chainOf(fastCollar ? { fast: true } : {});
        collarFor = key;
        collarFast = fastCollar;
        times.collars = performance.now() - t0;
        if (fastCollar && m.kind === 'H' && (fluidy() ? 'chain' : print.kind) === 'chain' && flag('slider.worker')) {
          const starts = {};
          for (const x of feats) starts[x.key] = print.theta[x.i] || 0;
          geoWorker.warmUp();
          geoWorker.submit({ key, m: serializeModel(m), starts, wantRims: true, wantDomain: false, seq: ++geoWorkerSeq });
        }
      }
    } finally {
      perf.endSpan(spanCollars, NOOP_GPU);
    }
  } else times.collars = 0;
  if (!effectiveStrands) collarFast = false;
  disc.kind = m.kind;
  const subE = m.kind === 'E' ? (euclidSubtype(m) || 'wallpaper') : null;
  if (subE && disc.setEuclidSubtype) disc.setEuclidSubtype(subE);
  disc.setChart(activeChart(), uhpAngle);
  lastDrawnDark = isDark();
  if (m.kind === 'E') {
    if (disc.setRiemannView) disc.setRiemannView(riemannView);
    if (disc.setLpPanY) disc.setLpPanY(lpPanY);
  }
  if (m.kind === 'S') {
    disc.setPeircePan(m.st.peircePan);
    if (sub2El) {
      const nextSub2 = SPHERE_CHART_NAMES[sphereChart];
      if (sub2Text !== nextSub2) { sub2Text = nextSub2; sub2El.textContent = nextSub2; }
    }
    // Cache canonical model-space S^2 scene, commas, and weave per orbifold key (zero per-frame rebuild while spinning!)
    const sKey = m.st.key || encode(m);
    if (!sphereCanonCache || sphereCanonCache.key !== sKey) {
      sphereCanonCache = {
        key: sKey,
        canonScene: sceneSphere({ ...m.st, view: I3.slice() }),
        commas: null,
        weave: null,
      };
    }
    const useSphereGL = !fluidOn && disc.chainGL() && flag('sphere.gl');
    const skipViewScene = (useSphereGL || (fluidOn && !marksOn() && !decomposing)) && !!(motion || disc.moving() || glide || playCtrl.getPlay());
    const t1 = performance.now();
    if (skipViewScene) {
      scStale = true;
      times.scene = 0;
    } else {
      const vS = m.st.view;
      const hitViewSc = !!(
        sphereViewSceneCache &&
        sphereViewSceneCache.key === sKey &&
        vS && sphereViewSceneCache.view &&
        vS[0] === sphereViewSceneCache.view[0] && vS[1] === sphereViewSceneCache.view[1] && vS[2] === sphereViewSceneCache.view[2] &&
        vS[3] === sphereViewSceneCache.view[3] && vS[4] === sphereViewSceneCache.view[4] && vS[5] === sphereViewSceneCache.view[5] &&
        vS[6] === sphereViewSceneCache.view[6] && vS[7] === sphereViewSceneCache.view[7] && vS[8] === sphereViewSceneCache.view[8]
      );
      if (hitViewSc) {
        sc = sphereViewSceneCache.sc;
        times.scene = 0; times.cones = sc.cones.length;
        perf.setCount('cones', sc.cones.length);
      } else {
        perf.startSpan(spanScene);
        try {
          sc = scene(m, 2);
          sphereViewSceneCache = { key: sKey, view: vS ? vS.slice() : null, sc };
          times.scene = performance.now() - t1; times.cones = sc.cones.length;
          perf.setCount('cones', sc.cones.length);
        } finally {
          perf.endSpan(spanScene, NOOP_GPU);
        }
      }
    }
    const t2 = performance.now();
    const cones = new Set(sel.filter(isFeat).map((e) => featAt.get(keyOf(e)).i));
    let sphereCommas = null;
    if (figured(print.kind) && !fluidOn) {
      if (!sphereCanonCache.commas || sphereCanonCache.commasStyle !== styleOf()) { sphereCanonCache.commas = commasSphere(m.st, styleOf()); sphereCanonCache.commasStyle = styleOf(); }
      sphereCommas = sphereCanonCache.commas;
    }
    let sphereWeave = null;
    if (woven() && !fluidOn) {
      if (!sphereCanonCache.weave) {
        perf.startSpan(spanWeave);
        try {
          sphereCanonCache.weave = weave(m);
        } finally {
          perf.endSpan(spanWeave, NOOP_GPU);
        }
      }
      sphereWeave = sphereCanonCache.weave;
    }
    if (sphereWeave) {
      wv.W = sphereWeave; wv.at = encKey; times.bands = (sphereWeave.bands || []).length;
      perf.setCount('bands', times.bands);
      if (print.kind === 'kagome') {
        const byCol = new Map();
        for (const b of sphereWeave.bands || []) {
          let g = byCol.get(b.color);
          if (!g) byCol.set(b.color, (g = { color: b.color, classes: [] }));
          g.classes.push({ key: 'S:' + b.index, k: b.index, len: 2 * Math.PI, drawn: 1, fade: 1 });
        }
        wv.picked = [...byCol.values()];
        const cols = wv.picked.map((g) => g.color);
        wv.pile = cols.map((c, i) => ({ color: c, over: cols.filter((_, j) => j !== i && (cols.length === 3 ? (i + 1) % 3 === j : j > i)) }));
      } else {
        wv.picked = null; wv.pile = null;
      }
    } else {
      wv.W = null; wv.picked = null; wv.pile = null;
    }
    perf.startSpan(spanDiscDraw);
    try {
      disc.draw({
        kind: 'S', sphereChart, peircePan: m.st.peircePan, scene: skipViewScene ? null : sc, sphereCanonScene: sphereCanonCache.canonScene,
        sphereView: m.st.view, sphereCommas, sphereWeave,
        woven: print.kind === 'kagome',
        collar: effectiveStrands ? collar : [],
        ribbon: ribOf(m),
        colors: feats.map((x) => x.color),
        orders: feats.map((x) => ((x.kind === 'cone' || x.kind === 'corner') && Number.isFinite(x.order) ? x.order : 0)),
        sel: { cones, cuts: new Set() },
        names: feats.map((x) => (!decomposing ? null : x.name)),
        dark: isDark(), motion,
        fluid: fluidOn, marks: marksOn(), zoom: patZoom,
      });
    } finally {
      perf.endSpan(spanDiscDraw, finishChainGl);
    }
    times.paint = performance.now() - t2;
    return;
  }
  const t1 = performance.now();
  let raw, frames, euclidCommas = null, onlyLinesUsed = false, sceneR = 0;
  const nF = feats.length;
  const isMD = m.kind === 'H' && !!m.st.mirrorDouble;
  const extraCorners = m.kind === 'H' && !isMD ? m.st.corners || [] : [];
  const crownOf = (k) => feats.find((x) => x.kind === 'crown' && x.corners.includes(k));
  const ID = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const movingOverlay = !!(motion || disc.moving() || disc.holding() || glide || playCtrl.getPlay() || frameZoomChanged);
  const rest = !disc.moving() && !disc.holding() && !glide && !playCtrl.getPlay() && !pendingSlide && t1 - movedAt >= NAME_REST;
  const box2 = disc.rect();
  const dpr2 = Math.min(2, window.devicePixelRatio || 1);
  const chartNow = activeChart();
  const anchorKey = `${encKey}|${print.kind}|${chartNow}|${isDark() ? 1 : 0}|${marksOn() ? 1 : 0}|${Math.round(box2.width)}|${Math.round(box2.height)}|${dpr2}`;
  const isWallpaper = m.kind === 'E' && !isFrieze(m) && !isRosette(m);
  const domProbeOpts = (
    flag('domain.gl') &&
    disc.canUseDomainGL &&
    !inLodStill &&
    !fluidOn &&
    !paneOn &&
    !woven() &&
    !decomposing &&
    !sel.length &&
    active === null &&
    !pv &&
    !probe &&
    !sliding &&
    !pendingSlide &&
    !disc.fading() &&
    (m.kind === 'H' || (isWallpaper && !(activeEuclidChart() === 'plane' && patZoom < 0.6)))
  ) ? {
    kind: m.kind,
    chart: chartNow,
    model: m,
    domain: fluid.domain ? fluid.domain() : null,
    marks: marksOn(),
    fluid: fluidOn,
    over: paneOn,
    sel: { cones: new Set(), cuts: new Set() },
    preview: null,
    names: null,
    collar: effectiveStrands ? collar : [],
    ...(m.kind === 'E' ? { riemannView, lpPanY, cellScale: disc.cellScale, euclidSubtype: 'wallpaper' } : null),
  } : null;
  const domainGLSupported = !!(domProbeOpts && disc.canUseDomainGL(domProbeOpts));
  const useDomainGLNow = domainGLSupported && (!rest || movingOverlay || (m.kind === 'E' && activeEuclidChart() !== 'plane'));
  if (
    !useDomainGLNow &&
    flag('motion.reproject') &&
    m.kind === 'H' &&
    (chartKind === 'disc' || chartKind === 'klein') &&
    !fluidOn &&
    !paneOn &&
    !decomposing &&
    !sel.length &&
    active === null &&
    !pv &&
    !probe &&
    !rest &&
    !sliding &&
    !pendingSlide &&
    !inLodStill &&
    !disc.fading() &&
    !builtCollars &&
    sharpAnchor &&
    sharpAnchor.key === anchorKey &&
    sharpAnchor.geo === m.geo &&
    sharpAnchor.moves === moves &&
    sharpAnchor.fullDisc &&
    disc.canReprojectGL && disc.canReprojectGL()
  ) {
    const acc = sharpAnchor.accH;
    const dCum = 2 * Math.asinh(Math.hypot(acc[2], acc[3]));
    const zRatio = patZoom / Math.max(1e-6, sharpAnchor.zoom);
    const travelPx = motion && motion.open > 0 ? psuMaxTravel(motion.X, motion.open) * disc.Rpx() : 0;
    const pureRot = dCum <= 0.08 && Math.abs(zRatio - 1) < 1e-4 && !!motion && travelPx >= 0.35;
    const fastDragAlt = !!motion && travelPx >= 1.5 && patZoom <= 1.05 && Math.abs(zRatio - 1) < 1e-4 && dCum <= 0.35 && sharpAnchor.reused < 2;
    const zoomAlt = fstate.zoomChanged && patZoom <= 1.15 && zRatio >= 0.85 && zRatio <= 1.18 && dCum <= 0.22 && sharpAnchor.reused < 1;
    if (pureRot || fastDragAlt || zoomAlt) {
      const reprojPsu = psuInv(acc);
      let ok = false;
      perf.startSpan(spanDiscDraw);
      try {
        ok = disc.reprojectGL({
          chart: chartKind,
          uhpAngle,
          dark: isDark(),
          motion: pureRot || fastDragAlt ? motion : null,
          zoom: patZoom,
          reprojPsu,
        });
      } finally {
        perf.endSpan(spanDiscDraw, finishChainGl);
      }
      if (ok) {
        sharpAnchor.reused++;
        scStale = true;
        lastFrameReproj = true;
        times.scene = 0;
        times.weave = 0;
        times.paint = performance.now() - t1;
        perf.addCount('reprojFrames', 1);
        const liR = disc.lodInfo ? disc.lodInfo() : { blurPasses: 0, drsScale: 1, patScale: 1 };
        protoStats.blurPasses += liR.blurPasses || 0;
        if (liR.blurPasses) perf.addCount('blurPasses', liR.blurPasses);
        clearTimeout(restTimer); restTimer = 0;
        restTimer = setTimeout(() => { restTimer = 0; dirty2 = true; request(); }, Math.max(16, NAME_REST - (performance.now() - movedAt)) + 8);
        return;
      }
    }
  }
  lastFrameReproj = false;
  const useOnlyLines = !!(
    allowOnlyLines &&
    !inLodStill &&
    fluidOn &&
    !marksOn() &&
    !sel.length &&
    active === null &&
    !pv &&
    !probe &&
    !disc.fading() &&
    !rest &&
    (!decomposing || tagsSeeded)
  );
  let skippedSceneForDomain = false;
  if (useDomainGLNow) {
    skippedSceneForDomain = true;
    sc = { kind: m.kind, cones: [], lines: [], segs: [], glides: [], ideal: [], funnels: [], rims: [], rungs: [] };
    raw = sc;
    frames = [];
    euclidCommas = (m.kind === 'E' && m.euclid && figured(print.kind)) ? commasEuclid(m.st, styleOf()) : null;
    onlyLinesUsed = false;
    sceneR = 0;
    scStale = true;
    times.scene = 0;
    times.cones = 0;
  } else {
    perf.startSpan(spanScene);
    try {
      const built = buildSceneForCurrent(preRaw, sliding, movingOverlay, useOnlyLines);
      raw = built.raw;
      frames = built.frames;
      euclidCommas = built.euclidCommas;
      onlyLinesUsed = !!built.onlyLines;
      sceneR = built.rBase || 0;
      times.scene = performance.now() - t1; times.cones = sc.cones.length;
      perf.setCount('cones', sc.cones.length);
    } finally {
      perf.endSpan(spanScene, NOOP_GPU);
    }
  }
  if (probe) { const pr = probe; probe = null; if (shown2()) hint(pr.id, movedInSight(pr.before, sc.cones)); }
  const t2 = performance.now();
  if (sub2El) {
    const nextSub2 = m.kind === 'H' ? CHART_NAMES[chartKind] : euclidChartName(activeEuclidChart(), subE || 'wallpaper');
    if (sub2Text !== nextSub2) { sub2Text = nextSub2; sub2El.textContent = nextSub2; }
  }
  const cones = new Set(sel.filter(isFeat).map((e) => featAt.get(keyOf(e)).i)), cuts = new Set(sel.filter((e) => !isFeat(e)).map((e) => e.c));
  for (const c of cuts) for (const f of carvedSide(c)) cones.add(f);
  for (const x of feats) if (x.kind === 'crown' && cones.has(x.i)) for (const k of x.corners) cones.add(nF + k);      // (a chosen crown lights its corners)
  // (with the chainmail the cone points have collars; an end of a handle keeps its comma in either print)
  // (the chainmail has no commas at all: his note of Mon 30 Nov 2026, "For the chainmail, I don't need the commas")
  const weaving = woven(), bare = effectiveStrands || weaving || fluidOn;
  let commasArg;
  if (onlyLinesUsed) {
    commasArg = EMPTY_COMMAS;
  } else if (euclidCommas) {
    commasArg = {
      polys: bare ? euclidCommas.polys.map(() => null) : euclidCommas.polys,
      frames: euclidCommas.frames,
      size: euclidCommas.size,
      usesRims: euclidCommas.usesRims,
      under: bare || !isMotif(print.kind) ? null : euclidCommas.under,
    };
  } else {
    if (!bare) ensureCommas();
    const polysSrc = bare ? null : print.polys;
    const polys = (polysSrc ? polysSrc : feats.map(() => null)).map((pp, i) => (feats[i] && feats[i].kind === 'crown' ? null : pp)).concat(bare ? extraCorners.map(() => null) : print.corner);
    commasArg = {
      polys,
      frames: frames.concat(extraCorners.map(() => ID)),
      size: print.size.concat(extraCorners.map((_, k) => print.cornerSize[k] ?? CORNER_SIZE)),
      usesRims: usesRimsFor(m).concat(extraCorners.map(() => false)),
      // (a print of motifs.js: each figure's dark edge, painted under it)
      under: bare || !print.under ? null : print.under.map((pp, i) => (feats[i] && feats[i].kind === 'crown' ? null : pp)).concat(print.cornerUnder || extraCorners.map(() => null)),
    };
  }
  // (the weave: the band of a cut that is chosen, or whose card is pointed at, is lit; and a chosen feature, which
  // has neither a collar nor a comma there, is drawn large as the cone points on a cut's carved side are)
  let wovenGroups = null;
  if (weaving) {
    const t3 = performance.now(), lit = new Set([...cuts].map(String));
    if (active !== null) lit.add(String(active));
    perf.startSpan(spanWeave);
    try {
      wovenGroups = weaveOf(raw, lit);
      times.weave = performance.now() - t3;
      perf.setCount('bands', times.bands);
    } finally {
      perf.endSpan(spanWeave, NOOP_GPU);
    }
  } else times.weave = 0;
  const marked = active !== null ? new Set(carvedSide(active)) : null, mark = weaving && cones.size ? new Set([...cones, ...(marked || [])]) : marked;
  const needMarkUnits = !onlyLinesUsed && (marksOn() || cones.size > 0 || active !== null);
  if (needMarkUnits && !skippedSceneForDomain && (encKey !== markUnitsFor || !markUnitsCached)) {
    markUnitsCached = markUnits(sc.cones, nF + extraCorners.length, m.kind === 'H');
    markUnitsFor = encKey;
  }
  const thetaNow = figureTheta();
  const fluidDomainNow = fluid.domain ? fluid.domain() : null;
  const captureSharp = !!(
    flag('motion.reproject') &&
    fstate.zoomChanged &&
    m.kind === 'H' &&
    (chartKind === 'disc' || chartKind === 'klein') &&
    !fluidOn &&
    !paneOn &&
    !decomposing &&
    !sel.length &&
    active === null &&
    !pv &&
    patZoom <= 1.05
  );
  const drawOptsBase = {
    kind: m.kind, chart: chartNow, uhpAngle, scene: sc, weave: wovenGroups, woven: print.kind === 'kagome',
    ...(m.kind === 'E' ? { euclidSubtype: subE || 'wallpaper', riemannView, lpPanY, cellScale: disc.cellScale } : null),
    collar: effectiveStrands ? collar : [],
    levelGap: print.kind === 'ripples' ? rippleStep(m) : 0,
    commas: commasArg,
    colors: feats.map((x) => x.color).concat(extraCorners.map((_, k) => (crownOf(k) || { color: '#555' }).color)),
    orders: feats.map((x) => ((x.kind === 'cone' || x.kind === 'corner') && Number.isFinite(x.order) ? x.order : 0)).concat(extraCorners.map((p) => (Number.isFinite(p) ? p : 0))),
    markUnit: needMarkUnits ? markUnitsCached : null, sel: { cones, cuts }, mark,
    preview: sel.length === 2 ? pv : null,
    names: feats.map((x) => (!decomposing || x.kind === 'crown' ? null : x.name)).concat(extraCorners.map(() => null)),
    rest, dark: isDark(), over: paneOn, cutInk: cutInkCached, motion,
    lod: onlyLinesUsed ? Math.max(lodGov.lod, 0.3) : lodGov.lod, drsTier: lodGov.drsTier, fluid: fluidOn, fluidOverlaySkip: false, marks: marksOn(), zoom: patZoom, sceneR,
    captureSharp,
    model: m, theta: thetaNow, domain: fluidDomainNow, print: print.kind, st: m.st,
    useDomainGL: useDomainGLNow,
  };
  perf.startSpan(spanDiscDraw);
  try {
    disc.draw(drawOptsBase);
    if (skippedSceneForDomain && !disc.chainGL()) {
      const built = buildSceneForCurrent(preRaw, sliding, movingOverlay, useOnlyLines);
      raw = built.raw;
      frames = built.frames;
      euclidCommas = built.euclidCommas;
      onlyLinesUsed = !!built.onlyLines;
      sceneR = built.rBase || 0;
      times.scene = performance.now() - t1; times.cones = sc.cones.length;
      perf.setCount('cones', sc.cones.length);
      if (needMarkUnits && (encKey !== markUnitsFor || !markUnitsCached)) {
        markUnitsCached = markUnits(sc.cones, nF + extraCorners.length, m.kind === 'H');
        markUnitsFor = encKey;
      }
      disc.draw({ ...drawOptsBase, scene: sc, markUnit: needMarkUnits ? markUnitsCached : null, sceneR, useDomainGL: false });
    }
    if (!onlyLinesUsed && decomposing) tagsSeeded = true;
    if (
      flag('motion.reproject') &&
      m.kind === 'H' &&
      (chartKind === 'disc' || chartKind === 'klein') &&
      !fluidOn &&
      !paneOn &&
      !decomposing &&
      !sel.length &&
      active === null &&
      !pv &&
      disc.canReprojectGL && disc.canReprojectGL()
    ) {
      const rpxNow = disc.Rpx();
      sharpAnchor = {
        key: anchorKey,
        geo: m.geo,
        moves,
        accH: psuI(),
        zoom: patZoom,
        Rpx: rpxNow,
        fullDisc: 2 * rpxNow <= Math.min(box2.width, box2.height) - 4,
        reused: 0,
      };
    } else {
      sharpAnchor = null;
    }
  } finally {
    perf.endSpan(spanDiscDraw, finishChainGl);
  }
  times.paint = performance.now() - t2;
  const jsFrame = times.scene + times.paint + times.weave + times.collars;
  if ((!!motion || disc.moving() || !!glide || !!playCtrl.getPlay()) && !builtCollars && times.collars === 0) {
    lodGov.jsEma = 0.25 * jsFrame + 0.75 * lodGov.jsEma;
  }
  const li = disc.lodInfo ? disc.lodInfo() : { blurPasses: 0, drsScale: 1, patScale: 1 };
  const actualScale = Math.min(li.drsScale || 1, li.patScale || 1);
  protoStats.blurPasses += li.blurPasses || 0;
  if (li.blurPasses) perf.addCount('blurPasses', li.blurPasses);
  if (actualScale < protoStats.minScale) protoStats.minScale = actualScale;
  protoStats._scaleSum += actualScale;
  protoStats._coneSum += sc.cones.length;
  protoStats._frames++;
  protoStats.avgScale = protoStats._scaleSum / protoStats._frames;
  protoStats.avgCones = protoStats._coneSum / protoStats._frames;
  clearTimeout(restTimer); restTimer = 0;
  if (disc.fading()) { dirty2 = true; if (fluidOn) fluid.setOverlayDirty(true); request(); }
  else if (!rest) restTimer = setTimeout(() => { restTimer = 0; dirty2 = true; if (fluidOn) fluid.setOverlayDirty(true); request(); }, Math.max(16, NAME_REST - (performance.now() - movedAt)) + 8);
  else if (domainGLSupported && !useDomainGLNow && disc.warmDomainGL) {
    const warmKey = anchorKey;
    if (draw2.warmedKey !== warmKey) {
      draw2.warmedKey = warmKey;
      const warmOpts = { ...drawOptsBase, motion: null, useDomainGL: true };
      setTimeout(() => {
        if (m && draw2.warmedKey === warmKey && !disc.moving() && !glide && !playCtrl.getPlay()) {
          try { disc.warmDomainGL(warmOpts); } catch { /* ignore warm failure */ }
        }
      }, 60);
    }
  }
  if (rest && m && m.kind !== 'B' && !playCtrl.hasWarmLine()) schedulePlayWarm(380);
}
/** What is printed in plain sight: the copies of the features within SIGHT of the picture's centre (a comma there is a fifth of its full size). */
const SIGHT = 2.4;
const inSight = (cones) => cones.filter((c) => c.p[2] < Math.cosh(SIGHT)).map((c) => ({ f: c.f, p: c.p }));
/** Has any of them moved? (Each is looked for among the new ones of the same feature.) */
function movedInSight(before, cones) {
  for (const b of before) {
    let found = false;
    for (const c of cones) { if (c.f !== b.f) continue; const x = b.p[2] * c.p[2] - b.p[0] * c.p[0] - b.p[1] * c.p[1]; if (x < 1 + 5e-9) { found = true; break; } }
    if (!found) return true;
  }
  return false;
}
/**
 * A slider of the cut `id` has moved. If nothing in plain sight moved with it, the picture slides to that cut (as
 * the target on its card would): the slider then shows what it does.
 */
function hint(id, moved) {
  // (a cut that runs through the middle already has its far side in sight, whatever is printed there)
  if (moved || glide || (sc && sc.lines.some((l) => String(l.c) === String(id) && Math.abs(l.n[2]) < 0.3))) return;
  showCut(id, true);
}
let sphereCanonCache = null;
let sphereViewSceneCache = null;
let framePrevSphereView = null;
let framePrevPeircePan = null;
let framePrevRiemannView = null;
let framePrevLpPanY = 0;
let pendingSlideDelta = 0;
let frameSlideDelta = 0;
function buildFrameMotion(p) {
  if (!p || !(p.openSec > 0) || !(p.stepSec > 1e-6)) return null;
  const cfg = motionPacer.getConfig();
  if (cfg.shutter <= 0) return null;
  if (m.kind === 'S') {
    const omega = framePrevSphereView && m.st && m.st.view ? sphereDeltaOmega(framePrevSphereView, m.st.view, p.stepSec) : null;
    let peirceVel = null;
    if (sphereChart === 'peirce' && framePrevPeircePan && m.st && m.st.peircePan) {
      let dx = m.st.peircePan[0] - framePrevPeircePan[0];
      let dy = m.st.peircePan[1] - framePrevPeircePan[1];
      if (dx > PEIRCE_TILE) dx -= PEIRCE_PERIOD;
      else if (dx < -PEIRCE_TILE) dx += PEIRCE_PERIOD;
      if (dy > PEIRCE_TILE) dy -= PEIRCE_PERIOD;
      else if (dy < -PEIRCE_TILE) dy += PEIRCE_PERIOD;
      if (Math.hypot(dx, dy) > 1e-7) peirceVel = [dx / p.stepSec, dy / p.stepSec];
    }
    if (!omega && !peirceVel) return null;
    return { kind: 'S', omega, peirceVel, open: p.openSec, frameT: p.frameT, gate: cfg.gate, taps: p.taps, tent: true };
  }
  if (m.kind === 'H') {
    if (Math.abs(frameAccH[1]) + Math.abs(frameAccH[2]) + Math.abs(frameAccH[3]) < 1e-12) return null;
    const X = genLog(frameAccH, p.stepSec);
    if (genIsZero(X)) return null;
    return { kind: 'H', X, open: p.openSec, frameT: p.frameT, gate: cfg.gate, taps: p.taps, tent: true };
  }
  if (m.kind === 'E') {
    // (a turn is a motion of the plane as a slide is, and the shutter is open along it: farther from the point it turns
    // about the pattern goes faster, and is drawn over a longer stretch of its way. His note of Fri 4 Dec 2026, of the
    // turns a tap on a generator plays: "I think I need the motion dependent blurring, like the speed of motion ... The
    // outer edges, I can still see, ghost images". A flat pattern's turn was drawn sharp, frame after frame.)
    if (eIsId(frameAccE) || (Math.abs(frameAccE[1]) < 1e-9 && Math.hypot(frameAccE[2], frameAccE[3]) < 1e-9)) return null;
    const fm = m.euclid ? modelOfEuclid(m.st) : modelOf(m.st);
    // A frieze repeats along one line only (its v2 is null), and until Fri 4 Dec 2026 that was taken here for "no
    // lattice, so no motion": a strip that slid fast was drawn sharp at every frame, each beside the last (his note
    // of that day: "When I look at one of the [frieze] groups and I scroll quickly, I still see ghosting, so we need
    // motion dependent blur"). The blur itself asks for no lattice: it opens the shutter along the frame's slide, and
    // a strip is given what every other flat pattern is. (buildPlaneLattice makes a strip's lattice of one vector.)
    if (!fm || !fm.v1) return null;
    const X = eLog(frameAccE, p.stepSec);
    const V = m.st.view, scE = disc.scaleE;
    const v1 = [scE * (V[0] * fm.v1[0] + V[1] * fm.v1[1]), scE * (V[3] * fm.v1[0] + V[4] * fm.v1[1])];
    const v2 = fm.v2 ? [scE * (V[0] * fm.v2[0] + V[1] * fm.v2[1]), scE * (V[3] * fm.v2[0] + V[4] * fm.v2[1])] : null;
    const lattice = buildPlaneLattice(v1, v2);
    return { kind: 'E', X, open: p.openSec, frameT: p.frameT, gate: cfg.gate, taps: p.taps, lattice, tent: true };
  }
  return null;
}
let lastActiveAt = 0, idleTicks = 0;
// Reusable per-frame scratch state shared across loop.js stages (zero per-frame allocations).
const fstate = {
  hadSlide: false,
  hadPhase: false,
  fluidRunning: false,
  fluidShutNow: false,
  animating: false,
  preScene: null,
  moved0: 0,
  didMove: false,
  zoomChanged: false,
  motion: null,
  keepMoving: false,
  restSnap: false,
};
const _endInfo = {
  keepGoing: false,
  flags: null,
  knobs: null,
  skip: false,
  lateKind: '',
  cause: '',
};

loop.configure({
  beforeFrame(t) {
    syncLag = performance.now() - t; syncLagT = t;      // (how long after the frame's own time its script began: a slow frame says so)
    const fluidRunning = fluid.isRunning();
    const patAnim = phases.length > 0 || !!glide || !!playCtrl.getPlay() || disc.moving() || disc.holding() || !!pendingSlide || fluidRunning;
    const fluidDirty = fluidy() && fluid.getNeedsRender();
    const patDirty = ((dirty2 || fluidDirty) && shown2()) || (dirty3 && shown3());
    const needRestSnap = !patAnim && (lastFrameBlurred || lastFrameReproj);
    const st3 = shown3() ? stage.loopState(t) : null;
    const surfActive = !!(st3 && st3.wantTick && (st3.dirty || st3.animating || st3.smeared));
    const surfWant = !!(st3 && st3.wantTick);
    const animating = patAnim || !!(st3 && st3.wantTick && st3.animating);
    const isAutonomous = !pendingSlide && (!!glide || !!playCtrl.getPlay() || disc.isAutonomous() || (surfActive && st3.autonomous)) && !disc.hasHand();
    const hasRealWork = patAnim || patDirty || needRestSnap || surfActive;
    const p = motionPacer.step(t, {
      force: !animating && (dirty2 || fluidDirty || dirty3 || !!(st3 && st3.dirty)) && !needRestSnap && !(st3 && st3.smeared),
      policy: isAutonomous ? 'step' : 'catch',
    });
    if (!p.draw) {
      const patGrace = lastActiveAt > 0 && t - lastActiveAt < 45;
      if (hasRealWork || patGrace || (surfWant && st3.grace)) {
        return { run: false, keepGoing: true };
      }
      if (surfWant) stage.tick(t, p);
      if (lastActiveAt > 0) endStreak('pattern');
      return { run: false, keepGoing: false, resetCadence: true };
    }
    if (!hasRealWork) {
      let keep = false;
      if (lastActiveAt > 0 && idleTicks < 2 && t - lastActiveAt < 45) {
        idleTicks++;
        syncMon.idle(t);          // (the frame clock came, and there was nothing to draw: the frame after it is not late for that)
        keep = true;
      } else if (lastActiveAt > 0) {
        endStreak('pattern');
      }
      if (surfWant && stage.tick(t, p)) keep = true;
      return { run: false, keepGoing: keep, resetCadence: !keep };
    }
    times.collars = 0;
    times.scene = 0;
    times.paint = 0;
    times.weave = 0;
    fstate.fluidRunning = fluidRunning;
    fstate.animating = patAnim;
    return { run: true, pace: p, keepGoing: false, resetCadence: true };
  },
  afterFrame(ctx) {
    const t = ctx.t, p = ctx.pace;
    const blurNow = paneOn && pane && pane.state().glInfo
      ? !!pane.state().glInfo.blurActive
      : !!(disc.blurInfo && disc.blurInfo().blurActive);
    frameDrawCount++;
    if (blurNow) blurredDrawCount++;
    lastFrameBlurred = blurNow || fstate.fluidShutNow;       // (a fluid left blurred where it stopped is drawn once more, sharp)

    const fluidActiveNow = fluid.isRunning();
    // Blind Spot #1 fix: when both() is active during sliders/phases, attribute pattern work too
    // (syncMon.frame deduplicates same-t streams and marks syncDrew2 alongside syncDrew3).
    const activeDraw = fstate.didMove || fstate.zoomChanged || (shown2() && (fstate.hadSlide || fstate.hadPhase)) || (shown2() && fstate.restSnap) || fstate.fluidRunning;
    if (activeDraw) {
      recordFrame('pattern', t, p);
      lastActiveAt = t;
      idleTicks = 0;
    } else if (lastActiveAt > 0 && idleTicks < 2 && t - lastActiveAt < 45) {
      idleTicks++;
      syncMon.idle(t);
    } else if (lastActiveAt > 0) {
      endStreak('pattern');
    }

    governor.sample(t, syncMon);

    const isFluidNow = !!(fluidy() && fluid.hasDomain() && fluid.isActive() && shown2());
    const box = (isFluidNow || activeDraw) ? disc.rect() : null;
    const slidingNow = !!(fstate.hadSlide || fstate.hadPhase || fidSlideDelta > 0 || performance.now() < slideUntil || slideSettleFrames > 0);
    let camMotion = null;
    if (isFluidNow || activeDraw) {
      const curW = box && box.width > 0 ? box.width : 800;
      const curH = box && box.height > 0 ? box.height : 600;
      camMotion = computeCameraFidelityMotion({
        kind: m ? m.kind : 'H',
        chart: activeChart(),
        W: curW,
        H: curH,
        Rpx: typeof disc.Rpx === 'function' ? disc.Rpx() : 0,
        scaleE: disc.scaleE,
        zoom: patZoom || 1,
        prevZoom: fidelityLastZoom || 1,
        dtSec: ctx.dtSec || 1 / 60,
        uhpAngle,
        frameAccH: fidFrameAccH,
        frameAccE: fidFrameAccE,
        sphereView: m && m.kind === 'S' && m.st ? m.st.view : null,
        prevSphereView: fidPrevSphereView,
        peircePan: m && m.kind === 'S' && m.st ? m.st.peircePan : null,
        prevPeircePan: fidPrevPeircePan,
        riemannView,
        prevRiemannView: fidPrevRiemannView,
        lpPanY,
        prevLpPanY: fidPrevLpPanY,
        euclidSubtype: m ? (euclidSubtype(m) || 'wallpaper') : 'wallpaper',
        cellScale: disc.cellScale,
        hadSlide: slidingNow,
        slideDelta: fidSlideDelta,
      });
      if ((fstate.didMove || fstate.zoomChanged) && (camMotion.flowPx > 0.1 || fstate.zoomChanged)) {
        const stSync = syncStats();
        const bInfo = disc.blurInfo ? disc.blurInfo() : null;
        const flStats = fstate.fluidShutNow && fluid.stats ? fluid.stats() : null;
        const fluidTaps = flStats
          ? ((flStats.flowTaps && flStats.flowTaps.n2) || (flStats.shut && flStats.shut.taps) || 8)
          : 0;
        fidelity.sampleGhosting({
          stepPx: camMotion.flowPx,
          dtMs: (ctx.dtSec || 1 / 60) * 1000,
          drawHz: stSync.drawHz || 60,
          screenHz: stSync.clockHz || 60,
          dpr: typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1,
          isPhone: !!(fluidInitStats && fluidInitStats.isPhone),
          blurActive: blurNow || fstate.fluidShutNow,
          blurTaps: fstate.fluidShutNow ? fluidTaps : (bInfo ? bInfo.blurTaps : 0),
        });
      }
    }

    if (viewSwitchPending) {
      const swMs = performance.now() - viewSwitchStartAt;
      viewSwitchPending = false;
      if (skipLog && typeof skipLog.recordViewSwitchMs === 'function') skipLog.recordViewSwitchMs(swMs);
      if (swMs >= 150) fidelity.recordAnomaly('view-switch-stall', { ms: +swMs.toFixed(1), source: print ? print.kind : '' });
    }

    if (isFluidNow) {
      if (!fidelityGlAttached) {
        const ctxGl = fluid.getGlContext();
        if (ctxGl && ctxGl.gl) fidelityGlAttached = fidelity.attachGL(ctxGl.gl, ctxGl.emptyVao);
      }
      const fm = fluid.getFidelityMetrics();
      if (fm) fidelity.sampleMetrics(fm);
      let hadQualityTransition = false;
      for (const tr of fluid.consumeTransitions()) {
        if (!slidingNow || tr.abrupt || tr.kind !== 'init') fidelity.noteTransition(tr.kind, tr);
        if (QUALITY_TRANSITION_KINDS.has(tr.kind) && !(tr.kind === 'child-init' && tr.initial)) {
          hadQualityTransition = true;
          if (skipLog && typeof skipLog.recordTierChange === 'function') skipLog.recordTierChange(tr);
        }
      }
      const sceneTex = fluid.getSceneTex();
      if (sceneTex && fm && fm.wPx > 0 && fm.hPx > 0 && camMotion) {
        const curW = box && box.width > 0 ? box.width : fm.wPx;
        const curH = box && box.height > 0 ? box.height : fm.hPx;
        const zoomRatio = camMotion.zoomRatio;
        const velFallbackPx = lodGov ? lodGov.velEma * 400 * (ctx.dtSec || 1 / 60) : 0;
        const speedPx = Math.max(camMotion.speedPx, fstate.fluidRunning ? Math.max(4, velFallbackPx) : 0);
        const isMovingNow = !!(fstate.didMove || slidingNow || fstate.fluidRunning || Math.abs(zoomRatio - 1) > 1e-3 || camMotion.flowPx > 0.25);
        fidelity.sampleFrame(sceneTex, fm.wPx, fm.hPx, {
          shiftUv: camMotion.shiftUv,
          rotRad: camMotion.rotRad,
          aspect: curW / Math.max(1, curH),
          discMask: camMotion.discMask,
          isHyperbolicDisc: Boolean(m && m.kind === 'H' && activeChart() === 'disc'),
          speedPx,
          flowPx: camMotion.flowPx,
          zoomRatio,
          warpZoom: camMotion.warpZoom,
          moving: isMovingNow,
          zooming: !!(fstate.zoomChanged || Math.abs(zoomRatio - 1) > 1e-3),
          sliding: slidingNow,
          shuttering: !!(fstate.fluidShutNow || blurNow),
          dtMs: (ctx.dtSec || 1 / 60) * 1000,
          deferReadback: true,
          deferKick: false,
          maxBatchFrames: 8,
        });
        if (fidelity.hasPendingReadback()) scheduleFidelityReadback(hadQualityTransition);
      }
      if (slideSettleFrames > 0 && !pendingSlide) slideSettleFrames -= 1;
      schedulePaintLatency(false);
    } else if (activeDraw) {
      const li = disc.lodInfo ? disc.lodInfo() : { drsScale: 1, patScale: 1 };
      const sc = Math.max(0.25, Math.min(li.drsScale || 1, li.patScale || 1));
      const pKind = print ? print.kind : '';
      fidelity.sampleMetrics({ ppt: 1 / sc, drsScale: sc, source: pKind });
      if (pKind !== prevNonFluidPrint) {
        prevNonFluidPrint = pKind;
        prevNonFluidDrs = sc;
      } else if (Math.abs(sc - prevNonFluidDrs) >= 0.15) {
        const fromDrs = +prevNonFluidDrs.toFixed(2);
        const toDrs = +sc.toFixed(2);
        fidelity.noteTransition('drs-snap', {
          fromScale: fromDrs,
          toScale: toDrs,
          abrupt: Math.abs(sc - prevNonFluidDrs) >= 0.35 && !(fstate.didMove || fstate.keepMoving || fstate.animating || fstate.restSnap || lastFrameBlurred),
        });
        if (skipLog && typeof skipLog.recordTierChange === 'function') {
          skipLog.recordTierChange({
            kind: 'drs-snap',
            fromDrs,
            toDrs,
            reason: fstate.restSnap ? 'rest-snap' : 'lod-drs',
          });
        }
      }
      prevNonFluidDrs = sc;
      schedulePaintLatency(false);
    }

    if (!isFluidNow && shown2()) {
      const nowMs = performance.now();
      if (wantNonFluidProbe || nowMs - lastNonFluidProbeAt >= 480) {
        wantNonFluidProbe = false;
        if (disc.isGlActive && disc.isGlActive() && disc.kickGlProbe) {
          disc.kickGlProbe();
        }
        later('fidelity.canvasProbe', () => runNonFluidProbe(), 1.5);
      } else if (disc.hasGlProbePending && disc.hasGlProbePending()) {
        later('fidelity.canvasProbe', () => runNonFluidProbe(), 1.5);
      }
    }

    if (isFluidNow || activeDraw) {
      fidFrameAccH = psuI();
      fidFrameAccE = eI();
      fidPrevSphereView = m && m.kind === 'S' && m.st && m.st.view ? m.st.view.slice() : null;
      fidPrevPeircePan = m && m.kind === 'S' && sphereChart === 'peirce' && m.st && m.st.peircePan ? [m.st.peircePan[0], m.st.peircePan[1]] : null;
      fidPrevRiemannView = m && m.kind === 'E' && activeEuclidChart() === 'riemann' && riemannView ? riemannView.slice() : null;
      fidPrevLpPanY = m && m.kind === 'E' && activeEuclidChart() === 'logpolar' ? lpPanY : 0;
      fidSlideDelta = 0;
      fidelityLastZoom = patZoom || 1;
      scheduleGlErrorCheck(performance.now());
    }

    const surfKeep = shown3() && stage.loopState(t).wantTick;
    _endInfo.keepGoing = fstate.keepMoving || blurNow || lastFrameReproj || fstate.fluidShutNow || fluidActiveNow || (lastActiveAt > 0 && idleTicks < 2 && t - lastActiveAt < 45) || surfKeep;
    _endInfo.flags = flagsSnap;
    _endInfo.knobs = knobsSnap;
    const curSkips = syncMon.skips();
    if (curSkips !== perfSkipsSeen) {
      perfSkipsSeen = curSkips;
      const evs = syncMon.stats().events;
      const lastEv = evs[evs.length - 1];
      _endInfo.skip = true;
      _endInfo.lateKind = lastEv ? lastEv.kinds.join('+') : 'late';
      _endInfo.cause = lastEv ? lastEv.cause : '';
    } else {
      _endInfo.skip = false;
      _endInfo.lateKind = '';
      _endInfo.cause = '';
    }
    return _endInfo;
  },
});

// Coordinated stages run in deterministic order inside loop.js (container stages use perfSpan: false
// so leaf spans never nest under ?gpuStage=1).
loop.registerStage('input.step', (ctx) => {
  const t = ctx.t, p = ctx.pace, dtMs = ctx.dtMs;
  fstate.hadSlide = !!pendingSlide;
  fstate.hadPhase = phases.length > 0;
  fstate.preScene = flushSlide(true);
  if (phases.length) {
    const ph = phases[0];
    if (!phaseAt) phaseAt = t;
    const u = still || ph.seconds <= 0 ? 1 : Math.min(1, (t - phaseAt) / (1000 * ph.seconds)), e = u * u * (3 - 2 * u);
    now3 = mix(ph.from, ph.to, e);
    if (u >= 1) { phases.shift(); phaseAt = 0; if (!phases.length) { layoutStale = false; L = retarget(ph.to, viewOf()); now3 = L; touch(); } }
    dirty3 = true;
  }
  // (the scene made for the pane at the top of this frame serves the page's own drawing too, unless the picture has
  // moved since: a slider and a slide to its cut go on in the same frames)
  frameAccH = psuI();
  frameAccE = eI();
  framePrevSphereView = m.kind === 'S' && m.st && m.st.view ? m.st.view.slice() : null;
  framePrevPeircePan = m.kind === 'S' && sphereChart === 'peirce' && m.st && m.st.peircePan ? [m.st.peircePan[0], m.st.peircePan[1]] : null;
  framePrevRiemannView = m.kind === 'E' && activeEuclidChart() === 'riemann' && riemannView ? riemannView.slice() : null;
  framePrevLpPanY = m.kind === 'E' && activeEuclidChart() === 'logpolar' ? lpPanY : 0;
  frameSlideDelta = pendingSlideDelta;
  pendingSlideDelta = 0;
  fstate.moved0 = moves;
  frameZoomChanged = false;
  inTick = true;
  const swiping = disc.step(t, dtMs), gliding = stepGlide(t, dtMs), playing = stepPlay(t, dtMs);
  inTick = false;

  const sphereMoved = !!(
    (framePrevSphereView && m.kind === 'S' && m.st && m.st.view && (
      Math.abs(m.st.view[0] - framePrevSphereView[0]) +
      Math.abs(m.st.view[1] - framePrevSphereView[1]) +
      Math.abs(m.st.view[2] - framePrevSphereView[2]) +
      Math.abs(m.st.view[4] - framePrevSphereView[4]) +
      Math.abs(m.st.view[8] - framePrevSphereView[8]) > 1e-8
    )) ||
    (framePrevPeircePan && m.kind === 'S' && m.st && m.st.peircePan && (
      Math.abs(m.st.peircePan[0] - framePrevPeircePan[0]) + Math.abs(m.st.peircePan[1] - framePrevPeircePan[1]) > 1e-8
    ))
  );
  const didMove = moves !== fstate.moved0 || Math.hypot(frameAccE[2], frameAccE[3]) > 1e-9 || sphereMoved;
  const motion = didMove && !frameZoomChanged ? buildFrameMotion(p) : null;
  if (didMove && p.stepSec > 1e-6) {
    let vNorm = 0;
    if (m.kind === 'S' && motion && motion.omega) {
      const vPx = motion.omega.radPerSec * disc.Rpx();
      vNorm = Math.min(1.5, vPx / 1200);
    } else if (m.kind === 'H') {
      const Xv = motion ? motion.X : genLog(frameAccH, p.stepSec);
      const vMag = Math.hypot(Xv.br, Xv.bi);
      const vHyp = 2 * vMag;
      const vPx = vMag * disc.Rpx();
      vNorm = Math.min(1.5, Math.max(vHyp / 10, vPx / 1200));
      if (vMag > 0.12) {
        const uNewX = -Xv.br / vMag, uNewY = -Xv.bi / vMag;
        if (!lodGov.hasDir || (uNewX * lodGov.ux + uNewY * lodGov.uy) < 0.3) {
          lodGov.ux = uNewX; lodGov.uy = uNewY; lodGov.hasDir = true;
        } else {
          const bx = 0.7 * uNewX + 0.3 * lodGov.ux, by = 0.7 * uNewY + 0.3 * lodGov.uy;
          const bl = Math.hypot(bx, by) || 1;
          lodGov.ux = bx / bl; lodGov.uy = by / bl;
        }
      }
    } else if (m.kind === 'E') {
      const vE = Math.hypot(frameAccE[2], frameAccE[3]) / p.stepSec;      // (how fast the middle of the picture goes)
      const vPx = vE * disc.scaleE;
      vNorm = Math.min(1.5, Math.max(vE / 4, vPx / 1200));
    }
    lodGov.velEma = vNorm > lodGov.velEma ? (0.7 * vNorm + 0.3 * lodGov.velEma) : (0.35 * vNorm + 0.65 * lodGov.velEma);
    lodGov.lastMotionAt = t;
    const govSnap = governor ? governor.snapshot() : qualityNow;
    const lockDesktopDrs = !!(govSnap && govSnap.tier === 0 && (govSnap.gpuClass === 'desktop_high' || govSnap.mode === 'manual'));
    if (lodGov.jsEma > 13.5 || (!lockDesktopDrs && lodGov.velEma >= 0.65)) lodGov.drsTier = 2;
    else if (lodGov.jsEma > 10.5 || (!lockDesktopDrs && (lodGov.velEma >= 0.25 || (lodGov.drsTier === 2 && lodGov.velEma >= 0.45)))) lodGov.drsTier = 1;
    else lodGov.drsTier = 0;
    const jsLod = lodGov.jsEma > 10.5 ? Math.min(1, (lodGov.jsEma - 10.5) / 5.0) : 0;
    lodGov.lod = Math.max(0, Math.min(1, Math.max(lodGov.velEma, jsLod)));
    // Keep 2-pass coprime tent blur during fast scrolls (eliminates bright-white-line multi-imprint ghosting);
    // only downgrade to 1-pass when actual JS frame cost overruns budget (mobile Tier 1/2 uses chain.blurPasses=1).
    if (motion && lodGov.jsEma > 13.5) {
      motion.passes = 1;
      motion.taps = 8;
    }
    // Adaptive mobile governor: anticipate hard motions (e.g. UHP diagonal scroll on *552) while moving,
    // and schedule automatic crisp rest recovery back up to High quality once motion stops.
    const workloadKey = `${sigText(m)}|${activeChart()}|${print.kind}`;
    const hardMotion = (
      (m.kind === 'H' && chartKind === 'uhp' && (lodGov.velEma >= 0.20 || (m.st && (m.st.B || 0) > 0 && lodGov.velEma >= 0.14)))
      || (m.kind === 'H' && fluidy() && (chartKind === 'uhp' || chartKind === 'klein') && lodGov.velEma >= 0.28)
    );
    governor.noteMotion(t, { workloadKey, hardMotion });
    scheduleGovRest();
    scheduleDrsSnap();
  } else if (!fstate.animating && (lodGov.drsTier > 0 || lodGov.lod > 0 || lodGov.jsEma > 0) && t - lodGov.lastMotionAt >= DRS_REST_MS) {
    lodGov.drsTier = 0;
    lodGov.lod = 0;
    lodGov.velEma = 0;
    lodGov.jsEma = 0;
    clearTimeout(lodGov.timer);
    lodGov.timer = 0;
  }

  fstate.didMove = didMove;
  fstate.zoomChanged = frameZoomChanged;
  fstate.motion = motion;
  fstate.keepMoving = phases.length > 0 || gliding || swiping || playing;
  // While a finger/mouse is held down and moved within 48 ms, don't thrash WebGL2 -> slow 2D rest canvas
  // on a single empty polling beat between pointermoves; snap crisply as soon as the hand pauses >= 48 ms or lifts.
  const heldGrace = disc.holding() && (performance.now() - movedAt < 48);
  fstate.restSnap = !didMove && !frameZoomChanged && !heldGrace && (lastFrameBlurred || lastFrameReproj);
  if (fstate.restSnap) {
    lodGov.drsTier = 0;
    lodGov.lod = 0;
    lodGov.velEma = 0;
    lodGov.jsEma = 0;
    clearTimeout(lodGov.timer);
    lodGov.timer = 0;
  }
}, { order: 10, perfSpan: false });

loop.registerStage('pane.sync', (ctx) => {
  if (paneOn && shown2() && (fstate.didMove || fstate.zoomChanged || fstate.restSnap)) {
    panePush(fstate.didMove || !!fstate.motion, fstate.motion, ctx.t);
  }
}, { order: 20, perfSpan: false });

loop.registerStage('surface.render', (ctx) => {
  if (!shown3()) return;
  if (dirty3) { dirty3 = false; draw3(ctx.t, ctx.pace); }                    // (a figure out of sight is drawn when it comes back)
  else if (stage.loopState(ctx.t).wantTick) stage.tick(ctx.t, ctx.pace);
}, { order: 30, perfSpan: false });

loop.registerStage('fluid.step', (ctx) => {
  fstate.fluidShutNow = false;
  if (fluidy() && fluid.hasDomain() && fluid.isActive() && shown2()) {
    const movingTouchNow = !!(lastGestureTouch && (activeTouchPtrs.size > 0 || disc.moving() || glide || playCtrl.getPlay()));
    const swipingNow = !!(disc.moving() && !playCtrl.getPlay() && !glide);
    fluid.stepAndRender(ctx.dtSec, ctx.pace, {
      deltaH: frameAccH,
      deltaE: frameAccE,
      prevView: framePrevSphereView,
      prevPeircePan: framePrevPeircePan,
      movingTouch: movingTouchNow,
      swiping: swipingNow,
      holding: !!disc.holding(),
    });
    fstate.fluidShutNow = fluid.wasShut();
  }
}, { order: 40, perfSpan: false });

loop.registerStage('pattern.render', () => {
  if (fluidy() && fluid.hasDomain() && fluid.isActive()) {
    if (isFluidBare()) {
      dirty2 = false;
      if (shown2() && (fluid.getOverlayDirty() || fstate.zoomChanged)) {
        fluid.setOverlayDirty(false);
        if (bareFluidRimKey !== bareFluidRimKeyFor()) draw2BareFluid();
        else times.paint = 0;
      } else if (fstate.didMove || fstate.hadSlide) {
        scStale = true;
      }
    } else if (shown2() && (fluid.getOverlayDirty() || fstate.didMove || fstate.zoomChanged || fstate.hadSlide || disc.fading() || !fluid.hasDomain())) {
      const nowT = performance.now();
      const restNow = !disc.moving() && !glide && !playCtrl.getPlay() && !pendingSlide && nowT - movedAt >= NAME_REST;
      const canSkipFluidDraw2 = !!(
        !inLodStill &&
        flag('fluid.skipBareScene') &&
        !fluidHasStructuralOverlay() &&
        !marksOn() &&
        !sel.length &&
        active === null &&
        !pv &&
        !probe &&
        !disc.fading() &&
        (!decomposing || tagsSeeded) &&
        (fstate.hadSlide || nowT < slideUntil) &&
        !fstate.didMove &&
        !fstate.zoomChanged &&
        !restNow
      );
      dirty2 = false;
      fluid.setOverlayDirty(false);
      if (canSkipFluidDraw2) {
        scStale = true;
        clearTimeout(restTimer);
        restTimer = setTimeout(() => { restTimer = 0; dirty2 = true; fluid.setOverlayDirty(true); request(); }, Math.max(16, NAME_REST - (performance.now() - movedAt)) + 8);
      } else {
        draw2(moves === fstate.moved0 ? fstate.preScene : null, fstate.motion, true);
      }
    } else {
      dirty2 = false;
    }
  } else if ((dirty2 || fstate.restSnap) && shown2()) {
    dirty2 = false;
    draw2(moves === fstate.moved0 ? fstate.preScene : null, fstate.motion);
  }
}, { order: 50, perfSpan: false });
/** Drop any move still playing: the figure stands as it will at rest. */
function finishMoves() { if (phases.length) { layoutStale = false; L = retarget(phases[phases.length - 1].to, viewOf()); phases = []; phaseAt = 0; now3 = L; } }

// ---------------------------------------------------------------------------------------------------------------
// choosing, cutting, joining
function refreshPreview() { pv = sel.length === 2 ? preview(m, sel[0], sel[1]) : null; }
function choose(item) {
  flushSlide(false);
  ensureGeoFresh();
  slid = null;
  if (item && !decomposing) setDecompose(true, true);                       // (what is chosen is shown with all that goes with it)
  if (!item) sel = [];
  else if (sel.some((e) => same(e, item))) sel = sel.filter((e) => !same(e, item));
  else { sel.push(item); if (sel.length > 2) sel.shift(); }
  refreshPreview();
  say(); syncCards();
  address();
  fluid.setOverlayDirty(true);
  dirty2 = dirty3 = true; request();
}
/**
 * Whether a cut can still be made on the surface as it stands: it is one that takes cuts, and some piece of it has
 * four ends or more (a pair of pants has three, and takes none). Kept by the surface and its cuts.
 */
let cutLeftFor = null, cutLeftIs = false;
function cutLeft() {
  if (!m || !((m.kind === 'H' && !m.st.mirrorDouble && !m.st.elementary) || (m.kind === 'E' && !m.euclid))) return false;
  const key = sigText(m) + '|' + cutsOf(m).map((c) => c.id).join(',');
  if (key !== cutLeftFor) { cutLeftFor = key; cutLeftIs = piecesOf(m).some((p) => (p.ends || []).length >= 4); }
  return cutLeftIs;
}
function say(text = null, tone = '') {
  const sub = sub3El, cutBtn = cutBtnEl;
  const canCarve = (m.kind === 'H' && !m.st.mirrorDouble && !m.st.elementary) || (m.kind === 'E' && !m.euclid);
  const total = canCarve ? Math.max(0, feats.length - 3) : 0;
  const made = cutsOf(m).filter((c) => !isFixedCut(c)).length;
  const H = m.st.H || 0, B = m.st.B || 0, X = m.st.X || 0;
  const ready = !!(sel.length === 2 && pv && pv.ok);
  if (ready && cutBtn.disabled) {
    if (!IS_IOS_WK_THIRD_PARTY) { cutBtn.classList.remove('flash'); void cutBtn.offsetWidth; cutBtn.classList.add('flash'); cutBtnFlash = true; }
  } else if (!ready && cutBtnFlash) { cutBtn.classList.remove('flash'); cutBtnFlash = false; }
  if (cutBtn.disabled !== !ready) cutBtn.disabled = !ready;
  // (where no cut can be made on the surface as it stands the button is gray, not the pale accent of one that waits
  // for two features. His note, Sun 6 Dec 2026, 00:07: "When no cuts are available, the cut button should be grayed out")
  const none = !ready && !cutLeft();
  if (cutBtn.dataset.none !== (none ? '1' : '0')) { cutBtn.dataset.none = none ? '1' : '0'; cutBtn.title = none ? 'Nothing is left to cut on this surface' : ''; }
  // (and the line on the figure that asks for a tap is not shown there: beside a gray Cut it asked for nothing. Seen on
  // a rosette's Surface, 6 Dec 2026. Where the browser cannot draw the figure the line says so, and stays)
  { const h3 = $('hint3'); if (h3 && stage.ok && h3.dataset.none !== (none ? '1' : '0')) h3.dataset.none = none ? '1' : '0'; }
  if ($('steps')) { const next = ready ? 2 : sel.length || made === 0 ? 1 : 3; for (const li of $('steps').children) { const v = String(Number(li.dataset.step) === next); if (li.dataset.on !== v) li.dataset.on = v; } }
  let nextSub;
  if (m.kind === 'B') nextSub = 'Bad orbifold: no constant-curvature tiling';
  else if (m.kind === 'S') nextSub = sphereChart === 'peirce' ? 'Spherical orbifold: rigid (drag to pan infinitely)' : sphereChart === 'stereo' ? 'Spherical orbifold: rigid (drag to turn stereographically)' : 'Spherical orbifold: rigid (drag the globe to rotate)';
  else if (m.kind === 'E' && m.euclid) nextSub = m.st.rosette ? 'Rosette: rigid' : m.st.frieze ? 'Frieze strip: rigid' : cutsOf(m).length ? 'Flat orbifold: adjust its shape on the card' : 'Flat orbifold: rigid';
  else if (m.kind === 'H' && (m.st.mirrorDouble || m.st.elementary)) nextSub = cutsOf(m).length ? 'Adjust the shape on the cards' : 'Rigid mirror polygon: nothing to cut';
  // (with every cut made the line says nothing: his note of Sun 6 Dec 2026, 16:58, "they have some text which is
  // unnecessary. It says, every piece is a pair of pants, cut, length, twist. It says the pattern has not moved.
  // This is unnecessary text which keeps me from being able to fit")
  else if (sel.length === 0) nextSub = made >= total ? (total ? '' : 'One pair of pants: nothing to cut') : 'Tap two features';
  else if (sel.length === 1) nextSub = `<b>${label(sel[0])}</b> · ${made >= total ? 'nothing is left to cut' : 'tap another'}`;
  else if (pv && pv.ok) nextSub = `<b>${label(sel[0])}</b> + <b>${label(sel[1])}</b> · the cut round them is ${pv.len.toFixed(2)} long`;
  else nextSub = `<b>${label(sel[0])}</b> + <b>${label(sel[1])}</b> · ${pv ? pv.why : ''}`;
  if (sub3Html !== nextSub) { sub3Html = nextSub; sub.innerHTML = nextSub; }
  const st = statusEl;
  if (text !== null) {
    if (statusHtml !== text) { statusHtml = text; st.innerHTML = text; }
    if (statusTone !== tone) { statusTone = tone; st.dataset.tone = tone; }
  } else if (!statusHtml || statusAuto === '1' || st.dataset.auto === '1') {
    if (statusTone !== '') { statusTone = ''; st.dataset.tone = ''; }
    const fluidNote = fluidy() && !fluid.hasDomain() && m.kind !== 'B' ? ` <i>(${print.kind === 'jets' ? 'Jets' : 'Fluid'} print is not available on this surface — showing chainmail.)</i>` : '';
    const kagomeNote = print.kind === 'kagome' && kagomeState && !kagomeState.ok && m.kind !== 'B'
      ? (kagomeState.reason === 'overlaps' || kagomeState.reason === 'euclidean'
        ? ' <i>(The weave’s bands crowd one another here.)</i>'
        : kagomeState.reason === 'no-crossings'
          ? ' <i>(No two of this weave’s bands cross here.)</i>'
          : ' <i>(This weave has no band on this surface.)</i>')
      : '';
    const printNote = fluidNote + kagomeNote;
    let nextStatus;
    if (m.kind === 'B') {
      const sp = m.st.spec || {};
      nextStatus = `<b>${escHtml(sp.title || 'Bad orbifold')}.</b> ${escHtml(sp.explanation || 'No constant-curvature geometry exists.')}${triesHtml(sp.tries)}`;
    } else if (m.kind === 'S' || (m.kind === 'E' && m.euclid) || (m.kind === 'H' && (m.st.mirrorDouble || m.st.elementary))) {
      const d = describe(sigOf(m));
      const nameClean = String(d.name || '').trim().replace(/\.+$/, '');
      const partClean = String(d.parting || '').trim();
      const combined = partClean ? `${nameClean}. ${partClean}` : `${nameClean}.`;
      const body = combined.length > 155 ? `${nameClean}.` : combined;
      nextStatus = `<b>${escHtml(sigText(m).replace(/\*/g, '∗'))}</b> — ${escHtml(body)}${printNote}`;
    } else {
      const n = m.st.orders.length, nCusp = m.st.orders.filter((p) => p === Infinity).length, nCone = n - nCusp, count = (k, one) => (k > 1 ? k + ' ' + one + 's' : k === 1 ? 'a ' + one : ''), points = [nCone > 1 ? nCone + ' cone points' : nCone ? 'a cone point' : '', count(nCusp, 'cusp')].filter(Boolean).join(' and ');
      const F = m.st.F || 0, Bm = B - F;
      const list = [H ? (H > 1 ? H + ' handles' : 'a handle') : '', points, F ? (F > 1 ? F + ' open funnels' : 'an open funnel') : '', Bm ? (Bm > 1 ? Bm + ' mirrors' : 'a mirror') : '', X ? (X > 1 ? X + ' crosscaps' : 'a crosscap') : ''].filter(Boolean).join(', ');
      const what = H || B || X ? `${list[0].toUpperCase() + list.slice(1)}: ${feats.length} features${H ? ', each handle open at its waist' : ''}` : `A sphere with ${points}`;
      const slidName = slid !== null ? cutName(slid) : '';
      nextStatus = (slid !== null ? `<b>${slidName[0].toUpperCase() + slidName.slice(1)}</b> was at the rim of the pattern, where its sliders showed nothing: the picture has slid to it.`
        : total === 0 ? (H || B || X ? 'Three features make a single pair of pants: there is nothing to cut. The numbers on the cards belong to the features themselves.' : nCusp ? `A sphere with ${points}: three features make a single pair of pants. It is rigid, and there is nothing to cut.` : 'Three cone points make a single pair of pants: it is rigid, and there is nothing to cut.')
        : made === 0 ? `${what}. It takes <b>${total}</b> cut${total > 1 ? 's' : ''}.`
          : made < total ? `<b>${made}</b> of ${total} cuts made.`
            : '') + printNote;                                           // (cut into pairs of pants: the cards say the rest)
    }
    if (statusHtml !== nextStatus) {
      statusHtml = nextStatus;
      st.innerHTML = nextStatus;
      if (m.kind === 'B') wireTryButtons(st);
    }
  }
  const nextAuto = text === null ? '1' : '0';
  if (statusAuto !== nextAuto) { statusAuto = nextAuto; st.dataset.auto = nextAuto; }
}
/**
 * The two sides of a cut as they are named, each a list of its features: the smaller side first, and of two equal
 * sides the one the surface's tree has first; a mirror, a crown, a funnel or a crosscap has itself alone.
 */
function sidesOf(c) {
  const known = (ks) => (ks || []).map((k) => featAt.get(k)).filter(Boolean);
  const s = c.sides || [[], []];
  if (c.label) return [known(s[0]), known(s[1])];
  if (c.mir !== undefined || c.crown !== undefined || c.cross !== undefined || c.halfFunnel !== undefined || c.elementary === 'f*' || c.elementary === 'fx') return [known(s[0]), []];
  return c.o !== undefined || (s[0] || []).length <= (s[1] || []).length ? [known(s[0]), known(s[1])] : [known(s[1]), known(s[0])];
}
/** A cut in words: its features by their names, the two sides parted by a bar ("P3 Q3 | R3 S3"). What its tab is called, and what a pointer held over the tab is told. */
function partsText(c) {
  const [a, b] = sidesOf(c), words = (xs) => xs.map((x) => x.name).join(' ');
  return a.length && b.length ? words(a) + ' | ' + words(b) : words(a) || words(b) || c.label || 'cut';
}
/**
 * A cut's mark on its tab: a dot for every feature it goes round, in the feature's colour (his note, Sun 6 Dec 2026,
 * 15:40: "I think the tabs should be uniform in size. Um, maybe use some other way to indicate which cut it is.
 * Maybe, maybe just use colors like two dots. If I have like an orange and a purple corner, maybe have, uh, orange
 * and purple dots on the tab, but the tab should be the same size. I don't need this whole specification of the
 * names, the labels"). The features are those of one side of the cut, the smaller as a rule; a handle's waist has
 * its two ends. Four dots at most (two rows of two), so that every tab is as wide as every other. No two tabs
 * show the same dots where that can be helped (`used`: what the tabs before this one show): a cut whose smaller
 * side an earlier tab has shown shows its other side, or both sides together (o33: the waist has the handle's two
 * ends, so the cut round the handle shows the two cone points beyond it). A cut that goes round no feature of its
 * own (a flat surface's shape) keeps its word.
 */
function dotsHtml(c, used = null) {
  const [a, b] = sidesOf(c), byKey = new Map([...a, ...b].map((x) => [x.key, x]));
  const xs = tabDots(a.map((x) => x.key), b.map((x) => x.key), { waist: c.o !== undefined, used }).map((k) => byKey.get(k));     // (tab-dots.js)
  if (!xs.length) return `<span class="parts">${escHtml(c.label || 'cut')}</span>`;
  return `<span class="dots" data-n="${xs.length}" aria-hidden="true">${xs.map((x) => `<i data-f="${x.i}" style="background:${x.color}"></i>`).join('')}</span>`;
}
const fmtTw = (v) => { const s = (Math.abs(v) < 5e-4 ? 0 : v).toFixed(3); return s; };
/**
 * Two fingers dragged sideways on a trackpad, with the pointer anywhere on a slider's row, move that slider as a drag
 * of its knob would: the knob goes with the fingers, a slider's width for its whole range (his ask, Sun 29 Nov
 * 2026: "for the twist controls, allow two fingered drag on trackpad to adjust them"). Up and down stays the page's
 * own scroll: which of the two a gesture is, is settled by its first few pixels and held until the fingers rest.
 *   Both sliders of a card take it, the Length as the Twist (his note, Fri 4 Dec 2026: "the twist parameter, I can
 * adjust it using trackpad, but the length parameter, dragging doesn't do anything. I have to click. So the control
 * should be uniform"): until then only the Twist's row listened. Where the surface will not take the number the
 * knob was brought to (a Length it cannot have) the slider is set to the one it has, and the fingers go on from
 * there, so a drag back moves the knob at once.
 */
function wheelSlide(inp) {
  const row = inp.closest('.row') || inp;
  let lock = '', sx = 0, sy = 0, value = null, rest = 0, cachedW = 0;
  row.addEventListener('wheel', (ev) => {
    if (ev.ctrlKey || inp.disabled) return;                                 // (a pinch is no drag)
    const unit = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? 120 : 1, dx = ev.deltaX * unit, dy = ev.deltaY * unit;
    clearTimeout(rest);
    rest = setTimeout(() => { const moved = value !== null; lock = ''; sx = sy = 0; value = null; cachedW = 0; if (moved) inp.dispatchEvent(new Event('change', { bubbles: true })); }, 180);
    if (!lock) { sx += dx; sy += dy; if (Math.abs(sx) + Math.abs(sy) >= 3) lock = Math.abs(sx) > Math.abs(sy) ? 'x' : 'y'; }
    if (lock === 'y' || (!lock && Math.abs(dx) <= Math.abs(dy))) return;     // (the page scrolls)
    ev.preventDefault();
    if (!dx) return;
    // (the knob follows the fingers: with macOS's natural scrolling they give a negative deltaX going right; WebKit says when it is the other way)
    const dir = ev.webkitDirectionInvertedFromDevice === false ? 1 : -1, lo = Number(inp.min), hi = Number(inp.max);
    if (value === null) { value = Number(inp.value); cachedW = inp.getBoundingClientRect().width || 200; }
    const w = cachedW || 200;
    value = Math.max(lo, Math.min(hi, value + (dir * dx * (hi - lo)) / w));
    const before = inp.value;
    inp.value = String(value);
    if (inp.value !== before) {
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      // (the slider now shows what the surface took: further than a step from what was asked, it was refused)
      const got = Number(inp.value), step = Number(inp.step) || 0.01;
      if (Math.abs(got - value) > step) value = got;
    }
  }, { passive: false });
}
/** The target on a card: bring this cut to the middle of the pattern. */
const TARGET = '<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="5.2"/><path d="M10 1.8v3.2M10 15v3.2M1.8 10h3.2M15 10h3.2"/><circle cx="10" cy="10" r="1.3" fill="currentColor" stroke="none"/></svg>';
function buildCards() {
  const box = $('cards'), cuts = cutsOf(m), R = rangeOf(m);
  box.textContent = '';
  box.style.setProperty('--n', String(Math.max(1, cuts.length)));           // (how many tabs share the tabs' line: page.css)
  if (!cuts.length) {
    const p = document.createElement('p'); p.className = 'empty';
    p.textContent = m.kind === 'B'
      ? 'No cuts: a bad orbifold admits no constant-curvature geometry.'
      : m.kind === 'S'
      ? 'No cuts: spherical orbifolds are rigid.'
      : m.kind === 'E' && m.euclid
      ? (m.st.rosette ? 'No cuts: a rosette is rigid.' : m.st.frieze ? 'No cuts: friezes are rigid strips.' : 'No cuts: this flat wallpaper is rigid.')
      : m.kind === 'H' && m.st.mirrorDouble
      ? 'No cuts: this mirror polygon is rigid.'
      : feats.length <= 3
      ? 'No cuts: a pair of pants has no shape to change.'
      : 'No cuts yet. Each cut you make gets a card here, with its Length and its Twist.';
    box.appendChild(p); buildFeats(); return;
  }
  const shownDots = new Set();
  cuts.forEach((c, i) => {
    const card = document.createElement('article');
    card.className = 'card'; card.dataset.cut = String(c.id);
    const hi = Math.max(R.hi, Math.ceil(c.len * 10) / 10), lo = Math.min(R.lo, Math.max(0.05, Math.floor(c.len * 10) / 10));
    const waist = c.o !== undefined;
    const halfFunnel = c.halfFunnel !== undefined;
    const funnel = !!c.open && !halfFunnel;
    const mirror = c.mir !== undefined && !c.open && !halfFunnel;
    const cross = c.cross !== undefined;
    const arc = c.arc !== undefined;
    const crown = c.crown !== undefined;
    const twoCrown = !!c.twoCrown;
    const fixed = isFixedCut(c);
    const noTwist = c.hasTwist === false || (c.hasTwist !== true && (mirror || funnel || halfFunnel || cross || arc || !!c.elementary));
    const kindLabel = waist ? 'handle' : halfFunnel ? 'half-funnel' : funnel ? 'funnel' : mirror ? 'mirror' : cross ? 'crosscap' : arc ? 'arc' : crown ? 'crown' : twoCrown ? 'neck' : '';
    const pickTitle = waist ? "The handle's waist: choose its two ends" : halfFunnel ? 'Choose this half-funnel' : funnel ? "The funnel's cuff: choose the funnel as a feature" : mirror ? 'Choose this mirror as a feature' : cross ? 'Choose this crosscap as a feature' : arc ? 'Orthogeodesic arc across the mirror polygon' : crown || twoCrown ? "The crown's neck: choose the crown as a feature" : 'Choose this cut as a feature';
    // (the tab says which cut it is by its number and its dots; its features' names, and what kind of cut it is,
    // are what it is called and what a pointer held over it is told)
    const called = `Cut ${i + 1}: ${partsText(c)}${kindLabel ? ' (' + kindLabel + ')' : ''}`;
    const mark = dotsHtml(c, shownDots);
    if (kindLabel) card.dataset.kind = kindLabel;
    // (the cut's two keys, its target and Join, are one group: on the tabs' line they stand at its end together)
    const tools = (m.kind === 'H' && !m.st.elementary && !SIMPLE ? `<button class="btn-icon show" type="button" title="Bring this cut to the middle of the pattern" aria-label="Bring cut ${i + 1} to the middle of the pattern">${TARGET}</button>` : '') + (fixed ? '' : '<button class="btn-quiet join" type="button" title="Join the two pieces again">Join</button>');
    if (!mark.startsWith('<span class="dots"')) card.dataset.word = '1';    // (a word, not dots: its tab is as wide as the word)
    card.innerHTML = `<div class="card-head"><button class="card-pick" type="button" aria-pressed="false" aria-label="${escHtml(called)}" title="${escHtml(called)}. ${pickTitle}"><span class="no">${i + 1}</span>${mark}</button>${tools ? `<span class="card-tools">${tools}</span>` : ''}</div>
<div class="row"><label for="len${c.id}">Length</label><input id="len${c.id}" type="range" min="${lo}" max="${hi}" step="0.01" value="${c.len}"><output>${c.len.toFixed(2)}</output></div>` + (noTwist ? '' : `
<div class="row"><label for="tw${c.id}">Twist</label><input id="tw${c.id}" type="range" min="-0.5" max="0.5" step="0.001" value="${c.tw}"><output>${fmtTw(c.tw)}</output></div>`);
    const [len, tw] = card.querySelectorAll('input'), [lenOut, twOut] = card.querySelectorAll('output');
    let lastLenText = lenOut.textContent, lastTwText = twOut ? twOut.textContent : '';
    len.addEventListener('input', () => {
      const nextLenVal = Number(len.value);
      slide(() => setLen(m, c.id, nextLenVal, true), c.id);
      const now = (cutsOf(m).find((q) => q.id === c.id) || c).len;
      if (Math.abs(now - nextLenVal) > 0.006) {
        const nextStr = String(now);
        if (len.value !== nextStr) len.value = nextStr;
      }
      const nextText = now.toFixed(2);
      if (nextText !== lastLenText) { lastLenText = nextText; lenOut.textContent = nextText; }
    });
    if (tw) tw.addEventListener('input', () => {
      clearTimeout(twistOff);
      twisting = c.id;
      const nextTwVal = Number(tw.value);
      slide(() => setTw(m, c.id, nextTwVal, true), c.id);
      const nextText = fmtTw(nextTwVal);
      if (nextText !== lastTwText) { lastTwText = nextText; twOut.textContent = nextText; }
    });
    if (tw) tw.addEventListener('change', () => { clearTimeout(twistOff); twistOff = setTimeout(() => { twisting = null; dirty3 = true; request(); }, 900); });
    for (const el of [len, tw]) if (el) el.addEventListener('change', () => { clearTimeout(slideRestTimer); slideRestTimer = 0; slideUntil = 0; probedSlideId = null; flushSlide(false); ensureGeoFresh(); settleAll(); const preScene = shown2() ? paneBuild(false) : (paneWant && print.kind === 'commas' && (paneStale = true), null); if (preScene && shown2()) { dirty2 = false; draw2(preScene); } address(); });
    for (const el of [len, tw]) if (el) wheelSlide(el);
    card.querySelector('.card-pick').addEventListener('click', () => { if (waist) { choose(null); choose(promote({ c: c.id, s: 0 })); choose(promote({ c: c.id, s: 1 })); } else choose(promote({ c: c.id })); });
    const point = (on) => { const next = on ? c.id : (active === c.id ? null : active); if (next !== active) { active = next; fluid.setOverlayDirty(true); dirty2 = dirty3 = true; request(); } };
    card.addEventListener('pointerenter', () => point(true)); card.addEventListener('pointerleave', () => point(false));
    card.addEventListener('focusin', () => point(true)); card.addEventListener('focusout', () => point(false));
    if (!fixed) card.querySelector('.join').addEventListener('click', () => joinNow(c.id));
    const show = card.querySelector('.show');
    if (show) show.addEventListener('click', () => showCut(c.id));
    box.appendChild(card);
  });
  syncOpen();
  buildFeats();
}
/** The row of chips over the surface: every feature in its colour (the cone points, the two ends of each handle), every cut made by its number. A tap chooses, as a tap in a picture does. */
function buildFeats() {
  const box = $('feats'), ps = piecesOf(m), open = ps.filter((p) => (p.ends || []).length >= 4);
  box.textContent = '';
  for (const x of feats) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'feat'; b.dataset.key = x.key; b.textContent = x.name; b.style.color = x.color;
    if (!open.some((p) => (p.ends || []).some((e) => keyOf(e) === x.key))) b.dataset.inside = '1';
    b.title = b.dataset.inside
      ? (open.length ? 'Carved off already: a tap chooses its cut' : 'Nothing is left to cut round it')
      : x.kind === 'cone' ? 'Cone point of order ' + x.order
      : x.kind === 'cusp' ? 'A cusp: a cone point of order ∞ (its angle is 0, its tip infinitely far)'
      : x.kind === 'funnel' ? 'An open funnel: beyond its cuff, a closed geodesic, the surface flares out to infinity, and nothing is reflected'
      : x.kind === 'halfFunnel' ? 'An open half-funnel between two mirrors'
      : x.kind === 'mirror' ? 'A mirror: the surface ends there, and the pattern is reflected in it'
      : x.kind === 'cross' ? 'A crosscap: a one-sided glide-reflection core'
      : x.kind === 'corner' ? 'Mirror corner of order ' + x.order
      : x.kind === 'ideal-corner' ? 'Ideal mirror corner at infinity'
      : x.kind === 'crown' ? 'A crown: a mirror with corners of order ' + x.orders.map(orderText).join(', ') + ', hanging by its neck' + (x.orders.includes(Infinity) ? ' (a corner of order ∞ lies at infinity: two lines of the mirror that run to one point of the rim)' : '')
      : 'One end of the handle' + ((m.st.H || 0) > 1 ? ' ' + (x.o + 1) : '');
    b.addEventListener('click', () => choose(promote(x.end)));
    box.appendChild(b);
  }
  cutsOf(m).forEach((c, i) => {
    if (isFixedCut(c)) return;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'feat'; b.dataset.key = 'c' + c.id; b.dataset.cut = '1';
    b.innerHTML = `<span class="no">${i + 1}</span>cut`;
    if (!open.some((p) => (p.ends || []).some((e) => e.c === c.id && e.s === undefined))) b.dataset.inside = '1';
    b.title = b.dataset.inside ? 'The cut ' + (i + 1) + ' is used up (a pair of pants on either side)' + (open.length ? ': a tap chooses the cut round it' : '') : 'The cut ' + (i + 1) + ', as a feature';
    b.addEventListener('click', () => choose(promote({ c: c.id })));
    box.appendChild(b);
  });
  syncCards();
}
function syncCards() {
  for (const b of $('feats').querySelectorAll('.feat')) b.setAttribute('aria-pressed', String(sel.some((e) => keyOf(e) === b.dataset.key))); for (const card of $('cards').querySelectorAll('.card')) { const on = sel.some((e) => e.c !== undefined && String(e.c) === card.dataset.cut) && (!card.dataset.kind || sel.filter((e) => String(e.c) === card.dataset.cut).length === 2); card.dataset.on = on ? '1' : '0'; card.querySelector('.card-pick').setAttribute('aria-pressed', String(on)); } }
function slide(change, id = null) {
  if (skipLog) skipLog.recordAction('slide');
  finishMoves();
  if (glide && !(glide.auto && glide.id === id)) glide = null;              // (the slide to this very cut goes on while its slider moves)
  if (slid !== null && slid !== id) slid = null;
  const had = pendingSlide;
  const needProbe = id !== null && m.kind === 'H' && probedSlideId !== id;
  const was = had ? had.was : (needProbe ? encode(m) : '');
  if (was && !had && scStale) ensureScene();
  const before = had ? had.before : (was && sc ? inSight(sc.cones) : null);
  const cutBefore = id !== null ? cutsOf(m).find((q) => q.id === id) : null;
  const prevLen = cutBefore ? cutBefore.len : 0;
  const prevTw = cutBefore ? cutBefore.tw : 0;
  change();
  if (cutBefore) {
    const cutAfter = cutsOf(m).find((q) => q.id === id);
    if (cutAfter) {
      const sd = Math.abs(cutAfter.len - prevLen) + Math.abs(cutAfter.tw - prevTw) * Math.max(1, cutAfter.len);
      pendingSlideDelta += sd;
      fidSlideDelta += sd;
    }
  }
  aim.loose = true;                                                        // (the ends of the surface's lines have moved: AIM)
  const now = performance.now();
  lastInputAt = now;
  wv.moved = now;
  slideUntil = now + 140;
  slideSettleFrames = 6;
  clearTimeout(slideRestTimer);
  slideRestTimer = setTimeout(() => {
    slideRestTimer = 0;
    slideUntil = 0;
    probedSlideId = null;
    if (!m) return;
    flushSlide(false);
    if (shown2() && paneWant && print.kind === 'commas') paneBuild(false);
    dirty2 = dirty3 = true;
    request();
  }, 150);
  pendingSlide = { id, was, before };
  touch();
  dirty2 = dirty3 = true; request();
}
function flushSlide(moving = true) {
  if (!moving) slideUntil = 0;
  if (!pendingSlide) {
    if (!moving && layoutStale) ensureLayoutFresh();
    return null;
  }
  const ps = pendingSlide;
  pendingSlide = null;
  slideSettleFrames = 6;
  if (!shown2() && m.kind === 'H') {
    geoStale = true;
    movedAt = performance.now();
    if (!shown3() && moving) layoutStale = true;
    else { layoutStale = false; L = retarget(L, viewOf()); now3 = L; }
    if (sel.length === 2) refreshPreview();
    say();
    fluid.markDirty();
    dirty2 = dirty3 = true;
    if (paneWant && print.kind === 'commas') paneStale = true;
    return null;
  }
  const oldPicToDom = fluid.captureOldPicToDom();
  refresh(m);
  geoStale = false;
  if (fluidy()) fluid.ensureDomain(true, oldPicToDom);
  disc.namesMoved(); movedAt = performance.now();                          // (the copies move under their names: picked anew at rest)
  if (ps.was && ps.before && encode(m) !== ps.was) {
    probe = { id: ps.id, before: ps.before };
    probedSlideId = ps.id;
  }
  if (!shown3() && moving) layoutStale = true;
  else { layoutStale = false; L = retarget(L, viewOf()); now3 = L; }
  if (sel.length === 2) refreshPreview();
  say();
  fluid.markDirty();
  dirty2 = dirty3 = true;
  if (!shown2()) { if (paneWant && print.kind === 'commas') paneStale = true; return null; }
  return moving ? paneBuild(true) : null;
}
function cutNow() {
  flushSlide(false);
  ensureGeoFresh();
  ensureLayoutFresh();
  if (sel.length !== 2) return;
  finishMoves(); slid = null;
  aim.loose = true;
  const [x, y] = sel, before = { kind: m.kind, st: m.st, geo: m.geo };
  const oldPicToDom = fluid.captureOldPicToDom();
  let r;
  try { r = doCut(m, x, y); } catch (e) { say(String(e.message || e).replace(/^carve: /, ''), 'warn'); return; }
  // the commas stay where they are: their angles are read again in the new pants' frames
  try { print.theta = retie(before, m, print.theta); } catch { /* keep the angles */ }
  if (fluidy()) fluid.ensureDomain(true, oldPicToDom);
  const view = viewOf();
  phases = planCut(L, view, { x: keyOf(x), y: keyOf(y), id: r.id, toward: stage.eye ? stage.eye() : null }); phaseAt = 0;
  sel = []; pv = null;
  openCut = r.id;                                                         // (the toy: the new cut's card is the open one)
  buildCards();
  say(''); say();                                                         // (the new cut's tab and its two sliders say what was cut: no sentence about it, since his note of 16:58)
  paneBuild(false);
  address();
  fluid.markDirty();
  dirty2 = dirty3 = true; request();
}
function joinNow(id) {
  flushSlide(false);
  ensureGeoFresh();
  ensureLayoutFresh();
  finishMoves(); slid = null;
  aim.loose = true;
  const oldPicToDom = fluid.captureOldPicToDom();
  doJoin(m, id);
  if (fluidy()) fluid.ensureDomain(true, oldPicToDom);
  const view = viewOf();
  phases = planJoin(L, view, id); phaseAt = 0;
  sel = sel.filter((e) => !(e.c !== undefined && e.c === id));
  if (active === id) active = null;
  if (openCut === id) openCut = null;
  refreshPreview();
  buildCards(); say(''); say();
  paneBuild(false);
  address();
  fluid.markDirty();
  dirty2 = dirty3 = true; request();
}

// ---------------------------------------------------------------------------------------------------------------
// which surface
// The address holds what is on the screen (his ask, Sun 29 Nov 2026: "make sure that the URL encoded whatever I'm
// doing on the screen"): the surface and its cuts with their lengths and twists (encode), the print and how its
// commas are turned, where the pattern stands in its pane (v), where he looks at the figure from (eye), how the
// figure stands (g), what is chosen (s), and whether the cuts are drawn. What a fresh page would show anyway is left
// out, so that a fresh page's address stays short.
const EYE0 = { az: -0.32, el: 0.2, zoom: 1, roll: 0 };
/**
 * Is Decompose pressed on a page opened at an address that does not say? Where there is something of it to show: a
 * cut that was made (not a handle's waist, a mirror or a crown's neck, which are there from the start), or a feature
 * chosen. So an address written before Thu 3 Dec 2026 opens with its cuts' cards as it did, and a bare one stays bare.
 */
const madeCut = (c) => c.o === undefined && c.mir === undefined && c.crown === undefined;
const decByDefault = (model, chosen) => chosen || cutsOf(model).some(madeCut);
/** What the address says of Decompose: nothing where it is as a page opened there would have it. */
const decFlag = () => (decomposing === decByDefault(m, sel.length > 0) ? '' : 'dec=' + (decomposing ? 1 : 0));
const r3 = (x) => String(Math.round(x * 1e3) / 1e3);
let fresh = { key: '', v: '', g: '' };
/** What a page opened on the bare address of this shape would show: where its pattern stands, how its figure stands. */
function freshOf(base, tok) {
  if (fresh.key !== base) {
    let v = '';
    try { const d = decode(base); if (d) v = viewToken(d); } catch { /* then the view is written out */ }
    fresh = { key: base, v, g: layoutToken(build(viewOf()), tok.of) };
  }
  return fresh;
}
/** Do two view tokens say the same place? (The bare address rounds the lengths, so a fresh page's view is its own only to five places.) */
function sameView(a, b) {
  const x = a.split('_'), y = b.split('_');
  if (x.length !== y.length || (m.kind === 'H' && x[0] !== y[0])) return false;
  return x.every((t, i) => t === y[i] || Math.abs(Number(t) - Number(y[i])) < 5e-5);
}
function fullAddress() {
  ensureLayoutFresh();
  const base = encode(m), tok = endTokens(m), f = freshOf(base, tok), parts = [base];
  if (m.kind === 'H' && chartKind !== 'disc') parts.push('chart=' + chartKind);
  if (m.kind === 'S' && sphereChart !== 'globe') parts.push('chart=' + sphereChart);
  // (a flat surface's address names its chart where it is not the one it opens in: a frieze's strip, not its ring)
  if (m.kind === 'E' && activeEuclidChart() !== opensIn(euclidSubtype(m) || 'wallpaper')) parts.push('chart=' + activeEuclidChart());
  // (the print, always: an address that names none shows the print its reader wants, printWant. The simplified page
  // has one print it opens in, and says only another)
  if (!SIMPLE || print.kind !== defaultPrintOf(m)) parts.push('print=' + print.kind);
  if (marksOn() !== marksDefault()) parts.push('marks=' + (marksOn() ? 1 : 0));   // (the marks of the group: said only where they are not as the print has them)
  if (print.kind === 'jets' && fluid.getJetsLook() === 'fill') parts.push('jets=fill');   // (the Jets' even ink that stays: said only while it is on; flashes that fade are how they open)
  if (print.theta.some((t) => Math.abs(t) > 5e-4)) parts.push('a=' + print.theta.map((t) => String(Math.round(t * 1e4) / 1e4)).join('_'));
  const v = viewToken(m);
  if (v && !sameView(v, f.v)) parts.push('v=' + v);
  if (Math.abs(patZoom - 1) > 5e-4) parts.push('z=' + r3(patZoom));
  const e = stage.view;
  // (where the eye is: its azimuth, its elevation, the zoom; and a fourth number when the picture is turned about the
  // line of sight, which it could not be before 3 Dec 2026: gl3.js, S.view)
  const rolled = e && Math.abs(e.roll || 0) > 5e-4;
  if (e && (rolled || Math.abs(e.az - EYE0.az) > 5e-4 || Math.abs(e.el - EYE0.el) > 5e-4 || Math.abs(e.zoom - EYE0.zoom) > 5e-4)) parts.push('eye=' + (rolled ? [e.az, e.el, e.zoom, e.roll] : [e.az, e.el, e.zoom]).map(r3).join('_'));
  const g = layoutToken(L, tok.of);
  if (g && g !== f.g) parts.push('g=' + g);
  if (sel.length) parts.push('s=' + sel.map(tok.of).join(''));
  if (mainTab !== defaultTabOf(m)) parts.push('tab=' + mainTab);           // (a bare address has the pattern in front; of a bad orbifold, the surface)
  // (the simplified page has neither: Decompose always holds there, and it has no ⓘ)
  if (workEl) { const d = decFlag(); if (d) parts.push(d); const at = about ? about.token() : ''; if (at) parts.push('info=' + at); }
  if (toyAsked && toy) parts.push('toy=1');                                // (the page on one screen, where an address asked for it; the simplified page never is)
  if (zipView && zipView.isOpen()) parts.push('zip=' + zipView.pos());    // (Zip it up is open, with so many pairs zipped)
  if (unfView && unfView.isOpen()) parts.push('unf=' + r3(unfView.pos()));  // (Unfold is open: 0 the surface, 1 the pattern, the tile between)
  parts.push(...pathTokens(playCtrl.getPath()));                           // (Play's path, where it is not the page's own: play-path.js)
  if (playCtrl.getPlay() && playCtrl.getPlay().kind === 'go') parts.push('play=1');                    // (the slide that goes on is going: a page opened on this sets it going)
  return parts.join('&');
}
/** Is the page shown inside another (Spacesheep's viewer)? Then its own address is out of sight. */
const framed = (() => { try { return window.parent !== window; } catch { return true; } })();
let addrTimer = 0, addrLast = null;
/**
 * Write the address now. While the figure is still moving it waits: how the figure stands is part of it.
 * In a frame the address goes to the page around it as well: Spacesheep's viewer puts a frame's hash into its own
 * address bar when sent { type: 'ss-hash', hash } (and hands its own hash to the frame when a link is opened). It
 * takes letters, digits and _ . = % & / - only, so anything else (the * of a mirror) is sent as %XX.
 */
function address() {
  clearTimeout(addrTimer); addrTimer = 0;
  if (phases.length || glide) { addrTimer = setTimeout(address, 300); return; }
  const now = performance.now();
  if (pendingSlide || now < slideUntil) {
    addrTimer = setTimeout(address, Math.max(80, Math.ceil(slideUntil - now) + 20));
    return;
  }
  // Never fire synchronous history.replaceState() IPC mid-drag or mid-flick (causes 6-8 ms Safari handover spikes).
  if (disc && (disc.hasHand() || disc.moving())) {
    addrTimer = setTimeout(address, 250);
    return;
  }
  let a;
  try { a = fullAddress(); } catch { return; }
  if (a === addrLast) return;
  addrLast = a;
  try { history.replaceState(null, '', '#' + a); } catch { /* a sandboxed frame may refuse; the page works without */ }
  // (the simplified page: the full one opens on this very state, with Decompose pressed as it is here)
  // (... and in this very print, which the simplified page's own address leaves unsaid where it is the chainmail)
  if ($('full')) { const d = decFlag(); $('full').href = FULL + '#' + a + (/(^|&)print=/.test(a) ? '' : '&print=' + print.kind) + (d ? '&' + d : ''); }
  if (framed) { try { window.parent.postMessage({ type: 'ss-hash', hash: '#' + a.replace(/[^A-Za-z0-9_.=&/-]/g, (ch) => '%' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')) }, '*'); } catch { /* no page around this one that listens */ } }
}
/** ... or soon: while something is dragged, three times a second at most (browsers refuse more) */
function touch() { if (!addrTimer) addrTimer = setTimeout(address, 350); }
/** What an address says beyond the shape: the print, the eye, the figure, what is chosen. */
function lookOf(hash, model) {
  const q = new URLSearchParams(String(hash || '').replace(/^#/, '')), n = featuresOf(model).length;
  const a = (q.get('a') || '').split(/[,_]/).map(Number), eye = (q.get('eye') || '').split('_').map(Number);
  const zv = Number(q.get('z'));
  const lim = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const eSub = euclidSubtype(model);
  return {
    chart: chartOf(hash),
    euclidChart: eSub ? flatChartOf(hash, eSub) : null,
    zoom: Number.isFinite(zv) && zv > 0 ? clampPatZoom(zv, model.kind) : 1,
    sphereChart: sphereChartOf(hash),
    named: PRINTS.includes(q.get('print')),
    print: PRINTS.includes(q.get('print')) ? q.get('print') : null, theta: Array.from({ length: n }, (_, f) => (Number.isFinite(a[f]) ? a[f] : 0)),
    eye: (eye.length === 3 || eye.length === 4) && eye.every(Number.isFinite) ? { az: eye[0], el: lim(eye[1], -Math.PI / 2, Math.PI / 2), zoom: lim(eye[2], 0.45, 3.5), roll: eye.length === 4 ? eye[3] : 0 } : { ...EYE0 },
    g: q.get('g') || '', s: q.get('s') || '', tabNamed: q.has('tab'), tab: q.has('tab') ? (q.get('tab') === 'surface' ? 'surface' : 'pattern') : defaultTabOf(model),
    dec: q.has('dec') ? q.get('dec') !== '0' : decByDefault(model, !!q.get('s')), info: q.has('info') && q.get('info') !== '0' && q.get('info') !== '', infoAt: q.get('info') && q.get('info') !== '1' ? q.get('info') : null,
    zip: q.has('zip') && /^\d+$/.test(q.get('zip')) ? Number(q.get('zip')) : null,
    unf: q.has('unf') && q.get('unf') !== '' && Number.isFinite(Number(q.get('unf'))) ? lim(Number(q.get('unf')), 0, 1) : null,
    go: q.get('play') === '1',
    path: pathOf((k) => q.get(k)),
    marks: q.has('marks') ? q.get('marks') !== '0' : null,
    jets: q.get('jets') === 'fill' ? 'fill' : q.get('jets') === 'glow' ? 'glow' : null,
  };
}
/**
 * Open what an address names: the surface as it looked, and, where the address says play=1, the slide that goes on
 * (his note of Fri 4 Dec 2026: "the state of animation being playing, that should be part of the state that's
 * recorded in the URL"). Where less motion is asked for, or the pattern is not the picture in front, or the scissors
 * are on, nothing plays (goOn says so), and the address the page then writes no longer says play. In a tab that is
 * not seen the slide is set going all the same: its frames come when the tab is looked at.
 */
function openLook(model, hash) {
  const look = lookOf(hash, model);
  load(model, { look });
  if (look.go) goOn(true);
}
const commaSizeCache = new Map();
let commasBuiltFor = null, commasBuiltStyle = '';
function ensureCommas() {
  if (!m || m.kind === 'S' || m.kind === 'B') return;
  const style = styleOf();
  if (commasBuiltFor === m && commasBuiltStyle === style && print.polys && print.polys.length === feats.length) return;
  if (isMotif(style)) { const got = figuresFor(m, print.size, style); print.polys = got.polys; print.under = got.under; }
  else { print.polys = polysFor(m, print.size); print.under = null; }
  commasBuiltFor = m; commasBuiltStyle = style;
}
/** The figures of a crown's corners (they are no features of their own), in the print's figure. */
function layCorners(corners) {
  const style = styleOf();
  if (!isMotif(style)) { print.corner = corners.map((p, k) => kaleidoPolys(p, print.cornerSize[k] ?? CORNER_SIZE)); print.cornerUnder = null; return; }
  const got = corners.map((p, k) => cornerFigure(style, p, print.cornerSize[k] ?? CORNER_SIZE));
  print.corner = got.map((g) => g.polys); print.cornerUnder = got.map((g) => g.under);
}
/**
 * How large the print's figures are: as large as the features of the surface's default shape leave room for, and
 * then never resized. look: the surface is not in that shape now (an address, or a print picked later).
 */
function sizeFigures(look) {
  commasBuiltFor = null;
  print.polys = []; print.under = null; print.corner = []; print.cornerUnder = null;
  if (m.kind === 'S' || m.kind === 'B') { print.size = []; print.shift = []; print.cornerSize = []; return; }
  const style = styleOf(), sk = sigText(m) + '|' + style;
  let cachedSz = commaSizeCache.get(sk);
  if (!cachedSz) {
    const freshM = !look ? m : makeModel(sigOf(m));
    cachedSz = { size: sizesFor(freshM, style), cornerSize: cornerSizes(freshM, style), shift: [] };
    // (a print of motifs.js: the figure of a handle's end is slid along its waist to where it has room, placesFor)
    if (isMotif(style) && freshM.kind === 'H') { const at = placesFor(freshM, cachedSz.size, style, cachedSz.cornerSize); cachedSz.size = at.size; cachedSz.shift = at.shift; if (at.cornerSize) cachedSz.cornerSize = at.cornerSize; }
    if (commaSizeCache.size >= 64) commaSizeCache.clear();
    commaSizeCache.set(sk, cachedSz);
  }
  print.size = cachedSz.size;
  print.shift = cachedSz.shift || [];
  print.cornerSize = cachedSz.cornerSize;
}
/**
 * The angles the figures' frames are made with: the print's own (one per feature, kept through every Cut), and for a
 * print of motifs.js how far along its waist the figure of a handle's end was slid to have room (print.shift).
 */
function figureTheta() {
  if (!isMotif(print.kind) || !print.shift.some((s) => s)) return print.theta;
  return print.theta.map((t, i) => (t || 0) + (print.shift[i] || 0));
}
function load(model, { keepField = false, look = null, card = null } = {}) {
  fidelity.suppress(450);
  if (typeof fidelity.resetMetrics === 'function') fidelity.resetMetrics();
  fidelityLastZoom = look && Number.isFinite(look.zoom) && look.zoom > 0 ? look.zoom : 1;
  const jetsWere = marksHis !== null && !marksDefault();                   // (the Jets were up on the surface before this one)
  const curPlay = playCtrl.getPlay();
  const keepGo = !look && ((!!curPlay && curPlay.kind === 'go') || (keepField && playCtrl.isPausedForBad()));
  const keepUntil = !look && curPlay && curPlay.kind === 'go' ? curPlay.until : Infinity;
  const keepSpeed = !look && curPlay && curPlay.kind === 'go' && curPlay.customV ? curPlay.v : 0;
  endStreak();
  governor.resetWindow();
  governor.suppressMotionAdaptation(1500);
  chosenCard = card;
  pendingSlide = null;
  geoStale = false;
  layoutStale = false;
  probedSlideId = null;
  clearTimeout(slideRestTimer); slideRestTimer = 0; slideUntil = 0;
  collarFast = false; paneBuildAt = 0;
  bareFluidRimKey = ''; scStale = true; scOnlyLines = false; tagsSeeded = false;
  fluid.resetOnLoad();
  kagomeState = null; kagomeStateKey = ''; kgProbe.W = null; kgProbe.at = '';
  closePrintMenu(false);
  // (Play's path is a surface's: an address brings its own, another surface starts with the page's)
  if (look) playCtrl.setPath(look.path || null, true); else if (!m || sigText(m) !== sigText(model)) playCtrl.setPath(null, true);
  m = model;
  if (look && m.kind === 'H' && look.chart) chartKind = look.chart;
  if (look && m.kind === 'S' && look.sphereChart) sphereChart = look.sphereChart;
  if (m.kind === 'E') {
    const sub = euclidSubtype(m) || 'wallpaper';
    if (look && look.euclidChart) setActiveEuclidChart(look.euclidChart);
    riemannView = defaultRiemannView(sub);
    lastRiemannSubtype = sub;
    lpPanY = 0;
    if (disc.setEuclidSubtype) disc.setEuclidSubtype(sub);
    if (disc.setRiemannView) disc.setRiemannView(riemannView);
    if (disc.setLpPanY) disc.setLpPanY(0);
  }
  uhpAngle = m.kind === 'H' ? uhpAngleFor(m, chartKind) : 0;
  disc.kind = m.kind;
  syncLockY();
  // (a rosette's picture is fitted by its corners, so that all of it lies in the plane the page holds: a plane, no disc)
  disc.setCover(isRosette(m) ? ROSETTE_VIEW : 0);
  // Normalize high-order wallpapers (whose translation torus area exceeds 2222's area 4, e.g. *632 with area 24)
  // so their starting feature scale & fluid texel sharpness match 2222.
  let cellScale = 1;
  if (m.kind === 'E' && m.euclid && !isRosette(m) && !isFrieze(m)) {
    const em = modelOfEuclid(m.st);
    if (em && em.det > 4.01) cellScale = 2 / Math.sqrt(em.det);
  }
  disc.setCellScale(cellScale);
  disc.setChart(activeChart(), uhpAngle);
  if (m.kind === 'S') disc.setPeircePan(m.st.peircePan);
  patZoom = Math.max(patZoomMin(), look ? look.zoom : 1);
  if (disc.setZoom) disc.setZoom(patZoom);
  if (pane && pane.setZoom) pane.setZoom(patZoom, { sync: false });
  if (isRosette(m)) fenceFlat();                                          // (an address may say anything)
  syncChartUI();
  disc.stop(); stage.stop(); disc.resetNames(); home = ORIGIN.slice(); gone = [1, 0, 0, 0, 1, 0, 0, 0, 1]; trip = 0;
  aim.top = aim.bot = aim.loose = false; aim.travel = 0; aim.turns = 0; if (aims()) { const off = aimLook(); aim.top = Math.abs(off.top) < AIM.TOL; aim.bot = Math.abs(off.bot) < AIM.TOL; }   // (looked at only: nothing is moved while a surface loads)
  sel = []; pv = null; phases = []; phaseAt = 0; collarFor = ''; collar = null; active = null; glide = null; playCtrl.clearPlay(); probe = null; slid = null;
  syncGo();
  sub3Html = null; statusHtml = null; statusTone = ''; statusAuto = ''; cutBtnFlash = false; openCut = null;
  feats = featuresOf(m); featAt = new Map(feats.map((x) => [x.key, x])); print.corner = [];
  // (Zip it up has a button only where it has a step: his note, Fri 4 Dec 2026, "when zip it up has zero steps, I
  // should just not [show] that button". An address that opens the view on such a surface still opens it.)
  try { zipSteps = stepCountOf(patchOf(feats)); } catch { zipSteps = 1; }
  syncZipKey();
  if (unfOpenBtn) unfOpenBtn.hidden = !unfoldKey();                      // (Unfold: on the seventeen flat surfaces)
  // (the weave is told apart by the point features it parts: the cone points and the cusps, by number. And where the
  // surface is a polygon of mirrors, with cone points inside it or with none (model.js, mirrorDouble), by its corners
  // after them: his note of Fri 4 Dec 2026 on ∗2223, "if I turn on the weave, the weave is quite boring. Everything
  // is the same color. I think I want this to be different colors". A polygon with no cone point had nothing for a
  // band to part, and every band of it was gray. A corner is a point of the surface as a cone point is, and a band
  // that runs from one side of the polygon to another parts the corners in two: wv.cornerAt, by the corner's number.)
  {
    const pointy = feats.filter((x) => x.kind === 'cone' || x.kind === 'cusp'), cornery = feats.filter((x) => x.kind === 'corner' || x.kind === 'ideal-corner');
    wv.pointAt = new Map(pointy.map((x, j) => [x.i, j])); wv.cornerAt = new Map(cornery.map((x, j) => [x.corner, pointy.length + j]));
    wv.nF = pointy.length + cornery.length; wv.colors = pointy.concat(cornery).map((x) => x.color);
    wv.W = null; wv.at = null; wv.memo = new Map(); wv.born = new Map(); wv.loose = false; wv.last = null;
  }
  // the commas: as large as the cone points of the surface's default shape leave room for, and then never resized
  const n = feats.length;
  // (and a corner's print as large as the corners and cone points round it leave room for: his note of Fri 4 Dec 2026,
  // at ∗238, "commas seem to be overlapping"; commas.js, cornerFit. A crown's corners are no features: theirs apart.)
  print.theta = look ? look.theta : new Array(n).fill(0);
  // (an address that names a print: that print, and it is the print he wants from then on. Anything else, an address
  // that names none or a surface typed or picked: the print he wants, but a frieze that print cannot show is put
  // into the commas)
  // (a rosette has three prints, or one: anything else, named by an address or wanted from the surface before, gives
  // way to the print it opens in)
  if (look && look.named) { print.kind = noPrintOn(m, look.print) ? defaultPrintOf(m) : look.print; printWant = entryOf(look.print); }
  else print.kind = noPrintOn(m, printWant) ? defaultPrintOf(m) : isFrieze(m) && poorOnFrieze(printWant) ? FIGURE_PRINT : printWant;
  // (the figures of the print: as large as the features of the surface's default shape leave room for, and then
  // never resized; a corner's as large as the corners and cone points round it leave room for: his note of Fri 4 Dec
  // 2026, at *238, "commas seem to be overlapping"; commas.js, cornerFit. A crown's corners are no features: theirs apart.)
  sizeFigures(look);
  // (an address: its tab, and of a bad orbifold whose address names none, the Surface, put there by the page)
  if (look) { setMain(look.tab, true); setDecompose(look.dec, true); setInfo(look.info, true, look.infoAt); tabForBad = m.kind === 'B' && !look.tabNamed && look.tab === 'surface'; }
  // (the page had put a bad orbifold on the Surface: the first surface after it that is not bad, typed or picked,
  // has the Pattern in front again, unless he turned a tab himself meanwhile)
  else if (tabForBad && m.kind !== 'B') setMain('pattern', true);
  // (the Weave he wants, on a surface typed or picked or in an address that names no print: the Kagome weave where
  // it can be drawn clean, the Weave where it cannot: isWoven, above. An address that names either shows what it names.)
  if (!(look && look.named) && isWoven(print.kind)) print.kind = wovenKind();
  // (every feature has its cell, the ends of handles too: any surface can be shown in any of the prints)
  listed(print.kind);
  syncPrintUI();
  // (an address that names the Jets says which look they have: flashes unless it says jets=fill. Otherwise as it was.)
  if (look && (look.jets || (look.named && look.print === 'jets'))) fluid.setJetsLook(look.jets || 'glow', true);
  fluid.applyOnLoad();
  // (an address: the marks as it says, or as its print has them. A surface typed or picked: as he had them; but
  // where the Jets come up with it and were not up before, they come up bare, as when he picks them from the list)
  if (look) marksHis = typeof look.marks === 'boolean' ? look.marks : marksDefault();
  else if (marksHis === null) marksHis = marksDefault();
  else if (marksHis && !jetsWere && !marksDefault()) marksHis = false;
  syncMarksUI();
  // (from an address: the figure as it stood, and where he looked at it from)
  L = (look && look.g && layoutFrom(viewOf(), look.g, endTokens(m).end)) || build(viewOf()); now3 = L;
  if (!look) {
    const base0 = encode(m), tok0 = endTokens(m);
    fresh = { key: base0, v: viewToken(m), g: layoutToken(L, tok0.of) };
  }
  if (look) stage.view = { ...look.eye };
  draw3.first = true;
  // (the field holds the surface that is up, lit. The full page has no chips since Fri 4 Dec 2026: "Get rid of all the
  // previous orbifold symbols. Just have a text box". The simplified page keeps its four, and its field is out of
  // sight: there a chip that is up is the pressed one, and the field is empty.)
  const sig = sigText(m);
  let chip = false;
  for (const b of document.querySelectorAll('.chip')) { const on = b.dataset.sig === sig; b.setAttribute('aria-pressed', String(on)); chip = chip || on; }
  const field = $('custom-in');
  // (written with the star the page writes everywhere, ∗, as a typed s and the book's own symbols are)
  if (!keepField) field.value = chip ? '' : sig.replace(/\*/g, '∗');
  field.dataset.on = chip ? '0' : '1';
  { const pop = $('custom-pop'); pop.hidden = true; pop.textContent = ''; }   // (and its link, if it named a frieze, goes with it)
  buildCards(); $('status').innerHTML = '';
  if (about) about.refresh();
  // (and what was chosen)
  if (look && look.s) { const tok = endTokens(m); sel = [...look.s].map((ch) => tok.end(ch)).filter(Boolean).slice(-2); refreshPreview(); }
  say(); syncCards();
  paneBuild(false, true);
  // (Zip it up: open where the address says, and shut on a surface that an address brings without it. A view shut
  // here writes no address: the lines below do, when the other view has had its turn.)
  if (look && look.zip !== null) zipUp(look.zip, true); else if (zipView && zipView.isOpen()) hushed(() => zipView.close({ focus: false }));
  // (Unfold likewise: an address opens it where it says, standing still; a surface that is not flat has none)
  if (!(look && look.unf !== null && unfoldUp(look.unf, true)) && unfView && unfView.isOpen()) hushed(() => unfView.close({ focus: false }));
  if (keepGo && m.kind !== 'B' && shown2() && !decomposing && !still) {
    playCtrl.setPausedForBad(false);
    goOn(true, keepUntil, keepSpeed);
  } else {
    playCtrl.setPausedForBad(!!(keepGo && keepField && m.kind === 'B'));
    address();
    dirty2 = dirty3 = true; request();
  }
  if (skipLog) skipLog.onViewChange('orbifold');
  markViewSwitch();
  bookSync();                                                             // (the book's two arrows: gray where the list ends)
  schedulePlayWarm(420);
}
// (the simplified page's four surfaces; the full page has none of these)
for (const b of document.querySelectorAll('.chip')) b.addEventListener('click', () => load(makeModel(parseSignature(b.dataset.sig))));
// (the toy: a tap on a card that shows only its number opens that card, and chooses nothing)
$('cards').addEventListener('click', (ev) => {
  const card = toy && ev.target instanceof Element ? ev.target.closest('.card') : null;
  if (!card || card.dataset.open === '1') return;
  ev.preventDefault(); ev.stopPropagation();
  openCut = Number(card.dataset.cut); syncOpen();
}, true);
// ∞ in the field: the letter i turns into it as it is typed (and inf, pasted). (His ask, Tue 1 Dec 2026: "implement
// the "infinity" symbol (maybe with an easier way to enter it)": ∞ is Option-5 on a Mac, and on no key at all of a
// phone or a tablet. A small ∞ key stood at the field's end until Thu 3 Dec 2026, when he gave its place to the book
// that opens the famous ones: "the last icon should be instead of infinity symbol. I can get rid of it".)
// And the letter s turns into the ∗ of a mirror (his note, Thu 3 Dec 2026: "I should be able to use S instead of a
// star. So if I type S, it automatically convert it into asterisk, just like I converts to infinity"): a phone's
// keyboard has the * two layers down. The gray words in the empty field begin with the two letters at work (23i, 33s:
// "One of the examples highlighted in gray should be something using letter I. So people try it and they see").
// Since Sat 5 Dec 2026 the third of them is a rosette, 5. (his ask of that day: "Maybe it could just use the dot "."
// notation"): the dot is the one sign of the grammar that no other example would lead anyone to try.
function typeInfinity(field) {
  const v = field.value, w = v.replace(/infinity|inf/gi, '∞').replace(/i/gi, '∞').replace(/s/gi, '∗');
  if (w === v) return;
  const at = field.selectionStart, cut = at === null ? null : at - (v.slice(0, at).length - v.slice(0, at).replace(/infinity|inf/gi, '∞').length);
  field.value = w;
  if (cut !== null) { try { field.setSelectionRange(cut, cut); } catch { /* a field that has no caret */ } }
}
// The famous ones (his ask, Thu 3 Dec 2026: "it should be something that gives me a pops-up widget where I can browse
// to select the famous groups ... easy to use on the phone ... select a category and then drill down into finer
// categories ... If it's not implemented, leave it there and tree still have the entry for the not-implemented
// ones"; and Fri 4 Dec 2026: "redo the catalog button to get rid of words ... 2 tier rather than 3 tier depth. Top
// level category should look like a bag/collection of icons ... the list should just be just orbifold symbols";
// and that noon: "Get rid of all the previous orbifold symbols. Just have a text box, and then the only way to get
// orbifold is to type into the text box or to click the book icon at the end").
// The book at the field's end opens the sheet (famous.js): the kinds as bags, then one bag's groups on trays.
// Whether a group opens here is asked of the reader above, and one that does is put on the page as a typed
// surface is. The field then says it as the list writes it (ff∞, which the page's own order would write ∞ff).
const famous = $('famous') && $('famous-key') ? createFamous({ dialog: $('famous'), back: $('famous-back'), down: $('famous-down'), close: $('famous-close'), steps: $('famous-steps'), prev: $('famous-prev'), next: $('famous-next'), body: $('famous-body'), list: $('famous-list') }, {
  read: (ascii) => { const r = parseSignature(ascii); return r.orders ? { text: sigTextOf(r) } : { error: r.error || '' }; },
  current: () => (m ? sigText(m) : ''),
  onOpen: () => { closePrintMenu(false); closeViewsNote(false); hostFoot(); },
  from: $('famous-key'),
  onChoose: (e) => {
    const r = parseSignature(e.ascii);
    if (!r.orders) return;
    load(makeModel(r), { card: e.id });
    $('custom-in').value = e.sig;
    surfaceForBad();                                                       // (were one of the bad ones a key again)
  },
}) : null;
/** Something that has the arrow keys for itself: a tab, a menu and what opens it, a slider that is no field. */
const arrowsOwn = (el) => !!(el && typeof el.closest === 'function' && el.closest('[role="tab"], [role="tablist"], [role="menu"], [role="listbox"], [role="radiogroup"], [role="slider"], [aria-haspopup="menu"], [aria-haspopup="listbox"]'));
/** The famous orbifold before the page's (dir -1) or the next (1), in the book's order. True if there was one. */
function bookStep(dir) {
  if (!famous) return false;
  const e = famous.walk(dir);
  bookSync();
  return !!e;
}
// A step that is seen (an arrow of the page's head, the keyboard's arrows, a sweep across the head): the picture
// slides out, is changed for the next famous orbifold while it is out of sight, and slides in from the other side,
// blurred along the way by its speed (slide.js, slideThrough). His note of Sun 6 Dec 2026, 16:22: "I should be able
// to swipe left and go to the previous group ... and also have this nice, smooth sliding motion which ... has the
// entire thing sliding to the next". The picture is one live canvas, so there are not two side by side as in the
// book: one push, out and in. A step that comes while a push still goes ends it at once and is made at once, so
// that a held key leafs through as fast as it did. Where less motion is asked for nothing slides.
let bookSlide = null, bookSlides = 0, bookSwept = 0;
function bookGo(dir) {
  if (!famous) return false;
  const slot = $('slot-main'), win = $('win');
  if (bookSlide) { const s = bookSlide; bookSlide = null; s.cancel(); return bookStep(dir); }
  const w = famous.isWarm() ? famous.where() : null, width = slot ? slot.clientWidth : 0;
  if (still || !slot || !win || !width || document.hidden || !w || !(dir < 0 ? w.before : w.after)) return bookStep(dir);
  let swapped = false, xWas = 0;
  const g = document.getElementById('fn-slide-blur-g');
  const put = (x, sigma) => {
    slot.style.transform = x ? `translate3d(${x.toFixed(2)}px, 0, 0)` : '';
    slot.style.filter = sigma > 0 ? 'url(#fn-slide-blur)' : '';
    if (g) g.setAttribute('stdDeviation', `${sigma.toFixed(2)} 0`);
  };
  const swap = () => { if (!swapped) { swapped = true; bookStep(dir); } };
  win.dataset.sliding = '1';
  bookSlides++;
  const run = runSlide({
    width, ms: SLIDE.through, stall: SLIDE.stall, ease: (u) => Math.max(0, Math.min(1, u)),
    // (how far it has gone: out a width, then in a width; the jump from one side to the other is no speed)
    way: (p) => { const a = slideThrough(dir, width, p); return a.next ? 2 * width - Math.abs(a.x) : Math.abs(a.x); },
    place: (p, sigma) => { const a = slideThrough(dir, width, p); if (a.next) swap(); xWas = a.x; put(a.x, p >= 1 ? 0 : sigma); },
    done: () => { swap(); put(0, 0); delete win.dataset.sliding; if (bookSlide === run) bookSlide = null; },
  });
  bookSlide = run.running() ? run : null;
  void xWas;
  return true;
}
if (famous) {
  $('famous-key').addEventListener('click', () => famous.open());
  const prev = $('book-prev'), next = $('book-next');
  bookWalks = () => true;
  // (an arrow is gray where the list ends that way. The list is read when the page has a moment: until then both stand)
  bookSync = () => { if (!prev || !next || !famous.isWarm()) return; const w = famous.where(); prev.disabled = !w.before; next.disabled = !w.after; };
  if (prev) prev.addEventListener('click', () => bookGo(-1));
  if (next) next.addEventListener('click', () => bookGo(1));
  // (a finger that sweeps across the page's head goes to the next famous orbifold, or the one before, as a sweep
  //  across an open bag of the book does: to the left for the next. His note of Sun 6 Dec 2026, 16:22: "at the top,
  //  I have the left and right buttons. Maybe the swipe motion should also work". The head is the title's line, the
  //  line of the field and its keys, and the mark above them; not the picture, where a finger moves the pattern)
  {
    let t0 = null;
    const inHead = (el) => el instanceof Element && !!el.closest('.top, #ctrl-bar, .fps-row') && !el.closest('.sig-pad, .custom-pop');
    document.addEventListener('touchstart', (ev) => { t0 = ev.touches && ev.touches.length === 1 && inHead(ev.target) ? { x: ev.touches[0].clientX, y: ev.touches[0].clientY, t: performance.now() } : null; }, { passive: true });
    document.addEventListener('touchcancel', () => { t0 = null; }, { passive: true });
    document.addEventListener('touchend', (ev) => {
      const s = t0; t0 = null;
      if (!s || !ev.changedTouches || ev.changedTouches.length !== 1 || (ev.touches && ev.touches.length)) return;
      const dx = ev.changedTouches[0].clientX - s.x, dy = ev.changedTouches[0].clientY - s.y;
      if (Math.abs(dx) < SWIPE.far || Math.abs(dy) > SWIPE.slope * Math.abs(dx) || performance.now() - s.t > SWIPE.ms) return;
      if (bookGo(dx < 0 ? 1 : -1)) { bookSwept++; if (ev.cancelable) ev.preventDefault(); }
    }, { passive: false });
  }
  // Pre-build the catalog signature tree and 8 category bags only after >= 600 ms idle,
  // sliced 1 bag per idle turn (< 1.2 ms/slice) so active drags/fluid/blur are never stalled.
  {
    let warmTimer = 0;
    let warmIdleId = 0;
    let warmDone = false;
    const isWarmBusy = () => {
      const now = performance.now();
      const fluidActiveNow = !!(fluid && fluid.isRunning());
      const blurNow = paneOn && pane && pane.state().glInfo
        ? !!pane.state().glInfo.blurActive
        : !!(disc.blurInfo && disc.blurInfo().blurActive);
      const activePointer = activeAllPtrs.size > 0 || disc.hasHand() || disc.holding() || !!pendingSlide;
      if (fluidActiveNow || fstate.keepMoving || blurNow || activePointer || phases.length > 0 || !!glide || !!playCtrl.getPlay() || disc.moving() || loop.isActive()) {
        return true;
      }
      return (now - Math.max(movedAt, lastInputAt, lastActiveAt)) < 600;
    };
    const clearWarmSched = () => {
      if (warmTimer) { clearTimeout(warmTimer); warmTimer = 0; }
      if (warmIdleId && typeof cancelIdleCallback === 'function') { cancelIdleCallback(warmIdleId); warmIdleId = 0; }
    };
    const scheduleWarm = (delayMs) => {
      if (warmDone || !famous || famous.isOpen()) return;
      clearWarmSched();
      if (delayMs > 0) {
        warmTimer = setTimeout(() => { warmTimer = 0; scheduleWarm(0); }, delayMs);
        return;
      }
      const enqueue = () => {
        if (warmDone || !famous || famous.isOpen()) return;
        if (isWarmBusy()) { scheduleWarm(350); return; }
        later('famous.warm', () => {
          if (warmDone || !famous || famous.isOpen()) return;
          if (isWarmBusy()) { scheduleWarm(350); return; }
          const doneNow = famous.warmStep();
          if (famous.isWarm()) bookSync();
          if (doneNow) { warmDone = true; return; }
          scheduleWarm(0);
        }, 1.2);
      };
      if (typeof requestIdleCallback === 'function') {
        warmIdleId = requestIdleCallback(() => { warmIdleId = 0; enqueue(); }, { timeout: 250 });
      } else {
        warmTimer = setTimeout(() => { warmTimer = 0; enqueue(); }, 16);
      }
    };
    scheduleWarm(650);
  }
}
// Reliable Apple Pencil activation in the Orbifold Catalog (#famous) and #famous-key:
// On iPadOS Safari/Chrome, finger touch clicks normally, but Apple Pencil lowers catalog buttons (:active)
// on contact and slight tip jitter during lift or scroll-container arbitration suppresses the synthetic click.
if (famous && typeof document !== 'undefined') {
  const famousDlg = $('famous');
  const famousBody = $('famous-body');
  const CAT_SEL = '.famous-mini, .famous-sign:not(:disabled), .famous-tile, #famous-back, #famous-prev, #famous-next, #famous-key';
  const PEN_SLOP = 16;
  let penDown = null;
  let penSynth = false;
  let penRecent = null;
  document.addEventListener('pointerdown', (ev) => {
    penRecent = null;
    if (!ev.isPrimary || ev.pointerType !== 'pen') return;
    if (!(ev.target instanceof Element)) return;
    const isBackdrop = ev.target === famousDlg;
    const btn = isBackdrop ? famousDlg : ev.target.closest(CAT_SEL);
    if (!btn || (!isBackdrop && btn.disabled)) return;
    ev.preventDefault();
    penDown = {
      id: ev.pointerId,
      btn,
      isBackdrop,
      x: ev.clientX,
      y: ev.clientY,
      sx: famousBody ? famousBody.scrollLeft : 0,
      sy: famousBody ? famousBody.scrollTop : 0,
    };
  }, { capture: true, passive: false });
  const clearPen = (ev) => { if (penDown && ev.pointerId === penDown.id) penDown = null; };
  window.addEventListener('pointercancel', clearPen, { capture: true });
  window.addEventListener('pointerup', (ev) => {
    if (!penDown || ev.pointerId !== penDown.id) return;
    const d = penDown;
    penDown = null;
    const movedPx = Math.hypot(ev.clientX - d.x, ev.clientY - d.y);
    const scrolled = famousBody ? Math.hypot(famousBody.scrollLeft - d.sx, famousBody.scrollTop - d.sy) : 0;
    if (movedPx > PEN_SLOP || scrolled > 10) return;
    if (d.isBackdrop) {
      if (famous.isOpen()) {
        penRecent = { btn: d.btn, x: ev.clientX, y: ev.clientY, at: performance.now() };
        famous.close();
      }
      return;
    }
    if (!d.btn.isConnected || d.btn.disabled) return;
    penRecent = { btn: d.btn, x: ev.clientX, y: ev.clientY, at: performance.now() };
    penSynth = true;
    try { d.btn.click(); } finally { penSynth = false; }
  }, { capture: true });
  document.addEventListener('click', (ev) => {
    if (penSynth || !penRecent) return;
    const age = performance.now() - penRecent.at;
    if (age > 450) { penRecent = null; return; }
    if (ev.detail > 0 || ev.isTrusted) {
      const btn = ev.target instanceof Element ? ev.target.closest(CAT_SEL) : null;
      if (ev.target === penRecent.btn || btn === penRecent.btn || Math.hypot(ev.clientX - penRecent.x, ev.clientY - penRecent.y) <= 28) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        penRecent = null;
      }
    }
  }, { capture: true });
}
// The ⓘ's card (about.js): made here, where the page can put a surface up. It reads the surface that is up when it
// opens (aboutNow), and is told when another comes (load) or the scissors come or go (setDecompose). Browsing in it
// changes nothing on the page; "Show it" on a relative's card puts that surface up as the book does, and a bad
// orbifold's sound neighbours as the old card's keys did.
about = $('about') && infoBtn ? createAbout({ dialog: $('about'), back: $('about-back'), close: $('about-close'), body: $('about-body') }, {
  current: aboutNow,
  canShow: (id) => !!sigOfCard(id),
  onShow: (id) => {
    const r = sigOfCard(id);
    if (!r) return;
    load(makeModel(r), { card: id });
    $('custom-in').value = CARDS[id].sig;
    surfaceForBad();
  },
  onTry: (text) => { const r = parseSignature(text); if (r && r.orders) load(makeModel(r)); },
  onOpen: () => { closePrintMenu(false); closeViewsNote(false); hostFoot(); },
  onChange: () => { if (infoBtn) infoBtn.setAttribute('aria-expanded', String(about.isOpen())); if (m) address(); },
  from: infoBtn,
}) : null;
// A pen's tap is a tap, on every key of the page and on the ground round a sheet (his note of Sat 5 Dec 2026, 23:25:
// "When I click 'I' to get the information card, I should be able to get out of 'I' by clicking outside with the
// pen. Right now, clicking outside with a finger on my iPad dismisses the information card, but clicking with the
// pen does not. So normalize, more generally: the pen on an iPad should behave ... largely like the finger").
// The browser makes no click of a pen's tap when the tip slid a little on the glass on its way up, as a pencil's
// does; a finger's tap may slide further and is a click still. So a pen that comes down on a key, or on the ground
// round a sheet, and goes up within PEN_TAP px of that place, soon, with nothing scrolled under it, presses it: the
// page makes the click as the pen goes up, and the browser's own click, if one comes after all, is dropped (it would
// press the key twice, or shut the sheet the key had just opened). The catalog's keys had this already (above), and
// keep their own. Fields, lists and sliders are left to the browser. The two pictures take a pen as they take a
// finger (pattern-gestures.js, gl3.js), and count its way as how far it is from where it came down.
if (typeof document !== 'undefined' && typeof window !== 'undefined') {
  const KEY_SEL = 'button, [role="button"], [role="tab"], [role="option"], [role="menuitem"], [role="menuitemradio"], a[href], summary, label, input[type="checkbox"], input[type="radio"]';
  const PEN_TAP = 16, PEN_LONG = 800, PEN_ECHO = 450, PEN_NEAR = 28;
  let pen = null, echo = null, making = false, made = 0, dropped = 0;
  const offOf = (el) => !!el.disabled || el.getAttribute('aria-disabled') === 'true';
  /** How far everything round a key has been scrolled: a pen that scrolled a list did not tap it. */
  const scrolledBy = (el) => { let s = window.scrollX + window.scrollY; for (let e = el; e; e = e.parentElement) s += e.scrollLeft + e.scrollTop; return s; };
  document.addEventListener('pointerdown', (ev) => {
    pen = null; echo = null;
    if (ev.pointerType !== 'pen' || ev.isPrimary === false || ev.button > 0) return;
    const t = ev.target instanceof Element ? ev.target : null;
    if (!t || t.closest('#famous')) return;
    // (the ground round a sheet is the dialog itself: a tap there is a tap beside the sheet)
    const key = typeof HTMLDialogElement !== 'undefined' && t instanceof HTMLDialogElement ? t : t.closest(KEY_SEL);
    if (!key || offOf(key)) return;
    pen = { id: ev.pointerId, key, x: ev.clientX, y: ev.clientY, at: performance.now(), scroll: scrolledBy(key) };
  }, { capture: true, passive: true });
  window.addEventListener('pointercancel', (ev) => { if (pen && ev.pointerId === pen.id) pen = null; }, { capture: true, passive: true });
  window.addEventListener('pointerup', (ev) => {
    if (!pen || ev.pointerId !== pen.id) return;
    const d = pen;
    pen = null;
    if (Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > PEN_TAP || performance.now() - d.at > PEN_LONG) return;
    if (!d.key.isConnected || offOf(d.key) || scrolledBy(d.key) !== d.scroll) return;
    echo = { key: d.key, x: ev.clientX, y: ev.clientY, at: performance.now() };
    making = true; made++;
    try { d.key.click(); } finally { making = false; }
  }, { capture: true });
  document.addEventListener('click', (ev) => {
    if (making || !echo) return;
    if (performance.now() - echo.at > PEN_ECHO) { echo = null; return; }
    if (!(ev.isTrusted || ev.detail > 0)) return;
    const t = ev.target instanceof Element ? ev.target : null;
    if (t && t.closest('#famous')) return;
    if ((t && (t === echo.key || echo.key.contains(t))) || Math.hypot(ev.clientX - echo.x, ev.clientY - echo.y) <= PEN_NEAR) {
      ev.preventDefault(); ev.stopImmediatePropagation();
      echo = null; dropped++;
    }
  }, { capture: true });
  registerApi({ penTaps: () => ({ made, dropped }) });
}
// The field. It holds the surface that is up, lit; what is typed in it is put up as soon as it reads as a surface,
// and while it does not, the field is not lit and the line under it says why. A field that is entered offers its
// whole text, so that what is typed next takes its place (a second click puts the caret where it is wanted); Enter
// leaves it, which puts a phone's keyboard away; and a field left empty says the surface that is up again.
// On a touch screen the offer is made without a selection, and the signs are typed on the page's own pad (below).
// A bad orbifold goes to its Surface when the field is left with it, not while it is typed: 237 passes 2 and 23 on
// its way, both bad, and the page must not flip under the keys.
{
  const field = $('custom-in');
  let fresh = false;                                                       // (entered, and nothing done in it yet)
  let typed = false;                                                       // (a surface was typed in this visit)
  const whole = () => { try { field.setSelectionRange(0, field.value.length); } catch { /* a field that has no caret */ } };
  // The page's own keypad (sig-pad.js). His note of Sun 6 Dec 2026, 16:48: "Couple of times, I clicked something,
  // and it selected the text in the Orbifold editor and allowed me to do copy and cut. That's actually kinda
  // distracting. ... maybe instead of a keyboard, it pops up a user interface which is a reduced keyboard. So on the
  // computer, I can just enter using keys, but mobile, it pops up a selector where I can type with a new Orbifold
  // keyboard using just the Orbifold-relevant symbols. Numbers, O, F, dot, and star."
  // On a touch screen the field asks for no keyboard of the system's (inputmode none: a keyboard that is plugged in
  // types as ever) and selects nothing as it is entered: a selection is what brings the system's Copy and Cut. The
  // offer is made another way: the text stands "armed", dimmed, and the first sign typed takes its whole place, as
  // a selection's did; a tap in the field, or an arrow key, puts a caret there and the text is armed no more. A tap
  // in the field opens the pad. The last row has a key that hands the field to the system's keyboard for the visit.
  const pad = $('sig-pad'), coarse = typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: coarse)') : null;
  let armed = false;                                                       // (the first sign takes the whole text's place)
  let sysKeys = false;                                                     // (the system's keyboard, for this visit)
  let passing = false;                                                     // (the field is left and entered again by the page itself: not a visit's end)
  let padDown = 0;                                                         // (when a key of the pad was last pressed)
  const touchy = () => !!pad && !!coarse && coarse.matches;
  const setArmed = (on) => { armed = !!on; if (armed) field.dataset.armed = '1'; else delete field.dataset.armed; };
  const syncKeys = () => { if (pad) field.setAttribute('inputmode', touchy() && !sysKeys ? 'none' : 'text'); };
  const showPad = (on) => { if (!pad || pad.hidden === !on) return; if (on) hostFoot(); pad.hidden = !on; };
  const refocus = () => { passing = true; try { field.focus({ preventScroll: true }); } catch { field.focus(); } passing = false; };
  const endPad = () => { showPad(false); setArmed(false); if (sysKeys) { sysKeys = false; syncKeys(); } };
  // (the field is left by the pad's own doing: Done, a press elsewhere)
  const leaveField = () => { padDown = 0; if (document.activeElement === field) field.blur(); else endPad(); };
  if (pad) {
    const svg = (d) => `<svg viewBox="0 0 20 20" width="22" height="22" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
    const ART = {
      back: svg('<path d="M7.2 5h8.3A1.5 1.5 0 0 1 17 6.5v7a1.5 1.5 0 0 1-1.5 1.5H7.2L3 10z"/><path d="M9.6 8l4 4M13.6 8l-4 4"/>'),
      kbd: svg('<rect x="2.5" y="5" width="15" height="10" rx="2"/><path d="M5.6 8h.01M8.5 8h.01M11.5 8h.01M14.4 8h.01M5.6 10.4h.01M14.4 10.4h.01M8 12.5h4"/>'),
      done: svg('<path d="M4.5 10.5l3.5 3.5 7.5-8"/>'),
    };
    PAD_ROWS.forEach((row, i) => {
      const r = document.createElement('div');
      r.className = 'sig-row'; r.dataset.row = String(i);
      for (const k of row) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'sig-key'; b.dataset.pad = k.id; b.dataset.kind = k.kind; b.tabIndex = -1; b.setAttribute('aria-label', k.say);
        if (ART[k.id]) b.innerHTML = ART[k.id]; else b.textContent = k.show;
        r.append(b);
      }
      pad.append(r);
    });
    // (a press on the pad leaves the keyboard's focus, and the caret, in the field; where a browser moves the focus
    // all the same, the field's blur below sees that it was the pad and takes the focus back)
    pad.addEventListener('pointerdown', (ev) => { padDown = performance.now(); ev.preventDefault(); });
    pad.addEventListener('mousedown', (ev) => ev.preventDefault());
    pad.addEventListener('click', (ev) => {
      const b = ev.target instanceof Element ? ev.target.closest('.sig-key') : null, k = b ? padKey(b.dataset.pad) : null;
      if (!k) return;
      if (k.kind === 'done') { leaveField(); return; }
      if (k.kind === 'kbd') {
        // (left and entered again inside this press, which is what brings a phone's keyboard up)
        sysKeys = true; showPad(false); setArmed(false);
        passing = true; field.blur(); passing = false;
        syncKeys();
        refocus();
        return;
      }
      if (document.activeElement !== field) refocus();
      const r = padPress({ text: field.value, armed, start: field.selectionStart, end: field.selectionEnd }, k.id, field.maxLength > 0 ? field.maxLength : undefined);
      if (!r.did) return;
      field.value = r.text;
      try { field.setSelectionRange(r.caret, r.caret); } catch { /* a field that has no caret */ }
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    // (a tap in the field: one that enters it opens the pad; one in a field entered already puts a caret there)
    field.addEventListener('pointerdown', () => { if (document.activeElement === field) setArmed(false); });
    field.addEventListener('click', () => { if (touchy() && !sysKeys && document.activeElement === field) showPad(true); });
    // (a tap anywhere else leaves the field, and the pad goes with it. A drag does not: the picture can be slid and
    // the page scrolled with the pad up, as they can under the views' note)
    let padTap = null;
    document.addEventListener('pointerdown', (ev) => {
      padTap = null;
      if (pad.hidden || !(ev.target instanceof Element)) return;
      if (ev.target.closest('#sig-pad') || ev.target.closest('.custom-field')) return;
      padTap = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
    }, true);
    document.addEventListener('pointerup', (ev) => {
      const t = padTap; padTap = null;
      if (t && !pad.hidden && ev.pointerId === t.id && Math.hypot(ev.clientX - t.x, ev.clientY - t.y) < 8) leaveField();
    }, true);
    document.addEventListener('pointercancel', () => { padTap = null; }, true);
    if (coarse) { try { coarse.addEventListener('change', () => { if (!touchy()) { showPad(false); setArmed(false); } syncKeys(); }); } catch { /* an older browser: the field stays as it was made */ } }
    syncKeys();
  }
  field.addEventListener('input', () => {
    fresh = false;
    setArmed(false);
    typeInfinity(field);
    const r = parseSignature(field.value), pop = $('custom-pop');
    if (r.orders) { typed = true; load(makeModel(r), { keepField: true }); return; }
    field.dataset.on = '0';
    pop.hidden = !r.error; pop.textContent = r.error || '';
  });
  // (the press that enters the field also puts a caret where it points, after the field has the focus, and so undoes
  // the offer: it is made again once that press has been dealt with, and once more as the button comes up)
  field.addEventListener('focus', () => {
    if (passing) return;
    if (touchy()) {
      // (a touch screen: nothing is selected. The caret stands at the text's end, and the text is armed)
      fresh = false;
      const n = field.value.length;
      try { field.setSelectionRange(n, n); } catch { /* a field that has no caret */ }
      setArmed(n > 0);
      return;
    }
    fresh = true; whole(); setTimeout(() => { if (fresh && document.activeElement === field) whole(); }, 0);
  });
  field.addEventListener('mouseup', (ev) => { if (!fresh) return; fresh = false; ev.preventDefault(); whole(); });
  // (armed, text that comes in with no key pressed takes the whole text's place too, as a sign from the pad does: a
  // paste, a dictation, an autofill, a helper that types for the reader. It is put in here, by hand, since a
  // selection made at this point is not everywhere the one the insertion then uses)
  field.addEventListener('beforeinput', (ev) => {
    if (!armed || !ev.cancelable || ev.isComposing) return;
    const t = ev.inputType || '';
    let text = null;
    if (/^insert(Text|ReplacementText|FromPaste|FromDrop|FromYank)$/.test(t)) text = ev.data !== null && ev.data !== undefined ? ev.data : (ev.dataTransfer ? ev.dataTransfer.getData('text/plain') : null);
    else if (/^delete/.test(t)) text = '';
    if (text === null) return;
    ev.preventDefault();
    const max = field.maxLength > 0 ? field.maxLength : 32;
    field.value = String(text).replace(/[\r\n]+/g, '').slice(0, max);
    try { field.setSelectionRange(field.value.length, field.value.length); } catch { /* a field that has no caret */ }
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  field.addEventListener('keydown', (ev) => {
    fresh = false;
    if (ev.key === 'Enter') { ev.preventDefault(); field.blur(); return; }
    if (!armed) return;
    // (a keyboard that is plugged in, on a touch screen: armed, a sign or Delete takes the whole text, as any
    // text that comes in does (beforeinput, above); an arrow leaves the text as it stands)
    if (/^(Arrow|Home|End)/.test(ev.key)) setArmed(false);
  });
  field.addEventListener('blur', (ev) => {
    if (passing) return;
    // (a key of the pad took the focus, as some browsers let a press do: it is the field's still, and the visit goes
    // on. Not where the focus went to something else, a sheet that opened for one)
    if (pad && !pad.hidden && performance.now() - padDown < 600 && (!ev.relatedTarget || pad.contains(ev.relatedTarget))) { setTimeout(() => { if (!pad.hidden && document.activeElement !== field) refocus(); }, 0); return; }
    fresh = false;
    if (pad) endPad();
    playCtrl.setPausedForBad(false);
    if (typed) { typed = false; surfaceForBad(); }
    if (field.value.trim() || !m) return;
    field.value = sigText(m).replace(/\*/g, '∗'); field.dataset.on = '1';
    const pop = $('custom-pop'); pop.hidden = true; pop.textContent = '';
  });
}
$('cut').addEventListener('click', cutNow);
$('startover').addEventListener('click', () => load(makeModel(sigOf(m))));
$('reset3').addEventListener('click', () => { if (zipView && zipView.isOpen()) zipView.resetView(); else stage.resetView(); });
$('reset2').addEventListener('click', centre);
// Play's path. His note of Sun 6 Dec 2026, 18:41: "for the play, maybe add another interface, maybe like double click
// on the play button or long hold or something that's not obvious, which allows me to specify the play trajectory
// ... share it with people. It should be encoded in the URL." The key held for half a second (or pressed with the
// right button, or with the menu key) opens a card under it: a pace, the other way, on a wallpaper the closed line,
// and the link. The press that opened it does not start or stop Play.
/** The address to hand on: this picture, its path, and Play going. Inside a frame, the page's own home. */
function shareLink() {
  const parts = fullAddress().split('&').filter((w) => w && w !== 'play=1');
  parts.push('play=1');
  return (framed ? FULL : location.origin + location.pathname) + '#' + parts.join('&');
}
const pathPop = createPathPop({
  pop: $('path-pop'), key: $('go2'),
  getPath: () => playCtrl.getPath(),
  setPath: (p) => playCtrl.setPath(p),
  can: () => playCtrl.pathCan(),
  ticks: () => playCtrl.pathTicks(),
  ownDir: () => { const l = playCtrl.goLine(); return l && l.t ? Math.round(((Math.atan2(l.t[1], l.t[0]) * 180) / Math.PI + 360) % 360) : null; },
  link: shareLink,
  copy: (text) => navigator.clipboard.writeText(text),
});
if ($('go2')) {
  const key = $('go2');
  key.hidden = still;
  let holdTimer = 0, heldOpen = false;
  const openPath = () => { clearTimeout(holdTimer); holdTimer = 0; if (pathPop.isOpen()) return; hush(); pathPop.open(); };
  key.addEventListener('pointerdown', (ev) => {
    heldOpen = false;
    if (ev.button !== 0 || pathPop.isOpen()) return;
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => { holdTimer = 0; heldOpen = true; openPath(); }, PATH.hold);
  });
  const letGo = () => { clearTimeout(holdTimer); holdTimer = 0; };
  key.addEventListener('pointerup', letGo); key.addEventListener('pointerleave', letGo); key.addEventListener('pointercancel', letGo);
  key.addEventListener('contextmenu', (ev) => { ev.preventDefault(); heldOpen = ev.button === 0 || heldOpen; openPath(); });
  key.addEventListener('click', (ev) => {
    if (heldOpen) { heldOpen = false; ev.preventDefault(); return; }       // (the press that opened the card)
    hush(); goOn();
  });
}
// (a finger on the pattern does not stop the slide that goes on: handOnPlay, his note of Sun 6 Dec 2026, 16:01. Until
// then it did, as it catches a picture that coasts. A tap made while the slide goes on plays nothing, as before: the
// marks are on their way, and what it played would take the slide's place)
// (heard on the stage, which hands the pane's touches to the disc and lets them go no further: line "for (const type of ...")
// A finger that draws stops nothing (his note of Fri 4 Dec 2026: "if I press play, rotation should not stop once I
// start drawing. It should continue rotating"): in the Fluid print's Draw mode a finger on the pattern lays colour
// and moves nothing (disc.js, down: isPainting), so the slide goes on under it, and the button stops it.
stage2.addEventListener('pointerdown', (ev) => {
  if (ev.target !== $('c2') && ev.target !== p2El) return;
  const draws = fluid.isPainting() && !(ev.pointerType === 'mouse' && ev.button !== 0);
  const pl = playCtrl.getPlay();
  goCaught = !draws && !!pl && pl.kind === 'go';
}, { capture: true });
let printMenuOpen = false;
function printOpts() {
  return printMenuEl ? [...printMenuEl.querySelectorAll('.print-opt')] : [];
}
/**
 * The list offers the Jets, then the chainmail, the commas, the weave and pebbles (his note of Sat 5 Dec 2026,
 * 16:31: "rearrange it so jets is at the top, and I can get rid of the ... other one": the Fluid, which the Jets' own
 * pencil stands in for). Rings and Ripples left it on Wed 2 Dec 2026, the Fluid on Sat 5 Dec, the Pinwheels on Sun
 * 6 Dec (his note of 15:52: "Get rid of the pinwheels category. It's not that informative"); an address that names
 * one of them still shows it, and the list then has its name too. The Kagome weave left it that night as well, into
 * the Weave's entry (isWoven, above): it is never listed by its own name again.
 */
function listed(kind) {
  if (!PRINTS.includes(kind)) return;
  const entry = entryOf(kind);
  if (printMenuEl && !printOpts().some((b) => b.dataset.print === entry)) {
    const b = document.createElement('button');
    b.className = 'print-opt'; b.type = 'button'; b.setAttribute('role', 'menuitemradio');
    b.dataset.print = entry; b.setAttribute('aria-checked', 'false');
    const chk = document.createElement('span'); chk.className = 'print-chk'; chk.setAttribute('aria-hidden', 'true');
    const nm = document.createElement('span'); nm.className = 'print-name'; nm.textContent = entry[0].toUpperCase() + entry.slice(1);
    b.append(chk, nm);
    printMenuEl.appendChild(b);
  }
  if (printEl && ![...printEl.options].some((o) => o.value === kind)) {
    const o = document.createElement('option');
    o.value = kind; o.textContent = kind[0].toUpperCase() + kind.slice(1);
    printEl.appendChild(o);
  }
}
function syncPrintUI() {
  const isBad = !!m && m.kind === 'B';
  if (printEl) {
    if (printEl.value !== print.kind) printEl.value = print.kind;
    printEl.disabled = isBad;
  }
  if (printPickBtn) {
    printPickBtn.disabled = isBad;
    printPickBtn.title = isBad ? 'Bad orbifold: no pattern print' : 'The pattern drawn: choose another';
  }
  if (isBad) closePrintMenu(false);
  // (a rosette's list holds the prints it has, and no others; the Weave's entry is checked for either of its prints)
  for (const b of printOpts()) { b.setAttribute('aria-checked', String(b.dataset.print === entryOf(print.kind))); b.hidden = noPrintOn(m, b.dataset.print); }
  if (printEl) for (const o of printEl.options) { const off = noPrintOn(m, o.value); o.hidden = off; o.disabled = off; }
}
function openPrintMenu(focusItem = false) {
  if (!printMenuEl || !printPickBtn) return;
  closeViewsNote(false);
  listed(print.kind);
  syncPrintUI();
  printMenuOpen = true;
  printMenuEl.hidden = false;
  printPickBtn.setAttribute('aria-expanded', 'true');
  if (focusItem) {
    const opts = printOpts();
    const cur = opts.find((b) => b.getAttribute('aria-checked') === 'true') || opts[0];
    if (cur) { try { cur.focus({ preventScroll: true }); } catch { /* older browser */ } }
  }
}
function closePrintMenu(restoreFocus = false) {
  if (!printMenuOpen) return;
  printMenuOpen = false;
  if (printMenuEl) printMenuEl.hidden = true;
  if (printPickBtn) printPickBtn.setAttribute('aria-expanded', 'false');
  if (restoreFocus && printPickBtn) { try { printPickBtn.focus({ preventScroll: true }); } catch { /* older browser */ } }
}
/**
 * Another print: the pattern is drawn anew, where it stands. The Weave of the list is the Kagome weave where that can
 * be drawn and the Weave where it cannot (isWoven, above); `exact` asks for the very print named, as an address does.
 */
function setPrint(kind, exact = false) {
  if (!PRINTS.includes(kind)) return;
  fidelity.suppress(450);
  if (typeof fidelity.resetMetrics === 'function') fidelity.resetMetrics();
  printWant = entryOf(kind);                                               // (his own choice: it stays)
  endStreak();
  governor.resetWindow();
  governor.suppressMotionAdaptation(1500);
  const wasFluid = fluidy(), jetsWere = !marksDefault();
  if (noPrintOn(m, kind)) kind = defaultPrintOf(m);                         // (a rosette cannot be drawn in it)
  else if (isWoven(kind) && !exact) kind = wovenKind();
  print.kind = kind;
  if (figured(kind)) sizeFigures(true);                                    // (its own figure: laid anew, at the sizes that figure has)
  if (kind === 'kagome') evalKagomeStatus(true);
  listed(kind);
  syncPrintUI();
  collarFor = '';
  const isNowFluid = fluid.applyOnPrintChange(kind, wasFluid);
  // (the Jets come up where they were not: bare, his word of 4 Dec. Every other print comes up as the key stands)
  if (!jetsWere && !marksDefault() && marksOn()) { marksHis = false; syncMarksUI(); scStale = true; }
  playCtrl.refreshSpeed();
  say();
  if (!isNowFluid) paneBuild(false, true);
  address(); dirty2 = true; request();
  if (skipLog) skipLog.onViewChange('print');
  markViewSwitch();
}
if (printEl) printEl.addEventListener('change', (ev) => setPrint(ev.target.value));
if (printPickBtn && printMenuEl) {
  printPickBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    if (printMenuOpen) closePrintMenu(false); else openPrintMenu(true);
  });
  printPickBtn.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      if (!printMenuOpen) openPrintMenu(true);
    }
  });
  printMenuEl.addEventListener('click', (ev) => {
    const b = ev.target instanceof Element ? ev.target.closest('.print-opt') : null;
    if (!b) return;
    const k = b.dataset.print;
    closePrintMenu(true);
    if (k) setPrint(k);
  });
  printMenuEl.addEventListener('keydown', (ev) => {
    const opts = printOpts(), i = opts.indexOf(document.activeElement);
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closePrintMenu(true); }
    else if (ev.key === 'Tab') { closePrintMenu(false); }
    else if (ev.key === 'ArrowDown' && opts.length) { ev.preventDefault(); opts[(i + 1 + opts.length) % opts.length].focus(); }
    else if (ev.key === 'ArrowUp' && opts.length) { ev.preventDefault(); opts[(i - 1 + opts.length) % opts.length].focus(); }
    else if (ev.key === 'Home' && opts.length) { ev.preventDefault(); opts[0].focus(); }
    else if (ev.key === 'End' && opts.length) { ev.preventDefault(); opts[opts.length - 1].focus(); }
  });
}
// A pencil that hovers (his note, Sat 5 Dec 2026: "I have a pencil with hover, so if possible, it should detect the
// hover and ... incorporate it into the UI. So for instance, in the catalog browser, hovering over a button"). An iPad
// says its pointer is a finger, which cannot hover, so every look the stylesheet keeps for a pointer at rest over a
// key (@media (hover: hover)) was kept from the pencil too. The first time a pencil is seen over the page with its tip
// up, those rules are written once more for <html class="pen-hover">, and the class is on from then until a finger
// touches the glass (a finger leaves its last key "hovered" for good, which is why the rules are kept from it). So a
// tile of the catalog rises under the pencil before it is touched, a key of the bar lights, a row of the list of
// prints is marked. Over the two pictures, where a mouse shows by its pointer what a tap would do, the pencil has a
// small ring under its tip: wider and in the page's accent over what a tap would choose or turn, and a dot of the
// brush where it would paint. Nothing here is asked of a mouse or a finger beyond one test of what kind it is.
{
  const splitTop = (sel) => { const out = []; let depth = 0, from = 0; for (let i = 0; i < sel.length; i++) { const ch = sel[i]; if (ch === '(' || ch === '[') depth++; else if (ch === ')' || ch === ']') depth--; else if (ch === ',' && !depth) { out.push(sel.slice(from, i)); from = i + 1; } } out.push(sel.slice(from)); return out.map((x) => x.trim()).filter(Boolean); };
  let widened = false, penOn = false, ring = null, ringShown = false;
  /** Every rule kept for a pointer that can hover is given to the hovering pencil too. Once. How many were written. */
  const widen = () => {
    if (widened) return 0;
    widened = true;
    let n = 0;
    try {
      for (const sheet of document.styleSheets) {
        let rules = null;
        try { rules = sheet.cssRules; } catch { rules = null; }
        if (!rules) continue;
        for (let i = rules.length - 1; i >= 0; i--) {
          const r = rules[i];
          if (!r || !r.media || !r.cssRules || String(r.conditionText || r.media.mediaText || '').replace(/\s+/g, '') !== '(hover:hover)') continue;
          let at = i + 1;
          for (const inner of r.cssRules) {
            if (!inner.selectorText || !inner.style) continue;
            const sel = splitTop(inner.selectorText).map((x) => `html.pen-hover ${x}`).join(', ');
            try { sheet.insertRule(`${sel} { ${inner.style.cssText} }`, at); at++; n++; } catch { /* a rule this browser will not take twice */ }
          }
        }
      }
    } catch { /* a page whose stylesheet may not be read keeps its looks as they are */ }
    return n;
  };
  const setPen = (on) => { if (on === penOn) return; penOn = on; if (on) widen(); rootEl.classList.toggle('pen-hover', on); };
  const hideRing = () => { if (ring && ringShown) { ring.hidden = true; ringShown = false; } };
  const pictures = [$('c2'), p2El, $('c3')].filter(Boolean);
  document.addEventListener('pointermove', (ev) => {
    if (ev.pointerType !== 'pen') return;
    if (ev.buttons) { hideRing(); return; }                     // (the tip is down: what it does is seen)
    setPen(true);
    const t = ev.target;
    if (!pictures.includes(t)) { hideRing(); return; }
    if (!ring) { ring = document.createElement('div'); ring.className = 'pen-ring'; ring.setAttribute('aria-hidden', 'true'); ring.hidden = true; document.body.appendChild(ring); }
    const draws = t !== $('c3') && stage2 && (stage2.dataset.print === 'fluid' || stage2.dataset.print === 'jets') && stage2.dataset.fluidMode === 'draw';
    const act = t.style.cursor === 'pointer' ? 'tap' : draws ? 'draw' : '';
    if (ring.dataset.act !== act) ring.dataset.act = act;
    ring.style.transform = `translate(${ev.clientX}px, ${ev.clientY}px)`;
    if (!ringShown) { ring.hidden = false; ringShown = true; }
  }, { passive: true });
  document.addEventListener('pointerdown', (ev) => { hideRing(); if (ev.pointerType === 'touch') setPen(false); }, { passive: true, capture: true });
  document.addEventListener('pointerout', (ev) => { if (ev.pointerType === 'pen' && !ev.relatedTarget) hideRing(); }, { passive: true });
  window.addEventListener('blur', hideRing);
  registerApi({ penHover: () => ({ on: penOn, widened, ring: ringShown, act: ring ? ring.dataset.act || '' : '' }) });
}
// (an address typed or pasted into the bar, or handed down by the page around this one)
window.addEventListener('hashchange', () => {
  { const scr = parseSyncConfig(location.search, location.hash).screen; if (scr !== null) setScreenWatch(scr); }      // (sync=screen or sync=noscreen typed into the bar of an open page)
  { const tCfg = parseTierConfig('', location.hash); if (tCfg.explicit) holdTier(tCfg.mode === 'manual' ? tCfg.tier : 'auto'); }
  let h = location.hash.slice(1);
  try { h = decodeURIComponent(h); } catch { /* as it is */ }
  if (h === fullAddress()) return;
  const t = toyOf(location.hash);
  if (t !== null) { toyAsked = t; setToy(toyDue(), { quiet: true }); }
  const d = decode(location.hash);
  if (d) openLook(d, location.hash); else { const ch = m && m.kind === 'S' ? sphereChartOf(location.hash) : m && m.kind === 'E' ? flatChartOf(location.hash, euclidSubtype(m) || 'wallpaper') : chartOf(location.hash); if (ch !== activeChart()) setChart(ch, true); if (t !== null) address(); }
});
window.addEventListener('keydown', (ev) => {
  if ((ev.key === 'z' || ev.key === 'Z') && !ev.metaKey && !ev.ctrlKey && !ev.altKey && !isTypingTarget(document.activeElement) && !(famous && famous.isOpen()) && !infoUp()) {
    zKeyHeld = true;
  }
});
window.addEventListener('keyup', (ev) => { if (ev.key === 'z' || ev.key === 'Z') zKeyHeld = false; });
window.addEventListener('blur', () => { zKeyHeld = false; });
window.addEventListener('keydown', (ev) => {
  if ((famous && famous.isOpen()) || infoUp()) return;
  if (full && ev.key === 'Escape') { setFull(false); ev.preventDefault(); return; }
  // (Zip it up or Unfold is open in the Surface's box: Escape shuts it, and the two arrows step it, unless the
  // keyboard is in a field or the arrows are something's own. Every other key is the page's, as with no view open.
  // The keys pressed inside a view are its own: zipview.js, unfoldview.js.)
  if (zipView && zipView.isOpen() && !ev.metaKey && !ev.ctrlKey && !ev.altKey) {
    if (ev.key === 'Escape') { zipView.close(); ev.preventDefault(); return; }
    if ((ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') && !ev.shiftKey && !isTypingTarget(document.activeElement) && !arrowsOwn(document.activeElement)) { zipView.go(ev.key === 'ArrowRight' ? 1 : -1); ev.preventDefault(); return; }
  }
  if (unfView && unfView.isOpen() && !ev.metaKey && !ev.ctrlKey && !ev.altKey) {
    if (ev.key === 'Escape') { unfView.close(); ev.preventDefault(); return; }
    if ((ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') && !ev.shiftKey && !isTypingTarget(document.activeElement) && !arrowsOwn(document.activeElement)) { unfView.play(ev.key === 'ArrowRight' ? 'pattern' : 'surface'); ev.preventDefault(); return; }
  }
  if (ev.key === 'Escape') { if (printMenuOpen) { closePrintMenu(true); ev.preventDefault(); } else choose(null); return; }
  if (isTypingTarget(document.activeElement) || ev.metaKey || ev.ctrlKey || ev.altKey) return;
  // (the keyboard's left and right arrows: the famous orbifold before the page's, and the next, in the book's order.
  // His note of Sun 6 Dec 2026, 12:54: "the arrows left and right should go to next or previous symmetries from the
  // famous symmetries list". Where the arrows are something's own they stay its own: a field or a slider (above),
  // the two tabs, a menu. On the picture and on the 3D figure they slid and turned: that is with Shift now.)
  if ((ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') && !ev.shiftKey && bookWalks() && !arrowsOwn(document.activeElement)) { bookGo(ev.key === 'ArrowRight' ? 1 : -1); ev.preventDefault(); return; }
  if ((ev.key === 'c' || ev.key === 'C') && document.activeElement !== $('custom-in')) { if (!$('cut').disabled) cutNow(); return; }
  const surfActive = shown3() && (document.activeElement === $('c3') || (!both() && mainTab === 'surface'));
  if (ev.key === '+' || ev.key === '=') {
    if (surfActive) { if (stage.zoomBy) stage.zoomBy(1.2); }
    else if (shown2() && disc.zoomBy) disc.zoomBy(Math.log(1.2));
    else return;
    ev.preventDefault();
  } else if (ev.key === '-' || ev.key === '_') {
    if (surfActive) { if (stage.zoomBy) stage.zoomBy(1 / 1.2); }
    else if (shown2() && disc.zoomBy) disc.zoomBy(-Math.log(1.2));
    else return;
    ev.preventDefault();
  } else if (ev.key === '0' || ev.key === 'Home') {
    if (surfActive) stage.resetView();
    else if (shown2()) centre();
    else return;
    ev.preventDefault();
  }
});
if (typeof ResizeObserver === 'function') new ResizeObserver(() => { disc.invalidateSize(); fluid.invalidateSize(); fluid.markDirty(); dirty2 = true; request(); }).observe($('c2'));
// Where the two canvases lie on the page is kept from one use to the next (no layout is read while a hand moves), and
// read anew after a scroll, a resize, and when a hand comes down. What stands above them can grow with none of these:
// the row of chips takes another line after a Cut (on a phone the figure then lies 37 px lower, and the pointer over
// it was read that far off), a hint comes up under the box. Then too their places are read anew at their next use.
// Only what stands ABOVE a picture is watched, and only how tall it is. (The row of chips is as wide as its chips,
// and what the page says stands under the main picture: with the whole window watched, every new surface had the
// pattern's place read once more at the pointer's next move, a layout read the 120 Hz check counts.) A picture
// that changes its own size says so itself (disc.js, gl3.js).
if (typeof ResizeObserver === 'function') {
  const tall = new WeakMap();
  const shifted = new ResizeObserver((entries) => {
    let moved = false;
    for (const e of entries) {
      const h = Math.round(e.contentRect.height * 2) / 2;
      if (tall.get(e.target) === h) continue;
      if (tall.has(e.target)) moved = true;
      tall.set(e.target, h);
    }
    if (moved) { disc.invalidateRect(); stage.invalidateRect(); }
  });
  // (on the full page that is the title and the row of surfaces: the features stand under the picture there since
  // Thu 3 Dec 2026. On the simplified page they are still over the surface.)
  for (const el of [document.querySelector('header.top'), document.querySelector('.ctrl-bar'), $('pane3'), $('pane2'), workEl ? null : $('feats')]) if (el) shifted.observe(el);
}
function theme() {
  const dark = isDark();
  meterPal = dark
    ? { ink: '#ececf0', muted: '#9a9aa6', faint: '#6e6e7a', warn: '#f08a4b', bad: '#f46b6b', ok: '#5fd08a', screen: '#6aa9ff' }
    : { ink: '#1a1a1f', muted: '#62615a', faint: '#8a8a93', warn: '#c2500a', bad: '#c82333', ok: '#1f8a4c', screen: '#1d6fd8' };
  if (syncProbe) {            // (the mark that asks when a frame was shown is drawn one step from the page's own colour)
    let bg = null;
    try { for (const el of [document.body, rootEl]) { const c = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec(getComputedStyle(el).backgroundColor || ''); if (c && c[4] !== '0') { bg = c; break; } } } catch { bg = null; }
    if (bg) syncProbe.tint(Number(bg[1]), Number(bg[2]), Number(bg[3])); else syncProbe.tint(dark ? 16 : 250, dark ? 16 : 250, dark ? 18 : 248);
  }
  paintLatency(true);
  try { cutInkCached = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || (dark ? '#3cb8ab' : '#0f766e'); } catch { cutInkCached = dark ? '#3cb8ab' : '#0f766e'; }
  // (cut: the colour of the Cut button, for the loop it will pinch)
  stage.setTheme(dark ? { front: [0.42, 0.74, 0.7], back: [0.88, 0.78, 0.52], ink: [0.93, 0.93, 0.95], hi: [1.0, 0.84, 0.25], cut: [0.235, 0.722, 0.671] } : { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], ink: [0.13, 0.13, 0.16], hi: [1.0, 0.77, 0.0], cut: [0.03, 0.36, 0.33] });
  // (the two views in the Surface's box: Unfold's sheet has the figure's colours, set just above)
  if (zipView) zipView.theme();
  if (unfView) unfView.theme();
  fluid.markDirty();
  dirty2 = dirty3 = true; request();
}
if (mq) { if (mq.addEventListener) mq.addEventListener('change', theme); else if (mq.addListener) mq.addListener(theme); }
// (The notes, "What is drawn", stood at the foot of the page, and opened from the foot of the ⓘ's card, until his
// note of Sat 5 Dec 2026, 11:09: "Get rid of the what is drawn text at the bottom ... the what is drawn isn't needed
// anymore". What they said is kept beside the README, in WHAT-WAS-DRAWN.md.)
{
  // (clicking outside the print popover closes it)
  document.addEventListener('pointerdown', (ev) => {
    if (!(ev.target instanceof Element)) return;
    if (printMenuOpen && !ev.target.closest('#print-menu') && !ev.target.closest('#print-pick')) closePrintMenu(false);
  }, true);
}
if (decBtn) decBtn.addEventListener('click', () => setDecompose(!decomposing));
if (infoBtn) infoBtn.addEventListener('click', () => setInfo(true));

// ---------------------------------------------------------------------------------------------------------------
// Which picture is the main one (his ask, Wed 2 Dec 2026: "the Poincaré disk should be the main window, and I should
// have a tab to see the surface, maybe on the right somewhere"). The two tabs under the picture say (at its head
// until Thu 3 Dec 2026: "The "Pattern", and "Surface" selectors should be at the bottom"); the other picture stands
// small beside it on a wide screen while Decompose is pressed, and is not seen otherwise. The pictures themselves
// change places (each keeps its canvases, and what is drawn on them); Cut stands on the main one.
for (const b of document.querySelectorAll('.tab')) {
  b.addEventListener('click', () => setMain(b.dataset.tab));
  b.addEventListener('keydown', (ev) => { if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return; ev.preventDefault(); const next = mainTab === 'pattern' ? 'surface' : 'pattern'; setMain(next); const t = $('tab-' + next); if (t) t.focus(); });
}
/**
 * How tall the main picture may be: on a wide screen, as tall as leaves all of it in sight when the page opens (the
 * stylesheet takes --main-top, where the picture begins on the page). Read when the page opens and when the window
 * is resized, never while a hand moves anything; a row of chips that wraps after a Cut does not resize the picture.
 */
function fitMain() {
  if (!slotMain || full) return;
  const top = Math.round(slotMain.getBoundingClientRect().top + (window.scrollY || 0));
  if (fitMain.top === top) return;
  fitMain.top = top;
  rootEl.style.setProperty('--main-top', top + 'px');
  disc.invalidateSize(); disc.invalidateRect(); stage.invalidateRect(); fluid.invalidateSize();
  fluid.markDirty();
  dirty2 = dirty3 = true; request();
}
if (slotMain) window.addEventListener('resize', fitMain, { passive: true });
window.addEventListener('resize', sizeLatencyCanvas, { passive: true });
if (wideMq) { const on = () => { if (!shown3()) stage.stop(); disc.invalidateSize(); disc.invalidateRect(); stage.invalidateRect(); fluid.invalidateSize(); fluid.markDirty(); dirty2 = dirty3 = true; request(); }; if (wideMq.addEventListener) wideMq.addEventListener('change', on); else if (wideMq.addListener) wideMq.addListener(on); if (shortSideMq) { if (shortSideMq.addEventListener) shortSideMq.addEventListener('change', on); else if (shortSideMq.addListener) shortSideMq.addListener(on); } }

const coiTag = SIMPLE ? 'fn_simple' : 'fn_cut';
const coiCtrl = createIos120HzController({
  inCrossOriginFrame: framed,
  swUrl: './fenchel-nielsen-coi-sw.js',
  restoreKey: `${coiTag}_coi_restore_v1`,
  metaKey: `${coiTag}_coi_meta_v1`,
  autoRelockKey: 'fn_ios_auto_relock_v1',
  scopeHint: SIMPLE ? 'fenchel-nielsen-simple' : 'fenchel-nielsen-cut',
  beforeNavigate: () => { flushSlide(false); address(); },
  canAutoRelockNow: () => ({ tab: 'play', editingCustomInput: document.activeElement === $('custom-in') }),
});
loop.bindVisibility(document, {
  onHide: () => {
    coiCtrl.onVisibilityChange(true);
    endStreak();
    screenLink.pause();
  },
  onShow: () => {
    coiCtrl.onVisibilityChange(false);
    screenLink.resume();      // (a page out of sight lets the helper put its counters away)
    governor.resetWindow();
    paintAfterProbe();
  },
});

// (the toy: only where the address asks for it)
// (the screen's own count: where the address asks for it, or says not to; otherwise as this browser last had it)
{ let kept = false; try { kept = localStorage.getItem(SCREEN_KEY) === '1'; } catch { /* nothing kept */ } if (syncCfg.screen !== null) setScreenWatch(syncCfg.screen); else if (kept) setScreenWatch(true, { keep: false }); }
{ const asked = [toyOf(location.hash), toyOf(location.search)].find((t) => t !== null); toyAsked = asked === true; setToy(toyDue(), { quiet: true }); }
{ const on = () => setToy(toyDue(), { quiet: true }); if (phoneMq) { if (phoneMq.addEventListener) phoneMq.addEventListener('change', on); else if (phoneMq.addListener) phoneMq.addListener(on); } }
// (no address, or one that names no print: the page opens in the print it is at home in, the Jets; without WebGL2
// no fluid runs, and it opens in the chainmail as it did)
if (printWant === 'jets' && !chainGl) printWant = 'chain';
{ const d = decode(location.hash); if (d) openLook(d, location.hash); else load(makeModel([3, 3, 3, 3])); }
sizeLatencyCanvas();
fitMain();
theme();
coiCtrl.init();
if (!stage.ok) { $('hint3').classList.remove('dec-only'); $('hint3').textContent = 'This browser has no WebGL2: the surface cannot be drawn here.'; }
// (for the checks: the pattern as it stands, drawn once at the given level of the motion's detail (0 at rest to 1, and
// the tier of its resolution): what a moving frame is made of, held still to be looked at. With no motion given it is
// the sharp picture; with one (as buildFrameMotion makes them: { kind: 'H', X, open, frameT, taps }, and passes: 1 for
// the blur a fast frame gets) it is that picture with the shutter open along the motion. All of the picture is drawn,
// whichever way it moved last (a moving frame leaves out some of what lies behind). A line of the pattern is the same
// line at every level since Thu 3 Dec 2026, and tools/check.mjs holds that, and what the one-pass blur shows, with
// this. The next frame draws the picture as it is again, and what this draw cost is not counted as a frame's cost.)
function lodStill(lod = 0, tier = 0, motion = null) {
  if (!m || !shown2() || paneOn) return false;
  const was = [lodGov.lod, lodGov.drsTier, lodGov.hasDir, lodGov.jsEma];
  lodGov.lod = Math.max(0, Math.min(1, Number(lod) || 0)); lodGov.drsTier = tier === 2 ? 2 : tier === 1 ? 1 : 0; lodGov.hasDir = false;
  inLodStill = true;
  try { draw2(null, motion && motion.X ? { ...motion } : null); } finally { inLodStill = false; lodGov.lod = was[0]; lodGov.drsTier = was[1]; lodGov.hasDir = was[2]; lodGov.jsEma = was[3]; }
  dirty2 = true; request();
  return true;
}

// for the checks (tools/check.mjs) and performance harness (tools/perf/stepped-cost.mjs): modular window.fn surface
// (state().settling: the pattern's names are still to come up. A pattern out of sight is not drawn since 3 Dec 2026
// (the frame loop passes it over), so its names would be "to come" for as long as the Surface is in front: only a
// pattern that is shown can be settling. tools/check.mjs waits on this, and hung on a phone with the Surface in front.)
registerApi({
  perf: {
    summary: (n) => perf.summary(n),
    ring: (n) => perf.ring(n),
    reset: () => perf.reset(),
    config: (patch) => (patch ? perf.setConfig(patch) : perf.getConfig()),
    stages: () => perf.stageNames(),
    gls: () => perf.glContexts(),
    finishGl: (opts) => perf.finishGl(opts),
    tier: (next) => (next === undefined ? governor.snapshot() : holdTier(next)),
    playTrace,
    createDomTraceDrivers,
  },
  flags: {
    get: () => getFlags(),
    set: (patch) => setFlags(patch),
    reset: (opts) => resetFlags(opts),
    defs: () => flagDefs(),
    flag,
    define: defineFlag,
  },
  knobs: {
    get: () => getKnobs(),
    set: (patch) => setKnobs(patch),
    setOne: (name, val) => setKnob(name, val),
    force: (patch) => forceKnobs(patch),
    clearForced: (opts) => clearForcedKnobs(opts),
    defs: () => knobDefs(),
    knob,
    define: defineKnob,
  },
  loop: {
    stats: () => loop.stats(),
    stages: () => loop.stageNames(),
    request: (reason) => loop.request(reason),
    later: (k, fn, budgetMs) => loop.later(k, fn, budgetMs),
  },
});

registerApi(fluid.apiSlice());

registerApi({
  proto: protoStats,
  domainGL: () => (disc.domainGLStats ? disc.domainGLStats() : null),
  geoWorker: () => geoWorker.stats(),
  lodStill,
  kagome: () => (print.kind === 'kagome' && wv.picked ? wv.picked.map((p) => ({ color: p.color, classes: p.classes.map((c) => ({ ...c })) })) : null),
  kagomePile: () => (print.kind === 'kagome' && wv.pile ? wv.pile.map((g) => ({ color: g.color, over: g.over.slice() })) : null),
  kagomeStatus: () => ({ ...evalKagomeStatus(true) }),
  weave: () => (wv.W ? {
    kind: wv.W.kind,
    lmin: wv.W.lmin,
    loose: wv.loose,
    stale: wv.W.stale,
    classes: (wv.W.classes || []).map((c, k) => ({
      key: c.key,
      len: c.len,
      cut: c.cut,
      half: bandOf(wv.W, k).half,
      color: (wv.memo.shown && wv.memo.shown.get(c.key)) || wv.memo.get(c.key) || null,
      kind: wv.memo.get(c.key) || null,
      through: (wv.memo.fam && wv.memo.fam.get(c.key)) || 0,
      mirror: !!c.mirror,
    })),
    bands: (wv.W.bands || []).length,
  } : null),
  /**
   * What each class of the weave in sight parts, of the point features the weave tells by (cone points and cusps,
   * then a polygon's corners): { key, len, color, mirror, sep, side: [numbers of the features on the side away from
   * the first] }, or sep: null where nothing could be told; and `cross`: the keys of the classes of its own colour
   * that it crosses. null where there is no weave on the screen.
   */
  weaveParts: () => {
    if (!wv.W || !wv.last) return null;
    const { lines, pts, wit } = wv.last, seen = new Set(lines.map((l) => l.k)), out = [];
    const colourOf = (c) => (wv.memo.shown && wv.memo.shown.get(c.key)) || wv.memo.get(c.key) || null;
    wv.W.classes.forEach((c, k) => {
      if (!c || c.lost || !seen.has(k)) return;
      const part = wv.loose ? null : partOf(lines, k, pts, wv.nF, wit), side = [];
      if (part && part.sep) for (let f = 0; f < wv.nF; f++) if (part.mask >> f & 1) side.push(f);
      const cross = [];
      wv.W.classes.forEach((d, j) => { if (d && j !== k && !d.lost && seen.has(j) && colourOf(d) === colourOf(c) && crossOf(wv.W, c, d) === true) cross.push(d.key); });
      out.push({ key: c.key, len: c.len, color: colourOf(c), mirror: !!c.mirror, cut: c.cut, sep: part ? part.sep : null, side, cross });
    });
    return { nF: wv.nF, loose: wv.loose, colors: wv.colors.slice(), classes: out };
  },
});

registerApi({
  about: about ? {
    state: () => about.state(),
    go: (t, o) => about.go(t, o),
    back: () => about.back(),
    open: (t) => setInfo(true, false, t),
    close: () => setInfo(false),
    token: () => about.token(),
  } : null,
  famous: famous ? {
    open: () => famous.open(),
    close: () => famous.close(),
    back: () => famous.back(),
    step: (d) => famous.step(d),
    walk: (d) => bookStep(d),
    /** A step as an arrow of the head makes it (the picture slides), and how the slide stands. */
    slideStep: (d) => bookGo(d),
    sliding: () => ({ on: !!bookSlide, n: bookSlides, swept: bookSwept, x: (() => { const m = /translate3d\(([-\d.]+)px/.exec(($('slot-main') || {}).style ? $('slot-main').style.transform : ''); return m ? +m[1] : 0; })() }),
    where: () => famous.where(),
    go: (c, s) => famous.go(c, s),
    state: () => famous.state(),
    tree: () => {
      const t = famous.tree();
      return {
        n: t.n,
        live: t.live,
        cats: t.cats.map((c) => ({ id: c.id, n: c.n, live: c.live, subs: c.subs.map((s) => ({ id: s.id, n: s.n, live: s.live })) })),
        entries: t.entries.map((e) => ({ id: e.id, sig: e.sig, ascii: e.ascii, live: e.live, text: e.text, cat: e.cat, sub: e.sub })),
      };
    },
  } : null,
  zip: {
    open: (at = 0) => zipUp(at),
    close: () => { if (zipView) zipView.close(); },
    go: (d) => { if (zipView) zipView.go(d); },
    to: (k) => { if (zipView) zipView.to(k); },
    settle: () => { if (zipView) zipView.settle(); },
    reset: () => { if (zipView) zipView.resetView(); },
    state: () => (zipView ? zipView.state() : { open: false }),
  },
  unfold: {
    open: (at = null) => unfoldUp(at),
    close: () => { if (unfView) unfView.close(); },
    to: (j) => { if (unfView) unfView.to(j); },
    play: (dir) => { if (unfView) unfView.play(dir); },
    pause: () => { if (unfView) unfView.pause(); },
    probe: (p) => (unfView ? unfView.probe(p) : null),
    state: () => (unfView ? unfView.state() : { open: false }),
  },
});

registerApi({
  state: () => {
    const ks = evalKagomeStatus(true);
    return {
      sig: sigText(m),
      kind: m.kind,
      chart: activeChart(),
      uhpAngle,
      zoom: patZoom,
      feats: feats.map((x) => x.key),
      cuts: cutsOf(m),
      pieces: piecesOf(m),
      sel: sel.map(keyOf),
      moving: phases.length > 0 || !!glide || !!playCtrl.getPlay() || disc.moving() || (shown3() && stage.wheeling()),
      address: fullAddress(),
      gliding: glide ? glide.id : null,
      pane: paneOn,
      chainGL: disc.chainGL(),
      print: print.kind,
      zipSteps,
      unfold: unfoldKey(),
      prints: PRINTS.slice(),
      listed: printMenuEl ? printOpts().map((b) => b.dataset.print) : printEl ? [...printEl.options].map((o) => o.value) : [],
      kagomeOk: !!ks.ok,
      kagomeReason: ks.reason || null,
      fluidMode: fluid.getMode(),
      jetsLook: fluid.getJetsLook(),
      quality: qualityName(),
      meterFit: { px: meterFit.px, showGrade: meterFit.showGrade, slots: meterFit.slots },
      fluidActive: fluid.isActive(),
      main: mainTab,
      dec: decomposing,
      marksOn: marksOn(),
      info: infoUp(),
      infoAt: about ? about.token() : '',
      toy,
      full,
      open: (() => { const c = document.querySelector('#cards .card[data-open="1"]'); return c ? Number(c.dataset.cut) : null; })(),
      dark: isDark(),
      settling: shown2() && !isFluidBare() && disc.namesPending(),
      theta: print.theta.slice(),
      canCut: !$('cut').disabled,
    };
  },
  motion: {
    get: () => ({ ...motionPacer.snapshot(), draws: frameDrawCount, blurredDraws: blurredDrawCount, lastBlur: lastFrameBlurred }),
    set: (cfg) => { motionPacer.setConfig(cfg); if (stage.setMotion) stage.setMotion(cfg); dirty2 = true; request(); return motionPacer.snapshot(); },
    blurInfo: () => (paneOn && pane && pane.state().glInfo ? pane.state().glInfo : disc.blurInfo()),
    lod: () => ({
      ...protoStats,
      culledTrailing: protoStats.culledTrailing,
      reuseRatio: protoStats.reuseRatio,
      frames: protoStats.frames,
      reusedTiles: protoStats.reusedTiles,
      addedTiles: protoStats.addedTiles,
      evictedTiles: protoStats.evictedTiles,
      fullRebuilds: protoStats.fullRebuilds,
    }),
  },
  latency: {
    get: () => latencyMeter.stats(),
    reset: () => { latencyMeter.reset(); metaDirty = false; paintLatency(true); syncLatencyMeta(); },
  },
  sync: {
    get: () => {
      const st = syncStats();
      return {
        ...st,
        ahead: framesAhead(),
        probe: syncProbeOn,
        byShown: syncByShown(),
        canSee: !!syncProbe,
        screenHz: screenHz().hz,
        paceHz: screenHz().paceHz,
        mark: { ...syncMark(st, performance.now()), face: meterFace().text, hz: meterFace().hz },
      };
    },
    reset: () => { if (skipLog) skipLog.onSyncReset(); syncMon.reset(); fidelity.reset(); screenLink.reset(); syncSkipsSeen = 0; perfSkipsSeen = 0; paintLatency(true); syncLatencyMeta(); },
    /* (for a check: the line painted once as it would stand with these parts in it, for instance { skips: '16 skips',
       screens: "1 the screen's", sm: { ring: true } }, a count of the screen's own skips being what makes it longest;
       says how it was set. The next paint of the line as it is takes it away.) */
    paintAs: (as = {}) => { paintLatency(true, performance.now(), as); return { px: meterFit.px, showGrade: meterFit.showGrade, slots: meterFit.slots }; },
    skips: () => syncMon.skips(),
    /* (the screen's Hertz as the line has it, and the rate the pacer of the last frame went by; cheap: for a tool that asks ten times a second) */
    hz: () => ({ clock: syncMon.clockHz(), pace: syncSerial >= 0 ? paceOpts.hz : 0 }),
    /* (the frames after number `since`, each [number, frame time, due after the one before, the browser's time for it, handed over after]: for tools/sync-android.mjs) */
    frames: (since = -1) => syncMon.trace(since),
    set: (cfg = {}) => {
      let changed = false;
      if (cfg.ahead !== undefined) { setFramesAhead(!!cfg.ahead); changed = true; }
      if (cfg.probe !== undefined) { syncProbeOn = !!cfg.probe; if (syncProbe) syncProbe.set(syncProbeOn); changed = true; }
      /* (trust: the browser's times are the count, as in Chrome on Android) */
      if (cfg.trust !== undefined) { syncTrust = !!cfg.trust; changed = true; }
      if (changed) { syncMon.setTrust(syncByShown()); syncMon.reset(); syncSkipsSeen = 0; perfSkipsSeen = 0; paintLatency(true); syncLatencyMeta(); }
      /* (screen: true or false, or a helper's own port or address on this computer, which is not kept) */
      if (cfg.screen !== undefined) setScreenWatch(!!cfg.screen, { url: typeof cfg.screen === 'string' || typeof cfg.screen === 'number' ? cfg.screen : null, keep: cfg.keep !== false });
      return { ahead: framesAhead(), probe: syncProbeOn, byShown: syncByShown(), canSee: !!syncProbe, screen: screenLink.stats().asked };
    },
  },
});

skipLog = createSkipLogger({
  app: SIMPLE ? 'simple' : 'cut',
  defaultEndpoint: DEFAULT_TELEMETRY_ENDPOINT,
  search: INITIAL_SEARCH,
  hash: INITIAL_HASH,
  getSync: () => syncStats(),
  getSyncWindowMax: (sinceSerial) => syncMon.windowMax(sinceSerial),
  getLatency: () => latencyMeter.stats(),
  getPerfStages: () => perf.summary(180).stages,
  getFidelity: () => fidelity.get(),
  getGhostWindowMax: (sinceSerial) => fidelity.ghostWindowMax(sinceSerial),
  getGovernor: () => (governor ? governor.snapshot() : null),
  getMarkFace: () => meterFace().text,
  getPacer: () => (typeof motionPacer !== 'undefined' && motionPacer ? motionPacer.snapshot() : null),
  getFluidStats: () => (fluid && fluid.stats ? fluid.stats() : null),
  getBuildId: () => (typeof window !== 'undefined' && window.__FN_BUILD__ ? String(window.__FN_BUILD__) : ''),
  getAddressHash: () => (addrLast ? '#' + addrLast : (typeof location !== 'undefined' ? (location.hash || '') : '')),
  getView: () => ({
    sig: m ? sigText(m) : '',
    kind: m ? m.kind : '',
    print: print.kind,
    chart: m ? (m.kind === 'S' ? sphereChart : m.kind === 'H' ? chartKind : activeEuclidChart()) : '',
    mode: (unfView && unfView.isOpen()) ? 'unfold' : (zipView && zipView.isOpen()) ? 'zip' : full ? 'full' : (fluidy() ? fluid.getMode() : mainTab),
    jetsLook: print.kind === 'jets' ? (fluid.getJetsLook() || '') : '',
    zoom: patZoom,
    tier: governor ? governor.tier : 0,
    toy: !!toy,
    decomposing: !!decomposing,
    playing: !!(playCtrl.getPlay() && playCtrl.getPlay().kind === 'go'),
    url: typeof location !== 'undefined' ? (location.hash || '') : '',
  }),
  getDeviceClass: () => {
    const snap = governor ? governor.snapshot() : null;
    return (snap && snap.gpuClass) || '';
  },
  getGpuRenderer: () => {
    const snap = governor ? governor.snapshot() : null;
    return (snap && snap.renderer) || '';
  },
});
skipLog.attachGestureCapture({
  patternEl: $('c2'),
  surfaceEl: $('c3'),
  cardsEl: $('cards'),
  isPainting: () => fluid.isPainting(),
});
skipLog.onViewChange('init');

const reproRunner = createReproRunner({
  skipLog,
  search: INITIAL_SEARCH,
  hash: INITIAL_HASH,
  resetMetrics: () => {
    latencyMeter.reset();
    syncMon.reset();
    screenLink.reset();
    perf.reset();
    fidelity.reset();
    syncSkipsSeen = 0;
    perfSkipsSeen = 0;
    metaDirty = false;
    paintLatency(true);
    syncLatencyMeta();
  },
  getSync: () => syncStats(),
  getLatency: () => latencyMeter.stats(),
  getPerfSummary: (n) => perf.summary(n),
  getView: () => ({
    sig: m ? sigText(m) : '',
    print: print.kind,
    chart: activeChart(),
    playing: !!(playCtrl.getPlay() && playCtrl.getPlay().kind === 'go'),
    decomposing: !!decomposing,
  }),
  setDecompose: (on) => setDecompose(on),
  setMain: (tab) => setMain(tab),
  setPrint: (kind) => setPrint(kind, true),
  setChart: (kind) => setChart(kind),
  setJetsLook: (name) => fluid.setJetsLook(name),
  setPlay: (on) => goOn(!!on),
  getPatternEl: () => $('c2'),
  getSurfaceEl: () => $('c3'),
  getCardsEl: () => $('cards'),
  getPlayBtn: () => $('go2'),
});
reproRunner.init();

registerApi({
  fidelity: {
    get: () => fidelity.get(),
    mark: (now = performance.now()) => fidelityMark(fidelity.get(), now),
    reset: () => { fidelity.reset(); metaDirty = true; paintLatency(true); syncLatencyMeta(); },
    suppress: (ms = 350) => fidelity.suppress(ms),
    injectPop: (d = {}) => { fidelity.injectPop(d); metaDirty = true; paintLatency(true); syncLatencyMeta(); return fidelity.get(); },
    noteTransition: (k, d = {}) => fidelity.noteTransition(k, d),
    sampleCanvasPixels: (rgba, w, h, opts = {}) => fidelity.sampleCanvasPixels(rgba, w, h, opts),
  },
  skipLog: skipLog.api(),
  repro: reproRunner.api(),
  /** The top line: is it on the page, and put it there or away (as Command+D does). */
  topline: () => !toplineOff,
  setTopline: (on, keep = true) => setTopline(!!on, keep),
  choose: (k) => choose(k),
  setChart,
  setZoom,
  setPrint: (kind, listed = false) => setPrint(kind, !listed),            // (the very print named; `listed`: as the list's entry picks it)
  paintView: () => disc.paintView(),
  setMain,
  setDecompose,
  setInfo,
  setToy: (on) => { toyAsked = !!on; setToy(toyDue()); },
  /** The picture alone over the whole window, or the page again. screen: ask the browser for the screen itself too. */
  setFull: (on, screen = false) => setFull(on, { screen }),
  setJetsLook: (name) => fluid.setJetsLook(name),
  describe: () => describe(sigOf(m)),
  setTheme,
  setMarks: (on) => setMarks(on),
  names: () => disc.names(),
  marks: () => disc.marks(),
  nextView: () => stepView(),
  // (for the checks: the views' note as it stands)
  views: () => ({ open: viewsOpen, family: viewsNow().family, now: viewsNow().now, head: viewsHeadEl ? viewsHeadEl.textContent : '', rows: viewsRowsEl ? [...viewsRowsEl.children].map((b) => ({ id: b.dataset.view, name: (b.querySelector('.views-name') || {}).textContent || '', says: (b.querySelector('.views-says') || {}).textContent || '', on: b.getAttribute('aria-checked') === 'true', pic: !!b.querySelector('.views-ic svg') })) : [], drop: viewsNote ? (viewsNote.dataset.drop || '') : '', flip: viewsFlip(), sliding: viewsSlide !== 0, nowName: viewsNowName ? viewsNowName.textContent : '', nowSays: viewsNowSays ? viewsNowSays.textContent : '' }),
  marksShown: () => disc.marksShown(),
  commaStats: () => disc.commaStats(),
  /**
   * The figures of the print that is up, if it puts a figure round every feature (the commas, or a print of
   * motifs.js): each feature's colour, size and how far its figure was slid along its waist; and, on a surface of
   * the hyperbolic plane, the pairs of features whose figures' discs meet as the surface stands now (a figure
   * keeps within its disc: none meeting means no two figures touch).
   */
  figures: () => {
    if (!m || !figured(print.kind)) return null;
    ensureGeoFresh();
    const hyp = m.kind === 'H' && !m.st.elementary;
    const meeting = hyp ? discsMeeting(figureDiscs(m, print.size, figureTheta(), 3.6, print.cornerSize)) : [];
    return { print: print.kind, style: styleOf(), colors: feats.map((x) => x.color), kinds: feats.map((x) => x.kind), size: Array.from(print.size), shift: feats.map((_, i) => (isMotif(print.kind) && print.shift[i]) || 0), cornerSize: Array.from(print.cornerSize || []), meeting };
  },
  cut: cutNow,
  join: joinNow,
  show: showCut,
  shot,
  pane: () => (pane && paneOn ? pane.state() : null),
  usePane: (on) => { paneWant = !!on; paneBuild(false, true); dirty2 = true; request(); },
  paneApi: () => pane,
  layout: () => (ensureLayoutFresh(), L),
  stage,
  disc,
  scene: () => ensureScene(),
  /** A surface with an open funnel: does the picture stand aimed, and by how much is the nearest end of a closed geodesic off straight up (null on another surface)? */
  aim: () => ({ aims: aims(), top: aim.top, bot: aim.bot, loose: aim.loose, turns: aim.turns, off: aims() ? aimLook() : null }),
  model: () => m,
  collar: () => collar,
  home: () => home.slice(),
  play: () => playCtrl.playSummary(),
  playable: (x, y) => {
    const at = disc.toPoint(x, y), h = at ? playable(at.p, disc.unitAt(at.p)) : null;
    return h ? { kind: h.kind, total: h.total, swing: h.swing, d: h.d } : null;
  },
  goOn: (on, until, speed) => goOn(on, until, speed),
  path: { get: () => playCtrl.getPath(), set: (p) => playCtrl.setPath(p), can: () => playCtrl.pathCan(), ticks: () => playCtrl.pathTicks(), open: () => pathPop.open(), close: () => pathPop.close(), state: () => pathPop.state(), link: () => shareLink() },
  goLine: () => {
    const l = goLine();
    return l ? { len: l.len, F: l.F || null, t: l.t || null, axis: l.axis || null, spin: !!l.spin, pan: !!l.pan } : null;
  },
  gone: () => gone.slice(),
  trip: () => trip,
  place: () => apply(gone, ORIGIN),
  paneGap,
  times,
  coi: () => coiCtrl.getState(),
});

attachApi(window, 'fn');
