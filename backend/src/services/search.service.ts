import type { FastifyBaseLogger } from 'fastify';
import { bucketPoints } from '../analytics/buckets.js';
import { calculateMetrics } from '../analytics/metrics.js';
import { normalize } from '../analytics/normalize.js';
import { MIN_POINTS, WINDOWS } from '../config/constants.js';
import { cacheKey, readCache, writeCache } from '../cache/searchCache.service.js';
import { logError } from '../utils/redact.js';
import { nextResponseOrder, replaceRawResponses } from '../utils/responseLogger.js';
import { collectGoogleNews } from './googleNews.service.js';
import { collectYouTube } from './youtube.service.js';
import { collectInstagram } from './instagram.service.js';
import { PostObservation } from '../cache/postObservation.model.js';
import mongoose from 'mongoose';
import type { NarrativeArticle, NarrativePost, PlatformName, PlatformResult, SearchResponse, Window } from '../types/api.js';

const flights = new Map<string, Promise<SearchResponse>>();

async function livePlatform(platform: PlatformName, keyword: string, window: Window, logger: FastifyBaseLogger): Promise<{ result: PlatformResult; rawResponse: unknown; posts: NarrativePost[]; articles: NarrativeArticle[] }> {
  try {
    const collected = platform === 'youtube' ? await collectYouTube(keyword, window, (id, error) => logError(logger, error, { platform, videoId: id, route: '/api/search', action: 'youtube_date_enrichment' }))
      : platform === 'google_news' ? await collectGoogleNews(keyword, window)
      : await collectInstagram(keyword, window, (url, error) => logError(logger, error, { platform, url, route: '/api/search' }));
    const rawResponse = 'rawResponses' in collected ? collected.rawResponses : collected.rawResponse;
    const articles: NarrativeArticle[] = 'articles' in collected ? collected.articles : [];
    const bucketed = bucketPoints(collected.points, window);
    const normalized = normalize(bucketed);
    // The final hour/day has not finished yet. Do not use it to decide whether
    // the sample is sufficient or to report the latest momentum reading.
    const completeBuckets = bucketed.slice(0, -1);
    const activeBuckets = completeBuckets.filter((point) => point.value > 0).length;
    if (activeBuckets < MIN_POINTS || !bucketed.some((point) => point.value > 0)) {
      const coverage = `Only ${activeBuckets} active time bucket(s) were found; at least ${MIN_POINTS} are needed to analyze this platform.`;
      return { result: { status: 'not_enough_data', note: collected.note ? `${collected.note} ${coverage}` : coverage, normalized }, rawResponse, posts: 'posts' in collected ? collected.posts : [], articles };
    }
    return { result: { status: 'ok', normalized, metrics: calculateMetrics(normalized.slice(0, -1)), ...(collected.note ? { note: collected.note } : {}) }, rawResponse, posts: 'posts' in collected ? collected.posts : [], articles };
  } catch (error) {
    logError(logger, error, { platform, route: '/api/search' });
    const axiosError = error && typeof error === 'object' ? error as { response?: { status?: number; data?: unknown }; rawResponses?: unknown[]; rawResponse?: unknown } : undefined;
    const rawResponse = axiosError?.rawResponse ?? (axiosError?.rawResponses?.length
      ? { pages: axiosError.rawResponses, error: axiosError.response ? { status: axiosError.response.status, body: axiosError.response.data } : 'A later page request failed.' }
      : axiosError?.response ? { status: axiosError.response.status, body: axiosError.response.data }
      : { error: error instanceof Error ? error.message : String(error) });
    return {
      result: { status: 'failed', message: platform === 'youtube' ? 'Could not fetch YouTube data.' : platform === 'google_news' ? 'Could not fetch Google News data.' : 'Could not fetch Instagram data. Check Scrapingdog setup and try again.', normalized: [] },
      rawResponse,
      posts: [],
      articles: [],
    };
  }
}

