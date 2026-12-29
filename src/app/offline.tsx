import { type CameraRef, GeoJSONSource, Layer, type MapRef, OfflineManager, type OfflinePack, UserLocation } from '@maplibre/maplibre-react-native';
import { Stack, useFocusEffect } from 'expo-router';
import { Download, Expand, HardDriveDownload, Trash } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Keyboard, type KeyboardEvent, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { MapCamera } from '@/components/MapCamera';
import { AppMap } from '@/components/AppMap';
import { LocateButton, MapRoundButton, PeakButton } from '@/components/MapTypeButton';
import { type PeakArea, peakArea, PeakLayer } from '@/components/PeakLayer';
import { Button, BUTTON_HEIGHT, Card, SectionTitle } from '@/components/ui';
import { type Box, boxOf } from '@/lib/mapFit';
import { placeAt } from '@/lib/places';
import { radius, useColors } from '@/theme/colors';
import { MAP_TYPES } from '@/theme/map';
import { useAppActive } from '@/lib/useAppActive';
import type { PeakVisit } from '@/lib/peaks';
import { usePeakSwitch } from '@/lib/peakSwitch';

type PackInfo = { id: string; name: string; percent: number; sizeMb: number; done: boolean; bounds: Box };

/** Platz um die Rahmen, rechts stehen die Kartenknöpfe */
const PADDING = { top: 30, bottom: 30, left: 30, right: 64 };

/** „24 × 18 km“ */
function sizeText([w, s, e, n]: Box) {
  const y = (n - s) * 110.574;
  const x = (e - w) * 111.32 * Math.cos((((s + n) / 2) * Math.PI) / 180);
  const t = (v: number) => v.toLocaleString('de-DE', { maximumFractionDigits: v < 10 ? 1 : 0 });
  return `${t(x)} × ${t(y)} km`;
}

/** Rahmen der Regionen auf der Karte */
const frames = (list: PackInfo[]): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: list.map(({ name, bounds: [w, s, e, n] }) => ({
    type: 'Feature',
    properties: { name },
    geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] },
  })),
});

const NONE: PeakVisit[] = [];
const MIN_ZOOM = 8;
const MAX_ZOOM = 15;
/** Offline gibt es nur „Standard“: Die Luftbilder darf man nicht speichern, bei „Topografisch“ ist es nicht geklärt */
const STYLE_URL = MAP_TYPES[0].style as string;
/** Größte Vergrößerung der Schrift, wie bei den Knöpfen. Sonst bliebe bei großer Systemschrift kaum Platz für die Karte */
const FONT = 1.2;
const GAP = 12;
const PAD_TOP = 8;
/** So viel schaut auf der ersten Seite unter dem Knopf hervor: Abstand und der Rand der gespeicherten Regionen */
const PEEK = 34;

