import type { ColorValue } from 'react-native';
import { Pressable, Text } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import type { Region } from '@/lib/offline';
import { MAP_BUTTON_SLOP, MAP_ICON, mapButtonBox, useColors } from '@/theme/colors';

/** Wolke mit großem, dickem Haken (gespeichert) oder Pfeil (nicht oder nur teilweise gespeichert) */
export function CloudMark({ saved, size, color }: { saved: boolean; size: number; color: ColorValue }) {
  const line = { stroke: color, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <Svg width={size} height={size} viewBox="1.5 2 21 21">
      <Path {...line} strokeWidth={1.6} d="M7 19h10a4.5 4.5 0 0 0 .6-8.96A6 6 0 0 0 6.1 9.6 4.8 4.8 0 0 0 7 19z" />
      <Path {...line} strokeWidth={2.8} d={saved ? 'M8.2 12.8 L11.1 15.7 L15.7 10.7' : 'M12 8.4 V15.8 M8.7 12.7 L12 16 L15.3 12.7'} />
    </Svg>
  );
}

/**
 * Wolken-Knopf beim Planen. Orange mit Pfeil: Karte entlang der Route laden. Prozent: lädt gerade.
 * Grün mit Haken: gespeichert. Mit Region blendet er den Rahmen ein und aus, blauer Ring = eingeblendet.
 */
export function OfflineButton({ region, active, onPress }: { region: Region | null; active: boolean; onPress: () => void }) {
  const c = useColors();
  const loading = region && !region.done;
  const label = !region ? 'Karte offline speichern' : loading ? `Offline-Karte lädt, ${region.percent} Prozent` : active ? 'Offline-Bereich ausblenden' : 'Offline-Bereich einblenden';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      hitSlop={MAP_BUTTON_SLOP}
      onPress={onPress}
      style={[mapButtonBox, { backgroundColor: c.mapButton, borderColor: c.mapButtonBorder }, active && { borderWidth: 2, borderColor: c.mapButtonActive }]}
    >
      {loading
        ? <Text allowFontScaling={false} numberOfLines={1} style={{ fontSize: 12, fontWeight: '700', color: c.text }}>{region.percent} %</Text>
        : <CloudMark saved={!!region} size={MAP_ICON + 8} color={region ? c.accentText : c.route} />}
    </Pressable>
  );
}
