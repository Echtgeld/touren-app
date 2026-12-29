import type { LucideIcon } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { InputAccessoryView, Keyboard, Platform, Pressable, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { radius, shadow, useColors } from '@/theme/colors';

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return <View style={[{ backgroundColor: c.surface, borderRadius: radius.card, padding: 16 }, shadow, style]}>{children}</View>;
}

/** Umschalter zwischen wenigen Möglichkeiten, die gewählte ist wie überall grün hinterlegt. `small` steht neben einer Überschrift und füllt nicht die ganze Breite. */
export function Segmented<T extends string>({ options, value, onChange, small, big }: { options: readonly T[]; value: T; onChange: (v: T) => void; small?: boolean; /** Schrift wie bei `Button big` */ big?: boolean }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: 2, padding: 2, backgroundColor: c.surface2, borderRadius: radius.pill }}>
      {options.map((o) => {
        const on = o === value;
        return (
          <Pressable
            key={o}
            onPress={() => onChange(o)}
            hitSlop={small ? { top: 6, bottom: 6 } : 4}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={[
              { borderRadius: radius.pill, alignItems: 'center' },
              small ? { minWidth: 78, paddingVertical: 6, paddingHorizontal: 12 } : { flex: 1, paddingVertical: 7, paddingHorizontal: 4 },
              on && { backgroundColor: c.accentSoft },
            ]}
          >
            <Text style={{ fontSize: big ? 17 : 15, fontWeight: '600', color: on ? c.accentText : c.muted }} numberOfLines={1} maxFontSizeMultiplier={1.2}>{o}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

type ButtonProps = {
  title: string;
  icon?: LucideIcon;
  onPress: () => void;
  /** surface: über Karten, nicht farbig */
  variant?: 'primary' | 'secondary' | 'danger' | 'dark' | 'surface';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Schriftgröße des iPhones nicht übernehmen (für Fenster mit fester Höhe) */
  fixed?: boolean;
  /** größere Schrift, im Fenster beim Planen */
  big?: boolean;
  /** Symbol über dem Wort, für drei Knöpfe in einer Zeile */
  stacked?: boolean;
};

/** Höhe aller Knöpfe mit Text */
export const BUTTON_HEIGHT = 44;

export function Button({ title, icon: Icon, onPress, variant = 'primary', disabled, style, fixed, big, stacked }: ButtonProps) {
  const c = useColors();
  // Gesperrt sind alle Knöpfe gleich grau, sonst sieht ein grüner Knopf nur blass aus
  const bg = disabled ? c.surface2 : { primary: c.accent, secondary: c.surface2, danger: c.danger, dark: c.text, surface: c.surface }[variant];
  const fg = disabled || variant === 'secondary' || variant === 'surface' ? c.text : variant === 'dark' ? c.bg : c.onAccent;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [styles.button, stacked && styles.stacked, { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.85 : 1 }, style]}
    >
      {Icon && <Icon size={18} color={fg} strokeWidth={2.2} />}
      <Text style={{ flexShrink: 1, color: fg, fontSize: big ? 17 : 15, fontWeight: '600' }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} allowFontScaling={!fixed} maxFontSizeMultiplier={1.2}>{title}</Text>
    </Pressable>
  );
}

/** Runder Knopf nur mit Symbol, z. B. Pfeile zum Blättern. Für Karten gibt es `MapRoundButton`. */
export function RoundButton({ icon: Icon, label, onPress, variant = 'secondary', disabled, style }: {
  icon: LucideIcon; label: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'surface' | 'danger'; disabled?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const bg = { primary: c.accent, secondary: c.surface2, surface: c.surface, danger: c.danger }[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.round, { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 }, style]}
    >
      <Icon size={18} color={variant === 'primary' || variant === 'danger' ? c.onAccent : c.text} />
    </Pressable>
  );
}

export function SectionTitle({ children, icon: Icon }: { children: ReactNode; icon?: LucideIcon }) {
  const c = useColors();
  return (
    <View style={styles.sectionRow}>
      {Icon && <Icon size={20} color={c.accent} />}
      <Text style={{ fontSize: 17, fontWeight: '700', color: c.text }}>{children}</Text>
    </View>
  );
}

export type Value = { label: string; value: string; /** Farbe des Werts, z. B. bei Vergleichen (`trendColor`) */ color?: string };

/** Ungefähre Breite eines Textes in fetter Schrift, in Vielfachen der Schriftgröße */
const textWidth = (s: string) => [...s].reduce((a, ch) => a + (' .,:/·'.includes(ch) ? 0.32 : ch === 'm' ? 0.92 : 0.64), 0);

/**
 * Eine gemeinsame Schriftgröße, bei der alle Texte in `width` passen, höchstens `size`.
 * Ersetzt `adjustsFontSizeToFit`, das auf dem iPhone jeden Text einzeln verkleinert, sodass Werte nebeneinander verschieden groß wären.
 */
export const commonFontSize = (texts: string[], width: number, size: number) =>
  width > 0 ? Math.min(size, Math.floor((width / Math.max(1, ...texts.map(textWidth))) * 2) / 2) : size;

/** Werte in gleich breiten Spalten, mittig und alle in derselben Schriftgröße. Eine unvollständige Zeile steht auch mittig. */
export function ValueGrid({ items, columns = 3, large, gap = 14, fixed }: { items: Value[]; columns?: number; large?: boolean; /** Abstand zwischen den Zeilen */ gap?: number; /** Schriftgröße des iPhones nicht übernehmen und bei langen Texten alle gemeinsam verkleinern (für Fenster mit fester Höhe) */ fixed?: boolean }) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const cell = fixed ? width / columns - 2 : 0;
  const valueSize = commonFontSize(items.map((v) => v.value), cell, large ? 22 : 17);
  const labelSize = commonFontSize(items.map((v) => v.label), cell, large ? 15 : 13);
  const rows: Value[][] = [];
  for (let i = 0; i < items.length; i += columns) rows.push(items.slice(i, i + columns));
  return (
    <View style={{ gap }} onLayout={fixed ? (e) => setWidth(e.nativeEvent.layout.width) : undefined}>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row', justifyContent: 'center' }}>
          {row.map((v) => (
            <View key={v.label} style={{ width: `${100 / columns}%`, gap: 2, paddingHorizontal: 1 }}>
              <Text style={{ fontSize: valueSize, fontWeight: '700', color: v.color ?? c.text, textAlign: 'center' }} numberOfLines={1} allowFontScaling={!fixed}>{v.value}</Text>
              <Text style={{ fontSize: labelSize, color: c.muted, textAlign: 'center' }} numberOfLines={1} allowFontScaling={!fixed}>{v.label}</Text>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: BUTTON_HEIGHT, borderRadius: radius.pill, paddingVertical: 8, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  stacked: { flexDirection: 'column', gap: 3, paddingHorizontal: 6, borderRadius: radius.l },
  round: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  sectionRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});

/** Kennung für die Leiste „Fertig“ über der Tastatur (inputAccessoryViewID an TextInput) */
export const KEYBOARD_DONE_ID = 'tastatur-fertig';

/**
 * Leiste über der Tastatur mit „Fertig“, damit sich die Tastatur immer schließen lässt
 * (auch bei mehrzeiligen Feldern wie der Notiz). Einmal je Seite bzw. Fenster einbauen.
 */
export function KeyboardDoneBar() {
  const c = useColors();
  if (Platform.OS !== 'ios') return null;
  return (
    <InputAccessoryView nativeID={KEYBOARD_DONE_ID}>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 16, paddingVertical: 8, backgroundColor: c.surface2, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }}>
        <Pressable hitSlop={10} onPress={() => Keyboard.dismiss()}>
          <Text style={{ fontSize: 17, fontWeight: '700', color: c.accent }}>Fertig</Text>
        </Pressable>
      </View>
    </InputAccessoryView>
  );
}
