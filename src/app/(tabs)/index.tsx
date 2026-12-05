import { Camera, type CameraRef, GeoJSONSource, Layer, Map, UserLocation } from '@maplibre/maplibre-react-native';
import * as Location from 'expo-location';
import { router, useFocusEffect } from 'expo-router';
import { ChevronDown, ChevronUp, LocateFixed, Navigation, Pause, Play, Square, X } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MapTypeButton } from '@/components/MapTypeButton';
import { RouteLayer } from '@/components/RouteLayer';
import { SportPicker } from '@/components/SportPicker';
import { Button } from '@/components/ui';
import { getLastSport, getPoints, getRecordingState, getSetting, getTour, listSports, type RecordingState, setSetting, type Sport } from '@/lib/db';
import { clock, distanceParts, meterParts, type Parts, speedParts } from '@/lib/format';
import { computeStats, toLineString, type TourStats } from '@/lib/geo';
import { fillMissingPlaces } from '@/lib/places';
import { ensurePermissions, pauseRecording, restoreRecording, resumeRecording, startRecording, stopRecording } from '@/lib/recorder';
import { radius, shadow, useColors } from '@/theme/colors';
import { useMapType } from '@/theme/map';

type Value = { label: string; parts: Parts };
type Guide = { id: number; name: string; line: [number, number][] };

function loadGuide(): Guide | null {
  const id = Number(getSetting('guideTour'));
  if (!id) return null;
  const t = getTour(id);
  if (!t?.line) return null;
  return { id, name: t.name, line: JSON.parse(t.line) };
}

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
  const [compact, setCompact] = useState(false);
  const [follow, setFollow] = useState(true);
  const [page, setPage] = useState(0);
  const [pageWidth, setPageWidth] = useState(0);
  const [guide, setGuide] = useState<Guide | null>(null);
  const cameraRef = useRef<CameraRef>(null);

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
      // Vorlage zum Nachfahren (aus der Tourdetail-Seite gesetzt)
      const g = loadGuide();
      setGuide((prev) => {
        if (g && g.id !== prev?.id && !getRecordingState()) {
          const xs = g.line.map((p) => p[0]);
          const ys = g.line.map((p) => p[1]);
          setFollow(false);
          setTimeout(() => cameraRef.current?.fitBounds(
            [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
            { padding: { top: 120, bottom: 260, left: 40, right: 40 }, duration: 800 },
          ), 300);
        }
        return g;
      });
      // Nur im Vordergrund aktualisieren: Im Hintergrund (gesperrtes iPhone) darf die App
      // nicht rechnen oder die Karte zeichnen, sonst beendet iOS sie und es fehlen GPS-Punkte.
      let id: ReturnType<typeof setInterval> | null = null;
      const start = () => {
        if (id) return;
        refresh();
        id = setInterval(refresh, 2000);
      };
      const stop = () => {
        if (id) clearInterval(id);
        id = null;
      };
      if (AppState.currentState === 'active') start();
      const sub = AppState.addEventListener('change', (st) => (st === 'active' ? start() : stop()));
      return () => {
        stop();
        sub.remove();
      };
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
          if (id) {
            fillMissingPlaces();
            router.push(`/tour/${id}`);
          }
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
        compassPosition={{ top: insets.top + 70, left: 16 }}
        onRegionWillChange={(e) => {
          if (e.nativeEvent.userInteraction) setFollow(false);
        }}
      >
        <Camera
          ref={cameraRef}
          initialViewState={{ center: [10.45, 51.16], zoom: 5 }}
          trackUserLocation={hasPermission && follow ? 'default' : undefined}
        />
        {guide && (
          <GeoJSONSource id="guide" data={{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: guide.line } }}>
            <Layer id="guide-casing" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#ffffff', 'line-width': 8 }} />
            <Layer id="guide-line" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#2F6FDE', 'line-width': 5, 'line-dasharray': [1.5, 1.2] }} />
          </GeoJSONSource>
        )}
        {shape && <RouteLayer shape={shape} />}
        {hasPermission && <UserLocation heading />}
      </Map>

      {guide && (
        <View style={[styles.guideChip, { top: insets.top + 12, backgroundColor: c.surface }, shadow]}>
          <Navigation size={16} color="#2F6FDE" />
          <Text style={{ flexShrink: 1, color: c.text, fontWeight: '600' }} numberOfLines={1}>Vorlage: {guide.name}</Text>
          <Pressable
            hitSlop={10}
            onPress={() => {
              setSetting('guideTour', '');
              setGuide(null);
            }}
          >
            <X size={18} color={c.muted} />
          </Pressable>
        </View>
      )}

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
        <Pressable hitSlop={12} onPress={() => setCompact((v) => !v)} disabled={!recording} style={{ alignSelf: 'stretch', alignItems: 'center', paddingVertical: 2 }}>
          <View style={[styles.handle, { backgroundColor: c.line }]} />
        </Pressable>
        {recording ? (
          <>
            {!compact && (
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
            )}

            <View style={[styles.fixed, { backgroundColor: c.surface2 }]}>
              <View style={styles.timeRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.time, { color: c.text }]}>{clock(stats?.movingTime ?? 0)}</Text>
                  <Text style={[styles.label, { color: c.muted, textAlign: 'left' }]}>Bewegungszeit</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[styles.timeSmall, { color: c.text }]}>{clock(stats?.totalTime ?? 0)}</Text>
                  <Text style={[styles.label, { color: c.muted, textAlign: 'right' }]}>Gesamtzeit</Text>
                </View>
                <Pressable onPress={() => setCompact((v) => !v)} style={[styles.collapse, { backgroundColor: c.surface }]} hitSlop={6}>
                  {compact ? <ChevronUp size={20} color={c.text} /> : <ChevronDown size={20} color={c.text} />}
                </Pressable>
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
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingBottom: 2 }}>
            <View style={{ flex: 1 }}>
              <SportPicker sports={sports} value={sport} onChange={setSport} compact />
            </View>
            <Button style={{ flex: 1 }} icon={Play} title="Starten" onPress={onStart} />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  fabs: { position: 'absolute', right: 16, gap: 12 },
  guideChip: {
    position: 'absolute', left: 16, right: 80, flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 12, paddingVertical: 10, borderRadius: radius.pill,
  },
  fab: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  sheet: {
    position: 'absolute',
    left: 8,
    right: 8,
    bottom: 8,
    borderRadius: radius.l,
    padding: 12,
    paddingTop: 6,
    gap: 8,
  },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3 },
  page: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 },
  cell: { width: '50%', alignItems: 'center' },
  valueRow: { textAlign: 'center' },
  value: { fontSize: 24, fontWeight: '700', letterSpacing: -0.3, fontVariant: ['tabular-nums'] },
  unit: { fontSize: 14, fontWeight: '500' },
  label: { fontSize: 12, textAlign: 'center' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 6 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  fixed: { borderRadius: radius.card, padding: 12, gap: 8 },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  time: { fontSize: 30, fontWeight: '700', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  timeSmall: { fontSize: 20, fontWeight: '600', fontVariant: ['tabular-nums'] },
  collapse: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  buttons: { flexDirection: 'row', gap: 10 },
});
