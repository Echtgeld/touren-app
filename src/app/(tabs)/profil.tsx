import { router, useFocusEffect } from 'expo-router';
import { ShieldAlert } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar, AVATARS } from '@/components/Avatar';
import { ToursOverview } from '@/components/ToursOverview';
import { daysSinceBackup } from '@/lib/backup';
import { getSetting, listPeakVisits, listSports, listTours, type Sport, type Tour } from '@/lib/db';
import { duration, km, meters } from '@/lib/format';
import { iconFor } from '@/lib/sports';
import { radius, useColors } from '@/theme/colors';

export default function ProfileScreen() {
  const c = useColors();
  const [tours, setTours] = useState<Tour[]>([]);
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState(AVATARS[0]);
  const [sports, setSports] = useState<Sport[]>([]);
  const [backupDays, setBackupDays] = useState<number | null>(null);
  const [totalsMode, setTotalsMode] = useState('gesamt');

  const refresh = useCallback(() => {
    setTours(listTours());
    setName(getSetting('profileName') ?? '');
    setAvatar(getSetting('profileAvatar') ?? AVATARS[0]);
    setSports(listSports());
    setBackupDays(daysSinceBackup());
    setTotalsMode(getSetting('profileTotals') ?? 'gesamt');
  }, []);
  useFocusEffect(refresh);

  // Summen oben: alle Touren oder nur dieses Jahr (Einstellungen → Profil)
  const yearOnly = totalsMode === 'jahr';
  const sumTours = useMemo(() => {
    if (!yearOnly) return tours;
    const from = new Date(new Date().getFullYear(), 0, 1).getTime();
    return tours.filter((t) => t.started_at >= from);
  }, [tours, yearOnly]);
  const totals = useMemo(() => {
    const sum = (f: (t: Tour) => number) => sumTours.reduce((a, t) => a + f(t), 0);
    const first = tours.reduce((a, t) => Math.min(a, t.started_at), Infinity);
    return {
      distance: sum((t) => t.distance),
      ascent: sum((t) => t.ascent),
      time: sum((t) => t.moving_time),
      // verschiedene Gipfel dieser Touren
      peaks: (() => {
        const ids = new Set(sumTours.map((t) => t.id));
        return new Set(listPeakVisits().filter((v) => ids.has(v.tour_id)).map((v) => v.id)).size;
      })(),
      since: Number.isFinite(first) ? new Date(first).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }) : null,
    };
  }, [tours, sumTours]);

  const perSport = useMemo(() => {
    const m: Record<string, { n: number; d: number; a: number }> = {};
    for (const t of sumTours) {
      const x = (m[t.sport] ??= { n: 0, d: 0, a: 0 });
      x.n++;
      x.d += t.distance;
      x.a += t.ascent;
    }
    return Object.entries(m).sort((a, b) => b[1].d - a[1].d);
  }, [sumTours]);

  const totalItems = [
    { label: 'Touren', value: String(sumTours.length) },
    { label: 'Zeit', value: duration(totals.time) },
    { label: 'Distanz', value: km(totals.distance) },
    { label: 'Aufstieg', value: meters(totals.ascent) },
    { label: 'Gipfel', value: String(totals.peaks) },
  ];
  // Alle Werte in derselben Schriftgröße: die längste Zahl bestimmt, wie groß alle sind
  const longest = Math.max(...totalItems.map((x) => x.value.length));
  const totalSize = longest <= 7 ? 15 : longest <= 8 ? 14 : longest <= 9 ? 13 : 12;

  const needBackup = tours.length >= 3 && (backupDays == null || backupDays > 30);

  const header = (
    <View style={{ gap: 16, marginBottom: 8 }}>
      <View style={styles.top}>
        <Avatar emoji={avatar} size={64} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 22, fontWeight: '800', color: c.text }} numberOfLines={1}>{name || 'Mein Profil'}</Text>
          {totals.since && <Text style={{ fontSize: 14, color: c.muted }}>Unterwegs seit {totals.since}{yearOnly ? ` · Summen ${new Date().getFullYear()}` : ''}</Text>}
        </View>
      </View>
      <View style={[styles.totals, { backgroundColor: c.surface }]}>
        {totalItems.map((x) => (
          <Total key={x.label} label={x.label} value={x.value} size={totalSize} />
        ))}
      </View>
      {perSport.length > 1 && (
        <View style={[styles.totals, { backgroundColor: c.surface, flexDirection: 'column', gap: 10, paddingHorizontal: 14 }]}>
          {perSport.map(([id, x]) => {
            const sp = sports.find((s) => s.id === id);
            const Icon = iconFor(sp?.icon);
            return (
              <View key={id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Icon size={18} color={c.accent} />
                <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: c.text }} numberOfLines={1}>{sp?.name ?? id}</Text>
                <Text style={{ fontSize: 14, color: c.muted }}>
                  {x.n} · {km(x.d)} · ↗ {meters(x.a)}
                </Text>
              </View>
            );
          })}
        </View>
      )}
      {needBackup && (
        <Pressable onPress={() => router.navigate('/einstellungen')} style={[styles.banner, { backgroundColor: c.accentSoft }]}>
          <ShieldAlert size={20} color={c.accentText} />
          <Text style={{ flex: 1, color: c.accentText, fontSize: 14, lineHeight: 19 }}>
            {backupDays == null ? 'Du hast noch nie eine Sicherung gemacht.' : `Deine letzte Sicherung ist ${backupDays} Tage alt.`} Tippe hier, um in den Einstellungen eine zu erstellen.
          </Text>
        </Pressable>
      )}
    </View>
  );

  return <ToursOverview header={header} onChanged={refresh} />;

  function Total({ label, value, size }: { label: string; value: string; size: number }) {
    return (
      // eine Zeile, alle Werte gleich groß, kein Umbruch
      <View style={{ flex: 1, alignItems: 'center', gap: 2, paddingHorizontal: 1 }}>
        <Text style={{ fontSize: size, fontWeight: '700', color: c.text }} numberOfLines={1} allowFontScaling={false}>{value}</Text>
        <Text style={{ fontSize: 12, color: c.muted }} numberOfLines={1} allowFontScaling={false}>{label}</Text>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.card },
  totals: { flexDirection: 'row', paddingVertical: 14, paddingHorizontal: 6, borderRadius: radius.card },
});
