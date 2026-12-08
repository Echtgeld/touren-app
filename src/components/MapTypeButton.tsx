import type { CameraRef } from '@maplibre/maplibre-react-native';
import * as Location from 'expo-location';
import { Check, Layers, LocateFixed } from 'lucide-react-native';
import { type RefObject, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { radius, shadow, useColors } from '@/theme/colors';
import { MAP_TYPES, type MapScope, useMapType } from '@/theme/map';

/** Runder Knopf auf der Karte, öffnet die Auswahl des Kartentyps */
export function MapTypeButton({ style, scope }: { style?: object; scope: MapScope }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { mapType, setMapType } = useMapType(scope);
  const [open, setOpen] = useState(false);

  return (
    <>
      <Pressable style={[styles.fab, { backgroundColor: c.surface }, shadow, style]} onPress={() => setOpen(true)}>
        <Layers size={22} color={c.text} />
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} />
        <View style={[styles.sheet, { backgroundColor: c.surface, paddingBottom: insets.bottom + 12 }]}>
          <View style={[styles.handle, { backgroundColor: c.line }]} />
          <Text style={[styles.title, { color: c.text }]}>Kartentyp</Text>
          {MAP_TYPES.map((m) => {
            const on = m.id === mapType.id;
            return (
              <Pressable
                key={m.id}
                style={[styles.option, { borderBottomColor: c.line }]}
                onPress={() => {
                  setMapType(m.id);
                  setOpen(false);
                }}
              >
                <Text style={{ flex: 1, fontSize: 17, color: c.text, fontWeight: on ? '700' : '400' }}>{m.label}</Text>
                {on && <Check size={22} color={c.accent} />}
              </Pressable>
            );
          })}
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  fab: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { borderTopLeftRadius: radius.l, borderTopRightRadius: radius.l, paddingHorizontal: 16, paddingTop: 8 },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, marginBottom: 12 },
  title: { fontSize: 18, fontWeight: '700', marginBottom: 8 },
  option: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
});

/** Runder Knopf in gleicher Größe wie der Kartentyp-Knopf, z. B. „alles zeigen“ */
export function MapRoundButton({ icon: Icon, onPress, style, label }: { icon: typeof Layers; onPress: () => void; style?: object; label: string }) {
  const c = useColors();
  return (
    <Pressable accessibilityLabel={label} style={[styles.fab, { backgroundColor: c.surface }, shadow, style]} onPress={onPress}>
      <Icon size={22} color={c.text} />
    </Pressable>
  );
}

/**
 * „Mein Standort“ für Karten ohne Aufzeichnung: fragt einmal nach dem Standort,
 * zeigt den blauen Punkt (onShow) und fährt die Karte dorthin.
 */
export function LocateButton({ cameraRef, onShow, style }: { cameraRef: RefObject<CameraRef | null>; onShow: () => void; style?: object }) {
  return (
    <MapRoundButton
      icon={LocateFixed}
      label="Mein Standort"
      style={style}
      onPress={async () => {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status !== 'granted') return;
        onShow();
        try {
          const l = (await Location.getLastKnownPositionAsync({ maxAge: 120_000 })) ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
          cameraRef.current?.flyTo({ center: [l.coords.longitude, l.coords.latitude], zoom: 14, duration: 800 });
        } catch {
          // kein Standort verfügbar
        }
      }}
    />
  );
}
