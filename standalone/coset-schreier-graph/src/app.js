import catalogData from './catalog-data.json';
import {
  PALETTE,
  dispSym,
  parseCosets,
  placementClasses,
  classifyColorGroup,
  buildLattice,
  catalogEntryUrl,
} from './math.js';
import { getGeneratorSets, buildGenEdgesForSet } from './generators.js';
import {
  renderSchreierGraph,
  renderMiniSchreier,
  renderLatticeMarkerDefs,
  renderLatticeSchreier,
  renderRootMiniGraph,
} from './schreier-svg.js';
import { renderTiling, hitTestTiling } from './tiling.js';

const groupByKey = new Map();
for (const g of catalogData.groups) {
  groupByKey.set(`${g.fam}:${g.name}`, g);
}

function enrichGroup(g) {
  if (g._enriched) return g;
  g._enriched = true;
  g.genSets = getGeneratorSets(g);
  for (const s of g.subs) {
    s.genPerms = parseCosets(s.cosets, g.gens);
    s.info = classifyColorGroup(s.genPerms, s.n);
    s.classes = placementClasses(s.cosets, s.n);
    s.affKey = s.aff || s.name;
    s._edgesBySet = {};
  }
  return g;
}

const state = {
  fam: 'hyperbolic',
  groupName: '*238',
  subName: '*238/*248[3]',
  placementIdx: 0, // 0..K-1
  activeBead: 0,   // specific bead index inside classes[placementIdx]
  genSetId: 'catalog',
  filterN: 0,      // 0 = All, or 2..6
  filterBucket: 'all', // 'all' | 'cyclic' | 'abelian' | 'normal-nonabelian' | 'non-normal'
  collapseAffine: true,
  viewMode: 'cards',   // 'cards' | 'lattice'
  latticeModalOpen: false,
  latticeZoom: '100',  // 'fit' | '75' | '100' | '125'
  highlightedGen: null,
  walkerSteps: [], // [{ gen, word, perm }]
  hoverWord: null,
  hoverBead: null,
  hideSameSeams: false,
  showHDomain: false,
  showMotifs: true,
  sphereRot: [0.42, -0.35],
};

function activeGenSet(g) {
  return g.genSets.find((gs) => gs.id === state.genSetId) || g.genSets[0];
}

function subGenEdges(g, sub) {
  const gs = activeGenSet(g);
  if (!sub._edgesBySet[gs.id]) {
    sub._edgesBySet[gs.id] = buildGenEdgesForSet(g, sub, gs);
  }
  return sub._edgesBySet[gs.id];
}

function loadHash() {
  const raw = (window.location.hash || '').replace(/^#/, '');
  if (!raw) return;
  const params = new URLSearchParams(raw);
  const gName = params.get('g');
  const fam = params.get('fam');
  let targetGroup = null;
  if (fam && gName && groupByKey.has(`${fam}:${gName}`)) {
    targetGroup = groupByKey.get(`${fam}:${gName}`);
  } else if (gName) {
    targetGroup = catalogData.groups.find((x) => x.name === gName) || null;
  }
  if (targetGroup) {
    state.fam = targetGroup.fam;
    state.groupName = targetGroup.name;
    enrichGroup(targetGroup);
    const gsId = params.get('gs');
    state.genSetId = gsId && targetGroup.genSets.some((x) => x.id === gsId) ? gsId : 'catalog';
    const vMode = params.get('v');
    if (vMode === 'cards' || vMode === 'lattice') state.viewMode = vMode;
    const subName = params.get('sub');
    const foundSub = targetGroup.subs.find((s) => s.name === subName) || targetGroup.subs[0] || null;
    state.subName = foundSub ? foundSub.name : '';
    const p = Number(params.get('p') || '1');
    if (foundSub && p >= 1 && p <= foundSub.k) {
      state.placementIdx = p - 1;
      state.activeBead = foundSub.classes[state.placementIdx][0];
    } else if (foundSub) {
      state.placementIdx = 0;
      state.activeBead = foundSub.classes[0][0];
    }
  }
}

function saveHash() {
  const params = new URLSearchParams();
  params.set('fam', state.fam);
  params.set('g', state.groupName);
  if (state.subName) {
    params.set('sub', state.subName);
    params.set('p', String(state.placementIdx + 1));
  }
  if (state.genSetId && state.genSetId !== 'catalog') {
    params.set('gs', state.genSetId);
  }
  if (state.viewMode === 'lattice') {
    params.set('v', 'lattice');
  }
  try {
    window.history.replaceState(null, '', '#' + params.toString());
  } catch {
    // ignore in restricted embeds
  }
}

function currentGroup() {
  const g = groupByKey.get(`${state.fam}:${state.groupName}`) || catalogData.groups[0];
  return enrichGroup(g);
}

function currentSub(g) {
  if (!g.subs.length) return null;
  return g.subs.find((s) => s.name === state.subName) || g.subs[0];
}

function selectGroup(fam, name) {
  state.fam = fam;
  state.groupName = name;
  state.genSetId = 'catalog';
  state.latticeModalOpen = false;
  state.walkerSteps = [];
  state.highlightedGen = null;
  state.hoverWord = null;
  state.hoverBead = null;
  const g = currentGroup();
  const list = getFilteredSubs(g);
  const pick = list[0] || g.subs[0] || null;
  if (pick) {
    state.subName = pick.name;
    state.placementIdx = 0;
    state.activeBead = pick.classes[0][0];
  } else {
    state.subName = '';
    state.placementIdx = 0;
    state.activeBead = 0;
  }
  saveHash();
  renderAll();
}

function selectSub(sub) {
  state.subName = sub.name;
  state.placementIdx = 0;
  state.activeBead = sub.classes[0][0];
  state.walkerSteps = [];
  state.highlightedGen = null;
  state.hoverWord = null;
  state.hoverBead = null;
  saveHash();
  renderAll();
}

function selectSubAndBead(sub, bead) {
  state.subName = sub.name;
  const pIdx = sub.classes.findIndex((c) => c.includes(bead));
  state.placementIdx = pIdx >= 0 ? pIdx : 0;
  state.activeBead = bead;
  state.walkerSteps = [];
  state.highlightedGen = null;
  state.hoverWord = null;
  state.hoverBead = null;
  saveHash();
  renderAll();
}

function selectBead(sub, bead) {
  const pIdx = sub.classes.findIndex((c) => c.includes(bead));
  state.placementIdx = pIdx >= 0 ? pIdx : 0;
  state.activeBead = bead;
  saveHash();
  renderAll();
}

function selectGenSet(gsId) {
  state.genSetId = gsId;
  state.walkerSteps = [];
  state.highlightedGen = null;
  saveHash();
  renderAll();
}

function getFilteredSubs(g) {
  let list = g.subs;
  if (state.filterN) list = list.filter((s) => s.n === state.filterN);
  if (state.filterBucket !== 'all') list = list.filter((s) => s.info.bucket === state.filterBucket);
  if (state.collapseAffine) {
    const byAff = new Map();
    for (const s of list) {
      if (!byAff.has(s.affKey)) byAff.set(s.affKey, []);
      byAff.get(s.affKey).push(s);
    }
    const collapsed = [];
    for (const items of byAff.values()) {
      const activeMatch = items.find((x) => x.name === state.subName);
      const rep = activeMatch || items.find((x) => x.name === x.affKey) || items[0];
      collapsed.push({ rep, siblings: items });
    }
    return collapsed.map((x) => x.rep);
  }
  return list;
}

function badgeClass(bucket) {
  if (bucket === 'cyclic') return 'is-cyclic';
  if (bucket === 'abelian') return 'is-abelian';
  if (bucket === 'normal-nonabelian') return 'is-normal-na';
  return 'is-nonnormal';
}

function bucketText(info) {
  if (info.cyclic) return 'normal · cyclic';
  if (info.normal) return 'normal';
  return 'non-normal';
}

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function copyText(text, btn) {
  let ok = false;
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.cssText = 'position:fixed;left:-9999px;top:0;font-size:16px;opacity:0;';
    document.body.appendChild(area);
    area.select();
    ok = document.execCommand('copy');
    document.body.removeChild(area);
  } catch {
    ok = false;
  }
  if (!ok && navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).catch(() => {});
  }
  if (btn) {
    const prev = btn.textContent;
    btn.textContent = 'Copied!';
    setTimeout(() => { btn.textContent = prev; }, 1100);
  }
}

