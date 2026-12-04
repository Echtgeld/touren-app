import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { StatGrid } from '@/components/StatGrid';
import { listTours, type Tour } from '@/lib/db';
import { duration, km, meters } from '@/lib/format';
import { colors, radius } from '@/theme/colors';

const PERIODS = ['Tag', 'Woche', 'Monat', 'Jahr'] as const;
type Period = (typeof PERIODS)[number];

function periodStart(p: Period, now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (p === 'Woche') d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Montag
  if (p === 'Monat') d.setDate(1);
  if (p === 'Jahr') d.setMonth(0, 1);
  return d.getTime();
}

const LABEL: Record<Period, string> = { Tag: 'Heute', Woche: 'Diese Woche', Monat: 'Dieser Monat', Jahr: 'Dieses Jahr' };

export default function StatsScreen() {
  const [period, setPeriod] = useState<Period>('Woche');
  const [tours, setTours] = useState<Tour[]>([]);
  useFocusEffect(useCallback(() => setTours(listTours()), []));

  const sum = useMemo(() => {
    const from = periodStart(period);
    const sel = tours.filter((t) => t.started_at >= from);
    return {
      count: sel.length,
      distance: sel.reduce((a, t) => a + t.distance, 0),
      moving: sel.reduce((a, t) => a + t.moving_time, 0),
      ascent: sel.reduce((a, t) => a + t.ascent, 0),
      descent: sel.reduce((a, t) => a + t.descent, 0),
    };
  }, [tours, period]);

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, gap: 16 }}>
      <View style={styles.segment}>
        {PERIODS.map((p) => (
          <Pressable key={p} onPress={() => setPeriod(p)} style={[styles.segmentItem, period === p && styles.segmentActive]}>
            <Text style={[styles.segmentText, period === p && styles.segmentTextActive]}>{p}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.heading}>{LABEL[period]}</Text>
      <StatGrid
        stats={[
          { label: 'Distanz', value: km(sum.distance) },
          { label: 'Bewegungszeit', value: duration(sum.moving) },
          { label: 'Touren', value: String(sum.count) },
          { label: 'Bergauf', value: meters(sum.ascent) },
          { label: 'Bergab', value: meters(sum.descent) },
        ]}
      />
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
  heading: { fontSize: 20, fontWeight: '800', color: colors.text },
});
