import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

import { useColors } from '@/theme/colors';

export type RunValue = { value: number; /** Beschriftung an der Achse unten */ short: string; /** Text beim Antippen */ text: string };

const PAD = { left: 62, right: 14, top: 22, bottom: 24 };

/** Entwicklung über alle Fahrten einer Strecke, älteste links. Antippen zeigt Datum und Wert einer Fahrt. */
export function RunsChart({ runs, best, format, height = 170 }: { runs: RunValue[]; /** Index der besten Fahrt */ best: number; format: (v: number) => string; height?: number }) {
  const c = useColors();
  const [w, setW] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  const iw = w - PAD.left - PAD.right;
  const ih = height - PAD.top - PAD.bottom;
  const values = runs.map((r) => r.value);
  const [min, max] = [Math.min(...values), Math.max(...values)];
  // etwas Luft, damit kleine Unterschiede nicht riesig wirken und die Punkte nicht am Rand kleben
  const room = Math.max((max - min) * 0.12, max * 0.02);
  const [lo, hi] = [Math.max(0, min - room), max + room];
  const x = (i: number) => PAD.left + (runs.length > 1 ? (i / (runs.length - 1)) * iw : iw / 2);
  const y = (v: number) => PAD.top + (1 - (v - lo) / (hi - lo)) * ih;
  const path = runs.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(r.value).toFixed(1)}`).join(' ');
  const shown = sel != null && runs[sel] ? sel : null;
  const r = runs.length > 40 ? 2.5 : 4.5;
  const anchor = (i: number) => (i === 0 ? 'start' : i === runs.length - 1 ? 'end' : 'middle');
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontSize: 13, color: shown != null ? c.text : c.muted, fontWeight: shown != null ? '700' : '400' }} numberOfLines={1} adjustsFontSizeToFit>
        {shown != null ? runs[shown].text : 'Älteste Fahrt links. Punkt antippen zeigt die Fahrt'}
      </Text>
      <Pressable
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        style={{ height }}
        onPress={(e) => {
          if (runs.length < 2 || iw <= 0) return;
          const i = Math.max(0, Math.min(runs.length - 1, Math.round(((e.nativeEvent.locationX - PAD.left) / iw) * (runs.length - 1))));
          setSel(i === sel ? null : i);
        }}
      >
        {w > 0 && (
          <Svg width={w} height={height} pointerEvents="none">
            {[lo, (lo + hi) / 2, hi].map((t) => (
              <Line key={`l${t}`} x1={PAD.left} x2={w - PAD.right} y1={y(t)} y2={y(t)} stroke={c.line} strokeDasharray="3 4" />
            ))}
            {[lo, (lo + hi) / 2, hi].map((t) => (
              <SvgText key={`t${t}`} x={PAD.left - 8} y={y(t) + 4} fontSize={11} fill={c.muted} textAnchor="end">{format(t)}</SvgText>
            ))}
            {shown != null && <Line x1={x(shown)} x2={x(shown)} y1={PAD.top} y2={PAD.top + ih} stroke={c.text} strokeWidth={1.5} />}
            <Path d={path} stroke={c.accent} strokeWidth={2} fill="none" />
            {runs.map((_, i) => (
              <Circle key={i} cx={x(i)} cy={y(runs[i].value)} r={i === shown || i === best ? 6.5 : r} fill={i === best ? c.route : c.accent} stroke={c.surface} strokeWidth={2} />
            ))}
            {best >= 0 && (
              <SvgText x={x(best)} y={y(runs[best].value) - 11} fontSize={11} fontWeight="bold" fill={c.text} textAnchor={anchor(best)}>Beste</SvgText>
            )}
            {[0, runs.length - 1].map((i) => (
              <SvgText key={`x${i}`} x={x(i)} y={height - 6} fontSize={11} fill={c.muted} textAnchor={anchor(i)}>{runs[i].short}</SvgText>
            ))}
          </Svg>
        )}
      </Pressable>
    </View>
  );
}