let lastTilingHits = [];

function bucketColors(bucket) {
  if (bucket === 'cyclic') return { bg: '#ecfdf5', border: '#86efac', fg: '#065f46' };
  if (bucket === 'abelian') return { bg: '#eff6ff', border: '#93c5fd', fg: '#1e40af' };
  if (bucket === 'normal-nonabelian') return { bg: '#f5f3ff', border: '#c4b5fd', fg: '#5b21b6' };
  return { bg: '#fff7ed', border: '#fdba74', fg: '#9a3412' };
}

function getCachedLattice(g, list) {
  if (!g._latCache) g._latCache = new Map();
  const key = list.map((s) => s.name).join('|');
  if (!g._latCache.has(key)) g._latCache.set(key, buildLattice(list));
  return g._latCache.get(key);
}

function orderLatticeRows(ns, rowsByN, lat, list) {
  const rankInRow = new Map();
  rankInRow.set(-1, 0.5);

  const setRowRanks = (indices) => {
    const m = indices.length;
    indices.forEach((subIdx, pos) => {
      rankInRow.set(subIdx, m <= 1 ? 0.5 : pos / (m - 1));
    });
  };

  for (const n of ns.slice(1)) setRowRanks(rowsByN.get(n));

  const sortTopDown = () => {
    for (const n of ns.slice(1)) {
      const indices = rowsByN.get(n);
      const scored = indices.map((subIdx, origPos) => {
        const ps = lat.parentsOf[subIdx];
        const avg = ps.length ? ps.reduce((s, p) => s + rankInRow.get(p), 0) / ps.length : 0.5;
        return { subIdx, avg, origPos };
      });
      scored.sort((a, b) => a.avg - b.avg || a.origPos - b.origPos);
      const next = scored.map((x) => x.subIdx);
      rowsByN.set(n, next);
      setRowRanks(next);
    }
  };

  const sortBottomUp = () => {
    for (let r = ns.length - 1; r >= 1; r--) {
      const n = ns[r];
      const indices = rowsByN.get(n);
      const scored = indices.map((subIdx, origPos) => {
        const ch = lat.childrenOf[subIdx];
        const avg = ch.length ? ch.reduce((s, c) => s + rankInRow.get(c), 0) / ch.length : rankInRow.get(subIdx);
        return { subIdx, avg, origPos };
      });
      scored.sort((a, b) => a.avg - b.avg || a.origPos - b.origPos);
      const next = scored.map((x) => x.subIdx);
      rowsByN.set(n, next);
      setRowRanks(next);
    }
  };

  sortTopDown();
  sortBottomUp();
  sortTopDown();
}

