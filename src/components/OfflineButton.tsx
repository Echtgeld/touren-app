import { CloudCheck, CloudDownload } from 'lucide-react-native';
import { Pressable, Text } from 'react-native';

import { MapRoundButton } from '@/components/MapTypeButton';
import type { Region } from '@/lib/offline';
import { MAP_BUTTON_SLOP, mapButtonBox, useColors } from '@/theme/colors';

/**
 * Wolken-Knopf beim Planen. Pfeil: Karte entlang der Route laden. Prozent: lädt gerade.
 * Haken: gespeichert. Mit Region blendet er den Rahmen ein und aus, blau = eingeblendet.
 */
export function OfflineButton({ region, active, onPress }: { region: Region | null; active: boolean; onPress: () => void }) {
  const c = useColors();
  if (region && !region.done) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Offline-Karte lädt, ${region.percent} Prozent`}
        accessibilityState={{ selected: active }}
        hitSlop={MAP_BUTTON_SLOP}
        onPress={onPress}
        style={[mapButtonBox, { backgroundColor: c.mapButton, borderColor: c.mapButtonBorder }]}
      >
        <Text allowFontScaling={false} numberOfLines={1} style={{ fontSize: 12, fontWeight: '700', color: active ? c.mapButtonActive : c.text }}>{region.percent} %</Text>
      </Pressable>
    );
  }
  const label = !region ? 'Karte offline speichern' : active ? 'Offline-Bereich ausblenden' : 'Offline-Bereich einblenden';
  return <MapRoundButton icon={region ? CloudCheck : CloudDownload} label={label} active={active} onPress={onPress} />;
}
