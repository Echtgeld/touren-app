import * as Sharing from 'expo-sharing';
import { router, useFocusEffect, useNavigation } from 'expo-router';
import { CalendarDays, ChevronLeft, ChevronRight, Mountain, Repeat, Share2, Target, Trophy } from 'lucide-react-native';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { Card, SectionTitle } from '@/components/ui';
import { Chip, ChipRow } from '@/components/Chip';
import { OptionSheet } from '@/components/OptionSheet';
import { ALL_SPORTS, sportOptions } from '@/components/SportSymbol';
import { defaultsVersion, getDefault, STATS_METRICS } from '@/lib/defaults';
import { Section } from '@/components/Section';
import { useTabBarSpace } from '@/components/FloatingTabBar';
import { type Bar, BarChart } from '@/components/BarChart';
import { getSetting, setSetting, listPeakVisits, listSports, listTours, type PeakVisitRow, type Sport, type Tour } from '@/lib/db';
import { PAGE } from '@/lib/platform';
import { summarizePeaks } from '@/lib/peakStats';
import { RouteRow } from '@/components/RouteRow';
import { useRepeatedRoutes } from '@/lib/useRoutes';
import { radius, sportColors } from '@/theme/colors';
import { dateLong, duration, km, kmh, meters } from '@/lib/format';
import { useColors } from '@/theme/colors';

const PERIODS = ['Alle', 'Jahr', 'Monat', 'Woche', 'Tag'] as const;
type Period = (typeof PERIODS)[number];
const PERIOD_LABEL: Record<Period, string> = { Alle: 'Alle Touren', Jahr: 'Jahr', Monat: 'Monat', Woche: 'Woche', Tag: 'Tag' };
const CHART_MODES = ['Wochen', 'Monate', 'Jahre'] as const;
type ChartMode = (typeof CHART_MODES)[number];
type Metric = (typeof STATS_METRICS)[number]['id'];
type Range = { from: number; to: number; label: string; prev: string };

const DAY = 86_400_000;
const monthName = (d: Date) => d.toLocaleDateString('de-DE', { month: 'long' });

function periodStart(p: Period, now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (p === 'Woche') d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Montag
  if (p === 'Monat') d.setDate(1);
  if (p === 'Jahr') d.setMonth(0, 1);
  return d.getTime();
}

/** Zeitraum `off` Schritte vor (negativ) dem aktuellen, mit Überschrift und Name des Vergleichszeitraums */
function periodRange(p: Period, off: number): Range {
  if (p === 'Alle') return { from: 0, to: 8.64e15, label: 'Alle Touren', prev: '' };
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
  const before = shift(d, off - 1);
  if (p === 'Jahr') return { from: from.getTime(), to: to.getTime(), label: String(from.getFullYear()), prev: String(before.getFullYear()) };
  if (p === 'Monat') return { from: from.getTime(), to: to.getTime(), label: from.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }), prev: monthName(before) };
  if (p === 'Woche') {
    const end = new Date(to.getTime() - DAY);
    const label = off === 0 ? 'Diese Woche' : `${from.getDate()}.${from.getMonth() + 1}. – ${end.getDate()}.${end.getMonth() + 1}.${end.getFullYear()}`;
    return { from: from.getTime(), to: to.getTime(), label, prev: 'Vorwoche' };
  }
  const label = off === 0 ? 'Heute' : from.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
  return { from: from.getTime(), to: to.getTime(), label, prev: 'Vortag' };
}

/** Ein Balken des Diagramms als Zeitraum, `k` Schritte verschoben */
function bucketRange(mode: ChartMode, from: number, k = 0): Range {
  const d = new Date(from);
  if (mode === 'Wochen') {
    const a = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * k);
    const b = new Date(a.getFullYear(), a.getMonth(), a.getDate() + 7);
    const e = new Date(b.getTime() - DAY);
    return { from: a.getTime(), to: b.getTime(), label: `${a.getDate()}.${a.getMonth() + 1}. – ${e.getDate()}.${e.getMonth() + 1}.${e.getFullYear()}`, prev: 'Vorwoche' };
  }
  if (mode === 'Monate') {
    const a = new Date(d.getFullYear(), d.getMonth() + k, 1);
    const b = new Date(a.getFullYear(), a.getMonth() + 1, 1);
    return { from: a.getTime(), to: b.getTime(), label: a.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }), prev: monthName(new Date(a.getFullYear(), a.getMonth() - 1, 1)) };
  }
  const a = new Date(d.getFullYear() + k, 0, 1);
  const b = new Date(a.getFullYear() + 1, 0, 1);
  return { from: a.getTime(), to: b.getTime(), label: String(a.getFullYear()), prev: String(a.getFullYear() - 1) };
}

