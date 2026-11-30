import { useMemo, useState } from 'react';
import type { NarrativeArticle, NarrativePost, Window } from '../../../backend/src/types/api';

type Metric = 'views' | 'likes' | 'viewsPerHour' | 'likesPerHour' | 'observedViewsPerHour' | 'observedLikesPerHour';
const METRICS: { id: Metric; label: string }[] = [
  { id: 'views', label: 'Views' }, { id: 'likes', label: 'Likes' },
  { id: 'viewsPerHour', label: 'Avg views / hour' }, { id: 'likesPerHour', label: 'Avg likes / hour' },
  { id: 'observedViewsPerHour', label: 'Observed views / hour' }, { id: 'observedLikesPerHour', label: 'Observed likes / hour' },
];
const platformName = (platform: NarrativePost['platform']) => platform === 'youtube' ? 'YouTube' : 'Instagram';
const postKey = (post: NarrativePost) => `${post.platform}:${post.id}:${post.publishedAt}`;
const count = (value: number) => new Intl.NumberFormat(undefined, { notation: value >= 10000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(Math.max(0, value));
const signedCount = (value: number) => `${value < 0 ? '−' : value > 0 ? '+' : ''}${count(Math.abs(value))}`;

function metricValue(post: NarrativePost, metric: Metric) {
  const ageHours = Math.max(1, (Date.now() - Date.parse(post.publishedAt)) / 3_600_000);
  if (metric === 'views') return post.views;
  if (metric === 'likes') return post.likes;
  if (metric === 'viewsPerHour') return post.views / ageHours;
  if (metric === 'likesPerHour') return post.likes / ageHours;
  if (metric === 'observedViewsPerHour') return post.observedVelocity?.viewsPerHour ?? 0;
  return post.observedVelocity?.likesPerHour ?? 0;
}

export default function NarrativeDashboard({ posts, articles, window, onRefresh, refreshing }: { posts: NarrativePost[]; articles: NarrativeArticle[]; window: Window; onRefresh: () => void; refreshing: boolean }) {
  const [metric, setMetric] = useState<Metric>('viewsPerHour');
  const [anchorId, setAnchorId] = useState('');
  const span = window === '24h' ? 24 : window === '1w' ? 168 : 720;
  const visible = useMemo(() => posts.filter((post) => {
    const age = (Date.now() - Date.parse(post.publishedAt)) / 3_600_000;
    return Number.isFinite(age) && age >= 0 && age <= span;
  }).sort((a, b) => Date.parse(a.publishedAt) - Date.parse(b.publishedAt)), [posts, span]);
  const visibleArticles = useMemo(() => articles.filter((article) => {
    const age = (Date.now() - Date.parse(article.publishedAt)) / 3_600_000;
    return Number.isFinite(age) && age >= 0 && age <= span;
  }).sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)), [articles, span]);
  const max = Math.max(1, ...visible.map((post) => Math.abs(metricValue(post, metric))));
  const anchor = visible.find((post) => postKey(post) === anchorId) ?? visible[Math.floor(visible.length / 2)];
  const before = anchor ? visible.filter((post) => postKey(post) !== postKey(anchor) && Date.parse(post.publishedAt) < Date.parse(anchor.publishedAt)) : [];
  const after = anchor ? visible.filter((post) => postKey(post) !== postKey(anchor) && Date.parse(post.publishedAt) >= Date.parse(anchor.publishedAt)) : [];
  const observedPace = (group: NarrativePost[], key: 'viewsPerHour' | 'likesPerHour') => {
    const measured = group.filter((post) => post.observedVelocity);
    return { value: measured.length ? measured.reduce((sum, post) => sum + (post.observedVelocity?.[key] ?? 0), 0) / measured.length : null, count: measured.length };
  };
  const label = METRICS.find((item) => item.id === metric)?.label ?? 'Metric';
  const lifetimeMetric = metric === 'viewsPerHour' || metric === 'likesPerHour';
  const measuredMetric = metric === 'observedViewsPerHour' || metric === 'observedLikesPerHour';

  return <section className="narrative-panel panel">
    <div className="narrative-heading">
      <div><span className="panel-kicker">POST-LEVEL SIGNAL</span><h3>Narrative <em>velocity</em></h3></div>
      <div className="narrative-controls"><label className="metric-select">CHART METRIC<select value={metric} onChange={(event) => setMetric(event.target.value as Metric)}>{METRICS.map((option) => <option value={option.id} key={option.id}>{option.label}</option>)}</select></label><button type="button" className="observe-button" title="Fetch fresh platform data and record another observation" disabled={refreshing} onClick={onRefresh}>{refreshing ? 'Collecting…' : '↻ Observe again'}</button></div>
    </div>
    <p className="narrative-explainer">{lifetimeMetric ? 'Lifetime averages: current public counts divided by post age. They are not a live growth rate.' : measuredMetric ? 'Measured between saved observations from separate live searches. Search again later to build a rate.' : 'Public counts for the discovered posts, arranged by upload time.'}</p>
    {visible.length ? <>
      <div className={`post-chart ${measuredMetric ? 'diverging' : ''}`} role="img" aria-label={`${label} for discovered posts arranged by upload time`}>
        <div className="post-chart-grid"><span>{measuredMetric ? signedCount(max) : count(max)}</span><span>{measuredMetric ? '0' : count(max * .5)}</span><span>{measuredMetric ? signedCount(-max) : '0'}</span></div>
        {visible.map((post) => {
          const value = metricValue(post, metric);
          const pct = value !== 0 ? Math.max(2, Math.abs(value) / max * 46) : 0;
          return <a className={`post-bar ${post.platform}`} key={`${post.platform}-${post.id}`} href={post.url} target="_blank" rel="noreferrer" title={`${platformName(post.platform)} · ${new Date(post.publishedAt).toLocaleString()} · ${label}: ${measuredMetric ? signedCount(value) : count(value)}${measuredMetric && !post.observedVelocity ? ' · need another live observation' : ''}`} style={{ height: `${pct}%`, alignSelf: measuredMetric ? (value < 0 ? 'flex-start' : 'flex-end') : 'flex-end', transform: measuredMetric ? (value < 0 ? 'translateY(50%)' : 'translateY(-50%)') : undefined }} aria-label={`${platformName(post.platform)}, ${label} ${measuredMetric ? signedCount(value) : count(value)}, uploaded ${new Date(post.publishedAt).toLocaleString()}`} />;
        })}
      </div>
      <div className="post-chart-axis"><span>{new Date(visible[0].publishedAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}</span><span>Upload time →</span><span>{new Date(visible.at(-1)!.publishedAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}</span></div>
      <div className="narrative-legend"><span><i className="youtube"/> YouTube</span><span><i className="instagram"/> Instagram</span><span>{visible.length} posts</span><span>{visible.filter((post) => post.observedVelocity).length} with measured velocity</span></div>
      <div className="before-after">
        <div className="before-after-heading"><div><span className="panel-kicker">TIMING COMPARISON</span><h4>Other posts around a Reel</h4></div>
          <label className="metric-select">REFERENCE VIDEO<select value={anchor ? postKey(anchor) : ''} onChange={(event) => setAnchorId(event.target.value)}>{visible.map((post) => <option value={postKey(post)} key={postKey(post)}>{platformName(post.platform)} · {new Date(post.publishedAt).toLocaleString()}</option>)}</select></label>
        </div>
        {anchor ? <><p className="narrative-explainer">Measured public count changes for other videos uploaded before and after {platformName(anchor.platform)}’s video at {new Date(anchor.publishedAt).toLocaleString()}. Requires repeat observations; timing comparison only, not causation.</p>
          <div className="comparison-grid">{(['viewsPerHour', 'likesPerHour'] as const).map((key) => { const left = observedPace(before, key), right = observedPace(after, key); return <div className="comparison-metric" key={key}><span>{key === 'viewsPerHour' ? 'OBSERVED VIEWS / HOUR' : 'OBSERVED LIKES / HOUR'}</span><div><strong>{left.value === null ? '—' : signedCount(left.value)}</strong><small>before · {left.count} measured</small><i>→</i><strong>{right.value === null ? '—' : signedCount(right.value)}</strong><small>at/after · {right.count} measured</small></div></div>; })}</div>
          {!before.some((post) => post.observedVelocity) || !after.some((post) => post.observedVelocity) ? <p className="comparison-hint">Some groups have no repeated snapshots yet. Use “Observe again” later to collect public count changes.</p> : null}
        </> : null}
      </div>
      <div className="post-list">{visible.map((post) => <article className="post-row" key={`row-${post.platform}-${post.id}`}><div className={`post-platform-dot ${post.platform}`}/><div className="post-details"><a href={post.url} target="_blank" rel="noreferrer">{post.title?.trim() || `${platformName(post.platform)} video`}</a><small>{platformName(post.platform)} · uploaded {new Date(post.publishedAt).toLocaleString()}</small></div><div className="post-counts"><span>{count(post.views)} views</span><span>{count(post.likes)} likes</span></div><div className="post-rate"><strong>{post.observedVelocity ? `${signedCount(post.observedVelocity.viewsPerHour)} views/h` : `${count(post.views / Math.max(1, (Date.now() - Date.parse(post.publishedAt)) / 3_600_000))} avg views/h`}</strong><small>{post.observedVelocity ? `measured · ${post.observations} snapshots` : 'lifetime average'}</small></div></article>)}</div>
    </> : <div className="narrative-empty">{visibleArticles.length ? `No public videos with usable upload times were found in this window. Showing ${visibleArticles.length} Google News and blog results below.` : 'No public videos with usable upload times were found in this window. Google News also returned no dated articles for this period.'}</div>}
    {visibleArticles.length ? <div className="news-feed">
      <div className="news-feed-heading"><div><span className="panel-kicker">COVERAGE</span><h4>Google News <em>&amp; blogs</em></h4></div><span>{visibleArticles.length} dated results</span></div>
      {visibleArticles.map((article) => <article className="news-row" key={article.id}><div className="news-source">{article.source || 'Google News'}{typeof article.rank === 'number' ? <small>result #{article.rank}</small> : null}</div><div className="post-details"><a href={article.url} target="_blank" rel="noreferrer">{article.title}</a><small>Published {new Date(article.publishedAt).toLocaleString()}</small></div><a className="news-open" href={article.url} target="_blank" rel="noreferrer" aria-label={`Open ${article.title}`}>↗</a></article>)}
    </div> : null}
  </section>;
}
