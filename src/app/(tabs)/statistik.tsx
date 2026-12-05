import { router, useFocusEffect } from 'expo-router';
import { CalendarDays, ChartColumn, ChevronLeft, ChevronRight, Mountain, Target, Trophy } from 'lucide-react-native';
import { useCallback, useMemo, useRef, useState } from 'react';
import { type NativeScrollEvent, type NativeSyntheticEvent, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Card, Segmented, SectionTitle } from '@/components/ui';
import { Section } from '@/components/Section';
import { type Bar, BarChart } from '@/components/BarChart';
import { getSetting, listPeakVisits, listSports, listTours, type PeakVisitRow, type Sport, type Tour } from '@/lib/db';
import { iconFor } from '@/lib/sports';
import { radius } from '@/theme/colors';
import { dateLong, duration, km, kmh, meters } from '@/lib/format';
import { useColors } from '@/theme/colors';

const PERIODS = ['Tag', 'Woche', 'Monat', 'Jahr'] as const;
const CHART_MODES = ['Wochen', 'Monate'] as const;
const METRICS = ['Kilometer', 'Höhenmeter', 'Zeit'] as const;
type Metric = (typeof METRICS)[number];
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
const PREV: Record<Period, string> = { Tag: 'dem Vortag', Woche: 'der Vorwoche', Monat: 'dem Vormonat', Jahr: 'dem Vorjahr' };

/** Zeitraum `off` Schritte vor (negativ) oder nach dem aktuellen */
function periodRange(p: Period, off: number) {
  const d = new Date(periodStart(p));
  const shift = (x: Date, k: number) => {
    const y = new Date(x);
    if (p === 'Tag') y.setDate(y.getDate() + k);
    if (p === 'Woche') y.setDate(y.getDate() + 7 * k);
    if (p === 'Monat') y.setMonth(y.getMonth() + k);
    if (p === 'Jahr') y.setFullYear(y.getFullYear() + k);
    return y;
  };
  const from = shift(d, off);
  const to = shift(d, off + 1);
  let label = LABEL[p];
  if (off !== 0) {
    if (p === 'Tag') label = from.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
    if (p === 'Woche') {
      const end = new Date(to.getTime() - 86_400_000);
      label = `${from.getDate()}.${from.getMonth() + 1}. – ${end.getDate()}.${end.getMonth() + 1}.${end.getFullYear()}`;
    }
    if (p === 'Monat') label = from.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
    if (p === 'Jahr') label = String(from.getFullYear());
  }
  return { from: from.getTime(), to: to.getTime(), label };
}

function changePct(now: number, before: number): number | null {
  if (before <= 0) return null;
  return Math.round(((now - before) / before) * 100);
}

const fmtHm = (v: number) => (v >= 10000 ? `${Math.round(v / 1000)}k` : v >= 1000 ? `${(v / 1000).toFixed(1).replace('.', ',')}k` : String(Math.round(v)));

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
  if (fast) out.push({ label: 'Höchste Ø-Geschwindigkeit (ab 1 km)', tour: fast, value: kmh(fast.avg_speed) });
  const high = best((t) => t.max_ele ?? -Infinity);
  if (high?.max_ele != null) out.push({ label: 'Höchster Punkt', tour: high, value: meters(high.max_ele) });
  return out;
}

