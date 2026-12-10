// model.js — one surface (hyperbolic, Euclidean, spherical, or bad), behind one set of verbs for the page.
//
//   const m = makeModel([3, 3, 3, 3]);          m.kind is 'H', 'E', 'S', or 'B'
//   makeModel({ orders: [3, 3], handles: 1 })   o33: a handle is two features, its ends o- and o+
//   makeModel('*532')                           spherical icosahedral mirror triangle
//   makeModel('o')                              flat torus (extended Euclidean)
//   makeModel('23')                             Thurston bad spindle orbifold
//   featuresOf(m)    the features in the order of their colours: [{ i, key, end, kind, name, color }]
//   cutsOf(m)        the cuts/sliders active on the surface, oldest first
//   piecesOf(m)      Contract E 3D piece descriptors: ball | plate | tube
//   canCutM / preview / doCut / doJoin, setLen / setTw / rangeOf, pan / shift / fence, encode / decode

import { I3, mul, inv, det, tx, rot, apply, frameToward, dist, fromDisc, posOf, tidy, matDiff, ORIGIN } from './hyp.js';
import {
  parseSignature, classifySignature, friezeOf, FRIEZES, FRIEZE_INFO,
  WALLPAPERS, WALLPAPER_INFO, wallpaperOf, costOf, chiOf, deficitOf,
  orderText, sigTextOf, sigTokenOf, COLORS, LETTERS,
  MAX_ORDER, MAX_CONES, MAX_FEATURES, MAX_CORNERS,
} from './signature.js';
import {
  defaultState, geometry, reposition, pieces, partOf, partKeys, setLength, setTwist, moveView, reroot,
  isHyperbolic, areaOf, cusped, funnelled, funnelAt, checkState, centreView, homeRoot, conePoint, tileHere, locate,
  isCross, isArc, isHalfFunnel, isElementary, isMirrorDouble, advanceStar238cPerm,
  LEN_MIN, LEN_MAX, LEN_FLOOR, LEN_CEIL,
} from './tree.js';
import { canCut, findArc, cut, join, CUT_LEN_MAX } from './carve.js';
import {
  isFlat, defaultFlat, piecesFlat, canCutFlat, findArcFlat, cutFlat, joinFlat,
  setLengthFlat, setTwistFlat, move, conePointFlat, modelOf, FLAT_LEN_MIN, FLAT_LEN_MAX,
} from './flat.js';
import {
  euclidKey, defaultEuclid, featuresEuclid, cutsEuclid, piecesEuclid,
  setLengthEuclid, setTwistEuclid, rangeEuclid, panEuclid, fenceEuclid, recentreEuclid,
  encodeEuclid, decodeEuclid, viewTokenEuclid, applyViewEuclid,
} from './euclidean.js';
import {
  sphereKey, defaultSphere, featuresSphere, piecesSphere,
  panSphere, stepSphere, recentreSphere, viewTokenSphere, applyViewSphere,
} from './sphere.js';
import { badSpec, defaultBad, featuresBad, piecesBad, badDiagram } from './bad.js';

export {
  parseSignature, classifySignature, friezeOf, FRIEZES, FRIEZE_INFO,
  WALLPAPERS, WALLPAPER_INFO, wallpaperOf, costOf, chiOf, deficitOf,
  orderText, sigTextOf, sigTokenOf, COLORS, LETTERS,
  MAX_ORDER, MAX_CONES, MAX_FEATURES, MAX_CORNERS,
  stepSphere, badDiagram, fenceEuclid,
};

/** Cuts are drawn in ink; they are told apart by their number. */
export const CUT_INK = '#22222a';

const SUB = '₀₁₂₃₄₅₆₇₈₉';
const subNum = (n) => String(n).split('').map((d) => SUB[Number(d)] || d).join('');

/** Normalize string, array, or parsed-signature input into a parsed signature object. */
function normalizeSig(sig) {
  if (typeof sig === 'string') {
    const r = parseSignature(sig);
    if (r.error !== undefined) throw new Error('makeModel: ' + (r.error || 'bad signature'));
    return r;
  }
  if (Array.isArray(sig)) return { orders: sig.slice(), handles: 0, mirrors: [] };
  if (sig && typeof sig === 'object') {
    return {
      orders: (sig.orders || []).slice(),
      handles: sig.handles || 0,
      mirrors: (sig.mirrors || []).map((c) => c.slice()),
      ...(sig.funnels ? { funnels: sig.funnels } : {}),
      ...(sig.cross ? { cross: sig.cross } : {}),
      ...(sig.halfFunnels ? { halfFunnels: sig.halfFunnels } : {}),
      ...(sig.trivial ? { trivial: true } : {}),
      ...(sig.bad ? { bad: true } : {}),
      ...(sig.frieze ? { frieze: sig.frieze } : {}),
      ...(sig.rosette ? { rosette: true } : {}),
      ...(sig.colorSym ? { colorSym: sig.colorSym } : {}),
      ...(sig.kind ? { kind: sig.kind } : {}),
    };
  }
  throw new Error('makeModel: expected a signature');
}

/**
 * A model of any orbifold signature across all four geometries:
 *   'H' — hyperbolic (tree.js: standard, crosscaps, mirror polygons, cone-crowns, two-border, half-funnels, elementary)
 *   'E' — Euclidean (2222 on flat.js untouched; 16 other wallpapers + 7 friezes on euclidean.js with euclid: true;
 *         and the rosettes n• and ∗n•, the groups that keep a point of the plane: st.rosette is their key)
 *   'S' — spherical (sphere.js: 14 famous + 7 axial families n=2..99 + bare sphere 1)
 *   'B' — Thurston bad orbifolds (bad.js: teardrops, bad spindles, bad mirrors & sub-2 cusps)
 */
/** Are two lists of pairs of pants the same, end for end? */
function samePants(a, b) {
  const end = (e) => (e.f !== undefined ? 'f' + e.f : e.k !== undefined ? 'k' + e.k : 'c' + e.c + (e.s !== undefined ? 's' + e.s : '')) + (e.twin ? 't' : '');
  const say = (pp) => pp.map((p) => p.map(end).join(' ')).join('|');
  return a.length === b.length && say(a) === say(b);
}

export function makeModel(sig) {
  const obj = normalizeSig(sig);
  const cls = classifySignature(obj);
  if (obj.bad || cls.kind === 'B') return { kind: 'B', st: defaultBad(obj), _rev: 0 };
  if (cls.kind === 'S') return { kind: 'S', st: defaultSphere(obj), _rev: 0 };
  if (cls.kind === 'E') {
    const H = obj.handles || 0, B = (obj.mirrors || []).length, F = obj.funnels || 0, X = obj.cross || 0, hf = obj.halfFunnels || 0;
    if (!H && !B && !F && !X && !hf && isFlat(obj.orders)) return { kind: 'E', st: defaultFlat(), _rev: 0 };
    return { kind: 'E', euclid: true, st: defaultEuclid(obj), _rev: 0 };
  }
  const st = defaultState(obj);
  st.home = st.root;                 // (the pair of pants it is built standing on: where Centre stands it again, recentre)
  if (!st.elementary) reroot(st);
  return { kind: 'H', st, geo: geometry(st), _rev: 0 };
}

