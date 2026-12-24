import { Stack } from 'expo-router';
import { CircleCheck, RefreshCw, TriangleAlert } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button, Card } from '@/components/ui';
import { getSetting, setSetting } from '@/lib/db';
import { PAGE } from '@/lib/platform';
import { SyncError, syncNow } from '@/lib/syncClient';
import { syncText } from '@/lib/syncShared';
import { radius, useColors } from '@/theme/colors';

/** PC-Seite des WLAN-Abgleichs */
export default function SyncScreen() {
  const c = useColors();
  const [address, setAddress] = useState(getSetting('syncAddress') ?? '');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<string | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  async function start() {
    if (step) return;
    const host = address.trim().replace(/^https?:\/\//, '').replace(/[:/].*$/, '');
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return setResult({ ok: false, text: 'Die Adresse besteht aus vier Zahlen mit Punkten, z. B. 192.168.178.23.' });
    if (!/^\d{6}$/.test(code.trim())) return setResult({ ok: false, text: 'Der Code besteht aus sechs Ziffern.' });
    setResult(null);
    setSetting('syncAddress', host);
    try {
      const r = await syncNow(host, code.trim(), setStep);
      setResult({ ok: true, text: `Abgeglichen.\nAm PC: ${syncText(r.here)}.\nAm iPhone: ${syncText(r.phone)}.` });
    } catch (e) {
      setResult({ ok: false, text: e instanceof SyncError ? e.message : `Der Abgleich ist fehlgeschlagen: ${String(e)}` });
    } finally {
      setStep(null);
    }
  }

  const input = [styles.input, { backgroundColor: c.surface2, color: c.text }];
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: 'Mit Handy abgleichen' }} />
      <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={[{ padding: 16, gap: 14 }, PAGE]}>
        <Card style={{ gap: 6 }}>
          <Text style={[styles.text, { color: c.text }]}>1. PC und iPhone müssen im selben WLAN sein.</Text>
          <Text style={[styles.text, { color: c.text }]}>2. Öffne am iPhone Einstellungen → Mit PC abgleichen.</Text>
          <Text style={[styles.text, { color: c.text }]}>3. Gib hier die Adresse und den Code vom iPhone ein.</Text>
          <Text style={{ fontSize: 13, color: c.muted, lineHeight: 19 }}>Fragt der Browser, ob die Seite auf Geräte im lokalen Netzwerk zugreifen darf, erlaube es.</Text>
        </Card>
        <Card style={{ gap: 12 }}>
          <View style={{ gap: 6 }}>
            <Text style={[styles.label, { color: c.text }]}>Adresse</Text>
            <TextInput value={address} onChangeText={setAddress} placeholder="192.168.178.23" placeholderTextColor={c.muted} style={input} accessibilityLabel="Adresse" onSubmitEditing={start} />
          </View>
          <View style={{ gap: 6 }}>
            <Text style={[styles.label, { color: c.text }]}>Code</Text>
            <TextInput value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} placeholder="6 Ziffern" placeholderTextColor={c.muted} style={input} accessibilityLabel="Code" onSubmitEditing={start} />
          </View>
          <Button icon={RefreshCw} title={step ?? 'Jetzt abgleichen'} onPress={start} />
        </Card>
        {result && (
          <Card style={{ flexDirection: 'row', gap: 12 }}>
            {result.ok ? <CircleCheck size={22} color={c.accent} /> : <TriangleAlert size={22} color={c.danger} />}
            <Text style={[styles.text, { flex: 1, color: c.text }]}>{result.text}</Text>
          </Card>
        )}
        <Text style={{ fontSize: 13, color: c.muted, lineHeight: 19 }}>
          Touren, Planungen, Sammlungen und Sportarten sind danach auf beiden Geräten gleich, auch Änderungen und Gelöschtes. Wurde dasselbe auf beiden Geräten geändert, gilt die neuere Änderung.
        </Text>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  text: { fontSize: 15, lineHeight: 22 },
  label: { fontSize: 15, fontWeight: '600' },
  input: { borderRadius: radius.m, paddingHorizontal: 14, paddingVertical: 12, fontSize: 17 },
});
