import * as Sharing from 'expo-sharing';
import { router, useFocusEffect, useNavigation } from 'expo-router';
import { CalendarDays, ChevronLeft, ChevronRight, Dumbbell, Mountain, Repeat, Share2, Target, Trophy } from 'lucide-react-native';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { Card, RoundButton, SectionTitle } from '@/components/ui';
import { Chip, ChipRow, ChipScroll } from '@/components/Chip';
import { OptionSheet } from '@/components/OptionSheet';
import { CollectionFilterSheet, collectionLabel } from '@/components/CollectionFilterSheet';
import { PeakPin } from '@/components/PeakLayer';
import { SportFilterSheet } from '@/components/SportFilterSheet';
import { SportSymbol } from '@/components/SportSymbol';
import { defaultsVersion, getDefault, STATS_METRICS } from '@/lib/defaults';
import { Section } from '@/components/Section';
import { useTabBarSpace } from '@/components/FloatingTabBar';
import { type Bar, BarChart } from '@/components/BarChart';
import { ChartLegend } from '@/components/ChartLegend';
import { type Collection, getSetting, setSetting, listCollections, listPeakVisits, listTours, tourSports, type PeakVisitRow, type Sport, type Tour } from '@/lib/db';
import { PAGE } from '@/lib/platform';
import { summarizePeaks } from '@/lib/peakStats';
import { RouteRow } from '@/components/RouteRow';
import { Tiles } from '@/components/Tiles';
import { inRange, scopeFilter, scopeParams } from '@/lib/statsScope';
import { useRepeatedRoutes } from '@/lib/useRoutes';
import { dateLong, duration, km, kmh, meters } from '@/lib/format';
import { sportColors, trendColor, useColors } from '@/theme/colors';

const PERIODS = ['Alle', 'Jahr', 'Monat', 'Woche', 'Tag'] as const;
type Period = (typeof PERIODS)[number];
const PERIOD_LABEL: Record<Period, string> = { Alle: 'Alle Touren', Jahr: 'Jahr', Monat: 'Monat', Woche: 'Woche', Tag: 'Tag' };
const CHART_MODES = ['Wochen', 'Monate', 'Jahre'] as const;
type ChartMode = (typeof CHART_MODES)[number];
type Metric = (typeof STATS_METRICS)[number]['id'];
type Range = { from: number; to: number; label: string; /** kurze Überschrift, wenn daneben wenig Platz ist */ short?: string; prev: string };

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
    return { from: a.getTime(), to: b.getTime(), label: a.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }), short: a.toLocaleDateString('de-DE', { month: 'short', year: 'numeric' }), prev: monthName(new Date(a.getFullYear(), a.getMonth() - 1, 1)) };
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

/** Sportarten beim Start (leer = alle): Voreinstellung, bei „Zuletzt gewählte“ die letzte Auswahl */
function startSports(): string[] {
  const d = getDefault('statsSport');
  // mehrere mit Komma getrennt, „alle“ stammt aus früheren Versionen
  const ids = d === 'zuletzt' ? getSetting('lastStatsSport') ?? '' : d;
  return ids.split(',').filter((id) => id && id !== 'alle');
}

const asPeriod = (v: string): Period => ((PERIODS as readonly string[]).includes(v) ? (v as Period) : 'Jahr');
const asMetric = (v: string): Metric => (STATS_METRICS.find((m) => m.id === v)?.id ?? 'Zeit');
const asMode = (v: string): ChartMode => ((CHART_MODES as readonly string[]).includes(v) ? (v as ChartMode) : 'Monate');

