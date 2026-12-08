// stats-geo.js — Approximate IP subnet prefix normalization and location formatting for caching.

function cleanIp(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  if (s.includes(',')) s = s.split(',')[0].trim();
  if (s.startsWith('[') && s.includes(']')) {
    s = s.slice(1, s.indexOf(']'));
  }
  const lower = s.toLowerCase();
  if (lower.startsWith('::ffff:')) {
    const v4 = lower.slice(7);
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(v4)) return v4;
  }
  // Strip IPv4 :port if present
  if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(s)) {
    return s.split(':')[0];
  }
  return lower;
}

function parseIpv4Octets(ip) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return null;
  const parts = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  if (parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return parts;
}

function expandIpv6Groups(ip) {
  if (!ip.includes(':') || ip.includes('.')) return null;
  const clean = ip.split('%')[0];
  const halves = clean.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - (left.length + right.length);
  if (halves.length === 1 && left.length !== 8) return null;
  if (halves.length === 2 && missing < 0) return null;
  const groups = halves.length === 2
    ? [...left, ...Array(missing).fill('0'), ...right]
    : left;
  if (groups.length !== 8) return null;
  const norm = [];
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    norm.push(g.padStart(4, '0'));
  }
  return norm;
}

export function isPrivateIp(rawIp) {
  const ip = cleanIp(rawIp);
  if (!ip) return false;
  const v4 = parseIpv4Octets(ip);
  if (v4) {
    const [a, b] = v4;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  const v6 = expandIpv6Groups(ip);
  if (v6) {
    const g0 = parseInt(v6[0], 16);
    const allZero = v6.every((g) => g === '0000');
    const isLoopback = v6.slice(0, 7).every((g) => g === '0000') && v6[7] === '0001';
    if (allZero || isLoopback) return true;
    if ((g0 & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
    if ((g0 & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    return false;
  }
  return false;
}

/**
 * Returns a subnet prefix suitable for approximate location caching:
 * - IPv4 public -> `a.b.c.0/24`
 * - IPv6 public -> `gggg:gggg:gggg::/48`
 * - Private/loopback/invalid -> `''`
 */
export function ipToApproxPrefix(rawIp) {
  const ip = cleanIp(rawIp);
  if (!ip || isPrivateIp(ip)) return '';
  const v4 = parseIpv4Octets(ip);
  if (v4) {
    return `${v4[0]}.${v4[1]}.${v4[2]}.0/24`;
  }
  const v6 = expandIpv6Groups(ip);
  if (v6) {
    return `${v6[0]}:${v6[1]}:${v6[2]}::/48`;
  }
  return '';
}

function cleanPlace(raw, maxLen = 48) {
  if (raw === null || raw === undefined) return '';
  return String(raw).replace(/[\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

/**
 * Formats an approximate city/region/country label, avoiding redundant parts.
 */
export function formatApproxLocation({ city = '', region = '', regionCode = '', country = '' } = {}) {
  const c = cleanPlace(city, 48);
  const rc = cleanPlace(regionCode, 12);
  const r = cleanPlace(region, 48);
  const co = cleanPlace(country, 8).toUpperCase();
  const regPart = (rc && /^[A-Za-z0-9-]{1,4}$/.test(rc))
    ? rc.toUpperCase()
    : (r && r.length <= 20 && r.toLowerCase() !== c.toLowerCase() ? r : '');

  const parts = [];
  if (c) parts.push(c);
  if (regPart && regPart.toLowerCase() !== c.toLowerCase() && regPart !== co) parts.push(regPart);
  if (co && (!parts.length || parts[parts.length - 1].toUpperCase() !== co)) parts.push(co);
  return parts.join(', ');
}

export function lookupApproxLocation(geoMap, rawIp) {
  const ip = cleanIp(rawIp);
  if (!ip) return '';
  if (isPrivateIp(ip)) return 'Local';
  if (!geoMap || typeof geoMap.get !== 'function') return '';
  const prefix = ipToApproxPrefix(ip);
  if (prefix) {
    const hit = geoMap.get(prefix);
    if (hit) return hit;
  }
  return geoMap.get(ip) || '';
}
