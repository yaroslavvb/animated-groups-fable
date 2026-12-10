// schreier-svg.js — Symmetry-aware layout and interactive SVG renderer
// for Coset Schreier Graphs (n <= 6) and mini card thumbnails.

import { PALETTE, placementClasses } from './math.js';

function segmentsIntersect(a, b, c, d) {
  const ccw = (p, q, r) => (r[1] - p[1]) * (q[0] - p[0]) > (q[1] - p[1]) * (r[0] - p[0]);
  return ccw(a, c, d) !== ccw(b, c, d) && ccw(a, b, c) !== ccw(a, b, d);
}

/**
 * Compute clean 2D coordinates in [-1, 1]^2 for beads 0..n-1.
 * Uses cycle ordering for cyclic groups, line layout for 3-bead chains,
 * and fast exact permutation optimization (<= 120 perms) for general graphs.
 */
export function layoutBeads(n, info, genEdges) {
  // Collect distinct undirected pairs {u, v} (u < v) with multiplicity
  const pairMap = new Map();
  for (const ge of genEdges) {
    const p = ge.perm;
    if (!p) continue;
    for (let u = 0; u < n; u++) {
      const v = p[u];
      if (u === v) continue;
      const a = Math.min(u, v);
      const b = Math.max(u, v);
      const key = `${a}-${b}`;
      pairMap.set(key, (pairMap.get(key) || 0) + 1);
    }
  }
  const pairs = [];
  for (const [k, w] of pairMap.entries()) {
    const [u, v] = k.split('-').map(Number);
    pairs.push([u, v, w]);
  }

  // n = 2: horizontal pair
  if (n === 2) {
    return [[-0.68, 0], [0.68, 0]];
  }

  // n = 3: if only 2 adjacent pairs (a chain, like *238/*248[3]), lay out horizontally!
  if (n === 3 && pairs.length === 2) {
    const deg = [0, 0, 0];
    for (const [u, v] of pairs) {
      deg[u]++;
      deg[v]++;
    }
    const mid = deg.indexOf(2);
    const ends = [0, 1, 2].filter((i) => i !== mid);
    const pts = new Array(3);
    pts[ends[0]] = [-0.88, 0.08];
    pts[mid] = [0, 0.08];
    pts[ends[1]] = [0.88, 0.08];
    return pts;
  }

  // Cyclic C_n: walk along the n-cycle generator on a regular n-gon
  if (info.cyclic && info.cycleGen) {
    const order = [];
    let cur = 0;
    for (let k = 0; k < n; k++) {
      order.push(cur);
      cur = info.cycleGen[cur];
    }
    const pts = new Array(n);
    const startAng = n === 4 ? -Math.PI * 0.75 : -Math.PI / 2;
    for (let k = 0; k < n; k++) {
      const ang = startAng + (2 * Math.PI * k) / n;
      pts[order[k]] = [Math.cos(ang), Math.sin(ang)];
    }
    return pts;
  }

  // Base slots on regular n-gon (square rotated 45 deg for n=4)
  const slots = new Array(n);
  const startAng = n === 4 ? -Math.PI * 0.75 : -Math.PI / 2;
  for (let k = 0; k < n; k++) {
    const ang = startAng + (2 * Math.PI * k) / n;
    slots[k] = [Math.cos(ang), Math.sin(ang)];
  }

  // Fix bead 0 at slot 0 (by dihedral symmetry) -> at most 5! = 120 permutations
  const rest = Array.from({ length: n - 1 }, (_, i) => i + 1);
  let bestAssign = Array.from({ length: n }, (_, i) => i);
  let bestScore = Infinity;

  const blockOf = new Array(n).fill(-1);
  if (info.blocks) {
    info.blocks.forEach((blk, bi) => {
      for (const b of blk) blockOf[b] = bi;
    });
  }

  function scoreAssign(slotOfBead) {
    let score = 0;
    for (let i = 0; i < pairs.length; i++) {
      const [u, v, w] = pairs[i];
      const pu = slots[slotOfBead[u]];
      const pv = slots[slotOfBead[v]];
      const d = Math.hypot(pu[0] - pv[0], pu[1] - pv[1]);
      score += d * (1 + 0.35 * (w - 1));
      for (let j = i + 1; j < pairs.length; j++) {
        const [u2, v2] = pairs[j];
        if (u === u2 || u === v2 || v === u2 || v === v2) continue;
        if (segmentsIntersect(pu, pv, slots[slotOfBead[u2]], slots[slotOfBead[v2]])) {
          score += 50;
        }
      }
    }
    if (info.blocks) {
      for (const blk of info.blocks) {
        for (let i = 0; i < blk.length; i++) {
          for (let j = i + 1; j < blk.length; j++) {
            const pu = slots[slotOfBead[blk[i]]];
            const pv = slots[slotOfBead[blk[j]]];
            score += 0.6 * Math.hypot(pu[0] - pv[0], pu[1] - pv[1]);
          }
        }
      }
    }
    return score;
  }

  function permute(idx) {
    if (idx === rest.length) {
      const slotOfBead = [0, ...rest];
      const s = scoreAssign(slotOfBead);
      if (s < bestScore) {
        bestScore = s;
        bestAssign = slotOfBead;
      }
      return;
    }
    for (let i = idx; i < rest.length; i++) {
      [rest[idx], rest[i]] = [rest[i], rest[idx]];
      permute(idx + 1);
      [rest[idx], rest[i]] = [rest[i], rest[idx]];
    }
  }
  permute(0);

  return bestAssign.map((sIdx) => slots[sIdx]);
}

