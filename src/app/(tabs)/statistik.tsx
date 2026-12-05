import { router, useFocusEffect } from 'expo-router';
import { ChevronRight, Route } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { EmptyState } from '@/components/EmptyState';
import { Segmented, StatTiles } from '@/components/ui';
import { getSport, listTours, type Tour } from '@/lib/db';
import { dateLong, duration, km, meters } from '@/lib/format';
import { iconFor } from '@/lib/sports';
import { radius, shadow, useColors } from '@/theme/colors';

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
  const c = useColors();
  const [period, setPeriod] = useState<Period>('Woche');
  const [tours, setTours] = useState<Tour[]>([]);
  useFocusEffect(useCallback(() => setTours(listTours()), []));

  const selected = useMemo(() => {
    const from = periodStart(period);
    return tours.filter((t) => t.started_at >= from);
  }, [tours, period]);

  const sum = (f: (t: Tour) => number) => selected.reduce((a, t) => a + f(t), 0);

  return (
    <FlatList
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{ padding: 16, gap: 12 }}
      data={selected}
      keyExtractor={(t) => String(t.id)}
      ListHeaderComponent={
        <View style={{ gap: 14, marginBottom: 6 }}>
          <Segmented options={PERIODS} value={period} onChange={setPeriod} />
          <Text style={[styles.h2, { color: c.text }]}>{LABEL[period]}</Text>
          <StatTiles
            stats={[
              { label: 'Distanz', value: km(sum((t) => t.distance)) },
              { label: 'Bewegungszeit', value: duration(sum((t) => t.moving_time)) },
              { label: 'Aufstieg', value: meters(sum((t) => t.ascent)) },
              { label: 'Abstieg', value: meters(sum((t) => t.descent)) },
            ]}
          />
          <Text style={[styles.h2, { color: c.text, marginTop: 8 }]}>
            Touren <Text style={{ color: c.muted, fontWeight: '500' }}>({selected.length})</Text>
          </Text>
        </View>
      }
      ListEmptyComponent={
        <EmptyState icon={Route} title="Keine Touren in diesem Zeitraum" text="Deine Touren werden nur auf diesem iPhone gespeichert." />
      }
      renderItem={({ item }) => {
        const sport = getSport(item.sport);
        const Icon = iconFor(sport?.icon);
        return (
          <Pressable
            style={({ pressed }) => [styles.card, { backgroundColor: c.surface, opacity: pressed ? 0.9 : 1 }, shadow]}
            onPress={() => router.push(`/tour/${item.id}`)}
          >
            <View style={[styles.iconCircle, { backgroundColor: c.accentSoft }]}>
              <Icon size={22} color={c.accent} />
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>{item.name}</Text>
              <Text style={{ fontSize: 13, color: c.muted }}>{dateLong(item.started_at)}</Text>
              <Text style={{ fontSize: 14, color: c.text }}>
                {km(item.distance)} · {duration(item.moving_time)} · ↑ {meters(item.ascent)} · ↓ {meters(item.descent)}
              </Text>
            </View>
            <ChevronRight size={20} color={c.muted} />
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  h2: { fontSize: 18, fontWeight: '700' },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.card },
  iconCircle: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 16, fontWeight: '700' },
});
