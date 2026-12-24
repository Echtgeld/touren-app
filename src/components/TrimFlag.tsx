import { Marker as MapMarker } from '@maplibre/maplibre-react-native';
import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

/** Fahne wie bei Komoot an der Stelle, an der die Tour abgeschnitten wird. Die Spitze unten zeigt auf den Punkt. */
export function TrimFlag({ id, lngLat, side }: { id: string; lngLat: [number, number]; /** Richtung, in die die Fahne zeigt */ side: 'links' | 'rechts' }) {
  return (
    // Bei einem Seitenwechsel neu anlegen, weil sich dabei auch der Ankerpunkt ändert
    <MapMarker key={side} id={`${id}-${side}`} lngLat={lngLat} anchor={side === 'links' ? 'bottom-right' : 'bottom-left'}>
      <View style={side === 'links' && { transform: [{ scaleX: -1 }] }}>
        <Svg width={42} height={46} viewBox="0 0 42 46">
          <Path d="M1.5 45 L7 9 Q7.5 2 14 2 H34 Q40 2 40 8 V24 Q40 30 34 30 H15 Z" fill="#FFFFFF" stroke="rgba(0,0,0,0.45)" strokeWidth={1.2} strokeLinejoin="round" />
          {[17, 24, 31].map((x) => [10, 16, 22].map((y) => <Circle key={`${x}-${y}`} cx={x} cy={y} r={1.5} fill="#7A8086" />))}
        </Svg>
      </View>
    </MapMarker>
  );
}
