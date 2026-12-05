import { useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';
import Svg, { Line, Path, Text as SvgText } from 'react-native-svg';

import { useColors } from '@/theme/colors';

type Props = {
  title: string;
  /** x in Metern, y in der Einheit des Profils */
  data: { x: number; y: number | null }[];
  unit: string;
  color: string;
  decimals?: number;
  minRange?: number;
};

const H = 150;
const PAD = { left: 40, right: 8, top: 10, bottom: 22 };

export function ProfileChart({ title, data, unit, color, decimals = 0, minRange = 10 }: Props) {
  const colors = useColors();
  const [w, setW] = useState(0);
  const pts = data.filter((p): p is { x: number; y: number } => p.y != null && Number.isFinite(p.y));

  const onLayout = (e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width);

  if (pts.length < 2) {
    return (
      <View style={styles.box}>
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
        <Text style={[styles.empty, { color: colors.muted }]}>Noch nicht genug Daten</Text>
      </View>
    );
  }

  const maxX = pts[pts.length - 1].x || 1;
  let minY = Math.min(...pts.map((p) => p.y));
  let maxY = Math.max(...pts.map((p) => p.y));
  if (maxY - minY < minRange) {
    const mid = (maxY + minY) / 2;
    minY = mid - minRange / 2;
    maxY = mid + minRange / 2;
  }
  if (unit === 'km/h') minY = 0;
  const iw = Math.max(1, w - PAD.left - PAD.right);
  const ih = H - PAD.top - PAD.bottom;
  const sx = (x: number) => PAD.left + (x / maxX) * iw;
  const sy = (y: number) => PAD.top + (1 - (y - minY) / (maxY - minY)) * ih;

  // Auf höchstens ~300 Punkte ausdünnen
  const step = Math.max(1, Math.floor(pts.length / 300));
  const thin = pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
  const line = thin.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ');
  const area = `${line} L${sx(thin[thin.length - 1].x).toFixed(1)},${PAD.top + ih} L${sx(thin[0].x).toFixed(1)},${PAD.top + ih} Z`;
  const fmt = (v: number) => v.toLocaleString('de-DE', { maximumFractionDigits: decimals });
  const ticksY = [minY, (minY + maxY) / 2, maxY];

  return (
    <View style={styles.box} onLayout={onLayout}>
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      {w > 0 && (
        <Svg width={w} height={H}>
          {ticksY.map((t) => (
            <Line key={`g${t}`} x1={PAD.left} x2={w - PAD.right} y1={sy(t)} y2={sy(t)} stroke={colors.line} strokeWidth={1} />
          ))}
          <Path d={area} fill={color} fillOpacity={0.18} />
          <Path d={line} stroke={color} strokeWidth={2} fill="none" />
          {ticksY.map((t) => (
            <SvgText key={`t${t}`} x={PAD.left - 6} y={sy(t) + 4} fontSize={10} fill={colors.muted} textAnchor="end">
              {fmt(t)}
            </SvgText>
          ))}
          <SvgText x={PAD.left} y={H - 6} fontSize={10} fill={colors.muted}>0 km</SvgText>
          <SvgText x={w - PAD.right} y={H - 6} fontSize={10} fill={colors.muted} textAnchor="end">
            {(maxX / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 })} km
          </SvgText>
        </Svg>
      )}
      <Text style={[styles.unit, { color: colors.muted }]}>{unit}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 6 },
  title: { fontSize: 16, fontWeight: '700' },
  empty: { fontSize: 14, paddingVertical: 20 },
  unit: { position: 'absolute', top: 2, right: 8, fontSize: 12 },
});