export const refresh = (m) => { if (m.kind === 'H') m.geo = geometry(m.st); m._rev = (m._rev || 0) + 1; return m; };
export const refreshView = (m) => { if (m.kind === 'H') m.geo = m.geo ? reposition(m.geo, m.st) : geometry(m.st); return m; };
export const ordersOf = (m) => m.st.orders || [];
/** The corners of each mirror, in the order of the mirrors: [] for a mirror with none. */
const mirrorsIn = (st) => Array.from({ length: st.B || 0 }, (_, k) => ((st.crowns || [])[k] ? st.crowns[k].corners.map((j) => st.corners[j]) : []));
/** How many open funnels (they are the first of the state's mirrors). */
export const funnelsOf = (m) => (m.kind === 'H' ? m.st.F || 0 : 0);

export function sigOf(m) {
  if (m.kind === 'B') {
    return { orders: m.st.orders.slice(), handles: 0, mirrors: m.st.mirrors.map((c) => c.slice()), bad: true, kind: 'B' };
  }
  if (m.kind === 'S') {
    return {
      orders: m.st.orders.slice(),
      handles: 0,
      mirrors: m.st.mirrors.map((c) => c.slice()),
      ...(m.st.cross ? { cross: m.st.cross } : {}),
      ...(m.st.trivial ? { trivial: true } : {}),
      kind: 'S',
    };
  }
  if (m.kind === 'E') {
    if (!m.euclid) return { orders: m.st.orders.slice(), handles: 0, mirrors: [] };
    return {
      orders: m.st.orders.slice(),
      handles: m.st.handles || 0,
      mirrors: m.st.mirrors.map((c) => c.slice()),
      ...(m.st.cross ? { cross: m.st.cross } : {}),
      ...(m.st.frieze ? { frieze: m.st.frieze } : {}),
      ...(m.st.rosette ? { rosette: true } : {}),
      kind: 'E',
    };
  }
  const mirrors = mirrorsIn(m.st).slice(m.st.F || 0);
  return {
    orders: m.st.orders.slice(),
    handles: m.st.H || 0,
    mirrors,
    ...(m.st.F ? { funnels: m.st.F } : {}),
    ...(m.st.X ? { cross: m.st.X } : {}),
    ...(m.st.halfFunnels ? { halfFunnels: m.st.halfFunnels } : {}),
    ...(m.st.colorSym ? { colorSym: m.st.colorSym } : {}),
  };
}

export const sigText = (m) => sigTextOf(sigOf(m));
/** The signature as an address writes it: Spacesheep-safe [A-Za-z0-9_.*] (round-tripable by parseSignature). */
export const sigToken = (m) => sigTokenOf(sigOf(m));
export const nameOf = (m, f) => (LETTERS[f] || 'P') + orderText((m.st.orders || [])[f]);

/**
 * The features, in the order of their colours: cone points, handle ports (o- / o+), mirrors, funnels, crowns,
 * crosscaps, half-funnels, and (on mirror-double polygons / Euclidean / spherical / bad orbifolds) corners.
 * Each { i, key, end, kind, name, color }.
 */
export function featuresOf(m) {
  if (m.kind === 'B') return featuresBad(m.st);
  if (m.kind === 'S') return featuresSphere(m.st);
  if (m.kind === 'E' && m.euclid) return featuresEuclid(m.st);
  if (m.kind === 'E') {
    return m.st.orders.map((p, f) => ({
      i: f, key: 'f' + f, end: { f }, kind: 'cone', order: p,
      name: (LETTERS[f] || 'P') + orderText(p), color: COLORS[f % COLORS.length],
    }));
  }

  const st = m.st;
  const out = [];

  if (st.elementary) {
    if (st.elementary === 'ff') {
      out.push({ key: 'c1-', end: { c: 1, s: 0 }, kind: 'funnel', mir: 0, cut: 1, name: 'f₁' });
      out.push({ key: 'c1+', end: { c: 1, s: 1 }, kind: 'funnel', mir: 1, cut: 1, name: 'f₂' });
    } else if (st.elementary === 'f*') {
      // (funnelToo: the surface flares out from this one curve, and its funnel has no curve of its own. zipword.js
      // reads it: the funnel is a rim of the patch all the same)
      out.push({ key: 'c1', end: { c: 1 }, kind: 'mirror', mir: 0, cut: 1, name: '∗', funnelToo: true });
    } else {
      out.push({ key: 'c1', end: { c: 1 }, kind: 'cross', cross: 0, cut: 1, name: '×', funnelToo: true });
    }
    out.forEach((x, i) => { x.i = i; x.color = COLORS[i % COLORS.length]; });
    return out;
  }

  // Cone points & cusps
  st.orders.forEach((p, f) => {
    out.push({ key: 'f' + f, end: { f }, kind: p === Infinity ? 'cusp' : 'cone', order: p, name: (LETTERS[f] || 'P') + orderText(p) });
  });

  if (st.mirrorDouble) {
    // Individual corners (k0, k1, ...) — matches pattern.js rims() keys for mirrorDouble surfaces
    (st.corners || []).forEach((p, k) => {
      out.push({
        key: 'k' + k, end: { k },
        kind: p === Infinity ? 'ideal-corner' : 'corner',
        order: p, corner: k, name: '∗' + orderText(p),
        // (which mirror it lies on: ∗2∗3 has two mirrors with a corner each. zipword.js reads it)
        mirrorOf: Math.max(0, (st.crowns || []).findIndex((c) => c && (c.corners || []).includes(k))),
      });
    });
    if (st.mirrorDouble === 'half-funnel') {
      const hfs = Object.entries(st.cuts).filter(([, c]) => c.halfFunnel !== undefined).sort((a, b) => a[1].halfFunnel - b[1].halfFunnel);
      for (const [id, c] of hfs) {
        out.push({
          key: 'c' + id, end: { c: Number(id) }, kind: 'halfFunnel',
          halfFunnel: c.halfFunnel, cut: Number(id),
          name: '|' + (hfs.length > 1 ? subNum(c.halfFunnel + 1) : ''),
        });
      }
    } else if (st.mirrorDouble === 'two-border') {
      // 1-crown + 1 plain border (*, f, ×): c1 is the plain border rim
      const c1 = st.cuts[1];
      if (c1 && c1.crown === undefined) {
        if (c1.open) out.push({ key: 'c1', end: { c: 1 }, kind: 'funnel', mir: c1.mir, cut: 1, name: 'f' });
        else if (c1.mir !== undefined) out.push({ key: 'c1', end: { c: 1 }, kind: 'mirror', mir: c1.mir, cut: 1, name: '∗' });
        else if (c1.cross !== undefined) out.push({ key: 'c1', end: { c: 1 }, kind: 'cross', cross: c1.cross, cut: 1, name: '×' });
      }
    }
    out.forEach((x, i) => { x.i = i; x.color = COLORS[i % COLORS.length]; });
    return out;
  }

  // Standard hyperbolic surfaces: handle ports, mirrors/funnels/crowns, crosscaps
  const H = st.H || 0;
  const waists = Object.entries(st.cuts).filter(([, c]) => c.o !== undefined).sort((a, b) => a[1].o - b[1].o);
  for (const [id, c] of waists) {
    for (const s of [0, 1]) {
      out.push({
        key: 'c' + id + (s ? '+' : '-'), end: { c: Number(id), s }, kind: 'port',
        o: c.o, cut: Number(id), name: 'o' + (H > 1 ? subNum(c.o + 1) : '') + (s ? '⁺' : '⁻'),
      });
    }
  }
  const mirrors = Object.entries(st.cuts)
    .filter(([, c]) => c.mir !== undefined || c.crown !== undefined)
    .sort((a, b) => (a[1].mir ?? a[1].crown) - (b[1].mir ?? b[1].crown));
  const plain = mirrors.filter(([, c]) => c.mir !== undefined && !c.open).length;
  const flared = mirrors.filter(([, c]) => c.open).length;
  for (const [id, c] of mirrors) {
    if (c.open) {
      out.push({ key: 'c' + id, end: { c: Number(id) }, kind: 'funnel', mir: c.mir, cut: Number(id), name: 'f' + (flared > 1 ? subNum(mirrors.filter(([, q]) => q.open && q.mir <= c.mir).length) : '') });
    } else if (c.mir !== undefined) {
      out.push({ key: 'c' + id, end: { c: Number(id) }, kind: 'mirror', mir: c.mir, cut: Number(id), name: '∗' + (plain > 1 ? subNum(mirrors.filter(([, q]) => q.mir !== undefined && !q.open && q.mir <= c.mir).length) : '') });
    } else {
      out.push({ key: 'c' + id, end: { c: Number(id) }, kind: 'crown', crown: c.crown, cut: Number(id), corners: st.crowns[c.crown].corners.slice(), orders: st.crowns[c.crown].corners.map((j) => st.corners[j]), name: '∗' + st.crowns[c.crown].corners.map((j) => orderText(st.corners[j])).join('') });
    }
  }
  const crowns = out.filter((x) => x.kind === 'crown'), base = crowns.map((x) => x.name);
  crowns.forEach((x, i) => {
    if (base.filter((b) => b === base[i]).length > 1) {
      x.name = '∗' + subNum(base.slice(0, i + 1).filter((b) => b === base[i]).length) + base[i].slice(1);
    }
  });
  const crosses = Object.entries(st.cuts).filter(([, c]) => c.cross !== undefined).sort((a, b) => a[1].cross - b[1].cross);
  for (const [id, c] of crosses) {
    out.push({
      key: 'c' + id, end: { c: Number(id) }, kind: 'cross',
      cross: c.cross, cut: Number(id), name: '×' + (crosses.length > 1 ? subNum(c.cross + 1) : ''),
    });
  }
  out.forEach((x, i) => { x.i = i; x.color = COLORS[i % COLORS.length]; });
  return out;
}

