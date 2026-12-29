import { Image, View } from 'react-native';
import Svg, { Circle, G, Polyline, Text as SvgText } from 'react-native-svg';

import { project, THUMB_CROP, thumbView, useMapThumb } from '@/lib/thumbs';
import { POINT, radius, useColors } from '@/theme/colors';
import { useMapType } from '@/theme/map';

/**
 * Vorschau der Route mit Start (A) und Ziel (B).
 * Mit `id` liegt eine echte Karte darunter (wird einmal erzeugt und gespeichert),
 * bis dahin bzw. ohne Netz nur die Linie.
 */
export function RouteThumb({ line, size = 72, id }: { line: string | null; size?: number; id?: number }) {
  const c = useColors();
  const { mapType, thumbStyle } = useMapType();
  let pts: [number, number][] = [];
  try {
    pts = line ? JSON.parse(line) : [];
  } catch {
    pts = [];
  }
  const view = thumbView(pts, size);
  const uri = useMapThumb(id ?? -1, id != null ? line : null, mapType.id, thumbStyle, id != null ? view : null);

  let path = '';
  let start: [number, number] | null = null;
  let end: [number, number] | null = null;
  if (view) {
    const xy = pts.map(([lon, lat]) => project(view, lon, lat));
    path = xy.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ');
    start = xy[0];
    end = xy[xy.length - 1];
    // Rundtour: Ende liegt praktisch am Start, dann nur „A“ zeigen
    if (Math.hypot(end[0] - start[0], end[1] - start[1]) < 10) end = null;
  }
  return (
    <View style={{ width: size, height: size, borderRadius: radius.m, backgroundColor: c.accentSoft, overflow: 'hidden' }}>
      {uri && <Image source={{ uri }} style={{ position: 'absolute', top: -THUMB_CROP, width: size, height: size + 2 * THUMB_CROP }} />}
      {/* absolut, damit die Linie auch im Browser über dem Kartenbild liegt */}
      <Svg width={size} height={size} style={{ position: 'absolute', top: 0, left: 0 }}>
        {path ? (
          <>
            {uri && <Polyline points={path} fill="none" stroke="#fff" strokeWidth={4.5} strokeLinejoin="round" strokeLinecap="round" />}
            <Polyline points={path} fill="none" stroke={c.track} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
          </>
        ) : null}
        {end && <Badge x={end[0]} y={end[1]} label="B" color={POINT.end} />}
        {start && <Badge x={start[0]} y={start[1]} label="A" color={POINT.start} />}
      </Svg>
    </View>
  );
}

/** Kleine Plakette „A“ (Start) bzw. „B“ (Ziel) wie bei Komoot */
function Badge({ x, y, label, color }: { x: number; y: number; label: string; color: string }) {
  return (
    <G>
      <Circle cx={x} cy={y} r={6.5} fill={color} stroke="#fff" strokeWidth={1.5} />
      <SvgText x={x} y={y + 3} fontSize={8} fontWeight="bold" fill={POINT.text} textAnchor="middle">
        {label}
      </SvgText>
    </G>
  );
}
