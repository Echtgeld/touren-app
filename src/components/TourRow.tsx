import { Check } from 'lucide-react-native';
import { Pressable, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { CloudMark } from '@/components/OfflineButton';
import { RouteThumb } from '@/components/RouteThumb';
import { SportSymbol } from '@/components/SportSymbol';
import { Stars } from '@/components/Stars';
import { shadow, useColors } from '@/theme/colors';

/** Eine Zeile in den Listen „Touren“ und „Planen“, dort überall gleich: Karte mit Sportart, Name, Sterne, Werte, Datum, Ort und Land */
export function TourRow({ id, line, icon, name, rating, values, info, place, done, offline, onPress }: {
  /** Kennung fürs Kartenbild, bei Planungen negativ, null = nur die Linie */
  id: number | null;
  line: string | null;
  /** Symbol der Sportart */
  icon?: string;
  name: string;
  rating: number | null;
  /** Zeit, Distanz, Aufstieg, Gipfel */
  values: (string | null | false)[];
  /** Datum */
  info: (string | null | false)[];
  /** Ort und Land am Start, in der letzten Zeile */
  place?: string | null;
  /** Planung, die schon gemacht ist, z. B. „Gemacht am …“: Haken auf dem Kartenbild und grün vor den übrigen Angaben */
  done?: string | null;
  /** Planung, deren ganzer Weg offline gespeichert ist: grüne Wolke mit Haken hinter dem Datum */
  offline?: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  return (
    <Pressable style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]} onPress={onPress}>
      <View>
        <RouteThumb line={line} id={id ?? undefined} />
        {/* Sportart oben links: weißer Kreis mit dunklem Symbol wie bei Komoot */}
        <View style={[styles.badge, shadow]}>
          <SportSymbol icon={icon} size={15} color="#1B1D1F" />
        </View>
        {done && <DoneMark style={[styles.done, shadow]} />}
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>{name}</Text>
        <Stars value={rating} size={12} />
        {/* eine Zeile, wird bei Platzmangel kleiner statt umzubrechen */}
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ flexShrink: 1, fontSize: 15, color: c.text }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
            {values.filter(Boolean).join(' · ')}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={{ flexShrink: 1, fontSize: 13, color: c.muted }} numberOfLines={1}>
            {done && <Text style={{ fontWeight: '700', color: c.accentText }}>{done}</Text>}
            {[done && '', ...info].filter((x) => x != null && x !== false).join(' · ')}
          </Text>
          {offline && <View accessible accessibilityLabel="Offline gespeichert"><CloudMark saved size={20} color={c.accentText} /></View>}
        </View>
        {place && <PlaceLine place={place} />}
      </View>
    </Pressable>
  );
}

/** „Sonthofen, Deutschland“ in einer Zeile. Reicht der Platz nicht, wird der Ort gekürzt, das Land bleibt lesbar. */
export function PlaceLine({ place, size = 13 }: { place: string; size?: number }) {
  const c = useColors();
  const at = place.lastIndexOf(', ');
  const text = { fontSize: size, color: c.muted };
  return (
    <View style={{ flexDirection: 'row' }}>
      <Text style={[text, { flexShrink: 1 }]} numberOfLines={1}>{at < 0 ? place : place.slice(0, at)}</Text>
      {at >= 0 && <Text style={[text, { flexShrink: 0 }]} numberOfLines={1}>{place.slice(at)}</Text>}
    </View>
  );
}

/** Zeichen für eine gemachte Planung: weißer Haken auf grünem Kreis */
export function DoneMark({ size = 24, style }: { size?: number; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return (
    <View style={[{ width: size, height: size, borderRadius: size / 2, borderWidth: 2, borderColor: '#fff', backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }, style]}>
      <Check size={size * 0.6} color={c.onAccent} strokeWidth={3} />
    </View>
  );
}

const styles = StyleSheet.create({
  done: { position: 'absolute', right: -5, bottom: -5 },
  row: { flexDirection: 'row', gap: 14, paddingVertical: 10, alignItems: 'center' },
  badge: { position: 'absolute', top: 5, left: 5, width: 26, height: 26, borderRadius: 13, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 17, fontWeight: '700' },
});