function renderLatticeSvg(g, list, activeSub) {
  if (!list.length) {
    return `<div class="empty-state">No subgroups match these filters. <button type="button" class="btn is-sm" id="btn-reset-filters">Reset filters</button></div>`;
  }
  const lat = getCachedLattice(g, list);
  const rowsByN = new Map();
  for (let i = 0; i < list.length; i++) {
    const n = list[i].n;
    if (!rowsByN.has(n)) rowsByN.set(n, []);
    rowsByN.get(n).push(i);
  }
  const ns = [1, ...Array.from(rowsByN.keys()).sort((a, b) => a - b)];
  orderLatticeRows(ns, rowsByN, lat, list);

  const gs = activeGenSet(g);
  const sampleEdges = subGenEdges(g, list[0]);
  const leftGutter = 58;
  const cardW = 142;
  const cardH = 118;
  const colPitch = 160;
  const rowPitch = 162;
  const rootW = 154;
  const rootH = 44;
  const topY = 34;
  const firstRowY = 142;

  const maxCols = Math.max(1, ...Array.from(rowsByN.values()).map((a) => a.length));
  const W = Math.max(520, leftGutter + maxCols * colPitch + 28);
  const H = ns.length <= 1 ? 88 : firstRowY + (ns.length - 2) * rowPitch + cardH / 2 + 24;

  const pos = new Map();
  const fieldCenterX = leftGutter + (W - leftGutter - 14) / 2;
  pos.set(-1, [fieldCenterX, topY]);
  ns.slice(1).forEach((n, rIdx) => {
    const indices = rowsByN.get(n);
    const y = firstRowY + rIdx * rowPitch;
    const rowSpan = indices.length * colPitch;
    const startX = leftGutter + (W - leftGutter - 14 - rowSpan) / 2 + colPitch / 2;
    indices.forEach((subIdx, cIdx) => {
      pos.set(subIdx, [startX + cIdx * colPitch, y]);
    });
  });

  const activeIdx = activeSub ? list.findIndex((s) => s.name === activeSub.name) : -1;
  const relatedParents = new Set(activeIdx >= 0 ? lat.parentsOf[activeIdx] : []);
  const relatedChildren = new Set(activeIdx >= 0 ? lat.childrenOf[activeIdx] : []);

  const guides = [];
  guides.push(
    `<line x1="${leftGutter - 8}" y1="${topY}" x2="${W - 14}" y2="${topY}" stroke="#ece9e0" stroke-width="1" stroke-dasharray="3 4"/>`,
    `<rect x="10" y="${topY - 10}" width="38" height="20" rx="6" fill="#ece9e0"/>`,
    `<text x="29" y="${topY + 4}" text-anchor="middle" font-size="10.5" font-weight="750" font-family="var(--mono)" fill="#52525b">n=1</text>`
  );
  ns.slice(1).forEach((n, rIdx) => {
    const y = firstRowY + rIdx * rowPitch;
    guides.push(
      `<line x1="${leftGutter - 8}" y1="${y}" x2="${W - 14}" y2="${y}" stroke="#ece9e0" stroke-width="1" stroke-dasharray="3 4"/>`,
      `<rect x="10" y="${y - 10}" width="38" height="20" rx="6" fill="#ffffff" stroke="#e4e1d8"/>`,
      `<text x="29" y="${y + 4}" text-anchor="middle" font-size="10.5" font-weight="750" font-family="var(--mono)" fill="#52525b">n=${n}</text>`
    );
  });

  const baseEdges = [];
  const hotEdges = [];
  const pushEdge = (x1, y1Bottom, x2, y2Top, isHot) => {
    const midY = (y1Bottom + y2Top) / 2;
    const d = `M ${x1.toFixed(1)} ${y1Bottom.toFixed(1)} C ${x1.toFixed(1)} ${midY.toFixed(1)} ${x2.toFixed(1)} ${midY.toFixed(1)} ${x2.toFixed(1)} ${y2Top.toFixed(1)}`;
    if (isHot) {
      hotEdges.push(`<path d="${d}" fill="none" stroke="#2563eb" stroke-width="2.5" opacity="0.96"/>`);
    } else {
      baseEdges.push(`<path d="${d}" fill="none" stroke="#cbd5e1" stroke-width="1.45" opacity="0.88"/>`);
    }
  };

  for (const childIdx of lat.topChildren) {
    const [x1, y1] = pos.get(-1);
    const [x2, y2] = pos.get(childIdx);
    pushEdge(x1, y1 + rootH / 2, x2, y2 - cardH / 2, childIdx === activeIdx);
  }
  for (let i = 0; i < list.length; i++) {
    const [x2, y2] = pos.get(i);
    for (const pIdx of lat.parentsOf[i]) {
      const [x1, y1] = pos.get(pIdx);
      pushEdge(x1, y1 + cardH / 2, x2, y2 - cardH / 2, i === activeIdx || pIdx === activeIdx);
    }
  }

  const nodes = [];
  const [gx, gy] = pos.get(-1);
  const gLabel = dispSym(g.name);
  nodes.push(
    `<g class="lat-root">` +
      `<rect x="${(gx - rootW / 2).toFixed(1)}" y="${(gy - rootH / 2).toFixed(1)}" width="${rootW}" height="${rootH}" rx="12" fill="#18181b"/>` +
      `<text x="${(gx - rootW / 2 + 14).toFixed(1)}" y="${(gy - 2).toFixed(1)}" font-size="13.5" font-weight="800" font-family="var(--mono)" fill="#ffffff">${esc(gLabel)}</text>` +
      `<text x="${(gx - rootW / 2 + 14).toFixed(1)}" y="${(gy + 12).toFixed(1)}" font-size="9.5" fill="#d4d4d8">Parent group · 1 color</text>` +
      renderRootMiniGraph(sampleEdges, gx + rootW / 2 - 22, gy + 3) +
      `</g>`
  );

  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    const [x, y] = pos.get(i);
    const cardX = x - cardW / 2;
    const cardY = y - cardH / 2;
    const isSel = i === activeIdx;
    const isRel = relatedParents.has(i) || relatedChildren.has(i);
    const fill = isSel ? '#eff6ff' : isRel ? '#f8fafc' : '#ffffff';
    const stroke = isSel ? '#1d4ed8' : isRel ? '#475569' : s.info.normal ? '#15805d' : '#c2410c';
    const sw = isSel ? 2.5 : isRel ? 1.8 : 1.3;

    const sibCount = state.collapseAffine ? g.subs.filter((xSub) => xSub.affKey === s.affKey).length : 1;
    const tag = (!state.collapseAffine || sibCount === 1) && s.name.includes('#') ? '#' + s.name.split('#')[1] : '';
    const rawLabel = `${dispSym(s.type)}[${s.n}]${tag}`;
    const label = rawLabel.length > 11 ? rawLabel.slice(0, 10) + '…' : rawLabel;
    const bCol = bucketColors(s.info.bucket);
    const shortBadge = s.info.label === 'D₃ (reg)' ? 'D₃' : s.info.label;
    const badgeW = shortBadge.length >= 4 ? 40 : 33;
    const badgeX = cardX + cardW - badgeW - 7;
    const metaLeft = s.normal ? 'normal · .1' : `${s.k} placements`;
    const metaRight = sibCount > 1 ? `×${sibCount} #k` : `|P|=${s.info.order}`;

    const sgHtml = renderLatticeSchreier({
      sub: s,
      genEdges: subGenEdges(g, s),
      info: s.info,
      width: 112,
      height: 62,
      isSelected: isSel,
      activeBead: isSel ? state.activeBead : 0,
      classes: s.classes,
    });

    nodes.push(
      `<g class="lat-node${isSel ? ' is-selected' : ''}" data-sub="${esc(s.name)}" role="button" tabindex="0">` +
        `<title>${esc(dispSym(s.name))} (${esc(s.info.label)}, ${s.k} placement${s.k === 1 ? '' : 's'}) — click card for subgroup, or click any bead</title>` +
        `<rect class="lat-card-bg" x="${cardX.toFixed(1)}" y="${cardY.toFixed(1)}" width="${cardW}" height="${cardH}" rx="11" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>` +
        `<text x="${(cardX + 9).toFixed(1)}" y="${(cardY + 16).toFixed(1)}" font-size="11" font-weight="750" font-family="var(--mono)" fill="#18181b">${esc(label)}</text>` +
        `<rect x="${badgeX.toFixed(1)}" y="${(cardY + 5).toFixed(1)}" width="${badgeW}" height="15" rx="7.5" fill="${bCol.bg}" stroke="${bCol.border}" stroke-width="0.9"/>` +
        `<text x="${(badgeX + badgeW / 2).toFixed(1)}" y="${(cardY + 15).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="700" fill="${bCol.fg}">${esc(shortBadge)}</text>` +
        `<rect x="${(x - 56).toFixed(1)}" y="${(cardY + 25).toFixed(1)}" width="112" height="62" rx="7" fill="#faf9f6" stroke="#ece9e0" stroke-width="1"/>` +
        `<g transform="translate(${(x - 56).toFixed(1)}, ${(cardY + 25).toFixed(1)})">${sgHtml}</g>` +
        `<text x="${(cardX + 9).toFixed(1)}" y="${(cardY + cardH - 10).toFixed(1)}" font-size="9.5" font-weight="600" fill="#52525b">${esc(metaLeft)}</text>` +
        `<text x="${(cardX + cardW - 9).toFixed(1)}" y="${(cardY + cardH - 10).toFixed(1)}" text-anchor="end" font-size="9.5" font-weight="600" fill="#71717a">${esc(metaRight)}</text>` +
        `</g>`
    );
  }

  const isFit = state.latticeZoom === 'fit';
  const zoomScale = isFit ? 1 : Number(state.latticeZoom || '100') / 100;
  const svgW = Math.round(W * zoomScale);
  const svgH = Math.round(H * zoomScale);

  const legendChips = sampleEdges
    .map(
      (ge) =>
        `<span class="lat-leg-chip" title="${esc(ge.longDesc)}"><span class="g-dot" style="background:${ge.stroke}"></span><code>${esc(ge.gen)}</code> ${esc(ge.shortDesc)}</span>`
    )
    .join('');

  return {
    W,
    H,
    svgW,
    svgH,
    isFit,
    sampleEdges,
    gs,
    legendChips,
    svgHtml: `
      <svg class="lattice-svg${isFit ? ' is-fit' : ''}" viewBox="0 0 ${W} ${H}" width="${svgW}" height="${svgH}" role="region" aria-label="Subgroup inclusion lattice with Schreier graphs">
        <defs>${renderLatticeMarkerDefs(sampleEdges)}</defs>
        ${guides.join('')}
        ${baseEdges.join('')}
        ${hotEdges.join('')}
        ${nodes.join('')}
      </svg>
    `,
  };
}

