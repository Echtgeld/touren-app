import { router, useFocusEffect } from 'expo-router';
import { ArrowDownUp, FileUp, Plus, Signpost } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { EmptyState } from '@/components/EmptyState';
import { useTabBarSpace } from '@/components/FloatingTabBar';
import { Stars } from '@/components/Stars';
import { OptionSheet } from '@/components/OptionSheet';
import { RouteThumb } from '@/components/RouteThumb';
import { Button } from '@/components/ui';
import { getLastSport, getSetting, listPlans, listSports, type Plan, type Sport, setSetting } from '@/lib/db';
import { duration, km, meters } from '@/lib/format';
import { importGpxAsPlans } from '@/lib/importExport';
import { iconFor } from '@/lib/sports';
import { radius, useColors } from '@/theme/colors';

const SORTS = [
  { id: 'neu', label: 'Datum (neueste zuerst)' },
  { id: 'alt', label: 'Datum (älteste zuerst)' },
  { id: 'name', label: 'Name A–Z' },
  { id: 'name-za', label: 'Name Z–A' },
  { id: 'distanz', label: 'Distanz' },
  { id: 'aufstieg', label: 'Aufstieg' },
  { id: 'sterne', label: 'Sterne (beste zuerst)' },
];

/** Geplante Touren: Liste und „Neue Tour planen“ */
export default function PlansScreen() {
  const c = useColors();
  const barSpace = useTabBarSpace();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [sports, setSports] = useState<Sport[]>([]);
  const [sort, setSort] = useState(getSetting('planSort') ?? 'neu');
  const [sheet, setSheet] = useState(false);
  const sorted = useMemo(() => {
    const by: Record<string, (a: Plan, b: Plan) => number> = {
      neu: (a, b) => b.created_at - a.created_at,
      alt: (a, b) => a.created_at - b.created_at,
      name: (a, b) => a.name.localeCompare(b.name, 'de'),
      'name-za': (a, b) => b.name.localeCompare(a.name, 'de'),
      distanz: (a, b) => b.distance - a.distance,
      aufstieg: (a, b) => b.ascent - a.ascent,
      sterne: (a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.created_at - a.created_at,
    };
    return [...plans].sort(by[sort] ?? by.neu);
  }, [plans, sort]);

  async function importGpx() {
    const res = await importGpxAsPlans(getLastSport() ?? sports[0]?.id ?? 'wandern');
    if (!res) return;
    setPlans(listPlans());
    if (res.ids.length === 1 && res.failed === 0) return router.push(`/plan/${res.ids[0]}`);
    Alert.alert('GPX importiert', `${res.ids.length} Planung${res.ids.length === 1 ? '' : 'en'} übernommen${res.failed ? `, ${res.failed} Datei${res.failed === 1 ? '' : 'en'} nicht lesbar` : ''}.`);
  }

  useFocusEffect(
    useCallback(() => {
      setPlans(listPlans());
      setSports(listSports());
    }, []),
  );

  return (
    <FlatList
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: barSpace + 24 }}
      data={sorted}
      keyExtractor={(p) => String(p.id)}
      ListHeaderComponent={
        <View style={{ gap: 8, marginBottom: 4 }}>
          <Button icon={Plus} title="Neue Tour planen" onPress={() => router.push('/plan/neu')} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable onPress={importGpx} style={[styles.chip, { backgroundColor: c.surface2 }]}>
              <FileUp size={15} color={c.text} />
              <Text style={[styles.chipText, { color: c.text }]} allowFontScaling={false}>GPX importieren</Text>
            </Pressable>
            {plans.length > 1 && (
              <Pressable onPress={() => setSheet(true)} style={[styles.chip, { backgroundColor: c.surface2 }]}>
                <ArrowDownUp size={15} color={c.text} />
                <Text style={[styles.chipText, { color: c.text }]} allowFontScaling={false}>Sortieren</Text>
              </Pressable>
            )}
          </View>
          <OptionSheet
            visible={sheet}
            title="Sortieren nach"
            value={sort}
            options={SORTS}
            onSelect={(v) => {
              setSort(v);
              setSetting('planSort', v);
            }}
            onClose={() => setSheet(false)}
          />
          <Text style={{ fontSize: 13, color: c.muted }}>
            Punkte auf die Karte tippen, die App sucht den Weg dazwischen (Routendienst BRouter). Oder eine GPX-Datei als Planung übernehmen. Danach „Nachfahren“ oder als GPX teilen.
          </Text>
        </View>
      }
      ListEmptyComponent={<EmptyState icon={Signpost} title="Noch keine Planungen" text="Plane deine nächste Tour und lass sie dir beim Aufzeichnen als Linie anzeigen." />}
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
                {duration(item.duration)} · {km(item.distance)} · ↗ {item.routed ? meters(item.ascent) : '–'}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon size={14} color={c.muted} />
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
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.m },
  chipText: { fontSize: 14, fontWeight: '600' },
});
