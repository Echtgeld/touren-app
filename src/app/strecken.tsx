import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Text } from 'react-native';

import { RouteRow } from '@/components/RouteRow';
import { listTours, type Tour } from '@/lib/db';
import { PAGE } from '@/lib/platform';
import { inRange, parseScope, scopeFilter, scopeText } from '@/lib/statsScope';
import { useRepeatedRoutes } from '@/lib/useRoutes';
import { useColors } from '@/theme/colors';

/** Alle Strecken, die in der Auswahl der Statistik mindestens zweimal gemacht wurden */
export default function RoutesScreen() {
  const c = useColors();
  const { sport, sammlung, from, to, title } = useLocalSearchParams<{ sport?: string; sammlung?: string; from?: string; to?: string; title?: string }>();
  const [tours, setTours] = useState<Tour[]>([]);
  useFocusEffect(useCallback(() => setTours(listTours()), []));
  const { counts, scope } = useMemo(() => {
    const s = parseScope({ sport, sammlung, from, to, title });
    const fits = scopeFilter(s);
    return { counts: (t: Tour) => fits(t.sport, t.id) && inRange(t.started_at, s), scope: scopeText(s) };
  }, [sport, sammlung, from, to, title]);
  const groups = useRepeatedRoutes(tours, counts);
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: 'Meine Strecken' }} />
      <FlatList
        style={{ backgroundColor: c.bg }}
        contentContainerStyle={[{ paddingHorizontal: 16, paddingBottom: 40 }, PAGE]}
        data={groups ?? []}
        keyExtractor={(g) => String(g.base.id)}
        ListHeaderComponent={
          groups?.length ? (
            <Text style={{ fontSize: 15, color: c.muted, paddingVertical: 10 }}>
              {groups.length === 1 ? '1 Strecke' : `${groups.length} Strecken`} mit mindestens zwei Fahrten{scope ? ` · ${scope}` : ''}
            </Text>
          ) : null
        }
        ListEmptyComponent={<Text style={{ fontSize: 15, color: c.muted, paddingVertical: 10 }}>{groups ? 'Noch keine Strecke mehrfach gemacht.' : 'Touren werden verglichen …'}</Text>}
        renderItem={({ item, index }) => <RouteRow group={item} first={index === 0} />}
      />
    </>
  );
}
