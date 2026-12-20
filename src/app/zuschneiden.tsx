import { Camera, type CameraRef, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { ArrowDownRight, ArrowUpRight, Expand, MoveHorizontal, Scissors, Timer, X } from 'lucide-react-native';
import { useMemo, useRef, useState } from 'react';
import { Alert, type GestureResponderEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MapRoundButton, MapTypeButton } from '@/components/MapTypeButton';
import { ProfileChart } from '@/components/ProfileChart';
import { getPoints, getTour, speedKindOf, trimTour } from '@/lib/db';
import { clock, kmExact, meters, time } from '@/lib/format';
import { bounds, buildProfile, climbOf } from '@/lib/geo';
import { useAppActive } from '@/lib/useAppActive';
import { radius, shadow, useColors } from '@/theme/colors';
import { useMapType } from '@/theme/map';

/** Abstände des Diagramms (wie in ProfileChart), damit Regler und Kurve übereinander liegen */
const CHART_LEFT = 50;
const CHART_RIGHT = 12;
const CUT_COLOR = '#9AA1A6';

/**
 * Anfang und Ende einer Tour abschneiden, wie bei Komoot:
 * Karte über die ganze Seite, unten ein schwebendes Fenster mit zwei Griffen über dem Höhenprofil.
 */
export default function TrimScreen() {
  const appActive = useAppActive();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { mapStyle } = useMapType('tour');
  const { id } = useLocalSearchParams<{ id: string }>();
  const tourId = Number(id);
  const tour = useMemo(() => getTour(tourId), [tourId]);
  const points = useMemo(() => getPoints(tourId), [tourId]);
  const bbox = useMemo(() => bounds(points), [points]);
  const profile = useMemo(() => buildProfile(points, speedKindOf(tour?.sport)), [points, tour?.sport]);
  const cameraRef = useRef<CameraRef>(null);
  const [from, setFrom] = useState(0);
  const [to, setTo] = useState(Math.max(0, profile.length - 1));
  const [w, setW] = useState(0);
  const dragging = useRef<'from' | 'to' | null>(null);
  const PADDING = { top: insets.top + 80, bottom: 380, left: 50, right: 70 };

  const lines = useMemo(() => {
    const coords = (a: number, b: number) => profile.slice(a, b + 1).map((p) => [p.lon, p.lat]);
    const f = (cs: number[][]): GeoJSON.Feature => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: cs.length > 1 ? cs : [] } });
    return { keep: f(coords(from, to)), cutA: f(coords(0, from)), cutB: f(coords(to, profile.length - 1)) };
  }, [profile, from, to]);

  const ends = useMemo<GeoJSON.FeatureCollection>(() => {
    const pt = (i: number): GeoJSON.Feature => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [profile[i]?.lon ?? 0, profile[i]?.lat ?? 0] } });
    return { type: 'FeatureCollection', features: profile.length ? [pt(from), pt(to)] : [] };
  }, [profile, from, to]);

  if (!tour || profile.length < 2) return null;

  const total = profile[profile.length - 1].d || 1;
  const iw = Math.max(1, w - CHART_LEFT - CHART_RIGHT);
  const xOf = (i: number) => CHART_LEFT + (profile[i].d / total) * iw;

  /** nächster Profilpunkt zur Fingerposition */
  function indexAt(px: number) {
    const target = (Math.min(Math.max(px - CHART_LEFT, 0), iw) / iw) * total;
    let lo = 0;
    let hi = profile.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (profile[mid].d < target) lo = mid;
      else hi = mid;
    }
    return Math.abs(profile[lo].d - target) <= Math.abs(profile[hi].d - target) ? lo : hi;
  }

  function onGrant(e: GestureResponderEvent) {
    const x = e.nativeEvent.locationX;
    // der näher liegende Griff wird bewegt
    dragging.current = Math.abs(x - xOf(from)) <= Math.abs(x - xOf(to)) ? 'from' : 'to';
    onMove(e);
  }
  function onMove(e: GestureResponderEvent) {
    const i = indexAt(e.nativeEvent.locationX);
    if (dragging.current === 'from') setFrom(Math.min(i, to - 1));
    else if (dragging.current === 'to') setTo(Math.max(i, from + 1));
  }

  function showAll() {
    if (bbox) cameraRef.current?.fitBounds(bbox, { padding: PADDING, duration: 500 });
  }

  function onSave() {
    const a = profile[from];
    const b = profile[to];
    Alert.alert('Tour zuschneiden?', `Alles vor ${time(a.t)} und nach ${time(b.t)} Uhr wird gelöscht. Das kann nicht rückgängig gemacht werden.`, [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Zuschneiden',
        style: 'destructive',
        onPress: () => {
          trimTour(tourId, a.t, b.t);
          router.back();
        },
      },
    ]);
  }

  const a = profile[from];
  const b = profile[to];
  const climb = climbOf(profile.slice(from, to + 1));
  const changed = from > 0 || to < profile.length - 1;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
      {appActive && (
        <Map style={StyleSheet.absoluteFill} mapStyle={mapStyle} logo={false} compass compassHiddenFacingNorth={false} compassPosition={{ top: insets.top + 186, right: 19 }} scaleBar scaleBarPosition={{ top: (insets.top + 186) + 52, right: 19 }}>
          {bbox && <Camera ref={cameraRef} initialViewState={{ bounds: bbox, padding: PADDING }} />}
          <GeoJSONSource id="cutA" data={lines.cutA}>
            <Layer id="cutA-line" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': CUT_COLOR, 'line-width': 4 }} />
          </GeoJSONSource>
          <GeoJSONSource id="cutB" data={lines.cutB}>
            <Layer id="cutB-line" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': CUT_COLOR, 'line-width': 4 }} />
          </GeoJSONSource>
          <GeoJSONSource id="keep" data={lines.keep}>
            <Layer id="keep-casing" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#ffffff', 'line-width': 8 }} />
            <Layer id="keep-line" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': c.track, 'line-width': 5 }} />
          </GeoJSONSource>
          <GeoJSONSource id="trim-ends" data={ends}>
            <Layer id="trim-ends-dot" type="circle" paint={{ 'circle-radius': 8, 'circle-color': c.track, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 3 }} />
          </GeoJSONSource>
        </Map>
      )}

      {/* oben: Bestätigen und Schließen */}
      <View style={[styles.top, { top: insets.top + 8 }]}>
        <Pressable onPress={onSave} disabled={!changed} style={[styles.confirm, { backgroundColor: c.accent, opacity: changed ? 1 : 0.55 }, shadow]}>
          <Scissors size={20} color={c.onAccent} />
          <Text style={{ fontSize: 17, fontWeight: '700', color: c.onAccent }}>Zuschneiden bestätigen</Text>
        </Pressable>
        <MapRoundButton icon={X} label="Abbrechen" onPress={() => router.back()} />
      </View>

      {/* rechts: ganze Tour zeigen, Kartentyp */}
      <MapRoundButton icon={Expand} label="Ganze Tour zeigen" onPress={showAll} style={{ position: 'absolute', top: insets.top + 72, right: 16 }} />
      <MapTypeButton scope="tour" style={{ position: 'absolute', top: insets.top + 128, right: 16 }} />

      {/* schwebendes Fenster */}
      <View style={[styles.panel, { backgroundColor: c.surface, bottom: insets.bottom + 8 }, shadow]}>
        <View style={styles.stats}>
          <Stat icon={MoveHorizontal} value={kmExact(b.d - a.d)} />
          <Stat icon={Timer} value={clock((b.t - a.t) / 1000)} />
          <Stat icon={ArrowUpRight} value={meters(climb.up)} />
          <Stat icon={ArrowDownRight} value={meters(climb.down)} />
        </View>
        <Text style={{ fontSize: 13, color: c.muted, textAlign: 'center' }}>
          {time(a.t)} – {time(b.t)} Uhr · Griffe ziehen, um Anfang und Ende festzulegen
        </Text>

        <View
          onLayout={(e) => setW(e.nativeEvent.layout.width)}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderTerminationRequest={() => false}
          onResponderGrant={onGrant}
          onResponderMove={onMove}
          onResponderRelease={() => (dragging.current = null)}
        >
          {/* Regler mit zwei Griffen */}
          <View style={{ height: 36, justifyContent: 'center' }} pointerEvents="none">
            <View style={[styles.track, { left: CHART_LEFT, right: CHART_RIGHT, backgroundColor: c.line }]} />
            {w > 0 && (
              <>
                <View style={[styles.track, { left: xOf(from), width: Math.max(0, xOf(to) - xOf(from)), backgroundColor: c.track }]} />
                <Handle x={xOf(from)} color={c.track} />
                <Handle x={xOf(to)} color={c.track} />
              </>
            )}
          </View>
          <View pointerEvents="none">
            <ProfileChart data={profile.map((p) => ({ x: p.d, y: p.ele ?? 0 }))} unit="m" color={c.accent} height={120} />
            {/* abgeschnittene Teile grau überdecken */}
            {w > 0 && (
              <>
                <View style={[styles.shade, { left: CHART_LEFT, width: Math.max(0, xOf(from) - CHART_LEFT), backgroundColor: c.surface }]} />
                <View style={[styles.shade, { left: xOf(to), right: CHART_RIGHT, backgroundColor: c.surface }]} />
              </>
            )}
          </View>
        </View>
      </View>
    </View>
  );

  function Stat({ icon: Icon, value }: { icon: typeof X; value: string }) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 }}>
        <Icon size={16} color={c.text} />
        <Text style={{ fontSize: 16, fontWeight: '700', color: c.text }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
          {value}
        </Text>
      </View>
    );
  }
}

function Handle({ x, color }: { x: number; color: string }) {
  return (
    <View style={[styles.handle, { left: x - 15, backgroundColor: color }]}>
      <View style={styles.grip}>
        {[0, 1, 2, 3].map((k) => (
          <View key={k} style={styles.dot} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
  confirm: { flex: 1, height: 50, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  panel: { position: 'absolute', left: 12, right: 12, borderRadius: radius.l, padding: 14, gap: 8 },
  stats: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  track: { position: 'absolute', height: 4, borderRadius: 2 },
  handle: { position: 'absolute', width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#ffffff' },
  grip: { width: 10, height: 10, flexDirection: 'row', flexWrap: 'wrap', gap: 2 },
  dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: '#ffffff' },
  shade: { position: 'absolute', top: 0, bottom: 24, opacity: 0.7 },
});
