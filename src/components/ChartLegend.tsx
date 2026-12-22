import { Text, View } from 'react-native';

import { useColors } from '@/theme/colors';

/** Legende zum Tempo-Diagramm, gleich hoch wie die Steigungs-Legende beim Höhenprofil */
export function SpeedLegend({ size = 13 }: { size?: number }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
      {[{ color: c.route, label: 'Tempo' }, { color: c.muted, label: 'Höhe (zum Vergleich)' }].map((g) => (
        <View key={g.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <View style={{ width: 12, height: 12, justifyContent: 'center' }}>
            <View style={{ height: 3, borderRadius: 1.5, backgroundColor: g.color }} />
          </View>
          <Text style={{ fontSize: size, color: c.muted }}>{g.label}</Text>
        </View>
      ))}
    </View>
  );
}
