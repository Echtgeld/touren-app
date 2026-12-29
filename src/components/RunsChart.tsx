import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

import { IS_WEB } from '@/lib/platform';
import { pressPoint } from '@/lib/pressPoint';
import { useColors } from '@/theme/colors';

export type RunValue = { value: number; /** Beschriftung an der Achse unten */ short: string; /** Text anstelle der Daten an der Achse, solange die Maus auf dem Punkt steht */ text: string };

/** So nah (Punkte) muss ein Tipp an einer Fahrt liegen */
const REACH = 26;
const PAD = { left: 66, right: 8, top: 20, bottom: 22 };

/** Entwicklung über alle Fahrten einer Strecke, älteste links. Antippen öffnet die Tour, am PC zeigt die Maus darüber Datum und Werte. */
export function RunsChart({ runs, best, format, onOpen, height = 164 }: { runs: RunValue[]; /** Index der besten Fahrt */ best: number; format: (v: number) => string; /** Fahrt angetippt (Index) */ onOpen: (i: number) => void; height?: number }) {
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
  /** Fahrt, deren Punkt der Stelle am nächsten liegt, null wenn keiner in der Nähe ist */
  const nearest = (px: number, py: number) => {
    let best: number | null = null;
    let dist = REACH;
    runs.forEach((run, i) => {
      const d = Math.hypot(x(i) - px, y(run.value) - py);
      if (d <= dist) [best, dist] = [i, d];
    });
    return best as number | null;
  };
  const mouse = IS_WEB
    ? {
        onMouseMove: (e: { currentTarget: Element; clientX: number; clientY: number }) => {
          const box = e.currentTarget.getBoundingClientRect();
          setSel(nearest(e.clientX - box.left, e.clientY - box.top));
        },
        onMouseLeave: () => setSel(null),
      }
    : {};
  return (
    <View style={{ gap: 2 }}>
      <Pressable
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        style={{ height }}
        onPress={(e) => {
          const p = pressPoint(e);
          const i = nearest(p.x, p.y);
          if (i != null) onOpen(i);
        }}
        {...mouse}
      >
        {w > 0 && (
          <Svg width={w} height={height} pointerEvents="none">
            {[lo, (lo + hi) / 2, hi].map((t) => (
              <Line key={`l${t}`} x1={PAD.left} x2={w} y1={y(t)} y2={y(t)} stroke={c.line} strokeDasharray="3 4" />
            ))}
            {[lo, (lo + hi) / 2, hi].map((t) => (
              <SvgText key={`t${t}`} x={PAD.left - 8} y={y(t) + 4} fontSize={12} fill={c.muted} textAnchor="end">{format(t)}</SvgText>
            ))}
            {shown != null && <Line x1={x(shown)} x2={x(shown)} y1={PAD.top} y2={PAD.top + ih} stroke={c.text} strokeWidth={1.5} />}
            <Path d={path} stroke={c.accent} strokeWidth={2} fill="none" />
            {runs.map((_, i) => (
              <Circle key={i} cx={x(i)} cy={y(runs[i].value)} r={i === shown || i === best ? 6.5 : r} fill={i === best ? c.route : c.accent} stroke={c.surface} strokeWidth={2} />
            ))}
            {/* erst mit Rand in der Kartenfarbe, damit die Schrift auch über der Linie lesbar ist */}
            {best >= 0 &&
              [c.surface, undefined].map((halo) => (
                <SvgText key={halo ?? 'text'} x={x(best)} y={y(runs[best].value) - 11} fontSize={12} fontWeight="bold" fill={halo ?? c.text} stroke={halo} strokeWidth={halo ? 5 : 0} strokeLinejoin="round" textAnchor={anchor(best)}>Beste</SvgText>
              ))}
            {shown != null ? (
              <SvgText x={w / 2} y={height - 5} fontSize={13} fontWeight="bold" fill={c.text} textAnchor="middle">{runs[shown].text}</SvgText>
            ) : (
              <>
                {[0, runs.length - 1].map((i) => (
                  <SvgText key={`x${i}`} x={i ? w : x(i)} y={height - 5} fontSize={12} fill={c.muted} textAnchor={anchor(i)}>{runs[i].short}</SvgText>
                ))}
              </>
            )}
          </Svg>
        )}
      </Pressable>
      {/* eigene Zeile außerhalb der Zeichnung: steht bei jeder Zahl von Fahrten an derselben Stelle */}
      <Text style={{ fontSize: 14, lineHeight: 19, fontWeight: '600', color: c.text, textAlign: 'center' }} numberOfLines={1} maxFontSizeMultiplier={1.2}>Punkt öffnet die Tour</Text>
    </View>
  );
}
