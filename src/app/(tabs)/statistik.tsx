import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { colors, radius } from '@/theme/colors';

const PERIODS = ['Tag', 'Woche', 'Monat', 'Jahr'] as const;
type Period = (typeof PERIODS)[number];

const TILES = [
  { label: 'Distanz', value: '0,0 km' },
  { label: 'Bewegungszeit', value: '0:00 h' },
  { label: 'Bergauf', value: '0 m' },
  { label: 'Bergab', value: '0 m' },
  { label: 'Touren', value: '0' },
];

export default function StatsScreen() {
  const [period, setPeriod] = useState<Period>('Woche');

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, gap: 16 }}>
      <View style={styles.segment}>
        {PERIODS.map((p) => (
          <Pressable
            key={p}
            onPress={() => setPeriod(p)}
            style={[styles.segmentItem, period === p && styles.segmentActive]}
          >
            <Text style={[styles.segmentText, period === p && styles.segmentTextActive]}>{p}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.grid}>
        {TILES.map((t) => (
          <View key={t.label} style={styles.tile}>
            <Text style={styles.tileValue}>{t.value}</Text>
            <Text style={styles.tileLabel}>{t.label}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  segment: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radius.pill, padding: 4 },
  segmentItem: { flex: 1, paddingVertical: 8, borderRadius: radius.pill, alignItems: 'center' },
  segmentActive: { backgroundColor: colors.primary },
  segmentText: { fontSize: 15, fontWeight: '600', color: colors.textMuted },
  segmentTextActive: { color: '#fff' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.m,
    padding: 16,
    gap: 4,
  },
  tileValue: { fontSize: 22, fontWeight: '800', color: colors.text },
  tileLabel: { fontSize: 14, color: colors.textMuted },
});