async function performSearch(keyword: string, window: Window, logger: FastifyBaseLogger, refresh: boolean): Promise<SearchResponse> {
  const requestOrder = nextResponseOrder();
  const key = cacheKey(keyword, window);
  let cached: SearchResponse | null = null;
  if (!refresh) try { cached = await readCache(key); } catch (error) { logError(logger, error, { action: 'cache_read' }); }

  const platforms: Record<PlatformName, PlatformResult> = cached?.platforms ?? {
    youtube: { status: 'failed', message: 'Could not fetch YouTube data.', normalized: [] },
    google_news: { status: 'failed', message: 'Could not fetch Google News data.', normalized: [] },
    instagram: { status: 'failed', message: 'Could not fetch Instagram data. Check Scrapingdog setup and try again.', normalized: [] },
  };
  const rawResponses: Record<string, unknown> = {};
  const collectedPosts: NarrativePost[] = [];
  const collectedArticles: NarrativeArticle[] = [];
  const jobs: Array<Promise<void>> = [];
  if (!cached || cached.platforms.youtube.status === 'failed') jobs.push(livePlatform('youtube', keyword, window, logger).then(({ result, rawResponse, posts }) => { platforms.youtube = result; rawResponses.youtube = rawResponse; collectedPosts.push(...posts); }));
  if (!cached || cached.platforms.google_news.status === 'failed') jobs.push(livePlatform('google_news', keyword, window, logger).then(({ result, rawResponse, articles }) => { platforms.google_news = result; rawResponses.google_news = rawResponse; collectedArticles.push(...articles); }));
  if (!cached || ['failed', 'unavailable'].includes(cached.platforms.instagram.status)) jobs.push(livePlatform('instagram', keyword, window, logger).then(({ result, rawResponse, posts }) => { platforms.instagram = result; rawResponses.instagram = rawResponse; collectedPosts.push(...posts); }));
  await Promise.allSettled(jobs);

  if (Object.keys(rawResponses).length > 0) {
    rawResponses._search = { cacheHit: !!cached, providerCallsMade: Object.keys(rawResponses).filter((key) => key !== '_search') };
    try { await replaceRawResponses(keyword, window, rawResponses, requestOrder); }
    catch (error) { logError(logger, error, { action: 'raw_response_file_write' }); }
  } else {
    try {
      await replaceRawResponses(keyword, window, { _search: {
        cacheHit: true,
        providerCallsMade: [],
        note: 'This result came from the search cache; no new raw provider response was generated.',
        originalFetchedAt: cached?.fetchedAt ?? null,
      } }, requestOrder);
    } catch (error) { logError(logger, error, { action: 'raw_response_file_write' }); }
  }

  let narrativePosts: NarrativePost[] = cached?.narrativePosts ?? [];
  if (collectedPosts.length && mongoose.connection.readyState === 1) {
    const normalizedKeyword = keyword.trim().replace(/\s+/g, ' ').toLowerCase();
    const observedAt = new Date();
    const uniquePosts = [...new Map(collectedPosts.map((post) => [`${post.platform}:${post.id}`, post])).values()];
    try {
      await PostObservation.insertMany(uniquePosts.map((post) => ({
        keyword: normalizedKeyword, platform: post.platform, mediaId: post.id, url: post.url,
        publishedAt: new Date(post.publishedAt), observedAt, views: post.views, likes: post.likes, comments: post.comments,
      })), { ordered: false });
    } catch (error) { logError(logger, error, { action: 'post_observation_write' }); }
    try {
      narrativePosts = await Promise.all(uniquePosts.map(async (post) => {
        const filter = { keyword: normalizedKeyword, platform: post.platform, mediaId: post.id };
        const [historyDesc, observations] = await Promise.all([
          PostObservation.find(filter).sort({ observedAt: -1 }).limit(2).lean(),
          PostObservation.countDocuments(filter),
        ]);
        const history = historyDesc.reverse();
        const first = history[0];
        const last = history.at(-1);
        const elapsed = first && last ? (new Date(last.observedAt).getTime() - new Date(first.observedAt).getTime()) / 3_600_000 : 0;
        return {
          ...post,
          observations,
          ...(elapsed > 0 ? { observedVelocity: {
            viewsPerHour: (last!.views - first!.views) / elapsed,
            likesPerHour: (last!.likes - first!.likes) / elapsed,
            from: new Date(first!.observedAt).toISOString(), to: new Date(last!.observedAt).toISOString(),
          } } : {}),
        };
      }));
    } catch (error) { logError(logger, error, { action: 'post_observation_read' }); narrativePosts = collectedPosts; }
  } else if (collectedPosts.length) narrativePosts = [...new Map(collectedPosts.map((post) => [`${post.platform}:${post.id}`, post])).values()];
  if (collectedPosts.length && cached?.narrativePosts?.length) {
    narrativePosts = [...new Map([...cached.narrativePosts, ...narrativePosts].map((post) => [`${post.platform}:${post.id}`, post])).values()];
  }
  const narrativeArticles = collectedArticles.length && cached?.narrativeArticles?.length
    ? [...new Map([...cached.narrativeArticles, ...collectedArticles].map((article) => [article.id, article])).values()]
    : collectedArticles.length ? [...new Map(collectedArticles.map((article) => [article.id, article])).values()]
      : cached?.narrativeArticles ?? [];

  const response: SearchResponse = {
    keyword, window, bucket: WINDOWS[window].bucket,
    fetchedAt: jobs.length ? new Date().toISOString() : cached?.fetchedAt ?? new Date().toISOString(), cached: !!cached,
    platforms, narrativePosts, narrativeArticles,
  };
  try { await writeCache(key, window, response); } catch (error) { logError(logger, error, { action: 'cache_write' }); }
  return response;
}

export async function search(keyword: string, window: Window, logger: FastifyBaseLogger, refresh = false): Promise<SearchResponse> {
  const key = cacheKey(keyword, window);
  const flightKey = refresh ? `${key}::refresh` : key;
  const existing = flights.get(flightKey);
  if (existing) return existing;
  const flight = performSearch(keyword, window, logger, refresh).finally(() => flights.delete(flightKey));
  flights.set(flightKey, flight);
  return flight;
}
