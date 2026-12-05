import { router, useFocusEffect } from 'expo-router';
import { CalendarDays, ChartColumn, ChevronLeft, ChevronRight, Target, Trophy } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Card, Segmented, SectionTitle, StatTiles } from '@/components/ui';
import { type Bar, BarChart } from '@/components/BarChart';
import { getSetting, listSports, listTours, type Sport, type Tour } from '@/lib/db';
import { radius } from '@/theme/colors';
import { dateLong, duration, km, kmh, meters } from '@/lib/format';
import { useColors } from '@/theme/colors';

const PERIODS = ['Tag', 'Woche', 'Monat', 'Jahr'] as const;
const CHART_MODES = ['Wochen', 'Monate'] as const;
const SPORT_COLORS = ['#3F8F4B', '#2F6FDE', '#E8642C', '#8E44AD', '#D4A017', '#16A2B8', '#C2255C'];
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
  const [sports, setSports] = useState<Sport[]>([]);
  const [goals, setGoals] = useState({ year: 0, week: 0 });
  const [chartMode, setChartMode] = useState<(typeof CHART_MODES)[number]>('Wochen');
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  useFocusEffect(
    useCallback(() => {
      setTours(listTours());
      setSports(listSports());
      setGoals({ year: Number(getSetting('goalYear')) || 0, week: Number(getSetting('goalWeek')) || 0 });
    }, []),
  );

  const colorOf = useMemo(() => {
    const m: Record<string, string> = {};
    sports.forEach((sp, i) => (m[sp.id] = SPORT_COLORS[i % SPORT_COLORS.length]));
    return (id: string) => m[id] ?? '#999999';
  }, [sports]);

  const bars = useMemo<Bar[]>(() => {
    const now = new Date();
    const out: { from: number; to: number; label: string }[] = [];
    if (chartMode === 'Wochen') {
      const monday = periodStart('Woche', now);
      for (let i = 11; i >= 0; i--) {
        const from = monday - i * 7 * 86_400_000;
        const d = new Date(from);
        out.push({ from, to: from + 7 * 86_400_000, label: `${d.getDate()}.${d.getMonth() + 1}` });
      }
    } else {
      for (let i = 11; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        out.push({ from: d.getTime(), to: new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime(), label: d.toLocaleDateString('de-DE', { month: 'narrow' }) });
      }
    }
    return out.map((r) => {
      const per: Record<string, number> = {};
      for (const t of tours) if (t.started_at >= r.from && t.started_at < r.to) per[t.sport] = (per[t.sport] ?? 0) + t.distance / 1000;
      return { label: r.label, parts: Object.entries(per).map(([id, v]) => ({ color: colorOf(id), value: v })) };
    });
  }, [tours, chartMode, colorOf]);

  const usedSports = useMemo(() => sports.filter((sp) => tours.some((t) => t.sport === sp.id)), [sports, tours]);

  const calendar = useMemo(() => {
    const y = month.getFullYear();
    const m = month.getMonth();
    const days = new Date(y, m + 1, 0).getDate();
    const offset = (new Date(y, m, 1).getDay() + 6) % 7;
    const byDay: Record<number, Tour[]> = {};
    for (const t of tours) {
      const d = new Date(t.started_at);
      if (d.getFullYear() === y && d.getMonth() === m) (byDay[d.getDate()] ??= []).push(t);
    }
    return { days, offset, byDay };
  }, [tours, month]);

  const yearKm = tours.filter((t) => t.started_at >= periodStart('Jahr')).reduce((a, t) => a + t.distance, 0) / 1000;
  const weekKm = tours.filter((t) => t.started_at >= periodStart('Woche')).reduce((a, t) => a + t.distance, 0) / 1000;
  // Wo man beim Jahresziel heute stehen müsste
  const yearShare = (Date.now() - periodStart('Jahr')) / (365 * 86_400_000);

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

      {(goals.year > 0 || goals.week > 0) && (
        <Card style={{ gap: 14 }}>
          <SectionTitle icon={Target}>Ziele</SectionTitle>
          {goals.week > 0 && <GoalBar label="Diese Woche" value={weekKm} goal={goals.week} />}
          {goals.year > 0 && <GoalBar label={`Jahr ${new Date().getFullYear()}`} value={yearKm} goal={goals.year} mark={yearShare} />}
        </Card>
      )}

      <Card style={{ gap: 12 }}>
        <SectionTitle icon={ChartColumn}>Kilometer</SectionTitle>
        <Segmented options={CHART_MODES} value={chartMode} onChange={setChartMode} />
        <BarChart bars={bars} unit="km" />
        {usedSports.length > 1 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {usedSports.map((sp) => (
              <View key={sp.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: colorOf(sp.id) }} />
                <Text style={{ fontSize: 13, color: c.muted }}>{sp.name}</Text>
              </View>
            ))}
          </View>
        )}
      </Card>

      <Card style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <SectionTitle icon={CalendarDays}>{month.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })}</SectionTitle>
          </View>
          <Pressable hitSlop={8} onPress={() => setMonth((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))} style={styles.navBtn}>
            <ChevronLeft size={22} color={c.text} />
          </Pressable>
          <Pressable hitSlop={8} onPress={() => setMonth((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))} style={styles.navBtn}>
            <ChevronRight size={22} color={c.text} />
          </Pressable>
        </View>
        <View style={styles.calRow}>
          {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((d) => (
            <Text key={d} style={[styles.calHead, { color: c.muted }]}>{d}</Text>
          ))}
        </View>
        <View style={styles.calGrid}>
          {Array.from({ length: calendar.offset }, (_, i) => (
            <View key={`e${i}`} style={styles.calCell} />
          ))}
          {Array.from({ length: calendar.days }, (_, i) => {
            const day = i + 1;
            const list = calendar.byDay[day];
            const has = !!list?.length;
            return (
              <Pressable
                key={day}
                style={styles.calCell}
                disabled={!has}
                onPress={() => (list!.length === 1 ? router.push(`/tour/${list![0].id}`) : router.push(`/tour/${list![list!.length - 1].id}`))}
              >
                <View style={[styles.calDay, has && { backgroundColor: colorOf(list![0].sport) }]}>
                  <Text style={{ fontSize: 14, fontWeight: has ? '700' : '400', color: has ? '#fff' : c.text }}>{day}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </Card>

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

  function GoalBar({ label, value, goal, mark }: { label: string; value: number; goal: number; mark?: number }) {
    const pct = Math.min(1, value / goal);
    return (
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row' }}>
          <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: c.text }}>{label}</Text>
          <Text style={{ fontSize: 15, color: c.text }}>
            {Math.round(value).toLocaleString('de-DE')} / {goal.toLocaleString('de-DE')} km
          </Text>
        </View>
        <View style={[styles.track, { backgroundColor: c.surface2 }]}>
          <View style={[styles.fill, { width: `${pct * 100}%`, backgroundColor: pct >= 1 ? '#F2B705' : c.accent }]} />
          {mark != null && <View style={[styles.mark, { left: `${Math.min(1, mark) * 100}%`, backgroundColor: c.text }]} />}
        </View>
        {pct >= 1 && <Text style={{ fontSize: 13, color: c.accentText }}>🎉 Ziel erreicht!</Text>}
        {mark != null && pct < 1 && (
          <Text style={{ fontSize: 13, color: c.muted }}>
            {value >= goal * mark ? 'Du liegst im Plan.' : `Für den Plan fehlen dir ${Math.round(goal * mark - value)} km.`} Der Strich zeigt, wo du heute stehen solltest.
          </Text>
        )}
      </View>
    );
  }
}

const styles = StyleSheet.create({
  h2: { fontSize: 18, fontWeight: '700' },
  navBtn: { padding: 6 },
  calRow: { flexDirection: 'row' },
  calHead: { width: `${100 / 7}%`, textAlign: 'center', fontSize: 12 },
  calGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  calCell: { width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 3 },
  calDay: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  track: { height: 12, borderRadius: 6, overflow: 'hidden' },
  fill: { height: 12, borderRadius: 6 },
  mark: { position: 'absolute', top: 0, width: 2, height: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
});
