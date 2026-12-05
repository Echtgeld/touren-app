import { Camera, GeoJSONSource, Layer, Map, type MapRef } from '@maplibre/maplibre-react-native';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ArrowDownUp, ChevronDown, CloudUpload, List, Map as MapIcon, Search } from 'lucide-react-native';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/EmptyState';
import { MapTypeButton } from '@/components/MapTypeButton';
import { OptionSheet } from '@/components/OptionSheet';
import { RouteThumb } from '@/components/RouteThumb';
import { Segmented } from '@/components/ui';
import { backfillLines, getLastSport, listSports, listTours, type Sport, type Tour } from '@/lib/db';
import { duration, km, meters } from '@/lib/format';
import { importGpxFiles, importSharedFolder, sharedFolderGpx } from '@/lib/importExport';
import { fillMissingPlaces } from '@/lib/places';
import { iconFor } from '@/lib/sports';
import { radius, shadow, useColors } from '@/theme/colors';
import { useMapType } from '@/theme/map';

const SORTS = [
  { id: 'neu', label: 'Datum (neueste zuerst)' },
  { id: 'alt', label: 'Datum (älteste zuerst)' },
  { id: 'distanz', label: 'Distanz' },
  { id: 'dauer', label: 'Bewegungszeit' },
  { id: 'aufstieg', label: 'Aufstieg' },
];

const MAP_MODES = ['Touren', 'Heatmap'] as const;

const dateTime = (ms: number) =>
  new Date(ms).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' }) +
  ' um ' +
  new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

