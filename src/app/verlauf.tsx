import { type CameraRef, GeoJSONSource, Layer, UserLocation } from '@maplibre/maplibre-react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, ChevronLeft, ChevronRight, Expand } from 'lucide-react-native';
import { useMemo, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Chip } from '@/components/Chip';
import { AppMap } from '@/components/AppMap';
import { MapCamera } from '@/components/MapCamera';
import { LocateButton, MapRoundButton, MapTypeButton, PeakButton } from '@/components/MapTypeButton';
import { OptionSheet } from '@/components/OptionSheet';
import { HeightHint, SpeedLegend } from '@/components/ChartLegend';
import { GradeLayer } from '@/components/GradeLayer';
import { GradeLegend } from '@/components/GradeLegend';
import { ProfileChart, useFadingCursor } from '@/components/ProfileChart';
import { PeakLayer } from '@/components/PeakLayer';
import { RouteLayer } from '@/components/RouteLayer';
import { RoundButton, ValueGrid } from '@/components/ui';
import { getPoints, getTour, listTourPeaks, speedKindOf } from '@/lib/db';
import { clock, duration, km, kmh, meters, kmExact } from '@/lib/format';
import { ZOOM_COLOR, ZOOM_FOOT_HEIGHT, ZoomFoot } from '@/components/ZoomFoot';
import { bounds, buildProfile, climbText, gradeColors, gradeAt, speedColors, toLineString } from '@/lib/geo';
import { fitBox } from '@/lib/mapFit';
import { PROFILE_KINDS } from '@/lib/profiles';
import { FLOAT_GAP, floatPanel, mapTop, shadow, useColors } from '@/theme/colors';
import { useMapType } from '@/theme/map';
import { useAppActive } from '@/lib/useAppActive';
import { useZoomFit } from '@/lib/useZoomFit';
import { useNearPeaks } from '@/lib/useNearPeaks';

const NONE: (string | null)[] = [];

