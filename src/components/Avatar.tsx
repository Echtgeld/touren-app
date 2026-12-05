import { Text, View } from 'react-native';

import { useColors } from '@/theme/colors';

/** Auswahl fürs Profilbild, die Biene ist voreingestellt */
export const AVATARS = ['🐝', '🦊', '🐻', '🦉', '🐿️', '🦌', '🐢', '🦅', '🐺', '🥾', '🚴', '🏔️'];

export function Avatar({ emoji, size = 64 }: { emoji: string; size?: number }) {
  const c = useColors();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: size * 0.55 }}>{emoji}</Text>
    </View>
  );
}