function changePct(now: number, before: number): number | null {
  if (before <= 0) return null;
  return Math.round(((now - before) / before) * 100);
}

const fmtHours = (v: number) => (v < 10 ? `${v.toFixed(1).replace('.', ',')} h` : `${Math.round(v)} h`);
const fmtHm = (v: number) => (v >= 10000 ? `${Math.round(v / 1000)}k` : v >= 1000 ? `${(v / 1000).toFixed(1).replace('.', ',')}k` : String(Math.round(v)));

type Record_ = { label: string; tour: Tour; value: string };

/** Persönliche Rekorde: Zeit, Distanz, Aufstieg, höchster Punkt, Ø-Tempo */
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
  // erst ab 1 km, sonst gewinnt ein kurzes Stück
  const fast = best((t) => t.avg_speed, tours.filter((t) => t.distance >= 1000));
  if (fast) out.push({ label: 'Höchstes Ø-Tempo', tour: fast, value: kmh(fast.avg_speed) });
  return out;
}

/** Sportart beim Start: Voreinstellung, bei „Zuletzt gewählte“ die zuletzt gewählte */
function startSport() {
  const d = getDefault('statsSport');
  return d === 'zuletzt' ? getSetting('lastStatsSport') || 'alle' : d;
}

const asPeriod = (v: string): Period => ((PERIODS as readonly string[]).includes(v) ? (v as Period) : 'Jahr');
const asMetric = (v: string): Metric => (STATS_METRICS.find((m) => m.id === v)?.id ?? 'Zeit');
const asMode = (v: string): ChartMode => ((CHART_MODES as readonly string[]).includes(v) ? (v as ChartMode) : 'Monate');

