import * as Network from 'expo-network';
import { useKeepAwake } from 'expo-keep-awake';
import { Stack } from 'expo-router';
import { CircleCheck, MonitorSmartphone, TriangleAlert } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Card } from '@/components/ui';
import { getRecordingState } from '@/lib/db';
import { time } from '@/lib/format';
import { startSyncServer } from '@/lib/syncServer';
import { syncText } from '@/lib/syncShared';
import { useAppActive } from '@/lib/useAppActive';
import { useColors } from '@/theme/colors';

const newCode = () => String(Math.floor(100_000 + Math.random() * 900_000));

/** iPhone-Seite des WLAN-Abgleichs: zeigt Adresse und Code und wartet auf den PC */
export default function SyncScreen() {
  useKeepAwake();
  const c = useColors();
  // Im Hintergrund trennt iOS die Verbindung, beim Zurückkehren neu starten
  const active = useAppActive();
  const [code, setCode] = useState(newCode);
  const [ip, setIp] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<string | null>(null);
  const [recording] = useState(() => getRecordingState() != null);

  useEffect(() => {
    if (!active || recording) return;
    let alive = true;
    setReady(false);
    Network.getIpAddressAsync()
      .then((a) => alive && setIp(a && a !== '0.0.0.0' ? a : null))
      .catch(() => alive && setIp(null));
    const stop = startSyncServer(code, {
      ready: () => {
        if (!alive) return;
        setReady(true);
        setError(null);
      },
      done: (r) => {
        if (!alive) return;
        setLast(`${time(Date.now())} Uhr: ${syncText(r)}`);
        setError(null);
      },
      error: (e) => alive && setError(e),
      locked: () => {
        if (!alive) return;
        setLast(null);
        setError('Zu viele falsche Codes. Es gilt jetzt ein neuer Code.');
        setCode(newCode());
      },
    });
    return () => {
      alive = false;
      stop();
    };
  }, [active, code, recording]);

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: 'Mit PC abgleichen' }} />
      <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 16, gap: 14 }}>
        {recording ? (
          <Card>
            <Text style={{ fontSize: 16, color: c.text, lineHeight: 23 }}>Während einer Aufzeichnung ist kein Abgleich möglich. Beende zuerst die Tour.</Text>
          </Card>
        ) : (
          <>
            <Card style={{ gap: 12, alignItems: 'center' }}>
              <MonitorSmartphone size={34} color={c.accent} />
              {ip ? (
                <>
                  <Text style={[styles.label, { color: c.muted }]}>Adresse</Text>
                  <Text style={[styles.big, { color: c.text }]} selectable>{ip}</Text>
                  <Text style={[styles.label, { color: c.muted }]}>Code</Text>
                  <Text style={[styles.big, { color: c.text, letterSpacing: 4 }]} selectable>{code}</Text>
                  <Text style={{ fontSize: 14, color: c.muted }}>{ready ? 'Wartet auf den PC …' : 'Wird vorbereitet …'}</Text>
                </>
              ) : (
                <Text style={{ fontSize: 16, color: c.text, textAlign: 'center' }}>Kein WLAN gefunden. Verbinde das iPhone mit demselben WLAN wie den PC und öffne diese Seite neu.</Text>
              )}
            </Card>
            {last && (
              <Card style={styles.row}>
                <CircleCheck size={22} color={c.accent} />
                <Text style={{ flex: 1, fontSize: 15, color: c.text }}>Abgeglichen um {last}</Text>
              </Card>
            )}
            {error && (
              <Card style={styles.row}>
                <TriangleAlert size={22} color={c.danger} />
                <Text style={{ flex: 1, fontSize: 15, color: c.text }}>{error}</Text>
              </Card>
            )}
            <Card style={{ gap: 6 }}>
              <Text style={{ fontSize: 15, color: c.text, lineHeight: 22 }}>1. Öffne Summit am PC und wähle „Mit Handy abgleichen“.</Text>
              <Text style={{ fontSize: 15, color: c.text, lineHeight: 22 }}>2. Gib dort Adresse und Code ein.</Text>
              <Text style={{ fontSize: 15, color: c.text, lineHeight: 22 }}>3. Lass diese Seite offen, bis hier „Abgeglichen“ steht.</Text>
              <Text style={{ fontSize: 13, color: c.muted, lineHeight: 19, marginTop: 6 }}>
                Die Daten gehen direkt durch dein WLAN und nicht ins Internet. Sie werden dabei nicht verschlüsselt, mach den Abgleich also nur zu Hause und nicht in einem öffentlichen WLAN.
              </Text>
            </Card>
          </>
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 13, fontWeight: '600' },
  big: { fontSize: 30, fontWeight: '800', fontVariant: ['tabular-nums'], marginTop: -8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
