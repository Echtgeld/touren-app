import { type CameraRef, GeoJSONSource, Layer, UserLocation } from '@maplibre/maplibre-react-native';
import { router } from 'expo-router';
import { ArrowLeft, Expand } from 'lucide-react-native';
import { useMemo, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppMap } from '@/components/AppMap';
import { MapCamera } from '@/components/MapCamera';
import { LocateButton, MapRoundButton, MapTypeButton } from '@/components/MapTypeButton';
import { boxOf, fitBox } from '@/lib/mapFit';
import { usePcLayout } from '@/lib/platform';
import { useAppActive } from '@/lib/useAppActive';
import { FLOAT_GAP, mapTop, useColors } from '@/theme/colors';
import { useMapType } from '@/theme/map';

export type MapLine = { lines: number[][][]; color: string; width: number; opacity?: number };
export type MapDot = { at: [number, number]; color: string };

/** Höchstens dieser Anteil des Bildschirms, damit auf kleinen iPhones genug für den Inhalt bleibt */
const MAX_SHARE = 0.42;

/** Karte mit mehreren Touren übereinander, spätere Linien liegen oben. Am iPhone oben fest, am PC groß daneben. */
export function RoutesMap({ lines, dots = [], height: wanted = 270 }: { lines: MapLine[]; dots?: MapDot[]; /** Höhe am iPhone, ohne Statusleiste */ height?: number }) {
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
  const box = useMemo(() => boxOf(lines.flatMap((l) => l.lines.flat())), [lines]);
  const view = box && fitBox(box, { width, height }, padding);
  const shape = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: lines.map((l) => ({
        type: 'Feature',
        properties: { color: l.color, width: l.width, opacity: l.opacity ?? 1 },
        geometry: { type: 'MultiLineString', coordinates: l.lines },
      })),
    }),
    [lines],
  );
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
            view && <MapRoundButton key="alles" icon={Expand} label="Ganze Strecke zeigen" onPress={() => cameraRef.current?.fitBounds(view, { padding, duration: 500 })} />,
            <LocateButton key="ort" cameraRef={cameraRef} onShow={() => setShowMe(true)} />,
            <MapTypeButton key="typ" scope="strecke" />,
          ]}
        >
          {view && <MapCamera ref={cameraRef} initialViewState={{ bounds: view, padding }} />}
          <GeoJSONSource id="fahrten" data={shape}>
            <Layer id="fahrten-rand" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#ffffff', 'line-width': ['+', ['get', 'width'], 3], 'line-opacity': ['get', 'opacity'] }} />
            <Layer id="fahrten-linie" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': ['get', 'color'], 'line-width': ['get', 'width'], 'line-opacity': ['get', 'opacity'] }} />
          </GeoJSONSource>
          <GeoJSONSource id="stellen" data={dotShape}>
            <Layer id="stellen-punkt" type="circle" paint={{ 'circle-radius': 8, 'circle-color': ['get', 'color'], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 3 }} />
          </GeoJSONSource>
          {showMe && <UserLocation />}
        </AppMap>
      )}
      <MapRoundButton icon={ArrowLeft} label="Zurück" onPress={() => router.back()} style={{ position: 'absolute', top, left: FLOAT_GAP }} />
    </View>
  );
}

