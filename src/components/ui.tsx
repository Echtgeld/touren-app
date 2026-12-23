import type { LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { InputAccessoryView, Keyboard, Platform, Pressable, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { radius, shadow, useColors } from '@/theme/colors';

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return <View style={[{ backgroundColor: c.surface, borderRadius: radius.card, padding: 16 }, shadow, style]}>{children}</View>;
}

/** Umschalter zwischen wenigen Möglichkeiten. `small` steht neben einer Überschrift und ist nur so breit wie nötig. */
export function Segmented<T extends string>({ options, value, onChange, small }: { options: readonly T[]; value: T; onChange: (v: T) => void; small?: boolean }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: 2, padding: 2, backgroundColor: c.surface2, borderRadius: radius.pill }}>
      {options.map((o) => {
        const on = o === value;
        return (
          <Pressable
            key={o}
            onPress={() => onChange(o)}
            hitSlop={small ? { top: 9, bottom: 9 } : 4}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={[
              { borderRadius: radius.pill, alignItems: 'center' },
              small ? { paddingVertical: 3, paddingHorizontal: 10 } : { flex: 1, paddingVertical: 7, paddingHorizontal: 4 },
              on && { backgroundColor: c.surface, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
            ]}
          >
            <Text style={{ fontSize: small ? 12 : 14, fontWeight: '600', color: on ? c.text : c.muted }} numberOfLines={1} maxFontSizeMultiplier={1.2}>{o}</Text>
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
};

/** Höhe aller Knöpfe mit Text */
export const BUTTON_HEIGHT = 44;

export function Button({ title, icon: Icon, onPress, variant = 'primary', disabled, style }: ButtonProps) {
  const c = useColors();
  const bg = { primary: c.accent, secondary: c.surface2, danger: c.danger, dark: c.text, surface: c.surface }[variant];
  const fg = variant === 'secondary' || variant === 'surface' ? c.text : variant === 'dark' ? c.bg : c.onAccent;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [styles.button, { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.85 : 1 }, style]}
    >
      {Icon && <Icon size={18} color={fg} strokeWidth={2.2} />}
      <Text style={{ flexShrink: 1, color: fg, fontSize: 15, fontWeight: '600' }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.2}>{title}</Text>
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
      <Text style={{ fontSize: 17, fontWeight: '650' as never, color: c.text }}>{children}</Text>
    </View>
  );
}

export type Stat = { label: string; value: string };

/** Kacheln mit großen Zahlen, zweispaltig wie in der Einkaufsliste */
export function StatTiles({ stats, columns = 2 }: { stats: Stat[]; columns?: 2 | 3 }) {
  const c = useColors();
  return (
    <View style={styles.tiles}>
      {stats.map((s) => (
        <View
          key={s.label}
          style={[styles.tile, { flexBasis: columns === 3 ? '30%' : '46%', backgroundColor: c.surface, borderColor: c.line }]}
        >
          <Text style={[styles.tileNum, { color: c.text, fontSize: columns === 3 ? 20 : 26 }]} numberOfLines={1}>
            {s.value}
          </Text>
          <Text style={{ color: c.muted, fontSize: 13 }}>{s.label}</Text>
        </View>
      ))}
    </View>
  );
}

export type Value = { label: string; value: string };

/** Werte in gleich breiten Spalten, mittig und alle in derselben Schriftgröße. Eine unvollständige Zeile steht auch mittig. */
export function ValueGrid({ items, columns = 3, small, fixed }: { items: Value[]; columns?: number; small?: boolean; /** Schriftgröße des iPhones nicht übernehmen, lange Texte verkleinern (für Fenster mit fester Höhe) */ fixed?: boolean }) {
  const c = useColors();
  const text = fixed ? { allowFontScaling: false, adjustsFontSizeToFit: true, minimumFontScale: 0.75 } : {};
  const rows: Value[][] = [];
  for (let i = 0; i < items.length; i += columns) rows.push(items.slice(i, i + columns));
  return (
    <View style={{ gap: 14 }}>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row', justifyContent: 'center' }}>
          {row.map((v) => (
            <View key={v.label} style={{ width: `${100 / columns}%`, gap: 2, paddingHorizontal: 1 }}>
              <Text style={{ fontSize: small ? 15 : 17, fontWeight: '700', color: c.text, textAlign: 'center' }} numberOfLines={1} {...text}>{v.value}</Text>
              <Text style={{ fontSize: small ? 12 : 13, color: c.muted, textAlign: 'center' }} numberOfLines={1} {...text}>{v.label}</Text>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: BUTTON_HEIGHT, borderRadius: radius.pill, paddingVertical: 8, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  round: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  sectionRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { flexGrow: 1, borderRadius: radius.card, borderWidth: 1, padding: 14, gap: 4 },
  tileNum: { fontWeight: '800', letterSpacing: -0.4 },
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
