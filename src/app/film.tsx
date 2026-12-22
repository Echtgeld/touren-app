import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import * as Sharing from 'expo-sharing';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Check, Clapperboard, Download, Images, Layers, Play, Share2 } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet, SheetButton, SheetFooter } from '@/components/BottomSheet';
import { OptionSheet } from '@/components/OptionSheet';
import { Button, Segmented } from '@/components/ui';
import { type FilmEvent, filmSeconds } from '@/film/engine';
import { buildFilm, FILM_LENGTHS, MAX_PHOTOS } from '@/film/filmData';
import { FilmView } from '@/film/FilmView';
import { useFilmPhotos } from '@/film/photos';
import type { FilmViewRef } from '@/film/types';
import { getPoints, getRecordingState, getSetting, getSport, getTour, listTourPeaks, setSetting, speedKindOf } from '@/lib/db';
import { buildProfile } from '@/lib/geo';
import { IS_WEB, usePcLayout } from '@/lib/platform';
import { useAppActive } from '@/lib/useAppActive';
import { POINT, radius, shadow, useColors } from '@/theme/colors';
import { MAP_TYPES, type MapTypeId, useMapType } from '@/theme/map';

const FORMATS = ['Hochformat', 'Querformat'] as const;
const LENGTHS = FILM_LENGTHS.map((s) => `${s} s`);
const AWAKE = 'film';
/** Das Feld unter dem Film bleibt in jedem Zustand gleich hoch */
const PANEL_HEIGHT = 250;

type Phase = { is: 'laden' } | { is: 'vorschau' } | { is: 'erstellen'; part: number } | { is: 'fertig'; uri: string; bytes: number };

