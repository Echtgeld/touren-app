import { type CameraRef, GeoJSONSource, Layer, Marker as MapMarker, UserLocation } from '@maplibre/maplibre-react-native';
import { LocateFixed, Map as MapIcon, MapPin, X } from 'lucide-react-native';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppMap } from '@/components/AppMap';
import { BottomSheet, SheetButton, SheetFooter } from '@/components/BottomSheet';
import { Chip, ChipRow } from '@/components/Chip';
import { MapCamera } from '@/components/MapCamera';
import { LocateButton, MapTypeButton, PeakButton } from '@/components/MapTypeButton';
import { type PeakArea, peakArea, PeakLayer } from '@/components/PeakLayer';
import { MonthCalendar } from '@/components/MonthCalendar';
import { PlaceSearch } from '@/components/PlaceSheet';
import { RangeSlider } from '@/components/RangeSlider';
import { KEYBOARD_DONE_ID, KeyboardDoneBar, Segmented } from '@/components/ui';
import { type Box, boxOf } from '@/lib/mapFit';
import { NO_LOCATION } from '@/lib/platform';
import type { PeakVisit } from '@/lib/peaks';
import { usePeakSwitch } from '@/lib/peakSwitch';
import { currentPosition, startCenter } from '@/lib/position';
import type { LngLat } from '@/lib/routing';
import { ASCENT_STOPS, dateRange, DISTANCE_STOPS, NO_FILTER, type PlaceFilter, RADIUS_STOPS, radiusText, type Span, TIME_STOPS, type TourFilter } from '@/lib/tourFilter';
import { radius, useColors } from '@/theme/colors';
import { useMapType } from '@/theme/map';

const NONE: PeakVisit[] = [];

export type FilterSheet = 'date' | 'length' | 'ascent' | 'place';

type SheetProps = {
  value: TourFilter;
  /** Anzahl Touren für den Knopf unten */
  count: (f: TourFilter) => number;
  /** Tage mit Tour (`toDateString`), im Kalender mit einem Punkt */
  days: ReadonlySet<string>;
  onApply: (f: TourFilter) => void;
  onClose: () => void;
};

/** Fenster zu den Filterknöpfen der Tourenliste. Erst „N Touren anzeigen“ übernimmt die Auswahl. */
export function TourFilterSheets({ open, ...props }: SheetProps & { open: FilterSheet | null }) {
  return (
    <>
      <DateSheet visible={open === 'date'} {...props} />
      <LengthSheet visible={open === 'length'} {...props} />
      <AscentSheet visible={open === 'ascent'} {...props} />
      <PlaceFilterSheet visible={open === 'place'} {...props} />
    </>
  );
}

/** Auswahl im offenen Fenster, beim Öffnen mit den geltenden Filtern */
function useDraft(visible: boolean, value: TourFilter) {
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    if (visible) setDraft(value);
  }, [visible, value]);
  return [draft, (p: Partial<TourFilter>) => setDraft((d) => ({ ...d, ...p }))] as const;
}

function FilterWindow({ visible, title, draft, reset, count, onApply, onClose, children }: Omit<SheetProps, 'value' | 'days'> & {
  visible: boolean; title: string; draft: TourFilter; reset: () => void; children: ReactNode;
}) {
  // Nur im offenen Fenster zählen
  const n = visible ? count(draft) : 0;
  return (
    <BottomSheet
      visible={visible}
      title={title}
      onClose={onClose}
      extra={<KeyboardDoneBar />}
      footer={
        <SheetFooter>
          <SheetButton title="Filter zurücksetzen" onPress={reset} />
          <SheetButton primary title={n === 1 ? '1 Tour anzeigen' : `${n.toLocaleString('de-DE')} Touren anzeigen`} onPress={() => { onApply(draft); onClose(); }} />
        </SheetFooter>
      }
    >
      {children}
    </BottomSheet>
  );
}


