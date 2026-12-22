import { Camera, type CameraRef, GeoJSONSource, type GeoJSONSourceRef, Layer, type MapRef, Marker as MapMarker, UserLocation } from '@maplibre/maplibre-react-native';
import { router, useFocusEffect } from 'expo-router';
import { ArrowDownUp, ArrowUp, Expand, Mountain, ChevronDown, CloudUpload, List, Map as MapIcon, Search, X } from 'lucide-react-native';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppMap } from '@/components/AppMap';
import { EmptyState } from '@/components/EmptyState';
import { useTabBarSpace } from '@/components/FloatingTabBar';
import { IS_WEB, usePcLayout } from '@/lib/platform';
import { LocateButton, MapRoundButton, MapTypeButton } from '@/components/MapTypeButton';
import { OptionSheet } from '@/components/OptionSheet';
import { RouteThumb } from '@/components/RouteThumb';
import { Segmented } from '@/components/ui';
import { backfillLines, type Collection, getLastSport, getSetting, listCollections, listPeakVisits, listSports, listTours, setSetting, type Sport, type Tour, toursInCollection } from '@/lib/db';
import { dateTime, duration, km, meters } from '@/lib/format';
import { Stars } from '@/components/Stars';
import { SportFilterSheet } from '@/components/SportFilterSheet';
import { importGpxFiles, importSharedFolder, sharedFolderGpx } from '@/lib/importExport';
import { fillMissingPlaces } from '@/lib/places';
import { iconFor } from '@/lib/sports';
import { radius, shadow, useColors } from '@/theme/colors';
import { useMapType } from '@/theme/map';
import { defaultsVersion, getDefault, TOUR_SORTS } from '@/lib/defaults';
import { useAppActive } from '@/lib/useAppActive';

const SORTS = TOUR_SORTS;

/** Abschluss der Tour, bei fehlendem Ende der Start */
const finished = (t: Tour) => t.ended_at ?? t.started_at;

const MAP_MODES = ['Touren', 'Heatmap'] as const;


