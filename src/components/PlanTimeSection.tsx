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
import { ownPace, shownSpeeds, TIME_MODES, timeMode } from '@/lib/planTime';
import { useColors } from '@/theme/colors';

const LABELS = TIME_MODES.map((m) => m.label);
const HINTS = {
  durchschnitt: 'Durchschnittswerte, für alle gleich.',
  persoenlich: 'Aus deinem eigenen Tempo berechnet.',
  beide: 'Deine Zeit und der Durchschnitt nebeneinander.',
};

/** Einstellungen → Zeit beim Planen: Durchschnitt, persönlich oder beides, dazu das eigene Tempo je Sportart */
export function PlanTimeSection({ sports }: { sports: Sport[] }) {
  const c = useColors();
  const [mode, setMode] = useState(timeMode());
  const [paces, setPaces] = useState<{ sport: Sport; tours: number; ready: boolean; v: ReturnType<typeof shownSpeeds> }[]>([]);
  useFocusEffect(
    useCallback(() => {
      const tours = listTours();
      setPaces(
        sports
          .map((sport) => {
            const own = ownPace(sport.id, tours);
            return { sport, tours: own.tours, ready: own.rates != null, v: shownSpeeds(own) };
          })
          .filter((p) => p.tours > 0),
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
      <Text style={{ fontSize: 14, color: c.muted, lineHeight: 20 }}>
        Deine Zeit ist die Zeit in Bewegung, ohne Pausen. Sie entsteht je Sportart aus deinen letzten 30 Touren. Dafür brauchst du mindestens 5 km.
      </Text>
      {paces.map(({ sport, tours, ready, v }) => (
        <View key={sport.id} style={{ gap: 8, marginTop: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <SportSymbol icon={sport.icon} size={20} />
            <Text style={{ flex: 1, fontSize: 16, fontWeight: '600', color: c.text }} numberOfLines={1}>{sport.name}</Text>
            <Text style={{ fontSize: 13, color: c.muted }}>{tours} {tours === 1 ? 'Tour' : 'Touren'} · {km(v.distance)}</Text>
          </View>
          {ready ? (
            <ValueGrid
              small
              items={[
                { label: 'Ebene', value: kmh(v.flat) },
                { label: 'Bergauf', value: kmh(v.up) },
                { label: 'Bergab', value: kmh(v.down) },
              ]}
            />
          ) : (
            <Text style={{ fontSize: 14, color: c.muted }}>Noch zu wenig aufgezeichnet, es gilt der Durchschnitt.</Text>
          )}
        </View>
      ))}
    </Section>
  );
}
