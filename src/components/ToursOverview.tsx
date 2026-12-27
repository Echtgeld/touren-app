import { type CameraRef, GeoJSONSource, type GeoJSONSourceRef, Layer, type MapRef, Marker as MapMarker, UserLocation } from '@maplibre/maplibre-react-native';
import { router, useFocusEffect } from 'expo-router';
import { ArrowUp, CarFront, ChevronRight, Copy, Expand, Mountain, CloudUpload, List, Map as MapIcon, Search, X } from 'lucide-react-native';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';

import { AppMap } from '@/components/AppMap';
import { EmptyState } from '@/components/EmptyState';
import { useTabBarSpace } from '@/components/FloatingTabBar';
import { IS_WEB, usePcLayout } from '@/lib/platform';
import { GpxImportSheet } from '@/components/GpxImportSheet';
import { MapCamera } from '@/components/MapCamera';
import { LocateButton, MapRoundButton, MapTypeButton } from '@/components/MapTypeButton';
import { OptionSheet } from '@/components/OptionSheet';
import { RouteThumb } from '@/components/RouteThumb';
import { Button, BUTTON_HEIGHT, RoundButton, Segmented } from '@/components/ui';
import { backfillLines, type Collection, getLastSport, getSetting, listCollections, listPeakVisits, listAllTours, listSports, RIDE, setSetting, type Sport, type Tour, toursInCollection } from '@/lib/db';
import { dateTime, duration, km, meters } from '@/lib/format';
import { Stars } from '@/components/Stars';
import { SportFilterSheet } from '@/components/SportFilterSheet';
import { type FilterSheet, isFiltered, TourFilterSheets } from '@/components/TourFilterSheets';
import { findDuplicates } from '@/lib/duplicates';
import { filterLabels, NO_FILTER, type TourFilter, tourMatcher } from '@/lib/tourFilter';
import { fillMissingPlaces } from '@/lib/places';
import { Chip, ChipRow, ChipScroll } from '@/components/Chip';
import { SportSymbol } from '@/components/SportSymbol';
import { fitBox } from '@/lib/mapFit';
import { FLOAT_GAP, POINT, radius, shadow, useColors } from '@/theme/colors';
import { useMapType } from '@/theme/map';
import { parseSort, sorter, type Sorting, sortText, TOUR_SORTS } from '@/lib/sort';
import { SortButton } from '@/components/SortButton';
import { defaultsVersion, getDefault } from '@/lib/defaults';
import { useAppActive } from '@/lib/useAppActive';


/** Abschluss der Tour, bei fehlendem Ende der Start */
const finished = (t: Tour) => t.ended_at ?? t.started_at;

const MAP_MODES = ['Touren', 'Heatmap'] as const;