/** Feature keys in feature order: cones (f), corners (k), then cut-backed features (c, o- before o+). */
const keyGroup = (s) => (s[0] === 'f' ? 0 : s[0] === 'k' ? 1 : 2);
const byFeature = (a, b) => {
  const ga = keyGroup(a), gb = keyGroup(b);
  if (ga !== gb) return ga - gb;
  return parseInt(a.slice(1), 10) - parseInt(b.slice(1), 10) || (a.endsWith('-') ? -1 : b.endsWith('-') ? 1 : 0);
};

export function cutsOf(m) {
  const rev = m._rev || 0;
  if (m._cutsCache && m._cutsRev === rev && m._cutsSt === m.st) return m._cutsCache;
  let res;
  if (m.kind === 'B' || m.kind === 'S') {
    res = [];
  } else if (m.kind === 'E') {
    if (m.euclid) res = cutsEuclid(m.st);
    else res = m.st.vis ? [{
      id: 1, len: m.st.len, tw: m.st.tw, born: m.st.vis,
      parts: [m.st.pair.slice().sort(), m.st.other.slice().sort()],
      sides: [m.st.pair.slice().sort().map((f) => 'f' + f), m.st.other.slice().sort().map((f) => 'f' + f)],
    }] : [];
  } else {
    const st = m.st;
    res = Object.entries(st.cuts).filter(([, c]) => c.vis).map(([id, c]) => {
      const cid = Number(id);
      let sides = partKeys(st, id).map((side) => side.sort(byFeature));
      if (st.elementary === 'ff') sides = [['c1-'], ['c1+']];
      else if (st.mirrorDouble === 'two-border' && c.crown !== undefined) {
        const cr = (st.crowns || []).filter(Boolean);
        if (cr.length >= 2) sides = [cr[0].corners.map((k) => 'k' + k), cr[1].corners.map((k) => 'k' + k)];
      }
      const twoCrown = st.mirrorDouble === 'two-border' && c.crown !== undefined;
      return {
        id: cid, len: c.len, tw: c.tw, born: c.vis,
        parts: partOf(st, id), sides,
        ...(c.o !== undefined ? { o: c.o } : {}),
        ...(c.mir !== undefined ? { mir: c.mir } : {}),
        ...(c.open ? { open: 1 } : {}),
        ...(c.cross !== undefined ? { cross: c.cross } : {}),
        ...(c.arc !== undefined ? { arc: c.arc } : {}),
        ...(c.halfFunnel !== undefined ? { halfFunnel: c.halfFunnel } : {}),
        ...(c.elementary ? { elementary: c.elementary } : {}),
        ...(c.crown !== undefined && !twoCrown ? { crown: c.crown, corners: st.crowns[c.crown].corners.map((j) => st.corners[j]) } : {}),
        ...(twoCrown ? { twoCrown: true } : {}),
      };
    }).sort((a, b) => a.born - b.born);
  }
  m._cutsCache = res;
  m._cutsRev = rev;
  m._cutsSt = m.st;
  return res;
}