/** Tour als kurzer Film zum Teilen: Die Route läuft auf der Karte ab, mit Höhenprofil, Gipfeln und Fotos. */
export default function FilmScreen() {
  const c = useColors();
  const pc = usePcLayout();
  const insets = useSafeAreaInsets();
  const appActive = useAppActive();
  const tourId = Number(useLocalSearchParams<{ id: string }>().id);
  const tour = useMemo(() => getTour(tourId), [tourId]);
  const profile = useMemo(() => buildProfile(getPoints(tourId), speedKindOf(tour?.sport)), [tourId, tour]);
  const peaks = useMemo(() => listTourPeaks(tourId), [tourId]);
  const { mapType, setMapType } = useMapType('film');
  const { photos, status: photoStatus, add: addPhotos } = useFilmPhotos(tour?.started_at ?? null, tour?.ended_at ?? null);

  const [format, setFormat] = useState<(typeof FORMATS)[number]>(getSetting('filmFormat') === 'Querformat' ? 'Querformat' : 'Hochformat');
  const [length, setLength] = useState(LENGTHS.includes(getSetting('filmLaenge') ?? '') ? getSetting('filmLaenge')! : LENGTHS[1]);
  const [picked, setPicked] = useState<string[]>([]);
  const [sheet, setSheet] = useState<'karte' | 'fotos' | null>(null);
  const [phase, setPhase] = useState<Phase>({ is: 'laden' });
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState(0);
  const film = useRef<FilmViewRef>(null);
  const busy = phase.is === 'erstellen';

  // Neue Fotos gleich aufnehmen. Sind es zu viele, gleichmäßig über die Tour verteilt
  const known = useRef(new Set<string>());
  useEffect(() => {
    const fresh = photos.filter((p) => !known.current.has(p.id));
    fresh.forEach((p) => known.current.add(p.id));
    if (!fresh.length) return;
    setPicked((old) => {
      const room = MAX_PHOTOS - old.length;
      const take = fresh.length <= room ? fresh : Array.from({ length: room }, (_, i) => fresh[Math.floor(((i + 0.5) * fresh.length) / room)]);
      return [...old, ...take.map((p) => p.id)];
    });
  }, [photos]);

  const enough = !!tour && profile.length > 1 && profile[profile.length - 1].d > 50;
  const wide = format === 'Querformat';
  const data = useMemo(() => {
    if (!tour || !enough) return null;
    return buildFilm({
      tour, sport: getSport(tour.sport)?.name ?? 'Tour', profile, peaks, mapType: mapType.id, wide, seconds: parseInt(length, 10),
      photos: photos.filter((p) => picked.includes(p.id)),
      colors: { track: '#2F6FDE', elevation: '#88AD3C', start: POINT.start, end: POINT.end },
    });
  }, [tour, enough, profile, peaks, mapType.id, wide, length, photos, picked]);

  // Im Hintergrund keine Karte offen halten, außer der Film wird gerade erstellt (siehe useAppActive)
  const show = enough && (appActive || busy);

  // Jede Änderung setzt die Vorschau neu auf, solange die Fotoauswahl offen ist erst danach
  const waiting = sheet === 'fotos';
  useEffect(() => {
    if (!ready || !data || !show || waiting) return;
    setPhase({ is: 'laden' });
    setPlaying(false);
    film.current?.start(data);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, data, show, waiting]);

  useEffect(() => () => { deactivateKeepAwake(AWAKE).catch(() => {}); }, []);

  function onEvent(e: FilmEvent) {
    if (e.type === 'bereit') setPhase((p) => (p.is === 'laden' ? { is: 'vorschau' } : p));
    if (e.type === 'laeuft') setPlaying(e.on);
    if (e.type === 'fortschritt') setPhase((p) => (p.is === 'erstellen' ? { is: 'erstellen', part: e.part } : p));
    if (e.type === 'fertig') {
      if (e.codec !== 'avc') Alert.alert('Film eingeschränkt nutzbar', 'Dieser Browser kann nur das Format VP9 erstellen. WhatsApp und iPhone spielen es oft nicht ab. Nimm dafür Chrome oder Edge.');
      else if (e.missing > 0) Alert.alert('Karte unvollständig', 'Einige Kartenteile konnten nicht geladen werden. Fehlen sie im Film, erstelle ihn noch einmal.');
    }
    if (e.type === 'abgebrochen' || e.type === 'fehler') {
      deactivateKeepAwake(AWAKE).catch(() => {});
      setPhase({ is: 'vorschau' });
    }
    if (e.type === 'fehler') Alert.alert('Film nicht möglich', e.text);
  }

  function create() {
    // Karte und Video brauchen viel Speicher, das soll keine Aufzeichnung gefährden
    if (getRecordingState()) return Alert.alert('Aufzeichnung läuft', 'Beende zuerst die Aufzeichnung, danach kannst du den Film erstellen.');
    activateKeepAwakeAsync(AWAKE).catch(() => {});
    setPhase({ is: 'erstellen', part: 0 });
    film.current?.render();
  }

  async function share(uri: string) {
    try {
      await Sharing.shareAsync(uri, { mimeType: 'video/mp4', UTI: 'public.mpeg-4', dialogTitle: 'Film teilen' });
    } catch (e) {
      Alert.alert('Teilen nicht möglich', String(e));
    }
  }

  if (!tour || !enough) return null;
    return buildFilm({
      tour, sport: getSport(tour.sport)?.name ?? 'Tour', profile, peaks, mapType: mapType.id, wide, seconds: parseInt(length, 10),
      photos: photos.filter((p) => picked.includes(p.id)),
      colors: { track: '#2F6FDE', elevation: '#88AD3C', start: POINT.start, end: POINT.end },
    });
  }, [tour, enough, profile, peaks, mapType.id, wide, length, photos, picked]);

  // Im Hintergrund keine Karte offen halten, außer der Film wird gerade erstellt (siehe useAppActive)
  const show = enough && (appActive || busy);

  // Jede Änderung setzt die Vorschau neu auf, solange die Fotoauswahl offen ist erst danach
  const waiting = sheet === 'fotos';
  useEffect(() => {
    if (!ready || !data || !show || waiting) return;
    setPhase({ is: 'laden' });
    setPlaying(false);
    film.current?.start(data);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, data, show, waiting]);

  useEffect(() => () => { deactivateKeepAwake(AWAKE).catch(() => {}); }, []);

  function onEvent(e: FilmEvent) {
    if (e.type === 'bereit') setPhase((p) => (p.is === 'laden' ? { is: 'vorschau' } : p));
    if (e.type === 'laeuft') setPlaying(e.on);
    if (e.type === 'fortschritt') setPhase((p) => (p.is === 'erstellen' ? { is: 'erstellen', part: e.part } : p));
    if (e.type === 'fertig') {
      if (e.codec !== 'avc') Alert.alert('Film eingeschränkt nutzbar', 'Dieser Browser kann nur das Format VP9 erstellen. WhatsApp und iPhone spielen es oft nicht ab. Nimm dafür Chrome oder Edge.');
      else if (e.missing > 0) Alert.alert('Karte unvollständig', 'Einige Kartenteile konnten nicht geladen werden. Fehlen sie im Film, erstelle ihn noch einmal.');
    }
    if (e.type === 'abgebrochen' || e.type === 'fehler') {
      deactivateKeepAwake(AWAKE).catch(() => {});
      setPhase({ is: 'vorschau' });
    }
    if (e.type === 'fehler') Alert.alert('Film nicht möglich', e.text);
  }

  function create() {
    // Karte und Video brauchen viel Speicher, das soll keine Aufzeichnung gefährden
    if (getRecordingState()) return Alert.alert('Aufzeichnung läuft', 'Beende zuerst die Aufzeichnung, danach kannst du den Film erstellen.');
    activateKeepAwakeAsync(AWAKE).catch(() => {});
    setPhase({ is: 'erstellen', part: 0 });
    film.current?.render();
  }

  async function share(uri: string) {
    try {
      await Sharing.shareAsync(uri, { mimeType: 'video/mp4', UTI: 'public.mpeg-4', dialogTitle: 'Film teilen' });
    } catch (e) {
      Alert.alert('Teilen nicht möglich', String(e));
    }
  }

  function leave() {
    if (!busy) return router.back();
    Alert.alert('Film abbrechen?', 'Der Film ist noch nicht fertig.', [
      { text: 'Weiter erstellen', style: 'cancel' },
      { text: 'Abbrechen', style: 'destructive', onPress: () => { film.current?.cancel(); router.back(); } },
    ]);
  }

  if (!tour || !enough) {
    return (
      <View style={[styles.center, { backgroundColor: c.bg }]}>
        <Stack.Screen options={{ headerShown: true, title: 'Als Film teilen' }} />
        <Text style={{ color: c.text, textAlign: 'center' }}>{tour ? 'Diese Tour ist zu kurz für einen Film.' : 'Tour nicht gefunden.'}</Text>
      </View>
    );
  }

  const count = data?.photos.length ?? 0;
  const total = Math.round(filmSeconds(parseInt(length, 10), count));
  const fileName = `Summit ${tour.name.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60)}.mp4`;

  const tile = (icon: typeof Layers, label: string, value: string, onPress: () => void) => {
    const Icon = icon;
    return (
      <Pressable accessibilityRole="button" onPress={onPress} style={[styles.tile, { backgroundColor: c.surface2 }]}>
        <Icon size={20} color={c.text} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 12, color: c.muted }} numberOfLines={1} allowFontScaling={false}>{label}</Text>
          <Text style={{ fontSize: 15, fontWeight: '600', color: c.text }} numberOfLines={1} allowFontScaling={false}>{value}</Text>
        </View>
      </Pressable>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, flexDirection: pc ? 'row' : 'column' }}>
      <Stack.Screen options={{ headerShown: true, title: 'Als Film teilen', gestureEnabled: !busy, headerBackVisible: !busy, headerLeft: busy ? () => null : undefined }} />

      <View style={styles.stage}>
        <View style={[styles.screen, { aspectRatio: wide ? 16 / 9 : 9 / 16, backgroundColor: c.surface2 }, wide && !pc ? { width: '100%' } : { height: '100%', maxWidth: '100%' }]}>
          {show && (
            <FilmView
              ref={film}
              photos={photos}
              fileName={fileName}
              onReady={() => setReady((v) => v + 1)}
              onEvent={onEvent}
              onFile={(uri, bytes) => {
                deactivateKeepAwake(AWAKE).catch(() => {});
                setPhase({ is: 'fertig', uri, bytes });
              }}
            />
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={playing ? 'Vorschau anhalten' : 'Vorschau abspielen'}
            disabled={busy || phase.is === 'laden'}
            onPress={() => film.current?.toggle()}
            style={[StyleSheet.absoluteFill, styles.center]}
          >
            {phase.is === 'laden' ? (
              <ActivityIndicator color={c.text} size="large" />
            ) : !playing && !busy ? (
              <View style={styles.play}>
                <Play size={30} color="#fff" fill="#fff" />
              </View>
            ) : null}
          </Pressable>
        </View>
      </View>

      <View style={[styles.panel, pc ? styles.side : { height: PANEL_HEIGHT + insets.bottom, paddingBottom: insets.bottom + 12 }, { backgroundColor: c.surface }, shadow]}>
        {phase.is === 'erstellen' ? (
          <View style={styles.body}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
              <Text style={{ flex: 1, fontSize: 17, fontWeight: '700', color: c.text }}>Film wird erstellt …</Text>
              <Text style={{ fontSize: 17, fontWeight: '700', color: c.text, fontVariant: ['tabular-nums'] }}>{Math.round(phase.part * 100)} %</Text>
            </View>
            <View style={[styles.bar, { backgroundColor: c.surface2 }]}>
              <View style={{ width: `${phase.part * 100}%`, height: '100%', borderRadius: 4, backgroundColor: c.accent }} />
            </View>
            <Text style={{ fontSize: 14, lineHeight: 20, color: c.muted }}>
              {IS_WEB ? 'Lass dieses Fenster so lange offen und im Vordergrund.' : 'Lass Summit so lange offen, der Bildschirm bleibt an.'}
            </Text>
            <View style={{ flex: 1 }} />
            <Button variant="secondary" title="Abbrechen" onPress={() => film.current?.cancel()} />
          </View>
        ) : phase.is === 'fertig' ? (
          <View style={styles.body}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: c.text }}>Dein Film ist fertig</Text>
            <Text style={{ fontSize: 14, lineHeight: 20, color: c.muted }}>
              {total} Sekunden · {Math.max(1, Math.round(phase.bytes / 1e6))} MB · ohne Ton
            </Text>
            <View style={{ flex: 1 }} />
            <Button icon={IS_WEB ? Download : Share2} title={IS_WEB ? 'Film speichern' : 'Film teilen'} onPress={() => share(phase.uri)} />
            <Button variant="secondary" title="Film ändern" onPress={() => setPhase({ is: 'vorschau' })} />
          </View>
        ) : (
          <View style={styles.body}>
            <Segmented options={FORMATS} value={format} onChange={(v) => { setFormat(v); setSetting('filmFormat', v); }} />
            <Segmented options={LENGTHS} value={length} onChange={(v) => { setLength(v); setSetting('filmLaenge', v); }} />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {tile(Layers, 'Karte', mapType.label, () => setSheet('karte'))}
              {tile(Images, 'Fotos', photos.length ? `${count} von ${photos.length}` : 'Keine', () => setSheet('fotos'))}
            </View>
            <View style={{ flex: 1 }} />
            <Button icon={Clapperboard} title={`Film erstellen (${total} s)`} onPress={create} style={phase.is === 'laden' && { opacity: 0.5 }} />
          </View>
        )}
      </View>

      <OptionSheet visible={sheet === 'karte'} title="Kartentyp" value={mapType.id} options={MAP_TYPES} onSelect={(id) => setMapType(id as MapTypeId)} onClose={() => setSheet(null)} />
      <BottomSheet
        visible={sheet === 'fotos'}
        title="Fotos im Film"
        onClose={() => setSheet(null)}
        footer={
          <SheetFooter>
            {(IS_WEB || photoStatus !== 'done') && <SheetButton title={IS_WEB ? 'Fotos hinzufügen' : photoStatus === 'loading' ? 'Suche …' : 'Fotos suchen'} onPress={addPhotos} />}
            <SheetButton primary title="Fertig" onPress={() => setSheet(null)} />
          </SheetFooter>
        }
      >
        <Text style={{ fontSize: 14, lineHeight: 20, color: c.muted, marginBottom: 12 }}>
          {photoStatus === 'denied'
            ? 'Kein Zugriff auf Fotos. Du kannst ihn in den iPhone-Einstellungen unter Summit → Fotos erlauben.'
            : IS_WEB
              ? `Jedes Foto erscheint an der Stelle der Tour, an der es aufgenommen wurde. Fehlt die Aufnahmezeit oder passt sie nicht zur Tour, kommt es am Ziel. Höchstens ${MAX_PHOTOS} Fotos.`
              : photos.length || photoStatus !== 'done'
                ? `Jedes Foto erscheint an der Stelle der Tour, an der du es gemacht hast. Höchstens ${MAX_PHOTOS} Fotos.`
                : 'In dieser Zeit hast du keine Fotos gemacht.'}
        </Text>
        <View style={styles.grid}>
          {photos.map((p) => {
            const on = picked.includes(p.id);
            return (
              <Pressable
                key={p.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                onPress={() => {
                  if (on) setPicked(picked.filter((x) => x !== p.id));
                  else if (picked.length >= MAX_PHOTOS) Alert.alert(`Höchstens ${MAX_PHOTOS} Fotos`, 'Nimm zuerst ein anderes Foto heraus.');
                  else setPicked([...picked, p.id]);
                }}
              >
                <Image source={{ uri: p.uri }} style={[styles.thumb, { opacity: on ? 1 : 0.4 }]} />
                {on && (
                  <View style={[styles.tick, { backgroundColor: c.accent }]}>
                    <Check size={14} color={c.onAccent} strokeWidth={3} />
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  stage: { flex: 1, padding: 12, alignItems: 'center', justifyContent: 'center' },
  screen: { borderRadius: radius.card, overflow: 'hidden' },
  play: { width: 64, height: 64, borderRadius: 32, paddingLeft: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.55)' },
  panel: { borderTopLeftRadius: radius.l, borderTopRightRadius: radius.l, padding: 14 },
  side: { width: 360, height: 276, alignSelf: 'center', marginRight: 24, borderRadius: radius.l, padding: 18 },
  body: { flex: 1, gap: 10 },
  bar: { height: 8, borderRadius: 4, overflow: 'hidden' },
  tile: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, paddingHorizontal: 12, borderRadius: radius.m },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  thumb: { width: 96, height: 96, borderRadius: 10 },
  tick: { position: 'absolute', right: 6, bottom: 6, width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
});
