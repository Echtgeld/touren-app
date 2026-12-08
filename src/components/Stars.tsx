import { Star } from 'lucide-react-native';
import { View } from 'react-native';

export const STAR_COLOR = '#F08C00';

/** Sterne-Bewertung, überall gleich: volle und leere Sterne */
export function Stars({ value, size = 14 }: { value: number | null; size?: number }) {
  if (!value) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 1 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={size} color={STAR_COLOR} fill={n <= value ? STAR_COLOR : 'transparent'} />
      ))}
    </View>
  );
}
