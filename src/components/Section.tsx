import type { LucideIcon } from 'lucide-react-native';
import { ChevronRight } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { radius, useColors } from '@/theme/colors';

/** Aufklappbare Karte wie in den Einstellungen der Einkaufsliste */
export function Section({ icon: Icon, lead, title, count, hint, children }: {
  icon?: LucideIcon;
  lead?: ReactNode;
  title: string;
  count?: number;
  hint?: string;
  children: ReactNode;
}) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  return (
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.line }]}>
      <Pressable onPress={() => setOpen((v) => !v)} style={({ pressed }) => [styles.top, { opacity: pressed ? 0.7 : 1 }]}>
        {lead ?? (Icon && <Icon size={24} color={c.accent} />)}
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: c.text }} numberOfLines={1}>{title}</Text>
            {count != null && (
              <View style={[styles.pill, { backgroundColor: c.accentSoft }]}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: c.accentText }}>{count}</Text>
              </View>
            )}
          </View>
          {hint && <Text style={{ fontSize: 14, color: c.muted }}>{hint}</Text>}
        </View>
        <ChevronRight size={20} color={c.muted} style={{ transform: [{ rotate: open ? '90deg' : '0deg' }] }} />
      </Pressable>
      {open && <View style={[styles.body, { borderTopColor: c.line }]}>{children}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.card, borderWidth: 1, overflow: 'hidden' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
  pill: { paddingHorizontal: 8, paddingVertical: 1, borderRadius: radius.pill },
  body: { borderTopWidth: StyleSheet.hairlineWidth, padding: 16, gap: 12 },
});
