import { type CameraRef, GeoJSONSource, Layer, Marker as MapMarker, UserLocation } from '@maplibre/maplibre-react-native';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, Check, ChevronRight, List, LocateFixed, Map as MapIcon, Plus, Signpost, X } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppMap } from '@/components/AppMap';
import { BottomSheet, SheetFooter } from '@/components/BottomSheet';
import { MapCamera } from '@/components/MapCamera';
import { MapRoundButton, MapTypeButton, PeakButton } from '@/components/MapTypeButton';
import { peakLabel, peakNameStyle, PeakPin } from '@/components/PeakLayer';
import { ApplyPeaksButton, PEAK_BUTTON, PeakListBar, peakListTitle, PeakRows } from '@/components/PeakList';
import { Button, Segmented } from '@/components/ui';
import { dateLong, km, meters } from '@/lib/format';
import { PEAK_SHOW, type PeakShow, type PeakView, usePeakChoice } from '@/lib/peakList';
import { peakDist, thinPeaks } from '@/lib/peakMap';
import { getHandover, handPeaks, NO_PLAN, type PeakHandover } from '@/lib/peakPick';
import type { Peak } from '@/lib/peaks';
import { usePeakSwitch } from '@/lib/peakSwitch';
import { NO_LOCATION, SCROLLBAR, usePcLayout } from '@/lib/platform';
import { currentPosition, startCenter } from '@/lib/position';
import type { LngLat } from '@/lib/routing';
import { useAppActive } from '@/lib/useAppActive';
import { FLOAT_GAP, floatPanel, MAP_BUTTON, mapTop, radius, shadow, SIDE_WIDTH, useColors } from '@/theme/colors';
import { useMapType } from '@/theme/map';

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
  const [view, setView] = useState<PeakView | null>(null);
  const choice = usePeakChoice();
  const { show, reached, inView } = choice;
  // Aus einer Planung: ihre Gipfel, dazu was in ihrer Gipfelliste schon angehakt oder angetippt war
  const [handed] = useState<PeakHandover>(() => (adding ? getHandover() : { planned: NO_PLAN }));
  const { planned } = handed;
  const [picked, setPickedState] = useState<Peak | null>(handed.pick ?? null);
  // Angehakte Gipfel, auch außerhalb des Ausschnitts
  const [chosen, setChosen] = useState<Peak[]>(handed.chosen ?? planned.chosen);
  const isChosen = (p: Peak) => chosen.some((x) => x.id === p.id);
  const toggle = (p: Peak) => setChosen((l) => (l.some((x) => x.id === p.id) ? l.filter((x) => x.id !== p.id) : [...l, p]));
  // Ein Gipfel aus der Liste fährt die Karte dorthin. Die Liste behält so lange ihren Ausschnitt und ihre Stelle.
  const [kept, setKept] = useState<PeakView | null>((handed.pick && handed.view) ?? null);
  const scrolled = useRef(0);
  const setPicked = (p: Peak | null) => {
    setPickedState(p);
    if (!p) releaseList();
  };
  function releaseList() {
    setKept(null);
    scrolled.current = 0;
  }
  const [listOpen, setListOpen] = useState(false);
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

  const setShow = (v: PeakShow) => {
    choice.setShow(v);
    setPicked(null);
  };

  // Nach einer Tour oder einem Abgleich sind vielleicht neue Gipfel dazugekommen
  useFocusEffect(choice.reload);

  useEffect(() => {
    const pos = currentPosition();
    pos.then(setMe);
    if (from) setCenter([from[0], from[1]]);
    else startCenter(pos).then(setCenter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { missing, done } = useMemo(() => inView(view), [inView, view]);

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

  /** Die angehakten Gipfel. Ohne Planung reicht auch der gerade gewählte, in einer Planung ändert nur „Auswählen“ etwas. */
  const wanted = adding || chosen.length ? chosen : picked ? [picked] : [];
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
  const planTitle = chosen.length ? `Tour mit ${chosen.length} Gipfel${chosen.length > 1 ? 'n' : ''} planen` : 'Tour hierher planen';
  // In jedem Zustand an derselben Stelle, ohne Auswahl grau
  const planButton = adding
    ? <ApplyPeaksButton planned={planned} chosen={chosen} onPress={plan} />
    : <Button fixed style={{ flex: 1 }} icon={wanted.length ? Signpost : Plus} title={wanted.length ? planTitle : 'Gipfel antippen oder anhaken'} disabled={!wanted.length} onPress={plan} />;

  const back = <MapRoundButton icon={ArrowLeft} label="Zurück" onPress={() => router.back()} />;
  const filter = <Segmented options={PEAK_SHOW} value={show} onChange={setShow} />;
  const been = picked ? reached.get(picked.id) : undefined;

  // Ohne Auswahl die Zahlen des Ausschnitts, sonst der Gipfel: gleich viele Zeilen, damit das Fenster gleich hoch bleibt
  const card = (
    <View onLayout={(e) => setPanelH(Math.round(e.nativeEvent.layout.height))} style={[styles.panel, { backgroundColor: c.surface }, shadow, pc && styles.pcPanel]}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {picked && isChosen(picked) && <View accessibilityLabel="Ausgewählt" style={[styles.chosen, { backgroundColor: c.accent }]}><Check size={14} color={c.onAccent} strokeWidth={3} /></View>}
            <Text style={[styles.title, { flexShrink: 1, color: c.text }]} numberOfLines={1}>{picked ? picked.name : 'Gipfel in diesem Ausschnitt'}</Text>
          </View>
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
        {!pc && <Button fixed style={{ flex: 1 }} icon={List} title={picked ? 'Zur Liste' : 'Als Liste zeigen'} variant="secondary" onPress={() => setListOpen(true)} />}
        {picked ? (
          <Button
            fixed
            style={{ flex: 1 }}
            icon={isChosen(picked) ? X : Plus}
            title={isChosen(picked) ? 'Abwählen' : 'Auswählen'}
            variant="secondary"
            onPress={() => toggle(picked)}
          />
        ) : chosen.length > 0 && (
          <Button fixed style={{ flex: 1 }} icon={X} title="Auswahl löschen" variant="secondary" onPress={() => setChosen([])} />
        )}
      </View>
      {!pc && <View style={{ flexDirection: 'row' }}>{planButton}</View>}
    </View>
  );

  const rows = <PeakRows choice={choice} view={kept ?? view} me={me} planned={planned} chosen={chosen} onToggle={toggle} onPick={pickFromList} />;
  const bar = <PeakListBar choice={choice} chosen={chosen} onClear={() => setChosen([])} />;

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
              setView({ center: v.center as LngLat, zoom: v.zoom, bounds: v.bounds as PeakView['bounds'] });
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
          {bar}
          <ScrollView style={styles.sideList} contentContainerStyle={{ paddingRight: 16 - SCROLLBAR }}>{rows}</ScrollView>
          <View style={{ flexDirection: 'row' }}>{planButton}</View>
        </View>
      ) : (
        <BottomSheet visible={listOpen} title={peakListTitle(show)} onClose={() => setListOpen(false)}
          fixed={<View style={{ paddingVertical: 6 }}>{bar}</View>}
          footer={(
            <SheetFooter>
              <Button fixed style={PEAK_BUTTON} icon={MapIcon} title="Karte" variant="secondary" onPress={() => setListOpen(false)} />
              {planButton}
            </SheetFooter>
          )}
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
  ring: { padding: 4, borderRadius: 22, borderWidth: 3, borderColor: '#E03131', backgroundColor: 'rgba(255,255,255,0.7)' },
  chosen: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  tick: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  side: { width: SIDE_WIDTH, padding: 16, gap: 14 },
  // Scrollbalken am Rand neben den Höhenangaben
  sideList: { flex: 1, marginRight: -16, ...({ scrollbarGutter: 'stable' } as object) },
});
