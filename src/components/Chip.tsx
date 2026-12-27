import { ChevronDown, X } from 'lucide-react-native';
import { type ReactNode, useEffect, useRef } from 'react';
import { Pressable, ScrollView, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { IS_WEB, usePcLayout } from '@/lib/platform';
import { radius, useColors } from '@/theme/colors';

/** Höhe aller Knöpfe und Suchfelder über einer Liste */
export const CHIP_HEIGHT = 40;

/** Knopf für Filter und Auswahl. Ohne eigenes Symbol steht rechts ein Pfeil (öffnet ein Auswahlfenster). */
export function Chip({ label, name, active, icon, wide, fit, fill, small, plain, disabled, onPress }: { disabled?: boolean; label: string; /** für die Sprachausgabe, wenn die Beschriftung allein nicht reicht */ name?: string; active?: boolean; /** nur so breit wie der Text, außerhalb von `ChipRow` */ fit?: boolean; /** Breite nach dem Text, die Reihe wird aber ganz gefüllt */ fill?: boolean; /** so hoch wie `RoundButton`, z. B. im Fenster unter der Karte */ small?: boolean; /** ohne Pfeil: schaltet direkt um, statt ein Fenster zu öffnen */ plain?: boolean; /** etwas breiter, damit „Alle Sportarten“ ganz zu lesen ist */ wide?: boolean; icon?: ReactNode; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ selected: !!active, disabled: !!disabled }} style={[styles.chip, fit ? styles.fit : fill ? styles.fill : { flex: wide ? 1.9 : 1 }, small && styles.small, { backgroundColor: active ? c.accentSoft : c.surface2, opacity: disabled ? 0.4 : 1 }]}>
      {icon}
      <Text style={{ flexShrink: 1, fontSize: 15, fontWeight: '600', color: active ? c.accentText : c.text }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} allowFontScaling={false}>
        {label}
      </Text>
      {!icon && !plain && <ChevronDown size={14} color={active ? c.accentText : c.muted} />}
    </Pressable>
  );
}

/** Freier Platz in einer Reihe, so breit wie ein Knopf (`wide` wie ein breiter Knopf) */
export function ChipGap({ wide }: { wide?: boolean }) {
  return <View style={[styles.gap, wide && { flex: 1.9 }]} />;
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

/**
 * Knöpfe (`fit`) in einer Zeile zum seitlichen Wischen. Reicht über den Seitenrand (16) hinaus, damit man sieht, dass es weitergeht.
 * In der PC-Ansicht stehen sie untereinander, denn mit der Maus lässt sich nicht wischen. In der Handy-Ansicht am PC rollt das Mausrad.
 */
export function ChipScroll({ children }: { children: ReactNode }) {
  const pc = usePcLayout();
  const box = useRef<ScrollView>(null);
  useEffect(() => {
    const el = IS_WEB && !pc && (box.current?.getScrollableNode() as HTMLElement | undefined);
    if (!el) return;
    const roll = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || el.scrollWidth <= el.clientWidth) return;
      el.scrollLeft += e.deltaY;
      e.preventDefault();
    };
    el.addEventListener('wheel', roll, { passive: false });
    return () => el.removeEventListener('wheel', roll);
  }, [pc]);
  if (pc) return <View style={styles.wrap}>{children}</View>;
  return (
    <ScrollView ref={box} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.scroll} contentContainerStyle={styles.scrollRow}>
      {children}
    </ScrollView>
  );
}

export type ActiveFilter = { key: string; label: string; onRemove: () => void };

/** Eingeschaltete Filter in einer eigenen Zeile, ein Tipp entfernt sie. Ohne Filter gibt es die Zeile nicht. */
export function ActiveFilters({ items }: { items: ActiveFilter[] }) {
  const c = useColors();
  if (!items.length) return null;
  return (
    <ChipScroll>
      {items.map((x) => (
        <Pressable key={x.key} onPress={x.onRemove} hitSlop={{ top: 6, bottom: 6 }} accessibilityRole="button" accessibilityLabel={`Filter entfernen: ${x.label}`} style={[styles.active, { backgroundColor: c.accentSoft }]}>
          <Text style={{ fontSize: 15, fontWeight: '600', color: c.accentText, maxWidth: 260 }} numberOfLines={1} allowFontScaling={false}>{x.label}</Text>
          <X size={15} color={c.accentText} />
        </Pressable>
      ))}
    </ChipScroll>
  );
}

const styles = StyleSheet.create({
  scroll: { marginHorizontal: -16, flexGrow: 0 },
  scrollRow: { gap: 6, paddingHorizontal: 16 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  row: { flexDirection: 'row', gap: 6 },
  // gleicher Innenabstand wie ein Knopf, sonst werden die Knöpfe daneben breiter
  gap: { flex: 1, paddingHorizontal: 6 },
  // ohne `flex`: Damit rechnet das iPhone die Textbreite trotz `flexBasis: 'auto'` als 0, und der Text verschwindet
  fit: { flexGrow: 0, flexShrink: 1, flexBasis: 'auto', paddingHorizontal: 14 },
  fill: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto', paddingHorizontal: 8 },
  active: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 12, borderRadius: radius.pill },
  small: { height: 32, paddingHorizontal: 12 },
  chip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, height: CHIP_HEIGHT, paddingHorizontal: 6, borderRadius: radius.pill },
});
