import { useState } from 'react';
import { type LayoutChangeEvent, Pressable, Text, View } from 'react-native';
import Svg, { G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import { pressPoint } from '@/lib/pressPoint';
import { useDark, useColors } from '@/theme/colors';

export type Bar = { label: string; parts: { color: string; value: number }[]; strong?: boolean };

/**
 * Gestapelte Balken, z. B. Zeit pro Monat nach Sportart.
 * Wie bei Komoot leuchtet nur der laufende Zeitraum (`strong`), die anderen Balken sind gedämpft.
 * Mit `onSelect` lässt sich ein Balken antippen: er wird hervorgehoben, die anderen blasser.
 */
export function BarChart({ bars, unit, height = 180, valueLabel, axis = true, selected = null, onSelect }: {
  bars: Bar[];
  unit: string;
  height?: number;
  valueLabel?: (v: number) => string;
  axis?: boolean;
  selected?: number | null;
  onSelect?: (i: number | null) => void;
}) {
  const c = useColors();
  const dark = useDark();
  const [w, setW] = useState(0);
  // hervorgehoben: der angetippte Balken, sonst der laufende Zeitraum; gibt es keinen, alle
  const focus = selected ?? bars.findIndex((b) => b.strong);
  const max = Math.max(1, ...bars.map((b) => b.parts.reduce((a, p) => a + p.value, 0)));
  const top = axis ? niceMax(max) : max;
  const PAD = { left: axis ? 34 : 0, bottom: 24, top: valueLabel ? 20 : 8 };
  const ih = height - PAD.bottom - PAD.top;
  const bw = bars.length ? (w - PAD.left) / bars.length : 0;
  const chart = (
    <View onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)} style={{ height }}>
      {w > 0 && (
        <Svg width={w} height={height}>
          {!axis && <Line x1={0} x2={w} y1={PAD.top + ih} y2={PAD.top + ih} stroke={c.line} />}
          {axis && [0, top / 2, top].map((t) => {
            const y = PAD.top + ih - (t / top) * ih;
            return (
              <G key={t}>
                <Line x1={PAD.left} x2={w} y1={y} y2={y} stroke={c.line} strokeDasharray="3 4" />
                <SvgText x={PAD.left - 6} y={y + 4} fontSize={10} fill={c.muted} textAnchor="end">
                  {String(Math.round(t))}
                </SvgText>
              </G>
            );
          })}
          {bars.map((b, i) => {
            let y = PAD.top + ih;
            const x = PAD.left + i * bw + bw * 0.14;
            const dim = focus >= 0 && focus !== i;
            const on = selected === i;
            return (
              <G key={i}>
                {b.parts.map((p, k) => {
                  const h = (p.value / top) * ih;
                  y -= h;
                  if (h <= 0) return null;
                  const bar = { fill: p.color, opacity: dim ? (dark ? 0.38 : 0.55) : 1 };
                  // nur der oberste Abschnitt ist oben abgerundet
                  if (k < b.parts.length - 1) return <Rect key={k} x={x} y={y} width={bw * 0.72} height={h} {...bar} />;
                  const r = Math.min(4, h);
                  const bwi = bw * 0.72;
                  return <Path key={k} d={`M${x} ${y + h}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + bwi - r}Q${x + bwi} ${y} ${x + bwi} ${y + r}V${y + h}Z`} {...bar} />;
                })}
                {valueLabel && y < PAD.top + ih && (
                  <SvgText x={x + bw * 0.36} y={y - 5} fontSize={10} fontWeight={on ? 'bold' : 'normal'} fill={on ? c.text : c.muted} textAnchor="middle">
                    {valueLabel(b.parts.reduce((a, p) => a + p.value, 0))}
                  </SvgText>
                )}
                <SvgText
                  x={x + bw * 0.36}
                  y={height - 6}
                  fontSize={12}
                  fontWeight={on || b.strong ? 'bold' : '600'}
                  fill={on || b.strong ? c.text : c.muted}
                  textAnchor="middle"
                >
                  {b.label}
                </SvgText>
              </G>
            );
          })}
        </Svg>
      )}
      {axis && <Text style={{ position: 'absolute', top: -2, left: 0, fontSize: 10, color: c.muted }}>{unit}</Text>}
    </View>
  );
  if (!onSelect) return chart;
  return (
    <Pressable
      onPress={(e) => {
        if (bw <= 0) return;
        const i = Math.floor((pressPoint(e).x - PAD.left) / bw);
        if (i < 0 || i >= bars.length) return;
        onSelect(selected === i ? null : i);
      }}
    >
      {chart}
    </Pressable>
  );
}

function niceMax(v: number) {
  const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 25000, 50000];
  return steps.find((s) => s * 2 >= v) ? steps.find((s) => s * 2 >= v)! * 2 : Math.ceil(v);
}
