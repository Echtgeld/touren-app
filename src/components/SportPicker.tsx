import { ChevronDown } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { OptionSheet } from '@/components/OptionSheet';
import { sportOptions, SportSymbol } from '@/components/SportSymbol';
import type { Sport } from '@/lib/db';
import { MAP_BUTTON_SLOP, mapButtonBox, radius, useColors } from '@/theme/colors';

type Props = { sports: Sport[]; value: string | null; onChange: (id: string) => void; compact?: boolean; small?: boolean; /** kleiner Knopf nur mit Symbol (z. B. im Bereich des Höhenprofils) */ chip?: boolean; /** runder Knopf auf der Karte, wie die anderen Kartenknöpfe */ mapButton?: boolean; style?: object };

/** Auswahlfeld wie ein Dropdown: zeigt die gewählte Sportart, Tippen öffnet die Liste. */
export function SportPicker({ sports, value, onChange, compact, small, chip, mapButton, style }: Props) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const current = sports.find((s) => s.id === value) ?? sports[0];

  return (
    <>
      {mapButton ? (
        <Pressable accessibilityLabel={`Sportart: ${current?.name ?? ''}`} hitSlop={MAP_BUTTON_SLOP} style={[mapButtonBox, { backgroundColor: c.mapButton, borderColor: c.mapButtonBorder }, style]} onPress={() => setOpen(true)}>
          <SportSymbol icon={current?.icon} size={18} />
        </Pressable>
      ) : chip ? (
        <Pressable accessibilityLabel={`Sportart: ${current?.name ?? ''}`} hitSlop={6} style={[styles.chip, { backgroundColor: c.surface2 }]} onPress={() => setOpen(true)}>
          <SportSymbol icon={current?.icon} size={18} />
          <ChevronDown size={14} color={c.muted} />
        </Pressable>
      ) : (
      <Pressable style={[styles.field, { backgroundColor: c.surface2 }, compact && { paddingVertical: 14, borderRadius: 14 }, small && { paddingVertical: 6, paddingHorizontal: 10, gap: 8, borderRadius: radius.m }]} onPress={() => setOpen(true)}>
        <SportSymbol icon={current?.icon} size={small ? 18 : 22} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: small ? 15 : 17, fontWeight: '600', color: c.text }} numberOfLines={1}>{current?.name ?? 'Keine Sportart'}</Text>
        </View>
        <ChevronDown size={small ? 18 : 22} color={c.muted} />
      </Pressable>
      )}

      <OptionSheet visible={open} title="Sportart" value={current?.id ?? ''} options={sportOptions(sports)} onSelect={onChange} onClose={() => setOpen(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 6, paddingHorizontal: 8, borderRadius: radius.pill },
  field: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: radius.m, paddingVertical: 10, paddingHorizontal: 14 },
});
