import { Pressable, StyleSheet, Text, View } from 'react-native';

import { RouteThumb } from '@/components/RouteThumb';
import { SportSymbol } from '@/components/SportSymbol';
import { Stars } from '@/components/Stars';
import { shadow, useColors } from '@/theme/colors';

/** Eine Zeile in den Listen „Touren“ und „Planen“, dort überall gleich: Karte mit Sportart, Name, Sterne, Werte, Datum und Ort */
export function TourRow({ id, line, icon, name, rating, values, info, onPress }: {
  /** Kennung fürs Kartenbild, bei Planungen negativ, null = nur die Linie */
  id: number | null;
  line: string | null;
  /** Symbol der Sportart */
  icon?: string;
  name: string;
  rating: number | null;
  /** Zeit, Distanz, Aufstieg, Gipfel */
  values: (string | null | false)[];
  /** Datum und Ort */
  info: (string | null | false)[];
  onPress: () => void;
}) {
  const c = useColors();
  return (
    <Pressable style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]} onPress={onPress}>
      <View>
        <RouteThumb line={line} id={id ?? undefined} />
        {/* Sportart oben links: weißer Kreis mit dunklem Symbol wie bei Komoot */}
        <View style={[styles.badge, shadow]}>
          <SportSymbol icon={icon} size={15} color="#1B1D1F" />
        </View>
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>{name}</Text>
        <Stars value={rating} size={12} />
        {/* eine Zeile, wird bei Platzmangel kleiner statt umzubrechen */}
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ flexShrink: 1, fontSize: 15, color: c.text }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
            {values.filter(Boolean).join(' · ')}
          </Text>
        </View>
        <Text style={{ fontSize: 13, color: c.muted }} numberOfLines={2}>{info.filter(Boolean).join(' · ')}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 14, paddingVertical: 10, alignItems: 'center' },
  badge: { position: 'absolute', top: 5, left: 5, width: 26, height: 26, borderRadius: 13, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 17, fontWeight: '700' },
});
