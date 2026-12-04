import Ionicons from '@expo/vector-icons/Ionicons';
import { Camera, Map, UserLocation } from '@maplibre/maplibre-react-native';
import * as Location from 'expo-location';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RouteLayer } from '@/components/RouteLayer';
import { StatGrid } from '@/components/StatGrid';
import { getPoints, getRecordingState, getTour, type RecordingState } from '@/lib/db';
import { duration, km, kmh, meters } from '@/lib/format';
import { computeStats, toLineString, type TourStats } from '@/lib/geo';
import {
  ensurePermissions,
  pauseRecording,
  restoreRecording,
  resumeRecording,
  startRecording,
  stopRecording,
} from '@/lib/recorder';
import { SPORTS, type SportId } from '@/lib/sports';
import { colors, radius } from '@/theme/colors';
import { MAP_STYLE_URL } from '@/theme/map';

export default function RecordScreen() {
  const insets = useSafeAreaInsets();
  const [hasPermission, setHasPermission] = useState(false);
  const [sport, setSport] = useState<SportId>('wandern');
  const [rec, setRec] = useState<RecordingState>(getRecordingState());
  const [stats, setStats] = useState<TourStats | null>(null);
  const [shape, setShape] = useState<GeoJSON.Feature | null>(null);
  const [follow, setFollow] = useState(true);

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
      refresh();
      const id = setInterval(refresh, 2000);
      return () => clearInterval(id);
    }, [refresh]),
  );

  async function onStart() {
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
        'Ohne „Immer“-Standortzugriff stoppt die Aufzeichnung, wenn der Bildschirm aus ist. Du kannst das in den Einstellungen unter Touren → Standort ändern.',
      );
    }
    setStats(null);
    setShape(null);
    setFollow(true);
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

  return (
    <View style={styles.container}>
      <Map
        style={StyleSheet.absoluteFill}
        mapStyle={MAP_STYLE_URL}
        logo={false}
        compass
        compassPosition={{ top: insets.top + 70, right: 16 }}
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

      <View style={[styles.topBar, { top: insets.top + 8 }]}>
        <Text style={styles.title}>{recording ? (rec?.paused ? 'Pausiert' : 'Aufzeichnung läuft') : 'Touren'}</Text>
        {recording && !rec?.paused && <View style={styles.recDot} />}
      </View>

      {!follow && hasPermission && (
        <Pressable style={[styles.locateButton, { bottom: recording ? 300 : 200 }]} onPress={() => setFollow(true)}>
          <Ionicons name="locate" size={24} color={colors.primary} />
        </Pressable>
      )}

      <View style={styles.sheet}>
        {recording ? (
          <>
            <StatGrid
              compact
              stats={[
                { label: 'Distanz', value: km(stats?.distance ?? 0) },
                { label: 'Bewegungszeit', value: duration(stats?.movingTime ?? 0) },
                { label: 'Geschwindigkeit', value: kmh(stats?.currentSpeed ?? null) },
                { label: 'Aktuelle Höhe', value: meters(stats?.currentEle ?? null) },
                { label: 'Bergauf', value: meters(stats?.ascent ?? 0) },
                { label: 'Bergab', value: meters(stats?.descent ?? 0) },
              ]}
            />
            <View style={styles.row}>
              <Pressable style={[styles.button, styles.secondary]} onPress={onPauseToggle}>
                <Ionicons name={rec?.paused ? 'play' : 'pause'} size={22} color={colors.primary} />
                <Text style={[styles.buttonText, { color: colors.primary }]}>{rec?.paused ? 'Weiter' : 'Pause'}</Text>
              </Pressable>
              <Pressable style={[styles.button, styles.stop]} onPress={onStop}>
                <Ionicons name="stop" size={22} color="#fff" />
                <Text style={styles.buttonText}>Beenden</Text>
              </Pressable>
            </View>
          </>
        ) : (
          <>
            <View style={styles.chips}>
              {SPORTS.map((s) => (
                <Pressable
                  key={s.id}
                  onPress={() => setSport(s.id)}
                  style={[styles.chip, sport === s.id && styles.chipActive]}
                >
                  <Ionicons name={s.icon} size={18} color={sport === s.id ? '#fff' : colors.text} />
                  <Text style={[styles.chipText, sport === s.id && { color: '#fff' }]}>{s.label}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable
              style={({ pressed }) => [styles.button, styles.primary, pressed && { backgroundColor: colors.primaryDark }]}
              onPress={onStart}
            >
              <Ionicons name="play" size={22} color="#fff" />
              <Text style={styles.buttonText}>Aufzeichnung starten</Text>
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

const shadow = {
  shadowColor: '#000',
  shadowOpacity: 0.12,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 2 },
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  topBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    backgroundColor: colors.background,
    borderRadius: radius.m,
    paddingVertical: 10,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    ...shadow,
  },
  title: { fontSize: 18, fontWeight: '800', color: colors.text },
  recDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.route },
  locateButton: {
    position: 'absolute',
    right: 16,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow,
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.l,
    borderTopRightRadius: radius.l,
    padding: 16,
    gap: 14,
    ...shadow,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  chipActive: { backgroundColor: colors.primary },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.text },
  row: { flexDirection: 'row', gap: 10 },
  button: {
    flex: 1,
    borderRadius: radius.pill,
    paddingVertical: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primary: { backgroundColor: colors.primary },
  secondary: { backgroundColor: colors.primaryLight },
  stop: { backgroundColor: colors.text },
  buttonText: { color: '#fff', fontSize: 17, fontWeight: '700' },
});