export default function StatsScreen() {
  const c = useColors();
  const [period, setPeriod] = useState<Period>(() => asPeriod(getDefault('statsPeriod')));
  const [offset, setOffset] = useState(0);
  const [sportSel, setSportSelState] = useState<string[]>(startSports);
  // Gewählte Sportarten merken: bei „Zuletzt gewählte“ startet die Statistik wieder damit
  const setSportSel = useCallback((ids: string[]) => {
    setSportSelState(ids);
    setSetting('lastStatsSport', ids.join(','));
  }, []);
  // Gewählte Sammlungen, leer = alle
  const [colSel, setColSel] = useState<number[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  // Gipfel einer Sportart (Knöpfe im Bereich „Gipfel“)
  const [peakSport, setPeakSport] = useState<string | null>(null);
  const { width } = useWindowDimensions();
  const navigation = useNavigation();
  const barSpace = useTabBarSpace();
  const shotRef = useRef<View>(null);
  const [shooting, setShooting] = useState(false);
  const [metric, setMetric] = useState<Metric>(() => asMetric(getDefault('statsMetric')));
  const [chartMode, setChartMode] = useState<ChartMode>(() => asMode(getDefault('statsMode')));
  const [sel, setSel] = useState<number | null>(null);
  const [sheet, setSheet] = useState<null | 'sport' | 'collection' | 'period' | 'metric' | 'mode'>(null);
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
      setSports(tourSports());
      const cols = listCollections();
      setCollections(cols);
      // Sammlung inzwischen gelöscht
      setColSel((ids) => (ids.every((id) => cols.some((x) => x.id === id)) ? ids : ids.filter((id) => cols.some((x) => x.id === id))));
      setAllVisits(listPeakVisits());
      setGoals({ year: Number(getSetting('goalYear')) || 0, week: Number(getSetting('goalWeek')) || 0 });
      if (defVer.current !== defaultsVersion()) {
        defVer.current = defaultsVersion();
        setPeriod(asPeriod(getDefault('statsPeriod')));
        setOffset(0);
        setSportSelState(startSports());
        setMetric(asMetric(getDefault('statsMetric')));
        setChartMode(asMode(getDefault('statsMode')));
      }
    }, []),
  );
  // Auswahl im Diagramm aufheben, wenn sich Zeitraum, Sportart oder Einteilung ändern
  useEffect(() => setSel(null), [period, offset, sportSel, colSel, chartMode]);

  // Nur Sportarten, zu denen es Touren gibt; eine gespeicherte Auswahl ohne Touren zählt nicht
  const usedSports = useMemo(() => sports.filter((sp) => allTours.some((t) => t.sport === sp.id)), [sports, allTours]);
  const activeSel = useMemo(() => {
    const ids = sportSel.filter((id) => usedSports.some((sp) => sp.id === id));
    return ids.length === usedSports.length ? [] : ids;
  }, [sportSel, usedSports]);

  // Sportarten, Sammlung und Zeitraum (oben oder angetippter Balken) wirken auf alles auf dieser Seite
  const fits = useMemo(() => scopeFilter({ sports: activeSel, collections: colSel }), [activeSel, colSel, allTours]); // eslint-disable-line react-hooks/exhaustive-deps
  const tours = useMemo(() => allTours.filter((t) => fits(t.sport, t.id)), [allTours, fits]);
  const visits = useMemo(() => allVisits.filter((v) => fits(v.sport, v.tour_id)), [allVisits, fits]);
  const range = useMemo(() => periodRange(period, offset), [period, offset]);

  const colorOf = useMemo(() => {
    const m = sportColors(sports);
    return (id: string) => m[id] ?? '#9A9A9A';
  }, [sports]);
  const sportName = (id: string) => sports.find((sp) => sp.id === id)?.name ?? 'Tour';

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
  const scope = { sports: activeSel, collections: colSel, from: shown.from, to: shown.to, title: shown.to - shown.from > 4e14 ? '' : shown.label };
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
    for (const t of shownTours) {
      const e = m.get(t.sport) ?? { n: 0, time: 0, dist: 0 };
      e.n++;
      e.time += t.moving_time;
      e.dist += t.distance;
      m.set(t.sport, e);
    }
    const list = [...m.entries()].map(([id, v]) => ({ id, ...v })).sort((a, b) => b.time - a.time);
    const max = Math.max(1, ...list.map((x) => x.time));
    return { list, max };
  }, [shownTours]);

  const shownVisits = useMemo(() => visits.filter((v) => inRange(v.started_at, shown)), [visits, shown]);
  // Verschiedene Gipfel je Sportart
  const peakSports = useMemo(
    () =>
      sports
        .map((sp) => ({ sp, count: new Set(shownVisits.filter((v) => v.sport === sp.id).map((v) => v.id)).size }))
        .filter((x) => x.count > 0),
    [sports, shownVisits],
  );
  const onlySport = peakSports.length > 1 && peakSports.some((x) => x.sp.id === peakSport) ? peakSport : null;
  const peaks = useMemo(() => summarizePeaks(onlySport ? shownVisits.filter((v) => v.sport === onlySport) : shownVisits), [shownVisits, onlySport]);
  const recs = useMemo(() => records(shownTours), [shownTours]);

  // Meine Strecken: mindestens zweimal in der Auswahl gemacht
  const routeCounts = useMemo(() => (t: Tour) => fits(t.sport, t.id) && inRange(t.started_at, shown), [fits, shown]);
  const routes = useRepeatedRoutes(allTours, routeCounts);

  // Kalender: springt zum gewählten Monat, bei längeren Zeiträumen zum letzten Monat darin
  useEffect(() => {
    const d = new Date(shown.to - shown.from > 40 * DAY ? Math.min(shown.to - 1, Date.now()) : shown.from);
    setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
  }, [shown.from, shown.to]);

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
  const sportLabel = activeSel.length === 0 ? 'Alle Sportarten' : activeSel.length === 1 ? sportName(activeSel[0]) : `${activeSel.length} Sportarten`;
  const collectionName = colSel.length > 0 ? collectionLabel(colSel, collections) : null;
  const filterLabel = [activeSel.length > 0 || !collectionName ? sportLabel : null, collectionName].filter(Boolean).join(' · ');
  const countWith = (ids: string[], cols = colSel) => {
    const f = scopeFilter({ sports: ids, collections: cols });
    return allTours.filter((t) => f(t.sport, t.id) && inRange(t.started_at, shown)).length;
  };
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

  /** Trennlinie zwischen den Bereichen einer Karte */
  const line = <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.line }} />;

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={[{ padding: 16, gap: 14, paddingBottom: barSpace + 24 }, PAGE]}>
      {/* genau so breit wie die Kacheln darunter */}
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <Chip fill label={sportLabel} active={activeSel.length > 0} onPress={() => setSheet('sport')} />
        <Chip fill label={PERIOD_LABEL[period]} onPress={() => setSheet('period')} />
        {collections.length > 0 && <Chip fill label={collectionLabel(colSel, collections)} active={!!collectionName} onPress={() => setSheet('collection')} />}
      </View>

      <View ref={shotRef} collapsable={false} style={{ gap: 14, backgroundColor: c.bg, paddingVertical: shooting ? 12 : 0, paddingHorizontal: shooting ? 4 : 0 }}>
      {shooting && (
        <Text style={{ fontSize: 15, fontWeight: '600', color: c.muted }}>Statistik · {filterLabel}</Text>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 38 }}>
        <Text style={{ flex: 1, fontSize: 22, fontWeight: '800', color: c.text }} numberOfLines={1} adjustsFontSizeToFit>
          {/* „September 2026“ passt neben dem Knopf nur auf breiteren Bildschirmen */}
          {sel != null && width < 400 && shown.short ? shown.short : shown.label}
        </Text>
        {shooting ? null : sel != null ? (
          <Chip fit plain label="Ganzer Zeitraum" onPress={() => setSel(null)} />
        ) : period !== 'Alle' ? (
          <View style={{ flexDirection: 'row' }}>
            <RoundButton icon={ChevronLeft} label="Früherer Zeitraum" onPress={() => setOffset((o) => o - 1)} />
            <RoundButton icon={ChevronRight} label="Späterer Zeitraum" disabled={offset === 0} style={{ marginLeft: 8 }} onPress={() => setOffset((o) => Math.min(0, o + 1))} />
          </View>
        ) : null}
      </View>

      <Tiles
        items={tiles.map((x) => ({
          label: x.label,
          value: x.value,
          sub: x.sub != null ? x.sub || ' ' : prevShown ? (
            <>
              <Text style={{ fontWeight: '700', color: trendColor(c, x.pct != null && x.pct > 0) }}>
                {x.pct == null ? '–' : `${x.pct > 0 ? '+' : ''}${x.pct} %`}
              </Text>
              {` gegen ${shown.prev}`}
            </>
          ) : undefined,
        }))}
      />

      <Card style={{ gap: 10 }}>
        <ChipRow count={2}>
          <Chip label={chartMode} onPress={() => setSheet('mode')} />
          <Chip label={metric} onPress={() => setSheet('metric')} />
        </ChipRow>
        <BarChart bars={bars} unit="" axis={false} valueLabel={barLabel} selected={sel} onSelect={setSel} />
        {chartSports.length > 1 && <ChartLegend mark="punkt" items={chartSports.map((sp) => ({ color: colorOf(sp.id), label: sp.name }))} />}
      </Card>

      {bySport.list.length > 0 && (
        <Card style={{ gap: 14 }}>
          <SectionTitle icon={Dumbbell}>Nach Sportart</SectionTitle>
          {bySport.list.map((x) => (
            // Name in eigener Zeile, damit er nie abgeschnitten wird
            <View key={x.id} style={{ gap: 2 }}>
              <Text style={{ fontSize: 15, fontWeight: '700', color: c.text }} numberOfLines={1}>{sportName(x.id)}</Text>
              <Text style={{ fontSize: 13, color: c.muted, marginBottom: 4 }} numberOfLines={1}>
                {x.n === 1 ? '1 Tour' : `${x.n} Touren`} · {duration(x.time)} · {km(x.dist)}
              </Text>
              <View style={[styles.track, { backgroundColor: c.surface2 }]}>
                <View style={[styles.fill, { width: `${Math.max(2, (x.time / bySport.max) * 100)}%`, backgroundColor: colorOf(x.id) }]} />
              </View>
            </View>
          ))}
        </Card>
      )}

      <Card style={{ gap: 14 }}>
        <SectionTitle icon={Mountain}>Gipfel</SectionTitle>
        {peakSports.length > 1 && (
          <ChipScroll>
            {peakSports.map(({ sp, count }) => {
              const on = onlySport === sp.id;
              return (
                <Chip
                  key={sp.id}
                  fit
                  label={String(count)}
                  name={`${sp.name}: ${count} Gipfel`}
                  active={on}
                  icon={<SportSymbol icon={sp.icon} size={18} color={on ? c.accentText : c.text} />}
                  onPress={() => setPeakSport(on ? null : sp.id)}
                />
              );
            })}
          </ChipScroll>
        )}
        {peaks.list.length === 0 ? (
          <Text style={{ fontSize: 13, color: c.muted }}>Keine Gipfel in diesem Zeitraum. Führt eine Tour näher als 50 m an einem Gipfel vorbei, wird er gesammelt.</Text>
        ) : (
          <>
            {peakSports.length > 1 && line}
            <View style={{ flexDirection: 'row' }}>
              {[
                { label: 'Verschiedene Gipfel', value: String(peaks.list.length) },
                { label: 'Gipfelbesuche gesamt', value: String(peaks.visits) },
                { label: 'Höchster Gipfel', value: peaks.list[0]?.ele != null ? meters(peaks.list[0].ele) : '–' },
              ].map((x, i) => (
                <View key={x.label} style={[styles.mini, i > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: c.line }]}>
                  <Text style={{ fontSize: 17, fontWeight: '800', color: c.text }} numberOfLines={1} adjustsFontSizeToFit>{x.value}</Text>
                  {/* Jedes Wort in eigener Zeile, sonst bricht iOS lange Wörter bei großer Schrift mittendrin um */}
                  <View style={{ alignSelf: 'stretch' }}>
                    {x.label.split(' ').map((word) => (
                      <Text key={word} style={{ fontSize: 13, color: c.muted, textAlign: 'center' }} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15}>{word}</Text>
                    ))}
                  </View>
                </View>
              ))}
            </View>
            {line}
            <View style={{ gap: 14 }}>
              <Text style={{ fontSize: 15, fontWeight: '700', color: c.text }}>Höchste Gipfel</Text>
              {peaks.list.slice(0, 3).map((x, i) => (
                <Pressable key={x.id} onPress={() => router.push(`/tour/${x.lastTour}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <PeakPin />
                  <Text style={{ flex: 1, fontSize: 15, color: c.text }} numberOfLines={1}>{i + 1}. {x.name}</Text>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: c.text }}>{meters(x.ele)}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable
              onPress={() => router.push({ pathname: '/gipfel', params: scopeParams(onlySport ? { ...scope, sports: [onlySport] } : scope) })}
              style={[styles.linkRow, { borderTopColor: c.line }]}
            >
              <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: c.text }}>Gesammelte Gipfel</Text>
              <Text style={{ fontSize: 15, color: c.muted }}>{peaks.list.length} · {peaks.visits}×</Text>
              <ChevronRight size={20} color={c.muted} />
            </Pressable>
          </>
        )}
      </Card>

      {allTours.length > 0 && (!shooting || !!routes?.length) && (
        <Card style={{ gap: 4 }}>
          <SectionTitle icon={Repeat}>Meine Strecken</SectionTitle>
          <Text style={{ fontSize: 13, color: c.muted, lineHeight: 18 }}>
            {!routes
              ? 'Touren werden verglichen …'
              : routes.length === 0
                ? scope.title
                  ? 'In diesem Zeitraum hast du keine Strecke mehrfach gemacht.'
                  : 'Noch keine Strecke mehrfach gemacht. Beim zweiten Mal erscheint sie hier.'
                : `Strecken, die du ${scope.title ? 'in diesem Zeitraum ' : ''}mindestens zweimal gemacht hast.`}
          </Text>
          {routes?.slice(0, 3).map((g, i) => <RouteRow key={g.base.id} group={g} first={i === 0} still={shooting} />)}
          {routes != null && routes.length > 3 && (
            <Pressable onPress={() => router.push({ pathname: '/strecken', params: scopeParams(scope) })} style={[styles.linkRow, { borderTopColor: c.line }]}>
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
          {recs.length === 0 && <Text style={{ fontSize: 13, color: c.muted, paddingVertical: 6 }}>Keine Touren dieser Sportart im Zeitraum.</Text>}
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
          <SectionTitle icon={Target}>{activeSel.length > 0 || collectionName ? `Ziele · nur ${filterLabel}` : 'Ziele'}</SectionTitle>
          {goals.week > 0 && <GoalBar label="Diese Woche" value={weekKm} goal={goals.week} />}
          {goals.year > 0 && <GoalBar label={`Jahr ${new Date().getFullYear()}`} value={yearKm} goal={goals.year} mark={yearShare} />}
        </Card>
      )}

      <Section icon={CalendarDays} title="Kalender" hint="Tage mit Tour sind farbig.">
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ flex: 1, fontSize: 17, fontWeight: '700', color: c.text }}>
            {month.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })}
          </Text>
          <RoundButton icon={ChevronLeft} label="Voriger Monat" onPress={() => setMonth((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))} />
          <RoundButton icon={ChevronRight} label="Nächster Monat" style={{ marginLeft: 8 }} onPress={() => setMonth((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))} />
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
                  <Text style={{ fontSize: 15, fontWeight: has ? '700' : '400', color: has ? '#1B1B1B' : c.text }}>{day}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </Section>

      <SportFilterSheet visible={sheet === 'sport'} sports={usedSports} value={activeSel} count={countWith} onApply={setSportSel} onClose={() => setSheet(null)} />
      <CollectionFilterSheet visible={sheet === 'collection'} collections={collections} value={colSel} count={(ids) => countWith(activeSel, ids)} onApply={setColSel} onClose={() => setSheet(null)} />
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
  mini: { flex: 1, alignItems: 'center', gap: 2, paddingHorizontal: 4 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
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
