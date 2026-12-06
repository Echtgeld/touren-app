import { Camera, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MapTypeButton } from '@/components/MapTypeButton';
import { OptionSheet } from '@/components/OptionSheet';
import { ProfileChart } from '@/components/ProfileChart';
import { RouteLayer } from '@/components/RouteLayer';
import { ValueGrid } from '@/components/ui';
import { getPoints, getTour } from '@/lib/db';
import { clock, duration, km, kmh, meters } from '@/lib/format';
import { bounds, buildProfile, GRADE_COLORS, gradeColors, gradeAt, toLineString } from '@/lib/geo';
import { PROFILE_KINDS } from '@/lib/profiles';
import { radius, shadow, useColors } from '@/theme/colors';
import { useMapType } from '@/theme/map';

/** Große Ansicht: Karte + Profil mit Cursor, die Position wird auf der Karte markiert */
export default function ProfileView() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { mapStyle } = useMapType('verlauf');
  const params = useLocalSearchParams<{ id: string; art?: string; i?: string }>();
  const tourId = Number(params.id);
  const tour = useMemo(() => getTour(tourId), [tourId]);
  const points = useMemo(() => getPoints(tourId), [tourId]);
  const shape = useMemo(() => toLineString(points), [points]);
  const bbox = useMemo(() => bounds(points), [points]);
  const profile = useMemo(() => buildProfile(points), [points]);
  const grades = useMemo(() => gradeColors(profile), [profile]);
  const [kindIdx, setKindIdx] = useState(Math.max(0, PROFILE_KINDS.findIndex((k) => k.id === params.art)));
  const [cursor, setCursor] = useState<number | null>(params.i != null ? Number(params.i) : null);
  const [pick, setPick] = useState(false);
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
        { label: 'Distanz', value: km(p.d) },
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
          { label: 'Distanz', value: km(tour.distance) },
          { label: 'Ø-Tempo', value: kmh(tour.avg_speed) },
          { label: 'Max. Tempo', value: kmh(tour.max_speed) },
        ];

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Map style={StyleSheet.absoluteFill} mapStyle={mapStyle} logo={false} compass compassHiddenFacingNorth={false} compassPosition={{ top: insets.top + 66, right: 19 }}>
        {bbox && <Camera initialViewState={{ bounds: bbox, padding: { top: insets.top + 70, bottom: 360, left: 40, right: 40 } }} />}
        <RouteLayer shape={shape} />
        {marker && (
          <GeoJSONSource id="cursor" data={marker}>
            <Layer id="cursor-dot" type="circle" paint={{ 'circle-radius': 9, 'circle-color': color, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 3 }} />
          </GeoJSONSource>
        )}
      </Map>

      <Pressable onPress={() => router.back()} style={[styles.round, { top: insets.top + 8, left: 16, backgroundColor: c.surface }, shadow]}>
        <ArrowLeft size={22} color={c.text} />
      </Pressable>
      <MapTypeButton scope="verlauf" style={{ position: 'absolute', top: insets.top + 8, right: 16 }} />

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
        />
        <Text style={{ fontSize: 13, color: c.muted, textAlign: 'center' }}>
          {p ? 'Finger über das Diagramm ziehen' : 'Tippe ins Diagramm, um die Stelle auf der Karte zu sehen'}
        </Text>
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

const styles = StyleSheet.create({
  round: { position: 'absolute', width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  panel: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: radius.l, borderTopRightRadius: radius.l, padding: 16, gap: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  select: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 9, borderRadius: radius.pill },
  arrow: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
