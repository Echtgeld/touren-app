import { ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { type Option, OptionSheet } from '@/components/OptionSheet';
import { type DefaultKey, getDefault, setDefault } from '@/lib/defaults';
import { useColors } from '@/theme/colors';

/** Zeile in den Einstellungen: links der Name, rechts die gewählte Möglichkeit. Antippen öffnet die Auswahl. */
export function DefaultRow({ name, label, options, onChange }: { name: DefaultKey; label: string; options: readonly Option[]; onChange?: (id: string) => void }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(() => getDefault(name));
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" style={[styles.row, { borderBottomColor: c.line }]}>
        <Text style={{ flex: 1, fontSize: 15, color: c.text }}>{label}</Text>
        <Text style={{ fontSize: 15, color: c.muted, maxWidth: 190 }} numberOfLines={1}>
          {(options.find((o) => o.id === value) ?? options[0])?.label ?? ''}
        </Text>
        <ChevronRight size={18} color={c.muted} />
      </Pressable>
      <OptionSheet
        visible={open}
        title={label}
        value={value}
        options={options}
        onSelect={(id) => {
          setDefault(name, id);
          setValue(id);
          onChange?.(id);
        }}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth },
});
