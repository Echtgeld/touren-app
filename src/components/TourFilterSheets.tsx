import { type CameraRef, GeoJSONSource, Layer, Marker as MapMarker, UserLocation } from '@maplibre/maplibre-react-native';
import { ChevronLeft, ChevronRight, FolderHeart, LocateFixed, Map as MapIcon, MapPin, X } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, PanResponder, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { AppMap } from '@/components/AppMap';
import { BottomSheet, CheckBox, SheetButton, SheetFooter, SheetRow } from '@/components/BottomSheet';
import { type ActiveFilter, Chip, CHIP_HEIGHT } from '@/components/Chip';
import { collectionLabel } from '@/components/CollectionFilterSheet';
import { MapCamera } from '@/components/MapCamera';
import { LocateButton, MapTypeButton, PeakButton } from '@/components/MapTypeButton';
import { type PeakArea, peakArea, PeakLayer } from '@/components/PeakLayer';
import { MonthCalendar } from '@/components/MonthCalendar';
import { PlaceSearch } from '@/components/PlaceSheet';
import { RangeSlider } from '@/components/RangeSlider';
import { KEYBOARD_DONE_ID, KeyboardDoneBar, RoundButton } from '@/components/ui';
import { type Box, boxOf } from '@/lib/mapFit';
import type { Collection } from '@/lib/db';
import { NO_LOCATION, SWITCH } from '@/lib/platform';
import type { PeakVisit } from '@/lib/peaks';
import { usePeakSwitch } from '@/lib/peakSwitch';
import { currentPosition, startCenter } from '@/lib/position';
import type { LngLat } from '@/lib/routing';
import { CLIMB_STOPS, type DateFilter, dateRange, de, DISTANCE_STOPS, type Filterable, filterLabels, NO_FILTER, periodStart, peakStops, periodText, type PlaceFilter, RADIUS_STOPS, radiusText, type Span, stopsFor, TIME_STOPS, type TourFilter } from '@/lib/tourFilter';
import { radius, useColors } from '@/theme/colors';
import { useMapType } from '@/theme/map';

const NONE: PeakVisit[] = [];

/** Alle Filter des Fensters. `status` gibt es nur bei Planungen, `cols` und `rides` nur bei Touren. */
export type ListFilter = { filter: TourFilter; cols: number[]; rides: boolean; status: PlanStatus };
export type PlanStatus = 'alle' | 'offen' | 'gemacht';
export const NO_LIST_FILTER: ListFilter = { filter: NO_FILTER, cols: [], rides: false, status: 'alle' };

type Page = 'status' | keyof TourFilter | 'cols';
const TITLE: Record<Page, string> = { status: 'Status', date: 'Zeitraum', time: 'Dauer', distance: 'Distanz', ascent: 'Bergauf', descent: 'Bergab', peaks: 'Anzahl Gipfel', place: 'Ort', cols: 'Sammlungen' };
const STATUS: { id: PlanStatus; label: string }[] = [{ id: 'alle', label: 'Alle' }, { id: 'offen', label: 'Offen' }, { id: 'gemacht', label: 'Gemacht' }];
const NO_DAYS: ReadonlySet<string> = new Set();

/** Beschriftung aller eingeschalteten Filter in der Reihenfolge des Fensters, null = nicht gefiltert */
function labelsOf(v: ListFilter, collections: Collection[]): Record<Page, string | null> {
  return {
    status: v.status === 'alle' ? null : STATUS.find((x) => x.id === v.status)!.label,
    ...filterLabels(v.filter),
    cols: v.cols.length ? collectionLabel(v.cols, collections) : null,
  };
}

/** Eingeschaltete Filter für die Zeile über der Liste, jeder einzeln zu entfernen */
export function activeFilters(v: ListFilter, collections: Collection[], onChange: (v: ListFilter) => void): ActiveFilter[] {
  const labels = labelsOf(v, collections);
  const list = (Object.keys(labels) as Page[]).flatMap((page) => (labels[page] ? [{ key: page as string, label: labels[page], onRemove: () => onChange(without(v, page)) }] : []));
  if (v.rides) list.push({ key: 'rides', label: 'Fahrten', onRemove: () => onChange({ ...v, rides: false }) });
  return list;
}

