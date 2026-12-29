import { GeoJSONSource, Layer } from '@maplibre/maplibre-react-native';

import { useColors } from '@/theme/colors';

/** Blaue Linie einer Tour. `hidden`, solange `GradeLayer` sie in Farben zeigt */
export function RouteLayer({ shape, hidden }: { shape: GeoJSON.Feature; hidden?: boolean }) {
  const c = useColors();
  const opacity = hidden ? 0 : 1;
  return (
    <GeoJSONSource id="route" data={shape}>
      <Layer id="route-casing" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#ffffff', 'line-width': 8, 'line-opacity': opacity }} />
      <Layer id="route-line" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': c.track, 'line-width': 5, 'line-opacity': opacity }} />
    </GeoJSONSource>
  );
}
