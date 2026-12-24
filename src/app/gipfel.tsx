import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Mountain } from 'lucide-react-native';
import { useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { getSport, listPeakVisits } from '@/lib/db';
import { dateLong, meters } from '@/lib/format';
import { summarizePeaks } from '@/lib/peakStats';
import { useColors } from '@/theme/colors';
import { PAGE } from '@/lib/platform';

/** Alle gesammelten Gipfel, nach Höhe sortiert (wie „Gesammelte Gipfel“ bei Komoot) */
export default function CollectedPeaks() {
  const c = useColors();
  const p = useLocalSearchParams<{ sport?: string; from?: string; to?: string; title?: string }>();
  const sport = p.sport && p.sport !== 'alle' ? p.sport : null;
  const from = Number(p.from) || 0;
  const to = Number(p.to) || 8.64e15;
  const { list, visits } = useMemo(
    () => summarizePeaks(listPeakVisits().filter((v) => (!sport || v.sport === sport) && v.started_at >= from && v.started_at < to)),
    [sport, from, to],
  );
  const scope = [p.title && p.title !== 'Alle Touren' ? p.title : null, sport ? getSport(sport)?.name : null].filter(Boolean).join(' · ');

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: 'Gesammelte Gipfel' }} />
      <FlatList
        style={{ backgroundColor: c.bg }}
        contentContainerStyle={[{ paddingHorizontal: 16, paddingBottom: 40 }, PAGE]}
        data={list}
        keyExtractor={(x) => String(x.id)}
        ListHeaderComponent={
          <Text style={{ fontSize: 15, color: c.muted, paddingVertical: 10 }}>
            {list.length === 1 ? '1 verschiedener Gipfel' : `${list.length} verschiedene Gipfel`} · {visits === 1 ? '1 Besuch' : `${visits} Besuche`} gesamt{scope ? ` · ${scope}` : ''}
          </Text>
        }
        ListEmptyComponent={<Text style={{ fontSize: 15, color: c.muted }}>Noch keine Gipfel gesammelt.</Text>}
        renderItem={({ item }) => (
          <Pressable onPress={() => router.push(`/tour/${item.lastTour}`)} style={[styles.row, { borderBottomColor: c.line }]}>
            <View style={styles.pin}>
              <Mountain size={15} color="#fff" />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontSize: 17, fontWeight: '600', color: c.text }} numberOfLines={1}>{item.name}</Text>
              <Text style={{ fontSize: 13, color: c.muted }} numberOfLines={1}>
                {item.count === 1 ? '1× besucht' : `${item.count}× besucht`} · zuletzt {dateLong(item.lastAt)}
              </Text>
            </View>
            <Text style={{ fontSize: 16, fontWeight: '600', color: c.text }}>{meters(item.ele)}</Text>
          </Pressable>
        )}
      />
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  pin: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#8A5A2B', alignItems: 'center', justifyContent: 'center' },
});
