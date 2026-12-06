import { router, useFocusEffect } from 'expo-router';
import { Plus, Signpost } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { EmptyState } from '@/components/EmptyState';
import { RouteThumb } from '@/components/RouteThumb';
import { Button } from '@/components/ui';
import { listPlans, listSports, type Plan, type Sport } from '@/lib/db';
import { duration, km, meters } from '@/lib/format';
import { iconFor } from '@/lib/sports';
import { useColors } from '@/theme/colors';

/** Geplante Touren: Liste und „Neue Tour planen“ */
export default function PlansScreen() {
  const c = useColors();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [sports, setSports] = useState<Sport[]>([]);
  useFocusEffect(
    useCallback(() => {
      setPlans(listPlans());
      setSports(listSports());
    }, []),
  );

  return (
    <FlatList
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}
      data={plans}
      keyExtractor={(p) => String(p.id)}
      ListHeaderComponent={
        <View style={{ gap: 8, marginBottom: 4 }}>
          <Button icon={Plus} title="Neue Tour planen" onPress={() => router.push('/plan/neu')} />
          <Text style={{ fontSize: 13, color: c.muted }}>
            Punkte auf die Karte tippen, die App sucht den Weg dazwischen (Routendienst BRouter). Danach „Nachfahren“ oder als GPX teilen.
          </Text>
        </View>
      }
      ListEmptyComponent={<EmptyState icon={Signpost} title="Noch keine geplanten Touren" text="Plane deine nächste Tour und lass sie dir beim Aufzeichnen als Linie anzeigen." />}
      renderItem={({ item }) => {
        const sp = sports.find((s) => s.id === item.sport);
        const Icon = iconFor(sp?.icon);
        const line = JSON.stringify((JSON.parse(item.line) as number[][]).filter((_, i, a) => i % Math.max(1, Math.floor(a.length / 300)) === 0).map((p) => [p[0], p[1]]));
        return (
          <Pressable onPress={() => router.push(`/plan/${item.id}`)} style={styles.row}>
            <RouteThumb line={line} id={-item.id} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={{ fontSize: 18, fontWeight: '700', color: c.text }} numberOfLines={1}>{item.name}</Text>
              <Text style={{ fontSize: 15, color: c.text }}>
                {duration(item.duration)} · {km(item.distance)}{item.routed ? ` · ↗ ${meters(item.ascent)}` : ''}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon size={14} color={c.muted} />
                <Text style={{ fontSize: 13, color: c.muted }}>{sp?.name ?? 'Tour'} · geplant</Text>
              </View>
            </View>
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 14, alignItems: 'center' },
});
