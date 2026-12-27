import { Search } from 'lucide-react-native';
import { StyleSheet, TextInput, View } from 'react-native';

import { CHIP_HEIGHT } from '@/components/Chip';
import { radius, useColors } from '@/theme/colors';

/** Suchfeld über einer Liste (Touren, Planungen), so hoch wie die Knöpfe darunter */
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
        style={{ flex: 1, fontSize: 17, color: c.text, paddingVertical: 0 }}
        clearButtonMode="while-editing"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: 10, height: CHIP_HEIGHT, borderRadius: radius.pill, paddingHorizontal: 14 },
});
