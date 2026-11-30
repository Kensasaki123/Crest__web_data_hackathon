import { useMemo, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import type { NarrativeArticle, NarrativePost, Point, PlatformName, PlatformResult, Window } from '../../../backend/src/types/api';

const COLORS: Record<PlatformName, string> = { youtube: '#ff5d8f', google_news: '#45e0cf', instagram: '#a78bfa' };
const NAMES: Record<PlatformName, string> = { youtube: 'YouTube', google_news: 'Google News', instagram: 'Instagram' };
interface Props { platforms: Record<PlatformName, PlatformResult>; posts: NarrativePost[]; articles: NarrativeArticle[]; window: Window }
const width = 900, height = 330, left = 44, right = 16, top = 18, bottom = 38;

function areaPath(points: Point[]) {
  if (!points.length) return '';
  const plotW = width - left - right, plotH = height - top - bottom;
  const coords = points.map((point, i) => [left + (points.length === 1 ? 0 : i / (points.length - 1)) * plotW, top + (1 - point.value / 100) * plotH] as const);
  return `M ${left} ${height - bottom} L ${coords.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L ')} L ${coords.at(-1)?.[0] ?? left} ${height - bottom} Z`;
}
function xLabel(date: string, window: Window) { const d = new Date(date); return window === '24h' ? d.toLocaleTimeString([], { hour: 'numeric' }) : d.toLocaleDateString([], { month: 'short', day: 'numeric' }); }

export default function TrendGraph({ platforms, posts, articles, window }: Props) {
  const reference = platforms.youtube.normalized.length ? platforms.youtube.normalized : platforms.google_news.normalized.length ? platforms.google_news.normalized : platforms.instagram.normalized;
  const chartRef = useRef<SVGSVGElement | null>(null);
  const [hover, setHover] = useState<{ index: number; left: number } | null>(null);
  const labels = useMemo(() => reference.filter((_, i) => i === 0 || i === Math.floor(reference.length / 2) || i === reference.length - 1), [reference]);
  function movePointer(event: MouseEvent<SVGSVGElement>) {
    if (!reference.length || !chartRef.current) return;
    const rect = chartRef.current.getBoundingClientRect();
    const svgX = ((event.clientX - rect.left) / rect.width) * width;
    const fraction = Math.min(1, Math.max(0, (svgX - left) / (width - left - right)));
    const index = Math.round(fraction * (reference.length - 1));
    const pointX = left + (index / Math.max(1, reference.length - 1)) * (width - left - right);
    setHover({ index, left: Math.min(78, Math.max(22, (pointX / width) * 100)) });
  }
  const hoverPoint = hover ? reference[hover.index] : undefined;
  const hoverDate = hoverPoint ? new Date(hoverPoint.t).toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }) : '';
  const hoverReferences = hoverPoint ? (['youtube', 'google_news', 'instagram'] as PlatformName[]).map((platform) => {
    const start = Date.parse(hoverPoint.t);
    const end = start + (window === '24h' ? 3_600_000 : 86_400_000);
    const items = [
      ...posts.filter((post) => post.platform === platform && Date.parse(post.publishedAt) >= start && Date.parse(post.publishedAt) < end)
        .map((post) => ({ id: `${platform}:${post.id}`, title: post.title?.trim() || `${NAMES[platform]} video`, url: post.url, detail: `${post.views.toLocaleString()} views · ${post.likes.toLocaleString()} likes` })),
      ...articles.filter((article) => platform === 'google_news' && Date.parse(article.publishedAt) >= start && Date.parse(article.publishedAt) < end)
        .map((article) => ({ id: article.id, title: article.title, url: article.url, detail: article.source || 'Google News' })),
    ];
    return { platform, items };
  }) : [];
  return <div className="chart-wrap">
    <div className="chart-caption"><span>Relative interest <small>· indexed to each platform peak</small></span><span className="chart-scale">100 <i /> 0</span></div>
    <div className="chart-stage" onMouseLeave={() => setHover(null)}>
    <svg ref={chartRef} className="trend-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Normalized attention trends over time. Hover over a point to inspect its time, platform values, and source references." onMouseMove={movePointer}>
      {[0, 25, 50, 75, 100].map((value) => { const y = top + (1 - value / 100) * (height - top - bottom); return <g key={value}><line x1={left} x2={width - right} y1={y} y2={y} className="grid-line" /><text x={left - 10} y={y + 3} className="axis-label" textAnchor="end">{value}</text></g>; })}
      <defs>{Object.entries(COLORS).map(([name, color]) => <linearGradient id={`fill-${name}`} key={name} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity=".56"/><stop offset="100%" stopColor={color} stopOpacity=".015"/></linearGradient>)}</defs>
      <g className="blend-areas">{(['youtube', 'google_news', 'instagram'] as PlatformName[]).map((name) => {
        const points = platforms[name].normalized;
        return points.length > 0 && <path key={name} d={areaPath(points)} fill={`url(#fill-${name})`} stroke={COLORS[name]} strokeWidth="1.7" strokeOpacity=".92" />;
      })}</g>
      {hover && hoverPoint && <g className="hover-guide" aria-hidden="true">
        <line x1={left + (hover.index / Math.max(1, reference.length - 1)) * (width - left - right)} x2={left + (hover.index / Math.max(1, reference.length - 1)) * (width - left - right)} y1={top} y2={height - bottom} />
        {(['youtube', 'google_news', 'instagram'] as PlatformName[]).map((name) => {
          const point = platforms[name].normalized[hover.index];
          if (!point) return null;
          const x = left + (hover.index / Math.max(1, reference.length - 1)) * (width - left - right);
          const y = top + (1 - point.value / 100) * (height - top - bottom);
          return <circle key={name} cx={x} cy={y} r="4" fill={COLORS[name]} stroke="#10131b" strokeWidth="2" />;
        })}
      </g>}
      {labels.map((point, i) => { const index = reference.indexOf(point); const x = left + (index / Math.max(1, reference.length - 1)) * (width - left - right); return <text key={`${point.t}-${i}`} x={x} y={height - 12} className="axis-label" textAnchor={i === 0 ? 'start' : i === labels.length - 1 ? 'end' : 'middle'}>{xLabel(point.t, window)}</text>; })}
    </svg>
    {hoverPoint && <div className="chart-tooltip" style={{ left: `${hover?.left}%` }}>
      <div className="tooltip-time"><span>ESTIMATED BUCKET</span><strong>{hoverDate}</strong></div>
      {hoverReferences.map(({ platform: name, items }) => {
        const point = platforms[name].normalized[hover!.index];
        return <div className="tooltip-platform" key={name}><div className="tooltip-value"><span><i style={{ background: COLORS[name] }} />{NAMES[name]}</span><strong>{point ? `${point.value.toFixed(1)} index` : 'No data'}</strong></div>{items.length ? <ul className="tooltip-references">{items.map((item) => <li key={item.id}><a href={item.url} target="_blank" rel="noreferrer" title={item.title}>{item.title}</a><small>{item.detail}</small></li>)}</ul> : null}</div>;
      })}
      {!hoverReferences.some((group) => group.items.length) && <p className="tooltip-no-references">No dated source records were returned for this bucket.</p>}
    </div>}
    </div>
    <div className="legend">{(['youtube', 'google_news', 'instagram'] as PlatformName[]).map((name) => {
      const result = platforms[name];
      const status = result.status === 'not_enough_data' ? 'low data' : result.status;
      return <div className="legend-item" key={name}><span className={`legend-dot ${name}`} /> <span>{NAMES[name]}</span><span className={`status status-${result.status}`}>{status}</span></div>;
    })}</div>
  </div>;
}