/** Tourenliste mit Suche/Filter und Kartenansicht (Startpunkte mit Anzahl, wie bei Komoot) */
export function ToursOverview({ header, onChanged }: { /** `count`: z. B. „38 von 713 Touren“ */ header?: (count: { text: string; filtered: boolean }) => ReactNode; onChanged?: () => void }) {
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
  const [allTours, setAllTours] = useState<Tour[]>([]);
  // „Fahrten“ (Bus, Auto) stehen nur in der Liste, wenn der Knopf dafür an ist
  const [rides, setRides] = useState(false);
  const tours = useMemo(() => allTours.filter((t) => (t.sport === RIDE) === rides), [allTours, rides]);
  const [filter, setFilter] = useState<TourFilter>(NO_FILTER);
  const [doubles, setDoubles] = useState(0);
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
  // Letzte Wahl merken, 'def:toursSort' ist die frühere Voreinstellung
  const [sort, setSortState] = useState(() => parseSort(getSetting('toursSort') ?? getSetting('def:toursSort'), TOUR_SORTS));
  const setSort = (s: Sorting) => {
    setSortState(s);
    setSetting('toursSort', sortText(s));
  };
  const [sheet, setSheet] = useState<'sport' | 'col' | 'import' | FilterSheet | null>(null);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [colFilter, setColFilter] = useState('alle');
  const [view, setView] = useState<'liste' | 'karte'>(() => (getDefault('toursView') === 'karte' ? 'karte' : 'liste'));
  // PC-Ansicht: Liste und Karte nebeneinander
  const pc = usePcLayout();
  const win = useWindowDimensions();
  // Höhe der Tourenkarten unten, die Kartenknöpfe stehen darüber
  const [carouselH, setCarouselH] = useState(0);
  const showList = pc || view === 'liste';
  const showMap = pc || view === 'karte';
  const [mapMode, setMapMode] = useState<(typeof MAP_MODES)[number]>(() => (getDefault('toursMapMode') === 'Heatmap' ? 'Heatmap' : 'Touren'));
  // Geänderte Voreinstellungen übernehmen, wenn die Seite wieder sichtbar wird
  const defVer = useRef(defaultsVersion());
  useFocusEffect(
    useCallback(() => {
      if (defVer.current === defaultsVersion()) return;
      defVer.current = defaultsVersion();
      setView(getDefault('toursView') === 'karte' ? 'karte' : 'liste');
      setMapMode(getDefault('toursMapMode') === 'Heatmap' ? 'Heatmap' : 'Touren');
    }, []),
  );

  const reload = useCallback(() => {
    const all = listAllTours();
    setAllTours(all);
    setDoubles(findDuplicates(all).length);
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
  const usedSports = useMemo(() => sports.filter((sp) => sp.id !== RIDE && allTours.some((t) => t.sport === sp.id)), [sports, allTours]);
  const activeSel = useMemo(() => {
    const sel = sportSel.filter((id) => usedSports.some((sp) => sp.id === id));
    return rides || sel.length === usedSports.length ? [] : sel;
  }, [sportSel, usedSports, rides]);

  // Gipfel je Tour (für die Liste)
  const peaksByTour = useMemo(() => {
    const m: Record<number, number> = {};
    for (const v of listPeakVisits()) m[v.tour_id] = (m[v.tour_id] ?? 0) + 1;
    return m;
  }, [tours]); // eslint-disable-line react-hooks/exhaustive-deps

  // Suche und Sammlung, darauf wirken die Filter aus der Knopfreihe
  const searched = useMemo(() => {
    const q = query.trim().toLowerCase();
    const inCol = colFilter === 'alle' ? null : toursInCollection(Number(colFilter));
    return tours.filter((t) => (!inCol || inCol.has(t.id)) && (!q || t.name.toLowerCase().includes(q) || (t.place ?? '').toLowerCase().includes(q)));
  }, [tours, query, colFilter]);
  const matchesExceptSport = useMemo(() => searched.filter(tourMatcher(filter)), [searched, filter]);
  const countWith = useCallback((f: TourFilter) => {
    const fits = tourMatcher(f);
    return searched.filter((t) => (activeSel.length === 0 || activeSel.includes(t.sport)) && fits(t)).length;
  }, [searched, activeSel]);
  const tourDays = useMemo(() => new Set(tours.map((t) => new Date(t.started_at).toDateString())), [tours]);
  const countFor = useCallback((sel: string[]) => (sel.length === 0 ? matchesExceptSport.length : matchesExceptSport.filter((t) => sel.includes(t.sport)).length), [matchesExceptSport]);

  const filtered = useMemo(() => {
    const list = activeSel.length === 0 ? [...matchesExceptSport] : matchesExceptSport.filter((t) => activeSel.includes(t.sport));
    const newest = (a: Tour, b: Tour) => finished(b) - finished(a);
    const by: Record<string, (a: Tour, b: Tour) => number> = {
      datum: (a, b) => finished(a) - finished(b),
      name: (a, b) => a.name.localeCompare(b.name, 'de'),
      distanz: (a, b) => a.distance - b.distance,
      dauer: (a, b) => a.moving_time - b.moving_time,
      aufstieg: (a, b) => a.ascent - b.ascent,
      sterne: (a, b) => (a.rating ?? 0) - (b.rating ?? 0),
    };
    return list.sort(sorter(sort.dir, by[sort.by], newest));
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
    const padding = { top: 90, bottom: 260, left: 40, right: 60 };
    if (Number.isFinite(w)) cameraRef.current?.fitBounds(fitBox([w, s, ea, n], win, padding), { padding, duration: 600 });
  }

  const sportLabel = activeSel.length === 0 ? 'Alle Sportarten' : activeSel.length === 1 ? sportById[activeSel[0]]?.name ?? 'Sportart' : `${activeSel.length} Sportarten`;
  const heat = mapMode === 'Heatmap';
  const labels = filterLabels(filter);
  const anyFilter = activeSel.length > 0 || rides || isFiltered(filter);
  const word = (n: number) => (rides ? (n === 1 ? 'Fahrt' : 'Fahrten') : n === 1 ? 'Tour' : 'Touren');
  const count = {
    text: filtered.length === tours.length ? `${tours.length.toLocaleString('de-DE')} ${word(tours.length)}` : `${filtered.length.toLocaleString('de-DE')} von ${tours.length.toLocaleString('de-DE')} ${word(tours.length)}`,
    filtered: filtered.length !== tours.length,
  };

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
              {header?.(count)}
              {doubles > 0 && (
                <Pressable onPress={() => router.push('/doppelte')} accessibilityRole="button" style={[styles.notice, { backgroundColor: c.surface2 }]}>
                  <Copy size={18} color={c.text} />
                  <Text style={{ flex: 1, fontSize: 15, color: c.text }} numberOfLines={1}>{doubles === 1 ? 'Eine Tour ist doppelt vorhanden' : `${doubles} Touren sind doppelt vorhanden`}</Text>
                  <ChevronRight size={18} color={c.muted} />
                </Pressable>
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
              {/* Eine Zeile zum Wischen, bis an den Rand, damit man sieht, dass es weitergeht */}
              <ChipScroll>
                {anyFilter && (
                  <RoundButton
                    icon={X}
                    label="Alle Filter zurücksetzen"
                    style={styles.clear}
                    onPress={() => {
                      setSportSel([]);
                      setRides(false);
                      setFilter(NO_FILTER);
                    }}
                  />
                )}
                <SortButton fit fields={TOUR_SORTS} value={sort} onChange={setSort} />
                {!rides && <Chip fit label={sportLabel} active={activeSel.length > 0} onPress={() => setSheet('sport')} />}
                <Chip fit label={labels.date} active={!!filter.date} onPress={() => setSheet('date')} />
                <Chip fit label={labels.length} active={!!(filter.time || filter.distance)} onPress={() => setSheet('length')} />
                <Chip fit label={labels.ascent} active={!!filter.ascent} onPress={() => setSheet('ascent')} />
                <Chip fit label={labels.place} active={!!filter.place} onPress={() => setSheet('place')} />
                <Chip
                  fit
                  plain
                  label="Fahrten"
                  active={rides}
                  onPress={() => {
                    setPicked([]);
                    setRides((v) => !v);
                  }}
                />
              </ChipScroll>
              <ChipRow count={3}>
                {collections.length > 0 && (
                  <Chip
                    wide
                    label={colFilter === 'alle' ? 'Alle Sammlungen' : collections.find((x) => String(x.id) === colFilter)?.name ?? 'Sammlung'}
                    active={colFilter !== 'alle'}
                    onPress={() => setSheet('col')}
                  />
                )}
                <Chip label="Import" icon={<CloudUpload size={15} color={c.text} />} onPress={() => setSheet('import')} />
              </ChipRow>
            </View>
          }
          ListEmptyComponent={
            rides && tours.length === 0
              ? <EmptyState icon={CarFront} title="Keine Fahrten" text="Fahrten mit Bus oder Auto stehen hier und zählen nirgends mit. Wähle dafür beim Aufzeichnen oder beim Bearbeiten einer Tour die Sportart „Fahrt“." />
              : <EmptyState icon={MapIcon} title="Keine Touren gefunden" text={allTours.length > 0 ? 'Zu dieser Suche oder diesen Filtern gibt es keine Tour.' : IS_WEB ? 'Hol deine Touren mit „Mit Handy abgleichen“ vom iPhone, lade eine Sicherung (Einstellungen) oder importiere GPX-Dateien.' : 'Zeichne eine Tour auf oder importiere GPX-Dateien, z. B. aus deinem Komoot-Export.'} />
          }
          renderItem={({ item }) => {
            const sport = sportById[item.sport];
            return (
              <Pressable style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]} onPress={() => router.push(`/tour/${item.id}`)}>
                <View>
                  <RouteThumb line={item.line} id={item.id} />
                  {/* Sportart oben links: weißer Kreis mit dunklem Symbol wie bei Komoot */}
                  <View style={[styles.badge, shadow]}>
                    <SportSymbol icon={sport?.icon} size={15} color="#1B1D1F" />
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
          <AppMap
            ref={mapRef}
            style={StyleSheet.absoluteFill}
            mapStyle={mapStyle}
            cameraRef={cameraRef}
            controlsTop={60}
            controlsBottom={barSpace + FLOAT_GAP + (!heat && pickedTours.length > 0 ? carouselH + 8 : 0)}
            controls={[
              <MapRoundButton key="alles" icon={Expand} label="Alle Touren zeigen" onPress={() => { setPicked([]); showAll(); }} />,
              <LocateButton key="ort" cameraRef={cameraRef} onShow={() => setShowMe(true)} />,
              <MapTypeButton key="typ" scope="touren" />,
            ]}
            onPress={onMapPress as never}
          >
            <MapCamera ref={cameraRef} initialViewState={bbox ? { bounds: bbox, padding: FIT_PADDING } : undefined} />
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
                      'circle-color': ['match', ['get', 'label'], 'B', POINT.end, POINT.start],
                      'circle-radius': 11,
                      'circle-stroke-color': '#ffffff',
                      'circle-stroke-width': 2,
                    }}
                  />
                  <Layer
                    id="picked-ends-label"
                    type="symbol"
                    layout={{ 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-allow-overlap': true, 'text-ignore-placement': true }}
                    paint={{ 'text-color': POINT.text }}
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
                    paint={{ 'text-color': c.onAccent }}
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
          </View>
          {!heat && pickedTours.length > 0 && (
            <View style={[styles.carouselWrap, { bottom: barSpace + FLOAT_GAP }]} onLayout={(e) => setCarouselH(e.nativeEvent.layout.height)}>
              <View style={styles.carouselHead}>
                <Text style={[styles.carouselTitle, { backgroundColor: c.surface, color: c.text }]}>
                  {pickedTours.length === 1 ? '1 Tour' : `${pickedTours.length} Touren`}
                </Text>
                <RoundButton variant="surface" icon={X} label="Auswahl schließen" onPress={() => setPicked([])} />
              </View>
              <FlatList
                horizontal
                data={pickedTours}
                keyExtractor={(t) => String(t.id)}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 12, gap: 10 }}
                renderItem={({ item }) => {
                  return (
                    <Pressable onPress={() => router.push(`/tour/${item.id}`)} style={[styles.card, { backgroundColor: c.surface }, shadow]}>
                      <RouteThumb line={item.line} size={64} id={item.id} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <SportSymbol icon={sportById[item.sport]?.icon} size={14} />
                          <Text style={{ fontSize: 12, color: c.muted }} numberOfLines={1}>{dateTime(item.started_at)}</Text>
                        </View>
                        <Text style={{ fontSize: 17, fontWeight: '700', color: c.text }} numberOfLines={1}>{item.name}</Text>
                        <Text style={{ fontSize: 15, color: c.text }}>{duration(item.moving_time)} · {km(item.distance)} · ↗ {meters(item.ascent)}</Text>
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
      <Button
        // über der Karte klein und nicht farbig
        variant={view === 'karte' ? 'surface' : 'primary'}
        icon={view === 'liste' ? MapIcon : List}
        title={view === 'liste' ? 'Kartenansicht' : 'Liste'}
        style={[styles.floating, { bottom: barSpace + FLOAT_GAP }, view === 'karte' && { minHeight: 38, paddingVertical: 6 }, shadow]}
        onPress={() => {
          setPicked([]);
          setView(view === 'liste' ? 'karte' : 'liste');
        }}
      />
      )}

      {!pc && view === 'liste' && scrolled && (
        <RoundButton
          variant="primary"
          icon={ArrowUp}
          label="nach oben"
          style={[styles.toTop, { bottom: barSpace + FLOAT_GAP }, shadow]}
          onPress={() => listRef.current?.scrollToOffset({ offset: 0, animated: true })}
        />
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
      <TourFilterSheets
        open={sheet === 'date' || sheet === 'length' || sheet === 'ascent' || sheet === 'place' ? sheet : null}
        value={filter}
        count={countWith}
        days={tourDays}
        onApply={setFilter}
        onClose={() => setSheet(null)}
      />

      <GpxImportSheet
        visible={sheet === 'import'}
        kind="touren"
        fallbackSport={getLastSport() ?? sports[0]?.id ?? 'wandern'}
        onClose={() => setSheet(null)}
        onDone={() => {
          reload();
          fillMissingPlaces(reload);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  notice: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: radius.m, paddingHorizontal: 14, paddingVertical: 11 },
  clear: { alignSelf: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: radius.m, paddingHorizontal: 14 },
  row: { flexDirection: 'row', gap: 14, paddingVertical: 10, alignItems: 'center' },
  badge: { position: 'absolute', top: 5, left: 5, width: 26, height: 26, borderRadius: 13, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 17, fontWeight: '700' },
  toTop: { position: 'absolute', right: FLOAT_GAP, width: BUTTON_HEIGHT, height: BUTTON_HEIGHT, borderRadius: BUTTON_HEIGHT / 2 },
  floating: { position: 'absolute', alignSelf: 'center', paddingHorizontal: 20 },
  peakPin: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#8A5A2B', borderWidth: 2, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  mapTop: { position: 'absolute', top: 12, left: 12, right: 12, flexDirection: 'row', gap: 10, alignItems: 'center' },
  carouselWrap: { position: 'absolute', left: 0, right: 0, bottom: 16, gap: 8 },
  carouselHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12 },
  carouselTitle: { fontSize: 15, fontWeight: '700', paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, overflow: 'hidden' },
  card: { width: 300, flexDirection: 'row', gap: 12, padding: 10, borderRadius: radius.card, alignItems: 'center' },
});
