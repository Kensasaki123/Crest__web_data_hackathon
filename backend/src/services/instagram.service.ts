import axios from 'axios';
import { env } from '../config/env.js';
import { MAX_INSTAGRAM_POSTS, MAX_INSTAGRAM_SEARCH_PAGES, PLATFORM_TIMEOUT_MS, WINDOWS } from '../config/constants.js';
import type { NarrativePost, Point, Window } from '../types/api.js';

interface ReelCandidate { id: string; permalink: string; title?: string; snippet?: string; rank?: number; page: number }
interface OrganicResult { link?: string; title?: string; snippet?: string; rank?: number }

function htmlText(value: string): string {
  return value.replace(/<[^>]*>/g, ' ').replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&nbsp;/gi, ' ').replace(/&#(\d+);|&#x([\da-f]+);/gi, (_, decimal: string | undefined, hex: string | undefined) => String.fromCodePoint(Number.parseInt(decimal ?? hex ?? '0', hex ? 16 : 10))).replace(/\s+/g, ' ').trim();
}

function metaContent(html: string, property: string): string | undefined {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of tags) {
    const key = tag.match(/(?:property|name)=["']([^"']+)["']/i)?.[1];
    if (key?.toLowerCase() !== property.toLowerCase()) continue;
    const content = tag.match(/content=["']([^"']*)["']/i)?.[1];
    if (content !== undefined) return content;
  }
  return undefined;
}

function findNumber(html: string, keys: string[]): number | undefined {
  for (const key of keys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = html.match(new RegExp(`(?:"${escaped}"\\s*:\\s*|${escaped}\\s*[=:]\\s*)(\\d+(?:\\.\\d+)?)`, 'i'));
    if (match) return Number(match[1]);
  }
  return undefined;
}

function humanCount(html: string, label: 'likes?' | 'comments?' | 'views?'): number | undefined {
  const match = htmlText(html).match(new RegExp(`([\\d,.]+\\s*[KMB]?)\\s+${label}`, 'i'));
  if (!match) return undefined;
  const token = match[1].replace(/,/g, '').replace(/\s/g, '');
  const amount = Number.parseFloat(token);
  const suffix = token.slice(-1).toUpperCase();
  const multiplier = ({ K: 1e3, M: 1e6, B: 1e9 } as Record<string, number>)[suffix] ?? 1;
  return Number.isFinite(amount) ? amount * multiplier : undefined;
}

function scrapedMetrics(html: string, media: ReelCandidate): { likes: number; comments: number; views: number; timestamp: string | undefined; timestampSource: string | undefined; caption: string | undefined; fromHtml: { likes: boolean; comments: boolean; views: boolean; timestamp: boolean }; blocked: boolean } {
  const timeTag = html.match(/<time\b[^>]*datetime=["']([^"']+)["']/i)?.[1];
  const metaTime = metaContent(html, 'article:published_time') ?? metaContent(html, 'og:updated_time');
  const description = metaContent(html, 'og:description');
  const cleanDescription = description ? htmlText(description) : undefined;
  const descriptionDate = cleanDescription?.match(/\bon\s+([A-Z][a-z]+\s+\d{1,2},\s+\d{4})\b/i)?.[1];
  const embeddedTimestamp = findNumber(html, ['taken_at_timestamp', 'taken_at']);
  const rawTimestamp = timeTag ?? metaTime ?? embeddedTimestamp ?? descriptionDate;
  const parsedTime = typeof rawTimestamp === 'number' ? new Date(rawTimestamp < 1e12 ? rawTimestamp * 1000 : rawTimestamp) : rawTimestamp ? new Date(rawTimestamp) : null;
  const timestamp = parsedTime && Number.isFinite(parsedTime.getTime()) ? parsedTime.toISOString() : undefined;
  const timestampSource = !timestamp ? undefined : timeTag ? 'time_tag' : metaTime ? 'publication_metadata' : embeddedTimestamp ? 'embedded_timestamp' : 'opengraph_description';
  const htmlLikes = findNumber(html, ['like_count', 'likesCount', 'edge_liked_by.count']) ?? humanCount(html, 'likes?');
  const htmlComments = findNumber(html, ['comments_count', 'comment_count', 'commentsCount', 'edge_media_to_comment.count']) ?? humanCount(html, 'comments?');
  const htmlViews = findNumber(html, ['video_view_count', 'view_count', 'play_count', 'video_views']) ?? humanCount(html, 'views?');
  const likes = htmlLikes ?? 0;
  const comments = htmlComments ?? 0;
  const views = htmlViews ?? 0;
  const visibleHtml = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  const visibleText = htmlText(visibleHtml);
  const pageTitle = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '';
  const blocked = /login required|challenge required|please wait|page isn't available|content isn't available/i.test(`${visibleText} ${htmlText(pageTitle)}`);
  return { likes, comments, views, timestamp, timestampSource, caption: cleanDescription ?? media.title ?? media.snippet, fromHtml: { likes: htmlLikes !== undefined, comments: htmlComments !== undefined, views: htmlViews !== undefined, timestamp: !!timestamp }, blocked };
}

function reelFromResult(value: unknown, page: number): ReelCandidate | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as OrganicResult;
  if (typeof item.link !== 'string') return null;
  try {
    const parsed = new URL(item.link);
    if (!/(^|\.)instagram\.com$/i.test(parsed.hostname)) return null;
    const shortcode = parsed.pathname.match(/^\/reel\/([A-Za-z0-9_-]+)\/?$/i)?.[1];
    if (!shortcode) return null;
    return { id: shortcode, permalink: `https://www.instagram.com/reel/${shortcode}/`, title: item.title, snippet: item.snippet, rank: item.rank, page };
  } catch { return null; }
}

