import { Check, Medal, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Sport } from '@/lib/db';
import { iconFor } from '@/lib/sports';
import { radius, useColors } from '@/theme/colors';

/**
 * Sportarten-Filter wie bei Komoot: „Alle Sportarten“ als Schalter, darunter jede Sportart zum Anhaken.
 * Leere Auswahl = alle. Unten „Filter zurücksetzen“ und „N Touren anzeigen“ (übernimmt die Auswahl).
 */
export function SportFilterSheet({ visible, sports, value, count, onApply, onClose }: {
  visible: boolean;
  sports: Sport[];
  /** gewählte Sportarten, leer = alle */
  value: string[];
  /** Anzahl Touren für eine Auswahl (für den Knopf unten) */
  count: (sel: string[]) => number;
  onApply: (sel: string[]) => void;
  onClose: () => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [sel, setSel] = useState<string[]>(value);
  useEffect(() => {
    if (visible) setSel(value);
  }, [visible, value]);

  const all = sel.length === 0;
  const isOn = (id: string) => all || sel.includes(id);
  function toggle(id: string) {
    const current = all ? sports.map((s) => s.id) : sel;
    const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
    // alle angehakt = „Alle Sportarten“; keine angehakt geht nicht, dann bleibt die angetippte allein
    if (next.length === 0) return setSel([id]);
    setSel(next.length === sports.length ? [] : next);
  }
  const n = count(sel);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={[styles.sheet, { backgroundColor: c.surface, paddingBottom: insets.bottom + 12 }]}>
        <View style={[styles.handle, { backgroundColor: c.line }]} />
        <View style={styles.head}>
          <Text style={[styles.title, { color: c.text }]}>Sportarten</Text>
          <Pressable hitSlop={10} onPress={onClose} accessibilityLabel="Schließen">
            <X size={24} color={c.text} />
          </Pressable>
        </View>
        <ScrollView style={{ maxHeight: 460 }}>
          <View style={styles.row}>
            <Medal size={22} color={c.muted} />
            <Text style={[styles.label, { color: c.text }]}>Alle Sportarten</Text>
            <Switch
              value={all}
              onValueChange={(v) => setSel(v ? [] : sports.slice(0, 1).map((s) => s.id))}
              trackColor={{ true: c.accent, false: c.line }}
            />
          </View>
          {sports.map((s) => {
            const Icon = iconFor(s.icon);
            const on = isOn(s.id);
            return (
              <Pressable key={s.id} style={styles.row} onPress={() => toggle(s.id)}>
                <Icon size={22} color={c.muted} />
                <Text style={[styles.label, { color: c.text }]} numberOfLines={1}>{s.name}</Text>
                <View style={[styles.box, { borderColor: on ? c.accent : c.line, backgroundColor: on ? c.accentSoft : 'transparent' }]}>
                  {on && <Check size={18} color={c.accentText} strokeWidth={3} />}
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
        <View style={styles.foot}>
          <Pressable style={[styles.btn, { backgroundColor: c.surface2 }]} onPress={() => setSel([])}>
            <Text style={[styles.btnText, { color: c.text }]} numberOfLines={2}>Filter zurücksetzen</Text>
          </Pressable>
          <Pressable
            style={[styles.btn, { backgroundColor: c.accent }]}
            onPress={() => {
              onApply(sel);
              onClose();
            }}
          >
            <Text style={[styles.btnText, { color: c.onAccent }]} numberOfLines={2}>{n === 1 ? '1 Tour anzeigen' : `${n} Touren anzeigen`}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { borderTopLeftRadius: radius.l, borderTopRightRadius: radius.l, paddingHorizontal: 20, paddingTop: 8 },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, marginBottom: 12 },
  head: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  title: { flex: 1, fontSize: 26, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 },
  label: { flex: 1, fontSize: 18 },
  box: { width: 28, height: 28, borderRadius: 7, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  foot: { flexDirection: 'row', gap: 10, paddingTop: 12 },
  btn: { flex: 1, minHeight: 52, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  btnText: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
});
