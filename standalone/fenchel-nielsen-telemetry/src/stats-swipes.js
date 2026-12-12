// stats-swipes.js — per-swipe row decoding, query filtering, report aggregation, and corpus extraction.

import {
  DEFAULT_LIMIT,
  MAX_LIMIT,
  VALID_SWIPE_DIRS,
  WINDOW_MS,
  clampInt,
  clampNum,
  round1,
  round2,
  round3,
  sanitizeStr,
} from './stats-ingest.js';
import { tightestRange } from './stats-episodes.js';

function quantilesOf(values, digits = 3) {
  const clean = values.filter((v) => v !== null && v !== undefined && Number.isFinite(Number(v))).map(Number);
  if (!clean.length) return { count: 0, p25: 0, p50: 0, p75: 0, p90: 0, max: 0 };
  clean.sort((a, b) => a - b);
  const pick = (q) => {
    const pos = q * (clean.length - 1);
    const lo = Math.floor(pos);
    const hi = Math.min(clean.length - 1, Math.ceil(pos));
    const val = lo === hi ? clean[lo] : clean[lo] + (clean[hi] - clean[lo]) * (pos - lo);
    const mul = 10 ** digits;
    return Math.round(val * mul) / mul;
  };
  const mul = 10 ** digits;
  return {
    count: clean.length,
    p25: pick(0.25),
    p50: pick(0.50),
    p75: pick(0.75),
    p90: pick(0.90),
    max: Math.round(clean[clean.length - 1] * mul) / mul,
  };
}

export function rowToSwipe(row, deviceMap = null) {
  const devRow = deviceMap && row.device_id ? deviceMap.get(row.device_id) : null;
  const deviceLabel = (devRow && (devRow.alias || devRow.auto_name)) || row.device_id || 'Unknown device';
  const deviceClass = (devRow && devRow.device_class) || 'desktop';
  return {
    id: Number(row.id),
    episodeId: Number(row.episode_id),
    ts: Number(row.ts),
    deviceId: row.device_id || '',
    deviceLabel,
    deviceClass,
    sig: row.sig || '',
    kind: row.kind || '',
    print: row.print || '',
    chart: row.chart || '',
    mode: row.mode || '',
    op: row.op || 'drag',
    target: row.target || 'pattern',
    tRelMs: Number(row.t_rel_ms || 0),
    dtMs: Number(row.dt_ms || 0),
    coastMs: Number(row.coast_ms || 0),
    x0: round3(row.x0 || 0),
    y0: round3(row.y0 || 0),
    x1: round3(row.x1 || 0),
    y1: round3(row.y1 || 0),
    dist: round3(row.dist || 0),
    pathLen: round3(row.path_len || 0),
    straightness: round3(row.straightness ?? 1),
    angleDeg: Math.round(Number(row.angle_deg || 0)),
    dir: row.dir || 'diag',
    flick: !!row.flick,
    ptr: row.ptr || 'touch',
    fingers: Number(row.fingers || 1),
    vMean: round3(row.v_mean || 0),
    vRelease: round3(row.v_release || 0),
    vPeakPx: round1(row.v_peak_px || 0),
    stepMaxPx: round1(row.step_max_px || 0),
    frames: Number(row.frames || 0),
    skips: Number(row.skips || 0),
    pops: Number(row.pops || 0),
    tierChanges: Number(row.tier_changes || 0),
    ghostMax: round3(row.ghost_max || 0),
    firstFrameMs: row.first_frame_ms !== null && row.first_frame_ms !== undefined ? round1(row.first_frame_ms) : null,
    handedMaxMs: round2(row.handed_max_ms || 0),
    surrogate: !!row.surrogate,
    backfilled: !!row.backfilled,
  };
}

