import { Image, Text, View } from 'react-native';

import { IS_WEB } from '@/lib/platform';
import { useColors } from '@/theme/colors';

/** Auswahl fürs Profilbild, die Biene ist voreingestellt. Ein eigenes Foto wird als Datei-Adresse gespeichert. */
export const AVATARS = ['🐝', '🦊', '🐻', '🦉', '🐿️', '🦌', '🐢', '🦅', '🐺', '🥾', '🚴', '🏔️'];

export const isPhotoAvatar = (v: string) => v.startsWith('file:') || v.startsWith('data:');

export function Avatar({ emoji, size = 64 }: { emoji: string; size?: number }) {
  const c = useColors();
  // Das Foto vom iPhone liegt nicht in der Sicherung, am PC steht dann das Standardbild
  if (IS_WEB && emoji.startsWith('file:')) emoji = AVATARS[0];
  if (isPhotoAvatar(emoji)) {
    return <Image source={{ uri: emoji }} style={{ width: size, height: size, borderRadius: size / 2 }} />;
  }
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: size * 0.55 }}>{emoji}</Text>
    </View>
  );
}