function edgeList(n, genEdges) {
  const chords = [];
  const loops = [];
  for (const ge of genEdges) {
    const p = ge.perm;
    if (!p) continue;
    const seenPairs = new Set();
    for (let u = 0; u < n; u++) {
      const v = p[u];
      if (u === v) {
        loops.push({ bead: u, ge });
      } else if (ge.directed) {
        chords.push({ u, v, ge, directed: true });
      } else {
        const a = Math.min(u, v);
        const b = Math.max(u, v);
        const key = `${a}-${b}`;
        if (!seenPairs.has(key)) {
          seenPairs.add(key);
          chords.push({ u: a, v: b, ge, directed: false });
        }
      }
    }
  }
  return { chords, loops };
}

function escapeAttr(s) {
  return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

export function safeMarkerId(gen) {
  return String(gen).replace(/[^a-zA-Z0-9_-]/g, '_') || 'gen';
}

function buildMarkerDefs(genEdges, prefix, size) {
  const seen = new Set();
  const defs = [];
  for (const ge of genEdges) {
    const id = `${prefix}${safeMarkerId(ge.gen)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    defs.push(
      `<marker id="${escapeAttr(id)}" viewBox="0 0 10 10" refX="8.2" refY="5" markerWidth="${size}" markerHeight="${size}" orient="auto-start-reverse">` +
        `<path d="M1,1.5 L8.5,5 L1,8.5 z" fill="${ge.stroke}"/></marker>`
    );
  }
  return defs.join('');
}

export function renderLatticeMarkerDefs(genEdges) {
  return buildMarkerDefs(genEdges, 'lat-arr-', 5);
}

function buildSchreierGeometry({
  pts,
  n,
  cx,
  genEdges,
  beadR,
  activeBead,
  highlightedGen,
  markerPrefix,
  chordStepLarge,
  chordStepSmall,
  chordStartPad,
  chordEndPadArrow,
  loopReachAdd,
  loopSpreadWide,
  loopSpreadNarrow,
  strokeHot,
  strokeBase,
  strokeDimLoop,
  withLabels,
}) {
  const meanX = pts.reduce((s, p) => s + p[0], 0) / n;
  const meanY = pts.reduce((s, p) => s + p[1], 0) / n;
  const { chords, loops } = edgeList(n, genEdges);

  const byPair = new Map();
  for (const ch of chords) {
    const a = Math.min(ch.u, ch.v);
    const b = Math.max(ch.u, ch.v);
    const key = `${a}-${b}`;
    if (!byPair.has(key)) byPair.set(key, []);
    byPair.get(key).push(ch);
  }

  const loopsByBead = Array.from({ length: n }, () => []);
  for (const lp of loops) loopsByBead[lp.bead].push(lp);

  const edgeParts = [];
  const labelParts = [];

  for (const group of byPair.values()) {
    const m = group.length;
    group.forEach((ch, idx) => {
      const p1 = pts[ch.u];
      const p2 = pts[ch.v];
      const dx = p2[0] - p1[0];
      const dy = p2[1] - p1[1];
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const flip = ch.u < ch.v ? 1 : -1;
      const nx = -uy * flip;
      const ny = ux * flip;

      const step = m <= 2 ? chordStepLarge : chordStepSmall;
      const offset = (idx - (m - 1) / 2) * step;
      const mx = (p1[0] + p2[0]) / 2 + nx * offset;
      const my = (p1[1] + p2[1]) / 2 + ny * offset;

      const sAngle = Math.atan2(my - p1[1], mx - p1[0]);
      const eAngle = Math.atan2(my - p2[1], mx - p2[0]);
      const sx = p1[0] + Math.cos(sAngle) * (beadR + chordStartPad);
      const sy = p1[1] + Math.sin(sAngle) * (beadR + chordStartPad);
      const padEnd = ch.directed ? beadR + chordEndPadArrow : beadR + chordStartPad;
      const ex = p2[0] + Math.cos(eAngle) * padEnd;
      const ey = p2[1] + Math.sin(eAngle) * padEnd;

      const cpx = (p1[0] + p2[0]) / 2 + nx * offset * 1.9;
      const cpy = (p1[1] + p2[1]) / 2 + ny * offset * 1.9;

      const dim = highlightedGen && highlightedGen !== ch.ge.gen;
      const hot = highlightedGen === ch.ge.gen;
      const op = dim ? '0.22' : '0.92';
      const sw = hot ? strokeHot : strokeBase;
      const dashAttr = ch.ge.dash ? ` stroke-dasharray="${ch.ge.dash}"` : '';
      const markerAttr = ch.directed ? ` marker-end="url(#${markerPrefix}${escapeAttr(safeMarkerId(ch.ge.gen))})"` : '';
      const dStr =
        Math.abs(offset) < 0.5
          ? `M ${sx.toFixed(1)} ${sy.toFixed(1)} L ${ex.toFixed(1)} ${ey.toFixed(1)}`
          : `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${cpx.toFixed(1)} ${cpy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;

      edgeParts.push(
        `<path d="${dStr}" fill="none" stroke="${ch.ge.stroke}" stroke-width="${sw}"${dashAttr}${markerAttr} stroke-linecap="round" opacity="${op}" data-gen="${escapeAttr(ch.ge.gen)}"/>`
      );

      if (withLabels) {
        const lx = Math.abs(offset) < 0.5 ? (sx + ex) / 2 : 0.25 * sx + 0.5 * cpx + 0.25 * ex;
        const ly = Math.abs(offset) < 0.5 ? (sy + ey) / 2 : 0.25 * sy + 0.5 * cpy + 0.25 * ey;
        const labelOp = dim ? '0.28' : '1';
        labelParts.push(
          `<g class="sg-elabel" opacity="${labelOp}" data-gen="${escapeAttr(ch.ge.gen)}">` +
            `<rect x="${(lx - 8).toFixed(1)}" y="${(ly - 8).toFixed(1)}" width="16" height="16" rx="5" fill="#ffffff" stroke="${ch.ge.stroke}" stroke-width="1.2"/>` +
            `<text x="${lx.toFixed(1)}" y="${(ly + 3.8).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="${ch.ge.stroke}">${escapeAttr(ch.ge.gen)}</text>` +
            `</g>`
        );
      }
    });
  }

  for (let b = 0; b < n; b++) {
    const lps = loopsByBead[b];
    if (!lps.length) continue;
    const [bx, by] = pts[b];
    const ox = bx - meanX;
    const oy = by - meanY;
    const oLen = Math.hypot(ox, oy);
    let baseAng = oLen > 4 ? Math.atan2(oy, ox) : -Math.PI / 2;
    if (n === 3 && Math.abs(pts[0][1] - pts[1][1]) < 4 && Math.abs(bx - cx) < 4) {
      baseAng = -Math.PI / 2;
    }

    const spread = lps.length <= 2 ? loopSpreadWide : loopSpreadNarrow;
    lps.forEach((lp, idx) => {
      const ang = baseAng + (idx - (lps.length - 1) / 2) * spread;
      const a1 = ang - 0.36;
      const a2 = ang + 0.36;
      const sx = bx + Math.cos(a1) * (beadR + 1);
      const sy = by + Math.sin(a1) * (beadR + 1);
      const ex = bx + Math.cos(a2) * (beadR + (withLabels ? 2 : 1.5));
      const ey = by + Math.sin(a2) * (beadR + (withLabels ? 2 : 1.5));
      const loopReach = beadR + loopReachAdd;
      const c1x = bx + Math.cos(a1 - 0.14) * loopReach;
      const c1y = by + Math.sin(a1 - 0.14) * loopReach;
      const c2x = bx + Math.cos(a2 + 0.14) * loopReach;
      const c2y = by + Math.sin(a2 + 0.14) * loopReach;

      const dim = highlightedGen && highlightedGen !== lp.ge.gen;
      const hot = highlightedGen === lp.ge.gen;
      const isHomeLoop = b === activeBead;
      const op = dim ? '0.2' : isHomeLoop ? '0.96' : '0.72';
      const sw = hot ? strokeHot : isHomeLoop ? strokeBase : strokeDimLoop;
      const dashAttr = lp.ge.dash ? ` stroke-dasharray="${lp.ge.dash}"` : '';
      const markerAttr = lp.ge.directed ? ` marker-end="url(#${markerPrefix}${escapeAttr(safeMarkerId(lp.ge.gen))})"` : '';

      edgeParts.push(
        `<path d="M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}" fill="none" stroke="${lp.ge.stroke}" stroke-width="${sw}"${dashAttr}${markerAttr} stroke-linecap="round" opacity="${op}" data-gen="${escapeAttr(lp.ge.gen)}"/>`
      );

      if (withLabels) {
        const lx = (sx + 3 * c1x + 3 * c2x + ex) / 8;
        const ly = (sy + 3 * c1y + 3 * c2y + ey) / 8;
        const labelOp = dim ? '0.28' : isHomeLoop ? '1' : '0.82';
        labelParts.push(
          `<g class="sg-elabel" opacity="${labelOp}" data-gen="${escapeAttr(lp.ge.gen)}">` +
            `<rect x="${(lx - 7.5).toFixed(1)}" y="${(ly - 7.5).toFixed(1)}" width="15" height="15" rx="4.5" fill="#ffffff" stroke="${lp.ge.stroke}" stroke-width="1.15"/>` +
            `<text x="${lx.toFixed(1)}" y="${(ly + 3.6).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="700" fill="${lp.ge.stroke}">${escapeAttr(lp.ge.gen)}</text>` +
            `</g>`
        );
      }
    });
  }

  return { edgeParts, labelParts };
}

