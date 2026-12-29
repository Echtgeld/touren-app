import { router, useFocusEffect } from 'expo-router';
import { CloudUpload, Mountain, Plus, Repeat, Signpost } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { ActiveFilters, Chip } from '@/components/Chip';
import { EmptyState } from '@/components/EmptyState';
import { useTabBarSpace } from '@/components/FloatingTabBar';
import { GpxImportSheet } from '@/components/GpxImportSheet';
import { useFilterButton } from '@/components/FilterButton';
import { SearchField } from '@/components/SearchField';
import { SortButton } from '@/components/SortButton';
import { SportFilterSheet } from '@/components/SportFilterSheet';
import { activeFilters, type ListFilter, ListFilterSheet, NO_LIST_FILTER } from '@/components/TourFilterSheets';
import { TourRow } from '@/components/TourRow';
import { Button } from '@/components/ui';
import { getLastSport, getSetting, getSport, listPlans, listTours, type Plan, type Sport, setSetting, speedKindOf, type Tour, tourSports } from '@/lib/db';
import { dateLong, duration, km, meters } from '@/lib/format';
import { type OwnPace, ownPace, planAverage, planTime, type PlanTime } from '@/lib/planTime';
import { IS_WEB, PAGE } from '@/lib/platform';
import { parseSort, sorter, type Sorting, sortText, TOUR_SORTS } from '@/lib/sort';
import { fillPlanPlaces, planPlace } from '@/lib/places';
import { doneAt, linkPlans } from '@/lib/planLink';
import { boxOf } from '@/lib/mapFit';
import { regionWith, useRegions } from '@/lib/offline';
import { planPeaks } from '@/lib/planPeaks';
import { tourMatcher } from '@/lib/tourFilter';
import { useColors } from '@/theme/colors';

/** Zeit, die in der Liste zuerst steht */
const shownTime = (t: PlanTime) => (t.mode === 'beide' && t.own != null ? t.own : t.main);

