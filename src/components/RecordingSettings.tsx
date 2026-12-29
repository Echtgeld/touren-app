import { ChevronRight } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { BottomSheet } from '@/components/BottomSheet';
import { Segmented } from '@/components/ui';
import { getSetting, setSetting } from '@/lib/db';
import { getRecSettings, type Settings as RecSettings, setRecSettings } from '@/lib/recordingExtras';
import { SWITCH } from '@/lib/platform';
import { radius, useColors } from '@/theme/colors';

const STEPS = ['Jeden km', 'Alle 5 km'] as const;
type Event = 'km' | 'turn' | 'offRoute' | 'peak' | 'arrive' | 'still' | 'battery';
const EVENTS: { id: Event; title: string; text: string }[] = [
  { id: 'km', title: 'Distanz und Zeit', text: 'Deine Distanz und Zeit bis dahin.' },
  { id: 'turn', title: 'Abbiegehinweise', text: 'Beim Nachfahren etwa 60 m vor jeder Abzweigung.' },
  { id: 'offRoute', title: 'Route verlassen', text: 'Beim Nachfahren, wenn du mehr als 50 m daneben bist, mit Vibration.' },
  { id: 'peak', title: 'Gipfel erreicht', text: 'Mit Name und Höhe, auch ohne Netz.' },
  { id: 'arrive', title: 'Ziel erreicht', text: 'Beim Nachfahren am Ziel oder zurück am Start.' },
  { id: 'still', title: 'Stillstand', text: 'Nach 15 Minuten ohne Bewegung.' },
  { id: 'battery', title: 'Akku niedrig', text: 'Bei 20 % und 10 % Akku.' },
];

/** Einstellungen → Aufzeichnung: „Ansagen und Hinweise“ im selben Fenster wie beim Aufzeichnen, dazu Akku-Sparmodus und Spur */
export function RecordingSettings() {
  const c = useColors();
  const [rs, setRs] = useState(getRecSettings());
  const [open, setOpen] = useState(false);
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

  return (
    <View style={{ gap: 12 }}>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" style={styles.row}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 17, fontWeight: '600', color: c.text }}>Ansagen und Hinweise</Text>
          <Text style={{ fontSize: 13, color: c.muted, lineHeight: 18 }}>Was angesagt wird und was auf dem Display steht.</Text>
        </View>
        <ChevronRight size={20} color={c.muted} />
      </Pressable>
      <AnnounceSheet visible={open} onClose={() => setOpen(false)} />
      {line('Akku-Sparmodus', 'GPS etwas ungenauer und seltener. Hält deutlich länger, Distanz kann leicht abweichen.', rs.powerSave, (powerSave) => update({ powerSave }))}
      {line(
        'Spur an Wege anpassen',
        'Nach dem Beenden folgt die Spur den Wegen: GPS-Ausreißer fallen weg, Lücken werden entlang der Wege gefüllt. Dafür gehen die Punkte der Tour an den kostenlosen Dienst Valhalla der FOSSGIS (OpenStreetMap). Bei der Tour kannst du jederzeit zur Original-Spur zurück.',
        autoMatch,
        (v) => {
          setAutoMatch(v);
          setSetting('autoMatch', v ? '1' : '0');
        },
      )}
      <AutoPause />
    </View>
  );
}

function AutoPause() {
  const c = useColors();
  return (
    <Text style={{ fontSize: 13, color: c.muted, lineHeight: 18 }}>
      Auto-Pause ist immer aktiv: Stehst du, läuft die Bewegungszeit nicht weiter. Beim Aufzeichnen siehst du dann oben „Auto-Pause“.
    </Text>
  );
}

/**
 * Fenster „Ansagen und Hinweise“, beim Aufzeichnen und in den Einstellungen gleich: je Ereignis ein Schalter für die Ansage
 * und einer für das Display. „Alle“ schaltet eine ganze Spalte, die einzelnen Wahlen bleiben dabei gespeichert.
 */
export function AnnounceSheet({ visible, onClose, children }: { visible: boolean; onClose: () => void; /** unter der Liste */ children?: ReactNode }) {
  const c = useColors();
  const [rs, setRs] = useState(getRecSettings());
  const update = (p: Partial<RecSettings>) => {
    setRecSettings(p);
    setRs(getRecSettings());
  };

  /** Zeile mit den beiden Schaltern Ansage und Display */
  function pair(title: string, text: string, voice: 'voice' | `${Event}Voice`, show: 'hints' | `${Event}Show`, bold?: boolean) {
    const one = (key: typeof voice | typeof show, name: string, on: boolean) => (
      <View style={[styles.col, { opacity: on ? 1 : 0.4 }]} pointerEvents={on ? 'auto' : 'none'}>
        <Switch {...SWITCH} style={styles.switch} value={rs[key]} disabled={!on} trackColor={{ true: c.accent }} onValueChange={(v) => update({ [key]: v })} accessibilityLabel={`${title}, ${name}`} />
      </View>
    );
    return (
      <View style={styles.pair}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 17, fontWeight: bold ? '700' : '400', color: c.text }}>{title}</Text>
          <Text style={{ fontSize: 13, color: c.muted, lineHeight: 18 }}>{text}</Text>
        </View>
        {one(voice, 'Ansage', voice === 'voice' || rs.voice)}
        {one(show, 'Display', show === 'hints' || rs.hints)}
      </View>
    );
  }

  // Bleibt beim Rollen über der Liste stehen
  const head = (
    <View style={[styles.pair, { paddingVertical: 4 }]}>
      <View style={{ flex: 1 }} />
      {['Ansage', 'Display'].map((x) => (
        <View key={x} style={styles.col}>
          <Text style={{ fontSize: 13, color: c.muted }} numberOfLines={1} allowFontScaling={false}>{x}</Text>
        </View>
      ))}
    </View>
  );

  return (
    <BottomSheet visible={visible} title="Ansagen und Hinweise" onClose={onClose} fixed={head}>
    <View style={{ gap: 12 }}>
      <View>
        <View style={{ marginHorizontal: -10, paddingHorizontal: 10, borderRadius: radius.m, backgroundColor: c.surface2 }}>
          {pair('Alle', 'Ansage auch bei gesperrtem iPhone, Display auch auf dem Sperrbildschirm.', 'voice', 'hints', true)}
        </View>
        {EVENTS.map(({ id, title, text }, i) => (
          <View key={id} style={i < EVENTS.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }}>
            {pair(title, text, `${id}Voice`, `${id}Show`)}
            {id === 'km' && (
              <View style={{ paddingBottom: 12 }}>
                <Segmented options={STEPS} value={rs.announceKm === 5 ? 'Alle 5 km' : 'Jeden km'} onChange={(v) => update({ announceKm: v === 'Alle 5 km' ? 5 : 1 })} />
              </View>
            )}
          </View>
        ))}
      </View>
      <AutoPause />
      {children}
    </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pair: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 10 },
  // Etwas kleinere Schalter, damit die Hinweise daneben in zwei Zeilen passen (in iOS 26 sind sie 63 breit)
  switch: { alignSelf: 'center', transform: [{ scale: 0.8 }] },
  // Breiter als der Schalter, denn ein zu breiter rutscht am iPhone nach rechts statt mittig zu stehen. Die negativen Ränder
  // gleichen das aus, damit für den Text daneben gleich viel Platz bleibt.
  col: { width: 68, marginHorizontal: -8, alignItems: 'center' },
});
