import { Search } from 'lucide-react-native';
import { StyleSheet, TextInput, View } from 'react-native';

import { radius, useColors } from '@/theme/colors';

/** Suchfeld über einer Liste (Touren, Planungen) */
export function SearchField({ value, onChange }: { value: string; onChange: (text: string) => void }) {
  const c = useColors();
  return (
    <View style={[styles.box, { backgroundColor: c.surface2 }]}>
      <Search size={20} color={c.muted} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder="Nach Namen oder Ort suchen"
        placeholderTextColor={c.muted}
        style={{ flex: 1, fontSize: 17, color: c.text, paddingVertical: 10 }}
        clearButtonMode="while-editing"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: radius.m, paddingHorizontal: 14 },
});
