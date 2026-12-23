import { Camera, type CameraRef, GeoJSONSource, Layer, Marker as MapMarker, UserLocation } from '@maplibre/maplibre-react-native';
import { router, useFocusEffect } from 'expo-router';
import { ArrowLeft, List, LocateFixed, Mountain, Navigation, Signpost, X } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppMap } from '@/components/AppMap';
import { BottomSheet } from '@/components/BottomSheet';
import { MapRoundButton, MapTypeButton } from '@/components/MapTypeButton';
import { Segmented } from '@/components/ui';
import { getSetting, listPeakVisits, setSetting } from '@/lib/db';
import { dateLong, km, meters } from '@/lib/format';
import { peakDist, thinPeaks } from '@/lib/peakMap';
import { type Peak, peaksInBounds } from '@/lib/peaks';
import { summarizePeaks } from '@/lib/peakStats';
import { NO_LOCATION, SCROLLBAR, usePcLayout } from '@/lib/platform';
import { currentPosition, startCenter } from '@/lib/position';
import type { LngLat } from '@/lib/routing';
import { useAppActive } from '@/lib/useAppActive';
import { FLOAT_GAP, floatPanel, MAP_BUTTON, radius, shadow, useColors } from '@/theme/colors';
import { useMapType } from '@/theme/map';

const SHOW = ['Fehlende', 'Erreichte', 'Alle'] as const;
type Show = (typeof SHOW)[number];
const SORT = ['Nächste zuerst', 'Höchste zuerst'] as const;
type Sort = (typeof SORT)[number];
type View_ = { center: LngLat; zoom: number; bounds: [number, number, number, number] };

const LIST_MAX = 60;
const PEAK_BROWN = '#8A5A2B';

