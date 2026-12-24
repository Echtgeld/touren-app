import { ZoomOut } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { IS_WEB } from '@/lib/platform';
import { radius, useColors } from '@/theme/colors';

/** Farbe des gezoomten Bereichs auf der Karte */
export const ZOOM_COLOR = '#7048E8';

export const ZOOM_FOOT_HEIGHT = 26;

/** Zeile unter einem zoombaren Diagramm, immer gleich hoch: Hinweis oder der gezoomte Bereich mit Knopf zurück */
export function ZoomFoot({ text, hint, onReset }: { /** Beschreibung des Bereichs, null = nicht gezoomt */ text: string | null; /** Hinweis am Handy, solange nicht gezoomt ist */ hint: string; onReset: () => void }) {
  const c = useColors();
  return (
    <View style={styles.foot}>
      {text != null ? (
        <>
          <View style={{ width: 14, height: 6, borderRadius: 3, backgroundColor: ZOOM_COLOR }} />
          <Text style={{ flex: 1, fontSize: 13, color: c.text }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} allowFontScaling={false}>{text}</Text>
          <Pressable hitSlop={8} accessibilityRole="button" onPress={onReset} style={[styles.reset, { backgroundColor: c.surface2 }]}>
            <ZoomOut size={14} color={c.text} />
            <Text style={{ fontSize: 12, fontWeight: '600', color: c.text }} allowFontScaling={false}>Ganze Tour</Text>
          </Pressable>
        </>
      ) : (
        <Text style={{ flex: 1, fontSize: 13, color: c.muted, textAlign: 'center' }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} allowFontScaling={false}>
          {IS_WEB ? 'Mausrad im Diagramm zoomt' : hint}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  foot: { height: ZOOM_FOOT_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 6 },
  reset: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, height: ZOOM_FOOT_HEIGHT, borderRadius: radius.pill },
});
