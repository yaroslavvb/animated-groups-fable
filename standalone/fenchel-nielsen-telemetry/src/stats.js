// stats.js — barrel re-exporting normalization, episode, swipe, and report helpers
// for the Fenchel-Nielsen operations & skip telemetry Worker.

export {
  DEFAULT_LIMIT,
  EXPORT_MAX_LIMIT,
  MAX_BODY_BYTES,
  MAX_LIMIT,
  WINDOW_MS,
  clampInt,
  clampNum,
  classifyApp,
  classifyHost,
  computeFallbackDeviceId,
  deriveAutoName,
  normalizeIngestPayload,
  parseUserAgent,
  round1,
  round2,
  round3,
  safeJsonParse,
  sanitizeHash,
  sanitizeStr,
  sanitizeSwipes,
} from './stats-ingest.js';

export {
  COMPACT_EPISODE_SELECT,
  GH_BASE_CUT,
  GH_BASE_SIMPLE,
  SPACESHEEP_BASE,
  buildReproSteps,
  buildReproUrls,
  computeRowMaxDelayMs,
  formatEpisodeMarkdown,
  parseQueryFilters,
  rowToEpisode,
} from './stats-episodes.js';

export {
  buildSwipeCorpus,
  buildSwipesReport,
  parseSwipeFilters,
  rowToSwipe,
} from './stats-swipes.js';

export {
  buildAgentMarkdown,
  buildAgentReport,
  buildExportMarkdown,
  buildLegacyByView,
  buildSummary,
  episodesToCsv,
} from './stats-reports.js';

export {
  formatApproxLocation,
  ipToApproxPrefix,
  isPrivateIp,
  lookupApproxLocation,
} from './stats-geo.js';
