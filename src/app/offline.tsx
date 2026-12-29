import { type CameraRef, UserLocation } from '@maplibre/maplibre-react-native';
import { router, Stack } from 'expo-router';
import { Expand, HardDriveDownload, Plus, Trash } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppMap } from '@/components/AppMap';
import { MapCamera } from '@/components/MapCamera';
import { LocateButton, MapRoundButton, PeakButton } from '@/components/MapTypeButton';
import { type PeakArea, peakArea, PeakLayer } from '@/components/PeakLayer';
import { RegionLayer } from '@/components/RegionLayer';
import { Button, Card, SectionTitle } from '@/components/ui';
import { type Box, boxOf } from '@/lib/mapFit';
import { confirmDelete, OFFLINE_STYLE, type Region, regionFrames, regionWith, sizeText, useRegions } from '@/lib/offline';
import type { PeakVisit } from '@/lib/peaks';
import { usePeakSwitch } from '@/lib/peakSwitch';
import { placeAt } from '@/lib/places';
import { currentPosition, startCenter } from '@/lib/position';
import { useAppActive } from '@/lib/useAppActive';
import { radius, useColors } from '@/theme/colors';

/** Platz um die Rahmen, rechts stehen die Kartenknöpfe, unten der Maßstab */
const PADDING = { top: 24, bottom: 44, left: 30, right: 64 };
const NONE: PeakVisit[] = [];
/** Größte Vergrößerung der Schrift, wie bei den Knöpfen */
const FONT = 1.2;
/** Anteil der Karte an der Seite. Sie steht fest, nur die Liste darunter scrollt. */
const MAP_SHARE = 0.4;
/** So hoch, dass alle Knöpfe in eine Spalte passen */
const MAP_MIN = 250;

