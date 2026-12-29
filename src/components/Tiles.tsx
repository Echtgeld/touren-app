import { type ReactNode, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { commonFontSize, type Value } from '@/components/ui';
import { radius, useColors } from '@/theme/colors';

export type Tile = { label: string; value: string; /** kleine Zeile unter dem Wert, z. B. der Vergleich mit dem Vorjahr */ sub?: ReactNode };

/** Werte als Kacheln, zwei nebeneinander. Statistik und Tour nutzen dieselben, damit Größe und Schrift gleich bleiben. */
export function Tiles({ items }: { items: Tile[] }) {
  const c = useColors();
  return (
    <View style={styles.tiles}>
      {items.map((x) => (
        <View key={x.label} style={[styles.tile, { backgroundColor: c.surface }]}>
          <Text style={{ fontSize: 15, color: c.muted }} numberOfLines={1}>{x.label}</Text>
          <Text style={{ fontSize: 22, fontWeight: '700', color: c.text }} numberOfLines={1} adjustsFontSizeToFit>{x.value}</Text>
          {x.sub != null && <Text style={{ fontSize: 13, color: c.muted }} numberOfLines={1}>{x.sub}</Text>}
        </View>
      ))}
    </View>
  );
}

/** Die sechs Werte einer Tour in zwei Zeilen, beim Planen und bei gefahrenen Touren gleich. Alle in derselben Schriftgröße. */
export function SixValues({ items }: { items: Value[] }) {
  const c = useColors();
  const [w, setW] = useState(0);
  const cell = (w - 2 * 8) / 3 - 12;
  const size = commonFontSize(items.map((v) => v.value), cell, 22);
  const label = commonFontSize(items.map((v) => v.label), cell, 15);
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ gap: 8 }}>
      {[items.slice(0, 3), items.slice(3)].map((row, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 8 }}>
          {row.map((v) => (
            <View key={v.label} style={{ flex: 1, flexBasis: 0, backgroundColor: c.surface, borderRadius: radius.m, paddingVertical: 8, alignItems: 'center', gap: 1 }}>
              <Text style={{ fontSize: size, fontWeight: '700', color: c.text }} numberOfLines={1} allowFontScaling={false}>{v.value}</Text>
              <Text style={{ fontSize: label, color: c.muted }} numberOfLines={1} allowFontScaling={false}>{v.label}</Text>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { width: '48.5%', flexGrow: 1, borderRadius: radius.card, paddingVertical: 9, paddingHorizontal: 10, gap: 1, alignItems: 'center' },
});