/** Contract E 3D piece descriptors across all four geometries (ball | plate | tube). */
export function piecesOf(m) {
  if (m.kind === 'B') return piecesBad(m.st);
  if (m.kind === 'S') return piecesSphere(m.st);
  if (m.kind === 'E') return m.euclid ? piecesEuclid(m.st) : piecesFlat(m.st);

  const st = m.st;
  if (st.elementary) {
    const len = st.cuts[1].len;
    if (st.elementary === 'ff') return [{ ends: [], shape: 'tube', tube: { variant: 'hyperboloid', len, cutId: 1, flare: true, open: 2 } }];
    if (st.elementary === 'f*') return [{ ends: [], shape: 'tube', tube: { variant: 'annulus', len, cutId: 1, flare: true, mirrors: 1 } }];
    return [{ ends: [], shape: 'tube', tube: { variant: 'mobius', len, cutId: 1, flare: true } }];
  }
  if (st.mirrorDouble === 'poly') {
    const hasArcs = Object.values(st.cuts).some((c) => c.arc !== undefined);
    return [{ ends: [], shape: 'plate', plate: { corners: st.corners.slice(), arcs: hasArcs } }];
  }
  if (st.mirrorDouble === 'cone-crown') {
    const hasArcs = Object.values(st.cuts).some((c) => c.arc !== undefined);
    return [{ ends: [], shape: 'plate', plate: { corners: st.corners.slice(), interiorCones: [{ f: 0, order: st.orders[0] }], arcs: hasArcs } }];
  }
  if (st.mirrorDouble === 'half-funnel') {
    const hfCuts = Object.entries(st.cuts).filter(([, c]) => c.halfFunnel !== undefined).sort((a, b) => a[1].halfFunnel - b[1].halfFunnel);
    const hasArcs = Object.values(st.cuts).some((c) => c.arc !== undefined);
    return [{
      ends: [], shape: 'plate',
      plate: { corners: st.corners.slice(), halfFunnels: hfCuts.map(([id, c]) => ({ id: Number(id), len: c.len })), arcs: hasArcs },
    }];
  }
  if (st.mirrorDouble === 'two-border') {
    const crowns = (st.crowns || []).filter(Boolean);
    const len = st.cuts[1].len, tw = st.cuts[1].tw || 0;
    const c0 = crowns[0] ? crowns[0].corners.map((j) => st.corners[j]) : st.corners.slice();
    if (crowns.length >= 2) {
      const c1 = crowns[1].corners.map((j) => st.corners[j]);
      return [{ ends: [], shape: 'tube', tube: { variant: 'annulus', len, tw, cutId: 1, corners: c0, corners2: c1, mirrors: 2 } }];
    }
    if (st.X === 1) return [{ ends: [], shape: 'tube', tube: { variant: 'mobius', len, cutId: 1, corners: c0, mirror: true } }];
    if (st.F === 1) return [{ ends: [], shape: 'tube', tube: { variant: 'annulus', len, cutId: 1, corners: c0, flare: true, mirrors: 1 } }];
    return [{ ends: [], shape: 'tube', tube: { variant: 'annulus', len, cutId: 1, corners: c0, mirrors: 2 } }];
  }

  return pieces(st).list.filter((p) => !p.collar).map((p) => ({
    ends: p.ends.map((e) => (e.c !== undefined && isCross(st, e.c) ? { ...e, kind: 'cross' } : e)),
  }));
}

export function canCutM(m, x, y) {
  if (m.kind === 'B') return { ok: false, why: 'bad orbifolds have no geometric structure to cut' };
  if (m.kind === 'S') return { ok: false, why: 'spherical orbifolds are rigid: there is nothing to cut' };
  if (m.kind === 'E') {
    if (m.euclid) return { ok: false, why: m.st.frieze ? 'friezes are rigid strips: there is nothing to cut' : 'this flat surface has no pair-of-pants cut' };
    return canCutFlat(m.st, x, y);
  }
  return canCut(m.st, x, y);
}

/** What Cut would do with x and y: { ok, why } or { ok: true, a, b, line | (p, t), len }, in the picture's coordinates. */
export function preview(m, x, y) {
  const can = canCutM(m, x, y);
  if (!can.ok) return { ok: false, why: can.why };
  try {
    if (m.kind === 'E') {
      const A = findArcFlat(m.st, x, y), mid = [(A.a[0] + A.b[0]) / 2, (A.a[1] + A.b[1]) / 2], d = Math.hypot(A.b[0] - A.a[0], A.b[1] - A.a[1]);
      const t = [(A.b[0] - A.a[0]) / d, (A.b[1] - A.a[1]) / d], h = 1 / A.len;      // the waist lies half the pillow's height (2 / len) / 2 above the fold
      const r = { ok: !A.tooLong, a: A.a, b: A.b, len: A.len, p: [mid[0] - t[1] * h, mid[1] + t[0] * h, 1], t };
      if (A.tooLong) r.why = 'the cut round these two would be ' + A.len.toFixed(1) + ' long: more than this page goes to';
      return r;
    }
    const A = findArc(m.st, x, y, m.geo);
    // (an end that is a cusp: the arc is drawn on from its horocycle towards the ideal point, far enough to reach the rim of any picture)
    const on = (p, X) => { if (!X) return p; const k = Math.exp(-9), sh = Math.sinh(9); return [k * p[0] + sh * X[0], k * p[1] + sh * X[1], k * p[2] + sh * X[2]]; };
    const r = { ok: !A.tooLong, a: on(A.a, A.ax), b: on(A.b, A.bx), len: A.len, line: A.line };
    if (A.tooLong) r.why = 'the cut round these two would be ' + A.len.toFixed(1) + ' long: more than this page goes to (' + CUT_LEN_MAX + ')';
    return r;
  } catch (e) { return { ok: false, why: e.message.replace(/^carve: /, '') }; }
}

/** Make the cut. Returns { id, fresh }; throws with a reason when it cannot be made. */
export function doCut(m, x, y) {
  if (m.kind === 'B' || m.kind === 'S' || (m.kind === 'E' && m.euclid)) {
    throw new Error('doCut: ' + canCutM(m, x, y).why);
  }
  const r = m.kind === 'E' ? cutFlat(m.st, x, y) : cut(m.st, x, y);
  m.st = r.st;
  refresh(m);
  return { id: r.id, fresh: r.fresh };
}

export function doJoin(m, id) {
  if (m.kind === 'B' || m.kind === 'S' || (m.kind === 'E' && m.euclid)) return;
  m.st = m.kind === 'E' ? joinFlat(m.st) : join(m.st, id);
  refresh(m);
}

export function rangeOf(m) {
  if (m.kind === 'E') return m.euclid ? rangeEuclid(m.st) : { lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX };
  if (m.kind === 'H') return { lo: LEN_MIN, hi: LEN_MAX };
  return { lo: LEN_MIN, hi: LEN_MAX };
}

export function setLen(m, id, v, defer = false) {
  if (m.kind === 'B' || m.kind === 'S') return;
  m._rev = (m._rev || 0) + 1;
  if (m.kind === 'E') { if (m.euclid) setLengthEuclid(m.st, v); else setLengthFlat(m.st, v); return; }
  setLength(m.st, id, v);
  if (!defer) refresh(m);
}

export function setTw(m, id, v, defer = false) {
  if (m.kind === 'B' || m.kind === 'S') return;
  m._rev = (m._rev || 0) + 1;
  if (m.kind === 'E') { if (m.euclid) setTwistEuclid(m.st, v); else setTwistFlat(m.st, v); return; }
  setTwist(m.st, id, v);
  if (!defer) refresh(m);
}

const originHint = (m) => {
  const g = m.geo, h = g && g._originRel;
  if (!h || h.root !== m.st.root || !g.M || !g.M[h.root]) return null;
  return { y: h.y, par: h.par, M: mul(g.M[h.root], h.rel) };
};
const saveOriginHint = (m, t) => {
  const g = m.geo, r = m.st.root;
  if (!g || !t || !g.M || !g.M[r]) return;
  g._originRel = { y: t.y, par: t.par, rel: mul(inv(g.M[r]), t.M), root: r };
};

