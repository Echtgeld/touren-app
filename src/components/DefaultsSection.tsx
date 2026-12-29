import { History, SlidersHorizontal } from 'lucide-react-native';
import { Text, View } from 'react-native';

import { DefaultRow } from '@/components/DefaultRow';
import type { Option } from '@/components/OptionSheet';
import { ALL_SPORTS, sportOptions } from '@/components/SportSymbol';
import { Section } from '@/components/Section';
import type { Sport } from '@/lib/db';
import {
  type DefaultKey,
  STATS_METRICS,
  STATS_MODES,
  STATS_PERIODS,
  TOUR_MAP_MODES,
  TOUR_VIEWS,
} from '@/lib/defaults';
import { IS_WEB } from '@/lib/platform';
import { useColors } from '@/theme/colors';

/** Einstellungen → Voreinstellungen: womit Statistik, Touren, Aufzeichnen und Planen starten */
export function DefaultsSection({ sports }: { sports: Sport[] }) {
  const c = useColors();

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
        { key: 'toursMapMode', label: 'Karte zeigt', options: TOUR_MAP_MODES },
      ],
    },
    ...(IS_WEB ? [] : [{ title: 'Aufzeichnen', rows: [{ key: 'recordStartSport' as const, label: 'Sportart', options: lastOrSport }] }]),
    {
      title: 'Planen',
      rows: [
        { key: 'planSport', label: 'Sportart', options: lastOrSport },
        { key: 'planFollow', label: 'Neue Punkte', options: [{ id: 'an', label: 'Wegen folgen' }, { id: 'aus', label: 'Gerade Linie' }] },
      ],
    },
  ];

  return (
    <Section icon={SlidersHorizontal} title="Voreinstellungen" hint={IS_WEB ? 'Womit Statistik, Touren und Planen starten.' : 'Womit Statistik, Touren, Aufzeichnen und Planen starten.'}>
      <Text style={{ fontSize: 13, color: c.muted, lineHeight: 18 }}>
        Auf der Seite selbst kannst du jederzeit umstellen. Das gilt dann bis zur nächsten Änderung hier. Den Kartentyp stellst du unter „Karten“ ein.
      </Text>
      {groups.map((g) => (
        <View key={g.title} style={{ gap: 2 }}>
          <Text style={{ fontSize: 13, fontWeight: '700', color: c.muted, marginTop: 10, textTransform: 'uppercase' }}>{g.title}</Text>
          {g.rows.map((r) => <DefaultRow key={r.key} name={r.key} label={r.label} options={r.options} />)}
        </View>
      ))}
    </Section>
  );
}
