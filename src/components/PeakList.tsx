import { Check, Map as MapIcon, X } from 'lucide-react-native';
import { Fragment, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BottomSheet, CheckBox, SheetFooter } from '@/components/BottomSheet';
import { PeakPin } from '@/components/PeakLayer';
import { SortButton } from '@/components/SortButton';
import { Button, Segmented } from '@/components/ui';
import { km, meters } from '@/lib/format';
import { PEAK_SHOW, type PeakChoice, type PeakView, usePeakChoice } from '@/lib/peakList';
import { peakDist } from '@/lib/peakMap';
import { type PlannedPeaks, samePeaks } from '@/lib/peakPick';
import type { Peak } from '@/lib/peaks';
import type { LngLat } from '@/lib/routing';
import { PEAK_SORTS, sorter } from '@/lib/sort';
import { useColors } from '@/theme/colors';

const LIST_MAX = 60;

/** Gipfel des Ausschnitts zum Anhaken, die der Planung immer oben */
export function PeakRows({ choice: { reached, inView, show, sort }, view, me, planned, chosen, onToggle, onPick }: {
  choice: PeakChoice;
  view: PeakView | null;
  me: LngLat | null;
  planned: PlannedPeaks;
  chosen: Peak[];
  onToggle: (p: Peak) => void;
  /** Zeile angetippt */
  onPick: (p: Peak) => void;
}) {
  const c = useColors();
  const listed = useMemo(() => inView(view), [inView, view]);
  const ref = me ?? view?.center ?? null;
  const list = useMemo(() => {
    // Gipfel der Planung stehen immer oben, egal was die Karte zeigt
    const inPlan = new Set(planned.chosen.map((p) => p.id));
    const all = [...(show === 'Erreichte' ? [] : listed.missing), ...(show === 'Fehlende' ? [] : listed.done)].filter((p) => !inPlan.has(p.id)).map((p) => ({ p, d: ref ? peakDist(ref, p) : 0 }));
    if (sort.by === 'distanz') all.sort(sorter(sort.dir, (a, b) => a.d - b.d));
    // Gipfel ohne Höhenangabe stehen in beiden Richtungen am Ende
    else all.sort((a, b) => Number(a.p.ele == null) - Number(b.p.ele == null) || sorter<typeof a>(sort.dir, (x, y) => (x.p.ele ?? 0) - (y.p.ele ?? 0))(a, b));
    return { rows: all.slice(0, LIST_MAX), total: all.length };
  }, [listed, show, sort, ref, planned]);
  return (
    <>
      {/* Wovon aus gemessen wird, steht nur einmal oben, in den Zeilen wäre es abgeschnitten */}
      <View style={styles.groupRow}>
        <Text style={[styles.group, { flex: 1, color: c.muted }]}>{planned.chosen.length > 0 ? 'In der Planung' : 'Gipfel'}</Text>
        <Text style={[styles.group, { color: c.muted, fontWeight: '400' }]}>{me ? 'Distanz zu dir' : 'Distanz zur Kartenmitte'}</Text>
      </View>
      {[...planned.chosen.map((p) => ({ p, d: ref ? peakDist(ref, p) : 0 })), ...list.rows].map(({ p, d }, i) => {
        const r = reached.get(p.id);
        const on = chosen.some((x) => x.id === p.id);
        return (
          <Fragment key={p.id}>
            {i > 0 && i === planned.chosen.length && <Text style={[styles.group, { color: c.muted }]}>Weitere Gipfel</Text>}
            <Pressable onPress={() => onPick(p)} style={[styles.row, { borderBottomColor: c.line }]}>
              <PeakPin open={!r} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontSize: 17, fontWeight: '600', color: c.text }} numberOfLines={1}>{p.name}</Text>
                <Text style={{ fontSize: 13, color: c.muted }} numberOfLines={1}>
                  {planned.passed.has(p.id) && !planned.chosen.some((x) => x.id === p.id) ? 'An der Route · ' : ''}{km(d)}{r ? ` · ${r.count}× erreicht` : ''}
                </Text>
              </View>
              <Text style={{ fontSize: 17, fontWeight: '600', color: c.text }}>{meters(p.ele)}</Text>
              <Pressable hitSlop={{ top: 14, bottom: 14, left: 8, right: 12 }} onPress={() => onToggle(p)} accessibilityRole="checkbox" accessibilityLabel={`${p.name} auswählen`} accessibilityState={{ checked: on }}>
                <CheckBox on={on} />
              </Pressable>
            </Pressable>
          </Fragment>
        );
      })}
      <Text style={{ fontSize: 13, lineHeight: 18, color: c.muted, paddingVertical: 12 }}>
        {list.total === 0
          ? 'Keine Gipfel in diesem Ausschnitt. Verschiebe die Karte oder zoome heraus. Enthalten sind Deutschland, Österreich, die Schweiz und Südtirol.'
          : list.total > LIST_MAX
            ? `${LIST_MAX} von ${list.total.toLocaleString('de-DE')} Gipfeln. Zoome näher heran, um die übrigen zu sehen.`
            : 'Die Liste zeigt die Gipfel im Ausschnitt der Karte.'}
      </Text>
    </>
  );
}

