import { router, useFocusEffect } from 'expo-router';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Mountain, Target, Trophy } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Card, SectionTitle } from '@/components/ui';
import { OptionSheet } from '@/components/OptionSheet';
import { Section } from '@/components/Section';
import { type Bar, BarChart } from '@/components/BarChart';
import { getSetting, listPeakVisits, listSports, listTours, type PeakVisitRow, type Sport, type Tour } from '@/lib/db';
import { iconFor } from '@/lib/sports';
import { radius, sportColor } from '@/theme/colors';
import { dateLong, duration, km, kmh, meters } from '@/lib/format';
import { useColors } from '@/theme/colors';

const PERIODS = ['Tag', 'Woche', 'Monat', 'Jahr'] as const;
type Period = (typeof PERIODS)[number];
const CHART_MODES = ['Wochen', 'Monate'] as const;
type ChartMode = (typeof CHART_MODES)[number];
const METRICS = ['Zeit', 'Distanz', 'Aufstieg', 'Gipfel'] as const;
type Metric = (typeof METRICS)[number];

function periodStart(p: Period, now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (p === 'Woche') d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Montag
  if (p === 'Monat') d.setDate(1);
  if (p === 'Jahr') d.setMonth(0, 1);
  return d.getTime();
}

const LABEL: Record<Period, string> = { Tag: 'Heute', Woche: 'Diese Woche', Monat: 'Dieser Monat', Jahr: 'Dieses Jahr' };
const PREV: Record<Period, string> = { Tag: 'Vortag', Woche: 'Vorwoche', Monat: 'Vormonat', Jahr: 'Vorjahr' };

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
  if (p === 'Jahr') label = String(from.getFullYear());
  else if (p === 'Monat') label = from.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
  else if (off !== 0) {
    if (p === 'Tag') label = from.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
    if (p === 'Woche') {
      const end = new Date(to.getTime() - 86_400_000);
      label = `${from.getDate()}.${from.getMonth() + 1}. – ${end.getDate()}.${end.getMonth() + 1}.${end.getFullYear()}`;
    }
  }
  return { from: from.getTime(), to: to.getTime(), label };
}

function changePct(now: number, before: number): number | null {
  if (before <= 0) return null;
  return Math.round(((now - before) / before) * 100);
}

const fmtHours = (v: number) => (v < 10 ? `${v.toFixed(1).replace('.', ',')} h` : `${Math.round(v)} h`);
const fmtHm = (v: number) => (v >= 10000 ? `${Math.round(v / 1000)}k` : v >= 1000 ? `${(v / 1000).toFixed(1).replace('.', ',')}k` : String(Math.round(v)));

type Record_ = { label: string; tour: Tour; value: string };

/** Persönliche Rekorde: Zeit, Distanz, Aufstieg, höchster Punkt, Ø-Geschwindigkeit */
function records(tours: Tour[]): Record_[] {
  const best = (f: (t: Tour) => number, list = tours) => list.reduce<Tour | null>((a, t) => (!a || f(t) > f(a) ? t : a), null);
  const out: Record_[] = [];
  const time = best((t) => t.moving_time);
  if (time) out.push({ label: 'Längste Zeit', tour: time, value: duration(time.moving_time) });
  const longest = best((t) => t.distance);
  if (longest) out.push({ label: 'Längste Distanz', tour: longest, value: km(longest.distance) });
  const climb = best((t) => t.ascent);
  if (climb && climb.ascent > 0) out.push({ label: 'Größter Aufstieg', tour: climb, value: meters(climb.ascent) });
  const high = best((t) => t.max_ele ?? -Infinity);
  if (high?.max_ele != null) out.push({ label: 'Höchster Punkt', tour: high, value: meters(high.max_ele) });
  const fast = best((t) => t.avg_speed, tours.filter((t) => t.distance >= 1000));
  if (fast) out.push({ label: 'Höchste Ø-Geschw. (ab 1 km)', tour: fast, value: kmh(fast.avg_speed) });
  return out;
}

