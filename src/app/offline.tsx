import { type CameraRef, type MapRef, OfflineManager, type OfflinePack, UserLocation } from '@maplibre/maplibre-react-native';
import { Stack, useFocusEffect } from 'expo-router';
import { Download, HardDriveDownload, Trash } from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { MapCamera } from '@/components/MapCamera';
import { AppMap } from '@/components/AppMap';
import { LocateButton, PeakButton } from '@/components/MapTypeButton';
import { type PeakArea, peakArea, PeakLayer } from '@/components/PeakLayer';
import { Button, Card, SectionTitle } from '@/components/ui';
import { radius, useColors } from '@/theme/colors';
import { MAP_TYPES, useMapType } from '@/theme/map';
import { useAppActive } from '@/lib/useAppActive';
import type { PeakVisit } from '@/lib/peaks';
import { usePeakSwitch } from '@/lib/peakSwitch';

type PackInfo = { id: string; name: string; percent: number; sizeMb: number; state: string; style: string };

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
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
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
          onRegionDidChange={(e) => {
            // Vorher auslesen: Am iPhone ist e.nativeEvent schon leer, wenn setArea rechnet
            const { bounds, zoom } = e.nativeEvent;
            setArea((prev) => peakArea(prev, bounds as PeakArea['bounds'], zoom));
          }}
        >
          <PeakLayer mode={peaks.mode} area={area} reached={NONE} />
          <MapCamera ref={cameraRef} initialViewState={{ center: [10.45, 51.16], zoom: 5 }} trackUserLocation="default" />
          <UserLocation />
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
        {packs.map((p) => (
          <View key={p.id} style={[styles.row, { borderBottomColor: c.line }]}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={{ fontSize: 17, fontWeight: '600', color: c.text }}>{p.name}</Text>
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
          </View>
        ))}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  mapBox: { height: 320, borderRadius: radius.card, overflow: 'hidden', borderWidth: 1 },
  input: { borderRadius: radius.m, paddingHorizontal: 14, paddingVertical: 12, fontSize: 17 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  bar: { height: 6, borderRadius: 3, overflow: 'hidden' },
});
