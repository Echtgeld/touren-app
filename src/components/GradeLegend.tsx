import { Text, View } from 'react-native';

import { GRADE_COLORS } from '@/lib/geo';
import { useColors } from '@/theme/colors';

/** Legende zum Höhenprofil: Farbe je Steigung, von flach bis steil */
export function GradeLegend({ size = 13 }: { size?: number }) {
  const c = useColors();
  const items = [{ color: c.accent, label: 'unter 8 %' }, ...[...GRADE_COLORS].reverse()];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
      {items.map((g) => (
        <View key={g.color} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: g.color }} />
          <Text style={{ fontSize: size, color: c.muted }}>{g.label}</Text>
        </View>
      ))}
    </View>
  );
}