/** Karte der Gipfel: welche noch fehlen, welche erreicht sind. Antippen und gleich eine Tour dorthin planen. */
export default function PeakMap() {
  const c = useColors();
  const pc = usePcLayout();
  const insets = useSafeAreaInsets();
  const appActive = useAppActive();
  const { mapStyle } = useMapType('gipfel');
  const cameraRef = useRef<CameraRef>(null);
  const [me, setMe] = useState<LngLat | null>(null);
  const [center, setCenter] = useState<LngLat | null>(null);
  const [view, setView] = useState<View_ | null>(null);
  const [visits, setVisits] = useState(listPeakVisits);
  const [show, setShowState] = useState<Show>(() => SHOW.find((x) => x === getSetting('peakMapShow')) ?? 'Fehlende');
  const [sort, setSort] = useState<Sort>('Nächste zuerst');
  const [picked, setPicked] = useState<Peak | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [panelH, setPanelH] = useState(170);
  const markerHit = useRef(0);
  const top = insets.top + 8;
  // Startansicht. Nach einer Pause der App (die Karte wird neu angelegt) wieder dieselbe Stelle zeigen.
  const lastView = useRef(view);
  lastView.current = view;
  const start = useMemo(
    () => ({ center: lastView.current?.center ?? center ?? undefined, zoom: lastView.current?.zoom ?? 10.3 }),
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
    startCenter(pos).then(setCenter);
  }, []);

  const reached = useMemo(() => new Map(summarizePeaks(visits).list.map((x) => [x.id, x])), [visits]);
  const places = useMemo(() => {
    const m = new Map<number, Peak>();
    for (const v of visits) if (!m.has(v.id)) m.set(v.id, { id: v.id, lat: v.lat, lon: v.lon, ele: v.ele, name: v.name });
    return [...m.values()];
  }, [visits]);

  // Alles im sichtbaren Ausschnitt, höchste zuerst
  const { missing, done } = useMemo(() => {
    if (!view) return { missing: [], done: [] };
    const [w, s, e, n] = view.bounds;
    return {
      missing: peaksInBounds(view.bounds, Infinity).filter((p) => !reached.has(p.id)),
      done: places.filter((p) => p.lon >= w && p.lon <= e && p.lat >= s && p.lat <= n),
    };
  }, [view, reached, places]);

  const shownMissing = useMemo(() => (show === 'Erreichte' || !view ? [] : thinPeaks(missing, view.zoom)), [missing, show, view]);
  const shownDone = show === 'Fehlende' ? [] : done;

  const missingData = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: shownMissing.map((p, i) => ({
      type: 'Feature',
      // Reihenfolge nach Höhe: Bei Platzmangel behält der höhere Gipfel seinen Namen
      properties: { label: p.ele != null ? `${p.name}\n${meters(p.ele)}` : p.name, rang: i },
      geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
    })),
  }), [shownMissing]);

  const ref = me ?? view?.center ?? null;
  const list = useMemo(() => {
    const all = [...(show === 'Erreichte' ? [] : missing), ...(show === 'Fehlende' ? [] : done)].map((p) => ({ p, d: ref ? peakDist(ref, p) : 0 }));
    all.sort(sort === 'Nächste zuerst' ? (a, b) => a.d - b.d : (a, b) => (b.p.ele ?? -1) - (a.p.ele ?? -1));
    return { rows: all.slice(0, LIST_MAX), total: all.length };
  }, [missing, done, show, sort, ref]);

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
    setPicked(best);
  }

  function pickFromList(p: Peak) {
    setListOpen(false);
    setPicked(p);
    cameraRef.current?.flyTo({ center: [p.lon, p.lat], zoom: Math.max(view?.zoom ?? 13, 13), duration: 700 });
  }

  async function locate() {
    const pos = await currentPosition();
    if (!pos) return Alert.alert('Standort nicht verfügbar', NO_LOCATION);
    setMe(pos);
    cameraRef.current?.flyTo({ center: pos, zoom: 11, duration: 700 });
  }

  const plan = (p: Peak) => router.push({ pathname: '/plan/[id]', params: { id: 'neu', ziel: `${p.lon},${p.lat}`, zielName: p.name } });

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
          <Text style={{ fontSize: 15, lineHeight: 20, color: c.muted }} numberOfLines={1}>
            {picked
              ? been ? `${been.count}× erreicht · zuletzt ${dateLong(been.lastAt)}` : 'Noch nicht erreicht'
              : `${done.length.toLocaleString('de-DE')} hast du schon erreicht`}
          </Text>
        </View>
        {picked && (
          <Pressable hitSlop={10} onPress={() => setPicked(null)} accessibilityLabel="Auswahl aufheben">
            <X size={24} color={c.text} />
          </Pressable>
        )}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {picked ? (
          <>
            {been && <PanelButton icon={Navigation} title="Letzte Tour" onPress={() => router.push(`/tour/${been.lastTour}`)} />}
            <PanelButton icon={Signpost} title={been ? 'Tour planen' : 'Tour hierher planen'} primary onPress={() => plan(picked)} />
          </>
        ) : (
          <PanelButton icon={List} title="Als Liste zeigen" onPress={() => setListOpen(true)} />
        )}
      </View>
    </View>
  );

  const rows = (
    <>
      {list.rows.map(({ p, d }) => {
        const r = reached.get(p.id);
        return (
          <Pressable key={p.id} onPress={() => pickFromList(p)} style={[styles.row, { borderBottomColor: c.line }]}>
            <PeakPin done={!!r} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontSize: 17, fontWeight: '600', color: c.text }} numberOfLines={1}>{p.name}</Text>
              <Text style={{ fontSize: 13, color: c.muted }} numberOfLines={1}>
                {me ? `${km(d)} von dir entfernt` : `${km(d)} von der Kartenmitte`}{r ? ` · ${r.count}× erreicht` : ''}
              </Text>
            </View>
            <Text style={{ fontSize: 16, fontWeight: '600', color: c.text }}>{meters(p.ele)}</Text>
          </Pressable>
        );
      })}
      <Text style={{ fontSize: 13, lineHeight: 18, color: c.muted, paddingVertical: 12 }}>
        {list.total === 0
          ? 'Keine Gipfel in diesem Ausschnitt. Verschiebe die Karte oder zoome heraus. Enthalten sind Deutschland, Österreich, die Schweiz und Südtirol.'
          : list.total > LIST_MAX
            ? `${LIST_MAX} von ${list.total.toLocaleString('de-DE')} Gipfeln. Zoome näher heran, um die übrigen zu sehen.`
            : 'Die Liste zeigt die Gipfel im sichtbaren Ausschnitt der Karte.'}
      </Text>
    </>
  );
  const sorter = <Segmented options={SORT} value={sort} onChange={setSort} />;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, flexDirection: pc ? 'row' : 'column' }}>
      <View style={{ flex: 1 }}>
        {center && appActive ? (
          <AppMap
            style={StyleSheet.absoluteFill}
            mapStyle={mapStyle}
            cameraRef={cameraRef}
            controlsTop={top + MAP_BUTTON + 8}
            controlsBottom={FLOAT_GAP + (pc && !picked ? 0 : panelH + 8)}
            controls={[
              <MapRoundButton key="ort" icon={LocateFixed} label="Mein Standort" onPress={locate} />,
              <MapTypeButton key="typ" scope="gipfel" />,
            ]}
            onRegionDidChange={(e) => {
              const v = e.nativeEvent;
              setView({ center: v.center as LngLat, zoom: v.zoom, bounds: v.bounds as View_['bounds'] });
            }}
            onPress={(e) => onMapPress(e.nativeEvent.lngLat as LngLat)}
          >
            <Camera ref={cameraRef} initialViewState={start} />
            <UserLocation />
            <GeoJSONSource id="fehlende" data={missingData}>
              <Layer id="fehlende-punkt" type="circle" paint={{ 'circle-radius': 6, 'circle-color': '#ffffff', 'circle-stroke-color': '#D9480F', 'circle-stroke-width': 3 }} />
              <Layer
                id="fehlende-name"
                type="symbol"
                layout={{
                  'text-field': ['get', 'label'],
                  'text-font': ['Noto Sans Regular'],
                  'text-size': 12,
                  'text-offset': [0, 0.8],
                  'text-anchor': 'top',
                  'text-optional': true,
                  'symbol-sort-key': ['get', 'rang'],
                }}
                paint={{ 'text-color': '#5A3A1B', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 }}
              />
            </GeoJSONSource>
            {shownDone.map((p) => (
              <MapMarker
                key={p.id}
                id={`erreicht${p.id}`}
                lngLat={[p.lon, p.lat]}
                onPress={() => {
                  markerHit.current = Date.now();
                  setPicked(p);
                }}
              >
                <PeakPin done />
              </MapMarker>
            ))}
            {picked && (
              <MapMarker id="gewaehlt" lngLat={[picked.lon, picked.lat]}>
                <View pointerEvents="none" style={styles.ring}><PeakPin done={!!been} /></View>
              </MapMarker>
            )}
          </AppMap>
        ) : (
          <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', gap: 10 }]}>
            <ActivityIndicator color={c.accent} />
            <Text style={{ color: c.muted }}>Standort wird bestimmt …</Text>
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
            <Text style={{ flex: 1, fontSize: 18, fontWeight: '800', color: c.text }} numberOfLines={1}>Gipfel in deiner Nähe</Text>
          </View>
          {filter}
          <Text style={{ fontSize: 15, color: c.text }}>
            {`${missing.length.toLocaleString('de-DE')} fehlen dir noch · ${done.length.toLocaleString('de-DE')} erreicht`}
          </Text>
          {sorter}
          <ScrollView style={styles.sideList} contentContainerStyle={{ paddingRight: 16 - SCROLLBAR }}>{rows}</ScrollView>
        </View>
      ) : (
        <BottomSheet visible={listOpen} title={show === 'Alle' ? 'Alle Gipfel' : `${show} Gipfel`} onClose={() => setListOpen(false)}>
          <View style={{ paddingVertical: 6 }}>{sorter}</View>
          {rows}
        </BottomSheet>
      )}
    </View>
  );
}

