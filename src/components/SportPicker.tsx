import { ChevronDown } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { BUTTON_HEIGHT } from '@/components/ui';
import { OptionSheet } from '@/components/OptionSheet';
import { sportOptions, SportSymbol } from '@/components/SportSymbol';
import type { Sport } from '@/lib/db';
import { MAP_BUTTON_SLOP, MAP_ICON, mapButtonBox, radius, useColors } from '@/theme/colors';

type Props = { sports: Sport[]; value: string | null; onChange: (id: string) => void; /** so hoch wie die Knöpfe, z. B. neben „Starten“ */ compact?: boolean; /** runder Knopf auf der Karte, wie die anderen Kartenknöpfe */ mapButton?: boolean; style?: object };

/** Auswahlfeld wie ein Dropdown: zeigt die gewählte Sportart, Tippen öffnet die Liste. */
export function SportPicker({ sports, value, onChange, compact, mapButton, style }: Props) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const current = sports.find((s) => s.id === value) ?? sports[0];

  return (
    <>
      {mapButton ? (
        <Pressable accessibilityLabel={`Sportart: ${current?.name ?? ''}`} hitSlop={MAP_BUTTON_SLOP} style={[mapButtonBox, { backgroundColor: c.mapButton, borderColor: c.mapButtonBorder }, style]} onPress={() => setOpen(true)}>
          <SportSymbol icon={current?.icon} size={MAP_ICON} />
        </Pressable>
      ) : (
      <Pressable accessibilityRole="button" accessibilityLabel={`Sportart: ${current?.name ?? ''}`} style={[styles.field, { backgroundColor: c.surface2 }, compact && styles.compact]} onPress={() => setOpen(true)}>
        <SportSymbol icon={current?.icon} size={compact ? 20 : 22} />
        <Text style={{ flex: 1, fontSize: compact ? 15 : 17, fontWeight: '600', color: c.text }} numberOfLines={1}>{current?.name ?? 'Keine Sportart'}</Text>
        <ChevronDown size={18} color={c.muted} />
      </Pressable>
      )}

      <OptionSheet visible={open} title="Sportart" value={current?.id ?? ''} options={sportOptions(sports)} onSelect={onChange} onClose={() => setOpen(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  compact: { height: BUTTON_HEIGHT, gap: 10, paddingVertical: 0, borderRadius: radius.pill },
  field: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: radius.m, paddingVertical: 10, paddingHorizontal: 14 },
});
