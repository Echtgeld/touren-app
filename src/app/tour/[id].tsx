import { Camera, Map, type MapRef, Marker as MapMarker } from '@maplibre/maplibre-react-native';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Check, ChevronRight, Image as ImageIcon, Images, Mountain, Navigation, Pencil, Scissors, Share2, Star, Trash, X } from 'lucide-react-native';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MapTypeButton } from '@/components/MapTypeButton';
import { MarkerLayer } from '@/components/MarkerLayer';
import { ShareCard, shareTourImage } from '@/components/ShareCard';
import { ProfileChart } from '@/components/ProfileChart';
import { RouteLayer } from '@/components/RouteLayer';
import { SportPicker } from '@/components/SportPicker';
import { Button, Card, ValueGrid } from '@/components/ui';
import { addCollection, collectionsOfTour, deleteMarker, deleteTour, getPoints, getSport, getTour, listCollections, listMarkers, listSports, listTourPeaks, setSetting, setTourCollections, updateTourInfo } from '@/lib/db';
import { markerEmoji, markerLabel } from '@/lib/markers';
import { useTourPhotos } from '@/lib/photos';
import { dateLong, duration, km, kmh, meters, time } from '@/lib/format';
import { bounds, buildProfile, GRADE_COLORS, gradeColors, toLineString } from '@/lib/geo';
import { shareTourGpx } from '@/lib/importExport';
import { iconFor } from '@/lib/sports';
import { radius, useColors } from '@/theme/colors';
import { useMapType } from '@/theme/map';