export default function ToursOverview() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ ansicht?: string }>();
  const { mapStyle } = useMapType();
  const mapRef = useRef<MapRef>(null);
  const [tours, setTours] = useState<Tour[]>([]);
  const [sports, setSports] = useState<Sport[]>([]);
  const [query, setQuery] = useState('');
  const [sportFilter, setSportFilter] = useState('alle');
  const [sort, setSort] = useState('neu');
  const [sheet, setSheet] = useState<'sport' | 'sort' | null>(null);
  const [view, setView] = useState<'liste' | 'karte'>(params.ansicht === 'heatmap' ? 'karte' : 'liste');
  const [mapMode, setMapMode] = useState<(typeof MAP_MODES)[number]>(params.ansicht === 'heatmap' ? 'Heatmap' : 'Touren');
  const [importing, setImporting] = useState<{ done: number; total: number } | null>(null);

  const reload = useCallback(() => {
    setTours(listTours());
    setSports(listSports());
  }, []);

  useFocusEffect(
    useCallback(() => {
      backfillLines();
      reload();
      fillMissingPlaces(reload);
    }, [reload]),
  );

  const sportById = useMemo(() => {
    const m: Record<string, Sport> = {};
    for (const s of sports) m[s.id] = s;
    return m;
  }, [sports]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = tours.filter(
      (t) => (sportFilter === 'alle' || t.sport === sportFilter) && (!q || t.name.toLowerCase().includes(q) || (t.place ?? '').toLowerCase().includes(q)),
    );
    const by: Record<string, (a: Tour, b: Tour) => number> = {
      neu: (a, b) => b.started_at - a.started_at,
      alt: (a, b) => a.started_at - b.started_at,
      distanz: (a, b) => b.distance - a.distance,
      dauer: (a, b) => b.moving_time - a.moving_time,
      aufstieg: (a, b) => b.ascent - a.ascent,
    };
    return list.sort(by[sort]);
  }, [tours, query, sportFilter, sort]);

  const collection = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: filtered
      .filter((t) => t.line)
      .map((t) => ({ type: 'Feature', properties: { id: t.id }, geometry: { type: 'LineString', coordinates: JSON.parse(t.line!) } })),
  }), [filtered]);

  const bbox = useMemo<[number, number, number, number] | null>(() => {
    let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
    for (const f of collection.features) {
      for (const [x, y] of (f.geometry as GeoJSON.LineString).coordinates) {
        w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y);
      }
    }
    return Number.isFinite(w) ? [w, s, e, n] : null;
  }, [collection]);

  function onImport() {
    const count = sharedFolderGpx().length;
    if (count === 0) return runImport(false);
    Alert.alert('Touren importieren', `Im Touren-Ordner liegen ${count} GPX-Dateien vom PC.`, [
      { text: `${count} vom PC übernehmen`, onPress: () => runImport(true) },
      { text: 'Dateien auswählen …', onPress: () => runImport(false) },
      { text: 'Abbrechen', style: 'cancel' },
    ]);
  }

  async function runImport(fromShared: boolean) {
    const fallback = getLastSport() ?? sports[0]?.id ?? 'wandern';
    const progress = (done: number, total: number) => setImporting({ done, total });
    try {
      const res = fromShared ? await importSharedFolder(fallback, progress) : await importGpxFiles(fallback, progress);
      setImporting(null);
      if (!res) return;
      reload();
      fillMissingPlaces(reload);
      Alert.alert(
        'Import abgeschlossen',
        `${res.imported} Touren übernommen` +
          (res.skipped ? `, ${res.skipped} waren schon vorhanden` : '') +
          (res.failed ? `, ${res.failed} Dateien konnten nicht gelesen werden` : '') + '.',
      );
    } catch (e) {
      setImporting(null);
      Alert.alert('Import fehlgeschlagen', String(e));
    }
  }

  async function onMapPress(e: { nativeEvent: { point: [number, number] } }) {
    if (mapMode !== 'Touren') return;
    const [x, y] = e.nativeEvent.point;
    const hits = await mapRef.current?.queryRenderedFeatures([[x - 14, y - 14], [x + 14, y + 14]], { layers: ['tours-line'] });
    const id = hits?.[0]?.properties?.id;
    if (id != null) router.push(`/tour/${id}`);
  }

  const sportLabel = sportFilter === 'alle' ? 'Alle Sportarten' : sportById[sportFilter]?.name ?? 'Sportart';
  const heat = mapMode === 'Heatmap';

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: 'Touren',
          headerBackTitle: 'Zurück',
          headerRight: () => (
            <Pressable onPress={onImport} hitSlop={8} style={[styles.importBtn, { backgroundColor: c.accent }]}>
              <Text style={{ color: c.onAccent, fontWeight: '600' }}>Importieren</Text>
              <CloudUpload size={18} color={c.onAccent} />
            </Pressable>
          ),
        }}
      />

      {view === 'liste' ? (
        <FlatList
          data={filtered}
          keyExtractor={(t) => String(t.id)}
          contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 4 }}
          initialNumToRender={12}
          windowSize={7}
          ListHeaderComponent={
            <View style={{ gap: 12, marginBottom: 8 }}>
              <Text style={{ fontSize: 15, color: c.muted }}>
                {filtered.length === tours.length ? `${tours.length} Aktivitäten` : `${filtered.length} von ${tours.length} Aktivitäten`}
              </Text>
              <View style={[styles.search, { backgroundColor: c.surface2 }]}>
                <Search size={20} color={c.muted} />
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Nach Namen oder Ort suchen"
                  placeholderTextColor={c.muted}
                  style={{ flex: 1, fontSize: 17, color: c.text, paddingVertical: 10 }}
                  clearButtonMode="while-editing"
                />
              </View>
              <View style={styles.chips}>
                <Chip label={sportLabel} active={sportFilter !== 'alle'} onPress={() => setSheet('sport')} />
                <Chip label="Sortieren" icon={<ArrowDownUp size={16} color={c.text} />} onPress={() => setSheet('sort')} />
              </View>
            </View>
          }
          ListEmptyComponent={
            <EmptyState icon={MapIcon} title="Keine Touren gefunden" text="Zeichne eine Tour auf oder importiere GPX-Dateien, z. B. aus deinem Komoot-Export." />
          }
          renderItem={({ item }) => {
            const sport = sportById[item.sport];
            const Icon = iconFor(sport?.icon);
            return (
              <Pressable style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]} onPress={() => router.push(`/tour/${item.id}`)}>
                <View>
                  <RouteThumb line={item.line} />
                  <View style={[styles.badge, { backgroundColor: c.surface }]}>
                    <Icon size={14} color={c.text} />
                  </View>
                </View>
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>{item.name}</Text>
                  <Text style={{ fontSize: 15, color: c.text }}>
                    {duration(item.moving_time)} · {km(item.distance)} · ↗ {meters(item.ascent)}
                  </Text>
                  <Text style={{ fontSize: 13, color: c.muted }} numberOfLines={2}>
                    {dateTime(item.started_at)}{item.place ? ` · ${item.place}` : ''}
                  </Text>
                </View>
              </Pressable>
            );
          }}
        />
      ) : (
        <View style={{ flex: 1 }}>
          <Map ref={mapRef} style={StyleSheet.absoluteFill} mapStyle={mapStyle} logo={false} onPress={onMapPress as never}>
            {bbox && <Camera initialViewState={{ bounds: bbox, padding: { top: 80, bottom: 120, left: 40, right: 40 } }} />}
            <GeoJSONSource id="tours" data={collection}>
              {heat ? (
                <Layer
                  id="tours-heat"
                  type="line"
                  layout={{ 'line-cap': 'round', 'line-join': 'round' }}
                  paint={{ 'line-color': '#FF3D00', 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 2, 14, 5], 'line-opacity': 0.22 }}
                />
              ) : (
                <>
                  <Layer id="tours-casing" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#ffffff', 'line-width': 6 }} />
                  <Layer id="tours-line" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': c.route, 'line-width': 3.5 }} />
                </>
              )}
            </GeoJSONSource>
          </Map>
          <View style={styles.mapTop}>
            <View style={{ flex: 1 }}>
              <Segmented options={MAP_MODES} value={mapMode} onChange={setMapMode} />
            </View>
            <MapTypeButton />
          </View>
          {!heat && (
            <Text style={[styles.mapHint, { backgroundColor: c.surface, color: c.muted }]}>Tippe auf eine Route, um die Tour zu öffnen</Text>
          )}
        </View>
      )}

      <Pressable
        style={[styles.floating, { backgroundColor: c.accent, bottom: insets.bottom + 20 }, shadow]}
        onPress={() => setView(view === 'liste' ? 'karte' : 'liste')}
      >
        {view === 'liste' ? <MapIcon size={20} color={c.onAccent} /> : <List size={20} color={c.onAccent} />}
        <Text style={{ color: c.onAccent, fontSize: 17, fontWeight: '700' }}>{view === 'liste' ? 'Kartenansicht' : 'Liste'}</Text>
      </Pressable>

      <OptionSheet
        visible={sheet === 'sport'}
        title="Sportart"
        value={sportFilter}
        options={[{ id: 'alle', label: 'Alle Sportarten' }, ...sports.map((s) => {
          const I = iconFor(s.icon);
          return { id: s.id, label: s.name, icon: <I size={20} color={c.accent} /> };
        })]}
        onSelect={setSportFilter}
        onClose={() => setSheet(null)}
      />
      <OptionSheet visible={sheet === 'sort'} title="Sortieren nach" value={sort} options={SORTS} onSelect={setSort} onClose={() => setSheet(null)} />

      <Modal visible={importing != null} transparent animationType="fade">
        <View style={styles.overlay}>
          <View style={[styles.progress, { backgroundColor: c.surface }]}>
            <ActivityIndicator color={c.accent} />
            <Text style={{ color: c.text, fontSize: 16 }}>
              Importiere {importing?.done ?? 0} von {importing?.total ?? 0} …
            </Text>
          </View>
        </View>
      </Modal>
    </View>
  );

  function Chip({ label, active, icon, onPress }: { label: string; active?: boolean; icon?: React.ReactNode; onPress: () => void }) {
    return (
      <Pressable onPress={onPress} style={[styles.chip, { backgroundColor: active ? c.accentSoft : c.surface2 }]}>
        {icon}
        <Text style={{ fontSize: 15, fontWeight: '600', color: active ? c.accentText : c.text }}>{label}</Text>
        {!icon && <ChevronDown size={16} color={active ? c.accentText : c.muted} />}
      </Pressable>
    );
  }
}

const styles = StyleSheet.create({
  importBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.pill },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: radius.m, paddingHorizontal: 14 },
  chips: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 14, borderRadius: radius.pill },
  row: { flexDirection: 'row', gap: 14, paddingVertical: 10, alignItems: 'center' },
  badge: { position: 'absolute', top: 4, left: 4, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 18, fontWeight: '700' },
  floating: { position: 'absolute', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 22, paddingVertical: 14, borderRadius: radius.pill },
  mapTop: { position: 'absolute', top: 12, left: 12, right: 12, flexDirection: 'row', gap: 10, alignItems: 'center' },
  mapHint: { position: 'absolute', top: 70, alignSelf: 'center', fontSize: 13, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, overflow: 'hidden' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'center', justifyContent: 'center' },
  progress: { flexDirection: 'row', gap: 12, alignItems: 'center', padding: 20, borderRadius: radius.card },
});
