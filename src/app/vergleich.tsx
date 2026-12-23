import { Stack, useLocalSearchParams } from 'expo-router';
import { Gauge, Scale, Timer } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ChartLegend } from '@/components/ChartLegend';
import { ProfileChart, useFadingCursor } from '@/components/ProfileChart';
import { type MapLine, RoutesMap } from '@/components/RoutesMap';
import { Card, commonFontSize, SectionTitle } from '@/components/ui';
import { getPoints, getTour, speedKindOf, type Tour } from '@/lib/db';
import { dateLong, durationExact, km, kmExact, kmh, meters, time, timeDiff } from '@/lib/format';
import { buildProfile } from '@/lib/geo';
import { usePcLayout } from '@/lib/platform';
import { align, bestAndWorst, loadTrack, type Stretch } from '@/lib/routeCompare';
import { useColors } from '@/theme/colors';

/** Zwei Fahrten derselben Strecke übereinander: a ist die ältere (blau), b die neuere (orange) */
export default function CompareScreen() {
  const c = useColors();
  const pc = usePcLayout();
  const insets = useSafeAreaInsets();
  const p = useLocalSearchParams<{ a: string; b: string }>();
  const a = useMemo(() => getTour(Number(p.a)), [p.a]);
  const b = useMemo(() => getTour(Number(p.b)), [p.b]);
  const [colorA, colorB] = [c.track, c.route];
  const samples = useMemo(() => {
    if (!a || !b) return [];
    const profile = (t: Tour) => buildProfile(getPoints(t.id), speedKindOf(t.sport));
    return align(profile(a), profile(b));
  }, [a, b]);
  const { gained, lost } = useMemo(() => bestAndWorst(samples), [samples]);
  const lines = useMemo<MapLine[]>(
    () =>
      a && b
        ? [
            // breite blaue Linie unter der schmaleren orangen: Gemeinsame Stücke zeigen beide Farben
            { lines: loadTrack(a).lines, color: colorA, width: 8 },
            { lines: loadTrack(b).lines, color: colorB, width: 3.5 },
          ]
        : [],
    [a, b, colorA, colorB],
  );
  const [cur, setCur, releaseCur] = useFadingCursor<number>();
  const [tableWidth, setTableWidth] = useState(0);
  const at = cur != null ? samples[cur] : null;
  const dots = useMemo(
    () => (at ? [{ at: [at.a.lon, at.a.lat] as [number, number], color: colorA }, { at: [at.b.lon, at.b.lat] as [number, number], color: colorB }] : []),
    [at, colorA, colorB],
  );

  if (!a || !b) {
    return (
      <>
        <Stack.Screen options={{ headerShown: true, title: 'Vergleich' }} />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg }}>
          <Text style={{ color: c.text }}>Tour nicht gefunden.</Text>
        </View>
      </>
    );
  }

  const timed = a.moving_time > 0 && b.moving_time > 0;
  const lead = a.moving_time - b.moving_time;
  const signed = (v: number, text: string) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${text}`;
  const rows = [
    { label: 'Zeit', a: durationExact(a.moving_time), b: durationExact(b.moving_time), d: timeDiff(-lead) },
    { label: 'Gesamtzeit', a: durationExact(a.total_time), b: durationExact(b.total_time), d: timeDiff(b.total_time - a.total_time) },
    { label: 'Distanz', a: kmExact(a.distance), b: kmExact(b.distance), d: signed(b.distance - a.distance, kmExact(Math.abs(b.distance - a.distance))) },
    { label: 'Ø-Tempo', a: kmh(a.avg_speed), b: kmh(b.avg_speed), d: signed(b.avg_speed - a.avg_speed, kmh(Math.abs(b.avg_speed - a.avg_speed))) },
    { label: 'Max. Tempo', a: kmh(a.max_speed), b: kmh(b.max_speed), d: signed(b.max_speed - a.max_speed, kmh(Math.abs(b.max_speed - a.max_speed))) },
    { label: 'Aufstieg', a: meters(a.ascent), b: meters(b.ascent), d: signed(Math.round(b.ascent - a.ascent), meters(Math.abs(b.ascent - a.ascent))) },
  ];
  // alle Werte der Tabelle gleich groß, auch lange Zeiten
  const valueSize = commonFontSize(rows.flatMap((r) => [r.a, r.b, r.d]), ((tableWidth - 3 * ROW_GAP) * CELL_FLEX) / (1 + 3 * CELL_FLEX), 15);
  const stretch = (s: Stretch) => `km ${de(s.from)} bis ${de(s.to)}`;
  const chart = { cursor: cur, onCursor: setCur, onRelease: releaseCur };

  return (
    <>
      {/* Zurück nur über den Pfeil: Beim Ziehen im Diagramm würde sonst die ganze Seite mitwischen */}
      <Stack.Screen options={{ gestureEnabled: false }} />
      <View style={{ flex: 1, flexDirection: pc ? 'row' : 'column', backgroundColor: c.bg }}>
        <RoutesMap lines={lines} dots={dots} />
        <ScrollView style={pc ? { width: 480, flexGrow: 0 } : { flex: 1 }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 24 }}>
          <View style={{ gap: 6 }}>
            <Text style={{ fontSize: 22, fontWeight: '800', color: c.text }}>
              {!timed ? 'Vergleich' : Math.abs(lead) < 1 ? 'Gleich schnell' : `Neuere Fahrt ${durationExact(Math.abs(lead))} ${lead > 0 ? 'schneller' : 'langsamer'}`}
            </Text>
            <RideLabel tour={a} color={colorA} />
            <RideLabel tour={b} color={colorB} />
          </View>

          {timed && samples.length > 0 && (
            <>
              <Card style={{ gap: 12 }}>
                <SectionTitle icon={Gauge}>Tempo</SectionTitle>
                <ProfileChart
                  unit="km/h"
                  color={colorA}
                  minRange={5}
                  data={samples.map((s) => ({ x: s.x, y: s.a.speed == null ? null : s.a.speed * 3.6 }))}
                  second={{ y: samples.map((s) => (s.b.speed == null ? null : s.b.speed * 3.6)), color: colorB }}
                  background={samples.map((s) => s.a.ele)}
                  label={(i) => `${speed(samples[i].a.speed)} / ${speed(samples[i].b.speed)} km/h`}
                  {...chart}
                />
                <ChartLegend items={[{ color: colorA, label: 'ältere' }, { color: colorB, label: 'neuere' }, { color: c.muted, label: 'Höhe (zum Vergleich)' }]} />
              </Card>

              <Card style={{ gap: 12 }}>
                <SectionTitle icon={Timer}>Vorsprung der neueren Fahrt</SectionTitle>
                <ProfileChart
                  unit="min"
                  color={colorB}
                  decimals={1}
                  minRange={0.5}
                  zero
                  data={samples.map((s) => ({ x: s.x, y: (s.ta - s.tb) / 60 }))}
                  label={(i) => `${timeDiff(samples[i].ta - samples[i].tb)} · ${km(samples[i].x)}`}
                  {...chart}
                />
                <Text style={{ fontSize: 13, lineHeight: 18, color: c.muted }}>
                  Steigt die Linie, ist die neuere Fahrt dort schneller. Fällt sie, ist sie langsamer. Pausen zählen nicht mit.
                </Text>
                {gained && <Gain label="Am meisten gewonnen" where={stretch(gained)} value={durationExact(gained.seconds)} />}
                {lost && <Gain label="Am meisten verloren" where={stretch(lost)} value={durationExact(-lost.seconds)} />}
              </Card>
            </>
          )}

          <Card style={{ gap: 2 }}>
            <SectionTitle icon={Scale}>Werte</SectionTitle>
            <View style={styles.row} onLayout={(e) => setTableWidth(e.nativeEvent.layout.width)}>
              <Text style={styles.label} />
              <Head color={colorA} label="ältere" />
              <Head color={colorB} label="neuere" />
              <Text style={[styles.cell, { color: c.muted, fontSize: 13 }]} numberOfLines={1}>Differenz</Text>
            </View>
            {rows.map((r) => (
              <View key={r.label} style={[styles.row, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
                <Text style={[styles.label, { color: c.muted }]} numberOfLines={1} allowFontScaling={false}>{r.label}</Text>
                <Text style={[styles.cell, { color: c.text, fontWeight: '700', fontSize: valueSize }]} numberOfLines={1} allowFontScaling={false}>{r.a}</Text>
                <Text style={[styles.cell, { color: c.text, fontWeight: '700', fontSize: valueSize }]} numberOfLines={1} allowFontScaling={false}>{r.b}</Text>
                <Text style={[styles.cell, { color: c.muted, fontSize: valueSize }]} numberOfLines={1} allowFontScaling={false}>{r.d}</Text>
              </View>
            ))}
          </Card>
        </ScrollView>
      </View>
    </>
  );
}

const de = (m: number) => (m / 1000).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const speed = (ms: number | null) => (ms == null ? '–' : (ms * 3.6).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));

function Swatch({ color }: { color: string }) {
  return <View style={{ width: 14, height: 4, borderRadius: 2, backgroundColor: color }} />;
}

function RideLabel({ tour, color }: { tour: Tour; color: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Swatch color={color} />
      <Text style={{ flex: 1, fontSize: 14, color: c.text }} numberOfLines={1}>
        {dateLong(tour.started_at)} · {time(tour.started_at)} · {tour.name}
      </Text>
    </View>
  );
}

function Head({ color, label }: { color: string; label: string }) {
  const c = useColors();
  return (
    <View style={[styles.cell, { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 5 }]}>
      <Swatch color={color} />
      <Text style={{ fontSize: 13, color: c.muted }} numberOfLines={1}>{label}</Text>
    </View>
  );
}

function Gain({ label, where, value }: { label: string; where: string; value: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, fontWeight: '600', color: c.text }}>{label}</Text>
        <Text style={{ fontSize: 13, color: c.muted }}>{where}</Text>
      </View>
      <Text style={{ fontSize: 16, fontWeight: '700', color: c.text }}>{value}</Text>
    </View>
  );
}

/** Tabelle „Werte“: Abstand und Breite der Spalten im Verhältnis zur Beschriftung */
const ROW_GAP = 6;
const CELL_FLEX = 1.03;

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: ROW_GAP, minHeight: 38 },
  label: { flex: 1, fontSize: 13 },
  cell: { flex: CELL_FLEX, fontSize: 15, textAlign: 'right', fontVariant: ['tabular-nums'] },
});
