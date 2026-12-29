import { useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, View } from 'react-native';

import { useColors } from '@/theme/colors';

export const HANDLE_HEIGHT = 17;

/**
 * Strich oben in der Mitte aller aufklappbaren Fenster. Antippen macht dasselbe wie Wischen nach oben oder unten,
 * einen Pfeil dafür gibt es nirgends.
 */
export function SheetHandle({ label, onPress }: { /** was das Antippen tut, z. B. „Liste aufklappen“ */ label?: string; /** ohne: Platzhalter ohne Strich, damit das Fenster gleich hoch bleibt */ onPress?: () => void }) {
  const c = useColors();
  if (!onPress) return <View style={styles.area} />;
  return (
    <Pressable hitSlop={{ top: 10, bottom: 8, left: 60, right: 60 }} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={styles.area}>
      <View style={[styles.handle, { backgroundColor: c.muted }]} />
    </Pressable>
  );
}

/** Deutlich nach oben oder unten gewischt. Seitliches Blättern und Antippen gehen weiter. */
export const isVertical = (g: { dx: number; dy: number }) => Math.abs(g.dy) > 8 && Math.abs(g.dy) > 1.5 * Math.abs(g.dx);

/** Kurzer Wisch nach oben oder unten, für Fenster, die nicht dem Finger folgen */
export function useSwipe(onUp?: () => void, onDown?: () => void) {
  // Die Geste wird nur einmal angelegt und liest hier die aktuellen Aktionen
  const now = useRef({ onUp, onDown });
  now.current = { onUp, onDown };
  const [pan] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => isVertical(g) && !!(g.dy < 0 ? now.current.onUp : now.current.onDown),
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_, g) => {
        if (Math.abs(g.dy) < 24 && Math.abs(g.vy) < 0.3) return;
        if (g.dy < 0) now.current.onUp?.();
        else now.current.onDown?.();
      },
    }),
  );
  return pan.panHandlers;
}

const styles = StyleSheet.create({
  area: { height: HANDLE_HEIGHT, alignSelf: 'center', width: 60, alignItems: 'center', paddingTop: 6 },
  handle: { width: 40, height: 5, borderRadius: 3 },
});
