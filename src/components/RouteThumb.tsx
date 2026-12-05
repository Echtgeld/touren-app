import { View } from 'react-native';
import Svg, { Circle, G, Polyline, Text as SvgText } from 'react-native-svg';

import { radius, useColors } from '@/theme/colors';

/** Kleine Skizze der Route (ohne Kartenkacheln, damit lange Listen flüssig bleiben) */
export function RouteThumb({ line, size = 72 }: { line: string | null; size?: number }) {
  const c = useColors();
  let pts: [number, number][] = [];
  try {
    pts = line ? JSON.parse(line) : [];
  } catch {
    pts = [];
  }
  const pad = 8;
  let path = '';
  let start: [number, number] | null = null;
  let end: [number, number] | null = null;
  if (pts.length > 1) {
    const lat0 = pts[0][1];
    const k = Math.cos((lat0 * Math.PI) / 180);
    const xs = pts.map((p) => p[0] * k);
    const ys = pts.map((p) => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const span = Math.max(maxX - minX, maxY - minY) || 1e-6;
    const scale = (size - 2 * pad) / span;
    const offX = (size - (maxX - minX) * scale) / 2;
    const offY = (size - (maxY - minY) * scale) / 2;
    const proj = (i: number): [number, number] => [offX + (xs[i] - minX) * scale, size - (offY + (ys[i] - minY) * scale)];
    path = pts.map((_, i) => proj(i).map((v) => v.toFixed(1)).join(',')).join(' ');
    start = proj(0);
    end = proj(pts.length - 1);
    // Rundtour: Ende liegt praktisch am Start, dann nur „A“ zeigen
    if (Math.hypot(end[0] - start[0], end[1] - start[1]) < 10) end = null;
  }
  return (
    <View style={{ width: size, height: size, borderRadius: radius.m, backgroundColor: c.accentSoft, overflow: 'hidden' }}>
      <Svg width={size} height={size}>
        {path ? <Polyline points={path} fill="none" stroke={c.route} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" /> : null}
        {end && <Badge x={end[0]} y={end[1]} label="B" color="#E8642C" />}
        {start && <Badge x={start[0]} y={start[1]} label="A" color={c.accent} />}
      </Svg>
    </View>
  );
}

/** Kleine Plakette „A“ (Start) bzw. „B“ (Ziel) wie bei Komoot */
function Badge({ x, y, label, color }: { x: number; y: number; label: string; color: string }) {
  return (
    <G>
      <Circle cx={x} cy={y} r={6.5} fill={color} stroke="#fff" strokeWidth={1.5} />
      <SvgText x={x} y={y + 3} fontSize={8} fontWeight="bold" fill="#fff" textAnchor="middle">
        {label}
      </SvgText>
    </G>
  );
}
