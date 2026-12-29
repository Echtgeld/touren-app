import { ArrowDown, ArrowUp, ChevronDown } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CHIP_HEIGHT } from '@/components/Chip';
import { BUTTON_HEIGHT } from '@/components/ui';
import { OptionSheet } from '@/components/OptionSheet';
import type { SortField, Sorting } from '@/lib/sort';
import { radius, useColors } from '@/theme/colors';

/** Geteilter Knopf zum Sortieren: links das Kriterium (öffnet die Auswahl), rechts der Pfeil dreht die Reihenfolge um */
export function SortButton({ fields, value, onChange, fit, half }: {
  fields: readonly SortField[]; value: Sorting; onChange: (s: Sorting) => void; /** feste Breite, wenn die Reihe nicht aus drei Knöpfen besteht */ fit?: boolean; /** halbe Reihe, so hoch wie `Button` daneben */ half?: boolean;
}) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const label = fields.find((f) => f.id === value.by)?.label ?? '';
  const up = value.dir === 'auf';
  const Arrow = up ? ArrowUp : ArrowDown;
  return (
    <View style={[styles.box, { backgroundColor: c.surface2 }, half ? styles.half : fit ? styles.fit : styles.grow]}>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`Sortieren nach: ${label}`} style={({ pressed }) => [styles.field, pressed && styles.pressed]}>
        <Text style={{ flexShrink: 1, fontSize: 15, fontWeight: '600', color: c.text }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} allowFontScaling={false}>
          {label}
        </Text>
        <ChevronDown size={14} color={c.muted} />
      </Pressable>
      <View style={[styles.line, { backgroundColor: c.muted }]} />
      <Pressable
        onPress={() => onChange({ by: value.by, dir: up ? 'ab' : 'auf' })}
        hitSlop={{ top: 6, bottom: 6 }}
        accessibilityRole="button"
        accessibilityLabel={up ? 'Aufsteigend sortiert, umkehren' : 'Absteigend sortiert, umkehren'}
        style={({ pressed }) => [styles.arrow, pressed && styles.pressed]}
      >
        <Arrow size={16} color={c.text} strokeWidth={2.2} />
      </Pressable>
      <OptionSheet
        visible={open}
        title="Sortieren nach"
        value={value.by}
        options={fields}
        onSelect={(id) => {
          // Dasselbe Kriterium noch einmal: Richtung behalten
          const f = fields.find((x) => x.id === id);
          if (f && id !== value.by) onChange({ by: id, dir: f.dir });
        }}
        onClose={() => setOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'stretch', height: CHIP_HEIGHT, borderRadius: radius.pill },
  // etwas breiter als ein einfacher Chip, weil der Pfeil dazukommt
  grow: { flex: 1.5 },
  half: { flex: 1, flexBasis: 0, height: BUTTON_HEIGHT },
  fit: { alignSelf: 'flex-start', width: 142 },
  field: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, paddingLeft: 8, paddingRight: 3 },
  line: { width: StyleSheet.hairlineWidth, marginVertical: 8, opacity: 0.6 },
  arrow: { width: 31, alignItems: 'center', justifyContent: 'center', paddingRight: 3 },
  pressed: { opacity: 0.6 },
});