function DateSheet({ visible, ...props }: SheetProps & { visible: boolean }) {
  const [draft, set] = useDraft(visible, props.value);
  const d = draft.date;
  const range = d && dateRange(d);
  // Der Kalender kennt nur ganze Tage, das Ende des Zeitraums gehört dort dazu
  const last = range && new Date(range.to - 1);
  const shown = range && last ? { from: range.from, to: +new Date(last.getFullYear(), last.getMonth(), last.getDate()) } : null;
  const quick = (kind: 'monat' | 'jahr') => set({ date: d?.kind === kind ? null : kind === 'monat' ? { kind } : { kind } });
  return (
    <FilterWindow visible={visible} title="Zeitraum" draft={draft} reset={() => set({ date: null })} {...props}>
      <View style={{ gap: 14, paddingVertical: 8 }}>
        <ChipRow count={3}>
          <Chip plain label="Dieser Monat" active={d?.kind === 'monat'} onPress={() => quick('monat')} />
          <Chip plain label="Dieses Jahr" active={d?.kind === 'jahr'} onPress={() => quick('jahr')} />
        </ChipRow>
        <MonthCalendar
          value={shown}
          marked={props.days}
          start={d?.kind === 'tage' ? d.to : Date.now()}
          onChange={(v) => set({ date: { kind: 'tage', ...v } })}
        />
        <Hint>Tippe einen Tag an, für einen Zeitraum danach einen zweiten. Punkte zeigen Tage mit Tour.</Hint>
      </View>
    </FilterWindow>
  );
}

function LengthSheet({ visible, ...props }: SheetProps & { visible: boolean }) {
  const [draft, set] = useDraft(visible, props.value);
  const [by, setBy] = useState<'Zeit' | 'Distanz'>('Zeit');
  useEffect(() => {
    if (visible && props.value.distance && !props.value.time) setBy('Distanz');
  }, [visible, props.value]);
  return (
    <FilterWindow visible={visible} title="Dauer" draft={draft} reset={() => set({ time: null, distance: null })} {...props}>
      <View style={{ gap: 14, paddingVertical: 8 }}>
        <Segmented options={['Zeit', 'Distanz'] as const} value={by} onChange={setBy} />
        {by === 'Zeit'
          ? <SpanInput key="zeit" label="Zeit" unit="h" stops={TIME_STOPS} value={draft.time} onChange={(time) => set({ time })} />
          : <SpanInput key="distanz" label="Distanz" unit="km" stops={DISTANCE_STOPS} value={draft.distance} onChange={(distance) => set({ distance })} />}
        <Hint>{by === 'Zeit' ? 'Es zählt die Zeit in Bewegung, ohne Pausen.' : 'Zeit und Distanz lassen sich zusammen einstellen.'}</Hint>
      </View>
    </FilterWindow>
  );
}

function AscentSheet({ visible, ...props }: SheetProps & { visible: boolean }) {
  const [draft, set] = useDraft(visible, props.value);
  return (
    <FilterWindow visible={visible} title="Höhenmeter" draft={draft} reset={() => set({ ascent: null })} {...props}>
      <View style={{ gap: 14, paddingVertical: 8 }}>
        <SpanInput label="Aufstieg" unit="Hm" stops={ASCENT_STOPS} value={draft.ascent} onChange={(ascent) => set({ ascent })} />
        <Hint>Es zählt der Aufstieg der ganzen Tour.</Hint>
      </View>
    </FilterWindow>
  );
}

