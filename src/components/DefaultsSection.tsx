import { ChevronRight, History, SlidersHorizontal } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { OptionSheet, type Option } from '@/components/OptionSheet';
import { ALL_SPORTS, sportOptions } from '@/components/SportSymbol';
import { Section } from '@/components/Section';
import type { Sport } from '@/lib/db';
import {
  type DefaultKey,
  getDefault,
  setDefault,
  STATS_METRICS,
  STATS_MODES,
  STATS_PERIODS,
  TOUR_MAP_MODES,
  TOUR_SORTS,
  TOUR_VIEWS,
} from '@/lib/defaults';
import { IS_WEB } from '@/lib/platform';
import { useColors } from '@/theme/colors';

/** Einstellungen → Voreinstellungen: womit Statistik, Touren, Aufzeichnen und Planen starten */
export function DefaultsSection({ sports }: { sports: Sport[] }) {
  const c = useColors();
  const [, setTick] = useState(0);
  const [open, setOpen] = useState<DefaultKey | null>(null);

  const allSports: Option[] = [{ id: 'zuletzt', label: 'Zuletzt gewählte', icon: <History size={22} color={c.text} /> }, ALL_SPORTS, ...sportOptions(sports)];
  const lastOrSport: Option[] = [{ id: 'zuletzt', label: 'Zuletzt benutzte', icon: <History size={22} color={c.text} /> }, ...sportOptions(sports)];

  const groups: { title: string; rows: { key: DefaultKey; label: string; options: Option[] }[] }[] = [
    {
      title: 'Statistik',
      rows: [
        { key: 'statsSport', label: 'Sportart', options: allSports },
        { key: 'statsPeriod', label: 'Zeitraum', options: STATS_PERIODS },
        { key: 'statsMode', label: 'Einteilung', options: STATS_MODES },
        { key: 'statsMetric', label: 'Diagramm zeigt', options: STATS_METRICS },
      ],
    },
    {
      title: 'Touren',
      rows: [
        { key: 'toursView', label: 'Ansicht', options: TOUR_VIEWS },
        { key: 'toursSort', label: 'Sortieren nach', options: TOUR_SORTS },
        { key: 'toursMapMode', label: 'Karte zeigt', options: TOUR_MAP_MODES },
      ],
    },
    ...(IS_WEB ? [] : [{ title: 'Aufzeichnen', rows: [{ key: 'recordStartSport' as const, label: 'Sportart', options: lastOrSport }] }]),
    {
      title: 'Planen',
      rows: [
        { key: 'planSport', label: 'Sportart', options: lastOrSport },
        { key: 'planFollow', label: 'Wegen folgen', options: [{ id: 'an', label: 'An' }, { id: 'aus', label: 'Aus' }] },
      ],
    },
  ];
  const label = (key: DefaultKey, options: Option[]) => options.find((o) => o.id === getDefault(key))?.label ?? options[0]?.label ?? '';
  const current = groups.flatMap((g) => g.rows).find((r) => r.key === open);

  return (
    <Section icon={SlidersHorizontal} title="Voreinstellungen" hint={IS_WEB ? 'Womit Statistik, Touren und Planen starten.' : 'Womit Statistik, Touren, Aufzeichnen und Planen starten.'}>
      <Text style={{ fontSize: 14, color: c.muted, lineHeight: 20 }}>
        Auf der Seite selbst kannst du jederzeit umstellen. Das gilt dann bis zur nächsten Änderung hier. Kartentyp und „Summen oben“ stehen bei Karten und bei deinem Profil.
      </Text>
      {groups.map((g) => (
        <View key={g.title} style={{ gap: 2 }}>
          <Text style={{ fontSize: 13, fontWeight: '700', color: c.muted, marginTop: 10, textTransform: 'uppercase' }}>{g.title}</Text>
          {g.rows.map((r) => (
            <Pressable key={r.key} onPress={() => setOpen(r.key)} style={[styles.row, { borderBottomColor: c.line }]}>
              <Text style={{ flex: 1, fontSize: 16, color: c.text }}>{r.label}</Text>
              <Text style={{ fontSize: 15, color: c.muted, maxWidth: 190 }} numberOfLines={1}>
                {label(r.key, r.options)}
              </Text>
              <ChevronRight size={18} color={c.muted} />
            </Pressable>
          ))}
        </View>
      ))}
      <OptionSheet
        visible={!!current}
        title={current?.label ?? ''}
        value={current ? getDefault(current.key) : ''}
        options={current?.options ?? []}
        onSelect={(id) => {
          if (!current) return;
          setDefault(current.key, id);
          setTick((t) => t + 1);
        }}
        onClose={() => setOpen(null)}
      />
    </Section>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth },
});
