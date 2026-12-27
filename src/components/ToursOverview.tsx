import { type CameraRef, GeoJSONSource, Layer, type MapRef, Marker as MapMarker, UserLocation } from '@maplibre/maplibre-react-native';
import { router, useFocusEffect } from 'expo-router';
import { ArrowUp, CarFront, ChevronDown, ChevronLeft, ChevronRight, Copy, Expand, CloudUpload, GalleryHorizontalEnd, List, Map as MapIcon, X } from 'lucide-react-native';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { BottomSheet } from '@/components/BottomSheet';
import { AppMap } from '@/components/AppMap';
import { EmptyState } from '@/components/EmptyState';
import { useTabBarSpace } from '@/components/FloatingTabBar';
import { IS_WEB, usePcLayout } from '@/lib/platform';
import { GpxImportSheet } from '@/components/GpxImportSheet';
import { MapCamera } from '@/components/MapCamera';
import { LocateButton, MapRoundButton, MapTypeButton, PeakButton } from '@/components/MapTypeButton';
import { type PeakArea, PeakLayer } from '@/components/PeakLayer';
import { RouteThumb } from '@/components/RouteThumb';
import { Button, BUTTON_HEIGHT, RoundButton, Segmented } from '@/components/ui';
import { backfillLines, type Collection, getLastSport, getSetting, listCollections, listPeakVisits, listAllTours, listSports, RIDE, setSetting, type Sport, type Tour, toursInCollections } from '@/lib/db';
import { dateTime, duration, km, meters } from '@/lib/format';
import { TourRow } from '@/components/TourRow';
import { useFilterButton } from '@/components/FilterButton';
import { SearchField } from '@/components/SearchField';
import { SportFilterSheet } from '@/components/SportFilterSheet';
import { activeFilters, type ListFilter, ListFilterSheet, NO_LIST_FILTER } from '@/components/TourFilterSheets';
import { findDuplicates } from '@/lib/duplicates';
import { tourMatcher } from '@/lib/tourFilter';
import { fillMissingPlaces, shortPlace } from '@/lib/places';
import { ActiveFilters, Chip } from '@/components/Chip';
import { SportSymbol } from '@/components/SportSymbol';
import { haversine } from '@/lib/geo';
import { boxOf, fitBox } from '@/lib/mapFit';
import type { PeakVisit } from '@/lib/peaks';
import { groupStarts, MAX_SPLIT, splitZoom, type StartGroup, startPlaces } from '@/lib/startGroups';
import { FLOAT_GAP, floatPanel, POINT, radius, shadow, SIDE_WIDTH, useColors } from '@/theme/colors';
import { useMapType } from '@/theme/map';
import { parseSort, sorter, type Sorting, sortText, TOUR_SORTS } from '@/lib/sort';
import { SortButton } from '@/components/SortButton';
import { defaultsVersion, getDefault } from '@/lib/defaults';
import { usePeakSwitch } from '@/lib/peakSwitch';
import { useAppActive } from '@/lib/useAppActive';

/** Abschluss der Tour, bei fehlendem Ende der Start */
const finished = (t: Tour) => t.ended_at ?? t.started_at;

const MAP_MODES = ['Touren', 'Heatmap'] as const;
const NO_PEAKS: PeakVisit[] = [];
/** Höhe einer Tour im Fenster der Karte */
const CARD_HEIGHT = 72;

/** Ausschnitt mit Rand und ganzer Zoomstufe. Bleibt gleich, solange die Karte darin liegt, damit sie nicht bei jeder Bewegung neu zusammenfasst. */
function startArea(prev: PeakArea | null, { zoom: z, bounds: [w, s, e, n] }: PeakArea): PeakArea {
  const zoom = Math.min(MAX_SPLIT, Math.max(0, Math.floor(z)));
  if (prev && prev.zoom === zoom && w >= prev.bounds[0] && s >= prev.bounds[1] && e <= prev.bounds[2] && n <= prev.bounds[3]) return prev;
  const dx = (e - w) / 2;
  const dy = (n - s) / 2;
  return { zoom, bounds: [w - dx, s - dy, e + dx, n + dy] };
}