/**
 * Render full interactive Coset Schreier Graph SVG.
 */
export function renderSchreierGraph({
  sub,
  genEdges,
  info,
  activeBead = 0,
  highlightedGen = null,
  walkerBead = null,
  classes = null,
}) {
  const n = sub.n;
  const normPts = layoutBeads(n, info, genEdges);
  const W = 380;
  const H = 264;
  const cx = W / 2;
  const cy = H / 2 + 2;
  const rx = n === 2 ? 96 : n === 3 && Math.abs(normPts[0][1] - normPts[1][1]) < 0.05 ? 105 : 88;
  const ry = n === 2 ? 78 : 76;
  const pts = normPts.map(([nx, ny]) => [cx + nx * rx, cy + ny * ry]);
  const beadR = n <= 3 ? 21 : n === 4 ? 19 : 17;

  const cls = classes || placementClasses(sub.cosets, n);
  const activeClass = cls.find((c) => c.includes(activeBead)) || [activeBead];
  const repByBead = new Map();
  cls.forEach((c, idx) => {
    for (const b of c) repByBead.set(b, idx + 1);
  });

  const defs = buildMarkerDefs(genEdges, 'arr-', 6);
  const { edgeParts, labelParts } = buildSchreierGeometry({
    pts,
    n,
    cx,
    genEdges,
    beadR,
    activeBead,
    highlightedGen,
    markerPrefix: 'arr-',
    chordStepLarge: 26,
    chordStepSmall: 20,
    chordStartPad: 2,
    chordEndPadArrow: 5,
    loopReachAdd: 34,
    loopSpreadWide: 0.62,
    loopSpreadNarrow: 0.48,
    strokeHot: '3.3',
    strokeBase: '2.2',
    strokeDimLoop: '1.7',
    withLabels: true,
  });

  const beadParts = [];
  for (let b = 0; b < n; b++) {
    const [bx, by] = pts[b];
    const col = PALETTE[b % PALETTE.length];
    const isHome = b === activeBead;
    const isEquiv = !isHome && activeClass.includes(b);
    const isWalker = walkerBead === b;
    const plNum = repByBead.get(b) || 1;

    const rings = [];
    if (isHome) {
      rings.push(
        `<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="${beadR + 6}" fill="none" stroke="#18181b" stroke-width="2.5"/>`,
        `<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="${beadR + 9.5}" fill="none" stroke="${col.hex}" stroke-width="1.5" opacity="0.45"/>`
      );
    } else if (isEquiv) {
      rings.push(
        `<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="${beadR + 5}" fill="none" stroke="#64748b" stroke-width="1.6" stroke-dasharray="3.5 2.5"/>`
      );
    }
    if (isWalker) {
      rings.push(
        `<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="${beadR + 12}" fill="none" stroke="#0f766e" stroke-width="2.2" stroke-dasharray="4 2"/>`
      );
    }

    const badge = isHome
      ? `<g transform="translate(${(bx + beadR * 0.72).toFixed(1)}, ${(by - beadR * 0.78).toFixed(1)})">` +
        `<rect x="-11" y="-8" width="22" height="15" rx="7.5" fill="#18181b"/>` +
        `<text x="0" y="3" text-anchor="middle" font-size="9" font-weight="700" fill="#ffffff">.${plNum}</text></g>`
      : `<text x="${bx.toFixed(1)}" y="${(by + beadR + 13).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="600" fill="#64748b">.${plNum}</text>`;

    beadParts.push(
      `<g class="sg-bead${isHome ? ' is-home' : ''}" data-bead="${b}" role="button" tabindex="0" aria-label="Bead ${b}, color ${col.name}, placement .${plNum}">` +
        `<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="${beadR + 10}" fill="transparent"/>` +
        rings.join('') +
        `<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="${beadR}" fill="${col.hex}" stroke="#ffffff" stroke-width="2.4"/>` +
        `<text x="${bx.toFixed(1)}" y="${(by + 5).toFixed(1)}" text-anchor="middle" font-size="14" font-weight="800" fill="${col.fg}">${b}</text>` +
        badge +
        `</g>`
    );
  }

  return (
    `<svg class="schreier-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Coset Schreier graph for ${escapeAttr(sub.name)}">` +
    `<defs>${defs}</defs>` +
    edgeParts.join('') +
    labelParts.join('') +
    beadParts.join('') +
    `</svg>`
  );
}