function advanceCam(m, S) {
  if (!m.geo) return;
  const c = tidy(mul(S, m.geo.cam || I3));
  if (c[8] > 50) {
    m.geo.camPrev = c;
    m.geo.cam = I3.slice();
    m.geo.camEpoch = (m.geo.camEpoch || 0) + 1;
  } else {
    m.geo.cam = c;
  }
  m.geo._expectedView = m.st.view.slice();
  m.geo._expectedRoot = m.st.root;
}

/** Slide the picture so that the point at `from` comes to `to` (disc, plane, or sphere coordinates). */
export function pan(m, from, to) {
  if (m.kind === 'B') return;
  if (m.kind === 'S') { panSphere(m.st, from, to); return; }
  if (m.kind === 'E') {
    if (m.euclid) { panEuclid(m.st, from, to); return; }
    m.st.view = mul(move(to[0] - from[0], to[1] - from[1]), m.st.view);
    return;
  }
  const a = fromDisc(from[0], from[1]), b = fromDisc(to[0], to[1]), d = dist(a, b);
  if (!(d > 1e-12)) return;
  if (!Number.isFinite(d) || !(a[2] >= 1) || !(b[2] >= 1)) return;         // (a point at or beyond the rim: no move)
  const F = frameToward(a, b), was = m.st.view, S = mul(mul(F, tx(d)), inv(F));
  moveView(m.st, S);
  if (!m.st.view.every(Number.isFinite)) { m.st.view = was; return; }
  refreshView(m);
  advanceCam(m, S);
}

/** Move the picture by a motion of the picture: what was at x comes to S x. */
export function shift(m, S) {
  if (m.kind !== 'H' || !S.every(Number.isFinite)) return;
  const was = m.st.view;
  moveView(m.st, S);
  if (!m.st.view.every(Number.isFinite)) { m.st.view = was; return; }
  refreshView(m);
  advanceCam(m, S);
}

/**
 * How deep into a cusp the middle of the picture may go: this far inside the cusp's horocycle of length 1.
 */
export const CUSP_DEPTH_MAX = 2;
/** Deeper UHP ceiling so scrolling vertically into a cusp (e.g. 24∞) climbs smoothly up the horn while remaining within fluid-cusp-gl range. */
export const CUSP_DEPTH_MAX_UHP = 5.5;

/**
 * Hold the picture's middle out of the depths of a cusp, open funnel, or frieze open band.
 */
export function fence(m, halfW = 2.35, halfH = 2.35) {
  if (m.kind === 'E' && m.euclid) return fenceEuclid(m.st, halfW, halfH) ? true : null;
  if (m.kind !== 'H' || !m.st.view.every(Number.isFinite)) return null;
  if (funnelled(m.st)) {
    // (in a funnel: slid straight back towards its cuff, to FUNNEL_DEPTH_MAX from it)
    const fa = funnelAt(m.geo, ORIGIN, originHint(m));
    if (fa && fa.t) saveOriginHint(m, fa.t);
    if (fa && fa.depth > FUNNEL_DEPTH_MAX) {
      const phi = Math.atan2(fa.n[1], fa.n[0]), C = mul(mul(rot(phi), tx(-(fa.depth - FUNNEL_DEPTH_MAX))), rot(-phi));
      const was = m.st.view;
      moveView(m.st, C);
      if (!m.st.view.every(Number.isFinite)) { m.st.view = was; return null; }
      refreshView(m);
      advanceCam(m, C);
      return C;
    }
    if (fa) return null;
  }
  if (!cusped(m.st)) return null;
  const t = tileHere(m.geo, originHint(m));
  if (!t) return null;
  saveOriginHint(m, t);
  const H = m.geo.hex[t.y];
  for (let i = 0; i < 3; i++) {
    if (H.end[i].kind !== 'cusp') continue;
    const X = apply(t.M, H.end[i].X), depth = -Math.log(X[2]);
    if (!(depth > CUSP_DEPTH_MAX)) continue;
    const phi = Math.atan2(X[1], X[0]), C = mul(mul(rot(phi), tx(depth - CUSP_DEPTH_MAX)), rot(-phi));
    const was = m.st.view;
    moveView(m.st, C);
    if (!m.st.view.every(Number.isFinite)) { m.st.view = was; return null; }
    refreshView(m);
    advanceCam(m, C);
    return C;
  }
  return null;
}

export const FUNNEL_DEPTH_MAX = 1.5;

export function funnelDepth(m) {
  if (m.kind !== 'H' || !funnelled(m.st) || !m.st.view.every(Number.isFinite)) return -Infinity;
  const fa = funnelAt(m.geo, ORIGIN, originHint(m));
  if (fa && fa.t) saveOriginHint(m, fa.t);
  return fa ? fa.depth : -Infinity;
}

export function placed(m) {
  if (m.kind !== 'H') return true;
  if (!m.st.view.every(Number.isFinite)) return false;
  if (m.st.elementary) return true;
  const t = tileHere(m.geo, originHint(m));
  if (t) { saveOriginHint(m, t); return true; }
  if (!funnelled(m.st)) return false;
  const fa = funnelAt(m.geo, ORIGIN, originHint(m));
  if (fa && fa.t) saveOriginHint(m, fa.t);
  return !!fa;
}

export function cuspDepth(m) {
  if (m.kind !== 'H' || !cusped(m.st) || !m.st.view.every(Number.isFinite)) return -Infinity;
  const t = tileHere(m.geo, originHint(m));
  if (!t) return -Infinity;
  saveOriginHint(m, t);
  const H = m.geo.hex[t.y];
  let deep = -Infinity;
  for (let i = 0; i < 3; i++) if (H.end[i].kind === 'cusp') deep = Math.max(deep, -Math.log(apply(t.M, H.end[i].X)[2]));
  return deep;
}

export function settle(m) {
  if (m.kind === 'H' && !m.st.elementary) {
    reroot(m.st, m.geo);
    refreshView(m);
    if (m.geo) { m.geo._expectedView = m.st.view.slice(); m.geo._expectedRoot = m.st.root; }
  }
}

/**
 * Tell the picture as it is from the pair of pants `root`, laid as `view`: other numbers for the same picture. It is
 * done only if that is the picture as it now is: the tile the page stands on is then found again, the same tile in
 * the same place (to eps), told from the new one. True if it was done; if not, nothing has changed.
 * (page.js, the slide that goes on: after each length of its closed geodesic the picture is the one it set out as,
 * and is told again by the numbers it had then. A slide is made a step at a time, and what a step is off by grows
 * e-fold with every unit of length that follows: left to add up, the pattern had left its line after some 35 units,
 * a minute and a quarter, and where there are cusps the slide then ran into one and stopped. His note of Fri 4 Dec
 * 2026: "when I press the play button, it stops after like a minute".)
 * The picture does not move, so what goes by the picture stays as it is: geo.cam, by which the tiles in sight are kept.
 * eps: one picture told two ways agrees with itself as far as the tiling's own numbers do. After one length of a slide
 * that was 1e-14 to 2e-9 on the surfaces as they open, and up to 3e-6 with the cuffs at their longest (o33, both 7
 * long); 1e-4 leaves that thirty times over, and is still a step no screen shows (a fiftieth of a pixel in a disc 450
 * px in radius). No other copy of a tile lies that near: it would take a cone point of an order in the thousands.
 */