export default function StatsScreen() {
  const c = useColors();
  const [period, setPeriod] = useState<Period>('Jahr');
  const [offset, setOffset] = useState(0);
  const [filter, setFilter] = useState<string>('alle');
  const [metric, setMetric] = useState<Metric>('Zeit');
  const [chartMode, setChartMode] = useState<ChartMode>('Monate');
  const [sheet, setSheet] = useState<null | 'sport' | 'period' | 'metric' | 'mode'>(null);
  const [allTours, setAllTours] = useState<Tour[]>([]);
  const [allVisits, setAllVisits] = useState<PeakVisitRow[]>([]);
  const [sports, setSports] = useState<Sport[]>([]);
  const [goals, setGoals] = useState({ year: 0, week: 0 });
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

  // Sportart und Zeitraum oben wirken auf alles auf dieser Seite
  const tours = useMemo(() => (filter === 'alle' ? allTours : allTours.filter((t) => t.sport === filter)), [allTours, filter]);
  const visits = useMemo(() => (filter === 'alle' ? allVisits : allVisits.filter((v) => v.sport === filter)), [allVisits, filter]);
  const range = useMemo(() => periodRange(period, offset), [period, offset]);
  const prevRange = useMemo(() => periodRange(period, offset - 1), [period, offset]);
  const inRange = (t: number, r: { from: number; to: number }) => t >= r.from && t < r.to;
  const selected = useMemo(() => tours.filter((t) => inRange(t.started_at, range)), [tours, range]);
  const previous = useMemo(() => tours.filter((t) => inRange(t.started_at, prevRange)), [tours, prevRange]);
  const rangeVisits = useMemo(() => visits.filter((v) => inRange(v.started_at, range)), [visits, range]);

  const colorOf = useMemo(() => {
    const m: Record<string, string> = {};
    sports.forEach((sp, i) => (m[sp.id] = sportColor(i)));
    return (id: string) => m[id] ?? '#9A9A9A';
  }, [sports]);
  const sportName = (id: string) => sports.find((sp) => sp.id === id)?.name ?? 'Tour';
  const usedSports = useMemo(() => sports.filter((sp) => allTours.some((t) => t.sport === sp.id)), [sports, allTours]);

  /* ---------- Diagramm ---------- */
  const buckets = useMemo(() => {
    const anchor = new Date(Math.min(range.to - 1, Date.now()));
    const out: { from: number; to: number; label: string }[] = [];
    if (chartMode === 'Monate') {
      // Beim Jahr: Januar bis Dezember dieses Jahres, sonst die letzten 12 Monate bis zum gewählten Zeitraum
      const y = anchor.getFullYear();
      const startM = period === 'Jahr' ? 0 : anchor.getMonth() - 11;
      for (let i = 0; i < 12; i++) {
        const d = new Date(y, startM + i, 1);
        out.push({ from: d.getTime(), to: new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime(), label: d.toLocaleDateString('de-DE', { month: 'short' }).replace('.', '').slice(0, 3) });
      }
    } else {
      const monday = periodStart('Woche', anchor);
      for (let i = 11; i >= 0; i--) {
        const from = monday - i * 7 * 86_400_000;
        const d = new Date(from);
        out.push({ from, to: from + 7 * 86_400_000, label: `${d.getDate()}.${d.getMonth() + 1}` });
      }
    }
    return out;
  }, [range, chartMode, period]);

  const bars = useMemo<Bar[]>(() => {
    return buckets.map((b) => {
      const per: Record<string, number> = {};
      if (metric === 'Gipfel') {
        for (const v of visits) if (inRange(v.started_at, b)) per[v.sport] = (per[v.sport] ?? 0) + 1;
      } else {
        const f = metric === 'Zeit' ? (t: Tour) => t.moving_time / 3600 : metric === 'Distanz' ? (t: Tour) => t.distance / 1000 : (t: Tour) => t.ascent;
        for (const t of tours) if (inRange(t.started_at, b)) per[t.sport] = (per[t.sport] ?? 0) + f(t);
      }
      // gleiche Reihenfolge wie die Sportarten, damit die Farben im Stapel immer gleich liegen
      const parts = sports.filter((sp) => per[sp.id]).map((sp) => ({ color: colorOf(sp.id), value: per[sp.id] }));
      return { label: b.label, parts };
    });
  }, [buckets, metric, tours, visits, sports, colorOf]);
  const barLabel = metric === 'Zeit' ? fmtHours : metric === 'Aufstieg' ? fmtHm : (v: number) => String(Math.round(v));
  const chartSports = useMemo(() => {
    const ids = new Set<string>();
    for (const t of tours) if (t.started_at >= buckets[0].from && t.started_at < buckets[buckets.length - 1].to) ids.add(t.sport);
    return sports.filter((sp) => ids.has(sp.id));
  }, [tours, buckets, sports]);

  /* ---------- Gipfel, Sportarten, Rekorde ---------- */
  const peaks = useMemo(() => {
    const m = new Map<number, { v: PeakVisitRow; count: number }>();
    for (const v of rangeVisits) {
      const e = m.get(v.id);
      if (e) e.count++;
      else m.set(v.id, { v, count: 1 });
    }
    const list = [...m.values()];
    const highest = list.reduce<PeakVisitRow | null>((a, x) => (x.v.ele != null && (!a || x.v.ele > (a.ele ?? -1)) ? x.v : a), null);
    return { list, highest };
  }, [rangeVisits]);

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

  const recs = useMemo(() => records(selected), [selected]);

  const calendar = useMemo(() => {
    const y = month.getFullYear();
    const m = month.getMonth();
    const days = new Date(y, m + 1, 0).getDate();
    const off = (new Date(y, m, 1).getDay() + 6) % 7;
    const byDay: Record<number, Tour[]> = {};
    for (const t of tours) {
      const d = new Date(t.started_at);
      if (d.getFullYear() === y && d.getMonth() === m) (byDay[d.getDate()] ??= []).push(t);
    }
    return { days, offset: off, byDay };
  }, [tours, month]);

  const yearKm = tours.filter((t) => t.started_at >= periodStart('Jahr')).reduce((a, t) => a + t.distance, 0) / 1000;
  const weekKm = tours.filter((t) => t.started_at >= periodStart('Woche')).reduce((a, t) => a + t.distance, 0) / 1000;
  const yearShare = (Date.now() - periodStart('Jahr')) / (365 * 86_400_000);

  const sum = (list: Tour[], f: (t: Tour) => number) => list.reduce((a, t) => a + f(t), 0);
  const tiles = [
    { label: 'Touren', value: String(selected.length), pct: changePct(selected.length, previous.length) },
    { label: 'Zeit', value: duration(sum(selected, (t) => t.moving_time)), pct: changePct(sum(selected, (t) => t.moving_time), sum(previous, (t) => t.moving_time)) },
    { label: 'Distanz', value: km(sum(selected, (t) => t.distance)), pct: changePct(sum(selected, (t) => t.distance), sum(previous, (t) => t.distance)) },
    { label: 'Aufstieg', value: meters(sum(selected, (t) => t.ascent)), pct: changePct(sum(selected, (t) => t.ascent), sum(previous, (t) => t.ascent)) },
  ];
  const filterLabel = filter === 'alle' ? 'Alle Sportarten' : sportName(filter);

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
      <View style={styles.dropRow}>
        <Drop label={filterLabel} active={filter !== 'alle'} onPress={() => setSheet('sport')} grow />
        <Drop label={period} onPress={() => setSheet('period')} />
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ flex: 1, fontSize: 24, fontWeight: '800', color: c.text }} numberOfLines={1} adjustsFontSizeToFit>
          {range.label}
        </Text>
        <Pressable hitSlop={8} onPress={() => setOffset((o) => o - 1)} style={[styles.arrow, { backgroundColor: c.surface2 }]}>
          <ChevronLeft size={22} color={c.text} />
        </Pressable>
        <Pressable hitSlop={8} disabled={offset === 0} onPress={() => setOffset((o) => Math.min(0, o + 1))} style={[styles.arrow, { backgroundColor: c.surface2 }]}>
          <ChevronRight size={22} color={offset === 0 ? c.line : c.text} />
        </Pressable>
      </View>

      <Card style={{ paddingVertical: 12, paddingHorizontal: 6 }}>
        <View style={{ flexDirection: 'row' }}>
          {tiles.map((x, i) => (
            <View key={x.label} style={[styles.mini, i > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: c.line }]}>
              <Text style={{ fontSize: 12, color: c.muted }}>{x.label}</Text>
              <Text style={{ fontSize: 17, fontWeight: '800', color: c.text }} numberOfLines={1} adjustsFontSizeToFit>{x.value}</Text>
              <Text style={{ fontSize: 12, fontWeight: '600', color: x.pct == null ? c.muted : x.pct >= 0 ? '#9BB53A' : c.muted }}>
                {x.pct == null ? '–' : `${x.pct > 0 ? '+' : ''}${x.pct} %`}
              </Text>
            </View>
          ))}
        </View>
        <Text style={{ fontSize: 12, color: c.muted, textAlign: 'center', marginTop: 6 }}>Prozent gegen {PREV[period]}</Text>
      </Card>

      <Card style={{ gap: 10 }}>
        <View style={styles.dropRow}>
          <Text style={{ flex: 1, fontSize: 17, fontWeight: '700', color: c.text }} numberOfLines={1}>
            {chartMode === 'Monate' ? 'Monat für Monat' : 'Woche für Woche'}
          </Text>
          <Drop label={metric} small onPress={() => setSheet('metric')} />
          <Drop label={chartMode} small onPress={() => setSheet('mode')} />
        </View>
        <BarChart bars={bars} unit="" axis={false} valueLabel={barLabel} />
        {chartSports.length > 1 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 6 }}>
            {chartSports.map((sp) => (
              <View key={sp.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: colorOf(sp.id) }} />
                <Text style={{ fontSize: 13, color: c.muted }}>{sp.name}</Text>
              </View>
            ))}
          </View>
        )}
      </Card>

      <Card style={{ gap: 8 }}>
        <SectionTitle icon={Mountain}>Gipfel</SectionTitle>
        {peaks.list.length === 0 ? (
          <Text style={{ fontSize: 14, color: c.muted }}>Keine Gipfel in diesem Zeitraum. Führt eine Tour näher als 50 m an einem Gipfel vorbei, wird er gesammelt.</Text>
        ) : (
          <>
            <View style={{ flexDirection: 'row' }}>
              {[
                { label: 'Gipfel', value: String(peaks.list.length) },
                { label: 'Besuche', value: String(rangeVisits.length) },
                { label: 'Höchster Gipfel', value: peaks.highest?.ele != null ? meters(peaks.highest.ele) : '–' },
              ].map((x, i) => (
                <View key={x.label} style={[styles.mini, i > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: c.line }]}>
                  <Text style={{ fontSize: 12, color: c.muted }}>{x.label}</Text>
                  <Text style={{ fontSize: 17, fontWeight: '800', color: c.text }} numberOfLines={1} adjustsFontSizeToFit>{x.value}</Text>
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
                  <Text style={{ fontSize: 13, color: c.muted }} numberOfLines={1}>{dateLong(v.t)}{count > 1 ? ` · ${count}× oben` : ''}</Text>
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

      {bySport.list.length > 0 && (
        <Card style={{ gap: 12 }}>
          <Text style={{ fontSize: 17, fontWeight: '700', color: c.text }}>Nach Sportart</Text>
          {bySport.list.map((x) => (
            <View key={x.id} style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
                <Text style={{ flex: 1, fontSize: 15, fontWeight: '700', color: c.text }} numberOfLines={1}>{sportName(x.id)}</Text>
                <Text style={{ fontSize: 13, color: c.muted }} numberOfLines={1}>
                  {x.n === 1 ? '1 Tour' : `${x.n} Touren`} · {duration(x.time)} · {km(x.dist)}
                </Text>
              </View>
              <View style={[styles.track, { backgroundColor: c.surface2 }]}>
                <View style={[styles.fill, { width: `${Math.max(2, (x.time / bySport.max) * 100)}%`, backgroundColor: colorOf(x.id) }]} />
              </View>
            </View>
          ))}
        </Card>
      )}

      {recs.length > 0 && (
        <Card style={{ gap: 4 }}>
          <SectionTitle icon={Trophy}>Persönliche Rekorde</SectionTitle>
          {recs.map((r) => (
            <Pressable key={r.label} style={[styles.row, { borderBottomColor: c.line }]} onPress={() => router.push(`/tour/${r.tour.id}`)}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 13, color: c.muted }} numberOfLines={1}>{r.label}</Text>
                <Text style={{ fontSize: 15, color: c.text }} numberOfLines={1}>{r.tour.name} · {dateLong(r.tour.started_at)}</Text>
              </View>
              <Text style={{ fontSize: 17, fontWeight: '800', color: c.accentText }} numberOfLines={1}>{r.value}</Text>
            </Pressable>
          ))}
        </Card>
      )}

      {(goals.year > 0 || goals.week > 0) && (
        <Card style={{ gap: 14 }}>
          <SectionTitle icon={Target}>{filter !== 'alle' ? `Ziele · nur ${filterLabel}` : 'Ziele'}</SectionTitle>
          {goals.week > 0 && <GoalBar label="Diese Woche" value={weekKm} goal={goals.week} />}
          {goals.year > 0 && <GoalBar label={`Jahr ${new Date().getFullYear()}`} value={yearKm} goal={goals.year} mark={yearShare} />}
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
                  <Text style={{ fontSize: 14, fontWeight: has ? '700' : '400', color: has ? '#1B1B1B' : c.text }}>{day}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </Section>

      <OptionSheet
        visible={sheet === 'sport'}
        title="Sportart"
        value={filter}
        options={[{ id: 'alle', label: 'Alle Sportarten' }, ...usedSports.map((sp) => {
          const Icon = iconFor(sp.icon);
          return { id: sp.id, label: sp.name, icon: <Icon size={20} color={colorOf(sp.id)} /> };
        })]}
        onSelect={(id) => setFilter(id)}
        onClose={() => setSheet(null)}
      />
      <OptionSheet
        visible={sheet === 'period'}
        title="Zeitraum"
        value={period}
        options={PERIODS.map((p) => ({ id: p, label: p }))}
        onSelect={(id) => {
          setPeriod(id as Period);
          setOffset(0);
          if (id === 'Jahr' || id === 'Monat') setChartMode('Monate');
          else setChartMode('Wochen');
        }}
        onClose={() => setSheet(null)}
      />
      <OptionSheet visible={sheet === 'metric'} title="Diagramm zeigt" value={metric} options={METRICS.map((m) => ({ id: m, label: m }))} onSelect={(id) => setMetric(id as Metric)} onClose={() => setSheet(null)} />
      <OptionSheet visible={sheet === 'mode'} title="Einteilung" value={chartMode} options={CHART_MODES.map((m) => ({ id: m, label: m }))} onSelect={(id) => setChartMode(id as ChartMode)} onClose={() => setSheet(null)} />
    </ScrollView>
  );

  function Drop({ label, onPress, active, grow, small }: { label: string; onPress: () => void; active?: boolean; grow?: boolean; small?: boolean }) {
    return (
      <Pressable
        onPress={onPress}
        style={[styles.drop, small && { paddingHorizontal: 10, paddingVertical: 6 }, grow && { flex: 1 }, { backgroundColor: active ? c.accentSoft : c.surface2 }]}
      >
        <Text style={{ flexShrink: 1, fontSize: small ? 14 : 15, fontWeight: '600', color: active ? c.accentText : c.text }} numberOfLines={1}>{label}</Text>
        <ChevronDown size={16} color={active ? c.accentText : c.muted} />
      </Pressable>
    );
  }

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
  dropRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  drop: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 9, borderRadius: radius.pill },
  arrow: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', marginLeft: 8 },
  mini: { flex: 1, alignItems: 'center', gap: 2, paddingHorizontal: 4 },
  peakPin: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#8A5A2B', alignItems: 'center', justifyContent: 'center' },
  navBtn: { padding: 6 },
  calRow: { flexDirection: 'row' },
  calHead: { width: `${100 / 7}%`, textAlign: 'center', fontSize: 12 },
  calGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  calCell: { width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 3 },
  calDay: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  track: { height: 10, borderRadius: 5, overflow: 'hidden' },
  fill: { height: 10, borderRadius: 5 },
  mark: { position: 'absolute', top: 0, width: 2, height: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
});