export function parseSwipeFilters(searchParams, options = {}) {
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const defaultWindow = options.defaultWindow || '7d';
  const rawWinParam = searchParams.get('window');
  const daysRaw = searchParams.get('days');
  let windowKey;
  let windowStartTs;
  if ((!rawWinParam || rawWinParam.trim() === '') && daysRaw !== null && daysRaw !== '' && Number.isFinite(Number(daysRaw)) && Number(daysRaw) > 0) {
    const days = clampNum(daysRaw, 0.01, 365, 7);
    windowKey = `${days}d`;
    windowStartTs = now - Math.round(days * 86400000);
  } else {
    const rawWin = (rawWinParam || defaultWindow).toLowerCase();
    windowKey = Object.prototype.hasOwnProperty.call(WINDOW_MS, rawWin) ? rawWin : defaultWindow;
    const winSpan = WINDOW_MS[windowKey];
    windowStartTs = winSpan ? now - winSpan : null;
  }

  const device = sanitizeStr(searchParams.get('device') || '', 128);
  const sig = sanitizeStr(searchParams.get('sig') || '', 64);
  const print = sanitizeStr(searchParams.get('print') || '', 64);
  const chart = sanitizeStr(searchParams.get('chart') || '', 64);
  const dirRaw = sanitizeStr(searchParams.get('dir') || '', 16).toLowerCase();
  const dir = VALID_SWIPE_DIRS.has(dirRaw) ? dirRaw : '';
  const ptr = sanitizeStr(searchParams.get('ptr') || '', 16).toLowerCase();
  const flickRaw = searchParams.get('flick');
  const flick = flickRaw === '1' || flickRaw === 'true' ? 1 : (flickRaw === '0' || flickRaw === 'false' ? 0 : null);
  const surrogateRaw = searchParams.get('surrogate');
  const surrogate = surrogateRaw === '1' || surrogateRaw === 'true' ? 1 : (surrogateRaw === '0' || surrogateRaw === 'false' ? 0 : null);
  const onlySkips = searchParams.get('onlySkips') === '1' || searchParams.get('onlySkips') === 'true';
  const onlyIssues = searchParams.get('onlyIssues') === '1' || searchParams.get('onlyIssues') === 'true';
  const onlyGhosting = searchParams.get('onlyGhosting') === '1' || searchParams.get('onlyGhosting') === 'true';

  const bucketFromRaw = searchParams.get('bucketFrom');
  const bucketToRaw = searchParams.get('bucketTo');
  const bucketFrom = bucketFromRaw !== null && bucketFromRaw !== '' && Number.isFinite(Number(bucketFromRaw))
    ? Math.round(Number(bucketFromRaw)) : null;
  const bucketTo = bucketToRaw !== null && bucketToRaw !== '' && Number.isFinite(Number(bucketToRaw))
    ? Math.round(Number(bucketToRaw)) : null;

  const sortParam = (searchParams.get('sort') || 'ts').toLowerCase();
  let sortSql = 'ts DESC, id DESC';
  if (sortParam === 'skips') sortSql = 'skips DESC, handed_max_ms DESC, ts DESC, id DESC';
  else if (sortParam === 'pops') sortSql = 'pops DESC, skips DESC, ts DESC, id DESC';
  else if (sortParam === 'ghost') sortSql = 'ghost_max DESC, skips DESC, ts DESC, id DESC';
  else if (sortParam === 'vpeak') sortSql = 'v_peak_px DESC, v_mean DESC, ts DESC, id DESC';
  else if (sortParam === 'dist') sortSql = 'dist DESC, ts DESC, id DESC';
  else if (sortParam === 'handed') sortSql = 'handed_max_ms DESC, skips DESC, ts DESC, id DESC';

  const maxLim = options.maxLimit || MAX_LIMIT;
  const defLim = options.defaultLimit || DEFAULT_LIMIT;
  const rawLimit = searchParams.get('limit');
  const limit = rawLimit !== null && rawLimit !== '' ? clampInt(rawLimit, 1, maxLim, defLim) : defLim;
  const rawOffset = searchParams.get('offset');
  const offset = rawOffset !== null && rawOffset !== '' ? clampInt(rawOffset, 0, 10000000, 0) : 0;

  const clauses = [];
  const params = [];
  const range = tightestRange([windowStartTs, bucketFrom], [bucketTo]);     // (one bound a side: stats-episodes.js)
  if (range.from !== null) { clauses.push('ts >= ?'); params.push(range.from); }
  if (range.to !== null) { clauses.push('ts < ?'); params.push(range.to); }
  const rangeClauses = clauses.length, rangeParams = params.length;          // (what follows does not speak of the range)
  if (device) { clauses.push('device_id = ?'); params.push(device); }
  if (sig) { clauses.push('sig = ?'); params.push(sig); }
  if (print) { clauses.push('print = ?'); params.push(print); }
  if (chart) { clauses.push('chart = ?'); params.push(chart); }
  if (dir) { clauses.push('dir = ?'); params.push(dir); }
  if (ptr) { clauses.push('ptr = ?'); params.push(ptr); }
  if (flick !== null) { clauses.push('flick = ?'); params.push(flick); }
  if (surrogate !== null) { clauses.push('surrogate = ?'); params.push(surrogate); }
  if (onlySkips) { clauses.push('skips > 0'); }
  if (onlyIssues) { clauses.push('(skips > 0 OR pops > 0 OR ghost_max >= 0.40)'); }
  if (onlyGhosting) { clauses.push('ghost_max >= 0.40'); }

  return {
    window: windowKey,
    windowStartTs,
    windowEndTs: now,
    device,
    sig,
    print,
    chart,
    dir,
    ptr,
    flick,
    surrogate,
    onlySkips,
    onlyIssues,
    onlyGhosting,
    sort: sortParam,
    sortSql,
    limit,
    offset,
    whereSql: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '',
    whereParams: params,
    rangeFrom: range.from,
    rangeTo: range.to,
    restSql: clauses.slice(rangeClauses).join(' AND '),
    restParams: params.slice(rangeParams),
  };
}

