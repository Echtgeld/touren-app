import { type CameraRef, GeoJSONSource, Layer, Marker as MapMarker, UserLocation } from '@maplibre/maplibre-react-native';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, Check, ChevronRight, List, LocateFixed, Map as MapIcon, Plus, Signpost, X } from 'lucide-react-native';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppMap } from '@/components/AppMap';
import { BottomSheet, CheckBox, SheetFooter } from '@/components/BottomSheet';
import { MapCamera } from '@/components/MapCamera';
import { MapRoundButton, MapTypeButton, PeakButton } from '@/components/MapTypeButton';
import { peakLabel, peakNameStyle } from '@/components/PeakLayer';
import { PeakPin } from '@/components/PeakLayer';
import { Chip } from '@/components/Chip';
import { SortButton } from '@/components/SortButton';
import { Button, Segmented } from '@/components/ui';
import { getSetting, listPeakVisits, setSetting } from '@/lib/db';
import { dateLong, km, meters } from '@/lib/format';
import { parseSort, PEAK_SORTS, sorter, type Sorting, sortText } from '@/lib/sort';
import { peakDist, thinPeaks } from '@/lib/peakMap';
import { type Peak, peaksInBounds } from '@/lib/peaks';
import { handPeaks, plannedPeaks, samePeaks } from '@/lib/peakPick';
import { usePeakSwitch } from '@/lib/peakSwitch';
import { summarizePeaks } from '@/lib/peakStats';
import { NO_LOCATION, SCROLLBAR, usePcLayout } from '@/lib/platform';
import { currentPosition, startCenter } from '@/lib/position';
import type { LngLat } from '@/lib/routing';
import { useAppActive } from '@/lib/useAppActive';
import { FLOAT_GAP, floatPanel, MAP_BUTTON, mapTop, radius, shadow, SIDE_WIDTH, useColors } from '@/theme/colors';
import { useMapType } from '@/theme/map';

const SHOW = ['Fehlende', 'Erreichte', 'Alle'] as const;
type Show = (typeof SHOW)[number];
type View_ = { center: LngLat; zoom: number; bounds: [number, number, number, number] };

const LIST_MAX = 60;

/**
 * Karte der Gipfel: welche noch fehlen, welche erreicht sind. Einen oder mehrere auswählen und eine Tour dorthin planen.
 * Aus einer Planung geöffnet (planung=1) sind ihre Gipfel schon angehakt, die Auswahl kommt dann in diese Planung.
 */
