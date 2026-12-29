import { useFocusEffect } from 'expo-router';
import { Timer } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';

import { Section } from '@/components/Section';
import { SportSymbol } from '@/components/SportSymbol';
import { Segmented, ValueGrid } from '@/components/ui';
import { listTours, type Sport } from '@/lib/db';
import { setDefault } from '@/lib/defaults';
import { km, kmh } from '@/lib/format';
import { totalDistance } from '@/lib/pace';
import { averageSpeeds, ownPace, ownSpeeds, type Speeds, TIME_MODES, timeMode } from '@/lib/planTime';
import { useColors } from '@/theme/colors';

const LABELS = TIME_MODES.map((m) => m.label);
const HINTS = {
  durchschnitt: 'Mit festen Durchschnittswerten berechnet.',
  persoenlich: 'Aus deinem eigenen Tempo berechnet.',
  beide: 'Deine Zeit und der Durchschnitt nebeneinander.',
};

const OWN = 'Deine Zeit ist die Zeit in Bewegung, ohne Pausen. Sie entsteht je Sportart aus deinen letzten 30 Touren. Dafür brauchst du mindestens 5 km.';
const AVERAGE = 'Der Durchschnitt hängt nicht davon ab, wie schnell du bist. Bergauf und bergab richtet er sich nach der Steigung, hier gezeigt für die mittlere Steigung deiner Touren (ohne Touren 10 %).';
const TEXTS = { durchschnitt: [AVERAGE], persoenlich: [OWN], beide: [OWN, AVERAGE] };

type Row = { sport: Sport; tours: number; distance: number; ready: boolean; own: Speeds; average: Speeds };

/** Einstellungen → Zeit beim Planen: Durchschnitt, persönlich oder beides, dazu das passende Tempo je Sportart */
export function PlanTimeSection({ sports }: { sports: Sport[] }) {
  const c = useColors();
  const [mode, setMode] = useState(timeMode());
  const [rows, setRows] = useState<Row[]>([]);
  useFocusEffect(
    useCallback(() => {
      const tours = listTours();
      setRows(
        sports.map((sport) => {
          const pace = ownPace(sport.id, tours);
          return {
            sport, tours: pace.tours, distance: totalDistance(pace.sums), ready: pace.rates != null,
            own: ownSpeeds(pace), average: averageSpeeds(sport.id, pace),
          };
        }),
      );
    }, [sports]),
  );

  return (
    <Section icon={Timer} title="Zeit beim Planen" hint={HINTS[mode]}>
      <Segmented
        options={LABELS}
        value={TIME_MODES.find((m) => m.id === mode)!.label}
        onChange={(label) => {
          const id = TIME_MODES.find((m) => m.label === label)!.id;
          setDefault('planTime', id);
          setMode(id);
        }}
      />
      {TEXTS[mode].map((text) => (
        <Text key={text} style={{ fontSize: 14, color: c.muted, lineHeight: 20 }}>{text}</Text>
      ))}
      {rows.map(({ sport, tours, distance, ready, own, average }) => (
        <View key={sport.id} style={{ gap: 8, marginTop: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <SportSymbol icon={sport.icon} size={20} />
            <Text style={{ flex: 1, fontSize: 16, fontWeight: '600', color: c.text }} numberOfLines={1}>{sport.name}</Text>
            {mode !== 'durchschnitt' && tours > 0 && (
              <Text style={{ fontSize: 13, color: c.muted }}>{tours} {tours === 1 ? 'Tour' : 'Touren'} · {km(distance)}</Text>
            )}
          </View>
          {mode === 'beide' ? (
            <Compare own={own} average={average} />
          ) : mode === 'durchschnitt' || ready ? (
            <SpeedValues v={mode === 'durchschnitt' ? average : own} />
          ) : (
            <Text style={{ fontSize: 14, color: c.muted }}>Noch zu wenig aufgezeichnet, es gilt der Durchschnitt.</Text>
          )}
        </View>
      ))}
    </Section>
  );
}

function SpeedValues({ v }: { v: Speeds }) {
  return (
    <ValueGrid
      small
      items={[
        { label: 'Ebene', value: kmh(v.flat) },
        { label: 'Bergauf', value: kmh(v.up) },
        { label: 'Bergab', value: kmh(v.down) },
      ]}
    />
  );
}

/** Eigenes Tempo und Durchschnitt untereinander, in denselben Spalten */
function Compare({ own, average }: { own: Speeds; average: Speeds }) {
  const c = useColors();
  const line = (label: string, cells: string[], head = false) => (
    <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
      <Text style={{ flex: 1.1, fontSize: 12, color: c.muted }} numberOfLines={1}>{label}</Text>
      {cells.map((x, i) => (
        <Text key={i} style={{ flex: 1, fontSize: head ? 12 : 15, fontWeight: head ? '400' : '700', color: head ? c.muted : c.text, textAlign: 'center' }} numberOfLines={1}>{x}</Text>
      ))}
    </View>
  );
  const speeds = (v: Speeds) => [kmh(v.flat), kmh(v.up), kmh(v.down)];
  return (
    <View style={{ gap: 4 }}>
      {line('', ['Ebene', 'Bergauf', 'Bergab'], true)}
      {line('Du', speeds(own))}
      {line('Durchschnitt', speeds(average))}
    </View>
  );
}
