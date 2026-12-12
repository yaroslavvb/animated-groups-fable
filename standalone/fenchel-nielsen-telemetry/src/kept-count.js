// kept-count.js — the snapshots the store keeps of its own answers (cache_snapshots), and the counts kept there.

const MAX_D1_SNAPSHOT_BYTES = 1536 * 1024;

export async function readD1Snapshot(db, cacheKey) {
  try {
    const row = await db.prepare(
      'SELECT body, content_type, created_at, expires_at, data_version FROM cache_snapshots WHERE cache_key = ?'
    ).bind(cacheKey).first();
    if (!row || typeof row.body !== 'string') return null;
    return row;
  } catch {
    return null;
  }
}

export async function writeD1Snapshot(db, cacheKey, body, contentType, nowTs, expiresAt, dataVersion, staleGraceMs) {
  if (!body || body.length > MAX_D1_SNAPSHOT_BYTES) return;
  try {
    await db.prepare(
      `INSERT OR REPLACE INTO cache_snapshots (cache_key, body, content_type, created_at, expires_at, data_version)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).bind(cacheKey, body, contentType || 'application/json; charset=utf-8', nowTs, expiresAt, dataVersion || '').run();
    // Occasional lazy prune of long-expired snapshots so the table stays tiny
    if (Math.random() < 0.05) {
      await db.prepare('DELETE FROM cache_snapshots WHERE expires_at < ?').bind(nowTs - staleGraceMs).run();
    }
  } catch { /* ignore if cache_snapshots table absent or read-only */ }
}

/** How long a kept count goes on being carried forward before it is taken again from the rows. */
const KEPT_COUNT_MS = 24 * 3600_000;

/**
 * How many rows of `table` ('episodes' or 'swipes') a question finds, when its page does not say. Every dashboard load
 * asks it of the whole week, and a count reads every row of it. Rows are only ever added (a deletion empties
 * cache_snapshots), so the last count is carried forward: the ones added since, less the ones the window has left
 * behind. Exact, and a few rows. `filters` is parseQueryFilters' answer or parseSwipeFilters'.
 */
export async function countRows(db, table, filters, now) {
  if (table !== 'episodes' && table !== 'swipes') throw new Error(`no count of ${table}`);
  if (filters.rangeTo !== null) {                                                // (a stretch of its own: few rows)
    return Number((await db.prepare(`SELECT COUNT(*) AS cnt FROM ${table} ${filters.whereSql}`).bind(...filters.whereParams).first())?.cnt || 0);
  }
  const rest = filters.restSql ? ` AND ${filters.restSql}` : '';
  const key = `count:${table}:${filters.window}|${filters.restSql}|${JSON.stringify(filters.restParams)}`;
  const from = filters.rangeFrom ?? 0;
  const keep = (n, top, countedAt) => writeD1Snapshot(db, key, JSON.stringify({ n, top, from, countedAt }), 'application/json', now, now + KEPT_COUNT_MS, '', 7200_000);

  let base = null;
  try { base = JSON.parse((await readD1Snapshot(db, key))?.body || 'null'); } catch { base = null; }
  const usable = base && [base.n, base.top, base.from, base.countedAt].every(Number.isFinite)
    && base.from <= from && now >= base.countedAt && now - base.countedAt < KEPT_COUNT_MS;
  if (usable) {
    // (NOT INDEXED leaves the ids, which is the point: the rows past the last count, not the window's)
    const r = await db.prepare(`SELECT COALESCE((SELECT MAX(id) FROM ${table}), 0) AS top,
        (SELECT COUNT(*) FROM ${table} NOT INDEXED WHERE id > ? AND ts >= ?${rest}) AS added,
        (SELECT COUNT(*) FROM ${table} WHERE ts >= ? AND ts < ? AND id <= ?${rest}) AS gone`)
      .bind(base.top, from, ...filters.restParams, base.from, from, base.top, ...filters.restParams).first();
    const n = base.n + Number(r?.added || 0) - Number(r?.gone || 0);
    if (r && n >= 0) {
      if (Number(r.top) !== base.top || from - base.from > 3600_000) await keep(n, Number(r.top), base.countedAt);
      return n;
    }
  }
  const r = await db.prepare(`SELECT COALESCE((SELECT MAX(id) FROM ${table}), 0) AS top, (SELECT COUNT(*) FROM ${table} ${filters.whereSql}) AS n`)
    .bind(...filters.whereParams).first();
  await keep(Number(r?.n || 0), Number(r?.top || 0), now);
  return Number(r?.n || 0);
}