export function restand(m, view, root, eps = 1e-4) {
  if (m.kind !== 'H' || !m.geo || !view || view.length !== 9 || !view.every(Number.isFinite) || !m.st.view.every(Number.isFinite)) return false;
  const st = m.st;
  if (st.elementary) {
    // (a tube has one tile, laid along its line by whole lengths: two views are one picture if they wrap to the same)
    const wrap = (v) => reroot({ ...st, view: v.slice() }).view;
    if (!(matDiff(wrap(st.view), wrap(view)) < eps)) return false;
    st.view = view.slice(); refreshView(m);
    m.geo._expectedView = st.view.slice(); m.geo._expectedRoot = st.root;
    return true;
  }
  if (!Number.isInteger(root) || root < 0 || root >= st.pants.length) return false;
  const was = { view: st.view, root: st.root, hint: m.geo._originRel, colorPerm: st.colorPerm ? st.colorPerm.slice() : null }, at = apply(was.view, m.geo.hex[was.root].centre);
  st.view = view.slice(); st.root = root; refreshView(m); m.geo._originRel = null;
  // (of the tiles that hold the middle of the old one, on a border there are several: the old one itself is asked for)
  const same = (q) => q.y === was.root && q.par === 0 && matDiff(q.M, was.view) < eps;
  if (!locate(m.geo, at, null, 4000, same, 1e-7, true)) { st.view = was.view; st.root = was.root; st.colorPerm = was.colorPerm; refreshView(m); m.geo._originRel = was.hint; return false; }
  if (st.colorSym === 'star238c') advanceStar238cPerm(st, m.geo, was.view, st.view);
  m.geo._expectedView = st.view.slice(); m.geo._expectedRoot = st.root;
  return true;
}

export function recentre(m) {
  if (m.kind === 'B') return;
  if (m.kind === 'S') { recentreSphere(m.st); return; }
  if (m.kind === 'E') {
    if (m.euclid) { recentreEuclid(m.st); return; }
    const p = modelOf(m.st).pts;
    m.st.view = move(-(p[0][0] + p[1][0] + p[2][0] + p[3][0]) / 4, -(p[0][1] + p[1][1] + p[2][1] + p[3][1]) / 4);
    return;
  }
  // Centre is the picture this state opened with: the tree is stood on the pair of pants it stood on then (st.home:
  // makeModel and decode say which), and the middle is looked for from there. Until Fri 4 Dec 2026 that was always
  // the first pair. A surface built standing on another one came back otherwise than it had opened: a kaleidoscope
  // whose first pair is flat (∗2223: his note, "when I click reload, it's not really centered"), and every surface of
  // six features or more, which is built on the middle pair of its tree (ooooooo opened on its pair 11).
  // A state that a Cut or a Join has made is a new one and says nothing: a kaleidoscope with no neck is then stood
  // as it is built (tree.js, homeRoot), any other surface on its first pair, as a page opened on its address is.
  m.st.root = Number.isInteger(m.st.home) && m.st.home >= 0 && m.st.home < m.st.pants.length ? m.st.home : homeRoot(m.st);
  if (m.st.colorSym) m.st.colorPerm = [0, 1, 2];
  centreView(m.st);
  if (!m.st.elementary) reroot(m.st);
  refreshView(m);
  forgetCam(m);
}
/**
 * The picture has been put somewhere else outright (Centre): the tiles that were laid for the place it left are of no
 * use, and whoever lays tiles is to begin anew where it now stands. A step made after that (shift, which carries the
 * tiles along) would make the old tiles pass for the new place's: so this is called again after such a step (page.js,
 * centre: the picture is put on its line, and then turned onto it by what the arithmetic left).
 */
export function forgetCam(m) {
  if (m.geo) { m.geo.cam = null; m.geo._expectedView = null; m.geo._expectedRoot = -1; }
}

export function coneAt(m, f) {
  if (m.kind === 'B' || m.kind === 'S') return null;
  if (m.kind === 'E') return m.euclid ? null : conePointFlat(m.st, f);
  return m.geo && m.geo.home && m.geo.home[f] ? conePoint(m.geo, f) : null;
}

// ---- the address: enough to come back to the same shape and the same cuts
const num = (v) => String(Math.round(v * 1e5) / 1e5);
const fine = (v) => String(Math.round(v * 1e7) / 1e7);

/**
 * The address's own names for the ends (single char per end for figure.js layoutToken / layoutFrom).
 */
export function endTokens(m) {
  if (m.kind === 'B' || m.kind === 'S') {
    const n = (m.st.orders || []).length;
    return {
      of: (e) => (e.f !== undefined ? (e.f < 10 ? String(e.f) : String.fromCharCode(90 - (e.f - 10))) : e.x !== undefined ? 'x' : 'a'),
      end: (ch) => {
        if (/^[0-9]$/.test(ch)) return Number(ch) < n ? { f: Number(ch) } : null;
        if (/^[M-Z]$/.test(ch)) { const idx = 10 + (90 - ch.charCodeAt(0)); return idx < n ? { f: idx } : null; }
        if (ch === 'x') return { kind: 'cross', x: 0 };
        return null;
      },
    };
  }
  if (m.kind === 'E') {
    if (!m.euclid) {
      return { of: (e) => (e.f !== undefined ? String(e.f) : 'a'), end: (ch) => (/^[0-3]$/.test(ch) ? { f: Number(ch) } : ch === 'a' && m.st.vis ? { c: 1 } : null) };
    }
    const n = (m.st.orders || []).length;
    return {
      of: (e) => (e.f !== undefined ? String(e.f) : e.c !== undefined ? (e.s === 1 ? String.fromCharCode(64 + e.c) : String.fromCharCode(96 + e.c)) : 'x'),
      end: (ch) => {
        if (/^[0-9]$/.test(ch)) return Number(ch) < n ? { f: Number(ch) } : null;
        if (ch === 'a') return m.st.key === 'o' ? { c: 1, s: 0 } : { c: 1 };
        if (ch === 'A' && m.st.key === 'o') return { c: 1, s: 1 };
        if (ch === 'b' && m.st.key === 'xx') return { c: 2 };
        return null;
      },
    };
  }
  const ids = Object.keys(m.st.cuts).map(Number).sort((a, b) => a - b);
  const letter = new Map(ids.map((id, i) => [id, String.fromCharCode(97 + i)]));
  const n = m.st.orders.length;
  return {
    of: (e) => {
      if (e.f !== undefined) return e.f < 10 ? String(e.f) : String.fromCharCode(90 - (e.f - 10));
      const ch = letter.get(Number(e.c));
      if (!ch) return '';
      return e.s === 1 ? ch.toUpperCase() : ch;
    },
    end: (ch) => {
      if (/^[0-9]$/.test(ch)) return Number(ch) < n ? { f: Number(ch) } : null;
      if (/^[A-Z]$/.test(ch)) {
        const id = ids[ch.charCodeAt(0) - 65], c = id === undefined ? null : m.st.cuts[id];
        if (c && c.vis && c.o !== undefined) return { c: id, s: 1 };
        const fi = 10 + (90 - ch.charCodeAt(0));
        if (fi < n) return { f: fi };
        return null;
      }
      const id = ids[ch.charCodeAt(0) - 97], c = id === undefined ? null : m.st.cuts[id];
      if (!c || !c.vis) return null;
      if (c.o !== undefined) return { c: id, s: 0 };
      return { c: id };
    },
  };
}