export function buildSwipesReport(swipeRows = [], deviceRows = [], { limit = 50 } = {}) {
  const deviceMap = new Map();
  for (const d of deviceRows) deviceMap.set(d.device_id, d);

  const items = swipeRows.map((r) => (r && r.episodeId !== undefined ? r : rowToSwipe(r, deviceMap)));
  const totalSwipes = items.length;
  let flicks = 0;
  let drags = 0;
  let touchSwipes = 0;
  let mouseSwipes = 0;
  let wheelSwipes = 0;
  let surrogateSwipes = 0;
  let skippedSwipes = 0;
  let poppedSwipes = 0;
  let ghostedSwipes = 0;
  let totalSkips = 0;
  let totalPops = 0;

  const dtArr = [];
  const distArr = [];
  const vMeanArr = [];
  const vReleaseArr = [];
  const vPeakArr = [];
  const stepMaxArr = [];
  const coastArr = [];
  const handedArr = [];
  const firstFrameArr = [];

  const byDir = {
    vert: { count: 0, flicks: 0, skips: 0, pct: 0 },
    horiz: { count: 0, flicks: 0, skips: 0, pct: 0 },
    diag: { count: 0, flicks: 0, skips: 0, pct: 0 },
  };
  const byPtr = {};
  const byTarget = {};
  const comboMap = new Map();

  for (const s of items) {
    if (s.flick) flicks++;
    else drags++;
    if (s.ptr === 'touch') touchSwipes++;
    else if (s.ptr === 'mouse') mouseSwipes++;
    else if (s.ptr === 'wheel' || s.op === 'wheel' || s.op === 'zoom') wheelSwipes++;
    if (s.surrogate) surrogateSwipes++;
    if (s.skips > 0) skippedSwipes++;
    if (s.pops > 0) poppedSwipes++;
    if (s.ghostMax >= 0.40) ghostedSwipes++;
    totalSkips += s.skips;
    totalPops += s.pops;

    if (s.dtMs > 0) dtArr.push(s.dtMs);
    if (s.dist > 0) distArr.push(s.dist);
    if (s.vMean > 0) vMeanArr.push(s.vMean);
    if (s.vRelease > 0) vReleaseArr.push(s.vRelease);
    if (s.vPeakPx > 0) vPeakArr.push(s.vPeakPx);
    if (s.stepMaxPx > 0) stepMaxArr.push(s.stepMaxPx);
    if (s.coastMs > 0) coastArr.push(s.coastMs);
    if (s.handedMaxMs > 0) handedArr.push(s.handedMaxMs);
    if (s.firstFrameMs !== null && s.firstFrameMs !== undefined) firstFrameArr.push(s.firstFrameMs);

    const dk = byDir[s.dir] ? s.dir : 'diag';
    byDir[dk].count++;
    if (s.flick) byDir[dk].flicks++;
    byDir[dk].skips += s.skips;

    const pk = s.ptr || 'touch';
    if (!byPtr[pk]) byPtr[pk] = { count: 0, flicks: 0, skips: 0 };
    byPtr[pk].count++;
    if (s.flick) byPtr[pk].flicks++;
    byPtr[pk].skips += s.skips;

    const tk = s.target || 'pattern';
    if (!byTarget[tk]) byTarget[tk] = { count: 0, flicks: 0, skips: 0 };
    byTarget[tk].count++;
    if (s.flick) byTarget[tk].flicks++;
    byTarget[tk].skips += s.skips;

    const cKey = `${s.sig}|${s.kind}|${s.print}|${s.chart}`;
    let c = comboMap.get(cKey);
    if (!c) {
      c = {
        sig: s.sig,
        kind: s.kind,
        print: s.print,
        chart: s.chart,
        mode: s.mode,
        swipes: 0,
        flicks: 0,
        surrogateSwipes: 0,
        skips: 0,
        pops: 0,
        ghostMax: 0,
        handedMaxMs: 0,
        dts: [],
        dists: [],
        vMeans: [],
        dirs: { vert: 0, horiz: 0, diag: 0 },
        sampleSwipe: s,
      };
      comboMap.set(cKey, c);
    }
    c.swipes++;
    if (s.flick) c.flicks++;
    if (s.surrogate) c.surrogateSwipes++;
    c.skips += s.skips;
    c.pops += s.pops;
    if (s.ghostMax > c.ghostMax) c.ghostMax = s.ghostMax;
    if (s.handedMaxMs > c.handedMaxMs) c.handedMaxMs = s.handedMaxMs;
    if (s.dtMs > 0) c.dts.push(s.dtMs);
    if (s.dist > 0) c.dists.push(s.dist);
    if (s.vMean > 0) c.vMeans.push(s.vMean);
    c.dirs[dk]++;
  }

  for (const dk of ['vert', 'horiz', 'diag']) {
    byDir[dk].pct = totalSwipes > 0 ? round1((byDir[dk].count * 100) / totalSwipes) : 0;
  }

  const byCombo = [...comboMap.values()]
    .map((c) => {
      const domDir = Object.entries(c.dirs).sort((a, b) => b[1] - a[1])[0]?.[0] || 'diag';
      return {
        sig: c.sig,
        kind: c.kind,
        print: c.print,
        chart: c.chart,
        mode: c.mode,
        swipes: c.swipes,
        flicks: c.flicks,
        surrogateSwipes: c.surrogateSwipes,
        skips: c.skips,
        pops: c.pops,
        vMeanP50: quantilesOf(c.vMeans, 3).p50,
        distP50: quantilesOf(c.dists, 3).p50,
        dtP50: quantilesOf(c.dts, 0).p50,
        dominantDir: domDir,
        ghostMax: round3(c.ghostMax),
        handedMaxMs: round2(c.handedMaxMs),
        sampleSwipe: c.sampleSwipe,
      };
    })
    .sort((a, b) => (b.skips + b.pops) - (a.skips + a.pops) || (b.ghostMax >= 0.40 ? 1 : 0) - (a.ghostMax >= 0.40 ? 1 : 0) || b.swipes - a.swipes)
    .slice(0, 15);

  const recent = [...items]
    .sort((a, b) => b.ts - a.ts || b.id - a.id)
    .slice(0, clampInt(limit, 1, 200, 50));

  return {
    totalSwipes,
    flicks,
    drags,
    touchSwipes,
    mouseSwipes,
    wheelSwipes,
    surrogateSwipes,
    skippedSwipes,
    poppedSwipes,
    ghostedSwipes,
    totalSkips,
    totalPops,
    quantiles: {
      dtMs: quantilesOf(dtArr, 0),
      dist: quantilesOf(distArr, 3),
      vMean: quantilesOf(vMeanArr, 3),
      vRelease: quantilesOf(vReleaseArr, 3),
      vPeakPx: quantilesOf(vPeakArr, 1),
      stepMaxPx: quantilesOf(stepMaxArr, 1),
      coastMs: quantilesOf(coastArr, 0),
      handedMaxMs: quantilesOf(handedArr, 2),
      firstFrameMs: quantilesOf(firstFrameArr, 1),
    },
    byDir,
    byPtr,
    byTarget,
    byCombo,
    recent,
  };
}

