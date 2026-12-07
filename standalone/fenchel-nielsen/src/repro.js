// repro.js — dormant-until-requested episode replay runner & .repro-bar pill for Fenchel-Nielsen.
// Completely dormant (zero DOM, zero network, zero timers) unless `?repro=` / `#repro=` is present
// or `window.fn.repro.run(idOrEpisode)` is explicitly invoked.

export const DEFAULT_API_ORIGIN = 'https://fn-telemetry.mathornament.workers.dev';

function decodeParamStr(raw) {
  try { return decodeURIComponent(raw); } catch { return raw; }
}

function readRawParam(name, search = '', hash = '') {
  const scan = (str) => {
    if (!str || typeof str !== 'string') return null;
    const clean = str.replace(/^[?#]/, '');
    if (!clean) return null;
    for (const part of clean.split('&')) {
      const eq = part.indexOf('=');
      if (eq <= 0) continue;
      if (decodeParamStr(part.slice(0, eq)) !== name) continue;
      return decodeParamStr(part.slice(eq + 1)).trim();
    }
    return null;
  };
  const q = scan(search);
  return q !== null ? q : scan(hash);
}

/** Parse repro-related query/hash parameters (`repro`, `api`, `skiplog`, `reproAuto`). */
export function parseReproParams(search = '', hash = '') {
  const repro = readRawParam('repro', search, hash);
  const api = readRawParam('api', search, hash);
  const skiplog = readRawParam('skiplog', search, hash);
  const autoRaw = readRawParam('reproAuto', search, hash);
  const reproAuto = autoRaw === null ? true : !/^(0|false|no|off)$/i.test(autoRaw);
  return {
    repro: repro || null,
    api: api || null,
    skiplog: skiplog || null,
    reproAuto,
  };
}

/** Decode an `inline:<base64url>` JSON episode token safely. */
export function decodeInlineEpisode(token) {
  if (!token || typeof token !== 'string') return null;
  const raw = token.startsWith('inline:') ? token.slice(7) : token;
  if (!raw) return null;
  try {
    let b64 = raw.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    let jsonStr = '';
    if (typeof atob === 'function') {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      jsonStr = typeof TextDecoder !== 'undefined'
        ? new TextDecoder().decode(bytes)
        : decodeURIComponent(escape(bin));
    } else if (typeof Buffer !== 'undefined') {
      jsonStr = Buffer.from(b64, 'base64').toString('utf8');
    }
    const parsed = JSON.parse(jsonStr);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/** Resolve API origin from `?api=`, `?skiplog=<url>`, or default Workers origin. */
export function resolveApiOrigin(params = {}) {
  const tryOrigin = (raw) => {
    if (!raw || typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('/')) return '';
    if (/^https?:\/\//i.test(trimmed)) {
      try { return new URL(trimmed).origin; } catch { return null; }
    }
    return null;
  };
  const fromApi = tryOrigin(params.api);
  if (fromApi !== null) return fromApi;
  if (params.skiplog && !/^(on|default|off|0|1|true|false|none)$/i.test(params.skiplog)) {
    const fromSkip = tryOrigin(params.skiplog);
    if (fromSkip !== null) return fromSkip;
  }
  return DEFAULT_API_ORIGIN;
}

function round2(v) {
  return Number.isFinite(v) ? +v.toFixed(2) : 0;
}

function summarizeStages(perfSum) {
  if (!perfSum || !perfSum.stages || typeof perfSum.stages !== 'object') return [];
  const out = [];
  for (const [name, st] of Object.entries(perfSum.stages)) {
    if (!st || typeof st !== 'object') continue;
    const meanMs = round2(st.mean ?? st.meanMs ?? 0);
    const p95Ms = round2(st.p95 ?? st.p95Ms ?? 0);
    const maxMs = round2(st.max ?? st.maxMs ?? 0);
    if (Math.max(meanMs, p95Ms, maxMs) >= 0.1) {
      out.push({ name, meanMs, p95Ms, maxMs });
    }
  }
  out.sort((a, b) => (b.p95Ms - a.p95Ms) || (b.maxMs - a.maxMs) || (b.meanMs - a.meanMs));
  return out.slice(0, 6);
}

function extractOriginalStats(ep) {
  if (!ep || typeof ep !== 'object') return null;
  const handoverMaxMs = round2(ep.handoverMaxMs ?? ep.maxHandoverMs ?? 0);
  return {
    skips: Number(ep.skips) || 0,
    frames: Number(ep.frames) || 0,
    fps: Number(ep.fps) || 0,
    hz: Number(ep.hz) || 0,
    handoverUsualMs: round2(ep.handoverUsualMs ?? 0),
    handoverMaxMs,
    frameWorkUsualMs: round2(ep.frameWorkUsualMs ?? 0),
    frameWorkMaxMs: round2(ep.frameWorkMaxMs ?? 0),
    intervalP95Ms: round2(ep.intervalP95Ms ?? 0),
    intervalWorstMs: round2(ep.intervalWorstMs ?? 0),
    maxShownLateMs: round2(ep.maxShownLateMs ?? 0),
    actions: Array.isArray(ep.actions) ? ep.actions.slice() : [],
    causes: ep.causes && typeof ep.causes === 'object' ? { ...ep.causes } : {},
  };
}

function formatOrigSummary(ep) {
  const orig = extractOriginalStats(ep);
  if (!orig) return '';
  const peak = Math.max(orig.handoverMaxMs, orig.frameWorkMaxMs, orig.maxShownLateMs);
  const skipPart = `${orig.skips} skip${orig.skips === 1 ? '' : 's'}`;
  return peak > 0 ? `${skipPart} · ${peak.toFixed(1)} ms` : skipPart;
}

/**
 * Create a repro replay runner for Fenchel-Nielsen.
 * Remains completely dormant unless `?repro=`/`#repro=` is active or `run()` is called.
 */
export function createReproRunner(deps = {}) {
  const loc = deps.location !== undefined ? deps.location : (typeof location !== 'undefined' ? location : null);
  const doc = deps.document !== undefined ? deps.document : (typeof document !== 'undefined' ? document : null);
  const win = deps.window !== undefined ? deps.window : (typeof window !== 'undefined' ? window : null);
  const fetchFn = deps.fetch !== undefined ? deps.fetch : (typeof fetch === 'function' ? fetch : null);
  const rafFn = deps.requestAnimationFrame !== undefined
    ? deps.requestAnimationFrame
    : (typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (cb) => setTimeout(() => cb(Date.now()), 16));
  const setTimer = deps.setTimeout || setTimeout;
  const clearTimer = deps.clearTimeout || clearTimeout;

  let active = false;
  let running = false;
  let looping = false;
  let aborted = false;
  let status = 'idle'; // idle | loading | ready | running | done | error
  let errorMsg = '';
  let currentEpisode = null;
  let currentId = null;
  let lastResult = null;
  let apiOrigin = DEFAULT_API_ORIGIN;
  let initTimer = null;
  let loopTimer = null;
  let barEl = null;
  let els = null;

  function makeEvent(kind, type, init) {
    if (kind === 'pointer') {
      if (win && typeof win.PointerEvent === 'function') return new win.PointerEvent(type, init);
      if (typeof PointerEvent === 'function') return new PointerEvent(type, init);
      if (win && typeof win.MouseEvent === 'function') return new win.MouseEvent(type, init);
      if (typeof MouseEvent === 'function') return new MouseEvent(type, init);
    } else if (kind === 'wheel') {
      if (win && typeof win.WheelEvent === 'function') return new win.WheelEvent(type, init);
      if (typeof WheelEvent === 'function') return new WheelEvent(type, init);
    } else if (kind === 'event') {
      if (win && typeof win.Event === 'function') return new win.Event(type, init);
      if (typeof Event === 'function') return new Event(type, init);
    }
    return { type, ...init };
  }

  function nextRaf() {
    return new Promise((resolve) => rafFn(resolve));
  }

  function sleep(ms) {
    if (ms <= 0) return Promise.resolve();
    return new Promise((resolve) => {
      const id = setTimer(resolve, ms);
      if (id && typeof id.unref === 'function') id.unref();
    });
  }

  function updateBar() {
    if (!barEl || !els) return;
    const ep = currentEpisode;
    const idLabel = currentId ? `#${currentId}` : 'repro';
    const viewLabel = ep ? [ep.sig || '?', ep.print || '', ep.chart || ''].filter(Boolean).join(' · ') : '';
    const devLabel = ep ? ((ep.device && (ep.device.autoName || ep.device.model || ep.device.os || ep.device.deviceClass)) || ep.deviceName || '') : '';
    els.title.textContent = [idLabel, viewLabel].filter(Boolean).join('  ');
    els.meta.textContent = [devLabel, ep ? `Orig: ${formatOrigSummary(ep)}` : ''].filter(Boolean).join(' · ');

    let stText = '';
    if (status === 'loading') stText = 'Loading episode…';
    else if (status === 'ready') stText = 'Ready';
    else if (status === 'running') stText = 'Replaying…';
    else if (status === 'error') stText = `Error: ${errorMsg || 'failed'}`;
    else if (status === 'done' && lastResult) {
      const o = lastResult.original || {};
      const r = lastResult.replay || {};
      const rPeak = Math.max(r.handoverMaxMs || 0, r.frameWorkMaxMs || 0, r.maxShownLateMs || 0);
      stText = `Replay: ${r.skips} skip${r.skips === 1 ? '' : 's'} (${rPeak.toFixed(1)} ms) vs Orig: ${o.skips ?? 0}`;
    }
    els.status.textContent = stText;
    els.replayBtn.disabled = running || status === 'loading';
    els.loopBtn.setAttribute('aria-pressed', String(looping));
    els.loopBtn.classList.toggle('is-on', looping);
  }

  function mountBar() {
    if (barEl || !doc || !doc.body) return;
    const bar = doc.createElement('aside');
    bar.className = 'repro-bar';
    bar.setAttribute('aria-label', 'Telemetry episode replay');

    const head = doc.createElement('div');
    head.className = 'repro-head';

    const title = doc.createElement('span');
    title.className = 'repro-title';

    const actions = doc.createElement('div');
    actions.className = 'repro-actions';

    const replayBtn = doc.createElement('button');
    replayBtn.type = 'button';
    replayBtn.className = 'repro-btn';
    replayBtn.textContent = '▶ Replay';
    replayBtn.addEventListener('click', () => {
      if (currentEpisode) run(currentEpisode);
      else if (currentId) run(currentId);
    });

    const loopBtn = doc.createElement('button');
    loopBtn.type = 'button';
    loopBtn.className = 'repro-btn';
    loopBtn.textContent = '↻ Loop';
    loopBtn.setAttribute('aria-pressed', 'false');
    loopBtn.addEventListener('click', () => {
      looping = !looping;
      updateBar();
      if (looping && !running && currentEpisode) run(currentEpisode);
    });

    const closeBtn = doc.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'repro-btn repro-close';
    closeBtn.setAttribute('aria-label', 'Close replay bar');
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', () => {
      looping = false;
      stop();
      unmountBar();
    });

    actions.appendChild(replayBtn);
    actions.appendChild(loopBtn);
    actions.appendChild(closeBtn);
    head.appendChild(title);
    head.appendChild(actions);

    const meta = doc.createElement('div');
    meta.className = 'repro-meta';

    const statusEl = doc.createElement('div');
    statusEl.className = 'repro-status';

    bar.appendChild(head);
    bar.appendChild(meta);
    bar.appendChild(statusEl);
    doc.body.appendChild(bar);

    barEl = bar;
    els = { title, meta, status: statusEl, replayBtn, loopBtn, closeBtn };
    updateBar();
  }

  function unmountBar() {
    if (barEl && typeof barEl.remove === 'function') barEl.remove();
    barEl = null;
    els = null;
    active = false;
  }

  async function resolveEpisode(idOrEp) {
    if (idOrEp && typeof idOrEp === 'object') return idOrEp;
    const token = String(idOrEp ?? '').trim();
    if (!token) throw new Error('missing episode id');
    if (token.startsWith('inline:')) {
      const ep = decodeInlineEpisode(token);
      if (!ep) throw new Error('invalid inline episode');
      return ep;
    }
    if (!fetchFn) throw new Error('fetch unavailable');
    const url = `${apiOrigin}/api/episodes/${encodeURIComponent(token)}`;
    const res = await fetchFn(url);
    if (!res || !res.ok) throw new Error(`HTTP ${res ? res.status : 'error'}`);
    const data = await res.json();
    const ep = (data && data.episode) || data;
    if (!ep || typeof ep !== 'object') throw new Error('invalid episode payload');
    return ep;
  }

  async function replayPointer(step) {
    const el = step.op === 'surface-drag'
      ? (deps.getSurfaceEl ? deps.getSurfaceEl() : null)
      : (deps.getPatternEl ? deps.getPatternEl() : null);
    if (!el || typeof el.dispatchEvent !== 'function') return;
    const rect = typeof el.getBoundingClientRect === 'function'
      ? el.getBoundingClientRect()
      : { left: 0, top: 0, width: 400, height: 400 };
    const w = Math.max(1, rect.width || 400);
    const h = Math.max(1, rect.height || 400);
    const x0 = Number.isFinite(step.x0) ? step.x0 : 0.5;
    const y0 = Number.isFinite(step.y0) ? step.y0 : 0.5;
    const x1 = Number.isFinite(step.x1) ? step.x1 : x0 + 0.25;
    const y1 = Number.isFinite(step.y1) ? step.y1 : y0;
    const cx0 = rect.left + x0 * w;
    const cy0 = rect.top + y0 * h;
    const cx1 = rect.left + x1 * w;
    const cy1 = rect.top + y1 * h;
    const ptrType = step.ptr || 'mouse';
    const durMs = Math.max(120, Math.min(2500, Number(step.dt) || 380));
    const nSteps = Math.max(6, Math.round(durMs / 16.67));

    el.dispatchEvent(makeEvent('pointer', 'pointerdown', {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      pointerType: ptrType,
      isPrimary: true,
      button: 0,
      buttons: 1,
      clientX: cx0,
      clientY: cy0,
    }));

    for (let i = 1; i <= nSteps; i++) {
      if (aborted) break;
      await nextRaf();
      if (aborted) break;
      const t = i / nSteps;
      const u = step.flick ? t : (t * t * (3 - 2 * t));
      el.dispatchEvent(makeEvent('pointer', 'pointermove', {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        pointerType: ptrType,
        isPrimary: true,
        button: 0,
        buttons: 1,
        clientX: cx0 + (cx1 - cx0) * u,
        clientY: cy0 + (cy1 - cy0) * u,
      }));
    }

    el.dispatchEvent(makeEvent('pointer', 'pointerup', {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      pointerType: ptrType,
      isPrimary: true,
      button: 0,
      buttons: 0,
      clientX: cx1,
      clientY: cy1,
    }));

    if (step.flick && !aborted) {
      await sleep(450);
    }
  }

  async function replayWheel(step) {
    const el = step.target === 'surface'
      ? (deps.getSurfaceEl ? deps.getSurfaceEl() : null)
      : (deps.getPatternEl ? deps.getPatternEl() : null);
    if (!el || typeof el.dispatchEvent !== 'function') return;
    const rect = typeof el.getBoundingClientRect === 'function'
      ? el.getBoundingClientRect()
      : { left: 0, top: 0, width: 400, height: 400 };
    const w = Math.max(1, rect.width || 400);
    const h = Math.max(1, rect.height || 400);
    const cx = rect.left + (Number.isFinite(step.x) ? step.x : 0.5) * w;
    const cy = rect.top + (Number.isFinite(step.y) ? step.y : 0.5) * h;
    const dx = Number(step.dx) || 0;
    const dy = Number(step.dy) || (step.op === 'zoom' ? -120 : 180);
    const durMs = Math.max(80, Math.min(1800, Number(step.dt) || 260));
    const nSteps = Math.max(4, Math.round(durMs / 16.67));

    for (let i = 0; i < nSteps; i++) {
      if (aborted) break;
      await nextRaf();
      if (aborted) break;
      el.dispatchEvent(makeEvent('wheel', 'wheel', {
        bubbles: true,
        cancelable: true,
        clientX: cx,
        clientY: cy,
        deltaX: dx / nSteps,
        deltaY: dy / nSteps,
        deltaMode: 0,
        ctrlKey: step.op === 'zoom',
      }));
    }
  }

  async function replaySlide(step) {
    if (typeof deps.setDecompose === 'function') deps.setDecompose(true);
    const cardsEl = deps.getCardsEl ? deps.getCardsEl() : null;
    if (!cardsEl || typeof cardsEl.querySelector !== 'function') return;
    const param = step.param === 'tw' ? 'tw' : 'len';
    let slider = null;
    if (step.cutId) {
      slider = cardsEl.querySelector(`#${param}${step.cutId}`)
        || cardsEl.querySelector(`.card[data-cut="${step.cutId}"] input[type="range"]`);
    }
    if (!slider) slider = cardsEl.querySelector('input[type="range"]');
    if (!slider) return;

    const min = Number(slider.min);
    const max = Number(slider.max);
    const cur = Number(slider.value);
    const from = Number.isFinite(step.from) ? step.from : (Number.isFinite(cur) ? cur : 1);
    let to = Number.isFinite(step.to) ? step.to : from;
    if (Math.abs(to - from) < 1e-4 && Number.isFinite(min) && Number.isFinite(max)) {
      to = from + (max - min) * 0.25;
      if (to > max) to = from - (max - min) * 0.25;
    }
    const durMs = Math.max(150, Math.min(2500, Number(step.dt) || 600));
    const nSteps = Math.max(8, Math.round(durMs / 16.67));

    for (let i = 1; i <= nSteps; i++) {
      if (aborted) break;
      await nextRaf();
      if (aborted) break;
      const u = i / nSteps;
      const val = from + (to - from) * u;
      slider.value = String(val);
      slider.dispatchEvent(makeEvent('event', 'input', { bubbles: true }));
    }
    slider.dispatchEvent(makeEvent('event', 'change', { bubbles: true }));
  }

  async function replayPlay(durMs = 2200) {
    const view = typeof deps.getView === 'function' ? deps.getView() : null;
    let startedHere = false;
    if (!view || !view.playing) {
      const btn = deps.getPlayBtn ? deps.getPlayBtn() : null;
      if (btn && typeof btn.click === 'function') {
        btn.click();
        startedHere = true;
      } else if (typeof deps.setPlay === 'function') {
        deps.setPlay(true);
        startedHere = true;
      }
    }
    const clamped = Math.max(300, Math.min(4000, Number(durMs) || 2200));
    const tEnd = Date.now() + clamped;
    while (!aborted && Date.now() < tEnd) {
      await sleep(Math.min(120, Math.max(16, tEnd - Date.now())));
    }
    if (startedHere && typeof deps.setPlay === 'function') {
      deps.setPlay(false);
    }
  }

  async function executeTrace(ep) {
    const trace = Array.isArray(ep.trace) ? ep.trace : [];
    if (ep.decomposing && typeof deps.setDecompose === 'function') {
      deps.setDecompose(true);
    }
    if (trace.length > 0) {
      let prevT = 0;
      for (let i = 0; i < trace.length; i++) {
        if (aborted) break;
        const step = trace[i];
        if (!step || !step.op) continue;
        const gap = Math.max(0, Math.min(1200, (Number(step.t) || 0) - prevT));
        prevT = Number(step.t) || prevT;
        if (gap > 20) await sleep(gap);
        if (aborted) break;

        if (step.op === 'drag' || step.op === 'paint' || step.op === 'surface-drag') {
          await replayPointer(step);
        } else if (step.op === 'wheel' || step.op === 'zoom') {
          await replayWheel(step);
        } else if (step.op === 'slide') {
          await replaySlide(step);
        } else if (step.op === 'play') {
          await replayPlay(step.dt || 1600);
        }
      }
      return;
    }

    // Fallback when episode has no gesture trace: derive from playing/actions.
    const actions = Array.isArray(ep.actions) ? ep.actions : [];
    if (ep.playing || actions.includes('play')) {
      await replayPlay(Math.min(3000, Math.max(1200, Number(ep.durationMs) || 2000)));
      return;
    }
    if (actions.includes('slide')) {
      await replaySlide({ param: 'len', dt: 700 });
      return;
    }
    if (actions.includes('wheel') || actions.includes('zoom')) {
      await replayWheel({ op: actions.includes('zoom') ? 'zoom' : 'wheel', dx: 0, dy: 220, dt: 360 });
      return;
    }
    if (actions.includes('surface-drag')) {
      await replayPointer({ op: 'surface-drag', x0: 0.3, y0: 0.5, x1: 0.7, y1: 0.4, dt: 400, flick: false });
      return;
    }
    if (actions.includes('paint') || actions.includes('drag')) {
      await replayPointer({ op: actions.includes('paint') ? 'paint' : 'drag', x0: 0.3, y0: 0.5, x1: 0.72, y1: 0.45, dt: 420, flick: true });
      return;
    }
    // Default fallback: gently play or drag pattern
    await replayPlay(1500);
  }

  async function run(idOrEp, opts = {}) {
    if (running) stop();
    aborted = false;
    active = true;
    running = true;
    status = 'loading';
    errorMsg = '';
    if (opts.mount !== false) mountBar();
    updateBar();

    try {
      const ep = await resolveEpisode(idOrEp);
      currentEpisode = ep;
      if (ep.id !== undefined && ep.id !== null) currentId = String(ep.id);
      else if (typeof idOrEp === 'string' || typeof idOrEp === 'number') {
        currentId = String(idOrEp).startsWith('inline:') ? 'inline' : String(idOrEp);
      }

      if (deps.skipLog && typeof deps.skipLog.setPaused === 'function' && !opts.keepTelemetry) {
        const searchStr = deps.search !== undefined ? deps.search : (loc ? loc.search : '');
        const hashStr = deps.hash !== undefined ? deps.hash : (loc ? loc.hash : '');
        const params = parseReproParams(searchStr, hashStr);
        const forcedSkipLog = !!(params.skiplog && !/^(off|0|false|none)$/i.test(params.skiplog));
        if (!forcedSkipLog) deps.skipLog.setPaused(true);
      }

      status = 'running';
      updateBar();

      if (typeof deps.resetMetrics === 'function') deps.resetMetrics();
      await nextRaf();
      await nextRaf();

      await executeTrace(ep);
      if (!aborted) await sleep(Number.isFinite(opts.settleAfterMs) ? opts.settleAfterMs : 600);

      const st = typeof deps.getSync === 'function' ? deps.getSync() : {};
      const lat = typeof deps.getLatency === 'function' ? deps.getLatency() : {};
      const perfSum = typeof deps.getPerfSummary === 'function' ? deps.getPerfSummary(180) : null;

      let maxHandoverMs = typeof st.handoverMs === 'object' && st.handoverMs !== null
        ? Number(st.handoverMs.worst ?? st.handoverMs.usual ?? 0)
        : Number(st.handoverMs ?? 0);
      let maxShownLateMs = 0;
      const evs = Array.isArray(st.events) ? st.events : [];
      for (const ev of evs) {
        const hm = Number(ev && (ev.handedMs ?? ev.handoverMs ?? 0));
        if (Number.isFinite(hm) && hm > maxHandoverMs) maxHandoverMs = hm;
        const sm = Number(ev && ev.shownMs);
        if (Number.isFinite(sm) && sm > maxShownLateMs) maxShownLateMs = sm;
      }

      const fps = Number.isFinite(st.fps) && st.fps > 0
        ? +st.fps.toFixed(1)
        : (lat && Number.isFinite(lat.recentFps) ? +lat.recentFps.toFixed(1) : 0);

      const result = {
        id: currentId,
        status: aborted ? 'aborted' : 'done',
        ts: Date.now(),
        original: extractOriginalStats(ep),
        replay: {
          skips: Number(st.skips) || 0,
          frames: Number(st.frames) || 0,
          fps,
          hz: Math.round(Number(st.clockHz || st.displayHz || 0)),
          by: st.by || '',
          handoverUsualMs: typeof st.handoverMs === 'object' && st.handoverMs !== null ? round2(st.handoverMs.usual ?? 0) : 0,
          handoverMaxMs: round2(maxHandoverMs),
          frameWorkUsualMs: round2(st.usualMs ?? 0),
          frameWorkMaxMs: round2(st.worstMs ?? 0),
          intervalP95Ms: round2(lat && lat.p95Ms ? lat.p95Ms : 0),
          intervalWorstMs: round2(lat && lat.worstMs ? lat.worstMs : 0),
          maxShownLateMs: round2(maxShownLateMs),
          slowFrames: Array.isArray(st.slowFrames) ? st.slowFrames.length : (Number(st.slowFrames) || 0),
          topStages: summarizeStages(perfSum),
        },
      };

      lastResult = result;
      status = aborted ? 'ready' : 'done';
      running = false;
      updateBar();

      if (looping && !aborted) {
        loopTimer = setTimer(() => {
          loopTimer = null;
          if (looping && !running && currentEpisode) run(currentEpisode);
        }, 700);
        if (loopTimer && typeof loopTimer.unref === 'function') loopTimer.unref();
      }
      return result;
    } catch (err) {
      running = false;
      status = 'error';
      errorMsg = err && err.message ? err.message : String(err);
      updateBar();
      return { id: currentId, status: 'error', error: errorMsg };
    }
  }

  function stop() {
    aborted = true;
    running = false;
    if (initTimer !== null) { clearTimer(initTimer); initTimer = null; }
    if (loopTimer !== null) { clearTimer(loopTimer); loopTimer = null; }
    if (typeof deps.setPlay === 'function') {
      try { deps.setPlay(false); } catch { /* ignore */ }
    }
    updateBar();
  }

  function init() {
    const searchStr = deps.search !== undefined ? deps.search : (loc ? loc.search : '');
    const hashStr = deps.hash !== undefined ? deps.hash : (loc ? loc.hash : '');
    const params = parseReproParams(searchStr, hashStr);
    if (!params.repro) return false; // Dormant: zero DOM, zero network

    active = true;
    currentId = params.repro.startsWith('inline:') ? 'inline' : params.repro;
    apiOrigin = resolveApiOrigin(params);
    if (deps.skipLog && typeof deps.skipLog.setPaused === 'function') {
      const forcedSkipLog = !!(params.skiplog && !/^(off|0|false|none)$/i.test(params.skiplog));
      if (!forcedSkipLog) deps.skipLog.setPaused(true);
    }

    status = 'loading';
    mountBar();

    const startLoad = async () => {
      try {
        const ep = await resolveEpisode(params.repro);
        currentEpisode = ep;
        status = 'ready';
        updateBar();
        if (params.reproAuto) {
          initTimer = setTimer(() => {
            initTimer = null;
            if (!aborted && currentEpisode) run(currentEpisode);
          }, Number.isFinite(deps.autoDelayMs) ? deps.autoDelayMs : 700);
          if (initTimer && typeof initTimer.unref === 'function') initTimer.unref();
        }
      } catch (err) {
        status = 'error';
        errorMsg = err && err.message ? err.message : String(err);
        updateBar();
      }
    };
    startLoad();
    return true;
  }

  function state() {
    return {
      active,
      running,
      looping,
      status,
      id: currentId,
      apiOrigin,
      error: errorMsg || null,
      hasEpisode: !!currentEpisode,
      hasResult: !!lastResult,
    };
  }

  return {
    init,
    run,
    stop,
    state,
    lastResult: () => lastResult,
    unmount: unmountBar,
    api: () => ({
      state,
      run,
      stop,
      lastResult: () => lastResult,
    }),
  };
}