function without(v: ListFilter, page: Page): ListFilter {
  if (page === 'status') return { ...v, status: 'alle' };
  if (page === 'cols') return { ...v, cols: [] };
  return { ...v, filter: { ...v.filter, [page]: null } };
}

/**
 * Filter-Fenster hinter den drei Punkten von „Touren“ und „Planen“: eine Zeile je Filter, Antippen öffnet ihn im selben Fenster.
 * Erst der Knopf mit der Anzahl übernimmt die Auswahl.
 */
export function ListFilterSheet({ visible, plans, value, count, pool, days = NO_DAYS, collections = [], onApply, onClose }: {
  visible: boolean;
  /** Planungen statt Touren */
  plans?: boolean;
  value: ListFilter;
  count: (v: ListFilter) => number;
  /** Alle Touren oder Planungen der gewählten Sportarten. Ihr kleinster und größter Wert sind die Enden der Schieberegler. */
  pool: (v: ListFilter) => Filterable[];
  /** Tage mit Tour (`toDateString`), im Kalender mit einem Punkt */
  days?: ReadonlySet<string>;
  collections?: Collection[];
  onApply: (v: ListFilter) => void;
  onClose: () => void;
}) {
  const c = useColors();
  const [draft, setDraft] = useState(value);
  const [page, setPage] = useState<Page | null>(null);
  useEffect(() => {
    if (!visible) return;
    setDraft(value);
    setPage(null);
  }, [visible, value]);
  const set = (p: Partial<TourFilter>) => setDraft((d) => ({ ...d, filter: { ...d.filter, ...p } }));
  const f = draft.filter;
  const labels = labelsOf(draft, collections);
  const pages: Page[] = plans ? ['status', 'time', 'distance', 'ascent', 'descent', 'peaks', 'place'] : ['date', 'time', 'distance', 'ascent', 'descent', 'peaks', 'place', ...(collections.length ? ['cols' as const] : [])];
  // Nur im offenen Fenster zählen
  const n = visible ? count(draft) : 0;
  const word = plans ? (n === 1 ? 'Planung' : 'Planungen') : draft.rides ? (n === 1 ? 'Fahrt' : 'Fahrten') : n === 1 ? 'Tour' : 'Touren';
  const own = useMemo(() => (visible ? pool(draft) : []), [visible, draft.rides]); // eslint-disable-line react-hooks/exhaustive-deps
  const things = plans ? 'Planungen' : draft.rides ? 'Fahrten' : 'Touren';
  const ends = `Links und rechts stehen der kleinste und der größte Wert deiner ${things}.`;

  return (
    <BottomSheet
      visible={visible}
      title={page ? TITLE[page] : 'Filter'}
      onClose={onClose}
      onBack={page ? () => setPage(null) : undefined}
      extra={<KeyboardDoneBar />}
      footer={
        <SheetFooter>
          <SheetButton title={page ? 'Zurücksetzen' : 'Alle zurücksetzen'} onPress={() => setDraft(page ? without(draft, page) : NO_LIST_FILTER)} />
          <SheetButton primary title={`${n.toLocaleString('de-DE')} ${word} anzeigen`} onPress={() => { onApply(draft); onClose(); }} />
        </SheetFooter>
      }
    >
      {!page && pages.map((x) => (
        <SheetRow
          key={x}
          label={TITLE[x]}
          onPress={() => setPage(x)}
          right={
            <View style={{ flexShrink: 1, maxWidth: '65%', flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={{ flexShrink: 1, fontSize: 15, color: labels[x] ? c.accentText : c.muted }} numberOfLines={1}>{labels[x] ?? 'Alle'}</Text>
              <ChevronRight size={20} color={c.muted} />
            </View>
          }
        />
      ))}
      {!page && !plans && (
        <SheetRow
          label="Fahrten zeigen"
          right={<Switch {...SWITCH} value={draft.rides} onValueChange={(rides) => setDraft((d) => ({ ...d, rides }))} trackColor={{ true: c.accent, false: c.line }} accessibilityLabel="Fahrten zeigen" />}
        />
      )}
      {page === 'status' && STATUS.map((x) => (
        <SheetRow key={x.id} label={x.label} selected={draft.status === x.id} onPress={() => setDraft((d) => ({ ...d, status: x.id }))} />
      ))}
      {page === 'cols' && collections.map((x) => (
        <SheetRow
          key={x.id}
          icon={<FolderHeart size={22} color={c.text} />}
          label={`${x.name} (${x.count})`}
          onPress={() => setDraft((d) => ({ ...d, cols: d.cols.includes(x.id) ? d.cols.filter((i) => i !== x.id) : [...d.cols, x.id] }))}
          right={<CheckBox on={draft.cols.includes(x.id)} />}
        />
      ))}
      {page === 'date' && <DatePage value={f.date} days={days} onChange={(date) => set({ date })} />}
      {page === 'time' && (
        <View style={styles.page}>
          <SpanInput label="Dauer" unit="h" stops={stopsFor(own.map((t) => t.moving_time / 3600), TIME_STOPS, 0.1)} value={f.time} onChange={(time) => set({ time })} />
          <Hint>{`${plans ? 'Es zählt die Zeit, die in der Liste zuerst steht.' : 'Es zählt die Zeit in Bewegung, ohne Pausen.'} ${ends}`}</Hint>
        </View>
      )}
      {page === 'distance' && (
        <View style={styles.page}>
          <SpanInput label="Distanz" unit="km" stops={stopsFor(own.map((t) => t.distance / 1000), DISTANCE_STOPS, 0.1)} value={f.distance} onChange={(distance) => set({ distance })} />
          <Hint>{ends}</Hint>
        </View>
      )}
      {(page === 'ascent' || page === 'descent') && (
        <View style={styles.page}>
          <SpanInput key={page} label={TITLE[page]} unit="hm" stops={stopsFor(own.map((t) => t[page]), CLIMB_STOPS, 1)} value={f[page]} onChange={(v) => set({ [page]: v })} />
          <Hint>{ends}</Hint>
        </View>
      )}
      {page === 'peaks' && (
        <View style={styles.page}>
          <SpanInput exact label="Anzahl Gipfel" unit="Gipfel" stops={peakStops(own.map((t) => t.peaks))} value={f.peaks} onChange={(peaks) => set({ peaks })} />
          <Hint>{`Rechts steht die größte Anzahl deiner ${things}. Von 0 bis 0 zeigt ${things} ohne Gipfel.`}</Hint>
        </View>
      )}
      {page === 'place' && <PlacePage plans={plans} value={f.place} onChange={(place) => set({ place })} />}
    </BottomSheet>
  );
}

/** Seitlich wischen: nach rechts zurück, nach links weiter */
function useSideSwipe(onBack: () => void, onNext: () => void) {
  const now = useRef({ onBack, onNext });
  now.current = { onBack, onNext };
  const [pan] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > 1.5 * Math.abs(g.dy),
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_, g) => {
        if (Math.abs(g.dx) > 24) (g.dx > 0 ? now.current.onBack : now.current.onNext)();
      },
    }),
  );
  return pan.panHandlers;
}

