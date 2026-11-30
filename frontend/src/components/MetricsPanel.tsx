import type { PlatformName, PlatformResult } from '../../../backend/src/types/api';

const PLATFORM: PlatformName[] = ['youtube', 'google_news', 'instagram'];
const TITLE: Record<PlatformName, string> = { youtube: 'YouTube', google_news: 'Google News', instagram: 'Instagram' };
const CLASS: Record<PlatformName, string> = { youtube: 'pink', google_news: 'mint', instagram: 'violet' };
function signed(value: number) { return `${value > 0 ? '+' : ''}${value.toFixed(1)}`; }

export default function MetricsPanel({ platforms }: { platforms: Record<PlatformName, PlatformResult> }) {
  return <section className="metrics-grid" aria-label="Platform momentum details">
    {PLATFORM.map((name) => {
      const item = platforms[name];
      return <article className={`metric-card ${CLASS[name]}`} key={name}>
        <header><span className="metric-mark">↗</span><span>{TITLE[name]}</span><span className="metric-source">MOMENTUM</span></header>
        {item.metrics ? <>
          <div className="trend-label">{item.metrics.label ?? 'Steady'}<span className="label-dot" /></div>
          <div className="metric-stats"><div><span>VELOCITY</span><strong>{signed(item.metrics.latestVelocity)}<small> / bucket</small></strong></div><div><span>ACCELERATION</span><strong>{signed(item.metrics.latestAcceleration)}<small> / bucket²</small></strong></div></div>
        </> : <div className="metric-empty">{item.message ?? item.note ?? (item.status === 'failed' ? 'Source could not be reached.' : 'Not enough recent activity to calculate momentum.')}</div>}
        {item.note && item.status === 'ok' && <p className="source-note">{item.note}</p>}
      </article>;
    })}
  </section>;
}
