import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ToursOverview } from '@/components/ToursOverview';
import { getSetting, listTours, type Tour } from '@/lib/db';
import { duration, km, meters } from '@/lib/format';
import { radius, useColors } from '@/theme/colors';

export default function ProfileScreen() {
  const c = useColors();
  const [tours, setTours] = useState<Tour[]>([]);
  const [name, setName] = useState('');

  const refresh = useCallback(() => {
    setTours(listTours());
    setName(getSetting('profileName') ?? '');
  }, []);
  useFocusEffect(refresh);

  const totals = useMemo(() => {
    const sum = (f: (t: Tour) => number) => tours.reduce((a, t) => a + f(t), 0);
    const first = tours.reduce((a, t) => Math.min(a, t.started_at), Infinity);
    return {
      distance: sum((t) => t.distance),
      ascent: sum((t) => t.ascent),
      time: sum((t) => t.moving_time),
      since: Number.isFinite(first) ? new Date(first).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }) : null,
    };
  }, [tours]);

  const initials = (name || 'Ich')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');

  const header = (
    <View style={{ gap: 16, marginBottom: 8 }}>
      <View style={styles.top}>
        <View style={[styles.avatar, { backgroundColor: c.accent }]}>
          <Text style={{ color: c.onAccent, fontSize: 26, fontWeight: '800' }}>{initials}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 22, fontWeight: '800', color: c.text }} numberOfLines={1}>{name || 'Mein Profil'}</Text>
          {totals.since && <Text style={{ fontSize: 14, color: c.muted }}>Unterwegs seit {totals.since}</Text>}
        </View>
      </View>
      <View style={[styles.totals, { backgroundColor: c.surface }]}>
        <Total label="Touren" value={String(tours.length)} />
        <Total label="Distanz" value={km(totals.distance)} />
        <Total label="Aufstieg" value={meters(totals.ascent)} />
        <Total label="Zeit" value={duration(totals.time)} />
      </View>
      <Text style={{ fontSize: 20, fontWeight: '800', color: c.text, marginTop: 4 }}>Meine Touren</Text>
    </View>
  );

  return <ToursOverview header={header} onChanged={refresh} />;

  function Total({ label, value }: { label: string; value: string }) {
    return (
      <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
        <Text style={{ fontSize: 16, fontWeight: '800', color: c.text }} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
        <Text style={{ fontSize: 12, color: c.muted }}>{label}</Text>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  totals: { flexDirection: 'row', paddingVertical: 14, paddingHorizontal: 6, borderRadius: radius.card },
});