export default function OfflineMaps() {
  const appActive = useAppActive();
  const c = useColors();
  const mapRef = useRef<MapRef>(null);
  const cameraRef = useRef<CameraRef>(null);
  const [packs, setPacks] = useState<PackInfo[]>([]);
  const [name, setName] = useState('');
  const peaks = usePeakSwitch('auswahl');
  const [area, setArea] = useState<PeakArea | null>(null);

  // Ort und Land je Region (Mitte), sobald bekannt
  const [places, setPlaces] = useState<Record<string, string>>({});
  // Angetippte Region, in der Liste und auf der Karte hervorgehoben
  const [selected, setSelected] = useState<string | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const scroll = useRef<ScrollView>(null);

  // Die Karte füllt den Platz, der neben Text, Feld und Knopf auf der ersten Seite übrig ist
  const [pageH, setPageH] = useState(0);
  const [introH, setIntroH] = useState(0);
  const mapH = pageH && introH ? Math.max(260, pageH - PAD_TOP - introH - 2 * BUTTON_HEIGHT - 3 * GAP - PEEK) : 0;

  // Tastatur: Die Seite rutscht hoch, bis Feld und Knopf darüber stehen. Die Karte bleibt gleich groß,
  // sonst würde sich der Ausschnitt zum Herunterladen ändern.
  const [keyboard, setKeyboard] = useState(0);
  const typing = useRef(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardWillShow', (e: KeyboardEvent) => setKeyboard(e.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardWillHide', () => setKeyboard(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  const buttonEnd = PAD_TOP + introH + mapH + 2 * BUTTON_HEIGHT + 3 * GAP;
  useEffect(() => {
    if (!keyboard && !typing.current) return;
    typing.current = keyboard > 0;
    // Erst wenn der Platz unter dem Inhalt da ist, lässt sich so weit rollen
    const t = setTimeout(() => scroll.current?.scrollTo({ y: keyboard ? Math.max(0, buttonEnd + GAP - (pageH - keyboard)) : 0, animated: true }), 30);
    return () => clearTimeout(t);
  }, [keyboard]); // eslint-disable-line react-hooks/exhaustive-deps

  // Neue Objekte nur, wenn sich die Regionen ändern, nicht bei jedem Stand des Downloads
  const sig = packs.map((p) => `${p.id}|${p.name}|${p.bounds.join()}`).join('\n');
  const all = useMemo(() => frames(packs), [sig]); // eslint-disable-line react-hooks/exhaustive-deps
  const marked = useMemo(() => frames(packs.filter((p) => p.id === selected)), [sig, selected]); // eslint-disable-line react-hooks/exhaustive-deps

  const asked = useRef(new Set<string>());
  useEffect(() => {
    for (const { id, bounds: [w, s, e, n] } of packs) {
      if (asked.current.has(id)) continue;
      asked.current.add(id);
      placeAt((s + n) / 2, (w + e) / 2).then((place) => place && setPlaces((x) => ({ ...x, [id]: place })));
    }
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Karte so weit, dass alle gespeicherten Regionen zu sehen sind */
  function showAll(duration = 700) {
    const box = boxOf(packs.flatMap(({ bounds: [w, s, e, n] }) => [[w, s], [e, n]]));
    if (box) cameraRef.current?.fitBounds(box, { padding: PADDING, duration });
  }
  // Beim Öffnen gleich alle zeigen
  const fitted = useRef(false);
  useEffect(() => {
    if (fitted.current || !mapReady || !packs.length) return;
    fitted.current = true;
    showAll(0);
  }, [mapReady, sig]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Eintrag angetippt: Karte oben zeigt die Region */
  function showPack(p: PackInfo) {
    setSelected(p.id);
    scroll.current?.scrollTo({ y: 0, animated: true });
    cameraRef.current?.fitBounds(p.bounds, { padding: PADDING, duration: 700 });
  }

  /** Rahmen angetippt: Eintrag hervorheben. Liegen mehrere übereinander, zählt der kleinste. */
  function onMapPress([lon, lat]: [number, number]) {
    const area = ([w, s, e, n]: Box) => (e - w) * (n - s);
    const hit = packs.filter(({ bounds: [w, s, e, n] }) => lon >= w && lon <= e && lat >= s && lat <= n).sort((a, b) => area(a.bounds) - area(b.bounds))[0];
    setSelected(hit?.id ?? null);
  }

  const reload = useCallback(async () => {
    const list: OfflinePack[] = await OfflineManager.getPacks();
    const infos = await Promise.all(
      list.map(async (p) => {
        const st = await p.status();
        return {
          id: p.id,
          name: String(p.metadata?.name ?? 'Region'),
          percent: Math.min(99, Math.floor(st.percentage)),
          sizeMb: st.completedResourceSize / 1024 / 1024,
          done: st.state === 'complete' || st.percentage >= 100,
          bounds: p.bounds as Box,
        };
      }),
    );
    setPacks(infos);
  }, []);

  useFocusEffect(
    useCallback(() => {
      OfflineManager.setTileCountLimit(200000);
      reload();
      const t = setInterval(reload, 3000);
      return () => clearInterval(t);
    }, [reload]),
  );

  async function download() {
    Keyboard.dismiss();
    const bounds = await mapRef.current?.getBounds();
    const zoom = (await mapRef.current?.getZoom()) ?? 0;
    if (!bounds) return;
    if (zoom < MIN_ZOOM) {
      Alert.alert('Ausschnitt zu groß', 'Bitte zoome weiter hinein, etwa auf die Größe eines Landkreises.');
      return;
    }
    const label = name.trim() || `Region ${new Date().toLocaleDateString('de-DE')}`;
    await OfflineManager.createPack(
      { mapStyle: STYLE_URL, bounds, minZoom: MIN_ZOOM, maxZoom: MAX_ZOOM, metadata: { name: label } },
      () => {},
      (_p, err) => Alert.alert('Download-Fehler', err.message),
    );
    setName('');
    reload();
  }

  function remove(p: PackInfo) {
    Alert.alert(`„${p.name}“ löschen?`, undefined, [
      { text: 'Abbrechen', style: 'cancel' },
      { text: 'Löschen', style: 'destructive', onPress: async () => { await OfflineManager.deletePack(p.id); reload(); } },
    ]);
  }

  return (
    <ScrollView
      ref={scroll}
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{ paddingHorizontal: 16, paddingTop: PAD_TOP, gap: GAP, paddingBottom: 40 + keyboard }}
      contentInsetAdjustmentBehavior="never"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      onLayout={(e) => setPageH(Math.round(e.nativeEvent.layout.height))}
    >
      <Stack.Screen options={{ headerShown: true, title: 'Offline-Karten' }} />
      <Text onLayout={(e) => setIntroH(Math.round(e.nativeEvent.layout.height))} maxFontSizeMultiplier={FONT} style={{ color: c.muted, fontSize: 13, lineHeight: 18 }}>
        Karte auf die Region schieben und herunterladen. Offline gibt es nur die Karte „Standard“.
      </Text>
      <View style={[styles.mapBox, { height: mapH, borderColor: c.line }]}>
        {appActive && mapH > 0 && (
        <AppMap
          ref={mapRef}
          style={StyleSheet.absoluteFill}
          mapStyle={STYLE_URL}
          cameraRef={cameraRef}
          controls={[
            <PeakButton key="gipfel" peaks={peaks} />,
            <MapRoundButton key="alles" icon={Expand} label="Alle gespeicherten Regionen zeigen" disabled={!packs.length} onPress={() => showAll()} />,
            <LocateButton key="ort" cameraRef={cameraRef} onShow={() => {}} />,
          ]}
          onDidFinishLoadingMap={() => setMapReady(true)}
          onPress={(e) => onMapPress(e.nativeEvent.lngLat as [number, number])}
          onRegionDidChange={(e) => {
            // Vorher auslesen: Am iPhone ist e.nativeEvent schon leer, wenn setArea rechnet
            const { bounds, zoom } = e.nativeEvent;
            setMapReady(true);
            setArea((prev) => peakArea(prev, bounds as PeakArea['bounds'], zoom));
          }}
        >
          <PeakLayer mode={peaks.mode} area={area} reached={NONE} />
          <MapCamera ref={cameraRef} initialViewState={{ center: [10.45, 51.16], zoom: 5 }} trackUserLocation="default" />
          <UserLocation />
          <GeoJSONSource id="regionen" data={all}>
            <Layer id="regionen-flaeche" type="fill" paint={{ 'fill-color': c.track, 'fill-opacity': 0.08 }} />
            <Layer id="regionen-rand" type="line" paint={{ 'line-color': c.track, 'line-width': 2 }} />
            <Layer id="regionen-name" type="symbol" layout={{ 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 13, 'text-max-width': 8 }} paint={{ 'text-color': '#1F4FA8', 'text-halo-color': '#ffffff', 'text-halo-width': 2 }} />
          </GeoJSONSource>
          <GeoJSONSource id="region-gewaehlt" data={marked}>
            <Layer id="region-gewaehlt-flaeche" type="fill" paint={{ 'fill-color': c.track, 'fill-opacity': 0.16 }} />
            <Layer id="region-gewaehlt-rand" type="line" paint={{ 'line-color': c.track, 'line-width': 5 }} />
          </GeoJSONSource>
        </AppMap>
        )}
      </View>
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder="Name der Region, z. B. Allgäu"
        placeholderTextColor={c.muted}
        accessibilityLabel="Name der Region"
        returnKeyType="done"
        maxFontSizeMultiplier={FONT}
        style={[styles.input, { backgroundColor: c.surface2, color: c.text }]}
      />
      <Button icon={Download} title="Diesen Ausschnitt herunterladen" onPress={download} />

      <Card style={{ gap: 4 }}>
        <SectionTitle icon={HardDriveDownload}>Gespeicherte Regionen</SectionTitle>
        <Text maxFontSizeMultiplier={FONT} style={{ fontSize: 13, lineHeight: 18, color: c.muted, paddingVertical: 4 }}>
          {packs.length ? 'Antippen zeigt die Region auf der Karte.' : 'Noch keine Regionen gespeichert.'}
        </Text>
        {packs.map((p, i) => {
          const on = selected === p.id;
          const size = p.done ? `${p.sizeMb.toLocaleString('de-DE', { maximumFractionDigits: 0 })} MB` : `lädt, ${p.percent} %`;
          return (
            <Pressable key={p.id} onPress={() => showPack(p)} accessibilityRole="button" accessibilityState={{ selected: on }} style={[styles.row, { borderTopColor: c.line }, i > 0 && !on && styles.line, on && { backgroundColor: c.accentSoft, borderRadius: radius.m }]}>
              {/* Volle Breite für den Text, lange Namen gehen in die nächste Zeile */}
              <View style={{ flex: 1, gap: 2 }}>
                <Text maxFontSizeMultiplier={FONT} style={{ fontSize: 17, fontWeight: '600', color: on ? c.accentText : c.text }}>{p.name}</Text>
                {!!places[p.id] && <Text maxFontSizeMultiplier={FONT} style={{ fontSize: 13, lineHeight: 18, color: c.text }}>{places[p.id]}</Text>}
                <Text maxFontSizeMultiplier={FONT} style={{ fontSize: 13, lineHeight: 18, color: c.muted }}>{sizeText(p.bounds)} · {size}</Text>
                {!p.done && (
                  <View style={[styles.bar, { backgroundColor: c.surface2 }]}>
                    <View style={{ width: `${p.percent}%`, height: '100%', backgroundColor: c.accent, borderRadius: 3 }} />
                  </View>
                )}
              </View>
              <Pressable hitSlop={12} onPress={() => remove(p)} accessibilityRole="button" accessibilityLabel={`${p.name} löschen`}>
                <Trash size={20} color={c.danger} />
              </Pressable>
            </Pressable>
          );
        })}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  mapBox: { borderRadius: radius.card, overflow: 'hidden', borderWidth: 1 },
  // Gleich hoch und rund wie der Knopf darunter
  input: { height: BUTTON_HEIGHT, borderRadius: BUTTON_HEIGHT / 2, paddingHorizontal: 16, paddingVertical: 0, fontSize: 15 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: -8, paddingHorizontal: 8, paddingVertical: 10 },
  line: { borderTopWidth: StyleSheet.hairlineWidth },
  bar: { marginTop: 4, height: 6, borderRadius: 3, overflow: 'hidden' },
});