/** Erreicht: ausgefüllt mit Berg (wie bei „Gesammelte Gipfel“). Fehlt noch: weiß mit Rand. */
function PeakPin({ done }: { done: boolean }) {
  return done ? (
    <View style={[styles.pin, { backgroundColor: PEAK_BROWN, borderColor: '#fff' }]}>
      <Mountain size={13} color="#fff" />
    </View>
  ) : (
    <View style={[styles.pin, { backgroundColor: '#fff', borderColor: '#D9480F' }]}>
      <Mountain size={13} color="#D9480F" />
    </View>
  );
}

function PanelButton({ icon: Icon, title, primary, onPress }: { icon: typeof List; title: string; primary?: boolean; onPress: () => void }) {
  const c = useColors();
  const fg = primary ? c.onAccent : c.text;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={[styles.btn, { backgroundColor: primary ? c.accent : c.surface2 }]}>
      <Icon size={18} color={fg} />
      <Text style={{ flexShrink: 1, fontSize: 16, fontWeight: '700', color: fg }} numberOfLines={1} adjustsFontSizeToFit>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  top: { position: 'absolute', left: FLOAT_GAP, right: FLOAT_GAP, flexDirection: 'row', alignItems: 'center', gap: 10 },
  panel: { ...floatPanel, padding: 16, gap: 14 },
  pcPanel: { right: undefined, width: 420, borderRadius: radius.l },
  title: { fontSize: 20, lineHeight: 26, fontWeight: '800' },
  btn: { flex: 1, height: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: radius.pill, paddingHorizontal: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth },
  pin: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  ring: { padding: 4, borderRadius: 21, borderWidth: 3, borderColor: '#E03131', backgroundColor: 'rgba(255,255,255,0.7)' },
  side: { width: 420, padding: 16, gap: 14 },
  // Scrollbalken am Rand neben den Höhenangaben
  sideList: { flex: 1, marginRight: -16, ...({ scrollbarGutter: 'stable' } as object) },
});
