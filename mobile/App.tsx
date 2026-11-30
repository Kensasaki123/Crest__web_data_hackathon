import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { ActivityIndicator, Keyboard, Linking, Pressable, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import type { NarrativePost, PlatformName, SearchResponse, Window } from '../backend/src/types/api';
import { SourceReferences } from './src/components/SourceReferences';
import { SignalChart } from './src/components/SignalChart';
import { CompareModal } from './src/components/CompareModal';
import { searchKeyword } from './src/api';
import { formatCount, referencesFor, signed, timeRange } from './src/analytics';
import { platformColor, platformLabel, theme } from './src/theme';

const WINDOWS: { id: Window; label: string }[] = [{ id: '24h', label: '24H' }, { id: '1w', label: '7D' }, { id: '1m', label: '30D' }];
const METRICS = [
  { id: 'views', label: 'Views' }, { id: 'likes', label: 'Likes' },
  { id: 'viewsPerHour', label: 'Avg views/h' }, { id: 'likesPerHour', label: 'Avg likes/h' },
  { id: 'observedViewsPerHour', label: 'Measured views/h' }, { id: 'observedLikesPerHour', label: 'Measured likes/h' },
] as const;
type Metric = typeof METRICS[number]['id'];
const platforms: PlatformName[] = ['youtube', 'google_news', 'instagram'];
const postKey = (post: NarrativePost) => `${post.platform}:${post.id}:${post.publishedAt}`;

function metricValue(post: NarrativePost, metric: Metric) {
  const ageHours = Math.max(1, (Date.now() - Date.parse(post.publishedAt)) / 3_600_000);
  if (metric === 'views') return post.views;
  if (metric === 'likes') return post.likes;
  if (metric === 'viewsPerHour') return post.views / ageHours;
  if (metric === 'likesPerHour') return post.likes / ageHours;
  if (metric === 'observedViewsPerHour') return post.observedVelocity?.viewsPerHour ?? 0;
  return post.observedVelocity?.likesPerHour ?? 0;
}

function Card({ children, style }: { children: ReactNode; style?: object }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export default function App() {
  const [keyword, setKeyword] = useState('');
  const [window, setWindow] = useState<Window>('1w');
  const [result, setResult] = useState<SearchResponse | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [selectedBucket, setSelectedBucket] = useState(0);
  const [metric, setMetric] = useState<Metric>('viewsPerHour');
  const [anchorId, setAnchorId] = useState('');
  const [compareOpen, setCompareOpen] = useState(false);

  const span = result ? timeRange(result.window) : timeRange(window);
  const visiblePosts = useMemo(() => (result?.narrativePosts ?? []).filter((post) => {
    const age = (Date.now() - Date.parse(post.publishedAt)) / 3_600_000;
    return Number.isFinite(age) && age >= 0 && age <= span;
  }).sort((a, b) => Date.parse(a.publishedAt) - Date.parse(b.publishedAt)), [result, span]);
  const visibleArticles = useMemo(() => (result?.narrativeArticles ?? []).filter((article) => {
    const age = (Date.now() - Date.parse(article.publishedAt)) / 3_600_000;
    return Number.isFinite(age) && age >= 0 && age <= span;
  }).sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)), [result, span]);
  const maxPostValue = Math.max(1, ...visiblePosts.map((post) => Math.abs(metricValue(post, metric))));
  const anchor = visiblePosts.find((post) => postKey(post) === anchorId) ?? visiblePosts[Math.floor(visiblePosts.length / 2)];
  const before = anchor ? visiblePosts.filter((post) => Date.parse(post.publishedAt) < Date.parse(anchor.publishedAt)) : [];
  const after = anchor ? visiblePosts.filter((post) => Date.parse(post.publishedAt) >= Date.parse(anchor.publishedAt)) : [];

  async function runSearch(refresh = false, searchTerm = keyword, searchWindow = window) {
    const clean = searchTerm.trim().replace(/\s+/g, ' ');
    Keyboard.dismiss();
    if (!clean) { setError('Enter a keyword to see how attention is moving.'); return null; }
    setLoading(true); setError('');
    try {
      const data = await searchKeyword(clean, searchWindow, refresh);
      const plotted = data.platforms.youtube.normalized.length ? data.platforms.youtube.normalized : data.platforms.google_news.normalized.length ? data.platforms.google_news.normalized : data.platforms.instagram.normalized;
      setResult(data); setKeyword(clean); setWindow(searchWindow); setSelectedBucket(Math.max(0, plotted.length - 1)); setAnchorId('');
      return data;
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Something went wrong. Please try again.';
      setError(message); return null;
    } finally { setLoading(false); }
  }

  const referenceSeries = result ? result.platforms.youtube.normalized.length ? result.platforms.youtube.normalized : result.platforms.google_news.normalized.length ? result.platforms.google_news.normalized : result.platforms.instagram.normalized : [];
  const selectedPoint = referenceSeries[selectedBucket];
  const selectedReferences = result && selectedPoint ? referencesFor(result, selectedPoint) : [];
  const hasAnySource = result && Object.values(result.platforms).some((entry) => entry.status !== 'failed' && entry.status !== 'unavailable');

  function observedAverage(group: NarrativePost[], key: 'viewsPerHour' | 'likesPerHour') {
    const measured = group.filter((post) => post.observedVelocity);
    return { count: measured.length, value: measured.length ? measured.reduce((sum, post) => sum + (post.observedVelocity?.[key] ?? 0), 0) / measured.length : null };
  }

  return <SafeAreaView style={styles.safe}>
    <StatusBar barStyle="light-content" backgroundColor={theme.bg}/>
    <ScrollView contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
      <View style={styles.topbar}><View style={styles.brandMark}><View style={[styles.brandBar, { height: 9, backgroundColor: theme.mint }]}/><View style={[styles.brandBar, { height: 15, backgroundColor: theme.pink }]}/><View style={[styles.brandBar, { height: 12, backgroundColor: theme.violet }]}/></View><Text style={styles.brand}>crest<Text style={{ color: theme.pink }}>.</Text></Text><View style={styles.topStatus}><View style={styles.liveDot}/><Text style={styles.topStatusText}>ATTENTION, IN MOTION</Text></View></View>
      <View style={styles.hero}><Text style={styles.kicker}>SIGNAL INTELLIGENCE</Text><Text style={styles.heroTitle}>Catch the<Text style={styles.heroAccent}> momentum.</Text></Text><Text style={styles.heroCopy}>A clearer read on what the internet can’t stop talking about. Track a topic across platforms, before it peaks.</Text>
        <TextInput value={keyword} onChangeText={setKeyword} onSubmitEditing={() => void runSearch()} returnKeyType="search" maxLength={100} placeholder="Search a trend or keyword…" placeholderTextColor={theme.faint} style={styles.searchInput}/>
        <View style={styles.controls}><View style={styles.windowOptions}>{WINDOWS.map((option) => <Pressable key={option.id} onPress={() => setWindow(option.id)} style={[styles.windowOption, window === option.id && styles.windowActive]}><Text style={[styles.windowText, window === option.id && styles.windowTextActive]}>{option.label}</Text></Pressable>)}</View><Pressable disabled={loading} onPress={() => void runSearch()} style={[styles.searchButton, loading && styles.disabled]}><Text style={styles.searchButtonText}>{loading ? 'SEARCHING…' : 'Read signal  →'}</Text></Pressable></View>
        {!!error && <Text style={styles.error}>{error}</Text>}
        <Text style={styles.igHint}>INSTAGRAM DISCOVERY USES <Text style={{ color: theme.violet }}>#{keyword.trim() ? keyword.trim().replace(/^#+/, '').replace(/\s+/g, '_') : 'keyword'}</Text></Text>
      </View>
      {loading && <Card style={styles.loadingCard}><ActivityIndicator size="small" color={theme.mint}/><Text style={styles.loadingText}>Reading the signal · Gathering platform data</Text></Card>}
      {result && !loading && <>
        <View style={styles.reportHeading}><View><Text style={styles.kicker}>SIGNAL REPORT · {result.window.toUpperCase()}</Text><Text numberOfLines={2} style={styles.reportKeyword}>{result.keyword}</Text></View><View style={styles.reportMeta}><Text style={[styles.badge, result.cached ? styles.cachedBadge : styles.liveBadge]}>{result.cached ? 'CACHED' : 'LIVE DATA'}</Text><Text style={styles.fetched}>UPDATED {new Date(result.fetchedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</Text></View></View>
        {!hasAnySource && <Text style={styles.error}>All sources failed to load. Check the backend connection and try again.</Text>}
        <Card><View style={styles.sectionHeader}><View><Text style={styles.kicker}>ATTENTION OVER TIME</Text><Text style={styles.sectionTitle}>Signal <Text style={styles.lightTitle}>over time</Text></Text></View><Text style={styles.period}>{result.window === '24h' ? '24 HOURS' : result.window === '1w' ? '7 DAYS' : '30 DAYS'}</Text></View>
          <SignalChart series={result.platforms} window={result.window} selected={selectedBucket} onSelect={setSelectedBucket}/>
          {selectedPoint && <View style={styles.referencesBox}><Text style={styles.referenceTitle}>SOURCE REFERENCES · {new Date(selectedPoint.t).toLocaleString([], { month: 'short', day: 'numeric', hour: result.bucket === 'hour' ? 'numeric' : undefined, timeZoneName: result.bucket === 'hour' ? 'short' : undefined })}</Text><SourceReferences groups={selectedReferences}/></View>}
        </Card>
        <View style={styles.sectionTitleRow}><View><Text style={styles.kicker}>THE READ</Text><Text style={styles.sectionTitle}>Momentum <Text style={styles.lightTitle}>by platform</Text></Text></View><Text style={styles.sectionHint}>Completed buckets</Text></View>
        <View style={styles.platformCards}>{platforms.map((platform) => {
          const item = result.platforms[platform];
          const statusLabel = item.status === 'not_enough_data' ? 'LOW DATA' : item.status.toUpperCase().replace('_', ' ');
          return <View key={platform} style={[styles.platformCard, { borderTopColor: platformColor[platform] }]}><View style={styles.platformCardHeader}><Text style={[styles.platformName, { color: platformColor[platform] }]}>{platformLabel[platform]}</Text><Text style={styles.status}>{statusLabel}</Text></View>{item.metrics ? <><Text style={styles.trendLabel}>{item.metrics.label ?? 'Steady'}</Text><View style={styles.statRow}><View><Text style={styles.statLabel}>VELOCITY</Text><Text style={styles.statValue}>{signed(item.metrics.latestVelocity)}<Text style={styles.statUnit}> / bucket</Text></Text></View><View><Text style={styles.statLabel}>ACCELERATION</Text><Text style={styles.statValue}>{signed(item.metrics.latestAcceleration)}<Text style={styles.statUnit}> / bucket²</Text></Text></View></View></> : <Text style={styles.platformNote}>{item.message ?? item.note ?? 'Not enough recent activity to analyze.'}</Text>}{item.note && item.status === 'ok' && <Text style={styles.note}>{item.note}</Text>}</View>;
        })}</View>
        <Card><View style={styles.sectionHeader}><View><Text style={styles.kicker}>POST-LEVEL SIGNAL</Text><Text style={styles.sectionTitle}>Narrative <Text style={styles.lightTitle}>velocity</Text></Text></View><Pressable onPress={() => void runSearch(true)} disabled={loading} style={[styles.observeButton, loading && styles.disabled]}><Text style={styles.observeText}>↻ Observe again</Text></Pressable></View>
          <Text style={styles.explainer}>{metric.startsWith('observed') ? 'Measured between saved snapshots. Search again later to build a rate.' : metric.endsWith('PerHour') ? 'Lifetime average from current public counts divided by post age. Not a live growth rate.' : 'Public counts for discovered videos and Reels.'}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.metricChoices}>{METRICS.map((option) => <Pressable key={option.id} onPress={() => setMetric(option.id)} style={[styles.metricChoice, metric === option.id && styles.metricChoiceActive]}><Text style={[styles.metricChoiceText, metric === option.id && styles.metricChoiceTextActive]}>{option.label}</Text></Pressable>)}</ScrollView>
          {visiblePosts.length ? <>
            <ScrollView horizontal showsHorizontalScrollIndicator nestedScrollEnabled contentContainerStyle={styles.postChart}>{visiblePosts.map((post) => { const value = metricValue(post, metric); return <View key={postKey(post)} style={styles.postBarColumn}><View style={styles.postBarTrack}><View style={[styles.postBar, { height: `${Math.max(value ? 2 : 0, Math.abs(value) / maxPostValue * 100)}%`, backgroundColor: platformColor[post.platform] }]}/></View><Text numberOfLines={1} style={styles.postBarDate}>{new Date(post.publishedAt).toLocaleDateString([], { month: 'numeric', day: 'numeric' })}</Text></View>; })}</ScrollView>
            <View style={styles.postList}>{visiblePosts.map((post) => <Pressable key={postKey(post)} onPress={() => void Linking.openURL(post.url)} style={styles.postItem}><View style={[styles.postDot, { backgroundColor: platformColor[post.platform] }]}/><View style={styles.postMain}><Text numberOfLines={2} style={styles.postTitle}>{post.title?.trim() || `${platformLabel[post.platform]} video`}</Text><Text style={styles.postMeta}>{platformLabel[post.platform]} · {new Date(post.publishedAt).toLocaleDateString()}</Text></View><View style={styles.postCounts}><Text style={styles.postCount}>{formatCount(post.views)} views</Text><Text style={styles.postCount}>{formatCount(post.likes)} likes</Text></View></Pressable>)}</View>
            {anchor && <View style={styles.timingBox}><Text style={styles.kicker}>TIMING COMPARISON</Text><Text style={styles.sectionTitleSmall}>Other posts around a reference video</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.anchorChoices}>{visiblePosts.map((post) => <Pressable key={postKey(post)} onPress={() => setAnchorId(postKey(post))} style={[styles.anchorChip, postKey(post) === postKey(anchor) && styles.anchorChipActive]}><Text numberOfLines={1} style={styles.anchorChipText}>{platformLabel[post.platform]} · {new Date(post.publishedAt).toLocaleDateString()}</Text></Pressable>)}</ScrollView><Text style={styles.anchorNote}>Reference: {anchor.title?.trim() || platformLabel[anchor.platform]} · {new Date(anchor.publishedAt).toLocaleString()}. Timing context only, not causation.</Text><View style={styles.beforeAfterGrid}>{(['viewsPerHour', 'likesPerHour'] as const).map((key) => { const left = observedAverage(before, key), right = observedAverage(after, key); return <View key={key} style={styles.beforeAfterItem}><Text style={styles.statLabel}>{key === 'viewsPerHour' ? 'OBSERVED VIEWS / HOUR' : 'OBSERVED LIKES / HOUR'}</Text><Text style={styles.beforeAfterValue}>{left.value === null ? '—' : signed(left.value)} <Text style={styles.statUnit}>before · {left.count}</Text></Text><Text style={styles.beforeAfterValue}>{right.value === null ? '—' : signed(right.value)} <Text style={styles.statUnit}>at/after · {right.count}</Text></Text></View>; })}</View></View>}
          </> : <Text style={styles.emptyText}>{visibleArticles.length ? `No videos with usable upload times. Showing ${visibleArticles.length} news and blog results below.` : 'No public videos with usable upload times were found in this window.'}</Text>}
          {visibleArticles.length > 0 && <View style={styles.newsSection}><Text style={styles.kicker}>COVERAGE</Text><Text style={styles.sectionTitleSmall}>Google News <Text style={styles.lightTitle}>& blogs</Text> · {visibleArticles.length}</Text>{visibleArticles.map((article) => <Pressable key={article.id} onPress={() => void Linking.openURL(article.url)} style={styles.articleItem}><View style={styles.articleSource}><Text style={styles.articleSourceText}>{article.source || 'Google News'}</Text>{typeof article.rank === 'number' && <Text style={styles.rank}>RESULT #{article.rank}</Text>}</View><View style={styles.postMain}><Text numberOfLines={3} style={styles.postTitle}>{article.title}</Text><Text style={styles.postMeta}>{new Date(article.publishedAt).toLocaleString()} · Open ↗</Text></View></Pressable>)}</View>}
        </Card>
        <Pressable onPress={() => setCompareOpen(true)} style={styles.compareButton}><Text style={styles.compareButtonText}>＋  Compare with another trend</Text></Pressable>
        <Text style={styles.footer}>CREST · NARRATIVE VELOCITY TRACKER</Text>
      </>}
      {!result && !loading && <View style={styles.introCards}><Text style={styles.introText}>One keyword. Three platforms. A clearer read on what is moving.</Text><Text style={styles.introSmall}>Try AI agents, matcha, or women's football.</Text></View>}
    </ScrollView>
    {result && <CompareModal visible={compareOpen} primary={result} window={result.window} onClose={() => setCompareOpen(false)}/>}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.bg }, screen: { paddingHorizontal: 17, paddingBottom: 48 },
  topbar: { height: 48, flexDirection: 'row', alignItems: 'center', gap: 7, borderBottomWidth: 1, borderBottomColor: theme.border }, brandMark: { height: 18, flexDirection: 'row', alignItems: 'flex-end', gap: 2 }, brandBar: { width: 3, borderRadius: 2 }, brand: { color: theme.text, fontSize: 19, fontWeight: '700', letterSpacing: -0.8 }, topStatus: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 6 }, liveDot: { width: 6, height: 6, borderRadius: 4, backgroundColor: theme.mint }, topStatusText: { color: theme.muted, fontSize: 8, letterSpacing: 0.9 },
  hero: { paddingTop: 26, paddingBottom: 18 }, kicker: { color: theme.violet, fontSize: 8, letterSpacing: 1.5, fontWeight: '700' }, heroTitle: { color: theme.text, fontSize: 30, fontWeight: '700', letterSpacing: -1.3, marginTop: 9 }, heroAccent: { color: theme.mint, fontWeight: '400' }, heroCopy: { color: theme.muted, fontSize: 12, lineHeight: 18, marginTop: 8, marginBottom: 18 }, searchInput: { height: 48, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(167,139,250,0.25)', backgroundColor: theme.panel, paddingHorizontal: 13, color: theme.text, fontSize: 13 }, controls: { flexDirection: 'row', gap: 8, marginTop: 9 }, windowOptions: { flexDirection: 'row', borderWidth: 1, borderColor: theme.border, borderRadius: 9, backgroundColor: theme.panel, padding: 3 }, windowOption: { minWidth: 43, alignItems: 'center', justifyContent: 'center', borderRadius: 6, paddingHorizontal: 8 }, windowActive: { backgroundColor: 'rgba(167,139,250,0.18)' }, windowText: { color: theme.muted, fontSize: 9, fontWeight: '700' }, windowTextActive: { color: '#d4caff' }, searchButton: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 9, backgroundColor: '#6d60a9', paddingHorizontal: 8 }, searchButtonText: { color: 'white', fontSize: 11, fontWeight: '700' }, disabled: { opacity: 0.55 }, error: { marginTop: 8, color: theme.danger, fontSize: 11 }, igHint: { marginTop: 10, color: theme.faint, fontSize: 8, letterSpacing: 0.8 },
  loadingCard: { minHeight: 100, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10 }, loadingText: { color: theme.muted, fontSize: 11 }, reportHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginVertical: 14 }, reportKeyword: { color: theme.text, fontSize: 18, fontWeight: '700', maxWidth: 200, marginTop: 4 }, reportMeta: { alignItems: 'flex-end', gap: 4 }, badge: { overflow: 'hidden', borderRadius: 10, paddingVertical: 4, paddingHorizontal: 7, fontSize: 8, fontWeight: '700' }, cachedBadge: { color: theme.amber, backgroundColor: 'rgba(242,192,120,.12)' }, liveBadge: { color: theme.mint, backgroundColor: 'rgba(69,224,207,.11)' }, fetched: { color: theme.faint, fontSize: 7 },
  card: { borderWidth: 1, borderColor: theme.border, backgroundColor: 'rgba(17,22,32,0.94)', borderRadius: 13, padding: 14, marginBottom: 13 }, sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 12 }, sectionTitle: { color: theme.text, fontSize: 16, fontWeight: '600', marginTop: 4 }, lightTitle: { color: theme.muted, fontWeight: '400' }, period: { color: theme.faint, fontSize: 8, letterSpacing: 1 }, referencesBox: { marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.border }, referenceTitle: { color: theme.text, fontSize: 10, fontWeight: '700' },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 3, marginBottom: 9 }, sectionHint: { color: theme.faint, fontSize: 8 }, platformCards: { gap: 9, marginBottom: 13 }, platformCard: { borderWidth: 1, borderColor: theme.border, borderTopWidth: 2, backgroundColor: theme.panel, borderRadius: 11, padding: 12 }, platformCardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, platformName: { fontSize: 10, fontWeight: '700' }, status: { color: theme.faint, fontSize: 7, letterSpacing: 0.7 }, trendLabel: { color: theme.text, fontSize: 19, fontWeight: '600', marginTop: 9 }, statRow: { flexDirection: 'row', gap: 30, marginTop: 11 }, statLabel: { color: theme.faint, fontSize: 7, letterSpacing: 0.8 }, statValue: { color: theme.text, fontSize: 13, fontWeight: '600', marginTop: 4 }, statUnit: { color: theme.muted, fontSize: 8, fontWeight: '400' }, platformNote: { color: theme.muted, fontSize: 10, lineHeight: 15, marginTop: 10 }, note: { color: theme.faint, fontSize: 8, lineHeight: 12, marginTop: 7 },
  observeButton: { borderWidth: 1, borderColor: 'rgba(167,139,250,.28)', backgroundColor: 'rgba(167,139,250,.08)', borderRadius: 7, paddingHorizontal: 8, paddingVertical: 7 }, observeText: { color: '#c5b8ff', fontSize: 8, fontWeight: '600' }, explainer: { color: theme.muted, fontSize: 9, lineHeight: 14, marginBottom: 9 }, metricChoices: { gap: 6, paddingBottom: 6 }, metricChoice: { borderWidth: 1, borderColor: theme.border, borderRadius: 14, paddingVertical: 6, paddingHorizontal: 9 }, metricChoiceActive: { borderColor: 'rgba(167,139,250,.5)', backgroundColor: 'rgba(167,139,250,.14)' }, metricChoiceText: { color: theme.muted, fontSize: 8 }, metricChoiceTextActive: { color: '#d4caff' }, postChart: { height: 100, alignItems: 'flex-end', paddingVertical: 5, marginTop: 7 }, postBarColumn: { width: 24, height: 86, alignItems: 'center', justifyContent: 'flex-end' }, postBarTrack: { flex: 1, width: 17, justifyContent: 'flex-end', alignItems: 'center' }, postBar: { width: 9, minHeight: 1, borderTopLeftRadius: 3, borderTopRightRadius: 3 }, postBarDate: { height: 11, color: theme.faint, fontSize: 7, marginTop: 4 },
  postList: { marginTop: 7 }, postItem: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,.05)' }, postDot: { width: 7, height: 7, borderRadius: 4 }, postMain: { flex: 1, minWidth: 0, gap: 3 }, postTitle: { color: theme.text, fontSize: 10, lineHeight: 15 }, postMeta: { color: theme.faint, fontSize: 8 }, postCounts: { alignItems: 'flex-end', gap: 3 }, postCount: { color: theme.muted, fontSize: 8 }, timingBox: { paddingTop: 13, marginTop: 12, borderTopWidth: 1, borderTopColor: theme.border }, sectionTitleSmall: { color: theme.text, fontSize: 12, fontWeight: '600', marginTop: 5 }, anchorChoices: { gap: 6, paddingVertical: 8 }, anchorChip: { maxWidth: 155, borderWidth: 1, borderColor: theme.border, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 6 }, anchorChipActive: { borderColor: 'rgba(167,139,250,.5)', backgroundColor: 'rgba(167,139,250,.13)' }, anchorChipText: { color: theme.muted, fontSize: 8 }, anchorNote: { color: theme.faint, fontSize: 8, lineHeight: 13 }, beforeAfterGrid: { flexDirection: 'row', gap: 8, marginTop: 9 }, beforeAfterItem: { flex: 1, backgroundColor: theme.panelAlt, borderRadius: 8, padding: 9, gap: 6 }, beforeAfterValue: { color: theme.text, fontSize: 10, fontWeight: '600' }, emptyText: { color: theme.muted, fontSize: 10, lineHeight: 15, paddingVertical: 12 }, newsSection: { paddingTop: 13, marginTop: 12, borderTopWidth: 1, borderTopColor: theme.border }, articleItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,.05)', paddingVertical: 10 }, articleSource: { width: 75, gap: 4 }, articleSourceText: { color: theme.muted, fontSize: 8 }, rank: { color: theme.faint, fontSize: 7 },
  compareButton: { borderWidth: 1, borderColor: 'rgba(167,139,250,.28)', borderRadius: 10, backgroundColor: 'rgba(167,139,250,.08)', alignItems: 'center', paddingVertical: 13, marginBottom: 15 }, compareButtonText: { color: '#d1c6ff', fontSize: 11, fontWeight: '700' }, footer: { textAlign: 'center', color: theme.faint, fontSize: 8, letterSpacing: 1, paddingVertical: 10 }, introCards: { borderWidth: 1, borderColor: theme.border, backgroundColor: theme.panel, borderRadius: 13, padding: 16, marginTop: 12, gap: 7 }, introText: { color: theme.text, fontSize: 13, fontWeight: '600' }, introSmall: { color: theme.muted, fontSize: 10 },
});