export default function PeakMap() {
  const c = useColors();
  const pc = usePcLayout();
  const insets = useSafeAreaInsets();
  const appActive = useAppActive();
  const { planung, mitte } = useLocalSearchParams<{ planung?: string; /** lon,lat,zoom */ mitte?: string }>();
  const adding = planung === '1';
  const { mapStyle } = useMapType('gipfel');
  const cameraRef = useRef<CameraRef>(null);
  const peakSwitch = usePeakSwitch('gipfel');
  const [me, setMe] = useState<LngLat | null>(null);
  const [center, setCenter] = useState<LngLat | null>(null);
  const [view, setView] = useState<View_ | null>(null);
  const [visits, setVisits] = useState(listPeakVisits);
  const [show, setShowState] = useState<Show>(() => SHOW.find((x) => x === getSetting('peakMapShow')) ?? 'Fehlende');
  const [sort, setSortState] = useState(() => parseSort(getSetting('peakMapSort'), PEAK_SORTS));
  const setSort = (s: Sorting) => {
    setSortState(s);
    setSetting('peakMapSort', sortText(s));
  };
  const [picked, setPickedState] = useState<Peak | null>(null);
  // Angehakte Gipfel, auch außerhalb des Ausschnitts
  const [planned] = useState(() => (adding ? plannedPeaks() : { chosen: [], passed: new Set<number>() }));
  const [chosen, setChosen] = useState<Peak[]>(planned.chosen);
  const isChosen = (p: Peak) => chosen.some((x) => x.id === p.id);
  const toggle = (p: Peak) => setChosen((l) => (l.some((x) => x.id === p.id) ? l.filter((x) => x.id !== p.id) : [...l, p]));
  // Ein Gipfel aus der Liste fährt die Karte dorthin. Die Liste behält so lange ihren Ausschnitt und ihre Stelle.
  const [kept, setKept] = useState<View_ | null>(null);
  const scrolled = useRef(0);
  const setPicked = (p: Peak | null) => {
    setPickedState(p);
    if (!p) releaseList();
  };
  function releaseList() {
    setKept(null);
    scrolled.current = 0;
  }
  // Aus einer Planung geht es gleich zur Liste
  const [listOpen, setListOpen] = useState(adding && !pc);
  const [panelH, setPanelH] = useState(170);
  const markerHit = useRef(0);
  const top = mapTop(insets.top);
  // Startansicht. Nach einer Pause der App (die Karte wird neu angelegt) wieder dieselbe Stelle zeigen.
  const from = useMemo(() => (mitte ? mitte.split(',').map(Number) : null), [mitte]);
  const lastView = useRef(view);
  lastView.current = view;
  const start = useMemo(
    () => ({ center: lastView.current?.center ?? center ?? undefined, zoom: lastView.current?.zoom ?? from?.[2] ?? 10.3 }),
    [center, appActive], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const setShow = (v: Show) => {
    setShowState(v);
    setSetting('peakMapShow', v);
    setPicked(null);
  };

  // Nach einer Tour oder einem Abgleich sind vielleicht neue Gipfel dazugekommen
  useFocusEffect(useCallback(() => setVisits(listPeakVisits()), []));

  useEffect(() => {
    const pos = currentPosition();
    pos.then(setMe);
    if (from) setCenter([from[0], from[1]]);
    else startCenter(pos).then(setCenter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reached = useMemo(() => new Map(summarizePeaks(visits).list.map((x) => [x.id, x])), [visits]);
  const places = useMemo(() => {
    const m = new Map<number, Peak>();
    for (const v of visits) if (!m.has(v.id)) m.set(v.id, { id: v.id, lat: v.lat, lon: v.lon, ele: v.ele, name: v.name });
    return [...m.values()];
  }, [visits]);

  // Alles im sichtbaren Ausschnitt, höchste zuerst
  const inView = useCallback((v: View_ | null) => {
    if (!v) return { missing: [], done: [] };
    const [w, s, e, n] = v.bounds;
    return {
      missing: peaksInBounds(v.bounds, Infinity).filter((p) => !reached.has(p.id)),
      done: places.filter((p) => p.lon >= w && p.lon <= e && p.lat >= s && p.lat <= n),
    };
  }, [reached, places]);
  const { missing, done } = useMemo(() => inView(view), [inView, view]);
  const listed = useMemo(() => (kept ? inView(kept) : { missing, done }), [inView, kept, missing, done]);

  const shownMissing = useMemo(() => (show === 'Erreichte' || !view ? [] : thinPeaks(missing, view.zoom)), [missing, show, view]);
  const shownDone = show === 'Fehlende' ? [] : done;

  const missingData = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: shownMissing.map((p, i) => ({
      type: 'Feature',
      // Reihenfolge nach Höhe: Bei Platzmangel behält der höhere Gipfel seinen Namen
      properties: { label: peakSwitch.names ? peakLabel(p) : '', rang: i },
      geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
    })),
  }), [shownMissing, peakSwitch.names]);

  const names = peakNameStyle([0, 0.8]);
  const ref = me ?? (kept ?? view)?.center ?? null;
  const list = useMemo(() => {
    // Gipfel der Planung stehen immer oben, egal was die Karte zeigt
    const inPlan = new Set(planned.chosen.map((p) => p.id));
    const all = [...(show === 'Erreichte' ? [] : listed.missing), ...(show === 'Fehlende' ? [] : listed.done)].filter((p) => !inPlan.has(p.id)).map((p) => ({ p, d: ref ? peakDist(ref, p) : 0 }));
    if (sort.by === 'distanz') all.sort(sorter(sort.dir, (a, b) => a.d - b.d));
    // Gipfel ohne Höhenangabe stehen in beiden Richtungen am Ende
    else all.sort((a, b) => Number(a.p.ele == null) - Number(b.p.ele == null) || sorter<typeof a>(sort.dir, (x, y) => (x.p.ele ?? 0) - (y.p.ele ?? 0))(a, b));
    return { rows: all.slice(0, LIST_MAX), total: all.length };
  }, [listed, show, sort, ref, planned]);

  /** Nächstgelegener gezeigter Gipfel zur getippten Stelle, höchstens 28 Punkte entfernt */
  function onMapPress(at: LngLat) {
    if (Date.now() - markerHit.current < 500 || !view) return;
    const perPoint = (78271.517 * Math.cos((at[1] * Math.PI) / 180)) / 2 ** view.zoom;
    let best: Peak | null = null;
    let bestD = perPoint * 28;
    for (const p of [...shownMissing, ...shownDone]) {
      const d = peakDist(at, p);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    if (best) setPickedState(best);
    else setPicked(null);
  }

  function pickFromList(p: Peak) {
    setListOpen(false);
    setPickedState(p);
    setKept((k) => k ?? view);
    cameraRef.current?.flyTo({ center: [p.lon, p.lat], zoom: Math.max(view?.zoom ?? 13, 13), duration: 700 });
  }

  async function locate() {
    const pos = await currentPosition();
    if (!pos) return Alert.alert('Standort nicht verfügbar', NO_LOCATION);
    setMe(pos);
    cameraRef.current?.flyTo({ center: pos, zoom: 11, duration: 700 });
  }

  const changed = !samePeaks(chosen, planned.chosen);
  /** Die angehakten Gipfel, sonst der gerade gewählte (in einer Planung zusätzlich zu ihren) */
  const wanted = adding ? (!changed && picked && !isChosen(picked) ? [...chosen, picked] : chosen) : chosen.length ? chosen : picked ? [picked] : [];
  const canPlan = adding ? !samePeaks(wanted, planned.chosen) : wanted.length > 0;
  function plan() {
    setListOpen(false);
    if (adding) {
      handPeaks(wanted);
      router.back();
    } else if (wanted.length === 1) {
      const [p] = wanted;
      router.push({ pathname: '/plan/[id]', params: { id: 'neu', ziel: `${p.lon},${p.lat}`, zielName: p.name } });
    } else {
      router.push({ pathname: '/plan/[id]', params: { id: 'neu', gipfel: wanted.map((p) => `${p.lon},${p.lat}`).join(';') } });
    }
  }
  const many = `${chosen.length} Gipfel`;
  const planTitle = adding
    ? !changed ? 'Zur Planung hinzufügen' : planned.chosen.length ? 'Planung aktualisieren' : `${many} zur Planung hinzufügen`
    : chosen.length ? `Tour mit ${many}${chosen.length > 1 ? 'n' : ''} planen` : 'Tour hierher planen';
  // In jedem Zustand an derselben Stelle, ohne Auswahl grau
  const planButton = <Button style={{ flex: 1 }} icon={!adding ? Signpost : changed && planned.chosen.length ? Check : Plus} title={canPlan ? planTitle : adding && planned.chosen.length ? 'Keine Änderung' : 'Gipfel antippen oder anhaken'} disabled={!canPlan} onPress={plan} />;

  const back = <MapRoundButton icon={ArrowLeft} label="Zurück" onPress={() => router.back()} />;
  const filter = <Segmented options={SHOW} value={show} onChange={setShow} />;
  const been = picked ? reached.get(picked.id) : undefined;

  // Ohne Auswahl die Zahlen des Ausschnitts, sonst der Gipfel: gleich viele Zeilen, damit das Fenster gleich hoch bleibt
  const card = (
    <View onLayout={(e) => setPanelH(Math.round(e.nativeEvent.layout.height))} style={[styles.panel, { backgroundColor: c.surface }, shadow, pc && styles.pcPanel]}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>{picked ? picked.name : 'Gipfel in diesem Ausschnitt'}</Text>
          <Text style={{ fontSize: 15, lineHeight: 20, color: c.text }} numberOfLines={1}>
            {picked
              ? [meters(picked.ele), me && `${km(peakDist(me, picked))} von dir entfernt`].filter(Boolean).join(' · ')
              : !view ? ' ' : missing.length + done.length === 0 ? 'Hier sind keine Gipfel hinterlegt' : `${missing.length.toLocaleString('de-DE')} fehlen dir noch`}
          </Text>
          <Pressable disabled={!been} hitSlop={8} onPress={() => been && router.push(`/tour/${been.lastTour}`)} accessibilityRole={been ? 'link' : undefined} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Text style={{ flexShrink: 1, fontSize: 15, lineHeight: 20, color: been ? c.accentText : c.muted }} numberOfLines={1}>
              {picked
                ? been ? `${been.count}× erreicht · zuletzt ${dateLong(been.lastAt)}` : 'Noch nicht erreicht'
                : `${done.length.toLocaleString('de-DE')} hast du schon erreicht`}
            </Text>
            {been && <ChevronRight size={16} color={c.accentText} />}
          </Pressable>
        </View>
        {picked && (
          <Pressable hitSlop={10} onPress={() => setPicked(null)} accessibilityLabel="Auswahl aufheben">
            <X size={24} color={c.text} />
          </Pressable>
        )}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {!pc && <Button style={{ flex: 1 }} icon={List} title={picked ? 'Zur Liste' : 'Als Liste zeigen'} variant="secondary" onPress={() => setListOpen(true)} />}
        {picked ? (
          <Button
            style={[{ flex: 1 }, isChosen(picked) && { backgroundColor: c.accentSoft }]}
            icon={isChosen(picked) ? Check : Plus}
            title={isChosen(picked) ? 'Ausgewählt' : 'Auswählen'}
            variant="secondary"
            onPress={() => toggle(picked)}
          />
        ) : chosen.length > 0 && (
          <Button style={{ flex: 1 }} icon={X} title="Auswahl löschen" variant="secondary" onPress={() => setChosen([])} />
        )}
      </View>
      {!pc && <View style={{ flexDirection: 'row' }}>{planButton}</View>}
    </View>
  );

  const rows = (
    <>
      {planned.chosen.length > 0 && <Text style={[styles.group, { color: c.muted }]}>In der Planung</Text>}
      {[...planned.chosen.map((p) => ({ p, d: ref ? peakDist(ref, p) : 0 })), ...list.rows].map(({ p, d }, i) => {
        const r = reached.get(p.id);
        return (
          <Fragment key={p.id}>
          {i > 0 && i === planned.chosen.length && <Text style={[styles.group, { color: c.muted }]}>Weitere Gipfel</Text>}
          <Pressable onPress={() => pickFromList(p)} style={[styles.row, { borderBottomColor: c.line }]}>
            <PeakPin open={!r} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontSize: 17, fontWeight: '600', color: c.text }} numberOfLines={1}>{p.name}</Text>
              <Text style={{ fontSize: 13, color: c.muted }} numberOfLines={1}>
                {planned.passed.has(p.id) && !planned.chosen.some((x) => x.id === p.id) ? 'An der Route · ' : ''}{me ? `${km(d)} von dir entfernt` : `${km(d)} von der Kartenmitte`}{r ? ` · ${r.count}× erreicht` : ''}
              </Text>
            </View>
            <Text style={{ fontSize: 17, fontWeight: '600', color: c.text }}>{meters(p.ele)}</Text>
            <Pressable hitSlop={{ top: 14, bottom: 14, left: 8, right: 12 }} onPress={() => toggle(p)} accessibilityRole="checkbox" accessibilityLabel={`${p.name} auswählen`} accessibilityState={{ checked: isChosen(p) }}>
              <CheckBox on={isChosen(p)} />
            </Pressable>
          </Pressable>
          </Fragment>
        );
      })}
      <Text style={{ fontSize: 13, lineHeight: 18, color: c.muted, paddingVertical: 12 }}>
        {list.total === 0
          ? 'Keine Gipfel in diesem Ausschnitt. Verschiebe die Karte oder zoome heraus. Enthalten sind Deutschland, Österreich, die Schweiz und Südtirol.'
          : list.total > LIST_MAX
            ? `${LIST_MAX} von ${list.total.toLocaleString('de-DE')} Gipfeln. Zoome näher heran, um die übrigen zu sehen.`
            : 'Die Liste zeigt die Gipfel im Ausschnitt der Karte.'}
      </Text>
    </>
  );
  const sortButton = (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
      <SortButton fields={PEAK_SORTS} value={sort} onChange={setSort} fit />
      {chosen.length > 0 && <Chip fit label="Auswahl löschen" icon={<X size={15} color={c.text} />} onPress={() => setChosen([])} />}
    </View>
  );
  // Aus einer Planung schließt das X gleich alles, zur Karte führt dort der eigene Knopf
  const closeList = () => {
    setListOpen(false);
    if (adding) router.back();
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, flexDirection: pc ? 'row' : 'column' }}>
      {/* Zurück nur über den Pfeil, wie beim Planen */}
      <Stack.Screen options={{ gestureEnabled: false }} />
      <View style={{ flex: 1 }}>
        {center && appActive ? (
          <AppMap
            style={StyleSheet.absoluteFill}
            mapStyle={mapStyle}
            cameraRef={cameraRef}
            controlsTop={top + MAP_BUTTON + 8}
            controlsBottom={FLOAT_GAP + (pc && !picked ? 0 : panelH + 8)}
            controls={[
              <PeakButton key="gipfel" peaks={peakSwitch} />,
              <MapRoundButton key="ort" icon={LocateFixed} label="Mein Standort" onPress={locate} />,
              <MapTypeButton key="typ" scope="gipfel" />,
            ]}
            onRegionDidChange={(e) => {
              const v = e.nativeEvent;
              setView({ center: v.center as LngLat, zoom: v.zoom, bounds: v.bounds as View_['bounds'] });
              // Am PC steht die Liste neben der Karte: Von Hand verschoben, zeigt sie wieder den sichtbaren Ausschnitt
              if (pc && v.userInteraction) releaseList();
            }}
            onPress={(e) => onMapPress(e.nativeEvent.lngLat as LngLat)}
          >
            <MapCamera ref={cameraRef} initialViewState={start} />
            <UserLocation />
            <GeoJSONSource id="fehlende" data={missingData}>
              <Layer id="fehlende-punkt" type="circle" paint={{ 'circle-radius': 6, 'circle-color': '#ffffff', 'circle-stroke-color': '#D9480F', 'circle-stroke-width': 3 }} />
              {names && <Layer id="fehlende-name" {...names} />}
            </GeoJSONSource>
            {shownDone.map((p) => (
              <MapMarker
                key={p.id}
                id={`erreicht${p.id}`}
                lngLat={[p.lon, p.lat]}
                onPress={() => {
                  markerHit.current = Date.now();
                  setPickedState(p);
                }}
              >
                <PeakPin />
              </MapMarker>
            ))}
            {picked && (
              <MapMarker id="gewaehlt" lngLat={[picked.lon, picked.lat]}>
                <View pointerEvents="none" style={styles.ring}><PeakPin open={!been} /></View>
              </MapMarker>
            )}
            {chosen.map((p) => (
              <MapMarker
                key={`a${p.id}`}
                id={`angehakt${p.id}`}
                lngLat={[p.lon, p.lat]}
                onPress={() => {
                  markerHit.current = Date.now();
                  setPickedState(p);
                }}
              >
                <View style={[styles.tick, { backgroundColor: c.accent }]}><Check size={18} color={c.onAccent} strokeWidth={3} /></View>
              </MapMarker>
            ))}
          </AppMap>
        ) : (
          <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', gap: 10 }]}>
            <ActivityIndicator color={c.accent} />
            <Text style={{ fontSize: 15, color: c.muted }}>Standort wird bestimmt …</Text>
          </View>
        )}
        {!pc && (
          <View pointerEvents="box-none" style={[styles.top, { top }]}>
            {back}
            <View style={{ flex: 1 }}>{filter}</View>
            {/* so breit wie der Zurück-Knopf, damit die Leiste mittig steht */}
            <View style={{ width: MAP_BUTTON }} />
          </View>
        )}
        {(!pc || picked) && card}
      </View>

      {pc ? (
        <View style={[styles.side, { backgroundColor: c.surface }, shadow]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            {back}
            <Text style={{ flex: 1, fontSize: 17, fontWeight: '800', color: c.text }} numberOfLines={1}>Gipfel in deiner Nähe</Text>
          </View>
          {filter}
          <Text style={{ fontSize: 15, color: c.text }}>
            {`${missing.length.toLocaleString('de-DE')} fehlen dir noch · ${done.length.toLocaleString('de-DE')} erreicht`}
          </Text>
          {sortButton}
          <ScrollView style={styles.sideList} contentContainerStyle={{ paddingRight: 16 - SCROLLBAR }}>{rows}</ScrollView>
          <View style={{ flexDirection: 'row' }}>{planButton}</View>
        </View>
      ) : (
        <BottomSheet visible={listOpen} title={show === 'Alle' ? 'Alle Gipfel' : `${show} Gipfel`} onClose={closeList}
          fixed={<View style={{ paddingVertical: 6 }}>{sortButton}</View>}
          footer={<SheetFooter>{adding && <Button icon={MapIcon} title="Karte" variant="secondary" onPress={() => setListOpen(false)} />}{planButton}</SheetFooter>}
          scrolled={scrolled}
        >
          {rows}
        </BottomSheet>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { position: 'absolute', left: FLOAT_GAP, right: FLOAT_GAP, flexDirection: 'row', alignItems: 'center', gap: 10 },
  panel: { ...floatPanel, padding: 16, gap: 14 },
  pcPanel: { right: undefined, width: SIDE_WIDTH, borderRadius: radius.l },
  title: { fontSize: 17, lineHeight: 24, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth },
  group: { fontSize: 13, fontWeight: '600', paddingTop: 12, paddingBottom: 2 },
  ring: { padding: 4, borderRadius: 22, borderWidth: 3, borderColor: '#E03131', backgroundColor: 'rgba(255,255,255,0.7)' },
  tick: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  side: { width: SIDE_WIDTH, padding: 16, gap: 14 },
  // Scrollbalken am Rand neben den Höhenangaben
  sideList: { flex: 1, marginRight: -16, ...({ scrollbarGutter: 'stable' } as object) },
});