export default function StatsScreen() {
  const c = useColors();
  const [period, setPeriod] = useState<Period>(() => asPeriod(getDefault('statsPeriod')));
  const [offset, setOffset] = useState(0);
  const [filter, setFilterState] = useState<string>(startSport);
  // Gewählte Sportart merken: bei „Zuletzt gewählte“ startet die Statistik wieder damit
  const setFilter = useCallback((id: string) => {
    setFilterState(id);
    setSetting('lastStatsSport', id);
  }, []);
  const navigation = useNavigation();
  const barSpace = useTabBarSpace();
  const shotRef = useRef<View>(null);
  const [shooting, setShooting] = useState(false);
  const [metric, setMetric] = useState<Metric>(() => asMetric(getDefault('statsMetric')));
  const [chartMode, setChartMode] = useState<ChartMode>(() => asMode(getDefault('statsMode')));
  const [sel, setSel] = useState<number | null>(null);
  const [sheet, setSheet] = useState<null | 'sport' | 'period' | 'metric' | 'mode'>(null);
  // Geänderte Voreinstellungen (Einstellungen → Voreinstellungen) übernehmen
  const defVer = useRef(defaultsVersion());
  const [allTours, setAllTours] = useState<Tour[]>([]);
  const [allVisits, setAllVisits] = useState<PeakVisitRow[]>([]);
  const [sports, setSports] = useState<Sport[]>([]);
  const [goals, setGoals] = useState({ year: 0, week: 0 });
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
      if (defVer.current !== defaultsVersion()) {
        defVer.current = defaultsVersion();
        setPeriod(asPeriod(getDefault('statsPeriod')));
        setOffset(0);
        setFilterState(startSport());
        setMetric(asMetric(getDefault('statsMetric')));
        setChartMode(asMode(getDefault('statsMode')));
      }
    }, []),
  );
  // Auswahl im Diagramm aufheben, wenn sich Zeitraum, Sportart oder Einteilung ändern
  useEffect(() => setSel(null), [period, offset, filter, chartMode]);

  const inRange = (t: number, r: { from: number; to: number }) => t >= r.from && t < r.to;
  // Sportart und Zeitraum oben wirken auf alles auf dieser Seite
  const tours = useMemo(() => (filter === 'alle' ? allTours : allTours.filter((t) => t.sport === filter)), [allTours, filter]);
  const visits = useMemo(() => (filter === 'alle' ? allVisits : allVisits.filter((v) => v.sport === filter)), [allVisits, filter]);
  const range = useMemo(() => periodRange(period, offset), [period, offset]);
  const inPeriod = useMemo(() => tours.filter((t) => inRange(t.started_at, range)), [tours, range]);
  const periodVisits = useMemo(() => visits.filter((v) => inRange(v.started_at, range)), [visits, range]);

  const colorOf = useMemo(() => {
    const m = sportColors(sports);
    return (id: string) => m[id] ?? '#9A9A9A';
  }, [sports]);
  const sportName = (id: string) => sports.find((sp) => sp.id === id)?.name ?? 'Tour';
  const usedSports = useMemo(() => sports.filter((sp) => allTours.some((t) => t.sport === sp.id)), [sports, allTours]);

  /* ---------- Diagramm ---------- */
  const buckets = useMemo<Range[]>(() => {
    const anchor = new Date(Math.min(range.to - 1, Date.now()));
    if (chartMode === 'Jahre') {
      const first = tours.reduce((a, t) => Math.min(a, t.started_at), Date.now());
      const y0 = Math.max(new Date(first).getFullYear(), anchor.getFullYear() - 11);
      const n = anchor.getFullYear() - y0 + 1;
      return Array.from({ length: Math.max(n, 1) }, (_, i) => bucketRange('Jahre', new Date(y0, 0, 1).getTime(), i));
    }
    if (chartMode === 'Monate') {
      // Beim Jahr: Januar bis Dezember dieses Jahres, sonst die letzten 12 Monate
      const start = period === 'Jahr' ? new Date(anchor.getFullYear(), 0, 1) : new Date(anchor.getFullYear(), anchor.getMonth() - 11, 1);
      return Array.from({ length: 12 }, (_, i) => bucketRange('Monate', start.getTime(), i));
    }
    const monday = periodStart('Woche', anchor);
    return Array.from({ length: 12 }, (_, i) => bucketRange('Wochen', monday, i - 11));
  }, [range, chartMode, period, tours]);

  const bars = useMemo<Bar[]>(() => {
    const now = Date.now();
    return buckets.map((b) => {
      const per: Record<string, number> = {};
      if (metric === 'Gipfel') {
        for (const v of visits) if (inRange(v.started_at, b)) per[v.sport] = (per[v.sport] ?? 0) + 1;
      } else {
        const f = metric === 'Touren' ? () => 1 : metric === 'Zeit' ? (t: Tour) => t.moving_time / 3600 : metric === 'Distanz' ? (t: Tour) => t.distance / 1000 : (t: Tour) => t.ascent;
        for (const t of tours) if (inRange(t.started_at, b)) per[t.sport] = (per[t.sport] ?? 0) + f(t);
      }
      // gleiche Reihenfolge wie die Sportarten, damit die Farben im Stapel immer gleich liegen
      const parts = sports.filter((sp) => per[sp.id]).map((sp) => ({ color: colorOf(sp.id), value: per[sp.id] }));
      const d = new Date(b.from);
      const label = chartMode === 'Jahre' ? `’${String(d.getFullYear()).slice(2)}` : chartMode === 'Monate' ? d.toLocaleDateString('de-DE', { month: 'short' }).replace('.', '').slice(0, 3) : `${d.getDate()}.${d.getMonth() + 1}`;
      return { label, parts, strong: inRange(now, b) };
    });
  }, [buckets, metric, tours, visits, sports, colorOf, chartMode]);
  const barLabel = metric === 'Zeit' ? fmtHours : metric === 'Aufstieg' ? fmtHm : metric === 'Distanz' ? (v: number) => (v < 100 ? v.toFixed(1).replace('.', ',') : String(Math.round(v))) : (v: number) => String(Math.round(v));
  const chartSports = useMemo(() => {
    const ids = new Set<string>();
    for (const t of tours) if (t.started_at >= buckets[0].from && t.started_at < buckets[buckets.length - 1].to) ids.add(t.sport);
    return sports.filter((sp) => ids.has(sp.id));
  }, [tours, buckets, sports]);

  /* ---------- Kacheln: Zeitraum oben oder angetippter Balken ---------- */
  const shown: Range = sel != null && buckets[sel] ? buckets[sel] : range;
  const prevShown: Range | null =
    sel != null && buckets[sel] ? bucketRange(chartMode, buckets[sel].from, -1) : period === 'Alle' ? null : periodRange(period, offset - 1);
  const shownTours = useMemo(() => tours.filter((t) => inRange(t.started_at, shown)), [tours, shown]);
  const prevTours = useMemo(() => (prevShown ? tours.filter((t) => inRange(t.started_at, prevShown)) : []), [tours, prevShown]);
  const sum = (list: Tour[], f: (t: Tour) => number) => list.reduce((a, t) => a + f(t), 0);
  const pct = (f: (t: Tour) => number) => (prevShown ? changePct(sum(shownTours, f), sum(prevTours, f)) : null);
  const activeDays = (list: Tour[]) => new Set(list.map((t) => new Date(t.started_at).toDateString())).size;
  // Stärkster Monat (ab etwa zwei Monaten Zeitraum), sonst stärkster Tag, nach Distanz
  const strongest = useMemo(() => {
    const byMonth = shown.to - shown.from > 40 * DAY;
    const m = new Map<string, { d: number; at: number }>();
    for (const t of shownTours) {
      const d = new Date(t.started_at);
      const key = byMonth ? `${d.getFullYear()}-${d.getMonth()}` : d.toDateString();
      const e = m.get(key) ?? { d: 0, at: t.started_at };
      e.d += t.distance;
      m.set(key, e);
    }
    let best: { d: number; at: number } | null = null;
    for (const e of m.values()) if (!best || e.d > best.d) best = e;
    const label = byMonth ? 'Stärkster Monat' : 'Stärkster Tag';
    if (!best || best.d <= 0) return { label, value: '–', sub: '' };
    const d = new Date(best.at);
    const sameYear = new Date(shown.from).getFullYear() === new Date(shown.to - 1).getFullYear();
    const value = byMonth
      ? d.toLocaleDateString('de-DE', sameYear ? { month: 'long' } : { month: 'short', year: 'numeric' })
      : d.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
    return { label, value, sub: km(best.d) };
  }, [shownTours, shown]);
  const tiles: { label: string; value: string; pct?: number | null; sub?: string }[] = [
    { label: 'Touren', value: String(shownTours.length), pct: prevShown ? changePct(shownTours.length, prevTours.length) : null },
    { label: 'Aktive Tage', value: String(activeDays(shownTours)), pct: prevShown ? changePct(activeDays(shownTours), activeDays(prevTours)) : null },
    { label: 'Zeit', value: duration(sum(shownTours, (t) => t.moving_time)), pct: pct((t) => t.moving_time) },
    { label: 'Distanz', value: km(sum(shownTours, (t) => t.distance)), pct: pct((t) => t.distance) },
    { label: 'Aufstieg', value: meters(sum(shownTours, (t) => t.ascent)), pct: pct((t) => t.ascent) },
    { label: strongest.label, value: strongest.value, sub: strongest.sub },
  ];

  /* ---------- Sportarten, Gipfel, Rekorde ---------- */
  const bySport = useMemo(() => {
    const m = new Map<string, { n: number; time: number; dist: number }>();
    for (const t of inPeriod) {
      const e = m.get(t.sport) ?? { n: 0, time: 0, dist: 0 };
      e.n++;
      e.time += t.moving_time;
      e.dist += t.distance;
      m.set(t.sport, e);
    }
    const list = [...m.entries()].map(([id, v]) => ({ id, ...v })).sort((a, b) => b.time - a.time);
    const max = Math.max(1, ...list.map((x) => x.time));
    return { list, max };
  }, [inPeriod]);

  const peaks = useMemo(() => summarizePeaks(periodVisits), [periodVisits]);
  // Rekorde: eigene Sportart-Auswahl, unabhängig von der Auswahl oben (nur der Zeitraum gilt)
  const recs = useMemo(
    () => records(tours.filter((t) => inRange(t.started_at, range))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tours, range],
  );

  // Meine Strecken: immer über alle Jahre, sonst wäre keine Entwicklung zu sehen
  const allRoutes = useRepeatedRoutes(allTours);
  const routes = useMemo(() => allRoutes?.filter((g) => filter === 'alle' || g.base.sport === filter) ?? null, [allRoutes, filter]);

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
  const yearShare = (Date.now() - periodStart('Jahr')) / (365 * DAY);
  const filterLabel = filter === 'alle' ? 'Alle Sportarten' : sportName(filter);
  // Monate, Wochen und Jahre sind immer wählbar
  const modes = CHART_MODES;

  /** Kacheln, Diagramm, Sportarten, Gipfel, Meine Strecken und Rekorde als ein Bild teilen */
  const shareImage = useCallback(async () => {
    if (!shotRef.current) return;
    setShooting(true);
    try {
      await new Promise((res) => setTimeout(res, 120)); // Pfeile ausblenden lassen
      const uri = await captureRef(shotRef, { format: 'jpg', quality: 0.92, result: 'tmpfile' });
      await Sharing.shareAsync(uri, { mimeType: 'image/jpeg', UTI: 'public.jpeg', dialogTitle: 'Statistik teilen' });
    } catch (e) {
      Alert.alert('Teilen nicht möglich', String(e));
    } finally {
      setShooting(false);
    }
  }, []);
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Pressable hitSlop={10} onPress={shareImage} disabled={shooting} accessibilityLabel="Als Bild teilen" style={{ marginRight: 16 }}>
          {shooting ? <ActivityIndicator color={c.text} /> : <Share2 size={22} color={c.text} />}
        </Pressable>
      ),
    });
  }, [navigation, shareImage, shooting, c.text]);

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={[{ padding: 16, gap: 14, paddingBottom: barSpace + 24 }, PAGE]}>
      <ChipRow count={2}>
        <Chip wide label={filterLabel} active={filter !== 'alle'} onPress={() => setSheet('sport')} />
        <Chip label={PERIOD_LABEL[period]} onPress={() => setSheet('period')} />
      </ChipRow>

      <View ref={shotRef} collapsable={false} style={{ gap: 14, backgroundColor: c.bg, paddingVertical: shooting ? 12 : 0, paddingHorizontal: shooting ? 4 : 0 }}>
      {shooting && (
        <Text style={{ fontSize: 15, fontWeight: '600', color: c.muted }}>Statistik · {filterLabel}</Text>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 38 }}>
        <Text style={{ flex: 1, fontSize: 24, fontWeight: '800', color: c.text }} numberOfLines={1} adjustsFontSizeToFit>
          {shown.label}
        </Text>
        {shooting ? null : sel != null ? (
          <Pressable hitSlop={8} onPress={() => setSel(null)} style={[styles.reset, { backgroundColor: c.surface2 }]}>
            <Text style={{ fontSize: 14, fontWeight: '600', color: c.text }}>Ganzer Zeitraum</Text>
          </Pressable>
        ) : period !== 'Alle' ? (
          <>
            <Pressable hitSlop={8} onPress={() => setOffset((o) => o - 1)} style={[styles.arrow, { backgroundColor: c.surface2 }]}>
              <ChevronLeft size={22} color={c.text} />
            </Pressable>
            <Pressable hitSlop={8} disabled={offset === 0} onPress={() => setOffset((o) => Math.min(0, o + 1))} style={[styles.arrow, { backgroundColor: c.surface2 }]}>
              <ChevronRight size={22} color={offset === 0 ? c.line : c.text} />
            </Pressable>
          </>
        ) : null}
      </View>

      <View style={styles.tiles}>
        {tiles.map((x) => (
          <View key={x.label} style={[styles.tile, { backgroundColor: c.surface }]}>
            <Text style={{ fontSize: 14, color: c.muted }}>{x.label}</Text>
            <Text style={{ fontSize: 24, fontWeight: '800', color: c.text }} numberOfLines={1} adjustsFontSizeToFit>{x.value}</Text>
            {x.sub != null ? (
              <Text style={{ fontSize: 13, color: c.muted }} numberOfLines={1}>{x.sub || ' '}</Text>
            ) : prevShown && (
              <Text style={{ fontSize: 13, color: c.muted }} numberOfLines={1}>
                <Text style={{ fontWeight: '700', color: x.pct != null && x.pct > 0 ? '#9BB53A' : c.muted }}>
                  {x.pct == null ? '–' : `${x.pct > 0 ? '+' : ''}${x.pct} %`}
                </Text>
                {` gegen ${shown.prev}`}
              </Text>
            )}
          </View>
        ))}
      </View>

      <Card style={{ gap: 10 }}>
        <ChipRow count={2}>
          <Chip label={chartMode} onPress={() => setSheet('mode')} />
          <Chip label={metric} onPress={() => setSheet('metric')} />
        </ChipRow>
        <BarChart bars={bars} unit="" axis={false} valueLabel={barLabel} selected={sel} onSelect={setSel} />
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

      <Card style={{ gap: 12 }}>
        <SectionTitle icon={Mountain}>Gipfel</SectionTitle>
        {peaks.list.length === 0 ? (
          <Text style={{ fontSize: 14, color: c.muted }}>Keine Gipfel in diesem Zeitraum. Führt eine Tour näher als 50 m an einem Gipfel vorbei, wird er gesammelt.</Text>
        ) : (
          <>
            <View style={{ flexDirection: 'row' }}>
              {[
                { label: 'Verschiedene Gipfel', value: String(peaks.list.length) },
                { label: 'Gipfelbesuche gesamt', value: String(peaks.visits) },
                { label: 'Höchster Gipfel', value: peaks.list[0]?.ele != null ? meters(peaks.list[0].ele) : '–' },
              ].map((x, i) => (
                <View key={x.label} style={[styles.mini, i > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: c.line }]}>
                  <Text style={{ fontSize: 20, fontWeight: '800', color: c.text }} numberOfLines={1} adjustsFontSizeToFit>{x.value}</Text>
                  {/* Jedes Wort in eigener Zeile, sonst bricht iOS lange Wörter bei großer Schrift mittendrin um */}
                  <View style={{ alignSelf: 'stretch' }}>
                    {x.label.split(' ').map((word) => (
                      <Text key={word} style={{ fontSize: 13, color: c.muted, textAlign: 'center' }} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15}>{word}</Text>
                    ))}
                  </View>
                </View>
              ))}
            </View>
            <View style={{ gap: 6 }}>
              {peaks.list.slice(0, 3).map((x, i) => (
                <Pressable key={x.id} onPress={() => router.push(`/tour/${x.lastTour}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={styles.peakPin}>
                    <Mountain size={14} color="#fff" />
                  </View>
                  <Text style={{ flex: 1, fontSize: 15, color: c.text }} numberOfLines={1}>{i + 1}. {x.name}</Text>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: c.text }}>{meters(x.ele)}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable
              onPress={() => router.push({ pathname: '/gipfel', params: { sport: filter, from: String(range.from), to: String(range.to), title: range.label } })}
              style={[styles.linkRow, { borderTopColor: c.line }]}
            >
              <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: c.text }}>Gesammelte Gipfel</Text>
              <Text style={{ fontSize: 15, color: c.muted }}>{peaks.list.length} · {peaks.visits}×</Text>
              <ChevronRight size={20} color={c.muted} />
            </Pressable>
          </>
        )}
        {!shooting && (
          <Pressable onPress={() => router.push('/gipfelkarte')} style={[styles.linkRow, { borderTopColor: c.line }]}>
            <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: c.text }}>Welche fehlen dir in der Nähe?</Text>
            <ChevronRight size={20} color={c.muted} />
          </Pressable>
        )}
      </Card>

      {allTours.length > 0 && (!shooting || !!routes?.length) && (
        <Card style={{ gap: 4 }}>
          <SectionTitle icon={Repeat}>Meine Strecken</SectionTitle>
          <Text style={{ fontSize: 13, color: c.muted, lineHeight: 18 }}>
            {!routes
              ? 'Touren werden verglichen …'
              : routes.length === 0
                ? 'Noch keine Strecke mehrfach gemacht. Beim zweiten Mal erscheint sie hier.'
                : `Strecken, die du mindestens zweimal gemacht hast, aus allen Jahren.${shooting ? '' : ' Antippen zeigt Entwicklung, Karte und Vergleich.'}`}
          </Text>
          {routes?.slice(0, 3).map((g, i) => <RouteRow key={g.base.id} group={g} first={i === 0} still={shooting} />)}
          {routes != null && routes.length > 3 && (
            <Pressable onPress={() => router.push({ pathname: '/strecken', params: { sport: filter } })} style={[styles.linkRow, { borderTopColor: c.line }]}>
              <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: c.text }}>Alle Strecken</Text>
              <Text style={{ fontSize: 15, color: c.muted }}>{routes.length}</Text>
              {!shooting && <ChevronRight size={20} color={c.muted} />}
            </Pressable>
          )}
        </Card>
      )}

      {allTours.length > 0 && (
        <Card style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <SectionTitle icon={Trophy}>Persönliche Rekorde</SectionTitle>
            </View>
          </View>
          {recs.length === 0 && <Text style={{ fontSize: 14, color: c.muted, paddingVertical: 6 }}>Keine Touren dieser Sportart im Zeitraum.</Text>}
          {recs.map((r) => (
            <Pressable key={r.label} style={[styles.row, { borderBottomColor: c.line }]} onPress={() => router.push(`/tour/${r.tour.id}`)}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 13, color: c.muted }} numberOfLines={1}>{r.label}</Text>
                <Text style={{ fontSize: 15, color: c.text }} numberOfLines={shooting ? 2 : 1}>{r.tour.name} · {dateLong(r.tour.started_at)}</Text>
              </View>
              <Text style={{ fontSize: 17, fontWeight: '800', color: c.accentText }} numberOfLines={1}>{r.value}</Text>
            </Pressable>
          ))}
        </Card>
      )}
      {shooting && <Text style={{ textAlign: 'center', color: c.muted, fontSize: 12 }}>Summit</Text>}
      </View>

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
        title="Sportarten"
        value={filter}
        options={[ALL_SPORTS, ...sportOptions(usedSports)]}
        onSelect={(id) => setFilter(id)}
        onClose={() => setSheet(null)}
      />
      <OptionSheet
        visible={sheet === 'period'}
        title="Zeitraum"
        value={period}
        options={PERIODS.map((p) => ({ id: p, label: PERIOD_LABEL[p] }))}
        onSelect={(id) => {
          const p = id as Period;
          setPeriod(p);
          setOffset(0);
          setChartMode(p === 'Alle' ? 'Jahre' : p === 'Jahr' || p === 'Monat' ? 'Monate' : 'Wochen');
        }}
        onClose={() => setSheet(null)}
      />
      <OptionSheet visible={sheet === 'metric'} title="Diagramm zeigt" value={metric} options={STATS_METRICS} onSelect={(id) => setMetric(id as Metric)} onClose={() => setSheet(null)} />
      <OptionSheet visible={sheet === 'mode'} title="Einteilung" value={chartMode} options={modes.map((m) => ({ id: m, label: m }))} onSelect={(id) => setChartMode(id as ChartMode)} onClose={() => setSheet(null)} />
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
  review: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12, borderRadius: radius.card },
  arrow: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', marginLeft: 8 },
  reset: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.pill },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { width: '48.5%', flexGrow: 1, borderRadius: radius.card, paddingVertical: 12, paddingHorizontal: 14, gap: 2 },
  mini: { flex: 1, alignItems: 'center', gap: 2, paddingHorizontal: 4 },
  peakPin: { width: 26, height: 26, borderRadius: 13, backgroundColor: '#8A5A2B', alignItems: 'center', justifyContent: 'center' },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  navBtn: { padding: 6 },
  calRow: { flexDirection: 'row' },
  calHead: { width: `${100 / 7}%`, textAlign: 'center', fontSize: 12 },
  calGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  calCell: { width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 3 },
  calDay: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  track: { height: 10, borderRadius: 5, overflow: 'hidden' },
  fill: { height: 10, borderRadius: 5 },
  mark: { position: 'absolute', top: 0, width: 2, height: 10 },
  recChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, maxWidth: 180 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
});