function DatePage({ value: d, days, onChange }: { value: DateFilter | null; days: ReadonlySet<string>; onChange: (d: DateFilter | null) => void }) {
  const c = useColors();
  const range = d && dateRange(d);
  // Der Kalender kennt nur ganze Tage, das Ende des Zeitraums gehört dort dazu
  const last = range && new Date(range.to - 1);
  const shown = range && last ? { from: range.from, to: +new Date(last.getFullYear(), last.getMonth(), last.getDate()) } : null;
  // Monate und Jahre mit Tour. Leere werden beim Blättern übersprungen.
  const filled = useMemo(() => {
    const times = [...days].map((x) => +new Date(x));
    const starts = (kind: 'monat' | 'jahr') => [...new Set(times.map((t) => periodStart(kind, t)))].sort((a, b) => a - b);
    return { monat: starts('monat'), jahr: starts('jahr') };
  }, [days]);
  const paged = d?.kind === 'monat' || d?.kind === 'jahr' ? d : null;
  const before = paged && filled[paged.kind].findLast((t) => t < paged.at);
  const after = paged && filled[paged.kind].find((t) => t > paged.at);
  const go = (at?: number | null) => paged && at != null && onChange({ kind: paged.kind, at });
  const swipe = useSideSwipe(() => go(before), () => go(after));
  const period = (kind: 'monat' | 'jahr', now: string, other: string) => {
    const at = periodStart(kind, Date.now());
    const isNow = d?.kind === kind && d.at === at;
    return <Chip fill plain label={d?.kind === kind && !isNow ? other : now} active={d?.kind === kind} onPress={() => onChange(isNow ? null : { kind, at })} />;
  };
  // Der Kalender springt mit: im gewählten Jahr zum letzten Monat mit Tour
  const month = paged?.kind === 'monat' ? paged.at : paged && range ? filled.monat.findLast((t) => t >= range.from && t < range.to) ?? paged.at : d?.kind === 'tage' ? d.to : Date.now();
  return (
    <View style={styles.page}>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {period('monat', 'Dieser Monat', 'Monat')}
        {period('jahr', 'Dieses Jahr', 'Jahr')}
        <Chip fill plain label="Letzte 12 Monate" active={d?.kind === 'zwoelf'} onPress={() => onChange(d?.kind === 'zwoelf' ? null : { kind: 'zwoelf' })} />
      </View>
      {/* Immer da, damit das Fenster beim Umschalten gleich hoch bleibt */}
      <View {...swipe} style={[styles.period, { backgroundColor: c.surface2 }]}>
        {paged && <RoundButton icon={ChevronLeft} variant="surface" style={styles.step} label={paged.kind === 'monat' ? 'Voriger Monat mit Tour' : 'Voriges Jahr mit Tour'} disabled={before == null} onPress={() => go(before)} />}
        <Text style={{ flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '700', color: d ? c.text : c.muted }} numberOfLines={1}>
          {!d ? 'Alle Zeiträume' : d.kind === 'tage' ? filterLabels({ ...NO_FILTER, date: d }).date : periodText(d)}
        </Text>
        {paged && <RoundButton icon={ChevronRight} variant="surface" style={styles.step} label={paged.kind === 'monat' ? 'Nächster Monat mit Tour' : 'Nächstes Jahr mit Tour'} disabled={after == null} onPress={() => go(after)} />}
      </View>
      <MonthCalendar key={paged ? month : 'frei'} value={shown} marked={days} start={month} onChange={(v) => onChange({ kind: 'tage', ...v })} />
      <Hint>Tippe einen Tag an, für einen Zeitraum danach einen zweiten. Punkte zeigen Tage mit Tour.</Hint>
    </View>
  );
}

