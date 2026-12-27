import { ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { type Option, OptionSheet } from '@/components/OptionSheet';
import { type DefaultKey, getDefault, setDefault } from '@/lib/defaults';
import { useColors } from '@/theme/colors';

/** Zeile in den Einstellungen: links der Name, rechts die gewählte Möglichkeit. Antippen öffnet die Auswahl. */
export function DefaultRow({ name, label, text, options, onChange }: { name: DefaultKey; label: string; /** Erklärung unter dem Namen */ text?: string; options: readonly Option[]; onChange?: (id: string) => void }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(() => getDefault(name));
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" style={[styles.row, { borderBottomColor: c.line }]}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 17, fontWeight: '600', color: c.text }}>{label}</Text>
          {text && <Text style={{ fontSize: 13, color: c.muted, lineHeight: 18 }}>{text}</Text>}
        </View>
        <Text style={{ fontSize: 15, color: c.muted, maxWidth: 190 }} numberOfLines={1}>
          {(options.find((o) => o.id === value) ?? options[0])?.label ?? ''}
        </Text>
        <ChevronRight size={20} color={c.muted} />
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
