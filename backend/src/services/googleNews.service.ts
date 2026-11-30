import axios from 'axios';
import { env } from '../config/env.js';
import { PLATFORM_TIMEOUT_MS, WINDOWS } from '../config/constants.js';
import type { NarrativeArticle, Point, Window } from '../types/api.js';

interface NewsArticle { date?: string; title?: string; source?: string | { name?: string; title?: string }; link?: string; url?: string; rank?: number }

function parseArticleDate(value: unknown): Date | null {
  if (typeof value !== 'string') return null;
  // Scrapingdog's documented example includes a space before the trailing Z.
  const normalized = value.trim().replace(/\s+Z$/i, 'Z');
  const date = new Date(normalized);
  return Number.isFinite(date.getTime()) ? date : null;
}

export async function collectGoogleNews(keyword: string, window: Window): Promise<{ points: Point[]; articles: NarrativeArticle[]; rawResponse: unknown; note?: string }> {
  const filter = WINDOWS[window].newsFilter;
  const { data } = await axios.get('https://api.scrapingdog.com/google_news/v2', {
    params: {
      api_key: env.scrapingdogApiKey,
      query: `${keyword} when:${filter}`,
      country: 'us',
      language: 'en',
    },
    timeout: PLATFORM_TIMEOUT_MS,
  });

  const articles = (data as { news_results?: unknown })?.news_results;
  if (!Array.isArray(articles)) {
    const error = new Error('Google News response did not contain a news_results array');
    Object.assign(error, { rawResponse: data });
    throw error;
  }

  const now = Date.now();
  const cutoff = now - WINDOWS[window].spanHours * 3_600_000;
  let missingDateCount = 0;
  let outsideWindowCount = 0;
  const displayArticles: NarrativeArticle[] = [];
  const datedArticles = (articles as unknown[]).flatMap((entry) => {
    const article = entry && typeof entry === 'object' ? entry as NewsArticle : {};
    const date = parseArticleDate(article.date);
    if (!date) { missingDateCount++; return []; }
    if (date.getTime() < cutoff || date.getTime() > now) { outsideWindowCount++; return []; }
    const url = article.link ?? article.url;
    const source = typeof article.source === 'string' ? article.source : article.source?.name ?? article.source?.title;
    if (url) displayArticles.push({
      id: url,
      platform: 'google_news',
      url,
      title: article.title?.trim() || source || 'Untitled news article',
      ...(source ? { source } : {}),
      publishedAt: date.toISOString(),
      ...(typeof article.rank === 'number' ? { rank: article.rank } : {}),
    });
    return [{ t: date.toISOString(), value: 1 }];
  });
  let note: string | undefined;
  if (articles.length === 0) note = `Google News returned no articles for this query and time window. Try a broader keyword or longer window.`;
  else if (datedArticles.length === 0 && outsideWindowCount === articles.length) note = `Google News returned ${articles.length} article(s), but all were outside the selected time window.`;
  else if (datedArticles.length === 0 && missingDateCount === articles.length) note = `Google News returned ${articles.length} article(s), but none had a usable publication date.`;
  else if (missingDateCount || outsideWindowCount) note = `${missingDateCount} result(s) had no usable publication date and ${outsideWindowCount} fell outside the selected time window; those results were omitted.`;
  return { points: datedArticles, articles: displayArticles, rawResponse: data, ...(note ? { note } : {}) };
}
