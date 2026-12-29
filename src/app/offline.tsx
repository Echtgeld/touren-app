import { type CameraRef, GeoJSONSource, Layer, type MapRef, OfflineManager, type OfflinePack, UserLocation } from '@maplibre/maplibre-react-native';
import { Stack, useFocusEffect } from 'expo-router';
import { Download, HardDriveDownload, Trash } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { MapCamera } from '@/components/MapCamera';
import { AppMap } from '@/components/AppMap';
import { LocateButton, PeakButton } from '@/components/MapTypeButton';
import { type PeakArea, peakArea, PeakLayer } from '@/components/PeakLayer';
import { RegionThumb } from '@/components/RegionThumb';
import { Button, Card, SectionTitle } from '@/components/ui';
import { type Box, boxOf } from '@/lib/mapFit';
import { placeAt } from '@/lib/places';
import { radius, useColors } from '@/theme/colors';
import { MAP_TYPES, useMapType } from '@/theme/map';
import { useAppActive } from '@/lib/useAppActive';
import type { PeakVisit } from '@/lib/peaks';
import { usePeakSwitch } from '@/lib/peakSwitch';

type PackInfo = { id: string; name: string; percent: number; sizeMb: number; state: string; style: string; bounds: Box };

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

export default function OfflineMaps() {
  const appActive = useAppActive();
  const c = useColors();
  const { mapType } = useMapType();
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

  // Beim Öffnen alle gespeicherten Regionen zeigen
  const fitted = useRef(false);
  useEffect(() => {
    if (fitted.current || !mapReady || !packs.length) return;
    fitted.current = true;
    const box = boxOf(packs.flatMap(({ bounds: [w, s, e, n] }) => [[w, s], [e, n]]));
    if (box) cameraRef.current?.fitBounds(box, { padding: PADDING, duration: 0 });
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

  // Offline speichern geht nur mit den Vektorkarten (nicht Topografisch/Satellit)
  const styleUrl = typeof mapType.style === 'string' ? mapType.style : (MAP_TYPES[0].style as string);
  const styleLabel = typeof mapType.style === 'string' ? mapType.label : MAP_TYPES[0].label;

  const reload = useCallback(async () => {
    const list: OfflinePack[] = await OfflineManager.getPacks();
    const infos = await Promise.all(
      list.map(async (p) => {
        const st = await p.status();
        return {
          id: p.id,
          name: String(p.metadata?.name ?? 'Region'),
          style: String(p.metadata?.style ?? ''),
          percent: Math.round(st.percentage),
          sizeMb: st.completedResourceSize / 1024 / 1024,
          state: st.state,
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
    const bounds = await mapRef.current?.getBounds();
    const zoom = (await mapRef.current?.getZoom()) ?? 0;
    if (!bounds) return;
    if (zoom < 8) {
      Alert.alert('Ausschnitt zu groß', 'Bitte zoome weiter hinein, etwa auf die Größe eines Landkreises.');
      return;
    }
    const label = name.trim() || `Region ${new Date().toLocaleDateString('de-DE')}`;
    await OfflineManager.createPack(
      { mapStyle: styleUrl, bounds, minZoom: MIN_ZOOM, maxZoom: MAX_ZOOM, metadata: { name: label, style: styleLabel } },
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
    <ScrollView ref={scroll} style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
      <Stack.Screen options={{ headerShown: true, title: 'Offline-Karten' }} />
      <Text style={{ color: c.muted, fontSize: 15, lineHeight: 21 }}>
        Schieb die Karte auf die Region, die du ohne Internet brauchst, und lade sie herunter. Gespeichert wird die Karte
        „{styleLabel}“ in allen Zoomstufen bis Wegdetails. Topografisch und Satellit lassen sich nicht offline speichern.
      </Text>
      <View style={[styles.mapBox, { borderColor: c.line }]}>
        {appActive && (
        <AppMap
          ref={mapRef}
          style={StyleSheet.absoluteFill}
          mapStyle={styleUrl}
          cameraRef={cameraRef}
          controls={[<PeakButton key="gipfel" peaks={peaks} />, <LocateButton key="ort" cameraRef={cameraRef} onShow={() => {}} />]}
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
        style={[styles.input, { backgroundColor: c.surface2, color: c.text }]}
      />
      <Button icon={Download} title="Diesen Ausschnitt herunterladen" onPress={download} />

      <Card style={{ gap: 4 }}>
        <SectionTitle icon={HardDriveDownload}>Gespeicherte Regionen</SectionTitle>
        {packs.length === 0 && <Text style={{ fontSize: 15, color: c.muted, paddingVertical: 8 }}>Noch keine Regionen gespeichert.</Text>}
        {packs.length > 0 && <Text style={{ fontSize: 13, lineHeight: 18, color: c.muted, paddingVertical: 4 }}>Antippen zeigt die Region oben auf der Karte.</Text>}
        {packs.map((p) => (
          <Pressable key={p.id} onPress={() => showPack(p)} accessibilityRole="button" accessibilityState={{ selected: selected === p.id }} style={[styles.row, { borderBottomColor: c.line }, selected === p.id && { backgroundColor: c.accentSoft, borderRadius: radius.m }]}>
            <RegionThumb bounds={p.bounds} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={{ fontSize: 17, fontWeight: '600', color: selected === p.id ? c.accentText : c.text }} numberOfLines={2}>{p.name}</Text>
              <Text style={{ fontSize: 13, color: c.text }} numberOfLines={1}>{[places[p.id], sizeText(p.bounds)].filter(Boolean).join(' · ')}</Text>
              <Text style={{ fontSize: 13, color: c.muted }}>
                {p.style ? `${p.style} · ` : ''}{p.sizeMb.toLocaleString('de-DE', { maximumFractionDigits: 0 })} MB ·{' '}
                {p.state === 'complete' || p.percent >= 100 ? 'fertig' : `${p.percent} %`}
              </Text>
              {p.percent < 100 && (
                <View style={[styles.bar, { backgroundColor: c.surface2 }]}>
                  <View style={{ width: `${p.percent}%`, height: '100%', backgroundColor: c.accent, borderRadius: 3 }} />
                </View>
              )}
            </View>
            <Pressable hitSlop={8} onPress={() => remove(p)}>
              <Trash size={20} color={c.danger} />
            </Pressable>
          </Pressable>
        ))}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  mapBox: { height: 320, borderRadius: radius.card, overflow: 'hidden', borderWidth: 1 },
  input: { borderRadius: radius.l, paddingHorizontal: 14, paddingVertical: 12, fontSize: 17 },
  // Bis fast an den Rand der Karte, damit die Hervorhebung nicht am Bild klebt
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: -8, paddingHorizontal: 8, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  bar: { height: 6, borderRadius: 3, overflow: 'hidden' },
});
