import { Text, View } from 'react-native';

import { SPEED_COLORS } from '@/lib/geo';
import { useColors } from '@/theme/colors';

export type LegendItem = { color: string; label: string };

/** Legende unter einem Diagramm, mittig. Kästchen für Flächen, Striche für Linien, Punkte für Balken. */
export function ChartLegend({ items, mark = 'linie', size = 13 }: { items: LegendItem[]; mark?: 'flaeche' | 'linie' | 'punkt'; size?: number }) {
  const c = useColors();
  const shape = { flaeche: { height: 12, borderRadius: 3 }, linie: { height: 3, borderRadius: 1.5 }, punkt: { width: 9, height: 9, borderRadius: 5 } }[mark];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', columnGap: 12, rowGap: 4 }}>
      {items.map((g) => (
        <View key={g.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <View style={[{ width: 12, backgroundColor: g.color }, shape]} />
          <Text style={{ fontSize: size, color: c.muted }}>{g.label}</Text>
        </View>
      ))}
    </View>
  );
}

const num = (v: number) => v.toLocaleString('de-DE', { maximumFractionDigits: 1 });

/** Legende zum Tempo-Diagramm: Stufen in km/h von langsam (grün) bis schnell (rot), einzeilig für die große Ansicht */
export function SpeedLegend({ steps, size = 13, words = true }: { steps: number[]; size?: number; words?: boolean }) {
  const c = useColors();
  const [a, b, d] = steps.map(num);
  const items = [
    { color: c.elevation, label: `<${a}` },
    { color: SPEED_COLORS[0], label: `${a}–${b}` },
    { color: SPEED_COLORS[1], label: `${b}–${d}` },
    { color: SPEED_COLORS[2], label: `>${d} km/h` },
  ];
  const word = { fontSize: size, color: c.muted };
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', columnGap: words ? 7 : 12 }}>
      {words && <Text style={word}>langsam</Text>}
      {items.map((g) => (
        <View key={g.color} style={{ flexDirection: 'row', alignItems: 'center', gap: words ? 4 : 5 }}>
          <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: g.color }} />
          <Text style={word}>{g.label}</Text>
        </View>
      ))}
      {words && <Text style={word}>schnell</Text>}
    </View>
  );
}

/** Erklärt die graue Kurve hinter dem Tempo */
export function HeightHint({ size }: { size?: number }) {
  const c = useColors();
  return <ChartLegend size={size} items={[{ color: c.muted, label: 'Höhe zum Vergleich' }]} />;
}

/** Zweizeilige Tempo-Legende für die Tourseite und das geteilte Bild */
export function SpeedLegendBlock({ steps, height }: { steps: number[]; height: boolean }) {
  const c = useColors();
  return (
    <View style={{ gap: 4 }}>
      <SpeedLegend steps={steps} words={false} />
      <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', columnGap: 12 }}>
        <Text style={{ fontSize: 13, color: c.muted }}>Grün langsam, Rot schnell</Text>
        {height && <HeightHint />}
      </View>
    </View>
  );
}