/**
 * Render an embedded interactive Schreier graph <g class="lat-sg"> inside a lattice node card.
 */
export function renderLatticeSchreier({
  sub,
  genEdges,
  info,
  width = 112,
  height = 62,
  isSelected = false,
  activeBead = 0,
  classes = null,
}) {
  const n = sub.n;
  const normPts = layoutBeads(n, info, genEdges);
  const cx = width / 2;
  const cy = height / 2;
  const horizontalChain = n === 3 && Math.abs(normPts[0][1] - normPts[1][1]) < 0.05;
  const rx = n === 2 ? 31 : horizontalChain ? 35 : 28;
  const ry = n === 2 ? 15 : 15.5;
  const pts = normPts.map(([nx, ny]) => [cx + nx * rx, cy + ny * ry]);
  const beadR = n <= 3 ? 6.8 : n === 4 ? 6.0 : 5.2;

  const cls = classes || placementClasses(sub.cosets, n);
  const activeClass = cls.find((c) => c.includes(activeBead)) || [activeBead];
  const repByBead = new Map();
  cls.forEach((c, idx) => {
    for (const b of c) repByBead.set(b, idx + 1);
  });

  const { edgeParts } = buildSchreierGeometry({
    pts,
    n,
    cx,
    genEdges,
    beadR,
    activeBead,
    highlightedGen: null,
    markerPrefix: 'lat-arr-',
    chordStepLarge: 8.5,
    chordStepSmall: 7,
    chordStartPad: 1.4,
    chordEndPadArrow: 3.2,
    loopReachAdd: 9.5,
    loopSpreadWide: 0.65,
    loopSpreadNarrow: 0.5,
    strokeHot: '2.0',
    strokeBase: '1.45',
    strokeDimLoop: '1.2',
    withLabels: false,
  });

  const fontSize = n <= 4 ? 8.5 : 7.5;
  const dyText = n <= 4 ? 2.9 : 2.5;
  const beadParts = [];
  for (let b = 0; b < n; b++) {
    const [bx, by] = pts[b];
    const col = PALETTE[b % PALETTE.length];
    const isHome = isSelected && b === activeBead;
    const isEquiv = isSelected && !isHome && activeClass.includes(b);
    const plNum = repByBead.get(b) || 1;
    const ring = isHome
      ? `<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="${beadR + 2.4}" fill="none" stroke="#18181b" stroke-width="1.8"/>`
      : isEquiv
        ? `<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="${beadR + 2.1}" fill="none" stroke="#64748b" stroke-width="1.15" stroke-dasharray="2 1.6"/>`
        : '';
    beadParts.push(
      `<g class="lat-bead${isHome ? ' is-home' : ''}" data-lat-sub="${escapeAttr(sub.name)}" data-lat-bead="${b}" role="button" tabindex="0" aria-label="${escapeAttr(sub.name)} bead ${b}, placement .${plNum}">` +
        `<title>${escapeAttr(sub.name)} — color ${b} (${col.name}), placement .${plNum}</title>` +
        `<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="${beadR + 3.2}" fill="transparent"/>` +
        ring +
        `<circle class="lat-bead-disc" cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="${beadR}" fill="${col.hex}" stroke="#ffffff" stroke-width="1.35"/>` +
        `<text x="${bx.toFixed(1)}" y="${(by + dyText).toFixed(1)}" text-anchor="middle" font-size="${fontSize}" font-weight="800" fill="${col.fg}" pointer-events="none">${b}</text>` +
        `</g>`
    );
  }

  return `<g class="lat-sg" data-sub-sg="${escapeAttr(sub.name)}">${edgeParts.join('')}${beadParts.join('')}</g>`;
}