/** Geplante Touren: Liste, darüber „Neue Tour“, „Gipfel“ und „Rundtour“ */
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
  const [sheet, setSheet] = useState<'import' | 'filter' | 'sport' | null>(null);
  const [filter, setFilter] = useState<ListFilter>(NO_LIST_FILTER);
  const [query, setQuery] = useState('');
  const [sportSel, setSportSel] = useState<string[]>([]);
  // Touren, die zu einer Planung passen (planLink.ts)
  const [tours, setTours] = useState<Tour[]>([]);
  const runs = useMemo(() => linkPlans(plans, tours, speedKindOf), [plans, tours]);
  // Planungen, deren ganzer Weg in einer fertig geladenen Offline-Karte liegt
  const { regions } = useRegions();
  const offline = useMemo(() => {
    const ready = regions.filter((r) => r.done);
    return new Set(ready.length ? plans.filter((p) => {
      const box = boxOf(JSON.parse(p.line) as number[][]);
      return box && regionWith(box, ready);
    }).map((p) => p.id) : []);
  }, [plans, regions]);
  const [places, setPlaces] = useState(0);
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
  // Nur Sportarten, zu denen es eine Planung gibt. Eine gewählte, die es nicht mehr gibt, zählt nicht mit.
  const usedSports = useMemo(() => {
    const ids = [...new Set(plans.map((p) => p.sport))];
    return [...sports.filter((s) => ids.includes(s.id)), ...ids.filter((id) => !sports.some((s) => s.id === id)).flatMap((id) => getSport(id) ?? [])];
  }, [plans, sports]);
  const activeSel = useMemo(() => sportSel.filter((id) => usedSports.some((s) => s.id === id)), [sportSel, usedSports]);
  // Suche und Filter-Fenster, darauf wirkt der Sportart-Filter
  const asTour = (p: Plan) => ({ started_at: p.created_at, moving_time: shownTime(times.get(p.id)!), distance: p.distance, ascent: p.ascent, descent: p.descent, line: p.line, peaks: planPeaks(p).length });
  const find = (f: ListFilter) => {
    const q = query.trim().toLowerCase();
    const fits = tourMatcher(f.filter);
    return plans.filter((p) =>
      (f.status === 'alle' || !doneAt(p, runs.get(p.id) ?? []) === (f.status === 'offen'))
      && (!q || p.name.toLowerCase().includes(q) || (planPlace(p.line) ?? '').toLowerCase().includes(q))
      && fits(asTour(p)));
  };
  const found = useMemo(() => find(filter), [plans, runs, times, filter, query, places]); // eslint-disable-line react-hooks/exhaustive-deps
  const bySport = (list: Plan[], sel: string[]) => (sel.length ? list.filter((p) => sel.includes(p.sport)) : list);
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
    return found.filter((p) => !activeSel.length || activeSel.includes(p.sport)).sort(sorter(sort.dir, by[sort.by], newest));
  }, [found, activeSel, sort, times]);

  useFilterButton('Planen', () => setSheet('filter'));

  useFocusEffect(
    useCallback(() => {
      const all = listPlans();
      setPlans(all);
      setTours(listTours());
      setSports(tourSports());
      fillPlanPlaces(all, () => setPlaces((n) => n + 1));
    }, []),
  );

  return (
    <FlatList
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={[{ padding: 16, gap: 4, paddingBottom: barSpace + 24 }, PAGE]}
      data={sorted}
      keyExtractor={(p) => String(p.id)}
      ListHeaderComponent={
        <View style={{ gap: 12, marginBottom: 8 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button stacked icon={Plus} title="Neue Tour" style={{ flex: 1 }} onPress={() => router.push('/plan/neu?from=planen')} />
            <Button stacked icon={Mountain} title="Gipfel" variant="secondary" style={{ flex: 1 }} onPress={() => router.push('/gipfelkarte')} />
            <Button stacked icon={Repeat} title="Rundtour" variant="secondary" style={{ flex: 1 }} onPress={() => router.push('/plan/neu?from=planen&rundtour=1')} />
          </View>
          {/* aufgebaut wie bei den Touren */}
          <SearchField value={query} onChange={setQuery} />
          <View style={styles.wide}>
            <Chip wide label={activeSel.length === 0 ? 'Alle Sportarten' : activeSel.length === 1 ? getSport(activeSel[0])?.name ?? 'Sportart' : `${activeSel.length} Sportarten`} active={activeSel.length > 0} onPress={() => setSheet('sport')} />
            <SortButton fields={TOUR_SORTS} value={sort} onChange={setSort} />
            <Chip label="Import" icon={<CloudUpload size={15} color={c.text} />} onPress={() => setSheet('import')} />
          </View>
          <ActiveFilters items={activeFilters(filter, [], setFilter)} />
          <ListFilterSheet visible={sheet === 'filter'} plans value={filter} count={(f) => bySport(find(f), activeSel).length} pool={() => bySport(plans, activeSel).map(asTour)} onApply={setFilter} onClose={() => setSheet(null)} />
          <SportFilterSheet
            visible={sheet === 'sport'}
            plans
            sports={usedSports}
            value={activeSel}
            count={(sel) => bySport(found, sel).length}
            onApply={setSportSel}
            onClose={() => setSheet(null)}
          />
          <GpxImportSheet
            visible={sheet === 'import'}
            kind="planungen"
            fallbackSport={getLastSport() ?? sports[0]?.id ?? 'wandern'}
            onClose={() => setSheet(null)}
            onDone={(single) => {
              const all = listPlans();
              setPlans(all);
              fillPlanPlaces(all, () => setPlaces((n) => n + 1));
              if (single) router.push(`/plan/${single}?from=planen`);
            }}
          />
        </View>
      }
      ListEmptyComponent={
        !plans.length ? <EmptyState icon={Signpost} title="Noch keine Planungen" text={IS_WEB ? 'Plane hier deine nächste Tour. Nach dem Abgleich kannst du sie am iPhone nachfahren.' : 'Plane deine nächste Tour und fahre sie beim Aufzeichnen nach, mit Abbiegehinweisen.'} />
          : filter.status === 'gemacht' && !plans.some((p) => doneAt(p, runs.get(p.id) ?? [])) ? <EmptyState icon={Signpost} title="Noch keine gemacht" text="Sobald eine aufgezeichnete Tour einer Planung folgt, steht sie hier." />
            : <EmptyState icon={Signpost} title="Keine Planungen gefunden" text="Zu dieser Suche oder diesen Filtern gibt es keine Planung." />
      }
      renderItem={({ item }) => {
        const time = times.get(item.id)!;
        const both = time.mode === 'beide' && time.own != null;
        const line = JSON.stringify((JSON.parse(item.line) as number[][]).filter((_, i, a) => i % Math.max(1, Math.floor(a.length / 300)) === 0).map((p) => [p[0], p[1]]));
        const peaks = planPeaks(item).length;
        const done = doneAt(item, runs.get(item.id) ?? []);
        return (
          <TourRow
            id={-item.id}
            line={line}
            icon={getSport(item.sport)?.icon}
            name={item.name}
            rating={item.rating}
            values={[
              duration(shownTime(time)),
              both && `Ø ${duration(time.average)}`,
              km(item.distance),
              `↗ ${item.routed ? meters(item.ascent) : '–'}`,
              peaks > 0 && `▲ ${peaks}`,
            ]}
            done={done ? `Gemacht am ${dateLong(done)}` : null}
            info={[!done && `Geplant am ${dateLong(item.created_at)}`]}
            offline={offline.has(item.id)}
            place={planPlace(item.line)}
            onPress={() => router.push(`/plan/${item.id}?from=planen`)}
          />
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  wide: { flexDirection: 'row', gap: 6 },
});
