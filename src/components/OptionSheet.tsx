import { Check } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { radius, useColors } from '@/theme/colors';

export type Option = { id: string; label: string; icon?: ReactNode };

/** Auswahlliste, die von unten hereinfährt */
export function OptionSheet({ visible, title, options, value, onSelect, onClose }: {
  visible: boolean; title: string; options: Option[]; value: string; onSelect: (id: string) => void; onClose: () => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={[styles.sheet, { backgroundColor: c.surface, paddingBottom: insets.bottom + 12 }]}>
        <View style={[styles.handle, { backgroundColor: c.line }]} />
        <Text style={[styles.title, { color: c.text }]}>{title}</Text>
        <ScrollView style={{ maxHeight: 440 }}>
          {options.map((o) => {
            const on = o.id === value;
            return (
              <Pressable key={o.id} style={[styles.option, { borderBottomColor: c.line }]} onPress={() => { onSelect(o.id); onClose(); }}>
                {o.icon}
                <Text style={{ flex: 1, fontSize: 17, color: c.text, fontWeight: on ? '700' : '400' }}>{o.label}</Text>
                {on && <Check size={22} color={c.accent} />}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { borderTopLeftRadius: radius.l, borderTopRightRadius: radius.l, paddingHorizontal: 16, paddingTop: 8 },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, marginBottom: 12 },
  title: { fontSize: 18, fontWeight: '700', marginBottom: 8 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, borderBottomWidth: StyleSheet.hairlineWidth },
});
