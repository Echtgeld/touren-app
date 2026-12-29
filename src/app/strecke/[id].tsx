import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ArrowLeftRight, ChevronRight, ListChecks, TrendingUp } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CheckBox } from '@/components/BottomSheet';
import { type MapLine, RoutesMap } from '@/components/RoutesMap';
import { RunsChart } from '@/components/RunsChart';
import { PlaceLine } from '@/components/TourRow';
import { SportSymbol } from '@/components/SportSymbol';
import { Button, BUTTON_HEIGHT, Card, SectionTitle, Segmented, ValueGrid } from '@/components/ui';
import { getSport, listTourPeaks, listTours, type Tour } from '@/lib/db';
import { dateLong, durationExact, km, kmh, speedDiff, time, timeDiff } from '@/lib/format';
import { tourPlace } from '@/lib/places';
import { usePcLayout } from '@/lib/platform';
import { deviations, loadTrack, sameWay } from '@/lib/routeCompare';
import { fastest, routeName, routeOf, sameText } from '@/lib/sameRoute';
import { FLOAT_GAP, radius, shadow, SIDE_WIDTH, trendColor, useColors } from '@/theme/colors';

const METRICS = ['Zeit', 'Ø-Tempo'] as const;
/** Farben abweichender Wege, auch bei Farbsehschwäche untereinander und vom Blau der Strecke zu unterscheiden */
const OFF_COLORS = ['#E8642C', '#8A1C7C', '#12A594'];
/** Andere Wege, für die keine eigene Farbe übrig ist */
const OFF_REST = '#5F6368';

type Shape = { lines: number[][][]; off: number[][][]; length: number; /** 0 = üblicher Weg, sonst Nummer des anderen Wegs. Gleiche Umwege haben dieselbe Nummer */ way: number };