function renderCompactLatticeSvg(g, list, activeSub) {
  if (!list.length) {
    return `<div class="empty-state">No subgroups match these filters. <button type="button" class="btn is-sm" id="btn-reset-filters">Reset filters</button></div>`;
  }
  const lat = getCachedLattice(g, list);
  const rowsByN = new Map();
  for (let i = 0; i < list.length; i++) {
    const n = list[i].n;
    if (!rowsByN.has(n)) rowsByN.set(n, []);
    rowsByN.get(n).push(i);
  }
  const ns = [1, ...Array.from(rowsByN.keys()).sort((a, b) => a - b)];
  orderLatticeRows(ns, rowsByN, lat, list);

  const rowH = 54;
  const maxCols = Math.max(1, ...Array.from(rowsByN.values()).map((a) => a.length));
  const W = Math.max(360, maxCols * 88 + 32);
  const H = ns.length * rowH + 24;

  const pos = new Map();
  pos.set(-1, [W / 2, 24]);
  ns.slice(1).forEach((n, rIdx) => {
    const indices = rowsByN.get(n);
    const y = 24 + (rIdx + 1) * rowH;
    const gap = W / (indices.length + 1);
    indices.forEach((subIdx, cIdx) => {
      pos.set(subIdx, [gap * (cIdx + 1), y]);
    });
  });

  const activeIdx = activeSub ? list.findIndex((s) => s.name === activeSub.name) : -1;
  const relatedParents = new Set(activeIdx >= 0 ? lat.parentsOf[activeIdx] : []);
  const relatedChildren = new Set(activeIdx >= 0 ? lat.childrenOf[activeIdx] : []);

  const edges = [];
  for (const childIdx of lat.topChildren) {
    const [x1, y1] = pos.get(-1);
    const [x2, y2] = pos.get(childIdx);
    const hot = childIdx === activeIdx;
    edges.push(
      `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${hot ? '#1d4ed8' : '#cbd5e1'}" stroke-width="${hot ? 2.2 : 1.2}"/>`
    );
  }
  for (let i = 0; i < list.length; i++) {
    const [x2, y2] = pos.get(i);
    for (const pIdx of lat.parentsOf[i]) {
      const [x1, y1] = pos.get(pIdx);
      const hot = i === activeIdx || pIdx === activeIdx;
      edges.push(
        `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${hot ? '#1d4ed8' : '#cbd5e1'}" stroke-width="${hot ? 2.2 : 1.2}"/>`
      );
    }
  }

  const nodes = [];
  const [gx, gy] = pos.get(-1);
  nodes.push(
    `<g><rect x="${(gx - 38).toFixed(1)}" y="${(gy - 13).toFixed(1)}" width="76" height="26" rx="13" fill="#18181b"/>` +
      `<text x="${gx.toFixed(1)}" y="${(gy + 4).toFixed(1)}" text-anchor="middle" font-size="11.5" font-weight="700" font-family="var(--mono)" fill="#ffffff">${esc(dispSym(g.name))}</text></g>`
  );

  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    const [x, y] = pos.get(i);
    const isSel = i === activeIdx;
    const isRel = relatedParents.has(i) || relatedChildren.has(i);
    const fill = isSel ? '#eff6ff' : isRel ? '#f8fafc' : '#ffffff';
    const stroke = isSel ? '#1d4ed8' : isRel ? '#475569' : s.info.normal ? '#15805d' : '#c2410c';
    const sw = isSel ? 2.4 : 1.4;
    const label = dispSym(s.type) + `[${s.n}]` + (s.name.includes('#') ? '#' + s.name.split('#')[1] : '');
    const rx = s.info.cyclic ? 13 : s.info.normal ? 8 : 4;
    nodes.push(
      `<g class="lat-node" data-sub="${esc(s.name)}" role="button" tabindex="0">` +
        `<rect x="${(x - 40).toFixed(1)}" y="${(y - 14).toFixed(1)}" width="80" height="28" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>` +
        `<text x="${x.toFixed(1)}" y="${(y + 1).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" font-family="var(--mono)" fill="#18181b">${esc(label)}</text>` +
        `<text x="${x.toFixed(1)}" y="${(y + 11).toFixed(1)}" text-anchor="middle" font-size="8.5" fill="#64748b">${esc(s.info.label)}${s.k > 1 ? ` · .1..${s.k}` : ''}</text>` +
        `</g>`
    );
  }

  return `
    <div class="compact-lat-head">
      <span class="filter-label" style="margin-right:0;">Hasse lattice</span>
      <button type="button" class="btn is-sm" data-lattice-popout="open" title="Open large subgroup lattice with clickable Schreier graphs">Pop out ⤢</button>
    </div>
    <div class="lattice-wrap-compact">
      <svg class="lattice-svg-compact" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${edges.join('')}${nodes.join('')}</svg>
    </div>
  `;
}

function renderLatticeModal(g, list, activeSub) {
  const gs = activeGenSet(g);
  const genSetBar =
    g.genSets.length > 1
      ? `<div class="genset-bar">${g.genSets
          .map(
            (item) =>
              `<button type="button" class="genset-pill ${item.id === gs.id ? 'is-active' : ''}" data-gs="${esc(item.id)}">${esc(item.label)}</button>`
          )
          .join('')}</div>`
      : '';

  const zoomBtns = [
    ['fit', 'Fit'],
    ['75', '75%'],
    ['100', '100%'],
    ['125', '125%'],
  ]
    .map(
      ([val, lbl]) =>
        `<button type="button" class="${state.latticeZoom === val ? 'is-active' : ''}" data-lat-zoom="${val}">${lbl}</button>`
    )
    .join('');

  const body = !list.length
    ? `<div class="empty-state">No subgroups match these filters. <button type="button" class="btn is-sm" id="btn-reset-filters">Reset filters</button></div>`
    : (() => {
        const rendered = renderLatticeSvg(g, list, activeSub);
        return (
          `<div class="lattice-legend">${rendered.legendChips}</div>` +
          `<div class="lattice-wrap lattice-modal-wrap">${rendered.svgHtml}</div>`
        );
      })();

  const selBadge = activeSub
    ? `<span class="badge">${esc(dispSym(activeSub.name))}.${state.placementIdx + 1}</span>`
    : '';

  return `
    <div class="lattice-modal-backdrop" id="lattice-modal-backdrop" role="dialog" aria-modal="true" aria-label="Expanded subgroup lattice">
      <div class="lattice-modal">
        <div class="lattice-head">
          <div>
            <div class="hero-title-wrap">
              <h2>Subgroup Inclusion Lattice — ${esc(dispSym(g.name))}</h2>
              ${selBadge}
            </div>
            <span class="stage-hint">Click any Schreier graph card or colored bead to select and jump to tiling</span>
          </div>
          <div class="lattice-tools">
            ${genSetBar}
            <label class="toggle-check">
              <input type="checkbox" id="chk-aff-modal" ${state.collapseAffine ? 'checked' : ''}>
              <span>Collapse affine (#k)</span>
            </label>
            <div class="view-seg lattice-zoom" role="group" aria-label="Lattice zoom">${zoomBtns}</div>
            <button type="button" class="btn is-sm" id="btn-lattice-close">Close ✕</button>
          </div>
        </div>
        ${body}
      </div>
    </div>
  `;
}

