import { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';

import { getDefault, setDefault } from '@/lib/defaults';
import { SWITCH } from '@/lib/platform';
import { useColors } from '@/theme/colors';

const ROWS = [
  { name: 'colorHeightMap', label: 'Höhenprofil auf der Karte', off: 'Ohne Farbe ist der Weg blau.' },
  { name: 'colorHeightChart', label: 'Höhenprofil im Diagramm', off: 'Ohne Farbe ist es grün.' },
  { name: 'colorSpeedMap', label: 'Tempo auf der Karte', off: 'Ohne Farbe ist der Weg blau.' },
  { name: 'colorSpeedChart', label: 'Tempo im Diagramm', off: 'Ohne Farbe ist die Linie orange.' },
] as const;

/** Einstellungen → Darstellung: Farben nach Steigung und Tempo einzeln ein- und ausschalten */
export function ColorSwitches() {
  const c = useColors();
  const [on, setOn] = useState(() => Object.fromEntries(ROWS.map((r) => [r.name, getDefault(r.name) === 'an'])));
  return (
    <>
      <Text style={{ fontSize: 17, fontWeight: '700', color: c.text, marginTop: 6 }}>Farben nach Steigung und Tempo</Text>
      {ROWS.map((r) => (
        <View key={r.name} style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 17, fontWeight: '600', color: c.text }}>{r.label}</Text>
            <Text style={{ fontSize: 13, color: c.muted, lineHeight: 18 }}>{r.off}</Text>
          </View>
          <Switch
            {...SWITCH}
            accessibilityLabel={r.label}
            value={on[r.name]}
            trackColor={{ true: c.accent }}
            onValueChange={(v) => {
              setDefault(r.name, v ? 'an' : 'aus');
              setOn((x) => ({ ...x, [r.name]: v }));
            }}
          />
        </View>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