/** Eine Strecke mit allen Fahrten: Karte mit allen Spuren, Entwicklung und Auswahl für den Vergleich */
export default function RouteScreen() {
  const c = useColors();
  const pc = usePcLayout();
  const insets = useSafeAreaInsets();
  const tourId = Number(useLocalSearchParams<{ id: string }>().id);
  const [tours, setTours] = useState<Tour[]>(listTours);
  useFocusEffect(useCallback(() => setTours(listTours()), []));
  const group = useMemo(() => routeOf(tourId, tours), [tourId, tours]);
  const [metric, setMetric] = useState<(typeof METRICS)[number]>('Zeit');
  /** angehakte Fahrten, höchstens zwei */
  const [picked, setPicked] = useState<number[]>([]);
  const toggle = (id: number) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p.slice(-1), id]));

  // Genaue Spuren nacheinander laden, damit die Seite auch bei vielen Fahrten sofort bedienbar ist
  const [shapes, setShapes] = useState<Map<number, Shape>>(new Map());
  useEffect(() => {
    if (!group) return;
    let alive = true;
    (async () => {
      const wait = () => new Promise((r) => setTimeout(r, 0));
      await wait();
      if (!alive) return;
      const ref = loadTrack(group.base);
      const out = new Map<number, Shape>();
      const ways: ReturnType<typeof loadTrack>[] = [];
      let shownAt = Date.now();
      for (const t of group.runs) {
        const track = loadTrack(t);
        const d = t.id === group.base.id ? { lines: [], length: 0 } : deviations(track, ref);
        let way = 0;
        if (d.length > 0) {
          way = ways.findIndex((w) => sameWay(w, track)) + 1;
          if (!way) way = ways.push(track);
        }
        out.set(t.id, { lines: track.lines, off: d.lines, length: d.length, way });
        if (Date.now() - shownAt > 400) {
          setShapes(new Map(out));
          shownAt = Date.now();
        }
        await wait();
        if (!alive) return;
      }
      setShapes(out);
    })();
    return () => {
      alive = false;
    };
  }, [group]);

  // Farbe je Weg: Blau ist der übliche, jeder andere Weg hat seine eigene
  const colors = useMemo(() => {
    const m = new Map<number, string>();
    for (const t of group?.runs ?? []) {
      const way = shapes.get(t.id)?.way ?? 0;
      m.set(t.id, way ? (OFF_COLORS[way - 1] ?? OFF_REST) : c.track);
    }
    return m;
  }, [group, shapes, c.track]);
  const offCount = [...shapes.values()].filter((s) => s.length > 0).length;

  const mapLines = useMemo<MapLine[]>(() => {
    if (!group) return [];
    const opacity = picked.length ? 0.35 : 1;
    // Bis die genauen Spuren da sind, die gespeicherte Vorschau-Linie
    const linesOf = (t: Tour) => shapes.get(t.id)?.lines ?? (t.line ? [JSON.parse(t.line) as number[][]] : []);
    // älteste zuerst, neuere liegen darüber
    const order = [...group.runs].reverse();
    return [
      ...order.map((t) => ({ lines: linesOf(t), color: c.track, width: 3.5, opacity })),
      ...order.filter((t) => shapes.get(t.id)?.length).map((t) => ({ lines: shapes.get(t.id)!.off, color: colors.get(t.id)!, width: 5, opacity })),
      ...order.filter((t) => picked.includes(t.id)).map((t) => ({ lines: linesOf(t), color: colors.get(t.id)!, width: 6 })),
    ];
  }, [group, shapes, colors, picked, c.track]);

  if (!group) {
    return (
      <>
        <Stack.Screen options={{ headerShown: true, title: 'Strecke' }} />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg }}>
          <Text style={{ fontSize: 15, color: c.text }}>Strecke nicht gefunden.</Text>
        </View>
      </>
    );
  }

  const { runs, opposite, base } = group;
  const sport = getSport(base.sport);
  const best = fastest(runs);
  const timed = runs.filter((t) => t.moving_time > 0);
  const byAge = [...timed].reverse();
  const totalTime = timed.reduce((a, t) => a + t.moving_time, 0);
  const isTime = metric === 'Zeit';
  const valueOf = (t: Tour) => (isTime ? t.moving_time : t.avg_speed);
  const bestIdx = byAge.reduce((a, t, i) => (a < 0 || (isTime ? valueOf(t) < valueOf(byAge[a]) : valueOf(t) > valueOf(byAge[a])) ? i : a), -1);
  const shortDate = (t: number) => new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });
  // Ort und Gipfel wie bei der typischen Fahrt, an der die anderen gemessen werden
  const place = tourPlace(base);
  const peaks = listTourPeaks(base.id).length;
  // Uhrzeit nur, wenn es am selben Tag mehrere Fahrten gab, sonst wird die Zeile zu lang
  const days = runs.map((t) => new Date(t.started_at).toDateString());
  const twice = new Set(days.filter((d, i) => days.indexOf(d) !== i));
  const pickedRuns = runs.filter((t) => picked.includes(t.id));

  return (
    <>
      {/* Zurück nur über den Pfeil, wie auf allen Seiten mit Diagramm */}
      <Stack.Screen options={{ gestureEnabled: false }} />
      <View style={{ flex: 1, flexDirection: pc ? 'row' : 'column', backgroundColor: c.bg }}>
        <RoutesMap lines={mapLines} height={360} />
        <View style={pc ? { width: SIDE_WIDTH } : { flex: 1 }}>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 110 }}>
            <View style={{ gap: 4 }}>
              <Text style={{ fontSize: 22, fontWeight: '800', color: c.text }}>{routeName(group)}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <SportSymbol icon={sport?.icon} size={18} />
                <Text style={{ flex: 1, fontSize: 13, color: c.muted }}>
                  {sport?.name ?? 'Tour'} · {runs.length}× · {km(base.distance)}{peaks > 0 ? ` · ▲ ${peaks}` : ''}
                </Text>
              </View>
              {place && <PlaceLine place={place} />}
              {runs.length > 1 && (
                <Text style={{ fontSize: 13, lineHeight: 18, color: c.muted }}>
                  {shapes.size < runs.length
                    ? 'Wege werden verglichen …'
                    : offCount === 0
                      ? 'Alle Fahrten folgen demselben Weg (blau).'
                      : `Blau: üblicher Weg.\nFarbig: Hier ${offCount === 1 ? 'verlief eine Fahrt' : `verliefen ${offCount} Fahrten`} anders.`}
                </Text>
              )}
            </View>

            {byAge.length > 1 && best && (
              // Höchstens so hoch, dass der Bereich am Handy zusammen mit der Karte auf den Bildschirm passt (414 × 896)
              <Card style={{ gap: 6, paddingTop: 12, paddingBottom: 14 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <SectionTitle icon={TrendingUp}>Entwicklung</SectionTitle>
                  <Segmented small options={METRICS} value={metric} onChange={setMetric} />
                </View>
                <RunsChart
                  key={metric}
                  best={bestIdx}
                  onOpen={(i) => router.push(`/tour/${byAge[i].id}`)}
                  format={(v) => (isTime ? durationExact(v) : kmh(v))}
                  runs={byAge.map((t) => ({ value: valueOf(t), short: shortDate(t.started_at), text: `${dateLong(t.started_at)} · ${durationExact(t.moving_time)} · ${kmh(t.avg_speed)}` }))}
                />
                <ValueGrid
                  columns={2}
                  gap={8}
                  large
                  fixed
                  items={
                    isTime
                      ? [
                          { label: 'Bestzeit', value: durationExact(best.moving_time) },
                          { label: 'Durchschnitt', value: durationExact(totalTime / timed.length) },
                          { label: 'Zuletzt', value: durationExact(timed[0].moving_time) },
                          { label: 'Seit Beginn', value: timeDiff(timed[0].moving_time - byAge[0].moving_time), color: trendColor(c, Math.round(timed[0].moving_time - byAge[0].moving_time) < 0) },
                        ]
                      : [
                          { label: 'Bestes', value: kmh(byAge[bestIdx].avg_speed) },
                          { label: 'Durchschnitt', value: kmh(timed.reduce((a, t) => a + t.distance, 0) / totalTime) },
                          { label: 'Zuletzt', value: kmh(timed[0].avg_speed) },
                          { label: 'Seit Beginn', value: speedDiff(timed[0].avg_speed - byAge[0].avg_speed), color: trendColor(c, Math.round((timed[0].avg_speed - byAge[0].avg_speed) * 36) > 0) },
                        ]
                  }
                />
              </Card>
            )}

            <Card style={{ gap: 4 }}>
              <SectionTitle icon={ListChecks}>Alle Fahrten</SectionTitle>
              {runs.length > 1 && (
                <View style={{ gap: 4, paddingBottom: 4 }}>
                  <Text style={{ fontSize: 13, lineHeight: 18, color: c.muted }}>Fahrt antippen hebt sie auf der Karte hervor. Hake zwei an, um sie zu vergleichen.</Text>
                  <Text style={{ fontSize: 13, lineHeight: 18, color: c.muted }}>Der Strich hat dieselbe Farbe wie auf der Karte. Der Pfeil öffnet die Tour.</Text>
                </View>
              )}
              {runs.map((t) => {
                const on = picked.includes(t.id);
                const off = shapes.get(t.id)?.length ?? 0;
                return (
                  <View key={t.id} style={[styles.run, { borderTopColor: c.line }]}>
                    <Pressable
                      onPress={() => toggle(t.id)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={`Fahrt vom ${dateLong(t.started_at)}`}
                      style={styles.pick}
                    >
                      <CheckBox on={on} />
                      <View style={{ width: 6, height: 34, borderRadius: 3, backgroundColor: colors.get(t.id) }} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={{ fontSize: 15, fontWeight: on ? '700' : '500', color: c.text }} numberOfLines={1}>
                          {/* bei zwei Fahrten am selben Tag Uhrzeit statt Wochentag, damit alle Zeilen gleich groß bleiben */}
                          {twice.has(new Date(t.started_at).toDateString()) ? `${dateLong(t.started_at).replace(/^\D+/, '')} · ${time(t.started_at)}` : dateLong(t.started_at)}
                        </Text>
                        <Text style={{ fontSize: 13, color: c.muted }} numberOfLines={1}>
                          {kmh(t.avg_speed)} · {off > 0 ? `${km(off)} anders` : km(t.distance)}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 2 }}>
                        <Text style={{ fontSize: 15, fontWeight: '700', color: c.text, fontVariant: ['tabular-nums'] }}>{t.moving_time > 0 ? durationExact(t.moving_time) : '–'}</Text>
                        {best && t.moving_time > 0 && (
                          <Text style={{ fontSize: 13, color: trendColor(c, t.id === best.id), fontWeight: t.id === best.id ? '700' : '400', fontVariant: ['tabular-nums'] }}>
                            {t.id === best.id ? 'Bestzeit' : timeDiff(t.moving_time - best.moving_time)}
                          </Text>
                        )}
                      </View>
                    </Pressable>
                    <Pressable hitSlop={8} accessibilityLabel="Tour öffnen" onPress={() => router.push(`/tour/${t.id}`)} style={styles.open}>
                      <ChevronRight size={20} color={c.muted} />
                    </Pressable>
                  </View>
                );
              })}
            </Card>

            {opposite.length > 0 && (
              <Pressable onPress={() => router.push(`/strecke/${opposite[0].id}`)}>
                <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <ArrowLeftRight size={20} color={c.accent} />
                  <Text style={{ flex: 1, fontSize: 17, fontWeight: '600', color: c.text }}>In Gegenrichtung</Text>
                  <Text style={{ fontSize: 15, color: c.muted }}>{opposite.length}×</Text>
                  <ChevronRight size={20} color={c.muted} />
                </Card>
              </Pressable>
            )}

            <Text style={{ fontSize: 13, lineHeight: 18, color: c.muted }}>
              Als dieselbe Strecke gilt: {sameText()} Hin- und Gegenrichtung zählen getrennt. Zeit = Bewegungszeit.
            </Text>
          </ScrollView>
          {picked.length > 0 && (
            <View style={[styles.bar, { bottom: Math.max(insets.bottom, FLOAT_GAP) }]}>
              {pickedRuns.length === 2 ? (
                <Button
                  title="Diese zwei vergleichen"
                  icon={ArrowLeftRight}
                  style={shadow}
                  // die ältere zuerst
                  onPress={() => router.push({ pathname: '/vergleich', params: { a: String(pickedRuns[1].id), b: String(pickedRuns[0].id) } })}
                />
              ) : (
                <View style={[styles.hint, shadow, { backgroundColor: c.surface, borderColor: c.line }]}>
                  <Text style={{ fontSize: 15, fontWeight: '600', color: c.text }}>Noch eine Fahrt anhaken</Text>
                </View>
              )}
            </View>
          )}
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  run: { flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth },
  pick: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  open: { paddingLeft: 10, paddingVertical: 14 },
  bar: { position: 'absolute', left: FLOAT_GAP, right: FLOAT_GAP },
  hint: { height: BUTTON_HEIGHT, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
});
