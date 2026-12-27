import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { RoundButton } from '@/components/ui';
import { useColors } from '@/theme/colors';

const at = (y: number, m: number, d: number) => +new Date(y, m, d);

/**
 * Monatskalender zum Auswählen: Erstes Antippen wählt einen Tag, das zweite einen Zeitraum bis dorthin.
 * `marked`: Tage mit Tour bekommen einen Punkt (Schlüssel `Date.toDateString()`).
 */
export function MonthCalendar({ value, onChange, marked, start }: {
  value: { from: number; to: number } | null; onChange: (v: { from: number; to: number }) => void; marked: ReadonlySet<string>; /** Monat beim Öffnen */ start: number;
}) {
  const c = useColors();
  const [month, setMonth] = useState(() => new Date(new Date(start).getFullYear(), new Date(start).getMonth(), 1));
  const y = month.getFullYear();
  const m = month.getMonth();
  const offset = (month.getDay() + 6) % 7; // Montag zuerst
  const today = new Date().toDateString();

  function pick(t: number) {
    // Nur ein einzelner Tag lässt sich zum Zeitraum erweitern, danach beginnt die Auswahl neu
    if (!value || value.from !== value.to || t === value.from) return onChange({ from: t, to: t });
    onChange({ from: Math.min(value.from, t), to: Math.max(value.from, t) });
  }

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ flex: 1, fontSize: 17, fontWeight: '700', color: c.text }}>{month.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })}</Text>
        <RoundButton icon={ChevronLeft} label="Voriger Monat" onPress={() => setMonth(new Date(y, m - 1, 1))} />
        <RoundButton icon={ChevronRight} label="Nächster Monat" style={{ marginLeft: 8 }} onPress={() => setMonth(new Date(y, m + 1, 1))} />
      </View>
      <View style={styles.week}>
        {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((d) => <Text key={d} style={[styles.head, { color: c.muted }]}>{d}</Text>)}
      </View>
      {/* immer sechs Wochen, damit das Fenster beim Blättern gleich hoch bleibt */}
      {Array.from({ length: 6 }, (_, w) => (
        <View key={w} style={styles.week}>
          {Array.from({ length: 7 }, (_, i) => {
            const d = new Date(at(y, m, w * 7 + i - offset + 1));
            const inside = d.getMonth() === m;
            const t = +d;
            const on = !!value && t >= value.from && t <= value.to;
            const edge = !!value && (t === value.from || t === value.to);
            if (!inside) return <View key={i} style={styles.cell} />;
            return (
              <Pressable key={i} onPress={() => pick(t)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={d.toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' })} style={styles.cell}>
                <View style={[styles.day, on && { backgroundColor: edge ? c.accent : c.accentSoft }, !on && d.toDateString() === today && { borderWidth: 1.5, borderColor: c.accent }]}>
                  <Text style={{ fontSize: 15, fontWeight: edge ? '700' : '500', color: edge ? c.onAccent : on ? c.accentText : c.text }} allowFontScaling={false}>{d.getDate()}</Text>
                  <View style={[styles.dot, { backgroundColor: marked.has(d.toDateString()) ? (edge ? c.onAccent : c.accent) : 'transparent' }]} />
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  week: { flexDirection: 'row' },
  head: { flex: 1, textAlign: 'center', fontSize: 13, fontWeight: '600' },
  cell: { flex: 1, height: 40, alignItems: 'center', justifyContent: 'center' },
  day: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 4, height: 4, borderRadius: 2, marginTop: 1 },
});