export function encode(m) {
  const k = sigToken(m);
  if (m.kind === 'B' || m.kind === 'S') return `k=${k}`;
  if (m.kind === 'E') {
    if (m.euclid) return `k=${k}${encodeEuclid(m.st)}`;
    return `k=${k}&e=${m.st.pair.join('')}.${m.st.other.join('')}_${num(m.st.len)}_${num(m.st.tw)}_${m.st.vis | 0}`;
  }
  const st = m.st;
  if (st.elementary) return `k=${k}&c=${num(st.cuts[1].len)}_0_1`;
  const ids = Object.keys(st.cuts).map(Number).sort((a, b) => a - b);
  const mark = (q) => (
    q.o !== undefined ? '_o' + q.o
      : q.halfFunnel !== undefined ? '_h' + q.halfFunnel
      : q.mir !== undefined ? '_m' + q.mir
      : q.cross !== undefined ? '_x' + q.cross
      : q.crown !== undefined ? '_c' + q.crown
      : q.arc !== undefined ? '_a' + q.arc
      : ''
  );
  const c = ids.map((id) => `${num(st.cuts[id].len)}_${num(st.cuts[id].tw)}_${st.cuts[id].vis | 0}` + mark(st.cuts[id])).join('/');
  const useExtendedP = !!st.mirrorDouble || st.orders.length > 10 || ids.length + (st.corners || []).length > 26;
  let p;
  if (useExtendedP) {
    const idxOf = new Map(ids.map((id, i) => [id, i + 1]));
    const tok = (e) => {
      if (e.f !== undefined) return 'f' + e.f + (e.twin ? 't' : '');
      if (e.k !== undefined) return 'k' + e.k;
      const cid = idxOf.get(e.c) ?? e.c;
      return 'c' + cid + (e.twin ? 't' : e.s === 0 ? 'm' : e.s === 1 ? 'p' : '');
    };
    p = st.pants.map((pp) => pp.map(tok).join('-')).join('.');
  } else {
    const letter = new Map(ids.map((id, i) => [id, String.fromCharCode(97 + i)]));
    p = st.pants.map((pp) => pp.map((e) => (
      e.f !== undefined ? String(e.f)
        : e.k !== undefined ? String.fromCharCode(122 - e.k)
        : e.s === 1 || e.twin ? letter.get(e.c).toUpperCase()
        : letter.get(e.c)
    )).join('')).join('.');
  }
  return `k=${k}&p=${p}&c=${c}`;
}

const FLIP = [1, 0, 0, 0, -1, 0, 0, 0, 1];

export function viewToken(m) {
  if (m.kind === 'B') return '';
  if (m.kind === 'S') return viewTokenSphere(m.st);
  if (m.kind === 'E') {
    if (m.euclid) return viewTokenEuclid(m.st);
    const V = m.st.view;
    if (!V.every(Number.isFinite)) return '';
    return `${fine(V[2])}_${fine(V[5])}_${fine(Math.atan2(V[3], V[0]))}` + (V[0] * V[4] - V[1] * V[3] < 0 ? '_f' : '');
  }
  const V = m.st.view;
  if (!V.every(Number.isFinite)) return '';
  const flip = det(V) < 0, P = flip ? mul(V, FLIP) : V;
  const p = posOf(P), d = Math.acosh(Math.max(1, p[2])), phi = d > 1e-9 ? Math.atan2(p[1], p[0]) : 0;
  const R = mul(inv(mul(rot(phi), tx(d))), P);
  const finer = (v) => String(Math.round(v * 1e10) / 1e10);
  return `${m.st.root}_${finer(phi)}_${finer(d)}_${finer(Math.atan2(R[3], R[0]))}` + (flip ? '_f' : '');
}

export function applyView(m, token) {
  if (m.kind === 'B') return false;
  if (m.kind === 'S') return applyViewSphere(m.st, token);
  if (m.kind === 'E') {
    if (m.euclid) return applyViewEuclid(m.st, token);
    const t = String(token || '').split('_'), n = t.map(Number);
    if (t.length < 3 || !n.slice(0, 3).every(Number.isFinite)) return false;
    const c = Math.cos(n[2]), s = Math.sin(n[2]), f = t[3] === 'f' ? -1 : 1;
    m.st.view = [c, -s * f, n[0], s, c * f, n[1], 0, 0, 1];
    return true;
  }
  const t = String(token || '').split('_'), n = t.map(Number);
  const flip = t.length === 5 && t[4] === 'f';
  const canFlip = !!(m.st.B || m.st.X || m.st.mirrorDouble || m.st.elementary === 'f*' || m.st.elementary === 'fx');
  const rootOk = m.st.elementary ? n[0] === 0 : (Number.isInteger(n[0]) && n[0] >= 0 && n[0] < m.st.pants.length);
  if ((t.length !== 4 && !flip) || !n.slice(0, 4).every(Number.isFinite) || !rootOk || !(n[2] >= 0 && n[2] < 40) || (flip && !canFlip)) return false;
  m.st.root = n[0];
  const P = mul(mul(rot(n[1]), tx(n[2])), rot(n[3]));
  m.st.view = tidy(flip ? mul(P, FLIP) : P);
  refresh(m);
  return true;
}

