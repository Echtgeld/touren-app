import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { radius, useColors } from '@/theme/colors';

export type Tile = { label: string; value: string; /** kleine Zeile unter dem Wert, z. B. der Vergleich mit dem Vorjahr */ sub?: ReactNode };

/** Werte als Kacheln, zwei nebeneinander. Statistik und Tour nutzen dieselben, damit Größe und Schrift gleich bleiben. */
export function Tiles({ items }: { items: Tile[] }) {
  const c = useColors();
  return (
    <View style={styles.tiles}>
      {items.map((x) => (
        <View key={x.label} style={[styles.tile, { backgroundColor: c.surface }]}>
          <Text style={{ fontSize: 12, color: c.muted }} numberOfLines={1}>{x.label}</Text>
          <Text style={{ fontSize: 17, fontWeight: '700', color: c.text }} numberOfLines={1} adjustsFontSizeToFit>{x.value}</Text>
          {x.sub != null && <Text style={{ fontSize: 12, color: c.muted }} numberOfLines={1}>{x.sub}</Text>}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { width: '48.5%', flexGrow: 1, borderRadius: radius.card, paddingVertical: 9, paddingHorizontal: 10, gap: 1, alignItems: 'center' },
});