/** Große Ansicht: Karte + Profil mit Cursor, die Position wird auf der Karte markiert */
export default function ProfileView() {
  const appActive = useAppActive();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { mapStyle } = useMapType('verlauf');
  const params = useLocalSearchParams<{ id: string; art?: string; i?: string }>();
  const tourId = Number(params.id);
  const tour = useMemo(() => getTour(tourId), [tourId]);
  const points = useMemo(() => getPoints(tourId), [tourId]);
  const shape = useMemo(() => toLineString(points), [points]);
  const reached = useMemo(() => listTourPeaks(tourId), [tourId]);
  const coords = useMemo(() => points.map((p) => [p.lon, p.lat]), [points]);
  const near = useNearPeaks(coords, 'tour');
  const bbox = useMemo(() => bounds(points), [points]);
  const profile = useMemo(() => buildProfile(points, speedKindOf(tour?.sport)), [points, tour?.sport]);
  const elevations = useMemo(() => profile.map((q) => q.ele), [profile]);
  const grades = useMemo(() => gradeColors(profile), [profile]);
  const speeds = useMemo(() => speedColors(profile), [profile]);
  const hasEle = useMemo(() => profile.some((q) => q.ele != null), [profile]);
  const [kindIdx, setKindIdx] = useState(Math.max(0, PROFILE_KINDS.findIndex((k) => k.id === params.art)));
  // Cursor verschwindet ein paar Sekunden nach dem Loslassen
  const [cursor, setCursor, releaseCursor] = useFadingCursor<number>(params.i != null ? Number(params.i) : null);
  const [pick, setPick] = useState(false);
  // Gezoomter Bereich im Diagramm (Meter von–bis), wird auf der Karte farbig markiert
  const [range, setRange] = useState<[number, number] | null>(null);
  const cameraRef = useRef<CameraRef>(null);
  const [showMe, setShowMe] = useState(false);
  const PADDING = { top: insets.top + 70, bottom: FLOAT_GAP + PANEL_HEIGHT + 24, left: 40, right: 70 };
  const win = useWindowDimensions();

  const rangePts = useMemo(() => (range ? profile.filter((q) => q.d >= range[0] && q.d <= range[1]) : []), [range, profile]);
  const rangeShape = useMemo<GeoJSON.Feature | null>(
    () =>
      rangePts.length > 1
        ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: rangePts.map((q) => [q.lon, q.lat]) } }
        : null,
    [rangePts],
  );

  function showAll() {
    setRange(null);
    if (bbox) cameraRef.current?.fitBounds(fitBox(bbox, win, PADDING), { padding: PADDING, duration: 500 });
  }

  useZoomFit(range, () => {
    if (rangePts.length < 2) {
      if (bbox) cameraRef.current?.fitBounds(fitBox(bbox, win, PADDING), { padding: PADDING, duration: 500 });
      return;
    }
    let w = Infinity, so = Infinity, e = -Infinity, n = -Infinity;
    for (const q of rangePts) {
      w = Math.min(w, q.lon); e = Math.max(e, q.lon); so = Math.min(so, q.lat); n = Math.max(n, q.lat);
    }
    cameraRef.current?.fitBounds(fitBox([w, so, e, n], win, PADDING), { padding: PADDING, duration: 500 });
  });
  const kind = PROFILE_KINDS[kindIdx];
  const color = c.elevation;
  // Die Karte zeigt Steigung oder Tempo in denselben Farben wie das Diagramm
  const bands = kind.id === 'hoehe' ? grades : speeds?.colors ?? NONE;
  const colored = kind.id === 'hoehe' ? hasEle : !!speeds;

  const p = cursor != null ? profile[cursor] : null;
  const marker = useMemo<GeoJSON.Feature | null>(
    () => (p ? { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } } : null),
    [p],
  );

  if (!tour) return null;
  const t0 = profile[0]?.t ?? tour.started_at;

  const values = p
    ? [
        { label: 'Zeit', value: clock((p.t - t0) / 1000) },
        // Wert an der gewählten Stelle, darunter die ganze Strecke (sonst sieht es nach einem Widerspruch zur Achse aus)
        { label: `von ${kmExact(profile[profile.length - 1]?.d ?? tour.distance)}`, value: kmExact(p.d) },
        kind.id === 'hoehe'
          ? { label: 'Höhe', value: meters(p.ele) }
          : { label: 'Tempo', value: kmh(p.speed) },
        kind.id === 'hoehe'
          ? { label: 'Steigung', value: fmtGrade(gradeAt(profile, cursor!)) }
          : { label: 'Höhe', value: meters(p.ele) },
      ]
    : kind.id === 'hoehe'
      ? [
          { label: 'Aufstieg', value: meters(tour.ascent) },
          { label: 'Abstieg', value: meters(tour.descent) },
          { label: 'Höchster Punkt', value: meters(tour.max_ele) },
          { label: 'Tiefster Punkt', value: meters(tour.min_ele) },
        ]
      : [
          { label: 'Zeit', value: duration(tour.moving_time) },
          { label: 'Distanz', value: kmExact(tour.distance) },
          { label: 'Ø-Tempo', value: kmh(tour.avg_speed) },
          { label: 'Max. Tempo', value: kmh(tour.max_speed) },
        ];

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {appActive && (
      <AppMap
        style={StyleSheet.absoluteFill}
        mapStyle={mapStyle}
        cameraRef={cameraRef}
        controlsTop={mapTop(insets.top)}
        controlsBottom={FLOAT_GAP + PANEL_HEIGHT + 8}
        controls={[
          <PeakButton key="gipfel" peaks={near} />,
          <MapRoundButton key="alles" icon={Expand} label="Ganze Tour zeigen" onPress={showAll} />,
          <LocateButton key="ort" cameraRef={cameraRef} onShow={() => setShowMe(true)} />,
          <MapTypeButton key="typ" scope="verlauf" />,
        ]}
      >
        {bbox && <MapCamera ref={cameraRef} initialViewState={{ bounds: fitBox(bbox, win, PADDING), padding: PADDING }} />}
        <RouteLayer shape={shape} />
        <GradeLayer active={colored} points={profile} grades={bands} range={range} />
        {rangeShape && !colored && (
          <GeoJSONSource id="bereich" data={rangeShape}>
            <Layer id="bereich-rand" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#ffffff', 'line-width': 10 }} />
            <Layer id="bereich-linie" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': ZOOM_COLOR, 'line-width': 6 }} />
          </GeoJSONSource>
        )}
        <PeakLayer mode={near.mode} more={near.peaks} reached={reached} />
        {marker && (
          <GeoJSONSource id="cursor" data={marker}>
            <Layer id="cursor-dot" type="circle" paint={{ 'circle-radius': 9, 'circle-color': color, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 3 }} />
          </GeoJSONSource>
        )}
        {showMe && <UserLocation />}
      </AppMap>
      )}

      {/* Wischen vom Rand zurück ausschalten, sonst bewegt sich beim Ziehen im Diagramm die ganze Seite */}
      <Stack.Screen options={{ gestureEnabled: false }} />
      <MapRoundButton icon={ArrowLeft} label="Zurück" onPress={() => router.back()} style={{ position: 'absolute', top: mapTop(insets.top), left: FLOAT_GAP }} />

      {/* schwebendes Fenster wie bei Komoot */}
      <View style={[styles.panel, { backgroundColor: c.surface, height: PANEL_HEIGHT }, shadow]}>
        <View style={styles.head}>
          <Chip fit small label={kind.label} onPress={() => setPick(true)} />
          <View style={{ flex: 1 }}>{kind.id === 'tempo' && hasEle && <HeightHint size={12} />}</View>
          <RoundButton icon={ChevronLeft} label="Vorheriges Diagramm" onPress={() => setKindIdx((k) => (k + PROFILE_KINDS.length - 1) % PROFILE_KINDS.length)} />
          <RoundButton icon={ChevronRight} label="Nächstes Diagramm" onPress={() => setKindIdx((k) => (k + 1) % PROFILE_KINDS.length)} />
        </View>

        <View style={{ height: VALUES_HEIGHT }}>
          <ValueGrid items={values} columns={4} fixed />
        </View>

        <ProfileChart
          data={profile.map((q) => ({ x: q.d, y: kind.value(q) }))}
          unit={kind.unit}
          color={color}
          minRange={kind.minRange}
          decimals={kind.decimals}
          height={CHART_HEIGHT}
          background={kind.id === 'tempo' ? elevations : undefined}
          bands={bands}
          cursor={cursor}
          onCursor={setCursor}
          onRelease={releaseCursor}
          xRange={range}
          onZoom={setRange}
        />
        {/* Legende und Fußzeile haben eine feste Höhe: Das Fenster bleibt beim Umschalten und Zoomen gleich groß */}
        <View style={styles.legend}>{kind.id === 'hoehe' ? <GradeLegend size={12} /> : speeds && <SpeedLegend steps={speeds.steps} size={12} />}</View>
        <ZoomFoot
          text={range ? `${km(range[1] - range[0])}${climbText(rangePts)}` : null}
          hint="Ziehen zeigt die Stelle, zwei Finger zoomen"
          onReset={showAll}
        />
      </View>

      <OptionSheet
        visible={pick}
        title="Diagramm"
        value={kind.id}
        options={PROFILE_KINDS.map((k) => ({ id: k.id, label: k.label }))}
        onSelect={(id) => setKindIdx(PROFILE_KINDS.findIndex((k) => k.id === id))}
        onClose={() => setPick(false)}
      />
    </View>
  );
}

function fmtGrade(g: number | null) {
  return g == null ? '–' : `${g.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
}

/** Schwebendes Fenster, immer gleich hoch */
const PAD = 14;
const ROW_GAP = 10;
const HEAD_HEIGHT = 32;
const VALUES_HEIGHT = 40;
const CHART_HEIGHT = 130;
const LEGEND_HEIGHT = 16;
const PANEL_HEIGHT = 2 * PAD + HEAD_HEIGHT + VALUES_HEIGHT + CHART_HEIGHT + LEGEND_HEIGHT + ZOOM_FOOT_HEIGHT + 4 * ROW_GAP;

const styles = StyleSheet.create({
  panel: { ...floatPanel, padding: PAD, gap: ROW_GAP },
  legend: { height: LEGEND_HEIGHT, justifyContent: 'center' },
  head: { height: HEAD_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: 8 },
});