/** Tiny 1-bead trivial Schreier icon for the root parent group G node. */
export function renderRootMiniGraph(genEdges, cx, cy) {
  const r = 6;
  const col = PALETTE[0];
  const cnt = Math.max(1, genEdges.length);
  const spread = cnt <= 2 ? 0.8 : 0.62;
  const loops = genEdges.slice(0, 4).map((ge, idx) => {
    const ang = -Math.PI / 2 + (idx - (Math.min(cnt, 4) - 1) / 2) * spread;
    const a1 = ang - 0.35;
    const a2 = ang + 0.35;
    const sx = cx + Math.cos(a1) * (r + 0.8);
    const sy = cy + Math.sin(a1) * (r + 0.8);
    const ex = cx + Math.cos(a2) * (r + 0.8);
    const ey = cy + Math.sin(a2) * (r + 0.8);
    const reach = r + 9.5;
    const c1x = cx + Math.cos(a1 - 0.14) * reach;
    const c1y = cy + Math.sin(a1 - 0.14) * reach;
    const c2x = cx + Math.cos(a2 + 0.14) * reach;
    const c2y = cy + Math.sin(a2 + 0.14) * reach;
    const dashAttr = ge.dash ? ` stroke-dasharray="${ge.dash}"` : '';
    return `<path d="M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}" fill="none" stroke="${ge.stroke}" stroke-width="1.25"${dashAttr} stroke-linecap="round" opacity="0.9"/>`;
  });
  return (
    `<g class="lat-root-sg" aria-hidden="true">` +
    loops.join('') +
    `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}" fill="${col.hex}" stroke="#ffffff" stroke-width="1.2"/>` +
    `<text x="${cx.toFixed(1)}" y="${(cy + 2.5).toFixed(1)}" text-anchor="middle" font-size="7.5" font-weight="800" fill="${col.fg}">0</text>` +
    `</g>`
  );
}

