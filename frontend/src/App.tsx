import { useState } from 'react';
import type { SearchResponse, Window } from '../../backend/src/types/api';
import SearchForm from './components/SearchForm';
import TrendGraph from './components/TrendGraph';
import MetricsPanel from './components/MetricsPanel';
import NarrativeDashboard from './components/NarrativeDashboard';
import TrendComparisonModal from './components/TrendComparisonModal';
import { searchKeyword } from './api/searchClient';

const WINDOWS: Record<Window, string> = { '24h': 'last 24 hours', '1w': 'last 7 days', '1m': 'last 30 days' };
export default function App() {
  const [keyword, setKeyword] = useState('');
  const [window, setWindow] = useState<Window>('1w');
  const [result, setResult] = useState<SearchResponse | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);

  async function runSearch(refresh = false) {
    const clean = keyword.trim().replace(/\s+/g, ' ');
    if (!clean) { setError('Enter a keyword to see how attention is moving.'); return; }
    setLoading(true); setError('');
    try { setResult(await searchKeyword(clean, window, refresh)); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Something went wrong. Please try again.'); }
    finally { setLoading(false); }
  }

  const activeResults = result ? Object.values(result.platforms).filter((platform) => platform.status !== 'unavailable') : [];
  const failed = activeResults.length > 0 && activeResults.every((platform) => platform.status === 'failed');
  return <main className="app-shell">
    <nav className="topbar"><a className="brand" href="#top" aria-label="Crest home"><span className="brand-symbol"><i/><i/><i/></span><span>crest<span className="brand-period">.</span></span></a><div className="nav-right"><span className="live-indicator"/><span>ATTENTION, IN MOTION</span><div className="avatar">C</div></div></nav>
    <section className="hero" id="top">
      <div className="eyebrow"><span className="eyebrow-line"/> SIGNAL INTELLIGENCE <span className="eyebrow-line"/></div>
      <h1>Catch the <span className="gradient-word">momentum.</span></h1>
      <p className="hero-copy">A clearer read on what the internet can’t stop talking about.<br/>Track a topic across platforms, before it peaks.</p>
      <SearchForm keyword={keyword} setKeyword={setKeyword} window={window} setWindow={setWindow} loading={loading} onSearch={runSearch}/>
      <p className="search-hint">INSTAGRAM SEARCHES AS <span>#{keyword.trim() ? keyword.trim().replace(/^#+/, '').replace(/\s+/g, '_').replace(/[^\p{L}\p{N}_]/gu, '') : 'keyword'}</span></p>
      {error && <p className="error-banner" role="alert">{error}</p>}
      {!result && !loading && <div className="search-hint">TRY A TOPIC <span>AI agents</span><span> matcha</span><span> women's football</span></div>}
    </section>

    {loading && <section className="loading-panel"><div className="loading-orbit"><i/><i/><i/></div><p>Reading the signal<span className="loading-dots">...</span></p><small>Gathering fresh platform data</small></section>}
    {result && !loading && <section className="results-section">
      <div className="result-heading"><div><div className="result-kicker">SIGNAL REPORT <span>/{WINDOWS[result.window].toUpperCase()}</span></div><h2>{result.keyword}</h2></div><div className="result-heading-actions"><button type="button" className="compare-open-button" onClick={() => setCompareOpen(true)}><span>＋</span> Compare trends</button><div className="result-meta"><span className={result.cached ? 'cache-badge cached' : 'cache-badge'}><i/>{result.cached ? 'CACHED' : 'LIVE DATA'}</span><span>UPDATED {new Date(result.fetchedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span></div></div></div>
      {failed && <div className="error-banner all-failed" role="status">All sources failed to load. Check your connection and try again.</div>}
      <div className="panel chart-panel"><div className="panel-header"><div><span className="panel-kicker">ATTENTION OVER TIME</span><h3>Signal <em>over time</em></h3></div><span className="window-label">{WINDOWS[result.window]}</span></div><TrendGraph platforms={result.platforms} posts={result.narrativePosts ?? []} articles={result.narrativeArticles ?? []} window={result.window}/></div>
      <NarrativeDashboard posts={result.narrativePosts ?? []} articles={result.narrativeArticles ?? []} window={result.window} onRefresh={() => void runSearch(true)} refreshing={loading}/>
      <div className="details-heading"><div><span className="panel-kicker">THE READ</span><h3>Momentum <em>by platform</em></h3></div><p>Smoothed change across completed buckets; the current hour or day is still forming.</p></div>
      <MetricsPanel platforms={result.platforms}/>
    </section>}
    {compareOpen && result && <TrendComparisonModal primary={result} window={result.window} onClose={() => setCompareOpen(false)}/>}
    {!result && !loading && <section className="intro-strip"><div><span className="strip-index">01</span><strong>One keyword</strong><span>See your topic across the web.</span></div><div><span className="strip-index">02</span><strong>Three timeframes</strong><span>Zoom out or catch a fresh spike.</span></div><div><span className="strip-index">03</span><strong>Real momentum</strong><span>Know when a signal is rising or fading.</span></div></section>}
    <footer><span>CREST <b>·</b> NARRATIVE VELOCITY TRACKER</span><span>BUILT TO READ THE ROOM.</span></footer>
  </main>;
}
