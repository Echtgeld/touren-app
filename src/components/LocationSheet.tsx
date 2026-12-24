import * as Location from 'expo-location';
import { Share as ShareIcon } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';

import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/ui';
import { dateTime, meters, time } from '@/lib/format';
import { useColors } from '@/theme/colors';

type Fix = { lat: number; lon: number; ele: number | null; acc: number | null; t: number };

const coords = (f: Fix) => `${f.lat.toFixed(5)}, ${f.lon.toFixed(5)}`;

/** Text zum Teilen. Der Link öffnet sich beim Empfänger auf jedem Handy, die App selbst ruft ihn nicht auf. */
export function locationText(f: Fix) {
  return [
    'Mein Standort',
    `Koordinaten: ${coords(f)}`,
    f.ele != null && `Höhe: ${meters(f.ele)}`,
    `Stand: ${dateTime(f.t)}${f.acc != null ? `, auf ${meters(f.acc)} genau` : ''}`,
    `https://maps.google.com/?q=${f.lat.toFixed(5)},${f.lon.toFixed(5)}`,
  ].filter(Boolean).join('\n');
}

/** Eigener Standort mit Koordinaten und Höhe. Geteilt wird nur, wenn man auf „Standort teilen“ tippt. */
export function LocationSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const c = useColors();
  const [fix, setFix] = useState<Fix | null>(null);
  const [error, setError] = useState(false);

  // Solange das Fenster offen ist, mitlaufen lassen: Der erste Wert ist oft noch ungenau
  useEffect(() => {
    if (!visible) return;
    setFix(null);
    setError(false);
    let closed = false;
    let sub: Location.LocationSubscription | null = null;
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') throw new Error('nicht erlaubt');
        const show = (l: Location.LocationObject | null) => {
          // Im Vordergrund liefert expo-location die Höhe über dem Meer (LocationUtils.swift), anders als beim Aufzeichnen
          if (!l) return;
          const { latitude: lat, longitude: lon, altitude, altitudeAccuracy, accuracy: acc } = l.coords;
          // Genauigkeit 0 oder kleiner heißt: noch keine gültige Höhe
          const ele = altitudeAccuracy != null && altitudeAccuracy <= 0 ? null : altitude;
          if (!closed) setFix((prev) => (prev && prev.t > l.timestamp ? prev : { lat, lon, ele, acc, t: l.timestamp }));
        };
        const s = await Location.watchPositionAsync({ accuracy: Location.Accuracy.BestForNavigation, distanceInterval: 0 }, show);
        if (closed) return s.remove();
        sub = s;
        // Schon einmal anzeigen, was das Gerät gerade weiß
        show((await Location.getLastKnownPositionAsync({ maxAge: 60_000 })) ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High })));
      } catch {
        if (!closed) setError(true);
      }
    })();
    return () => {
      closed = true;
      sub?.remove();
    };
  }, [visible]);

  const row = (label: string, value: string) => (
    <View style={[styles.row, { borderBottomColor: c.line }]}>
      <Text style={{ fontSize: 15, color: c.muted }}>{label}</Text>
      <Text selectable style={{ flex: 1, textAlign: 'right', fontSize: 17, fontWeight: '700', color: c.text }}>{value}</Text>
    </View>
  );

  return (
    <BottomSheet visible={visible} title="Mein Standort" onClose={onClose}>
      {error ? (
        <Text style={{ fontSize: 15, lineHeight: 21, color: c.muted, paddingVertical: 12 }}>
          Der Standort ist nicht verfügbar. Erlaube ihn in den iPhone-Einstellungen unter Apps → Summit → Standort.
        </Text>
      ) : (
        <>
          {row('Koordinaten', fix ? coords(fix) : 'wird ermittelt …')}
          {row('Höhe', fix ? meters(fix.ele) : '–')}
          {row('Genauigkeit', fix?.acc != null ? `± ${meters(fix.acc)}` : '–')}
          {row('Stand', fix ? `${time(fix.t)} Uhr` : '–')}
          <Button style={{ marginTop: 16 }} icon={ShareIcon} title="Standort teilen" disabled={!fix} onPress={() => fix && Share.share({ message: locationText(fix) })} />
          <Text style={{ fontSize: 14, lineHeight: 20, color: c.muted, paddingVertical: 12 }}>
            Koordinaten und Höhe gibt es auch ohne Netz. Verschickt wird dein Standort nur, wenn du auf „Standort teilen“ tippst.
          </Text>
        </>
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46, borderBottomWidth: StyleSheet.hairlineWidth },
});
