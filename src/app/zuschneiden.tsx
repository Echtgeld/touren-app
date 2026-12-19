import { Camera, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Check } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MapTypeButton } from '@/components/MapTypeButton';
import { ProfileChart } from '@/components/ProfileChart';
import { Button, Segmented, ValueGrid } from '@/components/ui';
import { getPoints, getTour, speedKindOf, trimTour } from '@/lib/db';
import { clock, km, time, kmExact } from '@/lib/format';
import { bounds, buildProfile } from '@/lib/geo';
import { radius, useColors } from '@/theme/colors';
import { useMapType } from '@/theme/map';
import { useAppActive } from '@/lib/useAppActive';

const MODES = ['Anfang', 'Ende'] as const;

/** Anfang und/oder Ende einer Tour abschneiden, z. B. wenn das Beenden vergessen wurde */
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
  const [mode, setMode] = useState<(typeof MODES)[number]>('Ende');
  const [from, setFrom] = useState(0);
  const [to, setTo] = useState(Math.max(0, profile.length - 1));

  const lines = useMemo(() => {
    const coords = (a: number, b: number) => profile.slice(a, b + 1).map((p) => [p.lon, p.lat]);
    const f = (cs: number[][]): GeoJSON.Feature => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: cs.length > 1 ? cs : [] } });
    return { keep: f(coords(from, to)), cutA: f(coords(0, from)), cutB: f(coords(to, profile.length - 1)) };
  }, [profile, from, to]);

  if (!tour || profile.length < 2) return null;

  function onCursor(i: number) {
    if (mode === 'Anfang') setFrom(Math.min(i, to - 1));
    else setTo(Math.max(i, from + 1));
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

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen options={{ headerShown: true, title: 'Zuschneiden' }} />
      <View style={{ flex: 1 }}>
        {appActive && (
        <Map style={StyleSheet.absoluteFill} mapStyle={mapStyle} logo={false} compass compassHiddenFacingNorth={false} compassPosition={{ top: 70, right: 15 }}>
          {bbox && <Camera initialViewState={{ bounds: bbox, padding: { top: 40, bottom: 40, left: 40, right: 40 } }} />}
          <GeoJSONSource id="cutA" data={lines.cutA}>
            <Layer id="cutA-line" type="line" paint={{ 'line-color': '#888888', 'line-width': 4, 'line-dasharray': [1, 1] }} />
          </GeoJSONSource>
          <GeoJSONSource id="cutB" data={lines.cutB}>
            <Layer id="cutB-line" type="line" paint={{ 'line-color': '#888888', 'line-width': 4, 'line-dasharray': [1, 1] }} />
          </GeoJSONSource>
          <GeoJSONSource id="keep" data={lines.keep}>
            <Layer id="keep-casing" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#ffffff', 'line-width': 8 }} />
            <Layer id="keep-line" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': c.route, 'line-width': 5 }} />
          </GeoJSONSource>
        </Map>
        )}
        <MapTypeButton scope="tour" style={{ position: 'absolute', top: 12, right: 12 }} />
      </View>
      <View style={[styles.panel, { backgroundColor: c.surface, paddingBottom: insets.bottom + 12 }]}>
        <Segmented options={MODES} value={mode} onChange={setMode} />
        <Text style={{ fontSize: 14, color: c.muted, textAlign: 'center' }}>
          {mode === 'Anfang' ? 'Ziehe im Diagramm an die Stelle, an der die Tour beginnen soll.' : 'Ziehe im Diagramm an die Stelle, an der die Tour enden soll.'}
        </Text>
        <ProfileChart
          data={profile.map((p) => ({ x: p.d, y: p.ele ?? 0 }))}
          unit="m"
          color={c.accent}
          height={130}
          cursor={mode === 'Anfang' ? from : to}
          onCursor={onCursor}
        />
        <ValueGrid
          items={[
            { label: 'Neuer Start', value: time(a.t) },
            { label: 'Neues Ende', value: time(b.t) },
            { label: 'Distanz', value: kmExact(b.d - a.d) },
            { label: 'Dauer', value: clock((b.t - a.t) / 1000) },
          ]}
          columns={4}
        />
        <Button icon={Check} title="Zuschneiden" onPress={onSave} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderTopLeftRadius: radius.l, borderTopRightRadius: radius.l, padding: 16, gap: 12 },
});
