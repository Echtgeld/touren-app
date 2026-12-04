import Ionicons from '@expo/vector-icons/Ionicons';
import { Camera, Map } from '@maplibre/maplibre-react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ProfileChart } from '@/components/ProfileChart';
import { RouteLayer } from '@/components/RouteLayer';
import { StatGrid } from '@/components/StatGrid';
import { deleteTour, getPoints, getTour } from '@/lib/db';
import { dateLong, duration, km, kmh, meters, time } from '@/lib/format';
import { bounds, buildProfile, toLineString } from '@/lib/geo';
import { sportOf } from '@/lib/sports';
import { colors } from '@/theme/colors';
import { MAP_STYLE_URL } from '@/theme/map';

export default function TourDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const tourId = Number(id);
  const tour = useMemo(() => getTour(tourId), [tourId]);
  const points = useMemo(() => getPoints(tourId), [tourId]);
  const shape = useMemo(() => toLineString(points), [points]);
  const bbox = useMemo(() => bounds(points), [points]);
  const profile = useMemo(() => buildProfile(points), [points]);

  if (!tour) {
    return (
      <View style={styles.center}>
        <Text>Tour nicht gefunden.</Text>
      </View>
    );
  }

  const sport = sportOf(tour.sport);

  function onDelete() {
    Alert.alert('Tour löschen?', 'Das kann nicht rückgängig gemacht werden.', [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Löschen',
        style: 'destructive',
        onPress: () => {
          deleteTour(tourId);
          router.back();
        },
      },
    ]);
  }

  return (
    <>
      <Stack.Screen
        options={{
          headerShown: true,
          title: tour.name,
          headerBackTitle: 'Zurück',
          headerTintColor: colors.primary,
          headerTitleStyle: { color: colors.text },
          headerRight: () => (
            <Pressable onPress={onDelete} hitSlop={10}>
              <Ionicons name="trash-outline" size={22} color={colors.route} />
            </Pressable>
          ),
        }}
      />
      <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }}>
        <View style={styles.mapBox}>
          <Map style={StyleSheet.absoluteFill} mapStyle={MAP_STYLE_URL} logo={false}>
            {bbox && (
              <Camera
                initialViewState={{ bounds: bbox, padding: { top: 40, bottom: 40, left: 40, right: 40 } }}
              />
            )}
            <RouteLayer shape={shape} />
          </Map>
        </View>

        <View style={styles.body}>
          <View style={styles.metaRow}>
            <Ionicons name={sport.icon} size={18} color={colors.primary} />
            <Text style={styles.meta}>
              {sport.label} · {dateLong(tour.started_at)} · {time(tour.started_at)}–{time(tour.ended_at ?? tour.started_at)}
            </Text>
          </View>

          <StatGrid
            stats={[
              { label: 'Distanz', value: km(tour.distance) },
              { label: 'Bewegungszeit', value: duration(tour.moving_time) },
              { label: 'Gesamtzeit', value: duration(tour.total_time) },
              { label: 'Ø Geschwindigkeit', value: kmh(tour.avg_speed) },
              { label: 'Max. Geschwindigkeit', value: kmh(tour.max_speed) },
              { label: 'Pausen', value: duration(Math.max(0, tour.total_time - tour.moving_time)) },
              { label: 'Bergauf', value: meters(tour.ascent) },
              { label: 'Bergab', value: meters(tour.descent) },
              { label: 'Höchster Punkt', value: meters(tour.max_ele) },
              { label: 'Tiefster Punkt', value: meters(tour.min_ele) },
            ]}
          />

          <ProfileChart
            title="Höhenprofil"
            unit="m"
            color={colors.primary}
            data={profile.map((p) => ({ x: p.d, y: p.ele }))}
          />
          <ProfileChart
            title="Geschwindigkeitsprofil"
            unit="km/h"
            color={colors.route}
            decimals={0}
            minRange={5}
            data={profile.map((p) => ({ x: p.d, y: p.speed == null ? null : p.speed * 3.6 }))}
          />
        </View>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  mapBox: { height: 300, backgroundColor: colors.surface },
  body: { padding: 16, gap: 20 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  meta: { fontSize: 14, color: colors.textMuted, flexShrink: 1 },
});
