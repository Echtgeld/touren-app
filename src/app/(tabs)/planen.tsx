import { router, useFocusEffect } from 'expo-router';
import { CloudUpload, Mountain, Plus, Signpost } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { Chip, ChipGap, ChipRow } from '@/components/Chip';
import { EmptyState } from '@/components/EmptyState';
import { useTabBarSpace } from '@/components/FloatingTabBar';
import { GpxImportSheet } from '@/components/GpxImportSheet';
import { Stars } from '@/components/Stars';
import { RouteThumb } from '@/components/RouteThumb';
import { SortButton } from '@/components/SortButton';
import { Button } from '@/components/ui';
import { getLastSport, getSetting, listPlans, type Plan, type Sport, setSetting, tourSports } from '@/lib/db';
import { duration, km, meters } from '@/lib/format';
import { type OwnPace, ownPace, planAverage, planTime, type PlanTime } from '@/lib/planTime';
import { IS_WEB, PAGE } from '@/lib/platform';
import { parseSort, sorter, type Sorting, sortText, TOUR_SORTS } from '@/lib/sort';
import { SportSymbol } from '@/components/SportSymbol';
import { useColors } from '@/theme/colors';

/** Geplante Touren: Liste und „Neue Tour planen“ */
export default function PlansScreen() {
  const c = useColors();
  const barSpace = useTabBarSpace();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [sports, setSports] = useState<Sport[]>([]);
  const [sort, setSortState] = useState(() => parseSort(getSetting('planSort'), TOUR_SORTS));
  const setSort = (s: Sorting) => {
    setSortState(s);
    setSetting('planSort', sortText(s));
  };
  const [sheet, setSheet] = useState<'import' | null>(null);
  // Zeit je Planung nach der Einstellung „Zeit beim Planen“
  const times = useMemo(() => {
    const paces = new Map<string, OwnPace>();
    const out = new Map<number, PlanTime>();
    for (const p of plans) {
      if (!paces.has(p.sport)) paces.set(p.sport, ownPace(p.sport));
      out.set(p.id, planTime(JSON.parse(p.line), p.sport, planAverage(p), paces.get(p.sport)));
    }
    return out;
  }, [plans]);
  const sorted = useMemo(() => {
    const newest = (a: Plan, b: Plan) => b.created_at - a.created_at;
    const by: Record<string, (a: Plan, b: Plan) => number> = {
      datum: (a, b) => a.created_at - b.created_at,
      name: (a, b) => a.name.localeCompare(b.name, 'de'),
      distanz: (a, b) => a.distance - b.distance,
      dauer: (a, b) => times.get(a.id)!.main - times.get(b.id)!.main,
      aufstieg: (a, b) => a.ascent - b.ascent,
      sterne: (a, b) => (a.rating ?? 0) - (b.rating ?? 0),
    };
    return [...plans].sort(sorter(sort.dir, by[sort.by], newest));
  }, [plans, sort, times]);

  useFocusEffect(
    useCallback(() => {
      setPlans(listPlans());
      setSports(tourSports());
    }, []),
  );

  return (
    <FlatList
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={[{ padding: 16, gap: 12, paddingBottom: barSpace + 24 }, PAGE]}
      data={sorted}
      keyExtractor={(p) => String(p.id)}
      ListHeaderComponent={
        <View style={{ gap: 12, marginBottom: 4 }}>
          <Button icon={Plus} title="Neue Tour planen" onPress={() => router.push('/plan/neu?from=planen')} />
          <Button icon={Mountain} title="Gipfel in deiner Nähe" variant="secondary" onPress={() => router.push('/gipfelkarte')} />
          <ChipRow count={3}>
            <SortButton fields={TOUR_SORTS} value={sort} onChange={setSort} />
            <Chip label="Import" icon={<CloudUpload size={15} color={c.text} />} onPress={() => setSheet('import')} />
            <ChipGap wide />
          </ChipRow>
          <GpxImportSheet
            visible={sheet === 'import'}
            kind="planungen"
            fallbackSport={getLastSport() ?? sports[0]?.id ?? 'wandern'}
            onClose={() => setSheet(null)}
            onDone={(single) => {
              setPlans(listPlans());
              if (single) router.push(`/plan/${single}?from=planen`);
            }}
          />
        </View>
      }
      ListEmptyComponent={<EmptyState icon={Signpost} title="Noch keine Planungen" text={IS_WEB ? 'Plane hier deine nächste Tour. Nach dem Abgleich kannst du sie am iPhone nachfahren.' : 'Plane deine nächste Tour und lass sie dir beim Aufzeichnen als Linie anzeigen.'} />}
      renderItem={({ item }) => {
        const sp = sports.find((s) => s.id === item.sport);
        const time = times.get(item.id)!;
        const both = time.mode === 'beide' && time.own != null;
        const line = JSON.stringify((JSON.parse(item.line) as number[][]).filter((_, i, a) => i % Math.max(1, Math.floor(a.length / 300)) === 0).map((p) => [p[0], p[1]]));
        return (
          <Pressable onPress={() => router.push(`/plan/${item.id}?from=planen`)} style={styles.row}>
            <RouteThumb line={line} id={-item.id} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={{ fontSize: 17, fontWeight: '700', color: c.text }} numberOfLines={1}>{item.name}</Text>
              {both && (
                <Text style={{ fontSize: 15, color: c.text }} numberOfLines={1}>
                  Du {duration(time.own!)} · Durchschnitt {duration(time.average)}
                </Text>
              )}
              <Text style={{ fontSize: 15, color: c.text }}>
                {both ? '' : `${duration(time.main)} · `}{km(item.distance)} · ↗ {item.routed ? meters(item.ascent) : '–'}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <SportSymbol icon={sp?.icon} size={14} />
                <Text style={{ fontSize: 13, color: c.muted }}>
                  {sp?.name ?? 'Tour'} · {item.source === 'gpx' ? 'GPX' : item.source === 'tour' ? 'aus Tour' : 'geplant'}
                </Text>
                <View style={{ marginLeft: 4 }}>
                  <Stars value={item.rating} size={12} />
                </View>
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
