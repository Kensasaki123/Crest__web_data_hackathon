export const WINDOWS = {
  '24h': { spanHours: 24, bucket: 'hour' as const, newsFilter: '1d' },
  '1w': { spanHours: 24 * 7, bucket: 'day' as const, newsFilter: '7d' },
  // Google News can silently ignore when:1m; use its explicit 30-day duration.
  '1m': { spanHours: 24 * 30, bucket: 'day' as const, newsFilter: '30d' },
};
export const CACHE_TTL_SECONDS = { '24h': 3600, '1w': 21600, '1m': 43200 };
export const MAX_YOUTUBE_PAGES = 3;
export const MAX_INSTAGRAM_POSTS = 12;
export const MAX_INSTAGRAM_SEARCH_PAGES = 2;
export const MIN_POINTS = 6;
export const PLATFORM_TIMEOUT_MS = 15000;
export const LABEL_VELOCITY_THRESHOLD = 5;
export const LABEL_PEAK_BAND = 10;