function renderAll() {
  const root = document.getElementById('app');
  const g = currentGroup();
  const sub = currentSub(g);
  const famGroups = catalogData.groups.filter((x) => x.fam === state.fam);
  const visibleSubs = getFilteredSubs(g);

  const bucketFiltered = state.filterBucket === 'all'
    ? g.subs
    : g.subs.filter((s) => s.info.bucket === state.filterBucket);
  const countByN = new Map();
  for (let n = 2; n <= 6; n++) countByN.set(n, 0);
  const seenAffPerN = new Map();
  for (const s of bucketFiltered) {
    if (state.collapseAffine) {
      const k = `${s.n}:${s.affKey}`;
      if (seenAffPerN.has(k)) continue;
      seenAffPerN.set(k, true);
    }
    countByN.set(s.n, (countByN.get(s.n) || 0) + 1);
  }

  const affSiblings = sub ? g.subs.filter((s) => s.affKey === sub.affKey) : [];

  const topbar = `
    <header class="topbar">
      <div class="topbar-inner">
        <div class="brand">
          <h1>Coset Schreier Graph</h1>
          <span class="brand-sub">Subgroup selector · <a href="https://github.com/vbulatov2011/colorsym-catalog" target="_blank" rel="noopener">vbulatov2011/colorsym-catalog</a> (2–6 colors)</span>
        </div>
        <div class="fam-tabs" role="tablist" aria-label="Symmetry families">
          ${catalogData.families
            .map((f) => {
              const cnt = catalogData.groups.filter((x) => x.fam === f.id).length;
              return `<button type="button" class="fam-tab ${f.id === state.fam ? 'is-active' : ''}" data-fam="${esc(f.id)}">${esc(f.title)} <span class="cnt">${cnt}</span></button>`;
            })
            .join('')}
        </div>
      </div>
    </header>
    <div class="group-rail-wrap">
      <div class="group-rail" role="listbox" aria-label="Parent group">
        ${famGroups
          .map((fg) => {
            const active = fg.name === g.name;
            const cnt = fg.subs.length;
            return (
              `<button type="button" class="grp-pill ${active ? 'is-active' : ''} ${cnt === 0 ? 'is-empty' : ''}" data-group="${esc(fg.name)}">` +
              `<span class="sym">${esc(dispSym(fg.name))}</span>` +
              (fg.hm ? `<span class="hm">${esc(fg.hm)}</span>` : '') +
              `<span class="gcnt">${cnt}</span>` +
              `</button>`
            );
          })
          .join('')}
      </div>
    </div>
  `;

  const browserHtml = `
    <aside class="browser-col">
      <div class="panel filter-block">
        <div class="filter-row">
          <span class="filter-label">Colors</span>
          <button type="button" class="pill ${state.filterN === 0 ? 'is-active' : ''}" data-fn="0">All</button>
          ${[2, 3, 4, 5, 6]
            .map((n) => {
              const c = countByN.get(n) || 0;
              return `<button type="button" class="pill ${state.filterN === n ? 'is-active' : ''}" data-fn="${n}" ${c === 0 ? 'disabled' : ''}>${n}<span class="mini-n">(${c})</span></button>`;
            })
            .join('')}
        </div>
        <div class="filter-row">
          <span class="filter-label">Action</span>
          ${[
            ['all', 'All'],
            ['cyclic', 'Cyclic Cₙ'],
            ['abelian', 'V₄'],
            ['normal-nonabelian', 'Normal D₃'],
            ['non-normal', 'Non-normal'],
          ]
            .map(
              ([id, lbl]) =>
                `<button type="button" class="pill ${state.filterBucket === id ? 'is-active' : ''}" data-fb="${id}">${lbl}</button>`
            )
            .join('')}
        </div>
        <div class="toolbar-row">
          <label class="toggle-check">
            <input type="checkbox" id="chk-aff" ${state.collapseAffine ? 'checked' : ''}>
            <span>Collapse affine (#k)</span>
          </label>
          <div class="toolbar-right">
            <div class="view-seg" role="group" aria-label="Browser view">
              <button type="button" class="${state.viewMode === 'cards' ? 'is-active' : ''}" data-view="cards">Cards</button>
              <button type="button" class="${state.viewMode === 'lattice' ? 'is-active' : ''}" data-view="lattice">Lattice</button>
            </div>
            <button type="button" class="btn is-sm popout-trigger" data-lattice-popout="open" title="Open large subgroup lattice with clickable Schreier graphs" aria-label="Pop out large lattice" ${g.subs.length ? '' : 'disabled'}>⤢</button>
          </div>
        </div>
        <div class="sub-count">
          Showing <strong>${visibleSubs.length}</strong>${state.collapseAffine && visibleSubs.length < g.subs.length ? ` affine (${g.subs.length} total)` : ''} subgroup${visibleSubs.length === 1 ? '' : 's'} of <code>${esc(dispSym(g.name))}</code>
        </div>
      </div>

      <div class="panel">
        ${
          !g.subs.length
            ? `<div class="empty-state"><strong>${esc(dispSym(g.name))}</strong> has no proper subgroups of index 2–6.<br><span style="font-size:12px;">For instance, the triangle group 237 is simple up to much higher index.</span></div>`
            : state.viewMode === 'lattice'
              ? renderCompactLatticeSvg(g, visibleSubs, sub)
              : !visibleSubs.length
                ? `<div class="empty-state">No subgroups match these filters. <button type="button" class="btn is-sm" id="btn-reset-filters">Reset filters</button></div>`
                : `<div class="sub-grid">${visibleSubs
                    .map((s) => {
                      const active = sub && s.name === sub.name;
                      const shortName = s.name.split('/')[1] || s.name;
                      const sibCount = state.collapseAffine
                        ? g.subs.filter((x) => x.affKey === s.affKey).length
                        : 1;
                      const edges = subGenEdges(g, s);
                      return (
                        `<button type="button" class="sub-card ${active ? 'is-active' : ''}" data-sub="${esc(s.name)}">` +
                        `<div class="sub-card-top">` +
                        `<span class="sub-card-name" title="${esc(dispSym(s.name))}">${esc(dispSym(shortName))}</span>` +
                        `<span class="badge ${badgeClass(s.info.bucket)}">${esc(s.info.label)}</span>` +
                        `</div>` +
                        renderMiniSchreier(s, edges, s.info, active, active ? state.activeBead : 0) +
                        `<div class="sub-card-meta">` +
                        `<span>${s.normal ? 'normal · .1' : `${s.k} placements`}</span>` +
                        (sibCount > 1 ? `<span>×${sibCount} #k</span>` : `<span>|P|=${s.info.order}</span>`) +
                        `</div>` +
                        `</button>`
                      );
                    })
                    .join('')}</div>`
        }
        ${
          affSiblings.length > 1 && state.collapseAffine && sub
            ? `<div class="aff-bar"><span class="filter-label">Orientation (#k)</span>${affSiblings
                .map((sib) => {
                  const tag = sib.name.includes('#') ? '#' + sib.name.split('#')[1] : '#1';
                  return `<button type="button" class="rel-chip ${sib.name === sub.name ? 'is-active' : ''}" style="${sib.name === sub.name ? 'border-color:var(--accent);background:var(--accent-soft);font-weight:700;' : ''}" data-sub="${esc(sib.name)}">${esc(tag)}</button>`;
                })
                .join('')}</div>`
            : ''
        }
      </div>
    </aside>
  `;

  const prevWrap = document.querySelector('.lattice-modal-wrap');
  const scrollSnap = prevWrap
    ? { key: `${state.fam}:${state.groupName}`, left: prevWrap.scrollLeft, top: prevWrap.scrollTop }
    : null;

  const stageHtml = sub ? renderStageHtml(g, sub) : renderEmptyStageHtml(g);
  const modalHtml = state.latticeModalOpen && g.subs.length ? renderLatticeModal(g, visibleSubs, sub) : '';

  root.innerHTML = `${topbar}<main class="workspace">${browserHtml}${stageHtml}</main>${modalHtml}`;
  bindEvents(g, sub);
  if (state.latticeModalOpen && g.subs.length) {
    const newWrap = document.querySelector('.lattice-modal-wrap');
    if (newWrap) {
      if (scrollSnap && scrollSnap.key === `${state.fam}:${state.groupName}`) {
        newWrap.scrollLeft = scrollSnap.left;
        newWrap.scrollTop = scrollSnap.top;
      } else if (newWrap.scrollWidth > newWrap.clientWidth) {
        newWrap.scrollLeft = Math.round((newWrap.scrollWidth - newWrap.clientWidth) / 2);
      }
    }
  }
  drawTilingStage(g, sub);
}

