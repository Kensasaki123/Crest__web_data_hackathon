import axios from 'axios';
import { env } from '../config/env.js';
import { MAX_YOUTUBE_PAGES, PLATFORM_TIMEOUT_MS, WINDOWS } from '../config/constants.js';
import type { NarrativePost, Point, Window } from '../types/api.js';

type VideoRecord = Record<string, unknown>;
interface Candidate { video: VideoRecord; pageIndex: number; id?: string; source: 'video' | 'short' }
interface ScrapingdogVideoData { video?: { id?: string; published_time?: string; views?: string | number; likes?: string | number | null; comments?: string | number | null; title?: string } }
interface Enrichment { raw?: unknown; publishedTime?: string; views?: string | number; likes?: string | number | null; comments?: string | number | null; title?: string; error?: unknown }

function timestamp(value: unknown, now: Date): Date | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  if (typeof value === 'number' && Number.isFinite(value)) return new Date(value < 1e12 ? value * 1000 : value);
  const text = String(value).trim();
  // Scrapingdog sometimes supplies only a calendar date. Use UTC noon as a
  // consistent midpoint estimate so local server timezones cannot shift it
  // into the previous day or accidentally exclude a current-day result.
  const dateOnly = text.match(/^(?:(\d{4})-(\d{1,2})-(\d{1,2})|(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})|([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4}))$/);
  if (dateOnly) {
    const months: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
    const year = Number(dateOnly[1] ?? dateOnly[6] ?? dateOnly[9]);
    const month = dateOnly[1] ? Number(dateOnly[2]) - 1 : months[(dateOnly[5] ?? dateOnly[7] ?? '').slice(0, 3).toLowerCase()];
    const day = Number(dateOnly[1] ? dateOnly[3] : dateOnly[4] ?? dateOnly[8]);
    const parsed = new Date(Date.UTC(year, month, day, 12));
    if (Number.isFinite(parsed.getTime()) && parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month && parsed.getUTCDate() === day) return parsed;
  }
  const absolute = new Date(text.replace(/^(?:published|uploaded|streamed live|premiered)(?:\s+(?:on|at))?\s+/i, ''));
  if (Number.isFinite(absolute.getTime())) return absolute;
  const match = text.match(/(\d+)\s*(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|wks?|w|months?|mos?|years?|yrs?|y)\s+ago/i);
  if (!match) return null;
  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  const millis = /^(seconds?|secs?|s)$/.test(unit) ? 1000
    : /^(minutes?|mins?|m)$/.test(unit) ? 60_000
    : /^(hours?|hrs?|h)$/.test(unit) ? 3_600_000
    : /^(days?|d)$/.test(unit) ? 86_400_000
    : /^(weeks?|wks?|w)$/.test(unit) ? 604_800_000
    : /^(months?|mos?)$/.test(unit) ? 2_592_000_000
    : 31_536_000_000;
  return new Date(now.getTime() - amount * millis);
}

function objects(value: unknown): VideoRecord[] {
  return Array.isArray(value) ? value.filter((item): item is VideoRecord => !!item && typeof item === 'object') : [];
}

function parseVideos(payload: unknown, pageIndex: number): Candidate[] {
  if (!payload || typeof payload !== 'object') return [];
  const root = payload as Record<string, unknown>;
  const regular = objects(root.video_results).map((video) => ({ video, pageIndex, source: 'video' as const }));
  const shorts: Candidate[] = [];
  for (const group of objects(root.shorts_results)) {
    const clips = objects(group.shorts);
    if (clips.length) shorts.push(...clips.map((video) => ({ video, pageIndex, source: 'short' as const })));
    else if (group.link || group.video_id) shorts.push({ video: group, pageIndex, source: 'short' });
  }
  return [...regular, ...shorts];
}

function videoId(video: VideoRecord): string | undefined {
  const explicit = video.video_id ?? video.id;
  if (typeof explicit === 'string' && /^[\w-]{11}$/.test(explicit)) return explicit;
  if (typeof video.link !== 'string') return undefined;
  try {
    const url = new URL(video.link.startsWith('//') ? `https:${video.link}` : video.link);
    const fromQuery = url.searchParams.get('v');
    const fromPath = url.pathname.match(/\/(?:shorts|embed|live)\/([\w-]{11})/)?.[1];
    const fromShortLink = url.hostname === 'youtu.be' ? url.pathname.match(/^\/([\w-]{11})/)?.[1] : undefined;
    const id = fromQuery ?? fromPath ?? fromShortLink;
    return id && /^[\w-]{11}$/.test(id) ? id : undefined;
  } catch { return undefined; }
}

