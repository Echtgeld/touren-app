import { type CameraRef, type MapRef, Marker as MapMarker, UserLocation } from '@maplibre/maplibre-react-native';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, Check, ChevronRight, Ellipsis, Expand, Film, Image as ImageIcon, Images, Mic, Mountain, Navigation, Gauge, MapPin, NotebookPen, Pencil, Repeat, Route as RouteIcon, TrendingUp, Scissors, Share2, Signpost, Star, Trash } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppMap } from '@/components/AppMap';
import { MapCamera } from '@/components/MapCamera';
import { Chip } from '@/components/Chip';
import { LocateButton, MapRoundButton, MapTypeButton, PeakButton } from '@/components/MapTypeButton';
import { MarkerLayer } from '@/components/MarkerLayer';
import { OptionSheet } from '@/components/OptionSheet';
import { SpeedLegendBlock } from '@/components/ChartLegend';
import { GradeLegend } from '@/components/GradeLegend';
import { NameDialog } from '@/components/NameDialog';
import { WayBar } from '@/components/WayBar';
import { fetchTourWays } from '@/lib/tourWays';
import { tourMatchesPlan } from '@/lib/planLink';
import { fastest, routeOf, sameText } from '@/lib/sameRoute';
import type { WayMix } from '@/lib/routing';
import { ShareCard, shareTourImage } from '@/components/ShareCard';
import { ProfileChart, useFadingCursor } from '@/components/ProfileChart';
import { RouteLayer } from '@/components/RouteLayer';
import { PeakLayer, PeakPin } from '@/components/PeakLayer';
import { PhotoViewer } from '@/components/PhotoViewer';
import { SportPicker } from '@/components/SportPicker';
import { Button, Card, KEYBOARD_DONE_ID, KeyboardDoneBar, RoundButton, ValueGrid, SectionTitle } from '@/components/ui';
import { addCollection, RIDE, collectionsOfTour, deleteMarker, deleteTour, getPoints, getSport, getTour, hasMatchedPoints, listCollections, listPlans, listTours, listMarkers, listSports, listTourPeaks, setMatchedPoints, setSetting, setTourCollections, speedKindOf, updateTourInfo } from '@/lib/db';
import { autoDem } from '@/lib/dem';
import { matchTour } from '@/lib/mapMatch';
import { markerEmoji, markerLabel } from '@/lib/markers';
import { useTourPhotos } from '@/lib/photos';
import { tourPlace } from '@/lib/places';
import { dateLong, duration, durationExact, km, kmh, meters, time, kmExact } from '@/lib/format';
import { bounds, buildProfile, gradeColors, speedColors, toLineString } from '@/lib/geo';
import { planFromTour, shareTourGpx } from '@/lib/importExport';
import { BottomSheet } from '@/components/BottomSheet';
import { SportSymbol } from '@/components/SportSymbol';
import { Tiles } from '@/components/Tiles';
import { IS_WEB, SCROLLBAR, usePcLayout } from '@/lib/platform';
import { fitBox } from '@/lib/mapFit';
import { FLOAT_GAP, MAP_BUTTON, mapTop, radius, SIDE_WIDTH, useColors } from '@/theme/colors';
import { useMapType } from '@/theme/map';
import { useAppActive } from '@/lib/useAppActive';
import { useNearPeaks } from '@/lib/useNearPeaks';