function renderEmptyStageHtml(g) {
  const gs = activeGenSet(g);
  return `
    <section class="stage-col">
      <div class="panel">
        <div class="hero-head">
          <div class="hero-title-wrap">
            <span class="hero-notation">${esc(dispSym(g.name))}</span>
            <span class="badge">No index 2–6 colorings</span>
          </div>
        </div>
      </div>
      <div class="panel stage-card" data-ss-id="tiling-stage">
        <div class="stage-head">
          <h2>Uncolored Fundamental Domain & Tiling</h2>
          <span class="stage-hint">1 color (trivial subgroup)</span>
        </div>
        <div class="tiling-wrap">
          <canvas id="tiling-canvas" class="tiling-canvas ${g.fam === 'polyhedral' ? 'is-sphere' : ''}"></canvas>
        </div>
      </div>
      <div class="panel details-grid" data-ss-id="details-panel">
        <div class="action-wrap">
          <table class="action-table">
            <thead><tr><th style="text-align:left;">gen</th><th style="text-align:left;">description</th></tr></thead>
            <tbody>
              ${gs.specs
                .map(
                  (sp) =>
                    `<tr><td class="gen-cell">${esc(sp.gen)}${sp.word !== sp.gen ? `<span class="gen-word-tag">=${esc(sp.word)}</span>` : ''}</td><td class="desc-cell" title="${esc(sp.longDesc)}">${esc(sp.shortDesc)}</td></tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
        <div class="facts-list">
          <div class="facts-row"><span class="facts-label">Relators</span><code>${esc(g.rels)}</code></div>
        </div>
      </div>
    </section>
  `;
}

function walkerState(sub) {
  if (!state.walkerSteps.length) {
    return { bead: null, word: '', display: 'e' };
  }
  let bead = state.activeBead;
  let word = '';
  const parts = [];
  for (const st of state.walkerSteps) {
    bead = st.perm[bead];
    word += st.word;
    parts.push(st.gen);
  }
  return { bead, word, display: parts.join('·') };
}

function renderStageHtml(g, sub) {
  const gs = activeGenSet(g);
  const edges = subGenEdges(g, sub);
  const fullNotation = `${dispSym(sub.name)}.${state.placementIdx + 1}`;
  const catUrl = catalogEntryUrl(g, sub.name);
  const wk = walkerState(sub);
  const activeCol = PALETTE[state.activeBead % PALETTE.length];
  const silentAtHome = edges.filter((ge) => ge.perm && ge.perm[state.activeBead] === state.activeBead).map((ge) => ge.gen);
  const activeAtHome = edges.filter((ge) => ge.perm && ge.perm[state.activeBead] !== state.activeBead).map((ge) => ge.gen);

  const lat = buildLattice(g.subs);
  const sIdx = g.subs.findIndex((s) => s.name === sub.name);
  const parents = sIdx >= 0 ? lat.parentsOf[sIdx].map((i) => g.subs[i]) : [];
  const children = sIdx >= 0 ? lat.childrenOf[sIdx].map((i) => g.subs[i]) : [];

  return `
    <section class="stage-col">
      <div class="panel" data-ss-id="hero-banner">
        <div class="hero-head">
          <div class="hero-title-wrap">
            <span class="hero-notation" id="hero-notation">${esc(fullNotation)}</span>
            <span class="badge ${badgeClass(sub.info.bucket)}">${esc(sub.info.label)} · ${esc(bucketText(sub.info))}</span>
            <span class="badge">${sub.n} colors</span>
            <span class="badge">H = ${esc(dispSym(sub.type))}</span>
          </div>
          <div class="hero-actions">
            <button type="button" class="btn is-sm" id="btn-copy">Copy notation</button>
            <a class="btn is-sm" href="${esc(catUrl)}" target="_blank" rel="noopener">Catalog ↗</a>
          </div>
        </div>
        <div class="placement-bar">
          <span class="filter-label">Coset placement</span>
          <div class="pl-pills" id="pl-pills">
            ${sub.classes
              .map((cls, idx) => {
                const repBead = cls[0];
                const isAct = idx === state.placementIdx;
                const dotBead = isAct ? state.activeBead : repBead;
                const col = PALETTE[dotBead % PALETTE.length];
                return (
                  `<button type="button" class="pl-pill ${isAct ? 'is-active' : ''}" data-pl="${idx}">` +
                  `<span class="swatch-dot" style="background:${col.hex}"></span>` +
                  `.${idx + 1}` +
                  (cls.length > 1 ? ` <span style="opacity:.65;font-weight:500;">(${cls.join(',')})</span>` : '') +
                  `</button>`
                );
              })
              .join('')}
          </div>
          <span class="stage-hint">
            ${
              sub.k === 1
                ? 'Normal subgroup: all colors share the same local stabilizer (.1 = .o).'
                : `Non-normal: ${sub.k} distinct placements — home tile is color ${state.activeBead} (${activeCol.name}).`
            }
          </span>
        </div>
      </div>

      <div class="dual-stage">
        <div class="panel stage-card" data-ss-id="schreier-stage">
          <div class="stage-head">
            <h2>Coset Schreier Graph</h2>
            <span class="stage-hint">Click any bead to switch placement</span>
          </div>
          ${
            g.genSets.length > 1
              ? `<div class="genset-bar" role="group" aria-label="Generating sets">
                  <span class="filter-label">Generators</span>
                  ${g.genSets
                    .map(
                      (item) =>
                        `<button type="button" class="genset-pill ${item.id === gs.id ? 'is-active' : ''}" data-gs="${esc(item.id)}">${esc(item.label)}</button>`
                    )
                    .join('')}
                </div>`
              : ''
          }
          <div class="schreier-box" id="schreier-box">
            ${renderSchreierGraph({
              sub,
              genEdges: edges,
              info: sub.info,
              activeBead: state.activeBead,
              highlightedGen: state.highlightedGen,
              walkerBead: state.hoverBead !== null ? state.hoverBead : wk.bead,
              classes: sub.classes,
            })}
          </div>
          <div class="gen-strip" id="gen-strip" title="Hover to highlight edges & geometry; click to step Word Walker">
            <span class="filter-label">Step</span>
            ${edges
              .map(
                (ge) =>
                  `<button type="button" class="gen-chip" data-step-gen="${esc(ge.gen)}" title="${esc(ge.longDesc)}${ge.word !== ge.gen ? ` (= ${ge.word})` : ''}">` +
                  `<span class="g-dot" style="background:${ge.stroke}"></span>` +
                  `<span>${esc(ge.gen)}</span>` +
                  `<span class="g-desc">${esc(ge.shortDesc)}</span>` +
                  `<span class="g-cyc">${esc(ge.cycles)}</span>` +
                  `</button>`
              )
              .join('')}
          </div>
          <div class="walker-bar" id="walker-bar">
            <span>Word: <span class="walker-word" id="walker-word">${esc(wk.display)}</span> → color <strong>${wk.bead !== null ? wk.bead : state.activeBead}</strong></span>
            <span>
              <button type="button" class="btn is-sm" id="btn-walk-undo" ${state.walkerSteps.length ? '' : 'disabled'}>Undo</button>
              <button type="button" class="btn is-sm" id="btn-walk-reset" ${state.walkerSteps.length ? '' : 'disabled'}>Reset</button>
            </span>
          </div>
        </div>

        <div class="panel stage-card" data-ss-id="tiling-stage">
          <div class="stage-head">
            <h2>Live Coset Tiling</h2>
            <span class="stage-hint">${g.fam === 'polyhedral' ? 'Drag sphere to rotate · tap tile' : 'Hover or tap any tile'}</span>
          </div>
          <div class="tiling-wrap">
            <canvas id="tiling-canvas" class="tiling-canvas ${g.fam === 'polyhedral' ? 'is-sphere' : ''}"></canvas>
          </div>
          <div class="tiling-controls">
            <div class="tiling-toggles">
              <label class="toggle-check"><input type="checkbox" id="chk-seams" ${state.hideSameSeams ? 'checked' : ''}><span>Merge same-color</span></label>
              <label class="toggle-check"><input type="checkbox" id="chk-hdom" ${state.showHDomain ? 'checked' : ''}><span>H-domain</span></label>
              <label class="toggle-check"><input type="checkbox" id="chk-motifs" ${state.showMotifs ? 'checked' : ''}><span>Motifs</span></label>
            </div>
            <span class="tile-readout" id="tile-readout">Home: e → color ${state.activeBead}</span>
          </div>
        </div>
      </div>

      <div class="panel details-grid" data-ss-id="details-panel">
        <div class="action-wrap">
          <table class="action-table" aria-label="Generator descriptions and color permutations">
            <thead>
              <tr>
                <th style="text-align:left;">gen</th>
                <th style="text-align:left;">description</th>
                ${Array.from({ length: sub.n }, (_, i) => `<th><span class="sw-pill" style="background:${PALETTE[i].hex};color:${PALETTE[i].fg}">${i}</span></th>`).join('')}
                <th style="text-align:left;">cycles</th>
              </tr>
            </thead>
            <tbody>
              ${edges
                .map((ge) => {
                  const dot = `<span class="swatch-dot" style="background:${ge.stroke};margin-right:4px;"></span>`;
                  const wordTag = ge.word !== ge.gen ? `<span class="gen-word-tag">=${esc(ge.word)}</span>` : '';
                  const cells = ge.perm
                    .map((img) => `<td><span class="sw-pill" style="background:${PALETTE[img].hex};color:${PALETTE[img].fg}">${img}</span></td>`)
                    .join('');
                  return (
                    `<tr data-hover-gen="${esc(ge.gen)}" title="${esc(ge.longDesc)}">` +
                    `<td class="gen-cell">${dot}${esc(ge.gen)}${wordTag}</td>` +
                    `<td class="desc-cell">${esc(ge.shortDesc)}</td>` +
                    `${cells}` +
                    `<td class="cyc-cell">${esc(ge.cycles)}</td>` +
                    `</tr>`
                  );
                })
                .join('')}
            </tbody>
          </table>
        </div>
        <div class="facts-list">
          <div class="facts-row">
            <span class="facts-label">Relators</span>
            <code>${esc(g.rels)}</code>
          </div>
          <div class="facts-row">
            <span class="facts-label">At bead ${state.activeBead}</span>
            <span>Silent (H-stabilizer): <code>${silentAtHome.length ? esc(silentAtHome.join(', ')) : 'none'}</code> · Active: <code>${activeAtHome.length ? esc(activeAtHome.join(', ')) : 'none'}</code></span>
          </div>
          ${
            parents.length
              ? `<div class="facts-row"><span class="facts-label">Supergroups</span>${parents
                  .slice(0, 6)
                  .map((p) => `<button type="button" class="rel-chip" data-sub="${esc(p.name)}">${esc(dispSym(p.name.split('/')[1]))}</button>`)
                  .join('')}</div>`
              : ''
          }
          ${
            children.length
              ? `<div class="facts-row"><span class="facts-label">Subgroups</span>${children
                  .slice(0, 6)
                  .map((c) => `<button type="button" class="rel-chip" data-sub="${esc(c.name)}">${esc(dispSym(c.name.split('/')[1]))}</button>`)
                  .join('')}</div>`
              : ''
          }
        </div>
      </div>
    </section>
  `;
}

function renderWorkspaceOnly() {
  const g = currentGroup();
  const sub = currentSub(g);
  if (!sub) return;
  const edges = subGenEdges(g, sub);
  const wk = walkerState(sub);
  const heroEl = document.getElementById('hero-notation');
  if (heroEl) heroEl.textContent = `${dispSym(sub.name)}.${state.placementIdx + 1}`;
  const schreierBox = document.getElementById('schreier-box');
  if (schreierBox) {
    schreierBox.innerHTML = renderSchreierGraph({
      sub,
      genEdges: edges,
      info: sub.info,
      activeBead: state.activeBead,
      highlightedGen: state.highlightedGen,
      walkerBead: state.hoverBead !== null ? state.hoverBead : wk.bead,
      classes: sub.classes,
    });
    bindSchreierBeads(sub);
  }
  const wBar = document.getElementById('walker-bar');
  if (wBar) {
    const wb = wk.bead !== null ? wk.bead : state.activeBead;
    wBar.querySelector('span').innerHTML = `Word: <span class="walker-word" id="walker-word">${esc(wk.display)}</span> → color <strong>${wb}</strong>`;
    const u = document.getElementById('btn-walk-undo');
    const r = document.getElementById('btn-walk-reset');
    if (u) u.disabled = !state.walkerSteps.length;
    if (r) r.disabled = !state.walkerSteps.length;
  }
  document.querySelectorAll('#pl-pills .pl-pill').forEach((btn) => {
    const idx = Number(btn.getAttribute('data-pl'));
    btn.classList.toggle('is-active', idx === state.placementIdx);
  });
  drawTilingStage(g, sub);
}

function drawTilingStage(g, sub) {
  const canvas = document.getElementById('tiling-canvas');
  if (!canvas) return;
  const dummyPerms = Object.fromEntries(g.gens.map((ch) => [ch, [0]]));
  const edges = sub ? subGenEdges(g, sub) : [];
  const wk = sub ? walkerState(sub) : { word: '' };
  const highlightedGenEdge = state.highlightedGen
    ? edges.find((e) => e.gen === state.highlightedGen) || null
    : null;
  const res = renderTiling(canvas, {
    group: g,
    sub: sub || { n: 1, f: [] },
    genPerms: sub ? sub.genPerms : dummyPerms,
    activeBead: sub ? state.activeBead : 0,
    hideSameSeams: state.hideSameSeams,
    showHDomain: state.showHDomain,
    showMotifs: state.showMotifs,
    walkerWord: wk.word,
    hoverWord: state.hoverWord,
    highlightedGenEdge,
    sphereRot: state.sphereRot,
  });
  lastTilingHits = res.hitList;
}

function bindSchreierBeads(sub) {
  document.querySelectorAll('#schreier-box .sg-bead').forEach((el) => {
    const go = () => selectBead(sub, Number(el.getAttribute('data-bead')));
    el.addEventListener('click', go);
    el.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        go();
      }
    });
  });
}

function bindEvents(g, sub) {
  document.querySelectorAll('.fam-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      const fam = btn.getAttribute('data-fam');
      const first = catalogData.groups.find((x) => x.fam === fam && x.subs.length > 0) || catalogData.groups.find((x) => x.fam === fam);
      if (first) selectGroup(fam, first.name);
    });
  });

  document.querySelectorAll('.grp-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectGroup(state.fam, btn.getAttribute('data-group'));
    });
  });

  document.querySelectorAll('[data-fn]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.filterN = Number(btn.getAttribute('data-fn'));
      const list = getFilteredSubs(g);
      if (list.length && (!sub || !list.some((x) => x.name === sub.name))) {
        selectSub(list[0]);
      } else {
        renderAll();
      }
    });
  });

  document.querySelectorAll('[data-fb]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.filterBucket = btn.getAttribute('data-fb');
      const list = getFilteredSubs(g);
      if (list.length && (!sub || !list.some((x) => x.name === sub.name))) {
        selectSub(list[0]);
      } else {
        renderAll();
      }
    });
  });

  const chkAff = document.getElementById('chk-aff');
  if (chkAff) {
    chkAff.addEventListener('change', () => {
      state.collapseAffine = chkAff.checked;
      renderAll();
    });
  }

  const chkAffModal = document.getElementById('chk-aff-modal');
  if (chkAffModal) {
    chkAffModal.addEventListener('change', () => {
      state.collapseAffine = chkAffModal.checked;
      renderAll();
    });
  }

  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.viewMode = btn.getAttribute('data-view');
      saveHash();
      renderAll();
    });
  });

  document.querySelectorAll('[data-lattice-popout="open"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.latticeModalOpen = true;
      renderAll();
    });
  });

  const btnLatClose = document.getElementById('btn-lattice-close');
  if (btnLatClose) {
    btnLatClose.addEventListener('click', () => {
      state.latticeModalOpen = false;
      renderAll();
    });
  }

  const backdrop = document.getElementById('lattice-modal-backdrop');
  if (backdrop) {
    backdrop.addEventListener('click', (ev) => {
      if (ev.target === backdrop) {
        state.latticeModalOpen = false;
        renderAll();
      }
    });
  }

  document.querySelectorAll('[data-lat-zoom]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.latticeZoom = btn.getAttribute('data-lat-zoom');
      renderAll();
    });
  });

  const resetFiltersBtn = document.getElementById('btn-reset-filters');
  if (resetFiltersBtn) {
    resetFiltersBtn.addEventListener('click', () => {
      state.filterN = 0;
      state.filterBucket = 'all';
      renderAll();
    });
  }

  document.querySelectorAll('.lat-bead').forEach((el) => {
    const go = (ev) => {
      ev.stopPropagation();
      const targetSub = g.subs.find((x) => x.name === el.getAttribute('data-lat-sub'));
      if (targetSub) {
        state.latticeModalOpen = false;
        selectSubAndBead(targetSub, Number(el.getAttribute('data-lat-bead')));
      }
    };
    el.addEventListener('click', go);
    el.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        go(ev);
      }
    });
  });

  document.querySelectorAll('[data-sub]').forEach((el) => {
    const go = () => {
      const target = g.subs.find((x) => x.name === el.getAttribute('data-sub'));
      if (target) {
        if (el.closest('.lattice-modal')) state.latticeModalOpen = false;
        selectSub(target);
      }
    };
    el.addEventListener('click', go);
    if (el.tagName !== 'BUTTON') {
      el.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          go();
        }
      });
    }
  });

  if (!sub) return;

  const edges = subGenEdges(g, sub);
  bindSchreierBeads(sub);

  document.querySelectorAll('[data-gs]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectGenSet(btn.getAttribute('data-gs'));
    });
  });

  document.querySelectorAll('#pl-pills .pl-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pIdx = Number(btn.getAttribute('data-pl'));
      state.placementIdx = pIdx;
      state.activeBead = sub.classes[pIdx][0];
      saveHash();
      renderAll();
    });
  });

  const btnCopy = document.getElementById('btn-copy');
  if (btnCopy) {
    btnCopy.addEventListener('click', () => {
      copyText(`${sub.name}.${state.placementIdx + 1}`, btnCopy);
    });
  }

  document.querySelectorAll('[data-step-gen]').forEach((btn) => {
    const gen = btn.getAttribute('data-step-gen');
    btn.addEventListener('mouseenter', () => {
      state.highlightedGen = gen;
      renderWorkspaceOnly();
    });
    btn.addEventListener('mouseleave', () => {
      state.highlightedGen = null;
      renderWorkspaceOnly();
    });
    btn.addEventListener('click', () => {
      const ge = edges.find((x) => x.gen === gen);
      if (ge) {
        state.walkerSteps.push({ gen: ge.gen, word: ge.word, perm: ge.perm });
        renderWorkspaceOnly();
      }
    });
  });

  document.querySelectorAll('[data-hover-gen]').forEach((row) => {
    const gen = row.getAttribute('data-hover-gen');
    row.addEventListener('mouseenter', () => {
      state.highlightedGen = gen;
      renderWorkspaceOnly();
    });
    row.addEventListener('mouseleave', () => {
      state.highlightedGen = null;
      renderWorkspaceOnly();
    });
  });

  const undoBtn = document.getElementById('btn-walk-undo');
  if (undoBtn) {
    undoBtn.addEventListener('click', () => {
      state.walkerSteps.pop();
      renderWorkspaceOnly();
    });
  }
  const resetWalkBtn = document.getElementById('btn-walk-reset');
  if (resetWalkBtn) {
    resetWalkBtn.addEventListener('click', () => {
      state.walkerSteps = [];
      renderWorkspaceOnly();
    });
  }

  const chkSeams = document.getElementById('chk-seams');
  if (chkSeams) {
    chkSeams.addEventListener('change', () => {
      state.hideSameSeams = chkSeams.checked;
      drawTilingStage(g, sub);
    });
  }
  const chkHdom = document.getElementById('chk-hdom');
  if (chkHdom) {
    chkHdom.addEventListener('change', () => {
      state.showHDomain = chkHdom.checked;
      drawTilingStage(g, sub);
    });
  }
  const chkMotifs = document.getElementById('chk-motifs');
  if (chkMotifs) {
    chkMotifs.addEventListener('change', () => {
      state.showMotifs = chkMotifs.checked;
      drawTilingStage(g, sub);
    });
  }

  const canvas = document.getElementById('tiling-canvas');
  if (canvas) {
    let dragging = false;
    let lastPt = null;
    canvas.addEventListener('pointerdown', (ev) => {
      if (g.fam === 'polyhedral') {
        dragging = true;
        lastPt = [ev.clientX, ev.clientY];
        canvas.setPointerCapture(ev.pointerId);
      }
      const rect = canvas.getBoundingClientRect();
      const hit = hitTestTiling(lastTilingHits, ev.clientX - rect.left, ev.clientY - rect.top);
      if (hit) {
        state.hoverWord = hit.word;
        state.hoverBead = hit.color;
        const ro = document.getElementById('tile-readout');
        if (ro) ro.textContent = `Tile: ${hit.word || 'e'} → color ${hit.color}`;
        renderWorkspaceOnly();
      }
    });
    canvas.addEventListener('pointermove', (ev) => {
      if (dragging && lastPt && g.fam === 'polyhedral') {
        const dx = ev.clientX - lastPt[0];
        const dy = ev.clientY - lastPt[1];
        lastPt = [ev.clientX, ev.clientY];
        state.sphereRot = [
          state.sphereRot[0] + dx * 0.01,
          Math.max(-1.45, Math.min(1.45, state.sphereRot[1] + dy * 0.01)),
        ];
        drawTilingStage(g, sub);
        return;
      }
      const rect = canvas.getBoundingClientRect();
      const hit = hitTestTiling(lastTilingHits, ev.clientX - rect.left, ev.clientY - rect.top);
      const nw = hit ? hit.word : null;
      if (nw !== state.hoverWord) {
        state.hoverWord = nw;
        state.hoverBead = hit ? hit.color : null;
        const ro = document.getElementById('tile-readout');
        if (ro) ro.textContent = hit ? `Tile: ${hit.word || 'e'} → color ${hit.color}` : `Home: e → color ${state.activeBead}`;
        renderWorkspaceOnly();
      }
    });
    const endDrag = () => {
      dragging = false;
      lastPt = null;
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('mouseleave', () => {
      endDrag();
      if (state.hoverWord !== null) {
        state.hoverWord = null;
        state.hoverBead = null;
        const ro = document.getElementById('tile-readout');
        if (ro) ro.textContent = `Home: e → color ${state.activeBead}`;
        renderWorkspaceOnly();
      }
    });
  }
}

window.addEventListener('resize', () => {
  const g = currentGroup();
  drawTilingStage(g, currentSub(g));
});

window.addEventListener('hashchange', () => {
  loadHash();
  renderAll();
});

window.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && state.latticeModalOpen) {
    state.latticeModalOpen = false;
    renderAll();
  }
});

loadHash();
renderAll();