function parseViews(value: unknown): number {
  if (typeof value === 'number') return value;
  const text = String(value ?? '').replace(/,/g, '').trim();
  const match = text.match(/(\d+(?:\.\d+)?)\s*([KMB])?/i);
  if (!match) return 0;
  const multiplier = ({ K: 1e3, M: 1e6, B: 1e9 } as Record<string, number>)[(match[2] ?? '').toUpperCase()] ?? 1;
  return Number(match[1]) * multiplier;
}

function rawError(error: unknown): unknown {
  const upstream = error && typeof error === 'object' ? error as { response?: { status?: number; data?: unknown } } : undefined;
  return upstream?.response ? { status: upstream.response.status, body: upstream.response.data } : { message: error instanceof Error ? error.message : String(error) };
}

async function enrichIds(ids: string[], onError?: (id: string, error: unknown) => void): Promise<Map<string, Enrichment>> {
  const enriched = new Map<string, Enrichment>();
  let cursor = 0;
  const worker = async () => {
    while (cursor < ids.length) {
      const id = ids[cursor++];
      try {
        const { data } = await axios.get<ScrapingdogVideoData>('https://api.scrapingdog.com/youtube/video', {
          params: { api_key: env.scrapingdogApiKey, v: id, country: 'us', language: 'en' },
          timeout: PLATFORM_TIMEOUT_MS,
        });
        enriched.set(id, { raw: data, publishedTime: data.video?.published_time, views: data.video?.views, likes: data.video?.likes, comments: data.video?.comments, title: data.video?.title });
      } catch (error) {
        enriched.set(id, { error: rawError(error) });
        onError?.(id, error);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, ids.length) }, worker));
  return enriched;
}