export default function StatsScreen() {
  const c = useColors();
  const [period, setPeriod] = useState<Period>('Woche');
  const [allTours, setAllTours] = useState<Tour[]>([]);
  const [allVisits, setAllVisits] = useState<PeakVisitRow[]>([]);
  const [sports, setSports] = useState<Sport[]>([]);
  const [goals, setGoals] = useState({ year: 0, week: 0 });
  const [chartMode, setChartMode] = useState<(typeof CHART_MODES)[number]>('Wochen');
  const [filter, setFilter] = useState<string>('alle');
  const [offset, setOffset] = useState(0);
  const [metric, setMetric] = useState<Metric>('Kilometer');
  const [chartW, setChartW] = useState(0);
  const pager = useRef<ScrollView>(null);
  const [showAllPeaks, setShowAllPeaks] = useState(false);
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  useFocusEffect(
    useCallback(() => {
      setAllTours(listTours());
      setSports(listSports());
      setAllVisits(listPeakVisits());
      setGoals({ year: Number(getSetting('goalYear')) || 0, week: Number(getSetting('goalWeek')) || 0 });
    }, []),
  );

  // Der Sportart-Filter oben wirkt auf alles auf dieser Seite
  const tours = useMemo(() => (filter === 'alle' ? allTours : allTours.filter((t) => t.sport === filter)), [allTours, filter]);
  const visits = useMemo(() => (filter === 'alle' ? allVisits : allVisits.filter((v) => v.sport === filter)), [allVisits, filter]);

  const colorOf = useMemo(() => {
    const m: Record<string, string> = {};
    sports.forEach((sp, i) => (m[sp.id] = SPORT_COLORS[i % SPORT_COLORS.length]));
    return (id: string) => m[id] ?? '#999999';
  }, [sports]);

  const ranges = useMemo(() => {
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
    return out;
  }, [chartMode]);

  const barsFor = useCallback(
    (f: (t: Tour) => number): Bar[] =>
      ranges.map((r) => {
        const per: Record<string, number> = {};
        for (const t of tours) if (t.started_at >= r.from && t.started_at < r.to) per[t.sport] = (per[t.sport] ?? 0) + f(t);
        return { label: r.label, parts: Object.entries(per).map(([id, v]) => ({ color: colorOf(id), value: v })) };
      }),
    [ranges, tours, colorOf],
  );
  const kmBars = useMemo(() => barsFor((t) => t.distance / 1000), [barsFor]);
  const hmBars = useMemo(() => barsFor((t) => t.ascent), [barsFor]);
  const timeBars = useMemo(() => barsFor((t) => t.moving_time / 3600), [barsFor]);

  const usedSports = useMemo(() => sports.filter((sp) => allTours.some((t) => t.sport === sp.id)), [sports, allTours]);
  const chartSports = useMemo(() => usedSports.filter((sp) => tours.some((t) => t.sport === sp.id)), [usedSports, tours]);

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

  // Gipfel: jeder Gipfel einmal, mit Anzahl der Besuche und dem letzten Besuch
  const peaks = useMemo(() => {
    const m = new Map<number, { v: PeakVisitRow; count: number }>();
    for (const v of visits) {
      const e = m.get(v.id);
      if (e) e.count++;
      else m.set(v.id, { v, count: 1 });
    }
    const list = [...m.values()];
    const highest = list.reduce<PeakVisitRow | null>((a, x) => (x.v.ele != null && (!a || x.v.ele > (a.ele ?? -1)) ? x.v : a), null);
    return { list, highest };
  }, [visits]);

  const yearKm = tours.filter((t) => t.started_at >= periodStart('Jahr')).reduce((a, t) => a + t.distance, 0) / 1000;
  const weekKm = tours.filter((t) => t.started_at >= periodStart('Woche')).reduce((a, t) => a + t.distance, 0) / 1000;
  // Wo man beim Jahresziel heute stehen müsste
  const yearShare = (Date.now() - periodStart('Jahr')) / (365 * 86_400_000);

  const range = useMemo(() => periodRange(period, offset), [period, offset]);
  const selected = useMemo(() => tours.filter((t) => t.started_at >= range.from && t.started_at < range.to), [tours, range]);
  const previous = useMemo(() => {
    const r = periodRange(period, offset - 1);
    return tours.filter((t) => t.started_at >= r.from && t.started_at < r.to);
  }, [tours, period, offset]);
  const sumPrev = (f: (t: Tour) => number) => previous.reduce((a, t) => a + f(t), 0);
  // Je Sportart im gewählten Zeitraum, wie bei Komoot „Nach Sportart“
  const bySport = useMemo(() => {
    const m = new Map<string, { n: number; time: number; dist: number }>();
    for (const t of selected) {
      const e = m.get(t.sport) ?? { n: 0, time: 0, dist: 0 };
      e.n++;
      e.time += t.moving_time;
      e.dist += t.distance;
      m.set(t.sport, e);
    }
    const list = [...m.entries()].map(([id, v]) => ({ id, ...v })).sort((a, b) => b.time - a.time);
    const max = Math.max(1, ...list.map((x) => x.time));
    return { list, max };
  }, [selected]);
  const recs = useMemo(() => records(tours), [tours]);
  const sum = (f: (t: Tour) => number) => selected.reduce((a, t) => a + f(t), 0);
  const filterName = filter === 'alle' ? null : sports.find((sp) => sp.id === filter)?.name ?? null;

  const showMetric = (m: Metric) => {
    setMetric(m);
    pager.current?.scrollTo({ x: METRICS.indexOf(m) * chartW, animated: true });
  };
  const onPage = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (chartW > 0) setMetric(METRICS[Math.max(0, Math.min(METRICS.length - 1, Math.round(e.nativeEvent.contentOffset.x / chartW)))]);
  };

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
      {usedSports.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginHorizontal: -16 }}>
          <View style={{ width: 8 }} />
          {[{ id: 'alle', name: 'Alle', icon: '' } as const, ...usedSports].map((sp) => {
            const on = filter === sp.id;
            const Icon = sp.id === 'alle' ? null : iconFor(sp.icon);
            return (
              <Pressable
                key={sp.id}
                onPress={() => setFilter(sp.id)}
                style={[styles.chip, { backgroundColor: on ? c.accent : c.surface2 }]}
              >
                {Icon && <Icon size={16} color={on ? '#fff' : c.text} />}
                <Text style={{ fontSize: 15, fontWeight: '600', color: on ? '#fff' : c.text }}>{sp.name}</Text>
              </Pressable>
            );
          })}
          <View style={{ width: 8 }} />
        </ScrollView>
      )}

      <Segmented
        options={PERIODS}
        value={period}
        onChange={(p) => {
          setPeriod(p);
          setOffset(0);
        }}
      />
      <Card style={{ paddingVertical: 12, paddingHorizontal: 8, gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 8 }}>
          <Text style={{ flex: 1, fontSize: 15, fontWeight: '700', color: c.text }} numberOfLines={1}>
            {range.label}{filterName ? ` · ${filterName}` : ''}
          </Text>
          <Pressable hitSlop={8} onPress={() => setOffset((o) => o - 1)} style={styles.navBtn}>
            <ChevronLeft size={22} color={c.text} />
          </Pressable>
          <Pressable hitSlop={8} disabled={offset === 0} onPress={() => setOffset((o) => Math.min(0, o + 1))} style={styles.navBtn}>
            <ChevronRight size={22} color={offset === 0 ? c.line : c.text} />
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row' }}>
          {[
            { label: 'Distanz', value: km(sum((t) => t.distance)), pct: changePct(sum((t) => t.distance), sumPrev((t) => t.distance)) },
            { label: 'Bewegung', value: duration(sum((t) => t.moving_time)), pct: changePct(sum((t) => t.moving_time), sumPrev((t) => t.moving_time)) },
            { label: 'Aufstieg', value: meters(sum((t) => t.ascent)), pct: changePct(sum((t) => t.ascent), sumPrev((t) => t.ascent)) },
            { label: 'Touren', value: String(selected.length), pct: changePct(selected.length, previous.length) },
          ].map((x, i) => (
            <View key={x.label} style={[styles.mini, i > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: c.line }]}>
              <Text style={{ fontSize: 17, fontWeight: '800', color: c.text }} numberOfLines={1} adjustsFontSizeToFit>{x.value}</Text>
              <Text style={{ fontSize: 12, color: c.muted }}>{x.label}</Text>
              <Text style={{ fontSize: 12, fontWeight: '600', color: x.pct == null ? c.muted : x.pct >= 0 ? c.accentText : c.danger }}>
                {x.pct == null ? '–' : `${x.pct > 0 ? '+' : ''}${x.pct} %`}
              </Text>
            </View>
          ))}
        </View>
        <Text style={{ fontSize: 12, color: c.muted, paddingHorizontal: 8 }}>
          Prozent: Vergleich mit {PREV[period]}
        </Text>
        {filter === 'alle' && bySport.list.length > 1 && (
          <View style={{ gap: 10, paddingHorizontal: 8, paddingTop: 6 }}>
            {bySport.list.map((x) => (
              <View key={x.id} style={{ gap: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
                  <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: c.text }} numberOfLines={1}>
                    {sports.find((sp) => sp.id === x.id)?.name ?? 'Tour'}
                  </Text>
                  <Text style={{ fontSize: 13, color: c.muted }}>
                    {x.n === 1 ? '1 Tour' : `${x.n} Touren`} · {km(x.dist)} · {duration(x.time)}
                  </Text>
                </View>
                <View style={[styles.track, { height: 8, backgroundColor: c.surface2 }]}>
                  <View style={{ height: 8, borderRadius: 4, width: `${(x.time / bySport.max) * 100}%`, backgroundColor: colorOf(x.id) }} />
                </View>
              </View>
            ))}
          </View>
        )}
      </Card>

      {(goals.year > 0 || goals.week > 0) && (
        <Card style={{ gap: 14 }}>
          <SectionTitle icon={Target}>{filterName ? `Ziele · nur ${filterName}` : 'Ziele'}</SectionTitle>
          {goals.week > 0 && <GoalBar label="Diese Woche" value={weekKm} goal={goals.week} />}
          {goals.year > 0 && <GoalBar label={`Jahr ${new Date().getFullYear()}`} value={yearKm} goal={goals.year} mark={yearShare} />}
        </Card>
      )}

      <Card style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <SectionTitle icon={ChartColumn}>{metric === 'Zeit' ? 'Bewegungszeit (Stunden)' : metric}</SectionTitle>
          </View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {METRICS.map((m) => (
              <Pressable key={m} hitSlop={8} onPress={() => showMetric(m)}>
                <View style={[styles.dot, { backgroundColor: metric === m ? c.accent : c.line }]} />
              </Pressable>
            ))}
          </View>
        </View>
        <Segmented options={METRICS} value={metric} onChange={showMetric} />
        <Segmented options={CHART_MODES} value={chartMode} onChange={setChartMode} />
        <View onLayout={(e) => setChartW(e.nativeEvent.layout.width)}>
          {chartW > 0 && (
            <ScrollView
              ref={pager}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={onPage}
              contentOffset={{ x: METRICS.indexOf(metric) * chartW, y: 0 }}
            >
              <View style={{ width: chartW }}>
                <BarChart bars={kmBars} unit="km" valueLabel={(v) => String(Math.round(v))} />
              </View>
              <View style={{ width: chartW }}>
                <BarChart bars={hmBars} unit="Hm" valueLabel={fmtHm} />
              </View>
              <View style={{ width: chartW }}>
                <BarChart bars={timeBars} unit="Std." valueLabel={(v) => (v < 10 ? v.toFixed(1).replace('.', ',') : String(Math.round(v)))} />
              </View>
            </ScrollView>
          )}
        </View>
        <Text style={{ fontSize: 12, color: c.muted }}>Seitlich wischen: Kilometer, Höhenmeter und Bewegungszeit</Text>
        {chartSports.length > 1 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {chartSports.map((sp) => (
              <View key={sp.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: colorOf(sp.id) }} />
                <Text style={{ fontSize: 13, color: c.muted }}>{sp.name}</Text>
              </View>
            ))}
          </View>
        )}
      </Card>

      <Card style={{ gap: 8 }}>
        <SectionTitle icon={Mountain}>Gipfel</SectionTitle>
        {peaks.list.length === 0 ? (
          <Text style={{ fontSize: 14, color: c.muted }}>
            Noch keine Gipfel. Führt eine Tour näher als 50 m an einem Gipfel vorbei, wird er hier gesammelt.
          </Text>
        ) : (
          <>
            <View style={{ flexDirection: 'row' }}>
              {[
                { label: 'Gipfel', value: String(peaks.list.length) },
                { label: 'Besuche', value: String(visits.length) },
                { label: 'Höchster', value: peaks.highest?.ele != null ? meters(peaks.highest.ele) : '–' },
              ].map((x, i) => (
                <View key={x.label} style={[styles.mini, i > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: c.line }]}>
                  <Text style={{ fontSize: 17, fontWeight: '800', color: c.text }} numberOfLines={1} adjustsFontSizeToFit>{x.value}</Text>
                  <Text style={{ fontSize: 12, color: c.muted }}>{x.label}</Text>
                </View>
              ))}
            </View>
            {(showAllPeaks ? peaks.list : peaks.list.slice(0, 5)).map(({ v, count }) => (
              <Pressable key={v.id} style={[styles.row, { borderBottomColor: c.line }]} onPress={() => router.push(`/tour/${v.tour_id}`)}>
                <View style={styles.peakPin}>
                  <Mountain size={15} color="#fff" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, fontWeight: '600', color: c.text }} numberOfLines={1}>{v.name}</Text>
                  <Text style={{ fontSize: 13, color: c.muted }} numberOfLines={1}>
                    {dateLong(v.t)}{count > 1 ? ` · ${count}× oben` : ''}
                  </Text>
                </View>
                {v.ele != null && <Text style={{ fontSize: 15, fontWeight: '700', color: c.text }}>{meters(v.ele)}</Text>}
              </Pressable>
            ))}
            {peaks.list.length > 5 && (
              <Pressable onPress={() => setShowAllPeaks((x) => !x)} hitSlop={6}>
                <Text style={{ fontSize: 15, fontWeight: '600', color: c.accentText, paddingTop: 4 }}>
                  {showAllPeaks ? 'Weniger anzeigen' : `Alle ${peaks.list.length} Gipfel anzeigen`}
                </Text>
              </Pressable>
            )}
          </>
        )}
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

      <Section icon={CalendarDays} title="Kalender" hint="Tage mit Tour sind farbig.">
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ flex: 1, fontSize: 16, fontWeight: '700', color: c.text }}>
            {month.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })}
          </Text>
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
              <Pressable key={day} style={styles.calCell} disabled={!has} onPress={() => router.push(`/tour/${list![list!.length - 1].id}`)}>
                <View style={[styles.calDay, has && { backgroundColor: colorOf(list![0].sport) }]}>
                  <Text style={{ fontSize: 14, fontWeight: has ? '700' : '400', color: has ? '#fff' : c.text }}>{day}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </Section>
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
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill },
  mini: { flex: 1, alignItems: 'center', gap: 2, paddingHorizontal: 4 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  peakPin: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#8A5A2B', alignItems: 'center', justifyContent: 'center' },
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