/** Schieberegler mit zwei Griffen vom kleinsten bis zum größten Wert, darunter zwei Felder zum Eintippen */
function SpanInput({ label, unit, exact, stops, value, onChange }: { label: string; unit: string; /** ganze Zahlen, von und bis dürfen gleich sein */ exact?: boolean; stops: readonly number[]; value: Span | null; onChange: (v: Span | null) => void }) {
  const c = useColors();
  const v = value ?? { min: 0, max: null };
  // Ganz links und ganz rechts heißt: keine Grenze
  const change = (s: Span) => {
    const next = { min: s.min <= stops[0] ? 0 : s.min, max: s.max != null && s.max >= stops[stops.length - 1] ? null : s.max };
    onChange(next.min === 0 && next.max == null ? null : next);
  };
  const end = { fontSize: 13, color: c.muted };
  return (
    <View style={{ gap: 10 }}>
      <View>
        <RangeSlider exact={exact} label={label} stops={stops} value={v} onChange={change} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4 }}>
          <Text style={end}>{`${de(stops[0])} ${unit}`}</Text>
          <Text style={end}>{`${de(stops[stops.length - 1])} ${unit}`}</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <NumberField label="Von" unit={unit} value={v.min || null} onChange={(n) => change({ min: n ?? 0, max: v.max })} />
        <NumberField label="Bis" unit={unit} value={v.max} onChange={(n) => change({ min: v.min, max: exact ? n : n || null })} />
      </View>
    </View>
  );
}

