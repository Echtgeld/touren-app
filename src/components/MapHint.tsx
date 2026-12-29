import { X } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { radius, shadow, useColors } from '@/theme/colors';

/**
 * Kurzer Hinweis über einer Karte, auf allen Karten gleich: mittig, rund, so breit wie sein Text.
 * Gelb (`ask`) heißt: Tippe jetzt auf die Karte.
 */
export function MapHint({ text, icon, ask, danger, onPress, onClose }: {
  text: string; icon?: ReactNode; ask?: boolean; danger?: boolean; onPress?: () => void; /** zeigt ein X */ onClose?: () => void;
}) {
  const c = useColors();
  const color = ask ? '#222222' : danger ? c.danger : c.text;
  return (
    <View style={[styles.hint, { backgroundColor: ask ? '#FFD43B' : c.surface }, shadow]}>
      <Pressable disabled={!onPress} onPress={onPress} accessibilityRole={onPress ? 'button' : undefined} style={styles.main}>
        {icon}
        <Text style={{ flexShrink: 1, fontSize: 15, lineHeight: 20, fontWeight: '600', color, textAlign: 'center' }} numberOfLines={2}>{text}</Text>
      </Pressable>
      {onClose && (
        <Pressable hitSlop={12} onPress={onClose} accessibilityRole="button" accessibilityLabel={ask ? 'Abbrechen' : 'Hinweis schließen'}>
          <X size={20} color={color} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  hint: { alignSelf: 'center', maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 18, paddingVertical: 8, borderRadius: radius.l },
  main: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
});
