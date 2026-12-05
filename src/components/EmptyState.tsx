import type { LucideIcon } from 'lucide-react-native';
import { Text, View } from 'react-native';

import { useColors } from '@/theme/colors';

export function EmptyState({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  const c = useColors();
  return (
    <View style={{ alignItems: 'center', paddingHorizontal: 24, paddingVertical: 32, gap: 8 }}>
      <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 4 }}>
        <Icon size={30} color={c.accent} />
      </View>
      <Text style={{ fontSize: 17, fontWeight: '700', color: c.text, textAlign: 'center' }}>{title}</Text>
      <Text style={{ fontSize: 15, color: c.muted, textAlign: 'center', lineHeight: 21 }}>{text}</Text>
    </View>
  );
}
