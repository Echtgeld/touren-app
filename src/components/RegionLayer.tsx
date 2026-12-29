import { GeoJSONSource, Layer } from '@maplibre/maplibre-react-native';

import { useColors } from '@/theme/colors';

/** Blaue Rahmen der gespeicherten Offline-Karten, `marked` zusätzlich dick (Daten aus `regionFrames`) */
export function RegionLayer({ all, marked }: { all: GeoJSON.FeatureCollection; marked?: GeoJSON.FeatureCollection }) {
  const c = useColors();
  return (
    <>
      <GeoJSONSource id="regionen" data={all}>
        <Layer id="regionen-flaeche" type="fill" paint={{ 'fill-color': c.track, 'fill-opacity': 0.08 }} />
        <Layer id="regionen-rand" type="line" paint={{ 'line-color': c.track, 'line-width': 2 }} />
        <Layer id="regionen-name" type="symbol" layout={{ 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 13, 'text-max-width': 8 }} paint={{ 'text-color': '#1F4FA8', 'text-halo-color': '#ffffff', 'text-halo-width': 2 }} />
      </GeoJSONSource>
      {marked && (
        <GeoJSONSource id="region-gewaehlt" data={marked}>
          <Layer id="region-gewaehlt-flaeche" type="fill" paint={{ 'fill-color': c.track, 'fill-opacity': 0.16 }} />
          <Layer id="region-gewaehlt-rand" type="line" paint={{ 'line-color': c.track, 'line-width': 5 }} />
        </GeoJSONSource>
      )}
    </>
  );
}
