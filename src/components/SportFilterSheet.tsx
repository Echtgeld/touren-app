import { Check } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { BottomSheet, SheetRow } from '@/components/BottomSheet';
import { ALL_SPORTS, sportOptions } from '@/components/SportSymbol';
import type { Sport } from '@/lib/db';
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
    <BottomSheet
      visible={visible}
      title="Sportarten"
      onClose={onClose}
      footer={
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
      }
    >
      <SheetRow
        icon={ALL_SPORTS.icon}
        label={ALL_SPORTS.label}
        right={
          <Switch
            value={all}
            onValueChange={(v) => setSel(v ? [] : sports.slice(0, 1).map((s) => s.id))}
            trackColor={{ true: c.accent, false: c.line }}
          />
        }
      />
      {sportOptions(sports).map((s) => {
        const on = isOn(s.id);
        return (
          <SheetRow
            key={s.id}
            icon={s.icon}
            label={s.label}
            onPress={() => toggle(s.id)}
            right={
              <View style={[styles.box, { borderColor: on ? c.accent : c.line, backgroundColor: on ? c.accentSoft : 'transparent' }]}>
                {on && <Check size={16} color={c.accentText} strokeWidth={3} />}
              </View>
            }
          />
        );
      })}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  box: { width: 26, height: 26, borderRadius: 7, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  foot: { flexDirection: 'row', gap: 10, paddingTop: 12 },
  btn: { flex: 1, minHeight: 52, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  btnText: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
});
