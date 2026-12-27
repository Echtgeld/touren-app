import type { CameraRef } from '@maplibre/maplibre-react-native';
import * as Location from 'expo-location';
import { Layers, LocateFixed, Mountain } from 'lucide-react-native';
import { type RefObject, useState } from 'react';
import { Pressable } from 'react-native';

import { OptionSheet } from '@/components/OptionSheet';
import type { PeakSwitch } from '@/lib/peakSwitch';
import { MAP_BUTTON_SLOP, MAP_ICON, mapButtonBox, useColors } from '@/theme/colors';
import { MAP_TYPES, type MapScope, useMapType } from '@/theme/map';

/** Runder Knopf auf der Karte, öffnet die Auswahl des Kartentyps */
export function MapTypeButton({ style, scope }: { style?: object; scope: MapScope }) {
  const c = useColors();
  const { mapType, setMapType } = useMapType(scope);
  const [open, setOpen] = useState(false);

  return (
    <>
      <Pressable accessibilityLabel="Kartentyp" hitSlop={MAP_BUTTON_SLOP} style={[mapButtonBox, { backgroundColor: c.mapButton, borderColor: c.mapButtonBorder }, style]} onPress={() => setOpen(true)}>
        <Layers size={MAP_ICON} color={c.text} strokeWidth={1.8} />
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

/** Runder Knopf in gleicher Größe wie der Kartentyp-Knopf, z. B. „alles zeigen“ */
export function MapRoundButton({ icon: Icon, onPress, style, label, active, disabled }: { icon: typeof Layers; onPress: () => void; style?: object; label: string; active?: boolean; /** bleibt sichtbar, damit die anderen Knöpfe nicht verrutschen */ disabled?: boolean }) {
  const c = useColors();
  return (
    <Pressable accessibilityLabel={label} accessibilityState={{ selected: !!active, disabled: !!disabled }} disabled={disabled} hitSlop={MAP_BUTTON_SLOP} style={[mapButtonBox, { backgroundColor: c.mapButton, borderColor: c.mapButtonBorder }, style]} onPress={onPress}>
      <Icon size={MAP_ICON} color={active ? c.mapButtonActive : c.text} strokeWidth={active ? 2.2 : 1.8} opacity={disabled ? 0.35 : 1} />
    </Pressable>
  );
}

/** Berg-Knopf: Gipfel auf dieser Karte ein- und ausblenden, blau = eingeblendet. Steht auf jeder Karte über „Ganze Tour“. */
export function PeakButton({ peaks }: { peaks: PeakSwitch }) {
  return <MapRoundButton icon={Mountain} label={peaks.on ? 'Gipfel ausblenden' : 'Gipfel einblenden'} active={peaks.on} onPress={peaks.toggle} />;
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
