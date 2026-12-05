import { useState } from 'react';
import { type GestureResponderEvent, type LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

import { useColors } from '@/theme/colors';

type Props = {
  /** x in Metern, y in der Einheit des Profils; Index = Index im Tourprofil */
  data: { x: number; y: number | null }[];
  unit: string;
  color: string;
  decimals?: number;
  minRange?: number;
  height?: number;
  /** gewählter Index (Cursor) */
  cursor?: number | null;
  /** Cursor per Tippen/Ziehen bewegen */
  onCursor?: (index: number) => void;
  /** Nur Tippen (z. B. um die große Ansicht zu öffnen), liefert den angetippten Index */
  onTap?: (index: number) => void;
  /** Text, der am Cursor angezeigt wird */
  label?: (index: number) => string;
  /** Farbe je Punkt für steile Abschnitte (null = normale Farbe) */
  bands?: (string | null)[];
  /** zweite, graue Kurve im Hintergrund (z. B. Höhe hinter der Geschwindigkeit), eigener Maßstab */
  background?: (number | null)[];
};

const PAD = { left: 50, right: 12, top: 12, bottom: 24 };

export function ProfileChart({ data, unit, color, decimals = 0, minRange = 10, height = 150, cursor, onCursor, onTap, label, background, bands }: Props) {
  const colors = useColors();
  const [w, setW] = useState(0);
  const H = height;
  const valid = data
    .map((p, i) => ({ x: p.x, y: p.y, i }))
    .filter((p): p is { x: number; y: number; i: number } => p.y != null && Number.isFinite(p.y));

  const onLayout = (e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width);

  if (valid.length < 2) {
    return <Text style={[styles.empty, { color: colors.muted }]}>Noch nicht genug Daten</Text>;
  }

  const maxX = data[data.length - 1].x || 1;
  let minY = Math.min(...valid.map((p) => p.y));
  let maxY = Math.max(...valid.map((p) => p.y));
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
  const step = Math.max(1, Math.floor(valid.length / 300));
  const thin = valid.filter((_, k) => k % step === 0 || k === valid.length - 1);
  const line = thin.map((p, k) => `${k ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ');
  const area = `${line} L${sx(thin[thin.length - 1].x).toFixed(1)},${PAD.top + ih} L${sx(thin[0].x).toFixed(1)},${PAD.top + ih} Z`;
  const fmt = (v: number) => v.toLocaleString('de-DE', { maximumFractionDigits: decimals });
  const ticksY = [minY, (minY + maxY) / 2, maxY];
  const ticksX = [0, 0.25, 0.5, 0.75, 1];

  // Index des Punktes, der der angetippten x-Position am nächsten liegt
  function indexAt(px: number) {
    const target = ((Math.min(Math.max(px, PAD.left), PAD.left + iw) - PAD.left) / iw) * maxX;
    let lo = 0;
    let hi = valid.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (valid[mid].x < target) lo = mid;
      else hi = mid;
    }
    return Math.abs(valid[lo].x - target) <= Math.abs(valid[hi].x - target) ? valid[lo].i : valid[hi].i;
  }

  // Hintergrundkurve auf die Diagrammhöhe skalieren
  let bgPath = '';
  if (background) {
    const bv = background.map((v, i) => ({ v, x: data[i]?.x })).filter((p): p is { v: number; x: number } => p.v != null && p.x != null);
    if (bv.length > 1) {
      const bmin = Math.min(...bv.map((p) => p.v));
      const bmax = Math.max(...bv.map((p) => p.v));
      const range = Math.max(bmax - bmin, 10);
      const bstep = Math.max(1, Math.floor(bv.length / 300));
      bgPath = bv
        .filter((_, k) => k % bstep === 0 || k === bv.length - 1)
        .map((p, k) => `${k ? 'L' : 'M'}${sx(p.x).toFixed(1)},${(PAD.top + ih * 0.35 + (1 - (p.v - bmin) / range) * ih * 0.6).toFixed(1)}`)
        .join(' ');
    }
  }

  // Steile Abschnitte: zusammenhängende Stücke gleicher Farbe als eigene Fläche und Linie
  const bandPaths: { color: string; area: string; line: string }[] = [];
  if (bands) {
    let run: typeof valid = [];
    let runColor: string | null = null;
    const flush = () => {
      if (runColor && run.length > 1) {
        const l = run.map((p, k) => `${k ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ');
        const a = `${l} L${sx(run[run.length - 1].x).toFixed(1)},${PAD.top + ih} L${sx(run[0].x).toFixed(1)},${PAD.top + ih} Z`;
        bandPaths.push({ color: runColor, area: a, line: l });
      }
    };
    for (const p of valid) {
      const col = bands[p.i] ?? null;
      if (col !== runColor) {
        if (runColor) run.push(p); // Stück bis zum nächsten Punkt verlängern, damit keine Lücke entsteht
        flush();
        run = [];
        runColor = col;
      }
      run.push(p);
    }
    flush();
  }

  const move = (e: GestureResponderEvent) => onCursor?.(indexAt(e.nativeEvent.locationX));

  const cur = cursor != null ? data[cursor] : null;

  return (
    <View
      onLayout={onLayout}
      style={{ height: H }}
      onStartShouldSetResponder={() => !!(onCursor || onTap)}
      onMoveShouldSetResponder={() => !!onCursor}
      onResponderTerminationRequest={() => !onCursor}
      onResponderGrant={move}
      onResponderMove={move}
      onResponderRelease={(e) => onTap?.(indexAt(e.nativeEvent.locationX))}
    >
      {w > 0 && (
        <Svg width={w} height={H} pointerEvents="none">
          {ticksY.map((t) => (
            <Line key={`g${t}`} x1={PAD.left} x2={w - PAD.right} y1={sy(t)} y2={sy(t)} stroke={colors.line} strokeWidth={1} strokeDasharray="3 4" />
          ))}
          {bgPath ? <Path d={bgPath} stroke={colors.muted} strokeWidth={2} fill="none" strokeOpacity={0.7} /> : null}
          <Path d={area} fill={color} fillOpacity={0.22} />
          {bandPaths.map((b, k) => (
            <Path key={`ba${k}`} d={b.area} fill={b.color} fillOpacity={0.45} />
          ))}
          <Path d={line} stroke={color} strokeWidth={2.5} fill="none" />
          {bandPaths.map((b, k) => (
            <Path key={`bl${k}`} d={b.line} stroke={b.color} strokeWidth={3} fill="none" />
          ))}
          {ticksY.map((t) => (
            <SvgText key={`t${t}`} x={PAD.left - 6} y={sy(t) + 4} fontSize={11} fill={colors.muted} textAnchor="end">
              {`${fmt(t)} ${unit === 'km/h' ? '' : unit}`.trim()}
            </SvgText>
          ))}
          {ticksX.map((f, k) => (
            <SvgText
              key={`x${f}`}
              x={PAD.left + f * iw}
              y={H - 6}
              fontSize={11}
              fill={colors.muted}
              textAnchor={k === 0 ? 'start' : k === ticksX.length - 1 ? 'end' : 'middle'}
            >
              {`${((f * maxX) / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 })} km`}
            </SvgText>
          ))}
          {cur && (
            <>
              <Line x1={sx(cur.x)} x2={sx(cur.x)} y1={PAD.top - 8} y2={PAD.top + ih} stroke={colors.text} strokeWidth={1.5} />
              {cur.y != null && <Circle cx={sx(cur.x)} cy={sy(cur.y)} r={6} fill={color} stroke="#ffffff" strokeWidth={2} />}
            </>
          )}
        </Svg>
      )}
      {cur && label && w > 0 && (
        <View
          pointerEvents="none"
          style={[
            styles.tip,
            { backgroundColor: colors.text, left: Math.min(Math.max(sx(cur.x) - 80, 0), w - 160) },
          ]}
        >
          <Text style={{ color: colors.bg, fontSize: 13, fontWeight: '700', textAlign: 'center' }} numberOfLines={1}>
            {label(cursor!)}
          </Text>
        </View>
      )}
      {unit === 'km/h' && <Text style={[styles.unit, { color: colors.muted }]}>km/h</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  tip: { position: 'absolute', top: -30, width: 160, paddingVertical: 4, borderRadius: 8 },
  empty: { fontSize: 14, paddingVertical: 20 },
  unit: { position: 'absolute', top: -4, left: 0, fontSize: 11 },
});