export async function collectYouTube(
  keyword: string,
  window: Window,
  onEnrichmentError?: (id: string, error: unknown) => void,
): Promise<{ points: Point[]; rawResponses: unknown[]; posts: NarrativePost[]; note?: string }> {
  const now = new Date();
  const rawResponses: unknown[] = [];
  const candidates: Candidate[] = [];
  let token: string | undefined;
  let hitPageCap = false;

  for (let page = 0; page < MAX_YOUTUBE_PAGES; page++) {
    const params: Record<string, string> = { api_key: env.scrapingdogApiKey, search_query: keyword, country: 'us' };
    if (token) params.sp = token;
    let data: unknown;
    try {
      ({ data } = await axios.get('https://api.scrapingdog.com/youtube/search', { params, timeout: PLATFORM_TIMEOUT_MS }));
    } catch (error) {
      if (error && typeof error === 'object') Object.assign(error, { rawResponses });
      throw error;
    }
    rawResponses.push(data);
    candidates.push(...parseVideos(data, page));
    const pagination = (data as Record<string, unknown>)?.pagination as Record<string, unknown> | undefined;
    const next = pagination?.next_page_token ?? (data as Record<string, unknown>)?.next_page_token;
    if (typeof next !== 'string' || !next) break;
    token = next;
    hitPageCap = page === MAX_YOUTUBE_PAGES - 1;
  }

  for (const item of candidates) item.id = videoId(item.video);
  // Search pagination may overlap. Enrich and score each public video once,
  // otherwise repeated IDs distort the publication-time buckets.
  const uniqueCandidates: Candidate[] = [];
  const seenCandidateKeys = new Set<string>();
  let duplicateResultCount = 0;
  for (const candidate of candidates) {
    const link = typeof candidate.video.link === 'string' ? candidate.video.link : '';
    const key = candidate.id ? `id:${candidate.id}` : link ? `url:${link.replace(/\/$/, '').toLowerCase()}` : undefined;
    if (key && seenCandidateKeys.has(key)) { duplicateResultCount++; continue; }
    if (key) seenCandidateKeys.add(key);
    uniqueCandidates.push(candidate);
  }
  const ids = [...new Set(uniqueCandidates.flatMap((item) => item.id ? [item.id] : []))];
  const enriched = await enrichIds(ids, onEnrichmentError);
  const resultItemsByPage = new Map<number, Record<string, unknown>[]>();
  const points: Point[] = [];
  const posts: NarrativePost[] = [];
  const span = WINDOWS[window].spanHours * 3_600_000;
  let enrichmentFailures = 0;
  let missingIds = 0;
  let dateOnlyApproxCount = 0;

  for (const candidate of uniqueCandidates) {
    const { video, id, source, pageIndex } = candidate;
    const details = id ? enriched.get(id) : undefined;
    const apiVideo = details?.raw && typeof details.raw === 'object' ? (details.raw as ScrapingdogVideoData).video : undefined;
    if (!id) missingIds++;
    if (details?.error) enrichmentFailures++;
    const searchDate = video.published_date ?? video.upload_date ?? video.published_at ?? video.published ?? video.date;
    const videoApiDate = details?.publishedTime;
    const dateValue = videoApiDate ?? searchDate;
    const when = timestamp(dateValue, now);
    const dateOnlyApprox = typeof dateValue === 'string' && /^(?:(?:\d{4}-\d{1,2}-\d{1,2})|(?:\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})|(?:[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}))$/.test(dateValue.trim());
    if (dateOnlyApprox) dateOnlyApproxCount++;
    const dateSource = dateOnlyApprox ? (videoApiDate ? 'scrapingdog_youtube_video_api_date_only_midpoint_utc' : 'scrapingdog_youtube_search_date_only_midpoint_utc') : videoApiDate ? 'scrapingdog_youtube_video_api' : searchDate ? 'scrapingdog_youtube_search_relative' : 'missing';
    const views = parseViews(details?.views ?? video.views ?? video.views_original ?? video.view_count);
    const likes = parseViews(details?.likes ?? video.likes ?? video.like_count);
    const comments = parseViews(details?.comments ?? video.comments ?? video.comment_count);

    video.crest_media_type = source;
    if (id) video.crest_video_id = id;
    video.crest_published_at = when?.toISOString() ?? null;
    video.crest_published_at_source = dateSource;
    video.youtube_video_api = details?.raw ?? (details?.error ? { error: details.error } : null);

    const itemSummary = {
      id: id ?? null,
      url: video.link ?? null,
      mediaType: source,
      publishedTime: videoApiDate ?? null,
      publishedAt: when?.toISOString() ?? null,
      publishedAtSource: dateSource,
      views: views || null,
      status: details?.error ? 'failed' : id ? 'ok' : 'missing_video_id',
    };
    const pageItems = resultItemsByPage.get(pageIndex) ?? [];
    pageItems.push(itemSummary);
    resultItemsByPage.set(pageIndex, pageItems);

    if (id && when && views >= 0) posts.push({ id, platform: 'youtube', url: String(video.link ?? `https://www.youtube.com/watch?v=${id}`), title: details?.title ?? String(video.title ?? ''), publishedAt: when.toISOString(), views, likes, comments, observations: 1 });

    if (!when || now.getTime() - when.getTime() > span || when.getTime() > now.getTime()) continue;
    points.push({ t: when.toISOString(), value: Math.log10(1 + views) });
  }

  rawResponses.forEach((response, pageIndex) => {
    if (!response || typeof response !== 'object' || Array.isArray(response)) return;
    Object.assign(response, {
      crest_youtube_video_api_enrichment: {
        endpoint: 'https://api.scrapingdog.com/youtube/video',
        request_count: (resultItemsByPage.get(pageIndex) ?? []).filter((item) => item.status !== 'missing_video_id').length,
        estimated_credits: (resultItemsByPage.get(pageIndex) ?? []).filter((item) => item.status !== 'missing_video_id').length * 5,
        failed_count: (resultItemsByPage.get(pageIndex) ?? []).filter((item) => item.status === 'failed').length,
        items: resultItemsByPage.get(pageIndex) ?? [],
      },
    });
  });

  const notes: string[] = [];
  if (hitPageCap) notes.push(`Search results are sampled from the first ${MAX_YOUTUBE_PAGES} pages.`);
  if (enrichmentFailures) notes.push(`${enrichmentFailures} YouTube video detail lookups failed; Scrapingdog search dates were used where available.`);
  if (missingIds) notes.push(`${missingIds} results had no recognizable video ID and could not be enriched.`);
  if (duplicateResultCount) notes.push(`${duplicateResultCount} duplicate video result(s) across search pages were excluded from the trend calculation.`);
  if (dateOnlyApproxCount) notes.push(`${dateOnlyApproxCount} YouTube upload date(s) had no time of day; UTC noon is used as an approximate midpoint of the reported calendar date.`);
  return { points, rawResponses, posts, ...(notes.length ? { note: notes.join(' ') } : {}) };
}
