import { Text, View } from 'react-native';

import { SPEED_COLORS } from '@/lib/geo';
import { useColors } from '@/theme/colors';

export type LegendItem = { color: string; label: string };

/** Legende unter einem Diagramm, mittig. Die Schrift wächst nur so weit wie bei den Knöpfen, damit fünf Stufen in eine Zeile passen. Kästchen für Flächen, Striche für Linien, Punkte für Balken. */
export function ChartLegend({ items, mark = 'linie', fixed }: { items: LegendItem[]; mark?: 'flaeche' | 'linie' | 'punkt'; /** Schriftgröße des iPhones nicht übernehmen (für Fenster mit fester Höhe) */ fixed?: boolean }) {
  const c = useColors();
  const shape = { flaeche: { height: 12, borderRadius: 3 }, linie: { height: 3, borderRadius: 1.5 }, punkt: { width: 9, height: 9, borderRadius: 5 } }[mark];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', columnGap: 10, rowGap: 4 }}>
      {items.map((g) => (
        <View key={g.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <View style={[{ width: 12, backgroundColor: g.color }, shape]} />
          <Text style={{ fontSize: 13, color: c.muted }} allowFontScaling={!fixed} maxFontSizeMultiplier={1.2}>{g.label}</Text>
        </View>
      ))}
    </View>
  );
}

/** Legende zu den Tempofarben der Route: Stufen in km/h von langsam (grün) bis schnell (rot) */
export function SpeedLegend({ steps, colors, fixed }: { steps: number[]; /** Farben der Route: Stufen, die nicht vorkommen, fehlen in der Legende */ colors?: (string | null)[]; fixed?: boolean }) {
  const c = useColors();
  const [a, b, d] = steps.map((v) => v.toLocaleString('de-DE'));
  const labels = [`<${a}`, `${a}–${b}`, `${b}–${d}`, `>${d}`];
  return <ChartLegend mark="flaeche" fixed={fixed} items={labels.map((label, i) => ({ color: i ? SPEED_COLORS[i - 1] : c.elevation, label })).filter((_, i) => !colors || colors.includes(i ? SPEED_COLORS[i - 1] : null)).map((x, i, list) => (i === list.length - 1 ? { ...x, label: `${x.label} km/h` } : x))} />;
}

/** Erklärt die graue Kurve hinter dem Tempo */
export function HeightHint({ fixed }: { fixed?: boolean }) {
  const c = useColors();
  return <ChartLegend fixed={fixed} items={[{ color: c.muted, label: 'Höhe zum Vergleich' }]} />;
}