/** A model from an address, or null if it does not describe one. */
export function decode(text) {
  try {
    const q = new URLSearchParams(String(text || '').replace(/^#/, '')), sig = parseSignature(q.get('k') || '');
    if (!sig.orders) return null;
    const m = makeModel(sig);
    if (m.kind === 'B') return m;
    if (m.kind === 'S') {
      if (q.get('v')) applyView(m, q.get('v'));
      return m;
    }
    if (m.kind === 'E') {
      if (m.euclid) {
        decodeEuclid(m.st, q);
        return m;
      }
      const e = q.get('e');
      if (!e) { if (q.get('v')) applyView(m, q.get('v')); return m; }
      const [who, len, tw, vis] = e.split('_'), [pair, other] = who.split('.').map((s) => [...s].map(Number));
      if ([...pair, ...other].sort().join('') !== '0123') return m;
      Object.assign(m.st, { pair, other, len: Math.max(FLAT_LEN_MIN, Math.min(FLAT_LEN_MAX, Number(len))), tw: Math.max(-0.5, Math.min(0.5, Number(tw))), vis: Number(vis) | 0, born: Number(vis) | 0 });
      m._rev = (m._rev || 0) + 1;
      if (!Number.isFinite(m.st.len + m.st.tw)) return makeModel(sig);
      recentre(m);
      if (q.get('v')) applyView(m, q.get('v'));
      return m;
    }
    // Hyperbolic ('H')
    const landView = (mm, v) => {
      if (!v) return;
      applyView(mm, v);
      if (!placed(mm)) { recentre(mm); return; }
      for (let k = 0; k < 3 && fence(mm); k++) { if (!mm.st.elementary) reroot(mm.st, mm.geo); refresh(mm); }
    };
    const p = q.get('p'), c = q.get('c');
    if (m.st.elementary) {
      if (c) {
        const len = Number(c.split('_')[0]);
        if (Number.isFinite(len)) m.st.cuts[1].len = Math.max(LEN_FLOOR, Math.min(LEN_CEIL, len));
      }
      refresh(m);
      landView(m, q.get('v'));
      return m;
    }
    if (!p) {
      landView(m, q.get('v'));
      return m;
    }
    const F = sig.funnels || 0, X = sig.cross || 0, hf = sig.halfFunnels || 0;
    const md = m.st.mirrorDouble || null;
    const st = {
      orders: sig.orders.slice(), H: sig.handles || 0,
      B: hf > 0 ? 1 : F + (sig.mirrors || []).length, F: hf > 0 ? 0 : F, X, halfFunnels: hf,
      mirrorDouble: md, elementary: null,
      ...(sig.colorSym ? { colorSym: sig.colorSym, colorPerm: [0, 1, 2] } : {}),
      corners: [], crowns: [], pants: [], cuts: {},
      root: 0, view: [1, 0, 0, 0, 1, 0, 0, 0, 1], nextCut: 1, born: 0,
    };
    (sig.mirrors || []).forEach((cs, k) => {
      if (cs.length) {
        const idx = hf > 0 ? k : F + k;
        st.crowns[idx] = { neck: 0, corners: cs.map((_, j) => st.corners.length + j) };
        st.corners.push(...cs);
      }
    });
    const cs = c ? c.split(/[,/]/) : [];
    cs.forEach((t, i) => {
      const [len, tw, vis, o] = t.split('_');
      const cid = i + 1;
      st.cuts[cid] = { len: Math.max(LEN_FLOOR, Math.min(LEN_CEIL, Number(len))), tw: Math.max(-0.5, Math.min(0.5, Number(tw))), vis: Number(vis) | 0 };
      if (o && /^o\d+$/.test(o)) { st.cuts[cid].o = Number(o.slice(1)); st.cuts[cid].vis = Math.max(1, st.cuts[cid].vis); }
      if (o && /^h\d+$/.test(o)) { const hIdx = Number(o.slice(1)); st.cuts[cid].halfFunnel = hIdx; st.cuts[cid].mir = hIdx; st.cuts[cid].open = 1; st.cuts[cid].tw = 0; st.cuts[cid].vis = Math.max(1, st.cuts[cid].vis); }
      if (o && /^m\d+$/.test(o)) { st.cuts[cid].mir = Number(o.slice(1)); st.cuts[cid].tw = 0; st.cuts[cid].vis = Math.max(1, st.cuts[cid].vis); if (st.cuts[cid].mir < F && !hf) st.cuts[cid].open = 1; }
      if (o && /^x\d+$/.test(o)) { st.cuts[cid].cross = Number(o.slice(1)); st.cuts[cid].tw = 0; st.cuts[cid].vis = Math.max(1, st.cuts[cid].vis); }
      if (o && /^c\d+$/.test(o) && st.crowns[Number(o.slice(1))]) {
        const cr = Number(o.slice(1));
        st.cuts[cid].crown = cr;
        st.crowns[cr].neck = cid;
        st.cuts[cid].vis = Math.max(1, st.cuts[cid].vis);
      }
      if (o && /^a\d+$/.test(o)) { st.cuts[cid].arc = Number(o.slice(1)); if (!md) st.cuts[cid].vis = 0; }
      st.born = Math.max(st.born, st.cuts[cid].vis);
    });
    // For two-border with 2 crowns, both crowns share neck c1
    if (md === 'two-border' && st.cuts[1]) {
      for (const cr of st.crowns) if (cr && !cr.neck) cr.neck = 1;
    }
    st.nextCut = cs.length + 1;
    const parseExtEnd = (tok) => {
      if (/^f\d+t?$/.test(tok)) return tok.endsWith('t') ? { f: Number(tok.slice(1, -1)), twin: 1 } : { f: Number(tok.slice(1)) };
      if (/^k\d+$/.test(tok)) return { k: Number(tok.slice(1)) };
      if (/^c\d+[tmp]?$/.test(tok)) {
        const last = tok[tok.length - 1];
        if (last === 't') return { c: Number(tok.slice(1, -1)), twin: 1 };
        if (last === 'm') return { c: Number(tok.slice(1, -1)), s: 0 };
        if (last === 'p') return { c: Number(tok.slice(1, -1)), s: 1 };
        return { c: Number(tok.slice(1)) };
      }
      throw new Error('decode: bad end token ' + tok);
    };
    const endOf = (ch) => {
      if (/[0-9]/.test(ch)) return { f: Number(ch) };
      const id = ch.toLowerCase().charCodeAt(0) - 96;
      if (!st.cuts[id] && ch === ch.toLowerCase() && 122 - ch.charCodeAt(0) < st.corners.length) return { k: 122 - ch.charCodeAt(0) };
      if (st.cuts[id] && st.cuts[id].crown !== undefined) return ch === ch.toLowerCase() ? { c: id } : { c: id, twin: 1 };
      return st.cuts[id] && st.cuts[id].o !== undefined ? { c: id, s: ch === ch.toLowerCase() ? 0 : 1 } : { c: id };
    };
    for (const pp of p.split('.')) {
      st.pants.push(pp.includes('-') ? pp.split('-').map(parseExtEnd) : [...pp].map(endOf));
    }
    if (st.pants.some((pp) => pp.length !== 3) || Object.values(st.cuts).some((x) => !Number.isFinite(x.len + x.tw)) || checkState(st)) return m;
    if (md) st.root = m.st.root;
    // (An address with the very pants the surface is built with stands on the pair the surface is built standing
    // on, so that a page opened on its address is the page opened on its symbol, and Centre brings both back to the
    // same picture. With other pants, the first pair, as before. Until Sun 6 Dec 2026 it was the first pair for
    // both, and a surface built on another pair, ooooooo on its pair 11, wrote that pair into every address.)
    else if (Number.isInteger(m.st.home) && m.st.home >= 0 && m.st.home < st.pants.length && samePants(st.pants, m.st.pants)) st.root = m.st.home;
    st.home = st.root;
    centreView(st);
    reroot(st);
    const mm = { kind: 'H', st, geo: geometry(st), _rev: 0 };
    landView(mm, q.get('v'));
    return mm;
  } catch { return null; }
}