/** Tourenliste mit Suche/Filter und Kartenansicht (Startpunkte mit Anzahl, wie bei Komoot) */
export function ToursOverview({ header, onChanged }: { header?: ReactNode; onChanged?: () => void }) {
  const appActive = useAppActive();
  const c = useColors();
  const { mapStyle } = useMapType('touren');
  const barSpace = useTabBarSpace();
  const mapRef = useRef<MapRef>(null);
  const cameraRef = useRef<CameraRef>(null);
  const [showMe, setShowMe] = useState(false);
  const startsRef = useRef<GeoJSONSourceRef>(null);
  const listRef = useRef<FlatList<Tour>>(null);
  const [scrolled, setScrolled] = useState(false);
  const [picked, setPicked] = useState<number[]>([]);
  const [tours, setTours] = useState<Tour[]>([]);
  const [sports, setSports] = useState<Sport[]>([]);
  const [query, setQuery] = useState('');
  // Gewählte Sportarten (leer = alle), die letzte Auswahl bleibt gespeichert
  const [sportSel, setSportSelState] = useState<string[]>(() => {
    try {
      const v = JSON.parse(getSetting('toursSports') ?? '[]');
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });
  const setSportSel = useCallback((sel: string[]) => {
    setSportSelState(sel);
    setSetting('toursSports', JSON.stringify(sel));
  }, []);
  const [sort, setSort] = useState(() => getDefault('toursSort'));
  const [sheet, setSheet] = useState<'sport' | 'sort' | 'col' | null>(null);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [colFilter, setColFilter] = useState('alle');
  const [view, setView] = useState<'liste' | 'karte'>(() => (getDefault('toursView') === 'karte' ? 'karte' : 'liste'));
  // PC-Ansicht: Liste und Karte nebeneinander
  const pc = usePcLayout();
  const showList = pc || view === 'liste';
  const showMap = pc || view === 'karte';
  const [mapMode, setMapMode] = useState<(typeof MAP_MODES)[number]>(() => (getDefault('toursMapMode') === 'Heatmap' ? 'Heatmap' : 'Touren'));
  // Geänderte Voreinstellungen übernehmen, wenn die Seite wieder sichtbar wird
  const defVer = useRef(defaultsVersion());
  useFocusEffect(
    useCallback(() => {
      if (defVer.current === defaultsVersion()) return;
      defVer.current = defaultsVersion();
      setSort(getDefault('toursSort'));
      setView(getDefault('toursView') === 'karte' ? 'karte' : 'liste');
      setMapMode(getDefault('toursMapMode') === 'Heatmap' ? 'Heatmap' : 'Touren');
    }, []),
  );
  const [importing, setImporting] = useState<{ done: number; total: number } | null>(null);

  const reload = useCallback(() => {
    setTours(listTours());
    setSports(listSports());
    setCollections(listCollections());
    onChanged?.();
  }, [onChanged]);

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

  // Nur Sportarten, zu denen es Touren gibt; gespeicherte Auswahl ohne Touren zählt nicht
  const usedSports = useMemo(() => sports.filter((sp) => tours.some((t) => t.sport === sp.id)), [sports, tours]);
  const activeSel = useMemo(() => {
    const sel = sportSel.filter((id) => usedSports.some((sp) => sp.id === id));
    return sel.length === usedSports.length ? [] : sel;
  }, [sportSel, usedSports]);

  // Gipfel je Tour (für die Liste)
  const peaksByTour = useMemo(() => {
    const m: Record<number, number> = {};
    for (const v of listPeakVisits()) m[v.tour_id] = (m[v.tour_id] ?? 0) + 1;
    return m;
  }, [tours]); // eslint-disable-line react-hooks/exhaustive-deps

  const matchesExceptSport = useMemo(() => {
    const q = query.trim().toLowerCase();
    const inCol = colFilter === 'alle' ? null : toursInCollection(Number(colFilter));
    return tours.filter((t) => (!inCol || inCol.has(t.id)) && (!q || t.name.toLowerCase().includes(q) || (t.place ?? '').toLowerCase().includes(q)));
  }, [tours, query, colFilter]);
  const countFor = useCallback((sel: string[]) => (sel.length === 0 ? matchesExceptSport.length : matchesExceptSport.filter((t) => sel.includes(t.sport)).length), [matchesExceptSport]);

  const filtered = useMemo(() => {
    const list = activeSel.length === 0 ? [...matchesExceptSport] : matchesExceptSport.filter((t) => activeSel.includes(t.sport));
    const by: Record<string, (a: Tour, b: Tour) => number> = {
      neu: (a, b) => finished(b) - finished(a),
      alt: (a, b) => finished(a) - finished(b),
      name: (a, b) => a.name.localeCompare(b.name, 'de'),
      'name-za': (a, b) => b.name.localeCompare(a.name, 'de'),
      distanz: (a, b) => a.distance - b.distance,
      dauer: (a, b) => a.moving_time - b.moving_time,
      aufstieg: (a, b) => a.ascent - b.ascent,
      sterne: (a, b) => (b.rating ?? 0) - (a.rating ?? 0) || finished(b) - finished(a),
    };
    return list.sort(by[sort] ?? by.neu);
  }, [matchesExceptSport, activeSel, sort]);

  const collection = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: filtered
      .filter((t) => t.line)
      .map((t) => ({ type: 'Feature', properties: { id: t.id }, geometry: { type: 'LineString', coordinates: JSON.parse(t.line!) } })),
  }), [filtered]);

  const starts = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: filtered
      .filter((t) => t.line)
      .map((t) => {
        const first = JSON.parse(t.line!)[0] as [number, number];
        return { type: 'Feature', properties: { id: t.id }, geometry: { type: 'Point', coordinates: first } };
      }),
  }), [filtered]);

  const pickedTours = useMemo(() => {
    const set = new Set(picked);
    return filtered.filter((t) => set.has(t.id));
  }, [filtered, picked]);

  const pickedLines = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: collection.features.filter((f) => picked.includes(f.properties!.id)),
  }), [collection, picked]);
  // Start (A) und Ziel (B) der ausgewählten Touren
  const pickedEnds = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: pickedLines.features.flatMap((f) => {
      const co = (f.geometry as GeoJSON.LineString).coordinates;
      if (co.length < 2) return [];
      const a = co[0];
      const b = co[co.length - 1];
      const loop = Math.abs(a[0] - b[0]) < 0.0005 && Math.abs(a[1] - b[1]) < 0.0005;
      const pt = (c: number[], label: string): GeoJSON.Feature => ({ type: 'Feature', properties: { label }, geometry: { type: 'Point', coordinates: c } });
      return loop ? [pt(a, 'A')] : [pt(b, 'B'), pt(a, 'A')];
    }),
  }), [pickedLines]);

  // Alle gesammelten Gipfel der gefilterten Touren, immer sichtbar (auch bei Auswahl und Heatmap)
  const peakPoints = useMemo<GeoJSON.FeatureCollection>(() => {
    const ids = new Set(filtered.map((t) => t.id));
    const seen = new Set<number>();
    const features: GeoJSON.Feature[] = [];
    if (showMap) {
      for (const v of listPeakVisits()) {
        if (!ids.has(v.tour_id) || seen.has(v.id)) continue;
        seen.add(v.id);
        features.push({ type: 'Feature', properties: { name: v.name, id: v.id }, geometry: { type: 'Point', coordinates: [v.lon, v.lat] } });
      }
    }
    return { type: 'FeatureCollection', features };
  }, [filtered, showMap]);

  // Bereich so wählen, dass alle Startpunkte (mit ihrer Anzahl) zu sehen sind
  const bbox = useMemo<[number, number, number, number] | null>(() => {
    let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
    const src = mapMode === 'Heatmap' ? collection.features.flatMap((f) => (f.geometry as GeoJSON.LineString).coordinates) : starts.features.map((f) => (f.geometry as GeoJSON.Point).coordinates);
    for (const [x, y] of src) {
      w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y);
    }
    if (!Number.isFinite(w)) return null;
    // Ein einzelner Punkt: etwas Umgebung zeigen statt maximal hineinzuzoomen
    const minSpan = 0.03;
    if (e - w < minSpan) { const m = (e + w) / 2; w = m - minSpan / 2; e = m + minSpan / 2; }
    if (n - s < minSpan) { const m = (n + s) / 2; s = m - minSpan / 2; n = m + minSpan / 2; }
    return [w, s, e, n];
  }, [collection, starts, mapMode]);
  const FIT_PADDING = { top: 120, bottom: 110, left: 50, right: 50 };
  const showAll = useCallback(() => {
    if (bbox) cameraRef.current?.fitBounds(bbox, { padding: FIT_PADDING, duration: 500 });
  }, [bbox]); // eslint-disable-line react-hooks/exhaustive-deps
  // Beim Öffnen der Kartenansicht und nach Filterwechsel alles zeigen
  useEffect(() => {
    if (!showMap || picked.length > 0) return;
    const t = setTimeout(showAll, 300);
    return () => clearTimeout(t);
  }, [showMap, showAll, picked.length]);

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
    const box: [[number, number], [number, number]] = [[x - 22, y - 22], [x + 22, y + 22]];
    const hits = (await mapRef.current?.queryRenderedFeatures(box, { layers: ['starts-circle'] })) ?? [];
    const hit = hits[0];
    if (!hit) {
      // Auf eine Route einer bereits gewählten Gruppe getippt?
      const lines = (await mapRef.current?.queryRenderedFeatures(box, { layers: ['picked-line'] })) ?? [];
      if (lines[0]?.properties?.id != null) router.push(`/tour/${lines[0].properties.id}`);
      else setPicked([]);
      return;
    }
    let ids: number[] = [];
    if (hit.properties?.cluster) {
      const leaves = (await startsRef.current?.getClusterLeaves(hit.properties.cluster_id, 500, 0)) ?? [];
      ids = leaves.map((f) => f.properties?.id).filter((v): v is number => v != null);
    } else if (hit.properties?.id != null) {
      ids = [hit.properties.id];
    }
    setPicked(ids);
    // Karte auf die gewählten Routen ausrichten
    let w = Infinity, s = Infinity, ea = -Infinity, n = -Infinity;
    for (const f of collection.features) {
      if (!ids.includes(f.properties!.id)) continue;
      for (const [lx, ly] of (f.geometry as GeoJSON.LineString).coordinates) {
        w = Math.min(w, lx); ea = Math.max(ea, lx); s = Math.min(s, ly); n = Math.max(n, ly);
      }
    }
    if (Number.isFinite(w)) cameraRef.current?.fitBounds([w, s, ea, n], { padding: { top: 90, bottom: 260, left: 40, right: 40 }, duration: 600 });
  }

  const sportLabel = activeSel.length === 0 ? 'Alle Sportarten' : activeSel.length === 1 ? sportById[activeSel[0]]?.name ?? 'Sportart' : `${activeSel.length} Sportarten`;
  const heat = mapMode === 'Heatmap';

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, flexDirection: pc ? 'row' : 'column' }}>
      {showList && (
        <FlatList
          style={pc ? { width: 440, flexGrow: 0 } : undefined}
          ref={listRef}
          onScroll={(e) => {
            // Beim Scrollen: „Kartenansicht“ ausblenden, nur der Pfeil nach oben bleibt
            const s = e.nativeEvent.contentOffset.y > 250;
            if (s !== scrolled) setScrolled(s);
          }}
          scrollEventThrottle={100}
          data={filtered}
          keyExtractor={(t) => String(t.id)}
          contentContainerStyle={{ padding: 16, paddingBottom: barSpace + 84, gap: 4 }}
          initialNumToRender={12}
          windowSize={7}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            <View style={{ gap: 12, marginBottom: 8 }}>
              {header}
              {filtered.length !== tours.length && (
                <Text style={{ fontSize: 15, color: c.muted }}>{`${filtered.length} von ${tours.length} Touren`}</Text>
              )}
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
                <Chip label={sportLabel} active={activeSel.length > 0} onPress={() => setSheet('sport')} />
                <Chip label="Sortieren" icon={<ArrowDownUp size={15} color={c.text} />} onPress={() => setSheet('sort')} />
                <Chip label="Import" icon={<CloudUpload size={15} color={c.text} />} onPress={onImport} />
              </View>
              {collections.length > 0 && (
                <View style={styles.chips}>
                  <Chip
                    label={colFilter === 'alle' ? 'Alle Sammlungen' : collections.find((x) => String(x.id) === colFilter)?.name ?? 'Sammlung'}
                    active={colFilter !== 'alle'}
                    onPress={() => setSheet('col')}
                  />
                </View>
              )}
            </View>
          }
          ListEmptyComponent={
            <EmptyState icon={MapIcon} title="Keine Touren gefunden" text={IS_WEB ? 'Hol deine Touren mit „Mit Handy abgleichen“ vom iPhone, lade eine Sicherung (Einstellungen) oder importiere GPX-Dateien.' : 'Zeichne eine Tour auf oder importiere GPX-Dateien, z. B. aus deinem Komoot-Export.'} />
          }
          renderItem={({ item }) => {
            const sport = sportById[item.sport];
            const Icon = iconFor(sport?.icon);
            return (
              <Pressable style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]} onPress={() => router.push(`/tour/${item.id}`)}>
                <View>
                  <RouteThumb line={item.line} id={item.id} />
                  {/* Sportart oben links: weißer Kreis mit dunklem Symbol wie bei Komoot */}
                  <View style={[styles.badge, shadow]}>
                    <Icon size={15} color="#1B1D1F" strokeWidth={2.2} />
                  </View>
                </View>
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>{item.name}</Text>
                  <Stars value={item.rating} size={12} />
                  {/* eine Zeile, wird bei Platzmangel kleiner statt umzubrechen */}
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text style={{ flexShrink: 1, fontSize: 15, color: c.text }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                      {duration(item.moving_time)} · {km(item.distance)} · ↗ {meters(item.ascent)}
                      {peaksByTour[item.id] ? ` · ▲ ${peaksByTour[item.id]}` : ''}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 13, color: c.muted }} numberOfLines={2}>
                    {dateTime(item.started_at)}{item.place ? ` · ${item.place}` : ''}
                  </Text>
                </View>
              </Pressable>
            );
          }}
        />
      )}
      {showMap && (
        <View style={{ flex: 1 }}>
          {appActive && (
          <AppMap ref={mapRef} style={StyleSheet.absoluteFill} mapStyle={mapStyle} controlsTop={186} onPress={onMapPress as never}>
            <Camera ref={cameraRef} initialViewState={bbox ? { bounds: bbox, padding: FIT_PADDING } : undefined} />
            {heat ? (
              <GeoJSONSource id="tours" data={collection}>
                <Layer
                  id="tours-heat"
                  type="line"
                  layout={{ 'line-cap': 'round', 'line-join': 'round' }}
                  paint={{ 'line-color': '#FF3D00', 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 2, 14, 5], 'line-opacity': 0.22 }}
                />
              </GeoJSONSource>
            ) : (
              <>
                <GeoJSONSource id="picked" data={pickedLines}>
                  <Layer id="picked-casing" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#ffffff', 'line-width': 7 }} />
                  <Layer id="picked-line" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': c.track, 'line-width': 4 }} />
                </GeoJSONSource>
                <GeoJSONSource id="picked-ends" data={pickedEnds}>
                  <Layer
                    id="picked-ends-circle"
                    type="circle"
                    paint={{
                      'circle-color': ['match', ['get', 'label'], 'B', '#E8642C', c.accent],
                      'circle-radius': 11,
                      'circle-stroke-color': '#ffffff',
                      'circle-stroke-width': 2,
                    }}
                  />
                  <Layer
                    id="picked-ends-label"
                    type="symbol"
                    layout={{ 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-allow-overlap': true, 'text-ignore-placement': true }}
                    paint={{ 'text-color': '#ffffff' }}
                  />
                </GeoJSONSource>
                <GeoJSONSource id="starts" ref={startsRef} data={starts} cluster clusterRadius={45} clusterMaxZoom={22}>
                  <Layer
                    id="starts-circle"
                    type="circle"
                    paint={{
                      'circle-color': c.accent,
                      'circle-radius': ['step', ['coalesce', ['get', 'point_count'], 1], 15, 10, 19, 50, 24],
                      'circle-stroke-color': '#ffffff',
                      'circle-stroke-width': 2.5,
                    }}
                  />
                  <Layer
                    id="starts-count"
                    type="symbol"
                    layout={{
                      'text-field': ['to-string', ['coalesce', ['get', 'point_count'], 1]],
                      'text-font': ['Noto Sans Bold'],
                      'text-size': 14,
                      'text-allow-overlap': true,
                      'text-ignore-placement': true,
                    }}
                    paint={{ 'text-color': '#ffffff' }}
                  />
                </GeoJSONSource>
              </>
            )}
            {peakPoints.features.map((f) => (
              <MapMarker key={String(f.properties!.id)} id={`gipfel${f.properties!.id}`} lngLat={(f.geometry as GeoJSON.Point).coordinates as [number, number]}>
                <View style={styles.peakPin}>
                  <Mountain size={13} color="#fff" />
                </View>
              </MapMarker>
            ))}
            {showMe && <UserLocation />}
          </AppMap>
          )}
          <View style={styles.mapTop}>
            <View style={{ flex: 1 }}>
              <Segmented
                options={MAP_MODES}
                value={mapMode}
                onChange={(m) => {
                  setPicked([]);
                  setMapMode(m);
                }}
              />
            </View>
            <MapTypeButton scope="touren" />
          </View>
          <MapRoundButton icon={Expand} label="Alle Touren zeigen" style={styles.fitBtn} onPress={() => { setPicked([]); showAll(); }} />
          <LocateButton cameraRef={cameraRef} onShow={() => setShowMe(true)} style={[styles.fitBtn, { top: 124 }]} />
          {!heat && pickedTours.length > 0 && (
            <View style={[styles.carouselWrap, { bottom: barSpace + 12 }]}>
              <View style={styles.carouselHead}>
                <Text style={[styles.carouselTitle, { backgroundColor: c.surface, color: c.text }]}>
                  {pickedTours.length === 1 ? '1 Tour' : `${pickedTours.length} Touren`}
                </Text>
                <Pressable hitSlop={8} onPress={() => setPicked([])} style={[styles.closeBtn, { backgroundColor: c.surface }]}>
                  <X size={18} color={c.text} />
                </Pressable>
              </View>
              <FlatList
                horizontal
                data={pickedTours}
                keyExtractor={(t) => String(t.id)}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 12, gap: 10 }}
                renderItem={({ item }) => {
                  const Icon = iconFor(sportById[item.sport]?.icon);
                  return (
                    <Pressable onPress={() => router.push(`/tour/${item.id}`)} style={[styles.card, { backgroundColor: c.surface }, shadow]}>
                      <RouteThumb line={item.line} size={64} id={item.id} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Icon size={14} color={c.muted} />
                          <Text style={{ fontSize: 12, color: c.muted }} numberOfLines={1}>{dateTime(item.started_at)}</Text>
                        </View>
                        <Text style={{ fontSize: 16, fontWeight: '700', color: c.text }} numberOfLines={1}>{item.name}</Text>
                        <Text style={{ fontSize: 14, color: c.text }}>{duration(item.moving_time)} · {km(item.distance)} · ↗ {meters(item.ascent)}</Text>
                      </View>
                    </Pressable>
                  );
                }}
              />
            </View>
          )}
        </View>
      )}

      {!pc && !(view === 'karte' && !heat && pickedTours.length > 0) && !(view === 'liste' && scrolled) && (
      <Pressable
        style={[styles.floating, { backgroundColor: c.accent, bottom: barSpace + 12 }, shadow]}
        onPress={() => {
          setPicked([]);
          setView(view === 'liste' ? 'karte' : 'liste');
        }}
      >
        {view === 'liste' ? <MapIcon size={20} color={c.onAccent} /> : <List size={20} color={c.onAccent} />}
        <Text style={{ color: c.onAccent, fontSize: 17, fontWeight: '700' }}>{view === 'liste' ? 'Kartenansicht' : 'Liste'}</Text>
      </Pressable>
      )}

      {!pc && view === 'liste' && scrolled && (
        <Pressable
          accessibilityLabel="nach oben"
          style={[styles.toTop, { backgroundColor: c.accent, bottom: barSpace + 12 }, shadow]}
          onPress={() => listRef.current?.scrollToOffset({ offset: 0, animated: true })}
        >
          <ArrowUp size={22} color={c.onAccent} />
        </Pressable>
      )}

      <SportFilterSheet
        visible={sheet === 'sport'}
        sports={usedSports}
        value={activeSel}
        count={countFor}
        onApply={setSportSel}
        onClose={() => setSheet(null)}
      />
      <OptionSheet
        visible={sheet === 'col'}
        title="Sammlung"
        value={colFilter}
        options={[{ id: 'alle', label: 'Alle Touren' }, ...collections.map((x) => ({ id: String(x.id), label: `${x.name} (${x.count})` }))]}
        onSelect={setColFilter}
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
        <Text style={{ flexShrink: 1, fontSize: 14, fontWeight: '600', color: active ? c.accentText : c.text }} numberOfLines={1} allowFontScaling={false}>
          {label}
        </Text>
        {!icon && <ChevronDown size={14} color={active ? c.accentText : c.muted} />}
      </Pressable>
    );
  }
}

