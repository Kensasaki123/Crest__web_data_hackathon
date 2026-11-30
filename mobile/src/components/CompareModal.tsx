import { useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { PlatformName, SearchResponse, Window } from '../../../backend/src/types/api';
import { aggregate, referencesFor, summarize } from '../analytics';
import { searchKeyword } from '../api';
import { SourceReferences } from './SourceReferences';
import { platformColor, platformLabel, theme } from '../theme';

const platformOrder: PlatformName[] = ['youtube', 'google_news', 'instagram'];

export function CompareModal({ visible, primary, window, onClose }: { visible: boolean; primary: SearchResponse; window: Window; onClose: () => void }) {
  const [keyword, setKeyword] = useState('');
  const [comparison, setComparison] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(0);
  const primarySummary = useMemo(() => summarize(primary), [primary]);
  const secondSummary = useMemo(() => comparison ? summarize(comparison) : null, [comparison]);
  const firstSeries = useMemo(() => aggregate(primary), [primary]);
  const secondSeries = useMemo(() => comparison ? aggregate(comparison) : [], [comparison]);
  const count = Math.min(firstSeries.length || secondSeries.length, secondSeries.length || firstSeries.length);
  const firstRefs = firstSeries[selected] ? referencesFor(primary, firstSeries[selected]) : [];
  const secondRefs = comparison && secondSeries[selected] ? referencesFor(comparison, secondSeries[selected]) : [];
  const available = count > 0;
  const winner = primarySummary.score === null || secondSummary?.score === null || !secondSummary
    ? 'insufficient'
    : Math.abs(primarySummary.score - secondSummary.score) < 4 ? 'close'
      : primarySummary.score > secondSummary.score ? 'primary' : 'comparison';

  async function compare() {
    const clean = keyword.trim().replace(/\s+/g, ' ');
    if (!clean) { setError('Enter a second keyword.'); return; }
    if (clean.toLowerCase() === primary.keyword.trim().toLowerCase()) { setError('Choose a different keyword from the current report.'); return; }
    setLoading(true); setError(''); setComparison(null); setSelected(0);
    try { setComparison(await searchKeyword(clean, window)); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not load the comparison topic.'); }
    finally { setLoading(false); }
  }

  return <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}><View><Text style={styles.kicker}>CONTENT OPPORTUNITY</Text><Text style={styles.title}>Compare <Text style={styles.titleAccent}>trends</Text></Text><Text style={styles.subtitle}>Compare two topics in the same time window.</Text></View><Pressable onPress={onClose} style={styles.close}><Text style={styles.closeText}>×</Text></Pressable></View>
        <View style={styles.searchRow}><TextInput style={styles.input} value={keyword} onChangeText={setKeyword} placeholder="Search another trend…" placeholderTextColor={theme.faint} returnKeyType="search" onSubmitEditing={() => void compare()} maxLength={100}/><Pressable disabled={loading} onPress={() => void compare()} style={[styles.action, loading && styles.disabled]}><Text style={styles.actionText}>{loading ? '…' : 'Compare'}</Text></Pressable></View>
        {!!error && <Text style={styles.error}>{error}</Text>}
        {loading && <View style={styles.loading}><ActivityIndicator color={theme.violet}/><Text style={styles.subtitle}>Gathering the second trend…</Text></View>}
        {comparison && secondSummary && <>
          <View style={styles.scoreRow}><ScoreCard label="REPORT A" keyword={primary.keyword} score={primarySummary.score}/><Text style={styles.vs}>VS</Text><ScoreCard label="REPORT B" keyword={comparison.keyword} score={secondSummary.score} second/></View>
          <View style={[styles.verdict, winner === 'comparison' && styles.verdictPink]}><Text style={styles.verdictTitle}>{winner === 'primary' ? `${primary.keyword} has the stronger current signal.` : winner === 'comparison' ? `${comparison.keyword} has the stronger current signal.` : winner === 'close' ? 'These trends are close in the current sample.' : 'Not enough comparable trend data yet.'}</Text><Text style={styles.verdictCopy}>Scores combine recent relative attention with recent direction. They are a planning signal, not a success prediction.</Text></View>
          <View style={styles.card}><Text style={styles.kicker}>RELATIVE ATTENTION</Text><Text style={styles.sectionTitle}>Signal shape across platforms</Text><Text style={styles.smallHint}>Tap a date to inspect the source records for both topics.</Text>
            {available ? <ScrollView horizontal showsHorizontalScrollIndicator nestedScrollEnabled contentContainerStyle={styles.compareChart}>{Array.from({ length: count }, (_, index) => {
              const a = firstSeries.length ? firstSeries[firstSeries.length - count + index] : undefined;
              const b = secondSeries.length ? secondSeries[secondSeries.length - count + index] : undefined;
              const active = selected === index;
              return <Pressable key={`${a?.t ?? b?.t}-${index}`} onPress={() => setSelected(index)} style={[styles.compareBucket, active && styles.compareBucketActive]}><View style={styles.compareBars}>{a && <View style={[styles.compareBar, { height: Math.max(2, a.value * 0.78), backgroundColor: theme.mint }]}/>}{b && <View style={[styles.compareBar, { height: Math.max(2, b.value * 0.78), backgroundColor: theme.pink }]}/>}</View>{index % Math.max(1, Math.ceil(count / 6)) === 0 || index === count - 1 ? <Text style={styles.chartDate}>{new Date((a ?? b)!.t).toLocaleDateString([], { month: 'numeric', day: 'numeric' })}</Text> : <Text style={styles.chartDate}> </Text>}</Pressable>;
            })}</ScrollView> : <Text style={styles.empty}>Neither topic has enough platform data for a comparison chart.</Text>}
            <View style={styles.legend}><Legend color={theme.mint} label={primary.keyword}/>{secondSeries.length > 0 && <Legend color={theme.pink} label={comparison.keyword}/>}</View>
            {available && <><Text style={styles.referenceHeading}>References · {new Date((firstSeries[selected] ?? secondSeries[selected]).t).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}</Text><View style={styles.sourceColumns}><View style={styles.sourceColumn}><Text numberOfLines={1} style={styles.sourceKeyword}>{primary.keyword}</Text><SourceReferences groups={firstRefs}/></View><View style={styles.sourceColumn}><Text numberOfLines={1} style={[styles.sourceKeyword, { color: theme.pink }]}>{comparison.keyword}</Text><SourceReferences groups={secondRefs}/></View></View></>}
          </View>
          <View style={styles.card}><Text style={styles.kicker}>PLATFORM BREAKDOWN</Text>{platformOrder.map((platform) => { const a = primarySummary.platforms.find((item) => item.platform === platform); const b = secondSummary.platforms.find((item) => item.platform === platform); if (!a && !b) return null; return <View key={platform} style={styles.platformRow}><Text style={styles.platformName}>{platformLabel[platform]}</Text><Text style={[styles.platformScore, { color: platformColor[platform] }]}>{a ? `${a.score.toFixed(1)} · ${a.velocity >= 1 ? 'rising' : a.velocity <= -1 ? 'fading' : 'steady'}` : 'No data'}</Text><Text style={[styles.platformScore, { color: theme.pink }]}>{b ? `${b.score.toFixed(1)} · ${b.velocity >= 1 ? 'rising' : b.velocity <= -1 ? 'fading' : 'steady'}` : 'No data'}</Text></View>; })}</View>
        </>}
      </ScrollView>
    </KeyboardAvoidingView>
  </Modal>;
}

function ScoreCard({ label, keyword, score, second = false }: { label: string; keyword: string; score: number | null; second?: boolean }) {
  return <View style={styles.scoreCard}><Text style={styles.kicker}>{label}</Text><Text numberOfLines={1} style={styles.scoreKeyword}>{keyword}</Text><Text style={[styles.score, second && { color: theme.pink }]}>{score === null ? '—' : score.toFixed(1)}</Text><Text style={styles.scoreCaption}>MOMENTUM / 100</Text></View>;
}
function Legend({ color, label }: { color: string; label: string }) { return <View style={styles.legendItem}><View style={[styles.dot, { backgroundColor: color }]}/><Text numberOfLines={1} style={styles.legendText}>{label}</Text></View>; }

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.bg }, content: { paddingHorizontal: 18, paddingTop: 54, paddingBottom: 40, gap: 14 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }, kicker: { color: theme.violet, fontSize: 9, letterSpacing: 1.5, fontWeight: '700' }, title: { color: theme.text, fontSize: 25, fontWeight: '700', marginTop: 6 }, titleAccent: { color: theme.violet, fontWeight: '400' }, subtitle: { color: theme.muted, fontSize: 11, lineHeight: 17, marginTop: 4 }, close: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: theme.border, alignItems: 'center', justifyContent: 'center' }, closeText: { color: theme.text, fontSize: 23, lineHeight: 26 },
  searchRow: { flexDirection: 'row', gap: 8, marginTop: 7 }, input: { flex: 1, minWidth: 0, borderWidth: 1, borderColor: theme.border, borderRadius: 10, backgroundColor: theme.panel, color: theme.text, paddingHorizontal: 12, height: 46, fontSize: 12 }, action: { paddingHorizontal: 15, alignItems: 'center', justifyContent: 'center', borderRadius: 9, backgroundColor: '#7664bd' }, actionText: { color: 'white', fontWeight: '700', fontSize: 11 }, disabled: { opacity: 0.5 }, error: { color: theme.danger, fontSize: 11 }, loading: { minHeight: 130, justifyContent: 'center', alignItems: 'center', gap: 11 },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: 7 }, scoreCard: { flex: 1, minWidth: 0, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.panel, padding: 11, borderRadius: 11 }, scoreKeyword: { color: theme.text, fontSize: 11, fontWeight: '600', marginTop: 7 }, score: { color: theme.mint, fontSize: 26, fontWeight: '700', marginTop: 7 }, scoreCaption: { color: theme.faint, fontSize: 8, letterSpacing: 0.7, marginTop: 2 }, vs: { color: theme.faint, fontSize: 9, fontWeight: '700' },
  verdict: { borderRadius: 10, borderWidth: 1, borderColor: 'rgba(69,224,207,0.2)', backgroundColor: 'rgba(69,224,207,0.07)', padding: 12, gap: 4 }, verdictPink: { borderColor: 'rgba(255,93,143,0.22)', backgroundColor: 'rgba(255,93,143,0.07)' }, verdictTitle: { color: theme.mint, fontSize: 11, fontWeight: '700' }, verdictCopy: { color: theme.muted, fontSize: 9, lineHeight: 14 },
  card: { borderWidth: 1, borderColor: theme.border, backgroundColor: theme.panel, borderRadius: 13, padding: 14, gap: 8 }, sectionTitle: { color: theme.text, fontSize: 14, fontWeight: '600' }, smallHint: { color: theme.muted, fontSize: 9 }, compareChart: { height: 112, alignItems: 'flex-end', paddingTop: 8 }, compareBucket: { width: 24, height: 104, alignItems: 'center', justifyContent: 'flex-end', borderRadius: 4 }, compareBucketActive: { backgroundColor: 'rgba(167,139,250,0.12)' }, compareBars: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: 2 }, compareBar: { width: 6, borderTopLeftRadius: 3, borderTopRightRadius: 3 }, chartDate: { height: 12, color: theme.faint, fontSize: 7, marginTop: 4 }, legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 13 }, legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 }, dot: { width: 7, height: 7, borderRadius: 4 }, legendText: { color: theme.muted, fontSize: 9, maxWidth: 125 }, referenceHeading: { color: theme.text, fontSize: 11, fontWeight: '700', marginTop: 8 }, sourceColumns: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 }, sourceColumn: { flex: 1, minWidth: 0 }, sourceKeyword: { color: theme.mint, fontSize: 10, fontWeight: '700' }, empty: { color: theme.muted, fontSize: 10, paddingVertical: 14 }, platformRow: { flexDirection: 'row', alignItems: 'center', gap: 6, borderBottomWidth: 1, borderBottomColor: theme.border, paddingVertical: 10 }, platformName: { flex: 1, color: theme.muted, fontSize: 10 }, platformScore: { width: '28%', textAlign: 'right', fontSize: 9, fontWeight: '600' },
});
