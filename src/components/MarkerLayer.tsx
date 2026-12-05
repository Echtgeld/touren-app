import { Marker as MapMarker } from '@maplibre/maplibre-react-native';
import { Text, View } from 'react-native';

import type { Marker } from '@/lib/db';
import { markerEmoji } from '@/lib/markers';

/** Markierungen einer Tour als kleine Emoji-Plaketten auf der Karte */
export function MarkerLayer({ markers, onPress }: { markers: Marker[]; onPress?: (m: Marker) => void }) {
  return (
    <>
      {markers.map((m) => (
        <MapMarker key={m.id} id={`m${m.id}`} lngLat={[m.lon, m.lat]} onPress={() => onPress?.(m)}>
          <View
            style={{ backgroundColor: '#fff', borderRadius: 16, width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#3F8F4B' }}
          >
            <Text style={{ fontSize: 17 }}>{markerEmoji(m.kind)}</Text>
          </View>
        </MapMarker>
      ))}
    </>
  );
}
