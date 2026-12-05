import { Camera, Map } from '@maplibre/maplibre-react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Trash } from 'lucide-react-native';
import { useMemo } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ProfileChart } from '@/components/ProfileChart';
import { RouteLayer } from '@/components/RouteLayer';
import { MapTypeButton } from '@/components/MapTypeButton';
import { StatTiles } from '@/components/ui';
import { deleteTour, getPoints, getSport, getTour } from '@/lib/db';
import { dateLong, duration, km, kmh, meters, time } from '@/lib/format';
import { bounds, buildProfile, toLineString } from '@/lib/geo';
import { iconFor } from '@/lib/sports';
import { useColors } from '@/theme/colors';
import { useMapType } from '@/theme/map';

export default function TourDetail() {
  const colors = useColors();
  const { mapStyle } = useMapType();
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

  const sport = getSport(tour.sport);
  const SportIcon = iconFor(sport?.icon);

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
          headerRight: () => (
            <Pressable onPress={onDelete} hitSlop={10}>
              <Trash size={22} color={colors.danger} />
            </Pressable>
          ),
        }}
      />
      <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ paddingBottom: 40 }}>
        <View style={[styles.mapBox, { backgroundColor: colors.surface2 }]}>
          <Map style={StyleSheet.absoluteFill} mapStyle={mapStyle} logo={false}>
            {bbox && (
              <Camera
                initialViewState={{ bounds: bbox, padding: { top: 40, bottom: 40, left: 40, right: 40 } }}
              />
            )}
            <RouteLayer shape={shape} />
          </Map>
          <MapTypeButton style={{ position: 'absolute', top: 12, right: 12 }} />
        </View>

        <View style={styles.body}>
          <View style={styles.metaRow}>
            <SportIcon size={18} color={colors.accent} />
            <Text style={[styles.meta, { color: colors.muted }]}>
              {sport?.name ?? 'Tour'} · {dateLong(tour.started_at)} · {time(tour.started_at)}–{time(tour.ended_at ?? tour.started_at)}
            </Text>
          </View>

          <StatTiles columns={3}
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
            color={colors.accent}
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
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  mapBox: { height: 300 },
  body: { padding: 16, gap: 20 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  meta: { fontSize: 14, flexShrink: 1 },
});
