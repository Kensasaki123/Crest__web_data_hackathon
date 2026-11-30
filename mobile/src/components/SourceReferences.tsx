import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import type { SourceGroup } from '../analytics';
import { platformColor, platformLabel, theme } from '../theme';

export function SourceReferences({ groups, emptyText = 'No dated source items were returned for this bucket.' }: { groups: SourceGroup[]; emptyText?: string }) {
  if (!groups.length) return <Text style={styles.empty}>{emptyText}</Text>;
  return <View style={styles.wrap}>
    {groups.map((group) => <View key={group.platform} style={styles.group}>
      <Text style={[styles.platform, { color: platformColor[group.platform] }]}>{platformLabel[group.platform]} · {group.items.length} reference{group.items.length === 1 ? '' : 's'}</Text>
      {group.items.map((item) => <Pressable key={item.id} onPress={() => void Linking.openURL(item.url)} style={({ pressed }) => [styles.item, pressed && styles.pressed]}>
        <Text numberOfLines={2} style={styles.title}>{item.title}</Text>
        <Text style={styles.detail}>{item.detail}  ↗</Text>
      </Pressable>)}
    </View>)}
  </View>;
}

const styles = StyleSheet.create({
  wrap: { gap: 12, marginTop: 8 },
  group: { gap: 7 },
  platform: { fontSize: 10, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase' },
  item: { borderLeftWidth: 2, borderLeftColor: theme.border, paddingLeft: 10, paddingVertical: 2, gap: 3 },
  pressed: { opacity: 0.68 },
  title: { color: theme.text, fontSize: 12, lineHeight: 17 },
  detail: { color: theme.muted, fontSize: 10 },
  empty: { color: theme.muted, fontSize: 11, lineHeight: 17, marginTop: 8 },
});
