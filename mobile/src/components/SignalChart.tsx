import { ScrollView, StyleSheet, Text, Pressable, View, useWindowDimensions } from 'react-native';
import type { PlatformName, PlatformResult, Point, Window } from '../../../backend/src/types/api';
import { platformColor, platformLabel, theme } from '../theme';

const platforms: PlatformName[] = ['youtube', 'google_news', 'instagram'];

function labelFor(point: Point, window: Window) {
  const date = new Date(point.t);
  return window === '24h' ? date.toLocaleTimeString([], { hour: 'numeric' }) : date.toLocaleDateString([], { month: 'numeric', day: 'numeric' });
}

export function SignalChart({ series, window, selected, onSelect }: { series: Record<PlatformName, PlatformResult>; window: Window; selected: number; onSelect: (index: number) => void }) {
  const { width } = useWindowDimensions();
  const reference = series.youtube.normalized.length ? series.youtube.normalized : series.google_news.normalized.length ? series.google_news.normalized : series.instagram.normalized;
  const cell = reference.length > 24 ? 25 : Math.max(25, (width - 56) / Math.max(1, reference.length));
  const chartWidth = Math.max(width - 56, cell * reference.length);
  const labelEvery = reference.length > 24 ? 5 : reference.length > 7 ? 4 : 2;
  if (!reference.length) return <View style={styles.noData}><Text style={styles.noDataTitle}>No signal points to plot</Text><Text style={styles.noDataCopy}>Try another keyword or time window.</Text></View>;
  return <View>
    <View style={styles.axis}><Text style={styles.axisLabel}>100</Text><Text style={styles.axisLabel}>NORMALIZED ATTENTION · 0–100</Text><Text style={styles.axisLabel}>0</Text></View>
    <ScrollView horizontal showsHorizontalScrollIndicator nestedScrollEnabled contentContainerStyle={{ width: chartWidth }}>
      <View style={styles.chart}>
        <View style={styles.gridLine}/><View style={[styles.gridLine, { top: 45 }]}/><View style={[styles.gridLine, { top: 90 }]}/>
        <View style={styles.columns}>{reference.map((point, index) => <Pressable key={point.t} onPress={() => onSelect(index)} style={[styles.column, { width: cell }, selected === index && styles.columnSelected]}>
          <View style={styles.bars}>{platforms.map((platform) => {
            const value = series[platform].normalized[index]?.value ?? 0;
            return <View key={platform} style={[styles.bar, { backgroundColor: platformColor[platform], height: Math.max(value > 0 ? 2 : 0, value * 0.9) }]}/>;
          })}</View>
          {index % labelEvery === 0 || index === reference.length - 1 ? <Text numberOfLines={1} style={styles.dateLabel}>{labelFor(point, window)}</Text> : <Text style={styles.dateLabel}> </Text>}
        </Pressable>)}</View>
      </View>
    </ScrollView>
    <View style={styles.legend}>{platforms.map((platform) => <View key={platform} style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: platformColor[platform] }]} /><Text style={styles.legendText}>{platformLabel[platform]}</Text></View>)}</View>
  </View>;
}

const styles = StyleSheet.create({
  noData: { minHeight: 120, justifyContent: 'center', alignItems: 'center', gap: 5 },
  noDataTitle: { color: theme.text, fontSize: 13, fontWeight: '600' },
  noDataCopy: { color: theme.muted, fontSize: 11 },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  axisLabel: { color: theme.faint, fontSize: 8, letterSpacing: 0.4 },
  chart: { height: 148, justifyContent: 'flex-end', position: 'relative', paddingBottom: 18 },
  gridLine: { position: 'absolute', top: 0, left: 0, right: 0, height: 1, backgroundColor: 'rgba(255,255,255,0.07)' },
  columns: { height: 130, flexDirection: 'row', alignItems: 'stretch' },
  column: { alignItems: 'center', justifyContent: 'flex-end', paddingHorizontal: 3, borderRadius: 5 },
  columnSelected: { backgroundColor: 'rgba(167,139,250,0.11)' },
  bars: { flex: 1, width: '100%', flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 2 },
  bar: { width: 4, minHeight: 0, borderTopLeftRadius: 3, borderTopRightRadius: 3, opacity: 0.9 },
  dateLabel: { height: 12, color: theme.faint, fontSize: 7, textAlign: 'center', marginTop: 5 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 13, marginTop: 10 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 7, height: 7, borderRadius: 4 },
  legendText: { color: theme.muted, fontSize: 9 },
});