export function buildSwipeCorpus(swipeRows = [], deviceRows = [], { maxTemplates = 12, maxCombos = 10 } = {}) {
  const report = buildSwipesReport(swipeRows, deviceRows, { limit: 1 });
  const deviceMap = new Map();
  for (const d of deviceRows) deviceMap.set(d.device_id, d);
  const items = swipeRows.map((r) => (r && r.episodeId !== undefined ? r : rowToSwipe(r, deviceMap)));

  const archMap = new Map();
  for (const s of items) {
    const key = `${s.ptr}|${s.dir}|${s.flick ? 1 : 0}`;
    let g = archMap.get(key);
    if (!g) {
      g = { ptr: s.ptr, dir: s.dir, flick: !!s.flick, items: [] };
      archMap.set(key, g);
    }
    g.items.push(s);
  }

  const archetypes = [...archMap.values()]
    .map((g) => {
      const qDt = quantilesOf(g.items.map((x) => x.dtMs), 0);
      const qDist = quantilesOf(g.items.map((x) => x.dist), 3);
      const qV = quantilesOf(g.items.map((x) => x.vMean), 3);
      const qVr = quantilesOf(g.items.map((x) => x.vRelease), 3);
      const qVp = quantilesOf(g.items.map((x) => x.vPeakPx), 1);
      // Pick the item closest to median (dist, dtMs) as canonical template.
      let rep = g.items[0];
      let bestErr = Infinity;
      for (const it of g.items) {
        const err = Math.abs(it.dist - qDist.p50) * 10 + Math.abs(it.dtMs - qDt.p50) / 100;
        if (err < bestErr) {
          bestErr = err;
          rep = it;
        }
      }
      return {
        ptr: g.ptr,
        dir: g.dir,
        flick: g.flick,
        count: g.items.length,
        share: items.length > 0 ? round3(g.items.length / items.length) : 0,
        x0: rep.x0,
        y0: rep.y0,
        x1: rep.x1,
        y1: rep.y1,
        dtMs: qDt.p50 || rep.dtMs,
        dist: qDist.p50 || rep.dist,
        vMean: qV.p50,
        vRelease: qVr.p50,
        vPeakPx: qVp.p50,
      };
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, clampInt(maxTemplates, 1, 32, 12));

  const combos = report.byCombo.slice(0, clampInt(maxCombos, 1, 25, 10)).map((c) => {
    const ss = c.sampleSwipe || {};
    return {
      sig: c.sig,
      kind: c.kind,
      print: c.print,
      chart: c.chart,
      mode: c.mode,
      swipes: c.swipes,
      flicks: c.flicks,
      skips: c.skips,
      pops: c.pops,
      skipRate: c.swipes > 0 ? round3(c.skips / c.swipes) : 0,
      dominantDir: c.dominantDir,
      ghostMax: round3(c.ghostMax),
      medianDtMs: c.dtP50,
      medianDist: c.distP50,
      medianVMean: c.vMeanP50,
      sample: {
        x0: ss.x0 ?? 0.5,
        y0: ss.y0 ?? 0.72,
        x1: ss.x1 ?? 0.5,
        y1: ss.y1 ?? 0.32,
        dtMs: ss.dtMs || 90,
        flick: ss.flick !== undefined ? !!ss.flick : true,
        ptr: ss.ptr || 'touch',
      },
    };
  });

  return {
    summary: {
      totalSwipes: report.totalSwipes,
      flickCount: report.flicks,
      flickPct: report.totalSwipes > 0 ? round1((report.flicks * 100) / report.totalSwipes) : 0,
      surrogateSwipes: report.surrogateSwipes,
      quantiles: report.quantiles,
    },
    archetypes,
    combos,
  };
}
