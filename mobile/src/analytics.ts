import type { NarrativeArticle, NarrativePost, PlatformName, Point, SearchResponse } from '../../backend/src/types/api';
import { platformLabel } from './theme';

export interface SourceItem { id: string; title: string; url: string; detail: string }
export interface SourceGroup { platform: PlatformName; items: SourceItem[] }

export function timeRange(window: SearchResponse['window']) {
  return window === '24h' ? 24 : window === '1w' ? 168 : 720;
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat(undefined, { notation: value >= 10000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(Math.max(0, value));
}

export function signed(value: number, suffix = ''): string {
  return `${value > 0 ? '+' : value < 0 ? '−' : ''}${formatCount(Math.abs(value))}${suffix}`;
}

export function referencesFor(response: SearchResponse, point: Point): SourceGroup[] {
  const start = Date.parse(point.t);
  const end = start + (response.bucket === 'hour' ? 3_600_000 : 86_400_000);
  const posts: NarrativePost[] = response.narrativePosts ?? [];
  const articles: NarrativeArticle[] = response.narrativeArticles ?? [];
  return (['youtube', 'google_news', 'instagram'] as PlatformName[]).map((platform) => {
    const items: SourceItem[] = [
      ...posts.filter((post) => post.platform === platform && Date.parse(post.publishedAt) >= start && Date.parse(post.publishedAt) < end)
        .map((post) => ({ id: `${platform}:${post.id}`, title: post.title?.trim() || `${platformLabel[platform]} video`, url: post.url, detail: `${formatCount(post.views)} views · ${formatCount(post.likes)} likes` })),
      ...articles.filter((article) => platform === 'google_news' && Date.parse(article.publishedAt) >= start && Date.parse(article.publishedAt) < end)
        .map((article) => ({ id: article.id, title: article.title, url: article.url, detail: article.source || 'Google News' })),
    ];
    return { platform, items };
  }).filter((group) => group.items.length > 0);
}

export function aggregate(response: SearchResponse): Point[] {
  const active = (['youtube', 'google_news', 'instagram'] as PlatformName[])
    .map((platform) => response.platforms[platform])
    .filter((result) => result.status === 'ok' && result.normalized.length && result.normalized.some((point) => point.value > 0));
  if (!active.length) return [];
  const count = Math.min(...active.map((result) => result.normalized.length));
  return Array.from({ length: count }, (_, index) => ({
    t: active[0].normalized[active[0].normalized.length - count + index].t,
    value: active.reduce((sum, result) => sum + result.normalized[result.normalized.length - count + index].value, 0) / active.length,
  }));
}

export function summarize(response: SearchResponse) {
  const platforms = (['youtube', 'google_news', 'instagram'] as PlatformName[]).flatMap((platform) => {
    const result = response.platforms[platform];
    const points = result.normalized;
    if (result.status !== 'ok' || !points.length || !points.some((point) => point.value > 0)) return [];
    const recent = points.slice(-3);
    const level = recent.reduce((sum, point) => sum + point.value, 0) / recent.length;
    const velocity = result.metrics?.latestVelocity ?? (points.at(-1)!.value - (points.at(-2)?.value ?? 0));
    const direction = Math.min(100, Math.max(0, 50 + velocity * 5));
    return [{ platform, level, velocity, score: level * 0.65 + direction * 0.35 }];
  });
  return {
    platforms,
    score: platforms.length ? platforms.reduce((sum, item) => sum + item.score, 0) / platforms.length : null,
  };
}
