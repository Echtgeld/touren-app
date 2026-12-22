import { router, useFocusEffect } from 'expo-router';
import { ArrowDownUp, CloudUpload, Mountain, Plus, Signpost } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { Chip, ChipRow } from '@/components/Chip';
import { EmptyState } from '@/components/EmptyState';
import { useTabBarSpace } from '@/components/FloatingTabBar';
import { GpxImportSheet } from '@/components/GpxImportSheet';
import { Stars } from '@/components/Stars';
import { OptionSheet } from '@/components/OptionSheet';
import { RouteThumb } from '@/components/RouteThumb';
import { Button } from '@/components/ui';
import { getLastSport, getSetting, listPlans, listSports, type Plan, type Sport, setSetting } from '@/lib/db';
import { PLAN_SORTS } from '@/lib/defaults';
import { duration, km, meters } from '@/lib/format';
import { type OwnPace, ownPace, planTime, type PlanTime } from '@/lib/planTime';
import { IS_WEB, PAGE } from '@/lib/platform';
import { SportSymbol } from '@/components/SportSymbol';
import { useColors } from '@/theme/colors';

/** Geplante Touren: Liste und „Neue Tour planen“ */
export default function PlansScreen() {
  const c = useColors();
  const barSpace = useTabBarSpace();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [sports, setSports] = useState<Sport[]>([]);
  const [sort, setSort] = useState(getSetting('planSort') ?? 'neu');
  const [sheet, setSheet] = useState<'sort' | 'import' | null>(null);
  // Zeit je Planung nach der Einstellung „Zeit beim Planen“
  const times = useMemo(() => {
    const paces = new Map<string, OwnPace>();
    const out = new Map<number, PlanTime>();
    for (const p of plans) {
      if (!paces.has(p.sport)) paces.set(p.sport, ownPace(p.sport));
      out.set(p.id, planTime(JSON.parse(p.line), p.sport, p.duration, paces.get(p.sport)));
    }
    return out;
  }, [plans]);
  const sorted = useMemo(() => {
    const by: Record<string, (a: Plan, b: Plan) => number> = {
      neu: (a, b) => b.created_at - a.created_at,
      alt: (a, b) => a.created_at - b.created_at,
      name: (a, b) => a.name.localeCompare(b.name, 'de'),
      'name-za': (a, b) => b.name.localeCompare(a.name, 'de'),
      distanz: (a, b) => a.distance - b.distance,
      dauer: (a, b) => times.get(a.id)!.main - times.get(b.id)!.main,
      aufstieg: (a, b) => a.ascent - b.ascent,
      sterne: (a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.created_at - a.created_at,
    };
    return [...plans].sort(by[sort] ?? by.neu);
  }, [plans, sort, times]);

  useFocusEffect(
    useCallback(() => {
      setPlans(listPlans());
      setSports(listSports());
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
          <Button icon={Plus} title="Neue Tour planen" onPress={() => router.push('/plan/neu')} />
          <Button icon={Mountain} title="Gipfel in deiner Nähe" variant="secondary" onPress={() => router.push('/gipfelkarte')} />
          <ChipRow count={2}>
            <Chip label="Sortieren" icon={<ArrowDownUp size={15} color={c.text} />} onPress={() => setSheet('sort')} />
            <Chip wide label="GPX importieren" icon={<CloudUpload size={15} color={c.text} />} onPress={() => setSheet('import')} />
          </ChipRow>
          <OptionSheet
            visible={sheet === 'sort'}
            title="Sortieren nach"
            value={sort}
            options={PLAN_SORTS}
            onSelect={(v) => {
              setSort(v);
              setSetting('planSort', v);
            }}
            onClose={() => setSheet(null)}
          />
          <GpxImportSheet
            visible={sheet === 'import'}
            kind="planungen"
            fallbackSport={getLastSport() ?? sports[0]?.id ?? 'wandern'}
            onClose={() => setSheet(null)}
            onDone={(single) => {
              setPlans(listPlans());
              if (single) router.push(`/plan/${single}`);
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
          <Pressable onPress={() => router.push(`/plan/${item.id}`)} style={styles.row}>
            <RouteThumb line={line} id={-item.id} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={{ fontSize: 18, fontWeight: '700', color: c.text }} numberOfLines={1}>{item.name}</Text>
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