/** Compact mini Schreier icon SVG for subgroup selection cards. */
export function renderMiniSchreier(sub, genEdges, info, isSelected = false, activeBead = 0) {
  const n = sub.n;
  const normPts = layoutBeads(n, info, genEdges);
  const W = 72;
  const H = 48;
  const cx = W / 2;
  const cy = H / 2;
  const rx = n === 2 ? 17 : 18;
  const ry = n === 2 ? 12 : 14;
  const pts = normPts.map(([nx, ny]) => [cx + nx * rx, cy + ny * ry]);
  const r = n <= 3 ? 4.4 : 3.6;

  const { chords, loops } = edgeList(n, genEdges);
  const drawn = new Set();
  const lines = [];
  for (const ch of chords) {
    const a = Math.min(ch.u, ch.v);
    const b = Math.max(ch.u, ch.v);
    const key = `${a}-${b}-${ch.ge.gen}`;
    if (drawn.has(key)) continue;
    drawn.add(key);
    const p1 = pts[ch.u];
    const p2 = pts[ch.v];
    lines.push(
      `<line x1="${p1[0].toFixed(1)}" y1="${p1[1].toFixed(1)}" x2="${p2[0].toFixed(1)}" y2="${p2[1].toFixed(1)}" stroke="${ch.ge.stroke}" stroke-width="1.3" opacity="0.75"/>`
    );
  }

  // Tiny loop dots for self-loops (shows non-normality at a glance!)
  const loopCounts = new Array(n).fill(0);
  for (const lp of loops) loopCounts[lp.bead]++;
  const loopMarks = [];
  const meanX = pts.reduce((s, p) => s + p[0], 0) / n;
  const meanY = pts.reduce((s, p) => s + p[1], 0) / n;
  for (let b = 0; b < n; b++) {
    if (!loopCounts[b]) continue;
    const [bx, by] = pts[b];
    const ox = bx - meanX;
    const oy = by - meanY;
    const ang = Math.hypot(ox, oy) > 1 ? Math.atan2(oy, ox) : -Math.PI / 2;
    const lx = bx + Math.cos(ang) * (r + 3.2);
    const ly = by + Math.sin(ang) * (r + 3.2);
    loopMarks.push(
      `<circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="2.6" fill="none" stroke="#64748b" stroke-width="1.05" opacity="0.8"/>`
    );
  }

  const beads = pts.map(([bx, by], b) => {
    const ring = isSelected && b === activeBead
      ? `<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="${r + 2}" fill="none" stroke="#18181b" stroke-width="1.3"/>`
      : '';
    return `${ring}<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="${r}" fill="${PALETTE[b % PALETTE.length].hex}" stroke="#ffffff" stroke-width="1"/>`;
  });

  return `<svg class="mini-sg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">${lines.join('')}${loopMarks.join('')}${beads.join('')}</svg>`;
}