export default function TourDetail() {
  const pc = usePcLayout();
  const { width } = useWindowDimensions();
  const appActive = useAppActive();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { mapStyle } = useMapType('tour');
  const { id } = useLocalSearchParams<{ id: string }>();
  const tourId = Number(id);
  const [version, setVersion] = useState(0);
  // nach dem Zuschneiden o. Ä. neu laden
  useFocusEffect(useCallback(() => setVersion((v) => v + 1), []));
  const tour = useMemo(() => getTour(tourId), [tourId, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const points = useMemo(() => getPoints(tourId), [tourId, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const shape = useMemo(() => toLineString(points), [points]);
  const bbox = useMemo(() => bounds(points), [points]);
  const profile = useMemo(() => buildProfile(points, speedKindOf(tour?.sport)), [points, tour?.sport]);
  // Ältere Touren: Höhen aus dem Geländemodell einmal nachladen (braucht Internet)
  useEffect(() => {
    let alive = true;
    autoDem(tourId).then((ok) => alive && ok && setVersion((v) => v + 1));
    return () => {
      alive = false;
    };
  }, [tourId]);
  const grades = useMemo(() => gradeColors(profile), [profile]);
  const speeds = useMemo(() => speedColors(profile), [profile]);
  // Cursor verschwindet ein paar Sekunden nach dem Loslassen
  const [cur, setCur, releaseCur] = useFadingCursor<{ art: string; i: number }>();
  const [edit, setEdit] = useState<{ name: string; notes: string; rating: number | null; sport: string; cols: number[] } | null>(null);
  const [newCol, setNewCol] = useState('');
  const markers = useMemo(() => listMarkers(tourId), [tourId, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const peaks = useMemo(() => listTourPeaks(tourId), [tourId, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const cols = useMemo(() => {
    const mine = new Set(collectionsOfTour(tourId));
    return listCollections().filter((x) => mine.has(x.id));
  }, [tourId, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const { photos, status: photoStatus, load: loadPhotos } = useTourPhotos(tour?.started_at ?? null, tour?.ended_at ?? null);
  // großes Foto: Stelle in `photos`
  const [photo, setPhoto] = useState<number | null>(null);
  // Beim Ziehen im Diagramm steht die Seite still
  const [holding, setHolding] = useState(false);
  const coords = useMemo(() => points.map((p) => [p.lon, p.lat]), [points]);
  const near = useNearPeaks(coords, 'tour');
  const mapRef = useRef<MapRef>(null);
  const cameraRef = useRef<CameraRef>(null);
  const [showMe, setShowMe] = useState(false);
  const shareRef = useRef<View>(null);
  const [snap, setSnap] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [menu, setMenu] = useState(false);
  const [pastMap, setPastMap] = useState(false);
  const [voice, setVoice] = useState(false);
  const [waysBusy, setWaysBusy] = useState(false);
  const [matchBusy, setMatchBusy] = useState(false);
  const matched = useMemo(() => hasMatchedPoints(tourId), [tourId, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const tourWays = useMemo<WayMix | null>(() => {
    try {
      return tour?.ways ? (JSON.parse(tour.ways) as WayMix) : null;
    } catch {
      return null;
    }
  }, [tour]);

  // „Diese Strecke“: alle Fahrten auf derselben Strecke, danach die in Gegenrichtung
  const route = useMemo(() => (tour?.ended_at ? routeOf(tour.id, listTours()) : null), [tour]);
  const sameRuns = route ? [...route.runs.map((t) => ({ tour: t, reversed: false })), ...route.opposite.map((t) => ({ tour: t, reversed: true }))] : [];
  const fastestId = route && route.runs.length > 1 ? fastest(route.runs)?.id : null;

  // Planung, der diese Tour gefolgt ist
  const plans = useMemo(() => (tour?.ended_at ? listPlans().filter((p) => tourMatchesPlan(tour, p, speedKindOf)) : []), [tour]);

  if (!tour) {
    return (
      <View style={[styles.center, { backgroundColor: c.bg }]}>
        <Text style={{ fontSize: 15, color: c.text }}>Tour nicht gefunden.</Text>
      </View>
    );
  }

  const sport = getSport(tour.sport);
  const ride = tour.sport === RIDE;

  function onDelete() {
    Alert.alert('Tour löschen?', 'Sie bleibt 30 Tage im Papierkorb (Einstellungen) und lässt sich dort wiederherstellen.', [
      { text: 'Abbrechen', style: 'cancel' },
      { text: 'Löschen', style: 'destructive', onPress: () => { deleteTour(tourId); router.back(); } },
    ]);
  }

  async function onMatch() {
    if (matchBusy) return;
    setMatchBusy(true);
    try {
      const ok = await matchTour(tourId);
      if (ok) setVersion((v) => v + 1);
      else Alert.alert('Nicht angepasst', 'Zu dieser Spur wurden keine passenden Wege gefunden.');
    } catch {
      Alert.alert('Ohne Netz', 'Die Spur konnte gerade nicht angepasst werden. Versuche es später noch einmal.');
    } finally {
      setMatchBusy(false);
    }
  }

  function onFollow() {
    setSetting('guideTour', String(tourId));
    router.navigate('/');
  }

  function openProfile(art: string, i?: number) {
    router.push({ pathname: '/verlauf', params: { id: String(tourId), art, ...(i != null ? { i: String(i) } : {}) } });
  }

  function ChartHead({ title, art, icon: Icon }: { title: string; art: string; icon: typeof Mountain }) {
    return (
      <Pressable
        onPress={() => openProfile(art, cur?.art === art ? cur.i : undefined)}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, opacity: pressed ? 0.6 : 1, marginBottom: 10 })}
      >
        <Icon size={20} color={c.accent} />
        <Text style={{ flex: 1, fontSize: 17, fontWeight: '700', color: c.text }}>{title}</Text>
        <ChevronRight size={20} color={c.muted} />
      </Pressable>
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

  const top = mapTop(insets.top);
  const mapHeight = insets.top + 356;
  const mapPadding = { top: insets.top + 64, bottom: 44, left: 40, right: 70 };
  const box = bbox && fitBox(bbox, { width, height: mapHeight }, mapPadding);

  const mapBox = (
    <View style={[pc ? { flex: 1 } : { height: mapHeight }, { backgroundColor: c.surface2 }]}>
      {appActive && (
      <AppMap
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        mapStyle={mapStyle}
        cameraRef={cameraRef}
        controlsTop={top + MAP_BUTTON + 8}
        controls={[
          <PeakButton key="gipfel" peaks={near} />,
          box && <MapRoundButton key="alles" icon={Expand} label="Ganze Tour zeigen" onPress={() => cameraRef.current?.fitBounds(box, { padding: mapPadding, duration: 500 })} />,
          <LocateButton key="ort" cameraRef={cameraRef} onShow={() => setShowMe(true)} />,
          <MapTypeButton key="typ" scope="tour" />,
        ]}
      >
        {box && <MapCamera ref={cameraRef} initialViewState={{ bounds: box, padding: mapPadding }} />}
        <RouteLayer shape={shape} />
        <PeakLayer mode={near.mode} more={near.peaks} reached={peaks} onPress={(p) => Alert.alert(p.name, [p.ele != null ? meters(p.ele) : null, time(p.t)].filter(Boolean).join(' · '))} />
        <MarkerLayer markers={markers} onPress={(m) => Alert.alert(`${markerEmoji(m.kind)} ${markerLabel(m.kind)}`, time(m.t))} />
        {photos.filter((p) => p.lat != null).map((p) => (
          <MapMarker key={p.id} id={`p${p.id}`} lngLat={[p.lon!, p.lat!]} onPress={() => setPhoto(photos.indexOf(p))}>
            <Image source={{ uri: p.uri }} style={styles.photoPin} />
          </MapMarker>
        ))}
        {showMe && <UserLocation />}
      </AppMap>
      )}
    </View>
  );

  const mapButtons = (
    <>
      <MapRoundButton icon={ArrowLeft} label="Zurück" onPress={() => router.back()} style={{ position: 'absolute', top, left: FLOAT_GAP }} />
      {/* am PC liegt der Scrollbalken neben der Karte, der Knopf soll trotzdem über den Kartenknöpfen stehen */}
      <MapRoundButton icon={Ellipsis} label="Mehr" onPress={() => setMenu(true)} style={{ position: 'absolute', top, right: FLOAT_GAP + (pc ? 0 : SCROLLBAR) }} />
    </>
  );

  return (
    <>
      {/* Zurück nur über den Pfeil: Beim Ziehen im Diagramm würde sonst die ganze Seite mitwischen */}
      <Stack.Screen options={{ gestureEnabled: false }} />
      <View style={{ flex: 1, flexDirection: pc ? 'row' : 'column' }}>
      {/* PC-Ansicht: Karte groß daneben */}
      {pc && (
        <View style={{ flex: 1 }}>
          {mapBox}
          {mapButtons}
        </View>
      )}
      <ScrollView style={[{ backgroundColor: c.bg }, pc ? { width: SIDE_WIDTH, flexGrow: 0 } : { flex: 1 }]}
        contentContainerStyle={{ paddingBottom: 40 }}
        scrollEnabled={!holding}
        scrollEventThrottle={32}
        onScroll={(e) => {
          // Unter der Karte bekommen die schwebenden Knöpfe eine Leiste mit dem Namen als Hintergrund
          const s = !pc && e.nativeEvent.contentOffset.y > mapHeight - top - 48;
          if (s !== pastMap) setPastMap(s);
        }}
      >
        {!pc && mapBox}

        <View style={styles.body}>
          <View style={{ gap: 4 }}>
            <Text style={{ fontSize: 22, fontWeight: '800', color: c.text }}>{tour.name}</Text>
            <View style={styles.metaRow}>
              <SportSymbol icon={sport?.icon} size={18} />
              <Text style={[styles.meta, { color: c.muted }]}>
                {sport?.name ?? 'Tour'} · {dateLong(tour.started_at)} · {time(tour.started_at)}–{time(tour.ended_at ?? tour.started_at)}
              </Text>
            </View>
            {tourPlace(tour) && <Text style={[styles.meta, { color: c.muted }]}>{tourPlace(tour)}</Text>}
            {plans.map((p) => (
              <Pressable key={p.id} hitSlop={4} onPress={() => router.push(`/plan/${p.id}`)} style={[styles.metaRow, { marginTop: 2 }]}>
                <Signpost size={18} color={c.accent} />
                <Text style={[styles.meta, { color: c.text }]} numberOfLines={1}>Planung: {p.name}</Text>
                <ChevronRight size={16} color={c.muted} />
              </Pressable>
            ))}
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

          <Tiles
            items={[
              { label: 'Zeit', value: duration(tour.moving_time) },
              { label: 'Distanz', value: kmExact(tour.distance) },
              { label: 'Ø-Tempo', value: kmh(tour.avg_speed) },
              { label: 'Aufstieg', value: meters(tour.ascent) },
            ]}
          />

          {tour.notes ? (
            <Card style={{ gap: 6 }}>
              <SectionTitle icon={NotebookPen}>Notiz</SectionTitle>
              <Text style={{ fontSize: 15, color: c.text, lineHeight: 21 }}>{tour.notes}</Text>
            </Card>
          ) : null}

          {peaks.length > 0 && (
            <Card style={{ gap: 4 }}>
              <SectionTitle icon={Mountain}>{peaks.length === 1 ? '1 Gipfel' : `${peaks.length} Gipfel`}</SectionTitle>
              {peaks.map((p) => (
                <View key={p.id} style={[styles.markerRow, { borderBottomColor: c.line }]}>
                  <PeakPin />
                  <Text style={{ flex: 1, fontSize: 17, color: c.text }} numberOfLines={1}>{p.name}</Text>
                  {p.ele != null && <Text style={{ fontSize: 17, fontWeight: '600', color: c.text }}>{meters(p.ele)}</Text>}
                  <Text style={{ fontSize: 13, color: c.muted }}>{time(p.t)}</Text>
                </View>
              ))}
            </Card>
          )}

          <Card style={{ gap: 14 }}>
            <ChartHead title="Höhenprofil" art="hoehe" icon={TrendingUp} />
            <ProfileChart
              unit="m"
              color={c.elevation}
              data={profile.map((p) => ({ x: p.d, y: p.ele }))}
              bands={grades}
              cursor={cur?.art === 'hoehe' ? cur.i : null}
              onCursor={(i) => setCur({ art: 'hoehe', i })}
              onRelease={releaseCur}
              onHold={setHolding}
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
            <ChartHead title="Tempo" art="tempo" icon={Gauge} />
            <ProfileChart
              unit="km/h"
              color={c.elevation}
              bands={speeds?.colors}
              minRange={5}
              data={profile.map((p) => ({ x: p.d, y: p.speed == null ? null : p.speed * 3.6 }))}
              background={profile.map((p) => p.ele)}
              cursor={cur?.art === 'tempo' ? cur.i : null}
              onCursor={(i) => setCur({ art: 'tempo', i })}
              onRelease={releaseCur}
              onHold={setHolding}
              label={(i) => `${kmh(profile[i].speed)} · ${km(profile[i].d)}`}
            />
            {speeds && <SpeedLegendBlock steps={speeds.steps} height={profile.some((p) => p.ele != null)} />}
            <ValueGrid
              columns={2}
              items={[
                { label: 'Ø-Tempo', value: kmh(tour.avg_speed) },
                { label: 'Max. Tempo', value: kmh(tour.max_speed) },
                { label: 'Gesamtzeit', value: duration(tour.total_time) },
                { label: 'Bewegungszeit', value: duration(tour.moving_time) },
              ]}
            />
          </Card>

          {!ride && <Card style={{ gap: 10 }}>
            <SectionTitle icon={RouteIcon}>Wegarten</SectionTitle>
            {tourWays ? (
              <WayBar ways={tourWays} />
            ) : (
              <>
                <Text style={{ fontSize: 13, color: c.muted, lineHeight: 18 }}>
                  Asphalt, Schotter oder Pfad: Dafür schickt die App vereinfachte Punkte dieser Strecke (etwa alle 300 m) an den Routendienst BRouter. Bei nachgefahrenen Planungen geht das automatisch ohne Internet.
                </Text>
                <Button
                  variant="secondary"
                  icon={RouteIcon}
                  title={waysBusy ? 'Wird ermittelt …' : 'Wegarten ermitteln'}
                  onPress={async () => {
                    if (waysBusy) return;
                    setWaysBusy(true);
                    try {
                      await fetchTourWays(tourId);
                      setVersion((v) => v + 1);
                    } catch (e) {
                      Alert.alert('Wegarten nicht ermittelt', `Keine Verbindung oder kein Weg gefunden.\n${String(e).slice(0, 120)}`);
                    } finally {
                      setWaysBusy(false);
                    }
                  }}
                />
              </>
            )}
          </Card>}

          {sameRuns.length > 1 && (
            <Card style={{ gap: 4 }}>
              <Pressable onPress={() => router.push(`/strecke/${tour.id}`)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4, opacity: pressed ? 0.6 : 1 })}>
                <Repeat size={20} color={c.accent} />
                <Text style={{ flex: 1, fontSize: 17, fontWeight: '700', color: c.text }}>Diese Strecke</Text>
                <Text style={{ fontSize: 13, color: c.muted }}>Vergleichen</Text>
                <ChevronRight size={20} color={c.muted} />
              </Pressable>
              {sameRuns.map((r) => {
                const self = r.tour.id === tour.id;
                const fast = r.tour.id === fastestId;
                return (
                  <Pressable
                    key={r.tour.id}
                    disabled={self}
                    onPress={() => router.push(`/tour/${r.tour.id}`)}
                    style={[styles.runRow, { borderTopColor: c.line, backgroundColor: self ? c.surface2 : 'transparent' }]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 15, color: c.text, fontWeight: self ? '700' : '500' }}>
                        {dateLong(r.tour.started_at)} · {time(r.tour.started_at)}
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 6, marginTop: 2, flexWrap: 'wrap' }}>
                        {self && <Text style={[styles.badge, { backgroundColor: c.line, color: c.text }]}>diese Tour</Text>}
                        {fast && <Text style={[styles.badge, { backgroundColor: c.accent, color: c.onAccent }]}>schnellste</Text>}
                        {r.reversed && <Text style={[styles.badge, { backgroundColor: c.line, color: c.text }]}>umgekehrt</Text>}
                      </View>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={{ fontSize: 15, color: c.text, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{durationExact(r.tour.moving_time)}</Text>
                      <Text style={{ color: c.muted, fontSize: 13 }}>{kmh(r.tour.avg_speed)}</Text>
                    </View>
                    {!self && <ChevronRight size={20} color={c.muted} />}
                  </Pressable>
                );
              })}
              <Text style={{ color: c.muted, fontSize: 13, lineHeight: 18, marginTop: 4 }}>
                {sameText()} Zeit = Bewegungszeit. Die schnellste gilt nur für die gleiche Richtung.
              </Text>
            </Card>
          )}

          {!IS_WEB && (
          <Card style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Images size={20} color={c.accent} />
              <Text style={{ flex: 1, fontSize: 17, fontWeight: '700', color: c.text }}>Fotos von unterwegs</Text>
              {photos.length > 0 && <Text style={{ fontSize: 13, color: c.muted }}>{photos.length}</Text>}
            </View>
            {photos.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
                {photos.map((p) => (
                  <Pressable key={p.id} onPress={() => setPhoto(photos.indexOf(p))}>
                    <Image source={{ uri: p.uri }} style={styles.thumb} />
                  </Pressable>
                ))}
              </ScrollView>
            ) : photoStatus === 'done' ? (
              <Text style={{ color: c.muted, fontSize: 13 }}>In dieser Zeit hast du keine Fotos gemacht.</Text>
            ) : photoStatus === 'denied' ? (
              <Text style={{ color: c.muted, fontSize: 13 }}>Kein Zugriff auf Fotos. Du kannst ihn in den iPhone-Einstellungen unter Summit → Fotos erlauben.</Text>
            ) : (
              <>
                <Text style={{ color: c.muted, fontSize: 13 }}>
                  Zeigt die Fotos aus deiner Fotos-App, die du während der Tour gemacht hast. Sie bleiben in der Fotos-App.
                </Text>
                <Button variant="secondary" icon={Images} title={photoStatus === 'loading' ? 'Suche …' : 'Fotos suchen'} onPress={() => loadPhotos(true)} />
              </>
            )}
          </Card>
          )}

          {markers.length > 0 && (
            <Card style={{ gap: 4 }}>
              <SectionTitle icon={MapPin}>Markierungen</SectionTitle>
              {markers.map((m) => (
                <View key={m.id} style={[styles.markerRow, { borderBottomColor: c.line }]}>
                  <Text style={{ fontSize: 20 }}>{markerEmoji(m.kind)}</Text>
                  <Text style={{ flex: 1, fontSize: 17, color: c.text }}>{markerLabel(m.kind)}</Text>
                  <Text style={{ fontSize: 13, color: c.muted }}>{time(m.t)}</Text>
                  <Pressable
                    hitSlop={8}
                    accessibilityLabel="Markierung löschen"
                    onPress={() =>
                      Alert.alert(`Markierung „${markerLabel(m.kind)}“ löschen?`, undefined, [
                        { text: 'Abbrechen', style: 'cancel' },
                        {
                          text: 'Löschen',
                          style: 'destructive',
                          onPress: () => {
                            deleteMarker(m.id);
                            setVersion((v) => v + 1);
                          },
                        },
                      ])
                    }
                  >
                    <Trash size={20} color={c.danger} />
                  </Pressable>
                </View>
              ))}
            </Card>
          )}

        </View>
      </ScrollView>
      {!pc && pastMap && (
        <View style={[styles.topBar, { height: top + MAP_BUTTON + 8, paddingTop: top, paddingBottom: 8, backgroundColor: c.bg, borderBottomColor: c.line }]}>
          <Text style={{ fontSize: 17, fontWeight: '700', color: c.text }} numberOfLines={1}>{tour.name}</Text>
        </View>
      )}
      {!pc && mapButtons}
      </View>

      <BottomSheet visible={edit != null} title="Tour bearbeiten" onClose={() => setEdit(null)} extra={<KeyboardDoneBar />}>
        <Text style={[styles.label, { color: c.text }]}>Name</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TextInput
            value={edit?.name ?? ''}
            onChangeText={(name) => setEdit((e) => (e ? { ...e, name } : e))}
            returnKeyType="done"
            inputAccessoryViewID={KEYBOARD_DONE_ID}
            style={[styles.input, { flex: 1, backgroundColor: c.surface2, color: c.text }]}
          />
          {!IS_WEB && (
          <RoundButton icon={Mic} label="Name per Sprache" variant="primary" onPress={() => setVoice(true)} />
          )}
        </View>
        <NameDialog
          visible={voice}
          title="Tourname"
          initial={edit?.name ?? ''}
          onCancel={() => setVoice(false)}
          onDone={(name) => {
            setVoice(false);
            if (name) setEdit((e) => (e ? { ...e, name } : e));
          }}
        />
        <Text style={[styles.label, { color: c.text }]}>Sportart</Text>
        <SportPicker sports={listSports()} value={edit?.sport ?? null} onChange={(s) => setEdit((e) => (e ? { ...e, sport: s } : e))} />
        <Text style={[styles.label, { color: c.text }]}>Sammlungen</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {listCollections().map((x) => {
            const on = edit?.cols.includes(x.id);
            return (
              <Chip key={x.id} fit plain label={x.name} active={on} onPress={() => setEdit((e) => (e ? { ...e, cols: on ? e.cols.filter((v) => v !== x.id) : [...e.cols, x.id] } : e))} />
            );
          })}
          <TextInput
            value={newCol}
            onChangeText={setNewCol}
            placeholder="+ Neue Sammlung"
            placeholderTextColor={c.muted}
            returnKeyType="done"
            inputAccessoryViewID={KEYBOARD_DONE_ID}
            onSubmitEditing={() => {
              const n = newCol.trim();
              if (!n) return;
              const nid = addCollection(n);
              setNewCol('');
              setEdit((e) => (e ? { ...e, cols: [...e.cols, nid] } : e));
            }}
            style={[styles.newCol, { backgroundColor: c.surface2, color: c.text }]}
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
          inputAccessoryViewID={KEYBOARD_DONE_ID}
          style={[styles.input, { backgroundColor: c.surface2, color: c.text, minHeight: 90, textAlignVertical: 'top' }]}
        />
        <Button style={{ marginTop: 16 }} icon={Check} title="Speichern" onPress={save} />
      </BottomSheet>
      <PhotoViewer photos={photos} index={photo} onClose={() => setPhoto(null)} />

      <View style={{ position: 'absolute', left: -2000, top: 0 }} pointerEvents="none">
        <ShareCard ref={shareRef} tour={tour} sportName={sport?.name ?? 'Tour'} mapImage={snap} peaks={peaks} profile={profile} grades={grades} speeds={speeds} />
      </View>
      <OptionSheet
        visible={menu}
        title={tour.name}
        value=""
        options={[
          { id: 'edit', label: 'Bearbeiten', icon: <Pencil size={22} color={c.text} /> },
          ...(IS_WEB || ride ? [] : [{ id: 'follow', label: 'Nachfahren', icon: <Navigation size={22} color={c.text} /> }]),
          ...(ride ? [] : [{ id: 'plan', label: 'Als Planung speichern', icon: <Signpost size={22} color={c.text} /> }]),
          { id: 'gpx', label: IS_WEB ? 'GPX speichern' : 'GPX teilen', icon: <Share2 size={22} color={c.text} /> },
          { id: 'image', label: 'Übersicht als Bild teilen', icon: <ImageIcon size={22} color={c.text} /> },
          { id: 'film', label: 'Als Film teilen', icon: <Film size={22} color={c.text} /> },
          matched
            ? { id: 'unmatch', label: 'Original-Spur verwenden', icon: <RouteIcon size={22} color={c.text} /> }
            : { id: 'match', label: matchBusy ? 'Wird an Wege angepasst …' : 'Spur an Wege anpassen', icon: <RouteIcon size={22} color={c.text} /> },
          { id: 'trim', label: 'Zuschneiden', icon: <Scissors size={22} color={c.text} /> },
          { id: 'delete', label: 'Löschen', icon: <Trash size={22} color={c.danger} /> },
        ]}
        onSelect={(id) => {
          // erst das Menü schließen lassen, dann die Aktion starten (sonst überlagern sich Fenster)
          setTimeout(() => {
            if (id === 'edit') setEdit({ name: tour.name, notes: tour.notes ?? '', rating: tour.rating, sport: tour.sport, cols: collectionsOfTour(tourId) });
            if (id === 'follow') onFollow();
            if (id === 'plan') {
              const pid = planFromTour(tourId);
              if (pid) router.push(`/plan/${pid}`);
            }
            if (id === 'gpx') shareTourGpx(tourId);
            if (id === 'image') onShareImage();
            if (id === 'film') router.push({ pathname: '/film', params: { id: String(tourId) } });
            if (id === 'match') onMatch();
            if (id === 'unmatch') {
              setMatchedPoints(tourId, null);
              setVersion((v) => v + 1);
            }
            if (id === 'trim') router.push({ pathname: '/zuschneiden', params: { id: String(tourId) } });
            if (id === 'delete') onDelete();
          }, 350);
        }}
        onClose={() => setMenu(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  runRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingHorizontal: 8, borderTopWidth: StyleSheet.hairlineWidth, borderRadius: 8 },
  badge: { fontSize: 12, fontWeight: '700', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, overflow: 'hidden' },
  topBar: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 76, alignItems: 'center', justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  photoPin: { width: 40, height: 40, borderRadius: 8, borderWidth: 2, borderColor: '#fff' },
  thumb: { width: 96, height: 96, borderRadius: 10 },
  newCol: { fontSize: 15, minWidth: 140, paddingHorizontal: 14, paddingVertical: 9, borderRadius: radius.pill },
  colChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill },
  markerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  body: { padding: 16, gap: 14 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  meta: { fontSize: 13, flexShrink: 1 },
  label: { fontSize: 15, fontWeight: '600', marginTop: 14, marginBottom: 6 },
  input: { borderRadius: radius.l, paddingHorizontal: 14, paddingVertical: 12, fontSize: 17 },
});