/** Alle vier Knöpfe der Gipfelliste: je zwei in einer Reihe, gleich breit und gleich hoch */
export const PEAK_BUTTON = { flex: 1, flexBasis: 0, paddingHorizontal: 0 } as const;

/** Zeile über der Liste: Sortieren und „Auswahl löschen“, ohne Haken ausgegraut */
export function PeakListBar({ choice, chosen, onClear }: { choice: PeakChoice; chosen: Peak[]; onClear: () => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <SortButton fields={PEAK_SORTS} value={choice.sort} onChange={choice.setSort} half />
      <Button fixed variant="secondary" style={PEAK_BUTTON} icon={X} title="Auswahl löschen" disabled={!chosen.length} onPress={onClear} />
    </View>
  );
}

export const peakListTitle = (show: PeakChoice['show']) => (show === 'Alle' ? 'Alle Gipfel' : `${show} Gipfel`);

/** Knopf, der die Auswahl in die offene Planung übernimmt */
export function ApplyPeaksButton({ planned, chosen, onPress }: { planned: PlannedPeaks; chosen: Peak[]; onPress: () => void }) {
  // Immer dieselbe Beschriftung, ohne Änderung ausgegraut
  return <Button fixed style={PEAK_BUTTON} icon={Check} title="Übernehmen" disabled={samePeaks(chosen, planned.chosen)} onPress={onPress} />;
}

/** Gipfelliste über der offenen Planung. Sie liegt direkt darauf, deshalb führt das X ohne Umweg über die Gipfelkarte zurück. */
export function PlanPeaksSheet({ view, me, planned, onApply, onMap, onClose }: {
  view: PeakView | null;
  me: LngLat | null;
  planned: PlannedPeaks;
  onApply: (peaks: Peak[]) => void;
  /** Zur Gipfelkarte mit dieser Auswahl, bei einem Tipp auf eine Zeile gleich zu diesem Gipfel */
  onMap: (chosen: Peak[], peak?: Peak) => void;
  onClose: () => void;
}) {
  const choice = usePeakChoice();
  const [chosen, setChosen] = useState(planned.chosen);
  // Fenster erst schließen, dann weiter: Zwei Bewegungen zugleich verträgt das iPhone schlecht
  const [open, setOpen] = useState(true);
  const leaving = useRef(false);
  const leave = (then: () => void) => {
    if (leaving.current) return;
    leaving.current = true;
    setOpen(false);
    setTimeout(then, 350);
  };
  const toggle = (p: Peak) => setChosen((l) => (l.some((x) => x.id === p.id) ? l.filter((x) => x.id !== p.id) : [...l, p]));
  return (
    <BottomSheet
      visible={open}
      title={peakListTitle(choice.show)}
      onClose={() => leave(onClose)}
      fixed={(
        <View style={{ paddingVertical: 6, gap: 10 }}>
          <Segmented options={PEAK_SHOW} value={choice.show} onChange={choice.setShow} />
          <PeakListBar choice={choice} chosen={chosen} onClear={() => setChosen([])} />
        </View>
      )}
      footer={(
        <SheetFooter>
          <Button fixed style={PEAK_BUTTON} icon={MapIcon} title="Karte" variant="secondary" onPress={() => leave(() => onMap(chosen))} />
          <ApplyPeaksButton planned={planned} chosen={chosen} onPress={() => leave(() => onApply(chosen))} />
        </SheetFooter>
      )}
    >
      <PeakRows choice={choice} view={view} me={me} planned={planned} chosen={chosen} onToggle={toggle} onPick={(p) => leave(() => onMap(chosen, p))} />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth },
  groupRow: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  group: { fontSize: 13, fontWeight: '600', paddingTop: 12, paddingBottom: 2 },
});
