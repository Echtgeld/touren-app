import { router, useFocusEffect } from 'expo-router';
import { ChevronRight, Flame, List, Trophy } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { RouteThumb } from '@/components/RouteThumb';
import { Card, Segmented, SectionTitle, StatTiles } from '@/components/ui';
import { listTours, type Tour } from '@/lib/db';
import { dateLong, duration, km, kmh, meters } from '@/lib/format';
import { radius, useColors } from '@/theme/colors';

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

type Record_ = { label: string; tour: Tour; value: string };

function records(tours: Tour[]): Record_[] {
  const best = (f: (t: Tour) => number, list = tours) => list.reduce<Tour | null>((a, t) => (!a || f(t) > f(a) ? t : a), null);
  const out: Record_[] = [];
  const longest = best((t) => t.distance);
  if (longest) out.push({ label: 'Längste Tour', tour: longest, value: km(longest.distance) });
  const climb = best((t) => t.ascent);
  if (climb && climb.ascent > 0) out.push({ label: 'Meiste Höhenmeter', tour: climb, value: meters(climb.ascent) });
  const time = best((t) => t.moving_time);
  if (time) out.push({ label: 'Längste Bewegungszeit', tour: time, value: duration(time.moving_time) });
  const fast = best((t) => t.avg_speed, tours.filter((t) => t.distance >= 1000));
  if (fast) out.push({ label: 'Schnellster Schnitt (ab 1 km)', tour: fast, value: kmh(fast.avg_speed) });
  const high = best((t) => t.max_ele ?? -Infinity);
  if (high?.max_ele != null) out.push({ label: 'Höchster Punkt', tour: high, value: meters(high.max_ele) });
  return out;
}

export default function StatsScreen() {
  const c = useColors();
  const [period, setPeriod] = useState<Period>('Woche');
  const [tours, setTours] = useState<Tour[]>([]);
  useFocusEffect(useCallback(() => setTours(listTours()), []));

  const selected = useMemo(() => {
    const from = periodStart(period);
    return tours.filter((t) => t.started_at >= from);
  }, [tours, period]);
  const recs = useMemo(() => records(tours), [tours]);
  const sum = (f: (t: Tour) => number) => selected.reduce((a, t) => a + f(t), 0);

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }}>
      <Segmented options={PERIODS} value={period} onChange={setPeriod} />
      <Text style={[styles.h2, { color: c.text }]}>{LABEL[period]}</Text>
      <StatTiles
        stats={[
          { label: 'Distanz', value: km(sum((t) => t.distance)) },
          { label: 'Bewegungszeit', value: duration(sum((t) => t.moving_time)) },
          { label: 'Aufstieg', value: meters(sum((t) => t.ascent)) },
          { label: 'Touren', value: String(selected.length) },
        ]}
      />

      <View style={{ flexDirection: 'row', gap: 12 }}>
        <LinkCard icon={<List size={22} color={c.accent} />} title="Alle Touren" sub={`${tours.length} Aktivitäten`} onPress={() => router.push('/touren')} />
        <LinkCard icon={<Flame size={22} color={c.route} />} title="Heatmap" sub="Alle Wege" onPress={() => router.push('/touren?ansicht=heatmap')} />
      </View>

      {selected.length > 0 && (
        <Card style={{ gap: 4 }}>
          <SectionTitle>Touren {LABEL[period].toLowerCase()}</SectionTitle>
          {selected.slice(0, 5).map((t) => (
            <Pressable key={t.id} style={[styles.row, { borderBottomColor: c.line }]} onPress={() => router.push(`/tour/${t.id}`)}>
              <RouteThumb line={t.line} size={48} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: '600', color: c.text }} numberOfLines={1}>{t.name}</Text>
                <Text style={{ fontSize: 13, color: c.muted }}>{dateLong(t.started_at)} · {km(t.distance)} · ↗ {meters(t.ascent)}</Text>
              </View>
              <ChevronRight size={18} color={c.muted} />
            </Pressable>
          ))}
        </Card>
      )}

      {recs.length > 0 && (
        <Card style={{ gap: 4 }}>
          <SectionTitle icon={Trophy}>Persönliche Rekorde</SectionTitle>
          {recs.map((r) => (
            <Pressable key={r.label} style={[styles.row, { borderBottomColor: c.line }]} onPress={() => router.push(`/tour/${r.tour.id}`)}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 13, color: c.muted }}>{r.label}</Text>
                <Text style={{ fontSize: 15, color: c.text }} numberOfLines={1}>{r.tour.name} · {dateLong(r.tour.started_at)}</Text>
              </View>
              <Text style={{ fontSize: 18, fontWeight: '800', color: c.accentText }}>{r.value}</Text>
            </Pressable>
          ))}
        </Card>
      )}
    </ScrollView>
  );

  function LinkCard({ icon, title, sub, onPress }: { icon: React.ReactNode; title: string; sub: string; onPress: () => void }) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [styles.link, { backgroundColor: c.surface, borderColor: c.line, opacity: pressed ? 0.8 : 1 }]}>
        {icon}
        <Text style={{ fontSize: 16, fontWeight: '700', color: c.text }}>{title}</Text>
        <Text style={{ fontSize: 13, color: c.muted }}>{sub}</Text>
      </Pressable>
    );
  }
}

const styles = StyleSheet.create({
  h2: { fontSize: 18, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  link: { flex: 1, borderRadius: radius.card, borderWidth: 1, padding: 14, gap: 4 },
});
