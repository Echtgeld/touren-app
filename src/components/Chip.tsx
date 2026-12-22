import { ChevronDown } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { radius, useColors } from '@/theme/colors';

/** Knopf für Filter und Auswahl. Ohne eigenes Symbol steht rechts ein Pfeil (öffnet ein Auswahlfenster). */
export function Chip({ label, active, icon, wide, onPress }: { label: string; active?: boolean; /** etwas breiter, damit „Alle Sportarten“ und „GPX importieren“ ganz zu lesen sind */ wide?: boolean; icon?: ReactNode; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} style={[styles.chip, wide && { flex: 1.5 }, { backgroundColor: active ? c.accentSoft : c.surface2 }]}>
      {icon}
      <Text style={{ flexShrink: 1, fontSize: 14, fontWeight: '600', color: active ? c.accentText : c.text }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} allowFontScaling={false}>
        {label}
      </Text>
      {!icon && <ChevronDown size={14} color={active ? c.accentText : c.muted} />}
    </Pressable>
  );
}

/** Drei Plätze je Reihe, damit die Knöpfe auf allen Seiten gleich groß sind */
export function ChipRow({ children, count, style }: { children: ReactNode; count: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.row, style]}>
      {children}
      {Array.from({ length: Math.max(0, 3 - count) }, (_, i) => <View key={i} style={styles.gap} />)}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 6 },
  // gleicher Innenabstand wie ein Knopf, sonst werden die Knöpfe daneben breiter
  gap: { flex: 1, paddingHorizontal: 6 },
  chip: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 9, paddingHorizontal: 6, borderRadius: radius.pill },
});
