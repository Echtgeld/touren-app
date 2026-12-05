import { GeoJSONSource, Layer } from '@maplibre/maplibre-react-native';

import { useColors } from '@/theme/colors';

export function RouteLayer({ shape }: { shape: GeoJSON.Feature }) {
  const c = useColors();
  return (
    <GeoJSONSource id="route" data={shape}>
      <Layer id="route-casing" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#ffffff', 'line-width': 8 }} />
      <Layer id="route-line" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': c.route, 'line-width': 5 }} />
    </GeoJSONSource>
  );
}