const show = (n: number | null) => (n == null ? '' : String(n).replace('.', ','));

function NumberField({ label, unit, value, onChange }: { label: string; unit: string; value: number | null; onChange: (n: number | null) => void }) {
  const c = useColors();
  // Beim Tippen steht der eigene Text da („1,“ ist noch keine Zahl), danach wieder der Wert
  const [text, setText] = useState<string | null>(null);
  const type = (t: string) => {
    const clean = t.replace(/[^0-9.,]/g, '');
    setText(clean);
    const n = Number(clean.replace(',', '.'));
    onChange(clean && Number.isFinite(n) ? n : null);
  };
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <Text style={{ fontSize: 13, color: c.muted }}>{label}</Text>
      <View style={[styles.field, { backgroundColor: c.surface2 }]}>
        <TextInput
          value={text ?? show(value)}
          onChangeText={type}
          onBlur={() => setText(null)}
          keyboardType="decimal-pad"
          inputAccessoryViewID={KEYBOARD_DONE_ID}
          placeholder="beliebig"
          placeholderTextColor={c.muted}
          accessibilityLabel={`${label} (${unit})`}
          style={{ flex: 1, minWidth: 0, fontSize: 17, color: c.text, paddingVertical: 0 }}
        />
        <Text style={{ fontSize: 15, color: c.muted }}>{unit}</Text>
      </View>
    </View>
  );
}

/** Kreis mit dem Umkreis als Fläche auf der Karte */
function circleOf(p: { lon: number; lat: number; radius: number }): GeoJSON.Feature<GeoJSON.Polygon> {
  const k = Math.cos((p.lat * Math.PI) / 180) * 111_320;
  const ring = Array.from({ length: 65 }, (_, i) => {
    const a = (i / 64) * 2 * Math.PI;
    return [p.lon + (Math.cos(a) * p.radius) / k, p.lat + (Math.sin(a) * p.radius) / 110_574];
  });
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
}

const START_RADIUS = 500;
const PLACE_FIRST = 'Wähle zuerst einen Ort, danach stellst du den Radius ein.';
const MAP_PADDING = { top: 24, bottom: 24, left: 24, right: 60 };