/** Tourenliste mit Suche/Filter und Kartenansicht (Startpunkte mit Anzahl, wie bei Komoot) */
export function ToursOverview({ header, onChanged }: { /** `count`: z. B. „38 von 713 Touren“ */ header?: (count: { text: string; filtered: boolean }) => ReactNode; onChanged?: () => void }) {
  const appActive = useAppActive();
  const c = useColors();
  const { mapStyle } = useMapType('touren');
  const barSpace = useTabBarSpace();
  const mapRef = useRef<MapRef>(null);
  const cameraRef = useRef<CameraRef>(null);
  const [showMe, setShowMe] = useState(false);
  const listRef = useRef<FlatList<Tour>>(null);
  const [scrolled, setScrolled] = useState(false);
  // Touren im schwebenden Fenster der Karte und die davon ausgewählte
  const [picked, setPicked] = useState<number[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [allTours, setAllTours] = useState<Tour[]>([]);
  // Alles aus dem Filter-Fenster. „Fahrten“ (Bus, Auto) stehen nur in der Liste, wenn der Schalter dafür an ist.
  const [filter, setFilterState] = useState<ListFilter>(NO_LIST_FILTER);
  const setFilter = (f: ListFilter) => {
    unpick();
    setFilterState(f);
  };
  const { rides, cols: colFilter } = filter;
  const tours = useMemo(() => allTours.filter((t) => (t.sport === RIDE) === rides), [allTours, rides]);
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
  const [sheet, setSheet] = useState<'sport' | 'filter' | 'import' | 'picked' | null>(null);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [view, setView] = useState<'liste' | 'karte'>(() => (getDefault('toursView') === 'karte' ? 'karte' : 'liste'));
  // PC-Ansicht: Liste und Karte nebeneinander
  const pc = usePcLayout();
  const win = useWindowDimensions();
  // Höhe des Fensters mit den gewählten Touren, die Kartenknöpfe stehen darüber
  const [windowH, setWindowH] = useState(0);
  const showList = pc || view === 'liste';
  const showMap = pc || view === 'karte';
  const [mapMode, setMapMode] = useState<(typeof MAP_MODES)[number]>(() => (getDefault('toursMapMode') === 'Heatmap' ? 'Heatmap' : 'Touren'));
  const heat = mapMode === 'Heatmap';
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
    const cols = listCollections();
    setCollections(cols);
    // Sammlungen, die es nicht mehr gibt, aus der Auswahl nehmen
    setFilterState((f) => (f.cols.every((id) => cols.some((x) => x.id === id)) ? f : { ...f, cols: f.cols.filter((id) => cols.some((x) => x.id === id)) }));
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
  const shownSel = useMemo(() => {
    const sel = sportSel.filter((id) => usedSports.some((sp) => sp.id === id));
    return sel.length === usedSports.length ? [] : sel;
  }, [sportSel, usedSports]);
  // Bei den Fahrten gilt der Filter nicht
  const activeSel = useMemo(() => (rides ? [] : shownSel), [shownSel, rides]);

  // Gipfel je Tour (für die Liste)
  const peaksByTour = useMemo(() => {
    const m: Record<number, number> = {};
    for (const v of listPeakVisits()) m[v.tour_id] = (m[v.tour_id] ?? 0) + 1;
    return m;
  }, [tours]); // eslint-disable-line react-hooks/exhaustive-deps

  // Suche und Sammlung, darauf wirken die übrigen Filter
  const found = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? tours.filter((t) => t.name.toLowerCase().includes(q) || (t.place ?? '').toLowerCase().includes(q)) : tours;
  }, [tours, query]);
  const searched = useMemo(() => {
    if (colFilter.length === 0) return found;
    const inCol = toursInCollections(colFilter);
    return found.filter((t) => inCol.has(t.id));
  }, [found, colFilter]);
  const matchesExceptSport = useMemo(() => searched.filter(tourMatcher(filter.filter)), [searched, filter.filter]);
  // Anzahl für den Knopf im Filter-Fenster
  const countWith = (f: ListFilter) => {
    const q = query.trim().toLowerCase();
    const inCol = f.cols.length ? toursInCollections(f.cols) : null;
    const fits = tourMatcher(f.filter);
    return allTours.filter((t) =>
      (t.sport === RIDE) === f.rides
      && (f.rides || shownSel.length === 0 || shownSel.includes(t.sport))
      && (!inCol || inCol.has(t.id))
      && (!q || t.name.toLowerCase().includes(q) || (t.place ?? '').toLowerCase().includes(q))
      && fits(t)).length;
  };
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

  // Startplätze, nach Kennung sortiert, damit die Zusammenfassung nicht von der Sortierung der Liste abhängt
  const starts = useMemo(
    () => startPlaces(filtered.filter((t) => t.line).map((t) => {
      const [lon, lat] = JSON.parse(t.line!)[0] as [number, number];
      return { id: t.id, lon, lat };
    }).sort((x, y) => x.id - y.id)),
    [filtered],
  );
  // Ausschnitt der Karte mit Rand und Zoomstufe, für die zusammengefasst ist
  const [area, setArea] = useState<PeakArea | null>(null);
  const zoomRef = useRef(8);
  const groups = useMemo(() => groupStarts(starts, area?.zoom ?? 8), [starts, area?.zoom]);
  const numbers = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: groups.filter((g) => !g.same).map((g) => ({ type: 'Feature', properties: { n: g.ids.length }, geometry: { type: 'Point', coordinates: [g.lon, g.lat] } })),
  }), [groups]);
  // Startplätze im Ausschnitt: eine Tour als Symbol ihrer Sportart, mehrere als Zahl mit Karten-Symbol
  const singles = useMemo(() => {
    if (!area) return [];
    const [w, s, e, n] = area.bounds;
    const sportOf = new Map(filtered.map((t) => [t.id, t.sport]));
    return groups.filter((g) => g.same && g.lon >= w && g.lon <= e && g.lat >= s && g.lat <= n).map((g) => ({ ...g, sport: sportOf.get(g.ids[0]) ?? '' }));
  }, [groups, area, filtered]);

  // Touren im schwebenden Fenster, neueste zuerst. Die Karte zeigt die Strecke der Tour, die gerade im Fenster steht.
  const pickedTours = useMemo(() => {
    const set = new Set(picked);
    return filtered.filter((t) => set.has(t.id)).sort((a, b) => finished(b) - finished(a));
  }, [filtered, picked]);
  const pickedAt = Math.max(0, pickedTours.findIndex((t) => t.id === selected));

  const pickedLines = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: collection.features.filter((f) => selected != null && f.properties!.id === selected && picked.includes(selected)),
  }), [collection, picked, selected]);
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
      // Bei mehreren Touren vom selben Startplatz steht am Start deren Zahl
      return [...(loop ? [] : [pt(b, 'B')]), ...(picked.length > 1 ? [] : [pt(a, 'A')])];
    }),
  }), [pickedLines, picked.length]);

  // Alle gesammelten Gipfel der gefilterten Touren, mit dem Berg-Knopf einzublenden (auch bei Auswahl und Heatmap)
  const peaks = usePeakSwitch('touren');
  const tourPeaks = useMemo(() => {
    if (!showMap || !peaks.on) return NO_PEAKS;
    const ids = new Set(filtered.map((t) => t.id));
    const seen = new Set<number>();
    return listPeakVisits().filter((v) => ids.has(v.tour_id) && !seen.has(v.id) && seen.add(v.id));
  }, [filtered, showMap, peaks.on]);

  // Bereich so wählen, dass alle Startpunkte (mit ihrer Anzahl) zu sehen sind
  const bbox = useMemo<[number, number, number, number] | null>(() => {
    let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
    const src = mapMode === 'Heatmap' ? collection.features.flatMap((f) => (f.geometry as GeoJSON.LineString).coordinates) : starts.map((p) => [p.lon, p.lat]);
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
  const FIT_PADDING = { top: 120, bottom: pc ? 110 : barSpace + 100, left: 50, right: 50 };
  const bboxRef = useRef(bbox);
  bboxRef.current = bbox;
  const showAll = useCallback(() => {
    if (bboxRef.current) cameraRef.current?.fitBounds(bboxRef.current, { padding: FIT_PADDING, duration: 500 });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const hasPick = useRef(false);
  hasPick.current = pickedTours.length > 0;
  // Alles zeigen, wenn die Kartenansicht aufgeht oder ein Filter andere Touren zeigt. Der Wechsel zur Heatmap und
  // das Schließen einer Auswahl lassen den Ausschnitt stehen.
  const shownIds = useMemo(() => starts.map((p) => p.ids.join()).join(';'), [starts]);
  useEffect(() => {
    if (!showMap || hasPick.current) return;
    const t = setTimeout(showAll, 300);
    return () => clearTimeout(t);
  }, [showMap, showAll, shownIds]);

  function unpick() {
    setPicked([]);
    setSelected(null);
  }

  /** Tour auswählen: Strecke zeigen und die Karte darauf ausrichten */
  function select(id: number) {
    setSelected(id);
    const line = collection.features.find((f) => f.properties!.id === id);
    const box = line && boxOf((line.geometry as GeoJSON.LineString).coordinates);
    const padding = { top: 90, bottom: barSpace + FLOAT_GAP + Math.max(windowH, 130) + 40, left: 50, right: 70 };
    if (box) cameraRef.current?.fitBounds(fitBox(box, win, padding), { padding, duration: 600 });
  }

  /** Zahl angetippt: näher heran, bis sie sich teilt. Beim selben Startplatz stehen die Touren im Fenster zum Wischen. */
  function pick(g: StartGroup) {
    if (g.same) {
      const newest = filtered.filter((t) => g.ids.includes(t.id)).reduce((a, t) => (finished(t) > finished(a) ? t : a));
      setPicked(g.ids);
      return select(newest.id);
    }
    unpick();
    const inside = new Set(g.ids);
    const split = splitZoom(starts.filter((p) => inside.has(p.ids[0])), area?.zoom ?? zoomRef.current);
    cameraRef.current?.easeTo({ center: [g.lon, g.lat], zoom: Math.max(split + 0.2, zoomRef.current + 1), duration: 600 });
  }

  // Fenster zum Wischen: Breite einer Tour und die Stelle, an der es steht
  const pagerRef = useRef<FlatList<Tour>>(null);
  const [cardW, setCardW] = useState(0);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (settle.current) clearTimeout(settle.current); }, []);
  /** Beim Wischen erst die Tour nehmen, bei der das Fenster stehen bleibt */
  function onSwipe(x: number) {
    if (settle.current) clearTimeout(settle.current);
    settle.current = setTimeout(() => {
      const t = cardW > 0 ? pickedTours[Math.round(x / cardW)] : undefined;
      if (t && t.id !== selected) select(t.id);
    }, 120);
  }
  function showPicked(i: number, animated = true) {
    const t = pickedTours[i];
    if (!t) return;
    pagerRef.current?.scrollToOffset({ offset: i * cardW, animated });
    select(t.id);
  }

  /** Getippt: nächste Zahl oder nächstes Symbol, sonst Auswahl aufheben */
  function onMapPress(e: { nativeEvent: { lngLat: [number, number] } }) {
    if (heat) return;
    const [lon, lat] = e.nativeEvent.lngLat;
    const perPoint = (78271.517 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoomRef.current;
    let best: StartGroup | null = null;
    let bestD = perPoint * 28;
    for (const g of groups) {
      const d = haversine(lat, lon, g.lat, g.lon);
      if (d < bestD) [bestD, best] = [d, g];
    }
    if (best) pick(best);
    else unpick();
  }

  const sportLabel = shownSel.length === 0 ? 'Alle Sportarten' : shownSel.length === 1 ? sportById[shownSel[0]]?.name ?? 'Sportart' : `${shownSel.length} Sportarten`;
  const word = (n: number) => (rides ? (n === 1 ? 'Fahrt' : 'Fahrten') : n === 1 ? 'Tour' : 'Touren');
  const count = {
    text: filtered.length === tours.length ? `${tours.length.toLocaleString('de-DE')} ${word(tours.length)}` : `${filtered.length.toLocaleString('de-DE')} von ${tours.length.toLocaleString('de-DE')} ${word(tours.length)}`,
    filtered: filtered.length !== tours.length,
  };

  useFilterButton('Touren', () => setSheet('filter'), true);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, flexDirection: pc ? 'row' : 'column' }}>
      {showList && (
        <FlatList
          style={pc ? { width: SIDE_WIDTH, flexGrow: 0 } : undefined}
          ref={listRef}
          onScroll={(e) => {
            // Beim Scrollen kommt neben „Kartenansicht“ der Pfeil nach oben dazu
            const s = e.nativeEvent.contentOffset.y > 250;
            if (s !== scrolled) setScrolled(s);
          }}
          scrollEventThrottle={100}
          data={filtered}
          keyExtractor={(t) => String(t.id)}
          contentContainerStyle={{ padding: 16, paddingBottom: barSpace + 8, gap: 4 }}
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
                  <ChevronRight size={20} color={c.muted} />
                </Pressable>
              )}
              <SearchField value={query} onChange={setQuery} />
              <View style={styles.wide}>
                <Chip wide disabled={rides} label={sportLabel} active={shownSel.length > 0} onPress={() => setSheet('sport')} />
                <SortButton fields={TOUR_SORTS} value={sort} onChange={setSort} />
                <Chip label="Import" icon={<CloudUpload size={15} color={c.text} />} onPress={() => setSheet('import')} />
              </View>
              <ActiveFilters items={activeFilters(filter, collections, setFilter)} />
            </View>
          }
          ListEmptyComponent={
            rides && tours.length === 0
              ? <EmptyState icon={CarFront} title="Keine Fahrten" text="Fahrten mit Bus oder Auto stehen hier und zählen nirgends mit. Wähle dafür beim Aufzeichnen oder beim Bearbeiten einer Tour die Sportart „Fahrt“." />
              : <EmptyState icon={MapIcon} title="Keine Touren gefunden" text={allTours.length > 0 ? 'Zu dieser Suche oder diesen Filtern gibt es keine Tour.' : IS_WEB ? 'Hol deine Touren mit „Mit Handy abgleichen“ vom iPhone, lade eine Sicherung (Einstellungen) oder importiere GPX-Dateien.' : 'Zeichne eine Tour auf oder importiere GPX-Dateien, z. B. aus deinem Komoot-Export.'} />
          }
          renderItem={({ item }) => {
            const n = peaksByTour[item.id];
            return (
              <TourRow
                id={item.id}
                line={item.line}
                icon={sportById[item.sport]?.icon}
                name={item.name}
                rating={item.rating}
                values={[duration(item.moving_time), km(item.distance), `↗ ${meters(item.ascent)}`, n > 0 && `▲ ${n}`]}
                info={[dateTime(item.started_at), shortPlace(item.place)]}
                onPress={() => router.push(`/tour/${item.id}`)}
              />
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
            controlsBottom={barSpace + FLOAT_GAP + (!heat && pickedTours.length > 0 ? windowH + 8 : 0)}
            controls={[
              <PeakButton key="gipfel" peaks={peaks} />,
              <MapRoundButton key="alles" icon={Expand} label="Alle Touren zeigen" onPress={() => { unpick(); showAll(); }} />,
              <LocateButton key="ort" cameraRef={cameraRef} onShow={() => setShowMe(true)} />,
              <MapTypeButton key="typ" scope="touren" />,
            ]}
            onPress={onMapPress as never}
            onMove={(v) => {
              zoomRef.current = v.zoom;
              setArea((prev) => startArea(prev, v));
            }}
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
                <GeoJSONSource id="starts" data={numbers}>
                  <Layer
                    id="starts-circle"
                    type="circle"
                    paint={{
                      'circle-color': c.accent,
                      'circle-radius': ['step', ['get', 'n'], 15, 10, 19, 50, 24],
                      'circle-stroke-color': '#ffffff',
                      'circle-stroke-width': 2.5,
                    }}
                  />
                  <Layer
                    id="starts-count"
                    type="symbol"
                    layout={{
                      'text-field': ['to-string', ['get', 'n']],
                      'text-font': ['Noto Sans Bold'],
                      'text-size': 14,
                      'text-allow-overlap': true,
                      'text-ignore-placement': true,
                    }}
                    paint={{ 'text-color': c.onAccent }}
                  />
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
                {/* Bei der ausgewählten Tour steht dort das „A“ */}
                {singles.filter((g) => g.ids.length > 1 || g.ids[0] !== selected).map((g) => (
                  <MapMarker key={g.key} id={`start${g.ids[0]}`} lngLat={[g.lon, g.lat]} onPress={() => pick(g)}>
                    {g.ids.length === 1 ? (
                      <View style={[styles.single, { backgroundColor: c.accent }]}>
                        <SportSymbol icon={sportById[g.sport]?.icon} size={17} color={c.onAccent} />
                      </View>
                    ) : (
                      <View style={[styles.single, styles.stack, { backgroundColor: c.accent }]}>
                        <Text style={{ fontSize: 15, fontWeight: '800', color: c.onAccent }} allowFontScaling={false}>{g.ids.length}</Text>
                        <GalleryHorizontalEnd size={15} color={c.onAccent} />
                      </View>
                    )}
                  </MapMarker>
                ))}
              </>
            )}
            <PeakLayer mode={peaks.mode} reached={tourPeaks} />
            {showMe && <UserLocation />}
          </AppMap>
          )}
          <View style={styles.mapTop}>
            <View style={{ flex: 1 }}>
              <Segmented
                options={MAP_MODES}
                value={mapMode}
                onChange={(m) => {
                  unpick();
                  setMapMode(m);
                }}
              />
            </View>
          </View>
          {!heat && pickedTours.length > 0 && (
            <View
              style={[styles.window, { bottom: barSpace + FLOAT_GAP, backgroundColor: c.surface }, shadow, pc && styles.pcWindow]}
              onLayout={(e) => setWindowH(Math.round(e.nativeEvent.layout.height))}
            >
              <View style={styles.windowHead}>
                {pickedTours.length === 1 ? (
                  <Text style={{ flex: 1, fontSize: 17, fontWeight: '700', color: c.text }} numberOfLines={1}>Ausgewählte Tour</Text>
                ) : (
                  <>
                    <Pressable hitSlop={10} onPress={() => setSheet('picked')} accessibilityRole="button" accessibilityLabel={`Tour ${pickedAt + 1} von ${pickedTours.length}, alle als Liste`} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <Text style={{ fontSize: 17, fontWeight: '700', color: c.text }}>{pickedAt + 1} von {pickedTours.length}</Text>
                      <ChevronDown size={18} color={c.muted} />
                    </Pressable>
                    <View style={{ flex: 1 }} />
                    {/* Mit der Maus lässt sich nicht wischen */}
                    {IS_WEB && (
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        <RoundButton icon={ChevronLeft} label="Neuere Tour" style={styles.step} disabled={pickedAt === 0} onPress={() => showPicked(pickedAt - 1)} />
                        <RoundButton icon={ChevronRight} label="Ältere Tour" style={styles.step} disabled={pickedAt === pickedTours.length - 1} onPress={() => showPicked(pickedAt + 1)} />
                      </View>
                    )}
                  </>
                )}
                <Pressable hitSlop={10} onPress={unpick} accessibilityLabel="Auswahl schließen">
                  <X size={24} color={c.text} />
                </Pressable>
              </View>
              <View style={{ height: CARD_HEIGHT }} onLayout={(e) => setCardW(Math.round(e.nativeEvent.layout.width))}>
                {cardW > 0 && (
                  <FlatList
                    // Neu bei jeder anderen Zahl, damit das Fenster wieder bei der neuesten Tour beginnt
                    key={`${picked[0]}-${picked.length}`}
                    ref={pagerRef}
                    horizontal
                    pagingEnabled
                    showsHorizontalScrollIndicator={false}
                    data={pickedTours}
                    keyExtractor={(t) => String(t.id)}
                    initialNumToRender={2}
                    windowSize={5}
                    getItemLayout={(_, index) => ({ length: cardW, offset: cardW * index, index })}
                    onScroll={(e) => onSwipe(e.nativeEvent.contentOffset.x)}
                    scrollEventThrottle={50}
                    renderItem={({ item }) => (
                      <Pressable onPress={() => router.push(`/tour/${item.id}`)} accessibilityRole="button" accessibilityLabel={`${item.name} öffnen`} style={[styles.card, { width: cardW }]}>
                        <RouteThumb line={item.line} size={56} id={item.id} />
                        <View style={{ flex: 1, gap: 2 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <SportSymbol icon={sportById[item.sport]?.icon} size={15} />
                            <Text style={{ flex: 1, fontSize: 17, fontWeight: '700', color: c.text }} numberOfLines={1}>{item.name}</Text>
                          </View>
                          <Text style={{ fontSize: 15, color: c.text }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{duration(item.moving_time)} · {km(item.distance)} · ↗ {meters(item.ascent)}</Text>
                          <Text style={{ fontSize: 13, color: c.muted }} numberOfLines={1}>{dateTime(item.started_at)}</Text>
                        </View>
                        <ChevronRight size={22} color={c.muted} />
                      </Pressable>
                    )}
                  />
                )}
              </View>
            </View>
          )}
        </View>
      )}

      {!pc && !(view === 'karte' && !heat && pickedTours.length > 0) && (
      <Button
        icon={view === 'liste' ? MapIcon : List}
        title={view === 'liste' ? 'Kartenansicht' : 'Liste'}
        style={[styles.floating, { bottom: barSpace + FLOAT_GAP }, shadow]}
        onPress={() => {
          unpick();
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
      <ListFilterSheet
        visible={sheet === 'filter'}
        value={filter}
        count={countWith}
        days={tourDays}
        collections={collections}
        onApply={setFilter}
        onClose={() => setSheet(null)}
      />
      {/* Alle Touren vom selben Startplatz, Antippen springt im Fenster dorthin */}
      <BottomSheet visible={sheet === 'picked'} title={`${pickedTours.length} Touren starten hier`} onClose={() => setSheet(null)}>
        {sheet === 'picked' && pickedTours.map((t, i) => (
          <View key={t.id} style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line, borderRadius: radius.m, ...(t.id === selected && { backgroundColor: c.accentSoft }) }}>
            <TourRow
              id={t.id}
              line={t.line}
              icon={sportById[t.sport]?.icon}
              name={t.name}
              rating={t.rating}
              values={[duration(t.moving_time), km(t.distance), `↗ ${meters(t.ascent)}`, peaksByTour[t.id] > 0 && `▲ ${peaksByTour[t.id]}`]}
              info={[dateTime(t.started_at)]}
              onPress={() => {
                setSheet(null);
                showPicked(i, false);
              }}
            />
          </View>
        ))}
      </BottomSheet>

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
  wide: { flexDirection: 'row', gap: 6 },
  toTop: { position: 'absolute', right: FLOAT_GAP, width: BUTTON_HEIGHT, height: BUTTON_HEIGHT, borderRadius: BUTTON_HEIGHT / 2 },
  floating: { position: 'absolute', alignSelf: 'center', paddingHorizontal: 20 },
  mapTop: { position: 'absolute', top: 12, left: 12, right: 12, flexDirection: 'row', gap: 10, alignItems: 'center' },
  // schwebendes Fenster wie auf den anderen Karten
  window: { ...floatPanel, padding: 12, gap: 6 },
  pcWindow: { right: undefined, width: 420, borderRadius: radius.l },
  windowHead: { height: 28, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 4 },
  card: { height: CARD_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 4 },
  step: { width: 28, height: 28, borderRadius: 14 },
  single: { width: 32, height: 32, borderRadius: 16, borderWidth: 2.5, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  stack: { width: 'auto', minWidth: 32, flexDirection: 'row', gap: 4, paddingHorizontal: 8 },
});
