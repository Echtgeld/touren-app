import { type CameraRef, GeoJSONSource, Layer, UserLocation } from '@maplibre/maplibre-react-native';
import { router } from 'expo-router';
import { ArrowLeft, Expand } from 'lucide-react-native';
import { useMemo, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppMap } from '@/components/AppMap';
import { MapCamera } from '@/components/MapCamera';
import { LocateButton, MapRoundButton, MapTypeButton, PeakButton } from '@/components/MapTypeButton';
import { PeakLayer } from '@/components/PeakLayer';
import { ZOOM_COLOR } from '@/components/ZoomFoot';
import { boxOf, fitBox } from '@/lib/mapFit';
import type { PeakVisit } from '@/lib/peaks';
import { usePcLayout } from '@/lib/platform';
import { useAppActive } from '@/lib/useAppActive';
import { useNearPeaks } from '@/lib/useNearPeaks';
import { useZoomFit } from '@/lib/useZoomFit';
import { FLOAT_GAP, mapTop, useColors } from '@/theme/colors';
import { useMapType } from '@/theme/map';

export type MapLine = { lines: number[][][]; color: string; width: number; opacity?: number };
export type MapDot = { at: [number, number]; color: string };

const NONE: PeakVisit[] = [];
/** Höchstens dieser Anteil des Bildschirms, damit auf kleinen iPhones genug für den Inhalt bleibt */
const MAX_SHARE = 0.42;

function toShape(lines: MapLine[], opacity = 1): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: lines.map((l) => ({
      type: 'Feature',
      properties: { color: l.color, width: l.width, opacity: (l.opacity ?? 1) * opacity },
      geometry: { type: 'MultiLineString', coordinates: l.lines },
    })),
  };
}

/** Karte mit mehreren Touren übereinander, spätere Linien liegen oben. Am iPhone oben fest, am PC groß daneben. */
export function RoutesMap({ lines, dots = [], focus, onShowAll, height: wanted = 270 }: { lines: MapLine[]; dots?: MapDot[]; /** gezoomter Bereich: kräftig und lila unterlegt mit Punkten an Anfang und Ende, der Rest wird blass */ focus?: MapLine[] | null; /** „Ganze Strecke zeigen“ angetippt */ onShowAll?: () => void; /** Höhe am iPhone, ohne Statusleiste */ height?: number }) {
  const c = useColors();
  const pc = usePcLayout();
  const insets = useSafeAreaInsets();
  const { width, height: screen } = useWindowDimensions();
  const appActive = useAppActive();
  const { mapStyle } = useMapType('strecke');
  const cameraRef = useRef<CameraRef>(null);
  const [showMe, setShowMe] = useState(false);

  const top = mapTop(insets.top);
  const height = insets.top + Math.min(wanted, screen * MAX_SHARE);
  const padding = { top: insets.top + 24, bottom: 30, left: 60, right: 70 };
  const all = useMemo(() => lines.flatMap((l) => l.lines.flat()), [lines]);
  const box = useMemo(() => boxOf(all), [all]);
  const near = useNearPeaks(all, 'strecke');
  const view = box && fitBox(box, { width, height }, padding);
  const faded = !!focus?.length;
  const shape = useMemo(() => toShape(lines, faded ? 0.3 : 1), [lines, faded]);
  const focusShape = useMemo(() => toShape(focus ?? []), [focus]);
  const focusEnds = useMemo<GeoJSON.FeatureCollection>(() => {
    const first = focus?.[0]?.lines[0] ?? [];
    const ends = first.length > 1 ? [first[0], first[first.length - 1]] : [];
    return { type: 'FeatureCollection', features: ends.map((at) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: at } })) };
  }, [focus]);
  const showAll = () => view && cameraRef.current?.fitBounds(view, { padding, duration: 500 });
  useZoomFit(focus, () => {
    const part = focus && boxOf(focus.flatMap((l) => l.lines.flat()));
    if (part) cameraRef.current?.fitBounds(fitBox(part, { width, height }, padding), { padding, duration: 500 });
    else showAll();
  });
  const dotShape = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: dots.map((d) => ({ type: 'Feature', properties: { color: d.color }, geometry: { type: 'Point', coordinates: d.at } })),
    }),
    [dots],
  );

  return (
    <View style={[pc ? { flex: 1 } : { height }, { backgroundColor: c.surface2 }]}>
      {appActive && (
        <AppMap
          style={StyleSheet.absoluteFill}
          mapStyle={mapStyle}
          cameraRef={cameraRef}
          controlsTop={top}
          controls={[
            <PeakButton key="gipfel" peaks={near} />,
            <MapRoundButton key="alles" disabled={!view} icon={Expand} label="Ganze Strecke zeigen" onPress={() => { onShowAll?.(); showAll(); }} />,
            <LocateButton key="ort" cameraRef={cameraRef} onShow={() => setShowMe(true)} />,
            <MapTypeButton key="typ" scope="strecke" />,
          ]}
        >
          {view && <MapCamera ref={cameraRef} initialViewState={{ bounds: view, padding }} />}
          <GeoJSONSource id="fahrten" data={shape}>
            <Layer id="fahrten-rand" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#ffffff', 'line-width': ['+', ['get', 'width'], 3], 'line-opacity': ['get', 'opacity'] }} />
            <Layer id="fahrten-linie" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': ['get', 'color'], 'line-width': ['get', 'width'], 'line-opacity': ['get', 'opacity'] }} />
          </GeoJSONSource>
          <GeoJSONSource id="bereich" data={focusShape}>
            <Layer id="bereich-grund" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': ZOOM_COLOR, 'line-width': 18 }} />
            <Layer id="bereich-rand" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#ffffff', 'line-width': ['+', ['get', 'width'], 3] }} />
            <Layer id="bereich-linie" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': ['get', 'color'], 'line-width': ['get', 'width'] }} />
          </GeoJSONSource>
          <GeoJSONSource id="bereich-enden" data={focusEnds}>
            <Layer id="bereich-ende" type="circle" paint={{ 'circle-radius': 7, 'circle-color': '#ffffff', 'circle-stroke-color': ZOOM_COLOR, 'circle-stroke-width': 4 }} />
          </GeoJSONSource>
          <GeoJSONSource id="stellen" data={dotShape}>
            <Layer id="stellen-punkt" type="circle" paint={{ 'circle-radius': 8, 'circle-color': ['get', 'color'], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 3 }} />
          </GeoJSONSource>
          <PeakLayer mode={near.mode} more={near.peaks} reached={NONE} />
          {showMe && <UserLocation />}
        </AppMap>
      )}
      <MapRoundButton icon={ArrowLeft} label="Zurück" onPress={() => router.back()} style={{ position: 'absolute', top, left: FLOAT_GAP }} />
    </View>
  );
}

