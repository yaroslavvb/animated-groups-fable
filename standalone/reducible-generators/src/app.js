import { MECHANISMS, GROUPS } from './groups-data.js';
import { buildRealization } from './geom.js';
import { createCanvasView, computeInitialView } from './canvas-view.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function geomShortTag(geometry) {
  if (geometry === 'spherical') return 'Sph';
  if (geometry === 'hyperbolic') return 'Hyp';
  return 'Euc';
}

function isKeptRecovery(rec) {
  return Boolean(rec && rec.redWord && rec.redWord.length === 1 && rec.redWord === rec.redWord.toLowerCase());
}

function parseHashGroupId() {
  try {
    const h = window.location.hash || '';
    const m = h.match(/^#g=(.+)$/);
    if (!m) return null;
    return decodeURIComponent(m[1]);
  } catch {
    return null;
  }
}

function writeHashGroupId(id) {
  try {
    const target = `#g=${encodeURIComponent(id)}`;
    if (window.location.hash !== target) {
      history.replaceState(null, '', target);
    }
  } catch {
    // Ignore in restricted iframe/file contexts
  }
}

function mount() {
  const root = document.getElementById('app');
  if (!root) return;

  const defaultGroup = GROUPS.find((g) => g.id === '*632') || GROUPS[0];
  const hashId = parseHashGroupId();
  const initialGroup = (hashId && GROUPS.find((g) => g.id === hashId)) || defaultGroup;

  const appState = {
    mechFilter: 'all',
    group: initialGroup,
    realization: null,
    proof: null,
    view: null,
    activeRecoveryIdx: 0,
    steps: [],
    stepIndex: 0,
    playing: false,
    playTimer: null,
    hoveredSym: null,
    pinnedSym: null,
  };

  root.innerHTML = `
    <div class="page-shell">
      <header class="atlas-header">
        <div class="atlas-header-inner">
          <div class="header-title-row">
            <h1>Reducible Orbifold Generators</h1>
            <span class="header-badge">20 Reducible Groups · 3→2 &amp; 4→3</span>
          </div>
          <p class="header-thesis">Standard Coxeter and kaleidoscope presentations use 3 or 4 intuitive mirrors and rotations, yet 20 symmetry groups collapse to 2 or 3 generators that synthesize every omitted generator by composition.</p>
        </div>
      </header>

      <section class="gallery-band" aria-label="All 20 reducible groups">
        <div class="gallery-inner">
          <div class="mech-filter-bar">
            <div class="mech-tabs" id="mech-tabs"></div>
          </div>
          <div class="gallery-grid" id="gallery-grid"></div>
        </div>
      </section>

      <main class="main-content">
        <section class="group-info-bar" id="group-info-bar" aria-label="Selected group details"></section>

        <section class="comparison-stage" aria-label="Side-by-side generator comparison">
          <article class="stage-pane" id="pane-orig">
            <div class="pane-header">
              <div class="pane-title-row">
                <div class="pane-title-group">
                  <h2 class="pane-title">Original Standard Set</h2>
                  <span class="pane-count-badge" id="orig-count-badge"></span>
                </div>
                <div class="view-controls">
                  <button type="button" class="view-btn" data-zoom="out" aria-label="Zoom out">−</button>
                  <button type="button" class="view-btn" data-zoom="in" aria-label="Zoom in">+</button>
                  <button type="button" class="view-btn" data-zoom="reset">Reset View</button>
                </div>
              </div>
              <div class="legend-strip" id="orig-legend"></div>
            </div>
            <div class="canvas-wrap">
              <canvas class="stage-canvas" id="canvas-orig" aria-label="Original standard generators tiling"></canvas>
              <div class="canvas-hint" id="hint-orig"></div>
            </div>
          </article>

          <article class="stage-pane" id="pane-red">
            <div class="pane-header">
              <div class="pane-title-row">
                <div class="pane-title-group">
                  <h2 class="pane-title">Reduced Minimal Set</h2>
                  <span class="pane-count-badge" id="red-count-badge"></span>
                  <span class="recovery-live-badge" id="recovery-live-badge"></span>
                </div>
                <div class="view-controls">
                  <button type="button" class="view-btn" data-zoom="out" aria-label="Zoom out">−</button>
                  <button type="button" class="view-btn" data-zoom="in" aria-label="Zoom in">+</button>
                  <button type="button" class="view-btn" data-zoom="reset">Reset View</button>
                </div>
              </div>
              <div class="legend-strip" id="red-legend"></div>
            </div>
            <div class="canvas-wrap">
              <canvas class="stage-canvas" id="canvas-red" aria-label="Reduced minimal generators tiling and trace"></canvas>
              <div class="canvas-hint" id="hint-red"></div>
            </div>
          </article>
        </section>

        <section class="stepper-panel" id="stepper-panel" aria-label="Generator recovery and step-by-step synthesis"></section>
      </main>
    </div>
  `;

  const elMechTabs = document.getElementById('mech-tabs');
  const elGalleryGrid = document.getElementById('gallery-grid');
  const elGroupInfo = document.getElementById('group-info-bar');
  const elOrigCount = document.getElementById('orig-count-badge');
  const elRedCount = document.getElementById('red-count-badge');
  const elRecBadge = document.getElementById('recovery-live-badge');
  const elOrigLegend = document.getElementById('orig-legend');
  const elRedLegend = document.getElementById('red-legend');
  const elHintOrig = document.getElementById('hint-orig');
  const elHintRed = document.getElementById('hint-red');
  const elStepper = document.getElementById('stepper-panel');
  const canvasOrig = document.getElementById('canvas-orig');
  const canvasRed = document.getElementById('canvas-red');

  const viewOrig = createCanvasView(canvasOrig, {
    mode: 'orig',
    onViewChange: () => syncCanvases(),
    onHoverGen: (sym) => {
      appState.hoveredSym = sym;
      renderLegends();
      syncCanvases();
    },
  });

  const viewRed = createCanvasView(canvasRed, {
    mode: 'red',
    onViewChange: () => syncCanvases(),
    onHoverGen: (sym) => {
      appState.hoveredSym = sym;
      renderLegends();
      syncCanvases();
    },
  });

  function stopPlayback() {
    if (appState.playTimer !== null) {
      clearInterval(appState.playTimer);
      appState.playTimer = null;
    }
    appState.playing = false;
  }

  function loadGroup(group, syncHash = true) {
    stopPlayback();
    appState.group = group;
    appState.realization = buildRealization(group);
    appState.proof = typeof appState.realization.verifyGroupProof === 'function'
      ? appState.realization.verifyGroupProof(group)
      : null;
    appState.view = computeInitialView(appState.realization);
    appState.hoveredSym = null;
    appState.pinnedSym = null;

    const recs = group.recoveries || [];
    const synthIdx = recs.findIndex((r) => !isKeptRecovery(r));
    appState.activeRecoveryIdx = synthIdx >= 0 ? synthIdx : 0;

    updateRecoverySteps(true);
    if (syncHash) writeHashGroupId(group.id);
    renderAll();
  }

  function updateRecoverySteps(jumpToEnd = true) {
    const recs = appState.group.recoveries || [];
    const rec = recs[appState.activeRecoveryIdx] || recs[0] || null;
    if (rec && typeof appState.realization.traceRedWordSteps === 'function') {
      appState.steps = appState.realization.traceRedWordSteps(rec.redWord) || [];
    } else {
      appState.steps = [];
    }
    appState.stepIndex = jumpToEnd ? Math.max(0, appState.steps.length - 1) : 0;
  }

  function getActiveRecovery() {
    const recs = appState.group.recoveries || [];
    return recs[appState.activeRecoveryIdx] || recs[0] || null;
  }

  function syncCanvases() {
    const activeRecovery = getActiveRecovery();
    const shared = {
      group: appState.group,
      realization: appState.realization,
      view: appState.view,
      activeRecovery,
      stepIndex: appState.stepIndex,
      steps: appState.steps,
      highlightedSym: appState.hoveredSym,
      pinnedSym: appState.pinnedSym,
    };
    viewOrig.setState(shared);
    viewRed.setState(shared);
  }

  function renderGallery() {
    const filterButtons = [
      { id: 'all', label: 'All Mechanisms', count: GROUPS.length },
      ...MECHANISMS.map((m) => ({
        id: m.id,
        label: m.title,
        count: GROUPS.filter((g) => g.mechanism === m.id).length,
      })),
    ];

    elMechTabs.innerHTML = filterButtons
      .map(
        (b) => `
        <button type="button" class="mech-tab ${appState.mechFilter === b.id ? 'is-active' : ''}" data-mech="${esc(b.id)}">
          <span>${esc(b.label)}</span>
          <span class="count-pill">${b.count}</span>
        </button>`,
      )
      .join('');

    const visibleMechs = appState.mechFilter === 'all'
      ? MECHANISMS
      : MECHANISMS.filter((m) => m.id === appState.mechFilter);

    elGalleryGrid.classList.toggle('is-filtered', appState.mechFilter !== 'all');
    elGalleryGrid.innerHTML = visibleMechs
      .map((mech) => {
        const mechGroups = GROUPS.filter((g) => g.mechanism === mech.id);
        return `
          <div class="mech-card">
            <div class="mech-card-head">
              <div class="mech-card-title">${esc(mech.title)}</div>
              <span class="mech-badge">${esc(mech.badge)}</span>
            </div>
            <p class="mech-summary">${esc(mech.summary)}</p>
            <div class="group-chip-list">
              ${mechGroups
                .map((g) => {
                  const active = g.id === appState.group.id;
                  return `
                    <button type="button" class="group-chip ${active ? 'is-active' : ''}" data-group-id="${esc(g.id)}" title="${esc(g.name)} (${esc(g.geometry)})">
                      <span class="group-chip-sig">${esc(g.sig)}</span>
                      <span class="group-chip-geom">${geomShortTag(g.geometry)}</span>
                      <span class="group-chip-cnt">${g.stdCount}→${g.redCount}</span>
                    </button>`;
                })
                .join('')}
            </div>
          </div>
        `;
      })
      .join('');
  }

  function renderGroupInfo() {
    const g = appState.group;
    const p = appState.proof;
    const proofText = p && p.ok
      ? `Proof ✓ · ${p.tileCount} tiles`
      : (p ? `Tiles: ${p.tileCount}` : '');
    const proofTitle = p
      ? `relatorsMaxErr=${p.relatorsMaxErr?.toExponential?.(2)}, recoveryMaxErr=${p.recoveryMaxErr?.toExponential?.(2)}`
      : '';

    const showCategory = g.category && g.category.toLowerCase() !== String(g.geometry || '').toLowerCase();

    elGroupInfo.innerHTML = `
      <div class="group-ident">
        <div class="group-ident-top">
          <span class="group-sig-hero">${esc(g.sig)}</span>
          <span class="group-name-hero">${esc(g.name)}</span>
          <span class="meta-pill">${esc(g.geometry)}</span>
          ${showCategory ? `<span class="meta-pill">${esc(g.category)}</span>` : ''}
          ${proofText ? `<span class="meta-pill is-proof" title="${esc(proofTitle)}">${esc(proofText)}</span>` : ''}
        </div>
        <div class="group-relators">${esc(g.relatorsText)}</div>
      </div>
      <div class="group-why-box">
        <div class="why-label">Why ${g.stdCount} → ${g.redCount} Reduction Works</div>
        <p class="why-text">${esc(g.whyText)}</p>
      </div>
    `;
  }

  function renderLegends() {
    const g = appState.group;
    const rec = getActiveRecovery();

    elOrigCount.textContent = `${g.stdCount} generators`;
    elRedCount.textContent = `${g.redCount} generators`;
    if (rec) {
      elRecBadge.textContent = isKeptRecovery(rec)
        ? `${rec.origSym} = ${rec.redWord} (Kept)`
        : `Synthesizing ${rec.origSym} = ${rec.redWord}`;
    } else {
      elRecBadge.textContent = '';
    }

    const focusSym = appState.hoveredSym || appState.pinnedSym;

    elOrigLegend.innerHTML = (g.origSpecs || [])
      .map((s) => {
        const isHl = focusSym === s.sym;
        const isPin = appState.pinnedSym === s.sym;
        return `
          <button type="button" class="legend-chip ${isHl ? 'is-highlighted' : ''} ${isPin ? 'is-pinned' : ''}" data-sym="${esc(s.sym)}" style="--gen-color:${esc(s.color)}">
            <span class="legend-swatch"></span>
            <span class="legend-sym">${esc(s.sym)}</span>
            <span class="legend-desc">${esc(s.label)}</span>
          </button>`;
      })
      .join('');

    elRedLegend.innerHTML = (g.redSpecs || [])
      .map((s) => {
        const isHl = focusSym === s.sym;
        const isPin = appState.pinnedSym === s.sym;
        return `
          <button type="button" class="legend-chip ${isHl ? 'is-highlighted' : ''} ${isPin ? 'is-pinned' : ''}" data-sym="${esc(s.sym)}" style="--gen-color:${esc(s.color)}">
            <span class="legend-swatch"></span>
            <span class="legend-sym">${esc(s.sym)} = ${esc(s.word)}</span>
            <span class="legend-desc">${esc(s.label)}</span>
          </button>`;
      })
      .join('');

    const kind = appState.realization?.kind;
    if (kind === 'spherical') {
      elHintOrig.textContent = 'Drag to rotate globe (synced) · Scroll to zoom';
      elHintRed.textContent = 'Synced globe · Trace shows word action on D';
    } else if (kind === 'hyperbolic') {
      elHintOrig.textContent = 'Poincaré disc · Drag to pan · Scroll to zoom';
      elHintRed.textContent = 'Synced disc · Trace shows word action on D';
    } else {
      elHintOrig.textContent = 'Drag to pan (synced) · Scroll to zoom';
      elHintRed.textContent = 'Synced tiling · Trace shows word action on D';
    }
  }

  function renderStepper() {
    const g = appState.group;
    const recs = g.recoveries || [];
    const rec = getActiveRecovery();
    const steps = appState.steps;
    const maxIdx = Math.max(0, steps.length - 1);
    const curIdx = Math.max(0, Math.min(appState.stepIndex, maxIdx));
    const redSpecMap = new Map((g.redSpecs || []).map((s) => [s.sym, s]));

    const tabsHtml = recs
      .map((r, idx) => {
        const kept = isKeptRecovery(r);
        const pill = kept
          ? 'Kept'
          : `Synthesized (${r.redWord.length} step${r.redWord.length === 1 ? '' : 's'})`;
        return `
          <button type="button" class="recovery-tab ${idx === appState.activeRecoveryIdx ? 'is-active' : ''}" data-rec-idx="${idx}">
            <span class="recovery-eq">${esc(r.origSym)} = ${esc(r.redWord)}</span>
            <span class="recovery-kind-pill">${esc(pill)}</span>
          </button>`;
      })
      .join('');

    const curStep = steps[curIdx];
    const curActionText = curStep
      ? (curIdx === 0
        ? 'Starting at Fundamental Domain D'
        : (() => {
            const baseSym = (curStep.stepSym || '').toLowerCase();
            const rSpec = redSpecMap.get(baseSym);
            const symText = curStep.isInv ? `${baseSym}⁻¹` : baseSym;
            const desc = rSpec?.label || curStep.label || 'step';
            return `Step ${curIdx}: Apply ${symText} (${desc})`;
          })())
      : '';

    const chipsHtml = steps
      .map((st, idx) => {
        const isCurrent = idx === curIdx;
        const isVisited = idx < curIdx;
        const baseSym = (st.stepSym || '').toLowerCase();
        const rSpec = redSpecMap.get(baseSym);
        const col = idx === 0 ? '#b45309' : (rSpec?.color || '#1d4ed8');
        const symDisp = idx === 0 ? 'D' : (st.isInv ? `${baseSym}⁻¹` : baseSym);
        const labelDisp = idx === 0 ? 'start' : (rSpec?.kind || st.label || '');
        const sep = idx > 0 ? '<span class="step-arrow-sep">→</span>' : '';
        return `${sep}<button type="button" class="step-chip ${isVisited ? 'is-visited' : ''} ${isCurrent ? 'is-current' : ''}" data-step-idx="${idx}" style="--step-color:${esc(col)}">
          <span class="step-num">${idx}</span>
          <span class="step-sym">${esc(symDisp)}</span>
          ${labelDisp ? `<span class="step-action">${esc(labelDisp)}</span>` : ''}
        </button>`;
      })
      .join('');

    elStepper.innerHTML = `
      <div class="stepper-top">
        <div class="recovery-tabs" role="tablist" aria-label="Original generator recoveries">${tabsHtml}</div>
        <div class="stepper-controls">
          <button type="button" class="step-ctrl-btn is-primary" id="btn-play">${appState.playing ? 'Pause' : 'Play'}</button>
          <button type="button" class="step-ctrl-btn" id="btn-prev" ${curIdx <= 0 ? 'disabled' : ''}>Prev</button>
          <button type="button" class="step-ctrl-btn" id="btn-next" ${curIdx >= maxIdx ? 'disabled' : ''}>Next</button>
          <button type="button" class="step-ctrl-btn" id="btn-reset">Reset</button>
          <span class="step-counter">Step ${curIdx} / ${maxIdx}</span>
        </div>
      </div>
      <div class="recovery-formula-line">
        ${rec?.formula ? `<span class="recovery-formula-code">${esc(rec.formula)}</span>` : ''}
        <span>${esc(curActionText)}</span>
      </div>
      <div class="step-chips-rail">${chipsHtml}</div>
    `;
  }

  function renderAll() {
    renderGallery();
    renderGroupInfo();
    renderLegends();
    renderStepper();
    syncCanvases();
  }

  function togglePlay() {
    if (appState.playing) {
      stopPlayback();
      renderStepper();
      return;
    }
    const maxIdx = Math.max(0, appState.steps.length - 1);
    if (maxIdx === 0) return;
    if (appState.stepIndex >= maxIdx) {
      appState.stepIndex = 0;
      renderStepper();
      syncCanvases();
    }
    appState.playing = true;
    renderStepper();
    appState.playTimer = setInterval(() => {
      if (appState.stepIndex >= maxIdx) {
        stopPlayback();
        renderStepper();
        return;
      }
      appState.stepIndex += 1;
      renderStepper();
      renderLegends();
      syncCanvases();
      if (appState.stepIndex >= maxIdx) {
        stopPlayback();
        renderStepper();
      }
    }, 700);
  }

  function adjustZoom(action) {
    const v = appState.view;
    if (!v) return;
    if (action === 'reset') {
      appState.view = computeInitialView(appState.realization);
    } else {
      const factor = action === 'in' ? 1.28 : 1 / 1.28;
      const minZ = v.kind === 'spherical' ? 0.72 : 0.4;
      const maxZ = v.kind === 'spherical' ? 2.4 : 7.5;
      v.zoom = Math.max(minZ, Math.min(maxZ, v.zoom * factor));
    }
    syncCanvases();
  }

  // Event delegation
  elMechTabs.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-mech]');
    if (!btn) return;
    appState.mechFilter = btn.dataset.mech || 'all';
    renderGallery();
  });

  elGalleryGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-group-id]');
    if (!btn) return;
    const next = GROUPS.find((g) => g.id === btn.dataset.groupId);
    if (next && next.id !== appState.group.id) {
      loadGroup(next, true);
    }
  });

  document.querySelector('.comparison-stage').addEventListener('click', (e) => {
    const zoomBtn = e.target.closest('[data-zoom]');
    if (zoomBtn) {
      adjustZoom(zoomBtn.dataset.zoom);
      return;
    }
    const chip = e.target.closest('.legend-chip[data-sym]');
    if (chip) {
      const sym = chip.dataset.sym;
      appState.pinnedSym = appState.pinnedSym === sym ? null : sym;
      renderLegends();
      syncCanvases();
    }
  });

  const handleLegendOver = (e) => {
    const chip = e.target.closest('.legend-chip[data-sym]');
    const nextSym = chip ? chip.dataset.sym : null;
    if (nextSym !== appState.hoveredSym) {
      appState.hoveredSym = nextSym;
      renderLegends();
      syncCanvases();
    }
  };
  elOrigLegend.addEventListener('mouseover', handleLegendOver);
  elRedLegend.addEventListener('mouseover', handleLegendOver);
  elOrigLegend.addEventListener('mouseleave', () => {
    if (appState.hoveredSym !== null) {
      appState.hoveredSym = null;
      renderLegends();
      syncCanvases();
    }
  });
  elRedLegend.addEventListener('mouseleave', () => {
    if (appState.hoveredSym !== null) {
      appState.hoveredSym = null;
      renderLegends();
      syncCanvases();
    }
  });

  elStepper.addEventListener('click', (e) => {
    const recTab = e.target.closest('[data-rec-idx]');
    if (recTab) {
      stopPlayback();
      appState.activeRecoveryIdx = Number(recTab.dataset.recIdx) || 0;
      updateRecoverySteps(true);
      renderLegends();
      renderStepper();
      syncCanvases();
      return;
    }

    const stepChip = e.target.closest('[data-step-idx]');
    if (stepChip) {
      stopPlayback();
      appState.stepIndex = Number(stepChip.dataset.stepIdx) || 0;
      renderLegends();
      renderStepper();
      syncCanvases();
      return;
    }

    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.id === 'btn-play') {
      togglePlay();
    } else if (btn.id === 'btn-prev') {
      stopPlayback();
      if (appState.stepIndex > 0) {
        appState.stepIndex -= 1;
        renderLegends();
        renderStepper();
        syncCanvases();
      }
    } else if (btn.id === 'btn-next') {
      stopPlayback();
      const maxIdx = Math.max(0, appState.steps.length - 1);
      if (appState.stepIndex < maxIdx) {
        appState.stepIndex += 1;
        renderLegends();
        renderStepper();
        syncCanvases();
      }
    } else if (btn.id === 'btn-reset') {
      stopPlayback();
      appState.stepIndex = 0;
      renderLegends();
      renderStepper();
      syncCanvases();
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (e.key === 'ArrowLeft') {
      if (appState.stepIndex > 0) {
        stopPlayback();
        appState.stepIndex -= 1;
        renderLegends();
        renderStepper();
        syncCanvases();
      }
    } else if (e.key === 'ArrowRight') {
      const maxIdx = Math.max(0, appState.steps.length - 1);
      if (appState.stepIndex < maxIdx) {
        stopPlayback();
        appState.stepIndex += 1;
        renderLegends();
        renderStepper();
        syncCanvases();
      }
    }
  });

  window.addEventListener('hashchange', () => {
    const id = parseHashGroupId();
    const g = id && GROUPS.find((item) => item.id === id);
    if (g && g.id !== appState.group.id) {
      loadGroup(g, false);
    }
  });

  loadGroup(initialGroup, false);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mount);
} else {
  mount();
}
