import { ChevronDown } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { radius, useColors } from '@/theme/colors';

/** Knopf für Filter und Auswahl. Ohne eigenes Symbol steht rechts ein Pfeil (öffnet ein Auswahlfenster). */
export function Chip({ label, active, icon, wide, fit, small, plain, onPress }: { label: string; active?: boolean; /** nur so breit wie der Text, außerhalb von `ChipRow` */ fit?: boolean; /** so hoch wie `RoundButton`, z. B. im Fenster unter der Karte */ small?: boolean; /** ohne Pfeil: schaltet direkt um, statt ein Fenster zu öffnen */ plain?: boolean; /** etwas breiter, damit „Alle Sportarten“ ganz zu lesen ist */ wide?: boolean; icon?: ReactNode; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!active }} style={[styles.chip, fit ? styles.fit : { flex: wide ? 1.5 : 1 }, small && styles.small, { backgroundColor: active ? c.accentSoft : c.surface2 }]}>
      {icon}
      <Text style={{ flexShrink: 1, fontSize: small ? 13 : 14, fontWeight: '600', color: active ? c.accentText : c.text }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} allowFontScaling={false}>
        {label}
      </Text>
      {!icon && !plain && <ChevronDown size={14} color={active ? c.accentText : c.muted} />}
    </Pressable>
  );
}

/** Freier Platz in einer Reihe, so breit wie ein Knopf (`wide` wie ein breiter Knopf) */
export function ChipGap({ wide }: { wide?: boolean }) {
  return <View style={[styles.gap, wide && { flex: 1.5 }]} />;
}

/** Drei Plätze je Reihe, damit die Knöpfe auf allen Seiten gleich groß sind */
export function ChipRow({ children, count, style }: { children: ReactNode; count: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.row, style]}>
      {children}
      {Array.from({ length: Math.max(0, 3 - count) }, (_, i) => <ChipGap key={i} />)}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 6 },
  // gleicher Innenabstand wie ein Knopf, sonst werden die Knöpfe daneben breiter
  gap: { flex: 1, paddingHorizontal: 6 },
  // ohne `flex`: Damit rechnet das iPhone die Textbreite trotz `flexBasis: 'auto'` als 0, und der Text verschwindet
  fit: { flexGrow: 0, flexShrink: 1, flexBasis: 'auto', paddingHorizontal: 14 },
  small: { paddingVertical: 0, height: 32, paddingHorizontal: 12 },
  chip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 9, paddingHorizontal: 6, borderRadius: radius.pill },
});
