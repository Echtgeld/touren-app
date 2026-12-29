import { Text, View } from 'react-native';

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

/** Legende zum Tempo-Diagramm, gleich hoch wie die Steigungs-Legende beim Höhenprofil */
export function SpeedLegend({ size }: { size?: number }) {
  const c = useColors();
  return <ChartLegend size={size} items={[{ color: c.route, label: 'Tempo' }, { color: c.muted, label: 'Höhe (zum Vergleich)' }]} />;
}