async function getScrapingdog(url: string, params: Record<string, string>): Promise<unknown> {
  return (await axios.get(url, { params, timeout: PLATFORM_TIMEOUT_MS })).data;
}

export async function collectInstagram(keyword: string, window: Window, onPostError?: (url: string, error: unknown) => void): Promise<{ points: Point[]; rawResponse: unknown; posts: NarrativePost[]; note?: string }> {
  const query = `site:instagram.com/reel/ "${keyword.trim().replace(/\s+/g, ' ')}"`;
  const raw: Record<string, unknown> = { query, discoveryPages: [], discoveredReels: [], posts: [] };
  try {
    const unique = new Map<string, ReelCandidate>();
    let organicCount = 0;
    for (let page = 0; page < MAX_INSTAGRAM_SEARCH_PAGES && unique.size < MAX_INSTAGRAM_POSTS; page++) {
      const response = await getScrapingdog('https://api.scrapingdog.com/google', {
        api_key: env.scrapingdogApiKey,
        query,
        advance_search: 'false',
        country: 'us',
        language: 'en',
        page: String(page),
      });
      const responseRecord = response && typeof response === 'object' ? response as Record<string, unknown> : {};
      const organic = responseRecord.organic_data ?? responseRecord.organic_results;
      if (!Array.isArray(organic)) {
        const error = new Error('Scrapingdog Google Search response did not contain an organic results array.');
        Object.assign(error, { rawResponse: { ...raw, invalidDiscoveryResponse: response } });
        throw error;
      }
      (raw.discoveryPages as unknown[]).push(response);
      organicCount += organic.length;
      for (const result of organic) {
        const candidate = reelFromResult(result, page);
        if (candidate && !unique.has(candidate.permalink)) unique.set(candidate.permalink, candidate);
        if (unique.size >= MAX_INSTAGRAM_POSTS) break;
      }
      if (organic.length < 10) break;
    }
    const reels = [...unique.values()];
    raw.discoveredReels = reels.map(({ id, permalink, title, snippet, rank, page }) => ({ id, url: permalink, title, snippet, rank, page }));
    if (!reels.length) {
      const note = organicCount ? 'Google Search returned results, but none were indexed Instagram Reel URLs for this keyword.' : 'Google Search found no indexed Instagram Reels for this keyword. Try a broader search term.';
      return { points: [], rawResponse: raw, posts: [], note };
    }

    const posts: { url: string; raw: unknown; error?: string }[] = [];
    const points: Point[] = [];
    const narrativePosts: NarrativePost[] = [];
    let unusable = 0;
    for (const item of reels) {
      const url = item.permalink;
      try {
        const html = await getScrapingdog('https://api.scrapingdog.com/scrape', {
          api_key: env.scrapingdogApiKey, url, dynamic: 'true',
        });
        const htmlResponse = typeof html === 'string' ? html : JSON.stringify(html);
        const metrics = scrapedMetrics(htmlResponse, item);
        const time = metrics.timestamp ? Date.parse(metrics.timestamp) : Number.NaN;
        const inWindow = Number.isFinite(time) && Date.now() - time <= WINDOWS[window].spanHours * 3_600_000 && time <= Date.now();
        const engagement = metrics.likes + metrics.comments + metrics.views;
        const hasMetrics = engagement > 0;
        const usablePage = !metrics.blocked && (metrics.fromHtml.likes || metrics.fromHtml.comments || metrics.fromHtml.views || metrics.fromHtml.timestamp);
        if (metrics.timestamp && hasMetrics && usablePage) narrativePosts.push({
          id: item.id,
          platform: 'instagram',
          url,
          title: metrics.caption,
          publishedAt: metrics.timestamp,
          views: metrics.views,
          likes: metrics.likes,
          comments: metrics.comments,
          observations: 1,
        });
        if (inWindow && hasMetrics && usablePage) points.push({ t: new Date(time).toISOString(), value: Math.log10(1 + engagement) });
        else unusable++;
        posts.push({ url, raw: { html, extracted: { ...metrics, engagement, includedInTrend: inWindow && hasMetrics && usablePage } } });
      } catch (error) {
        unusable++;
        onPostError?.(url, error);
        const upstream = error && typeof error === 'object' ? error as { response?: { status?: number; data?: unknown } } : undefined;
        posts.push({ url, error: error instanceof Error ? error.message : String(error), raw: upstream?.response ? { status: upstream.response.status, body: upstream.response.data } : null });
      }
    }
    raw.posts = posts;
    if (posts.length > 0 && posts.every((post) => post.error)) throw new Error('Scrapingdog could not retrieve any discovered Instagram Reel pages.');
    const note = unusable > 0 ? `${unusable} of ${reels.length} discovered Reels had no usable in-window metrics or could not be scraped.` : undefined;
    return { points, rawResponse: raw, posts: narrativePosts, ...(note ? { note } : {}) };
  } catch (error) {
    const upstream = error && typeof error === 'object' ? error as { response?: { status?: number; data?: unknown } } : undefined;
    const detail = error && typeof error === 'object' ? error as { rawResponse?: unknown } : undefined;
    if (detail?.rawResponse) raw.discoveryErrorResponse = detail.rawResponse;
    raw.error = upstream?.response ? { status: upstream.response.status, body: upstream.response.data } : { message: error instanceof Error ? error.message : String(error) };
    if (error && typeof error === 'object') Object.assign(error, { rawResponse: raw });
    throw error;
  }
}
