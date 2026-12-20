import { Check, ChevronDown } from 'lucide-react-native';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Sport } from '@/lib/db';
import { iconFor } from '@/lib/sports';
import { mapShadow, radius, useColors } from '@/theme/colors';

type Props = { sports: Sport[]; value: string | null; onChange: (id: string) => void; compact?: boolean; small?: boolean; /** kleiner Knopf nur mit Symbol (z. B. im Bereich des Höhenprofils) */ chip?: boolean; /** runder Knopf auf der Karte, wie die anderen Kartenknöpfe */ mapButton?: boolean; style?: object };

/** Auswahlfeld wie ein Dropdown: zeigt die gewählte Sportart, Tippen öffnet die Liste. */
export function SportPicker({ sports, value, onChange, compact, small, chip, mapButton, style }: Props) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const current = sports.find((s) => s.id === value) ?? sports[0];
  const Icon = iconFor(current?.icon);

  return (
    <>
      {mapButton ? (
        <Pressable accessibilityLabel={`Sportart: ${current?.name ?? ''}`} style={[styles.mapBtn, { backgroundColor: c.mapButton, borderColor: c.mapButtonBorder }, mapShadow, style]} onPress={() => setOpen(true)}>
          <Icon size={22} color={c.accent} strokeWidth={2.4} />
        </Pressable>
      ) : chip ? (
        <Pressable accessibilityLabel={`Sportart: ${current?.name ?? ''}`} hitSlop={6} style={[styles.chip, { backgroundColor: c.surface2 }]} onPress={() => setOpen(true)}>
          <Icon size={18} color={c.accent} />
          <ChevronDown size={14} color={c.muted} />
        </Pressable>
      ) : (
      <Pressable style={[styles.field, { backgroundColor: c.surface2 }, compact && { paddingVertical: 14, borderRadius: 14 }, small && { paddingVertical: 6, paddingHorizontal: 10, gap: 8, borderRadius: radius.m }]} onPress={() => setOpen(true)}>
        <Icon size={small ? 18 : 22} color={c.accent} />
        <View style={{ flex: 1 }}>
          {!compact && !small && <Text style={{ fontSize: 12, color: c.muted }}>Sportart</Text>}
          <Text style={{ fontSize: small ? 15 : 17, fontWeight: '600', color: c.text }} numberOfLines={1}>{current?.name ?? 'Keine Sportart'}</Text>
        </View>
        <ChevronDown size={small ? 18 : 22} color={c.muted} />
      </Pressable>
      )}

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} />
        <View style={[styles.sheet, { backgroundColor: c.surface, paddingBottom: insets.bottom + 12 }]}>
          <View style={[styles.handle, { backgroundColor: c.line }]} />
          <Text style={[styles.sheetTitle, { color: c.text }]}>Sportart wählen</Text>
          <ScrollView style={{ maxHeight: 420 }}>
            {sports.map((s) => {
              const SIcon = iconFor(s.icon);
              const on = s.id === current?.id;
              return (
                <Pressable
                  key={s.id}
                  style={[styles.option, { borderBottomColor: c.line }]}
                  onPress={() => {
                    onChange(s.id);
                    setOpen(false);
                  }}
                >
                  <View style={[styles.optIcon, { backgroundColor: on ? c.accent : c.accentSoft }]}>
                    <SIcon size={20} color={on ? c.onAccent : c.accent} />
                  </View>
                  <Text style={{ flex: 1, fontSize: 17, color: c.text, fontWeight: on ? '700' : '400' }}>{s.name}</Text>
                  {on && <Check size={22} color={c.accent} />}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  mapBtn: { width: 46, height: 46, borderRadius: 23, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 6, paddingHorizontal: 8, borderRadius: radius.pill },
  field: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: radius.m, paddingVertical: 10, paddingHorizontal: 14 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { borderTopLeftRadius: radius.l, borderTopRightRadius: radius.l, paddingHorizontal: 16, paddingTop: 8 },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, marginBottom: 12 },
  sheetTitle: { fontSize: 18, fontWeight: '700', marginBottom: 8 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  optIcon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
});
