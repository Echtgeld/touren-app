import { Text, View } from 'react-native';

import { km } from '@/lib/format';
import { WAY_KINDS, type WayMix } from '@/lib/routing';
import { useColors } from '@/theme/colors';

/** Balken mit den Wegarten (Asphalt, Schotter, Pfad) und ihren Anteilen */
export function WayBar({ ways }: { ways: WayMix }) {
  const c = useColors();
  const total = WAY_KINDS.reduce((a, k) => a + ways[k.key], 0) || 1;
  const shown = WAY_KINDS.filter((k) => ways[k.key] / total >= 0.005);
  return (
    <View style={{ gap: 5 }}>
      <View style={{ flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden' }}>
        {shown.map((k) => (
          <View key={k.key} style={{ flex: ways[k.key], backgroundColor: k.color }} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 10, rowGap: 4 }}>
        {shown.map((k) => (
          <Text key={k.key} style={{ fontSize: 11, color: c.muted }}>
            <Text style={{ color: k.color, fontWeight: '800' }}>■ </Text>
            {k.label} {Math.round((ways[k.key] / total) * 100)} % ({km(ways[k.key])})
          </Text>
        ))}
      </View>
    </View>
  );
}

