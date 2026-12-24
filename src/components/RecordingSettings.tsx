import { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';

import { Segmented } from '@/components/ui';
import { getSetting, setSetting } from '@/lib/db';
import { getRecSettings, type Settings as RecSettings, setRecSettings } from '@/lib/recordingExtras';
import { useColors } from '@/theme/colors';

const ANNOUNCE = ['Aus', 'Jeden km', 'Alle 5 km'] as const;

/**
 * Einstellungen zur Aufzeichnung. Steht in den Einstellungen und beim Aufzeichnen
 * unter „Weitere Einstellungen“ (auch während die Aufzeichnung läuft).
 */
export function RecordingSettings() {
  const c = useColors();
  const [rs, setRs] = useState(getRecSettings());
  const [autoMatch, setAutoMatch] = useState(getSetting('autoMatch') !== '0');
  const updateRs = (p: Partial<RecSettings>) => {
    setRecSettings(p);
    setRs(getRecSettings());
  };

  function switchRow(title: string, text: string, value: boolean, onChange: (v: boolean) => void) {
    return (
      <View style={styles.settingRow}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, fontWeight: '600', color: c.text }}>{title}</Text>
          <Text style={{ fontSize: 14, color: c.muted, lineHeight: 20 }}>{text}</Text>
        </View>
        <Switch value={value} trackColor={{ true: c.accent }} onValueChange={onChange} />
      </View>
    );
  }

  return (
    <View style={{ gap: 12 }}>
      <Text style={{ fontSize: 16, fontWeight: '600', color: c.text }}>Sprachansage</Text>
      <Segmented
        options={ANNOUNCE}
        value={rs.announceKm === 0 ? 'Aus' : rs.announceKm === 1 ? 'Jeden km' : 'Alle 5 km'}
        onChange={(v) => updateRs({ announceKm: v === 'Aus' ? 0 : v === 'Jeden km' ? 1 : 5 })}
      />
      <Text style={{ fontSize: 14, color: c.muted, lineHeight: 20 }}>Sagt Distanz und Zeit an, auch bei gesperrtem iPhone.</Text>
      {switchRow('Akku-Sparmodus', 'GPS etwas ungenauer und seltener. Hält deutlich länger, Distanz kann leicht abweichen.', rs.powerSave, (v) => updateRs({ powerSave: v }))}
      {switchRow(
        'Spur an Wege anpassen',
        'Nach dem Beenden folgt die Spur den Wegen: GPS-Ausreißer fallen weg, Lücken werden entlang der Wege gefüllt. Dafür gehen die Punkte der Tour an den kostenlosen Dienst Valhalla der FOSSGIS (OpenStreetMap). Bei der Tour kannst du jederzeit zur Original-Spur zurück.',
        autoMatch,
        (v) => {
          setAutoMatch(v);
          setSetting('autoMatch', v ? '1' : '0');
        },
      )}
      {switchRow('Gipfel melden', 'Mitteilung, sobald du einen Gipfel erreicht hast, auch bei gesperrtem iPhone und ohne Netz.', rs.peakAlert, (v) => updateRs({ peakAlert: v }))}
      {switchRow('Hinweis bei Stillstand', 'Mitteilung, wenn die Aufzeichnung läuft, du dich aber 15 Minuten nicht bewegt hast.', rs.stillReminder, (v) => updateRs({ stillReminder: v }))}
      {switchRow('Akku-Warnung', 'Mitteilung bei 20 % und 10 % Akku während der Aufzeichnung.', rs.batteryWarn, (v) => updateRs({ batteryWarn: v }))}
      {switchRow('Nachfahren: Warnung beim Verlassen', 'Vibration und Ansage, wenn du mehr als 50 m von der Vorlage abweichst, und wenn du wieder auf der Route bist.', rs.offRouteWarn, (v) => updateRs({ offRouteWarn: v }))}
      {switchRow(
        'Nachfahren: Abbiegehinweise',
        'Ansage etwa 60 m vor jeder Richtungsänderung der Vorlage, z. B. „In 50 Metern links“. Ermittelt aus der Form der Linie, enge Kurven können auch angesagt werden.',
        rs.turnHints,
        (v) => updateRs({ turnHints: v }),
      )}
      <Text style={{ fontSize: 14, color: c.muted, lineHeight: 20 }}>
        Auto-Pause ist immer aktiv: Stehst du, läuft die Bewegungszeit nicht weiter. Beim Aufzeichnen siehst du dann oben „Auto-Pause“.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
