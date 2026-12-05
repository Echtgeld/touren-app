import { Camera, Map, UserLocation } from '@maplibre/maplibre-react-native';
import * as Location from 'expo-location';
import { router, useFocusEffect } from 'expo-router';
import { LocateFixed, Pause, Play, Square } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MapTypeButton } from '@/components/MapTypeButton';
import { RouteLayer } from '@/components/RouteLayer';
import { SportPicker } from '@/components/SportPicker';
import { Button } from '@/components/ui';
import { getLastSport, getPoints, getRecordingState, getTour, listSports, type RecordingState, type Sport } from '@/lib/db';
import { clock, distanceParts, meterParts, type Parts, speedParts } from '@/lib/format';
import { computeStats, toLineString, type TourStats } from '@/lib/geo';
import { ensurePermissions, pauseRecording, restoreRecording, resumeRecording, startRecording, stopRecording } from '@/lib/recorder';
import { radius, shadow, useColors } from '@/theme/colors';
import { useMapType } from '@/theme/map';

type Value = { label: string; parts: Parts };

export default function RecordScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { mapStyle } = useMapType();
  const [hasPermission, setHasPermission] = useState(false);
  const [sports, setSports] = useState<Sport[]>([]);
  const [sport, setSport] = useState<string | null>(null);
  const [rec, setRec] = useState<RecordingState>(getRecordingState());
  const [stats, setStats] = useState<TourStats | null>(null);
  const [shape, setShape] = useState<GeoJSON.Feature | null>(null);
  const [follow, setFollow] = useState(true);
  const [page, setPage] = useState(0);
  const [pageWidth, setPageWidth] = useState(0);

  useEffect(() => {
    Location.getForegroundPermissionsAsync().then(async ({ status }) => {
      if (status === 'granted') setHasPermission(true);
      else setHasPermission((await Location.requestForegroundPermissionsAsync()).status === 'granted');
    });
    restoreRecording();
  }, []);

  // Live-Werte alle 2 Sekunden aus der Datenbank lesen
  const refresh = useCallback(() => {
    const s = getRecordingState();
    setRec(s);
    if (!s) return;
    const tour = getTour(s.tourId);
    if (!tour) return;
    const pts = getPoints(s.tourId);
    setStats(computeStats(pts, tour.started_at));
    setShape(toLineString(pts));
  }, []);

  useFocusEffect(
    useCallback(() => {
      // Sportarten neu laden (können im Profil geändert worden sein), Vorgabe = zuletzt benutzt
      const list = listSports();
      setSports(list);
      setSport((prev) => {
        if (prev && list.some((s) => s.id === prev)) return prev;
        const last = getLastSport();
        return list.find((s) => s.id === last)?.id ?? list[0]?.id ?? null;
      });
      refresh();
      const id = setInterval(refresh, 2000);
      return () => clearInterval(id);
    }, [refresh]),
  );

  async function onStart() {
    if (!sport) {
      Alert.alert('Keine Sportart', 'Lege im Profil zuerst eine Sportart an.');
      return;
    }
    const perm = await ensurePermissions();
    if (perm === 'denied') {
      Alert.alert('Standort nicht freigegeben', 'Bitte erlaube Touren den Standortzugriff in den Einstellungen.', [
        { text: 'Abbrechen', style: 'cancel' },
        { text: 'Einstellungen', onPress: () => Linking.openSettings() },
      ]);
      return;
    }
    setHasPermission(true);
    if (perm === 'foreground') {
      Alert.alert(
        'Hinweis',
        'Ohne „Immer“-Standortzugriff stoppt die Aufzeichnung, wenn der Bildschirm aus ist. Ändern kannst du das unter Einstellungen → Apps → Touren → Standort.',
      );
    }
    setStats(null);
    setShape(null);
    setFollow(true);
    setPage(0);
    await startRecording(sport);
    refresh();
  }

  function onStop() {
    Alert.alert('Tour beenden?', undefined, [
      { text: 'Weiter aufzeichnen', style: 'cancel' },
      {
        text: 'Beenden und speichern',
        onPress: async () => {
          const id = await stopRecording();
          setRec(null);
          setStats(null);
          setShape(null);
          if (id) router.push(`/tour/${id}`);
          else Alert.alert('Tour verworfen', 'Es wurden noch keine Wegpunkte aufgezeichnet.');
        },
      },
    ]);
  }

  async function onPauseToggle() {
    if (rec?.paused) await resumeRecording();
    else await pauseRecording();
    refresh();
  }

  const recording = rec != null;
  const pages: Value[][] = [
    [
      { label: 'Distanz', parts: distanceParts(stats?.distance ?? 0) },
      { label: 'Aktuell', parts: speedParts(stats?.currentSpeed ?? null) },
      { label: 'Aufstieg', parts: meterParts(stats?.ascent ?? 0) },
      { label: 'Abstieg', parts: meterParts(stats?.descent ?? 0) },
    ],
    [
      { label: 'Aktuelle Höhe', parts: meterParts(stats?.currentEle ?? null) },
      { label: 'Durchschnitt', parts: speedParts(stats && stats.movingTime > 0 ? stats.avgSpeed : null) },
      { label: 'Minimale Höhe', parts: meterParts(stats?.minEle ?? null) },
      { label: 'Maximale Höhe', parts: meterParts(stats?.maxEle ?? null) },
    ],
  ];

  return (
    <View style={[styles.container, { backgroundColor: c.bg }]}>
      <Map
        style={StyleSheet.absoluteFill}
        mapStyle={mapStyle}
        logo={false}
        compass
        compassPosition={{ top: insets.top + 12, left: 16 }}
        onRegionWillChange={(e) => {
          if (e.nativeEvent.userInteraction) setFollow(false);
        }}
      >
        <Camera
          initialViewState={{ center: [10.45, 51.16], zoom: 5 }}
          trackUserLocation={hasPermission && follow ? 'default' : undefined}
        />
        {shape && <RouteLayer shape={shape} />}
        {hasPermission && <UserLocation heading />}
      </Map>

      <View style={[styles.fabs, { top: insets.top + 12 }]}>
        <MapTypeButton />
        {hasPermission && (
          <Pressable
            style={[styles.fab, { backgroundColor: follow ? c.accent : c.surface }, shadow]}
            onPress={() => setFollow(true)}
          >
            <LocateFixed size={22} color={follow ? c.onAccent : c.text} />
          </Pressable>
        )}
      </View>

      <View style={[styles.sheet, { backgroundColor: c.surface }, shadow]}>
        <View style={[styles.handle, { backgroundColor: c.line }]} />
        {recording ? (
          <>
            <View onLayout={(e) => setPageWidth(e.nativeEvent.layout.width)}>
              {pageWidth > 0 && (
                <ScrollView
                  horizontal
                  pagingEnabled
                  showsHorizontalScrollIndicator={false}
                  onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / pageWidth))}
                >
                  {pages.map((values, i) => (
                    <View key={i} style={[styles.page, { width: pageWidth }]}>
                      {values.map((v) => (
                        <View key={v.label} style={styles.cell}>
                          <Text style={styles.valueRow} numberOfLines={1}>
                            <Text style={[styles.value, { color: c.text }]}>{v.parts[0]}</Text>
                            <Text style={[styles.unit, { color: c.text }]}> {v.parts[1]}</Text>
                          </Text>
                          <Text style={[styles.label, { color: c.muted }]}>{v.label}</Text>
                        </View>
                      ))}
                    </View>
                  ))}
                </ScrollView>
              )}
              <View style={styles.dots}>
                {pages.map((_, i) => (
                  <View key={i} style={[styles.dot, { backgroundColor: i === page ? c.accent : c.line }]} />
                ))}
              </View>
            </View>

            <View style={[styles.fixed, { backgroundColor: c.surface2 }]}>
              <View style={styles.timeRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.time, { color: c.text }]}>{clock(stats?.movingTime ?? 0)}</Text>
                  <Text style={[styles.label, { color: c.muted, textAlign: 'left' }]}>Bewegungszeit</Text>
                </View>
                <View style={{ flex: 1, alignItems: 'flex-end' }}>
                  <Text style={[styles.time, { color: c.text }]}>{clock(stats?.totalTime ?? 0)}</Text>
                  <Text style={[styles.label, { color: c.muted, textAlign: 'right' }]}>Gesamtzeit</Text>
                </View>
              </View>
              {rec?.paused && <Text style={{ color: c.danger, fontWeight: '700', textAlign: 'center' }}>Pausiert</Text>}
              <View style={styles.buttons}>
                <Button
                  style={{ flex: 1 }}
                  variant="secondary"
                  icon={rec?.paused ? Play : Pause}
                  title={rec?.paused ? 'Weiter' : 'Pause'}
                  onPress={onPauseToggle}
                />
                <Button style={{ flex: 1 }} variant="danger" icon={Square} title="Beenden" onPress={onStop} />
              </View>
            </View>
          </>
        ) : (
          <View style={{ gap: 12, paddingBottom: 4 }}>
            <SportPicker sports={sports} value={sport} onChange={setSport} />
            <Button icon={Play} title="Aufzeichnung starten" onPress={onStart} />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  fabs: { position: 'absolute', right: 16, gap: 12 },
  fab: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  sheet: {
    position: 'absolute',
    left: 8,
    right: 8,
    bottom: 8,
    borderRadius: radius.l,
    padding: 16,
    paddingTop: 8,
    gap: 12,
  },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3 },
  page: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 },
  cell: { width: '50%', alignItems: 'center' },
  valueRow: { textAlign: 'center' },
  value: { fontSize: 34, fontWeight: '700', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  unit: { fontSize: 17, fontWeight: '500' },
  label: { fontSize: 14, textAlign: 'center' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 10 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  fixed: { borderRadius: radius.card, padding: 14, gap: 10 },
  timeRow: { flexDirection: 'row', alignItems: 'flex-end' },
  time: { fontSize: 40, fontWeight: '700', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  buttons: { flexDirection: 'row', gap: 10 },
});