export default function TourDetail() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { mapStyle } = useMapType();
  const { id } = useLocalSearchParams<{ id: string }>();
  const tourId = Number(id);
  const [version, setVersion] = useState(0);
  // nach dem Zuschneiden o. Ä. neu laden
  useFocusEffect(useCallback(() => setVersion((v) => v + 1), []));
  const tour = useMemo(() => getTour(tourId), [tourId, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const points = useMemo(() => getPoints(tourId), [tourId, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const shape = useMemo(() => toLineString(points), [points]);
  const bbox = useMemo(() => bounds(points), [points]);
  const profile = useMemo(() => buildProfile(points), [points]);
  const grades = useMemo(() => gradeColors(profile), [profile]);
  const [cur, setCur] = useState<{ art: string; i: number } | null>(null);
  const [edit, setEdit] = useState<{ name: string; notes: string; rating: number | null; sport: string; cols: number[] } | null>(null);
  const [newCol, setNewCol] = useState('');
  const markers = useMemo(() => listMarkers(tourId), [tourId, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const peaks = useMemo(() => listTourPeaks(tourId), [tourId, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const cols = useMemo(() => {
    const mine = new Set(collectionsOfTour(tourId));
    return listCollections().filter((x) => mine.has(x.id));
  }, [tourId, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const { photos, status: photoStatus, load: loadPhotos } = useTourPhotos(tour?.started_at ?? null, tour?.ended_at ?? null);
  const [photo, setPhoto] = useState<string | null>(null);
  const mapRef = useRef<MapRef>(null);
  const shareRef = useRef<View>(null);
  const [snap, setSnap] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);

  if (!tour) {
    return (
      <View style={[styles.center, { backgroundColor: c.bg }]}>
        <Text style={{ color: c.text }}>Tour nicht gefunden.</Text>
      </View>
    );
  }

  const sport = getSport(tour.sport);
  const SportIcon = iconFor(sport?.icon);

  function onDelete() {
    Alert.alert('Tour löschen?', 'Das kann nicht rückgängig gemacht werden.', [
      { text: 'Abbrechen', style: 'cancel' },
      { text: 'Löschen', style: 'destructive', onPress: () => { deleteTour(tourId); router.back(); } },
    ]);
  }

  function onFollow() {
    setSetting('guideTour', String(tourId));
    router.navigate('/');
  }

  function openProfile(art: string, i?: number) {
    router.push({ pathname: '/verlauf', params: { id: String(tourId), art, ...(i != null ? { i: String(i) } : {}) } });
  }

  function ChartHead({ title, art }: { title: string; art: string }) {
    return (
      <Pressable
        onPress={() => openProfile(art, cur?.art === art ? cur.i : undefined)}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, opacity: pressed ? 0.6 : 1, marginBottom: 18 })}
      >
        <Text style={{ flex: 1, fontSize: 20, fontWeight: '700', color: c.text }}>{title}</Text>
        <ChevronRight size={22} color={c.muted} />
      </Pressable>
    );
  }

  function GradeLegend() {
    return (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
        <Text style={{ fontSize: 13, color: c.muted }}>Steigung</Text>
        {[...GRADE_COLORS].reverse().map((g) => (
          <View key={g.color} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: g.color }} />
            <Text style={{ fontSize: 13, color: c.muted }}>{g.label}</Text>
          </View>
        ))}
      </View>
    );
  }

  async function onShareImage() {
    setSharing(true);
    try {
      const uri = await mapRef.current?.createStaticMapImage({ output: 'file' });
      setSnap(uri ?? null);
      // kurz warten, bis das Kartenbild in der Vorschau-Karte gezeichnet ist
      await new Promise((r) => setTimeout(r, 400));
      await shareTourImage(shareRef);
    } catch (e) {
      Alert.alert('Bild konnte nicht erstellt werden', String(e));
    } finally {
      setSharing(false);
    }
  }

  function save() {
    if (!edit) return;
    updateTourInfo(tourId, edit.name.trim() || tour!.name, edit.notes.trim(), edit.rating, edit.sport);
    setTourCollections(tourId, edit.cols);
    setEdit(null);
    setVersion((v) => v + 1);
  }

  return (
    <>
      <Stack.Screen
        options={{
          headerShown: true,
          title: tour.name,
          headerBackTitle: 'Zurück',
          headerRight: () => (
            <View style={{ flexDirection: 'row', gap: 18 }}>
              <Pressable hitSlop={8} onPress={() => setEdit({ name: tour.name, notes: tour.notes ?? '', rating: tour.rating, sport: tour.sport, cols: collectionsOfTour(tourId) })}>
                <Pencil size={22} color={c.accent} />
              </Pressable>
              <Pressable hitSlop={8} onPress={onDelete}>
                <Trash size={22} color={c.danger} />
              </Pressable>
            </View>
          ),
        }}
      />
      <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ paddingBottom: 40 }}>
        <View style={[styles.mapBox, { backgroundColor: c.surface2 }]}>
          <Map ref={mapRef} style={StyleSheet.absoluteFill} mapStyle={mapStyle} logo={false}>
            {bbox && <Camera initialViewState={{ bounds: bbox, padding: { top: 40, bottom: 40, left: 40, right: 40 } }} />}
            <RouteLayer shape={shape} />
            {peaks.map((p) => (
              <MapMarker key={`g${p.id}`} id={`g${p.id}`} lngLat={[p.lon, p.lat]} onPress={() => Alert.alert(p.name, [p.ele != null ? meters(p.ele) : null, time(p.t)].filter(Boolean).join(' · '))}>
                <View style={styles.peakPin}>
                  <Mountain size={16} color="#fff" />
                </View>
              </MapMarker>
            ))}
            <MarkerLayer markers={markers} onPress={(m) => Alert.alert(`${markerEmoji(m.kind)} ${markerLabel(m.kind)}`, time(m.t))} />
            {photos.filter((p) => p.lat != null).map((p) => (
              <MapMarker key={p.id} id={`p${p.id}`} lngLat={[p.lon!, p.lat!]} onPress={() => setPhoto(p.uri)}>
                <Image source={{ uri: p.uri }} style={styles.photoPin} />
              </MapMarker>
            ))}
          </Map>
          <MapTypeButton style={{ position: 'absolute', top: 12, right: 12 }} />
        </View>

        <View style={styles.body}>
          <View style={{ gap: 4 }}>
            <View style={styles.metaRow}>
              <SportIcon size={18} color={c.accent} />
              <Text style={[styles.meta, { color: c.muted }]}>
                {sport?.name ?? 'Tour'} · {dateLong(tour.started_at)} · {time(tour.started_at)}–{time(tour.ended_at ?? tour.started_at)}
              </Text>
            </View>
            {tour.place && <Text style={[styles.meta, { color: c.muted }]}>{tour.place}</Text>}
            {cols.length > 0 && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                {cols.map((x) => (
                  <View key={x.id} style={[styles.colChip, { backgroundColor: c.accentSoft }]}>
                    <Text style={{ fontSize: 13, fontWeight: '600', color: c.accentText }}>{x.name}</Text>
                  </View>
                ))}
              </View>
            )}
            {tour.rating != null && tour.rating > 0 && (
              <View style={{ flexDirection: 'row', gap: 2 }}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star key={n} size={18} color="#F08C00" fill={n <= tour.rating! ? '#F08C00' : 'transparent'} />
                ))}
              </View>
            )}
          </View>

          {tour.notes ? (
            <Card>
              <Text style={{ fontSize: 15, color: c.text, lineHeight: 21 }}>{tour.notes}</Text>
            </Card>
          ) : null}

          <View style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button style={{ flex: 1 }} variant="secondary" icon={Navigation} title="Nachfahren" onPress={onFollow} />
              <Button style={{ flex: 1 }} variant="secondary" icon={Share2} title="GPX" onPress={() => shareTourGpx(tourId)} />
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button style={{ flex: 1 }} variant="secondary" icon={ImageIcon} title={sharing ? 'Moment …' : 'Als Bild'} onPress={onShareImage} />
              <Button
                style={{ flex: 1 }}
                variant="secondary"
                icon={Scissors}
                title="Zuschneiden"
                onPress={() => router.push({ pathname: '/zuschneiden', params: { id: String(tourId) } })}
              />
            </View>
          </View>

          <Card style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Images size={20} color={c.accent} />
              <Text style={{ flex: 1, fontSize: 17, fontWeight: '700', color: c.text }}>Fotos von unterwegs</Text>
              {photos.length > 0 && <Text style={{ color: c.muted }}>{photos.length}</Text>}
            </View>
            {photos.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {photos.map((p) => (
                  <Pressable key={p.id} onPress={() => setPhoto(p.uri)}>
                    <Image source={{ uri: p.uri }} style={styles.thumb} />
                  </Pressable>
                ))}
              </ScrollView>
            ) : photoStatus === 'done' ? (
              <Text style={{ color: c.muted, fontSize: 14 }}>In dieser Zeit hast du keine Fotos gemacht.</Text>
            ) : photoStatus === 'denied' ? (
              <Text style={{ color: c.muted, fontSize: 14 }}>Kein Zugriff auf Fotos. Du kannst ihn in den iPhone-Einstellungen unter Touren → Fotos erlauben.</Text>
            ) : (
              <>
                <Text style={{ color: c.muted, fontSize: 14 }}>
                  Zeigt die Fotos aus deiner Fotos-App, die du während der Tour gemacht hast. Sie bleiben in der Fotos-App.
                </Text>
                <Button variant="secondary" icon={Images} title={photoStatus === 'loading' ? 'Suche …' : 'Fotos suchen'} onPress={() => loadPhotos(true)} />
              </>
            )}
          </Card>

          {peaks.length > 0 && (
            <Card style={{ gap: 4 }}>
              <Text style={{ fontSize: 17, fontWeight: '700', color: c.text, marginBottom: 4 }}>
                {peaks.length === 1 ? '1 Gipfel' : `${peaks.length} Gipfel`}
              </Text>
              {peaks.map((p) => (
                <View key={p.id} style={[styles.markerRow, { borderBottomColor: c.line }]}>
                  <View style={[styles.peakPin, { width: 28, height: 28 }]}>
                    <Mountain size={15} color="#fff" />
                  </View>
                  <Text style={{ flex: 1, fontSize: 16, color: c.text }} numberOfLines={1}>{p.name}</Text>
                  {p.ele != null && <Text style={{ fontSize: 16, fontWeight: '600', color: c.text }}>{meters(p.ele)}</Text>}
                  <Text style={{ color: c.muted }}>{time(p.t)}</Text>
                </View>
              ))}
            </Card>
          )}

          {markers.length > 0 && (
            <Card style={{ gap: 4 }}>
              <Text style={{ fontSize: 17, fontWeight: '700', color: c.text, marginBottom: 4 }}>Markierungen</Text>
              {markers.map((m) => (
                <View key={m.id} style={[styles.markerRow, { borderBottomColor: c.line }]}>
                  <Text style={{ fontSize: 20 }}>{markerEmoji(m.kind)}</Text>
                  <Text style={{ flex: 1, fontSize: 16, color: c.text }}>{markerLabel(m.kind)}</Text>
                  <Text style={{ color: c.muted }}>{time(m.t)}</Text>
                  <Pressable
                    hitSlop={8}
                    onPress={() => {
                      deleteMarker(m.id);
                      setVersion((v) => v + 1);
                    }}
                  >
                    <Trash size={18} color={c.muted} />
                  </Pressable>
                </View>
              ))}
            </Card>
          )}

          <Card>
            <ValueGrid
              items={[
                { label: 'Distanz', value: km(tour.distance) },
                { label: 'Bewegungszeit', value: duration(tour.moving_time) },
                { label: 'Gesamtzeit', value: duration(tour.total_time) },
              ]}
            />
          </Card>

          <Card style={{ gap: 14 }}>
            <ChartHead title="Höhenprofil" art="hoehe" />
            <ProfileChart
              unit="m"
              color={c.accent}
              data={profile.map((p) => ({ x: p.d, y: p.ele }))}
              bands={grades}
              cursor={cur?.art === 'hoehe' ? cur.i : null}
              onCursor={(i) => setCur({ art: 'hoehe', i })}
              label={(i) => `${meters(profile[i].ele)} · ${km(profile[i].d)}`}
            />
            <GradeLegend />
            <ValueGrid
              columns={2}
              items={[
                { label: 'Aufstieg', value: meters(tour.ascent) },
                { label: 'Abstieg', value: meters(tour.descent) },
                { label: 'Höchster Punkt', value: meters(tour.max_ele) },
                { label: 'Tiefster Punkt', value: meters(tour.min_ele) },
              ]}
            />
          </Card>

          <Card style={{ gap: 14 }}>
            <ChartHead title="Geschwindigkeit" art="tempo" />
            <ProfileChart
              unit="km/h"
              color={c.route}
              minRange={5}
              data={profile.map((p) => ({ x: p.d, y: p.speed == null ? null : p.speed * 3.6 }))}
              background={profile.map((p) => p.ele)}
              cursor={cur?.art === 'tempo' ? cur.i : null}
              onCursor={(i) => setCur({ art: 'tempo', i })}
              label={(i) => `${kmh(profile[i].speed)} · ${km(profile[i].d)}`}
            />
            <ValueGrid
              columns={2}
              items={[
                { label: 'Ø Geschwindigkeit', value: kmh(tour.avg_speed) },
                { label: 'Max. Geschwindigkeit', value: kmh(tour.max_speed) },
                { label: 'Bewegungszeit', value: duration(tour.moving_time) },
                { label: 'Pausen', value: duration(Math.max(0, tour.total_time - tour.moving_time)) },
              ]}
            />
          </Card>
        </View>
      </ScrollView>

      <Modal visible={edit != null} transparent animationType="slide" onRequestClose={() => setEdit(null)}>
        <Pressable style={styles.backdrop} onPress={() => setEdit(null)} />
        <View style={[styles.sheet, { backgroundColor: c.surface, paddingBottom: insets.bottom + 16 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={{ flex: 1, fontSize: 18, fontWeight: '700', color: c.text }}>Tour bearbeiten</Text>
            <Pressable hitSlop={8} onPress={() => setEdit(null)}>
              <X size={24} color={c.muted} />
            </Pressable>
          </View>
          <Text style={[styles.label, { color: c.text }]}>Name</Text>
          <TextInput
            value={edit?.name ?? ''}
            onChangeText={(name) => setEdit((e) => (e ? { ...e, name } : e))}
            style={[styles.input, { backgroundColor: c.surface2, color: c.text }]}
          />
          <Text style={[styles.label, { color: c.text }]}>Sportart</Text>
          <SportPicker sports={listSports()} value={edit?.sport ?? null} onChange={(s) => setEdit((e) => (e ? { ...e, sport: s } : e))} />
          <Text style={[styles.label, { color: c.text }]}>Sammlungen</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {listCollections().map((x) => {
              const on = edit?.cols.includes(x.id);
              return (
                <Pressable
                  key={x.id}
                  onPress={() => setEdit((e) => (e ? { ...e, cols: on ? e.cols.filter((v) => v !== x.id) : [...e.cols, x.id] } : e))}
                  style={[styles.colChip, { backgroundColor: on ? c.accent : c.surface2 }]}
                >
                  <Text style={{ fontWeight: '600', color: on ? c.onAccent : c.text }}>{x.name}</Text>
                </Pressable>
              );
            })}
            <TextInput
              value={newCol}
              onChangeText={setNewCol}
              placeholder="+ Neue Sammlung"
              placeholderTextColor={c.muted}
              returnKeyType="done"
              onSubmitEditing={() => {
                const n = newCol.trim();
                if (!n) return;
                const nid = addCollection(n);
                setNewCol('');
                setEdit((e) => (e ? { ...e, cols: [...e.cols, nid] } : e));
              }}
              style={[styles.colChip, { backgroundColor: c.surface2, color: c.text, minWidth: 140 }]}
            />
          </View>
          <Text style={[styles.label, { color: c.text }]}>Bewertung</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable key={n} hitSlop={6} onPress={() => setEdit((e) => (e ? { ...e, rating: e.rating === n ? null : n } : e))}>
                <Star size={32} color="#F08C00" fill={edit?.rating != null && n <= edit.rating ? '#F08C00' : 'transparent'} />
              </Pressable>
            ))}
          </View>
          <Text style={[styles.label, { color: c.text }]}>Notiz</Text>
          <TextInput
            value={edit?.notes ?? ''}
            onChangeText={(notes) => setEdit((e) => (e ? { ...e, notes } : e))}
            placeholder="Wie war die Tour?"
            placeholderTextColor={c.muted}
            multiline
            style={[styles.input, { backgroundColor: c.surface2, color: c.text, minHeight: 90, textAlignVertical: 'top' }]}
          />
          <Button style={{ marginTop: 16 }} icon={Check} title="Speichern" onPress={save} />
        </View>
      </Modal>
      <Modal visible={photo != null} transparent animationType="fade" onRequestClose={() => setPhoto(null)}>
        <Pressable style={styles.photoBg} onPress={() => setPhoto(null)}>
          {photo && <Image source={{ uri: photo }} style={{ width: '100%', height: '80%' }} resizeMode="contain" />}
          <Text style={{ color: '#fff', marginTop: 12 }}>Tippen zum Schließen</Text>
        </Pressable>
      </Modal>

      <View style={{ position: 'absolute', left: -2000, top: 0 }} pointerEvents="none">
        <ShareCard ref={shareRef} tour={tour} sportName={sport?.name ?? 'Tour'} mapImage={snap} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  peakPin: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#8A5A2B', borderWidth: 2, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  mapBox: { height: 300 },
  photoPin: { width: 40, height: 40, borderRadius: 8, borderWidth: 2, borderColor: '#fff' },
  thumb: { width: 96, height: 96, borderRadius: 10 },
  photoBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', alignItems: 'center', justifyContent: 'center' },
  colChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill },
  markerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  body: { padding: 16, gap: 16 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  meta: { fontSize: 14, flexShrink: 1 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { borderTopLeftRadius: radius.l, borderTopRightRadius: radius.l, padding: 16 },
  label: { fontSize: 15, fontWeight: '600', marginTop: 14, marginBottom: 6 },
  input: { borderRadius: radius.m, paddingHorizontal: 14, paddingVertical: 12, fontSize: 17 },
});