const styles = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: radius.m, paddingHorizontal: 14 },
  // alle Knöpfe in einer Reihe, sie teilen sich die Breite
  chips: { flexDirection: 'row', gap: 6 },
  chip: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 9, paddingHorizontal: 8, borderRadius: radius.pill },
  row: { flexDirection: 'row', gap: 14, paddingVertical: 10, alignItems: 'center' },
  badge: { position: 'absolute', top: 5, left: 5, width: 26, height: 26, borderRadius: 13, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 18, fontWeight: '700' },
  toTop: { position: 'absolute', right: 16, bottom: 16, width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  floating: { position: 'absolute', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 22, paddingVertical: 14, borderRadius: radius.pill },
  peakPin: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#8A5A2B', borderWidth: 2, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  fitBtn: { position: 'absolute', top: 68, right: 12 },
  mapTop: { position: 'absolute', top: 12, left: 12, right: 12, flexDirection: 'row', gap: 10, alignItems: 'center' },
  carouselWrap: { position: 'absolute', left: 0, right: 0, bottom: 16, gap: 8 },
  carouselHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12 },
  carouselTitle: { fontSize: 15, fontWeight: '700', paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, overflow: 'hidden' },
  closeBtn: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  card: { width: 300, flexDirection: 'row', gap: 12, padding: 10, borderRadius: radius.card, alignItems: 'center' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'center', justifyContent: 'center' },
  progress: { flexDirection: 'row', gap: 12, alignItems: 'center', padding: 20, borderRadius: radius.card },
});
