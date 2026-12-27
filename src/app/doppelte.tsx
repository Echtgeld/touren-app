import { router, Stack, useFocusEffect } from 'expo-router';
import { ChevronRight, CopyCheck } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { EmptyState } from '@/components/EmptyState';
import { RouteThumb } from '@/components/RouteThumb';
import { Button, Card } from '@/components/ui';
import { getSport, listAllTours, type Tour } from '@/lib/db';
import { findDuplicates, keepAll, keepOnly } from '@/lib/duplicates';
import { dateLong, duration, km, meters, time } from '@/lib/format';
import { PAGE } from '@/lib/platform';
import { useColors } from '@/theme/colors';

/** Touren, die zur gleichen Zeit mehrfach vorhanden sind. Gelöscht wird nur, was hier ausgewählt und bestätigt wird. */
export default function DuplicatesScreen() {
  const c = useColors();
  const [groups, setGroups] = useState<Tour[][]>([]);
  const reload = useCallback(() => setGroups(findDuplicates(listAllTours())), []);
  useFocusEffect(reload);

  function keep(t: Tour, group: Tour[]) {
    const n = group.length - 1;
    Alert.alert(
      `„${t.name}“ behalten?`,
      `${n === 1 ? 'Die andere Tour wird' : `Die ${n} anderen Touren werden`} gelöscht. Das kann nicht rückgängig gemacht werden. Sammlungen, Sterne und Notiz werden übernommen, wo sie fehlen.`,
      [
        { text: 'Abbrechen', style: 'cancel' },
        { text: 'Andere löschen', style: 'destructive', onPress: () => { keepOnly(t, group); reload(); } },
      ],
    );
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: 'Doppelte Touren' }} />
      <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={[{ padding: 16, gap: 14, paddingBottom: 40 }, PAGE]}>
        {groups.length === 0 ? (
          <EmptyState icon={CopyCheck} title="Keine doppelten Touren" text="Hier erscheinen Touren, die zur gleichen Zeit zweimal vorhanden sind, z. B. selbst aufgezeichnet und importiert." />
        ) : (
          <Text style={{ fontSize: 15, lineHeight: 21, color: c.muted }}>Diese Touren sind zur gleichen Zeit in derselben Gegend vorhanden. Du entscheidest, welche bleibt. Zum Vergleichen kannst du jede öffnen.</Text>
        )}
        {groups.map((g) => (
          <Card key={g.map((t) => t.id).join()} style={{ gap: 6 }}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: c.text }}>{dateLong(g[0].started_at)}</Text>
            {g.map((t) => (
              <View key={t.id} style={[styles.tour, { borderTopColor: c.line }]}>
                <Pressable onPress={() => router.push(`/tour/${t.id}`)} style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
                  <RouteThumb line={t.line} id={t.id} size={72} />
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={{ fontSize: 17, fontWeight: '700', color: c.text }} numberOfLines={1}>{t.name}</Text>
                    <Text style={{ fontSize: 15, color: c.text }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{duration(t.moving_time)} · {km(t.distance)} · ↗ {meters(t.ascent)}</Text>
                    <Text style={{ fontSize: 13, color: c.muted }} numberOfLines={1}>
                      {getSport(t.sport)?.name ?? 'Tour'} · {time(t.started_at)}–{time(t.ended_at ?? t.started_at)} · {t.source === 'gpx' ? 'importiert' : 'aufgezeichnet'}
                    </Text>
                  </View>
                  <ChevronRight size={20} color={c.muted} />
                </Pressable>
                <Button title="Diese behalten" onPress={() => keep(t, g)} />
              </View>
            ))}
            <Button style={{ marginTop: 6 }} variant="secondary" title={g.length === 2 ? 'Beide behalten' : 'Alle behalten'} onPress={() => { keepAll(g); reload(); }} />
          </Card>
        ))}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  tour: { gap: 8, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
