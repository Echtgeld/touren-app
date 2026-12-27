import { type ReactNode, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';

import { Segmented } from '@/components/ui';
import { getSetting, setSetting } from '@/lib/db';
import { getRecSettings, type Settings as RecSettings, setRecSettings } from '@/lib/recordingExtras';
import { SWITCH } from '@/lib/platform';
import { useColors } from '@/theme/colors';

const ANNOUNCE = ['Aus', 'Jeden km', 'Alle 5 km'] as const;
type Key = { [K in keyof RecSettings]: RecSettings[K] extends boolean ? K : never }[keyof RecSettings];

/**
 * Einstellungen zur Aufzeichnung, getrennt nach dem, was man hört, und dem, was auf dem Display erscheint.
 * Beides hat einen Hauptschalter. Die einzelnen Wahlen bleiben gespeichert, wenn er aus ist.
 * `short`: beim Aufzeichnen nur Ansagen und Hinweise, also was man unterwegs umstellt.
 */
export function RecordingSettings({ short }: { short?: boolean }) {
  const c = useColors();
  const [rs, setRs] = useState(getRecSettings());
  const [autoMatch, setAutoMatch] = useState(getSetting('autoMatch') !== '0');
  const update = (p: Partial<RecSettings>) => {
    setRecSettings(p);
    setRs(getRecSettings());
  };

  function line(title: string, text: string, value: boolean, onChange: (v: boolean) => void) {
    return (
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 17, fontWeight: '600', color: c.text }}>{title}</Text>
          <Text style={{ fontSize: 13, color: c.muted, lineHeight: 18 }}>{text}</Text>
        </View>
        <Switch {...SWITCH} value={value} trackColor={{ true: c.accent }} onValueChange={onChange} accessibilityLabel={title} />
      </View>
    );
  }
  const row = (key: Key, title: string, text: string) => line(title, text, rs[key], (v) => update({ [key]: v }));
  /** Gruppe mit Hauptschalter oben, die Zeilen darunter werden blass, wenn er aus ist */
  const group = (key: Key, title: string, text: string, rows: ReactNode) => (
    <View style={[styles.group, { backgroundColor: c.surface2 }]}>
      {row(key, title, text)}
      <View style={{ gap: 12, opacity: rs[key] ? 1 : 0.4 }} pointerEvents={rs[key] ? 'auto' : 'none'}>{rows}</View>
    </View>
  );

  return (
    <View style={{ gap: 12 }}>
      {group('voice', 'Sprachansagen', 'Zu hören, auch bei gesperrtem iPhone.', (
        <>
          <View style={{ gap: 8 }}>
            <Text style={{ fontSize: 17, fontWeight: '600', color: c.text }}>Distanz und Zeit</Text>
            <View style={{ borderRadius: 999, backgroundColor: c.surface }}>
              <Segmented
                options={ANNOUNCE}
                value={rs.announceKm === 0 ? 'Aus' : rs.announceKm === 1 ? 'Jeden km' : 'Alle 5 km'}
                onChange={(v) => update({ announceKm: v === 'Aus' ? 0 : v === 'Jeden km' ? 1 : 5 })}
              />
            </View>
          </View>
          {row('turnHints', 'Abbiegehinweise', 'Beim Nachfahren etwa 60 m vor jeder Richtungsänderung, z. B. „In 50 Metern links“. Ermittelt aus der Form der Linie, enge Kurven können auch angesagt werden.')}
          {row('offRouteVoice', 'Route verlassen', 'Beim Nachfahren, wenn du mehr als 50 m daneben bist, und wenn du wieder auf der Route bist.')}
          {row('arriveVoice', 'Ziel erreicht', 'Beim Nachfahren am Ziel oder zurück am Start.')}
        </>
      ))}
      {group('hints', 'Hinweise im Display', 'Zu sehen als Mitteilung, auch auf dem Sperrbildschirm.', (
        <>
          {row('peakAlert', 'Gipfel erreicht', 'Sobald du einen Gipfel erreicht hast, auch ohne Netz.')}
          {row('offRouteAlert', 'Route verlassen', 'Beim Nachfahren mit Vibration, wenn du mehr als 50 m daneben bist.')}
          {row('stillReminder', 'Stillstand', 'Wenn die Aufzeichnung läuft, du dich aber 15 Minuten nicht bewegt hast.')}
          {row('batteryWarn', 'Akku niedrig', 'Bei 20 % und 10 % Akku.')}
        </>
      ))}
      {!short && row('powerSave', 'Akku-Sparmodus', 'GPS etwas ungenauer und seltener. Hält deutlich länger, Distanz kann leicht abweichen.')}
      {!short && line(
        'Spur an Wege anpassen',
        'Nach dem Beenden folgt die Spur den Wegen: GPS-Ausreißer fallen weg, Lücken werden entlang der Wege gefüllt. Dafür gehen die Punkte der Tour an den kostenlosen Dienst Valhalla der FOSSGIS (OpenStreetMap). Bei der Tour kannst du jederzeit zur Original-Spur zurück.',
        autoMatch,
        (v) => {
          setAutoMatch(v);
          setSetting('autoMatch', v ? '1' : '0');
        },
      )}
      <Text style={{ fontSize: 13, color: c.muted, lineHeight: 18 }}>
        Auto-Pause ist immer aktiv: Stehst du, läuft die Bewegungszeit nicht weiter. Beim Aufzeichnen siehst du dann oben „Auto-Pause“.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  group: { gap: 12, borderRadius: 14, padding: 12 },
});
