import type { LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { InputAccessoryView, Keyboard, Platform, Pressable, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { radius, shadow, useColors } from '@/theme/colors';

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return <View style={[{ backgroundColor: c.surface, borderRadius: radius.card, padding: 16 }, shadow, style]}>{children}</View>;
}

export function Segmented<T extends string>({ options, value, onChange }: { options: readonly T[]; value: T; onChange: (v: T) => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: 2, padding: 3, backgroundColor: c.surface2, borderRadius: radius.m }}>
      {options.map((o) => {
        const on = o === value;
        return (
          <Pressable
            key={o}
            onPress={() => onChange(o)}
            style={[
              { flex: 1, paddingVertical: 8, borderRadius: radius.s, alignItems: 'center' },
              on && { backgroundColor: c.surface, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
            ]}
          >
            <Text style={{ fontSize: 15, fontWeight: '600', color: on ? c.text : c.muted }}>{o}</Text>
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
  variant?: 'primary' | 'secondary' | 'danger' | 'dark';
  style?: StyleProp<ViewStyle>;
};

export function Button({ title, icon: Icon, onPress, variant = 'primary', style }: ButtonProps) {
  const c = useColors();
  const bg = { primary: c.accent, secondary: c.surface2, danger: c.danger, dark: c.text }[variant];
  const fg = variant === 'secondary' ? c.text : variant === 'dark' ? c.bg : c.onAccent;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        { backgroundColor: bg, borderRadius: 14, paddingVertical: 15, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: pressed ? 0.85 : 1 },
        style,
      ]}
    >
      {Icon && <Icon size={20} color={fg} strokeWidth={2.2} />}
      <Text style={{ color: fg, fontSize: 17, fontWeight: '600' }}>{title}</Text>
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

/** Werte in gleichmäßigen Spalten, alle in derselben Schriftgröße */
export function ValueGrid({ items, columns = 3, small, fixed }: { items: Value[]; columns?: number; small?: boolean; /** Schriftgröße des iPhones nicht übernehmen, lange Texte verkleinern (für Fenster mit fester Höhe) */ fixed?: boolean }) {
  const c = useColors();
  const text = fixed ? { allowFontScaling: false, adjustsFontSizeToFit: true, minimumFontScale: 0.75 } : {};
  const rows: Value[][] = [];
  for (let i = 0; i < items.length; i += columns) rows.push(items.slice(i, i + columns));
  return (
    <View style={{ gap: 14 }}>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row' }}>
          {Array.from({ length: columns }, (_, k) => row[k]).map((v, k) => (
            <View key={k} style={{ flex: 1, gap: 2 }}>
              {v && (
                <>
                  <Text style={{ fontSize: small ? 15 : 17, fontWeight: '700', color: c.text }} numberOfLines={1} {...text}>{v.value}</Text>
                  <Text style={{ fontSize: small ? 12 : 13, color: c.muted }} numberOfLines={1} {...text}>{v.label}</Text>
                </>
              )}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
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
