import { Image, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';

import type { Box } from '@/lib/mapFit';
import { project, THUMB_CROP, thumbView, useMapThumb } from '@/lib/thumbs';
import { radius, useColors } from '@/theme/colors';
import { useMapType } from '@/theme/map';

/** Kleines Kartenbild einer gespeicherten Region, ihr Rand als Rahmen */
export function RegionThumb({ bounds: [w, s, e, n], size = 72 }: { bounds: Box; size?: number }) {
  const c = useColors();
  const { mapType, thumbStyle } = useMapType();
  const corners: [number, number][] = [[w, n], [e, s]];
  const view = thumbView(corners, size, 7);
  const uri = useMapThumb(0, JSON.stringify(corners), mapType.id, thumbStyle, view);
  const [a, b] = view ? corners.map(([lon, lat]) => project(view, lon, lat)) : [];
  return (
    <View style={{ width: size, height: size, borderRadius: radius.m, backgroundColor: c.accentSoft, overflow: 'hidden' }}>
      {uri && <Image source={{ uri }} style={{ position: 'absolute', top: -THUMB_CROP, width: size, height: size + 2 * THUMB_CROP }} />}
      {a && b && (
        <Svg width={size} height={size} style={{ position: 'absolute', top: 0, left: 0 }}>
          <Rect x={a[0]} y={a[1]} width={b[0] - a[0]} height={b[1] - a[1]} rx={3} fill={c.track} fillOpacity={0.12} stroke={c.track} strokeWidth={2} />
        </Svg>
      )}
    </View>
  );
}