function PlacePage({ plans, value: place, onChange }: { plans?: boolean; value: PlaceFilter | null; onChange: (p: PlaceFilter | null) => void }) {
  const c = useColors();
  const { mapStyle } = useMapType('touren');
  // Karte statt Suche, auch solange noch kein Ort gewählt ist
  const [onMap, setOnMap] = useState(false);
  const [near, setNear] = useState<LngLat | null>(null);
  const [showMe, setShowMe] = useState(false);
  const peaks = usePeakSwitch('auswahl');
  const [area, setArea] = useState<PeakArea | null>(null);
  const cameraRef = useRef<CameraRef>(null);
  useEffect(() => {
    startCenter(Promise.resolve(null)).then(setNear);
  }, []);

  const choose = (name: string, [lon, lat]: LngLat) => onChange({ name, lon, lat, radius: place?.radius ?? START_RADIUS });
  async function here() {
    const pos = await currentPosition();
    if (!pos) return Alert.alert('Standort nicht verfügbar', NO_LOCATION);
    choose('Mein Standort', pos);
  }

  const circle = useMemo(() => place && circleOf(place), [place]);
  const box = useMemo<Box | null>(() => circle && boxOf(circle.geometry.coordinates[0]), [circle]);
  useEffect(() => {
    if (box) cameraRef.current?.fitBounds(box, { padding: MAP_PADDING, duration: 400 });
  }, [box]);

  return (
      // gleiche Höhe mit Suche und mit Karte
      <View style={{ minHeight: 440, gap: 12, paddingVertical: 8 }}>
        {!place && !onMap ? (
          <PlaceSearch
            quiet
            near={near}
            hint={PLACE_FIRST}
            quick={[
              { key: 'hier', icon: LocateFixed, name: 'Mein Standort', detail: '', onPress: here },
              { key: 'karte', icon: MapIcon, name: 'Auf der Karte auswählen', detail: '', onPress: () => setOnMap(true) },
            ]}
            onPick={(x) => choose(x.name, [x.lon, x.lat])}
          />
        ) : (
          <>
            <View style={[styles.field, styles.place, { backgroundColor: c.surface2 }]}>
              <MapPin size={18} color={c.accent} />
              <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: place ? c.text : c.muted }} numberOfLines={1}>{place?.name ?? 'Tippe auf die Karte'}</Text>
              <Pressable hitSlop={10} accessibilityLabel="Ort entfernen" onPress={() => { onChange(null); setOnMap(false); }}>
                <X size={18} color={c.muted} />
              </Pressable>
            </View>
            <View style={styles.map}>
              {(near || box) && (
                <AppMap
                  style={StyleSheet.absoluteFill}
                  mapStyle={mapStyle}
                  cameraRef={cameraRef}
                  onRegionDidChange={(e) => {
                    // Vorher auslesen: Am iPhone ist e.nativeEvent schon leer, wenn setArea rechnet
                    const { bounds, zoom } = e.nativeEvent;
                    setArea((prev) => peakArea(prev, bounds as PeakArea['bounds'], zoom));
                  }}
                  controls={[
                    <PeakButton key="gipfel" peaks={peaks} />,
                    <LocateButton key="ort" cameraRef={cameraRef} onShow={() => setShowMe(true)} />,
                    <MapTypeButton key="typ" scope="touren" />,
                  ]}
                  onPress={(e) => choose('Punkt auf der Karte', e.nativeEvent.lngLat as LngLat)}
                >
                  <MapCamera ref={cameraRef} initialViewState={box ? { bounds: box, padding: MAP_PADDING } : { center: near!, zoom: 11 }} />
                  {circle && (
                    <GeoJSONSource id="umkreis" data={circle}>
                      <Layer id="umkreis-flaeche" type="fill" paint={{ 'fill-color': '#7048E8', 'fill-opacity': 0.18 }} />
                      <Layer id="umkreis-rand" type="line" paint={{ 'line-color': '#7048E8', 'line-width': 2 }} />
                    </GeoJSONSource>
                  )}
                  <PeakLayer mode={peaks.mode} area={area} reached={NONE} />
                  {showMe && <UserLocation />}
                  {place && (
                    <MapMarker id="ort" lngLat={[place.lon, place.lat]} anchor="bottom">
                      <MapPin size={34} color="#E03131" fill="#E03131" strokeWidth={1.5} />
                    </MapMarker>
                  )}
                </AppMap>
              )}
            </View>
            <View style={{ opacity: place ? 1 : 0.4 }} pointerEvents={place ? 'auto' : 'none'}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
                <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: c.text }}>Radius</Text>
                <Text style={{ fontSize: 17, fontWeight: '700', color: c.text }}>{radiusText(place?.radius ?? START_RADIUS)}</Text>
              </View>
              <RangeSlider
                single
                label="Radius"
                stops={RADIUS_STOPS}
                value={{ min: 0, max: place?.radius ?? START_RADIUS }}
                onChange={(v) => place && onChange({ ...place, radius: v.max ?? START_RADIUS })}
              />
            </View>
          </>
        )}
        {(place || onMap) && <Hint>{place ? `${plans ? 'Planungen' : 'Touren'}, die innerhalb des gewählten Radius starten.` : PLACE_FIRST}</Hint>}
      </View>
  );
}

function Hint({ children }: { children: string }) {
  const c = useColors();
  return <Text style={{ fontSize: 13, lineHeight: 18, color: c.muted }}>{children}</Text>;
}

const styles = StyleSheet.create({
  page: { gap: 14, paddingVertical: 8 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, borderRadius: radius.l, paddingHorizontal: 14 },
  // wie das Suchfeld, das vorher an dieser Stelle steht
  place: { height: CHIP_HEIGHT, borderRadius: CHIP_HEIGHT / 2 },
  period: { flexDirection: 'row', alignItems: 'center', height: 44, borderRadius: 22, paddingHorizontal: 6 },
  step: { width: 32, height: 32, borderRadius: 16 },
  map: { height: 250, borderRadius: radius.m, overflow: 'hidden' },
});