export default function OfflineMaps() {
  const appActive = useAppActive();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const cameraRef = useRef<CameraRef>(null);
  const { regions, ready, reload } = useRegions();
  const peaks = usePeakSwitch('auswahl');
  const [area, setArea] = useState<PeakArea | null>(null);
  const [pageH, setPageH] = useState(0);
  // Ausschnitt merken: Im Hintergrund wird die Karte entfernt und danach hier wieder geöffnet
  const view = useRef<{ center: [number, number]; zoom: number } | null>(null);

  // Ort und Land je Region (Mitte), sobald bekannt
  const [places, setPlaces] = useState<Record<string, string>>({});
  // Angetippte Region, in der Liste und auf der Karte hervorgehoben
  const [selected, setSelected] = useState<string | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const scroll = useRef<ScrollView>(null);
  const rowY = useRef<Record<string, number>>({});

  // Neue Objekte nur, wenn sich die Regionen ändern, nicht bei jedem Stand des Downloads
  const sig = regions.map((p) => `${p.id}|${p.name}|${p.bounds.join()}`).join('\n');
  const all = useMemo(() => regionFrames(regions), [sig]); // eslint-disable-line react-hooks/exhaustive-deps
  const marked = useMemo(() => regionFrames(regions.filter((p) => p.id === selected)), [sig, selected]); // eslint-disable-line react-hooks/exhaustive-deps

  const asked = useRef(new Set<string>());
  useEffect(() => {
    for (const { id, bounds: [w, s, e, n] } of regions) {
      if (asked.current.has(id)) continue;
      asked.current.add(id);
      placeAt((s + n) / 2, (w + e) / 2).then((place) => place && setPlaces((x) => ({ ...x, [id]: place })));
    }
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps

  const fit = (box: Box, duration: number) => cameraRef.current?.fitBounds(box, { padding: PADDING, duration });
  /** Karte so weit, dass alle gespeicherten Regionen zu sehen sind */
  function showAll(duration = 700) {
    const box = boxOf(regions.flatMap(({ bounds: [w, s, e, n] }) => [[w, s], [e, n]]));
    if (box) fit(box, duration);
  }

  // Beim Öffnen alle Regionen zeigen, ohne Regionen die eigene Gegend. Kommt später eine dazu, diese.
  const known = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!mapReady || !ready) return;
    const before = known.current;
    known.current = new Set(regions.map((r) => r.id));
    if (!before) {
      if (regions.length) showAll(0);
      else startCenter(currentPosition()).then((center) => cameraRef.current?.flyTo({ center, zoom: 9, duration: 0 }));
      return;
    }
    const added = regions.find((r) => !before.has(r.id));
    if (!added) return;
    // Erst wenn die Seite wieder ganz da ist
    const t = setTimeout(() => showRegion(added), 400);
    return () => clearTimeout(t);
  }, [mapReady, ready, sig]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Eintrag angetippt: Die Karte oben zeigt die Region, die Liste bleibt stehen */
  function showRegion(p: Region) {
    setSelected(p.id);
    fit(p.bounds, 700);
  }

  /** Rahmen angetippt: Eintrag hervorheben. Liegen mehrere übereinander, zählt der kleinste. */
  function onMapPress([lon, lat]: [number, number]) {
    const hit = regionWith([lon, lat, lon, lat], regions.map((r) => ({ ...r, done: true, other: false })));
    setSelected(hit?.id ?? null);
    if (hit) scroll.current?.scrollTo({ y: Math.max(0, (rowY.current[hit.id] ?? 0) - 12), animated: true });
  }

  function addRegion() {
    const v = view.current;
    router.push({ pathname: '/offline-neu', params: v ? { lon: String(v.center[0]), lat: String(v.center[1]), zoom: String(v.zoom) } : {} });
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingHorizontal: 16, paddingTop: 8, gap: 12 }} onLayout={(e) => setPageH(Math.round(e.nativeEvent.layout.height))}>
      <Stack.Screen options={{ headerShown: true, title: 'Offline-Karten' }} />
      <View style={[styles.mapBox, { height: Math.max(MAP_MIN, Math.round(pageH * MAP_SHARE)), borderColor: c.line }]}>
        {appActive && pageH > 0 && (
          <AppMap
            style={StyleSheet.absoluteFill}
            mapStyle={OFFLINE_STYLE}
            cameraRef={cameraRef}
            controls={[
              <PeakButton key="gipfel" peaks={peaks} />,
              <MapRoundButton key="alles" icon={Expand} label="Alle gespeicherten Regionen zeigen" disabled={!regions.length} onPress={() => showAll()} />,
              <LocateButton key="ort" cameraRef={cameraRef} onShow={() => {}} />,
            ]}
            onDidFinishLoadingMap={() => setMapReady(true)}
            onPress={(e) => onMapPress(e.nativeEvent.lngLat as [number, number])}
            onRegionDidChange={(e) => {
              // Vorher auslesen: Am iPhone ist e.nativeEvent schon leer, wenn setArea rechnet
              const { bounds, zoom, center } = e.nativeEvent;
              view.current = { center: center as [number, number], zoom };
              setMapReady(true);
              setArea((prev) => peakArea(prev, bounds as PeakArea['bounds'], zoom));
            }}
          >
            <PeakLayer mode={peaks.mode} area={area} reached={NONE} />
            {/* Dem Standort nicht folgen: Sonst zieht jede neue Standortmeldung die Karte von den Regionen weg */}
            <MapCamera ref={cameraRef} initialViewState={view.current ?? { center: [10.45, 51.16], zoom: 5 }} />
            <UserLocation />
            <RegionLayer all={all} marked={marked} />
          </AppMap>
        )}
      </View>

      <Card style={styles.list}>
        <View style={{ paddingHorizontal: 8 }}>
          <SectionTitle icon={HardDriveDownload}>Gespeicherte Regionen</SectionTitle>
        </View>
        <ScrollView ref={scroll} style={styles.scroll} contentContainerStyle={{ paddingBottom: 8 }}>
          {ready && !regions.length && (
            <Text maxFontSizeMultiplier={FONT} style={{ fontSize: 13, lineHeight: 18, color: c.muted, paddingHorizontal: 8, paddingBottom: 8 }}>
              Noch keine Regionen gespeichert. Offline gibt es nur die Karte „Standard“.
            </Text>
          )}
          {regions.map((p, i) => {
            const on = selected === p.id;
            const size = p.done ? `${p.sizeMb.toLocaleString('de-DE', { maximumFractionDigits: 0 })} MB` : `lädt, ${p.percent} %`;
            const line = i > 0 && !on && regions[i - 1].id !== selected;
            return (
              <Pressable
                key={p.id}
                onLayout={(e) => { rowY.current[p.id] = e.nativeEvent.layout.y; }}
                onPress={() => showRegion(p)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={[styles.row, { borderTopColor: line ? c.line : 'transparent' }, on && { backgroundColor: c.accentSoft, borderRadius: radius.m }]}
              >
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
                <Pressable hitSlop={12} onPress={() => confirmDelete(p, regions, reload)} accessibilityRole="button" accessibilityLabel={`${p.name} löschen`}>
                  <Trash size={20} color={c.danger} />
                </Pressable>
              </Pressable>
            );
          })}
        </ScrollView>
      </Card>
      {/* Schiebt den Knopf bei kurzer Liste nach unten */}
      <View style={{ flexGrow: 1, marginTop: -12 }} />
      <Button icon={Plus} title="Neue Region" onPress={addRegion} style={{ marginBottom: Math.max(16, insets.bottom) }} />
    </View>
  );
}

const styles = StyleSheet.create({
  mapBox: { borderRadius: radius.card, overflow: 'hidden', borderWidth: 1 },
  list: { flexShrink: 1, gap: 8, paddingHorizontal: 8, paddingBottom: 0 },
  scroll: { flexGrow: 0, flexShrink: 1, borderBottomLeftRadius: 8, borderBottomRightRadius: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 8, paddingVertical: 10, borderTopWidth: 1 },
  bar: { marginTop: 4, height: 6, borderRadius: 3, overflow: 'hidden' },
});
