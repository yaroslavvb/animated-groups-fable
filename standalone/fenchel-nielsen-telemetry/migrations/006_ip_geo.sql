-- D1 migration 006: cache approximate IP geolocation by subnet prefix (/24 IPv4, /48 IPv6)
-- so repeated requests from the same IP or neighborhood reuse the cached location.

CREATE TABLE IF NOT EXISTS ip_geo (
  ip_prefix TEXT PRIMARY KEY,
  location TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  region TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL DEFAULT 0
);
