import { Repeat, RotateCcw } from 'lucide-react-native';
import { useState } from 'react';
import { Text } from 'react-native';

import { DefaultRow } from '@/components/DefaultRow';
import { Section } from '@/components/Section';
import { Button } from '@/components/ui';
import { DEFAULTS, getDefault, SAME_ENDS, SAME_LENGTH, SAME_ROUTE, SAME_WAY, setDefault } from '@/lib/defaults';
import { useColors } from '@/theme/colors';

const ROWS = [
  { name: 'sameRoute', label: 'Gleicher Weg', options: SAME_ROUTE, text: 'So viel des Wegs muss übereinstimmen.' },
  { name: 'sameWay', label: 'Abstand zum Weg', options: SAME_WAY, text: 'So weit daneben zählt noch als derselbe Weg.' },
  { name: 'sameEnds', label: 'Start und Ziel', options: SAME_ENDS, text: 'So weit dürfen die Startpunkte und die Ziele jeweils auseinanderliegen.' },
  { name: 'sameLength', label: 'Distanz', options: SAME_LENGTH, text: 'So stark darf die Distanz abweichen.' },
] as const;

/** Einstellungen → Gleiche Strecke: ab wann zwei Touren als dieselbe Strecke gelten */
export function SameRouteSection() {
  const c = useColors();
  const [version, setVersion] = useState(0);
  const changed = ROWS.some((r) => getDefault(r.name) !== DEFAULTS[r.name]);
  return (
    <Section icon={Repeat} title="Gleiche Strecke" hint={`Ab ${getDefault('sameRoute')} % gleichem Weg, höchstens ${getDefault('sameWay')} m daneben.`}>
      <Text style={{ fontSize: 13, color: c.muted, lineHeight: 18 }}>
        Gilt für „Meine Strecken“ und „Diese Strecke“. Alle vier Werte müssen passen, dazu die gleiche Sportart. Je strenger, desto weniger Touren gelten als gleich.
      </Text>
      {ROWS.map((r) => (
        <DefaultRow key={`${r.name}${version}`} name={r.name} label={r.label} text={r.text} options={r.options} onChange={() => setVersion((v) => v + 1)} />
      ))}
      <Button
        variant="secondary"
        icon={RotateCcw}
        title="Auf Standard zurücksetzen"
        disabled={!changed}
        onPress={() => {
          for (const r of ROWS) setDefault(r.name, DEFAULTS[r.name]);
          setVersion((v) => v + 1);
        }}
      />
    </Section>
  );
}
