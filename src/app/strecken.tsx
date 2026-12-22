import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Text } from 'react-native';

import { RouteRow } from '@/components/RouteRow';
import { getSport, listTours, type Tour } from '@/lib/db';
import { PAGE } from '@/lib/platform';
import { useRepeatedRoutes } from '@/lib/useRoutes';
import { useColors } from '@/theme/colors';

/** Alle Strecken, die mindestens zweimal gefahren wurden */
export default function RoutesScreen() {
  const c = useColors();
  const p = useLocalSearchParams<{ sport?: string }>();
  const sport = p.sport && p.sport !== 'alle' ? p.sport : null;
  const [tours, setTours] = useState<Tour[]>([]);
  useFocusEffect(useCallback(() => setTours(listTours()), []));
  const groups = useRepeatedRoutes(tours)?.filter((g) => !sport || g.base.sport === sport);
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
              {groups.length === 1 ? '1 Strecke' : `${groups.length} Strecken`} mit mindestens zwei Fahrten{sport ? ` · ${getSport(sport)?.name}` : ''}
            </Text>
          ) : null
        }
        ListEmptyComponent={<Text style={{ fontSize: 15, color: c.muted, paddingVertical: 10 }}>{groups ? 'Noch keine Strecke mehrfach gefahren.' : 'Touren werden verglichen …'}</Text>}
        renderItem={({ item, index }) => <RouteRow group={item} first={index === 0} />}
      />
    </>
  );
}
