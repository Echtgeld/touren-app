import { Camera, type CameraRef, GeoJSONSource, Layer, Map, UserLocation } from '@maplibre/maplibre-react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, ZoomOut } from 'lucide-react-native';
import { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LocateButton, MapTypeButton } from '@/components/MapTypeButton';
import { OptionSheet } from '@/components/OptionSheet';
import { GradeLegend } from '@/components/GradeLegend';
import { ProfileChart } from '@/components/ProfileChart';
import { RouteLayer } from '@/components/RouteLayer';
import { ValueGrid } from '@/components/ui';
import { getPoints, getTour, speedKindOf } from '@/lib/db';
import { clock, duration, km, kmh, meters, kmExact } from '@/lib/format';
import { bounds, buildProfile, gradeColors, gradeAt, toLineString } from '@/lib/geo';
import { PROFILE_KINDS } from '@/lib/profiles';
import { radius, shadow, useColors } from '@/theme/colors';
import { useMapType } from '@/theme/map';
import { useAppActive } from '@/lib/useAppActive';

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
  const bbox = useMemo(() => bounds(points), [points]);
  const profile = useMemo(() => buildProfile(points, speedKindOf(tour?.sport)), [points, tour?.sport]);
  const grades = useMemo(() => gradeColors(profile), [profile]);
  const [kindIdx, setKindIdx] = useState(Math.max(0, PROFILE_KINDS.findIndex((k) => k.id === params.art)));
  const [cursor, setCursor] = useState<number | null>(params.i != null ? Number(params.i) : null);
  const [pick, setPick] = useState(false);
  // Gezoomter Bereich im Diagramm (Meter von–bis), wird auf der Karte farbig markiert
  const [range, setRange] = useState<[number, number] | null>(null);
  const cameraRef = useRef<CameraRef>(null);
  const [showMe, setShowMe] = useState(false);
  const PADDING = { top: insets.top + 70, bottom: 380, left: 40, right: 40 };

  const rangePts = useMemo(() => (range ? profile.filter((q) => q.d >= range[0] && q.d <= range[1]) : []), [range, profile]);
  const rangeShape = useMemo<GeoJSON.Feature | null>(
    () =>
      rangePts.length > 1
        ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: rangePts.map((q) => [q.lon, q.lat]) } }
        : null,
    [rangePts],
  );

  function fitRange() {
    if (rangePts.length < 2) {
      if (bbox) cameraRef.current?.fitBounds(bbox, { padding: PADDING, duration: 500 });
      return;
    }
    let w = Infinity, so = Infinity, e = -Infinity, n = -Infinity;
    for (const q of rangePts) {
      w = Math.min(w, q.lon); e = Math.max(e, q.lon); so = Math.min(so, q.lat); n = Math.max(n, q.lat);
    }
    cameraRef.current?.fitBounds([w, so, e, n], { padding: PADDING, duration: 500 });
  }
  const kind = PROFILE_KINDS[kindIdx];
  const color = kind.id === 'hoehe' ? c.accent : c.route;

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
      <Map style={StyleSheet.absoluteFill} mapStyle={mapStyle} logo={false} compass compassHiddenFacingNorth={false} compassPosition={{ top: insets.top + 122, right: 19 }}>
        {bbox && <Camera ref={cameraRef} initialViewState={{ bounds: bbox, padding: { top: insets.top + 70, bottom: 360, left: 40, right: 40 } }} />}
        <RouteLayer shape={shape} />
        {rangeShape && (
          <GeoJSONSource id="bereich" data={rangeShape}>
            <Layer id="bereich-rand" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#ffffff', 'line-width': 10 }} />
            <Layer id="bereich-linie" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': ZOOM_COLOR, 'line-width': 6 }} />
          </GeoJSONSource>
        )}
        {marker && (
          <GeoJSONSource id="cursor" data={marker}>
            <Layer id="cursor-dot" type="circle" paint={{ 'circle-radius': 9, 'circle-color': color, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 3 }} />
          </GeoJSONSource>
        )}
        {showMe && <UserLocation />}
      </Map>
      )}

      <Pressable onPress={() => router.back()} style={[styles.round, { top: insets.top + 8, left: 16, backgroundColor: c.surface }, shadow]}>
        <ArrowLeft size={22} color={c.text} />
      </Pressable>
      <MapTypeButton scope="verlauf" style={{ position: 'absolute', top: insets.top + 8, right: 16 }} />
      <LocateButton cameraRef={cameraRef} onShow={() => setShowMe(true)} style={{ position: 'absolute', top: insets.top + 64, right: 16 }} />

      <View style={[styles.panel, { backgroundColor: c.surface, paddingBottom: insets.bottom + 12 }, shadow]}>
        <View style={styles.head}>
          <Pressable onPress={() => setPick(true)} style={[styles.select, { backgroundColor: c.surface2 }]}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: c.text }}>{kind.label}</Text>
            <ChevronDown size={18} color={c.text} />
          </Pressable>
          <View style={{ flex: 1 }} />
          <Pressable
            style={[styles.arrow, { backgroundColor: c.surface2 }]}
            onPress={() => setKindIdx((k) => (k + PROFILE_KINDS.length - 1) % PROFILE_KINDS.length)}
          >
            <ChevronLeft size={20} color={c.text} />
          </Pressable>
          <Pressable style={[styles.arrow, { backgroundColor: c.surface2 }]} onPress={() => setKindIdx((k) => (k + 1) % PROFILE_KINDS.length)}>
            <ChevronRight size={20} color={c.text} />
          </Pressable>
        </View>

        <ValueGrid items={values} columns={4} />

        <ProfileChart
          data={profile.map((q) => ({ x: q.d, y: kind.value(q) }))}
          unit={kind.unit}
          color={color}
          minRange={kind.minRange}
          decimals={kind.decimals}
          height={170}
          bands={kind.id === 'hoehe' ? grades : undefined}
          cursor={cursor}
          onCursor={setCursor}
          xRange={range}
          onZoom={setRange}
          onZoomEnd={fitRange}
        />
        {kind.id === 'hoehe' && <GradeLegend size={12} />}
        {range ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 14, height: 6, borderRadius: 3, backgroundColor: ZOOM_COLOR }} />
            <Text style={{ flex: 1, fontSize: 13, color: c.text }}>
              Bereich {km(range[0])} – {km(range[1])}: {km(range[1] - range[0])}
              {rangeClimb(rangePts)}
            </Text>
            <Pressable
              onPress={() => {
                setRange(null);
                if (bbox) cameraRef.current?.fitBounds(bbox, { padding: PADDING, duration: 500 });
              }}
              style={[styles.reset, { backgroundColor: c.surface2 }]}
            >
              <ZoomOut size={16} color={c.text} />
              <Text style={{ fontSize: 13, fontWeight: '600', color: c.text }}>Ganze Tour</Text>
            </Pressable>
          </View>
        ) : (
          <Text style={{ fontSize: 13, color: c.muted, textAlign: 'center' }}>
            {p ? 'Finger über das Diagramm ziehen, mit zwei Fingern zoomen' : 'Tippe ins Diagramm für die Stelle auf der Karte, mit zwei Fingern zoomen'}
          </Text>
        )}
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

/** Farbe des gezoomten Bereichs auf der Karte */
const ZOOM_COLOR = '#7048E8';

/** Auf- und Abstieg im gezoomten Bereich (grob, ab 3 m Änderung) */
function rangeClimb(pts: { ele: number | null }[]) {
  let up = 0;
  let down = 0;
  let ref: number | null = null;
  for (const q of pts) {
    if (q.ele == null) continue;
    if (ref == null) ref = q.ele;
    else if (q.ele - ref >= 3) { up += q.ele - ref; ref = q.ele; }
    else if (ref - q.ele >= 3) { down += ref - q.ele; ref = q.ele; }
  }
  return up || down ? `, ↗ ${Math.round(up)} m ↘ ${Math.round(down)} m` : '';
}

function fmtGrade(g: number | null) {
  return g == null ? '–' : `${g.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
}

const styles = StyleSheet.create({
  round: { position: 'absolute', width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  panel: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: radius.l, borderTopRightRadius: radius.l, padding: 16, gap: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  select: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 9, borderRadius: radius.pill },
  reset: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill },
  arrow: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