/** Schieberegler mit zwei Griffen und darunter zwei Felder zum Eintippen */
function SpanInput({ label, unit, stops, value, onChange }: { label: string; unit: string; stops: readonly number[]; value: Span | null; onChange: (v: Span | null) => void }) {
  const v = value ?? { min: 0, max: null };
  const change = (s: Span) => onChange(s.min <= 0 && s.max == null ? null : s);
  return (
    <View style={{ gap: 10 }}>
      <RangeSlider label={label} stops={stops} value={v} onChange={change} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <NumberField label="Von" unit={unit} value={v.min || null} onChange={(n) => change({ min: n ?? 0, max: v.max })} />
        <NumberField label="Bis" unit={unit} value={v.max} onChange={(n) => change({ min: v.min, max: n || null })} />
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
const MAP_PADDING = { top: 24, bottom: 24, left: 24, right: 60 };

function PlaceFilterSheet({ visible, ...props }: SheetProps & { visible: boolean }) {
  const c = useColors();
  const { mapStyle } = useMapType('touren');
  const [draft, set] = useDraft(visible, props.value);
  const p = draft.place;
  // Karte statt Suche, auch solange noch kein Ort gewählt ist
  const [onMap, setOnMap] = useState(false);
  const [near, setNear] = useState<LngLat | null>(null);
  const [showMe, setShowMe] = useState(false);
  const peaks = usePeakSwitch('auswahl');
  const [area, setArea] = useState<PeakArea | null>(null);
  const cameraRef = useRef<CameraRef>(null);
  useEffect(() => {
    if (!visible) return;
    setOnMap(false);
    startCenter(Promise.resolve(null)).then(setNear);
  }, [visible]);

  const choose = (name: string, [lon, lat]: LngLat) => set({ place: { name, lon, lat, radius: p?.radius ?? START_RADIUS } });
  async function here() {
    const pos = await currentPosition();
    if (!pos) return Alert.alert('Standort nicht verfügbar', NO_LOCATION);
    choose('Mein Standort', pos);
  }

  const circle = useMemo(() => p && circleOf(p), [p]);
  const box = useMemo<Box | null>(() => circle && boxOf(circle.geometry.coordinates[0]), [circle]);
  useEffect(() => {
    if (box) cameraRef.current?.fitBounds(box, { padding: MAP_PADDING, duration: 400 });
  }, [box]);

  const place: PlaceFilter | null = p;
  return (
    <FilterWindow visible={visible} title="Ort" draft={draft} reset={() => { set({ place: null }); setOnMap(false); }} {...props}>
      {/* gleiche Höhe mit Suche und mit Karte */}
      <View style={{ minHeight: 440, gap: 12, paddingVertical: 8 }}>
        {!place && !onMap ? (
          <PlaceSearch
            quiet
            near={near}
            quick={[
              { key: 'hier', icon: LocateFixed, name: 'Mein Standort', detail: '', onPress: here },
              { key: 'karte', icon: MapIcon, name: 'Auf der Karte auswählen', detail: '', onPress: () => setOnMap(true) },
            ]}
            onPick={(x) => choose(x.name, [x.lon, x.lat])}
          />
        ) : (
          <>
            <View style={[styles.field, { backgroundColor: c.surface2 }]}>
              <MapPin size={18} color={c.accent} />
              <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: place ? c.text : c.muted }} numberOfLines={1}>{place?.name ?? 'Tippe auf die Karte'}</Text>
              <Pressable hitSlop={10} accessibilityLabel="Ort entfernen" onPress={() => { set({ place: null }); setOnMap(false); }}>
                <X size={18} color={c.muted} />
              </Pressable>
            </View>
            <View style={styles.map}>
              {(near || box) && (
                <AppMap
                  style={StyleSheet.absoluteFill}
                  mapStyle={mapStyle}
                  cameraRef={cameraRef}
                  onRegionDidChange={(e) => setArea((prev) => peakArea(prev, e.nativeEvent.bounds as PeakArea['bounds'], e.nativeEvent.zoom))}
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
                onChange={(v) => place && set({ place: { ...place, radius: v.max ?? START_RADIUS } })}
              />
            </View>
          </>
        )}
        <Hint>Touren, die innerhalb des gewählten Radius (Luftlinie) starten.</Hint>
      </View>
    </FilterWindow>
  );
}

function Hint({ children }: { children: string }) {
  const c = useColors();
  return <Text style={{ fontSize: 13, lineHeight: 18, color: c.muted }}>{children}</Text>;
}

/** Ist außer Suche, Sportart und Sammlung etwas gefiltert? */
export const isFiltered = (f: TourFilter) => Object.keys(NO_FILTER).some((k) => f[k as keyof TourFilter] != null);

const styles = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, borderRadius: radius.m, paddingHorizontal: 14 },
  map: { height: 250, borderRadius: radius.m, overflow: 'hidden' },
});
