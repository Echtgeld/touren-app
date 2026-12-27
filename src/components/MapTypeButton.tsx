import type { CameraRef } from '@maplibre/maplibre-react-native';
import * as Location from 'expo-location';
import { Layers, LocateFixed, Mountain } from 'lucide-react-native';
import { type ComponentType, type RefObject, useState } from 'react';
import { type ColorValue, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path, Text as SvgText } from 'react-native-svg';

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
export function MapRoundButton({ icon: Icon, onPress, style, label, active, disabled }: { icon: ComponentType<IconProps>; onPress: () => void; style?: object; label: string; active?: boolean; /** bleibt sichtbar, damit die anderen Knöpfe nicht verrutschen */ disabled?: boolean }) {
  const c = useColors();
  return (
    <Pressable accessibilityLabel={label} accessibilityState={{ selected: !!active, disabled: !!disabled }} disabled={disabled} hitSlop={MAP_BUTTON_SLOP} style={[mapButtonBox, { backgroundColor: c.mapButton, borderColor: c.mapButtonBorder }, style]} onPress={onPress}>
      <View style={{ opacity: disabled ? 0.35 : 1 }}>
        <Icon size={MAP_ICON} color={active ? c.mapButtonActive : c.text} strokeWidth={active ? 2.2 : 1.8} />
      </View>
    </Pressable>
  );
}

type IconProps = { size?: number | string; color?: ColorValue; strokeWidth?: number | string };
/** Durchgestrichener Berg: keine Gipfel */
const PeaksOff = ({ size = MAP_ICON, color, strokeWidth }: IconProps) => (
  <View>
    <Mountain size={size} color={color} strokeWidth={strokeWidth} />
    <Svg width={size} height={size} viewBox="0 0 24 24" style={StyleSheet.absoluteFill}>
      <Path d="M3 3 L21 21" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
    </Svg>
  </View>
);
/** Berg mit Schrift darunter: Gipfel mit Name und Höhe */
const PeaksNamed = ({ size = MAP_ICON, color, strokeWidth }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M9 1.5 L12.5 7.5 L15.5 5.5 L20 13 H4 Z" stroke={color} strokeWidth={strokeWidth} strokeLinejoin="round" fill="none" />
    <SvgText x={12} y={23.5} fontSize={10.5} fontWeight="bold" fill={color} textAnchor="middle">Abc</SvgText>
  </Svg>
);
const PEAK_ICONS = { aus: PeaksOff, ein: Mountain, namen: PeaksNamed };
const PEAK_LABELS = { aus: 'Gipfel: aus', ein: 'Gipfel: ein', namen: 'Gipfel: ein mit Name und Höhe' };

/** Berg-Knopf mit drei Stufen: aus, ein, ein mit Name und Höhe. Steht auf jeder Karte über „Ganze Tour“, blau = eingeblendet. */
export function PeakButton({ peaks }: { peaks: PeakSwitch }) {
  return <MapRoundButton icon={PEAK_ICONS[peaks.mode]} label={PEAK_LABELS[peaks.mode]} active={peaks.on} onPress={peaks.next} />;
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
