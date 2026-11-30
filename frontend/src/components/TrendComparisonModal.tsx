import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import type { NarrativeArticle, NarrativePost, PlatformName, Point, SearchResponse, Window } from '../../../backend/src/types/api';
import { searchKeyword } from '../api/searchClient';

const PLATFORM_NAMES: Record<PlatformName, string> = { youtube: 'YouTube', instagram: 'Instagram', google_news: 'Google News' };
const PLATFORM_ORDER: PlatformName[] = ['youtube', 'instagram', 'google_news'];
const SERIES_COLORS = ['#45e0cf', '#ff6f9e'];
const WIDTH = 820, HEIGHT = 230, LEFT = 42, RIGHT = 12, TOP = 12, BOTTOM = 28;

function summarize(response: SearchResponse) {
  const available = PLATFORM_ORDER.flatMap((platform) => {
    const data = response.platforms[platform];
    const points = data.normalized;
    if (data.status !== 'ok' || !points.length || !points.some((point) => point.value > 0)) return [];
    const recent = points.slice(-3);
    const level = recent.reduce((sum, point) => sum + point.value, 0) / recent.length;
    const velocity = data.metrics?.latestVelocity ?? (points.at(-1)!.value - (points.at(-2)?.value ?? 0));
    const directionScore = Math.min(100, Math.max(0, 50 + velocity * 5));
    return [{ platform, level, velocity, score: level * .65 + directionScore * .35 }];
  });
  return {
    platforms: available,
    score: available.length ? available.reduce((sum, item) => sum + item.score, 0) / available.length : null,
    attention: available.length ? available.reduce((sum, item) => sum + item.level, 0) / available.length : null,
    velocity: available.length ? available.reduce((sum, item) => sum + item.velocity, 0) / available.length : null,
  };
}

function aggregate(response: SearchResponse): Point[] {
  const active = PLATFORM_ORDER.map((platform) => response.platforms[platform]).filter((result) => result.status === 'ok' && result.normalized.length && result.normalized.some((point) => point.value > 0));
  if (!active.length) return [];
  const count = Math.min(...active.map((result) => result.normalized.length));
  return Array.from({ length: count }, (_, index) => ({
    t: active[0].normalized[active[0].normalized.length - count + index].t,
    value: active.reduce((sum, result) => sum + result.normalized[result.normalized.length - count + index].value, 0) / active.length,
  }));
}

