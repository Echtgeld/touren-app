import { type CameraRef, GeoJSONSource, Layer, UserLocation } from '@maplibre/maplibre-react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { ArrowDownRight, ArrowUpRight, Expand, MoveHorizontal, Scissors, Timer, X } from 'lucide-react-native';
import { useMemo, useRef, useState } from 'react';
import { Alert, type GestureResponderEvent, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppMap } from '@/components/AppMap';
import { MapCamera } from '@/components/MapCamera';
import { LocateButton, MapRoundButton, MapTypeButton, PeakButton } from '@/components/MapTypeButton';
import { PeakLayer } from '@/components/PeakLayer';
import { ProfileChart } from '@/components/ProfileChart';
import { TrimFlag } from '@/components/TrimFlag';
import { getPoints, getTour, listTourPeaks, speedKindOf, trimTour } from '@/lib/db';
import { clock, kmExact, meters, time } from '@/lib/format';
import { bounds, buildProfile, climbOf } from '@/lib/geo';
import { fitBox } from '@/lib/mapFit';
import { useAppActive } from '@/lib/useAppActive';
import { useNearPeaks } from '@/lib/useNearPeaks';
import { FLOAT_GAP, floatPanel, MAP_BUTTON, mapShadow, mapTop, radius, shadow, useColors } from '@/theme/colors';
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
  const reached = useMemo(() => listTourPeaks(tourId), [tourId]);
  const near = useNearPeaks(useMemo(() => points.map((p) => [p.lon, p.lat]), [points]), 'tour');
  const bbox = useMemo(() => bounds(points), [points]);
  const profile = useMemo(() => buildProfile(points, speedKindOf(tour?.sport)), [points, tour?.sport]);
  const cameraRef = useRef<CameraRef>(null);
  const [showMe, setShowMe] = useState(false);
  const [from, setFrom] = useState(0);
  const [to, setTo] = useState(Math.max(0, profile.length - 1));
  const [w, setW] = useState(0);
  const dragging = useRef<'from' | 'to' | null>(null);
  const win = useWindowDimensions();
  // Höhe des schwebenden Fensters, bis zur ersten Messung ungefähr
  const [panelH, setPanelH] = useState(260);
  const PADDING = { top: insets.top + 110, bottom: FLOAT_GAP + panelH + 24, left: 60, right: 80 };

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
    if (bbox) cameraRef.current?.fitBounds(fitBox(bbox, win, PADDING), { padding: PADDING, duration: 500 });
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
        <AppMap
          style={StyleSheet.absoluteFill}
          mapStyle={mapStyle}
          cameraRef={cameraRef}
          controlsTop={mapTop(insets.top) + MAP_BUTTON + 8}
          controlsBottom={FLOAT_GAP + panelH + 8}
          controls={[
            <PeakButton key="gipfel" peaks={near} />,
            <MapRoundButton key="alles" icon={Expand} label="Ganze Tour zeigen" onPress={showAll} />,
            <LocateButton key="ort" cameraRef={cameraRef} onShow={() => setShowMe(true)} />,
            <MapTypeButton key="typ" scope="tour" />,
          ]}
        >
          {bbox && <MapCamera ref={cameraRef} initialViewState={{ bounds: fitBox(bbox, win, PADDING), padding: PADDING }} />}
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
            <Layer id="trim-ends-dot" type="circle" paint={{ 'circle-radius': 6, 'circle-color': c.track, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2.5 }} />
          </GeoJSONSource>
          <PeakLayer mode={near.mode} more={near.peaks} reached={reached} />
          {/* Die Fahnen zeigen voneinander weg, damit sie sich nicht verdecken */}
          <TrimFlag id="fahne-anfang" lngLat={[a.lon, a.lat]} side={a.lon <= b.lon ? 'links' : 'rechts'} />
          <TrimFlag id="fahne-ende" lngLat={[b.lon, b.lat]} side={a.lon <= b.lon ? 'rechts' : 'links'} />
          {showMe && <UserLocation />}
        </AppMap>
      )}

      {/* oben: Bestätigen und Schließen */}
      <View style={[styles.top, { top: mapTop(insets.top) }]} pointerEvents="box-none">
        {/* Blau wie die Linie, die übrig bleibt: Grün geht auf Satellitenbildern unter */}
        <Pressable onPress={onSave} disabled={!changed} style={[styles.confirm, changed ? [{ backgroundColor: c.track, borderColor: '#FFFFFF' }, mapShadow] : { backgroundColor: c.mapButton, borderColor: c.mapButtonBorder }]}>
          <Scissors size={18} color={changed ? '#FFFFFF' : c.text} />
          <Text style={{ flexShrink: 1, fontSize: 15, fontWeight: '700', color: changed ? '#FFFFFF' : c.text }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} allowFontScaling={false}>
            Zuschneiden bestätigen
          </Text>
        </Pressable>
      </View>
      <MapRoundButton icon={X} label="Abbrechen" onPress={() => router.back()} style={{ position: 'absolute', top: mapTop(insets.top), right: FLOAT_GAP }} />

      {/* schwebendes Fenster */}
      <View style={[styles.panel, { backgroundColor: c.surface }, shadow]} onLayout={(e) => setPanelH(Math.round(e.nativeEvent.layout.height))}>
        <View style={styles.stats}>
          <Stat icon={MoveHorizontal} value={kmExact(b.d - a.d)} />
          <Stat icon={Timer} value={clock((b.t - a.t) / 1000)} />
          <Stat icon={ArrowUpRight} value={meters(climb.up)} />
          <Stat icon={ArrowDownRight} value={meters(climb.down)} />
        </View>
        <Text style={{ fontSize: 13, color: c.muted, textAlign: 'center' }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} allowFontScaling={false}>
          {time(a.t)} – {time(b.t)} Uhr · zum Kürzen die Griffe ziehen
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
            <ProfileChart data={profile.map((p) => ({ x: p.d, y: p.ele ?? 0 }))} unit="m" color={c.elevation} height={120} />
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
        <Text style={{ fontSize: 15, fontWeight: '700', color: c.text }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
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
  // seitlich gleich viel Platz wie für den X-Knopf, damit der Knopf in der Bildschirmmitte steht
  top: { position: 'absolute', left: FLOAT_GAP + MAP_BUTTON + 8, right: FLOAT_GAP + MAP_BUTTON + 8, alignItems: 'center' },
  confirm: { maxWidth: '100%', height: MAP_BUTTON, borderRadius: radius.pill, borderWidth: 1.5, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  panel: { ...floatPanel, padding: 14, gap: 8 },
  stats: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  track: { position: 'absolute', height: 4, borderRadius: 2 },
  handle: { position: 'absolute', width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#ffffff' },
  grip: { width: 10, height: 10, flexDirection: 'row', flexWrap: 'wrap', gap: 2 },
  dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: '#ffffff' },
  shade: { position: 'absolute', top: 0, bottom: 24, opacity: 0.7 },
});
