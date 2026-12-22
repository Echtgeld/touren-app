import type { CameraRef } from '@maplibre/maplibre-react-native';
import * as Location from 'expo-location';
import { Layers, LocateFixed } from 'lucide-react-native';
import { type RefObject, useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { OptionSheet } from '@/components/OptionSheet';
import { MAP_BUTTON, mapShadow, useColors } from '@/theme/colors';
import { MAP_TYPES, type MapScope, useMapType } from '@/theme/map';

/** Runder Knopf auf der Karte, öffnet die Auswahl des Kartentyps */
export function MapTypeButton({ style, scope }: { style?: object; scope: MapScope }) {
  const c = useColors();
  const { mapType, setMapType } = useMapType(scope);
  const [open, setOpen] = useState(false);

  return (
    <>
      <Pressable style={[styles.fab, { backgroundColor: c.mapButton, borderColor: c.mapButtonBorder }, mapShadow, style]} onPress={() => setOpen(true)}>
        <Layers size={20} color={c.text} strokeWidth={2.4} />
      </Pressable>
      <OptionSheet
        visible={open}
        title="Kartentyp"
        value={mapType.id}
        options={MAP_TYPES}
        onSelect={(id) => setMapType(id as (typeof MAP_TYPES)[number]['id'])}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  fab: { width: MAP_BUTTON, height: MAP_BUTTON, borderRadius: MAP_BUTTON / 2, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});

/** Runder Knopf in gleicher Größe wie der Kartentyp-Knopf, z. B. „alles zeigen“ */
export function MapRoundButton({ icon: Icon, onPress, style, label, active }: { icon: typeof Layers; onPress: () => void; style?: object; label: string; active?: boolean }) {
  const c = useColors();
  return (
    <Pressable accessibilityLabel={label} style={[styles.fab, { backgroundColor: active ? c.accent : c.mapButton, borderColor: active ? c.accent : c.mapButtonBorder }, mapShadow, style]} onPress={onPress}>
      <Icon size={20} color={active ? c.onAccent : c.text} strokeWidth={2.4} />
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