function linePath(points: Point[]) {
  if (!points.length) return '';
  const plotWidth = WIDTH - LEFT - RIGHT, plotHeight = HEIGHT - TOP - BOTTOM;
  return points.map((point, index) => {
    const x = LEFT + (points.length === 1 ? 0 : index / (points.length - 1)) * plotWidth;
    const y = TOP + (1 - point.value / 100) * plotHeight;
    return `${index ? 'L' : 'M'} ${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(' ');
}

function format(value: number | null, suffix = '') { return value === null ? 'No data' : `${value.toFixed(1)}${suffix}`; }

function referencesFor(response: SearchResponse, point: Point) {
  const start = Date.parse(point.t);
  const end = start + (response.bucket === 'hour' ? 3_600_000 : 86_400_000);
  return PLATFORM_ORDER.flatMap((platform) => {
    const result = response.platforms[platform];
    if (result.status !== 'ok' || !result.normalized.length) return [];
    const posts: NarrativePost[] = response.narrativePosts.filter((post) => post.platform === platform && Date.parse(post.publishedAt) >= start && Date.parse(post.publishedAt) < end);
    const articles: NarrativeArticle[] = response.narrativeArticles.filter((article) => platform === 'google_news' && Date.parse(article.publishedAt) >= start && Date.parse(article.publishedAt) < end);
    const items = [
      ...posts.map((post) => ({ id: `${platform}:${post.id}`, title: post.title?.trim() || `${PLATFORM_NAMES[platform]} video`, url: post.url, detail: `${post.views.toLocaleString()} views · ${post.likes.toLocaleString()} likes` })),
      ...articles.map((article) => ({ id: article.id, title: article.title, url: article.url, detail: article.source || 'Google News' })),
    ];
    return items.length ? [{ platform, items }] : [];
  });
}

export default function TrendComparisonModal({ primary, window: timeWindow, onClose }: { primary: SearchResponse; window: Window; onClose: () => void }) {
  const [keyword, setKeyword] = useState('');
  const [comparison, setComparison] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  useEffect(() => {
    function handleKey(event: KeyboardEvent) { if (event.key === 'Escape') onClose(); }
    globalThis.window.addEventListener('keydown', handleKey);
    return () => globalThis.window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  async function compare(event: FormEvent) {
    event.preventDefault();
    const clean = keyword.trim().replace(/\s+/g, ' ');
    if (!clean) { setError('Enter another topic to compare.'); return; }
    if (clean.toLowerCase() === primary.keyword.trim().toLowerCase()) { setError('Choose a different keyword from the current report.'); return; }
    setLoading(true); setError(''); setComparison(null);
    try { setComparison(await searchKeyword(clean, timeWindow)); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not load the comparison topic.'); }
    finally { setLoading(false); }
  }

  const primarySummary = useMemo(() => summarize(primary), [primary]);
  const comparisonSummary = useMemo(() => comparison ? summarize(comparison) : null, [comparison]);
  const primarySeries = useMemo(() => aggregate(primary), [primary]);
  const comparisonSeries = useMemo(() => comparison ? aggregate(comparison) : [], [comparison]);
  const hoverPoint = hoverIndex === null ? undefined : primarySeries[hoverIndex] ?? comparisonSeries[hoverIndex];
  const primaryReferences = useMemo(() => hoverPoint ? referencesFor(primary, hoverPoint) : [], [primary, hoverPoint]);
  const comparisonReferences = useMemo(() => hoverPoint && comparison ? referencesFor(comparison, hoverPoint) : [], [comparison, hoverPoint]);
  const hoverReports = comparison
    ? [{ response: primary, groups: primaryReferences, color: SERIES_COLORS[0] }, { response: comparison, groups: comparisonReferences, color: SERIES_COLORS[1] }]
    : [{ response: primary, groups: primaryReferences, color: SERIES_COLORS[0] }];
  const hoverLeft = hoverIndex === null ? 50 : Math.min(76, Math.max(24, ((LEFT + (hoverIndex / Math.max(1, (primarySeries.length || comparisonSeries.length) - 1)) * (WIDTH - LEFT - RIGHT)) / WIDTH) * 100));
  const winner = primarySummary.score === null || comparisonSummary?.score === null || !comparisonSummary
    ? null
    : Math.abs(primarySummary.score - comparisonSummary.score) < 4 ? 'close' : primarySummary.score > comparisonSummary.score ? 'primary' : 'comparison';

  return <div className="compare-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="compare-modal" role="dialog" aria-modal="true" aria-labelledby="compare-title">
      <header className="compare-modal-header"><div><span className="panel-kicker">CONTENT OPPORTUNITY</span><h2 id="compare-title">Compare <em>trends</em></h2><p>Compare the current report with another keyword over the same window.</p></div><button className="compare-close" type="button" onClick={onClose} aria-label="Close comparison">×</button></header>
      <form className="compare-search" onSubmit={compare}><span className="search-glyph">⌕</span><input autoFocus aria-label="Trend to compare" placeholder="Search a second trend…" value={keyword} onChange={(event) => setKeyword(event.target.value)} maxLength={100}/><button className="search-submit" type="submit" disabled={loading}>{loading ? <><i className="spinner"/> Comparing</> : 'Compare'}</button></form>
      {error && <p className="compare-error" role="alert">{error}</p>}
      {loading && <div className="compare-loading"><div className="loading-orbit"><i/><i/><i/></div><span>Gathering the second trend…</span></div>}
      {comparison && comparisonSummary && <>
        <div className="compare-summary">
          <article className="compare-topic primary-topic"><span>REPORT A</span><h3>{primary.keyword}</h3><strong>{format(primarySummary.score)}</strong><small>momentum score / 100</small></article>
          <div className="compare-vs">VS</div>
          <article className="compare-topic second-topic"><span>REPORT B</span><h3>{comparison.keyword}</h3><strong>{format(comparisonSummary.score)}</strong><small>momentum score / 100</small></article>
        </div>
        <div className={`compare-verdict ${winner ?? 'no-data'}`}>
          {winner === 'primary' ? <><strong>{primary.keyword} has the stronger current signal.</strong> It combines recent relative attention with recent direction in {primarySummary.platforms.length} platform(s).</> : winner === 'comparison' ? <><strong>{comparison.keyword} has the stronger current signal.</strong> It combines recent relative attention with recent direction in {comparisonSummary.platforms.length} platform(s).</> : winner === 'close' ? <><strong>These trends are close in the current sample.</strong> Compare their platform coverage and choose the angle that fits your audience.</> : <><strong>Not enough comparable trend data yet.</strong> One or both topics returned too little usable platform data.</>}
        </div>
        <div className="compare-chart-block"><div className="compare-block-heading"><div><span className="panel-kicker">RELATIVE ATTENTION</span><h3>Signal shape across platforms</h3></div><span className="window-label">{timeWindow === '24h' ? '24 hours' : timeWindow === '1w' ? '7 days' : '30 days'}</span></div>
          {primarySeries.length || comparisonSeries.length ? <div className="compare-chart-stage" onMouseLeave={() => setHoverIndex(null)}><svg className="compare-chart" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label="Average normalized signal for both trends over time. Hover a point to see the source posts and articles for that bucket." onMouseMove={(event) => { const rect = event.currentTarget.getBoundingClientRect(); const svgX = ((event.clientX - rect.left) / rect.width) * WIDTH; const fraction = Math.min(1, Math.max(0, (svgX - LEFT) / (WIDTH - LEFT - RIGHT))); setHoverIndex(Math.round(fraction * (Math.max(primarySeries.length, comparisonSeries.length) - 1))); }}>{[0,25,50,75,100].map((value) => { const y = TOP + (1 - value / 100) * (HEIGHT - TOP - BOTTOM); return <g key={value}><line x1={LEFT} x2={WIDTH-RIGHT} y1={y} y2={y} className="grid-line"/><text x={LEFT-8} y={y+3} className="axis-label" textAnchor="end">{value}</text></g>; })}<path d={linePath(primarySeries)} fill="none" stroke={SERIES_COLORS[0]} strokeWidth="2.5" pointerEvents="none"/><path d={linePath(comparisonSeries)} fill="none" stroke={SERIES_COLORS[1]} strokeWidth="2.5" pointerEvents="none"/>{hoverIndex !== null && <g className="compare-hover-guide" pointerEvents="none"><line x1={LEFT + (hoverIndex / Math.max(1, (Math.max(primarySeries.length, comparisonSeries.length) - 1))) * (WIDTH - LEFT - RIGHT)} x2={LEFT + (hoverIndex / Math.max(1, (Math.max(primarySeries.length, comparisonSeries.length) - 1))) * (WIDTH - LEFT - RIGHT)} y1={TOP} y2={HEIGHT-BOTTOM}/>{[[primarySeries, SERIES_COLORS[0]], [comparisonSeries, SERIES_COLORS[1]]].map(([series, color], line) => { const points = series as Point[]; const point = points[hoverIndex]; if (!point) return null; const x = LEFT + (hoverIndex / Math.max(1, points.length - 1)) * (WIDTH - LEFT - RIGHT); const y = TOP + (1 - point.value / 100) * (HEIGHT - TOP - BOTTOM); return <circle key={line} cx={x} cy={y} r="4" fill={color as string} stroke="#10131b" strokeWidth="2"/>; })}</g>}{[0, Math.floor((primarySeries.length - 1) / 2), primarySeries.length - 1].filter((index, position, all) => index >= 0 && all.indexOf(index) === position).map((index) => { const point = primarySeries[index]; const x = LEFT + (primarySeries.length === 1 ? 0 : index / (primarySeries.length - 1)) * (WIDTH - LEFT - RIGHT); const date = new Date(point.t); const label = timeWindow === '24h' ? date.toLocaleTimeString([], { hour: 'numeric' }) : date.toLocaleDateString([], { month: 'short', day: 'numeric' }); return <text key={`${point.t}-${index}`} x={x} y={HEIGHT-6} className="axis-label" textAnchor={index === 0 ? 'start' : index === primarySeries.length - 1 ? 'end' : 'middle'}>{label}</text>; })}</svg>
            {hoverPoint && <div className="compare-reference-tooltip" style={{ left: `${hoverLeft}%` }}><header><strong>{new Date(hoverPoint.t).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}</strong><span>Source references for this bucket</span></header><div className="compare-reference-reports">{hoverReports.map(({ response, groups, color }) => <section key={response.keyword}><h4><i style={{ background: color }}/>{response.keyword}</h4>{groups.length ? groups.map((group) => <div className="compare-reference-group" key={group.platform}><span>{PLATFORM_NAMES[group.platform]}</span><ul>{group.items.map((item) => <li key={item.id}><a href={item.url} target="_blank" rel="noreferrer" title={item.title}>{item.title}</a><small>{item.detail}</small></li>)}</ul></div>) : <p className="compare-reference-empty">No dated source items were returned for this bucket.</p>}</section>)}</div><small className="compare-reference-note">References are grouped by publication/upload time. YouTube and Instagram points are weighted by public engagement; Google News points count dated articles.</small></div>}
          </div> : <div className="compare-no-data">Neither topic has enough platform data to draw a signal line.</div>}
          <div className="compare-line-legend"><span><i style={{ background: SERIES_COLORS[0] }}/>{primary.keyword}</span>{comparisonSeries.length > 0 && <span><i style={{ background: SERIES_COLORS[1] }}/>{comparison.keyword}</span>}<small>Each platform is normalized to its own peak; lines compare trend shape, not audience size.</small></div>
        </div>
        <div className="compare-platforms"><span className="panel-kicker">PLATFORM BREAKDOWN</span>{PLATFORM_ORDER.map((platform) => { const a = primarySummary.platforms.find((item) => item.platform === platform); const b = comparisonSummary.platforms.find((item) => item.platform === platform); if (!a && !b) return null; return <div className="compare-platform-row" key={platform}><span>{PLATFORM_NAMES[platform]}</span><strong>{a ? `${a.score.toFixed(1)} · ${a.velocity >= 1 ? 'rising' : a.velocity <= -1 ? 'fading' : 'steady'}` : 'No data'}</strong><strong>{b ? `${b.score.toFixed(1)} · ${b.velocity >= 1 ? 'rising' : b.velocity <= -1 ? 'fading' : 'steady'}` : 'No data'}</strong></div>; })}</div>
        <p className="compare-footnote">Content planning signal, not a prediction of success. Scores are calculated from normalized recent attention and direction; they do not compare absolute search volume. The second search may use cached results.</p>
      </>}
    </section>
  </div>;
}
